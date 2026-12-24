import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, type SafeUser } from "@/lib/auth";
import { emitRealtime } from "@/lib/events";
import { notifyMentions, safeErrorResponse } from "@/lib/services";

async function canAccessChannel(user: SafeUser, channelId: string) {
  const ch = await prisma.channel.findUnique({
    where: { id: channelId },
    include: {
      members: { select: { userId: true } },
      project: { include: { members: { select: { userId: true } } } },
    },
  });
  if (!ch) return null;
  if (user.role === "EXTERNE") {
    if (
      ch.type === "PROJECT" &&
      ch.projectId &&
      ch.projectId === user.guestProjectId &&
      ch.project?.status !== "CLOTURE"
    ) {
      return ch;
    }
    return false;
  }
  if (ch.type === "GENERAL" || ch.type === "POLE" || ch.type === "TEAM") return ch;
  if (
    (ch.type === "PROJECT" || ch.type === "HACKATHON") &&
    (user.role === "ADMIN" || ch.project?.members.some((m) => m.userId === user.id))
  ) {
    return ch;
  }
  if (ch.members.some((m) => m.userId === user.id)) return ch;
  return false;
}

export async function GET(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  const channelId = req.nextUrl.searchParams.get("channelId");
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  if (!channelId) {
    return NextResponse.json({ error: "channelId requis." }, { status: 400 });
  }

  const access = await canAccessChannel(auth.user, channelId);
  if (access === null) return NextResponse.json({ error: "Canal introuvable." }, { status: 404 });
  if (access === false) return NextResponse.json({ error: "Accès refusé à ce canal." }, { status: 403 });

  const messages = await prisma.message.findMany({
    where: {
      channelId,
      deletedAt: null,
      ...(q ? { content: { contains: q } } : {}),
    },
    include: {
      author: {
        select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true, role: true },
      },
      replyTo: {
        select: {
          id: true,
          content: true,
          attachments: true,
          author: { select: { fullName: true, pseudo: true } },
        },
      },
      reactions: {
        include: { user: { select: { id: true, fullName: true } } },
      },
    },
    orderBy: { createdAt: "asc" },
    take: 150,
  });

  const formatted = messages.map((m) => ({
    ...m,
    attachments: (() => {
      try {
        return JSON.parse(m.attachments || "[]");
      } catch {
        return [];
      }
    })(),
  }));

  return NextResponse.json({ messages: formatted });
}

const sendMessageSchema = z.object({
  channelId: z.string().min(1),
  content: z.string().max(4000).default(""),
  replyToId: z.string().nullable().optional(),
  attachments: z
    .array(
      z.object({
        name: z.string(),
        url: z.string(),
        mimeType: z.string().optional(),
        size: z.number().optional(),
        durationSec: z.number().min(0).max(600).optional(),
      })
    )
    .optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = sendMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }
    const hasContent = parsed.data.content.trim().length > 0;
    const hasAttachments = (parsed.data.attachments?.length || 0) > 0;
    if (!hasContent && !hasAttachments) {
      return NextResponse.json({ error: "Le message est vide." }, { status: 400 });
    }

    const access = await canAccessChannel(auth.user, parsed.data.channelId);
    if (access === null) return NextResponse.json({ error: "Canal introuvable." }, { status: 404 });
    if (access === false) return NextResponse.json({ error: "Accès refusé à ce canal." }, { status: 403 });

    const created = await prisma.message.create({
      data: {
        channelId: parsed.data.channelId,
        authorId: auth.user.id,
        content: parsed.data.content.trim(),
        replyToId: parsed.data.replyToId || null,
        attachments: JSON.stringify(parsed.data.attachments || []),
      },
      include: {
        author: {
          select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true, role: true },
        },
        replyTo: {
          select: {
            id: true,
            content: true,
            attachments: true,
            author: { select: { fullName: true, pseudo: true } },
          },
        },
        reactions: {
          include: { user: { select: { id: true, fullName: true } } },
        },
      },
    });

    const formatted = {
      ...created,
      attachments: parsed.data.attachments || [],
    };

    emitRealtime({
      type: "message:new",
      channelId: created.channelId,
      payload: formatted,
    });

    if (hasContent) {
      const allowedUserIds =
        access.type === "PROJECT" && access.project
          ? access.project.members.map((m) => m.userId)
          : undefined;
      await notifyMentions({
        text: created.content,
        authorId: auth.user.id,
        authorName: auth.user.fullName,
        title: `Mention dans #${access.name}`,
        linkUrl: access.projectId ? `/projects/${access.projectId}` : `/messages?channel=${access.id}`,
        allowedUserIds,
      });
    }

    return NextResponse.json({ message: formatted }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

// PATCH: toggle emoji reaction OR pin/unpin message (Admin/Coordinateur)
export async function PATCH(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const { messageId, emoji, togglePin } = body as {
      messageId?: string;
      emoji?: string;
      togglePin?: boolean;
    };
    if (!messageId) return NextResponse.json({ error: "messageId requis." }, { status: 400 });

    const msg = await prisma.message.findUnique({ where: { id: messageId } });
    if (!msg) return NextResponse.json({ error: "Message introuvable." }, { status: 404 });

    const access = await canAccessChannel(auth.user, msg.channelId);
    if (!access) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });

    if (togglePin) {
      if (auth.user.role !== "ADMIN" && auth.user.role !== "COORDINATEUR") {
        return NextResponse.json({ error: "Réservé aux admins et coordinateurs." }, { status: 403 });
      }
      const updated = await prisma.message.update({
        where: { id: messageId },
        data: { isPinned: !msg.isPinned },
      });
      emitRealtime({ type: "message:update", channelId: msg.channelId, payload: updated });
      return NextResponse.json({ isPinned: updated.isPinned });
    }

    if (emoji) {
      const existing = await prisma.messageReaction.findUnique({
        where: { messageId_userId_emoji: { messageId, userId: auth.user.id, emoji } },
      });
      if (existing) {
        await prisma.messageReaction.delete({ where: { id: existing.id } });
      } else {
        await prisma.messageReaction.create({
          data: { messageId, userId: auth.user.id, emoji },
        });
      }
      const reactions = await prisma.messageReaction.findMany({
        where: { messageId },
        include: { user: { select: { id: true, fullName: true } } },
      });
      emitRealtime({
        type: "reaction:update",
        channelId: msg.channelId,
        payload: { messageId, reactions },
      });
      return NextResponse.json({ reactions });
    }

    return NextResponse.json({ error: "Action invalide." }, { status: 400 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id requis." }, { status: 400 });

  const msg = await prisma.message.findUnique({ where: { id } });
  if (!msg) return NextResponse.json({ error: "Message introuvable." }, { status: 404 });

  if (auth.user.role === "EXTERNE") {
    const access = await canAccessChannel(auth.user, msg.channelId);
    if (!access) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  if (msg.authorId !== auth.user.id && auth.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Permission insuffisante." }, { status: 403 });
  }

  await prisma.message.update({ where: { id }, data: { deletedAt: new Date() } });
  emitRealtime({ type: "message:delete", channelId: msg.channelId, payload: { id } });
  return NextResponse.json({ ok: true });
}
