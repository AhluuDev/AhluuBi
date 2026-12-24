import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, requireAdmin, requireUser, resolveUserPoles } from "@/lib/auth";
import { logActivity, safeErrorResponse } from "@/lib/services";
import { gmailSchema } from "@/lib/validation";

// GET: list directory members (with search, pole, team, role, transversal filters)
export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  const poleId = req.nextUrl.searchParams.get("poleId") || undefined;
  const teamId = req.nextUrl.searchParams.get("teamId") || undefined;
  const role = req.nextUrl.searchParams.get("role") || undefined;
  const includeSuspended =
    req.nextUrl.searchParams.get("includeSuspended") === "true" && auth.user.role === "ADMIN";
  const transversal = req.nextUrl.searchParams.get("transversal") || undefined;

  const users = await prisma.user.findMany({
    where: {
      role: role ? role : { not: "EXTERNE" },
      ...(includeSuspended
        ? {}
        : {
            status: "ACTIF",
            // Hide pure supervisor Admins (no pole, no team) from directory & @mentions
            NOT: {
              role: "ADMIN",
              poleId: null,
              poles: { none: {} },
              teams: { none: {} },
            },
          }),
      ...(poleId
        ? {
            OR: [{ poleId }, { poles: { some: { poleId } } }],
          }
        : {}),
      ...(teamId ? { teams: { some: { teamId } } } : {}),
      ...(transversal === "cm" ? { isCommunityManager: true } : {}),
      ...(transversal === "client" ? { isClientManager: true } : {}),
      ...(q
        ? {
            AND: [
              {
                OR: [
                  { fullName: { contains: q } },
                  { pseudo: { contains: q } },
                  { skills: { contains: q } },
                  { bio: { contains: q } },
                ],
              },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      email: true,
      fullName: true,
      pseudo: true,
      avatarUrl: true,
      avatarColor: true,
      bio: true,
      skills: true,
      githubUrl: true,
      portfolioUrl: true,
      youtubeUrl: true,
      role: true,
      status: true,
      isCommunityManager: true,
      isClientManager: true,
      poleId: true,
      lastSeenAt: true,
      createdAt: true,
      pole: { select: { id: true, slug: true, name: true, color: true, softBg: true } },
      poles: {
        include: {
          pole: { select: { id: true, slug: true, name: true, color: true, softBg: true } },
        },
        orderBy: { joinedAt: "asc" },
      },
      teams: { include: { team: { select: { id: true, slug: true, name: true, poleId: true } } } },
      _count: { select: { projectMemberships: true, assignedTasks: true } },
    },
    orderBy: [{ status: "asc" }, { fullName: "asc" }],
  });

  const formatted = users.map((u) => {
    let skills: string[] = [];
    try {
      skills = JSON.parse(u.skills || "[]");
    } catch {
      skills = [];
    }
    const poles = resolveUserPoles(u.pole, u.poles);
    return {
      ...u,
      email: auth.user.role === "ADMIN" ? u.email : undefined,
      skills,
      poleId: poles[0]?.id ?? u.poleId,
      pole: poles[0] ?? u.pole,
      poles,
      teams: u.teams.map((t) => t.team),
    };
  });

  return NextResponse.json({ members: formatted });
}

const updateMemberSchema = z.object({
  id: z.string().min(1),
  role: z.enum(["ADMIN", "COORDINATEUR", "MEMBRE"]).optional(),
  status: z.enum(["ACTIF", "SUSPENDU"]).optional(),
  poleId: z.string().nullable().optional(),
  poleIds: z
    .array(z.string().min(1))
    .max(2, "Un membre peut appartenir à 2 pôles maximum.")
    .optional(),
  teamIds: z.array(z.string().min(1)).optional(),
  isCommunityManager: z.boolean().optional(),
  isClientManager: z.boolean().optional(),
  fullName: z.string().trim().min(2, "Nom complet requis (2 caractères min).").max(80).optional(),
  pseudo: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "Le pseudo doit contenir au moins 2 caractères.")
    .max(30)
    .regex(/^[a-zA-Z0-9_.-]+$/, "Pseudo invalide (lettres, chiffres, _, ., - uniquement).")
    .optional(),
  email: gmailSchema.optional(),
  bio: z.string().max(500).optional(),
  skills: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  newPassword: z.string().min(8, "Le mot de passe doit contenir au moins 8 caractères.").optional(),
});

// PATCH: Admin updates a member's roles, poles (1 or 2), permanent teams, transversal flags, or suspends/reactivates
export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = updateMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides." },
        { status: 400 }
      );
    }

    const target = await prisma.user.findUnique({ where: { id: parsed.data.id } });
    if (!target) {
      return NextResponse.json({ error: "Membre introuvable." }, { status: 404 });
    }

    // Safety rule: never lock out the last active admin
    const demotingOrSuspendingAdmin =
      target.role === "ADMIN" &&
      target.status === "ACTIF" &&
      ((parsed.data.role && parsed.data.role !== "ADMIN") || parsed.data.status === "SUSPENDU");

    if (demotingOrSuspendingAdmin) {
      const activeAdmins = await prisma.user.count({
        where: { role: "ADMIN", status: "ACTIF" },
      });
      if (activeAdmins <= 1) {
        return NextResponse.json(
          { error: "Impossible de retirer ou suspendre le dernier administrateur actif." },
          { status: 400 }
        );
      }
    }

    // Check uniqueness for email / pseudo updates
    if (parsed.data.email && parsed.data.email !== target.email) {
      const emailTaken = await prisma.user.findUnique({ where: { email: parsed.data.email } });
      if (emailTaken) {
        return NextResponse.json(
          { error: "Cette adresse Gmail est déjà utilisée par un autre membre." },
          { status: 409 }
        );
      }
    }
    if (parsed.data.pseudo && parsed.data.pseudo !== target.pseudo) {
      const pseudoTaken = await prisma.user.findUnique({ where: { pseudo: parsed.data.pseudo } });
      if (pseudoTaken) {
        return NextResponse.json(
          { error: "Ce pseudo est déjà utilisé par un autre membre." },
          { status: 409 }
        );
      }
    }

    // Resolve requested teams
    const effectiveRole = parsed.data.role ?? target.role;
    let nextTeamIds: string[] | undefined = undefined;
    if (parsed.data.teamIds !== undefined) {
      nextTeamIds = Array.from(new Set(parsed.data.teamIds));
      if (nextTeamIds.length === 0 && effectiveRole !== "ADMIN") {
        return NextResponse.json(
          { error: "Chaque membre non-administrateur doit appartenir à au moins une équipe." },
          { status: 400 }
        );
      }
      if (nextTeamIds.length > 0) {
        const validTeams = await prisma.team.findMany({
          where: { id: { in: nextTeamIds } },
          select: { id: true },
        });
        if (validTeams.length !== nextTeamIds.length) {
          return NextResponse.json({ error: "Une ou plusieurs équipes sont introuvables." }, { status: 400 });
        }
      }
    }

    const newPasswordHash = parsed.data.newPassword
      ? await hashPassword(parsed.data.newPassword)
      : undefined;

    // Resolve requested poles (accepts multi-pole poleIds or legacy single poleId)
    let nextPoleIds: string[] | undefined = undefined;
    if (parsed.data.poleIds !== undefined) {
      nextPoleIds = Array.from(new Set(parsed.data.poleIds));
      if (nextPoleIds.length === 0 && effectiveRole !== "ADMIN") {
        return NextResponse.json(
          { error: "Un membre non-administrateur doit appartenir à au moins un pôle." },
          { status: 400 }
        );
      }
      if (nextPoleIds.length > 0) {
        const validPoles = await prisma.pole.findMany({
          where: { id: { in: nextPoleIds } },
          select: { id: true },
        });
        if (validPoles.length !== nextPoleIds.length) {
          return NextResponse.json({ error: "Un ou plusieurs pôles sont introuvables." }, { status: 400 });
        }
      }
    } else if (parsed.data.poleId !== undefined) {
      nextPoleIds = parsed.data.poleId ? [parsed.data.poleId] : [];
      if (nextPoleIds.length === 0 && effectiveRole !== "ADMIN") {
        return NextResponse.json(
          { error: "Un membre non-administrateur doit appartenir à au moins un pôle." },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (nextPoleIds !== undefined) {
        await tx.userPole.deleteMany({ where: { userId: target.id } });
        if (nextPoleIds.length > 0) {
          await tx.userPole.createMany({
            data: nextPoleIds.map((poleId) => ({ userId: target.id, poleId })),
          });
        }
      }

      if (nextTeamIds !== undefined) {
        await tx.userTeam.deleteMany({ where: { userId: target.id } });
        await tx.userTeam.createMany({
          data: nextTeamIds.map((teamId) => ({ userId: target.id, teamId })),
        });
      }

      if (parsed.data.status === "SUSPENDU" || (newPasswordHash && target.id !== auth.user.id)) {
        await tx.session.deleteMany({ where: { userId: target.id } });
      }

      return tx.user.update({
        where: { id: target.id },
        data: {
          ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
          ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
          ...(nextPoleIds !== undefined ? { poleId: nextPoleIds[0] ?? null } : {}),
          ...(parsed.data.isCommunityManager !== undefined
            ? { isCommunityManager: parsed.data.isCommunityManager }
            : {}),
          ...(parsed.data.isClientManager !== undefined
            ? { isClientManager: parsed.data.isClientManager }
            : {}),
          ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName } : {}),
          ...(parsed.data.pseudo !== undefined ? { pseudo: parsed.data.pseudo } : {}),
          ...(parsed.data.email !== undefined ? { email: parsed.data.email } : {}),
          ...(parsed.data.bio !== undefined ? { bio: parsed.data.bio.trim() } : {}),
          ...(parsed.data.skills !== undefined ? { skills: JSON.stringify(parsed.data.skills) } : {}),
          ...(newPasswordHash ? { passwordHash: newPasswordHash } : {}),
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          pseudo: true,
          bio: true,
          skills: true,
          role: true,
          status: true,
          isCommunityManager: true,
          isClientManager: true,
          poleId: true,
          pole: { select: { id: true, name: true, slug: true, color: true, softBg: true } },
          poles: {
            include: {
              pole: { select: { id: true, name: true, slug: true, color: true, softBg: true } },
            },
            orderBy: { joinedAt: "asc" },
          },
          teams: { include: { team: { select: { id: true, name: true, slug: true } } } },
        },
      });
    });

    const poles = resolveUserPoles(updated.pole, updated.poles);
    let skills: string[] = [];
    try {
      skills = JSON.parse(updated.skills || "[]");
    } catch {
      skills = [];
    }

    await logActivity({
      userId: auth.user.id,
      action: parsed.data.status === "SUSPENDU" ? "SUSPEND_MEMBER" : "UPDATE_MEMBER",
      entityType: "USER",
      entityId: target.id,
      details: `Mise à jour du membre ${updated.fullName}${newPasswordHash ? " (mot de passe réinitialisé)" : ""}`,
    });

    return NextResponse.json({
      member: {
        ...updated,
        skills,
        poleId: poles[0]?.id ?? updated.poleId,
        pole: poles[0] ?? updated.pole,
        poles,
        teams: updated.teams.map((t) => t.team),
      },
    });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
