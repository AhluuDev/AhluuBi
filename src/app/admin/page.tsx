"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Shield,
  UserPlus,
  Copy,
  Check,
  Ban,
  RefreshCcw,
  Mail,
  Trash2,
  Send,
  AlertTriangle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CategoryTag, Modal, PageLoader } from "@/components/Brand";
import { formatFullDate, formatRelative, POLE_ROLE_LABELS, ROLE_LABELS } from "@/lib/utils";

interface MemberPoleRow {
  id: string;
  name: string;
  slug: string;
  poleRole?: string;
}

interface AdminMember {
  id: string;
  email: string;
  fullName: string;
  pseudo: string;
  avatarColor: string;
  role: string;
  status: string;
  isCommunityManager: boolean;
  isClientManager: boolean;
  pole: { id: string; name: string; slug: string } | null;
  poles: MemberPoleRow[];
  teams: { id: string; name: string }[];
}

interface InvitationRow {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isCommunityManager: boolean;
  isClientManager: boolean;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
  pole: { id: string; name: string; slug: string } | null;
  poles: MemberPoleRow[];
  invitedBy: { id: string; fullName: string };
}

interface Pole {
  id: string;
  name: string;
  slug: string;
  teams: { id: string; name: string }[];
}

interface Stats {
  activeMembers: number;
  suspendedMembers: number;
  pendingInvitations: number;
  projectsCount: number;
  completedTasks: number;
  totalTasks: number;
  ideasCount: number;
  publishedVideos: number;
}

interface InviteResult {
  inviteUrl: string;
  email: string;
  emailSent: boolean;
  emailProvider?: string | null;
  emailError?: string | null;
}

export default function AdminPage() {
  const { user, toast } = useAuth();
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [poles, setPoles] = useState<Pole[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [logs, setLogs] = useState<
    { id: string; details: string; createdAt: string; user: { fullName: string; avatarColor: string } }[]
  >([]);
  const [loading, setLoading] = useState(true);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSending, setInviteSending] = useState(false);
  const [inviteResult, setInviteResult] = useState<InviteResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [invForm, setInvForm] = useState({
    fullName: "",
    email: "",
    role: "MEMBRE",
    poleAssignments: [] as { poleId: string; poleRole: string }[],
    teamIds: [] as string[],
    isCommunityManager: false,
    isClientManager: false,
  });

  const load = useCallback(async () => {
    const [mRes, pRes, sRes, iRes] = await Promise.all([
      fetch("/api/members?includeSuspended=true", { cache: "no-store" }),
      fetch("/api/teams"),
      fetch("/api/admin/stats", { cache: "no-store" }),
      fetch("/api/invitations", { cache: "no-store" }),
    ]);
    if (mRes.ok) {
      const d = await mRes.json();
      setMembers(d.members || []);
    }
    if (pRes.ok) {
      const d = await pRes.json();
      const loadedPoles: Pole[] = d.poles || [];
      setPoles(loadedPoles);
      if (loadedPoles[0]) {
        setInvForm((f) =>
          f.poleAssignments.length > 0
            ? f
            : {
                ...f,
                poleAssignments: [{ poleId: loadedPoles[0].id, poleRole: "MEMBRE" }],
                teamIds: loadedPoles[0].teams?.[0] ? [loadedPoles[0].teams[0].id] : [],
              }
        );
      }
    }
    if (sRes.ok) {
      const d = await sRes.json();
      setStats(d.stats);
      setLogs(d.recentLogs || []);
    }
    if (iRes.ok) {
      const d = await iRes.json();
      setInvitations(d.invitations || []);
      setSmtpConfigured(Boolean(d.smtpConfigured));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user?.role === "ADMIN") load();
    else if (user) setLoading(false);
  }, [user, load]);

  async function sendInvite(e: React.FormEvent) {
    e.preventDefault();
    const email = invForm.email.trim().toLowerCase();
    if (!email.endsWith("@gmail.com")) {
      toast("Seules les adresses @gmail.com sont autorisées.", "error");
      return;
    }
    if (invForm.poleAssignments.length === 0) {
      toast("Sélectionnez au moins un pôle.", "error");
      return;
    }
    if (invForm.teamIds.length === 0) {
      toast("Sélectionnez au moins une équipe permanente.", "error");
      return;
    }
    setInviteSending(true);
    try {
      const res = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...invForm, email }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Erreur d'invitation.", "error");
        return;
      }
      setInviteResult({
        inviteUrl: data.inviteUrl,
        email,
        emailSent: Boolean(data.emailSent),
        emailProvider: data.emailProvider,
        emailError: data.emailError,
      });
      setCopied(false);
      if (data.emailSent) {
        toast(`Invitation envoyée par email à ${email} !`);
      } else {
        toast("Lien généré (SMTP non configuré : copiez le lien).", "info");
      }
      setInvForm((f) => ({ ...f, fullName: "", email: "", isCommunityManager: false, isClientManager: false }));
      load();
    } finally {
      setInviteSending(false);
    }
  }

  async function resendInvite(inv: InvitationRow) {
    const res = await fetch("/api/invitations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: inv.id }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Impossible de renvoyer l'invitation.", "error");
      return;
    }
    setInviteResult({
      inviteUrl: data.inviteUrl,
      email: inv.email,
      emailSent: Boolean(data.emailSent),
      emailProvider: data.emailProvider,
      emailError: data.emailError,
    });
    setCopied(false);
    setInviteOpen(true);
    if (data.emailSent) {
      toast(`Nouvelle invitation envoyée à ${inv.email}.`);
    } else {
      toast("Nouveau lien généré (copiez-le manuellement).", "info");
    }
    load();
  }

  async function revokeInvite(inv: InvitationRow) {
    const res = await fetch(`/api/invitations?id=${encodeURIComponent(inv.id)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Impossible de révoquer l'invitation.", "error");
      return;
    }
    toast(`Invitation révoquée (${inv.email}).`);
    load();
  }

  async function updateMember(id: string, payload: Record<string, unknown>, msg: string) {
    const res = await fetch("/api/members", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Action impossible.", "error");
      return;
    }
    toast(msg);
    load();
  }

  if (loading) return <AppShell><PageLoader /></AppShell>;
  if (user?.role !== "ADMIN") {
    return (
      <AppShell>
        <div className="p-8 max-w-lg mx-auto">
          <div className="brut-card p-8 text-center space-y-2">
            <Shield size={32} className="mx-auto text-hi" />
            <h1 className="text-xl font-bold">Accès administrateur requis</h1>
            <p className="text-sm text-mute">
              Seul l’administrateur peut gérer les membres, les invitations et les permissions globales.
            </p>
          </div>
        </div>
      </AppShell>
    );
  }

  const allTeams = poles.flatMap((p) => p.teams);
  const pendingInvitations = invitations.filter((inv) => !inv.acceptedAt);

  return (
    <AppShell>
      <div className="p-5 sm:p-8 max-w-[1220px] mx-auto space-y-7">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <span className="brut-tag brut-tag-yel text-[11px] mb-1.5">Administration</span>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">
              Gestion du groupe<span className="text-av">.</span>
            </h1>
            <p className="text-mute mt-0.5">
              Invitations Gmail par email, pôles, équipes, fonctions transversales et suspension de comptes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setInviteResult(null);
              setCopied(false);
              setInviteOpen(true);
            }}
            className="brut-btn"
          >
            <UserPlus size={18} /> Inviter un membre
          </button>
        </div>

        {/* SMTP Status Banner */}
        <div
          className={`border-2 border-ink rounded-2xl p-4 flex items-start gap-3 ${
            smtpConfigured ? "bg-[#E6FAF7]" : "bg-[#FFF3CC]"
          }`}
        >
          {smtpConfigured ? (
            <Mail size={20} className="text-[#0B6E63] flex-none mt-0.5" />
          ) : (
            <AlertTriangle size={20} className="text-[#8A5A00] flex-none mt-0.5" />
          )}
          <div className="text-sm">
            {smtpConfigured ? (
              <p>
                <strong>Envoi d’emails actif.</strong> Les invitations sont envoyées automatiquement par email aux adresses <code>@gmail.com</code> (un lien copiable reste aussi affiché en secours).
              </p>
            ) : (
              <p>
                <strong>SMTP non configuré.</strong> Les invitations génèrent un lien unique copiable manuellement. Renseignez <code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code>, <code>SMTP_PASS</code> et <code>SMTP_FROM</code> (Gmail ou AWS SES) pour activer l’envoi automatique par email.
              </p>
            )}
          </div>
        </div>

        {/* KPIs */}
        {stats && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="brut-card p-4">
              <p className="text-xs font-bold uppercase text-mute">Membres actifs</p>
              <p className="text-2xl font-bold mt-1">{stats.activeMembers}</p>
            </div>
            <div className="brut-card p-4">
              <p className="text-xs font-bold uppercase text-mute">Invitations en attente</p>
              <p className="text-2xl font-bold mt-1">{stats.pendingInvitations}</p>
            </div>
            <div className="brut-card p-4">
              <p className="text-xs font-bold uppercase text-mute">Tâches terminées</p>
              <p className="text-2xl font-bold mt-1">
                {stats.completedTasks}/{stats.totalTasks}
              </p>
            </div>
            <div className="brut-announce !p-4">
              <p className="text-xs font-bold uppercase">Projets & idées</p>
              <p className="text-lg font-bold mt-1">
                {stats.projectsCount} projets · {stats.ideasCount} idées
              </p>
            </div>
          </div>
        )}

        {/* Members table */}
        <section className="brut-card p-5 space-y-3 overflow-x-auto">
          <h2 className="text-lg font-bold">Membres d’AhluDev ({members.length})</h2>
          {members.length === 0 ? (
            <p className="text-sm text-mute py-4">Aucun membre enregistré pour le moment.</p>
          ) : (
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="text-xs uppercase text-mute border-b-2 border-ink">
                  <th className="py-2.5 pr-3">Membre</th>
                  <th className="py-2.5 px-3">Pôle / Équipes</th>
                  <th className="py-2.5 px-3">Rôle global</th>
                  <th className="py-2.5 px-3">Espaces réservés</th>
                  <th className="py-2.5 pl-3 text-right">Statut</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id} className="border-b border-line text-sm">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={m.fullName} color={m.avatarColor} size={30} />
                        <div>
                          <p className="font-bold">{m.fullName}</p>
                          <p className="text-xs text-mute">@{m.pseudo} · {m.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-col gap-1">
                          {poles.map((p) => {
                            const memberPoles: MemberPoleRow[] =
                              m.poles && m.poles.length > 0
                                ? m.poles
                                : m.pole
                                ? [{ ...m.pole, poleRole: "MEMBRE" }]
                                : [];
                            const current = memberPoles.find((mp) => mp.id === p.id);
                            const active = Boolean(current);
                            const isDev = p.slug === "dev";
                            const togglePole = () => {
                              const nextAssignments = active
                                ? memberPoles
                                    .filter((mp) => mp.id !== p.id)
                                    .map((mp) => ({
                                      poleId: mp.id,
                                      poleRole: mp.poleRole || "MEMBRE",
                                    }))
                                : [
                                    ...memberPoles.map((mp) => ({
                                      poleId: mp.id,
                                      poleRole: mp.poleRole || "MEMBRE",
                                    })),
                                    { poleId: p.id, poleRole: "MEMBRE" },
                                  ];
                              if (nextAssignments.length === 0) {
                                toast("Un membre doit appartenir à au moins un pôle.", "error");
                                return;
                              }
                              updateMember(
                                m.id,
                                { poleAssignments: nextAssignments },
                                "Pôle(s) mis à jour."
                              );
                            };
                            const changePoleRole = (newRole: string) => {
                              const nextAssignments = memberPoles.map((mp) => ({
                                poleId: mp.id,
                                poleRole: mp.id === p.id ? newRole : mp.poleRole || "MEMBRE",
                              }));
                              updateMember(
                                m.id,
                                { poleAssignments: nextAssignments },
                                `Rôle dans le pôle ${p.name} mis à jour.`
                              );
                            };
                            return (
                              <div key={p.id} className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={togglePole}
                                  title={
                                    active
                                      ? `Retirer du pôle ${p.name}`
                                      : `Ajouter au pôle ${p.name}`
                                  }
                                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border-2 transition-colors w-[48px] text-center ${
                                    active
                                      ? isDev
                                        ? "border-ink bg-dev-soft text-ink"
                                        : "border-ink bg-av-soft text-ink"
                                      : "border-line bg-white text-mute hover:border-ink"
                                  }`}
                                >
                                  {isDev ? "Dev" : "AV"}
                                </button>
                                {active && (
                                  <select
                                    aria-label={`Rôle de ${m.fullName} dans le pôle ${p.name}`}
                                    value={current?.poleRole || "MEMBRE"}
                                    onChange={(e) => changePoleRole(e.target.value)}
                                    className="border border-ink rounded-lg bg-white px-1.5 py-0.5 text-[11px] font-semibold"
                                  >
                                    {Object.entries(POLE_ROLE_LABELS).map(([k, v]) => (
                                      <option key={k} value={k}>
                                        {v}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {m.teams.map((t) => (
                            <span key={t.id} className="text-[11px] font-semibold px-2 py-0.5 rounded-full border border-ink bg-bg">
                              {t.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <select
                        value={m.role}
                        onChange={(e) => updateMember(m.id, { role: e.target.value }, "Rôle mis à jour.")}
                        className="brut-field !w-auto !min-h-[34px] !text-xs font-bold"
                      >
                        {Object.entries(ROLE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() =>
                            updateMember(m.id, { isCommunityManager: !m.isCommunityManager }, "Accès CM mis à jour.")
                          }
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-full border-2 border-ink ${
                            m.isCommunityManager ? "bg-yel" : "bg-white text-mute"
                          }`}
                        >
                          CM
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateMember(m.id, { isClientManager: !m.isClientManager }, "Accès Clients mis à jour.")
                          }
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-full border-2 border-ink ${
                            m.isClientManager ? "bg-dev-soft" : "bg-white text-mute"
                          }`}
                        >
                          Clients
                        </button>
                      </div>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {m.status === "ACTIF" ? (
                        <button
                          type="button"
                          onClick={() => updateMember(m.id, { status: "SUSPENDU" }, "Membre suspendu (historique conservé).")}
                          className="inline-flex items-center gap-1 text-xs font-bold text-hi border-2 border-ink rounded-lg px-2.5 py-1 bg-white hover:bg-[#FFD6E5]"
                        >
                          <Ban size={13} /> Suspendre
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => updateMember(m.id, { status: "ACTIF" }, "Membre réactivé.")}
                          className="inline-flex items-center gap-1 text-xs font-bold border-2 border-ink rounded-lg px-2.5 py-1 bg-yel"
                        >
                          <RefreshCcw size={13} /> Réactiver
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Pending Invitations */}
        <section className="brut-card p-5 space-y-3 overflow-x-auto">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-lg font-bold">
              Invitations en attente ({pendingInvitations.length})
            </h2>
          </div>
          {pendingInvitations.length === 0 ? (
            <p className="text-sm text-mute py-3 border-t border-line">
              Aucune invitation en attente. Cliquez sur « Inviter un membre » pour envoyer une invitation Gmail.
            </p>
          ) : (
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="text-xs uppercase text-mute border-b-2 border-ink">
                  <th className="py-2.5 pr-3">Invité</th>
                  <th className="py-2.5 px-3">Pôle / Rôle</th>
                  <th className="py-2.5 px-3">Expire le</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pendingInvitations.map((inv) => {
                  const expired = new Date(inv.expiresAt) < new Date();
                  return (
                    <tr key={inv.id} className="border-b border-line text-sm">
                      <td className="py-3 pr-3">
                        <p className="font-bold">{inv.fullName}</p>
                        <p className="text-xs text-mute">{inv.email}</p>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          {(inv.poles && inv.poles.length > 0
                            ? inv.poles
                            : inv.pole
                            ? [{ ...inv.pole, poleRole: "MEMBRE" }]
                            : []
                          ).map((p) => (
                            <span key={p.id} className="inline-flex items-center gap-1">
                              <CategoryTag category={p.slug} />
                              <span className="text-[11px] font-semibold text-mute">
                                {POLE_ROLE_LABELS[p.poleRole || "MEMBRE"] || p.poleRole}
                              </span>
                            </span>
                          ))}
                          <span className="text-xs font-semibold">
                            {ROLE_LABELS[inv.role] || inv.role}
                          </span>
                          {inv.isCommunityManager && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full border border-ink bg-yel">CM</span>
                          )}
                          {inv.isClientManager && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full border border-ink bg-dev-soft">Clients</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`text-xs font-semibold ${expired ? "text-hi" : "text-mute"}`}>
                          {expired ? "Expirée · " : ""}
                          {formatFullDate(inv.expiresAt)}
                        </span>
                      </td>
                      <td className="py-3 pl-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => resendInvite(inv)}
                            className="inline-flex items-center gap-1 text-xs font-bold border-2 border-ink rounded-lg px-2.5 py-1 bg-yel hover:bg-tint"
                          >
                            <Send size={12} /> Renvoyer
                          </button>
                          <button
                            type="button"
                            onClick={() => revokeInvite(inv)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-hi border-2 border-ink rounded-lg px-2.5 py-1 bg-white hover:bg-[#FFD6E5]"
                          >
                            <Trash2 size={12} /> Révoquer
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        {/* Audit Log */}
        <section className="brut-card p-5 space-y-2">
          <h2 className="text-lg font-bold">Journal d’activité récent</h2>
          {logs.length === 0 ? (
            <p className="text-sm text-mute py-3 border-t border-line">
              Aucune activité enregistrée pour le moment.
            </p>
          ) : (
            logs.slice(0, 10).map((l) => (
              <div key={l.id} className="brut-trow">
                <Avatar name={l.user.fullName} color={l.user.avatarColor} size={26} />
                <p className="flex-1 text-sm">
                  <b>{l.user.fullName}</b> — {l.details}
                </p>
                <span className="text-xs text-mute whitespace-nowrap">{formatRelative(l.createdAt)}</span>
              </div>
            ))
          )}
        </section>
      </div>

      {/* Invite Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Inviter un nouveau membre"
        subtitle="Adresse @gmail.com uniquement · lien unique valable 7 jours."
      >
        {inviteResult ? (
          <div className="space-y-4">
            <div
              className={`border-2 border-ink rounded-2xl p-4 space-y-2 ${
                inviteResult.emailSent ? "bg-[#E6FAF7]" : "bg-[#FFC93C]"
              }`}
            >
              <p className="font-bold flex items-center gap-2">
                {inviteResult.emailSent ? (
                  <>
                    <Mail size={18} /> Email d’invitation envoyé à {inviteResult.email}
                  </>
                ) : (
                  <>
                    <AlertTriangle size={18} /> Lien d’invitation prêt (email non envoyé)
                  </>
                )}
              </p>
              {inviteResult.emailSent && inviteResult.emailProvider && (
                <p className="text-xs text-ink/80">Via {inviteResult.emailProvider}.</p>
              )}
              {!inviteResult.emailSent && inviteResult.emailError && (
                <p className="text-xs text-ink/90">{inviteResult.emailError}</p>
              )}
              <p className="text-xs break-all bg-white border border-ink rounded-lg p-2.5 font-mono">
                {inviteResult.inviteUrl}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(inviteResult.inviteUrl);
                  setCopied(true);
                  toast("Lien copié !");
                }}
                className="brut-btn flex-1"
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? "Copié dans le presse-papiers" : "Copier le lien d’invitation"}
              </button>
              <button
                type="button"
                onClick={() => setInviteResult(null)}
                className="brut-btn brut-btn-sec"
              >
                Nouvelle
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={sendInvite} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-bold mb-1">Nom complet *</label>
                <input
                  required
                  className="brut-field"
                  value={invForm.fullName}
                  onChange={(e) => setInvForm({ ...invForm, fullName: e.target.value })}
                  placeholder="Prénom Nom"
                />
              </div>
              <div>
                <label className="block text-sm font-bold mb-1">Adresse Gmail *</label>
                <input
                  required
                  type="email"
                  className="brut-field"
                  value={invForm.email}
                  onChange={(e) => setInvForm({ ...invForm, email: e.target.value })}
                  placeholder="prenom@gmail.com"
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-bold">
                Pôle(s) * et rôle dans chaque pôle (1 ou 2)
              </label>
              <div className="space-y-2">
                {poles.map((p) => {
                  const assignment = invForm.poleAssignments.find((a) => a.poleId === p.id);
                  const selected = Boolean(assignment);
                  const isDev = p.slug === "dev";
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border-2 transition-colors ${
                        selected
                          ? isDev
                            ? "border-ink bg-dev-soft/60"
                            : "border-ink bg-av-soft/60"
                          : "border-line bg-white"
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() =>
                          setInvForm((f) => ({
                            ...f,
                            poleAssignments: selected
                              ? f.poleAssignments.filter((a) => a.poleId !== p.id)
                              : [...f.poleAssignments, { poleId: p.id, poleRole: "MEMBRE" }],
                          }))
                        }
                        className={`px-3 py-1 rounded-full border-2 border-ink text-xs font-bold ${
                          selected
                            ? isDev
                              ? "bg-dev-soft shadow-brut-sm"
                              : "bg-av-soft shadow-brut-sm"
                            : "bg-white text-mute hover:bg-tint"
                        }`}
                      >
                        {selected ? "✓ " : "+ "}Pôle {p.name}
                      </button>
                      {selected ? (
                        <select
                          aria-label={`Rôle dans le pôle ${p.name}`}
                          value={assignment?.poleRole || "MEMBRE"}
                          onChange={(e) =>
                            setInvForm((f) => ({
                              ...f,
                              poleAssignments: f.poleAssignments.map((a) =>
                                a.poleId === p.id ? { ...a, poleRole: e.target.value } : a
                              ),
                            }))
                          }
                          className="border-2 border-ink rounded-lg bg-white px-2.5 py-1 text-xs font-bold"
                        >
                          {Object.entries(POLE_ROLE_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-mute">Non sélectionné</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Rôle global (permissions plateforme)</label>
              <select
                className="brut-field"
                value={invForm.role}
                onChange={(e) => setInvForm({ ...invForm, role: e.target.value })}
              >
                <option value="MEMBRE">Membre</option>
                <option value="COORDINATEUR">Coordinateur</option>
                <option value="ADMIN">Administrateur</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">Équipe(s) permanente(s) *</label>
              <div className="flex flex-wrap gap-2">
                {allTeams.map((t) => {
                  const selected = invForm.teamIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setInvForm((f) => ({
                          ...f,
                          teamIds: selected
                            ? f.teamIds.filter((id) => id !== t.id)
                            : [...f.teamIds, t.id],
                        }))
                      }
                      className={`px-3 py-1.5 rounded-full border-2 border-ink text-xs font-bold ${
                        selected ? "bg-yel shadow-brut-sm" : "bg-white hover:bg-tint"
                      }`}
                    >
                      {t.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center gap-4 text-sm font-semibold">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={invForm.isCommunityManager}
                  onChange={(e) =>
                    setInvForm({ ...invForm, isCommunityManager: e.target.checked })
                  }
                />
                Community Manager
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={invForm.isClientManager}
                  onChange={(e) =>
                    setInvForm({ ...invForm, isClientManager: e.target.checked })
                  }
                />
                Chargé des clients
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="brut-btn brut-btn-sec"
              >
                Annuler
              </button>
              <button type="submit" disabled={inviteSending} className="brut-btn">
                <Mail size={16} />
                {inviteSending
                  ? "Envoi..."
                  : smtpConfigured
                  ? "Envoyer l’invitation"
                  : "Générer le lien"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </AppShell>
  );
}
