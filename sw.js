/* Deep Roots client site: keeps the files that never change on the visitor's device, so the next visit opens fast.
   Files with a hash in the name (assets, fonts, pictures, unit photos) are saved once and reused.
   The home page file is always asked from the internet first (so new units show up), and the saved copy is used only if the network is slow or off. */
const BUILD = '388f4551c4';
const CACHE = 'dr-static-files';
const FILES = /^\/(assets|fonts|hero|media|icons|flags)\//;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type !== 'keep' || !Array.isArray(d.urls)) return;
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (const u of d.urls) {
      try {
        const url = new URL(u, self.location.origin);
        if (url.origin !== self.location.origin || !FILES.test(url.pathname)) continue;
        if (await c.match(url.pathname)) continue;
        const r = await fetch(url.pathname);
        if (r.ok) await c.put(url.pathname, r);
      } catch (_) {}
    }
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (FILES.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(url.pathname);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) c.put(url.pathname, r.clone());
      return r;
    })());
    return;
  }
  if (req.mode === 'navigate') {
    // Pages open at once from the saved copy; a fresh copy is fetched in the background and used on the next visit.
    // GitHub sends /properties/CODE to /properties/CODE/ ; a saved page cannot be a redirect, so do that step here.
    if (!url.pathname.endsWith('/') && !/\.[a-z0-9]+$/i.test(url.pathname)) { e.respondWith(Response.redirect(url.pathname + '/' + url.search, 301)); return; }
    const key = '/__page__' + url.pathname.replace(/\/$/, '');
    const refresh = async c => {
      const r = await fetch(url.pathname, { cache: 'no-cache' });
      if (r && r.ok) { await c.put(key, r.clone()); if (url.pathname === '/') await c.put('/__page__', r.clone()); }
      return r;
    };
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(key);
      if (hit) { e.waitUntil(refresh(c).catch(() => {})); return hit; }
      try { return await Promise.race([refresh(c), new Promise((_, no) => setTimeout(no, 6000))]); }
      catch (_) { return (await c.match('/__page__')) || fetch(req); }
    })());
  }
});
