/* Lakástervező – a tervezés négy lépése és a szekrény összeállítása a lakás köreiből, képernyő nélkül (tests/home.test.js).
   A felhasználó sorrendje (2026-12-23): kiállások és körök → csövezés → vezetékezés → szekrény. Egyik lépés sem zárja el a másikat.

   Itt minden javaslat: a terv csak az ET.addCircuits, az ET.offerAll, az ET.buildCabinet és az ET.acceptBoard hívásakor változik. A szekrény belső bekötését az ET.wireBoard javasolja
   (js/board-wire.js), az elfogadással együtt, egy lépésben kerül be. Javaslat, a szakmai ellenőrzés a felhasználóé.
   A kör tervezett FI-je a kör saját circuit.rcd mezője: az FI azonosítója; 'none': szándékosan FI nélkül; 'auto': még nincs eldöntve.
   A bekötött körnél a vezeték dönt (ET.rcdOf), a circuit.rcd nem számít.
   Ha a szekrényből hiányzik a túlfeszültség-levezető, az ET.addCircuits (új körrel) és az ET.buildCabinet azt is beteszi a főelosztó kapcsok mögé (ET.needsSpd).
   Beállítások: rules.maxPerFi, rules.fiSet: a felhasználó megadta-e már, rules.fiOwn: [körtípus], amelyik mindig külön FI-re kerül; a többi kérdés válasza: ET.boardAnswers. */
(function (root) {
  'use strict';
  var ET = root.ET, clone = ET.util.clone;

  // ---- Lépések ----
  /* [{ id: 'kiallas' | 'cso' | 'vezetek' | 'szekreny', done, … }]; a számok a feliratokhoz és a gombokhoz kellenek */
  ET.homeSteps = function (p, R) {
    var home = p.home, fits = ET.fittings(home).filter(ET.needsCircuit), pipes = home.pipes || [], bare, changed, boxes, all = ET.circuits(p), open; R = R || ET.homeCircuits(p);
    bare = pipes.filter(function (c) { return !c.wires && ET.wireOffer(p, c.id, R).wires; }).map(function (c) { return c.id; });
    changed = pipes.filter(function (c) { return c.wires && ET.wireOffer(p, c.id, R).state === 'valtozott'; }).map(function (c) { return c.id; });
    boxes = ET.fittings(home).filter(function (f) { if (f.kind !== 'doboz') return false; var V = ET.boxView(p, f.id, R); return V.pipes.length > 1 && V.free > 0 && V.pipes.every(function (q) { return !q.guess; }); }).map(function (f) { return f.id; });
    open = all.filter(function (c) { return !ET.fiSettled(p, c.dev); }).length;
    return [
      { id: 'kiallas', done: !!R.board && fits.length > 0 && !R.off.length, board: !!R.board, fits: fits.length, off: R.off.length },
      { id: 'cso', done: pipes.length > 0 && !!R.board && !R.far.length, pipes: pipes.length, far: R.far },
      { id: 'vezetek', done: pipes.some(function (c) { return c.wires; }) && !bare.length && !changed.length, bare: bare, changed: changed, spare: ET.spareWires(p, R).own, boxes: boxes },
      { id: 'szekreny', done: all.length > 0 && !open, circuits: all.length, open: open, fis: ET.rcds(p).length, bare: ET.boardBare(p) }
    ];
  };
  // Eldőlt-e már, melyik FI védi a kört, vagy hogy nem kell neki
  ET.fiSettled = function (p, dev) { return dev.type === 'kombi' || !!ET.rcdOf(p, dev) || dev.circuit.rcd === 'none' || !!plannedFi(p, dev); };
  function plannedFi(p, dev) { var id = dev.circuit.rcd, f = id && id !== 'auto' && id !== 'none' && ET.find(p, id); return f && f.dev.type === 'fi' ? f.dev : null; }

  // ---- Vezetékek az összes csőbe ----
  /* A körökből számolt javaslat minden olyan csőbe, amelyikben még nincs vezeték; a megadottakhoz nem nyúl.
     trim: előbb a törölt körök maradék vezetéke kikerül (ET.trimWires); out.trim: hány csőből.
     { n: hány csőbe került, live: ebből hány kapcsoló vagy lámpa csöve, over: hányban nem fér el } */
  ET.offerAll = function (p, trim) {
    var out = { n: 0, live: 0, over: 0 }, R; if (trim) out.trim = ET.trimWires(p); R = ET.homeCircuits(p);
    (p.home.pipes || []).forEach(function (c) {
      if (c.wires) return; var o = ET.wireOffer(p, c.id, R); if (!ET.takeOffer(p, c.id, R)) return;
      out.n++; if (o.live) out.live++; if (ET.pipeFill(c.size, c.wires).state === 'nem') out.over++;
    });
    return out;
  };

  // ---- Túlfeszültség-levezető ----
  // Az új levezető, ha kell a szekrénybe; különben null
  function newSpd(p, settings) { return ET.needsSpd(p) ? ET.newDevice('spd', settings, p.meta.supply) : null; }
  // A kapcsok mögé; ha már van vezeték a szekrényben, az első szabad helyre, hogy semmi ne mozduljon
  function putSpd(q, spd) {
    if (!spd) return true; var t = ET.terminalBlocks(q); return ET.addDevice(q, clone(spd), (q.wires || []).length ? null : t[t.length - 1].id).ok;
  }

  // ---- Körök a kör nélküli szerelvényekhez ----
  /* Szobánként egy világítási és egy dugaljkör, minden kiállás és egyéb külön. Ha a szobában már van ilyen típusú kör, azt ajánlja.
     [{ key, room, fits: [szerelvény], ctype, name, three, to: a javasolt meglévő kör vagy null = új kör }] */
  function sortOf(f) { var tool = ET.FITTINGS[f.kind].tool; return tool === 'dugalj' ? 'dugalj' : tool === 'lampa' || tool === 'kapcsolo' ? 'feny' : null; } // a sütő saját köre dugalj típusú, de a szoba dugaljai nem arra kerülnek
  ET.fitSort = sortOf;
  ET.circuitGroups = function (p, R, strictRooms) {
    var out = [], by = {}, taken = {}; R = R || ET.homeCircuits(p);
    R.off.forEach(function (id) {
      var f = ET.fittingById(p.home, id), sort = sortOf(f), room = ET.loadRoom(p.home, f), key = sort ? room + '|' + sort : id;
      if (!by[key]) out.push(by[key] = { key: key, room: room, sort: sort, fits: [] }); by[key].fits.push(id);
    });
    out.forEach(function (g) {
      var plain = g.fits.filter(function (id) { return !(ET.fittingById(p.home, id).name || '').trim(); })[0], h = ET.circuitHint(p, g.sort && plain || g.fits[0], taken);
      if (strictRooms && g.sort) { var r = p.home.rooms.find(function(r){return r.id===g.room;}); var base = ET.roomLabel(p.home.rooms, r) + (g.sort === 'feny' ? ' világítás' : ' dugalj'), name = base, i = 1; while (taken[name] || R.list.some(function(c){return c.name===name;})) name = base + ' ' + ++i; h.name = name; }
      if (h.name) taken[h.name] = 1; g.ctype = h.ctype; g.name = h.name; g.three = h.three; g.size = h.size; g.to = null;
      if (g.sort) R.list.some(function (c) { if (c.dev.circuit.ctype !== g.ctype || !c.fits.some(function (id) { var f = ET.fittingById(p.home, id); return (strictRooms ? ET.loadRoom(p.home, f) : f.room) === g.room && sortOf(f) === g.sort; }) || strictRooms && !c.fits.every(function (id) { var f = ET.fittingById(p.home, id); return ET.loadRoom(p.home, f) === g.room && sortOf(f) === g.sort; })) return false; g.to = c.id; return true; });
    });
    return out;
  };
  /* A választások szerint: pick = { key: '' = kimarad, 'uj' = saját új kör, '>key' = egy másik csoport új köre, vagy egy meglévő kör azonosítója }.
     { list: [{ g, dev }] új körök, join: [{ fits, to: kör vagy key }] } */
  function sorted(groups, pick) {
    var to = {}; groups.forEach(function (g) { var v = pick[g.key]; to[g.key] = v === undefined ? g.to || 'uj' : v; });
    groups.forEach(function (g) { var v = to[g.key]; if (v.charAt(0) === '>' && to[v.slice(1)] !== 'uj') to[g.key] = 'uj'; }); return to;
  }
  ET.circuitChoice = function (groups, pick) { return sorted(groups, pick || {}); };
  /* Az új körök kismegszakítói a szekrénybe és a hozzárendelés. { ok, n: új kör, fits: hány szerelvény kapott kört, grew: a megnőtt szekrény neve vagy null, spd: levezető is került-e be } */
  ET.addCircuits = function (p, groups, pick, settings) {
    var to = sorted(groups, pick || {}), devs = {}, list = [], res, n = 0, spd, old = {}; ET.circuits(p).forEach(function (c) { old[c.dev.id] = true; });
    groups.forEach(function (g) {
      if (to[g.key] !== 'uj') return; var dev = ET.hintCircuit(ET.newDevice('mcb', settings, p.meta.supply), g, settings); devs[g.key] = dev.id; list.push(dev);
    });
    spd = list.length ? newSpd(p, settings) : null;
    res = ET.withRoom(p, function (q) { return putSpd(q, spd) && list.every(function (d) { return ET.addDevice(q, clone(d), null).ok; }); }); if (!res.ok) return res;
    if ((p.wires || []).length) list.forEach(function (d) { ET.ringToEnd(p, ET.find(p, d.id).dev, old); }); // bekötött szekrényben a régi körök száma nem változik
    ET.spreadPhases(p, list.map(function (d) { return d.id; }));
    groups.forEach(function (g) { var v = to[g.key]; if (!v) return; n += ET.assignCircuit(p, g.fits, v === 'uj' ? devs[g.key] : v.charAt(0) === '>' ? devs[v.slice(1)] : v); });
    return { ok: list.length > 0 || n > 0, n: list.length, fits: n, grew: res.grew, spd: !!spd };
  };

  // ---- Hely a szekrényben ----
  ET.cabinetName = function (c) { var e = c.enclosure && ET.enclosure(c.enclosure); return (e ? e.brand + ' ' + e.series + ', ' : '') + c.rows + ' × ' + c.modules + ' modul'; };
  // A mostani szekrény, majd ugyanannak a sorozatnak a nagyobbjai, végül egyedi szekrény több sorral
  function cabinets(c) {
    var e = c.enclosure && ET.enclosure(c.enclosure), list = [c], r;
    if (e) ET.ENCLOSURES.filter(function (x) { return x.brand === e.brand && x.series === e.series && x.mount === e.mount && x.door === e.door && x.rows >= e.rows && x.modules >= c.modules && x.rows * x.modules > c.rows * c.modules; })
      .sort(function (a, b) { return a.rows * a.modules - b.rows * b.modules; }).forEach(function (x) { list.push(Object.assign({}, c, { enclosure: x.ref, rows: x.rows, modules: x.modules, ip: x.ip })); });
    for (r = c.rows + 1; r <= 8; r++) list.push(Object.assign({}, c, { enclosure: null, rows: r })); return list;
  }
  /* change(terv másolata) → sikerült-e. Az első olyan szekrénnyel hajtja végre, amelyikben elfér; ha egyikben sem, a terv változatlan */
  ET.withRoom = function (p, change) {
    var done = null; cabinets(p.cabinet).some(function (c, i) {
      var q = clone(p); if (i) { ET.reflow(q, function () { q.cabinet = clone(c); while (q.rows.length < c.rows) q.rows.push([]); }); } if (!change(q)) return false;
      Object.keys(q).forEach(function (k) { p[k] = q[k]; }); done = { ok: true, grew: i ? ET.cabinetName(c) : null }; return true;
    });
    return done || { ok: false, grew: null };
  };

  /* Betápváltás a felületről: a készülékek (js/core.js: ET.setSupply), a háromfázisú gépek körei, és ha nem fér el, nagyobb szekrény.
     Mint az ET.setSupply, és grew: a megnőtt szekrény neve vagy null, left: a kivitelükben maradt, bekötött vagy cikkszámos készülékek */
  ET.switchSupply = function (p, supply, settings) {
    var res, was = p.meta.supply, room, touched = ET.boardTouched(p); function go(q) { res = ET.setSupply(q, supply); if (was !== supply && q.home) { matchThree(q, was, settings); ET.pushDown(q); } if (was !== supply && supply === '3F') ET.spreadPhases(q); return res; }
    if (was !== supply && !(p.wires || []).length && !(p.bars || []).length && !(p.busbars || []).length) room = ET.withRoom(p, function (q) { go(q); return !q.rows.some(function (row) { return ET.rowUsed(row) > q.cabinet.modules; }); });
    if (room && room.ok) res.over = []; else { room = null; go(p); }
    ET.boardFollow(p, touched); // js/board-diff.js
    res.grew = room ? room.grew : null; res.left = was === supply ? [] : ET.unmatched(p); return res;
  };
  // Amelyik körön csak háromfázisú gép vagy kiállás van, annak a kismegszakítója is a betáphoz igazodik; amit kézzel átírtak, abból csak a pólusszám változik
  function matchThree(p, was, settings) {
    var by = {}, three = p.meta.supply === '3F'; ET.fittings(p.home).forEach(function (f) { if (f.circuit) (by[f.circuit] = by[f.circuit] || []).push(f); });
    Object.keys(by).forEach(function (id) {
      var F = ET.find(p, id), d = F && F.dev, l = by[id], hint, old, fresh; if (!d || d.type !== 'mcb' || d.article || !l.every(function (f) { return ET.FITTINGS[f.kind].three; }) || ET.is3P(d) === three) return;
      if ((p.wires || []).some(function (w) { return w.a.dev === id || w.b.dev === id; })) return;
      hint = ET.circuitHint(p, l[0].id); old = ET.hintCircuit(ET.newDevice('mcb', settings, was), Object.assign({}, hint, { three: !three }), settings); fresh = ET.hintCircuit(ET.newDevice('mcb', settings, p.meta.supply), Object.assign({}, hint, { three: three }), settings);
      var same = Number(d.params.In) === Number(old.params.In) && Number(d.circuit.cs) === Number(old.circuit.cs); ET.setParam(p, id, 'poles', three ? '3P' : '1P'); if (same) { d.params.In = fresh.params.In; d.circuit.cs = fresh.circuit.cs; }
    });
  }

  // ---- FI-relék ----
  ET.fiKnown = function (rules) { return !!rules.fiSet || rules.maxPerFi !== ET.DEFAULT_SETTINGS.rules.maxPerFi; };
  function needsB(c) { return !!(ET.CIRCUIT_TYPES[c.ctype] || {}).ev && !c.ev6; } // az EV-töltőhöz B típusú kell, ha nincs benne 6 mA-es DC-érzékelés (ET.analyze)
  // Melyik körök kerülhetnek közös FI alá: 'ev' (B típus kell), a mindig külön FI-re kért körtípus, vagy 'tobbi'
  ET.fiBin = function (c, rules) { return needsB(c) ? 'ev' : (rules.fiOwn || []).indexOf(c.ctype) >= 0 ? c.ctype : 'tobbi'; };
  /* Javaslat, nem módosít. rules: a beállítások szabályai; move: { kör: '-' = FI nélkül, 'uj' = külön új FI, vagy egy csoport kulcsa }, a felhasználó átírásai.
     { known: megadta-e már, hány kör lehet egy FI alatt,
       groups: [{ key, fi: a meglévő FI vagy null, no: a száma, wired: ennyi kör már be van kötve rá, list: [kör], b: B típus kell, over: több kör van alatta, mint a szabály }],
       none: [FI nélküli körök], fixed: [vezetékkel már FI alatt lévő körök és kombik], change: van-e mit végrehajtani, free: nincs még vezeték a szekrényben, átrendezhető } */
  ET.fiPlan = function (p, rules, move) {
    var max = rules.maxPerFi, out = { known: ET.fiKnown(rules), groups: [], none: [], fixed: [], change: false, free: !(p.wires || []).length && !(p.bars || []).length && !(p.busbars || []).length }, by = {}, bins = {}, order = [], fresh = 0, all = ET.circuits(p), wide = p.meta.supply === '3F' ? '4P' : '2P'; move = move || {};
    function bin(c) { return ET.fiBin(c, rules); }
    function group(key, fi) { var g = by[key] = { key: key, fi: fi || null, wired: fi ? ET.circuitsUnder(p, fi).length : 0, list: [], bin: null, b: false }; out.groups.push(g); return g; }
    function size(g) { return g.wired + g.list.length; }
    function put(g, c) { g.list.push(c); g.bin = g.bin === null || g.bin === bin(c.dev.circuit) ? bin(c.dev.circuit) : 'vegyes'; }
    function good(g, b) { return g.fi && g.fi.params.poles === wide && Number(g.fi.params.idn) <= 30 && (b !== 'ev' || g.fi.params.rtype === 'B'); }
    ET.rcds(p).forEach(function (f) { var g = group(f.id, f); ET.circuitsUnder(p, f).forEach(function (c) { var b = bin(c.dev.circuit); g.bin = g.bin === null || g.bin === b ? b : 'vegyes'; }); });
    all.forEach(function (c) {
      var d = c.dev, f; if (d.type === 'kombi' || ET.rcdOf(p, d)) { out.fixed.push(c); return; } if (move[d.id] !== undefined) return;
      if (d.circuit.rcd === 'none') { out.none.push(c); return; } f = plannedFi(p, d); if (f) { put(by[f.id], c); return; } var b = bin(d.circuit); if (!bins[b]) { bins[b] = []; order.push(b); } bins[b].push(c);
    });
    if (out.known) order.forEach(function (b) {
      var left = bins[b].filter(function (c) { var g = out.groups.filter(function (x) { return x.bin === b && good(x, b) && size(x) < max; })[0]; if (g) put(g, c); return !g; }), n = Math.ceil(left.length / max), i, g, k = 0, many;
      for (i = 0; i < n; i++) { // egyenletesen elosztva, a körök sorrendjében
        g = out.groups.filter(function (x) { return !size(x) && good(x, b); })[0] || group('n' + ++fresh); many = Math.ceil((left.length - k) / (n - i)); left.slice(k, k + many).forEach(function (c) { put(g, c); }); k += many;
      }
    });
    all.forEach(function (c) { var v = move[c.dev.id]; if (v === undefined || out.fixed.indexOf(c) >= 0) return; if (v === '-') out.none.push(c); else put(by[v] || group(v === 'uj' ? 'n' + ++fresh : v), c); });
    out.groups = out.groups.filter(function (g) { return g.fi || g.list.length; }); out.groups.forEach(function (g, i) {
      g.list.sort(function (a, b) { return a.no - b.no; }); g.no = i + 1; g.b = g.list.some(function (c) { return needsB(c.dev.circuit); }); g.over = out.known && size(g) > max;
      if (!g.fi && g.list.length || g.list.some(function (c) { return plannedFi(p, c.dev) !== g.fi; })) out.change = true;
    });
    if (out.none.some(function (c) { return c.dev.circuit.rcd !== 'none'; })) out.change = true; return out;
  };
  /* A jóváhagyott javaslat: az új FI-k a szekrénybe, a körök tervezett FI-je. o: { In: az új FI-k névleges árama, sort: az FI után a hozzá tartozó körök,
     sw: új főkapcsoló vagy hiányzik }. Rendezve a sorrend: kapcsok, levezető, főkapcsoló, FI-k a köreikkel, a meglévőkkel együtt. Ami új, azon by: 'terv' van. Vezetéket ez nem köt (azt az ET.acceptBoard); ha már van vezeték a szekrényben, semmit nem rak odébb. { ok, n: új FI, grew, spd: levezető is került-e be } */
  ET.buildCabinet = function (p, plan, settings, o) {
    var fresh = {}, res, spd = newSpd(p, settings); plan.groups.forEach(function (g) { if (g.fi || !g.list.length) return; var d = fresh[g.key] = ET.newDevice('fi', settings, p.meta.supply); d.params.poles = p.meta.supply === '3F' ? '4P' : '2P'; if (o.In) d.params.In = o.In; if (g.b) d.params.rtype = 'B'; d.by = 'terv'; }); if (spd) spd.by = 'terv';
    res = ET.withRoom(p, function (q) {
      plan.groups.forEach(function (g) { g.list.forEach(function (c) { ET.find(q, c.dev.id).dev.circuit.rcd = g.fi ? g.fi.id : fresh[g.key].id; }); }); plan.none.forEach(function (c) { ET.find(q, c.dev.id).dev.circuit.rcd = 'none'; });
      if (!o.sort || !plan.free) return putSpd(q, spd) && putSwitch(q, o.sw) && Object.keys(fresh).every(function (k) { return ET.addDevice(q, clone(fresh[k]), null).ok; });
      var F = frontOf(q), group = {}, line = F.move ? F.blocks.slice() : []; line = line.concat(F.spds, spd ? clone(spd) : [], F.sws, o.sw ? clone(o.sw) : []);
      plan.groups.forEach(function (g) { [g.fi ? ET.find(q, g.fi.id).dev : clone(fresh[g.key])].concat(seats(q, g.list)).forEach(function (d) { line.push(d); group[d.id] = g.key; }); });
      ET.circuits(q).forEach(function (c) { if (line.indexOf(c.dev) < 0) line.push(c.dev); }); return lineUp(q, line.concat(F.late), group);
    });
    return { ok: res.ok, n: Object.keys(fresh).length, grew: res.grew, spd: !!spd };
  };
  // Az új főkapcsoló a levezető mögé, levezető nélkül a kapcsok mögé; ha már van vezeték a szekrényben, az első szabad helyre, hogy semmi ne mozduljon
  function putSwitch(q, sw) {
    if (!sw) return true; var l = ET.allDevices(q).filter(function (d) { return d.type === 'spd'; }); if (!l.length) l = ET.terminalBlocks(q); return ET.addDevice(q, clone(sw), (q.wires || []).length || !l.length ? null : l[l.length - 1].id).ok;
  }
  /* A szekrény eleje: főelosztó kapcsok, levezető, főkapcsoló, utána minden más. move: a kapcsok nem az első sor elején állnak egymás mellett, ezért azokat is rakni kell;
     late: a kapcsok utáni egyéb készülékek, ezek a sor végére kerülnek. Ami a kapcsok előtt áll (pl. mérő), és az N/PE sorkapocs-blokk a helyén marad */
  function frontOf(q) {
    var all = ET.allDevices(q); function of(l) { return all.filter(function (d) { return l.indexOf(d.type) >= 0; }); }
    var blocks = of(['fokapocs', 'fosorkapocs']), at = blocks.length ? all.indexOf(blocks[0]) : -1, own = ['fokapocs', 'fosorkapocs', 'npeblokk', 'spd', 'fokapcsolo'];
    return { blocks: blocks, spds: of(['spd']), sws: of(['fokapcsolo']), move: blocks.some(function (d, i) { return all[at + i] !== d || q.rows[0].indexOf(d) < 0; }), late: all.slice(at + 1).filter(function (d) { return own.indexOf(d.type) < 0 && !d.circuit && !ET.typeOf(d).rcd; }) };
  }
  // Más sorrendben van-e a szekrényben a kapocs, a levezető, a főkapcsoló és a védelmek
  ET.frontMixed = function (p) {
    var last = 0; return ET.allDevices(p).some(function (d) { var i = d.type === 'fokapocs' || d.type === 'fosorkapocs' ? 1 : d.type === 'spd' ? 2 : d.type === 'fokapcsolo' ? 3 : d.circuit || ET.typeOf(d).rcd ? 4 : 0; if (!i) return false; if (i < last) return true; last = i; return false; });
  };
  /* Átnézőlap az elfogadás előtt. Nem módosít: ugyanazt az ET.acceptBoard hívást egy másolaton hajtja végre, és az ottani szekrényt számolja össze, ezért nem térhet el az eredménytől.
     { ok: elfér-e, rings: hány kör, breakers: [{ name: 'B16' | '3P B16' | 'FI + B16', n, kombi }], fi: { old: meglévő, fresh: új },
       spd: 'van' | 'uj' | null = nincs és nem is kerül be, was és cabinet: a szekrény neve most és utána, grew: nagyobb lesz-e, night: a kis elosztó körei (a többi számban nincsenek benne), lacks: ET.homeLacks,
       sw: { d: a főkapcsoló, fresh: most kerül-e be } vagy null, wires: a belső bekötés, { n, noCs, lacks } (ET.wireBoard) vagy null, ha o.wire nincs bekapcsolva, kept: változik-e a tervben tárolt válasz (p.board),
       phases: { kör: a végleges fázisa, '3F' vagy 'L1' … }, loads: a fázisonkénti terhelés az elfogadás után (ET.phaseLoads) } */
  ET.boardReview = function (p, plan, settings, o) {
    var q = clone(p), r = ET.acceptBoard(q, plan, settings, o), sw = ET.allDevices(q).filter(function (d) { return d.type === 'fokapcsolo'; })[0], out = { ok: r.ok, breakers: [], was: ET.cabinetName(p.cabinet), cabinet: ET.cabinetName(q.cabinet), grew: !!r.grew }, by = {}, all = ET.circuits(q), fis = ET.rcds(q).length;
    all.forEach(function (c) {
      var d = c.dev, kombi = d.type === 'kombi', name = (kombi ? 'FI + ' : '') + (ET.is3P(d) ? '3P ' : '') + d.params.char + d.params.In; if (!by[name]) out.breakers.push(by[name] = { name: name, n: 0, kombi: kombi }); by[name].n++;
    });
    out.rings = all.length; out.fi = { old: ET.rcds(p).length }; out.fi.fresh = fis - out.fi.old; out.spd = !ET.allDevices(q).some(function (d) { return d.type === 'spd'; }) ? null : r.ok && r.spd ? 'uj' : 'van';
    out.night = ET.homeRings(p).length - ET.circuits(p).length; out.lacks = ET.homeLacks(p); out.sw = sw ? { d: sw, fresh: r.sw } : null; out.wires = r.wires; out.kept = JSON.stringify(q.board) !== JSON.stringify(p.board);
    out.phases = {}; all.forEach(function (c) { out.phases[c.dev.id] = ET.is3P(c.dev) ? '3F' : c.dev.circuit.phase; }); out.loads = ET.phaseLoads(q); return out;
  };
  /* Ami a rajzon hiányzik a szekrényhez. { board: van-e elosztó a rajzon, list: [{ id: szerelvény, room, name, where: a szoba neve, off: nincs köre, far: nem ér el az elosztóig, night: a kis elosztóig kellene elérnie }] }.
     Elosztó nélkül a far mindenhol hamis: akkor az elosztó hiányzik, nem a csövek */
  ET.homeLacks = function (p, R) {
    if (!p.home) return { board: false, list: [] }; R = R || ET.homeCircuits(p); var home = p.home, board = !!R.board;
    return { board: board, list: ET.fittings(home).filter(function (f) { return R.off.indexOf(f.id) >= 0 || board && R.far.indexOf(f.id) >= 0; }).map(function (f) {
      var r = home.rooms.filter(function (x) { return x.id === f.room; })[0];
      return { id: f.id, room: f.room, name: ET.fittingName(f) + (f.name && f.kind !== 'egyeb' ? ' „' + f.name + '”' : ''), where: r ? ET.roomLabel(home.rooms, r) : '', off: R.off.indexOf(f.id) >= 0, far: board && R.far.indexOf(f.id) >= 0, night: ET.isNight(p, f.circuit) };
    }) };
  };
  // A megadott készülékek a megadott sorrendben, a többi után; a kivettek helyére a sor többi készüléke balra húzódik; egy sorból a következőbe lépve nem fordul vissza
  /* group: { készülék: melyik FI-csoport }, a csoportba nem tartozó hiányzik. A sorrend adott, csak a sortörés helyét választja: egy FI-csoport lehetőleg egy sorban legyen, ami nem fér, a következő sor elején folytatódik.
     Számít a levitt vezeték, és egyformán az a kör, amelyik a folytatásban nem kerülhet villás sínre (ha csak annyi kör jut a sorba, ahány vezeték, a sín semmit nem kötne össze); ha egyenlő, a kevesebb
     levitt vezeték, a kevesebb sor, végül a kevesebb kihagyott hely dönt. Ami eddig elfért, most is elfér. */
  function lineUp(q, line, group) {
    ET.reflow(q, function () { q.rows = q.rows.map(function (row) { var gone = 0; return row.filter(function (d) { if (line.indexOf(d) >= 0) { gone += ET.modulesOf(d); return false; } d.pos -= gone; return true; }); }); });
    var R = q.cabinet.rows, M = q.cabinet.modules, full = [], cap = q.meta.supply === '3F' ? 3 : 1, memo = {}, at = [], r, i, x, state; for (r = 0; r < R; r++) full.push(ET.rowUsed(q.rows[r] || []));
    // legs: hány fázisszál jutott már ebben a sorban a csoport folytatására; -1: a csoport itt kezdődik. { v: a hátralévő költség, r: a készülék sora, … }
    function best(i, r, used, legs) {
      if (i === line.length) return { v: r * 1e2 }; var key = i + '|' + r + '|' + used + '|' + legs, d = line[i], m = ET.modulesOf(d), g = group[d.id], cont = i > 0 && !!g && group[line[i - 1].id] === g, out = null; if (key in memo) return memo[key];
      for (var n = r; n < R && (n === r || !out || n === r + 1); n++) {
        var u = n === r ? used : full[n], now = !cont ? -1 : n === r ? legs : 0, v = n === r ? 0 : 1, next, was = now; if (u + m > M) continue;
        if (now >= 0 && d.circuit) { now = Math.min(now + (ET.is3P(d) ? 3 : 1), cap + 1); v += (Math.min(now, cap) - Math.min(was, cap)) * 1.01e6 + (now > cap ? was > cap ? 0 : -Math.min(was, cap) : Math.min(now, cap) - was) * 1e6; }
        next = best(i + 1, n, u + m, now); if (next && (!out || v + next.v < out.v)) out = { v: v + next.v, r: n, used: u + m, legs: now };
      }
      return memo[key] = out;
    }
    for (i = 0, state = { r: 0, used: full[0], legs: -1 }; i < line.length; i++) { x = best(i, state.r, state.used, state.legs); if (!x) return false; at.push(x.r); state = x; }
    return line.every(function (d, i) {
      var row = q.rows[at[i]] = q.rows[at[i]] || [], last = row[row.length - 1]; if (last) return ET.addDevice(q, d, last.id).ok;
      ET.reflow(q, function () { d.pos = 0; d.feed = null; row.push(d); }); return true;
    });
  }
  /* A csoport körei a szekrényben: a háromfázisú kismegszakító az FI után csak a harmadik helytől esik egybe a háromfázisú sín mintájával (az FI negyedik pólusa a nulla), ezért elé két egyfázisú kerül;
     ha nincs kettő, a háromfázisú az első. Különben a körök sorrendje marad */
  function seats(q, list) {
    var l = list.map(function (c) { return ET.find(q, c.dev.id).dev; }), three = l.filter(ET.is3P), rest = l.filter(function (d) { return !ET.is3P(d); }), k = rest.length < 2 ? 0 : 2; return three.length && q.meta.supply === '3F' ? rest.slice(0, k).concat(three, rest.slice(k)) : l;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
