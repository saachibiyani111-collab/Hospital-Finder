/*
 * sw.js  —  lets the app open without the internet
 *
 * After the first visit the browser keeps a copy of the app's own files.
 *
 *   With a connection     the newest files are always used, so an update (or an
 *                         edit while developing) shows at once.
 *   Without a connection  the kept copy opens instead. The first-aid guides, the
 *                         chat helper and the emergency numbers work as usual.
 *   On a very slow line   the kept copy is used after 3 seconds of waiting.
 *
 * Hospitals, the map and road distances still need the internet. Those requests
 * go to other servers and are not touched here; the page shows the hospital
 * list it saved earlier and says so.
 */
const KEPT = 'hospital-finder-v1';
const SLOW_MS = 3000;

// Everything the page needs to start. tests/app-files.test.mjs checks this list against the real files.
const FILES = [
    './',
    'index.html',
    'theme.js',
    'style.css',
    'data.js',
    'logic.js',
    'chatbot.js',
    'script.js',
    'manifest.webmanifest',
    'icons/icon.svg',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/icon-maskable-512.png',
    'icons/apple-touch-icon.png',
    'vendor/leaflet/leaflet.js',
    'vendor/leaflet/leaflet.css',
    'vendor/leaflet/images/layers.png',
    'vendor/leaflet/images/layers-2x.png',
    'vendor/leaflet/images/marker-icon.png',
    'vendor/leaflet/images/marker-icon-2x.png',
    'vendor/leaflet/images/marker-shadow.png',
    'vendor/fontawesome/css/all.min.css',
    'vendor/fontawesome/webfonts/fa-solid-900.woff2',
    'vendor/fontawesome/webfonts/fa-regular-400.woff2',
    'vendor/fontawesome/webfonts/fa-brands-400.woff2',
    'vendor/fontawesome/webfonts/fa-v4compatibility.woff2',
    'vendor/fonts/barlow-semi-condensed-latin-500-normal.woff2',
    'vendor/fonts/barlow-semi-condensed-latin-600-normal.woff2',
    'vendor/fonts/barlow-semi-condensed-latin-700-normal.woff2',
    'vendor/fonts/mukta-latin-400-normal.woff2',
    'vendor/fonts/mukta-latin-700-normal.woff2',
    'vendor/fonts/mukta-devanagari-400-normal.woff2',
    'vendor/fonts/mukta-devanagari-700-normal.woff2'
];

// First visit: keep a copy of every file.
self.addEventListener('install', event => {
    event.waitUntil(caches.open(KEPT).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

// A newer version of this file: drop the copies an older version kept.
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(names => Promise.all(names.filter(name => name.startsWith('hospital-finder-') && name !== KEPT).map(name => caches.delete(name))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const request = event.request;
    const url = new URL(request.url);
    // Only the app's own files. Map services and the optional chat helper (/api/) go straight to the network.
    if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
    event.respondWith(answer(event));
});

async function answer(event) {
    const request = event.request;
    const cache = await caches.open(KEPT);
    const kept = await cache.match(request, { ignoreSearch: true }) ||
        (request.mode === 'navigate' ? await cache.match('./') : undefined);

    const fresh = fetch(request).then(response => {
        if (response.ok) event.waitUntil(cache.put(request, response.clone()));
        return response;
    });
    if (!kept) return fresh;                                    // nothing kept yet: the network is the only source

    event.waitUntil(fresh.catch(() => { /* offline: the kept copy is used */ }));
    const afterWaiting = new Promise(resolve => setTimeout(resolve, SLOW_MS, kept));
    return Promise.race([fresh.catch(() => kept), afterWaiting]);
}
