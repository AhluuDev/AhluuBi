import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireUser, resolveUserPoles } from "@/lib/auth";
import { logActivity, safeErrorResponse } from "@/lib/services";

const poleRoleEnum = z.enum(["RESPONSABLE", "COORDINATEUR", "MEMBRE"]);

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
      ...(includeSuspended ? {} : { status: "ACTIF" }),
      ...(poleId
        ? {
            OR: [{ poleId }, { poles: { some: { poleId } } }],
          }
        : {}),
      ...(role ? { role } : {}),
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
        select: {
          poleRole: true,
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

const poleAssignmentSchema = z.object({
  poleId: z.string().min(1),
  poleRole: poleRoleEnum.default("MEMBRE"),
});

const updateMemberSchema = z.object({
  id: z.string().min(1),
  role: z.enum(["ADMIN", "COORDINATEUR", "MEMBRE"]).optional(),
  status: z.enum(["ACTIF", "SUSPENDU"]).optional(),
  poleId: z.string().nullable().optional(),
  poleIds: z
    .array(z.string().min(1))
    .min(1, "Chaque membre doit appartenir à au moins un pôle.")
    .max(2, "Un membre peut appartenir à 2 pôles maximum.")
    .optional(),
  poleAssignments: z
    .array(poleAssignmentSchema)
    .min(1, "Chaque membre doit appartenir à au moins un pôle.")
    .max(2, "Un membre peut appartenir à 2 pôles maximum.")
    .optional(),
  teamIds: z.array(z.string()).min(1, "Chaque membre doit appartenir à au moins une équipe.").optional(),
  isCommunityManager: z.boolean().optional(),
  isClientManager: z.boolean().optional(),
  fullName: z.string().min(2).optional(),
});

// PATCH: Admin updates a member's roles, per-pole assignments (1 or 2 poles with independent roles), permanent teams, transversal flags, or suspends/reactivates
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

    const target = await prisma.user.findUnique({
      where: { id: parsed.data.id },
      include: { poles: { select: { poleId: true, poleRole: true } } },
    });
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

    // Resolve requested pole assignments (with independent role per pole)
    let nextAssignments: { poleId: string; poleRole: string }[] | undefined = undefined;
    const existingRoleByPole = new Map(target.poles.map((p) => [p.poleId, p.poleRole || "MEMBRE"]));

    if (parsed.data.poleAssignments !== undefined) {
      const seen = new Set<string>();
      nextAssignments = [];
      for (const a of parsed.data.poleAssignments) {
        if (!seen.has(a.poleId)) {
          seen.add(a.poleId);
          nextAssignments.push({ poleId: a.poleId, poleRole: a.poleRole });
        }
      }
    } else if (parsed.data.poleIds !== undefined) {
      const uniqueIds = Array.from(new Set(parsed.data.poleIds));
      nextAssignments = uniqueIds.map((poleId) => ({
        poleId,
        poleRole: existingRoleByPole.get(poleId) || "MEMBRE",
      }));
    } else if (parsed.data.poleId !== undefined) {
      nextAssignments = parsed.data.poleId
        ? [{ poleId: parsed.data.poleId, poleRole: existingRoleByPole.get(parsed.data.poleId) || "MEMBRE" }]
        : [];
    }

    if (nextAssignments !== undefined && nextAssignments.length > 0) {
      const validPoles = await prisma.pole.findMany({
        where: { id: { in: nextAssignments.map((a) => a.poleId) } },
        select: { id: true },
      });
      if (validPoles.length !== nextAssignments.length) {
        return NextResponse.json({ error: "Un ou plusieurs pôles sont introuvables." }, { status: 400 });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (nextAssignments !== undefined) {
        await tx.userPole.deleteMany({ where: { userId: target.id } });
        if (nextAssignments.length > 0) {
          await tx.userPole.createMany({
            data: nextAssignments.map((a) => ({
              userId: target.id,
              poleId: a.poleId,
              poleRole: a.poleRole,
            })),
          });
        }
      }

      if (parsed.data.teamIds) {
        await tx.userTeam.deleteMany({ where: { userId: target.id } });
        await tx.userTeam.createMany({
          data: parsed.data.teamIds.map((teamId) => ({ userId: target.id, teamId })),
        });
      }

      if (parsed.data.status === "SUSPENDU") {
        await tx.session.deleteMany({ where: { userId: target.id } });
      }

      return tx.user.update({
        where: { id: target.id },
        data: {
          ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
          ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
          ...(nextAssignments !== undefined ? { poleId: nextAssignments[0]?.poleId ?? null } : {}),
          ...(parsed.data.isCommunityManager !== undefined
            ? { isCommunityManager: parsed.data.isCommunityManager }
            : {}),
          ...(parsed.data.isClientManager !== undefined
            ? { isClientManager: parsed.data.isClientManager }
            : {}),
          ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName.trim() } : {}),
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          pseudo: true,
          role: true,
          status: true,
          isCommunityManager: true,
          isClientManager: true,
          poleId: true,
          pole: { select: { id: true, name: true, slug: true, color: true, softBg: true } },
          poles: {
            select: {
              poleRole: true,
              pole: { select: { id: true, name: true, slug: true, color: true, softBg: true } },
            },
            orderBy: { joinedAt: "asc" },
          },
          teams: { include: { team: { select: { id: true, name: true, slug: true } } } },
        },
      });
    });

    const poles = resolveUserPoles(updated.pole, updated.poles);

    await logActivity({
      userId: auth.user.id,
      action: parsed.data.status === "SUSPENDU" ? "SUSPEND_MEMBER" : "UPDATE_MEMBER",
      entityType: "USER",
      entityId: target.id,
      details: `Mise à jour du membre ${target.fullName}`,
    });

    return NextResponse.json({
      member: {
        ...updated,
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
