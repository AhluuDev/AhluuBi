import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireCoordinatorOrAdmin, requireUser } from "@/lib/auth";
import { createNotification, safeErrorResponse } from "@/lib/services";
import { slugify } from "@/lib/utils";

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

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

const createIdeaSchema = z.object({
  title: z.string().min(3, "Titre requis.").max(140),
  description: z.string().min(5, "Décrivez brièvement votre idée.").max(2000),
  poleId: z.string().nullable().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = createIdeaSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const idea = await prisma.idea.create({
      data: {
        title: parsed.data.title.trim(),
        description: parsed.data.description.trim(),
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
      { idea: { ...idea, voteCount: 1, hasVoted: true } },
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
    const body = await req.json();
    const { ideaId, toggleVote, status, transformToProject, category, leadId, editIdea, title, description, poleId } = body as {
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

    if (editIdea || title !== undefined || description !== undefined || poleId !== undefined) {
      if (idea.authorId !== auth.user.id && auth.user.role !== "ADMIN") {
        return NextResponse.json(
          { error: "Seul l'auteur de cette idée ou l'administrateur peut la modifier." },
          { status: 403 }
        );
      }
      const parsed = createIdeaSchema.safeParse({
        title: title ?? idea.title,
        description: description ?? idea.description,
        poleId: poleId !== undefined ? poleId : idea.poleId,
      });
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
      }
      const updated = await prisma.idea.update({
        where: { id: ideaId },
        data: {
          title: parsed.data.title.trim(),
          description: parsed.data.description.trim(),
          poleId: parsed.data.poleId || null,
        },
        include: {
          author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
          pole: { select: { id: true, slug: true, name: true, color: true, softBg: true } },
          project: { select: { id: true, name: true } },
        },
      });
      return NextResponse.json({ idea: updated });
    }

    const priv = await requireCoordinatorOrAdmin();
    if ("error" in priv) return priv.error;

    if (transformToProject) {
      const projCategory =
        category || (idea.pole?.slug === "audiovisuel" ? "AUDIOVISUEL" : "DEVELOPPEMENT");
      const projLeadId = leadId || idea.authorId;
      const slug = `${slugify(idea.title) || "projet"}-${Date.now().toString(36)}`;
      const leadRole =
        projCategory === "DEVELOPPEMENT"
          ? "SCRUM_MASTER"
          : projCategory === "AUDIOVISUEL"
          ? "CHEF_VIDEO"
          : "RESPONSABLE";

      const project = await prisma.$transaction(async (tx) => {
        const created = await tx.project.create({
          data: {
            slug,
            name: idea.title,
            description: idea.description,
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
              ? { videoProduction: { create: { synopsis: idea.description, stage: "IDEE" } } }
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
        await tx.idea.update({ where: { id: idea.id }, data: { status: "TRANSFORMEE" } });
        return created;
      });

      await createNotification({
        userId: idea.authorId,
        type: "IDEA_VALIDATED",
        title: "Idée transformée en projet !",
        content: `Votre idée « ${idea.title} » est devenue un projet actif.`,
        linkUrl: `/projects/${project.id}`,
      });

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
