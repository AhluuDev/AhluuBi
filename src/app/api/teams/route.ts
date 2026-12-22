import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireUser } from "@/lib/auth";
import { safeErrorResponse } from "@/lib/services";
import { slugify } from "@/lib/utils";

export async function GET() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const poles = await prisma.pole.findMany({
    include: {
      teams: {
        include: {
          members: {
            where: { user: { status: "ACTIF" } },
            include: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                  pseudo: true,
                  avatarUrl: true,
                  avatarColor: true,
                  role: true,
                  isCommunityManager: true,
                  isClientManager: true,
                },
              },
            },
          },
          channels: { select: { id: true, name: true, slug: true }, take: 1 },
        },
        orderBy: { name: "asc" },
      },
      users: { where: { status: "ACTIF" }, select: { id: true } },
      userPoles: { where: { user: { status: "ACTIF" } }, select: { userId: true } },
    },
    orderBy: { name: "asc" },
  });

  return NextResponse.json({
    poles: poles.map((p) => {
      const uniqueActiveUserIds = new Set([
        ...p.users.map((u) => u.id),
        ...p.userPoles.map((up) => up.userId),
      ]);
      return {
        id: p.id,
        slug: p.slug,
        name: p.name,
        color: p.color,
        softBg: p.softBg,
        description: p.description,
        createdAt: p.createdAt,
        _count: { users: uniqueActiveUserIds.size },
        teams: p.teams.map((t) => ({
          id: t.id,
          slug: t.slug,
          name: t.name,
          description: t.description,
          poleId: t.poleId,
          channelId: t.channels[0]?.id || null,
          members: t.members.map((m) => m.user),
        })),
      };
    }),
  });
}

const createTeamSchema = z.object({
  name: z.string().min(2).max(60),
  description: z.string().max(300).optional(),
  poleId: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = createTeamSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }
    const baseSlug = slugify(parsed.data.name) || "equipe";
    const exists = await prisma.team.findUnique({ where: { slug: baseSlug } });
    const slug = exists ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;

    const team = await prisma.$transaction(async (tx) => {
      const created = await tx.team.create({
        data: {
          name: parsed.data.name.trim(),
          slug,
          description: parsed.data.description?.trim() || "",
          poleId: parsed.data.poleId,
        },
      });
      await tx.channel.create({
        data: {
          slug: `team-${slug}`,
          name: slug,
          description: `Canal de l'équipe ${created.name}.`,
          type: "TEAM",
          teamId: created.id,
        },
      });
      return created;
    });

    return NextResponse.json({ team }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  try {
    const { id, name, description } = await req.json();
    if (!id || !name) {
      return NextResponse.json({ error: "Identifiant et nom requis." }, { status: 400 });
    }
    const team = await prisma.team.update({
      where: { id },
      data: { name: String(name).trim(), ...(description !== undefined ? { description: String(description) } : {}) },
    });
    return NextResponse.json({ team });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Identifiant requis." }, { status: 400 });
  try {
    await prisma.team.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
