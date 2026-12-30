/* Lakástervező – csillagpontos automatikus csövezés, képernyő nélkül (tests/home.test.js). Az ET.autoPipe (js/home-auto.js) hívja, ha o.star; a lap: js/home-auto-ui.js.

   Szilveszter szabálya (2026-12-24): az elosztóból körönként egy cső megy, a kör szerelvényei egymás után vannak felfűzve; minél kevesebb marás és munka, ha kell, faláttöréssel;
   körönként legfeljebb egy kötődoboz. o.join (2026-12-25, ez a lap alapja): nem körönként, hanem irányonként egy cső megy, több kör vezetékével, lásd shares(). Három út, külön a világítás köreinek (o.light) és külön a többinek (o.via); a kettő vegyíthető, a program alapja a lámpáknak a födém, a dugaljaknak az aljzat:
     'fal':    a falakban, a mennyezet alatt vagy a dugaljak magasságában, a falakon átfúrva. Az összes szerelvényt egy közös, a lehető legkevesebb marást adó hálózat köti össze
               (sok véletlen próbából a legolcsóbb, mindig ugyanazzal a kezdőértékkel), és minden cső ennek az ágain megy, ezért egy horonyba több cső kerül;
     'aljzat': a padlóban szerelvénytől szerelvényig, a szobák közt az ajtókon át (o.way: 'egyenes': átlósan is, a szobán át egyenesen, a lap alapja, Szilveszter, 2026-12-28 | 'derek': a fal mentén, 90 fokban); a megjelölt kádat, zuhanyt, WC-t (js/home-zone.js) kikerüli, azt a fürdőt pedig, amelyikben semmi nincs megjelölve, egészen; a lámpákhoz a födémben;
     'fodem':  a mennyezet fölött, és csak ott jön le, ahol kell.
   Világítás a párok szerint (js/home-pair.js). A födémben: elosztó, lámpa, és onnan minden kapcsolóhoz egyetlen cső megy le (a kötés a lámpánál van, a kapcsolónál nincs le- és felmenő cső);
   ez a cső a kapcsoló fölött a falban fut a lámpa vonaláig, onnan a falra merőlegesen a födémben a lámpáig. A falban: elosztó, kapcsolók, lámpák. A következő pár az előző első lámpájától, illetve kapcsolójától kap tápot. Ami már az elosztóra van kötve, ahhoz nem nyúl. */
(function (root) {
  'use strict';
  var ET = root.ET;
  /* Az útkeresés súlyai méter helyett mm-ben: ennyi marással ér fel valami. HOLE: egy faláttörés; HIGH: ugyanez felújításnál, hogy egy szoba csöve a saját falain maradjon; SLAB: a mennyezeten vésni ennyivel rosszabb; TUBE: a cső hossza;
     SAVE: kötődoboz csak akkor kerül be, ha legalább ennyi csövet spórol; WALL: az aljzatban ajtó helyett falon át. HUB: ennyi csőnél több lehetőleg ne fusson egy lámpához, JACK: közös csöveknél egy fali szerelvényhez; TRIES: ennyi véletlen próba, CALM csomópontnál nagyobb hálón arányosan kevesebb. Nem szakmai értékek, csak a sorrendet döntik el.
     CLEAR: a megjelölt kád, zuhany, WC szélét ennyire kerüli a cső; AWAY: az aljzatban és a födémben ennyire futnak a fal mellett (a DIN 18015-3 ajánlása, ET.ROUTE nélkül is); BEND: egy kanyar ára; OPEN: a szoba belsején át ennyiszeres a hossz ára a fal mentihez képest, ezért a cső a fal mentén, a sarkon át megy, és csak akkor vág át, ha a kerülő sokkal hosszabb;
     THIN: az átlós cső ennyire a falsíktól fordul az ajtóba; ENTER: átlósan ennyivel drágább másik szobából kapni, így egy szoba dugaljai a saját dugaljától kapnak, nem több irányból; SHARE: egy már kijelölt nyomvonalon ennyiszeres a hossz ára, így a csövek egy sávba kerülnek */
  var HOLE = 400, HIGH = 2500, SLAB = 1.5, TUBE = .2, SAVE = 3000, WALL = 20000, SOFT = 30000, NEAR = 100, CLEAR = 50, INSET = 150, AWAY = 200, BEND = 600, OPEN = 1.5, SHARE = .8, THIN = 20, ENTER = 3000, HUB = 6, JACK = 4, TRIES = 48, CALM = 700, DEEP = [0, .1, .2, .3, .5, .8];

  function n(v) { return typeof v === 'number'; }
  function bath(room) { return ET.isBath(room); }
  function asc(a, b) { return a - b; }
  function has(l, x) { return l.indexOf(x) >= 0; }
  function key(a, b) { return a < b ? a + '_' + b : b + '_' + a; }
  function other(axis) { return axis === 'x' ? 'y' : 'x'; }

  // ---- Mennyi munka ----
  /* A megadott csövek (ids; null: mind) munkája: { fal, men: a falban és a mennyezeten marandó hossz (egymáson futó csöveknél egyszer), holes: faláttörések, len: csőhossz, side: legfeljebb ennyi cső fut egy helyen }.
     A lakáson kívüli és a nem ismert részek kimaradnak */
  ET.pipeWork = function (home, ids, lay) {
    lay = lay || ET.homeLayout(home.rooms, home.links); var lines = {}, holes = {}, out = { fal: 0, men: 0, holes: 0, len: 0, side: 0 }, con = ET.wallContacts(lay), sides = {}; ET.wallSides(lay).forEach(function (s) { sides[s.id] = s; });
    function door(c, u) { return [c.a, c.b].some(function (q) { var s = sides[q.id]; return s && s.item.room.openings.some(function (o) { var v = s.start + s.step * o.left, w = v + s.step * o.width; return o.wall === s.id && o.type !== 'ablak' && o.left !== null && o.width && u >= Math.min(v, w) && u <= Math.max(v, w); }); }); }
    (home.pipes || []).forEach(function (c) {
      if (ids && !has(ids, c.id)) return; var s = ET.pipeShape(home, c, lay); out.len += s.known;
      s.legs.forEach(function (g) {
        var a = g.from, b = g.to, k = ['x', 'y', 'z'].filter(function (q) { return a[q] !== b[q]; }), m = k[0], id;
        if (g.on === 'aljzat') con.forEach(function (w) { // a padlóban csak az ajtón kívüli átmenet áttörés
          var f = other(w.a.axis), t, u; if ((a[f] - w.a.at) * (b[f] - w.a.at) >= 0) return; t = (w.a.at - a[f]) / (b[f] - a[f]); u = a[w.a.axis] + t * (b[w.a.axis] - a[w.a.axis]); if (u > w.lo && u < w.hi && !door(w, u)) holes[[w.a.id, Math.round(u / NEAR)]] = 1;
        });
        if (k.length !== 1 || g.len === null || g.on === 'aljzat') return;
        if (g.on === 'fal' && m !== 'z' && con.some(function (w) { return w.a.axis !== m && Math.min(a[m], b[m]) === Math.min(w.a.at, w.b.at) && Math.max(a[m], b[m]) === Math.max(w.a.at, w.b.at) && a[w.a.axis] >= w.lo && a[w.a.axis] <= w.hi; })) { holes[[Math.round((a.x + b.x) / 2), Math.round((a.y + b.y) / 2), a.z]] = 1; return; }
        id = g.on + m + ['x', 'y', 'z'].filter(function (q) { return q !== m; }).map(function (q) { return a[q]; }).join(); (lines[id] = lines[id] || []).push([Math.min(a[m], b[m]), Math.max(a[m], b[m]), c.id]);
      });
    });
    Object.keys(lines).forEach(function (id) {
      var end = -Infinity, t = 0, l = lines[id].sort(function (a, b) { return a[0] - b[0]; }); l.forEach(function (q) { if (q[1] > end) { t += q[1] - Math.max(q[0], end); end = q[1]; } }); out[id.indexOf('fal') === 0 ? 'fal' : 'men'] += t;
      l.forEach(function (q) { var on = {}; l.forEach(function (r) { if (r[0] <= q[0] && r[1] > q[0]) on[r[2]] = 1; }); out.side = Math.max(out.side, Object.keys(on).length); });
    });
    out.holes = Object.keys(holes).length; return out;
  };

  // ---- Mit mivel kössön össze ----
  /* A körök szerelvényei: [{ lamp: világítás-e, from: a már az elosztóra kötött társak, fits }]. Kör nélkül szobánként és fajtánként; ugyanazon a körön a világítás és a többi külön cső */
  function groups(K, miss) {
    var by = {}, out = []; function sort(f) { return ET.pairable(f) || f.on !== 'fal'; }
    function id(f) { return (f.circuit || f.room + (sort(f) || f.kind === 'dugalj' ? '' : f.id)) + (sort(f) ? '|v' : '|d'); }
    if (K.o.join) id = function (f) { return sort(f) ? 'v' : 'd'; }; // egy hálózat az összes körnek, külön a világításé
    miss.forEach(function (f) { var k = id(f), g = by[k]; if (!g) out.push(g = by[k] = { lamp: sort(f), from: [], fits: [] }); g.fits.push(f); });
    ET.fittings(K.home).forEach(function (f) { var g = !ET.isBoard(f) && f.kind !== 'doboz' && by[id(f)]; if (g && !has(g.fits, f) && K.J.same(f.id, K.board.id) && K.knows(f)) g.from.push(f); });
    return out;
  }
  /* A csövek sorrendje: [[honnan, hová]]. D(a, b): mennyire van messze két szerelvény; box(ids, ára, ár(hely)): kötődoboz, ha megéri, különben null;
     hub: a kapcsolók a párjuk egyik lámpájáról kapnak csövet */
  function order(g, start, D, box, hub, room) {
    var out = [], used = false, ids = function (l) { return l.map(function (f) { return f.id; }); }, from = g.from.length ? ids(g.from) : [start], x; if (room) from = [start].concat(from.filter(function (i) { return i !== start; }));
    function put(a, i) { out.push([a, i]); if (room) room.put(a, i); }
    // mindig a legközelebbit a már meglévőkhöz; az elosztóból csak az első cső indul
    function chain(at, left, dry) {
      var cost = 0, best; at = at.slice(); left = left.slice();
      while (left.length) { best = null; left.forEach(function (i) { at.forEach(function (a) { if (room && !room.ok(a, i)) return; var d = D(a, i); if (!best || d < best.d) best = { a: a, i: i, d: d }; }); }); if (!best) break; cost += best.d; if (!dry) put(best.a, best.i); left.splice(left.indexOf(best.i), 1); if (at[0] === start && !room) at.shift(); at.push(best.i); }
      return cost;
    }
    function near(at, list) { var best = null; list.forEach(function (i) { at.forEach(function (a) { if (room && !room.ok(a, i)) return; var d = D(a, i); if (!best || d < best.d) best = { a: a, i: i, d: d }; }); }); return best; }
    if (!g.lamp) {
      x = !room && !g.from.length && g.fits.length > 1 && g.fits.every(function (f) { return f.kind === 'dugalj'; }) && box(ids(g.fits), chain(from, ids(g.fits), true), function (v) { return chain([v], ids(g.fits), true); });
      if (x) { out.push([start, x]); chain([x], ids(g.fits)); } else chain(from, ids(g.fits)); return out;
    }
    var pairs = [], all = g.from.concat(g.fits); all.forEach(function (f) { var k = (f.pair || f.room) + (room ? '|' + room.of(f.id) : ''), q = pairs.filter(function (p) { return p.k === k; })[0]; if (!q) pairs.push(q = { k: k, sw: [], on: [], lamps: [], live: [] }); if (ET.isSwitch(f)) (has(g.from, f) ? q.on : q.sw).push(f); else (has(g.from, f) ? q.live : q.lamps).push(f); });
    if (g.from.length && !room) from = ids(g.from.filter(ET.isSwitch)).concat(ids(g.from.filter(function (f) { return !ET.isSwitch(f); }))).slice(0, 1);
    var one = !room && pairs.length === 1 && !g.from.length && pairs[0].sw.length === 1 && pairs[0].lamps.length && pairs[0];
    if (one) {
      x = box(ids(one.sw.concat(one.lamps)), D(start, one.sw[0].id) + chain([one.sw[0].id], ids(one.lamps), true), function (v) { return D(v, one.sw[0].id) + chain([v], ids(one.lamps), true); });
      if (x) { out.push([start, x], [x, one.sw[0].id]); chain([x], ids(one.lamps)); return out; }
    }
    pairs.sort(function (a, b) { return !a.on.length - !b.on.length; });
    while (pairs.length) {
      var best = null; pairs.forEach(function (q) { var d = q.on.length ? { d: -1 } : near(from, ids(q.sw.length && !(hub && q.lamps.length) ? q.sw : q.lamps)); if (d && (!best || d.d < best.d)) best = { q: q, d: d.d }; });
      var p = best && best.q; if (!p) break; pairs.splice(pairs.indexOf(p), 1); lead(p);
    }
    return out;
    // A pár lámpái közül az, amelyikhez és amelyiktől a kapcsolókig a legrövidebb: ide jön a táp, innen megy egy-egy cső a kapcsolókhoz, és tovább a többi lámpához
    function star(p) {
      var best = null, sw = ids(p.sw), h; (p.live.length ? p.live : p.lamps).forEach(function (f) { var q = p.live.length ? { d: 0 } : near(from, [f.id]); if (!q) return; var c = sw.reduce(function (s, i) { return s + D(f.id, i); }, q.d); if (!best || c < best.c) best = { c: c, a: q.a, i: f.id }; });
      h = best.i; if (best.a) put(best.a, h); sw.forEach(function (i) { put(h, i); }); if (from[0] === start && !room) from = []; if (!has(from, h)) from.push(h);
      var at = [h], left = ids(p.lamps).filter(function (i) { return i !== h; }), load = {}, q; load[h] = 1 + sw.length; // egy lámpához ne fusson túl sok cső: a többi lámpa a következőtől megy tovább
      while (left.length) { q = near(at.filter(function (a) { return load[a] < HUB; }), left) || near(at, left); if (!q) break; put(q.a, q.i); load[q.a]++; load[q.i] = 1; at.push(q.i); left.splice(left.indexOf(q.i), 1); }
    }
    function lead(p) {
      if (hub && !p.on.length && p.sw.length && p.lamps.concat(p.live).length) { star(p); return; }
      var cross = p.sw.filter(function (f) { return f.kind === 'kereszt'; }), ends = p.sw.filter(function (f) { return f.kind !== 'kereszt'; }), at, q;
      if (!p.on.length && !p.sw.length) { chain(p.live.length ? ids(p.live) : from, ids(p.lamps)); q = p.lamps.concat(p.live)[0]; if (room) from = from.concat(ids(p.lamps)); else if (from[0] === start && q) from = [q.id]; return; }
      if (p.on.length) at = p.on[p.on.length - 1].id; else { q = near(from, ids(ends.length ? ends : cross)); put(q.a, q.i); at = q.i; if (from[0] === start && !room) from = []; from.push(at); cut(at); }
      function cut(id) { cross = cross.filter(function (f) { return f.id !== id; }); ends = ends.filter(function (f) { return f.id !== id; }); }
      while (cross.length || ends.length) { q = near([at], ids(cross.length ? cross : ends)); if (!q) break; put(at, q.i); at = q.i; cut(at); } // váltó, keresztek, váltó
      chain(p.live.length ? ids(p.live) : [at], ids(p.lamps));
    }
  }

  /* Közös csövek (K.o.join; Szilveszter, 2026-12-25: „az egy csövön mehet az egész”): ami egy irányba megy, az egy cső, a benne lévő körök vezetékeihez méretezve. Minden szerelvény a már bekötöttek
     közül a legközelebbiről kap, akkor is, ha az más körön van; az átmenő kör vezetéke a szerelvénydobozon csak áthalad. ok(a, i): mehet-e az i az a-ról: az a-tól az elosztóig minden csőben elfér-e (MAX) az i köre is, és
     nincs-e már az a-n túl sok cső; a saját körű gépről nem megy tovább cső. A korábban bekötött szerelvényről csak a saját köre mehet tovább, mert a meglévő csövekhez a program nem nyúl */
  function shares(K) {
    var kinds = {}, fits = {}, seen = {}; ET.homeRings(K.p).forEach(function (c) { var cs = Number(c.dev.circuit.cs); kinds[c.dev.id] = { n: ET.is3P(c.dev) ? 5 : 3, cs: has(ET.WIRE_SIZES, cs) ? cs : 2.5 }; }); ET.fittings(K.home).forEach(function (f) { fits[f.id] = f; });
    function of(i) { var f = fits[i]; return f.circuit || f.room + (ET.pairable(f) ? '|v' : '|d'); }
    function full(l) { var k = l.slice().sort().join(); if (seen[k] === undefined) seen[k] = ET.pipeFill(K.o.branch || ET.ROUTE.maxSpine, ET.wireList(l.map(function (c) { return Object.assign({}, kinds[c] || { n: 3, cs: 2.5 }); }))).state !== 'elfer'; return seen[k]; }
    return function () {
      var up = {}, on = {}, count = {}, only = {};
      return {
        of: of,
        ok: function (a, i) {
          var c = of(i), v; if (a === K.board.id) return true; if (up[a] !== undefined && K.alone(fits[a])) return false; if (up[a] === undefined) return of(a) === c; if (only[a] && only[a] !== c || count[a] >= (fits[a].on === 'fal' ? JACK : HUB)) return false;
          for (v = a; up[v] !== undefined; v = up[v]) if (!has(on[v], c) && full(on[v].concat(c))) return false; return true;
        },
        put: function (a, i) {
          var c = of(i), v; up[i] = a; on[i] = [c]; count[i] = 1; count[a] = (count[a] || 0) + 1; if (a !== K.board.id && (up[a] === undefined || only[a])) only[i] = c;
          for (v = a; up[v] !== undefined; v = up[v]) if (!has(on[v], c)) on[v].push(c);
        }
      };
    };
  }

  // ---- Falban ----
  // Kupac a legrövidebb útkereséshez
  function Heap() { this.l = []; }
  Heap.prototype.push = function (c, v) { var H = this.l, i = H.length, u; H.push(null); while (i && H[u = (i - 1) >> 1][0] > c) { H[i] = H[u]; i = u; } H[i] = [c, v]; };
  Heap.prototype.pop = function () { var H = this.l, t = H[0], x = H.pop(), m = H.length, i = 0, k; if (!m) return t; while ((k = 2 * i + 1) < m) { if (k + 1 < m && H[k + 1][0] < H[k][0]) k++; if (H[k][0] >= x[0]) break; H[i] = H[k]; i = k; } H[i] = x; return t; };

  /* A falak hálója: N: csomópontok { s: fal, u: hely, z: magasság } vagy { lamp }, E: élek { to, c: ár, len: hossz, t: 'fal' | 'sarok' | 'at' | 'men' }, T: szerelvény → csomópont */
  function graph(K, fits) {
    var W = K.W, N = [], E = [], id = {}, T = {}, us = {}, zs = {}, fix = {}, flat = {}, levels = [], low = {}, detours = {}, open = W.sides.filter(function (s) { return W.H[s.room.id] !== null; }), at = {};
    open.forEach(function (s) { us[s.id] = s.us.slice(); zs[s.id] = [W.H[s.room.id]]; fix[s.id] = []; if (!has(levels, W.H[s.room.id])) levels.push(W.H[s.room.id]); flat[s.room.id] = flat[s.room.id] || {}; });
    // Felső nyomvonal: a sávot megszakító nyílás fölött csak helyi, magasabb kerülő.
    if (K.o.upperOnly) open.forEach(function(s) {
      var top=W.H[s.room.id], gap=ET.ROUTE.opening;
      s.holes.forEach(function(h) {
        if(!h.sure || h.z0>=top || h.z1<top || h.z1+gap>=s.room.height) return;
        var lo=Math.max(s.lo,h.lo-gap), hi=Math.min(s.hi,h.hi+gap), z=h.z1+gap;
        (detours[s.id]=detours[s.id]||[]).push({lo:lo,hi:hi,z:z});
        us[s.id].push(lo,hi);zs[s.id].push(z);
      });
    });
    fits.forEach(function (f) { // vízszintesen a mennyezet alatt és a dugaljak magasságában mehet; fürdőben csak fent; K.o.high: felújításnál mindenhol csak fent, és ami fölött nyílás van, annak a magasságában
      var it, p; if (f.on === 'fal') { p = at[f.id] = K.stop(W, f); us[p.s.id].push(p.u); fix[p.s.id].push(p.u); zs[p.s.id].push(p.z); if (!K.o.upperOnly && (K.o.high ? K.hits(p.s, p.u, p.u, p.z, W.H[p.s.room.id]) : f.kind === 'dugalj' && !bath(p.s.room))) { if (K.o.high && beside(p)) return; flat[p.s.room.id][p.z] = true; open.forEach(function (s) { if (s.room === p.s.room) zs[s.id].push(p.z); }); } return; }
      it = K.item(f.room); p = ET.fittingPlace(it, f); at[f.id] = { it: it, x: p.x, y: p.y }; open.forEach(function (s) { if (s.item === it && p[s.axis] >= s.lo && p[s.axis] <= s.hi) us[s.id].push(p[s.axis]); [-INSET, INSET].forEach(function (d) { if (s.item === it && p[s.axis] + d > s.lo && p[s.axis] + d < s.hi) us[s.id].push(p[s.axis] + d); }); }); // a lámpa mellett is át lehet menni
    });
    // Felújításnál a nyílás alatti szerelvény magasságában csak a nyílás széléig megy a cső; ha egyik oldalán sincs hely, akkor a szobában körbe (false)
    function beside(p) {
      var gap = ET.ROUTE.opening, l = p.s.holes.filter(function (o) { return p.u > o.lo - gap && p.u < o.hi + gap && o.z1 > p.z && o.z0 < W.H[p.s.room.id]; }), lo, hi; if (!l.length) return false;
      lo = Math.min.apply(null, l.map(function (o) { return o.lo; })) - gap; hi = Math.max.apply(null, l.map(function (o) { return o.hi; })) + gap; if (lo < p.s.lo + INSET && hi > p.s.hi - INSET) return false;
      us[p.s.id].push(lo, hi); us[p.s.id] = us[p.s.id].filter(function (u) { return u >= p.s.lo && u <= p.s.hi; }); (low[p.s.id] = low[p.s.id] || []).push({ z: p.z, lo: lo, hi: hi }); return true;
    }
    var con = W.contacts.filter(function (c) { return us[c.a.id] && us[c.b.id]; });
    // Ha a közös falon egyik oldalon sincs semmi, akkor is át lehessen fúrni: a két végéhez közel
    con.forEach(function (c) {
      function mid(u) { return u >= c.lo + NEAR && u <= c.hi - NEAR; } if (us[c.a.id].some(mid) || us[c.b.id].some(mid)) return;
      [c.lo + INSET, c.hi - INSET].filter(mid).forEach(function (u) { us[c.a.id].push(u); us[c.b.id].push(u); });
    });
    function tidy(o) { Object.keys(o).forEach(function (k) { o[k] = o[k].sort(asc).filter(function (v, i, l) { return !i || v !== l[i - 1]; }); }); }
    [0, 1].forEach(function () { con.forEach(function (c) {
      var a = us[c.a.id].slice(), b = us[c.b.id].slice(), ha = c.a.room.height, hb = c.b.room.height, za = zs[c.a.id].slice(), zb = zs[c.b.id].slice(); function mid(u) { return u > c.lo && u < c.hi; }
      us[c.b.id] = us[c.b.id].concat(a.filter(mid)); us[c.a.id] = us[c.a.id].concat(b.filter(mid)); zs[c.b.id] = zs[c.b.id].concat(za.filter(function (z) { return z < hb; })); zs[c.a.id] = zs[c.a.id].concat(zb.filter(function (z) { return z < ha; }));
    }); tidy(us); tidy(zs); }); // a dugaljmagasság a szoba minden falán ugyanaz a csomópont, ezért a sarkokban is folytatódik
    function node(s, u, z) { var k = s.id + '|' + u + '|' + z; if (id[k] === undefined) { id[k] = N.length; N.push({ s: s, u: u, z: z }); E.push([]); } return id[k]; }
    function link(a, b, c, len, t) { E[a].push({ to: b, c: c, len: len, t: t }); E[b].push({ to: a, c: c, len: len, t: t }); }
    open.forEach(function (s) {
      var U = us[s.id], Z = zs[s.id], F = flat[s.room.id], top = W.H[s.room.id];
      U.forEach(function (u, i) { Z.forEach(function (z, j) {
        var v = node(s, u, z), h, d; if (i && (z === top || K.o.upperOnly && (detours[s.id]||[]).some(function(q){return q.z===z && U[i - 1]>=q.lo && u<=q.hi;}) || !K.o.upperOnly && (has(levels, z) && z < top || F[z] || (low[s.id] || []).some(function (q) { return q.z === z && U[i - 1] >= q.lo && u <= q.hi; }))) && (h = K.hits(s, U[i - 1], u, z, z)) < 2) link(node(s, U[i - 1], z), v, u - U[i - 1] + (h ? SOFT : 0), u - U[i - 1], 'fal');
        if (!j) return; d = z - Z[j - 1]; if (!has(fix[s.id], u) && (u - s.lo < INSET || s.hi - u < INSET || s.holes.some(function (o) { return u > o.lo - ET.ROUTE.opening && u < o.hi + ET.ROUTE.opening && Z[j - 1] < o.z1 && z > o.z0; }))) return;
        if ((h = K.hits(s, u, u, Z[j - 1], z)) < 2) link(node(s, u, Z[j - 1]), v, d + (h ? SOFT : 0), d, 'fal');
      }); });
    });
    K.lay.rooms.forEach(function (it) { it.shape.walls.forEach(function (w, i, l) { var a = W.side[w.id], b = W.side[l[(i + 1) % l.length].id]; if (!a || !b || !us[a.id] || !us[b.id]) return; zs[a.id].forEach(function (z) { if (has(zs[b.id], z)) link(node(a, a.start + a.step * w.len, z), node(b, b.start, z), .01, 0, 'sarok'); }); }); });
    con.forEach(function (c) { us[c.a.id].forEach(function (u) { if (u < c.lo + NEAR || u > c.hi - NEAR || !has(us[c.b.id], u)) return; zs[c.a.id].forEach(function (z) {
      if (K.o.upperOnly && z !== Math.min(W.H[c.a.room.id], W.H[c.b.room.id]) || K.o.high && !has(levels, z) || !has(zs[c.b.id], z) || [c.a, c.b].some(function (s) { return s.holes.some(function (o) { return o.sure && u > o.lo - NEAR && u < o.hi + NEAR && z > o.z0 && z < o.z1; }); })) return; link(node(c.a, u, z), node(c.b, u, z), (K.o.high ? HIGH : HOLE) + (c.thin || K.hits(c.a, u, u, z, z) ? SOFT : 0), c.gap || 0, 'at');
    }); }); });
    // Lámpák: a falra merőlegesen a födémben; és keresztben a mennyezeten, ha a falakon körbe hosszabb
    var lamps = fits.filter(function (f) { return f.on !== 'fal'; });
    lamps.forEach(function (f) {
      var p = at[f.id], me = T[f.id] = N.length; N.push({ lamp: f.id }); E.push([]);
      open.forEach(function (s) { var u = p[s.axis], foot = {}, far, r, h; if (s.item !== p.it || u < s.lo || u > s.hi || (h = K.hits(s, u, u, W.H[s.room.id], s.room.height)) > 1) return; foot[s.axis] = u; foot[other(s.axis)] = s.at; r = K.ceiling(p.it, foot, p, other(s.axis)); if (!r || r.length) return; far = Math.abs(p[other(s.axis)] - s.at) + W.below; link(node(s, u, W.H[s.room.id]), me, far * SLAB + (h ? SOFT : 0), far, 'men'); });
    });
    if (!K.o.high) open.forEach(function (a, i) { open.slice(i + 1).forEach(function (b) {
      if (a.item !== b.item || a.axis !== b.axis || a.at === b.at) return; us[a.id].forEach(function (u) {
        var z = W.H[a.room.id], p = {}, q = {}, r, far; if (!has(us[b.id], u) || u < Math.max(a.lo, b.lo) + INSET || u > Math.min(a.hi, b.hi) - INSET || lamps.some(function (f) { return at[f.id].it === a.item && at[f.id][a.axis] === u; }) || K.hits(a, u, u, z, a.room.height) || K.hits(b, u, u, z, a.room.height)) return;
        p[a.axis] = q[a.axis] = u; p[other(a.axis)] = a.at; q[other(a.axis)] = b.at; r = a.item.shape.corners.length > 4 ? K.ceiling(a.item, p, q, other(a.axis)) : []; if (!r || r.length) return; far = Math.abs(a.at - b.at) + 2 * W.below; link(node(a, u, z), node(b, u, z), far * SLAB, far, 'men');
      });
    }); });
    fits.forEach(function (f) { if (f.on === 'fal') T[f.id] = node(at[f.id].s, at[f.id].u, at[f.id].z); }); return { N: N, E: E, T: T };
  }
  // Lámpán nem megy át idegen cső: a lámpa csak kezdő vagy végpont
  // Legolcsóbb utak a src csomópontokból; extra: a kezdő költség, k: az élek ára ennyiszeres; stop: ennél megáll
  function spread(G, src, k, extra, stop) {
    var D = new Float64Array(G.N.length).fill(Infinity), P = new Int32Array(G.N.length).fill(-1), H = new Heap(), q, v, E, i, c; src.forEach(function (v) { D[v] = extra ? extra(v) : 0; H.push(D[v], v); });
    while (H.l.length) { q = H.pop(); v = q[1]; if (q[0] > D[v]) continue; if (stop && stop(v)) return { D: D, P: P, v: v }; if (G.N[v].lamp && (src.length > 1 || v !== src[0])) continue; for (E = G.E[v], i = 0; i < E.length; i++) { c = q[0] + E[i].c * k + .001; if (c < D[E[i].to] - 1e-9) { D[E[i].to] = c; P[E[i].to] = v; H.push(c, E[i].to); } } }
    return { D: D, P: P, v: -1 };
  }
  function edge(G, a, b) { var best = null; G.E[a].forEach(function (e) { if (e.to === b && (!best || e.c < best.c)) best = e; }); return best; }
  /* Az összes helyet (terms) összekötő hálózat az elosztótól (board): a csomópontok szomszédai. deep: mennyire számít az elosztótól mért távolság is; minél nagyobb, annál rövidebbek a csövek és annál több a marás */
  function tree(G, terms, board, rnd, deep) {
    var depth = new Map([[board, 0]]), edges = new Map(), inside = new Set([board]), left = terms.slice(), keep = new Set(terms.concat(board)), round;
    function off(v) { return deep * depth.get(v); }
    while (left.length) {
      var r = spread(G, Array.from(inside), 1 + deep, off), l = left.slice().sort(function (a, b) { return r.D[a] - r.D[b]; }), t = l[Math.min(l.length - 1, Math.floor(rnd() * rnd() * 4))], ch = [t], v = t, i; left.splice(left.indexOf(t), 1);
      while (r.P[v] >= 0) ch.push(v = r.P[v]); for (i = ch.length - 2; i >= 0; i--) { depth.set(ch[i], depth.get(ch[i + 1]) + edge(G, ch[i], ch[i + 1]).c); edges.set(key(ch[i], ch[i + 1]), [ch[i], ch[i + 1]]); inside.add(ch[i]); }
    }
    function around() { var m = new Map(); function put(a, b) { var l = m.get(a); if (l) l.push(b); else m.set(a, [b]); } put(board, board); m.set(board, []); edges.forEach(function (e) { put(e[0], e[1]); put(e[1], e[0]); }); return m; }
    function part(m, v) { var s = new Set([v]), l = [v]; while (l.length) (m.get(l.pop()) || []).forEach(function (x) { if (!s.has(x)) { s.add(x); l.push(x); } }); return s; }
    // Javítás: egy elágazás nélküli szakaszt kivesz, és a két felet a legolcsóbban köti össze újra
    for (round = 0; round < (deep > .15 ? 0 : 2); round++) Array.from(edges.keys()).map(function (k) { return [rnd(), k]; }).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (x) {
      var e = edges.get(x[1]), m, path, old = 0, gone = [], i, A, B, r, v; if (!e) return; m = around(); path = [e[0], e[1]];
      [0, 1].forEach(function (d) { for (;;) { var v = d ? path[path.length - 1] : path[0], w = d ? path[path.length - 2] : path[1], y; if (keep.has(v) || m.get(v).length !== 2) break; y = m.get(v)[0] === w ? m.get(v)[1] : m.get(v)[0]; if (d) path.push(y); else path.unshift(y); } });
      for (i = 1; i < path.length; i++) { old += edge(G, path[i - 1], path[i]).c + .001; gone.push([key(path[i - 1], path[i]), [path[i - 1], path[i]]]); edges.delete(gone[i - 1][0]); }
      m = around(); A = part(m, path[0]); B = part(m, path[path.length - 1]); r = spread(G, Array.from(A), 1, null, function (v) { return B.has(v) && !(G.N[v].lamp && B.size > 1); });
      if (r.v >= 0 && r.D[r.v] < old - 1) for (v = r.v; r.P[v] >= 0; v = r.P[v]) edges.set(key(v, r.P[v]), [v, r.P[v]]); else gone.forEach(function (g) { edges.set(g[0], g[1]); });
    });
    return around();
  }
  function point(q) { return { room: q.s.room.id, wall: q.s.id, at: Math.round((q.u - q.s.start) * q.s.step), height: q.z }; }
  // Az út futásai: a falban a törések, a mennyezeten a lámpák felé és a falak közt külön födémfutás
  function runs(G, w) {
    var out = [{ on: G.N[w[0]].lamp ? 'fodem' : 'fal', pts: [] }], last = out[0];
    w.forEach(function (v, i) {
      var q = G.N[v], A = G.N[w[i - 1]], C = G.N[w[i + 1]], back = i && edge(G, w[i - 1], v).t === 'men', on = !!C && edge(G, v, w[i + 1]).t === 'men'; if (q.lamp) return;
      if (back) { if (last.on === 'fal') out.push({ on: 'fodem', pts: [] }); out.push(last = { on: 'fal', pts: [] }); }
      if (i && C && (back || on || A.s !== q.s || C.s !== q.s || (A.u === q.u) !== (q.u === C.u))) last.pts.push(point(q)); if (on) out.push(last = { on: 'fodem', pts: [] });
    });
    return out.filter(function (r, i) { return !(i && out[i - 1].on === r.on && !r.pts.length); });
  }
  function walls(K, list, miss) {
    var fits = [K.board], G, B, seed = 7, best = null, reach, i; list.forEach(function (g) { fits = fits.concat(g.from, g.fits); }); G = graph(K, fits); B = G.T[K.board.id];
    reach = spread(G, [B], 1).D; list.forEach(function (g) { g.from = g.from.filter(ok); g.fits = g.fits.filter(function (f) { if (ok(f)) return true; miss(f); return false; }); }); list = list.filter(function (g) { return g.fits.length; }); if (!list.length) return;
    function ok(f) { return reach[G.T[f.id]] < Infinity; }
    function rnd() { seed = seed * 16807 % 2147483647; return seed / 2147483647; }
    var terms = []; list.forEach(function (g) { g.from.concat(g.fits).forEach(function (f) { var v = G.T[f.id]; if (v !== B && !has(terms, v)) terms.push(v); }); });
    var rules = {}, rooms = {}; list.forEach(function (g) { g.fits.forEach(function (f) { rooms[f.room] = true; }); }); Object.keys(rooms).forEach(function (r) { rules[r] = K.boxRules(K.W, K.home, K.item(r)).good; });
    var tries = Math.max(12, Math.min(TRIES, Math.round(TRIES * CALM / G.N.length))); for (i = 0; i < tries; i++) attempt(tree(G, terms, B, rnd, DEEP[i % DEEP.length]));
    best.boxes.forEach(function (b) { K.box(b); }); best.runs.forEach(function (r) { K.add(r[0], r[1], runs(G, r[2])); });

    // Egy hálózaton a csövek sorrendje, a dobozok és az összes munka ára
    function attempt(tr) {
      var up = new Map([[B, -1]]), far = new Map([[B, 0]]), l = [B], at = {}, boxes = [], out = [], used = new Set(), cost = 0;
      while (l.length) { var v = l.pop(); tr.get(v).forEach(function (x) { if (up.has(x)) return; up.set(x, v); far.set(x, far.get(v) + edge(G, v, x).len); l.push(x); }); }
      function spot(k) { return n(k) ? k : at[k] !== undefined ? at[k] : G.T[k]; }
      function walk(a, b) { var A = [spot(a)], C = [spot(b)], seen = new Map(), v, i = 0; for (v = A[0], A = []; v >= 0; v = up.get(v)) { seen.set(v, i++); A.push(v); } for (v = C[0], C = []; !seen.has(v); v = up.get(v)) C.push(v); return A.slice(0, seen.get(v) + 1).concat(C.reverse()); }
      function D(a, b) { var x = spot(a), y = spot(b), s = new Set(), v; for (v = x; v >= 0; v = up.get(v)) s.add(v); for (v = y; !s.has(v); v = up.get(v)); return far.get(x) + far.get(y) - 2 * far.get(v); }
      list.forEach(function (g, i) {
        order(g, K.board.id, D, function (ids, now, price) {
          var top = null, seen = {}; ids.forEach(function (f) { for (var v = spot(f); v >= 0; v = up.get(v)) {
            var q = G.N[v], c; if (seen[v]) break; seen[v] = true; if (q.lamp || !rooms[q.s.room.id] || !g.fits.some(function (f) { return f.room === q.s.room.id; }) || q.z !== K.W.H[q.s.room.id]) continue; c = far.get(v) + price(v); if (now - c <= SAVE || top && c >= top.c) continue;
            if (!rules[q.s.room.id](q.s, (q.u - q.s.start) * q.s.step, 150) || boxes.some(function (b) { return b.s === q.s && Math.abs(b.u - q.u) < 150; })) continue; top = { v: v, c: c, q: q };
          } }); if (!top) return null; var id = 'box' + i; at[id] = top.v; boxes.push({ key: id, s: top.q.s, u: top.q.u, room: top.q.s.room.id, wall: top.q.s.id, at: Math.round((top.q.u - top.q.s.start) * top.q.s.step), height: top.q.z }); return id;
        }, false, K.share && K.share()).forEach(function (e) { var w = walk(e[0], e[1]), j, x; for (j = 1; j < w.length; j++) { x = edge(G, w[j - 1], w[j]); cost += x.len * TUBE; if (!used.has(key(w[j - 1], w[j]))) { used.add(key(w[j - 1], w[j])); cost += x.c; } } out.push([e[0], e[1], w]); });
      });
      if (!best || cost < best.cost) best = { cost: cost, boxes: boxes, runs: out };
    }
  }
  // ---- Aljzatban, födémben ----
  function plane(K, list, miss) {
    var W = K.W, free = K.o.way === 'egyenes', main = K.o.via, foots = {}, ways = {}, gates = {}, lanes = {}, marks = {};
    // A szobában megjelölt helyek, ahol az aljzatban nem mehet cső; hit: átmegy-e valamelyiken a szakasz
    ET.zones(K.home).forEach(function (z) { var it = K.item(z.room); if (it && it.shape.corners) (marks[z.room] = marks[z.room] || []).push(ET.zoneBox(it, z)); });
    function hit(it, p, q) { return (marks[it.room.id] || []).some(function (b) { return ET.zoneHit(b, p, q, CLEAR); }); }
    // Hol éri el a szerelvény a felületet: egyenesen le vagy fel, nyílásnál előbb oldalra. { it, x, y, first: merre induljon, cut: marás a falban, pre: törés a falban }
    function foot(f, on) {
      var k = f.id + on, it = K.item(f.room), S, end, best = null, q; if (foots[k] !== undefined) return foots[k]; if (f.on !== 'fal') { q = ET.fittingPlace(it, f); return foots[k] = { it: it, x: q.x, y: q.y, first: 'x', cut: 0, pre: null }; }
      S = K.stop(W, f); end = on === 'aljzat' ? 0 : f_height(it); [S.u].concat(S.s.us).forEach(function (u) { var h = K.hits(S.s, u, u, S.z, end), c = Math.abs(u - S.u); if (h > 1 || c && (u - S.s.lo < INSET || S.s.hi - u < INSET || K.hits(S.s, S.u, u, S.z, S.z))) return; c += h ? SOFT : 0; if (!best || c < best.c) best = { u: u, c: c }; });
      if (!best) return foots[k] = null; q = { it: it, first: other(S.s.axis), cut: Math.abs(end - S.z) + best.c, pre: best.u === S.u ? null : { room: f.room, wall: f.wall, at: Math.round((best.u - S.s.start) * S.s.step), height: S.z } }; q[S.s.axis] = best.u; q[other(S.s.axis)] = S.s.at; if (on === 'aljzat' && hit(it, q, q)) q = null; return foots[k] = q;
    }
    function f_height(it) { return it.room.height; }
    function abs(it, p) { var q = ET.fittingPlace(it, { on: 'mennyezet', x: p.x, y: p.y }); return { x: q.x, y: q.y }; }
    // Egy szobán belül: { len, pts }, null, ha nem megy
    function inside(it, a, b, first, on) {
      var r, p, len = 0, at = a; if (free && on === 'aljzat' && (r = straight(it, a, b))) return r;
      r = K.ceiling(it, a, b, first); if (!r) return null; r.forEach(function (q) { p = abs(it, q); len += Math.abs(p.x - at.x) + Math.abs(p.y - at.y); at = p; }); return { len: len + Math.abs(b.x - at.x) + Math.abs(b.y - at.y), pts: r };
    }
    // Az aljzatban egyenesen, átlósan is; beugró saroknál a sarkot AWAY-re kerülve, a legrövidebben. null, ha így nem megy
    function straight(it, a, b) {
      function clear(p, q) { if (hit(it, p, q)) return false; if (it.shape.corners.length <= 4) return true; var l = Math.hypot(p.x - q.x, p.y - q.y), m = Math.ceil(l / 50), i; for (i = 1; i < m; i++) if (!ET.insideRoom(it.shape, p.x + (q.x - p.x) * i / m - it.x, p.y + (q.y - p.y) * i / m - it.y)) return false; return true; }
      if (clear(a, b)) return { len: Math.hypot(a.x - b.x, a.y - b.y), pts: [] };
      var P = [a, b], best, q, r = []; it.shape.corners.forEach(function (c) { // beugró sarok: a négy negyedből három a szobában van; a pont a hiányzóval átellenben
        var d = [[1, 1], [1, -1], [-1, -1], [-1, 1]], l = d.filter(function (v) { return !ET.insideRoom(it.shape, c.x + v[0], c.y + v[1]); }); if (l.length === 1) P.push({ x: it.x + c.x - l[0][0] * AWAY, y: it.y + c.y - l[0][1] * AWAY });
      });
      (marks[it.room.id] || []).forEach(function (b) { var m = 2 * CLEAR; [[b.x0 - m, b.y0 - m], [b.x1 + m, b.y0 - m], [b.x1 + m, b.y1 + m], [b.x0 - m, b.y1 + m]].forEach(function (c) { P.push({ x: c[0], y: c[1] }); }); });
      P = P.filter(function (p, i) { return i < 2 || ET.insideRoom(it.shape, p.x - it.x, p.y - it.y); }).map(function (p, i) { return { x: p.x, y: p.y, d: i ? Infinity : 0, prev: null, done: false }; });
      while ((best = P.filter(function (p) { return !p.done && p.d < Infinity; }).sort(function (x, y) { return x.d - y.d; })[0]) && best !== P[1]) { best.done = true; P.forEach(function (p) { var c = best.d + Math.hypot(p.x - best.x, p.y - best.y); if (!p.done && c < p.d && clear(best, p)) { p.d = c; p.prev = best; } }); }
      if (P[1].d === Infinity) return null; for (q = P[1].prev; q && q !== P[0]; q = q.prev) r.unshift(place(it, q)); return { len: P[1].d, pts: r };
    }
    function rough(it, a, b, on) { return free && on === 'aljzat' ? Math.hypot(a.x - b.x, a.y - b.y) : Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
    // Ugyanez, ha a szobában megjelölt hely van: a kerülővel együtt; Infinity, ha nem fér el mellette
    function span(it, a, b, on) { if (!free || on !== 'aljzat' || !marks[it.room.id]) return rough(it, a, b, on); var r = straight(it, a, b); return r ? r.len : Infinity; }
    // Átjutás a szomszéd szobába: az aljzatban az ajtóknál, máshol és a födémben bárhol a közös fal mentén
    function doors(on, A, C) {
      var out = []; W.contacts.forEach(function (c, i) {
        var ax = c.a.axis, us = []; if (c.hi - c.lo < 2 * NEAR) return;
        if (on === 'aljzat') c.a.holes.forEach(function (o) {
          if (o.o.type === 'ablak' || o.hi <= c.lo || o.lo >= c.hi) return; var l = Math.max(o.lo, c.lo), h = Math.min(o.hi, c.hi); us.push({ u: Math.round((l + h) / 2), w: h - l, c: 0 });
          if (free && h - l > 3 * INSET) us.push({ u: l + INSET, w: h - l, c: 0, to: 1 }, { u: h - INSET, w: h - l, c: 0, to: -1 }); // átlósan a közelebbi ajtófél mellett rövidebb; to: arra kerülnek mellé a többiek
        });
        [A[ax], C[ax], c.lo + NEAR, c.hi - NEAR].forEach(function (u) { u = Math.round(Math.max(c.lo + NEAR, Math.min(c.hi - NEAR, u))); if (!us.some(function (x) { return x.u === u; })) us.push({ u: u, w: 0, c: on === 'aljzat' ? WALL : 0 }); });
        us.forEach(function (x) { out.push({ c: c, no: i + '|' + x.u, u: x.u, w: x.w, to: x.to, cost: x.c + (c.thin ? 1 : 0) }); });
      }); return out;
    }
    function gate(g, s, u) { var p = {}; p[s.axis] = u; p[other(s.axis)] = s.at - s.out * (free && main === 'aljzat' ? THIN : INSET); return p; }
    // Az út két hely közt a szobákon át; costs: csak az ára kell
    function route(a, b, on) {
      var k = a.id + '|' + b.id + '|' + on, A, C, L, D, prev, done, i, best, q; if (ways[k] !== undefined) return ways[k]; A = foot(a, on); C = foot(b, on); if (!A || !C || A.it.group !== C.it.group) return ways[k] = null;
      if (A.it === C.it) return ways[k] = span(A.it, A, C, on) < Infinity ? { cost: span(A.it, A, C, on), via: [] } : null;
      L = doors(on, A, C); D = L.map(function () { return Infinity; }); D = { a: D, b: D.slice() }; prev = { a: [], b: [] }; done = {}; best = { cost: Infinity };
      // egy állapot: az átjáró melyik oldalán lép be; onnan a túloldalra jut
      function relax(it, p, base, from) { L.forEach(function (g, i) { ['a', 'b'].forEach(function (e) { if (g.c[e].item !== it) return; var c = base + span(it, p, gate(g, g.c[e], g.u), on) + g.cost + 2 * INSET + (wet(on, g.c.a.room, g.c.b.room) ? SOFT : 0); if (c < D[e][i]) { D[e][i] = c; prev[e][i] = from; } }); }); if (it === C.it) { var c = base + span(it, p, C, on); if (c < best.cost) best = { cost: c, from: from }; } }
      relax(A.it, A, 0, null);
      for (;;) { q = null; ['a', 'b'].forEach(function (e) { for (i = 0; i < L.length; i++) if (!done[e + i] && D[e][i] < (q ? D[q.e][q.i] : best.cost)) q = { e: e, i: i }; }); if (!q) break; done[q.e + q.i] = true; var f = q.e === 'a' ? 'b' : 'a', g = L[q.i]; relax(g.c[f].item, gate(g, g.c[f], g.u), D[q.e][q.i], q); }
      if (best.cost === Infinity) return ways[k] = null; best.via = []; for (q = best.from; q; q = prev[q.e][q.i]) best.via.unshift({ g: L[q.i], e: q.e }); return ways[k] = best;
    }
    /* Szilveszter, 2026-12-28: a fürdőben „nem mindegy, hogy hol vannak a vizes dolgok”. Amíg a tervben nincs megjelölve a kád, a zuhany vagy a WC helye, a fürdő padlójában nem megy cső: oda fentről, a födémből jön, vagy ha az
       nincs nyitva, a falban, a mennyezet alatt; átmenni is csak akkor megy rajta, ha nincs más út. Megjelölve mehet a padlóban, a megjelölt helyeket kikerülve; ahová így nem fér oda, oda ugyanúgy fentről jön */
    function shut(room) { return bath(room) && !marks[room.id]; }
    function wet(on, x, y) { return on === 'aljzat' && (shut(x) || shut(y)); }
    function dry(a, b) { return main === 'aljzat' && a.on === 'fal' && b.on === 'fal' && (shut(K.item(a.room).room) || shut(K.item(b.room).room) || Object.keys(marks).length > 0 && blocked(a, b)); }
    // A megjelölt helyek miatt nincs út a padlóban, vagy csak ajtó helyett falon át
    function blocked(a, b) {
      var k = 'x' + a.id + '|' + b.id, c, r; if (ways[k] !== undefined) return ways[k]; if (!foot(a, 'aljzat') || !foot(b, 'aljzat')) return ways[k] = true;
      if (free) { r = route(a, b, 'aljzat'); c = r ? r.cost : null; } else c = (nets.aljzat = nets.aljzat || grid('aljzat')).far(a, b); return ways[k] = c === null || c >= WALL && !!(marks[a.room] || marks[b.room]);
    }
    function side(a, b) { return a.on !== 'fal' || b.on !== 'fal' || dry(a, b) ? 'fodem' : main; }
    // Falban közvetlenül, ha úgy kevesebbet kell marni, mint kétszer le és fel
    function direct(a, b) { if (K.o.light === 'fal' && a.on === 'fal' && b.on === 'fal' && dry(a, b)) return K.route(W, K.stop(W, a), K.stop(W, b)); var r = a.on === 'fal' && b.on === 'fal' && a.room === b.room && a !== K.board && K.route(W, K.stop(W, a), K.stop(W, b), !dry(a, b)); return r && r.len + 1 < cuts(a, b, side(a, b)) ? r : null; }
    function cuts(a, b, on) { var A = foot(a, on), C = foot(b, on); return A && C ? A.cut + C.cut : Infinity; }
    function fit(id) { return ET.fittingById(K.home, id); }
    // Idegen lámpán megy-e át a lámpától a falig (a falfutás utolsó pontja) tartó rész
    function crossed(a, pts) {
      var e = pts[pts.length - 1], s = W.side[e.wall], ax = other(s.axis), it = K.item(a.room), p = ET.fittingPlace(it, a); return ET.fittings(K.home).some(function (f) { if (f === a || f.on === 'fal' || f.room !== a.room || !K.knows(f)) return false; var q = ET.fittingPlace(it, f); return q[s.axis] === p[s.axis] && (q[ax] - p[ax]) * (q[ax] - s.at) <= 0; });
    }
    /* A lámpa és a kapcsolója közt (a lámpa az első): a kapcsolótól fel, a falban a lámpa vonaláig, onnan merőlegesen a lámpához; null, ha nem lehet, vagy a falban aránytalanul nagy a kerülő.
       { cost: a falban futó rész kétszer számít, runs: a lámpától a kapcsolóig } */
    function drop(a, b) {
      var k = a.id + '|' + b.id, r, q, C; if (drops[k] !== undefined) return drops[k]; if (a.on === 'fal' || !ET.isSwitch(b) || a.room !== b.room) return drops[k] = null;
      r = K.toCeiling(K.stop(W, b), K.item(a.room), a); q = route(a, b, 'fodem'); C = foot(b, 'fodem'); if (r && q && C && r.cost > (q.cost + C.cut) * 1.2 + BEND || crossed(a, r.runs[0].pts)) r = null;
      return drops[k] = r && { cost: r.cost + r.wall, runs: r.runs.slice().reverse().map(function (x) { return { on: x.on, pts: x.pts.slice().reverse() }; }) };
    }
    function D(x, y) {
      var a = fit(x), b = fit(y), on = side(a, b), r = route(a, b, on), d = direct(a, b) || null, C = foot(b, on), w = drop(a, b), far; if (!d && !w && (!r || !C)) return 1e9; if (main === 'aljzat' && a !== K.board && bath(K.item(a.room).room) && a.room !== b.room) return SOFT + (r ? r.cost : 0); if (d) return d.len; if (w) return w.cost;
      far = free && on === 'aljzat' ? null : (nets[on] = nets[on] || grid(on)).far(a, b); return C.cut + (n(far) ? far : r.cost) * (1 + TUBE) + (free && on === 'aljzat' && a.room !== b.room ? ENTER : 0);
    }
    var jobs = [], used = {}, nets = {}, drops = {};
    list.forEach(function (g) {
      main = g.lamp ? K.o.light : K.o.via;
      g.fits = g.fits.filter(function (f) { if (D(K.board.id, f.id) < 1e9) return true; miss(f); return false; }); if (!g.fits.length) return;
      order(g, K.board.id, D, function () { return null; }, true, K.share && K.share()).forEach(function (e) {
        var a = fit(e[0]), b = fit(e[1]), on = side(a, b), d = direct(a, b), w = drop(a, b), r = d || w || route(a, b, on); if (!r || !d && !w && (!foot(a, on) || !foot(b, on))) { miss(b); return; }
        jobs.push({ a: a, b: b, on: on, r: r, runs: d ? [{ on: 'fal', pts: d.pts }] : w ? w.runs : null, drop: !d && w ? w.runs[1].pts[0] : null });
      });
    });
    // A közös nyomvonal: előbb a hosszú csövek, a többi, ha nem kerülő, melléjük; még kétszer mindegyik újra, a többi ismeretében
    ['aljzat', 'fodem'].forEach(function (on) {
      if (free && on === 'aljzat') return; var l = jobs.filter(function (q) { return !q.runs && q.on === on; }).sort(function (x, y) { return y.r.cost - x.r.cost; }), G, round; if (!l.length) return; G = nets[on] = nets[on] || grid(on); if (on === 'fodem') jobs.forEach(function (q) { if (q.drop) count({ keys: G.beam(q.a, q.drop) }, 1); }); // a táp a kapcsoló csöve mellett menjen a lámpához
     
      for (round = 0; round < 3; round++) l.forEach(function (q) { var w; if (q.way) count(q.way, -1); w = G.way(q); q.way = w || q.way; if (q.way) count(q.way, 1); }); used = {};
    });
    function count(w, d) { w.keys.forEach(function (k) { used[k] = (used[k] || 0) + d; }); }
    jobs.forEach(function (q) {
      var on = q.on, A = foot(q.a, on), C = foot(q.b, on), runs = q.runs, pts; if (runs) { K.add(q.a.id, q.b.id, runs); return; }
      pts = q.way ? q.way.pts : legs(q, A, C); runs = []; if (!pts) { miss(q.b); return; }
      if (A.pre) runs.push({ on: 'fal', pts: [A.pre] }); runs.push({ on: on, pts: pts }); if (C.pre) runs.push({ on: 'fal', pts: [C.pre] }); if (!K.add(q.a.id, q.b.id, runs, on === 'aljzat' ? free ? 'egyenes' : 'derek' : null)) miss(q.b);
    });
    // Szobáról szobára, a legrövidebben: az egyenes csövekhez, és ha a rácson nincs út
    function legs(q, A, C) {
      var at = A, it = A.it, first = A.first, pts = [], bad = false;
      function leg(to) { var s = inside(it, at, to, first, q.on); if (s) pts = pts.concat(s.pts); else bad = true; }
      q.r.via.forEach(function (v) {
        var g = v.g, s = g.c[v.e], t = g.c[v.e === 'a' ? 'b' : 'a'], no = lanes[g.no] = (lanes[g.no] || 0) + 1, room = Math.max(0, g.w / 2 - INSET), u = g.to ? g.u + g.to * Math.min(g.w - 2 * INSET, (no - 1) * 50) : g.w ? g.u + Math.max(-room, Math.min(room, (no % 2 ? 1 : -1) * (no >> 1) * 50)) : g.u, p = gate(g, s, u), z = gate(g, t, u); // az ajtóban egymás mellett
        leg(p); pts.push(place(s.item, p), place(t.item, z)); at = z; it = t.item; first = other(s.axis);
      }); leg(C); return bad ? null : pts;
    }
    /* Derékszögű rács a lakás alatt vagy fölött: a szerelvények, az ajtók és a falaktól AWAY-re futó sávok vonalai. way(job): egy cső útja:
       { pts: a kanyarok és a falátmenetek, keys: a rács érintett szakaszai } vagy null. Ahol már fut cső (used), ott olcsóbb; idegen lámpa helyén nem megy át */
    function grid(on) {
      var X = [], Y = [], ends = {}, at = {}, N = [], lamps = {}, ix = {}, iy = {}, E;
      function end(f) { var q = foot(f, on); if (q) ends[f.id] = q; }
      end(K.board); list.forEach(function (g) { var m = g.lamp ? K.o.light : K.o.via, up = m === 'aljzat' && [K.board].concat(g.from, g.fits).some(function (f) { return Object.keys(marks).length > 0 || bath(K.item(f.room).room); }); g.from.concat(g.fits).forEach(function (f) { if (on === 'fodem' ? up || g.lamp || f.on !== 'fal' || m === on : f.on === 'fal' && m === on) end(f); }); });
      Object.keys(ends).forEach(function (k) { X.push(ends[k].x); Y.push(ends[k].y); }); ET.fittings(K.home).forEach(function (f) { if (f.on === 'fal' || !K.knows(f)) return; var q = ET.fittingPlace(K.item(f.room), f); lamps[q.x + '_' + q.y] = f.id; });
      W.sides.forEach(function (s) { (s.axis === 'x' ? Y : X).push(s.at - s.out * AWAY); if (on === 'aljzat') s.holes.forEach(function (o) { if (o.o.type !== 'ablak') (s.axis === 'x' ? X : Y).push(Math.round((o.lo + o.hi) / 2)); }); });
      if (on === 'aljzat') Object.keys(marks).forEach(function (r) { marks[r].forEach(function (b) { X.push(b.x0 - 2 * CLEAR, b.x1 + 2 * CLEAR); Y.push(b.y0 - 2 * CLEAR, b.y1 + 2 * CLEAR); }); });
      function tidy(l) { return l.sort(asc).filter(function (v, i) { return !i || v !== l[i - 1]; }); } X = tidy(X); Y = tidy(Y); X.forEach(function (v, i) { ix[v] = i; }); Y.forEach(function (v, i) { iy[v] = i; });
      function spot(i, j) { return at[i + '_' + j]; }
      K.lay.rooms.forEach(function (it) {
        if (W.H[it.room.id] === undefined || !it.shape.corners) return; var c = it.shape.corners, xs = c.map(function (q) { return q.x + it.x; }), ys = c.map(function (q) { return q.y + it.y; }), x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
        X.forEach(function (x, i) { if (x <= x0 || x >= x1) return; Y.forEach(function (y, j) { if (y <= y0 || y >= y1 || [[-1, -1], [1, -1], [-1, 1], [1, 1]].some(function (d) { return !ET.insideRoom(it.shape, x - it.x + d[0], y - it.y + d[1]); }) || on === 'aljzat' && hit(it, { x: x, y: y }, { x: x, y: y })) return; at[i + '_' + j] = N.length; N.push({ x: x, y: y, i: i, j: j, it: it, lamp: lamps[x + '_' + y] }); }); });
      });
      E = N.map(function () { return []; });
      // Fal mellett fut-e a szakasz
      function beside(q, hit, ax) { var f = other(ax), u = (q[ax] + hit[ax]) / 2; return W.sides.some(function (s) { return s.item === q.it && s.axis === ax && Math.abs(s.at - q[f]) <= AWAY * 1.5 && u > s.lo && u < s.hi; }); }
      function link(a, b, ax, more, by) { var c = Math.abs(N[a][ax] - N[b][ax]) * (by || 1); E[a].push({ to: b, ax: ax, c: c, more: more }); E[b].push({ to: a, ax: ax, c: c, more: more }); }
      N.forEach(function (q, v) { ['x', 'y'].forEach(function (ax) {
        var L = ax === 'x' ? X : Y, k = (ax === 'x' ? q.i : q.j) + 1, w, f = other(ax), hit; while (k < L.length && (w = ax === 'x' ? spot(k, q.j) : spot(q.i, k)) === undefined) k++; if (w === undefined) return; hit = N[w];
        if (hit.it === q.it && on === 'aljzat' && marks[q.it.room.id] && marks[q.it.room.id].some(function (b) { return ET.zoneHit(b, q, hit, CLEAR); })) return;
        if (hit.it === q.it && ET.insideRoom(q.it.shape, (q.x + hit.x) / 2 - q.it.x, (q.y + hit.y) / 2 - q.it.y) && k === (ax === 'x' ? q.i : q.j) + 1) { link(v, w, ax, 0, beside(q, hit, ax) ? 1 : OPEN); return; }
        W.contacts.some(function (c) { // a közös falon át
          var s = c.a.item === q.it ? c.a : c.b, t = s === c.a ? c.b : c.a; if (s.item !== q.it || t.item !== hit.it || s.axis !== f || q[f] < c.lo + NEAR || q[f] > c.hi - NEAR || s.at < q[ax] || t.at > hit[ax] || s.at > t.at) return false;
          link(v, w, ax, on === 'aljzat' && !s.holes.concat(t.holes).some(function (o) { return o.o.type !== 'ablak' && q[f] > o.lo + NEAR && q[f] < o.hi - NEAR; }) ? WALL : (c.thin ? 1 : 0) + (wet(on, s.room, t.room) ? SOFT : 0)); return true;
        });
      }); });
      // A szerelvény talppontja: a mennyezeten maga a pont, a falon a merőlegesen legközelebbi rácspont
      function door(f) { var p = ends[f.id], v = spot(ix[p.x], iy[p.y]), ax = p.first, best = null; if (f.on !== 'fal') return v === undefined ? null : { v: v, ax: null, c: 0 }; N.forEach(function (q, k) { if (q.it === p.it && q[other(ax)] === p[other(ax)] && !(on === 'aljzat' && hit(q.it, p, q))) { var c = Math.abs(q[ax] - p[ax]); if (!best || c < best.c) best = { v: k, ax: ax, c: c }; } }); return best; }
      // Legolcsóbb utak S-től; T: ennél megáll; only: csak ebben a szobában. A fal melletti sávra érve a csonk utáni kanyar nem számít. at(v): a csomópont legkisebb ára
      function walk(S, T, only) {
        var D = new Float64Array(2 * N.length).fill(Infinity), P = new Int32Array(2 * N.length).fill(-1), H = new Heap(), q, v, d;
        function turn(k, c, from) { if (c < D[k] - 1e-6) { D[k] = c; P[k] = from; H.push(c, k); } }
        turn(2 * S.v, 0, -1); turn(2 * S.v + 1, 0, -1);
        while (H.l.length) {
          q = H.pop(); if (q[0] > D[q[1]]) continue; v = q[1] >> 1; d = q[1] & 1; if (T && v === T.v) return { P: P, goal: q[1] };
          turn(q[1] ^ 1, q[0] + BEND, q[1]); if (v !== S.v && N[v].lamp) continue;
          E[v].forEach(function (e) { if ((e.ax === 'y') !== !!d || only && N[e.to].it !== only) return; turn(2 * e.to + d, q[0] + e.c * (T && used[key(v, e.to)] ? SHARE : 1) + e.more, q[1]); });
        }
        return { P: P, goal: -1, at: function (v) { return Math.min(D[2 * v], D[2 * v + 1]); } };
      }
      var known = {};
      return {
        // A mennyezeti rész rácsszakaszai a lámpától (f) a fal at pontjáig
        beam: function (f, at) {
          var s = W.side[at.wall], ax = other(s.axis), p = ends[f.id], l = N.map(function (q, v) { return v; }).filter(function (v) { var q = N[v]; return q.it === s.item && q[s.axis] === p[s.axis] && (q[ax] - p[ax]) * (q[ax] - s.at) <= 0; }).sort(function (a, b) { return N[a][ax] - N[b][ax]; });
          return l.slice(1).map(function (v, i) { return key(l[i], v); });
        },
        // Milyen messze van a két szerelvény ezen a rácson; null, ha nincs út
        far: function (a, b) { var S = ends[a.id] && door(a), T = ends[b.id] && door(b), c; if (!S || !T) return null; c = (known[a.id] = known[a.id] || walk(S, null)).at(T.v); return c < Infinity ? c + S.c + T.c : null; },
        way: function (job) {
          var S = door(job.a), T = door(job.b), r, v, w = [], keys = [], pts = []; if (!S || !T) return null; r = job.a.room === job.b.room ? walk(S, T, N[S.v].it) : null; if (!r || r.goal < 0) r = walk(S, T); // egy szobán belül nem megy ki a szobából
          if (r.goal < 0) return null; for (v = r.goal; v >= 0; v = r.P[v]) if (w[0] !== v >> 1) w.unshift(v >> 1);
          w.forEach(function (v, i) {
            var a = N[w[i - 1]], q = N[v], b = N[w[i + 1]], pa = a || (S.ax ? ends[job.a.id] : null), pb = b || (T.ax ? ends[job.b.id] : null); if (i) keys.push(key(w[i - 1], v)); if (!pa || !pb) return;
            if (a && a.it !== q.it || b && b.it !== q.it || (pa.x === q.x) !== (q.x === pb.x)) pts.push(place(q.it, q));
          }); return { pts: pts, keys: keys };
        }
      };
    }
    function place(it, p) { var q = ET.roomPoint(it, p); return { room: it.room.id, x: Math.round(q.x), y: Math.round(q.y) }; }
  }

  ET.starNet = { graph: graph, spread: spread, edge: edge, tree: tree, runs: runs, key: key }; // js/home-ring.js
  /* K: { p, home, lay, W, J, o, board, stop, hits, route, ceiling, boxRules, item, add(a, b, futások, irány), box(hely), knows(f): ismert-e a helye, miss(f): nem vezethető oda cső }, miss: a bekötendő szerelvények */
  ET.starPipes = function (K, miss) { if (K.o.join) K.share = shares(K); var list = groups(K, miss), wall = list.filter(function (g) { return (g.lamp ? K.o.light : K.o.via) === 'fal'; }), rest = list.filter(function (g) { return wall.indexOf(g) < 0; }); if (wall.length) walls(K, wall, K.miss); if (rest.length) plane(K, rest, K.miss); };
})(typeof globalThis !== 'undefined' ? globalThis : this);
