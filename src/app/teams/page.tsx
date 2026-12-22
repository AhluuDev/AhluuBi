"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { MessageSquare, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CardGridSkeleton, Modal } from "@/components/Brand";
import { getCached, setCached } from "@/lib/clientCache";

interface TeamMember {
  id: string;
  fullName: string;
  pseudo: string;
  avatarColor: string;
  avatarUrl: string | null;
  role: string;
  isCommunityManager: boolean;
  isClientManager: boolean;
}

interface Team {
  id: string;
  slug: string;
  name: string;
  description: string;
  poleId: string;
  channelId: string | null;
  members: TeamMember[];
}

interface Pole {
  id: string;
  slug: string;
  name: string;
  color: string;
  softBg: string;
  description: string;
  teams: Team[];
}

export default function TeamsPage() {
  const { user, toast } = useAuth();
  const cached = getCached<Pole[]>("teams");
  const [poles, setPoles] = useState<Pole[]>(cached || []);
  const [loading, setLoading] = useState(!cached);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newPoleId, setNewPoleId] = useState(cached?.[0]?.id || "");

  const loadTeams = useCallback(async () => {
    const res = await fetch("/api/teams", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const list: Pole[] = data.poles || [];
      setCached("teams", list);
      setPoles(list);
      if (list[0]) setNewPoleId((prev) => prev || list[0].id);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadTeams();
  }, [loadTeams]);

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newName, description: newDesc, poleId: newPoleId }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Erreur.", "error");
      return;
    }
    toast("Équipe permanente créée !");
    setCreateOpen(false);
    setNewName("");
    setNewDesc("");
    loadTeams();
  }

  async function handleDeleteTeam(id: string, name: string) {
    if (!confirm(`Supprimer l'équipe « ${name} » ?`)) return;
    const res = await fetch(`/api/teams?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      toast("Équipe supprimée.");
      loadTeams();
    }
  }

  return (
    <AppShell>
      <div className="p-5 sm:p-8 max-w-[1180px] mx-auto space-y-8">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">
              Équipes & Pôles<span className="text-av">.</span>
            </h1>
            <p className="text-mute mt-0.5">
              Organisation permanente d’AhluuDev. Le rôle de Scrum Master est attribué par projet.
            </p>
          </div>
          {user?.role === "ADMIN" && (
            <button type="button" onClick={() => setCreateOpen(true)} className="brut-btn">
              <Plus size={18} /> Nouvelle équipe
            </button>
          )}
        </div>

        {loading ? (
          <CardGridSkeleton />
        ) : (
          <div className="space-y-8">
            {poles.map((pole) => (
              <section key={pole.id} className="space-y-4">
                <div className="flex items-center gap-3 flex-wrap">
                  <span
                    className="brut-tag text-sm px-3.5 py-1"
                    style={{ background: pole.softBg }}
                  >
                    <i className="brut-tag-dot" style={{ background: pole.color }} />
                    Pôle {pole.name}
                  </span>
                  <p className="text-sm text-mute">{pole.description}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {pole.teams.map((team) => (
                    <div key={team.id} className="brut-card p-5 flex flex-col gap-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="text-xl font-bold">{team.name}</h2>
                          <p className="text-xs text-mute mt-1">{team.description}</p>
                        </div>
                        {user?.role === "ADMIN" && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTeam(team.id, team.name)}
                            className="p-1.5 rounded-lg hover:bg-[#FFD6E5] text-mute hover:text-hi"
                            title="Supprimer l'équipe"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>

                      <div className="space-y-2 flex-1">
                        <p className="text-xs font-bold uppercase text-mute">
                          Membres ({team.members.length})
                        </p>
                        {team.members.map((m) => (
                          <Link
                            key={m.id}
                            href={`/directory?q=${encodeURIComponent(m.pseudo)}`}
                            className="flex items-center justify-between gap-2 py-1.5 px-2 -mx-2 rounded-lg hover:bg-tint"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar name={m.fullName} color={m.avatarColor} url={m.avatarUrl} size={28} />
                              <div className="min-w-0">
                                <p className="text-sm font-semibold truncate">{m.fullName}</p>
                                <p className="text-[11px] text-mute">@{m.pseudo}</p>
                              </div>
                            </div>
                            {m.isCommunityManager && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-ink bg-yel">
                                CM
                              </span>
                            )}
                            {m.isClientManager && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-ink bg-dev-soft">
                                Client
                              </span>
                            )}
                          </Link>
                        ))}
                      </div>

                      {team.channelId && (
                        <Link
                          href={`/messages?channel=${team.channelId}`}
                          className="brut-btn brut-btn-sec brut-btn-sm w-full"
                        >
                          <MessageSquare size={15} /> Ouvrir #{team.slug}
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Nouvelle équipe permanente">
        <form onSubmit={handleCreateTeam} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Pôle *</label>
            <select className="brut-field" value={newPoleId} onChange={(e) => setNewPoleId(e.target.value)}>
              {poles.map((p) => (
                <option key={p.id} value={p.id}>
                  Pôle {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Nom de l’équipe *</label>
            <input
              required
              className="brut-field"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ex. Mobile, Design UI..."
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Description</label>
            <textarea
              rows={2}
              className="brut-field !py-2"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="brut-btn brut-btn-sec">
              Annuler
            </button>
            <button type="submit" className="brut-btn">
              Créer
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
