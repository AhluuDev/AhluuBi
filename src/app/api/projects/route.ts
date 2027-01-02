import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { createNotification, logActivity, safeErrorResponse } from "@/lib/services";
import {
  ensureProjectSchema,
  getUnfilledProfiles,
  parseNeededProfiles,
  sanitizeNeededProfiles,
} from "@/lib/projects";
import {
  computeProgress,
  getLeadRoleForCategory,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_ROLE_LABELS,
  slugify,
} from "@/lib/utils";

const createProjectSchema = z.object({
  name: z.string().min(2, "Nom du projet requis.").max(100),
  description: z
    .string()
    .trim()
    .max(
      PROJECT_DESCRIPTION_MAX_LENGTH,
      `La description doit aller à l'essentiel (${PROJECT_DESCRIPTION_MAX_LENGTH} caractères max).`
    )
    .optional(),
  objectives: z.string().max(1000).optional(),
  category: z.enum(["DEVELOPPEMENT", "AUDIOVISUEL", "CLIENT", "INTERNE", "COLLABORATION"]),
  githubUrl: z.string().max(300).nullable().optional(),
  startDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  leadId: z.string().optional(),
  clientId: z.string().nullable().optional(),
  memberIds: z.array(z.string()).optional(),
  neededProfiles: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  synopsis: z.string().optional(),
  driveFolderUrl: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  await ensureProjectSchema();

  const category = req.nextUrl.searchParams.get("category") || undefined;
  const status = req.nextUrl.searchParams.get("status") || undefined;
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  const isAdmin = auth.user.role === "ADMIN";

  const filterClauses = [
    ...(category ? [{ category }] : []),
    ...(status ? [{ status }] : []),
    ...(q ? [{ OR: [{ name: { contains: q } }, { description: { contains: q } }] }] : []),
  ];
  const memberFilter = {
    OR: [{ leadId: auth.user.id }, { members: { some: { userId: auth.user.id } } }],
  };

  const [projects, otherProjectsRaw, recruitingRaw] = await Promise.all([
    prisma.project.findMany({
      where: {
        AND: [...(isAdmin ? [] : [memberFilter]), ...filterClauses],
      },
      include: {
        lead: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
        client: { select: { id: true, name: true, company: true } },
        members: {
          include: {
            user: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
          },
          orderBy: { joinedAt: "asc" },
        },
        tasks: { select: { status: true } },
        videoProduction: { select: { stage: true, publishDate: true } },
      },
      orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    }),
    isAdmin
      ? Promise.resolve([])
      : prisma.project.findMany({
          where: {
            AND: [{ NOT: memberFilter }, ...filterClauses],
          },
          select: {
            id: true,
            name: true,
            description: true,
            category: true,
            status: true,
            startDate: true,
            dueDate: true,
            neededProfiles: true,
            lead: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
            members: {
              select: {
                userId: true,
                projectRole: true,
                profile: true,
                user: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
              },
              orderBy: { joinedAt: "asc" },
            },
          },
          orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
        }),
    isAdmin
      ? Promise.resolve([])
      : prisma.project.findMany({
          where: {
            status: { not: "CLOTURE" },
            neededProfiles: { not: "[]" },
            NOT: memberFilter,
          },
          select: {
            id: true,
            name: true,
            category: true,
            status: true,
            neededProfiles: true,
            members: { select: { profile: true } },
            lead: { select: { fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
          },
          orderBy: { updatedAt: "desc" },
          take: 12,
        }),
  ]);

  const otherProjects = otherProjectsRaw.map((p) => {
    const parsedProfiles = parseNeededProfiles(p.neededProfiles);
    const remainingProfiles = getUnfilledProfiles(parsedProfiles, p.members);
    return {
      ...p,
      neededProfiles: parsedProfiles,
      remainingProfiles,
    };
  });

  const recruitingProjects = recruitingRaw
    .map((p) => {
      const parsedProfiles = parseNeededProfiles(p.neededProfiles);
      const remaining = getUnfilledProfiles(parsedProfiles, p.members);
      return {
        id: p.id,
        name: p.name,
        category: p.category,
        status: p.status,
        lead: p.lead,
        neededProfiles: remaining,
      };
    })
    .filter((p) => p.neededProfiles.length > 0);

  return NextResponse.json({
    projects: projects.map((p) => {
      const parsedProfiles = parseNeededProfiles(p.neededProfiles);
      const remainingProfiles = getUnfilledProfiles(parsedProfiles, p.members);
      return {
        ...p,
        externalLinks: (() => {
          try {
            return JSON.parse(p.externalLinks || "[]");
          } catch {
            return [];
          }
        })(),
        neededProfiles: parsedProfiles,
        remainingProfiles,
        progress: computeProgress(p.tasks),
        taskCounts: {
          total: p.tasks.length,
          done: p.tasks.filter((t) => t.status === "TERMINEE").length,
        },
      };
    }),
    otherProjects,
    recruitingProjects,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    await ensureProjectSchema();
    const body = await req.json();
    const parsed = createProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides." },
        { status: 400 }
      );
    }

    const leadId = parsed.data.leadId || auth.user.id;
    const baseSlug = slugify(parsed.data.name) || "projet";
    const exists = await prisma.project.findUnique({ where: { slug: baseSlug } });
    const slug = exists ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;

    const leadRole = getLeadRoleForCategory(parsed.data.category);

    const uniqueMemberIds = Array.from(
      new Set([leadId, auth.user.id, ...(parsed.data.memberIds || [])])
    );
    const cleanProfiles = sanitizeNeededProfiles(parsed.data.neededProfiles);

    const project = await prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          slug,
          name: parsed.data.name.trim(),
          description: parsed.data.description?.trim() || "",
          objectives: parsed.data.objectives?.trim() || "",
          category: parsed.data.category,
          status: "EN_COURS",
          githubUrl: parsed.data.githubUrl || null,
          neededProfiles: JSON.stringify(cleanProfiles),
          startDate: parsed.data.startDate ? new Date(parsed.data.startDate) : new Date(),
          dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
          leadId,
          createdById: auth.user.id,
          clientId: parsed.data.clientId || null,
          members: {
            create: uniqueMemberIds.map((userId) => ({
              userId,
              projectRole: userId === leadId ? leadRole : "COLLABORATEUR",
            })),
          },
          ...(parsed.data.category === "AUDIOVISUEL"
            ? {
                videoProduction: {
                  create: {
                    synopsis: parsed.data.synopsis || parsed.data.description || "",
                    stage: "IDEE",
                    driveFolderUrl: parsed.data.driveFolderUrl || null,
                    publishDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
                  },
                },
              }
            : {}),
        },
        include: {
          lead: { select: { id: true, fullName: true, pseudo: true } },
        },
      });

      await tx.channel.create({
        data: {
          slug: `projet-${slug}`,
          name: created.name,
          description: `Canal privé du projet ${created.name}.`,
          type: "PROJECT",
          isPrivate: true,
          projectId: created.id,
          members: { create: uniqueMemberIds.map((userId) => ({ userId })) },
        },
      });

      return created;
    });

    await logActivity({
      userId: auth.user.id,
      projectId: project.id,
      action: "CREATE_PROJECT",
      entityType: "PROJECT",
      entityId: project.id,
      details: `Création du projet « ${project.name} » (${project.category})`,
    });

    await Promise.all(
      uniqueMemberIds
        .filter((uid) => uid !== auth.user.id)
        .map((uid) => {
          const memberRole = uid === leadId ? leadRole : "COLLABORATEUR";
          const roleLabel = PROJECT_ROLE_LABELS[memberRole] || memberRole;
          return createNotification({
            userId: uid,
            type: "PROJECT_INVITE",
            title: `Ajout au projet : ${project.name}`,
            emailMetaLine: `Rôle : ${roleLabel}`,
            content: `${auth.user.fullName} vous a ajouté au projet « ${project.name} » avec le rôle ${roleLabel}.`,
            linkUrl: `/projects/${project.id}`,
            sendEmail: true,
          });
        })
    );

    return NextResponse.json(
      { project: { ...project, neededProfiles: cleanProfiles } },
      { status: 201 }
    );
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
