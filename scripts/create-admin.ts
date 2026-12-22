import readline from "readline/promises";
import { stdin as input, stdout as output } from "process";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { isGmailAddress, normalizeEmail } from "../src/lib/validation";

const prisma = new PrismaClient();

function parseFlag(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function main() {
  const rl = readline.createInterface({ input, output });
  try {
    const emailArg = parseFlag("--email") || process.env.ADMIN_EMAIL || (await rl.question("Adresse Gmail admin : "));
    const email = normalizeEmail(emailArg);
    if (!isGmailAddress(email)) {
      throw new Error("Adresse invalide : seule une adresse @gmail.com est acceptée.");
    }

    const fullName =
      (parseFlag("--name") || process.env.ADMIN_NAME || (await rl.question("Nom complet : "))).trim() ||
      "Administrateur AhluDev";

    const rawPseudo =
      parseFlag("--pseudo") ||
      process.env.ADMIN_PSEUDO ||
      (await rl.question("Pseudo (@) [admin] : ")) ||
      "admin";
    const pseudo = rawPseudo.trim().toLowerCase();
    if (!/^[a-zA-Z0-9_.-]{2,30}$/.test(pseudo)) {
      throw new Error("Pseudo invalide (2 à 30 caractères : lettres, chiffres, _, ., -).");
    }

    const password =
      parseFlag("--password") ||
      process.env.ADMIN_PASSWORD ||
      (await rl.question("Mot de passe (min 8 caractères) : "));
    if (!password || password.length < 8) {
      throw new Error("Le mot de passe doit contenir au moins 8 caractères.");
    }

    const rawPoleArg = (parseFlag("--pole") || "dev").toLowerCase();
    const poleSlugs =
      rawPoleArg === "both" || rawPoleArg === "all"
        ? ["dev", "audiovisuel"]
        : Array.from(
            new Set(
              rawPoleArg
                .split(",")
                .map((s) => s.trim())
                .filter((s) => s === "dev" || s === "audiovisuel")
            )
          );
    if (poleSlugs.length === 0) poleSlugs.push("dev");

    const selectedPoles = await prisma.pole.findMany({
      where: { slug: { in: poleSlugs } },
      include: { teams: true },
    });
    if (selectedPoles.length === 0) {
      throw new Error("Structure absente : lancez d'abord `npm run db:seed`.");
    }
    const primaryPole = selectedPoles[0];

    const passwordHash = await bcrypt.hash(password, 10);
    const existing = await prisma.user.findUnique({ where: { email } });

    if (existing) {
      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: existing.id },
          data: {
            fullName,
            passwordHash,
            role: "ADMIN",
            status: "ACTIF",
            isCommunityManager: true,
            isClientManager: true,
            poleId: primaryPole.id,
          },
        });
        await tx.userPole.deleteMany({ where: { userId: existing.id } });
        await tx.userPole.createMany({
          data: selectedPoles.map((p) => ({
            userId: existing.id,
            poleId: p.id,
            poleRole: "RESPONSABLE",
          })),
        });
      });
      console.log(
        `Compte existant promu/mis à jour en ADMIN : ${email} (pôles : ${selectedPoles.map((p) => p.name).join(" & ")})`
      );
      return;
    }

    const existingPseudo = await prisma.user.findUnique({ where: { pseudo } });
    if (existingPseudo) {
      throw new Error(`Le pseudo @${pseudo} est déjà utilisé.`);
    }

    const defaultTeam = primaryPole.teams[0];
    await prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName,
        pseudo,
        avatarColor: "#FFC93C",
        bio: "Administrateur de la plateforme Ahluu Bi.",
        skills: JSON.stringify([]),
        role: "ADMIN",
        status: "ACTIF",
        isCommunityManager: true,
        isClientManager: true,
        poleId: primaryPole.id,
        poles: {
          create: selectedPoles.map((p) => ({
            poleId: p.id,
            poleRole: "RESPONSABLE",
          })),
        },
        teams: defaultTeam ? { create: [{ teamId: defaultTeam.id }] } : undefined,
      },
    });
    console.log(
      `Administrateur créé avec succès : ${email} (@${pseudo}, pôles : ${selectedPoles.map((p) => p.name).join(" & ")}).`
    );
  } finally {
    rl.close();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Erreur:", err.message || err);
  process.exit(1);
});
