"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Calendar as CalIcon, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { CategoryTag, ListSkeleton, Modal } from "@/components/Brand";
import { getCached, setCached } from "@/lib/clientCache";
import { formatDateTime, formatFullDate } from "@/lib/utils";

interface CalEvent {
  id: string;
  title: string;
  description: string;
  type: string;
  startAt: string;
  pole: { name: string; slug: string } | null;
  project: { id: string; name: string } | null;
  createdBy: { id: string; fullName: string };
}

interface Deadline {
  id: string;
  title?: string;
  name?: string;
  dueDate: string;
  category?: string;
  project?: { name: string; category: string } | null;
}

interface CalendarPayload {
  events: CalEvent[];
  taskDeadlines: Deadline[];
  projectDeadlines: Deadline[];
}

export default function CalendarPage() {
  const { user, toast } = useAuth();
  const cachedCal = getCached<CalendarPayload>("calendar");
  const cachedPoles = getCached<{ id: string; name: string }[]>("teams");
  const [events, setEvents] = useState<CalEvent[]>(cachedCal?.events || []);
  const [taskDeadlines, setTaskDeadlines] = useState<Deadline[]>(cachedCal?.taskDeadlines || []);
  const [projectDeadlines, setProjectDeadlines] = useState<Deadline[]>(cachedCal?.projectDeadlines || []);
  const [poles, setPoles] = useState<{ id: string; name: string }[]>(cachedPoles || []);
  const [loading, setLoading] = useState(!cachedCal);
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({
    title: "",
    description: "",
    type: "REUNION",
    startAt: "",
    poleId: "",
  });

  const load = useCallback(async () => {
    const cRes = await fetch("/api/calendar", { cache: "no-store" });
    if (cRes.ok) {
      const data: CalendarPayload = await cRes.json();
      setCached("calendar", data);
      setEvents(data.events || []);
      setTaskDeadlines(data.taskDeadlines || []);
      setProjectDeadlines(data.projectDeadlines || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    fetch("/api/teams")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.poles) {
          setCached("teams", d.poles);
          setPoles(d.poles);
        }
      });
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/calendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, poleId: form.poleId || null }),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.emailStats?.sent > 0) {
        toast(`Événement ajouté et notifié par email à ${data.emailStats.sent} membre(s) !`);
      } else {
        toast("Événement ajouté au calendrier !");
      }
      setCreateOpen(false);
      setForm({ title: "", description: "", type: "REUNION", startAt: "", poleId: "" });
      load();
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/calendar?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      toast("Événement supprimé.");
      load();
    }
  }

  const EVENT_LABELS: Record<string, string> = {
    REUNION: "Réunion",
    DEADLINE: "Échéance",
    PUBLICATION: "Publication",
    SPRINT_REVIEW: "Revue de sprint",
    HACKATHON: "Hackathon",
    AUTRE: "Autre",
  };

  return (
    <AppShell>
      <div className="p-5 sm:p-8 w-full space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">
              Calendrier<span className="text-av">.</span>
            </h1>
            <p className="text-mute mt-0.5">
              Réunions, revues de sprint, publications vidéo et échéances des projets.
            </p>
          </div>
          <button type="button" onClick={() => setCreateOpen(true)} className="brut-btn">
            <Plus size={18} /> Nouvel événement
          </button>
        </div>

        {loading ? (
          <ListSkeleton />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <h2 className="text-lg font-bold">Événements d’équipe ({events.length})</h2>
              {events.map((ev) => (
                <div key={ev.id} className="brut-card p-5 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-xl border-2 border-ink bg-yel flex items-center justify-center flex-none">
                      <CalIcon size={20} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="brut-tag text-[11px] bg-bg">
                          {EVENT_LABELS[ev.type] || ev.type}
                        </span>
                        {ev.pole && <CategoryTag category={ev.pole.slug} />}
                      </div>
                      <h3 className="font-bold text-lg">{ev.title}</h3>
                      <p className="text-xs font-semibold text-acc mt-0.5">{formatDateTime(ev.startAt)}</p>
                      {ev.description && <p className="text-sm text-mute mt-1.5">{ev.description}</p>}
                    </div>
                  </div>
                  {(ev.createdBy.id === user?.id || user?.role === "ADMIN" || user?.role === "COORDINATEUR") && (
                    <button
                      type="button"
                      onClick={() => handleDelete(ev.id)}
                      className="p-2 rounded-lg hover:bg-[#FFD6E5] text-mute hover:text-hi"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="space-y-5">
              <div className="brut-card p-5 space-y-2">
                <h2 className="text-lg font-bold">Échéances projets</h2>
                {projectDeadlines.map((p) => (
                  <div key={p.id} className="brut-trow">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm truncate">{p.name}</p>
                      <p className="text-xs text-mute">{formatFullDate(p.dueDate)}</p>
                    </div>
                    {p.category && <CategoryTag category={p.category} />}
                  </div>
                ))}
              </div>

              <div className="brut-card p-5 space-y-2">
                <h2 className="text-lg font-bold">Échéances tâches</h2>
                {taskDeadlines.slice(0, 8).map((t) => (
                  <div key={t.id} className="brut-trow">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm truncate">{t.title}</p>
                      <p className="text-xs text-mute">
                        {formatFullDate(t.dueDate)}
                        {t.project ? ` · ${t.project.name}` : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Nouvel événement">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Titre *</label>
            <input required className="brut-field" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Type</label>
              <select className="brut-field" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {Object.entries(EVENT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Pôle</label>
              <select className="brut-field" value={form.poleId} onChange={(e) => setForm({ ...form, poleId: e.target.value })}>
                <option value="">Toute la team</option>
                {poles.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Date & heure *</label>
            <input required type="datetime-local" className="brut-field" value={form.startAt} onChange={(e) => setForm({ ...form, startAt: e.target.value })} />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Description</label>
            <textarea rows={2} className="brut-field !py-2" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="brut-btn brut-btn-sec">Annuler</button>
            <button type="submit" className="brut-btn">Ajouter</button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
