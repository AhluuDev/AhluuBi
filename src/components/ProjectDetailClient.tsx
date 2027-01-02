"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Github,
  ExternalLink,
  Plus,
  Lock,
  Unlock,
  Video,
  CheckCircle2,
  AlertCircle,
  UserPlus,
  Trash2,
  FileUp,
  History,
  MessageSquare,
  FolderOpen,
  LayoutGrid,
  Info,
  Flag,
  UserSearch,
  Pencil,
  Mail,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CategoryTag, ListSkeleton, Modal } from "@/components/Brand";
import { FilePreviewModal, PreviewFile } from "@/components/FilePreviewModal";
import { NeededProfilesInput } from "@/components/NeededProfilesInput";
import { getCached, invalidateCached, setCached } from "@/lib/clientCache";
import { TaskModal } from "@/components/TaskModal";
import { ChatPanel } from "@/components/ChatPanel";
import {
  formatDayMonth,
  formatFullDate,
  formatRelative,
  formatShortDate,
  getGoogleDriveEmbedUrl,
  getProjectLeadLabel,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_ROLE_LABELS,
  PROJECT_STATUS_LABELS,
  TASK_PRIORITY_LABELS,
  truncateProjectDescription,
  VIDEO_STAGES,
} from "@/lib/utils";

interface ProjectDetail {
  id: string;
  name: string;
  description: string;
  objectives: string;
  category: string;
  status: string;
  githubUrl: string | null;
  externalLinks: { label: string; url: string }[];
  neededProfiles?: string[];
  remainingProfiles?: string[];
  startDate: string | null;
  dueDate: string | null;
  progress: number;
  leadId: string;
  lead: { id: string; fullName: string; pseudo: string; avatarColor: string; avatarUrl: string | null };
  client: { id: string; name: string; company: string; status: string } | null;
  members: {
    userId: string;
    projectRole: string;
    profile?: string | null;
    user: { id: string; fullName: string; pseudo: string; avatarColor: string; avatarUrl: string | null; pole: { name: string } | null };
  }[];
  phases: { id: string; name: string; type: string; status: string; dueDate: string | null }[];
  tasks: {
    id: string;
    title: string;
    description: string;
    status: string;
    priority: string;
    dueDate: string | null;
    assignee: { id: string; fullName: string; pseudo: string; avatarColor: string; avatarUrl: string | null } | null;
    assignees?: { id: string; fullName: string; pseudo: string; avatarColor: string; avatarUrl: string | null }[];
  }[];
  resources: {
    id: string;
    title: string;
    description: string;
    type: string;
    category: string;
    fileUrl: string | null;
    fileName?: string | null;
    fileSize?: number | null;
    mimeType?: string | null;
    externalUrl: string | null;
    author: { fullName: string };
    createdAt: string;
  }[];
  channel: { id: string; name: string } | null;
  videoProduction: {
    id: string;
    synopsis: string;
    stage: string;
    driveFolderUrl: string | null;
    publishDate: string | null;
    reviews: {
      id: string;
      status: string;
      comment: string;
      createdAt: string;
      author: { fullName: string; avatarColor: string };
    }[];
  } | null;
  activityLogs: {
    id: string;
    action: string;
    details: string;
    createdAt: string;
    user: { fullName: string; avatarColor: string };
  }[];
}

const KANBAN_COLS = [
  { key: "A_FAIRE", label: "À faire", color: "#FFFFFF" },
  { key: "EN_COURS", label: "En cours", color: "#DDE5FF" },
  { key: "EN_REVISION", label: "En révision", color: "#FFC93C" },
  { key: "TERMINEE", label: "Terminée", color: "#FFDFC7" },
];

export function ProjectDetailClient() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const targetMessageId = searchParams.get("message");
  const { user, refreshUser, toast } = useAuth();
  const cachedProj = id
    ? getCached<{
        project: ProjectDetail;
        permissions: {
          canEdit: boolean;
          canManage: boolean;
          canAssign?: boolean;
          canDelete?: boolean;
          isClosed: boolean;
          isPublicOverview?: boolean;
        };
      }>(`project:${id}`)
    : null;
  const [project, setProject] = useState<ProjectDetail | null>(cachedProj?.project || null);
  const [perms, setPerms] = useState<{
    canEdit: boolean;
    canManage: boolean;
    canAssign?: boolean;
    canDelete?: boolean;
    isClosed: boolean;
    isPublicOverview?: boolean;
  }>(
    cachedProj?.permissions || {
      canEdit: false,
      canManage: false,
      canAssign: false,
      canDelete: false,
      isClosed: false,
      isPublicOverview: false,
    }
  );
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!cachedProj);
  const [tab, setTab] = useState<"overview" | "kanban" | "video" | "files" | "chat" | "history">(
    () => {
      if (
        tabParam === "kanban" ||
        tabParam === "video" ||
        tabParam === "files" ||
        tabParam === "chat" ||
        tabParam === "history"
      ) {
        return tabParam;
      }
      return "overview";
    }
  );
  useEffect(() => {
    if (!tabParam) return;
    if (
      tabParam === "overview" ||
      tabParam === "kanban" ||
      tabParam === "video" ||
      tabParam === "files" ||
      tabParam === "chat" ||
      tabParam === "history"
    ) {
      if (tabParam !== "overview" && perms.isPublicOverview) return;
      setTab(tabParam);
    }
  }, [tabParam, targetMessageId, perms.isPublicOverview]);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  // Add member
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [allMembers, setAllMembers] = useState<{ id: string; fullName: string; pseudo: string }[]>([]);
  const [newMemberId, setNewMemberId] = useState("");
  const [newMemberRole, setNewMemberRole] = useState("COLLABORATEUR");
  const [newMemberProfile, setNewMemberProfile] = useState("");

  // External guest invitation (COLLABORATION projects)
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteProfile, setInviteProfile] = useState("");
  const [inviting, setInviting] = useState(false);
  const [pendingInvites, setPendingInvites] = useState<
    { id: string; fullName: string; email: string; projectProfile?: string | null; expiresAt: string }[]
  >([]);
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(null);

  // Needed profiles editing
  const [editingProfiles, setEditingProfiles] = useState(false);
  const [profilesDraft, setProfilesDraft] = useState<string[]>([]);

  // Short description editing
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState("");

  // Phase form
  const [phaseName, setPhaseName] = useState("");
  const [phaseType, setPhaseType] = useState("REALISATION");

  // Resource form
  const [resModalOpen, setResModalOpen] = useState(false);
  const [resTitle, setResTitle] = useState("");
  const [resUrl, setResUrl] = useState("");
  const [resType, setResType] = useState("DRIVE_LINK");
  const [uploadingFile, setUploadingFile] = useState(false);
  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);

  // Video review
  const [reviewComment, setReviewComment] = useState("");
  const [reviewStatus, setReviewStatus] = useState<"VALIDE" | "A_CORRIGER" | "COMMENTAIRE">("COMMENTAIRE");
  const [driveInput, setDriveInput] = useState("");

  const loadProject = useCallback(async () => {
    if (!id) return;
    const res = await fetch(`/api/projects/${id}`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) {
      if (data.closedForGuest) {
        refreshUser();
      }
      setError(data.error || "Projet inaccessible.");
      setLoading(false);
      return;
    }
    setCached(`project:${id}`, { project: data.project, permissions: data.permissions });
    setProject(data.project);
    setPerms(data.permissions);
    setDriveInput(data.project.videoProduction?.driveFolderUrl || "");
    setLoading(false);
  }, [id]);

  useEffect(() => {
    loadProject();
  }, [loadProject]);

  async function deleteProject() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/projects/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "Suppression impossible.", "error");
        return;
      }
      invalidateCached("projects:");
      invalidateCached("dashboard");
      invalidateCached("tasks:");
      invalidateCached(`project:${id}`);
      toast("Projet supprimé définitivement.");
      setDeleteModalOpen(false);
      router.replace("/projects");
    } finally {
      setDeleting(false);
    }
  }

  async function patchProject(payload: Record<string, unknown>, successMsg?: string) {
    const res = await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Action impossible.", "error");
      return;
    }
    if (successMsg) toast(successMsg);
    if (
      "addMember" in payload ||
      "removeMemberId" in payload ||
      "updateMemberProfile" in payload ||
      "neededProfiles" in payload ||
      "description" in payload ||
      "status" in payload
    ) {
      invalidateCached("projects:");
    }
    if (
      "addMember" in payload ||
      "removeMemberId" in payload ||
      "updateMemberProfile" in payload
    ) {
      invalidateCached("tasks:");
      invalidateCached("dashboard");
    }
    loadProject();
  }

  async function moveTask(taskId: string, status: string) {
    if (!perms.canEdit) {
      toast("Projet en lecture seule ou permission insuffisante.", "error");
      return;
    }
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      toast("Déplacement impossible.", "error");
      return;
    }
    loadProject();
  }

  async function assignTaskMembers(taskId: string, assigneeIds: string[]) {
    if (!perms.canAssign) {
      toast(
        `Seul le ${getProjectLeadLabel(project?.category)} de ce projet peut assigner une tâche à un autre membre.`,
        "error"
      );
      return;
    }
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assigneeIds }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || "Assignation impossible.", "error");
      return;
    }
    invalidateCached("tasks:");
    invalidateCached("dashboard");
    toast("Responsables mis à jour !");
    loadProject();
  }

  async function openAddMember() {
    setNewMemberRole("COLLABORATEUR");
    setNewMemberProfile("");
    setMemberModalOpen(true);
    const res = await fetch("/api/members");
    if (res.ok) {
      const data = await res.json();
      const list: { id: string; fullName: string; pseudo: string }[] = data.members || [];
      setAllMembers(list);
      const existingIds = new Set(project?.members.map((m) => m.userId) || []);
      const firstNew = list.find((m) => !existingIds.has(m.id)) || list[0];
      if (firstNew) setNewMemberId(firstNew.id);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !project) return;
    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const upRes = await fetch("/api/upload", { method: "POST", body: fd });
      const upData = await upRes.json();
      if (!upRes.ok) {
        toast(upData.error || "Erreur d'upload.", "error");
        return;
      }
      await fetch("/api/resources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: upData.file.originalName,
          type: "FILE",
          category: project.category === "AUDIOVISUEL" ? "Audiovisuel" : "Développement",
          fileUrl: upData.file.url,
          fileName: upData.file.originalName,
          fileSize: upData.file.size,
          mimeType: upData.file.mimeType,
          projectId: project.id,
        }),
      });
      toast("Fichier ajouté au projet !");
      loadProject();
    } finally {
      setUploadingFile(false);
    }
  }

  async function addLinkResource(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    const res = await fetch("/api/resources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: resTitle,
        type: resType,
        category: project.category === "AUDIOVISUEL" ? "Audiovisuel" : "Développement",
        externalUrl: resUrl,
        projectId: project.id,
      }),
    });
    if (res.ok) {
      toast("Ressource ajoutée !");
      setResModalOpen(false);
      setResTitle("");
      setResUrl("");
      loadProject();
    }
  }

  const loadPendingInvites = useCallback(async () => {
    if (!id) return;
    const res = await fetch(`/api/projects/${id}/invite`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      setPendingInvites(data.invitations || []);
    }
  }, [id]);

  function openInviteModal() {
    setInviteName("");
    setInviteEmail("");
    setInviteProfile("");
    setLastInviteLink(null);
    setInviteOpen(true);
    loadPendingInvites();
  }

  async function submitExternalInvite(e: React.FormEvent) {
    e.preventDefault();
    if (inviting) return;
    setInviting(true);
    setLastInviteLink(null);
    try {
      const res = await fetch(`/api/projects/${id}/invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: inviteName,
          email: inviteEmail,
          projectProfile: inviteProfile || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "Impossible d'envoyer l'invitation.", "error");
        return;
      }
      if (data.emailSent) {
        toast(`Invitation envoyée par email à ${inviteEmail} !`);
      } else {
        setLastInviteLink(data.inviteUrl || null);
        toast("Lien d'invitation généré (SMTP non envoyé).");
      }
      setInviteName("");
      setInviteEmail("");
      setInviteProfile("");
      loadPendingInvites();
    } finally {
      setInviting(false);
    }
  }

  async function revokeExternalInvite(inviteId: string) {
    const res = await fetch(
      `/api/projects/${id}/invite?inviteId=${encodeURIComponent(inviteId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      toast("Invitation révoquée.");
      setPendingInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
    }
  }

  if (loading) return <AppShell><div className="p-5 sm:p-8 w-full"><ListSkeleton count={6} /></div></AppShell>;
  if (error || !project) {
    return (
      <AppShell>
        <div className="p-8 max-w-xl mx-auto">
          <div className="brut-card p-8 text-center space-y-4">
            <h1 className="text-xl font-bold text-hi">{error || "Projet introuvable"}</h1>
            {user?.role !== "EXTERNE" && (
              <Link href="/projects" className="brut-btn brut-btn-sec">
                <ArrowLeft size={16} /> Retour aux projets
              </Link>
            )}
          </div>
        </div>
      </AppShell>
    );
  }

  const isExternal = user?.role === "EXTERNE";
  const isAV = project.category === "AUDIOVISUEL";
  const isCollab = project.category === "COLLABORATION";
  const driveEmbed = getGoogleDriveEmbedUrl(project.videoProduction?.driveFolderUrl);
  const neededProfiles = project.neededProfiles || [];
  const profileAssignees = new Map<string, string[]>();
  for (const m of project.members) {
    const key = (m.profile || "").trim().toLowerCase();
    if (!key) continue;
    const list = profileAssignees.get(key) || [];
    list.push(m.user.fullName);
    profileAssignees.set(key, list);
  }
  const openProfiles = neededProfiles.filter(
    (p) => !profileAssignees.has(p.trim().toLowerCase())
  );
  const filledProfiles = neededProfiles.filter((p) =>
    profileAssignees.has(p.trim().toLowerCase())
  );

  const isPublicOverview = Boolean(perms.isPublicOverview);
  const tabs = isPublicOverview
    ? ([{ key: "overview", label: "Aperçu", icon: Info }] as const)
    : ([
        { key: "overview", label: "Aperçu", icon: Info },
        { key: "kanban", label: `Tâches (${project.tasks.length})`, icon: LayoutGrid },
        ...(isAV ? [{ key: "video", label: "Production vidéo", icon: Video }] : []),
        { key: "files", label: `Ressources (${project.resources.length})`, icon: FolderOpen },
        { key: "chat", label: "Discussion", icon: MessageSquare },
        ...(!isExternal ? [{ key: "history", label: "Historique", icon: History }] : []),
      ] as const);

  return (
    <AppShell>
      <div className="p-5 sm:p-8 w-full space-y-6">
        {/* Top bar */}
        <div className="space-y-3">
          {!isExternal && (
            <Link href="/projects" className="inline-flex items-center gap-1.5 text-sm font-semibold text-mute hover:text-ink">
              <ArrowLeft size={15} /> Tous les projets
            </Link>
          )}

          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap mb-2">
                <CategoryTag category={project.category} />
                <span
                  className={`brut-tag ${
                    perms.isClosed
                      ? "brut-tag-hi"
                      : project.status === "EN_COURS"
                      ? "bg-yel"
                      : "bg-bg"
                  }`}
                >
                  {perms.isClosed && <Lock size={12} />}
                  {PROJECT_STATUS_LABELS[project.status] || project.status}
                </span>
                {perms.isClosed && !isPublicOverview && (
                  <span className="brut-tag bg-bg">Lecture seule</span>
                )}
                {isPublicOverview && (
                  <span className="brut-tag bg-tint">Aperçu public</span>
                )}
              </div>
              <h1 className="text-[28px] font-bold tracking-[-0.02em] leading-tight">
                {project.name}
                <span className="text-av">.</span>
              </h1>
              {editingDesc ? (
                <div className="mt-2 max-w-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-mute">Description (l’essentiel)</span>
                    <span className="text-[11px] font-semibold text-mute tabular-nums">
                      {descDraft.length} / {PROJECT_DESCRIPTION_MAX_LENGTH}
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={PROJECT_DESCRIPTION_MAX_LENGTH}
                    value={descDraft}
                    onChange={(e) =>
                      setDescDraft(e.target.value.slice(0, PROJECT_DESCRIPTION_MAX_LENGTH))
                    }
                    placeholder="En 1 ou 2 phrases : l’essentiel du projet (250 caractères max)..."
                    className="brut-field !py-2 text-sm"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingDesc(false)}
                      className="brut-btn brut-btn-sec brut-btn-sm"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await patchProject(
                          { description: descDraft.trim() },
                          "Description mise à jour !"
                        );
                        setEditingDesc(false);
                      }}
                      className="brut-btn brut-btn-sm"
                    >
                      Enregistrer
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2 mt-1 max-w-2xl">
                  <p className="text-sm text-mute line-clamp-2">
                    {truncateProjectDescription(project.description) ||
                      "Aucune description renseignée."}
                  </p>
                  {perms.canManage && !perms.isClosed && (
                    <button
                      type="button"
                      onClick={() => {
                        setDescDraft(
                          (project.description || "").trim().slice(0, PROJECT_DESCRIPTION_MAX_LENGTH)
                        );
                        setEditingDesc(true);
                      }}
                      title="Modifier la description"
                      aria-label="Modifier la description"
                      className="p-1 rounded-md hover:bg-tint text-mute hover:text-ink transition-colors shrink-0"
                    >
                      <Pencil size={13} strokeWidth={2.2} />
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 flex-wrap md:max-w-[48%] lg:max-w-none lg:shrink-0 self-end md:self-start ml-auto">
              {project.githubUrl && (
                <a
                  href={project.githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="brut-btn brut-btn-sec brut-btn-sm"
                >
                  <Github size={16} /> GitHub
                </a>
              )}
              {perms.canEdit && (
                <button
                  type="button"
                  onClick={() => setTaskModalOpen(true)}
                  className="brut-btn brut-btn-sm"
                >
                  <Plus size={16} /> Ajouter une tâche
                </button>
              )}
              {perms.canManage && (
                <button
                  type="button"
                  onClick={() =>
                    patchProject(
                      { status: perms.isClosed ? "EN_COURS" : "CLOTURE" },
                      perms.isClosed ? "Projet réouvert." : "Projet clôturé (lecture seule)."
                    )
                  }
                  className="brut-btn brut-btn-sec brut-btn-sm"
                >
                  {perms.isClosed ? <Unlock size={15} /> : <Lock size={15} />}
                  {perms.isClosed ? "Réouvrir" : "Clôturer"}
                </button>
              )}
              {perms.canDelete && (
                <button
                  type="button"
                  onClick={() => setDeleteModalOpen(true)}
                  className="brut-btn brut-btn-danger brut-btn-sm"
                >
                  <Trash2 size={15} />
                  Supprimer
                </button>
              )}
            </div>
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-2 border-b-2 border-ink">
            {tabs.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key as typeof tab)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-t-xl border-2 border-b-0 font-bold text-sm whitespace-nowrap transition-colors ${
                    tab === t.key
                      ? "bg-yel border-ink -mb-[2px] pb-[10px]"
                      : "bg-transparent border-transparent hover:bg-tint text-mute hover:text-ink"
                  }`}
                >
                  <Icon size={16} />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* OVERVIEW TAB */}
        {tab === "overview" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-5">
              {isPublicOverview && (
                <div className="brut-announce text-sm flex items-start gap-2.5">
                  <Info size={18} className="shrink-0 mt-0.5" />
                  <p>
                    <b>Aperçu en lecture seule</b> : vous ne participez pas à ce projet. Vous pouvez consulter son statut, ses informations générales et les membres impliqués ; les tâches, ressources, discussions et l’historique restent réservés aux participants.
                  </p>
                </div>
              )}

              <div className="brut-card p-5 space-y-4">
                {!isPublicOverview ? (
                  <>
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-bold">Avancement global</h2>
                      <span className="font-bold text-lg">{project.progress} %</span>
                    </div>
                    <div className="brut-bar !w-full !h-3.5">
                      <i
                        style={{
                          width: `${project.progress}%`,
                          background: isAV ? "#FF6A1A" : "#2F5BFF",
                        }}
                      />
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h2 className="text-lg font-bold">Informations du projet</h2>
                    <span
                      className={`brut-tag ${
                        perms.isClosed
                          ? "brut-tag-hi"
                          : project.status === "EN_COURS"
                          ? "bg-yel"
                          : "bg-bg"
                      }`}
                    >
                      {perms.isClosed && <Lock size={12} />}
                      {PROJECT_STATUS_LABELS[project.status] || project.status}
                    </span>
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2">
                  <div className="bg-bg border border-line rounded-xl p-3">
                    <p className="text-mute font-semibold">Début</p>
                    <p className="font-bold mt-0.5">{formatFullDate(project.startDate)}</p>
                  </div>
                  <div className="bg-bg border border-line rounded-xl p-3">
                    <p className="text-mute font-semibold">Échéance</p>
                    <p className="font-bold mt-0.5">{formatFullDate(project.dueDate)}</p>
                  </div>
                  <div className="bg-bg border border-line rounded-xl p-3">
                    <p className="text-mute font-semibold">Participants</p>
                    <p className="font-bold mt-0.5">{project.members.length} membres</p>
                  </div>
                  {!isPublicOverview ? (
                    <div className="bg-bg border border-line rounded-xl p-3">
                      <p className="text-mute font-semibold">Tâches finies</p>
                      <p className="font-bold mt-0.5">
                        {project.tasks.filter((t) => t.status === "TERMINEE").length}/{project.tasks.length}
                      </p>
                    </div>
                  ) : (
                    <div className="bg-bg border border-line rounded-xl p-3">
                      <p className="text-mute font-semibold">Statut</p>
                      <p className="font-bold mt-0.5">
                        {PROJECT_STATUS_LABELS[project.status] || project.status}
                      </p>
                    </div>
                  )}
                </div>
                {project.objectives && (
                  <div className="pt-2 border-t border-line">
                    <h3 className="font-bold text-sm mb-1">Objectifs</h3>
                    <p className="text-sm text-mute">{project.objectives}</p>
                  </div>
                )}
              </div>

              {/* Phases de réalisation & déploiement */}
              {!isPublicOverview && (
                <div className="brut-card p-5 space-y-4">
                  <h2 className="text-lg font-bold">Phases de réalisation & déploiement</h2>
                <div className="space-y-2">
                  {project.phases.map((ph) => (
                    <div
                      key={ph.id}
                      className="flex items-center justify-between gap-3 border-2 border-ink rounded-xl px-3.5 py-2.5 bg-bg"
                    >
                      <div>
                        <p className="font-semibold text-sm">{ph.name}</p>
                        <p className="text-xs text-mute">
                          {ph.type === "DEPLOIEMENT" ? "Déploiement" : "Réalisation"} ·{" "}
                          {formatDayMonth(ph.dueDate)}
                        </p>
                      </div>
                      <select
                        disabled={!perms.canEdit}
                        value={ph.status}
                        onChange={(e) =>
                          patchProject({ updatePhase: { id: ph.id, status: e.target.value } })
                        }
                        className="brut-field !w-auto !min-h-[34px] !text-xs font-bold"
                      >
                        <option value="A_FAIRE">À faire</option>
                        <option value="EN_COURS">En cours</option>
                        <option value="TERMINEE">Terminée</option>
                      </select>
                    </div>
                  ))}
                  {project.phases.length === 0 && (
                    <p className="text-sm text-mute">Aucune phase définie.</p>
                  )}
                </div>
                {perms.canManage && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!phaseName.trim()) return;
                      patchProject({ addPhase: { name: phaseName, type: phaseType } }, "Phase ajoutée !");
                      setPhaseName("");
                    }}
                    className="flex gap-2 flex-wrap pt-2 border-t border-line"
                  >
                    <input
                      className="brut-field flex-1 min-w-[180px] !min-h-[40px]"
                      value={phaseName}
                      onChange={(e) => setPhaseName(e.target.value)}
                      placeholder="Ajouter une phase..."
                    />
                    <select
                      className="brut-field !w-auto !min-h-[40px]"
                      value={phaseType}
                      onChange={(e) => setPhaseType(e.target.value)}
                    >
                      <option value="REALISATION">Réalisation</option>
                      <option value="DEPLOIEMENT">Déploiement</option>
                    </select>
                    <button type="submit" className="brut-btn brut-btn-sm">
                      Ajouter
                    </button>
                  </form>
                )}
              </div>
              )}
            </div>

            {/* Right column: Lead + Members */}
            <div className="space-y-5">
              <div className="brut-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="text-lg font-bold">Participants</h2>
                  {perms.canManage && (
                    <div className="flex items-center gap-1.5">
                      {isCollab && !perms.isClosed && (
                        <button
                          type="button"
                          onClick={openInviteModal}
                          className="brut-btn brut-btn-sm"
                        >
                          <Mail size={14} /> Inviter
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={openAddMember}
                        className="brut-btn brut-btn-sec brut-btn-sm"
                      >
                        <UserPlus size={14} /> Ajouter
                      </button>
                    </div>
                  )}
                </div>
                <div className="space-y-3">
                  {project.members.map((m) => {
                    const hasCustomProfile =
                      Boolean(m.profile) &&
                      !neededProfiles.some(
                        (p) => p.trim().toLowerCase() === (m.profile || "").trim().toLowerCase()
                      );
                    return (
                      <div key={m.userId} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar
                              name={m.user.fullName}
                              color={m.user.avatarColor}
                              url={m.user.avatarUrl}
                              size={30}
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-sm truncate">{m.user.fullName}</p>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[11px] font-bold text-acc">
                                  {PROJECT_ROLE_LABELS[m.projectRole] || m.projectRole}
                                </span>
                                {m.profile && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-yel/80 border border-ink leading-tight">
                                    {m.profile}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          {perms.canManage && m.userId !== project.leadId && (
                            <button
                              type="button"
                              onClick={() => patchProject({ removeMemberId: m.userId }, "Membre retiré.")}
                              className="p-1.5 rounded-lg hover:bg-[#FFD6E5] text-mute hover:text-hi shrink-0"
                              title="Retirer du projet"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                        {perms.canManage && !perms.isClosed && neededProfiles.length > 0 && (
                          <div className="pl-[38px]">
                            <select
                              aria-label={`Profil de ${m.user.fullName}`}
                              value={m.profile || ""}
                              onChange={(e) =>
                                patchProject(
                                  {
                                    updateMemberProfile: {
                                      userId: m.userId,
                                      profile: e.target.value || null,
                                    },
                                  },
                                  e.target.value
                                    ? `Profil « ${e.target.value} » assigné à ${m.user.fullName}.`
                                    : `Profil retiré pour ${m.user.fullName}.`
                                )
                              }
                              className="w-full text-[11px] font-semibold border border-line rounded-lg px-2 py-1 bg-bg hover:border-ink transition-colors"
                            >
                              <option value="">Aucun profil assigné</option>
                              {hasCustomProfile && m.profile && (
                                <option value={m.profile}>{m.profile}</option>
                              )}
                              {neededProfiles.map((prof) => (
                                <option key={prof} value={prof}>
                                  {prof}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {(neededProfiles.length > 0 || perms.canManage) && (
                <div className="brut-card p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold inline-flex items-center gap-2">
                      <UserSearch size={18} strokeWidth={2.1} />
                      Profils recherchés
                    </h2>
                    <div className="flex items-center gap-1.5">
                      {neededProfiles.length > 0 && (
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full border border-ink ${
                            openProfiles.length === 0 ? "bg-[#D9FBE5]" : "bg-tint"
                          }`}
                        >
                          {openProfiles.length === 0
                            ? "Complet"
                            : `${filledProfiles.length}/${neededProfiles.length} pourvus`}
                        </span>
                      )}
                      {perms.canManage && !editingProfiles && (
                        <button
                          type="button"
                          onClick={() => {
                            setProfilesDraft(neededProfiles);
                            setEditingProfiles(true);
                          }}
                          className="p-1.5 rounded-lg border-2 border-ink bg-white hover:bg-tint transition-colors"
                          title="Modifier les profils recherchés"
                          aria-label="Modifier les profils recherchés"
                        >
                          <Pencil size={13} strokeWidth={2.2} />
                        </button>
                      )}
                    </div>
                  </div>
                  {editingProfiles ? (
                    <div className="space-y-3">
                      <NeededProfilesInput
                        value={profilesDraft}
                        onChange={setProfilesDraft}
                        category={project.category}
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingProfiles(false)}
                          className="brut-btn brut-btn-sec brut-btn-sm"
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await patchProject(
                              { neededProfiles: profilesDraft },
                              "Profils recherchés mis à jour !"
                            );
                            setEditingProfiles(false);
                          }}
                          className="brut-btn brut-btn-sm"
                        >
                          Enregistrer
                        </button>
                      </div>
                    </div>
                  ) : neededProfiles.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {neededProfiles.map((prof) => {
                        const assignees = profileAssignees.get(prof.trim().toLowerCase()) || [];
                        const isFilled = assignees.length > 0;
                        return (
                          <span
                            key={prof}
                            className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full border-2 border-ink ${
                              isFilled ? "bg-[#D9FBE5]" : "bg-yel"
                            }`}
                            title={isFilled ? `Assigné à ${assignees.join(", ")}` : "Profil encore recherché"}
                          >
                            {isFilled && <CheckCircle2 size={12} strokeWidth={2.4} />}
                            <span>{prof}</span>
                            {isFilled && (
                              <span className="font-semibold opacity-80">
                                · {assignees.join(", ")}
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-mute">
                      Aucun profil recherché défini. Cliquez sur le crayon pour indiquer les compétences souhaitées.
                    </p>
                  )}
                  {isPublicOverview && !perms.isClosed && openProfiles.length > 0 && (
                    <p className="text-xs text-mute pt-1 border-t border-line">
                      Contacte <b>{project.lead.fullName}</b> dans la messagerie pour rejoindre ce projet.
                    </p>
                  )}
                </div>
              )}

              {project.externalLinks.length > 0 && (
                <div className="brut-card-flat bg-white p-5 space-y-2.5">
                  <h3 className="font-bold text-sm">Liens utiles</h3>
                  {project.externalLinks.map((lk, i) => (
                    <a
                      key={i}
                      href={lk.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between text-sm font-semibold text-acc hover:underline"
                    >
                      <span>{lk.label}</span>
                      <ExternalLink size={14} />
                    </a>
                  ))}
                </div>
              )}

              {project.client && (
                <div className="brut-announce">
                  <h3 className="font-bold text-sm">Client associé</h3>
                  <p className="font-bold mt-1">{project.client.company || project.client.name}</p>
                  <p className="text-xs mt-0.5">{project.client.name}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* KANBAN TAB */}
        {tab === "kanban" && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
            {KANBAN_COLS.map((col) => {
              const items = project.tasks.filter((t) => t.status === col.key);
              return (
                <div
                  key={col.key}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (draggingId) {
                      moveTask(draggingId, col.key);
                      setDraggingId(null);
                    }
                  }}
                  className="border-2 border-ink rounded-2xl bg-white p-3.5 min-h-[300px] flex flex-col gap-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full border-2 border-ink" style={{ background: col.color }} />
                    <h3 className="font-bold text-sm">{col.label}</h3>
                    <span className="text-xs font-bold bg-bg border border-ink rounded-full px-2">
                      {items.length}
                    </span>
                  </div>
                  <div className="space-y-2.5 flex-1">
                    {items.map((task) => {
                      const taskAssignees =
                        task.assignees && task.assignees.length > 0
                          ? task.assignees
                          : task.assignee
                          ? [task.assignee]
                          : [];
                      const assignedIdSet = new Set(taskAssignees.map((a) => a.id));
                      const unassignedMembers = project.members.filter(
                        (m) => !assignedIdSet.has(m.userId)
                      );
                      return (
                      <div
                        key={task.id}
                        draggable={perms.canEdit}
                        onDragStart={() => setDraggingId(task.id)}
                        className="border-2 border-ink rounded-xl bg-bg p-3 space-y-2 cursor-grab active:cursor-grabbing"
                      >
                        <p className="font-semibold text-sm">{task.title}</p>
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-1.5">
                            {taskAssignees.length > 0 && (
                              <div
                                className="flex items-center -space-x-1.5"
                                title={taskAssignees.map((a) => a.fullName).join(", ")}
                              >
                                {taskAssignees.slice(0, 4).map((a) => (
                                  <span key={a.id} className="inline-flex rounded-full ring-2 ring-bg">
                                    <Avatar
                                      name={a.fullName}
                                      color={a.avatarColor}
                                      url={a.avatarUrl}
                                      size={22}
                                    />
                                  </span>
                                ))}
                                {taskAssignees.length > 4 && (
                                  <span className="inline-flex items-center justify-center rounded-full bg-yel border border-ink text-[10px] font-bold px-1 h-[22px] ring-2 ring-bg">
                                    +{taskAssignees.length - 4}
                                  </span>
                                )}
                              </div>
                            )}
                            {task.priority === "HAUTE" ? (
                              <span className="text-hi font-bold inline-flex items-center gap-0.5">
                                <Flag size={11} /> Haute
                              </span>
                            ) : (
                              <span className="text-mute">{TASK_PRIORITY_LABELS[task.priority]}</span>
                            )}
                          </div>
                          <span className="text-mute">{formatShortDate(task.dueDate)}</span>
                        </div>
                        {(perms.canAssign || perms.canEdit) && (
                          <div className="space-y-1.5">
                            {perms.canAssign ? (
                              <div className="space-y-1">
                                {taskAssignees.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {taskAssignees.map((a) => (
                                      <span
                                        key={a.id}
                                        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-yel border border-ink"
                                      >
                                        <span className="truncate max-w-[95px]">
                                          {a.fullName.split(" ")[0]}
                                        </span>
                                        <button
                                          type="button"
                                          aria-label={`Retirer ${a.fullName}`}
                                          onClick={() =>
                                            assignTaskMembers(
                                              task.id,
                                              taskAssignees
                                                .map((x) => x.id)
                                                .filter((uid) => uid !== a.id)
                                            )
                                          }
                                          className="hover:text-hi leading-none"
                                        >
                                          ×
                                        </button>
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {unassignedMembers.length > 0 && (
                                  <select
                                    aria-label={`Ajouter un responsable à ${task.title}`}
                                    value=""
                                    onChange={(e) => {
                                      const nextId = e.target.value;
                                      if (!nextId) return;
                                      assignTaskMembers(task.id, [
                                        ...taskAssignees.map((a) => a.id),
                                        nextId,
                                      ]);
                                    }}
                                    className="w-full text-[11px] font-semibold border border-line rounded-lg px-2 py-1 bg-white"
                                  >
                                    <option value="">
                                      {taskAssignees.length > 0
                                        ? "+ Ajouter un responsable..."
                                        : "Assigner un responsable..."}
                                    </option>
                                    {unassignedMembers.map((m) => (
                                      <option key={m.userId} value={m.userId}>
                                        {m.user.fullName}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            ) : (
                              <p className="text-[11px] text-mute truncate">
                                {taskAssignees.length > 0
                                  ? taskAssignees.map((a) => a.fullName).join(", ")
                                  : "Non assignée"}
                              </p>
                            )}
                            {perms.canEdit && (
                              <select
                                aria-label={`Statut de ${task.title}`}
                                value={task.status}
                                onChange={(e) => moveTask(task.id, e.target.value)}
                                className="w-full text-[11px] font-bold border border-ink rounded-lg px-2 py-1 bg-white"
                              >
                                {KANBAN_COLS.map((c) => (
                                  <option key={c.key} value={c.key}>
                                    {c.label}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* VIDEO PRODUCTION TAB (Audiovisuel) */}
        {tab === "video" && project.videoProduction && (
          <div className="space-y-6">
            <div className="brut-card p-5 space-y-4">
              <h2 className="text-lg font-bold">Pipeline de production vidéo</h2>
              <div className="flex items-center gap-2 flex-wrap">
                {VIDEO_STAGES.map((st, idx) => {
                  const active = project.videoProduction?.stage === st.key;
                  const currentIdx = VIDEO_STAGES.findIndex(
                    (s) => s.key === project.videoProduction?.stage
                  );
                  const done = idx < currentIdx;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      disabled={!perms.canEdit}
                      onClick={() =>
                        patchProject(
                          { videoProduction: { stage: st.key } },
                          `Étape passée à : ${st.label}`
                        )
                      }
                      className={`px-3.5 py-2 rounded-full border-2 border-ink text-xs font-bold transition-all ${
                        active
                          ? "bg-av text-ink shadow-brut-sm"
                          : done
                          ? "bg-yel"
                          : "bg-white hover:bg-tint"
                      }`}
                    >
                      {idx + 1}. {st.label}
                    </button>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-line grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h3 className="font-bold text-sm mb-1">Synopsis</h3>
                  <p className="text-sm text-mute whitespace-pre-wrap">
                    {project.videoProduction.synopsis || "Aucun synopsis."}
                  </p>
                </div>
                <div className="space-y-2">
                  <label className="block font-bold text-sm">Dossier Google Drive (rushs & exports)</label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      className="brut-field !min-h-[40px]"
                      value={driveInput}
                      onChange={(e) => setDriveInput(e.target.value)}
                      placeholder="https://drive.google.com/drive/folders/..."
                    />
                    {perms.canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          patchProject(
                            { videoProduction: { driveFolderUrl: driveInput } },
                            "Lien Drive mis à jour."
                          )
                        }
                        className="brut-btn brut-btn-sm"
                      >
                        Enregistrer
                      </button>
                    )}
                  </div>
                  {project.videoProduction.driveFolderUrl && (
                    <a
                      href={project.videoProduction.driveFolderUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-acc hover:underline"
                    >
                      Ouvrir le dossier Drive <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              </div>

              {driveEmbed && (
                <div className="border-2 border-ink rounded-xl overflow-hidden h-[300px] bg-bg">
                  <iframe src={driveEmbed} className="w-full h-full" title="Aperçu média" />
                </div>
              )}
            </div>

            {/* Review feedback */}
            <div className="brut-card p-5 space-y-4">
              <h2 className="text-lg font-bold">Retours de relecture ({project.videoProduction.reviews.length})</h2>
              <div className="space-y-2.5">
                {project.videoProduction.reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="flex items-start gap-3 border-2 border-ink rounded-xl p-3.5 bg-bg"
                  >
                    <Avatar name={rev.author.fullName} color={rev.author.avatarColor} size={30} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm">{rev.author.fullName}</span>
                        <span
                          className={`brut-tag text-[11px] ${
                            rev.status === "VALIDE"
                              ? "bg-yel"
                              : rev.status === "A_CORRIGER"
                              ? "brut-tag-hi"
                              : ""
                          }`}
                        >
                          {rev.status === "VALIDE" ? (
                            <CheckCircle2 size={12} />
                          ) : rev.status === "A_CORRIGER" ? (
                            <AlertCircle size={12} />
                          ) : null}
                          {rev.status === "VALIDE"
                            ? "Validé"
                            : rev.status === "A_CORRIGER"
                            ? "À corriger"
                            : "Commentaire"}
                        </span>
                        <span className="text-xs text-mute">{formatRelative(rev.createdAt)}</span>
                      </div>
                      <p className="text-sm mt-1">{rev.comment}</p>
                    </div>
                  </div>
                ))}
              </div>
              {perms.canEdit && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!reviewComment.trim()) return;
                    patchProject(
                      { addVideoReview: { status: reviewStatus, comment: reviewComment } },
                      "Retour ajouté !"
                    );
                    setReviewComment("");
                  }}
                  className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-line"
                >
                  <select
                    className="brut-field !w-auto !min-h-[42px] font-bold"
                    value={reviewStatus}
                    onChange={(e) =>
                      setReviewStatus(e.target.value as "VALIDE" | "A_CORRIGER" | "COMMENTAIRE")
                    }
                  >
                    <option value="COMMENTAIRE">Commentaire</option>
                    <option value="VALIDE">Validé</option>
                    <option value="A_CORRIGER">À corriger</option>
                  </select>
                  <input
                    className="brut-field flex-1 !min-h-[42px]"
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Ex. Raccourcir le plan à 0:42..."
                  />
                  <button type="submit" className="brut-btn brut-btn-sm">
                    Publier
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* FILES & RESOURCES TAB */}
        {tab === "files" && (
          <div className="brut-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="text-lg font-bold">Documents & liens du projet</h2>
              {perms.canEdit && (
                <div className="flex items-center gap-2">
                  <label className="brut-btn brut-btn-sec brut-btn-sm cursor-pointer">
                    <FileUp size={15} />
                    {uploadingFile ? "Envoi..." : "Déposer un fichier"}
                    <input type="file" className="hidden" onChange={handleFileUpload} />
                  </label>
                  <button
                    type="button"
                    onClick={() => setResModalOpen(true)}
                    className="brut-btn brut-btn-sm"
                  >
                    <Plus size={15} /> Lien Drive / URL
                  </button>
                </div>
              )}
            </div>
            <div className="space-y-2">
              {project.resources.map((r) => (
                <div key={r.id} className="brut-trow">
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold">{r.title}</p>
                    <p className="text-xs text-mute">
                      {r.type} · ajouté par {r.author.fullName} · {formatRelative(r.createdAt)}
                    </p>
                  </div>
                  {r.fileUrl ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewFile({
                          name: r.fileName || r.title,
                          url: r.fileUrl!,
                          mimeType: r.mimeType,
                          size: r.fileSize,
                        })
                      }
                      className="brut-btn brut-btn-sec brut-btn-sm"
                    >
                      Aperçu
                    </button>
                  ) : r.externalUrl ? (
                    <a
                      href={r.externalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="brut-btn brut-btn-sec brut-btn-sm"
                    >
                      Ouvrir <ExternalLink size={14} />
                    </a>
                  ) : null}
                </div>
              ))}
              {project.resources.length === 0 && (
                <p className="text-sm text-mute py-6 text-center">
                  Aucun fichier ou lien rattaché à ce projet.
                </p>
              )}
            </div>
          </div>
        )}

        {/* CHAT TAB */}
        {tab === "chat" && project.channel && (
          <ChatPanel
            channelId={project.channel.id}
            channelTitle={`#${project.channel.name}`}
            channelDescription="Canal privé réservé aux participants de ce projet."
            highlightMessageId={targetMessageId}
            compact
          />
        )}

        {/* HISTORY TAB */}
        {tab === "history" && (
          <div className="brut-card p-5 space-y-2">
            <h2 className="text-lg font-bold mb-2">Historique des actions</h2>
            {project.activityLogs.map((log) => (
              <div key={log.id} className="brut-trow">
                <Avatar name={log.user.fullName} color={log.user.avatarColor} size={28} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm">
                    <span className="font-bold">{log.user.fullName}</span> — {log.details}
                  </p>
                  <p className="text-xs text-mute">{formatRelative(log.createdAt)}</p>
                </div>
              </div>
            ))}
            {project.activityLogs.length === 0 && (
              <p className="text-sm text-mute py-4">Aucune activité enregistrée.</p>
            )}
          </div>
        )}
      </div>

      <TaskModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        onCreated={loadProject}
        defaultProjectId={project.id}
      />

      <Modal open={memberModalOpen} onClose={() => setMemberModalOpen(false)} title="Ajouter un participant">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Membre</label>
            <select
              className="brut-field"
              value={newMemberId}
              onChange={(e) => setNewMemberId(e.target.value)}
            >
              {allMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} (@{m.pseudo})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Rôle dans ce projet</label>
            <select
              className="brut-field"
              value={newMemberRole}
              onChange={(e) => setNewMemberRole(e.target.value)}
            >
              <option value="COLLABORATEUR">Collaborateur</option>
              <option value="OBSERVATEUR">Observateur (lecture seule)</option>
              <option value="SCRUM_MASTER">Scrum Master</option>
              <option value="CHEF_VIDEO">Chef de vidéo</option>
              <option value="RESPONSABLE">Responsable</option>
            </select>
          </div>
          {neededProfiles.length > 0 && (
            <div>
              <label htmlFor="new-member-profile" className="block text-sm font-bold mb-1">
                Profil recherché correspondant
              </label>
              <select
                id="new-member-profile"
                className="brut-field"
                value={newMemberProfile}
                onChange={(e) => setNewMemberProfile(e.target.value)}
              >
                <option value="">— Aucun profil spécifique —</option>
                {openProfiles.length > 0 && (
                  <optgroup label="Profils encore recherchés">
                    {openProfiles.map((prof) => (
                      <option key={prof} value={prof}>
                        {prof}
                      </option>
                    ))}
                  </optgroup>
                )}
                {filledProfiles.length > 0 && (
                  <optgroup label="Déjà pourvus">
                    {filledProfiles.map((prof) => {
                      const who = (profileAssignees.get(prof.trim().toLowerCase()) || []).join(", ");
                      return (
                        <option key={prof} value={prof}>
                          {prof} (déjà assigné à {who})
                        </option>
                      );
                    })}
                  </optgroup>
                )}
              </select>
              <p className="text-xs text-mute mt-1">
                Assigner un profil le marque automatiquement comme pourvu dans la fiche du projet.
              </p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMemberModalOpen(false)} className="brut-btn brut-btn-sec">
              Annuler
            </button>
            <button
              type="button"
              onClick={() => {
                patchProject(
                  {
                    addMember: {
                      userId: newMemberId,
                      projectRole: newMemberRole,
                      ...(neededProfiles.length > 0 ? { profile: newMemberProfile || null } : {}),
                    },
                  },
                  newMemberProfile
                    ? `Participant ajouté (${newMemberProfile}) !`
                    : "Participant ajouté !"
                );
                setMemberModalOpen(false);
              }}
              className="brut-btn"
            >
              Ajouter
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={resModalOpen} onClose={() => setResModalOpen(false)} title="Ajouter un lien">
        <form onSubmit={addLinkResource} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Type</label>
            <select className="brut-field" value={resType} onChange={(e) => setResType(e.target.value)}>
              <option value="DRIVE_LINK">Lien Google Drive</option>
              <option value="URL">Lien web</option>
              <option value="TEMPLATE">Template / maquette</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Titre *</label>
            <input required className="brut-field" value={resTitle} onChange={(e) => setResTitle(e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">URL *</label>
            <input required type="url" className="brut-field" value={resUrl} onChange={(e) => setResUrl(e.target.value)} placeholder="https://..." />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResModalOpen(false)} className="brut-btn brut-btn-sec">Annuler</button>
            <button type="submit" className="brut-btn">Ajouter</button>
          </div>
        </form>
      </Modal>
      <Modal
        open={deleteModalOpen}
        onClose={() => !deleting && setDeleteModalOpen(false)}
        title="Supprimer ce projet ?"
        subtitle={`Action irréversible : « ${project.name} » sera supprimé avec ses tâches, phases, ressources et canal privé.`}
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={deleting}
            onClick={() => setDeleteModalOpen(false)}
            className="brut-btn brut-btn-sec"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={deleteProject}
            className="brut-btn brut-btn-danger"
          >
            <Trash2 size={15} />
            {deleting ? "Suppression..." : "Supprimer définitivement"}
          </button>
        </div>
      </Modal>
      <Modal
        open={inviteOpen}
        onClose={() => !inviting && setInviteOpen(false)}
        title="Inviter un collaborateur externe"
        subtitle={`Il recevra un lien par email et aura accès uniquement à « ${project.name} » jusqu’à sa clôture.`}
      >
        <div className="space-y-4">
          <form onSubmit={submitExternalInvite} className="space-y-3">
            <div>
              <label htmlFor="guest-name" className="block text-sm font-bold mb-1">
                Nom complet *
              </label>
              <input
                id="guest-name"
                required
                className="brut-field"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Ex. Aminata Sow"
              />
            </div>
            <div>
              <label htmlFor="guest-email" className="block text-sm font-bold mb-1">
                Adresse email *
              </label>
              <input
                id="guest-email"
                type="email"
                required
                className="brut-field"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="ex. aminata@studio.com"
              />
            </div>
            {neededProfiles.length > 0 && (
              <div>
                <label htmlFor="guest-profile" className="block text-sm font-bold mb-1">
                  Profil recherché correspondant
                </label>
                <select
                  id="guest-profile"
                  className="brut-field"
                  value={inviteProfile}
                  onChange={(e) => setInviteProfile(e.target.value)}
                >
                  <option value="">— Aucun profil spécifique —</option>
                  {openProfiles.length > 0 && (
                    <optgroup label="Profils encore recherchés">
                      {openProfiles.map((prof) => (
                        <option key={prof} value={prof}>
                          {prof}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {filledProfiles.length > 0 && (
                    <optgroup label="Déjà pourvus">
                      {filledProfiles.map((prof) => {
                        const who = (profileAssignees.get(prof.trim().toLowerCase()) || []).join(", ");
                        return (
                          <option key={prof} value={prof}>
                            {prof} (déjà assigné à {who})
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={inviting}
                onClick={() => setInviteOpen(false)}
                className="brut-btn brut-btn-sec"
              >
                Fermer
              </button>
              <button type="submit" disabled={inviting} className="brut-btn">
                <Mail size={15} />
                {inviting ? "Envoi..." : "Envoyer l’invitation"}
              </button>
            </div>
          </form>

          {lastInviteLink && (
            <div className="p-3 rounded-xl border-2 border-ink bg-yel/50 text-xs space-y-1 break-all">
              <p className="font-bold">Lien d’invitation (à transmettre si l’email n’a pas pu partir) :</p>
              <p className="font-mono">{lastInviteLink}</p>
            </div>
          )}

          {pendingInvites.length > 0 && (
            <div className="pt-3 border-t border-line space-y-2">
              <p className="text-xs font-bold text-mute uppercase tracking-wide">
                Invitations en attente ({pendingInvites.length})
              </p>
              {pendingInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-ink bg-bg text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold truncate">{inv.fullName}</p>
                    <p className="text-mute truncate">{inv.email}</p>
                    {inv.projectProfile && (
                      <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-yel/80 border border-ink">
                        {inv.projectProfile}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => revokeExternalInvite(inv.id)}
                    className="p-1.5 rounded-lg hover:bg-[#FFD6E5] text-hi shrink-0"
                    title="Révoquer l'invitation"
                    aria-label="Révoquer l'invitation"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </AppShell>
  );
}
