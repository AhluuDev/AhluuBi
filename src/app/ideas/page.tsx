"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Plus,
  ArrowBigUp,
  CheckCircle2,
  Rocket,
  XCircle,
  Pencil,
  Trash2,
  FileText,
  Upload,
  Eye,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CategoryTag, ListSkeleton, Modal } from "@/components/Brand";
import { FilePreviewModal, PreviewFile } from "@/components/FilePreviewModal";
import { getCached, invalidateCached, setCached } from "@/lib/clientCache";
import { formatRelative, IDEA_STATUS_LABELS } from "@/lib/utils";

const MAX_DESC_LENGTH = 20000;
const COLLAPSE_DESC_LENGTH = 380;

interface IdeaAttachment {
  name: string;
  url: string;
  mimeType: string;
  size?: number;
}

interface IdeaItem {
  id: string;
  title: string;
  description: string;
  attachment?: IdeaAttachment | null;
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
  const [uploadingFile, setUploadingFile] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [poleId, setPoleId] = useState("");
  const [attachment, setAttachment] = useState<IdeaAttachment | null>(null);
  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [ideaToDelete, setIdeaToDelete] = useState<IdeaItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [ideaToTransform, setIdeaToTransform] = useState<IdeaItem | null>(null);
  const [transformCategory, setTransformCategory] = useState<
    "DEVELOPPEMENT" | "AUDIOVISUEL" | "CLIENT" | "INTERNE"
  >("DEVELOPPEMENT");
  const [transformLeadId, setTransformLeadId] = useState("");
  const [transforming, setTransforming] = useState(false);
  const [members, setMembers] = useState<{ id: string; fullName: string; pseudo: string }[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    setAttachment(null);
    setCreateOpen(true);
  }

  function openEditIdea(idea: IdeaItem) {
    setEditingIdea(idea);
    setTitle(idea.title);
    setDescription(idea.description);
    setPoleId(idea.pole?.id || "");
    setAttachment(idea.attachment || null);
    setCreateOpen(true);
  }

  async function handleTextFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const extOk = /\.(txt|md)$/i.test(file.name);
    const mimeOk = file.type === "text/plain" || file.type === "text/markdown";
    if (!extOk && !mimeOk) {
      toast("Seuls les fichiers .txt ou .md sont acceptés ici.", "error");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "Impossible d'envoyer le fichier.", "error");
        return;
      }
      setAttachment({
        name: data.file.originalName,
        url: data.file.url,
        mimeType: data.file.mimeType === "text/markdown" ? "text/markdown" : "text/plain",
        size: data.file.size,
      });
      toast("Fichier texte joint !");
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleSaveIdea(e: React.FormEvent) {
    e.preventDefault();
    if (description.trim().length < 5 && !attachment) {
      toast("Décrivez votre idée (5 caractères min) ou joignez un fichier .txt.", "error");
      return;
    }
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
            attachment,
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
        setAttachment(null);
        await loadIdeas();
        return;
      }

      const res = await fetch("/api/ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description, poleId: poleId || null, attachment }),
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
      setAttachment(null);
      await loadIdeas();
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!ideaToTransform) return;
    fetch("/api/members")
      .then((r) => (r.ok ? r.json() : { members: [] }))
      .then((d) => setMembers(d.members || []))
      .catch(() => setMembers([]));
  }, [ideaToTransform]);

  function openTransformModal(idea: IdeaItem) {
    setIdeaToTransform(idea);
    setTransformCategory(idea.pole?.slug === "audiovisuel" ? "AUDIOVISUEL" : "DEVELOPPEMENT");
    setTransformLeadId(idea.author.id);
  }

  async function handleConfirmTransform(e: React.FormEvent) {
    e.preventDefault();
    if (!ideaToTransform || transforming) return;
    setTransforming(true);
    try {
      const res = await fetch("/api/ideas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ideaId: ideaToTransform.id,
          transformToProject: true,
          category: transformCategory,
          leadId: transformLeadId || ideaToTransform.author.id,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(d.error || "Transformation impossible.", "error");
        return;
      }
      invalidateCached("ideas:");
      invalidateCached("projects");
      toast("Idée transformée en projet !");
      setIdeaToTransform(null);
      await loadIdeas();
    } finally {
      setTransforming(false);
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
                  {idea.description && (
                    <div className="space-y-1">
                      <p className="text-sm text-mute whitespace-pre-line break-words">
                        {idea.description.length > COLLAPSE_DESC_LENGTH && !expandedIds[idea.id]
                          ? `${idea.description.slice(0, COLLAPSE_DESC_LENGTH)}…`
                          : idea.description}
                      </p>
                      {idea.description.length > COLLAPSE_DESC_LENGTH && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIds((prev) => ({ ...prev, [idea.id]: !prev[idea.id] }))
                          }
                          className="text-xs font-bold text-acc hover:underline"
                        >
                          {expandedIds[idea.id] ? "Réduire" : "Lire la suite"}
                        </button>
                      )}
                    </div>
                  )}
                  {idea.attachment && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewFile({
                          name: idea.attachment!.name,
                          url: idea.attachment!.url,
                          mimeType: idea.attachment!.mimeType,
                          size: idea.attachment!.size,
                        })
                      }
                      className="inline-flex items-center gap-2 text-xs font-bold px-3 py-1.5 rounded-lg border-2 border-ink bg-bg hover:bg-yel transition-colors"
                    >
                      <FileText size={14} />
                      <span className="max-w-[220px] truncate">{idea.attachment.name}</span>
                      <span className="inline-flex items-center gap-1 text-acc">
                        <Eye size={13} /> Aperçu
                      </span>
                    </button>
                  )}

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
                              onClick={() => openTransformModal(idea)}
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
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-bold">
                Description {attachment ? "(optionnelle)" : "*"}
              </label>
              <span className="text-[11px] font-semibold text-mute tabular-nums">
                {description.length.toLocaleString("fr-FR")} / {MAX_DESC_LENGTH.toLocaleString("fr-FR")}
              </span>
            </div>
            <textarea
              required={!attachment}
              rows={6}
              maxLength={MAX_DESC_LENGTH}
              className="brut-field !py-2.5"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Expliquez le concept, l'objectif et pourquoi cela apporterait de la valeur..."
            />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-bold">Fichier texte (.txt ou .md)</label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,text/plain,text/markdown"
              onChange={handleTextFileSelect}
              className="hidden"
            />
            {attachment ? (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl border-2 border-ink bg-bg">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText size={16} className="shrink-0" />
                  <span className="text-sm font-semibold truncate">{attachment.name}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewFile({
                        name: attachment.name,
                        url: attachment.url,
                        mimeType: attachment.mimeType,
                        size: attachment.size,
                      })
                    }
                    className="brut-btn brut-btn-sec brut-btn-sm !px-2.5"
                  >
                    <Eye size={14} /> Aperçu
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    aria-label="Retirer le fichier"
                    className="p-1.5 rounded-lg border-2 border-ink bg-white hover:bg-[#FFD6E5] text-hi"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploadingFile || saving}
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-ink bg-bg hover:bg-tint transition-colors text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Upload size={15} />
                {uploadingFile ? "Envoi du fichier..." : "Joindre un fichier .txt ou .md (aperçu intégré)"}
              </button>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving || uploadingFile}
              onClick={() => {
                setCreateOpen(false);
                setEditingIdea(null);
              }}
              className="brut-btn brut-btn-sec"
            >
              Annuler
            </button>
            <button type="submit" disabled={saving || uploadingFile} className="brut-btn">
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

      <Modal
        open={!!ideaToTransform}
        onClose={() => !transforming && setIdeaToTransform(null)}
        title="Transformer en projet"
        subtitle={
          ideaToTransform
            ? `Choisissez la catégorie et le responsable pour « ${ideaToTransform.title} ».`
            : undefined
        }
      >
        {ideaToTransform && (
          <form onSubmit={handleConfirmTransform} className="space-y-4">
            <div>
              <label htmlFor="transform-category" className="block text-sm font-bold mb-1">
                Catégorie du projet *
              </label>
              <select
                id="transform-category"
                className="brut-field"
                value={transformCategory}
                onChange={(e) =>
                  setTransformCategory(
                    e.target.value as "DEVELOPPEMENT" | "AUDIOVISUEL" | "CLIENT" | "INTERNE"
                  )
                }
              >
                <option value="DEVELOPPEMENT">Développement (Scrum Master)</option>
                <option value="AUDIOVISUEL">Audiovisuel (Chef de vidéo)</option>
                <option value="CLIENT">Client (Responsable)</option>
                <option value="INTERNE">Interne (Responsable)</option>
              </select>
            </div>
            <div>
              <label htmlFor="transform-lead" className="block text-sm font-bold mb-1">
                {transformCategory === "DEVELOPPEMENT"
                  ? "Scrum Master *"
                  : transformCategory === "AUDIOVISUEL"
                  ? "Chef de vidéo *"
                  : "Responsable du projet *"}
              </label>
              <select
                id="transform-lead"
                required
                className="brut-field"
                value={transformLeadId}
                onChange={(e) => setTransformLeadId(e.target.value)}
              >
                {!members.some((m) => m.id === ideaToTransform.author.id) && (
                  <option value={ideaToTransform.author.id}>
                    {ideaToTransform.author.fullName} (@{ideaToTransform.author.pseudo}) — auteur
                  </option>
                )}
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} (@{m.pseudo})
                    {m.id === ideaToTransform.author.id ? " — auteur" : ""}
                  </option>
                ))}
              </select>
            </div>
            {ideaToTransform.attachment && (
              <div className="p-3 rounded-xl border-2 border-ink bg-yel/40 text-xs font-semibold flex items-center gap-2">
                <FileText size={14} className="shrink-0" />
                <span>
                  Le fichier joint <b>{ideaToTransform.attachment.name}</b> sera automatiquement ajouté
                  aux ressources du projet.
                </span>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={transforming}
                onClick={() => setIdeaToTransform(null)}
                className="brut-btn brut-btn-sec"
              >
                Annuler
              </button>
              <button type="submit" disabled={transforming} className="brut-btn">
                <Rocket size={15} />
                {transforming ? "Création..." : "Créer le projet"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </AppShell>
  );
}
