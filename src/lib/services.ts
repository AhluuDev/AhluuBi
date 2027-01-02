import { prisma } from "./prisma";
import { emitRealtime } from "./events";
import { extractMentions } from "./utils";
import { isSmtpConfigured, resolveAppUrl, sendNotificationEmail } from "./mailer";
import { sendPushToUsers } from "./push";

type NotificationType =
  | "TASK_ASSIGNED"
  | "MENTION"
  | "MESSAGE"
  | "COMMENT"
  | "IDEA_VALIDATED"
  | "PROJECT_INVITE"
  | "ANNOUNCEMENT"
  | "HACKATHON_REQUEST"
  | "SYSTEM";

const NOTIFICATION_EMAIL_META: Record<
  NotificationType,
  { badge: string; badgeColor: string; ctaLabel: string }
> = {
  TASK_ASSIGNED: { badge: "Tâche assignée", badgeColor: "#FF6B1A", ctaLabel: "Voir la tâche" },
  MENTION: { badge: "Mention", badgeColor: "#2D5BFF", ctaLabel: "Voir le message" },
  MESSAGE: { badge: "Message", badgeColor: "#2D5BFF", ctaLabel: "Voir le message" },
  COMMENT: { badge: "Commentaire", badgeColor: "#2D5BFF", ctaLabel: "Voir le commentaire" },
  IDEA_VALIDATED: { badge: "Boîte à idées", badgeColor: "#FFC93C", ctaLabel: "Voir l’idée" },
  PROJECT_INVITE: { badge: "Projet", badgeColor: "#2D5BFF", ctaLabel: "Ouvrir le projet" },
  ANNOUNCEMENT: { badge: "Annonce", badgeColor: "#FFC93C", ctaLabel: "Ouvrir Ahluu Bi" },
  HACKATHON_REQUEST: { badge: "Hackathon", badgeColor: "#FF6B1A", ctaLabel: "Voir le hackathon" },
  SYSTEM: { badge: "Notification", badgeColor: "#FFC93C", ctaLabel: "Ouvrir Ahluu Bi" },
};

export async function getPrimaryAdminEmail(): Promise<string | null> {
  try {
    const admin = await prisma.user.findFirst({
      where: { role: "ADMIN", status: "ACTIF" },
      orderBy: { createdAt: "asc" },
      select: { email: true },
    });
    return admin?.email || null;
  } catch {
    return null;
  }
}

export async function logActivity(params: {
  userId: string;
  projectId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: string;
}) {
  try {
    await prisma.activityLog.create({
      data: {
        userId: params.userId,
        projectId: params.projectId || null,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId || null,
        details: params.details || "",
      },
    });
  } catch (err) {
    console.error("logActivity error:", err);
  }
}

const EMAIL_ENABLED_NOTIFICATION_TYPES = new Set<NotificationType>([
  "PROJECT_INVITE",
  "IDEA_VALIDATED",
  "HACKATHON_REQUEST",
]);

export async function createNotification(params: {
  userId: string;
  type: NotificationType;
  title: string;
  content: string;
  linkUrl?: string;
  emailMetaLine?: string | null;
  sendEmail?: boolean;
  skipPush?: boolean;
}) {
  try {
    const notification = await prisma.notification.create({
      data: {
        userId: params.userId,
        type: params.type,
        title: params.title,
        content: params.content,
        linkUrl: params.linkUrl || null,
      },
    });
    emitRealtime({
      type: "notification:new",
      userId: params.userId,
      payload: notification,
    });

    if (!params.skipPush) {
      await sendPushToUsers([params.userId], {
        title: params.title,
        body: params.content,
        url: params.linkUrl || "/notifications",
        tag: `notif-${params.type.toLowerCase()}`,
      });
    }

    const shouldSendEmail =
      params.sendEmail !== undefined
        ? params.sendEmail
        : EMAIL_ENABLED_NOTIFICATION_TYPES.has(params.type);
    if (shouldSendEmail && isSmtpConfigured()) {
      try {
        const [recipient, adminEmail] = await Promise.all([
          prisma.user.findUnique({
            where: { id: params.userId },
            select: { email: true, status: true },
          }),
          getPrimaryAdminEmail(),
        ]);
        if (recipient && recipient.status === "ACTIF" && recipient.email) {
          const meta = NOTIFICATION_EMAIL_META[params.type];
          await sendNotificationEmail({
            recipients: [recipient.email],
            badge: meta.badge,
            badgeColor: meta.badgeColor,
            title: params.title,
            metaLine: params.emailMetaLine ?? null,
            content: params.content,
            ctaLabel: meta.ctaLabel,
            replyTo: adminEmail,
            appUrl: resolveAppUrl(params.linkUrl),
          });
        }
      } catch (mailErr) {
        console.error("createNotification email error:", mailErr);
      }
    }

    return notification;
  } catch (err) {
    console.error("createNotification error:", err);
    return null;
  }
}

export async function notifyMentions(params: {
  text: string;
  authorId: string;
  authorName: string;
  title: string;
  linkUrl: string;
  allowedUserIds?: string[];
  groupMemberIds?: string[];
  allowMentionAll?: boolean;
  skipPushUserIds?: string[];
}) {
  const pseudos = extractMentions(params.text);
  if (!pseudos.length) return [];

  const hasMentionAll =
    params.allowMentionAll !== false && pseudos.includes("tous");
  const individualPseudos = pseudos.filter((p) => p !== "tous");

  const directIds = new Set<string>();
  const allIds = new Set<string>();

  if (individualPseudos.length > 0) {
    const mentionedUsers = await prisma.user.findMany({
      where: {
        pseudo: { in: individualPseudos },
        status: "ACTIF",
        id: params.allowedUserIds
          ? { in: params.allowedUserIds.filter((uid) => uid !== params.authorId) }
          : { not: params.authorId },
        ...(params.allowedUserIds ? {} : { role: { not: "EXTERNE" } }),
      },
      select: { id: true },
    });
    for (const u of mentionedUsers) {
      directIds.add(u.id);
      allIds.add(u.id);
    }
  }

  if (hasMentionAll) {
    const targetPool = params.groupMemberIds ?? params.allowedUserIds;
    const groupUsers = await prisma.user.findMany({
      where: {
        status: "ACTIF",
        id: targetPool
          ? { in: targetPool.filter((uid) => uid !== params.authorId) }
          : { not: params.authorId },
        ...(targetPool ? {} : { role: { not: "EXTERNE" } }),
      },
      select: { id: true },
    });
    for (const u of groupUsers) {
      allIds.add(u.id);
    }
  }

  if (allIds.size === 0) return [];

  const skipPushSet = new Set(params.skipPushUserIds || []);
  const notifiedIds = Array.from(allIds);

  await Promise.all(
    notifiedIds.map((userId) => {
      const isDirect = directIds.has(userId);
      return createNotification({
        userId,
        type: "MENTION",
        title: params.title,
        content: isDirect
          ? `${params.authorName} vous a mentionné : "${params.text.slice(0, 120)}"`
          : `${params.authorName} a mentionné @tous : "${params.text.slice(0, 120)}"`,
        linkUrl: params.linkUrl,
        skipPush: skipPushSet.has(userId),
      });
    })
  );

  return notifiedIds;
}

export async function notifyChannelMessage(params: {
  recipientIds: string[];
  title: string;
  content: string;
  linkUrl: string;
  channelLinkPrefix: string;
}) {
  if (!params.recipientIds.length) return;
  const now = new Date();

  await Promise.all(
    params.recipientIds.map(async (userId) => {
      try {
        const existingUnread = await prisma.notification.findFirst({
          where: {
            userId,
            type: "MESSAGE",
            isRead: false,
            linkUrl: { startsWith: params.channelLinkPrefix },
          },
          orderBy: { createdAt: "desc" },
          select: { id: true },
        });

        const notification = existingUnread
          ? await prisma.notification.update({
              where: { id: existingUnread.id },
              data: {
                title: params.title,
                content: params.content,
                linkUrl: params.linkUrl,
                createdAt: now,
              },
            })
          : await prisma.notification.create({
              data: {
                userId,
                type: "MESSAGE",
                title: params.title,
                content: params.content,
                linkUrl: params.linkUrl,
              },
            });

        emitRealtime({
          type: "notification:new",
          userId,
          payload: notification,
        });
      } catch (err) {
        console.error("notifyChannelMessage error:", err);
      }
    })
  );
}

export async function markChannelNotificationsRead(
  userId: string,
  channelLinkPrefix: string
) {
  try {
    await prisma.notification.updateMany({
      where: {
        userId,
        isRead: false,
        type: { in: ["MESSAGE", "MENTION"] },
        linkUrl: { startsWith: channelLinkPrefix },
      },
      data: { isRead: true },
    });
  } catch {
    // ignore non-critical read sync errors
  }
}

export function userSummarySelect() {
  return {
    id: true,
    fullName: true,
    pseudo: true,
    avatarUrl: true,
    avatarColor: true,
    role: true,
    status: true,
    poleId: true,
    isCommunityManager: true,
    isClientManager: true,
    pole: { select: { id: true, slug: true, name: true, color: true, softBg: true } },
    teams: { include: { team: { select: { id: true, slug: true, name: true } } } },
  } as const;
}

export function safeErrorResponse(err: unknown, fallback = "Erreur interne du serveur.") {
  console.error(err);
  if (err && typeof err === "object" && "code" in err) {
    const code = (err as { code: string }).code;
    if (code === "P2002") {
      return { error: "Un élément avec cette valeur existe déjà.", status: 409 };
    }
    if (code === "P2025") {
      return { error: "Élément introuvable.", status: 404 };
    }
  }
  return { error: fallback, status: 500 };
}
