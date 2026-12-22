/* Lakástervező – a lakás adatmodellje és a szobák mértana. Nincs benne képernyőkezelés, ezért külön is tesztelhető (tests/home.test.js).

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

  // ---- A szoba mértana ----

  // Téglalap szoba falai; az 1. fal a length hosszú
  ET.rectWalls = function (length, width) {
    return [length, width, length, width].map(function (len) { return { len: len, turn: 'jobb' }; });
  };

  // A négy irány az óramutató járása szerint; jobbra fordulva a következő jön
  var DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  function vec(i) { return { x: DIRS[i % 4][0], y: DIRS[i % 4][1] }; }
  function the(n) { return (n === 1 || n === 5 || (n >= 50 && n < 60) ? 'az ' : 'a ') + n + '.'; }
  // „a 2. és a 4. fal”
  function wallList(numbers) {
    var names = numbers.map(the), last = names.pop();
    return (names.length ? names.join(', ') + ' és ' : '') + last + ' fal';
  }
  function centi(mm) { return String(mm / 10).replace('.', ',') + ' cm'; }

  // Egy irány záró hibája szövegben. axis: 'x' = az 1. fallal párhuzamos, 'y' = rá merőleges
  function gapText(walls, axis, diff) {
    var longer = [], shorter = [];
    walls.forEach(function (w, i) { if (w.dir[axis]) (w.dir[axis] * diff > 0 ? longer : shorter).push(i + 1); });
    return ' Az 1. ' + (axis === 'x' ? 'fallal párhuzamosan ' : 'falra merőlegesen ') + centi(Math.abs(diff)) + ' az eltérés: ' +
      wallList(longer) + (longer.length > 1 ? ' együtt' : '') + ' hosszabb, mint ' + wallList(shorter) + (shorter.length > 1 ? ' együtt' : '') + '.';
  }

  // Tengelyirányú szakaszoknál a befoglaló téglalapok pontosan akkor érnek össze, ha a szakaszok is
  function touches(a, b) {
    return ['x', 'y'].every(function (k) {
      return Math.max(Math.min(a.from[k], a.to[k]), Math.min(b.from[k], b.to[k])) <= Math.min(Math.max(a.from[k], a.to[k]), Math.max(b.from[k], b.to[k]));
    });
  }
  // Az első két nem szomszédos fal sorszáma, amelyik összeér, vagy null. Csak összezáró falakra
  function crossing(walls) {
    for (var i = 0; i < walls.length; i++) for (var j = i + 2; j < walls.length; j++) {
      if (!(i === 0 && j === walls.length - 1) && touches(walls[i], walls[j])) return [i + 1, j + 1];
    }
    return null;
  }

  /* A szoba alakja a falhosszakból és a sarkokból. Nem módosítja a szobát.
     Felülnézet, mm-ben: az 1. fal a (0, 0) pontból indul x irányban, y lefelé nő, mint a képernyőn.
       corners: [{ x, y }]  – a falak kezdőpontjai sorban
       walls:   [{ id, len, from, to, dir, inside }]  – dir: a fal iránya, inside: a falra merőlegesen a szoba belseje felé (egységvektorok)
       area:    mm², vagy null, ha az alak hibás
       gap:     { x, y }: az utolsó fal vége ennyire esik az 1. fal elejétől; { 0, 0 }, ha összezár. Bármilyen kis eltérés megmarad.
       error:   null, vagy { code, text }: 'keves' | 'hianyos' | 'metszi' | 'sarkok' | 'nyitott'
     'keves' és 'hianyos' esetén nincs mit rajzolni: corners és walls üres, gap null. A többi hibánál az alak így is megrajzolható. */
  ET.roomShape = function (room) {
    var s = { corners: [], walls: [], area: null, gap: null, error: null };
    function fail(code, message) { s.error = { code: code, text: message }; return s; }
    function lacking(key) { return room.walls.map(function (w, i) { return w[key] === null ? i + 1 : 0; }).filter(Boolean); }

    if (room.walls.length < 4) return fail('keves', 'Legalább négy fal kell a szobához.');
    var noLen = lacking('len'), noTurn = lacking('turn');
    if (noLen.length || noTurn.length) {
      return fail('hianyos', 'Hiányzik ' + [noLen.length ? wallList(noLen) + ' hossza' : '', noTurn.length ? wallList(noTurn) + ' végén a sarok iránya' : ''].filter(Boolean).join(' és ') + '.');
    }

    var at = { x: 0, y: 0 }, d = 0, turns = 0, twice = 0;
    room.walls.forEach(function (w) {
      var dir = vec(d), to = { x: at.x + dir.x * w.len, y: at.y + dir.y * w.len };
      s.corners.push(at);
      s.walls.push({ id: w.id, len: w.len, from: at, to: to, dir: dir, inside: vec(d + 1) });
      twice += at.x * to.y - to.x * at.y;
      turns += w.turn === 'jobb' ? 1 : -1; d = (d + (w.turn === 'jobb' ? 1 : 3)) % 4; at = to;
    });
    s.gap = at;

    // Nyitott alaknál a kereszteződés lehet puszta mérési hiba, ezért ott előbb a záró hibát kell javítani
    var closed = !at.x && !at.y, cross = closed && crossing(s.walls);
    if (cross) return fail('metszi', 'A szoba falai keresztezik vagy érintik egymást: ' + the(cross[0]) + ' és ' + the(cross[1]) + ' fal. Ellenőrizd a falak hosszát és a sarkok irányát.');
    if (turns !== 4) return fail('sarkok', 'A sarkok iránya nem ad ki zárt szobát: a jobbra forduló sarokból néggyel több kell, mint a balra fordulóból. Most ' +
      (room.walls.length + turns) / 2 + ' fordul jobbra és ' + (room.walls.length - turns) / 2 + ' balra.');
    if (!closed) return fail('nyitott', 'A falak nem zárnak össze.' + (at.x ? gapText(s.walls, 'x', at.x) : '') + (at.y ? gapText(s.walls, 'y', at.y) : ''));
    s.area = twice / 2;
    return s;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
