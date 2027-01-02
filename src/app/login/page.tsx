"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, ArrowRight } from "lucide-react";
import { AhluuLogo } from "@/components/Brand";
import { useAuth } from "@/components/AuthContext";

export default function LoginPage() {
  const { refreshUser, toast } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail.includes("@")) {
      setError("Adresse email invalide.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Connexion impossible.");
        return;
      }
      await refreshUser();
      toast(`Bienvenue, ${data.user.fullName.split(" ")[0]} !`);
      const nextRoute =
        data.user.role === "EXTERNE" && data.user.guestHackathonId
          ? `/hackathons/${data.user.guestHackathonId}`
          : data.user.role === "EXTERNE" && data.user.guestProjectId
          ? `/projects/${data.user.guestProjectId}`
          : "/";
      router.replace(nextRoute);
      router.refresh();
    } catch {
      setError("Erreur réseau. Réessayez.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FFF8F0] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[940px] grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        {/* Brand column */}
        <div className="brut-announce p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3">
              <AhluuLogo size={46} />
              <div>
                <p className="brand text-2xl font-bold leading-none">Ahluu Bi</p>
                <p className="text-sm font-semibold text-ink/75 mt-1">Collectif AhluDev</p>
              </div>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mt-8 leading-[1.1]">
              Un espace unique pour organiser et collaborer<span className="text-[#FF6B1A]">.</span>
            </h1>
            <p className="mt-4 text-[15px] text-ink/85 leading-relaxed">
              Retrouvez les projets, le tableau Kanban, les équipes Développement et Audiovisuel,
              la messagerie interne et toutes les ressources du groupe au même endroit.
            </p>
          </div>
          <div className="mt-8 pt-4 border-t-2 border-ink/20 flex items-center gap-2 text-xs font-bold">
            <Lock size={14} />
            Plateforme privée · Accès réservé aux membres invités (@gmail.com)
          </div>
        </div>

        {/* Form column */}
        <div className="brut-card p-7 sm:p-8 flex flex-col justify-center">
          <h2 className="text-2xl font-bold tracking-tight">Connexion</h2>
          <p className="text-sm text-mute mt-1">
            Utilisez l’adresse Gmail enregistrée par l’administrateur.
          </p>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            {error && (
              <div className="border-2 border-ink bg-[#FFD6E5] text-[#8A0937] font-semibold text-sm rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="login-email" className="block text-sm font-bold mb-1">
                Adresse Gmail
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                className="brut-field"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="prenom@gmail.com"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-bold mb-1">
                Mot de passe
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                className="brut-field"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>

            <button type="submit" disabled={submitting} className="brut-btn w-full">
              {submitting ? "Connexion..." : "Se connecter"}
              <ArrowRight size={17} />
            </button>
          </form>

          <p className="text-xs text-mute mt-5 text-center leading-relaxed">
            Aucune inscription publique n’est autorisée. Demandez une invitation à l’administrateur
            du collectif pour recevoir votre lien par email.
          </p>
        </div>
      </div>
    </div>
  );
}
