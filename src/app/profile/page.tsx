"use client";

import React, { useEffect, useState } from "react";
import { Upload, Save } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { Avatar, CategoryTag } from "@/components/Brand";
import { AVATAR_COLORS, POLE_ROLE_LABELS, ROLE_LABELS } from "@/lib/utils";

export default function ProfilePage() {
  const { user, refreshUser, toast } = useAuth();
  const [fullName, setFullName] = useState("");
  const [pseudo, setPseudo] = useState("");
  const [bio, setBio] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [avatarColor, setAvatarColor] = useState("#FFC93C");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName);
    setPseudo(user.pseudo);
    setBio(user.bio || "");
    setSkillsText((user.skills || []).join(", "));
    setGithubUrl(user.githubUrl || "");
    setPortfolioUrl(user.portfolioUrl || "");
    setYoutubeUrl(user.youtubeUrl || "");
    setAvatarColor(user.avatarColor || "#FFC93C");
    setAvatarUrl(user.avatarUrl || null);
  }, [user]);

  async function uploadAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Erreur d'upload.", "error");
      return;
    }
    setAvatarUrl(data.file.url);
    toast("Photo chargée — cliquez sur Enregistrer.");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          pseudo,
          bio,
          skills: skillsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          githubUrl: githubUrl || null,
          portfolioUrl: portfolioUrl || null,
          youtubeUrl: youtubeUrl || null,
          avatarColor,
          avatarUrl,
          ...(newPassword ? { currentPassword, newPassword } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Erreur de mise à jour.", "error");
        return;
      }
      await refreshUser();
      setCurrentPassword("");
      setNewPassword("");
      toast("Profil enregistré !");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <div className="p-5 sm:p-8 max-w-[780px] mx-auto space-y-6">
        <div>
          <h1 className="text-[28px] font-bold tracking-[-0.02em]">
            Mon profil<span className="text-av">.</span>
          </h1>
          <p className="text-mute mt-0.5">
            Ces informations apparaissent dans l’annuaire interne d’AhluuDev.
          </p>
        </div>

        <form onSubmit={handleSave} className="brut-card p-6 space-y-5">
          <div className="flex items-center gap-4 flex-wrap">
            <Avatar name={fullName || "?"} color={avatarColor} url={avatarUrl} size={68} />
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                {(user?.poles && user.poles.length > 0
                  ? user.poles
                  : user?.pole
                  ? [user.pole]
                  : []
                ).map((p) => {
                  const roleKey = "poleRole" in p && typeof p.poleRole === "string" ? p.poleRole : null;
                  const pr = roleKey && roleKey !== "MEMBRE" ? POLE_ROLE_LABELS[roleKey] || roleKey : null;
                  return (
                    <span key={p.id} className="inline-flex items-center gap-1">
                      <CategoryTag category={p.slug} />
                      {pr && <span className="text-xs font-bold text-mute">{pr}</span>}
                    </span>
                  );
                })}
                <span className="brut-tag bg-bg">{ROLE_LABELS[user?.role || "MEMBRE"]}</span>
                {user?.teams.map((t) => (
                  <span key={t.id} className="brut-tag bg-tint">{t.name}</span>
                ))}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <label className="brut-btn brut-btn-sec brut-btn-sm cursor-pointer">
                  <Upload size={14} /> Changer la photo
                  <input type="file" accept="image/*" className="hidden" onChange={uploadAvatar} />
                </label>
                <div className="flex items-center gap-1.5">
                  {AVATAR_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => {
                        setAvatarUrl(null);
                        setAvatarColor(col);
                      }}
                      className={`w-6 h-6 rounded-full border-2 ${
                        avatarColor === col && !avatarUrl ? "border-ink scale-110" : "border-ink/40"
                      }`}
                      style={{ background: col }}
                      aria-label={`Couleur ${col}`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-1">Nom complet</label>
              <input className="brut-field" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Pseudo (@)</label>
              <input className="brut-field" value={pseudo} onChange={(e) => setPseudo(e.target.value)} />
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Présentation</label>
            <textarea rows={3} className="brut-field !py-2" value={bio} onChange={(e) => setBio(e.target.value)} />
          </div>

          <div>
            <label className="block text-sm font-bold mb-1">Compétences (séparées par des virgules)</label>
            <input className="brut-field" value={skillsText} onChange={(e) => setSkillsText(e.target.value)} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-bold mb-1">GitHub</label>
              <input type="url" className="brut-field" value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/..." />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Portfolio</label>
              <input type="url" className="brut-field" value={portfolioUrl} onChange={(e) => setPortfolioUrl(e.target.value)} placeholder="https://..." />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">YouTube</label>
              <input type="url" className="brut-field" value={youtubeUrl} onChange={(e) => setYoutubeUrl(e.target.value)} placeholder="https://youtube.com/..." />
            </div>
          </div>

          <div className="pt-4 border-t border-line space-y-3">
            <h2 className="font-bold text-sm">Changer de mot de passe (optionnel)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="password"
                className="brut-field"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Mot de passe actuel"
              />
              <input
                type="password"
                minLength={8}
                className="brut-field"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nouveau mot de passe (8+ car.)"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="brut-btn">
              <Save size={16} /> {saving ? "Enregistrement..." : "Enregistrer le profil"}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
