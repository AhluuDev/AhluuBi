import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getProjectAccess, requireUser } from "@/lib/auth";
import { createNotification, notifyMentions, safeErrorResponse } from "@/lib/services";
import { extractMentions } from "@/lib/utils";

const commentSchema = z.object({
  targetType: z.enum(["TASK", "RESOURCE", "IDEA"]),
  targetId: z.string().min(1),
  content: z.string().trim().min(1, "Le commentaire ne peut pas être vide.").max(2000),
});

const editCommentSchema = z.object({
  id: z.string().min(1),
  content: z.string().trim().min(1, "Le commentaire ne peut pas être vide.").max(2000),
});

export async function GET(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  const targetType = req.nextUrl.searchParams.get("targetType");
  const targetId = req.nextUrl.searchParams.get("targetId");
  if (!targetType || !targetId || !["TASK", "RESOURCE", "IDEA"].includes(targetType)) {
    return NextResponse.json({ error: "Paramètres requis." }, { status: 400 });
  }

  if (auth.user.role === "EXTERNE") {
    if (targetType !== "TASK") {
      return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    }
    const task = await prisma.task.findUnique({ where: { id: targetId }, select: { projectId: true } });
    if (!task?.projectId || task.projectId !== auth.user.guestProjectId) {
      return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    }
    const access = await getProjectAccess(auth.user, task.projectId);
    if (!access.canView) {
      return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    }
  }

  const comments = await prisma.comment.findMany({
    where: { targetType, targetId },
    include: {
      author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ comments });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = commentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    let allowedMentionIds: string[] | undefined;
    let groupMentionIds: string[] | undefined;
    let ideaTarget: { id: string; title: string; authorId: string; author: { pseudo: string } } | null = null;
    if (auth.user.role === "EXTERNE") {
      if (parsed.data.targetType !== "TASK") {
        return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
      }
      const task = await prisma.task.findUnique({
        where: { id: parsed.data.targetId },
        select: { projectId: true },
      });
      if (!task?.projectId || task.projectId !== auth.user.guestProjectId) {
        return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
      }
      const access = await getProjectAccess(auth.user, task.projectId);
      if (!access.canEdit) {
        return NextResponse.json({ error: "Projet clôturé ou accès refusé." }, { status: 403 });
      }
      allowedMentionIds = access.project?.members.map((m) => m.userId);
      groupMentionIds = allowedMentionIds;
    } else if (parsed.data.targetType === "TASK") {
      const task = await prisma.task.findUnique({
        where: { id: parsed.data.targetId },
        select: {
          project: {
            select: { leadId: true, members: { select: { userId: true } } },
          },
        },
      });
      if (task?.project) {
        groupMentionIds = Array.from(
          new Set([task.project.leadId, ...task.project.members.map((m) => m.userId)])
        );
      }
    } else if (parsed.data.targetType === "IDEA") {
      ideaTarget = await prisma.idea.findUnique({
        where: { id: parsed.data.targetId },
        select: { id: true, title: true, authorId: true, author: { select: { pseudo: true } } },
      });
      if (!ideaTarget) {
        return NextResponse.json({ error: "Idée introuvable." }, { status: 404 });
      }
    }

    const comment = await prisma.comment.create({
      data: {
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        authorId: auth.user.id,
        content: parsed.data.content.trim(),
      },
      include: {
        author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
      },
    });

    await notifyMentions({
      text: comment.content,
      authorId: auth.user.id,
      authorName: auth.user.fullName,
      title: "Mention dans un commentaire",
      allowedUserIds: allowedMentionIds,
      groupMemberIds: groupMentionIds,
      linkUrl:
        parsed.data.targetType === "IDEA"
          ? "/ideas"
          : parsed.data.targetType === "RESOURCE"
          ? "/resources"
          : "/tasks",
    });

    if (ideaTarget && ideaTarget.authorId !== auth.user.id) {
      const mentioned = extractMentions(comment.content);
      if (
        !mentioned.includes(ideaTarget.author.pseudo.toLowerCase()) &&
        !mentioned.includes("tous")
      ) {
        await createNotification({
          userId: ideaTarget.authorId,
          type: "COMMENT",
          title: "Nouveau commentaire sur votre idée",
          content: `${auth.user.fullName} a commenté « ${ideaTarget.title} » : "${comment.content.slice(0, 120)}"`,
          linkUrl: "/ideas",
        });
      }
    }

    return NextResponse.json({ comment }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = editCommentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const existing = await prisma.comment.findUnique({ where: { id: parsed.data.id } });
    if (!existing) {
      return NextResponse.json({ error: "Commentaire introuvable." }, { status: 404 });
    }
    if (existing.authorId !== auth.user.id && auth.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Seul l'auteur ou l'administrateur peut modifier ce commentaire." },
        { status: 403 }
      );
    }
    if (auth.user.role === "EXTERNE") {
      if (existing.targetType !== "TASK") {
        return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
      }
      const task = await prisma.task.findUnique({
        where: { id: existing.targetId },
        select: { projectId: true },
      });
      if (!task?.projectId || task.projectId !== auth.user.guestProjectId) {
        return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
      }
      const access = await getProjectAccess(auth.user, task.projectId);
      if (!access.canEdit) {
        return NextResponse.json({ error: "Projet clôturé ou accès refusé." }, { status: 403 });
      }
    }

    const comment = await prisma.comment.update({
      where: { id: parsed.data.id },
      data: { content: parsed.data.content.trim() },
      include: {
        author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
      },
    });

    return NextResponse.json({ comment });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "id requis." }, { status: 400 });
  }

  try {
    const existing = await prisma.comment.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Commentaire introuvable." }, { status: 404 });
    }
    if (existing.authorId !== auth.user.id && auth.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Seul l'auteur ou l'administrateur peut supprimer ce commentaire." },
        { status: 403 }
      );
    }
    if (auth.user.role === "EXTERNE") {
      if (existing.targetType !== "TASK") {
        return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
      }
      const task = await prisma.task.findUnique({
        where: { id: existing.targetId },
        select: { projectId: true },
      });
      if (!task?.projectId || task.projectId !== auth.user.guestProjectId) {
        return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
      }
      const access = await getProjectAccess(auth.user, task.projectId);
      if (!access.canEdit) {
        return NextResponse.json({ error: "Projet clôturé ou accès refusé." }, { status: 403 });
      }
    }

    await prisma.comment.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
