const CACHE_VERSION = 'lokesh-motors-v1';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Never cache WebSocket upgrades or non-GET requests
  if (req.method !== 'GET' || url.pathname.startsWith('/ws')) {
    return;
  }

  // Centralized DB API requests must ALWAYS hit the server (except immutable media assets)
  if (url.pathname.startsWith('/api/')) {
    if (url.pathname.startsWith('/api/media/')) {
      event.respondWith(
        caches.match(req).then(
          (cached) =>
            cached ||
            fetch(req).then((resp) => {
              if (resp.ok) {
                const clone = resp.clone();
                caches.open(CACHE_VERSION).then((c) => c.put(req, clone));
              }
              return resp;
            }),
        ),
      );
    }
    return;
  }

  // Navigation requests: network-first, fall back to cached app shell or offline page
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp.ok) {
            const clone = resp.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, clone));
          }
          return resp;
        })
        .catch(async () => {
          const cachedIndex = await caches.match('/index.html');
          if (cachedIndex) return cachedIndex;
          const offlinePage = await caches.match('/offline.html');
          return offlinePage || new Response('Offline — Lokesh Motors requires server connection.', { status: 503 });
        }),
    );
    return;
  }

  // Static assets: stale-while-revalidate for same-origin static files
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((resp) => {
            if (resp.ok) {
              const clone = resp.clone();
              caches.open(CACHE_VERSION).then((c) => c.put(req, clone));
            }
            return resp;
          })
          .catch(() => cached);
        return cached || networkFetch;
      }),
    );
  }
});
