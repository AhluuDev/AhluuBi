import * as webpush from "web-push";
import { prisma } from "./prisma";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  icon?: string;
}

let pushSchemaReady = false;
let vapidInitialized = false;

export function getVapidPublicKey(): string | null {
  const key = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY || "").trim();
  return key || null;
}

export function isPushConfigured(): boolean {
  const pub = getVapidPublicKey();
  const priv = (process.env.VAPID_PRIVATE_KEY || "").trim();
  return Boolean(pub && priv);
}

function ensureVapidConfigured(): boolean {
  if (!isPushConfigured()) return false;
  if (vapidInitialized) return true;
  const pub = getVapidPublicKey()!;
  const priv = process.env.VAPID_PRIVATE_KEY!.trim();
  const subject = (process.env.VAPID_SUBJECT || "mailto:ahluudev@gmail.com").trim();
  webpush.setVapidDetails(subject, pub, priv);
  vapidInitialized = true;
  return true;
}

export async function ensurePushSchema(): Promise<void> {
  if (pushSchemaReady) return;
  const dbUrl = process.env.DATABASE_URL || "";
  if (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://")) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "PushSubscription" (
        "id" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "endpoint" TEXT NOT NULL,
        "p256dh" TEXT NOT NULL,
        "auth" TEXT NOT NULL,
        "userAgent" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint")
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "PushSubscription_userId_idx" ON "PushSubscription"("userId")
    `);
  } else {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "PushSubscription" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "userId" TEXT NOT NULL,
        "endpoint" TEXT NOT NULL,
        "p256dh" TEXT NOT NULL,
        "auth" TEXT NOT NULL,
        "userAgent" TEXT,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint")
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "PushSubscription_userId_idx" ON "PushSubscription"("userId")
    `);
  }
  pushSchemaReady = true;
}

export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload
): Promise<{ sent: number; failed: number }> {
  if (!ensureVapidConfigured()) return { sent: 0, failed: 0 };

  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { sent: 0, failed: 0 };

  try {
    await ensurePushSchema();

    const subscriptions = await prisma.pushSubscription.findMany({
      where: {
        userId: { in: uniqueIds },
        user: { status: "ACTIF" },
      },
      select: {
        id: true,
        endpoint: true,
        p256dh: true,
        auth: true,
      },
    });

    if (subscriptions.length === 0) return { sent: 0, failed: 0 };

    const serialized = JSON.stringify({
      title: payload.title.slice(0, 120),
      body: payload.body.slice(0, 240),
      url: payload.url || "/messages",
      tag: payload.tag || "ahluu-notif",
      icon: payload.icon || "/icon-192.png",
      badge: "/icon-192.png",
    });

    const staleIds: string[] = [];
    let sent = 0;
    let failed = 0;

    await Promise.allSettled(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            serialized,
            { TTL: 86400, timeout: 5000 }
          );
          sent += 1;
        } catch (err: unknown) {
          failed += 1;
          const statusCode =
            err && typeof err === "object" && "statusCode" in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            staleIds.push(sub.id);
          } else {
            console.error("Web push send error:", statusCode || err);
          }
        }
      })
    );

    if (staleIds.length > 0) {
      await prisma.pushSubscription
        .deleteMany({ where: { id: { in: staleIds } } })
        .catch(() => {});
    }

    return { sent, failed };
  } catch (err) {
    console.error("sendPushToUsers error:", err);
    return { sent: 0, failed: 0 };
  }
}
