import { prisma } from "./prisma";
import { emitRealtime } from "./events";
import { extractMentions } from "./utils";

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

export async function createNotification(params: {
  userId: string;
  type:
    | "TASK_ASSIGNED"
    | "MENTION"
    | "COMMENT"
    | "IDEA_VALIDATED"
    | "PROJECT_INVITE"
    | "ANNOUNCEMENT"
    | "HACKATHON_REQUEST"
    | "SYSTEM";
  title: string;
  content: string;
  linkUrl?: string;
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
}) {
  const pseudos = extractMentions(params.text);
  if (!pseudos.length) return;

  const mentionedUsers = await prisma.user.findMany({
    where: {
      pseudo: { in: pseudos },
      status: "ACTIF",
      id: { not: params.authorId },
      ...(params.allowedUserIds ? { id: { in: params.allowedUserIds } } : {}),
    },
    select: { id: true },
  });

  await Promise.all(
    mentionedUsers.map((u) =>
      createNotification({
        userId: u.id,
        type: "MENTION",
        title: params.title,
        content: `${params.authorName} vous a mentionné : "${params.text.slice(0, 120)}"`,
        linkUrl: params.linkUrl,
      })
    )
  );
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
