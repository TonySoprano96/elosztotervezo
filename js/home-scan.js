/* Lakástervező – szoba beolvasása iPaddel készült fájlból (RoomVector, Apple RoomPlan: .usdz), képernyő nélkül (tests/home.test.js).
   A .usdz tömörítetlen zip, benne szöveges .usda fájlok: falanként, ajtónként, ablakonként egy test, méterben, y felfelé.
   Szilveszter döntése (2026-12-28): a falak, a belmagasság, az ajtók és az ablakok jönnek be, a bútor nem. A lézerrel mért méretet ő írja át.

   A fal testének saját tengelyei: x a szobából nézve jobbra, y felfelé, z a szoba felé; a z = 0 a fal belső felülete, a vastagság (16 cm) kifelé, jelképes.
   (Egy valódi fájlon ellenőrizve: a padló minden oldalon éppen ennyivel nagyobb a belső felületeknél.) A fal végén a sarkot kitöltő darab is van,
   ezért a szoba sarka a szomszédos belső felületek metszéspontja, nem a fal vége.
   A beolvasás pontossága centis, ezért minden méret egész centire kerekül. */
(function (root) {
  'use strict';
  var ET = root.ET, GAP = 600; // ennél nagyobb hézagra a falak között szól, mm; nem szakmai érték
  var KINDS = { wall: 'fal', door: 'ajto', window: 'ablak', opening: 'atjaro' };

  function fail(text) { throw new Error(text); }
  function cm(mm) { return Math.round(mm / 10) * 10; }
  function metres(mm) { return (mm / 1000).toFixed(2).replace('.', ',') + ' m'; }

  // ---- A csomag ----
  // [{ name, text }] a szöveges fájlokból
  function unzip(buffer) {
    var v = new DataView(buffer), n = v.byteLength, end = n - 22, out = [], utf = new TextDecoder(), at, count, i;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) fail('Ez nem USDZ fájl.');
    count = v.getUint16(end + 10, true); at = v.getUint32(end + 16, true);
    for (i = 0; i < count; i++) {
      if (v.getUint32(at, true) !== 0x02014b50) fail('A fájl sérült.');
      var way = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), len = v.getUint16(at + 28, true), from = v.getUint32(at + 42, true), name = utf.decode(new Uint8Array(buffer, at + 46, len));
      at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
      if (!/\.usd[ac]?$/i.test(name)) continue;
      if (way) fail('A fájl tömörített, ezt nem tudom olvasni.');
      from += 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true);
      var text = utf.decode(new Uint8Array(buffer, from, size)); if (text.slice(0, 5) !== '#usda') fail('A fájl nem szöveges USDZ, ezt a fajtát még nem tudom olvasni.');
      out.push({ name: name, text: text });
    }
    return out;
  }

  // ---- Egy test ----
  function numbers(s) { return (s.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi) || []).map(Number); }
  // { kind, half: a hossza fele, base, top, hull: a felső éle [{ x, y }], o: a közepe, x: a jobbra mutató iránya, up: a magassága } vagy null, ha nem fal és nem nyílás
  function solid(file) {
    var cat = /string Category = "([a-z]+)/i.exec(file.text), kind = cat && KINDS[cat[1].toLowerCase()], pts = /point3f\[\] points = \[([^\]]*)\]/.exec(file.text), mat = /matrix4d xformOp:transform = \(([^\n]*)/.exec(file.text); if (!kind) return null;
    var unit = /metersPerUnit = ([\d.e-]+)/.exec(file.text), k = (unit ? Number(unit[1]) : 0.01) * 1000, m = mat ? numbers(mat[1]) : [], list = pts ? numbers(pts[1]) : [], p = [], i;
    if (!/upAxis = "Y"/.test(file.text) || m.length !== 16 || list.length < 9 || list.length % 3) fail('A fájl egyik falát nem tudom értelmezni (' + file.name + ').');
    for (i = 0; i < list.length; i += 3) p.push({ x: list[i] * k, y: list[i + 1] * k });
    var half = Math.min(-Math.min.apply(null, p.map(function (q) { return q.x; })), Math.max.apply(null, p.map(function (q) { return q.x; }))), up = m[13] * k; // a sarokkitöltő csak az egyik végén lóg túl
    p = p.filter(function (q) { return Math.abs(q.x) <= half + 1; }).map(function (q) { return { x: Math.round(q.x), y: q.y + up }; });
    var ys = p.map(function (q) { return q.y; });
    return { kind: kind, half: half, base: Math.min.apply(null, ys), top: Math.max.apply(null, ys), hull: hull(p), o: { x: m[12] * k, y: m[14] * k }, x: { x: m[0], y: m[2] } };
  }
  // A pontok felső burka balról jobbra: a fal teteje akkor is, ha ablak van benne
  function hull(p) {
    var out = []; p.slice().sort(function (a, b) { return a.x - b.x || b.y - a.y; }).forEach(function (q) {
      if (out.length && q.x === out[out.length - 1].x) return;
      while (out.length > 1) { var a = out[out.length - 2], b = out[out.length - 1]; if ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) < 0) break; out.pop(); }
      out.push(q);
    });
    return out;
  }

  // ---- A szoba ----
  // A falak sorban, a szobából nézve jobbra haladva. { list, wide: volt-e nagy hézag }
  function ring(walls) {
    var from = walls.slice().sort(function (a, b) { return b.half - a.half; })[0], list = [from], wide = false, left = walls.filter(function (w) { return w !== from; });
    function end(w, s) { return { x: w.o.x + w.x.x * w.half * s, y: w.o.y + w.x.y * w.half * s }; }
    for (;;) {
      var e = end(list[list.length - 1], 1), far = function (w) { var s = end(w, -1); return Math.hypot(s.x - e.x, s.y - e.y); }, next = left.concat(list.length > 2 ? [from] : []).sort(function (a, b) { return far(a) - far(b); })[0];
      if (!next) return { list: list, wide: wide }; if (far(next) > GAP) wide = true; if (next === from) return { list: list, wide: wide };
      list.push(next); left.splice(left.indexOf(next), 1);
    }
  }

  /* buffer: a .usdz tartalma (ArrayBuffer), name: a szoba neve. { room: új szoba, notes: [mondat] }; ha nem olvasható, hibát dob magyar szöveggel.
     Az ajtó nyitásiránya nincs a fájlban, ezért ismeretlen marad. */
  ET.readScan = function (buffer, name) {
    var all = unzip(buffer).map(solid).filter(Boolean), walls = all.filter(function (s) { return s.kind === 'fal'; }), notes = [], room, skew = 0; if (walls.length < 3) fail('Nincs a fájlban szoba: legalább három fal kell.');
    var R = ring(walls), first = R.list[0], ax = first.x, ay = { x: 0 - ax.y, y: ax.x }, floor = Math.min.apply(null, walls.map(function (w) { return w.base; })), high = Math.max.apply(null, walls.map(function (w) { return w.top; }));
    function flat(p) { var x = p.x - first.o.x, y = p.y - first.o.y; return [x * ax.x + y * ax.y, x * ay.x + y * ay.y]; } // az 1. fal irányához forgatva
    if (R.list.length < walls.length) notes.push(walls.length - R.list.length + ' falat nem tudtam ehhez a szobához kötni, azok kimaradtak.');
    if (R.wide) notes.push('A beolvasott falak között nagy hézag volt, nézd meg az alaprajzot.');

    // Egyenes falak: dir: 0–3 negyedfordulat, line: a helye a rá merőleges tengelyen
    var runs = []; R.list.forEach(function (w) {
      var a = Math.atan2(w.x.x * ay.x + w.x.y * ay.y, w.x.x * ax.x + w.x.y * ax.y) / (Math.PI / 2), d = Math.round(a), o = flat(w.o), run = { dir: (d + 4) % 4, line: o[(d + 1) & 1], w: [w], half: w.half, end: o[d & 1] + w.half * (((d + 4) % 4) < 2 ? 1 : -1) }, last = runs[runs.length - 1];
      skew = Math.max(skew, Math.abs(a - d) * 90);
      if (last && last.dir === run.dir && Math.abs(last.line - run.line) < 50) { last.line = (last.line * last.half + run.line * w.half) / (last.half + w.half); last.half += w.half; last.w.push(w); last.end = run.end; } else runs.push(run); // kettőbe vágott egyenes fal
    });
    if (skew > 10) fail('A szobának ferde alaprajzú fala van. A program egyelőre csak derékszögű szobát kezel.');
    if (skew > 3) notes.push('Egy fal nem pontosan derékszögű, a rajzon derékszögű lett.');
    if (runs.length > 2 && runs[0].dir === runs[runs.length - 1].dir && Math.abs(runs[0].line - runs[runs.length - 1].line) < 50) { var tail = runs.pop(); runs[0].w = tail.w.concat(runs[0].w); }
    // két párhuzamos fal közé merőleges kerül: a beolvasásból kimaradt rövid falszakasz
    var sides = []; runs.forEach(function (r, i) {
      sides.push(r); var next = runs[(i + 1) % runs.length]; if ((r.dir - next.dir) % 2) return;
      var up = next.line > r.line; sides.push({ dir: r.dir % 2 ? (up ? 0 : 2) : (up ? 1 : 3), line: r.end, w: [] }); notes.push('Egy rövid falszakasz hiányzott a beolvasásból, pótoltam.');
    });

    // sarkok az 1. fal elejétől, egész centire
    var n = sides.length, corner = sides.map(function (s, i) { var p = sides[(i + n - 1) % n]; return s.dir % 2 ? { x: s.line, y: p.line } : { x: p.line, y: s.line }; }), zero = corner[0];
    corner = corner.map(function (c) { return { x: cm(c.x - zero.x), y: cm(c.y - zero.y) }; });
    room = ET.newRoom({ name: name || '', height: cm(high - floor), walls: sides.map(function (s, i) {
      var a = corner[i], b = corner[(i + 1) % n], len = (s.dir % 2 ? b.y - a.y : b.x - a.x) * (s.dir < 2 ? 1 : -1); if (len <= 0) fail('A beolvasott falak nem adnak ki zárt szobát.');
      return { len: len, turn: (sides[(i + 1) % n].dir - s.dir + 4) % 4 === 1 ? 'jobb' : 'bal' };
    }) });
    if (ET.roomShape(room).error) fail('A beolvasott falak nem adnak ki zárt szobát.');
    // egy pont távolsága az i. fal bal sarkától, a fal mentén
    function along(i, p) { var d = sides[i].dir, q = flat(p); return (d % 2 ? q[1] - zero.y : q[0] - zero.x) * (d < 2 ? 1 : -1) - (d % 2 ? corner[i].y : corner[i].x) * (d < 2 ? 1 : -1); }
    function clamp(v, max) { return Math.min(Math.max(v, 0), max); }

    all.forEach(function (o) {
      if (o.kind === 'fal') return; var best = -1, near = 500, width = cm(o.half * 2), q = flat(o.o);
      sides.forEach(function (s, i) { var u = along(i, o.o), off = Math.abs(q[s.dir % 2 ? 0 : 1] - s.line), turn = Math.abs((o.x.x * ax.x + o.x.y * ax.y) * (s.dir % 2 ? 0 : 1) + (o.x.x * ay.x + o.x.y * ay.y) * (s.dir % 2 ? 1 : 0)); if (turn > .7 && u > 0 && u < room.walls[i].len && off < near) { near = off; best = i; } });
      if (best < 0 || width > room.walls[best].len) { notes.push('Egy nyílást (' + ET.OPENINGS[o.kind].name.toLowerCase() + ') nem tudtam falhoz kötni, kimaradt.'); return; }
      var data = { type: o.kind, wall: room.walls[best].id, left: clamp(cm(along(best, o.o) - o.half), room.walls[best].len - width), width: width, height: cm(o.top - o.base) }; if (o.kind === 'ablak') data.sill = Math.max(0, cm(o.base - floor));
      if (o.kind === 'ajto') data.hinge = data.swing = null; room.openings.push(ET.newOpening(room, data));
    });

    // a falak teteje, ha nem mind a belmagasságig ér
    var tops = []; sides.forEach(function (s, i) {
      var pts = []; s.w.forEach(function (w) { w.hull.forEach(function (h) { pts.push({ at: clamp(cm(along(i, { x: w.o.x + w.x.x * h.x, y: w.o.y + w.x.y * h.x })), room.walls[i].len), height: cm(h.y - floor) }); }); });
      if (pts.some(function (q) { return room.height - q.height > 50; })) tops.push({ wall: room.walls[i].id, pts: pts });
    });
    if (tops.length) room.tops = tops;
    return { room: room, notes: notes.filter(function (x, i) { return notes.indexOf(x) === i; }) };
  };

  // A beolvasott ferde vagy alacsony falak szövege a szoba lapjára; null, ha nincs ilyen
  ET.slopeText = function (room) {
    var list = []; (room.tops || []).forEach(function (t) {
      var no = room.walls.map(function (w) { return w.id; }).indexOf(t.wall) + 1, h = t.pts.map(function (q) { return q.height; }), lo = Math.min.apply(null, h), hi = Math.max.apply(null, h); if (!no) return;
      list.push({ no: no, text: no + '. fal: ' + (hi - lo > 50 ? metres(lo) + ' és ' + metres(hi) + ' között' : metres(hi)) });
    });
    return list.length ? 'Ferde mennyezet. A falak beolvasott magassága: ' + list.sort(function (a, b) { return a.no - b.no; }).map(function (x) { return x.text; }).join('; ') + '. A program egyelőre mindenhol a legnagyobb belmagassággal számol, ezért a ferde résznél a szerelvények, a csövek magassága és a csőhossz eltérhet.' : null;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
