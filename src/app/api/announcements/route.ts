import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireCoordinatorOrAdmin, requireUser } from "@/lib/auth";
import { createNotification, safeErrorResponse } from "@/lib/services";

export async function GET() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const announcements = await prisma.announcement.findMany({
    include: {
      author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
      pole: { select: { id: true, name: true, slug: true } },
    },
    orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
    take: 30,
  });
  return NextResponse.json({ announcements });
}

const createAnnouncementSchema = z.object({
  title: z.string().min(2).max(120),
  content: z.string().min(2).max(1000),
  poleId: z.string().nullable().optional(),
  isPinned: z.boolean().default(true),
});

export async function POST(req: NextRequest) {
  const auth = await requireCoordinatorOrAdmin();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = createAnnouncementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const announcement = await prisma.announcement.create({
      data: {
        title: parsed.data.title.trim(),
        content: parsed.data.content.trim(),
        poleId: parsed.data.poleId || null,
        isPinned: parsed.data.isPinned,
        authorId: auth.user.id,
      },
      include: {
        author: { select: { id: true, fullName: true, pseudo: true } },
        pole: { select: { id: true, name: true, slug: true } },
      },
    });

    const recipients = await prisma.user.findMany({
      where: { status: "ACTIF", id: { not: auth.user.id } },
      select: { id: true },
    });
    await Promise.all(
      recipients.map((r) =>
        createNotification({
          userId: r.id,
          type: "ANNOUNCEMENT",
          title: `Annonce : ${announcement.title}`,
          content: announcement.content.slice(0, 140),
          linkUrl: "/",
        })
      )
    );

    return NextResponse.json({ announcement }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireCoordinatorOrAdmin();
  if ("error" in auth) return auth.error;
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id requis." }, { status: 400 });
  await prisma.announcement.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
