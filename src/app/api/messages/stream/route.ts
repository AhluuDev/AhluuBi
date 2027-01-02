import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { eventBus, type RealtimeEvent } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const channelId = req.nextUrl.searchParams.get("channelId") || null;

  if (user.role === "EXTERNE" && !channelId) {
    return new Response("Forbidden", { status: 403 });
  }

  // Authorize channel subscription if a specific channelId is requested
  if (channelId) {
    const channel = await prisma.channel.findUnique({
      where: { id: channelId },
      include: {
        members: { where: { userId: user.id }, select: { userId: true } },
        project: {
          select: {
            id: true,
            status: true,
            leadId: true,
            members: { where: { userId: user.id }, select: { userId: true } },
          },
        },
        hackathonTeam: {
          select: {
            hackathonId: true,
            captainId: true,
            hackathon: { select: { status: true } },
            members: {
              where: { userId: user.id, status: "ACCEPTE" },
              select: { userId: true },
            },
          },
        },
      },
    });
    if (!channel) {
      return new Response("Not Found", { status: 404 });
    }
    if (user.role === "EXTERNE") {
      const allowedProject =
        channel.type === "PROJECT" &&
        channel.project?.id === user.guestProjectId &&
        channel.project?.status !== "CLOTURE";
      const allowedHackathon =
        channel.type === "HACKATHON" &&
        Boolean(channel.hackathonTeam) &&
        channel.hackathonTeam?.hackathonId === user.guestHackathonId &&
        channel.hackathonTeam?.hackathon.status !== "TERMINE" &&
        (channel.members.length > 0 || (channel.hackathonTeam?.members.length || 0) > 0);
      if (!allowedProject && !allowedHackathon) {
        return new Response("Forbidden", { status: 403 });
      }
    } else {
      const isAdmin = user.role === "ADMIN";
      const isPublicChannel = ["GENERAL", "POLE", "TEAM"].includes(channel.type) && !channel.isPrivate;
      const isChannelMember = channel.members.length > 0;
      const isProjectMember =
        channel.project && (channel.project.leadId === user.id || channel.project.members.length > 0);
      const isHackathonMember =
        channel.hackathonTeam &&
        (channel.hackathonTeam.captainId === user.id || channel.hackathonTeam.members.length > 0);

      if (!isAdmin && !isPublicChannel && !isChannelMember && !isProjectMember && !isHackathonMember) {
        return new Response("Forbidden", { status: 403 });
      }
    }
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(`: connected\n\n`));

      const onEvent = (event: RealtimeEvent) => {
        if (event.type === "notification:new") {
          if (event.userId !== user.id) return;
        } else {
          // Only stream channel events when explicitly subscribed to that channel
          if (!channelId || event.channelId !== channelId) return;
        }
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // client closed stream
        }
      };

      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          clearInterval(heartbeat);
        }
      }, 25000);

      eventBus.on("realtime", onEvent);

      req.signal.addEventListener("abort", () => {
        clearInterval(heartbeat);
        eventBus.off("realtime", onEvent);
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
