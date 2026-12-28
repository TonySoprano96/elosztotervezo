/* Lakástervező – a kézi berajzolás számításai, képernyő nélkül (tests/home.test.js). A mozdulatokat a js/home-ui.js kezeli.

   A kézzel rajzolt szoba helye a szobában tárolódik (room.at, lásd js/home.js), a többié számolt. Rajzoláskor a már meglévő szobák a mostani
   helyükön rögzülnek (ET.pinHome), hogy az új szoba miatt egyik se mozduljon el.
   rész: az ajtóval vagy igazítással összekötött szobák; mindig együtt mozognak (homeLayout: part).
   érintkezés: két szembenéző fal, köztük legfeljebb ET.WALL_NEAR; ez a közös faluk, a távolságuk a falvastagság. */
(function (root) {
  'use strict';
  var ET = root.ET;

  // Csak rajzi segédértékek, mm; egyik sem szakmai érték
  ET.WALL_NEAR = 500;   // ennél távolabbi falak közt nem közös fal van
  ET.DRAW_GRID = 50;    // a rajzoló rács
  ET.DRAW_MIN = 200;    // ennél kisebb mozdulat nem szoba, hanem elcsúszott koppintás

  function layout(home, keep) { return ET.homeLayout(home.rooms, home.links, keep); }
  function roomOf(home, id) { return home.rooms.filter(function (r) { return r.id === id; })[0] || null; }
  function itemOf(lay, id) { return lay.rooms.filter(function (it) { return it.room.id === id; })[0] || null; }
  function num(v) { return typeof v === 'number'; }

  /* A falak helye az ET.homeLayout rajzán: [{ id, item, axis: ezen a tengelyen fut, lo, hi, at: a síkja, out: kifelé ez az előjel,
     start, step: a bal sarka és onnan az iránya }] */
  ET.wallSides = function (lay) {
    return lay.rooms.reduce(function (l, it) {
      return l.concat(it.shape.walls.map(function (w) {
        var flat = !w.dir.x, a = flat ? it.y + w.from.y : it.x + w.from.x, b = flat ? it.y + w.to.y : it.x + w.to.x;
        return { id: w.id, item: it, axis: flat ? 'y' : 'x', lo: Math.min(a, b), hi: Math.max(a, b), at: flat ? it.x + w.from.x : it.y + w.from.y, out: flat ? -w.inside.x : -w.inside.y, start: a, step: flat ? w.dir.y : w.dir.x };
      }));
    }, []);
  };

  // Az érintkező falak, szobánként külön sorral: [{ a, b: oldalak, lo, hi: a közös szakasz, gap: a távolság }]
  ET.wallContacts = function (lay) {
    var list = ET.wallSides(lay), out = [];
    list.forEach(function (a, i) {
      list.slice(i + 1).forEach(function (b) {
        if (a.item === b.item || a.item.group !== b.item.group || a.axis !== b.axis || a.out !== -b.out) return;
        var lo = Math.max(a.lo, b.lo), hi = Math.min(a.hi, b.hi), gap = (b.at - a.at) * a.out; if (hi > lo && gap >= 0 && gap <= ET.WALL_NEAR) out.push({ a: a, b: b, lo: lo, hi: hi, gap: gap });
      });
    });
    return out;
  };
  // Egy fal érintkezései, a túloldal mindig b
  ET.contactsOf = function (lay, wall) {
    return ET.wallContacts(lay).filter(function (c) { return c.a.id === wall || c.b.id === wall; }).map(function (c) { return c.a.id === wall ? c : { a: c.b, b: c.a, lo: c.lo, hi: c.hi, gap: c.gap }; });
  };

  function setAt(it) { it.room.at = { x: Math.round(it.x), y: Math.round(it.y), rot: it.rot }; }
  // Minden rajzolható szoba a mostani helyén rögzül
  ET.pinHome = function (home) { layout(home).rooms.forEach(setAt); };
  // A kézzel rajzolt részek tárolt helye a kötésekhez igazodik. keep: ez a szoba marad a helyén, a vele összekötöttek igazodnak hozzá
  ET.settleHome = function (home, keep) { layout(home, keep).rooms.forEach(function (it) { if (it.fixed) setAt(it); }); };

  // A first részből kiindulva az érintkező szomszédok is mozdulnak annyit, amennyit a közös faluk. shift: { rész: { x, y } } a már ismert elmozdulás
  function chase(home, was, now, first, shift, stuck) {
    var part = {}, side = {}, done = {}, queue = [first], links = ET.wallContacts(was);
    now.rooms.forEach(function (it) { if (it.fixed) part[it.room.id] = it.part; }); ET.wallSides(now).forEach(function (s) { side[s.id] = s; });
    function known(s) { return part[s.item.room.id] !== undefined && side[s.id] && side[s.id].axis === s.axis; }
    // a fal merőleges elmozdulása; az x tengelyen futó fal y irányba tolódik
    function step(s) { var k = s.axis === 'x' ? 'y' : 'x', m = shift[part[s.item.room.id]]; return side[s.id].at - s.at + (m ? m[k] : 0); }
    if (stuck !== undefined) done[stuck + 'x'] = done[stuck + 'y'] = true; done[first + 'x'] = done[first + 'y'] = true;
    while (queue.length) {
      var p = queue.shift();
      links.forEach(function (c) { [[c.a, c.b], [c.b, c.a]].forEach(function (e) {
        if (!known(e[0]) || !known(e[1]) || part[e[0].item.room.id] !== p) return;
        var q = part[e[1].item.room.id], k = e[0].axis === 'x' ? 'y' : 'x', d = step(e[0]); if (!d || done[q + k]) return;
        done[q + k] = true; shift[q] = shift[q] || { x: 0, y: 0 }; shift[q][k] = d; queue.push(q);
      }); });
    }
    now.rooms.forEach(function (it) { if (!it.fixed) return; var m = shift[it.part]; setAt(it); if (m) { it.room.at.x += m.x; it.room.at.y += m.y; } });
  }
  /* Egy szoba megváltozása után (was: az előtte lévő ET.homeLayout): a szoba a helyén marad, a falához érő szomszédok a méretüket és a közös fal
     vastagságát megtartva követik a falat. Csak a kézzel rajzolt szobákra hat. */
  ET.followHome = function (home, was, id) {
    var now = layout(home, id), it = itemOf(now, id); if (it && it.fixed) chase(home, was, now, it.part, {}); else ET.settleHome(home);
  };
  // Két érintkező fal távolsága, vagyis a falvastagság: az a szobája marad, a b felőli szobák mozdulnak. Összekötött szobáknál a kötés adja meg: false
  ET.setWallGap = function (home, a, b, mm) {
    var lay = layout(home), c = ET.contactsOf(lay, a).filter(function (x) { return x.b.id === b; })[0]; if (!c || c.a.item.part === c.b.item.part || !c.a.item.fixed || !c.b.item.fixed) return false;
    var shift = {}, m = shift[c.b.item.part] = { x: 0, y: 0 }; m[c.a.axis === 'x' ? 'y' : 'x'] = (mm - c.gap) * c.a.out;
    chase(home, lay, lay, c.b.item.part, shift, c.a.item.part); return true;
  };
  // Egy szoba arrébb tolása a vele összekötöttekkel és a válaszfallal elválasztottakkal együtt
  ET.moveRooms = function (home, id, dx, dy) {
    var lay = layout(home), on = ET.roomsWith(lay, id); lay.rooms.forEach(function (o) { if (on[o.room.id]) { o.room.at.x += dx; o.room.at.y += dy; } });
  };

  /* Egy fal eltolása kifelé d-vel (mínusz: befelé). A szoba többi fala és a rajtuk lévő ajtók, ablakok a helyükön maradnak: csak a két szomszédos fal
     hossza változik; válaszfalnál a túloldali szoba is (ET.moveSplit). A d-t a lehetséges legnagyobbra rövidíti. A valódi elmozdulást adja vissza, null: ezt a falat nem lehet tolni */
  ET.moveWall = function (home, id, wall, d) {
    if (ET.splitOf(home, wall)) return ET.moveSplit(home, wall, d);
    var was = layout(home), it = itemOf(was, id), s = it && it.shape, r = it && it.room, n = r ? r.walls.length : 0, i = r ? r.walls.map(function (w) { return w.id; }).indexOf(wall) : -1; if (i < 0 || s.area === null || !it.fixed) return null;
    var W = s.walls, w = W[i], p = (i + n - 1) % n, q = (i + 1) % n, out = { x: 0 - w.inside.x, y: 0 - w.inside.y };
    function along(v) { return out.x * v.x + out.y * v.y; }
    var kp = along(W[p].dir), kq = 0 - along(W[q].dir), min = -Infinity, max = Infinity, G = ET.DRAW_GRID;
    function limit(k, room) { if (k > 0) min = Math.max(min, 0 - room); else max = Math.min(max, room); } // ennyit rövidülhet
    function ops(j) { return r.openings.filter(function (o) { return o.wall === W[j].id && num(o.left); }); }
    // a szerelvények és a csövek töréspontjai; a sarokban lévő töréspont a sarokkal együtt mozog, ezért az nem akadály
    var corners = ET.pipeCorners(home), pts = ET.pipePoints(home), fits = ET.fittings(home).concat(pts).filter(function (f) { return f.room === id; });
    function onWall(j) { return fits.filter(function (f) { return f.wall === W[j].id && num(f.at) && !(pts.indexOf(f) >= 0 && (j === p ? f.at === W[p].len : j === q && f.at === 0)); }); }
    limit(kp, W[p].len - Math.max(G, ops(p).reduce(function (m, o) { return Math.max(m, o.left + (o.width || 0)); }, 0), onWall(p).reduce(function (m, f) { return Math.max(m, Math.min(f.at, W[p].len)); }, 0)));
    limit(kq, Math.min(W[q].len - G, ops(q).reduce(function (m, o) { return Math.min(m, o.left); }, Infinity), onWall(q).reduce(function (m, f) { return Math.min(m, f.at); }, Infinity)));
    d = Math.min(Math.max(d, min), max); if (min > max || !d) return 0;
    r.walls[p].len += kp * d; r.walls[q].len += kq * d; ops(q).forEach(function (o) { o.left += kq * d; });
    if (ET.roomShape(r).error) { r.walls[p].len -= kp * d; r.walls[q].len -= kq * d; ops(q).forEach(function (o) { o.left -= kq * d; }); return null; }
    onWall(q).forEach(function (f) { f.at += kq * d; }); corners();
    if (i === 0 || i === n - 1) { // az 1. fal eleje is mozdult: a mennyezeti szerelvény és az aljzat, födém töréspontja ettől mér, de a helyén marad
      var spots = fits.filter(function (f) { return num(f.x) && num(f.y); }).map(function (f) { return { f: f, at: ET.fittingPlace(it, { on: 'mennyezet', x: f.x, y: f.y }) }; });
      var marks = ET.zones(home).filter(function (z) { return z.room === id; }).map(function (z) { return { z: z, box: ET.zoneBox(it, z) }; });
      r.at.x += out.x * d; r.at.y += out.y * d;
      marks.forEach(function (m) { ET.setZoneBox({ x: it.x + out.x * d, y: it.y + out.y * d, rot: it.rot }, m.z, m.box); });
      spots.forEach(function (s) { var v = ET.roomPoint({ x: it.x + out.x * d, y: it.y + out.y * d, rot: it.rot }, s.at); s.f.x = v.x; s.f.y = v.y; });
    }
    ET.followHome(home, was, id); return d;
  };

  /* Igazodás. A rajzolt él a sides falaihoz: { at: ide kerül, side: ehhez }, vagy null, ha tol-on belül nincs mihez.
     axis: az él ezen a tengelyen fut, at: a helye most. o: { out: az él melyik oldala van kívül (1, -1; 0: még nem tudni), lo, hi: az él két vége,
     thick: ekkora távolság legyen a szemközti faltól, tol } */
  ET.snapEdge = function (sides, axis, at, o) {
    var best = null;
    sides.forEach(function (s) {
      if (s.axis !== axis) return; var over = o.hi > s.lo && o.lo < s.hi || o.lo === o.hi && o.lo >= s.lo && o.lo <= s.hi, face = s.at + s.out * o.thick;
      (o.out === s.out ? (over && o.lo !== o.hi ? [] : [s.at]) : o.out ? [face] : over ? [face] : [s.at, face]).forEach(function (v) {
        var d = Math.abs(v - at); if (d > o.tol) return; d += over ? 0 : o.tol / 5; if (!best || d < best.d) best = { at: v, side: s, d: d };
      });
    });
    return best && { at: best.at, side: best.side };
  };

  // ---- Szerelvények ----

  function skips(except, id) { return Array.isArray(except) ? except.indexOf(id) >= 0 : except === id; }
  /* Egy szerelvény igazított helye a falon. o: { grid: a rács lépése, tol: a többi szerelvény ennyiről vonz (0: nem), except: ez nem számít (azonosító vagy lista),
     door, f, reach: az f kapcsoló az ajtó szélétől door mm-re áll be, ha az ajtószéltől legfeljebb reach mm-re van (reach nélkül: ha a helyétől legfeljebb tol mm-re) }
     Ha a falon nincs a közelben másik, a szoba lámpáival és a szemközti fal szerelvényeivel kerül egy vonalba (ET.lineUps), hogy a cső törés nélkül menjen.
     → { at, to: amelyik szerelvényhez igazodott, vagy null, door: az ajtóhoz állt be } */
  // Amihez a szobában a c irányban ('x' | 'y', a szoba saját rajzán) igazodni lehet: a mennyezeti szerelvények és a c-vel párhuzamos falakon lévők. [{ f, v }]
  ET.lineUps = function (home, room, c, except) {
    var walls = ET.roomShape(room).walls, out = []; ET.fittings(home).forEach(function (f) {
      if (skips(except, f.id) || f.room !== room.id || f.kind === 'doboz') return; if (f.on !== 'fal') { if (typeof f[c] === 'number') out.push({ f: f, v: f[c] }); return; }
      var w = walls.filter(function (q) { return q.id === f.wall; })[0]; if (w && w.dir[c] && typeof f.at === 'number' && f.at <= w.len) out.push({ f: f, v: w.from[c] + w.dir[c] * f.at });
    }); return out;
  };
  // A helyiség szemközti falai a v pontból a c irányban: { lo, hi }, vagy null (a ponton kívül, vagy az alak nem ismert)
  ET.spanAt = function (shape, v, c) {
    var k = c === 'x' ? 'y' : 'x', lo = null, hi = null; shape.walls.forEach(function (w) {
      if (w.dir[c]) return; var a = Math.min(w.from[k], w.to[k]), b = Math.max(w.from[k], w.to[k]), q = w.from[c]; if (v[k] < a || v[k] > b) return; if (q <= v[c] && (lo === null || q > lo)) lo = q; if (q >= v[c] && (hi === null || q < hi)) hi = q;
    }); return lo === null || hi === null || hi <= lo ? null : { lo: lo, hi: hi };
  };
  ET.NARROW = 2000; // mm: ennél nem szélesebb helyiségben (folyosó) a mennyezeti szerelvény mindig a két fal közé, középre áll. Nem szakmai érték
  /* A mennyezeti szerelvény igazított helye a szoba saját rajzán: a két fal közepére, a szoba közepére, a többi lámpához, a falak szerelvényeihez.
     o: { grid, tol (−1: nem igazodik), except } → { x, y, to: [amelyik szerelvényhez igazodott], on: { x, y: igazodott-e }, mid: { x, y: középen van-e }, narrow: { x, y } } */
  ET.snapCeiling = function (home, room, v, o) {
    var shape = ET.roomShape(room), core = ET.roomCore(shape), out = { to: [], on: {}, mid: {}, narrow: {} };
    ['x', 'y'].forEach(function (c) {
      var best = null, who = null, s = o.tol >= 0 && ET.spanAt(shape, v, c), l = s ? [{ v: (s.lo + s.hi) / 2, f: null }] : [];
      if (s && s.hi - s.lo <= ET.NARROW) { out.narrow[c] = true; best = l[0].v; } // folyosón nem vonzza el semmi a középvonalról
      else if (o.tol >= 0) l.concat({ v: core[c] + core[c === 'x' ? 'w' : 'h'] / 2, f: null }, ET.lineUps(home, room, c, o.except)).forEach(function (q) {
        var d = Math.abs(q.v - v[c]); if (d <= o.tol && (best === null || d < Math.abs(best - v[c]))) { best = q.v; who = q.f; }
      });
      out.on[c] = best !== null; out.mid[c] = best !== null && !who; out[c] = best === null ? Math.round(v[c] / o.grid) * o.grid : Math.round(best); if (who) out.to.push(who);
    }); return out;
  };
  /* Ami már ott áll, arra nem kerül rá (Szilveszter, 2026-12-25). Foglalt a hely, ha a falon hasonló magasságban van egy másik szerelvény; ilyenkor mellé áll, a mutató felőli oldalára, ha ott nem fér el, a másikra */
  var BOX = 40; // mm: egy szerelvénydoboz fele, mint a js/home-pair.js-ben; sorolt dugaljnál annyiszor ennyi. Rajzi érték
  function taken(home, room, wall, o) {
    var own = [o.f].concat([].concat(o.except || []).map(function (id) { return ET.fittingById(home, id); })).filter(Boolean); function tall(f) { return f.height || ET.defaultHeight(home, f.kind); } function half(f) { return BOX * (f.count || 1); }
    return ET.fittings(home).reduce(function (l, x) {
      if (skips(o.except, x.id) || x.id === (o.f && o.f.id) || x.on !== 'fal' || x.wall !== wall || x.room !== room.id || typeof x.at !== 'number' || x.kind === 'doboz') return l;
      var need = own.reduce(function (m, f) { var a = tall(f), b = tall(x); return f.kind !== 'doboz' && a && b && Math.abs(a - b) < 2 * BOX ? Math.max(m, half(f) + half(x)) : m; }, 0); return need ? l.concat({ id: x.id, at: x.at, need: need }) : l;
    }, []);
  }
  function beside(home, room, wall, at, want, len, busy, o) {
    function bad(v) { return busy.some(function (b) { return Math.abs(b.at - v) < b.need; }); } if (!bad(at)) return at;
    var l = busy.reduce(function (s, b) { return s.concat(b.at - b.need, b.at + b.need); }, []).filter(function (v) { return v >= BOX && v <= len - BOX && !bad(v) && !room.openings.some(function (q) { return q.wall === wall && typeof q.left === 'number' && q.type !== 'ablak' && v > q.left - BOX && v < q.left + q.width + BOX; }); });
    l.sort(function (a, b) { return Math.abs(a - want) - Math.abs(b - want); }); return l.length && Math.abs(l[0] - want) <= 400 ? l[0] : want;
  }
  ET.snapFitting = function (home, room, wall, at, o) {
    var len = room.walls.filter(function (w) { return w.id === wall; })[0].len, busy = o.f && o.tol > 0 ? taken(home, room, wall, o) : [], got = snapTo(home, room, wall, at, o, busy), to; if (!busy.length) return got;
    to = beside(home, room, wall, got.at, Math.min(Math.max(at, 0), len), len, busy, o); return to === got.at ? got : { at: to, to: null, beside: true };
  };
  function snapTo(home, room, wall, at, o, busy) {
    var len = room.walls.filter(function (w) { return w.id === wall; })[0].len, best = null;
    at = Math.min(Math.max(at, 0), len);
    if (o.door && o.tol > 0) { var beside = ET.doorSpot(home, Object.assign({}, o.f, { room: room.id, on: 'fal', wall: wall, at: at }), o.door, o.reach || len, !!o.reach, [].concat(o.except || [])); if (beside !== null && (o.reach || Math.abs(beside - at) <= o.tol)) return { at: beside, to: null, door: true }; } // js/home-pair.js
    ET.fittings(home).forEach(function (f) { if (skips(o.except, f.id) || f.on !== 'fal' || f.wall !== wall || f.at === null || f.at > len || busy.some(function (b) { return b.id === f.id; })) return; var d = Math.abs(f.at - at); if (d <= o.tol && (!best || d < best.d)) best = { d: d, f: f }; });
    if (!best && o.tol > 0) { var w = ET.roomShape(room).walls.filter(function (q) { return q.id === wall; })[0], c = w && w.dir.x ? 'x' : 'y'; if (w) ET.lineUps(home, room, c, o.except).forEach(function (q) { var u = Math.round((q.v - w.from[c]) * w.dir[c]), d = Math.abs(u - at); if (q.f.wall !== wall && u >= 0 && u <= len && d <= o.tol && (!best || d < best.d)) best = { d: d, f: q.f, at: u }; }); if (best) return { at: best.at, to: best.f }; }
    return best ? { at: best.f.at, to: best.f } : { at: Math.min(Math.round(at / o.grid) * o.grid, len), to: null };
  }

  // ---- Falak sarokról sarokra ----

  function same(a, b) { return a.x === b.x && a.y === b.y; }
  function seg(a, b) { return { from: a, to: b }; }
  function meets(a, b) {
    return ['x', 'y'].every(function (k) { return Math.max(Math.min(a.from[k], a.to[k]), Math.min(b.from[k], b.to[k])) <= Math.min(Math.max(a.from[k], a.to[k]), Math.max(b.from[k], b.to[k])); });
  }
  /* A sarkok a következővel; to-nak az utolsó sarokkal egy vonalban kell lennie. Ha a fal egyenesen folytatódik, az utolsó sarok kerül arrébb.
     null: nincs elmozdulás, vagy keresztezne egy korábbi falat */
  ET.addCorner = function (pts, to) {
    var n = pts.length, last = pts[n - 1], prev = pts[n - 2], list; if (!n) return [to]; if (same(last, to)) return null;
    list = prev && (prev.x === last.x && last.x === to.x || prev.y === last.y && last.y === to.y) ? pts.slice(0, -1) : pts.slice(); if (same(list[list.length - 1], to)) return null;
    var s = seg(list[list.length - 1], to); for (var i = 0; i < list.length - 2; i++) if (meets(seg(list[i], list[i + 1]), s)) return null;
    return list.concat(to);
  };
  /* A sarkokból szoba: { walls: [{ len, turn }], at }, az óramutató járása szerint, vagy null, ha nem zárható be.
     Ha az utolsó sarok nincs egy vonalban az elsővel, a hiányzó sarok hozzáadódik: elsősorban az utolsó falra merőlegesen. */
  ET.cornersRoom = function (pts) {
    var a = pts[0], l = pts[pts.length - 1], p = pts[pts.length - 2], tries, i; if (pts.length < 3) return null;
    var c = [{ x: l.x, y: a.y }, { x: a.x, y: l.y }]; if (p.x === l.x) c.reverse();
    tries = l.x === a.x || l.y === a.y ? [pts] : c.map(function (q) { return pts.concat(q); });
    for (i = 0; i < tries.length; i++) { var r = closed(tries[i]); if (r) return r; }
    return null;
  };
  function closed(pts) {
    var twice = 0, n = pts.length; pts.forEach(function (p, i) { var q = pts[(i + 1) % n]; twice += p.x * q.y - q.x * p.y; }); if (!twice) return null;
    if (twice < 0) pts = [pts[0]].concat(pts.slice(1).reverse());
    var dirs = pts.map(function (p, i) { var q = pts[(i + 1) % n]; return { x: Math.sign(q.x - p.x), y: Math.sign(q.y - p.y) }; });
    var keep = pts.filter(function (p, i) { var u = dirs[(i + n - 1) % n], v = dirs[i]; return u.x !== v.x || u.y !== v.y; }), m = keep.length; if (m < 4) return null; // az egyenesben lévő sarok kimarad
    var way = keep.map(function (p, i) { var q = keep[(i + 1) % m]; return { x: Math.sign(q.x - p.x), y: Math.sign(q.y - p.y), len: Math.abs(q.x - p.x) + Math.abs(q.y - p.y) }; });
    if (way.some(function (v, i) { var w = way[(i + 1) % m]; return v.x * w.x + v.y * w.y; })) return null; // visszafordul saját magára
    var walls = way.map(function (v, i) { var w = way[(i + 1) % m]; return { len: v.len, turn: v.x * w.y - v.y * w.x > 0 ? 'jobb' : 'bal' }; });
    return ET.roomShape({ walls: walls }).error ? null : { walls: walls, at: { x: keep[0].x, y: keep[0].y, rot: way[0].x ? (way[0].x > 0 ? 0 : 2) : way[0].y > 0 ? 1 : 3 } };
  }

  // ---- Ajtó, ablak ----

  // Az ilyen fajtájú nyílás legutóbbi mérete a tervben: { width, height, sill }, vagy null, ha még nem volt. Szabványméretet nem ad.
  ET.lastSize = function (home, type) {
    var s = home && home.sizes && home.sizes[type], all; if (s && s.width) return s;
    all = (home ? home.rooms : []).reduce(function (l, r) { return l.concat(r.openings); }, []).filter(function (o) { return o.type === type && o.width; }); s = all[all.length - 1];
    return s ? { width: s.width, height: s.height, sill: s.sill } : null;
  };
  ET.keepSize = function (home, o) {
    if (!o.type || !o.width) return; var s = { width: o.width, height: o.height }; if (ET.OPENINGS[o.type].sill) s.sill = o.sill === undefined ? null : o.sill;
    (home.sizes = home.sizes || {})[o.type] = s;
  };

  /* Mi van az ajtó (átjáró) túloldalán: { room, wall, left: onnan mérve a bal saroktól, gap: a két fal távolsága, opening: ha ott már fel van véve,
     annak az azonosítója }. null: nincs ott szoba, a nyílás nem fér a falára, vagy már össze van kötve. */
  ET.acrossOf = function (home, id) {
    var lay = layout(home), o = null, wall; home.rooms.forEach(function (r) { r.openings.forEach(function (x) { if (x.id === id) o = x; }); });
    if (!o || o.type !== 'ajto' && o.type !== 'atjaro' || o.left === null || !o.width || ET.twinOf(home, id)) return null;
    var hit = ET.contactsOf(lay, o.wall).map(function (c) {
      var u = c.a.start + c.a.step * o.left, v = u + c.a.step * o.width, lo = Math.min(u, v), hi = Math.max(u, v); if (lo < c.lo || hi > c.hi) return null;
      wall = c.b; var left = wall.step > 0 ? lo - wall.start : wall.start - hi, there = wall.item.room.openings.filter(function (x) { return x.wall === wall.id && x.left !== null && x.left < left + o.width && x.left + (x.width || 0) > left; });
      if (there.length > 1 || there[0] && (there[0].type === 'ablak' || ET.twinOf(home, there[0].id))) return null;
      return { room: wall.item.room, wall: wall.id, left: left, gap: c.gap, opening: there[0] ? there[0].id : null };
    }).filter(Boolean)[0];
    return hit || null;
  };
  // Összekötés a túloldallal, egy lépésben. A vastagság a két fal távolsága; ha összeérnek, még nem ismert
  ET.linkAcross = function (home, id) {
    var a = ET.acrossOf(home, id), l; if (!a) return null; l = a.opening ? ET.linkDoors(home, id, a.opening) : ET.linkToWall(home, id, a.wall); if (!l) return null;
    if (!a.opening) ET.twinOf(home, id).opening.left = a.left; l.thick = a.gap || null; return l;
  };

  /* Az ajtó, ablak egyik végének húzása; a másik vége marad. end: 'bal' | 'jobb', to: ide kerülne a vége a bal saroktól. o: { grid: a szélesség lépése,
     tol: a sarok és a szomszéd nyílás széle ennyiről vonz (0: nem) }. twin: a közös ajtó túloldala { room, opening }, ott is el kell férnie.
     → { left, width, tleft: a túloldali helye, ha ismert }, vagy null, ha a maradó vége sincs szabad helyen. Nem módosít. */
  ET.sizeOpening = function (room, x, end, to, twin, o) {
    var MIN = ET.DRAW_GRID, left = end === 'bal', was = left ? x.left : x.left + x.width, fix = left ? x.left + x.width : x.left, lo, hi, t = twin && twin.opening, sum = null;
    // a szabad szakasznak az a része, ahová a vége kerülhet, ha az f vége marad; down: a kisebb értékek felé nyílik
    function reach(list, f, down) { var g = list.filter(function (s) { return down ? f > s.from && f <= s.to : f >= s.from && f < s.to; })[0]; return g ? down ? [g.from, f - MIN] : [f + MIN, g.to] : null; }
    var a = reach(ET.freeSpots(room, x.wall, x.id), fix, left); if (!a) return null; lo = a[0]; hi = a[1];
    if (t && t.left !== null && t.wall) { // a túloldalon ugyanaz a pont sum - érték; eltérő szélességnél a közepük van egymás előtt (ET.homeLayout)
      sum = x.left + t.left + Math.round((x.width + (t.width === null ? x.width : t.width)) / 2); a = reach(ET.freeSpots(twin.room, t.wall, t.id), sum - fix, !left); if (!a) return null;
      lo = Math.max(lo, sum - a[1]); hi = Math.min(hi, sum - a[0]);
    } else if (t && t.wall) {
      var most = ET.freeSpots(twin.room, t.wall, t.id).reduce(function (m, g) { return Math.max(m, g.to - g.from); }, 0); if (left) lo = Math.max(lo, fix - most); else hi = Math.min(hi, fix + most);
    }
    if (lo > hi) return null; var end0 = left ? lo : hi, w = Math.max(MIN, Math.round(Math.abs(to - fix) / o.grid) * o.grid);
    if (left ? to > fix : to < fix) w = MIN;
    if (was >= lo && was <= hi && Math.abs(to - was) < o.grid / 2) to = was; else if (Math.abs(to - end0) <= o.tol) to = end0; else to = Math.min(Math.max(left ? fix - w : fix + w, lo), hi);
    return { left: left ? to : fix, width: Math.abs(to - fix), tleft: sum === null ? null : sum - Math.max(to, fix) };
  };

  /* A megfogható pontok helye a rajzon, képpontban, hogy egyik se takarja a másikat. list: [{ x, y: ahol lennie kellene, dir: a fal iránya, out: kifelé,
     half: a fal fele, busy: [[tól, ig]] a falon lévő ajtók, ablakok, szerelvények, a pont helyétől mérve }]. Két pont legalább gap távolságra kerül, a foglalt
     helytől gap felére: ehhez a falon odébb csúszik, vagy kijjebb kerül. Ahol erre nincs hely, ott a lehető legtávolabbra. → [{ x, y }], a list sorrendjében */
  ET.spreadGrips = function (list, gap) {
    var out = [], STEP = 4, EDGE = 12;
    list.map(function (q, i) { return i; }).sort(function (a, b) { return list[a].half - list[b].half || a - b; }).forEach(function (i) {
      var q = list[i], best = null, t, d, max = Math.max(0, Math.floor((q.half - EDGE) / STEP) * STEP);
      function test(t, d) {
        var x = q.x + q.dir.x * t + q.out.x * d, y = q.y + q.dir.y * t + q.out.y * d, cost = Math.abs(t) + d;
        q.busy.forEach(function (b) { var far = Math.max(b[0] - t, t - b[1]); if (far < gap / 2) cost += far < gap / 5 ? 600 : 200; });
        out.forEach(function (p) { var far = Math.hypot(p.x - x, p.y - y); if (far < gap) cost += 1000 + (gap - far) * 20; });
        if (!best || cost < best.cost) best = { x: x, y: y, cost: cost };
      }
      test(0, 0); if (best.cost) for (t = 0; t <= max; t += STEP) for (d = 0; d <= gap * 1.5; d += STEP) { test(t, d); if (t) test(0 - t, d); }
      out[i] = { x: best.x, y: best.y };
    });
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
