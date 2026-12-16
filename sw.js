/* 26.2 Rounds service worker. Strictly network first.
   The cached copy is only used when the network actually fails.
   Nothing is cached ahead of time. Never cache-first.
   Bump VERSION on every release. */
const VERSION = '1.1.1';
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
  /* Only this site's own files, its web fonts and the chart library go through here. Calls to
     Firebase are left alone, so nothing private is ever copied into the cache. */
  const host = new URL(request.url);
  const chartLib = host.hostname === 'cdn.jsdelivr.net' && host.pathname.indexOf('/npm/chart.js@') === 0;
  if (host.origin !== self.location.origin && host.hostname !== 'fonts.googleapis.com' && host.hostname !== 'fonts.gstatic.com' && !chartLib) { return; }
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          /* One copy of the page, whatever is on the end of the address. Scripts keep their version. */
          const key = request.mode === 'navigate' ? request.url.split(/[?#]/)[0] : request;
          caches.open(CACHE).then((cache) => cache.put(key, copy)).catch(() => {});
        }
        return response;
      })
      /* Look only in this app's own cache. Other apps share this address. */
      .catch(() => caches.open(CACHE)
        .then((cache) => cache.match(request, { ignoreSearch: request.mode === 'navigate' }))
        .then((hit) => hit || Response.error()))
  );
});
