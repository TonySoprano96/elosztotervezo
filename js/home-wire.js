/* Lakástervező – vezetékek a csőben: darabszám, telítettség, javaslat a körökből. Képernyő nélkül (tests/home.test.js).

   cső.wires = [{ n, cs }], cső.offer = az utoljára átvett javaslat ugyanebben az alakban (js/home.js fejléce; javításuk: ET.wireList).
   Törölt kör vezetéke: ET.trimWires; csak ahol a kettő megegyezik, vagyis a felhasználó nem írta át.
   A telítettség egyetlen forrása az ET.PIPE_FILL táblázat (js/home-data.js). Ami abban nincs, arra nincs adat: a program nem becsül. */
(function (root) {
  'use strict';
  var ET = root.ET, EPS = 1e-9;

  function pipeAt(home, id) { return (home.pipes || []).filter(function (c) { return c.id === id; })[0] || null; }
  function bare(l) { return JSON.stringify((l || []).map(function (w) { return [w.n, w.cs]; })); }
  function same(a, b) { return bare(a) === bare(b); } // a fajta nem számít: a körökből nem tudható
  function num(v) { return String(v).replace('.', ','); }

  // ---- Szövegek ----
  // „16-os”, „20-as”, „25-ös”, „32-es”
  ET.sizeWord = function (mm) {
    var END = ['', 'es', 'es', 'as', 'es', 'ös', 'os', 'es', 'as', 'es'], TEN = ['as', 'es', 'as', 'as', 'es', 'es', 'as', 'es', 'as', 'es'];
    return mm + '-' + (END[mm % 10] || TEN[mm / 10 % 10]);
  };
  ET.wireCount = function (list) { return (list || []).reduce(function (s, w) { return s + w.n; }, 0); };
  // „32-es cső, 12 vezeték”; ami nincs megadva, kimarad
  ET.pipeText = function (c) { return [c.size ? ET.sizeWord(c.size) + ' cső' : '', c.wires ? ET.wireCount(c.wires) + ' vezeték' : ''].filter(Boolean).join(', '); };
  // A rajzra: „32 · 12 vez.”
  ET.wireTag = function (c) { return [c.size || '', c.wires ? ET.wireCount(c.wires) + ' vez.' : ''].filter(Boolean).join(' · '); };
  ET.csText = function (cs) { return num(cs) + ' mm²'; };
  // „6 × 1,5 mm² + 4 × 2,5 mm²”
  ET.wireText = function (list) { return (list || []).map(function (w) { return w.n + ' × ' + ET.csText(w.cs); }).join(' + '); };

  // ---- Telítettség ----
  /* Egy cső kihasználtsága a táblázatból. { state, low, high, to, tight }
       state: 'ures': nincs benne vezeték; 'meret': nincs megadva a cső mérete; 'nincs': erre a méretre nincs adat; 'elfer', 'szoros', 'nem' (nem fér el)
       low, high: a tételek aránya az alsó, illetve a felső értékhez, összeadva (1 = 100%); Infinity, ha valamelyikből egy szál sem fér el; adat nélkül null
       to: a legkisebb cső a táblázatból, amelyikben elfér, csak a 'nem' és a 'meret' állapotnál; ha olyan nincs, amelyikben szorosan (tight); ha az sincs, null */
  function load(size, list, k) {
    return list.reduce(function (s, w) { var q = ET.PIPE_FILL[size][ET.WIRE_SIZES.indexOf(w.cs)]; return s + (q ? w.n / q[k] : Infinity); }, 0);
  }
  function fits(size, list, k) { return load(size, list, k) <= 1 + EPS; }
  ET.pipeFill = function (size, list) {
    var out = { state: 'ures', low: null, high: null, to: null, tight: false }, all; if (!list || !list.length) return out;
    if (size && !Object.prototype.hasOwnProperty.call(ET.PIPE_FILL, size)) { out.state = 'nincs'; return out; }
    if (size) { out.low = load(size, list, 0); out.high = load(size, list, 1); out.state = fits(size, list, 0) ? 'elfer' : fits(size, list, 1) ? 'szoros' : 'nem'; } else out.state = 'meret';
    if (out.state !== 'nem' && out.state !== 'meret') return out;
    all = Object.keys(ET.PIPE_FILL).map(Number).sort(function (a, b) { return a - b; });
    [0, 1].some(function (k) { out.to = all.filter(function (v) { return fits(v, list, k); })[0] || null; out.tight = !!k && !!out.to; return out.to; }); return out;
  };
  // „Legkisebb, amelyikben elfér: 25-ös.”
  ET.fillAdvice = function (q) {
    return q.to ? 'Legkisebb, amelyikben ' + (q.tight ? 'szorosan elfér: ' : 'elfér: ') + ET.sizeWord(q.to) + '.' : 'A táblázat egyik csövében sem fér el, oszd el több csőbe.';
  };
  /* Túl sok ér egy csőben, amelyen több kör megy: a felesleg körönként külön, párhuzamos csőbe kerül, ugyanazon az úton, amíg az eredetiben elfér a többi. Az új csövek száma, vagy 0, ha nem lehet.
     A kör a saját csövét a pipe.circuit miatt választja (js/home-circuit.js). Az eredeti cső többi, kézzel megadott ere marad */
  ET.splitPipe = function (p, id, R) {
    var home = p.home, c = pipeAt(home, id), rings, n = 0; R = R || ET.homeCircuits(p); if (!c || !c.wires || !c.size) return 0; rings = (R.pipes[id] || []).filter(function (k) { return k !== c.circuit; }); if ((R.pipes[id] || []).length < 2) return 0;
    while (rings.length && (R.pipes[id].length - n > 1) && ET.pipeFill(c.size, c.wires).state === 'nem') {
      var k = rings.pop(), dev = R.by[k].dev, cs = Number(dev.circuit.cs), w = wireAt(c, cs), many = ET.is3P(dev) ? 5 : 3; if (!w || w.n < many) continue;
      var add = { a: c.a, b: c.b, size: c.size, runs: ET.util.clone(c.runs), circuit: k, wires: [{ n: many, cs: cs }], offer: [{ n: many, cs: cs }] }; if (c.way) add.way = c.way; if (w.t) add.wires[0].t = w.t; if (!ET.addPipe(home, add).ok) return n;
      ET.setWires(home, id, cs, w.n - many); if (c.wires) c.offer = c.wires.map(function (x) { return { n: x.n, cs: x.cs }; }); n++;
    } return n;
  };
  // Csak a „nem fér el” hiba: az ET.pipeIssues része, így a teendők közt és a rajzon jelként is megjelenik
  ET.fillIssues = function (c) {
    var q = c.wires ? ET.pipeFill(c.size, c.wires) : null; if (!q || q.state !== 'nem') return [];
    return [{ code: 'telitett', level: 'error', text: ET.sizeWord(c.size) + ' csőben ' + ET.wireCount(c.wires) + ' vezeték nem fér el. ' + ET.fillAdvice(q), pt: null }];
  };

  // ---- Műveletek; false, ha nem változott semmi ----
  function wireAt(c, cs) { return (c.wires || []).filter(function (w) { return w.cs === cs; })[0] || null; }
  /* A cső mérete a benne futó vezetékekhez, a csőtelítettségi táblázatból: a legkisebb, amelyikben elférnek (Szilveszter, 2026-12-25: „állítsa be a méretet az adott vezeték szálakhoz mérten”).
     Innentől a vezetékekkel együtt változik, amíg a felhasználó kézzel meg nem ad egy méretet (ET.setPipeSize). Ha egyik csőbe sem férnek, a méret marad */
  ET.fitPipe = function (c) {
    var was = [c.size, c.follow].join(), to = c.wires && ET.pipeFill(null, c.wires).to; if (to) { c.size = to; c.follow = true; } else if (!c.wires && c.follow) { delete c.size; delete c.follow; } return [c.size, c.follow].join() !== was;
  };
  function put(c, list) { list = ET.wireList(list); if (JSON.stringify(c.wires || null) === JSON.stringify(list)) return false; if (list) c.wires = list; else { delete c.wires; delete c.offer; } if (!c.size || c.follow) ET.fitPipe(c); return true; }
  // Egy keresztmetszet darabszáma; 0: a tétel törlése. A kézzel végighúzott vezetékek (js/home-pull.js) alá nem mehet
  ET.setWires = function (home, id, cs, n) {
    var c = pipeAt(home, id), w = c && wireAt(c, cs); return !!c && n >= ET.pulledCount(c, cs) && put(c, (c.wires || []).filter(function (x) { return x !== w; }).concat({ n: n, cs: cs, t: w && w.t }));
  };
  // Egy tétel fajtája; null: a lakásé
  /* A kiválasztott fajta az egész lakásé lesz: minden vezeték ezt kapja, az ezután kerülő is; amelyiknek külön van megadva, az marad (w.t). A keresztmetszethez nem nyúl.
     only: csak ennél a tételnél; back: ha van (null is lehet), a lakás közös fajtája erre áll vissza */
  ET.chooseWireType = function (home, id, cs, t, only, back) {
    var w = wireAt(pipeAt(home, id), cs), was = JSON.stringify([w && w.t, home.wtype]); if (!w) return false;
    if (only) { if (back !== undefined) ET.setHomeWire(home, back); ET.setWireType(home, id, cs, t); } else { ET.setHomeWire(home, t); delete w.t; }
    return JSON.stringify([w.t, home.wtype]) !== was;
  };
  ET.setWireType = function (home, id, cs, t) { var c = pipeAt(home, id), w = c && wireAt(c, cs); if (!w || (w.t || null) === (t || null)) return false; if (t) w.t = t; else delete w.t; return true; };
  ET.addWires = function (home, id, cs, n) {
    var c = pipeAt(home, id), had = c && (c.wires || []).filter(function (w) { return w.cs === cs; })[0]; return !!c && ET.setWires(home, id, cs, Math.max(0, Math.min((had ? had.n : 0) + n, ET.WIRE_MAX)));
  };

  // ---- Kapcsoló és lámpa csöve ----
  /* Az erek szerepe, ha a cső kapcsolóhoz vagy lámpához megy, és a kapcsolás ismert; különben null. Ami egy párban van (js/home-pair.js), az tartozik össze; pár nélkül az egész kör.
     Kötődobozból (ET.END_CORES) a kapcsolás a dobozban van. Váltó- és keresztkapcsolónál csak akkor, ha a kör minden váltója, keresztje és lámpája ugyanabból a dobozból, vagy csővel összekötött dobozokból kap; ilyenkor a dobozok közt is mennek szálak.
     Ha a táplálás a kapcsoló felől jön a dobozba (js/home-ring.js, o.pass), a fázist a kapcsoló útközben veszi le: a dobozig a fázis, a nulla, a föld és a kapcsolt vagy váltószálak mennek.
     Ha a kapcsolók a párjuk lámpájáról lógnak, a lámpa a kötés helye, ugyanezekkel az erekkel. Doboz nélkül, egymás után felfűzve, csak párban: kapcsolóig a táp; váltók és keresztek közt a két váltószál; a lámpákig annyi kapcsolt ér, ahányat a pár kapcsol; a nulla és a föld mindig végigmegy. */
  ET.endCores = function (p, c, R) { var l = R.pipes[c.id] || []; return l.length === 1 ? ET.ringCores(p, c, R, l[0]) : null; };
  // Ugyanez a csövön átmenő körök egyikére (ring); más kör szerelvényének a csövében null, ott a kör táplálása megy
  ET.ringCores = function (p, c, R, ring) {
    var home = p.home, a = ET.fittingById(home, c.a), b = ET.fittingById(home, c.b), box = a && a.kind === 'doboz' ? a : b && b.kind === 'doboz' ? b : null, f = box === a ? b : a, id, mates, kind, N; if (!a || !b) return null; if (a.kind === 'doboz' && b.kind === 'doboz') return between(c); if ((R.pipes[c.id] || []).length !== 1 && !box) return null;
    function pipes(x) { return home.pipes.filter(function (q) { return q.a === x.id || q.b === x.id; }); }
    if (!box) return hung(a, b) || hung(b, a) || chained(a, b); if (!f || !ET.pairable(f)) return null;
    id = R.fits[f.id] && R.fits[f.id].circuit; if (!id || id !== ring || pipes(f).some(function (q) { var x = q === c ? null : ET.fittingById(home, q.a === f.id ? q.b : q.a); return x && (ET.pairable(x) || x.kind === 'doboz' || ET.isBoard(x)) && !(f.kind === 'lampa' && x.kind === 'lampa'); })) return null; N = nets();
    mates = R.by[id].fits.map(function (x) { return ET.fittingById(home, x); }).filter(function (x) { return ET.pairable(x) && (!f.pair || x.pair === f.pair); });
    function here(x) { return !!N.at[x.id] && N.net[N.at[x.id]] === N.net[box.id]; } // ugyanabból a dobozból, vagy a vele csővel összekötött dobozok egyikéből
    if ((f.kind === 'valto' || f.kind === 'kereszt') && !mates.every(here)) return null; if (f.kind === 'lampa' && !mates.some(function (x) { return x.kind !== 'lampa' && here(x); })) return null;
    kind = f.kind === 'lampa' && mates.some(function (x) { return x.kind === 'csillar' && here(x); }) ? 'lampa2' : f.kind; return R.ups[c.id] === f.id && f.kind !== 'lampa' ? ['L', 'N', 'PE'].concat(ET.END_CORES[kind].filter(function (x) { return x && x !== 'L'; })) : ET.END_CORES[kind];

    // A csővel összekötött dobozok hálózatai: { net: { doboz: hálózat }, at: { kapcsoló vagy lámpa: a doboza }, links: { doboz: [{ to, id }] } }
    function nets() {
      if (R.nets) return R.nets; var o = R.nets = { net: {}, at: {}, links: {} }; function fit(x) { return ET.fittingById(home, x); }
      home.pipes.forEach(function (q) { var x = fit(q.a), y = fit(q.b); if (!x || !y) return; if (x.kind === 'doboz' && y.kind === 'doboz') { (o.links[x.id] = o.links[x.id] || []).push({ to: y.id, id: q.id }); (o.links[y.id] = o.links[y.id] || []).push({ to: x.id, id: q.id }); } else if (x.kind === 'doboz' && ET.pairable(y)) o.at[y.id] = o.at[y.id] || x.id; else if (y.kind === 'doboz' && ET.pairable(x)) o.at[x.id] = o.at[x.id] || y.id; });
      ET.fittings(home).forEach(function (x) { if (x.kind !== 'doboz' || o.net[x.id]) return; var l = [x.id]; o.net[x.id] = x.id; while (l.length) (o.links[l.pop()] || []).forEach(function (e) { if (!o.net[e.to]) { o.net[e.to] = x.id; l.push(e.to); } }); }); return o;
    }
    // Hány dobozköznyire van a többi doboz
    function steps(N, from) { var d = {}, l = [from]; d[from] = 0; while (l.length) { var v = l.shift(); (N.links[v] || []).forEach(function (e) { if (d[e.to] === undefined) { d[e.to] = d[v] + 1; l.push(e.to); } }); } return d; }
    /* Két doboz közt: a fázis, ha a túloldalon kapcsoló kapja, nulla és föld, ha lámpa is van ott, és a pár szálai, ha a kapcsoló és a lámpa a cső két oldalán van: egypólusúnál 1, csillárnál 2 kapcsolt ér,
       váltó és kereszt közt 2 váltószál, az utolsó váltótól a lámpához 1 kapcsolt. Ha egyik pár sem válik szét, null: a kör szokásos erei */
    function between(c) {
      var N = nets(), up = R.ups[c.id], down = up === c.a ? c.b : c.a, over = {}, l = [down], fits = R.by[ring] ? R.by[ring].fits.map(function (x) { return ET.fittingById(home, x); }) : [], groups = {}, more = [], live = false, rest = false, seen = {}, start, d; if (!up || ET.is3P(R.by[ring].dev)) return null;
      over[down] = true; while (l.length) { var v = l.pop(); home.pipes.forEach(function (q) { var x = q === c ? null : q.a === v ? q.b : q.b === v ? q.a : null, y = x && ET.fittingById(home, x); if (y && !ET.isBoard(y) && !over[x] && (R.pipes[q.id] || []).indexOf(ring) >= 0) { over[x] = true; l.push(x); } }); }
      if (over[up]) return null; fits.forEach(function (x) { if (!ET.isSwitch(x) && over[x.id]) { rest = true; if (x.kind !== 'lampa') live = true; } if (ET.pairable(x) && N.at[x.id] && N.net[N.at[x.id]] === N.net[c.a]) (groups[x.pair || 0] = groups[x.pair || 0] || []).push(x); });
      for (start = up; !seen[start]; ) { seen[start] = true; (N.links[start] || []).some(function (e) { if (R.ups[e.id] === e.to && !seen[e.to] && (R.pipes[e.id] || []).indexOf(ring) >= 0) { start = e.to; return true; } return false; }); } d = steps(N, start);
      Object.keys(groups).forEach(function (g) {
        var sw = groups[g].filter(ET.isSwitch), lamps = groups[g].filter(function (x) { return !ET.isSwitch(x); }), ends = sw.filter(function (x) { return x.kind === 'valto'; }).sort(function (x, y) { return d[N.at[x.id]] - d[N.at[y.id]]; }), cross = sw.filter(function (x) { return x.kind === 'kereszt'; }), row = [], q, near;
        function apart(x) { return lamps.some(function (y) { return !!over[y.id] !== !!over[x.id]; }); }
        sw.forEach(function (x) { if (turn(x)) return; if (over[x.id]) live = true; if (apart(x)) { more.push('K'); if (x.kind === 'csillar') more.push('K'); } });
        if (ends.length) row.push(ends.shift()); while (row.length && cross.length) { near = steps(N, N.at[row[row.length - 1].id]); cross.sort(function (x, y) { return near[N.at[x.id]] - near[N.at[y.id]]; }); row.push(cross.shift()); } row = row.concat(ends); if (!row.length) return;
        if (over[row[0].id]) live = true; for (q = 1; q < row.length; q++) if (!!over[row[q].id] !== !!over[row[q - 1].id]) more.push('J', 'J'); if (apart(row[row.length - 1])) more.push('K');
      });
      if (!more.length) return null; return (live ? ['L'] : []).concat(rest ? ['N', 'PE'] : []).concat(more);
    }
    // A lámpánál van a kötés: minden kapcsolója egyetlen csővel innen lóg (js/home-star.js), ezért ugyanannyi ér kell, mint kötődobozból. A lámpák közt továbbmenő táp: fázis, nulla, föld
    function leaves(l) { return l.kind === 'lampa' && l.pair ? pipes(l).map(function (q) { return ET.fittingById(home, q.a === l.id ? q.b : q.a); }).filter(function (x) { return x && ET.isSwitch(x) && x.pair === l.pair && pipes(x).length === 1; }) : []; }
    function hung(l, x) {
      var on = leaves(l); if (!on.length) return null; if (on.indexOf(x) >= 0) return !turn(x) || ET.fittings(home).every(function (y) { return !turn(y) || y.pair !== l.pair || on.indexOf(y) >= 0; }) ? ET.END_CORES[x.kind] : null;
      return x.pair !== l.pair && (ET.isBoard(x) || ET.pairable(x)) ? ['L', 'N', 'PE'] : null;
    }
    function turn(x) { return x.kind === 'valto' || x.kind === 'kereszt'; }
    function lives(list) { var n = list.some(turn) ? 1 : 0, out = []; list.forEach(function (x) { if (!turn(x)) n += x.kind === 'csillar' ? 2 : 1; }); while (out.length < n) out.push('K'); return out; }
    function chained(a, b) {
      var sw = [a, b].filter(function (x) { return ET.isSwitch(x); }), one, all; if (!sw.length && !(a.kind === 'lampa' && b.kind === 'lampa')) return null;
      if (!a.pair || a.pair !== b.pair) { one = ET.isSwitch(b) ? b : ET.isSwitch(a) ? a : null; return one && one.pair && pipes(one).length > 1 ? ['L', 'N', 'PE'] : null; } // a pár első kapcsolója, innen megy tovább
      all = ET.pairs(home).filter(function (q) { return q.n === a.pair; })[0].switches; if (!all.length) return null;
      if (sw.length < 2) return lives(all).concat('N', 'PE'); return turn(a) && turn(b) ? ['J', 'J', 'N', 'PE'] : turn(a) || turn(b) ? null : ['L'].concat(lives(all.filter(function (x) { return x !== b; }).slice(0, 1 + all.indexOf(a))), 'N', 'PE');
    }
  };

  // ---- Javaslat a csövön átmenő körökből ----
  /* Körönként fázis, nulla, föld: 3 szál, háromfázisú körnél 5, a kör keresztmetszetével. Nem módosít. R: az ET.homeCircuits eredménye, ha már megvan.
     { wires: a javaslat vagy null, three: van benne háromfázisú kör, skip: [{ no, cs }] a választékban nem szereplő keresztmetszetű körök, ezek nincsenek benne,
       live: kapcsoló vagy lámpa csöve: a kapcsolt és a játszószálakat a javaslat még nem tudja (TERV.md, 14. feladat),
       end: kapcsoló vagy lámpa csöve, az erek száma az ET.END_CORES szerint,
       state: 'nincs': nincs mit javasolni; 'uj': még nincs vezeték a csőben; 'egyezik'; 'kezi': a felhasználó mást adott meg; 'valtozott': az átvétel óta megváltoztak a körök } */
  ET.wireOffer = function (p, id, R) {
    var home = p.home, c = pipeAt(home, id), out = { wires: null, three: false, skip: [], live: false, end: false, state: 'nincs' }, list = [], end = false; if (!c || c.pulled) return out; R = R || ET.homeCircuits(p); // kézzel húzott vezetéknél a felhasználó dönt, nincs javaslat
    (R.pipes[id] || []).forEach(function (k) {
      var q = R.by[k], cs = Number(q.dev.circuit.cs) || null, three = ET.is3P(q.dev); if (ET.WIRE_SIZES.indexOf(cs) < 0) { out.skip.push({ no: q.no, cs: cs }); return; }
      var own = ET.ringCores(p, c, R, k); if (own) end = true; if (three) out.three = true; list.push({ n: own ? own.length : three ? 5 : 3, cs: cs });
    });
    out.wires = ET.wireList(list); out.end = !!end; out.live = !end && [c.a, c.b].some(function (n) { var f = ET.fittingById(home, n); return !!f && (f.kind === 'lampa' || ET.FITTINGS[f.kind].tool === 'kapcsolo'); });
    out.state = !c.wires ? out.wires ? 'uj' : 'nincs' : same(c.wires, out.wires) ? 'egyezik' : c.offer && !same(c.offer, out.wires) ? 'valtozott' : out.wires ? 'kezi' : 'nincs'; return out;
  };
  // A javaslat átvétele a mostani tételek helyére. R: az ET.homeCircuits eredménye, ha már megvan
  ET.takeOffer = function (p, id, R) { var c = pipeAt(p.home, id), o = ET.wireOffer(p, id, R); if (!o.wires) return false; put(c, o.wires.map(function (w) { var had = wireAt(c, w.cs); return { n: w.n, cs: w.cs, t: had && had.t }; })); c.offer = ET.util.clone(o.wires); return true; };
  // Eltérésnél: a mostani tételek maradnak, a program ehhez a változáshoz többet nem szól
  ET.keepWires = function (p, id) { var c = pipeAt(p.home, id), o = ET.wireOffer(p, id); if (o.state !== 'valtozott') return false; if (o.wires) c.offer = ET.util.clone(o.wires); else delete c.offer; return true; };

  // ---- Törölt kör maradék vezetéke ----
  function short(list, need) { return (list || []).filter(function (w) { var q = (need || []).filter(function (x) { return x.cs === w.cs; })[0]; return !q || w.n > q.n; }); }
  /* Azok a csövek, amelyekben az átvétel óta megváltozott körök miatt több vezeték van a szükségesnél: { all: [cső azonosítója], own: ebből amelyikben pontosan a program javaslata áll, tehát kivehető }.
     Amelyik kör egy kiállása elfogadott volt, de most cső híján nem ér el az elosztóig, annak itt lehetett a vezetéke: az ugyanilyen keresztmetszetű többlet nem számít maradéknak.
     Ahol a darabszám nem csökkenne (egy kör keresztmetszete változott), ott a cső lapján dönt a felhasználó, mint eddig */
  ET.spareWires = function (p, R) {
    var out = { all: [], own: [] }, home = p.home, was = {}, lost; if (!home || !(home.pipes || []).some(function (c) { return c.offer && !c.pulled; })) return out; R = R || ET.homeCircuits(p);
    if (p.boardFrom) p.boardFrom.rings.forEach(function (e) { e.fits.forEach(function (f) { was[f] = true; }); });
    lost = R.list.filter(function (q) { return q.fits.some(function (f) { return !R.fits[f].reach && (!p.boardFrom || was[f]); }); });
    home.pipes.forEach(function (c) {
      if (!c.wires || !c.offer || c.pulled) return; var o = ET.wireOffer(p, c.id, R), more = o.state === 'valtozott' && !o.skip.length ? short(c.wires, o.wires) : []; if (!more.length || lost.some(function (q) { return R.pipes[c.id].indexOf(q.id) < 0 && more.some(function (w) { return w.cs === Number(q.dev.circuit.cs); }); })) return;
      out.all.push(c.id); if (same(c.wires, c.offer) && ET.wireCount(c.wires) > ET.wireCount(o.wires)) out.own.push(c.id);
    }); return out;
  };
  // A cső vezetéke a mostani javaslat lesz, a fajta marad. A cső mérete nem változik; ha nem maradt benne kör, a cső üresen marad: nem tudható, hogy a program rajzolta-e
  function settle(p, c, R) {
    var o = ET.wireOffer(p, c.id, R), list; if (o.skip.length) return false; if (!o.wires) { delete c.wires; delete c.offer; return true; }
    list = ET.wireList(o.wires.map(function (w) { var had = wireAt(c, w.cs); return { n: w.n, cs: w.cs, t: had && had.t }; })); if (JSON.stringify(list) === JSON.stringify(c.wires) && same(c.offer, o.wires)) return false; c.wires = list; c.offer = ET.util.clone(o.wires); return true;
  }
  function rings(p) { var m = {}; ET.fittings(p.home).forEach(function (f) { if (f.circuit) m[f.id] = f.circuit; }); return m; }
  /* A törölt kör, kiállás vezetéke kikerül azokból a csövekből, amelyeken a köre már nem megy át; csak ahol pontosan a program javaslata áll. Hány csőnél változott.
     was: a terv a művelet előtt (js/app.js: commitOp). Csak akkor tesz valamit, ha egy kör ekkor vesztett el kiállást (törölték vagy másik körre tették), és csak a kör akkori csöveiben.
       A szekrényből törölt kör, amelynek a kiállásai a rajzon maradtak, ide nem tartozik: új kört kapnak, addig a vezetékük is marad.
     was nélkül (elfogadáskor, vezetékek kiosztásakor): minden csőben, ahol az ET.spareWires szerint kivehető */
  ET.trimWires = function (p, was) {
    var n = 0, now, old, left = {}, lost = {}, R, B; if (!p.home || !(p.home.pipes || []).some(function (c) { return c.offer; })) return 0;
    if (was) {
      if (!was.home) return 0; now = rings(p); old = rings(was); Object.keys(now).forEach(function (f) { left[now[f]] = true; }); Object.keys(old).forEach(function (f) { if (now[f] !== old[f]) lost[old[f]] = true; }); if (!Object.keys(lost).length) return 0;
      B = ET.homeCircuits(was);
      // egészen eltűnt kör, amelyik már előtte sem ért el az elosztóig (megszakadt a csöve, vagy a szekrényből már törölték): a régi csövei nem tudhatók, ezért mint was nélkül
      if (Object.keys(old).some(function (f) { return now[f] !== old[f] && !left[old[f]] && !(B.by[old[f]] && B.fits[f].reach); })) was = null;
    }
    R = ET.homeCircuits(p); if (!was) { ET.spareWires(p, R).own.forEach(function (id) { if (settle(p, pipeAt(p.home, id), R)) n++; }); return n; }
    // megszakadt-e most a kör csöve: ilyenkor a vezetéke a régi csöveiben marad
    function cut(id) { return !!R.by[id] && R.by[id].fits.some(function (f) { return !R.fits[f].reach && B.fits[f] && B.fits[f].reach; }); }
    p.home.pipes.forEach(function (c) {
      var on = R.pipes[c.id], off = (B.pipes[c.id] || []).filter(function (id) { return on.indexOf(id) < 0; }), keep = off.filter(cut), X; if (!c.wires || c.pulled || !same(c.wires, c.offer) || !off.some(function (id) { return lost[id] && keep.indexOf(id) < 0; })) return;
      X = Object.assign({}, R, { pipes: Object.assign({}, R.pipes) }); X.pipes[c.id] = on.concat(keep); if (settle(p, c, X)) n++;
    }); return n;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
