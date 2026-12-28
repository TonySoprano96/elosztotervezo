/* Lakástervező – válaszfal: egy szoba kettéosztása, a válaszfal tolása, vastagsága és törlése, képernyő nélkül (tests/home.test.js). A mozdulatok: js/home-ui.js.

   A válaszfal nem külön elem: a két szoba egymás felé néző falai adják, köztük a vastagsága, ugyanúgy, mint két egymás mellé rajzolt szobánál.
   A két oldal falait a közös fal.valasz mező köti össze ('válaszfal/szakasz', lásd js/home.js); ebből tudja a program, hogy a tolásakor a ház
   külső falai a helyükön maradnak.
   A húzott vonal a leválasztott (a kisebb) szoba falsíkja: az a szoba pontosan akkora lesz, amekkorát rajzoltak, a fal vastagsága a nagyobbik részből jön le.
   Szoba eszközzel vagy zárt körvonallal a rajzolt alak a leválasztott szoba, akármelyik a nagyobb.
   A vastagság a tervben már megadott falvastagság (ET.knownThick); amíg nincs ilyen, 0, és a képernyő kérdezi.

   Minden művelet egy rácson számol: a szobák, a falak és az eltolt sávok éleinek vonalai közti cellákból áll össze az új alak, a körvonalából pedig a falak.
   Ami a falakon és a mennyezeten van, a lakásban elfoglalt helye szerint kerül az új falhoz, szobához. Ha valami nem fér el, a lakás nem változik:
   { ok: false, code, text }. A lap = a rajzon érvényes hely, mm (ET.homeLayout). */
(function (root) {
  'use strict';
  var ET = root.ET, uid = ET.util.uid;
  function num(v) { return typeof v === 'number'; }
  function no(code, text) { return { ok: false, code: code, text: text }; }
  function sorted(list) { return list.slice().sort(function (a, b) { return a - b; }).filter(function (v, i, l) { return !i || v !== l[i - 1]; }); }
  function layout(home) { return ET.homeLayout(home.rooms, home.links); }
  function itemOf(lay, id) { return lay.rooms.filter(function (it) { return it.room.id === id; })[0] || null; }
  function wallOf(room, id) { return room.walls.filter(function (w) { return w.id === id; })[0] || null; }
  function corners(it) { return it.shape.corners.map(function (c) { return { x: it.x + c.x, y: it.y + c.y }; }); }
  function inside(pts, x, y) { // a falra eső pontra nem használható
    var n = 0; pts.forEach(function (a, i) { var b = pts[(i + 1) % pts.length]; if (a.x === b.x && a.x < x && a.y > y !== b.y > y) n++; }); return n % 2 === 1;
  }
  function inRect(r, x, y) { return x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1; }
  // A fal menti lo–hi és a rá merőleges a–b közti téglalap; axis: a fal tengelye
  function strip(axis, lo, hi, a, b) { var c = Math.min(a, b), d = Math.max(a, b); return axis === 'x' ? { x0: lo, x1: hi, y0: c, y1: d } : { x0: c, x1: d, y0: lo, y1: hi }; }

  // ---- A rács ----

  function grid(xs, ys) { return { xs: sorted(xs), ys: sorted(ys) }; }
  function mark(g, test) { return g.ys.slice(1).map(function (y, j) { return g.xs.slice(1).map(function (x, i) { return !!test((g.xs[i] + x) / 2, (g.ys[j] + y) / 2, i, j); }); }); }
  function area(g, M) { var s = 0; M.forEach(function (row, j) { row.forEach(function (v, i) { if (v) s += (g.xs[i + 1] - g.xs[i]) * (g.ys[j + 1] - g.ys[j]); }); }); return s; }
  // Az összefüggő részek, legnagyobb elöl: [{ M, area }]. shut(i, j, merre): az (i, j) cellából a jobbra ('x') vagy lefelé ('y') lévőbe nincs átmenet
  function pieces(g, M, shut) {
    var seen = M.map(function (r) { return r.map(function () { return false; }); }), out = [];
    M.forEach(function (row, j0) { row.forEach(function (v, i0) {
      if (!v || seen[j0][i0]) return; var P = M.map(function (r) { return r.map(function () { return false; }); }), todo = [[i0, j0]]; seen[j0][i0] = true;
      while (todo.length) {
        var c = todo.pop(), i = c[0], j = c[1]; P[j][i] = true;
        [[i + 1, j, i, j, 'x'], [i - 1, j, i - 1, j, 'x'], [i, j + 1, i, j, 'y'], [i, j - 1, i, j - 1, 'y']].forEach(function (n) {
          if (!M[n[1]] || !M[n[1]][n[0]] || seen[n[1]][n[0]] || shut && shut(n[2], n[3], n[4])) return; seen[n[1]][n[0]] = true; todo.push([n[0], n[1]]);
        });
      }
      out.push({ M: P, area: area(g, P) });
    }); });
    return out.sort(function (a, b) { return b.area - a.area; });
  }
  /* Egy rész falai az óramutató járása szerint: [{ axis, at, out, lo, hi, start, step, from, to, turn }], mint az ET.wallSides sorai; turn: a végén lévő sarok.
     null, ha lyukas, vagy saját magát érinti */
  function trace(g, M) {
    var next = {}, n = 0, bad = false, key, first = null, pts = [], p; function at(i, j) { return !!M[j] && !!M[j][i]; }
    function add(i, j, i2, j2) { var k = i + ',' + j; if (next[k]) bad = true; next[k] = [i2, j2]; n++; first = first || [i, j]; }
    M.forEach(function (row, j) { row.forEach(function (v, i) {
      if (!v) return; if (!at(i, j - 1)) add(i, j, i + 1, j); if (!at(i + 1, j)) add(i + 1, j, i + 1, j + 1); if (!at(i, j + 1)) add(i + 1, j + 1, i, j + 1); if (!at(i - 1, j)) add(i, j + 1, i, j);
    }); });
    if (bad || !first) return null;
    p = first; do { pts.push({ x: g.xs[p[0]], y: g.ys[p[1]] }); key = p.join(); p = next[key]; n--; } while (p && p.join() !== first.join()); if (!p || n) return null; // maradt még él: van benne lyuk
    function dir(a, b) { return { x: Math.sign(b.x - a.x), y: Math.sign(b.y - a.y) }; }
    pts = pts.filter(function (q, i, l) { var u = dir(l[(i + l.length - 1) % l.length], q), v = dir(q, l[(i + 1) % l.length]); return u.x !== v.x || u.y !== v.y; });
    return pts.map(function (a, i) {
      var b = pts[(i + 1) % pts.length], c = pts[(i + 2) % pts.length], d = dir(a, b), e = dir(b, c), flat = !!d.x, u = flat ? a.x : a.y, v = flat ? b.x : b.y;
      return { axis: flat ? 'x' : 'y', at: flat ? a.y : a.x, out: flat ? 0 - d.x : d.y, lo: Math.min(u, v), hi: Math.max(u, v), start: u, step: flat ? d.x : d.y, from: a, to: b, turn: d.x * e.y - d.y * e.x > 0 ? 'jobb' : 'bal' };
    });
  }
  // A legnagyobb belső téglalap kisebbik oldala: ennél keskenyebb rész nem szoba
  function narrow(edges) { var c = ET.roomCore(shapeOf(edges)); return Math.min(c.w, c.h); }
  function shapeOf(edges) { return ET.roomShape({ walls: edges.map(function (e) { return { id: null, len: e.hi - e.lo, turn: e.turn }; }) }); }

  // ---- Az új alakok a tervbe ----

  // A szobák falai a rajzon, ahogy a rebuild várja. was: a síkja a változás előtt
  function oldSides(it) {
    return ET.wallSides({ rooms: [it] }).map(function (s) { var w = wallOf(it.room, s.id); return { room: it.room.id, id: s.id, wall: w, valasz: w.valasz || null, axis: s.axis, at: s.at, was: s.at, out: s.out, lo: s.lo, hi: s.hi, start: s.start, step: s.step }; });
  }
  function overlap(a, b) { return a.axis === b.axis && a.at === b.at && a.out === b.out ? Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) : 0; }
  var ONTO = { ajto: 'egy ajtón', ablak: 'egy ablakon', atjaro: 'egy átjárón' };
  /* A lay-ben lévő its szobák helyett a parts: [{ edges, room: a szoba azonosítója vagy null: új szoba, segs: falai közül ezek a válaszfal új oldalai }].
     o: { keep: annak a résznek a sorszáma, amelyik az eredeti szoba marad, lossy: ami a megszűnő falon van, törlődik (egyesítés), shift: falak eltolása,
          data: az új szoba adatai }. Siker esetén { rooms: a részek szobái, lost }, különben no() */
  function rebuild(home, lay, its, olds, parts, o) {
    var ids = {}, edges = [], pairs = [], put = [], bad = null, lost = { openings: [], fittings: [] }, sides, used = {}, news = {}; its.forEach(function (it) { ids[it.room.id] = it; });
    parts.forEach(function (p) { p.edges.forEach(function (e) { e.part = p; edges.push(e); }); });

    // ---- melyik régi fal folytatódik az új falban: a saját szobájáé előbb, aztán a hosszabb közös szakasz ----
    edges.forEach(function (e) { e.src = olds.filter(function (s) { return overlap(s, e) > 0; }); e.src.forEach(function (s) { pairs.push({ e: e, s: s, own: s.room === e.part.room, d: overlap(s, e) }); }); });
    pairs.sort(function (a, b) { return b.own - a.own || b.d - a.d; }).forEach(function (q) { if (q.e.wall || used[q.s.id]) return; used[q.s.id] = true; q.e.wall = Object.assign({}, q.s.wall); });
    edges.forEach(function (e) {
      var longest = e.src.slice().sort(function (a, b) { return overlap(b, e) - overlap(a, e); })[0], seg = e.src.length ? e.src.every(function (s) { return s.valasz === e.src[0].valasz; }) && !e.seg ? e.src[0].valasz : null : e.seg || null;
      if (!e.wall) e.wall = Object.assign({}, longest && longest.wall, { id: uid() }); e.wall.len = e.hi - e.lo; e.wall.turn = e.turn; if (seg) e.wall.valasz = seg; else delete e.wall.valasz;
    });
    parts.forEach(function (p) {
      var first = olds.filter(function (s) { return s.room === its[0].room.id; })[0], n = 0, best = Infinity; first = p.room ? olds.filter(function (s) { return s.room === p.room; })[0] : first;
      p.edges.forEach(function (e, i) { var k = e.wall.id === first.id ? -1 : e.src.reduce(function (m, s) { return Math.min(m, olds.indexOf(s)); }, Infinity); if (k < best) { best = k; n = i; } });
      p.edges = p.edges.slice(n).concat(p.edges.slice(0, n)); var a = p.edges[0], b = p.edges[0].to; p.at = { x: a.from.x, y: a.from.y, rot: a.axis === 'x' ? (b.x > a.from.x ? 0 : 2) : b.y > a.from.y ? 1 : 3 };
      p.place = { x: p.at.x, y: p.at.y, rot: p.at.rot }; p.pts = p.edges.map(function (e) { return e.from; });
    });
    var keep = parts[o.keep || 0]; function partOf(room) { return parts.filter(function (p) { return p.room === room; })[0] || keep; }

    // ---- ami a falon van. a, b: a két széle a fal bal sarkától; → { e: az új fal, at }, vagy null, ha ott már nincs egyben a fal ----
    function find(room, wall, a, b) {
      var l = olds.filter(function (s) { return s.room === room && s.id === wall; }), s = l[0], u, v, lo, hi, m, e; if (!s) return null; u = s.start + s.step * a; v = s.start + s.step * b;
      lo = Math.min.apply(null, l.map(function (x) { return x.lo; })); hi = Math.max.apply(null, l.map(function (x) { return x.hi; })); function clip(x) { return Math.min(Math.max(x, lo), hi); } // a falról eddig is lelógó rész nem számít
      m = [clip(Math.min(u, v)), clip(Math.max(u, v))]; s = l.filter(function (x) { return m[0] >= x.lo && m[1] <= x.hi; })[0]; if (!s) return null;
      e = edges.filter(function (x) { return x.axis === s.axis && x.at === s.at && x.out === s.out && m[0] >= x.lo && m[1] <= x.hi; }).sort(function (x, y) { return (y.part.room === room) - (x.part.room === room); })[0];
      return e ? { e: e, at: Math.max(0, (u - e.start) * e.step) } : null;
    }
    // a szobán belül lévő pont, a rajz p helyén; loose: a falban is maradhat
    function spot(room, p, loose) {
      var q = parts.filter(function (x) { return x === partOf(room); }).concat(parts).filter(function (x) { return inside(x.pts, p.x, p.y) || x.edges.some(function (e) { var u = e.axis === 'x' ? p.x : p.y, v = e.axis === 'x' ? p.y : p.x; return v === e.at && u >= e.lo && u <= e.hi; }); })[0];
      return q || (loose || !inside(corners(ids[room]), p.x, p.y) ? partOf(room) : null);
    }
    function stop(code, text) { if (o.lossy) return; bad = bad || no(code, text); }
    var verb = o.shift ? 'Így a válaszfal ' : 'Itt a válaszfal ', END = ' menne át. Húzd arrébb a falat, vagy előbb azt.';
    function here(pt, room, wall) { // a szobák közt a rajzi helyén marad
      var p = ET.fittingPlace(ids[room], { on: 'mennyezet', x: pt.x, y: pt.y }), q; if (!p) return null; q = spot(room, p, wall); return q && { part: q, p: ET.roomPoint(q.place, p) };
    }
    its.forEach(function (it) { it.room.openings.forEach(function (x) {
      var w = x.wall && olds.some(function (s) { return s.id === x.wall; }), hit;
      if (!w || !num(x.left)) { put.push(function () { var e = w && edges.filter(function (e) { return e.wall.id === x.wall; })[0]; home_(e ? e.part : partOf(it.room.id), x); if (w && !e) x.wall = null; }); return; }
      hit = find(it.room.id, x.wall, x.left, x.left + (x.width || 0)); if (!hit) { lost.openings.push(x); stop('nyilas', verb + (ONTO[x.type] || 'egy nyíláson') + END); return; }
      put.push(function () { x.left = Math.round(hit.at); x.wall = hit.e.wall.id; home_(hit.e.part, x); });
    }); });
    function home_(p, x) { p.openings = p.openings || []; p.openings.push(x); }
    ET.fittings(home).forEach(function (f) {
      if (!ids[f.room]) return; var name = 'egy szerelvényen (' + ET.fittingName(f).toLowerCase() + ')', hit;
      if (f.on === 'fal') {
        if (!f.wall || !num(f.at)) { put.push(function () { var e = edges.filter(function (e) { return e.wall.id === f.wall; })[0]; f.room = (e ? e.part : partOf(f.room)).made; if (f.wall && !e) f.wall = null; }); return; }
        hit = find(f.room, f.wall, f.at, f.at); if (!hit) { lost.fittings.push(f); stop('szerelveny', verb + name + END); return; }
        put.push(function () { f.at = Math.round(hit.at); f.wall = hit.e.wall.id; f.room = hit.e.part.made; }); return;
      }
      if (!num(f.x) || !num(f.y)) { put.push(function () { f.room = partOf(f.room).made; }); return; }
      hit = here(f, f.room); if (!hit) { stop('szerelveny', verb + name + END); return; } put.push(function () { f.x = hit.p.x; f.y = hit.p.y; f.room = hit.part.made; });
    });
    ET.zones(home).forEach(function (z) { // a megjelölt hely a rajzon marad, abban a részben, ahol a közepe van
      if (!ids[z.room]) return; var b = ET.zoneBox(ids[z.room], z), q = spot(z.room, { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, true); put.push(function () { ET.setZoneBox(q.place, z, b); z.room = q.made; });
    });
    ET.pipePoints(home).forEach(function (q) {
      if (!ids[q.room]) return; var hit, w, end;
      if (!('wall' in q)) { if (!num(q.x) || !num(q.y)) put.push(function () { q.room = partOf(q.room).made; }); else { hit = here(q, q.room, true); put.push(function () { q.x = hit.p.x; q.y = hit.p.y; q.room = hit.part.made; }); } return; }
      w = wallOf(ids[q.room].room, q.wall); if (!w || !num(q.at)) { put.push(function () { q.room = partOf(q.room).made; }); return; }
      end = o.shift && (q.at === 0 || q.at === w.len) && edges.filter(function (e) { return e.wall.id === q.wall; })[0]; if (end) { hit = q.at; put.push(function () { q.at = hit ? end.wall.len : 0; q.room = end.part.made; }); return; } // a sarokban lévő pont a sarokkal megy
      hit = find(q.room, q.wall, q.at, q.at); if (!hit) { if (o.lossy) put.push(function () { q.wall = 'nincs'; }); else stop('cso', verb + 'egy cső töréspontján' + END); return; }
      put.push(function () { q.at = Math.round(hit.at); q.wall = hit.e.wall.id; q.room = hit.e.part.made; });
    });
    if (bad) return bad;

    // ---- kézi igazítás (kötés) egy érintett falhoz: a két fal egymáshoz képesti helye marad ----
    sides = ET.wallSides(lay); function sideOf(id) { return sides.filter(function (s) { return s.id === id; })[0]; }
    (home.links || []).forEach(function (l) {
      if (l.type !== 'fal' || !l.end || !num(l.shift)) return; var e = {}, any = false;
      ['a', 'b'].forEach(function (k) { var s = sideOf(l[k]), t = sideOf(l[k === 'a' ? 'b' : 'a']); if (!s || !t || !ids[s.item.room.id]) { e[k] = s; return; } any = true; e[k] = edges.filter(function (x) { return x.axis === s.axis && x.at === s.at && x.out === s.out && Math.min(x.hi, s.hi) > Math.max(x.lo, s.lo); }).sort(function (x, y) { function d(q) { return Math.min(q.hi, t.hi) - Math.max(q.lo, t.lo); } return d(y) - d(x); })[0]; });
      if (!any || !e.a || !e.b) return; put.push(function () { ['a', 'b'].forEach(function (k) { if (e[k].wall) l[k] = e[k].wall.id; }); l.shift = l.end === 'bal' ? (e.b.start + e.b.step * (e.b.hi - e.b.lo) - e.a.start) * e.a.step : (e.b.start - e.a.start) * e.a.step - (e.a.hi - e.a.lo); });
    });

    // ---- innentől a terv változik ----
    parts.forEach(function (p) {
      var r = p.room && ids[p.room].room; if (!r) { r = ET.newRoom(Object.assign({}, o.data, { walls: [], openings: [] })); news[r.id] = r; } p.made = r.id; p.obj = r;
    });
    put.forEach(function (f) { f(); });
    parts.forEach(function (p) { p.obj.walls = p.edges.map(function (e) { return e.wall; }); p.obj.openings = p.openings || []; p.obj.at = p.at; });
    var i = home.rooms.indexOf(ids[keep.made] ? ids[keep.made].room : null); Object.keys(news).forEach(function (id) { home.rooms.splice(++i, 0, news[id]); });
    home.rooms = home.rooms.filter(function (r) { return !ids[r.id] || parts.some(function (p) { return p.obj === r; }); });
    if (lost.fittings.length) home.fittings = home.fittings.filter(function (f) { return lost.fittings.indexOf(f) < 0; });
    lost.pipes = ET.dropPipes(home); ET.fixLinks(home); return { ok: true, rooms: parts.map(function (p) { return p.made; }), lost: lost };
  }

  // ---- Kettéosztás ----

  /* Mi lenne a szobából. Nem módosít. cut: { line: [pontok], a két vége a szoba falán } vagy { region: [sarkok]: a leválasztott szoba }, a rajzon; thick: mm.
     → { ok, parts: [{ edges, area, pts }]: az első a leválasztott, a többi a maradék, keep: az eredeti szoba sorszáma, bands: a válaszfal téglalapjai, wall: a területe },
     vagy no(): 'nemer': nem választ le részt, 'belso': körbevenné a szoba, 'egesz': az egész szobát lefedi, 'keskeny', 'alak' */
  ET.planSplit = function (lay, id, cut, thick) {
    var it = itemOf(lay, id), t = thick || 0, P, L = cut.line || cut.region, xs = [], ys = [], g, In, S, units = [], segs = [], bands = [], rest, parts, all; if (!it || it.shape.area === null) return no('alak', 'Előbb javítsd ki a szoba méreteit: a falak nem zárnak össze.');
    P = corners(it); P.concat(L).forEach(function (p) { xs.push(p.x); ys.push(p.y); }); L.forEach(function (p) { xs.push(p.x - t, p.x + t); ys.push(p.y - t, p.y + t); });
    g = grid(xs, ys); In = mark(g, function (x, y) { return inside(P, x, y); });
    if (cut.line) {
      var parted = pieces(g, In, function (i, j, k) { // a vonal elválasztja a két cellát
        return L.slice(1).some(function (b, n) { var a = L[n], m; if (k === 'x') { m = (g.ys[j] + g.ys[j + 1]) / 2; return a.x === b.x && a.x === g.xs[i + 1] && (a.y - m) * (b.y - m) < 0; } m = (g.xs[i] + g.xs[i + 1]) / 2; return a.y === b.y && a.y === g.ys[j + 1] && (a.x - m) * (b.x - m) < 0; });
      });
      if (parted.length !== 2) return no('nemer', 'Ez a fal nem választja ketté a szobát. A két végének a szoba falához kell érnie.'); S = parted[1].M;
    } else {
      S = mark(g, function (x, y, i, j) { return In[j][i] && inside(L, x, y); }); all = pieces(g, S); if (!all.length) return no('nemer', 'A rajzolt alak nincs a szobában.'); if (all.length > 1) return no('alak', 'A rajzolt alak két külön helyen lóg a szobába. Rajzolj egyszerre egyet.');
    }
    // a leválasztott rész élei a szobán belül
    function side(i, j, i2, j2, axis, at, out, lo, hi) { if (S[j][i] && In[j2] && In[j2][i2] && !S[j2][i2]) units.push({ axis: axis, at: at, out: out, lo: lo, hi: hi }); }
    S.forEach(function (row, j) { row.forEach(function (v, i) { var x0 = g.xs[i], x1 = g.xs[i + 1], y0 = g.ys[j], y1 = g.ys[j + 1]; side(i, j, i, j - 1, 'x', y0, -1, x0, x1); side(i, j, i, j + 1, 'x', y1, 1, x0, x1); side(i, j, i - 1, j, 'y', x0, -1, y0, y1); side(i, j, i + 1, j, 'y', x1, 1, y0, y1); }); });
    if (!units.length) return no('egesz', 'Ez az egész szobát lefedi. Kisebbet rajzolj, a szoba egyik falától.');
    units.sort(function (a, b) { return a.axis < b.axis ? -1 : a.axis > b.axis ? 1 : a.at - b.at || a.out - b.out || a.lo - b.lo; }).forEach(function (u) { var l = segs[segs.length - 1]; if (l && l.axis === u.axis && l.at === u.at && l.out === u.out && l.hi === u.lo) l.hi = u.hi; else segs.push(u); });
    if (t) {
      segs.forEach(function (s) { bands.push(strip(s.axis, s.lo, s.hi, s.at, s.at + s.out * t)); });
      segs.forEach(function (a) { segs.forEach(function (b) { // a kiugró sarok kitöltése
        if (a.axis !== 'x' || b.axis !== 'y' || (b.out > 0 ? a.hi : a.lo) !== b.at || (a.out > 0 ? b.hi : b.lo) !== a.at) return; bands.push(strip('x', Math.min(b.at, b.at + b.out * t), Math.max(b.at, b.at + b.out * t), a.at, a.at + a.out * t));
      }); });
    }
    rest = pieces(g, mark(g, function (x, y, i, j) { return In[j][i] && !S[j][i] && !bands.some(function (r) { return inRect(r, x, y); }); })); if (!rest.length) return no('egesz', 'A válaszfal mellett nem marad hely a szoba másik részének.');
    parts = [{ M: S, area: area(g, S) }].concat(rest); parts.forEach(function (p) { p.edges = trace(g, p.M); delete p.M; });
    if (parts.slice(1).some(function (p) { return !p.edges; })) return no('belso', 'Ez a szoba belsejében van, és egyik falához sem ér, így a program nem tudja külön szobaként ábrázolni. Húzd ki legalább az egyik falig.');
    if (parts.some(function (p) { return !p.edges || shapeOf(p.edges).error; })) return no('alak', 'Így az egyik szoba falai érintenék egymást. Rajzold kicsit arrébb.');
    if (parts.some(function (p) { return narrow(p.edges) < ET.DRAW_MIN; })) return no('keskeny', 'Így az egyik rész ' + ET.DRAW_MIN / 10 + ' cm-nél keskenyebb lenne. Húzd a falat arrébb, vagy egészen a szoba faláig.');
    parts.forEach(function (p, i) {
      p.pts = p.edges.map(function (e) { return e.from; });
      p.edges.forEach(function (e) { segs.forEach(function (s, n) { if (e.axis === s.axis && (i ? e.out === -s.out && e.at === s.at + s.out * t && Math.min(e.hi, s.hi) > Math.max(e.lo, s.lo) : overlap(e, s) > 0)) e.seg = String(n); }); });
    });
    var keep = parts.reduce(function (m, p, i) { return p.area > parts[m].area ? i : m; }, 0);
    return { ok: true, parts: parts, keep: keep, bands: bands, thick: t, wall: it.shape.area - parts.reduce(function (s, p) { return s + p.area; }, 0) };
  };

  function deepen(home, fn) { // hibánál a lakás biztosan változatlan
    var c = ET.util.clone(home), res = fn(c); if (res.ok) { Object.keys(home).forEach(function (k) { delete home[k]; }); Object.assign(home, c); } return res;
  }
  /* A szoba kettéosztása, helyben. cut: mint az ET.planSplit-nél; thick: ha nincs megadva, a tervben már használt falvastagság.
     A nagyobbik rész az eredeti szoba marad (azonosító, név); a belmagasság mindkettőé. → { ok, room: a leválasztott, rest: [a többi], fresh: az új azonosítójú, még név nélküli szoba, plan } */
  ET.splitRoom = function (home, id, cut, thick) {
    return deepen(home, function (h) {
      ET.pinHome(h); var lay = layout(h), it = itemOf(lay, id), t = num(thick) ? thick : ET.knownThick(h)[0] || 0, plan = ET.planSplit(lay, id, cut, t), pid = uid(), res; if (!plan.ok) return plan;
      var parts = plan.parts.map(function (p, i) { return { room: i === plan.keep ? id : null, edges: p.edges.map(function (e) { return Object.assign({}, e, e.seg ? { seg: pid + '/' + e.seg } : {}); }) }; });
      res = rebuild(h, lay, [it], oldSides(it), parts, { keep: plan.keep, data: { name: '', height: it.room.height, level: it.room.level } }); if (!res.ok) return res;
      return { ok: true, room: res.rooms[0], rest: res.rooms.slice(1), fresh: res.rooms.filter(function (r) { return r !== id; })[0], plan: plan };
    });
  };

  // ---- A kész válaszfal ----

  // A fal válaszfala: 'válaszfal/szakasz', vagy null
  ET.splitOf = function (home, wall) { var v = null; home.rooms.forEach(function (r) { r.walls.forEach(function (w) { if (w.id === wall) v = w.valasz || null; }); }); return v; };
  /* Egy szakasz két oldalának falrészei: [{ side, item, lo, hi }]. Ahol a válaszfal egy külső fallal egy vonalban folytatódik, ott csak a szemben lévő része tartozik hozzá */
  function faces(lay, key) {
    var out = [], cons = ET.wallContacts(lay); function valasz(s) { return wallOf(s.item.room, s.id).valasz; } ET.wallSides(lay).forEach(function (s) { if (valasz(s) === key) out.push({ side: s, item: s.item, lo: s.lo, hi: s.hi }); });
    out.slice().forEach(function (f) { cons.forEach(function (c) {
      var s = c.a.id === f.side.id ? c.b : c.b.id === f.side.id ? c.a : null; if (!s || valasz(s) || out.some(function (x) { return x.side.id === s.id; })) return;
      out.push({ side: s, item: s.item, lo: c.lo - s.lo <= c.gap ? s.lo : c.lo, hi: s.hi - c.hi <= c.gap ? s.hi : c.hi });
    }); });
    return out;
  }
  // A két szoba közti fal téglalapjai
  function between(lay, a, b) { return ET.wallContacts(lay).filter(function (c) { return c.a.item === a && c.b.item === b || c.a.item === b && c.b.item === a; }).map(function (c) { return strip(c.a.axis, c.lo, c.hi, c.a.at, c.b.at); }); }
  // Szobák egyben, a köztük lévő falakkal; a falak sarkánál maradó, körbezárt rés is hozzájuk tartozik, ha nincs benne másik szoba (rest)
  function union(g, polys, bands, rest) {
    var M = mark(g, function (x, y) { return polys.concat(bands).some(function (q) { return Array.isArray(q) ? inside(q, x, y) : inRect(q, x, y); }); });
    pieces(g, M.map(function (r) { return r.map(function (v) { return !v; }); })).forEach(function (q) {
      if (q.M[0].concat(q.M[q.M.length - 1]).indexOf(true) >= 0 || q.M.some(function (r) { return r[0] || r[r.length - 1]; }) || mark(g, function (x, y, i, j) { return q.M[j][i] && rest.some(function (P) { return inside(P, x, y); }); }).some(function (r) { return r.indexOf(true) >= 0; })) return;
      q.M.forEach(function (r, j) { r.forEach(function (v, i) { if (v) M[j][i] = true; }); });
    });
    return M;
  }
  /* Falrészek eltolása: moves: [{ side, item, lo, hi, d: ennyivel a rajzon }]; a többi fal a helyén marad, csak hosszabb vagy rövidebb lesz. Nőni csak a házon belül lehet,
     a fogyó szoba a másik mellett a vastagságnyi helyet is elengedi */
  function shift(home, lay, key, moves) {
    var its = [], xs = [], ys = [], g, olds = [], parts = [], other, sets, i, all = [], bands = [], t = 0, house, clash = false;
    moves.forEach(function (m) { if (its.indexOf(m.item) < 0) its.push(m.item); m.rect = strip(m.side.axis, m.lo, m.hi, m.side.at, m.side.at + m.d); m.grow = m.d * m.side.out > 0; });
    faces(lay, key).forEach(function (f, i, l) { if (all.indexOf(f.item) < 0) all.push(f.item); l.forEach(function (q) { if (q.side.out === -f.side.out) t = Math.max(t, Math.abs(q.side.at - f.side.at)); }); });
    if (all.some(function (it) { return it.shape.area === null; })) return no('alak', 'Előbb javítsd ki a szoba méreteit.'); other = lay.rooms.filter(function (it) { return its.indexOf(it) < 0 && it.shape.area !== null && it.group === its[0].group; });
    all.forEach(function (a, i) { all.slice(i + 1).forEach(function (b) { bands = bands.concat(between(lay, a, b)); }); });
    its.concat(other).forEach(function (it) { corners(it).forEach(function (p) { xs.push(p.x); ys.push(p.y); }); }); moves.concat(bands.map(function (r) { return { rect: r }; })).forEach(function (m) { [0, t, -t].forEach(function (e) { xs.push(m.rect.x0 + e, m.rect.x1 + e); ys.push(m.rect.y0 + e, m.rect.y1 + e); }); }); g = grid(xs, ys);
    var far = other.map(corners), full = lay.rooms.filter(function (it) { return all.indexOf(it) < 0 && it.shape.area !== null && it.group === its[0].group; }).map(corners); house = union(g, all.map(corners), bands, full);
    moves.forEach(function (m) {
      if (!m.grow) return; var lo = Infinity, hi = -Infinity, x = m.side.axis === 'x'; m.got = mark(g, function (px, py, i, j) { if (!inRect(m.rect, px, py) || !house[j][i]) return false; lo = Math.min(lo, x ? g.xs[i] : g.ys[j]); hi = Math.max(hi, x ? g.xs[i + 1] : g.ys[j + 1]); return true; });
      if (hi > lo) m.wide = strip(m.side.axis, lo - t, hi + t, m.side.at, m.side.at + m.d + m.side.out * t);
    });
    sets = its.map(function (it) { var P = corners(it); return mark(g, function (x, y, i, j) {
      var v = inside(P, x, y); moves.forEach(function (m) { if (m.item !== it) { if (m.wide && inRect(m.wide, x, y)) v = false; } else if (m.grow ? m.got[j][i] : inRect(m.rect, x, y)) v = m.grow; }); return v;
    }); });
    moves.forEach(function (m) { if (!m.grow) return; var me = its.indexOf(m.item); mark(g, function (x, y, i, j) { if (m.got[j][i] && (sets.some(function (M, k) { return k !== me && M[j][i]; }) || far.some(function (P) { return inside(P, x, y); }))) clash = true; }); });
    if (clash) return no('atfed', 'Így a válaszfal egy másik szobába lógna.');
    for (i = 0; i < its.length; i++) {
      var p = pieces(g, sets[i]), e = p.length === 1 && trace(g, p[0].M); if (!e || shapeOf(e).error || narrow(e) < ET.DRAW_GRID || moves.some(function (m) { return m.item === its[i] && !e.some(function (x) { return overlap(x, { axis: m.side.axis, at: m.side.at + m.d, out: m.side.out, lo: m.lo, hi: m.hi }) > 0; }); })) return no('keskeny', 'Eddig tolható: tovább a szobából nem maradna hely.'); parts.push({ room: its[i].room.id, edges: e });
      oldSides(its[i]).forEach(function (s) {
        var m = moves.filter(function (m) { return m.side.id === s.id; })[0]; if (!m) { olds.push(s); return; }
        olds.push(Object.assign({}, s, { lo: m.lo, hi: m.hi, at: s.at + m.d, valasz: key })); if (s.lo < m.lo) olds.push(Object.assign({}, s, { hi: m.lo })); if (m.hi < s.hi) olds.push(Object.assign({}, s, { lo: m.hi }));
      });
    }
    return rebuild(home, lay, its, olds, parts, { shift: true });
  }
  /* A válaszfal tolása kifelé d-vel, a wall fal szobájából nézve (mínusz: befelé). A két (vagy több) érintett szoba vele nő és fogy, a külső falak a helyükön
     maradnak. Ha odáig nem tolható, a lehető legtovább. A valódi elmozdulást adja vissza; null: ez nem válaszfal */
  ET.moveSplit = function (home, wall, d) {
    var key = ET.splitOf(home, wall), G = ET.DRAW_GRID, good = 0, lo = 0, hi, mid, sign = d < 0 ? -1 : 1; if (!key) return null;
    function go(v) {
      return deepen(home, function (h) { ET.pinHome(h); var lay = layout(h), f = faces(lay, key), me = f.filter(function (x) { return x.side.id === wall; })[0]; f.forEach(function (x) { x.d = v * me.side.out; }); return shift(h, lay, key, f); }).ok;
    }
    if (!d) return 0; if (go(d)) return d; hi = Math.ceil(Math.abs(d) / G);
    while (hi - lo > 1) { mid = Math.floor((lo + hi) / 2); var test = ET.util.clone(home), real = home; home = test; if (go(mid * G * sign)) { lo = mid; good = mid * G * sign; } else hi = mid; home = real; }
    if (good) go(good); return good;
  };
  /* A wall válaszfalának (minden szakaszának) vastagsága, mm; 0 vagy null: nem ismert. A különbség a nagyobbik oldalon lévő szobából jön le, a külső falak maradnak.
     { ok } vagy no(). A rajta lévő közös ajtók falvastagsága is ez lesz */
  ET.setSplitThick = function (home, wall, mm) {
    var key = ET.splitOf(home, wall), t = mm || 0; if (!key) return no('nincs', 'Ez nem válaszfal.'); var pid = key.split('/')[0] + '/';
    return deepen(home, function (h) {
      ET.pinHome(h); var keys = {}, big = null, on = {}, list, res = { ok: true }, more = true;
      h.rooms.forEach(function (r) { r.walls.forEach(function (w) { if (w.valasz && w.valasz.indexOf(pid) === 0) keys[w.valasz] = true; }); });
      list = Object.keys(keys).map(function (k) { return { k: k, f: faces(layout(h), k) }; });
      list.forEach(function (s) { s.f.forEach(function (x) { if (!big || (x.item.shape.area || 0) > (big.shape.area || 0)) big = x.item; }); }); on[big.room.id] = true;
      while (more) { more = false; list.forEach(function (s) { var x = s.f.filter(function (x) { return on[x.item.room.id]; })[0]; if (x) s.f.forEach(function (y) { if (y.side.out === x.side.out && !on[y.item.room.id]) on[y.item.room.id] = more = true; }); }); }
      list.forEach(function (s) {
        if (!res.ok) return; var lay = layout(h), f = faces(lay, s.k), mine = f.filter(function (x) { return on[x.item.room.id]; }), there = f.filter(function (x) { return !on[x.item.room.id]; })[0]; if (!mine.length || !there) return;
        var gap = (there.side.at - mine[0].side.at) * mine[0].side.out, d = (gap - t) * mine[0].side.out; if (d) { mine.forEach(function (x) { x.d = d; }); res = shift(h, lay, s.k, mine); }
        if (res.ok) (h.links || []).forEach(function (l) { if (l.type !== 'ajto') return; h.rooms.forEach(function (r) { r.openings.forEach(function (o) { var w = o.id === l.a && wallOf(r, o.wall); if (w && w.valasz === s.k) l.thick = t || null; }); }); });
      });
      if (res.ok && t) h.thick = t; return res;
    });
  };
  // Kikkel egyesíthető a wall fal szobája ezen a válaszfalon át: [szoba]
  ET.splitRooms = function (home, wall) {
    if (!ET.splitOf(home, wall)) return []; return ET.contactsOf(layout(home), wall).map(function (c) { return c.b.item.room; }).filter(function (r, i, l) { return l.indexOf(r) === i; });
  };
  /* A wall fal szobája és a to szoba egyben: a köztük lévő fal eltűnik. A nagyobbik neve, belmagassága marad. Ami a megszűnő falon volt, vele törlődik:
     { ok, room, lost: { openings, fittings, pipes } } vagy no() */
  ET.mergeRooms = function (home, wall, to) {
    return deepen(home, function (h) {
      ET.pinHome(h); var lay = layout(h), cons = ET.contactsOf(lay, wall).filter(function (c) { return c.b.item.room.id === to; }), a, b, xs = [], ys = [], g, M, p, e, res, big, less; if (!cons.length) return no('nincs', 'Ez a két szoba itt nem szomszédos.');
      a = cons[0].a.item; b = cons[0].b.item; if (a.shape.area === null || b.shape.area === null) return no('alak', 'Előbb javítsd ki a szobák méreteit.'); big = b.shape.area > a.shape.area ? b : a; less = big === a ? b : a;
      var bands = between(lay, a, b), all = lay.rooms.filter(function (it) { return it.shape.area !== null && it.group === a.group; });
      all.forEach(function (it) { corners(it).forEach(function (q) { xs.push(q.x); ys.push(q.y); }); }); bands.forEach(function (r) { xs.push(r.x0, r.x1); ys.push(r.y0, r.y1); }); g = grid(xs, ys);
      M = union(g, [corners(a), corners(b)], bands, all.filter(function (it) { return it !== a && it !== b; }).map(corners));
      p = pieces(g, M); e = p.length === 1 && trace(g, p[0].M); if (!e || shapeOf(e).error) return no('alak', 'Így a két szoba nem egyesíthető, mert körbevennének egy harmadikat, vagy a falaik érintenék egymást.');
      res = rebuild(h, lay, [big, less], oldSides(big).concat(oldSides(less)), [{ room: big.room.id, edges: e }], { lossy: true }); if (!res.ok) return res;
      var r = itemOf(layout(h), big.room.id).room; if (!r.name) r.name = less.room.name; if (r.height === null) r.height = less.room.height; return { ok: true, room: r.id, lost: res.lost };
    });
  };
  // A szobával együtt mozgó szobák: az összekötöttek és a válaszfallal elválasztottak: { azonosító: true }
  ET.roomsWith = function (lay, id) {
    var on = {}, more = true, me = itemOf(lay, id); if (me) on[id] = true; function pids(r) { return r.walls.map(function (w) { return w.valasz && w.valasz.split('/')[0]; }).filter(Boolean); }
    while (more) { more = false; lay.rooms.forEach(function (o) { if (on[o.room.id]) return; var mine = pids(o.room); if (lay.rooms.some(function (q) { return on[q.room.id] && (q.part === o.part || pids(q.room).some(function (p) { return mine.indexOf(p) >= 0; })); })) on[o.room.id] = more = true; }); }
    return on;
  };

  // ---- Rajzolás: hol ér falhoz a vonal ----

  /* A p ponttól tol-on belül lévő falak, ahonnan válaszfal indulhat, a legközelebbi elöl: [{ room, wall, axis, dir: a szoba belseje felé, x, y: a pont a falsíkon, lo: a fal eleje }].
     inside: a pont a szobán belül van. Kívülről is indulhat, például a fal vastagságából */
  ET.cutStarts = function (lay, p, tol) {
    return ET.wallSides(lay).map(function (s) {
      var u = s.axis === 'x' ? p.x : p.y, v = s.axis === 'x' ? p.y : p.x, d = Math.hypot(Math.max(s.lo - u, 0, u - s.hi), v - s.at), at; if (d > tol || s.item.shape.area === null) return null; at = Math.min(Math.max(u, s.lo), s.hi);
      return { d: d, room: s.item.room.id, wall: s.id, axis: s.axis, dir: 0 - s.out, lo: s.lo, hi: s.hi, x: s.axis === 'x' ? at : s.at, y: s.axis === 'x' ? s.at : at, inside: ET.insideRoom(s.item.shape, p.x - s.item.x, p.y - s.item.y) };
    }).filter(Boolean).sort(function (a, b) { return b.inside - a.inside || a.d - b.d; });
  };
  // Az a pontból a k ('x' | 'y') tengelyen dir (1 | -1) irányban az első fal, amelyik útban van: { wall, at }, vagy null
  ET.cutRay = function (lay, room, a, k, dir) {
    var u = k === 'x' ? 'y' : 'x', best = null; ET.wallSides(lay).forEach(function (s) {
      if (s.item.room.id !== room || s.axis !== u || s.out !== dir || a[u] < s.lo || a[u] > s.hi || (s.at - a[k]) * dir <= 0 || best && (s.at - best.at) * dir >= 0) return; best = { wall: s.id, at: s.at };
    }); return best;
  };
  // Melyik szobában van a rajzolt alak: a területének legalább háromnegyede benne van; különben null, és önálló szoba lesz belőle
  ET.regionRoom = function (lay, pts) {
    var hit = null; if (pts.every(function (p) { return p.x === pts[0].x; }) || pts.every(function (p) { return p.y === pts[0].y; })) return null; lay.rooms.forEach(function (it) {
      if (hit || it.shape.area === null) return; var P = corners(it), xs = [], ys = [], g; P.concat(pts).forEach(function (p) { xs.push(p.x); ys.push(p.y); }); g = grid(xs, ys);
      if (area(g, mark(g, function (x, y) { return inside(pts, x, y) && inside(P, x, y); })) >= .75 * area(g, mark(g, function (x, y) { return inside(pts, x, y); }))) hit = it.room.id;
    }); return hit;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
