import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { activeAnnouncementWhere, ensureAnnouncementSchema } from "@/lib/announcements";
import {
  ensureTaskAssigneeSchema,
  normalizeTaskAssignees,
  TASK_ASSIGNEE_USER_SELECT,
} from "@/lib/tasks";
import { computeProgress } from "@/lib/utils";

export async function GET() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const user = auth.user;

  const isAdmin = user.role === "ADMIN";
  await Promise.all([ensureAnnouncementSchema(), ensureTaskAssigneeSchema()]);

  const myTaskWhere = {
    OR: [
      { assigneeId: user.id },
      { assignees: { some: { userId: user.id } } },
    ],
  };

  // Run independent dashboard queries in parallel for minimal latency
  const [
    myTasks,
    pendingTaskCount,
    projects,
    announcement,
    announcementCount,
    upcomingEvents,
    unreadNotifications,
  ] = await Promise.all([
    prisma.task.findMany({
      where: myTaskWhere,
      include: {
        project: {
          select: { id: true, name: true, slug: true, category: true },
        },
        assignee: {
          select: TASK_ASSIGNEE_USER_SELECT,
        },
        assignees: {
          include: { user: { select: TASK_ASSIGNEE_USER_SELECT } },
          orderBy: { assignedAt: "asc" },
        },
      },
      orderBy: [{ status: "asc" }, { dueDate: "asc" }, { order: "asc" }],
      take: 8,
    }),
    prisma.task.count({
      where: {
        ...myTaskWhere,
        status: { not: "TERMINEE" },
      },
    }),
    prisma.project.findMany({
      where: {
        status: { notIn: ["CLOTURE"] },
        ...(isAdmin
          ? {}
          : {
              OR: [{ leadId: user.id }, { members: { some: { userId: user.id } } }],
            }),
      },
      include: {
        lead: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
        tasks: { select: { status: true } },
        _count: { select: { members: true, tasks: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 5,
    }),
    prisma.announcement.findFirst({
      where: {
        isPinned: true,
        ...activeAnnouncementWhere(),
      },
      include: {
        author: { select: { id: true, fullName: true, pseudo: true } },
        pole: { select: { id: true, name: true, slug: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.announcement.count({
      where: activeAnnouncementWhere(),
    }),
    prisma.calendarEvent.findMany({
      where: { startAt: { gte: new Date(Date.now() - 1000 * 60 * 60 * 24) } },
      include: {
        pole: { select: { id: true, name: true, slug: true } },
      },
      orderBy: { startAt: "asc" },
      take: 4,
    }),
    prisma.notification.count({
      where: { userId: user.id, isRead: false },
    }),
  ]);

  // Sort so active tasks appear first, completed at bottom
  const sortedTasks = [...myTasks].map(normalizeTaskAssignees).sort((a, b) => {
    const aDone = a.status === "TERMINEE" ? 1 : 0;
    const bDone = b.status === "TERMINEE" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    const ad = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
    const bd = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
    return ad - bd;
  });

  const formattedProjects = projects.map((p) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    category: p.category,
    status: p.status,
    dueDate: p.dueDate,
    lead: p.lead,
    progress: computeProgress(p.tasks),
    memberCount: p._count.members,
    taskCount: p._count.tasks,
  }));

  // Recent discussions from public/team/accessible channels
  const userProjectIds = projects.map((p) => p.id);
  const recentMessages = await prisma.message.findMany({
    where: {
      deletedAt: null,
      channel: {
        OR: [
          { type: { in: ["GENERAL", "POLE", "TEAM"] } },
          { projectId: { in: userProjectIds } },
          { members: { some: { userId: user.id } } },
        ],
      },
    },
    include: {
      author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
      channel: { select: { id: true, name: true, slug: true, type: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  // Deduplicate by channel, pick most recent 3
  const seenChannels = new Set<string>();
  const discussions: typeof recentMessages = [];
  for (const m of recentMessages) {
    if (seenChannels.has(m.channelId)) continue;
    if (m.channel.type === "DM") continue;
    seenChannels.add(m.channelId);
    discussions.push(m);
    if (discussions.length >= 3) break;
  }

  return NextResponse.json({
    tasks: sortedTasks.slice(0, 6),
    pendingTaskCount,
    projects: formattedProjects,
    announcement,
    announcementCount,
    upcomingEvents,
    discussions,
    unreadNotifications,
  });
}
