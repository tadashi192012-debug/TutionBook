/* TuitionBook service worker: offline-first app shell. */
const CACHE_NAME = 'tuitionbook-v40';
const ASSET_VERSION = '2';
const versioned = (path) => `${path}?v=${ASSET_VERSION}`;
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-192.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
  '/favicon.png',
  versioned('/logo-loading.webp'),
  versioned('/logo-topbar.webp'),
  versioned('/landing/hero-wide.webp'),
  versioned('/landing/hero-portrait.webp'),
  '/offline.html',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

/** True only for a real picture answer, never for an HTML fallback page. */
function isPictureResponse(res) {
  if (!res || !res.ok) return false;
  const type = res.headers.get('content-type') || '';
  return type.startsWith('image/');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: network-first so a new deploy's index.html (and its
  // chunk names) is always used when online. Offline falls back to the cached
  // index.html, then to the offline page.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('/index.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match('/index.html').then((cached) => cached || caches.match('/offline.html')),
        ),
    );
    return;
  }

  // Pictures: network-first, so a fresh copy always replaces a bad cached one.
  // Only a real image answer is stored; an HTML fallback is never kept.
  const wantsPicture =
    req.destination === 'image' || /\.(webp|png|jpe?g|svg|gif|avif|ico)$/i.test(url.pathname);
  if (wantsPicture) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (isPictureResponse(res)) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req)),
    );
    return;
  }

  // Other static assets: cache-first, then network.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
    }),
  );
});
