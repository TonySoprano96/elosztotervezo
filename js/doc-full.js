/* A lakásos terv teljes tervdokumentációjának összeállítása, képernyő nélkül (tests/home.test.js): melyik rész van benne, milyen sorrendben, a táblázatok adatai és a nyitott hiányok.
   A lapokat ebből a js/app.js (fullDocView) és a js/doc-plan.js (alaprajz, nyomvonalrajz) rajzolja. Lakás nélküli tervnél nincs szerepe: ott a korábbi dokumentáció marad.

   Semmit nem módosít, és nem pótol: ami a tervben nincs megadva, az null, a lapon „nincs megadva”. A kikapcsolt részek listája nem a terv adata, a böngészőben marad meg, tervenként. */
(function (root) {
  'use strict';
  var ET = root.ET;

  ET.DOC_PARTS = [
    { id: 'fedlap', name: 'Fedlap' }, { id: 'alaprajz', name: 'Alaprajz' }, { id: 'nyomvonal', name: 'Nyomvonalrajz' }, { id: 'korok', name: 'Áramkörök' }, { id: 'egyvonalas', name: 'Egyvonalas rajz' },
    { id: 'szekreny', name: 'Szekrényrajz' }, { id: 'kotes', name: 'Kötési lista' }, { id: 'anyag', name: 'Anyagjegyzék' }, { id: 'ellenorzes', name: 'Ellenőrzés és nyitott hiányok' }
  ];
  ET.DOC_CLAIM = 'A program javaslata; a szakmai ellenőrzés a tervező feladata.';
  // Teljes dokumentáció csak ott készül, ahol van felvett szoba
  ET.hasFullDoc = function (p) { return !!(p.home && p.home.rooms && p.home.rooms.length); };
  // A terv neve a lapokon
  ET.docName = function (p) { return [p.meta.customer || 'Névtelen terv', p.meta.address].filter(Boolean).join(' · '); };

  // ---- Szintek ----
  function levelName(n) { return n === 0 ? 'Földszint' : n > 0 ? n + '. emelet' : n === -1 ? 'Pinceszint' : n + '. szint'; }
  /* A lakás szintjei lentről felfelé: [{ level, name, rooms: { szoba: true }, fits: [szerelvény], pipes: [cső] }]; a két szint közti cső mindkettőn ott van.
     A name egyetlen szintnél üres */
  ET.docLevels = function (home) {
    var by = {}, room = {}, all = ET.fittings(home), list;
    home.rooms.forEach(function (r) { var n = r.level || 0; (by[n] = by[n] || { level: n, name: '', rooms: {}, fits: [], pipes: [] }).rooms[r.id] = true; room[r.id] = by[n]; });
    all.forEach(function (f) { if (room[f.room]) room[f.room].fits.push(f); });
    (home.pipes || []).forEach(function (c) { var l = []; [c.a, c.b].forEach(function (id) { var f = ET.fittingById(home, id), x = f && room[f.room]; if (x && l.indexOf(x) < 0) l.push(x); }); l.forEach(function (x) { x.pipes.push(c); }); });
    list = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return a.level - b.level; }); if (list.length > 1) list.forEach(function (x) { x.name = levelName(x.level); }); return list;
  };

  // ---- A körök táblázata ----
  function num(v) { v = Number(v); return isFinite(v) && v > 0 ? v : null; }
  function fiText(p, c) {
    var d = c.dev, f = ET.rcdOf(p, d), q; if (c.night) return (q = ET.nightDevices(p).filter(function (x) { return x.type === 'fi'; })[0]) ? 'a kis elosztó FI-je, ' + ET.typeOf(q).label(q.params).t : null; if (d.type === 'kombi' || f || ET.feedOf(p, d)) return ET.protectionText(p, d);
    q = ET.find(p, d.circuit.rcd); return q ? ET.rcdName(p, q.dev, d) + ', nincs bekötve' : d.circuit.rcd === 'none' ? 'FI nélkül, nincs bekötve' : null;
  }
  /* Minden kör egyszer, a szekrényéi, utánuk a kis elosztóéi: [{ id, no, name, type, breaker, fi, phase, cable, cores, cs, length: m, power: kW, vdrop: %, night }]; ami nem ismert, az null.
     A hossz a kör adata; ha az üres, a rajzból számolt (ET.circuitRun) */
  ET.docRings = function (p, R) {
    R = R || (p.home ? ET.homeCircuits(p) : null);
    return ET.homeRings(p).map(function (c) {
      var d = c.dev, q = d.circuit, three = ET.is3P(d), len = num(q.length) || (R ? ET.circuitRun(p, d.id, R) : null), was = len === num(q.length) ? d : Object.assign({}, d, { circuit: Object.assign({}, q, { length: len }) });
      return { id: d.id, no: c.no, name: q.name || '', type: (ET.CIRCUIT_TYPES[q.ctype] || {}).name || null, breaker: (three ? '3P ' : '') + d.params.char + d.params.In + ' A', fi: fiText(p, c), phase: three ? 'L1, L2, L3' : p.meta.supply === '3F' ? q.phase || null : 'L',
        cable: q.cable || null, cores: three ? 5 : 3, cs: num(q.cs), length: len || null, power: num(q.power), vdrop: ET.vdrop(was), night: !!c.night };
    });
  };

  // ---- Nyitott hiányok ----
  /* [{ title, items: [{ level: 'error' | 'warn' | 'tip', title, text }] }], csak ahol van tétel. b: az ET.bom eredménye, todos: a Lakás fül teendői (js/home-ui.js), a kör nélküli és el nem ért
     szerelvények nélkül, mert azokat itt névvel sorolja */
  ET.docLacks = function (p, settings, b, todos, R) {
    var L = ET.homeLacks(p, R), out = [], made = ET.madeWires(p), open = ET.circuits(p).filter(function (c) { return !ET.fiSettled(p, c.dev); }), list, D, q;
    function put(title, l) { if (l.length) out.push({ title: title, items: l }); }
    function warn(title, text) { return { level: 'warn', title: title, text: text }; }
    list = L.board ? [] : [warn('Elosztó', 'Nincs elosztó a rajzon.')];
    L.list.forEach(function (x) { list.push(warn(x.name + (x.where ? ', ' + x.where : ''), [x.off ? 'nincs köre' : '', x.far ? 'nem ér el ' + (x.night ? 'a kis elosztóig' : 'az elosztóig') : ''].filter(Boolean).join(', ') + '.')); });
    put('Alaprajz és nyomvonal', list.concat((todos || []).map(function (x) { return { level: x.level, title: x.title, text: x.text }; })));
    list = []; if (!ET.circuits(p).length) list.push(warn('Szekrény', 'Nincs még kör a szekrényben.'));
    if (open.length) list.push(warn('FI-védelem', open.map(function (c) { return c.no + '.'; }).join(', ') + ' kör: nem dőlt el, melyik FI alá kerül.'));
    if (ET.boardBare(p)) list.push(warn('Belső bekötés', 'A szekrény belső bekötése még nem készült el.'));
    else if (made.n) { // amit a program sem tudna bekötni, az okával; ugyanaz, mint az elfogadás előtti átnézőlapon (ET.boardReview)
      q = ET.wireBoard(ET.util.clone(p), {}); q.lacks.forEach(function (x) { if (!/nem dőlt el, melyik FI/.test(x.text)) list.push(warn('Belső bekötés', x.text)); });
    }
    if (made.noCs) list.push(warn('Belső bekötés', made.noCs + ' vezetéknél a keresztmetszet nincs megadva.'));
    [['length', 'hossza'], ['cs', 'keresztmetszete'], ['power', 'teljesítménye']].forEach(function (k) { q = ET.docRings(p, R).filter(function (c) { return c[k[0]] === null; }); if (q.length) list.push(warn('Körök adatai', q.map(function (c) { return c.no + '.'; }).join(', ') + ' kör: a kör ' + k[1] + ' nincs megadva.')); });
    D = ET.boardDiff(p, settings, R); if (D.n || D.conflicts.length) list.push(warn('Eltérés az alaprajztól', [[D.fresh, 'új'], [D.gone, 'törölt'], [D.changed, 'módosult'], [D.conflicts, 'ütköző']].filter(function (x) { return x[0].length; }).map(function (x) { return x[0].length + ' ' + x[1]; }).join(', ') + ' kör: a rajz az elosztó elfogadása óta változott.'));
    put('Elosztószekrény', list); put('Anyagjegyzék', (b.lacks || []).map(function (x) { return warn('Hiányzik a jegyzékből', x); })); return out;
  };

  // ---- Összeállítás ----
  // A fedlap sorai: csak ami a tervben ki van töltve
  function cover(p) {
    var m = p.meta, c = p.cabinet;
    return [['Megrendelő', m.customer], ['Cím', m.address], ['Dátum', m.date], ['Betáp', (m.supply === '3F' ? '3 fázis, 3×' : '1 fázis, ') + m.mainFuse + ' A, ' + (m.earthing === 'PEN' ? 'PEN' : 'N + PE')], ['Szekrény', ET.allDevices(p).length ? ET.cabinetName(c) : ''], ['Megjegyzés', m.note]].filter(function (x) { return x[1] !== undefined && x[1] !== null && String(x[1]).trim() !== ''; });
  }
  /* o: { off: [kikapcsolt rész], todos: ld. ET.docLacks, R, bom: ha már megvan }
     { name: a terv neve, claim, all: [{ id, name, on, empty: miért nincs tartalma vagy null }] minden rész, parts: ugyanezek a bekapcsoltakból, a sorszámukkal (no) és az adataikkal (data) }
     data: fedlap { rows, company }, alaprajz és nyomvonal { levels }, korok { rows, fis }, anyag: az ET.bom, ellenorzes { groups, issues } */
  ET.fullDoc = function (p, settings, o) {
    o = o || {}; var home = p.home, R = o.R || ET.homeCircuits(p), b = o.bom || ET.bom(p, settings), off = o.off || [], levels = ET.docLevels(home), rings = ET.docRings(p, R), out = { name: ET.docName(p), claim: ET.DOC_CLAIM, all: [], parts: [] }, n = 0;
    var why = {
      alaprajz: home.rooms.some(function (r) { return r.walls.length; }) ? null : 'a szobáknak még nincs felvett fala.', nyomvonal: (home.pipes || []).length ? null : 'még nincs cső a rajzon.', korok: rings.length ? null : 'még nincs áramkör a tervben.',
      egyvonalas: ET.circuits(p).length ? null : 'még nincs kör a szekrényben.', szekreny: ET.allDevices(p).length ? null : 'a szekrény még üres.', kotes: (p.wires || []).length || (p.bars || []).length ? null : 'a szekrény belső bekötése még nem készült el.', anyag: b.items.length || b.labor.length ? null : 'még nincs tétele.'
    };
    var data = {
      fedlap: function () { return { rows: cover(p), company: settings.company && settings.company.name ? settings.company : null }; },
      alaprajz: function () { return { levels: levels }; }, nyomvonal: function () { return { levels: levels.filter(function (l) { return l.pipes.length; }) }; },
      korok: function () { return { rows: rings, fis: ET.rcds(p) }; }, anyag: function () { return b; }, ellenorzes: function () { return { groups: ET.docLacks(p, settings, b, o.todos, R), issues: ET.analyze(p, settings).issues }; }
    };
    ET.DOC_PARTS.forEach(function (x) {
      var q = { id: x.id, name: x.name, on: off.indexOf(x.id) < 0, empty: why[x.id] || null }; out.all.push(q); if (q.on) out.parts.push({ id: q.id, name: q.name, no: ++n, empty: q.empty, data: !q.empty && data[q.id] ? data[q.id]() : null });
    }); return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
