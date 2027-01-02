import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { computeProjectAccess, getProjectAccess, requireUser } from "@/lib/auth";
import {
  ensureTaskAssigneeSchema,
  normalizeTaskAssignees,
  TASK_ASSIGNEE_USER_SELECT,
} from "@/lib/tasks";
import { createNotification, logActivity, safeErrorResponse } from "@/lib/services";
import {
  ensureProjectSchema,
  getUnfilledProfiles,
  parseNeededProfiles,
  PROFILE_TASK_DESC_PREFIX,
  resolveProjectProfile,
  sanitizeNeededProfiles,
  syncMemberProfileTask,
} from "@/lib/projects";
import {
  computeProgress,
  getLeadRoleForCategory,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_ROLE_LABELS,
} from "@/lib/utils";

const updateProjectSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  description: z
    .string()
    .trim()
    .max(
      PROJECT_DESCRIPTION_MAX_LENGTH,
      `La description doit aller à l'essentiel (${PROJECT_DESCRIPTION_MAX_LENGTH} caractères max).`
    )
    .optional(),
  objectives: z.string().max(2000).optional(),
  status: z
    .enum(["EN_PREPARATION", "EN_COURS", "EN_REVISION", "DEPLOIEMENT", "TERMINE", "CLOTURE"])
    .optional(),
  githubUrl: z.string().max(300).nullable().optional(),
  externalLinks: z.array(z.object({ label: z.string(), url: z.string() })).optional(),
  neededProfiles: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  startDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  leadId: z.string().optional(),
  addMember: z
    .object({
      userId: z.string(),
      projectRole: z
        .enum(["SCRUM_MASTER", "CHEF_VIDEO", "RESPONSABLE", "COLLABORATEUR", "OBSERVATEUR"])
        .default("COLLABORATEUR"),
      profile: z.string().trim().max(60).nullable().optional(),
    })
    .optional(),
  updateMemberProfile: z
    .object({
      userId: z.string().min(1),
      profile: z.string().trim().max(60).nullable(),
    })
    .optional(),
  removeMemberId: z.string().optional(),
  addPhase: z
    .object({
      name: z.string().min(2),
      type: z.enum(["REALISATION", "DEPLOIEMENT"]).default("REALISATION"),
      dueDate: z.string().nullable().optional(),
    })
    .optional(),
  updatePhase: z
    .object({
      id: z.string(),
      status: z.enum(["A_FAIRE", "EN_COURS", "TERMINEE"]),
    })
    .optional(),
  videoProduction: z
    .object({
      synopsis: z.string().optional(),
      stage: z
        .enum(["IDEE", "PREPARATION", "TOURNAGE", "MONTAGE", "RELECTURE", "VALIDEE", "PUBLIEE"])
        .optional(),
      driveFolderUrl: z.string().nullable().optional(),
      publishDate: z.string().nullable().optional(),
    })
    .optional(),
  addVideoReview: z
    .object({
      status: z.enum(["VALIDE", "A_CORRIGER", "COMMENTAIRE"]),
      comment: z.string().min(1),
    })
    .optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  await Promise.all([ensureProjectSchema(), ensureTaskAssigneeSchema()]);

  const { id } = await context.params;
  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      lead: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
      client: { select: { id: true, name: true, company: true, status: true } },
      members: {
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              pseudo: true,
              avatarColor: true,
              avatarUrl: true,
              pole: { select: { name: true, slug: true } },
            },
          },
        },
        orderBy: { joinedAt: "asc" },
      },
      phases: { orderBy: { order: "asc" } },
      tasks: {
        include: {
          assignee: { select: TASK_ASSIGNEE_USER_SELECT },
          assignees: {
            include: { user: { select: TASK_ASSIGNEE_USER_SELECT } },
            orderBy: { assignedAt: "asc" },
          },
        },
        orderBy: [{ order: "asc" }, { createdAt: "desc" }],
      },
      resources: {
        include: {
          author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
          favorites: { where: { userId: auth.user.id }, select: { userId: true } },
        },
        orderBy: { createdAt: "desc" },
      },
      channel: { select: { id: true, name: true, slug: true } },
      videoProduction: {
        include: {
          reviews: {
            include: {
              author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
            },
            orderBy: { createdAt: "desc" },
          },
        },
      },
      activityLogs: {
        include: {
          user: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 40,
      },
    },
  });

  if (!project) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });

  const parsedNeeded = parseNeededProfiles(project.neededProfiles);
  const remainingProfiles = getUnfilledProfiles(parsedNeeded, project.members);

  const access = computeProjectAccess(auth.user, project);
  if (!access.canView) {
    if (auth.user.role === "EXTERNE") {
      if (project.id === auth.user.guestProjectId && access.isClosed) {
        return NextResponse.json(
          {
            error: "Ce projet est clôturé. Votre accès collaborateur externe est désormais fermé.",
            closedForGuest: true,
            projectName: project.name,
          },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: "Vous n'avez pas accès à ce projet." },
        { status: 403 }
      );
    }

    // Read-only overview for internal members not participating in this project
    return NextResponse.json({
      project: {
        id: project.id,
        slug: project.slug,
        name: project.name,
        description: project.description,
        objectives: project.objectives,
        category: project.category,
        status: project.status,
        startDate: project.startDate,
        dueDate: project.dueDate,
        leadId: project.leadId,
        lead: project.lead,
        members: project.members,
        neededProfiles: parsedNeeded,
        remainingProfiles,
        githubUrl: null,
        externalLinks: [],
        client: null,
        phases: [],
        tasks: [],
        resources: [],
        channel: null,
        videoProduction: null,
        activityLogs: [],
        progress: 0,
      },
      permissions: {
        canView: false,
        canEdit: false,
        canManage: false,
        canAssign: false,
        canDelete: false,
        memberRole: null,
        isClosed: access.isClosed,
        isPublicOverview: true,
      },
    });
  }

  return NextResponse.json({
    project: {
      ...project,
      externalLinks: (() => {
        try {
          return JSON.parse(project.externalLinks || "[]");
        } catch {
          return [];
        }
      })(),
      neededProfiles: parsedNeeded,
      remainingProfiles,
      tasks: project.tasks.map(normalizeTaskAssignees),
      resources: project.resources.map((r) => ({
        ...r,
        tags: (() => {
          try {
            return JSON.parse(r.tags || "[]");
          } catch {
            return [];
          }
        })(),
        isFavorite: r.favorites.length > 0,
      })),
      progress: computeProgress(project.tasks),
    },
    permissions: {
      canView: access.canView,
      canEdit: access.canEdit,
      canManage: access.canManage,
      canAssign: access.canAssign,
      canDelete: access.canDelete,
      memberRole: access.memberRole,
      isClosed: access.isClosed,
    },
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  await Promise.all([ensureProjectSchema(), ensureTaskAssigneeSchema()]);

  const { id } = await context.params;
  const access = await getProjectAccess(auth.user, id);
  if (!access.project) {
    return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  }
  if (!access.canView) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = updateProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides." },
        { status: 400 }
      );
    }

    // Video review allowed for any project collaborator (not just lead)
    if (parsed.data.addVideoReview && access.canEdit) {
      const prod = await prisma.videoProduction.findUnique({ where: { projectId: id } });
      if (prod) {
        const review = await prisma.videoReview.create({
          data: {
            productionId: prod.id,
            authorId: auth.user.id,
            status: parsed.data.addVideoReview.status,
            comment: parsed.data.addVideoReview.comment.trim(),
          },
          include: { author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } } },
        });
        await logActivity({
          userId: auth.user.id,
          projectId: id,
          action: "VIDEO_REVIEW",
          entityType: "VIDEO",
          entityId: review.id,
          details: `Retour de relecture (${review.status}) : ${review.comment.slice(0, 80)}`,
        });
        return NextResponse.json({ review });
      }
    }

    // Everything else requires lead or admin (reopening a closed project requires admin)
    if (access.isClosed && auth.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Ce projet est clôturé et en lecture seule." },
        { status: 403 }
      );
    }

    const isMetaUpdate =
      parsed.data.name !== undefined ||
      parsed.data.description !== undefined ||
      parsed.data.objectives !== undefined ||
      parsed.data.status !== undefined ||
      parsed.data.githubUrl !== undefined ||
      parsed.data.externalLinks !== undefined ||
      parsed.data.neededProfiles !== undefined ||
      parsed.data.startDate !== undefined ||
      parsed.data.dueDate !== undefined ||
      parsed.data.leadId !== undefined ||
      parsed.data.addMember !== undefined ||
      parsed.data.updateMemberProfile !== undefined ||
      parsed.data.removeMemberId !== undefined ||
      parsed.data.addPhase !== undefined;

    if (isMetaUpdate && !access.canManage) {
      return NextResponse.json(
        { error: "Seul le responsable du projet ou l'administrateur peut modifier ces paramètres." },
        { status: 403 }
      );
    }

    if (parsed.data.addMember) {
      const { userId, projectRole, profile } = parsed.data.addMember;
      const needed = parseNeededProfiles(access.project.neededProfiles);
      const hasProfileField = profile !== undefined;
      const cleanProfile = resolveProjectProfile(profile, needed);
      await prisma.projectMember.upsert({
        where: { projectId_userId: { projectId: id, userId } },
        create: { projectId: id, userId, projectRole, profile: cleanProfile },
        update: {
          projectRole,
          ...(hasProfileField ? { profile: cleanProfile } : {}),
        },
      });
      const ch = await prisma.channel.findUnique({ where: { projectId: id } });
      if (ch) {
        await prisma.channelMember.upsert({
          where: { channelId_userId: { channelId: ch.id, userId } },
          create: { channelId: ch.id, userId },
          update: {},
        });
      }
      if (cleanProfile) {
        await syncMemberProfileTask({
          project: {
            id,
            name: access.project.name,
            dueDate: access.project.dueDate,
          },
          userId,
          actorId: auth.user.id,
          profile: cleanProfile,
        });
      }
      const roleLabel = PROJECT_ROLE_LABELS[projectRole] || projectRole;
      await createNotification({
        userId,
        type: "PROJECT_INVITE",
        title: `Ajout au projet : ${access.project.name}`,
        emailMetaLine: cleanProfile
          ? `Rôle : ${roleLabel} · Poste : ${cleanProfile}`
          : `Rôle : ${roleLabel}`,
        content: cleanProfile
          ? `${auth.user.fullName} vous a ajouté au projet « ${access.project.name} » avec le rôle ${roleLabel} (poste : ${cleanProfile}).`
          : `${auth.user.fullName} vous a ajouté au projet « ${access.project.name} » avec le rôle ${roleLabel}.`,
        linkUrl: `/projects/${id}`,
        sendEmail: userId !== auth.user.id,
      });
      await logActivity({
        userId: auth.user.id,
        projectId: id,
        action: "ADD_MEMBER",
        entityType: "PROJECT",
        details: `Ajout d'un participant (${projectRole}${cleanProfile ? ` — ${cleanProfile}` : ""})`,
      });
      return NextResponse.json({ ok: true, profile: cleanProfile });
    }

    if (parsed.data.updateMemberProfile) {
      const { userId, profile } = parsed.data.updateMemberProfile;
      const existingMember = await prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId: id, userId } },
        select: { userId: true, projectRole: true },
      });
      if (!existingMember) {
        return NextResponse.json({ error: "Ce membre n'appartient pas au projet." }, { status: 404 });
      }
      const needed = parseNeededProfiles(access.project.neededProfiles);
      const cleanProfile = resolveProjectProfile(profile, needed);
      await prisma.projectMember.update({
        where: { projectId_userId: { projectId: id, userId } },
        data: { profile: cleanProfile },
      });
      await syncMemberProfileTask({
        project: {
          id,
          name: access.project.name,
          dueDate: access.project.dueDate,
        },
        userId,
        actorId: auth.user.id,
        profile: cleanProfile,
      });
      if (cleanProfile && userId !== auth.user.id) {
        const roleLabel = PROJECT_ROLE_LABELS[existingMember.projectRole] || existingMember.projectRole;
        await createNotification({
          userId,
          type: "PROJECT_INVITE",
          title: `Poste assigné : ${access.project.name}`,
          emailMetaLine: `Rôle : ${roleLabel} · Poste : ${cleanProfile}`,
          content: `${auth.user.fullName} vous a assigné le poste « ${cleanProfile} » (rôle : ${roleLabel}) sur le projet « ${access.project.name} ».`,
          linkUrl: `/projects/${id}`,
          sendEmail: true,
        });
      }
      await logActivity({
        userId: auth.user.id,
        projectId: id,
        action: "UPDATE_MEMBER_PROFILE",
        entityType: "PROJECT",
        details: `Profil assigné à un participant : ${cleanProfile || "aucun"}`,
      });
      return NextResponse.json({ ok: true, profile: cleanProfile });
    }

    if (parsed.data.removeMemberId) {
      if (parsed.data.removeMemberId === access.project.leadId) {
        return NextResponse.json(
          { error: "Transférez d'abord la responsabilité du projet avant de retirer le responsable." },
          { status: 400 }
        );
      }
      await prisma.projectMember.deleteMany({
        where: { projectId: id, userId: parsed.data.removeMemberId },
      });
      await prisma.task.deleteMany({
        where: {
          projectId: id,
          assigneeId: parsed.data.removeMemberId,
          status: "A_FAIRE",
          description: { startsWith: PROFILE_TASK_DESC_PREFIX },
        },
      });
      const ch = await prisma.channel.findUnique({ where: { projectId: id } });
      if (ch) {
        await prisma.channelMember.deleteMany({
          where: { channelId: ch.id, userId: parsed.data.removeMemberId },
        });
      }
      return NextResponse.json({ ok: true });
    }

    if (parsed.data.addPhase) {
      const count = await prisma.projectPhase.count({ where: { projectId: id } });
      const phase = await prisma.projectPhase.create({
        data: {
          projectId: id,
          name: parsed.data.addPhase.name.trim(),
          type: parsed.data.addPhase.type,
          dueDate: parsed.data.addPhase.dueDate ? new Date(parsed.data.addPhase.dueDate) : null,
          order: count + 1,
        },
      });
      return NextResponse.json({ phase });
    }

    if (parsed.data.updatePhase) {
      if (!access.canEdit) {
        return NextResponse.json({ error: "Permission insuffisante." }, { status: 403 });
      }
      const phase = await prisma.projectPhase.update({
        where: { id: parsed.data.updatePhase.id },
        data: { status: parsed.data.updatePhase.status },
      });
      return NextResponse.json({ phase });
    }

    if (parsed.data.videoProduction) {
      if (!access.canEdit) {
        return NextResponse.json({ error: "Permission insuffisante." }, { status: 403 });
      }
      const vp = await prisma.videoProduction.upsert({
        where: { projectId: id },
        create: {
          projectId: id,
          synopsis: parsed.data.videoProduction.synopsis || "",
          stage: parsed.data.videoProduction.stage || "IDEE",
          driveFolderUrl: parsed.data.videoProduction.driveFolderUrl || null,
          publishDate: parsed.data.videoProduction.publishDate
            ? new Date(parsed.data.videoProduction.publishDate)
            : null,
        },
        update: {
          ...(parsed.data.videoProduction.synopsis !== undefined
            ? { synopsis: parsed.data.videoProduction.synopsis }
            : {}),
          ...(parsed.data.videoProduction.stage !== undefined
            ? { stage: parsed.data.videoProduction.stage }
            : {}),
          ...(parsed.data.videoProduction.driveFolderUrl !== undefined
            ? { driveFolderUrl: parsed.data.videoProduction.driveFolderUrl }
            : {}),
          ...(parsed.data.videoProduction.publishDate !== undefined
            ? {
                publishDate: parsed.data.videoProduction.publishDate
                  ? new Date(parsed.data.videoProduction.publishDate)
                  : null,
              }
            : {}),
        },
      });
      await logActivity({
        userId: auth.user.id,
        projectId: id,
        action: "UPDATE_VIDEO_STAGE",
        entityType: "VIDEO",
        details: `Étape de production : ${vp.stage}`,
      });
      return NextResponse.json({ videoProduction: vp });
    }

    const updateData: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updateData.name = parsed.data.name.trim();
    if (parsed.data.description !== undefined) updateData.description = parsed.data.description.trim();
    if (parsed.data.objectives !== undefined) updateData.objectives = parsed.data.objectives.trim();
    if (parsed.data.status !== undefined) updateData.status = parsed.data.status;
    if (parsed.data.githubUrl !== undefined) updateData.githubUrl = parsed.data.githubUrl || null;
    if (parsed.data.externalLinks !== undefined) {
      updateData.externalLinks = JSON.stringify(parsed.data.externalLinks);
    }
    if (parsed.data.neededProfiles !== undefined) {
      updateData.neededProfiles = JSON.stringify(
        sanitizeNeededProfiles(parsed.data.neededProfiles)
      );
    }
    if (parsed.data.startDate !== undefined) {
      updateData.startDate = parsed.data.startDate ? new Date(parsed.data.startDate) : null;
    }
    if (parsed.data.dueDate !== undefined) {
      updateData.dueDate = parsed.data.dueDate ? new Date(parsed.data.dueDate) : null;
    }
    if (parsed.data.leadId !== undefined) {
      updateData.leadId = parsed.data.leadId;
      const leadRole = getLeadRoleForCategory(access.project.category);
      await prisma.projectMember.upsert({
        where: { projectId_userId: { projectId: id, userId: parsed.data.leadId } },
        create: { projectId: id, userId: parsed.data.leadId, projectRole: leadRole },
        update: { projectRole: leadRole },
      });
      const ch = await prisma.channel.findUnique({ where: { projectId: id } });
      if (ch) {
        await prisma.channelMember.upsert({
          where: { channelId_userId: { channelId: ch.id, userId: parsed.data.leadId } },
          create: { channelId: ch.id, userId: parsed.data.leadId },
          update: {},
        });
      }
      if (parsed.data.leadId !== access.project.leadId && parsed.data.leadId !== auth.user.id) {
        await createNotification({
          userId: parsed.data.leadId,
          type: "PROJECT_INVITE",
          title: "Responsabilité d’un projet",
          content: `${auth.user.fullName} vous a désigné responsable du projet « ${access.project.name} ».`,
          linkUrl: `/projects/${id}`,
        });
      }
    }

    const updated = await prisma.project.update({ where: { id }, data: updateData });
    if (parsed.data.status === "CLOTURE") {
      // Immediately revoke any pending external collaboration invitations for this closed project
      await prisma.invitation.deleteMany({
        where: { projectId: id, role: "EXTERNE", acceptedAt: null },
      });
    }
    await logActivity({
      userId: auth.user.id,
      projectId: id,
      action: parsed.data.status === "CLOTURE" ? "CLOSE_PROJECT" : "UPDATE_PROJECT",
      entityType: "PROJECT",
      entityId: id,
      details:
        parsed.data.status !== undefined
          ? `Statut du projet passé à ${parsed.data.status}`
          : "Informations du projet mises à jour",
    });

    return NextResponse.json({ project: updated });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await getProjectAccess(auth.user, id);
  if (!access.project) {
    return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  }
  if (!access.canDelete) {
    return NextResponse.json(
      { error: "Seul l'administrateur ou le Scrum Master peut supprimer ce projet." },
      { status: 403 }
    );
  }
  try {
    await prisma.project.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
