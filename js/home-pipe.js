/* Lakástervező – a csövek nyomvonala és hossza, képernyő nélkül (tests/home.test.js). Az adat alakja: js/home.js eleje (cső).

   Útvonalat a program nem talál ki: a két csomópont és a letett pontok között mindig egyenesen megy. Csak a felületváltás függőleges része
   számolt: a falról az aljzatba vagy a födémbe a fali pontnál (szerelvénynél) megy le vagy fel, ugyanott, ahol a pont van.
   Egy pontból a következőbe:
     fal:    ugyanazon a falon, a sarokban lévő pontnál a szomszéd falon, vagy a két szoba közös falán át
     aljzat: ET.PIPE_DEPTHS szerint a kész padló alatt; fodem: a szoba belmagassága fölött. Aljzatból födémbe csak falban lehet jutni.
   A hossz nem tárolódik, és nincs benne ráhagyás. */
(function (root) {
  'use strict';
  var ET = root.ET, uid = ET.util.uid;
  var ON = { ajto: 'ajtón', ablak: 'ablakon', atjaro: 'átjárón' };

  function layout(home) { return ET.homeLayout(home.rooms, home.links); }
  function pipeAt(home, id) { return (home.pipes || []).filter(function (c) { return c.id === id; })[0] || null; }
  function centi(mm) { return String(mm / 10).replace('.', ',') + ' cm'; }
  function n(v) { return typeof v === 'number'; }

  // A cső mélysége ebben a tervben, mm. on: 'aljzat' vagy 'fodem'
  ET.pipeDepth = function (home, on) { var own = home && home.depths && home.depths[on]; return n(own) ? own : ET.PIPE_DEPTHS[on]; };
  // Ennyivel megy az új fali cső a mennyezet alatt ebben a tervben, mm
  ET.pipeBelow = function (home) { return home && n(home.below) ? home.below : ET.PIPE_BELOW; };
  // Minden cső minden töréspontja: a tervben lévő objektumok
  ET.pipePoints = function (home) {
    return (home.pipes || []).reduce(function (l, c) { return c.runs.reduce(function (m, r) { return m.concat(r.pts); }, l); }, []);
  };
  /* Falhossz változása előtt hívandó; a visszaadott függvény utána: a fal végén, a sarokban lévő töréspontok ott maradnak a sarokban */
  ET.pipeCorners = function (home) {
    var len = {}, at = []; home.rooms.forEach(function (r) { r.walls.forEach(function (w) { len[w.id] = w; }); });
    ET.pipePoints(home).forEach(function (q) { var w = q.wall && len[q.wall]; if (w && w.len !== null && q.at === w.len) at.push({ q: q, w: w }); });
    return function () { at.forEach(function (x) { if (x.w.len !== null) x.q.at = x.w.len; }); };
  };

  /* Egy cső térbeli alakja, hossza és hibái. Nem módosít. lay: a most érvényes ET.homeLayout, ha már megvan. Rajzolás közben a b hiányozhat: a legutóbbi pontig mér.
       path:   [{ x, y, z }] a töréspontok sorban a csomópontokkal együtt (x, y az ET.homeLayout rajzán, z a kész padlótól; null: nem ismert magasság),
               vagy null, ha nem mindegyiknek ismert a helye, vagy valahol nem vezethető
       legs:   [{ on, from, to, len, slot }] az egyenes részek felületenként; a függőleges rész a padlónál és a mennyezetnél kettéválik: fal + aljzat vagy födém.
               len: null, ha nem ismert; nulla hosszú nincs köztük. slot: ide kerül a részen beszúrt pont (ET.addPipePoint)
       pts:    [{ id, run, i, on, x, y, z }] a letett pontok helye; x, y, z null, ha nem ismert
       by:     { fal, aljzat, fodem } hossz mm-ben, kerekítés és ráhagyás nélkül; null, ha azon a felületen valami nem ismert
       len:    a teljes nyers hossz, vagy null;  known: az ismert részek összege
       gaps:   [{ on, from, to, slot }] a két megálló közti részek, amelyek így nem vezethetők; csak rajzolni valók, a hosszban nincsenek benne
       issues: [{ code, level, text, pt }] pt: a hibás töréspont azonosítója
         'csomopont' (error): megszűnt vagy hiányzik az egyik vége
         'hianyos'   (warn):  nem ismert egy pont helye vagy a felület;  'magassag', 'belmagassag' (warn): hiányzik egy magasság
         'vastagsag' (warn):  ismeretlen vastagságú falon megy át;  'kulon' (warn): a két szoba egymáshoz képesti helye még nem ismert
         'szint'     (warn):  a födém a két szobában nem egy magasságban van, a különbség függőleges részként számít
         'sik'       (error): a két pont nem egy falon van;  'felulet' (error): így nem lehet felületet váltani
         'lelog', 'magas', 'kint' (error): egy pont a falon, a belmagasságon, a szobákon kívül esik;  'nulla' (error): nincs hossza
         'nyilas'    (error): ajtón, ablakon, átjárón megy át a falban; hiányzó magasságnál csak warn */
  ET.pipeShape = function (home, pipe, lay) {
    lay = lay || layout(home);
    var out = { path: [], legs: [], pts: [], by: { fal: 0, aljzat: 0, fodem: 0 }, len: 0, known: 0, gaps: [], issues: [] }, runs = pipe.runs, last = runs.length - 1;
    var sides = ET.wallSides(lay), contacts = ET.wallContacts(lay), said = {}, stops = [];
    function issue(code, level, text, pt) { var k = code + (code === 'nyilas' || pt ? text + (pt || '') : ''); if (said[k]) return; said[k] = true; out.issues.push({ code: code, level: level, text: text, pt: pt || null }); }
    function lost(on) { out.len = null; if (on) out.by[on] = null; }
    function broken() { out.path = null; out.len = null; }
    function side(id) { return sides.filter(function (s) { return s.id === id; })[0] || null; }

    // ---- A megállók: csomópontok és töréspontok ----
    function stop(f, kind, run, i, pt) {
      var it = lay.rooms.filter(function (x) { return x.room.id === f.room; })[0], room = home.rooms.filter(function (x) { return x.id === f.room; })[0], wall = kind === 'fal';
      var p = it && ET.fittingPlace(it, wall ? { on: 'fal', wall: f.wall, at: f.at } : { on: 'mennyezet', x: f.x, y: f.y }), name = pt ? 'egy töréspont' : 'a csomópont (' + ET.fittingName(f) + ')', H = room ? room.height : null;
      var s = { kind: kind, run: run, i: i, id: f.id, node: !pt, item: it, H: H, side: wall ? side(f.wall) : null, x: p ? p.x : null, y: p ? p.y : null, z: null };
      s.z = wall ? f.height : kind === 'mennyezet' ? H : level(s, kind); stops.push(s);
      if (pt) out.pts.push({ id: f.id, run: run, i: i, on: kind, x: s.x, y: s.y, z: s.z });
      if (!p) { issue('hianyos', 'warn', 'hiányzik ' + name + ' helye.', f.id); return; }
      if (wall && f.height === null) issue('magassag', 'warn', 'hiányzik ' + name + ' magassága.', f.id);
      if (!pt) return; // a szerelvény saját hibáit az ET.fittingIssues mondja meg
      if (wall && s.side && f.at > s.side.hi - s.side.lo) issue('lelog', 'error', 'egy töréspont ' + centi(f.at - s.side.hi + s.side.lo) + '-rel túl van a fal végén.', f.id);
      if (wall && H !== null && f.height !== null && f.height > H) issue('magas', 'error', 'egy töréspont ' + centi(f.height - H) + '-rel a belmagasság fölé ér.', f.id);
      if (!wall && !indoors(s)) issue('kint', 'error', 'egy töréspont a szobákon kívülre esik.', f.id);
    }
    // a felület magassága egy megálló szobájában
    function level(s, on) { return on === 'aljzat' ? 0 - ET.pipeDepth(home, 'aljzat') : s.H === null ? null : s.H + ET.pipeDepth(home, 'fodem'); }
    // valamelyik szobában vagy két szoba közti falban van; hiányos alakú szobánál nem dönthető el
    function indoors(p) {
      return lay.rooms.some(function (it) { return it.shape.area === null || ET.insideRoom(it.shape, p.x - it.x, p.y - it.y); }) || contacts.some(function (c) {
        var flat = c.a.axis === 'x', u = flat ? p.x : p.y, v = flat ? p.y : p.x; return u >= c.lo - c.gap && u <= c.hi + c.gap && v >= Math.min(c.a.at, c.b.at) && v <= Math.max(c.a.at, c.b.at);
      });
    }

    // ---- Egyenes részek ----
    function pt(x, y, z) { return { x: x, y: y, z: z }; }
    function leg(on, from, to, len, slot, wall) {
      if (len === 0) return; out.legs.push({ on: on, from: from, to: to, len: len, slot: slot });
      if (len === null) lost(on); else { out.known += len; if (out.len !== null) out.len += len; if (out.by[on] !== null) out.by[on] += len; }
      if (on === 'fal' && wall) holes(wall, from, to);
    }
    // Leágazás a megállótól az on felület szintjére (back: onnan fel a megállóhoz)
    function drop(s, on, slot, back) {
      if (s.kind === on) return; var edge = on === 'aljzat' ? 0 : s.H, z = level(s, on), depth = ET.pipeDepth(home, on), list = [];
      if (s.kind === 'fal') list.push(['fal', s.z, edge, s.z === null || edge === null ? null : Math.abs(edge - s.z), s.node ? { before: back ? last + 1 : 0 } : { run: s.run, i: back ? s.i : s.i + 1 }, s.side]);
      list.push([on, edge, z, depth, slot]); if (edge === null) issue('belmagassag', 'warn', 'hiányzik a belmagasság: ' + ET.roomLabel(home.rooms, s.item.room) + '.');
      if (back) list.reverse();
      list.forEach(function (l) { var a = pt(s.x, s.y, l[1]), b = pt(s.x, s.y, l[2]); leg(l[0], back ? b : a, back ? a : b, l[3], l[4], l[5]); });
      if (!back) go(pt(s.x, s.y, z));
    }
    function go(p) { if (out.path) out.path.push(p); }
    // Átmegy-e a vízszintes rész olyan közös falon, amelynek a vastagsága még nem ismert (a rajzon a két oldala összeér)
    function thin(P, Q) {
      return lay.issues.some(function (e) { return e.code === 'vastagsag' && contacts.some(function (c) {
        if (c.gap || e.rooms.indexOf(c.a.item.room.id) < 0 || e.rooms.indexOf(c.b.item.room.id) < 0) return false;
        var flat = c.a.axis === 'x', d = [P, Q].map(function (s) { var v = ((flat ? s.y : s.x) - c.a.at) * c.a.out; return v || (s.item === c.a.item ? -1e-9 : s.item === c.b.item ? 1e-9 : 0); }), u = [P, Q].map(function (s) { return flat ? s.x : s.y; });
        if (d[0] * d[1] >= 0) return false; var at = u[0] + (u[1] - u[0]) * d[0] / (d[0] - d[1]); return at >= c.lo && at <= c.hi;
      }); });
    }
    function flatLen(P, Q, dz) {
      if (P.item.group !== Q.item.group) { issue('kulon', 'warn', 'két olyan szoba között megy, amelyek egymáshoz képesti helye még nem ismert. Illeszd össze őket.'); return null; }
      if (thin(P, Q)) { issue('vastagsag', 'warn', 'olyan falon megy át, amelynek hiányzik a vastagsága.'); return null; }
      return dz === null ? null : Math.hypot(Q.x - P.x, Q.y - P.y, dz);
    }
    function onSide(s, p) { var u = s.axis === 'x' ? p.x : p.y; return (s.axis === 'x' ? p.y : p.x) === s.at && u >= s.lo && u <= s.hi; }
    function inWall(P, Q, slot) {
      var a = P.side, b = Q.side, dz = P.z === null || Q.z === null ? null : Q.z - P.z, near, mid;
      if (a.item.group === b.item.group && a !== b) near = contacts.filter(function (c) { return c.a.id === a.id && c.b.id === b.id || c.a.id === b.id && c.b.id === a.id; })[0];
      if (near) { // a közös falban a túloldallal szemközti pontig, onnan át a falon
        mid = pt(a.axis === 'x' ? Q.x : a.at, a.axis === 'x' ? a.at : Q.y, Q.z); leg('fal', pt(P.x, P.y, P.z), mid, dz === null ? null : Math.hypot(mid.x - P.x, mid.y - P.y, dz), slot, a);
        if (thin(P, Q)) issue('vastagsag', 'warn', 'olyan falon megy át, amelynek hiányzik a vastagsága.'); go(mid);
        if (near.gap || thin(P, Q)) leg('fal', mid, pt(Q.x, Q.y, Q.z), near.gap || null, slot, b); return true;
      }
      var line = a === b || onSide(a, Q) ? a : onSide(b, P) ? b : a.axis === b.axis && a.at === b.at && a.out === b.out && a.item.group === b.item.group && Math.max(a.lo, b.lo) - Math.min(a.hi, b.hi) <= ET.WALL_NEAR ? a : null;
      if (!line) { if (P.item.group !== Q.item.group) flatLen(P, Q, 0); else issue('sik', 'error', 'a falban két olyan pont között megy, amely nem egy falon van. Tegyél pontot a sarokba, vagy vezesd az aljzatban vagy a födémben.'); return false; }
      leg('fal', pt(P.x, P.y, P.z), pt(Q.x, Q.y, Q.z), flatLen(P, Q, dz), slot, line); return true;
    }
    function span(P, Q) {
      var ons = runs.slice(P.run, Q.run + 1).map(function (r) { return r.on; }), slabs = ons.filter(function (o, i) { return o !== 'fal' && ons.indexOf(o) === i; }), on = slabs[0] || 'fal', t = P.run + ons.indexOf(on), slot;
      if (!ons.length || ons.indexOf(null) >= 0) { broken(); return; } // a hiányzó felületet a cső egésze jelzi
      if (P.x === null || Q.x === null) { broken(); ons.forEach(lost); return; }
      slot = { run: t, i: t === P.run && !P.node ? P.i + 1 : t === Q.run && !Q.node ? Q.i : t === P.run ? 0 : runs[t].pts.length };
      function gap() { out.gaps.push({ on: on, from: pt(P.x, P.y, P.z), to: pt(Q.x, Q.y, Q.z), slot: slot }); }
      if (slabs.length > 1 || [P, Q].some(function (s) { return s.kind === 'mennyezet' && on !== 'fodem'; })) {
        issue('felulet', 'error', slabs.length > 1 ? 'az aljzatból a födémbe csak falban lehet jutni. Tegyél közéjük egy pontot a falra.' : 'a mennyezeti szerelvényhez a födémben kell érkeznie.'); broken(); ons.forEach(lost); gap(); return;
      }
      if (on === 'fal') { if (inWall(P, Q, slot)) go(pt(Q.x, Q.y, Q.z)); else { broken(); lost('fal'); gap(); } return; }
      drop(P, on, slot);
      var z = level(P, on), to = level(Q, on), mid = pt(Q.x, Q.y, z); leg(on, pt(P.x, P.y, z), mid, P.x === Q.x && P.y === Q.y ? 0 : flatLen(P, Q, 0), slot); go(mid);
      if (z !== to) { // a két szoba belmagassága eltér
        if (z === null || to === null) issue('belmagassag', 'warn', 'hiányzik a belmagasság: ' + ET.roomLabel(home.rooms, (z === null ? P : Q).item.room) + '.'); else issue('szint', 'warn', 'a födém a két szobában nem egy magasságban van. A különbség (' + centi(Math.abs(to - z)) + ') függőleges részként számít.');
        leg(on, mid, pt(Q.x, Q.y, to), z === null || to === null ? null : Math.abs(to - z), slot); go(pt(Q.x, Q.y, to));
      }
      drop(Q, on, slot, true); go(pt(Q.x, Q.y, Q.z));
    }

    // ---- Nyílások ----
    // A fal síkjában futó rész átmegy-e egy nyíláson. A fal túloldalán felvett nyílás is ugyanabban a falban van
    function holes(s, from, to) {
      var k = s.axis, a = from[k], b = to[k], blur = from.z === null || to.z === null;
      sides.forEach(function (w) {
        if (w.axis !== k || w.item.group !== s.item.group || w.at !== s.at && !contacts.some(function (c) { return (c.a.id === w.id && c.b.at === s.at || c.b.id === w.id && c.a.at === s.at) && c.a.axis === k; })) return;
        w.item.room.openings.forEach(function (o) {
          if (o.wall !== w.id || o.left === null || !o.width) return; var twin = ET.twinOf(home, o.id), u = w.start + w.step * o.left, v = u + w.step * o.width;
          if (said['o' + o.id] || twin && said['o' + twin.opening.id]) return;
          var low = !o.type || !ET.OPENINGS[o.type].sill ? 0 : n(o.sill) ? o.sill : null, top = low === null || o.height === null ? null : low + o.height, sure = !blur && low !== null && top !== null;
          if (!cuts([a, b, Math.min(u, v), Math.max(u, v)], blur ? [0, 0, -1, 1] : [from.z, to.z, low || 0, top === null ? Infinity : top])) return;
          said['o' + o.id] = true; out.issues.push({ code: 'nyilas', level: sure ? 'error' : 'warn', text: 'egy ' + (ON[o.type] || 'nyíláson') + ' megy át a falban.' + (sure ? '' : ' Ha nem, add meg a hiányzó magasságot.'), pt: null, opening: o.id });
        });
      });
    }
    // Van-e a szakasznak a téglalap belsejében is része; a szélén futó nem számít. Tengelyenként [honnan, hová, a téglalap két széle]
    function cuts(x, y) {
      var t0 = 0, t1 = 1, ok = [x, y].every(function (c) {
        var d = c[1] - c[0]; if (!d) return c[0] > c[2] && c[0] < c[3]; var p = (c[2] - c[0]) / d, q = (c[3] - c[0]) / d; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); return true;
      });
      return ok && (t0 < t1 || x[0] === x[1] && y[0] === y[1]);
    }

    var A = ET.fittingById(home, pipe.a), B = ET.fittingById(home, pipe.b);
    if (!A || !B) { issue('csomopont', 'error', A || B ? 'az egyik vége nincs szerelvényhez, dobozhoz vagy elosztóhoz kötve.' : 'egyik vége sincs szerelvényhez, dobozhoz vagy elosztóhoz kötve.'); }
    if (!runs.length || runs.some(function (r) { return !r.on; })) issue('hianyos', 'warn', 'nincs megadva, melyik felületen megy.');
    if (A) stop(A, A.on, 0, -1);
    runs.forEach(function (r, k) { r.pts.forEach(function (q, i) { stop(q, r.on || ('wall' in q ? 'fal' : 'fodem'), k, i, true); }); });
    if (B) stop(B, B.on, Math.max(last, 0), last < 0 ? 0 : runs[last].pts.length);
    if (stops[0] && stops[0].x !== null) go(pt(stops[0].x, stops[0].y, stops[0].z));
    stops.slice(1).forEach(function (q, i) { span(stops[i], q); });
    if (!A || !B) out.len = null; else if (out.len === 0) issue('nulla', 'error', 'nincs hossza: a két vége ugyanott van.');
    if (out.path) out.path = out.path.filter(function (p, i, l) { var q = l[i - 1]; return !q || p.x !== q.x || p.y !== q.y || p.z !== q.z; }); // ismétlődés nélkül
    return out;
  };
  ET.pipeIssues = function (home, pipe, lay) { return ET.pipeShape(home, pipe, lay).issues; };

  // ---- Műveletek. Mind { ok: true, pipe, point } vagy { ok: false, code, text }; elutasításkor semmi nem változik ----

  function no(code, text) { return { ok: false, code: code, text: text }; }
  var GONE = no('nincs', 'Ez a cső vagy pont már nincs meg.'), SPOT = 'Ez a hely nincs rajta egyik falon vagy szobán sem.', SAME = 'Ez a pont egybeesne a mellette lévővel.';
  // Ismert helyen van-e, és a felületéhez illik-e a pont
  function placed(home, on, q) {
    var r = home.rooms.filter(function (x) { return x.id === q.room; })[0]; if (!r || on === 'fal' !== (q.wall !== undefined)) return false;
    return on === 'fal' ? n(q.at) && q.at >= 0 && r.walls.some(function (w) { return w.id === q.wall; }) : n(q.x) && n(q.y);
  }
  function count(c) { return c.runs.reduce(function (s, r) { return s + r.pts.length; }, 0); }
  // Javítás és ellenőrzés mentés előtt. Hibátlanul: null
  function refuse(home, c) {
    var nodes = Object.create(null), was = count(c); ET.fittings(home).forEach(function (f) { nodes[f.id] = f.id; });
    if (!nodes[c.a] || !nodes[c.b]) return no('csomopont', 'A cső mindkét végének szerelvénynél, doboznál vagy elosztónál kell lennie.'); if (c.a === c.b) return no('ugyanaz', 'A cső két vége nem lehet ugyanaz a szerelvény.');
    if (!c.runs || !c.runs.length || c.runs.some(function (r) { return r.on !== 'fal' && !Object.prototype.hasOwnProperty.call(ET.PIPE_DEPTHS, r.on); })) return no('felulet', 'Válaszd ki, hol megy a cső: falban, aljzatban vagy födémben.');
    if (c.runs.some(function (r) { return r.pts.some(function (q) { return !placed(home, r.on, q); }); })) return no('hely', SPOT);
    ET.fixPipe(c, Object.create(null), ET.roomIndex(home), nodes); if (count(c) < was) return no('nulla', SAME);
    return ET.pipeShape(home, c).issues.some(function (e) { return e.code === 'nulla'; }) ? no('nulla', 'A cső két vége ugyanott van, így nincs hossza.') : null;
  }
  function edit(home, id, fn) {
    var old = pipeAt(home, id), c = old && ET.util.clone(old), res = c ? fn(c) : GONE; if (res && res.ok === false) return res;
    var bad = refuse(home, c); if (bad) return bad; home.pipes[home.pipes.indexOf(old)] = c; return { ok: true, pipe: c, point: res || null };
  }
  function find(c, pt) { for (var k = 0; k < c.runs.length; k++) for (var i = 0; i < c.runs[k].pts.length; i++) if (c.runs[k].pts[i].id === pt) return { run: c.runs[k], i: i }; return null; }

  // Új cső: data: { a, b, runs }. A pontoknak nem kell azonosító
  ET.addPipe = function (home, data) {
    var c = ET.util.clone(data); c.id = uid(); (c.runs || []).forEach(function (r) { r.pts = r.pts || []; r.pts.forEach(function (q) { q.id = uid(); }); });
    var bad = refuse(home, c); if (bad) return bad; (home.pipes = home.pipes || []).push(c); return { ok: true, pipe: c };
  };
  /* Pont beszúrása. slot: az ET.pipeShape egyik részének helye: { run, i } vagy { before: ennyiedik felület elé új }.
     place: { room, wall, at, height } a falon, { room, x, y } vízszintesen. on: a felülete; ha nincs megadva, a falon 'fal', különben a futásé, ahová kerül.
     Ha a felülete más, mint ahová kerül, ott a cső átvált rá, majd vissza */
  ET.addPipePoint = function (home, id, slot, place, on) {
    return edit(home, id, function (c) {
      var q = ET.util.clone(place), k = slot.before === undefined ? slot.run : slot.before, r = c.runs[k], near = r || c.runs[k - 1]; q.id = uid();
      on = on || (q.wall !== undefined ? 'fal' : near && near.on !== 'fal' ? near.on : null); if (!on || !near) return no('felulet', 'Válaszd ki, hol megy a cső: aljzatban vagy födémben.');
      if (slot.before !== undefined) c.runs.splice(k, 0, { on: on, pts: [q] });
      else if (r.on === on) r.pts.splice(slot.i, 0, q);
      else c.runs.splice(k + 1, 0, { on: on, pts: [q] }, { on: r.on, pts: r.pts.splice(slot.i) });
      return q;
    });
  };
  // place: csak a megváltozó mezők. A pont felülete nem változhat
  ET.movePipePoint = function (home, id, pt, place) {
    return edit(home, id, function (c) { var f = find(c, pt); if (!f) return GONE; var q = f.run.pts[f.i]; Object.keys(place).forEach(function (k) { q[k] = place[k]; }); q.id = pt; return q; });
  };
  ET.removePipePoint = function (home, id, pt) { return edit(home, id, function (c) { var f = find(c, pt); if (!f) return GONE; f.run.pts.splice(f.i, 1); }); };
  ET.removePipe = function (home, id) { var c = pipeAt(home, id); if (!c) return false; home.pipes.splice(home.pipes.indexOf(c), 1); return true; };

  // ---- Kézi rajzolás és húzás. A képernyőtől függetlenek: a 3D nézetből is hívhatók ----
  /* megálló = egy szerelvény vagy töréspont helye: { on: 'fal', room, wall, at, height } vagy { on: 'aljzat' | 'fodem' | 'mennyezet', room, x, y } */

  function itemOf(lay, id) { return lay.rooms.filter(function (it) { return it.room.id === id; })[0] || null; }
  // Egy megálló helye az ET.homeLayout rajzán: { x, y }, vagy null
  ET.pipeSpot = function (lay, s) { var it = s && itemOf(lay, s.room); return it ? ET.fittingPlace(it, s.on === 'fal' ? s : { on: 'mennyezet', x: s.x, y: s.y }) : null; };
  // A megállók sorban, a két csomóponttal; a hiányzó vég kimarad
  ET.pipeStops = function (home, c) {
    var A = ET.fittingById(home, c.a), B = ET.fittingById(home, c.b), list = c.runs.reduce(function (l, r) { return l.concat(r.pts.map(function (q) { return Object.assign({}, q, { on: r.on }); })); }, []);
    return (A ? [A] : []).concat(list, B ? [B] : []);
  };
  /* A rajz p pontjához tartozó hely az on felületen: { room, wall, at } vagy { room, x, y }, és { guides: [{ axis, at }] az igazodás vonalai }; null: nincs a közelében szoba.
     o: { snap: igazodjon-e, tol: ennyiről, mm, reach: a szobán kívül ennyire lehet, near: megállók, amelyekhez derékszögben igazodik, prefer: egyforma távolságnál ez a fal,
          grid: a kerekítés igazodás nélkül } */
  ET.aimPipe = function (home, lay, on, p, o) {
    var sides = ET.wallSides(lay), inside = lay.rooms.filter(function (it) { return it.shape.area !== null && ET.insideRoom(it.shape, p.x - it.x, p.y - it.y); }), guides = [], best = null, grid = o.snap ? ET.DRAW_GRID : o.grid || 10;
    sides.forEach(function (s) {
      if (inside.length && inside.indexOf(s.item) < 0) return; var u = p[s.axis], v = s.axis === 'x' ? p.y : p.x, d = Math.hypot(Math.max(s.lo - u, 0, u - s.hi), v - s.at) - ((o.prefer || []).indexOf(s.id) >= 0 ? 1 : 0); if (!best || d < best.d) best = { d: d, s: s };
    });
    if (!best || !inside.length && best.d > o.reach) return null;
    var near = (o.near || []).map(function (q) { return ET.pipeSpot(lay, q); }).filter(Boolean), it;
    // list: [{ v: ide, tol }]; a legközelebbi, amelyik a tűrésén belül van
    function pull(axis, v, list) {
      var hit = null; if (o.snap) list.forEach(function (c) { var d = Math.abs(c.v - v); if (d <= c.tol && (!hit || d < hit.d)) hit = { d: d, v: c.v }; });
      if (hit) guides.push({ axis: axis === 'x' ? 'y' : 'x', at: hit.v }); return hit ? hit.v : null;
    }
    function square(axis) { return near.map(function (q) { return { v: q[axis], tol: o.tol * 1.5 }; }); }
    if (on === 'fal') {
      var s = best.s, u = Math.min(Math.max(p[s.axis], s.lo), s.hi), len = s.hi - s.lo, fits = ET.fittings(home).filter(function (f) { return f.wall === s.id && n(f.at) && f.at <= len; }).map(function (f) { return { v: s.start + s.step * f.at, tol: o.tol }; });
      var got = pull(s.axis, u, square(s.axis).concat(fits, { v: s.lo, tol: o.tol }, { v: s.hi, tol: o.tol }).filter(function (c) { return c.v >= s.lo && c.v <= s.hi; }));
      return { place: { room: s.item.room.id, wall: s.id, at: got === null ? Math.min(Math.round((u - s.start) * s.step / grid) * grid, len) : Math.round((got - s.start) * s.step) }, guides: guides };
    }
    it = inside[0] || best.s.item; if (it.shape.area === null) return null; var q = { x: p.x, y: p.y }, core = null;
    if (!inside.length) q[best.s.axis] = Math.min(Math.max(q[best.s.axis], best.s.lo), best.s.hi), q[best.s.axis === 'x' ? 'y' : 'x'] = best.s.at;
    core = ET.roomPoint(it, q); core = ET.fittingPlace(it, { on: 'mennyezet', x: Math.round(core.x / grid) * grid, y: Math.round(core.y / grid) * grid }); // a rács a szoba sarkától indul
    ['x', 'y'].forEach(function (k) {
      var e = k === 'x' ? 'y' : 'x', walls = sides.filter(function (w) { return w.item === it && w.axis === e; }).map(function (w) { return { v: w.at, tol: o.tol }; }), all = ET.fittings(home).filter(function (f) { return f.room === it.room.id; }).map(function (f) { return ET.fittingPlace(it, f); }).filter(Boolean).map(function (f) { return { v: f[k], tol: o.tol }; });
      var hit = pull(k, q[k], square(k).concat(walls, all)); core[k] = hit === null ? core[k] : hit;
    });
    if (!ET.insideRoom(it.shape, core.x - it.x, core.y - it.y)) core = q; // a rács vagy a segédvonal kivinné a szobából
    core = ET.roomPoint(it, core); return { place: { room: it.room.id, x: Math.round(core.x), y: Math.round(core.y) }, guides: guides };
  };

  // A szomszédos falak közös sarka a P falán mérve, vagy null
  function cornerOf(home, P, Q) {
    var r = home.rooms.filter(function (x) { return x.id === P.room; })[0], w = r ? r.walls : [], i, j; if (P.on !== 'fal' || Q.on !== 'fal' || P.room !== Q.room || P.wall === Q.wall) return null;
    w.forEach(function (x, k) { if (x.id === P.wall) i = k; if (x.id === Q.wall) j = k; }); if (i === undefined || j === undefined || w[i].len === null || w[j].len === null) return null;
    if ((i + 1) % w.length === j) return P.at === w[i].len || Q.at === 0 ? null : { at: w[i].len, p: w[i].len - P.at, q: Q.at };
    if ((j + 1) % w.length === i) return P.at === 0 || Q.at === w[j].len ? null : { at: 0, p: P.at, q: w[j].len - Q.at }; return null;
  }
  function same(P, Q) { return P.room === Q.room && P.wall === Q.wall && P.at === Q.at && P.height === Q.height && P.x === Q.x && P.y === Q.y; }
  /* A falban P és Q közé kerülő töréspontok. A sarokban mindig van egy. h: ilyen magasan megy a cső; square: a két végén függőlegesen megy fel vagy le erre a
     magasságra, különben ferdén, egyenesen. Más felületen és egymástól független falak között üres */
  function between(home, P, Q, h, square) {
    if (P.on !== 'fal' || Q.on !== 'fal') return []; var c = cornerOf(home, P, Q), out = [], known = n(P.height) && n(Q.height);
    if (P.wall === Q.wall && P.at === Q.at) return [];
    function put(wall, at, height) { var q = { on: 'fal', room: wall.room, wall: wall.wall, at: at, height: height }; if (!same(out[out.length - 1] || P, q) && !same(q, Q)) out.push(q); }
    if (square && n(h) && n(P.height)) put(P, P.at, h);
    if (c) put(P, c.at, square ? h : known ? Math.round(P.height + (Q.height - P.height) * c.p / (c.p + c.q)) : null);
    if (square && n(h) && n(Q.height)) put(Q, Q.at, h);
    return out;
  }
  function bare(q) { return q.on === 'fal' ? { room: q.room, wall: q.wall, at: q.at, height: q.height } : { room: q.room, x: q.x, y: q.y }; }
  function join(runs, on, list) {
    runs = runs.map(function (r) { return { on: r.on, pts: r.pts.slice() }; }); var last = runs[runs.length - 1]; if (!last || last.on !== on) runs.push(last = { on: on, pts: [] });
    last.pts = last.pts.concat(list.map(bare)); return runs;
  }
  // A félkész cső (d: { a, runs }) magassága a falban ott, ahol tart; null: nem ismert
  ET.pipeLevel = function (home, d) { return ET.pipeStops(home, d).reduce(function (h, s) { return s.on === 'fal' && n(s.height) ? s.height : h; }, null); };
  /* A mennyezet alatt below mm-rel, a kész padlótól mérve: { height }; több szobánál az alacsonyabb szerint, hogy a cső vízszintes maradjon.
     Ahol nem számolható: { room: a szoba, code: 'belmagassag' (nem ismert) vagy 'alacsony', text } */
  ET.pipeUnder = function (home, ids, below) {
    var low = null, bad = null; home.rooms.forEach(function (r) {
      if (bad || ids.indexOf(r.id) < 0) return; var name = ET.roomLabel(home.rooms, r);
      if (r.height === null) bad = { room: r.id, code: 'belmagassag', text: 'Hiányzik a belmagasság: ' + name + '.' };
      else if (r.height <= below) bad = { room: r.id, code: 'alacsony', text: 'Ez több, mint a belmagasság (' + name + ': ' + centi(r.height) + ').' };
      else low = low === null ? r.height - below : Math.min(low, r.height - below);
    }); return bad || { height: low };
  };
  /* A félkész cső folytatása egy pontig (place: ET.aimPipe) vagy a to szerelvényig: az új runs; null: ott tart most is. on: a felület.
     o: { height: a falban ilyen magasan, null: ahogy eddig ment, square: lásd between } */
  ET.pipeTo = function (home, d, on, place, o) {
    var stops = ET.pipeStops(home, d), P = stops[stops.length - 1], h = n(o.height) ? o.height : ET.pipeLevel(home, d), Q = Object.assign({ on: on }, place); if (on === 'fal') Q.height = h;
    if (P.on === on && same(P, Q)) return null; return join(d.runs, on, (on === 'fal' ? between(home, P, Q, h, o.square) : []).concat(Q));
  };
  ET.pipeEnd = function (home, d, on, to, o) {
    var stops = ET.pipeStops(home, d), P = stops[stops.length - 1], h = n(o.height) ? o.height : ET.pipeLevel(home, d); return join(d.runs, on, on === 'fal' ? between(home, P, to, h, o.square) : []);
  };

  // Egy töréspont új helye; ha másik falra került, a sarokba is kerül pont
  ET.dragPipePoint = function (home, id, pt, place) {
    return edit(home, id, function (c) {
      var f = find(c, pt), k, i, q, stops; if (!f) return GONE; q = f.run.pts[f.i]; Object.keys(place).forEach(function (x) { q[x] = place[x]; });
      stops = ET.pipeStops(home, c); k = stops.map(function (s) { return s.id; }).indexOf(pt); i = f.i; if (f.run.on !== 'fal') return q;
      function add(P, Q, at) { if (!P || !Q) return 0; var l = between(home, P, Q, null, false).map(bare); l.forEach(function (x) { x.id = uid(); }); f.run.pts.splice.apply(f.run.pts, [at, 0].concat(l)); return l.length; }
      i += add(stops[k - 1], stops[k], i); add(stops[k], stops[k + 1], i + 1); return q;
    });
  };
  /* Egy szerelvény új helye. to: a megváltozó mezők: { at }, vagy az egész hely: { room, on, wall, at } vagy { room, on, x, y }. false, ha nem változott.
     A cső vége követi. Ha a szerelvény ugyanazon a falon marad, a fali cső pontosan fölötte vagy alatta lévő töréspontjai is vele mennek a
     magasságukon, így a szár függőleges marad; a többi pont nem mozdul. Másik falnál útvonalat nem talál ki: azt az ET.pipeShape jelzi */
  ET.moveFitting = function (home, id, to) {
    var f = ET.fittingById(home, id), was = f && Object.assign({}, f), moved = false, k; if (!f) return false;
    if (to.on && f.on !== to.on) { ['wall', 'at', 'height', 'x', 'y'].forEach(function (x) { delete f[x]; }); if (to.on === 'fal') f.height = ET.defaultHeight(home, f.kind); moved = true; }
    for (k in to) if (f[k] !== to[k]) { f[k] = to[k]; moved = true; }
    if (f.on === 'fal' && was.on === 'fal' && f.wall === was.wall && n(was.at) && n(f.at) && f.at !== was.at) (home.pipes || []).forEach(function (c) { if (c.a === id || c.b === id) plumb(home, c, f, was.at); });
    return moved;
  };
  // A c cső f szerelvénynél lévő függőleges szára a régi (at) helyéről a szerelvényhez
  function plumb(home, c, f, at) {
    var back = c.b === f.id, r = c.runs[back ? c.runs.length - 1 : 0], l, k = 0, top, twin, end; if (!r || r.on !== 'fal') return;
    l = back ? r.pts.slice().reverse() : r.pts.slice(); while (k < l.length && l[k].wall === f.wall && l[k].at === at) k++; if (!k) return;
    top = l[k - 1]; end = k === l.length && c.runs.length === 1 && ET.fittingById(home, back ? c.a : c.b);
    if (end && end.on === 'fal' && end.wall === f.wall && end.at === at && end.height !== top.height) { twin = Object.assign({}, top); twin.id = uid(); l.push(twin); } // a szár a másik szerelvényé is: ott is marad egy
    l.slice(0, k).forEach(function (q) { q.at = f.at; });
    if (l[k] && same(top, l[k])) l.splice(k - 1, 1); // egybeesne a következővel
    r.pts = back ? l.reverse() : l;
  }
  /* Azoknak a csöveknek az azonosítói, amelyek másképp mennek, mint eddig, ha a szobák helye vagy fala változott. was, now: az előtte és utána érvényes
     ET.homeLayout, own: a módosított szoba. A közös fal túloldalán vezetett cső is ilyen: a másik szoba nyílásán is átmehet */
  ET.pipesMoved = function (home, was, now, own) {
    var set = {}, near = {}; set[own] = true;
    now.rooms.forEach(function (it) { var o = itemOf(was, it.room.id); if (!o || o.x !== it.x || o.y !== it.y || o.rot !== it.rot) set[it.room.id] = true; });
    [was, now].forEach(function (lay) { ET.wallContacts(lay).forEach(function (c) { var a = c.a.item.room.id, b = c.b.item.room.id; if (set[a]) near[b] = true; if (set[b]) near[a] = true; }); });
    return ET.pipesLost(home, function (q) { return set[q.room] || near[q.room]; }).map(function (c) { return c.id; });
  };
  // A falban futó részek megállói futásonként, a szomszédos fali szerelvénnyel együtt: [[megálló]]
  function wallRuns(home, c) {
    var A = ET.fittingById(home, c.a), B = ET.fittingById(home, c.b); return c.runs.map(function (r, k) {
      return r.on !== 'fal' ? [] : (k || !A || A.on !== 'fal' ? [] : [A]).concat(r.pts.map(function (q) { return Object.assign({}, q, { on: 'fal' }); }), k < c.runs.length - 1 || !B || B.on !== 'fal' ? [] : [B]);
    });
  }
  /* Milyen magasan megy egy cső a falban: { height: a padlótól, under: a mennyezet alatt }; null, ha nem ismert vagy nem mindenhol ugyanannyi (mixed: true).
     null, ha a falban csak függőleges része van: annak nincs magassága */
  ET.pipeHeight = function (home, c) {
    var list = [], can = false, H = {}; home.rooms.forEach(function (r) { H[r.id] = r.height; });
    wallRuns(home, c).forEach(function (l, k) {
      var pts = c.runs[k].pts; if (!l.length || l.length > pts.length && l.every(function (q) { return q.wall === l[0].wall && q.at === l[0].at; })) return; // csak függőleges
      can = true; list = list.concat(pts.length ? pts : l);
    }); if (!can) return null;
    function one(f) { var v = f(list[0]); return list.every(function (q) { return f(q) === v; }) ? v : null; }
    var h = one(function (q) { return q.height; }), u = one(function (q) { return n(H[q.room]) && n(q.height) ? H[q.room] - q.height : null; });
    return { height: h, under: u, mixed: h === null && u === null && list.every(function (q) { return n(q.height); }), rooms: list.map(function (q) { return q.room; }).filter(function (r, i, l) { return l.indexOf(r) === i; }) };
  };
  /* Az egész cső fali részei új magasságra, a szerelvényeknél függőleges fel- vagy leállással. to: { height } a kész padlótól vagy { below } a mennyezet alatt.
     A töréspontok a helyükön maradnak; ami így egybeesne, az összevonva */
  ET.setPipeHeight = function (home, id, to) {
    return edit(home, id, function (c) {
      var bad = null; function level(ids) { if (n(to.height)) return to.height; var u = ET.pipeUnder(home, ids, to.below); if (u.code) bad = bad || u; return u.code ? null : u.height; }
      wallRuns(home, c).forEach(function (l, k) {
        if (!l.length) return; var own = c.runs[k].pts.map(function (q) { return q.id; }), out = [];
        l.forEach(function (q, i) {
          var P = l[i - 1], mine = own.indexOf(q.id) >= 0; if (mine) q.height = level([q.room]); if (bad) return;
          if (P) between(home, P, q, level([P.room, q.room]), true).forEach(function (x) { x.id = uid(); out.push(x); });
          if (mine && !same(out[out.length - 1] || P || {}, q)) out.push(q);
        });
        var end = l[l.length - 1]; if (own.indexOf(end.id) < 0) while (out.length && same(out[out.length - 1], end)) out.pop(); // ami a szerelvénynél van, fölösleges
        c.runs[k].pts = out.map(function (q) { var b = bare(q); b.id = q.id; return b; });
      }); return bad ? no(bad.code, bad.text) : undefined;
    });
  };
  /* Egy töréspont másik felületre. Aljzatból födémbe (és vissza) csak falban lehet jutni, ezért ilyenkor az egész futás vált: { …, whole: true }.
     lay: a most érvényes ET.homeLayout. A falra kerülő pont magassága a szomszédos fali megállóé, ha van, különben nem ismert */
  ET.setPipePointOn = function (home, id, pt, on, lay) {
    var c = pipeAt(home, id), f = c && find(c, pt), was = f && f.run.on, whole = false, res; if (!f) return GONE; if (was === on) return { ok: true, pipe: c, point: f.run.pts[f.i] };
    res = edit(home, id, function (c) {
      var f = find(c, pt), k = c.runs.indexOf(f.run), q = f.run.pts[f.i], at, got, list, r = f.run; if (was !== 'fal' && on !== 'fal') { r.on = on; whole = r.pts.length > 1; return q; }
      at = ET.pipeSpot(lay, Object.assign({}, q, { on: was })); got = at && ET.aimPipe(home, lay, on, at, { snap: false, grid: 1, reach: Infinity }); if (!got) return no('hely', SPOT);
      if (on === 'fal') { list = ET.pipeStops(home, c); got.place.height = null; var i = list.map(function (s) { return s.id; }).indexOf(pt); [list[i + 1], list[i - 1]].forEach(function (s) { if (s && s.on === 'fal' && n(s.height)) got.place.height = s.height; }); }
      got = got.place; got.id = pt; c.runs.splice(k, 1, /* előtte és utána a cső ott megy, ahol eddig */ { on: was, pts: r.pts.slice(0, f.i) }, { on: on, pts: [got] }, { on: was, pts: r.pts.slice(f.i + 1) });
      return got;
    });
    if (res.ok) res.whole = whole; return res;
  };
  // A cső mélysége a tervben, mm; null vagy az alapérték: a tervben nincs átírva. false, ha nem változott
  ET.setPipeDepth = function (home, on, mm) {
    var d = Object.assign({}, home.depths), to = mm === ET.PIPE_DEPTHS[on] ? null : mm; if ((n(d[on]) ? d[on] : null) === to) return false;
    if (to === null) delete d[on]; else d[on] = to; if (Object.keys(d).length) home.depths = d; else delete home.depths; return true;
  };

  // Az új fali cső alapmagassága a tervben; null vagy az alapérték: nincs átírva. false, ha nem változott
  ET.setPipeBelow = function (home, mm) {
    var to = mm === ET.PIPE_BELOW ? null : mm; if ((n(home.below) ? home.below : null) === to) return false;
    if (to === null) delete home.below; else home.below = to; return true;
  };

  // Mennyivel vastagabb vagy vékonyabb a rajzolt vonala a 20-asénál; méret nélkül a szokásos. Csak rajzi érték
  ET.pipeWeight = function (size) { return size ? Math.min(1.8, Math.max(.7, size / 20)) : 1; };
  // A csövek mérete, egész mm; null: nincs megadva. A megváltozott csövek számát adja vissza
  ET.setPipeSize = function (home, ids, mm) {
    return (home.pipes || []).filter(function (c) {
      if (ids.indexOf(c.id) < 0 || (c.size === undefined ? null : c.size) === mm) return false; if (mm === null) delete c.size; else c.size = mm; return true;
    }).length;
  };
  /* A csőhöz szerelvényeken, dobozokon át kapcsolódó, méret nélküli csövek azonosítói. Az elosztón és a már megadott méretű csövön nem megy tovább:
     ott a többi kör csövei találkoznak */
  ET.pipesUnsized = function (home, id) {
    var out = [], seen = {}, todo = [id], c;
    function open(f) { return f && !ET.FITTINGS[f.kind].single; }
    while (todo.length) {
      c = pipeAt(home, todo.pop()); if (!c) continue;
      [c.a, c.b].forEach(function (n) {
        if (seen[n] || !open(ET.fittingById(home, n))) return; seen[n] = true;
        home.pipes.forEach(function (x) { if (x.id !== id && x.size === undefined && (x.a === n || x.b === n) && out.indexOf(x.id) < 0) { out.push(x.id); todo.push(x.id); } });
      });
    }
    return out;
  };

  // ---- Törlés más miatt ----

  // Azok a csövek, amelyek megszűnnének, ha a test szerinti szerelvények és töréspontok (id, room, wall) eltűnnek
  ET.pipesLost = function (home, test) {
    return (home && home.pipes || []).filter(function (c) { return ET.fittings(home).some(function (f) { return (f.id === c.a || f.id === c.b) && test(f); }) || c.runs.some(function (r) { return r.pts.some(test); }); });
  };
  // Akinek megszűnt a csomópontja, vagy egy pontjának a szobája, fala, az is törlődik; a töröltek listáját adja vissza. Az ET.dropFittings után hívandó
  ET.dropPipes = function (home) {
    if (!home.pipes) return []; var where = ET.roomIndex(home), gone = [];
    home.pipes = home.pipes.filter(function (c) {
      var ok = ET.fittingById(home, c.a) && ET.fittingById(home, c.b) && c.runs.every(function (r) { return r.pts.every(function (q) { return q.room === null || where[q.room] && (!q.wall || where[q.room].walls[q.wall]); }); });
      if (!ok) gone.push(c); return ok;
    });
    return gone;
  };
  // „Elosztószekrény – Dugalj”; két szoba között a szobákkal együtt
  ET.pipeName = function (home, c) {
    var e = [c.a, c.b].map(function (id) { return ET.fittingById(home, id); }), two = e[0] && e[1] && e[0].room !== e[1].room;
    return e.map(function (f) { var r = f && home.rooms.filter(function (x) { return x.id === f.room; })[0]; return !f ? 'hiányzó szerelvény' : ET.fittingName(f) + (f.name && f.kind !== 'egyeb' ? ' „' + f.name + '”' : '') + (two && r ? ' (' + ET.roomLabel(home.rooms, r) + ')' : ''); }).join(' – ');
  };
  // „2 cső (Elosztószekrény – Dugalj; Dugalj – Mennyezeti lámpa)”, háromnál több esetén „és még …”
  ET.pipeSum = function (home, list) {
    return !list.length ? '' : list.length + ' cső (' + list.slice(0, 3).map(function (c) { return ET.pipeName(home, c); }).join('; ') + (list.length > 3 ? ' és még ' + (list.length - 3) : '') + ')';
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
