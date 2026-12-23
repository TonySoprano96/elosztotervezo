/* Offline működés: a program fájljait a készülék eltárolja.
   Új változat kiadásakor a VERSION számot növelni kell. */
var VERSION = 'v7';
var CACHE = 'elosztotervezo-' + VERSION;
var FILES = ['./', 'index.html', 'css/app.css', 'fonts/barlow-latin-400-normal.woff2', 'fonts/barlow-latin-ext-400-normal.woff2', 'fonts/barlow-latin-500-normal.woff2', 'fonts/barlow-latin-ext-500-normal.woff2', 'fonts/barlow-latin-600-normal.woff2', 'fonts/barlow-latin-ext-600-normal.woff2', 'fonts/barlow-latin-700-normal.woff2', 'fonts/barlow-latin-ext-700-normal.woff2', 'js/data.js', 'js/core.js', 'js/oneline.js', 'js/view3d.js', 'js/home-data.js', 'js/home.js', 'js/home-draw.js', 'js/home-pipe.js', 'js/home-speech.js', 'js/home3d.js', 'js/pen.js', 'js/home-ui.js', 'js/app.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-512-maskable.png'];

// reload: a böngésző saját gyorsítótárából ne kerülhessen régi fájl az új változatba
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('elosztotervezo-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Előbb a tárolt változat (gyors, offline is megy), közben a háttérben frissít
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(e.request).then(function (res) { if (res && res.ok) c.put(e.request, res.clone()); return res; }).catch(function () { return hit; });
      return hit || net;
    });
  }));
});
