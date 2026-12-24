import { prisma } from "./prisma";

export interface IdeaAttachment {
  name: string;
  url: string;
  mimeType: string;
  size?: number;
}

export const IDEA_DESCRIPTION_MAX_LENGTH = 20000;

let ideaSchemaReady = false;

export async function ensureIdeaSchema(): Promise<void> {
  if (ideaSchemaReady) return;
  const dbUrl = process.env.DATABASE_URL || "";
  if (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://")) {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Idea"
      ADD COLUMN IF NOT EXISTS "attachment" TEXT
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Idea"
      ADD COLUMN IF NOT EXISTS "projectCategory" TEXT
    `);
  } else {
    const cols = (await prisma.$queryRawUnsafe(
      `PRAGMA table_info("Idea")`
    )) as { name: string }[];
    if (!cols.some((c) => c.name === "attachment")) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "Idea" ADD COLUMN "attachment" TEXT`
      );
    }
    if (!cols.some((c) => c.name === "projectCategory")) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "Idea" ADD COLUMN "projectCategory" TEXT`
      );
    }
  }
  ideaSchemaReady = true;
}

export function parseIdeaAttachment(raw: string | null | undefined): IdeaAttachment | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<IdeaAttachment>;
    if (!parsed || typeof parsed.name !== "string" || typeof parsed.url !== "string") {
      return null;
    }
    if (!parsed.url.startsWith("/api/uploads/")) return null;
    return {
      name: parsed.name,
      url: parsed.url,
      mimeType: typeof parsed.mimeType === "string" ? parsed.mimeType : "text/plain",
      size: typeof parsed.size === "number" ? parsed.size : undefined,
    };
  } catch {
    return null;
  }
}
