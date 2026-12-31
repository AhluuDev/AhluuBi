import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { activeAnnouncementWhere, ensureAnnouncementSchema } from "@/lib/announcements";

function toIso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

export async function GET() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const user = auth.user;
  const isAdmin = user.role === "ADMIN";

  await ensureAnnouncementSchema();

  const [
    latestAnnouncement,
    latestMessage,
    latestIdea,
    latestHackathon,
    latestCalendar,
    latestResource,
    unreadNotifRows,
  ] = await Promise.all([
    prisma.announcement.findFirst({
      where: {
        authorId: { not: user.id },
        ...activeAnnouncementWhere(),
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.message.findFirst({
      where: {
        deletedAt: null,
        authorId: { not: user.id },
        ...(isAdmin
          ? {}
          : {
              channel: {
                OR: [
                  { type: { in: ["GENERAL", "POLE", "TEAM"] } },
                  { members: { some: { userId: user.id } } },
                  { project: { members: { some: { userId: user.id } } } },
                ],
              },
            }),
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.idea.findFirst({
      where: { authorId: { not: user.id } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.hackathon.findFirst({
      where: { createdById: { not: user.id } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.calendarEvent.findFirst({
      where: { createdById: { not: user.id } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.resource.findFirst({
      where: {
        authorId: { not: user.id },
        ...(isAdmin
          ? {}
          : {
              OR: [
                { isPublicToGroup: true },
                { project: { members: { some: { userId: user.id } } } },
              ],
            }),
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.notification.findMany({
      where: { userId: user.id, isRead: false },
      orderBy: { createdAt: "desc" },
      select: { type: true, linkUrl: true, createdAt: true },
      take: 100,
    }),
  ]);

  const unreadNotif: Record<string, string | null> = {};
  const bump = (key: string, date: Date) => {
    const iso = date.toISOString();
    if (!unreadNotif[key] || iso > unreadNotif[key]!) {
      unreadNotif[key] = iso;
    }
  };

  for (const n of unreadNotifRows) {
    if (n.type === "PROJECT_INVITE") bump("/projects", n.createdAt);
    else if (n.type === "TASK_ASSIGNED") bump("/tasks", n.createdAt);
    else if (n.type === "IDEA_VALIDATED") bump("/ideas", n.createdAt);
    else if (n.type === "HACKATHON_REQUEST") bump("/hackathons", n.createdAt);
    else if (n.type === "ANNOUNCEMENT") bump("/", n.createdAt);
    else if (n.type === "MESSAGE") {
      if (n.linkUrl?.startsWith("/projects/")) bump("/projects", n.createdAt);
      bump("/messages", n.createdAt);
    } else if (n.type === "MENTION") {
      if (n.linkUrl?.startsWith("/ideas")) bump("/ideas", n.createdAt);
      else if (n.linkUrl?.startsWith("/tasks")) bump("/tasks", n.createdAt);
      else if (n.linkUrl?.startsWith("/resources")) bump("/resources", n.createdAt);
      else bump("/messages", n.createdAt);
    } else if (n.type === "COMMENT") {
      if (n.linkUrl?.startsWith("/ideas")) bump("/ideas", n.createdAt);
      else if (n.linkUrl?.startsWith("/tasks")) bump("/tasks", n.createdAt);
      else if (n.linkUrl?.startsWith("/resources")) bump("/resources", n.createdAt);
    }
    else if (n.type === "SYSTEM") {
      if (n.linkUrl?.startsWith("/hackathons")) bump("/hackathons", n.createdAt);
      else if (n.linkUrl?.startsWith("/calendar")) bump("/calendar", n.createdAt);
    }
  }

  return NextResponse.json({
    latest: {
      "/": toIso(latestAnnouncement?.createdAt),
      "/messages": toIso(latestMessage?.createdAt),
      "/ideas": toIso(latestIdea?.createdAt),
      "/hackathons": toIso(latestHackathon?.createdAt),
      "/calendar": toIso(latestCalendar?.createdAt),
      "/resources": toIso(latestResource?.createdAt),
    },
    unreadNotif,
    unreadNotifications: unreadNotifRows.length,
  });
}
