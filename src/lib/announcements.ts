import { prisma } from "./prisma";

export const ANNOUNCEMENT_DURATION_MS = {
  "24h": 24 * 60 * 60 * 1000,
  "3d": 3 * 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "14d": 14 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
} as const;

export type AnnouncementDurationKey =
  | keyof typeof ANNOUNCEMENT_DURATION_MS
  | "never"
  | "keep";

let announcementSchemaReady = false;

export async function ensureAnnouncementSchema(): Promise<void> {
  if (announcementSchemaReady) return;
  const dbUrl = process.env.DATABASE_URL || "";
  if (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://")) {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Announcement"
      ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3)
    `);
  } else {
    const cols = (await prisma.$queryRawUnsafe(
      `PRAGMA table_info("Announcement")`
    )) as { name: string }[];
    if (!cols.some((c) => c.name === "expiresAt")) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "Announcement" ADD COLUMN "expiresAt" DATETIME`
      );
    }
  }
  announcementSchemaReady = true;
}

export function activeAnnouncementWhere(now = new Date()) {
  return {
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  };
}

export function resolveAnnouncementExpiresAt(input: {
  duration?: AnnouncementDurationKey;
  expiresAt?: string | null;
  defaultDuration?: keyof typeof ANNOUNCEMENT_DURATION_MS | "never";
}): { ok: true; shouldUpdate: boolean; value: Date | null } | { ok: false; error: string } {
  if (input.expiresAt !== undefined) {
    if (input.expiresAt === null || input.expiresAt === "") {
      return { ok: true, shouldUpdate: true, value: null };
    }
    const parsed = new Date(input.expiresAt);
    if (Number.isNaN(parsed.getTime())) {
      return { ok: false, error: "Date d'expiration invalide." };
    }
    if (parsed.getTime() <= Date.now()) {
      return { ok: false, error: "La date d'expiration doit être dans le futur." };
    }
    return { ok: true, shouldUpdate: true, value: parsed };
  }

  if (input.duration === "keep") {
    return { ok: true, shouldUpdate: false, value: null };
  }

  if (input.duration === "never") {
    return { ok: true, shouldUpdate: true, value: null };
  }

  if (input.duration && input.duration in ANNOUNCEMENT_DURATION_MS) {
    return {
      ok: true,
      shouldUpdate: true,
      value: new Date(Date.now() + ANNOUNCEMENT_DURATION_MS[input.duration]),
    };
  }

  if (input.defaultDuration) {
    if (input.defaultDuration === "never") {
      return { ok: true, shouldUpdate: true, value: null };
    }
    return {
      ok: true,
      shouldUpdate: true,
      value: new Date(Date.now() + ANNOUNCEMENT_DURATION_MS[input.defaultDuration]),
    };
  }

  return { ok: true, shouldUpdate: false, value: null };
}
