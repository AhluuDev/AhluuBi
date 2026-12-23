import { prisma } from "./prisma";

let snapshotTableReady = false;

export async function ensureFollowerSnapshotTable() {
  if (snapshotTableReady) return;
  const dbUrl = process.env.DATABASE_URL || "";
  if (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://")) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "SocialFollowerSnapshot" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "accountId" TEXT NOT NULL,
        "followersCount" INTEGER NOT NULL,
        "postsCount" INTEGER NOT NULL DEFAULT 0,
        "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "SocialFollowerSnapshot_accountId_fkey"
          FOREIGN KEY ("accountId") REFERENCES "SocialAccount"("id")
          ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "SocialFollowerSnapshot_accountId_recordedAt_idx"
      ON "SocialFollowerSnapshot"("accountId", "recordedAt")
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "SocialAccount"
      ADD COLUMN IF NOT EXISTS "postsCount" INTEGER NOT NULL DEFAULT 0
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "SocialFollowerSnapshot"
      ADD COLUMN IF NOT EXISTS "postsCount" INTEGER NOT NULL DEFAULT 0
    `);
  } else {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "SocialFollowerSnapshot" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "accountId" TEXT NOT NULL,
        "followersCount" INTEGER NOT NULL,
        "postsCount" INTEGER NOT NULL DEFAULT 0,
        "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "SocialFollowerSnapshot_accountId_fkey"
          FOREIGN KEY ("accountId") REFERENCES "SocialAccount"("id")
          ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "SocialFollowerSnapshot_accountId_recordedAt_idx"
      ON "SocialFollowerSnapshot"("accountId", "recordedAt")
    `);
    const accCols = (await prisma.$queryRawUnsafe(
      `PRAGMA table_info("SocialAccount")`
    )) as { name: string }[];
    if (!accCols.some((c) => c.name === "postsCount")) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "SocialAccount" ADD COLUMN "postsCount" INTEGER NOT NULL DEFAULT 0`
      );
    }
    const snapCols = (await prisma.$queryRawUnsafe(
      `PRAGMA table_info("SocialFollowerSnapshot")`
    )) as { name: string }[];
    if (!snapCols.some((c) => c.name === "postsCount")) {
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "SocialFollowerSnapshot" ADD COLUMN "postsCount" INTEGER NOT NULL DEFAULT 0`
      );
    }
  }
  snapshotTableReady = true;
}

export async function recordFollowerSnapshot(
  accountId: string,
  followersCount: number,
  postsCount = 0
) {
  await ensureFollowerSnapshotTable();
  await prisma.socialFollowerSnapshot.create({
    data: {
      accountId,
      followersCount: Math.max(0, Math.round(followersCount)),
      postsCount: Math.max(0, Math.round(postsCount)),
    },
  });
}

export interface FollowerAccountStat {
  id: string;
  platform: string;
  handle: string;
  displayName: string;
  followersCount: number;
  postsCount: number;
  sharePct: number;
  postsSharePct: number;
  delta: number | null;
  postsDelta: number | null;
  lastRecordedAt: string | null;
}

export interface FollowerHistoryPoint {
  date: string;
  total: number;
  postsTotal: number;
}

export interface FollowerStatsPayload {
  breakdown: FollowerAccountStat[];
  history: FollowerHistoryPoint[];
  totalDelta: number | null;
  totalPostsDelta: number | null;
  topAccount: {
    id: string;
    platform: string;
    displayName: string;
    handle: string;
    followersCount: number;
  } | null;
}

export async function computeFollowerStats(
  accounts: {
    id: string;
    platform: string;
    handle: string;
    displayName: string;
    followersCount: number;
    postsCount: number;
    updatedAt: Date;
  }[]
): Promise<FollowerStatsPayload> {
  await ensureFollowerSnapshotTable();

  const totalFollowers = accounts.reduce((sum, a) => sum + a.followersCount, 0);
  const totalPosts = accounts.reduce((sum, a) => sum + a.postsCount, 0);
  const snapshots = accounts.length
    ? await prisma.socialFollowerSnapshot.findMany({
        where: { accountId: { in: accounts.map((a) => a.id) } },
        orderBy: { recordedAt: "asc" },
        take: 1000,
      })
    : [];

  const byAccount = new Map<
    string,
    { followersCount: number; postsCount: number; recordedAt: Date }[]
  >();
  for (const s of snapshots) {
    const list = byAccount.get(s.accountId) || [];
    list.push({
      followersCount: s.followersCount,
      postsCount: s.postsCount,
      recordedAt: s.recordedAt,
    });
    byAccount.set(s.accountId, list);
  }

  const breakdown: FollowerAccountStat[] = accounts
    .map((a) => {
      const list = byAccount.get(a.id) || [];
      const delta =
        list.length >= 2
          ? list[list.length - 1].followersCount - list[0].followersCount
          : null;
      const postsDelta =
        list.length >= 2
          ? list[list.length - 1].postsCount - list[0].postsCount
          : null;
      return {
        id: a.id,
        platform: a.platform,
        handle: a.handle,
        displayName: a.displayName,
        followersCount: a.followersCount,
        postsCount: a.postsCount,
        sharePct: totalFollowers > 0 ? Math.round((a.followersCount / totalFollowers) * 100) : 0,
        postsSharePct: totalPosts > 0 ? Math.round((a.postsCount / totalPosts) * 100) : 0,
        delta,
        postsDelta,
        lastRecordedAt: list.length
          ? list[list.length - 1].recordedAt.toISOString()
          : a.updatedAt.toISOString(),
      };
    })
    .sort((a, b) => b.followersCount - a.followersCount);

  const dayBuckets = new Map<string, Map<string, { followersCount: number; postsCount: number }>>();
  for (const s of snapshots) {
    const day = s.recordedAt.toISOString().slice(0, 10);
    let bucket = dayBuckets.get(day);
    if (!bucket) {
      bucket = new Map();
      dayBuckets.set(day, bucket);
    }
    bucket.set(s.accountId, {
      followersCount: s.followersCount,
      postsCount: s.postsCount,
    });
  }

  const sortedDays = Array.from(dayBuckets.keys()).sort();
  const running = new Map<string, { followersCount: number; postsCount: number }>();
  const history: FollowerHistoryPoint[] = sortedDays.map((day) => {
    const updates = dayBuckets.get(day)!;
    for (const [accId, val] of updates.entries()) {
      running.set(accId, val);
    }
    let total = 0;
    let postsTotal = 0;
    for (const val of running.values()) {
      total += val.followersCount;
      postsTotal += val.postsCount;
    }
    return { date: day, total, postsTotal };
  });

  const today = new Date().toISOString().slice(0, 10);
  if (accounts.length > 0) {
    if (history.length === 0) {
      history.push({ date: today, total: totalFollowers, postsTotal: totalPosts });
    } else if (history[history.length - 1].date === today) {
      history[history.length - 1] = {
        date: today,
        total: totalFollowers,
        postsTotal: totalPosts,
      };
    } else if (
      history[history.length - 1].total !== totalFollowers ||
      history[history.length - 1].postsTotal !== totalPosts
    ) {
      history.push({ date: today, total: totalFollowers, postsTotal: totalPosts });
    }
  }

  let totalDelta: number | null = null;
  let totalPostsDelta: number | null = null;
  if (history.length >= 2) {
    totalDelta = history[history.length - 1].total - history[0].total;
    totalPostsDelta = history[history.length - 1].postsTotal - history[0].postsTotal;
  } else if (snapshots.length >= 2) {
    const deltas = breakdown.map((b) => b.delta).filter((d): d is number => d !== null);
    if (deltas.length > 0) totalDelta = deltas.reduce((s, d) => s + d, 0);
    const pDeltas = breakdown.map((b) => b.postsDelta).filter((d): d is number => d !== null);
    if (pDeltas.length > 0) totalPostsDelta = pDeltas.reduce((s, d) => s + d, 0);
  }

  const top = breakdown.find((b) => b.followersCount > 0) || null;
  const topAccount = top
    ? {
        id: top.id,
        platform: top.platform,
        displayName: top.displayName,
        handle: top.handle,
        followersCount: top.followersCount,
      }
    : null;

  return {
    breakdown,
    history,
    totalDelta,
    totalPostsDelta,
    topAccount,
  };
}
