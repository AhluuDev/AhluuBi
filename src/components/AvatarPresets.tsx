import React from "react";

export interface AvatarPreset {
  id: string;
  value: `preset:${string}`;
  label: string;
  render: () => React.ReactNode;
}

const S = {
  stroke: "#14120F",
  strokeWidth: 2.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: "coder",
    value: "preset:coder",
    label: "Dev",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        {/* Hoodie */}
        <path d="M12 62 C12 46 20 42 32 42 C44 42 52 46 52 62 Z" fill="#2F5BFF" {...S} />
        <path d="M25 43 L32 52 L39 43" fill="none" {...S} />
        {/* Head */}
        <circle cx="32" cy="27" r="14" fill="#FFE0BD" {...S} />
        {/* Hair */}
        <path d="M18 25 C18 14 25 11 33 11 C41 11 46 15 46 24 C42 20 37 19 31 20 C25 21 21 23 18 25 Z" fill="#14120F" {...S} />
        {/* Cyber glasses */}
        <rect x="20" y="23" width="11" height="8" rx="2" fill="#FFFFFF" {...S} />
        <rect x="33" y="23" width="11" height="8" rx="2" fill="#FFFFFF" {...S} />
        <line x1="31" y1="27" x2="33" y2="27" {...S} />
        <circle cx="25.5" cy="27" r="2" fill="#14120F" />
        <circle cx="38.5" cy="27" r="2" fill="#14120F" />
        {/* Smile */}
        <path d="M27 35 Q32 39 37 35" fill="none" {...S} />
      </svg>
    ),
  },
  {
    id: "hacker",
    value: "preset:hacker",
    label: "Ninja",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        {/* Shoulders */}
        <path d="M11 62 C12 46 21 43 32 43 C43 43 52 46 53 62 Z" fill="#27241D" {...S} />
        {/* Hood / head */}
        <circle cx="32" cy="28" r="15" fill="#3A352F" {...S} />
        {/* Eye slit */}
        <rect x="19" y="22" width="26" height="10" rx="5" fill="#FFE0BD" {...S} />
        {/* Headband */}
        <path d="M17 22 H47" stroke="#FF6A1A" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M17 20 H47 M17 24 H47" stroke="#14120F" strokeWidth="1.8" />
        {/* Fierce eyes */}
        <path d="M23 26 L28 28 M41 26 L36 28" {...S} />
        <circle cx="26" cy="28" r="1.8" fill="#14120F" />
        <circle cx="38" cy="28" r="1.8" fill="#14120F" />
      </svg>
    ),
  },
  {
    id: "robot",
    value: "preset:robot",
    label: "Mecha",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        {/* Body */}
        <path d="M15 62 L18 46 H46 L49 62 Z" fill="#DDE5FF" {...S} />
        {/* Antenna */}
        <line x1="32" y1="8" x2="32" y2="15" {...S} />
        <circle cx="32" cy="7" r="3.5" fill="#FF6A1A" {...S} />
        {/* Ears */}
        <rect x="12" y="24" width="4" height="10" rx="2" fill="#FFC93C" {...S} />
        <rect x="48" y="24" width="4" height="10" rx="2" fill="#FFC93C" {...S} />
        {/* Head */}
        <rect x="16" y="15" width="32" height="27" rx="7" fill="#FFFFFF" {...S} />
        {/* Visor */}
        <rect x="21" y="21" width="22" height="10" rx="3" fill="#14120F" />
        <circle cx="27" cy="26" r="2.6" fill="#4ADE80" />
        <circle cx="37" cy="26" r="2.6" fill="#4ADE80" />
        {/* Mouth grille */}
        <rect x="24" y="35" width="16" height="3.5" rx="1.5" fill="#FFC93C" stroke="#14120F" strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    id: "cineaste",
    value: "preset:cineaste",
    label: "Cinéaste",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        {/* Jacket */}
        <path d="M12 62 C13 46 21 43 32 43 C43 43 51 46 52 62 Z" fill="#FF6A1A" {...S} />
        <circle cx="32" cy="28" r="13.5" fill="#EAC096" {...S} />
        {/* Cap backwards / beret */}
        <path d="M18 22 C18 13 25 11 33 11 C41 11 46 15 46 22 Z" fill="#14120F" {...S} />
        <path d="M44 19 L52 21 L45 23 Z" fill="#FFC93C" {...S} />
        {/* Aviator shades */}
        <path d="M20 25 H30 L29 31 H22 Z" fill="#14120F" {...S} />
        <path d="M34 25 H44 L42 31 H35 Z" fill="#14120F" {...S} />
        <line x1="30" y1="26" x2="34" y2="26" {...S} />
        <line x1="22" y1="27" x2="25" y2="27" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="36" y1="27" x2="39" y2="27" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
        {/* Smirk */}
        <path d="M28 36 Q33 38.5 37 35" fill="none" {...S} />
      </svg>
    ),
  },
  {
    id: "dj",
    value: "preset:dj",
    label: "Sound",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <path d="M13 62 C14 47 22 43 32 43 C42 43 50 47 51 62 Z" fill="#C4B5FD" {...S} />
        {/* Headphone arc */}
        <path d="M14 29 C14 14 22 10 32 10 C42 10 50 14 50 29" fill="none" stroke="#14120F" strokeWidth="4" />
        <circle cx="32" cy="29" r="13" fill="#D9A066" {...S} />
        {/* Earcups */}
        <rect x="11" y="23" width="7" height="13" rx="3.5" fill="#FF6A1A" {...S} />
        <rect x="46" y="23" width="7" height="13" rx="3.5" fill="#FF6A1A" {...S} />
        {/* Visor */}
        <rect x="21" y="24" width="22" height="7" rx="3.5" fill="#FFC93C" {...S} />
        {/* Smile */}
        <path d="M27 35 Q32 39 37 35" fill="none" {...S} />
      </svg>
    ),
  },
  {
    id: "astronaut",
    value: "preset:astronaut",
    label: "Astro",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        {/* Suit */}
        <path d="M11 62 C13 46 21 43 32 43 C43 43 51 46 53 62 Z" fill="#FFFFFF" {...S} />
        <rect x="26" y="49" width="12" height="7" rx="2" fill="#FF6A1A" {...S} />
        {/* Helmet */}
        <circle cx="32" cy="27" r="16" fill="#FFFFFF" {...S} />
        {/* Glass visor */}
        <rect x="19" y="18" width="26" height="17" rx="8.5" fill="#2F5BFF" {...S} />
        {/* Reflection */}
        <path d="M23 22 C25 20 29 20 31 21" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="39" cy="29" r="1.8" fill="#FFC93C" />
      </svg>
    ),
  },
  {
    id: "lion",
    value: "preset:lion",
    label: "Gaindé",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        {/* Mane */}
        <polygon
          points="32,7 41,11 49,17 52,27 49,38 43,45 32,48 21,45 15,38 12,27 15,17 23,11"
          fill="#FF6A1A"
          {...S}
        />
        {/* Ears */}
        <circle cx="20" cy="17" r="4.5" fill="#FFC93C" {...S} />
        <circle cx="44" cy="17" r="4.5" fill="#FFC93C" {...S} />
        {/* Face */}
        <circle cx="32" cy="29" r="12.5" fill="#FFC93C" {...S} />
        {/* Eyes */}
        <circle cx="27" cy="27" r="2.1" fill="#14120F" />
        <circle cx="37" cy="27" r="2.1" fill="#14120F" />
        {/* Nose & muzzle */}
        <ellipse cx="32" cy="34" rx="5.5" ry="4" fill="#FFF8EB" {...S} />
        <polygon points="29.5,31.5 34.5,31.5 32,34.5" fill="#14120F" />
      </svg>
    ),
  },
  {
    id: "cat",
    value: "preset:cat",
    label: "Cyber Cat",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <path d="M15 62 C16 48 23 44 32 44 C41 44 48 48 49 62 Z" fill="#FFFFFF" {...S} />
        {/* Cat head + ears */}
        <path
          d="M17 28 L17 12 L26 19 Q32 17 38 19 L47 12 L47 28 C47 38 40 43 32 43 C24 43 17 38 17 28 Z"
          fill="#FFFFFF"
          {...S}
        />
        <polygon points="19.5,16 19.5,22 24,19.5" fill="#FF8AB8" />
        <polygon points="44.5,16 44.5,22 40,19.5" fill="#FF8AB8" />
        {/* Cool shades */}
        <polygon points="19,25 31,25 29,31 21,31" fill="#14120F" />
        <polygon points="33,25 45,25 43,31 35,31" fill="#14120F" />
        <line x1="31" y1="26.5" x2="33" y2="26.5" {...S} />
        {/* Whiskers & mouth */}
        <path d="M29 35 Q32 37.5 35 35" fill="none" {...S} />
        <line x1="13" y1="32" x2="19" y2="33" {...S} />
        <line x1="51" y1="32" x2="45" y2="33" {...S} />
      </svg>
    ),
  },
  {
    id: "fox",
    value: "preset:fox",
    label: "Kitsune",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        {/* Ears + Fox head */}
        <path
          d="M15 11 L26 19 L38 19 L49 11 L48 31 L32 46 L16 31 Z"
          fill="#FF6A1A"
          {...S}
        />
        {/* White cheeks */}
        <path d="M16 31 L27 33 L32 46 Z" fill="#FFFFFF" {...S} />
        <path d="M48 31 L37 33 L32 46 Z" fill="#FFFFFF" {...S} />
        {/* Eyes */}
        <path d="M23 27 Q26 24.5 28.5 27" fill="none" {...S} />
        <path d="M35.5 27 Q38 24.5 41 27" fill="none" {...S} />
        {/* Nose */}
        <circle cx="32" cy="43.5" r="2.6" fill="#14120F" />
      </svg>
    ),
  },
  {
    id: "panda",
    value: "preset:panda",
    label: "Panda",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <path d="M14 62 C15 48 22 44 32 44 C42 44 49 48 50 62 Z" fill="#14120F" />
        <path d="M14 62 C15 48 22 44 32 44 C42 44 49 48 50 62" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
        {/* Ears */}
        <circle cx="19" cy="16" r="5.5" fill="#14120F" stroke="#FFFFFF" strokeWidth="1.5" />
        <circle cx="45" cy="16" r="5.5" fill="#14120F" stroke="#FFFFFF" strokeWidth="1.5" />
        {/* Head */}
        <circle cx="32" cy="29" r="14.5" fill="#FFFFFF" {...S} />
        {/* Eye patches */}
        <ellipse cx="25.5" cy="28" rx="4.2" ry="5" transform="rotate(-15 25.5 28)" fill="#14120F" />
        <ellipse cx="38.5" cy="28" rx="4.2" ry="5" transform="rotate(15 38.5 28)" fill="#14120F" />
        <circle cx="26" cy="27.5" r="1.5" fill="#FFFFFF" />
        <circle cx="38" cy="27.5" r="1.5" fill="#FFFFFF" />
        {/* Nose & smile */}
        <ellipse cx="32" cy="34" rx="2.5" ry="1.8" fill="#14120F" />
        <path d="M29 37.5 Q32 39.5 35 37.5" fill="none" {...S} />
      </svg>
    ),
  },
  {
    id: "wizard",
    value: "preset:wizard",
    label: "Tech Mage",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <path d="M14 62 C15 47 22 43 32 43 C42 43 49 47 50 62 Z" fill="#6D28D9" {...S} />
        <circle cx="32" cy="31" r="12" fill="#FFE0BD" {...S} />
        {/* Wizard hat */}
        <polygon points="32,5 20,23 44,23" fill="#2F5BFF" {...S} />
        <ellipse cx="32" cy="23" rx="17" ry="3.8" fill="#FFC93C" {...S} />
        {/* Round glasses */}
        <circle cx="27" cy="31" r="3.8" fill="#FFFFFF" {...S} />
        <circle cx="37" cy="31" r="3.8" fill="#FFFFFF" {...S} />
        <line x1="30.8" y1="31" x2="33.2" y2="31" {...S} />
        <circle cx="27" cy="31" r="1.4" fill="#14120F" />
        <circle cx="37" cy="31" r="1.4" fill="#14120F" />
        {/* Smile */}
        <path d="M28.5 38 Q32 40.5 35.5 38" fill="none" {...S} />
      </svg>
    ),
  },
  {
    id: "gamer",
    value: "preset:gamer",
    label: "Gamer",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <path d="M12 62 C14 46 21 43 32 43 C43 43 50 46 52 62 Z" fill="#C2104F" {...S} />
        <circle cx="32" cy="28" r="13.5" fill="#F4C29F" {...S} />
        {/* Spiky hair */}
        <path d="M18 23 L21 12 L27 16 L32 9 L37 16 L43 12 L46 23 Z" fill="#FFC93C" {...S} />
        {/* Glowing VR / Pixel visor */}
        <rect x="20" y="24" width="24" height="7.5" rx="2" fill="#4ADE80" {...S} />
        <line x1="25" y1="27.5" x2="29" y2="27.5" {...S} />
        <line x1="35" y1="27.5" x2="39" y2="27.5" {...S} />
        {/* Grin */}
        <path d="M27 36 H37 L35 39 H29 Z" fill="#FFFFFF" stroke="#14120F" strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    id: "artist",
    value: "preset:artist",
    label: "Créatif",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <path d="M13 62 C14 47 22 43 32 43 C42 43 50 47 51 62 Z" fill="#FFC93C" {...S} />
        <circle cx="32" cy="29" r="13" fill="#B97A56" {...S} />
        {/* Beret */}
        <ellipse cx="31" cy="16" rx="15" ry="6" transform="rotate(-8 31 16)" fill="#C2104F" {...S} />
        <line x1="31" y1="9" x2="32" y2="11" {...S} />
        {/* Designer glasses */}
        <circle cx="26.5" cy="28.5" r="4" fill="#FFF8EB" {...S} />
        <circle cx="37.5" cy="28.5" r="4" fill="#FFF8EB" {...S} />
        <line x1="30.5" y1="28.5" x2="33.5" y2="28.5" {...S} />
        <circle cx="26.5" cy="28.5" r="1.6" fill="#14120F" />
        <circle cx="37.5" cy="28.5" r="1.6" fill="#14120F" />
        <path d="M28 36 Q32 39 36 36" fill="none" {...S} />
      </svg>
    ),
  },
  {
    id: "ghost",
    value: "preset:ghost",
    label: "Pixel Ghost",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <path
          d="M16 52 V27 C16 17 23 11 32 11 C41 11 48 17 48 27 V52 L43 47 L37.5 52 L32 47 L26.5 52 L21 47 Z"
          fill="#FFFFFF"
          {...S}
        />
        {/* Street shades */}
        <rect x="21" y="24" width="10" height="6.5" rx="1.5" fill="#14120F" />
        <rect x="33" y="24" width="10" height="6.5" rx="1.5" fill="#14120F" />
        <line x1="31" y1="26" x2="33" y2="26" {...S} />
        {/* Cheeky tongue */}
        <path d="M27 36 H37" {...S} />
        <path d="M30 36 V40 C30 42 34 42 34 40 V36 Z" fill="#FF5E97" stroke="#14120F" strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    id: "alien",
    value: "preset:alien",
    label: "Cosmic",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <path d="M15 62 C17 48 23 45 32 45 C41 45 47 48 49 62 Z" fill="#2F5BFF" {...S} />
        {/* Alien head */}
        <path
          d="M32 11 C43 11 48 19 46 31 C44 40 37 45 32 45 C27 45 20 40 18 31 C16 19 21 11 32 11 Z"
          fill="#86EFAC"
          {...S}
        />
        {/* Almond cosmic eyes */}
        <ellipse cx="25.5" cy="28" rx="4.5" ry="6.5" transform="rotate(-18 25.5 28)" fill="#14120F" />
        <ellipse cx="38.5" cy="28" rx="4.5" ry="6.5" transform="rotate(18 38.5 28)" fill="#14120F" />
        <circle cx="24.5" cy="26" r="1.5" fill="#FFFFFF" />
        <circle cx="37.5" cy="26" r="1.5" fill="#FFFFFF" />
        <path d="M29 38 Q32 40 35 38" fill="none" {...S} />
      </svg>
    ),
  },
  {
    id: "crown",
    value: "preset:crown",
    label: "MVP",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <path d="M13 62 C14 47 22 44 32 44 C42 44 50 47 51 62 Z" fill="#14120F" stroke="#FFFFFF" strokeWidth="1.4" />
        <circle cx="32" cy="31" r="13" fill="#EAC096" {...S} />
        {/* Gold Crown */}
        <polygon points="19,21 21,10 27,16 32,8 37,16 43,10 45,21" fill="#FFC93C" {...S} />
        {/* Cool eyes + grin */}
        <circle cx="27" cy="29.5" r="2" fill="#14120F" />
        <circle cx="37" cy="29.5" r="2" fill="#14120F" />
        <path d="M27 36 Q32 40 37 36" fill="none" {...S} />
      </svg>
    ),
  },
];

const PRESET_MAP = new Map<string, AvatarPreset>(
  AVATAR_PRESETS.map((p) => [p.value, p])
);

export function getAvatarPreset(url: string | null | undefined): AvatarPreset | null {
  if (!url || !url.startsWith("preset:")) return null;
  return PRESET_MAP.get(url) ?? null;
}

export function isValidAvatarValue(url: string | null | undefined): boolean {
  if (url === null || url === undefined || url === "") return true;
  if (url.startsWith("preset:")) return PRESET_MAP.has(url);
  // Legacy uploaded files remain compatible
  return url.startsWith("/api/uploads/") || url.startsWith("/uploads/");
}
