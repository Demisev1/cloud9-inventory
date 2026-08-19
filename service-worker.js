const CACHE_NAME = 'syncventory-v1.31d-direct-discord';
const APP_SHELL = [
    './',
    './index.html',
    './styles.css',
    './script.js',
    './cash-reconciliation.html',
    './cash-reconciliation.css',
    './cash-reconciliation.js',
    './syncventory-settings.js',
    './Syncventory.ico',
    './apple-touch-icon.png',
    './syncventory-icon-192.png',
    './syncventory-icon-512.png',
    './manifest.webmanifest'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(APP_SHELL))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys
                .filter(key => key !== CACHE_NAME)
                .map(key => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const request = event.request;

    if (request.method !== 'GET') {
        return;
    }

    const url = new URL(request.url);
    if (url.pathname.includes('/send-discord')
        || url.pathname.includes('/restart-helper')
        || url.pathname.includes('/shutdown')
        || url.pathname.includes('/server-status')) {
        return;
    }

    event.respondWith(
        fetch(request)
            .then(response => {
                const copy = response.clone();
                caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
                return response;
            })
            .catch(() => caches.match(request).then(cached => cached || caches.match('./index.html')))
    );
});
