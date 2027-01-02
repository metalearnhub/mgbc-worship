// Keeps the app shell available when the connection drops. Hymn data comes from the database.
const CACHE = 'mgbc-v23b';
const SHELL = ['./', 'index.html', 'css/app.css?v=23b', 'js/app.js?v=23b', 'js/core.js?v=23b', 'js/viewer.js?v=23b', 'js/team.js?v=23b', 'js/player.js?v=23b', 'js/family.js?v=23b', 'js/supabase.js?v=2.121.0', 'js/qrcode.js?v=1.5.2', 'img/logo.png', 'img/icon-192.png', 'manifest.json'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/audio/')) return; // never touch database calls or streamed audio
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request).then((m) => m || caches.match('index.html'))));
});
