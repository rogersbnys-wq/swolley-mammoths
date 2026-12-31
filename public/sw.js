/* Swolley Mammoths — offline shell.
   Runtime caching rather than a precache list, because Vite hashes asset
   filenames at build time and a hardcoded list would go stale every deploy. */

const CACHE = "swolley-v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (new URL(req.url).origin !== self.location.origin) return;

  // The update check has to see the live page, and is never worth keeping.
  if (new URL(req.url).searchParams.has("check")) return;

  // Navigations: network first, so a redeploy is picked up immediately.
  // "no-cache" matters: GitHub Pages lets browsers reuse a page for 10
  // minutes, and without it a reload can hand back the old version.
  // Fall back to the cached shell when there's no signal.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(new Request(req, { cache: "no-cache" }))
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((m) => m || caches.match("./")))
    );
    return;
  }

  // Assets: serve from cache instantly, refresh in the background.
  e.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
