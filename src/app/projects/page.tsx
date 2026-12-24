"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Search, Github, Video, Users, Calendar, UserSearch, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CardGridSkeleton, CategoryTag, EmptyState, Modal } from "@/components/Brand";
import { NeededProfilesInput } from "@/components/NeededProfilesInput";
import { getCached, invalidateCached, setCached, useDebouncedValue } from "@/lib/clientCache";
import { formatDayMonth, PROJECT_STATUS_LABELS } from "@/lib/utils";

interface RecruitingProject {
  id: string;
  name: string;
  category: string;
  status: string;
  neededProfiles: string[];
  lead: { fullName: string; pseudo: string; avatarColor: string; avatarUrl: string | null };
}

interface ProjectItem {
  id: string;
  name: string;
  description: string;
  category: string;
  status: string;
  githubUrl: string | null;
  neededProfiles?: string[];
  remainingProfiles?: string[];
  dueDate: string | null;
  progress: number;
  taskCounts: { total: number; done: number };
  lead: { id: string; fullName: string; avatarColor: string; avatarUrl: string | null };
  client: { id: string; name: string; company: string } | null;
  members: { user: { id: string; fullName: string; avatarColor: string; avatarUrl: string | null } }[];
  videoProduction: { stage: string } | null;
}

export default function ProjectsPage() {
  const { user, toast } = useAuth();
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 220);
  const initialCache = getCached<ProjectItem[]>("projects:");
  const [projects, setProjects] = useState<ProjectItem[]>(initialCache || []);
  const [recruitingProjects, setRecruitingProjects] = useState<RecruitingProject[]>([]);
  const [loading, setLoading] = useState(!initialCache);
  const [createOpen, setCreateOpen] = useState(false);
  const [members, setMembers] = useState<{ id: string; fullName: string }[]>([]);

  const [form, setForm] = useState({
    name: "",
    description: "",
    objectives: "",
    category: "DEVELOPPEMENT",
    githubUrl: "",
    driveFolderUrl: "",
    dueDate: "",
    leadId: "",
    neededProfiles: [] as string[],
  });

  const reqSeqRef = useRef(0);

  const loadProjects = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (status) params.set("status", status);
    if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
    const qs = params.toString();
    const cacheKey = `projects:${qs}`;
    const hit = getCached<ProjectItem[]>(cacheKey);
    if (hit) {
      setProjects(hit);
      setLoading(false);
    }
    const res = await fetch(`/api/projects?${qs}`, { cache: "no-store" });
    if (seq !== reqSeqRef.current) return;
    if (res.ok) {
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;
      const list = data.projects || [];
      setCached(cacheKey, list);
      setProjects(list);
      setRecruitingProjects(data.recruitingProjects || []);
    }
    setLoading(false);
  }, [category, status, debouncedQ]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (createOpen) {
      fetch("/api/members")
        .then((r) => (r.ok ? r.json() : { members: [] }))
        .then((d) => setMembers(d.members || []));
      setForm((f) => ({ ...f, leadId: f.leadId || user?.id || "" }));
    }
  }, [createOpen, user?.id]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        githubUrl: form.githubUrl || null,
        dueDate: form.dueDate || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Erreur lors de la création.", "error");
      return;
    }
    toast("Projet créé avec son canal privé !");
    invalidateCached("projects:");
    setCreateOpen(false);
    setForm({
      name: "",
      description: "",
      objectives: "",
      category: "DEVELOPPEMENT",
      githubUrl: "",
      driveFolderUrl: "",
      dueDate: "",
      leadId: user?.id || "",
      neededProfiles: [],
    });
    loadProjects();
  }

  return (
    <AppShell>
      <div className="p-5 sm:p-8 w-full space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">
              Projets<span className="text-av">.</span>
            </h1>
            <p className="text-mute mt-0.5">
              Centralisez les projets Développement, Audiovisuel, Clients et Internes.
            </p>
          </div>
          <button type="button" onClick={() => setCreateOpen(true)} className="brut-btn">
            <Plus size={18} strokeWidth={2.2} />
            Nouveau projet
          </button>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px] max-w-[340px]">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher un projet..."
              className="brut-field !pl-10"
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {[
              { value: "", label: "Tous" },
              { value: "DEVELOPPEMENT", label: "Développement" },
              { value: "AUDIOVISUEL", label: "Audiovisuel" },
              { value: "COLLABORATION", label: "Collaboration" },
              { value: "CLIENT", label: "Client" },
              { value: "INTERNE", label: "Interne" },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setCategory(opt.value)}
                className={`px-3.5 py-2 rounded-full border-2 border-ink text-[13px] font-bold transition-colors ${
                  category === opt.value
                    ? "bg-yel shadow-brut-sm"
                    : "bg-white hover:bg-tint"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <select
            className="brut-field !w-auto min-w-[160px]"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Tous les statuts</option>
            {Object.entries(PROJECT_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        {!loading && recruitingProjects.length > 0 && (
          <section className="brut-announce space-y-3">
            <div className="flex items-center gap-2">
              <UserSearch size={18} strokeWidth={2.2} />
              <h2 className="text-[16px] font-bold">
                Projets qui recherchent des profils ({recruitingProjects.length})
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {recruitingProjects.map((rp) => (
                <div
                  key={rp.id}
                  className="bg-white border-2 border-ink rounded-xl p-3.5 space-y-2 shadow-brut-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <CategoryTag category={rp.category} />
                    <span className="text-[11px] font-semibold text-mute">
                      @{rp.lead.pseudo}
                    </span>
                  </div>
                  <p className="font-bold text-sm">{rp.name}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {rp.neededProfiles.map((prof) => (
                      <span
                        key={prof}
                        className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-tint border border-ink"
                      >
                        {prof}
                      </span>
                    ))}
                  </div>
                  <p className="text-[11px] text-mute">
                    Contacte <b>{rp.lead.fullName}</b> dans la messagerie pour rejoindre ce projet.
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {loading ? (
          <CardGridSkeleton />
        ) : projects.length === 0 ? (
          <EmptyState
            title="Aucun projet trouvé"
            description="Créez un premier projet ou ajustez vos filtres."
            action={
              <button type="button" onClick={() => setCreateOpen(true)} className="brut-btn">
                <Plus size={16} /> Créer un projet
              </button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {projects.map((p) => {
              const isAV = p.category === "AUDIOVISUEL";
              return (
                <Link
                  key={p.id}
                  href={`/projects/${p.id}`}
                  className="brut-card brut-card-interactive p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <CategoryTag category={p.category} />
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-ink bg-bg">
                        {PROJECT_STATUS_LABELS[p.status] || p.status}
                      </span>
                    </div>
                    <h2 className="text-lg font-bold leading-snug">{p.name}</h2>
                    {p.client && (
                      <p className="text-xs font-semibold text-acc mt-0.5">
                        Client : {p.client.company || p.client.name}
                      </p>
                    )}
                    <p className="text-sm text-mute mt-2 line-clamp-2">
                      {p.description || "Aucune description renseignée."}
                    </p>
                    {(() => {
                      const allProfiles = p.neededProfiles || [];
                      const openProfiles = p.remainingProfiles ?? allProfiles;
                      if (openProfiles.length > 0) {
                        return (
                          <div className="flex flex-wrap gap-1.5 mt-3">
                            {openProfiles.slice(0, 4).map((prof) => (
                              <span
                                key={prof}
                                className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-yel/75 border border-ink"
                              >
                                <UserSearch size={10} strokeWidth={2.4} />
                                {prof}
                              </span>
                            ))}
                            {openProfiles.length > 4 && (
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-tint border border-ink">
                                +{openProfiles.length - 4}
                              </span>
                            )}
                          </div>
                        );
                      }
                      if (allProfiles.length > 0) {
                        return (
                          <div className="flex flex-wrap gap-1.5 mt-3">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#D9FBE5] border border-ink">
                              <CheckCircle2 size={10} strokeWidth={2.4} />
                              Profils pourvus ({allProfiles.length})
                            </span>
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>

                  <div className="space-y-3 pt-3 border-t border-line">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="brut-bar !w-[100px]">
                          <i
                            style={{
                              width: `${p.progress}%`,
                              background: isAV ? "#FF6A1A" : "#2F5BFF",
                            }}
                          />
                        </div>
                        <span className="text-xs font-bold">{p.progress} %</span>
                      </div>
                      <span className="text-xs text-mute font-medium">
                        {p.taskCounts.done}/{p.taskCounts.total} tâches
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-mute">
                      <div className="flex items-center -space-x-2">
                        {p.members.slice(0, 4).map((m) => (
                          <Avatar
                            key={m.user.id}
                            name={m.user.fullName}
                            color={m.user.avatarColor}
                            url={m.user.avatarUrl}
                            size={24}
                          />
                        ))}
                        {p.members.length > 4 && (
                          <span className="w-6 h-6 rounded-full bg-tint border-2 border-ink text-[10px] font-bold flex items-center justify-center">
                            +{p.members.length - 4}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2.5">
                        {p.githubUrl && <Github size={14} />}
                        {p.videoProduction && <Video size={14} className="text-av" />}
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={13} />
                          {formatDayMonth(p.dueDate)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Users size={13} className="text-mute" />
                      <span className="text-mute">
                        {p.category === "DEVELOPPEMENT" || p.category === "COLLABORATION"
                          ? "Scrum Master"
                          : p.category === "AUDIOVISUEL"
                          ? "Chef de vidéo"
                          : "Responsable"}{" "}
                        :
                      </span>
                      <span>{p.lead.fullName}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nouveau projet"
        subtitle="Un canal privé de discussion sera créé automatiquement pour les participants."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Nom du projet *</label>
            <input
              required
              className="brut-field"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Ex. Application mobile étudiante"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Catégorie *</label>
              <select
                className="brut-field"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                <option value="DEVELOPPEMENT">Développement</option>
                <option value="AUDIOVISUEL">Audiovisuel</option>
                <option value="COLLABORATION">Collaboration (invités externes)</option>
                <option value="CLIENT">Client</option>
                <option value="INTERNE">Interne</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Responsable / Scrum Master</label>
              <select
                className="brut-field"
                value={form.leadId}
                onChange={(e) => setForm({ ...form, leadId: e.target.value })}
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Description</label>
            <textarea
              rows={2}
              className="brut-field !py-2"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Présentation synthétique du projet..."
            />
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Objectifs</label>
            <textarea
              rows={2}
              className="brut-field !py-2"
              value={form.objectives}
              onChange={(e) => setForm({ ...form, objectives: e.target.value })}
              placeholder="Critères de réussite attendus..."
            />
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Profils recherchés</label>
            <NeededProfilesInput
              value={form.neededProfiles}
              onChange={(next) => setForm({ ...form, neededProfiles: next })}
              category={form.category}
            />
            <p className="text-xs text-mute mt-1">
              Visible sur la fiche du projet et auprès des autres membres pour qu’ils puissent se proposer.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Date limite</label>
              <input
                type="date"
                className="brut-field"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              />
            </div>
            {form.category === "AUDIOVISUEL" ? (
              <div>
                <label className="block text-sm font-bold mb-1">Dossier Google Drive (rushs)</label>
                <input
                  type="url"
                  className="brut-field"
                  value={form.driveFolderUrl}
                  onChange={(e) => setForm({ ...form, driveFolderUrl: e.target.value })}
                  placeholder="https://drive.google.com/..."
                />
              </div>
            ) : (
              <div>
                <label className="block text-sm font-bold mb-1">Dépôt GitHub</label>
                <input
                  type="url"
                  className="brut-field"
                  value={form.githubUrl}
                  onChange={(e) => setForm({ ...form, githubUrl: e.target.value })}
                  placeholder="https://github.com/AhluDev/..."
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="brut-btn brut-btn-sec">
              Annuler
            </button>
            <button type="submit" className="brut-btn">
              Créer le projet
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
