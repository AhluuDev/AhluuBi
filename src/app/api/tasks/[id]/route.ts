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
import { getProjectLeadLabel, TASK_STATUS_LABELS } from "@/lib/utils";

const updateTaskSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  description: z.string().max(2000).optional(),
  status: z.enum(["A_FAIRE", "EN_COURS", "EN_REVISION", "TERMINEE"]).optional(),
  priority: z.enum(["HAUTE", "MOYENNE", "BASSE"]).optional(),
  assigneeId: z.string().nullable().optional(),
  assigneeIds: z.array(z.string().min(1)).max(30).optional(),
  dueDate: z.string().nullable().optional(),
  order: z.number().int().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;
  await ensureTaskAssigneeSchema();
  const { id } = await context.params;

  const task = await prisma.task.findUnique({
    where: { id },
    include: {
      project: { select: { id: true, name: true, category: true, status: true } },
      assignee: { select: TASK_ASSIGNEE_USER_SELECT },
      assignees: {
        include: { user: { select: TASK_ASSIGNEE_USER_SELECT } },
        orderBy: { assignedAt: "asc" },
      },
      creator: { select: { id: true, fullName: true, pseudo: true } },
    },
  });
  if (!task) return NextResponse.json({ error: "Tâche introuvable." }, { status: 404 });

  if (auth.user.role === "EXTERNE" && task.projectId !== auth.user.guestProjectId) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  let canAssign = false;
  if (task.projectId) {
    const access = await getProjectAccess(auth.user, task.projectId);
    if (!access.canView) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    canAssign = access.canAssign;
  }

  const comments = await prisma.comment.findMany({
    where: { targetType: "TASK", targetId: id },
    include: { author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } } },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ task: normalizeTaskAssignees(task), comments, canAssign });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;
  await ensureTaskAssigneeSchema();
  const { id } = await context.params;

  const existing = await prisma.task.findUnique({
    where: { id },
    include: { assignees: { select: { userId: true } } },
  });
  if (!existing) return NextResponse.json({ error: "Tâche introuvable." }, { status: 404 });

  if (auth.user.role === "EXTERNE" && existing.projectId !== auth.user.guestProjectId) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  let projectAccess: Awaited<ReturnType<typeof getProjectAccess>> | null = null;
  if (existing.projectId) {
    projectAccess = await getProjectAccess(auth.user, existing.projectId);
    if (!projectAccess.canEdit) {
      return NextResponse.json(
        { error: projectAccess.isClosed ? "Projet clôturé (lecture seule)." : "Permission insuffisante." },
        { status: 403 }
      );
    }
  }

  try {
    const body = await req.json();
    const parsed = updateTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const existingIds = Array.from(
      new Set([
        ...existing.assignees.map((a) => a.userId),
        ...(existing.assigneeId ? [existing.assigneeId] : []),
      ])
    );
    const existingSet = new Set(existingIds);

    const nextAssigneeIds = resolveRequestedAssigneeIds({
      assigneeId: parsed.data.assigneeId,
      assigneeIds: parsed.data.assigneeIds,
    });

    let addedIds: string[] = [];
    if (nextAssigneeIds !== undefined) {
      const nextSet = new Set(nextAssigneeIds);
      addedIds = nextAssigneeIds.filter((uid) => !existingSet.has(uid));
      const removedIds = existingIds.filter((uid) => !nextSet.has(uid));
      const changedIds = [...addedIds, ...removedIds];

      if (changedIds.length > 0) {
        const involvesOtherUser =
          changedIds.some((uid) => uid !== auth.user.id) ||
          existingIds.some((uid) => uid !== auth.user.id);
        if (involvesOtherUser) {
          if (!projectAccess?.project) {
            return NextResponse.json(
              { error: "Vous ne pouvez pas assigner ou modifier le responsable d'une tâche pour un autre membre." },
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

        if (addedIds.length > 0 && projectAccess?.project) {
          const targetUsers = await prisma.user.findMany({
            where: { id: { in: addedIds }, status: "ACTIF" },
            select: { id: true },
          });
          if (targetUsers.length !== addedIds.length) {
            return NextResponse.json({ error: "Un responsable sélectionné est introuvable ou inactif." }, { status: 400 });
          }
          const participantSet = new Set([
            projectAccess.project.leadId,
            ...projectAccess.project.members.map((m) => m.userId),
          ]);
          const invalidParticipant = addedIds.find((uid) => !participantSet.has(uid));
          if (invalidParticipant) {
            return NextResponse.json(
              { error: "Tous les responsables doivent être intervenants dans ce projet." },
              { status: 400 }
            );
          }
        }
      }
    }

    const updated = await prisma.task.update({
      where: { id },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title.trim() } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description.trim() } : {}),
        ...(parsed.data.status !== undefined
          ? {
              status: parsed.data.status,
              completedAt: parsed.data.status === "TERMINEE" ? new Date() : null,
            }
          : {}),
        ...(parsed.data.priority !== undefined ? { priority: parsed.data.priority } : {}),
        ...(nextAssigneeIds !== undefined
          ? {
              assigneeId: nextAssigneeIds[0] ?? null,
              assignees: {
                deleteMany: {},
                ...(nextAssigneeIds.length > 0
                  ? { create: nextAssigneeIds.map((userId) => ({ userId })) }
                  : {}),
              },
            }
          : {}),
        ...(parsed.data.dueDate !== undefined
          ? { dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null }
          : {}),
        ...(parsed.data.order !== undefined ? { order: parsed.data.order } : {}),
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

    if (existing.projectId && parsed.data.status && parsed.data.status !== existing.status) {
      await logActivity({
        userId: auth.user.id,
        projectId: existing.projectId,
        action: "UPDATE_TASK",
        entityType: "TASK",
        entityId: id,
        details: `Tâche « ${updated.title} » déplacée vers ${TASK_STATUS_LABELS[parsed.data.status]}`,
      });
    }

    const notifyNewIds = addedIds.filter((uid) => uid !== auth.user.id);
    if (notifyNewIds.length > 0) {
      await Promise.all(
        notifyNewIds.map((uid) =>
          createNotification({
            userId: uid,
            type: "TASK_ASSIGNED",
            title: "Tâche assignée",
            content: `${auth.user.fullName} vous a assigné : « ${updated.title} ».`,
            linkUrl: updated.projectId ? `/projects/${updated.projectId}` : "/tasks",
          })
        )
      );
    }

    return NextResponse.json({ task: normalizeTaskAssignees(updated) });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;

  const existing = await prisma.task.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Tâche introuvable." }, { status: 404 });

  if (existing.projectId) {
    const access = await getProjectAccess(auth.user, existing.projectId);
    if (!access.canManage && existing.creatorId !== auth.user.id) {
      return NextResponse.json({ error: "Permission insuffisante." }, { status: 403 });
    }
  }

  await prisma.task.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
