"use client";

import React, { useState } from "react";
import { BarChart3 } from "lucide-react";
import type { FollowerStatsPayload } from "@/lib/socialSnapshots";
import { SOCIAL_PLATFORM_LABELS } from "@/lib/utils";

const PLATFORM_COLORS: Record<string, string> = {
  INSTAGRAM: "#EC4899",
  YOUTUBE: "#EF4444",
  TIKTOK: "#141414",
  GITHUB: "#334155",
  LINKEDIN: "#2563EB",
  FACEBOOK: "#1D4ED8",
  X_TWITTER: "#6B7280",
};

const PLATFORM_SHORT: Record<string, string> = {
  INSTAGRAM: "IG",
  YOUTUBE: "YT",
  TIKTOK: "TT",
  GITHUB: "GH",
  LINKEDIN: "LI",
  FACEBOOK: "FB",
  X_TWITTER: "X",
};

function formatShortDate(isoDay: string): string {
  const parts = isoDay.split("-");
  if (parts.length !== 3) return isoDay;
  return `${parts[2]}/${parts[1]}`;
}

export function FollowerStatsPanel({
  followerStats,
  totalFollowers,
  totalPosts,
}: {
  followerStats: FollowerStatsPayload;
  totalFollowers: number;
  totalPosts: number;
}) {
  const [metric, setMetric] = useState<"followers" | "posts">("followers");
  const { breakdown, history } = followerStats;
  if (!breakdown.length) return null;

  const isPosts = metric === "posts";
  const unitLabel = isPosts ? "publications" : "abonnés";
  const activeTotal = isPosts ? totalPosts : totalFollowers;
  const accentAreaColor = isPosts ? "#FF6B2C" : "#3B82F6";

  const items = breakdown
    .map((b) => ({
      ...b,
      value: isPosts ? b.postsCount : b.followersCount,
      pct: isPosts ? b.postsSharePct : b.sharePct,
    }))
    .sort((a, b) => b.value - a.value);

  // --- 1. Vertical Bar Chart (SVG) ---
  const barW = 360;
  const barH = 190;
  const barPad = { top: 20, right: 16, bottom: 36, left: 16 };
  const barInnerW = barW - barPad.left - barPad.right;
  const barInnerH = barH - barPad.top - barPad.bottom;
  const maxVal = Math.max(...items.map((b) => b.value), 1);
  const slotW = barInnerW / items.length;
  const colW = Math.min(54, Math.max(18, slotW * 0.58));

  // --- 2. Donut Chart (SVG) ---
  const donutSize = 180;
  const cx = donutSize / 2;
  const cy = donutSize / 2;
  const radius = 64;
  const strokeW = 28;
  const circumference = 2 * Math.PI * radius;
  const positiveItems = items.filter((b) => b.value > 0);
  let cumulativePct = 0;
  const donutSegments = positiveItems.map((item) => {
    const fraction = item.value / Math.max(activeTotal, 1);
    const dashLen = fraction * circumference;
    const dashOffset = -cumulativePct * circumference;
    cumulativePct += fraction;
    return {
      ...item,
      dashLen,
      dashOffset,
      color: PLATFORM_COLORS[item.platform] || "#3B82F6",
    };
  });

  // --- 3. Line / Area Evolution Chart (SVG) ---
  const lineW = 720;
  const lineH = 170;
  const lPad = { top: 20, right: 24, bottom: 30, left: 24 };
  const lInnerW = lineW - lPad.left - lPad.right;
  const lInnerH = lineH - lPad.top - lPad.bottom;

  const linePts = history.length
    ? history.map((h) => ({ date: h.date, val: isPosts ? h.postsTotal : h.total }))
    : [{ date: new Date().toISOString().slice(0, 10), val: activeTotal }];
  const lVals = linePts.map((p) => p.val);
  const lMin = Math.min(...lVals, 0);
  const lMax = Math.max(...lVals, 1);
  const lRange = Math.max(lMax - lMin, 1);

  const coords = linePts.map((pt, idx) => {
    const x =
      linePts.length === 1 ? lineW / 2 : lPad.left + (idx / (linePts.length - 1)) * lInnerW;
    const y = lPad.top + lInnerH - ((pt.val - lMin) / lRange) * lInnerH;
    return { ...pt, x, y };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x},${c.y}`).join(" ");
  const areaPath =
    coords.length >= 2
      ? `${linePath} L${coords[coords.length - 1].x},${lineH - lPad.bottom} L${coords[0].x},${lineH - lPad.bottom} Z`
      : "";

  return (
    <section className="brut-card p-5 space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg border-2 border-ink bg-yel flex items-center justify-center">
            <BarChart3 size={17} />
          </span>
          <h2 className="text-lg font-bold leading-tight">Statistiques</h2>
        </div>

        <div className="inline-flex rounded-xl border-2 border-ink bg-bg p-1 gap-1">
          <button
            type="button"
            onClick={() => setMetric("followers")}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
              metric === "followers"
                ? "bg-yel border-2 border-ink text-ink shadow-[2px_2px_0_#141414]"
                : "text-mute hover:text-ink border-2 border-transparent"
            }`}
          >
            Abonnés
          </button>
          <button
            type="button"
            onClick={() => setMetric("posts")}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
              metric === "posts"
                ? "bg-yel border-2 border-ink text-ink shadow-[2px_2px_0_#141414]"
                : "text-mute hover:text-ink border-2 border-transparent"
            }`}
          >
            Publications
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Bar chart */}
        <div className="rounded-xl border-2 border-ink bg-bg p-4 space-y-2">
          <p className="text-xs font-bold uppercase text-mute">
            {isPosts ? "Publications par réseau" : "Abonnés par réseau"}
          </p>
          <svg
            viewBox={`0 0 ${barW} ${barH}`}
            className="w-full h-[190px]"
            role="img"
            aria-label={`Graphique en barres des ${unitLabel} par réseau`}
          >
            {[0, 0.33, 0.66, 1].map((t) => {
              const y = barPad.top + barInnerH * (1 - t);
              return (
                <line
                  key={t}
                  x1={barPad.left}
                  y1={y}
                  x2={barW - barPad.right}
                  y2={y}
                  stroke="#141414"
                  strokeOpacity={t === 0 ? 0.4 : 0.12}
                  strokeWidth={t === 0 ? 2 : 1}
                  strokeDasharray={t === 0 ? undefined : "4 4"}
                />
              );
            })}

            {items.map((item, idx) => {
              const h =
                item.value > 0
                  ? Math.max(8, (item.value / maxVal) * barInnerH)
                  : 4;
              const x = barPad.left + idx * slotW + (slotW - colW) / 2;
              const y = barPad.top + barInnerH - h;
              const color = PLATFORM_COLORS[item.platform] || "#3B82F6";
              const label =
                PLATFORM_SHORT[item.platform] || item.displayName.slice(0, 3).toUpperCase();
              return (
                <g key={item.id}>
                  <title>{`${item.displayName} (${SOCIAL_PLATFORM_LABELS[item.platform] || item.platform}) : ${item.value.toLocaleString("fr-FR")} ${unitLabel}`}</title>
                  <rect
                    x={x + 3}
                    y={y + 3}
                    width={colW}
                    height={h}
                    rx={6}
                    fill="#141414"
                  />
                  <rect
                    x={x}
                    y={y}
                    width={colW}
                    height={h}
                    rx={6}
                    fill={item.value > 0 ? color : "#FFFFFF"}
                    stroke="#141414"
                    strokeWidth={2}
                  />
                  <text
                    x={x + colW / 2}
                    y={barH - 12}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={700}
                    fill="#141414"
                  >
                    {label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Donut chart */}
        <div className="rounded-xl border-2 border-ink bg-bg p-4 flex flex-col justify-between gap-3">
          <p className="text-xs font-bold uppercase text-mute">
            {isPosts ? "Répartition des publications" : "Répartition des abonnés"}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6 flex-1">
            <svg
              viewBox={`0 0 ${donutSize} ${donutSize}`}
              className="w-[164px] h-[164px] shrink-0"
              role="img"
              aria-label={`Graphique circulaire de répartition des ${unitLabel}`}
            >
              <circle
                cx={cx}
                cy={cy}
                r={radius + strokeW / 2}
                fill="#FFFFFF"
                stroke="#141414"
                strokeWidth={2.5}
              />
              {donutSegments.length === 0 ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke="#141414"
                  strokeOpacity={0.18}
                  strokeWidth={strokeW}
                  strokeDasharray="6 6"
                />
              ) : (
                <g transform={`rotate(-90 ${cx} ${cy})`}>
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.id}
                      cx={cx}
                      cy={cy}
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={strokeW}
                      strokeDasharray={`${seg.dashLen} ${circumference}`}
                      strokeDashoffset={seg.dashOffset}
                    >
                      <title>{`${seg.displayName} : ${seg.value.toLocaleString("fr-FR")} ${unitLabel} (${seg.pct} %)`}</title>
                    </circle>
                  ))}
                </g>
              )}
              <circle
                cx={cx}
                cy={cy}
                r={radius - strokeW / 2}
                fill="#F7F2E8"
                stroke="#141414"
                strokeWidth={2.5}
              />
            </svg>

            <div className="flex flex-col gap-2 min-w-[120px]">
              {items.map((item) => {
                const color = PLATFORM_COLORS[item.platform] || "#3B82F6";
                return (
                  <div key={item.id} className="flex items-center gap-2 text-xs font-bold">
                    <span
                      className="w-3.5 h-3.5 rounded-sm border-2 border-ink shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span className="truncate">{item.displayName}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Evolution line / area chart */}
      <div className="rounded-xl border-2 border-ink bg-bg p-4 space-y-2">
        <p className="text-xs font-bold uppercase text-mute">
          {isPosts ? "Évolution des publications" : "Évolution des abonnés"}
        </p>
        <svg
          viewBox={`0 0 ${lineW} ${lineH}`}
          className="w-full h-[165px]"
          role="img"
          aria-label={`Courbe d'évolution des ${unitLabel}`}
        >
          {[0, 0.33, 0.66, 1].map((t) => {
            const y = lPad.top + lInnerH * (1 - t);
            return (
              <line
                key={t}
                x1={lPad.left}
                y1={y}
                x2={lineW - lPad.right}
                y2={y}
                stroke="#141414"
                strokeOpacity={t === 0 ? 0.35 : 0.12}
                strokeWidth={t === 0 ? 2 : 1}
                strokeDasharray={t === 0 ? undefined : "4 4"}
              />
            );
          })}

          {areaPath && <path d={areaPath} fill={accentAreaColor} fillOpacity={0.2} />}

          {coords.length >= 2 && (
            <path
              d={linePath}
              fill="none"
              stroke="#141414"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {coords.map((c) => (
            <g key={c.date}>
              <title>{`${formatShortDate(c.date)} : ${c.val.toLocaleString("fr-FR")} ${unitLabel}`}</title>
              <circle
                cx={c.x}
                cy={c.y}
                r={6}
                fill="#FFC93C"
                stroke="#141414"
                strokeWidth={2.5}
              />
              <text
                x={c.x}
                y={lineH - 8}
                textAnchor="middle"
                fontSize={11}
                fontWeight={700}
                fill="#141414"
                fillOpacity={0.7}
              >
                {formatShortDate(c.date)}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </section>
  );
}
