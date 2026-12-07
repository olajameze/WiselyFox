/* WiselyFox service worker: public static assets + push notifications */
const CACHE = "wiselyfox-pwa-v7";
const APP_CACHE_PATTERN = /^wiselyfox-(?:v\d+|pwa-v\d+)$/;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [
  OFFLINE_URL,
  "/icons/icon.svg",
  "/icons/icon-maskable.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/apple-touch-icon.png",
  "/apple-touch-icon.svg",
  "/favicon.ico",
  "/favicon-32.png",
  "/manifest.json",
];
const STATIC_PATHS = new Set([
  OFFLINE_URL,
  "/apple-touch-icon.png",
  "/apple-touch-icon.svg",
  "/favicon.ico",
  "/favicon-32.png",
  "/manifest.json",
]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE && APP_CACHE_PATTERN.test(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  const isStatic =
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/_next/static/") ||
    STATIC_PATHS.has(url.pathname);

  if (isStatic) {
    event.respondWith(
      caches.open(CACHE).then((cache) =>
        cache.match(event.request).then(
          (cached) =>
            cached ||
            fetch(event.request).then((response) => {
              if (response.ok && response.type !== "opaque") {
                event.waitUntil(
                  caches
                    .open(CACHE)
                    .then((assetCache) => assetCache.put(event.request, response.clone())),
                );
              }
              return response;
            }),
        ),
      ),
    );
    return;
  }

  if (event.request.mode !== "navigate") return;

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cache = await caches.open(CACHE);
      const offline = await cache.match(OFFLINE_URL);
      return offline || Response.error();
    }),
  );
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "WiselyFox",
    body: "You have a new notification.",
    url: "/parent/notifications",
  };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    /* use defaults */
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: "wiselyfox-notification",
      data: { url: payload.url ?? "/parent/notifications" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data?.url ?? "/parent/notifications";
  const absoluteTarget = new URL(target, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          if ("navigate" in client) {
            return client.navigate(absoluteTarget).then(() => client.focus());
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(absoluteTarget);
    }),
  );
});
