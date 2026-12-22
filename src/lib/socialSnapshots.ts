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
  } else {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "SocialFollowerSnapshot" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "accountId" TEXT NOT NULL,
        "followersCount" INTEGER NOT NULL,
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
  }
  snapshotTableReady = true;
}

export async function recordFollowerSnapshot(accountId: string, followersCount: number) {
  await ensureFollowerSnapshotTable();
  await prisma.socialFollowerSnapshot.create({
    data: {
      accountId,
      followersCount: Math.max(0, Math.round(followersCount)),
    },
  });
}

export interface FollowerAccountStat {
  id: string;
  platform: string;
  handle: string;
  displayName: string;
  followersCount: number;
  sharePct: number;
  postsCount: number;
  delta: number | null;
  lastRecordedAt: string | null;
}

export interface FollowerHistoryPoint {
  date: string;
  total: number;
}

export interface FollowerStatsPayload {
  breakdown: FollowerAccountStat[];
  history: FollowerHistoryPoint[];
  totalDelta: number | null;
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
    updatedAt: Date;
    _count: { posts: number };
  }[]
): Promise<FollowerStatsPayload> {
  await ensureFollowerSnapshotTable();

  const totalFollowers = accounts.reduce((sum, a) => sum + a.followersCount, 0);
  const snapshots = accounts.length
    ? await prisma.socialFollowerSnapshot.findMany({
        where: { accountId: { in: accounts.map((a) => a.id) } },
        orderBy: { recordedAt: "asc" },
        take: 1000,
      })
    : [];

  const byAccount = new Map<string, { followersCount: number; recordedAt: Date }[]>();
  for (const s of snapshots) {
    const list = byAccount.get(s.accountId) || [];
    list.push({ followersCount: s.followersCount, recordedAt: s.recordedAt });
    byAccount.set(s.accountId, list);
  }

  const breakdown: FollowerAccountStat[] = accounts
    .map((a) => {
      const list = byAccount.get(a.id) || [];
      const delta =
        list.length >= 2
          ? list[list.length - 1].followersCount - list[0].followersCount
          : null;
      return {
        id: a.id,
        platform: a.platform,
        handle: a.handle,
        displayName: a.displayName,
        followersCount: a.followersCount,
        sharePct: totalFollowers > 0 ? Math.round((a.followersCount / totalFollowers) * 100) : 0,
        postsCount: a._count.posts,
        delta,
        lastRecordedAt: list.length
          ? list[list.length - 1].recordedAt.toISOString()
          : a.updatedAt.toISOString(),
      };
    })
    .sort((a, b) => b.followersCount - a.followersCount);

  // Daily cumulative history carrying forward each account's latest known value
  const dayBuckets = new Map<string, Map<string, number>>();
  for (const s of snapshots) {
    const day = s.recordedAt.toISOString().slice(0, 10);
    let bucket = dayBuckets.get(day);
    if (!bucket) {
      bucket = new Map();
      dayBuckets.set(day, bucket);
    }
    bucket.set(s.accountId, s.followersCount);
  }

  const sortedDays = Array.from(dayBuckets.keys()).sort();
  const running = new Map<string, number>();
  const history: FollowerHistoryPoint[] = sortedDays.map((day) => {
    const updates = dayBuckets.get(day)!;
    for (const [accId, val] of updates.entries()) {
      running.set(accId, val);
    }
    let total = 0;
    for (const val of running.values()) total += val;
    return { date: day, total };
  });

  // Ensure current live total appears as the latest point if snapshots are behind
  const today = new Date().toISOString().slice(0, 10);
  if (accounts.length > 0) {
    if (history.length === 0) {
      history.push({ date: today, total: totalFollowers });
    } else if (history[history.length - 1].date === today) {
      history[history.length - 1] = { date: today, total: totalFollowers };
    } else if (history[history.length - 1].total !== totalFollowers) {
      history.push({ date: today, total: totalFollowers });
    }
  }

  // If we have multiple snapshots on the same day, surface point-level delta from snapshots
  let totalDelta: number | null = null;
  if (history.length >= 2) {
    totalDelta = history[history.length - 1].total - history[0].total;
  } else if (snapshots.length >= 2) {
    const deltas = breakdown.map((b) => b.delta).filter((d): d is number => d !== null);
    if (deltas.length > 0) {
      totalDelta = deltas.reduce((s, d) => s + d, 0);
    }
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
    topAccount,
  };
}
