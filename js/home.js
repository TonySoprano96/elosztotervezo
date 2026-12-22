/* Lakástervező – a lakás adatmodellje és a szobák mértana. Nincs benne képernyőkezelés, ezért külön is tesztelhető (tests/home.test.js).

   p.home = { rooms: [szoba] }   – csak akkor van a tervben, ha a felhasználó vett fel lakást
   szoba  = { id, name, height: belmagasság, level: szint (0 = földszint), walls: [fal], openings: [nyílás] }
   fal    = { id, len: hossz, turn: a fal végén lévő sarok iránya, 'jobb' vagy 'bal' }
            A falak abban a sorrendben állnak, ahogy a szobából a falakra nézve balról jobbra körbeérünk (felülről nézve az
            óramutató járása szerint). A fal bal sarka így mindig az eleje; a szoba szokásos sarka 'jobb', a beugró sarok 'bal'.
   nyílás = { id, type: az ET.OPENINGS egyike, wall: a fal azonosítója, left: a fal bal sarkától a nyílás bal széléig, width, height,
              sill: parapetmagasság (csak ablaknál),
              hinge: a pánt oldala, 'bal' vagy 'jobb', swing: 'be' = ebbe a szobába nyílik, 'ki' = innen kifelé (csak ajtónál) }
            A left, a hinge és a swing mindig a nyílás saját szobájából nézve értendő. A közös ajtó a másik szobából nézve
            ugyanaz az ajtó, fordított hinge és swing értékkel, ezért elég egy helyen tárolni.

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
    // a korábban mentett ajtóban még nincs ilyen mező: a hiánya is „nem ismert”
    if (o.hinge !== undefined && o.hinge !== 'bal' && o.hinge !== 'jobb') o.hinge = null;
    if (o.swing !== undefined && o.swing !== 'be' && o.swing !== 'ki') o.swing = null;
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

  // Másolat ugyanazokkal a méretekkel, saját azonosítókkal; a nyílások a másolat megfelelő falára kerülnek
  ET.copyRoom = function (room) {
    var r = ET.util.clone(room), ids = Object.create(null);
    r.walls.forEach(function (w) { var id = uid(); ids[w.id] = id; w.id = id; });
    r.openings.forEach(function (o) { delete o.id; o.wall = ids[o.wall] || null; });
    delete r.id; if (r.name) r.name += ' (másolat)';
    fixRoom(r, Object.create(null)); return r;
  };

  // Beírt hossz milliméterben. Mértékegység nélkül méter; vessző és pont is lehet. Üres: null. Amit nem ért biztosan: undefined
  ET.readLength = function (input) {
    var s = String(input).trim().toLowerCase(), m = /^(\d+(?:[.,]\d*)?|[.,]\d+)\s*(m|cm|mm)?$/.exec(s), mm;
    if (!s) return null;
    mm = m && whole(Number(m[1].replace(',', '.')) * { m: 1000, cm: 10, mm: 1 }[m[2] || 'm'], 1);
    return mm || undefined;
  };

  // ---- A szoba mértana ----

  // Téglalap szoba falai; az 1. fal a length hosszú
  ET.rectWalls = function (length, width) {
    return [length, width, length, width].map(function (len) { return { len: len, turn: 'jobb' }; });
  };

  // Hossz × szélesség méretű-e: négy szokásos sarok, a szemközti falak egyformák (vagy egyformán hiányoznak)
  ET.isRect = function (room) {
    var w = room.walls;
    return w.length === 4 && w.every(function (x) { return x.turn === 'jobb'; }) && w[0].len === w[2].len && w[1].len === w[3].len;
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

  // A falak helye az elsőtől az első hiányzó adatig (félig felvett szobánál is rajzolható). to: az utolsó fal vége. A mezők: ET.roomShape
  ET.wallPath = function (list) {
    var at = { x: 0, y: 0 }, d = 0, out = { corners: [], walls: [], to: at };
    for (var i = 0; i < list.length && list[i].len !== null; i++) {
      var w = list[i], dir = vec(d), to = { x: at.x + dir.x * w.len, y: at.y + dir.y * w.len };
      out.corners.push(at); out.walls.push({ id: w.id, len: w.len, from: at, to: to, dir: dir, inside: vec(d + 1) }); out.to = at = to;
      if (w.turn === null) break;
      d = (d + (w.turn === 'jobb' ? 1 : 3)) % 4;
    }
    return out;
  };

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

    var path = ET.wallPath(room.walls), at = path.to, turns = 0, twice = 0;
    s.corners = path.corners; s.walls = path.walls;
    path.walls.forEach(function (w, i) { twice += w.from.x * w.to.y - w.to.x * w.from.y; turns += room.walls[i].turn === 'jobb' ? 1 : -1; });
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

  /* Össze nem záró szobánál irányonként azok a falak, amelyek egyedül kijavíthatják az eltérést, a kiszámolt hosszukkal:
     [{ axis: 'x' | 'y', walls: [{ id, no: sorszám, len: most, to: ezzel zár össze }] }]. Csak javaslat, a szobát nem módosítja.
     Kimarad az a fal, amelynek a javított hosszával a falak kereszteznék egymást. Más hibánál üres lista. */
  ET.closingFixes = function (room) {
    var s = ET.roomShape(room); if (!s.error || s.error.code !== 'nyitott') return [];
    var sides = ['x', 'y'].filter(function (k) { return s.gap[k]; }).map(function (k) {
      return { axis: k, walls: s.walls.map(function (w, i) { return { id: w.id, no: i + 1, len: w.len, to: w.len - w.dir[k] * s.gap[k], on: !!w.dir[k] }; }).filter(function (w) { return w.on && w.to >= 1; }) };
    });
    function closes(fixes) {
      var lens = {}; fixes.forEach(function (f) { lens[f.id] = f.to; });
      return !ET.roomShape({ walls: room.walls.map(function (w) { return { id: w.id, len: lens[w.id] || w.len, turn: w.turn }; }) }).error;
    }
    return sides.map(function (side, i) {
      var other = sides[1 - i];
      return { axis: side.axis, walls: side.walls.filter(function (w) { return other ? other.walls.some(function (o) { return closes([w, o]); }) : closes([w]); })
        .map(function (w) { return { id: w.id, no: w.no, len: w.len, to: w.to }; }) };
    });
  };

  // ---- Nyílások a falon ----

  function wallIndex(room, id) { return room.walls.map(function (w) { return w.id; }).indexOf(id); }
  var INTO = { ajto: 'ajtóba', ablak: 'ablakba', atjaro: 'átjáróba' };
  function hasSill(o) { return !!o.type && !!ET.OPENINGS[o.type].sill; }
  // A többi nyílás, amelynek ezen a falon ismert a helye és a szélessége
  function placed(room, wall, except) { return room.openings.filter(function (x) { return x.id !== except && x.wall === wall && x.left !== null && x.width !== null; }); }

  /* Ami egy nyílással baj van: [{ code, level, text }]. Nem módosít, semmit nem dob el.
       'hianyos' (warn): nem ismert a fajtája, a fala, a helye vagy a szélessége, ezért még nem rajzolható
       'lelog'   (error): túllóg a falon
       'utkozik' (error): egy másik nyílással közös része van. Az egymás mellé érő nyílás nem hiba.
       'magas'   (error): a teteje a belmagasság fölött lenne
     A szöveg kisbetűvel kezdődik, hogy a nyílás neve után állhasson. */
  ET.openingIssues = function (room, o) {
    var out = [], i = wallIndex(room, o.wall), len = i < 0 ? null : room.walls[i].len, w = o.width || 0, over, top;
    function add(code, text) { out.push({ code: code, level: code === 'hianyos' ? 'warn' : 'error', text: text }); }
    var miss = [o.type ? '' : 'a fajtája', i < 0 ? 'a fal' : '', o.left === null ? 'a helye' : '', o.width === null ? 'a szélessége' : ''].filter(Boolean), last = miss.pop();
    if (last) add('hianyos', 'hiányzik ' + (miss.length ? miss.join(', ') + ' és ' : '') + last + '.');
    if (len !== null && (over = (o.left || 0) + w - len) > 0) {
      add('lelog', o.left === null ? centi(over) + '-rel szélesebb, mint ' + the(i + 1) + ' fal.' : centi(over) + '-rel lelóg ' + the(i + 1) + ' falról.');
    }
    if (i >= 0 && o.left !== null) placed(room, o.wall, o.id).forEach(function (x) {
      if (o.left >= x.left + x.width || x.left >= o.left + w) return;
      var common = Math.min(o.left + w, x.left + x.width) - Math.max(o.left, x.left);
      add('utkozik', (w ? centi(common) + '-rel belelóg ' : 'beleesik ') + (x.type && x.type === o.type ? 'egy másik ' : 'egy ') + (INTO[x.type] || 'nyílásba') + '.');
    });
    top = (hasSill(o) && o.sill || 0) + (o.height || 0);
    if (room.height !== null && top > room.height) add('magas', centi(top - room.height) + '-rel a belmagasság fölé ér.');
    return out;
  };

  // A fal szabad szakaszai a bal saroktól: [{ from, to }]. except: ez a nyílás nem számít. Ha a fal hossza nem ismert, üres
  ET.freeSpots = function (room, wall, except) {
    var i = wallIndex(room, wall), at = 0, out = [], len = i < 0 ? null : room.walls[i].len; if (len === null) return out;
    placed(room, wall, except).sort(function (a, b) { return a.left - b.left; }).concat({ left: len, width: 0 }).forEach(function (x) {
      var to = Math.min(x.left, len); if (to > at) out.push({ from: at, to: to }); at = Math.max(at, x.left + x.width);
    });
    return out;
  };

  // A left-hez legközelebbi hely, ahol a nyílás elfér a falon, és nem ér bele másikba; null, ha sehol. Hiányzó szélességnél a bal széle számít
  ET.slideOpening = function (room, o, left) {
    var w = o.width || 0, best = null;
    ET.freeSpots(room, o.wall, o.id).forEach(function (g) {
      if (g.to - g.from < w) return;
      var at = Math.min(Math.max(left, g.from), g.to - w); if (best === null || Math.abs(at - left) < Math.abs(best - left)) best = at;
    });
    return best;
  };

  /* Egy nyílás rajza. wall: a fal az ET.wallPath / ET.roomShape eredményéből. A pontok a szoba rajzán, mm-ben.
       from, to: a bal és a jobb széle (hiányzó szélességnél ugyanaz)
       bad:      hibás helyen van; ilyenkor a falon túllógó része rövidítve látszik
       leaf:     a kinyitott ajtólap { hinge: a pánt, tip: a lap vége, end: idáig csukódik, cw: a tip → end ív az óramutató járása szerinti }, vagy null
     null: még nem rajzolható */
  ET.openingPlace = function (room, wall, o) {
    if (!wall || o.left === null) return null;
    var OVER = 250, w = o.width || 0, bad = ET.openingIssues(room, o).some(function (x) { return x.code === 'lelog' || x.code === 'utkozik'; });
    function at(mm) { return { x: wall.from.x + wall.dir.x * mm, y: wall.from.y + wall.dir.y * mm }; }
    var out = { from: at(Math.min(o.left, wall.len)), to: at(Math.min(o.left + w, wall.len + OVER)), bad: bad, leaf: null };
    if (o.type === 'ajto' && w && !bad && o.hinge && o.swing) {
      var left = o.hinge === 'bal', hinge = left ? out.from : out.to, k = o.swing === 'be' ? w : -w;
      out.leaf = { hinge: hinge, end: left ? out.to : out.from, tip: { x: hinge.x + wall.inside.x * k, y: hinge.y + wall.inside.y * k }, cw: left !== (o.swing === 'be') };
    }
    return out;
  };

  // Ekkora helyet foglal a szoba a rajzon, a kifelé nyíló ajtókkal együtt: { l, t, r, b }
  ET.roomBox = function (room, shape) {
    var b = { l: 0, t: 0, r: 0, b: 0 };
    function add(p) { b.l = Math.min(b.l, p.x); b.t = Math.min(b.t, p.y); b.r = Math.max(b.r, p.x); b.b = Math.max(b.b, p.y); }
    shape.walls.forEach(function (w) {
      add(w.to);
      room.openings.forEach(function (o) { var p = o.wall === w.id && ET.openingPlace(room, w, o); if (p) [p.from, p.to].concat(p.leaf ? p.leaf.tip : []).forEach(add); });
    });
    return b;
  };

  // A szoba legnagyobb belső téglalapja: ide fér a neve. { x, y, w, h } mm-ben; nem összezáró alaknál a befoglaló téglalap
  ET.roomCore = function (shape) {
    var pts = shape.walls.map(function (w) { return w.from; }).concat(shape.walls.map(function (w) { return w.to; }));
    function marks(k) { return pts.map(function (c) { return c[k]; }).sort(function (a, b) { return a - b; }).filter(function (v, i, l) { return !i || v !== l[i - 1]; }); }
    var xs = marks('x'), ys = marks('y'), best = null, X = xs.length - 1, Y = ys.length - 1;
    if (shape.area === null) return { x: xs[0], y: ys[0], w: xs[X] - xs[0], h: ys[Y] - ys[0] };
    // a függőleges falak közül balra páratlan sok van: a cella a szobában van
    function inside(i, j) {
      var x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
      return shape.walls.filter(function (w) { return w.dir.y && w.from.x < x && (w.from.y - y) * (w.to.y - y) < 0; }).length % 2 === 1;
    }
    var cells = ys.slice(1).map(function (_, j) { return xs.slice(1).map(function (_, i) { return inside(i, j); }); });
    for (var i = 0; i < X; i++) for (var j = 0; j < Y; j++) {
      for (var end = X, k = j; k < Y; k++) {
        for (var e = i; e < end && cells[k][e]; e++);
        end = e; if (end === i) break;
        var box = { x: xs[i], y: ys[j], w: xs[end] - xs[i], h: ys[k + 1] - ys[j] };
        if (!best || box.w * box.h > best.w * best.h) best = box;
      }
    }
    return best;
  };

  /* A szobák helye az alaprajzon: { rooms: [{ room, shape, x, y }], w, h }. Az x, y a szoba 1. falának kezdőpontja, mm-ben.
     Amíg a szobák nincsenek egymáshoz illesztve, sorban egymás mellett, átfedés nélkül állnak. A még nem rajzolható szoba kimarad. */
  ET.ROOM_GAP = 500; // csak a rajzon: két szoba közti üres hely, mm
  ET.homeLayout = function (rooms) {
    var out = { rooms: [], w: 0, h: 0 }, G = ET.ROOM_GAP, sum = 0, x = 0, y = 0, tall = 0;
    var list = rooms.map(function (r) {
      var s = ET.roomShape(r); if (!s.walls.length) return null;
      var b = ET.roomBox(r, s), w = b.r - b.l, h = b.b - b.t;
      sum += (w + G) * (h + G); return { room: r, shape: s, l: b.l, t: b.t, w: w, h: h };
    }).filter(Boolean);
    var width = list.reduce(function (m, b) { return Math.max(m, b.w); }, Math.sqrt(sum)); // nagyjából négyzetes elrendezés, telefonon így a legnagyobb
    list.forEach(function (b) {
      if (x && x + b.w > width) { x = 0; y += tall + G; tall = 0; }
      out.rooms.push({ room: b.room, shape: b.shape, x: x - b.l, y: y - b.t });
      out.w = Math.max(out.w, x + b.w); out.h = Math.max(out.h, y + b.h); tall = Math.max(tall, b.h); x += b.w + G;
    });
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
