import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  createSession,
  ensureGuestSchema,
  generateSecureToken,
  hashPassword,
  hashToken,
  requireAdmin,
  serializeUser,
  USER_RELATIONS_INCLUDE,
} from "@/lib/auth";
import { isSmtpConfigured, sendInvitationEmail } from "@/lib/mailer";
import { ensureProjectSchema, syncMemberProfileTask } from "@/lib/projects";
import { logActivity, safeErrorResponse } from "@/lib/services";
import { AVATAR_COLORS, ROLE_LABELS, safeJsonParse, slugify } from "@/lib/utils";
import { gmailSchema } from "@/lib/validation";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const createInviteSchema = z
  .object({
    email: gmailSchema,
    fullName: z.string().trim().min(2, "Nom complet requis."),
    role: z.enum(["ADMIN", "COORDINATEUR", "MEMBRE"]).default("MEMBRE"),
    poleId: z.string().optional(),
    poleIds: z.array(z.string().min(1)).max(2, "Un membre peut appartenir à 2 pôles maximum.").optional(),
    teamIds: z.array(z.string()).min(1, "Sélectionnez au moins une équipe permanente."),
    isCommunityManager: z.boolean().default(false),
    isClientManager: z.boolean().default(false),
  })
  .refine((data) => (data.poleIds && data.poleIds.length > 0) || Boolean(data.poleId), {
    message: "Sélectionnez au moins un pôle.",
  });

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

function getInvitePoleIds(invite: { poleId: string | null; poleIds?: string | null }): string[] {
  const parsed = safeJsonParse<string[]>(invite.poleIds, []);
  const ids = Array.from(new Set(parsed.filter(Boolean)));
  if (ids.length === 0 && invite.poleId) return [invite.poleId];
  return ids;
}

// GET: admin lists all invitations (+ SMTP status), OR public checks single token via ?token=...
export async function GET(req: NextRequest) {
  await ensureGuestSchema();
  const token = req.nextUrl.searchParams.get("token");
  if (token) {
    const invite = await prisma.invitation.findUnique({
      where: { token: hashToken(token) },
      include: { pole: { select: { id: true, name: true, slug: true, color: true, softBg: true } } },
    });
    if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
      return NextResponse.json({ error: "Invitation invalide ou expirée." }, { status: 404 });
    }
    if (invite.role === "EXTERNE" && invite.hackathonId && invite.hackathonTeamId) {
      const [hackathon, team] = await Promise.all([
        prisma.hackathon.findUnique({
          where: { id: invite.hackathonId },
          select: { id: true, name: true, theme: true, status: true },
        }),
        prisma.hackathonTeam.findUnique({
          where: { id: invite.hackathonTeamId },
          select: { id: true, name: true, hackathonId: true },
        }),
      ]);
      if (!hackathon || hackathon.status === "TERMINE" || !team || team.hackathonId !== hackathon.id) {
        return NextResponse.json(
          { error: "Ce hackathon est terminé ou introuvable : l'invitation n'est plus active." },
          { status: 403 }
        );
      }
      return NextResponse.json({
        invitation: {
          email: invite.email,
          fullName: invite.fullName,
          role: invite.role,
          project: null,
          hackathon: { id: hackathon.id, name: hackathon.name, theme: hackathon.theme },
          hackathonTeam: { id: team.id, name: team.name },
          hackathonRole: invite.hackathonRole || "Invité externe",
          pole: null,
          poles: [],
          teams: [],
          isCommunityManager: false,
          isClientManager: false,
          suggestedPseudo: slugify(invite.fullName.split(" ")[0] || "invite"),
        },
      });
    }
    if (invite.role === "EXTERNE" && invite.projectId) {
      const project = await prisma.project.findUnique({
        where: { id: invite.projectId },
        select: { id: true, name: true, category: true, status: true },
      });
      if (!project || project.status === "CLOTURE") {
        return NextResponse.json(
          { error: "Ce projet est clôturé ou introuvable : l'invitation n'est plus active." },
          { status: 403 }
        );
      }
      return NextResponse.json({
        invitation: {
          email: invite.email,
          fullName: invite.fullName,
          role: invite.role,
          project: { id: project.id, name: project.name, category: project.category },
          pole: null,
          poles: [],
          teams: [],
          isCommunityManager: false,
          isClientManager: false,
          suggestedPseudo: slugify(invite.fullName.split(" ")[0] || "invite"),
        },
      });
    }
    const poleIds = getInvitePoleIds(invite);
    const teamIds: string[] = safeJsonParse<string[]>(invite.teamIds, []);
    const [poles, teams] = await Promise.all([
      prisma.pole.findMany({
        where: { id: { in: poleIds } },
        select: { id: true, name: true, slug: true, color: true, softBg: true },
      }),
      prisma.team.findMany({
        where: { id: { in: teamIds } },
        select: { id: true, name: true },
      }),
    ]);
    return NextResponse.json({
      invitation: {
        email: invite.email,
        fullName: invite.fullName,
        role: invite.role,
        pole: poles[0] ?? invite.pole,
        poles: poles.length > 0 ? poles : invite.pole ? [invite.pole] : [],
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
      const poleIds = getInvitePoleIds(inv);
      const poles = poleIds
        .map((pid) => poleById.get(pid))
        .filter((p): p is NonNullable<typeof p> => Boolean(p));
      return {
        ...inv,
        poleIds,
        poles: poles.length > 0 ? poles : inv.pole ? [inv.pole] : [],
      };
    }),
    smtpConfigured: isSmtpConfigured(),
  });
}

// POST: admin creates a single-use invitation link (Gmail only, 1 or 2 poles) and sends email if SMTP is configured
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

    const requestedPoleIds = Array.from(
      new Set(
        parsed.data.poleIds && parsed.data.poleIds.length > 0
          ? parsed.data.poleIds
          : parsed.data.poleId
          ? [parsed.data.poleId]
          : []
      )
    );

    const [poles, teams] = await Promise.all([
      prisma.pole.findMany({
        where: { id: { in: requestedPoleIds } },
        select: { id: true, name: true, slug: true, color: true, softBg: true },
      }),
      prisma.team.findMany({ where: { id: { in: parsed.data.teamIds } }, select: { id: true, name: true } }),
    ]);
    if (poles.length === 0) {
      return NextResponse.json({ error: "Pôle introuvable." }, { status: 400 });
    }
    if (teams.length === 0) {
      return NextResponse.json({ error: "Aucune équipe permanente valide sélectionnée." }, { status: 400 });
    }

    const orderedPoleIds = poles.map((p) => p.id);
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
      poleName: poles.map((p) => p.name).join(" & "),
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

    const poleIds = getInvitePoleIds(existing);
    const teamIds: string[] = safeJsonParse<string[]>(existing.teamIds, []);
    const [poles, teams] = await Promise.all([
      prisma.pole.findMany({
        where: { id: { in: poleIds } },
        select: { id: true, name: true, slug: true, color: true, softBg: true },
      }),
      prisma.team.findMany({
        where: { id: { in: teamIds } },
        select: { name: true },
      }),
    ]);

    const inviteUrl = `${getBaseUrl(req)}/invite/${rawToken}`;
    const emailResult = await sendInvitationEmail({
      to: existing.email,
      fullName: existing.fullName,
      inviteUrl,
      roleLabel: ROLE_LABELS[existing.role] || existing.role,
      poleName:
        poles.length > 0 ? poles.map((p) => p.name).join(" & ") : existing.pole?.name,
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
      invitation: { ...updated, poleIds, poles },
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

// PUT: invited member accepts invitation & creates account with 1 or 2 poles
export async function PUT(req: NextRequest) {
  try {
    await ensureGuestSchema();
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

    if (invite.role === "EXTERNE" && invite.hackathonId && invite.hackathonTeamId) {
      const [targetHackathon, targetTeam] = await Promise.all([
        prisma.hackathon.findUnique({
          where: { id: invite.hackathonId },
          select: { id: true, status: true, maxTeamSize: true },
        }),
        prisma.hackathonTeam.findUnique({
          where: { id: invite.hackathonTeamId },
          include: { members: { where: { status: "ACCEPTE" }, select: { id: true } } },
        }),
      ]);
      if (
        !targetHackathon ||
        targetHackathon.status === "TERMINE" ||
        !targetTeam ||
        targetTeam.hackathonId !== targetHackathon.id
      ) {
        return NextResponse.json(
          { error: "Ce hackathon est terminé ou introuvable : vous ne pouvez plus accepter cette invitation." },
          { status: 403 }
        );
      }
      if (targetTeam.members.length >= targetHackathon.maxTeamSize) {
        return NextResponse.json(
          { error: "Cette équipe de hackathon est déjà complète." },
          { status: 400 }
        );
      }

      const existingEmail = await prisma.user.findUnique({ where: { email: invite.email } });
      if (existingEmail) {
        return NextResponse.json({ error: "Un compte existe déjà pour cet email." }, { status: 409 });
      }

      const pseudo = parsed.data.pseudo.trim().toLowerCase();
      const existingPseudo = await prisma.user.findUnique({ where: { pseudo } });
      if (existingPseudo) {
        return NextResponse.json({ error: "Ce pseudo est déjà utilisé." }, { status: 409 });
      }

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
            role: "EXTERNE",
            status: "ACTIF",
            guestProjectId: null,
            guestHackathonId: targetHackathon.id,
            poleId: null,
            isCommunityManager: false,
            isClientManager: false,
          },
          include: USER_RELATIONS_INCLUDE,
        });

        await tx.hackathonMember.upsert({
          where: { hackathonId_userId: { hackathonId: targetHackathon.id, userId: user.id } },
          create: {
            hackathonId: targetHackathon.id,
            teamId: targetTeam.id,
            userId: user.id,
            eventRole: invite.hackathonRole || "Invité externe",
            status: "ACCEPTE",
          },
          update: {
            teamId: targetTeam.id,
            eventRole: invite.hackathonRole || "Invité externe",
            status: "ACCEPTE",
          },
        });

        const ch = await tx.channel.findUnique({ where: { hackathonTeamId: targetTeam.id } });
        if (ch) {
          await tx.channelMember.upsert({
            where: { channelId_userId: { channelId: ch.id, userId: user.id } },
            create: { channelId: ch.id, userId: user.id },
            update: {},
          });
        }

        await tx.invitation.update({
          where: { id: invite.id },
          data: { acceptedAt: new Date() },
        });

        return user;
      });

      await createSession(newUser.id, req.headers.get("user-agent"));
      return NextResponse.json(
        { user: serializeUser(newUser), redirectTo: `/hackathons/${targetHackathon.id}` },
        { status: 201 }
      );
    }

    if (invite.role === "EXTERNE") {
      if (!invite.projectId) {
        return NextResponse.json({ error: "Projet associé manquant." }, { status: 400 });
      }
      await ensureProjectSchema();
      const targetProject = await prisma.project.findUnique({
        where: { id: invite.projectId },
        select: { id: true, name: true, status: true, dueDate: true },
      });
      if (!targetProject || targetProject.status === "CLOTURE") {
        return NextResponse.json(
          { error: "Ce projet est clôturé ou introuvable : vous ne pouvez plus accepter cette invitation." },
          { status: 403 }
        );
      }

      const existingEmail = await prisma.user.findUnique({ where: { email: invite.email } });
      if (existingEmail) {
        return NextResponse.json({ error: "Un compte existe déjà pour cet email." }, { status: 409 });
      }

      const pseudo = parsed.data.pseudo.trim().toLowerCase();
      const existingPseudo = await prisma.user.findUnique({ where: { pseudo } });
      if (existingPseudo) {
        return NextResponse.json({ error: "Ce pseudo est déjà utilisé." }, { status: 409 });
      }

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
            role: "EXTERNE",
            status: "ACTIF",
            guestProjectId: targetProject.id,
            poleId: null,
            isCommunityManager: false,
            isClientManager: false,
          },
          include: USER_RELATIONS_INCLUDE,
        });

        await tx.projectMember.upsert({
          where: { projectId_userId: { projectId: targetProject.id, userId: user.id } },
          create: {
            projectId: targetProject.id,
            userId: user.id,
            projectRole: "COLLABORATEUR",
            profile: invite.projectProfile || null,
          },
          update: {
            projectRole: "COLLABORATEUR",
            ...(invite.projectProfile ? { profile: invite.projectProfile } : {}),
          },
        });

        const ch = await tx.channel.findUnique({ where: { projectId: targetProject.id } });
        if (ch) {
          await tx.channelMember.upsert({
            where: { channelId_userId: { channelId: ch.id, userId: user.id } },
            create: { channelId: ch.id, userId: user.id },
            update: {},
          });
        }

        await tx.invitation.update({
          where: { id: invite.id },
          data: { acceptedAt: new Date() },
        });

        return user;
      });

      if (invite.projectProfile) {
        await syncMemberProfileTask({
          project: {
            id: targetProject.id,
            name: targetProject.name,
            dueDate: targetProject.dueDate,
          },
          userId: newUser.id,
          actorId: invite.invitedById,
          profile: invite.projectProfile,
        });
      }

      await createSession(newUser.id, req.headers.get("user-agent"));
      return NextResponse.json(
        { user: serializeUser(newUser), redirectTo: `/projects/${targetProject.id}` },
        { status: 201 }
      );
    }

    const pseudo = parsed.data.pseudo.trim().toLowerCase();
    const existingPseudo = await prisma.user.findUnique({ where: { pseudo } });
    if (existingPseudo) {
      return NextResponse.json({ error: "Ce pseudo est déjà utilisé." }, { status: 409 });
    }

    const poleIds = getInvitePoleIds(invite);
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
          poleId: poleIds[0] ?? invite.poleId,
          isCommunityManager: invite.isCommunityManager,
          isClientManager: invite.isClientManager,
          poles: {
            create: poleIds.map((poleId) => ({ poleId })),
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
