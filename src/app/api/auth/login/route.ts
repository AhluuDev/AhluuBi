import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSession, verifyPassword, serializeUser } from "@/lib/auth";
import { gmailSchema } from "@/lib/validation";

const loginSchema = z.object({
  email: gmailSchema,
  password: z.string().min(1, "Mot de passe requis."),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données invalides." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        pole: { select: { id: true, slug: true, name: true, color: true, softBg: true } },
        teams: { include: { team: { select: { id: true, slug: true, name: true, poleId: true } } } },
      },
    });

    if (!user) {
      return NextResponse.json({ error: "Email ou mot de passe incorrect." }, { status: 401 });
    }

    if (user.status !== "ACTIF") {
      return NextResponse.json(
        { error: "Ce compte a été suspendu. Contactez l'administrateur." },
        { status: 403 }
      );
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      return NextResponse.json({ error: "Email ou mot de passe incorrect." }, { status: 401 });
    }

    await createSession(user.id, req.headers.get("user-agent"));
    return NextResponse.json({ user: serializeUser(user) });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "Erreur lors de la connexion." }, { status: 500 });
  }
}
