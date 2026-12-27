// TableFolk lightweight network-first PWA Service Worker
// Enables Android/Desktop 1-tap Home Screen installation (beforeinstallprompt)
// without ever serving stale multiplayer bundles or API responses.

const CACHE_NAME = "tablefolk-pwa-v1";
const STATIC_ASSETS = [
  "/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Never intercept cross-origin requests or API routes
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Static icon assets: cache-first with network fallback
  if (STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req))
    );
    return;
  }

  // Navigations: network-first with cozy offline message fallback
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(
        () =>
          new Response(
            `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>TableFolk — Offline</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#faf4ea;color:#2b1d12;font-family:system-ui,sans-serif;padding:24px;text-align:center}.card{max-width:380px;background:#fffdf8;border:1px solid #dfd3c0;border-radius:20px;padding:28px;box-shadow:0 8px 24px rgba(43,29,18,.08)}button{margin-top:16px;padding:12px 22px;border:0;border-radius:12px;background:#226047;color:#fff;font-weight:700;cursor:pointer}</style></head><body><div class="card"><h1>You're offline</h1><p>TableFolk needs an internet connection to join Sunlit Oak Café and live multiplayer tables.</p><button onclick="location.reload()">Try again</button></div></body></html>`,
            {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            }
          )
      )
    );
  }
});
