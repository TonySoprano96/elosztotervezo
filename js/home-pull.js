/* Lakástervező – kézzel húzott vezeték: két pont között, a már lerakott csöveken végig. Képernyő nélkül (tests/home.test.js); a mozdulat és a lapok: js/home-pull-ui.js.
   Szilveszter, 2026-12-28: „adott egy pont, és amelyik pontra rámegyek, az addig húzza egybe a vezetéket”; a kötődobozon a vezeték egyben is átmehet, kötés csak ott kell, ahol elágazik.

   p.home.pulls = [{ id, a, b: két szerelvény, circuit: a kör készüléke, pipes: [a csövek a-tól b-ig], kinds: melyik ereket húzta, az ET.PULL_KINDS közül; ha nincs, amelyik oda kell }] – csak ha a felhasználó húzott vezetéket
   cső.pulled = { ér kulcsa: keresztmetszet } a húzásokból a csőbe került erek; a cső.wires darabszámában benne vannak, az efölötti rész a felhasználóé.
     Az ér kulcsa „kör.L”, mint a js/home-box.js-ben. Ugyanaz a kulcs a doboz két csövében ugyanaz a szál: vágás nélkül megy át; három vagy több csőben: ott ágazik el.

   Milyen ér kell: a dobozok közti részenként, az ET.END_CORES szerint. Táp: fázis, nulla, föld (háromfázisú körnél 5). A kör tápja egy csőben egyszer megy, akárhány húzás osztozik rajta.
     Kapcsoló és doboz (vagy lámpa) közt a kapcsoló erei, lámpához a kapcsolt ér, nulla, föld. Az összetartozó kapcsolók és lámpák: f.pair. A váltók sorrendje: az elosztóhoz közelebbi az első, az kapja a fázist.
     Ha a felhasználó megmondta, melyik ereket húzza (kinds), végig csak azok mennek: K a kapcsolt fázis (csillárnál kettő), J a játszószál (két ér, a kereszt és a doboz közt négy).
   Ha a cső nem ér véget a szerelvénynél, de átmegy a dobozán (ET.PASS_NEAR), húzáskor ott kettéválik: a két fele ugyanaz a cső marad, mérettel és vezetékekkel együtt. */
(function (root) {
  'use strict';
  var ET = root.ET;

  var KINDS = ET.PULL_KINDS = ['L', 'K', 'J', 'N', 'PE'];
  function kindsOf(l) { l = KINDS.filter(function (k) { return Array.isArray(l) && l.indexOf(k) >= 0; }); return l.length ? l : null; }
  ET.PASS_NEAR = 40; // ennyire a cső tengelyétől a szerelvény közepe még a csövön van, mm: egy szerelvénydoboz sugara

  function pipesOf(home) { return home && home.pipes || []; }
  function pipeAt(home, id) { return pipesOf(home).filter(function (c) { return c.id === id; })[0] || null; }
  function fit(home, id) { return ET.fittingById(home, id); }
  function pulls(home) { return home && home.pulls || []; }
  function devOf(p, id) { return ET.homeRings(p).filter(function (c) { return c.dev.id === id; })[0] || null; }
  function csOf(dev) { var cs = Number(dev.circuit.cs) || null; return ET.WIRE_SIZES.indexOf(cs) < 0 ? null : cs; }
  function turn(f) { return f.kind === 'valto' || f.kind === 'kereszt'; }
  function other(c, id) { return c.a === id ? c.b : c.a; }
  ET.pullById = function (home, id) { return pulls(home).filter(function (u) { return u.id === id; })[0] || null; };
  ET.pullsIn = function (home, pipe) { return pulls(home).filter(function (u) { return u.pipes.indexOf(pipe) >= 0; }); };
  ET.pullsAt = function (home, id) { return pulls(home).filter(function (u) { return u.a === id || u.b === id; }); };
  ET.pulledCount = function (c, cs) { return c.pulled ? Object.keys(c.pulled).filter(function (k) { return c.pulled[k] === cs; }).length : 0; };

  // ---- Az út ----
  // Az út szerelvényei sorban, vagy null, ha a csövek már nem vezetnek a-tól b-ig
  function nodes(home, u) {
    var at = u.a, out = [at]; if (!fit(home, u.a) || !fit(home, u.b) || !u.pipes.length) return null;
    return u.pipes.every(function (id) { var c = pipeAt(home, id); if (!c || c.a !== at && c.b !== at) return false; at = other(c, at); out.push(at); return true; }) && at === u.b ? out : null;
  }
  // A legrövidebb út a csöveken; az elosztón nem megy át, másik kör külön csövén (pipe.circuit) csak ha nincs más
  function route(home, a, b, ring, lens) {
    var best = {}, done = {}, at = a, out = []; best[a] = { d: 0 };
    while (at && at !== b) {
      done[at] = true; if (at === a || fit(home, at).kind !== 'eloszto') pipesOf(home).forEach(function (c) {
        if (c.a !== at && c.b !== at) return; var to = other(c, at), d; if (done[to] || !fit(home, to)) return;
        d = best[at].d + 1 + lens(c) + (c.circuit && ring && c.circuit !== ring ? 1e7 : 0); if (!best[to] || d < best[to].d) best[to] = { d: d, prev: at, pipe: c.id };
      });
      at = null; Object.keys(best).forEach(function (id) { if (!done[id] && (at === null || best[id].d < best[at].d)) at = id; });
    }
    if (at !== b) return null; while (at !== a) { out.unshift(best[at].pipe); at = best[at].prev; } return out;
  }
  function measure(home) {
    var lay = null, had = {}; return function (c) { if (had[c.id] === undefined) { lay = lay || ET.homeLayout(home.rooms, home.links); var s = ET.pipeShape(home, c, lay); had[c.id] = s.len === null ? s.known + 1e5 : s.len; } return had[c.id]; };
  }
  function reach(home, from, without) {
    var seen = {}, l = [from]; seen[from] = 0; while (l.length) { var v = l.shift(); pipesOf(home).forEach(function (c) { if (c.a !== v && c.b !== v || without && without.indexOf(c.id) >= 0) return; var to = other(c, v); if (seen[to] === undefined) { seen[to] = seen[v] + 1; l.push(to); } }); } return seen;
  }
  // Hol hiányzik a cső: a két különálló csőhálózat egymáshoz legközelebbi két szerelvénye
  function gap(home, a, b) {
    var A = reach(home, a), B = reach(home, b), lay = ET.homeLayout(home.rooms, home.links), best = null;
    function spot(id) { var f = fit(home, id), q = f && ET.pipeSpot(lay, f); return q && { x: q.x, y: q.y }; }
    Object.keys(A).forEach(function (x) { var p = spot(x); if (p) Object.keys(B).forEach(function (y) { var q = spot(y), d = q ? Math.abs(p.x - q.x) + Math.abs(p.y - q.y) : Infinity; if (!best || d < best.d) best = { d: d, a: x, b: y }; }); });
    return best ? [best.a, best.b] : [a, b];
  }

  // ---- Milyen erek kellenek ----
  // A pár váltói és keresztjei sorban, az elosztótól: az első kapja a fázist, az utolsó adja a kapcsolt eret
  function rowOf(home, f, far) {
    var l = ET.fittings(home).filter(function (x) { return turn(x) && (x === f || f.pair && x.pair === f.pair); }); function d(x) { return far[x.id] === undefined ? Infinity : far[x.id]; }
    function by(x, y) { return d(x) === d(y) ? 0 : d(x) - d(y); } var ends = l.filter(function (x) { return x.kind === 'valto'; }).sort(by), mid = l.filter(function (x) { return x.kind === 'kereszt'; }).sort(by); return ends.slice(0, 1).concat(mid, ends.slice(1));
  }
  // { cső: { ér kulcsa: keresztmetszet } } az összes húzásból
  ET.pullNeeds = function (p) {
    var home = p.home, out = {}, board = ET.boardOf(home), far = board ? reach(home, board.id) : {}, segs = [], onward = {};
    function mates(f) { return f.pair ? ET.fittings(home).filter(function (x) { return ET.pairable(x) && x.pair === f.pair; }) : [f]; }
    function group(f) { return f.pair || f.id; }
    function lives(f) { var n = mates(f).some(function (x) { return x.kind === 'csillar'; }) ? 2 : 1; return ['K' + group(f)].concat(n > 1 ? ['K' + group(f) + '_2'] : []); }
    function legs(f, i, j) { var o = []; for (; i < j; i++) o.push('J' + group(f) + '_' + i + 'a', 'J' + group(f) + '_' + i + 'b'); return o; }
    function ends(f) { // a kapcsoló saját erei
      var row, i; if (!turn(f)) return ['L'].concat(lives(f)); row = rowOf(home, f, far); i = row.indexOf(f);
      if (f.kind === 'kereszt') return legs(f, Math.max(0, i - 1), Math.max(0, i - 1) + 2); return i > 0 ? legs(f, i - 1, i).concat(lives(f)) : ['L'].concat(legs(f, 0, 1));
    }
    function lampEnds(f) { return mates(f).some(ET.isSwitch) ? lives(f).concat('N', 'PE') : null; }
    function apart(x, y) { var row = rowOf(home, x, far), i = row.indexOf(x), j = row.indexOf(y); return legs(x, Math.min(i, j), Math.max(i, j)); }
    pulls(home).forEach(function (u) {
      var way = nodes(home, u), ring = devOf(p, u.circuit), from = 0; if (!way || !ring) return;
      way.forEach(function (id, i) { if (!i || i < way.length - 1 && fit(home, id).kind !== 'doboz') return; segs.push({ u: u, s: fit(home, way[from]), t: fit(home, id), pipes: u.pipes.slice(from, i), dev: ring.dev }); from = i; });
    });
    // A felhasználó által kiválasztott erek; a és b a húzás két vége
    function own(u, dev) {
      var a = fit(home, u.a), b = fit(home, u.b), sw = ET.isSwitch(a) ? a : ET.isSwitch(b) ? b : null, f = sw || (a.kind === 'lampa' ? a : b.kind === 'lampa' ? b : a), out = [];
      u.kinds.forEach(function (k) {
        if (k === 'L') out = out.concat(ET.is3P(dev) ? ['L1', 'L2', 'L3'] : ['L']); else if (k === 'K') out = out.concat(lives(f)); else if (k !== 'J') out.push(k);
        else if (turn(a) && turn(b) && a.pair && a.pair === b.pair) out = out.concat(apart(a, b)); else if (sw && turn(sw)) out = out.concat(ends(sw).filter(function (x) { return x.charAt(0) === 'J'; })); else out = out.concat(legs(f, 0, 1));
      }); return out;
    }
    segs.forEach(function (g) { g.feed = ET.is3P(g.dev) ? ['L1', 'L2', 'L3', 'N', 'PE'] : ['L', 'N', 'PE']; g.keys = g.u.kinds ? own(g.u, g.dev) : keysOf(g); if (g.keys === g.feed) [g.s, g.t].forEach(function (f) { onward[f.id] = true; }); });
    // null: a kapcsoló és a doboz közti rész, amihez a többi rész is kell
    function keysOf(g) {
      var s = g.s, t = g.t, a = fit(home, g.u.a), b = fit(home, g.u.b), sw = ET.isSwitch(s) ? s : ET.isSwitch(t) ? t : null, lamp = s.kind === 'lampa' ? s : t.kind === 'lampa' ? t : null, x = sw && (sw === s ? t : s);
      if (s.kind === 'eloszto' && t.kind !== 'doboz' || t.kind === 'eloszto' && s.kind !== 'doboz') return g.feed;
      if (sw && x.kind === 'doboz' || sw && x.kind === 'lampa' && x.pair && x.pair === sw.pair) return null;
      if (sw && ET.isSwitch(x) && turn(sw) && turn(x) && sw.pair && sw.pair === x.pair) return apart(sw, x).concat('N', 'PE');
      if (lamp && !sw) { x = lamp === s ? t : s; if (x.kind === 'doboz' || x.kind === 'lampa' && x.pair && x.pair === lamp.pair) return lampEnds(lamp) || g.feed; }
      if (s.kind === 'doboz' && t.kind === 'doboz' && ET.pairable(a) && ET.pairable(b) && a.pair && a.pair === b.pair) return turn(a) && turn(b) ? apart(a, b) : a.kind === 'lampa' && b.kind === 'lampa' ? lampEnds(a) || g.feed : ET.isSwitch(a) && ET.isSwitch(b) ? g.feed : lives(a);
      return g.feed;
    }
    segs.forEach(function (g) {
      var keys = g.keys, sw, x, seen, cs; if (!keys) {
        sw = ET.isSwitch(g.s) ? g.s : g.t; x = sw === g.s ? g.t : g.s; keys = ends(sw); seen = board ? reach(home, board.id, g.pipes) : {};
        if (seen[sw.id] !== undefined && seen[x.id] === undefined) keys = keys.filter(function (k) { return k !== 'L'; }).concat(x.kind === 'lampa' ? [] : ['L'], 'N', 'PE'); // a táp a kapcsoló felől jön
        else if (onward[sw.id]) keys = keys.concat('L', 'N', 'PE'); // a kapcsolóról a táp is megy tovább
      } else if (keys !== g.feed && !g.u.kinds) [g.s, g.t].forEach(function (f) { if (f.kind === 'lampa' && onward[f.id]) keys = keys.concat(g.feed); });
      g.pipes.forEach(function (id) { var o = out[id] = out[id] || {}, had = pipeAt(home, id).pulled || {}; keys.forEach(function (k) { k = g.u.circuit + '.' + k; cs = csOf(g.dev) || had[k]; if (cs) o[k] = cs; }); });
    }); return out;
  };
  // Egy húzott ér: { circuit, role }
  ET.pulledCore = function (key) { var i = key.lastIndexOf('.'), k = key.slice(i + 1); return { circuit: key.slice(0, i), role: ET.CORE_ROLES[k] ? k : k.charAt(0) }; };

  /* Minden módosítás után: a húzások a mostani csövekhez, körökhöz, párokhoz igazodnak. Megszűnt csőnél másik utat keres; ha nincs, a húzás is megszűnik, az erei kikerülnek a többi csőből.
     Ami a kör vezetékéből már a csőben volt (például a javaslat átvételéből), azt nem számolja kétszer. */
  ET.keepPulls = function (p) {
    var home = p.home, lens = null, need, R; if (!home || !home.pulls && !pipesOf(home).some(function (c) { return c.pulled; })) return;
    home.pulls = pulls(home).filter(function (u) {
      var on = [u.a, u.b].map(function (id) { var f = fit(home, id); return f && ET.needsCircuit(f) && f.circuit && devOf(p, f.circuit) ? f.circuit : null; }).filter(Boolean), way; if (on.length && on.every(function (k) { return k === on[0]; })) u.circuit = on[0];
      if (!devOf(p, u.circuit)) return false; if (nodes(home, u)) return true; if (!fit(home, u.a) || !fit(home, u.b)) return false; lens = lens || measure(home); way = route(home, u.a, u.b, u.circuit, lens); if (!way) return false; u.pipes = way; return true;
    }); if (!home.pulls.length) delete home.pulls; need = ET.pullNeeds(p);
    pipesOf(home).forEach(function (c) {
      var now = need[c.id] || {}, was = c.pulled || {}, add = {}, free = {}; if (JSON.stringify(now) === JSON.stringify(was)) return;
      Object.keys(now).forEach(function (k) { if (was[k] !== now[k]) { var q = ET.pulledCore(k).circuit + '|' + now[k]; add[q] = (add[q] || 0) + 1; } });
      if (c.wires && Object.keys(add).length) { R = R || ET.homeCircuits(p); ET.pipeCores(p, c, R).list.forEach(function (x) { if (x.circuit && !was[x.key]) { var q = x.circuit + '|' + x.cs; free[q] = (free[q] || 0) + 1; } }); }
      var by = {}; Object.keys(was).forEach(function (k) { if (now[k] !== was[k]) by[was[k]] = (by[was[k]] || 0) - 1; }); Object.keys(add).forEach(function (q) { var cs = q.slice(q.lastIndexOf('|') + 1); by[cs] = (by[cs] || 0) + Math.max(0, add[q] - (free[q] || 0)); });
      delete c.pulled; Object.keys(by).forEach(function (cs) { if (by[cs]) ET.addWires(home, c.id, Number(cs), by[cs]); }); if (Object.keys(now).length) c.pulled = now;
    });
  };

  // ---- Húzás ----
  /* Mi lenne, ha a megadott pontokon végighúzná: { legs: [{ a, b, pipes }], circuit, pair: [kapcsoló, lámpa] vagy null }; a közbenső kötődobozokon a vezeték egyben megy át, a többi közbenső pont a vezeték vége és a következő eleje.
     Különben { text }, mellette ask: 'kor', ha a kört a felhasználónak kell kiválasztania; gap: [két szerelvény], ahol a cső hiányzik; same: a már meglévő húzás. circuit: a kiválasztott kör, elhagyható */
  ET.pullPlan = function (p, stops, circuit, kinds) {
    var q = plan(p, stops, circuit, kinds), w, z; if (!q.gap) return q; w = cutPipes(p.home, stops); if (!w) return q; z = plan(Object.assign({}, p, { home: w.home }), stops, circuit, kinds); if (z.gap) return z; z.home = w.home; z.was = w.was; return z;
  };
  // A csövek, amelyek egy megadott, még csőhöz nem kötött szerelvényen csak átmennek, ott kettéválnak. { home: a terv másolata, was: { új cső: amelyikből lett } } vagy null; a terv érintetlen
  function cutPipes(from, stops) {
    var home = null, was = {}; stops.forEach(function (id) {
      var now = home || from, f = fit(now, id), hit; if (!f || f.on !== 'fal' || ET.pipesAt(now, id)) return; hit = passOf(now, f); if (!hit) return;
      if (!home) home = ET.util.clone(from); cutPipe(home, pipeAt(home, hit.pipe), id, hit, was);
    }); return home && { home: home, was: was };
  }
  // Melyik cső megy át a szerelvényen, és hol: { pipe, run, i } a futás i. pontja elé, vagy { pipe, end: 'a' | 'b' }: a végénél a födémből, aljzatból jövő függőleges részen
  function passOf(home, f) {
    var lay = ET.homeLayout(home.rooms, home.links), p = ET.pipeSpot(lay, f), best = null; if (!p || typeof f.height !== 'number') return null;
    pipesOf(home).forEach(function (c) {
      ET.pipeShape(home, c, lay).legs.forEach(function (l) {
        var a = l.from, b = l.to, v = [b.x - a.x, b.y - a.y, b.z - a.z], w = [p.x - a.x, p.y - a.y, f.height - a.z], n = v[0] * v[0] + v[1] * v[1] + v[2] * v[2], t, d, q, end; if (l.on !== 'fal' || typeof a.z !== 'number' || typeof b.z !== 'number' || !n) return;
        t = (v[0] * w[0] + v[1] * w[1] + v[2] * w[2]) / n; if (t <= 0 || t >= 1) return; d = Math.hypot(w[0] - t * v[0], w[1] - t * v[1], w[2] - t * v[2]); if (d > ET.PASS_NEAR || best && d >= best.d) return;
        q = l.slot && c.runs[l.slot.run]; if (q && q.on === 'fal' && l.slot.i !== undefined) { best = { d: d, pipe: c.id, run: l.slot.run, i: l.slot.i }; return; }
        end = ['a', 'b'].filter(function (k) { var e = fit(home, c[k]), s = e && e.on === 'fal' && ET.pipeSpot(lay, e); return s && Math.hypot(s.x - a.x, s.y - a.y) < 1 && Math.hypot(s.x - b.x, s.y - b.y) < 1; })[0]; if (end) best = { d: d, pipe: c.id, end: end };
      });
    }); return best;
  }
  // Az első fele marad az eredeti cső, a második új; a rajta átmenő húzások és a túlsó doboz kötései követik
  function cutPipe(home, c, id, hit, was) {
    var two = ET.util.clone(c), far = fit(home, c.b), r = c.runs[hit.run], wall = [{ on: 'fal', pts: [] }]; two.id = ET.util.uid(); two.a = id;
    if (hit.end === 'b') two.runs = wall; else if (hit.end === 'a') c.runs = wall;
    else { two.runs = [{ on: 'fal', pts: r.pts.slice(hit.i) }].concat(two.runs.slice(hit.run + 1)); c.runs = c.runs.slice(0, hit.run).concat({ on: 'fal', pts: r.pts.slice(0, hit.i) }); }
    pulls(home).forEach(function (u) { var at = u.a, l = []; u.pipes.forEach(function (x) { var q = pipeAt(home, x), fwd = q && q.a === at; if (x === c.id) l = l.concat(fwd ? [c.id, two.id] : [two.id, c.id]); else l.push(x); if (q) at = other(q, at); }); u.pipes = l; });
    function moved(l) { return l.map(function (e) { return e.indexOf(c.id + '|') === 0 ? two.id + e.slice(c.id.length) : e; }); } if (far && far.joins) far.joins = far.joins.map(moved); if (far && far.loose) far.loose = moved(far.loose);
    c.b = id; home.pipes.splice(home.pipes.indexOf(c) + 1, 0, two); was[two.id] = was[c.id] || c.id;
  }
  function plan(p, stops, circuit, kinds) {
    var home = p.home, l = stops.filter(function (id, i) { return i === 0 || id !== stops[i - 1]; }).map(function (id) { return fit(home, id); }), last = l.length - 1, rings = [], out = { legs: [], circuit: null, pairs: [] }, lens, part, bad = null, dev, a, b, legs = [];
    if (last < 1 || l.some(function (f) { return !f; })) return { text: 'Két különböző pont kell a vezetékhez.' }; function name(f) { return ET.fittingName(f); }
    l.forEach(function (f) { if (ET.needsCircuit(f) && f.circuit && devOf(p, f.circuit) && rings.indexOf(f.circuit) < 0) rings.push(f.circuit); });
    if (rings.length > 1) return { text: 'Nem egy körön vannak: ' + l.filter(function (f) { return ET.needsCircuit(f) && rings.indexOf(f.circuit) >= 0; }).map(function (f) { return name(f) + ' ' + devOf(p, f.circuit).no + '. kör'; }).join(', ') + '. Előbb tedd őket egy körre a lapjukon.' };
    lens = measure(home); part = [l[0]]; l.slice(1).forEach(function (f, i) { part.push(f); if (f.kind !== 'doboz' || i === last - 1) { legs.push(part); part = [f]; } });
    circuit = rings[0] || circuit || null;
    legs.some(function (g) {
      var i, way = [], one, seen = {}; a = g[0]; b = g[g.length - 1]; if (a === b) { bad = { text: 'Ide nem érkezhet: innen indult a vezeték.' }; return true; }
      for (i = 1; i < g.length; i++) { one = route(home, g[i - 1].id, g[i].id, circuit, lens); if (!one) { one = gap(home, g[i - 1].id, g[i].id); bad = { text: 'Nincs végig cső. Itt hiányzik: ' + name(fit(home, one[0])) + ' és ' + name(fit(home, one[1])) + ' között.', gap: one }; return true; } way = way.concat(one); }
      if (way.some(function (id) { var x = seen[id]; seen[id] = true; return x; })) way = route(home, a.id, b.id, circuit, lens); // zsákutcába nem megy be és vissza
      one = kindsOf(typeof kinds === 'function' ? kinds(a.id, b.id) : kinds); out.legs.push({ a: a.id, b: b.id, pipes: way, kinds: one }); return false;
    }); if (bad) return bad;
    if (!circuit) { // dobozból indulva az ott átmenő egyetlen kör; ha csak átmegy a dobozon, az nem mond semmit a köréről
      [l[0]].forEach(function (f) { if (f.kind === 'doboz') pulls(home).forEach(function (u) { var w = nodes(home, u); if (w && w.indexOf(f.id) >= 0 && rings.indexOf(u.circuit) < 0) rings.push(u.circuit); }); }); if (rings.length === 1) circuit = rings[0];
    }
    if (!circuit || !devOf(p, circuit)) return { text: 'Melyik kör vezetéke?', ask: 'kor', legs: out.legs }; dev = devOf(p, circuit); out.circuit = circuit;
    if (!csOf(dev.dev)) return { text: dev.no + '. kör: ' + (dev.dev.circuit.cs ? 'a keresztmetszete itt nem választható.' : 'nincs megadva a vezeték keresztmetszete. Írd be a kör lapján.'), ring: circuit };
    out.legs.some(function (g) {
      if (g.kinds && g.kinds.indexOf('K') < 0 && g.kinds.indexOf('J') < 0) return false;
      var x = fit(home, g.a), y = fit(home, g.b); if (!ET.pairable(x) || !ET.pairable(y) || ET.isSwitch(x) === ET.isSwitch(y) && !(turn(x) && turn(y))) return false;
      if (x.pair && y.pair && x.pair !== y.pair) { bad = { text: name(x) + ' (' + ET.pairLetter(x.pair) + ') és ' + name(y) + ' (' + ET.pairLetter(y.pair) + ') nem egy párban van. Előbb javítsd a párosítást a lapjukon.' }; return true; } if (!x.pair || !y.pair) out.pairs.push([x.id, y.id]); return false;
    }); if (bad) return bad;
    // Ami már ott van, azt nem húzza be még egyszer
    a = out.legs.map(function (g) {
      var l = pulls(home).filter(function (u) { var fwd = u.a === g.a && u.b === g.b; return u.circuit === circuit && (fwd || u.a === g.b && u.b === g.a) && u.pipes.join() === (fwd ? g.pipes : g.pipes.slice().reverse()).join(); }), more;
      if (!g.kinds || !l.length) return l.filter(function (u) { return !u.kinds; })[0]; more = Object.assign({}, home, { pulls: pulls(home).concat({ id: '', a: g.a, b: g.b, circuit: circuit, pipes: g.pipes, kinds: g.kinds }) });
      return canon(ET.pullNeeds(Object.assign({}, p, { home: more }))) === canon(ET.pullNeeds(p)) ? l[0] : undefined;
    });
    if (a.every(Boolean)) return { text: 'Itt már megy ez a vezeték.', same: a.map(function (u) { return u.id; }) }; out.legs = out.legs.filter(function (g, i) { return !a[i]; }); return out;
  }
  function canon(need) { return JSON.stringify(Object.keys(need).sort().map(function (id) { return [id, Object.keys(need[id]).sort().map(function (k) { return [k, need[id][k]]; })]; })); }
  // Ugyanez végrehajtva: { ok, made: [az új húzások], circuit }, vagy { ok: false, … a pullPlan válasza }, ilyenkor semmi nem változott. A kör nélküli végpontok megkapják a kört, a kapcsoló és a lámpa összepárosodik
  ET.pullWire = function (p, stops, circuit, kinds) {
    var q = ET.pullPlan(p, stops, circuit, kinds), home = p.home; if (q.text) return Object.assign({ ok: false }, q);
    if (q.home) { ['pipes', 'pulls', 'fittings'].forEach(function (k) { if (q.home[k]) home[k] = q.home[k]; }); delete q.home; }
    ET.assignCircuit(p, stops.filter(function (id) { var f = fit(home, id); return ET.needsCircuit(f) && !(f.circuit && devOf(p, f.circuit)); }), q.circuit);
    q.pairs.forEach(function (l) { var x = fit(home, l[0]), y = fit(home, l[1]); ET.setPair(home, l, x.pair || y.pair || ET.nextPair(home)); });
    q.made = q.legs.map(function (g) { var u = { id: ET.util.uid(), a: g.a, b: g.b, circuit: q.circuit, pipes: g.pipes }; if (g.kinds) u.kinds = g.kinds; home.pulls = pulls(home).concat(u); return u.id; }); ET.keepPulls(p); return Object.assign({ ok: true }, q);
  };
  /* Egy szerelvény teljes bekötése egy koppintásra (Szilveszter, 2026-12-28: a kézi vezetékezés erenként, szakaszonként „borzalom”): az elosztótól minden ér, ami hozzá kell, a meglévő csövekben.
     Lámpánál és kapcsolónál az egész pár: a fázis a kapcsolóig, onnan a kapcsolt fázis a lámpáig, a nulla és a föld a lámpáig; váltóknál köztük a játszószál. Ami már be van húzva, az marad, csak a hiányzó kerül be.
     circuit: a felhasználó választása, ha a szerelvénynek még nincs köre; mate: az a kapcsoló vagy lámpa, amelyikkel össze kell párosítani; mindkettő elhagyható.
     → { ok, made: [új húzások], circuit, fits: [a bekötött szerelvények] }, vagy { ok: false, text, ask: 'kor' | 'par', gap: [két szerelvény], same: már minden bent van }; ilyenkor a terv nem változott */
  ET.wireFit = function (p, id, circuit, mate) {
    var was = JSON.stringify(p.home), q = wireFit(p, id, circuit, mate); if (!q.ok) p.home = JSON.parse(was); return q;
  };
  function wireFit(p, id, circuit, mate) {
    var home = p.home, f = fit(home, id), g = mate && fit(home, mate), board = ET.boardOf(home), l, sw, lamps, rings, calls = [], row, res, out = { ok: true, made: [], fits: [] }, n; if (!f || !ET.needsCircuit(f)) return { ok: false, text: 'Ehhez nem kell vezeték.' };
    if (!board) return { ok: false, text: 'Előbb tedd le az elosztót.' };
    if (g && ET.pairable(f) && ET.pairable(g) && !(f.pair && f.pair === g.pair)) { if (f.pair && g.pair) return { ok: false, text: ET.fittingName(f) + ' (' + ET.pairLetter(f.pair) + ') és ' + ET.fittingName(g) + ' (' + ET.pairLetter(g.pair) + ') nem egy párban van. Előbb javítsd a párosítást a lapjukon.' }; ET.setPair(home, [f.id, g.id], f.pair || g.pair || ET.nextPair(home)); }
    l = mates(f); if (ET.pairable(f) && !l.some(function (x) { return ET.isSwitch(x) !== ET.isSwitch(f); })) { // még nincs meg a párja
      n = ET.fittings(home).filter(function (x) { return ET.pairable(x) && ET.isSwitch(x) !== ET.isSwitch(f) && !x.pair; }); g = n.filter(function (x) { return x.room === f.room; });
      if (g.length === 1 && !f.pair && ET.fittings(home).filter(function (x) { return x.room === f.room && ET.pairable(x) && !x.pair && ET.isSwitch(x) === ET.isSwitch(f); }).length === 1) { ET.setPair(home, [f.id, g[0].id], ET.nextPair(home)); l = mates(f); }
      else if (n.length || ET.isSwitch(f)) return { ok: false, ask: 'par', text: ET.isSwitch(f) ? 'Melyik lámpát kapcsolja? Koppints a lámpára.' : 'Melyik kapcsoló kapcsolja? Koppints a kapcsolóra.' };
    }
    rings = l.map(function (x) { return devOf(p, x.circuit) ? x.circuit : null; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    if (rings.length > 1) return { ok: false, text: 'A kapcsoló és a lámpa nem egy körön van: ' + rings.map(function (x) { return devOf(p, x).no + '. és '; }).join('').slice(0, -4) + ' kör. Előbb tedd őket egy körre a lapjukon.' };
    circuit = rings[0] || circuit || ET.likelyRing(p, id); if (!circuit) return { ok: false, ask: 'kor', text: 'Melyik kör vezetéke?' };
    sw = l.filter(ET.isSwitch); lamps = l.filter(function (x) { return !ET.isSwitch(x); });
    if (!ET.pairable(f) || !sw.length) calls.push([board, f, ['L', 'N', 'PE']]);
    else {
      row = sw.some(turn) ? rowOf(home, sw.filter(turn)[0], reach(home, board.id)) : [];
      if (row.length) { calls.push([board, row[0], ['L']]); row.slice(1).forEach(function (x, i) { calls.push([row[i], x, ['J']]); }); lamps.slice(0, 1).forEach(function (x) { calls.push([row[row.length - 1], x, ['K']]); }); }
      sw.forEach(function (x) { if (turn(x)) return; calls.push([board, x, ['L']]); lamps.slice(0, 1).forEach(function (y) { calls.push([x, y, ['K']]); }); });
      lamps.forEach(function (x, i) { calls.push([board, x, ['N', 'PE']]); if (i) calls.push([lamps[0], x, ['K']]); });
    }
    calls.some(function (c) {
      var need = canon(ET.pullNeeds(p)); res = ET.pullWire(p, [c[0].id, c[1].id], circuit, c[2]); if (res.ok && canon(ET.pullNeeds(p)) === need) home.pulls = pulls(home).filter(function (u) { return res.made.indexOf(u.id) < 0; }); else if (res.ok) out.made = out.made.concat(res.made); /* szakaszonként már bent volt */ return !res.ok && !res.same;
    }); if (!res.ok && !res.same) return res;
    out.circuit = circuit; out.fits = l.map(function (x) { return x.id; }); if (!out.made.length) return { ok: false, same: true, text: 'Ez már be van kötve.', circuit: circuit, fits: out.fits }; return out;
    function mates(x) { return x.pair && ET.pairable(x) ? ET.fittings(home).filter(function (y) { return ET.pairable(y) && y.pair === x.pair; }) : [x]; }
  }
  // Szobánként egy világítás- és egy dugaljkör az alap: ha a szoba ugyanilyen szerelvényeinek egyetlen köre van, az a valószínű; különben null, és kérdezni kell
  ET.likelyRing = function (p, id) {
    var home = p.home, f = fit(home, id), out = []; function sort(x) { return ET.pairable(x) ? 'vil' : x.kind; } if (!f || sort(f) !== 'vil' && sort(f) !== 'dugalj') return null;
    ET.fittings(home).forEach(function (x) { if (x.room === f.room && ET.needsCircuit(x) && sort(x) === sort(f) && devOf(p, x.circuit) && out.indexOf(x.circuit) < 0) out.push(x.circuit); }); return out.length === 1 ? out[0] : null;
  };
  /* Honnan indul a következő cső (Szilveszter, 2026-12-28: ne kelljen minden csőnél visszamenni a dobozra). hub: az a doboz vagy elosztó, amelyikből épp dolgozik.
     ET.nextStart: a megkoppintott szerelvényhez vezető cső kezdete, vagy null, ha ő maga az új kezdőpont: mert az elosztó, vagy már össze van kötve a hubbal, és a cső csak kört zárna. A kapcsoló alatti dugaljhoz a kapcsolóból megy
     ET.nextHub: egy kész cső után az új hub: ha dobozba ért, az; különben marad, ahol volt */
  ET.nextStart = function (home, hub, id) {
    var f = fit(home, id), h = fit(home, hub), net, sw; if (!f || !h || f === h || f.kind === 'eloszto') return null; net = reach(home, hub); if (net[id] !== undefined) return null;
    sw = f.on === 'fal' && !ET.isSwitch(f) && f.kind !== 'doboz' && ET.fittings(home).filter(function (x) { return ET.isSwitch(x) && x.wall === f.wall && x.room === f.room && Math.abs(x.at - f.at) <= ET.UNDER_NEAR && net[x.id] !== undefined; })[0]; return sw ? sw.id : hub;
  };
  ET.UNDER_NEAR = 150; // ennyire oldalt még a kapcsoló alatti dugalj, mm; rajzi érték, mint a js/home-pair.js-ben
  ET.nextHub = function (home, hub, a, b) {
    function base(id) { var f = fit(home, id); return !!f && (f.kind === 'doboz' || f.kind === 'eloszto'); } return fit(home, b).kind === 'doboz' ? b : base(a) ? a : base(hub) ? hub : base(b) ? b : a;
  };

  // Utólag más ér: a kinds üres listája vagy null: amelyik oda kell. A kapcsoló és a lámpa ilyenkor is összepárosodik, ha még egyiknek sincs párja, vagy csak az egyiknek van
  ET.setPullKinds = function (p, id, kinds) {
    var home = p.home, u = ET.pullById(home, id), l = kindsOf(kinds), x, y; if (!u || JSON.stringify(u.kinds || null) === JSON.stringify(l)) return false; if (l) u.kinds = l; else delete u.kinds;
    x = fit(home, u.a); y = fit(home, u.b); if ((!l || l.indexOf('K') >= 0 || l.indexOf('J') >= 0) && ET.pairable(x) && ET.pairable(y) && (ET.isSwitch(x) !== ET.isSwitch(y) || turn(x) && turn(y)) && !(x.pair && y.pair)) ET.setPair(home, [x.id, y.id], x.pair || y.pair || ET.nextPair(home));
    ET.keepPulls(p); return true;
  };
  /* Melyik „élő” ér illik a két végpont közé: 'K' kapcsoló és lámpa közt, 'J' két váltó vagy kereszt közt, különben 'L'. b nélkül: mi jöhet a szerelvényből kiindulva; a váltóból előbb a játszószál, ha már van, a kapcsolt */
  ET.pullLive = function (home, a, b) {
    var x = fit(home, a), y = b && fit(home, b), sw = ET.isSwitch(x) ? x : y && ET.isSwitch(y) ? y : null, z; if (!x) return 'L';
    if (y && y.kind !== 'doboz' && x.kind !== 'doboz') return ET.isSwitch(x) && ET.isSwitch(y) && turn(x) && turn(y) ? 'J' : sw && (x.kind === 'lampa' || y.kind === 'lampa') || x.kind === 'lampa' && y.kind === 'lampa' ? 'K' : 'L';
    if (y && !sw) { z = x.kind === 'doboz' ? y : x; return z.pair && z.kind !== 'doboz' && ET.fittings(home).some(function (f) { return f.pair === z.pair && ET.isSwitch(f); }) ? 'K' : 'L'; } // doboz és párosított lámpa közt
    if (!ET.isSwitch(x)) return 'L'; return turn(x) && !ET.pullsAt(home, x.id).some(function (u) { var o = fit(home, u.a === x.id ? u.b : u.a); return o && ET.isSwitch(o); }) ? 'J' : 'K';
  };
  ET.dropPull = function (p, ids) { var home = p.home, l = pulls(home).filter(function (u) { return ids.indexOf(u.id) < 0; }); if (l.length === pulls(home).length) return false; home.pulls = l; ET.keepPulls(p); return true; };
  ET.pullName = function (home, u) { return ET.fittingName(fit(home, u.a)) + ' → ' + ET.fittingName(fit(home, u.b)); };

  // Megnyitáskor (ET.fixHome): nodes, pipes: { azonosító a fájlban: a mostani }
  ET.fixPulls = function (home, ids, nodes, pipes) {
    pipesOf(home).forEach(function (c) { if (c.pulled === undefined) return; var o = c.pulled, k; if (!o || typeof o !== 'object' || Array.isArray(o)) { delete c.pulled; return; } for (k in o) if (ET.WIRE_SIZES.indexOf(o[k]) < 0 || !/^.+\.(L[123]?|N|PE|[KJ].+)$/.test(k)) delete o[k]; if (!Object.keys(o).length) delete c.pulled; });
    if (home.pulls === undefined) return; home.pulls = (Array.isArray(home.pulls) ? home.pulls : []).filter(function (u) {
      if (!u || typeof u !== 'object' || !Array.isArray(u.pipes) || typeof u.circuit !== 'string') return false; u.a = nodes[u.a]; u.b = nodes[u.b]; u.pipes = u.pipes.map(function (id) { return pipes[id]; }); if (!u.a || !u.b || u.a === u.b || !u.pipes.length || !u.pipes.every(Boolean)) return false;
      if (typeof u.id !== 'string' || !u.id || ids[u.id]) u.id = ET.util.uid(); ids[u.id] = true; if (u.cores !== undefined) { // a v39 a kapcsoló és a lámpa közti kapcsolt eret is 'L'-nek írta
        if (u.kinds === undefined && Array.isArray(u.cores)) u.kinds = u.cores.map(function (k) { return k === 'L' ? ET.pullLive(home, u.a, u.b) : k; }); delete u.cores;
      } if (u.kinds !== undefined) { u.kinds = kindsOf(u.kinds); if (!u.kinds) delete u.kinds; } return true;
    }); if (!home.pulls.length) delete home.pulls;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
