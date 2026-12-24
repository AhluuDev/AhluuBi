"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, Bell, Plus, Calendar, Check, Flag, Pencil, Trash2, Clock } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CategoryTag, DashboardSkeleton, Modal } from "@/components/Brand";
import { TaskModal } from "@/components/TaskModal";
import { getCached, invalidateCached, setCached } from "@/lib/clientCache";
import {
  formatDateTime,
  formatDayMonth,
  formatRelative,
  formatShortDate,
  getFirstName,
} from "@/lib/utils";

interface DashboardTask {
  id: string;
  title: string;
  status: string;
  priority: string;
  dueDate: string | null;
  project: { id: string; name: string; category: string } | null;
}

interface DashboardProject {
  id: string;
  name: string;
  category: string;
  status: string;
  dueDate: string | null;
  lead: { id: string; fullName: string; pseudo: string };
  progress: number;
}

interface DashboardAnnouncement {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  expiresAt?: string | null;
  author: { id?: string; fullName: string };
}

type AnnounceDuration = "keep" | "24h" | "3d" | "7d" | "14d" | "30d" | "never";

const ANNOUNCE_DURATION_OPTIONS: { value: Exclude<AnnounceDuration, "keep">; label: string }[] = [
  { value: "24h", label: "24 heures" },
  { value: "3d", label: "3 jours" },
  { value: "7d", label: "7 jours" },
  { value: "14d", label: "14 jours" },
  { value: "30d", label: "30 jours" },
  { value: "never", label: "Illimitée" },
];

interface DashboardEvent {
  id: string;
  title: string;
  startAt: string;
  pole: { name: string } | null;
}

interface DashboardDiscussion {
  id: string;
  channelId: string;
  content: string;
  author: { fullName: string; avatarColor: string; avatarUrl: string | null };
  channel: { id: string; name: string };
}

interface DashboardPayload {
  tasks: DashboardTask[];
  pendingTaskCount: number;
  projects: DashboardProject[];
  announcement: DashboardAnnouncement | null;
  upcomingEvents: DashboardEvent[];
  discussions: DashboardDiscussion[];
  unreadNotifications?: number;
}

const DASHBOARD_CACHE_KEY = "dashboard";

export function DashboardClient() {
  const { user, unreadNotifications, setUnreadNotifications, toast } = useAuth();
  const cached = getCached<DashboardPayload>(DASHBOARD_CACHE_KEY);
  const [loading, setLoading] = useState(!cached);
  const [tasks, setTasks] = useState<DashboardTask[]>(cached?.tasks || []);
  const [pendingTaskCount, setPendingTaskCount] = useState(cached?.pendingTaskCount || 0);
  const [projects, setProjects] = useState<DashboardProject[]>(cached?.projects || []);
  const [announcement, setAnnouncement] = useState<DashboardAnnouncement | null>(cached?.announcement || null);
  const [events, setEvents] = useState<DashboardEvent[]>(cached?.upcomingEvents || []);
  const [discussions, setDiscussions] = useState<DashboardDiscussion[]>(cached?.discussions || []);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [editingAnnounceId, setEditingAnnounceId] = useState<string | null>(null);
  const [announceTitle, setAnnounceTitle] = useState("");
  const [announceContent, setAnnounceContent] = useState("");
  const [announceDuration, setAnnounceDuration] = useState<AnnounceDuration>("7d");
  const [savingAnnounce, setSavingAnnounce] = useState(false);
  const [deleteAnnounceOpen, setDeleteAnnounceOpen] = useState(false);
  const [deletingAnnounce, setDeletingAnnounce] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (!res.ok) return;
      const data: DashboardPayload = await res.json();
      setCached(DASHBOARD_CACHE_KEY, data);
      setTasks(data.tasks || []);
      setPendingTaskCount(data.pendingTaskCount || 0);
      setProjects(data.projects || []);
      setAnnouncement(data.announcement || null);
      setEvents(data.upcomingEvents || []);
      setDiscussions(data.discussions || []);
      if (typeof data.unreadNotifications === "number") {
        setUnreadNotifications(data.unreadNotifications);
      }
    } finally {
      setLoading(false);
    }
  }, [setUnreadNotifications]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function toggleTask(task: DashboardTask) {
    const nextStatus = task.status === "TERMINEE" ? "A_FAIRE" : "TERMINEE";
    const delta = nextStatus === "TERMINEE" ? -1 : 1;
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
    );
    setPendingTaskCount((c) => Math.max(0, c + delta));
    const res = await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      toast("Impossible de mettre à jour la tâche.", "error");
      loadDashboard();
      return;
    }
    loadDashboard();
  }

  function openNewAnnouncement() {
    setEditingAnnounceId(null);
    setAnnounceTitle("");
    setAnnounceContent("");
    setAnnounceDuration("7d");
    setAnnounceOpen(true);
  }

  function openEditAnnouncement() {
    if (!announcement) return;
    setEditingAnnounceId(announcement.id);
    setAnnounceTitle(announcement.title);
    setAnnounceContent(announcement.content);
    setAnnounceDuration("keep");
    setAnnounceOpen(true);
  }

  async function saveAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (savingAnnounce) return;
    setSavingAnnounce(true);
    try {
      const isEditing = Boolean(editingAnnounceId);
      const res = await fetch("/api/announcements", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isEditing
            ? {
                id: editingAnnounceId,
                title: announceTitle,
                content: announceContent,
                duration: announceDuration,
              }
            : {
                title: announceTitle,
                content: announceContent,
                isPinned: true,
                duration: announceDuration === "keep" ? "7d" : announceDuration,
              }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "Impossible d'enregistrer l'annonce.", "error");
        return;
      }
      if (isEditing) {
        toast("Annonce modifiée !");
      } else if (data.emailStats?.sent > 0) {
        toast(`Annonce publiée et envoyée par email à ${data.emailStats.sent} membre(s) !`);
      } else if (data.emailStats && !data.emailStats.configured && data.emailStats.failed > 0) {
        toast("Annonce publiée (email non envoyé : SMTP non configuré).");
      } else if (data.emailStats?.failed > 0) {
        toast("Annonce publiée (échec d'envoi email aux membres).");
      } else {
        toast("Annonce publiée !");
      }
      invalidateCached(DASHBOARD_CACHE_KEY);
      setAnnounceOpen(false);
      setEditingAnnounceId(null);
      setAnnounceTitle("");
      setAnnounceContent("");
      setAnnounceDuration("7d");
      loadDashboard();
    } finally {
      setSavingAnnounce(false);
    }
  }

  async function confirmDeleteAnnouncement() {
    if (!announcement || deletingAnnounce) return;
    setDeletingAnnounce(true);
    try {
      const res = await fetch(`/api/announcements?id=${encodeURIComponent(announcement.id)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "Impossible de supprimer l'annonce.", "error");
        return;
      }
      setAnnouncement(null);
      invalidateCached(DASHBOARD_CACHE_KEY);
      setDeleteAnnounceOpen(false);
      toast("Annonce supprimée.");
      loadDashboard();
    } finally {
      setDeletingAnnounce(false);
    }
  }

  const filteredTasks = searchInput.trim()
    ? tasks.filter(
        (t) =>
          t.title.toLowerCase().includes(searchInput.toLowerCase()) ||
          t.project?.name.toLowerCase().includes(searchInput.toLowerCase())
      )
    : tasks;

  const canAnnounce = user?.role === "ADMIN" || user?.role === "COORDINATEUR";
  const canEditAnnouncement =
    !!announcement &&
    !!user &&
    (announcement.author.id === user.id || user.role === "ADMIN");

  return (
    <AppShell>
      {loading ? (
        <DashboardSkeleton />
      ) : (
        <div className="w-full min-h-screen flex flex-wrap">
          {/* CENTER MAIN COLUMN — pixel-faithful to Design v2 */}
          <div className="flex-[1_1_520px] min-w-0 px-5 sm:px-8 py-7 flex flex-col gap-7">
            {/* Greeting + toolbar */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-[28px] leading-[1.15] font-bold tracking-[-0.02em]">
                  Bonjour, {user ? getFirstName(user.fullName) : ""}
                  <span className="text-av">.</span>
                </h1>
                <p className="text-mute mt-1">
                  {pendingTaskCount === 0
                    ? "Toutes vos tâches sont à jour."
                    : `${pendingTaskCount} tâche${pendingTaskCount > 1 ? "s" : ""} à traiter avant vendredi.`}
                </p>
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <div className="relative min-w-[200px]">
                  <Search
                    size={17}
                    strokeWidth={1.9}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-mute pointer-events-none"
                  />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Rechercher"
                    aria-label="Rechercher sur le tableau de bord"
                    className="brut-field !pl-10 !min-w-[200px]"
                  />
                </div>
                <Link
                  href="/notifications"
                  className="brut-btn brut-btn-sec !px-3 relative"
                  aria-label="Notifications"
                >
                  <Bell size={18} strokeWidth={1.9} />
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-hi text-white text-[11px] font-bold border-2 border-ink flex items-center justify-center">
                      {unreadNotifications > 9 ? "9+" : unreadNotifications}
                    </span>
                  )}
                </Link>
                <button
                  type="button"
                  onClick={() => setTaskModalOpen(true)}
                  className="brut-btn"
                >
                  <Plus size={18} strokeWidth={2.2} />
                  Nouvelle tâche
                </button>
              </div>
            </div>

            {/* Section : Mes tâches */}
            <section>
              <div className="flex items-center justify-between">
                <h2 className="text-[18px] font-bold tracking-[-0.01em]">Mes tâches</h2>
                <Link href="/tasks" className="text-[13px] font-semibold text-acc hover:underline">
                  Ouvrir le Kanban
                </Link>
              </div>
              <div className="mt-2.5">
                {filteredTasks.length === 0 ? (
                  <p className="py-5 text-sm text-mute border-t border-line">
                    Aucune tâche trouvée.
                  </p>
                ) : (
                  filteredTasks.map((t) => {
                    const done = t.status === "TERMINEE";
                    return (
                      <div key={t.id} className="brut-trow flex-wrap sm:flex-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleTask(t)}
                          aria-label={done ? "Marquer comme à faire" : "Marquer comme terminée"}
                          className={`brut-cb ${done ? "brut-cb-done" : ""}`}
                        >
                          {done && <Check size={14} strokeWidth={3} />}
                        </button>
                        <div className="flex-1 min-w-[180px]">
                          <p
                            className={`font-semibold ${
                              done ? "line-through text-mute" : "text-ink"
                            }`}
                          >
                            {t.title}
                          </p>
                          <p className="text-[13px] text-mute">
                            {t.project?.name || "Tâche personnelle"}
                          </p>
                        </div>
                        <div className="w-[130px] text-[13px]">
                          {t.project && <CategoryTag category={t.project.category} />}
                        </div>
                        <div className="w-[84px] text-[13px]">
                          {t.priority === "HAUTE" && !done ? (
                            <span className="text-hi font-bold inline-flex items-center gap-1">
                              <Flag size={15} strokeWidth={2.2} />
                              Haute
                            </span>
                          ) : (
                            <span className="text-mute">
                              {t.priority === "HAUTE"
                                ? "Haute"
                                : t.priority === "MOYENNE"
                                ? "Moyenne"
                                : "Basse"}
                            </span>
                          )}
                        </div>
                        <div className="w-[92px] text-[13px] text-mute text-right sm:text-left">
                          {done ? "faite" : formatShortDate(t.dueDate)}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Section : Projets en cours */}
            <section>
              <div className="flex items-center justify-between">
                <h2 className="text-[18px] font-bold tracking-[-0.01em]">Projets en cours</h2>
                <Link
                  href="/projects"
                  className="text-[13px] font-semibold text-acc hover:underline"
                >
                  Voir tous les projets
                </Link>
              </div>
              <div className="mt-2.5">
                {projects.length === 0 ? (
                  <p className="py-5 text-sm text-mute border-t border-line">
                    Aucun projet actif pour le moment.
                  </p>
                ) : (
                  projects.map((p) => {
                    const isAV = p.category === "AUDIOVISUEL";
                    return (
                      <Link
                        key={p.id}
                        href={`/projects/${p.id}`}
                        className="brut-trow flex-wrap sm:flex-nowrap hover:bg-tint/40 -mx-2 px-2 rounded-lg transition-colors"
                      >
                        <div className="flex-1 min-w-[180px]">
                          <p className="font-semibold">{p.name}</p>
                          <div className="text-[13px] mt-0.5">
                            <CategoryTag category={p.category} />
                          </div>
                        </div>
                        <p className="text-[13px] text-mute w-[120px]">
                          {getFirstName(p.lead.fullName)}
                        </p>
                        <div className="flex items-center gap-2.5 w-[170px]">
                          <div className="brut-bar">
                            <i
                              style={{
                                width: `${p.progress}%`,
                                background: isAV ? "#FF6A1A" : "#2F5BFF",
                              }}
                            />
                          </div>
                          <span className="text-[13px] font-medium">{p.progress} %</span>
                        </div>
                        <p className="text-[13px] text-mute w-[92px] text-right sm:text-left">
                          {formatDayMonth(p.dueDate)}
                        </p>
                      </Link>
                    );
                  })
                )}
              </div>
            </section>
          </div>

          {/* RIGHT ASIDE — exact 300px column matching Design v2 */}
          <aside className="w-full xl:w-[300px] xl:flex-[0_0_300px] border-t-2 xl:border-t-0 xl:border-l-2 border-ink px-6 py-7 flex flex-col gap-7">
            {/* Yellow Announcement Card */}
            <section className="brut-announce">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[18px] font-bold tracking-[-0.01em]">Annonce</h2>
                <div className="flex items-center gap-1.5">
                  {canEditAnnouncement && (
                    <>
                      <button
                        type="button"
                        onClick={openEditAnnouncement}
                        aria-label="Modifier l'annonce"
                        title="Modifier l'annonce"
                        className="p-1.5 rounded-lg border-2 border-ink bg-white hover:bg-tint transition-colors"
                      >
                        <Pencil size={13} strokeWidth={2.2} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteAnnounceOpen(true)}
                        aria-label="Supprimer l'annonce"
                        title="Supprimer l'annonce"
                        className="p-1.5 rounded-lg border-2 border-ink bg-white text-hi hover:bg-hi hover:text-white transition-colors"
                      >
                        <Trash2 size={13} strokeWidth={2.2} />
                      </button>
                    </>
                  )}
                  {canAnnounce && (
                    <button
                      type="button"
                      onClick={openNewAnnouncement}
                      className="text-xs font-bold underline ml-0.5"
                    >
                      Publier
                    </button>
                  )}
                </div>
              </div>
              {announcement ? (
                <>
                  <p className="mt-2 font-semibold">{announcement.title}</p>
                  <p className="text-[13px] mt-1 whitespace-pre-line">{announcement.content}</p>
                  <p className="text-[13px] text-mute mt-2">
                    {getFirstName(announcement.author.fullName)} ·{" "}
                    {formatRelative(announcement.createdAt)}
                  </p>
                  {announcement.expiresAt && (
                    <p
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-ink/75"
                      title={`Visible jusqu'au ${formatDateTime(announcement.expiresAt)}`}
                    >
                      <Clock size={12} strokeWidth={2.2} />
                      Expire {formatRelative(announcement.expiresAt)}
                    </p>
                  )}
                </>
              ) : (
                <p className="mt-2 text-[13px] text-mute">Aucune annonce active.</p>
              )}
            </section>

            {/* Prochaines échéances */}
            <section>
              <div className="flex items-center justify-between">
                <h2 className="text-[18px] font-bold tracking-[-0.01em]">Prochaines échéances</h2>
                <Link href="/calendar" className="text-xs font-semibold text-acc hover:underline">
                  Agenda
                </Link>
              </div>
              <div className="mt-2">
                {events.length === 0 ? (
                  <p className="text-[13px] text-mute py-3 border-t border-line">
                    Aucune échéance à venir.
                  </p>
                ) : (
                  events.slice(0, 3).map((ev) => (
                    <Link
                      key={ev.id}
                      href="/calendar"
                      className="brut-trow hover:bg-tint/40 -mx-2 px-2 rounded-lg transition-colors"
                    >
                      <span className="text-mute flex-none">
                        <Calendar size={18} strokeWidth={1.9} />
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{ev.title}</p>
                        <p className="text-[13px] text-mute">
                          {formatDateTime(ev.startAt)}
                          {ev.pole ? ` · ${ev.pole.name}` : ""}
                        </p>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </section>

            {/* Discussions */}
            <section>
              <div className="flex items-center justify-between">
                <h2 className="text-[18px] font-bold tracking-[-0.01em]">Discussions</h2>
                <Link href="/messages" className="text-xs font-semibold text-acc hover:underline">
                  Tout voir
                </Link>
              </div>
              <div className="mt-2">
                {discussions.length === 0 ? (
                  <p className="text-[13px] text-mute py-3 border-t border-line">
                    Aucune discussion récente.
                  </p>
                ) : (
                  discussions.map((d) => (
                    <Link
                      key={d.id}
                      href={`/messages?channel=${d.channelId}`}
                      className="brut-trow hover:bg-tint/40 -mx-2 px-2 rounded-lg transition-colors"
                    >
                      <Avatar
                        name={d.author.fullName}
                        color={d.author.avatarColor}
                        url={d.author.avatarUrl}
                        size={28}
                      />
                      <div className="min-w-0">
                        <p className="font-semibold truncate">#{d.channel.name}</p>
                        <p className="text-[13px] text-mute truncate">{d.content}</p>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </section>
          </aside>
        </div>
      )}

      <TaskModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        onCreated={loadDashboard}
      />

      <Modal
        open={announceOpen}
        onClose={() => {
          setAnnounceOpen(false);
          setEditingAnnounceId(null);
        }}
        title={editingAnnounceId ? "Modifier l’annonce" : "Publier une annonce"}
        subtitle={
          editingAnnounceId
            ? "Mettez à jour le titre ou le message de l’annonce épinglée."
            : "Elle sera épinglée en jaune sur le tableau de bord de toute la team."
        }
      >
        <form onSubmit={saveAnnouncement} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Titre *</label>
            <input
              required
              className="brut-field"
              value={announceTitle}
              onChange={(e) => setAnnounceTitle(e.target.value)}
              placeholder="Ex. Revue de sprint vendredi à 17 h"
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Message *</label>
            <textarea
              required
              rows={3}
              className="brut-field !py-2.5"
              value={announceContent}
              onChange={(e) => setAnnounceContent(e.target.value)}
              placeholder="Informations importantes pour les membres..."
            />
          </div>
          <div>
            <label htmlFor="announce-duration" className="block text-sm font-bold mb-1">
              Durée de vie
            </label>
            <select
              id="announce-duration"
              className="brut-field"
              value={announceDuration}
              onChange={(e) => setAnnounceDuration(e.target.value as AnnounceDuration)}
            >
              {editingAnnounceId && (
                <option value="keep">
                  {announcement?.expiresAt
                    ? `Conserver (${formatDateTime(announcement.expiresAt)})`
                    : "Conserver (illimitée)"}
                </option>
              )}
              {ANNOUNCE_DURATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-mute mt-1">
              Une fois expirée, l’annonce disparaît automatiquement du tableau de bord.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setAnnounceOpen(false);
                setEditingAnnounceId(null);
              }}
              className="brut-btn brut-btn-sec"
            >
              Annuler
            </button>
            <button type="submit" disabled={savingAnnounce} className="brut-btn">
              {savingAnnounce
                ? "Enregistrement..."
                : editingAnnounceId
                ? "Enregistrer"
                : "Publier l’annonce"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={deleteAnnounceOpen}
        onClose={() => !deletingAnnounce && setDeleteAnnounceOpen(false)}
        title="Supprimer l’annonce ?"
        subtitle="Cette action est définitive : l’annonce ne sera plus visible sur le tableau de bord."
      >
        <div className="space-y-4">
          {announcement && (
            <div className="p-3 rounded-xl border-2 border-ink bg-bg text-sm">
              <p className="font-bold">{announcement.title}</p>
              <p className="text-mute mt-1 line-clamp-2">{announcement.content}</p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deletingAnnounce}
              onClick={() => setDeleteAnnounceOpen(false)}
              className="brut-btn brut-btn-sec"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={deletingAnnounce}
              onClick={confirmDeleteAnnouncement}
              className="brut-btn !bg-hi !text-white"
            >
              <Trash2 size={16} />
              {deletingAnnounce ? "Suppression..." : "Supprimer"}
            </button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}
