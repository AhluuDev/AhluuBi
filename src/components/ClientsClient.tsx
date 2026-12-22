"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Search, Briefcase, Mail, Phone, Building2, FileText } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { CardGridSkeleton, Modal } from "@/components/Brand";
import { getCached, setCached, useDebouncedValue } from "@/lib/clientCache";
import { CLIENT_STATUS_LABELS, formatFullDate } from "@/lib/utils";

interface ClientSummary {
  id: string;
  name: string;
  company: string;
  email: string | null;
  phone: string | null;
  status: string;
  needs: string;
  assignedTo: { fullName: string } | null;
  projects: { id: string; name: string }[];
  _count: { interactions: number; documents: number; projects: number };
}

interface ClientDetail extends ClientSummary {
  address: string;
  notes: string;
  interactions: { id: string; type: string; summary: string; occurredAt: string; author: { fullName: string } }[];
  documents: { id: string; type: string; title: string; reference: string | null; amount: number; currency: string; status: string; issuedAt: string }[];
}

export function ClientsClient() {
  const { toast } = useAuth();
  const [statusFilter, setStatusFilter] = useState("");
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 220);
  const initialCache = getCached<ClientSummary[]>("clients:");
  const [clients, setClients] = useState<ClientSummary[]>(initialCache || []);
  const [loading, setLoading] = useState(!initialCache);
  const [denied, setDenied] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: "", company: "", email: "", phone: "", status: "PROSPECT", needs: "", notes: "" });

  const [selected, setSelected] = useState<ClientDetail | null>(null);
  const [interactionType, setInteractionType] = useState("APPEL");
  const [interactionSummary, setInteractionSummary] = useState("");
  const [docTitle, setDocTitle] = useState("");
  const [docType, setDocType] = useState("DEVIS");
  const [docAmount, setDocAmount] = useState("");

  const reqSeqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    const params = new URLSearchParams();
    if (statusFilter) params.set("status", statusFilter);
    if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
    const qs = params.toString();
    const cacheKey = `clients:${qs}`;
    const hit = getCached<ClientSummary[]>(cacheKey);
    if (hit) {
      setClients(hit);
      setLoading(false);
    }
    const res = await fetch(`/api/clients?${qs}`, { cache: "no-store" });
    if (seq !== reqSeqRef.current) return;
    if (res.status === 403) {
      setDenied(true);
      setLoading(false);
      return;
    }
    if (res.ok) {
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;
      const list = data.clients || [];
      setCached(cacheKey, list);
      setClients(list);
    }
    setLoading(false);
  }, [statusFilter, debouncedQ]);

  useEffect(() => {
    load();
  }, [load]);

  async function openDetail(id: string) {
    const res = await fetch(`/api/clients/${id}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setSelected(data.client);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Erreur.", "error");
      return;
    }
    toast("Fiche client créée !");
    setCreateOpen(false);
    setForm({ name: "", company: "", email: "", phone: "", status: "PROSPECT", needs: "", notes: "" });
    load();
  }

  async function addInteraction(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !interactionSummary.trim()) return;
    const res = await fetch(`/api/clients/${selected.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ addInteraction: { type: interactionType, summary: interactionSummary } }),
    });
    if (res.ok) {
      toast("Échange enregistré !");
      setInteractionSummary("");
      openDetail(selected.id);
    }
  }

  async function addDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !docTitle.trim()) return;
    const res = await fetch(`/api/clients/${selected.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ addDocument: { type: docType, title: docTitle, amount: Number(docAmount || 0) } }),
    });
    if (res.ok) {
      toast("Document ajouté !");
      setDocTitle("");
      setDocAmount("");
      openDetail(selected.id);
    }
  }

  async function updateStatus(status: string) {
    if (!selected) return;
    await fetch(`/api/clients/${selected.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    openDetail(selected.id);
    load();
  }

  if (loading) return <AppShell><div className="p-5 sm:p-8 max-w-[1200px] mx-auto"><CardGridSkeleton /></div></AppShell>;
  if (denied) {
    return (
      <AppShell>
        <div className="p-8 max-w-lg mx-auto">
          <div className="brut-card p-8 text-center space-y-2">
            <Briefcase size={32} className="mx-auto text-hi" />
            <h1 className="text-xl font-bold">Espace réservé</h1>
            <p className="text-sm text-mute">
              L’espace Clients est strictement réservé aux Chargés des clients autorisés.
            </p>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="p-5 sm:p-8 max-w-[1200px] mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <span className="brut-tag brut-tag-dev text-[11px] mb-1.5">Espace réservé</span>
            <h1 className="text-[28px] font-bold tracking-[-0.02em]">
              Clients<span className="text-av">.</span>
            </h1>
            <p className="text-mute mt-0.5">
              Suivi CRM des prospects, clients actifs, échanges, projets et devis/factures.
            </p>
          </div>
          <button type="button" onClick={() => setCreateOpen(true)} className="brut-btn">
            <Plus size={18} /> Nouveau client
          </button>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[220px] max-w-[340px]">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
            <input className="brut-field !pl-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un client..." />
          </div>
          {[
            { value: "", label: "Tous" },
            { value: "PROSPECT", label: "Prospects" },
            { value: "ACTIF", label: "Clients actifs" },
            { value: "ANCIEN", label: "Anciens" },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setStatusFilter(opt.value)}
              className={`px-3.5 py-2 rounded-full border-2 border-ink text-sm font-bold ${
                statusFilter === opt.value ? "bg-yel shadow-brut-sm" : "bg-white hover:bg-tint"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {clients.map((c) => (
            <div
              key={c.id}
              onClick={() => openDetail(c.id)}
              className="brut-card p-5 cursor-pointer space-y-3 hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform"
            >
              <div className="flex items-center justify-between">
                <span
                  className={`brut-tag text-[11px] ${
                    c.status === "ACTIF" ? "bg-yel" : c.status === "PROSPECT" ? "brut-tag-dev" : "bg-bg"
                  }`}
                >
                  {CLIENT_STATUS_LABELS[c.status] || c.status}
                </span>
                <span className="text-xs text-mute font-semibold">{c._count.projects} projet(s)</span>
              </div>
              <div>
                <h2 className="text-lg font-bold">{c.company || c.name}</h2>
                <p className="text-xs text-mute font-medium">{c.name}</p>
              </div>
              {c.needs && <p className="text-sm text-mute line-clamp-2">{c.needs}</p>}
              <div className="pt-2 border-t border-line flex items-center justify-between text-xs text-mute">
                <span>{c._count.interactions} échange(s)</span>
                <span>{c._count.documents} document(s)</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Create Client Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Nouvelle fiche client">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Nom du contact *</label>
              <input required className="brut-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Entreprise</label>
              <input className="brut-field" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">Email</label>
              <input type="email" className="brut-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Téléphone</label>
              <input className="brut-field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Statut</label>
            <select className="brut-field" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {Object.entries(CLIENT_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Demandes & besoins</label>
            <textarea rows={2} className="brut-field !py-2" value={form.needs} onChange={(e) => setForm({ ...form, needs: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="brut-btn brut-btn-sec">Annuler</button>
            <button type="submit" className="brut-btn">Créer</button>
          </div>
        </form>
      </Modal>

      {/* Client Detail Modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.company || selected?.name || ""}
        subtitle={selected ? `Contact : ${selected.name}` : ""}
        maxWidth={720}
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3 text-xs text-mute flex-wrap">
                {selected.email && <span className="inline-flex items-center gap-1"><Mail size={13} /> {selected.email}</span>}
                {selected.phone && <span className="inline-flex items-center gap-1"><Phone size={13} /> {selected.phone}</span>}
                {selected.company && <span className="inline-flex items-center gap-1"><Building2 size={13} /> {selected.company}</span>}
              </div>
              <select
                value={selected.status}
                onChange={(e) => updateStatus(e.target.value)}
                className="brut-field !w-auto !min-h-[36px] !text-xs font-bold"
              >
                {Object.entries(CLIENT_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>

            {selected.needs && (
              <div className="bg-white border-2 border-ink rounded-xl p-3.5 text-sm">
                <p className="text-xs font-bold uppercase text-mute mb-1">Besoins identifiés</p>
                {selected.needs}
              </div>
            )}

            {selected.projects.length > 0 && (
              <div>
                <p className="text-xs font-bold uppercase text-mute mb-1.5">Projets associés</p>
                <div className="flex flex-wrap gap-2">
                  {selected.projects.map((p) => (
                    <Link key={p.id} href={`/projects/${p.id}`} className="brut-tag brut-tag-yel hover:underline">
                      {p.name}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Interactions */}
            <div className="pt-3 border-t border-line space-y-2.5">
              <h3 className="font-bold text-sm">Historique des échanges ({selected.interactions.length})</h3>
              <div className="space-y-2 max-h-[160px] overflow-y-auto">
                {selected.interactions.map((inter) => (
                  <div key={inter.id} className="bg-white border border-line rounded-xl p-2.5 text-sm">
                    <p className="text-xs font-bold text-acc">
                      {inter.type} · {inter.author.fullName} · {formatFullDate(inter.occurredAt)}
                    </p>
                    <p className="mt-0.5">{inter.summary}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={addInteraction} className="flex gap-2 flex-wrap">
                <select className="brut-field !w-auto !min-h-[38px] !text-xs font-bold" value={interactionType} onChange={(e) => setInteractionType(e.target.value)}>
                  <option value="APPEL">Appel</option>
                  <option value="EMAIL">Email</option>
                  <option value="REUNION">Réunion</option>
                  <option value="MESSAGE">Message</option>
                  <option value="NOTE">Note</option>
                </select>
                <input className="brut-field flex-1 min-w-[180px] !min-h-[38px]" value={interactionSummary} onChange={(e) => setInteractionSummary(e.target.value)} placeholder="Résumé de l'échange..." />
                <button type="submit" className="brut-btn brut-btn-sm">Ajouter</button>
              </form>
            </div>

            {/* Commercial documents */}
            <div className="pt-3 border-t border-line space-y-2.5">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <FileText size={15} /> Suivi commercial ({selected.documents.length})
              </h3>
              <div className="space-y-1.5">
                {selected.documents.map((doc) => (
                  <div key={doc.id} className="flex items-center justify-between gap-2 bg-white border border-line rounded-xl px-3 py-2 text-xs">
                    <div>
                      <span className="font-bold">{doc.type}</span> — {doc.title}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{doc.amount.toLocaleString("fr-FR")} {doc.currency}</span>
                      <span className="brut-tag text-[10px] bg-bg">{doc.status}</span>
                    </div>
                  </div>
                ))}
              </div>
              <form onSubmit={addDoc} className="flex gap-2 flex-wrap">
                <select className="brut-field !w-auto !min-h-[38px] !text-xs font-bold" value={docType} onChange={(e) => setDocType(e.target.value)}>
                  <option value="PROPOSITION">Proposition</option>
                  <option value="DEVIS">Devis</option>
                  <option value="FACTURE">Facture</option>
                  <option value="PAIEMENT">Paiement</option>
                </select>
                <input className="brut-field flex-1 min-w-[160px] !min-h-[38px]" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="Titre du document..." />
                <input type="number" className="brut-field !w-[120px] !min-h-[38px]" value={docAmount} onChange={(e) => setDocAmount(e.target.value)} placeholder="Montant" />
                <button type="submit" className="brut-btn brut-btn-sm">Ajouter</button>
              </form>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
