import crypto from "crypto";
import { cache } from "react";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";

export const SESSION_COOKIE_NAME = "ahluu_session";
const SESSION_TTL_DAYS = 14;

export interface PoleSummary {
  id: string;
  slug: string;
  name: string;
  color: string;
  softBg: string;
}

export interface SafeUser {
  id: string;
  email: string;
  fullName: string;
  pseudo: string;
  avatarUrl: string | null;
  avatarColor: string;
  bio: string;
  skills: string[];
  githubUrl: string | null;
  portfolioUrl: string | null;
  youtubeUrl: string | null;
  role: string;
  status: string;
  isCommunityManager: boolean;
  isClientManager: boolean;
  guestProjectId: string | null;
  guestHackathonId: string | null;
  poleId: string | null;
  pole: PoleSummary | null;
  poles: PoleSummary[];
  teams: { id: string; slug: string; name: string; poleId: string }[];
}

let guestSchemaReady = false;

export async function ensureGuestSchema(): Promise<void> {
  if (guestSchemaReady) return;
  const dbUrl = process.env.DATABASE_URL || "";
  if (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://")) {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User"
      ADD COLUMN IF NOT EXISTS "guestProjectId" TEXT
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User"
      ADD COLUMN IF NOT EXISTS "guestHackathonId" TEXT
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Invitation"
      ADD COLUMN IF NOT EXISTS "projectId" TEXT
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Invitation"
      ADD COLUMN IF NOT EXISTS "projectProfile" TEXT
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Invitation"
      ADD COLUMN IF NOT EXISTS "hackathonId" TEXT
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Invitation"
      ADD COLUMN IF NOT EXISTS "hackathonTeamId" TEXT
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Invitation"
      ADD COLUMN IF NOT EXISTS "hackathonRole" TEXT
    `);
  } else {
    const userCols = (await prisma.$queryRawUnsafe(`PRAGMA table_info("User")`)) as {
      name: string;
    }[];
    if (!userCols.some((c) => c.name === "guestProjectId")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN "guestProjectId" TEXT`);
    }
    if (!userCols.some((c) => c.name === "guestHackathonId")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN "guestHackathonId" TEXT`);
    }
    const invCols = (await prisma.$queryRawUnsafe(`PRAGMA table_info("Invitation")`)) as {
      name: string;
    }[];
    if (!invCols.some((c) => c.name === "projectId")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE "Invitation" ADD COLUMN "projectId" TEXT`);
    }
    if (!invCols.some((c) => c.name === "projectProfile")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE "Invitation" ADD COLUMN "projectProfile" TEXT`);
    }
    if (!invCols.some((c) => c.name === "hackathonId")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE "Invitation" ADD COLUMN "hackathonId" TEXT`);
    }
    if (!invCols.some((c) => c.name === "hackathonTeamId")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE "Invitation" ADD COLUMN "hackathonTeamId" TEXT`);
    }
    if (!invCols.some((c) => c.name === "hackathonRole")) {
      await prisma.$executeRawUnsafe(`ALTER TABLE "Invitation" ADD COLUMN "hackathonRole" TEXT`);
    }
  }
  guestSchemaReady = true;
}

export function isExternalUser(user: Pick<SafeUser, "role"> | null | undefined): boolean {
  return user?.role === "EXTERNE";
}

export const USER_RELATIONS_INCLUDE = {
  pole: { select: { id: true, slug: true, name: true, color: true, softBg: true } },
  poles: {
    include: {
      pole: { select: { id: true, slug: true, name: true, color: true, softBg: true } },
    },
    orderBy: { joinedAt: "asc" as const },
  },
  teams: {
    include: {
      team: { select: { id: true, slug: true, name: true, poleId: true } },
    },
  },
};

export function resolveUserPoles<T extends { id: string }>(
  primaryPole: T | null | undefined,
  userPoles: { pole: T }[] | null | undefined
): T[] {
  const result: T[] = [];
  const seen = new Set<string>();
  for (const up of userPoles || []) {
    if (up?.pole && !seen.has(up.pole.id)) {
      seen.add(up.pole.id);
      result.push(up.pole);
    }
  }
  if (primaryPole && !seen.has(primaryPole.id)) {
    result.unshift(primaryPole);
  }
  return result;
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function serializeUser(user: {
  id: string;
  email: string;
  fullName: string;
  pseudo: string;
  avatarUrl: string | null;
  avatarColor: string;
  bio: string;
  skills: string;
  githubUrl: string | null;
  portfolioUrl: string | null;
  youtubeUrl: string | null;
  role: string;
  status: string;
  isCommunityManager: boolean;
  isClientManager: boolean;
  guestProjectId?: string | null;
  guestHackathonId?: string | null;
  poleId: string | null;
  pole: PoleSummary | null;
  poles?: { pole: PoleSummary }[];
  teams: { team: { id: string; slug: string; name: string; poleId: string } }[];
}): SafeUser {
  let skills: string[] = [];
  try {
    skills = JSON.parse(user.skills || "[]");
  } catch {
    skills = [];
  }
  const resolvedPoles = resolveUserPoles(user.pole, user.poles);
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    pseudo: user.pseudo,
    avatarUrl: user.avatarUrl,
    avatarColor: user.avatarColor,
    bio: user.bio,
    skills,
    githubUrl: user.githubUrl,
    portfolioUrl: user.portfolioUrl,
    youtubeUrl: user.youtubeUrl,
    role: user.role,
    status: user.status,
    isCommunityManager: user.isCommunityManager,
    isClientManager: user.isClientManager,
    guestProjectId: user.guestProjectId ?? null,
    guestHackathonId: user.guestHackathonId ?? null,
    poleId: resolvedPoles[0]?.id ?? user.poleId,
    pole: resolvedPoles[0] ?? user.pole,
    poles: resolvedPoles,
    teams: user.teams.map((t) => t.team),
  };
}

export async function createSession(userId: string, userAgent?: string | null) {
  const token = generateSecureToken(32);
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      tokenHash,
      userId,
      userAgent: userAgent?.slice(0, 255) || null,
      expiresAt,
    },
  });

  await prisma.user.update({
    where: { id: userId },
    data: { lastSeenAt: new Date() },
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_APP_URL?.startsWith("https"),
    path: "/",
    expires: expiresAt,
  });

  return { token, expiresAt };
}

export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    await prisma.session.deleteMany({
      where: { tokenHash: hashToken(token) },
    });
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export const getCurrentUser = cache(async (): Promise<SafeUser | null> => {
  try {
    await ensureGuestSchema();
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: {
        user: {
          include: USER_RELATIONS_INCLUDE,
        },
      },
    });

    if (!session) return null;
    if (session.expiresAt < new Date()) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      return null;
    }
    if (session.user.status !== "ACTIF") {
      await prisma.session.deleteMany({ where: { userId: session.userId } }).catch(() => {});
      return null;
    }

    return serializeUser(session.user);
  } catch {
    return null;
  }
});

export async function requireUser(options?: {
  allowExternal?: boolean;
}): Promise<{ user: SafeUser } | { error: NextResponse }> {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "Authentification requise." }, { status: 401 }) };
  }
  if (!options?.allowExternal && user.role === "EXTERNE") {
    return {
      error: NextResponse.json(
        { error: "Accès réservé aux membres internes du collectif." },
        { status: 403 }
      ),
    };
  }
  return { user };
}

export async function requireAdmin(): Promise<{ user: SafeUser } | { error: NextResponse }> {
  const res = await requireUser();
  if ("error" in res) return res;
  if (res.user.role !== "ADMIN") {
    return { error: NextResponse.json({ error: "Accès réservé à l'administrateur." }, { status: 403 }) };
  }
  return res;
}

export async function requireCoordinatorOrAdmin(): Promise<{ user: SafeUser } | { error: NextResponse }> {
  const res = await requireUser();
  if ("error" in res) return res;
  if (res.user.role !== "ADMIN" && res.user.role !== "COORDINATEUR") {
    return {
      error: NextResponse.json(
        { error: "Accès réservé aux administrateurs et coordinateurs." },
        { status: 403 }
      ),
    };
  }
  return res;
}

export async function requireCommunityAccess(): Promise<{ user: SafeUser } | { error: NextResponse }> {
  const res = await requireUser();
  if ("error" in res) return res;
  if (!res.user.isCommunityManager && res.user.role !== "ADMIN") {
    return {
      error: NextResponse.json(
        { error: "Espace réservé aux Community Managers autorisés." },
        { status: 403 }
      ),
    };
  }
  return res;
}

export async function requireClientAccess(): Promise<{ user: SafeUser } | { error: NextResponse }> {
  const res = await requireUser();
  if ("error" in res) return res;
  if (!res.user.isClientManager && res.user.role !== "ADMIN") {
    return {
      error: NextResponse.json(
        { error: "Espace réservé aux Chargés des clients autorisés." },
        { status: 403 }
      ),
    };
  }
  return res;
}

export function computeProjectAccess<
  T extends {
    id?: string;
    leadId: string;
    status: string;
    members: { userId: string; projectRole: string }[];
  },
>(user: SafeUser, project: T | null) {
  if (!project) {
    return {
      project: null,
      canView: false,
      canEdit: false,
      canManage: false,
      canAssign: false,
      canDelete: false,
      memberRole: null,
      isClosed: false,
    };
  }

  const isClosed = project.status === "CLOTURE";
  if (user.role === "EXTERNE") {
    const matchesProject = Boolean(project.id && user.guestProjectId && project.id === user.guestProjectId);
    if (!matchesProject || isClosed) {
      return {
        project,
        canView: false,
        canEdit: false,
        canManage: false,
        canAssign: false,
        canDelete: false,
        memberRole: matchesProject ? "COLLABORATEUR" : null,
        isClosed,
      };
    }
    return {
      project,
      canView: true,
      canEdit: true,
      canManage: false,
      canAssign: false,
      canDelete: false,
      memberRole: "COLLABORATEUR",
      isClosed: false,
    };
  }

  const membership = project.members.find((m) => m.userId === user.id);
  const memberRole = membership?.projectRole ?? null;
  const isAdmin = user.role === "ADMIN";
  const isScrumMaster = memberRole === "SCRUM_MASTER";
  const isLead =
    project.leadId === user.id ||
    isScrumMaster ||
    memberRole === "CHEF_VIDEO" ||
    memberRole === "RESPONSABLE";

  const canView = isAdmin || !!membership || project.leadId === user.id;
  const canManage = (isAdmin || isLead) && (!isClosed || isAdmin);
  const canAssign = isScrumMaster && !isClosed;
  const canDelete = isAdmin || isScrumMaster;
  const canEdit =
    !isClosed &&
    (isAdmin || isLead || memberRole === "COLLABORATEUR");

  return { project, canView, canEdit, canManage, canAssign, canDelete, memberRole, isClosed };
}

export async function getProjectAccess(user: SafeUser, projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      members: { select: { userId: true, projectRole: true } },
    },
  });
  return computeProjectAccess(user, project);
}
