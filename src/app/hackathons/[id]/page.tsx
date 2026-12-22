"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Plus,
  Check,
  X,
  Users,
  ExternalLink,
  MessageSquare,
  Rocket,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, ListSkeleton, Modal } from "@/components/Brand";
import { getCached, invalidateCached, setCached } from "@/lib/clientCache";
import { formatFullDate } from "@/lib/utils";

interface HackMember {
  id: string;
  userId: string;
  eventRole: string;
  status: string;
  user: {
    id: string;
    fullName: string;
    pseudo: string;
    avatarColor: string;
    skills: string[];
    pole: { name: string } | null;
    poles?: { id: string; name: string }[];
  };
}

interface HackTeam {
  id: string;
  name: string;
  description: string;
  neededSkills: string[];
  captainId: string;
  githubUrl: string | null;
  driveUrl: string | null;
  checklist: { id: string; label: string; done: boolean }[];
  resultRank: string | null;
  retrospective: string | null;
  captain: { id: string; fullName: string };
  members: HackMember[];
  channel: { id: string } | null;
}

interface HackathonDetail {
  id: string;
  name: string;
  theme: string;
  description: string;
  rules: string;
  officialUrl: string | null;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  minTeamSize: number;
  maxTeamSize: number;
  createdById?: string;
  resources: { label: string; url: string }[];
  teams: HackTeam[];
}

export default function HackathonDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, toast } = useAuth();
  type FreeMember = { id: string; fullName: string; pseudo: string; avatarColor: string; skills: string[]; pole: { name: string } | null; poles?: { id: string; name: string }[] };
  const cachedHackathon = id ? getCached<{ hackathon: HackathonDetail; freeMembers: FreeMember[] }>(`hackathon:${id}`) : null;
  const [hackathon, setHackathon] = useState<HackathonDetail | null>(cachedHackathon?.hackathon || null);
  const [freeMembers, setFreeMembers] = useState<FreeMember[]>(cachedHackathon?.freeMembers || []);
  const [loading, setLoading] = useState(!cachedHackathon);
  const [createTeamOpen, setCreateTeamOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [teamDesc, setTeamDesc] = useState("");
  const [neededSkills, setNeededSkills] = useState("");
  const [eventRole, setEventRole] = useState("Capitaine");
  const [joinRole, setJoinRole] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    const res = await fetch(`/api/hackathons/${id}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setCached(`hackathon:${id}`, { hackathon: data.hackathon, freeMembers: data.freeMembers || [] });
      setHackathon(data.hackathon);
      setFreeMembers(data.freeMembers || []);
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(payload: Record<string, unknown>, okMsg?: string) {
    const res = await fetch(`/api/hackathons/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Erreur.", "error");
      return null;
    }
    if (okMsg) toast(okMsg);
    await load();
    return data;
  }

  async function createTeam(e: React.FormEvent) {
    e.preventDefault();
    const ok = await act(
      {
        action: "createTeam",
        name: teamName,
        description: teamDesc,
        eventRole,
        neededSkills: neededSkills.split(",").map((s) => s.trim()).filter(Boolean),
      },
      "Équipe créée !"
    );
    if (ok) {
      setCreateTeamOpen(false);
      setTeamName("");
      setTeamDesc("");
      setNeededSkills("");
    }
  }

  async function handleDelete() {
    if (!id) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/hackathons/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "Suppression impossible.", "error");
        return;
      }
      invalidateCached("hackathons");
      invalidateCached(`hackathon:${id}`);
      invalidateCached("calendar");
      invalidateCached("channels");
      toast("Hackathon supprimé.");
      router.push("/hackathons");
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  if (loading) return <AppShell><div className="p-5 sm:p-8 w-full"><ListSkeleton /></div></AppShell>;
  if (!hackathon) {
    return (
      <AppShell>
        <div className="p-8 text-center">
          <p className="font-bold">Hackathon introuvable.</p>
          <Link href="/hackathons" className="brut-btn brut-btn-sec mt-4">Retour</Link>
        </div>
      </AppShell>
    );
  }

  const canPromote = user?.role === "ADMIN" || user?.role === "COORDINATEUR";
  const canDelete = user?.role === "ADMIN" || (!!user?.id && hackathon.createdById === user.id);

  return (
    <AppShell>
      <div className="p-5 sm:p-8 w-full space-y-7">
        <div className="space-y-2">
          <Link href="/hackathons" className="inline-flex items-center gap-1.5 text-sm font-semibold text-mute hover:text-ink">
            <ArrowLeft size={15} /> Tous les hackathons
          </Link>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-[28px] font-bold tracking-[-0.02em]">
                {hackathon.name}
                <span className="text-av">.</span>
              </h1>
              <p className="text-acc font-semibold">{hackathon.theme}</p>
              <p className="text-sm text-mute mt-1 max-w-2xl">{hackathon.description}</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" onClick={() => setCreateTeamOpen(true)} className="brut-btn">
                <Plus size={18} /> Créer une équipe
              </button>
              {canDelete && (
                <button
                  type="button"
                  onClick={() => setDeleteOpen(true)}
                  className="brut-btn brut-btn-danger"
                >
                  <Trash2 size={16} /> Supprimer
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Info banner */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="brut-announce">
            <p className="text-xs font-bold uppercase">Dates</p>
            <p className="font-bold mt-1">{formatFullDate(hackathon.startDate)}</p>
            <p className="text-xs mt-0.5">Clôture équipes : {formatFullDate(hackathon.registrationDeadline)}</p>
          </div>
          <div className="brut-card-flat bg-white p-4">
            <p className="text-xs font-bold uppercase text-mute">Règles</p>
            <p className="text-sm mt-1">{hackathon.rules || "Aucune règle spécifique."}</p>
          </div>
          <div className="brut-card-flat bg-white p-4 space-y-2">
            <p className="text-xs font-bold uppercase text-mute">Taille & ressources</p>
            <p className="text-sm font-bold">
              {hackathon.minTeamSize} à {hackathon.maxTeamSize} membres / équipe
            </p>
            {hackathon.officialUrl && (
              <a href={hackathon.officialUrl} target="_blank" rel="noreferrer" className="text-xs font-bold text-acc hover:underline inline-flex items-center gap-1">
                Page officielle <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>

        {/* Teams */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold">Équipes formées ({hackathon.teams.length})</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {hackathon.teams.map((team) => {
              const accepted = team.members.filter((m) => m.status === "ACCEPTE");
              const pending = team.members.filter((m) => m.status === "DEMANDE");
              const isCaptain = team.captainId === user?.id || user?.role === "ADMIN";
              const isMember = accepted.some((m) => m.userId === user?.id);
              const hasRequested = pending.some((m) => m.userId === user?.id);

              return (
                <div key={team.id} className="brut-card p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold">{team.name}</h3>
                      <p className="text-xs text-mute">
                        Capitaine : {team.captain.fullName} · {accepted.length}/{hackathon.maxTeamSize} membres
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {isMember && team.channel && (
                        <Link href={`/messages?channel=${team.channel.id}`} className="brut-btn brut-btn-sec brut-btn-sm">
                          <MessageSquare size={14} /> Chat
                        </Link>
                      )}
                      {canPromote && (
                        <button
                          type="button"
                          onClick={async () => {
                            const data = await act({ action: "promoteToProject", teamId: team.id }, "Équipe promue en projet !");
                            if (data?.project) router.push(`/projects/${data.project.id}`);
                          }}
                          className="brut-btn brut-btn-sm"
                          title="Transformer en projet de la team"
                        >
                          <Rocket size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-mute">{team.description}</p>

                  {team.neededSkills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {team.neededSkills.map((s) => (
                        <span key={s} className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-tint border border-ink">
                          Recherche : {s}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Accepted members */}
                  <div className="space-y-1.5 pt-2 border-t border-line">
                    {accepted.map((m) => (
                      <div key={m.id} className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2">
                          <Avatar name={m.user.fullName} color={m.user.avatarColor} size={24} />
                          <span className="font-semibold">{m.user.fullName}</span>
                          <span className="text-xs text-mute">({m.eventRole || "Équipier"})</span>
                        </div>
                        {isCaptain && m.userId !== team.captainId && (
                          <button
                            type="button"
                            onClick={() => act({ action: "handleMember", memberRecordId: m.id, decision: "REMOVE" }, "Équipier retiré.")}
                            className="text-xs text-hi font-bold hover:underline"
                          >
                            Retirer
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Pending join requests (visible to captain) */}
                  {isCaptain && pending.length > 0 && (
                    <div className="bg-yel/50 border-2 border-ink rounded-xl p-3 space-y-2">
                      <p className="text-xs font-bold uppercase">Demandes en attente ({pending.length})</p>
                      {pending.map((p) => (
                        <div key={p.id} className="flex items-center justify-between gap-2 text-sm">
                          <span>
                            <b>{p.user.fullName}</b> · {p.eventRole}
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => act({ action: "handleMember", memberRecordId: p.id, decision: "ACCEPTE" }, "Demande acceptée !")}
                              className="p-1.5 rounded-lg bg-white border border-ink hover:bg-tint"
                              title="Accepter"
                            >
                              <Check size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => act({ action: "handleMember", memberRecordId: p.id, decision: "REFUSE" }, "Demande refusée.")}
                              className="p-1.5 rounded-lg bg-white border border-ink hover:bg-[#FFD6E5] text-hi"
                              title="Refuser"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Checklist for team members */}
                  {isMember && (
                    <div className="pt-2 border-t border-line space-y-1.5">
                      <p className="text-xs font-bold uppercase text-mute">Checklist de préparation</p>
                      {team.checklist.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            const updated = team.checklist.map((c) =>
                              c.id === item.id ? { ...c, done: !c.done } : c
                            );
                            act({ action: "updateTeam", teamId: team.id, checklist: updated });
                          }}
                          className="flex items-center gap-2 text-sm w-full text-left hover:opacity-80"
                        >
                          <span className={`brut-cb !w-5 !h-5 ${item.done ? "brut-cb-done" : ""}`}>
                            {item.done && <Check size={12} strokeWidth={3} />}
                          </span>
                          <span className={item.done ? "line-through text-mute" : ""}>{item.label}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Request to join */}
                  {!isMember && !hasRequested && accepted.length < hackathon.maxTeamSize && (
                    <div className="flex gap-2 pt-2 border-t border-line">
                      <input
                        className="brut-field !min-h-[38px] !text-xs"
                        placeholder="Votre rôle libre (ex. Pitch, Front...)"
                        value={joinRole}
                        onChange={(e) => setJoinRole(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          act(
                            { action: "requestJoin", teamId: team.id, eventRole: joinRole || "Équipier" },
                            "Demande envoyée au capitaine !"
                          )
                        }
                        className="brut-btn brut-btn-sm"
                      >
                        Rejoindre
                      </button>
                    </div>
                  )}
                  {hasRequested && (
                    <p className="text-xs font-bold text-acc pt-2 border-t border-line">
                      Votre demande est en attente de validation par le capitaine.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Free members list (CDC FH5) */}
        <section className="brut-card p-5 space-y-3">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Users size={18} /> Membres sans équipe ({freeMembers.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {freeMembers.map((m) => (
              <div key={m.id} className="border-2 border-ink rounded-xl p-3 bg-bg flex items-start gap-2.5">
                <Avatar name={m.fullName} color={m.avatarColor} size={32} />
                <div className="min-w-0">
                  <p className="font-bold text-sm truncate">{m.fullName}</p>
                  <p className="text-[11px] text-mute">
                    {m.poles && m.poles.length > 0
                      ? m.poles.map((p) => p.name).join(" · ")
                      : m.pole?.name || "—"}
                  </p>
                  <p className="text-[11px] text-mute truncate mt-0.5">
                    {m.skills.slice(0, 3).join(", ")}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <Modal open={createTeamOpen} onClose={() => setCreateTeamOpen(false)} title="Créer une équipe de hackathon">
        <form onSubmit={createTeam} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Nom de l’équipe *</label>
            <input required className="brut-field" value={teamName} onChange={(e) => setTeamName(e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Description / Idée</label>
            <textarea rows={2} className="brut-field !py-2" value={teamDesc} onChange={(e) => setTeamDesc(e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Votre rôle libre pour l’événement</label>
            <input className="brut-field" value={eventRole} onChange={(e) => setEventRole(e.target.value)} placeholder="Front, Design, Pitch, Montage..." />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Compétences recherchées (virgules)</label>
            <input className="brut-field" value={neededSkills} onChange={(e) => setNeededSkills(e.target.value)} placeholder="Design, Backend, Pitch..." />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateTeamOpen(false)} className="brut-btn brut-btn-sec">Annuler</button>
            <button type="submit" className="brut-btn">Créer</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        title="Supprimer ce hackathon ?"
        subtitle={`« ${hackathon.name} » ainsi que ses équipes, tâches, ressources et salons associés seront supprimés définitivement. Les projets déjà promus seront conservés.`}
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={deleting}
            onClick={() => setDeleteOpen(false)}
            className="brut-btn brut-btn-sec"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleDelete}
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
