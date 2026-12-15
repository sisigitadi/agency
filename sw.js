/**
 * Service Worker for Agency Hub Portal & Developer Mode PWA.
 * Network-first for same-origin static shell so deployments stay fresh,
 * with offline fallback to cached shell. External API POST requests bypass SW.
 */

const SW_CACHE_NAME = 'agency-hub-shell-v20261215r101';
const SHELL_PRECACHE = [
  './',
  './?developer=1',
  'index.html',
  'manifest.webmanifest',
  'manifest-dev.webmanifest',
  'assets/styles.css?v=20261215r101',
  'assets/js/config.js?v=20261215r101',
  'assets/js/currency.js?v=20261215r101',
  'assets/js/i18n.js?v=20261215r101',
  'assets/js/ui-utils.js?v=20261215r101',
  'assets/js/api.js?v=20261215r101',
  'assets/js/intake.js?v=20261215r101',
  'assets/js/client-portal.js?v=20261215r101',
  'assets/js/dev-workspace.js?v=20261215r101',
  'assets/js/app.js?v=20261215r101',
  'assets/img/logo-192.png',
  'assets/img/dev-icon-192.png',
  'assets/img/dev-icon-512.png'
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

  event.respondWith(
    fetch(req)
      .then((networkRes) => {
        if (networkRes && networkRes.ok && networkRes.type === 'basic') {
          const copy = networkRes.clone();
          caches.open(SW_CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return networkRes;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === 'navigate') {
          const isDev = url.searchParams.has('developer') || url.searchParams.get('admin') === '1' || /\/dev(?:\/|$)/i.test(url.pathname);
          if (isDev) {
            const devShell = await caches.match('./?developer=1');
            if (devShell) return devShell;
          }
          const rootShell = await caches.match('index.html');
          if (rootShell) return rootShell;
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      })
  );
});
