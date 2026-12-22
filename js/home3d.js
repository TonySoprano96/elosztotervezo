/* Lakástervező – a lakás 3D nézete, külső könyvtár nélkül.
   Két része van: a modell és a felületei képernyő nélkül is kiszámolhatók (tests/home.test.js), a megjelenítő csak böngészőben él.

   ET.home3d(rooms, links, only, fittings) → modell. Semmit nem módosít, és semmi nem tárolódik belőle. A helyek az ET.homeLayout rajzáé (mm, y lefelé),
   a z a kész padlótól felfelé. only: egyetlen szoba azonosítója; ilyenkor csak az a szoba, a saját falaival és nyílásaival.
     rooms:    [{ id, name, x, y: a neve helye, height, temp: a magasság ideiglenes, closed: van padlója }]
     openings: [{ id, twin, type, room, wall, box: { x0, x1, y0, y1, z0, z1 } a nyílás a falban, temp: van benne ideiglenes méret,
                  leaf: { hinge, tip, room: ahová nyílik }, vagy null }]  – a közös ajtó egyszer szerepel, twin a túloldali nyílás azonosítója
     parts:    [{ kind: 'tok' | 'lap' | 'kilincs' | 'uveg' | 'parkany', id: a nyílásé, temp, x0 … z1 }] téglatestek; későbbi szerelvény is így adható hozzá
     fittings: [{ id, kind, room, wall: a fal azonosítója vagy null, x, y, z, temp }] a kirajzolt szerelvények helye; a testük a parts-ban: kind 'szerelveny', col: a színe, edge: élekkel,
               round: { ax: tengely (0–2), r0, r1 } hengeres vagy kúpos test
     issues:   [{ level, title, text, room, opening, fitting, link, what }] – ami hiányzik vagy hibás, és ezért nem vagy csak jelképesen látszik
     box:      { x0, x1, y0, y1, z0, z1 } az egész befoglalója
     at(x, y, z): 'fal' | 'padlo' | null – mi van ezen a ponton
   ET.home3dMesh(modell, színek) → a kirajzolandó háromszögek és élek.

   Kamera és találat; a képernyőpont mindig CSS-képpont a kép bal felső sarkától, a hely mindig mm az ET.homeLayout rajzán, kerekítés nélkül.
   ET.home3dCamera(box, { yaw, pit, zoom, pan: [x, y] }, w, h) → kamera { r, u, c: jobbra, fel, a néző felé; T: a nézett pont; d: a távolsága; near: ennél közelebb nincs kép;
     fo: nagyítás; w, h: a kép mérete; mm: egy képpont mm-ben a T távolságában; sp, dir, flat, L: a nézésirány az eltoláshoz, az ET.home3dAlpha-hoz és a fényhez }
   ET.home3dSpot(kamera, [x, y, z]) → [sx, sy], vagy null, ha a pont a néző mögött van
   ET.home3dRay(kamera, sx, sy) → sugár { o: a szem helye, d: irány (egységvektor), near, far: a sugáron ettől eddig van kép }
   ET.home3dOn(modell, sugár, hol) → hol metszi a sugár a megadott síkot; húzáshoz. A sík a széleinél tovább tart, a kilógást az inside mutatja. null: nem metszi.
     hol: { room, wall } a fal szoba felőli síkja → { x, y, z, room, wall, at: a fal bal sarkától, height: a padlótól, inside }
          { room, on: 'padlo' | 'mennyezet' } → { x, y, z, room, inside: a szobán belül van }, vagy { z } bármilyen vízszintes sík → { x, y, z }
   ET.home3dPick(modell, kamera, sx, sy, { radius: a kis elemek köre, alapból 22 }) → mi van az ujj alatt; null: semmi
     { kind: 'szerelveny' | 'nyilas' | 'fal' | 'padlo', id: az elemé, a falé vagy a szobáé, room, wall: azonosító vagy null (a padló szoba nélkül: az aljzat széle),
       x, y, z: a megérintett pont, at, height: ugyanez a falon, a bal saroktól és a padlótól (fal nélkül null), part: az elem megérintett része (a parts kind-ja, vagy 'nyilas'), vagy null,
       off: hány képpontra van az ujjtól (0: pontosan alatta), clear: áttetsző fal, item: az elem a modell fittings, openings vagy rooms listájából, falnál null,
       through: az előtte lévő áttetsző falak ugyanilyen alakban, elölről hátra }
     Sorrend: tömör elem, majd nyílás üvege vagy üres része, majd tömör fal és padló, végül áttetsző fal. Ami tömör fal, padló vagy másik elem mögött van, az nem találat.
     Ha az ujj nem pontosan szerelvényen áll, a körön belüli, látható elemek közül a legközelebbi nyer; nyíláson állva csak az a szerelvény, amelynek a közepe közelebb van, mint a nyílásé. */
(function (root) {
  'use strict';
  var ET = root.ET;

  /* Csak a rajzhoz, mm. Egyik sem szakmai érték, a tervbe nem kerülnek be, és számítás nem épül rájuk.
     A height, opening, sill, pane a hiányzó adat helyén áll: ami ezzel készül, az csíkos vagy borostyánszínű, és az issues listában is szerepel. */
  var DRAW = ET.HOME3D_DRAW = { wall: 120, thin: 60, slab: 150, stub: 180, height: 2400, opening: 2000, sill: 900, pane: 1200, fitting: 1200 };

  function sorted(list) { return list.slice().sort(function (a, b) { return a - b; }).filter(function (v, i, l) { return !i || v !== l[i - 1]; }); }
  function metres(mm) { return (mm / 1000).toFixed(mm % 10 ? 3 : 2).replace('.', ',') + ' m'; }
  // Merre van szoba egy falponttól: irányonként egy bit (x+, y+, x−, y−)
  function side(v) { return v.x ? (v.x > 0 ? 1 : 4) : v.y > 0 ? 2 : 8; }
  var TOWARDS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // a bitek sorrendjében

  /* A falak tömör téglalapjai a rajzon, az ET.homeLayout eredményéből; az alaprajz (js/home-ui.js) és a 3D nézet is ebből rajzol.
     only: csak ennek a szobának a falai. → { items: a szobák, sides: az oldalaikkal, rects: [{ x0, x1, y0, y1, item, thin: nincs falvastagság }],
     depth(oldal, lo, hi): a fal vastagsága ott, spot }. A téglalap belelóghat egy szomszéd szobába: ott a szoba az érvényes. */
  ET.homeWalls = function (lay, links, only) {
    var D = DRAW.wall, rects = [];
    function mine(r) { return !only || r.id === only; }
    var sides = [], items = lay.rooms.map(function (it, i) {
      var tops = it.room.openings.map(function (o) { return (o.height || 0) + (o.type === 'ablak' && o.sill || 0); }), temp = it.room.height === null;
      var r = { i: i, room: it.room, group: it.group, closed: it.shape.area !== null, x: it.x, y: it.y, shape: it.shape, temp: temp, height: temp ? Math.max.apply(null, [DRAW.height].concat(tops.map(function (t) { return t + 100; }))) : it.room.height };
      r.sides = it.shape.walls.map(function (w, n) {
        var flat = !w.dir.x, a = flat ? it.y + w.from.y : it.x + w.from.x, b = flat ? it.y + w.to.y : it.x + w.to.x;
        // axis: a fal ezen a tengelyen fut, lo–hi között; at: a síkja, out: kifelé ez az előjel
        return { item: r, id: w.id, w: w, axis: flat ? 'y' : 'x', lo: Math.min(a, b), hi: Math.max(a, b), at: flat ? it.x + w.from.x : it.y + w.from.y, out: flat ? -w.inside.x : -w.inside.y, start: a, step: flat ? w.dir.y : w.dir.x, n: n };
      });
      sides = sides.concat(r.sides); return r;
    });
    // Ennél közelebb egymással szemben álló falak között egyetlen tömör fal van
    var lim = Math.max.apply(null, [3 * D].concat(lay.rooms.some(function (it) { return it.fixed; }) ? ET.WALL_NEAR : [], (links || []).map(function (l) { return l.thick || 0; })));
    sides.forEach(function (s) {
      s.facing = sides.filter(function (q) { return q !== s && q.item.group === s.item.group && q.axis === s.axis && q.out === -s.out; }).map(function (q) {
        return { lo: Math.max(s.lo, q.lo), hi: Math.min(s.hi, q.hi), gap: (q.at - s.at) * s.out };
      }).filter(function (f) { return f.hi > f.lo && f.gap >= 0 && f.gap <= lim; });
    });
    // A fal vastagsága lo–hi között: ahol másik szoba van a túloldalán, a kettő távolsága, különben a jelképes
    function depth(s, lo, hi) { var f = s.facing.filter(function (f) { return f.hi > lo && f.lo < hi; }).map(function (f) { return f.gap; }); return f.length ? Math.max.apply(null, f) : D; }
    function rect(s, lo, hi, d) { // d = 0: a két szoba fal nélkül ér össze (nincs falvastagság): vékony lap a közös vonalon
      var a = d ? s.at : s.at - DRAW.thin / 2, b = d ? s.at + s.out * d : s.at + DRAW.thin / 2, o = Math.min(a, b), e = Math.max(a, b);
      return s.axis === 'x' ? { x0: lo, x1: hi, y0: o, y1: e } : { x0: o, x1: e, y0: lo, y1: hi };
    }
    function spot(s, u, d) { var c = s.at + s.out * d / 2; return s.axis === 'x' ? { x: u, y: c } : { x: c, y: u }; } // egy pont a falban
    items.forEach(function (r) {
      if (!mine(r.room)) return;
      r.sides.forEach(function (s, i) {
        var bit = side(s.w.inside), marks = sorted([s.lo, s.hi].concat(s.facing.reduce(function (l, f) { return l.concat(f.lo, f.hi); }, [])));
        for (var k = 1; k < marks.length; k++) { var d = depth(s, marks[k - 1], marks[k]), q = rect(s, marks[k - 1], marks[k], d); q.item = r; q.bits = bit; q.thin = !d; rects.push(q); }
        // a kiugró sarok kitöltése
        if (r.room.walls[i].turn !== 'jobb') return;
        var next = r.sides[(i + 1) % r.sides.length], e = s.start + s.step * (s.hi - s.lo), n = next.start, da = depth(s, e - s.step - .5, e - s.step + .5) || DRAW.thin / 2, db = depth(next, n + next.step - .5, n + next.step + .5) || DRAW.thin / 2;
        var u = [e, e + s.step * db].sort(function (a, b) { return a - b; }), v = [s.at, s.at + s.out * da].sort(function (a, b) { return a - b; });
        rects.push(Object.assign(s.axis === 'x' ? { x0: u[0], x1: u[1], y0: v[0], y1: v[1] } : { x0: v[0], x1: v[1], y0: u[0], y1: u[1] }, { item: r, bits: 0, joins: [spot(s, e - s.step * .5, da), spot(next, n + next.step * .5, db)] }));
      });
    });
    return { items: items, sides: sides, rects: rects, depth: depth, spot: spot };
  };

  ET.home3d = function (rooms, links, only, fittings) {
    var lay = ET.homeLayout(rooms, links), D = DRAW.wall, out = { rooms: [], openings: [], fittings: [], parts: [], issues: [], box: null, only: only || null }, holes = [], done = {};
    function label(r) { return ET.roomLabel(rooms, r); }
    function issue(level, title, text, more) { var x = { level: level, title: title, text: text }; for (var k in more) x[k] = more[k]; out.issues.push(x); }
    function mine(r) { return !only || r.id === only; }
    var W = ET.homeWalls(lay, links, only), items = W.items, rects = W.rects, depth = W.depth;

    // ---- Nyílások ----
    function known(v) { return v === undefined || v === null ? null : v; }
    function opName(r, o) { var n = r.walls.map(function (w) { return w.id; }).indexOf(o.wall); return label(r) + ', ' + (o.type ? ET.OPENINGS[o.type].name.toLowerCase() : 'nyílás') + (n < 0 ? '' : ' a ' + (n + 1) + '. falon').replace(' a 1.', ' az 1.').replace(' a 5.', ' az 5.'); }
    function sideOf(r, o) { var it = items.filter(function (x) { return x.room === r; })[0]; return it && it.sides.filter(function (s) { return s.id === o.wall; })[0]; }
    function put(kind, o, temp, s, u0, u1, v0, v1, z0, z1) { // u: a tengely mentén, v: a falsíktól kifelé
      var a = s.at + s.out * v0, b = s.at + s.out * v1, p = { kind: kind, id: o.id, temp: temp, z0: z0, z1: z1 }, U = [Math.min(u0, u1), Math.max(u0, u1)], V = [Math.min(a, b), Math.max(a, b)];
      if (s.axis === 'x') { p.x0 = U[0]; p.x1 = U[1]; p.y0 = V[0]; p.y1 = V[1]; } else { p.x0 = V[0]; p.x1 = V[1]; p.y0 = U[0]; p.y1 = U[1]; }
      out.parts.push(p);
    }
    function opening(r, o, twin, shared) {
      var name = opName(r, o), ref = { room: r.id, opening: o.id }, s = sideOf(r, o); if (!s) return;
      var bad = ET.openingIssues(r, o).map(function (x) { return [name, x]; }).concat(twin ? ET.openingIssues(twin.room, twin.opening).map(function (x) { return [opName(twin.room, twin.opening), x]; }) : []);
      var stop = bad.filter(function (b) { return b[1].code !== 'magas'; });
      if (stop.length) { stop.forEach(function (b) { issue(b[1].level, b[0], b[1].text + ' Itt addig nem látszik.', Object.assign({ what: 'place' }, ref)); }); return; }
      bad.forEach(function (b) { issue(b[1].level, b[0], b[1].text, Object.assign({ what: 'high' }, ref)); });

      var a = s.start + s.step * o.left, b = a + s.step * o.width, u0 = Math.min(a, b), u1 = Math.max(a, b), d = depth(s, u0, u1), v0 = 0, v1 = d;
      if (shared) { v1 = s.axis === 'x' ? shared.h : shared.w; if (s.axis === 'x') { u0 = shared.x; u1 = u0 + shared.w; } else { u0 = shared.y; u1 = u0 + shared.h; } }
      if (!v1) { v0 = -DRAW.thin / 2; v1 = DRAW.thin / 2; }
      // magasság és parapet; ami hiányzik, ideiglenes
      var win = o.type === 'ablak', lacks = [], H = s.item.height, h = known(o.height), z0 = 0;
      if (win) { z0 = known(o.sill); if (z0 === null) { lacks.push('a parapetmagassága'); z0 = Math.max(0, Math.min(DRAW.sill, H - (h || DRAW.pane) - 100)); } }
      if (h === null) { lacks.push('a magassága'); h = Math.max(100, Math.min(win ? DRAW.pane : DRAW.opening, H - z0 - 100)); }
      var temp = lacks.length > 0, z1 = Math.min(z0 + h, H); z0 = Math.min(z0, z1 - 1);
      var it = { id: o.id, twin: twin ? twin.opening.id : null, type: o.type, room: r.id, wall: o.wall, temp: temp, leaf: null, box: null }, q = { x0: u0, x1: u1, y0: 0, y1: 0, z0: z0, z1: z1 }, v = [s.at + s.out * v0, s.at + s.out * v1].sort(function (a, b) { return a - b; });
      if (s.axis === 'x') { q.y0 = v[0]; q.y1 = v[1]; } else { q.x0 = v[0]; q.x1 = v[1]; q.y0 = u0; q.y1 = u1; }
      it.box = q; holes.push(q); out.openings.push(it);

      var door = o.type === 'ajto', F = Math.min(45, (u1 - u0) / 6), E = 14, zt = Math.max(z0, z1 - F);
      if (door || win || temp) { // tok
        put('tok', o, temp, s, u0, u0 + F, v0 - E, v1 + E, z0, z1); put('tok', o, temp, s, u1 - F, u1, v0 - E, v1 + E, z0, z1); put('tok', o, temp, s, u0 + F, u1 - F, v0 - E, v1 + E, zt, z1);
      }
      if (win) {
        put('parkany', o, temp, s, u0 + F, u1 - F, v0 - 45, v1 + 30, z0, z0 + Math.min(30, h / 6));
        put('uveg', o, temp, s, u0 + F, u1 - F, (v0 + v1) / 2 - 6, (v0 + v1) / 2 + 6, z0 + Math.min(30, h / 6), zt);
      }
      if (door) {
        // a lap annál a szobánál, amelyikbe nyílik
        var me = twin && known(o.swing) === 'ki' ? twin : { room: r, opening: o }, w = me.opening, m = sideOf(me.room, w), in_ = w.swing === 'be';
        if (!known(w.hinge) || !known(w.swing)) {
          lacks.push('a nyitásiránya'); put('lap', o, true, s, u0 + F, u1 - F, (v0 + v1) / 2 - 20, (v0 + v1) / 2 + 20, 8, zt);
        } else {
          var first = m.step > 0 ? u0 : u1, last = m.step > 0 ? u1 : u0, bal = w.hinge === 'bal', hu = bal ? first : last, dir = (bal ? 1 : -1) * m.step;
          var near = in_ ? (v0 < 0 ? DRAW.thin / 2 : 0) : -v1, way = in_ ? -1 : 1, W = u1 - u0; // a lap síkja: a szoba felé (be) vagy a fal túloldalán (ki)
          var f0 = way * (Math.abs(near) + E), f1 = way * (Math.abs(near) + W), z = Math.min(1050, z1 * .5);
          put('lap', o, temp, m, hu, hu + dir * 40, f0, f1, 8, Math.max(20, zt));
          put('kilincs', o, temp, m, hu - dir * 45, hu + dir * 85, f1 - way * 85, f1 - way * 65, z - 10, z + 10); put('kilincs', o, temp, m, hu - dir * 45, hu - dir * 30, f1 - way * 190, f1 - way * 65, z - 10, z + 10); put('kilincs', o, temp, m, hu + dir * 70, hu + dir * 85, f1 - way * 190, f1 - way * 65, z - 10, z + 10);
          var P = function (u, k) { var c = m.at + m.out * k; return m.axis === 'x' ? { x: u, y: c } : { x: c, y: u }; };
          it.leaf = { hinge: P(hu, way * Math.abs(near)), tip: P(hu, f1), room: in_ ? me.room.id : null };
        }
      }
      if (!o.type) lacks.push('a fajtája');
      if (lacks.length) issue('warn', name, 'hiányzik ' + lacks.slice(0, -1).join(', ') + (lacks.length > 1 ? ' és ' : '') + lacks[lacks.length - 1] + '.', Object.assign({ what: temp ? 'height' : 'swing' }, ref));
      it.temp = lacks.length > 0;
    }
    // a közös ajtó egyszer; ha a két oldala nem pontosan ér össze (hurok), akkor is, az elsőként megadott oldal helyén
    lay.doors.forEach(function (d) {
      var a = d.a, b = d.b, s = sideOf(a.room, a.opening), t = sideOf(b.room, b.opening); if (!s || !t || !mine(a.room) && !mine(b.room)) return;
      if (!d.joined && s.item.group !== t.item.group) return;
      done[a.opening.id] = done[b.opening.id] = true;
      if (only && b.room.id === only) opening(b.room, b.opening, a, d.box); else opening(a.room, a.opening, b, d.box);
    });
    items.forEach(function (r) { if (mine(r.room)) r.room.openings.forEach(function (o) { if (!done[o.id]) opening(r.room, o, null, null); }); });

    // ---- Szerelvények ---- a méretük csak rajzi
    var place = { rooms: rooms };
    (fittings || []).forEach(function (f) {
      var r = rooms.filter(function (x) { return x.id === f.room; })[0], it = r && mine(r) && items.filter(function (x) { return x.room === r; })[0], src = it && lay.rooms.filter(function (x) { return x.room === r; })[0], p = it && ET.fittingPlace(src, f), wall = f.on === 'fal';
      if (r && mine(r)) ET.fittingIssues(place, f).forEach(function (e) { issue(e.level, ET.fittingName(f) + ', ' + label(r), e.text + (it && !p ? ' Addig itt nem látszik.' : ''), { what: 'fitting', room: r.id, fitting: f.id }); });
      if (!p) return; var s = wall ? it.sides.filter(function (x) { return x.id === f.wall; })[0] : null, temp = wall ? f.height === null : it.temp, z = wall ? (temp ? Math.min(DRAW.fitting, it.height) : f.height) : it.height, u = wall ? s.start + s.step * f.at : 0;
      out.fittings.push({ id: f.id, kind: f.kind, room: r.id, wall: wall ? f.wall : null, x: p.x, y: p.y, z: z, temp: temp });
      function last(col, edge) { var q = out.parts[out.parts.length - 1]; q.col = col; q.edge = !!edge; return q; }
      // du: a fal mentén, v: a faltól befelé, dz: a középtől felfelé
      function slab(col, u0, u1, v0, v1, z0, z1, edge) { put('szerelveny', f, temp, s, u + s.step * u0, u + s.step * u1, -v1, -v0, Math.max(0, z + z0), z + z1); return last(col, edge); }
      function disc(col, r0, r1, v0, v1, du, dz) { slab(col, (du || 0) - Math.max(r0, r1), (du || 0) + Math.max(r0, r1), v0, v1, (dz || 0) - Math.max(r0, r1), (dz || 0) + Math.max(r0, r1)).round = { ax: s.axis === 'x' ? 1 : 0, r0: s.out > 0 ? r1 : r0, r1: s.out > 0 ? r0 : r1 }; } // r0: a falnál, r1: a vége
      function drop(col, r0, r1, z0, z1) { var R = Math.max(r0, r1); out.parts.push({ kind: 'szerelveny', id: f.id, temp: temp, x0: p.x - R, x1: p.x + R, y0: p.y - R, y1: p.y + R, z0: z - z1, z1: z - z0 }); last(col).round = { ax: 2, r0: r1, r1: r0 }; } // z0, z1: a mennyezettől lefelé, r0 fent
      var tool = ET.FITTINGS[f.kind].tool, big = f.kind === 'kiallas3' ? 1.35 : 1, i, n = f.count || 1;
      if (tool === 'eloszto') { slab('board', -200, 200, 0, 110, -280, 280, true); slab('frame', -178, 178, 110, 120, -255, 255, true); slab('dark', -140, 140, 120, 124, 60, 170, true); slab('dark', -140, 140, 120, 124, -100, 10, true); slab('metal', 145, 160, 120, 138, -30, 30); }
      else if (tool === 'dugalj') { slab('frame', -36 * n - 6, 36 * n + 6, 0, 12, -42, 42, true); for (i = 0; i < n; i++) { disc('metal', 27, 27, 12, 14, (i - (n - 1) / 2) * 72); disc('dark', 21, 21, 14, 15, (i - (n - 1) / 2) * 72); } }
      else if (tool === 'kapcsolo') { slab('frame', -42, 42, 0, 12, -42, 42, true); if (f.kind === 'csillar') { slab('frame', -29, -2, 12, 19, -29, 29, true); slab('frame', 2, 29, 12, 19, -29, 29, true); } else slab('frame', -29, 29, 12, 19, -29, 29, true); }
      else if (tool === 'lampa') { if (wall) { disc('metal', 55, 55, 0, 22); disc('lamp', 70, 105, 22, 130); } else { drop('metal', 60, 60, 0, 25); drop('dark', 7, 7, 25, 330); drop('lamp', 70, 165, 330, 480); } }
      else if (tool === 'kiallas') { if (wall) { disc('frame', 45 * big, 45 * big, 0, 14); disc('dark', 11 * big, 11 * big, 14, 95); } else { drop('frame', 50 * big, 50 * big, 0, 14); drop('dark', 12 * big, 12 * big, 14, 130); } }
      else if (f.kind === 'doboz') { if (wall) { disc('frame', 52, 52, 0, 14); disc('metal', 36, 36, 14, 16); } else { drop('frame', 60, 60, 0, 16); drop('metal', 40, 40, 16, 19); } }
      else if (wall) slab('metal', -45, 45, 0, 30, -45, 45, true); else drop('metal', 60, 60, 0, 35);
    });

    // ---- Jelzések ----
    var top = [];
    rooms.forEach(function (r) {
      if (!mine(r)) return; var it = items.filter(function (x) { return x.room === r; })[0], err = ET.roomShape(r).error, ref = { room: r.id };
      if (!it) top.push(['warn', label(r), 'még nem rajzolható. ' + err.text, 'shape', ref]);
      else {
        if (it.temp) top.push(['warn', label(r), 'hiányzik a belmagassága. A falai addig csíkosak, ' + metres(it.height) + ' ideiglenes magassággal.', 'room', ref]);
        if (!it.closed) top.push(['error', label(r), 'nincs padlója a rajzon. ' + err.text, 'shape', ref]);
      }
    });
    top = top.map(function (x) { return Object.assign({ level: x[0], title: x[1], text: x[2], what: x[3] }, x[4]); });
    lay.issues.forEach(function (e) { if (!only || e.rooms.indexOf(only) >= 0) top.push({ level: e.level, title: e.title, text: e.code === 'vastagsag' ? 'hiányzik a falvastagság. A két szoba közti fal addig jelképes, vékony lap.' : e.text, what: 'link', link: e.link, room: e.rooms[e.walls ? 0 : 1], walls: e.walls }); });
    out.issues = top.concat(out.issues);

    // ---- Rács: minden sík egyszer, így a szomszédos felületek pontosan összeérnek ----
    var shown = items.filter(function (r) { return mine(r.room); });
    function all(a, b) { return sorted(rects.concat(holes).reduce(function (l, q) { l.push(q[a], q[b]); return l; }, shown.reduce(function (l, r) { return l.concat(r.shape.corners.map(function (c) { return r[a.charAt(0)] + c[a.charAt(0)]; })); }, []))); }
    var xs = all('x0', 'x1'), ys = all('y0', 'y1'), nx = Math.max(xs.length - 1, 0), ny = Math.max(ys.length - 1, 0), cells = [];
    function ix(list, v) { return list.indexOf(v); }
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2, room = null;
      shown.forEach(function (r) { // páratlan sok fal van tőle balra: benne van
        if (r.closed && !room && r.sides.filter(function (s) { return s.axis === 'y' && s.at < x && s.lo < y && s.hi > y; }).length % 2) room = r;
      });
      cells.push({ room: room, wall: false, bits: 0, joins: [], h: 0, temp: false });
    }
    function eachCell(q, fn) { for (var b = ix(ys, q.y0), e = ix(ys, q.y1); b < e; b++) for (var a = ix(xs, q.x0), f = ix(xs, q.x1); a < f; a++) fn(cells[b * nx + a]); }
    rects.forEach(function (q) { eachCell(q, function (c) {
      if (c.room && !q.thin) return; c.room = null;
      var h = q.item.height, t = q.item.temp; // a közös fal a magasabb szobáé szerint; ismert magasság mellett az ideiglenes nem számít
      if (!c.wall || c.temp && !t) { c.h = h; c.temp = t; } else if (c.temp === t) c.h = Math.max(c.h, h);
      c.wall = true; c.bits |= q.bits; if (q.joins) c.joins = c.joins.concat(q.joins);
    }); });
    // a sarok a két fala közül a tömörebbet követi. key: a cella falának iránya, sarokban '&' jellel elválasztva a csatlakozó falaké
    function bitsAt(p) { var a = 0, b = 0; while (a < nx && xs[a + 1] <= p.x) a++; while (b < ny && ys[b + 1] <= p.y) b++; var c = cells[b * nx + a]; return c ? c.bits : 0; }
    cells.forEach(function (c) { if (c.wall) c.key = c.bits ? String(c.bits) : sorted(c.joins.map(bitsAt)).join('&'); });
    // keskeny rés két fal között (például eltérő falvastagság a saroknál): tömör
    if (!only) [[nx, 1, ny, nx, xs], [ny, nx, nx, 1, ys]].forEach(function (g) {
      for (var row = 0; row < g[2]; row++) for (var k = 0, from = -1; k < g[0]; k++) {
        var c = cells[row * g[3] + k * g[1]]; if (!c.room && !c.wall) continue;
        if (from >= 0 && k - from > 1 && g[4][k] - g[4][from + 1] <= D) {
          var p = cells[row * g[3] + from * g[1]], w = [p, c].filter(function (q) { return q.wall; });
          if (w.length) for (var f = from + 1; f < k; f++) Object.assign(cells[row * g[3] + f * g[1]], { wall: true, key: w[w.length - 1].key, h: Math.max.apply(null, w.map(function (q) { return q.h; })), temp: w.every(function (q) { return q.temp; }) });
        }
        from = k;
      }
    });
    cells.forEach(function (c) { c.holes = []; }); holes.forEach(function (q) { eachCell(q, function (c) { c.holes.push(q); }); });
    var zs = sorted([-DRAW.slab, 0, DRAW.stub].concat(cells.filter(function (c) { return c.wall; }).map(function (c) { return c.h; }), holes.reduce(function (l, q) { return l.concat(q.z0, q.z1); }, []))), nz = zs.length - 1;
    // egy rácselem: 0 üres, 1 aljzat, 2 a fal töve (mindig tömör), 3-tól a fal fölötte: a keys sorszáma + 3
    var keys = []; cells.forEach(function (c) { if (c.wall && keys.indexOf(c.key) < 0) keys.push(c.key); });
    function cellAt(c, z) { return !c || !c.room && !c.wall ? 0 : z < 0 ? 1 : c.room || z > c.h || c.holes.some(function (q) { return z > q.z0 && z < q.z1; }) ? 0 : z < DRAW.stub ? 2 : 3 + keys.indexOf(c.key); }
    out.grid = { xs: xs, ys: ys, zs: zs, nx: nx, ny: ny, nz: nz, cells: cells, keys: keys, cellAt: cellAt };
    out.box = { x0: xs[0] || 0, x1: xs[nx] || 0, y0: ys[0] || 0, y1: ys[ny] || 0, z0: -DRAW.slab, z1: zs[nz] };
    out.at = function (x, y, z) {
      var a = 0, b = 0; while (a < nx && xs[a + 1] <= x) a++; while (b < ny && ys[b + 1] <= y) b++;
      var v = a < nx && b < ny && x >= xs[0] && y >= ys[0] && z >= -DRAW.slab ? cellAt(cells[b * nx + a], z) : 0; return v === 1 ? 'padlo' : v ? 'fal' : null;
    };
    out.rooms = shown.map(function (r) { var c = ET.roomCore(r.shape); return { id: r.room.id, name: r.room.name, x: r.x + c.x + c.w / 2, y: r.y + c.y + c.h / 2, w: c.w, h: c.h, height: r.height, temp: r.temp, closed: r.closed }; });
    out.shapes = shown;
    return out;
  };

  /* A fal láthatósága: 1 = tömör, kisebb = áttetsző. key: a fal iránya (grid.keys), dir: a néző vízszintes nézésiránya (egységvektor),
     flat: 1 vízszintes nézetnél, 0 felülről. Az a fal áttetsző, amelyiken át a mögötte lévő szoba látszik. */
  ET.home3dAlpha = function (key, dir, flat) {
    var most = Math.min.apply(null, key.split('&').map(function (bits) { return TOWARDS.reduce(function (m, t, i) { return bits & (1 << i) ? Math.max(m, t[0] * dir.x + t[1] * dir.y) : m; }, -1); }));
    var k = Math.max(0, Math.min(1, (most * flat - .06) / .2)); return 1 - .88 * k * k * (3 - 2 * k);
  };

  // ---------- Felületek ----------
  // Egy csúcs: hely (3), irány (3), szín (3), minta (1: rács a padlón, 2: csík), mintahely (2), átlátszóság (1)
  var STRIDE = ET.HOME3D_STRIDE = 13;
  /* C: { wall, cap, floor, slab, temp, frame, leaf, metal, glass } színek 0–1 között.
     faces: { kulcs: számok }, lines: { kulcs: [x0, y0, z0, x1, y1, z1, …] }. A kulcs: 'tomor', vagy a fal iránya (grid.keys), vagy '…|…': két különböző fal közti,
     csak az egyik áttetszőségekor látszó lap; shade: a padlóra és a talajra kerülő lágy árnyék, glass: az üvegek. */
  ET.home3dMesh = function (m, C) {
    var g = m.grid, xs = g.xs, ys = g.ys, zs = g.zs, nx = g.nx, ny = g.ny, nz = g.nz, out = { faces: {}, lines: {}, shade: [], glass: [] }, V = new Int16Array(nx * ny * nz), i, j, k;
    function cell(a, b) { return a < 0 || b < 0 || a >= nx || b >= ny ? null : g.cells[b * nx + a]; }
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) V[(k * ny + j) * nx + i] = g.cellAt(cell(i, j), (zs[k] + zs[k + 1]) / 2);
    function vox(a, b, c) { return a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz ? 0 : V[(c * ny + b) * nx + a]; }
    function key(v) { return v < 3 ? 'tomor' : g.keys[v - 3]; }
    function list(o, name) { return o[name] = o[name] || []; }
    // körbejárás a normálvektor szerint, hogy a hátlap elhagyható legyen
    function quad(to, p, n, c, mat, uv, al) {
      var a = p[0], b = p[1], d = p[2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      var turn = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
      (turn > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).slice(0, p[3] ? 6 : 3).forEach(function (q) { to.push(p[q][0], p[q][1], p[q][2], n[0], n[1], n[2], c[0], c[1], c[2], mat || 0, uv ? p[q][0] - uv[0] : 0, uv ? p[q][1] - uv[1] : 0, al ? al[q] : 1); });
    }
    // egy téglatest ax tengelyű, s oldali lapja
    function face(to, lo, hi, ax, s, c, mat, uv) {
      var o = (ax + 1) % 3, e = (ax + 2) % 3, n = [0, 0, 0]; n[ax] = s;
      quad(to, [[lo, lo], [hi, lo], [hi, hi], [lo, hi]].map(function (q) { var p = []; p[ax] = s > 0 ? hi[ax] : lo[ax]; p[o] = q[0][o]; p[e] = q[1][e]; return p; }), n, c, mat, uv);
    }
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var v = vox(i, j, k); if (!v) continue;
      var c = cell(i, j), lo = [xs[i], ys[j], zs[k]], hi = [xs[i + 1], ys[j + 1], zs[k + 1]];
      [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach(function (d) {
        var w = vox(i + d[0], j + d[1], k + d[2]), ax = d[0] ? 0 : d[1] ? 1 : 2, s = d[ax]; if (w === v || w && (v === 1 || w === 1)) return;
        var up = s > 0 && ax === 2, capped = up && (w || zs[k + 1] === c.h), col = v === 1 ? up ? C.floor : C.slab : capped ? C.cap : C.wall;
        face(list(out.faces, w ? key(v) + '|' + key(w) : key(v)), lo, hi, ax, s, col, v === 1 ? up && c.room ? 1 : 0 : c.temp ? 2 : 0, c.room ? [c.room.x, c.room.y] : null);
      });
    }
    // Élek: ahol a négy szomszédos rácselem nem sík felületet ad
    function edge(name, p, q) { list(out.lines, name).push(p[0], p[1], p[2], q[0], q[1], q[2]); }
    [[0, 1, 2], [1, 0, 2], [2, 0, 1]].forEach(function (A) {
      var S = [xs, ys, zs], ax = A[0], o = A[1], e = A[2];
      for (var a = 0; a < S[o].length; a++) for (var b = 0; b < S[e].length; b++) {
        var from = null, name = null;
        for (var t = 0; t <= S[ax].length; t++) {
          var now = null;
          if (t < S[ax].length - 1) {
            var q = [[-1, -1], [0, -1], [0, 0], [-1, 0]].map(function (d) { var p = []; p[ax] = t; p[o] = a + d[0]; p[e] = b + d[1]; return vox(p[0], p[1], p[2]); }), n = q.filter(Boolean).length;
            if (n === 1 || n === 3 || n === 2 && !!q[0] === !!q[2]) now = sorted(q.filter(Boolean).map(function (v) { return v < 3 ? 0 : v; })).slice(-2).map(key).join('|');
          }
          if (now === name) continue;
          if (name !== null) { var P = [], Q = []; P[ax] = S[ax][from]; Q[ax] = S[ax][t]; P[o] = Q[o] = S[o][a]; P[e] = Q[e] = S[e][b]; edge(name, P, Q); }
          name = now; from = t;
        }
      }
    });

    // Lágy árnyék: a talajon a lakás körül, a padlón a falak tövében; a szélén teljesen átlátszó
    function soft(p, al) { quad(out.shade, p, [0, 0, 1], [0, 0, 0], 0, null, al); }
    function fan(x, y, z, r, a0, dark) { for (var n = 0; n < 6; n++) { var a = a0 + n * Math.PI / 12, b = a + Math.PI / 12; soft([[x, y, z], [x + Math.cos(a) * r, y + Math.sin(a) * r, z], [x + Math.cos(b) * r, y + Math.sin(b) * r, z]], [dark, 0, 0]); } }
    // a talajon a legközelebbi faltól mért távolság szerint, egyenletes hálóval: így a beugró sarkoknál sincs éle
    var R = 900, z0 = -DRAW.slab, B = m.box, st = Math.max(150, (B.x1 - B.x0 + 2 * R) / 70, (B.y1 - B.y0 + 2 * R) / 70), gx = Math.ceil((B.x1 - B.x0 + 2 * R) / st), gy = Math.ceil((B.y1 - B.y0 + 2 * R) / st), foot = [], D = [];
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) if (vox(i, j, 0)) { var s0 = i; while (i + 1 < nx && vox(i + 1, j, 0)) i++; foot.push([xs[s0], xs[i + 1], ys[j], ys[j + 1]]); }
    for (j = 0; j <= gy; j++) for (i = 0; i <= gx; i++) {
      var X = B.x0 - R + i * st, Y = B.y0 - R + j * st, near = foot.reduce(function (d, f) { return Math.min(d, Math.hypot(Math.max(f[0] - X, X - f[1], 0), Math.max(f[2] - Y, Y - f[3], 0))); }, R);
      D.push([X, Y, z0, .24 * Math.pow(1 - near / R, 1.6)]);
    }
    if (foot.length) for (j = 0; j < gy; j++) for (i = 0; i < gx; i++) { var t0 = j * (gx + 1) + i, c4 = [D[t0], D[t0 + 1], D[t0 + gx + 2], D[t0 + gx + 1]], al = c4.map(function (p) { return p[3]; }); if (Math.max.apply(null, al) > .002) soft(c4, al); }
    m.shapes.forEach(function (r) {
      if (!r.closed) return; var core = ET.roomCore(r.shape), s = Math.min(420, core.w / 3, core.h / 3), n = r.shape.walls.length, z = 3, dk = .2;
      r.shape.walls.forEach(function (w, i) {
        var a = [r.x + w.from.x, r.y + w.from.y], b = [r.x + w.to.x, r.y + w.to.y], q = w.inside;
        soft([[a[0], a[1], z], [b[0], b[1], z], [b[0] + q.x * s, b[1] + q.y * s, z], [a[0] + q.x * s, a[1] + q.y * s, z]], [dk, dk, 0, 0]);
        if (r.room.walls[i].turn === 'bal') { var p = r.shape.walls[(i + 1) % n].inside, t = Math.atan2(q.y, q.x), u = Math.atan2(p.y, p.x), dt = Math.atan2(Math.sin(u - t), Math.cos(u - t)); fan(b[0], b[1], z, s, dt > 0 ? t : u, dk); }
      });
    });

    // Tok, ajtólap, kilincs, párkány, üveg
    var COL = { tok: C.frame, parkany: C.frame, lap: C.leaf, kilincs: C.metal, uveg: C.glass };
    var SZ = { board: C.board || C.metal, frame: C.frame, metal: C.metal, dark: C.dark || C.metal, lamp: C.lamp || C.frame };
    // hengeres vagy kúpos test: a palástja és a két vége
    function round(p, col) {
      var to = list(out.faces, 'tomor'), lo = [p.x0, p.y0, p.z0], hi = [p.x1, p.y1, p.z1], ax = p.round.ax, o = (ax + 1) % 3, e = (ax + 2) % 3, N = 20, mid = [0, 1, 2].map(function (q) { return (lo[q] + hi[q]) / 2; });
      function at(end, r, a) { var v = []; v[ax] = end; v[o] = mid[o] + Math.cos(a) * r; v[e] = mid[e] + Math.sin(a) * r; return v; }
      for (var q = 0; q < N; q++) {
        var a = q * 2 * Math.PI / N, b = a + 2 * Math.PI / N, n = [0, 0, 0], up = [0, 0, 0], dn = [0, 0, 0]; n[o] = Math.cos((a + b) / 2); n[e] = Math.sin((a + b) / 2); up[ax] = 1; dn[ax] = -1;
        quad(to, [at(lo[ax], p.round.r0, a), at(lo[ax], p.round.r0, b), at(hi[ax], p.round.r1, b), at(hi[ax], p.round.r1, a)], n, col);
        quad(to, [at(hi[ax], 0, 0), at(hi[ax], p.round.r1, a), at(hi[ax], p.round.r1, b)], up, col); quad(to, [at(lo[ax], 0, 0), at(lo[ax], p.round.r0, a), at(lo[ax], p.round.r0, b)], dn, col);
        if (p.round.r0 > 30) [[lo[ax], p.round.r0], [hi[ax], p.round.r1]].forEach(function (c) { edge('tomor', at(c[0], c[1], a), at(c[0], c[1], b)); });
      }
    }
    m.parts.forEach(function (p) {
      if (p.round) { round(p, p.temp ? C.temp : SZ[p.col]); return; }
      var lo = [p.x0, p.y0, p.z0], hi = [p.x1, p.y1, p.z1], glass = p.kind === 'uveg', to = glass ? out.glass : list(out.faces, 'tomor'), ax, s;
      for (ax = 0; ax < 3; ax++) for (s = -1; s < 2; s += 2) if (!glass || hi[ax] - lo[ax] < 20) face(to, lo, hi, ax, s, p.temp && p.kind !== 'kilincs' ? C.temp : p.col ? SZ[p.col] : COL[p.kind], 0);
      if (p.kind === 'lap' || p.kind === 'tok' || p.edge) [0, 1, 2].forEach(function (ax) { [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(function (q) {
        var a = [], b = [], o = (ax + 1) % 3, e = (ax + 2) % 3; a[ax] = lo[ax]; b[ax] = hi[ax]; a[o] = b[o] = q[0] ? hi[o] : lo[o]; a[e] = b[e] = q[1] ? hi[e] : lo[e]; edge('tomor', a, b);
      }); });
    });
    return out;
  };

  // ---------- Kamera ----------
  var FO = 1 / Math.tan(14 * Math.PI / 180);
  function solid(alpha) { return alpha > .995; } // a rajz és a találat közös határa: e fölött a fal tömör
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

  // Az adott irányból az egész befoglaló kitölti a képet, ehhez jön a nagyítás és az eltolás
  ET.home3dCamera = function (B, view, w, h) {
    var cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pit), sp = Math.sin(view.pit), r = [cy, -sy, 0], u = [-sy * sp, -cy * sp, cp], c = [sy * cp, cy * cp, sp], T = [(B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, (B.z0 + B.z1) / 2], d = 1, i;
    var P = []; for (i = 0; i < 8; i++) P.push([i & 1 ? B.x1 : B.x0, i & 2 ? B.y1 : B.y0, i & 4 ? B.z1 : B.z0]);
    var R = Math.sqrt(P.reduce(function (m, p) { var v = [p[0] - T[0], p[1] - T[1], p[2] - T[2]]; return Math.max(m, dot(v, v)); }, 1)), mx = 1 - 28 / w, my = 1 - 36 / h; d = R * 6;
    for (i = 0; i < 10; i++) {
      var X = [Infinity, -Infinity], Y = [Infinity, -Infinity]; P.forEach(function (p) { var v = [p[0] - T[0], p[1] - T[1], p[2] - T[2]], z = d - dot(c, v), a = dot(r, v) * FO * h / w / z, b = dot(u, v) * FO / z; X = [Math.min(X[0], a), Math.max(X[1], a)]; Y = [Math.min(Y[0], b), Math.max(Y[1], b)]; });
      var sx = (X[0] + X[1]) / 2 * d * w / h / FO, sv = (Y[0] + Y[1]) / 2 * d / FO; T = [0, 1, 2].map(function (k) { return T[k] + r[k] * sx + u[k] * sv; }); // a kép közepére
      d = Math.max(R * 1.2, d * Math.max((X[1] - X[0]) / 2 / mx, (Y[1] - Y[0]) / 2 / my));
    }
    var dist = d / view.zoom; T[0] += view.pan[0]; T[1] += view.pan[1];
    return { r: r, u: u, c: c, T: T, d: dist, near: Math.max(150, dist - R * 2.6), fo: FO, w: w, h: h, mm: 2 * dist / FO / h, sp: sp, dir: { x: -sy, y: -cy }, flat: cp, L: [-.8 * cy + .45 * sy, .8 * sy + .45 * cy, 0] };
  };
  ET.home3dSpot = function (v, p) { var q = [p[0] - v.T[0], p[1] - v.T[1], p[2] - v.T[2]], z = v.d - dot(v.c, q); return z < v.near ? null : [v.w / 2 + dot(v.r, q) * v.fo * v.h / z / 2, v.h / 2 - dot(v.u, q) * v.fo * v.h / z / 2]; };
  ET.home3dRay = function (v, sx, sy) {
    var k = 2 / (v.fo * v.h), a = (sx - v.w / 2) * k, b = (v.h / 2 - sy) * k, l = Math.sqrt(1 + a * a + b * b);
    return { o: [0, 1, 2].map(function (i) { return v.T[i] + v.c[i] * v.d; }), d: [0, 1, 2].map(function (i) { return (v.r[i] * a + v.u[i] * b - v.c[i]) / l; }), near: v.near * l, far: (2 * v.d - v.near) * l };
  };

  // ---------- Találat ----------
  function along(ray, t) { return [0, 1, 2].map(function (i) { return ray.o[i] + ray.d[i] * t; }); }
  function sideIn(m, room, wall) { var r = m.shapes.filter(function (x) { return x.room.id === room; })[0]; return r && r.sides.filter(function (s) { return s.id === wall; })[0] || null; }
  function atSide(s, p) { return (p[s.axis === 'x' ? 0 : 1] - s.start) * s.step; } // a fal bal sarkától

  ET.home3dOn = function (m, ray, where) {
    var s = null, r = null, ax = 2, level = where.z;
    if (where.wall) { s = sideIn(m, where.room, where.wall); if (!s) return null; ax = s.axis === 'x' ? 1 : 0; level = s.at; }
    else if (where.room) { r = m.shapes.filter(function (x) { return x.room.id === where.room; })[0]; if (!r) return null; level = where.on === 'mennyezet' ? r.height : 0; }
    var t = (level - ray.o[ax]) / ray.d[ax]; if (!(t > 0 && t < Infinity)) return null;
    var p = along(ray, t), out = { x: p[0], y: p[1], z: p[2] }; out['xyz'.charAt(ax)] = level;
    if (s) { out.room = where.room; out.wall = s.id; out.at = atSide(s, p); out.height = p[2]; out.inside = out.at >= 0 && out.at <= s.hi - s.lo && p[2] >= 0 && p[2] <= s.item.height; }
    if (r) { out.room = where.room; out.inside = ET.insideRoom(r.shape, p[0] - r.x, p[1] - r.y); }
    return out;
  };

  // Hol lép be a sugár egy téglatestbe vagy a parts egy hengeres, kúpos testébe; null: nem találja el
  function enter(ray, b) {
    var lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1], from = -Infinity, to = Infinity;
    for (var i = 0; i < 3; i++) {
      if (Math.abs(ray.d[i]) < 1e-12) { if (ray.o[i] < lo[i] || ray.o[i] > hi[i]) return null; continue; }
      var t0 = (lo[i] - ray.o[i]) / ray.d[i], t1 = (hi[i] - ray.o[i]) / ray.d[i]; from = Math.max(from, Math.min(t0, t1)); to = Math.min(to, Math.max(t0, t1));
    }
    if (from > to) return null; if (b.round) from = enterRound(ray, b, lo, hi);
    return from >= ray.near && from <= ray.far ? from : null;
  }
  function enterRound(ray, b, lo, hi) {
    var ax = b.round.ax, o = (ax + 1) % 3, e = (ax + 2) % 3, H = hi[ax] - lo[ax], k = (b.round.r1 - b.round.r0) / H, q = [ray.o[o] - (lo[o] + hi[o]) / 2, ray.o[e] - (lo[e] + hi[e]) / 2], R = b.round.r0 + k * (ray.o[ax] - lo[ax]), S = k * ray.d[ax], best = Infinity;
    var A = ray.d[o] * ray.d[o] + ray.d[e] * ray.d[e] - S * S, B = q[0] * ray.d[o] + q[1] * ray.d[e] - R * S, C = q[0] * q[0] + q[1] * q[1] - R * R, D = B * B - A * C;
    if (D >= 0) (Math.abs(A) < 1e-12 ? [-C / 2 / B] : [(-B - Math.sqrt(D)) / A, (-B + Math.sqrt(D)) / A]).forEach(function (t) { var z = ray.o[ax] + ray.d[ax] * t; if (z >= lo[ax] && z <= hi[ax]) best = Math.min(best, t); });
    [[lo[ax], b.round.r0], [hi[ax], b.round.r1]].forEach(function (c) { var t = (c[0] - ray.o[ax]) / ray.d[ax]; if (Math.hypot(q[0] + ray.d[o] * t, q[1] + ray.d[e] * t) <= c[1]) best = Math.min(best, t); });
    return best;
  }

  /* Végig a sugáron a falak és az aljzat rácsában. → { hit: az első tömör felület vagy null, clear: az előtte lévő áttetsző falak }, egy felület: { t, ax: erre a tengelyre merőleges, v, cell } */
  function march(m, ray, alpha) {
    var g = m.grid, S = [g.xs, g.ys, g.zs], out = { hit: null, clear: [] }, marks = [[ray.near, -1], [ray.far, -1]], was = 0;
    S.forEach(function (list, ax) { if (Math.abs(ray.d[ax]) > 1e-12) list.forEach(function (at) { var t = (at - ray.o[ax]) / ray.d[ax]; if (t > ray.near && t < ray.far) marks.push([t, ax]); }); });
    marks.sort(function (a, b) { return a[0] - b[0]; });
    function index(list, v) { if (!list.length || v < list[0] || v >= list[list.length - 1]) return -1; var i = 0; while (list[i + 1] <= v) i++; return i; }
    for (var k = 1; k < marks.length; k++) {
      if (marks[k][0] - marks[k - 1][0] < 1e-7) { if (marks[k - 1][1] >= 0) marks[k][1] = marks[k - 1][1]; continue; }
      var p = along(ray, (marks[k][0] + marks[k - 1][0]) / 2), a = index(S[0], p[0]), b = index(S[1], p[1]), c = a < 0 || b < 0 || index(S[2], p[2]) < 0 ? null : g.cells[b * g.nx + a], v = g.cellAt(c, p[2]);
      if (v && v !== was && k > 1) { var f = { t: marks[k - 1][0], ax: marks[k - 1][1], v: v, cell: c }; if (v < 3 || solid(alpha(g.keys[v - 3]))) { out.hit = f; return out; } out.clear.push(f); }
      was = v;
    }
    return out;
  }
  // Melyik szoba melyik fala ez a felület: a szoba felőli lap a szobáé, máshol (a fal tetején, külső oldalán) a legközelebbi fal
  function sideAt(m, ray, f) {
    var p = along(ray, f.t), best = null, least = Infinity, near = DRAW.thin / 2 + 1;
    m.shapes.forEach(function (r) { r.sides.forEach(function (s) {
      var x = s.axis === 'x', u = p[x ? 0 : 1], v = (p[x ? 1 : 0] - s.at) * s.out, faces = f.ax === (x ? 1 : 0) && ray.d[f.ax] * s.out > 0 && Math.abs(v) <= near;
      var k = Math.abs(v) + Math.max(s.lo - u, u - s.hi, 0) + (v < -near ? 1e6 : 0) - (faces ? 1000 : 0); if (k < least) { least = k; best = s; }
    }); });
    return best;
  }

  /* A megérinthető elemek. Új fajta (például a cső) itt adható hozzá:
     { kind, id, item, small: kis elem, amely a mellette lévő nyílással szemben is előnyt kaphat, solids: tömör testek a parts alakjában, soft: átlátszó vagy üres részek,
       blobs: a testek csoportjai, amelyek a képen egy-egy foltnak látszanak } */
  function targets(m) {
    var list = [], byId = {};
    m.fittings.forEach(function (f) { var e = byId['s' + f.id] = { kind: 'szerelveny', id: f.id, item: f, small: true, solids: [], soft: [] }; e.blobs = [e.solids]; list.push(e); });
    m.openings.forEach(function (o) { var hole = Object.assign({ kind: 'nyilas' }, o.box); list.push(byId['n' + o.id] = { kind: 'nyilas', id: o.id, item: o, small: false, solids: [], soft: [hole], blobs: [[hole], []] }); });
    m.parts.forEach(function (p) {
      var e = byId[(p.kind === 'szerelveny' ? 's' : 'n') + p.id]; if (!e) return; (p.kind === 'uveg' ? e.soft : e.solids).push(p);
      if (!e.small) e.blobs[p.kind === 'lap' || p.kind === 'kilincs' ? 1 : 0].push(p); // a nyitott ajtólap külön folt
    });
    return list;
  }

  // Egy testcsoport foltja a képen: { hull: domború körvonal, mid: a közepe, r: ekkora kör fér a közepe köré, inner: a testek közepe }
  function blobOf(cam, bodies) {
    var pts = [], inner = [];
    bodies.forEach(function (b) {
      var lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1], mid = [0, 1, 2].map(function (i) { return (lo[i] + hi[i]) / 2; }), i, p = ET.home3dSpot(cam, mid); if (p) inner.push(p);
      if (!b.round) for (i = 0; i < 8; i++) pts.push([i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]);
      else for (i = 0; i < 24; i++) { var end = i % 2, a = (i - end) * Math.PI / 12, q = [], o = (b.round.ax + 1) % 3, e = (o + 1) % 3, R = end ? b.round.r1 : b.round.r0; q[b.round.ax] = (end ? hi : lo)[b.round.ax]; q[o] = mid[o] + Math.cos(a) * R; q[e] = mid[e] + Math.sin(a) * R; pts.push(q); }
    });
    pts = pts.map(function (p) { return ET.home3dSpot(cam, p); }).filter(Boolean).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }); if (!pts.length) return null;
    function half(list) { var h = []; list.forEach(function (p) { while (h.length > 1) { var a = h[h.length - 2], b = h[h.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; h.pop(); } h.push(p); }); return h.slice(0, -1); }
    var hull = pts.length > 1 ? half(pts).concat(half(pts.slice().reverse())) : pts, X = hull.map(function (p) { return p[0]; }), Y = hull.map(function (p) { return p[1]; });
    var out = { hull: hull, inner: inner, mid: [(Math.min.apply(null, X) + Math.max.apply(null, X)) / 2, (Math.min.apply(null, Y) + Math.max.apply(null, Y)) / 2] }; out.r = rim(hull, out.mid).d; return out;
  }
  // A körvonal ponthoz legközelebbi pontja: { d: távolság, p, inside: a pont a folton belül van }
  function rim(hull, q) {
    var best = { d: Infinity, p: null, inside: hull.length > 2 };
    hull.forEach(function (a, i) {
      var b = hull[(i + 1) % hull.length], u = b[0] - a[0], v = b[1] - a[1], k = Math.max(0, Math.min(1, ((q[0] - a[0]) * u + (q[1] - a[1]) * v) / (u * u + v * v || 1))), p = [a[0] + u * k, a[1] + v * k], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < best.d) { best.d = d; best.p = p; } if (u * (q[1] - a[1]) - v * (q[0] - a[0]) < 0) best.inside = false;
    });
    return best;
  }

  ET.home3dPick = function (m, cam, sx, sy, o) {
    var radius = o && o.radius !== undefined ? o.radius : 22, list = targets(m), memo = {};
    function alpha(key) { return memo[key] === undefined ? memo[key] = ET.home3dAlpha(key, cam.dir, cam.flat) : memo[key]; }
    function gap(p) { return Math.hypot(p[0] - sx, p[1] - sy); }
    // Ami egy képpontban látszik: az első tömör elem, az előtte lévő átlátszó részek és a felületek
    function cast(x, y) {
      var ray = ET.home3dRay(cam, x, y), out = march(m, ray, alpha), end = out.hit ? out.hit.t : Infinity; out.ray = ray; out.first = null; out.soft = [];
      list.forEach(function (e) { e.solids.forEach(function (b) { var t = enter(ray, b); if (t !== null && t < end) { end = t; out.first = { e: e, t: t, part: b.kind }; } }); });
      list.forEach(function (e) { e.soft.forEach(function (b) { var t = enter(ray, b); if (t !== null && t < end) out.soft.push({ e: e, t: t, part: b.kind }); }); });
      out.soft.sort(function (a, b) { return a.t - b.t; }); out.end = end; return out;
    }
    function result(kind, id, room, side, ray, t, more) {
      var p = along(ray, t), res = { kind: kind, id: id, room: room, wall: side ? side.id : null, x: p[0], y: p[1], z: p[2], at: side ? atSide(side, p) : null, height: side ? p[2] : null, part: null, off: 0, clear: false, item: null }; for (var k in more) res[k] = more[k]; return res;
    }
    function surface(c, f, clear) {
      if (f.v === 1) { var r = f.cell.room; return result('padlo', r && r.room.id, r && r.room.id, null, c.ray, f.t, { item: r && m.rooms.filter(function (x) { return x.id === r.room.id; })[0] }); }
      var s = sideAt(m, c.ray, f), res = result('fal', s.id, s.item.room.id, s, c.ray, f.t, { clear: clear }); res.at = Math.max(0, Math.min(s.hi - s.lo, res.at)); return res;
    }
    function element(c, h, off) { var i = h.e.item; return result(h.e.kind, h.e.id, i.room, i.wall ? sideIn(m, i.room, i.wall) : null, c.ray, h.t, { part: h.part === 'szerelveny' ? null : h.part, off: off, item: i }); }

    // üvegnél az üveg, nem a körülötte lévő üres nyílás
    var here = cast(sx, sy), direct = here.first || here.soft.filter(function (x) { return x.e === here.soft[0].e; }).pop() || null, c = here, res = null, best = null;
    if (radius > 0 && !(direct && direct.e.small)) list.forEach(function (e) {
      if (direct && direct.e === e) return;
      // a kis elem érintési köre legalább radius sugarú a közepe körül; a nagyé a saját körvonala
      e.blobs.forEach(function (bodies) {
        var b = blobOf(cam, bodies), near = b && rim(b.hull, [sx, sy]), own = e.small && ET.home3dSpot(cam, [e.item.x, e.item.y, e.item.z]); if (!b) return;
        if (!near.inside && near.d > radius - b.r && !(own && gap(own) <= radius)) return;
        if (direct && !(e.small && gap(b.mid) < middle(direct.e))) return; // nyíláson áll az ujj: a kis elem csak akkor nyer, ha a közepe közelebb van
        var back = Math.min(1, .75 / Math.max(1e-9, Math.hypot(b.mid[0] - near.p[0], b.mid[1] - near.p[1]))), look = [[near.p[0] + (b.mid[0] - near.p[0]) * back, near.p[1] + (b.mid[1] - near.p[1]) * back]].concat(own ? [own] : [], b.inner, b.hull.map(function (p) { return [(p[0] + b.mid[0]) / 2, (p[1] + b.mid[1]) / 2]; }));
        // csak az számít, ami látszik is belőle
        look.map(function (p) { return { p: p, d: gap(p) }; }).filter(function (x) { return x.d <= radius + 1e-6; }).sort(function (x, y) { return x.d - y.d; }).some(function (x) {
          if (best && x.d >= best.d) return true; var k = cast(x.p[0], x.p[1]), h = k.first && k.first.e === e ? k.first : k.soft.filter(function (q) { return q.e === e; })[0]; if (!h) return false;
          best = { d: x.d, c: k, h: h }; return true;
        });
      });
    });
    function middle(e) { return Math.min.apply(null, e.blobs.map(function (l) { var b = blobOf(cam, l); return b ? gap(b.mid) : Infinity; })); }

    var clear = here.clear.map(function (f) { return surface(here, f, true); });
    if (best) { c = best.c; res = element(c, best.h, best.d); } else if (direct) res = element(here, direct, 0); else if (here.hit) res = surface(here, here.hit, false); else res = clear.shift() || null;
    if (res) res.through = c === here ? clear.filter(function (f, i) { return !direct || here.clear[i].t < direct.t; }) : c.clear.filter(function (f) { return f.t < best.h.t; }).map(function (f) { return surface(c, f, true); });
    return res;
  };

  // ---------- Megjelenítő ----------
  if (typeof document === 'undefined') return;

  function rgb(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16) / 255; }); }
  function palette(o) { var c = {}; Object.keys(o).forEach(function (k) { c[k] = typeof o[k] === 'string' ? rgb(o[k]) : o[k]; }); return c; }
  var LIGHT = palette({ wall: '#F6F3EE', cap: '#4B586A', floor: '#DCC9AE', slab: '#B9BDC2', temp: '#F2B04A', frame: '#FFFFFF', leaf: '#B98A5B', metal: '#7C8694', glass: '#8EC5E8', board: '#C9D3DF', dark: '#39465A', lamp: '#FFD27A', line: '#28323F', lineA: .6, shade: 1 });
  var DARK = palette({ wall: '#B4BDCB', cap: '#EEF2F8', floor: '#857663', slab: '#3A4559', temp: '#F0A93A', frame: '#DCE3EC', leaf: '#A87A4C', metal: '#9AA7B8', glass: '#6FB4E0', board: '#8FA0B6', dark: '#26324A', lamp: '#FFD27A', line: '#0A101C', lineA: .75, shade: 1.7 });

  var CAM = 'uniform vec3 r,u,c,T;uniform vec4 V;vec4 cam(vec3 p){vec3 q=p-T;float w=V.x-dot(c,q);return vec4(dot(r,q)*V.y,dot(u,q)*V.z,(w*(V.x*2.)-V.w*(V.x*2.-V.w)*2.)/(V.x*2.-V.w*2.),w);}'; // V: távolság, x és y nagyítás, közeli sík; a távoli sík 2 * V.x - V.w
  var VS = 'attribute vec3 p,n,a;attribute vec4 m;' + CAM + 'varying vec3 N,A,P;varying vec4 M;void main(){N=n;A=a;P=p;M=m;gl_Position=cam(p);}';
  var FS = 'precision highp float;varying vec3 N,A,P;varying vec4 M;uniform float O,W;uniform vec3 L,E;void main(){vec3 k=A;' +
    'if(M.x>1.5){float s=fract((P.x+P.y+P.z)/260.);float w=clamp(W/130.,.02,.5);k=mix(k,E,.38+.62*smoothstep(.5-w,.5+w,abs(s-.5)*2.));}' + // csík: hiányzó belmagasság
    'else if(M.x>.5){vec2 g=abs(fract(M.yz/1000.+.5)-.5)*1000.;float w=max(7.,W*.6);k*=1.-.1*(1.-smoothstep(w*.5,w*1.5,min(g.x,g.y)));}' + // a padló rácsa 1 m
    'float d=N.z>.5?1.:(.83+.15*dot(N,L))*mix(.9,1.,smoothstep(-150.,900.,P.z));float o=O*M.w;gl_FragColor=vec4(k*d*o,o);}';
  var LVS = 'attribute vec3 p,q;attribute float s;uniform vec4 S;' + CAM + 'void main(){vec4 a=cam(p),b=cam(q);if(a.w<V.w)a=mix(a,b,(V.w-a.w)/(b.w-a.w));else if(b.w<V.w)b=mix(b,a,(V.w-b.w)/(a.w-b.w));' +
    'vec2 d=(b.xy/b.w-a.xy/a.w)*S.xy;d=length(d)<.0001?vec2(1.,0.):normalize(d);a.xy+=vec2(-d.y,d.x)/S.xy*s*S.z*a.w;a.z-=S.w*a.w;gl_Position=a;}';
  var LFS = 'precision mediump float;uniform vec4 K;void main(){gl_FragColor=vec4(K.rgb*K.a,K.a);}';
  var stat = { contexts: 0, live: 0, draws: 0 }; // méréshez és teszthez

  // Egy WebGL-környezet a megadott vásznon; null, ha a böngésző nem ad. Bezáráskor elengedjük, mert telefonon egyszerre kevés lehet
  function engine(cv) {
    var gl = null, face, line, fb, lb, parts, C;
    try { gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true }); } catch (e) { gl = null; }
    if (!gl) return null; stat.contexts++; stat.live++;
    function program(vs, fs, names, unis) {
      var pr = gl.createProgram(), o = { pr: pr, a: {}, u: {} };
      [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (q) { var s = gl.createShader(q[0]); gl.shaderSource(s, q[1]); gl.compileShader(s); gl.attachShader(pr, s); });
      gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
      names.forEach(function (n) { o.a[n] = gl.getAttribLocation(pr, n); }); unis.forEach(function (n) { o.u[n] = gl.getUniformLocation(pr, n); }); return o;
    }
    function setup() {
      face = program(VS, FS, ['p', 'n', 'a', 'm'], ['r', 'u', 'c', 'T', 'V', 'O', 'W', 'L', 'E']); line = program(LVS, LFS, ['p', 'q', 's'], ['r', 'u', 'c', 'T', 'V', 'S', 'K']); if (!face || !line) return false;
      fb = gl.createBuffer(); lb = gl.createBuffer(); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.frontFace(gl.CW); gl.cullFace(gl.BACK); // a rajz y tengelye lefelé nő, ezért fordított a körbejárás
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0); return true;
    }
    function load(model, colors) {
      var M = ET.home3dMesh(model, C = colors), F = [], L = []; parts = { faces: [], lines: [] };
      function add(k, list) { var from = F.length / STRIDE; for (var i = 0; i < list.length; i++) F.push(list[i]); return { k: k.split('|'), from: from, n: list.length / STRIDE }; }
      Object.keys(M.faces).forEach(function (k) { parts.faces.push(add(k, M.faces[k])); }); parts.shade = add('', M.shade); parts.glass = add('', M.glass);
      Object.keys(M.lines).forEach(function (k) {
        var from = L.length / 7, l = M.lines[k];
        for (var i = 0; i < l.length; i += 6) { var p = l.slice(i, i + 3), q = l.slice(i + 3, i + 6), a = p.concat(q, 1), b = p.concat(q, -1), c = q.concat(p, 1), d = q.concat(p, -1); L.push.apply(L, a.concat(b, c, a, c, d)); }
        parts.lines.push({ k: k.split('|'), from: from, n: L.length / 7 - from });
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, fb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(F), gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(L), gl.STATIC_DRAW);
    }
    function use(pr, buf, attrs, stride, v) {
      gl.useProgram(pr.pr); gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (var i = 0; i < 4; i++) gl.disableVertexAttribArray(i);
      attrs.forEach(function (q) { gl.enableVertexAttribArray(pr.a[q[0]]); gl.vertexAttribPointer(pr.a[q[0]], q[1], gl.FLOAT, false, stride * 4, q[2] * 4); });
      gl.uniform3fv(pr.u.r, v.r); gl.uniform3fv(pr.u.u, v.u); gl.uniform3fv(pr.u.c, v.c); gl.uniform3fv(pr.u.T, v.T); gl.uniform4f(pr.u.V, v.d, v.fo * v.h / v.w, v.fo, v.near);
    }
    // v: az ET.home3dCamera kamerája, de w, h a vászon képpontban; px: egy CSS képpont
    function draw(v) {
      var alpha = {};
      function al(k) { return k === 'tomor' ? 1 : alpha[k] === undefined ? alpha[k] = ET.home3dAlpha(k, v.dir, v.flat) : alpha[k]; }
      if (cv.width !== v.w || cv.height !== v.h) { cv.width = v.w; cv.height = v.h; } gl.viewport(0, 0, v.w, v.h);
      gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      function faces() { use(face, fb, [['p', 3, 0], ['n', 3, 3], ['a', 3, 6], ['m', 4, 9]], STRIDE, v); gl.uniform1f(face.u.W, v.mm); gl.uniform3fv(face.u.L, v.L); gl.uniform3fv(face.u.E, C.temp); }
      function lines() { use(line, lb, [['p', 3, 0], ['q', 3, 3], ['s', 1, 6]], 7, v); gl.uniform4f(line.u.S, v.w, v.h, 1.1 * v.px, .00035); }
      function run(b, o) { if (!b.n) return; gl.uniform1f(face.u.O, o); gl.drawArrays(gl.TRIANGLES, b.from, b.n); }
      function rule(b, o) { gl.uniform4f(line.u.K, C.line[0], C.line[1], C.line[2], o); gl.drawArrays(gl.TRIANGLES, b.from, b.n); }
      // két fal közti lap csak akkor kell, ha az egyik áttetsző: a tömörebbé
      var list = parts.faces.map(function (b) { var a = al(b.k[0]), o = b.k[1] ? al(b.k[1]) : 0; return { b: b, a: a, on: !b.k[1] || !solid(o) && a > o + .01 }; }).filter(function (x) { return x.on; });
      gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); faces(); list.forEach(function (x) { if (solid(x.a)) run(x.b, 1); });
      gl.enable(gl.BLEND); gl.depthMask(false); gl.disable(gl.CULL_FACE); run(parts.shade, C.shade); run(parts.glass, .42);
      lines(); var edges = parts.lines.map(function (b) { return { b: b, a: Math.max.apply(null, b.k.map(al)) }; }); edges.forEach(function (x) { if (solid(x.a)) rule(x.b, C.lineA); });
      // áttetsző falak: előbb a mélységük, így egymáson át nem halmozódnak, és a forgatáskor nem villognak
      var ghosts = list.filter(function (x) { return !solid(x.a); });
      if (ghosts.length) {
        faces(); gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.colorMask(false, false, false, false); ghosts.forEach(function (x) { run(x.b, 1); });
        gl.depthMask(false); gl.colorMask(true, true, true, true); ghosts.forEach(function (x) { run(x.b, x.a); });
        gl.disable(gl.CULL_FACE); lines(); edges.forEach(function (x) { if (!solid(x.a)) rule(x.b, C.lineA * (.35 + .65 * x.a)); });
      }
      gl.depthMask(true); stat.draws++;
    }
    var freed = false;
    return { setup: setup, load: load, draw: draw, lost: function () { return gl.isContextLost(); }, free: function () { if (freed) return; freed = true; stat.live--; var x = gl.getExtension('WEBGL_lose_context'); if (x && !gl.isContextLost()) x.loseContext(); cv.width = cv.height = 1; } };
  }

  // ---------- Az ablak ----------
  var shut = null, now = null, now3 = null; // now3: a nyitott kép frissítése
  function close() { if (shut) shut(); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  /* A kép a host elem fölött áll, a program többi része közben is használható.
     home: { rooms, links }; o: { host, fix(jelzés): a felhasználó egy hiányzó adatra koppintott, leave(): vissza az alaprajzra } */
  function show(home, o) { if (now3 && shut) now3(home, o); else open(home, o); }
  function open(home, o) {
    close(); o = o || {};
    var box = document.createElement('div'), only = null, was = JSON.stringify(home), model, eng = null, raf = 0, ps = {}, B = null, PIT = [.16, Math.PI / 2], yaw, pit, zm, pan, two = null, dark = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : { matches: false };
    box.className = 'v3-dlg h3-dlg'; box.setAttribute('aria-label', 'A lakás 3D-ben');
    box.setAttribute('role', 'region');
    box.innerHTML = '<div class="h3-rooms" role="group" aria-label="Mi látszik"></div>' +
      '<div class="h3-view"><canvas tabindex="0" role="img"></canvas><div class="h3-names" aria-hidden="true"></div><div class="h3-off" role="alert" hidden></div></div><details class="h3-miss"><summary></summary><div></div></details>' +
      '<div class="v3-foot"><button type="button" class="btn" data-h3="out" aria-label="Kicsinyítés">−</button><button type="button" class="btn" data-h3="in" aria-label="Nagyítás">+</button><button type="button" class="btn" data-h3="top">Felülről</button><button type="button" class="btn" data-h3="home">Alapnézet</button></div>';
    function q(s) { return box.querySelector(s); }
    var cv = q('canvas'), names = q('.h3-names'), off = q('.h3-off'), miss = q('.h3-miss');
    q('.h3-view').addEventListener('gesturestart', function (e) { e.preventDefault(); }); // iPhone: az oldal nagyítása

    function fit() { var b = o.host.getBoundingClientRect(); ['left', 'top', 'width', 'height'].forEach(function (k) { box.style[k] = b[k] + 'px'; }); }
    // Kirajzolás után: a hely és a lakás is változhatott
    function update(h, next) {
      var text = JSON.stringify(h); o = next; fit(); if (text === was) { ask(); return; } was = text; home = h;
      if (only && !home.rooms.some(function (r) { return r.id === only; })) only = null; list(); if (eng && !eng.lost()) { build(); ask(); }
    }
    function reset() { yaw = -.45; pit = .95; zm = 1; pan = [0, 0]; }
    function ask() { if (!raf && shut === end) raf = requestAnimationFrame(frame); }
    function list() {
      var L = ET.homeLayout(home.rooms, home.links).rooms;
      q('.h3-rooms').innerHTML = [[null, 'Egész lakás']].concat(L.map(function (r) { return [r.room.id, ET.roomLabel(home.rooms, r.room)]; })).map(function (x) {
        return '<button type="button" class="chip" data-room="' + esc(x[0] || '') + '" aria-pressed="' + (x[0] === only) + '">' + esc(x[1]) + '</button>';
      }).join('');
    }
    function build() {
      model = ET.home3d(home.rooms, home.links, only, home.fittings); B = model.box; if (eng) eng.load(model, dark.matches ? DARK : LIGHT);
      var n = model.issues.length, opened = miss.open; miss.hidden = !n; miss.open = opened && !!n; miss.className = 'h3-miss' + (model.issues.some(function (e) { return e.level === 'error'; }) ? ' error' : '');
      miss.firstChild.textContent = n + ' hiányzó vagy hibás adat';
      miss.lastChild.innerHTML = model.issues.map(function (e, i) { return '<button type="button" class="op-row short ' + e.level + '" data-issue="' + i + '"><span class="tx"><b>' + esc(e.title) + '</b><span class="why">' + esc(e.text.charAt(0).toUpperCase() + e.text.slice(1)) + '</span></span></button>'; }).join('');
      names.innerHTML = model.rooms.map(function (r) { return '<span class="nm" data-id="' + esc(r.id) + '"><b>' + esc(r.name || 'Névtelen szoba') + '</b>' + (r.temp ? '<i>belmagasság ?</i>' : '') + '</span>'; }).join('') + model.openings.map(function (x) { return x.temp ? '<span class="q">?</span>' : ''; }).join('');
      Array.prototype.forEach.call(names.querySelectorAll('.nm'), function (e, i) { var r = model.rooms[i]; e.at = [r.x, r.y, 0]; });
      var k = 0; Array.prototype.forEach.call(names.querySelectorAll('.q'), function (e) { while (!model.openings[k].temp) k++; var b = model.openings[k++].box; e.at = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2]; });
      cv.setAttribute('aria-label', '3D rajz: ' + (only ? model.rooms.map(function (r) { return r.name || 'Névtelen szoba'; }).join('') : model.rooms.length + ' szoba') + ', ' + model.openings.length + ' nyílás' + (model.fittings.length ? ', ' + model.fittings.length + ' szerelvény' : ''));
    }
    function fail(text, again) {
      names.hidden = true; off.hidden = false; off.innerHTML = '<b>' + esc(text) + '</b><span>Az alaprajz ettől ugyanúgy használható.</span>' + (again ? '<button type="button" class="btn primary" data-h3="again">Újraindítás</button>' : '<button type="button" class="btn primary" data-h3="close">Vissza az alaprajzra</button>');
      q('.v3-foot').hidden = true;
    }
    function begin() {
      eng = engine(cv); if (eng && !eng.setup()) { eng.free(); eng = null; }
      if (!eng) { fail('Ez a készülék vagy böngésző most nem tud 3D-ben rajzolni.', false); return; }
      cv.addEventListener('webglcontextlost', lost); cv.addEventListener('webglcontextrestored', back); off.hidden = true; names.hidden = false; q('.v3-foot').hidden = false; build(); ask();
    }
    // A telefon elveheti a rajzfelületet, például másik programra váltáskor
    function lost(e) { e.preventDefault(); if (shut !== end || e.target !== cv) return; fail('A telefon leállította a 3D rajzot.', true); }
    function back(e) { if (shut !== end || e.target !== cv || !eng) return; if (!eng.setup()) return; off.hidden = true; names.hidden = false; q('.v3-foot').hidden = false; build(); ask(); }
    function again() { var c = cv.cloneNode(false); if (eng) eng.free(); cv.replaceWith(c); cv = c; bind(); begin(); }

    function camera(w, h) { return ET.home3dCamera(B, { yaw: yaw, pit: pit, zoom: zm, pan: pan }, w, h); }
    // A nevek a szobájuk közepén; ha kettő egymásra kerülne, a kisebb szobáé feljebb vagy lejjebb csúszik
    function place(v, w, h) {
      var taken = [], els = Array.prototype.slice.call(names.children); els.forEach(function (e, i) { if (!e.size) e.size = [e.offsetWidth, e.offsetHeight]; e.big = e.className === 'q' ? 0 : model.rooms[i].w * model.rooms[i].h; });
      els.sort(function (a, b) { return b.big - a.big; }).forEach(function (e) {
        var p = ET.home3dSpot(v, e.at), s = e.size, on = false; if (p) [0, -1, 1, -2, 2].some(function (k) {
          var x = Math.max(s[0] / 2 + 4, Math.min(w - s[0] / 2 - 4, p[0])), y = p[1] + k * (s[1] * .75), b = [x - s[0] / 2, y - s[1] / 2, x + s[0] / 2, y + s[1] / 2];
          if (p[0] < 0 || p[0] > w || b[1] < 2 || b[3] > h - 2 || k && !e.big || taken.some(function (t) { return b[0] < t[2] + 2 && t[0] < b[2] + 2 && b[1] < t[3] + 1 && t[1] < b[3] + 1; })) return false;
          taken.push(b); e.style.transform = 'translate(' + Math.round(b[0]) + 'px,' + Math.round(b[1]) + 'px)'; return on = true;
        });
        e.style.visibility = on ? '' : 'hidden';
      });
    }
    function frame() {
      raf = 0; if (!eng || eng.lost()) return; var w = cv.clientWidth, h = cv.clientHeight, k = Math.min(2, window.devicePixelRatio || 1); if (!w || !h) return;
      var v = camera(w, h); now = { yaw: yaw, pit: pit, zoom: zm, pan: pan.slice(), only: only, model: model, camera: v, spot: function (x, y, z) { return ET.home3dSpot(v, [x, y, z]); } };
      eng.draw(Object.assign({}, v, { w: Math.round(w * k), h: Math.round(h * k), px: k })); place(v, w, h);
    }
    function clampPan() { var X = (B.x1 - B.x0) / 2, Y = (B.y1 - B.y0) / 2; pan = [Math.max(-X, Math.min(X, pan[0])), Math.max(-Y, Math.min(Y, pan[1]))]; }
    // Eltolás a padló síkjában, dx, dy képernyőpont
    function move(dx, dy) { var v = camera(cv.clientWidth, cv.clientHeight), a = -dx * v.mm, b = -dy * v.mm / Math.max(.4, v.sp), s = Math.sin(yaw), c = Math.cos(yaw); pan[0] += c * a + s * b; pan[1] += -s * a + c * b; clampPan(); }
    // Nagyítás úgy, hogy az (x, y) képernyőpont a helyén maradjon
    function zoom(f, x, y) { var b = cv.getBoundingClientRect(), was = zm, z = Math.max(1, Math.min(8, zm * f)), dx = x === undefined ? 0 : x - b.left - b.width / 2, dy = x === undefined ? 0 : y - b.top - b.height / 2; zm = z; move(dx * (1 - z / was), dy * (1 - z / was)); if (z === 1) pan = [0, 0]; ask(); }
    function turn(dx, dy) { yaw -= dx * .009; pit = Math.max(PIT[0], Math.min(PIT[1], pit + dy * .007)); ask(); }
    function pair() { var k = Object.keys(ps); if (k.length < 2) return null; var a = ps[k[0]], b = ps[k[1]]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }; }
    function bind() {
      cv.addEventListener('pointerdown', function (e) { ps[e.pointerId] = { x: e.clientX, y: e.clientY, pan: e.pointerType === 'mouse' && (e.button > 0 || e.shiftKey) }; two = pair(); try { cv.setPointerCapture(e.pointerId); } catch (x) { /* nem kritikus */ } });
      cv.addEventListener('pointermove', function (e) {
        var p = ps[e.pointerId]; if (!p) return; var dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (!eng) return;
        if (two) { var t = pair(); if (!t) return; move(t.x - two.x, t.y - two.y); zoom(t.d / two.d, t.x, t.y); two = t; } else if (p.pan) { move(dx, dy); ask(); } else turn(dx, dy);
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { cv.addEventListener(n, function (e) { delete ps[e.pointerId]; two = pair(); }); });
      cv.addEventListener('wheel', function (e) { e.preventDefault(); if (eng) zoom(Math.exp(-Math.max(-300, Math.min(300, e.deltaY * (e.deltaMode === 1 ? 30 : 1) * (e.ctrlKey ? 5 : 1))) / 500), e.clientX, e.clientY); }, { passive: false });
      cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); o.leave(); return; } if (e.target !== cv || !eng) return; // a terv gyorsbillentyűi közben ne működjenek
      var k = { ArrowLeft: [14, 0], ArrowRight: [-14, 0], ArrowUp: [0, 14], ArrowDown: [0, -14] }[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); turn(k[0], k[1]); } else if (e.key === '+') zoom(1.3); else if (e.key === '-') zoom(1 / 1.3);
    });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button'), a = b && b.getAttribute('data-h3'); if (!b) return;
      if (b.hasAttribute('data-room')) { only = b.getAttribute('data-room') || null; zm = 1; pan = [0, 0]; Array.prototype.forEach.call(b.parentNode.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); }); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (eng) { build(); ask(); } return; }
      if (b.hasAttribute('data-issue')) { o.fix(model.issues[Number(b.getAttribute('data-issue'))]); return; }
      if (a === 'close') { o.leave(); return; } if (a === 'again') { again(); return; } if (!eng) return;
      if (a === 'in') zoom(1.4); if (a === 'out') zoom(1 / 1.4); if (a === 'home') reset(); if (a === 'top') { yaw = 0; pit = PIT[1]; zm = 1; pan = [0, 0]; } ask();
    });
    miss.addEventListener('toggle', ask);
    function theme() { if (eng && !eng.lost()) { build(); ask(); } }
    function wake() { if (!document.hidden) ask(); }
    function end() {
      if (shut !== end) return; shut = null; now = now3 = null; window.removeEventListener('resize', move2); document.removeEventListener('visibilitychange', wake); if (dark.removeEventListener) dark.removeEventListener('change', theme);
      cancelAnimationFrame(raf); if (eng) eng.free(); eng = null; box.remove();
    }
    function move2() { if (o.host.isConnected) fit(); ask(); }
    document.body.appendChild(box); shut = end; now3 = update; fit();
    window.addEventListener('resize', move2); document.addEventListener('visibilitychange', wake); if (dark.addEventListener) dark.addEventListener('change', theme);
    reset(); list(); bind(); begin(); cv.focus({ preventScroll: true });
  }

  root.Home3D = { show: show, close: close, stat: stat, view: function () { return now; } }; // view: a most látható kép adatai, teszthez
})(typeof globalThis !== 'undefined' ? globalThis : this);
