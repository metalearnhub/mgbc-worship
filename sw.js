// Keeps the app shell available when the connection drops. Hymn data comes from the database.
const CACHE = 'mgbc-v16';
const SHELL = ['./', 'index.html', 'css/app.css?v=16', 'js/app.js?v=16', 'js/core.js?v=16', 'js/viewer.js?v=16', 'js/team.js?v=16', 'js/supabase.js?v=2.121.0', 'js/qrcode.js?v=1.5.2', 'img/logo.png', 'img/icon-192.png', 'manifest.json'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // never touch database calls
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request).then((m) => m || caches.match('index.html'))));
});
