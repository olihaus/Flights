// App-Dateien für den Start ohne Netz. Mit Netz gilt immer die aktuelle Version.
const CACHE = 'chair-v2';
const FILES = ['./', 'style.css', 'config.js', 'roster.js', 'plane.js', 'demo.js', 'app.js', 'icon.png', 'manifest.webmanifest', 'vendor/airports.js', 'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/land.json',
  'fonts/b612-latin-400-normal.woff2', 'fonts/b612-latin-700-normal.woff2', 'fonts/b612-mono-latin-400-normal.woff2', 'fonts/b612-mono-latin-700-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(e.request, { ignoreSearch: true });
    if (hit && /\/(vendor|fonts)\//.test(u.pathname)) return hit;
    const net = fetch(e.request).then(r => { if (r.ok) c.put(u.pathname === '/' ? './' : e.request, r.clone()); return r; });
    if (!hit) return net;
    // Schlechtes Netz: nach 3 Sekunden den gespeicherten Stand nehmen
    return Promise.race([net.catch(() => hit), new Promise(f => setTimeout(() => f(hit), 3000))]);
  })());
});
