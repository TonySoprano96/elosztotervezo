/* Lakástervező – egy beírt méret átvétele a többi ugyanolyan elemre, képernyő nélkül (tests/home.test.js). A lapok: js/home-ui.js (sameRow, sameOff).

   Szilveszter kérése (2026-12-24): amit egy ablaknál, ajtónál vagy a belmagasságnál megad, az a többire is menjen át, ne kelljen egyenként beírni.
   Az veszi át, amelyiknél még nincs megadva, vagy eddig ugyanannyi volt, mint a most átírtnál; amit külön másra állítottak, az marad.
   Átmegy: a belmagasság, az ablak, ajtó, átjáró magassága és az ablak parapetje. A szélesség és az ajtó nyitása csak oda, ahol hiányzik. A hely (bal saroktól) soha.
   Ahová nem fér be (a szoba alacsonyabb, a falon nincs hely), oda nem kerül.
   Egy átvétel: { id, what: 'room' | 'op', key, was, now }; a listát az ET.sameBack fordítja vissza. */
(function (root) {
  'use strict';
  var ET = root.ET, FOLLOW = { height: 1, sill: 1 }, FILL = { width: 1, hinge: 1, swing: 1 };
  function known(v) { return v === undefined ? null : v; }
  function each(home, fn) { home.rooms.forEach(function (r) { r.openings.forEach(function (o) { fn(r, o); }); }); }

  // A szoba belmagassága was volt, most now
  ET.sameHeight = function (home, id, was, now) {
    return now === null ? [] : home.rooms.filter(function (r) { return r.id !== id && r.height !== now && (r.height === null || r.height === was); }).map(function (r) { var q = { id: r.id, what: 'room', key: 'height', was: r.height, now: now }; r.height = now; return q; });
  };
  // Az id nyílás key adata was volt, most now
  ET.sameOpening = function (home, id, key, was, now) {
    var out = [], me = null, twin = ET.twinOf(home, id), done = {}; now = known(now); was = known(was); if (now === null || !FOLLOW[key] && !FILL[key]) return out;
    each(home, function (r, o) { if (o.id === id) me = o; }); if (!me || !me.type || key === 'sill' && !ET.OPENINGS[me.type].sill || (key === 'hinge' || key === 'swing') && me.type !== 'ajto') return out; done[id] = true; if (twin) done[twin.opening.id] = true;
    each(home, function (r, o) {
      var v = known(o[key]), t; if (done[o.id] || o.type !== me.type || v === now || v !== null && !(FOLLOW[key] && v === was)) return;
      t = ET.twinOf(home, o.id); if (!fits(r, o, key, now) || t && !fits(t.room, t.opening, key, now)) return; done[o.id] = true; if (t) done[t.opening.id] = true;
      if (t && known(t.opening[key]) !== null && known(t.opening[key]) !== v) return; // a közös ajtó két oldala eltér: arról a felhasználó dönt
      if (key === 'sill') o.sill = now; else ET.setShared(home, o.id, key, now); out.push({ id: o.id, what: 'op', key: key, was: v, now: now });
    });
    if (home.sizes && home.sizes[me.type] && FOLLOW[key]) home.sizes[me.type][key] = now; return out;
  };
  function fits(r, o, key, now) {
    var x = ET.util.clone(o), had = {}; ET.openingIssues(r, o).forEach(function (e) { had[e.code] = 1; }); x[key] = now;
    return !ET.openingIssues(r, x).some(function (e) { return /^(lelog|utkozik|magas)$/.test(e.code) && !had[e.code]; });
  }
  // Vissza: amelyik azóta is az átvett értéken áll
  ET.sameBack = function (home, list) {
    var n = 0; list.forEach(function (q) {
      if (q.what === 'room') { home.rooms.forEach(function (r) { if (r.id === q.id && r.height === q.now) { r.height = q.was; n++; } }); return; }
      each(home, function (r, o) { if (o.id !== q.id || o[q.key] !== q.now) return; if (q.key === 'sill') o.sill = q.was; else ET.setShared(home, o.id, q.key, q.was); n++; });
    }); return n;
  };
  // Új nyílás (r szobában): a hiányzó magassága és parapetje a terv legutóbbi ugyanilyen nyílásáé, ha befér
  ET.sameFresh = function (home, r, o) {
    if (!o.type) return; ['height', 'sill'].forEach(function (key) {
      var v = null; if (key === 'sill' && !ET.OPENINGS[o.type].sill || known(o[key]) !== null) return;
      each(home, function (q, x) { if (x.id !== o.id && x.type === o.type && known(x[key]) !== null) v = x[key]; }); if (v !== null && fits(r, o, key, v)) o[key] = v;
    });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
