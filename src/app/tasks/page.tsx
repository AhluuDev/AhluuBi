"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, LayoutGrid, List, Check, Flag, Search, Trash2, MessageSquare } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CategoryTag, KanbanSkeleton, Modal } from "@/components/Brand";
import { TaskModal } from "@/components/TaskModal";
import { getCached, setCached, useDebouncedValue } from "@/lib/clientCache";
import { formatRelative, formatShortDate, getProjectLeadLabel, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from "@/lib/utils";

interface TaskAssigneeInfo {
  id: string;
  fullName: string;
  pseudo: string;
  avatarColor: string;
  avatarUrl: string | null;
}

interface TaskItem {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  dueDate: string | null;
  project: { id: string; name: string; category: string } | null;
  assignee: TaskAssigneeInfo | null;
  assignees?: TaskAssigneeInfo[];
}

function getTaskAssignees(task: TaskItem): TaskAssigneeInfo[] {
  if (task.assignees && task.assignees.length > 0) return task.assignees;
  return task.assignee ? [task.assignee] : [];
}

function AssigneeAvatarStack({
  assignees,
  size = 22,
}: {
  assignees: TaskAssigneeInfo[];
  size?: number;
}) {
  if (assignees.length === 0) return null;
  const visible = assignees.slice(0, 4);
  const extra = assignees.length - visible.length;
  return (
    <div
      className="flex items-center -space-x-1.5"
      title={assignees.map((a) => a.fullName).join(", ")}
    >
      {visible.map((a) => (
        <span key={a.id} className="inline-flex rounded-full ring-2 ring-white">
          <Avatar name={a.fullName} color={a.avatarColor} url={a.avatarUrl} size={size} />
        </span>
      ))}
      {extra > 0 && (
        <span className="inline-flex items-center justify-center rounded-full bg-yel border border-ink text-[10px] font-bold px-1.5 h-[22px] ring-2 ring-white">
          +{extra}
        </span>
      )}
    </div>
  );
}

interface CommentItem {
  id: string;
  content: string;
  createdAt: string;
  author: { fullName: string; pseudo: string; avatarColor: string };
}

const COLUMNS = [
  { key: "A_FAIRE", label: "À faire", color: "#FFFFFF" },
  { key: "EN_COURS", label: "En cours", color: "#DDE5FF" },
  { key: "EN_REVISION", label: "En révision", color: "#FFC93C" },
  { key: "TERMINEE", label: "Terminée", color: "#FFDFC7" },
];

export default function TasksPage() {
  const { user, toast } = useAuth();
  const initialCache = getCached<TaskItem[]>("tasks:");
  const [tasks, setTasks] = useState<TaskItem[]>(initialCache || []);
  const [loading, setLoading] = useState(!initialCache);
  const [view, setView] = useState<"kanban" | "list">("kanban");
  const [onlyMine, setOnlyMine] = useState(false);
  const [priority, setPriority] = useState("");
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 220);
  const [createOpen, setCreateOpen] = useState(false);
  const [defaultStatus, setDefaultStatus] = useState("A_FAIRE");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [newComment, setNewComment] = useState("");
  const [assigneeOptions, setAssigneeOptions] = useState<{ id: string; fullName: string }[]>([]);
  const [canAssignSelected, setCanAssignSelected] = useState(false);

  const reqSeqRef = useRef(0);

  const loadTasks = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    const params = new URLSearchParams();
    if (onlyMine) params.set("assignee", "me");
    if (priority) params.set("priority", priority);
    if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
    const qs = params.toString();
    const cacheKey = `tasks:${qs}`;
    const hit = getCached<TaskItem[]>(cacheKey);
    if (hit) {
      setTasks(hit);
      setLoading(false);
    }
    const res = await fetch(`/api/tasks?${qs}`, { cache: "no-store" });
    if (seq !== reqSeqRef.current) return;
    if (res.ok) {
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;
      const list = data.tasks || [];
      setCached(cacheKey, list);
      setTasks(list);
    }
    setLoading(false);
  }, [onlyMine, priority, debouncedQ]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  async function openTaskDetail(task: TaskItem) {
    setSelectedTask(task);
    setAssigneeOptions([]);
    setCanAssignSelected(false);
    const [taskRes, projRes] = await Promise.all([
      fetch(`/api/tasks/${task.id}`),
      task.project?.id ? fetch(`/api/projects/${task.project.id}`) : Promise.resolve(null),
    ]);
    let canAssign = false;
    if (taskRes.ok) {
      const data = await taskRes.json();
      setComments(data.comments || []);
      canAssign = Boolean(data.canAssign);
      setCanAssignSelected(canAssign);
    }
    if (projRes && projRes.ok) {
      const d = await projRes.json();
      if (d.project) {
        const seen = new Set<string>();
        const opts: { id: string; fullName: string }[] = [];
        if (d.project.lead && !seen.has(d.project.lead.id)) {
          seen.add(d.project.lead.id);
          opts.push({ id: d.project.lead.id, fullName: d.project.lead.fullName });
        }
        for (const m of d.project.members || []) {
          if (m?.user && !seen.has(m.user.id)) {
            seen.add(m.user.id);
            opts.push({ id: m.user.id, fullName: m.user.fullName });
          }
        }
        setAssigneeOptions(opts);
      }
    } else if (user) {
      setAssigneeOptions([{ id: user.id, fullName: user.fullName }]);
    }
  }

  async function updateTaskFields(
    taskId: string,
    payload: {
      assigneeId?: string | null;
      assigneeIds?: string[];
      priority?: string;
      dueDate?: string | null;
    },
    successMsg?: string
  ) {
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || "Mise à jour impossible.", "error");
      return;
    }
    if (d.task) {
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, ...d.task } : t)));
      setSelectedTask((s) => (s && s.id === taskId ? { ...s, ...d.task } : s));
    }
    if (successMsg) toast(successMsg);
  }

  async function moveTask(taskId: string, nextStatus: string) {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: nextStatus } : t)));
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      toast(d.error || "Déplacement impossible.", "error");
      loadTasks();
      return;
    }
    if (selectedTask?.id === taskId) {
      setSelectedTask((s) => (s ? { ...s, status: nextStatus } : null));
    }
  }

  async function deleteTask(taskId: string) {
    const res = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
    if (res.ok) {
      toast("Tâche supprimée.");
      setSelectedTask(null);
      loadTasks();
    } else {
      toast("Suppression non autorisée.", "error");
    }
  }

  async function postComment(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTask || !newComment.trim()) return;
    const res = await fetch("/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetType: "TASK",
        targetId: selectedTask.id,
        content: newComment,
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setComments((prev) => [...prev, d.comment]);
      setNewComment("");
    }
  }

  return (
    <AppShell>
      <div className="p-5 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">
              Tâches<span className="text-av">.</span>
            </h1>
            <p className="text-mute mt-0.5">
              Organisez et déplacez vos cartes Kanban : À faire, En cours, En révision, Terminée.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="inline-flex border-2 border-ink rounded-xl overflow-hidden bg-white shadow-brut-sm">
              <button
                type="button"
                onClick={() => setView("kanban")}
                className={`px-3 py-2 flex items-center gap-1.5 text-sm font-bold ${
                  view === "kanban" ? "bg-yel" : "hover:bg-tint"
                }`}
              >
                <LayoutGrid size={16} /> Kanban
              </button>
              <button
                type="button"
                onClick={() => setView("list")}
                className={`px-3 py-2 flex items-center gap-1.5 text-sm font-bold border-l-2 border-ink ${
                  view === "list" ? "bg-yel" : "hover:bg-tint"
                }`}
              >
                <List size={16} /> Liste
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setDefaultStatus("A_FAIRE");
                setCreateOpen(true);
              }}
              className="brut-btn"
            >
              <Plus size={18} /> Nouvelle tâche
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative min-w-[220px]">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filtrer les tâches..."
              className="brut-field !pl-10"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyMine((v) => !v)}
            className={`px-4 py-2 rounded-full border-2 border-ink text-sm font-bold ${
              onlyMine ? "bg-yel shadow-brut-sm" : "bg-white hover:bg-tint"
            }`}
          >
            Mes tâches uniquement
          </button>
          <select
            className="brut-field !w-auto min-w-[160px]"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
          >
            <option value="">Toutes priorités</option>
            <option value="HAUTE">Haute</option>
            <option value="MOYENNE">Moyenne</option>
            <option value="BASSE">Basse</option>
          </select>
        </div>

        {loading ? (
          <KanbanSkeleton />
        ) : view === "kanban" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
            {COLUMNS.map((col) => {
              const colTasks = tasks.filter((t) => t.status === col.key);
              const isDropTarget = dragOverCol === col.key && draggingId !== null;
              return (
                <div
                  key={col.key}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverCol !== col.key) setDragOverCol(col.key);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDragOverCol((curr) => (curr === col.key ? null : curr));
                    }
                  }}
                  onDrop={() => {
                    setDragOverCol(null);
                    if (draggingId) {
                      moveTask(draggingId, col.key);
                      setDraggingId(null);
                    }
                  }}
                  className={`border-2 border-ink rounded-2xl p-3.5 min-h-[340px] flex flex-col gap-3 transition-[background-color,box-shadow,transform] duration-150 ${
                    isDropTarget ? "bg-tint/60 shadow-brut -translate-y-0.5" : "bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full border-2 border-ink"
                        style={{ background: col.color }}
                      />
                      <h2 className="font-bold text-[15px]">{col.label}</h2>
                      <span className="text-xs font-bold bg-bg border border-ink rounded-full px-2 py-0.5">
                        {colTasks.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDefaultStatus(col.key);
                        setCreateOpen(true);
                      }}
                      className="p-1 rounded-lg hover:bg-tint"
                      aria-label={`Ajouter dans ${col.label}`}
                    >
                      <Plus size={16} />
                    </button>
                  </div>

                  <div className="space-y-2.5 flex-1">
                    {colTasks.map((task) => (
                      <div
                        key={task.id}
                        draggable
                        onDragStart={() => setDraggingId(task.id)}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDragOverCol(null);
                        }}
                        onClick={() => openTaskDetail(task)}
                        className={`border-2 border-ink rounded-xl bg-bg p-3 cursor-pointer hover:shadow-brut-sm hover:-translate-y-0.5 transition-[transform,box-shadow,opacity] duration-150 space-y-2.5 ${
                          draggingId === task.id ? "opacity-55 scale-[0.98]" : ""
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-[14px] leading-snug">{task.title}</p>
                        </div>
                        {task.project && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <CategoryTag category={task.project.category} />
                            <span className="text-[11px] text-mute font-medium truncate max-w-[140px]">
                              {task.project.name}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between pt-1 text-xs">
                          <div className="flex items-center gap-2">
                            <AssigneeAvatarStack assignees={getTaskAssignees(task)} size={22} />
                            {task.priority === "HAUTE" ? (
                              <span className="text-hi font-bold inline-flex items-center gap-0.5">
                                <Flag size={12} /> Haute
                              </span>
                            ) : (
                              <span className="text-mute">{TASK_PRIORITY_LABELS[task.priority]}</span>
                            )}
                          </div>
                          <span className="text-mute">
                            {task.status === "TERMINEE" ? "faite" : formatShortDate(task.dueDate)}
                          </span>
                        </div>
                      </div>
                    ))}
                    {colTasks.length === 0 && (
                      <p className="text-xs text-mute text-center py-8 border border-dashed border-line rounded-xl">
                        Glissez une tâche ici
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="brut-card-flat bg-white p-4 sm:p-5 overflow-x-auto">
            {tasks.length === 0 ? (
              <p className="text-sm text-mute text-center py-8">Aucune tâche trouvée.</p>
            ) : (
              tasks.map((t) => {
                const done = t.status === "TERMINEE";
                return (
                  <div
                    key={t.id}
                    className="brut-trow cursor-pointer hover:bg-tint/40 px-2 rounded-lg"
                    onClick={() => openTaskDetail(t)}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        moveTask(t.id, done ? "A_FAIRE" : "TERMINEE");
                      }}
                      className={`brut-cb ${done ? "brut-cb-done" : ""}`}
                    >
                      {done && <Check size={14} strokeWidth={3} />}
                    </button>
                    <div className="flex-1 min-w-[180px]">
                      <p className={`font-semibold ${done ? "line-through text-mute" : ""}`}>{t.title}</p>
                      <p className="text-xs text-mute">{t.project?.name || "—"}</p>
                    </div>
                    <span className="brut-tag">{TASK_STATUS_LABELS[t.status]}</span>
                    <div className="w-[120px] hidden sm:block">
                      {t.project && <CategoryTag category={t.project.category} />}
                    </div>
                    <div className="w-[80px] text-xs font-semibold">
                      {t.priority === "HAUTE" ? (
                        <span className="text-hi inline-flex items-center gap-1">
                          <Flag size={13} /> Haute
                        </span>
                      ) : (
                        <span className="text-mute">{TASK_PRIORITY_LABELS[t.priority]}</span>
                      )}
                    </div>
                    <AssigneeAvatarStack assignees={getTaskAssignees(t)} size={26} />
                    <span className="w-[86px] text-xs text-mute text-right">
                      {done ? "faite" : formatShortDate(t.dueDate)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      <TaskModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={loadTasks}
        defaultStatus={defaultStatus}
      />

      {/* Task detail & comments modal */}
      <Modal
        open={!!selectedTask}
        onClose={() => setSelectedTask(null)}
        title={selectedTask?.title || ""}
        subtitle={
          selectedTask?.project ? `Projet : ${selectedTask.project.name}` : "Tâche personnelle"
        }
      >
        {selectedTask && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                {COLUMNS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => moveTask(selectedTask.id, c.key)}
                    className={`px-3 py-1.5 rounded-full border-2 border-ink text-xs font-bold ${
                      selectedTask.status === c.key ? "bg-yel shadow-brut-sm" : "bg-white hover:bg-tint"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => deleteTask(selectedTask.id)}
                className="p-2 rounded-lg border-2 border-ink bg-white hover:bg-[#FFD6E5] text-hi"
                title="Supprimer la tâche"
              >
                <Trash2 size={15} />
              </button>
            </div>

            {selectedTask.description && (
              <p className="text-sm bg-white border-2 border-ink rounded-xl p-3.5 whitespace-pre-wrap">
                {selectedTask.description}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-white border border-line rounded-xl p-2.5 sm:col-span-3">
                <label className="block text-mute font-semibold mb-1.5">
                  Responsable(s)
                </label>
                {(() => {
                  const currentAssignees = getTaskAssignees(selectedTask);
                  const currentIds = currentAssignees.map((a) => a.id);
                  if (canAssignSelected) {
                    const mergedOptions = [...assigneeOptions];
                    for (const a of currentAssignees) {
                      if (!mergedOptions.some((o) => o.id === a.id)) {
                        mergedOptions.push({ id: a.id, fullName: a.fullName });
                      }
                    }
                    return (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap gap-1.5">
                          {mergedOptions.map((m) => {
                            const selected = currentIds.includes(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  const nextIds = selected
                                    ? currentIds.filter((id) => id !== m.id)
                                    : [...currentIds, m.id];
                                  updateTaskFields(
                                    selectedTask.id,
                                    { assigneeIds: nextIds },
                                    "Responsables mis à jour !"
                                  );
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border-2 text-xs font-bold transition-all ${
                                  selected
                                    ? "bg-yel border-ink text-ink shadow-brut-sm"
                                    : "bg-bg border-line text-ink hover:border-ink"
                                }`}
                              >
                                {selected && <Check size={11} strokeWidth={3} />}
                                {m.fullName}
                              </button>
                            );
                          })}
                        </div>
                        {currentIds.length === 0 && (
                          <p className="text-[11px] text-mute">
                            Aucun responsable assigné — cliquez sur un ou plusieurs membres ci-dessus.
                          </p>
                        )}
                      </div>
                    );
                  }
                  const hasOtherAssignees = currentAssignees.some((a) => a.id !== user?.id);
                  const isAssignedToMe = Boolean(user && currentIds.includes(user.id));
                  if (hasOtherAssignees) {
                    return (
                      <div>
                        <p className="font-bold py-1">
                          {currentAssignees.map((a) => a.fullName).join(", ")}
                        </p>
                        <p className="text-[10px] text-mute leading-snug">
                          Seul le {getProjectLeadLabel(selectedTask.project?.category)} du projet peut modifier les responsables.
                        </p>
                      </div>
                    );
                  }
                  return (
                    <div>
                      {user && (
                        <button
                          type="button"
                          onClick={() =>
                            updateTaskFields(
                              selectedTask.id,
                              { assigneeIds: isAssignedToMe ? [] : [user.id] },
                              "Responsable mis à jour !"
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border-2 text-xs font-bold ${
                            isAssignedToMe
                              ? "bg-yel border-ink text-ink shadow-brut-sm"
                              : "bg-bg border-line text-ink hover:border-ink"
                          }`}
                        >
                          {isAssignedToMe && <Check size={11} strokeWidth={3} />}
                          {user.fullName} (moi)
                        </button>
                      )}
                      <p className="text-[10px] text-mute mt-1 leading-snug">
                        Seul le {getProjectLeadLabel(selectedTask.project?.category)} peut assigner à d’autres membres.
                      </p>
                    </div>
                  );
                })()}
              </div>
              <div className="bg-white border border-line rounded-xl p-2.5 sm:col-span-2">
                <label htmlFor="task-detail-priority" className="block text-mute font-semibold mb-1">
                  Priorité
                </label>
                <select
                  id="task-detail-priority"
                  value={selectedTask.priority}
                  onChange={(e) =>
                    updateTaskFields(
                      selectedTask.id,
                      { priority: e.target.value },
                      "Priorité mise à jour !"
                    )
                  }
                  className="w-full font-bold bg-bg border-2 border-ink rounded-lg px-2 py-1 text-xs"
                >
                  <option value="HAUTE">Haute</option>
                  <option value="MOYENNE">Moyenne</option>
                  <option value="BASSE">Basse</option>
                </select>
              </div>
              <div className="bg-white border border-line rounded-xl p-2.5">
                <label htmlFor="task-detail-due" className="block text-mute font-semibold mb-1">
                  Échéance
                </label>
                <input
                  id="task-detail-due"
                  type="date"
                  value={selectedTask.dueDate ? selectedTask.dueDate.slice(0, 10) : ""}
                  onChange={(e) =>
                    updateTaskFields(
                      selectedTask.id,
                      { dueDate: e.target.value || null },
                      "Échéance mise à jour !"
                    )
                  }
                  className="w-full font-bold bg-bg border-2 border-ink rounded-lg px-2 py-1 text-xs"
                />
              </div>
            </div>

            {selectedTask.project && (
              <Link
                href={`/projects/${selectedTask.project.id}`}
                className="inline-flex text-xs font-bold text-acc hover:underline"
              >
                Ouvrir l’espace du projet →
              </Link>
            )}

            <div className="pt-3 border-t border-line space-y-3">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <MessageSquare size={15} /> Commentaires ({comments.length})
              </h3>
              <div className="space-y-2 max-h-[200px] overflow-y-auto">
                {comments.map((c) => (
                  <div key={c.id} className="flex items-start gap-2.5 bg-white border border-line rounded-xl p-2.5">
                    <Avatar name={c.author.fullName} color={c.author.avatarColor} size={24} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold">
                        {c.author.fullName}{" "}
                        <span className="font-normal text-mute">{formatRelative(c.createdAt)}</span>
                      </p>
                      <p className="text-sm mt-0.5">{c.content}</p>
                    </div>
                  </div>
                ))}
                {comments.length === 0 && (
                  <p className="text-xs text-mute">Aucun commentaire pour le moment.</p>
                )}
              </div>
              <form onSubmit={postComment} className="flex gap-2">
                <input
                  className="brut-field !min-h-[40px]"
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Écrire un commentaire (@pseudo pour mentionner)..."
                />
                <button type="submit" className="brut-btn brut-btn-sm">
                  Envoyer
                </button>
              </form>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
