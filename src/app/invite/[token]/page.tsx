"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AhluuLogo, PageLoader } from "@/components/Brand";
import { useAuth } from "@/components/AuthContext";
import { ROLE_LABELS } from "@/lib/utils";

interface InviteInfo {
  email: string;
  fullName: string;
  role: string;
  project?: { id: string; name: string; category: string } | null;
  hackathon?: { id: string; name: string; theme: string } | null;
  hackathonTeam?: { id: string; name: string } | null;
  hackathonRole?: string | null;
  pole?: { name: string; color: string; softBg: string } | null;
  poles?: { id: string; name: string; color: string; softBg: string }[];
  teams: { id: string; name: string }[];
  isCommunityManager: boolean;
  isClientManager: boolean;
  suggestedPseudo: string;
}

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const router = useRouter();
  const { refreshUser, toast } = useAuth();

  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [error, setError] = useState("");
  const [pseudo, setPseudo] = useState("");
  const [password, setPassword] = useState("");
  const [bio, setBio] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch(`/api/invitations?token=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) {
          setError(data.error || "Invitation invalide ou expirée.");
        } else {
          setInvite(data.invitation);
          setPseudo(data.invitation.suggestedPseudo || "");
        }
      })
      .finally(() => setLoading(false));
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const skills = skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/invitations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, pseudo, password, bio, skills, githubUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Impossible de créer le compte.");
        return;
      }
      await refreshUser();
      toast(
        data.redirectTo?.startsWith("/hackathons/")
          ? "Bienvenue ! Vous avez désormais accès à ce hackathon."
          : data.redirectTo
          ? "Bienvenue ! Vous avez désormais accès à ce projet."
          : "Bienvenue dans Ahluu Bi !"
      );
      router.replace(data.redirectTo || "/");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <PageLoader label="Vérification de l'invitation..." />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-4">
      <div className="brut-card w-full max-w-[540px] p-7">
        <div className="flex items-center gap-3 mb-5">
          <AhluuLogo size={40} />
          <div>
            <p className="brand text-xl font-bold leading-none">Ahluu Bi</p>
            <p className="text-xs text-mute mt-1">Invitation privée AhluuDev</p>
          </div>
        </div>

        {!invite ? (
          <div className="p-4 rounded-xl border-2 border-ink bg-[#FFD6E5] text-[#8A0937] font-semibold">
            {error || "Ce lien d'invitation n'est plus valide."}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="brut-announce !shadow-brut-sm">
              <p className="font-bold text-base">Bienvenue, {invite.fullName} !</p>
              <p className="text-xs mt-1">
                Email : <b>{invite.email}</b> · Rôle : <b>{ROLE_LABELS[invite.role] || invite.role}</b>
              </p>
              {invite.role === "EXTERNE" && invite.hackathon ? (
                <p className="text-xs mt-0.5">
                  Hackathon : <b>{invite.hackathon.name}</b>
                  {invite.hackathonTeam ? (
                    <>
                      {" "}· Équipe : <b>{invite.hackathonTeam.name}</b>
                    </>
                  ) : null}{" "}
                  — accès limité uniquement à ce hackathon jusqu’à sa clôture.
                </p>
              ) : invite.role === "EXTERNE" && invite.project ? (
                <p className="text-xs mt-0.5">
                  Projet : <b>{invite.project.name}</b> — accès limité uniquement à ce projet jusqu’à sa clôture.
                </p>
              ) : (
                <p className="text-xs mt-0.5">
                  Pôle(s) :{" "}
                  <b>
                    {invite.poles && invite.poles.length > 0
                      ? invite.poles.map((p) => p.name).join(" & ")
                      : invite.pole?.name || "—"}
                  </b>{" "}
                  · Équipe(s) :{" "}
                  <b>{invite.teams.map((t) => t.name).join(", ") || "—"}</b>
                </p>
              )}
            </div>

            {error && (
              <div className="p-3 rounded-xl border-2 border-ink bg-[#FFD6E5] text-[#8A0937] text-sm font-semibold">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-bold mb-1">Pseudo (@) *</label>
                <input
                  required
                  className="brut-field"
                  value={pseudo}
                  onChange={(e) => setPseudo(e.target.value)}
                  placeholder="ex. prenom"
                />
              </div>
              <div>
                <label className="block text-sm font-bold mb-1">Mot de passe (8+ car.) *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  className="brut-field"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-bold mb-1">Présentation courte</label>
              <textarea
                rows={2}
                className="brut-field !py-2"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Votre spécialité, vos intérêts..."
              />
            </div>

            <div>
              <label className="block text-sm font-bold mb-1">Compétences (séparées par des virgules)</label>
              <input
                className="brut-field"
                value={skillsText}
                onChange={(e) => setSkillsText(e.target.value)}
                placeholder="React, TypeScript, Montage vidéo..."
              />
            </div>

            <div>
              <label className="block text-sm font-bold mb-1">Lien GitHub (optionnel)</label>
              <input
                type="url"
                className="brut-field"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/..."
              />
            </div>

            <button type="submit" disabled={submitting} className="brut-btn w-full">
              {submitting ? "Création du compte..." : "Activer mon compte Ahluu Bi"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
