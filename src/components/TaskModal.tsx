"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Modal } from "./Brand";
import { useAuth } from "./AuthContext";
import { getProjectLeadLabel } from "@/lib/utils";

interface MemberOption {
  id: string;
  fullName: string;
}

interface ProjectOption {
  id: string;
  name: string;
  category?: string;
  status?: string;
  lead?: MemberOption | null;
  members?: { userId?: string; projectRole?: string; user: MemberOption }[];
}

function extractProjectMembers(project?: ProjectOption | null): MemberOption[] {
  if (!project) return [];
  const seen = new Set<string>();
  const list: MemberOption[] = [];
  if (project.lead && !seen.has(project.lead.id)) {
    seen.add(project.lead.id);
    list.push({ id: project.lead.id, fullName: project.lead.fullName });
  }
  for (const m of project.members || []) {
    if (m?.user && !seen.has(m.user.id)) {
      seen.add(m.user.id);
      list.push({ id: m.user.id, fullName: m.user.fullName });
    }
  }
  return list;
}

function canUserAssignInProject(project: ProjectOption | null, userId?: string): boolean {
  if (!project || !userId || project.status === "CLOTURE") return false;
  if (project.lead?.id === userId) return true;
  return (project.members || []).some(
    (m) =>
      (m.user?.id === userId || m.userId === userId) &&
      (m.projectRole === "SCRUM_MASTER" ||
        m.projectRole === "CHEF_VIDEO" ||
        m.projectRole === "RESPONSABLE")
  );
}

export function TaskModal({
  open,
  onClose,
  onCreated,
  defaultProjectId,
  defaultStatus = "A_FAIRE",
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  defaultProjectId?: string;
  defaultStatus?: string;
}) {
  const { user, toast } = useAuth();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState(defaultProjectId || "");
  const [assigneeId, setAssigneeId] = useState(user?.id || "");
  const [priority, setPriority] = useState("MOYENNE");
  const [status, setStatus] = useState(defaultStatus);
  const [dueDate, setDueDate] = useState("");
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProjectId(defaultProjectId || "");
    setStatus(defaultStatus);
    setAssigneeId(user?.id || "");
    fetch("/api/projects")
      .then((r) => (r.ok ? r.json() : { projects: [] }))
      .then((pData) => {
        const loadedProjects: ProjectOption[] = pData.projects || [];
        setProjects(loadedProjects);
        const nextProjId = defaultProjectId || loadedProjects[0]?.id || "";
        setProjectId(nextProjId);
        if (nextProjId) {
          const proj = loadedProjects.find((p) => p.id === nextProjId) || null;
          const allowed = extractProjectMembers(proj);
          if (user?.id && allowed.some((m) => m.id === user.id)) {
            setAssigneeId(user.id);
          } else {
            setAssigneeId("");
          }
        } else {
          setAssigneeId(user?.id || "");
        }
      });
  }, [open, defaultProjectId, defaultStatus, user?.id]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === projectId) || null,
    [projects, projectId]
  );

  const canAssignOthers = useMemo(
    () => canUserAssignInProject(selectedProject, user?.id),
    [selectedProject, user?.id]
  );

  const availableMembers = useMemo(() => {
    if (canAssignOthers) {
      return extractProjectMembers(selectedProject);
    }
    if (!user) return [];
    if (selectedProject) {
      const projMembers = extractProjectMembers(selectedProject);
      if (!projMembers.some((m) => m.id === user.id)) return [];
    }
    return [{ id: user.id, fullName: user.fullName }];
  }, [canAssignOthers, selectedProject, user]);

  function handleProjectChange(nextProjectId: string) {
    setProjectId(nextProjectId);
    if (!nextProjectId) {
      setAssigneeId(user?.id || "");
      return;
    }
    const nextProj = projects.find((p) => p.id === nextProjectId) || null;
    const allowed = extractProjectMembers(nextProj);
    const sm = canUserAssignInProject(nextProj, user?.id);
    if (sm) {
      if (assigneeId && !allowed.some((m) => m.id === assigneeId)) {
        setAssigneeId(user?.id && allowed.some((m) => m.id === user.id) ? user.id : "");
      }
    } else {
      setAssigneeId(user?.id && allowed.some((m) => m.id === user.id) ? user.id : "");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          projectId: projectId || null,
          assigneeId: assigneeId || null,
          priority,
          status,
          dueDate: dueDate || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Erreur lors de la création.", "error");
        return;
      }
      toast("Tâche créée avec succès !");
      setTitle("");
      setDescription("");
      setDueDate("");
      onCreated();
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Nouvelle tâche" subtitle="Ajoutez une action concrète.">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-bold mb-1">Titre *</label>
          <input
            required
            className="brut-field"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex. Intégrer la maquette de l’annuaire"
          />
        </div>

        <div>
          <label className="block text-sm font-bold mb-1">Description</label>
          <textarea
            rows={3}
            className="brut-field !py-2.5"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Détails, critères de validation, liens utiles..."
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-bold mb-1">Projet</label>
            <select
              className="brut-field"
              value={projectId}
              onChange={(e) => handleProjectChange(e.target.value)}
            >
              <option value="">Sans projet</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Responsable</label>
            <select
              className="brut-field"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
            >
              <option value="">Non assignée</option>
              {availableMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id === user?.id ? `${m.fullName} (moi)` : m.fullName}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-mute mt-1">
              {canAssignOthers
                ? "Seuls les intervenants de ce projet peuvent être assignés."
                : selectedProject
                ? `Seul le ${getProjectLeadLabel(selectedProject.category)} du projet peut assigner une tâche à un autre intervenant.`
                : "Seul le responsable du projet (Scrum Master / Chef de vidéo) peut assigner une tâche à un autre intervenant."}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-sm font-bold mb-1">Priorité</label>
            <select className="brut-field" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="HAUTE">Haute</option>
              <option value="MOYENNE">Moyenne</option>
              <option value="BASSE">Basse</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Statut</label>
            <select className="brut-field" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="A_FAIRE">À faire</option>
              <option value="EN_COURS">En cours</option>
              <option value="EN_REVISION">En révision</option>
              <option value="TERMINEE">Terminée</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">Échéance</label>
            <input
              type="date"
              className="brut-field"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="brut-btn brut-btn-sec">
            Annuler
          </button>
          <button type="submit" disabled={submitting} className="brut-btn">
            {submitting ? "Création..." : "Créer la tâche"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
