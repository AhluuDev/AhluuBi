"use client";

import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Flag, X } from "lucide-react";
import { getAvatarPreset } from "@/components/AvatarPresets";
import { getInitials, PROJECT_CATEGORY_LABELS, TASK_PRIORITY_LABELS } from "@/lib/utils";

export function AhluuLogo({
  size = 38,
  style,
}: {
  size?: number;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 36 36"
      width={size}
      height={size}
      style={{ flex: "none", display: "block", ...style }}
      aria-hidden="true"
    >
      <polygon points="19.82,2.55 32.29,9.75 32.29,24.15" fill="#14120F" />
      <polygon points="30.47,27.30 18.00,34.50 5.53,27.30" fill="#14120F" />
      <polygon points="3.71,24.15 3.71,9.75 16.18,2.55" fill="#14120F" />
      <polygon points="18.61,11.45 27.15,26.25 32.29,26.25 21.18,7.00" fill="#14120F" />
      <polygon points="23.37,21.80 6.28,21.80 3.71,26.25 25.94,26.25" fill="#14120F" />
      <polygon points="12.02,20.75 20.57,5.95 18.00,1.50 6.89,20.75" fill="#14120F" />
      <polygon points="16.6,15.4 21.1,18.0 16.6,20.6" fill="#FF6A1A" />
    </svg>
  );
}

export function Avatar({
  name,
  color = "#FFC93C",
  url,
  size = 28,
}: {
  name: string;
  color?: string;
  url?: string | null;
  size?: number;
}) {
  const isDarkBg = color === "#14120F" || color === "#2F5BFF" || color === "#C2104F";
  const preset = getAvatarPreset(url);
  return (
    <span
      className="brut-who"
      style={{
        width: size,
        height: size,
        background: color,
        color: isDarkBg ? "#FFFFFF" : "#14120F",
        fontSize: Math.max(10, Math.round(size * 0.38)),
      }}
      title={name}
    >
      {preset ? (
        preset.render()
      ) : url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={name} className="w-full h-full object-cover" />
      ) : (
        getInitials(name)
      )}
    </span>
  );
}

export function CategoryTag({ category }: { category: string }) {
  if (category === "AUDIOVISUEL" || category === "audiovisuel") {
    return (
      <span className="brut-tag brut-tag-av">
        <i className="brut-tag-dot" />
        Audiovisuel
      </span>
    );
  }
  if (category === "DEVELOPPEMENT" || category === "dev") {
    return (
      <span className="brut-tag brut-tag-dev">
        <i className="brut-tag-dot" />
        Développement
      </span>
    );
  }
  if (category === "CLIENT") {
    return (
      <span className="brut-tag brut-tag-yel">
        <i className="brut-tag-dot bg-ink" />
        Client
      </span>
    );
  }
  if (category === "COLLABORATION") {
    return (
      <span className="brut-tag bg-[#EBD9FF]">
        <i className="brut-tag-dot bg-[#6D28D9]" />
        Collaboration
      </span>
    );
  }
  return (
    <span className="brut-tag">
      <i className="brut-tag-dot bg-mute" />
      {PROJECT_CATEGORY_LABELS[category] || category}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  if (priority === "HAUTE") {
    return (
      <span className="inline-flex items-center gap-1 font-bold text-hi text-[13px]">
        <Flag size={15} strokeWidth={2.2} />
        Haute
      </span>
    );
  }
  return <span className="text-mute text-[13px]">{TASK_PRIORITY_LABELS[priority] || priority}</span>;
}

let openModalCount = 0;

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 580,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: number;
  children: React.ReactNode;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    openModalCount += 1;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = "";
      }
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div
      className="brut-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="brut-modal" style={{ maxWidth }} role="dialog" aria-modal="true">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-xl font-bold tracking-tight">{title}</h2>
            {subtitle && <p className="text-sm text-mute mt-1">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="brut-btn brut-btn-sec brut-btn-sm !px-2"
            aria-label="Fermer"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="brut-card-flat p-8 text-center bg-white page-enter">
      <h3 className="text-lg font-bold">{title}</h3>
      <p className="text-sm text-mute mt-1.5 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageLoader({ label = "Chargement..." }: { label?: string }) {
  return (
    <div className="flex items-center justify-center min-h-[260px]">
      <div className="inline-flex items-center gap-3 brut-card-flat px-5 py-3 bg-white font-semibold text-sm">
        <span className="w-3 h-3 rounded-full bg-av animate-pulse" />
        {label}
      </div>
    </div>
  );
}

export function SkeletonBlock({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton-shimmer rounded-xl ${className}`} />;
}

export function DashboardSkeleton() {
  return (
    <div className="w-full min-h-screen flex flex-wrap" aria-busy="true" aria-label="Chargement du tableau de bord">
      <div className="flex-[1_1_520px] min-w-0 px-5 sm:px-8 py-7 flex flex-col gap-7">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="space-y-2">
            <SkeletonBlock className="h-8 w-52" />
            <SkeletonBlock className="h-4 w-64" />
          </div>
          <div className="flex gap-3">
            <SkeletonBlock className="h-11 w-48" />
            <SkeletonBlock className="h-11 w-11" />
            <SkeletonBlock className="h-11 w-36" />
          </div>
        </div>
        <div className="space-y-3">
          <SkeletonBlock className="h-6 w-36" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-4 py-3 border-t border-line">
              <SkeletonBlock className="h-5 w-5 rounded-md" />
              <div className="flex-1 space-y-1.5">
                <SkeletonBlock className="h-4 w-2/3" />
                <SkeletonBlock className="h-3 w-1/3" />
              </div>
              <SkeletonBlock className="h-6 w-24 rounded-full" />
              <SkeletonBlock className="h-4 w-16" />
            </div>
          ))}
        </div>
        <div className="space-y-3">
          <SkeletonBlock className="h-6 w-40" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-4 py-3 border-t border-line">
              <div className="flex-1 space-y-1.5">
                <SkeletonBlock className="h-4 w-1/2" />
                <SkeletonBlock className="h-5 w-28 rounded-full" />
              </div>
              <SkeletonBlock className="h-3 w-28 rounded-full" />
              <SkeletonBlock className="h-4 w-12" />
            </div>
          ))}
        </div>
      </div>
      <aside className="w-full xl:w-[300px] xl:flex-[0_0_300px] border-t-2 xl:border-t-0 xl:border-l-2 border-ink px-6 py-7 flex flex-col gap-7">
        <SkeletonBlock className="h-32 w-full rounded-2xl border-2 border-ink" />
        <div className="space-y-3">
          <SkeletonBlock className="h-5 w-44" />
          <SkeletonBlock className="h-12 w-full" />
          <SkeletonBlock className="h-12 w-full" />
        </div>
        <div className="space-y-3">
          <SkeletonBlock className="h-5 w-32" />
          <SkeletonBlock className="h-10 w-full" />
          <SkeletonBlock className="h-10 w-full" />
        </div>
      </aside>
    </div>
  );
}

export function CardGridSkeleton({ count = 6, cols = "md:grid-cols-2 lg:grid-cols-3" }: { count?: number; cols?: string }) {
  return (
    <div className={`grid grid-cols-1 ${cols} gap-5`} aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="brut-card-flat p-5 bg-white space-y-4">
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-6 w-28 rounded-full" />
            <SkeletonBlock className="h-5 w-16 rounded-full" />
          </div>
          <div className="space-y-2">
            <SkeletonBlock className="h-5 w-3/4" />
            <SkeletonBlock className="h-3.5 w-full" />
            <SkeletonBlock className="h-3.5 w-5/6" />
          </div>
          <div className="pt-3 border-t border-line flex items-center justify-between">
            <SkeletonBlock className="h-6 w-24" />
            <SkeletonBlock className="h-4 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="brut-card-flat p-4 bg-white flex items-center gap-3.5">
          <SkeletonBlock className="h-10 w-10 rounded-xl flex-none" />
          <div className="flex-1 space-y-2">
            <SkeletonBlock className="h-4 w-1/2" />
            <SkeletonBlock className="h-3.5 w-3/4" />
          </div>
          <SkeletonBlock className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function KanbanSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start" aria-busy="true">
      {[0, 1, 2, 3].map((col) => (
        <div key={col} className="border-2 border-ink rounded-2xl bg-white p-3.5 min-h-[340px] space-y-3">
          <div className="flex items-center justify-between px-1">
            <SkeletonBlock className="h-5 w-28" />
            <SkeletonBlock className="h-5 w-6 rounded-full" />
          </div>
          {[0, 1].map((card) => (
            <div key={card} className="border-2 border-line rounded-xl bg-bg p-3 space-y-2.5">
              <SkeletonBlock className="h-4 w-4/5" />
              <SkeletonBlock className="h-5 w-24 rounded-full" />
              <div className="flex items-center justify-between pt-1">
                <SkeletonBlock className="h-6 w-6 rounded-full" />
                <SkeletonBlock className="h-3.5 w-14" />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
