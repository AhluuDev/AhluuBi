"use client";

import React from "react";
import { Flag, X } from "lucide-react";
import { getInitials, PROJECT_CATEGORY_LABELS, TASK_PRIORITY_LABELS } from "@/lib/utils";

export function AhluuLogo({ size = 38 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 36 36"
      width={size}
      height={size}
      style={{ flex: "none", display: "block" }}
      aria-hidden="true"
    >
      <polygon points="18,1.5 33,10 33,26 18,34.5 3,26 3,10" fill="#14120F" />
      <polyline
        points="10.5,27 18,8.5 25.5,27"
        fill="none"
        stroke="#fff"
        strokeWidth="3.6"
        strokeLinejoin="miter"
      />
      <polygon points="15.6,19.5 22.2,23.2 15.6,27" fill="#FF6A1A" />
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
      {url ? (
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
  if (!open) return null;
  return (
    <div
      className="brut-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="brut-modal" style={{ maxWidth }}>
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
    </div>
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
    <div className="brut-card-flat p-8 text-center bg-white">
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
