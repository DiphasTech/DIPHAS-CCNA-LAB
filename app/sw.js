const CACHE_NAME = 'diphas-ccna-lab-v5';
const CORE_PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/core/theme.js',
  './js/core/storage.js',
  './js/core/profile-manager.js',
  './js/core/data-loader.js',
  './js/core/analytics.js',
  './js/core/grading.js',
  './js/core/image-resolver.js',
  './js/core/interaction-loader.js',
  './js/core/learning-session.js',
  './js/core/question-filters.js',
  './js/core/exam-engine.js',
  './js/core/gamification.js',
  './js/core/export-utils.js',
  './js/core/self-test.js',
  './js/data/constants.js',
  './js/ui/browse.js',
  './js/ui/common.js',
  './js/ui/dashboard.js',
  './js/ui/exhibits.js',
  './js/ui/exam-view.js',
  './js/ui/gamification-view.js',
  './js/ui/export-center.js',
  './js/ui/learning-view.js',
  './js/ui/question-details.js',
  './js/ui/question-renderer.js',
  './data/questions.json',
  './data/image-corrections.json',
  './data/interaction-bundles.json',
  './data/offline-image-manifest.json',
  './assets/icons/app-icon.svg'
];

async function cacheImages(cache) {
  const response = await fetch('./data/offline-image-manifest.json', { cache: 'no-store' });
  if (!response.ok) return { total: 0, cached: 0, failed: 0 };
  const images = await response.json();
  let cached = 0;
  let failed = 0;
  const chunkSize = 60;
  for (let i = 0; i < images.length; i += chunkSize) {
    const results = await Promise.allSettled(images.slice(i, i + chunkSize).map(url => cache.add(url)));
    for (const result of results) {
      if (result.status === 'fulfilled') cached += 1;
      else failed += 1;
    }
  }
  return { total: images.length, cached, failed };
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_PRECACHE);
    let images = { total: 0, cached: 0, failed: 0 };
    try {
      images = await cacheImages(cache);
    } catch (error) {
      images = { total: 0, cached: 0, failed: 1, error: String(error) };
    }
    await cache.put('./offline-image-status.json', new Response(JSON.stringify(images), {
      headers: { 'Content-Type': 'application/json' }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then(cached => {
      const network = fetch(event.request).then(response => {
        if (response && response.status === 200 && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
        }
        return response;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
