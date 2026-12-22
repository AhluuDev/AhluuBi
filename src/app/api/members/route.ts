import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireUser } from "@/lib/auth";
import { logActivity, safeErrorResponse } from "@/lib/services";

// GET: list directory members (with search, pole, team, role, transversal filters)
export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  const poleId = req.nextUrl.searchParams.get("poleId") || undefined;
  const teamId = req.nextUrl.searchParams.get("teamId") || undefined;
  const role = req.nextUrl.searchParams.get("role") || undefined;
  const includeSuspended = req.nextUrl.searchParams.get("includeSuspended") === "true" && auth.user.role === "ADMIN";
  const transversal = req.nextUrl.searchParams.get("transversal") || undefined;

  const users = await prisma.user.findMany({
    where: {
      ...(includeSuspended ? {} : { status: "ACTIF" }),
      ...(poleId ? { poleId } : {}),
      ...(role ? { role } : {}),
      ...(teamId ? { teams: { some: { teamId } } } : {}),
      ...(transversal === "cm" ? { isCommunityManager: true } : {}),
      ...(transversal === "client" ? { isClientManager: true } : {}),
      ...(q
        ? {
            OR: [
              { fullName: { contains: q } },
              { pseudo: { contains: q } },
              { skills: { contains: q } },
              { bio: { contains: q } },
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
    return {
      ...u,
      email: auth.user.role === "ADMIN" ? u.email : undefined,
      skills,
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
  teamIds: z.array(z.string()).min(1, "Chaque membre doit appartenir à au moins une équipe.").optional(),
  isCommunityManager: z.boolean().optional(),
  isClientManager: z.boolean().optional(),
  fullName: z.string().min(2).optional(),
});

// PATCH: Admin updates a member's roles, pole, permanent teams, transversal flags, or suspends/reactivates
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

    const updated = await prisma.$transaction(async (tx) => {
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
          ...(parsed.data.poleId !== undefined ? { poleId: parsed.data.poleId } : {}),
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
          pole: { select: { id: true, name: true, slug: true, color: true, softBg: true } },
          teams: { include: { team: { select: { id: true, name: true, slug: true } } } },
        },
      });
    });

    await logActivity({
      userId: auth.user.id,
      action: parsed.data.status === "SUSPENDU" ? "SUSPEND_MEMBER" : "UPDATE_MEMBER",
      entityType: "USER",
      entityId: target.id,
      details: `Mise à jour du membre ${target.fullName}`,
    });

    return NextResponse.json({
      member: { ...updated, teams: updated.teams.map((t) => t.team) },
    });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
