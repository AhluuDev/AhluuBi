export type SocialPlatform =
  | "INSTAGRAM"
  | "TIKTOK"
  | "YOUTUBE"
  | "LINKEDIN"
  | "X_TWITTER"
  | "FACEBOOK"
  | "GITHUB";

export interface ParsedSocialUrl {
  url: string;
  platform: SocialPlatform;
  handle: string;
  displayName: string;
  lookupKey: string;
}

export interface SocialSyncResult {
  synced: boolean;
  followersCount?: number;
  displayName?: string;
  handle?: string;
  platform?: SocialPlatform;
  source?: string;
  reason?: string;
}

const RESERVED_GITHUB_SEGMENTS = new Set([
  "explore",
  "features",
  "topics",
  "trending",
  "collections",
  "sponsors",
  "marketplace",
  "pricing",
  "settings",
  "login",
  "signup",
  "about",
  "search",
]);

const PLATFORM_NAMES: Record<SocialPlatform, string> = {
  INSTAGRAM: "Instagram",
  TIKTOK: "TikTok",
  YOUTUBE: "YouTube",
  LINKEDIN: "LinkedIn",
  X_TWITTER: "X (Twitter)",
  FACEBOOK: "Facebook",
  GITHUB: "GitHub",
};

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);

const PLATFORM_ALLOWED_HOSTS: Record<SocialPlatform, Set<string>> = {
  GITHUB: new Set(["github.com", "www.github.com", "api.github.com"]),
  YOUTUBE: YOUTUBE_HOSTS,
  INSTAGRAM: new Set(["instagram.com", "www.instagram.com", "m.instagram.com"]),
  TIKTOK: new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com"]),
  LINKEDIN: new Set(["linkedin.com", "www.linkedin.com", "m.linkedin.com"]),
  X_TWITTER: new Set(["x.com", "www.x.com", "twitter.com", "www.twitter.com"]),
  FACEBOOK: new Set(["facebook.com", "www.facebook.com", "m.facebook.com", "fb.com"]),
};

const OG_USER_AGENT =
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function extractAllMetaContents(html: string, names: string[]): string[] {
  const results: string[] = [];
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["']`,
      "i"
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["']`,
      "i"
    );
    const m = html.match(re1) || html.match(re2);
    if (m?.[1]) {
      const decoded = decodeHtmlEntities(m[1]).trim();
      if (decoded) results.push(decoded);
    }
  }
  return results;
}

function extractMetaContent(html: string, names: string[]): string | null {
  return extractAllMetaContents(html, names)[0] || null;
}

export function normalizeSocialUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    parsed.protocol = "https:";
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isPlatformAutoSyncSupported(platform: string): boolean {
  return platform !== "X_TWITTER";
}

export function parseSocialUrl(rawUrl: string): ParsedSocialUrl | null {
  const normalized = normalizeSocialUrl(rawUrl);
  if (!normalized) return null;

  let u: URL;
  try {
    u = new URL(normalized);
  } catch {
    return null;
  }

  const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  const parts = u.pathname
    .split("/")
    .map((p) => decodeURIComponent(p.trim()))
    .filter(Boolean);

  if (host === "github.com") {
    let login = parts[0] || "";
    if (login.toLowerCase() === "orgs" && parts[1]) {
      login = parts[1];
    }
    if (!login || RESERVED_GITHUB_SEGMENTS.has(login.toLowerCase())) return null;
    if (!/^[a-zA-Z0-9-]+$/.test(login)) return null;
    return {
      url: `https://github.com/${login}`,
      platform: "GITHUB",
      handle: `@${login}`,
      displayName: login,
      lookupKey: login,
    };
  }

  if (host === "youtube.com") {
    if (!parts.length) return null;
    let lookupKey = "";
    let handle = "";
    let displayName = "";
    if (parts[0].startsWith("@")) {
      lookupKey = parts[0];
      handle = parts[0];
      displayName = parts[0].slice(1);
    } else if (parts[0] === "channel" && parts[1]) {
      lookupKey = `channel/${parts[1]}`;
      handle = parts[1];
      displayName = parts[1];
    } else if ((parts[0] === "c" || parts[0] === "user") && parts[1]) {
      lookupKey = `${parts[0]}/${parts[1]}`;
      handle = `@${parts[1]}`;
      displayName = parts[1];
    } else {
      lookupKey = parts[0];
      handle = `@${parts[0]}`;
      displayName = parts[0];
    }
    return {
      url: `https://www.youtube.com/${lookupKey}`,
      platform: "YOUTUBE",
      handle,
      displayName,
      lookupKey,
    };
  }

  if (host === "instagram.com") {
    const slug = parts[0]?.replace(/^@/, "");
    if (!slug || ["p", "reel", "reels", "stories", "explore"].includes(slug.toLowerCase())) {
      return null;
    }
    return {
      url: `https://www.instagram.com/${slug}/`,
      platform: "INSTAGRAM",
      handle: `@${slug}`,
      displayName: slug,
      lookupKey: slug,
    };
  }

  if (host === "tiktok.com") {
    const first = parts[0];
    if (!first) return null;
    const slug = first.replace(/^@/, "");
    if (!slug) return null;
    return {
      url: `https://www.tiktok.com/@${slug}`,
      platform: "TIKTOK",
      handle: `@${slug}`,
      displayName: slug,
      lookupKey: slug,
    };
  }

  if (host === "x.com" || host === "twitter.com") {
    const slug = parts[0]?.replace(/^@/, "");
    if (!slug || ["home", "explore", "i", "search", "intent"].includes(slug.toLowerCase())) {
      return null;
    }
    return {
      url: `https://x.com/${slug}`,
      platform: "X_TWITTER",
      handle: `@${slug}`,
      displayName: slug,
      lookupKey: slug,
    };
  }

  if (host === "linkedin.com") {
    const slug =
      (parts[0] === "company" || parts[0] === "in" || parts[0] === "school") && parts[1]
        ? parts[1]
        : parts[0];
    if (!slug) return null;
    return {
      url: normalized,
      platform: "LINKEDIN",
      handle: slug,
      displayName: slug,
      lookupKey: slug,
    };
  }

  if (host === "facebook.com" || host === "fb.com") {
    const slug = parts[0] === "profile.php" ? u.searchParams.get("id") || "facebook" : parts[0];
    if (!slug) return null;
    return {
      url: normalized,
      platform: "FACEBOOK",
      handle: parts[0] === "profile.php" ? slug : `@${slug}`,
      displayName: slug,
      lookupKey: slug,
    };
  }

  return null;
}

export function parseCompactCount(raw: string): number | null {
  const cleaned = raw
    .replace(/[\u200e\u200f\u2066-\u2069\u00a0\u202f]/g, " ")
    .trim()
    .toLowerCase();
  const m = cleaned.match(
    /^(\d+(?:[.,\s]\d+)*)\s*(thousand|million|billion|k|m|b|md)?$/i
  );
  if (!m) return null;

  let numStr = m[1].replace(/\s+/g, "");
  const suffix = (m[2] || "").toLowerCase();

  if (suffix) {
    // With a multiplier suffix, treat comma as decimal separator (e.g. "1,5M")
    numStr = numStr.replace(",", ".");
  } else if (/^\d{1,3}(,\d{3})+$/.test(numStr) || /^\d{1,3}(\.\d{3})+$/.test(numStr)) {
    // Grouped thousands separator (e.g. "1,234" or "1.234")
    numStr = numStr.replace(/[.,]/g, "");
  } else {
    numStr = numStr.replace(/,/g, "");
  }

  const base = Number(numStr);
  if (!Number.isFinite(base) || base < 0) return null;

  let multiplier = 1;
  if (suffix === "k" || suffix === "thousand") multiplier = 1_000;
  else if (suffix === "m" || suffix === "million") multiplier = 1_000_000;
  else if (suffix === "b" || suffix === "md" || suffix === "billion") multiplier = 1_000_000_000;

  return Math.round(base * multiplier);
}

async function fetchGitHubStats(parsed: ParsedSocialUrl): Promise<SocialSyncResult> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "AhluuBi-App",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const res = await fetch(`https://api.github.com/users/${encodeURIComponent(parsed.lookupKey)}`, {
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });

  if (res.status === 404) {
    return {
      synced: false,
      platform: parsed.platform,
      handle: parsed.handle,
      displayName: parsed.displayName,
      reason: "Compte GitHub introuvable pour cette URL.",
    };
  }
  if (!res.ok) {
    return {
      synced: false,
      platform: parsed.platform,
      handle: parsed.handle,
      displayName: parsed.displayName,
      reason: `API GitHub indisponible (HTTP ${res.status}). Vous pouvez saisir le nombre manuellement.`,
    };
  }

  const data = (await res.json()) as {
    followers?: number;
    name?: string | null;
    login?: string;
  };
  if (typeof data.followers !== "number") {
    return {
      synced: false,
      platform: parsed.platform,
      handle: parsed.handle,
      displayName: parsed.displayName,
      reason: "Nombre d'abonnés absent de la réponse GitHub.",
    };
  }

  return {
    synced: true,
    platform: "GITHUB",
    handle: data.login ? `@${data.login}` : parsed.handle,
    displayName: data.name?.trim() || data.login || parsed.displayName,
    followersCount: data.followers,
    source: "GitHub API",
  };
}

async function fetchYouTubeStats(parsed: ParsedSocialUrl): Promise<SocialSyncResult> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (apiKey) {
    try {
      const apiUrl = new URL("https://www.googleapis.com/youtube/v3/channels");
      apiUrl.searchParams.set("part", "snippet,statistics");
      apiUrl.searchParams.set("key", apiKey);

      if (parsed.lookupKey.startsWith("@")) {
        apiUrl.searchParams.set("forHandle", parsed.lookupKey);
      } else if (parsed.lookupKey.startsWith("channel/")) {
        apiUrl.searchParams.set("id", parsed.lookupKey.slice("channel/".length));
      } else if (parsed.lookupKey.startsWith("user/")) {
        apiUrl.searchParams.set("forUsername", parsed.lookupKey.slice("user/".length));
      } else {
        apiUrl.searchParams.set("forHandle", `@${parsed.lookupKey.replace(/^(c\/)/, "")}`);
      }

      const res = await fetch(apiUrl.toString(), {
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          items?: {
            snippet?: { title?: string; customUrl?: string };
            statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean };
          }[];
        };
        const item = data.items?.[0];
        if (item?.statistics?.hiddenSubscriberCount) {
          return {
            synced: false,
            platform: "YOUTUBE",
            handle: parsed.handle,
            displayName: item.snippet?.title || parsed.displayName,
            reason: "Cette chaîne YouTube masque son nombre d'abonnés.",
          };
        }
        const count = Number(item?.statistics?.subscriberCount);
        if (Number.isFinite(count)) {
          return {
            synced: true,
            platform: "YOUTUBE",
            handle: item?.snippet?.customUrl || parsed.handle,
            displayName: item?.snippet?.title || parsed.displayName,
            followersCount: count,
            source: "YouTube Data API",
          };
        }
      }
    } catch {
      // Fallback to public channel HTML below
    }
  }

  const res = await fetch(parsed.url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
      Cookie: "SOCS=CAI",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });

  if (!res.ok) {
    return {
      synced: false,
      platform: "YOUTUBE",
      handle: parsed.handle,
      displayName: parsed.displayName,
      reason: `Page YouTube inaccessible (HTTP ${res.status}). Saisissez le nombre manuellement.`,
    };
  }

  try {
    const finalHost = new URL(res.url).hostname.toLowerCase();
    if (!YOUTUBE_HOSTS.has(finalHost)) {
      return {
        synced: false,
        platform: "YOUTUBE",
        handle: parsed.handle,
        displayName: parsed.displayName,
        reason: "Redirection inattendue sur YouTube. Saisissez le nombre manuellement.",
      };
    }
  } catch {
    return {
      synced: false,
      platform: "YOUTUBE",
      handle: parsed.handle,
      displayName: parsed.displayName,
      reason: "Réponse YouTube invalide.",
    };
  }

  const html = await res.text();
  const titleMatch = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i);
  const displayName = titleMatch?.[1]?.trim() || parsed.displayName;

  // 1) Prefer the subtitle entry explicitly matching this channel's @handle
  if (parsed.handle.startsWith("@")) {
    const escapedHandle = parsed.handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const strippedHtml = html.replace(/[\u200e\u200f\u2066-\u2069]/g, "");
    const handleRe = new RegExp(
      `"subtitle":\\{"content":"[^"]*${escapedHandle}\\s*[•·]\\s*([0-9.,\\s]+(?:thousand|million|billion|K|M|B)?)\\s+subscribers?`,
      "i"
    );
    const handleMatch = strippedHtml.match(handleRe);
    if (handleMatch?.[1]) {
      const count = parseCompactCount(handleMatch[1]);
      if (count !== null) {
        return {
          synced: true,
          platform: "YOUTUBE",
          handle: parsed.handle,
          displayName,
          followersCount: count,
          source: "YouTube",
        };
      }
    }
  }

  // 2) Channel header accessibilityLabel ("14.9 million subscribers, 2.8K videos")
  const headerAccMatch = html.match(
    /"accessibilityLabel":"([0-9.,\s]+(?:thousand|million|billion|K|M|B)?)\s+subscribers?,\s*[0-9.,\sKMB]+\s+videos?"/i
  );
  if (headerAccMatch?.[1]) {
    const count = parseCompactCount(headerAccMatch[1]);
    if (count !== null) {
      return {
        synced: true,
        platform: "YOUTUBE",
        handle: parsed.handle,
        displayName,
        followersCount: count,
        source: "YouTube",
      };
    }
  }

  // 3) Scoped fallback inside the channel header JSON block (never whole page)
  const headerSlice = (() => {
    const c4Idx = html.indexOf('"c4TabbedHeaderRenderer"');
    if (c4Idx >= 0) return html.slice(c4Idx, c4Idx + 12000);
    const idx = html.indexOf('"pageHeaderViewModel"');
    if (idx >= 0) return html.slice(idx, idx + 60000);
    return "";
  })();

  if (headerSlice) {
    const subMatch = headerSlice.match(
      /"subscriberCountText":\{"(?:accessibility":\{"accessibilityData":\{"label":"([0-9.,\s]+(?:thousand|million|billion|K|M|B)?)\s+subscribers?|simpleText":"([0-9.,\s]+(?:K|M|B)?)\s+subscribers?)/i
    );
    const rawCount = subMatch?.[1] || subMatch?.[2];
    if (rawCount) {
      const count = parseCompactCount(rawCount);
      if (count !== null) {
        return {
          synced: true,
          platform: "YOUTUBE",
          handle: parsed.handle,
          displayName,
          followersCount: count,
          source: "YouTube",
        };
      }
    }
  }

  return {
    synced: false,
    platform: "YOUTUBE",
    handle: parsed.handle,
    displayName,
    reason: "Compteur YouTube non détecté automatiquement. Saisissez le nombre manuellement.",
  };
}

async function readHeadHtml(res: Response, maxBytes = 262_144): Promise<string> {
  if (!res.body) return res.text();
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let html = "";
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      html += decoder.decode(value, { stream: true });
      if (html.includes("</head>")) {
        break;
      }
    }
    html += decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
  }
  return html;
}

function extractFollowersFromOpenGraph(
  parsed: ParsedSocialUrl,
  html: string
): { displayName: string; followersCount: number | null; hasOgDesc: boolean; sampleDesc: string } {
  const ogTitle = extractMetaContent(html, ["og:title", "twitter:title"]);
  const descs = extractAllMetaContents(html, ["og:description", "description", "twitter:description"]);

  let displayName = parsed.displayName;
  if (ogTitle) {
    if (parsed.platform === "INSTAGRAM") {
      const m = ogTitle.match(/^(.+?)\s*\(@/);
      if (m?.[1]?.trim()) displayName = m[1].trim();
    } else if (parsed.platform === "TIKTOK") {
      const cleaned = ogTitle.replace(/\s*\(@[^)]+\).*$/i, "").replace(/\s+on TikTok$/i, "").trim();
      if (cleaned) displayName = cleaned;
    } else if (parsed.platform === "LINKEDIN") {
      const cleaned = ogTitle.replace(/\s*\|\s*LinkedIn.*$/i, "").trim();
      if (cleaned) displayName = cleaned;
    } else {
      displayName = ogTitle.trim() || displayName;
    }
  }

  const patterns = [
    /(\d+(?:[.,\s]\d+)*\s*(?:thousand|million|billion|K|M|B|Md)?)\s+followers?\b/i,
    /(\d+(?:[.,\s]\d+)*\s*(?:thousand|million|billion|K|M|B|Md)?)\s+abonn[eé]s?\b/i,
    /(\d+(?:[.,\s]\d+)*\s*(?:thousand|million|billion|K|M|B|Md)?)\s+seguidores\b/i,
  ];

  for (const desc of descs) {
    const normalizedDesc = desc.replace(/[\u200e\u200f\u2066-\u2069\u00a0\u202f]/g, " ");
    for (const re of patterns) {
      const m = normalizedDesc.match(re);
      if (m?.[1]) {
        const count = parseCompactCount(m[1]);
        if (count !== null) {
          return { displayName, followersCount: count, hasOgDesc: true, sampleDesc: "" };
        }
      }
    }
  }

  return {
    displayName,
    followersCount: null,
    hasOgDesc: descs.length > 0,
    sampleDesc: (descs[0] || "").slice(0, 160),
  };
}

async function fetchInstagramGraphApi(parsed: ParsedSocialUrl): Promise<SocialSyncResult | null> {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN;
  const businessId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
  if (!token || !businessId) return null;

  try {
    const username = parsed.lookupKey.replace(/[^a-zA-Z0-9._]/g, "");
    if (!username) return null;
    const fields = `business_discovery.username(${username}){followers_count,name}`;
    const apiUrl = new URL(`https://graph.facebook.com/v21.0/${encodeURIComponent(businessId)}`);
    apiUrl.searchParams.set("fields", fields);
    apiUrl.searchParams.set("access_token", token);

    const res = await fetch(apiUrl.toString(), {
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      console.warn("[socialStats] Meta Graph API non-OK", { status: res.status, username });
      return null;
    }
    const data = (await res.json()) as {
      business_discovery?: { followers_count?: number; name?: string };
    };
    const count = data.business_discovery?.followers_count;
    if (typeof count === "number") {
      return {
        synced: true,
        platform: "INSTAGRAM",
        handle: parsed.handle,
        displayName: data.business_discovery?.name?.trim() || parsed.displayName,
        followersCount: count,
        source: "Meta Graph API",
      };
    }
  } catch (err) {
    console.warn("[socialStats] Meta Graph API error", err instanceof Error ? err.name : err);
  }
  return null;
}

async function fetchOpenGraphStats(parsed: ParsedSocialUrl): Promise<SocialSyncResult> {
  if (parsed.platform === "INSTAGRAM") {
    const apiResult = await fetchInstagramGraphApi(parsed);
    if (apiResult) return apiResult;
  }

  const userAgents = [OG_USER_AGENT, "Mozilla/5.0"];
  let lastDisplayName = parsed.displayName;
  let lastDetail = "";

  for (const ua of userAgents) {
    try {
      const res = await fetch(parsed.url, {
        headers: {
          "User-Agent": ua,
          "Accept-Language": "en-US,en;q=0.9,fr;q=0.8",
          Accept: "text/html,application/xhtml+xml",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) {
        lastDetail = `HTTP ${res.status}`;
        console.warn("[socialStats] OG non-OK", {
          platform: parsed.platform,
          handle: parsed.handle,
          status: res.status,
          ua: ua.slice(0, 20),
        });
        continue;
      }

      let finalHost = "";
      try {
        finalHost = new URL(res.url).hostname.toLowerCase();
        if (!PLATFORM_ALLOWED_HOSTS[parsed.platform].has(finalHost)) {
          lastDetail = `redirect:${finalHost}`;
          console.warn("[socialStats] OG unexpected host", {
            platform: parsed.platform,
            finalHost,
          });
          continue;
        }
      } catch {
        lastDetail = "invalid-url";
        continue;
      }

      const html = await readHeadHtml(res);
      const extracted = extractFollowersFromOpenGraph(parsed, html);
      lastDisplayName = extracted.displayName;

      if (extracted.followersCount !== null) {
        return {
          synced: true,
          platform: parsed.platform,
          handle: parsed.handle,
          displayName: extracted.displayName,
          followersCount: extracted.followersCount,
          source: PLATFORM_NAMES[parsed.platform],
        };
      }

      lastDetail = extracted.hasOgDesc ? "og-desc-no-count" : "no-og-desc";
      console.warn("[socialStats] OG missing count", {
        platform: parsed.platform,
        handle: parsed.handle,
        finalHost,
        headBytes: html.length,
        hasOgDesc: extracted.hasOgDesc,
        sampleDesc: extracted.sampleDesc,
        ua: ua.slice(0, 20),
      });
    } catch (err) {
      lastDetail = err instanceof Error ? err.name : "fetch-error";
      console.warn("[socialStats] OG fetch error", {
        platform: parsed.platform,
        handle: parsed.handle,
        ua: ua.slice(0, 20),
        err: lastDetail,
      });
    }
  }

  return {
    synced: false,
    platform: parsed.platform,
    handle: parsed.handle,
    displayName: lastDisplayName,
    reason: `Compteur non exposé publiquement par ${PLATFORM_NAMES[parsed.platform]} depuis le serveur (${lastDetail || "bloqué"}). Vous pouvez le saisir manuellement.`,
  };
}

export async function fetchSocialAccountStats(rawUrl: string): Promise<SocialSyncResult> {
  const parsed = parseSocialUrl(rawUrl);
  if (!parsed) {
    return {
      synced: false,
      reason: "URL de réseau social non reconnue. Saisissez les informations manuellement.",
    };
  }

  try {
    if (parsed.platform === "GITHUB") {
      return await fetchGitHubStats(parsed);
    }
    if (parsed.platform === "YOUTUBE") {
      return await fetchYouTubeStats(parsed);
    }
    if (parsed.platform !== "X_TWITTER") {
      return await fetchOpenGraphStats(parsed);
    }
  } catch {
    return {
      synced: false,
      platform: parsed.platform,
      handle: parsed.handle,
      displayName: parsed.displayName,
      reason: `Synchronisation temporairement indisponible pour ${PLATFORM_NAMES[parsed.platform]}. Saisissez le nombre manuellement.`,
    };
  }

  return {
    synced: false,
    platform: parsed.platform,
    handle: parsed.handle,
    displayName: parsed.displayName,
    reason: `${PLATFORM_NAMES[parsed.platform]} ne publie pas le nombre d'abonnés sans API officielle. Compte pré-rempli depuis l'URL : saisissez les abonnés manuellement.`,
  };
}
