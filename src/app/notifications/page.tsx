"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, MessageSquare } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { EmptyState, ListSkeleton } from "@/components/Brand";
import { PushToggleControl } from "@/components/PushNotifications";
import { getCached, setCached } from "@/lib/clientCache";
import { formatRelative } from "@/lib/utils";

interface NotifItem {
  id: string;
  type: string;
  title: string;
  content: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

const NOTIF_CACHE_KEY = "notifications";

export default function NotificationsPage() {
  const { setUnreadNotifications, toast } = useAuth();
  const router = useRouter();
  const cached = getCached<NotifItem[]>(NOTIF_CACHE_KEY);
  const [items, setItems] = useState<NotifItem[]>(cached || []);
  const [loading, setLoading] = useState(!cached);

  const load = useCallback(async () => {
    const res = await fetch("/api/notifications", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const list = data.notifications || [];
      setCached(NOTIF_CACHE_KEY, list);
      setItems(list);
      setUnreadNotifications(data.unreadCount || 0);
    }
    setLoading(false);
  }, [setUnreadNotifications]);

  useEffect(() => {
    load();
  }, [load]);

  async function markRead(id: string) {
    setItems((prev) => {
      const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
      setCached(NOTIF_CACHE_KEY, next);
      return next;
    });
    setUnreadNotifications((c) => Math.max(0, c - 1));
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    load();
  }

  async function markAllRead() {
    setItems((prev) => {
      const next = prev.map((n) => ({ ...n, isRead: true }));
      setCached(NOTIF_CACHE_KEY, next);
      return next;
    });
    setUnreadNotifications(0);
    toast("Toutes les notifications sont marquées comme lues.");
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    load();
  }

  return (
    <AppShell>
      <div className="p-5 sm:p-8 w-full space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">
              Notifications<span className="text-av">.</span>
            </h1>
            <p className="text-mute mt-0.5">
              Messages privés, messages de groupe, mentions @pseudo / @tous, tâches et annonces.
            </p>
          </div>
          <button type="button" onClick={markAllRead} className="brut-btn brut-btn-sec brut-btn-sm">
            <CheckCheck size={16} /> Tout marquer lu
          </button>
        </div>

        <PushToggleControl />

        {loading ? (
          <ListSkeleton />
        ) : items.length === 0 ? (
          <EmptyState
            title="Aucune notification"
            description="Tout est calme pour le moment !"
          />
        ) : (
          <div className="space-y-3">
            {items.map((n) => (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.isRead) markRead(n.id);
                  if (n.linkUrl) router.push(n.linkUrl);
                }}
                className={`border-2 border-ink rounded-2xl p-4 flex items-start gap-3.5 cursor-pointer transition-colors ${
                  n.isRead ? "bg-white hover:bg-bg/50" : "bg-yel shadow-brut-sm hover:bg-yel/85"
                }`}
              >
                <span className="p-2 rounded-xl border-2 border-ink bg-white flex-none">
                  {n.type === "MESSAGE" ? <MessageSquare size={16} /> : <Bell size={16} />}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-sm">{n.title}</p>
                    <span className="text-xs text-mute whitespace-nowrap">
                      {formatRelative(n.createdAt)}
                    </span>
                  </div>
                  <p className="text-sm mt-0.5">{n.content}</p>
                  {n.linkUrl && (
                    <Link
                      href={n.linkUrl}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!n.isRead) markRead(n.id);
                      }}
                      className="inline-flex text-xs font-bold text-acc hover:underline mt-1.5"
                    >
                      Ouvrir →
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
