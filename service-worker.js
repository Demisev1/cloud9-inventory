const CACHE_PREFIX = 'syncventory-';
const CACHE_NAME = `${CACHE_PREFIX}v3.5-holiday-hours`;
const APP_SHELL = [
    './',
    './index.html',
    './weekly-schedule.html',
    './schedule-core-v3.js',
    './schedule-fixed-v4.js',
    './fixed-schedule-v4-ui.js',
    './fixed-schedule-v5-ui.js',
    './fixed-schedule-v6-ui.js',
    './fixed-schedule-v7-ui.js',
    './fixed-schedule-v8-ui.js',
    './fixed-schedule-v9-ui.js',
    './schedule-holidays-v9.js',
    './fixed-schedule-v9.css',
    './schedule-hours-v8.js',
    './fixed-schedule-v8.css',
    './weekly-schedule-grid-v3.js',
    './weekly-schedule-grid-v3.css',
    './schedule-core.js',
    './weekly-schedule.js',
    './weekly-schedule.css',
    './styles.css',
    './workspaces.css',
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
            .then(cache => cache.addAll(APP_SHELL.map(path => new Request(new URL(path, self.location.href), {cache: 'reload'}))))
            .then(() => self.skipWaiting())
    );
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

async function cacheSuccessfulResponse(request, response) {
    if (response && response.ok && response.type !== 'opaque') {
        try {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
        } catch (error) {
            console.warn('Could not cache response.', error);
        }
    }
    return response;
}

async function handleNavigation(request) {
    try {
        return await cacheSuccessfulResponse(request, await fetch(request, {cache: 'no-cache'}));
    } catch (error) {
        return (await caches.match(request, {ignoreSearch: true}))
            || (await caches.match('./index.html'))
            || Response.error();
    }
}

async function handleAsset(request) {
    try {
        return await cacheSuccessfulResponse(request, await fetch(request));
    } catch (error) {
        return (await caches.match(request, { ignoreSearch: true })) || Response.error();
    }
}

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    event.respondWith(request.mode === 'navigate'
        ? handleNavigation(request)
        : handleAsset(request));
});

