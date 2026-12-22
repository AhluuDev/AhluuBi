import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  if (q.length < 2) {
    return NextResponse.json({ projects: [], tasks: [], members: [], resources: [], messages: [] });
  }

  const isAdmin = auth.user.role === "ADMIN";
  const projectFilter = isAdmin
    ? {}
    : { OR: [{ leadId: auth.user.id }, { members: { some: { userId: auth.user.id } } }] };

  const [projects, tasks, members, resources, messages] = await Promise.all([
    prisma.project.findMany({
      where: {
        AND: [
          projectFilter,
          { OR: [{ name: { contains: q } }, { description: { contains: q } }] },
        ],
      },
      select: { id: true, name: true, category: true, status: true },
      take: 5,
    }),
    prisma.task.findMany({
      where: {
        AND: [
          isAdmin
            ? {}
            : {
                OR: [
                  { assigneeId: auth.user.id },
                  { project: { members: { some: { userId: auth.user.id } } } },
                ],
              },
          { OR: [{ title: { contains: q } }, { description: { contains: q } }] },
        ],
      },
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        project: { select: { id: true, name: true } },
      },
      take: 5,
    }),
    prisma.user.findMany({
      where: {
        status: "ACTIF",
        NOT: {
          role: "ADMIN",
          poleId: null,
          poles: { none: {} },
          teams: { none: {} },
        },
        OR: [
          { fullName: { contains: q } },
          { pseudo: { contains: q } },
          { skills: { contains: q } },
        ],
      },
      select: {
        id: true,
        fullName: true,
        pseudo: true,
        avatarColor: true,
        pole: { select: { name: true, slug: true } },
      },
      take: 5,
    }),
    prisma.resource.findMany({
      where: {
        AND: [
          { OR: [{ isPublicToGroup: true }, { authorId: auth.user.id }] },
          {
            OR: [
              { title: { contains: q } },
              { description: { contains: q } },
              { tags: { contains: q } },
              { category: { contains: q } },
            ],
          },
        ],
      },
      select: { id: true, title: true, type: true, category: true },
      take: 5,
    }),
    prisma.message.findMany({
      where: {
        deletedAt: null,
        content: { contains: q },
        channel: {
          OR: [
            { type: { in: ["GENERAL", "POLE", "TEAM"] } },
            { members: { some: { userId: auth.user.id } } },
          ],
        },
      },
      select: {
        id: true,
        content: true,
        createdAt: true,
        channel: { select: { id: true, name: true } },
        author: { select: { fullName: true } },
      },
      take: 5,
    }),
  ]);

  return NextResponse.json({ projects, tasks, members, resources, messages });
}
