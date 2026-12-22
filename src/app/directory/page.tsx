"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, Github, Youtube, Globe, MessageSquare } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CardGridSkeleton, CategoryTag, Modal, PageLoader } from "@/components/Brand";
import { getCached, setCached, useDebouncedValue } from "@/lib/clientCache";
import { ROLE_LABELS } from "@/lib/utils";

interface DirectoryMember {
  id: string;
  fullName: string;
  pseudo: string;
  avatarColor: string;
  avatarUrl: string | null;
  bio: string;
  skills: string[];
  githubUrl: string | null;
  portfolioUrl: string | null;
  youtubeUrl: string | null;
  role: string;
  isCommunityManager: boolean;
  isClientManager: boolean;
  pole: { id: string; slug: string; name: string } | null;
  poles: { id: string; slug: string; name: string }[];
  teams: { id: string; name: string; slug: string }[];
  _count: { projectMemberships: number; assignedTasks: number };
}

function DirectoryContent() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [q, setQ] = useState(searchParams.get("q") || "");
  const debouncedQ = useDebouncedValue(q, 220);
  const [poleId, setPoleId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [transversal, setTransversal] = useState("");
  const initialKey = `directory:${searchParams.get("q") ? `q=${encodeURIComponent(searchParams.get("q")!.trim())}` : ""}`;
  const cachedMembers = getCached<DirectoryMember[]>(initialKey);
  const cachedPoles = getCached<{ id: string; name: string; slug: string; teams: { id: string; name: string }[] }[]>("teams");
  const [members, setMembers] = useState<DirectoryMember[]>(cachedMembers || []);
  const [poles, setPoles] = useState<{ id: string; name: string; slug: string; teams: { id: string; name: string }[] }[]>(cachedPoles || []);
  const [loading, setLoading] = useState(!cachedMembers);
  const [selected, setSelected] = useState<DirectoryMember | null>(null);

  const reqSeqRef = useRef(0);

  const loadDirectory = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    const params = new URLSearchParams();
    if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
    if (poleId) params.set("poleId", poleId);
    if (teamId) params.set("teamId", teamId);
    if (transversal) params.set("transversal", transversal);
    const qs = params.toString();
    const cacheKey = `directory:${qs}`;
    const hit = getCached<DirectoryMember[]>(cacheKey);
    if (hit) {
      setMembers(hit);
      setLoading(false);
    }
    const mRes = await fetch(`/api/members?${qs}`, { cache: "no-store" });
    if (seq !== reqSeqRef.current) return;
    if (mRes.ok) {
      const d = await mRes.json();
      if (seq !== reqSeqRef.current) return;
      const list = d.members || [];
      setCached(cacheKey, list);
      setMembers(list);
    }
    setLoading(false);
  }, [debouncedQ, poleId, teamId, transversal]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    fetch("/api/teams")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.poles) {
          setCached("teams", d.poles);
          setPoles(d.poles);
        }
      });
  }, []);

  async function startDm(targetUserId: string) {
    const res = await fetch("/api/channels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "DM", targetUserId }),
    });
    if (res.ok) {
      const data = await res.json();
      router.push(`/messages?channel=${data.channel.id}`);
    }
  }

  const allTeams = poles.flatMap((p) => p.teams);

  return (
    <div className="p-5 sm:p-8 max-w-[1200px] mx-auto space-y-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-[-0.02em]">
          Annuaire<span className="text-av">.</span>
        </h1>
        <p className="text-mute mt-0.5">
          Retrouvez les membres d’AhluuDev, leurs pôles, équipes, compétences et rôles.
        </p>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[220px] max-w-[340px]">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Nom, pseudo ou compétence (ex. montage)..."
            className="brut-field !pl-10"
          />
        </div>
        <select className="brut-field !w-auto" value={poleId} onChange={(e) => setPoleId(e.target.value)}>
          <option value="">Tous les pôles</option>
          {poles.map((p) => (
            <option key={p.id} value={p.id}>
              Pôle {p.name}
            </option>
          ))}
        </select>
        <select className="brut-field !w-auto" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
          <option value="">Toutes les équipes</option>
          {allTeams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select
          className="brut-field !w-auto"
          value={transversal}
          onChange={(e) => setTransversal(e.target.value)}
        >
          <option value="">Toutes fonctions</option>
          <option value="cm">Community Managers</option>
          <option value="client">Chargés des clients</option>
        </select>
      </div>

      {loading ? (
        <CardGridSkeleton />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {members.map((m) => (
            <div
              key={m.id}
              onClick={() => setSelected(m)}
              className="brut-card p-5 cursor-pointer flex flex-col gap-3.5 hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform"
            >
              <div className="flex items-center gap-3.5">
                <Avatar name={m.fullName} color={m.avatarColor} url={m.avatarUrl} size={48} />
                <div className="min-w-0">
                  <h2 className="font-bold text-lg leading-tight truncate">{m.fullName}</h2>
                  <p className="text-xs text-mute font-medium">
                    @{m.pseudo} · {ROLE_LABELS[m.role] || m.role}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(m.poles && m.poles.length > 0 ? m.poles : m.pole ? [m.pole] : []).map((p) => (
                  <CategoryTag key={p.id} category={p.slug} />
                ))}
                {m.teams.map((t) => (
                  <span key={t.id} className="brut-tag bg-bg text-[11px]">
                    {t.name}
                  </span>
                ))}
                {m.isCommunityManager && (
                  <span className="brut-tag brut-tag-yel text-[11px]">Community Manager</span>
                )}
                {m.isClientManager && (
                  <span className="brut-tag text-[11px] bg-tint">Chargé clients</span>
                )}
              </div>

              {m.bio && <p className="text-sm text-mute line-clamp-2">{m.bio}</p>}

              {m.skills.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-2 border-t border-line">
                  {m.skills.slice(0, 4).map((s) => (
                    <span
                      key={s}
                      className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-bg border border-line"
                    >
                      {s}
                    </span>
                  ))}
                  {m.skills.length > 4 && (
                    <span className="text-[11px] text-mute px-1">+{m.skills.length - 4}</span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Member detail modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.fullName || ""}
        subtitle={selected ? `@${selected.pseudo} · ${ROLE_LABELS[selected.role] || selected.role}` : ""}
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <Avatar name={selected.fullName} color={selected.avatarColor} url={selected.avatarUrl} size={64} />
              <div className="space-y-1.5">
                <div className="flex flex-wrap gap-1.5">
                  {(selected.poles && selected.poles.length > 0
                    ? selected.poles
                    : selected.pole
                    ? [selected.pole]
                    : []
                  ).map((p) => (
                    <CategoryTag key={p.id} category={p.slug} />
                  ))}
                  {selected.teams.map((t) => (
                    <span key={t.id} className="brut-tag bg-bg">
                      {t.name}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-mute">
                  {selected._count.projectMemberships} projets · {selected._count.assignedTasks} tâches
                </p>
              </div>
            </div>

            {selected.bio && (
              <p className="text-sm bg-white border-2 border-ink rounded-xl p-3.5">{selected.bio}</p>
            )}

            {selected.skills.length > 0 && (
              <div>
                <p className="text-xs font-bold uppercase text-mute mb-1.5">Compétences</p>
                <div className="flex flex-wrap gap-1.5">
                  {selected.skills.map((s) => (
                    <span key={s} className="brut-tag bg-tint">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-line">
              {selected.id !== user?.id && (
                <button
                  type="button"
                  onClick={() => startDm(selected.id)}
                  className="brut-btn brut-btn-sm"
                >
                  <MessageSquare size={15} /> Envoyer un message
                </button>
              )}
              {selected.githubUrl && (
                <a href={selected.githubUrl} target="_blank" rel="noreferrer" className="brut-btn brut-btn-sec brut-btn-sm">
                  <Github size={15} /> GitHub
                </a>
              )}
              {selected.youtubeUrl && (
                <a href={selected.youtubeUrl} target="_blank" rel="noreferrer" className="brut-btn brut-btn-sec brut-btn-sm">
                  <Youtube size={15} /> YouTube
                </a>
              )}
              {selected.portfolioUrl && (
                <a href={selected.portfolioUrl} target="_blank" rel="noreferrer" className="brut-btn brut-btn-sec brut-btn-sm">
                  <Globe size={15} /> Portfolio
                </a>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function DirectoryPage() {
  return (
    <AppShell>
      <Suspense fallback={<PageLoader />}>
        <DirectoryContent />
      </Suspense>
    </AppShell>
  );
}
