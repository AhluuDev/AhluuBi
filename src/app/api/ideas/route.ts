import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { createNotification, safeErrorResponse } from "@/lib/services";
import {
  ensureIdeaSchema,
  IDEA_DESCRIPTION_MAX_LENGTH,
  parseIdeaAttachment,
} from "@/lib/ideas";
import { ensureProjectSchema } from "@/lib/projects";
import { getLeadRoleForCategory, slugify, truncateProjectDescription } from "@/lib/utils";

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
  projectCategory: z.enum(["COLLABORATION"]).nullable().optional(),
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
      author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
      pole: { select: { id: true, slug: true, name: true, color: true, softBg: true } },
      votes: { select: { userId: true } },
      project: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const commentCounts = ideas.length
    ? await prisma.comment.groupBy({
        by: ["targetId"],
        where: {
          targetType: "IDEA",
          targetId: { in: ideas.map((i) => i.id) },
        },
        _count: { _all: true },
      })
    : [];
  const commentCountMap = new Map(commentCounts.map((c) => [c.targetId, c._count._all]));

  const formatted = ideas.map((i) => ({
    id: i.id,
    title: i.title,
    description: i.description,
    attachment: parseIdeaAttachment(i.attachment),
    projectCategory: i.projectCategory || null,
    status: i.status,
    pole: i.pole,
    author: i.author,
    project: i.project,
    voteCount: i.votes.length,
    hasVoted: i.votes.some((v) => v.userId === auth.user.id),
    commentCount: commentCountMap.get(i.id) || 0,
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
        projectCategory: parsed.data.projectCategory || null,
        poleId: parsed.data.projectCategory === "COLLABORATION" ? null : parsed.data.poleId || null,
        authorId: auth.user.id,
        votes: { create: [{ userId: auth.user.id }] },
      },
      include: {
        author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
        pole: { select: { id: true, slug: true, name: true } },
      },
    });

    return NextResponse.json(
      { idea: { ...formatIdea(idea), voteCount: 1, hasVoted: true, commentCount: 0 } },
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
      editIdea,
      title,
      description,
      poleId,
      projectCategory,
      attachment,
    } = body as {
      ideaId: string;
      toggleVote?: boolean;
      status?: "OUVERTE" | "RETENUE" | "REFUSEE";
      transformToProject?: boolean;
      category?: "DEVELOPPEMENT" | "AUDIOVISUEL" | "CLIENT" | "INTERNE" | "COLLABORATION";
      editIdea?: boolean;
      title?: string;
      description?: string;
      poleId?: string | null;
      projectCategory?: "COLLABORATION" | null;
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
      projectCategory !== undefined ||
      attachment !== undefined
    ) {
      if (idea.authorId !== auth.user.id) {
        return NextResponse.json(
          { error: "Seul le créateur de cette idée peut la modifier." },
          { status: 403 }
        );
      }
      const nextAttachment =
        attachment !== undefined ? attachment : parseIdeaAttachment(idea.attachment);
      const nextProjectCategory =
        projectCategory !== undefined ? projectCategory : idea.projectCategory;
      const parsed = ideaPayloadSchema.safeParse({
        title: title ?? idea.title,
        description: description ?? idea.description,
        poleId: poleId !== undefined ? poleId : idea.poleId,
        projectCategory: nextProjectCategory,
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
          projectCategory: parsed.data.projectCategory || null,
          poleId: parsed.data.projectCategory === "COLLABORATION" ? null : parsed.data.poleId || null,
        },
        include: {
          author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
          pole: { select: { id: true, slug: true, name: true, color: true, softBg: true } },
          project: { select: { id: true, name: true } },
        },
      });
      return NextResponse.json({ idea: formatIdea(updated) });
    }

    if (transformToProject) {
      if (idea.authorId !== auth.user.id && auth.user.role !== "ADMIN") {
        return NextResponse.json(
          { error: "Seul le créateur de cette idée ou l'administrateur peut la transformer en projet." },
          { status: 403 }
        );
      }
      if (idea.status === "TRANSFORMEE") {
        return NextResponse.json(
          { error: "Cette idée a déjà été transformée en projet." },
          { status: 400 }
        );
      }
      if (idea.status === "REFUSEE") {
        return NextResponse.json(
          { error: "Une idée refusée ne peut pas être transformée en projet." },
          { status: 400 }
        );
      }

      await ensureProjectSchema();

      const projCategory =
        category ||
        (idea.projectCategory === "COLLABORATION"
          ? "COLLABORATION"
          : idea.pole?.slug === "audiovisuel"
          ? "AUDIOVISUEL"
          : "DEVELOPPEMENT");
      const projLeadId = idea.authorId;
      const slug = `${slugify(idea.title) || "projet"}-${Date.now().toString(36)}`;
      const leadRole = getLeadRoleForCategory(projCategory);
      const parsedAtt = parseIdeaAttachment(idea.attachment);
      const fullIdeaDescription =
        idea.description ||
        (parsedAtt ? `Description dans le fichier joint : ${parsedAtt.name}` : "");
      const projectDescription = truncateProjectDescription(fullIdeaDescription);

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
              create: [{ userId: projLeadId, projectRole: leadRole }],
            },
            ...(projCategory === "AUDIOVISUEL"
              ? { videoProduction: { create: { synopsis: fullIdeaDescription, stage: "IDEE" } } }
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
              create: [{ userId: projLeadId }],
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

      if (idea.authorId !== auth.user.id) {
        await createNotification({
          userId: idea.authorId,
          type: "IDEA_VALIDATED",
          title: "Idée transformée en projet !",
          content: `Votre idée « ${idea.title} » est devenue un projet actif.`,
          linkUrl: `/projects/${project.id}`,
        });
      }

      return NextResponse.json({ project });
    }

    if (status) {
      if (auth.user.role !== "ADMIN") {
        return NextResponse.json(
          { error: "Seul l'administrateur peut retenir ou refuser une idée." },
          { status: 403 }
        );
      }
      if (!["OUVERTE", "RETENUE", "REFUSEE"].includes(status)) {
        return NextResponse.json({ error: "Statut invalide." }, { status: 400 });
      }
      if (idea.status === "TRANSFORMEE") {
        return NextResponse.json(
          { error: "Cette idée a déjà été transformée en projet." },
          { status: 400 }
        );
      }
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
    if (idea.authorId !== auth.user.id) {
      return NextResponse.json(
        { error: "Seul le créateur de cette idée peut la supprimer." },
        { status: 403 }
      );
    }

    await prisma.$transaction([
      prisma.comment.deleteMany({ where: { targetType: "IDEA", targetId: id } }),
      prisma.idea.delete({ where: { id } }),
    ]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
