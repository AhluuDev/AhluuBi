import nodemailer, { type Transporter } from "nodemailer";

export interface SendInvitationEmailParams {
  to: string;
  fullName: string;
  inviteUrl: string;
  roleLabel: string;
  poleName?: string | null;
  teamNames?: string[];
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

  const subject = `Invitation à rejoindre Ahluu Bi (AhluDev)`;

  const text = [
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
    <title>${subject}</title>
  </head>
  <body style="margin:0;padding:24px;background:#FFF8F0;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#14120F;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;">
      <tr>
        <td style="background:#FFFFFF;border:3px solid #14120F;border-radius:20px;box-shadow:6px 6px 0 #14120F;padding:32px;">
          <div style="margin-bottom:20px;">
            <span style="display:inline-block;background:#FFC93C;border:2px solid #14120F;border-radius:999px;padding:6px 14px;font-weight:700;font-size:12px;">
              AhluDev · Invitation privée
            </span>
          </div>
          <h1 style="margin:0 0 12px;font-size:28px;line-height:1.15;font-weight:800;color:#14120F;">
            Bienvenue dans Ahluu Bi<span style="color:#FF6B1A;">.</span>
          </h1>
          <p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#14120F;">
            Bonjour <strong>${safeName}</strong>,<br />
            <strong>${safeInvitedBy}</strong> vous invite à activer votre compte sur la plateforme collaborative interne d’AhluDev.
          </p>
          <div style="background:#FFF8F0;border:2px solid #14120F;border-radius:14px;padding:16px;margin:20px 0;font-size:14px;line-height:1.6;">
            <div><strong>Rôle :</strong> ${safeRole}</div>
            <div><strong>Pôle :</strong> ${safePole}</div>
            <div><strong>Équipe(s) :</strong> ${safeTeams}</div>
            <div><strong>Validité du lien :</strong> jusqu’au ${escapeHtml(expiresLabel)}</div>
          </div>
          <p style="margin:24px 0;">
            <a href="${safeUrl}" style="display:inline-block;background:#FF6B1A;color:#14120F;text-decoration:none;font-weight:800;font-size:16px;padding:14px 24px;border:3px solid #14120F;border-radius:14px;box-shadow:4px 4px 0 #14120F;">
              Activer mon compte
            </a>
          </p>
          <p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#5C554C;">
            Si le bouton ne fonctionne pas, copiez-collez ce lien dans votre navigateur :<br />
            <a href="${safeUrl}" style="color:#2D5BFF;word-break:break-all;">${safeUrl}</a>
          </p>
          <hr style="border:none;border-top:2px solid #E6DACB;margin:24px 0 16px;" />
          <p style="margin:0;font-size:12px;color:#5C554C;">
            Cet email a été envoyé automatiquement pour votre adresse Gmail. Si vous n’êtes pas concerné, ignorez simplement ce message.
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
