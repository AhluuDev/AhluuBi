import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, requireUser, serializeUser, USER_RELATIONS_INCLUDE, verifyPassword } from "@/lib/auth";
import { isValidAvatarValue } from "@/components/AvatarPresets";
import { safeErrorResponse } from "@/lib/services";

const profileSchema = z.object({
  fullName: z.string().min(2).max(80).optional(),
  pseudo: z
    .string()
    .min(2)
    .max(30)
    .regex(/^[a-zA-Z0-9_.-]+$/, "Pseudo invalide.")
    .optional(),
  bio: z.string().max(500).optional(),
  skills: z.array(z.string().max(40)).max(20).optional(),
  githubUrl: z.string().max(255).nullable().optional(),
  portfolioUrl: z.string().max(255).nullable().optional(),
  youtubeUrl: z.string().max(255).nullable().optional(),
  avatarUrl: z
    .string()
    .max(500)
    .nullable()
    .optional()
    .refine((val) => isValidAvatarValue(val), "Avatar sélectionné invalide."),
  avatarColor: z.string().max(20).optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8).optional(),
});

export async function GET() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  return NextResponse.json({ user: auth.user });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = profileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides." },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.fullName !== undefined) data.fullName = parsed.data.fullName.trim();
    if (parsed.data.pseudo !== undefined) data.pseudo = parsed.data.pseudo.trim().toLowerCase();
    if (parsed.data.bio !== undefined) data.bio = parsed.data.bio.trim();
    if (parsed.data.skills !== undefined) data.skills = JSON.stringify(parsed.data.skills);
    if (parsed.data.githubUrl !== undefined) data.githubUrl = parsed.data.githubUrl || null;
    if (parsed.data.portfolioUrl !== undefined) data.portfolioUrl = parsed.data.portfolioUrl || null;
    if (parsed.data.youtubeUrl !== undefined) data.youtubeUrl = parsed.data.youtubeUrl || null;
    if (parsed.data.avatarUrl !== undefined) data.avatarUrl = parsed.data.avatarUrl || null;
    if (parsed.data.avatarColor !== undefined) data.avatarColor = parsed.data.avatarColor;

    if (parsed.data.newPassword) {
      if (!parsed.data.currentPassword) {
        return NextResponse.json(
          { error: "Mot de passe actuel requis pour changer le mot de passe." },
          { status: 400 }
        );
      }
      const dbUser = await prisma.user.findUnique({ where: { id: auth.user.id } });
      if (!dbUser || !(await verifyPassword(parsed.data.currentPassword, dbUser.passwordHash))) {
        return NextResponse.json({ error: "Mot de passe actuel incorrect." }, { status: 400 });
      }
      data.passwordHash = await hashPassword(parsed.data.newPassword);
    }

    const updated = await prisma.user.update({
      where: { id: auth.user.id },
      data,
      include: USER_RELATIONS_INCLUDE,
    });

    return NextResponse.json({ user: serializeUser(updated) });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
