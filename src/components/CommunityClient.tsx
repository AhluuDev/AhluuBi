"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, ExternalLink, Megaphone, Eye, Heart, Calendar } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { CardGridSkeleton, Modal } from "@/components/Brand";
import { getCached, setCached } from "@/lib/clientCache";
import { formatDateTime, POST_STATUS_LABELS, SOCIAL_PLATFORM_LABELS } from "@/lib/utils";

interface SocialAccount {
  id: string;
  platform: string;
  handle: string;
  displayName: string;
  url: string | null;
  followersCount: number;
  engagementRate: number;
  status: string;
  notes: string;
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
  stats: {
    totalFollowers: number;
    totalViews: number;
    totalEngagement: number;
    publishedCount: number;
    scheduledCount: number;
    draftCount: number;
  };
}

export function CommunityClient() {
  const { toast } = useAuth();
  const cached = getCached<CommunityPayload>("community");
  const [accounts, setAccounts] = useState<SocialAccount[]>(cached?.accounts || []);
  const [posts, setPosts] = useState<SocialPost[]>(cached?.posts || []);
  const [stats, setStats] = useState(
    cached?.stats || {
      totalFollowers: 0,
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
  const [postForm, setPostForm] = useState({
    accountId: cached?.accounts?.[0]?.id || "",
    title: "",
    content: "",
    status: "BROUILLON",
    scheduledAt: "",
  });
  const [accForm, setAccForm] = useState({
    platform: "INSTAGRAM",
    handle: "",
    displayName: "",
    url: "",
    followersCount: 0,
    engagementRate: 0,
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

  async function createAccount(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/community", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "account",
        ...accForm,
        followersCount: Number(accForm.followersCount),
        engagementRate: Number(accForm.engagementRate),
      }),
    });
    if (res.ok) {
      toast("Compte réseau social ajouté !");
      setAccountOpen(false);
      setAccForm({ platform: "INSTAGRAM", handle: "", displayName: "", url: "", followersCount: 0, engagementRate: 0 });
      load();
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

  if (loading) return <AppShell><div className="p-5 sm:p-8 max-w-[1200px] mx-auto"><CardGridSkeleton /></div></AppShell>;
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
      <div className="p-5 sm:p-8 max-w-[1200px] mx-auto space-y-7">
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
            <button type="button" onClick={() => setAccountOpen(true)} className="brut-btn brut-btn-sec brut-btn-sm">
              <Plus size={15} /> Ajouter un compte
            </button>
            <button type="button" onClick={() => setPostOpen(true)} className="brut-btn brut-btn-sm">
              <Plus size={15} /> Planifier un post
            </button>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="brut-card p-4">
            <p className="text-xs font-bold text-mute uppercase">Abonnés cumulés</p>
            <p className="text-2xl font-bold mt-1">{stats.totalFollowers.toLocaleString("fr-FR")}</p>
          </div>
          <div className="brut-card p-4">
            <p className="text-xs font-bold text-mute uppercase">Vues totales</p>
            <p className="text-2xl font-bold mt-1">{stats.totalViews.toLocaleString("fr-FR")}</p>
          </div>
          <div className="brut-card p-4">
            <p className="text-xs font-bold text-mute uppercase">Interactions</p>
            <p className="text-2xl font-bold mt-1">{stats.totalEngagement.toLocaleString("fr-FR")}</p>
          </div>
          <div className="brut-announce !p-4">
            <p className="text-xs font-bold uppercase">Contenus</p>
            <p className="text-lg font-bold mt-1">
              {stats.publishedCount} publiés · {stats.scheduledCount} planifiés
            </p>
          </div>
        </div>

        {/* Accounts */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Comptes réseaux sociaux ({accounts.length})</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {accounts.map((acc) => (
              <div key={acc.id} className="brut-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="brut-tag bg-tint">{SOCIAL_PLATFORM_LABELS[acc.platform] || acc.platform}</span>
                  {acc.url && (
                    <a href={acc.url} target="_blank" rel="noreferrer" className="text-acc hover:underline">
                      <ExternalLink size={15} />
                    </a>
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-lg">{acc.displayName}</h3>
                  <p className="text-xs text-mute font-semibold">{acc.handle}</p>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-line text-xs">
                  <div>
                    <p className="text-mute">Abonnés</p>
                    <p className="font-bold text-sm">{acc.followersCount.toLocaleString("fr-FR")}</p>
                  </div>
                  <div>
                    <p className="text-mute">Engagement</p>
                    <p className="font-bold text-sm text-acc">{acc.engagementRate} %</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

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

      <Modal open={accountOpen} onClose={() => setAccountOpen(false)} title="Ajouter un compte social">
        <form onSubmit={createAccount} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Plateforme</label>
              <select className="brut-field" value={accForm.platform} onChange={(e) => setAccForm({ ...accForm, platform: e.target.value })}>
                {Object.entries(SOCIAL_PLATFORM_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Handle *</label>
              <input required className="brut-field" value={accForm.handle} onChange={(e) => setAccForm({ ...accForm, handle: e.target.value })} placeholder="@ahluudev" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Nom d’affichage *</label>
            <input required className="brut-field" value={accForm.displayName} onChange={(e) => setAccForm({ ...accForm, displayName: e.target.value })} />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">URL</label>
            <input type="url" className="brut-field" value={accForm.url} onChange={(e) => setAccForm({ ...accForm, url: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Abonnés</label>
              <input type="number" className="brut-field" value={accForm.followersCount} onChange={(e) => setAccForm({ ...accForm, followersCount: Number(e.target.value) })} />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Taux engagement (%)</label>
              <input type="number" step="0.1" className="brut-field" value={accForm.engagementRate} onChange={(e) => setAccForm({ ...accForm, engagementRate: Number(e.target.value) })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAccountOpen(false)} className="brut-btn brut-btn-sec">Annuler</button>
            <button type="submit" className="brut-btn">Ajouter</button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
