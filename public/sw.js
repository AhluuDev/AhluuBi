// Ahluu Bi — Service Worker for Web Push Notifications

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {
    title: "Ahluu Bi",
    body: "Vous avez un nouveau message.",
    url: "/messages",
    tag: "ahluu-msg",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    } catch {
      const text = event.data.text();
      if (text) data.body = text;
    }
  }

  const targetUrl = typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/messages";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        // Suppress OS banner only if user is actively focused on the exact same page/channel
        const alreadyLooking = windowClients.some((client) => {
          if (!client.focused || client.visibilityState !== "visible") return false;
          try {
            const clientUrl = new URL(client.url);
            const destUrl = new URL(targetUrl, self.location.origin);
            if (destUrl.searchParams.has("channel")) {
              return (
                clientUrl.pathname === destUrl.pathname &&
                clientUrl.searchParams.get("channel") === destUrl.searchParams.get("channel")
              );
            }
            if (destUrl.searchParams.has("tab")) {
              return (
                clientUrl.pathname === destUrl.pathname &&
                clientUrl.searchParams.get("tab") === destUrl.searchParams.get("tab")
              );
            }
            return clientUrl.pathname === destUrl.pathname;
          } catch {
            return false;
          }
        });

        if (alreadyLooking) return;

        return self.registration.showNotification(data.title || "Ahluu Bi", {
          body: data.body || "",
          icon: data.icon || "/icon-192.png",
          badge: data.badge || "/icon-192.png",
          tag: data.tag || "ahluu-msg",
          renotify: true,
          data: { url: targetUrl },
        });
      })
  );
});

function navigateExistingClient(client, targetUrl, fullTarget) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (handled) => {
      if (settled) return;
      settled = true;
      resolve(handled);
    };
    try {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => finish(true);
      client.postMessage(
        { type: "NOTIFICATION_NAVIGATE", url: targetUrl },
        [channel.port2]
      );
      setTimeout(() => finish(false), 350);
    } catch {
      finish(false);
    }
  }).then(async (handled) => {
    if (!handled && "navigate" in client && client.url !== fullTarget) {
      try {
        await client.navigate(fullTarget);
      } catch {
        // ignore navigation restrictions on some mobile browsers
      }
    }
    if ("focus" in client) {
      try {
        await client.focus();
      } catch {
        // ignore focus errors
      }
    }
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = event.notification.data?.url;
  const targetUrl = typeof rawUrl === "string" && rawUrl.startsWith("/") ? rawUrl : "/messages";
  const fullTarget = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        const sameOrigin = windowClients.filter(
          (c) => "focus" in c && c.url.startsWith(self.location.origin)
        );
        const preferred =
          sameOrigin.find((c) => c.focused || c.visibilityState === "visible") ||
          sameOrigin[0];
        if (preferred) {
          return navigateExistingClient(preferred, targetUrl, fullTarget);
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(fullTarget);
        }
      })
  );
});
