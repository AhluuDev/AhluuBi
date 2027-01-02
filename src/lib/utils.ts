import { clsx, type ClassValue } from "clsx";
import { format, formatDistanceToNow, isToday, isTomorrow, isYesterday } from "date-fns";
import { fr } from "date-fns/locale";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function safeJsonParse<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getFirstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || fullName;
}

export function formatShortDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "—";
  return format(d, "EEE d MMM", { locale: fr }).replace(/\./g, "") + ".";
}

export function formatDayMonth(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "—";
  return format(d, "d MMM", { locale: fr });
}

export function formatFullDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "—";
  return format(d, "d MMMM yyyy", { locale: fr });
}

export function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "—";
  return format(d, "EEE d MMM, HH 'h' mm", { locale: fr }).replace(" 00", "");
}

export function formatRelative(date: string | Date | null | undefined): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "";
  return formatDistanceToNow(d, { addSuffix: true, locale: fr });
}

export function formatChatTime(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "";
  if (isToday(d)) return format(d, "HH:mm");
  if (isYesterday(d)) return `Hier ${format(d, "HH:mm")}`;
  if (isTomorrow(d)) return `Demain ${format(d, "HH:mm")}`;
  return format(d, "d MMM HH:mm", { locale: fr });
}

export function computeProgress(tasks: { status: string }[]): number {
  if (!tasks.length) return 0;
  const weights: Record<string, number> = {
    A_FAIRE: 0,
    EN_COURS: 0.45,
    EN_REVISION: 0.8,
    TERMINEE: 1,
  };
  const sum = tasks.reduce((acc, t) => acc + (weights[t.status] ?? 0), 0);
  return Math.round((sum / tasks.length) * 100);
}

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrateur",
  COORDINATEUR: "Coordinateur",
  MEMBRE: "Membre",
  EXTERNE: "Invité externe",
};

export const PROJECT_DESCRIPTION_MAX_LENGTH = 250;

export function truncateProjectDescription(raw: string | null | undefined): string {
  if (!raw) return "";
  const compact = raw.replace(/\s+/g, " ").trim();
  if (compact.length <= PROJECT_DESCRIPTION_MAX_LENGTH) return compact;
  return `${compact.slice(0, PROJECT_DESCRIPTION_MAX_LENGTH - 1).trimEnd()}…`;
}

export const PROJECT_CATEGORY_LABELS: Record<string, string> = {
  DEVELOPPEMENT: "Développement",
  AUDIOVISUEL: "Audiovisuel",
  CLIENT: "Client",
  INTERNE: "Interne",
  COLLABORATION: "Collaboration",
};

export function getLeadRoleForCategory(category: string): string {
  if (category === "DEVELOPPEMENT" || category === "COLLABORATION") return "SCRUM_MASTER";
  if (category === "AUDIOVISUEL") return "CHEF_VIDEO";
  return "RESPONSABLE";
}

export const PROJECT_STATUS_LABELS: Record<string, string> = {
  EN_PREPARATION: "En préparation",
  EN_COURS: "En cours",
  EN_REVISION: "En révision",
  DEPLOIEMENT: "Déploiement",
  TERMINE: "Terminé",
  CLOTURE: "Clôturé",
};

export const PROJECT_ROLE_LABELS: Record<string, string> = {
  SCRUM_MASTER: "Scrum Master",
  CHEF_VIDEO: "Chef de vidéo",
  RESPONSABLE: "Responsable",
  COLLABORATEUR: "Collaborateur",
  OBSERVATEUR: "Observateur",
};

export function getProjectLeadLabel(category?: string | null): string {
  if (category === "AUDIOVISUEL") return "Chef de vidéo";
  if (category === "DEVELOPPEMENT") return "Scrum Master";
  return "Responsable";
}

export const TASK_STATUS_LABELS: Record<string, string> = {
  A_FAIRE: "À faire",
  EN_COURS: "En cours",
  EN_REVISION: "En révision",
  TERMINEE: "Terminée",
};

export const TASK_PRIORITY_LABELS: Record<string, string> = {
  HAUTE: "Haute",
  MOYENNE: "Moyenne",
  BASSE: "Basse",
};

export const VIDEO_STAGES = [
  { key: "IDEE", label: "Idée" },
  { key: "PREPARATION", label: "Préparation" },
  { key: "TOURNAGE", label: "Tournage" },
  { key: "MONTAGE", label: "Montage" },
  { key: "RELECTURE", label: "Relecture" },
  { key: "VALIDEE", label: "Validée" },
  { key: "PUBLIEE", label: "Publiée" },
] as const;

export const IDEA_STATUS_LABELS: Record<string, string> = {
  OUVERTE: "Ouverte",
  RETENUE: "Retenue",
  REFUSEE: "Refusée",
  TRANSFORMEE: "Transformée",
};

export const CLIENT_STATUS_LABELS: Record<string, string> = {
  PROSPECT: "Prospect",
  ACTIF: "Client actif",
  ANCIEN: "Ancien client",
};

export const SOCIAL_PLATFORM_LABELS: Record<string, string> = {
  INSTAGRAM: "Instagram",
  TIKTOK: "TikTok",
  YOUTUBE: "YouTube",
  LINKEDIN: "LinkedIn",
  X_TWITTER: "X / Twitter",
  FACEBOOK: "Facebook",
  GITHUB: "GitHub",
};

export const POST_STATUS_LABELS: Record<string, string> = {
  IDEE: "Idée",
  BROUILLON: "Brouillon",
  PLANIFIE: "Planifié",
  PUBLIE: "Publié",
};

export function extractMentions(text: string): string[] {
  const matches = text.match(/@([a-zA-Z0-9_.-]+)/g) || [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase())));
}

export function isValidSafeUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return url.startsWith("/");
  }
}

export function getGoogleDriveEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const fileMatch = url.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  if (fileMatch) return `https://drive.google.com/file/d/${fileMatch[1]}/preview`;
  const folderMatch = url.match(/drive\.google\.com\/drive\/folders\/([^/?]+)/);
  if (folderMatch) return `https://drive.google.com/embeddedfolderview?id=${folderMatch[1]}#grid`;
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&?/]+)/);
  if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}`;
  return null;
}

export const AVATAR_COLORS = [
  "#FFC93C",
  "#FF6A1A",
  "#2F5BFF",
  "#DDE5FF",
  "#FFDFC7",
  "#D9FBE5",
  "#EBD9FF",
  "#C2104F",
  "#14120F",
];
