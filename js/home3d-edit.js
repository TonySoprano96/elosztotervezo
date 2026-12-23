/* Lakástervező – szerkesztés a 3D képen: kijelölés, és szerelvény húzása falon, mennyezeten, egyik felületről a másikra.
   A képet, a kamerát és a mutatók nyilvántartását a js/home3d.js adja, a kijelölést, az adatlapot, a kis menüt és a mentést a js/home-ui.js (init3d); a tollat és a tenyeret a js/pen.js választja szét.

   Számítás, képernyő nélkül (tests/home.test.js):
   ET.home3dGrab(modell, home, kamera, id) → fogás { m, cam, home, id, kind, from: a mostani helye, hold: [sx, sy] a közepe a képen, cur, lock, free }, vagy null. Az ujj és a hold különbsége végig megmarad, így a megfogott pont az ujj alatt marad.
   ET.home3dAim(fogás, sx, sy, igazodás) → hová kerül az elem, ha a közepe a képernyő (sx, sy) pontjára kerülne: { to: az ET.moveFitting helye, how, snap: [a szerelvény, amelyikhez igazodott], x, y, z }; null: marad, ahol van. A cur, lock, free a mozdulat emlékezete.
     Melyik felület: a mostani, amíg az ujj fölötte van; azután a szembe látszó fal, a padlón a szoba legközelebbi fala (mint az alaprajzon), a mennyezetre is tehetőnél a mennyezet. Mennyezetről falra a fal felső élénél lehet átvinni.
     Tengelyzár: amíg az ujj LOCK képponton belül van a kiindulási magasság (vagy a kiindulási függőleges) vonalától, a másik méret pontosan a régi. Az ismeretlen magasság csak magasságban húzva lesz szám.
     A szobák közti áttetsző fal közül a mostani szobáé számít az ujj alatt lévőnek.
     Éléről látszó felületen (FLAT) csak a vonala mentén mozog, a nézésirányba eső vonalon (EDGE) sehogy: így nem ugrik.
   ET.home3dPlace(home, id, to) → a lakás a szerelvénnyel és a csöve végével az új helyen; az eredeti érintetlen.
   ET.home3dSpans(home, to) → a kiírandó távolságok: [[név, mm]]
   ET.snapCeiling(home, szoba, { x, y }, { grid, tol, except }) → { x, y, to: [szerelvények] }: az alaprajz szabálya (js/home-ui.js: stepFit). */
(function (root) {
  'use strict';
  var ET = root.ET, LOCK = 12, LOCK_MOST = 26, STICK = 32, FLAT = .35, EDGE = .25, RIM = 18;

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function minus(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function gap(cam, p, sx, sy) { var q = ET.home3dSpot(cam, p); return q ? Math.hypot(q[0] - sx, q[1] - sy) : Infinity; }
  // A p + s·v egyenesnek (v egységvektor) az ujjhoz a képen legközelebbi pontja: s; null: az egyenes majdnem a nézés irányába esik
  function onLine(cam, ray, p, v, sx, sy) {
    var s = meet(ray, p, v), a, b, u, w, l, k; if (s === null) return null; a = ET.home3dSpot(cam, add(p, v, s)); b = ET.home3dSpot(cam, add(p, v, s + 100)); if (!a || !b) return s;
    u = b[0] - a[0]; w = b[1] - a[1]; l = u * u + w * w; if (!l) return null; k = ((sx - a[0]) * u + (sy - a[1]) * w) / l; return meet(ET.home3dRay(cam, a[0] + u * k, a[1] + w * k), p, v);
  }
  function add(p, v, s) { return [p[0] + v[0] * s, p[1] + v[1] * s, p[2] + v[2] * s]; }
  function meet(ray, p, v) { var b = dot(ray.d, v), k = 1 - b * b, w = minus(ray.o, p); return k < EDGE * EDGE ? null : (dot(v, w) - b * dot(ray.d, w)) / k; }
  function shapeOf(m, room) { return m.shapes.filter(function (r) { return r.room.id === room; })[0] || null; }
  function sideOf(m, room, wall) { var r = shapeOf(m, room); return r && r.sides.filter(function (s) { return s.id === wall; })[0] || null; }
  function wallPoint(s, at, z) { var u = s.start + s.step * at; return s.axis === 'x' ? [u, s.at, z] : [s.at, u, z]; }
  function lengthOf(s) { return s.hi - s.lo; }
  function facing(s, ray) { return ray.d[s.axis === 'x' ? 1 : 0] * s.out; } // 1: szemből, a szoba felől; mínusz: hátulról

  ET.home3dGrab = function (m, home, cam, id) {
    var row = m.fittings.filter(function (f) { return f.id === id; })[0], f = ET.fittingById(home, id), hold = row && f && ET.home3dSpot(cam, [row.x, row.y, row.z]); if (!hold) return null;
    var from = f.on === 'fal' ? { room: f.room, on: 'fal', wall: f.wall, at: f.at, height: f.height } : { room: f.room, on: 'mennyezet', x: f.x, y: f.y };
    return { m: m, cam: cam, home: home, id: id, kind: f.kind, from: from, spot: [row.x, row.y, row.z], hold: hold, cur: { room: f.room, on: from.on, wall: f.wall }, lock: null, free: false, open: {} };
  };

  /* Az A és B vonal (a két tengelyzár) és a felület közül melyik szerint mozog. A, B: { px: az ujj távolsága a vonaltól } vagy null, P: a felület pontja vagy null */
  function choose(g, A, B, P, moved, flat) { // flat: mennyire szemből látszik a felület, 0–1; ferdén kisebb a tűrés, mert egy képpont több mm
    var lim = clamp(moved * .12, LOCK, flat > .6 ? LOCK_MOST : LOCK), a = A ? A.px - (g.lock === 'a' ? 5 : 0) : Infinity, b = B ? B.px - (g.lock === 'b' ? 5 : 0) : Infinity;
    if (!P && moved > 30 && (g.lock === 'a' && A || g.lock === 'b' && B)) return g.lock; // csak vonal mentén mozoghat: az eleje dönti el, melyiken, közben nem vált
    if (Math.min(a, b) <= lim) return a <= b ? 'a' : 'b'; if (P) return 'p'; return A || B ? (a <= b ? 'a' : 'b') : null;
  }

  function onWall(g, s, ray, sx, sy, snap) {
    var from = g.from, wall = from.on === 'fal', same = wall && from.wall === s.id && from.room === s.item.room.id, len = lengthOf(s), H = s.item.height, z0 = wall ? Math.min(g.spot[2], H) : H, dir = minus(wallPoint(s, 1, 0), wallPoint(s, 0, 0)), n = facing(s, ray), A, B = null, P = null, at, z, k, how, p, t, v;
    v = onLine(g.cam, ray, wallPoint(s, 0, z0), dir, sx, sy); A = v === null ? null : { at: v, px: gap(g.cam, wallPoint(s, v, z0), sx, sy) };
    if (same && (v = onLine(g.cam, ray, wallPoint(s, from.at, 0), [0, 0, 1], sx, sy)) !== null) B = { z: v, px: gap(g.cam, wallPoint(s, from.at, v), sx, sy) };
    if (g.open[s.id] === undefined) g.open[s.id] = Math.abs(n) >= FLAT; if (g.open[s.id] && Math.abs(n) < EDGE) return null; // egy mozdulat alatt nem vált: a felület szélén megáll, nem ugrik
    if (g.open[s.id] && (p = ET.home3dOn(g.m, ray, { room: s.item.room.id, wall: s.id }))) P = { at: p.at, z: p.height };
    // majdnem felülről a magasság nem fogható pontosan, ott a fal mentén mozog; a padlón és a mennyezeten túl sem a magasságot húzza
    if (B && A && g.lock !== 'b' && (Math.hypot(ray.d[0], ray.d[1]) < .4 || gap(g.cam, wallPoint(s, from.at, clamp(B.z, 0, H)), sx, sy) > STICK)) B = null;
    if (wall && from.height === null && !same) how = A ? 'a' : null; // másik falra is ismeretlen magassággal kerül
    else how = wall ? choose(g, A, B, P, Math.hypot(sx - g.hold[0], sy - g.hold[1]), Math.abs(n)) : P ? 'p' : A ? 'a' : null;
    if (how === 'p' && g.lock === 'a' && A && (P.z < 0 || P.z > H)) how = 'a'; // oldalra húzva kissé a padló alá vagy a mennyezet fölé ért: a magasság marad
    if (!how) return null;
    at = how === 'a' ? A.at : how === 'b' ? from.at : P.at; z = how === 'a' ? z0 : how === 'b' ? B.z : P.z;
    p = wallPoint(s, clamp(at, 0, len), clamp(z, 0, H)); t = Math.sqrt(dot(minus(p, ray.o), minus(p, ray.o)));
    var out = { lock: how, room: s.item.room.id, wall: s.id, px: gap(g.cam, p, sx, sy), t: t, to: { room: s.item.room.id, on: 'fal', wall: s.id, at: clamp(at, 0, len), height: clamp(z, 0, H) }, snap: [], p: p }, to = out.to;
    if (how === 'b') to.at = from.at;
    else { k = tolerance(g.cam, p, dir, snap); v = ET.snapFitting(g.home, s.item.room, s.id, to.at, { grid: grid(snap), tol: k, except: g.id }); to.at = v.at; if (v.to) out.snap.push(v.to); }
    if (how === 'a') to.height = wall ? from.height : ET.defaultHeight(g.home, g.kind);
    else {
      k = tolerance(g.cam, p, [0, 0, 1], snap); v = null; ET.fittings(g.home).forEach(function (f) { if (f.id === g.id || f.on !== 'fal' || f.wall !== s.id || f.height === null || f.height > H) return; var d = Math.abs(f.height - to.height); if (d <= k && (!v || d < v.d)) v = { d: d, f: f }; });
      to.height = v ? v.f.height : Math.min(Math.round(to.height / grid(snap)) * grid(snap), H); if (v && out.snap.indexOf(v.f) < 0) out.snap.push(v.f);
    }
    out.p = wallPoint(s, to.at, to.height === null ? z0 : to.height); return out;
  }
  function grid(snap) { return snap ? ET.DRAW_GRID : 10; }
  // A képen 8 képpont, mm-ben ezen a helyen és ebben az irányban; legfeljebb annyi, mint az alaprajzon. −1: ki van kapcsolva
  function tolerance(cam, p, v, snap) {
    if (!snap) return -1; var a = ET.home3dSpot(cam, p), b = ET.home3dSpot(cam, [p[0] + v[0] * 50, p[1] + v[1] * 50, p[2] + v[2] * 50]), px = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; return px ? Math.min(60, 400 / px) : 60;
  }

  ET.snapCeiling = function (home, room, v, o) {
    var core = ET.roomCore(ET.roomShape(room)), out = { to: [] };
    ['x', 'y'].forEach(function (c) {
      var best = null, who = null;
      if (o.tol >= 0) [{ v: core[c] + core[c === 'x' ? 'w' : 'h'] / 2, f: null }].concat(ET.fittings(home).filter(function (f) { return f.room === room.id && f.on !== 'fal' && f.id !== o.except && f[c] !== null; }).map(function (f) { return { v: f[c], f: f }; })).forEach(function (q) {
        var d = Math.abs(q.v - v[c]); if (d <= o.tol && (best === null || d < Math.abs(best - v[c]))) { best = q.v; who = q.f; }
      });
      out[c] = best === null ? Math.round(v[c] / o.grid) * o.grid : Math.round(best); if (who) out.to.push(who);
    }); return out;
  };
  function inRoom(r, p) { return ET.insideRoom(r.shape, p.x - r.x, p.y - r.y); }
  function onCeil(g, r, ray, sx, sy, snap) {
    var H = r.height, from = g.from, same = from.on !== 'fal' && from.room === r.room.id, S = g.spot, A = null, B = null, P = null, v, how, q, w, s; if (r.shape.area === null) return null;
    if (same) { if ((v = onLine(g.cam, ray, S, [1, 0, 0], sx, sy)) !== null) A = { x: S[0] + v, y: S[1] }; if ((v = onLine(g.cam, ray, S, [0, 1, 0], sx, sy)) !== null) B = { x: S[0], y: S[1] + v }; [A, B].forEach(function (l) { if (l) l.px = gap(g.cam, [l.x, l.y, H], sx, sy); }); }
    if (Math.abs(ray.d[2]) >= FLAT) P = ET.home3dOn(g.m, ray, { room: r.room.id, on: 'mennyezet' });
    how = choose(g, A, B, P, Math.hypot(sx - g.hold[0], sy - g.hold[1]), Math.abs(ray.d[2])); if (!how) return null;
    q = how === 'a' ? A : how === 'b' ? B : P; if (!inRoom(r, q)) return null; w = ET.roomPoint(r.src, q);
    s = ET.snapCeiling(g.home, r.room, w, { grid: grid(snap), tol: tolerance(g.cam, [q.x, q.y, H], g.cam.r, snap), except: g.id });
    if (how !== 'p') ['x', 'y'].forEach(function (c) { if (Math.abs(w[c] - from[c]) < .5) s[c] = from[c]; }); // a zárt irány mérete pontosan a régi
    var to = { room: r.room.id, on: 'mennyezet', x: s.x, y: s.y }, at = ET.fittingPlace(r.src, to); return { lock: how, room: r.room.id, wall: null, to: to, snap: s.to, p: [at.x, at.y, H], raw: q };
  }
  // A szoba legközelebbi fala; a mostani előnyben. skip: ez a fal nem jöhet szóba
  function nearWall(r, p, cur, skip) {
    var best = null; r.sides.forEach(function (s) {
      if (skip && skip(s)) return; var x = s.axis === 'x', u = clamp(x ? p.x : p.y, s.lo, s.hi), d = Math.hypot((x ? p.x : p.y) - u, (x ? p.y : p.x) - s.at), k = cur && s.id === cur.wall ? d * .85 : d; if (!best || k < best.k) best = { k: k, d: d, s: s, u: u };
    }); return best;
  }

  ET.home3dAim = function (g, sx, sy, snap) {
    var m = g.m, cam = g.cam, face = ET.home3dFace(m, cam, sx, sy), ray = face.ray, ceil = ET.FITTINGS[g.kind].ceil, cur = g.cur, now = null, out = null, r, s, e, q;
    function wall(x) { return x && onWall(g, x, ray, sx, sy, snap); }
    // A mostani szoba szembe látszó fala az ujj alatt; a szobák közti fal áttetsző, mégis az az első
    function front() {
      var hit = null; r = shapeOf(m, cur.room); if (r) r.sides.forEach(function (x) { if (x.id === cur.wall || facing(x, ray) < EDGE) return; var p = ET.home3dOn(m, ray, { room: cur.room, wall: x.id }); if (p && p.inside && Math.hypot(p.x - ray.o[0], p.y - ray.o[1], p.z - ray.o[2]) <= face.t + 80) hit = x; }); return hit;
    }
    // A hátulról néző, tömör fal szoba felőli oldala nem látszik
    function unseen(x) { if (facing(x, ray) > -EDGE) return false; var o = wall(x), v = o && ET.home3dSpot(cam, o.p), f = v && ET.home3dFace(m, cam, v[0], v[1]); return !f || f.t < Math.sqrt(dot(minus(o.p, ray.o), minus(o.p, ray.o))) - 60 && f.wall !== x.id; }
    function above(first) { // melyik szoba mennyezete van az ujj alatt
      var l = m.shapes.slice().sort(function (a, b) { return (b.room.id === first) - (a.room.id === first); }), i, o; for (i = 0; i < l.length; i++) { o = onCeil(g, l[i], ray, sx, sy, snap); if (o) return o; } return null;
    }
    if (cur.on !== 'fal') {
      r = shapeOf(m, cur.room); now = r && onCeil(g, r, ray, sx, sy, snap);
      e = r && now && nearWall(r, now.raw, null, unseen);
      if (e) { q = e.s.axis === 'x' ? [e.u, e.s.at, r.height] : [e.s.at, e.u, r.height]; q = gap(cam, q, sx, sy); if (g.rim === undefined) g.rim = q; if (q > RIM * 1.5 || g.rim > RIM && g.rim - q > 5) g.free = true; if (g.free && q <= RIM) out = wall(e.s); }
      if (!out) out = now || above(cur.room); // a szobán kívül: a mellette lévő fal, vagy amelyik fal az ujj alatt van
      if (!out && r && (q = ET.home3dOn(m, ray, { room: cur.room, on: 'mennyezet' }))) { e = nearWall(r, q, null, unseen); out = e && wall(e.s); if (out && out.px > STICK) out = null; }
      if (!out) out = wall(front()); if (!out && face.face) out = wall(sideOf(m, face.room, face.wall));
    } else {
      now = wall(sideOf(m, cur.room, cur.wall));
      if (now && now.px <= STICK && (now.t <= face.t + 80 || face.wall === cur.wall && face.room === cur.room)) out = now;
      if (!out) out = wall(front()); if (!out && face.face) out = wall(sideOf(m, face.room, face.wall));
      if (!out && ceil) out = above(face.room || cur.room);
      if (!out && face.room && !ceil) { r = shapeOf(m, face.room); e = r && nearWall(r, face, cur, unseen); out = e && wall(e.s); }
      if (!out) out = now;
    }
    if (!out) return null;
    g.lock = out.lock; g.cur = { room: out.room, on: out.to.on, wall: out.wall }; if (out.to.on === 'fal') g.free = true;
    return { to: out.to, how: out.lock, snap: out.snap, x: out.p[0], y: out.p[1], z: out.p[2] };
  };

  ET.home3dPlace = function (home, id, to) {
    var out = Object.assign({}, home); out.fittings = home.fittings.map(function (f) { return f.id === id ? Object.assign({}, f) : f; });
    if (home.pipes) out.pipes = home.pipes.map(function (c) { return c.a === id || c.b === id ? ET.util.clone(c) : c; });
    ET.moveFitting(out, id, to); return out;
  };
  ET.home3dSpans = function (home, to) {
    var r = home.rooms.filter(function (x) { return x.id === to.room; })[0], w = to.on === 'fal' && r.walls.filter(function (x) { return x.id === to.wall; })[0];
    return w ? [['bal', to.at], ['jobb', w.len === null ? null : w.len - to.at], ['padlótól', to.height]] : [[r.walls.length + '. faltól', Math.abs(to.x)], ['1. faltól', Math.abs(to.y)]];
  };

  // ---------- A képernyőn ----------
  if (typeof document === 'undefined') return;
  var SLOP = 8, api = null, held = null, seen = '', still = null, drawn = {}, NS = 'http://www.w3.org/2000/svg';
  /* held: a lenyomott toll, ujj vagy egér, amelyik elemet foghat: { x, y: hol ért le, px, py: hol van, id: a szerelvény vagy null, on: már húzza, dirty: mozdult az utolsó képkocka óta, touch, box: a kép helye, g: a fogás, res, to: az utolsó hely, base, home } */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function metres(mm) { return (mm / 1000).toFixed(mm % 10 ? 3 : 2).replace('.', ',') + ' m'; }
  function upper(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function canvas() { return document.querySelector('.h3-view canvas'); }
  function under(x, y) { var v = root.Home3D.view(), b = canvas().getBoundingClientRect(), p = v && ET.home3dPick(v.model, v.camera, x - b.left, y - b.top, { hidden: v.hidden }); return p && p.kind === 'szerelveny' ? p : null; }

  function down(x, y, type) {
    var hit = under(x, y), pen = type === 'pen'; held = null; if (!pen && !(hit && hit.id === api.picked())) return false; // ujjal, egérrel csak a kijelölt elem húzható, máshol forog a kép
    if (hit) api.ready(); held = { x: x, y: y, px: x, py: y, id: hit && hit.id, on: false, dirty: false, touch: type !== 'mouse' }; return true;
  }
  function move(x, y) {
    if (!held || !held.id) return; held.px = x; held.py = y; held.dirty = true;
    if (!held.on) { if (Math.hypot(x - held.x, y - held.y) < SLOP) return; if (!begin()) { held = null; return; } } root.Home3D.ask();
  }
  function begin() {
    var v = root.Home3D.view(), home = api.home(), b = canvas().getBoundingClientRect(); if (!v || v.moving) return false;
    held.g = ET.home3dGrab(v.model, home, v.camera, held.id); if (!held.g) return false;
    held.base = home; held.box = b; held.home = null; held.to = held.was = JSON.stringify(held.g.from); held.dx = held.x - b.left - held.g.hold[0]; held.dy = held.y - b.top - held.g.hold[1]; return held.on = true;
  }
  // Képkockánként egyszer, és elengedéskor; ha az elem helye nem változott, új kép sem kell
  function step() {
    var h = held, r, to; h.dirty = false; r = ET.home3dAim(h.g, h.px - h.box.left - h.dx, h.py - h.box.top - h.dy, api.snap()); if (!r) return true; to = JSON.stringify(r.to); h.res = r; if (to === h.to) return true;
    h.home = ET.home3dPlace(h.base, h.id, r.to); if (!root.Home3D.move(h.home, { kind: 'szerelveny', id: h.id, room: r.to.room })) return false; h.to = to; return true;
  }
  function stop() { var h = held; held = null; if (h && h.on) { root.Home3D.cancel(); root.Home3D.ask(); } }
  function up(x, y) {
    var h = held, ok; if (!h) return; if (!h.on) { held = null; tap(h.x, h.y); return; }
    if (x !== h.px || y !== h.py) { h.px = x; h.py = y; h.dirty = true; } ok = !h.dirty || step(); if (!ok || h.to === h.was) { stop(); return; }
    held = null; if (root.Home3D.drop()) api.drop(h.home, h.id); else root.Home3D.cancel(); root.Home3D.ask();
  }
  function tap(x, y) { var hit = under(x, y), f; api.ready(); f = hit && ET.fittingById(api.home(), hit.id); if (f) api.open(f.id, f.room); else api.close(); root.Home3D.ask(); }

  // ---- A kép fölött: a kijelölés, a távolságok és a kis menü ---- csak azt írja át, ami változott
  function set(e, k, v) { if (e['h3' + k] === v) return; e['h3' + k] = v; if (k === 'html') e.innerHTML = v; else if (k === 'hidden') e.style.display = v ? 'none' : ''; else if (k === 'move') e.style.transform = v; else e.setAttribute(k, v); }
  function layer(host) {
    if (drawn.host === host) return drawn; drawn = { host: host, svg: document.createElementNS(NS, 'svg'), tip: document.createElement('div'), menu: document.createElement('div') };
    ['aid', 'snap', 'halo', 'ring'].forEach(function (c) { var p = drawn[c] = document.createElementNS(NS, 'path'); p.setAttribute('class', 'h3-' + c); drawn.svg.appendChild(p); });
    drawn.svg.setAttribute('class', 'h3-ink'); drawn.svg.setAttribute('aria-hidden', 'true'); drawn.tip.className = 'h3-tip'; drawn.menu.className = 'hd-menu'; drawn.menu.setAttribute('role', 'group'); drawn.menu.setAttribute('aria-label', 'A kijelölt elem műveletei');
    [drawn.svg, drawn.menu, drawn.tip].forEach(function (e) { host.appendChild(e); }); return drawn;
  }
  function one(v) { return v.toFixed(1); }
  function line(cam, a, b) { var p = ET.home3dSpot(cam, a), q = ET.home3dSpot(cam, b); return p && q ? 'M' + one(p[0]) + ' ' + one(p[1]) + 'L' + one(q[0]) + ' ' + one(q[1]) : ''; }
  function ringOf(o) {
    if (o.r < 9) { var x = o.mid[0], y = o.mid[1]; return 'M' + one(x - 15) + ' ' + one(y) + 'a15 15 0 1 0 30 0a15 15 0 1 0 -30 0Z'; }
    return 'M' + o.hull.map(function (p) { var d = Math.hypot(p[0] - o.mid[0], p[1] - o.mid[1]) || 1; return one(p[0] + (p[0] - o.mid[0]) / d * 5) + ' ' + one(p[1] + (p[1] - o.mid[1]) / d * 5); }).join('L') + 'Z';
  }
  function badOf(home, f) { return ET.fittingIssues(home, f).filter(function (e) { return e.level === 'error'; })[0] || null; }
  function guides(v, r) {
    var to = r.to, p = [r.x, r.y, r.z], s = to.on === 'fal' && sideOf(v.model, to.room, to.wall), aid = '', snap = '', q;
    if (s) aid = line(v.camera, wallPoint(s, 0, r.z), wallPoint(s, lengthOf(s), r.z)) + line(v.camera, p, [r.x, r.y, 0]);
    else if ((q = shapeOf(v.model, to.room))) [{ x: 0, y: to.y }, { x: to.x, y: 0 }].forEach(function (c) { var a = ET.fittingPlace(q.src, { on: 'mennyezet', x: c.x, y: c.y }); aid += line(v.camera, p, [a.x, a.y, r.z]); });
    r.snap.forEach(function (f) { var row = v.model.fittings.filter(function (x) { return x.id === f.id; })[0]; if (row) snap += line(v.camera, p, [row.x, row.y, row.z]); }); return [aid, snap];
  }
  function tipHTML(h, bad) {
    var to = h.res.to, r = h.home || h.base, room = r.rooms.filter(function (x) { return x.id === to.room; })[0], from = h.g.from, moved = to.room !== from.room || to.on !== from.on || to.wall !== from.wall;
    return (moved ? '<i>' + esc(ET.roomLabel(r.rooms, room)) + (to.on === 'fal' ? ', ' + (room.walls.map(function (w) { return w.id; }).indexOf(to.wall) + 1) + '. fal' : ', mennyezet') + '</i>' : '') +
      ET.home3dSpans(r, to).map(function (q) { return '<span>' + q[0] + ' <b>' + (q[1] === null ? '?' : q[0] === 'padlótól' ? String(q[1] / 10).replace('.', ',') + ' cm' : metres(q[1])) + '</b></span>'; }).join('') + (bad ? '<em>' + esc(upper(bad.text)) + '</em>' : '');
  }
  function paint(v, busy) {
    var host = document.querySelector('.h3-over'); if (!host) return; var L = layer(host), h = held && held.on && held.res ? held : null, id = h ? h.id : api.picked(), o = id && ET.home3dOutline(v.model, v.camera, id), W = v.camera.w, H = v.camera.h, home = h ? h.home || h.base : id && api.home(), f = id && ET.fittingById(home, id), bad = f && badOf(home, f), g, d, x, y, s, html, at;
    set(L.svg, 'class', 'h3-ink' + (bad ? ' bad' : '')); d = o ? ringOf(o) : ''; set(L.halo, 'd', d); set(L.ring, 'd', d); g = h ? guides(v, h.res) : ['', '']; set(L.aid, 'd', g[0]); set(L.snap, 'd', g[1]);
    set(L.tip, 'hidden', !h);
    if (h) {
      html = tipHTML(h, bad); if (L.tip.h3html !== html) { set(L.tip, 'html', html); L.tipSize = [L.tip.offsetWidth, L.tip.offsetHeight]; } s = L.tipSize;
      x = h.px - h.box.left; y = Math.min(h.py - h.box.top, o ? o.mid[1] - o.r : Infinity) - (h.touch ? 52 : 26) - s[1];
      if (y < 8) { y = 8; x += x - s[0] - 60 > 0 ? -(s[0] / 2 + 60) : s[0] / 2 + 60; } // felül nem fér el: az ujj mellé
      x = clamp(x - s[0] / 2, 8, Math.max(8, W - s[0] - 8)); set(L.tip, 'move', 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)');
    }
    html = o && !held && !busy ? api.menu() : ''; if (html) { set(L.menu, 'hidden', false); if (L.menu.h3html !== html) { set(L.menu, 'html', html); L.menuSize = [L.menu.offsetWidth, L.menu.offsetHeight]; } }
    if (html) {
      s = L.menuSize; d = Math.max(20, o.r + 8); g = [Math.min(o.mid[0] - d, ext(o, 0, Math.min) - 8), Math.min(o.mid[1] - d, ext(o, 1, Math.min) - 8), Math.max(o.mid[0] + d, ext(o, 0, Math.max) + 8), Math.max(o.mid[1] + d, ext(o, 1, Math.max) + 8)];
      at = o.mid[0] > 0 && o.mid[0] < W && o.mid[1] > 0 && o.mid[1] < H && api.besides(s[0], s[1], g, [8, 8, W - 8, H - 8], [g], []); if (at) set(L.menu, 'move', 'translate(' + Math.round(at.x) + 'px,' + Math.round(at.y) + 'px)'); else html = '';
    }
    set(L.menu, 'hidden', !html);
    // új kijelölés vagy más képméret (kinyílt a lap): a kijelölt elem maradjon a képen
    d = id + ' ' + W + ' ' + H; if (h || busy) return; if (o && seen !== d) { x = clamp(o.mid[0], 48, W - 48) - o.mid[0]; y = clamp(o.mid[1], 48, H - 48) - o.mid[1]; if (Math.abs(x) + Math.abs(y) > 1) root.Home3D.pan(x, y); } seen = d;
  }
  /* A lap kinyílásakor és bezárásakor változik a kép szélessége: a kijelölt elem ilyenkor is ott marad az ujj alatt, ahol volt, hogy rögtön húzható legyen.
     A still a legutóbb kijelölt elem azonosítója, mert a bezáráskor a kijelölés már megszűnhetett. Elfordított készüléknél a kép újra középre kerül */
  function steady() {
    var c = canvas(), v = root.Home3D.view(), id = api.picked() || still, f, q, W, H; still = id; if (!c || !v || !id || held) return; W = c.clientWidth; H = c.clientHeight;
    if (Math.abs(W - v.camera.w) < 2 || W > H !== v.camera.w > v.camera.h && Math.abs(H - v.camera.h) > 60) return; f = v.model.fittings.filter(function (x) { return x.id === id; })[0]; q = f && ET.home3dSpot(v.camera, [f.x, f.y, f.z]);
    if (q && q[0] > 0 && q[0] < v.camera.w && q[1] > 0 && q[1] < v.camera.h) root.Home3D.keep([f.x, f.y, f.z], clamp(q[0], 48, W - 48), clamp(q[1], 48, H - 48));
  }
  function ext(o, i, fn) { return fn.apply(null, o.hull.map(function (p) { return p[i]; })); }

  root.Pen.use({ active: function () { return !!canvas(); }, owns: function (el) { return !!el.closest && !!el.closest('.h3-view canvas'); } });
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); }); window.addEventListener('blur', function (e) { if (e.target === window) stop(); });
  root.Home3DEdit = {
    init: function (helpers) { api = helpers; }, down: down, move: move, up: up, tap: tap, stop: stop, paint: paint,
    frame: function () { steady(); if (held && held.on && held.dirty && !step()) stop(); },
    escape: function () { if (held) { stop(); return true; } if (!api.picked()) return false; api.close(); return true; }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
