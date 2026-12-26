/* Edzakh Association App - offline shell and static asset cache.
   Supabase/API responses are deliberately never cached. */
const CACHE_PREFIX = 'edzakh-app-shell-v2';
const SHELL_CACHE = CACHE_PREFIX + '-pages';
const ASSET_CACHE = CACHE_PREFIX + '-assets';
const STATIC_ASSETS = [
  'https://cdn.tailwindcss.com',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
  'https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(ASSET_CACHE);
    await Promise.allSettled(STATIC_ASSETS.map(async url => {
      try {
        const response = await fetch(url, {mode:'no-cors', cache:'reload'});
        if (response && (response.ok || response.type === 'opaque')) {
          await cache.put(url, response);
        }
      } catch (_) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('edzakh-app-shell-') &&
      key !== SHELL_CACHE && key !== ASSET_CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

function isSupabaseRequest(url) {
  return /\.supabase\.co$/i.test(url.hostname) ||
    /\/auth\/v1\/|\/rest\/v1\/|\/realtime\/v1\//i.test(url.pathname);
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (isSupabaseRequest(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const response = await fetch(request);
        if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
        return response;
      } catch (_) {
        const exact = await cache.match(request);
        if (exact) return exact;
        const pages = await cache.keys();
        const sameOriginPage = pages.find(key => new URL(key.url).origin === url.origin);
        if (sameOriginPage) return cache.match(sameOriginPage);
        return new Response(
          '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>غير متصل</title><body style="font-family:Arial;padding:2rem;text-align:center"><h2>لا يوجد اتصال بالإنترنت</h2><p>افتح التطبيق مرة واحدة أثناء الاتصال حتى يتم حفظ نسخته للعمل دون إنترنت.</p></body></html>',
          {headers:{'Content-Type':'text/html; charset=utf-8'}, status:200}
        );
      }
    })());
    return;
  }

  const isStatic = request.destination === 'script' || request.destination === 'style' ||
    request.destination === 'font' || request.destination === 'image';
  if (!isStatic) return;

  event.respondWith((async () => {
    const cache = await caches.open(ASSET_CACHE);
    const cached = await cache.match(request);
    const network = fetch(request).then(response => {
      if (response && (response.ok || response.type === 'opaque')) {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    });
    if (cached) return cached;
    try { return await network; }
    catch (_) { return new Response('', {status:504, statusText:'Offline asset unavailable'}); }
  })());
});
