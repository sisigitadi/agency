/**
 * Service Worker for Agency Hub Portal & Developer Mode PWA.
 * Versioned assets (?v=...) are cache-first (immutable per version);
 * navigations are stale-while-revalidate so repeat opens are instant
 * while deployments still refresh in the background. API POST bypasses SW.
 */

const SW_CACHE_NAME = 'agency-hub-shell-v20261219r148';
const SHELL_PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'manifest.json',
  'favicon.ico',
  'favicon.png',
  'favicon.svg',
  'logo.png',
  'logo.svg',
  'apple-touch-icon.png',
  'manifest-dev.webmanifest',
  'assets/styles.css?v=20261219r148',
  'assets/js/config.js?v=20261219r148',
  'assets/js/currency.js?v=20261219r148',
  'assets/js/qrcode.js?v=20261219r148',
  'assets/js/i18n.js?v=20261219r148',
  'assets/js/ui-utils.js?v=20261219r148',
  'assets/js/api.js?v=20261219r148',
  'assets/js/intake.js?v=20261219r148',
  'assets/js/app.js?v=20261219r148',
  'assets/js/demo-guide.js?v=20261219r148',
  'assets/demo-guide.css?v=20261218r147',
  'assets/img/logo-192.png?v=20261218r147',
  'assets/img/logo-512.png?v=20261218r147',
  'assets/img/studio-seal-04.png?v=20261219r148'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SW_CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_PRECACHE).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SW_CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }
  if (url.origin !== self.location.origin) return;

  const isVersionedAsset = url.searchParams.has('v') || /\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$/i.test(url.pathname);
  if (isVersionedAsset) {
    // Immutable per ?v= version: cache-first, no network wait on repeats.
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req).then((networkRes) => {
        if (networkRes && networkRes.ok && networkRes.type === 'basic') {
          const copy = networkRes.clone();
          caches.open(SW_CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return networkRes;
      }))
    );
    return;
  }

  // Navigations & shell: stale-while-revalidate.
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.ok && networkRes.type === 'basic') {
            const copy = networkRes.clone();
            caches.open(SW_CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return networkRes;
        })
        .catch(async () => {
          if (cached) return cached;
          if (req.mode === 'navigate') {
            const rootShell = await caches.match('index.html');
            if (rootShell) return rootShell;
          }
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        });
      return cached || network;
    })
  );
});
