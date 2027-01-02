import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { markChannelNotificationsRead, safeErrorResponse } from "@/lib/services";

export async function GET() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const userId = auth.user.id;
  const isAdmin = auth.user.role === "ADMIN";

  const channels = await prisma.channel.findMany({
    where: {
      OR: [
        { type: { in: ["GENERAL", "POLE", "TEAM"] } },
        ...(isAdmin
          ? [{ type: { in: ["PROJECT", "HACKATHON"] } }]
          : [{ project: { members: { some: { userId } } } }]),
        { members: { some: { userId } } },
      ],
    },
    include: {
      pole: { select: { id: true, slug: true, name: true, color: true } },
      team: { select: { id: true, slug: true, name: true } },
      project: { select: { id: true, name: true, category: true } },
      members: {
        select: {
          userId: true,
          lastReadAt: true,
          user: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
        },
      },
      messages: {
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 1,
        include: { author: { select: { fullName: true, pseudo: true } } },
      },
      _count: { select: { messages: true } },
    },
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });

  const fallbackCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const formatted = channels.map((ch) => {
    let displayName = ch.name;
    let dmPartner = null;
    if (ch.type === "DM") {
      const other = ch.members.find((m) => m.userId !== userId)?.user;
      if (other) {
        displayName = other.fullName;
        dmPartner = other;
      }
    }
    const myMembership = ch.members.find((m) => m.userId === userId);
    const lastReadAt = myMembership?.lastReadAt ?? fallbackCutoff;
    const latestMsg = ch.messages[0] || null;
    const hasUnread = Boolean(
      latestMsg &&
        latestMsg.authorId !== userId &&
        latestMsg.createdAt.getTime() > lastReadAt.getTime()
    );

    return {
      id: ch.id,
      slug: ch.slug,
      name: ch.name,
      displayName,
      description: ch.description,
      type: ch.type,
      isPrivate: ch.isPrivate,
      pole: ch.pole,
      team: ch.team,
      project: ch.project,
      dmPartner,
      hasUnread,
      lastMessage: latestMsg
        ? {
            content: latestMsg.content,
            createdAt: latestMsg.createdAt,
            authorId: latestMsg.authorId,
            author: latestMsg.author,
          }
        : null,
      messageCount: ch._count.messages,
    };
  });

  return NextResponse.json({ channels: formatted });
}

const createChannelSchema = z.object({
  type: z.enum(["DM", "GENERAL"]).default("DM"),
  targetUserId: z.string().optional(),
  name: z.string().min(2).max(60).optional(),
  description: z.string().max(250).optional(),
});

// POST: open/create a DM channel with another member, or admin creates a general channel
export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = createChannelSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    if (parsed.data.type === "DM") {
      const targetUserId = parsed.data.targetUserId;
      if (!targetUserId || targetUserId === auth.user.id) {
        return NextResponse.json({ error: "Destinataire invalide." }, { status: 400 });
      }
      const pair = [auth.user.id, targetUserId].sort();
      const slug = `dm-${pair.join("-")}`;

      let channel = await prisma.channel.findUnique({ where: { slug } });
      if (!channel) {
        const target = await prisma.user.findUnique({ where: { id: targetUserId } });
        if (!target) return NextResponse.json({ error: "Membre introuvable." }, { status: 404 });
        channel = await prisma.channel.create({
          data: {
            slug,
            name: `${auth.user.fullName.split(" ")[0]} & ${target.fullName.split(" ")[0]}`,
            type: "DM",
            isPrivate: true,
            members: {
              create: [
                { userId: auth.user.id, lastReadAt: new Date() },
                { userId: targetUserId, lastReadAt: new Date(0) },
              ],
            },
          },
        });
      }
      return NextResponse.json({ channel }, { status: 201 });
    }

    if (auth.user.role !== "ADMIN") {
      return NextResponse.json({ error: "Seul l'administrateur peut créer un canal collectif." }, { status: 403 });
    }
    const cleanName = (parsed.data.name || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "-");
    if (!cleanName) return NextResponse.json({ error: "Nom de canal requis." }, { status: 400 });
    const channel = await prisma.channel.create({
      data: {
        slug: `${cleanName}-${Date.now().toString(36)}`,
        name: cleanName,
        description: parsed.data.description || "",
        type: "GENERAL",
      },
    });
    return NextResponse.json({ channel }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

// PATCH: mark a channel as read for the current user
export async function PATCH(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const channelId = typeof body?.channelId === "string" ? body.channelId.trim() : "";
    if (!channelId) {
      return NextResponse.json({ error: "channelId requis." }, { status: 400 });
    }

    const ch = await prisma.channel.findUnique({
      where: { id: channelId },
      include: {
        members: { select: { userId: true } },
        project: { select: { status: true, members: { select: { userId: true } } } },
        hackathonTeam: {
          select: {
            hackathonId: true,
            hackathon: { select: { status: true } },
            members: { where: { status: "ACCEPTE" }, select: { userId: true } },
          },
        },
      },
    });
    if (!ch) return NextResponse.json({ error: "Canal introuvable." }, { status: 404 });

    let allowed = false;
    if (auth.user.role === "EXTERNE") {
      allowed =
        (ch.type === "PROJECT" &&
          Boolean(ch.projectId) &&
          ch.projectId === auth.user.guestProjectId &&
          ch.project?.status !== "CLOTURE") ||
        (ch.type === "HACKATHON" &&
          Boolean(ch.hackathonTeam) &&
          ch.hackathonTeam?.hackathonId === auth.user.guestHackathonId &&
          ch.hackathonTeam?.hackathon.status !== "TERMINE" &&
          (ch.members.some((m) => m.userId === auth.user.id) ||
            Boolean(ch.hackathonTeam?.members.some((m) => m.userId === auth.user.id))));
    } else if (["GENERAL", "POLE", "TEAM"].includes(ch.type)) {
      allowed = true;
    } else if (
      (ch.type === "PROJECT" || ch.type === "HACKATHON") &&
      (auth.user.role === "ADMIN" || ch.project?.members.some((m) => m.userId === auth.user.id))
    ) {
      allowed = true;
    } else if (ch.members.some((m) => m.userId === auth.user.id)) {
      allowed = true;
    }

    if (!allowed) {
      return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    }

    const now = new Date();
    const channelLinkPrefix = ch.projectId
      ? `/projects/${ch.projectId}?tab=chat`
      : `/messages?channel=${channelId}`;
    await Promise.all([
      prisma.channelMember.upsert({
        where: { channelId_userId: { channelId, userId: auth.user.id } },
        create: { channelId, userId: auth.user.id, lastReadAt: now },
        update: { lastReadAt: now },
      }),
      markChannelNotificationsRead(auth.user.id, channelLinkPrefix),
    ]);

    return NextResponse.json({ ok: true, lastReadAt: now.toISOString() });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
