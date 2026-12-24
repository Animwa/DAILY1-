const CACHE_PREFIX = 'mydaily-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v29`;
const APP_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/app-icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './css/style.css',
  './js/config.js',
  './js/api-sheets.js',
  './js/quran.js',
  './js/doa-custom.js',
  './js/kiblat-cuaca.js',
  './js/tracker-keuangan.js',
  './js/personal-tracker.js',
  './js/app-tools.js',
  './js/app.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(cacheNames => Promise.all(
        cacheNames
          .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
          .map(name => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.search) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('./index.html'))
    );
    return;
  }

  const assetUrl = new URL(url.pathname, self.registration.scope);
  const isAppAsset = APP_ASSETS.some(path =>
    new URL(path, self.registration.scope).href === assetUrl.href
  );
  if (!isAppAsset) return;

  event.respondWith(
    fetch(request)
      .then(response => {
        if (response && response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
