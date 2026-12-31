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

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/messages";
  const fullTarget = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if ("focus" in client && client.url.startsWith(self.location.origin)) {
            if ("navigate" in client && client.url !== fullTarget) {
              return client.navigate(fullTarget).then(() => client.focus());
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(fullTarget);
        }
      })
  );
});
