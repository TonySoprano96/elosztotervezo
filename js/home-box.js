/* Lakástervező – a kötődoboz bekötése: melyik csőből milyen ér jön, és mi mivel van összekötve. Képernyő nélkül (tests/home.test.js); a lap: js/home-box-ui.js.

   doboz.joins = [[vég, vég, …]] a felhasználó kötései, legalább két véggel; a vég „cső azonosítója|ér kulcsa”.
   doboz.loose = [vég, …] amit a felhasználó bontott szét: azt a program nem köti vissza.
   Az összetartozó ereket a program maga köti össze (Szilveszter, 2026-12-28: „kössön automatán a kötődobozokba, ha megvan adva az adott kör”): ugyanaz a kör, ugyanaz a szerep, ugyanaz a keresztmetszet (autoJoin). Ez nem tárolódik, mindig a mostani erekből adódik.
     Két kört, fázist kapcsolt fázissal soha nem köt össze; a kapcsolt fázist csak a saját kapcsolója és lámpája közt; játszószálat egyáltalán nem. Amit nem köt, annál megmondja, miért (why).
   cső.cores = { ér kulcsa: szerep } a felhasználó által megnevezett erek; a cső mindkét végén ugyanaz.
   Ami egyben megy át a dobozon (ugyanaz az ér a doboz két csövében), azt nem kell kötni: thru. Ahol a kézzel húzott vezeték (js/home-pull.js) háromfelé ágazik, ott kötés kell; ha azt a felhasználó felbontotta: wait.
   Az erek nem tárolódnak: a cső megadott vezetékeiből (cső.wires, ha nincs, a körökből számolt javaslatból) és a rajta átmenő körökből adódnak:
     „kör.L”, „kör.N” …: a kör vezetéke; „x1.5.0”: a megadott darabszámból ennyin felül maradt ér, ennek a szerepét a program nem találja ki. */
(function (root) {
  'use strict';
  var ET = root.ET;

  function pipesAt(home, id) { return (home.pipes || []).filter(function (c) { return c.a === id || c.b === id; }); }
  function pipeAt(home, id) { return (home.pipes || []).filter(function (c) { return c.id === id; })[0] || null; }

  /* Egy ér színe a rajzon: { color, two: a csík színe }; a fázis, a nulla és a föld az ET.WIRE_LOOK-é. A kapcsolt ér barna, a játszószál szürke, a föld csíkja sárga: Szilveszter, 2026-12-24 */
  ET.coreLook = function (role) { return role === 'K' ? { color: ET.WIRE_LOOK.L2.color } : role === 'J' ? { color: ET.WIRE_LOOK.L3.color } : role === 'PE' ? { color: ET.WIRE_LOOK.PE.color, two: '#F5D327' } : { color: role ? (ET.WIRE_LOOK[role] || ET.WIRE_LOOK.L).color : '#B7BEC9' }; };
  // A cső erei: { guess: nincs megadva vezeték, a javaslatból, list: [{ key, circuit: a kör vagy null, role: az ET.CORE_ROLES egyike vagy null, cs, t }] }
  ET.pipeCores = function (p, c, R) {
    var home = p.home, wires = c.wires || ET.wireOffer(p, c.id, R).wires || [], left = {}, list = [], on = R.pipes[c.id] || [], own = c.cores || {};
    var sw = [c.a, c.b].some(function (id) { var f = ET.fittingById(home, id); return f && ET.FITTINGS[f.kind].tool === 'kapcsolo'; }); // kapcsolóhoz a fázis biztos, a többi ér szerepét a felhasználó mondja meg
    var end = ET.endCores(p, c, R), known = !c.pulled && end && wires.length === 1 && wires[0].n === end.length ? end : null; // a kapcsoló és a lámpa ismert erei; ha a darabszám más, a program nem találgat
    function add(key, circuit, role, w) { list.push({ key: key, circuit: circuit, role: own[key] || (known && on.length === 1 ? known[list.length] : role) || null, cs: w.cs, t: ET.wireTypeOf(home, w) }); }
    // Több kör egy csőben: ha a darabszám körönként kiadja a kapcsolásból adódó ereket, mindegyiknek ismert a szerepe
    var roles = !c.pulled && on.length > 1 && on.map(function (id) { return ET.ringCores(p, c, R, id); });
    if (roles && roles.some(Boolean)) {
      var sum = {}; roles = roles.map(function (l, i) { var dev = R.by[on[i]].dev, cs = Number(dev.circuit.cs); l = l || (ET.is3P(dev) ? ['L1', 'L2', 'L3', 'N', 'PE'] : ['L', 'N', 'PE']); sum[cs] = (sum[cs] || 0) + l.length; return { id: on[i], cs: cs, l: l }; });
      if (wires.length === Object.keys(sum).length && wires.every(function (w) { return sum[w.cs] === w.n; })) { roles.forEach(function (q) { var w = wires.filter(function (x) { return x.cs === q.cs; })[0], had = {}; q.l.forEach(function (r) { r = r || 'V'; had[r] = (had[r] || 0) + 1; add(q.id + '.' + r + (had[r] > 1 ? had[r] : ''), q.id, r === 'V' ? null : r, w); }); }); return { guess: !c.wires, list: list }; }
    }
    wires.forEach(function (w) { left[w.cs] = w.n; });
    var hand = c.pulled || {}, rows = Object.keys(hand); // a kézzel húzott vezetékek erei ismertek
    rows.forEach(function (key) { var q = ET.pulledCore(key), w = wires.filter(function (x) { return x.cs === hand[key]; })[0]; if (!w || left[w.cs] < 1) return; left[w.cs]--; add(key, q.circuit, q.role, w); });
    function whole(cs, n) { return on.length > 1 && 3 * on.filter(function (id) { return Number(R.by[id].dev.circuit.cs) === cs && !ET.is3P(R.by[id].dev); }).length === n; } // a kapcsoló alatti dugaljon átmenő körök: mindegyiknek megvan a három ere
    on.forEach(function (id) {
      var dev = R.by[id].dev, cs = Number(dev.circuit.cs), w = wires.filter(function (x) { return x.cs === cs; })[0]; if (!w) return;
      (ET.is3P(dev) ? ['L1', 'L2', 'L3', 'N', 'PE'] : sw && !whole(cs, w.n) ? ['L'] : ['L', 'N', 'PE']).forEach(function (r) { if (left[cs] > 0 && !hand[id + '.' + r]) { left[cs]--; add(id + '.' + r, id, r, w); } });
    });
    wires.forEach(function (w) { for (var i = 0; i < left[w.cs]; i++) add('x' + w.cs + '.' + i, on.length === 1 ? on[0] : null, null, w); });
    return { guess: !c.wires, list: list };
  };

  /* A doboz: { pipes: [{ id, other: a cső másik vége, from: innen jön-e a táplálás, size, guess, circuits, cores: [az ET.pipeCores erei, end, join: a kötés sorszáma vagy -1, thru: egyben megy át, a másik vége, wait: egy húzott ér elágazásának bekötetlen végei, why: miért nincs bekötve] }] előbb a táplálók,
       joins: [{ i: a sorszáma, előbb a felhasználó kötései; auto: a program kötötte, ends: [a meglévő erek], lost: hány ér tűnt el belőle, issues: [{ level, text }] }], free: hány ér nincs összekötve, az átmenők nélkül } */
  ET.boxView = function (p, id, R) {
    var home = p.home, f = ET.fittingById(home, id), by = {}, out = { pipes: [], joins: [], free: 0 }; if (!f) return out; R = R || ET.homeCircuits(p);
    out.pipes = pipesAt(home, id).map(function (c) {
      var other = c.a === id ? c.b : c.a, g = ET.fittingById(home, other), q = ET.pipeCores(p, c, R), up = R.ups[c.id];
      return { id: c.id, other: other, from: up ? up !== id : !!g && ET.isBoard(g), size: c.size || null, guess: q.guess, circuits: R.pipes[c.id] || [], cores: q.list.map(function (x) { x.end = c.id + '|' + x.key; x.pipe = c.id; x.join = -1; x.mate = g; by[x.end] = x; return x; }) };
    });
    out.pipes = out.pipes.filter(function (q) { return q.from; }).concat(out.pipes.filter(function (q) { return !q.from; }));
    (f.joins || []).forEach(function (l, i) { var ends = l.map(function (e) { return by[e]; }).filter(Boolean); ends.forEach(function (x) { x.join = i; }); out.joins.push({ i: i, ends: ends, lost: l.length - ends.length, auto: false }); });
    // ugyanaz a szál két csőben: egyben megy át; háromban vagy többen, ha kézzel húzták: ott ágazik el
    var same = {}; out.pipes.forEach(function (q) { q.cores.forEach(function (x) { if (x.role && x.key.charAt(0) !== 'x') (same[x.key] = same[x.key] || []).push(x); }); });
    Object.keys(same).forEach(function (k) {
      var l = same[k]; if (l.length < 2 || l.some(function (x) { return x.join >= 0 || x.role !== l[0].role || x.cs !== l[0].cs || (f.loose || []).indexOf(x.end) >= 0; })) return; if (l.length === 2 && !strictIssues(l, home, R).length) { l[0].thru = l[1].end; l[1].thru = l[0].end; }
    });
    autoJoin(out, f.loose || [], home); out.joins.forEach(function (j) { j.issues = joinIssues(j.ends, R); j.safetyIssues = strictIssues(j.ends, home, R).map(function (e) { return { level: 'error', text: e.text, code: e.code }; }); });
    Object.keys(same).forEach(function (k) {
      var l = same[k]; if (l.length < 3 || l.some(function (x) { return x.join >= 0 || x.role !== l[0].role || x.cs !== l[0].cs; })) return; if (!l.every(function (x) { var c = pipeAt(home, x.pipe); return c.pulled && c.pulled[k]; })) return; l.forEach(function (x) { x.wait = l.map(function (y) { return y.end; }); });
    });
    out.pipes.forEach(function (q) { q.cores.forEach(function (x) { if (x.join < 0 && !x.thru) out.free++; }); }); return out;
  };
  /* A program kötései: V a készülő boxView. Az összetartozó végek egy új kötésbe kerülnek, vagy a felhasználó olyan kötésébe, amelyikben csak ilyenek vannak; ami kimarad, megkapja az okát (why) */
  function autoJoin(V, loose, home) {
    var all = [], groups = {}; V.pipes.forEach(function (q) { all = all.concat(q.cores); });
    function kin(x) { return all.filter(function (y) { return y.circuit === x.circuit && y.role === x.role; }); }
    // Melyik kapcsolóé a kapcsolt fázis: a húzott érnek a neve mondja meg, különben a cső végén lévő kapcsoló vagy lámpa párja
    function owner(x) { var c = pipeAt(home, x.pipe), g = x.mate; if (c.pulled && c.pulled[x.key]) return x.key.slice(x.key.lastIndexOf('.') + 1); return g && ET.pairable(g) && kin(x).filter(function (y) { return y.pipe === x.pipe; }).length === 1 ? 'K' + (g.pair || g.id) : null; }
    function thread(x) {
      if (x.role !== 'K') return ''; var l = kin(x), y; if (l.length === 2 && l[0].pipe !== l[1].pipe) { y = l.map(function (z) { return z.mate; }); if (y.every(function (g) { return g && ET.pairable(g); }) && ET.isSwitch(y[0]) !== ET.isSwitch(y[1]) && !(y[0].pair && y[1].pair && y[0].pair !== y[1].pair)) return 'egy'; } // egyetlen kapcsoló és egyetlen lámpa
      return owner(x);
    }
    all.forEach(function (x) { if (x.thru || !x.role || !x.circuit || x.role === 'J' || loose.indexOf(x.end) >= 0 && x.join < 0) return; var t = thread(x), k; if (t === null) return; k = [x.circuit, x.role, x.cs, t].join('|'); (groups[k] = groups[k] || []).push(x); });
    Object.keys(groups).forEach(function (k) {
      var l = groups[k], open = l.filter(function (x) { return x.join < 0; }), to = V.joins.filter(function (j) { return j.ends.length && j.ends.every(function (x) { return l.indexOf(x) >= 0; }); }), j; if (!open.length || to.length > 1) return;
      j = to[0]; if (!j) { if (open.length < 2) return; j = { i: V.joins.length, ends: [], lost: 0, auto: true }; V.joins.push(j); } open.forEach(function (x) { x.join = j.i; j.ends.push(x); });
    });
    all.forEach(function (x) {
      if (x.join >= 0 || x.thru) return; var l = kin(x).filter(function (y) { return y !== x; }), cs = l.filter(function (y) { return y.cs !== x.cs; })[0];
      x.why = !x.circuit ? 'Nincs megadva, melyik kör vezetéke.' : !x.role ? 'Nincs megadva, melyik ér.' : loose.indexOf(x.end) >= 0 ? 'Te bontottad fel, ezért magától nem köti vissza.' : x.role === 'J' ? 'Játszószálat a program nem köt össze.' : !l.length ? 'Nincs párja ebben a dobozban.' : cs ? 'Eltér a keresztmetszete: ' + ET.csText(x.cs) + ' és ' + ET.csText(cs.cs) + '.' : x.role === 'K' ? 'Nem egyértelmű, melyik kapcsolóhoz tartozik.' : 'Több kötés is van ebből az érből, válaszd ki, melyikhez kerüljön.';
    });
  }
  // Csak szól, nem tilt. A meg nem nevezett érről nem állít semmit
  function joinIssues(ends, R) {
    var has = {}, live, phases, rings = [], out = []; ends.forEach(function (x) { if (x.role) has[x.role] = true; if (x.circuit && rings.indexOf(x.circuit) < 0) rings.push(x.circuit); });
    phases = ['L', 'L1', 'L2', 'L3'].filter(function (r) { return has[r]; }); live = phases.length || has.K || has.J;
    if (has.PE && live) out.push({ level: 'error', text: 'Zárlat: a védőföld fázissal vagy kapcsolt szállal van összekötve.' }); if (has.PE && has.N) out.push({ level: 'error', text: 'A nulla és a védőföld össze van kötve.' }); if (has.N && live) out.push({ level: 'error', text: 'Zárlat: a nulla fázissal vagy kapcsolt szállal van összekötve.' });
    if (phases.length > 1) out.push({ level: 'error', text: 'Zárlat: két különböző fázis van összekötve.' });
    if (rings.length > 1 && !(has.PE && !live && !has.N)) out.push({ level: 'warn', text: rings.map(function (id) { return R.by[id] ? R.by[id].no + '.' : id; }).join(' és ') + ' kör vezetéke van összekötve.' }); return out;
  }

  // ---- Műveletek; false, ha nem változott semmi ----
  function loosen(f, ends) { f.loose = (f.loose || []).filter(function (e) { return ends.indexOf(e) < 0; }).concat(ends); }
  function bind(f, ends) { if (!f.loose) return; f.loose = f.loose.filter(function (e) { return ends.indexOf(e) < 0; }); if (!f.loose.length) delete f.loose; }
  function put(f, list) { list = list.filter(function (l) { return l.length > 1; }); if (list.length) f.joins = list; else delete f.joins; }
  // Két ér összekötése; ha valamelyik már kötésben van, az a kötés bővül, két kötésből egy lesz
  ET.joinCores = function (home, id, a, b) {
    var f = ET.fittingById(home, id), l = f && f.joins || [], x, y; if (!f || a === b) return false; function at(e) { return l.filter(function (q) { return q.indexOf(e) >= 0; })[0] || null; } x = at(a); y = at(b); if (x && x === y) return false;
    put(f, l.filter(function (q) { return q !== x && q !== y; }).concat([(x || [a]).concat(y || [b])])); bind(f, [a, b]); return true;
  };
  /* A korábbi joinCores nyers tárolási művelet (régi tervek/importok hibái is megjeleníthetők).
     Az interaktív szerkesztéshez a teljes összevonandó kötést egyben ellenőrizzük. */
  function strictIssues(ends, home, R) {
    var out = joinIssues(ends, R).map(function (q) { return { code: 'electrical-conflict', text: q.text }; });
    function bad(code, text) { out.push({ code: code, text: text }); }
    if (ends.length < 2) return out;
    var first = ends[0], ids = ends.map(function (x) { return x.end; });
    if (new Set(ids).size !== ids.length) bad('duplicate-end', 'Egy érvég csak egyszer szerepelhet a kötésben.');
    if (ends.some(function (x) { return !x.role || !x.circuit || !R.by[x.circuit] || !ET.CORE_ROLES[x.role]; })) bad('unknown-core', 'A kör és az ér szerepe legyen egyértelmű.');
    if (ends.some(function (x) { return x.circuit !== first.circuit; })) bad('different-circuit', 'Különböző áramkörök erei nem köthetők össze ebben a szerkesztőben.');
    if (ends.some(function (x) { return x.role !== first.role; })) bad('different-role', 'Eltérő szerepű erek nem köthetők össze.');
    if (ends.some(function (x) { return x.cs !== first.cs; })) bad('different-section', 'Eltérő keresztmetszetű kötéshez külön ellenőrzés szükséges.');
    if ((first.role === 'K' || first.role === 'J') && !out.length) {
      // Azonos húzott egyedi kulcs, vagy a kapcsolt fázis igazolt kapcsoló/lámpa párja.
      var pulled = ends.every(function (x) { var c = pipeAt(home, x.pipe); return x.key === first.key && c && c.pulled && c.pulled[x.key]; });
      var paired = first.role === 'K' && first.mate && first.mate.pair && ends.every(function (x) { return x.mate && ET.pairable(x.mate) && x.mate.pair === first.mate.pair; });
      var simple = first.role === 'K' && ends.length === 2 && ends[0].mate && ends[1].mate && ET.pairable(ends[0].mate) && ET.pairable(ends[1].mate) && ET.isSwitch(ends[0].mate) !== ET.isSwitch(ends[1].mate) && !(ends[0].mate.pair && ends[1].mate.pair && ends[0].mate.pair !== ends[1].mate.pair);
      if (!pulled && !paired && !simple) bad('unknown-switch-thread', 'A kapcsolt ér vagy játszószál azonos kapcsolási ága nem igazolt.');
    }
    return out;
  }
  function endpoints(V) { var by = {}; V.pipes.forEach(function (q) { q.cores.forEach(function (x) { by[x.end] = x; }); }); return by; }
  ET.boxJoinCheck = function (p, id, a, b, R) {
    R = R || ET.homeCircuits(p);
    var f = ET.fittingById(p.home, id), V = ET.boxView(p, id, R), by = endpoints(V), l = [a, b], issues = [];
    if (!f || f.kind !== 'doboz' || !by[a] || !by[b] || a === b) return { ok: false, ends: [], issues: [{ code: 'unknown-end', text: 'Válassz két különböző, létező érvéget ugyanabban a kötődobozban.' }] };
    // A teljes csoportot (átmenő, automatikusan vagy kézzel kötött, illetve bontott elágazás) vizsgáljuk.
    [[a, b], [b, a]].forEach(function (e) {
      var x = by[e[0]];
      if (x.thru) l.push(x.thru);
      if (x.join >= 0) { var j = V.joins[x.join]; if (j.lost) issues.push({ code: 'lost-end', text: 'A kötésből eltűnt egy érvég.' }); l = l.concat(j.ends.map(function (y) { return y.end; })); }
      if (x.wait && x.wait.indexOf(e[1]) >= 0) l = l.concat(x.wait);
    });
    l = Array.from(new Set(l));
    issues = issues.concat(strictIssues(l.map(function (e) { return by[e]; }), p.home, R));
    return { ok: !issues.length, ends: l, issues: issues };
  };
  // Ellenőrzött, atomikus kötés a lapról.
  ET.joinEnds = function (p, id, a, b, R) {
    var check = ET.boxJoinCheck(p, id, a, b, R), any = false;
    if (!check.ok) return false;
    check.ends.slice(1).forEach(function (e) { if (ET.joinCores(p.home, id, a, e)) any = true; }); return any;
  };
  /* Az érkövetés nem a körhöz tartozó csövek halmaza: konkrét érvégeken halad.
     A húzott átmenő és a rögzített kötés igazolt tervkapcsolat; a javasolt vezeték
     és az automatikus kötés külön állapot, nem válik igazolt tervkapcsolattá. */
  ET.traceBoxWire = function (p, pipeId, coreKey, R) {
    R = R || ET.homeCircuits(p);
    var home = p.home, V = {}, segments = [], transitions = [], issues = [], seen = new Map(), links = new Set(), notes = new Set(), queue = [];
    function issue(code, text, box) {
      var key = [code, text, box].join('|'); if (notes.has(key)) return; notes.add(key);
      var q = { code: code, text: text }; if (box) q.box = box; issues.push(q);
    }
    function segment(pipe, key) {
      var c = pipeAt(home, pipe); if (!c) return null;
      var q = ET.pipeCores(p, c, R), x = q.list.filter(function (e) { return e.key === key; })[0];
      return x ? { pipe: pipe, core: key, role: x.role, circuit: x.circuit, guess: q.guess } : null;
    }
    function push(pipe, key, proposed) {
      var s = segment(pipe, key); if (!s) { issue('unknown-end', 'Az érvég nem található: ' + pipe + '|' + key); return; }
      var id = pipe + '|' + key, old = seen.get(id); proposed = !!(proposed || s.guess);
      if (old && (!old.proposed || proposed)) return;
      s.proposed = proposed; if (old) segments[segments.indexOf(old)] = s; else segments.push(s);
      seen.set(id, s); queue.push(s);
    }
    push(pipeId, coreKey, false);
    while (queue.length) {
      var s = queue.shift(), id = s.pipe + '|' + s.core, c = pipeAt(home, s.pipe);
      if (seen.get(id) !== s) continue;
      if (!s.role || !s.circuit || !R.by[s.circuit]) { issue('unknown-core', 'Az ér szerepe vagy köre nem egyértelmű: ' + id); continue; }
      [c.a, c.b].forEach(function (box) {
        var f = ET.fittingById(home, box); if (!f) return;
        // Szerelvényen csak a tényleges, ugyanazon húzás belső pontján haladhatunk
        // változatlan kulccsal; nem találgatunk a kapcsoló/dugalj villamos kapcsolataiból.
        if (f.kind !== 'doboz') {
          if (ET.isBoard(f) || !c.pulled || !c.pulled[s.core]) return;
          (home.pulls || []).forEach(function (u) {
            if (u.circuit !== s.circuit || !Array.isArray(u.pipes)) return;
            var at = u.a, valid = true, edges = [];
            u.pipes.forEach(function (pid, i) {
              var a = pipeAt(home, pid);
              if (!a || a.a !== at && a.b !== at) { valid = false; return; }
              at = a.a === at ? a.b : a.a;
              if (at === box && i + 1 < u.pipes.length) edges.push([pid, u.pipes[i + 1]]);
            });
            if (!valid || at !== u.b) return;
            edges.forEach(function (pair) {
              var next = pipeAt(home, pair[0] === s.pipe ? pair[1] : pair[1] === s.pipe ? pair[0] : null);
              if (!next || !next.pulled || next.pulled[s.core] !== c.pulled[s.core]) return;
              var target = segment(next.id, s.core); if (!target || target.role !== s.role || target.circuit !== s.circuit) return;
              var end = next.id + '|' + s.core, lk = [box, 'through'].concat([id, end].sort()).join('|'), proposed = s.guess || target.guess;
              if (!links.has(lk)) { links.add(lk); transitions.push({ box: box, from: id, to: end, kind: 'through', proposed: proposed }); }
              push(next.id, s.core, s.proposed || proposed);
            });
          });
          return;
        }
        var v = V[box] || (V[box] = ET.boxView(p, box, R)), by = endpoints(v), x = by[id], candidates = [], kind;
        if (!x || (f.loose || []).indexOf(id) >= 0) return;
        if (x.join >= 0) {
          var j = v.joins[x.join], conflicts = strictIssues(j.ends, home, R);
          if (j.lost) conflicts.push({ code: 'lost-end', text: 'A kötésből eltűnt egy érvég.' });
          if (conflicts.length) { conflicts.forEach(function (q) { issue(q.code, q.text, box); }); return; }
          candidates = j.ends.filter(function (y) { return y.end !== id; });
        } else if (x.thru && by[x.thru]) candidates = [by[x.thru]];
        else return;
        candidates.sort(function (a, b) { return a.end.localeCompare(b.end); }).forEach(function (y) {
          if ((f.loose || []).indexOf(y.end) >= 0) return;
          var target = pipeAt(home, y.pipe), targetSeg = segment(y.pipe, y.key), proposed;
          if (!targetSeg) return;
          if (x.thru) {
            kind = 'through';
            // A kézi húzás ugyanazon kulcsszálat rögzíti mindkét csőben.
            proposed = !(c.pulled && c.pulled[x.key] && target.pulled && target.pulled[y.key] && x.key === y.key);
          } else {
            var actual = (f.joins || []).some(function (l) { return l.indexOf(id) >= 0 && l.indexOf(y.end) >= 0; });
            kind = actual ? 'explicit' : 'automatic'; proposed = !actual;
          }
          proposed = !!(proposed || s.guess || targetSeg.guess);
          var lk = [box, kind].concat([id, y.end].sort()).join('|');
          if (!links.has(lk)) { links.add(lk); transitions.push({ box: box, from: id, to: y.end, kind: kind, proposed: proposed }); }
          push(y.pipe, y.key, s.proposed || proposed);
        });
      });
    }
    return { segments: segments, transitions: transitions, issues: issues };
  };
  // Egy ér kivétele a kötésből és egy kötés felbontása; a program ezeket nem köti vissza
  ET.splitCore = function (p, id, e, R) { var f = ET.fittingById(p.home, id); if (!f || !ET.boxView(p, id, R).joins.some(function (j) { return j.ends.some(function (x) { return x.end === e; }); })) return false; put(f, (f.joins || []).map(function (q) { return q.filter(function (x) { return x !== e; }); })); loosen(f, [e]); return true; };
  ET.dropJoin = function (p, id, i, R) { var f = ET.fittingById(p.home, id), j = f && ET.boxView(p, id, R).joins[i]; if (!j) return false; put(f, (f.joins || []).filter(function (q, k) { return k !== i; })); loosen(f, j.ends.map(function (x) { return x.end; })); return true; };
  // Az ér szerepe; null: a program szerinti
  ET.nameCore = function (home, end, role) {
    var i = end.indexOf('|'), c = pipeAt(home, end.slice(0, i)), key = end.slice(i + 1), o; if (!c) return false; o = Object.assign({}, c.cores); if ((o[key] || null) === role) return false;
    if (role) o[key] = role; else delete o[key]; if (Object.keys(o).length) c.cores = o; else delete c.cores; return true;
  };
  // A szerep átnevezése sem tehet egy rögzített kötést hibássá. Az ellenőrzés nem írja át az eredeti tervet.
  ET.boxRoleCheck = function (p, end, role) {
    var trial = JSON.parse(JSON.stringify(p)), i = end.indexOf('|'), c = pipeAt(trial.home, end.slice(0, i)), issues = [];
    if (!c || (role && !ET.CORE_ROLES[role])) return { ok: false, issues: [{ code: 'unknown-end', text: 'Ismeretlen érvég vagy szerep.' }] };
    var R = ET.homeCircuits(trial);
    if (!ET.pipeCores(trial, c, R).list.some(function (x) { return x.key === end.slice(i + 1); })) return { ok: false, issues: [{ code: 'unknown-end', text: 'Ismeretlen érvég.' }] };
    var key = end.slice(i + 1);
    if (c.pulled && c.pulled[key] && role && role !== ET.pulledCore(key).role) return { ok: false, issues: [{ code: 'pulled-role', text: 'A húzott ér szerepe rögzített; a húzást kell módosítani.' }] };
    if (!ET.nameCore(trial.home, end, role)) return { ok: true, issues: [] };
    [c.a, c.b].forEach(function (id) {
      var f = ET.fittingById(trial.home, id); if (!f || f.kind !== 'doboz') return;
      var by = endpoints(ET.boxView(trial, id, R));
      (f.joins || []).forEach(function (l) { if (l.indexOf(end) < 0) return; var ends = l.map(function (e) { return by[e]; }).filter(Boolean); issues = issues.concat(strictIssues(ends, trial.home, R)); if (ends.length !== l.length) issues.push({ code: 'lost-end', text: 'A kötésből eltűnt egy érvég.' }); });
    });
    return { ok: !issues.length, issues: issues };
  };
  ET.nameBoxCore = function (p, end, role) { return ET.boxRoleCheck(p, end, role).ok && ET.nameCore(p.home, end, role); };
  // Minden módosítás után: a törölt vagy máshová kötött cső vége kikerül a kötésekből
  ET.keepJoins = function (p) {
    ET.fittings(p.home).forEach(function (f) {
      if (!f.joins && !f.loose) return; var on = {}; pipesAt(p.home, f.id).forEach(function (c) { on[c.id] = true; }); function live(l) { return l.filter(function (e) { return on[e.slice(0, e.indexOf('|'))]; }); }
      if (f.joins) put(f, f.joins.map(live)); if (f.loose) { f.loose = live(f.loose); if (!f.loose.length) delete f.loose; }
    });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
