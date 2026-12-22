"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Instant top progress bar triggered on internal link clicks and cleared when navigation completes.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trickleRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const safetyRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopTimers = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (trickleRef.current) clearInterval(trickleRef.current);
    if (safetyRef.current) clearTimeout(safetyRef.current);
    timerRef.current = null;
    trickleRef.current = null;
    safetyRef.current = null;
  };

  useEffect(() => {
    // Route finished loading
    stopTimers();
    if (!visible) return;
    setProgress(100);
    timerRef.current = setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 180);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || anchor.target === "_blank" || anchor.hasAttribute("download")) {
        return;
      }
      try {
        const url = new URL(anchor.href, window.location.href);
        if (url.origin !== window.location.origin) return;
        const nextPath = url.pathname + url.search;
        const currentPath = window.location.pathname + window.location.search;
        if (nextPath === currentPath) return;

        stopTimers();
        setVisible(true);
        setProgress(22);

        trickleRef.current = setInterval(() => {
          setProgress((prev) => (prev < 88 ? prev + Math.max(2, (90 - prev) * 0.14) : prev));
        }, 160);

        safetyRef.current = setTimeout(() => {
          stopTimers();
          setVisible(false);
          setProgress(0);
        }, 8000);
      } catch {
        // ignore invalid URLs
      }
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      stopTimers();
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 inset-x-0 z-[100] h-[3px] pointer-events-none bg-transparent"
    >
      <div
        className="h-full origin-left transition-[width,opacity] duration-150 ease-out"
        style={{
          width: `${progress}%`,
          background: "linear-gradient(90deg, #2A52F0 0%, #FF6A1A 65%, #FFC93C 100%)",
          boxShadow: "0 0 8px rgba(42, 82, 240, 0.35)",
        }}
      />
    </div>
  );
}
