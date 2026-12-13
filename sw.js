/* 26.2 Rounds service worker. Network first, cache as a fallback.
   Bump VERSION on every release. Never cache-first: the cached copy is
   only used when the network fails, or has had WAIT ms and not answered. */
const VERSION = '0.1.6';
const CACHE = 'rounds262-v' + VERSION;
/* Must match the font link in index.html */
const FONTS = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Inter:wght@400;500;600&display=swap';
const SHELL = ['./', 'index.html', 'content/plan.js?v=' + VERSION, 'js/scripts.js?v=' + VERSION,
  'manifest.json', 'images/ribbon.svg', 'images/pcuk-logo.jpg', 'icons/icon-192.png', FONTS];
const WAIT = 2500;

/* Fetch the app's own files into the new cache, so it opens offline straight after an install or a release */
function refill() {
  return caches.open(CACHE).then((cache) => Promise.all(SHELL.map((url) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 20000);
    return fetch(url, { cache: 'reload', signal: stop.signal })
      .then((response) => (response.ok ? cache.put(url, response) : null))
      .catch(() => null)
      .then(() => clearTimeout(timer));
  })));
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  /* Clear this app's old caches only. Other apps on the same github.io address keep theirs. */
  const ready = caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.indexOf('rounds262-') === 0 && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim());
  event.waitUntil(ready);
  /* Not waited for, on purpose: page loads must never queue behind the refill */
  ready.then(refill).catch(() => {});
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') { return; }
  const fromCache = () => caches.match(request, { ignoreSearch: request.mode === 'navigate' });
  const network = fetch(request).then((response) => {
    if (response && (response.ok || response.type === 'opaque')) {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
    }
    return response;
  });
  /* Let a slow answer still finish and refresh the cache for next time */
  event.waitUntil(network.catch(() => {}));
  event.respondWith(
    Promise.race([network, new Promise((resolve) => setTimeout(resolve, WAIT, 'slow'))])
      .then((first) => (first === 'slow' ? fromCache().then((hit) => hit || network) : first))
      .catch(() => fromCache().then((hit) => hit || Response.error()))
  );
});
