/* Lakástervező – fal, szoba és belmagasság húzása a 3D képen: a számítás, képernyő nélkül (tests/home.test.js). A mozdulatot a js/home3d-edit.js kezeli.
   ET.home3dGrabRoom(modell, home, kamera, mit: { part: 'fal' | 'szoba' | 'magas', room, wall }, pont: { x, y, z } a megfogott hely mm-ben) → fogás { hold: [sx, sy], … }, vagy null.
   ET.home3dAimRoom(fogás, sx, sy, igazodás) → { home: a lakás másolata, say: [[név, mm]], area: mm² vagy null, why: miért nem ment odáig, vagy '' }, vagy { why }; az eredeti érintetlen.
     A falat az ET.moveWall tolja (a rajta lévő elemekkel és a szomszéd szobával, mint az alaprajzon), a szobát az ET.moveRooms; az igazodás is az alaprajzé (ET.snapEdge).
     A belmagasság a többi szobáéhoz igazodik. */
(function (root) {
  'use strict';
  var ET = root.ET, LOW = 500; // ennél alacsonyabbra nem húzható, mm; csak elcsúszás ellen
  function item(lay, id) { return lay.rooms.filter(function (r) { return r.room.id === id; })[0] || null; }

  ET.home3dGrabRoom = function (m, home, cam, what, p) {
    var base = ET.util.clone(home), lay, it, side; ET.pinHome(base); lay = ET.homeLayout(base.rooms, base.links); it = item(lay, what.room); if (!it) return null;
    var g = { cam: cam, base: base, lay: lay, it: it, what: what, p: [p.x, p.y, p.z], hold: ET.home3dSpot(cam, [p.x, p.y, p.z]), sides: ET.wallSides(lay), thick: ET.knownThick(base)[0] || 0, tol: Math.min(250, Math.max(30, 10 * cam.mm)), H: it.room.height };
    if (what.part !== 'szoba' && !(side = g.sides.filter(function (s) { return s.id === what.wall; })[0])) return null; g.side = side || null;
    if (what.part === 'magas' && g.H === null) g.H = p.z; return g.hold ? g : null;
  };
  ET.home3dAimRoom = function (g, sx, sy, snap) {
    var ray = ET.home3dRay(g.cam, sx, sy), step = snap ? ET.DRAW_GRID : 10, id = g.what.room, home, r, s = g.side, d, got, hit, near = {}; function round(v) { return Math.round(v / step) * step; }
    if (g.what.part === 'magas') {
      d = ET.home3dAlong(g.cam, ray, g.p, [0, 0, 1], sx, sy); if (d === null) return { why: 'Felülről a magasság nem húzható: döntsd meg a képet.' }; d += g.H; hit = null;
      if (snap) g.base.rooms.forEach(function (x) { var e = Math.abs(x.height - d); if (x.id !== id && x.height !== null && e <= g.tol && (hit === null || e < Math.abs(hit - d))) hit = x.height; });
      home = Object.assign({}, g.base, { rooms: g.base.rooms.map(function (x) { return x.id === id ? Object.assign({}, x, { height: Math.max(LOW, hit === null ? round(d) : hit) }) : x; }) }); return { home: home, say: [['belmagasság', item({ rooms: home.rooms.map(function (x) { return { room: x }; }) }, id).room.height]], area: null, why: '' };
    }
    if (g.what.part === 'szoba') {
      var q = ET.home3dOn(null, ray, { z: g.p[2] }), ids = ET.roomsWith(g.lay, id), best = {}, dx, dy; if (!q) return { why: 'Ez már a képen kívül van.' }; dx = q.x - g.p[0]; dy = q.y - g.p[1];
      if (snap) g.sides.forEach(function (o) { if (!ids[o.item.room.id]) return; var k = o.axis === 'x' ? 'y' : 'x', v = k === 'x' ? dx : dy, e = k === 'x' ? dy : dx, h = ET.snapEdge(g.sides.filter(function (x) { return !ids[x.item.room.id]; }), o.axis, o.at + v, { out: o.out, lo: o.lo + e, hi: o.hi + e, thick: g.thick, tol: g.tol }); if (h && (best[k] === undefined || Math.abs(h.at - o.at - v) < Math.abs(best[k] - v))) best[k] = h.at - o.at; });
      if (snap && Math.abs(dx) <= g.tol && Math.abs(dy) > 3 * Math.abs(dx)) best.x = 0; else if (snap && Math.abs(dy) <= g.tol && Math.abs(dx) > 3 * Math.abs(dy)) best.y = 0; // egyenesen húzva a másik irányban marad
      dx = best.x === undefined ? round(dx) : best.x; dy = best.y === undefined ? round(dy) : best.y; home = ET.util.clone(g.base); if (dx || dy) ET.moveRooms(home, id, dx, dy); return { home: home, say: [['oldalra', Math.abs(dx)], ['előre-hátra', Math.abs(dy)]], area: null, why: '' };
    }
    d = ET.home3dAlong(g.cam, ray, g.p, s.axis === 'x' ? [0, 1, 0] : [1, 0, 0], sx, sy); if (d === null) return { why: 'Innen nem látszik, merre húzod: előbb fordítsd el a képet.' };
    near[id] = true; ET.contactsOf(g.lay, s.id).forEach(function (c) { near[c.b.item.room.id] = true; }); // a vele mozduló szomszéd nem lehet cél
    hit = snap && Math.abs(d) >= ET.DRAW_GRID && ET.snapEdge(g.sides.filter(function (x) { return !near[x.item.room.id]; }), s.axis, s.at + d, { out: s.out, lo: s.lo, hi: s.hi, thick: g.thick, tol: g.tol }); d = (hit ? hit.at - s.at : round(d)) * s.out;
    home = ET.util.clone(g.base); got = d ? ET.moveWall(home, id, s.id, d) : 0; if (got === null) return { why: 'Ezt a falat így nem lehet eltolni.' };
    r = home.rooms.filter(function (x) { return x.id === id; })[0]; var n = r.walls.length, i = r.walls.map(function (w) { return w.id; }).indexOf(s.id), l = ET.isRect(r) ? [0, 1] : [(i + n - 1) % n, (i + 1) % n];
    return { home: home, say: l.map(function (j) { return [ET.isRect(r) ? (j ? 'szélesség' : 'hossz') : j + 1 + '. fal', r.walls[j].len]; }), area: ET.roomShape(r).area, why: Math.abs(d) - Math.abs(got) >= 10 ? 'Tovább nem megy: a szomszéd falon lévő elem vagy a sarok útban van.' : '' };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
