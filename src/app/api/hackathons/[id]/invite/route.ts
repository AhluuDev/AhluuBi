import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  ensureGuestSchema,
  generateSecureToken,
  hashToken,
  requireUser,
} from "@/lib/auth";
import { sendInvitationEmail } from "@/lib/mailer";
import { logActivity, safeErrorResponse } from "@/lib/services";
import { ROLE_LABELS } from "@/lib/utils";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const inviteExternalSchema = z.object({
  teamId: z.string().min(1, "Équipe requise."),
  fullName: z.string().trim().min(2, "Nom complet requis.").max(100),
  email: z.string().trim().toLowerCase().email("Adresse email invalide.").max(180),
  eventRole: z.string().trim().max(60).optional(),
});

function getBaseUrl(req: NextRequest): string {
  return (process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin).replace(/\/$/, "");
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  await ensureGuestSchema();
  const { id } = await context.params;
  const hackathon = await prisma.hackathon.findUnique({
    where: { id },
    include: {
      teams: { select: { id: true, captainId: true } },
    },
  });
  if (!hackathon) {
    return NextResponse.json({ error: "Hackathon introuvable." }, { status: 404 });
  }

  const managedTeamIds =
    auth.user.role === "ADMIN"
      ? hackathon.teams.map((t) => t.id)
      : hackathon.teams.filter((t) => t.captainId === auth.user.id).map((t) => t.id);

  if (managedTeamIds.length === 0) {
    return NextResponse.json({ invitations: [] });
  }

  const invitations = await prisma.invitation.findMany({
    where: {
      hackathonId: id,
      hackathonTeamId: { in: managedTeamIds },
      role: "EXTERNE",
      acceptedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      hackathonTeamId: true,
      hackathonRole: true,
      expiresAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ invitations });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    await ensureGuestSchema();
    const { id } = await context.params;
    const hackathon = await prisma.hackathon.findUnique({ where: { id } });
    if (!hackathon) {
      return NextResponse.json({ error: "Hackathon introuvable." }, { status: 404 });
    }
    if (hackathon.status === "TERMINE") {
      return NextResponse.json(
        { error: "Ce hackathon est terminé : impossible d'inviter un membre externe." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = inviteExternalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides." },
        { status: 400 }
      );
    }

    const team = await prisma.hackathonTeam.findUnique({
      where: { id: parsed.data.teamId },
      include: {
        members: { where: { status: "ACCEPTE" }, select: { id: true } },
      },
    });
    if (!team || team.hackathonId !== id) {
      return NextResponse.json({ error: "Équipe introuvable." }, { status: 404 });
    }
    if (team.captainId !== auth.user.id && auth.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Seul le responsable (capitaine) de l'équipe ou l'administrateur peut inviter un externe." },
        { status: 403 }
      );
    }
    if (team.members.length >= hackathon.maxTeamSize) {
      return NextResponse.json(
        { error: "Cette équipe a déjà atteint sa taille maximale." },
        { status: 400 }
      );
    }

    const existingUser = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (existingUser) {
      return NextResponse.json(
        {
          error:
            existingUser.role === "EXTERNE"
              ? "Cette personne possède déjà un compte externe sur la plateforme."
              : "Ce membre existe déjà dans le collectif : il peut demander à rejoindre l'équipe directement.",
        },
        { status: 409 }
      );
    }

    const rawToken = generateSecureToken(24);
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
    const cleanRole = parsed.data.eventRole?.trim() || "Invité externe";

    const invite = await prisma.$transaction(async (tx) => {
      await tx.invitation.deleteMany({
        where: {
          email: parsed.data.email,
          hackathonId: id,
          acceptedAt: null,
        },
      });
      return tx.invitation.create({
        data: {
          email: parsed.data.email,
          token: hashToken(rawToken),
          fullName: parsed.data.fullName,
          role: "EXTERNE",
          poleId: null,
          poleIds: "[]",
          teamIds: "[]",
          projectId: null,
          projectProfile: null,
          hackathonId: id,
          hackathonTeamId: team.id,
          hackathonRole: cleanRole,
          isCommunityManager: false,
          isClientManager: false,
          invitedById: auth.user.id,
          expiresAt,
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          hackathonTeamId: true,
          hackathonRole: true,
          expiresAt: true,
          createdAt: true,
        },
      });
    });

    const inviteUrl = `${getBaseUrl(req)}/invite/${rawToken}`;
    const emailResult = await sendInvitationEmail({
      to: parsed.data.email,
      fullName: parsed.data.fullName,
      inviteUrl,
      roleLabel: ROLE_LABELS.EXTERNE,
      hackathonName: hackathon.name,
      hackathonTeamName: team.name,
      invitedByName: auth.user.fullName,
      expiresAt,
    });

    await logActivity({
      userId: auth.user.id,
      action: "INVITE_HACKATHON_EXTERNAL",
      entityType: "INVITATION",
      entityId: invite.id,
      details: `Invitation externe hackathon envoyée à ${parsed.data.fullName} (${parsed.data.email}) pour l'équipe « ${team.name} » (${hackathon.name})${
        emailResult.sent ? " — email envoyé" : " — lien généré"
      }`,
    });

    return NextResponse.json(
      {
        invitation: invite,
        inviteUrl,
        emailSent: emailResult.sent,
        emailError: emailResult.error,
      },
      { status: 201 }
    );
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  await ensureGuestSchema();
  const { id } = await context.params;
  const inviteId = req.nextUrl.searchParams.get("inviteId");
  if (!inviteId) {
    return NextResponse.json({ error: "inviteId requis." }, { status: 400 });
  }

  const existing = await prisma.invitation.findFirst({
    where: { id: inviteId, hackathonId: id, role: "EXTERNE", acceptedAt: null },
  });
  if (!existing || !existing.hackathonTeamId) {
    return NextResponse.json({ error: "Invitation introuvable." }, { status: 404 });
  }

  const team = await prisma.hackathonTeam.findUnique({
    where: { id: existing.hackathonTeamId },
    select: { captainId: true },
  });
  if (!team || (team.captainId !== auth.user.id && auth.user.role !== "ADMIN")) {
    return NextResponse.json({ error: "Permission insuffisante." }, { status: 403 });
  }

  await prisma.invitation.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true });
}
