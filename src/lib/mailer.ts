import nodemailer, { type Transporter } from "nodemailer";

export interface SendInvitationEmailParams {
  to: string;
  fullName: string;
  inviteUrl: string;
  roleLabel: string;
  poleName?: string | null;
  teamNames?: string[];
  projectName?: string | null;
  projectProfile?: string | null;
  hackathonName?: string | null;
  hackathonTeamName?: string | null;
  invitedByName: string;
  expiresAt: Date;
}

export interface SendEmailResult {
  sent: boolean;
  provider: string | null;
  error: string | null;
}

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim() || "";
  const port = Number(process.env.SMTP_PORT || "587");
  const user = process.env.SMTP_USER?.trim() || "";
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, "") || "";
  const secureEnv = process.env.SMTP_SECURE?.trim().toLowerCase();
  const secure = secureEnv === "true" || port === 465;
  const from = process.env.SMTP_FROM?.trim() || (user ? `Ahluu Bi <${user}>` : "");

  return { host, port, user, pass, secure, from };
}

export function isSmtpConfigured(): boolean {
  const cfg = getSmtpConfig();
  return Boolean(cfg.host && cfg.port && cfg.user && cfg.pass && cfg.from);
}

function getProviderLabel(host: string): string {
  const h = host.toLowerCase();
  if (h.includes("gmail")) return "Gmail SMTP";
  if (h.includes("amazonaws") || h.includes("email-smtp")) return "AWS SES SMTP";
  return host;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createTransporter(): { transporter: Transporter; from: string; provider: string } {
  const cfg = getSmtpConfig();
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  });
  return {
    transporter,
    from: cfg.from,
    provider: getProviderLabel(cfg.host),
  };
}

export async function sendInvitationEmail(
  params: SendInvitationEmailParams
): Promise<SendEmailResult> {
  if (!isSmtpConfigured()) {
    return {
      sent: false,
      provider: null,
      error:
        "SMTP non configuré (variables SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM manquantes).",
    };
  }

  const { transporter, from, provider } = createTransporter();
  const safeName = escapeHtml(params.fullName);
  const safeInvitedBy = escapeHtml(params.invitedByName);
  const safeRole = escapeHtml(params.roleLabel);
  const safePole = params.poleName ? escapeHtml(params.poleName) : "À définir";
  const safeTeams =
    params.teamNames && params.teamNames.length > 0
      ? escapeHtml(params.teamNames.join(", "))
      : "À définir";
  const safeUrl = escapeHtml(params.inviteUrl);
  const expiresLabel = params.expiresAt.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const isHackathonGuest = Boolean(params.hackathonName);
  const isProjectGuest = !isHackathonGuest && Boolean(params.projectName);
  const safeProjectName = params.projectName ? escapeHtml(params.projectName) : "";
  const safeProjectProfile = params.projectProfile ? escapeHtml(params.projectProfile) : "";
  const safeHackathonName = params.hackathonName ? escapeHtml(params.hackathonName) : "";
  const safeHackathonTeam = params.hackathonTeamName ? escapeHtml(params.hackathonTeamName) : "";
  const subject = isHackathonGuest
    ? `Invitation au hackathon « ${params.hackathonName} » (Ahluu Bi)`
    : isProjectGuest
    ? `Invitation à collaborer sur le projet « ${params.projectName} » (Ahluu Bi)`
    : `Invitation à rejoindre Ahluu Bi (AhluDev)`;

  const text = isHackathonGuest
    ? [
        `Bonjour ${params.fullName},`,
        ``,
        `${params.invitedByName} vous invite à rejoindre l'équipe « ${params.hackathonTeamName || "Hackathon"} » pour le hackathon « ${params.hackathonName} » sur Ahluu Bi (AhluDev).`,
        ``,
        `Votre accès sera limité exclusivement à ce hackathon et sera fermé automatiquement dès sa clôture.`,
        ``,
        `Pour activer votre accès (lien unique valable jusqu'au ${expiresLabel}) :`,
        params.inviteUrl,
        ``,
        `Si vous n'attendiez pas cette invitation, vous pouvez ignorer cet email.`,
        ``,
        `— L'équipe AhluDev`,
      ].join("\n")
    : isProjectGuest
    ? [
        `Bonjour ${params.fullName},`,
        ``,
        `${params.invitedByName} vous invite à collaborer sur le projet « ${params.projectName} » sur Ahluu Bi (AhluDev)${params.projectProfile ? ` au poste de ${params.projectProfile}` : ""}.`,
        ``,
        `Rôle : Collaborateur${params.projectProfile ? ` (${params.projectProfile})` : ""}`,
        `Votre accès sera limité exclusivement à ce projet et sera fermé automatiquement dès sa clôture.`,
        ``,
        `Pour activer votre accès (lien unique valable jusqu'au ${expiresLabel}) :`,
        params.inviteUrl,
        ``,
        `Si vous n'attendiez pas cette invitation, vous pouvez ignorer cet email.`,
        ``,
        `— L'équipe AhluDev`,
      ].join("\n")
    : [
        `Bonjour ${params.fullName},`,
        ``,
        `${params.invitedByName} vous invite à rejoindre la plateforme interne Ahluu Bi du collectif AhluDev.`,
        ``,
        `Rôle : ${params.roleLabel}`,
        `Pôle : ${params.poleName || "À définir"}`,
        `Équipe(s) : ${params.teamNames?.join(", ") || "À définir"}`,
        ``,
        `Pour activer votre compte (lien unique valable jusqu'au ${expiresLabel}) :`,
        params.inviteUrl,
        ``,
        `Si vous n'attendiez pas cette invitation, vous pouvez ignorer cet email.`,
        ``,
        `— L'équipe AhluDev`,
      ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:24px;background:#FFF8F0;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#14120F;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;">
      <tr>
        <td style="background:#FFFFFF;border:3px solid #14120F;border-radius:20px;box-shadow:6px 6px 0 #14120F;padding:32px;">
          <div style="margin-bottom:20px;">
            <span style="display:inline-block;background:${isHackathonGuest ? "#FFC93C" : isProjectGuest ? "#EBD9FF" : "#FFC93C"};border:2px solid #14120F;border-radius:999px;padding:6px 14px;font-weight:700;font-size:12px;">
              ${
                isHackathonGuest
                  ? "AhluDev · Invitation Hackathon"
                  : isProjectGuest
                  ? "AhluDev · Collaboration projet"
                  : "AhluDev · Invitation privée"
              }
            </span>
          </div>
          <h1 style="margin:0 0 12px;font-size:26px;line-height:1.15;font-weight:800;color:#14120F;">
            ${
              isHackathonGuest
                ? `Hackathon : ${safeHackathonName}`
                : isProjectGuest
                ? `Collaboration : ${safeProjectName}`
                : `Bienvenue dans Ahluu Bi<span style="color:#FF6B1A;">.</span>`
            }
          </h1>
          <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#14120F;">
            Bonjour <strong>${safeName}</strong>,<br />
            ${
              isHackathonGuest
                ? `<strong>${safeInvitedBy}</strong> vous invite à rejoindre l’équipe <strong>« ${safeHackathonTeam || "Hackathon"} »</strong> pour le hackathon <strong>« ${safeHackathonName} »</strong>.`
                : isProjectGuest
                ? `<strong>${safeInvitedBy}</strong> vous invite à collaborer sur le projet <strong>« ${safeProjectName} »</strong>.`
                : `<strong>${safeInvitedBy}</strong> vous invite à activer votre compte sur la plateforme collaborative interne d’AhluDev.`
            }
          </p>
          <div style="background:#FFF8F0;border:2px solid #14120F;border-radius:14px;padding:16px;margin:20px 0;font-size:14px;line-height:1.6;">
            ${
              isHackathonGuest
                ? `<div><strong>Hackathon :</strong> ${safeHackathonName}</div>
                   ${safeHackathonTeam ? `<div><strong>Équipe :</strong> ${safeHackathonTeam}</div>` : ""}
                   <div><strong>Accès :</strong> Invité externe (uniquement ce hackathon, jusqu’à sa clôture)</div>
                   <div><strong>Validité du lien :</strong> jusqu’au ${escapeHtml(expiresLabel)}</div>`
                : isProjectGuest
                ? `<div><strong>Projet :</strong> ${safeProjectName}</div>
                   <div><strong>Rôle :</strong> Collaborateur${safeProjectProfile ? ` · <strong>Poste :</strong> ${safeProjectProfile}` : ""}</div>
                   <div><strong>Accès :</strong> Invité externe (uniquement ce projet, jusqu’à sa clôture)</div>
                   <div><strong>Validité du lien :</strong> jusqu’au ${escapeHtml(expiresLabel)}</div>`
                : `<div><strong>Rôle :</strong> ${safeRole}</div>
                   <div><strong>Pôle :</strong> ${safePole}</div>
                   <div><strong>Équipe(s) :</strong> ${safeTeams}</div>
                   <div><strong>Validité du lien :</strong> jusqu’au ${escapeHtml(expiresLabel)}</div>`
            }
          </div>
          <p style="margin:24px 0;">
            <a href="${safeUrl}" style="display:inline-block;background:#FF6B1A;color:#14120F;text-decoration:none;font-weight:800;font-size:16px;padding:14px 24px;border:3px solid #14120F;border-radius:14px;box-shadow:4px 4px 0 #14120F;">
              ${
                isHackathonGuest
                  ? "Rejoindre le hackathon"
                  : isProjectGuest
                  ? "Rejoindre le projet"
                  : "Activer mon compte"
              }
            </a>
          </p>
          <p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#5C554C;">
            Si le bouton ne fonctionne pas, copiez-collez ce lien dans votre navigateur :<br />
            <a href="${safeUrl}" style="color:#2D5BFF;word-break:break-all;">${safeUrl}</a>
          </p>
          <hr style="border:none;border-top:2px solid #E6DACB;margin:24px 0 16px;" />
          <p style="margin:0;font-size:12px;color:#5C554C;">
            ${
              isHackathonGuest
                ? "Cet email a été envoyé pour vous donner un accès invité limité à ce hackathon. Si vous n’êtes pas concerné, ignorez simplement ce message."
                : isProjectGuest
                ? "Cet email a été envoyé pour vous donner un accès collaborateur limité à ce projet. Si vous n’êtes pas concerné, ignorez simplement ce message."
                : "Cet email a été envoyé automatiquement pour votre adresse Gmail. Si vous n’êtes pas concerné, ignorez simplement ce message."
            }
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  try {
    await transporter.sendMail({
      from,
      to: params.to,
      subject,
      text,
      html,
    });
    return { sent: true, provider, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue lors de l'envoi SMTP.";
    console.error("SMTP invitation send error:", err);
    return { sent: false, provider, error: message };
  }
}

export interface SendAnnouncementEmailParams {
  recipients: string[];
  title: string;
  content: string;
  authorName: string;
  poleName?: string | null;
  expiresAt?: Date | null;
  replyTo?: string | null;
  appUrl: string;
}

export interface SendNotificationEmailParams {
  recipients: string[];
  badge: string;
  badgeColor?: string;
  title: string;
  content: string;
  ctaLabel?: string;
  metaLine?: string | null;
  replyTo?: string | null;
  appUrl: string;
}

export interface SendBatchEmailResult {
  configured: boolean;
  sent: number;
  failed: number;
  provider: string | null;
  error: string | null;
}

export function resolveAppUrl(linkUrl?: string | null, fallbackOrigin?: string): string {
  const rawBase = (process.env.NEXT_PUBLIC_APP_URL || fallbackOrigin || "https://ahluu-bi.vercel.app").trim();
  let base = "https://ahluu-bi.vercel.app";
  try {
    const parsedBase = new URL(rawBase);
    if (parsedBase.protocol === "http:" || parsedBase.protocol === "https:") {
      base = parsedBase.origin;
    }
  } catch {
    base = "https://ahluu-bi.vercel.app";
  }

  if (!linkUrl) return `${base}/notifications`;
  const trimmed = linkUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
    } catch {
      return `${base}/notifications`;
    }
  }
  if (trimmed.startsWith("/")) return `${base}${trimmed}`;
  return `${base}/${trimmed}`;
}

async function sendBatchedEmail(params: {
  recipients: string[];
  subject: string;
  text: string;
  html: string;
  replyTo?: string | null;
  logLabel: string;
}): Promise<SendBatchEmailResult> {
  const uniqueEmails = Array.from(
    new Set(params.recipients.map((e) => e.trim().toLowerCase()).filter(Boolean))
  );
  if (uniqueEmails.length === 0) {
    return { configured: isSmtpConfigured(), sent: 0, failed: 0, provider: null, error: null };
  }

  if (!isSmtpConfigured()) {
    return {
      configured: false,
      sent: 0,
      failed: uniqueEmails.length,
      provider: null,
      error: "SMTP non configuré.",
    };
  }

  const cfg = getSmtpConfig();
  const { transporter, from, provider } = createTransporter();
  const cleanReplyTo =
    params.replyTo && params.replyTo.trim().toLowerCase() !== cfg.user.toLowerCase()
      ? params.replyTo.trim()
      : undefined;

  let sent = 0;
  let failed = 0;
  let lastError: string | null = null;

  // Single recipient: direct To for natural inbox display.
  if (uniqueEmails.length === 1) {
    try {
      await transporter.sendMail({
        from,
        to: uniqueEmails[0],
        ...(cleanReplyTo ? { replyTo: cleanReplyTo } : {}),
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      sent = 1;
    } catch (err) {
      failed = 1;
      lastError = err instanceof Error ? err.message : "Erreur SMTP lors de l'envoi.";
      console.error(`SMTP ${params.logLabel} send error:`, err);
    }
    return { configured: true, sent, failed, provider, error: lastError };
  }

  // Multiple recipients: BCC batches of 50 so addresses stay private and serverless stays fast.
  for (let i = 0; i < uniqueEmails.length; i += 50) {
    const batch = uniqueEmails.slice(i, i + 50);
    try {
      await transporter.sendMail({
        from,
        to: cfg.user,
        bcc: batch,
        ...(cleanReplyTo ? { replyTo: cleanReplyTo } : {}),
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      sent += batch.length;
    } catch (err) {
      failed += batch.length;
      lastError = err instanceof Error ? err.message : "Erreur SMTP lors de l'envoi.";
      console.error(`SMTP ${params.logLabel} send error:`, err);
    }
  }

  return { configured: true, sent, failed, provider, error: lastError };
}

export async function sendNotificationEmail(
  params: SendNotificationEmailParams
): Promise<SendBatchEmailResult> {
  const safeBadge = escapeHtml(params.badge);
  const safeTitle = escapeHtml(params.title);
  const safeContent = escapeHtml(params.content).replace(/\n/g, "<br />");
  const safeCta = escapeHtml(params.ctaLabel || "Ouvrir Ahluu Bi");
  const safeUrl = escapeHtml(params.appUrl);
  const safeMeta = params.metaLine ? escapeHtml(params.metaLine) : null;
  const badgeColor =
    params.badgeColor && /^#[0-9a-f]{3,8}$/i.test(params.badgeColor)
      ? params.badgeColor
      : "#FFC93C";
  const badgeTextColor = badgeColor.toUpperCase() === "#2D5BFF" ? "#FFFFFF" : "#14120F";

  const subject = `[Ahluu Bi] ${params.badge} : ${params.title}`;
  const text = [
    `${params.badge} — Ahluu Bi`,
    ``,
    params.title,
    ...(params.metaLine ? [params.metaLine] : []),
    ``,
    params.content,
    ``,
    `${params.ctaLabel || "Ouvrir Ahluu Bi"} : ${params.appUrl}`,
    ``,
    `— L'équipe AhluDev`,
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:24px;background:#FFF8F0;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#14120F;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;">
      <tr>
        <td style="background:#FFFFFF;border:3px solid #14120F;border-radius:20px;box-shadow:6px 6px 0 #14120F;padding:32px;">
          <div style="margin-bottom:18px;">
            <span style="display:inline-block;background:${badgeColor};color:${badgeTextColor};border:2px solid #14120F;border-radius:999px;padding:6px 14px;font-weight:700;font-size:12px;">
              AhluDev · ${safeBadge}
            </span>
          </div>
          <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:800;color:#14120F;">
            ${safeTitle}
          </h1>
          ${safeMeta ? `<p style="margin:0 0 16px;font-size:13px;color:#5C554C;">${safeMeta}</p>` : ""}
          <div style="background:#FFF8F0;border:2px solid #14120F;border-radius:14px;padding:18px;margin:0 0 22px;font-size:15px;line-height:1.6;color:#14120F;">
            ${safeContent}
          </div>
          <p style="margin:0 0 16px;">
            <a href="${safeUrl}" style="display:inline-block;background:#FF6B1A;color:#14120F;text-decoration:none;font-weight:800;font-size:15px;padding:12px 22px;border:3px solid #14120F;border-radius:14px;box-shadow:4px 4px 0 #14120F;">
              ${safeCta}
            </a>
          </p>
          <hr style="border:none;border-top:2px solid #E6DACB;margin:22px 0 14px;" />
          <p style="margin:0;font-size:12px;color:#5C554C;">
            Notification envoyée automatiquement depuis Ahluu Bi par l’administration AhluDev.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return sendBatchedEmail({
    recipients: params.recipients,
    subject,
    text,
    html,
    replyTo: params.replyTo,
    logLabel: "notification",
  });
}

export async function sendAnnouncementEmail(
  params: SendAnnouncementEmailParams
): Promise<SendBatchEmailResult> {
  const safeTitle = escapeHtml(params.title);
  const safeContent = escapeHtml(params.content).replace(/\n/g, "<br />");
  const safeAuthor = escapeHtml(params.authorName);
  const safePole = params.poleName ? escapeHtml(params.poleName) : "Toute l’équipe";
  const safeUrl = escapeHtml(params.appUrl);
  const expiresLabel = params.expiresAt
    ? params.expiresAt.toLocaleString("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  const subject = `[Ahluu Bi] Annonce : ${params.title}`;
  const text = [
    `Nouvelle annonce sur Ahluu Bi (${params.poleName || "Toute l'équipe"})`,
    ``,
    `${params.title}`,
    `Publiée par ${params.authorName}`,
    ...(expiresLabel ? [`Visible jusqu'au ${expiresLabel}`] : []),
    ``,
    params.content,
    ``,
    `Consulter sur Ahluu Bi : ${params.appUrl}`,
    ``,
    `— L'équipe AhluDev`,
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:24px;background:#FFF8F0;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#14120F;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;">
      <tr>
        <td style="background:#FFFFFF;border:3px solid #14120F;border-radius:20px;box-shadow:6px 6px 0 #14120F;padding:32px;">
          <div style="margin-bottom:18px;">
            <span style="display:inline-block;background:#FFC93C;border:2px solid #14120F;border-radius:999px;padding:6px 14px;font-weight:700;font-size:12px;">
              AhluDev · Nouvelle annonce · ${safePole}
            </span>
          </div>
          <h1 style="margin:0 0 10px;font-size:24px;line-height:1.2;font-weight:800;color:#14120F;">
            ${safeTitle}
          </h1>
          <p style="margin:0 0 18px;font-size:13px;color:#5C554C;">
            Publiée par <strong style="color:#14120F;">${safeAuthor}</strong>${expiresLabel ? ` · Visible jusqu’au <strong style="color:#14120F;">${escapeHtml(expiresLabel)}</strong>` : ""}
          </p>
          <div style="background:#FFF8F0;border:2px solid #14120F;border-radius:14px;padding:18px;margin:0 0 22px;font-size:15px;line-height:1.6;color:#14120F;">
            ${safeContent}
          </div>
          <p style="margin:0 0 16px;">
            <a href="${safeUrl}" style="display:inline-block;background:#FF6B1A;color:#14120F;text-decoration:none;font-weight:800;font-size:15px;padding:12px 22px;border:3px solid #14120F;border-radius:14px;box-shadow:4px 4px 0 #14120F;">
              Ouvrir Ahluu Bi
            </a>
          </p>
          <hr style="border:none;border-top:2px solid #E6DACB;margin:22px 0 14px;" />
          <p style="margin:0;font-size:12px;color:#5C554C;">
            Vous recevez cet email car une annonce a été publiée sur Ahluu Bi par l’administration AhluDev.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return sendBatchedEmail({
    recipients: params.recipients,
    subject,
    text,
    html,
    replyTo: params.replyTo,
    logLabel: "announcement",
  });
}
