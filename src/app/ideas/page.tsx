"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
  MessageSquare,
  Send,
  Check,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CategoryTag, ListSkeleton, Modal } from "@/components/Brand";
import { FilePreviewModal, PreviewFile } from "@/components/FilePreviewModal";
import { NeededProfilesInput } from "@/components/NeededProfilesInput";
import { getCached, invalidateCached, setCached } from "@/lib/clientCache";
import {
  formatRelative,
  getProjectLeadLabel,
  IDEA_STATUS_LABELS,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  truncateProjectDescription,
} from "@/lib/utils";

const MAX_DESC_LENGTH = 1000;
const COLLAPSE_DESC_LENGTH = 380;

interface IdeaAttachment {
  name: string;
  url: string;
  mimeType: string;
  size?: number;
}

interface IdeaComment {
  id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    fullName: string;
    pseudo: string;
    avatarColor: string;
    avatarUrl?: string | null;
  };
}

interface IdeaItem {
  id: string;
  title: string;
  description: string;
  attachment?: IdeaAttachment | null;
  projectCategory?: string | null;
  status: string;
  voteCount: number;
  hasVoted: boolean;
  commentCount?: number;
  createdAt: string;
  pole: { id: string; slug: string; name: string } | null;
  author: {
    id: string;
    fullName: string;
    pseudo: string;
    avatarColor: string;
    avatarUrl?: string | null;
  };
  project: { id: string; name: string } | null;
}

function renderCommentText(text: string) {
  const parts = text.split(/(@[a-zA-Z0-9_.-]+)/g);
  return parts.map((part, idx) =>
    /^@[a-zA-Z0-9_.-]+$/.test(part) ? (
      <span key={idx} className="font-bold text-acc">
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export default function IdeasPage() {
  const { user, toast } = useAuth();
  const router = useRouter();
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

  // Transform idea to project modal (complete project sheet before creating)
  const [ideaToTransform, setIdeaToTransform] = useState<IdeaItem | null>(null);
  const [transforming, setTransforming] = useState(false);
  const [transformForm, setTransformForm] = useState({
    projectName: "",
    category: "DEVELOPPEMENT",
    projectStatus: "EN_PREPARATION",
    projectDescription: "",
    objectives: "",
    neededProfiles: [] as string[],
    startDate: "",
    dueDate: "",
    githubUrl: "",
    driveFolderUrl: "",
  });
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [commentsByIdea, setCommentsByIdea] = useState<Record<string, IdeaComment[]>>({});
  const [loadingComments, setLoadingComments] = useState<Record<string, boolean>>({});
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [submittingComment, setSubmittingComment] = useState<Record<string, boolean>>({});
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState("");
  const [savingCommentEdit, setSavingCommentEdit] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [memberPseudos, setMemberPseudos] = useState<string[]>(
    () => getCached<string[]>("member-pseudos") || []
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const commentInputRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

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
      invalidateCached("ideas:");
      if (body.transformToProject) {
        invalidateCached("projects");
      }
      toast(msg);
      loadIdeas();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || "Erreur.", "error");
    }
  }

  function openTransformModal(idea: IdeaItem) {
    const defaultCategory =
      idea.projectCategory === "COLLABORATION"
        ? "COLLABORATION"
        : idea.pole?.slug === "audiovisuel"
        ? "AUDIOVISUEL"
        : "DEVELOPPEMENT";
    const today = new Date().toISOString().slice(0, 10);
    setTransformForm({
      projectName: idea.title,
      category: defaultCategory,
      projectStatus: "EN_PREPARATION",
      projectDescription: truncateProjectDescription(idea.description || ""),
      objectives: "",
      neededProfiles: [],
      startDate: today,
      dueDate: "",
      githubUrl: "",
      driveFolderUrl: "",
    });
    setIdeaToTransform(idea);
  }

  async function handleTransformSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ideaToTransform) return;
    setTransforming(true);
    try {
      const res = await fetch("/api/ideas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ideaId: ideaToTransform.id,
          transformToProject: true,
          projectName: transformForm.projectName,
          category: transformForm.category,
          projectStatus: transformForm.projectStatus,
          projectDescription: transformForm.projectDescription,
          objectives: transformForm.objectives,
          neededProfiles: transformForm.neededProfiles,
          startDate: transformForm.startDate || null,
          dueDate: transformForm.dueDate || null,
          githubUrl: transformForm.category === "AUDIOVISUEL" ? null : transformForm.githubUrl || null,
          driveFolderUrl:
            transformForm.category === "AUDIOVISUEL" ? transformForm.driveFolderUrl || null : null,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(d.error || "Transformation impossible.", "error");
        return;
      }
      invalidateCached("ideas:");
      invalidateCached("projects");
      invalidateCached("dashboard");
      toast("Idée transformée en projet !");
      setIdeaToTransform(null);
      if (d.project?.id) {
        router.push(`/projects/${d.project.id}`);
      } else {
        await loadIdeas();
      }
    } finally {
      setTransforming(false);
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
    setPoleId(
      idea.projectCategory === "COLLABORATION" ? "COLLABORATION" : idea.pole?.id || ""
    );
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
            poleId: poleId === "COLLABORATION" ? null : poleId || null,
            projectCategory: poleId === "COLLABORATION" ? "COLLABORATION" : null,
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
        body: JSON.stringify({
          title,
          description,
          poleId: poleId === "COLLABORATION" ? null : poleId || null,
          projectCategory: poleId === "COLLABORATION" ? "COLLABORATION" : null,
          attachment,
        }),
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

  function syncIdeaCommentCount(ideaId: string, nextCount: number) {
    setIdeas((prev) => {
      const next = prev.map((i) =>
        i.id === ideaId ? { ...i, commentCount: Math.max(0, nextCount) } : i
      );
      invalidateCached("ideas:");
      setCached(`ideas:${sort}`, next);
      return next;
    });
  }

  async function loadComments(ideaId: string) {
    setLoadingComments((prev) => ({ ...prev, [ideaId]: true }));
    try {
      const res = await fetch(
        `/api/comments?targetType=IDEA&targetId=${encodeURIComponent(ideaId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const d = await res.json();
        const list: IdeaComment[] = d.comments || [];
        setCommentsByIdea((prev) => ({ ...prev, [ideaId]: list }));
        syncIdeaCommentCount(ideaId, list.length);
      }
    } finally {
      setLoadingComments((prev) => ({ ...prev, [ideaId]: false }));
    }
  }

  function toggleComments(ideaId: string) {
    const willOpen = !openComments[ideaId];
    setOpenComments((prev) => ({ ...prev, [ideaId]: willOpen }));
    if (willOpen) {
      loadComments(ideaId);
      if (memberPseudos.length === 0) {
        fetch("/api/members")
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (Array.isArray(d?.members)) {
              const pseudos = d.members
                .map((m: { pseudo?: string }) => m.pseudo)
                .filter((p: unknown): p is string => typeof p === "string" && p.length > 0);
              setCached("member-pseudos", pseudos);
              setMemberPseudos(pseudos);
            }
          });
      }
      setTimeout(() => {
        commentInputRefs.current[ideaId]?.focus();
      }, 40);
    }
  }

  async function submitIdeaComment(ideaId: string) {
    const raw = commentInputs[ideaId] || "";
    const content = raw.trim();
    if (!content || submittingComment[ideaId]) return;

    setSubmittingComment((prev) => ({ ...prev, [ideaId]: true }));
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "IDEA",
          targetId: ideaId,
          content,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(d.error || "Impossible de publier le commentaire.", "error");
        return;
      }
      const nextList = [...(commentsByIdea[ideaId] || []), d.comment as IdeaComment];
      setCommentsByIdea((prev) => ({ ...prev, [ideaId]: nextList }));
      setCommentInputs((prev) => ({ ...prev, [ideaId]: "" }));
      syncIdeaCommentCount(ideaId, nextList.length);
    } finally {
      setSubmittingComment((prev) => ({ ...prev, [ideaId]: false }));
    }
  }

  async function handleSaveCommentEdit(ideaId: string, commentId: string) {
    const content = editingCommentText.trim();
    if (!content || savingCommentEdit) return;

    setSavingCommentEdit(true);
    try {
      const res = await fetch("/api/comments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: commentId, content }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(d.error || "Modification impossible.", "error");
        return;
      }
      setCommentsByIdea((prev) => ({
        ...prev,
        [ideaId]: (prev[ideaId] || []).map((c) => (c.id === commentId ? d.comment : c)),
      }));
      setEditingCommentId(null);
      setEditingCommentText("");
      toast("Commentaire modifié.");
    } finally {
      setSavingCommentEdit(false);
    }
  }

  async function handleDeleteComment(ideaId: string, commentId: string) {
    if (deletingCommentId) return;
    setDeletingCommentId(commentId);
    try {
      const res = await fetch(`/api/comments?id=${encodeURIComponent(commentId)}`, {
        method: "DELETE",
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(d.error || "Suppression impossible.", "error");
        return;
      }
      const nextList = (commentsByIdea[ideaId] || []).filter((c) => c.id !== commentId);
      setCommentsByIdea((prev) => ({ ...prev, [ideaId]: nextList }));
      syncIdeaCommentCount(ideaId, nextList.length);
      if (editingCommentId === commentId) {
        setEditingCommentId(null);
        setEditingCommentText("");
      }
      toast("Commentaire supprimé.");
    } finally {
      setDeletingCommentId(null);
    }
  }

  const isAdmin = user?.role === "ADMIN";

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
                    {idea.projectCategory === "COLLABORATION" ? (
                      <CategoryTag category="COLLABORATION" />
                    ) : (
                      idea.pole && <CategoryTag category={idea.pole.slug} />
                    )}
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
                      <Avatar
                        name={idea.author.fullName}
                        color={idea.author.avatarColor}
                        url={idea.author.avatarUrl}
                        size={22}
                      />
                      <span className="font-semibold text-ink">{idea.author.fullName}</span>
                      <span>· {formatRelative(idea.createdAt)}</span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => toggleComments(idea.id)}
                        aria-expanded={!!openComments[idea.id]}
                        aria-label={`Commentaires (${commentsByIdea[idea.id]?.length ?? idea.commentCount ?? 0})`}
                        title={`Commentaires (${commentsByIdea[idea.id]?.length ?? idea.commentCount ?? 0})`}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border-2 border-ink text-xs font-bold transition-all ${
                          openComments[idea.id]
                            ? "bg-yel shadow-brut-sm"
                            : "bg-white hover:bg-tint"
                        }`}
                      >
                        <MessageSquare size={15} strokeWidth={2.2} />
                        <span className="tabular-nums">
                          {commentsByIdea[idea.id]?.length ?? idea.commentCount ?? 0}
                        </span>
                      </button>

                      {idea.project && (
                        <Link
                          href={`/projects/${idea.project.id}`}
                          className="brut-btn brut-btn-sec brut-btn-sm"
                        >
                          Voir le projet →
                        </Link>
                      )}
                      {isAdmin && idea.status === "OUVERTE" && (
                        <button
                          type="button"
                          onClick={() => handleAction(idea.id, { status: "RETENUE" }, "Idée retenue !")}
                          className="brut-btn brut-btn-sec brut-btn-sm"
                        >
                          <CheckCircle2 size={14} /> Retenir
                        </button>
                      )}
                      {(idea.author.id === user?.id || isAdmin) &&
                        idea.status !== "TRANSFORMEE" &&
                        idea.status !== "REFUSEE" && (
                          <button
                            type="button"
                            onClick={() => openTransformModal(idea)}
                            className="brut-btn brut-btn-sm"
                          >
                            <Rocket size={14} /> Transformer en projet
                          </button>
                        )}
                      {isAdmin && idea.status === "OUVERTE" && (
                        <button
                          type="button"
                          onClick={() => handleAction(idea.id, { status: "REFUSEE" }, "Idée refusée.")}
                          aria-label="Refuser l'idée"
                          className="p-2 rounded-lg border-2 border-ink bg-white hover:bg-[#FFD6E5] text-hi"
                          title="Refuser l'idée"
                        >
                          <XCircle size={15} />
                        </button>
                      )}
                      {idea.author.id === user?.id && (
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

                  {openComments[idea.id] && (
                    <div className="pt-3 mt-1 border-t-2 border-dashed border-line space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-mute flex items-center gap-1.5">
                          <MessageSquare size={13} />
                          Commentaires ({commentsByIdea[idea.id]?.length ?? idea.commentCount ?? 0})
                        </h3>
                      </div>

                      {loadingComments[idea.id] && !commentsByIdea[idea.id] ? (
                        <p className="text-xs text-mute py-2">Chargement des commentaires...</p>
                      ) : (commentsByIdea[idea.id] || []).length === 0 ? (
                        <p className="text-xs text-mute py-1">
                          Aucun commentaire pour le moment. Partagez votre avis sur cette idée !
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                          {(commentsByIdea[idea.id] || []).map((c) => {
                            const canEditComment =
                              c.author.id === user?.id || user?.role === "ADMIN";
                            const isEditingThis = editingCommentId === c.id;
                            const isModified =
                              Boolean(c.updatedAt && c.createdAt) &&
                              new Date(c.updatedAt).getTime() - new Date(c.createdAt).getTime() > 1000;

                            return (
                              <div
                                key={c.id}
                                className="flex items-start gap-2.5 bg-bg border border-line rounded-xl p-2.5"
                              >
                                <Avatar
                                  name={c.author.fullName}
                                  color={c.author.avatarColor}
                                  url={c.author.avatarUrl}
                                  size={26}
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 flex-wrap text-xs">
                                      <span className="font-bold text-ink">{c.author.fullName}</span>
                                      <span className="text-mute">@{c.author.pseudo}</span>
                                      <span className="text-mute">· {formatRelative(c.createdAt)}</span>
                                      {isModified && (
                                        <span className="text-[11px] italic text-mute">(modifié)</span>
                                      )}
                                    </div>
                                    {canEditComment && !isEditingThis && (
                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingCommentId(c.id);
                                            setEditingCommentText(c.content);
                                          }}
                                          aria-label="Modifier le commentaire"
                                          title="Modifier"
                                          className="p-1 rounded-md hover:bg-yel text-mute hover:text-ink transition-colors"
                                        >
                                          <Pencil size={13} />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={deletingCommentId === c.id}
                                          onClick={() => handleDeleteComment(idea.id, c.id)}
                                          aria-label="Supprimer le commentaire"
                                          title="Supprimer"
                                          className="p-1 rounded-md hover:bg-[#FFD6E5] text-mute hover:text-hi transition-colors"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  {isEditingThis ? (
                                    <div className="mt-1.5 space-y-1.5">
                                      <textarea
                                        rows={2}
                                        maxLength={2000}
                                        value={editingCommentText}
                                        onChange={(e) => setEditingCommentText(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter" && !e.shiftKey) {
                                            e.preventDefault();
                                            handleSaveCommentEdit(idea.id, c.id);
                                          } else if (e.key === "Escape") {
                                            setEditingCommentId(null);
                                            setEditingCommentText("");
                                          }
                                        }}
                                        className="brut-field !min-h-[38px] !py-1.5 !px-2.5 text-sm"
                                      />
                                      <div className="flex items-center justify-end gap-1.5">
                                        <button
                                          type="button"
                                          disabled={savingCommentEdit}
                                          onClick={() => {
                                            setEditingCommentId(null);
                                            setEditingCommentText("");
                                          }}
                                          className="px-2.5 py-1 rounded-lg border-2 border-ink bg-white hover:bg-tint text-xs font-bold inline-flex items-center gap-1"
                                        >
                                          <X size={12} /> Annuler
                                        </button>
                                        <button
                                          type="button"
                                          disabled={savingCommentEdit || !editingCommentText.trim()}
                                          onClick={() => handleSaveCommentEdit(idea.id, c.id)}
                                          className="px-2.5 py-1 rounded-lg border-2 border-ink bg-yel hover:brightness-95 text-xs font-bold inline-flex items-center gap-1"
                                        >
                                          <Check size={12} /> Enregistrer
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <p className="text-sm mt-0.5 whitespace-pre-line break-words">
                                      {renderCommentText(c.content)}
                                    </p>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {(() => {
                        const draft = commentInputs[idea.id] || "";
                        const mentionMatch = draft.match(/(?:^|\s)@([a-zA-Z0-9_.-]*)$/);
                        const query = mentionMatch ? mentionMatch[1].toLowerCase() : null;
                        const suggestions =
                          query !== null
                            ? memberPseudos
                                .filter(
                                  (p) =>
                                    p !== user?.pseudo && p.toLowerCase().startsWith(query)
                                )
                                .slice(0, 6)
                            : [];
                        if (suggestions.length === 0) return null;
                        return (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {suggestions.map((pseudo) => (
                              <button
                                key={pseudo}
                                type="button"
                                onClick={() => {
                                  const next = draft.replace(/@([a-zA-Z0-9_.-]*)$/, `@${pseudo} `);
                                  setCommentInputs((prev) => ({ ...prev, [idea.id]: next }));
                                  commentInputRefs.current[idea.id]?.focus();
                                }}
                                className="px-2 py-0.5 rounded-full border border-ink bg-yel/70 hover:bg-yel text-xs font-bold"
                              >
                                @{pseudo}
                              </button>
                            ))}
                          </div>
                        );
                      })()}

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          submitIdeaComment(idea.id);
                        }}
                        className="flex items-end gap-2"
                      >
                        {user && (
                          <span className="hidden sm:inline-flex mb-1">
                            <Avatar
                              name={user.fullName}
                              color={user.avatarColor}
                              url={user.avatarUrl}
                              size={28}
                            />
                          </span>
                        )}
                        <textarea
                          ref={(el) => {
                            commentInputRefs.current[idea.id] = el;
                          }}
                          rows={1}
                          maxLength={2000}
                          value={commentInputs[idea.id] || ""}
                          onChange={(e) =>
                            setCommentInputs((prev) => ({ ...prev, [idea.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              submitIdeaComment(idea.id);
                            }
                          }}
                          placeholder="Écrire un commentaire (@pseudo pour mentionner)..."
                          className="brut-field !min-h-[40px] !py-2 text-sm resize-y"
                        />
                        <button
                          type="submit"
                          disabled={
                            submittingComment[idea.id] || !(commentInputs[idea.id] || "").trim()
                          }
                          className="brut-btn brut-btn-sm shrink-0"
                        >
                          <Send size={14} />
                          <span>{submittingComment[idea.id] ? "Envoi..." : "Publier"}</span>
                        </button>
                      </form>
                    </div>
                  )}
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
              <option value="COLLABORATION">Collaboration (externe)</option>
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
              <span
                className={`text-[11px] font-semibold tabular-nums ${
                  description.length > MAX_DESC_LENGTH ? "text-hi" : "text-mute"
                }`}
              >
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
        open={!!ideaToTransform}
        onClose={() => !transforming && setIdeaToTransform(null)}
        title="Transformer l’idée en projet"
        subtitle={
          ideaToTransform
            ? `Complétez la fiche du projet. ${ideaToTransform.author.fullName} sera automatiquement ${getProjectLeadLabel(transformForm.category)}.`
            : undefined
        }
      >
        <form onSubmit={handleTransformSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Nom du projet *</label>
            <input
              required
              minLength={3}
              maxLength={120}
              className="brut-field"
              value={transformForm.projectName}
              onChange={(e) =>
                setTransformForm({ ...transformForm, projectName: e.target.value })
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Catégorie *</label>
              <select
                className="brut-field"
                value={transformForm.category}
                onChange={(e) =>
                  setTransformForm({ ...transformForm, category: e.target.value })
                }
              >
                <option value="DEVELOPPEMENT">Développement</option>
                <option value="AUDIOVISUEL">Audiovisuel</option>
                <option value="COLLABORATION">Collaboration (invités externes)</option>
                <option value="CLIENT">Client</option>
                <option value="INTERNE">Interne</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Statut initial</label>
              <select
                className="brut-field"
                value={transformForm.projectStatus}
                onChange={(e) =>
                  setTransformForm({ ...transformForm, projectStatus: e.target.value })
                }
              >
                <option value="EN_PREPARATION">En préparation</option>
                <option value="EN_COURS">En cours</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-bold">Description (l’essentiel)</label>
              <span className="text-[11px] font-semibold text-mute tabular-nums">
                {transformForm.projectDescription.length} / {PROJECT_DESCRIPTION_MAX_LENGTH}
              </span>
            </div>
            <textarea
              rows={2}
              maxLength={PROJECT_DESCRIPTION_MAX_LENGTH}
              className="brut-field !py-2"
              value={transformForm.projectDescription}
              onChange={(e) =>
                setTransformForm({
                  ...transformForm,
                  projectDescription: e.target.value.slice(0, PROJECT_DESCRIPTION_MAX_LENGTH),
                })
              }
              placeholder="En 1 ou 2 phrases : l’essentiel du projet..."
            />
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Objectifs</label>
            <textarea
              rows={2}
              className="brut-field !py-2"
              value={transformForm.objectives}
              onChange={(e) =>
                setTransformForm({ ...transformForm, objectives: e.target.value })
              }
              placeholder="Critères de réussite, livrables attendus..."
            />
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Profils recherchés</label>
            <NeededProfilesInput
              value={transformForm.neededProfiles}
              onChange={(next) =>
                setTransformForm({ ...transformForm, neededProfiles: next })
              }
              category={transformForm.category}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Date de début</label>
              <input
                type="date"
                className="brut-field"
                value={transformForm.startDate}
                onChange={(e) =>
                  setTransformForm({ ...transformForm, startDate: e.target.value })
                }
              />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Date d’échéance</label>
              <input
                type="date"
                className="brut-field"
                value={transformForm.dueDate}
                onChange={(e) =>
                  setTransformForm({ ...transformForm, dueDate: e.target.value })
                }
              />
            </div>
          </div>

          {transformForm.category === "AUDIOVISUEL" ? (
            <div>
              <label className="block text-sm font-bold mb-1">Dossier Google Drive (rushs)</label>
              <input
                type="url"
                className="brut-field"
                value={transformForm.driveFolderUrl}
                onChange={(e) =>
                  setTransformForm({ ...transformForm, driveFolderUrl: e.target.value })
                }
                placeholder="https://drive.google.com/..."
              />
            </div>
          ) : (
            <div>
              <label className="block text-sm font-bold mb-1">Dépôt GitHub</label>
              <input
                type="url"
                className="brut-field"
                value={transformForm.githubUrl}
                onChange={(e) =>
                  setTransformForm({ ...transformForm, githubUrl: e.target.value })
                }
                placeholder="https://github.com/AhluDev/..."
              />
            </div>
          )}

          {ideaToTransform?.attachment && (
            <p className="text-xs font-semibold text-ink bg-yel/60 border-2 border-ink rounded-xl px-3 py-2 flex items-center gap-1.5">
              <FileText size={13} className="shrink-0" />
              Le fichier joint « {ideaToTransform.attachment.name} » sera copié automatiquement dans les Ressources du projet.
            </p>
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
              {transforming ? "Création du projet..." : "Créer le projet"}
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

      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </AppShell>
  );
}
