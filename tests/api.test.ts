/**
 * Suite de tests d'intégration API & sécurité (end-to-end) pour Ahluu Bi.
 * Autonome : crée des comptes @gmail.com temporaires et nettoie la base à la fin.
 *
 * Recommandé : exécutez sur une base de test isolée (ex: DATABASE_URL="file:./test.db")
 * ou laissez le nettoyage automatique supprimer les entités créées.
 */

import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL || "http://localhost:3000";
const prisma = new PrismaClient();

function assert(cond: unknown, msg: string) {
  if (!cond) {
    throw new Error(`❌ ÉCHEC: ${msg}`);
  }
}

class Client {
  cookie = "";
  async req(path: string, init: RequestInit = {}) {
    const headers: Record<string, string> = {
      ...(init.headers as Record<string, string>),
    };
    if (init.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    if (this.cookie) {
      headers["Cookie"] = this.cookie;
    }
    const res = await fetch(`${BASE}${path}`, { ...init, headers });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) {
      const pair = setCookie.split(";")[0];
      if (pair.startsWith("ahluu_session=")) {
        this.cookie = pair;
      }
    }
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {
      // non-json response
    }
    return { status: res.status, json, text };
  }
  async login(email: string, password: string) {
    return this.req("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  }
}

async function run() {
  console.log(`🧪 Exécution des tests E2E API sur ${BASE}...\n`);
  const stamp = Date.now();
  const testPass = `TestPass!${stamp}`;
  const hash = await bcrypt.hash(testPass, 10);

  const createdUserIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdIdeaIds: string[] = [];
  const createdInvitationEmails: string[] = [];

  try {
    // Prepare isolated structure lookups
    const poleDev = await prisma.pole.findUnique({
      where: { slug: "dev" },
      include: { teams: true },
    });
    const poleAV = await prisma.pole.findUnique({
      where: { slug: "audiovisuel" },
      include: { teams: true },
    });
    assert(poleDev && poleAV, "Pôles permanents absents : exécutez `npm run db:seed` d'abord.");

    const adminEmail = `e2e.admin.${stamp}@gmail.com`;
    const memberEmail = `e2e.member.${stamp}@gmail.com`;
    const cmEmail = `e2e.cm.${stamp}@gmail.com`;
    const clientEmail = `e2e.client.${stamp}@gmail.com`;
    const inviteEmail = `e2e.invite.${stamp}@gmail.com`;
    createdInvitationEmails.push(inviteEmail);

    const adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: hash,
        fullName: "Admin E2E",
        pseudo: `e2e_admin_${stamp}`,
        role: "ADMIN",
        status: "ACTIF",
        isCommunityManager: true,
        isClientManager: true,
        poleId: poleDev!.id,
        teams: { create: [{ teamId: poleDev!.teams[0].id }] },
      },
    });
    const memberUser = await prisma.user.create({
      data: {
        email: memberEmail,
        passwordHash: hash,
        fullName: "Membre E2E",
        pseudo: `e2e_member_${stamp}`,
        role: "MEMBRE",
        status: "ACTIF",
        poleId: poleDev!.id,
        teams: { create: [{ teamId: poleDev!.teams[0].id }] },
      },
    });
    const cmUser = await prisma.user.create({
      data: {
        email: cmEmail,
        passwordHash: hash,
        fullName: "CM E2E",
        pseudo: `e2e_cm_${stamp}`,
        role: "COORDINATEUR",
        status: "ACTIF",
        isCommunityManager: true,
        poleId: poleAV!.id,
        teams: { create: [{ teamId: poleAV!.teams[0].id }] },
      },
    });
    const clientUser = await prisma.user.create({
      data: {
        email: clientEmail,
        passwordHash: hash,
        fullName: "ClientMgr E2E",
        pseudo: `e2e_client_${stamp}`,
        role: "MEMBRE",
        status: "ACTIF",
        isClientManager: true,
        poleId: poleDev!.id,
        teams: { create: [{ teamId: poleDev!.teams[0].id }] },
      },
    });
    createdUserIds.push(adminUser.id, memberUser.id, cmUser.id, clientUser.id);

    // 1. Splash screen on / when unauthenticated (AhluDev 3s -> /login, minimal logo + loading bar)
    const anon = new Client();
    const rHome = await anon.req("/");
    assert(rHome.status === 200, `Accueil / doit répondre 200 (reçu ${rHome.status})`);
    assert(
      rHome.text.includes("Ahlu") &&
        rHome.text.includes("Dev") &&
        rHome.text.includes('role="progressbar"') &&
        !rHome.text.includes("On code."),
      "Écran de démarrage minimal AhluDev invalide sur /"
    );
    const rWelcome = await anon.req("/welcome");
    assert(rWelcome.status === 404, `/welcome doit retourner 404 (reçu ${rWelcome.status})`);
    console.log("✅ 1. Écran de démarrage minimal AhluDev (3s -> /login) & suppression de /welcome (404)");

    // 2. Forgot-password route must be removed (404)
    const rForgot = await anon.req("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ email: adminEmail }),
    });
    assert(rForgot.status === 404, `reset-password doit retourner 404 (reçu ${rForgot.status})`);
    console.log("✅ 2. Route mot de passe oublié bien supprimée (404)");

    // 3. Unauthenticated API access must fail with 401
    const rAnon = await anon.req("/api/dashboard");
    assert(rAnon.status === 401, `Dashboard anonyme doit retourner 401 (reçu ${rAnon.status})`);
    const rAnonStream = await anon.req("/api/messages/stream");
    assert(rAnonStream.status === 401, `Stream SSE anonyme doit retourner 401 (reçu ${rAnonStream.status})`);
    console.log("✅ 3. Blocage d'accès anonyme (401)");

    // 4. Non-Gmail addresses must be rejected on login (400)
    const nonGmail = new Client();
    const rNonGmail = await nonGmail.login("test@example.com", testPass);
    assert(rNonGmail.status === 400, `Email non-Gmail doit retourner 400 (reçu ${rNonGmail.status})`);
    console.log("✅ 4. Rejet des adresses non-Gmail à la connexion (400)");

    // 5. Admin login & invalid password check
    const admin = new Client();
    const rLogin = await admin.login(adminEmail, testPass);
    assert(rLogin.status === 200, `Login Admin échoué (${rLogin.status})`);
    const bad = new Client();
    const rBad = await bad.login(adminEmail, "wrong-password");
    assert(rBad.status === 401, "Mauvais mot de passe doit retourner 401");
    console.log("✅ 5. Authentification Gmail Admin & rejet mauvais mot de passe (401)");

    // 6. Authenticated / renders dashboard (not splash screen)
    const rDashHtml = await admin.req("/");
    assert(rDashHtml.status === 200 && !rDashHtml.text.includes('role="progressbar"'), "Connecté, / doit charger le tableau de bord");
    const rDash = await admin.req("/api/dashboard");
    assert(rDash.status === 200, "API dashboard admin accessible");
    console.log("✅ 6. Bascule / (splash -> dashboard) validée");

    // 7. Reserved spaces isolation
    const member = new Client();
    await member.login(memberEmail, testPass);
    assert((await member.req("/api/community")).status === 403, "Membre standard refusé sur CM");
    assert((await member.req("/api/clients")).status === 403, "Membre standard refusé sur Clients");
    assert((await member.req("/api/admin/stats")).status === 403, "Membre standard refusé sur Admin");

    const cm = new Client();
    await cm.login(cmEmail, testPass);
    assert((await cm.req("/api/community")).status === 200, "CM autorisé sur CM");
    assert((await cm.req("/api/clients")).status === 403, "CM refusé sur Clients");

    const clientMgr = new Client();
    await clientMgr.login(clientEmail, testPass);
    assert((await clientMgr.req("/api/clients")).status === 200, "ClientMgr autorisé sur Clients");
    assert((await clientMgr.req("/api/community")).status === 403, "ClientMgr refusé sur CM");

    // Server-side themed 404 guards on reserved pages
    const anonAdminPage = await anon.req("/admin");
    assert(anonAdminPage.status === 404 && anonAdminPage.text.includes("Page introuvable"), "Anonyme sur /admin doit voir la 404");
    const memAdminPage = await member.req("/admin");
    assert(memAdminPage.status === 404 && memAdminPage.text.includes("Page introuvable"), "Membre sur /admin doit voir la 404");
    assert((await member.req("/community")).status === 404, "Membre sur /community doit voir la 404");
    assert((await member.req("/clients")).status === 404, "Membre sur /clients doit voir la 404");
    assert((await cm.req("/clients")).status === 404, "CM sur /clients doit voir la 404");
    assert((await clientMgr.req("/community")).status === 404, "ClientMgr sur /community doit voir la 404");
    assert((await admin.req("/admin")).status === 200, "Admin sur /admin doit recevoir 200");
    assert((await cm.req("/community")).status === 200, "CM sur /community doit recevoir 200");
    assert((await clientMgr.req("/clients")).status === 200, "ClientMgr sur /clients doit recevoir 200");
    const rUnknown = await anon.req("/route-qui-nexiste-pas");
    assert(rUnknown.status === 404 && rUnknown.text.includes("Page introuvable"), "Route inconnue doit afficher la 404");
    console.log("✅ 7. Isolation stricte des espaces réservés (API 403 + pages 404 personnalisée)");

    // 8. Private project visibility & SSE private channel guard (+ 250-char essential description limit)
    const rTooLongDesc = await admin.req("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        name: `Projet Trop Long ${stamp}`,
        description: "x".repeat(251),
        category: "DEVELOPPEMENT",
      }),
    });
    assert(rTooLongDesc.status === 400, "Une description de projet > 250 caractères doit retourner 400");

    const rProj = await admin.req("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        name: `Projet Privé E2E ${stamp}`,
        description: "Test confidentialité",
        category: "AUDIOVISUEL",
        leadId: adminUser.id,
        memberIds: [cmUser.id],
      }),
    });
    assert(rProj.status === 201, `Création projet privé échouée (${rProj.status})`);
    const projectId = (rProj.json.project as { id: string }).id;
    createdProjectIds.push(projectId);
    assert((await member.req(`/api/projects/${projectId}`)).status === 403, "Membre hors projet doit recevoir 403");
    assert((await member.req(`/projects/${projectId}`)).status === 404, "Membre hors projet doit voir la 404 sur /projects/[id]");
    assert((await admin.req(`/projects/${projectId}`)).status === 200, "Admin doit accéder à /projects/[id]");
    const projChannel = await prisma.channel.findUnique({ where: { projectId } });
    if (projChannel) {
      assert(
        (await member.req(`/api/messages/stream?channelId=${projChannel.id}`)).status === 403,
        "Membre hors projet ne doit pas s'abonner au stream SSE du projet"
      );
    }
    console.log("✅ 8. Confidentialité des projets privés et flux SSE validés");

    // 9. CRUD task
    const rTask = await admin.req("/api/tasks", {
      method: "POST",
      body: JSON.stringify({ title: "Tâche E2E", priority: "HAUTE", status: "A_FAIRE", projectId }),
    });
    assert(rTask.status === 201, "Création tâche échouée");
    const taskId = (rTask.json.task as { id: string }).id;
    assert(
      (await admin.req(`/api/tasks/${taskId}`, { method: "PATCH", body: JSON.stringify({ status: "TERMINEE" }) }))
        .status === 200,
      "Mise à jour statut tâche échouée"
    );
    assert((await admin.req(`/api/tasks/${taskId}`, { method: "DELETE" })).status === 200, "Suppression tâche échouée");
    console.log("✅ 9. Cycle CRUD tâches validé");

    // 10. Idea create + vote toggle + comments (POST/GET/PATCH/DELETE + count)
    const rIdeaCreate = await admin.req("/api/ideas", {
      method: "POST",
      body: JSON.stringify({ title: `Idée E2E ${stamp}`, description: "Description de test idée" }),
    });
    assert(rIdeaCreate.status === 201, "Création idée échouée");
    const ideaId = (rIdeaCreate.json.idea as { id: string }).id;
    createdIdeaIds.push(ideaId);
    const rVote = await member.req("/api/ideas", {
      method: "PATCH",
      body: JSON.stringify({ ideaId, toggleVote: true }),
    });
    assert(rVote.status === 200 && rVote.json.hasVoted === true, "Vote idée échoué");

    const rIdeaComment = await member.req("/api/comments", {
      method: "POST",
      body: JSON.stringify({
        targetType: "IDEA",
        targetId: ideaId,
        content: "Super idée pour le prochain sprint !",
      }),
    });
    assert(rIdeaComment.status === 201, `Commentaire idée échoué (${rIdeaComment.status})`);
    const ideaCommentId = (rIdeaComment.json.comment as { id: string }).id;

    const rIdeaList = await member.req("/api/ideas");
    const listedIdea = (rIdeaList.json.ideas as { id: string; commentCount: number }[]).find(
      (i) => i.id === ideaId
    );
    assert(listedIdea?.commentCount === 1, "Le compteur commentCount de l'idée doit valoir 1");

    const rGetIdeaComments = await member.req(`/api/comments?targetType=IDEA&targetId=${ideaId}`);
    assert(
      rGetIdeaComments.status === 200 &&
        (rGetIdeaComments.json.comments as unknown[]).length === 1,
      "Lecture des commentaires de l'idée échouée"
    );

    const rForbiddenCommentEdit = await cm.req("/api/comments", {
      method: "PATCH",
      body: JSON.stringify({ id: ideaCommentId, content: "Tentative non autorisée" }),
    });
    assert(rForbiddenCommentEdit.status === 403, "Un autre membre non-admin ne doit pas modifier le commentaire");

    const rEditIdeaComment = await member.req("/api/comments", {
      method: "PATCH",
      body: JSON.stringify({ id: ideaCommentId, content: "Super idée (modifiée) !" }),
    });
    assert(
      rEditIdeaComment.status === 200 &&
        (rEditIdeaComment.json.comment as { content: string }).content === "Super idée (modifiée) !",
      "Modification du commentaire par son auteur échouée"
    );

    const rDelIdeaComment = await member.req(`/api/comments?id=${ideaCommentId}`, {
      method: "DELETE",
    });
    assert(rDelIdeaComment.status === 200, "Suppression du commentaire par son auteur échouée");

    // Seul le créateur de l'idée ou l'admin peut transformer une idée en projet (un coordinateur tiers doit recevoir 403)
    const rCmTransformForbidden = await cm.req("/api/ideas", {
      method: "PATCH",
      body: JSON.stringify({ ideaId, transformToProject: true }),
    });
    assert(
      rCmTransformForbidden.status === 403,
      "Un coordinateur qui n'est pas l'auteur de l'idée ne doit pas pouvoir la transformer en projet (403)"
    );

    const rMemberIdea = await member.req("/api/ideas", {
      method: "POST",
      body: JSON.stringify({
        title: `Idée Membre ${stamp}`,
        description: "Idée créée par un membre standard",
      }),
    });
    assert(rMemberIdea.status === 201, "Création idée par membre échouée");
    const memberIdeaId = (rMemberIdea.json.idea as { id: string }).id;
    createdIdeaIds.push(memberIdeaId);

    const rAuthorTransform = await member.req("/api/ideas", {
      method: "PATCH",
      body: JSON.stringify({ ideaId: memberIdeaId, transformToProject: true }),
    });
    assert(
      rAuthorTransform.status === 200 && Boolean((rAuthorTransform.json.project as { id?: string })?.id),
      "Le créateur de l'idée doit pouvoir la transformer en projet"
    );
    createdProjectIds.push((rAuthorTransform.json.project as { id: string }).id);

    console.log("✅ 10. Boîte à idées (création, vote, commentaires CRUD & transformation réservée auteur/admin) validée");

    // 11. Invitations: reject non-Gmail, create Gmail, verify public token, resend (PATCH), revoke (DELETE)
    const rBadInv = await admin.req("/api/invitations", {
      method: "POST",
      body: JSON.stringify({
        fullName: "Invalide",
        email: "perso@example.org",
        role: "MEMBRE",
        poleId: poleDev!.id,
        teamIds: [poleDev!.teams[0].id],
      }),
    });
    assert(rBadInv.status === 400, "Invitation non-Gmail doit retourner 400");

    const rInv = await admin.req("/api/invitations", {
      method: "POST",
      body: JSON.stringify({
        fullName: "Invité E2E",
        email: inviteEmail,
        role: "MEMBRE",
        poleIds: [poleDev!.id, poleAV!.id],
        teamIds: [poleDev!.teams[0].id],
      }),
    });
    assert(rInv.status === 201 && typeof rInv.json.inviteUrl === "string", "Création invitation Gmail multi-pôles échouée");
    assert(
      Array.isArray((rInv.json.invitation as { poles?: unknown[] }).poles) &&
        (rInv.json.invitation as { poles: unknown[] }).poles.length === 2,
      "Invitation multi-pôles doit retourner les 2 pôles"
    );
    assert(typeof rInv.json.emailSent === "boolean", "Statut emailSent manquant dans la réponse invitation");
    const inviteId = (rInv.json.invitation as { id: string }).id;
    const token1 = (rInv.json.inviteUrl as string).split("/invite/")[1];
    const rCheck1 = await anon.req(`/api/invitations?token=${token1}`);
    assert(
      rCheck1.status === 200 &&
        ((rCheck1.json.invitation as { poles?: unknown[] }).poles?.length || 0) === 2,
      "Vérification token 1 (2 pôles) échouée"
    );

    const rResend = await admin.req("/api/invitations", {
      method: "PATCH",
      body: JSON.stringify({ id: inviteId }),
    });
    assert(rResend.status === 200 && typeof rResend.json.inviteUrl === "string", "Renvoi invitation (PATCH) échoué");
    const token2 = (rResend.json.inviteUrl as string).split("/invite/")[1];
    assert((await anon.req(`/api/invitations?token=${token1}`)).status === 404, "Ancien token doit être invalidé");
    assert((await anon.req(`/api/invitations?token=${token2}`)).status === 200, "Nouveau token doit être valide");

    assert(
      (await admin.req(`/api/invitations?id=${inviteId}`, { method: "DELETE" })).status === 200,
      "Révocation invitation (DELETE) échouée"
    );
    console.log("✅ 11. Invitations Gmail multi-pôles (rejet non-Gmail, création, renvoi, révocation) validées");

    // 11b. Assign member to BOTH poles & verify directory filtering on both poles
    const rAssignBoth = await admin.req("/api/members", {
      method: "PATCH",
      body: JSON.stringify({ id: memberUser.id, poleIds: [poleDev!.id, poleAV!.id] }),
    });
    assert(rAssignBoth.status === 200, "Affectation 2 pôles sur membre échouée");
    assert(
      ((rAssignBoth.json.member as { poles?: unknown[] }).poles?.length || 0) === 2,
      "Le membre doit appartenir aux 2 pôles"
    );
    const rInDev = await admin.req(`/api/members?poleId=${poleDev!.id}`);
    const rInAV = await admin.req(`/api/members?poleId=${poleAV!.id}`);
    assert(
      (rInDev.json.members as { id: string }[]).some((m) => m.id === memberUser.id) &&
        (rInAV.json.members as { id: string }[]).some((m) => m.id === memberUser.id),
      "Le membre bi-pôle doit apparaître dans les filtres Dev ET Audiovisuel"
    );
    console.log("✅ 11b. Affectation & filtrage annuaire sur 2 pôles simultanés validés");

    // 11c. Full admin edit of member (fullName, pseudo, email, teamIds, bio, skills, validation)
    const badEmailEdit = await admin.req("/api/members", {
      method: "PATCH",
      body: JSON.stringify({ id: memberUser.id, email: "invalide@example.com" }),
    });
    assert(badEmailEdit.status === 400, "Modification email non-Gmail doit retourner 400");

    const dupEmailEdit = await admin.req("/api/members", {
      method: "PATCH",
      body: JSON.stringify({ id: memberUser.id, email: adminEmail }),
    });
    assert(dupEmailEdit.status === 409, "Modification email déjà pris doit retourner 409");

    const editedEmail = `e2e.edited.${stamp}@gmail.com`;
    const editedPseudo = `e2e_edited_${stamp}`;
    const rEditMember = await admin.req("/api/members", {
      method: "PATCH",
      body: JSON.stringify({
        id: memberUser.id,
        fullName: "Membre Modifié E2E",
        pseudo: editedPseudo,
        email: editedEmail,
        poleIds: [poleDev!.id, poleAV!.id],
        teamIds: [poleDev!.teams[0].id, poleAV!.teams[0].id],
        bio: "Bio éditée par admin",
        skills: ["Next.js", "Montage"],
      }),
    });
    assert(
      rEditMember.status === 200 &&
        (rEditMember.json.member as { fullName: string; email: string; pseudo: string; teams: unknown[]; poles: unknown[] }).fullName === "Membre Modifié E2E" &&
        (rEditMember.json.member as { email: string }).email === editedEmail &&
        (rEditMember.json.member as { pseudo: string }).pseudo === editedPseudo &&
        (rEditMember.json.member as { teams: unknown[] }).teams.length === 2 &&
        (rEditMember.json.member as { poles: unknown[] }).poles.length === 2,
      "Modification complète d'un utilisateur par l'admin échouée"
    );
    console.log("✅ 11c. Modification complète d'un utilisateur par l'admin validée");

    // 12. Messaging send & delete in #general
    const rChannels = await admin.req("/api/channels");
    const general = (rChannels.json.channels as { id: string; slug: string }[]).find((c) => c.slug === "general");
    assert(!!general, "Canal #general introuvable");
    const rMsg = await admin.req("/api/messages", {
      method: "POST",
      body: JSON.stringify({ channelId: general!.id, content: "Message E2E" }),
    });
    assert(rMsg.status === 201, "Envoi message échoué");
    const msgId = (rMsg.json.message as { id: string }).id;
    assert((await admin.req(`/api/messages?id=${msgId}`, { method: "DELETE" })).status === 200, "Suppression message échouée");
    console.log("✅ 12. Messagerie (envoi & suppression) validée");

    // 13. Global search
    const rSearch = await admin.req(`/api/search?q=Admin%20E2E`);
    assert(rSearch.status === 200 && (rSearch.json.members as unknown[]).length >= 1, "Recherche globale échouée");
    console.log("✅ 13. Recherche globale multi-entités validée");

    console.log("\n🎉 TOUS LES 13 TESTS E2E API, LANDING PAGE, GMAIL & SÉCURITÉ ONT RÉUSSI !");
  } finally {
    // Cleanup all test artifacts cleanly
    if (createdProjectIds.length) {
      await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } }).catch(() => {});
    }
    if (createdIdeaIds.length) {
      await prisma.comment.deleteMany({ where: { targetType: "IDEA", targetId: { in: createdIdeaIds } } }).catch(() => {});
      await prisma.idea.deleteMany({ where: { id: { in: createdIdeaIds } } }).catch(() => {});
    }
    if (createdInvitationEmails.length) {
      await prisma.invitation.deleteMany({ where: { email: { in: createdInvitationEmails } } }).catch(() => {});
    }
    if (createdUserIds.length) {
      await prisma.activityLog.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
      await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
