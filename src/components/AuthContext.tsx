"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { clearClientCache, setClientCacheOwner } from "@/lib/clientCache";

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
  unreadNotifications: number;
  setUnreadNotifications: React.Dispatch<React.SetStateAction<number>>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  toast: (message: string, tone?: "ok" | "error" | "info") => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  unreadNotifications: 0,
  setUnreadNotifications: () => {},
  refreshUser: async () => {},
  logout: async () => {},
  toast: () => {},
});

const AUTH_FREE_PATHS = ["/login", "/invite"];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<ClientUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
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

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setClientCacheOwner(data.user?.id || null);
        setUser(data.user);
        setUnreadNotifications(data.unreadNotifications || 0);
      } else {
        clearClientCache();
        setUser(null);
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
  }, [loading, user, isPublic, router]);

  // Lightweight periodic notification count refresh (avoids holding an open SSE slot on every page on serverless)
  useEffect(() => {
    if (!user) return;
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.unreadNotifications === "number") {
            setUnreadNotifications(data.unreadNotifications);
          }
        }
      } catch {
        // ignore transient network errors
      }
    }, 60_000);
    return () => clearInterval(timer);
  }, [user]);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    clearClientCache();
    setUser(null);
    setUnreadNotifications(0);
    router.replace("/login");
  }, [router]);

  return (
    <AuthContext.Provider
      value={{ user, loading, unreadNotifications, setUnreadNotifications, refreshUser, logout, toast }}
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
