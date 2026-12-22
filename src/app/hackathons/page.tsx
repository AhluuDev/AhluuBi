"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Trophy, Calendar, Users, ArrowRight } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { CardGridSkeleton, EmptyState, Modal } from "@/components/Brand";
import { getCached, setCached } from "@/lib/clientCache";
import { formatFullDate } from "@/lib/utils";

interface HackathonItem {
  id: string;
  name: string;
  theme: string;
  description: string;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  minTeamSize: number;
  maxTeamSize: number;
  status: string;
  _count: { teams: number; members: number };
}

export default function HackathonsPage() {
  const { user, toast } = useAuth();
  const cached = getCached<HackathonItem[]>("hackathons");
  const [hackathons, setHackathons] = useState<HackathonItem[]>(cached || []);
  const [loading, setLoading] = useState(!cached);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    theme: "",
    description: "",
    rules: "",
    officialUrl: "",
    startDate: "",
    endDate: "",
    registrationDeadline: "",
    minTeamSize: 2,
    maxTeamSize: 4,
  });

  const loadHackathons = useCallback(async () => {
    const res = await fetch("/api/hackathons", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const list = data.hackathons || [];
      setCached("hackathons", list);
      setHackathons(list);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadHackathons();
  }, [loadHackathons]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/hackathons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        minTeamSize: Number(form.minTeamSize),
        maxTeamSize: Number(form.maxTeamSize),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Erreur.", "error");
      return;
    }
    toast("Hackathon créé !");
    setCreateOpen(false);
    loadHackathons();
  }

  const canCreate = user?.role === "ADMIN" || user?.role === "COORDINATEUR";

  return (
    <AppShell>
      <div className="p-5 sm:p-8 max-w-[1160px] mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">
              Hackathons<span className="text-av">.</span>
            </h1>
            <p className="text-mute mt-0.5">
              Équipes temporaires libres, indépendantes des pôles et des rôles habituels.
            </p>
          </div>
          {canCreate && (
            <button type="button" onClick={() => setCreateOpen(true)} className="brut-btn">
              <Plus size={18} /> Nouvel événement
            </button>
          )}
        </div>

        {loading ? (
          <CardGridSkeleton count={4} cols="md:grid-cols-2" />
        ) : hackathons.length === 0 ? (
          <EmptyState
            title="Aucun hackathon programmé"
            description="Les admins et coordinateurs peuvent créer le prochain événement hackathon ici."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {hackathons.map((h) => (
              <Link
                key={h.id}
                href={`/hackathons/${h.id}`}
                className="brut-card brut-card-interactive p-6 flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="brut-tag brut-tag-yel">
                      <Trophy size={13} /> Hackathon
                    </span>
                    <span className="brut-tag bg-bg text-[11px]">{h.status}</span>
                  </div>
                  <h2 className="text-xl font-bold">{h.name}</h2>
                  <p className="text-sm font-semibold text-acc mt-1">{h.theme}</p>
                  <p className="text-sm text-mute mt-2 line-clamp-2">{h.description}</p>
                </div>

                <div className="pt-3 border-t border-line flex items-center justify-between gap-3 flex-wrap text-xs text-mute">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar size={14} /> {formatFullDate(h.startDate)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users size={14} /> {h._count.teams} équipe(s) · taille {h.minTeamSize}–{h.maxTeamSize}
                  </span>
                  <span className="inline-flex items-center gap-1 text-ink font-bold">
                    Ouvrir <ArrowRight size={14} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Créer un événement hackathon">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-bold mb-1">Nom *</label>
            <input required className="brut-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Thème *</label>
            <input required className="brut-field" value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value })} />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Description</label>
            <textarea rows={2} className="brut-field !py-2" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Règles</label>
            <textarea rows={2} className="brut-field !py-2" value={form.rules} onChange={(e) => setForm({ ...form, rules: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Début *</label>
              <input required type="date" className="brut-field" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Fin *</label>
              <input required type="date" className="brut-field" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Limite équipes *</label>
              <input required type="date" className="brut-field" value={form.registrationDeadline} onChange={(e) => setForm({ ...form, registrationDeadline: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Taille min</label>
              <input type="number" min={1} max={10} className="brut-field" value={form.minTeamSize} onChange={(e) => setForm({ ...form, minTeamSize: Number(e.target.value) })} />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Taille max</label>
              <input type="number" min={1} max={10} className="brut-field" value={form.maxTeamSize} onChange={(e) => setForm({ ...form, maxTeamSize: Number(e.target.value) })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="brut-btn brut-btn-sec">Annuler</button>
            <button type="submit" className="brut-btn">Créer</button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
