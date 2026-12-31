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
      var l = same[k]; if (l.length < 2 || l.some(function (x) { return x.join >= 0 || x.role !== l[0].role || x.cs !== l[0].cs; })) return; if (l.length === 2) { l[0].thru = l[1].end; l[1].thru = l[0].end; }
    });
    // Egyetlen egyértelmű egypólusú pár kapcsolt ere átmehet egy közbenső
    // dobozon is: a régi, helyi érkulcs eltérhet (L/K), a tényleges szerep K.
    // Több párnál, kézi kötésnél vagy kézi bontásnál nem következtetünk.
    var kk={};out.pipes.forEach(function(q){q.cores.forEach(function(x){if(x.circuit&&x.role==='K')(kk[x.circuit]=kk[x.circuit]||[]).push(x);});});
    Object.keys(kk).forEach(function(id){
      var l=kk[id], fs=R.by[id]&&R.by[id].fits.map(function(n){return ET.fittingById(home,n);}).filter(ET.pairable)||[];
      if(fs.length!==2||fs.filter(function(x){return x.kind==='kapcsolo';}).length!==1||fs.filter(function(x){return x.kind==='lampa';}).length!==1||!fs[0].pair||fs[0].pair!==fs[1].pair)return;
      if(l.length!==2||l[0].pipe===l[1].pipe||l[0].cs!==l[1].cs||!l.some(function(x){return x.mate&&x.mate.kind==='doboz';})||l.some(function(x){var c=pipeAt(home,x.pipe);return x.join>=0||x.thru||(f.loose||[]).includes(x.end)||c.pulled||c.cores;}))return;
      l[0].thru=l[1].end;l[1].thru=l[0].end;
    });
    autoJoin(out, f.loose || [], home); out.joins.forEach(function (j) { j.issues = joinIssues(j.ends, R); });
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
    if (rings.length > 1 && !(has.PE && !live && !has.N)) out.push({ level: 'warn', text: rings.map(function (id) { return R.by[id].no + '.'; }).join(' és ') + ' kör vezetéke van összekötve.' }); return out;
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
  // Kötés a lapról: ami egyben ment át, annak mindkét vége bekerül, mert ott el kell vágni; a program kötéséből az összes vége; ugyanannak az elágazásnak két végére koppintva az összes
  ET.joinEnds = function (p, id, a, b, R) {
    var V = ET.boxView(p, id, R), any = false, l = [a, b]; [[a, b], [b, a]].forEach(function (e) { V.pipes.forEach(function (q) { q.cores.forEach(function (x) { if (x.end !== e[0]) return; if (x.thru) l.push(x.thru); if (x.join >= 0) l = l.concat(V.joins[x.join].ends.map(function (y) { return y.end; })); if (x.wait && x.wait.indexOf(e[1]) >= 0) l = l.concat(x.wait); }); }); });
    l.slice(1).forEach(function (e) { if (ET.joinCores(p.home, id, a, e)) any = true; }); return any;
  };
  // Egy ér kivétele a kötésből és egy kötés felbontása; a program ezeket nem köti vissza
  ET.splitCore = function (p, id, e, R) { var f = ET.fittingById(p.home, id); if (!f || !ET.boxView(p, id, R).joins.some(function (j) { return j.ends.some(function (x) { return x.end === e; }); })) return false; put(f, (f.joins || []).map(function (q) { return q.filter(function (x) { return x !== e; }); })); loosen(f, [e]); return true; };
  ET.dropJoin = function (p, id, i, R) { var f = ET.fittingById(p.home, id), j = f && ET.boxView(p, id, R).joins[i]; if (!j) return false; put(f, (f.joins || []).filter(function (q, k) { return k !== i; })); loosen(f, j.ends.map(function (x) { return x.end; })); return true; };
  // Az ér szerepe; null: a program szerinti
  ET.nameCore = function (home, end, role) {
    var i = end.indexOf('|'), c = pipeAt(home, end.slice(0, i)), key = end.slice(i + 1), o; if (!c) return false; o = Object.assign({}, c.cores); if ((o[key] || null) === role) return false;
    if (role) o[key] = role; else delete o[key]; if (Object.keys(o).length) c.cores = o; else delete c.cores; return true;
  };
  // Minden módosítás után: a törölt vagy máshová kötött cső vége kikerül a kötésekből
  ET.keepJoins = function (p) {
    ET.fittings(p.home).forEach(function (f) {
      if (!f.joins && !f.loose) return; var on = {}; pipesAt(p.home, f.id).forEach(function (c) { on[c.id] = true; }); function live(l) { return l.filter(function (e) { return on[e.slice(0, e.indexOf('|'))]; }); }
      if (f.joins) put(f, f.joins.map(live)); if (f.loose) { f.loose = live(f.loose); if (!f.loose.length) delete f.loose; }
    });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
