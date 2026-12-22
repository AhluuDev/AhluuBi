import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { isGmailAddress, normalizeEmail } from "../src/lib/validation";

const prisma = new PrismaClient();

async function main() {
  console.log("Initialisation de la structure permanente Ahluu Bi...");

  // 1. Pôles permanents
  const poleDev = await prisma.pole.upsert({
    where: { slug: "dev" },
    update: {},
    create: {
      slug: "dev",
      name: "Développement",
      color: "#2F5BFF",
      softBg: "#DDE5FF",
      description:
        "Conception, développement frontend, backend, API, bases de données et déploiement.",
    },
  });

  const poleAV = await prisma.pole.upsert({
    where: { slug: "audiovisuel" },
    update: {},
    create: {
      slug: "audiovisuel",
      name: "Audiovisuel",
      color: "#FF6A1A",
      softBg: "#FFDFC7",
      description:
        "Rédaction, scripts, préparation des tournages, captation vidéo et montage.",
    },
  });

  // 2. Équipes permanentes
  const teamsSpec = [
    {
      slug: "frontend",
      name: "Frontend",
      description: "Interfaces utilisateurs, intégration des maquettes, composants et interactions.",
      poleId: poleDev.id,
    },
    {
      slug: "backend",
      name: "Backend",
      description: "API, bases de données, logique métier, sécurité et services serveur.",
      poleId: poleDev.id,
    },
    {
      slug: "redaction",
      name: "Rédaction",
      description: "Scripts, concepts, textes éditoriaux et préparation des contenus.",
      poleId: poleAV.id,
    },
    {
      slug: "video",
      name: "Vidéo",
      description: "Tournages, captation vidéo, réalisation et gestion des rushs.",
      poleId: poleAV.id,
    },
    {
      slug: "montage",
      name: "Montage",
      description: "Montage vidéo, étalonnage, habillage graphique et sonore.",
      poleId: poleAV.id,
    },
  ];

  const teamsBySlug: Record<string, { id: string; slug: string }> = {};
  for (const t of teamsSpec) {
    const team = await prisma.team.upsert({
      where: { slug: t.slug },
      update: {},
      create: t,
    });
    teamsBySlug[team.slug] = team;
  }

  // 3. Canaux de discussion de base (sans faux messages)
  const channelsSpec = [
    {
      slug: "annonces",
      name: "annonces",
      description: "Annonces officielles du collectif AhluDev.",
      type: "GENERAL",
      poleId: null,
      teamId: null,
    },
    {
      slug: "general",
      name: "general",
      description: "Discussions générales de toute l'équipe.",
      type: "GENERAL",
      poleId: null,
      teamId: null,
    },
    {
      slug: "developpement",
      name: "developpement",
      description: "Canal du pôle Développement.",
      type: "POLE",
      poleId: poleDev.id,
      teamId: null,
    },
    {
      slug: "audiovisuel",
      name: "audiovisuel",
      description: "Canal du pôle Audiovisuel.",
      type: "POLE",
      poleId: poleAV.id,
      teamId: null,
    },
    {
      slug: "frontend",
      name: "frontend",
      description: "Équipe permanente Frontend.",
      type: "TEAM",
      poleId: poleDev.id,
      teamId: teamsBySlug.frontend.id,
    },
    {
      slug: "backend",
      name: "backend",
      description: "Équipe permanente Backend.",
      type: "TEAM",
      poleId: poleDev.id,
      teamId: teamsBySlug.backend.id,
    },
    {
      slug: "redaction",
      name: "redaction",
      description: "Équipe permanente Rédaction.",
      type: "TEAM",
      poleId: poleAV.id,
      teamId: teamsBySlug.redaction.id,
    },
    {
      slug: "video",
      name: "video",
      description: "Équipe permanente Vidéo.",
      type: "TEAM",
      poleId: poleAV.id,
      teamId: teamsBySlug.video.id,
    },
    {
      slug: "montage",
      name: "montage",
      description: "Équipe permanente Montage.",
      type: "TEAM",
      poleId: poleAV.id,
      teamId: teamsBySlug.montage.id,
    },
  ];

  for (const ch of channelsSpec) {
    await prisma.channel.upsert({
      where: { slug: ch.slug },
      update: {},
      create: {
        ...ch,
        isPrivate: false,
      },
    });
  }

  console.log("Structure permanente prête : 2 pôles, 5 équipes, 9 canaux.");

  // 4. Administrateur initial optionnel (uniquement si les variables env sont définies)
  const rawAdminEmail = process.env.ADMIN_EMAIL?.trim() || "";
  const adminPassword = process.env.ADMIN_PASSWORD || "";
  if (rawAdminEmail && adminPassword) {
    const adminEmail = normalizeEmail(rawAdminEmail);
    if (!isGmailAddress(adminEmail)) {
      throw new Error("ADMIN_EMAIL doit obligatoirement être une adresse @gmail.com.");
    }
    if (adminPassword.length < 8) {
      throw new Error("ADMIN_PASSWORD doit contenir au moins 8 caractères.");
    }

    const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (!existingAdmin) {
      const fullName = process.env.ADMIN_NAME?.trim() || "Administrateur AhluDev";
      const pseudo = (process.env.ADMIN_PSEUDO?.trim() || "admin")
        .toLowerCase()
        .replace(/[^a-z0-9_.-]/g, "");
      const passwordHash = await bcrypt.hash(adminPassword, 10);

      await prisma.user.create({
        data: {
          email: adminEmail,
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
          poleId: poleDev.id,
          poles: {
            create: [{ poleId: poleDev.id, poleRole: "RESPONSABLE" }],
          },
          teams: {
            create: [{ teamId: teamsBySlug.backend.id }],
          },
        },
      });
      console.log(`Administrateur initial créé : ${adminEmail} (@${pseudo}).`);
    } else {
      console.log(`Administrateur déjà présent : ${adminEmail}.`);
    }
  } else {
    console.log(
      "Aucun administrateur créé (définissez ADMIN_EMAIL et ADMIN_PASSWORD ou lancez `npm run admin:create`)."
    );
  }
}

main()
  .catch((err) => {
    console.error("Erreur seed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
