"use client";

import React from "react";
import { BarChart3, TrendingUp, TrendingDown, Award } from "lucide-react";
import type { FollowerStatsPayload } from "@/lib/socialSnapshots";
import { SOCIAL_PLATFORM_LABELS } from "@/lib/utils";

const PLATFORM_BAR_COLORS: Record<string, string> = {
  INSTAGRAM: "#EC4899",
  YOUTUBE: "#EF4444",
  TIKTOK: "#141414",
  GITHUB: "#334155",
  LINKEDIN: "#2563EB",
  FACEBOOK: "#1D4ED8",
  X_TWITTER: "#525252",
};

function formatShortDate(isoDay: string): string {
  const parts = isoDay.split("-");
  if (parts.length !== 3) return isoDay;
  return `${parts[2]}/${parts[1]}`;
}

export function FollowerStatsPanel({
  followerStats,
  totalFollowers,
}: {
  followerStats: FollowerStatsPayload;
  totalFollowers: number;
}) {
  const { breakdown, history, totalDelta, topAccount } = followerStats;
  if (!breakdown.length) return null;

  const maxFollowers = Math.max(...breakdown.map((b) => b.followersCount), 1);

  // SVG coordinates for evolution line
  const svgW = 420;
  const svgH = 150;
  const padX = 16;
  const padY = 18;
  const innerW = svgW - padX * 2;
  const innerH = svgH - padY * 2;

  const values = history.map((h) => h.total);
  const minVal = values.length ? Math.min(...values) : 0;
  const maxVal = values.length ? Math.max(...values) : 1;
  const range = Math.max(maxVal - minVal, 1);

  const coords = history.map((pt, idx) => {
    const x =
      history.length === 1 ? svgW / 2 : padX + (idx / (history.length - 1)) * innerW;
    const y = padY + innerH - ((pt.total - minVal) / range) * innerH;
    return { ...pt, x, y };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x},${c.y}`).join(" ");
  const areaPath =
    coords.length >= 2
      ? `${linePath} L${coords[coords.length - 1].x},${svgH - padY} L${coords[0].x},${svgH - padY} Z`
      : "";

  return (
    <section className="brut-card p-5 space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg border-2 border-ink bg-yel flex items-center justify-center">
            <BarChart3 size={17} />
          </span>
          <div>
            <h2 className="text-lg font-bold leading-tight">Statistiques des abonnés</h2>
            <p className="text-xs text-mute">
              Répartition par réseau et évolution réelle enregistrée.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="brut-tag bg-bg text-xs">
            Total : <strong>{totalFollowers.toLocaleString("fr-FR")}</strong>
          </span>
          {totalDelta !== null && (
            <span
              className={`brut-tag text-xs inline-flex items-center gap-1 ${
                totalDelta > 0
                  ? "bg-[#DFF8EC]"
                  : totalDelta < 0
                  ? "bg-[#FFD6E5]"
                  : "bg-bg"
              }`}
            >
              {totalDelta > 0 ? (
                <TrendingUp size={12} />
              ) : totalDelta < 0 ? (
                <TrendingDown size={12} />
              ) : null}
              {totalDelta > 0 ? `+${totalDelta.toLocaleString("fr-FR")}` : totalDelta.toLocaleString("fr-FR")}
            </span>
          )}
          {topAccount && (
            <span className="brut-tag bg-tint text-xs inline-flex items-center gap-1">
              <Award size={12} />
              {SOCIAL_PLATFORM_LABELS[topAccount.platform] || topAccount.platform} · {topAccount.displayName}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Breakdown bars */}
        <div className="space-y-3">
          <p className="text-xs font-bold uppercase text-mute">Répartition par compte</p>
          <div className="space-y-3">
            {breakdown.map((item) => {
              const barPct =
                item.followersCount > 0
                  ? Math.max(4, Math.round((item.followersCount / maxFollowers) * 100))
                  : 0;
              const color = PLATFORM_BAR_COLORS[item.platform] || "#3B82F6";
              return (
                <div key={item.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-ink shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <span className="font-bold truncate">{item.displayName}</span>
                      <span className="text-mute shrink-0">
                        {SOCIAL_PLATFORM_LABELS[item.platform] || item.platform}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.delta !== null && item.delta !== 0 && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border border-ink ${
                            item.delta > 0 ? "bg-[#DFF8EC]" : "bg-[#FFD6E5]"
                          }`}
                        >
                          {item.delta > 0 ? `+${item.delta}` : item.delta}
                        </span>
                      )}
                      <span className="font-bold">{item.followersCount.toLocaleString("fr-FR")}</span>
                      <span className="text-mute w-9 text-right">{item.sharePct} %</span>
                    </div>
                  </div>
                  <div className="h-3 rounded-full border-2 border-ink bg-bg overflow-hidden">
                    <div
                      className="h-full transition-[width] duration-300"
                      style={{ width: `${barPct}%`, backgroundColor: color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Evolution chart */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase text-mute">Évolution globale</p>
            {history.length >= 2 && (
              <span className="text-[11px] font-semibold text-mute">
                {formatShortDate(history[0].date)} → {formatShortDate(history[history.length - 1].date)}
              </span>
            )}
          </div>

          {history.length < 2 ? (
            <div className="rounded-xl border-2 border-dashed border-ink bg-bg p-5 text-center space-y-1 min-h-[150px] flex flex-col items-center justify-center">
              <p className="text-sm font-bold">
                {totalFollowers.toLocaleString("fr-FR")} abonné{totalFollowers > 1 ? "s" : ""} enregistré{totalFollowers > 1 ? "s" : ""}
              </p>
              <p className="text-xs text-mute max-w-xs">
                Mets à jour le compteur d’un compte au fil des jours pour tracer automatiquement la courbe de progression.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border-2 border-ink bg-bg p-3 space-y-1">
              <div className="flex justify-between text-[10px] font-bold text-mute px-1">
                <span>Max : {maxVal.toLocaleString("fr-FR")}</span>
                <span>Min : {minVal.toLocaleString("fr-FR")}</span>
              </div>
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-[140px] overflow-visible"
                role="img"
                aria-label="Courbe d'évolution des abonnés"
              >
                {/* Horizontal subtle grid lines */}
                <line
                  x1={padX}
                  y1={padY}
                  x2={svgW - padX}
                  y2={padY}
                  stroke="#141414"
                  strokeOpacity={0.12}
                  strokeDasharray="4 4"
                />
                <line
                  x1={padX}
                  y1={svgH - padY}
                  x2={svgW - padX}
                  y2={svgH - padY}
                  stroke="#141414"
                  strokeOpacity={0.2}
                />
                {areaPath && <path d={areaPath} fill="#3B82F6" fillOpacity={0.16} />}
                <path
                  d={linePath}
                  fill="none"
                  stroke="#141414"
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {coords.map((c) => (
                  <g key={c.date}>
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={5}
                      fill="#FFC93C"
                      stroke="#141414"
                      strokeWidth={2}
                    >
                      <title>{`${formatShortDate(c.date)} : ${c.total.toLocaleString("fr-FR")} abonnés`}</title>
                    </circle>
                  </g>
                ))}
              </svg>
              <div className="flex justify-between text-[10px] font-semibold text-mute px-1">
                <span>{formatShortDate(history[0].date)}</span>
                <span>{formatShortDate(history[history.length - 1].date)}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
