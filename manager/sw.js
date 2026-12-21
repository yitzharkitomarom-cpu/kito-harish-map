/* Service worker: NETWORK-FIRST for everything that can change (data.enc, app code, html, photos) so daily
   syncs and pin fixes reach devices immediately; falls back to cache when offline. Vendor libs: cache-first. */
const CACHE = 'harish-1797837963';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  if (/\/vendor\//.test(url.pathname)) {
    e.respondWith(caches.open(CACHE).then(async c => (await c.match(req)) || fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try { const r = await fetch(req, { cache: 'no-store' }); if (r.ok) c.put(url.pathname.endsWith('data.enc') ? new Request(url.origin + url.pathname) : req, r.clone()); return r; }
    catch (err) { return (await c.match(url.pathname.endsWith('data.enc') ? new Request(url.origin + url.pathname) : req, { ignoreSearch: true })) || Response.error(); }
  })());
});
