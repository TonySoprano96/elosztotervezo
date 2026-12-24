/* Lakástervező – az egymáson vagy szorosan egymás mellett futó csövek szétterítése az alaprajzon, képernyő nélkül (tests/home.test.js).
   Csak a rajz tolódik el, képpontban: a csövek adatai, a hosszuk és a megfogási pontjaik nem változnak. Kirajzolás: js/home-ui.js (pipeLines, bundleTags). */
(function (root) {
  'use strict';
  var ET = root.ET, NEAR = 9, STEP = 3.6, WIDE = 30, SHORT = 4; // képpont: ennél közelebbi párhuzamosak egy köteg; két vonal távolsága; egy köteg legnagyobb szélessége; ennél rövidebb közös rész nem számít

  /* list: [{ id, segs: [[x0, y0, x1, y1]] }] a csövek vízszintes részei sorban, képpontban (a nulla hosszúak nélkül).
     { by: { id: [a részenkénti eltolás és vonalköz: { d: [dx, dy], step }, vagy null] }, bundles: [{ flat: vízszintes-e, at: a köteg közepe, wide: a szélessége, lo, hi: a legsűrűbb része, n: ott ennyi cső fut }] } */
  ET.pipeLanes = function (list) {
    var all = [], out = { by: Object.create(null), bundles: [] }, rows = [], order = Object.create(null);
    list.forEach(function (p, i) {
      order[p.id] = i;
      out.by[p.id] = p.segs.map(function () { return null; });
      p.segs.forEach(function (s, i) {
        var dx = Math.abs(s[2] - s[0]), dy = Math.abs(s[3] - s[1]), f = dx >= dy; if (Math.min(dx, dy) > .5) return; // a ferde rész nem köteg
        all.push({ id: p.id, i: i, flat: f, at: f ? (s[1] + s[3]) / 2 : (s[0] + s[2]) / 2, lo: f ? Math.min(s[0], s[2]) : Math.min(s[1], s[3]), hi: f ? Math.max(s[0], s[2]) : Math.max(s[1], s[3]), turn: turn(p.segs, i, f) });
      });
    });
    // melyik oldalra ágazik el: a kötegben arra az oldalra kerül, így kevesebb a kereszteződés
    function turn(segs, i, flat) { return [[segs[i - 1], -1], [segs[i + 1], 1]].reduce(function (n, e) { var s = e[0]; if (!s) return n; var d = (flat ? s[3] - s[1] : s[2] - s[0]) * e[1]; return n + (Math.abs(d) < 1 ? 0 : d > 0 ? 1 : -1); }, 0); }
    [true, false].forEach(function (flat) {
      var row = null; all.filter(function (s) { return s.flat === flat; }).sort(function (a, b) { return a.at - b.at; }).forEach(function (s) { if (!row || s.at - row[0].at >= NEAR) rows.push(row = []); row.push(s); });
    });
    rows.forEach(function (row) { // egy vonalon a hosszában összeérő részek
      var part = null, end = -Infinity; row.sort(function (a, b) { return a.lo - b.lo; }).forEach(function (s) { if (!part || s.lo > end - SHORT) { if (part) bundle(part); part = []; end = -Infinity; } part.push(s); end = Math.max(end, s.hi); }); if (part) bundle(part);
    });
    function bundle(part) {
      var ids = [], info = {}, ats = [], mid, step, cuts, best = null, run = null; part.forEach(function (s) { var q = info[s.id]; if (!q) { ids.push(s.id); q = info[s.id] = { turn: 0, len: 0 }; } q.turn += s.turn; q.len += s.hi - s.lo; if (!ats.some(function (v) { return Math.abs(v - s.at) < .5; })) ats.push(s.at); }); if (ids.length < 2) return;
      ids.sort(function (a, b) { var p = info[a], q = info[b], s = Math.sign(p.turn), t = Math.sign(q.turn); return s - t || (s < 0 ? p.len - q.len : q.len - p.len) || order[a] - order[b]; });
      mid = (Math.min.apply(null, ats) + Math.max.apply(null, ats)) / 2; step = Math.min(STEP, WIDE / (ids.length - 1));
      part.forEach(function (s) { var v = mid + (ids.indexOf(s.id) - (ids.length - 1) / 2) * step - s.at; out.by[s.id][s.i] = { d: s.flat ? [0, v] : [v, 0], step: step }; });
      cuts = part.reduce(function (l, s) { return l.concat(s.lo, s.hi); }, []).sort(function (a, b) { return a - b; });
      cuts.slice(1).forEach(function (hi, i) { // a legsűrűbb, azon belül a leghosszabb rész
        var lo = cuts[i], on = {}, n; if (hi - lo < .5) return; part.forEach(function (s) { if (s.lo <= lo + .1 && s.hi >= hi - .1) on[s.id] = 1; }); n = Object.keys(on).length;
        if (run && run.n === n && Math.abs(run.hi - lo) < .5) run.hi = hi; else run = { n: n, lo: lo, hi: hi }; if (!best || n > best.n || n === best.n && run.hi - run.lo > best.hi - best.lo) best = run;
      });
      if (best && best.n > 1) out.bundles.push({ flat: part[0].flat, at: mid, wide: (ids.length - 1) * step, lo: best.lo, hi: best.hi, n: best.n });
    }
    return out;
  };
  /* Egy cső eltolt vonala: részenként a két végpont. Merőleges sarkon a két eltolás összeadódik, egy egyenesben futó részek közt kis lépcső van; a cső két vége a helyén marad.
     [{ i: a rész sorszáma, pts: [[x, y]] }] */
  ET.lanePath = function (segs, lanes) {
    function off(i) { return lanes[i] ? lanes[i].d : [0, 0]; } function flat(s) { return Math.abs(s[2] - s[0]) >= Math.abs(s[3] - s[1]); }
    function joint(i) { var a = segs[i], b = segs[i + 1], p = off(i), q = off(i + 1); return flat(a) !== flat(b) ? [[a[2] + p[0] + q[0], a[3] + p[1] + q[1]]] : [[a[2] + p[0], a[3] + p[1]], [b[0] + q[0], b[1] + q[1]]]; }
    return segs.map(function (s, i) {
      var o = off(i), pts = [], j; if (i) { j = joint(i - 1); pts.push(j[j.length - 1]); } else { pts.push([s[0], s[1]]); if (o[0] || o[1]) pts.push([s[0] + o[0], s[1] + o[1]]); }
      if (i < segs.length - 1) { j = joint(i); pts.push(j[0]); if (j.length > 1) pts.push(j[1]); } else { pts.push([s[2] + o[0], s[3] + o[1]]); if (o[0] || o[1]) pts.push([s[2], s[3]]); }
      return { i: i, pts: pts };
    });
  };
  // Hány cső éri el közvetlenül a szerelvényt
  ET.pipesAt = function (home, id) { return (home.pipes || []).filter(function (c) { return c.a === id || c.b === id; }).length; };
})(typeof globalThis !== 'undefined' ? globalThis : this);
