"use client";

import React, { useEffect, useState } from "react";
import { Save, Shuffle, Sparkles, Type } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthContext";
import { AVATAR_PRESETS } from "@/components/AvatarPresets";
import { Avatar, CategoryTag } from "@/components/Brand";
import { PushToggleControl } from "@/components/PushNotifications";
import { AVATAR_COLORS, ROLE_LABELS } from "@/lib/utils";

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

  function randomizeAvatar() {
    const otherPresets = AVATAR_PRESETS.filter((p) => p.value !== avatarUrl);
    const pick =
      otherPresets[Math.floor(Math.random() * otherPresets.length)] || AVATAR_PRESETS[0];
    const brightColors = AVATAR_COLORS.filter((c) => c !== "#14120F");
    const col = brightColors[Math.floor(Math.random() * brightColors.length)] || "#FFC93C";
    setAvatarUrl(pick.value);
    setAvatarColor(col);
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
      <div className="p-5 sm:p-8 w-full space-y-6">
        <div>
          <h1 className="text-[28px] font-bold tracking-[-0.02em]">
            Mon profil<span className="text-av">.</span>
          </h1>
          <p className="text-mute mt-0.5">
            Ces informations apparaissent dans l’annuaire interne d’AhluuDev.
          </p>
        </div>

        <form onSubmit={handleSave} className="brut-card p-6 space-y-5">
          <div className="space-y-4 pb-4 border-b border-line">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-4 flex-wrap">
                <Avatar name={fullName || "?"} color={avatarColor} url={avatarUrl} size={76} />
                <div className="space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {(user?.poles && user.poles.length > 0
                      ? user.poles
                      : user?.pole
                      ? [user.pole]
                      : []
                    ).map((p) => (
                      <CategoryTag key={p.id} category={p.slug} />
                    ))}
                    <span className="brut-tag bg-bg">{ROLE_LABELS[user?.role || "MEMBRE"]}</span>
                    {user?.teams.map((t) => (
                      <span key={t.id} className="brut-tag bg-tint">{t.name}</span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-mute">Fond :</span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {AVATAR_COLORS.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setAvatarColor(col)}
                          className={`w-6 h-6 rounded-full border-2 transition-transform ${
                            avatarColor === col
                              ? "border-ink scale-115 shadow-brut-sm"
                              : "border-ink/40 hover:scale-105"
                          }`}
                          style={{ background: col }}
                          aria-label={`Couleur ${col}`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={randomizeAvatar}
                  className="brut-btn brut-btn-sec brut-btn-sm"
                >
                  <Shuffle size={14} /> Aléatoire
                </button>
                <button
                  type="button"
                  onClick={() => setAvatarUrl(null)}
                  className={`brut-btn brut-btn-sm ${
                    !avatarUrl ? "bg-yel" : "brut-btn-sec"
                  }`}
                >
                  <Type size={14} /> Initiales
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-sm font-bold">
                <Sparkles size={15} className="text-av" />
                <span>Choisir un avatar stylé</span>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2.5">
                {AVATAR_PRESETS.map((preset) => {
                  const selected = avatarUrl === preset.value;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setAvatarUrl(preset.value)}
                      className={`group flex flex-col items-center gap-1.5 p-2 rounded-2xl border-2 transition-all ${
                        selected
                          ? "border-ink bg-yel/65 shadow-brut-sm -translate-y-0.5"
                          : "border-line bg-bg hover:border-ink hover:bg-white"
                      }`}
                    >
                      <Avatar
                        name={preset.label}
                        color={avatarColor}
                        url={preset.value}
                        size={44}
                      />
                      <span className="text-[11px] font-bold leading-none truncate max-w-full">
                        {preset.label}
                      </span>
                    </button>
                  );
                })}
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

        <PushToggleControl />
      </div>
    </AppShell>
  );
}
