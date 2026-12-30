/* Offline működés: a program fájljait a készülék eltárolja.
   Új változat kiadásakor a VERSION számot növelni kell. */
var VERSION = 'v57-opt3';
var CACHE = 'elosztotervezo-' + VERSION;
var FILES = ['./', 'index.html', 'css/app.css', 'js/data.js', 'js/core.js', 'js/oneline.js', 'js/view3d.js', 'js/home-data.js', 'js/home.js', 'js/home-zone.js', 'js/home-draw.js', 'js/home-pipe.js', 'js/home-split.js', 'js/home-circuit.js', 'js/home-circuit-ui.js', 'js/home-wire.js', 'js/home-wire-ui.js', 'js/home-measure.js', 'js/home-bom.js', 'js/home-box.js', 'js/home-box-ui.js', 'js/home-zone-ui.js', 'js/home-lanes.js', 'js/home-same.js', 'js/home-pair.js', 'js/home-sample.js', 'js/home-scan.js', 'js/home-pair-ui.js', 'js/home-pull.js', 'js/home-info.js', 'js/home-info-ui.js', 'js/home-pull-ui.js', 'js/home-plan.js', 'js/board-wire.js', 'js/board-diff.js', 'js/home-plan-ui.js', 'js/home-route.js', 'js/home-night.js', 'js/doc-full.js', 'js/doc-plan.js', 'js/home-star.js', 'js/home-ring.js', 'js/home-auto.js', 'js/home-optimize.js', 'js/home-auto-ui.js', 'js/home-speech.js', 'js/home3d-tube.js', 'js/home3d.js', 'js/pen.js', 'js/home3d-room.js', 'js/home3d-route.js', 'js/home3d-edit.js', 'js/home-ui.js', 'js/app.js', 'manifest.webmanifest',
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
