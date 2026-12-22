"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Search,
  Plus,
  Star,
  ExternalLink,
  FileText,
  Link2,
  FolderOpen,
  BookOpen,
  FileUp,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CardGridSkeleton, EmptyState, Modal, PageLoader } from "@/components/Brand";
import { FilePreviewModal, PreviewFile } from "@/components/FilePreviewModal";
import { getCached, setCached, useDebouncedValue } from "@/lib/clientCache";
import { formatRelative, getGoogleDriveEmbedUrl } from "@/lib/utils";

interface ResourceItem {
  id: string;
  title: string;
  description: string;
  type: string;
  category: string;
  tags: string[];
  fileUrl: string | null;
  fileName: string | null;
  fileSize?: number | null;
  mimeType?: string | null;
  externalUrl: string | null;
  noteContent: string | null;
  isFavorite: boolean;
  createdAt: string;
  author: { id: string; fullName: string; pseudo: string; avatarColor: string };
  team: { id: string; name: string } | null;
  project: { id: string; name: string } | null;
}

const TYPE_LABELS: Record<string, string> = {
  FILE: "Fichier",
  DRIVE_LINK: "Google Drive",
  URL: "Lien",
  TUTORIAL: "Tutoriel",
  TEMPLATE: "Template",
  NOTE: "Note",
};

function ResourcesContent() {
  const { user, toast } = useAuth();
  const searchParams = useSearchParams();
  const [q, setQ] = useState(searchParams.get("q") || "");
  const debouncedQ = useDebouncedValue(q, 220);
  const [type, setType] = useState("");
  const [category, setCategory] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const initialKey = `resources:${searchParams.get("q") ? `q=${encodeURIComponent(searchParams.get("q")!.trim())}` : ""}`;
  const cached = getCached<ResourceItem[]>(initialKey);
  const [resources, setResources] = useState<ResourceItem[]>(cached || []);
  const [loading, setLoading] = useState(!cached);

  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<ResourceItem | null>(null);
  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    title: "",
    description: "",
    type: "URL",
    category: "Développement",
    tagsText: "",
    externalUrl: "",
    noteContent: "",
    fileUrl: "",
    fileName: "",
    fileSize: 0,
    mimeType: "",
  });

  const reqSeqRef = useRef(0);

  const loadResources = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    const params = new URLSearchParams();
    if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
    if (type) params.set("type", type);
    if (category) params.set("category", category);
    if (favoritesOnly) params.set("favorites", "true");
    const qs = params.toString();
    const cacheKey = `resources:${qs}`;
    const hit = getCached<ResourceItem[]>(cacheKey);
    if (hit) {
      setResources(hit);
      setLoading(false);
    }
    const res = await fetch(`/api/resources?${qs}`, { cache: "no-store" });
    if (seq !== reqSeqRef.current) return;
    if (res.ok) {
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;
      const list = data.resources || [];
      setCached(cacheKey, list);
      setResources(list);
    }
    setLoading(false);
  }, [debouncedQ, type, category, favoritesOnly]);

  useEffect(() => {
    loadResources();
  }, [loadResources]);

  async function toggleFavorite(id: string) {
    setResources((prev) =>
      prev.map((r) => (r.id === id ? { ...r, isFavorite: !r.isFavorite } : r))
    );
    await fetch("/api/resources", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resourceId: id, toggleFavorite: true }),
    });
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Erreur d'upload.", "error");
        return;
      }
      setForm((f) => ({
        ...f,
        title: f.title || data.file.originalName,
        type: "FILE",
        fileUrl: data.file.url,
        fileName: data.file.originalName,
        fileSize: data.file.size,
        mimeType: data.file.mimeType,
      }));
      toast("Fichier prêt à être publié.");
    } finally {
      setUploading(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/resources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: form.title,
        description: form.description,
        type: form.type,
        category: form.category,
        tags: form.tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        externalUrl: form.externalUrl || null,
        noteContent: form.noteContent || null,
        fileUrl: form.fileUrl || null,
        fileName: form.fileName || null,
        fileSize: form.fileSize || null,
        mimeType: form.mimeType || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Erreur.", "error");
      return;
    }
    toast("Ressource ajoutée à la bibliothèque !");
    setCreateOpen(false);
    setForm({
      title: "",
      description: "",
      type: "URL",
      category: "Développement",
      tagsText: "",
      externalUrl: "",
      noteContent: "",
      fileUrl: "",
      fileName: "",
      fileSize: 0,
      mimeType: "",
    });
    loadResources();
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/resources?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      toast("Ressource supprimée.");
      setSelected(null);
      loadResources();
    }
  }

  const categories = Array.from(new Set(["Développement", "Audiovisuel", "Design", "Clients", "Général"]));

  return (
    <div className="p-5 sm:p-8 max-w-[1200px] mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[28px] font-bold tracking-[-0.02em]">
            Ressources<span className="text-av">.</span>
          </h1>
          <p className="text-mute mt-0.5">
            Base commune d’AhluuDev : fichiers, liens Drive, tutoriels, templates et notes.
          </p>
        </div>
        <button type="button" onClick={() => setCreateOpen(true)} className="brut-btn">
          <Plus size={18} /> Ajouter une ressource
        </button>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[220px] max-w-[360px]">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher par titre, tag ou contenu..."
            className="brut-field !pl-10"
          />
        </div>
        <select className="brut-field !w-auto" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Tous types</option>
          {Object.entries(TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select className="brut-field !w-auto" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Toutes catégories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setFavoritesOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full border-2 border-ink text-sm font-bold ${
            favoritesOnly ? "bg-yel shadow-brut-sm" : "bg-white hover:bg-tint"
          }`}
        >
          <Star size={15} fill={favoritesOnly ? "#14120F" : "none"} /> Favoris
        </button>
      </div>

      {loading ? (
        <CardGridSkeleton />
      ) : resources.length === 0 ? (
        <EmptyState
          title="Aucune ressource trouvée"
          description="Ajoutez un document, un lien Google Drive ou une note utile au groupe."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {resources.map((r) => (
            <div
              key={r.id}
              onClick={() => setSelected(r)}
              className="brut-card p-5 cursor-pointer flex flex-col justify-between gap-4 hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="brut-tag bg-bg">
                    {r.type === "NOTE" ? (
                      <FileText size={12} />
                    ) : r.type === "DRIVE_LINK" ? (
                      <FolderOpen size={12} />
                    ) : r.type === "TUTORIAL" ? (
                      <BookOpen size={12} />
                    ) : (
                      <Link2 size={12} />
                    )}
                    {TYPE_LABELS[r.type] || r.type}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(r.id);
                    }}
                    className="p-1.5 rounded-lg hover:bg-tint"
                    aria-label="Ajouter aux favoris"
                  >
                    <Star
                      size={17}
                      fill={r.isFavorite ? "#FFC93C" : "none"}
                      stroke="#14120F"
                      strokeWidth={2}
                    />
                  </button>
                </div>

                <h2 className="font-bold text-lg leading-snug">{r.title}</h2>
                <p className="text-sm text-mute mt-1.5 line-clamp-2">{r.description}</p>

                {r.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {r.tags.map((tag) => (
                      <span
                        key={tag}
                        className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-tint border border-ink"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-line flex items-center justify-between text-xs text-mute">
                <div className="flex items-center gap-2">
                  <Avatar name={r.author.fullName} color={r.author.avatarColor} size={22} />
                  <span className="font-semibold text-ink">{r.author.fullName}</span>
                </div>
                <span>{formatRelative(r.createdAt)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Detail modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.title || ""}
        subtitle={selected ? `${selected.category} · ${TYPE_LABELS[selected.type]}` : ""}
        maxWidth={660}
      >
        {selected && (
          <div className="space-y-4">
            <p className="text-sm text-mute">{selected.description}</p>
            {selected.noteContent && (
              <pre className="bg-white border-2 border-ink rounded-xl p-4 text-sm whitespace-pre-wrap font-sans">
                {selected.noteContent}
              </pre>
            )}
            {selected.externalUrl && getGoogleDriveEmbedUrl(selected.externalUrl) && (
              <div className="border-2 border-ink rounded-xl overflow-hidden h-[280px]">
                <iframe
                  src={getGoogleDriveEmbedUrl(selected.externalUrl)!}
                  className="w-full h-full"
                  title={selected.title}
                />
              </div>
            )}
            <div className="flex items-center justify-between pt-3 border-t border-line gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                {selected.fileUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewFile({
                        name: selected.fileName || selected.title,
                        url: selected.fileUrl!,
                        mimeType: selected.mimeType,
                        size: selected.fileSize,
                      })
                    }
                    className="brut-btn brut-btn-sm"
                  >
                    Aperçu / Télécharger
                  </button>
                ) : selected.externalUrl ? (
                  <a
                    href={selected.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="brut-btn brut-btn-sm"
                  >
                    Ouvrir la ressource <ExternalLink size={14} />
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={() => toggleFavorite(selected.id)}
                  className="brut-btn brut-btn-sec brut-btn-sm"
                >
                  <Star size={14} fill={selected.isFavorite ? "#FFC93C" : "none"} />
                  {selected.isFavorite ? "Favori" : "Ajouter aux favoris"}
                </button>
              </div>
              {(selected.author.id === user?.id || user?.role === "ADMIN") && (
                <button
                  type="button"
                  onClick={() => handleDelete(selected.id)}
                  className="brut-btn brut-btn-sec brut-btn-sm !text-hi"
                >
                  <Trash2 size={14} /> Supprimer
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Create resource modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Ajouter une ressource">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Type</label>
              <select
                className="brut-field"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                {Object.entries(TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Catégorie</label>
              <select
                className="brut-field"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Titre *</label>
            <input
              required
              className="brut-field"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Ex. Guide Git & Pull Requests"
            />
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Description</label>
            <textarea
              rows={2}
              className="brut-field !py-2"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          {form.type === "FILE" ? (
            <div>
              <label className="block text-sm font-bold mb-1">Fichier (max 5 Mo image / 10 Mo doc)</label>
              <label className="brut-btn brut-btn-sec w-full cursor-pointer">
                <FileUp size={16} />
                {uploading ? "Envoi..." : form.fileName || "Choisir un fichier"}
                <input type="file" className="hidden" onChange={handleFileSelect} />
              </label>
            </div>
          ) : form.type === "NOTE" || form.type === "TUTORIAL" ? (
            <div>
              <label className="block text-sm font-bold mb-1">Contenu de la note / du tutoriel</label>
              <textarea
                rows={5}
                className="brut-field !py-2.5"
                value={form.noteContent}
                onChange={(e) => setForm({ ...form, noteContent: e.target.value })}
                placeholder="Rédigez votre note ici..."
              />
            </div>
          ) : (
            <div>
              <label className="block text-sm font-bold mb-1">URL / Lien Google Drive *</label>
              <input
                type="url"
                required
                className="brut-field"
                value={form.externalUrl}
                onChange={(e) => setForm({ ...form, externalUrl: e.target.value })}
                placeholder="https://..."
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-bold mb-1">Étiquettes (séparées par des virgules)</label>
            <input
              className="brut-field"
              value={form.tagsText}
              onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
              placeholder="nextjs, montage, template..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="brut-btn brut-btn-sec">
              Annuler
            </button>
            <button type="submit" className="brut-btn">
              Enregistrer
            </button>
          </div>
        </form>
      </Modal>
      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
}

export default function ResourcesPage() {
  return (
    <AppShell>
      <Suspense fallback={<PageLoader />}>
        <ResourcesContent />
      </Suspense>
    </AppShell>
  );
}
