import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
  }

  if (user.role === "EXTERNE") {
    const project = user.guestProjectId
      ? await prisma.project.findUnique({
          where: { id: user.guestProjectId },
          select: { name: true, status: true },
        })
      : null;
    const guestProjectClosed = !project || project.status === "CLOTURE";
    return NextResponse.json({
      user,
      unreadNotifications: 0,
      guestProjectClosed,
      guestProjectName: project?.name || null,
    });
  }

  const unreadNotifications = await prisma.notification.count({
    where: { userId: user.id, isRead: false },
  });

  return NextResponse.json({
    user,
    unreadNotifications,
    guestProjectClosed: false,
    guestProjectName: null,
  });
}
