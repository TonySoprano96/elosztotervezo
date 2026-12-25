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
  var TOGETHER = 50; // mm: ekkora eltérésig számít a kapcsoló és a dugalj egy függőlegesnek; nem szakmai érték
  // Ami az f szerelvénnyel egyben mozog: ugyanabban a függőlegesben a kapcsolók és a dugaljak, ha mindkettőből van. Üres, ha nincs párja
  ET.matesOf = function (home, f) {
    function part(x) { return x.kind === 'dugalj' || isSwitch(x); } if (!f || !part(f) || f.on !== 'fal' || !f.wall || typeof f.at !== 'number') return [];
    var l = ET.fittings(home).filter(function (x) { return x.id !== f.id && part(x) && x.on === 'fal' && x.wall === f.wall && x.room === f.room && typeof x.at === 'number' && Math.abs(x.at - f.at) <= TOGETHER; }), all = l.concat(f);
    return all.some(isSwitch) && all.some(function (x) { return x.kind === 'dugalj'; }) ? l : [];
  };
  // Az ajtótól mért hely a kapcsolóé: a dugaljat fogva a vele mozgó kapcsoló, különben maga az f
  ET.switchOf = function (home, f) { return isSwitch(f) ? f : ET.matesOf(home, f).filter(isSwitch)[0] || f; };
  /* Mint az ET.moveFitting, de a párja is vele megy, másik falra és szobába is; a magassága mindnek a sajátja marad, a köztük lévő cső függőleges marad.
     Mennyezetre a pár nem megy vele. Akkor is együtt maradnak, ha az új hely hibás (például ajtónyílás): azt a program jelzi */
  ET.moveSet = function (home, id, to, lay) {
    var f = ET.fittingById(home, id), was = f && Object.assign({}, f), mates = ET.matesOf(home, f), ids = mates.map(function (x) { return x.id; }).concat(id), inner, room, len, by;
    inner = !mates.length ? [] : (home.pipes || []).filter(function (c) { return ids.indexOf(c.a) >= 0 && ids.indexOf(c.b) >= 0 && c.runs.every(function (r) { return r.on === 'fal' && r.pts.every(function (q) { return q.wall === was.wall && Math.abs(q.at - was.at) <= TOGETHER; }); }); }).map(function (c) { return { c: c, runs: ET.util.clone(c.runs) }; });
    if (!ET.moveFitting(home, id, to, lay)) return false; if (!mates.length || f.on !== 'fal' || typeof f.at !== 'number' || f.wall === was.wall && f.at === was.at) return true;
    room = home.rooms.filter(function (r) { return r.id === f.room; })[0]; len = (room && room.walls.filter(function (w) { return w.id === f.wall; })[0] || {}).len; by = f.at - was.at;
    function at(v) { v += by; return v < 0 || typeof len === 'number' && v > len ? f.at : v; }
    mates.forEach(function (x) { ET.moveFitting(home, x.id, { room: f.room, on: 'fal', wall: f.wall, at: at(x.at) }, lay); });
    inner.forEach(function (x) { x.runs.forEach(function (r) { r.pts.forEach(function (q) { q.room = f.room; q.wall = f.wall; q.at = at(q.at); }); }); x.c.runs = x.runs; });
    return true;
  };

  // ---- Kapcsoló az ajtótól adott távolságra (Szilveszter, 2026-12-24: 30 centire); a nyílás szélétől a doboz közepéig, a Beállításokban átírható ----
  ET.DOOR_REACH = 800; // mm: letételnél és húzásnál az ajtó szélétől ennyin belül a kapcsoló beáll a megadott távolságra; távolabb szabadon tehető. Nem szakmai érték
  var HALF = 40; // mm: egy szerelvénydoboz fele, ennél közelebb a sarokhoz nem áll be
  /* Az f kapcsoló helye a falán, dist mm-re a hozzá közelebbi ajtószéltől, vagy null: nincs ajtó reach mm-en belül, vagy ott nem fér el (sarok, másik nyílás).
     across: ha azon az oldalon nem fér el, vagy már áll ott másik kapcsoló, az ajtó másik oldala is jó (letételnél és húzásnál). except: ezek a szerelvények nem foglalnak helyet */
  ET.doorSpot = function (home, f, dist, reach, across, except) {
    var room = home.rooms.filter(function (r) { return r.id === f.room; })[0], l = [], len; if (!room || !dist || !isSwitch(f) || f.on !== 'fal' || typeof f.at !== 'number') return null;
    len = room.walls.filter(function (w) { return w.id === f.wall; })[0].len;
    room.openings.forEach(function (o) {
      if (o.wall !== f.wall || o.type !== 'ajto' && o.type !== 'atjaro' || typeof o.left !== 'number' || !o.width) return;
      var e = [[o.left, -1], [o.left + o.width, 1]].map(function (q) { return { d: Math.abs(f.at - q[0]), at: q[0] + q[1] * dist }; }); if (Math.min(e[0].d, e[1].d) > reach) return;
      e.forEach(function (q) { if (across || q.d <= reach) l.push(q); });
    });
    l.sort(function (a, b) { return a.d - b.d; }); if (!across) l = l.slice(0, 1);
    l = l.filter(function (q) {
      if (q.at < HALF || typeof len === 'number' && q.at > len - HALF || ET.fittingIssues(home, Object.assign({}, f, { at: q.at })).some(function (e) { return e.level === 'error'; })) return false;
      return !across || !ET.fittings(home).some(function (x) { return x.id !== f.id && (except || []).indexOf(x.id) < 0 && isSwitch(x) && x.room === f.room && x.wall === f.wall && typeof x.at === 'number' && Math.abs(x.at - q.at) < 2 * HALF && !(f.height && x.height && Math.abs(x.height - f.height) >= 2 * HALF); });
    });
    return l.length ? l[0].at : null;
  };
  // Minden ajtó melletti kapcsoló a helyére kerül, a párjával együtt; amelyikhez már megy cső, az marad. A mozgatottak azonosítói. pair: a dugalja is megy vele
  ET.doorSwitches = function (home, rooms, dist, reach, pair) {
    var done = {}; return ET.fittings(home).filter(function (f) {
      if (!isSwitch(f) || done[f.id] || rooms && rooms.indexOf(f.room) < 0) return false; var at = ET.doorSpot(home, f, dist, reach), mates = ET.matesOf(home, f), l = mates.concat(f); if (at === null || at === f.at) return false;
      if ((home.pipes || []).some(function (c) { return l.some(function (x) { return c.a === x.id || c.b === x.id; }); })) return false;
      if (ET.fittings(home).some(function (x) { return x.id !== f.id && mates.indexOf(x) < 0 && x.room === f.room && x.wall === f.wall && typeof x.at === 'number' && Math.abs(x.at - at) < 80 && Math.abs((x.height || 0) - (f.height || 0)) < 80; })) return false; // ott már van valami
      if (pair) mates.forEach(function (x) { done[x.id] = true; }); return pair ? ET.moveSet(home, f.id, { at: at }) : ET.moveFitting(home, f.id, { at: at });
    }).map(function (f) { return f.id; });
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
