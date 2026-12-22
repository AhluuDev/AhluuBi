"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, ArrowBigUp, CheckCircle2, Rocket, XCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CategoryTag, Modal, PageLoader } from "@/components/Brand";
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
  const [ideas, setIdeas] = useState<IdeaItem[]>([]);
  const [poles, setPoles] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState("popular");
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [poleId, setPoleId] = useState("");

  const loadIdeas = useCallback(async () => {
    const [iRes, pRes] = await Promise.all([
      fetch(`/api/ideas?sort=${sort}`, { cache: "no-store" }),
      fetch("/api/teams"),
    ]);
    if (iRes.ok) {
      const d = await iRes.json();
      setIdeas(d.ideas || []);
    }
    if (pRes.ok) {
      const d = await pRes.json();
      setPoles(d.poles || []);
    }
    setLoading(false);
  }, [sort]);

  useEffect(() => {
    if (user) loadIdeas();
  }, [user, loadIdeas]);

  async function toggleVote(ideaId: string) {
    const res = await fetch("/api/ideas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ideaId, toggleVote: true }),
    });
    if (res.ok) {
      const data = await res.json();
      setIdeas((prev) =>
        prev.map((i) =>
          i.id === ideaId ? { ...i, hasVoted: data.hasVoted, voteCount: data.voteCount } : i
        )
      );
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

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, description, poleId: poleId || null }),
    });
    if (res.ok) {
      toast("Idée soumise à la team !");
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      loadIdeas();
    }
  }

  const canManage = user?.role === "ADMIN" || user?.role === "COORDINATEUR";

  return (
    <AppShell>
      <div className="p-5 sm:p-8 max-w-[1000px] mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">
              Boîte à idées<span className="text-av">.</span>
            </h1>
            <p className="text-mute mt-0.5">
              Proposez vos idées de projets, votez pour vos préférées et transformez-les en réalisations.
            </p>
          </div>
          <button type="button" onClick={() => setCreateOpen(true)} className="brut-btn">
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
          <PageLoader />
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
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Proposer une idée">
        <form onSubmit={handleCreate} className="space-y-4">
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
            <button type="button" onClick={() => setCreateOpen(false)} className="brut-btn brut-btn-sec">
              Annuler
            </button>
            <button type="submit" className="brut-btn">
              Publier l’idée
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
