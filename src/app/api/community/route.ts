import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireCommunityAccess } from "@/lib/auth";
import { createNotification, safeErrorResponse } from "@/lib/services";
import { SOCIAL_PLATFORM_LABELS } from "@/lib/utils";
import {
  fetchSocialAccountStats,
  normalizeSocialUrl,
  parseSocialUrl,
  type SocialSyncResult,
} from "@/lib/socialStats";
import {
  computeFollowerStats,
  ensureFollowerSnapshotTable,
  recordFollowerSnapshot,
} from "@/lib/socialSnapshots";

export async function GET() {
  const auth = await requireCommunityAccess();
  if ("error" in auth) return auth.error;

  await ensureFollowerSnapshotTable();

  const [accounts, posts, cmMembers] = await Promise.all([
    prisma.socialAccount.findMany({
      include: {
        owner: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
        _count: { select: { posts: true } },
      },
      orderBy: { followersCount: "desc" },
    }),
    prisma.socialPost.findMany({
      include: {
        account: { select: { id: true, platform: true, handle: true, displayName: true } },
        author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
      },
      orderBy: [{ scheduledAt: "asc" }, { createdAt: "desc" }],
    }),
    prisma.user.findMany({
      where: {
        status: "ACTIF",
        role: { not: "EXTERNE" },
        isCommunityManager: true,
      },
      select: {
        id: true,
        fullName: true,
        pseudo: true,
        avatarColor: true,
        avatarUrl: true,
      },
      orderBy: { fullName: "asc" },
    }),
  ]);

  const totalFollowers = accounts.reduce((acc, a) => acc + a.followersCount, 0);
  const totalPostsCount = accounts.reduce((acc, a) => acc + a.postsCount, 0);
  const totalViews = posts.reduce((acc, p) => acc + p.views, 0);
  const totalEngagement = posts.reduce((acc, p) => acc + p.likes + p.commentsCount + p.shares, 0);
  const followerStats = await computeFollowerStats(accounts);

  return NextResponse.json({
    accounts,
    posts,
    cmMembers,
    followerStats,
    stats: {
      totalFollowers,
      totalPostsCount,
      totalViews,
      totalEngagement,
      publishedCount: posts.filter((p) => p.status === "PUBLIE").length,
      scheduledCount: posts.filter((p) => p.status === "PLANIFIE").length,
      draftCount: posts.filter((p) => p.status === "BROUILLON" || p.status === "IDEE").length,
    },
  });
}

const platformEnum = z.enum([
  "INSTAGRAM",
  "TIKTOK",
  "YOUTUBE",
  "LINKEDIN",
  "X_TWITTER",
  "FACEBOOK",
  "GITHUB",
]);

const accountSchema = z.object({
  kind: z.literal("account"),
  platform: platformEnum.optional(),
  handle: z.string().max(80).optional(),
  displayName: z.string().max(80).optional(),
  url: z.string().nullable().optional(),
  followersCount: z
    .number({ invalid_type_error: "Nombre d'abonnés requis." })
    .int("Nombre d'abonnés entier requis.")
    .min(0, "Le nombre d'abonnés doit être positif ou nul."),
  postsCount: z
    .number({ invalid_type_error: "Nombre de publications requis." })
    .int("Nombre de publications entier requis.")
    .min(0, "Le nombre de publications doit être positif ou nul."),
  engagementRate: z.number().min(0).max(100).default(0),
  notes: z.string().max(500).optional(),
  ownerId: z.string().nullable().optional(),
});

async function validateCmOwnerId(ownerId: string | null | undefined): Promise<{
  ok: true;
  ownerId: string | null;
} | {
  ok: false;
  error: string;
}> {
  if (!ownerId || !ownerId.trim()) return { ok: true, ownerId: null };
  const candidate = await prisma.user.findUnique({
    where: { id: ownerId.trim() },
    select: { id: true, status: true, role: true, isCommunityManager: true },
  });
  if (!candidate || candidate.status !== "ACTIF" || candidate.role === "EXTERNE" || !candidate.isCommunityManager) {
    return {
      ok: false,
      error: "Le responsable désigné doit être un membre actif de l'équipe Community Management.",
    };
  }
  return { ok: true, ownerId: candidate.id };
}

const postSchema = z.object({
  kind: z.literal("post"),
  accountId: z.string().min(1),
  title: z.string().min(2).max(140),
  content: z.string().min(2).max(2000),
  mediaUrl: z.string().nullable().optional(),
  status: z.enum(["IDEE", "BROUILLON", "PLANIFIE", "PUBLIE"]).default("BROUILLON"),
  scheduledAt: z.string().nullable().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireCommunityAccess();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    if (body.kind === "account") {
      await ensureFollowerSnapshotTable();
      const rawFollowers =
        body.followersCount === "" || body.followersCount === undefined || body.followersCount === null
          ? undefined
          : Number(body.followersCount);
      const rawPosts =
        body.postsCount === "" || body.postsCount === undefined || body.postsCount === null
          ? undefined
          : Number(body.postsCount);
      const parsed = accountSchema.safeParse({
        ...body,
        followersCount: Number.isNaN(rawFollowers as number) ? undefined : rawFollowers,
        postsCount: Number.isNaN(rawPosts as number) ? undefined : rawPosts,
        engagementRate:
          body.engagementRate === "" || body.engagementRate === undefined
            ? 0
            : Number(body.engagementRate),
      });
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
      }

      const rawUrl = parsed.data.url?.trim() || "";
      const normalizedUrl = rawUrl ? normalizeSocialUrl(rawUrl) : null;
      if (rawUrl && !normalizedUrl) {
        return NextResponse.json({ error: "URL invalide (http/https requis)." }, { status: 400 });
      }

      const detected = normalizedUrl ? parseSocialUrl(normalizedUrl) : null;
      const platform = parsed.data.platform || detected?.platform;
      const handle = (parsed.data.handle?.trim() || detected?.handle || "").trim();
      const displayName = (
        parsed.data.displayName?.trim() ||
        detected?.displayName ||
        ""
      ).trim();

      if (!platform) {
        return NextResponse.json(
          { error: "Plateforme introuvable : précisez la plateforme ou fournissez une URL reconnue." },
          { status: 400 }
        );
      }
      if (!handle || !displayName) {
        return NextResponse.json(
          { error: "Renseignez une URL valide ou le handle + nom d’affichage." },
          { status: 400 }
        );
      }

      const followersCount = parsed.data.followersCount;
      const postsCount = parsed.data.postsCount;

      let resolvedOwnerId: string | null = auth.user.isCommunityManager ? auth.user.id : null;
      if (parsed.data.ownerId !== undefined) {
        const ownerCheck = await validateCmOwnerId(parsed.data.ownerId);
        if (!ownerCheck.ok) {
          return NextResponse.json({ error: ownerCheck.error }, { status: 400 });
        }
        resolvedOwnerId = ownerCheck.ownerId;
      }

      const account = await prisma.socialAccount.create({
        data: {
          platform,
          handle,
          displayName,
          url: detected?.url || normalizedUrl,
          followersCount,
          postsCount,
          engagementRate: parsed.data.engagementRate,
          notes: parsed.data.notes || "",
          ownerId: resolvedOwnerId,
        },
        include: {
          owner: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
          _count: { select: { posts: true } },
        },
      });
      await recordFollowerSnapshot(account.id, account.followersCount, account.postsCount).catch((err) => {
        console.warn("[socialSnapshots] create snapshot failed", err);
      });
      if (resolvedOwnerId && resolvedOwnerId !== auth.user.id) {
        await createNotification({
          userId: resolvedOwnerId,
          type: "SYSTEM",
          title: `Responsable ${SOCIAL_PLATFORM_LABELS[account.platform] || account.platform}`,
          content: `${auth.user.fullName} vous a désigné responsable du compte ${account.displayName} (${account.handle}).`,
          linkUrl: "/community",
          sendEmail: false,
        });
      }
      return NextResponse.json({ account, sync: null }, { status: 201 });
    }

    const parsed = postSchema.safeParse({ ...body, kind: "post" });
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }
    const post = await prisma.socialPost.create({
      data: {
        accountId: parsed.data.accountId,
        title: parsed.data.title.trim(),
        content: parsed.data.content.trim(),
        mediaUrl: parsed.data.mediaUrl || null,
        status: parsed.data.status,
        scheduledAt: parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null,
        publishedAt: parsed.data.status === "PUBLIE" ? new Date() : null,
        authorId: auth.user.id,
      },
      include: {
        account: { select: { id: true, platform: true, handle: true, displayName: true } },
        author: { select: { id: true, fullName: true } },
      },
    });
    return NextResponse.json({ post }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireCommunityAccess();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    if (body.kind === "account" && body.id) {
      await ensureFollowerSnapshotTable();
      if (body.refreshStats) {
        const existing = await prisma.socialAccount.findUnique({ where: { id: body.id } });
        if (!existing) {
          return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });
        }
        if (!existing.url) {
          return NextResponse.json(
            { error: "Ajoutez d'abord une URL à ce compte pour actualiser ses abonnés." },
            { status: 400 }
          );
        }
        const sync = await fetchSocialAccountStats(existing.url);
        if (!sync.synced || typeof sync.followersCount !== "number") {
          return NextResponse.json({ account: existing, sync });
        }
        const rawSlug = existing.handle.replace(/^@/, "").toLowerCase();
        const shouldUpdateName =
          !!sync.displayName && existing.displayName.toLowerCase() === rawSlug;
        const account = await prisma.socialAccount.update({
          where: { id: body.id },
          data: {
            followersCount: sync.followersCount,
            ...(shouldUpdateName ? { displayName: sync.displayName } : {}),
          },
          include: {
            owner: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
            _count: { select: { posts: true } },
          },
        });
        if (sync.followersCount !== existing.followersCount) {
          await ensureFollowerSnapshotTable()
            .then(async () => {
              const existingCount = await prisma.socialFollowerSnapshot.count({
                where: { accountId: existing.id },
              });
              if (existingCount === 0) {
                await recordFollowerSnapshot(
                  existing.id,
                  existing.followersCount,
                  existing.postsCount
                );
              }
              await recordFollowerSnapshot(existing.id, sync.followersCount!, existing.postsCount);
            })
            .catch((err) => console.warn("[socialSnapshots] refresh snapshot failed", err));
        }
        return NextResponse.json({ account, sync });
      }

      const existingBeforeEdit = await prisma.socialAccount.findUnique({ where: { id: body.id } });
      if (!existingBeforeEdit) {
        return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });
      }

      const data: Record<string, unknown> = {};
      if (body.platform !== undefined) {
        const p = platformEnum.safeParse(body.platform);
        if (!p.success) return NextResponse.json({ error: "Plateforme invalide." }, { status: 400 });
        data.platform = p.data;
      }
      if (body.handle !== undefined) {
        const h = String(body.handle).trim();
        if (!h) return NextResponse.json({ error: "Handle requis." }, { status: 400 });
        data.handle = h.slice(0, 80);
      }
      if (body.displayName !== undefined) {
        const d = String(body.displayName).trim();
        if (!d) return NextResponse.json({ error: "Nom d'affichage requis." }, { status: 400 });
        data.displayName = d.slice(0, 80);
      }
      let nextUrl = existingBeforeEdit.url;
      if (body.url !== undefined) {
        const raw = body.url ? String(body.url).trim() : "";
        if (!raw) {
          data.url = null;
          nextUrl = null;
        } else {
          const norm = normalizeSocialUrl(raw);
          if (!norm) {
            return NextResponse.json({ error: "URL invalide (http/https requis)." }, { status: 400 });
          }
          data.url = norm;
          nextUrl = norm;
        }
      }
      if (body.followersCount !== undefined) {
        const f = Number(body.followersCount);
        if (!Number.isInteger(f) || f < 0) {
          return NextResponse.json({ error: "Nombre d'abonnés invalide." }, { status: 400 });
        }
        data.followersCount = f;
      }
      if (body.postsCount !== undefined) {
        const pc = Number(body.postsCount);
        if (!Number.isInteger(pc) || pc < 0) {
          return NextResponse.json({ error: "Nombre de publications invalide." }, { status: 400 });
        }
        data.postsCount = pc;
      }
      if (body.engagementRate !== undefined) {
        const er = Number(body.engagementRate);
        if (!Number.isFinite(er) || er < 0 || er > 100) {
          return NextResponse.json({ error: "Taux d'engagement invalide (0–100)." }, { status: 400 });
        }
        data.engagementRate = er;
      }
      if (body.status !== undefined) {
        if (body.status !== "ACTIF" && body.status !== "PAUSE") {
          return NextResponse.json({ error: "Statut invalide." }, { status: 400 });
        }
        data.status = body.status;
      }
      if (body.notes !== undefined) data.notes = String(body.notes).slice(0, 500);
      if (body.ownerId !== undefined) {
        const ownerCheck = await validateCmOwnerId(
          body.ownerId === null ? null : String(body.ownerId)
        );
        if (!ownerCheck.ok) {
          return NextResponse.json({ error: ownerCheck.error }, { status: 400 });
        }
        data.ownerId = ownerCheck.ownerId;
      }

      let sync: SocialSyncResult | null = null;
      if (body.followersCount === undefined && nextUrl && nextUrl !== existingBeforeEdit.url) {
        sync = await fetchSocialAccountStats(nextUrl);
        if (sync.synced && typeof sync.followersCount === "number") {
          data.followersCount = sync.followersCount;
        }
      }

      const account = await prisma.socialAccount.update({
        where: { id: body.id },
        data,
        include: {
          owner: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
          _count: { select: { posts: true } },
        },
      });
      if (
        account.ownerId &&
        account.ownerId !== existingBeforeEdit.ownerId &&
        account.ownerId !== auth.user.id
      ) {
        await createNotification({
          userId: account.ownerId,
          type: "SYSTEM",
          title: `Responsable ${SOCIAL_PLATFORM_LABELS[account.platform] || account.platform}`,
          content: `${auth.user.fullName} vous a désigné responsable du compte ${account.displayName} (${account.handle}).`,
          linkUrl: "/community",
          sendEmail: false,
        });
      }
      if (
        account.followersCount !== existingBeforeEdit.followersCount ||
        account.postsCount !== existingBeforeEdit.postsCount
      ) {
        await ensureFollowerSnapshotTable()
          .then(async () => {
            const existingCount = await prisma.socialFollowerSnapshot.count({
              where: { accountId: account.id },
            });
            if (existingCount === 0) {
              await recordFollowerSnapshot(
                account.id,
                existingBeforeEdit.followersCount,
                existingBeforeEdit.postsCount
              );
            }
            await recordFollowerSnapshot(account.id, account.followersCount, account.postsCount);
          })
          .catch((err) => console.warn("[socialSnapshots] edit snapshot failed", err));
      }
      return NextResponse.json({ account, sync });
    }

    if (body.id) {
      const post = await prisma.socialPost.update({
        where: { id: body.id },
        data: {
          ...(body.status !== undefined
            ? {
                status: body.status,
                ...(body.status === "PUBLIE" ? { publishedAt: new Date() } : {}),
              }
            : {}),
          ...(body.likes !== undefined ? { likes: Number(body.likes) } : {}),
          ...(body.commentsCount !== undefined ? { commentsCount: Number(body.commentsCount) } : {}),
          ...(body.shares !== undefined ? { shares: Number(body.shares) } : {}),
          ...(body.views !== undefined ? { views: Number(body.views) } : {}),
          ...(body.title !== undefined ? { title: String(body.title) } : {}),
          ...(body.content !== undefined ? { content: String(body.content) } : {}),
        },
      });
      return NextResponse.json({ post });
    }
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireCommunityAccess();
  if ("error" in auth) return auth.error;

  const id = req.nextUrl.searchParams.get("id");
  const kind = req.nextUrl.searchParams.get("kind") || "post";
  if (!id) return NextResponse.json({ error: "id requis." }, { status: 400 });

  try {
    if (kind === "account") {
      const existing = await prisma.socialAccount.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });
      await prisma.socialAccount.delete({ where: { id } });
    } else {
      const existing = await prisma.socialPost.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: "Publication introuvable." }, { status: 404 });
      await prisma.socialPost.delete({ where: { id } });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
