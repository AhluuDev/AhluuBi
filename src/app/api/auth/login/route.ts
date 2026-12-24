import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSession, ensureGuestSchema, verifyPassword, serializeUser, USER_RELATIONS_INCLUDE } from "@/lib/auth";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Adresse email invalide."),
  password: z.string().min(1, "Mot de passe requis."),
});

export async function POST(req: NextRequest) {
  try {
    await ensureGuestSchema();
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
      include: USER_RELATIONS_INCLUDE,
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
