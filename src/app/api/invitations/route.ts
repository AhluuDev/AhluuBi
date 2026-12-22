import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  createSession,
  generateSecureToken,
  hashPassword,
  hashToken,
  requireAdmin,
  serializeUser,
  USER_RELATIONS_INCLUDE,
} from "@/lib/auth";
import { isSmtpConfigured, sendInvitationEmail } from "@/lib/mailer";
import { logActivity, safeErrorResponse } from "@/lib/services";
import { AVATAR_COLORS, POLE_ROLE_LABELS, ROLE_LABELS, safeJsonParse, slugify } from "@/lib/utils";
import { gmailSchema } from "@/lib/validation";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const poleRoleEnum = z.enum(["RESPONSABLE", "COORDINATEUR", "MEMBRE"]);

const poleAssignmentSchema = z.object({
  poleId: z.string().min(1),
  poleRole: poleRoleEnum.default("MEMBRE"),
});

const createInviteSchema = z
  .object({
    email: gmailSchema,
    fullName: z.string().trim().min(2, "Nom complet requis."),
    role: z.enum(["ADMIN", "COORDINATEUR", "MEMBRE"]).default("MEMBRE"),
    poleId: z.string().optional(),
    poleIds: z.array(z.string().min(1)).max(2, "Un membre peut appartenir à 2 pôles maximum.").optional(),
    poleAssignments: z
      .array(poleAssignmentSchema)
      .max(2, "Un membre peut appartenir à 2 pôles maximum.")
      .optional(),
    teamIds: z.array(z.string()).min(1, "Sélectionnez au moins une équipe permanente."),
    isCommunityManager: z.boolean().default(false),
    isClientManager: z.boolean().default(false),
  })
  .refine(
    (data) =>
      (data.poleAssignments && data.poleAssignments.length > 0) ||
      (data.poleIds && data.poleIds.length > 0) ||
      Boolean(data.poleId),
    {
      message: "Sélectionnez au moins un pôle.",
    }
  );

const resendInviteSchema = z.object({
  id: z.string().min(1, "Identifiant d'invitation requis."),
});

const acceptInviteSchema = z.object({
  token: z.string().min(10),
  pseudo: z
    .string()
    .min(2, "Le pseudo doit contenir au moins 2 caractères.")
    .max(30)
    .regex(/^[a-zA-Z0-9_.-]+$/, "Caractères autorisés : lettres, chiffres, _, ., -"),
  password: z.string().min(8, "Le mot de passe doit contenir au moins 8 caractères."),
  bio: z.string().max(400).optional(),
  skills: z.array(z.string()).optional(),
  githubUrl: z.string().optional(),
});

function getBaseUrl(req: NextRequest): string {
  return (process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin).replace(/\/$/, "");
}

function getInvitePoleAssignments(invite: {
  poleId: string | null;
  poleIds?: string | null;
  poleRoles?: string | null;
}): { poleId: string; poleRole: string }[] {
  const parsedIds = safeJsonParse<string[]>(invite.poleIds, []);
  const roleMap = safeJsonParse<Record<string, string>>(invite.poleRoles, {});
  const ids = Array.from(new Set(parsedIds.filter(Boolean)));
  const finalIds = ids.length > 0 ? ids : invite.poleId ? [invite.poleId] : [];
  return finalIds.map((poleId) => ({
    poleId,
    poleRole: roleMap[poleId] && POLE_ROLE_LABELS[roleMap[poleId]] ? roleMap[poleId] : "MEMBRE",
  }));
}

function formatPoleSummaryForEmail(poles: { name: string; poleRole: string }[]): string {
  return poles
    .map((p) => `${p.name} (${POLE_ROLE_LABELS[p.poleRole] || p.poleRole})`)
    .join(" & ");
}

// GET: admin lists all invitations (+ SMTP status), OR public checks single token via ?token=...
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  if (token) {
    const invite = await prisma.invitation.findUnique({
      where: { token: hashToken(token) },
      include: { pole: { select: { id: true, name: true, slug: true, color: true, softBg: true } } },
    });
    if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
      return NextResponse.json({ error: "Invitation invalide ou expirée." }, { status: 404 });
    }
    const assignments = getInvitePoleAssignments(invite);
    const roleByPole = new Map(assignments.map((a) => [a.poleId, a.poleRole]));
    const teamIds: string[] = safeJsonParse<string[]>(invite.teamIds, []);
    const [polesRaw, teams] = await Promise.all([
      prisma.pole.findMany({
        where: { id: { in: assignments.map((a) => a.poleId) } },
        select: { id: true, name: true, slug: true, color: true, softBg: true },
      }),
      prisma.team.findMany({
        where: { id: { in: teamIds } },
        select: { id: true, name: true },
      }),
    ]);
    const poles = polesRaw.map((p) => ({ ...p, poleRole: roleByPole.get(p.id) || "MEMBRE" }));
    return NextResponse.json({
      invitation: {
        email: invite.email,
        fullName: invite.fullName,
        role: invite.role,
        pole: poles[0] ?? (invite.pole ? { ...invite.pole, poleRole: "MEMBRE" } : null),
        poles: poles.length > 0 ? poles : invite.pole ? [{ ...invite.pole, poleRole: "MEMBRE" }] : [],
        teams,
        isCommunityManager: invite.isCommunityManager,
        isClientManager: invite.isClientManager,
        suggestedPseudo: slugify(invite.fullName.split(" ")[0] || "membre"),
      },
    });
  }

  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const [invitations, allPoles] = await Promise.all([
    prisma.invitation.findMany({
      include: {
        pole: { select: { id: true, name: true, slug: true, color: true, softBg: true } },
        invitedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.pole.findMany({
      select: { id: true, name: true, slug: true, color: true, softBg: true },
    }),
  ]);
  const poleById = new Map(allPoles.map((p) => [p.id, p]));

  return NextResponse.json({
    invitations: invitations.map((inv) => {
      const assignments = getInvitePoleAssignments(inv);
      const poles = assignments
        .map((a) => {
          const p = poleById.get(a.poleId);
          return p ? { ...p, poleRole: a.poleRole } : null;
        })
        .filter((p): p is NonNullable<typeof p> => Boolean(p));
      return {
        ...inv,
        poleIds: assignments.map((a) => a.poleId),
        poles: poles.length > 0 ? poles : inv.pole ? [{ ...inv.pole, poleRole: "MEMBRE" }] : [],
      };
    }),
    smtpConfigured: isSmtpConfigured(),
  });
}

// POST: admin creates a single-use invitation link (Gmail only, 1 or 2 poles with independent role per pole) and sends email if SMTP is configured
export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = createInviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides." },
        { status: 400 }
      );
    }

    const email = parsed.data.email;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "Un compte avec cette adresse Gmail existe déjà." }, { status: 409 });
    }

    let requestedAssignments: { poleId: string; poleRole: string }[] = [];
    if (parsed.data.poleAssignments && parsed.data.poleAssignments.length > 0) {
      const seen = new Set<string>();
      for (const a of parsed.data.poleAssignments) {
        if (!seen.has(a.poleId)) {
          seen.add(a.poleId);
          requestedAssignments.push({ poleId: a.poleId, poleRole: a.poleRole });
        }
      }
    } else if (parsed.data.poleIds && parsed.data.poleIds.length > 0) {
      requestedAssignments = Array.from(new Set(parsed.data.poleIds)).map((poleId) => ({
        poleId,
        poleRole: "MEMBRE",
      }));
    } else if (parsed.data.poleId) {
      requestedAssignments = [{ poleId: parsed.data.poleId, poleRole: "MEMBRE" }];
    }

    const roleByPole = new Map(requestedAssignments.map((a) => [a.poleId, a.poleRole]));

    const [polesRaw, teams] = await Promise.all([
      prisma.pole.findMany({
        where: { id: { in: requestedAssignments.map((a) => a.poleId) } },
        select: { id: true, name: true, slug: true, color: true, softBg: true },
      }),
      prisma.team.findMany({ where: { id: { in: parsed.data.teamIds } }, select: { id: true, name: true } }),
    ]);
    if (polesRaw.length === 0) {
      return NextResponse.json({ error: "Pôle introuvable." }, { status: 400 });
    }
    if (teams.length === 0) {
      return NextResponse.json({ error: "Aucune équipe permanente valide sélectionnée." }, { status: 400 });
    }

    const poles = polesRaw.map((p) => ({ ...p, poleRole: roleByPole.get(p.id) || "MEMBRE" }));
    const orderedPoleIds = poles.map((p) => p.id);
    const poleRolesObj = Object.fromEntries(poles.map((p) => [p.id, p.poleRole]));
    const rawToken = generateSecureToken(24);
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

    // Replace any stale pending invitation for the same Gmail address
    const invite = await prisma.$transaction(async (tx) => {
      await tx.invitation.deleteMany({ where: { email, acceptedAt: null } });
      return tx.invitation.create({
        data: {
          email,
          token: hashToken(rawToken),
          fullName: parsed.data.fullName,
          role: parsed.data.role,
          poleId: orderedPoleIds[0],
          poleIds: JSON.stringify(orderedPoleIds),
          poleRoles: JSON.stringify(poleRolesObj),
          teamIds: JSON.stringify(teams.map((t) => t.id)),
          isCommunityManager: parsed.data.isCommunityManager,
          isClientManager: parsed.data.isClientManager,
          invitedById: auth.user.id,
          expiresAt,
        },
        include: {
          pole: { select: { id: true, name: true, slug: true, color: true, softBg: true } },
          invitedBy: { select: { id: true, fullName: true } },
        },
      });
    });

    const inviteUrl = `${getBaseUrl(req)}/invite/${rawToken}`;
    const emailResult = await sendInvitationEmail({
      to: email,
      fullName: parsed.data.fullName,
      inviteUrl,
      roleLabel: ROLE_LABELS[parsed.data.role] || parsed.data.role,
      poleName: formatPoleSummaryForEmail(poles),
      teamNames: teams.map((t) => t.name),
      invitedByName: auth.user.fullName,
      expiresAt,
    });

    await logActivity({
      userId: auth.user.id,
      action: "CREATE_INVITATION",
      entityType: "INVITATION",
      entityId: invite.id,
      details: `Invitation créée pour ${parsed.data.fullName} (${email})${
        emailResult.sent ? ` — email envoyé (${emailResult.provider})` : " — lien généré"
      }`,
    });

    return NextResponse.json(
      {
        invitation: { ...invite, poleIds: orderedPoleIds, poles },
        inviteUrl,
        emailSent: emailResult.sent,
        emailProvider: emailResult.provider,
        emailError: emailResult.error,
      },
      { status: 201 }
    );
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

// PATCH: admin regenerates token for a pending invitation and resends the email
export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = resendInviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides." },
        { status: 400 }
      );
    }

    const existing = await prisma.invitation.findUnique({
      where: { id: parsed.data.id },
      include: { pole: { select: { id: true, name: true, slug: true, color: true, softBg: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Invitation introuvable." }, { status: 404 });
    }
    if (existing.acceptedAt) {
      return NextResponse.json({ error: "Cette invitation a déjà été acceptée." }, { status: 400 });
    }

    const rawToken = generateSecureToken(24);
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

    const updated = await prisma.invitation.update({
      where: { id: existing.id },
      data: {
        token: hashToken(rawToken),
        expiresAt,
      },
      include: {
        pole: { select: { id: true, name: true, slug: true, color: true, softBg: true } },
        invitedBy: { select: { id: true, fullName: true } },
      },
    });

    const assignments = getInvitePoleAssignments(existing);
    const roleByPole = new Map(assignments.map((a) => [a.poleId, a.poleRole]));
    const teamIds: string[] = safeJsonParse<string[]>(existing.teamIds, []);
    const [polesRaw, teams] = await Promise.all([
      prisma.pole.findMany({
        where: { id: { in: assignments.map((a) => a.poleId) } },
        select: { id: true, name: true, slug: true, color: true, softBg: true },
      }),
      prisma.team.findMany({
        where: { id: { in: teamIds } },
        select: { name: true },
      }),
    ]);
    const poles = polesRaw.map((p) => ({ ...p, poleRole: roleByPole.get(p.id) || "MEMBRE" }));

    const inviteUrl = `${getBaseUrl(req)}/invite/${rawToken}`;
    const emailResult = await sendInvitationEmail({
      to: existing.email,
      fullName: existing.fullName,
      inviteUrl,
      roleLabel: ROLE_LABELS[existing.role] || existing.role,
      poleName:
        poles.length > 0 ? formatPoleSummaryForEmail(poles) : existing.pole?.name,
      teamNames: teams.map((t) => t.name),
      invitedByName: auth.user.fullName,
      expiresAt,
    });

    await logActivity({
      userId: auth.user.id,
      action: "RESEND_INVITATION",
      entityType: "INVITATION",
      entityId: updated.id,
      details: `Invitation renouvelée pour ${updated.fullName} (${updated.email})${
        emailResult.sent ? ` — email renvoyé (${emailResult.provider})` : ""
      }`,
    });

    return NextResponse.json({
      invitation: { ...updated, poleIds: assignments.map((a) => a.poleId), poles },
      inviteUrl,
      emailSent: emailResult.sent,
      emailProvider: emailResult.provider,
      emailError: emailResult.error,
    });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

// DELETE: admin revokes a pending invitation via ?id=...
export async function DELETE(req: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Identifiant d'invitation requis." }, { status: 400 });
  }

  try {
    const existing = await prisma.invitation.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Invitation introuvable." }, { status: 404 });
    }
    if (existing.acceptedAt) {
      return NextResponse.json(
        { error: "Impossible de révoquer une invitation déjà acceptée." },
        { status: 400 }
      );
    }

    await prisma.invitation.delete({ where: { id } });

    await logActivity({
      userId: auth.user.id,
      action: "DELETE_INVITATION",
      entityType: "INVITATION",
      entityId: id,
      details: `Invitation révoquée pour ${existing.fullName} (${existing.email})`,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

// PUT: invited member accepts invitation & creates account with 1 or 2 poles and their individual pole roles
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = acceptInviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides." },
        { status: 400 }
      );
    }

    const invite = await prisma.invitation.findUnique({
      where: { token: hashToken(parsed.data.token) },
    });
    if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
      return NextResponse.json({ error: "Invitation invalide ou expirée." }, { status: 400 });
    }

    const pseudo = parsed.data.pseudo.trim().toLowerCase();
    const existingPseudo = await prisma.user.findUnique({ where: { pseudo } });
    if (existingPseudo) {
      return NextResponse.json({ error: "Ce pseudo est déjà utilisé." }, { status: 409 });
    }

    const assignments = getInvitePoleAssignments(invite);
    const teamIds: string[] = safeJsonParse<string[]>(invite.teamIds, []);
    const passwordHash = await hashPassword(parsed.data.password);
    const avatarColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];

    const newUser = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: invite.email,
          passwordHash,
          fullName: invite.fullName,
          pseudo,
          bio: parsed.data.bio || "",
          skills: JSON.stringify(parsed.data.skills || []),
          githubUrl: parsed.data.githubUrl || null,
          avatarColor,
          role: invite.role,
          status: "ACTIF",
          poleId: assignments[0]?.poleId ?? invite.poleId,
          isCommunityManager: invite.isCommunityManager,
          isClientManager: invite.isClientManager,
          poles: {
            create: assignments.map((a) => ({
              poleId: a.poleId,
              poleRole: a.poleRole,
            })),
          },
          teams: {
            create: teamIds.map((teamId) => ({ teamId })),
          },
        },
        include: USER_RELATIONS_INCLUDE,
      });

      await tx.invitation.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date() },
      });

      return user;
    });

    await createSession(newUser.id, req.headers.get("user-agent"));
    return NextResponse.json({ user: serializeUser(newUser) }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
