import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireCoordinatorOrAdmin, requireUser } from "@/lib/auth";
import { createNotification, getPrimaryAdminEmail, safeErrorResponse } from "@/lib/services";
import { resolveAppUrl, sendNotificationEmail } from "@/lib/mailer";
import { isValidSafeUrl } from "@/lib/utils";

function normalizeOfficialUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export async function GET() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const hackathons = await prisma.hackathon.findMany({
    include: {
      createdBy: { select: { id: true, fullName: true } },
      teams: {
        include: {
          captain: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
          members: {
            where: { status: "ACCEPTE" },
            include: { user: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } } },
          },
        },
      },
      _count: { select: { teams: true, members: true } },
    },
    orderBy: { startDate: "desc" },
  });

  return NextResponse.json({
    hackathons: hackathons.map((h) => ({
      ...h,
      resources: (() => {
        try {
          return JSON.parse(h.resources || "[]");
        } catch {
          return [];
        }
      })(),
      teams: h.teams.map((t) => ({
        ...t,
        neededSkills: (() => {
          try {
            return JSON.parse(t.neededSkills || "[]");
          } catch {
            return [];
          }
        })(),
      })),
    })),
  });
}

const createHackathonSchema = z.object({
  name: z.string().min(3).max(120),
  theme: z.string().min(2).max(200),
  description: z.string().max(2000).optional(),
  rules: z.string().max(2000).optional(),
  officialUrl: z.string().nullable().optional(),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  registrationDeadline: z.string().min(1),
  minTeamSize: z.number().int().min(1).max(10).default(2),
  maxTeamSize: z.number().int().min(1).max(10).default(4),
});

export async function POST(req: NextRequest) {
  const auth = await requireCoordinatorOrAdmin();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = createHackathonSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }
    const officialUrl = normalizeOfficialUrl(parsed.data.officialUrl);
    if (officialUrl && !isValidSafeUrl(officialUrl)) {
      return NextResponse.json(
        { error: "Le lien du site du hackathon doit être une URL valide (http:// ou https://)." },
        { status: 400 }
      );
    }

    const hackathon = await prisma.hackathon.create({
      data: {
        name: parsed.data.name.trim(),
        theme: parsed.data.theme.trim(),
        description: parsed.data.description?.trim() || "",
        rules: parsed.data.rules?.trim() || "",
        officialUrl,
        startDate: new Date(parsed.data.startDate),
        endDate: new Date(parsed.data.endDate),
        registrationDeadline: new Date(parsed.data.registrationDeadline),
        minTeamSize: parsed.data.minTeamSize,
        maxTeamSize: parsed.data.maxTeamSize,
        createdById: auth.user.id,
      },
    });

    const recipients = await prisma.user.findMany({
      where: { status: "ACTIF", role: { not: "EXTERNE" }, id: { not: auth.user.id } },
      select: { id: true, email: true },
    });
    const startLabel = hackathon.startDate.toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    const deadlineLabel = hackathon.registrationDeadline.toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    await Promise.all(
      recipients.map((r) =>
        createNotification({
          userId: r.id,
          type: "SYSTEM",
          title: `Nouveau hackathon : ${hackathon.name}`,
          content: `Thème : ${hackathon.theme} · Début le ${startLabel}`,
          linkUrl: `/hackathons/${hackathon.id}`,
          sendEmail: false,
        })
      )
    );

    const adminEmail = await getPrimaryAdminEmail();
    const emailStats = await sendNotificationEmail({
      recipients: recipients.map((r) => r.email).filter(Boolean),
      badge: "Nouveau hackathon",
      badgeColor: "#FF6B1A",
      title: hackathon.name,
      metaLine: `Thème : ${hackathon.theme} · Début : ${startLabel} · Inscriptions jusqu’au ${deadlineLabel}`,
      content: hackathon.description || `Un nouveau hackathon vient d’être ouvert sur Ahluu Bi par ${auth.user.fullName}. Rejoignez ou formez une équipe !`,
      ctaLabel: "Voir le hackathon",
      replyTo: adminEmail,
      appUrl: resolveAppUrl(`/hackathons/${hackathon.id}`, req.nextUrl.origin),
    });

    return NextResponse.json({ hackathon, emailStats }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
