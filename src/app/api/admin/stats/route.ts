import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const [
    activeMembers,
    suspendedMembers,
    pendingInvitations,
    projectsCount,
    completedTasks,
    totalTasks,
    ideasCount,
    publishedVideos,
    recentLogs,
  ] = await Promise.all([
    prisma.user.count({ where: { status: "ACTIF" } }),
    prisma.user.count({ where: { status: "SUSPENDU" } }),
    prisma.invitation.count({ where: { acceptedAt: null, expiresAt: { gt: new Date() } } }),
    prisma.project.count(),
    prisma.task.count({ where: { status: "TERMINEE" } }),
    prisma.task.count(),
    prisma.idea.count(),
    prisma.videoProduction.count({ where: { stage: "PUBLIEE" } }),
    prisma.activityLog.findMany({
      include: {
        user: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
        project: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  return NextResponse.json({
    stats: {
      activeMembers,
      suspendedMembers,
      pendingInvitations,
      projectsCount,
      completedTasks,
      totalTasks,
      ideasCount,
      publishedVideos,
    },
    recentLogs,
  });
}
