import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { notifyMentions, safeErrorResponse } from "@/lib/services";

const commentSchema = z.object({
  targetType: z.enum(["TASK", "RESOURCE", "IDEA"]),
  targetId: z.string().min(1),
  content: z.string().min(1, "Le commentaire ne peut pas être vide.").max(2000),
});

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const targetType = req.nextUrl.searchParams.get("targetType");
  const targetId = req.nextUrl.searchParams.get("targetId");
  if (!targetType || !targetId) {
    return NextResponse.json({ error: "Paramètres requis." }, { status: 400 });
  }

  const comments = await prisma.comment.findMany({
    where: { targetType, targetId },
    include: {
      author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ comments });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = commentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const comment = await prisma.comment.create({
      data: {
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        authorId: auth.user.id,
        content: parsed.data.content.trim(),
      },
      include: {
        author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true, avatarUrl: true } },
      },
    });

    await notifyMentions({
      text: comment.content,
      authorId: auth.user.id,
      authorName: auth.user.fullName,
      title: "Mention dans un commentaire",
      linkUrl:
        parsed.data.targetType === "IDEA"
          ? "/ideas"
          : parsed.data.targetType === "RESOURCE"
          ? "/resources"
          : "/tasks",
    });

    return NextResponse.json({ comment }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
