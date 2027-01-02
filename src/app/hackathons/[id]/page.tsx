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
  UserPlus,
  Mail,
  Copy,
  Globe,
  Pencil,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, ListSkeleton, Modal } from "@/components/Brand";
import { ChatPanel } from "@/components/ChatPanel";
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
    avatarUrl?: string | null;
    role?: string;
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
  channel: { id: string; name?: string } | null;
}

interface HackathonDetail {
  id: string;
  name: string;
  theme: string;
  description: string;
  rules: string;
  officialUrl: string | null;
  status: string;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  minTeamSize: number;
  maxTeamSize: number;
  createdById?: string;
  resources: { label: string; url: string }[];
  teams: HackTeam[];
}

interface PendingHackInvite {
  id: string;
  fullName: string;
  email: string;
  hackathonTeamId: string | null;
  hackathonRole: string | null;
  expiresAt: string;
  createdAt: string;
}

export default function HackathonDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, toast } = useAuth();
  type FreeMember = {
    id: string;
    fullName: string;
    pseudo: string;
    avatarColor: string;
    avatarUrl?: string | null;
    skills: string[];
    pole: { name: string } | null;
    poles?: { id: string; name: string }[];
  };
  const cachedHackathon = id
    ? getCached<{ hackathon: HackathonDetail; freeMembers: FreeMember[] }>(`hackathon:${id}`)
    : null;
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

  // Edit official site link / status (organizers)
  const [editMetaOpen, setEditMetaOpen] = useState(false);
  const [editOfficialUrl, setEditOfficialUrl] = useState("");
  const [editStatus, setEditStatus] = useState("OUVERT");
  const [savingMeta, setSavingMeta] = useState(false);

  // External guest invitations (team captain / admin)
  const [pendingInvites, setPendingInvites] = useState<PendingHackInvite[]>([]);
  const [inviteTeam, setInviteTeam] = useState<HackTeam | null>(null);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("");
  const [inviting, setInviting] = useState(false);
  const [lastInviteResult, setLastInviteResult] = useState<{
    email: string;
    inviteUrl: string;
    emailSent: boolean;
  } | null>(null);

  // Embedded team chat toggle (enables external guests to chat directly inside the hackathon)
  const [openChatTeamId, setOpenChatTeamId] = useState<string | null>(null);

  // Delete team confirmation (captain / admin)
  const [teamToDelete, setTeamToDelete] = useState<HackTeam | null>(null);
  const [deletingTeam, setDeletingTeam] = useState(false);

  const isExternal = user?.role === "EXTERNE";

  const loadPendingInvites = useCallback(async () => {
    if (!id || isExternal) return;
    const res = await fetch(`/api/hackathons/${id}/invite`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setPendingInvites(data.invitations || []);
    }
  }, [id, isExternal]);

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

  useEffect(() => {
    if (user && !isExternal) {
      loadPendingInvites();
    }
  }, [user, isExternal, loadPendingInvites]);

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

  async function handleSaveMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setSavingMeta(true);
    try {
      const res = await fetch(`/api/hackathons/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ officialUrl: editOfficialUrl, status: editStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Modification impossible.", "error");
        return;
      }
      invalidateCached("hackathons");
      toast("Hackathon mis à jour !");
      setEditMetaOpen(false);
      await load();
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleInviteExternal(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !inviteTeam) return;
    setInviting(true);
    setLastInviteResult(null);
    try {
      const res = await fetch(`/api/hackathons/${encodeURIComponent(id)}/invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId: inviteTeam.id,
          fullName: inviteName,
          email: inviteEmail,
          eventRole: inviteRole || "Invité externe",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Invitation impossible.", "error");
        return;
      }
      setLastInviteResult({
        email: inviteEmail,
        inviteUrl: data.inviteUrl,
        emailSent: Boolean(data.emailSent),
      });
      toast(
        data.emailSent
          ? "Invitation envoyée par email !"
          : "Lien d’invitation généré (copiez-le ci-dessous)."
      );
      setInviteName("");
      setInviteEmail("");
      setInviteRole("");
      await loadPendingInvites();
    } finally {
      setInviting(false);
    }
  }

  async function revokeInvite(inviteId: string) {
    if (!id) return;
    const res = await fetch(
      `/api/hackathons/${encodeURIComponent(id)}/invite?inviteId=${encodeURIComponent(inviteId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast(data.error || "Révocation impossible.", "error");
      return;
    }
    toast("Invitation annulée.");
    setPendingInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
  }

  async function handleDeleteTeam() {
    if (!teamToDelete) return;
    setDeletingTeam(true);
    try {
      const ok = await act(
        { action: "deleteTeam", teamId: teamToDelete.id },
        "Équipe supprimée."
      );
      if (ok) {
        if (openChatTeamId === teamToDelete.id) setOpenChatTeamId(null);
        invalidateCached("hackathons");
        invalidateCached("channels");
        setTeamToDelete(null);
        await loadPendingInvites();
      }
    } finally {
      setDeletingTeam(false);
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

  if (loading)
    return (
      <AppShell>
        <div className="p-5 sm:p-8 w-full">
          <ListSkeleton />
        </div>
      </AppShell>
    );
  if (!hackathon) {
    return (
      <AppShell>
        <div className="p-8 text-center">
          <p className="font-bold">Hackathon introuvable.</p>
          {!isExternal && (
            <Link href="/hackathons" className="brut-btn brut-btn-sec mt-4">
              Retour
            </Link>
          )}
        </div>
      </AppShell>
    );
  }

  const canPromote = !isExternal && (user?.role === "ADMIN" || user?.role === "COORDINATEUR");
  const canEditMeta =
    !isExternal &&
    (user?.role === "ADMIN" ||
      user?.role === "COORDINATEUR" ||
      (!!user?.id && hackathon.createdById === user.id));
  const canDelete =
    !isExternal && (user?.role === "ADMIN" || (!!user?.id && hackathon.createdById === user.id));
  const isClosed = hackathon.status === "TERMINE";

  return (
    <AppShell>
      <div className="p-5 sm:p-8 w-full space-y-7">
        <div className="space-y-2">
          {!isExternal && (
            <Link
              href="/hackathons"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-mute hover:text-ink"
            >
              <ArrowLeft size={15} /> Tous les hackathons
            </Link>
          )}
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-[28px] font-bold tracking-[-0.02em]">
                  {hackathon.name}
                  <span className="text-av">.</span>
                </h1>
                <span className="brut-tag bg-bg text-[11px]">{hackathon.status}</span>
                {isExternal && (
                  <span className="brut-tag bg-[#EBD9FF] text-[11px]">Invité externe</span>
                )}
              </div>
              <p className="text-acc font-semibold">{hackathon.theme}</p>
              <p className="text-sm text-mute mt-1 max-w-2xl">{hackathon.description}</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-end ml-auto">
              {hackathon.officialUrl && (
                <a
                  href={hackathon.officialUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="brut-btn brut-btn-sec"
                >
                  <Globe size={16} /> Site du hackathon <ExternalLink size={14} />
                </a>
              )}
              {canEditMeta && (
                <button
                  type="button"
                  onClick={() => {
                    setEditOfficialUrl(hackathon.officialUrl || "");
                    setEditStatus(hackathon.status || "OUVERT");
                    setEditMetaOpen(true);
                  }}
                  className="brut-btn brut-btn-sec"
                  title="Modifier le site ou le statut"
                >
                  <Pencil size={15} /> Modifier
                </button>
              )}
              {!isExternal && !isClosed && (
                <button type="button" onClick={() => setCreateTeamOpen(true)} className="brut-btn">
                  <Plus size={18} /> Créer une équipe
                </button>
              )}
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
            <p className="font-bold mt-1">
              {formatFullDate(hackathon.startDate)} → {formatFullDate(hackathon.endDate)}
            </p>
            <p className="text-xs mt-0.5">
              Clôture équipes : {formatFullDate(hackathon.registrationDeadline)}
            </p>
          </div>
          <div className="brut-card-flat bg-white p-4">
            <p className="text-xs font-bold uppercase text-mute">Règles</p>
            <p className="text-sm mt-1">{hackathon.rules || "Aucune règle spécifique."}</p>
          </div>
          <div className="brut-card-flat bg-white p-4 space-y-2">
            <p className="text-xs font-bold uppercase text-mute">Taille & site</p>
            <p className="text-sm font-bold">
              {hackathon.minTeamSize} à {hackathon.maxTeamSize} membres / équipe
            </p>
            {hackathon.officialUrl ? (
              <a
                href={hackathon.officialUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-bold text-acc hover:underline inline-flex items-center gap-1 break-all"
              >
                Ouvrir le site officiel <ExternalLink size={12} />
              </a>
            ) : (
              <p className="text-xs text-mute">Aucun lien de site renseigné.</p>
            )}
          </div>
        </div>

        {/* Teams */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold">
            {isExternal ? "Votre équipe" : `Équipes formées (${hackathon.teams.length})`}
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {hackathon.teams.map((team) => {
              const accepted = team.members.filter((m) => m.status === "ACCEPTE");
              const pending = team.members.filter((m) => m.status === "DEMANDE");
              const isTeamCaptain = !isExternal && team.captainId === user?.id;
              const isCaptain = !isExternal && (team.captainId === user?.id || user?.role === "ADMIN");
              const isMember = accepted.some((m) => m.userId === user?.id);
              const hasRequested = pending.some((m) => m.userId === user?.id);
              const teamPendingInvites = pendingInvites.filter(
                (inv) => inv.hackathonTeamId === team.id
              );
              const chatOpen = openChatTeamId === team.id;

              return (
                <div key={team.id} className="brut-card p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div>
                      <h3 className="text-lg font-bold">{team.name}</h3>
                      <p className="text-xs text-mute">
                        Responsable : {team.captain.fullName} · {accepted.length}/{hackathon.maxTeamSize} membres
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {isCaptain && !isClosed && accepted.length < hackathon.maxTeamSize && (
                        <button
                          type="button"
                          onClick={() => {
                            setInviteTeam(team);
                            setLastInviteResult(null);
                            setInviteName("");
                            setInviteEmail("");
                            setInviteRole("");
                          }}
                          className="brut-btn brut-btn-sec brut-btn-sm"
                          title="Inviter un membre externe par email"
                        >
                          <UserPlus size={14} /> Inviter externe
                        </button>
                      )}
                      {isMember && team.channel && (
                        <button
                          type="button"
                          onClick={() => setOpenChatTeamId(chatOpen ? null : team.id)}
                          className={`brut-btn brut-btn-sm ${chatOpen ? "" : "brut-btn-sec"}`}
                        >
                          <MessageSquare size={14} /> {chatOpen ? "Masquer chat" : "Chat"}
                        </button>
                      )}
                      {canPromote && (
                        <button
                          type="button"
                          onClick={async () => {
                            const data = await act(
                              { action: "promoteToProject", teamId: team.id },
                              "Équipe promue en projet !"
                            );
                            if (data?.project) router.push(`/projects/${data.project.id}`);
                          }}
                          className="brut-btn brut-btn-sm"
                          title="Transformer en projet de la team"
                        >
                          <Rocket size={14} />
                        </button>
                      )}
                      {isCaptain && (
                        <button
                          type="button"
                          onClick={() => setTeamToDelete(team)}
                          className="p-2 rounded-lg border-2 border-ink bg-white hover:bg-[#FFD6E5] text-hi transition-colors"
                          title="Supprimer l’équipe"
                          aria-label="Supprimer l’équipe"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-mute">{team.description}</p>

                  {team.neededSkills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {team.neededSkills.map((s) => (
                        <span
                          key={s}
                          className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-tint border border-ink"
                        >
                          Recherche : {s}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Accepted members */}
                  <div className="space-y-1.5 pt-2 border-t border-line">
                    {accepted.map((m) => (
                      <div key={m.id} className="flex items-center justify-between text-sm gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Avatar
                            name={m.user.fullName}
                            color={m.user.avatarColor}
                            url={m.user.avatarUrl}
                            size={24}
                          />
                          <span className="font-semibold truncate">{m.user.fullName}</span>
                          <span className="text-xs text-mute shrink-0">
                            ({m.eventRole || "Équipier"})
                          </span>
                          {m.user.role === "EXTERNE" && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#EBD9FF] border border-ink shrink-0">
                              Externe
                            </span>
                          )}
                        </div>
                        {isCaptain && m.userId !== team.captainId && (
                          <button
                            type="button"
                            onClick={() =>
                              act(
                                { action: "handleMember", memberRecordId: m.id, decision: "REMOVE" },
                                "Équipier retiré."
                              )
                            }
                            className="text-xs text-hi font-bold hover:underline shrink-0"
                          >
                            Retirer
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Pending external invitations (visible to team captain/admin) */}
                  {isCaptain && teamPendingInvites.length > 0 && (
                    <div className="bg-[#EBD9FF]/45 border-2 border-ink rounded-xl p-3 space-y-2">
                      <p className="text-xs font-bold uppercase flex items-center gap-1.5">
                        <Mail size={12} /> Invitations externes en attente ({teamPendingInvites.length})
                      </p>
                      {teamPendingInvites.map((inv) => (
                        <div
                          key={inv.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-bold">{inv.fullName}</span>{" "}
                            <span className="text-mute">({inv.email})</span>
                            {inv.hackathonRole && (
                              <span className="ml-1 text-mute">· {inv.hackathonRole}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => revokeInvite(inv.id)}
                            className="p-1 rounded-lg bg-white border border-ink hover:bg-[#FFD6E5] text-hi shrink-0"
                            title="Annuler l’invitation"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Pending join requests (visible to captain) */}
                  {isCaptain && pending.length > 0 && (
                    <div className="bg-yel/50 border-2 border-ink rounded-xl p-3 space-y-2">
                      <p className="text-xs font-bold uppercase">
                        Demandes en attente ({pending.length})
                      </p>
                      {pending.map((p) => (
                        <div key={p.id} className="flex items-center justify-between gap-2 text-sm">
                          <span>
                            <b>{p.user.fullName}</b> · {p.eventRole}
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                act(
                                  {
                                    action: "handleMember",
                                    memberRecordId: p.id,
                                    decision: "ACCEPTE",
                                  },
                                  "Demande acceptée !"
                                )
                              }
                              className="p-1.5 rounded-lg bg-white border border-ink hover:bg-tint"
                              title="Accepter"
                            >
                              <Check size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                act(
                                  {
                                    action: "handleMember",
                                    memberRecordId: p.id,
                                    decision: "REFUSE",
                                  },
                                  "Demande refusée."
                                )
                              }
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

                  {/* Checklist for team members (only captain can check/uncheck) */}
                  {isMember && (
                    <div className="pt-2 border-t border-line space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold uppercase text-mute">
                          Checklist de préparation
                        </p>
                        {!isTeamCaptain && (
                          <span className="text-[11px] text-mute">
                            Seul le capitaine peut cocher
                          </span>
                        )}
                      </div>
                      {team.checklist.map((item) =>
                        isTeamCaptain && !isClosed ? (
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
                            <span className={item.done ? "line-through text-mute" : ""}>
                              {item.label}
                            </span>
                          </button>
                        ) : (
                          <div
                            key={item.id}
                            className="flex items-center gap-2 text-sm w-full text-left opacity-80 cursor-default"
                          >
                            <span className={`brut-cb !w-5 !h-5 ${item.done ? "brut-cb-done" : ""}`}>
                              {item.done && <Check size={12} strokeWidth={3} />}
                            </span>
                            <span className={item.done ? "line-through text-mute" : ""}>
                              {item.label}
                            </span>
                          </div>
                        )
                      )}
                    </div>
                  )}

                  {/* Inline team chat (works for both external hackathon guests and internal members) */}
                  {isMember && team.channel && chatOpen && (
                    <div className="pt-2 border-t border-line space-y-2">
                      {!isExternal && (
                        <div className="flex justify-end">
                          <Link
                            href={`/messages?channel=${team.channel.id}`}
                            className="text-xs font-bold text-acc hover:underline inline-flex items-center gap-1"
                          >
                            Ouvrir en plein écran dans Messagerie <ExternalLink size={12} />
                          </Link>
                        </div>
                      )}
                      <ChatPanel
                        channelId={team.channel.id}
                        channelTitle={`#${team.channel.name || team.name}`}
                        channelDescription="Salon privé réservé aux membres de cette équipe."
                        compact
                      />
                    </div>
                  )}

                  {/* Request to join (internal users only) */}
                  {!isExternal && !isMember && !hasRequested && accepted.length < hackathon.maxTeamSize && !isClosed && (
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
                            {
                              action: "requestJoin",
                              teamId: team.id,
                              eventRole: joinRole || "Équipier",
                            },
                            "Demande envoyée au capitaine !"
                          )
                        }
                        className="brut-btn brut-btn-sm"
                      >
                        Rejoindre
                      </button>
                    </div>
                  )}
                  {!isExternal && hasRequested && (
                    <p className="text-xs font-bold text-acc pt-2 border-t border-line">
                      Votre demande est en attente de validation par le capitaine.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Free members list (internal members only — CDC FH5) */}
        {!isExternal && (
          <section className="brut-card p-5 space-y-3">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Users size={18} /> Membres sans équipe ({freeMembers.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {freeMembers.map((m) => (
                <div
                  key={m.id}
                  className="border-2 border-ink rounded-xl p-3 bg-bg flex items-start gap-2.5"
                >
                  <Avatar
                    name={m.fullName}
                    color={m.avatarColor}
                    url={m.avatarUrl}
                    size={32}
                  />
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
        )}
      </div>

      {/* Create Team Modal */}
      <Modal
        open={createTeamOpen}
        onClose={() => setCreateTeamOpen(false)}
        title="Créer une équipe de hackathon"
      >
        <form onSubmit={createTeam} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Nom de l’équipe *</label>
            <input
              required
              className="brut-field"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Description / Idée</label>
            <textarea
              rows={2}
              className="brut-field !py-2"
              value={teamDesc}
              onChange={(e) => setTeamDesc(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Votre rôle libre pour l’événement</label>
            <input
              className="brut-field"
              value={eventRole}
              onChange={(e) => setEventRole(e.target.value)}
              placeholder="Front, Design, Pitch, Montage..."
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">
              Compétences recherchées (virgules)
            </label>
            <input
              className="brut-field"
              value={neededSkills}
              onChange={(e) => setNeededSkills(e.target.value)}
              placeholder="Design, Backend, Pitch..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateTeamOpen(false)}
              className="brut-btn brut-btn-sec"
            >
              Annuler
            </button>
            <button type="submit" className="brut-btn">
              Créer
            </button>
          </div>
        </form>
      </Modal>

      {/* Invite External Member Modal */}
      <Modal
        open={!!inviteTeam}
        onClose={() => {
          setInviteTeam(null);
          setLastInviteResult(null);
        }}
        title={inviteTeam ? `Inviter un externe · ${inviteTeam.name}` : "Inviter un externe"}
        subtitle="La personne recevra une invitation par email. Elle aura accès uniquement à ce hackathon et à votre équipe."
      >
        <form onSubmit={handleInviteExternal} className="space-y-4">
          {lastInviteResult && (
            <div className="p-3 rounded-xl border-2 border-ink bg-yel/70 space-y-2 text-xs">
              <p className="font-bold">
                {lastInviteResult.emailSent
                  ? `Email d’invitation envoyé à ${lastInviteResult.email} !`
                  : `Lien généré pour ${lastInviteResult.email} (email SMTP indisponible) :`}
              </p>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={lastInviteResult.inviteUrl}
                  className="brut-field !min-h-[34px] !text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(lastInviteResult.inviteUrl);
                    toast("Lien copié !");
                  }}
                  className="brut-btn brut-btn-sec brut-btn-sm shrink-0"
                >
                  <Copy size={13} /> Copier
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-bold mb-1">Nom complet *</label>
            <input
              required
              className="brut-field"
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="ex. Aminata Diallo"
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Adresse email *</label>
            <input
              required
              type="email"
              className="brut-field"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="prenom@exemple.com"
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Rôle dans l’équipe (optionnel)</label>
            <input
              className="brut-field"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value)}
              placeholder="Développeur, Designer, Pitch..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setInviteTeam(null);
                setLastInviteResult(null);
              }}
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
      </Modal>

      {/* Edit Hackathon Website / Status Modal */}
      <Modal
        open={editMetaOpen}
        onClose={() => !savingMeta && setEditMetaOpen(false)}
        title="Modifier le hackathon"
      >
        <form onSubmit={handleSaveMeta} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Lien vers le site du hackathon</label>
            <input
              type="url"
              className="brut-field"
              value={editOfficialUrl}
              onChange={(e) => setEditOfficialUrl(e.target.value)}
              placeholder="https://exemple-hackathon.com"
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Statut</label>
            <select
              className="brut-field"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value)}
            >
              <option value="OUVERT">OUVERT</option>
              <option value="EN_COURS">EN_COURS</option>
              <option value="TERMINE">TERMINE (clôture l’accès externe)</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={savingMeta}
              onClick={() => setEditMetaOpen(false)}
              className="brut-btn brut-btn-sec"
            >
              Annuler
            </button>
            <button type="submit" disabled={savingMeta} className="brut-btn">
              {savingMeta ? "Enregistrement..." : "Enregistrer"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Team Modal */}
      <Modal
        open={!!teamToDelete}
        onClose={() => !deletingTeam && setTeamToDelete(null)}
        title={teamToDelete ? `Supprimer l’équipe « ${teamToDelete.name} » ?` : "Supprimer l’équipe ?"}
        subtitle="L’équipe, sa checklist, ses invitations externes en attente et son salon de discussion privé seront supprimés définitivement."
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={deletingTeam}
            onClick={() => setTeamToDelete(null)}
            className="brut-btn brut-btn-sec"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={deletingTeam}
            onClick={handleDeleteTeam}
            className="brut-btn brut-btn-danger"
          >
            <Trash2 size={15} />
            {deletingTeam ? "Suppression..." : "Supprimer"}
          </button>
        </div>
      </Modal>

      {/* Delete Modal */}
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
