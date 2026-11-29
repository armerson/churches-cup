// Ambassadors Tournaments — installable PWA service worker.
//
// Deliberately thin: this app's pages are per-user, RLS-gated and
// frequently changing (fixtures, scores, registrations), so this worker
// never caches a navigation response or an API/Supabase call — doing
// that risks serving one signed-in user another's cached page, or stale
// scores presented as live. See AGENTS.md's "Cache Components
// conventions" for the same caution applied to the app's own data layer;
// this worker follows the same rule at the network layer. All it caches
// is the fixed, non-personalised shell: the app icons, the manifest and
// a static offline fallback page — enough for "Add to Home Screen" to
// work and for a real network outage to show something better than the
// browser's own offline error, nothing more.
//
// Bumping CACHE_NAME is how a future change to the precached shell rolls
// out — activate() deletes any cache whose name doesn't match the
// current one.
const CACHE_NAME = "ambassadors-tournaments-v2";
const OFFLINE_URL = "/offline.html";
const PRECACHE_URLS = [
  OFFLINE_URL,
  "/brand/ambassadors-crest.png",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(PRECACHE_URLS);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      // Clears both this worker's own previous versions AND the legacy
      // static-site worker's "churches-cup-" caches, in case this
      // worker's install runs on a client that never got the one-off
      // cutover kill-switch that used to live at this path (see git
      // history — "Retire cached Churches Cup homepage during platform
      // cutover"). Safe to run every activation, not just once.
      await Promise.all(
        names
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // never touch Supabase/Stripe/etc.

  // Navigations (actual page loads): always go to the network — these
  // are dynamic, per-user pages — but fall back to the offline shell
  // instead of the browser's own disconnected-network error when there
  // truly is no connection.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(OFFLINE_URL)) ?? Response.error();
        }
      })(),
    );
    return;
  }

  // Hashed, immutable build assets and the precached icons/manifest:
  // cache-first, since their filename changes whenever their content
  // does. Everything else (API routes, RSC payloads, anything
  // uncertain) is left untouched and goes straight to the network.
  const isImmutableAsset =
    url.pathname.startsWith("/_next/static/") || PRECACHE_URLS.includes(url.pathname);
  if (!isImmutableAsset) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })(),
  );
});

// Web Push payloads are sent as plain JSON text (see lib/push.ts's
// sendPushToUsers) — { title, body, url? }. `url` is where
// notificationclick below should take the user; falls back to the
// installed app's root if the payload didn't include one.
self.addEventListener("push", (event) => {
  let payload = { title: "Ambassadors Tournaments", body: "" };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    // Non-JSON payload — show the fallback title/body above rather than
    // failing to display a notification at all.
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: payload.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window" });
      const existing = windows.find((w) => new URL(w.url).pathname === new URL(targetUrl, self.location.origin).pathname);
      if (existing) {
        await existing.focus();
        return;
      }
      await self.clients.openWindow(targetUrl);
    })(),
  );
});
