importScripts('vault.js');
const BASE = new URL('./', self.location).pathname;
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json', md: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', pdf: 'application/pdf', epub: 'application/epub+zip', mp3: 'audio/mpeg', mp4: 'video/mp4' };

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin === location.origin && u.pathname.startsWith(BASE + 'book/')) e.respondWith(serve(u, e.request));
});

const toLock = (u, req) => req.mode === 'navigate'
  ? Response.redirect(BASE + '?next=' + encodeURIComponent(u.pathname + u.search), 302)
  : new Response('Locked', { status: 401 });

// Newest copy when online; the last copy seen (still encrypted) when offline.
async function fetchBlob(url) {
  const cache = await caches.open('blobs');
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (r.ok) await cache.put(url, r.clone()).catch(() => {});
    return r;
  } catch (err) {
    return (await cache.match(url)) || new Response('Offline', { status: 503 });
  }
}

async function serve(u, req) {
  const keys = await Vault.recall();
  if (!keys) return toLock(u, req);
  let path = decodeURIComponent(u.pathname.slice(BASE.length));
  if (path.endsWith('/')) path += 'index.html';
  else if (!/\.[^/]+$/.test(path)) return Response.redirect(u.pathname + '/' + u.search, 302);
  const r = await fetchBlob(BASE + 'v/' + await Vault.nameFor(keys, path));
  if (r.status === 404) {
    // After a password change every name changes, so a missing front page means the remembered key is old.
    if (path === 'book/index.html') { await Vault.forget(); return toLock(u, req); }
    return new Response('<!doctype html><meta name=viewport content="width=device-width"><body style="font:18px Georgia,serif;margin:3rem"><p>That page isn’t here.</p><p><a href="' + BASE + 'book/">Back to the book</a></p>', { status: 404, headers: { 'Content-Type': TYPES.html } });
  }
  if (!r.ok) return r;
  let body;
  try { body = await Vault.open(keys, path, await r.arrayBuffer()); }
  catch (err) { await Vault.forget(); return toLock(u, req); }
  return new Response(body, { headers: { 'Content-Type': TYPES[path.split('.').pop().toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' } });
}
