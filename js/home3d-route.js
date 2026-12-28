/* Lakástervező – a cső útja a 3D képen végighúzott vonal szerint: a számítás, képernyő nélkül (tests/home.test.js). A mozdulatot a js/home3d-edit.js kezeli.
   Szilveszter, 2026-12-28: két szerelvényt összekötve „nem tudom állítani, hogy hova menjen”; a tollal a fal mentén húzta végig, merre menjen.
   ET.home3dStroke(modell, home, kamera, vonal: [[sx, sy], …], { a, b: a két szerelvény azonosítója, b lehet null }) → { vias: [{ on, room, wall, at, height } vagy { on, room, x, y }] }
     A vonalat a falakra illeszti: egy fal a lábánál, a csövezés magasságában vagy a felületén is végighúzható, a képen a legközelebbi számít. Ami minden faltól messze van, a födémben (ha a cső egyik vége
     a mennyezeten van), különben az aljzatban megy.
   ET.home3dRoute(home, elrendezés, { a, b }, vias, { straight }) → { runs }, vagy { text }: a cső a pontokon át, 90 fokban, a falban a csövezés magasságában. Ami pont nélkül is ugyanarra megy, abból a pont kimarad. */
(function (root) {
  'use strict';
  var ET = root.ET, FAR = 34, STEP = 12, SHORT = 250; // képpont: ennél messzebb a vonal már nem a falé; ilyen sűrűn nézi; mm: ennél rövidebb érintés nem számít
  function num(v) { return typeof v === 'number'; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function roomOf(home, id) { return home.rooms.filter(function (r) { return r.id === id; })[0]; }
  function level(home, id) { var u = ET.pipeUnder(home, [id], ET.pipeBelow(home)); return u.code ? null : u.height; }
  function place(s, at, z) { var u = s.start + s.step * at; return s.axis === 'x' ? [u, s.at, z] : [s.at, u, z]; }
  function spread(line) { // egyenletesen, legfeljebb 90 pont
    var out = [line[0]], sum = 0, i, d, gap, left, p, q; for (i = 1; i < line.length; i++) sum += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); gap = Math.max(STEP, sum / 90); left = gap;
    for (i = 1; i < line.length; i++) { p = line[i - 1]; q = line[i]; d = Math.hypot(q[0] - p[0], q[1] - p[1]); while (d >= left && d > 0) { p = [p[0] + (q[0] - p[0]) * left / d, p[1] + (q[1] - p[1]) * left / d]; out.push(p); d = Math.hypot(q[0] - p[0], q[1] - p[1]); left = gap; } left -= d; }
    return out.concat([line[line.length - 1]]);
  }

  ET.home3dStroke = function (m, home, cam, line, o) {
    var A = ET.fittingById(home, o.a), B = o.b && ET.fittingById(home, o.b), pts = spread(line), slab = A && A.on !== 'fal' || B && B.on !== 'fal' ? 'fodem' : 'aljzat', gap = 0, states = [], contacts = ET.wallContacts(m.lay);
    m.shapes.forEach(function (r) {
      var h = level(home, r.room.id), n = r.sides.length; r.sides.forEach(function (s, i) {
        var len = s.hi - s.lo; if (!(len > 0)) return; [0, h].forEach(function (z, k) { if (z === null) return; var p = ET.home3dSpot(cam, place(s, 0, z)), q = ET.home3dSpot(cam, place(s, len, z)); if (p && q) states.push({ s: s, room: r.room.id, i: i, n: n, len: len, ref: k ? 'fent' : 'lent', p: p, q: q }); });
        states.push({ s: s, room: r.room.id, i: i, n: n, len: len, ref: 'lap' });
        [A, B].forEach(function (F) { if (!F || F.on !== 'fal' || F.wall !== s.id || !num(F.at) || h === null) return; var p = ET.home3dSpot(cam, place(s, F.at, 0)), q = ET.home3dSpot(cam, place(s, F.at, h)); if (p && q) states.push({ s: s, room: r.room.id, i: i, n: n, len: len, ref: 'fent', p: p, q: q, fix: F.at }); }); // a szerelvénynél függőlegesen
      });
    });
    var FREE = states.push({ s: null, ref: 'szabad' }) - 1, faces = pts.map(function (p) { return ET.home3dFace(m, cam, p[0], p[1]); });
    pts.forEach(function (p, k) { if (k) gap += Math.hypot(p[0] - pts[k - 1][0], p[1] - pts[k - 1][1]) / (pts.length - 1); });
    var MOST = A && A.on !== 'fal' && B && B.on !== 'fal' ? 8 : FAR;
    function look(S, k) { // { c: mennyire illik ide a vonal, at: hol a falon }
      var p = pts[k], a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], f = faces[k], dx, dy, l, t, d, turn;
      if (!S.s) return { c: Math.min(MOST, A && A.on !== 'fal' ? 6 + k * gap / 6 : FAR, B && B.on !== 'fal' ? 6 + (pts.length - 1 - k) * gap / 6 : FAR), at: null }; // a mennyezeti szerelvénytől a falig szabadon
      if (S.ref === 'lap') { if (!f.face || f.wall !== S.s.id || f.room !== S.room) return null; return { c: 7, at: clamp(((S.s.axis === 'x' ? f.x : f.y) - S.s.start) * S.s.step, 0, S.len) }; }
      dx = S.q[0] - S.p[0]; dy = S.q[1] - S.p[1]; l = Math.hypot(dx, dy); if (l < 2) return null; t = clamp(((p[0] - S.p[0]) * dx + (p[1] - S.p[1]) * dy) / l / l, 0, 1); d = Math.hypot(S.p[0] + dx * t - p[0], S.p[1] + dy * t - p[1]); if (d > 2 * FAR) return null;
      turn = Math.hypot(b[0] - a[0], b[1] - a[1]); turn = turn ? Math.abs((b[0] - a[0]) * dy - (b[1] - a[1]) * dx) / turn / l : 0; return { c: d + 16 * turn + (S.ref === 'fent' ? 2 : 0), at: S.fix === undefined ? t * S.len : S.fix };
    }
    function next(S, i, T, j) { // mennyire természetes innen oda menni
      if (i === j) return 0; if (!S.s || !T.s) { var x = (S.s ? S : T).room; return 24 + ([A, B].some(function (F) { return F && F.on !== 'fal' && F.room === x; }) ? 0 : 36); } var c = S.ref === T.ref ? 0 : 30, d; if (S.s === T.s) return c;
      if (S.room === T.room) { d = Math.abs(S.i - T.i); return c + (d === 1 || d === S.n - 1 ? 6 : 90); }
      if (S.s.axis === T.s.axis && S.s.at === T.s.at && S.s.out === T.s.out) return c + 14;
      if (contacts.some(function (k) { return k.a.id === S.s.id && k.b.id === T.s.id || k.b.id === S.s.id && k.a.id === T.s.id; })) return c + 20;
      return c + (contacts.some(function (k) { var x = k.a.item.room.id, y = k.b.item.room.id; return x === S.room && y === T.room || y === S.room && x === T.room; }) ? 26 : 90);
    }
    function tie(S, F) { return !F ? 0 : !S.s ? (F.on === 'fal' ? 60 : 0) : F.on !== 'fal' ? 50 : F.wall === S.s.id ? 0 : F.room === S.room ? 20 : 60; }
    // A legjobban illő fal-sorozat az egész vonalra egyszerre: így egy odébb csúszott pont nem ugrik át másik falra
    var cost = [], from = [], seen = [], jump = states.map(function (S, i) { return states.map(function (T, j) { return next(S, i, T, j); }); }), k, i, j, b;
    pts.forEach(function (p, k) {
      var now = [], back = [], at = []; states.forEach(function (T, j) {
        var v = look(T, k), best = Infinity, w = -1; at.push(v && v.at); if (!v) { now.push(Infinity); back.push(-1); return; }
        if (!k) best = tie(T, A); else for (i = 0; i < states.length; i++) if (cost[k - 1][i] + jump[i][j] < best) { best = cost[k - 1][i] + jump[i][j]; w = i; }
        now.push(best + v.c + (k === pts.length - 1 ? tie(T, B) : 0)); back.push(w);
      }); cost.push(now); from.push(back); seen.push(at);
    });
    b = 0; cost[pts.length - 1].forEach(function (c, i) { if (c < cost[pts.length - 1][b]) b = i; }); var way = []; for (k = pts.length - 1; k >= 0; k--) { way[k] = b; b = from[k][b]; }
    // Szakaszok falanként
    var parts = [], vias = []; way.forEach(function (j, k) { var S = states[j], l = parts[parts.length - 1], q = { at: seen[k][j], p: pts[k] }; if (l && (l.S.s ? S.s === l.S.s : !S.s)) l.l.push(q); else parts.push({ S: S, l: [q] }); });
    parts = parts.filter(function (g, i) { return !g.S.s || parts.length < 2 || Math.abs(g.l[g.l.length - 1].at - g.l[0].at) >= SHORT || i === parts.length - 1 && B && B.wall === g.S.s.id || !i && A && A.wall === g.S.s.id; });
    if (parts.length > 1 && !parts[0].S.s && A.on !== 'fal' && parts[1].S.room === A.room) parts.shift(); // a szerelvényhez tartozó falig a cső magától, merőlegesen megy
    if (parts.length > 1 && !parts[parts.length - 1].S.s && B && B.on !== 'fal' && parts[parts.length - 2].S.room === B.room) parts.pop();
    parts.forEach(function (g, i) {
      var s = g.S.s, l = g.l, h, one, z, hit = [];
      if (s) { h = level(home, g.S.room); one = function (at) { return { on: 'fal', room: g.S.room, wall: s.id, at: Math.round(at / 10) * 10, height: h }; }; hit = [one(l[0].at)]; if (Math.abs(l[l.length - 1].at - l[0].at) >= 100) hit.push(one(l[l.length - 1].at)); vias = vias.concat(hit); return; }
      z = slab === 'fodem' ? null : 0; l.forEach(function (q) { // szabadon: a töréspontok
        var f = z === null ? ET.home3dOn(m, ET.home3dRay(cam, q.p[0], q.p[1]), { z: A && A.on !== 'fal' && roomOf(home, A.room).height || B && B.on !== 'fal' && roomOf(home, B.room).height || 0 }) : ET.home3dOn(m, ET.home3dRay(cam, q.p[0], q.p[1]), { z: 0 }), r = f && ET.aimPipe(home, m.lay, slab, { x: f.x, y: f.y }, { snap: false, tol: 0, reach: 300, near: [] }); if (r) hit.push(Object.assign({ on: slab, X: f.x, Y: f.y }, r.place));
      }); vias = vias.concat(bends(hit, i === 0, i === parts.length - 1 && !!B));
    });
    return { vias: vias };
  };
  // A szabad rész töréspontjai: ahol a vonal 300 mm-nél jobban eltér az egyenestől; a szerelvényhez tartozó vége kimarad
  function bends(l, first, last) {
    if (l.length < 2) return []; function cut(i, j) { var a = l[i], b = l[j], n = Math.hypot(b.X - a.X, b.Y - a.Y) || 1, m = 0, w = -1, k, d; for (k = i + 1; k < j; k++) { d = Math.abs((l[k].X - a.X) * (b.Y - a.Y) - (l[k].Y - a.Y) * (b.X - a.X)) / n; if (d > m) { m = d; w = k; } } return m > 300 ? cut(i, w).concat([w], cut(w, j)) : []; }
    var keep = cut(0, l.length - 1); if (!first) keep.unshift(0); if (!last) keep.push(l.length - 1); if (Math.hypot(l[l.length - 1].X - l[0].X, l[l.length - 1].Y - l[0].Y) < 2 * SHORT && !keep.length) return [];
    return keep.map(function (k) { var q = l[k]; return { on: q.on, room: q.room, x: q.x, y: q.y, X: q.X, Y: q.Y }; });
  }

  ET.home3dRoute = function (home, lay, ends, vias, o) {
    var A = ET.fittingById(home, ends.a), B = ends.b && ET.fittingById(home, ends.b), bad = '', i, base, r, l, sides = ET.wallSides(lay); o = o || {};
    function side(id) { return sides.filter(function (s) { return s.id === id; })[0]; }
    function foot(F, v) { // a mennyezeti szerelvénytől a falra merőlegesen
      var s = side(v.wall), p = ET.pipeSpot(lay, F); return !s || !p ? v : Object.assign({}, v, { at: Math.round(clamp(((s.axis === 'x' ? p.x : p.y) - s.start) * s.step, 0, s.hi - s.lo)) });
    }
    function lined(v, by) { // a szabad pont a szomszédai vonalába, hogy a cső ne törjön meg pár centi miatt
      var at = { x: v.X, y: v.Y }, q; by.forEach(function (S) { var p = S && (S.X !== undefined ? { x: S.X, y: S.Y } : ET.pipeSpot(lay, S)); if (p) ['x', 'y'].forEach(function (c) { if (Math.abs(p[c] - at[c]) <= SHORT) at[c] = p[c]; }); });
      q = ET.aimPipe(home, lay, v.on, at, { snap: false, tol: 0, reach: 300, near: [] }); return q ? Object.assign({ on: v.on }, q.place) : { on: v.on, room: v.room, x: v.x, y: v.y };
    }
    // A vonal eleje a szerelvény mellett kicsit visszafelé indult: az a pont nem kell
    function turnback(list, F) {
      list = list.slice(); var a = list[0], b = list[1], at = F && a && a.on === 'fal' && (F.on !== 'fal' ? foot(F, a).at : F.wall === a.wall ? F.at : null); if (b && num(at) && b.wall === a.wall && (a.at - at) * (b.at - at) < 0 && Math.abs(a.at - at) < 800) list.shift(); else if (num(at) && Math.abs(a.at - at) < SHORT) { if (F.on === 'fal') list.shift(); else list[0] = Object.assign({}, a, { at: at }); } return list;
    }
    function under(on) { var u = on === 'fal' ? ET.pipeUnder(home, [A.room, B.room], ET.pipeBelow(home)) : null; return u && !u.code ? u.height : null; } // pont nélkül is a csövezés magasságában
    function build(list) {
      var d = { a: A.id, runs: [] }, k, v, q, P; list = turnback(turnback(list, A).reverse(), B).reverse(); if (!list.length && !B) return { runs: [] };
      if (list.length && A.on !== 'fal' && list[0].on === 'fal') { q = foot(A, list[0]); if (q.at !== list[0].at) list.unshift(q); } if (B && list.length && B.on !== 'fal' && list[list.length - 1].on === 'fal') { q = foot(B, list[list.length - 1]); if (q.at !== list[list.length - 1].at) list.push(q); }
      if (list.length && A.on !== 'fal' && list[0].on === 'fal') d.runs.push({ on: 'fodem', pts: [] });
      for (k = 0; k <= list.length; k++) {
        if (k === list.length && !B) break; v = k < list.length ? list[k] : B; P = ET.pipeStops(home, d).pop(); if (v.X !== undefined) v = lined(v, [P, k + 1 < list.length ? list[k + 1] : B]); q = k < list.length ? v.on : B.on !== 'fal' || P.on === 'mennyezet' || P.on === 'fodem' ? 'fodem' : P.on === 'aljzat' ? 'aljzat' : 'fal';
        if (q === 'fal' && v !== B && v.height === null) return { text: 'Hiányzik a belmagasság: ' + ET.roomLabel(home.rooms, roomOf(home, v.room)) + '.' };
        q = ET.pipeStep(home, d, q, v, v === B, { height: v === B ? (num(P.height) && P !== A && P.id !== A.id ? ET.pipeLevel(home, { a: null, runs: d.runs }) : under(q)) : v.height, straight: o.straight, lay: lay }); if (q.text) return q; if (q.runs) d = { a: A.id, runs: q.runs };
      }
      return { runs: d.runs };
    }
    function shape(runs) { return ET.pipeShape(home, { a: A.id, b: B ? B.id : null, runs: runs }, lay); }
    function near(x, y) { // y minden törése rajta van-e x útján
      return y.every(function (g) { return [g.from, g.to].every(function (p) { return x.some(function (h) { return ['x', 'y'].every(function (c) { return p[c] >= Math.min(h.from[c], h.to[c]) - 60 && p[c] <= Math.max(h.from[c], h.to[c]) + 60; }); }); }); });
    }
    if (!A) return { text: 'Ez a szerelvény már nincs a tervben.' }; base = build(vias); if (base.text) { bad = base.text; for (i = 0; i < vias.length && base.text; i++) { l = vias.slice(); l.splice(i, 1); base = build(l); if (!base.text) vias = l; } if (base.text) return { text: bad }; }
    l = vias.slice(); r = shape(base.runs); for (i = B ? l.length - 1 : l.length - 2; i >= 0; i--) { var less = l.slice(), q, s; less.splice(i, 1); q = build(less); if (q.text) continue; s = shape(q.runs); if (s.known <= r.known + 60 && s.issues.length <= r.issues.length && near(r.legs, s.legs) && near(s.legs, r.legs)) { l = less; base = q; r = s; } }
    return { runs: tidy(home, base.runs, shape), vias: l };
  };
  // Az egyenes szakasz közepén maradt pontok kimaradnak
  function tidy(home, runs, shape) {
    var was = shape(runs), i, j, c, s; runs = ET.util.clone(runs); function errors(x) { return x.issues.length; }
    for (i = 0; i < runs.length; i++) for (j = runs[i].pts.length - 1; j >= 0; j--) { if (runs[i].pts.length < 2) break; c = ET.util.clone(runs); c[i].pts.splice(j, 1); s = shape(c); if (s.len !== null && Math.abs(s.known - was.known) < 1 && errors(s) <= errors(was) && s.legs.length <= was.legs.length && s.legs.every(function (g) { return [g.from.x !== g.to.x, g.from.y !== g.to.y, g.from.z !== g.to.z].filter(Boolean).length <= 1; })) runs = c; }
    return runs;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
