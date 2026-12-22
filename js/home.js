/* Lakástervező – a lakás adatmodellje. Nincs benne képernyőkezelés, ezért külön is tesztelhető (tests/home.test.js).

   p.home = { rooms: [szoba] }   – csak akkor van a tervben, ha a felhasználó vett fel lakást
   szoba  = { id, name, height: belmagasság, level: szint (0 = földszint), walls: [fal], openings: [nyílás] }
   fal    = { id, len: hossz, turn: a fal végén lévő sarok iránya, 'jobb' vagy 'bal' }
            A falak abban a sorrendben állnak, ahogy a szobából a falakra nézve balról jobbra körbeérünk (felülről nézve az
            óramutató járása szerint). A fal bal sarka így mindig az eleje; a szoba szokásos sarka 'jobb', a beugró sarok 'bal'.
   nyílás = { id, type: az ET.OPENINGS egyike, wall: a fal azonosítója, left: a fal bal sarkától a nyílás bal széléig, width, height,
              sill: parapetmagasság (csak ablaknál) }

   Minden méret egész milliméter. null = még nem ismert: a program nem talál ki helyette értéket, a hiányt a képernyő jelzi.
   A nyílás a fal azonosítójára hivatkozik, nem a sorszámára, így fal beszúrásakor és törlésekor is a helyén marad.
   Ami ezekből kiszámolható (falak helye, terület), az nem tárolódik. */
(function (root) {
  'use strict';
  var ET = root.ET, uid = ET.util.uid;

  function isObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function objects(list) { return Array.isArray(list) ? list.filter(isObj) : []; }
  function text(v) { return typeof v === 'string' || typeof v === 'number' ? String(v) : ''; }
  // Egész szám, legalább min; ami nem egyértelműen szám (például „4 m”), az null
  function whole(v, min) {
    if (typeof v === 'string' && /^\s*-?\d+([.,]\d+)?\s*$/.test(v)) v = Number(v.replace(',', '.'));
    if (typeof v !== 'number') return null;
    v = Math.round(v) || 0; // a -0 is 0
    return Number.isSafeInteger(v) && v >= min ? v : null;
  }

  // Az alábbiak helyben javítanak. Az ismeretlen mezők megmaradnak, hogy egy újabb változat adata se vesszen el.
  // ids: a lakásban már foglalt azonosítók; hiányzó vagy ismétlődő helyett új készül
  function fixId(o, ids) {
    var id = text(o.id);
    while (!id || ids[id]) id = uid();
    ids[id] = true; o.id = id;
  }
  function fixWall(w, ids) {
    fixId(w, ids);
    w.len = whole(w.len, 1);
    if (w.turn !== 'jobb' && w.turn !== 'bal') w.turn = null;
  }
  // walls: { a fal azonosítója a fájlban: a mostani azonosítója }
  function fixOpening(o, ids, walls) {
    fixId(o, ids);
    if (!Object.prototype.hasOwnProperty.call(ET.OPENINGS, o.type)) o.type = null;
    o.wall = walls[text(o.wall)] || null;
    o.left = whole(o.left, 0); o.width = whole(o.width, 1); o.height = whole(o.height, 1);
    if (o.type && ET.OPENINGS[o.type].sill) o.sill = whole(o.sill, 0);
  }
  function fixRoom(r, ids) {
    var walls = Object.create(null);
    fixId(r, ids);
    r.name = text(r.name); r.height = whole(r.height, 1);
    r.level = whole(r.level, -Infinity) || 0; // egyelőre egy szint van
    // a hibás fal helye megmarad, ismeretlen hosszal: kihagyva a többi fal hamis alakot adna
    r.walls = (Array.isArray(r.walls) ? r.walls : []).map(function (w) {
      var was; w = isObj(w) ? w : {}; was = text(w.id); fixWall(w, ids);
      if (was && !walls[was]) walls[was] = w.id;
      return w;
    });
    r.openings = objects(r.openings); r.openings.forEach(function (o) { fixOpening(o, ids, walls); });
  }

  // A terv megnyitásakor (ET.normalize): a hibás vagy hiányos lakás is használható alakba kerül, a jó változatlan marad.
  // Ha nincs lakás a tervben, nem hoz létre.
  ET.fixHome = function (p) {
    if (p.home === undefined) return;
    if (!isObj(p.home)) { delete p.home; return; }
    var ids = Object.create(null);
    p.home.rooms = objects(p.home.rooms); p.home.rooms.forEach(function (r) { fixRoom(r, ids); });
  };

  // Új szoba és új nyílás a megadott adatokból; ami nincs megadva, az null. room: ahová a nyílás kerül
  ET.newRoom = function (data) { var r = ET.util.clone(data || {}); fixRoom(r, Object.create(null)); return r; };
  ET.newOpening = function (room, data) {
    var o = ET.util.clone(data), walls = Object.create(null); room.walls.forEach(function (w) { walls[w.id] = w.id; });
    fixOpening(o, Object.create(null), walls); return o;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
