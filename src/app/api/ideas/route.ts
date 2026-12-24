import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireCoordinatorOrAdmin, requireUser } from "@/lib/auth";
import { createNotification, safeErrorResponse } from "@/lib/services";
import {
  ensureIdeaSchema,
  IDEA_DESCRIPTION_MAX_LENGTH,
  parseIdeaAttachment,
} from "@/lib/ideas";
import { slugify } from "@/lib/utils";

const ideaAttachmentSchema = z.object({
  name: z.string().trim().min(1).max(180),
  url: z
    .string()
    .trim()
    .refine(
      (u) => u.startsWith("/api/uploads/") && !u.includes(".."),
      "URL de fichier invalide."
    ),
  mimeType: z
    .enum(["text/plain", "text/markdown"])
    .optional()
    .default("text/plain"),
  size: z.number().int().nonnegative().optional(),
});

const ideaPayloadSchema = z.object({
  title: z.string().trim().min(3, "Titre requis (3 caractères min).").max(140),
  description: z
    .string()
    .max(
      IDEA_DESCRIPTION_MAX_LENGTH,
      `La description ne peut pas dépasser ${IDEA_DESCRIPTION_MAX_LENGTH.toLocaleString("fr-FR")} caractères.`
    )
    .optional()
    .default(""),
  poleId: z.string().nullable().optional(),
  attachment: ideaAttachmentSchema.nullable().optional(),
});

function formatIdea<T extends { attachment?: string | null }>(idea: T) {
  return {
    ...idea,
    attachment: parseIdeaAttachment(idea.attachment),
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  await ensureIdeaSchema();

  const sort = req.nextUrl.searchParams.get("sort") || "popular";
  const poleId = req.nextUrl.searchParams.get("poleId") || undefined;
  const status = req.nextUrl.searchParams.get("status") || undefined;

  const ideas = await prisma.idea.findMany({
    where: {
      ...(poleId ? { poleId } : {}),
      ...(status ? { status } : {}),
    },
    include: {
      author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
      pole: { select: { id: true, slug: true, name: true, color: true, softBg: true } },
      votes: { select: { userId: true } },
      project: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const formatted = ideas.map((i) => ({
    id: i.id,
    title: i.title,
    description: i.description,
    attachment: parseIdeaAttachment(i.attachment),
    status: i.status,
    pole: i.pole,
    author: i.author,
    project: i.project,
    voteCount: i.votes.length,
    hasVoted: i.votes.some((v) => v.userId === auth.user.id),
    createdAt: i.createdAt,
  }));

  if (sort === "popular") {
    formatted.sort((a, b) => b.voteCount - a.voteCount);
  }

  return NextResponse.json({ ideas: formatted });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    await ensureIdeaSchema();
    const body = await req.json();
    const parsed = ideaPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const cleanDescription = parsed.data.description.trim();
    const attachmentObj = parsed.data.attachment ?? null;
    if (cleanDescription.length < 5 && !attachmentObj) {
      return NextResponse.json(
        { error: "Décrivez votre idée (5 caractères min) ou joignez un fichier .txt." },
        { status: 400 }
      );
    }

    const idea = await prisma.idea.create({
      data: {
        title: parsed.data.title,
        description: cleanDescription,
        attachment: attachmentObj ? JSON.stringify(attachmentObj) : null,
        poleId: parsed.data.poleId || null,
        authorId: auth.user.id,
        votes: { create: [{ userId: auth.user.id }] },
      },
      include: {
        author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
        pole: { select: { id: true, slug: true, name: true } },
      },
    });

    return NextResponse.json(
      { idea: { ...formatIdea(idea), voteCount: 1, hasVoted: true } },
      { status: 201 }
    );
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

// PATCH: toggle vote OR admin/coordinator updates status / transforms idea to project
export async function PATCH(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    await ensureIdeaSchema();
    const body = await req.json();
    const {
      ideaId,
      toggleVote,
      status,
      transformToProject,
      category,
      leadId,
      editIdea,
      title,
      description,
      poleId,
      attachment,
    } = body as {
      ideaId: string;
      toggleVote?: boolean;
      status?: "OUVERTE" | "RETENUE" | "REFUSEE";
      transformToProject?: boolean;
      category?: "DEVELOPPEMENT" | "AUDIOVISUEL" | "CLIENT" | "INTERNE";
      leadId?: string;
      editIdea?: boolean;
      title?: string;
      description?: string;
      poleId?: string | null;
      attachment?: { name: string; url: string; mimeType?: string; size?: number } | null;
    };

    if (!ideaId) return NextResponse.json({ error: "ideaId requis." }, { status: 400 });
    const idea = await prisma.idea.findUnique({ where: { id: ideaId }, include: { pole: true } });
    if (!idea) return NextResponse.json({ error: "Idée introuvable." }, { status: 404 });

    if (toggleVote) {
      const existing = await prisma.ideaVote.findUnique({
        where: { ideaId_userId: { ideaId, userId: auth.user.id } },
      });
      if (existing) {
        await prisma.ideaVote.delete({
          where: { ideaId_userId: { ideaId, userId: auth.user.id } },
        });
      } else {
        await prisma.ideaVote.create({ data: { ideaId, userId: auth.user.id } });
      }
      const voteCount = await prisma.ideaVote.count({ where: { ideaId } });
      return NextResponse.json({ hasVoted: !existing, voteCount });
    }

    if (
      editIdea ||
      title !== undefined ||
      description !== undefined ||
      poleId !== undefined ||
      attachment !== undefined
    ) {
      if (idea.authorId !== auth.user.id && auth.user.role !== "ADMIN") {
        return NextResponse.json(
          { error: "Seul l'auteur de cette idée ou l'administrateur peut la modifier." },
          { status: 403 }
        );
      }
      const nextAttachment =
        attachment !== undefined ? attachment : parseIdeaAttachment(idea.attachment);
      const parsed = ideaPayloadSchema.safeParse({
        title: title ?? idea.title,
        description: description ?? idea.description,
        poleId: poleId !== undefined ? poleId : idea.poleId,
        attachment: nextAttachment,
      });
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
      }
      const cleanDescription = parsed.data.description.trim();
      const attachmentObj = parsed.data.attachment ?? null;
      if (cleanDescription.length < 5 && !attachmentObj) {
        return NextResponse.json(
          { error: "Décrivez votre idée (5 caractères min) ou joignez un fichier .txt." },
          { status: 400 }
        );
      }
      const updated = await prisma.idea.update({
        where: { id: ideaId },
        data: {
          title: parsed.data.title,
          description: cleanDescription,
          attachment: attachmentObj ? JSON.stringify(attachmentObj) : null,
          poleId: parsed.data.poleId || null,
        },
        include: {
          author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
          pole: { select: { id: true, slug: true, name: true, color: true, softBg: true } },
          project: { select: { id: true, name: true } },
        },
      });
      return NextResponse.json({ idea: formatIdea(updated) });
    }

    const priv = await requireCoordinatorOrAdmin();
    if ("error" in priv) return priv.error;

    if (transformToProject) {
      if (idea.status === "TRANSFORMEE") {
        return NextResponse.json(
          { error: "Cette idée a déjà été transformée en projet." },
          { status: 400 }
        );
      }

      const validCategories = ["DEVELOPPEMENT", "AUDIOVISUEL", "CLIENT", "INTERNE"] as const;
      const projCategory =
        category && validCategories.includes(category)
          ? category
          : idea.pole?.slug === "audiovisuel"
          ? "AUDIOVISUEL"
          : "DEVELOPPEMENT";
      const projLeadId = leadId?.trim() || idea.authorId;
      const leadUser = await prisma.user.findUnique({
        where: { id: projLeadId },
        select: { id: true, fullName: true, status: true },
      });
      if (!leadUser || leadUser.status !== "ACTIF") {
        return NextResponse.json(
          { error: "Le responsable sélectionné est introuvable ou inactif." },
          { status: 400 }
        );
      }

      const slug = `${slugify(idea.title) || "projet"}-${Date.now().toString(36)}`;
      const leadRole =
        projCategory === "DEVELOPPEMENT"
          ? "SCRUM_MASTER"
          : projCategory === "AUDIOVISUEL"
          ? "CHEF_VIDEO"
          : "RESPONSABLE";
      const leadRoleLabel =
        leadRole === "SCRUM_MASTER"
          ? "Scrum Master"
          : leadRole === "CHEF_VIDEO"
          ? "Chef de vidéo"
          : "Responsable";
      const parsedAtt = parseIdeaAttachment(idea.attachment);
      const projectDescription =
        idea.description ||
        (parsedAtt ? `Description dans le fichier joint : ${parsedAtt.name}` : "");

      const project = await prisma.$transaction(async (tx) => {
        const created = await tx.project.create({
          data: {
            slug,
            name: idea.title,
            description: projectDescription,
            category: projCategory,
            status: "EN_PREPARATION",
            leadId: projLeadId,
            createdById: auth.user.id,
            originIdeaId: idea.id,
            startDate: new Date(),
            members: {
              create: Array.from(new Set([projLeadId, idea.authorId, auth.user.id])).map((uid) => ({
                userId: uid,
                projectRole: uid === projLeadId ? leadRole : "COLLABORATEUR",
              })),
            },
            ...(projCategory === "AUDIOVISUEL"
              ? { videoProduction: { create: { synopsis: projectDescription, stage: "IDEE" } } }
              : {}),
          },
        });
        await tx.channel.create({
          data: {
            slug: `projet-${slug}`,
            name: created.name,
            type: "PROJECT",
            isPrivate: true,
            projectId: created.id,
            members: {
              create: Array.from(new Set([projLeadId, idea.authorId, auth.user.id])).map((userId) => ({
                userId,
              })),
            },
          },
        });
        if (parsedAtt) {
          await tx.resource.create({
            data: {
              title: parsedAtt.name,
              description: `Document joint depuis la boîte à idées (« ${idea.title} »).`,
              type: "FILE",
              category: "Brief",
              fileUrl: parsedAtt.url,
              fileName: parsedAtt.name,
              fileSize: parsedAtt.size ?? null,
              mimeType: parsedAtt.mimeType,
              projectId: created.id,
              authorId: auth.user.id,
              isPublicToGroup: false,
            },
          });
        }
        await tx.idea.update({ where: { id: idea.id }, data: { status: "TRANSFORMEE" } });
        return created;
      });

      await createNotification({
        userId: idea.authorId,
        type: "IDEA_VALIDATED",
        title: "Idée transformée en projet !",
        content:
          projLeadId === idea.authorId
            ? `Votre idée « ${idea.title} » est devenue un projet actif. Vous en êtes ${leadRoleLabel}.`
            : `Votre idée « ${idea.title} » est devenue un projet actif (${leadRoleLabel} : ${leadUser.fullName}).`,
        linkUrl: `/projects/${project.id}`,
      });

      if (projLeadId !== idea.authorId && projLeadId !== auth.user.id) {
        await createNotification({
          userId: projLeadId,
          type: "PROJECT_INVITE",
          title: `Vous êtes ${leadRoleLabel}`,
          content: `${auth.user.fullName} vous a désigné ${leadRoleLabel} du projet « ${project.name} » issu de la boîte à idées.`,
          linkUrl: `/projects/${project.id}`,
        });
      }

      return NextResponse.json({ project });
    }

    if (status) {
      const updated = await prisma.idea.update({
        where: { id: ideaId },
        data: { status },
      });
      if (status === "RETENUE" && idea.authorId !== auth.user.id) {
        await createNotification({
          userId: idea.authorId,
          type: "IDEA_VALIDATED",
          title: "Votre idée a été retenue",
          content: `L'idée « ${idea.title} » a été validée par ${auth.user.fullName}.`,
          linkUrl: "/ideas",
        });
      }
      return NextResponse.json({ idea: updated });
    }

    return NextResponse.json({ error: "Action invalide." }, { status: 400 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id requis." }, { status: 400 });

  try {
    await ensureIdeaSchema();
    const idea = await prisma.idea.findUnique({ where: { id } });
    if (!idea) {
      return NextResponse.json({ error: "Idée introuvable." }, { status: 404 });
    }
    if (idea.authorId !== auth.user.id && auth.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Seul l'auteur de cette idée ou l'administrateur peut la supprimer." },
        { status: 403 }
      );
    }

    await prisma.idea.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
