/* Lakástervező – szerkesztés a 3D képen: kijelölés; szerelvény húzása falon, mennyezeten, egyik felületről a másikra; ajtó, ablak, átjáró húzása és méretezése.
   A képet, a kamerát és a mutatók nyilvántartását a js/home3d.js adja, a kijelölést, az adatlapot, a kis menüt és a mentést a js/home-ui.js (init3d); a tollat és a tenyeret a js/pen.js választja szét.

   Számítás, képernyő nélkül (tests/home.test.js):
   ET.home3dGrab(modell, home, kamera, id) → fogás { m, cam, home, id, kind, from: a mostani helye, hold: [sx, sy] a közepe a képen, cur, lock, free }, vagy null. Az ujj és a hold különbsége végig megmarad, így a megfogott pont az ujj alatt marad.
   ET.home3dAim(fogás, sx, sy, igazodás) → hová kerül az elem, ha a közepe a képernyő (sx, sy) pontjára kerülne: { to: az ET.moveFitting helye, how, snap: [a szerelvény, amelyikhez igazodott], x, y, z }; null: marad, ahol van. A cur, lock, free a mozdulat emlékezete.
     Melyik felület: a mostani, amíg az ujj fölötte van; azután a szembe látszó fal, a padlón a szoba legközelebbi fala (mint az alaprajzon), a mennyezetre is tehetőnél a mennyezet. Mennyezetről falra a fal felső élénél lehet átvinni.
     Tengelyzár: amíg az ujj LOCK képponton belül van a kiindulási magasság (vagy a kiindulási függőleges) vonalától, a másik méret pontosan a régi. Az ismeretlen magasság csak magasságban húzva lesz szám.
     A szobák közti áttetsző fal közül a mostani szobáé számít az ujj alatt lévőnek.
     Éléről látszó felületen (FLAT) csak a vonala mentén mozog, a nézésirányba eső vonalon (EDGE) sehogy: így nem ugrik.
   ET.home3dPlace(home, id, to, mates) → a lakás a szerelvénnyel és a csöve végével az új helyen; mates: a vele mozgók azonosítói (ET.matesOf); az eredeti érintetlen.
   Megjelölt hely (kád, zuhany, WC): ugyanez a kettő, a to a doboza; a szabálya az alaprajzé (js/home-zone.js).
   ET.home3dSpans(home, to) → a kiírandó távolságok: [[név, mm]]
   ET.snapCeiling(home, szoba, { x, y }, { grid, tol, except }) → { x, y, to: [szerelvények], mid, narrow }: az alaprajz szabálya is (js/home-draw.js).

   Nyílás (ajtó, ablak, átjáró): ugyanaz a fogás és ugyanaz az ET.home3dAim. A közös ajtó bármelyik oldalának azonosítójával megfogható, a helyek annak a szobának a felől értendők.
   ET.home3dGrab(modell, home, kamera, id, rész): rész: üres (az egész), vagy a húzott éle: 'bal' | 'jobb' (szélesség), 'teteje' (magasság), 'alja' (az ablak parapete).
   ET.home3dAim ekkor: { to: { room, on: 'fal', wall, left, és csak ami a mozdulattól függ: tleft (a közös ajtó túloldali helye), width, height, sill }, why: miért állt meg, vagy '', x, y, z }
     Az egész csak a fal mentén mozog, az alaprajz szabályával (ET.slideOpening), a szélessége az ET.sizeOpeninggel: ahol azok nem engedik (átfedés, lelógás), ott az utolsó jó helyen áll.
     Méretezésnél a szemközti él áll: az ablak alját húzva a magassága is változik, de csak ha mindkettő ismert volt. Ismeretlen adat ismeretlen marad, kivéve, amelyiket húzzák.
   ET.home3dGrips(modell, home, kamera, id) → a fogópontok a képen: [{ part, x, y: a pont, px, py: a nyílás valódi éle, turn: a húzás iránya fokban }]. Egymástól és a nyílás közepétől legalább GRIP képpontra;
     amelyik éppen a nézés irányába mozogna (felülről a teteje), az nincs köztük.
   ET.home3dSet(home, id, to) → a home helyben módosul, úgy, mint az alaprajzon; false: nem változott semmi. A közös ajtó összekötése másik falra vagy másik szobába téve megszűnik, a túloldali nyílás a helyén marad,
     és egyetlen szoba sem mozdul: ha a helyük a kötésből adódott, előbb rögzül (at). Ha így is elmozdulna egy szoba (egy másik kötés miatt), a húzás a saját falán áll meg, és a why megmondja.
   ET.home3dPut(home, id, to) → ugyanez másolaton; húzás közben ennek a képe látszik.

   Cső: a megfogott egyenes része tolódik, merőlegesen; 90 fokos marad, a két vége a helyén (ET.dragPipeWall, ET.dragPipeLine). Az aljzatban átlósan futó csőbe pont kerül, és az húzható.
   ET.home3dGrabPipe(modell, home, kamera, találat: az ET.home3dPick csőtalálata) → { hold, why: miért nem tolható, vagy '' }, vagy null.
     A vízszintes fali cső a padló vonala alá húzva az aljzatba, a mennyezet fölé húzva a födémbe kerül; az aljzatban lévő a falra húzva a falba (ET.pipeOnto). A fogás straight mezője: az aljzatban átlósan is mehet.
   ET.home3dAimPipe(fogás, sx, sy, igazodás) → { home: a lakás másolata az áttett csővel, pipe, len: a hossza, say: [[név, mm]] }, { why }, vagy null: marad, ahol van.
   ET.home3dStep(home, cső: { a, runs }, cél: egy szerelvény vagy egy hely { on, room, wall, at, height | x, y }, o: { below, straight, lay }) → rajzolás: { runs, other, end } vagy { text }

   Új elem: ET.home3dNew(modell, home, kamera, sx, sy, mit: { kind, height } szerelvény vagy { type } nyílás, o: { snap, door }) → hová kerülne az ujj alatt:
     { to: a helye (nyílásnál { room, wall, at }), snap, mid, door, x, y, z } vagy { why }. A magasság onnan jön, ahová a falon mutat; az alapmagasság és a falon lévő többi elem magassága magához húzza.
     Padlóra mutatva a mennyezetre is tehető elem a pont fölé, a mennyezetre kerül, a csak falra való a közeli falra, alapmagasságon. */
(function (root) {
  'use strict';
  var ET = root.ET, GRIP = 46, LOCK = 12, LOCK_MOST = 26, STICK = 32, FLAT = .35, EDGE = .25, RIM = 18;

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function minus(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function gap(cam, p, sx, sy) { var q = ET.home3dSpot(cam, p); return q ? Math.hypot(q[0] - sx, q[1] - sy) : Infinity; }
  // A p + s·v egyenesnek (v egységvektor) az ujjhoz a képen legközelebbi pontja: s; null: az egyenes majdnem a nézés irányába esik
  function onLine(cam, ray, p, v, sx, sy) {
    var s = meet(ray, p, v), a, b, u, w, l, k; if (s === null) return null; a = ET.home3dSpot(cam, add(p, v, s)); b = ET.home3dSpot(cam, add(p, v, s + 100)); if (!a || !b) return s;
    u = b[0] - a[0]; w = b[1] - a[1]; l = u * u + w * w; if (!l) return null; k = ((sx - a[0]) * u + (sy - a[1]) * w) / l; return meet(ET.home3dRay(cam, a[0] + u * k, a[1] + w * k), p, v);
  }
  ET.home3dAlong = onLine; // a fal, szoba húzásához is (js/home3d-room.js)
  function add(p, v, s) { return [p[0] + v[0] * s, p[1] + v[1] * s, p[2] + v[2] * s]; }
  function meet(ray, p, v) { var b = dot(ray.d, v), k = 1 - b * b, w = minus(ray.o, p); return k < EDGE * EDGE ? null : (dot(v, w) - b * dot(ray.d, w)) / k; }
  function shapeOf(m, room) { return m.shapes.filter(function (r) { return r.room.id === room; })[0] || null; }
  function sideOf(m, room, wall) { var r = shapeOf(m, room); return r && r.sides.filter(function (s) { return s.id === wall; })[0] || null; }
  function wallPoint(s, at, z) { var u = s.start + s.step * at; return s.axis === 'x' ? [u, s.at, z] : [s.at, u, z]; }
  function lengthOf(s) { return s.hi - s.lo; }
  function facing(s, ray) { return ray.d[s.axis === 'x' ? 1 : 0] * s.out; } // 1: szemből, a szoba felől; mínusz: hátulról

  // Megjelölt hely (kád, zuhany, WC): a padló síkján csúszik, a szobájában marad, az alaprajz szabályával (ET.zoneSlide)
  function grabZone(m, home, cam, id) {
    var z = ET.zoneById(home, id), row = m.zones.filter(function (q) { return q.id === id; })[0], hold = z && row && ET.home3dSpot(cam, [row.x, row.y, 0]); if (!hold) return null;
    return { m: m, cam: cam, home: home, id: id, kind: 'hely', mates: [], hold: hold, from: row.box, row: row, it: itemIn(m, z.room), last: null };
  }
  function itemIn(m, room) { return m.lay.rooms.filter(function (i) { return i.room.id === room; })[0] || null; }
  function onFloor(m, cam, sx, sy) { return ET.home3dOn(m, ET.home3dRay(cam, sx, sy), { z: 0 }); }
  function zoneRule(cam, p, snap) { var g = grid(snap); return { tol: Math.min(tolerance(cam, [p.x, p.y, 0], [1, 0, 0], snap), tolerance(cam, [p.x, p.y, 0], [0, 1, 0], snap)), round: function (v, base) { return base + Math.round((v - base) / g) * g; } }; }
  // → { to: a doboza, x, y, z, snap, why }; ahol kilógna, ott az utolsó jó helyen áll
  function aimZone(g, sx, sy, snap) {
    var p = onFloor(g.m, g.cam, sx, sy), b, out; if (!p) return g.last; b = ET.zoneSlide(g.home, g.it, g.id, g.from, p.x - g.row.x, p.y - g.row.y, zoneRule(g.cam, p, snap));
    if (!ET.zoneFits(g.it, b)) return Object.assign({ to: g.from, x: g.row.x, y: g.row.y, z: 0, snap: [] }, g.last, { why: 'Ott kilógna a szobából.' });
    out = { to: b, x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: 0, snap: [], why: '' }; g.last = out; return out;
  }
  // A home másolata, benne a hely a b dobozzal; az új helynek add a fajtája
  function withZone(home, it, id, b, add) { var l = ET.zones(home).map(function (z) { return z.id === id ? ET.setZoneBox(it, Object.assign({}, z), b) : z; }); if (add) l.push(ET.setZoneBox(it, { id: id, kind: add, room: it.room.id, name: '' }, b)); return Object.assign({}, home, { zones: l }); }
  ET.home3dGrab = function (m, home, cam, id, part) {
    if (ET.zoneById(home, id)) return grabZone(m, home, cam, id);
    var q = openingOf(m, home, id); if (q) return grabOpening(m, home, cam, q, part || null);
    var row = m.fittings.filter(function (f) { return f.id === id; })[0], f = ET.fittingById(home, id), hold = row && f && ET.home3dSpot(cam, [row.x, row.y, row.z]); if (!hold) return null;
    var from = f.on === 'fal' ? { room: f.room, on: 'fal', wall: f.wall, at: f.at, height: f.height } : { room: f.room, on: 'mennyezet', x: f.x, y: f.y };
    return { mates: [], door: 0, f: f, m: m, cam: cam, home: home, id: id, kind: f.kind, from: from, spot: [row.x, row.y, row.z], hold: hold, cur: { room: f.room, on: from.on, wall: f.wall }, lock: null, free: false, open: {} };
  };

  /* Az A és B vonal (a két tengelyzár) és a felület közül melyik szerint mozog. A, B: { px: az ujj távolsága a vonaltól } vagy null, P: a felület pontja vagy null */
  function choose(g, A, B, P, moved, flat) { // flat: mennyire szemből látszik a felület, 0–1; ferdén kisebb a tűrés, mert egy képpont több mm
    var lim = clamp(moved * .12, LOCK, flat > .6 ? LOCK_MOST : LOCK), a = A ? A.px - (g.lock === 'a' ? 5 : 0) : Infinity, b = B ? B.px - (g.lock === 'b' ? 5 : 0) : Infinity;
    if (!P && moved > 30 && (g.lock === 'a' && A || g.lock === 'b' && B)) return g.lock; // csak vonal mentén mozoghat: az eleje dönti el, melyiken, közben nem vált
    if (Math.min(a, b) <= lim) return a <= b ? 'a' : 'b'; if (P) return 'p'; return A || B ? (a <= b ? 'a' : 'b') : null;
  }

  // Szemből nézve fogja-e a felületet, vagy csak a vonala mentén. Amíg az elem azon a falon van, nem vált; máshonnan érkezve mindig a mostani látvány dönt, különben egy ferdén látszó falon elakadna
  function faces(g, s, n) { if (g.open[s.id] === undefined || s.id !== g.cur.wall || s.item.room.id !== g.cur.room) g.open[s.id] = n >= FLAT; return g.open[s.id]; }
  function onWall(g, s, ray, sx, sy, snap) {
    var from = g.from, wall = from.on === 'fal', same = wall && from.wall === s.id && from.room === s.item.room.id, len = lengthOf(s), H = s.item.height, z0 = wall ? Math.min(g.spot[2], H) : H, dir = minus(wallPoint(s, 1, 0), wallPoint(s, 0, 0)), n = facing(s, ray), A, B = null, P = null, at, z, k, how, p, t, v;
    v = onLine(g.cam, ray, wallPoint(s, 0, z0), dir, sx, sy); A = v === null ? null : { at: v, px: gap(g.cam, wallPoint(s, v, z0), sx, sy) };
    if (same && (v = onLine(g.cam, ray, wallPoint(s, from.at, 0), [0, 0, 1], sx, sy)) !== null) B = { z: v, px: gap(g.cam, wallPoint(s, from.at, v), sx, sy) };
    var open = faces(g, s, Math.abs(n)); if (open && Math.abs(n) < EDGE) return null; // egy mozdulat alatt nem vált: a felület szélén megáll, nem ugrik
    if (open && (p = ET.home3dOn(g.m, ray, { room: s.item.room.id, wall: s.id }))) P = { at: p.at, z: p.height };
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
    else { k = tolerance(g.cam, p, dir, snap); v = ET.snapFitting(g.home, s.item.room, s.id, to.at, { grid: grid(snap), tol: k, except: g.mates.concat(g.id), door: g.door, reach: ET.DOOR_REACH, f: ET.switchOf(g.home, g.f) }); to.at = v.at; if (v.door) out.door = g.door; if (v.to) out.snap.push(v.to); }
    if (how === 'a') to.height = wall ? from.height : ET.defaultHeight(g.home, g.kind, to);
    else {
      k = tolerance(g.cam, p, [0, 0, 1], snap); v = null; ET.fittings(g.home).forEach(function (f) { if (f.id === g.id || f.on !== 'fal' || f.wall !== s.id || f.height === null || f.height > H) return; var d = Math.abs(f.height - to.height); if (d <= k && (!v || d < v.d)) v = { d: d, f: f }; });
      to.height = v ? v.f.height : Math.min(Math.round(to.height / grid(snap)) * grid(snap), H); if (v && out.snap.indexOf(v.f) < 0) out.snap.push(v.f);
    }
    out.p = wallPoint(s, to.at, to.height === null ? z0 : to.height); return out;
  }

  // ---- Nyílás ----
  // Egy nyílás a képen és a tervben: { o, room, s: a fala, row: a modellben, twin: a túloldala vagy null, joined: a két oldala összeér }; null, ha nem látszik
  function openingOf(m, home, id) {
    var row = m.openings.filter(function (x) { return x.id === id || x.twin === id; })[0], q = null; if (!row) return null;
    home.rooms.forEach(function (r) { r.openings.forEach(function (o) { if (o.id === id) q = { o: o, room: r, row: row }; }); }); if (!q) return null;
    q.s = sideOf(m, q.room.id, q.o.wall); if (!q.s || q.o.left === null || !q.o.width) return null; q.twin = ET.twinOf(home, id);
    q.joined = !!q.twin && m.lay.doors.some(function (d) { return d.joined && (d.a.opening.id === id || d.b.opening.id === id); }); return q;
  }
  function known(v) { return v === undefined ? null : v; }
  function cm(mm) { return String(mm / 10).replace('.', ',') + ' cm'; }
  // Az él (vagy üres résznél a közép) helye és mozgásának iránya a térben
  function edgeAt(q, part) {
    var o = q.o, b = q.row.box, u = o.left + (part === 'bal' ? 0 : part === 'jobb' ? o.width : o.width / 2), z = part === 'teteje' ? b.z1 : part === 'alja' ? b.z0 : (b.z0 + b.z1) / 2;
    return { p: wallPoint(q.s, u, z), v: part === 'teteje' || part === 'alja' ? [0, 0, 1] : minus(wallPoint(q.s, 1, 0), wallPoint(q.s, 0, 0)) };
  }
  // A mozdulat eredménye; csak azok a mezők, amelyek a húzott résztől függenek
  function placed(q, part, v) {
    var to = { room: v.room || q.room.id, on: 'fal', wall: v.wall || q.o.wall, left: v.left };
    if (v.tleft !== undefined && v.tleft !== null) to.tleft = v.tleft; if (part === 'bal' || part === 'jobb') to.width = v.width; if (part === 'alja') to.sill = v.sill; if (part === 'teteje' || part === 'alja') to.height = v.height; return to;
  }
  function grabOpening(m, home, cam, q, part) {
    var e = edgeAt(q, part), hold = ET.home3dSpot(cam, e.p), o = q.o, t = q.twin && q.twin.opening; if (!hold) return null;
    var from = placed(q, part, { left: o.left, width: o.width, height: known(o.height), sill: known(o.sill), tleft: t && (part === 'bal' || part === 'jobb' || !part && q.joined) ? t.left : null });
    return { m: m, cam: cam, home: home, id: o.id, kind: 'nyilas', op: q, part: part, from: from, spot: e.p, hold: hold, cur: { room: q.room.id, on: 'fal', wall: o.wall }, lock: null, free: true, open: {}, why: '', last: { to: from, how: 'a', snap: [], x: e.p[0], y: e.p[1], z: e.p[2] } };
  }
  // Hol van az ujj a fal mentén: szemből a síkján, éléről nézve a z magasságú vonalán; amíg azon a falon van, nem vált
  function alongWall(g, s, ray, sx, sy, z) {
    var n = Math.abs(facing(s, ray)), p; if (faces(g, s, n)) { p = n >= EDGE && ET.home3dOn(g.m, ray, { room: s.item.room.id, wall: s.id }); return p ? p.at : null; }
    return onLine(g.cam, ray, wallPoint(s, 0, z), minus(wallPoint(s, 1, 0), wallPoint(s, 0, 0)), sx, sy);
  }
  // Miért nem kerülhet oda, ahová húzzák; x: a nyílás a kívánt helyen, there: a túloldala ugyanígy, vagy null
  function whyNot(room, x, there) {
    var e = ET.openingIssues(room, x).filter(function (i) { return i.code === 'utkozik'; })[0], len = room.walls.filter(function (w) { return w.id === x.wall; })[0].len; if (e) return 'Így ' + e.text;
    if (x.left < 0 || x.left + x.width > len) return 'A fal végén tovább nem húzható.';
    e = there && ET.openingIssues(there.room, there.x).filter(function (i) { return i.code === 'utkozik'; })[0]; return e ? 'A túloldalon így ' + e.text : 'A túloldalon itt nem fér el.';
  }
  function openingOnWall(g, s, ray, sx, sy) {
    var q = g.op, t = q.twin && q.twin.opening; if (t && s.id === t.wall) s = q.s; if (g.m.only && s.item.room.id !== g.m.only) return null; // a közös fal túloldala ugyanaz a fal
    var same = s === q.s, H = s.item.height, len = lengthOf(s), z = Math.min(g.spot[2], H), at = alongWall(g, s, ray, sx, sy, z), w = q.o.width, x, want, left, p, near, tleft = null; if (at === null) return null;
    if (!same && t) { if (g.loose === undefined) g.loose = staysApart(g); if (!g.loose) { g.why = 'Más falra nem vihető: egy másik összekötés miatt a szobák elmozdulnának.'; return null; } }
    x = Object.assign({}, q.o, { wall: s.id }); want = Math.round((at - w / 2) / 10) * 10; left = ET.slideOpening(s.item.room, x, want, same && q.joined ? q.twin : null);
    if (left === null) { if (!same) { g.why = 'Ezen a falon ekkora nem fér el.'; return null; } left = q.o.left; }
    if (same && g.from.tleft !== undefined) tleft = t.left - (left - q.o.left);
    if (Math.abs(want - left) > 10) { x.left = want; g.stop = whyNot(s.item.room, x, tleft === null ? null : { room: q.twin.room, x: Object.assign({}, t, { left: t.left - (want - q.o.left) }) }); }
    near = Math.abs(facing(s, ray)) >= EDGE && ET.home3dOn(g.m, ray, { room: s.item.room.id, wall: s.id }); near = near ? wallPoint(s, clamp(near.at, 0, len), clamp(near.height, 0, H)) : wallPoint(s, clamp(at, 0, len), z); p = minus(near, ray.o);
    return { lock: 'a', room: s.item.room.id, wall: s.id, px: gap(g.cam, near, sx, sy), t: Math.sqrt(dot(p, p)), snap: [], p: wallPoint(s, left + w / 2, z), to: placed(q, null, { room: s.item.room.id, wall: s.id, left: left, tleft: tleft }) };
  }
  // Az egyik él húzása; a szemközti áll
  function aimEdge(g, sx, sy, snap) {
    var q = g.op, o = q.o, room = q.room, ray = ET.home3dRay(g.cam, sx, sy), e = edgeAt(q, g.part), step = grid(snap), MIN = ET.DRAW_GRID, tol = Math.max(0, tolerance(g.cam, e.p, e.v, snap)), why = '', got, v, to, u, x, base, was, lim, top, tw = q.twin, big = 60, H = room.height;
    if (g.part === 'bal' || g.part === 'jobb') {
      v = alongWall(g, q.s, ray, sx, sy, g.spot[2]); if (v === null) return g.last; got = ET.sizeOpening(room, o, g.part, v, tw, { grid: step, tol: tol }); if (!got) return Object.assign({}, g.last, { why: 'Itt a nyílás nem fér el. Előbb húzd arrébb.' });
      u = g.part === 'bal' ? got.left : got.left + got.width; to = placed(q, g.part, got);
      if (Math.abs(v - u) > big) { was = g.part === 'bal' ? o.left + o.width - v : v - o.left; x = Object.assign({}, o, { left: g.part === 'bal' ? Math.round(v) : o.left, width: Math.round(was) }); why = was < MIN ? 'Ennél keskenyebb nem lehet.' : whyNot(room, x, tw && got.tleft !== null ? { room: tw.room, x: Object.assign({}, tw.opening, { left: got.tleft + got.width - Math.round(was), width: Math.round(was) }) } : null); }
      v = wallPoint(q.s, u, g.spot[2]);
    } else {
      v = onLine(g.cam, ray, [e.p[0], e.p[1], 0], [0, 0, 1], sx, sy); if (v === null) return g.last; if (tw && tw.room.height !== null) H = H === null ? tw.room.height : Math.min(H, tw.room.height);
      lim = H === null ? ET.DICT_LIMITS.height.max : H; var sill = o.type === 'ablak' ? known(o.sill) : 0, high = known(o.height), floor = sill === null ? q.row.box.z0 : sill;
      function near(val, old, from) { return old !== null && Math.abs(val - old) < step / 2 ? old : from + Math.round((val - from) / step) * step; } // mint az ET.sizeOpening: a régi méret közelében pontosan a régi
      if (g.part === 'teteje') {
        base = floor; if (sill === null) lim = Math.min(lim, q.s.item.height) - 100; top = near(v, high === null ? null : base + high, base); if (Math.abs(v - lim) <= tol) top = lim; top = Math.max(base + MIN, Math.min(top, lim));
        if (v > lim + big) why = sill === null ? 'Előbb a parapet magassága kell.' : 'A belmagasságnál (' + cm(lim) + ') feljebb nem érhet.'; else if (v < base + MIN - big) why = 'Ennél alacsonyabb nem lehet.';
        to = placed(q, g.part, { left: o.left, height: Math.round(top - base) }); u = top;
      } else {
        top = sill !== null && high !== null ? sill + high : null; was = top === null ? lim - (high || 100) : top - MIN; u = near(v, sill, 0); if (v <= tol) u = 0; u = Math.round(Math.max(0, Math.min(u, was)));
        if (v < -big) why = 'A padlónál lejjebb nem lehet.'; else if (v > was + big) why = top === null ? 'Feljebb már nem fér el.' : 'Ennél alacsonyabb nem lehet.';
        to = placed(q, g.part, { left: o.left, sill: u, height: top === null ? high : top - u });
      }
      v = [e.p[0], e.p[1], u];
    }
    return g.last = { to: to, how: 'a', snap: [], why: why, x: v[0], y: v[1], z: v[2] };
  }

  ET.home3dGrips = function (m, home, cam, id) {
    var q = openingOf(m, home, id), eye = ET.home3dRay(cam, cam.w / 2, cam.h / 2).o, C = q && ET.home3dSpot(cam, edgeAt(q, null).p), list = [], M = 24, i, j, k; if (!C) return list;
    ['bal', 'jobb', 'teteje'].concat(q.o.type === 'ablak' ? 'alja' : []).forEach(function (part) {
      var e = edgeAt(q, part), d = minus(e.p, eye), c = dot(d, e.v), E = ET.home3dSpot(cam, e.p), F = ET.home3dSpot(cam, add(e.p, e.v, 50)), x, y, l, s = 1; if (!E || !F || 1 - c * c / dot(d, d) < (e.v[2] ? .16 : EDGE * EDGE)) return;
      x = E[0] - C[0]; y = E[1] - C[1]; l = Math.hypot(x, y); if (l < 1) { x = part === 'bal' ? -1 : part === 'jobb' ? 1 : 0; y = part === 'teteje' ? -1 : part === 'alja' ? 1 : 0; l = 1; } s = Math.max(l, GRIP) / l;
      if (C[0] > M && C[0] < cam.w - M && C[1] > M && C[1] < cam.h - M) [[C[0], x, cam.w], [C[1], y, cam.h]].forEach(function (a) { if (a[1] < 0) s = Math.min(s, (M - a[0]) / a[1]); else if (a[1] > 0) s = Math.min(s, (a[2] - M - a[0]) / a[1]); }); // a kép szélén túli él pontja a kép szélére kerül
      list.push({ part: part, x: C[0] + x * s, y: C[1] + y * s, px: E[0], py: E[1], turn: Math.atan2(F[1] - E[1], F[0] - E[0]) * 180 / Math.PI });
    });
    function push(a, b, fix) { // b eltávolodik a-tól, vagy mindkettő egymástól
      var x = b.x - a.x, y = b.y - a.y, d = Math.hypot(x, y), n = GRIP + .5 - d; if (n <= 0) return false; if (d < .01) { x = 1; y = .3; d = Math.hypot(x, y); } n = n / d * (fix ? 1 : .5); b.x += x * n; b.y += y * n; if (!fix) { a.x -= x * n; a.y -= y * n; } return true;
    }
    for (k = 0; k < 80; k++) {
      var moved = false; for (i = 0; i < list.length; i++) { for (j = 0; j < i; j++) if (push(list[j], list[i])) moved = true; if (push({ x: C[0], y: C[1] }, list[i], true)) moved = true; }
      if (!moved) break; if (k < 60) list.forEach(function (g) { if (C[0] > M && C[0] < cam.w - M) g.x = clamp(g.x, M, cam.w - M); if (C[1] > M && C[1] < cam.h - M) g.y = clamp(g.y, M, cam.h - M); });
    }
    return list;
  };

  // A közös ajtó összekötése megszűnik. Előbb minden szoba a mostani helyén rögzül, ha a helye a kötésből (is) adódott: így egyik sem mozdul
  function untie(home, room, link) {
    var it = ET.homeLayout(home.rooms, home.links).rooms.filter(function (r) { return r.room === room; })[0]; if (it) { if (it.fixed) ET.settleHome(home); else ET.pinHome(home); }
    home.links = home.links.filter(function (l) { return l !== link; });
  }
  ET.home3dSet = function (home, id, to) {
    var from = null, o = null, t = ET.twinOf(home, id), n = 0, room = home.rooms.filter(function (r) { return r.id === to.room; })[0];
    home.rooms.forEach(function (r) { r.openings.forEach(function (x) { if (x.id === id) { o = x; from = r; } }); }); if (!o || !room) return false;
    function put(x, k, v) { if (known(x[k]) !== v) { x[k] = v; n++; } }
    if (t && (from !== room || o.wall !== to.wall)) { untie(home, from, t.link); t = null; n++; }
    if (from !== room) { from.openings.splice(from.openings.indexOf(o), 1); room.openings.push(o); n++; }
    put(o, 'wall', to.wall); put(o, 'left', to.left); if (t && to.tleft !== undefined) put(t.opening, 'left', to.tleft); if (to.sill !== undefined) put(o, 'sill', to.sill);
    ['width', 'height'].forEach(function (k) { if (to[k] !== undefined && ET.setShared(home, id, k, to[k])) n++; }); return n > 0;
  };
  ET.home3dPut = function (home, id, to) {
    var out = Object.assign({}, home); out.rooms = home.rooms.map(function (r) { return Object.assign({}, r, { openings: r.openings.map(function (o) { return Object.assign({}, o); }) }); }); ET.home3dSet(out, id, to); return out;
  };
  // Mi lesz a közös ajtó párjával: { room: a túloldali szoba, how: 'bont' }, vagy null, ha a falán maradt
  ET.home3dPair = function (home, id, to) {
    var t = ET.twinOf(home, id), own = null; home.rooms.forEach(function (r) { r.openings.forEach(function (o) { if (o.id === id) own = { room: r.id, wall: o.wall }; }); });
    return t && own && (own.room !== to.room || own.wall !== to.wall) ? { room: t.room, how: 'bont' } : null;
  };
  // Az összekötés nélkül is minden szoba a helyén marad-e. Nem, ha egy másik, eltérő kötés lépne az életbe, és az húzná arrébb valamelyiket
  function staysApart(g) {
    var home = Object.assign({}, g.home), was = g.m.lay; home.rooms = home.rooms.map(function (r) { return Object.assign({}, r); });
    untie(home, home.rooms.filter(function (r) { return r.id === g.op.room.id; })[0], g.op.twin.link);
    return ET.homeLayout(home.rooms, home.links).rooms.every(function (r) { var q = was.rooms.filter(function (x) { return x.room.id === r.room.id; })[0]; return q && Math.abs(q.x - r.x) < 1 && Math.abs(q.y - r.y) < 1 && q.rot === r.rot; });
  }

  function grid(snap) { return snap ? ET.DRAW_GRID : 10; }
  // A képen 8 képpont, mm-ben ezen a helyen és ebben az irányban; legfeljebb annyi, mint az alaprajzon. −1: ki van kapcsolva
  function tolerance(cam, p, v, snap) {
    if (!snap) return -1; var a = ET.home3dSpot(cam, p), b = ET.home3dSpot(cam, [p[0] + v[0] * 50, p[1] + v[1] * 50, p[2] + v[2] * 50]), px = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; return px ? Math.min(60, 400 / px) : 60;
  }

  function inRoom(r, p) { return ET.insideRoom(r.shape, p.x - r.x, p.y - r.y); }
  function onCeil(g, r, ray, sx, sy, snap) {
    var H = r.height, from = g.from, same = from.on !== 'fal' && from.room === r.room.id, S = g.spot, A = null, B = null, P = null, v, how, q, w, s; if (r.shape.area === null) return null;
    if (same) { if ((v = onLine(g.cam, ray, S, [1, 0, 0], sx, sy)) !== null) A = { x: S[0] + v, y: S[1] }; if ((v = onLine(g.cam, ray, S, [0, 1, 0], sx, sy)) !== null) B = { x: S[0], y: S[1] + v }; [A, B].forEach(function (l) { if (l) l.px = gap(g.cam, [l.x, l.y, H], sx, sy); }); }
    if (Math.abs(ray.d[2]) >= FLAT) P = ET.home3dOn(g.m, ray, { room: r.room.id, on: 'mennyezet' });
    how = choose(g, A, B, P, Math.hypot(sx - g.hold[0], sy - g.hold[1]), Math.abs(ray.d[2])); if (!how) return null;
    q = how === 'a' ? A : how === 'b' ? B : P; if (!inRoom(r, q)) return null; w = ET.roomPoint(r.src, q);
    s = ET.snapCeiling(g.home, r.room, w, { grid: grid(snap), tol: tolerance(g.cam, [q.x, q.y, H], g.cam.r, snap), except: g.id });
    if (how !== 'p') ['x', 'y'].forEach(function (c) { if (Math.abs(w[c] - from[c]) < .5 && !s.narrow[c]) s[c] = from[c]; }); // a zárt irány mérete pontosan a régi; keskeny helyiségben a középvonalra áll
    var to = { room: r.room.id, on: 'mennyezet', x: s.x, y: s.y }, at = ET.fittingPlace(r.src, to); return { lock: how, room: r.room.id, wall: null, to: to, snap: s.to, mid: s.mid, p: [at.x, at.y, H], raw: q };
  }
  // A szoba legközelebbi fala; a mostani előnyben. skip: ez a fal nem jöhet szóba
  function nearWall(r, p, cur, skip) {
    var best = null; r.sides.forEach(function (s) {
      if (skip && skip(s)) return; var x = s.axis === 'x', u = clamp(x ? p.x : p.y, s.lo, s.hi), d = Math.hypot((x ? p.x : p.y) - u, (x ? p.y : p.x) - s.at), k = cur && s.id === cur.wall ? d * .85 : d; if (!best || k < best.k) best = { k: k, d: d, s: s, u: u };
    }); return best;
  }

  // Röntgennél, vagy ha már ki van jelölve, olyan elem is megfogható, amelyet tömör fal takar: az a saját falán a takarásban is húzható
  function hidden(g) { if (g.deep === undefined) { var d = minus(g.spot, ET.home3dRay(g.cam, g.hold[0], g.hold[1]).o); g.deep = ET.home3dFace(g.m, g.cam, g.hold[0], g.hold[1]).t < Math.sqrt(dot(d, d)) - 80; } return g.deep; }
  ET.home3dAim = function (g, sx, sy, snap) {
    if (g.kind === 'hely') return aimZone(g, sx, sy, snap); if (g.part) return aimEdge(g, sx, sy, snap);
    var m = g.m, cam = g.cam, face = ET.home3dFace(m, cam, sx, sy), ray = face.ray, ceil = !g.op && ET.FITTINGS[g.kind].ceil, cur = g.cur, now = null, out = null, r, s, e, q;
    g.why = ''; function wall(x) { g.stop = ''; return x && (g.op ? openingOnWall(g, x, ray, sx, sy) : onWall(g, x, ray, sx, sy, snap)); }
    function over() { var t = g.op && g.op.twin; return face.wall === cur.wall && face.room === cur.room || !!t && cur.wall === g.op.o.wall && face.wall === t.opening.wall; } // az ujj a mostani falon van; a közös fal bármelyik oldalán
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
      if (now && now.px <= STICK && (now.t <= face.t + 80 || over() || hidden(g))) out = now;
      if (!out) out = wall(front()); if (!out && face.face) out = wall(sideOf(m, face.room, face.wall));
      if (!out && ceil) out = above(face.room || cur.room);
      if (!out && face.room && !ceil) { r = shapeOf(m, face.room); e = r && nearWall(r, face, cur, unseen); out = e && wall(e.s); }
      if (!out && !g.why) out = wall(sideOf(m, cur.room, cur.wall));
    }
    if (g.op) {
      if (!out) return g.why ? Object.assign({}, g.last, { why: g.why }) : g.last; // az utolsó jó helyen marad
      if (out.wall !== cur.wall) out = wall(sideOf(m, out.room, out.wall)); g.cur = { room: out.room, on: 'fal', wall: out.wall }; return g.last = { to: out.to, how: 'a', snap: [], why: g.stop, x: out.p[0], y: out.p[1], z: out.p[2] };
    }
    if (!out) return null;
    g.lock = out.lock; g.cur = { room: out.room, on: out.to.on, wall: out.wall }; if (out.to.on === 'fal') g.free = true;
    return { to: out.to, how: out.lock, snap: out.snap, mid: out.mid || {}, door: out.door || 0, x: out.p[0], y: out.p[1], z: out.p[2] };
  };

  ET.home3dPlace = function (home, id, to, mates) {
    var zone = ET.zoneById(home, id); if (zone) return withZone(home, itemIn({ lay: ET.homeLayout(home.rooms, home.links) }, zone.room), id, to);
    var out = Object.assign({}, home), l = [id].concat(mates || []); function own(x) { return l.indexOf(x) >= 0; } out.fittings = home.fittings.map(function (f) { return own(f.id) ? Object.assign({}, f) : f; });
    if (home.pipes) out.pipes = home.pipes.map(function (c) { return own(c.a) || own(c.b) ? ET.util.clone(c) : c; });
    if (l.length > 1) ET.moveSet(out, id, to); else ET.moveFitting(out, id, to); return out;
  };
  ET.home3dSpans = function (home, to) {
    var r = home.rooms.filter(function (x) { return x.id === to.room; })[0], w = to.on === 'fal' && r.walls.filter(function (x) { return x.id === to.wall; })[0];
    return w ? [['bal', to.at], ['jobb', w.len === null ? null : w.len - to.at], ['padlótól', to.height]] : [[r.walls.length + '. faltól', Math.abs(to.x)], ['1. faltól', Math.abs(to.y)]];
  };

  // ---- Cső ----
  function lenOf(home, c, lay) { return ET.pipeShape(home, c, lay).known; }
  ET.home3dGrabPipe = function (m, home, cam, hit) {
    var c = (home.pipes || []).filter(function (x) { return x.id === hit.id; })[0], g, p = [hit.x, hit.y, hit.z]; if (!c) return null; g = { pipe: c, m: m, cam: cam, home: home, hit: hit, leg: ET.pipeShape(home, c, m.lay).legs[hit.leg], hold: ET.home3dSpot(cam, p), p: p, why: '' };
    if (!g.leg || !g.leg.slot || g.leg.from.z === null || g.leg.to.z === null || !g.hold) { g.why = 'Ennek a résznek nem ismert a helye.'; return g; }
    if (g.leg.on === 'fal') { g.line = ET.pipeWallLine(home, c, g.leg.slot, m.lay); if (!g.line || !hit.wall) g.why = 'Ez a függőleges rész a szerelvénnyel együtt mozog.'; }
    else if (g.leg.from.x === g.leg.to.x && g.leg.from.y === g.leg.to.y) g.why = 'Ez a függőleges rész a cső többi részével együtt mozog.';
    else g.line = ET.pipeLine(home, c, g.leg.slot, g.leg.on, m.lay); return g;
  };
  ET.home3dAimPipe = function (g, sx, sy, snap) {
    var m = g.m, ray = ET.home3dRay(g.cam, sx, sy), tol = 10 * g.cam.mm, home = Object.assign({}, g.home, { pipes: g.home.pipes.slice() }), c = g.pipe, q, r, s, list = [], v, say = [], k, to; if (g.why) return { why: g.why };
    // Másik felületre húzva: az egész cső átkerül; az aljzatban a leghosszabb része az ujj alá
    function onto(on, x) {
      var was = c, l = null, p, a; x = Object.assign({ straight: g.straight, lay: m.lay }, x); r = ET.pipeOnto(home, c.id, on, x); if (!r.ok) return { why: r.text };
      if (on === 'aljzat') { ET.pipeShape(home, r.pipe, m.lay).legs.forEach(function (k) { var d = Math.hypot(k.to.x - k.from.x, k.to.y - k.from.y); if (k.on === on && k.slot && d && (!l || d > l.d)) l = { d: d, leg: k }; });
        p = l && ET.home3dOn(m, ray, { z: l.leg.from.z }); a = l && ET.pipeLine(home, r.pipe, l.leg.slot, on, m.lay); if (p && a) { a = a.axis === 'x' ? p.y : p.x; a = ET.dragPipeLine(home, c.id, l.leg.slot, on, Math.round(a / grid(snap)) * grid(snap), m.lay); if (a.ok) r = a; } }
      return { home: home, pipe: r.pipe, len: lenOf(home, r.pipe, m.lay), say: x.height === undefined ? [] : [['padlótól', x.height]], onto: on, was: was };
    }
    function levels(s) { var H = s.item.room.height; if (H !== null) list.push(H - ET.pipeBelow(home)); g.home.pipes.forEach(function (x) { if (x !== c) x.runs.forEach(function (n) { if (n.on === 'fal') n.pts.forEach(function (t) { if (t.wall === s.id && t.height !== null) list.push(t.height); }); }); }); return H; }
    function pull(v) { var b = null; list.forEach(function (x) { var d = Math.abs(x - v); if (snap && d <= tol && (!b || d < b.d)) b = { d: d, v: x }; }); var u = snap ? ET.DRAW_GRID : 10; return b ? b.v : Math.round(v / u) * u; }
    if (g.leg.on === 'fal') {
      s = sideOf(m, g.hit.room, g.hit.wall); if (!s) return null; if (Math.abs(facing(s, ray)) < EDGE) return { why: 'Innen élével látszik ez a fal: előbb fordítsd el a képet.' }; q = ET.home3dOn(m, ray, { room: g.hit.room, wall: s.id }); if (!q) return null;
      if (g.line.flat) {
        var H = levels(s), over = Math.max(STD, 14 * g.cam.mm), fc = ET.home3dFace(m, g.cam, sx, sy), t2 = fc.wall && fc.face && fc.wall !== s.id && sideOf(m, fc.room, fc.wall), past = q.at < -over || q.at > lengthOf(s) + over || q.height < -over || H !== null && q.height > H + 4 * over;
        // Egy másik falra húzva a cső azon a falon megy; a fal síkjában és a mennyezet fölött, a padló alatt minden a régi
        if (t2 && past && !(t2.axis === s.axis && t2.at === s.at)) {
          k = ET.pipeUnder(home, [fc.room], ET.pipeBelow(home)); if (k.code) return { why: k.text }; v = wallPoint(t2, 0, 0); v = clamp(((t2.axis === 'x' ? fc.x : fc.y) - (t2.axis === 'x' ? v[0] : v[1])) * t2.step, 0, lengthOf(t2));
          r = ET.home3dRoute(home, m.lay, { a: c.a, b: c.b }, [{ on: 'fal', room: fc.room, wall: fc.wall, at: Math.round(v / 10) * 10, height: k.height }], { straight: g.straight }); if (r.text) return { why: r.text }; r = ET.turnPipe(home, c.id, r.runs); if (r.ok) { var rm = home.rooms.filter(function (x) { return x.id === fc.room; })[0]; return { home: home, pipe: r.pipe, len: lenOf(home, r.pipe, m.lay), say: [], wall: ET.roomLabel(home.rooms, rm) + ', ' + (rm.walls.map(function (w) { return w.id; }).indexOf(fc.wall) + 1) + '. fal' }; } return { why: r.text };
        }
        if (q.height < -over) return onto('aljzat'); if (H !== null && q.height > H + over) return onto('fodem');
        v = clamp(pull(q.height), 0, H === null ? Infinity : H); r = ET.dragPipeWall(home, c.id, g.leg.slot, { height: v }, m.lay); say.push(['padlótól', v]); if (H !== null) say.push(['mennyezettől', H - v]);
      } else {
        ET.fittings(home).forEach(function (f) { if (f.wall === s.id && f.at !== null) list.push(f.at); }); v = clamp(pull(q.at), 0, lengthOf(s)); to = wallPoint(s, v, 0); r = ET.dragPipeWall(home, c.id, g.leg.slot, { x: to[0], y: to[1] }, m.lay); say.push(['bal', v], ['jobb', lengthOf(s) - v]);
      }
    } else {
      q = ET.home3dFace(m, g.cam, sx, sy); if (g.leg.on === 'aljzat' && q.wall && q.face && (s = sideOf(m, q.room, q.wall)) && (v = q.ray.o[2] + q.ray.d[2] * q.t) > Math.max(STD, 14 * g.cam.mm)) { k = levels(s); v = clamp(pull(v), 0, k === null ? Infinity : k); return onto('fal', { height: v, wall: s.id }); }
      q = ET.home3dOn(m, ray, { z: g.leg.from.z }); if (!q) return null; to = { x: q.x, y: q.y }; if (g.line) to[g.line.axis] = g.p[g.line.axis === 'x' ? 0 : 1];
      q = ET.aimPipe(home, m.lay, g.leg.on, to, { snap: snap, tol: tol, reach: 1000, near: g.line ? g.line.near : [] }); if (!q) return { why: 'Itt nincs szoba.' };
      if (g.line) { k = g.line.axis === 'x' ? 'y' : 'x'; r = ET.dragPipeLine(home, c.id, g.leg.slot, g.leg.on, ET.pipeSpot(m.lay, Object.assign({ on: g.leg.on }, q.place))[k], m.lay); }
      else { r = ET.addPipePoint(home, c.id, g.leg.slot, q.place, g.leg.on); if (r.ok) r = ET.dragPipePoint(home, c.id, r.point.id, q.place, m.lay); }
    }
    return r.ok ? { home: home, pipe: r.pipe, len: lenOf(home, r.pipe, m.lay), say: say } : { why: r.text };
  };
  ET.home3dStep = function (home, d, to, o) {
    var stops = ET.pipeStops(home, d), P = stops[stops.length - 1], end = !!to.id, on = to.on, h = null, step, u;
    if (end) on = to.on !== 'fal' || P.on === 'mennyezet' || P.on === 'fodem' ? 'fodem' : P.on === 'aljzat' ? 'aljzat' : 'fal'; else if (P.on === 'mennyezet') return { text: 'A mennyezetről a födémben megy a cső: koppints arra a szerelvényre, ahová vezet.' };
    if (on === 'fal' && !end) h = to.height; else if (on === 'fal' && stops.length < 2 && !(P.wall === to.wall && P.at === to.at)) { u = ET.pipeUnder(home, [P.room, to.room], o.below); if (u.code) return { text: u.text }; h = u.height; }
    step = ET.pipeStep(home, d, on, to, end, { height: h, straight: o.straight, lay: o.lay, far: true }); return step.text ? step : { runs: step.runs, other: step.other, end: end };
  };

  // ---- Új elem ----
  var STD = 150, WALLSIDE = 22; // az alapmagasság ennyiről vonz, mm; a padlóról ennyi képpontra lévő fal még a falat jelenti
  ET.home3dNew = function (m, home, cam, sx, sy, what, o) {
    var f = ET.home3dFace(m, cam, sx, sy), K = what.kind && ET.FITTINGS[what.kind], p, r, s = null, e, at, z = null, H, got, w, to, base, best, tol, q; if (f.t === Infinity || !f.room || !(r = shapeOf(m, f.room))) return { why: 'Itt nincs szoba.' };
    p = add(f.ray.o, f.ray.d, f.t); H = r.height;
    if (f.wall && f.face) { s = sideOf(m, f.room, f.wall); z = clamp(p[2], 0, H); }
    else if (f.wall && p[2] < H - 1) return { why: 'Ennek a falnak a hátulja látszik: előbb fordítsd el a képet.' };
    else if (f.wall || !K || !K.ceil) { e = nearWall(r, { x: p[0], y: p[1] }, null); if (e && (f.wall || e.d <= Math.max(300, WALLSIDE * cam.mm))) s = e.s; else if (!K || !K.ceil) return { why: 'Ez falra kerül: koppints egy falra.' }; }
    if (!s) { // a padló pontja fölé, a mennyezetre
      if (r.shape.area === null || !inRoom(r, { x: p[0], y: p[1] })) return { why: 'Itt nincs szoba.' }; got = ET.snapCeiling(home, r.room, ET.roomPoint(r.src, { x: p[0], y: p[1] }), { grid: grid(o.snap), tol: tolerance(cam, p, cam.r, o.snap), except: null });
      to = { room: r.room.id, on: 'mennyezet', x: got.x, y: got.y }; q = ET.fittingPlace(r.src, to); return { to: to, snap: got.to, mid: got.mid, door: 0, x: q.x, y: q.y, z: H };
    }
    at = clamp((p[s.axis === 'x' ? 0 : 1] - s.start) * s.step, 0, lengthOf(s)); tol = tolerance(cam, wallPoint(s, at, z || 0), minus(wallPoint(s, 1, 0), wallPoint(s, 0, 0)), o.snap);
    if (!K) { got = Math.round(at / grid(o.snap)) * grid(o.snap); if (o.snap && at <= tol) got = 0; if (o.snap && lengthOf(s) - at <= tol) got = lengthOf(s); got = Math.min(got, lengthOf(s)); q = wallPoint(s, got, z || 0); return { to: { room: f.room, wall: s.id, at: got }, snap: [], mid: {}, door: 0, x: q[0], y: q[1], z: q[2] }; }
    got = ET.snapFitting(home, r.room, s.id, at, { grid: grid(o.snap), tol: tol, except: null, door: o.door, reach: ET.DOOR_REACH, f: what }); best = got.to ? [got.to] : [];
    base = what.height || ET.defaultHeight(home, what.kind, { room: r.room.id, wall: s.id, at: got.at }); if (z === null || base && what.kind === 'doboz') w = base; // a kötődoboz a csövezés magasságába, bárhol koppint a falra
    else {
      w = null; if (o.snap && base && Math.abs(base - z) <= Math.max(STD, 14 * cam.mm)) w = base;
      else if (o.snap) { e = null; tol = tolerance(cam, wallPoint(s, at, z), [0, 0, 1], true); ET.fittings(home).forEach(function (x) { if (x.on !== 'fal' || x.wall !== s.id || x.height === null) return; var d = Math.abs(x.height - z); if (d <= tol && (!e || d < e.d)) e = { d: d, f: x }; }); if (e) { w = e.f.height; if (best.indexOf(e.f) < 0) best.push(e.f); } }
      if (w === null) w = Math.min(Math.round(z / grid(o.snap)) * grid(o.snap), H);
    }
    q = wallPoint(s, got.at, w === null ? 0 : w); return { to: { room: r.room.id, on: 'fal', wall: s.id, at: got.at, height: w }, snap: best, mid: {}, door: got.door ? o.door : 0, x: q[0], y: q[1], z: q[2] };
  };

  // ---------- A képernyőn ----------
  if (typeof document === 'undefined') return;
  var SLOP = 8, KNOB = 12, api = null, held = null, seen = '', still = null, drawn = {}, NS = 'http://www.w3.org/2000/svg';
  /* held: a lenyomott toll, ujj vagy egér, amelyik elemet foghat: { x, y: hol ért le, px, py: hol van, id: a szerelvény, a nyílás vagy null, part: a nyílás húzott éle, on: már húzza, dirty: mozdult az utolsó képkocka óta, touch, box: a kép helye, g: a fogás, res, to: az utolsó hely, base, home } */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function metres(mm) { return (mm / 1000).toFixed(mm % 10 ? 3 : 2).replace('.', ',') + ' m'; }
  function upper(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function canvas() { return document.querySelector('.h3-view canvas'); }
  function under(x, y, places) { var v = root.Home3D.view(), b = canvas().getBoundingClientRect(), p = v && ET.home3dPick(v.model, v.camera, x - b.left, y - b.top, { hidden: v.hidden, places: places }); return p && (p.kind === 'szerelveny' || p.kind === 'hely' || p.kind === 'nyilas' || p.kind === 'cso') ? p : null; }
  function gripsOf(v, id) { return v && id ? ET.home3dGrips(v.model, api.home(), v.camera, id) : []; }
  /* Mi van az ujj alatt: { id, room, kind, part }, vagy null. Előbb a kijelölt nyílás fogópontja (a szerelvény, amelyiken az ujj pontosan rajta áll, megelőzi, ha nem magán a ponton van), azután a pontos találat,
     végül a kijelölt nyílás közepe: a kicsire zsugorodott is megfogható. A közös ajtónak az a szobája számít, amelyik felől látszik */
  function touched(x, y) {
    var v = root.Home3D.view(), b = canvas().getBoundingClientRect(), hit = under(x, y, !fresh && !draw || !!fresh && gear === ZONE), id = fresh ? fresh.last : api.picked(), q = v && id && openingOf(v.model, api.home(), id), sure = !!hit && hit.kind === 'szerelveny' && !hit.off, near = null, t, s, c;
    if (q) {
      if (!fresh) gripsOf(v, id).forEach(function (g) { var d = Math.hypot(b.left + g.x - x, b.top + g.y - y); if (d <= 22 && (!near || d < near.d)) near = { d: d, part: g.part }; }); if (near && !(sure && near.d > KNOB)) return { id: id, room: q.room.id, kind: 'nyilas', part: near.part };
      c = ET.home3dSpot(v.camera, edgeAt(q, null).p); if (!sure && (hit && hit.item === q.row || c && Math.hypot(b.left + c[0] - x, b.top + c[1] - y) <= 22)) return { id: id, room: q.room.id, kind: 'nyilas', part: null };
    }
    if (!hit) return null; if (hit.kind === 'cso') return { id: hit.id, room: hit.room, kind: 'cso', part: null, tube: hit }; if (hit.kind === 'nyilas' && hit.item.twin && !v.model.only) { s = sideOf(v.model, hit.item.room, hit.item.wall); t = ET.twinOf(api.home(), hit.id); if (s && t && facing(s, ET.home3dRay(v.camera, x - b.left, y - b.top)) < 0) return { id: t.opening.id, room: t.room.id, kind: 'nyilas', part: null }; }
    return { id: hit.id, room: hit.item.room, kind: hit.kind, part: null };
  }
  var ZONE = 'zona'; // a letétel eszköze: megjelölt hely

  function down(x, y, type) {
    if (wires) { held = null; if (type !== 'pen' && !endAt(x, y, 30)) return false; held = { x: x, y: y, px: x, py: y, id: NEW, wire: true, stroke: [[x, y]], on: false, dirty: false, touch: type !== 'mouse' }; return true; }
    if (shell) {
      var what = shellAt(x, y, type === 'pen' ? 12 : 22), same = what && shell.pick && what.room === shell.pick.room && what.wall === shell.pick.wall; held = null; if (type !== 'pen' && !same) return false;
      held = { x: x, y: y, px: x, py: y, id: what ? NEW : null, shell: what, part: what && what.part === 'magas' ? 'teteje' : null, on: false, dirty: false, touch: type !== 'mouse' }; return true;
    }
    if (fresh) {
      var own = under(x, y); own = own && own.kind === 'szerelveny' && (own.id === fresh.last || type === 'pen' && !own.off) ? own : null; if (!own && !fresh.from && opened(fresh.last)) { own = touched(x, y); own = own && own.kind === 'nyilas' && own.id === fresh.last ? own : null; }
      if (gear === ZONE) { own = !fresh.from && touched(x, y); own = own && own.kind === 'hely' && own.id === fresh.last ? own : null; } held = null; // a most letett ajtó, ablak
      if (!own && type !== 'pen') return false;
      if (own) { held = { x: x, y: y, px: x, py: y, id: own.id, part: own.part || null, tube: null, on: false, dirty: false, touch: type !== 'mouse' }; return true; }
      held = { x: x, y: y, px: x, py: y, id: NEW, fresh: true, on: true, dirty: true, touch: true, box: canvas().getBoundingClientRect() }; held.g = { from: {}, mates: [], op: gear !== ZONE && !ET.FITTINGS[whatNew().kind], kind: gear === ZONE ? 'hely' : '' }; root.Home3D.ask(); return true;
    }
    if (draw) {
      if (type === 'pen') draw.pen = true; var F = endAt(x, y, type === 'pen' ? 26 : 22), T = !F && !draw.a && draw.last ? under(x, y) : null; held = null; T = T && T.kind === 'cso' && T.id === draw.last ? T : null;
      if (T) held = { x: x, y: y, px: x, py: y, id: T.id, part: null, tube: T, on: false, dirty: false, touch: type !== 'mouse' }; else if (type === 'pen' || F || onDraft(x, y, 22)) held = { x: x, y: y, px: x, py: y, id: NEW, pen: type === 'pen', stroke: [[x, y]], on: false, dirty: false, touch: type !== 'mouse' }; return !!held;
    }
    var hit = touched(x, y), pen = type === 'pen'; held = null; if (!pen && !(hit && (hit.id === api.picked() || hit.tube && hit.id === root.Home3D.view().way))) return false; // ujjal, egérrel csak a kijelölt elem húzható, máshol forog a kép
    if (hit) api.ready(); held = { x: x, y: y, px: x, py: y, id: hit && hit.id, part: hit && hit.part, tube: hit && hit.tube, on: false, dirty: false, touch: type !== 'mouse' }; return true;
  }
  function move(x, y) {
    if (!held || !held.id) return; held.px = x; held.py = y; held.dirty = true; if (held.stroke) held.stroke.push([x, y]);
    if (!held.on) { if (Math.hypot(x - held.x, y - held.y) < SLOP) return; if (!begin()) { held = null; return; } } root.Home3D.ask();
  }
  function begin() {
    var v = root.Home3D.view(), home = api.home(), b = canvas().getBoundingClientRect(); if (!v || v.moving) return false; if (held.stroke) { held.box = b; if (draw) draw.say = null; return held.on = true; }
    if (held.shell) { held.g = ET.home3dGrabRoom(v.model, home, v.camera, held.shell, held.shell.at); if (!held.g) return false; held.base = home; held.box = b; held.dx = held.x - b.left - held.g.hold[0]; held.dy = held.y - b.top - held.g.hold[1]; held.to = held.was = ''; shell.pick = { room: held.shell.room, wall: held.shell.wall }; return held.on = true; }
    if (held.tube) { held.g = ET.home3dGrabPipe(v.model, home, v.camera, held.tube); if (!held.g || !held.g.hold) return false; held.g.straight = api.floor() === 'egyenes'; held.base = home; held.box = b; held.home = null; held.to = held.was = JSON.stringify(held.g.pipe.runs); held.dx = held.x - b.left - held.g.hold[0]; held.dy = held.y - b.top - held.g.hold[1]; return held.on = true; }
    held.g = ET.home3dGrab(v.model, home, v.camera, held.id, held.part); if (!held.g) return false; if (!held.g.op && held.g.kind !== 'hely') { held.g.mates = api.mates(held.id); held.g.door = api.door(); }
    held.base = home; held.box = b; held.home = null; held.to = held.was = JSON.stringify(held.g.from); held.dx = held.x - b.left - held.g.hold[0]; held.dy = held.y - b.top - held.g.hold[1]; return held.on = true;
  }
  // Képkockánként egyszer, és elengedéskor; ha az elem helye nem változott, új kép sem kell
  function step() {
    var h = held, r, to; h.dirty = false; if (h.stroke) return true; if (h.fresh) return stepNew(h);
    if (h.shell) {
      r = ET.home3dAimRoom(h.g, h.px - h.box.left - h.dx, h.py - h.box.top - h.dy, api.snap()); h.why = r.why || ''; if (!r.home) return true; h.res = r; to = JSON.stringify(r.home.rooms.map(function (q) { return [q.at, q.height, q.walls.map(function (w) { return w.len; })]; })); if (to === h.to) return true;
      h.home = r.home; if (!root.Home3D.move(h.home, { kind: 'fal' })) return false; h.to = to; return true;
    }
    if (h.tube) {
      r = ET.home3dAimPipe(h.g, h.px - h.box.left - h.dx, h.py - h.box.top - h.dy, api.snap()); if (!r) return true; h.why = r.why || ''; if (r.why) return true; to = JSON.stringify(r.pipe.runs.map(function (q) { return [q.on, q.pts.map(function (t) { return [t.wall, t.at, t.height, t.room, t.x, t.y]; })]; })); h.res = r; if (to === h.to) return true;
      h.home = r.home; if (!root.Home3D.move(h.home, { kind: 'cso', id: h.id })) return false; h.to = to; return true;
    }
    r = ET.home3dAim(h.g, h.px - h.box.left - h.dx, h.py - h.box.top - h.dy, api.snap()); if (!r) return true; if (h.g.kind === 'hely') h.why = r.why; to = JSON.stringify(r.to); h.res = r; if (to === h.to) return true;
    h.home = h.g.op ? ET.home3dPut(h.base, h.id, r.to) : ET.home3dPlace(h.base, h.id, r.to, h.g.mates);
    if (h.g.op && h.at !== r.to.wall) { h.at = r.to.wall; h.pair = pairText(ET.home3dPair(h.base, h.id, r.to), true); }
    if (!root.Home3D.move(h.home, { kind: h.g.kind === 'nyilas' || h.g.kind === 'hely' ? h.g.kind : 'szerelveny', id: h.id, room: r.to.room, mates: h.g.mates })) return false; h.to = to; return true;
  }
  function stop() { var h = held; held = null; if (h && h.on) { if (!h.stroke) root.Home3D.cancel(); root.Home3D.ask(); } }
  function up(x, y) {
    var h = held, ok; if (!h) return; if (h.stroke && h.on) { held = null; h.stroke.push([x, y]); if (h.wire) putWire(h.stroke); else putStroke(h.stroke); return; } if (h.fresh) { h.px = x; h.py = y; stepNew(h); held = null; root.Home3D.cancel(); putNew(h); return; } if (!h.on) { held = null; if (!h.part) tap(h.x, h.y, h.pen); return; }
    if (x !== h.px || y !== h.py) { h.px = x; h.py = y; h.dirty = true; } ok = !h.dirty || step(); if (!ok || h.to === h.was) { stop(); return; }
    if (h.shell) { held = null; if (JSON.stringify(h.home) !== JSON.stringify(h.g.base) && root.Home3D.drop()) api.dropRooms(h.home); else root.Home3D.cancel(); root.Home3D.ask(); return; }
    held = null; if (h.tube) { if (h.res && root.Home3D.drop()) { api.dropPipe(h.home, h.id); root.Home3D.follow(h.id); } else root.Home3D.cancel(); root.Home3D.ask(); return; }
    if (fresh) { fresh.last = h.id; fresh.quiet = false; } if (root.Home3D.drop()) if (h.g.kind === 'hely') api.dropZone(h.id, h.res.to); else api.drop(h.home, h.id, h.g.op ? h.res.to : null, h.pair ? pairText(ET.home3dPair(h.base, h.id, h.res.to)) : ''); else root.Home3D.cancel(); root.Home3D.ask();
  }
  /* ---- Új cső rajzolása ---- draw: null, vagy { a: honnan indul, runs, back: [korábbi runs], last: a legutóbb rajzolt vagy átvezetett cső, kijelölve marad, say: { t, bad } }
     Tollal végighúzva (a szerelvénytől ujjal is) a cső arra megy, amerre a vonal (js/home3d-route.js); a last cső új vonallal átvezethető, a szakaszai tollal, ujjal húzhatók.
     Koppintás: kezdő szerelvény, közben falon vagy padlón pont (nem kötelező), végül szerelvény. Közte a cső magától, 90 fokban megy; két ujjal, ujjal közben is forgatható a kép */
  // A félkész cső (draw.a, runs) csak a képen van, a tervben nincs: tovább húzható, a vonalán visszafelé húzva rövidül, a Törlés vagy az Elvetés gomb eldobja
  function draft() { return !!draw && !!draw.a && draw.runs.length > 0; }
  function setDraft(runs, vias) { draw.hot = false; draw.back.push({ runs: draw.runs, vias: draw.vias || null }); draw.runs = runs; draw.vias = vias || flat(runs); }
  function flat(runs) { return runs.reduce(function (l, g) { return l.concat(g.pts.map(function (t) { return Object.assign({ on: g.on }, t); })); }, []); }
  function clean(b, runs, lay) { return ET.pipeUntangle(api.home(), lay, { a: draw.a, b: b || null, runs: runs }); }
  function dropDraft() { if (!draw) return; draw.a = null; draw.hot = false; draw.runs = []; draw.back = []; draw.vias = draw.say = null; root.Home3D.ask(); }
  function draftLegs(v) { return draft() ? ET.pipeShape(api.home(), { a: draw.a, b: null, runs: draw.runs }, v.model.lay).legs.filter(function (g) { return g.from.z !== null && g.to.z !== null; }).map(function (g) { return [g.from, g.to].map(function (p) { return ET.home3dSpot(v.camera, [p.x, p.y, p.z]); }); }).filter(function (e) { return e[0] && e[1]; }) : []; }
  function onDraft(x, y, px) {
    var v = draft() && root.Home3D.view(), b = v && canvas().getBoundingClientRect(); return !!v && draftLegs(v).some(function (e) { var p = e[0], q = e[1], X = x - b.left - p[0], Y = y - b.top - p[1], dx = q[0] - p[0], dy = q[1] - p[1], l = dx * dx + dy * dy, t = l ? clamp((X * dx + Y * dy) / l, 0, 1) : 0; return Math.hypot(X - dx * t, Y - dy * t) <= px; });
  }
  var draw = null, NONE = { fal: true, aljzat: true, fodem: true };
  function nameOf(id) { var h = api.home(), f = ET.fittingById(h, id); return f ? ET.fittingName(f) + ' (' + ET.roomLabel(h.rooms, h.rooms.filter(function (r) { return r.id === f.room; })[0]) + ')' : ''; }
  function drawing(on, id) { var was = draw && draw.last; draw = on ? { a: null, runs: [], back: [], last: id || null, say: null } : null; stop(); if (on) { api.close(); root.Home3D.follow(id || null); } else if (was && lastPipe(was)) api.open(was, null, 'cso'); root.Home3D.ask(); }
  function lastPipe(id) { id = id || draw && draw.last; return id && (api.home().pipes || []).filter(function (c) { return c.id === id; })[0] || null; }
  function endAt(x, y, px) { var v = root.Home3D.view(), b = canvas().getBoundingClientRect(), hit = v && ET.home3dPick(v.model, v.camera, x - b.left, y - b.top, { hidden: NONE, radius: px }); return hit && hit.kind === 'szerelveny' ? ET.fittingById(api.home(), hit.id) : null; }
  // A kész út a tervbe: ha a két szerelvény közt az imént rajzolt cső megy, az kap új utat, különben új cső lesz
  function putPipe(a, b, runs) {
    var c = lastPipe(), home = api.home(), q; if (c && (c.a === a && c.b === b)) { home = Object.assign({}, home, { pipes: home.pipes.slice() }); q = ET.turnPipe(home, c.id, runs); if (q.ok) api.dropPipe(home, c.id); }
    else q = api.addPipe({ a: a, b: b, runs: runs }); if (!q.ok) return q.text; draw.last = q.pipe.id; draw.hub = ET.nextHub(api.home(), draw.hub, a, b); draw.a = null; draw.runs = []; draw.back = []; draw.say = null; root.Home3D.follow(draw.last); return '';
  }
  // A végighúzott vonal: { a, b } közé, vagy b nélkül folytatható
  function putStroke(line) {
    var v = root.Home3D.view(), home = api.home(), b = canvas().getBoundingClientRect(), p = line[0], q = line[line.length - 1], c = lastPipe(), A = endAt(p[0], p[1], 26), B = endAt(q[0], q[1], 26), a = A && A.id, z = B && B.id, base = [], r, w, d, cut; draw.say = null; checkDraw(); if (!v) return; function bad(t) { draw.say = { t: t, bad: true }; root.Home3D.ask(); }
    function off(id) { var f = v.model.fittings.filter(function (x) { return x.id === id; })[0], s = f && ET.home3dSpot(v.camera, [f.x, f.y, f.z]); return s ? Math.hypot(s[0] + b.left - p[0], s[1] + b.top - p[1]) : Infinity; }
    if (draw.a && (!a || a === draw.a || onDraft(p[0], p[1], 14))) { // a megkezdett cső folytatása, akkor is, ha a vége egy szerelvény mellett van; ha a vonal rajta indul, odáig rövidül, ahol elhagyja
      a = draw.a; base = draw.runs; if (z === a) z = null; cut = ET.home3dTrim(home, v.model.lay, v.camera, { a: a, runs: base }, line.map(function (t) { return [t[0] - b.left, t[1] - b.top]; }));
      if (cut && !cut.same) { if (cut.from >= line.length - 2 && !z) { setDraft(cut.runs); root.Home3D.ask(); return; } base = cut.runs; line = line.slice(cut.from); }
    }
    else if (c && (!a || !z || a === z) && (!a || a === c.a || a === c.b)) { a = a || (off(c.a) <= off(c.b) ? c.a : c.b); z = a === c.a ? c.b : c.a; } // a kész cső új útja, bárhol kezdve
    if (!a) return bad('Egy szerelvényről indulj, és húzd végig, merre menjen a cső.'); if (z === a) z = null;
    line = line.map(function (t) { return [t[0] - b.left, t[1] - b.top]; }); if (c && c.a === z && c.b === a) { line.reverse(); w = a; a = z; z = w; }
    r = ET.home3dStroke(v.model, home, v.camera, line, { a: a, b: z }); r = ET.home3dRoute(home, v.model.lay, { a: a, b: z }, (base.length ? base === draw.runs && draw.vias || flat(base) : []).concat(r.vias), { straight: api.floor() === 'egyenes' }); if (r.text) return bad(r.text);
    d = ET.pipeUntangle(home, v.model.lay, { a: a, b: z, runs: r.runs }); w = JSON.stringify(d) === JSON.stringify(r.runs) ? r.vias : null;
    if (z) { d = putPipe(a, z, d); if (d) return bad(d); } else { if (draw.a !== a) { draw.back = []; draw.runs = []; draw.vias = null; } draw.a = a; setDraft(d, w); root.Home3D.follow(null); } root.Home3D.ask();
  }
  function swap() { var c = lastPipe(), runs = c && ET.pipeOther(api.home(), c.id), d = runs && putPipe(c.a, c.b, runs); if (d) draw.say = { t: d, bad: true }; root.Home3D.ask(); }
  /* ---- Új elem letétele ---- fresh: null, vagy { from: a nyílás egyik széle { room, wall, at }, ha még nincs mérete, last: a legutóbb letett vagy megkoppintott szerelvény, nyílás, say: { t, bad } }; az eszköz (gear) a nézetváltás után is megmarad.
     Tollal lenyomva halványan látszik, hová kerül, és felemeléskor kerül oda; ujjal, egérrel koppintva, közben forgatható a kép. Ami már ott van, azt a toll megfogja; a legutóbb letett ujjal is húzható */
  var fresh = null, gear = 'dugalj', NEW = 'uj-elem';
  /* ---- Vezeték húzása ---- a cső rajzolásának mozdulataival: két koppintás, vagy a szerelvénytől végighúzva a pontokon; a kiindulópont, a kijelölés és a szöveg az alaprajzéval közös (js/home-pull-ui.js) */
  var wires = false;
  function wiring(on) { if (on) { adding(false); drawing(false); shaping(false); } wires = !!on; root.HomePull.space(wires); stop(); if (on) { api.close(); root.Home3D.follow(null); } else root.HomePull.reset(); api.refresh(); root.Home3D.ask(); }
  function putWire(line) {
    var W = root.HomePull, seen = [], far = 0, hit, end = null; line.forEach(function (p, i) { var f; if (i && i < line.length - 1 && Math.hypot(p[0] - line[far][0], p[1] - line[far][1]) < 6) return; far = i; f = endAt(p[0], p[1], i && i < line.length - 1 ? 14 : 30); end = f; if (f && seen[seen.length - 1] !== f.id) W.trail(seen, f.id); });
    if (line.length > 1 && seen.length === 1 && !end) W.loose(seen[0]); else if (seen.length) W.go(seen); else { hit = under(line[0][0], line[0][1]); if (!(hit && hit.kind === 'cso' && W.next(hit.id))) W.warn('Szerelvényre, elosztóra vagy egy bevezetékezett csőre koppints.'); } root.Home3D.ask();
  }
  function adding(on) { if (on) drawing(false); fresh = on ? { from: null, last: null, say: null } : null; stop(); if (on) { api.close(); root.Home3D.follow(null); } root.Home3D.ask(); }
  // A most letett vagy megkoppintott nyílás szobája, ha még megvan. Letétel közben a széleinek nincs fogópontja, hogy a következő helyét ne takarja
  function opened(id) { return id && api.home().rooms.filter(function (r) { return r.openings.some(function (o) { return o.id === id; }); })[0] || null; }
  // Megjelölt hely saroktól sarokig, mint az alaprajzon (ET.zoneSpan): az első sarok fresh.from vagy a mozdulat eleje
  function planZone(x, y) {
    var v = root.Home3D.view(), home = api.home(), from = fresh.from || held && held.first, f, p, it, b, r; if (!v) return { why: '' };
    f = ET.home3dFace(v.model, v.camera, x, y); p = !from && f.face ? f : onFloor(v.model, v.camera, x, y); // falra mutatva a fal töve
    it = from ? itemIn(v.model, from.room) : p && v.model.lay.rooms.filter(function (i) { return (!v.model.only || i.room.id === v.model.only) && i.shape.area !== null && (f.face && p === f ? i.room.id === f.room : ET.insideRoom(i.shape, p.x - i.x, p.y - i.y)); })[0]; if (!it || !p) return { why: 'Itt nincs szoba. A padlóra koppints.' };
    r = { to: { room: it.room.id, on: 'padlo', x: p.x, y: p.y }, snap: [], x: p.x, y: p.y, z: 0 }; if (!from) return { r: r, edge: r.to };
    b = ET.zoneSpan(home, it, from, p, zoneRule(v.camera, p, api.snap())); if (b.x1 - b.x0 < ET.ZONE_MIN || b.y1 - b.y0 < ET.ZONE_MIN) return { r: r, edge: from };
    if (!ET.zoneFits(it, b)) return { why: 'Ez kilógna a szobából.', edge: from, r: r }; r.box = b; r.x = (b.x0 + b.x1) / 2; r.y = (b.y0 + b.y1) / 2; return { r: r, zone: b, it: it, home: withZone(home, it, NEW, b, api.kinds(ZONE).filter(function (k) { return k.on; })[0].v) };
  }
  function whatNew() { return ET.OPENINGS[gear] ? { type: gear } : api.chosen(gear); }
  // Mi lenne belőle, ha most itt engedné el: { r: a helye, home: a terv másolata vele, o: a nyílás } vagy { why }; a nyílásnak, amíg nincs mérete, két széle kell
  function planNew(x, y) {
    if (gear === ZONE) return planZone(x, y);
    var v = root.Home3D.view(), home = api.home(), what = whatNew(), r, room, out, b, f, a, o, from; if (!v) return { why: '' }; r = ET.home3dNew(v.model, home, v.camera, x, y, what, { snap: api.snap(), door: api.door() }); if (r.why) return r;
    out = { r: r, home: Object.assign({}, home) }; room = home.rooms.filter(function (q) { return q.id === r.to.room; })[0];
    if (what.kind) { b = what.kind === 'eloszto' && ET.boardOf(home); if (b) return { why: 'Elosztóból csak egy lehet, és már van. Azt húzd át ide.' }; f = ET.newFitting(home, Object.assign({}, what, r.to)); f.id = NEW; out.home.fittings = ET.fittings(home).concat(f); return out; }
    if (!ET.freeSpots(room, r.to.wall).some(function (s) { return r.to.at >= s.from && r.to.at <= s.to; })) return { why: 'Itt már van ajtó vagy ablak.' };
    from = fresh.from || held && held.first; if (from && (from.wall !== r.to.wall || from.room !== r.to.room)) from = null;
    if (from && Math.abs(from.at - r.to.at) >= ET.DRAW_MIN) { a = { left: Math.min(from.at, r.to.at), width: Math.abs(from.at - r.to.at) }; if (!ET.freeSpots(room, r.to.wall).some(function (s) { return a.left >= s.from && a.left + a.width <= s.to; })) return { why: 'Közben már van ajtó vagy ablak.' }; }
    else if (fresh.from || !api.sizeOf(gear)) { out.home = null; out.edge = r.to; return out; }
    o = api.openingAt(room, gear, r.to.wall, r.to.at, a); if (o.o.width === null) return { why: 'A legutóbbi méret itt nem fér el. Koppints a két szélére.', edge: r.to, r: r };
    out.o = o.o; out.home.rooms = home.rooms.map(function (q) { return q === room ? Object.assign({}, q, { openings: q.openings.concat(Object.assign({}, o.o, { id: NEW })) }) : q; }); return out;
  }
  function stepNew(h) {
    var q = planNew(h.px - h.box.left, h.py - h.box.top); h.res = q.r || null; h.why = q.why || ''; h.plan = q; h.home = q.home || null; if ((h.g.op || gear === ZONE) && !h.first && q.r) h.first = q.r.to;
    if (h.home) return root.Home3D.move(h.home, { kind: gear === ZONE ? 'hely' : h.g.op ? 'nyilas' : 'szerelveny', id: NEW }); root.Home3D.cancel(); return true;
  }
  function putNew(h) {
    var q = h.plan, r = q.r, id; fresh.say = null; if (q.why) fresh.say = { t: q.why, bad: true };
    if (q.edge) fresh.from = q.edge; else if (q.zone) { fresh.from = null; fresh.last = api.addZone(q.it, q.zone); fresh.quiet = true; } else if (q.o) { fresh.from = null; fresh.last = api.addOpening(r.to.room, q.o); fresh.quiet = true; } // a most letett elem gombjai csak rákoppintva jönnek elő, hogy a következő helyét ne takarják
    else if (q.home) { id = api.addFit(whatNew(), r.to); if (id) { fresh.last = id; fresh.quiet = true; } } root.Home3D.ask();
  }
  function newTap(x, y) {
    var b = canvas().getBoundingClientRect(), v = root.Home3D.view(), hit = under(x, y), f, q; if (gear === ZONE) { q = !fresh.from && touched(x, y); if (q && q.kind === 'hely') { fresh.last = q.id; fresh.quiet = false; fresh.say = null; root.Home3D.ask(); } else putNew({ plan: planNew(x - b.left, y - b.top) }); return; }
    if (hit && hit.kind === 'szerelveny') { f = v.model.fittings.filter(function (t) { return t.id === hit.id; })[0]; q = f && ET.home3dSpot(v.camera, [f.x, f.y, f.z]); if (!hit.off || q && Math.hypot(q[0] + b.left - x, q[1] + b.top - y) <= 16) { fresh.last = hit.id; fresh.quiet = false; fresh.say = fresh.from = null; root.Home3D.ask(); return; } } // ami már ott van: kijelöli, törölhető, húzható
    if (hit && hit.kind === 'nyilas' && ET.OPENINGS[gear] && !fresh.from && (q = touched(x, y))) { fresh.last = q.id; fresh.quiet = false; fresh.say = null; root.Home3D.ask(); return; }
    putNew({ plan: planNew(x - b.left, y - b.top) });
  }
  function newText() {
    if (fresh.say) return fresh.say.t; if (gear === ZONE) return fresh.from ? 'Most a szemközti sarkára koppints.' : ET.zoneById(api.home(), fresh.last) ? 'Húzható, törölhető; vagy koppints a következő sarkára.' : 'Koppints a padlón az egyik sarkára, azután a szemköztire.';
    var op = ET.OPENINGS[gear], K = !op && ET.FITTINGS[api.chosen(gear).kind];
    if (op) return fresh.from ? 'Most a másik szélére koppints.' : opened(fresh.last) ? 'Húzható, törölhető; vagy koppints a következő helyére.' : api.sizeOf(gear) ? 'Koppints a falra, ahová kerül.' : 'Koppints a falon az egyik szélére, azután a másikra.';
    return fresh.last ? 'Húzható, törölhető; vagy koppints a következő helyére.' : K.ceil ? 'Koppints a falra, vagy a padlóra: fölé, a mennyezetre kerül.' : 'Koppints a falra, ahová kerül.';
  }
  function newBar() {
    function b(k, v, on, t, n) { return '<button type="button" role="radio" data-' + k + '="' + v + '"' + (n ? ' data-n="' + n + '"' : '') + ' aria-checked="' + on + '">' + t + '</button>'; } var l = api.kinds(gear);
    return '<div class="h3-gear" role="radiogroup" aria-label="Mit teszel le">' + api.tools().map(function (t) { return b('gear', t.id, t.id === gear, api.icon(t.icon) + '<span>' + t.name + '</span>'); }).join('') + '</div>' + (l.length < 2 ? '' : '<div class="h3-gear h3-sort" role="radiogroup" aria-label="Fajta">' + l.map(function (x) { return b('sort', x.v, x.on, x.t, x.n); }).join('') + '</div>');
  }
  /* ---- Fal, szoba, belmagasság ---- shell: null, vagy { pick: { room, wall: a kijelölt fal, vagy null: az egész szoba } }. Tollal azonnal húzható, ujjal, egérrel előbb koppintással kijelölve; máshol az ujj forgat */
  var shell = null;
  function shaping(on) { if (on) { adding(false); drawing(false); } shell = on ? { pick: null } : null; stop(); if (on) { api.close(); root.Home3D.follow(null); } root.Home3D.ask(); }
  function pickedShell(v) { var p = shell && shell.pick, r = p && shapeOf(v.model, p.room), s = r && p.wall && sideOf(v.model, p.room, p.wall); if (p && (!r || p.wall && !s)) { shell.pick = null; return null; } return p && { r: r, s: s || null }; }
  function topOf(q) { return wallPoint(q.s, lengthOf(q.s) / 2, q.s.item.height); } // a belmagasság fogópontja: a kijelölt fal felső élének közepe
  // Mi van az ujj alatt: { part, room, wall, at: a pont }, vagy null. Az ajtó, a szerelvény most nem számít
  function shellAt(x, y, reach) {
    var v = root.Home3D.view(), b = canvas().getBoundingClientRect(), q = v && pickedShell(v), f, p; if (!v) return null;
    if (q && q.s) { p = topOf(q); if (gap(v.camera, p, x - b.left, y - b.top) <= reach) return { part: 'magas', room: shell.pick.room, wall: shell.pick.wall, at: { x: p[0], y: p[1], z: p[2] } }; }
    f = ET.home3dFace(v.model, v.camera, x - b.left, y - b.top); if (f.t === Infinity || !f.room) return null; p = add(f.ray.o, f.ray.d, f.t); return { part: f.wall ? 'fal' : 'szoba', room: f.room, wall: f.wall || null, at: { x: p[0], y: p[1], z: p[2] } };
  }
  function shellName() { var h = api.home(), r = h.rooms.filter(function (x) { return x.id === shell.pick.room; })[0]; return ET.roomLabel(h.rooms, r) + (shell.pick.wall ? ', ' + (r.walls.map(function (w) { return w.id; }).indexOf(shell.pick.wall) + 1) + '. fal' : ''); }
  function shellText() { return !shell.pick ? 'Koppints egy falra vagy egy szoba padlójára, azután húzd.' : shellName() + (shell.pick.wall ? ': húzd a falat, vagy a felső pontjánál a belmagasságot.' : ': a padlójánál fogva húzd odébb.'); }
  function shellRing(v) {
    var q = pickedShell(v), l; if (!q) return ''; if (q.s) { l = lengthOf(q.s); l = [wallPoint(q.s, 0, 0), wallPoint(q.s, l, 0), wallPoint(q.s, l, q.s.item.height), wallPoint(q.s, 0, q.s.item.height)]; } else l = q.r.shape.corners.map(function (c) { return [q.r.x + c.x, q.r.y + c.y, 0]; });
    l = l.map(function (p) { return ET.home3dSpot(v.camera, p); }); return l.every(Boolean) ? 'M' + l.map(function (p) { return one(p[0]) + ' ' + one(p[1]); }).join('L') + 'Z' : '';
  }
  function shellTip(h) {
    var r = h.res; return '<i>' + esc(shellName()) + '</i>' + (r ? r.say.map(function (q) { return '<span>' + q[0] + ' <b>' + metres(q[1]) + '</b></span>'; }).join('') + (r.area ? '<span><b>' + (r.area / 1e6).toFixed(2).replace('.', ',') + ' m²</b></span>' : '') : '') + (h.why ? '<em>' + esc(h.why) + '</em>' : '');
  }
  function checkDraw() { if (draw && draw.hub && !ET.fittingById(api.home(), draw.hub)) draw.hub = null; if (draw && draw.a && !ET.fittingById(api.home(), draw.a)) { draw.a = null; draw.runs = []; draw.back = []; draw.vias = null; } }
  function drawTap(x, y, pen) {
    var own = !draw.a && !endAt(x, y, 22) && under(x, y); if (own && own.kind === 'cso') { draw.last = own.id; draw.say = null; root.Home3D.follow(own.id); root.Home3D.ask(); return; } // egy kész cső: kijelöli, átvezethető, törölhető
    var v = root.Home3D.view(), b = canvas().getBoundingClientRect(), home = api.home(), hit = v && ET.home3dPick(v.model, v.camera, x - b.left, y - b.top, { hidden: NONE, radius: draw.a ? 16 : 22 }), f, to, r, q, H, std, w; if (!v) return; draw.say = null; checkDraw(); function bad(t) { draw.say = { t: t, bad: true }; root.Home3D.ask(); }
    f = hit && hit.kind === 'szerelveny' ? ET.fittingById(home, hit.id) : null;
    if (!draw.a && f && (q = ET.nextStart(home, draw.hub, f.id))) draw.a = q; // a dobozból tovább, visszalépés nélkül
    if (!draw.a) { if (!f) return bad(draw.hub ? 'Szerelvényre koppints. Ha a cső más úton menjen, előbb a kezdőpontjára, azután a falra.' : 'Előbb arra a szerelvényre koppints, ahonnan a cső indul.'); draw.a = f.id; root.Home3D.follow(null); root.Home3D.ask(); return; }
    if (f && f.id === draw.a) { if (draw.back.length) return bad('Ide nem érkezhet: innen indult a cső.'); draw.a = null; root.Home3D.ask(); return; }
    if (!f && onDraft(x, y, pen ? 14 : 20)) { { var hb = canvas().getBoundingClientRect(); draw.hot = [x - hb.left, y - hb.top]; } draw.say = { t: 'Ez a félkész cső. Visszafelé húzva rövidül, a Törlés eldobja.' }; root.Home3D.ask(); return; } // koppintva nem kap új töréspontot
    if (!f && draw.pen && !pen) { draw.hot = false; draw.say = { t: 'Tollal koppints a falra, vagy húzd végig. Az ujj és a tenyér itt nem rajzol.' }; root.Home3D.ask(); return; }
    if (f) to = f;
    else if (hit && hit.kind === 'fal' && hit.wall && hit.at !== null) {
      H = home.rooms.filter(function (x) { return x.id === hit.room; })[0].height; std = H === null ? null : H - ET.pipeBelow(home); q = Math.round(hit.height / ET.DRAW_GRID) * ET.DRAW_GRID; if (std !== null && Math.abs(q - std) <= 150) q = std;
      w = draw.runs.length && draw.runs[draw.runs.length - 1]; w = w && w.on === 'fal' ? w.pts[w.pts.length - 1] : null; w = w && w.wall === hit.wall ? w : null; if (w && Math.abs(q - w.height) <= 150) q = w.height; // pár centis lépcső ne maradjon
      to = { on: 'fal', room: hit.room, wall: hit.wall, at: w && Math.abs(hit.at - w.at) <= 150 ? w.at : Math.round(hit.at / 10) * 10, height: H === null ? q : Math.min(q, H) };
    } else if (hit && hit.kind === 'padlo' && hit.room) { q = ET.aimPipe(home, v.model.lay, 'aljzat', { x: hit.x, y: hit.y }, { snap: api.snap(), tol: 10 * v.camera.mm, reach: 500, near: [] }); to = q && Object.assign({ on: 'aljzat' }, q.place); }
    if (!to) return bad('Falra, padlóra vagy szerelvényre koppints.');
    r = ET.home3dStep(home, { a: draw.a, runs: draw.runs }, to, { below: ET.pipeBelow(home), straight: api.floor() === 'egyenes', lay: v.model.lay }); if (r.text) return bad(r.text); if (!r.runs) return;
    r.runs = clean(r.end ? f.id : null, r.runs, v.model.lay); if (!r.end) { setDraft(r.runs); root.Home3D.ask(); return; }
    q = putPipe(draw.a, f.id, r.runs); if (q) return bad(q); root.Home3D.ask();
  }
  function drawBack() { if (!draw) return; var w = draw.back.pop(); draw.say = null; draw.hot = false; if (w) { draw.runs = w.runs; draw.vias = w.vias; } else if (draw.a) draw.a = null; root.Home3D.ask(); }
  function drawText() {
    var c = !draw.a && lastPipe(); if (draw.say) return draw.say.t;
    if (c) return (c.size ? c.size + '-es cső, ' : 'Cső, ') + metres(lenOf(api.home(), c)) + '. ' + (draw.hub ? 'Tovább innen: ' + ET.fittingName(ET.fittingById(api.home(), draw.hub)) + '.' : 'Másfelé menjen? Húzd végig tollal az útját, vagy húzd arrébb a köröknél.');
    if (!draw.a) return 'Egy szerelvénytől a másikig húzd végig, merre menjen a cső. Koppintva is összeköthetők.';
    if (draft()) return 'Félkész cső. Eddig ' + metres(lenOf(api.home(), { a: draw.a, b: null, runs: draw.runs })) + '. Vezesd egy szerelvényig, addig nem kerül a tervbe.';
    return 'Innen: ' + nameOf(draw.a) + '. ' + 'Húzd tovább, vagy koppints a falra, ha arra menjen, és a végén a szerelvényre.';
  }
  function tap(x, y, pen) {
    if (wires) { putWire([[x, y]]); return; }
    if (shell) { var w = shellAt(x, y, 0); shell.pick = w && { room: w.room, wall: w.wall }; root.Home3D.ask(); return; }
    if (fresh) { newTap(x, y); return; } if (draw) { drawTap(x, y, pen); return; } var sign = canvas() && root.HomeCircuits.marked(canvas().closest('.h3-view'), x, y), hit = sign ? { kind: 'szerelveny', id: sign.id, room: sign.room } : touched(x, y); api.ready(); root.Home3D.follow(hit && hit.kind === 'cso' ? hit.id : null); if (hit) api.open(hit.id, hit.room, hit.kind); else api.close(); root.Home3D.ask();
  }

  function pairText(p, live) {
    return !p ? '' : live ? 'Az összekötés megszűnik' : 'Az összekötés megszűnt, a túloldali ajtó a helyén maradt (' + ET.roomLabel(api.home().rooms, p.room) + ').';
  }

  // ---- A kép fölött: a kijelölés, a távolságok és a kis menü ---- csak azt írja át, ami változott
  function set(e, k, v) { if (e['h3' + k] === v) return; e['h3' + k] = v; if (k === 'html') e.innerHTML = v; else if (k === 'hidden') e.style.display = v ? 'none' : ''; else if (k === 'move') e.style.transform = v; else e.setAttribute(k, v); }
  function layer(host) {
    if (drawn.host === host) return drawn; drawn = { host: host, svg: document.createElementNS(NS, 'svg'), tip: document.createElement('div'), menu: document.createElement('div') };
    ['plan0', 'plan', 'trail', 'traceHalo', 'traceSolid', 'traceProposed', 'knobs', 'aid', 'snap', 'halo', 'ring'].forEach(function (c) { var p = drawn[c] = document.createElementNS(NS, 'path'); p.setAttribute('class', 'h3-' + c); drawn.svg.appendChild(p); });
    drawn.grips = {}; ['bal', 'jobb', 'teteje', 'alja'].forEach(function (k) {
      var g = drawn.grips[k] = document.createElementNS(NS, 'g'); g.setAttribute('class', 'h3-grip'); g.setAttribute('data-part', k); g.innerHTML = '<path class="lead"/><g><circle r="' + KNOB + '"/><path d="M-6.5 0H6.5M-3 -3.5L-6.5 0L-3 3.5M3 -3.5L6.5 0L3 3.5"/></g>'; drawn.svg.appendChild(g);
    });
    drawn.svg.setAttribute('class', 'h3-ink'); drawn.svg.setAttribute('aria-hidden', 'true'); drawn.tip.className = 'h3-tip'; drawn.menu.className = 'hd-menu'; drawn.menu.setAttribute('role', 'group'); drawn.menu.setAttribute('aria-label', 'A kijelölt elem műveletei');
    drawn.menu.addEventListener('click', ownMenu);
    drawn.draw = document.createElement('div'); drawn.draw.className = 'h3-draw h3-new h3-line'; drawn.draw.innerHTML = '<p role="status"></p><button type="button" class="btn" data-h3d="back">Vissza</button><button type="button" class="btn" data-h3d="other">Másik út</button><button type="button" class="btn" data-h3d="info">Adatok</button><button type="button" class="btn danger" data-h3d="del">Törlés</button><button type="button" class="btn primary" data-h3d="end">Kész</button><button type="button" class="btn danger" data-h3d="drop">Elvetés</button>';
    drawn.draw.addEventListener('click', function (e) { var b = e.target.closest('[data-h3d]'); if (!b) return; if (b.getAttribute('data-h3d') === 'back') drawBack(); else if (b.getAttribute('data-h3d') === 'drop') dropDraft(); else if (b.getAttribute('data-h3d') === 'other') swap(); else if (b.getAttribute('data-h3d') === 'end') { draw.last = null; drawing(false); } else ownMenu(e); });
    drawn.wire = document.createElement('div'); drawn.wire.className = 'h3-draw h3-wire'; drawn.wire.innerHTML = '<p role="status"></p><button type="button" class="btn danger" data-h3d="drop">Törlés</button><button type="button" class="btn hv-x" data-h3d="shut" aria-label="Bezárás"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button><button type="button" class="btn" data-h3d="gap">Cső ide</button><button type="button" class="btn primary" data-h3d="end">Kész</button><div class="hv-box"></div>';
    drawn.wire.addEventListener('click', function (e) { var k = e.target.closest('[data-act="hvcore"]'), b; if (k) { e.stopPropagation(); root.HomePull.choose(k.getAttribute('data-v')); root.Home3D.ask(); return; } if ((k = e.target.closest('[data-act="hvway"]'))) { e.stopPropagation(); root.HomePull.way(k.getAttribute('data-v')); root.Home3D.ask(); return; } b = e.target.closest('[data-h3d]'); if (!b) return; if (b.getAttribute('data-h3d') === 'drop') root.HomePull.drop(); else if (b.getAttribute('data-h3d') === 'gap') root.HomePull.bridge(); else wiring(false); });
    drawn.shell = document.createElement('div'); drawn.shell.className = 'h3-draw h3-new h3-shell'; drawn.shell.innerHTML = '<p role="status"></p><button type="button" class="btn" data-h3d="size">Méretek</button><button type="button" class="btn primary" data-h3d="end">Kész</button>';
    drawn.shell.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || !shell) return; if (b.getAttribute('data-h3d') === 'end') shaping(false); else if (shell.pick) api.openRoom(shell.pick.room); });
    drawn.fresh = document.createElement('div'); drawn.fresh.className = 'h3-draw h3-new'; drawn.fresh.innerHTML = '<p role="status"></p><button type="button" class="btn primary" data-h3d="end">Kész</button><div class="h3-gears"></div>';
    drawn.fresh.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !fresh) return; if (b.hasAttribute('data-h3d')) { adding(false); return; } fresh.say = null; fresh.from = null;
      if (b.hasAttribute('data-gear')) { gear = b.getAttribute('data-gear'); fresh.last = null; } else api.setKind(gear, b.getAttribute('data-sort'), b.getAttribute('data-n')); root.Home3D.ask();
    });
    drawn.trace = document.createElement('div'); drawn.trace.className = 'h3-draw h3-trace-bar';
    drawn.trace.innerHTML = '<label>Érkövetés <select aria-label="Követendő ér"></select></label><p role="status"></p>';
    drawn.trace.querySelector('select').addEventListener('change', function (e) { drawn.traceKey = e.target.value; root.Home3D.ask(); });
    drawn.high = 0;
    [drawn.svg, drawn.menu, drawn.tip].forEach(function (e) { host.appendChild(e); }); [drawn.draw, drawn.fresh, drawn.shell, drawn.wire, drawn.trace].forEach(function (e) { set(e, 'hidden', true); host.closest('.h3-dlg').querySelector('.h3-bar').appendChild(e); }); /* a kép fölött, hogy semmit ne takarjon */ return drawn;
  }
  // A csőre koppintva megjelenő érlista: nem talál ki kötéseket és nem módosítja a tervet.
  function tracePaint(L, v, id, editing) {
    var p = api.plan(), pipe = (p.home.pipes || []).filter(function (c) { return c.id === id; })[0];
    var show = !editing && !!pipe, select = L.trace.querySelector('select'), say = L.trace.querySelector('p'), R, q, text, res, geom, projection;
    if (L.traceId !== id) { L.traceId = id; L.traceKey = ''; L.traceR = null; }
    if (show) {
      R = root.HomeCircuits.calc(p); // a módosítás és a visszavonás is új eredményt ad
      if (L.traceR !== R) {
        L.traceR = R; q = ET.pipeCores(p, pipe, R);
        if (!q.list.some(function (x) { return x.key === L.traceKey; })) L.traceKey = '';
        select.innerHTML = '<option value="">Nincs kiemelés</option>' + q.list.map(function (x, i) {
          var c = x.circuit && R.by[x.circuit], t = (c ? c.no + '. kör' + (c.name ? ' – ' + c.name : '') + ' · ' : '') + (ET.CORE_ROLES[x.role] || 'Ismeretlen ér') + ' · ' + ET.csText(x.cs) + ' · ' + (i + 1) + '. ér';
          return '<option value="' + esc(x.key) + '">' + esc(t) + '</option>';
        }).join(''); select.disabled = !q.list.length; select.value = L.traceKey; L.traceGuess = q.guess; L.traceCount = q.list.length; L.traceResult = null; L.traceComputedKey = null;
      }
      show = L.traceCount > 0;
      if (!L.traceKey) text = L.traceCount ? (L.traceGuess ? 'Javasolt erek. ' : '') + 'Válassz egy eret.' : 'Ehhez a csőhöz nincs megadott vagy javasolt ér.';
      else {
        if (L.traceComputedKey !== L.traceKey || !L.traceResult) { L.traceComputedKey = L.traceKey; L.traceResult = ET.traceBoxWire(p, id, L.traceKey, R); L.traceModel = null; }
        res = L.traceResult;
        if (L.traceModel !== v.model) { L.traceModel = v.model; L.traceGeom = ET.home3dTraceParts(v.model, res); }
        geom = L.traceGeom; projection = ET.home3dTraceProjection(geom.parts, v.camera, v.hidden);
        var pipes = new Set(res.segments.map(function (s) { return s.pipe; })), proposed = res.segments.some(function (s) { return s.proposed || s.guess; }) || res.transitions.some(function (s) { return s.proposed; });
        var issues = res.issues.map(function (e) { return e.text; }).filter(Boolean), filtered = geom.parts.some(function (d) { return v.hidden && v.hidden[d.on]; });
        text = pipes.size + ' cső · ér nyomvonala a cső középvonalán.' + (proposed ? ' Szaggatott: javasolt, nem igazolt.' : '') + (geom.missing.length ? ' ' + geom.missing.length + ' cső nem látható ebben a nézetben.' : '') + (filtered ? ' A felületszűrés elrejt egyes szakaszokat.' : '') + (issues.length ? ' ' + issues.join(' ') : '');
      }
      if (say.textContent !== text) say.textContent = text;
    }
    set(L.trace, 'hidden', !show);
    projection = projection || { solid: '', proposed: '' };
    set(L.traceHalo, 'd', projection.solid + projection.proposed); set(L.traceSolid, 'd', projection.solid); set(L.traceProposed, 'd', projection.proposed);
  }
  function one(v) { return v.toFixed(1); }
  function line(cam, a, b) { var p = ET.home3dSpot(cam, a), q = ET.home3dSpot(cam, b); return p && q ? 'M' + one(p[0]) + ' ' + one(p[1]) + 'L' + one(q[0]) + ' ' + one(q[1]) : ''; }
  function ringOf(o) {
    if (o.r < 9) { var x = o.mid[0], y = o.mid[1]; return 'M' + one(x - 15) + ' ' + one(y) + 'a15 15 0 1 0 30 0a15 15 0 1 0 -30 0Z'; }
    return 'M' + o.hull.map(function (p) { var d = Math.hypot(p[0] - o.mid[0], p[1] - o.mid[1]) || 1; return one(p[0] + (p[0] - o.mid[0]) / d * 5) + ' ' + one(p[1] + (p[1] - o.mid[1]) / d * 5); }).join('L') + 'Z';
  }
  // A nyílás hibája a saját vagy a túloldali szobájában
  function badOpening(q) { return ET.openingIssues(q.room, q.o).concat(q.twin ? ET.openingIssues(q.twin.room, q.twin.opening) : []).filter(function (e) { return e.level === 'error'; })[0] || null; }
  function badOf(home, f) { return ET.fittingIssues(home, f).filter(function (e) { return e.level === 'error'; })[0] || null; }
  function guides(v, h) {
    if (h.g.kind === 'hely') return ['', ''];
    var r = h.res, to = r.to, p = [r.x, r.y, r.z], s = to.on === 'fal' && sideOf(v.model, to.room, to.wall), aid = '', snap = '', q;
    if (h.g.op) { // a fal két végéig, vagy a húzott élig a padlótól
      if ((q = openingOf(v.model, h.home || h.base, h.id))) aid = h.part === 'teteje' || h.part === 'alja' ? line(v.camera, wallPoint(q.s, q.o.left + q.o.width / 2, 0), wallPoint(q.s, q.o.left + q.o.width / 2, r.z)) : line(v.camera, wallPoint(q.s, 0, r.z), wallPoint(q.s, q.o.left, r.z)) + line(v.camera, wallPoint(q.s, q.o.left + q.o.width, r.z), wallPoint(q.s, lengthOf(q.s), r.z)); return [aid, ''];
    }
    if (s) aid = line(v.camera, wallPoint(s, 0, r.z), wallPoint(s, lengthOf(s), r.z)) + line(v.camera, p, [r.x, r.y, 0]);
    else if ((q = shapeOf(v.model, to.room))) [{ x: 0, y: to.y }, { x: to.x, y: 0 }].forEach(function (c) { var a = ET.fittingPlace(q.src, { on: 'mennyezet', x: c.x, y: c.y }); aid += line(v.camera, p, [a.x, a.y, r.z]); });
    if (q && !s && r.mid) ['x', 'y'].forEach(function (c) { // a középvonal, faltól falig
      var k = c === 'x' ? 'y' : 'x', b = r.mid[c] && ET.spanAt(ET.roomShape(q.room), to, k); if (!b) return; var e = [b.lo, b.hi].map(function (u) { var z = { on: 'mennyezet' }; z[c] = to[c]; z[k] = u; var a = ET.fittingPlace(q.src, z); return [a.x, a.y, r.z]; }); snap += line(v.camera, e[0], e[1]);
    });
    r.snap.forEach(function (f) { var row = v.model.fittings.filter(function (x) { return x.id === f.id; })[0]; if (row) snap += line(v.camera, p, [row.x, row.y, row.z]); }); return [aid, snap];
  }
  // Nyílásnál elöl, amit húznak; a hiányzó méret „?”
  function tubeTip(h, bad) {
    var r = h.res; return (r && r.wall && !h.why ? '<i>' + esc(r.wall) + '</i>' : '') + (r && r.onto && !h.why ? '<i>' + { fal: 'A falba', aljzat: 'Az aljzatba', fodem: 'A födémbe' }[r.onto] + ' kerül</i>' : '') + (r ? r.say : []).map(function (q) { return '<span>' + q[0] + ' <b>' + (/^(padló|menny)/.test(q[0]) ? cm(q[1]) : metres(q[1])) + '</b></span>'; }).join('') + (r ? '<span>cső <b>' + metres(Math.round(r.len / 10) * 10) + '</b></span>' : '') + (h.why || bad ? '<em>' + esc(h.why || upper(bad.text)) + '</em>' : '');
  }
  // A kijelölt cső megfogható közepe: a leghosszabb része a képen, a rajzolt helyén
  function tubeOutline(v, id) {
    var best = null, k = ET.tubeScale(v.camera); v.model.pipes.forEach(function (g, i) {
      if (g.pipe !== id) return; var L = v.model.lanes[i], e = [g.from, g.to].map(function (p) { return ET.home3dSpot(v.camera, [p.x, p.y, p.z].map(function (u, j) { return u + (L ? L.p[j] + L.v[j] * k : 0); })); }), l; if (!e[0] || !e[1]) return;
      l = Math.hypot(e[0][0] - e[1][0], e[0][1] - e[1][1]); if (!best || l > best.l) best = { l: l, x: (e[0][0] + e[1][0]) / 2, y: (e[0][1] + e[1][1]) / 2 };
    }); return best && { mid: [best.x, best.y], r: 6, hull: [[best.x - 6, best.y - 6], [best.x + 6, best.y - 6], [best.x + 6, best.y + 6], [best.x - 6, best.y + 6]] };
  }
  function planned(v) {
    if (!draw || !draw.a) return ''; var s = ET.pipeShape(api.home(), { a: draw.a, b: null, runs: draw.runs }, v.model.lay); return s.legs.filter(function (g) { return g.from.z !== null && g.to.z !== null; }).map(function (g) { return line(v.camera, [g.from.x, g.from.y, g.from.z], [g.to.x, g.to.y, g.to.z]); }).join('');
  }
  // A kijelölt cső hosszabb szakaszainak közepén kör: ott fogható és húzható
  function knobSpots(v, id) {
    return v.model.pipes.map(function (g, i) {
      if (g.pipe !== id || Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y) < 300) return null; var L = v.model.lanes[i], k = ET.tubeScale(v.camera), q = ET.home3dSpot(v.camera, ['x', 'y', 'z'].map(function (a, j) { return (g.from[a] + g.to[a]) / 2 + (L ? L.p[j] + L.v[j] * k : 0); })); return q && { x: q[0], y: q[1] };
    }).filter(Boolean);
  }
  function knob(x, y) { return 'M' + one(x - 9) + ' ' + one(y) + 'a9 9 0 1 0 18 0a9 9 0 1 0 -18 0Z'; }
  function knobsOf(v, id) { return knobSpots(v, id).map(function (q) { return knob(q.x, q.y); }).join(''); }
  function openingTip(h, bad) {
    var home = h.home || h.base, to = h.res.to, o = null, room, list, p = h.part, n; home.rooms.forEach(function (r) { r.openings.forEach(function (x) { if (x.id === h.id) { o = x; room = r; } }); }); n = room.walls.map(function (w) { return w.id; }).indexOf(o.wall);
    list = [['bal', o.left], ['jobb', room.walls[n].len - o.left - o.width]]; if (p === 'bal' || p === 'jobb') list.unshift(['szélesség', o.width]); if (p === 'teteje') list = [['magasság', known(o.height)]]; if (p === 'alja') list = [['parapet', known(o.sill)], ['magasság', known(o.height)]];
    return (to.wall !== h.g.from.wall ? '<i>' + esc(ET.roomLabel(home.rooms, room)) + ', ' + (n + 1) + '. fal</i>' : '') + list.map(function (q) { return '<span>' + q[0] + ' <b>' + (q[1] === null ? '?' : metres(q[1])) + '</b></span>'; }).join('') + (h.pair ? '<i>' + esc(h.pair) + '</i>' : '') + (h.res.why || bad ? '<em>' + esc(h.res.why || upper(bad.text)) + '</em>' : '');
  }
  function zoneTip(h) {
    if (h.why) return '<em>' + esc(h.why) + '</em>'; var b = h.fresh ? h.res && h.res.box : h.res.to, it = b && itemIn(root.Home3D.view().model, h.fresh ? h.res.to.room : h.g.row.room), R; if (!b) return '<span>Húzd a szemközti sarokig</span>';
    if (h.fresh) return '<span><b>' + metres(b.x1 - b.x0) + ' × ' + metres(b.y1 - b.y0) + '</b></span>'; R = ET.zoneRoom(it); return '<span>bal faltól <b>' + metres(b.x0 - R.x0) + '</b></span><span>felső faltól <b>' + metres(b.y0 - R.y0) + '</b></span>';
  }
  function tipHTML(h, bad) {
    if (h.shell) return shellTip(h); if (h.g.kind === 'hely') return zoneTip(h);
    if (h.fresh && (h.why || !h.home)) return h.why ? '<em>' + esc(h.why) + '</em>' : '<span>bal saroktól <b>' + metres(h.res.to.at) + '</b></span>';
    if (h.fresh && h.g.op) return openingTip({ g: h.g, part: 'bal', home: h.home, id: NEW, res: { to: h.res.to } }, bad);
    if (h.g.op) return openingTip(h, bad); var to = h.res.to, r = h.home || h.base, room = r.rooms.filter(function (x) { return x.id === to.room; })[0], from = h.g.from, moved = to.room !== from.room || to.on !== from.on || to.wall !== from.wall;
    var mid = h.res.mid || {}, note = h.res.door ? '<span><b>' + metres(h.res.door) + '</b> az ajtótól</span>' : mid.x || mid.y ? '<span><b>' + (mid.x && mid.y ? 'a helyiség közepén' : 'a középvonalon') + '</b></span>' : '';
    return (moved ? '<i>' + esc(ET.roomLabel(r.rooms, room)) + (to.on === 'fal' ? ', ' + (room.walls.map(function (w) { return w.id; }).indexOf(to.wall) + 1) + '. fal' : ', mennyezet') + '</i>' : '') +
      note + ET.home3dSpans(r, to).map(function (q) { return '<span>' + q[0] + ' <b>' + (q[1] === null ? '?' : q[0] === 'padlótól' ? String(q[1] / 10).replace('.', ',') + ' cm' : metres(q[1])) + '</b></span>'; }).join('') + (bad ? '<em>' + esc(upper(bad.text)) + '</em>' : '');
  }
  // Letétel és csőrajzolás közben a kijelölt elem kis menüje; máskor a home-ui.js-é
  var OWN = '<button type="button" data-h3d="info"><span>Adatok</span></button><button type="button" class="danger" data-h3d="del"><span>Törlés</span></button>';
  var DROP = '<button type="button" class="danger" data-h3d="drop"><span>Törlés</span></button>';
  function ownMenu(e) {
    if (e.target.closest('[data-h3d="drop"]')) { e.stopPropagation(); dropDraft(); return; }
    var b = e.target.closest('[data-h3d]'), id = fresh ? fresh.last : draw && draw.last, f = id && ET.fittingById(api.home(), id), r; if (!b || !id) return; e.stopPropagation();
    if (b.getAttribute('data-h3d') === 'info') { if (fresh) { r = opened(id); adding(false); api.open(id, f ? f.room : r && r.id, f ? 'szerelveny' : r ? 'nyilas' : 'hely'); } else drawing(false); return; }
    if (fresh) { fresh.last = null; fresh.say = null; } else { draw.last = null; draw.say = null; root.Home3D.follow(null); } api.remove(id); root.Home3D.ask();
  }
  function paint(v, busy) {
    var host = document.querySelector('.h3-over'); if (!host) return; var L = layer(host), h = held && held.on && !held.stroke && (held.res || held.why) ? held : null, id = h ? h.id : wires ? root.HomePull.start() : draw ? draw.a || lastPipe() && draw.last || draw.hub : fresh ? (ET.fittingById(api.home(), fresh.last) || ET.zoneById(api.home(), fresh.last) || !fresh.from && opened(fresh.last)) && fresh.last : shell ? null : api.picked(), tube = !!id && v.model.pipes.some(function (g) { return g.pipe === id; }), o = id && (tube ? tubeOutline(v, id) : ET.home3dOutline(v.model, v.camera, id)), W = v.camera.w, H = v.camera.h, home = h ? h.home || h.base || api.home() : id && api.home(), f = id && ET.fittingById(home, id), op = o && !f && openingOf(v.model, home, id), bad = tube ? h && h.res && ET.pipeIssues(home, h.res.pipe, v.model.lay).filter(function (e) { return e.level === 'error'; })[0] || null : f ? badOf(home, f) : op ? badOpening(op) : null, grips = op && !fresh ? ET.home3dGrips(v.model, home, v.camera, id) : [], hard, g, d, x, y, s, html, at;
    set(L.draw, 'hidden', !draw); if (draw) { checkDraw(); d = drawText(); if (L.draw.firstChild.textContent !== d) L.draw.firstChild.textContent = d; L.draw.classList.toggle('bad', !!(draw.say && draw.say.bad)); x = !draw.a && lastPipe(); set(L.draw.children[1], 'hidden', !draw.a); set(L.draw.children[3], 'hidden', !x); set(L.draw.children[4], 'hidden', !x); set(L.draw.children[5], 'hidden', draft()); set(L.draw.children[6], 'hidden', !draft()); d = x && JSON.stringify([x.id, x.runs]); if (L.way !== d) { L.way = d; L.other = !!x && !!ET.pipeOther(api.home(), x.id); } set(L.draw.children[2], 'hidden', !x || !L.other); } d = planned(v); set(L.plan0, 'd', d); set(L.plan, 'd', d); d = held && held.on && held.stroke ? 'M' + held.stroke.map(function (p) { return one(p[0] - held.box.left) + ' ' + one(p[1] - held.box.top); }).join('L') : ''; set(L.trail, 'd', d); d = !held && draftLegs(v).pop(); set(L.knobs, 'd', d ? knob(d[1][0], d[1][1]) : tube && !held ? knobsOf(v, id) : '');
    set(L.fresh, 'hidden', !fresh); if (fresh) { d = newText(); if (L.fresh.firstChild.textContent !== d) L.fresh.firstChild.textContent = d; L.fresh.classList.toggle('bad', !!(fresh.say && fresh.say.bad)); d = newBar(); if (L.bar !== d) { x = L.fresh.querySelector('.h3-gear'); x = x ? x.scrollLeft : 0; L.bar = L.fresh.lastChild.innerHTML = d; L.fresh.querySelector('.h3-gear').scrollLeft = x; } }
    set(L.wire, 'hidden', !wires); if (wires) { d = root.HomePull.text(); if (L.wire.firstChild.textContent !== d) L.wire.firstChild.textContent = d; L.wire.classList.toggle('bad', root.HomePull.bad()); set(L.wire.children[1], 'hidden', !root.HomePull.picked()); set(L.wire.children[3], 'hidden', !root.HomePull.gap()); d = root.HomePull.kinds(); if (L.cores !== d) L.cores = L.wire.lastChild.innerHTML = d; }
    set(L.shell, 'hidden', !shell); if (shell) { x = pickedShell(v); d = shellText(); if (L.shell.firstChild.textContent !== d) L.shell.firstChild.textContent = d; L.shell.children[1].disabled = !x; if (x && x.s && (!h || h.part)) { x = ET.home3dSpot(v.camera, topOf(x)); if (x) grips = [{ part: 'teteje', x: x[0], y: x[1], px: x[0], py: x[1], turn: 90 }]; } }
    tracePaint(L, v, api.picked(), !!(draw || wires || fresh || shell));
    if (L.high !== (d = L.draw.offsetHeight + L.fresh.offsetHeight + L.shell.offsetHeight + L.wire.offsetHeight + L.trace.offsetHeight)) { L.high = d; root.Home3D.ask(); } // a sávtól a kép más méretű lett: újra kell rajzolni
    set(L.svg, 'class', 'h3-ink' + (bad ? ' bad' : '')); d = o && draw && tube ? !draw.a && draw.hub && (x = ET.home3dOutline(v.model, v.camera, draw.hub)) ? ringOf(x) : '' : o ? ringOf(o) : shell ? shellRing(v) : ''; set(L.halo, 'd', d); set(L.ring, 'd', d); g = h && !h.tube && !h.shell && !(h.fresh && !h.home) ? guides(v, h) : ['', '']; if (h && h.fresh && h.home && h.res.to.on === 'mennyezet') g[0] += line(v.camera, [h.res.x, h.res.y, 0], [h.res.x, h.res.y, h.res.z]);
    if (fresh && (d = fresh.from || h && h.fresh && !h.home && h.first) && (d = [d, sideOf(v.model, d.room, d.wall)])[1]) g[0] += line(v.camera, wallPoint(d[1], d[0].at, 0), wallPoint(d[1], d[0].at, d[1].item.height));
    if (fresh && gear === ZONE && (d = fresh.from || h && h.first)) g[0] += line(v.camera, [d.x - 150, d.y, 0], [d.x + 150, d.y, 0]) + line(v.camera, [d.x, d.y - 150, 0], [d.x, d.y + 150, 0]); set(L.aid, 'd', g[0]); set(L.snap, 'd', g[1]);
    Object.keys(L.grips).forEach(function (k) { // húzás közben csak a húzott él pontja, a valódi helyén
      var e = L.grips[k], q = (!h || h.part === k) && grips.filter(function (x) { return x.part === k; })[0], a = q && h ? q.px : q && q.x, b = q && h ? q.py : q && q.y; set(e, 'hidden', !q); if (!q) return; set(e, 'class', 'h3-grip' + (h ? ' on' : ''));
      set(e.lastChild, 'transform', 'translate(' + one(a) + ' ' + one(b) + ') rotate(' + one(q.turn) + ')'); set(e.firstChild, 'd', Math.hypot(a - q.px, b - q.py) > 2 ? 'M' + one(a) + ' ' + one(b) + 'L' + one(q.px) + ' ' + one(q.py) : '');
    });
    set(L.tip, 'hidden', !h);
    if (h) {
      html = h.tube ? tubeTip(h, bad) : tipHTML(h, bad); if (L.tip.h3html !== html) { set(L.tip, 'html', html); L.tipSize = [L.tip.offsetWidth, L.tip.offsetHeight]; } s = L.tipSize;
      x = h.px - h.box.left; y = Math.min(h.py - h.box.top, o && !h.g.op ? o.mid[1] - o.r : Infinity) - (h.touch ? 52 : 26) - s[1];
      if (y < 8) { y = 8; x += x - s[0] - 60 > 0 ? -(s[0] / 2 + 60) : s[0] / 2 + 60; } // felül nem fér el: az ujj mellé
      x = clamp(x - s[0] / 2, 8, Math.max(8, W - s[0] - 8)); set(L.tip, 'move', 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)');
    }
    if (draft() && draw.hot) { d = draw.hot; o = { mid: d, r: 24, hull: [[d[0] - 24, d[1] - 24], [d[0] + 24, d[1] + 24]] }; } // a koppintás mellett, hogy a következő koppintás ne a Törlésre essen
    html = !o || held || busy || wires ? '' : draw ? draft() && draw.hot ? DROP : '' /* a kész cső gombjai a sávban vannak, hogy a képen ne takarjanak pontot */ : fresh ? fresh.quiet ? '' : OWN : api.menu(); if (html) { set(L.menu, 'hidden', false); if (L.menu.h3html !== html) { set(L.menu, 'html', html); L.menuSize = [L.menu.offsetWidth, L.menu.offsetHeight]; } }
    if (html) {
      s = L.menuSize; d = Math.max(20, o.r + 8); g = [Math.min(o.mid[0] - d, ext(o, 0, Math.min) - 8), Math.min(o.mid[1] - d, ext(o, 1, Math.min) - 8), Math.max(o.mid[0] + d, ext(o, 0, Math.max) + 8), Math.max(o.mid[1] + d, ext(o, 1, Math.max) + 8)];
      at = o.mid[0] > 0 && o.mid[0] < W && o.mid[1] > 0 && o.mid[1] < H && api.besides(s[0], s[1], g, [8, 8, W - 8, H - 8], [g].concat(hard = grips.concat(tube ? knobSpots(v, id) : []).map(function (q) { return [q.x - 24, q.y - 24, q.x + 24, q.y + 24]; })), v.model.fittings.map(function (x) { return [x.x, x.y, x.z]; }).concat(v.model.openings.map(function (x) { var b = x.box; return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2]; })).map(function (p) { var q = ET.home3dSpot(v.camera, p) || [-99, -99], r = op ? 16 : 20; return [[q[0] - r, q[1] - r, q[0] + r, q[1] + r], op ? 60 : 120]; })); // a közeli szerelvényt, másik ajtót se takarja
      if (!at && tube && o.mid[0] > 0 && o.mid[0] < W && o.mid[1] > 0 && o.mid[1] < H) at = api.besides(s[0], s[1], g, [8, 8, W - 8, H - 8], [g], []); // kis képen a körök közt nem fér el
      if (!at && op) at = api.besides(s[0], s[1], g, [8, 8, W - 8, H - 8], hard.concat([[o.mid[0] - 40, o.mid[1] - 40, o.mid[0] + 40, o.mid[1] + 40]]), []); /* a képet kitöltő nyílásnál a pontok és a közepe marad szabadon */ if (at) set(L.menu, 'move', 'translate(' + Math.round(at.x) + 'px,' + Math.round(at.y) + 'px)'); else html = '';
    }
    set(L.menu, 'hidden', !html);
    // új kijelölés vagy más képméret (kinyílt a lap): a kijelölt elem maradjon a képen
    d = id + ' ' + W + ' ' + H; if (h || busy) return; if (o && !tube && seen !== d) { x = clamp(o.mid[0], 48, W - 48) - o.mid[0]; y = clamp(o.mid[1], 48, H - 48) - o.mid[1]; if (Math.abs(x) + Math.abs(y) > 1) root.Home3D.pan(x, y); } seen = d;
  }
  /* A lap kinyílásakor és bezárásakor változik a kép szélessége: a kijelölt elem ilyenkor is ott marad az ujj alatt, ahol volt, hogy rögtön húzható legyen.
     A still a legutóbb kijelölt elem azonosítója, mert a bezáráskor a kijelölés már megszűnhetett. Elfordított készüléknél a kép újra középre kerül */
  function steady() {
    var c = canvas(), v = root.Home3D.view(), id = api.picked() || still, f, q, W, H; still = id; if (!c || !v || !id || held) return; W = c.clientWidth; H = c.clientHeight;
    if (Math.abs(W - v.camera.w) < 2 || W > H !== v.camera.w > v.camera.h && Math.abs(H - v.camera.h) > 60) return; f = v.model.fittings.concat(v.model.zones).filter(function (x) { return x.id === id; })[0] || middle(openingOf(v.model, api.home(), id)); q = f && ET.home3dSpot(v.camera, [f.x, f.y, f.z]);
    if (q && q[0] > 0 && q[0] < v.camera.w && q[1] > 0 && q[1] < v.camera.h) root.Home3D.keep([f.x, f.y, f.z], clamp(q[0], 48, W - 48), clamp(q[1], 48, H - 48));
  }
  function middle(q) { var p = q && edgeAt(q, null).p; return p && { x: p[0], y: p[1], z: p[2] }; }
  function ext(o, i, fn) { return fn.apply(null, o.hull.map(function (p) { return p[i]; })); }

  // Két ujjal koppintva visszavonás, hárommal újra, mint az alaprajzon (js/pen.js); az ujjak apró mozdulata a nézetet sem viszi el
  var look = null; root.Pen.use({
    active: function () { return !!canvas(); }, owns: function (el) { return !!el.closest && !!el.closest('.h3-view canvas'); }, frees: function (el) { return !!el.closest && !!el.closest('.h3-draw, .h3-over .hd-menu'); }, tapStart: function () { look = root.Home3D.look(); },
    tap: function (n) { stop(); if (look) root.Home3D.look(look); api.ready(); if (n === 2 && back()) return; api.step(n === 2); }
  });
  // Visszavonás rajzolás közben: előbb a félkész cső utolsó lépése
  function back() { if (!draft()) return false; stop(); drawBack(); return true; }
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); }); window.addEventListener('blur', function (e) { if (e.target === window) stop(); });
  root.Home3DEdit = {
    // Mi van a kép e pontján a hosszú nyomáshoz: { fit } | { pipe }, vagy null; letétel és félkész cső közben csak a pontosan eltalált szerelvény
    info: function (x, y) { var q = shell || !root.Home3D.view() ? null : under(x, y), f = !q && wires ? endAt(x, y, 22) : null; if (f) return { fit: f.id }; if (!q || q.kind === 'nyilas') return null; if (q.kind === 'cso') return fresh || draw && draw.a ? null : { pipe: q.id }; return fresh && q.off ? null : { fit: q.id }; },
    init: function (helpers) { api = helpers; }, down: down, move: move, up: up, tap: tap, stop: stop, back: back, paint: paint, draw: function (on, id) { if (on !== undefined) drawing(on, id); return !!draw || !!fresh || !!shell || wires; }, add: adding, walls: shaping, wire: wiring, snap: function (flip) { return api.snap(flip); },
    frame: function () { steady(); if (held && held.on && held.dirty && !step()) stop(); },
    escape: function () { if (held) { stop(); return true; } if (wires) { wiring(false); return true; } if (draft()) { dropDraft(); return true; } if (draw || fresh || shell) { fresh = shell = null; drawing(false); return true; } if (!api.picked()) return false; api.close(); return true; }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
