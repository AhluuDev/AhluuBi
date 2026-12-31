import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import {
  ensurePushSchema,
  getVapidPublicKey,
  isPushConfigured,
  sendPushToUsers,
} from "@/lib/push";
import { safeErrorResponse } from "@/lib/services";

const subscribeSchema = z.object({
  endpoint: z.string().trim().url("Endpoint push invalide.").max(2000),
  keys: z.object({
    p256dh: z.string().trim().min(10).max(500),
    auth: z.string().trim().min(10).max(500),
  }),
  sendTest: z.boolean().optional(),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().trim().min(1).max(2000).optional(),
});

export async function GET() {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  await ensurePushSchema();
  const count = await prisma.pushSubscription.count({
    where: { userId: auth.user.id },
  });

  return NextResponse.json({
    configured: isPushConfigured(),
    publicKey: getVapidPublicKey(),
    subscribed: count > 0,
    deviceCount: count,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  try {
    await ensurePushSchema();
    const body = await req.json();

    // Allow sending a test push directly to current user's already-registered devices
    if (body && body.testOnly === true) {
      if (!isPushConfigured()) {
        return NextResponse.json(
          { error: "Les notifications push ne sont pas encore configurées sur le serveur." },
          { status: 503 }
        );
      }
      const res = await sendPushToUsers([auth.user.id], {
        title: "Ahluu Bi · Notifications actives",
        body: `Salut ${auth.user.fullName.split(" ")[0]} ! Vous recevrez désormais vos nouveaux messages ici.`,
        url: auth.user.role === "EXTERNE" && auth.user.guestProjectId
          ? `/projects/${auth.user.guestProjectId}`
          : "/messages",
        tag: "ahluu-test",
      });
      return NextResponse.json({ ok: true, ...res });
    }

    const parsed = subscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Abonnement push invalide." },
        { status: 400 }
      );
    }

    // Only allow https push endpoints (browser push services are always HTTPS)
    if (!parsed.data.endpoint.startsWith("https://")) {
      return NextResponse.json({ error: "Endpoint push HTTPS requis." }, { status: 400 });
    }

    const ua = (req.headers.get("user-agent") || "").slice(0, 240) || null;

    await prisma.pushSubscription.upsert({
      where: { endpoint: parsed.data.endpoint },
      create: {
        userId: auth.user.id,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
        userAgent: ua,
      },
      update: {
        userId: auth.user.id,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
        userAgent: ua,
      },
    });

    if (parsed.data.sendTest && isPushConfigured()) {
      await sendPushToUsers([auth.user.id], {
        title: "Ahluu Bi · Notifications activées",
        body: "Vous recevrez maintenant une alerte dès qu’un nouveau message arrive.",
        url: auth.user.role === "EXTERNE" && auth.user.guestProjectId
          ? `/projects/${auth.user.guestProjectId}`
          : "/messages",
        tag: "ahluu-welcome",
      });
    }

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  try {
    await ensurePushSchema();
    const raw = await req.json().catch(() => ({}));
    const parsed = unsubscribeSchema.safeParse(raw);
    const endpoint = parsed.success ? parsed.data.endpoint : undefined;

    if (endpoint) {
      await prisma.pushSubscription.deleteMany({
        where: { userId: auth.user.id, endpoint },
      });
    } else {
      await prisma.pushSubscription.deleteMany({
        where: { userId: auth.user.id },
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
