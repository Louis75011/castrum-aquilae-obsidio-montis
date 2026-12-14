/*
 * Service worker of Castrum Aquilae: the local shell is cached at install, the page and the scripts are asked
 * to the network first (a new version shows at once), the cache answers when offline. Change VERSION to update.
 */
const VERSION = 'v1.1.0';
const CACHE = `castrum-aquilae-${VERSION}`;
const SHELL = [
  './',
  'index.html',
  'css/style.css',
  'js/intro.js',
  'js/socle.js',
  'js/donnees.js',
  'js/moteur.js',
  'js/duel.js',
  'js/audio.js',
  'js/rendu.js',
  'js/sauvegarde.js',
  'js/interface.js',
  'js/entrees.js',
  'js/jeu.js',
  'manifest.webmanifest',
  'icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('castrum-aquilae-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // network first, cache as a fallback (offline)
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req.mode === 'navigate' ? 'index.html' : req, copy)); }
        return res;
      })
      .catch(() => caches.match(req.mode === 'navigate' ? 'index.html' : req, { ignoreSearch: true }))
  );
});
