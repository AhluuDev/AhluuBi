"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Hash, Lock, Plus, MessageSquare } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, ListSkeleton, Modal, PageLoader, SkeletonBlock } from "@/components/Brand";
import { ChatPanel } from "@/components/ChatPanel";
import { PushBanner, PushToggleControl } from "@/components/PushNotifications";
import { getCached, setCached } from "@/lib/clientCache";

interface ChannelItem {
  id: string;
  slug: string;
  name: string;
  displayName: string;
  description: string;
  type: string;
  isPrivate: boolean;
  dmPartner: { id: string; fullName: string; pseudo: string; avatarColor: string; avatarUrl: string | null } | null;
  lastMessage: {
    content: string;
    createdAt?: string;
    authorId?: string;
    author: { fullName: string };
  } | null;
}

const CHANNEL_POLL_MS = 20000;

function channelSeenKey(userId: string) {
  return `ahluu_channel_seen_${userId}`;
}

function readChannelSeen(userId: string): Record<string, string> | null {
  try {
    const raw = localStorage.getItem(channelSeenKey(userId));
    return raw ? (JSON.parse(raw) as Record<string, string>) : null;
  } catch {
    return null;
  }
}

function writeChannelSeen(userId: string, map: Record<string, string>) {
  try {
    localStorage.setItem(channelSeenKey(userId), JSON.stringify(map));
  } catch {
    // storage unavailable (private mode) — dots simply stay in memory
  }
}

function UnreadDot() {
  return (
    <span
      aria-label="Nouveaux messages"
      title="Nouveaux messages"
      className="ml-auto w-2.5 h-2.5 rounded-full bg-hi border border-ink flex-none animate-pulse"
    />
  );
}

function MessagesContent() {
  const { user, toast } = useAuth();
  const searchParams = useSearchParams();
  const initialChannel = searchParams.get("channel");

  const cachedChannels = getCached<ChannelItem[]>("channels");
  const [channels, setChannels] = useState<ChannelItem[]>(cachedChannels || []);
  const [activeId, setActiveId] = useState<string>(() => {
    if (!cachedChannels?.length) return "";
    if (initialChannel && cachedChannels.some((c) => c.id === initialChannel)) return initialChannel;
    return (cachedChannels.find((c) => c.slug === "general") || cachedChannels[0]).id;
  });
  const [loading, setLoading] = useState(!cachedChannels);
  const [channelSeen, setChannelSeen] = useState<Record<string, string>>({});
  const [seenReady, setSeenReady] = useState(false);
  const channelsRef = useRef<ChannelItem[]>(cachedChannels || []);
  channelsRef.current = channels;

  const [dmModalOpen, setDmModalOpen] = useState(false);
  const [members, setMembers] = useState<{ id: string; fullName: string; pseudo: string; avatarColor: string; avatarUrl?: string | null }[]>([]);
  const [newChOpen, setNewChOpen] = useState(false);
  const [newChName, setNewChName] = useState("");
  const [newChDesc, setNewChDesc] = useState("");

  useEffect(() => {
    if (!user?.id) {
      setChannelSeen({});
      setSeenReady(false);
      return;
    }
    const stored = readChannelSeen(user.id);
    if (stored) {
      setChannelSeen(stored);
      setSeenReady(true);
    } else {
      const initial = { __baseline: new Date().toISOString() };
      writeChannelSeen(user.id, initial);
      setChannelSeen(initial);
      setSeenReady(true);
    }
  }, [user?.id]);

  const markChannelSeen = useCallback(
    (chId: string, lastMsgIso?: string) => {
      if (!user?.id || !chId) return;
      const lastMs = lastMsgIso ? new Date(lastMsgIso).getTime() : 0;
      const stamp = new Date(Math.max(Date.now(), lastMs) + 1).toISOString();
      setChannelSeen((prev) => {
        const prevMs = prev[chId] ? new Date(prev[chId]).getTime() : 0;
        const nextMs = new Date(stamp).getTime();
        if (prevMs >= nextMs) return prev;
        const next = { ...prev, [chId]: stamp };
        writeChannelSeen(user.id, next);
        return next;
      });
    },
    [user?.id]
  );

  const loadChannels = useCallback(async (preferredChannelId?: string) => {
    const res = await fetch("/api/channels", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const list: ChannelItem[] = data.channels || [];
      setCached("channels", list);
      setChannels(list);
      setActiveId((prev) => {
        if (preferredChannelId && list.some((c) => c.id === preferredChannelId)) {
          return preferredChannelId;
        }
        if (initialChannel && list.some((c) => c.id === initialChannel) && !prev) {
          return initialChannel;
        }
        if (prev && list.some((c) => c.id === prev)) return prev;
        if (initialChannel && list.some((c) => c.id === initialChannel)) {
          return initialChannel;
        }
        if (list.length > 0) {
          return (list.find((c) => c.slug === "general") || list[0]).id;
        }
        return "";
      });
    }
    setLoading(false);
  }, [initialChannel]);

  useEffect(() => {
    loadChannels(initialChannel || undefined);
  }, [loadChannels, initialChannel]);

  useEffect(() => {
    if (!user?.id) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        loadChannels();
      }
    }, CHANNEL_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") loadChannels();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user?.id, loadChannels]);

  useEffect(() => {
    if (!seenReady || !activeId) return;
    const active = channelsRef.current.find((c) => c.id === activeId);
    markChannelSeen(activeId, active?.lastMessage?.createdAt);
  }, [seenReady, activeId, channels, markChannelSeen]);

  const selectChannel = useCallback(
    (ch: ChannelItem) => {
      setActiveId(ch.id);
      markChannelSeen(ch.id, ch.lastMessage?.createdAt);
    },
    [markChannelSeen]
  );

  const hasUnread = useCallback(
    (ch: ChannelItem): boolean => {
      if (!seenReady || !user?.id || ch.id === activeId) return false;
      const lastIso = ch.lastMessage?.createdAt;
      if (!lastIso) return false;
      if (ch.lastMessage?.authorId === user.id) return false;
      const lastMs = new Date(lastIso).getTime();
      const seenIso = channelSeen[ch.id] || channelSeen.__baseline;
      if (!seenIso) return false;
      return lastMs > new Date(seenIso).getTime();
    },
    [seenReady, user?.id, activeId, channelSeen]
  );

  async function openDmModal() {
    setDmModalOpen(true);
    const res = await fetch("/api/members");
    if (res.ok) {
      const data = await res.json();
      setMembers((data.members || []).filter((m: { id: string }) => m.id !== user?.id));
    }
  }

  async function startDm(targetUserId: string) {
    const res = await fetch("/api/channels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "DM", targetUserId }),
    });
    const data = await res.json();
    if (res.ok) {
      setDmModalOpen(false);
      await loadChannels(data.channel.id);
    }
  }

  async function createChannel(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/channels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "GENERAL", name: newChName, description: newChDesc }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Erreur.", "error");
      return;
    }
    toast("Canal créé !");
    setNewChOpen(false);
    setNewChName("");
    setNewChDesc("");
    await loadChannels(data.channel.id);
  }

  const activeChannel = channels.find((c) => c.id === activeId);
  const publicChannels = channels.filter((c) => ["GENERAL", "POLE", "TEAM"].includes(c.type));
  const projectChannels = channels.filter((c) => c.type === "PROJECT" || c.type === "HACKATHON");
  const dmChannels = channels.filter((c) => c.type === "DM");
  const publicUnread = publicChannels.filter(hasUnread).length;
  const projectUnread = projectChannels.filter(hasUnread).length;
  const dmUnread = dmChannels.filter(hasUnread).length;

  return (
    <div className="h-[calc(100vh-3.5rem)] lg:h-screen flex flex-col md:flex-row">
      {/* Channels list */}
      <aside className="w-full md:w-[270px] flex-none border-b-2 md:border-b-0 md:border-r-2 border-ink bg-white flex flex-col max-h-[240px] md:max-h-full">
        <div className="px-4 py-4 border-b-2 border-ink flex items-center justify-between">
          <h1 className="text-xl font-bold tracking-tight">
            Messagerie<span className="text-av">.</span>
          </h1>
          <div className="flex items-center gap-1.5">
            <PushToggleControl compact />
            {user?.role === "ADMIN" && (
              <button
                type="button"
                onClick={() => setNewChOpen(true)}
                className="p-1.5 rounded-lg border-2 border-ink bg-bg hover:bg-tint"
                title="Créer un canal"
              >
                <Hash size={15} />
              </button>
            )}
            <button
              type="button"
              onClick={openDmModal}
              className="p-1.5 rounded-lg border-2 border-ink bg-yel hover:bg-av"
              title="Nouveau message privé"
            >
              <Plus size={15} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {loading ? (
            <div className="space-y-2 p-1">
              {[0, 1, 2, 3, 4].map((i) => (
                <SkeletonBlock key={i} className="h-9 w-full" />
              ))}
            </div>
          ) : (
            <>
              <div>
                <div className="flex items-center gap-1.5 px-2 mb-1">
                  <p className="text-[11px] font-bold uppercase text-mute">Canaux</p>
                  {publicUnread > 0 && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-hi text-white leading-none">
                      {publicUnread}
                    </span>
                  )}
                </div>
                {publicChannels.map((ch) => {
                  const unread = hasUnread(ch);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => selectChannel(ch)}
                      className={`w-full text-left flex items-center gap-2 px-2.5 py-2 rounded-xl text-sm border-2 transition-colors ${
                        activeId === ch.id
                          ? "bg-yel border-ink font-bold shadow-brut-sm"
                          : unread
                          ? "border-transparent font-bold text-ink hover:bg-tint"
                          : "border-transparent font-medium hover:bg-tint"
                      }`}
                    >
                      <Hash size={15} className="text-mute flex-none" />
                      <span className="truncate">{ch.name}</span>
                      {unread && <UnreadDot />}
                    </button>
                  );
                })}
              </div>

              {projectChannels.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 px-2 mb-1">
                    <p className="text-[11px] font-bold uppercase text-mute">
                      Projets & Hackathons
                    </p>
                    {projectUnread > 0 && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-hi text-white leading-none">
                        {projectUnread}
                      </span>
                    )}
                  </div>
                  {projectChannels.map((ch) => {
                    const unread = hasUnread(ch);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => selectChannel(ch)}
                        className={`w-full text-left flex items-center gap-2 px-2.5 py-2 rounded-xl text-sm border-2 transition-colors ${
                          activeId === ch.id
                            ? "bg-yel border-ink font-bold shadow-brut-sm"
                            : unread
                            ? "border-transparent font-bold text-ink hover:bg-tint"
                            : "border-transparent font-medium hover:bg-tint"
                        }`}
                      >
                        <Lock size={13} className="text-acc flex-none" />
                        <span className="truncate">{ch.name}</span>
                        {unread && <UnreadDot />}
                      </button>
                    );
                  })}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between px-2 mb-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-[11px] font-bold uppercase text-mute">Messages privés</p>
                    {dmUnread > 0 && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-hi text-white leading-none">
                        {dmUnread}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={openDmModal}
                    className="text-[11px] font-bold text-acc hover:underline"
                  >
                    + Écrire
                  </button>
                </div>
                {dmChannels.map((ch) => {
                  const unread = hasUnread(ch);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => selectChannel(ch)}
                      className={`w-full text-left flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-sm border-2 transition-colors ${
                        activeId === ch.id
                          ? "bg-yel border-ink font-bold shadow-brut-sm"
                          : unread
                          ? "border-transparent font-bold text-ink hover:bg-tint"
                          : "border-transparent font-medium hover:bg-tint"
                      }`}
                    >
                      {ch.dmPartner ? (
                        <Avatar
                          name={ch.dmPartner.fullName}
                          color={ch.dmPartner.avatarColor}
                          url={ch.dmPartner.avatarUrl}
                          size={22}
                        />
                      ) : (
                        <MessageSquare size={15} />
                      )}
                      <span className="truncate">{ch.displayName}</span>
                      {unread && <UnreadDot />}
                    </button>
                  );
                })}
                {dmChannels.length === 0 && (
                  <p className="text-xs text-mute px-2 py-1">Aucune conversation privée.</p>
                )}
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Active chat area */}
      <div className="flex-1 min-w-0 bg-bg overflow-hidden flex flex-col">
        <PushBanner />
        <div className="flex-1 min-h-0 p-3 sm:p-5 overflow-hidden">
          {activeChannel ? (
            <div className="h-full border-2 border-ink rounded-2xl overflow-hidden shadow-brut">
              <ChatPanel
                key={activeChannel.id}
                channelId={activeChannel.id}
                channelTitle={
                  activeChannel.type === "DM"
                    ? activeChannel.displayName
                    : `#${activeChannel.name}`
                }
                channelDescription={activeChannel.description}
              />
            </div>
          ) : loading ? (
            <div className="p-4">
              <ListSkeleton count={4} />
            </div>
          ) : (
            <PageLoader label="Sélectionnez un canal..." />
          )}
        </div>
      </div>

      {/* Start DM modal */}
      <Modal open={dmModalOpen} onClose={() => setDmModalOpen(false)} title="Nouveau message privé">
        <div className="space-y-2 max-h-[360px] overflow-y-auto">
          {members.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => startDm(m.id)}
              className="w-full text-left flex items-center gap-3 p-2.5 rounded-xl border-2 border-ink bg-white hover:bg-tint transition-colors"
            >
              <Avatar name={m.fullName} color={m.avatarColor} url={m.avatarUrl} size={32} />
              <div>
                <p className="font-bold text-sm">{m.fullName}</p>
                <p className="text-xs text-mute">@{m.pseudo}</p>
              </div>
            </button>
          ))}
        </div>
      </Modal>

      {/* Create Channel modal */}
      <Modal open={newChOpen} onClose={() => setNewChOpen(false)} title="Créer un canal collectif">
        <form onSubmit={createChannel} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Nom du canal *</label>
            <input
              required
              className="brut-field"
              value={newChName}
              onChange={(e) => setNewChName(e.target.value)}
              placeholder="ex. freelance"
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Description</label>
            <input
              className="brut-field"
              value={newChDesc}
              onChange={(e) => setNewChDesc(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNewChOpen(false)} className="brut-btn brut-btn-sec">Annuler</button>
            <button type="submit" className="brut-btn">Créer</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function MessagesPage() {
  return (
    <AppShell>
      <Suspense fallback={<PageLoader />}>
        <MessagesContent />
      </Suspense>
    </AppShell>
  );
}
