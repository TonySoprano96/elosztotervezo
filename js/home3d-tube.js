/* Lakástervező – a csövek térbeli rajza, képernyő nélkül (tests/home.test.js): az egymáson futók szétterítése, a hajlítási ív, az erek helye. A megjelenítés: js/home3d.js.
   Csak a rajz tolódik el: a csövek adatai, a hosszuk (ET.pipeShape) és a megfogási pontjaik nem változnak.

   Egy pont helye a képen: p + v * s. p: a hely mm-ben, a valós távolságra lévő szomszédokkal; v: a szétterítés iránya; s: ET.tubeScale(kamera), messziről nézve 1-nél nagyobb,
   mert a 16 mm-es csövek különben egyetlen vonalnak látszanának. Közelről s = 1: minden a valós méretében áll.
   ET.tubeLanes(részek, falak) → részenként { p, v, n: hány cső fut együtt }, vagy null, ha a rész egyedül fut. részek: az ET.home3dPipes parts listája, falak: ET.wallSides
   ET.tubePath(részek, sávok) → a rajzolandó egyenes darabok: [{ i: melyik részé, a, b: { p, v } a két vége }], a sarkokon ívvel, a két végén a szerelvényig vezetve */
(function (root) {
  'use strict';
  var ET = root.ET;
  // Csak a rajzhoz, mm. gap: két szomszédos cső fala között; size: ismeretlen méretű cső; near: ennél közelebbi párhuzamosak egy köteg; bend: a hajlítás sugara, a csőátmérő ennyiszerese
  // (Szilveszter, 2026-12-24); arc: egy ív ennyi egyenesből; wide: messziről ennél több cső már nem szélesíti a köteget; px, clear: két cső távolsága a képen, és ugyanez röntgennél, CSS képpont
  var D = ET.TUBE_DRAW = { gap: 10, size: 20, near: 30, bend: 3, arc: 4, wide: 5, px: 4.2, clear: 7.6 };
  var AX = ['x', 'y', 'z'];

  function dirOf(g) { // melyik tengely mentén fut; ferdénél null
    var d = AX.map(function (k) { return g.to[k] - g.from[k]; }), on = d.map(function (v) { return Math.abs(v) > .5; }); if (on.filter(Boolean).length !== 1) return null; var i = on.indexOf(true); return { i: i, s: d[i] > 0 ? 1 : -1 };
  }
  ET.tubeScale = function (cam) { return Math.max(1, (cam.xray ? D.clear : D.px) * cam.mm / (D.size + D.gap)); };

  ET.tubeLanes = function (parts, sides) {
    var out = parts.map(function () { return null; }), rows = {}, dirs = parts.map(dirOf), order = {};
    parts.forEach(function (g, i) { if (order[g.pipe] === undefined) order[g.pipe] = i; });
    // merre térül szét: falon a fal síkjában, aljzatban és födémben vízszintesen
    function across(g, k) {
      if (k !== 2) return g.on === 'fal' ? 2 : 1 - k; var s = sides.filter(function (s) { var x = s.axis === 'x'; return Math.abs((x ? g.from.y : g.from.x) - s.at) < 1 && (x ? g.from.x : g.from.y) >= s.lo - 1 && (x ? g.from.x : g.from.y) <= s.hi + 1; }); // sarokban a szomszéd részek iránya dönt
      return s.length && s.every(function (q) { return q.axis === s[0].axis; }) ? s[0].axis === 'x' ? 0 : 1 : null;
    }
    parts.forEach(function (g, i) {
      var d = dirs[i], k, w, o, key; if (!d) return; k = d.i; w = across(g, k);
      if (w === null) [i - 1, i + 1].some(function (j) { if (parts[j] && parts[j].pipe === g.pipe && dirs[j] && dirs[j].i !== 2 && parts[j].on === 'fal') { w = dirs[j].i; return true; } return false; }); if (w === null) w = 0;
      o = 3 - k - w; key = k + ' ' + w + ' ' + Math.round(g.from[AX[o]] / 5); // közös síkban
      (rows[key] = rows[key] || []).push({ i: i, id: g.pipe, k: k, w: w, at: g.from[AX[w]], lo: Math.min(g.from[AX[k]], g.to[AX[k]]), hi: Math.max(g.from[AX[k]], g.to[AX[k]]), size: g.size || D.size, turn: turn(i, k, w), len: Math.abs(g.to[AX[k]] - g.from[AX[k]]) });
    });
    // melyik oldalra kanyarodik el: a kötegben arra az oldalra kerül, így kevesebb a kereszteződés
    function turn(i, k, w) {
      return [-1, 1].reduce(function (n, e) {
        for (var j = i + e; parts[j] && parts[j].pipe === parts[i].pipe; j += e) { var d = parts[j].to[AX[w]] - parts[j].from[AX[w]]; if (Math.abs(d) > .5) return n + (d * e > 0 ? 1 : -1); if (dirs[j] && dirs[j].i !== k) return n; } return n;
      }, 0);
    }
    Object.keys(rows).forEach(function (key) {
      var row = null; rows[key].sort(function (a, b) { return a.at - b.at; }).forEach(function (s) { if (!row || s.at - row[0].at >= D.near) { if (row) split(row); row = []; } row.push(s); }); if (row) split(row);
    });
    function split(row) { // a hosszában összeérő részek
      var part = null, end = 0; row.sort(function (a, b) { return a.lo - b.lo; }).forEach(function (s) { if (!part || s.lo > end - 1) { if (part) bundle(part); part = []; end = s.hi; } part.push(s); end = Math.max(end, s.hi); }); if (part) bundle(part);
    }
    function bundle(part) {
      var by = {}, ids = [], mid, sum = 0, last = null, lo = Infinity, hi = -Infinity, soft;
      part.forEach(function (s) { var q = by[s.id]; if (!q) { q = by[s.id] = { id: s.id, turn: 0, len: 0, size: s.size }; ids.push(q); } q.turn += s.turn; q.len += s.len; lo = Math.min(lo, s.at); hi = Math.max(hi, s.at); }); if (ids.length < 2) return;
      ids.sort(function (a, b) { var s = Math.sign(a.turn), t = Math.sign(b.turn); return s - t || (s < 0 ? a.len - b.len : b.len - a.len) || order[a.id] - order[b.id]; });
      ids.forEach(function (q) { if (last) sum += (last.size + q.size) / 2 + D.gap; q.at = sum; last = q; }); mid = (lo + hi) / 2 - sum / 2; soft = Math.min(1, D.wide / (ids.length - 1));
      part.forEach(function (s) { var a = by[s.id].at, p = [0, 0, 0], v = [0, 0, 0]; v[s.w] = (a - sum / 2) * soft; p[s.w] = mid + a - s.at - v[s.w]; out[s.i] = { p: p, v: v, n: ids.length }; });
    }
    return out;
  };

  ET.tubePath = function (parts, lanes) {
    var out = [], Z = [0, 0, 0];
    function P(q) { return [q.x, q.y, q.z]; } function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; } function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function off(i, k) { return lanes[i] ? lanes[i][k] : Z; } function unit(g) { var a = P(g.from), b = P(g.to), l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1; return { l: l, d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l] }; }
    // A sarok két oldalán az eltolás: a másik rész irányába eső közös, a kettőre merőleges részenként más lehet
    function joint(i, j, k, square) { var a = off(i, k), b = off(j, k); if (!square) return [a, b]; var u = unit(parts[i]).d, w = unit(parts[j]).d, x = dot(b, u), y = dot(a, w); return [0, 1].map(function (n) { var o = n ? b : a; return [0, 1, 2].map(function (m) { return o[m] + (n ? w[m] * y : u[m] * x); }); }); }
    function same(a, b) { return Math.abs(a.p[0] - b.p[0]) + Math.abs(a.p[1] - b.p[1]) + Math.abs(a.p[2] - b.p[2]) + Math.abs(a.v[0] - b.v[0]) + Math.abs(a.v[1] - b.v[1]) + Math.abs(a.v[2] - b.v[2]) < .01; }
    function put(i, a, b) { if (!same(a, b)) out.push({ i: i, a: a, b: b }); }
    for (var i = 0, at = null; i < parts.length; i++) {
      var g = parts[i], q = parts[i + 1], next = !!q && q.pipe === g.pipe && Math.abs(g.to.x - q.from.x) + Math.abs(g.to.y - q.from.y) + Math.abs(g.to.z - q.from.z) < 1, me = unit(g), a, b, u, w, square, r, c, e, n;
      if (!at) { at = { p: P(g.from), v: Z }; a = { p: add(P(g.from), off(i, 'p')), v: off(i, 'v') }; put(i, at, a); at = a; }
      if (!next) { b = { p: add(P(g.to), off(i, 'p')), v: off(i, 'v') }; put(i, at, b); put(i, b, { p: P(g.to), v: Z }); at = null; continue; }
      w = unit(q); square = Math.abs(dot(me.d, w.d)) < .01; u = joint(i, i + 1, 'p', square); c = joint(i, i + 1, 'v', square); a = { p: add(P(g.to), u[0]), v: c[0] }; b = { p: add(P(g.to), u[1]), v: c[1] };
      if (!square || !same(a, b)) { put(i, at, a); put(i, a, b); at = b; continue; }
      r = Math.min(D.bend * (g.size || D.size), me.l / 2, w.l / 2); e = [0, 1, 2].map(function (m) { return a.p[m] - me.d[m] * r + w.d[m] * r; }); // az ív középpontja
      for (n = 0; n <= D.arc; n++) { u = n / D.arc * Math.PI / 2; b = { p: [0, 1, 2].map(function (m) { return e[m] - w.d[m] * r * Math.cos(u) + me.d[m] * r * Math.sin(u); }), v: a.v }; put(i, at, b); at = b; }
    }
    return out;
  };

  // Egy ér kötésekkel követett útja ugyanazt a görbített, szétterített geometriát kapja, mint a rendes csőrajz.
  // A biztos és a javasolt szakasz szétválik; a nem ábrázolható cső nem kap kitalált geometriát.
  ET.home3dTraceParts = function (model, trace) {
    var by = new Map(), found = new Set(), out = { parts: [], missing: [] };
    (trace.segments || []).forEach(function (s) { by.set(s.pipe, !!(by.get(s.pipe) || s.proposed || s.guess)); });
    ET.tubePath(model.pipes, model.lanes).forEach(function (d) {
      var g = model.pipes[d.i]; if (!by.has(g.pipe)) return;
      found.add(g.pipe); out.parts.push({ pipe: g.pipe, on: g.on, proposed: by.get(g.pipe), a: d.a, b: d.b });
    });
    by.forEach(function (_, id) { if (!found.has(id)) out.missing.push(id); });
    return out;
  };

  // Képernyő koordinátái a pillanatnyi kamerával; a szűrt felületek továbbra sem jelennek meg.
  ET.home3dTraceProjection = function (parts, cam, hidden) {
    var k = ET.tubeScale(cam), out = { solid: '', proposed: '' }, last = {};
    function spot(e) { return ET.home3dSpot(cam, e.p.map(function (n, j) { return n + e.v[j] * k; })); }
    parts.forEach(function (d) {
      if (hidden && hidden[d.on]) return; var a = spot(d.a), b = spot(d.b); if (!a || !b) return;
      var kind = d.proposed ? 'proposed' : 'solid', start = a.map(function (n) { return n.toFixed(1); }).join(' '), end = b.map(function (n) { return n.toFixed(1); }).join(' ');
      out[kind] += (last[kind] && last[kind].pipe === d.pipe && last[kind].end === start ? '' : 'M' + start) + 'L' + end; last[kind] = { pipe: d.pipe, end: end };
    }); return out;
  };

  // Ahol a falban egy vízszintes és egy függőleges cső keresztezi egymást, tehát mélyebb horony kell: [{ a, b: a két cső, x, y, z }]. Egymás mellé rendezett csövek vége nem számít annak
  ET.pipeCrossings = function (parts) {
    var out = [], up = [], flat = [], seen = {}, NEAR = 60; parts.forEach(function (g) { var d = g.on === 'fal' && dirOf(g); if (d) (d.i === 2 ? up : flat).push({ g: g, k: d.i }); });
    flat.forEach(function (f) { var g = f.g, k = AX[f.k], o = AX[1 - f.k], lo = Math.min(g.from[k], g.to[k]) + NEAR, hi = Math.max(g.from[k], g.to[k]) - NEAR; up.forEach(function (v) {
      var u = v.g, id = [g.pipe, u.pipe].sort().join('|'); if (seen[id] || u.pipe === g.pipe || Math.abs(u.from[o] - g.from[o]) > 1 || u.from[k] < lo || u.from[k] > hi || g.from.z < Math.min(u.from.z, u.to.z) + NEAR || g.from.z > Math.max(u.from.z, u.to.z) - NEAR) return;
      seen[id] = true; out.push({ a: g.pipe, b: u.pipe, x: u.from.x, y: u.from.y, z: g.from.z });
    }); }); return out;
  };

  // Az erek helye a cső keresztmetszetén, a cső fél szélességének arányában: { at: a közepe −1 és 1 között, half }
  ET.tubeCores = function (n) { var h = Math.min(.24, .78 / Math.max(1, n)), out = []; for (var i = 0; i < n; i++) out.push({ at: n > 1 ? (i / (n - 1) * 2 - 1) * (.8 - h) : 0, half: h }); return out; };
})(typeof globalThis !== 'undefined' ? globalThis : this);
