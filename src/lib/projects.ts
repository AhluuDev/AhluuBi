import { prisma } from "./prisma";
import { ensureTaskAssigneeSchema } from "./tasks";

export const MAX_NEEDED_PROFILES = 20;
export const MAX_PROFILE_LABEL_LENGTH = 60;

let projectSchemaReady = false;

export async function ensureProjectSchema(): Promise<void> {
  if (projectSchemaReady) return;
  const dbUrl = process.env.DATABASE_URL || "";
  if (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://")) {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Project"
      ADD COLUMN IF NOT EXISTS "neededProfiles" TEXT NOT NULL DEFAULT '[]'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "ProjectMember"
      ADD COLUMN IF NOT EXISTS "profile" TEXT
    `);
  } else {
    const cols = (await prisma.$queryRawUnsafe(
      `PRAGMA table_info("Project")`
    )) as { name: string }[];
    if (!cols.some((c) => c.name === "neededProfiles")) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "Project" ADD COLUMN "neededProfiles" TEXT NOT NULL DEFAULT '[]'`
      );
    }
    const memberCols = (await prisma.$queryRawUnsafe(
      `PRAGMA table_info("ProjectMember")`
    )) as { name: string }[];
    if (!memberCols.some((c) => c.name === "profile")) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "ProjectMember" ADD COLUMN "profile" TEXT`
      );
    }
  }
  projectSchemaReady = true;
}

export function sanitizeNeededProfiles(input: string[] | null | undefined): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== "string") continue;
    const clean = item.trim().slice(0, MAX_PROFILE_LABEL_LENGTH);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= MAX_NEEDED_PROFILES) break;
  }
  return out;
}

export function parseNeededProfiles(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return sanitizeNeededProfiles(Array.isArray(parsed) ? parsed : []);
  } catch {
    return [];
  }
}

export function resolveProjectProfile(
  raw: string | null | undefined,
  neededProfiles: string[]
): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw.trim().slice(0, MAX_PROFILE_LABEL_LENGTH);
  if (!clean) return null;
  const matched = neededProfiles.find((p) => p.toLowerCase() === clean.toLowerCase());
  return matched ?? clean;
}

export function getUnfilledProfiles(
  neededProfiles: string[],
  members: { profile?: string | null }[]
): string[] {
  const filled = new Set(
    members.map((m) => (m.profile || "").trim().toLowerCase()).filter(Boolean)
  );
  return neededProfiles.filter((p) => !filled.has(p.trim().toLowerCase()));
}

export const PROFILE_TASK_DESC_PREFIX = "Poste assigné sur le projet";

export async function syncMemberProfileTask(params: {
  project: { id: string; name: string; dueDate?: Date | null };
  userId: string;
  actorId: string;
  profile: string | null;
}) {
  const existing = await prisma.task.findFirst({
    where: {
      projectId: params.project.id,
      assigneeId: params.userId,
      description: { startsWith: PROFILE_TASK_DESC_PREFIX },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true },
  });

  if (!params.profile) {
    if (existing && existing.status === "A_FAIRE") {
      await prisma.task.delete({ where: { id: existing.id } }).catch(() => {});
    }
    return null;
  }

  const title = `${params.profile} — ${params.project.name}`.slice(0, 160);
  const description = `${PROFILE_TASK_DESC_PREFIX} « ${params.project.name} » : ${params.profile}.`;

  if (existing) {
    return prisma.task.update({
      where: { id: existing.id },
      data: { title, description },
    });
  }

  await ensureTaskAssigneeSchema();

  return prisma.task.create({
    data: {
      projectId: params.project.id,
      title,
      description,
      status: "A_FAIRE",
      priority: "MOYENNE",
      assigneeId: params.userId,
      creatorId: params.actorId,
      dueDate: params.project.dueDate ?? null,
      assignees: {
        create: [{ userId: params.userId }],
      },
    },
  });
}
