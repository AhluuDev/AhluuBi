"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const DURATION_MS = 3000;

export function SplashScreen({
  redirectTo = "/login",
  durationMs = DURATION_MS,
}: {
  redirectTo?: string;
  durationMs?: number;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setProgress(pct);
      if (elapsed < durationMs) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);

    const timer = setTimeout(() => {
      router.replace(redirectTo);
    }, durationMs);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
    };
  }, [router, redirectTo, durationMs]);

  return (
    <main
      aria-label="Chargement AhluDev"
      style={{
        minHeight: "100vh",
        width: "100%",
        background: "#FFF8F0",
        color: "#14120F",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        position: "relative",
        overflow: "hidden",
        fontFamily: "var(--font-inter), 'Inter', system-ui, sans-serif",
      }}
    >
      <style>{`
        @keyframes ahlu-pop {
          0% { transform: scale(0.9) translateY(12px); opacity: 0; }
          60% { transform: scale(1.02) translateY(-2px); opacity: 1; }
          100% { transform: scale(1) translateY(0); opacity: 1; }
        }
        .ahlu-splash-enter {
          animation: ahlu-pop 0.55s cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
        }
        @media (prefers-reduced-motion: reduce) {
          .ahlu-splash-enter {
            animation: none !important;
            opacity: 1 !important;
            transform: none !important;
          }
        }
      `}</style>

      {/* Geometric color accents matching Portfolio AhluDev palette */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: -60,
          left: -60,
          width: 220,
          height: 220,
          borderRadius: 48,
          background: "#FFC93C",
          border: "3px solid #14120F",
          transform: "rotate(-12deg)",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          bottom: -70,
          right: -50,
          width: 240,
          height: 240,
          borderRadius: 52,
          background: "#12B8A6",
          border: "3px solid #14120F",
          transform: "rotate(14deg)",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "18%",
          right: "8%",
          width: 56,
          height: 56,
          borderRadius: "50%",
          background: "#FF3D8B",
          border: "3px solid #14120F",
          boxShadow: "4px 4px 0 #14120F",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          bottom: "20%",
          left: "8%",
          width: 48,
          height: 48,
          borderRadius: 14,
          background: "#2D5BFF",
          border: "3px solid #14120F",
          boxShadow: "4px 4px 0 #14120F",
          transform: "rotate(12deg)",
        }}
      />

      {/* Logo + loading bar only */}
      <div
        className="ahlu-splash-enter"
        style={{
          position: "relative",
          zIndex: 5,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: 28,
          width: "100%",
          maxWidth: 680,
        }}
      >
        <div
          style={{
            width: "clamp(140px, 24vw, 190px)",
            aspectRatio: "1 / 1",
            background: "#2D5BFF",
            border: "3px solid #14120F",
            borderRadius: 32,
            boxShadow: "10px 10px 0 #14120F",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg
            width="72%"
            viewBox="0 0 120 120"
            role="img"
            aria-label="Logo AhluDev"
          >
            <polygon
              points="60,6 106,33 106,87 60,114 14,87 14,33"
              fill="#14120F"
            />
            <polyline
              points="30,88 60,28 90,88"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="9"
            />
            <polygon points="54,58 54,76 72,67" fill="#FF6B1A" />
          </svg>
        </div>

        <h1
          style={{
            margin: 0,
            fontFamily: "var(--font-space-grotesk), 'Space Grotesk', sans-serif",
            fontSize: "clamp(54px, 12vw, 122px)",
            lineHeight: 0.95,
            fontWeight: 700,
            letterSpacing: "-0.03em",
            color: "#14120F",
          }}
        >
          Ahlu<span style={{ color: "#FF6B1A" }}>Dev</span>
        </h1>

        <div
          role="progressbar"
          aria-label="Chargement"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          style={{
            width: "min(100%, 300px)",
            height: 16,
            borderRadius: 999,
            border: "3px solid #14120F",
            background: "#FFFFFF",
            overflow: "hidden",
            boxShadow: "4px 4px 0 #14120F",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${progress}%`,
              background: "#FF6B1A",
              transition: "width 40ms linear",
            }}
          />
        </div>
      </div>
    </main>
  );
}
