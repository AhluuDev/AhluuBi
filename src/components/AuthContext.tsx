"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { clearClientCache, setClientCacheOwner } from "@/lib/clientCache";
import { unsubscribeCurrentDevicePush } from "@/components/PushNotifications";

export interface ClientUser {
  id: string;
  email: string;
  fullName: string;
  pseudo: string;
  avatarUrl: string | null;
  avatarColor: string;
  bio: string;
  skills: string[];
  githubUrl: string | null;
  portfolioUrl: string | null;
  youtubeUrl: string | null;
  role: string;
  status: string;
  isCommunityManager: boolean;
  isClientManager: boolean;
  guestProjectId?: string | null;
  guestHackathonId?: string | null;
  poleId: string | null;
  pole: { id: string; slug: string; name: string; color: string; softBg: string } | null;
  poles: { id: string; slug: string; name: string; color: string; softBg: string }[];
  teams: { id: string; slug: string; name: string; poleId: string }[];
}

export interface ToastItem {
  id: string;
  message: string;
  tone: "ok" | "error" | "info";
}

interface AuthContextValue {
  user: ClientUser | null;
  loading: boolean;
  guestProjectClosed: boolean;
  guestProjectName: string | null;
  unreadNotifications: number;
  setUnreadNotifications: React.Dispatch<React.SetStateAction<number>>;
  navBadges: Record<string, boolean>;
  refreshNavBadges: () => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  toast: (message: string, tone?: "ok" | "error" | "info") => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  guestProjectClosed: false,
  guestProjectName: null,
  unreadNotifications: 0,
  setUnreadNotifications: () => {},
  navBadges: {},
  refreshNavBadges: async () => {},
  refreshUser: async () => {},
  logout: async () => {},
  toast: () => {},
});

const AUTH_FREE_PATHS = ["/login", "/invite"];
const NAV_BADGE_KEYS = [
  "/",
  "/projects",
  "/tasks",
  "/messages",
  "/resources",
  "/ideas",
  "/hackathons",
  "/calendar",
] as const;

interface NavBadgeSnapshot {
  latest: Record<string, string | null>;
  unreadNotif: Record<string, string | null>;
}

function getSeenStorageKey(userId: string) {
  return `ahluu_nav_seen_${userId}`;
}

function readSeenMap(userId: string): { map: Record<string, string>; initialized: boolean } {
  if (typeof window === "undefined") return { map: {}, initialized: false };
  try {
    const raw = window.localStorage.getItem(getSeenStorageKey(userId));
    if (!raw) return { map: {}, initialized: false };
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? { map: parsed as Record<string, string>, initialized: true }
      : { map: {}, initialized: false };
  } catch {
    return { map: {}, initialized: false };
  }
}

function writeSeenMap(userId: string, map: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getSeenStorageKey(userId), JSON.stringify(map));
  } catch {
    // ignore storage restrictions
  }
}

function computeNavBadges(
  snapshot: NavBadgeSnapshot | null,
  seenMap: Record<string, string>,
  currentPath: string | null
): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  if (!snapshot) return result;
  for (const key of NAV_BADGE_KEYS) {
    const onPage =
      key === "/" ? currentPath === "/" : Boolean(currentPath?.startsWith(key));
    if (onPage) {
      result[key] = false;
      continue;
    }
    const seenMs = seenMap[key] ? new Date(seenMap[key]).getTime() : 0;
    const latestIso = snapshot.latest[key];
    const notifIso = snapshot.unreadNotif[key];
    const latestMs = latestIso ? new Date(latestIso).getTime() : 0;
    const notifMs = notifIso ? new Date(notifIso).getTime() : 0;
    result[key] = Math.max(latestMs, notifMs) > seenMs;
  }
  return result;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<ClientUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [guestProjectClosed, setGuestProjectClosed] = useState(false);
  const [guestProjectName, setGuestProjectName] = useState<string | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [badgeSnapshot, setBadgeSnapshot] = useState<NavBadgeSnapshot | null>(null);
  const [seenMap, setSeenMap] = useState<Record<string, string>>({});
  const [navBadges, setNavBadges] = useState<Record<string, boolean>>({});
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const router = useRouter();
  const pathname = usePathname();

  const isPublic =
    pathname === "/" || AUTH_FREE_PATHS.some((p) => pathname?.startsWith(p));

  const toast = useCallback((message: string, tone: "ok" | "error" | "info" = "ok") => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const refreshNavBadges = useCallback(async () => {
    if (!user?.id || user.role === "EXTERNE") return;
    try {
      const res = await fetch("/api/nav-badges", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data.unreadNotifications === "number") {
        setUnreadNotifications(data.unreadNotifications);
      }
      const nextSnapshot: NavBadgeSnapshot = {
        latest: data.latest || {},
        unreadNotif: data.unreadNotif || {},
      };
      const stored = readSeenMap(user.id);
      let nextSeen = stored.map;
      if (!stored.initialized) {
        // First visit on this device: baseline broadcast items to now so old history doesn't trigger red dots,
        // while keeping unread personal notifications visible.
        const nowIso = new Date().toISOString();
        nextSeen = {};
        for (const k of Object.keys(nextSnapshot.latest)) {
          nextSeen[k] = nowIso;
        }
        writeSeenMap(user.id, nextSeen);
      }
      setSeenMap(nextSeen);
      setBadgeSnapshot(nextSnapshot);
    } catch {
      // ignore transient network errors
    }
  }, [user?.id]);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setClientCacheOwner(data.user?.id || null);
        setUser(data.user);
        setUnreadNotifications(data.unreadNotifications || 0);
        setGuestProjectClosed(Boolean(data.guestProjectClosed));
        setGuestProjectName(data.guestProjectName || null);
      } else {
        clearClientCache();
        setUser(null);
        setGuestProjectClosed(false);
        setGuestProjectName(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    if (!loading && !user && !isPublic) {
      router.replace("/login");
    }
    if (!loading && user?.role === "EXTERNE") {
      const targetPath = user.guestHackathonId
        ? `/hackathons/${user.guestHackathonId}`
        : user.guestProjectId
        ? `/projects/${user.guestProjectId}`
        : null;
      const isAuthFree = AUTH_FREE_PATHS.some((p) => pathname?.startsWith(p));
      if (targetPath && !isAuthFree && pathname !== targetPath) {
        router.replace(targetPath);
      }
    }
  }, [loading, user, isPublic, pathname, router]);

  // Mark visited section as seen immediately on navigation
  useEffect(() => {
    if (!user?.id || !pathname) return;
    const matchedKey = NAV_BADGE_KEYS.find((k) =>
      k === "/" ? pathname === "/" : pathname.startsWith(k)
    );
    if (!matchedKey) return;
    const stored = readSeenMap(user.id);
    if (!stored.initialized) return;
    const latestIso = badgeSnapshot?.latest[matchedKey];
    const notifIso = badgeSnapshot?.unreadNotif[matchedKey];
    const maxEventMs = Math.max(
      Date.now(),
      latestIso ? new Date(latestIso).getTime() : 0,
      notifIso ? new Date(notifIso).getTime() : 0
    );
    const updatedSeen = {
      ...stored.map,
      [matchedKey]: new Date(maxEventMs + 1).toISOString(),
    };
    writeSeenMap(user.id, updatedSeen);
    setSeenMap(updatedSeen);
  }, [user?.id, pathname, badgeSnapshot]);

  // Recompute visible red dots whenever snapshot, seen timestamps, or route change
  useEffect(() => {
    setNavBadges(computeNavBadges(badgeSnapshot, seenMap, pathname));
  }, [badgeSnapshot, seenMap, pathname]);

  // Fetch badges on login and poll every 30s (also refreshes unread bell count)
  useEffect(() => {
    if (!user?.id || user.role === "EXTERNE") {
      setBadgeSnapshot(null);
      setSeenMap({});
      setNavBadges({});
      return;
    }
    refreshNavBadges();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        refreshNavBadges();
      }
    }, 30_000);
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        refreshNavBadges();
      }
    };
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [user?.id, user?.role, refreshNavBadges]);

  // Handle click navigation messages from the Service Worker (Web Push notifications)
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data?.type !== "NOTIFICATION_NAVIGATE" || typeof data.url !== "string") return;
      if (!data.url.startsWith("/")) return;
      event.ports?.[0]?.postMessage({ ok: true });
      const currentFull = `${window.location.pathname}${window.location.search}`;
      if (currentFull === data.url) {
        try {
          const parsed = new URL(data.url, window.location.origin);
          const msgId = parsed.searchParams.get("message");
          if (msgId) {
            window.dispatchEvent(
              new CustomEvent("ahluu:focus-message", { detail: { messageId: msgId } })
            );
          }
        } catch {
          // ignore invalid url
        }
        return;
      }
      router.push(data.url);
    };
    navigator.serviceWorker.addEventListener("message", onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", onSwMessage);
    };
  }, [router]);

  const logout = useCallback(async () => {
    await unsubscribeCurrentDevicePush();
    await fetch("/api/auth/logout", { method: "POST" });
    clearClientCache();
    setUser(null);
    setGuestProjectClosed(false);
    setGuestProjectName(null);
    setUnreadNotifications(0);
    setBadgeSnapshot(null);
    setSeenMap({});
    setNavBadges({});
    router.replace("/login");
  }, [router]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        guestProjectClosed,
        guestProjectName,
        unreadNotifications,
        setUnreadNotifications,
        navBadges,
        refreshNavBadges,
        refreshUser,
        logout,
        toast,
      }}
    >
      {children}
      {/* Toast stack */}
      <div className="fixed bottom-4 right-4 z-[80] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
            className="toast-enter pointer-events-auto text-left border-2 border-ink rounded-xl px-4 py-2.5 font-semibold text-sm shadow-brut transition-opacity hover:opacity-90"
            style={{
              background:
                t.tone === "error" ? "#C2104F" : t.tone === "info" ? "#FFC93C" : "#FFFFFF",
              color: t.tone === "error" ? "#FFFFFF" : "#14120F",
            }}
          >
            {t.message}
          </button>
        ))}
      </div>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
