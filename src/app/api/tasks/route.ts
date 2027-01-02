import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getProjectAccess, requireUser } from "@/lib/auth";
import { createNotification, logActivity, safeErrorResponse } from "@/lib/services";
import {
  ensureTaskAssigneeSchema,
  normalizeTaskAssignees,
  resolveRequestedAssigneeIds,
  TASK_ASSIGNEE_USER_SELECT,
} from "@/lib/tasks";
import { getProjectLeadLabel } from "@/lib/utils";

const createTaskSchema = z.object({
  projectId: z.string().nullable().optional(),
  hackathonTeamId: z.string().nullable().optional(),
  title: z.string().min(2, "Titre de la tâche requis.").max(160),
  description: z.string().max(2000).optional(),
  status: z.enum(["A_FAIRE", "EN_COURS", "EN_REVISION", "TERMINEE"]).default("A_FAIRE"),
  priority: z.enum(["HAUTE", "MOYENNE", "BASSE"]).default("MOYENNE"),
  assigneeId: z.string().nullable().optional(),
  assigneeIds: z.array(z.string().min(1)).max(30).optional(),
  dueDate: z.string().nullable().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  await ensureTaskAssigneeSchema();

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

  const targetAssigneeId = assignee === "me" ? auth.user.id : assignee;
  const andClauses: Record<string, unknown>[] = [];

  if (projectId) {
    andClauses.push({ projectId });
  } else {
    andClauses.push({ hackathonTeamId: null });
    if (!isAdmin) {
      andClauses.push({
        OR: [
          { assigneeId: auth.user.id },
          { assignees: { some: { userId: auth.user.id } } },
          { project: { members: { some: { userId: auth.user.id } } } },
          { project: { leadId: auth.user.id } },
        ],
      });
    }
  }

  if (targetAssigneeId) {
    andClauses.push({
      OR: [
        { assigneeId: targetAssigneeId },
        { assignees: { some: { userId: targetAssigneeId } } },
      ],
    });
  }
  if (status) andClauses.push({ status });
  if (priority) andClauses.push({ priority });
  if (q) {
    andClauses.push({
      OR: [{ title: { contains: q } }, { description: { contains: q } }],
    });
  }

  const tasks = await prisma.task.findMany({
    where: andClauses.length > 0 ? { AND: andClauses } : {},
    include: {
      project: { select: { id: true, name: true, slug: true, category: true, status: true } },
      assignee: { select: TASK_ASSIGNEE_USER_SELECT },
      assignees: {
        include: { user: { select: TASK_ASSIGNEE_USER_SELECT } },
        orderBy: { assignedAt: "asc" },
      },
      creator: { select: { id: true, fullName: true, pseudo: true } },
    },
    orderBy: [{ status: "asc" }, { order: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({ tasks: tasks.map(normalizeTaskAssignees) });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  try {
    await ensureTaskAssigneeSchema();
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

    const assigneeIds = resolveRequestedAssigneeIds({
      assigneeId: parsed.data.assigneeId,
      assigneeIds: parsed.data.assigneeIds,
    }) || [];

    if (assigneeIds.length > 0) {
      const hasOtherUser = assigneeIds.some((uid) => uid !== auth.user.id);
      if (hasOtherUser) {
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
        const targetUsers = await prisma.user.findMany({
          where: { id: { in: assigneeIds }, status: "ACTIF" },
          select: { id: true },
        });
        if (targetUsers.length !== assigneeIds.length) {
          return NextResponse.json({ error: "Un responsable sélectionné est introuvable ou inactif." }, { status: 400 });
        }
        const participantSet = new Set([
          projectAccess.project.leadId,
          ...projectAccess.project.members.map((m) => m.userId),
        ]);
        const invalidParticipant = assigneeIds.find((uid) => !participantSet.has(uid));
        if (invalidParticipant) {
          return NextResponse.json(
            { error: "Tous les responsables doivent être intervenants dans ce projet." },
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
        assigneeId: assigneeIds[0] ?? null,
        creatorId: auth.user.id,
        dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
        completedAt: parsed.data.status === "TERMINEE" ? new Date() : null,
        ...(assigneeIds.length > 0
          ? { assignees: { create: assigneeIds.map((userId) => ({ userId })) } }
          : {}),
      },
      include: {
        project: { select: { id: true, name: true, slug: true, category: true } },
        assignee: { select: TASK_ASSIGNEE_USER_SELECT },
        assignees: {
          include: { user: { select: TASK_ASSIGNEE_USER_SELECT } },
          orderBy: { assignedAt: "asc" },
        },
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

    const notifyIds = assigneeIds.filter((uid) => uid !== auth.user.id);
    if (notifyIds.length > 0) {
      await Promise.all(
        notifyIds.map((uid) =>
          createNotification({
            userId: uid,
            type: "TASK_ASSIGNED",
            title: "Nouvelle tâche assignée",
            content: `${auth.user.fullName} vous a assigné : « ${task.title} ».`,
            linkUrl: task.projectId ? `/projects/${task.projectId}` : `/tasks`,
          })
        )
      );
    }

    return NextResponse.json({ task: normalizeTaskAssignees(task) }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
