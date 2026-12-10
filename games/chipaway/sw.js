/*
 * Offline support. Caches the game's own files and nothing else: requests to
 * any other origin are left alone (and the page's security policy blocks them
 * anyway). Pages load from the cache first and refresh it in the background,
 * so an update shows on the next visit. Bump VERSION when you deploy changes
 * to clear out old copies.
 */
const VERSION = 'chipaway-v1';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css', 'vendor/three.min.js',
  'js/palette.js', 'js/engine.js', 'js/levels.js', 'js/custom-levels.js', 'js/audio.js', 'js/scene.js', 'js/main.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.open(VERSION).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((hit) => {
        const update = fetch(req)
          .then((res) => { if (res.ok) cache.put(req, res.clone()); return res; })
          .catch(() => hit);
        return hit || update;
      }),
    ),
  );
});
