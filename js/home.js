/* Lakástervező – a lakás adatmodellje és a szobák mértana. Nincs benne képernyőkezelés, ezért külön is tesztelhető (tests/home.test.js).

   p.home = { rooms: [szoba], links: [kötés], thick: a legutóbb megadott falvastagság, csak ajánlat }
            – csak akkor van a tervben, ha a felhasználó vett fel lakást; a links és a thick csak az első kötéstől
            routingReview: 'pending' – az új optimalizáló által adott, még villamosan nem igazolt javaslat; régi tervnél hiányzik
            sizes: { fajta: { width, height, sill } } a legutóbb berajzolt nyílás mérete, csak ajánlat
            colors: { kör: a színe sorszáma } az első hozzárendeléstől (js/home-circuit.js)
            spare: a tervben átírt ráhagyás, % (ET.HOME_SPARE), wtype: a lakás vezetékeinek közös fajtája, az ET.WIRE_TYPES egyike; a vezetéktétel saját t-je ezt felülírja – mindkettő csak akkor van, ha a felhasználó megadta
            fittings: [szerelvény], heights: { eszköz: a tervben átírt alapmagasság } – mindkettő csak akkor van, ha a felhasználó megadta
   szoba  = { id, name, height: belmagasság, level: szint (0 = földszint), walls: [fal], openings: [nyílás],
              at: { x, y: az 1. fal eleje, rot: 0–3 negyedfordulat } a kézzel rajzolt helye az alaprajzon; hiányzik, ha nem rajzolták }
   fal    = { id, len: hossz, turn: a fal végén lévő sarok iránya, 'jobb' vagy 'bal',
              valasz: 'válaszfal/szakasz', csak a szoba kettéosztásakor húzott válaszfalnál; a két oldalán lévő szobák falain ugyanaz (js/home-split.js) }
            A falak abban a sorrendben állnak, ahogy a szobából a falakra nézve balról jobbra körbeérünk (felülről nézve az
            óramutató járása szerint). A fal bal sarka így mindig az eleje; a szoba szokásos sarka 'jobb', a beugró sarok 'bal'.
   nyílás = { id, type: az ET.OPENINGS egyike, wall: a fal azonosítója, left: a fal bal sarkától a nyílás bal széléig, width, height,
              sill: parapetmagasság (csak ablaknál),
              hinge: a pánt oldala, 'bal' vagy 'jobb', swing: 'be' = ebbe a szobába nyílik, 'ki' = innen kifelé (csak ajtónál) }
            A left, a hinge és a swing mindig a nyílás saját szobájából nézve értendő.
   szerelvény = { id, kind: az ET.FITTINGS egyike, count: sorolás (csak dugaljnál, 1–5), room: a szoba azonosítója, name, circuit: a kör készülékének azonosítója vagy null,
              on: 'fal':       wall: a fal azonosítója, at: a fal bal sarkától a szerelvény közepéig (a szobából nézve), height: a kész padlótól a közepéig
              on: 'mennyezet': x, y: a helye a szobában: x az 1. fal mentén annak bal sarkától, y az 1. faltól befelé (a szoba elforgatásától független) }
              pair: a kapcsolópár száma (1: A, 2: B), csak kapcsolónál és lámpánál, ha megvan: az azonos számúak tartoznak össze (js/home-pair.js)
              joins: [[vég, …]] csak kötődoboznál, ha a felhasználó összekötött benne vezetékeket; a vég „cső azonosítója|ér kulcsa” (js/home-box.js)
              loose: [vég, …] csak kötődoboznál: amit a felhasználó felbontott, azt a program nem köti vissza
              A szobához és a falhoz képest van megadva, ezért velük együtt mozog és fordul.
   cső    = { id, a, b: két szerelvény azonosítója (csomópont), runs: [{ on: 'fal' | 'aljzat' | 'fodem', pts: [töréspont] }], size: a cső mérete, egész mm; nincs ilyen mező, ha még nincs megadva,
            follow: true, ha a méretet a program állította be a benne futó vezetékekhez: ilyenkor velük együtt változik (ET.fitPipe); a kézzel megadott méretnél nincs ilyen mező,
            wires: [{ n: darab, cs: az ET.WIRE_SIZES egyike, t: a fajtája, az ET.WIRE_TYPES egyike, csak ha eltér a lakásétól }] a benne futó egyerű vezetékek, keresztmetszetenként egy tétel, növekvő sorrendben; offer: ugyanilyen lista, az utoljára átvett
            javaslat, ebből látszik, ha a körök azóta megváltoztak; egyik mező sincs, ha nincs mit tárolni (js/home-wire.js),
            circuit: egy kör készülékének azonosítója, csak ha a cső az automatikus csövezésnél ennek a körnek külön gerincként készült: más kör csak akkor megy benne, ha
            másképp nem ér el az elosztóig (js/home-circuit.js),
            pulled: { ér kulcsa: keresztmetszet } a kézzel húzott vezetékekből ebbe a csőbe került erek (js/home-pull.js); a wires darabszámában benne vannak,
            cores: { ér kulcsa: az ET.CORE_ROLES egyike } a felhasználó által megnevezett erek (js/home-box.js),
            way: 'derek' | 'egyenes' az aljzatban; nincs ilyen mező a régi és az aljzatot nem érintő csőnél (ET.pipeWay) }
            – p.home.pipes, csak ha a felhasználó rajzolt csövet; depths: { aljzat, fodem } a tervben átírt mélység; below: a tervben átírt ET.PIPE_BELOW, csak új csőhöz. Elágazni csak csomópontban lehet: ott új cső indul.
            A runs az a-tól a b-ig sorban a felületek, mindegyiken a letett töréspontok; pont nélkül egyenesen megy. A falban:
              { id, room, wall, at: a fal bal sarkától, height: a kész padlótól }, az aljzatban és a födémben { id, room, x, y }, mint a mennyezeti szerelvénynél.
            A felületváltás függőleges része és a hossz ezekből számolódik: ET.pipeShape (js/home-pipe.js).
   hely   = { id, kind: az ET.ZONES egyike (kád, zuhany, WC, más), room, name, x, y: a bal felső sarka a szobában, mint a mennyezeti szerelvénynél, w: mérete az 1. fal mentén, d: befelé }
            – p.home.zones, csak ha a felhasználó megjelölt ilyet: alatta az aljzatban nem mehet cső (js/home-zone.js); 3D-ben is látszik és szerkeszthető, a magassága és a formája csak rajzi
   olcsó áram = p.home.night: a bojler külön kis elosztójának készülékei, csak ha van ilyen (js/home-night.js); a helye egy 'kiselo' szerelvény
   húzás  = { id, a, b: két szerelvény azonosítója, circuit: a kör készülékének azonosítója, pipes: [a csövek azonosítói a-tól b-ig] } kézzel végighúzott vezeték (js/home-pull.js)
            – p.home.pulls, csak ha a felhasználó húzott vezetéket
   kötés  = két szobát illeszt egymáshoz. A sorrendjük számít: ellentmondásnál a korábban megadott érvényes.
            { id, type: 'ajto', a, b: a két nyílás azonosítója, thick: falvastagság }
              A közös ajtó (átjáró) mindkét szobában megvan, mindkettőben a saját bal sarkától mért left értékkel. A fajtája, a mérete
              és a nyitása közös: az ET.setShared mindkét oldalra írja, a hinge és a swing a túloldalon fordított. Egynek számít: ET.homeOpenings.
            { id, type: 'fal', a, b: a két egymás felé néző fal azonosítója, end: 'bal' | 'jobb', shift, thick }
              Kézi igazítás. Az a szobájából a falra nézve a két fal bal (jobb) vége egy vonalban van, a b ettől shift-tel jobbra (mínusz: balra).
            A szobák ebből számolt helye és elforgatása: ET.homeLayout. Kézzel rajzolt szobánál a kötés erősebb a tárolt helynél;
            módosítás után az at a kötésekhez igazodik (js/home-draw.js: followHome, settleHome), így a kettő nem mond ellent.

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
    if (w.valasz !== undefined && (typeof w.valasz !== 'string' || !/^[^/]+\/[^/]+$/.test(w.valasz))) delete w.valasz;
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
  function fixPlace(r) {
    if (r.at === undefined) return; var a = isObj(r.at) ? r.at : {}, x = whole(a.x, -Infinity), y = whole(a.y, -Infinity), rot = whole(a.rot, 0);
    if (x === null || y === null || rot === null || rot > 3) delete r.at; else { r.at.x = x; r.at.y = y; r.at.rot = rot; } // hibás hely helyett a számolt érvényes
  }
  function fixSizes(home) {
    if (home.sizes === undefined) return; if (!isObj(home.sizes)) { delete home.sizes; return; }
    Object.keys(home.sizes).forEach(function (k) {
      var s = home.sizes[k]; if (!Object.prototype.hasOwnProperty.call(ET.OPENINGS, k) || !isObj(s) || whole(s.width, 1) === null) { delete home.sizes[k]; return; }
      s.width = whole(s.width, 1); s.height = whole(s.height, 1); if (ET.OPENINGS[k].sill) s.sill = whole(s.sill, 0);
    });
  }
  function fixRoom(r, ids) {
    var walls = Object.create(null); fixPlace(r);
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
    return walls;
  }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  // Egy szerelvény javítása. where: { szoba azonosítója a fájlban: { room, walls: mint a fixOpening-nél } }. false: nincs meg a szobája, nem menthető
  function fixFitting(f, where) {
    var w = where[text(f.room)]; if (!w) return false; f.room = w.room.id;
    if (!has(ET.FITTINGS, f.kind)) { f.name = text(f.name) || text(f.kind); f.kind = 'egyeb'; } // ismeretlen fajta: a neve megmarad
    var K = ET.FITTINGS[f.kind];
    if (K.count) { f.count = whole(f.count, 1) || 1; if (f.count > K.count) f.count = K.count; } else delete f.count;
    fixJoins(f); f.name = text(f.name); f.circuit = text(f.circuit) || null; if (f.pair !== undefined && ((f.pair = whole(f.pair, 1)) === null || f.kind !== 'lampa' && K.tool !== 'kapcsolo')) delete f.pair; f.on = f.on === 'mennyezet' && K.ceil ? 'mennyezet' : 'fal';
    if (f.on === 'fal') { f.wall = w.walls[text(f.wall)] || null; f.at = whole(f.at, 0); f.height = whole(f.height, 0); delete f.x; delete f.y; }
    else { f.x = whole(f.x, -Infinity); f.y = whole(f.y, -Infinity); delete f.wall; delete f.at; delete f.height; }
    return true;
  }
  function fixFittings(home, ids, where) {
    var board = false;
    if (home.heights !== undefined) {
      if (!isObj(home.heights)) home.heights = {};
      Object.keys(home.heights).forEach(function (k) { var v = has(ET.FITTING_HEIGHTS, k) ? whole(home.heights[k], 1) : null; if (v === null) delete home.heights[k]; else home.heights[k] = v; });
      if (!Object.keys(home.heights).length) delete home.heights;
    }
    var nodes = Object.create(null); // { a szerelvény azonosítója a fájlban: a mostani }
    if (home.fittings === undefined) return nodes; if (!Array.isArray(home.fittings)) { delete home.fittings; return nodes; }
    home.fittings = objects(home.fittings).filter(function (f) {
      var was = text(f.id); if (!fixFitting(f, where)) return false; fixId(f, ids); if (was && !nodes[was]) nodes[was] = f.id;
      if (f.kind === 'eloszto') { if (board) { f.kind = 'egyeb'; f.name = f.name || ET.FITTINGS.eloszto.name; } board = true; } // a második nem vész el, de elosztóból egy van
      return true;
    });
    return nodes;
  }

  // Egy tárolt csőméret javítva: egész mm, vagy null, ha nem lehet az
  ET.pipeSizeOf = function (v) { var mm = whole(v, ET.PIPE_SIZE_LIMITS.min); return mm === null || mm > ET.PIPE_SIZE_LIMITS.max ? null : mm; };
  // Tárolt vezetéktételek javítva: a hibás tétel kimarad, az azonos keresztmetszet egy tétel; null, ha nem marad semmi
  ET.wireList = function (list) {
    var by = {}, type = {}; objects(list).forEach(function (w) {
      var n = typeof w.n === 'string' ? Number(w.n) : w.n, cs = typeof w.cs === 'string' ? Number(w.cs.replace(',', '.')) : w.cs;
      if (Number.isInteger(n) && n > 0 && n <= ET.WIRE_MAX && ET.WIRE_SIZES.indexOf(cs) >= 0) { by[cs] = Math.min((by[cs] || 0) + n, ET.WIRE_MAX); if (!type[cs] && has(ET.WIRE_TYPES, w.t)) type[cs] = w.t; }
    });
    var out = ET.WIRE_SIZES.filter(function (cs) { return by[cs]; }).map(function (cs) { var w = { n: by[cs], cs: cs }; if (type[cs]) w.t = type[cs]; return w; }); return out.length ? out : null;
  };
  function samePlace(a, b) { return a.room === b.room && a.wall === b.wall && a.at === b.at && a.height === b.height && a.x === b.x && a.y === b.y; }
  /* Egy cső javítása, helyben. nodes: mint a fixFittings eredménye. false: lebeg, vagyis nincs meg a két külön csomópontja, így nem menthető.
     Az ismeretlen felület és hely null marad; az egymás utáni azonos pont, az üres falrész és a kettévágott azonos felület összevonva. */
  ET.fixPipe = function (c, ids, where, nodes) {
    c.a = nodes[text(c.a)]; c.b = nodes[text(c.b)]; if (!c.a || !c.b || c.a === c.b) return false;
    fixId(c, ids); if (c.size !== undefined && (c.size = ET.pipeSizeOf(c.size)) === null) delete c.size; if (c.follow !== undefined && (c.follow !== true || !c.size)) delete c.follow; if (c.wires !== undefined && !(c.wires = ET.wireList(c.wires))) delete c.wires; if (c.offer !== undefined && !(c.offer = c.wires ? ET.wireList(c.offer) : null)) delete c.offer; if (c.way !== undefined && c.way !== 'derek' && c.way !== 'egyenes') delete c.way; if (c.circuit !== undefined && !(c.circuit = text(c.circuit))) delete c.circuit; fixCores(c); var runs = objects(c.runs);
    runs.forEach(function (r) {
      if (r.on !== 'fal' && !has(ET.PIPE_DEPTHS, r.on)) r.on = null;
      r.pts = objects(r.pts); r.pts.forEach(function (q) {
        var w = where[text(q.room)], wall = r.on ? r.on === 'fal' : 'wall' in q; fixId(q, ids); q.room = w ? w.room.id : null;
        if (wall) { q.wall = w && w.walls[text(q.wall)] || null; q.at = whole(q.at, 0); q.height = whole(q.height, 0); delete q.x; delete q.y; }
        else { q.x = whole(q.x, -Infinity); q.y = whole(q.y, -Infinity); delete q.wall; delete q.at; delete q.height; }
      });
    });
    runs = runs.filter(function (r) { return r.on !== 'fal' || r.pts.length || runs.length === 1; });
    c.runs = runs.filter(function (r, i) {
      for (var k = i - 1; k >= 0 && runs[k].gone; k--); if (k < 0 || !r.on || runs[k].on !== r.on) return true;
      runs[k].pts = runs[k].pts.concat(r.pts); r.gone = true; return false;
    });
    c.runs.forEach(function (r) { r.pts = r.pts.filter(function (q, i) { return !i || !samePlace(q, r.pts[i - 1]); }); });
    return true;
  };
  function fixCores(c) {
    if (c.cores === undefined) return; if (!isObj(c.cores)) { delete c.cores; return; }
    Object.keys(c.cores).forEach(function (k) { if (!has(ET.CORE_ROLES, c.cores[k])) delete c.cores[k]; }); if (!Object.keys(c.cores).length) delete c.cores;
  }
  // Egy ér egyszer szerepel, egy kötésnek legalább két vége van
  function fixJoins(f) {
    if (f.loose !== undefined) { f.loose = f.kind !== 'doboz' || !Array.isArray(f.loose) ? [] : f.loose.filter(function (e, i, l) { return typeof e === 'string' && /^[^|]+\|.+$/.test(e) && l.indexOf(e) === i; }); if (!f.loose.length) delete f.loose; }
    if (f.joins === undefined) return; var seen = Object.create(null);
    f.joins = f.kind !== 'doboz' || !Array.isArray(f.joins) ? [] : f.joins.map(function (l) { return (Array.isArray(l) ? l : []).filter(function (e) { if (typeof e !== 'string' || !/^[^|]+\|.+$/.test(e) || seen[e]) return false; seen[e] = true; return true; }); }).filter(function (l) { return l.length > 1; });
    if (!f.joins.length) delete f.joins;
  }
  function fixPipes(home, ids, where, nodes) {
    if (home.depths !== undefined) {
      if (!isObj(home.depths)) home.depths = {};
      Object.keys(home.depths).forEach(function (k) { var v = has(ET.PIPE_DEPTHS, k) ? whole(home.depths[k], 0) : null; if (v === null) delete home.depths[k]; else home.depths[k] = v; });
      if (!Object.keys(home.depths).length) delete home.depths;
    }
    if (home.below !== undefined) { home.below = whole(home.below, 0); if (home.below === null) delete home.below; }
    if (home.pipes === undefined) return; if (!Array.isArray(home.pipes)) { delete home.pipes; return; }
    var pipes = Object.create(null); home.pipes = objects(home.pipes).filter(function (c) { var was = text(c.id); if (!ET.fixPipe(c, ids, where, nodes)) return false; if (was && !pipes[was]) pipes[was] = c.id; return true; }); ET.fixPulls(home, ids, nodes, pipes);
  }
  // A lakás szobái a javításokhoz, a mostani azonosítókkal: { szoba: { room, walls } }
  ET.roomIndex = function (home) {
    var where = Object.create(null);
    home.rooms.forEach(function (r) { var walls = Object.create(null); r.walls.forEach(function (w) { walls[w.id] = w.id; }); where[r.id] = { room: r, walls: walls }; }); return where;
  };

  // A terv megnyitásakor (ET.normalize): a hibás vagy hiányos lakás is használható alakba kerül, a jó változatlan marad.
  // Ha nincs lakás a tervben, nem hoz létre.
  ET.fixHome = function (p) {
    if (p.home === undefined) return;
    if (!isObj(p.home)) { delete p.home; return; }
    var ids = Object.create(null);
    var where = Object.create(null); p.home.rooms = objects(p.home.rooms);
    p.home.rooms.forEach(function (r) { var was = text(r.id), walls = fixRoom(r, ids); if (was && !where[was]) where[was] = { room: r, walls: walls }; });
    fixPipes(p.home, ids, where, fixFittings(p.home, ids, where));
    ET.fixZones(p.home, ids, where);
    if (p.home.thick !== undefined && (p.home.thick = whole(p.home.thick, 0)) === null) delete p.home.thick;
    fixSizes(p.home); if (p.home.spare !== undefined && (p.home.spare = whole(p.home.spare, 0)) === null) delete p.home.spare; if (p.home.wtype !== undefined && !has(ET.WIRE_TYPES, p.home.wtype)) delete p.home.wtype;
    if (Array.isArray(p.home.links)) ET.fixLinks(p.home, ids); else delete p.home.links;
    if (ET.fixNight) ET.fixNight(p); // js/home-night.js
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
    r.walls.forEach(function (w) { var id = uid(); ids[w.id] = id; w.id = id; delete w.valasz; });
    r.openings.forEach(function (o) { delete o.id; o.wall = ids[o.wall] || null; });
    delete r.id; delete r.at; if (r.name) r.name += ' (másolat)';
    fixRoom(r, Object.create(null)); return r;
  };

  // ---- Szerelvények ----

  ET.fittings = function (home) { return home && home.fittings || []; };
  ET.fittingById = function (home, id) { return ET.fittings(home).filter(function (f) { return f.id === id; })[0] || null; };
  // Új szerelvény a megadott adatokból; a magassága az alapérték, ha van. Nem kerül be a tervbe
  ET.newFitting = function (home, data) {
    var f = { id: uid() }, d = ET.util.clone(data), where = ET.roomIndex(home), k, order = ['kind', 'count', 'room', 'on', 'wall', 'at', 'height', 'x', 'y', 'name', 'circuit'];
    if (d.height === undefined) d.height = ET.defaultHeight(home, d.kind, d.on === 'fal' ? d : null); order.forEach(function (key) { f[key] = d[key]; });
    if (!fixFitting(f, where)) return null; for (k in f) if (f[k] === undefined) delete f[k]; return f;
  };
  // A fajta alapmagassága ebben a tervben, vagy null: akkor kérdezni kell. to: { room, wall, at } a helye, ha már ismert: a kötődoboz ott a csövezés magasságába kerül (ET.boxHeight, js/home-pipe.js)
  ET.defaultHeight = function (home, kind, to) { if (kind === 'doboz') return to && to.wall ? ET.boxHeight(home, to) : null; var t = ET.FITTINGS[kind].tool, own = home && home.heights && home.heights[t]; return own || ET.FITTING_HEIGHTS[t] || null; };
  // Ugyanolyan eszköz-e; a gépek közül csak az azonos fajták: a klíma magassága a sütőhöz nem ajánlat
  function sameSort(a, b) { a = ET.FITTINGS[a]; b = ET.FITTINGS[b]; return a.tool === b.tool && (a.gep || {}).noun === (b.gep || {}).noun; }
  // A tervben már használt magasságok ilyen eszköznél, a legutóbb letetté elöl. Csak ajánlat
  ET.knownHeights = function (home, kind) {
    return ET.fittings(home).filter(function (f) { return f.on === 'fal' && f.height && sameSort(f.kind, kind); }).map(function (f) { return f.height; }).reverse().filter(function (v, i, l) { return l.indexOf(v) === i; });
  };
  ET.isBath = function (room) { return /fürd|zuhany/i.test(room.name || ''); };
  ET.boardOf = function (home) { return ET.fittings(home).filter(function (f) { return f.kind === 'eloszto'; })[0] || null; };
  // „Mennyezeti lámpa”, „2-es dugalj”, saját névnél a név
  ET.fittingName = function (f) {
    if (f.kind === 'egyeb' && f.name) return f.name;
    return f.kind === 'lampa' ? (f.on === 'fal' ? 'Fali lámpa' : 'Mennyezeti lámpa') : f.kind === 'dugalj' && f.count > 1 ? f.count + '-' + ET.countEnd(f.count) + ' dugalj' : ET.FITTINGS[f.kind].name;
  };
  ET.countEnd = function (n) { return { 3: 'as', 5: 'ös' }[n] || 'es'; };
  // Felsorolás darabszámmal: „elosztó, 3 dugalj, 1 lámpa”
  ET.fittingSum = function (list) {
    return [['eloszto', 'elosztó'], ['kiselo', 'kis elosztó'], ['dugalj', 'dugalj'], ['kapcsolo', 'kapcsoló'], ['lampa', 'lámpa'], ['kiallas', 'gép vagy kiállás'], ['doboz', 'doboz vagy egyéb']].map(function (t) {
      var n = list.filter(function (f) { return ET.FITTINGS[f.kind].tool === t[0]; }).length; return !n ? '' : /elo/.test(t[0]) ? t[1] : n + ' ' + t[1];
    }).filter(Boolean).join(', ');
  };
  // Akinek a szobája vagy a fala megszűnt, az is törlődik; a töröltek listáját adja vissza
  ET.dropFittings = function (home) {
    ET.dropZones(home);
    if (!home.fittings) return []; var gone = [];
    home.fittings = home.fittings.filter(function (f) {
      var r = home.rooms.filter(function (x) { return x.id === f.room; })[0], ok = r && (f.on !== 'fal' || f.wall === null || wallIndex(r, f.wall) >= 0); if (!ok) gone.push(f); return ok;
    });
    return gone;
  };
  // A from szoba szerelvényei a másolatában (to) is; az elosztó nem, és a másolat még egyik körhöz sem tartozik; a kapcsolópárjai új betűt kapnak.
  // A cső akkor másolódik, ha mindkét vége másolódott, és végig ebben a szobában megy
  ET.copyFittings = function (home, from, to) {
    ET.copyZones(home, from, to);
    var twin = Object.create(null), pair = Object.create(null); function wallTo(id) { var i = wallIndex(from, id); return i < 0 ? null : to.walls[i].id; }
    ET.fittings(home).filter(function (f) { return f.room === from.id && !ET.FITTINGS[f.kind].single; }).forEach(function (f) {
      var c = ET.util.clone(f); twin[f.id] = c.id = uid(); c.room = to.id; c.circuit = null; delete c.joins; delete c.loose; if (c.pair) c.pair = pair[f.pair] = pair[f.pair] || ET.nextPair(home); if (f.on === 'fal') c.wall = wallTo(f.wall); home.fittings.push(c);
    });
    (home.pipes || []).slice().forEach(function (c) {
      if (!twin[c.a] || !twin[c.b] || c.runs.some(function (r) { return r.pts.some(function (q) { return q.room !== from.id; }); })) return;
      c = ET.util.clone(c); delete c.offer; delete c.circuit; delete c.cores; c.id = uid(); c.a = twin[c.a]; c.b = twin[c.b]; c.runs.forEach(function (r) { r.pts.forEach(function (q) { q.id = uid(); q.room = to.id; if ('wall' in q) q.wall = wallTo(q.wall); }); }); home.pipes.push(c);
    });
  };

  /* Ami egy szerelvénnyel baj van: [{ code, level, text }], az ET.openingIssues mintájára. Nem módosít.
       'hianyos'  (warn):  nem ismert a fala vagy a helye, ezért nem rajzolható
       'magassag' (warn):  nincs megadva a magassága
       'lelog', 'kint' (error): a falon, illetve a szobán kívülre esik
       'nyilas'   (error): ajtóban, ablakban, átjáróban van. A parapet alatti és az ajtó fölötti nem hiba; ha ehhez hiányzik egy magasság, csak warn
       'magas'    (error): a belmagasság fölött lenne */
  ET.fittingIssues = function (home, f) {
    var out = [], r = home.rooms.filter(function (x) { return x.id === f.room; })[0], i = r && f.on === 'fal' ? wallIndex(r, f.wall) : -1, len = i < 0 ? null : r.walls[i].len;
    function add(code, level, text) { out.push({ code: code, level: level, text: text }); }
    if (!r) return out;
    if (f.on !== 'fal') {
      if (f.x === null || f.y === null) add('hianyos', 'warn', 'hiányzik a helye.');
      else { var s = ET.roomShape(r); if (s.area !== null && !ET.insideRoom(s, f.x, f.y)) add('kint', 'error', 'a szobán kívülre esik.'); }
      return out;
    }
    if (i < 0 || f.at === null) add('hianyos', 'warn', 'hiányzik ' + (i < 0 ? 'a fala' : 'a helye') + '.');
    else {
      if (len !== null && f.at > len) add('lelog', 'error', centi(f.at - len) + '-rel túl van ' + the(i + 1) + ' fal végén.');
      r.openings.forEach(function (o) {
        if (o.wall !== f.wall || o.left === null || o.width === null || f.at < o.left || f.at > o.left + o.width) return;
        var low = hasSill(o) ? (o.sill === undefined ? null : o.sill) : 0, top = low === null || o.height === null ? null : low + o.height, h = f.height;
        if (h !== null && (low !== null && h < low || top !== null && h > top)) return;
        var sure = h !== null && low !== null && top !== null, name = INTO[o.type] || 'nyílásba';
        add('nyilas', sure ? 'error' : 'warn', 'egy ' + name + ' esik.' + (sure ? '' : ' Ha nem, add meg a hiányzó magasságot.'));
      });
      if (r.height !== null && f.height !== null && f.height > r.height) add('magas', 'error', centi(f.height - r.height) + '-rel a belmagasság fölé ér.');
    }
    if (f.height === null) add('magassag', 'warn', 'hiányzik a magassága.');
    return out;
  };
  // Benne van-e a pont a szobában (a szoba el nem forgatott rajzán); a falra eső is benne van
  ET.insideRoom = function (shape, x, y) {
    return within(shape, x, y) || shape.walls.some(function (w) { return Math.min(w.from.x, w.to.x) <= x && x <= Math.max(w.from.x, w.to.x) && Math.min(w.from.y, w.to.y) <= y && y <= Math.max(w.from.y, w.to.y); });
  };
  /* Egy szerelvény helye az ET.homeLayout rajzán. it: a szobája onnan. { x, y, n: befelé mutató irány, wall: a fal a shape-ből vagy null }; null: nem rajzolható */
  ET.fittingPlace = function (it, f) {
    if (f.on !== 'fal') { if (f.x === null || f.y === null) return null; var v = turned(f, it.rot || 0); return { x: it.x + v.x, y: it.y + v.y, n: { x: 0, y: 1 }, wall: null }; }
    var w = it.shape.walls.filter(function (q) { return q.id === f.wall; })[0]; if (!w || f.at === null) return null;
    return { x: it.x + w.from.x + w.dir.x * f.at, y: it.y + w.from.y + w.dir.y * f.at, n: w.inside, wall: w };
  };
  // Az előbbi visszafelé: a rajz egy pontja a szobán belül (x, y a mennyezeti szerelvénynél)
  ET.roomPoint = function (it, p) { return turned({ x: p.x - it.x, y: p.y - it.y }, 4 - (it.rot || 0)); };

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

  // A szoba neve; ha több ugyanolyan van, a sorszámával együtt
  // Az új szobák belmagassága: ahol nincs megadva, az előző szobáé; ha előtte egyiké sem ismert, üres marad. Visszatérés: hány szoba kapott így
  ET.takeHeights = function (rooms, fresh) {
    var last = null, n = 0; rooms.forEach(function (r) { if (r.height !== null) last = r.height; }); fresh.forEach(function (r) { if (r.height !== null) last = r.height; else if (last !== null) { r.height = last; n++; } }); return n;
  };
  ET.roomLabel = function (rooms, r) {
    var name = r.name || 'Névtelen szoba', same = rooms.filter(function (x) { return (x.name || 'Névtelen szoba') === name; });
    return same.length > 1 ? name + ' (' + (same.indexOf(r) + 1) + '.)' : name;
  };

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

  /* A left-hez legközelebbi hely, ahol a nyílás elfér a falon, és nem ér bele másikba; null, ha sehol. Hiányzó szélességnél a bal széle számít.
     twin: a közös ajtó túloldala { room, opening }: csak olyan hely jó, ahol az ellenkező irányba ugyanennyit mozdulva az is elfér */
  ET.slideOpening = function (room, o, left, twin) {
    var w = o.width || 0, best = null;
    function ranges(r, x) { return ET.freeSpots(r, x.wall, x.id).map(function (g) { return { from: g.from, to: g.to - w }; }).filter(function (g) { return g.to >= g.from; }); }
    var other = twin && twin.opening.left !== null && o.left !== null ? ranges(twin.room, twin.opening).map(function (g) {
      var sum = o.left + twin.opening.left; return { from: sum - g.to, to: sum - g.from };
    }) : [{ from: -Infinity, to: Infinity }];
    ranges(room, o).forEach(function (g) {
      other.forEach(function (h) {
        var from = Math.max(g.from, h.from), to = Math.min(g.to, h.to), at = Math.min(Math.max(left, from), to);
        if (to >= from && (best === null || Math.abs(at - left) < Math.abs(best - left))) best = at;
      });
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

  // A növekvő értékek, ismétlés nélkül
  function marks(list) { return list.slice().sort(function (a, b) { return a - b; }).filter(function (v, i, l) { return !i || v !== l[i - 1]; }); }
  // Benne van-e a pont az összezáró alakban: a függőleges falak közül balra páratlan sok van. Falra eső pontra nem használható
  function within(shape, x, y) {
    return shape.walls.filter(function (w) { return w.dir.y && w.from.x < x && w.from.y > y !== w.to.y > y; }).length % 2 === 1;
  }
  // Az xs, ys vonalak rácsán a legnagyobb téglalap, amelynek minden cellájára igaz az inside(x, y); null, ha nincs
  function largest(xs, ys, inside) {
    var best = null, X = xs.length - 1, Y = ys.length - 1;
    var cells = ys.slice(1).map(function (y, j) { return xs.slice(1).map(function (x, i) { return inside((xs[i] + x) / 2, (ys[j] + y) / 2); }); });
    for (var i = 0; i < X; i++) for (var j = 0; j < Y; j++) {
      for (var end = X, k = j; k < Y; k++) {
        for (var e = i; e < end && cells[k][e]; e++);
        end = e; if (end === i) break;
        var box = { x: xs[i], y: ys[j], w: xs[end] - xs[i], h: ys[k + 1] - ys[j] };
        if (!best || box.w * box.h > best.w * best.h) best = box;
      }
    }
    return best;
  }

  // A szoba legnagyobb belső téglalapja: ide fér a neve. { x, y, w, h } mm-ben; nem összezáró alaknál a befoglaló téglalap
  ET.roomCore = function (shape) {
    var pts = shape.walls.map(function (w) { return w.from; }).concat(shape.walls.map(function (w) { return w.to; }));
    var xs = marks(pts.map(function (c) { return c.x; })), ys = marks(pts.map(function (c) { return c.y; }));
    if (shape.area === null) return { x: xs[0], y: ys[0], w: xs[xs.length - 1] - xs[0], h: ys[ys.length - 1] - ys[0] };
    return largest(xs, ys, function (x, y) { return within(shape, x, y); });
  };

  // ---- Szobák egymáshoz illesztése ----

  // Hol van a lakásban: { room, item }; key: 'openings' vagy 'walls'
  function lookup(rooms, key, id) {
    for (var i = 0; i < rooms.length; i++) for (var j = 0; j < rooms[i][key].length; j++) if (rooms[i][key][j].id === id) return { room: rooms[i], item: rooms[i][key][j] };
    return null;
  }
  function ends(rooms, l) { var key = l.type === 'fal' ? 'walls' : 'openings'; return { a: lookup(rooms, key, l.a), b: lookup(rooms, key, l.b) }; }

  /* Az érvénytelen kötések elhagyása, helyben: nem létező vagy azonos szobában lévő fal vagy nyílás, ablak, másodszor is összekötött ajtó.
     Megnyitáskor és minden módosítás után fut, így törléskor nem marad hibás hivatkozás. ids: a foglalt azonosítók, csak megnyitáskor. */
  ET.fixLinks = function (home, ids) {
    if (!home.links) return;
    var used = Object.create(null);
    home.links = objects(home.links).filter(function (l) {
      if (l.type !== 'ajto' && l.type !== 'fal') return false;
      l.a = text(l.a); l.b = text(l.b);
      var e = ends(home.rooms, l); if (!e.a || !e.b || e.a.room === e.b.room) return false;
      if (l.type === 'ajto') {
        if (e.a.item.type === 'ablak' || e.b.item.type === 'ablak' || used[l.a] || used[l.b]) return false; used[l.a] = used[l.b] = true;
      } else {
        l.shift = whole(l.shift, -Infinity); if (l.end !== 'bal' && l.end !== 'jobb') l.end = null;
      }
      l.thick = whole(l.thick, 0); if (ids) fixId(l, ids);
      return true;
    });
  };

  // A nyílás túloldala: { link, room, opening }, vagy null, ha nincs másik szobával összekötve
  ET.twinOf = function (home, id) {
    var l = (home.links || []).filter(function (x) { return x.type === 'ajto' && (x.a === id || x.b === id); })[0], t = l && lookup(home.rooms, 'openings', l.a === id ? l.b : l.a);
    return t ? { link: l, room: t.room, opening: t.item } : null;
  };

  var SHARED = ['type', 'width', 'height', 'hinge', 'swing'], FLIP = { bal: 'jobb', jobb: 'bal', be: 'ki', ki: 'be' };
  function known(v) { return v === undefined ? null : v; }
  function flip(key, v) { return key === 'hinge' || key === 'swing' ? FLIP[v] || null : v; }
  // A közös adat írása mindkét oldalon; value az id nyílás szobájából nézve. Össze nem kötött nyílásnál csak azt írja. Igaz, ha változott valami
  ET.setShared = function (home, id, key, value) {
    var me = lookup(home.rooms, 'openings', id).item, t = ET.twinOf(home, id), n = 0;
    function put(o, v) { if (known(o[key]) !== v) { o[key] = v; n++; } }
    put(me, value); if (t) put(t.opening, flip(key, value)); return n > 0;
  };
  // Amiben a közös ajtó két oldala eltér: [{ key, here, there }], mindkettő az a oldaláról nézve. A program nem dönt, a felhasználó választ.
  ET.twinDiffs = function (a, b) {
    var door = a.type === 'ajto' && b.type === 'ajto';
    return SHARED.map(function (k) { return { key: k, here: known(a[k]), there: flip(k, known(b[k])) }; })
      .filter(function (d) { return d.here !== d.there && (door || d.key !== 'hinge' && d.key !== 'swing'); });
  };

  function addLink(home, l) { l.id = uid(); (home.links = home.links || []).push(l); return l; }
  /* Két szobában felvett nyílás ugyanaz az ajtó. Ami csak az egyik oldalon ismert, az a másikra is átkerül; amiben eltérnek, az marad, és kérdés lesz (twinDiffs).
     A korábbi párjukat elengedik. */
  ET.linkDoors = function (home, a, b) {
    var A = lookup(home.rooms, 'openings', a), B = lookup(home.rooms, 'openings', b);
    if (!A || !B || A.room === B.room || A.item.type === 'ablak' || B.item.type === 'ablak') return null;
    home.links = (home.links || []).filter(function (l) { return l.type !== 'ajto' || [l.a, l.b].indexOf(a) < 0 && [l.a, l.b].indexOf(b) < 0; });
    SHARED.forEach(function (k) {
      var x = known(A.item[k]), y = known(B.item[k]); if (x === null && y !== null) A.item[k] = flip(k, y); if (y === null && x !== null) B.item[k] = flip(k, x);
    });
    return addLink(home, { type: 'ajto', a: a, b: b, thick: null });
  };
  // A túloldalon még nincs felvéve: ott is létrejön a wall falon, ugyanazzal a mérettel. A helyét (left) a túloldalról mérve kell megadni
  ET.linkToWall = function (home, a, wall) {
    var W = lookup(home.rooms, 'walls', wall), o = { type: lookup(home.rooms, 'openings', a).item.type, wall: wall }; if (!W) return null;
    o = ET.newOpening(W.room, o); W.room.openings.push(o); return ET.linkDoors(home, a, o.id);
  };
  // Kézi igazítás. data: { a, b, end, shift, thick }, lásd a fájl elején
  ET.linkWalls = function (home, data) { return addLink(home, { type: 'fal', a: data.a, b: data.b, end: data.end, shift: data.shift, thick: known(data.thick) }); };

  // A falvastagságként már megadott értékek, a legutóbbi elöl. A program csak felajánlja őket
  ET.knownThick = function (home) {
    return [known(home.thick)].concat((home.links || []).map(function (l) { return l.thick; }).reverse()).filter(function (v, i, l) { return v !== null && l.indexOf(v) === i; });
  };

  // A lakás nyílásai, a közös ajtó csak egyszer: [{ type, room, opening, twin: { link, room, opening } vagy null }]
  ET.homeOpenings = function (home) {
    var out = [], seen = {};
    home.rooms.forEach(function (r) { r.openings.forEach(function (o) {
      if (seen[o.id]) return; var t = ET.twinOf(home, o.id); if (t) seen[t.opening.id] = true;
      out.push({ type: o.type, room: r, opening: o, twin: t });
    }); });
    return out;
  };

  // r negyedfordulat az óramutató járása szerint
  function turned(p, r) { for (r = (r % 4 + 4) % 4; r; r--) p = { x: 0 - p.y, y: p.x }; return { x: p.x, y: p.y }; }
  function turnShape(s, r) {
    if (!r) return s;
    return { corners: s.corners.map(function (c) { return turned(c, r); }), area: s.area, gap: turned(s.gap, r), error: s.error, walls: s.walls.map(function (w) {
      return { id: w.id, len: w.len, from: turned(w.from, r), to: turned(w.to, r), dir: turned(w.dir, r), inside: turned(w.inside, r) };
    }) };
  }
  function dirNo(v) { return v.x ? (v.x > 0 ? 0 : 2) : v.y > 0 ? 1 : 3; }

  var LINK_NAME = { ajto: 'Ajtó', atjaro: 'Átjáró', fal: 'Falhoz igazítás' };
  /* Egy kötés a számoláshoz: { a, b: { i: a szoba sorszáma, wall: a fala a szoba alakjában, at: ennyire a fal bal sarkától }, thick }.
     A két pont egymással szemben van, a falvastagság a távolságuk. Ha még hiányzik hozzá adat: { miss: szöveg } */
  function anchor(rooms, shapes, l) {
    var e = ends(rooms, l), miss = [], out = { thick: l.thick || 0 };
    ['a', 'b'].forEach(function (k) {
      var i = rooms.indexOf(e[k].room), o = e[k].item, id = l.type === 'fal' ? l[k] : o.wall, name = ET.roomLabel(rooms, e[k].room), w = shapes[i].walls.filter(function (x) { return x.id === id; })[0];
      out[k] = { i: i, wall: w, at: 0 };
      if (l.type === 'ajto' && !id) miss.push(name + ': melyik falon van'); else if (!w) miss.push(name + ': a szoba méretei');
      if (l.type !== 'ajto') return;
      if (o.left === null) miss.push(name + ': milyen messze van a bal saroktól');
      if (o.width === null && k === 'a' || o.width === null && e.a.item.width !== null) miss.push('a szélessége');
    });
    if (l.type === 'fal' && (!l.end || l.shift === null)) miss.push('az eltolása');
    if (miss.length) return { miss: miss.join('; ') };
    // az a bal széle a b felől nézve a jobb szél. Eltérő szélességnél, amíg nincs eldöntve, a közepük kerül egymás elé
    if (l.type === 'ajto') { out.a.at = e.a.item.left; out.b.at = e.b.item.left + Math.round((e.a.item.width + e.b.item.width) / 2); }
    else if (l.end === 'bal') { out.a.at = l.shift; out.b.at = out.b.wall.len; } else out.a.at = out.a.wall.len + l.shift;
    return out;
  }
  // A to szoba helye a from szoba helyéből: { rot, x, y }
  function placeBy(from, to, thick, pos) {
    var w = from.wall, rot = (dirNo(w.dir) + pos.rot + 6 - dirNo(to.wall.dir)) % 4;
    var p = turned({ x: w.from.x + w.dir.x * from.at - w.inside.x * thick, y: w.from.y + w.dir.y * from.at - w.inside.y * thick }, pos.rot);
    var q = turned({ x: to.wall.from.x + to.wall.dir.x * to.at, y: to.wall.from.y + to.wall.dir.y * to.at }, rot);
    return { rot: rot, x: pos.x + p.x - q.x, y: pos.y + p.y - q.y };
  }

  /* A szobák helye az alaprajzon. Nem módosít semmit, és semmi nem tárolódik belőle. Minden méret mm, felülnézet, y lefelé nő.
       rooms:  a rajzolható szobák, az eredeti sorrendben: [{ room, shape, x, y, rot, group }]
               shape: az ET.roomShape eredménye, már elforgatva. A (0, 0) most is az 1. fal eleje, ez a rajzon az (x, y) pontba kerül,
                      tehát egy pont helye: x + shape.walls[i].from.x. Az ET.openingPlace, roomBox, roomCore ezzel a shape-pel hívható.
                      A fal from vége továbbra is a szobából nézve bal sarok, a dir és az inside is el van forgatva.
               rot:   0–3 negyedfordulat az óramutató járása szerint
               group: az egymáshoz illesztett szobáké azonos; a csoportok egymás mellett, átfedés nélkül állnak. A kézzel rajzolt szobák egy
                      csoport, a tárolt helyükön (ott negatív is lehet); a többi csoport melléjük kerül
               part:  az ajtóval vagy igazítással összekötött szobáké azonos; fixed: kézzel rajzolt, vagy ilyennel van összekötve
       w, h:   a teljes rajz mérete
       doors:  a közös ajtók és átjárók, mindegyik egyszer: [{ link, type, a, b: { room, opening }, thick, joined, box }]
               link: a kötés azonosítója; thick: null, ha még nem ismert
               joined: a két oldala a rajzon pontosan egymással szemben van
               box: { x, y, w, h } az ajtónyílás a két falsík között, ha joined; ismeretlen vastagságnál az egyik mérete 0
               A nyílás maga mindkét szoba openings listájában is ott van. Ami egyszer kell (ajtólap): annál, ahol a swing 'be'.
       issues: [{ code, level, title, text, link, rooms: [azonosítók], … }]
               'hianyos'   (warn):  a kötéshez még hiányzik adat, ezért a két szobát nem illeszti össze
               'vastagsag' (warn):  nincs megadva a falvastagság; a két szoba addig fal nélkül ér össze.
                                    walls: [falak], ha a két szoba csak egymás mellé van rajzolva, nincs összekötve
               'elter'     (warn):  a közös ajtó két oldalán más a méret vagy a nyitás
               'hurok'     (error): a körbeért kötések nem adnak ki közös helyet. A korábban megadott kötések érvényesek, ez nem.
                                    along, across: az eltérés a fal mentén és rá merőlegesen, mm; from, to: hol lenne, illetve hol van a rajzon
               'atfed'     (error): két szoba egymásba lóg; box: a legnagyobb közös téglalapjuk a rajzon
               Ha az úton hiányzik egy falvastagság, a két utóbbi is csak warn, mert attól még változhat.
     keep: egy szoba azonosítója: ha kézzel rajzolt, ő marad a tárolt helyén, a vele összekötöttek igazodnak hozzá; különben a legkorábban felvett */
  ET.ROOM_GAP = 500; // csak a rajzon: két külön álló csoport közti üres hely, mm
  ET.homeLayout = function (rooms, links, keep) {
    var G = ET.ROOM_GAP, out = { rooms: [], w: 0, h: 0, doors: [], issues: [] }, shapes = rooms.map(ET.roomShape), pos = [], used = [], checks = [];
    rooms.forEach(function (r, i) { pos.push({ g: i, rot: 0, x: 0, y: 0 }); });
    function name(i) { return ET.roomLabel(rooms, rooms[i]); }
    // a két szobát összekötő, felhasznált kötések
    function route(a, b, not) {
      if (a === b) return [];
      for (var k = 0; k < used.length; k++) {
        var u = used[k], next = u.a.i === a ? u.b.i : u.b.i === a ? u.a.i : -1; if (next < 0 || not.indexOf(u) >= 0) continue;
        var rest = route(next, b, not.concat(u)); if (rest) return [u].concat(rest);
      }
      return null;
    }
    function unsure(a, b) { return (route(a, b, []) || []).some(function (u) { return u.link.thick === null; }); }
    var LATER = ' Hiányzik még egy falvastagság, attól ez változhat.';

    (links || []).forEach(function (l) {
      var e = ends(rooms, l); if (!e.a || !e.b || e.a.room === e.b.room) return;
      var n = anchor(rooms, shapes, l), kind = l.type === 'fal' ? 'fal' : e.a.item.type || 'ajto', it = { link: l.id, rooms: [e.a.room.id, e.b.room.id] };
      n.title = (LINK_NAME[kind] || 'Nyílás') + ', ' + [e.a, e.b].map(function (x) { return ET.roomLabel(rooms, x.room); }).join(' – '); n.link = l;
      function issue(code, level, text, more) { var x = { code: code, level: level, title: n.title, text: text, link: it.link, rooms: it.rooms }; for (var k in more) x[k] = more[k]; out.issues.push(x); }
      var door = l.type === 'ajto' ? { link: l.id, type: kind, a: { room: e.a.room, opening: e.a.item }, b: { room: e.b.room, opening: e.b.item }, thick: l.thick, joined: false, box: null } : null;
      if (door) out.doors.push(door);
      if (door && ET.twinDiffs(e.a.item, e.b.item).length) {
        var d = ET.twinDiffs(e.a.item, e.b.item).filter(function (x) { return x.key === 'width' && x.here !== null && x.there !== null; })[0];
        issue('elter', 'warn', d ? 'a szélessége a két oldalon nem egyforma: ' + centi(d.here) + ' és ' + centi(d.there) + '. Válaszd ki, melyik a jó.' : 'a két oldalon felvett adatai nem egyeznek. Válaszd ki, melyik a jó.');
      }
      if (l.thick === null) issue('vastagsag', 'warn', 'hiányzik a falvastagság. A két szoba addig fal nélkül ér össze a rajzon.');
      if (n.miss) { issue('hianyos', 'warn', 'a két szoba még nincs összeillesztve, hiányzik: ' + n.miss + '.'); return; }

      var A = pos[n.a.i], B = pos[n.b.i];
      if (A.g !== B.g) {
        // az a csoport marad a helyén, amelyikben a korábban felvett szoba van; a másik egészben fordul és mozdul
        var stay = A.g < B.g, move = stay ? B : A, to = stay ? placeBy(n.a, n.b, n.thick, A) : placeBy(n.b, n.a, n.thick, B), g = move.g, old = { rot: move.rot, x: move.x, y: move.y };
        pos.forEach(function (p) {
          if (p.g !== g) return;
          var v = turned({ x: p.x - old.x, y: p.y - old.y }, to.rot - old.rot + 4);
          p.g = stay ? A.g : B.g; p.rot = (p.rot + to.rot - old.rot + 4) % 4; p.x = to.x + v.x; p.y = to.y + v.y;
        });
        used.push(n); if (door) door.joined = true;
      } else checks.push(function () { // a helyek csak a végén véglegesek
        var want = placeBy(n.a, n.b, n.thick, A), w = turned(n.a.wall.dir, A.rot), loose = unsure(n.a.i, n.b.i) || l.thick === null;
        function spot(end, p, out) { var q = turned({ x: end.wall.from.x + end.wall.dir.x * end.at - end.wall.inside.x * out, y: end.wall.from.y + end.wall.dir.y * end.at - end.wall.inside.y * out }, p.rot); return { x: p.x + q.x, y: p.y + q.y }; }
        var from = spot(n.a, A, n.thick), at = spot(n.b, B, 0), dx = at.x - from.x, dy = at.y - from.y, t;
        if (want.rot === B.rot && !dx && !dy) { if (door) door.joined = true; return; }
        var along = Math.abs(dx * w.x + dy * w.y), across = Math.abs(dx * w.y - dy * w.x), parts = [along ? 'a fal mentén ' + centi(along) : '', across ? 'a falra merőlegesen ' + centi(across) : ''].filter(Boolean).join(', ');
        t = (want.rot === B.rot ? 'a két oldala nem ér össze: ' + parts + ' az eltérés.' : 'a két fal a rajzon nem egymással szemben áll' + (parts ? ', az eltérés ' + parts : '') + '. Ellenőrizd, melyik falon van.') +
          ' A rajz a korábban megadott kötéseket követi.';
        issue('hurok', loose ? 'warn' : 'error', t + (loose ? LATER : ''), { along: along, across: across, from: from, to: at, pair: [n.a.i, n.b.i] });
      });
    });
    // a kézzel rajzolt rész egészben a tárolt helyére kerül
    var fixed = {}; rooms.forEach(function (r, i) { var g = pos[i].g; if (r.at && shapes[i].walls.length && (fixed[g] === undefined || r.id === keep)) fixed[g] = i; });
    Object.keys(fixed).forEach(function (g) {
      var i = fixed[g], at = rooms[i].at, old = { rot: pos[i].rot, x: pos[i].x, y: pos[i].y };
      pos.forEach(function (p) { if (p.g !== pos[i].g) return; var v = turned({ x: p.x - old.x, y: p.y - old.y }, at.rot - old.rot + 4); p.rot = (p.rot + at.rot - old.rot + 4) % 4; p.x = at.x + v.x; p.y = at.y + v.y; });
    });
    function drawn(i) { return fixed[pos[i].g] !== undefined; }
    function block(i) { return drawn(i) ? 'kezi' : pos[i].g; }
    checks.forEach(function (f) { f(); });

    // a csoportok egymás mellé, a méretük szerint nagyjából négyzetes elrendezésben, telefonon így a legnagyobb
    var sum = 0, x = 0, y = 0, tall = 0, list = [], by = {};
    rooms.forEach(function (r, i) {
      if (!shapes[i].walls.length) return;
      var p = pos[i], s = turnShape(shapes[i], p.rot), b = ET.roomBox(r, s), g = by[block(i)];
      if (!g) { g = by[block(i)] = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity, no: list.length }; list.push(g); }
      g.l = Math.min(g.l, p.x + b.l); g.t = Math.min(g.t, p.y + b.t); g.r = Math.max(g.r, p.x + b.r); g.b = Math.max(g.b, p.y + b.b);
      out.rooms.push({ room: r, shape: s, x: p.x, y: p.y, rot: p.rot, group: g.no, part: p.g, fixed: drawn(i), i: i });
    });
    var hand = by.kezi, side = { x: 0, y: 0 }; list.forEach(function (g) { g.w = g.r - g.l; g.h = g.b - g.t; });
    if (hand) { hand.dx = hand.dy = 0; list = list.filter(function (g) { return g !== hand; }); side = hand.w > hand.h ? { x: hand.l, y: hand.b + G } : { x: hand.r + G, y: hand.t }; }
    list.forEach(function (g) { sum += (g.w + G) * (g.h + G); });
    var width = list.reduce(function (m, g) { return Math.max(m, g.w); }, Math.sqrt(sum));
    list.forEach(function (g) {
      if (x && x + g.w > width) { x = 0; y += tall + G; tall = 0; }
      g.dx = side.x + x - g.l; g.dy = side.y + y - g.t;
      out.w = Math.max(out.w, x + g.w); out.h = Math.max(out.h, y + g.h); tall = Math.max(tall, g.h); x += g.w + G;
    });
    if (hand) { out.w = hand.w > hand.h ? Math.max(hand.w, out.w) : hand.w + (out.w ? G + out.w : 0); out.h = hand.w > hand.h ? hand.h + (out.h ? G + out.h : 0) : Math.max(hand.h, out.h); }
    function shift(i) { return by[block(i)]; }
    out.rooms.forEach(function (it) { var g = shift(it.i); it.x += g.dx; it.y += g.dy; });
    out.issues.forEach(function (e) {
      if (!e.pair) return; var g = shift(e.pair[0]); delete e.pair;
      e.from = { x: e.from.x + g.dx, y: e.from.y + g.dy }; e.to = { x: e.to.x + g.dx, y: e.to.y + g.dy };
    });
    function item(room) { return out.rooms.filter(function (it) { return it.room === room; })[0]; }
    out.doors.forEach(function (d) {
      if (!d.joined) return;
      var pts = [d.a, d.b].map(function (e) { var it = item(e.room), w = it.shape.walls.filter(function (v) { return v.id === e.opening.wall; })[0]; return [e.opening.left, e.opening.left + e.opening.width].map(function (at) { return { x: it.x + w.from.x + w.dir.x * at, y: it.y + w.from.y + w.dir.y * at }; }); });
      pts = pts[0].concat(pts[1]); var xs = marks(pts.map(function (p) { return p.x; })), ys = marks(pts.map(function (p) { return p.y; }));
      d.box = { x: xs[0], y: ys[0], w: xs[xs.length - 1] - xs[0], h: ys[ys.length - 1] - ys[0] };
    });

    // átfedés: csak az egymáshoz illesztett, összezáró szobák között lehet
    out.rooms.forEach(function (a, k) { out.rooms.slice(k + 1).forEach(function (b) {
      if (a.group !== b.group || a.shape.area === null || b.shape.area === null) return;
      function all(key) { return marks([a, b].reduce(function (l, it) { return l.concat(it.shape.corners.map(function (c) { return it[key] + c[key]; })); }, [])); }
      var box = largest(all('x'), all('y'), function (x, y) { return within(a.shape, x - a.x, y - a.y) && within(b.shape, x - b.x, y - b.y); }); if (!box) return;
      var loose = unsure(a.i, b.i);
      out.issues.push({ code: 'atfed', level: loose ? 'warn' : 'error', title: name(a.i) + ' – ' + name(b.i), link: null, rooms: [a.room.id, b.room.id], box: box,
        text: 'a két szoba egymásba lóg ' + centi(Math.min(box.w, box.h)) + '-rel, ' + centi(Math.max(box.w, box.h)) + ' hosszan. ' + (route(a.i, b.i, []) ? 'Ellenőrizd a méreteket és az ajtók helyét.' : 'Húzd arrébb az egyiket, vagy ellenőrizd a méreteket.') + (loose ? LATER : '') });
    }); });
    // egymás mellé rajzolt, össze nem kötött szobák közös fala: a vastagsága a távolságuk, 0-nál még nem ismert. Két szoba között egyszer
    var pairs = {}; if (hand) ET.wallContacts(out).sort(function (a, b) { return b.hi - b.lo - a.hi + a.lo; }).forEach(function (c) {
      var a = c.a.item, b = c.b.item, id = a.i + '-' + b.i; if (c.gap || pairs[id] || !a.fixed || !b.fixed || a.part === b.part || out.issues.some(function (e) { return e.code === 'atfed' && e.rooms[0] === a.room.id && e.rooms[1] === b.room.id; })) return;
      pairs[id] = true; out.issues.push({ code: 'vastagsag', level: 'warn', title: name(a.i) + ' – ' + name(b.i), text: 'hiányzik a falvastagság. A két szoba addig fal nélkül ér össze a rajzon.', link: null, rooms: [a.room.id, b.room.id], walls: [c.a.id, c.b.id] });
    });
    out.rooms.forEach(function (it) { delete it.i; });
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
