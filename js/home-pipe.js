/* Lakástervező – a csövek nyomvonala és hossza, képernyő nélkül (tests/home.test.js). Az adat alakja: js/home.js eleje (cső).

   Útvonalat a program nem talál ki: a cső a tárolt töréspontok között egyenesen megy. Rajzoláskor és húzáskor a felhasználó két pontja közé a
   program teszi be a sarkokat, hogy a cső a fal mentén, illetve 90 fokban menjen (ET.pipeStep, „Derékszög” rész). A felületváltás függőleges része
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
  /* Milyen magasra kerül egy új kötődoboz a falon (Szilveszter, 2026-12-28: „első alkalomra” ott, ahol a csövezés megy). to: { room, wall, at }.
     Ha ott már vízszintes cső fut a falban, annak a magassága (többnél az alapértékhez közelebbi), különben az új fali csöveké, a mennyezet alatt; null, ha a belmagasság sem ismert */
  ET.boxHeight = function (home, to) {
    var base = ET.pipeUnder(home, [to.room], ET.pipeBelow(home)).height, lay, it, p, best = null; base = n(base) ? base : null;
    if (n(to.at) && (home.pipes || []).some(function (c) { return c.runs.some(function (r) { return r.on === 'fal'; }); })) {
      lay = layout(home); it = lay.rooms.filter(function (i) { return i.room.id === to.room; })[0]; p = it && ET.fittingPlace(it, { on: 'fal', wall: to.wall, at: to.at });
      if (p) home.pipes.forEach(function (c) {
        if (c.runs.some(function (r) { return r.on === 'fal'; })) ET.pipeShape(home, c, lay).legs.forEach(function (l) {
          var a = l.from, b = l.to; if (l.on !== 'fal' || !n(a.z) || a.z !== b.z || Math.min(a.x, b.x) > p.x + 1 || Math.max(a.x, b.x) < p.x - 1 || Math.min(a.y, b.y) > p.y + 1 || Math.max(a.y, b.y) < p.y - 1) return;
          if (best === null || base !== null && Math.abs(a.z - base) < Math.abs(best - base)) best = a.z;
        });
      });
    }
    return best === null ? base : best;
  };
  // ---- A falak a rajzon ----
  // Amire az útvonalhoz szükség van az ET.homeLayout-ból
  function around(lay) { return { lay: lay, sides: ET.wallSides(lay), contacts: ET.wallContacts(lay) }; }
  function sideOf(cx, id) { return cx.sides.filter(function (s) { return s.id === id; })[0] || null; }
  function onSide(s, p) { var u = s.axis === 'x' ? p.x : p.y; return (s.axis === 'x' ? p.y : p.x) === s.at && u >= s.lo && u <= s.hi; }
  // Ugyanabban a vonalban folytatódik-e a két fal
  function inLine(a, b) { return a.axis === b.axis && a.at === b.at && a.out === b.out && a.item.group === b.item.group && Math.max(a.lo, b.lo) - Math.min(a.hi, b.hi) <= ET.WALL_NEAR; }
  // Hogyan futhat a falban P-ből (az a falon) Q-ba (a b falon): { near: a közös faluk } át a falon, { line: a fal } a síkjában, vagy null
  function wallLine(cx, a, b, P, Q) {
    var near = a !== b && a.item.group === b.item.group && cx.contacts.filter(function (c) { return c.a.id === a.id && c.b.id === b.id || c.a.id === b.id && c.b.id === a.id; })[0];
    if (near) return { near: near }; var line = a === b || onSide(a, Q) ? a : onSide(b, P) ? b : inLine(a, b) ? a : null; return line && { line: line };
  }
  // Lemarad-e a falról a cső a P és Q fali megálló közt; p, q: a rajzi helyük
  function wallCut(cx, P, Q, p, q) {
    var a = sideOf(cx, P.wall), b = sideOf(cx, Q.wall), w; p = p || ET.pipeSpot(cx.lay, P); q = q || ET.pipeSpot(cx.lay, Q); w = a && b && p && q && wallLine(cx, a, b, p, q);
    return !w || !!w.near && (q[a.axis] < a.lo || q[a.axis] > a.hi);
  }
  // Valamelyik szobában vagy két szoba közti falban van-e; hiányos alakú szobánál nem dönthető el, ott igaz
  function indoors(cx, p) {
    return cx.lay.rooms.some(function (it) { return it.shape.area === null || ET.insideRoom(it.shape, p.x - it.x, p.y - it.y); }) || cx.contacts.some(function (c) {
      var flat = c.a.axis === 'x', u = flat ? p.x : p.y, v = flat ? p.y : p.x; return u >= c.lo - c.gap && u <= c.hi + c.gap && v >= Math.min(c.a.at, c.b.at) && v <= Math.max(c.a.at, c.b.at);
    });
  }
  /* A P és Q megálló közti rész felülete: { on, ons: minden érintett futásé, slabs: köztük az aljzat és a födém, slot: ide kerül a beszúrt pont }.
     A megállókon: run, i, node (ET.pipeShape) */
  function seam(runs, P, Q) {
    var ons = runs.slice(P.run, Q.run + 1).map(function (r) { return r.on; }), slabs = ons.filter(function (o, i) { return o !== 'fal' && ons.indexOf(o) === i; }), on = slabs[0] || 'fal', t = P.run + ons.indexOf(on);
    return { on: on, ons: ons, slabs: slabs, slot: { run: t, i: t === P.run && !P.node ? P.i + 1 : t === Q.run && !Q.node ? Q.i : t === P.run || !runs[t] ? 0 : runs[t].pts.length } };
  }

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
    var cx = around(lay), sides = cx.sides, contacts = cx.contacts, said = {}, stops = [];
    function issue(code, level, text, pt) { var k = code + (code === 'nyilas' || pt ? text + (pt || '') : ''); if (said[k]) return; said[k] = true; out.issues.push({ code: code, level: level, text: text, pt: pt || null }); }
    function lost(on) { out.len = null; if (on) out.by[on] = null; }
    function broken() { out.path = null; out.len = null; }

    // ---- A megállók: csomópontok és töréspontok ----
    function stop(f, kind, run, i, pt) {
      var it = lay.rooms.filter(function (x) { return x.room.id === f.room; })[0], room = home.rooms.filter(function (x) { return x.id === f.room; })[0], wall = kind === 'fal';
      var p = it && ET.fittingPlace(it, wall ? { on: 'fal', wall: f.wall, at: f.at } : { on: 'mennyezet', x: f.x, y: f.y }), name = pt ? 'egy töréspont' : 'a csomópont (' + ET.fittingName(f) + ')', H = room ? room.height : null;
      var s = { kind: kind, run: run, i: i, id: f.id, node: !pt, item: it, H: H, side: wall ? sideOf(cx, f.wall) : null, x: p ? p.x : null, y: p ? p.y : null, z: null };
      s.z = wall ? f.height : kind === 'mennyezet' ? H : level(s, kind); stops.push(s);
      if (pt) out.pts.push({ id: f.id, run: run, i: i, on: kind, x: s.x, y: s.y, z: s.z });
      if (!p) { issue('hianyos', 'warn', 'hiányzik ' + name + ' helye.', f.id); return; }
      if (wall && f.height === null) issue('magassag', 'warn', 'hiányzik ' + name + ' magassága.', f.id);
      if (!pt) return; // a szerelvény saját hibáit az ET.fittingIssues mondja meg
      if (wall && s.side && f.at > s.side.hi - s.side.lo) issue('lelog', 'error', 'egy töréspont ' + centi(f.at - s.side.hi + s.side.lo) + '-rel túl van a fal végén.', f.id);
      if (wall && H !== null && f.height !== null && f.height > H) issue('magas', 'error', 'egy töréspont ' + centi(f.height - H) + '-rel a belmagasság fölé ér.', f.id);
      if (!wall && !indoors(cx, s)) issue('kint', 'error', 'egy töréspont a szobákon kívülre esik.', f.id);
    }
    // a felület magassága egy megálló szobájában
    function level(s, on) { return on === 'aljzat' ? 0 - ET.pipeDepth(home, 'aljzat') : s.H === null ? null : s.H + ET.pipeDepth(home, 'fodem'); }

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
    // Átmegy-e a vízszintes rész olyan közös falon, amelynek a vastagsága még nem ismert (a rajzon a két oldala összeér). Válaszfalnál a külső falak helye
    // biztos, a hossz ezért a vastagságtól nem függ
    function thin(P, Q) {
      return lay.issues.some(function (e) { return e.code === 'vastagsag' && contacts.some(function (c) {
        if (c.gap || ET.splitOf(home, c.a.id) || ET.splitOf(home, c.b.id) || e.rooms.indexOf(c.a.item.room.id) < 0 || e.rooms.indexOf(c.b.item.room.id) < 0) return false;
        var flat = c.a.axis === 'x', d = [P, Q].map(function (s) { var v = ((flat ? s.y : s.x) - c.a.at) * c.a.out; return v || (s.item === c.a.item ? -1e-9 : s.item === c.b.item ? 1e-9 : 0); }), u = [P, Q].map(function (s) { return flat ? s.x : s.y; });
        if (d[0] * d[1] >= 0) return false; var at = u[0] + (u[1] - u[0]) * d[0] / (d[0] - d[1]); return at >= c.lo && at <= c.hi;
      }); });
    }
    function flatLen(P, Q, dz) {
      if (P.item.group !== Q.item.group) { issue('kulon', 'warn', 'két olyan szoba között megy, amelyek egymáshoz képesti helye még nem ismert. Illeszd össze őket.'); return null; }
      if (thin(P, Q)) { issue('vastagsag', 'warn', 'olyan falon megy át, amelynek hiányzik a vastagsága.'); return null; }
      return dz === null ? null : Math.hypot(Q.x - P.x, Q.y - P.y, dz);
    }
    function inWall(P, Q, slot) {
      var a = P.side, b = Q.side, dz = P.z === null || Q.z === null ? null : Q.z - P.z, way = wallLine(cx, a, b, P, Q), near = way && way.near, line = way && way.line, mid;
      if (near) { // a közös falban a túloldallal szemközti pontig, onnan át a falon
        mid = pt(a.axis === 'x' ? Q.x : a.at, a.axis === 'x' ? a.at : Q.y, Q.z); leg('fal', pt(P.x, P.y, P.z), mid, dz === null ? null : Math.hypot(mid.x - P.x, mid.y - P.y, dz), slot, a);
        if (thin(P, Q)) issue('vastagsag', 'warn', 'olyan falon megy át, amelynek hiányzik a vastagsága.'); go(mid);
        if (near.gap || thin(P, Q)) leg('fal', mid, pt(Q.x, Q.y, Q.z), near.gap || null, slot, b); return true;
      }
      if (!line) { if (P.item.group !== Q.item.group) flatLen(P, Q, 0); else issue('sik', 'error', 'a falban két olyan pont között megy, amely nem egy falon van. Tegyél pontot a sarokba, vagy vezesd az aljzatban vagy a födémben.'); return false; }
      leg('fal', pt(P.x, P.y, P.z), pt(Q.x, Q.y, Q.z), flatLen(P, Q, dz), slot, line); return true;
    }
    function span(P, Q) {
      var m = seam(runs, P, Q), ons = m.ons, slabs = m.slabs, on = m.on, slot = m.slot;
      if (!ons.length || ons.indexOf(null) >= 0) { broken(); return; } // a hiányzó felületet a cső egésze jelzi
      if (P.x === null || Q.x === null) { broken(); ons.forEach(lost); return; }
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
  // shape: ha már megvan. Az útvonal hibái után az, ha a vezetékek nem férnek a csőbe (js/home-wire.js)
  ET.pipeIssues = function (home, pipe, lay, shape) { return (shape || ET.pipeShape(home, pipe, lay)).issues.concat(ET.fillIssues(pipe)); };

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

  function same(P, Q) { return P.room === Q.room && P.wall === Q.wall && P.at === Q.at && P.height === Q.height && P.x === Q.x && P.y === Q.y; }
  function bare(q) { return q.on === 'fal' ? { room: q.room, wall: q.wall, at: q.at, height: q.height } : { room: q.room, x: q.x, y: q.y }; }
  function join(runs, on, list) {
    runs = runs.map(function (r) { return { on: r.on, pts: r.pts.slice() }; }); var last = runs[runs.length - 1]; if (!last || last.on !== on) runs.push(last = { on: on, pts: [] });
    last.pts = last.pts.concat(list.map(bare)); return runs;
  }

  // ---- Derékszög: ami a felhasználó két pontja közé kerül ----
  /* A falban a cső a falakon körbe megy, vízszintesen és függőlegesen; a födémben mindig, az aljzatban csövenként választhatóan (pipe.way) a falakkal
     párhuzamosan, 90 fokos töréssel. Teljes nyomvonalat egyik sem tervez: ahol két pont között nem egyértelmű az út, közbülső pontot kér.
     hely = { room, x, y } vagy { room, wall, at, height }, az on mezővel együtt megálló */
  ET.PIPE_STEP = 50; // mm; ennél kisebb eltérésnél nincs lépcső, a cső egyenesen megy. Csak rajzi érték
  function straight(dx, dy) { var a = Math.min(Math.abs(dx), Math.abs(dy)), b = Math.max(Math.abs(dx), Math.abs(dy)); return !a || a <= ET.PIPE_STEP && a * 10 <= b; }

  // Merre mehet a fal mentén egy szobában a w[i].at-től a w[j]-ig, a dir (1 | -1) irányban: { pts: a sarkok, len }, vagy null, ha hiányos a szoba
  function ring(it, P, Q, dir) {
    var w = it.room.walls, n = w.length, ids = w.map(function (x) { return x.id; }), k = ids.indexOf(P.wall), j = ids.indexOf(Q.wall), at = P.at, len = 0, pts = [];
    if (k < 0 || j < 0) return null; if (k === j && (Q.at - at) * dir >= 0) return { pts: pts, len: Math.abs(Q.at - at) };
    do {
      if (w[k].len === null || it.shape.area === null && k === (dir > 0 ? n - 1 : 0)) return null; // a nyitott alaknál nincs átmenet az utolsó és az első fal közt
      len += dir > 0 ? w[k].len - at : at; pts.push({ on: 'fal', room: it.room.id, wall: w[k].id, at: dir > 0 ? w[k].len : 0 }); k = (k + dir + n) % n; if (w[k].len === null) return null; at = dir > 0 ? 0 : w[k].len;
    } while (k !== j);
    return { pts: pts, len: len + Math.abs(Q.at - at) };
  }
  /* A P és Q fali megálló közti lehetséges utak h magasságban, a rövidebb elöl, utána a másik irányba menő: [{ pts, len }]; vagy { text }, ha nem egyértelmű */
  function wallWays(cx, P, Q, h) {
    var A = itemOf(cx.lay, P.room), B = itemOf(cx.lay, Q.room), a = sideOf(cx, P.wall), b = sideOf(cx, Q.wall), list = [], cs, hits;
    if (P.wall === Q.wall && P.at === Q.at) return [{ pts: [], len: 0 }];
    if (!A || !B || !a || !b || !n(P.at) || !n(Q.at)) return { text: 'Nem ismert a fal helye. Előbb pótold a szoba hiányzó méretét.' };
    function along(s, at) { return s.start + s.step * at; }
    if (A === B) {
      [1, -1].forEach(function (d) { var r = ring(A, P, Q, d); if (r) list.push({ list: r.pts, len: r.len, key: d }); });
      if (!list.length) return { text: 'A szoba egyik fala még hiányzik, ezért nem tudni, merre menjen a cső. Tegyél pontot a sarokba.' };
    } else {
      if (A.group !== B.group) return { text: 'A két szoba egymáshoz képesti helye még nem ismert. Illeszd össze őket, vagy vezesd a csövet másik pontig.' };
      if (inLine(a, b)) list.push({ list: [], len: Math.abs(along(b, Q.at) - along(a, P.at)), key: 0 });
      cs = cx.contacts.filter(function (c) { return c.a.item === A && c.b.item === B || c.a.item === B && c.b.item === A; }).map(function (c) { return c.a.item === A ? c : { a: c.b, b: c.a, lo: c.lo, hi: c.hi, gap: c.gap }; });
      function meets(c, s, q) { var u = along(s, q.at); return (c.a.id === s.id || c.b.id === s.id) && u >= c.lo && u <= c.hi; }
      hits = cs.filter(function (c) { return meets(c, a, P) || meets(c, b, Q); }); if (hits.length) cs = hits;
      if (cs.length === 1) { // a közös falon ott megy át, ahol valamelyik vége van; különben a közös szakasz egyik szélén
        var c = cs[0]; (meets(c, b, Q) ? [along(b, Q.at)] : meets(c, a, P) ? [along(a, P.at)] : [c.lo, c.hi]).forEach(function (u) {
          var X = { on: 'fal', room: P.room, wall: c.a.id, at: Math.round((u - c.a.start) * c.a.step), cross: 'be' }, Y = { on: 'fal', room: Q.room, wall: c.b.id, at: Math.round((u - c.b.start) * c.b.step), cross: 'ki' };
          [1, -1].forEach(function (d) { [1, -1].forEach(function (e) {
            var r = ring(A, P, X, d), t = ring(B, Y, Q, e); if (!r || !t || P.wall === X.wall && r.pts.length || Q.wall === Y.wall && t.pts.length) return; // a saját falán nem kerüli meg a szobát
            list.push({ list: r.pts.concat(X, Y, t.pts), len: r.len + c.gap + t.len, key: r.len ? d : t.len ? e : 0 });
          }); });
        });
      }
      if (!list.length) return { text: cs.length ? 'A két szoba között több közös fal is van. Koppints előbb arra a falra, amelyiken át menjen a cső.' : 'A két pont között nincs közös fal. Koppints közbülső pontot, amerre menjen a cső.' };
    }
    list.sort(function (x, y) { return x.len - y.len || x.list.length - y.list.length; }); var other = list.filter(function (x) { return x.key !== list[0].key; })[0];
    return [list[0]].concat(other || []).map(function (x) { return { pts: atLevel(cx, P, Q, h, x.list), len: x.len }; });
  }
  // Az út sarkai h magasságban, a két végén függőlegesen fel vagy le. Ami a szomszédjával egybeesne, kimarad, ha nélküle is végig a falon marad a cső
  function atLevel(cx, P, Q, h, list) {
    var out = list.map(function (q) { return { q: { on: 'fal', room: q.room, wall: q.wall, at: q.at, height: h }, cross: q.cross }; });
    [P, Q].forEach(function (q, i) { if (n(h) && n(q.height) && h !== q.height) out[i ? 'push' : 'unshift']({ q: { on: 'fal', room: q.room, wall: q.wall, at: q.at, height: h }, end: true }); });
    function near(p, q) { var a = ET.pipeSpot(cx.lay, p), b = ET.pipeSpot(cx.lay, q); return a && b && a.x === b.x && a.y === b.y; }
    function at(i) { return i < 0 ? P : i < out.length ? out[i].q : Q; }
    function joined(p, q) { return same(p, q) || !wallCut(cx, p, q); }
    ['', 'cross', 'end'].forEach(function (kind) { for (var i = 0; i < out.length; i++) {
      var x = out[i], q = x.q, p = at(i - 1), r = at(i + 1), was; if (kind ? !x[kind] : x.cross || x.end) continue;
      if (x.cross ? !(p.wall === q.wall && x.cross === 'be' || r.wall === q.wall && near(q, r)) : x.end ? !same(p, q) && !same(q, r) : !near(p, q) && !near(q, r)) continue;
      if (joined(p, r)) { out.splice(i--, 1); continue; }
      if (kind || !i || out[i - 1].cross || out[i - 1].end) continue; // az előző sarok azon a falon mérve, amelyiken innen tovább megy
      was = [p.wall, p.at]; p.wall = q.wall; p.at = q.at ? 0 : itemOf(cx.lay, q.room).room.walls.filter(function (w) { return w.id === q.wall; })[0].len;
      if (joined(at(i - 2), p) && joined(p, r)) out.splice(i--, 1); else { p.wall = was[0]; p.at = was[1]; }
    } }); return out.map(function (x) { return x.q; });
  }
  // Az alapértelmezett út pontjai; ha nem egyértelmű, csak a függőleges végek
  function wallWay(cx, P, Q, h) { var l = wallWays(cx, P, Q, h); return l.text ? atLevel(cx, P, Q, h, []) : l[0].pts; }

  // Egy vízszintes rész mekkora hossza esik a szobákon kívül
  function outdoors(cx, p, q) {
    var k = p.x === q.x ? 'y' : 'x', lo = Math.min(p[k], q[k]), hi = Math.max(p[k], q[k]), cut = [lo, hi], sum = 0;
    cx.lay.rooms.forEach(function (it) { it.shape.corners.forEach(function (c) { cut.push(it[k] + c[k]); }); }); cx.contacts.forEach(function (c) { cut.push(c.a.at, c.b.at, c.lo - c.gap, c.hi + c.gap); });
    cut = cut.filter(function (v) { return v >= lo && v <= hi; }).sort(function (a, b) { return a - b; });
    cut.forEach(function (v, i) { if (!i || v === cut[i - 1]) return; var m = { x: p.x, y: p.y }; m[k] = (v + cut[i - 1]) / 2; if (!indoors(cx, m)) sum += v - cut[i - 1]; }); return sum;
  }
  // A rajz egy pontja szobához kötve, a rooms sorrendjében keresve; kívül: null
  function roomSpot(cx, p, rooms, any) {
    var l = rooms.map(function (id) { return itemOf(cx.lay, id); }), it = l.concat(cx.lay.rooms.filter(function (x) { return x.group === l[0].group; })).filter(function (x) { return x.shape.area !== null && ET.insideRoom(x.shape, p.x - x.x, p.y - x.y); })[0] || any && l[0], q;
    if (!it) return null; q = ET.roomPoint(it, p); return { room: it.room.id, x: Math.round(q.x), y: Math.round(q.y) };
  }
  /* Az aljzatban vagy a födémben P és Q közé kerülő törés: [{ pts }] a jobbik elöl. Előbb az, amelyik a szobákon belül marad; utána, amelyik a falra merőlegesen
     érkezik; utána, amelyik kevesebbet törik. before: a P előtti megálló, ha azzal egy felületen van */
  function bends(cx, on, P, Q, before) {
    var p = ET.pipeSpot(cx.lay, P), q = ET.pipeSpot(cx.lay, Q), b = before && ET.pipeSpot(cx.lay, before), A = itemOf(cx.lay, P.room), B = itemOf(cx.lay, Q.room), a = sideOf(cx, P.wall), z = sideOf(cx, Q.wall);
    if (!p || !q || A.group !== B.group || straight(q.x - p.x, q.y - p.y)) return [{ pts: [] }]; // aminek nem ismert a helye, az közé nem kerül sarok
    return ['x', 'y'].map(function (k) { // k: ezen a tengelyen indul
      var c = k === 'x' ? { x: q.x, y: p.y } : { x: p.x, y: q.y }, at = roomSpot(cx, c, [P.room, Q.room], true), cost = (a ? a.axis === k ? 2 : 0 : 0) + (z ? z.axis !== k ? 2 : 0 : 0), go = c[k] - p[k];
      if (b) cost += (p[k] - b[k]) * go < 0 ? 4 : Math.abs(p[k] - b[k]) > ET.PIPE_STEP ? 0 : 1; at.on = on; return { pts: [at], out: outdoors(cx, p, c) + outdoors(cx, c, q), cost: cost };
    }).sort(function (x, y) { return x.out - y.out || x.cost - y.cost; });
  }

  // ---- Meglévő cső derékszögben tartása ----
  // A megállók sorban, a rajzi helyükkel: { id, s: a megálló, node, run, i, x, y }
  function chain(home, cx, c) {
    var out = [], last = Math.max(c.runs.length - 1, 0), A = ET.fittingById(home, c.a), B = ET.fittingById(home, c.b);
    function add(s, node, run, i) { var p = ET.pipeSpot(cx.lay, s); out.push({ id: s.id, s: s, node: node, run: run, i: i, x: p ? p.x : null, y: p ? p.y : null }); }
    if (A) add(A, true, 0, -1); c.runs.forEach(function (r, k) { r.pts.forEach(function (q, i) { add(Object.assign({}, q, { on: r.on }), false, k, i); }); }); if (B) add(B, true, last, c.runs[last] ? c.runs[last].pts.length : 0); return out;
  }
  /* Rendben van-e a két megálló közti rész: { on, slot, ok, axis: 'x' | 'y' | 'z' ezen a tengelyen fut, cut: a falban nem jut el egyikből a másikba };
     null, ha nem dönthető el vagy nem vezethető */
  function judge(cx, c, P, Q) {
    var m = seam(c.runs, P, Q), A = itemOf(cx.lay, P.s.room), B = itemOf(cx.lay, Q.s.room), out = { on: m.on, slot: m.slot }, a, b, w, dx = Q.x - P.x, dy = Q.y - P.y;
    if (!m.ons.length || m.ons.indexOf(null) >= 0 || m.slabs.length > 1 || P.x === null || Q.x === null || !A || !B || A.group !== B.group || (P.s.on === 'mennyezet' || Q.s.on === 'mennyezet') && m.on !== 'fodem') return null;
    out.axis = !dx && !dy ? 'z' : Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'; if (m.on !== 'fal') { out.ok = straight(dx, dy); return out; }
    a = sideOf(cx, P.s.wall); b = sideOf(cx, Q.s.wall); out.cut = wallCut(cx, P.s, Q.s, P, Q); w = !out.cut && wallLine(cx, a, b, P, Q);
    out.ok = !out.cut && (!n(P.s.height) || !n(Q.s.height) || P.s.height === Q.s.height || (w.near ? P[a.axis] === Q[a.axis] : !dx && !dy)); return out;
  }
  // A szomszédos megállók párjai: { 'id|id': judge }
  function verdicts(cx, c, list) { var out = {}; list.slice(1).forEach(function (q, i) { out[list[i].id + '|' + q.id] = judge(cx, c, list[i], q); }); return out; }
  function insert(c, slot, list) { list.forEach(function (q, i) { q = bare(q); q.id = uid(); c.runs[slot.run].pts.splice(slot.i + i, 0, q); }); return list.length; }
  // Egy részre kerülő sarkok; -1, ha a falban nem egyértelmű az út. avoid: ezen a helyen ne legyen sarok, ha van másik lehetőség
  function fixLeg(cx, c, list, k, j, avoid) {
    var P = list[k], Q = list[k + 1], ways, h;
    if (j.on === 'fal') { h = !P.node ? P.s.height : !Q.node ? Q.s.height : n(P.s.height) && n(Q.s.height) ? Math.max(P.s.height, Q.s.height) : null; ways = wallWays(cx, P.s, Q.s, h); if (ways.text) return -1; }
    else ways = bends(cx, j.on, P.s, Q.s, k && !P.node && P.s.on === j.on ? list[k - 1].s : null);
    var free = avoid ? ways.filter(function (w) { return !w.pts.some(function (q) { var p = ET.pipeSpot(cx.lay, q); return p.x === avoid.x && p.y === avoid.y && (j.on !== 'fal' || q.height === avoid.height); }); }) : ways;
    return insert(c, j.slot, (j.on !== 'fal' && free[0] || ways[0]).pts);
  }
  // Oda-vissza menő és egybeeső pontok nélkül; ami keep szerint eddig is ilyen volt, és a megfogott pont (pin) marad
  function trim(home, cx, c, pin, keep) {
    for (var list = chain(home, cx, c), k = 1; k < list.length - 1; k++) {
      var A = list[k - 1], N = list[k], B = list[k + 1], j; if (N.node || N.id === pin || keep && keep[N.id] || !doubled(A, N, B)) continue;
      c.runs[N.run].pts.splice(N.i, 1); var next = chain(home, cx, c); j = judge(cx, c, next[k - 1], next[k]);
      if (j && j.ok) { list = next; k = Math.max(0, k - 2); } else { var q = bare(N.s); q.id = N.id; c.runs[N.run].pts.splice(N.i, 0, q); }
    }
  }
  function doubled(A, N, B) {
    var fal = N.s.on === 'fal'; if (N.x === null || A.x === null || B.x === null) return false;
    if (fal && (A.s.on !== 'fal' || B.s.on !== 'fal')) return false;
    if ([A, B].some(function (q) { return q.x === N.x && q.y === N.y && (!fal || q.s.height === N.s.height); })) return true;
    return (!fal || A.s.height === N.s.height && B.s.height === N.s.height) && ((A.x === N.x && N.x === B.x && (N.y - A.y) * (B.y - N.y) < 0) || (A.y === N.y && N.y === B.y && (N.x - A.x) * (B.x - N.x) < 0));
  }
  // Az aljzatban derékszögben megy-e a cső: 'derek' | 'egyenes'. A régi csőnél nincs megadva (way): ha most nincs benne átlós rész, derékszögű
  ET.pipeWay = function (home, c, lay) {
    if (c.way) return c.way; var cx = around(lay || layout(home)), list = chain(home, cx, c); return list.slice(1).some(function (q, i) { var j = judge(cx, c, list[i], q); return j && j.on === 'aljzat' && !j.ok; }) ? 'egyenes' : 'derek';
  };
  /* A c cső megváltozott megállói után: ami eddig derékszögű volt, az is marad. old, was: a cső és a lakás előtte, ocx: annak a falai; pin: a húzott pont.
     A letett szabad pont csúszik a szomszédja után, ha a másik oldalán csak a hossz változik; különben sarok kerül közéjük. Az átlós rész átlós marad.
     false, ha a falban valahol nem egyértelmű az út */
  function mend(home, cx, c, was, ocx, old, pin) {
    var prev = chain(was, ocx, old), told = verdicts(ocx, old, prev), floor = ET.pipeWay(was, old, ocx.lay) === 'derek', keep = {}, ok = true, list, k;
    prev.slice(1, -1).forEach(function (q, i) { if (doubled(prev[i], q, prev[i + 2])) keep[q.id] = true; });
    function told2(P, Q) { return P && Q && told[P.id + '|' + Q.id]; }
    function slide(N, to, far, b) {
      var o = told2(far, N) || told2(N, far), at = { x: N.x, y: N.y }, q; if (N.node || N.id === pin || N.s.on !== b.on || !o || !o.ok || o.on !== b.on || o.axis === 'z' || b.axis === 'z' || o.axis === b.axis) return false;
      at[b.axis === 'x' ? 'y' : 'x'] = to[b.axis === 'x' ? 'y' : 'x']; at = roomSpot(cx, at, [N.s.room]); if (!at) return false; q = c.runs[N.run].pts[N.i]; q.room = at.room; q.x = at.x; q.y = at.y; return true;
    }
    for (list = chain(home, cx, c), k = 0; k < list.length - 1; k++) {
      var P = list[k], Q = list[k + 1], b = told2(P, Q), j = b && judge(cx, c, P, Q), got; if (!j || j.ok || !(b.ok || j.cut && !b.cut) || j.on === 'aljzat' && !floor) continue;
      if (j.on !== 'fal' && (slide(Q, P, list[k + 2], b) || slide(P, Q, list[k - 1], b))) got = 0; else got = fixLeg(cx, c, list, k, j); if (got < 0) { ok = false; got = 0; } list = chain(home, cx, c); k += got;
    }
    trim(home, cx, c, pin, keep); return ok;
  }
  /* Szoba vagy fal változása után a csövek derékszögben tartása, helyben. was, wasLay: a lakás előtte, home, lay: utána; ids: ezek a csövek (ET.pipesMoved) */
  ET.keepSquare = function (was, wasLay, home, lay, ids) {
    var ocx, cx; (home.pipes || []).forEach(function (c) { var old = ids.indexOf(c.id) >= 0 && pipeAt(was, c.id); if (!old) return; ocx = ocx || around(wasLay); cx = cx || around(lay); mend(home, cx, c, was, ocx, old, null); });
  };
  // Van-e a csőben átlós vagy a falról lemaradó rész. Az aljzatban az „Egyenes” csőnél nem hiba
  ET.pipeSkew = function (home, c, lay) {
    var cx = around(lay || layout(home)), list = chain(home, cx, c); return list.slice(1).some(function (q, i) { var j = judge(cx, c, list[i], q); return !!j && !j.ok && (j.on !== 'aljzat' || c.way !== 'egyenes'); });
  };
  /* Az egész cső 90 fokba igazítva, az aljzatban is; a letett pontok maradnak. avoid: egy éppen törölt pont megállója, oda ne kerüljön vissza sarok, ha másképp is lehet.
     left: maradt-e olyan rész, ahol nem egyértelmű az út */
  ET.squarePipe = function (home, id, lay, avoid) {
    var left = false, res = edit(home, id, function (c) {
      var cx = around(lay || layout(home)), list = chain(home, cx, c), k, j, got, at = avoid && ET.pipeSpot(cx.lay, avoid); if (at) at = { x: at.x, y: at.y, height: avoid.height };
      for (k = 0; k < list.length - 1; k++) { // a szinte egy vonalban lévő pont a vonalba kerül
        var P = list[k], Q = list[k + 1], to, q; j = judge(cx, c, P, Q); if (!j || !j.ok || j.on === 'fal' || Q.node || Q.s.on !== j.on || j.axis === 'z') continue;
        to = { x: j.axis === 'y' ? P.x : Q.x, y: j.axis === 'x' ? P.y : Q.y }; if (to.x === Q.x && to.y === Q.y || !(to = roomSpot(cx, to, [Q.s.room]))) continue; q = c.runs[Q.run].pts[Q.i]; q.room = to.room; q.x = to.x; q.y = to.y; list = chain(home, cx, c);
      }
      for (k = 0; k < list.length - 1; k++) { j = judge(cx, c, list[k], list[k + 1]); if (!j || j.ok) continue; got = fixLeg(cx, c, list, k, j, at); if (got < 0) left = true; else { list = chain(home, cx, c); k += got; } }
      trim(home, cx, c, null, null); if (c.runs.some(function (r) { return r.on === 'aljzat'; })) c.way = 'derek';
    });
    if (res.ok) res.left = left; return res;
  };
  // A most rajzolt cső másik útja (ET.pipeStep: other)
  ET.turnPipe = function (home, id, runs) { return edit(home, id, function (c) { c.runs = ET.util.clone(runs); c.runs.forEach(function (r) { r.pts.forEach(function (q) { q.id = uid(); }); }); }); };
  /* Az egész cső egy másik felületre, a két vége között újra vezetve; a függőleges részek maguktól rendeződnek. on: 'fal' | 'aljzat' | 'fodem'.
     o: { height: a falban ilyen magasan, null: ahogy most, vagy az új cső alapmagassága, wall: ha lehet, ezen a falon menjen, straight, lay: mint az ET.pipeStepnél } */
  ET.pipeOnto = function (home, id, on, o) {
    var c = pipeAt(home, id), A = c && ET.fittingById(home, c.a), B = c && ET.fittingById(home, c.b), h = null, step, runs; o = o || {}; if (!A || !B) return GONE;
    if (on !== 'fodem' && (A.on !== 'fal' || B.on !== 'fal')) return no('mennyezet', 'A cső egyik vége a mennyezeten van, ezért a födémben kell mennie.');
    if (on === 'fal') { h = n(o.height) ? o.height : (ET.pipeHeight(home, c) || {}).height; if (!n(h)) { h = ET.pipeUnder(home, [A.room, B.room], ET.pipeBelow(home)); if (h.code) return no(h.code, h.text); h = h.height; } }
    step = ET.pipeStep(home, { a: c.a, runs: [] }, on, B, true, { height: h, straight: o.straight, lay: o.lay }); if (step.text) return no('hely', step.text);
    runs = step.runs; if (o.wall && step.other && !uses(runs) && uses(step.other)) runs = step.other; function uses(l) { return l.some(function (r) { return r.pts.some(function (q) { return q.wall === o.wall; }); }); }
    return edit(home, id, function (c) { c.runs = ET.util.clone(runs); c.runs.forEach(function (r) { r.pts.forEach(function (q) { q.id = uid(); }); }); if (on === 'aljzat') c.way = o.straight ? 'egyenes' : 'derek'; });
  };
  // Az aljzatban futó rész módja. Derékszögre váltva az átlós részek rendeződnek; egyenesre váltva a pontok maradnak
  ET.setPipeWay = function (home, id, way, lay) { return way === 'derek' ? ET.squarePipe(home, id, lay) : edit(home, id, function (c) { c.way = 'egyenes'; }); };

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
  /* A félkész cső (d: { a, runs }) folytatása az on felületen: to egy hely (place: ET.aimPipe), vagy a cső végén lévő szerelvény (end igaz).
     o: { height: a falban ilyen magasan, null: ahogy eddig ment, straight: az aljzatban egyenesen, átlósan is, lay: a most érvényes ET.homeLayout,
       far: ha a két szobának nincs közös fala, vagy több is van, a legrövidebb út a többi szoba falán át (ET.wallRoute) }
     { runs: az új futások, null: ott tart most is, other: ugyanez a másik irányban vagy a másik töréssel, null: nincs másik,
       place: a pont végleges helye; ha szinte egy vonalban van az előzővel, a vonalba kerül }, vagy { text }: nem egyértelmű az út, közbülső pont kell */
  ET.pipeStep = function (home, d, on, to, end, o) {
    var cx = around(o.lay || layout(home)), stops = ET.pipeStops(home, d), P = stops[stops.length - 1], before = stops[stops.length - 2], h = n(o.height) ? o.height : ET.pipeLevel(home, d), Q = end ? to : Object.assign({ on: on }, to), ways, list;
    var slab = on !== 'fal' ? on : P.on === 'aljzat' || P.on === 'fodem' ? P.on : null, bent = slab && (slab === 'fodem' || !o.straight); if (on === 'fal' && !end) Q.height = h;
    if (bent && !end) Q = lined(cx, P, Q); if (!end && P.on === on && same(P, Q)) return { runs: null, other: null, place: to };
    if (slab) ways = bent ? bends(cx, slab, P, Q, before && P.on === slab ? before : null) : [{ pts: [] }]; else ways = P.on === 'fal' && Q.on === 'fal' ? wallWays(cx, P, Q, h) : [{ pts: [] }];
    if (ways.text && o.far && ET.wallRoute) { var far = ET.wallRoute(home, cx.lay, P, Q); if (far) ways = [{ pts: far }]; }
    if (ways.text) return ways; list = ways.map(function (w) { var last = end ? [] : [Q]; return slab && slab !== on ? join(join(d.runs, slab, w.pts), on, last) : join(d.runs, on, w.pts.concat(last)); });
    return { runs: list[0], other: list[1] || null, place: Q };
  };
  // A Q hely a P-vel egy vonalba húzva, ha már szinte ott van
  function lined(cx, P, Q) {
    var p = ET.pipeSpot(cx.lay, P), q = ET.pipeSpot(cx.lay, Q), s = sideOf(cx, Q.wall), it = itemOf(cx.lay, Q.room), k, at; if (!p || !q || itemOf(cx.lay, P.room).group !== it.group || !straight(q.x - p.x, q.y - p.y)) return Q;
    k = Math.abs(q.x - p.x) <= Math.abs(q.y - p.y) ? 'x' : 'y'; if (s) { at = Math.round((p[k] - s.start) * s.step); return s.axis === k && at >= 0 && at <= s.hi - s.lo ? Object.assign({}, Q, { at: at }) : Q; }
    at = { x: q.x, y: q.y }; at[k] = p[k]; if (!ET.insideRoom(it.shape, at.x - it.x, at.y - it.y)) return Q; at = ET.roomPoint(it, at); return Object.assign({}, Q, { x: Math.round(at.x), y: Math.round(at.y) });
  }
  // Ugyanez, ha csak az új futások kellenek; null: nincs mit tenni, vagy nem egyértelmű az út
  ET.pipeTo = function (home, d, on, place, o) { return ET.pipeStep(home, d, on, place, false, o).runs || null; };
  ET.pipeEnd = function (home, d, on, to, o) { return ET.pipeStep(home, d, on, to, true, o).runs || null; };

  // Egy töréspont új helye; a szomszédos részek derékszögben maradnak, másik falra kerülve a sarkokba is jut pont. lay: a most érvényes ET.homeLayout
  ET.dragPipePoint = function (home, id, pt, place, lay) {
    return edit(home, id, function (c) {
      var f = find(c, pt), old = ET.util.clone(c), cx, q; if (!f) return GONE; q = f.run.pts[f.i]; Object.keys(place).forEach(function (x) { q[x] = place[x]; });
      cx = around(lay || layout(home)); mend(home, cx, c, home, cx, old, pt); return q;
    });
  };
  /* A slot helyén lévő egyenes, vízszintes rész az aljzatban vagy a födémben: { axis: ezen a tengelyen fut, from, to: a két végén lévő megálló sorszáma, near: a megállók,
     amelyekhez igazodhat }. A rajta lévő pontok is hozzá tartoznak. null: függőleges, falban futó, átlós vagy nem ismert helyű rész */
  function lineOf(cx, c, list, slot, on) {
    var legs = list.slice(1).map(function (q, i) { return judge(cx, c, list[i], q); }), k = 0, a, b; if (on === 'fal' || !slot || slot.run === undefined) return null;
    while (k < legs.length && !(legs[k] && legs[k].on === on && legs[k].slot.run === slot.run && legs[k].slot.i === slot.i)) k++;
    if (k === legs.length || !legs[k].ok || legs[k].axis === 'z') return null;
    function free(i) { return !list[i].node && list[i].s.on === on; } function along(i) { return !!legs[i] && legs[i].on === on && legs[i].ok && legs[i].axis === legs[k].axis; }
    for (a = k; free(a) && along(a - 1);) a--; for (b = k + 1; free(b) && along(b);) b++;
    return { axis: legs[k].axis, from: a, to: b, legs: legs, free: free, near: [a && list[a - 1], list[b + 1], !free(a) && list[a], !free(b) && list[b]].filter(Boolean).map(function (q) { return q.s; }) };
  }
  ET.pipeLine = function (home, c, slot, on, lay) { var cx = around(lay || layout(home)); return lineOf(cx, c, chain(home, cx, c), slot, on); };
  /* Ez a rész merőlegesen eltolva; at: az új helye a rajzon, a másik tengelyen. A szomszédos részek hosszabbak vagy rövidebbek lesznek; ahol a rész szerelvénynél vagy
     falon lévő pontnál végződik, ott sarok kerül be, a vége a helyén marad */
  ET.dragPipeLine = function (home, id, slot, on, at, lay) {
    return edit(home, id, function (c) {
      var cx = around(lay || layout(home)), list = chain(home, cx, c), l = lineOf(cx, c, list, slot, on), k = l && l.axis === 'x' ? 'y' : 'x', keep = {}, spots, i, q; if (!l) return no('hely', 'Ez a rész nem tolható el.');
      list.slice(1, -1).forEach(function (q, n) { if (doubled(list[n], q, list[n + 2])) keep[q.id] = true; });
      spots = list.slice(l.from, l.to + 1).map(function (q) { var p = { x: q.x, y: q.y }; p[k] = at; return roomSpot(cx, p, [q.s.room]); }); if (spots.indexOf(null) >= 0) return no('hely', 'Itt nincs szoba.');
      for (i = l.to; i >= l.from; i--) { // hátulról, hogy a beszúrás helye érvényes maradjon
        if (l.free(i)) { q = c.runs[list[i].run].pts[list[i].i]; Object.assign(q, spots[i - l.from]); continue; }
        q = Object.assign({ id: uid() }, spots[i - l.from]); var slotAt = l.legs[i === l.to ? i - 1 : i].slot; c.runs[slotAt.run].pts.splice(slotAt.i, 0, q);
      }
      trim(home, cx, c, null, keep);
    });
  };
  /* Falban futó egyenes rész a slot helyén: { flat: vízszintes (különben függőleges), from, to: a két végén lévő megálló sorszáma, wall: a fala }. A sarkokon át is egy rész, amíg
     ugyanabban a magasságban megy. null: nem falban fut, átlós vagy nem ismert helyű */
  function wallLineOf(cx, c, list, slot) {
    var legs = list.slice(1).map(function (q, i) { return judge(cx, c, list[i], q); }), k = 0, a, b, flat; if (!slot || slot.run === undefined) return null;
    while (k < legs.length && !(legs[k] && legs[k].on === 'fal' && legs[k].slot.run === slot.run && legs[k].slot.i === slot.i)) k++; if (k === legs.length || !legs[k].ok) return null;
    flat = list[k].x !== list[k + 1].x || list[k].y !== list[k + 1].y; if (!n(list[k].s.height) || !n(list[k + 1].s.height)) return null;
    function free(i) { return !list[i].node && list[i].s.on === 'fal'; }
    function along(i) { var P = list[i], Q = list[i + 1]; return !!legs[i] && legs[i].on === 'fal' && legs[i].ok && (flat ? P.s.height === Q.s.height : P.x === Q.x && P.y === Q.y && P.s.wall === Q.s.wall); }
    for (a = k; free(a) && along(a - 1);) a--; for (b = k + 1; free(b) && along(b);) b++; return { flat: flat, from: a, to: b, legs: legs, free: free, wall: list[k].s.wall };
  }
  ET.pipeWallLine = function (home, c, slot, lay) { var cx = around(lay || layout(home)); return wallLineOf(cx, c, chain(home, cx, c), slot); };
  /* Ez a fali rész odébb: vízszintes rész to.height magasságba, függőleges a to.x, to.y rajzi helyre a saját falán. A szomszédos részek hosszabbak vagy rövidebbek lesznek;
     szerelvénynél sarok kerül be, a cső vége a helyén marad. Mindig 90 fokos marad */
  ET.dragPipeWall = function (home, id, slot, to, lay) {
    return edit(home, id, function (c) {
      var cx = around(lay || layout(home)), old = ET.util.clone(c), list = chain(home, cx, c), l = wallLineOf(cx, c, list, slot), i, q, s, set; if (!l) return no('hely', 'Ez a rész nem tolható el.');
      if (l.flat) set = { height: Math.max(0, Math.round(to.height)) }; else { s = sideOf(cx, l.wall); set = { at: Math.max(0, Math.min(s.hi - s.lo, Math.round((to[s.axis] - s.start) * s.step))) }; }
      if (l.flat && list.slice(l.from, l.to + 1).some(function (x) { var H = itemOf(cx.lay, x.s.room).room.height; return n(H) && set.height > H; })) return no('hely', 'Ez már a mennyezet fölött lenne.');
      for (i = l.to; i >= l.from; i--) {
        if (l.free(i)) { Object.assign(c.runs[list[i].run].pts[list[i].i], set); continue; } if (list[i].s.height === set.height || list[i].s.at === set.at) continue;
        q = Object.assign({ id: uid() }, bare(list[i].s), set); var at = l.legs[i === l.to ? i - 1 : i].slot; c.runs[at.run].pts.splice(at.i, 0, q);
      }
      if (!mend(home, cx, c, home, cx, old, null)) return no('hely', 'Itt nem egyértelmű, merre menjen tovább a cső.');
    });
  };
  // A két vége közti másik út: a falban a másik irányban körbe. A kézzel átrakott csőnél a legrövidebb út. null: nincs másik, vagy nem végig a falban megy
  ET.pipeOther = function (home, id, lay) {
    var c = pipeAt(home, id), A = c && ET.fittingById(home, c.a), B = c && ET.fittingById(home, c.b), h, step, own; if (!A || !B || A.on !== 'fal' || B.on !== 'fal' || c.runs.some(function (r) { return r.on !== 'fal'; })) return null;
    h = ET.pipeHeight(home, c); h = h && n(h.height) ? h.height : ET.pipeUnder(home, [A.room, B.room], ET.pipeBelow(home)).height; if (!n(h)) return null;
    step = ET.pipeStep(home, { a: c.a, runs: [] }, 'fal', B, true, { height: h, lay: lay }); if (step.text) return null; function key(runs) { return JSON.stringify(runs.map(function (r) { return r.pts.map(bare); })); } own = key(c.runs);
    return [step.runs, step.other].filter(function (r) { return r && key(r) !== own; })[0] || null;
  };
  /* Egy szerelvény új helye. to: a megváltozó mezők: { at }, vagy az egész hely: { room, on, wall, at } vagy { room, on, x, y }. false, ha nem változott.
     A cső vége követi, a fali cső pontosan fölötte vagy alatta lévő töréspontjai is vele mennek a magasságukon, így a szár függőleges marad, és ami derékszögű volt,
     derékszögű is marad (mend). Ha a falban nem egyértelmű az új út, a cső pontjai a helyükön maradnak, és az ET.pipeShape jelzi. lay: a most érvényes ET.homeLayout */
  ET.moveFitting = function (home, id, to, lay) {
    var f = ET.fittingById(home, id), was = f && Object.assign({}, f), moved = false, k, mine, before, cx; if (!f) return false;
    if (to.on && f.on !== to.on) { ['wall', 'at', 'height', 'x', 'y'].forEach(function (x) { delete f[x]; }); if (to.on === 'fal') f.height = ET.defaultHeight(home, f.kind, to); moved = true; }
    for (k in to) if (f[k] !== to[k]) { f[k] = to[k]; moved = true; }
    mine = moved ? (home.pipes || []).filter(function (c) { return c.a === id || c.b === id; }) : []; if (!mine.length) return moved;
    cx = around(lay || layout(home)); before = Object.assign({}, home, { fittings: home.fittings.map(function (x) { return x === f ? was : x; }) });
    mine.forEach(function (c) {
      var old = ET.util.clone(c); if (f.on === 'fal' && was.on === 'fal' && n(was.at) && n(f.at) && (f.wall !== was.wall || f.at !== was.at)) plumb(home, c, f, was);
      if (!mend(home, cx, c, before, cx, old, null) && f.wall !== was.wall) c.runs = old.runs;
    });
    return moved;
  };
  // A c cső f szerelvénynél lévő függőleges szára a régi (was) helyéről a szerelvényhez
  function plumb(home, c, f, was) {
    var back = c.b === f.id, r = c.runs[back ? c.runs.length - 1 : 0], l, k = 0, top, twin, end; if (!r || r.on !== 'fal') return;
    l = back ? r.pts.slice().reverse() : r.pts.slice(); while (k < l.length && l[k].wall === was.wall && l[k].at === was.at) k++; if (!k) return;
    top = l[k - 1]; end = k === l.length && c.runs.length === 1 && ET.fittingById(home, back ? c.a : c.b);
    if (end && end.on === 'fal' && end.wall === was.wall && end.at === was.at && end.height !== top.height) { twin = Object.assign({}, top); twin.id = uid(); l.push(twin); } // a szár a másik szerelvényé is: ott is marad egy
    l.slice(0, k).forEach(function (q) { q.room = f.room; q.wall = f.wall; q.at = f.at; });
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
      var cx = around(layout(home));
      wallRuns(home, c).forEach(function (l, k) {
        if (!l.length) return; var own = c.runs[k].pts.map(function (q) { return q.id; }), out = [];
        l.forEach(function (q, i) {
          var P = l[i - 1], mine = own.indexOf(q.id) >= 0; if (mine) q.height = level([q.room]); if (bad) return;
          if (P) wallWay(cx, P, q, level([P.room, q.room])).forEach(function (x) { x.id = uid(); out.push(x); });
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
      if (ids.indexOf(c.id) < 0 || (c.size === undefined ? null : c.size) === mm && !c.follow) return false; if (mm === null) delete c.size; else c.size = mm; delete c.follow; return true;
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
  /* Merre megy a táp a csöveken: { up: { szerelvény: a cső, amelyiken az elosztó felől jön }, from: { cső: az elosztó felőli vége }, mains: [{ id, rooms: ahová innen eljut, közelség szerint, n: hány cső }] az elosztóból induló csövek, line: { cső: melyik induló csőről megy } }.
     Amelyik nem érhető el az elosztótól, az nincs benne; körbeérő nyomvonalnál a rövidebb (kevesebb csőből álló) út számít */
  ET.pipeFlow = function (home) {
    var out = { up: {}, from: {}, mains: [], line: {} }, board = ET.boardOf(home), at = [], links = {}, main = {}, seen = {}; if (!board) return out;
    (home.pipes || []).forEach(function (c) { [c.a, c.b].forEach(function (id) { (links[id] = links[id] || []).push(c); }); }); at.push(board.id); seen[board.id] = true;
    while (at.length) { var v = at.shift(); (links[v] || []).forEach(function (c) {
      var to = c.a === v ? c.b : c.a, f = ET.fittingById(home, to), m; if (out.from[c.id] || !f) return; out.from[c.id] = v; m = v === board.id ? { id: c.id, rooms: [], n: 0 } : main[v]; if (v === board.id) out.mains.push(m); m.n++; out.line[c.id] = m.id; if (m.rooms.indexOf(f.room) < 0) m.rooms.push(f.room);
      if (!seen[to]) { seen[to] = true; main[to] = m; out.up[to] = c.id; at.push(to); }
    }); }
    return out;
  };
  // Egy cső útja: az elosztótól idáig, és minden, ami innen tovább megy. { pipes: { cső: true }, fits: { szerelvény: true }, down: [ami a cső végén és azon túl van] }
  ET.pipeTrail = function (home, id, flow) {
    flow = flow || ET.pipeFlow(home); var out = { pipes: {}, fits: {}, down: [] }, c = (home.pipes || []).filter(function (x) { return x.id === id; })[0], v, l; if (!c) return out;
    function add(x) { out.pipes[x.id] = out.fits[x.a] = out.fits[x.b] = true; } function by(i) { return home.pipes.filter(function (x) { return x.id === i; })[0]; } add(c); v = flow.from[id]; if (!v) return out;
    while (flow.up[v] && !out.pipes[flow.up[v]]) { v = flow.up[v]; add(by(v)); v = flow.from[v]; }
    l = [flow.from[id] === c.a ? c.b : c.a]; while (l.length) { v = l.pop(); out.down.push(v); home.pipes.forEach(function (x) { if (flow.from[x.id] !== v || out.pipes[x.id]) return; add(x); l.push(x.a === v ? x.b : x.a); }); } return out;
  };
  // „2 cső (Elosztószekrény – Dugalj; Dugalj – Mennyezeti lámpa)”, háromnál több esetén „és még …”
  ET.pipeSum = function (home, list) {
    return !list.length ? '' : list.length + ' cső (' + list.slice(0, 3).map(function (c) { return ET.pipeName(home, c); }).join('; ') + (list.length > 3 ? ' és még ' + (list.length - 3) : '') + ')';
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
