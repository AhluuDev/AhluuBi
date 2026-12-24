"use client";

import React, { useState } from "react";
import { Plus, X } from "lucide-react";

const DEV_SUGGESTIONS = [
  "Dev Frontend",
  "Dev Backend",
  "Dev Mobile",
  "UI/UX Designer",
  "DevOps",
  "QA / Test",
  "Data / IA",
  "Community Manager",
];

const AV_SUGGESTIONS = [
  "Monteur vidéo",
  "Cadreur",
  "Scénariste",
  "Graphiste",
  "Sound Designer",
  "Voix off",
  "Community Manager",
];

export function NeededProfilesInput({
  value,
  onChange,
  category = "DEVELOPPEMENT",
}: {
  value: string[];
  onChange: (next: string[]) => void;
  category?: string;
}) {
  const [draft, setDraft] = useState("");
  const suggestions = category === "AUDIOVISUEL" ? AV_SUGGESTIONS : DEV_SUGGESTIONS;

  function addProfile(raw: string) {
    const clean = raw.trim().slice(0, 60);
    if (!clean) return;
    if (value.length >= 20) return;
    if (value.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      setDraft("");
      return;
    }
    onChange([...value, clean]);
    setDraft("");
  }

  function removeProfile(label: string) {
    onChange(value.filter((p) => p !== label));
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          type="text"
          className="brut-field flex-1 min-w-0 !min-h-[40px]"
          value={draft}
          maxLength={60}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addProfile(draft);
            }
          }}
          placeholder="Ex. Développeur Mobile, UI/UX Designer..."
        />
        <button
          type="button"
          onClick={() => addProfile(draft)}
          className="brut-btn brut-btn-sec brut-btn-sm shrink-0"
        >
          <Plus size={14} /> Ajouter
        </button>
      </div>

      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((profile) => (
            <span
              key={profile}
              className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full border-2 border-ink bg-yel"
            >
              {profile}
              <button
                type="button"
                onClick={() => removeProfile(profile)}
                aria-label={`Retirer ${profile}`}
                className="hover:text-hi"
              >
                <X size={12} strokeWidth={2.6} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {suggestions
          .filter((s) => !value.some((v) => v.toLowerCase() === s.toLowerCase()))
          .map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => addProfile(s)}
              className="text-[11px] font-semibold px-2 py-0.5 rounded-full border border-line bg-bg hover:border-ink hover:bg-tint transition-colors"
            >
              + {s}
            </button>
          ))}
      </div>
    </div>
  );
}
