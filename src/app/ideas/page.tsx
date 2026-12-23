"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, ArrowBigUp, CheckCircle2, Rocket, XCircle, Pencil, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CategoryTag, ListSkeleton, Modal } from "@/components/Brand";
import { getCached, invalidateCached, setCached } from "@/lib/clientCache";
import { formatRelative, IDEA_STATUS_LABELS } from "@/lib/utils";

interface IdeaItem {
  id: string;
  title: string;
  description: string;
  status: string;
  voteCount: number;
  hasVoted: boolean;
  createdAt: string;
  pole: { id: string; slug: string; name: string } | null;
  author: { id: string; fullName: string; pseudo: string; avatarColor: string };
  project: { id: string; name: string } | null;
}

export default function IdeasPage() {
  const { user, toast } = useAuth();
  const cachedIdeas = getCached<IdeaItem[]>("ideas:popular");
  const cachedPoles = getCached<{ id: string; name: string }[]>("teams");
  const [ideas, setIdeas] = useState<IdeaItem[]>(cachedIdeas || []);
  const [poles, setPoles] = useState<{ id: string; name: string }[]>(cachedPoles || []);
  const [loading, setLoading] = useState(!cachedIdeas);
  const [sort, setSort] = useState("popular");
  const [createOpen, setCreateOpen] = useState(false);
  const [editingIdea, setEditingIdea] = useState<IdeaItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [poleId, setPoleId] = useState("");
  const [ideaToDelete, setIdeaToDelete] = useState<IdeaItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadIdeas = useCallback(async () => {
    const cacheKey = `ideas:${sort}`;
    const hit = getCached<IdeaItem[]>(cacheKey);
    if (hit) {
      setIdeas(hit);
      setLoading(false);
    }
    const iRes = await fetch(`/api/ideas?sort=${sort}`, { cache: "no-store" });
    if (iRes.ok) {
      const d = await iRes.json();
      const list: IdeaItem[] = d.ideas || [];
      setCached(cacheKey, list);
      setIdeas(list);
    }
    setLoading(false);
  }, [sort]);

  useEffect(() => {
    loadIdeas();
  }, [loadIdeas]);

  useEffect(() => {
    fetch("/api/teams")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.poles) {
          setCached("teams", d.poles);
          setPoles(d.poles);
        }
      });
  }, []);

  async function toggleVote(ideaId: string) {
    setIdeas((prev) =>
      prev.map((i) =>
        i.id === ideaId
          ? {
              ...i,
              hasVoted: !i.hasVoted,
              voteCount: Math.max(0, i.voteCount + (i.hasVoted ? -1 : 1)),
            }
          : i
      )
    );
    const res = await fetch("/api/ideas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ideaId, toggleVote: true }),
    });
    if (res.ok) {
      const data = await res.json();
      setIdeas((prev) => {
        const next = prev.map((i) =>
          i.id === ideaId ? { ...i, hasVoted: data.hasVoted, voteCount: data.voteCount } : i
        );
        setCached(`ideas:${sort}`, next);
        return next;
      });
    } else {
      loadIdeas();
    }
  }

  async function handleAction(ideaId: string, body: Record<string, unknown>, msg: string) {
    const res = await fetch("/api/ideas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ideaId, ...body }),
    });
    if (res.ok) {
      toast(msg);
      loadIdeas();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || "Erreur.", "error");
    }
  }

  function openCreateIdea() {
    setEditingIdea(null);
    setTitle("");
    setDescription("");
    setPoleId("");
    setCreateOpen(true);
  }

  function openEditIdea(idea: IdeaItem) {
    setEditingIdea(idea);
    setTitle(idea.title);
    setDescription(idea.description);
    setPoleId(idea.pole?.id || "");
    setCreateOpen(true);
  }

  async function handleSaveIdea(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingIdea) {
        const res = await fetch("/api/ideas", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ideaId: editingIdea.id,
            editIdea: true,
            title,
            description,
            poleId: poleId || null,
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast(d.error || "Modification impossible.", "error");
          return;
        }
        invalidateCached("ideas:");
        toast("Idée modifiée !");
        setCreateOpen(false);
        setEditingIdea(null);
        setTitle("");
        setDescription("");
        setPoleId("");
        await loadIdeas();
        return;
      }

      const res = await fetch("/api/ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description, poleId: poleId || null }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(d.error || "Erreur.", "error");
        return;
      }
      invalidateCached("ideas:");
      toast("Idée soumise à la team !");
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setPoleId("");
      await loadIdeas();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteIdea() {
    if (!ideaToDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/ideas?id=${encodeURIComponent(ideaToDelete.id)}`, {
        method: "DELETE",
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(d.error || "Suppression impossible.", "error");
        return;
      }
      setIdeas((prev) => prev.filter((i) => i.id !== ideaToDelete.id));
      invalidateCached("ideas:");
      toast("Idée supprimée.");
      setIdeaToDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  const canManage = user?.role === "ADMIN" || user?.role === "COORDINATEUR";

  return (
    <AppShell>
      <div className="p-5 sm:p-8 w-full space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">
              Boîte à idées<span className="text-av">.</span>
            </h1>
            <p className="text-mute mt-0.5">
              Proposez vos idées de projets, votez pour vos préférées et transformez-les en réalisations.
            </p>
          </div>
          <button type="button" onClick={openCreateIdea} className="brut-btn">
            <Plus size={18} /> Proposer une idée
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSort("popular")}
            className={`px-4 py-2 rounded-full border-2 border-ink text-sm font-bold ${
              sort === "popular" ? "bg-yel shadow-brut-sm" : "bg-white hover:bg-tint"
            }`}
          >
            Les plus votées
          </button>
          <button
            type="button"
            onClick={() => setSort("recent")}
            className={`px-4 py-2 rounded-full border-2 border-ink text-sm font-bold ${
              sort === "recent" ? "bg-yel shadow-brut-sm" : "bg-white hover:bg-tint"
            }`}
          >
            Les plus récentes
          </button>
        </div>

        {loading ? (
          <ListSkeleton />
        ) : (
          <div className="space-y-4">
            {ideas.map((idea) => (
              <div key={idea.id} className="brut-card p-5 flex items-start gap-4">
                <button
                  type="button"
                  onClick={() => toggleVote(idea.id)}
                  className={`flex flex-col items-center justify-center min-w-[56px] py-2.5 rounded-xl border-2 border-ink font-bold transition-all ${
                    idea.hasVoted
                      ? "bg-yel shadow-brut-sm"
                      : "bg-bg hover:bg-tint"
                  }`}
                >
                  <ArrowBigUp size={22} fill={idea.hasVoted ? "#14120F" : "none"} />
                  <span className="text-sm leading-none mt-0.5">{idea.voteCount}</span>
                </button>

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {idea.pole && <CategoryTag category={idea.pole.slug} />}
                    <span
                      className={`brut-tag text-[11px] ${
                        idea.status === "RETENUE"
                          ? "bg-yel"
                          : idea.status === "TRANSFORMEE"
                          ? "brut-tag-dev"
                          : idea.status === "REFUSEE"
                          ? "brut-tag-hi"
                          : "bg-bg"
                      }`}
                    >
                      {IDEA_STATUS_LABELS[idea.status] || idea.status}
                    </span>
                  </div>

                  <h2 className="text-lg font-bold">{idea.title}</h2>
                  <p className="text-sm text-mute">{idea.description}</p>

                  <div className="flex items-center justify-between gap-3 flex-wrap pt-2 border-t border-line">
                    <div className="flex items-center gap-2 text-xs text-mute">
                      <Avatar name={idea.author.fullName} color={idea.author.avatarColor} size={22} />
                      <span className="font-semibold text-ink">{idea.author.fullName}</span>
                      <span>· {formatRelative(idea.createdAt)}</span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {idea.project && (
                        <Link
                          href={`/projects/${idea.project.id}`}
                          className="brut-btn brut-btn-sec brut-btn-sm"
                        >
                          Voir le projet →
                        </Link>
                      )}
                      {canManage && idea.status !== "TRANSFORMEE" && (
                        <>
                          {idea.status === "OUVERTE" && (
                            <button
                              type="button"
                              onClick={() => handleAction(idea.id, { status: "RETENUE" }, "Idée retenue !")}
                              className="brut-btn brut-btn-sec brut-btn-sm"
                            >
                              <CheckCircle2 size={14} /> Retenir
                            </button>
                          )}
                          {idea.status !== "REFUSEE" && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAction(
                                  idea.id,
                                  { transformToProject: true },
                                  "Idée transformée en projet !"
                                )
                              }
                              className="brut-btn brut-btn-sm"
                            >
                              <Rocket size={14} /> Transformer en projet
                            </button>
                          )}
                          {idea.status === "OUVERTE" && (
                            <button
                              type="button"
                              onClick={() => handleAction(idea.id, { status: "REFUSEE" }, "Idée refusée.")}
                              className="p-2 rounded-lg border-2 border-ink bg-white hover:bg-[#FFD6E5] text-hi"
                              title="Refuser"
                            >
                              <XCircle size={15} />
                            </button>
                          )}
                        </>
                      )}
                      {(idea.author.id === user?.id || user?.role === "ADMIN") && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditIdea(idea)}
                            aria-label="Modifier l'idée"
                            title="Modifier l'idée"
                            className="p-2 rounded-lg border-2 border-ink bg-white hover:bg-yel transition-colors"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setIdeaToDelete(idea)}
                            aria-label="Supprimer l'idée"
                            title="Supprimer l'idée"
                            className="p-2 rounded-lg border-2 border-ink bg-white hover:bg-[#FFD6E5] text-hi transition-colors"
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={createOpen}
        onClose={() => {
          if (saving) return;
          setCreateOpen(false);
          setEditingIdea(null);
        }}
        title={editingIdea ? "Modifier l’idée" : "Proposer une idée"}
      >
        <form onSubmit={handleSaveIdea} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Titre *</label>
            <input
              required
              className="brut-field"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex. Série vidéo « 1 projet en 48h »"
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Pôle concerné</label>
            <select className="brut-field" value={poleId} onChange={(e) => setPoleId(e.target.value)}>
              <option value="">Transversal / Les deux</option>
              {poles.map((p) => (
                <option key={p.id} value={p.id}>
                  Pôle {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Description *</label>
            <textarea
              required
              rows={4}
              className="brut-field !py-2.5"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Expliquez le concept, l'objectif et pourquoi cela apporterait de la valeur..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setCreateOpen(false);
                setEditingIdea(null);
              }}
              className="brut-btn brut-btn-sec"
            >
              Annuler
            </button>
            <button type="submit" disabled={saving} className="brut-btn">
              {saving ? "Enregistrement..." : editingIdea ? "Enregistrer" : "Publier l’idée"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!ideaToDelete}
        onClose={() => !deleting && setIdeaToDelete(null)}
        title="Supprimer cette idée ?"
        subtitle={
          ideaToDelete
            ? `« ${ideaToDelete.title} » sera retirée définitivement de la boîte à idées.`
            : undefined
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={deleting}
            onClick={() => setIdeaToDelete(null)}
            className="brut-btn brut-btn-sec"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleDeleteIdea}
            className="brut-btn brut-btn-danger"
          >
            <Trash2 size={15} />
            {deleting ? "Suppression..." : "Supprimer"}
          </button>
        </div>
      </Modal>
    </AppShell>
  );
}
