import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getProjectAccess, requireUser } from "@/lib/auth";
import { logActivity, safeErrorResponse } from "@/lib/services";

export async function GET(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  const type = req.nextUrl.searchParams.get("type") || undefined;
  const category = req.nextUrl.searchParams.get("category") || undefined;
  const teamId = req.nextUrl.searchParams.get("teamId") || undefined;
  const projectId = req.nextUrl.searchParams.get("projectId") || undefined;
  const favoritesOnly = req.nextUrl.searchParams.get("favorites") === "true";
  const isAdmin = auth.user.role === "ADMIN";

  if (auth.user.role === "EXTERNE") {
    if (!projectId || projectId !== auth.user.guestProjectId) {
      return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    }
    const access = await getProjectAccess(auth.user, projectId);
    if (!access.canView) {
      return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    }
  }

  const resources = await prisma.resource.findMany({
    where: {
      ...(type ? { type } : {}),
      ...(category ? { category } : {}),
      ...(teamId ? { teamId } : {}),
      ...(projectId ? { projectId } : {}),
      ...(favoritesOnly ? { favorites: { some: { userId: auth.user.id } } } : {}),
      ...(isAdmin
        ? {}
        : {
            OR: [
              { isPublicToGroup: true, projectId: null },
              { authorId: auth.user.id },
              { project: { members: { some: { userId: auth.user.id } } } },
              { isPublicToGroup: true },
            ],
          }),
      ...(q
        ? {
            OR: [
              { title: { contains: q } },
              { description: { contains: q } },
              { tags: { contains: q } },
              { category: { contains: q } },
              { noteContent: { contains: q } },
            ],
          }
        : {}),
    },
    include: {
      author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
      team: { select: { id: true, name: true, slug: true } },
      project: { select: { id: true, name: true, category: true } },
      favorites: { where: { userId: auth.user.id }, select: { userId: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const formatted = resources.map((r) => ({
    ...r,
    tags: (() => {
      try {
        return JSON.parse(r.tags || "[]");
      } catch {
        return [];
      }
    })(),
    isFavorite: r.favorites.length > 0,
  }));

  return NextResponse.json({ resources: formatted });
}

const createResourceSchema = z.object({
  title: z.string().min(2, "Titre requis.").max(140),
  description: z.string().max(1000).optional(),
  type: z.enum(["FILE", "DRIVE_LINK", "URL", "TUTORIAL", "TEMPLATE", "NOTE"]).default("URL"),
  category: z.string().min(1).max(60).default("Général"),
  tags: z.array(z.string()).default([]),
  fileUrl: z.string().nullable().optional(),
  fileName: z.string().nullable().optional(),
  fileSize: z.number().nullable().optional(),
  mimeType: z.string().nullable().optional(),
  externalUrl: z.string().nullable().optional(),
  noteContent: z.string().nullable().optional(),
  teamId: z.string().nullable().optional(),
  projectId: z.string().nullable().optional(),
  hackathonTeamId: z.string().nullable().optional(),
  isPublicToGroup: z.boolean().default(true),
});

export async function POST(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = createResourceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    if (
      auth.user.role === "EXTERNE" &&
      (!parsed.data.projectId || parsed.data.projectId !== auth.user.guestProjectId)
    ) {
      return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    }

    if (parsed.data.projectId) {
      const access = await getProjectAccess(auth.user, parsed.data.projectId);
      if (!access.canEdit) {
        return NextResponse.json({ error: "Permission insuffisante sur ce projet." }, { status: 403 });
      }
    }

    const forcePrivate = auth.user.role === "EXTERNE";

    const resource = await prisma.resource.create({
      data: {
        title: parsed.data.title.trim(),
        description: parsed.data.description?.trim() || "",
        type: parsed.data.type,
        category: parsed.data.category.trim(),
        tags: JSON.stringify(parsed.data.tags.map((t) => t.trim()).filter(Boolean)),
        fileUrl: parsed.data.fileUrl || null,
        fileName: parsed.data.fileName || null,
        fileSize: parsed.data.fileSize || null,
        mimeType: parsed.data.mimeType || null,
        externalUrl: parsed.data.externalUrl || null,
        noteContent: parsed.data.noteContent || null,
        teamId: forcePrivate ? null : parsed.data.teamId || null,
        projectId: parsed.data.projectId || null,
        hackathonTeamId: forcePrivate ? null : parsed.data.hackathonTeamId || null,
        isPublicToGroup: forcePrivate ? false : parsed.data.isPublicToGroup,
        authorId: auth.user.id,
      },
      include: {
        author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
        team: { select: { id: true, name: true } },
        project: { select: { id: true, name: true, category: true } },
      },
    });

    if (parsed.data.projectId) {
      await logActivity({
        userId: auth.user.id,
        projectId: parsed.data.projectId,
        action: "ADD_RESOURCE",
        entityType: "RESOURCE",
        entityId: resource.id,
        details: `Ressource ajoutée : « ${resource.title} »`,
      });
    }

    return NextResponse.json(
      { resource: { ...resource, tags: parsed.data.tags, isFavorite: false } },
      { status: 201 }
    );
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

// PATCH: toggle favorite
export async function PATCH(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const { resourceId, toggleFavorite } = await req.json();
  if (!resourceId) return NextResponse.json({ error: "resourceId requis." }, { status: 400 });

  if (toggleFavorite) {
    const existing = await prisma.resourceFavorite.findUnique({
      where: { userId_resourceId: { userId: auth.user.id, resourceId } },
    });
    if (existing) {
      await prisma.resourceFavorite.delete({
        where: { userId_resourceId: { userId: auth.user.id, resourceId } },
      });
      return NextResponse.json({ isFavorite: false });
    }
    await prisma.resourceFavorite.create({
      data: { userId: auth.user.id, resourceId },
    });
    return NextResponse.json({ isFavorite: true });
  }
  return NextResponse.json({ error: "Action invalide." }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id requis." }, { status: 400 });

  const res = await prisma.resource.findUnique({ where: { id } });
  if (!res) return NextResponse.json({ error: "Ressource introuvable." }, { status: 404 });
  if (res.authorId !== auth.user.id && auth.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Permission insuffisante." }, { status: 403 });
  }
  await prisma.resource.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
