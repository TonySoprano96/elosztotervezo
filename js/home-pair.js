/* Lakástervező – melyik kapcsoló melyik lámpát kapcsolja, képernyő nélkül (tests/home.test.js). A lap, a jelek és a párosítás a rajzon: js/home-pair-ui.js.
   Az összetartozó kapcsolók és lámpák pair mezője ugyanaz a szám; a képernyőn betű (1: A, 2: B). Egy párhoz akárhány kapcsoló és lámpa tartozhat, egy szerelvény egyhez.
   A párosítás a körtől független: egy kör több párt is ellát. */
(function (root) {
  'use strict';
  var ET = root.ET;

  function isSwitch(f) { return ET.FITTINGS[f.kind].tool === 'kapcsolo'; }
  ET.isSwitch = isSwitch;
  ET.pairable = function (f) { return f.kind === 'lampa' || isSwitch(f); };
  ET.pairLetter = function (n) { var s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  // ---- Dugalj a kapcsoló alatt (Szilveszter alapterve, 2026-12-24: mindegyik kapcsoló alá megy egy konnektor, egy függőlegesben) ----
  var BESIDE = 150; // ennél közelebbi dugalj már a kapcsoló alattinak számít, másikat nem tesz mellé; nem szakmai érték
  /* Az f kapcsoló alá való új dugalj, vagy null; még nincs a tervben. Nem kell, ha már van ott, és nem készül, ha nem ismert a helye, nem fér oda (ablak, alacsony kapcsoló),
     vagy a kapcsoló fürdőben van: ott a dugalj helyét a felhasználó dönti el. why: { bath: true } vagy { fit: true }, ha emiatt maradt el */
  ET.socketUnder = function (home, f, why) {
    var room = home.rooms.filter(function (r) { return r.id === f.room; })[0], q; why = why || {}; if (!room || !isSwitch(f) || f.on !== 'fal' || !f.wall || typeof f.at !== 'number') return null;
    if (ET.fittings(home).some(function (x) { return x.kind === 'dugalj' && x.wall === f.wall && x.room === f.room && typeof x.at === 'number' && Math.abs(x.at - f.at) < BESIDE; })) return null;
    if (ET.isBath(room)) { why.bath = true; return null; }
    q = ET.newFitting(home, { kind: 'dugalj', room: f.room, on: 'fal', wall: f.wall, at: f.at }); if (!q || f.height !== null && q.height >= f.height || ET.fittingIssues(home, q).length) { why.fit = true; return null; } return q;
  };
  // Minden kapcsoló alá, a megadott szobákban (null: mind). { made: az új dugaljak azonosítói, bath, fit: kapcsolók, amelyek alá emiatt nem került }
  ET.addUnder = function (home, rooms) {
    var out = { made: [], bath: [], fit: [] }; ET.fittings(home).filter(function (f) { return isSwitch(f) && (!rooms || rooms.indexOf(f.room) >= 0); }).forEach(function (f) {
      var why = {}, q = ET.socketUnder(home, f, why); if (q) { home.fittings.push(q); out.made.push(q.id); } else if (why.bath) out.bath.push(f); else if (why.fit) out.fit.push(f);
    }); return out;
  };
  // A kapcsoló (was: a régi adatai) elmozdult: a pontosan alatta lévő dugalj ugyanazon a falon vele megy, ha ott is jó helyen van
  ET.moveUnder = function (home, was, id) {
    var f = ET.fittingById(home, id); if (!f || !isSwitch(f) || was.on !== 'fal' || f.on !== 'fal' || f.wall !== was.wall || f.room !== was.room || f.at === was.at) return 0;
    if (ET.fittings(home).some(function (x) { return x.id !== id && isSwitch(x) && x.wall === was.wall && x.at === was.at; })) return 0; // másik kapcsoló alatt is ott van
    return ET.fittings(home).filter(function (x) { return x.kind === 'dugalj' && x.room === was.room && x.wall === was.wall && x.at === was.at && !ET.fittingIssues(home, Object.assign({}, x, { at: f.at })).some(function (e) { return e.level === 'error'; }); }).filter(function (x) { return ET.moveFitting(home, x.id, { at: f.at }); }).length;
  };

  // Melyik szobához tartozik a villanyszerelésben: a kapcsoló a lámpája szobájához, ha a saját szobájában nincs lámpája (például a fürdő kapcsolója az előszobában)
  ET.loadRoom = function (home, f) {
    if (!f.pair || !isSwitch(f)) return f.room; var l = ET.fittings(home).filter(function (x) { return x.kind === 'lampa' && x.pair === f.pair; });
    return !l.length || l.some(function (x) { return x.room === f.room; }) ? f.room : l[0].room;
  };
  // [{ n, letter, switches, lamps: szerelvények }] betűrendben
  ET.pairs = function (home) {
    var by = {}; ET.fittings(home).forEach(function (f) { if (!f.pair || !ET.pairable(f)) return; var q = by[f.pair] = by[f.pair] || { n: f.pair, letter: ET.pairLetter(f.pair), switches: [], lamps: [] }; (isSwitch(f) ? q.switches : q.lamps).push(f); });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return a.n - b.n; });
  };
  ET.nextPair = function (home) { var n = 1, used = ET.pairs(home).map(function (q) { return q.n; }); while (used.indexOf(n) >= 0) n++; return n; };
  // n: a pár száma, vagy null: kikerül belőle. Hány szerelvény változott
  ET.setPair = function (home, ids, n) {
    return ET.fittings(home).filter(function (f) { if (ids.indexOf(f.id) < 0 || !ET.pairable(f) || (f.pair || null) === n) return false; if (n) f.pair = n; else delete f.pair; return true; }).length;
  };
  /* A még pár nélküli kapcsolók és lámpák szobánként. sure: egyértelmű, mert egyetlen kapcsoló van, vagy mind váltó- és keresztkapcsoló, tehát ugyanazt kapcsolják.
     join: a szoba egyetlen meglévő párja, ha csak lámpa maradt ki. [{ room, switches, lamps, sure, join }] */
  ET.pairGaps = function (home, rooms) {
    return home.rooms.filter(function (r) { return !rooms || rooms.indexOf(r.id) >= 0; }).map(function (r) {
      var l = ET.fittings(home).filter(function (f) { return f.room === r.id && ET.pairable(f); }), free = l.filter(function (f) { return !f.pair; }), sw = free.filter(isSwitch), had = l.reduce(function (o, f) { if (f.pair && o.indexOf(f.pair) < 0) o.push(f.pair); return o; }, []);
      return { room: r.id, switches: sw, lamps: free.filter(function (f) { return !isSwitch(f); }), join: !sw.length && had.length === 1 ? had[0] : null, sure: sw.length === 1 || sw.length > 1 && sw.every(function (f) { return f.kind === 'valto' || f.kind === 'kereszt'; }) };
    }).filter(function (g) { return g.lamps.length && (g.switches.length || g.join); });
  };
  // Az egyértelműek párosítása. { n: hány szerelvény kapott betűt, open: ahol a felhasználónak kell megmondania }
  ET.autoPair = function (home, rooms) {
    var out = { n: 0, open: [] }; ET.pairGaps(home, rooms).forEach(function (g) {
      if (!g.join && !g.sure) { out.open.push(g); return; } out.n += ET.setPair(home, g.switches.concat(g.lamps).map(function (f) { return f.id; }), g.join || ET.nextPair(home));
    }); return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
