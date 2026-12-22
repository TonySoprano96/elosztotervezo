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
    var out = { path: [], legs: [], pts: [], by: { fal: 0, aljzat: 0, fodem: 0 }, len: 0, known: 0, issues: [] }, runs = pipe.runs, last = runs.length - 1;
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
      if (slabs.length > 1 || [P, Q].some(function (s) { return s.kind === 'mennyezet' && on !== 'fodem'; })) {
        issue('felulet', 'error', slabs.length > 1 ? 'az aljzatból a födémbe csak falban lehet jutni. Tegyél közéjük egy pontot a falra.' : 'a mennyezeti szerelvényhez a födémben kell érkeznie.'); broken(); ons.forEach(lost); return;
      }
      slot = { run: t, i: t === P.run && !P.node ? P.i + 1 : t === Q.run && !Q.node ? Q.i : t === P.run ? 0 : runs[t].pts.length };
      if (on === 'fal') { if (inWall(P, Q, slot)) go(pt(Q.x, Q.y, Q.z)); else { broken(); lost('fal'); } return; }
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
