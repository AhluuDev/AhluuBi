import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { createNotification, getPrimaryAdminEmail, safeErrorResponse } from "@/lib/services";
import { resolveAppUrl, sendNotificationEmail } from "@/lib/mailer";

const CALENDAR_TYPE_LABELS: Record<string, string> = {
  REUNION: "Réunion",
  DEADLINE: "Échéance",
  PUBLICATION: "Publication",
  SPRINT_REVIEW: "Revue de sprint",
  HACKATHON: "Hackathon",
  AUTRE: "Événement",
};

export async function GET() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const isAdmin = auth.user.role === "ADMIN";
  const [events, tasks, projects] = await Promise.all([
    prisma.calendarEvent.findMany({
      include: {
        pole: { select: { id: true, name: true, slug: true, color: true } },
        project: { select: { id: true, name: true } },
        createdBy: { select: { id: true, fullName: true } },
      },
      orderBy: { startAt: "asc" },
    }),
    prisma.task.findMany({
      where: {
        dueDate: { not: null },
        ...(isAdmin
          ? {}
          : {
              OR: [
                { assigneeId: auth.user.id },
                { project: { members: { some: { userId: auth.user.id } } } },
              ],
            }),
      },
      select: {
        id: true,
        title: true,
        dueDate: true,
        status: true,
        priority: true,
        project: { select: { id: true, name: true, category: true } },
      },
    }),
    prisma.project.findMany({
      where: {
        dueDate: { not: null },
        ...(isAdmin
          ? {}
          : { OR: [{ leadId: auth.user.id }, { members: { some: { userId: auth.user.id } } }] }),
      },
      select: { id: true, name: true, category: true, dueDate: true, status: true },
    }),
  ]);

  return NextResponse.json({ events, taskDeadlines: tasks, projectDeadlines: projects });
}

const createEventSchema = z.object({
  title: z.string().min(2).max(120),
  description: z.string().max(1000).optional(),
  type: z
    .enum(["REUNION", "DEADLINE", "PUBLICATION", "SPRINT_REVIEW", "HACKATHON", "AUTRE"])
    .default("REUNION"),
  startAt: z.string().min(1),
  endAt: z.string().nullable().optional(),
  poleId: z.string().nullable().optional(),
  projectId: z.string().nullable().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = createEventSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const event = await prisma.calendarEvent.create({
      data: {
        title: parsed.data.title.trim(),
        description: parsed.data.description?.trim() || "",
        type: parsed.data.type,
        startAt: new Date(parsed.data.startAt),
        endAt: parsed.data.endAt ? new Date(parsed.data.endAt) : null,
        poleId: parsed.data.poleId || null,
        projectId: parsed.data.projectId || null,
        createdById: auth.user.id,
      },
      include: { pole: { select: { id: true, name: true, slug: true } } },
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

    const typeLabel = CALENDAR_TYPE_LABELS[event.type] || "Événement";
    const startLabel = event.startAt.toLocaleString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    await Promise.all(
      recipients.map((r) =>
        createNotification({
          userId: r.id,
          type: "SYSTEM",
          title: `${typeLabel} : ${event.title}`,
          content: `${startLabel}${event.pole ? ` · ${event.pole.name}` : ""}`,
          linkUrl: "/calendar",
          sendEmail: false,
        })
      )
    );

    const adminEmail = await getPrimaryAdminEmail();
    const emailStats = await sendNotificationEmail({
      recipients: recipients.map((r) => r.email).filter(Boolean),
      badge: typeLabel,
      badgeColor: "#FFC93C",
      title: event.title,
      metaLine: `Ajouté par ${auth.user.fullName} · ${startLabel}${event.pole ? ` · ${event.pole.name}` : " · Toute l’équipe"}`,
      content: event.description || `Un nouvel événement (${typeLabel.toLowerCase()}) a été ajouté au calendrier Ahluu Bi.`,
      ctaLabel: "Voir le calendrier",
      replyTo: adminEmail,
      appUrl: resolveAppUrl("/calendar", req.nextUrl.origin),
    });

    return NextResponse.json({ event, emailStats }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id requis." }, { status: 400 });

  const ev = await prisma.calendarEvent.findUnique({ where: { id } });
  if (!ev) return NextResponse.json({ error: "Événement introuvable." }, { status: 404 });
  if (ev.createdById !== auth.user.id && auth.user.role !== "ADMIN" && auth.user.role !== "COORDINATEUR") {
    return NextResponse.json({ error: "Permission insuffisante." }, { status: 403 });
  }
  await prisma.calendarEvent.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
