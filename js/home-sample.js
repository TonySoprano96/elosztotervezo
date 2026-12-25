/* Lakástervező – kész alaprajzok új tervhez, képernyő nélkül (tests/home.test.js). Szilveszter kérése (2026-12-25): legyen egy kész ház, amibe csak a villanyt kell berajzolni.
   Az ET.HOUSES elemei a kezdőlapon választhatók: { id, name, desc, home: új lakás minden hívásra }. Falak, ajtók, ablakok vannak benne, szerelvény, cső és kör nincs.
   full: ugyanez berendezve (Szilveszter, 2026-12-25: ne kelljen mindig berajzolni): elosztó, lámpák, kapcsolók az ajtótól 30 cm-re, alattuk dugalj, a szobákban dugaljak, kapcsoló–lámpa párok; cső és kör ebben sincs.
   A méretek egy kitalált mintaházéi, nem szakmai értékek: a rajzon minden átírható. */
(function (root) {
  'use strict';
  var ET = root.ET, WALL = 100, HIGH = 2700, uid = ET.util.uid;

  // Téglalap szoba az alaprajzon elfoglalt helyéből, mm
  function room(name, x, y, w, h) { return { id: uid(), name: name, height: HIGH, level: 0, at: { x: x, y: y, rot: 0 }, walls: [w, h, w, h].map(function (len) { return { id: uid(), len: len, turn: 'jobb' }; }), openings: [] }; }
  /* Nyílás a szoba falán: 0 felső, 1 jobb, 2 alsó, 3 bal; from: a kezdete az alaprajzon x vagy y szerint, a kisebb szélén. hinge, swing: ebből a szobából nézve */
  function hole(r, side, from, o) {
    var len = r.walls[side].len, at = from - (side % 2 ? r.at.y : r.at.x); o = Object.assign({ id: uid(), wall: r.walls[side].id, left: side < 2 ? at : len - at - o.width }, o); r.openings.push(o); return o;
  }
  function pane(r, side, from, width, height, sill) { hole(r, side, from, { type: 'ablak', width: width, height: height, sill: sill }); }
  // Két szoba közös ajtaja vagy átjárója; a másik szoba a fal túloldalán van
  function door(home, r, side, other, from, width, hinge, swing) {
    var type = hinge ? 'ajto' : 'atjaro', a = hole(r, side, from, Object.assign({ type: type, width: width, height: 2100 }, hinge ? { hinge: hinge, swing: swing } : {})), b = hole(other, (side + 2) % 4, from, { type: type, width: width, height: 2100 }); ET.linkDoors(home, a.id, b.id).thick = WALL;
  }

  function house4() {
    var living = room('Nappali', 0, 0, 5600, 5400), bed = room('Háló', 5700, 0, 3200, 3900), kid = room('Szoba 1', 9000, 0, 3200, 3900), way = room('Közlekedő', 5700, 4000, 6500, 1400),
      kitchen = room('Konyha', 0, 5500, 3600, 3700), hall = room('Előszoba', 3700, 5500, 1900, 3700), wc = room('WC', 5700, 5500, 1000, 1700), store = room('Kamra', 5700, 7300, 1000, 1900), bath = room('Fürdő', 6800, 5500, 2300, 3700), guest = room('Szoba 2', 9200, 5500, 3000, 3700),
      home = { rooms: [living, kitchen, hall, way, bed, kid, guest, bath, wc, store], links: [], thick: WALL };
    hole(hall, 2, 4200, { type: 'ajto', width: 1000, height: 2100, hinge: 'jobb', swing: 'be' });
    door(home, living, 2, hall, 3800, 900, 'jobb', 'ki'); door(home, living, 2, kitchen, 1000, 1400); door(home, living, 1, way, 4250, 900, 'jobb', 'be'); door(home, kitchen, 1, hall, 7000, 900, 'bal', 'be'); door(home, store, 3, hall, 7800, 750, 'bal', 'be');
    door(home, bed, 2, way, 6000, 900, 'jobb', 'be'); door(home, kid, 2, way, 9300, 900, 'jobb', 'be'); door(home, guest, 0, way, 9500, 900, 'bal', 'be'); door(home, bath, 0, way, 7100, 750, 'bal', 'be'); door(home, wc, 0, way, 5850, 750, 'bal', 'ki');
    pane(living, 0, 1600, 2400, 1500, 900); pane(living, 3, 1700, 1800, 1500, 900); pane(kitchen, 3, 6700, 1500, 1200, 1100); pane(bed, 0, 6550, 1500, 1500, 900); pane(kid, 0, 9850, 1500, 1500, 900); pane(guest, 1, 6600, 1500, 1500, 900); pane(bath, 2, 7650, 600, 600, 1600);
    return home;
  }
  // A szerelvényekkel együtt. A helyük kitalált, a magasságuk a program alapmagassága
  function full4() {
    var home = house4(), n = 0; home.fittings = []; function by(name) { return home.rooms.filter(function (r) { return r.name === name; })[0]; }
    function put(kind, r, o) { var f = ET.newFitting(home, Object.assign({ kind: kind, room: r.id }, o)); home.fittings.push(f); return f; } function wall(kind, name, side, at, count) { var r = by(name); put(kind, r, Object.assign({ on: 'fal', wall: r.walls[side].id, at: at }, count > 1 ? { count: count } : {})); }
    wall('eloszto', 'Előszoba', 1, 1000);
    home.rooms.forEach(function (r) {
      var box = ET.roomCore(ET.roomShape(r)), pair = ++n, spot; put('lampa', r, { on: 'mennyezet', x: Math.round(box.x + box.w / 2), y: Math.round(box.y + box.h / 2) }).pair = pair;
      // az első ajtó mellé, ahol elfér, előbb a zár felőli oldalra; a WC-ben nem fér el az ajtó mellett, ott az oldalfalra
      r.openings.filter(function (q) { return q.type === 'ajto'; }).some(function (o) {
        return (o.hinge === 'jobb' ? [o.left - 300, o.left + o.width + 300] : [o.left + o.width + 300, o.left - 300]).some(function (v) {
          var f = ET.newFitting(home, { kind: 'kapcsolo', room: r.id, on: 'fal', wall: o.wall, at: v }), len = r.walls.filter(function (w) { return w.id === o.wall; })[0].len; if (v < 40 || v > len - 40 || ET.fittingIssues(home, f).length) return false; spot = { wall: o.wall, at: v }; return true;
        });
      });
      spot = spot || { wall: r.walls[3].id, at: r.walls[3].len - 500 }; put('kapcsolo', r, { on: 'fal', wall: spot.wall, at: spot.at }).pair = pair;
    });
    ET.addUnder(home, null);
    [['Nappali', 0, 600], ['Nappali', 3, 600], ['Nappali', 3, 4800], ['Háló', 1, 1900], ['Háló', 3, 1900], ['Szoba 1', 1, 1900], ['Szoba 1', 3, 1900], ['Szoba 2', 1, 600], ['Szoba 2', 3, 1800], ['Konyha', 3, 500], ['Konyha', 2, 1800], ['Fürdő', 1, 1800]].forEach(function (q) { wall('dugalj', q[0], q[1], q[2], q[0] === 'Fürdő' ? 1 : 3); });
    return home;
  }
  ET.HOUSES = [{ id: 'haz4', name: '4 szobás ház', desc: 'nagy nappali, 3 szoba, konyha, fürdő, WC · csak a villany hiányzik', home: house4, full: full4, fullName: '4 szobás ház, villannyal', fullDesc: 'lámpák, kapcsolók, dugaljak, elosztó a helyén, rögtön csövezhető' }];
})(typeof globalThis !== 'undefined' ? globalThis : this);
