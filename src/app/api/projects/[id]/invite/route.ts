import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  ensureGuestSchema,
  generateSecureToken,
  getProjectAccess,
  hashToken,
  requireUser,
} from "@/lib/auth";
import { sendInvitationEmail } from "@/lib/mailer";
import { ensureProjectSchema, parseNeededProfiles, resolveProjectProfile } from "@/lib/projects";
import { logActivity, safeErrorResponse } from "@/lib/services";
import { ROLE_LABELS } from "@/lib/utils";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const inviteExternalSchema = z.object({
  fullName: z.string().trim().min(2, "Nom complet requis.").max(100),
  email: z.string().trim().toLowerCase().email("Adresse email invalide.").max(180),
  projectProfile: z.string().trim().max(60).nullable().optional(),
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
  const access = await getProjectAccess(auth.user, id);
  if (!access.project) {
    return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  }
  if (!access.canManage) {
    return NextResponse.json({ error: "Permission insuffisante." }, { status: 403 });
  }

  const invitations = await prisma.invitation.findMany({
    where: {
      projectId: id,
      role: "EXTERNE",
      acceptedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      projectProfile: true,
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
    await Promise.all([ensureGuestSchema(), ensureProjectSchema()]);
    const { id } = await context.params;
    const access = await getProjectAccess(auth.user, id);
    if (!access.project) {
      return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
    }
    if (!access.canManage) {
      return NextResponse.json(
        { error: "Seul le Scrum Master du projet ou l'administrateur peut inviter un externe." },
        { status: 403 }
      );
    }
    if (access.isClosed) {
      return NextResponse.json(
        { error: "Ce projet est clôturé : impossible d'inviter un collaborateur." },
        { status: 403 }
      );
    }
    if (access.project.category !== "COLLABORATION") {
      return NextResponse.json(
        { error: "L'invitation externe est réservée aux projets de catégorie Collaboration." },
        { status: 400 }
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

    const existingUser = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (existingUser) {
      return NextResponse.json(
        {
          error:
            existingUser.role === "EXTERNE"
              ? "Cette personne possède déjà un compte externe sur la plateforme."
              : "Ce membre existe déjà dans le groupe : utilisez le bouton « Ajouter ».",
        },
        { status: 409 }
      );
    }

    const rawToken = generateSecureToken(24);
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
    const cleanProfile = resolveProjectProfile(
      parsed.data.projectProfile,
      parseNeededProfiles(access.project.neededProfiles)
    );

    const invite = await prisma.$transaction(async (tx) => {
      await tx.invitation.deleteMany({
        where: { email: parsed.data.email, projectId: id, acceptedAt: null },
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
          projectId: id,
          projectProfile: cleanProfile,
          isCommunityManager: false,
          isClientManager: false,
          invitedById: auth.user.id,
          expiresAt,
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          projectProfile: true,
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
      projectName: access.project.name,
      projectProfile: cleanProfile,
      invitedByName: auth.user.fullName,
      expiresAt,
    });

    await logActivity({
      userId: auth.user.id,
      projectId: id,
      action: "INVITE_EXTERNAL",
      entityType: "INVITATION",
      entityId: invite.id,
      details: `Invitation externe envoyée à ${parsed.data.fullName} (${parsed.data.email})${
        cleanProfile ? ` — ${cleanProfile}` : ""
      }${emailResult.sent ? ` — email envoyé` : " — lien généré"}`,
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

  const access = await getProjectAccess(auth.user, id);
  if (!access.project || !access.canManage) {
    return NextResponse.json({ error: "Permission insuffisante." }, { status: 403 });
  }

  const existing = await prisma.invitation.findFirst({
    where: { id: inviteId, projectId: id, role: "EXTERNE", acceptedAt: null },
  });
  if (!existing) {
    return NextResponse.json({ error: "Invitation introuvable." }, { status: 404 });
  }

  await prisma.invitation.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true });
}
