const CACHE_NAME = 'oche-coach-v10';

// 1. INŠTALÁCIA - Stiahne nové súbory do novej pamäte
self.addEventListener('install', event => {
  self.skipWaiting();

  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll([
        './',
        './index.html',
        './styles.css',
        './script.js',
        './manifest.json',
        'https://raw.githubusercontent.com/dcpoprad/dc-poprad-assets/main/OC_logo.png'
      ]);
    })
  );
});

// Podpora pre 1-klikové obnovenie z aplikácie
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// 2. AKTIVÁCIA - Vymaže starú pamäť a prevezme kontrolu
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== CACHE_NAME) {
            console.log('Oche Coach: Vymazávam starú cache ->', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 3. FETCH - Používanie súborov
self.addEventListener('fetch', event => {
  event.respondWith(
    caches.match(event.request).then(response => {
      return response || fetch(event.request);
    })
  );
});
