"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  ExternalLink,
  Megaphone,
  Eye,
  Heart,
  Calendar,
  RefreshCw,
  Pencil,
  Trash2,
  Check,
  UserCheck,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CardGridSkeleton, Modal } from "@/components/Brand";
import { getCached, invalidateCached, setCached } from "@/lib/clientCache";
import { FollowerStatsPanel } from "@/components/FollowerStatsPanel";
import type { FollowerStatsPayload } from "@/lib/socialSnapshots";
import { isPlatformAutoSyncSupported, parseSocialUrl } from "@/lib/socialStats";
import { formatDateTime, POST_STATUS_LABELS, SOCIAL_PLATFORM_LABELS } from "@/lib/utils";

interface CmMember {
  id: string;
  fullName: string;
  pseudo: string;
  avatarColor: string;
  avatarUrl?: string | null;
}

interface SocialAccount {
  id: string;
  platform: string;
  handle: string;
  displayName: string;
  url: string | null;
  followersCount: number;
  postsCount: number;
  status: string;
  notes: string;
  ownerId?: string | null;
  owner?: CmMember | null;
  _count: { posts: number };
}

interface SocialPost {
  id: string;
  title: string;
  content: string;
  status: string;
  scheduledAt: string | null;
  publishedAt: string | null;
  likes: number;
  commentsCount: number;
  shares: number;
  views: number;
  account: { id: string; platform: string; handle: string; displayName: string };
  author: { fullName: string };
}

interface CommunityPayload {
  accounts: SocialAccount[];
  posts: SocialPost[];
  cmMembers?: CmMember[];
  followerStats?: FollowerStatsPayload;
  stats: {
    totalFollowers: number;
    totalPostsCount?: number;
    totalViews: number;
    totalEngagement: number;
    publishedCount: number;
    scheduledCount: number;
    draftCount: number;
  };
}

const EMPTY_FOLLOWER_STATS: FollowerStatsPayload = {
  breakdown: [],
  history: [],
  totalDelta: null,
  totalPostsDelta: null,
  topAccount: null,
};

export function CommunityClient() {
  const { user, toast } = useAuth();
  const cached = getCached<CommunityPayload>("community");
  const [accounts, setAccounts] = useState<SocialAccount[]>(cached?.accounts || []);
  const [posts, setPosts] = useState<SocialPost[]>(cached?.posts || []);
  const [cmMembers, setCmMembers] = useState<CmMember[]>(cached?.cmMembers || []);
  const [assigningOwnerId, setAssigningOwnerId] = useState<string | null>(null);
  const [followerStats, setFollowerStats] = useState<FollowerStatsPayload>(
    cached?.followerStats || EMPTY_FOLLOWER_STATS
  );
  const [stats, setStats] = useState(
    cached?.stats || {
      totalFollowers: 0,
      totalPostsCount: 0,
      totalViews: 0,
      totalEngagement: 0,
      publishedCount: 0,
      scheduledCount: 0,
      draftCount: 0,
    }
  );
  const [loading, setLoading] = useState(!cached);
  const [denied, setDenied] = useState(false);

  const [postOpen, setPostOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<SocialAccount | null>(null);
  const [accountToDelete, setAccountToDelete] = useState<SocialAccount | null>(null);
  const [savingAccount, setSavingAccount] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [syncErrors, setSyncErrors] = useState<Record<string, string>>({});
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [postForm, setPostForm] = useState({
    accountId: cached?.accounts?.[0]?.id || "",
    title: "",
    content: "",
    status: "BROUILLON",
    scheduledAt: "",
  });
  const [accForm, setAccForm] = useState({
    platform: "GITHUB",
    handle: "",
    displayName: "",
    url: "",
    followersCount: "",
    postsCount: "",
    ownerId: "",
  });

  const load = useCallback(async () => {
    const res = await fetch("/api/community", { cache: "no-store" });
    if (res.status === 403) {
      setDenied(true);
      setLoading(false);
      return;
    }
    if (res.ok) {
      const data: CommunityPayload = await res.json();
      setCached("community", data);
      setAccounts(data.accounts || []);
      setPosts(data.posts || []);
      setCmMembers(data.cmMembers || []);
      setFollowerStats(data.followerStats || EMPTY_FOLLOWER_STATS);
      setStats(data.stats);
      if (data.accounts?.[0]) {
        setPostForm((f) => (f.accountId ? f : { ...f, accountId: data.accounts[0].id }));
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function createPost(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/community", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "post", ...postForm, scheduledAt: postForm.scheduledAt || null }),
    });
    if (res.ok) {
      toast("Publication ajoutée au calendrier éditorial !");
      setPostOpen(false);
      setPostForm((f) => ({ ...f, title: "", content: "", scheduledAt: "" }));
      load();
    }
  }

  function openCreateAccount() {
    setEditingAccount(null);
    const defaultOwner = cmMembers.some((m) => m.id === user?.id) ? user?.id || "" : "";
    setAccForm({
      platform: "GITHUB",
      handle: "",
      displayName: "",
      url: "",
      followersCount: "",
      postsCount: "",
      ownerId: defaultOwner,
    });
    setAccountOpen(true);
  }

  function openEditAccount(acc: SocialAccount) {
    setEditingAccount(acc);
    setAccForm({
      platform: acc.platform,
      handle: acc.handle,
      displayName: acc.displayName,
      url: acc.url || "",
      followersCount: String(acc.followersCount),
      postsCount: String(acc.postsCount ?? 0),
      ownerId: acc.ownerId || acc.owner?.id || "",
    });
    setAccountOpen(true);
  }

  async function assignAccountOwner(acc: SocialAccount, nextOwnerId: string) {
    setAssigningOwnerId(acc.id);
    try {
      const res = await fetch("/api/community", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "account",
          id: acc.id,
          ownerId: nextOwnerId || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "Impossible de désigner ce responsable.", "error");
        return;
      }
      invalidateCached("community");
      const chosen = cmMembers.find((m) => m.id === nextOwnerId);
      toast(
        chosen
          ? `${chosen.fullName} est désormais responsable de ${acc.displayName}.`
          : `Responsable retiré pour ${acc.displayName}.`
      );
      await load();
    } finally {
      setAssigningOwnerId(null);
    }
  }

  function handleUrlChange(nextUrl: string) {
    const parsed = parseSocialUrl(nextUrl);
    setAccForm((prev) => {
      if (!parsed) return { ...prev, url: nextUrl };
      return {
        ...prev,
        url: nextUrl,
        platform: parsed.platform,
        handle: prev.handle.trim() && editingAccount ? prev.handle : parsed.handle,
        displayName: prev.displayName.trim() && editingAccount ? prev.displayName : parsed.displayName,
      };
    });
  }

  async function saveAccount(e: React.FormEvent) {
    e.preventDefault();
    setSavingAccount(true);
    try {
      const followersVal = Number(accForm.followersCount);
      if (accForm.followersCount.trim() === "" || !Number.isInteger(followersVal) || followersVal < 0) {
        toast("Indiquez un nombre d’abonnés valide (0 ou plus).", "error");
        return;
      }
      const postsVal = Number(accForm.postsCount);
      if (accForm.postsCount.trim() === "" || !Number.isInteger(postsVal) || postsVal < 0) {
        toast("Indiquez un nombre de publications valide (0 ou plus).", "error");
        return;
      }

      if (editingAccount) {
        const res = await fetch("/api/community", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: "account",
            id: editingAccount.id,
            platform: accForm.platform,
            handle: accForm.handle,
            displayName: accForm.displayName,
            url: accForm.url.trim() || null,
            followersCount: followersVal,
            postsCount: postsVal,
            ownerId: accForm.ownerId || null,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast(data.error || "Modification impossible.", "error");
          return;
        }
        setSyncErrors((prev) => {
          const next = { ...prev };
          delete next[editingAccount.id];
          return next;
        });
        invalidateCached("community");
        toast("Compte mis à jour.");
        setAccountOpen(false);
        setEditingAccount(null);
        await load();
        return;
      }

      const res = await fetch("/api/community", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "account",
          platform: accForm.platform,
          handle: accForm.handle.trim() || undefined,
          displayName: accForm.displayName.trim() || undefined,
          url: accForm.url.trim() || null,
          followersCount: followersVal,
          postsCount: postsVal,
          ownerId: accForm.ownerId || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "Ajout impossible.", "error");
        return;
      }
      invalidateCached("community");
      if (data.sync?.synced && typeof data.account?.followersCount === "number") {
        toast(
          `Compte ajouté — ${data.account.followersCount.toLocaleString("fr-FR")} abonnés récupérés (${data.sync.source}).`
        );
      } else {
        toast("Compte réseau social ajouté !");
      }
      setAccountOpen(false);
      setAccForm({
        platform: "GITHUB",
        handle: "",
        displayName: "",
        url: "",
        followersCount: "",
        postsCount: "",
        ownerId: "",
      });
      await load();
    } finally {
      setSavingAccount(false);
    }
  }

  async function refreshAccountFollowers(acc: SocialAccount) {
    if (!acc.url) {
      toast("Ajoutez d’abord une URL à ce compte.", "error");
      return;
    }
    setRefreshingId(acc.id);
    try {
      const res = await fetch("/api/community", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "account", id: acc.id, refreshStats: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "Actualisation impossible.", "error");
        return;
      }
      if (data.sync?.synced && typeof data.account?.followersCount === "number") {
        setSyncErrors((prev) => {
          const next = { ...prev };
          delete next[acc.id];
          return next;
        });
        invalidateCached("community");
        toast(
          `${data.account.displayName || acc.displayName} actualisé : ${data.account.followersCount.toLocaleString("fr-FR")} abonnés.`
        );
        await load();
      } else {
        const msg = data.sync?.reason || "Synchronisation indisponible pour ce compte.";
        setSyncErrors((prev) => ({ ...prev, [acc.id]: msg }));
        toast(msg, "error");
      }
    } finally {
      setRefreshingId(null);
    }
  }

  async function confirmDeleteAccount() {
    if (!accountToDelete) return;
    setDeletingAccount(true);
    try {
      const res = await fetch(
        `/api/community?kind=account&id=${encodeURIComponent(accountToDelete.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "Suppression impossible.", "error");
        return;
      }
      invalidateCached("community");
      toast("Compte supprimé.");
      setAccountToDelete(null);
      await load();
    } finally {
      setDeletingAccount(false);
    }
  }

  async function updatePostStatus(id: string, status: string) {
    const res = await fetch("/api/community", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) load();
  }

  if (loading) return <AppShell><div className="p-5 sm:p-8 w-full"><CardGridSkeleton /></div></AppShell>;
  if (denied) {
    return (
      <AppShell>
        <div className="p-8 max-w-lg mx-auto">
          <div className="brut-card p-8 text-center space-y-2">
            <Megaphone size={32} className="mx-auto text-hi" />
            <h1 className="text-xl font-bold">Espace réservé</h1>
            <p className="text-sm text-mute">
              L’espace Community Management est strictement réservé aux Community Managers autorisés.
            </p>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="p-5 sm:p-8 w-full space-y-7">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <span className="brut-tag brut-tag-yel text-[11px] mb-1.5">Espace réservé</span>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">
              Community Management<span className="text-av">.</span>
            </h1>
            <p className="text-mute mt-0.5">
              Réseaux sociaux, calendrier éditorial et statistiques d’AhluuDev.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={openCreateAccount} className="brut-btn brut-btn-sec brut-btn-sm">
              <Plus size={15} /> Ajouter un compte
            </button>
            <button type="button" onClick={() => setPostOpen(true)} className="brut-btn brut-btn-sm">
              <Plus size={15} /> Planifier un post
            </button>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="brut-card p-4">
            <p className="text-xs font-bold text-mute uppercase">Abonnés cumulés</p>
            <p className="text-2xl font-bold mt-1">{stats.totalFollowers.toLocaleString("fr-FR")}</p>
          </div>
          <div className="brut-announce !p-4">
            <p className="text-xs font-bold uppercase">Contenus</p>
            <p className="text-2xl font-bold mt-1">
              {(stats.totalPostsCount ?? 0).toLocaleString("fr-FR")}{" "}
              <span className="text-sm font-semibold">publications</span>
            </p>
          </div>
        </div>

        {/* Accounts */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Comptes réseaux sociaux ({accounts.length})</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {accounts.map((acc) => {
              const autoSync = isPlatformAutoSyncSupported(acc.platform);
              const isRefreshing = refreshingId === acc.id;
              return (
                <div key={acc.id} className="brut-card p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="brut-tag bg-tint">{SOCIAL_PLATFORM_LABELS[acc.platform] || acc.platform}</span>
                    <div className="flex items-center gap-1">
                      {acc.url && (
                        <button
                          type="button"
                          onClick={() => refreshAccountFollowers(acc)}
                          disabled={isRefreshing}
                          aria-label="Actualiser les abonnés"
                          title={
                            autoSync
                              ? "Actualiser le nombre d’abonnés depuis l’URL"
                              : "Tenter une actualisation (plateforme souvent protégée)"
                          }
                          className="p-1.5 rounded-lg border-2 border-ink bg-white hover:bg-tint transition-colors disabled:opacity-50"
                        >
                          <RefreshCw size={13} className={isRefreshing ? "animate-spin" : ""} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditAccount(acc)}
                        aria-label="Modifier le compte"
                        title="Modifier le compte"
                        className="p-1.5 rounded-lg border-2 border-ink bg-white hover:bg-yel transition-colors"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setAccountToDelete(acc)}
                        aria-label="Supprimer le compte"
                        title="Supprimer le compte"
                        className="p-1.5 rounded-lg border-2 border-ink bg-white hover:bg-[#FFD6E5] text-hi transition-colors"
                      >
                        <Trash2 size={13} />
                      </button>
                      {acc.url && (
                        <a
                          href={acc.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="Ouvrir le profil"
                          title="Ouvrir le profil"
                          className="p-1.5 rounded-lg text-acc hover:bg-tint transition-colors"
                        >
                          <ExternalLink size={14} />
                        </a>
                      )}
                    </div>
                  </div>
                  <div>
                    <h3 className="font-bold text-lg">{acc.displayName}</h3>
                    <p className="text-xs text-mute font-semibold">{acc.handle}</p>
                  </div>
                  <div className="pt-2 border-t border-line grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-mute">Abonnés</p>
                      <p className="font-bold text-base">
                        {acc.followersCount.toLocaleString("fr-FR")}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-mute">Publications</p>
                      <p className="font-bold text-base text-acc">
                        {(acc.postsCount ?? 0).toLocaleString("fr-FR")}
                      </p>
                    </div>
                  </div>
                  <div className="pt-2.5 border-t border-line space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-bold text-mute">
                        <UserCheck size={13} /> Responsable CM
                      </span>
                      {acc.owner ? (
                        <span className="inline-flex items-center gap-1.5 min-w-0 font-bold text-ink">
                          <Avatar
                            name={acc.owner.fullName}
                            color={acc.owner.avatarColor}
                            url={acc.owner.avatarUrl}
                            size={20}
                          />
                          <span className="truncate">{acc.owner.fullName}</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-mute">Non assigné</span>
                      )}
                    </div>
                    <select
                      aria-label={`Responsable de ${acc.displayName}`}
                      disabled={assigningOwnerId === acc.id}
                      value={acc.owner?.id || acc.ownerId || ""}
                      onChange={(e) => assignAccountOwner(acc, e.target.value)}
                      className="w-full text-xs font-semibold border border-line rounded-lg px-2.5 py-1.5 bg-bg hover:border-ink transition-colors disabled:opacity-60"
                    >
                      <option value="">— Non assigné —</option>
                      {acc.owner && !cmMembers.some((m) => m.id === acc.owner!.id) && (
                        <option value={acc.owner.id}>
                          {acc.owner.fullName} (@{acc.owner.pseudo})
                        </option>
                      )}
                      {cmMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName} (@{m.pseudo})
                        </option>
                      ))}
                    </select>
                  </div>
                  {!autoSync && (
                    <p className="text-[11px] text-mute">
                      Saisie manuelle (X ne publie pas le compteur sans API officielle).
                    </p>
                  )}
                  {syncErrors[acc.id] && (
                    <p className="text-[11px] font-semibold bg-yel border-2 border-ink rounded-lg px-2 py-1 text-ink">
                      {syncErrors[acc.id]}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Follower & publication statistics */}
        <FollowerStatsPanel
          followerStats={followerStats}
          totalFollowers={stats.totalFollowers}
          totalPosts={stats.totalPostsCount ?? 0}
        />

        {/* Editorial calendar */}
        <section className="brut-card p-5 space-y-3">
          <h2 className="text-lg font-bold">Calendrier éditorial & publications ({posts.length})</h2>
          <div>
            {posts.map((p) => (
              <div key={p.id} className="brut-trow flex-wrap sm:flex-nowrap">
                <div className="flex-1 min-w-[200px]">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="brut-tag text-[11px] bg-bg">
                      {SOCIAL_PLATFORM_LABELS[p.account.platform] || p.account.platform}
                    </span>
                    <span className="text-xs text-mute">{p.account.handle}</span>
                  </div>
                  <p className="font-bold mt-1">{p.title}</p>
                  <p className="text-xs text-mute line-clamp-1">{p.content}</p>
                </div>
                <div className="flex items-center gap-3 text-xs text-mute">
                  {p.status === "PUBLIE" ? (
                    <>
                      <span className="inline-flex items-center gap-1"><Eye size={13} /> {p.views}</span>
                      <span className="inline-flex items-center gap-1"><Heart size={13} /> {p.likes}</span>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={13} /> {formatDateTime(p.scheduledAt)}
                    </span>
                  )}
                </div>
                <select
                  value={p.status}
                  onChange={(e) => updatePostStatus(p.id, e.target.value)}
                  className="brut-field !w-auto !min-h-[34px] !text-xs font-bold"
                >
                  {Object.entries(POST_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </section>
      </div>

      <Modal open={postOpen} onClose={() => setPostOpen(false)} title="Planifier une publication">
        <form onSubmit={createPost} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Compte *</label>
            <select className="brut-field" value={postForm.accountId} onChange={(e) => setPostForm({ ...postForm, accountId: e.target.value })}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{SOCIAL_PLATFORM_LABELS[a.platform]} — {a.handle}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Titre *</label>
            <input required className="brut-field" value={postForm.title} onChange={(e) => setPostForm({ ...postForm, title: e.target.value })} />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Légende / Texte *</label>
            <textarea required rows={3} className="brut-field !py-2" value={postForm.content} onChange={(e) => setPostForm({ ...postForm, content: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Statut</label>
              <select className="brut-field" value={postForm.status} onChange={(e) => setPostForm({ ...postForm, status: e.target.value })}>
                {Object.entries(POST_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Date prévue</label>
              <input type="datetime-local" className="brut-field" value={postForm.scheduledAt} onChange={(e) => setPostForm({ ...postForm, scheduledAt: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPostOpen(false)} className="brut-btn brut-btn-sec">Annuler</button>
            <button type="submit" className="brut-btn">Enregistrer</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={accountOpen}
        onClose={() => {
          if (savingAccount) return;
          setAccountOpen(false);
          setEditingAccount(null);
        }}
        title={editingAccount ? "Modifier le compte social" : "Ajouter un compte social"}
        subtitle={
          editingAccount
            ? "Mettez à jour l’URL, le nom, les abonnés ou les publications."
            : "Collez l’URL du profil et renseignez le nombre d’abonnés et de publications."
        }
      >
        <form onSubmit={saveAccount} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">URL du profil</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                className="brut-field flex-1"
                value={accForm.url}
                onChange={(e) => handleUrlChange(e.target.value)}
                placeholder="https://www.instagram.com/ahluu_dev ou https://github.com/AhluuDev"
              />
              {accForm.url.trim() && parseSocialUrl(accForm.url) && (
                <span
                  aria-label="Profil détecté"
                  title="Profil détecté"
                  className="w-8 h-8 rounded-full bg-[#22C55E] text-white border-2 border-ink flex items-center justify-center shrink-0 shadow-[2px_2px_0_#141414]"
                >
                  <Check size={16} strokeWidth={3} />
                </span>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Plateforme</label>
              <select
                className="brut-field"
                value={accForm.platform}
                onChange={(e) => setAccForm({ ...accForm, platform: e.target.value })}
              >
                {Object.entries(SOCIAL_PLATFORM_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Handle *</label>
              <input
                required
                className="brut-field"
                value={accForm.handle}
                onChange={(e) => setAccForm({ ...accForm, handle: e.target.value })}
                placeholder="@ahluudev"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Nom d’affichage *</label>
            <input
              required
              className="brut-field"
              value={accForm.displayName}
              onChange={(e) => setAccForm({ ...accForm, displayName: e.target.value })}
              placeholder="AhluuDev"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Abonnés *</label>
              <input
                required
                type="number"
                min={0}
                className="brut-field"
                value={accForm.followersCount}
                onChange={(e) => setAccForm({ ...accForm, followersCount: e.target.value })}
                placeholder="Ex. 7, 150..."
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Publications *</label>
              <input
                required
                type="number"
                min={0}
                className="brut-field"
                value={accForm.postsCount}
                onChange={(e) => setAccForm({ ...accForm, postsCount: e.target.value })}
                placeholder="Ex. 0, 12..."
              />
            </div>
          </div>
          <div>
            <label htmlFor="cm-account-owner" className="block text-sm font-bold mb-1">
              Responsable (équipe CM)
            </label>
            <select
              id="cm-account-owner"
              className="brut-field"
              value={accForm.ownerId}
              onChange={(e) => setAccForm({ ...accForm, ownerId: e.target.value })}
            >
              <option value="">— Non assigné —</option>
              {cmMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} (@{m.pseudo})
                </option>
              ))}
            </select>
            {cmMembers.length === 0 && (
              <p className="text-xs text-mute mt-1">
                Aucun membre n’a encore le rôle Community Manager dans l’administration.
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={savingAccount}
              onClick={() => {
                setAccountOpen(false);
                setEditingAccount(null);
              }}
              className="brut-btn brut-btn-sec"
            >
              Annuler
            </button>
            <button type="submit" disabled={savingAccount} className="brut-btn">
              {savingAccount
                ? "Synchronisation..."
                : editingAccount
                ? "Enregistrer"
                : "Ajouter"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!accountToDelete}
        onClose={() => !deletingAccount && setAccountToDelete(null)}
        title="Supprimer ce compte ?"
        subtitle={
          accountToDelete
            ? `« ${accountToDelete.displayName} » (${accountToDelete.handle}) et ses publications liées seront supprimés définitivement.`
            : undefined
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={deletingAccount}
            onClick={() => setAccountToDelete(null)}
            className="brut-btn brut-btn-sec"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={deletingAccount}
            onClick={confirmDeleteAccount}
            className="brut-btn brut-btn-danger"
          >
            <Trash2 size={15} />
            {deletingAccount ? "Suppression..." : "Supprimer"}
          </button>
        </div>
      </Modal>
    </AppShell>
  );
}
