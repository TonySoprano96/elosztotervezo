/* Lakástervező – melyik szerelvény és melyik cső melyik köré, képernyő nélkül (tests/home.test.js).

   A szerelvény köre: f.circuit = a kör készülékének azonosítója (ET.circuits). Csak a felhasználó rendeli hozzá. Ha a kört törlik, az azonosító megmarad,
   de már nem mutat sehová: ez a „nincs körhöz rendelve” állapot, a visszavonással a hozzárendelés is visszajön.
   A cső köre nem tárolódik: az elosztótól a szerelvényig vezető legrövidebb útból adódik. A körönként külön húzott gerinccsövek (pipe.circuit) közül mindegyik kör a sajátját
   választja; ha az a kör megszűnt, a cső olyan, mint a többi.
   p.home.colors = { kör: a színe sorszáma } – az első hozzárendeléskor készül, hogy egy kör színe másik kör törlésétől ne változzon meg. */
(function (root) {
  'use strict';
  var ET = root.ET, N = ET.CIRCUIT_COLORS = 10; // ennyi szín van a css/app.css-ben (--hc-0 …); utána ismétlődnek, a kör száma akkor is más

  function circuits(p) { return p && p.rows ? ET.homeRings(p) : []; }
  function living(p) { var m = Object.create(null); circuits(p).forEach(function (c) { m[c.dev.id] = c; }); return m; }
  function colorAt(home, id) { var v = home && home.colors && Object.prototype.hasOwnProperty.call(home.colors, id) ? home.colors[id] : null; return typeof v === 'number' && v >= 0 && v % 1 === 0 ? v % N : null; }

  // Kaphat-e kört, és hiba-e, ha nincs neki. Az elosztóból indul minden kör; a kötődobozon több kör is átmehet, ezért ott nem hiányzik
  ET.takesCircuit = function (f) { return !ET.FITTINGS[f.kind].single; };
  ET.needsCircuit = function (f) { return ET.takesCircuit(f) && f.kind !== 'doboz'; };
  // Rendeltek-e már kört ebben a lakásban bármelyik szerelvényhez (a törölt kör is számít)
  ET.hasCircuits = function (home) { return ET.fittings(home).some(function (f) { return !!f.circuit; }); };

  // { kör: a színe, 0–(N-1) } minden meglévő körre: a tároltak, a többi sorban a legkevésbé használt színt kapja
  ET.circuitColors = function (p) {
    var out = Object.create(null), used = [], i; for (i = 0; i < N; i++) used.push(0);
    var list = circuits(p); list.forEach(function (c) { var k = colorAt(p.home, c.dev.id); if (k !== null) { out[c.dev.id] = k; used[k]++; } });
    list.forEach(function (c) { if (out[c.dev.id] !== undefined) return; var k = used.indexOf(Math.min.apply(null, used)); out[c.dev.id] = k; used[k]++; });
    return out;
  };
  // Minden módosítás után: az új kör színe is rögzül, a törölté felszabadul. Ha még nincs hozzárendelés, nem ír semmit
  ET.keepCircuitColors = function (p) {
    if (p.home) ET.keepNight(p); if (!p.home || !p.home.colors) return; var c = ET.circuitColors(p), o = {}; Object.keys(c).forEach(function (id) { o[id] = c[id]; }); p.home.colors = o;
  };

  /* A megadott szerelvények köre: to a kör azonosítója vagy null. A megváltozottak számát adja vissza; nem létező körhöz és elosztóhoz nem rendel */
  ET.assignCircuit = function (p, ids, to) {
    var home = p.home, n = 0; if (!home || to !== null && !living(p)[to]) return 0;
    ET.fittings(home).forEach(function (f) { if (ids.indexOf(f.id) < 0 || !ET.takesCircuit(f) || (f.circuit || null) === to || f.kind !== 'bojler' && ET.isNight(p, to)) return; f.circuit = to; n++; });
    if (!n) return 0; if (!ET.hasCircuits(home)) delete home.colors; else { home.colors = home.colors || {}; ET.keepCircuitColors(p); } return n;
  };

  /* Új kör a szerelvényből: { ctype, name, three: háromfázisú }, például „Nappali világítás”. A típus csak a szerelvény fajtájából, a saját nevéből és a fürdő
     nevéből adódik; amiből nem derül ki, az „egyéb”. A kismegszakítót és a kábelt a típus saját alapértékei adják. Foglalt névnél sorszámot kap. */
  var OWN_TYPES = [[/bojler|vízmeleg/, 'bojler'], [/klíma/, 'klima'], [/tűzhely|főzőlap/, 'tuzhely'], [/tölt/, 'ev'], [/mos[oó]g|szárító|sütő|mikró|hűtő|fagyasztó/, 'dugalj']], TYPE_NOUN = { vilagitas: 'világítás', furdo: 'dugalj', dugalj: 'dugalj', egyeb: 'kiállás' };
  ET.circuitHint = function (p, id, taken) { // taken: { név: 1 }, a még csak javasolt körök nevei
    var home = p.home, f = ET.fittingById(home, id); if (!f) return null;
    var room = home.rooms.filter(function (r) { return r.id === f.room; })[0], place = room && room.name || '', own = (f.name || '').trim(), low = own.toLowerCase(), tool = ET.FITTINGS[f.kind].tool, gep = ET.FITTINGS[f.kind].gep, type, name, out, used = Object.assign({}, taken), n = 1;
    type = gep ? gep.ctype : tool === 'lampa' || tool === 'kapcsolo' ? 'vilagitas' : tool === 'dugalj' ? /fürd/i.test(place) ? 'furdo' : 'dugalj' : (OWN_TYPES.filter(function (t) { return t[0].test(low); })[0] || [])[1] || 'egyeb';
    name = own || (f.kind === 'doboz' || f.kind === 'egyeb' ? place : (place ? place + ' ' : '') + (gep ? gep.noun : TYPE_NOUN[type])); name = name.charAt(0).toUpperCase() + name.slice(1);
    circuits(p).forEach(function (c) { used[c.dev.circuit.name] = 1; }); own = name; while (name && used[name]) name = own + ' ' + ++n;
    out = { ctype: type, name: name, three: !!ET.FITTINGS[f.kind].three && p.meta.supply === '3F' }; if (gep && gep.size) out.size = true; return out;
  };
  /* A javaslat (ET.circuitHint) a kör kismegszakítójára: típus, név, pólusszám. A kábel és a kismegszakító a Beállításokból jön; hint.size-nál, ha a kör teljesítményéhez
     kicsi a kismegszakító, a legkisebb elég nagy, hozzá pedig a legkisebb keresztmetszet, amelyik az ET.IZ táblázat és a saját szabály (rules.maxMcb) szerint is elbírja */
  ET.hintCircuit = function (dev, hint, settings) {
    ET.applyCircuitDefaults(dev, hint.ctype, settings); dev.circuit.name = hint.name; if (hint.three) { dev.params.poles = '3P'; dev.circuit.phase = '3F'; } if (!hint.size) return dev;
    var I = ET.currentOf(dev), own = (settings.rules || {}).maxMcb || {}, col = ET.is3P(dev) ? 1 : 0, In = Number(dev.params.In), cs = Number(dev.circuit.cs), up, wide;
    if (I > In) { up = ET.MCB_IN.filter(function (v) { return v >= I; })[0]; if (up) In = dev.params.In = up; }
    wide = ET.WIRE_SIZES.filter(function (v) { return v >= cs && ET.IZ[v] && ET.IZ[v][col] >= In && !(Number(own[v]) < In); })[0]; if (wide) dev.circuit.cs = wide; return dev;
  };
  // A szerelvény fázisszáma és a betáp vagy a köre ellentmond-e: a mondat, vagy null. Csak szól
  ET.phaseNote = function (p, f) {
    var K = ET.FITTINGS[f.kind], c = f.circuit && living(p)[f.circuit];
    if (K.three && p.meta.supply !== '3F') return 'Háromfázisú ' + (K.gep ? K.gep.noun : 'kiállás') + ', de a terv betápja egyfázisú, ezért csak egyfázisú kört kaphat. A betáp itt, az elosztó lapján vagy az Adatok fülön állítható.';
    if (c && K.three && !ET.is3P(c.dev)) return 'Háromfázisú, de a köre (' + (c.dev.circuit.name || c.no + '. kör') + ') egyfázisú.';
    return c && f.kind === 'fozolap1' && ET.is3P(c.dev) ? 'Egyfázisú, de a köre (' + (c.dev.circuit.name || c.no + '. kör') + ') háromfázisú.' : null;
  };

  // Az elosztótól minden szerelvényig a legrövidebb út: { szerelvény: { prev: honnan, pipe: melyik csövön } }; az elosztóé üres
  // foreign(cső): másik kör külön csöve-e; azon csak akkor megy át, ha nincs más út
  function ways(home, board, shapeOf, foreign) {
    var links = Object.create(null), best = Object.create(null), done = Object.create(null), at;
    // az ismeretlen hosszú cső csak akkor jó, ha nincs végig ismert út; egyforma hossznál a kevesebb cső, utána a korábban rajzolt nyer
    function less(a, b) { return a.alien - b.alien || a.lost - b.lost || a.len - b.len || a.hops - b.hops || a.no - b.no; }
    (home.pipes || []).forEach(function (c, i) {
      if (c.a === c.b || !ET.fittingById(home, c.a) || !ET.fittingById(home, c.b)) return; var s = shapeOf(c), e = { id: c.id, no: i, alien: foreign && foreign(c) ? 1 : 0, lost: s.len === null ? 1 : 0, len: s.len === null ? s.known : s.len };
      [[c.a, c.b], [c.b, c.a]].forEach(function (q) { (links[q[0]] = links[q[0]] || []).push({ to: q[1], e: e }); });
    });
    best[board.id] = { alien: 0, lost: 0, len: 0, hops: 0, no: -1 }; at = board.id;
    while (at) { // mindenki egyszer kerül sorra: körbeérő nyomvonalnál is véget ér
      done[at] = true; (links[at] || []).forEach(function (l) {
        if (done[l.to]) return; var b = best[at], q = { alien: b.alien + l.e.alien, lost: b.lost + l.e.lost, len: b.len + l.e.len, hops: b.hops + 1, no: l.e.no, prev: at, pipe: l.e.id }; if (!best[l.to] || less(q, best[l.to]) < 0) best[l.to] = q;
      });
      at = null; Object.keys(best).forEach(function (id) { if (!done[id] && (at === null || less(best[id], best[at]) < 0)) at = id; });
    }
    return best;
  }

  /* Minden, ami a körökről a rajzon látszik. Nem módosít. lay: az ET.homeLayout, shapeOf(cső): az ET.pipeShape eredménye, ha már megvan.
       on:    van-e már hozzárendelés
       list:  [{ id, no: a kör száma, name, dev, color, fits: [szerelvény], pipes: [cső], run: a legtávolabbi szerelvényéig a cső hossza, mm, vagy null, ha nem mind érhető el ismert hosszon }] a körök sorrendjében
       by:    { kör: a list eleme }
       fits:  { szerelvény: { circuit: a kör vagy null, gone: törölt köre volt, reach: elér-e az elosztóig, through: [a rajta áthaladó körök] } }
       pipes: { cső: [körök] } a kör száma szerint; üres, ha nem megy rajta egy sem
       ups:   { cső: melyik végén jön bele a táplálás (szerelvény) }, csak amelyiken kör megy
       off:   [a körhöz nem rendelt szerelvények], far: [amelyik nem ér el az elosztóig] – az elosztó és a kör nélküli doboz nincs köztük */
  ET.homeCircuits = function (p, lay, shapeOf) {
    var home = p.home, out = { on: !!home && ET.hasCircuits(home), list: [], by: Object.create(null), fits: Object.create(null), pipes: Object.create(null), ups: Object.create(null), off: [], far: [], board: null }, color, best = {}, board, all, kis, far = {};
    if (!home) return out; color = ET.circuitColors(p); all = ET.fittings(home); board = out.board = ET.boardOf(home) || null;
    circuits(p).forEach(function (c) { var q = { id: c.dev.id, no: c.no, name: c.dev.circuit.name || '', dev: c.dev, color: color[c.dev.id], night: !!c.night, fits: [], pipes: [], run: null }; out.list.push(q); out.by[q.id] = q; });
    (home.pipes || []).forEach(function (c) { out.pipes[c.id] = []; });
    if (board && home.pipes && home.pipes.length) { if (!shapeOf) { lay = lay || ET.homeLayout(home.rooms, home.links); shapeOf = function (c) { return ET.pipeShape(home, c, lay); }; } best = ways(home, board, shapeOf); }
    kis = ET.nightBox(home); if (kis && home.pipes && home.pipes.length) { if (!shapeOf) { lay = lay || ET.homeLayout(home.rooms, home.links); shapeOf = function (c) { return ET.pipeShape(home, c, lay); }; } far = ways(home, kis, shapeOf); } // az olcsó áram köre a kis elosztóból indul
    all.forEach(function (f) {
      var c = f.circuit && out.by[f.circuit] || null, q = out.fits[f.id] = { circuit: c ? c.id : null, gone: !!f.circuit && !c, reach: !!(c && c.night ? far : best)[f.id] || f === board || f === kis, through: [] };
      if (f === board) return; if (c) c.fits.push(f.id); else if (ET.needsCircuit(f)) out.off.push(f.id); if (!q.reach && (c || ET.needsCircuit(f))) out.far.push(f.id);
    });
    // külön gerincek: azonos két vég közt a kör a saját csövén megy
    var split = (home.pipes || []).filter(function (x) { return x.circuit && out.by[x.circuit]; }); function ends(x) { return x.a < x.b ? x.a + '|' + x.b : x.b + '|' + x.a; }
    out.list.forEach(function (c) {
      var own = {}, start = c.night ? kis : board, best2 = c.night ? far : best, seen = {}; if (!c.night && split.length && c.fits.length && board) { split.forEach(function (x) { if (x.circuit === c.id) own[ends(x)] = true; }); best2 = ways(home, board, shapeOf, function (x) { return x.circuit && out.by[x.circuit] ? x.circuit !== c.id : !!own[ends(x)]; }); }
      c.fits.forEach(function (id) {
        for (var b = best2[id]; b && b.pipe && !seen[b.pipe]; b = best2[b.prev]) { seen[b.pipe] = true; if (!out.ups[b.pipe]) out.ups[b.pipe] = b.prev; out.pipes[b.pipe].push(c.id); if (b.prev !== start.id && out.fits[b.prev].through.indexOf(c.id) < 0) out.fits[b.prev].through.push(c.id); }
      });
      if (c.fits.length && c.fits.every(function (id) { return best2[id] && !best2[id].lost; })) c.run = Math.max.apply(null, c.fits.map(function (id) { return best2[id].len; }));
      c.pipes = (home.pipes || []).filter(function (x) { return seen[x.id]; }).map(function (x) { return x.id; });
    });
    return out;
  };

  // Ajánlat egy szerelvényhez: a csővel (akár dobozon, kör nélküli szerelvényen át) hozzákötött szomszédok körei, a közelebbi elöl. Az elosztón nem megy túl
  ET.circuitOffers = function (p, id) {
    var home = p.home, live = living(p), todo = [id], seen = {}, out = [], f; seen[id] = true;
    function next(c) { [[c.a, c.b], [c.b, c.a]].forEach(function (q) { var g = q[0] === at && !seen[q[1]] && ET.fittingById(home, q[1]); if (!g || ET.FITTINGS[g.kind].single) return; seen[g.id] = true; todo.push(g.id); }); }
    while (todo.length) { var at = todo.shift(); f = ET.fittingById(home, at); if (at !== id && f.circuit && live[f.circuit]) { if (out.indexOf(f.circuit) < 0) out.push(f.circuit); continue; } (home.pipes || []).forEach(next); }
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
