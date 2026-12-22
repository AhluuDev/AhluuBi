"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { EmptyState, PageLoader } from "@/components/Brand";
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

export default function NotificationsPage() {
  const { user, setUnreadNotifications, toast } = useAuth();
  const [items, setItems] = useState<NotifItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const res = await fetch("/api/notifications", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setItems(data.notifications || []);
      setUnreadNotifications(data.unreadCount || 0);
    }
    setLoading(false);
  }, [setUnreadNotifications]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  async function markRead(id: string) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    load();
  }

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    toast("Toutes les notifications sont marquées comme lues.");
    load();
  }

  return (
    <AppShell>
      <div className="p-5 sm:p-8 max-w-[820px] mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">
              Notifications<span className="text-av">.</span>
            </h1>
            <p className="text-mute mt-0.5">
              Tâches assignées, mentions @pseudo, annonces et demandes d’équipe.
            </p>
          </div>
          <button type="button" onClick={markAllRead} className="brut-btn brut-btn-sec brut-btn-sm">
            <CheckCheck size={16} /> Tout marquer lu
          </button>
        </div>

        {loading ? (
          <PageLoader />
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
                onClick={() => !n.isRead && markRead(n.id)}
                className={`border-2 border-ink rounded-2xl p-4 flex items-start gap-3.5 cursor-pointer transition-colors ${
                  n.isRead ? "bg-white" : "bg-yel shadow-brut-sm"
                }`}
              >
                <span className="p-2 rounded-xl border-2 border-ink bg-white flex-none">
                  <Bell size={16} />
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
                      onClick={(e) => e.stopPropagation()}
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
