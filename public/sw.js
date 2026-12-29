/* TuitionBook service worker: offline-first app shell. */
const CACHE_NAME = 'tuitionbook-v38';
const APP_SHELL = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-192.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
  '/favicon.png',
  '/logo-loading.webp',
  '/logo-topbar.webp',
  '/landing/hero-wide.webp',
  '/landing/hero-portrait.webp',
  '/landing/dashboard-screen.webp',
];

const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          APP_SHELL.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => {}),
          ),
        ),
      )
      .catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // There was an older version on this device, so a new build has arrived.
      const isUpdate = keys.some((key) => key !== CACHE_NAME);
      await Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
      // Reload open pages at once, so the new build shows on the first open.
      if (isUpdate) {
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        await Promise.all(
          clients.map((client) => client.navigate(client.url).catch(() => {})),
        );
      }
    })(),
  );
});

/** Store a response copy in the cache without blocking the reply. */
function putInCache(request, response) {
  if (!response || !response.ok) return;
  const copy = response.clone();
  caches
    .open(CACHE_NAME)
    .then((cache) => cache.put(request, copy))
    .catch(() => {});
}

/** Revalidate a cached page in the background, so the next open has the newest build. */
function refreshInBackground(request) {
  fetch(request)
    .then((response) => {
      if (!response || !response.ok) return;
      const copy = response.clone();
      caches
        .open(CACHE_NAME)
        .then((cache) => cache.put('/index.html', copy))
        .catch(() => {});
    })
    .catch(() => {});
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Fonts: cache-first so the app looks the same offline.
  if (url.origin !== self.location.origin) {
    if (!FONT_HOSTS.includes(url.hostname)) return;
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req)
          .then((response) => {
            putInCache(req, response);
            return response;
          })
          .catch(() => cached || Response.error());
      }),
    );
    return;
  }

  // Navigation requests: serve the cached app shell at once, then update it in
  // the background. This makes every open instant, even on a slow network.
  // Only when nothing is cached yet does it wait for the network, and a failed
  // first load shows the offline screen.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = (await cache.match('/index.html')) || (await cache.match('/'));
        if (cached) {
          refreshInBackground(req);
          return cached;
        }
        try {
          const response = await fetch(req);
          if (response && response.ok) {
            const copy = response.clone();
            cache.put('/index.html', copy).catch(() => {});
          }
          return response;
        } catch {
          return (
            (await cache.match('/offline.html')) ||
            new Response(
              '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body style="font-family:system-ui;text-align:center;padding:40px;background:#f3fbf7;color:#08251d"><h1>Check your internet connection</h1><p>Connect to the internet and tap Reload.</p><a href="/">Reload</a></body>',
              { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
            )
          );
        }
      })(),
    );
    return;
  }

  // Static assets: cache-first, then network. Every visited page chunk and
  // image stays on the device, so the app runs fully offline after first open.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((response) => {
          putInCache(req, response);
          return response;
        })
        .catch(() => cached || Response.error());
    }),
  );
});
