import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireCoordinatorOrAdmin, requireUser } from "@/lib/auth";
import {
  activeAnnouncementWhere,
  ensureAnnouncementSchema,
  resolveAnnouncementExpiresAt,
} from "@/lib/announcements";
import { createNotification, getPrimaryAdminEmail, safeErrorResponse } from "@/lib/services";
import { resolveAppUrl, sendAnnouncementEmail } from "@/lib/mailer";

const createDurationEnum = z.enum(["24h", "3d", "7d", "14d", "30d", "never"]);
const updateDurationEnum = z.enum(["keep", "24h", "3d", "7d", "14d", "30d", "never"]);

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  await ensureAnnouncementSchema();
  const includeExpired = req.nextUrl.searchParams.get("includeExpired") === "1";

  const announcements = await prisma.announcement.findMany({
    where: includeExpired ? undefined : activeAnnouncementWhere(),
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
  duration: createDurationEnum.optional(),
  expiresAt: z.string().nullable().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireCoordinatorOrAdmin();
  if ("error" in auth) return auth.error;

  try {
    await ensureAnnouncementSchema();
    const body = await req.json();
    const parsed = createAnnouncementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const expiry = resolveAnnouncementExpiresAt({
      duration: parsed.data.duration,
      expiresAt: parsed.data.expiresAt,
      defaultDuration: "7d",
    });
    if (!expiry.ok) {
      return NextResponse.json({ error: expiry.error }, { status: 400 });
    }

    const announcement = await prisma.announcement.create({
      data: {
        title: parsed.data.title.trim(),
        content: parsed.data.content.trim(),
        poleId: parsed.data.poleId || null,
        isPinned: parsed.data.isPinned,
        expiresAt: expiry.value,
        authorId: auth.user.id,
      },
      include: {
        author: { select: { id: true, fullName: true, pseudo: true } },
        pole: { select: { id: true, name: true, slug: true } },
      },
    });

    const recipients = await prisma.user.findMany({
      where: {
        status: "ACTIF",
        id: { not: auth.user.id },
        ...(parsed.data.poleId
          ? {
              OR: [
                { role: "ADMIN" },
                { poleId: parsed.data.poleId },
                { poles: { some: { poleId: parsed.data.poleId } } },
              ],
            }
          : {}),
      },
      select: { id: true, email: true },
    });
    await Promise.all(
      recipients.map((r) =>
        createNotification({
          userId: r.id,
          type: "ANNOUNCEMENT",
          title: `Annonce : ${announcement.title}`,
          content: announcement.content.slice(0, 140),
          linkUrl: "/",
          sendEmail: false,
        })
      )
    );

    const adminEmail = await getPrimaryAdminEmail();
    const emailStats = await sendAnnouncementEmail({
      recipients: recipients.map((r) => r.email).filter(Boolean),
      title: announcement.title,
      content: announcement.content,
      authorName: auth.user.fullName,
      poleName: announcement.pole?.name || null,
      expiresAt: announcement.expiresAt,
      replyTo: adminEmail,
      appUrl: resolveAppUrl("/", req.nextUrl.origin),
    });

    return NextResponse.json({ announcement, emailStats }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

const updateAnnouncementSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(2, "Titre requis (2 caractères min).").max(120),
  content: z.string().trim().min(2, "Message requis (2 caractères min).").max(1000),
  duration: updateDurationEnum.optional(),
  expiresAt: z.string().nullable().optional(),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    await ensureAnnouncementSchema();
    const body = await req.json();
    const parsed = updateAnnouncementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Données invalides." }, { status: 400 });
    }

    const existing = await prisma.announcement.findUnique({ where: { id: parsed.data.id } });
    if (!existing) {
      return NextResponse.json({ error: "Annonce introuvable." }, { status: 404 });
    }
    if (existing.authorId !== auth.user.id && auth.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Seul l'auteur de cette annonce ou l'administrateur peut la modifier." },
        { status: 403 }
      );
    }

    const expiry = resolveAnnouncementExpiresAt({
      duration: parsed.data.duration,
      expiresAt: parsed.data.expiresAt,
    });
    if (!expiry.ok) {
      return NextResponse.json({ error: expiry.error }, { status: 400 });
    }

    const announcement = await prisma.announcement.update({
      where: { id: existing.id },
      data: {
        title: parsed.data.title,
        content: parsed.data.content,
        ...(expiry.shouldUpdate ? { expiresAt: expiry.value } : {}),
      },
      include: {
        author: { select: { id: true, fullName: true, pseudo: true } },
        pole: { select: { id: true, name: true, slug: true } },
      },
    });

    return NextResponse.json({ announcement });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    await ensureAnnouncementSchema();
    const id = req.nextUrl.searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json({ error: "id requis." }, { status: 400 });
    }

    const existing = await prisma.announcement.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Annonce introuvable." }, { status: 404 });
    }
    if (existing.authorId !== auth.user.id && auth.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Seul l'auteur de cette annonce ou l'administrateur peut la supprimer." },
        { status: 403 }
      );
    }

    await prisma.announcement.delete({ where: { id: existing.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
