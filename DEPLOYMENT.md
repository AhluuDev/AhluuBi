# Guide de déploiement — Ahluu Bi (Vercel & AWS)

Ce guide couvre la mise en production complète d’**Ahluu Bi** :
1. Configuration de l’envoi d’emails d’invitation (**Gmail SMTP** ou **AWS SES SMTP**)
2. Déploiement sur **Vercel** (Next.js serverless + PostgreSQL Neon ou Supabase)
3. Déploiement sur **AWS** (Option A simple : **Lightsail / EC2 + Docker Compose** ; Option B scalable : **App Runner / ECS + RDS PostgreSQL + SES + S3**)

> [!IMPORTANT]
> **Règle d’accès & emails** : seuls les comptes **`@gmail.com`** sont acceptés pour les administrateurs, membres et invitations. Aucune donnée de test n’est injectée en production — créez votre administrateur réel via `ADMIN_EMAIL`/`ADMIN_PASSWORD` ou `npm run admin:create`.

> [!WARNING]
> **Stockage des fichiers et temps réel sur Vercel serverless** :
> - SQLite (`file:./dev.db`) ne persiste pas sur Vercel : utilisez **PostgreSQL** (`prisma/schema.postgresql.prisma`, déjà câblé dans `vercel.json`).
> - Le dossier local `./uploads` n’est pas persistant sur Vercel serverless. Privilégiez les **liens Google Drive** dans la bibliothèque de ressources, ou branchez un bucket **AWS S3 / Vercel Blob** si vous hébergez de gros fichiers.
> - La messagerie utilise **SSE** sur serveur persistant (AWS/Docker) et bascule automatiquement en **polling toutes les 5 s** sur serverless (Vercel).

---

## 1. Configurer l’envoi d’emails d’invitation (SMTP)

### Option A : Gmail SMTP (gratuit et immédiat)

1. Connectez-vous au compte Gmail d’envoi (ex. le Gmail du collectif).
2. Activez la **validation en deux étapes** sur [myaccount.google.com/security](https://myaccount.google.com/security).
3. Créez un **mot de passe d’application** (16 caractères) nommé `Ahluu Bi`.
4. Renseignez ces variables d’environnement (en local dans `.env`, ou sur Vercel/AWS) :

```env
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="465"
SMTP_SECURE="true"
SMTP_USER="votre.compte@gmail.com"
SMTP_PASS="xxxxxxxxxxxxxxxx"
SMTP_FROM="Ahluu Bi <votre.compte@gmail.com>"
```

*(Les espaces éventuels dans `SMTP_PASS` sont automatiquement ignorés par `src/lib/mailer.ts`.)*

### Option B : AWS SES SMTP (recommandé en production AWS)

1. Ouvrez **Amazon SES** dans la console AWS (ex. région `eu-west-1` ou `eu-west-3`).
2. Vérifiez l’identité d’expéditeur (adresse Gmail ou domaine).
3. Tant que le compte SES est en **sandbox**, vérifiez aussi les adresses Gmail des destinataires, ou demandez la sortie de sandbox (*Production access*).
4. Dans **SMTP settings**, créez des identifiants SMTP et configurez :

```env
SMTP_HOST="email-smtp.eu-west-1.amazonaws.com"
SMTP_PORT="587"
SMTP_SECURE="false"
SMTP_USER="VOTRE_SMTP_USERNAME"
SMTP_PASS="VOTRE_SMTP_PASSWORD"
SMTP_FROM="Ahluu Bi <votre.compte@gmail.com>"
```

---

## 2. Déploiement sur Vercel (rapide & gratuit pour démarrer)

### Étape 1 — Créer une base PostgreSQL managée

Utilisez **Neon** ([neon.tech](https://neon.tech)) ou **Supabase** ([supabase.com](https://supabase.com)) et récupérez votre URL PostgreSQL :

```text
postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require
```

### Étape 2 — Pousser le schéma & initialiser la structure

Depuis votre ordinateur (avec votre URL PostgreSQL dans `DATABASE_URL`) :

```bash
# 1. Créer les tables PostgreSQL
DATABASE_URL="postgresql://..." npm run db:push:pg

# 2. Initialiser les 2 pôles, 5 équipes et 9 canaux (0 fausse donnée)
DATABASE_URL="postgresql://..." npm run db:seed

# 3. Créer votre compte administrateur réel (@gmail.com)
DATABASE_URL="postgresql://..." npm run db:generate:pg
DATABASE_URL="postgresql://..." npm run admin:create -- \
  --email "votre.email@gmail.com" \
  --name "Votre Nom" \
  --pseudo "votre_pseudo" \
  --password "UnMotDePasseTresSolide2026!"
```

Puis régénérez le client local SQLite si vous continuez à développer en local :

```bash
npx prisma generate
```

### Étape 3 — Déployer le dépôt Git sur Vercel

1. Poussez votre projet sur **GitHub** (assurez-vous que `.env` et `prisma/dev.db` ne sont **pas** commités — `.gitignore` les exclut déjà).
2. Allez sur [vercel.com/new](https://vercel.com/new) et importez le dépôt.
3. `vercel.json` est déjà configuré : il exécute automatiquement :
   ```text
   prisma generate --schema=prisma/schema.postgresql.prisma && next build
   ```
4. Ajoutez les **Environment Variables** dans Vercel (*Project Settings → Environment Variables*) :
   - `DATABASE_URL` = URL PostgreSQL (`?sslmode=require`)
   - `NEXT_PUBLIC_APP_URL` = `https://votre-app.vercel.app` (ou votre domaine personnalisé)
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
   - *(Optionnel pour la landing page)* `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_GITHUB_URL`, `NEXT_PUBLIC_YOUTUBE_URL`, `NEXT_PUBLIC_INSTAGRAM_URL`
5. Cliquez sur **Deploy**.

### Étape 4 — Vérifier après déploiement

- Ouvrez `https://votre-app.vercel.app` → écran de démarrage **AhluDev** (3 s) puis redirection automatique vers `/login`.
- Connectez-vous sur `/login` avec votre Gmail administrateur.
- Ouvrez `/admin` → vérifiez le bandeau vert **« Envoi d’emails actif »**, puis envoyez une invitation test vers votre Gmail.

---

## 3. Déploiement sur AWS

### Option A — Simple & économique : AWS Lightsail ou EC2 (Docker Compose)

Cette option conserve les **SSE temps réel natifs**, les **uploads persistants** (via volume Docker) et un coût mensuel prévisible (~5–10 $/mois sur Lightsail).

1. Créez une instance **Ubuntu 24.04** sur **AWS Lightsail** ou **EC2** (2 Go RAM minimum recommandés) et ouvrez les ports `80`, `443` (et `22` pour SSH).
2. Installez Docker & Docker Compose sur le serveur, puis clonez le dépôt :
   ```bash
   git clone <url-de-votre-repo> ahluu-bi
   cd ahluu-bi
   cp .env.example .env
   nano .env
   ```
3. Renseignez dans `.env` :
   - `NEXT_PUBLIC_APP_URL="https://votre-domaine.com"`
   - `SMTP_*` (Gmail SMTP ou AWS SES SMTP)
   - `NEXT_PUBLIC_CONTACT_EMAIL` / liens sociaux (optionnels)
   - **Avec PostgreSQL intégré** (`docker-compose` profile `postgres`) :
     ```env
     PRISMA_SCHEMA="prisma/schema.postgresql.prisma"
     POSTGRES_DB="ahluubi"
     POSTGRES_USER="ahluu"
     POSTGRES_PASSWORD="MOT_DE_PASSE_FORT_POSTGRES"
     DATABASE_URL="postgresql://ahluu:MOT_DE_PASSE_FORT_POSTGRES@postgres:5432/ahluubi"
     ```
   - **Ou avec SQLite persistant** (1 seule instance) : laissez `PRISMA_SCHEMA=prisma/schema.prisma` et `DATABASE_URL="file:./dev.db"`.
4. Lancez les services :
   ```bash
   # Avec PostgreSQL intégré :
   docker compose --profile postgres up -d --build

   # Ou avec SQLite persistant :
   docker compose up -d --build
   ```
5. Initialisez la base et créez votre administrateur (une seule fois) :
   ```bash
   docker compose exec ahluu-bi npx prisma db push --schema=${PRISMA_SCHEMA:-prisma/schema.prisma}
   ```
   Puis, depuis un environnement disposant de Node/tsx (ou en passant `ADMIN_EMAIL` / `ADMIN_PASSWORD` lors d’un seed unique) :
   ```bash
   DATABASE_URL="<votre-DATABASE_URL>" npm run db:seed
   DATABASE_URL="<votre-DATABASE_URL>" npm run admin:create
   ```
6. Placez un reverse proxy **Caddy** ou **Nginx + Certbot** devant `127.0.0.1:3000` pour activer HTTPS automatiquement. Exemple Caddy (`/etc/caddy/Caddyfile`) :
   ```caddy
   votre-domaine.com {
     reverse_proxy 127.0.0.1:3000
   }
   ```

### Option B — Architecture AWS managée (App Runner / ECS Fargate + RDS + SES + S3)

1. **Base de données** : créez une base **Amazon RDS for PostgreSQL** (en sous-réseau privé ou groupe de sécurité restreint).
2. **Image Docker** : construisez et poussez l’image vers **Amazon ECR** avec le schéma PostgreSQL :
   ```bash
   docker build --build-arg PRISMA_SCHEMA=prisma/schema.postgresql.prisma -t ahluu-bi:latest .
   docker tag ahluu-bi:latest <ACCOUNT_ID>.dkr.ecr.<REGION>.amazonaws.com/ahluu-bi:latest
   aws ecr get-login-password --region <REGION> | docker login --username AWS --password-stdin <ACCOUNT_ID>.dkr.ecr.<REGION>.amazonaws.com
   docker push <ACCOUNT_ID>.dkr.ecr.<REGION>.amazonaws.com/ahluu-bi:latest
   ```
3. **Service applicatif** : créez un service **AWS App Runner** (ou **ECS Fargate**) pointant sur cette image, port `3000`, healthcheck HTTP `/login`, et injectez `DATABASE_URL`, `NEXT_PUBLIC_APP_URL`, `SMTP_*` (via **Secrets Manager** / variables d’environnement).
4. **Initialisation RDS** : lancez une fois `npm run db:push:pg`, `npm run db:seed` et `npm run admin:create` avec l’URL RDS.
5. **Emails** : utilisez **AWS SES SMTP** (Option B de la section 1).
6. **Fichiers** : pour des pièces jointes persistantes multi-conteneurs, stockez les gros médias sur **Google Drive** (déjà intégré dans Ahluu Bi) ou connectez un bucket **Amazon S3**.

---

## 4. Checklist sécurité avant ouverture à l’équipe

- [ ] `NEXT_PUBLIC_APP_URL` en **HTTPS** (active automatiquement le flag `Secure` sur le cookie de session `HttpOnly`).
- [ ] Aucun fichier `.env` ni `prisma/dev.db` versionné sur Git.
- [ ] Mot de passe administrateur fort (12+ caractères) et adresse `@gmail.com` réelle.
- [ ] Envoi SMTP testé avec une vraie invitation reçue sur Gmail.
- [ ] Sauvegardes automatiques activées sur Neon / Supabase / RDS / volume Docker.
