/* Lakástervező – nyomvonal-ajánlások, képernyő nélkül (tests/home.test.js). Csak jelez: semmit nem tilt, nem módosít, és nem számít hibának.
   A határok a Beállítások rules.tip… mezői (js/data.js), átírhatók; üresen vagy 0-val az az ajánlás ki van kapcsolva.
   Forrás: német lakásvillamossági ajánlás (távolságok, húzódoboz), az MSZ HD 60364-7-701 kivonata (fürdő), falhorony: külföldi nemzeti melléklet, a magyar nincs ellenőrizve.
   Az érvényes szabvány szövegét nem láttuk, ezért a program sosem mondja, hogy valami „megfelel a szabványnak”. */
(function (root) {
  'use strict';
  var ET = root.ET, LONG = 1250; // mm; ennél rövidebb vízszintes horony mélyebb is lehet

  function num(v) { return String(v).replace('.', ','); }
  // Az ajánlások sorrendben. text: egy csőnél, many: n csőnél
  var TIPS = {
    furdo: { text: function (R) { return 'Fürdő falában megy. A kád és a zuhany mellett legalább ' + num(R.tipBath) + ' cm mélyen legyen.'; }, many: function (n, R) { return n + ' cső fürdő falában megy. A kád és a zuhany mellett legalább ' + num(R.tipBath) + ' cm mélyen legyen.'; } },
    horony: { text: function (R) { return 'Hosszan, vízszintesen megy a falban, és vastagabb ' + num(R.tipGroove) + ' mm-nél. Teherhordó falba statikus nélkül ne vésd, inkább aljzatban vagy födémben vidd.'; }, many: function (n, R) { return n + ' cső hosszan, vízszintesen megy a falban, és vastagabb ' + num(R.tipGroove) + ' mm-nél. Teherhordó falba statikus nélkül ne vésd, inkább aljzatban vagy födémben vidd.'; } },
    huzo: { text: function (R, why) { return 'Húzódoboz jöhet szóba: ' + why + '.'; }, many: function (n, R) { return n + ' csőnél húzódoboz jöhet szóba: ' + [R.tipPull ? num(R.tipPull) + ' m-nél hosszabb' : '', R.tipBends ? R.tipBends + '-nél több irányváltás van benne' : ''].filter(Boolean).join(', vagy ') + '.'; } },
    szel: { text: function (R) { return 'Függőlegesen ' + num(R.tipEdge) + ' cm-nél közelebb megy a sarokhoz, ajtóhoz vagy ablakhoz.'; }, many: function (n, R) { return n + ' cső függőlegesen ' + num(R.tipEdge) + ' cm-nél közelebb megy a sarokhoz, ajtóhoz vagy ablakhoz.'; } },
    aljzat: { text: function (R) { return 'Az aljzatban ' + num(R.tipFloor) + ' cm-nél közelebb fut a falhoz.'; }, many: function (n, R) { return n + ' cső az aljzatban ' + num(R.tipFloor) + ' cm-nél közelebb fut a falhoz.'; } }
  };
  function bath(room) { return /fürd|zuhany/i.test(room.name || ''); }
  // Hányszor vált irányt a cső
  function bends(path) {
    var n = 0, last = null; (path || []).forEach(function (p, i, l) {
      var q = l[i - 1], d, v; if (!q) return; v = ['x', 'y', 'z'].map(function (k) { return p[k] - q[k]; }); d = Math.hypot(v[0], v[1], v[2]); if (!d) return; v = v.map(function (x) { return x / d; });
      if (last && v[0] * last[0] + v[1] * last[1] + v[2] * last[2] < .999) n++; last = v;
    }); return n;
  }

  /* Egy cső ajánlásai: [{ code, text }]. R: a Beállítások rules része; shape: ET.pipeShape, geo: ET.routeGeo, ha már megvan */
  ET.routeTips = function (home, pipe, lay, R, shape, geo) {
    var out = [], hit = {}; shape = shape || ET.pipeShape(home, pipe, lay); geo = geo || ET.routeGeo(lay);
    function add(code, why) { if (!hit[code]) { hit[code] = true; out.push({ code: code, text: TIPS[code].text(R, why) }); } }
    shape.legs.forEach(function (g) {
      if (!g.len || g.from.x === null || g.to.x === null) return; var a = g.from, b = g.to, up = a.x === b.x && a.y === b.y, k = a.y === b.y ? 'x' : a.x === b.x ? 'y' : null;
      if (g.on === 'fal') {
        // a falak, amelyeknek a síkjában megy; a sarokban lévő függőleges rész mindkettőé
        var on = geo.sides.filter(function (s) { var o = s.axis === 'x' ? 'y' : 'x', m = (a[s.axis] + b[s.axis]) / 2; return (up || k === s.axis) && a[o] === s.at && m >= s.lo && m <= s.hi; });
        if (R.tipBath && on.some(function (s) { var m = (a[s.axis] + b[s.axis]) / 2; return bath(s.item.room) || (geo.back[s.id] || []).some(function (c) { return bath(c.room) && m >= c.lo && m <= c.hi; }); })) add('furdo');
        if (R.tipGroove && pipe.size > R.tipGroove && !up && a.z === b.z && g.len > LONG && on.some(function (s) { return !ET.splitOf(home, s.id); })) add('horony');
        if (R.tipEdge && up && a.z !== null && b.z !== null && on.some(function (s) {
          var u = a[s.axis], near = R.tipEdge * 10, z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z); if (u - s.lo < near || s.hi - u < near) return true;
          return s.item.room.openings.some(function (o) {
            if (o.wall !== s.id || o.left === null || !o.width) return false; var p = s.start + s.step * o.left, q = p + s.step * o.width, low = o.type && ET.OPENINGS[o.type].sill ? o.sill || 0 : 0, top = o.height === null ? Infinity : low + o.height;
            return z1 > low && z0 < top && u > Math.min(p, q) - near && u < Math.max(p, q) + near;
          });
        })) add('szel');
      } else if (g.on === 'aljzat' && R.tipFloor && k && !up) geo.sides.forEach(function (s) {
        var o = k === 'x' ? 'y' : 'x', near = R.tipFloor * 10; if (s.axis === k && Math.abs(a[o] - s.at) < near && Math.min(Math.max(a[k], b[k]), s.hi) - Math.max(Math.min(a[k], b[k]), s.lo) > near) add('aljzat');
      });
    });
    var n = bends(shape.path), far = R.tipPull && shape.known > R.tipPull * 1000, many = R.tipBends && n > R.tipBends;
    if (far || many) add('huzo', [far ? num(R.tipPull) + ' m-nél hosszabb' : '', many ? n + ' irányváltás van benne' : ''].filter(Boolean).join(', és '));
    return Object.keys(TIPS).reduce(function (l, c) { return l.concat(out.filter(function (x) { return x.code === c; })); }, []);
  };
  // A falak és a túloldaluk, hogy sok csőnél csak egyszer kelljen számolni
  ET.routeGeo = function (lay) {
    var back = {}; ET.wallContacts(lay).forEach(function (c) { [[c.a, c.b], [c.b, c.a]].forEach(function (e) { (back[e[0].id] = back[e[0].id] || []).push({ room: e[1].item.room, lo: c.lo, hi: c.hi }); }); });
    return { sides: ET.wallSides(lay), back: back };
  };
  // Több cső ajánlásai fajtánként egy sorban: [{ code, n, text, pipes: azonosítók }]
  ET.routeSummary = function (home, ids, lay, R) {
    var by = {}, geo = ET.routeGeo(lay); (home.pipes || []).forEach(function (c) { if (ids && ids.indexOf(c.id) < 0) return; ET.routeTips(home, c, lay, R, null, geo).forEach(function (t) { (by[t.code] = by[t.code] || []).push(c.id); }); });
    return Object.keys(TIPS).filter(function (c) { return by[c]; }).map(function (c) { return { code: c, n: by[c].length, text: TIPS[c].many(by[c].length, R), pipes: by[c] }; });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
