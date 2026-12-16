// Offline support for the hosted web app. scripts/deploy-web.sh fills in BUILD and FILES on every deploy.
// The whole app (about 1 MB) is stored on first visit, so the booth opens and runs without internet.
// Photos never pass through here: they live in the browser's own storage and upload when back online.
const BUILD = '__BUILD__';
const FILES = '__FILES__';
const CACHE = `lunarbooth-${BUILD}`;
// js/css/vendor are loaded from the versioned folder (v/<build>/...), everything else from the root
const versioned = (f) => (/^(js|css|vendor)\//.test(f) ? `v/${BUILD}/${f}` : f);
const NEVER = /^\/(api|s|a)\//; // live data and guest pages always come from the server

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const list = Array.isArray(FILES) ? FILES : [];
    await cache.addAll(['./', ...list.map(versioned)]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('lunarbooth-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || NEVER.test(url.pathname)) return;

  // pages: try the network first (to get new versions), fall back to the stored app when offline
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) (await caches.open(CACHE)).put('./', res.clone());
        return res;
      } catch {
        return (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }

  // files: stored copy first, network for anything not stored yet (kept for next time)
  e.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') (await caches.open(CACHE)).put(req, res.clone());
    return res;
  })());
});
