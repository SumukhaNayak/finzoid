// FinZoid offline support: pages and data are saved on first visit so the app opens without internet.
const CACHE = 'finzoid-v4';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest']))); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const isPage = req.mode === 'navigate';
  // Only the built scripts and styles in /assets/ have hashed names, so only they can be served from the saved copy first.
  // Everything else (pages, data, icons, logo, manifest) tries the network first so changes show, and falls back offline.
  // The help panel's model files are large and change only under a new name, so they are kept once (vec.json is checked each time).
  const path = new URL(req.url).pathname;
  const networkFirst = isPage || !(path.includes('/assets/') || (/\/helpmodel\//.test(path) && !path.endsWith('vec.json')));
  const save = (res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; };
  if (networkFirst) {
    e.respondWith(fetch(req).then(save).catch(() => caches.match(req).then((r) => r || caches.match('./index.html'))));
  } else {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then(save)));
  }
});
