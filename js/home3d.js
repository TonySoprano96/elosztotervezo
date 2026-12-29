/* Lakástervező – a lakás 3D nézete, külső könyvtár nélkül.
   Két része van: a modell és a felületei képernyő nélkül is kiszámolhatók (tests/home.test.js), a megjelenítő csak böngészőben él.

   ET.home3d(rooms, links, only, fittings) → modell. Semmit nem módosít, és semmi nem tárolódik belőle. A helyek az ET.homeLayout rajzáé (mm, y lefelé),
   a z a kész padlótól felfelé. only: egyetlen szoba azonosítója; ilyenkor csak az a szoba, a saját falaival és nyílásaival.
     rooms:    [{ id, name, x, y: a neve helye, height, temp: a magasság ideiglenes, closed: van padlója }]
     openings: [{ id, twin, type, room, wall, box: { x0, x1, y0, y1, z0, z1 } a nyílás a falban, temp: van benne ideiglenes méret,
                  leaf: { hinge, tip, room: ahová nyílik }, vagy null }]  – a közös ajtó egyszer szerepel, twin a túloldali nyílás azonosítója
     parts:    [{ kind: 'tok' | 'lap' | 'kilincs' | 'uveg' | 'parkany', id: a nyílásé, temp, x0 … z1 }] téglatestek; későbbi szerelvény is így adható hozzá
     fittings: [{ id, kind, room, wall: a fal azonosítója vagy null, x, y, z, temp }] a kirajzolt szerelvények helye; a testük a parts-ban: kind 'szerelveny', col: a színe, edge: élekkel,
               round: { ax: tengely (0–2), r0, r1 } hengeres vagy kúpos test
     issues:   [{ level, title, text, room, opening, fitting, link, what }] – ami hiányzik vagy hibás, és ezért nem vagy csak jelképesen látszik
     box:      { x0, x1, y0, y1, z0, z1 } az egész befoglalója
     at(x, y, z): 'fal' | 'padlo' | null – mi van ezen a ponton
   ET.home3dPipes(home, only) → { parts: [{ pipe: a cső azonosítója, size: a mérete, ha meg van adva, leg: hányadik része az ET.pipeShape legs listájában, on: 'fal' | 'aljzat' | 'fodem', from, to: { x, y, z } }],
     issues: ami miatt egy része nem rajzolható }. only: csak a szobába eső rész.
   ET.home3dHome(home, only) → az ET.home3d modellje a csövekkel együtt; ezt mutatja a kép. Benne pipes: az ET.home3dPipes parts listája, az issues-ban a csövek hibái is, tubes: csövenként az eredmény, az újrahasználáshoz.
     zones: [{ id, kind, room, x, y, box: { x0, y0, x1, y1 }, fits }] a megjelölt helyek (kád, zuhany, WC, más), a testük a parts-ban: kind 'hely'.
     Az ET.home3d önmagában cső és megjelölt hely nélküli modellt ad (pipes: []).
   ET.home3dMesh(modell, színek, eltérés) → a kirajzolandó háromszögek és élek; eltérés: csak az, ami az ET.home3dChange szerint megváltozott.

   Mozgatás húzás közben. A terv (p.home) közben nem változik: a hívó a lakás egy másolatát változtatja, és annak a képét kéri.
   Home3D.move(home, { kind, id, room }) → a másolat képe a következő képkockában; ha közben újabb hívás jön, csak az utolsó készül el, ezért minden ujjmozdulatnál hívható.
     kind: 'szerelveny' | 'nyilas' | 'fal' | 'cso' | 'hely' (megjelölt hely: csak a p.home.zones tér el), id: a mozgatott elemé, room: a szobája (falnál kell, a fal azonosítója csak a szobán belül egyedi). Szerelvénynél csak ez és a mates listában lévők (a vele mozgó dugalj, kapcsoló), csőnél egyetlen szerelvény sem térhet el
     az eredetitől, de a csövek mindkettőnél bárhogyan; a szoba, a fal és a nyílás ilyenkor a régi. A többinél bármi, ami vele mozog. A home-ot a kirajzolásig nem szabad tovább írni. A kamera és a képkivágás közben nem mozdul. Közben a Home3D.view().model a mozgó állapot modellje, moving: true.
     false: most nem lehet (nincs kép, vagy a mozdulat félbeszakadt); a hívó ilyenkor hagyja abba a mozdulatot, és hívja a cancel-t (vagy a drop-ot); addig minden további move is false.
   Home3D.drop() → elengedés: az utoljára kért állapot teljes képe elkészül, a kamera a helyén marad. true: a hívó most írja a tervbe ugyanezt a lakást (commitOp); az utána jövő Home3D.show(p.home) már nem számol újra.
     false: nem volt mit elengedni, vagy közben elveszett a rajzfelület; ilyenkor az eredeti kép áll, és a terv sem változhat.
   Home3D.cancel() → elvetés: az eredeti kép áll vissza, újraszámolás nélkül. Ugyanez történik webglcontextlost, bezárás, másik szoba választása vagy a terv közbeni megváltozása esetén.
   A két lépés, amelyből a move áll; képernyő nélkül is hívható, és semmit nem módosít:
   ET.home3dMove(modell, home, mit) → a megváltozott lakás modellje; szerelvénynél csak az és a vele mozgók készülnek újra. Az issues-ban más elem új hibája ilyenkor nem szerepel.
   ET.home3dChange(régi, új) → { walls: más a falak rácsa, shade: más az árnyék, skip: { név: true } ami a régi képből kimarad,
     shift: { név: [dx, dy, dz] } ami ugyanaz, csak arrébb van: a kész háromszögei eltolva rajzolódnak, parts: a testek, amelyeket újra el kell készíteni, pipes: más valamelyik cső }.
     A név: 's' + szerelvény, 'n' + nyílás, 'h' + megjelölt hely, 'fal', 'arnyek'. Új fajta test a parts-ba kerül, és az ownerOf ad neki nevet; a többi magától működik.
   A csövek húzás közben: minden képkockában a másolat csövei látszanak, bármelyik fajta mozog, a méretük felirata is velük megy. A szerelvényhez kötött cső vége magától követi, mert a helye a szerelvényéből számolódik; a letett
     töréspontokat a hívó mozgatja a másolatban. Csak az a cső számolódik újra, amelyiknek más a nyomvonala, egy megállója vagy annak a fala; a többi része a régi modellé. A képen a csövek vonalak, kevés számból állnak: ha
     bármelyik más, mindegyik a mozgó rész saját tárolójába kerül, az álló képé érintetlen marad. Így a rajzolási sorrendjük is ugyanaz, mint a teljes képen.
   A körök színe és kiemelése (a Home3D.show look adata) nem része a modellnek: a teljes kép készítésekor csövenként és szerelvényenként egyszer számolódik ki (colorsOf), és húzás közben ugyanaz marad, mert a terv
     sem változik. A körszámok a szerelvényükkel, a cső felirata a csővel együtt mozog. Ha elengedés után más lesz egy elem köre, azt a következő show rajzolja át; ha közben csak a szín vagy a kiemelés változik,
     a kamera a helyén marad, és a mozdulat folytatható.
   Az ET.home3dMesh színei között a fade: { szerelvény: true } a halványan rajzolt szerelvényeket jelöli.

   Szerkesztés: a mozdulatokat és a kijelölést a Home3D.show edit objektuma kezeli (js/home3d-edit.js); itt csak a kamera mozog, és minden mutató nyilvántartása (ps) itt van:
     down(x, y, fajta) → true: a mozdulat az övé, a kamera áll; utána move(x, y), up(x, y); tap(x, y): koppintás máshol (SLOP képpontnál kisebb elmozdulás); stop(): félbeszakadt (második ujj, megszakítás, bezárás);
     frame(): a képkocka elején, itt kérhet Home3D.move-ot; paint(view, lent van-e ujj): a kirajzolás után; escape() → true: ő kezelte.
   snap(átváltja-e) → be van-e kapcsolva az igazodás.
   Home3D.look() → a nézet { yaw, pit, zoom, pan }, look(nézet): visszaállítja. Home3D.ask(): új képkocka kérése, Home3D.pan(dx, dy): eltolás képpontban, Home3D.keep([x, y, z], sx, sy): úgy tolja el a képet, hogy a hely a most érvényes képméretben az (sx, sy) képpontra essen.

   Kamera és találat; a képernyőpont mindig CSS-képpont a kép bal felső sarkától, a hely mindig mm az ET.homeLayout rajzán, kerekítés nélkül.
   ET.home3dCamera(box, { yaw, pit, zoom, pan: [x, y] }, w, h) → kamera { r, u, c: jobbra, fel, a néző felé; T: a nézett pont; d: a távolsága; near: ennél közelebb nincs kép;
     fo: nagyítás; w, h: a kép mérete; mm: egy képpont mm-ben a T távolságában; xray: röntgen (a view.xray); sp, dir, flat, at, L: a nézésirány és a nézett hely az eltoláshoz, az ET.home3dAlpha-hoz és a fényhez }
   ET.home3dSpot(kamera, [x, y, z]) → [sx, sy], vagy null, ha a pont a néző mögött van
   ET.home3dRay(kamera, sx, sy) → sugár { o: a szem helye, d: irány (egységvektor), near, far: a sugáron ettől eddig van kép }
   ET.home3dOn(modell, sugár, hol) → hol metszi a sugár a megadott síkot; húzáshoz. A sík a széleinél tovább tart, a kilógást az inside mutatja. null: nem metszi.
     hol: { room, wall } a fal szoba felőli síkja → { x, y, z, room, wall, at: a fal bal sarkától, height: a padlótól, inside }
          { room, on: 'padlo' | 'mennyezet' } → { x, y, z, room, inside: a szobán belül van }, vagy { z } bármilyen vízszintes sík → { x, y, z }
   ET.home3dFace(modell, kamera, sx, sy) → az első tömör felület, elemek nélkül; ET.home3dOutline(modell, kamera, id) → egy szerelvény vagy nyílás körvonala a képen (a közös ajtó bármelyik azonosítójával)
   ET.home3dPick(modell, kamera, sx, sy, { radius: a kis elemek és a csövek köre, alapból 22, hidden: { felület: true } a most nem látszó csövek, a Home3D.view().hidden, places: true: a megjelölt helyek (kind: 'hely') is; nélküle átnéz rajtuk }) → mi van az ujj alatt; null: semmi
     { kind: 'szerelveny' | 'nyilas' | 'cso' | 'fal' | 'padlo', id: az elemé, a csőé, a falé vagy a szobáé, room, wall: azonosító vagy null (a padló szoba nélkül: az aljzat széle),
       x, y, z: a megérintett pont, at, height: ugyanez a falon, a bal saroktól és a padlótól (fal nélkül null), part: az elem megérintett része (a parts kind-ja, vagy 'nyilas'), vagy null,
       off: hány képpontra van az ujjtól (0: pontosan alatta), clear: áttetsző fal, item: az elem a modell fittings, openings vagy rooms listájából, falnál null,
       through: az előtte lévő áttetsző falak ugyanilyen alakban, elölről hátra }
     Csőnél ezen kívül: x, y, z: a cső középvonalának az ujjhoz a képen legközelebbi pontja, leg: hányadik része az ET.pipeShape legs listájában, part: a felülete, item: a pipes listából, hid: valami takarja, ezért csak halványan látszik;
       room, wall, at, height: falban futó résznél a fal, amelyiknek a síkjában van, máshol csak a room, vagy null (két szoba között).
     Sorrend: tömör elem, majd nyílás üvege vagy üres része, majd cső, majd tömör fal és padló, végül áttetsző fal. A cső a takarásban is fogható, mert ott is látszik; a szerelvény a körén belül is megelőzi, a nyílás akkor, ha az ujj rajta áll, vagy közelebb van hozzá. Ami tömör fal, padló vagy másik elem mögött van, az nem találat.
     Szerelvények között az, amelyik fal mögött csak halványan látszik, akkor sem nyer a körön belüli, jól láthatóval szemben, ha az ujj rajta áll.
     Ha az ujj nem pontosan szerelvényen áll, a körön belüli, látható elemek közül a legközelebbi nyer; nyíláson állva csak az a szerelvény, amelynek a közepe közelebb van, mint a nyílásé.
     Röntgennél (kamera.xray) minden fal áttetsző, tehát egyik sem fogja el, ami mögötte van, és semmi sem számít halványnak; a cső mindig látszik (hid: false). A padló ilyenkor is találat, mert mögötte csak cső lehet.

   Röntgen: csak a rajz sorrendje és az áttetszőség más, a modell és a kész háromszögek ugyanazok, ezért ki- és bekapcsolásakor semmi nem készül újra. A rajzolandó részek w jele: 0: nyílás, 1: fal, 2: aljzat és padló, 3: szerelvény.
     Sorrend: ajtók, ablakok tömören; az aljzat fátyla; élek (a hátsó falaké is); a falak fátyla; a csövek mindenen át, teljes színnel; végül a szerelvények, hogy a cső végén is látsszanak. Mindkét fátyol előbb csak mélységet ír, ezért nem halmozódik, és forgatáskor nem villog. */
(function (root) {
  'use strict';
  var ET = root.ET;

  /* Csak a rajzhoz, mm. Egyik sem szakmai érték, a tervbe nem kerülnek be, és számítás nem épül rájuk.
     A height, opening, sill, pane a hiányzó adat helyén áll: ami ezzel készül, az csíkos vagy borostyánszínű, és az issues listában is szerepel. */
  var DRAW = ET.HOME3D_DRAW = { wall: 120, thin: 60, slab: 150, stub: 180, height: 2400, opening: 2000, sill: 900, pane: 1200, fitting: 1200,
    place: { low: 120, kad: 560, tray: 40, shower: 2050, tank: 780, wc: 400, flat: 25 } }; // a megjelölt helyek formája

  function sorted(list) { var a = Float64Array.from(list).sort(), out = []; for (var i = 0; i < a.length; i++) if (!i || a[i] !== a[i - 1]) out.push(a[i]); return out; }
  function metres(mm) { return (mm / 1000).toFixed(mm % 10 ? 3 : 2).replace('.', ',') + ' m'; }
  // Merre van szoba egy falponttól: irányonként egy bit (x+, y+, x−, y−)
  function side(v) { return v.x ? (v.x > 0 ? 1 : 4) : v.y > 0 ? 2 : 8; }
  var TOWARDS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // a bitek sorrendjében

  /* A falak tömör téglalapjai a rajzon, az ET.homeLayout eredményéből; az alaprajz (js/home-ui.js) és a 3D nézet is ebből rajzol.
     only: csak ennek a szobának a falai. → { items: a szobák, sides: az oldalaikkal, rects: [{ x0, x1, y0, y1, item, thin: nincs falvastagság }],
     depth(oldal, lo, hi): a fal vastagsága ott, spot }. A téglalap belelóghat egy szomszéd szobába: ott a szoba az érvényes. */
  ET.homeWalls = function (lay, links, only) {
    var D = DRAW.wall, rects = [];
    function mine(r) { return !only || r.id === only; }
    var sides = [], items = lay.rooms.map(function (it, i) {
      var tops = it.room.openings.map(function (o) { return (o.height || 0) + (o.type === 'ablak' && o.sill || 0); }), temp = it.room.height === null;
      var r = { i: i, room: it.room, group: it.group, closed: it.shape.area !== null, src: it, x: it.x, y: it.y, shape: it.shape, temp: temp, height: temp ? Math.max.apply(null, [DRAW.height].concat(tops.map(function (t) { return t + 100; }))) : it.room.height };
      r.sides = it.shape.walls.map(function (w, n) {
        var flat = !w.dir.x, a = flat ? it.y + w.from.y : it.x + w.from.x, b = flat ? it.y + w.to.y : it.x + w.to.x;
        // axis: a fal ezen a tengelyen fut, lo–hi között; at: a síkja, out: kifelé ez az előjel
        return { item: r, id: w.id, w: w, axis: flat ? 'y' : 'x', lo: Math.min(a, b), hi: Math.max(a, b), at: flat ? it.x + w.from.x : it.y + w.from.y, out: flat ? -w.inside.x : -w.inside.y, start: a, step: flat ? w.dir.y : w.dir.x, n: n };
      });
      sides = sides.concat(r.sides); return r;
    });
    // Ennél közelebb egymással szemben álló falak között egyetlen tömör fal van
    var lim = Math.max.apply(null, [3 * D].concat(lay.rooms.some(function (it) { return it.fixed; }) ? ET.WALL_NEAR : [], (links || []).map(function (l) { return l.thick || 0; })));
    sides.forEach(function (s) {
      s.facing = sides.filter(function (q) { return q !== s && q.item.group === s.item.group && q.axis === s.axis && q.out === -s.out; }).map(function (q) {
        return { lo: Math.max(s.lo, q.lo), hi: Math.min(s.hi, q.hi), gap: (q.at - s.at) * s.out };
      }).filter(function (f) { return f.hi > f.lo && f.gap >= 0 && f.gap <= lim; });
    });
    // A fal vastagsága lo–hi között: ahol másik szoba van a túloldalán, a kettő távolsága, különben a jelképes
    function depth(s, lo, hi) { var f = s.facing.filter(function (f) { return f.hi > lo && f.lo < hi; }).map(function (f) { return f.gap; }); return f.length ? Math.max.apply(null, f) : D; }
    function rect(s, lo, hi, d) { // d = 0: a két szoba fal nélkül ér össze (nincs falvastagság): vékony lap a közös vonalon
      var a = d ? s.at : s.at - DRAW.thin / 2, b = d ? s.at + s.out * d : s.at + DRAW.thin / 2, o = Math.min(a, b), e = Math.max(a, b);
      return s.axis === 'x' ? { x0: lo, x1: hi, y0: o, y1: e } : { x0: o, x1: e, y0: lo, y1: hi };
    }
    function spot(s, u, d) { var c = s.at + s.out * d / 2; return s.axis === 'x' ? { x: u, y: c } : { x: c, y: u }; } // egy pont a falban
    items.forEach(function (r) {
      if (!mine(r.room)) return;
      r.sides.forEach(function (s, i) {
        var bit = side(s.w.inside), marks = sorted([s.lo, s.hi].concat(s.facing.reduce(function (l, f) { return l.concat(f.lo, f.hi); }, [])));
        for (var k = 1; k < marks.length; k++) { var d = depth(s, marks[k - 1], marks[k]), q = rect(s, marks[k - 1], marks[k], d); q.item = r; q.bits = bit; q.thin = !d; rects.push(q); }
        // a kiugró sarok kitöltése
        if (r.room.walls[i].turn !== 'jobb') return;
        var next = r.sides[(i + 1) % r.sides.length], e = s.start + s.step * (s.hi - s.lo), n = next.start, da = depth(s, e - s.step - .5, e - s.step + .5) || DRAW.thin / 2, db = depth(next, n + next.step - .5, n + next.step + .5) || DRAW.thin / 2;
        var u = [e, e + s.step * db].sort(function (a, b) { return a - b; }), v = [s.at, s.at + s.out * da].sort(function (a, b) { return a - b; });
        rects.push(Object.assign(s.axis === 'x' ? { x0: u[0], x1: u[1], y0: v[0], y1: v[1] } : { x0: v[0], x1: v[1], y0: u[0], y1: u[1] }, { item: r, bits: 0, joins: [spot(s, e - s.step * .5, da), spot(next, n + next.step * .5, db)] }));
      });
    });
    return { items: items, sides: sides, rects: rects, depth: depth, spot: spot };
  };

  // Egy téglatest a falhoz képest. u: a fal tengelye mentén, v: a falsíktól kifelé
  function put(list, kind, o, temp, s, u0, u1, v0, v1, z0, z1) {
    var a = s.at + s.out * v0, b = s.at + s.out * v1, x = s.axis === 'x', ul = Math.min(u0, u1), uh = Math.max(u0, u1), vl = Math.min(a, b), vh = Math.max(a, b);
    list.push({ kind: kind, id: o.id, temp: temp, z0: z0, z1: z1, x0: x ? ul : vl, x1: x ? uh : vh, y0: x ? vl : ul, y1: x ? vh : uh });
  }

  // ---- Egy szerelvény ---- a mérete csak rajzi
  function shownItem(m, rooms, items, f) { // a szobája a rajzon; null: nem látszik
    if (m.only && f.room !== m.only) return null; return items.filter(function (x) { return x.room.id === f.room; })[0] || (rooms.some(function (r) { return r.id === f.room; }) ? { room: null } : null);
  }
  function fittingIssue(m, rooms, it, f, e) {
    var r = it.room || rooms.filter(function (x) { return x.id === f.room; })[0];
    ET.fittingIssues({ rooms: rooms }, f).forEach(function (x) { m.issues.push({ level: x.level, title: ET.fittingName(f) + ', ' + ET.roomLabel(rooms, r), text: x.text + (it.room && !e ? ' Addig itt nem látszik.' : ''), what: 'fitting', room: r.id, fitting: f.id }); });
  }
  function addFitting(m, e) { m.made[e.row.id] = e; m.fittings.push(e.row); for (var i = 0; i < e.parts.length; i++) m.parts.push(e.parts[i]); }
  // → { row: a fittings sora, parts: a testei, sig: ami a testeket meghatározza }; null: nem rajzolható. Ha a base modellben ugyanígy áll, az ottani testek maradnak
  function placeFitting(it, f, base) {
    var p = it.room && ET.fittingPlace(it.src, f), wall = f.on === 'fal'; if (!p) return null;
    var s = wall ? it.sides.filter(function (x) { return x.id === f.wall; })[0] : null, temp = wall ? f.height === null : it.temp, z = wall ? (temp ? Math.min(DRAW.fitting, it.height) : f.height) : it.height, u = wall ? s.start + s.step * f.at : 0, n = f.count || 1;
    var sig = [f.kind, n, p.x, p.y, z, temp, wall ? s.axis + s.step + s.out : ''].join(' '), was = base && base.made[f.id], list = [], i;
    var row = { id: f.id, kind: f.kind, room: it.room.id, wall: wall ? f.wall : null, x: p.x, y: p.y, z: z, temp: temp }; if (was && was.sig === sig) return { row: row, parts: was.parts, sig: sig };
    function last(col, edge) { var q = list[list.length - 1]; q.col = col; q.edge = !!edge; return q; }
    // du: a fal mentén, v: a faltól befelé, dz: a középtől felfelé
    function slab(col, u0, u1, v0, v1, z0, z1, edge) { put(list, 'szerelveny', f, temp, s, u + s.step * u0, u + s.step * u1, -v1, -v0, Math.max(0, z + z0), z + z1); return last(col, edge); }
    function disc(col, r0, r1, v0, v1, du, dz) { slab(col, (du || 0) - Math.max(r0, r1), (du || 0) + Math.max(r0, r1), v0, v1, (dz || 0) - Math.max(r0, r1), (dz || 0) + Math.max(r0, r1)).round = { ax: s.axis === 'x' ? 1 : 0, r0: s.out > 0 ? r1 : r0, r1: s.out > 0 ? r0 : r1 }; } // r0: a falnál, r1: a vége
    function drop(col, r0, r1, z0, z1) { var R = Math.max(r0, r1); list.push({ kind: 'szerelveny', id: f.id, temp: temp, x0: p.x - R, x1: p.x + R, y0: p.y - R, y1: p.y + R, z0: z - z1, z1: z - z0 }); last(col).round = { ax: 2, r0: r1, r1: r0 }; } // z0, z1: a mennyezettől lefelé, r0 fent
    var tool = ET.FITTINGS[f.kind].tool, big = ET.FITTINGS[f.kind].three ? 1.35 : 1;
    if (tool === 'eloszto') { slab('board', -200, 200, 0, 110, -280, 280, true); slab('frame', -178, 178, 110, 120, -255, 255, true); slab('dark', -140, 140, 120, 124, 60, 170, true); slab('dark', -140, 140, 120, 124, -100, 10, true); slab('metal', 145, 160, 120, 138, -30, 30); }
    else if (tool === 'kiselo') { slab('board', -130, 130, 0, 90, -110, 110, true); slab('frame', -115, 115, 90, 98, -95, 95, true); slab('dark', -90, 90, 98, 102, -25, 35, true); }
    else if (tool === 'dugalj') { slab('frame', -36 * n - 6, 36 * n + 6, 0, 12, -42, 42, true); for (i = 0; i < n; i++) { disc('metal', 27, 27, 12, 14, (i - (n - 1) / 2) * 72); disc('dark', 21, 21, 14, 15, (i - (n - 1) / 2) * 72); } }
    else if (tool === 'kapcsolo') { slab('frame', -42, 42, 0, 12, -42, 42, true); if (f.kind === 'csillar') { slab('frame', -29, -2, 12, 19, -29, 29, true); slab('frame', 2, 29, 12, 19, -29, 29, true); } else slab('frame', -29, 29, 12, 19, -29, 29, true); }
    else if (tool === 'lampa') { if (wall) { disc('metal', 55, 55, 0, 22); disc('lamp', 70, 105, 22, 130); } else { drop('metal', 60, 60, 0, 25); drop('dark', 7, 7, 25, 330); drop('lamp', 70, 165, 330, 480); } }
    else if (tool === 'kiallas') { if (wall) { disc('frame', 45 * big, 45 * big, 0, 14); disc('dark', 11 * big, 11 * big, 14, 95); } else { drop('frame', 50 * big, 50 * big, 0, 14); drop('dark', 12 * big, 12 * big, 14, 130); } }
    else if (f.kind === 'doboz') { if (wall) { disc('frame', 52, 52, 0, 14); disc('metal', 36, 36, 14, 16); } else { drop('frame', 60, 60, 0, 16); drop('metal', 40, 40, 16, 19); } }
    else if (wall) slab('metal', -45, 45, 0, 30, -45, 45, true); else drop('metal', 60, 60, 0, 35);
    return { row: row, parts: list, sig: sig };
  }

  // ---- Megjelölt hely (kád, zuhany, WC, más) ---- az alapterülete a tervé (js/home-zone.js), a magassága és a formája csak rajzi (DRAW.place)
  function placeZone(it, z) {
    var b = ET.zoneBox(it, z), back = ET.zoneBack(it, b), X = back.charAt(0) === 'x', far = back.charAt(1) === '1', D = DRAW.place, list = [], W = X ? b.y1 - b.y0 : b.x1 - b.x0, L = X ? b.x1 - b.x0 : b.y1 - b.y0, m = Math.min(W, L), r, i;
    // u: a fal mentén, v: a faltól befelé
    function body(col, u0, u1, v0, v1, z0, z1, edge) { var a = far ? b[back] - v1 : b[back] + v0, c = far ? b[back] - v0 : b[back] + v1, o = X ? b.y0 : b.x0, p = { kind: 'hely', id: z.id, temp: false, col: col, edge: !!edge, z0: z0, z1: z1, x0: X ? a : o + u0, x1: X ? c : o + u1, y0: X ? o + u0 : a, y1: X ? o + u1 : c }; ['x0', 'x1', 'y0', 'y1'].forEach(function (k) { p[k] = Math.round(p[k]); }); list.push(p); return p; } // egész mm: húzáskor így csak eltolódik, nem készül újra
    function disc(col, u, v, r0, r1, z0, z1) { var R = Math.max(r0, r1); body(col, u - R, u + R, v - R, v + R, z0, z1).round = { ax: 2, r0: r0, r1: r1 }; }
    if (z.kind === 'kad') {
      r = Math.min(80, m * .12); body('frame', 0, W, 0, L, 0, D.low, true); body('frame', 0, r, 0, L, D.low, D.kad, true); body('frame', W - r, W, 0, L, D.low, D.kad, true); body('frame', r, W - r, 0, r, D.low, D.kad, true); body('frame', r, W - r, L - r, L, D.low, D.kad, true);
      i = r + m * .2; if (W >= L) disc('metal', i, L / 2, 28, 28, D.low, D.low + 4); else disc('metal', W / 2, i, 28, 28, D.low, D.low + 4);
    } else if (z.kind === 'zuhany') { body('frame', 0, W, 0, L, 0, D.tray, true); r = m * .08; body('board', r, W - r, r, L - r, D.tray, D.tray + 3, true); disc('metal', W / 2, L / 2, 45, 45, D.tray + 3, D.tray + 8); if (L > 400) { disc('metal', W / 2, 40, 12, 12, D.tray, D.shower); body('metal', W / 2 - 10, W / 2 + 10, 40, 260, D.shower - 20, D.shower); disc('metal', W / 2, 260, 90, 60, D.shower - 45, D.shower - 20); } }
    else if (z.kind === 'wc') {
      i = L * .26; r = Math.min(W / 2, (L - i) / 2); body('frame', W * .06, W * .94, 0, i, 0, D.tank, true); body('metal', W / 2 - 35, W / 2 + 35, i / 2 - 20, i / 2 + 20, D.tank, D.tank + 8, true);
      body('frame', W / 2 - r * .75, W / 2 + r * .75, i, L - r, 0, D.wc - 30); disc('frame', W / 2, L - r, r * .72, r, 0, D.wc); disc('dark', W / 2, L - r, r * .72, r * .72, D.wc, D.wc + 2); disc('board', W / 2, L - r, r * .6, r * .6, D.wc + 2, D.wc + 4);
    } else { body('board', 0, W, 0, L, 0, D.flat, true); r = Math.max(60, m / 6); for (i = r; i < W - 20; i += r * 2) body('metal', i, Math.min(W, i + r * .5), 0, L, D.flat, D.flat + 3); }
    return { row: { id: z.id, kind: z.kind, room: z.room, wall: null, x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: 0, box: b, fits: ET.zoneFits(it, b) }, parts: list };
  }
  function addZones(m, home) {
    m.zones = []; ET.zones(home).forEach(function (z) { var it = (!m.only || z.room === m.only) && m.lay.rooms.filter(function (i) { return i.room.id === z.room; })[0], e; if (!it || it.shape.area === null) return; e = placeZone(it, z); m.zones.push(e.row); m.parts = m.parts.concat(e.parts); }); return m;
  }

  // base: egy korábbi modell, amelynek a változatlan szerelvényeit nem kell újra elkészíteni
  ET.home3d = function (rooms, links, only, fittings, base) {
    var lay = ET.homeLayout(rooms, links), D = DRAW.wall, out = { rooms: [], openings: [], fittings: [], parts: [], issues: [], box: null, only: only || null, made: {} }, holes = [], done = {};
    function label(r) { return ET.roomLabel(rooms, r); }
    function issue(level, title, text, more) { var x = { level: level, title: title, text: text }; for (var k in more) x[k] = more[k]; out.issues.push(x); }
    function mine(r) { return !only || r.id === only; }
    var W = ET.homeWalls(lay, links, only), items = W.items, rects = W.rects, depth = W.depth;

    // ---- Nyílások ----
    function known(v) { return v === undefined || v === null ? null : v; }
    function opName(r, o) { var n = r.walls.map(function (w) { return w.id; }).indexOf(o.wall); return label(r) + ', ' + (o.type ? ET.OPENINGS[o.type].name.toLowerCase() : 'nyílás') + (n < 0 ? '' : ' a ' + (n + 1) + '. falon').replace(' a 1.', ' az 1.').replace(' a 5.', ' az 5.'); }
    function sideOf(r, o) { var it = items.filter(function (x) { return x.room === r; })[0]; return it && it.sides.filter(function (s) { return s.id === o.wall; })[0]; }
    function opening(r, o, twin, shared) {
      var name = opName(r, o), ref = { room: r.id, opening: o.id }, s = sideOf(r, o); if (!s) return;
      var bad = ET.openingIssues(r, o).map(function (x) { return [name, x]; }).concat(twin ? ET.openingIssues(twin.room, twin.opening).map(function (x) { return [opName(twin.room, twin.opening), x]; }) : []);
      var stop = bad.filter(function (b) { return b[1].code !== 'magas'; });
      if (stop.length) { stop.forEach(function (b) { issue(b[1].level, b[0], b[1].text + ' Itt addig nem látszik.', Object.assign({ what: 'place' }, ref)); }); return; }
      bad.forEach(function (b) { issue(b[1].level, b[0], b[1].text, Object.assign({ what: 'high' }, ref)); });

      var a = s.start + s.step * o.left, b = a + s.step * o.width, u0 = Math.min(a, b), u1 = Math.max(a, b), d = depth(s, u0, u1), v0 = 0, v1 = d;
      if (shared) { v1 = s.axis === 'x' ? shared.h : shared.w; if (s.axis === 'x') { u0 = shared.x; u1 = u0 + shared.w; } else { u0 = shared.y; u1 = u0 + shared.h; } }
      if (!v1) { v0 = -DRAW.thin / 2; v1 = DRAW.thin / 2; }
      // magasság és parapet; ami hiányzik, ideiglenes
      var win = o.type === 'ablak', lacks = [], H = s.item.height, h = known(o.height), z0 = 0;
      if (win) { z0 = known(o.sill); if (z0 === null) { lacks.push('a parapetmagassága'); z0 = Math.max(0, Math.min(DRAW.sill, H - (h || DRAW.pane) - 100)); } }
      if (h === null) { lacks.push('a magassága'); h = Math.max(100, Math.min(win ? DRAW.pane : DRAW.opening, H - z0 - 100)); }
      var temp = lacks.length > 0, z1 = Math.min(z0 + h, H); z0 = Math.min(z0, z1 - 1);
      var it = { id: o.id, twin: twin ? twin.opening.id : null, type: o.type, room: r.id, wall: o.wall, temp: temp, leaf: null, box: null }, q = { x0: u0, x1: u1, y0: 0, y1: 0, z0: z0, z1: z1 }, v = [s.at + s.out * v0, s.at + s.out * v1].sort(function (a, b) { return a - b; });
      if (s.axis === 'x') { q.y0 = v[0]; q.y1 = v[1]; } else { q.x0 = v[0]; q.x1 = v[1]; q.y0 = u0; q.y1 = u1; }
      it.box = q; holes.push(q); out.openings.push(it);

      var door = o.type === 'ajto', F = Math.min(45, (u1 - u0) / 6), E = 14, zt = Math.max(z0, z1 - F);
      if (door || win || temp) { // tok
        put(out.parts, 'tok', o, temp, s, u0, u0 + F, v0 - E, v1 + E, z0, z1); put(out.parts, 'tok', o, temp, s, u1 - F, u1, v0 - E, v1 + E, z0, z1); put(out.parts, 'tok', o, temp, s, u0 + F, u1 - F, v0 - E, v1 + E, zt, z1);
      }
      if (win) {
        put(out.parts, 'parkany', o, temp, s, u0 + F, u1 - F, v0 - 45, v1 + 30, z0, z0 + Math.min(30, h / 6));
        put(out.parts, 'uveg', o, temp, s, u0 + F, u1 - F, (v0 + v1) / 2 - 6, (v0 + v1) / 2 + 6, z0 + Math.min(30, h / 6), zt);
      }
      if (door) {
        // a lap annál a szobánál, amelyikbe nyílik
        var me = twin && known(o.swing) === 'ki' ? twin : { room: r, opening: o }, w = me.opening, m = sideOf(me.room, w), in_ = w.swing === 'be';
        if (!known(w.hinge) || !known(w.swing)) {
          lacks.push('a nyitásiránya'); put(out.parts, 'lap', o, true, s, u0 + F, u1 - F, (v0 + v1) / 2 - 20, (v0 + v1) / 2 + 20, 8, zt);
        } else {
          var first = m.step > 0 ? u0 : u1, last = m.step > 0 ? u1 : u0, bal = w.hinge === 'bal', hu = bal ? first : last, dir = (bal ? 1 : -1) * m.step;
          var near = in_ ? (v0 < 0 ? DRAW.thin / 2 : 0) : -v1, way = in_ ? -1 : 1, W = u1 - u0; // a lap síkja: a szoba felé (be) vagy a fal túloldalán (ki)
          var f0 = way * (Math.abs(near) + E), f1 = way * (Math.abs(near) + W), z = Math.min(1050, z1 * .5);
          put(out.parts, 'lap', o, temp, m, hu, hu + dir * 40, f0, f1, 8, Math.max(20, zt));
          put(out.parts, 'kilincs', o, temp, m, hu - dir * 45, hu + dir * 85, f1 - way * 85, f1 - way * 65, z - 10, z + 10); put(out.parts, 'kilincs', o, temp, m, hu - dir * 45, hu - dir * 30, f1 - way * 190, f1 - way * 65, z - 10, z + 10); put(out.parts, 'kilincs', o, temp, m, hu + dir * 70, hu + dir * 85, f1 - way * 190, f1 - way * 65, z - 10, z + 10);
          var P = function (u, k) { var c = m.at + m.out * k; return m.axis === 'x' ? { x: u, y: c } : { x: c, y: u }; };
          it.leaf = { hinge: P(hu, way * Math.abs(near)), tip: P(hu, f1), room: in_ ? me.room.id : null };
        }
      }
      if (!o.type) lacks.push('a fajtája');
      if (lacks.length) issue('warn', name, 'hiányzik ' + lacks.slice(0, -1).join(', ') + (lacks.length > 1 ? ' és ' : '') + lacks[lacks.length - 1] + '.', Object.assign({ what: temp ? 'height' : 'swing' }, ref));
      it.temp = lacks.length > 0;
    }
    // a közös ajtó egyszer; ha a két oldala nem pontosan ér össze (hurok), akkor is, az elsőként megadott oldal helyén
    lay.doors.forEach(function (d) {
      var a = d.a, b = d.b, s = sideOf(a.room, a.opening), t = sideOf(b.room, b.opening); if (!s || !t || !mine(a.room) && !mine(b.room)) return;
      if (!d.joined && s.item.group !== t.item.group) return;
      done[a.opening.id] = done[b.opening.id] = true;
      if (only && b.room.id === only) opening(b.room, b.opening, a, d.box); else opening(a.room, a.opening, b, d.box);
    });
    items.forEach(function (r) { if (mine(r.room)) r.room.openings.forEach(function (o) { if (!done[o.id]) opening(r.room, o, null, null); }); });

    // ---- Szerelvények ----
    (fittings || []).forEach(function (f) { var it = shownItem(out, rooms, items, f), e = it && placeFitting(it, f, base); if (it) fittingIssue(out, rooms, it, f, e); if (e) addFitting(out, e); });

    // ---- Jelzések ----
    var top = [];
    rooms.forEach(function (r) {
      if (!mine(r)) return; var it = items.filter(function (x) { return x.room === r; })[0], err = it ? it.shape.error : ET.roomShape(r).error, ref = { room: r.id };
      if (!it) top.push(['warn', label(r), 'még nem rajzolható. ' + err.text, 'shape', ref]);
      else {
        if (it.temp) top.push(['warn', label(r), 'hiányzik a belmagassága. A falai addig csíkosak, ' + metres(it.height) + ' ideiglenes magassággal.', 'room', ref]);
        if (!it.closed) top.push(['error', label(r), 'nincs padlója a rajzon. ' + err.text, 'shape', ref]);
      }
    });
    top = top.map(function (x) { return Object.assign({ level: x[0], title: x[1], text: x[2], what: x[3] }, x[4]); });
    lay.issues.forEach(function (e) { if (!only || e.rooms.indexOf(only) >= 0) top.push({ level: e.level, title: e.title, text: e.code === 'vastagsag' ? 'hiányzik a falvastagság. A két szoba közti fal addig jelképes, vékony lap.' : e.text, what: 'link', link: e.link, room: e.rooms[e.walls ? 0 : 1], walls: e.walls }); });
    out.issues = top.concat(out.issues);

    // ---- Rács: minden sík egyszer, így a szomszédos felületek pontosan összeérnek ----
    var shown = items.filter(function (r) { return mine(r.room); });
    function all(a, b) {
      var ax = a.charAt(0), l = []; shown.forEach(function (r) { r.shape.corners.forEach(function (c) { l.push(r[ax] + c[ax]); }); }); rects.forEach(function (q) { l.push(q[a], q[b]); }); holes.forEach(function (q) { l.push(q[a], q[b]); }); return sorted(l);
    }
    var xs = all('x0', 'x1'), ys = all('y0', 'y1'), nx = Math.max(xs.length - 1, 0), ny = Math.max(ys.length - 1, 0), cells = [];
    function ix(list, v) { return list.indexOf(v); }
    var ups = shown.filter(function (r) { return r.closed; }).map(function (r) { return { r: r, sides: r.sides.filter(function (s) { return s.axis === 'y'; }) }; });
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2, room = null;
      for (var a = 0; a < ups.length && !room; a++) { // páratlan sok fal van tőle balra: benne van
        for (var b = 0, odd = false, l = ups[a].sides; b < l.length; b++) if (l[b].at < x && l[b].lo < y && l[b].hi > y) odd = !odd;
        if (odd) room = ups[a].r;
      }
      cells.push({ room: room, wall: false, bits: 0, joins: [], h: 0, temp: false });
    }
    function eachCell(q, fn) { for (var b = ix(ys, q.y0), e = ix(ys, q.y1); b < e; b++) for (var a = ix(xs, q.x0), f = ix(xs, q.x1); a < f; a++) fn(cells[b * nx + a]); }
    rects.forEach(function (q) { eachCell(q, function (c) {
      if (c.room && !q.thin) return; c.room = null;
      var h = q.item.height, t = q.item.temp; // a közös fal a magasabb szobáé szerint; ismert magasság mellett az ideiglenes nem számít
      if (!c.wall || c.temp && !t) { c.h = h; c.temp = t; } else if (c.temp === t) c.h = Math.max(c.h, h);
      c.wall = true; c.bits |= q.bits; if (q.bits & 5 && c.px === undefined) c.px = (q.x0 + q.x1) / 2; if (q.bits & 10 && c.py === undefined) c.py = (q.y0 + q.y1) / 2; if (q.joins) c.joins = c.joins.concat(q.joins);
    }); });
    // a sarok a két fala közül a tömörebbet követi. key: a cella falának iránya, két szoba közti falnál '@' után a helye (x,y; az üres nem számít), sarokban '&' jellel elválasztva a csatlakozó falaké
    function keyFor(c) { var x = (c.bits & 5) === 5, y = (c.bits & 10) === 10; return c.bits + (x || y ? '@' + (x ? Math.round(c.px) : '') + ',' + (y ? Math.round(c.py) : '') : ''); }
    function bitsAt(p) { var a = 0, b = 0; while (a < nx && xs[a + 1] <= p.x) a++; while (b < ny && ys[b + 1] <= p.y) b++; var c = cells[b * nx + a]; return c && c.bits ? keyFor(c) : '0'; }
    cells.forEach(function (c) { if (c.wall) c.key = c.bits ? keyFor(c) : c.joins.map(bitsAt).sort().join('&'); });
    // keskeny rés két fal között (például eltérő falvastagság a saroknál): tömör
    if (!only) [[nx, 1, ny, nx, xs], [ny, nx, nx, 1, ys]].forEach(function (g) {
      for (var row = 0; row < g[2]; row++) for (var k = 0, from = -1; k < g[0]; k++) {
        var c = cells[row * g[3] + k * g[1]]; if (!c.room && !c.wall) continue;
        if (from >= 0 && k - from > 1 && g[4][k] - g[4][from + 1] <= D) {
          var p = cells[row * g[3] + from * g[1]], w = [p, c].filter(function (q) { return q.wall; });
          if (w.length) for (var f = from + 1; f < k; f++) Object.assign(cells[row * g[3] + f * g[1]], { wall: true, key: w[w.length - 1].key, h: Math.max.apply(null, w.map(function (q) { return q.h; })), temp: w.every(function (q) { return q.temp; }) });
        }
        from = k;
      }
    });
    cells.forEach(function (c) { c.holes = []; }); holes.forEach(function (q) { eachCell(q, function (c) { c.holes.push(q); }); });
    var zs = sorted([-DRAW.slab, 0, DRAW.stub].concat(cells.filter(function (c) { return c.wall; }).map(function (c) { return c.h; }), holes.reduce(function (l, q) { return l.concat(q.z0, q.z1); }, []))), nz = zs.length - 1;
    // egy rácselem: 0 üres, 1 aljzat, 2 a fal töve (mindig tömör), 3-tól a fal fölötte: a keys sorszáma + 3
    var keys = []; cells.forEach(function (c) { if (c.wall && keys.indexOf(c.key) < 0) keys.push(c.key); });
    function cellAt(c, z) { return !c || !c.room && !c.wall ? 0 : z < 0 ? 1 : c.room || z > c.h || c.holes.some(function (q) { return z > q.z0 && z < q.z1; }) ? 0 : z < DRAW.stub ? 2 : 3 + keys.indexOf(c.key); }
    out.grid = { xs: xs, ys: ys, zs: zs, nx: nx, ny: ny, nz: nz, cells: cells, keys: keys, cellAt: cellAt };
    // melyik falban van egy nyílás: az áttetsző fal ajtaja, ablaka is áttetsző
    out.walls = {}; out.openings.forEach(function (o) { var b = o.box, x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, i = 0, j = 0; while (i < nx - 1 && xs[i + 1] <= x) i++; while (j < ny - 1 && ys[j + 1] <= y) j++; var c = cells[j * nx + i]; if (c && c.key) out.walls[o.id] = c.key; });
    out.box = { x0: xs[0] || 0, x1: xs[nx] || 0, y0: ys[0] || 0, y1: ys[ny] || 0, z0: -DRAW.slab, z1: zs[nz] };
    out.at = function (x, y, z) {
      var a = 0, b = 0; while (a < nx && xs[a + 1] <= x) a++; while (b < ny && ys[b + 1] <= y) b++;
      var v = a < nx && b < ny && x >= xs[0] && y >= ys[0] && z >= -DRAW.slab ? cellAt(cells[b * nx + a], z) : 0; return v === 1 ? 'padlo' : v ? 'fal' : null;
    };
    out.rooms = shown.map(function (r) { var c = r.core = ET.roomCore(r.shape); return { id: r.room.id, name: r.room.name, x: r.x + c.x + c.w / 2, y: r.y + c.y + c.h / 2, w: c.w, h: c.h, height: r.height, temp: r.temp, closed: r.closed }; });
    out.shapes = shown; out.rects = rects; out.lay = lay; out.pipes = [];
    return out;
  };

  // A vízszintes vagy ferde szakasz szobába eső részei; a falon futó is a szobáé. it: a szoba az ET.homeLayout rajzán
  function clip(it, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, cuts = [0, 1], out = [];
    it.shape.walls.forEach(function (w) { [[dx, it.x + w.from.x - a.x], [dy, it.y + w.from.y - a.y], [dx, it.x + w.to.x - a.x], [dy, it.y + w.to.y - a.y]].forEach(function (q) { var t = q[0] ? q[1] / q[0] : -1; if (t > 0 && t < 1) cuts.push(t); }); });
    function at(t) { return { x: a.x + dx * t, y: a.y + dy * t, z: a.z + (b.z - a.z) * t }; }
    cuts = sorted(cuts); if (!dx && !dy) cuts = [0, 1];
    cuts.slice(1).forEach(function (t, i) {
      var m = at((cuts[i] + t) / 2), last = out[out.length - 1]; if (!ET.insideRoom(it.shape, m.x - it.x, m.y - it.y)) return;
      if (last && last[1] === cuts[i]) last[1] = t; else out.push([cuts[i], t]);
    });
    return out.map(function (r) { return [at(r[0]), at(r[1])]; });
  }
  var UNSEEN = { hianyos: 1, magassag: 1, belmagassag: 1, kulon: 1, sik: 1, felulet: 1, csomopont: 1 }; // ezek miatt marad ki egy rész
  // Egy szoba alakja és helye szövegként; a wallMap a falainak a két végét adja
  function planOf(it) { return [it.x, it.y, it.group, it.room.height, it.shape.area === null].join() + ' ' + it.shape.walls.map(function (w) { return [w.from.x, w.from.y, w.to.x, w.to.y].join(); }).join(' '); }
  function wallMap(it) { var o = {}; it.shape.walls.forEach(function (w) { o[w.id] = [it.x + w.from.x, it.y + w.from.y, it.x + w.to.x, it.y + w.to.y].join(); }); return o; }
  // Egy megálló szövegként: a térbeli helye, és ha a cső falban is megy (wall), a fala. Ha ez minden megállónál ugyanaz, a cső minden része is
  function stopKey(s, on, rooms, wall) {
    var r = rooms[s.room], fal = on === 'fal', key = s.id + ' ' + on + ' ' + s.room; if (!r) return key + '; '; var p = ET.fittingPlace(r.item, fal ? { on: on, wall: s.wall, at: s.at } : { on: 'mennyezet', x: s.x, y: s.y });
    key += ' ' + r.item.room.height + ' ' + r.item.group; if (p) key += ' ' + p.x + ' ' + p.y; if (fal) key += ' ' + s.height + (wall ? ' ' + s.wall + ' ' + r.walls[s.wall] : ''); return key + '; ';
  }
  // Egy cső: { key: amitől a rajza függ, parts, issues, apart: két, egymáshoz képest ismeretlen helyű szoba között megy }. A base-ben változatlanul meglévő cső onnan jön. fits: a szerelvények azonosító szerint
  function makePipe(home, c, only, lay, it, rooms, fits, base) {
    var A = fits[c.a], B = fits[c.b], wall = c.runs.some(function (r) { return r.on === 'fal'; }), was = base && base.made[c.id], key = c.a + ' ' + c.b + ' ' + c.size + '; ';
    if (A) key += stopKey(A, A.on, rooms, wall); c.runs.forEach(function (r) { key += r.on + r.pts.length + ' '; r.pts.forEach(function (q) { key += stopKey(q, r.on, rooms, wall); }); }); if (B) key += stopKey(B, B.on, rooms, wall);
    if (was && was.key === key && !was.apart) return was;
    var stops = ET.pipeStops(home, c), out = { key: key, parts: [], issues: [], apart: false };
    // elég a cső szobái, és azok, amelyek között ismeretlen vastagságú fal van: a többi és a nyílások az alakját nem befolyásolják, csak a nyílásokra szóló jelzést, az itt nem kell
    var few = { rooms: lay.rooms.filter(function (x) { return rooms[x.room.id].thin || stops.some(function (q) { return q.room === x.room.id; }); }).map(function (x) { return rooms[x.room.id].bare; }), issues: lay.issues };
    var s = ET.pipeShape(home, c, few), apart = s.issues.some(function (e) { return e.code === 'kulon'; }), lost = !s.legs.length || s.gaps.length > 0; out.apart = apart;
    s.legs.forEach(function (g, i) {
      if (g.from.z === null || g.to.z === null || apart && g.len === null) { lost = true; return; }
      (only ? it ? clip(it, g.from, g.to) : [] : [[g.from, g.to]]).forEach(function (q) { var part = { pipe: c.id, leg: i, on: g.on, from: q[0], to: q[1] }; if (c.size) part.size = c.size; out.parts.push(part); });
    });
    if (!lost && s.path || only && !stops.some(function (q) { return q.room === only; })) return out;
    s.issues.filter(function (e) { return UNSEEN[e.code]; }).forEach(function (e) {
      out.issues.push({ level: e.level, title: 'Cső, ' + ET.pipeName(home, c), text: e.text + ' Ez a része addig itt nem látszik.', what: 'pipe', pipe: c.id, pt: stops.some(function (q) { return q.id === e.pt && q.id !== c.a && q.id !== c.b; }) ? e.pt : null });
    });
    return out;
  }
  // base: egy korábbi eredmény, amelynek a változatlan csövei megmaradnak; lay: a lakás ET.homeLayout rajza, ha már megvan
  function pipeSet(home, only, base, lay) {
    var out = { parts: [], issues: [], made: {}, lay: lay || null, rooms: {}, all: '' }, list = home.pipes || [], it; if (!list.length) return out;
    lay = out.lay = lay || ET.homeLayout(home.rooms, home.links);
    if (base && base.lay === lay) out.rooms = base.rooms; else lay.rooms.forEach(function (x) { out.rooms[x.room.id] = { item: x, bare: Object.assign({}, x, { room: Object.assign({}, x.room, { openings: [] }) }), walls: wallMap(x), thin: lay.issues.some(function (e) { return e.code === 'vastagsag' && e.rooms.indexOf(x.room.id) >= 0; }) }; });
    it = only && lay.rooms.filter(function (x) { return x.room.id === only; })[0];
    out.all = JSON.stringify([home.depths || null, lay.issues.filter(function (e) { return e.code === 'vastagsag'; }).map(function (e) { return e.rooms; }), it ? planOf(it) : '']); if (base && base.all !== out.all) base = null;
    var fits = {}; (home.fittings || []).forEach(function (f) { fits[f.id] = f; });
    var kept = !!base && Object.keys(base.made).length === list.length;
    list.forEach(function (c) { var e = out.made[c.id] = makePipe(home, c, only, lay, it, out.rooms, fits, base); if (!base || base.made[c.id] !== e) kept = false; e.parts.forEach(function (g) { out.parts.push(g); }); e.issues.forEach(function (x) { out.issues.push(x); }); });
    if (kept) { out.parts = base.parts; out.lanes = base.lanes; } return out;
  }
  ET.home3dPipes = function (home, only) { var t = pipeSet(home, only); return { parts: t.parts, issues: t.issues }; };
  // A teljes modell csövekkel: az ET.home3d eredménye, benne pipes: az ET.home3dPipes részei, tubes: a pipeSet teljes eredménye
  ET.home3dHome = function (home, only) { var m = addZones(ET.home3d(home.rooms, home.links, only, home.fittings), home); return addPipes(m, pipeSet(home, only, null, m.lay)); };
  // lanes: a csövek szétterítése a rajzon (js/home3d-tube.js), a pipes sorrendjében
  function lanesOf(m, t) { if (!t.lanes) t.lanes = ET.tubeLanes(t.parts, t.lay ? ET.wallSides(t.lay) : []); return t.lanes; }
  function addPipes(m, t) { m.tubes = t; m.pipes = t.parts; m.lanes = lanesOf(m, t); m.issues = m.issues.filter(function (e) { return e.what !== 'pipe'; }).concat(t.issues); return m; }

  /* A fal láthatósága: 1 = tömör, kisebb = áttetsző. key: a fal iránya és helye (grid.keys), dir: a néző vízszintes nézésiránya (egységvektor),
     flat: 1 vízszintes nézetnél, 0 felülről, T: hová néz, [x, y] (a kamera at-ja), vagy hiányzik.
     A külső fal áttetsző, ha a néző felől áll. A két szoba közti fal csak akkor, ha a kép közepe már túl van rajta: így az a fal, amelyikre a néző rámegy, mindig teljes, és eltoláskor simán (PASS mm-en) tűnik el. */
  var PASS = 400, LOOK = 1200;
  ET.home3dAlpha = function (key, dir, flat, T) {
    function ramp(k) { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); }
    return 1 - .88 * Math.min.apply(null, key.split('&').map(function (one) {
      var a = one.split('@'), bits = Number(a[0]), at = T && a[1] ? a[1].split(',') : ['', ''];
      return TOWARDS.reduce(function (m, t, i) { if (!(bits & (1 << i))) return m; var p = at[i % 2], k = ramp(((t[0] * dir.x + t[1] * dir.y) * flat - .06) / .2); return Math.max(m, p === '' ? k : k * ramp((T[i % 2] - p) * (t[0] + t[1]) / PASS)); }, 0);
    }));
  };

  // ---------- Felületek ----------
  // Egy csúcs: hely (3), irány (3), szín (3), minta (1: rács a padlón, 2: csík), mintahely (2), átlátszóság (1)
  var STRIDE = ET.HOME3D_STRIDE = 13;
  /* C: { wall, cap, floor, slab, temp, frame, leaf, metal, glass } színek 0–1 között.
     faces: { kulcs: számok }, lines: { kulcs: [x0, y0, z0, x1, y1, z1, …] }. A kulcs: 'tomor', vagy a fal iránya (grid.keys), vagy '…|…': két különböző fal közti,
     csak az egyik áttetszőségekor látszó lap; shade: a padlóra és a talajra kerülő lágy árnyék, glass: az üvegek. */
  ET.home3dMesh = function (m, C, change) {
    var M = newPool(), out = { faces: {}, lines: {}, shade: null, glass: null, own: { faces: {}, lines: {}, shade: null, glass: null } }; meshInto(M, m, C, change);
    ['faces', 'lines'].forEach(function (t) { M[t].forEach(function (k) { if (k.n) { out[t][k.key] = k.a.subarray(0, k.n); out.own[t][k.key] = k.own.slice(); } }); });
    ['shade', 'glass'].forEach(function (t) { out[t] = M[t].a.subarray(0, M[t].n); out.own[t] = M[t].own.slice(); }); return out;
  };

  // view: csak a képhez, ezért az aljzat alja kimarad, mert a kamera mindig fölötte van
  /* Számgyűjtők: képkockánként újra használhatók, csak akkor nőnek, ha kevés a hely.
     low: a falak részéből eddig tart az aljzat (a legalsó réteg az első); own: melyik elem számai hol vannak: [{ id: az ownerOf neve, 'fal' vagy 'arnyek', from, to }], sorban, hézag nélkül */
  function newSink(key) { return { key: key, a: new Float32Array(1024), n: 0, low: 0, own: [] }; }
  function newPool(view) { return { view: !!view, faces: [], lines: [], shade: newSink(''), glass: newSink('') }; }
  // A sorrendjük a rajzolásé is, ettől függ az egy síkba eső élek képe: előbb az egyirányú falak szám szerint, utána a többi, ahogy jön
  function sinkOf(list, key) {
    var i, k; for (i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    k = newSink(key); i = list.length; if (/^\d+$/.test(key)) { i = 0; while (i < list.length && /^\d+$/.test(list[i].key) && +list[i].key < +key) i++; } list.splice(i, 0, k); return k;
  }
  function grow(k, more) { if (k.n + more <= k.a.length) return; var a = new Float32Array(Math.max(k.n + more, k.a.length * 2)); a.set(k.a.subarray(0, k.n)); k.a = a; }
  function eachSink(M, fn) { M.faces.forEach(fn); M.lines.forEach(fn); fn(M.shade); fn(M.glass); }
  function mark(k, id) { var l = k.own.length ? k.own[k.own.length - 1] : null, from = l ? l.to : 0; if (k.n > from) { if (l && l.id === id) l.to = k.n; else k.own.push({ id: id, from: from, to: k.n }); } }
  function ownerOf(p) { return PRE[p.kind] ? PRE[p.kind] + p.id : 'n' + p.id; } var PRE = { szerelveny: 's', hely: 'h' }; // melyik elemé egy test; új fajta (például a cső) itt kap saját nevet

  // A rajzolás közös munkahelye: a lap négy sarka, a sarkok átlátszósága, egy téglatest két sarka
  var P4 = new Float64Array(12), A4 = new Float64Array(4), LO = new Float64Array(3), HI = new Float64Array(3), FWD = [0, 1, 2, 0, 2, 3], BACK = [0, 2, 1, 0, 3, 2];
  // A P4 első n sarkából egy lap; körbejárás a normálvektor szerint, hogy a hátlap elhagyható legyen. uv: van mintahely, ux és uy kezdőponttal
  function emit(k, n, nx, ny, nz, c, mat, uv, ux, uy) {
    var u0 = P4[3] - P4[0], u1 = P4[4] - P4[1], u2 = P4[5] - P4[2], v0 = P4[6] - P4[0], v1 = P4[7] - P4[1], v2 = P4[8] - P4[2], turn = (u1 * v2 - u2 * v1) * nx + (u2 * v0 - u0 * v2) * ny + (u0 * v1 - u1 * v0) * nz;
    var order = turn > 0 ? FWD : BACK, many = n > 3 ? 6 : 3, c0 = c[0], c1 = c[1], c2 = c[2]; grow(k, many * STRIDE);
    var a = k.a, at = k.n; for (var i = 0; i < many; i++) {
      var q = order[i], o = q * 3, x = P4[o], y = P4[o + 1];
      a[at] = x; a[at + 1] = y; a[at + 2] = P4[o + 2]; a[at + 3] = nx; a[at + 4] = ny; a[at + 5] = nz; a[at + 6] = c0; a[at + 7] = c1; a[at + 8] = c2; a[at + 9] = mat; a[at + 10] = uv ? x - ux : 0; a[at + 11] = uv ? y - uy : 0; a[at + 12] = A4[q]; at += STRIDE;
    }
    k.n = at;
  }
  function corner(i, x, y, z) { P4[i * 3] = x; P4[i * 3 + 1] = y; P4[i * 3 + 2] = z; }
  /* A LO–HI téglatest ax tengelyű, s oldali lapja; ugyanaz, mint az emit a négy sarkára, de ebből van a legtöbb, ezért itt közvetlenül készül.
     A sarkok a két másik tengelyen: (lo, lo), (hi, lo), (hi, hi), (lo, hi); a körbejárás az előjelből következik */
  function face(k, ax, s, c, mat, uv, ux, uy) {
    grow(k, 6 * STRIDE); var a = k.a, at = k.n, o = at + (ax + 1) % 3, e = at + (ax + 2) % 3, h = s > 0 ? HI[ax] : LO[ax], ol = LO[(ax + 1) % 3], oh = HI[(ax + 1) % 3], el = LO[(ax + 2) % 3], eh = HI[(ax + 2) % 3], c0 = c[0], c1 = c[1], c2 = c[2], x = at + ax, nx = ax === 0 ? s : 0, ny = ax === 1 ? s : 0, nz = ax === 2 ? s : 0, n;
    for (n = 0; n < 6; n++) a[x + n * STRIDE] = h;
    var p = s > 0 ? STRIDE : 2 * STRIDE, q = s > 0 ? 2 * STRIDE : STRIDE, r = s > 0 ? 4 * STRIDE : 5 * STRIDE, t = s > 0 ? 5 * STRIDE : 4 * STRIDE; // hová kerül a 2., a 3., megint a 3. és a 4. sarok
    a[o] = ol; a[e] = el; a[o + 3 * STRIDE] = ol; a[e + 3 * STRIDE] = el; a[o + p] = oh; a[e + p] = el; a[o + q] = a[o + r] = oh; a[e + q] = a[e + r] = eh; a[o + t] = ol; a[e + t] = eh;
    for (n = 0; n < 6; n++, at += STRIDE) {
      a[at + 3] = nx; a[at + 4] = ny; a[at + 5] = nz; a[at + 6] = c0; a[at + 7] = c1; a[at + 8] = c2; a[at + 9] = mat; a[at + 10] = uv ? a[at] - ux : 0; a[at + 11] = uv ? a[at + 1] - uy : 0; a[at + 12] = 1;
    }
    k.n = at;
  }
  function edge(k, x0, y0, z0, x1, y1, z1) { grow(k, 6); var a = k.a, n = k.n; a[n] = x0; a[n + 1] = y0; a[n + 2] = z0; a[n + 3] = x1; a[n + 4] = y1; a[n + 5] = z1; k.n = n + 6; }

  // Falak, aljzat és az éleik a rácsból
  function meshWalls(M, m, C) {
    var g = m.grid, xs = g.xs, ys = g.ys, zs = g.zs, view = M.view, nx = g.nx, ny = g.ny, nz = g.nz, i, j, k, W = nx + 2, H = ny + 2, V = new Int16Array(W * H * (nz + 2)), near = [1, -1, W, -W, W * H, -W * H], faces = {}, lines = {}; // V: körben egy üres sorral
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) { var c = g.cells[j * nx + i]; if (c.room || c.wall) for (k = 0; k < nz && (zs[k] < 0 || !c.room && zs[k] < c.h); k++) V[((k + 1) * H + j + 1) * W + i + 1] = g.cellAt(c, (zs[k] + zs[k + 1]) / 2); } // a padló és a fal teteje fölött üres
    function key(v) { return v < 3 ? 'tomor' : g.keys[v - 3]; }
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var at = ((k + 1) * H + j + 1) * W + i + 1, v = V[at]; if (!v) continue; c = g.cells[j * nx + i];
      for (var d = 0; d < 6; d++) {
        var w = V[at + near[d]]; if (w === v || w && (v === 1 || w === 1) || view && v === 1 && d === 5) continue;
        var ax = d >> 1, s = d & 1 ? -1 : 1, up = s > 0 && ax === 2, capped = up && (w || zs[k + 1] === c.h), col = v === 1 ? up ? C.floor : C.slab : capped ? C.cap : C.wall, pair = v * 32768 + w;
        LO[0] = xs[i]; LO[1] = ys[j]; LO[2] = zs[k]; HI[0] = xs[i + 1]; HI[1] = ys[j + 1]; HI[2] = zs[k + 1];
        var to = faces[pair] || (faces[pair] = sinkOf(M.faces, w ? key(v) + '|' + key(w) : key(v)));
        face(to, ax, s, col, v === 1 ? up && c.room ? 1 : 0 : c.temp ? 2 : 0, !!c.room, c.room ? c.room.x : 0, c.room ? c.room.y : 0); if (v === 1) to.low = to.n;
      }
    }
    // Élek: ahol a négy szomszédos rácselem nem sík felületet ad. A két legnagyobb különböző rácselem adja a kulcsot, a 3 alattiak egyformák
    function codeAt(q0, q1, q2, q3) {
      if (q0 === q1 && q2 === q3 && (q0 === q2 || !q0 || !q2)) return -1; // a legtöbb hely üres, tömör vagy sík felület
      var n = (q0 ? 1 : 0) + (q1 ? 1 : 0) + (q2 ? 1 : 0) + (q3 ? 1 : 0); if (!(n === 1 || n === 3 || n === 2 && !q0 === !q2)) return -1;
      var hi = -1, lo = -1; for (var t = 0; t < 4; t++) { var q = t === 0 ? q0 : t === 1 ? q1 : t === 2 ? q2 : q3; if (!q) continue; if (q < 3) q = 0; if (q > hi) { lo = hi; hi = q; } else if (q < hi && q > lo) lo = q; }
      return (lo + 1) * 32768 + hi;
    }
    function lineOf(code) { var hi = code % 32768, lo = Math.floor(code / 32768) - 1; return lines[code] || (lines[code] = sinkOf(M.lines, lo < 0 ? key(hi) : key(lo) + '|' + key(hi))); }
    var S = [xs, ys, zs], U = [1, W, W * H]; for (ax = 0; ax < 3; ax++) {
      var o = ax === 0 ? 1 : 0, e = ax === 2 ? 1 : 2, uo = U[o], ue = U[e], ua = U[ax], last = S[ax].length - 1;
      for (var a = 0; a < S[o].length; a++) for (var b = 0; b < S[e].length; b++) {
        var from = 0, was = -1, base = (a + 1) * uo + (b + 1) * ue + ua;
        for (var t = 0; t <= last; t++) {
          var p = base + t * ua, now = t < last ? codeAt(V[p - uo - ue], V[p - ue], V[p], V[p - uo]) : -1; if (now === was) continue;
          if (was >= 0) { LO[ax] = S[ax][from]; HI[ax] = S[ax][t]; LO[o] = HI[o] = S[o][a]; LO[e] = HI[e] = S[e][b]; edge(lineOf(was), LO[0], LO[1], LO[2], HI[0], HI[1], HI[2]); }
          was = now; from = t;
        }
      }
    }
  }

  // Lágy árnyék: a talajon a lakás körül, a padlón a falak tövében; a szélén teljesen átlátszó
  var BLACK = [0, 0, 0];
  function meshShade(M, m) {
    var g = m.grid, xs = g.xs, ys = g.ys, nx = g.nx, ny = g.ny, k = M.shade, i, j;
    function soft(n, a, b, c, d) { A4[0] = a; A4[1] = b; A4[2] = c; A4[3] = d; emit(k, n, 0, 0, 1, BLACK, 0, false, 0, 0); }
    // a talajon a legközelebbi faltól mért távolság szerint, egyenletes hálóval: így a beugró sarkoknál sincs éle. Egy téglalap csak a háló hozzá R-nél közelebbi pontjaira hat
    var R = 900, z0 = -DRAW.slab, B = m.box, st = Math.max(150, (B.x1 - B.x0 + 2 * R) / 70, (B.y1 - B.y0 + 2 * R) / 70), gx = Math.ceil((B.x1 - B.x0 + 2 * R) / st), gy = Math.ceil((B.y1 - B.y0 + 2 * R) / st), X0 = B.x0 - R, Y0 = B.y0 - R, D = new Float64Array((gx + 1) * (gy + 1)).fill(R), any = false;
    function clip(v, hi) { return Math.max(0, Math.min(hi, v)); }
    var runs = []; // a sorok tömör szakaszai; az egymás alatti egyformák egy téglalap
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var c = g.cells[j * nx + i]; if (!c.room && !c.wall) continue; var s0 = i; while (i + 1 < nx && ((c = g.cells[j * nx + i + 1]).room || c.wall)) i++;
      var up = runs.filter(function (r) { return r.a === s0 && r.b === i && r.d === j; })[0]; if (up) up.d = j + 1; else runs.push({ a: s0, b: i, c: j, d: j + 1 });
    }
    runs.forEach(function (r) {
      var x0 = xs[r.a], x1 = xs[r.b + 1], y0 = ys[r.c], y1 = ys[r.d], ga = clip(Math.floor((x0 - R - X0) / st), gx), gb = clip(Math.ceil((x1 + R - X0) / st), gx), ha = clip(Math.floor((y0 - R - Y0) / st), gy), hb = clip(Math.ceil((y1 + R - Y0) / st), gy); any = true;
      for (var q = ha; q <= hb; q++) { var Y = Y0 + q * st, dy = Math.max(y0 - Y, Y - y1, 0); for (var p = ga; p <= gb; p++) { var X = X0 + p * st, dx = Math.max(x0 - X, X - x1, 0), n = q * (gx + 1) + p, was = D[n]; if (dx < was && dy < was) { var d = dx && dy ? Math.hypot(dx, dy) : dx + dy; if (d < was) D[n] = d; } } }
    });
    for (i = 0; i < D.length; i++) D[i] = D[i] === R ? 0 : !D[i] ? .24 : .24 * Math.pow(1 - D[i] / R, 1.6);
    // ami a szomszédaival együtt az aljzat alatt van, az sosem látszik, ezért nem készül el. sum: hány tömör rácselem van az (i, j) előtt
    var sum = new Int32Array((nx + 1) * (ny + 1)), cx = reach(xs, X0, gx), cy = reach(ys, Y0, gy);
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) { c = g.cells[j * nx + i]; sum[(j + 1) * (nx + 1) + i + 1] = (c.room || c.wall ? 1 : 0) + sum[j * (nx + 1) + i + 1] + sum[(j + 1) * (nx + 1) + i] - sum[j * (nx + 1) + i]; }
    // a háló sávjai mely rácssávokat érintik: [első, utolsó utáni], vagy -1, ha kilóg a rácsból
    function reach(S, O, n) { var out = new Int32Array(n * 2), a = 0, b = 0; for (var k = 0; k < n; k++) { var lo = O + k * st, hi = lo + st; while (a + 1 < S.length && S[a + 1] <= lo) a++; while (b < S.length - 1 && S[b] < hi) b++; out[2 * k] = !S.length || lo < S[0] || hi > S[S.length - 1] ? -1 : a; out[2 * k + 1] = b; } return out; }
    function buried(i, j) { if (!i || !j || i === gx - 1 || j === gy - 1) return false; var a = cx[2 * i - 2], b = cx[2 * i + 3], c = cy[2 * j - 2], d = cy[2 * j + 3], w = nx + 1; return cx[2 * i + 2] >= 0 && cy[2 * j + 2] >= 0 && a >= 0 && c >= 0 && sum[d * w + b] - sum[c * w + b] - sum[d * w + a] + sum[c * w + a] === (b - a) * (d - c); }
    if (any) for (j = 0; j < gy; j++) for (i = 0; i < gx; i++) {
      if (buried(i, j)) continue;
      var t0 = j * (gx + 1) + i, a0 = D[t0], a1 = D[t0 + 1], a2 = D[t0 + gx + 2], a3 = D[t0 + gx + 1]; if (!(Math.max(a0, a1, a2, a3) > .002)) continue;
      var xa = X0 + i * st, xb = X0 + (i + 1) * st, ya = Y0 + j * st, yb = Y0 + (j + 1) * st; corner(0, xa, ya, z0); corner(1, xb, ya, z0); corner(2, xb, yb, z0); corner(3, xa, yb, z0); soft(4, a0, a1, a2, a3);
    }
    m.shapes.forEach(function (r) {
      if (!r.closed) return; var core = r.core, s = Math.min(420, core.w / 3, core.h / 3), n = r.shape.walls.length, z = 3, dk = .2;
      r.shape.walls.forEach(function (w, i) {
        var ax = r.x + w.from.x, ay = r.y + w.from.y, bx = r.x + w.to.x, by = r.y + w.to.y, q = w.inside;
        corner(0, ax, ay, z); corner(1, bx, by, z); corner(2, bx + q.x * s, by + q.y * s, z); corner(3, ax + q.x * s, ay + q.y * s, z); soft(4, dk, dk, 0, 0); if (r.room.walls[i].turn !== 'bal') return;
        var p = r.shape.walls[(i + 1) % n].inside, t = Math.atan2(q.y, q.x), u = Math.atan2(p.y, p.x), dt = Math.atan2(Math.sin(u - t), Math.cos(u - t)), a0 = dt > 0 ? t : u;
        for (var k = 0; k < 6; k++) { var a = a0 + k * Math.PI / 12, b = a + Math.PI / 12; corner(0, bx, by, z); corner(1, bx + Math.cos(a) * s, by + Math.sin(a) * s, z); corner(2, bx + Math.cos(b) * s, by + Math.sin(b) * s, z); soft(3, dk, 0, 0, 0); }
      });
    });
    A4.fill(1);
  }

  // Tok, ajtólap, kilincs, párkány, üveg, szerelvény: egy test
  var RING = []; (function () { for (var q = 0, N = 20; q < N; q++) { var a = q * 2 * Math.PI / N, b = a + 2 * Math.PI / N; RING.push([Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos((a + b) / 2), Math.sin((a + b) / 2)]); } })();
  // Másik kör van kiemelve: a szerelvény halványabb, a fal színe felé. A MIX közös munkahely, a következő hívásig érvényes
  var MIX = new Float64Array(3);
  function faded(c, wall) { for (var i = 0; i < 3; i++) MIX[i] = c[i] * .25 + wall[i] * .75; return MIX; }
  function meshPart(M, p, C, m) {
    var kind = p.kind, own = ownerOf(p), glass = kind === 'uveg', on = !PRE[kind] && m.walls && m.walls[p.id] || 'tomor', to = glass ? M.glass : sinkOf(M.faces, on), ln = sinkOf(M.lines, on), ax, s, i;
    var col = p.temp && kind !== 'kilincs' ? C.temp : p.col ? C[p.col] || (p.col === 'lamp' ? C.frame : C.metal) : kind === 'lap' ? C.leaf : kind === 'kilincs' ? C.metal : glass ? C.glass : C.frame;
    if (p.col && !p.temp && C.fade && C.fade[p.id]) col = faded(col, C.wall);
    LO[0] = p.x0; LO[1] = p.y0; LO[2] = p.z0; HI[0] = p.x1; HI[1] = p.y1; HI[2] = p.z1;
    if (p.round) meshRound(to, ln, p.round, col);
    else {
      for (ax = 0; ax < 3; ax++) for (s = -1; s < 2; s += 2) if (!glass || HI[ax] - LO[ax] < 20) face(to, ax, s, col, 0, false, 0, 0);
      if (kind === 'lap' || kind === 'tok' || p.edge) for (ax = 0; ax < 3; ax++) for (i = 0; i < 4; i++) {
        var o = (ax + 1) % 3, e = (ax + 2) % 3; P4[ax] = LO[ax]; P4[3 + ax] = HI[ax]; P4[o] = P4[3 + o] = i & 1 ? HI[o] : LO[o]; P4[e] = P4[3 + e] = i & 2 ? HI[e] : LO[e]; edge(ln, P4[0], P4[1], P4[2], P4[3], P4[4], P4[5]);
      }
    }
    mark(to, own); mark(ln, own);
  }
  // hengeres vagy kúpos test: a palástja és a két vége
  function meshRound(to, ln, round, col) {
    var ax = round.ax, o = (ax + 1) % 3, e = (ax + 2) % 3, mo = (LO[o] + HI[o]) / 2, me = (LO[e] + HI[e]) / 2, lo = LO[ax], hi = HI[ax], r0 = round.r0, r1 = round.r1;
    function at(i, end, r, c, s) { P4[i * 3 + ax] = end; P4[i * 3 + o] = mo + c * r; P4[i * 3 + e] = me + s * r; }
    function flat(n, a, b, c) { emit(to, n, ax === 0 ? a : o === 0 ? b : c, ax === 1 ? a : o === 1 ? b : c, ax === 2 ? a : o === 2 ? b : c, col, 0, false, 0, 0); }
    for (var q = 0; q < RING.length; q++) {
      var g = RING[q], ca = g[0], sa = g[1], cb = g[2], sb = g[3];
      at(0, lo, r0, ca, sa); at(1, lo, r0, cb, sb); at(2, hi, r1, cb, sb); at(3, hi, r1, ca, sa); flat(4, 0, g[4], g[5]);
      at(0, hi, 0, 1, 0); at(1, hi, r1, ca, sa); at(2, hi, r1, cb, sb); flat(3, 1, 0, 0); at(0, lo, 0, 1, 0); at(1, lo, r0, ca, sa); at(2, lo, r0, cb, sb); flat(3, -1, 0, 0);
      if (r0 > 30) { at(0, lo, r0, ca, sa); at(1, lo, r0, cb, sb); edge(ln, P4[0], P4[1], P4[2], P4[3], P4[4], P4[5]); at(0, hi, r1, ca, sa); at(1, hi, r1, cb, sb); edge(ln, P4[0], P4[1], P4[2], P4[3], P4[4], P4[5]); }
    }
  }

  function meshInto(M, m, C, change) {
    eachSink(M, function (k) { k.n = k.low = 0; k.own.length = 0; }); A4.fill(1);
    if (!change || change.walls) { meshWalls(M, m, C); M.faces.concat(M.lines).forEach(function (k) { mark(k, 'fal'); }); }
    if (!change || change.shade) { meshShade(M, m); mark(M.shade, 'arnyek'); }
    var parts = change ? change.parts : m.parts; for (var i = 0; i < parts.length; i++) meshPart(M, parts[i], C, m);
  }

  // ---------- Mozgatás ----------
  function same(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
  function sameCells(a, b) {
    return same(a.xs, b.xs) && same(a.ys, b.ys) && same(a.zs, b.zs) && a.cells.every(function (c, i) {
      var d = b.cells[i]; return c.wall === d.wall && !c.room === !d.room && (!c.room || c.room.x === d.room.x && c.room.y === d.room.y) && (!c.wall || c.key === d.key && c.h === d.h && c.temp === d.temp) && c.holes.length === d.holes.length && c.holes.every(function (h, n) { return h.z0 === d.holes[n].z0 && h.z1 === d.holes[n].z1; });
    });
  }
  function samePlan(a, b) { // a szobák és a falak alaprajza, magasság és nyílás nélkül: ettől függ az árnyék
    return a.shapes.length === b.shapes.length && a.rects.length === b.rects.length && a.shapes.every(function (r, i) {
      var q = b.shapes[i]; return r.closed === q.closed && r.x === q.x && r.y === q.y && r.shape.walls.length === q.shape.walls.length && r.shape.walls.every(function (w, n) { var v = q.shape.walls[n]; return w.from.x === v.from.x && w.from.y === v.from.y && w.to.x === v.to.x && w.to.y === v.to.y; });
    }) && a.rects.every(function (r, i) { var q = b.rects[i]; return r.x0 === q.x0 && r.x1 === q.x1 && r.y0 === q.y0 && r.y1 === q.y1; });
  }
  // Ugyanaz a két test, legfeljebb d-vel arrébb. Pontos egyezés kell: ami egy kerekítésnyivel is más, az újra elkészül
  function samePart(a, b, d) {
    return a.kind === b.kind && a.temp === b.temp && a.x0 + d[0] === b.x0 && a.x1 + d[0] === b.x1 && a.y0 + d[1] === b.y0 && a.y1 + d[1] === b.y1 && a.z0 + d[2] === b.z0 && a.z1 + d[2] === b.z1 && a.col === b.col && !a.edge === !b.edge && !a.round === !b.round && (!a.round || a.round.ax === b.round.ax && a.round.r0 === b.round.r0 && a.round.r1 === b.round.r1);
  }
  function byOwner(parts) { var o = {}, was = null, list; for (var i = 0; i < parts.length; i++) { var p = parts[i]; if (!was || was.id !== p.id || (was.kind === 'szerelveny') !== (p.kind === 'szerelveny')) { var k = ownerOf(p); list = o[k] = o[k] || []; } list.push(p); was = p; } return o; }

  ET.home3dChange = function (a, b) {
    var out = { walls: a.grid !== b.grid && !sameCells(a.grid, b.grid), shade: a.shapes !== b.shapes && !samePlan(a, b), pipes: a.pipes !== b.pipes, skip: {}, shift: {}, parts: [] }, A = a.owners || (a.owners = byOwner(a.parts)), B = byOwner(b.parts), k;
    if (out.walls) out.skip.fal = true; if (out.shade) out.skip.arnyek = true;
    for (k in A) {
      var l = A[k], q = B[k], on = k.charAt(0) === 'n' && a.walls[k.slice(1)] !== b.walls[k.slice(1)]; if (q && !on && l[0] === q[0]) continue; // a base modellből átvett testek
      var d = q && !on && q.length === l.length ? /* on: a nyílás fala máshová került, vele az áttetszősége is */ [q[0].x0 - l[0].x0, q[0].y0 - l[0].y0, q[0].z0 - l[0].z0] : null;
      if (d && l.every(function (p, i) { return samePart(p, q[i], d); })) { if (d[0] || d[1] || d[2]) out.shift[k] = d; continue; }
      out.skip[k] = true; if (q) out.parts = out.parts.concat(q);
    }
    for (k in B) if (!A[k]) out.parts = out.parts.concat(B[k]);
    return out;
  };
  /* A képre: az ajtólapból csak a padlón fekvő csík marad, hogy látszódjon, merre nyílik, de ne takarjon falat, csövet (Szilveszter, 2026-12-28: „az ajtó útba van”); a modell többi része ugyanaz */
  ET.home3dOpenDoors = function (m) { m.parts = m.parts.filter(function (p) { return p.kind !== 'kilincs'; }).map(function (p) { return p.kind === 'lap' && p.z1 > p.z0 + LEAF ? Object.assign({}, p, { z1: p.z0 + LEAF }) : p; }); return m; };
  var LEAF = 40; // a padlón maradó csík magassága, mm; csak rajzi
  ET.home3dMove = function (base, home, what) {
    var kind = what && what.kind, id = what && what.id, m;
    if (kind === 'cso') return addPipes(Object.assign({}, base), pipeSet(home, base.only, base.tubes, base.lay));
    if (kind === 'hely') { m = Object.assign({}, base, { owners: null }); m.parts = base.parts.filter(function (p) { return p.kind !== 'hely'; }); return addZones(m, home); }
    if (kind !== 'szerelveny') { m = addZones(ET.home3d(home.rooms, home.links, base.only, home.fittings, base), home); return addPipes(m, pipeSet(home, base.only, base.tubes, m.lay)); }
    var out = Object.assign({}, base, { made: Object.assign({}, base.made), owners: null }); out.fittings = base.fittings; out.parts = base.parts; out.issues = base.issues;
    [id].concat(what.mates || []).forEach(function (one) {
      var f = (home.fittings || []).filter(function (x) { return x.id === one; })[0], own = 's' + one, it = f && shownItem(base, home.rooms, base.shapes, f), e = it && placeFitting(it, f, base);
      out.fittings = out.fittings.filter(function (x) { return x.id !== one; }); out.parts = out.parts.filter(function (p) { return ownerOf(p) !== own; }); out.issues = out.issues.filter(function (x) { return x.fitting !== one; }); delete out.made[one];
      if (it) fittingIssue(out, home.rooms, it, f, e); if (e) addFitting(out, e);
    });
    return addPipes(out, pipeSet(home, base.only, base.tubes, base.lay));
  };

  // ---------- Kamera ----------
  var FO = 1 / Math.tan(14 * Math.PI / 180);
  function solid(alpha) { return alpha > .995; } // a rajz és a találat közös határa: e fölött a fal tömör
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

  // A befoglaló éleiből belelóg-e valami a bal felső sarokba
  function under(B, F, yaw, pit, w, h, over) {
    var v = ET.home3dCamera(B, { yaw: yaw, pit: pit, zoom: 1, pan: [0, 0], fit: F }, w, h), P = [], i, j, t, s;
    for (i = 0; i < 8; i++) P.push([i & 1 ? B.x1 : B.x0, i & 2 ? B.y1 : B.y0, i & 4 ? B.z1 : B.z0]);
    for (i = 0; i < 8; i++) for (j = 1; j < 8; j *= 2) if (!(i & j)) for (t = 0; t <= 20; t++) { s = ET.home3dSpot(v, [0, 1, 2].map(function (k) { return P[i][k] + (P[i + j][k] - P[i][k]) * t / 20; })); if (s && s[0] < over.x && s[1] < over.y) return true; }
    return false;
  }

  // Honnan látszik az egész befoglaló: { T: a nézett pont, d: a távolság, R: a befoglaló sugara }, úgy, hogy az adott irányból kitöltse a képet
  ET.home3dFit = function (B, yaw, pit, w, h, over) { // over: { x, y } a kép bal felső sarkától eddig gombok vannak; ha a ház alájuk nyúlna, lejjebb kerül
    var top = 0; if (over) { var F = ET.home3dFit(B, yaw, pit, w, h); if (!under(B, F, yaw, pit, w, h, over)) return F; top = Math.min(over.y, h / 4); }
    var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit), r = [cy, -sy, 0], u = [-sy * sp, -cy * sp, cp], c = [sy * cp, cy * cp, sp], T = [(B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, (B.z0 + B.z1) / 2], d = 1, i;
    var P = []; for (i = 0; i < 8; i++) P.push([i & 1 ? B.x1 : B.x0, i & 2 ? B.y1 : B.y0, i & 4 ? B.z1 : B.z0]);
    var R = Math.sqrt(P.reduce(function (m, p) { var v = [p[0] - T[0], p[1] - T[1], p[2] - T[2]]; return Math.max(m, dot(v, v)); }, 1)), mx = 1 - 28 / w, my = 1 - (36 + top) / h; d = R * 6;
    for (i = 0; i < 10; i++) {
      var X = [Infinity, -Infinity], Y = [Infinity, -Infinity]; P.forEach(function (p) { var v = [p[0] - T[0], p[1] - T[1], p[2] - T[2]], z = d - dot(c, v), a = dot(r, v) * FO * h / w / z, b = dot(u, v) * FO / z; X = [Math.min(X[0], a), Math.max(X[1], a)]; Y = [Math.min(Y[0], b), Math.max(Y[1], b)]; });
      var sx = (X[0] + X[1]) / 2 * d * w / h / FO, sv = ((Y[0] + Y[1]) / 2 + top / h) * d / FO; T = [0, 1, 2].map(function (k) { return T[k] + r[k] * sx + u[k] * sv; }); // a kép közepére
      d = Math.max(R * 1.2, d * Math.max((X[1] - X[0]) / 2 / mx, (Y[1] - Y[0]) / 2 / my));
    }
    return { T: T, d: d, R: R };
  };
  /* view.fit: a már kiszámolt illesztés (ET.home3dFit). A megjelenítő forgatás közben ezt tartja meg: ha képkockánként újra illesztene, a ház forgás közben hol közeledne, hol távolodna, és elúszna a kéz alól */
  ET.home3dCamera = function (B, view, w, h) {
    var cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pit), sp = Math.sin(view.pit), F = view.fit || ET.home3dFit(B, view.yaw, view.pit, w, h), dist = F.d / view.zoom, T = [F.T[0] + view.pan[0], F.T[1] + view.pan[1], F.T[2]];
    var way = (LOOK - T[2]) * cp / Math.max(.1, sp); // at: a képközép helye LOOK magasan
    return { r: [cy, -sy, 0], u: [-sy * sp, -cy * sp, cp], c: [sy * cp, cy * cp, sp], T: T, d: dist, near: Math.max(150, dist - F.R * 2.6), fo: FO, w: w, h: h, mm: 2 * dist / FO / h, xray: !!view.xray, sp: sp, dir: { x: -sy, y: -cy }, flat: cp, at: [T[0] + sy * way, T[1] + cy * way], L: [-.8 * cy + .45 * sy, .8 * sy + .45 * cy, 0] };
  };
  ET.home3dSpot = function (v, p) { var q = [p[0] - v.T[0], p[1] - v.T[1], p[2] - v.T[2]], z = v.d - dot(v.c, q); return z < v.near ? null : [v.w / 2 + dot(v.r, q) * v.fo * v.h / z / 2, v.h / 2 - dot(v.u, q) * v.fo * v.h / z / 2]; };
  ET.home3dRay = function (v, sx, sy) {
    var k = 2 / (v.fo * v.h), a = (sx - v.w / 2) * k, b = (v.h / 2 - sy) * k, l = Math.sqrt(1 + a * a + b * b);
    return { o: [0, 1, 2].map(function (i) { return v.T[i] + v.c[i] * v.d; }), d: [0, 1, 2].map(function (i) { return (v.r[i] * a + v.u[i] * b - v.c[i]) / l; }), near: v.near * l, far: (2 * v.d - v.near) * l };
  };

  // ---------- Találat ----------
  // Vonalfajta, mint az alaprajzon (css: hp-line); a rajz és a találat közös adata. half: fél vastagság CSS képpontban; lift, deep: a mélységvizsgálathoz, mm (deep: ferdén nézve több). Csak rajzi értékek
  var PIPES = { aljzat: { dash: 1, half: 2.2, lift: 40, deep: 110 }, fal: { dash: 0, half: 2.2, lift: 60, deep: 0 }, fodem: { dash: 2, half: 2.7, lift: 40, deep: 0 } };
  function along(ray, t) { return [0, 1, 2].map(function (i) { return ray.o[i] + ray.d[i] * t; }); }
  function sideIn(m, room, wall) { var r = m.shapes.filter(function (x) { return x.room.id === room; })[0]; return r && r.sides.filter(function (s) { return s.id === wall; })[0] || null; }
  function atSide(s, p) { return (p[s.axis === 'x' ? 0 : 1] - s.start) * s.step; } // a fal bal sarkától

  ET.home3dOn = function (m, ray, where) {
    var s = null, r = null, ax = 2, level = where.z;
    if (where.wall) { s = sideIn(m, where.room, where.wall); if (!s) return null; ax = s.axis === 'x' ? 1 : 0; level = s.at; }
    else if (where.room) { r = m.shapes.filter(function (x) { return x.room.id === where.room; })[0]; if (!r) return null; level = where.on === 'mennyezet' ? r.height : 0; }
    var t = (level - ray.o[ax]) / ray.d[ax]; if (!(t > 0 && t < Infinity)) return null;
    var p = along(ray, t), out = { x: p[0], y: p[1], z: p[2] }; out['xyz'.charAt(ax)] = level;
    if (s) { out.room = where.room; out.wall = s.id; out.at = atSide(s, p); out.height = p[2]; out.inside = out.at >= 0 && out.at <= s.hi - s.lo && p[2] >= 0 && p[2] <= s.item.height; }
    if (r) { out.room = where.room; out.inside = ET.insideRoom(r.shape, p[0] - r.x, p[1] - r.y); }
    return out;
  };

  // Hol lép be a sugár egy téglatestbe vagy a parts egy hengeres, kúpos testébe; null: nem találja el
  function enter(ray, b) {
    var lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1], from = -Infinity, to = Infinity;
    for (var i = 0; i < 3; i++) {
      if (Math.abs(ray.d[i]) < 1e-12) { if (ray.o[i] < lo[i] || ray.o[i] > hi[i]) return null; continue; }
      var t0 = (lo[i] - ray.o[i]) / ray.d[i], t1 = (hi[i] - ray.o[i]) / ray.d[i]; from = Math.max(from, Math.min(t0, t1)); to = Math.min(to, Math.max(t0, t1));
    }
    if (from > to) return null; if (b.round) from = enterRound(ray, b, lo, hi);
    return from >= ray.near && from <= ray.far ? from : null;
  }
  function enterRound(ray, b, lo, hi) {
    var ax = b.round.ax, o = (ax + 1) % 3, e = (ax + 2) % 3, H = hi[ax] - lo[ax], k = (b.round.r1 - b.round.r0) / H, q = [ray.o[o] - (lo[o] + hi[o]) / 2, ray.o[e] - (lo[e] + hi[e]) / 2], R = b.round.r0 + k * (ray.o[ax] - lo[ax]), S = k * ray.d[ax], best = Infinity;
    var A = ray.d[o] * ray.d[o] + ray.d[e] * ray.d[e] - S * S, B = q[0] * ray.d[o] + q[1] * ray.d[e] - R * S, C = q[0] * q[0] + q[1] * q[1] - R * R, D = B * B - A * C;
    if (D >= 0) (Math.abs(A) < 1e-12 ? [-C / 2 / B] : [(-B - Math.sqrt(D)) / A, (-B + Math.sqrt(D)) / A]).forEach(function (t) { var z = ray.o[ax] + ray.d[ax] * t; if (z >= lo[ax] && z <= hi[ax]) best = Math.min(best, t); });
    [[lo[ax], b.round.r0], [hi[ax], b.round.r1]].forEach(function (c) { var t = (c[0] - ray.o[ax]) / ray.d[ax]; if (Math.hypot(q[0] + ray.d[o] * t, q[1] + ray.d[e] * t) <= c[1]) best = Math.min(best, t); });
    return best;
  }

  /* Végig a sugáron a falak és az aljzat rácsában. → { hit: az első tömör felület vagy null, clear: az előtte lévő áttetsző falak }, egy felület: { t, ax: erre a tengelyre merőleges, v, cell }. through: a fal töve is áttetsző */
  function march(m, ray, alpha, through) {
    var g = m.grid, S = [g.xs, g.ys, g.zs], out = { hit: null, clear: [] }, marks = [[ray.near, -1], [ray.far, -1]], was = 0;
    S.forEach(function (list, ax) { if (Math.abs(ray.d[ax]) > 1e-12) list.forEach(function (at) { var t = (at - ray.o[ax]) / ray.d[ax]; if (t > ray.near && t < ray.far) marks.push([t, ax]); }); });
    marks.sort(function (a, b) { return a[0] - b[0]; });
    function index(list, v) { if (!list.length || v < list[0] || v >= list[list.length - 1]) return -1; var i = 0; while (list[i + 1] <= v) i++; return i; }
    for (var k = 1; k < marks.length; k++) {
      if (marks[k][0] - marks[k - 1][0] < 1e-7) { if (marks[k - 1][1] >= 0) marks[k][1] = marks[k - 1][1]; continue; }
      var p = along(ray, (marks[k][0] + marks[k - 1][0]) / 2), a = index(S[0], p[0]), b = index(S[1], p[1]), c = a < 0 || b < 0 || index(S[2], p[2]) < 0 ? null : g.cells[b * g.nx + a], v = g.cellAt(c, p[2]);
      if (v && v !== was && k > 1) { var f = { t: marks[k - 1][0], ax: marks[k - 1][1], v: v, cell: c }; if (v === 1 || (v === 2 ? !through : solid(alpha(g.keys[v - 3])))) { out.hit = f; return out; } out.clear.push(f); }
      was = v;
    }
    return out;
  }
  // Melyik szoba melyik fala ez a felület: a szoba felőli lap a szobáé, máshol (a fal tetején, külső oldalán) a legközelebbi fal
  function sideAt(m, ray, f) {
    var p = along(ray, f.t), best = null, least = Infinity, near = DRAW.thin / 2 + 1;
    m.shapes.forEach(function (r) { r.sides.forEach(function (s) {
      var x = s.axis === 'x', u = p[x ? 0 : 1], v = (p[x ? 1 : 0] - s.at) * s.out, faces = f.ax === (x ? 1 : 0) && ray.d[f.ax] * s.out > 0 && Math.abs(v) <= near;
      var k = Math.abs(v) + Math.max(s.lo - u, u - s.hi, 0) + (v < -near ? 1e6 : 0) - (faces ? 1000 : 0); if (k < least) { least = k; best = s; }
    }); });
    return best;
  }

  /* A megérinthető testek. A cső nem ilyen: vonal a képen, azt a nearPipe keresi. Új fajta itt adható hozzá:
     { kind, id, item, small: kis elem, amely a mellette lévő nyílással szemben is előnyt kaphat, solids: tömör testek a parts alakjában, soft: átlátszó vagy üres részek,
       blobs: a testek csoportjai, amelyek a képen egy-egy foltnak látszanak } */
  function targets(m, places) {
    var list = [], byId = {};
    m.fittings.forEach(function (f) { var e = byId['s' + f.id] = { kind: 'szerelveny', id: f.id, item: f, small: true, solids: [], soft: [] }; e.blobs = [e.solids]; list.push(e); });
    m.openings.forEach(function (o) { var hole = Object.assign({ kind: 'nyilas' }, o.box); list.push(byId['n' + o.id] = { kind: 'nyilas', id: o.id, item: o, small: false, solids: [], soft: [hole], blobs: [[hole], []] }); });
    if (places) (m.zones || []).forEach(function (z) { var e = byId['h' + z.id] = { kind: 'hely', id: z.id, item: z, small: false, solids: [], soft: [], blobs: [[], []] }; list.push(e); });
    m.parts.forEach(function (p) {
      var e = byId[ownerOf(p)]; if (!e) return; (p.kind === 'uveg' ? e.soft : e.solids).push(p);
      if (!e.small) e.blobs[p.kind === 'lap' || p.kind === 'kilincs' ? 1 : 0].push(p); // a nyitott ajtólap külön folt
    });
    return list;
  }

  // Egy testcsoport foltja a képen: { hull: domború körvonal, mid: a közepe, r: ekkora kör fér a közepe köré, inner: a testek közepe }
  function blobOf(cam, bodies) {
    var pts = [], inner = [];
    bodies.forEach(function (b) {
      var lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1], mid = [0, 1, 2].map(function (i) { return (lo[i] + hi[i]) / 2; }), i, p = ET.home3dSpot(cam, mid); if (p) inner.push(p);
      if (!b.round) for (i = 0; i < 8; i++) pts.push([i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]);
      else for (i = 0; i < 24; i++) { var end = i % 2, a = (i - end) * Math.PI / 12, q = [], o = (b.round.ax + 1) % 3, e = (o + 1) % 3, R = end ? b.round.r1 : b.round.r0; q[b.round.ax] = (end ? hi : lo)[b.round.ax]; q[o] = mid[o] + Math.cos(a) * R; q[e] = mid[e] + Math.sin(a) * R; pts.push(q); }
    });
    pts = pts.map(function (p) { return ET.home3dSpot(cam, p); }).filter(Boolean).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }); if (!pts.length) return null;
    function half(list) { var h = []; list.forEach(function (p) { while (h.length > 1) { var a = h[h.length - 2], b = h[h.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; h.pop(); } h.push(p); }); return h.slice(0, -1); }
    var hull = pts.length > 1 ? half(pts).concat(half(pts.slice().reverse())) : pts, X = hull.map(function (p) { return p[0]; }), Y = hull.map(function (p) { return p[1]; });
    var out = { hull: hull, inner: inner, mid: [(Math.min.apply(null, X) + Math.max.apply(null, X)) / 2, (Math.min.apply(null, Y) + Math.max.apply(null, Y)) / 2] }; out.r = rim(hull, out.mid).d; return out;
  }
  // A körvonal ponthoz legközelebbi pontja: { d: távolság, p, inside: a pont a folton belül van }
  function rim(hull, q) {
    var best = { d: Infinity, p: null, inside: hull.length > 2 };
    hull.forEach(function (a, i) {
      var b = hull[(i + 1) % hull.length], u = b[0] - a[0], v = b[1] - a[1], k = Math.max(0, Math.min(1, ((q[0] - a[0]) * u + (q[1] - a[1]) * v) / (u * u + v * v || 1))), p = [a[0] + u * k, a[1] + v * k], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < best.d) { best.d = d; best.p = p; } if (u * (q[1] - a[1]) - v * (q[0] - a[0]) < 0) best.inside = false;
    });
    return best;
  }

  /* Az ujjhoz a képen legközelebbi cső: { g: a pipes egy része, p: a hely rajta, off, w: a mélysége, hid: takarva, csak halványan látszik }, vagy null.
     Ha több vonala is az ujj alatt van, előbb a látszó, azután amelyiknek a közepéhez közelebb van az ujj, végül az elülső. covered(p, w): takarja-e valami */
  function nearPipe(m, cam, sx, sy, radius, hidden, covered) {
    var list = [], least = Infinity, wide = ET.tubeScale(cam);
    (m.pipes || []).forEach(function (g, n) {
      if (hidden && hidden[g.on]) return; var lane = m.lanes && m.lanes[n], a0 = [g.from.x, g.from.y, g.from.z], b0 = [g.to.x, g.to.y, g.to.z], a = laneAt(a0, lane, wide), b = laneAt(b0, lane, wide), za = deep(cam, a), zb = deep(cam, b); if (za < cam.near && zb < cam.near) return;
      var edge = cam.near + 1e-6, k = za === zb ? 0 : (edge - za) / (zb - za), cut = function (a, b) { return [0, 1, 2].map(function (i) { return a[i] + (b[i] - a[i]) * k; }); }, mid = cut(a, b), raw = cut(a0, b0); if (za < edge) { a = mid; a0 = raw; za = edge; } else if (zb < edge) { b = mid; b0 = raw; zb = edge; } // a rajzolt helye (a többi mellé csúsztatva), a0–b0: a valódi
      var A = ET.home3dSpot(cam, a), B = ET.home3dSpot(cam, b); if (!A || !B) return; var u = B[0] - A[0], v = B[1] - A[1], l = u * u + v * v, s = l ? Math.max(0, Math.min(1, ((sx - A[0]) * u + (sy - A[1]) * v) / l)) : za < zb ? 0 : 1;
      var line = Math.hypot(A[0] + u * s - sx, A[1] + v * s - sy), off = Math.max(0, line - PIPES[g.on].half * ET.pipeWeight(g.size)); if (off > radius) return;
      var t = s * za / (s * za + (1 - s) * zb), p = [0, 1, 2].map(function (i) { return a0[i] + (b0[i] - a0[i]) * t; }); least = Math.min(least, off); list.push({ g: g, p: p, off: off, mid: line, w: za + (zb - za) * t }); // a távlat miatt a képen mért arány nem a hosszé
    });
    list = list.filter(function (x) { return x.off <= least + .01; }); list.forEach(function (x) { x.hid = covered(x); });
    return list.sort(function (x, y) { return x.hid - y.hid || (Math.abs(x.mid - y.mid) > .5 ? x.mid - y.mid : x.w - y.w); })[0] || null;
  }
  // Egy hely a cső rajzolt vonalán: a többi mellé csúsztatva
  function laneAt(p, lane, wide) { return lane ? [0, 1, 2].map(function (i) { return p[i] + lane.p[i] + lane.v[i] * wide; }) : p; }
  function deep(cam, p) { return cam.d - dot(cam.c, [p[0] - cam.T[0], p[1] - cam.T[1], p[2] - cam.T[2]]); }

  ET.home3dPick = function (m, cam, sx, sy, o) {
    var radius = o && o.radius !== undefined ? o.radius : 22, list = targets(m, o && o.places), memo = {}, xray = cam.xray;
    function alpha(key) { return xray ? 0 : memo[key] === undefined ? memo[key] = ET.home3dAlpha(key, cam.dir, cam.flat, cam.at) : memo[key]; }
    function gap(p) { return Math.hypot(p[0] - sx, p[1] - sy); }
    // Fal mögött, csak halványan látszik-e: az előtte lévő áttetsző falak többet takarnak belőle, mint amennyit mutatnak
    function dim(c, h) { return !xray && c.clear.reduce(function (k, f) { return f.t < h.t ? k * (1 - alpha(m.grid.keys[f.v - 3])) : k; }, 1) < .5; }
    // Áttetsző fal ajtaja, ablaka: nem fogja el, ami mögötte van
    function pass(e) { return !xray && !e.small && !!m.walls[e.id] && !solid(alpha(m.walls[e.id])); }
    // Ami egy képpontban látszik: az első tömör elem, az előtte lévő átlátszó részek és a felületek
    function cast(x, y) {
      var ray = ET.home3dRay(cam, x, y), out = march(m, ray, alpha, xray), end = out.hit ? out.hit.t : Infinity; out.ray = ray; out.first = null; out.soft = [];
      list.forEach(function (e) { if (pass(e)) return; e.solids.forEach(function (b) { var t = enter(ray, b); if (t !== null && t < end) { end = t; out.first = { e: e, t: t, part: b.kind }; } }); });
      list.forEach(function (e) { (pass(e) ? e.soft.concat(e.solids) : e.soft).forEach(function (b) { var t = enter(ray, b); if (t !== null && t < end) out.soft.push({ e: e, t: t, part: b.kind }); }); });
      out.soft.sort(function (a, b) { return a.t - b.t; }); out.end = end; return out;
    }
    function result(kind, id, room, side, ray, t, more) {
      var p = along(ray, t), res = { kind: kind, id: id, room: room, wall: side ? side.id : null, x: p[0], y: p[1], z: p[2], at: side ? atSide(side, p) : null, height: side ? p[2] : null, part: null, off: 0, clear: false, item: null }; for (var k in more) res[k] = more[k]; return res;
    }
    function surface(c, f, clear) {
      if (f.v === 1) { var r = f.cell.room; return result('padlo', r && r.room.id, r && r.room.id, null, c.ray, f.t, { item: r && m.rooms.filter(function (x) { return x.id === r.room.id; })[0] }); }
      var s = sideAt(m, c.ray, f), res = result('fal', s.id, s.item.room.id, s, c.ray, f.t, { clear: clear }); res.at = Math.max(0, Math.min(s.hi - s.lo, res.at)); return res;
    }
    function element(c, h, off) { var i = h.e.item; return result(h.e.kind, h.e.id, i.room, i.wall ? sideIn(m, i.room, i.wall) : null, c.ray, h.t, { part: h.part === 'szerelveny' || h.part === 'hely' ? null : h.part, off: off, item: i }); }

    // üvegnél az üveg, nem a körülötte lévő üres nyílás
    var here = cast(sx, sy), direct = here.first || here.soft.filter(function (x) { return x.e === here.soft[0].e; }).pop() || null, c = here, res = null, best = null, pale = !!direct && direct.e.small && dim(here, direct);
    if (radius > 0 && (pale || !(direct && direct.e.small))) list.forEach(function (e) {
      if (direct && direct.e === e || pale && !e.small) return;
      // a kis elem érintési köre legalább radius sugarú a közepe körül; a nagyé a saját körvonala
      e.blobs.forEach(function (bodies) {
        var b = blobOf(cam, bodies), near = b && rim(b.hull, [sx, sy]), own = e.small && ET.home3dSpot(cam, [e.item.x, e.item.y, e.item.z]); if (!b) return;
        if (!near.inside && near.d > radius - b.r && !(own && gap(own) <= radius)) return;
        if (direct && !pale && !(e.small && gap(b.mid) < middle(direct.e))) return; // nyíláson áll az ujj: a kis elem csak akkor nyer, ha a közepe közelebb van
        var back = Math.min(1, .75 / Math.max(1e-9, Math.hypot(b.mid[0] - near.p[0], b.mid[1] - near.p[1]))), look = [[near.p[0] + (b.mid[0] - near.p[0]) * back, near.p[1] + (b.mid[1] - near.p[1]) * back]].concat(own ? [own] : [], b.inner, b.hull.map(function (p) { return [(p[0] + b.mid[0]) / 2, (p[1] + b.mid[1]) / 2]; }));
        // csak az számít, ami látszik is belőle
        look.map(function (p) { return { p: p, d: gap(p) }; }).filter(function (x) { return x.d <= radius + 1e-6; }).sort(function (x, y) { return x.d - y.d; }).some(function (x) {
          if (best && x.d >= best.rank) return true; var k = cast(x.p[0], x.p[1]), h = k.first && k.first.e === e ? k.first : k.soft.filter(function (q) { return q.e === e; })[0], rank; if (!h) return false;
          rank = x.d + (dim(k, h) ? 1000 : 0); if (pale && rank >= 1000 || best && rank >= best.rank) return false; best = { d: x.d, rank: rank, c: k, h: h }; return true;
        });
      });
    });
    function middle(e) { return Math.min.apply(null, e.blobs.map(function (l) { var b = blobOf(cam, l); return b ? gap(b.mid) : Infinity; })); }

    // a szerelvény és a nyílás megelőzi a csövet; a cső a falat, a padlót és azt a nyílást, amelyik az ujjtól távolabb van
    var tube = direct || best && best.h.e.small ? null : nearPipe(m, cam, sx, sy, radius, o && o.hidden, function (x) {
      if (xray) return false; var q = ET.home3dSpot(cam, x.p), k = cast(q[0], q[1]), look = PIPES[x.g.on]; return k.end * -dot(k.ray.d, cam.c) < x.w - look.lift - look.deep / Math.max(.2, cam.sp);
    });
    if (tube && !(best && best.d <= tube.off)) return pipeHit(tube);
    function pipeHit(x) {
      var q = ET.home3dSpot(cam, x.p), k = cast(q[0], q[1]), p = x.p, at = x.w / -dot(k.ray.d, cam.c), side = null, room = null;
      m.shapes.forEach(function (r) {
        if (x.g.on === 'fal') r.sides.forEach(function (s) { var flat = s.axis === 'x', u = p[flat ? 0 : 1], dir = k.ray.d[flat ? 1 : 0] * s.out; if (Math.abs(p[flat ? 1 : 0] - s.at) < 1 && u > s.lo - 1 && u < s.hi + 1 && (!side || dir > side.dir)) side = { s: s, dir: dir }; }); // a felénk néző oldal
        else if (!room && ET.insideRoom(r.shape, p[0] - r.x, p[1] - r.y)) room = r.room.id;
      });
      side = side && side.s; var res = result('cso', x.g.pipe, side ? side.item.room.id : room, side, k.ray, at, { part: x.g.on, off: x.off, item: x.g, leg: x.g.leg, hid: x.hid }); res.x = p[0]; res.y = p[1]; res.z = p[2]; if (side) { res.at = Math.max(0, Math.min(side.hi - side.lo, atSide(side, p))); res.height = p[2]; }
      res.through = k.clear.filter(function (f) { return f.t < at - 1; }).map(function (f) { return surface(k, f, true); }); return res;
    }

    var clear = here.clear.map(function (f) { return surface(here, f, true); });
    if (best) { c = best.c; res = element(c, best.h, best.d); } else if (direct) res = element(here, direct, 0); else if (here.hit) res = surface(here, here.hit, false); else res = clear.shift() || null;
    if (res) res.through = c === here ? clear.filter(function (f, i) { return !direct || here.clear[i].t < direct.t; }) : c.clear.filter(function (f) { return f.t < best.h.t; }).map(function (f) { return surface(c, f, true); });
    return res;
  };

  // Húzáshoz, az elemek nélkül: az első tömör felület a képernyőponton. { ray, t: a távolsága (Infinity: nincs), x, y, room, wall: a fal vagy null, face: a falnak a szoba felőli oldala }
  ET.home3dFace = function (m, cam, sx, sy) {
    var ray = ET.home3dRay(cam, sx, sy), h = march(m, ray, function (key) { return ET.home3dAlpha(key, cam.dir, cam.flat, cam.at); }).hit, out = { ray: ray, t: h ? h.t : Infinity, room: null, wall: null, face: false }; if (!h) return out;
    var p = along(ray, h.t), s = h.v === 1 ? null : sideAt(m, ray, h); out.x = p[0]; out.y = p[1]; if (!s) { out.room = h.cell.room && h.cell.room.room.id; return out; }
    out.room = s.item.room.id; out.wall = s.id; var n = s.axis === 'x' ? 1 : 0; out.face = h.ax === n && ray.d[n] * s.out > 0 && Math.abs(p[n] - s.at) <= DRAW.thin / 2 + 1; return out;
  };
  /* Szembefordulás egy fallal. Abból a szobából, amelyikre a néző néz (cam.at; házon kívülről a legközelebbi), az a fal, amelyik felé leginkább áll;
     after: { room, wall } ennek a szobának a következő fala. → { room, wall, yaw, at: [x, y, z] ez kerüljön a kép közepére, ends: a fal négy sarka }, vagy null */
  ET.home3dFront = function (m, cam, after) {
    var x = cam.at[0], y = cam.at[1], r = null, l, i, s;
    m.shapes.forEach(function (o) { if (after ? o.room.id === after.room : !r && ET.insideRoom(o.shape, x - o.x, y - o.y)) r = o; });
    if (!r) r = m.shapes.map(function (o) { return { o: o, d: Math.hypot(o.x + o.core.x + o.core.w / 2 - x, o.y + o.core.y + o.core.h / 2 - y) }; }).sort(function (a, b) { return a.d - b.d; }).map(function (q) { return q.o; })[0]; if (!r) return null;
    function out(q) { return q.axis === 'y' ? [q.out, 0] : [0, q.out]; }
    l = r.sides.filter(function (q) { return q.hi - q.lo >= 500; }); if (!l.length) l = r.sides; if (!l.length) return null; i = -1; if (after) l.forEach(function (q, k) { if (q.id === after.wall) i = k; });
    s = i >= 0 ? l[(i + 1) % l.length] : l.map(function (q) { var n = out(q); return { q: q, k: n[0] * cam.dir.x + n[1] * cam.dir.y, d: Math.abs((q.axis === 'y' ? x : y) - q.at) }; }).sort(function (a, b) { return Math.abs(a.k - b.k) > .01 ? b.k - a.k : a.d - b.d; })[0].q;
    var n = out(s), u = (s.lo + s.hi) / 2, v = s.at - s.out * 40; return { room: r.room.id, wall: s.id, yaw: Math.atan2(-n[0], -n[1]), at: s.axis === 'x' ? [u, v, LOOK] : [v, u, LOOK], ends: [[s.lo, 0], [s.hi, 0], [s.lo, r.height], [s.hi, r.height]].map(function (e) { return s.axis === 'x' ? [e[0], v, e[1]] : [v, e[0], e[1]]; }) };
  };
  // Hol van a képen, amiről egy jelzés szól: { at: [x, y, z] a közepe, size: mm }, vagy null. e: { pipe | fitting | opening | room, x, y, z: ha a hely ismert }
  ET.home3dFocus = function (m, e) {
    var l, f, o, b, best; if (e.z !== undefined) return { at: [e.x, e.y, e.z], size: 600 };
    if (e.pipe) { l = m.pipes.filter(function (g) { return g.pipe === e.pipe; }); if (!l.length) return null; best = l.map(function (g) { return { g: g, l: Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y, g.to.z - g.from.z) }; }).sort(function (x, y) { return y.l - x.l; })[0]; f = best.g; return { at: [(f.from.x + f.to.x) / 2, (f.from.y + f.to.y) / 2, (f.from.z + f.to.z) / 2], size: Math.min(best.l, 4500) }; }
    f = e.fitting && m.fittings.filter(function (x) { return x.id === e.fitting; })[0]; if (f) return { at: [f.x, f.y, f.z], size: 900 };
    o = e.opening && m.openings.filter(function (x) { return x.id === e.opening || x.twin === e.opening; })[0]; if (o) { b = o.box; return { at: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2], size: 2400 }; }
    o = e.zone && m.zones.filter(function (x) { return x.id === e.zone; })[0]; if (o) return { at: [o.x, o.y, 0], size: 2400 };
    o = e.room && m.rooms.filter(function (x) { return x.id === e.room; })[0]; return o ? { at: [o.x, o.y, 0], size: Math.max(o.w || 0, o.h || 0, 3000) } : null;
  };
  // Egy szerelvény vagy egy nyílás (a falban lévő része) foltja a képen: { hull: a körvonala, mid, r }, vagy null
  ET.home3dOutline = function (m, cam, id) { var o = m.openings.filter(function (x) { return x.id === id || x.twin === id; })[0]; if (o) return blobOf(cam, [o.box]); var l = m.parts.filter(function (p) { return PRE[p.kind] && p.id === id; }); return l.length ? blobOf(cam, l) : null; };

  // ---------- Megjelenítő ----------
  if (typeof document === 'undefined') return;

  function rgb(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16) / 255; }); }
  function palette(o) { var c = {}; Object.keys(o).forEach(function (k) { c[k] = typeof o[k] === 'string' ? rgb(o[k]) : o[k]; }); return c; }
  var LIGHT = palette({ wall: '#F6F3EE', cap: '#4B586A', floor: '#DCC9AE', slab: '#B9BDC2', temp: '#F2B04A', frame: '#FFFFFF', leaf: '#B98A5B', metal: '#7C8694', glass: '#8EC5E8', board: '#C9D3DF', dark: '#39465A', lamp: '#FFD27A', line: '#28323F', lineA: .6, shade: 1, edge: '#FFFFFF' });
  var DARK = palette({ wall: '#B4BDCB', cap: '#EEF2F8', floor: '#857663', slab: '#3A4559', temp: '#F0A93A', frame: '#DCE3EC', leaf: '#A87A4C', metal: '#9AA7B8', glass: '#6FB4E0', board: '#8FA0B6', dark: '#26324A', lamp: '#FFD27A', line: '#0A101C', lineA: .75, shade: 1.7, edge: '#0F172A' });

  var CAM = 'uniform vec3 r,u,c,T,X;uniform vec4 V;vec4 cam(vec3 p){vec3 q=p+X-T;float w=V.x-dot(c,q);return vec4(dot(r,q)*V.y,dot(u,q)*V.z,(w*(V.x*2.)-V.w*(V.x*2.-V.w)*2.)/(V.x*2.-V.w*2.),w);}'; // V: távolság, x és y nagyítás, közeli sík; a távoli sík 2 * V.x - V.w; X: az arrébb tolt elem eltolása
  var VS = 'attribute vec3 p,n,a;attribute vec4 m;' + CAM + 'varying vec3 N,A,P;varying vec4 M;void main(){N=n;A=a;P=p+X;M=m;gl_Position=cam(p);}';
  var FS = 'precision highp float;varying vec3 N,A,P;varying vec4 M;uniform float O,W;uniform vec3 L,E;void main(){vec3 k=A;' +
    'if(M.x>1.5){float s=fract((P.x+P.y+P.z)/260.);float w=clamp(W/130.,.02,.5);k=mix(k,E,.38+.62*smoothstep(.5-w,.5+w,abs(s-.5)*2.));}' + // csík: hiányzó belmagasság
    'else if(M.x>.5){vec2 g=abs(fract(M.yz/1000.+.5)-.5)*1000.;float w=max(7.,W*.6);k*=1.-.1*(1.-smoothstep(w*.5,w*1.5,min(g.x,g.y)));}' + // a padló rácsa 1 m
    'float d=N.z>.5?1.:(.83+.15*dot(N,L))*mix(.9,1.,smoothstep(-150.,900.,P.z));float o=O*M.w;gl_FragColor=vec4(k*d*o,o);}';
  var LVS = 'attribute vec3 p,q;attribute float s;uniform vec4 S;' + CAM + 'void main(){vec4 a=cam(p),b=cam(q);if(a.w<V.w)a=mix(a,b,(V.w-a.w)/(b.w-a.w));else if(b.w<V.w)b=mix(b,a,(V.w-b.w)/(a.w-b.w));' +
    'vec2 d=(b.xy/b.w-a.xy/a.w)*S.xy;d=length(d)<.0001?vec2(1.,0.):normalize(d);a.xy+=vec2(-d.y,d.x)/S.xy*s*S.z*a.w;a.z-=S.w*a.w;gl_Position=a;}';
  var LFS = 'precision mediump float;uniform vec4 K;void main(){gl_FragColor=vec4(K.rgb*K.a,K.a);}';
  /* Csövek: hengeres vonalak lekerekített véggel. Közelről a valós vastagságukban (e.w: a sugaruk mm-ben), messziről legalább H képpontos fél vastagsággal (e.z: ennek a szorzója), hogy látszódjanak.
     p, q: a darab két vége, b, c: a szétterítésük, Y: ennek a szorzója (js/home3d-tube.js); e.x: melyik oldal, e.y: 0 az eleje, 1 a vége. A: ennyivel szélesebb (szegély), képpont. G: ennyivel hoz közelebb a
     mélységvizsgálat, hogy a fal síkjában és a padló alatt futó cső ne tűnjön el a saját felületében. I: egy ér helye és fél szélessége a csőben, a cső fél szélességéhez mérve ([0, 1]: maga a cső).
     D: a minta (0 folytonos, 1 szaggatott, 2 pontozott), J: egy CSS képpont, P: ugyanez a pontok közéhez, a vastagabb csőnél több, M: csíkos ér második színe (M.w = 1), Q: a henger árnyéka */
  var PVS = 'attribute vec3 p,q,b,c0;attribute vec4 e;uniform vec2 S,I;uniform float H,A,G,J,Y;' + CAM + 'varying vec4 F;varying float R;void main(){vec4 a=cam(p+b*Y),n=cam(q+c0*Y);if(a.w<V.w)a=mix(a,n,(V.w-a.w)/(n.w-a.w));else if(n.w<V.w)n=mix(n,a,(V.w-n.w)/(a.w-n.w));' +
    'float t=max(H*e.z,e.w*V.z*S.y*.5/a.w),g=t*I.y+A;vec2 k=(n.xy/n.w-a.xy/a.w)*S*.5;R=length(k);vec2 d=R<.01?vec2(1.,0.):k/R,m=vec2(-d.y,d.x);float h=g+J;vec2 o=m*(e.x*h+t*I.x*(e.y>.5?-1.:1.))-d*h;a.xy+=o*2./S*a.w;' +
    'float w=max(a.w-G,V.w);a.z=(w*(V.x*2.)-V.w*(V.x*2.-V.w)*2.)/(V.x*2.-V.w*2.)/w*a.w;F=vec4((e.y>.5?R+h:-h)*a.w,e.x*(e.y>.5?-h:h)*a.w,g*a.w,a.w);gl_Position=a;}';
  var PFS = 'precision highp float;uniform vec4 K,M;uniform float D,J,P,Q;varying vec4 F;varying float R;void main(){vec3 f=F.xyz/F.w;float x=f.x-clamp(f.x,0.,R),H=f.z;' +
    'if(D>1.5){float m=8.*P,t=mod(f.x+m*.5,m)-m*.5;x=abs(x)>0.&&abs(t)<abs(x)?x:t;}else if(D>.5){float m=16.*J,t=mod(f.x,m),l=9.*J;t=t<l?0.:min(t-l,m-t);x=abs(x)>0.?x:t;}' +
    'float o=K.a*clamp((H-length(vec2(x,f.y)))/J*1.4+.5,0.,1.);if(o<.004)discard;float y=f.y/max(H,.01);vec3 k=M.w>.5&&mod(f.x,10.*J)<4.*J?M.rgb:K.rgb;k*=1.-Q*y*y;gl_FragColor=vec4(k*o,o);}';
  var XRAY = { wall: .2, floor: .5, line: .55, shade: .5 }; // röntgen: a falak, az aljzat, a falak élei és az árnyék erőssége; a wall a csúszkával állítható
  var TUBE = 16, WHOLE = [0, 1], CLEAR = 3.2, TUBEIN = rgb('#EEF1F5'); // a cső csúcsonként ennyi szám; röntgennél a fél vastagsága legalább ennyi képpont; a cső belseje
  var NONE = [0, 0, 0], stat = { contexts: 0, live: 0, draws: 0, ms: 0 }; // méréshez és teszthez; ms: a legutóbbi képkocka programideje

  // A rajz színei: az alap (o), a csöveké ugyanabból a CSS-változóból, mint az alaprajzon, és a körök szerinti eltérés (look, vagy null):
  // fade: { szerelvény: true } a halványak, tint: { cső: { color: a színe ebben a listában, vagy null: a felületéé, dim: halvány, tag: a kettő együtt, a csoportosításhoz } }
  function colorsOf(host, o, home, look) {
    var st = getComputedStyle(host), out = Object.assign({}, o, { fade: {}, tint: {}, cores: {} }); function css(k) { return rgb(st.getPropertyValue(k).trim()); }
    Object.keys(PIPES).forEach(function (k) { out[k] = css('--hp-' + k); }); if (!look) return out;
    (home.pipes || []).forEach(function (c) { var k = look.pipe(c.id); if (k.color) out[k.color] = out[k.color] || css(k.color); out.tint[c.id] = { color: k.color || null, dim: !!k.dim, tag: (k.color || '') + (k.dim ? ' halvany ' : ' ') }; });
    if (look.cores) (home.pipes || []).forEach(function (c) { var l = look.cores(c.id), at = ET.tubeCores(l.length); out.cores[c.id] = l.map(function (x, i) { return { at: at[i].at, half: at[i].half, color: rgb(x.color), two: x.two ? rgb(x.two) : NONE, dash: !!x.two }; }); });
    (home.fittings || []).forEach(function (f) { var k = look.fit(f.id); if (k && k.dim) out.fade[f.id] = true; }); return out;
  }
  var PLAIN = { color: null, dim: false, tag: ' ' };

  // Egy WebGL-környezet a megadott vásznon; null, ha a böngésző nem ad. Bezáráskor elengedjük, mert telefonon egyszerre kevés lehet
  function engine(cv) {
    var gl = null, face, line, pipe, still, moving, tubes, C, pool = newPool(true), room = { l: new Float32Array(0), p: new Float32Array(0) }, doors = {}; // still: az álló kép, moving: ami a mozgatás miatt más, tubes: amelyiknek a csövei most látszanak
    try { gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true }); } catch (e) { gl = null; }
    if (!gl) return null; stat.contexts++; stat.live++;
    function program(vs, fs, names, unis) {
      var pr = gl.createProgram(), o = { pr: pr, a: {}, u: {} };
      [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (q) { var s = gl.createShader(q[0]); gl.shaderSource(s, q[1]); gl.compileShader(s); gl.attachShader(pr, s); });
      gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
      names.forEach(function (n) { o.a[n] = gl.getAttribLocation(pr, n); }); unis.forEach(function (n) { o.u[n] = gl.getUniformLocation(pr, n); }); return o;
    }
    function setup() {
      face = program(VS, FS, ['p', 'n', 'a', 'm'], ['r', 'u', 'c', 'T', 'X', 'V', 'O', 'W', 'L', 'E']); line = program(LVS, LFS, ['p', 'q', 's'], ['r', 'u', 'c', 'T', 'X', 'V', 'S', 'K']); pipe = program(PVS, PFS, ['p', 'q', 'b', 'c0', 'e'], ['r', 'u', 'c', 'T', 'V', 'S', 'I', 'H', 'A', 'G', 'K', 'M', 'D', 'J', 'P', 'Q', 'Y']); if (!face || !line || !pipe) return false; // a cső X-e mindig nulla
      still = newSet(); moving = newSet(); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.frontFace(gl.CW); gl.cullFace(gl.BACK); // a rajz y tengelye lefelé nő, ezért fordított a körbejárás
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0); return true;
    }
    function newSet() { return { fb: gl.createBuffer(), lb: gl.createBuffer(), pb: gl.createBuffer(), pipes: [], all: null, on: { faces: [], lines: [], shade: [], glass: [] }, whole: true }; }
    function space(t, n) { if (room[t].length < n) room[t] = new Float32Array(Math.ceil(n * 1.25)); return room[t]; }
    function layer(id) { return id === 'fal' ? 1 : id.charAt(0) === 's' ? 3 : 0; } // a röntgen rétegei: 0: nyílás, 1: fal, 2: aljzat, 3: szerelvény
    // A pool tartalma a két tárolóba; az elemek helye megmarad, így egy elem az álló képből kihagyható
    function fill(set, use) {
      var F = 0, L = 0, all = { faces: [], lines: [], shade: [], glass: [] }, i, j; eachSink(pool, function (k) { F += k.n; }); pool.lines.forEach(function (k) { F -= k.n; L += k.n * 7; }); // egy él 6 szám, kirajzolva 6 csúcs × 7
      gl.bindBuffer(gl.ARRAY_BUFFER, set.fb); gl.bufferData(gl.ARRAY_BUFFER, F * 4, use); F = 0;
      function add(list, k) { var at = F / STRIDE, key = k.key.split('|'); if (k.n) gl.bufferSubData(gl.ARRAY_BUFFER, F * 4, k.a.subarray(0, k.n)); F += k.n; k.own.forEach(function (o) {
        var from = o.from; if (o.id === 'fal' && k.low) { list.push({ k: key, id: o.id, w: 2, from: at, n: k.low / STRIDE }); from = k.low; }
        list.push({ k: key, id: o.id, w: layer(o.id), from: at + from / STRIDE, n: (o.to - from) / STRIDE }); }); }
      pool.faces.forEach(function (k) { add(all.faces, k); }); add(all.shade, pool.shade); add(all.glass, pool.glass);
      var l = space('l', L); L = 0; pool.lines.forEach(function (k) {
        var at = L / 7, key = k.key.split('|'), e = k.a; k.own.forEach(function (o) { all.lines.push({ k: key, id: o.id, w: layer(o.id), from: at + o.from, n: o.to - o.from }); });
        for (i = 0; i < k.n; i += 6) {
          var x = e[i], y = e[i + 1], z = e[i + 2], u = e[i + 3], v = e[i + 4], w = e[i + 5];
          for (j = 0; j < 6; j++, L += 7) { var end = j === 2 || j > 3; l[L] = end ? u : x; l[L + 1] = end ? v : y; l[L + 2] = end ? w : z; l[L + 3] = end ? x : u; l[L + 4] = end ? y : v; l[L + 5] = end ? z : w; l[L + 6] = j === 1 || j === 5 ? -1 : 1; }
        }
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, set.lb); gl.bufferData(gl.ARRAY_BUFFER, l.subarray(0, L), use); set.all = all; show(set, {}, {});
    }
    // Felületenként, méretenként és színenként egy tömb, azon belül csövenként (subs); a parts sorrendje adja, melyik rész melyik csőé
    function fillPipes(set, list, lanes, use) {
      var path = ET.tubePath(list, lanes), n = 0, a = space('p', path.length * 6 * TUBE), kinds = [], of = {}; // of: a felület, a szín és a méret csoportja
      path.forEach(function (d) {
        var g = list[d.i], t = C.tint[g.pipe] || PLAIN, f = ET.pipeWeight(g.size), id = g.on + ' ' + t.tag + f, k = of[id]; if (!k) kinds.push(k = of[id] = { on: g.on, f: f, color: t.color, dim: t.dim, subs: [], by: {} });
        var s = k.by[g.pipe]; if (!s) k.subs.push(s = k.by[g.pipe] = { id: g.pipe, list: [] }); s.list.push(d);
      });
      var ons = Object.keys(PIPES); kinds.sort(function (x, y) { return y.dim - x.dim || ons.indexOf(x.on) - ons.indexOf(y.on); }); // a kiemelt kör kerül felülre
      kinds.forEach(function (k) {
        k.from = n / TUBE; k.subs.forEach(function (s) {
          s.from = n / TUBE; for (var i = 0; i < s.list.length; i++) for (var j = 0, d = s.list[i], g = list[d.i], thin = lanes[d.i] ? .72 : 1; j < 6; j++, n += TUBE) { // két háromszög: az eleje két oldala, a vége két oldala
            var end = j === 2 || j > 3, p = end ? d.b : d.a, q = end ? d.a : d.b, m = 0; for (; m < 3; m++) { a[n + m] = p.p[m]; a[n + 3 + m] = q.p[m]; a[n + 6 + m] = p.v[m]; a[n + 9 + m] = q.v[m]; }
            a[n + 12] = j === 1 || j === 5 ? -1 : 1; a[n + 13] = end ? 1 : 0; a[n + 14] = k.f * thin; a[n + 15] = (g.size || ET.TUBE_DRAW.size) / 2;
          }
          s.n = n / TUBE - s.from; s.list = null;
        }); k.n = n / TUBE - k.from; k.by = null;
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, set.pb); gl.bufferData(gl.ARRAY_BUFFER, a.subarray(0, n), use); set.pipes = kinds; tubes = set;
    }
    // Előbb a takart részek halványan, azután a látszók; mindkettő világos (sötét) szegéllyel, hogy a falon és a padlón is elváljon
    function pipes(v) {
      var list = tubes.pipes.filter(function (b) { return b.n && !(v.hidden && v.hidden[b.on]); }); if (!list.length) return;
      use(pipe, tubes.pb, [['p', 3, 0], ['q', 3, 3], ['b', 3, 6], ['c0', 3, 9], ['e', 4, 12]], TUBE, v); gl.uniform2f(pipe.u.S, v.w, v.h); gl.uniform1f(pipe.u.J, v.px); gl.uniform1f(pipe.u.Y, v.wide); gl.uniform4f(pipe.u.M, 0, 0, 0, 0);
      // c: szín, al: erősség, half: fél vastagság, more: a szegély, dash: minta, core: [helye, fél szélessége]
      function stroke(b, r, c, al, half, more, dash, core, round) {
        var o = PIPES[b.on]; gl.uniform1f(pipe.u.H, half * v.px); gl.uniform1f(pipe.u.A, more * v.px); gl.uniform1f(pipe.u.D, dash); gl.uniform1f(pipe.u.P, b.f * v.px); gl.uniform1f(pipe.u.G, o.lift + o.deep / Math.max(.2, v.sp)); gl.uniform2f(pipe.u.I, core[0], core[1]); gl.uniform1f(pipe.u.Q, round);
        gl.uniform4f(pipe.u.K, c[0], c[1], c[2], al * (b.dim ? .22 : 1)); gl.drawArrays(gl.TRIANGLES, r.from, r.n);
      }
      if (v.xray) inside(); else [[gl.GREATER, .5, 0], [gl.LEQUAL, 1, .9]].forEach(function (z) {
        gl.depthFunc(z[0]); if (z[2]) list.forEach(function (b) { stroke(b, b, C.edge, z[2], PIPES[b.on].half, 1.8, 0, WHOLE, 0); });
        list.forEach(function (b) { stroke(b, b, C[b.color || b.on], z[1], PIPES[b.on].half, 0, PIPES[b.on].dash, WHOLE, .35); });
      });
      gl.depthFunc(gl.LEQUAL);
      // Röntgen: mindenen át; a cső fala a szokásos színű keret, belül világos, benne az erek a színükkel
      function inside() {
        gl.depthFunc(gl.ALWAYS); list.forEach(function (b) { stroke(b, b, C.edge, .9, CLEAR, 1.2, 0, WHOLE, 0); }); list.forEach(function (b) { stroke(b, b, C[b.color || b.on], 1, CLEAR, 0, PIPES[b.on].dash, WHOLE, .35); });
        if (!v.cores) return; // messziről az erek csak zavarnák a képet: a cső tele, a színével
        list.forEach(function (b) { stroke(b, b, TUBEIN, 1, CLEAR, 0, 0, [0, .8], .12); });
        list.forEach(function (b) { b.subs.forEach(function (s) { (C.cores[s.id] || []).forEach(function (x) { gl.uniform4f(pipe.u.M, x.two[0], x.two[1], x.two[2], x.dash ? 1 : 0); stroke(b, s, x.color, 1, CLEAR, 0, 0, [x.at, x.half], .3); }); }); }); gl.uniform4f(pipe.u.M, 0, 0, 0, 0);
      }
    }
    // Mi látszik a tárolóból: a skip elemei nélkül, a shift elemei arrébb; az egymás utáni, együtt mozgó részek összevonva
    function show(set, skip, shift) {
      set.whole = !Object.keys(skip).length && !Object.keys(shift).length; ['faces', 'lines', 'shade', 'glass'].forEach(function (t) {
        var list = set.on[t] = [], last = null; set.all[t].forEach(function (b) {
          if (skip[b.id] || !b.n) return; var x = shift[b.id] || NONE;
          if (last && t !== 'glass' && last.k === b.k && last.w === b.w && last.from + last.n === b.from && same(last.x, x)) last.n += b.n; else list.push(last = { k: b.k, id: b.id, w: b.w, from: b.from, n: b.n, x: x });
        });
      });
    }
    function load(model, colors) { doors = model.walls; pool = newPool(true); meshInto(pool, model, C = colors, null); fill(still, gl.STATIC_DRAW); still.doors = doors; fillPipes(still, model.pipes, model.lanes, gl.STATIC_DRAW); clear(); }
    function move(model, change) { doors = model.walls; meshInto(pool, model, C, change); fill(moving, gl.DYNAMIC_DRAW); show(still, change.skip, change.shift); if (change.pipes) fillPipes(moving, model.pipes, model.lanes, gl.DYNAMIC_DRAW); else tubes = still; }
    function clear() { moving.on = { faces: [], lines: [], shade: [], glass: [] }; tubes = still; }
    function settle() { doors = still.doors; clear(); if (!still.whole) show(still, {}, {}); } // csak az álló kép, egészben
    function use(pr, buf, attrs, stride, v) {
      gl.useProgram(pr.pr); gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (var i = 0; i < 5; i++) gl.disableVertexAttribArray(i);
      attrs.forEach(function (q) { gl.enableVertexAttribArray(pr.a[q[0]]); gl.vertexAttribPointer(pr.a[q[0]], q[1], gl.FLOAT, false, stride * 4, q[2] * 4); });
      gl.uniform3fv(pr.u.r, v.r); gl.uniform3fv(pr.u.u, v.u); gl.uniform3fv(pr.u.c, v.c); gl.uniform3fv(pr.u.T, v.T); gl.uniform4f(pr.u.V, v.d, v.fo * v.h / v.w, v.fo, v.near);
    }
    // v: az ET.home3dCamera kamerája, de w, h a vászon képpontban; px: egy CSS képpont
    function draw(v) {
      var alpha = {};
      function al(k) { return k === 'tomor' ? 1 : alpha[k] === undefined ? alpha[k] = ET.home3dAlpha(k, v.dir, v.flat, v.at) : alpha[k]; }
      if (cv.width !== v.w || cv.height !== v.h) { cv.width = v.w; cv.height = v.h; } gl.viewport(0, 0, v.w, v.h);
      gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      // Mindkét tárolóból, ugyanabban a sorrendben: így a mozgó rész pontosan olyan, mintha az álló képben volna
      function faces(pick, fn) { [still, moving].forEach(function (set) { var list = pick(set); if (!list.length) return; use(face, set.fb, [['p', 3, 0], ['n', 3, 3], ['a', 3, 6], ['m', 4, 9]], STRIDE, v); gl.uniform1f(face.u.W, v.mm); gl.uniform3fv(face.u.L, v.L); gl.uniform3fv(face.u.E, C.temp); list.forEach(fn); }); }
      // look(b): milyen erős az él, vagy null: most nem kell
      function lines(look, color) { [still, moving].forEach(function (set) {
        var col = color || C.line, list = set.on.lines.map(function (b) { return { b: b, a: look(b) }; }).filter(function (x) { return x.a !== null; }); if (!list.length) return;
        use(line, set.lb, [['p', 3, 0], ['q', 3, 3], ['s', 1, 6]], 7, v); gl.uniform4f(line.u.S, v.w, v.h, 1.1 * v.px, .00035); list.forEach(function (x) { gl.uniform4f(line.u.K, col[0], col[1], col[2], C.lineA * x.a); gl.uniform3fv(line.u.X, x.b.x); gl.drawArrays(gl.TRIANGLES, x.b.from, x.b.n); });
      }); }
      function edges(clear) { return function (b) { var a = Math.max.apply(null, b.k.map(al)); return solid(a) === clear ? null : clear ? .35 + .65 * a : 1; }; }
      // áttetsző felületek: előbb a mélységük, így egymáson át nem halmozódnak, és a forgatáskor nem villognak
      function veil(pick, o) {
        gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.colorMask(false, false, false, false); faces(pick, function (x) { run(x.b || x, 1); });
        gl.depthMask(false); gl.colorMask(true, true, true, true); faces(pick, function (x) { run(x.b || x, o || x.a); }); gl.disable(gl.CULL_FACE);
      }
      function run(b, o) { gl.uniform1f(face.u.O, o); gl.uniform3fv(face.u.X, b.x); gl.drawArrays(gl.TRIANGLES, b.from, b.n); }
      // két fal közti lap csak akkor kell, ha az egyik áttetsző: a tömörebbé
      function walls(clear) { return function (set) { return set.on.faces.map(function (b) { var a = al(b.k[0]), o = b.k[1] ? al(b.k[1]) : 0; return { b: b, a: a, on: !b.k[1] || !solid(o) && a > o + .01 }; }).filter(function (x) { return x.on && solid(x.a) !== clear; }); }; }
      if (v.xray) { through(); return; }
      gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); faces(walls(false), function (x) { run(x.b, 1); });
      gl.enable(gl.BLEND); gl.depthMask(false); gl.disable(gl.CULL_FACE); faces(function (set) { return set.on.shade; }, function (b) { run(b, C.shade); }); faces(function (set) { return set.on.glass; }, function (b) { var on = doors[b.id.slice(1)]; run(b, .42 * (on ? al(on) : 1)); }); // áttetsző falban az üveg is halvány
      lines(edges(false));
      pipes(v); // az áttetsző falak ezután kerülnek rá, így azokon átlátszik
      var ghosts = walls(true); if (ghosts(still).length + ghosts(moving).length) { veil(ghosts); lines(edges(true)); }
      gl.depthMask(true); stat.draws++;
      // Röntgen; a két fal közti lapok itt nem kellenek
      function through() {
        function kind(w) { return function (set) { return set.on.faces.filter(function (b) { return b.w === w && !b.k[1]; }); }; }
        gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); faces(kind(0), function (b) { run(b, 1); });
        gl.enable(gl.BLEND); veil(kind(2), XRAY.floor); faces(function (set) { return set.on.shade; }, function (b) { run(b, C.shade * XRAY.shade); }); faces(function (set) { return set.on.glass; }, function (b) { run(b, .42); });
        lines(function (b) { return b.w === 1 ? XRAY.line : null; }, C.cap); lines(function (b) { return b.w ? null : 1; }); if (v.ghost > .01) veil(kind(1), v.ghost); pipes(v);
        gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); faces(kind(3), function (b) { run(b, 1); });
        gl.enable(gl.BLEND); gl.disable(gl.CULL_FACE); lines(function (b) { return b.w === 3 ? 1 : null; }); stat.draws++;
      }
    }
    var freed = false;
    return { setup: setup, load: load, move: move, settle: settle, draw: draw, lost: function () { return gl.isContextLost(); }, free: function () { if (freed) return; freed = true; stat.live--; var x = gl.getExtension('WEBGL_lose_context'); if (x && !gl.isContextLost()) x.loseContext(); cv.width = cv.height = 1; } };
  }

  // ---------- Az ablak ----------
  var SLOP = 8; // képpont: ennél kisebb mozdulat koppintás
  var xray = false; // a röntgen állása; nézetváltáskor is megmarad
  var shut = null, now = null, now3 = null, hand = null; // now3: a nyitott kép frissítése, hand: a mozgatás hívásai
  function close() { if (shut) shut(); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  /* A ?meres címmel megnyitott program a képre írja a képkockaszámot és a programidőt. Csak kirajzolt képkockánál számol, magától nem rajzoltat.
     Az utolsó összefüggő mozgásból: legfeljebb 120 képkocka; megálláskor az értékek kint maradnak */
  function gauge(el) {
    var at = new Float64Array(120), ms = new Float64Array(120), n = 0, wrote = 0, timer = 0;
    function mid(a) { return Array.prototype.slice.call(a).sort(function (x, y) { return x - y; }); }
    function one(v) { return v.toFixed(1).replace('.', ','); }
    function write() {
      timer = 0; wrote = performance.now(); var c = Math.min(n, 120); if (c < 2) return; var t = mid(at.subarray(0, c)), m = mid(ms.subarray(0, c));
      el.textContent = Math.round((c - 1) * 1000 / (t[c - 1] - t[0])) + ' kép/mp · program ' + one(m[c >> 1]) + ' ms, legtöbb ' + one(m[c - 1]) + ' ms · ' + c + ' kép';
    }
    return {
      add: function (t, d) { if (n && t - at[(n - 1) % 120] > 250) n = 0; at[n % 120] = t; ms[n % 120] = d; n++; if (timer) clearTimeout(timer); timer = 0; if (t - wrote > 500 && n > 10) write(); else timer = setTimeout(write, 300); },
      stop: function () { clearTimeout(timer); }
    };
  }
  /* A kép a host elem fölött áll, a program többi része közben is használható.
     home: p.home; o: { host, hidden: { felület: true } a most nem látszó csövek, fix(jelzés): a felhasználó egy hiányzó adatra koppintott, leave(): vissza az alaprajzra,
     look: a körök színe és kiemelése, a csövek erei (js/home-circuit-ui.js, js/home-wire-ui.js: look3d), vagy null, edit: a szerkesztés (a fájl elején), vagy hiányzik,
     todos(): a terv többi teendője a hibalistába, auto(): Automatikus nyomvonalépítés gomb, room(azonosító): koppintás egy szoba nevére } */
  function show(home, o) { if (now3 && shut) now3(home, o); else open(home, o); }
  function open(home, o) {
    close(); o = o || {};
    var box = document.createElement('div'), only = null, was = JSON.stringify(home), model, live = null, next = null, broken = false, meter = null, eng = null, raf = 0, ps = {}, B = null, base = null, anim = null, PIT = [.16, Math.PI / 2], yaw, pit, zm, pan, two = null, dark = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : { matches: false };
    box.className = 'v3-dlg h3-dlg'; box.setAttribute('aria-label', 'A lakás 3D-ben');
    box.setAttribute('role', 'region');
    box.innerHTML = '<div class="h3-top"><div class="h3-rooms" role="group" aria-label="Mi látszik"></div><div class="h3-flips">' + (o.edit ? '<button type="button" class="btn h3-flip" role="switch" data-h3="snap" aria-label="Igazodás a falakhoz és a rácshoz"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v8a6 6 0 0012 0V4h-4v8a2 2 0 01-4 0V4zM6 8h4M14 8h4"/></svg></button>' : '') +
      '<button type="button" class="btn h3-flip" role="switch" data-h3="xray" aria-label="Röntgen: áttetsző falak"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8" stroke-dasharray="3 2.4"/></svg><span>Röntgen</span></button></div></div>' +
      '<div class="h3-bar"></div><div class="h3-view"><canvas tabindex="0" role="img"></canvas><div class="h3-mains" role="group" aria-label="Az elosztóból induló csövek" hidden></div><div class="h3-say" role="status" hidden></div><svg class="h3-lead" aria-hidden="true"><path/><path class="h3-dots"/></svg><div class="h3-names" aria-hidden="true"></div><i class="h3-aim" aria-hidden="true" hidden></i><label class="h3-fade" hidden><span>Falak</span><input type="range" min="0" max="60" step="5" aria-label="A falak erőssége röntgennél"></label>' + (o.auto ? '<button type="button" class="btn h3-auto" data-h3="auto">Automatikus nyomvonalépítés</button>' : '') + (o.edit ? '<button type="button" class="btn h3-pen" data-h3="pipe">Cső rajzolása</button><button type="button" class="btn h3-pull" data-h3="wire">Vezeték húzása</button><button type="button" class="btn h3-add" data-h3="add">Új elem</button><button type="button" class="btn h3-walls" data-h3="walls">Falak</button>' : '') + '<div class="h3-over"></div><div class="h3-off" role="alert" hidden></div>' + (/[?&]meres(&|=|$)/.test(location.search) ? '<div class="h3-meres" aria-hidden="true">Mérés: mozgasd a képet</div>' : '') + '</div><details class="h3-miss"><summary></summary><div></div></details>' +
      '<div class="v3-foot"><button type="button" class="btn" data-h3="out" aria-label="Kicsinyítés">−</button><button type="button" class="btn" data-h3="in" aria-label="Nagyítás">+</button><button type="button" class="btn" data-h3="top">Felülről</button><button type="button" class="btn" data-h3="front">Szemből</button><button type="button" class="btn" data-h3="home">Alapnézet</button>' + '</div>';
    function q(s) { return box.querySelector(s); }
    var cv = q('canvas'), names = q('.h3-names'), off = q('.h3-off'), miss = q('.h3-miss'), lead = q('.h3-lead path'), dots = q('.h3-dots'), say = q('.h3-say'), ring = q('.h3-aim'), fade = q('.h3-fade'), told = [], aimed = null, open1 = null; if (q('.h3-meres')) meter = gauge(q('.h3-meres'));
    q('.h3-view').addEventListener('gesturestart', function (e) { e.preventDefault(); }); // iPhone: az oldal nagyítása

    // A két kapcsoló állása
    function flips() { [['xray', xray], ['snap', !!o.edit && o.edit.snap()]].forEach(function (k) { var b = q('[data-h3="' + k[0] + '"]'); if (b) b.setAttribute('aria-checked', String(k[1])); }); fade.hidden = !xray; fade.lastChild.value = String(Math.round(XRAY.wall * 100)); }
    fade.lastChild.addEventListener('input', function (e) { XRAY.wall = Number(e.target.value) / 100; ask(); });
    function fit() {
      var b = o.host.getBoundingClientRect(), sheet = document.querySelector('#sheet.beside[open]'), s = sheet && sheet.getBoundingClientRect(), low = !!s && s.left < b.left + b.width / 2 && s.top > b.top && s.bottom >= b.bottom - 1; // alul nyíló lap: a kép fölötte marad
      box.classList.toggle('h3-low', low); ['left', 'top', 'width', 'height'].forEach(function (k) { box.style[k] = (k === 'height' && low ? s.top - b.top : b[k]) + 'px'; }); var bar = o.host.parentNode.querySelector('.hm-bar'); if (bar) box.style.setProperty('--h3-bar', bar.offsetHeight + 'px'); }
    // Kirajzolás után: a hely és a lakás is változhatott
    function update(h, more) {
      var text = JSON.stringify(h), key = keyOf(o); o = more; fit(); flips();
      if (text === was) { if (key !== keyOf(o) && eng && !eng.lost()) recolor(); ask(); return; } was = text; home = h;
      if (only && !home.rooms.some(function (r) { return r.id === only; })) only = null; list(); if (eng && !eng.lost()) { build(); ask(); }
    }
    // Csak a körök színe vagy a kiemelés más: a kamera a helyén marad, és a folyamatban lévő mozgatás is folytatódik
    function recolor() { var go = next || live; build(true); next = go; }
    function keyOf(o) { return o.look && o.look.key; }
    // ---- Egy cső útja ---- way: a kiemelt cső azonosítója; ilyenkor csak az az út látszik élénken, az elosztótól a végéig, a többi halvány
    var way = null, path = null, flow = null, MANY = 12, NEARER = 2.2, CLOSE = 3; // MANY csőnél többnél, ha már vannak körök, az egész lakáson felirat csak NEARER-szeres nagyítástól vagy egy kiemelt útnál van
    function followTo(id) { if (id === way) return; way = id; if (eng && !eng.lost()) recolor(); ask(); }
    function follow(id) { way = id && id !== way ? id : null; if (eng && !eng.lost()) recolor(); ask(); }
    /* Az egész lakáson a szín azt mutatja, melyik, az elosztóból induló csőről megy (a kép fölötti gombok színe ugyanez), nem a kört: így követhető, mi honnan jön.
       Egy szobánál, kiemelt körnél és felület szerinti színezésnél a szokásos szín marad. lines: { cső: a színe száma }, vagy null */
    var lines = null;
    function byLine(k) {
      var l = home.pipes || [], no = {}; if (only || !k || flow.mains.length < 2 || !l.some(function (c) { return k.pipe(c.id).color; }) || l.some(function (c) { return k.pipe(c.id).dim; })) return null;
      flow.mains.forEach(function (m, i) { no[m.id] = i % ET.CIRCUIT_COLORS; }); var out = {}; l.forEach(function (c) { if (flow.line[c.id]) out[c.id] = no[flow.line[c.id]]; }); return out;
    }
    function lineLook(k) {
      if (!lines) return k; var out = Object.assign({}, k); function own(id, c) { return lines[id] === undefined ? c : '--hc-' + lines[id]; }
      out.pipe = function (id) { var q = k.pipe(id); return { color: own(id, '--faint'), dim: q.dim, chips: q.chips && q.chips.map(function (x) { return x.c && typeof x.c.color === 'number' && lines[id] !== undefined ? { text: x.text, c: { color: lines[id] } } : x; }) }; };
      out.fit = function (id) { var q = k.fit(id); return q && Object.assign({}, q, { color: q.color && own(flow.up[id], q.color) }); }; return out;
    }
    function lookNow() {
      var k = lineLook(o.look); if (!path) return k; var plain = { pipe: function () { return { color: null, chips: [] }; }, fit: function () { return null; } }, b = k || plain, out = {}; for (var i in b) out[i] = b[i];
      out.pipe = function (id) { var q = b.pipe(id); return path.pipes[id] ? { color: q.color, chips: q.chips || [], dim: false } : { color: q.color, chips: null, dim: true }; };
      out.fit = function (id) { var q = b.fit(id); return path.fits[id] ? q && Object.assign({}, q, { dim: false }) : { dim: true, far: false, mark: null, color: null }; }; return out;
    }
    function mains() {
      var e = q('.h3-mains'), l = only ? [] : flow.mains; e.hidden = l.length < 2; if (e.hidden) return; var name = function (id) { return ET.roomLabel(home.rooms, home.rooms.filter(function (r) { return r.id === id; })[0]); }, size = function (m) { var c = home.pipes.filter(function (x) { return x.id === m.id; })[0]; return c.size ? c.size + '-es' : 'cső'; };
      e.innerHTML = l.map(function (m) { var t = m.rooms.map(name), n = lines && lines[m.id]; return '<button type="button" class="chip' + (n === null || n === undefined ? '' : ' h3-line" style="--hc:var(--hc-' + n + ')') + '" data-main="' + esc(m.id) + '" aria-pressed="' + (way === m.id) + '" aria-label="' + esc(size(m) + ' cső az elosztótól: ' + t.join(', ')) + '"><b>' + esc(size(m)) + '</b> ' + esc(t.slice(0, 2).join(', ') + (t.length > 2 ? ' +' + (t.length - 2) : '')) + '</button>'; }).join('');
    }
    // A kiemelt cső szavakkal: mekkora, honnan hová megy, mi van benne, hová jut tovább
    function tell() {
      var c = way && home.pipes.filter(function (x) { return x.id === way; })[0]; say.hidden = !c; if (!c) return; var ends = flow.from[way] === c.b ? [c.b, c.a] : [c.a, c.b], n = c.wires && ET.wireCount(c.wires), mm = ET.pipeShape(home, c).len, on = [];
      function where(id) { var f = ET.fittingById(home, id); return f ? { t: ET.fittingName(f), r: ET.roomLabel(home.rooms, home.rooms.filter(function (r) { return r.id === f.room; })[0]) } : { t: '?', r: '' }; }
      var a = where(ends[0]), b = where(ends[1]); path.down.forEach(function (id) { var r = where(id).r; if (r && r !== b.r && on.indexOf(r) < 0) on.push(r); });
      say.innerHTML = '<b>' + esc(a.t + (a.r === b.r ? '' : ' (' + a.r + ')') + ' → ' + b.t + ' (' + b.r + ')') + '</b><span>' + esc([c.size ? c.size + '-es cső' : '', n ? n + ' vezeték' : '', mm ? (mm / 1000).toFixed(1).replace('.', ',') + ' m' : '', on.length ? 'innen tovább: ' + on.join(', ') : ''].filter(Boolean).join(' · ')) + '</span>';
    }
    function reset() { yaw = -.45; pit = .95; zm = 1; pan = [0, 0]; base = null; }
    function ask() { if (!raf && shut === end) raf = requestAnimationFrame(frame); }
    function list() {
      var L = ET.homeLayout(home.rooms, home.links).rooms;
      q('.h3-rooms').innerHTML = [[null, 'Egész lakás']].concat(L.map(function (r) { return [r.room.id, ET.roomLabel(home.rooms, r.room)]; })).map(function (x) {
        return '<button type="button" class="chip" data-room="' + esc(x[0] || '') + '" aria-pressed="' + (x[0] === only) + '">' + esc(x[1]) + '</button>';
      }).join('');
    }
    function build(keep) { // keep: a kamera a helyén marad
      if (!keep && (live || next)) broken = true; live = next = null; flow = ET.pipeFlow(home); if (way && !flow.from[way]) way = null; path = way ? ET.pipeTrail(home, way, flow) : null; lines = byLine(o.look); mains(); tell(); model = ET.home3dOpenDoors(ET.home3dHome(home, only)); if (!keep) B = model.box; if (eng) eng.load(model, colorsOf(o.host, dark.matches ? DARK : LIGHT, home, lookNow()));
      listIssues();
      names.innerHTML = model.rooms.map(function (r) { return '<span class="nm" data-id="' + esc(r.id) + '"><b>' + esc(r.name || 'Névtelen szoba') + '</b>' + (r.temp ? '<i>belmagasság ?</i>' : '') + '</span>'; }).join('') + model.openings.map(function (x) { return x.temp ? '<span class="q" data-id="' + esc(x.id) + '">?</span>' : ''; }).join('');
      // a csövek mérete és köreik száma; amelyiknek most nincs látható része, annak rejtve, mert húzás közben megjelenhet
      var look = lookNow(); function add(cls, id) { var e = document.createElement('span'); e.className = cls; e.setAttribute(cls === 'h3-kor' ? 'data-ft' : 'data-id', id); names.appendChild(e); return e; }
      function chip(text, color) { var i = document.createElement('i'); i.className = 'hc-no'; i.textContent = text; if (color) i.style.setProperty('--hc', 'var(' + color + ')'); return i; }
      (home.pipes || []).forEach(function (c) {
        var l = look ? look.pipe(c.id).chips : []; if (!l || !c.size && !l.length) return; var e = add('h3-bore' + (c.size ? '' : ' hc-lone'), c.id); e.textContent = c.size || ''; e.pipe = c.id;
        l.forEach(function (x) { e.appendChild(chip(x.text, x.c && '--hc-' + x.c.color)); });
      });
      // a szerelvények mellett a körük száma, mint az alaprajzon
      if (look) (home.fittings || []).forEach(function (f) { var k = (!only || f.room === only) && look.fit(f.id); if (!k || !k.mark) return; var e = add('h3-kor', f.id); e.appendChild(chip(k.mark, k.color)).className += (k.color ? '' : ' hc-off') + (k.far ? ' hc-far' : '') + (k.state ? ' ' + k.state : ''); e.fit = f.id; e.up = 15; });
      // a gépek jele, ugyanaz, mint az alaprajzon; egy szobát nézve a más tiltott hely neve
      model.fittings.forEach(function (f) { var i = ET.FITTINGS[f.kind].gep && o.icon && o.icon(f.kind), e; if (!i) return; e = add('h3-gep', f.id); e.innerHTML = i; e.fit = f.id; e.up = 24; });
      model.zones.forEach(function (z) { if (z.kind !== 'egyeb' || !only) return; var e = add('h3-gep h3-place', z.id); e.textContent = ET.zoneName(ET.zoneById(home, z.id)); e.fit = z.id; e.up = 12; });
      if (!only && flow.mains.length) { var bd = add('h3-board', ET.boardOf(home).id); bd.textContent = 'Elosztó'; bd.fit = ET.boardOf(home).id; bd.up = 20; }
      spots(model);
      cv.setAttribute('aria-label', '3D rajz: ' + (only ? model.rooms.map(function (r) { return r.name || 'Névtelen szoba'; }).join('') : model.rooms.length + ' szoba') + ', ' + model.openings.length + ' nyílás' + (model.fittings.length ? ', ' + model.fittings.length + ' szerelvény' : '') + (model.pipes.length ? ', ' + model.pipes.map(function (g) { return g.pipe; }).filter(function (id, i, l) { return l.indexOf(id) === i; }).length + ' cső' : ''));
    }
    /* A hiba- és ellenőrzőlista: a képről hiányzó vagy hibás adat, a terv többi teendője (o.todos), és ahol a falban két cső keresztezi egymást (level: 'tip').
       Egy sorra koppintva a kamera odaáll, és a sor alatt megjelenik a Javítás gomb. aimed: a megjelölt hely, open1: a kinyitott sor kulcsa */
    function listIssues() {
      function key(e) { return e.zone ? 'z' + e.zone : e.pipe ? 'p' + e.pipe : e.fitting ? 'f' + e.fitting : e.link ? 'l' + e.link : e.opening ? 'o' + e.opening : 'r' + e.room; }
      var have = {}, more = o.todos ? o.todos() : [], n, opened = miss.open; model.issues.forEach(function (e) { have[key(e) + e.level] = true; });
      told = model.issues.concat(more.filter(function (e) { return (e.own || !have[key(e) + e.level]) && !(only && (e.pipe ? !model.pipes.some(function (g) { return g.pipe === e.pipe; }) : e.room && e.room !== only)); }));
      n = told.length; if (n) told.sort(function (a, b) { return (b.level === 'error') - (a.level === 'error'); });
      told = told.concat(ET.pipeCrossings(model.pipes).map(function (x) { var c = function (id) { return ET.pipeName(home, home.pipes.filter(function (q) { return q.id === id; })[0]); }; return { level: 'tip', title: 'Két cső keresztezi egymást a falban', text: c(x.a) + ' és ' + c(x.b) + '. Ott mélyebb horony kell.', pipe: x.b, x: x.x, y: x.y, z: x.z, tip: true }; }));
      miss.hidden = !told.length; miss.open = opened && !!told.length; miss.className = 'h3-miss' + (told.some(function (e) { return e.level === 'error'; }) ? ' error' : n ? '' : ' tips');
      miss.firstChild.textContent = [n ? n + ' hiányzó vagy hibás adat' : '', told.length > n ? told.length - n + ' megjegyzés' : ''].filter(Boolean).join(' · ');
      miss.lastChild.innerHTML = told.map(function (e, i) { e.at = key(e) + e.title + e.text; var on = open1 === e.at; return '<button type="button" class="op-row short ' + e.level + '" data-issue="' + i + '" aria-expanded="' + on + '"><span class="tx"><b>' + esc(e.title) + '</b><span class="why">' + esc(e.text.charAt(0).toUpperCase() + e.text.slice(1)) + '</span></span></button>' + (on ? '<div class="h3-fix"><button type="button" class="btn" data-fix="' + i + '">' + (e.tip ? 'A cső megnyitása' : 'Javítás') + '</button></div>' : ''); }).join('');
      if (!told.some(function (e) { return e.at === open1; })) { open1 = null; aimed = null; }
    }
    // A kamera odaáll, és a helyet karika jelöli; false: nincs a képen
    function aim(e) {
      var at = ET.home3dFocus(model, e), w = cv.clientWidth, h = cv.clientHeight; if (!at && only) { only = null; list(); build(); at = ET.home3dFocus(model, e); } aimed = at && at.at; ask(); if (!at || !w || !h) return !!at;
      fly(function () { B = model.box; zm = 1; pan = [0, 0]; base = null; var c = camera(w, h); zm = Math.max(1, Math.min(9, c.mm * .45 * Math.min(w, h) / Math.max(at.size, 1400))); keep(at.at, w / 2, h / 2); }); return true;
    }
    // Szembefordulás a fallal, amelyik felé a néző áll, csak a szobáját mutatva, mert a szomszédok lámpái és dobozai eltakarnák; ha már szemben van (front), a szoba következő falával
    var front = null, FRONT = .3;
    function facing() { return !!front && front.only === only && Math.abs(pit - FRONT) < .15 && Math.cos(yaw - front.yaw) > .97 && Math.hypot(pan[0] - front.pan[0], pan[1] - front.pan[1]) < 1500; }
    function toFront() {
      var w = cv.clientWidth, h = cv.clientHeight, f = w && h && ET.home3dFront(model, camera(w, h), facing() ? front : null); if (!f) return; aimed = null;
      fly(function () { if (only !== f.room) { way = null; only = f.room; list(); build(); var e = q('.h3-rooms [aria-pressed="true"]'); if (e) e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } B = model.box; yaw = f.yaw; pit = FRONT; zm = 1; pan = [0, 0]; base = null;
        for (var i = 0; i < 5; i++) { keep(f.at, w / 2, h / 2); var c = camera(w, h), l = f.ends.map(function (p) { return ET.home3dSpot(c, p); }), k = 0; if (l.every(Boolean)) l.forEach(function (p) { k = Math.max(k, Math.abs(p[0] - w / 2) / (w / 2 - 24), Math.abs(p[1] - h / 2) / (h / 2 - 16)); }); zm = Math.max(MIN, Math.min(MAX, zm / (k || 2))); } // a fal négy sarka férjen el
        keep(f.at, w / 2, h / 2); front = { room: f.room, wall: f.wall, only: only, yaw: yaw, pan: pan.slice() }; });
    }
    // A nevek, a „?” jelek, a csőméretek és a körszámok helye a képen látható modell szerint; ami abban nincs, az nem látszik
    function spots(m) {
      var fits = {}; m.fittings.concat(m.zones).forEach(function (f) { fits[f.id] = f; });
      Array.prototype.forEach.call(names.children, function (e) {
        if (e.fit) { var f = fits[e.fit]; e.at = f ? [f.x, f.y, f.z] : null; return; }
        var id = e.getAttribute('data-id'); if (e.pipe) {
          var made = m.tubes.made[id]; if (e.made === made && e.lanes === m.lanes) return; e.made = made; e.lanes = m.lanes; if (m.lanes.first === undefined) { m.lanes.first = {}; m.pipes.forEach(function (g, i) { if (m.lanes.first[g.pipe] === undefined) m.lanes.first[g.pipe] = i; }); } // a leghosszabb részein
          e.legs = (made ? made.parts : []).map(function (g, i) { var p = g.from, q = g.to; return { on: g.on, lane: m.lanes[m.lanes.first[id] + i], a: [p.x, p.y, p.z], b: [q.x, q.y, q.z], l: Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) }; }).sort(function (a, b) { return b.l - a.l; }).slice(0, 4); return;
        }
        var mark = e.className === 'q', x = (mark ? m.openings : m.rooms).filter(function (r) { return r.id === id; })[0], b = mark && x && x.temp ? x.box : null;
        e.at = b ? [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2] : x && !mark ? [x.x, x.y, 0] : null;
      });
    }
    // ---- Mozgatás húzás közben ---- (a hívások leírása a fájl elején)
    function moveTo(h, what) { if (!eng || eng.lost() || broken || !off.hidden) return false; next = { home: h, what: what }; ask(); return true; }
    function still() { var had = live; next = live = null; if (had && eng && !eng.lost()) { eng.settle(); spots(model); ask(); } }
    function advance() { var m = ET.home3dMove(model, next.home, next.what); if (next.what.kind !== 'szerelveny' && next.what.kind !== 'cso') ET.home3dOpenDoors(m); live = { home: next.home, what: next.what, model: m }; next = null; eng.move(m, ET.home3dChange(model, m)); spots(m); }
    function drop() {
      var last = next || live, ok = !!last && !broken && !!eng && !eng.lost(); broken = false; if (!ok) { still(); return false; }
      home = last.home; was = JSON.stringify(home); build(true); ask(); return true;
    }
    function cancel() { broken = false; still(); }
    function fail(text, again) {
      names.hidden = true; off.hidden = false; off.innerHTML = '<b>' + esc(text) + '</b><span>Az alaprajz ettől ugyanúgy használható.</span>' + (again ? '<button type="button" class="btn primary" data-h3="again">Újraindítás</button>' : '<button type="button" class="btn primary" data-h3="close">Vissza az alaprajzra</button>');
      q('.v3-foot').hidden = true;
    }
    function begin() {
      eng = engine(cv); if (eng && !eng.setup()) { eng.free(); eng = null; }
      if (!eng) { fail('Ez a készülék vagy böngésző most nem tud 3D-ben rajzolni.', false); return; }
      cv.addEventListener('webglcontextlost', lost); cv.addEventListener('webglcontextrestored', back); off.hidden = true; names.hidden = false; q('.v3-foot').hidden = false; build(); ask();
    }
    // A telefon elveheti a rajzfelületet, például másik programra váltáskor
    function lost(e) { e.preventDefault(); if (shut !== end || e.target !== cv) return; broken = broken || !!(live || next); live = next = null; ps = {}; two = null; if (o.edit) o.edit.stop(); fail('A telefon leállította a 3D rajzot.', true); }
    function back(e) { if (shut !== end || e.target !== cv || !eng) return; if (!eng.setup()) return; off.hidden = true; names.hidden = false; q('.v3-foot').hidden = false; build(); ask(); }
    function again() { var c = cv.cloneNode(false); if (eng) eng.free(); cv.replaceWith(c); cv = c; bind(); begin(); }

    /* A kamera. base: a ház illesztése (ET.home3dFit) { yaw, pit: ebből az irányból, w, h, F }; csak új nézetnél (Alapnézet, Felülről, szoba) és új képméretnél számolódik újra.
       fly(fn): az fn beállítja az új nézetet, a kép pedig rövid mozgással megy oda; aki a rendszerben a kevesebb mozgást kérte, annak azonnal */
    function fitted(w, h) { if (!base) base = { yaw: yaw, pit: pit, w: 0 }; if (base.w !== w || base.h !== h) { base = { yaw: base.yaw, pit: base.pit, w: w, h: h, F: ET.home3dFit(B, base.yaw, base.pit, w, h, covered()) }; } return base.F; }
    function covered() { var e = q('.h3-mains'); var l = !only && e && e.offsetHeight && e.lastElementChild; return l ? { x: Math.min(e.offsetWidth, l.offsetLeft + l.offsetWidth) + 8, y: e.offsetTop + e.offsetHeight } : null; } // az elosztóból induló csövek sora a kép tetején
    function camera(w, h) { return ET.home3dCamera(B, { yaw: yaw, pit: pit, zoom: zm, pan: pan, xray: xray, fit: fitted(w, h) }, w, h); }
    function pose() { return { yaw: yaw, pit: pit, z: Math.log(zm), pan: pan, base: base }; }
    function fly(fn) {
      var w = cv.clientWidth, h = cv.clientHeight, a, b, calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; anim = null; if (now && eng && w && h) { fitted(w, h); a = pose(); } fn(); ask(); if (!a || calm) return; fitted(w, h); b = pose(); b.end = { yaw: yaw, pit: pit, zm: zm, pan: pan };
      b.yaw = a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)); anim = { a: a, b: b, end: b.base, t: performance.now() }; glide(anim.t);
    }
    function glide(t) {
      var A = anim, k = Math.min(1, (t - A.t) / 280), e = 1 - Math.pow(1 - k, 3), a = A.a, b = A.b, f = a.base.F, g = b.base.F; function mix(x, y) { return x + (y - x) * e; } yaw = mix(a.yaw, b.yaw); pit = mix(a.pit, b.pit); zm = Math.exp(mix(a.z, b.z)); pan = [mix(a.pan[0], b.pan[0]), mix(a.pan[1], b.pan[1])];
      base = k === 1 ? A.end : Object.assign({}, A.end, { F: { T: [0, 1, 2].map(function (i) { return mix(f.T[i], g.T[i]); }), d: Math.exp(mix(Math.log(f.d), Math.log(g.d))), R: Math.max(f.R, g.R) } }); if (k === 1) { yaw = b.end.yaw; pit = b.end.pit; zm = b.end.zm; pan = b.end.pan; anim = null; } else ask();
    }
    // A nevek a szobájuk közepén; ha kettő egymásra kerülne, a kisebb szobáé feljebb vagy lejjebb csúszik
    function place(v, w, h) {
      // csak azt írja át, ami változott
      function seat(e, b) { var t = 'translate(' + Math.round(b[0]) + 'px,' + Math.round(b[1]) + 'px)'; if (e.seat !== t) { e.seat = t; e.style.transform = t; } }
      function seen(e, on) { if (e.seen !== on) { e.seen = on; e.style.visibility = on ? '' : 'hidden'; } }
      // A cső mérete a vonalán, ha az a része elég hosszú a képen, és nincs ott név vagy másik méret
      function clean(b, room) { return b[0] >= 2 && b[2] <= w - 2 && b[1] >= 2 && b[3] <= h - 2 && !taken.some(function (t) { return b[0] < t[2] + room && t[0] < b[2] + room && b[1] < t[3] + 1 && t[1] < b[3] + 1; }); }
      // Vezetővonal a felirattól ahhoz, amiről szól
      function link(b, p) { var x = Math.max(b[0], Math.min(b[2], p[0])), y = Math.max(b[1], Math.min(b[3], p[1])); if (Math.hypot(x - p[0], y - p[1]) > 5) leads += 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'L' + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }
      function tag(e, far) {
        var s = e.size, wide = ET.tubeScale(v); return e.legs.some(function (g) {
          if (o.hidden && o.hidden[g.on]) return false; var A = laneAt(g.a, g.lane, wide), Z = laneAt(g.b, g.lane, wide), p = ET.home3dSpot(v, A), q = ET.home3dSpot(v, Z), l = p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : 0; if (!l || l < (far ? 26 : s[0] + 22)) return false;
          return [.5, .3, .7].some(function (t) {
            var m = ET.home3dSpot(v, [0, 1, 2].map(function (i) { return A[i] + (Z[i] - A[i]) * t; })), n = [(q[1] - p[1]) / l, (p[0] - q[0]) / l], reach = Math.abs(n[0]) * s[0] / 2 + Math.abs(n[1]) * s[1] / 2;
            return (far ? [12, -12, 24, -24, 38, -38] : [0]).some(function (d) {
              var c = d ? d + Math.sign(d) * reach : 0, x = m[0] + n[0] * c, y = m[1] + n[1] * c, b = [x - s[0] / 2, y - s[1] / 2, x + s[0] / 2, y + s[1] / 2]; if (!clean(b, 2) || far && (m[0] < 0 || m[1] < 0 || m[0] > w || m[1] > h)) return false;
              taken.push(b); e.setAttribute('data-on', g.on); seat(e, b); if (far) link(b, m); return true;
            });
          });
        });
      }
      var leads = '', late = [];
      var taken = [fade, q('.h3-auto'), q('.h3-pen'), q('.h3-pull'), q('.h3-add'), q('.h3-walls'), q('.h3-mains'), q('.h3-draw'), say].filter(function (e) { return e && e.offsetWidth; }).map(function (e) { return [e.offsetLeft, e.offsetTop, e.offsetLeft + e.offsetWidth, e.offsetTop + e.offsetHeight]; }), spot = aimed && ET.home3dSpot(v, aimed), els = Array.prototype.slice.call(names.children); els.forEach(function (e, i) { if (!e.size) e.size = [e.offsetWidth, e.offsetHeight]; e.big = e.className === 'h3-board' ? Infinity : e.legs ? -1 : e.className === 'q' ? 0 : e.up ? -.5 : model.rooms[i].w * model.rooms[i].h; });
      if (spot) taken.push([spot[0] - 22, spot[1] - 22, spot[0] + 22, spot[1] + 22]); // a jelölt helyet semmi nem takarja
      var quiet = !!o.look && !only && !way && zm < NEARER && (home.pipes || []).length > MANY; els.sort(function (a, b) { return b.big - a.big; }).forEach(function (e) {
        if (quiet && (e.legs || e.fit && !/^h3-(board|gep)/.test(e.className))) { seen(e, false); return; }
        if (e.legs && o.quiet && !only && !way && o.quiet(e.pipe, v.mm <= CLOSE)) { seen(e, false); return; }
        if (e.legs) { if (tag(e, false)) seen(e, true); else late.push(e); return; }
        var p = e.at && ET.home3dSpot(v, e.at), s = e.size, on = false; if (p) [0, -1, 1, -2, 2].some(function (k) {
          var x = Math.max(s[0] / 2 + 4, Math.min(w - s[0] / 2 - 4, p[0])), y = p[1] - (e.up || 0) + k * (s[1] * .75) * (e.up && k > 0 ? 2 : 1), b = [x - s[0] / 2, y - s[1] / 2, x + s[0] / 2, y + s[1] / 2];
          if (p[0] < 0 || p[0] > w || b[1] < 2 || b[3] > h - 2 || k && !e.big || taken.some(function (t) { return b[0] < t[2] + 2 && t[0] < b[2] + 2 && b[1] < t[3] + 1 && t[1] < b[3] + 1; })) return false;
          taken.push(b); seat(e, b); return on = true;
        });
        // körszám, amelynek a szerelvény mellett nincs helye: távolabb, vezetővonallal
        if (!on && p && e.up && p[0] > 0 && p[0] < w && p[1] > 0 && p[1] < h) [30, 42, 56].some(function (d) { return [0, 1, 2, 3, 4, 5, 6, 7].some(function (k) { var x = p[0] + d * Math.sin(k * Math.PI / 4), y = p[1] - d * Math.cos(k * Math.PI / 4), b = [x - s[0] / 2, y - s[1] / 2, x + s[0] / 2, y + s[1] / 2]; if (!clean(b, 2)) return false; taken.push(b); seat(e, b); link(b, p); return on = true; }); });
        seen(e, on);
      });
      // a kötődobozok helye: karika, mert a testük messziről nem látszik
      var spotsOf = only ? '' : (live ? live.model : model).fittings.reduce(function (s, f) { var p = f.kind === 'doboz' && !(path && !path.fits[f.id]) && ET.home3dSpot(v, [f.x, f.y, f.z]); return p ? s + 'M' + (p[0] - 5).toFixed(1) + ' ' + p[1].toFixed(1) + 'a5 5 0 1 0 10 0a5 5 0 1 0 -10 0Z' : s; }, ''); if (dots.d !== spotsOf) { dots.d = spotsOf; dots.setAttribute('d', spotsOf); }
      late.forEach(function (e) { seen(e, tag(e, true)); }); if (lead.d !== leads) { lead.d = leads; lead.setAttribute('d', leads); }
      ring.hidden = !spot; if (spot) ring.style.transform = 'translate(' + (spot[0] - 22).toFixed(1) + 'px,' + (spot[1] - 22).toFixed(1) + 'px)';
    }
    function frame() {
      if (!eng || eng.lost()) { raf = 0; return; } var w = cv.clientWidth, h = cv.clientHeight, k = Math.min(2, window.devicePixelRatio || 1); if (!w || !h) { raf = 0; return; }
      var t0 = performance.now(); raf = 0; if (anim) glide(performance.now()); if (o.edit) o.edit.frame(); if (next) advance(); var shown = live ? live.model : model, v = camera(w, h); now = { yaw: yaw, pit: pit, zoom: zm, pan: pan.slice(), only: only, way: way, model: shown, moving: !!live, camera: v, hidden: o.hidden || {}, spot: function (x, y, z) { return ET.home3dSpot(v, [x, y, z]); } };
      eng.draw(Object.assign({}, v, { w: Math.round(w * k), h: Math.round(h * k), px: k, wide: ET.tubeScale(v), cores: !!only || zm >= NEARER || (home.pipes || []).length <= MANY, ghost: XRAY.wall, hidden: o.hidden })); place(v, w, h); var pn = q('.h3-pen'); if (pn) { var dr = !!o.edit && o.edit.draw(); if (box.classList.contains('h3-work') !== dr) { box.classList.toggle('h3-work', dr); ask(); } pn.hidden = dr || !o.edit || !(home.fittings || []).length; q('.h3-pull').hidden = pn.hidden || !(home.pipes || []).length; q('.h3-add').hidden = q('.h3-walls').hidden = dr || !o.edit; if (q('.h3-auto')) q('.h3-auto').hidden = dr; q('.h3-mains').classList.toggle('h3-gone', dr); say.classList.toggle('h3-gone', dr); } var fb = q('[data-h3="front"]'), ft = facing() ? 'Másik fal' : 'Szemből'; if (fb.textContent !== ft) fb.textContent = ft; if (o.edit) o.edit.paint(now, Object.keys(ps).length > 0); stat.ms = performance.now() - t0; if (meter) meter.add(t0, stat.ms);
    }
    function clampPan() { var X = (B.x1 - B.x0) / 2, Y = (B.y1 - B.y0) / 2; X = Math.max(X, slack[0]); Y = Math.max(Y, slack[1]); pan = [Math.max(-X, Math.min(X, pan[0])), Math.max(-Y, Math.min(Y, pan[1]))]; }
    // Eltolás a padló síkjában, dx, dy képernyőpont
    function move(dx, dy, free) { var v = camera(cv.clientWidth, cv.clientHeight), a = -dx * v.mm, b = -dy * v.mm / Math.max(.4, v.sp), s = Math.sin(yaw), c = Math.cos(yaw); pan[0] += c * a + s * b; pan[1] += -s * a + c * b; if (!free) clampPan(); }
    // Úgy tolja el a képet, hogy az at pont pontosan az (sx, sy) helyen legyen. Ha a keep-nek ehhez a szokásosnál messzebb kell tolni, a határ is odáig enged (slack), hogy utána se ugorjon vissza
    var slack = [0, 0], MIN = .5, MAX = 24;
    function hold(at, sx, sy, free) {
      var v = camera(cv.clientWidth, cv.clientHeight), ray = ET.home3dRay(v, sx, sy), t = (at[2] - ray.o[2]) / ray.d[2]; if (!(t > 0) || Math.abs(ray.d[2]) < .05) return false;
      pan = [pan[0] + at[0] - ray.o[0] - ray.d[0] * t, pan[1] + at[1] - ray.o[1] - ray.d[1] * t]; if (!free) clampPan(); return true;
    }
    function keep(at, sx, sy) { anim = null; if (hold(at, sx, sy, true)) slack = pan.map(Math.abs); ask(); }
    // Mi van a képernyőpont alatt: a padló vagy a fal pontja, a ház mellett a padló síkja; null: az ég
    function ground(x, y) {
      var b = cv.getBoundingClientRect(), v = camera(cv.clientWidth, cv.clientHeight), f = ET.home3dFace(live ? live.model : model, v, x - b.left, y - b.top), r = f.ray, t = f.t; if (t === Infinity) t = -r.o[2] / r.d[2]; if (!(t > 0) || t > 6 * v.d) return null; return [0, 1, 2].map(function (i) { return r.o[i] + r.d[i] * t; });
    }
    // Nagyítás úgy, hogy az (x, y) képernyőpont alatti hely, vagy a megadott at pont a helyén maradjon; x nélkül a kép közepe marad
    function zoom(f, x, y, at) {
      var b = cv.getBoundingClientRect(); if (x !== undefined && at === undefined) at = ground(x, y); f = Math.max(MIN, Math.min(MAX, zm * f)); if (Math.abs(f - 1) < 1e-9) f = 1; zm = f; if (at) hold(at, x - b.left, y - b.top); else clampPan(); ask();
    }
    // Egy végighúzás a kép szélességén fél fordulat; nagy képernyőn sem pörög el
    function turn(dx, dy, mouse) { var k = mouse ? .0075 : Math.max(.0055, Math.min(.0085, Math.PI / (cv.clientWidth || 1))); yaw -= dx * k; pit = Math.max(PIT[0], Math.min(PIT[1], pit + dy * k * .75)); ask(); }
    function pair() { var k = Object.keys(ps); if (k.length < 2) return null; var a = ps[k[0]], b = ps[k[1]]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x) }; }
    /* Két ujj: ami a két ujj közt volt, végig ott marad; közelítve, távolítva nagyít, együtt húzva tol, csavarva forgat. A forgatás csak TWIST fölött indul, hogy a sima csípés ne fordítsa el a képet */
    var TWIST = .16;
    function pinch() {
      var t = pair(), d, b; if (!t) return; if (two.at === undefined) { two.at = ground(two.x, two.y); two.sum = 0; two.on = false; }
      d = Math.atan2(Math.sin(t.a - two.a), Math.cos(t.a - two.a)); if (two.on) yaw += d; else { two.sum += d; if (Math.abs(two.sum) > TWIST && Math.min(t.d, two.d) > 60) two.on = true; }
      if (!two.at) { move(t.x - two.x, t.y - two.y); zoom(t.d / two.d); } else zoom(t.d / two.d, t.x, t.y, two.at); two = Object.assign(t, { at: two.at, sum: two.sum, on: two.on });
    }
    // A szoba nevére koppintva a szoba lapja nyílik, ott átnevezhető
    function named(x, y) { var e = o.room && Array.prototype.filter.call(names.querySelectorAll('.nm'), function (e) { var b = e.getBoundingClientRect(); return e.style.visibility !== 'hidden' && x >= b.left && x <= b.right && y >= b.top - 6 && y <= b.bottom + 6; })[0]; if (e && now) { var c = cv.getBoundingClientRect(), k = ET.home3dPick(now.model, now.camera, x - c.left, y - c.top, { radius: 0, places: true }); if (k && k.kind === 'hely') return false; } /* a név alatt álló kád, WC a megérintett elem */ if (e) o.room(e.getAttribute('data-id')); return !!e; }
    // Csőre koppintva az útja emelkedik ki, máshová koppintva megszűnik
    function touch(p) { var b = cv.getBoundingClientRect(), hit = ET.home3dPick(live ? live.model : model, camera(cv.clientWidth, cv.clientHeight), p.x0 - b.left, p.y0 - b.top, { hidden: o.hidden }), id = hit && hit.kind === 'cso' ? hit.id : null; if (id || way) follow(id); }
    function bind() {
      function drop1(e) { var p = ps[e.pointerId]; if (!p) return null; delete ps[e.pointerId]; if (two) Object.keys(ps).forEach(function (k) { ps[k].idle = true; }); two = pair(); if (o.edit) ask(); return p; } // ask: a kis menü mozgás közben nem látszik
      cv.addEventListener('pointerdown', function (e) {
        var pen = e.pointerType === 'pen', ed = eng && o.edit, p; if (pen && ed) { ps = {}; ed.stop(); } // ami a toll előtt lent volt, az tenyér
        anim = null; p = ps[e.pointerId] = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, pan: e.pointerType === 'mouse' && (e.button > 0 || e.shiftKey), go: false, own: false }; two = pair();
        try { cv.setPointerCapture(e.pointerId); } catch (x) { /* nem kritikus */ }
        if (two) { if (ed) ed.stop(); Object.keys(ps).forEach(function (k) { ps[k].go = true; ps[k].own = ps[k].idle = false; }); } else if (ed && !p.pan) p.own = ed.down(p.x, p.y, e.pointerType);
      });
      cv.addEventListener('pointermove', function (e) {
        var p = ps[e.pointerId]; if (!p) return; if (p.idle) { p.x = e.clientX; p.y = e.clientY; return; } /* csípés után a lent maradt ujj nem forgat */ if (e.pointerType === 'mouse' && !e.buttons) { drop1(e); if (p.own && o.edit) o.edit.stop(); return; } // a felengedés jelzése elveszett
        if (p.own && !two) { p.x = e.clientX; p.y = e.clientY; if (o.edit) o.edit.move(p.x, p.y); return; }
        if (!p.go && !p.pan) { var far = Math.hypot(e.clientX - p.x0, e.clientY - p.y0); if (far < SLOP) return; p.go = true; p.x = p.x0 + (e.clientX - p.x0) * SLOP / far; p.y = p.y0 + (e.clientY - p.y0) * SLOP / far; }
        var dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (!eng) return;
        if (two) pinch(); else if (p.pan) { move(dx, dy); ask(); } else turn(dx, dy, e.pointerType === 'mouse');
      });
      cv.addEventListener('pointerup', function (e) { var p = drop1(e); if (!p || !eng) return; if (!o.edit) { if (!p.go && !p.pan) touch(p); return; } if (p.own) o.edit.up(e.clientX, e.clientY); else if (!p.go && !p.pan && (o.edit.draw() || !named(p.x0, p.y0))) { o.edit.tap(p.x0, p.y0); } });
      ['pointercancel', 'lostpointercapture'].forEach(function (n) { cv.addEventListener(n, function (e) { var p = drop1(e); if (p && p.own && o.edit) o.edit.stop(); }); });
      cv.addEventListener('wheel', function (e) { e.preventDefault(); anim = null; if (eng) zoom(Math.exp(-Math.max(-300, Math.min(300, e.deltaY * (e.deltaMode === 1 ? 30 : 1) * (e.ctrlKey ? 5 : 1))) / 500), e.clientX, e.clientY); }, { passive: false });
      cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!(o.edit && o.edit.escape())) o.leave(); return; } if (e.target !== cv || !eng) return; // a terv gyorsbillentyűi közben ne működjenek
      var k = { ArrowLeft: [14, 0], ArrowRight: [-14, 0], ArrowUp: [0, 14], ArrowDown: [0, -14] }[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); turn(k[0], k[1], true); } else if (e.key === '+') zoom(1.3); else if (e.key === '-') zoom(1 / 1.3);
    });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button'), a = b && b.getAttribute('data-h3'); if (!b) return;
      if (b.hasAttribute('data-main')) { follow(b.getAttribute('data-main')); var again2 = q('[data-main="' + b.getAttribute('data-main') + '"]'); if (again2) { again2.focus({ preventScroll: true }); again2.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } return; }
      if (b.hasAttribute('data-room')) { way = null; Array.prototype.forEach.call(b.parentNode.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); }); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (eng) fly(function () { only = b.getAttribute('data-room') || null; zm = 1; pan = [0, 0]; base = null; build(); }); return; }
      if (b.hasAttribute('data-fix')) { o.fix(told[Number(b.getAttribute('data-fix'))]); return; } if (a === 'auto') { o.auto(); return; }
      if (b.hasAttribute('data-issue')) { var e1 = told[Number(b.getAttribute('data-issue'))], i1 = b.getAttribute('data-issue'); if (open1 === e1.at) { open1 = aimed = null; } else open1 = e1.at; listIssues(); if (open1 && eng && !eng.lost()) aim(e1); // előbb a lista nyílik, mert tőle a kép kisebb lesz
        var again1 = miss.querySelector('[data-issue="' + i1 + '"]'); if (again1) again1.focus({ preventScroll: true }); ask(); return; }
      if (a === 'close') { o.leave(); return; } if (a === 'again') { again(); return; } if (a === 'snap') { o.edit.snap(true); flips(); return; } if (a === 'pipe') { o.edit.draw(true); return; } if (a === 'wire') { o.edit.wire(true); return; } if (a === 'add') { o.edit.add(true); return; } if (a === 'walls') { o.edit.walls(true); return; } if (a === 'xray') { xray = !xray; flips(); ask(); return; } if (!eng) return;
      if (a === 'front') { toFront(); return; } if (a === 'in' || a === 'out') fly(function () { zoom(a === 'in' ? 1.4 : 1 / 1.4); }); if (a === 'home' || a === 'top') fly(function () { B = model.box; reset(); if (a === 'top') { yaw = 0; pit = PIT[1]; } }); ask();
    });
    miss.addEventListener('toggle', ask);
    function theme() { if (eng && !eng.lost()) { build(); ask(); } }
    function wake() { if (!document.hidden) ask(); }
    function end() {
      if (shut !== end) return; if (o.edit) o.edit.stop(); shut = null; now = now3 = hand = null; window.removeEventListener('resize', move2); document.removeEventListener('visibilitychange', wake); if (dark.removeEventListener) dark.removeEventListener('change', theme);
      cancelAnimationFrame(raf); if (meter) meter.stop(); if (eng) eng.free(); eng = null; box.remove();
    }
    function move2() { if (o.host.isConnected) fit(); ask(); }
    document.body.appendChild(box); shut = end; now3 = update; hand = { aim: aim, move: moveTo, drop: drop, cancel: cancel, ask: ask, rest: function () { Object.keys(ps).forEach(function (k) { if (ps[k].own && o.edit) o.edit.stop(); ps[k].own = false; ps[k].go = true; }); }, pan: function (dx, dy) { move(dx, dy); ask(); }, keep: keep, follow: followTo, look: function (l) { if (l) { anim = null; yaw = l.yaw; pit = l.pit; zm = l.zoom; pan = l.pan.slice(); ask(); } return { yaw: yaw, pit: pit, zoom: zm, pan: pan.slice() }; } }; fit(); flips();
    window.addEventListener('resize', move2); document.addEventListener('visibilitychange', wake); if (dark.addEventListener) dark.addEventListener('change', theme);
    reset(); list(); bind(); begin(); cv.focus({ preventScroll: true });
  }

  root.Home3D = { aim: function (e) { return !!hand && hand.aim(e); }, show: show, close: close, stat: stat, view: function () { return now; },
    move: function (home, what) { return !!hand && hand.move(home, what); }, drop: function () { return !!hand && hand.drop(); }, cancel: function () { if (hand) hand.cancel(); }, ask: function () { if (hand) hand.ask(); }, rest: function () { if (hand) hand.rest(); }, // rest: a lent lévő ujjból, tollból már ne legyen koppintás, húzás
    pan: function (dx, dy) { if (hand) hand.pan(dx, dy); }, keep: function (at, sx, sy) { if (hand) hand.keep(at, sx, sy); }, follow: function (id) { if (hand) hand.follow(id); }, look: function (l) { return hand && hand.look(l); } }; // view: a most látható kép adatai, teszthez
})(typeof globalThis !== 'undefined' ? globalThis : this);
