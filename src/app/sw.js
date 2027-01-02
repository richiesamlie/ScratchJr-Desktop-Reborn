/// <reference lib="webworker" />
/* eslint-disable no-console */
// ScratchJr Reborn Service Worker (Offline PWA Cache)
var CACHE_NAME = 'scratchjr-pwa-v2.19.1';

var PRECACHE_URLS = [
  './',
  './index.html',
  './home.html',
  './editor.html',
  './gettingstarted.html',
  './manifest.webmanifest',
  './dist/app.bundle.js',
  './css/base.css',
  './css/start.css',
  './css/lobby.css',
  './css/editor.css',
  './css/librarymodal.css',
  './css/design-tokens.css',
  './css/font.css',
  './css/thumbs.css',
  './css/editorleftpanel.css',
  './css/editorstage.css',
  './css/editormodal.css',
  './css/paintlook.css',
  './css/gs.css',
  './settings.json',
  './media.json',
  '../sql-wasm.js',
  '../sql-wasm.wasm',
  '../browserClient.js',
  '../webav.js',
  '../hostClient.js'
];

const sw = /** @type {any} */ (self);

self.addEventListener('install', function (/** @type {any} */ event) {
  sw.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.allSettled(
        PRECACHE_URLS.map(function (url) {
          return cache.add(url);
        })
      );
    })
  );
});

self.addEventListener('activate', function (/** @type {any} */ event) {
  event.waitUntil(
    caches.keys().then(function (cacheNames) {
      return Promise.all(
        cacheNames
          .filter(function (name) { return name !== CACHE_NAME; })
          .map(function (name) { return caches.delete(name); })
      );
    }).then(function () {
      return sw.clients.claim();
    })
  );
});

var STATIC_ASSET_REGEX = /\.(wasm|svg|png|jpg|jpeg|gif|wav|webm|mp3|ogg|woff|woff2|ttf)$/i;

// Cache-First for static media and WASM; Network-First for HTML/JS/JSON (with offline fallback)
self.addEventListener('fetch', function (/** @type {any} */ event) {
  if (event.request.method !== 'GET') return;
  /** @type {URL} */
  var parsedUrl;
  try {
    parsedUrl = new URL(event.request.url);
  } catch (_) {
    return;
  }
  if (
    (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:')
    || parsedUrl.origin !== self.location.origin
    || parsedUrl.hostname === 'tauri.localhost'
  ) {
    return;
  }

  var isStaticAsset = STATIC_ASSET_REGEX.test(parsedUrl.pathname);

  if (isStaticAsset) {
    // Cache-First for static media & wasm binaries
    event.respondWith(
      caches.match(event.request).then(function (cached) {
        if (cached) return cached;
        return fetch(event.request).then(function (networkResponse) {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            var responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // Network-First for HTML/JS/JSON (with offline fallback)
  event.respondWith(
    fetch(event.request)
      .then(function (networkResponse) {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          var responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(function () {
        // When offline or server unreachable, serve from cache
        return caches.match(event.request).then(function (cached) {
          return cached || new Response('Offline', { status: 503, statusText: 'Offline' });
        });
      })
  );
});
