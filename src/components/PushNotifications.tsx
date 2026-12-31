"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BellRing, BellOff, Send, X } from "lucide-react";
import { useAuth } from "@/components/AuthContext";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

type PushStatus =
  | "loading"
  | "unsupported"
  | "ios-needs-install"
  | "unconfigured"
  | "denied"
  | "inactive"
  | "active";

export function usePushNotifications() {
  const { user, toast } = useAuth();
  const [status, setStatus] = useState<PushStatus>("loading");
  const [busy, setBusy] = useState(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);

  const checkState = useCallback(async () => {
    if (!user?.id || typeof window === "undefined") return;

    const ua = navigator.userAgent || "";
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

    if (isIOS && !isStandalone) {
      setStatus("ios-needs-install");
      return;
    }

    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setStatus("unsupported");
      return;
    }

    try {
      const res = await fetch("/api/push/subscribe", { cache: "no-store" });
      if (!res.ok) {
        setStatus("unconfigured");
        return;
      }
      const data = await res.json();
      if (!data.configured || !data.publicKey) {
        setStatus("unconfigured");
        return;
      }
      setPublicKey(data.publicKey);

      if (Notification.permission === "denied") {
        setStatus("denied");
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      const existing = await reg.pushManager.getSubscription();
      if (existing && Notification.permission === "granted") {
        // Ensure server DB stays synced with this browser's active subscription
        if (!data.subscribed) {
          const json = existing.toJSON();
          if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
            await fetch("/api/push/subscribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                endpoint: json.endpoint,
                keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
              }),
            });
          }
        }
        setStatus("active");
      } else {
        setStatus("inactive");
      }
    } catch {
      setStatus("inactive");
    }
  }, [user?.id]);

  useEffect(() => {
    checkState();
  }, [checkState]);

  const enable = useCallback(async () => {
    if (busy || !publicKey) return;
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setStatus(perm === "denied" ? "denied" : "inactive");
        toast(
          perm === "denied"
            ? "Notifications bloquées dans les paramètres de votre navigateur."
            : "Autorisation annulée.",
          "error"
        );
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        toast("Impossible d'activer les notifications sur ce navigateur.", "error");
        return;
      }

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          sendTest: true,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast(d.error || "Erreur d'activation des notifications.", "error");
        return;
      }

      setStatus("active");
      toast("Notifications activées sur cet appareil !");
    } catch {
      toast("Impossible d'activer les notifications sur cet appareil.", "error");
    } finally {
      setBusy(false);
    }
  }, [busy, publicKey, toast]);

  const disable = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      const endpoint = sub?.endpoint;
      if (sub) {
        await sub.unsubscribe().catch(() => {});
      }
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(endpoint ? { endpoint } : {}),
      });
      setStatus("inactive");
      toast("Notifications désactivées sur cet appareil.");
    } finally {
      setBusy(false);
    }
  }, [busy, toast]);

  const sendTest = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ testOnly: true }),
      });
      if (res.ok) {
        toast("Notification de test envoyée !");
      } else {
        toast("Échec de l'envoi du test.", "error");
      }
    } finally {
      setBusy(false);
    }
  }, [busy, toast]);

  return { status, busy, enable, disable, sendTest };
}

export async function unsubscribeCurrentDevicePush(): Promise<void> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    const endpoint = sub.endpoint;
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint }),
    }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  } catch {
    // ignore cleanup errors on logout
  }
}

export function PushBanner() {
  const { status, busy, enable } = usePushNotifications();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || status === "loading" || status === "active" || status === "unconfigured" || status === "unsupported") {
    return null;
  }

  return (
    <div className="mx-3 mt-3 mb-0 sm:mx-5 px-3.5 py-2.5 rounded-xl border-2 border-ink bg-yel/90 shadow-brut-sm flex items-center justify-between gap-3 flex-wrap">
      <div className="flex items-center gap-2.5 min-w-0 text-xs sm:text-sm">
        <BellRing size={17} className="shrink-0" />
        {status === "ios-needs-install" ? (
          <p className="font-semibold">
            Sur iPhone/iPad : appuyez sur <b>Partager</b> → <b>« Sur l’écran d’accueil »</b>, puis ouvrez Ahluu Bi pour recevoir les notifications.
          </p>
        ) : status === "denied" ? (
          <p className="font-semibold">
            Notifications bloquées dans votre navigateur. Réactivez-les via l’icône cadenas de la barre d’adresse.
          </p>
        ) : (
          <p className="font-semibold">
            Recevez vos nouveaux messages en notification même quand le site est fermé.
          </p>
        )}
      </div>
      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
        {status === "inactive" && (
          <button
            type="button"
            disabled={busy}
            onClick={enable}
            className="brut-btn brut-btn-sm !bg-ink !text-white"
          >
            <BellRing size={14} />
            {busy ? "Activation..." : "Activer"}
          </button>
        )}
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Masquer"
          className="p-1.5 rounded-lg hover:bg-black/10"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

export function PushToggleControl({ compact = false }: { compact?: boolean }) {
  const { status, busy, enable, disable, sendTest } = usePushNotifications();

  if (status === "loading" || status === "unconfigured" || status === "unsupported") {
    return null;
  }

  if (compact) {
    if (status === "ios-needs-install" || status === "denied") {
      return (
        <button
          type="button"
          disabled
          title={
            status === "ios-needs-install"
              ? "Ajoutez le site à l'écran d'accueil sur iOS pour activer les notifications"
              : "Notifications bloquées dans le navigateur"
          }
          className="p-1.5 rounded-lg border-2 border-ink/40 bg-bg text-mute opacity-70"
        >
          <BellOff size={15} />
        </button>
      );
    }
    return (
      <button
        type="button"
        disabled={busy}
        onClick={status === "active" ? disable : enable}
        title={
          status === "active"
            ? "Notifications push activées (cliquer pour désactiver)"
            : "Activer les notifications push"
        }
        className={`p-1.5 rounded-lg border-2 border-ink transition-colors ${
          status === "active" ? "bg-[#D9FBE5] hover:bg-tint" : "bg-bg hover:bg-yel"
        }`}
      >
        {status === "active" ? <BellRing size={15} /> : <BellOff size={15} />}
      </button>
    );
  }

  return (
    <div className="brut-card-flat bg-bg p-4 flex items-center justify-between gap-3 flex-wrap">
      <div className="flex items-start gap-3 min-w-0">
        <span
          className={`p-2 rounded-xl border-2 border-ink shrink-0 ${
            status === "active" ? "bg-[#D9FBE5]" : "bg-yel"
          }`}
        >
          {status === "active" ? <BellRing size={18} /> : <BellOff size={18} />}
        </span>
        <div className="min-w-0">
          <p className="font-bold text-sm">
            Notifications push sur cet appareil{" "}
            {status === "active" && (
              <span className="ml-1 text-[11px] px-2 py-0.5 rounded-full bg-[#D9FBE5] border border-ink">
                Activées
              </span>
            )}
          </p>
          <p className="text-xs text-mute mt-0.5">
            {status === "ios-needs-install"
              ? "Sur iPhone/iPad, utilisez Partager → « Sur l’écran d’accueil » puis ouvrez l’icône Ahluu Bi."
              : status === "denied"
              ? "Autorisation refusée dans le navigateur. Autorisez les notifications dans les réglages du site."
              : status === "active"
              ? "Vous recevez vos messages privés, groupes et alertes même lorsque l’onglet est fermé."
              : "Activez les notifications du navigateur / téléphone pour ne rater aucun message."}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {status === "active" && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={sendTest}
              className="brut-btn brut-btn-sec brut-btn-sm"
            >
              <Send size={13} /> Tester
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={disable}
              className="brut-btn brut-btn-sec brut-btn-sm"
            >
              Désactiver
            </button>
          </>
        )}
        {status === "inactive" && (
          <button
            type="button"
            disabled={busy}
            onClick={enable}
            className="brut-btn brut-btn-sm"
          >
            <BellRing size={14} /> {busy ? "Activation..." : "Activer"}
          </button>
        )}
      </div>
    </div>
  );
}
