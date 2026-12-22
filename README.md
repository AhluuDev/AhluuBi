# Ahluu Bi — Plateforme collaborative AhluDev

Application web full-stack complète construite à partir des spécifications officielles du collectif **AhluDev** (`doc.md`, `Cahier des charges – Ahluu Bi.pdf`, `PRD – Plateforme du groupe Ahlu bi.pdf`, `Ahluu Bi — Design v2`).

## Fonctionnalités principales

- **Écran de démarrage AhluDev** (`/`) : affiche uniquement le logo, **AhluDev** en grand et la barre de chargement pendant **3 secondes** (palette `#FFF8F0`, `#14120F`, `#2D5BFF`, `#FF6B1A`, `#FF3D8B`, `#FFC93C`, `#12B8A6`) avant de rediriger automatiquement vers `/login`. Une fois connecté, `/` ouvre directement le tableau de bord.
- **Authentification privée Gmail uniquement (`@gmail.com`)** : sessions stockées côté serveur avec cookies `HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS. Aucune inscription publique ni réinitialisation « mot de passe oublié ».
- **Invitations par email (SMTP réel)** : liens uniques hachés en SHA-256 (7 jours), envoi automatique par email via **Gmail SMTP** ou **AWS SES SMTP** ([`mailer.ts`](src/lib/mailer.ts)), avec renvoi et révocation depuis `/admin`.
- **Tableau de bord fidèle à la maquette Design v2** : tâches assignées, projets en cours avec barre de progression pondérée, annonce épinglée jaune, prochaines échéances et discussions récentes.
- **Projets & Production audiovisuelle** (`/projects`, `/projects/[id]`) : projets privés visibles uniquement des participants et admins, gestion des phases, pipeline vidéo (7 étapes + revues), ressources, Kanban et canal dédié.
- **Kanban personnel & collectif** (`/tasks`), **Équipes permanentes** (`/teams`), **Messagerie** (`/messages` en SSE temps réel + polling de secours pour serverless), **Bibliothèque de ressources** (`/resources`), **Annuaire** (`/directory`), **Boîte à idées** (`/ideas`), **Hackathons** (`/hackathons`), **Calendrier** (`/calendar`), **Notifications** (`/notifications`).
- **Espaces réservés isolés côté API (403)** : Community Management (`/community`), Clients (`/clients`), Administration (`/admin`).

## Prérequis

- Node.js `20+` (testé avec `v22`)
- npm `10+`

## Démarrage local (zéro donnée de test)

```bash
# 1. Installer les dépendances
npm install

# 2. Copier la configuration
cp .env.example .env

# 3. Créer la base SQLite et la structure permanente (2 pôles, 5 équipes, 9 canaux)
npm run db:push
npm run db:seed

# 4. Créer votre vrai compte administrateur (@gmail.com)
npm run admin:create

# 5. Lancer en développement
npm run dev
```

Ouvrez `http://localhost:3000` :
- Non connecté : l’écran de démarrage **AhluDev** s’affiche pendant **3 secondes** puis redirige automatiquement vers `/login`.
- Connectez-vous sur `/login` avec votre adresse `@gmail.com`.
- Une fois connecté : `/` affiche directement votre **Tableau de bord Ahluu Bi**.

> [!NOTE]
> Aucune donnée de démonstration n’est insérée par `npm run db:seed`. Les adresses `@ahluudev.com` / `@ahludev.com` ne sont plus acceptées nulle part : utilisez exclusivement des adresses **`@gmail.com`** pour les membres et l’administrateur (les emails de contacts clients externes restent libres).

## Configuration de l’envoi des invitations par email (SMTP)

Dans `.env` :

```env
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="465"
SMTP_SECURE="true"
SMTP_USER="votre.compte@gmail.com"
SMTP_PASS="mot-de-passe-application-16-caracteres"
SMTP_FROM="Ahluu Bi <votre.compte@gmail.com>"
```

Si `SMTP_*` n’est pas encore renseigné, l’interface `/admin` génère tout de même un lien d’invitation unique copiable manuellement et affiche un bandeau d’avertissement clair.

Pour la configuration détaillée de **Gmail SMTP**, **AWS SES SMTP**, **Vercel** et **AWS**, consultez [`DEPLOYMENT.md`](DEPLOYMENT.md).

## Variables publiques de la page d’accueil

```env
NEXT_PUBLIC_CONTACT_EMAIL="votre.contact@gmail.com"
NEXT_PUBLIC_GITHUB_URL="https://github.com/..."
NEXT_PUBLIC_YOUTUBE_URL="https://youtube.com/@..."
NEXT_PUBLIC_INSTAGRAM_URL="https://instagram.com/..."
```

## Scripts disponibles

| Script | Rôle |
| --- | --- |
| `npm run dev` | Démarre Next.js en développement |
| `npm run build` | Compile l’application pour la production |
| `npm run start` | Lance le serveur de production compilé |
| `npm run typecheck` | Vérification TypeScript (`tsc --noEmit`) |
| `npm run db:push` | Applique le schéma SQLite local (`prisma/schema.prisma`) |
| `npm run db:push:pg` | Applique le schéma PostgreSQL (`prisma/schema.postgresql.prisma`) |
| `npm run db:generate:pg` | Génère le client Prisma PostgreSQL |
| `npm run db:seed` | Initialise la structure permanente (2 pôles, 5 équipes, 9 canaux) |
| `npm run db:reset` | Réinitialise la base SQLite et relance le seed structurel |
| `npm run admin:create` | Crée ou promeut un administrateur `@gmail.com` en CLI |
| `npm run test:api` | Exécute la suite E2E API/sécurité (auto-nettoyante) |

## Stack technique

- **Frontend / Full-stack** : Next.js 15.5, React 19, TypeScript, Tailwind CSS
- **Base de données** : Prisma 6 (SQLite en local, PostgreSQL en production via `prisma/schema.postgresql.prisma`)
- **Validation & Auth** : Zod, bcryptjs, sessions Prisma en cookie `HttpOnly`
- **Emails** : Nodemailer (Gmail SMTP / AWS SES SMTP)
- **Temps réel** : Server-Sent Events (`EventEmitter`) avec repli polling automatique sur serverless
