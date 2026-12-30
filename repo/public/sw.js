/* TuitionBook service worker: offline-first app shell. */
const CACHE_NAME = 'tuitionbook-v37';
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

  // Page openings: the saved index.html answers at once, so the app opens
  // fast even on a slow network. A fresh copy is fetched in the background
  // and stored for the next visit. With no saved copy, the network answers;
  // offline falls back to the offline page.
  if (req.mode === 'navigate') {
    const network = fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put('/index.html', copy)).catch(() => {});
      }
      return res;
    });
    // Keep the worker alive long enough to store the fresh page.
    event.waitUntil(network.then(() => {}, () => {}));

    event.respondWith(
      caches.match('/index.html').then((cached) => {
        if (cached) return cached;
        return network.catch(() =>
          caches.match('/offline.html').then((offline) => offline || Response.error()),
        );
      }),
    );
    return;
  }

  // Pictures: saved copy first, so the logo and icons show at once. A missing
  // copy comes from the network and is stored. Only a real image answer is
  // stored; an HTML fallback is never kept.
  const wantsPicture =
    req.destination === 'image' || /\.(webp|png|jpe?g|svg|gif|avif|ico)$/i.test(url.pathname);
  if (wantsPicture) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (isPictureResponse(res)) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
      }),
    );
    return;
  }

  // Other static assets (JS, CSS, fonts): cache-first, then network.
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
