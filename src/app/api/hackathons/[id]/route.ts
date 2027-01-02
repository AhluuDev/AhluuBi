import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, resolveUserPoles } from "@/lib/auth";
import { createNotification, safeErrorResponse } from "@/lib/services";
import { isValidSafeUrl, slugify, truncateProjectDescription } from "@/lib/utils";

function normalizeOfficialUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const isExternal = auth.user.role === "EXTERNE";

  if (isExternal && auth.user.guestHackathonId !== id) {
    return NextResponse.json({ error: "Accès refusé à ce hackathon." }, { status: 403 });
  }

  const hackathon = await prisma.hackathon.findUnique({
    where: { id },
    include: {
      createdBy: { select: { id: true, fullName: true } },
      teams: {
        include: {
          captain: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
          members: {
            include: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                  pseudo: true,
                  avatarColor: true,
                  avatarUrl: true,
                  role: true,
                  skills: true,
                  pole: { select: { name: true, slug: true } },
                },
              },
            },
          },
          tasks: {
            include: { assignee: { select: { id: true, fullName: true, pseudo: true } } },
            orderBy: { createdAt: "desc" },
          },
          resources: {
            include: { author: { select: { id: true, fullName: true } } },
          },
          channel: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!hackathon) return NextResponse.json({ error: "Hackathon introuvable." }, { status: 404 });

  if (isExternal && hackathon.status === "TERMINE") {
    return NextResponse.json(
      { error: "Ce hackathon est terminé : votre accès externe est clôturé." },
      { status: 403 }
    );
  }

  const visibleTeams = isExternal
    ? hackathon.teams.filter((t) =>
        t.members.some((m) => m.userId === auth.user.id && m.status === "ACCEPTE")
      )
    : hackathon.teams;

  // Active internal members NOT in any accepted team for this hackathon (CDC FH5)
  const assignedUserIds = hackathon.teams.flatMap((t) =>
    t.members.filter((m) => m.status === "ACCEPTE").map((m) => m.userId)
  );
  const freeMembers = isExternal
    ? []
    : await prisma.user.findMany({
        where: {
          status: "ACTIF",
          role: { not: "EXTERNE" },
          id: { notIn: assignedUserIds },
          NOT: {
            role: "ADMIN",
            poleId: null,
            poles: { none: {} },
            teams: { none: {} },
          },
        },
        select: {
          id: true,
          fullName: true,
          pseudo: true,
          avatarColor: true,
          avatarUrl: true,
          skills: true,
          pole: { select: { id: true, name: true, slug: true } },
          poles: {
            include: {
              pole: { select: { id: true, name: true, slug: true } },
            },
            orderBy: { joinedAt: "asc" },
          },
        },
      });

  return NextResponse.json({
    hackathon: {
      ...hackathon,
      resources: (() => {
        try {
          return JSON.parse(hackathon.resources || "[]");
        } catch {
          return [];
        }
      })(),
      teams: visibleTeams.map((t) => ({
        ...t,
        neededSkills: (() => {
          try {
            return JSON.parse(t.neededSkills || "[]");
          } catch {
            return [];
          }
        })(),
        checklist: (() => {
          try {
            return JSON.parse(t.checklist || "[]");
          } catch {
            return [];
          }
        })(),
        members: t.members
          .filter((m) => !isExternal || m.status === "ACCEPTE")
          .map((m) => ({
            ...m,
            user: {
              ...m.user,
              skills: (() => {
                try {
                  return JSON.parse(m.user.skills || "[]");
                } catch {
                  return [];
                }
              })(),
            },
          })),
      })),
    },
    freeMembers: freeMembers.map((u) => {
      const poles = resolveUserPoles(u.pole, u.poles);
      return {
        ...u,
        pole: poles[0] ?? u.pole,
        poles,
        skills: (() => {
          try {
            return JSON.parse(u.skills || "[]");
          } catch {
            return [];
          }
        })(),
      };
    }),
  });
}

// POST: actions inside a hackathon (createTeam, requestJoin, handleMember, updateTeam, promoteToProject)
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const isExternal = auth.user.role === "EXTERNE";

  try {
    const body = await req.json();
    const { action } = body as { action: string };

    const hackathon = await prisma.hackathon.findUnique({ where: { id } });
    if (!hackathon) return NextResponse.json({ error: "Hackathon introuvable." }, { status: 404 });

    if (isExternal) {
      if (auth.user.guestHackathonId !== id || hackathon.status === "TERMINE") {
        return NextResponse.json({ error: "Accès refusé à ce hackathon." }, { status: 403 });
      }
      if (action !== "updateTeam") {
        return NextResponse.json(
          { error: "Action réservée aux membres internes du collectif." },
          { status: 403 }
        );
      }
    }

    if (action === "createTeam") {
      const existing = await prisma.hackathonMember.findUnique({
        where: { hackathonId_userId: { hackathonId: id, userId: auth.user.id } },
      });
      if (existing && existing.status === "ACCEPTE") {
        return NextResponse.json(
          { error: "Vous appartenez déjà à une équipe pour ce hackathon." },
          { status: 400 }
        );
      }

      const defaultChecklist = [
        { id: "c1", label: "Valider l'idée & le problème", done: false },
        { id: "c2", label: "Choisir les technologies", done: false },
        { id: "c3", label: "Répartir les tâches", done: false },
        { id: "c4", label: "Préparer le pitch", done: false },
        { id: "c5", label: "Enregistrer la démo", done: false },
      ];

      const team = await prisma.$transaction(async (tx) => {
        const created = await tx.hackathonTeam.create({
          data: {
            hackathonId: id,
            name: String(body.name || "").trim(),
            description: String(body.description || "").trim(),
            neededSkills: JSON.stringify(Array.isArray(body.neededSkills) ? body.neededSkills : []),
            captainId: auth.user.id,
            checklist: JSON.stringify(defaultChecklist),
          },
        });
        await tx.hackathonMember.upsert({
          where: { hackathonId_userId: { hackathonId: id, userId: auth.user.id } },
          create: {
            hackathonId: id,
            teamId: created.id,
            userId: auth.user.id,
            eventRole: String(body.eventRole || "Capitaine"),
            status: "ACCEPTE",
          },
          update: {
            teamId: created.id,
            eventRole: String(body.eventRole || "Capitaine"),
            status: "ACCEPTE",
          },
        });
        await tx.channel.create({
          data: {
            slug: `hackathon-${created.id}`,
            name: `Hackathon · ${created.name}`,
            type: "HACKATHON",
            isPrivate: true,
            hackathonTeamId: created.id,
            members: { create: [{ userId: auth.user.id }] },
          },
        });
        return created;
      });
      return NextResponse.json({ team }, { status: 201 });
    }

    if (action === "requestJoin") {
      const { teamId, eventRole } = body as { teamId: string; eventRole?: string };
      const team = await prisma.hackathonTeam.findUnique({
        where: { id: teamId },
        include: { members: { where: { status: "ACCEPTE" } } },
      });
      if (!team || team.hackathonId !== id) {
        return NextResponse.json({ error: "Équipe introuvable." }, { status: 404 });
      }
      if (team.members.length >= hackathon.maxTeamSize) {
        return NextResponse.json({ error: "Cette équipe est déjà complète." }, { status: 400 });
      }

      const existing = await prisma.hackathonMember.findUnique({
        where: { hackathonId_userId: { hackathonId: id, userId: auth.user.id } },
      });
      if (existing && existing.status === "ACCEPTE") {
        return NextResponse.json(
          { error: "Un membre ne peut appartenir qu'à une seule équipe par hackathon." },
          { status: 400 }
        );
      }

      await prisma.hackathonMember.upsert({
        where: { hackathonId_userId: { hackathonId: id, userId: auth.user.id } },
        create: {
          hackathonId: id,
          teamId,
          userId: auth.user.id,
          eventRole: eventRole || "Équipier",
          status: "DEMANDE",
        },
        update: {
          teamId,
          eventRole: eventRole || "Équipier",
          status: "DEMANDE",
        },
      });

      await createNotification({
        userId: team.captainId,
        type: "HACKATHON_REQUEST",
        title: "Demande d'intégration hackathon",
        content: `${auth.user.fullName} souhaite rejoindre l'équipe « ${team.name} ».`,
        linkUrl: `/hackathons/${id}`,
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "handleMember") {
      const { memberRecordId, decision } = body as {
        memberRecordId: string;
        decision: "ACCEPTE" | "REFUSE" | "REMOVE";
      };
      const record = await prisma.hackathonMember.findUnique({
        where: { id: memberRecordId },
        include: { team: true },
      });
      if (!record) return NextResponse.json({ error: "Demande introuvable." }, { status: 404 });
      if (record.team.captainId !== auth.user.id && auth.user.role !== "ADMIN") {
        return NextResponse.json({ error: "Seul le capitaine peut gérer les membres." }, { status: 403 });
      }

      if (decision === "REMOVE" || decision === "REFUSE") {
        await prisma.hackathonMember.delete({ where: { id: record.id } });
        const ch = await prisma.channel.findUnique({ where: { hackathonTeamId: record.teamId } });
        if (ch) {
          await prisma.channelMember.deleteMany({
            where: { channelId: ch.id, userId: record.userId },
          });
        }
        return NextResponse.json({ ok: true });
      }

      const acceptedCount = await prisma.hackathonMember.count({
        where: { teamId: record.teamId, status: "ACCEPTE" },
      });
      if (acceptedCount >= hackathon.maxTeamSize) {
        return NextResponse.json({ error: "Taille maximale d'équipe atteinte." }, { status: 400 });
      }

      await prisma.hackathonMember.update({
        where: { id: record.id },
        data: { status: "ACCEPTE" },
      });
      const ch = await prisma.channel.findUnique({ where: { hackathonTeamId: record.teamId } });
      if (ch) {
        await prisma.channelMember.upsert({
          where: { channelId_userId: { channelId: ch.id, userId: record.userId } },
          create: { channelId: ch.id, userId: record.userId },
          update: {},
        });
      }
      await createNotification({
        userId: record.userId,
        type: "SYSTEM",
        title: "Demande acceptée !",
        content: `Vous faites maintenant partie de l'équipe « ${record.team.name} ».`,
        linkUrl: `/hackathons/${id}`,
        sendEmail: true,
      });
      return NextResponse.json({ ok: true });
    }

    if (action === "updateTeam") {
      const { teamId, checklist, githubUrl, driveUrl, designUrl, resultRank, projectLink, retrospective } =
        body;
      const team = await prisma.hackathonTeam.findUnique({
        where: { id: teamId },
        include: { members: { where: { userId: auth.user.id, status: "ACCEPTE" } } },
      });
      if (!team) return NextResponse.json({ error: "Équipe introuvable." }, { status: 404 });
      if (!team.members.length && auth.user.role !== "ADMIN") {
        return NextResponse.json({ error: "Accès réservé aux membres de l'équipe." }, { status: 403 });
      }
      if (checklist !== undefined && team.captainId !== auth.user.id) {
        return NextResponse.json(
          { error: "Seul le capitaine de l'équipe peut cocher les étapes." },
          { status: 403 }
        );
      }
      const updated = await prisma.hackathonTeam.update({
        where: { id: teamId },
        data: {
          ...(checklist !== undefined ? { checklist: JSON.stringify(checklist) } : {}),
          ...(githubUrl !== undefined ? { githubUrl: githubUrl || null } : {}),
          ...(driveUrl !== undefined ? { driveUrl: driveUrl || null } : {}),
          ...(designUrl !== undefined ? { designUrl: designUrl || null } : {}),
          ...(resultRank !== undefined ? { resultRank: resultRank || null } : {}),
          ...(projectLink !== undefined ? { projectLink: projectLink || null } : {}),
          ...(retrospective !== undefined ? { retrospective: retrospective || null } : {}),
        },
      });
      return NextResponse.json({ team: updated });
    }

    if (action === "deleteTeam") {
      const teamId = typeof body.teamId === "string" ? body.teamId.trim() : "";
      if (!teamId) {
        return NextResponse.json({ error: "Identifiant d'équipe requis." }, { status: 400 });
      }
      const team = await prisma.hackathonTeam.findUnique({
        where: { id: teamId },
        select: { id: true, hackathonId: true, captainId: true },
      });
      if (!team || team.hackathonId !== id) {
        return NextResponse.json({ error: "Équipe introuvable." }, { status: 404 });
      }
      if (team.captainId !== auth.user.id && auth.user.role !== "ADMIN") {
        return NextResponse.json(
          { error: "Seul le capitaine de l'équipe ou l'administrateur peut supprimer cette équipe." },
          { status: 403 }
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.invitation.deleteMany({
          where: { hackathonTeamId: team.id, acceptedAt: null },
        });
        await tx.hackathonTeam.delete({ where: { id: team.id } });
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "promoteToProject") {
      if (auth.user.role !== "ADMIN" && auth.user.role !== "COORDINATEUR") {
        return NextResponse.json(
          { error: "Réservé à l'admin ou au coordinateur." },
          { status: 403 }
        );
      }
      const team = await prisma.hackathonTeam.findUnique({
        where: { id: body.teamId },
        include: { members: { where: { status: "ACCEPTE" } } },
      });
      if (!team) return NextResponse.json({ error: "Équipe introuvable." }, { status: 404 });
      const slug = `${slugify(team.name) || "hackathon"}-${Date.now().toString(36)}`;
      const project = await prisma.$transaction(async (tx) => {
        const created = await tx.project.create({
          data: {
            slug,
            name: team.name,
            description: truncateProjectDescription(team.description),
            category: "DEVELOPPEMENT",
            status: "EN_COURS",
            githubUrl: team.githubUrl,
            leadId: team.captainId,
            createdById: auth.user.id,
            originHackathonTeamId: team.id,
            startDate: new Date(),
            members: {
              create: team.members.map((m) => ({
                userId: m.userId,
                projectRole: m.userId === team.captainId ? "SCRUM_MASTER" : "COLLABORATEUR",
              })),
            },
          },
        });
        await tx.channel.create({
          data: {
            slug: `projet-${slug}`,
            name: created.name,
            type: "PROJECT",
            isPrivate: true,
            projectId: created.id,
            members: { create: team.members.map((m) => ({ userId: m.userId })) },
          },
        });
        return created;
      });
      return NextResponse.json({ project }, { status: 201 });
    }

    return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;

  try {
    const hackathon = await prisma.hackathon.findUnique({ where: { id } });
    if (!hackathon) {
      return NextResponse.json({ error: "Hackathon introuvable." }, { status: 404 });
    }
    const canManage =
      auth.user.role === "ADMIN" ||
      auth.user.role === "COORDINATEUR" ||
      hackathon.createdById === auth.user.id;
    if (!canManage) {
      return NextResponse.json(
        { error: "Réservé au créateur, aux coordinateurs ou à l'administrateur." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const data: Record<string, unknown> = {};

    if (body.officialUrl !== undefined) {
      const normalized = normalizeOfficialUrl(body.officialUrl);
      if (normalized && !isValidSafeUrl(normalized)) {
        return NextResponse.json(
          { error: "Le lien du site du hackathon doit être une URL valide (http:// ou https://)." },
          { status: 400 }
        );
      }
      data.officialUrl = normalized;
    }

    if (body.status !== undefined) {
      if (!["OUVERT", "EN_COURS", "TERMINE"].includes(body.status)) {
        return NextResponse.json({ error: "Statut invalide." }, { status: 400 });
      }
      data.status = body.status;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "Aucune modification fournie." }, { status: 400 });
    }

    const updated = await prisma.hackathon.update({
      where: { id },
      data,
    });
    return NextResponse.json({ hackathon: updated });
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

  try {
    const hackathon = await prisma.hackathon.findUnique({ where: { id } });
    if (!hackathon) {
      return NextResponse.json({ error: "Hackathon introuvable." }, { status: 404 });
    }
    if (hackathon.createdById !== auth.user.id && auth.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Seul le créateur de ce hackathon ou l'administrateur peut le supprimer." },
        { status: 403 }
      );
    }

    await prisma.hackathon.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
