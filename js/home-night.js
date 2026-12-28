/* Lakástervező – olcsó (vezérelt) áram: a bojler külön kis elosztóról, a főelosztótól teljesen különállva, képernyő nélkül (tests/home.test.js).

   Szilveszter szabálya (2026-12-28): a bojlernél választható. Ha van olcsó áram, a bojler külön kis elosztót kap (főkapcsoló, túlfeszültség-levezető, FI-relé, kismegszakító), saját csővel;
   ha nincs, a főelosztóról megy. A kis elosztó betápja a mérőtől jön, az nincs a rajzon.
   p.home.night = [készülék] a kis elosztó készülékei, ugyanolyan alakban, mint a p.rows-ban; csak akkor van, ha van kis elosztó a rajzon ('kiselo' szerelvény) és rajta bojler. A bojler köre (f.circuit)
   ilyenkor az itteni kismegszakító. A készülékek a program szokásos alapértékeivel jönnek (ET.newDevice, Beállítások), a kis elosztó lapján átírhatók. */
(function (root) {
  'use strict';
  var ET = root.ET, KINDS = ['fokapcsolo', 'spd', 'fi', 'mcb'];
  var STEP = 150, NEAR = 400; // mm: ennyivel lépve keres helyet a főelosztó mellett, és ennyire marad más szerelvénytől; rajzi érték

  function devs(p) { return p && p.home && p.home.night || []; }
  function box(home) { return ET.fittings(home).filter(function (f) { return f.kind === 'kiselo'; })[0] || null; }
  ET.nightBox = box; ET.nightDevices = devs;
  ET.isBoard = function (f) { return f.kind === 'eloszto' || f.kind === 'kiselo'; };
  ET.isNight = function (p, id) { return !!id && devs(p).some(function (d) { return d.type === 'mcb' && d.id === id; }); };
  // A szekrény körei, utánuk a kis elosztóé; a sorszám folytatódik
  ET.homeRings = function (p) {
    var l = ET.circuits(p), n = l.length; devs(p).forEach(function (d) { if (d.type === 'mcb') l.push({ dev: d, no: ++n, night: true }); }); return l;
  };
  // Legalább ennyi modul széles kis doboz kell hozzá
  ET.nightModules = function (p) { return devs(p).reduce(function (s, d) { return s + ET.modulesOf(d); }, 0); };

  function dropPipesAt(home, id) { if (!home.pipes) return; home.pipes = home.pipes.filter(function (c) { return c.a !== id && c.b !== id; }); ET.dropPipes(home); }
  // Hely a főelosztó falán, a lehető legközelebb hozzá; ha ott nincs, a szoba többi falán. null: sehol
  function spot(home, board) {
    var r = home.rooms.filter(function (x) { return x.id === board.room; })[0], walls = r ? r.walls.filter(function (w) { return w.len; }) : [], out = null;
    walls.sort(function (a, b) { return (b.id === board.wall) - (a.id === board.wall); }).some(function (w) {
      var from = w.id === board.wall && board.at !== null ? board.at : w.len / 2, i, l = []; for (i = 0; i * STEP <= w.len; i++) l.push(from + i * STEP, from - i * STEP);
      return l.some(function (at) {
        at = Math.round(at); if (at < NEAR / 2 || at > w.len - NEAR / 2 || ET.fittings(home).some(function (f) { return f.room === r.id && f.wall === w.id && Math.abs(f.at - at) < NEAR; })) return false;
        var f = ET.newFitting(home, { kind: 'kiselo', room: r.id, on: 'fal', wall: w.id, at: at, height: board.height }); if (ET.fittingIssues(home, f).some(function (e) { return e.code !== 'magassag'; })) return false; out = f; return true;
      });
    }); return out;
  }

  /* A bojler olcsó áramra (on) vagy vissza a főelosztóra. { ok, why, made: új kis elosztó került a rajzra } */
  ET.setNight = function (p, id, on, settings) {
    var home = p.home, f = ET.fittingById(home, id), old, made = null, dev, board; if (!f || f.kind !== 'bojler' || ET.isNight(p, f.circuit) === on) return { ok: false };
    if (!on) { f.circuit = null; dropPipesAt(home, f.id); ET.keepNight(p); return { ok: true }; }
    if (!box(home)) {
      board = ET.boardOf(home); if (!board) return { ok: false, why: 'Előbb tedd le a főelosztót: a kis elosztó mellé kerül.' };
      made = spot(home, board); if (!made) return { ok: false, why: 'A főelosztó szobájában nincs hely a kis elosztónak.' }; home.fittings.push(made);
    }
    if (!home.night) home.night = KINDS.slice(0, 3).map(function (k) { return ET.newDevice(k, settings, '1F'); });
    old = f.circuit; f.circuit = null; dev = ET.hintCircuit(ET.newDevice('mcb', settings, '1F'), ET.circuitHint(p, id), settings); home.night.push(dev); f.circuit = dev.id;
    if (home.pipes) dropPipesAt(home, f.id);
    // a főelosztóban üresen maradt bojlerkör is megszűnik, ha nincs bekötve
    if (old && ET.find(p, old) && !ET.fittings(home).some(function (x) { return x.circuit === old; }) && !(p.wires || []).some(function (w) { return w.a.dev === old || w.b.dev === old; })) { if (ET.find(p, old).dev.circuit.name) dev.circuit.name = ET.find(p, old).dev.circuit.name; ET.removeDevice(p, old); }
    home.colors = home.colors || {}; return { ok: true, made: made };
  };
  /* Minden módosítás után: a bojler nélkül maradt kismegszakító megszűnik; az utolsóval, vagy ha a kis elosztót törölték, az egész olcsó áramú rész is */
  ET.keepNight = function (p) {
    var home = p.home, b; if (!home || !home.night && !box(home)) return; b = box(home);
    ET.fittings(home).forEach(function (f) { if (ET.isNight(p, f.circuit) && (!b || f.kind !== 'bojler')) f.circuit = null; });
    home.night = devs(p).filter(function (d) { return d.type !== 'mcb' || ET.fittings(home).some(function (f) { return f.circuit === d.id; }); });
    if (b && home.night.some(function (d) { return d.type === 'mcb'; })) return;
    delete home.night; if (b) { home.fittings = home.fittings.filter(function (f) { return f !== b; }); if (home.pipes) dropPipesAt(home, b.id); }
  };
  // Betöltéskor: a hibás tétel kimarad
  ET.fixNight = function (p) {
    var home = p.home, seen = {}; if (!home || home.night === undefined && !box(home)) return;
    home.night = (Array.isArray(home.night) ? home.night : []).filter(function (d) {
      if (!d || typeof d !== 'object' || KINDS.indexOf(d.type) < 0 || typeof d.id !== 'string' || !d.id || seen[d.id] || ET.find(p, d.id)) return false; seen[d.id] = true;
      d.params = Object.assign(ET.util.clone(ET.TYPES[d.type].defaults || {}), d.params || {});
      if (d.type === 'mcb') d.circuit = Object.assign({ name: '', ctype: 'bojler', phase: 'L1', cable: 'NYM-J', cs: 2.5, length: 0, power: 0, rcd: 'auto', ev6: false }, d.circuit || {}); return true;
    });
    ET.keepNight(p);
  };
  // Anyagjegyzék: a készülékek és a doboz neve
  ET.nightCase = function (p) { return devs(p).length ? 'Kis elosztódoboz az olcsó áramhoz, legalább ' + ET.nightModules(p) + ' modul' : null; };
})(typeof globalThis !== 'undefined' ? globalThis : this);
