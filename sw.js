// Increment the version when changing the offline shell.
const CACHE_PREFIX = 'agenda-digital-v';
const CACHE_NAME = `${CACHE_PREFIX}50`;
const SCOPE = new URL(self.registration.scope);
const ASSETS = [
  'index.html', 'styles.css', 'app.js', 'attendance.js', 'evaluations.js',
  'tasks.js', 'print.js', 'export-csv.js', 'birthdays.js', 'sep-calendar.js', 'dashboard.js', 'icon.svg',
  'manifest.json', 'nem-observations.js', 'student-report.js', 'descriptive-sheets.js', 'incidents.js', 'diary.js', 'backup-crypto.js',
  'drive-sync-model.js', 'drive-sync-transport.js', 'drive-sync.js', 'icon-192.png', 'icon-512.png',
  'icon-maskable-192.png', 'icon-maskable-512.png'
];
const assetURLs = new Set(ASSETS.map(path => new URL(path, SCOPE).href));
const lazyAssetURLs = new Set([1, 2, 3, 4, 5, 6].map(n => new URL(`data/nem-observations/grado${n}.json`, SCOPE).href));
const offlineURL = new URL('index.html', SCOPE).href;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS.map(path => new URL(path, SCOPE).href)))
  );
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;

  const isHome = url.pathname === SCOPE.pathname || url.href === offlineURL;
  if (request.mode === 'navigate') {
    if (!isHome) return; // Do not serve the agenda for unrelated routes.
    event.respondWith(
      fetch(request).then(response => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(offlineURL, copy)));
        }
        return response;
      }).catch(() => caches.open(CACHE_NAME)
        .then(cache => cache.match(offlineURL))
        .then(cached => cached || Response.error()))
    );
    return;
  }

  if (url.search || (!assetURLs.has(url.href) && !lazyAssetURLs.has(url.href))) return;
  event.respondWith(
    caches.open(CACHE_NAME).then(cache => cache.match(request)).then(cached => cached || fetch(request).then(response => {
      if (response.ok && response.type === 'basic') {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)));
      }
      return response;
    }))
  );
});
