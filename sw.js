/* 26.2 Rounds service worker. Strictly network first.
   The cached copy is only used when the network actually fails.
   Nothing is cached ahead of time. Never cache-first.
   Bump VERSION on every release. */
const VERSION = '0.2.0';
const CACHE = 'rounds262-v' + VERSION;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  /* Clear this app's old caches only. Other apps on the same github.io address keep theirs. */
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.indexOf('rounds262-') === 0 && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') { return; }
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && (response.ok || response.type === 'opaque')) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: request.mode === 'navigate' })
        .then((hit) => hit || Response.error()))
  );
});
