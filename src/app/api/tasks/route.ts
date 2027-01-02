import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getProjectAccess, requireUser } from "@/lib/auth";
import { createNotification, logActivity, safeErrorResponse } from "@/lib/services";
import { getProjectLeadLabel } from "@/lib/utils";

const createTaskSchema = z.object({
  projectId: z.string().nullable().optional(),
  hackathonTeamId: z.string().nullable().optional(),
  title: z.string().min(2, "Titre de la tâche requis.").max(160),
  description: z.string().max(2000).optional(),
  status: z.enum(["A_FAIRE", "EN_COURS", "EN_REVISION", "TERMINEE"]).default("A_FAIRE"),
  priority: z.enum(["HAUTE", "MOYENNE", "BASSE"]).default("MOYENNE"),
  assigneeId: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  const projectId = req.nextUrl.searchParams.get("projectId") || undefined;
  const assignee = req.nextUrl.searchParams.get("assignee") || undefined;
  const status = req.nextUrl.searchParams.get("status") || undefined;
  const priority = req.nextUrl.searchParams.get("priority") || undefined;
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  const isAdmin = auth.user.role === "ADMIN";

  if (auth.user.role === "EXTERNE" && (!projectId || projectId !== auth.user.guestProjectId)) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  if (projectId) {
    const access = await getProjectAccess(auth.user, projectId);
    if (!access.canView) {
      return NextResponse.json({ error: "Accès refusé à ce projet." }, { status: 403 });
    }
  }

  const tasks = await prisma.task.findMany({
    where: {
      ...(projectId
        ? { projectId }
        : {
            hackathonTeamId: null,
            ...(isAdmin
              ? {}
              : {
                  OR: [
                    { assigneeId: auth.user.id },
                    { project: { members: { some: { userId: auth.user.id } } } },
                    { project: { leadId: auth.user.id } },
                  ],
                }),
          }),
      ...(assignee === "me" ? { assigneeId: auth.user.id } : assignee ? { assigneeId: assignee } : {}),
      ...(status ? { status } : {}),
      ...(priority ? { priority } : {}),
      ...(q ? { OR: [{ title: { contains: q } }, { description: { contains: q } }] } : {}),
    },
    include: {
      project: { select: { id: true, name: true, slug: true, category: true, status: true } },
      assignee: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
      creator: { select: { id: true, fullName: true, pseudo: true } },
    },
    orderBy: [{ status: "asc" }, { order: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({ tasks });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = createTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides." },
        { status: 400 }
      );
    }

    if (
      auth.user.role === "EXTERNE" &&
      (!parsed.data.projectId || parsed.data.projectId !== auth.user.guestProjectId)
    ) {
      return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    }

    let projectAccess: Awaited<ReturnType<typeof getProjectAccess>> | null = null;
    if (parsed.data.projectId) {
      projectAccess = await getProjectAccess(auth.user, parsed.data.projectId);
      if (!projectAccess.project) {
        return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
      }
      if (!projectAccess.canEdit) {
        return NextResponse.json(
          { error: projectAccess.isClosed ? "Projet clôturé (lecture seule)." : "Permission insuffisante." },
          { status: 403 }
        );
      }
    }

    const assigneeId = parsed.data.assigneeId?.trim() || null;
    if (assigneeId) {
      if (assigneeId !== auth.user.id) {
        if (!projectAccess?.project) {
          return NextResponse.json(
            { error: "Vous ne pouvez pas assigner une tâche à un autre membre." },
            { status: 403 }
          );
        }
        if (!projectAccess.canAssign) {
          const leadLabel = getProjectLeadLabel(projectAccess.project.category);
          return NextResponse.json(
            { error: `Seul le ${leadLabel} de ce projet peut assigner une tâche à un autre membre.` },
            { status: 403 }
          );
        }
      }

      if (projectAccess?.project) {
        const targetUser = await prisma.user.findUnique({
          where: { id: assigneeId },
          select: { id: true, status: true },
        });
        if (!targetUser || targetUser.status !== "ACTIF") {
          return NextResponse.json({ error: "Responsable introuvable ou inactif." }, { status: 400 });
        }
        const isProjectParticipant =
          projectAccess.project.leadId === assigneeId ||
          projectAccess.project.members.some((m) => m.userId === assigneeId);
        if (!isProjectParticipant) {
          return NextResponse.json(
            { error: "Ce membre n'est pas intervenant dans ce projet." },
            { status: 400 }
          );
        }
      }
    }

    const task = await prisma.task.create({
      data: {
        projectId: parsed.data.projectId || null,
        hackathonTeamId: parsed.data.hackathonTeamId || null,
        title: parsed.data.title.trim(),
        description: parsed.data.description?.trim() || "",
        status: parsed.data.status,
        priority: parsed.data.priority,
        assigneeId,
        creatorId: auth.user.id,
        dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
        completedAt: parsed.data.status === "TERMINEE" ? new Date() : null,
      },
      include: {
        project: { select: { id: true, name: true, slug: true, category: true } },
        assignee: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
      },
    });

    if (parsed.data.projectId) {
      await logActivity({
        userId: auth.user.id,
        projectId: parsed.data.projectId,
        action: "CREATE_TASK",
        entityType: "TASK",
        entityId: task.id,
        details: `Nouvelle tâche : « ${task.title} »`,
      });
    }

    if (assigneeId && assigneeId !== auth.user.id) {
      await createNotification({
        userId: assigneeId,
        type: "TASK_ASSIGNED",
        title: "Nouvelle tâche assignée",
        content: `${auth.user.fullName} vous a assigné : « ${task.title} ».`,
        linkUrl: task.projectId ? `/projects/${task.projectId}` : `/tasks`,
      });
    }

    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
