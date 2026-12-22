import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getProjectAccess, requireUser } from "@/lib/auth";
import { createNotification, logActivity, safeErrorResponse } from "@/lib/services";
import { TASK_STATUS_LABELS } from "@/lib/utils";

const updateTaskSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  description: z.string().max(2000).optional(),
  status: z.enum(["A_FAIRE", "EN_COURS", "EN_REVISION", "TERMINEE"]).optional(),
  priority: z.enum(["HAUTE", "MOYENNE", "BASSE"]).optional(),
  assigneeId: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  order: z.number().int().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;

  const task = await prisma.task.findUnique({
    where: { id },
    include: {
      project: { select: { id: true, name: true, category: true, status: true } },
      assignee: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
      creator: { select: { id: true, fullName: true, pseudo: true } },
    },
  });
  if (!task) return NextResponse.json({ error: "Tâche introuvable." }, { status: 404 });

  if (task.projectId) {
    const access = await getProjectAccess(auth.user, task.projectId);
    if (!access.canView) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  const comments = await prisma.comment.findMany({
    where: { targetType: "TASK", targetId: id },
    include: { author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } } },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ task, comments });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;

  const existing = await prisma.task.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Tâche introuvable." }, { status: 404 });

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

    const nextAssigneeId =
      parsed.data.assigneeId === undefined
        ? undefined
        : parsed.data.assigneeId?.trim() || null;

    if (nextAssigneeId && projectAccess?.project) {
      const targetUser = await prisma.user.findUnique({
        where: { id: nextAssigneeId },
        select: { id: true, role: true, status: true },
      });
      if (!targetUser || targetUser.status !== "ACTIF") {
        return NextResponse.json({ error: "Responsable introuvable ou inactif." }, { status: 400 });
      }
      const isProjectMember =
        targetUser.role === "ADMIN" ||
        projectAccess.project.leadId === nextAssigneeId ||
        projectAccess.project.members.some((m) => m.userId === nextAssigneeId);
      if (!isProjectMember) {
        return NextResponse.json(
          { error: "Ce membre ne fait pas partie du projet. Ajoutez-le d'abord aux participants du projet." },
          { status: 400 }
        );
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
        ...(nextAssigneeId !== undefined ? { assigneeId: nextAssigneeId } : {}),
        ...(parsed.data.dueDate !== undefined
          ? { dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null }
          : {}),
        ...(parsed.data.order !== undefined ? { order: parsed.data.order } : {}),
      },
      include: {
        project: { select: { id: true, name: true, slug: true, category: true } },
        assignee: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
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

    if (
      nextAssigneeId &&
      nextAssigneeId !== existing.assigneeId &&
      nextAssigneeId !== auth.user.id
    ) {
      await createNotification({
        userId: nextAssigneeId,
        type: "TASK_ASSIGNED",
        title: "Tâche assignée",
        content: `${auth.user.fullName} vous a assigné : « ${updated.title} ».`,
        linkUrl: updated.projectId ? `/projects/${updated.projectId}` : "/tasks",
      });
    }

    return NextResponse.json({ task: updated });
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
