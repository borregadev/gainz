// Network first, cache as fallback: updates show up when online, the app still opens offline.
const CACHE = 'gainz-v15';
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/data.js',
  'js/utils.js',
  'js/illustrations.js',
  'js/state.js',
  'js/firebase.js',
  'js/timer.js',
  'js/workout.js',
  'js/ai.js',
  'js/views.js',
  'js/modals.js',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png',
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('gainz-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const isFont = FONT_HOSTS.includes(url.hostname);
  if (request.method !== 'GET' || (url.origin !== self.location.origin && !isFont)) return;

  const network = fetch(request, isFont ? undefined : { cache: 'no-cache' }).then(async (response) => {
    if (response.ok || (isFont && response.type === 'opaque')) {
      const copy = response.clone();
      const cache = await caches.open(CACHE);
      await cache.put(request, copy).catch(() => {});
    }
    return response;
  });
  event.waitUntil(network.catch(() => {}));

  const cached = () => caches.match(request, { ignoreSearch: request.mode === 'navigate' })
    .then((hit) => hit || (request.mode === 'navigate' ? caches.match('index.html') : undefined));

  // Fonts rarely change, so use the saved copy first.
  if (isFont) {
    event.respondWith(cached().then((hit) => hit || network));
    return;
  }

  // On a weak signal, fall back to the saved copy after 3 seconds.
  const slow = new Promise((resolve) => setTimeout(resolve, 3000)).then(cached).then((hit) => hit || network);
  event.respondWith(Promise.race([network, slow]).catch(() => cached().then((hit) => hit || Response.error())));
});
