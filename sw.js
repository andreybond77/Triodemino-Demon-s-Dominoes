// ============================================
// Triomino — Service Worker (offline-first)
// ============================================
const VERSION = 'triomino-v1.0.2';
const CORE_CACHE = `${VERSION}-core`;
const RUNTIME_CACHE = `${VERSION}-runtime`;

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/base.css',
  './css/facade.css',
  './css/menu.css',
  './css/rules.css',
  './css/stats.css',
  './css/game.css',
  './css/difficulty.css',
  './js/audio.js',
  './js/facade.js',
  './js/menu.js',
  './js/rules.js',
  './js/stats-store.js',
  './js/stats.js',
  './js/settings.js',
  './js/difficulty.js',
  './js/game.js',
  './js/sw-register.js',
  './pages/menu.html',
  './pages/rules.html',
  './pages/stats.html',
  './pages/difficulty.html',
  './pages/game.html',
  './images/background%20drawing.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

// Установка: кэшируем по одному файлу, не ломая весь precache из-за одного 404.
// Все провалы собираем в массив и логируем — так видно, что именно не закэшировалось.
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CORE_CACHE);
      const failed = [];

      await Promise.all(
        CORE_ASSETS.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'reload' });
            if (res.ok) {
              await cache.put(url, res);
            } else {
              failed.push(`${url} -> HTTP ${res.status}`);
            }
          } catch (e) {
            failed.push(`${url} -> ${e.message}`);
          }
        })
      );

      if (failed.length) {
        console.error('[SW] precache failures:', failed);
      } else {
        console.info('[SW] precache complete:', CORE_ASSETS.length, 'assets');
      }

      await self.skipWaiting();
    })()
  );
});

// Активация: чистим старые кэши, берём контроль над клиентами
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k !== CORE_CACHE && k !== RUNTIME_CACHE)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

// Fetch: navigation — network-first с fallback на кэш;
// остальное — cache-first с обновлением из сети.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          const cache = await caches.open(RUNTIME_CACHE);
          cache.put(req, fresh.clone()).catch(() => {});
          return fresh;
        } catch (_) {
          return (
            (await caches.match(req)) ||
            (await caches.match('./index.html')) ||
            (await caches.match('./')) ||
            new Response('Offline', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' }
            })
          );
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      try {
        const fresh = await fetch(req);
        if (fresh.ok) {
          const cache = await caches.open(RUNTIME_CACHE);
          cache.put(req, fresh.clone()).catch(() => {});
        }
        return fresh;
      } catch (_) {
        return new Response('', { status: 504, statusText: 'Offline' });
      }
    })()
  );
});

// Дать странице сигнал «есть новая версия»
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});