/* Lakástervező – a négy lépés lapja, a körök javaslata és a szekrény összeállítása. A számítás: js/home-plan.js, a lapok kerete: js/home-ui.js.
   Minden CSS-osztálya és művelete ps- (ps) kezdetű. A terv csak a lapok alján lévő gombra változik, egy lépésben visszavonhatóan.

   s = { kind: 'steps' }
   { kind: 'rings', pick: { csoport: választás } }: körök a kör nélküli szerelvényekhez (ET.circuitGroups)
   { kind: 'fill', move: { kör: FI-csoport }, In, keep: a sorrend marad, lacks: minden hiány látszik, ask: nyitva vannak a szakmai kérdések, nowire: belső bekötés nélkül }:
     „Elosztó elkészítése”, átnézőlap, FI-beosztás és belső bekötés (ET.boardReview, ET.fiPlan, ET.acceptBoard). A kérdések válasza a Beállításokba kerül (ET.boardAnswers), egyik sem kötelező
   { kind: 'diff' }: „Elosztó frissítése”: mi változna az elfogadott elosztóban a rajz változása miatt (js/board-diff.js: ET.boardDiff, ET.applyBoardDiff). A kihagyott tételek a skip-ben vannak, a rajzra ugrás után is megmaradnak */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, HC = root.HomeCircuits, NAMES = { kiallas: 'Kiállások és körök', cso: 'Csövezés', vezetek: 'Vezetékezés', szekreny: 'Szekrény' };

  function esc(s) { return ui.esc(s); }
  function btn(act, text, o) { o = o || {}; return '<button type="button" class="btn' + (o.main ? ' primary' : '') + '" data-act="' + act + '" data-key="act:' + act + '"' + (o.id ? ' data-id="' + esc(o.id) + '"' : '') + (o.off ? ' disabled' : '') + '>' + text + '</button>'; }
  // A lépések; ha a rajz az elfogadás óta változott, a szekrény lépése újra teendő, diff: az eltérés
  function steps(p) { var l = ET.homeSteps(p, HC.calc(p)), x = l[3]; x.diff = diff(p); if (x.diff.n) x.done = false; return l; }
  function now(l) { return l.filter(function (x) { return !x.done; })[0] || null; }
  function view(p, s) { return !p.home ? null : s.kind === 'steps' ? stepsView(p) : s.kind === 'rings' ? ringsView(p, s) : s.kind === 'diff' ? diffView(p) : fillView(p, s); }

  // ---- A négy lépés ----
  // A rajz sarkában: hol tart, és mi a következő
  function pill(p) {
    if (H.tool() !== 'select') return ''; var l = steps(p), x = now(l);
    // Az Építés fülön csak a nagy gomb látszik (egész lakás, elosztó elkészítése vagy frissítése), a lépésszámláló nem
    if (!H.villany() && !l[3].diff.n && !easy(p, l) && !(x && x.id === 'szekreny' && x.circuits)) return '';
    if (l[3].diff.n) return '<button type="button" class="ps-pill ps-build ps-diff" data-act="psdiff" data-key="act:psdiff" aria-label="Elosztó frissítése, ' + l[3].diff.n + ' változás"><span><span class="lo">Elosztó frissítése</span><span class="sh">Frissítés</span></span><b>' + l[3].diff.n + '</b></button>';
    if (easy(p, l)) return '<button type="button" class="ps-pill ps-all" data-act="haopen" data-key="act:haopen" aria-label="Egész lakás elkészítése: körök, dobozok, csövek, vezetékek">' + ui.ic('bolt', 'sm') + '<span><span class="lo">Egész lakás elkészítése</span><span class="sh">Egész lakás</span></span></button>';
    if (x && x.id === 'szekreny' && x.circuits) return '<button type="button" class="ps-pill ps-build" data-act="psbuild" data-key="act:psbuild" aria-label="Elosztó elkészítése: körök, kismegszakítók, FI-relék átnézése">' + ui.ic('bolt', 'sm') + '<span><span class="lo">Elosztó elkészítése</span><span class="sh">Elosztó</span></span></button>';
    if (!x && l[3].diff.conflicts.length) return '<button type="button" class="ps-pill ps-clash" data-act="psdiff" data-key="act:psdiff">' + ui.ic('alert', 'sm') + '<span>Elosztó: ütközés</span></button>';
    return '<button type="button" class="ps-pill" data-act="psopen" data-key="act:psopen" aria-label="A tervezés lépései: ' + (x ? l.indexOf(x) + 1 + '. ' + NAMES[x.id] : 'mind kész') + '"><b>' + (x ? l.indexOf(x) + 1 + '/4' : ui.ic('check', 'sm')) + '</b><span>' + (x ? NAMES[x.id] : 'Mind kész') + '</span></button>';
  }
  function text(x) {
    if (x.id === 'kiallas') return !x.fits ? 'Tedd le a dugaljakat, kapcsolókat, lámpákat és gépeket.' : x.fits + ' szerelvény, ' + (x.off ? x.off + ' még kör nélkül.' : 'mindnek van köre.') + (x.board ? '' : ' Az elosztó még nincs a rajzon.');
    if (x.id === 'cso') return !x.pipes ? 'Csövezd be az egész lakást. Vezetéket itt még nem kell megadni.' : x.pipes + ' cső, ' + (x.far.length ? x.far.length + ' szerelvényhez még nem ér el.' : 'minden szerelvényhez elér.');
    if (x.id === 'vezetek') return (x.bare.length ? x.bare.length + ' csőben még nincs vezeték. A körökből kiszámolom, te csak javítasz rajta.' : x.done ? 'Minden csőben van vezeték.' : x.changed.length ? '' : 'A csövek és a körök után jön.') + (x.changed.length ? ' ' + x.changed.length + ' csőnél azóta változtak a körök.' : '') + (x.spare.length ? ' Ebből ' + x.spare.length + ' csőben fölösleges vezeték maradt.' : '') + (x.boxes.length ? ' ' + x.boxes.length + ' kötődobozban van még szabad ér.' : '');
    if (x.diff.n || x.diff.conflicts.length) return 'A rajz az elfogadás óta változott: ' + diffSum(x.diff) + '.' + (x.diff.n ? ' Amíg nem fogadod el, a szekrény nem változik.' : '');
    return !x.circuits ? 'A körökből áll össze.' : x.circuits + ' kör, ' + x.fis + ' FI-relé.' + (x.open ? ' ' + x.open + ' körnél még nem dőlt el, melyik FI alá kerül.' : ' Minden körnek megvan a helye.') + (x.bare && x.done ? ' A belső bekötés még hiányzik.' : '');
  }
  function doing(p, x, main) {
    var o = { main: main }; switch (x.id) {
      case 'kiallas': return x.off ? btn('psrings', 'Körök javaslata', o) : !x.fits || !x.board ? btn('psdraw', 'Szerelvények lerakása', o) : '';
      case 'cso': return x.fits === 0 || x.done ? '' : btn('pspipe', 'Cső rajzolása', { main: main && !ET.autoRooms(p.home).length }) + (ET.autoRooms(p.home).length ? btn('haopen', 'Automatikus csövezés', o) : '');
      case 'vezetek': return (x.bare.length ? btn('pswires', 'Vezetékek mind ' + the(x.bare.length) + ' csőbe', o) : x.spare.length ? btn('pswires', 'Maradék vezetékek kivétele', o) : '') + (x.changed.length ? btn('bxpipe', 'Az első változott cső', { id: x.changed[0] }) : '') + (x.boxes.length ? btn('bxopen', 'Kötődoboz bekötése', { id: x.boxes[0], main: main && !x.bare.length }) : '');
      default: if (x.diff.n) return btn('psdiff', 'Elosztó frissítése (' + x.diff.n + ')', { main: true }); if (x.diff.conflicts.length) return btn('psdiff', 'Ütközés megnézése', {}) + '<a class="btn primary" href="#/p/' + esc(p.id) + '/szekreny">Tovább a szekrényhez</a>'; return (x.circuits ? btn('psfill', x.done ? x.bare ? 'Belső bekötés' : 'Összeállítás újra' : 'Elosztó elkészítése', o) : '') + (x.done ? '<a class="btn primary" href="#/p/' + esc(p.id) + '/szekreny">Tovább a szekrényhez</a>' : '');
    }
  }
  function the(n) { return (n === 1 || n === 5 || n >= 50 && n < 60 ? 'az ' : 'a ') + n; }
  function stepsView(p) {
    var l = steps(p), at = now(l);
    return { head: H.head('A tervezés lépései', ''), body: whole(p, l) + '<ol class="ps-steps">' + l.map(function (x, i) {
      var main = x === at && !easy(p, l), d = doing(p, x, main); return '<li class="' + (x.done ? 'ps-done' : x === at ? 'ps-now' : '') + '"' + (x === at ? ' aria-current="step"' : '') + '><i>' + (x.done ? ui.ic('check', 'sm') : i + 1) + '</i><div><b>' + NAMES[x.id] + (x.done ? '<span class="ps-sr"> (kész)</span>' : '') + '</b><p>' + text(x) + '</p>' + (d ? '<div class="ps-do">' + d + '</div>' : '') + '</div></li>';
    }).join('') + '</ol><p class="note">Bármelyik lépéshez bármikor visszatérhetsz.</p>' };
  }
  // Egy gomb az első három lépésre: amíg több szerelvény is kör vagy cső nélkül van
  function easy(p, l) { return l[0].board && l[0].off + l[1].far.length > 1 && ET.autoRooms(p.home).length > 0; }
  function whole(p, l) { return easy(p, l) ? '<div class="ps-whole"><p><b>Az egész lakás egyszerre</b> A program elkészíti a köröket, a kötődobozokat, a csöveket mérettel és a vezetékeket. Neked csak át kell nézni.</p>' + btn('haopen', 'Egész lakás elkészítése', { main: true }) + '</div>' : ''; }
  // A körök lapjára
  function button() { return '<button type="button" class="btn bx-open" data-act="psopen" data-key="act:psopen">' + ui.ic('list', 'sm') + ' A tervezés lépései</button>'; }

  // A készülék szerkesztőjében: a kör kiállásai a rajzon, koppintásra odaugrik. Üres, ha nincs lakás vagy hozzárendelés
  function fitList(p, id) {
    if (!p.home) return ''; var R = HC.calc(p), c = R.on && R.by[id]; if (!c) return '';
    return '<section class="card ps-fits"><div class="h2">Kiállások a rajzon' + (c.fits.length ? ' (' + c.fits.length + ')' : '') + '</div>' + (!c.fits.length ? '<p class="note" style="margin:0">Ennek a körnek nincs kiállása a rajzon.</p>' :
      '<button type="button" class="btn" data-act="psring" data-id="' + esc(id) + '" data-key="act:psring">' + ui.ic('home', 'sm') + ' A kör kiemelése a rajzon</button><div class="fit-list">' + c.fits.map(function (x) {
        var f = ET.fittingById(p.home, x), r = H.find(p, f.room); return '<button type="button" class="op-row" data-act="psfit" data-id="' + esc(x) + '" data-key="psfit:' + esc(x) + '"><span class="tx"><b>' + esc(ET.fittingName(f) + (f.name && f.kind !== 'egyeb' ? ' – ' + f.name : '')) + '</b><span>' + esc(r ? H.label(p, r) : '') + '</span></span>' + ui.ic('right', 'sm') + '</button>'; }).join('') + '</div>') + '</section>';
  }

  // ---- Körök a kör nélküli szerelvényekhez ----
  function select(key, name, value, options) {
    return '<label class="hv ps-sel"><select data-key="' + esc(key) + '" aria-label="' + esc(name) + '">' + options.map(function (x) { return '<option value="' + esc(x.v) + '"' + (x.v === value ? ' selected' : '') + '>' + esc(x.t) + '</option>'; }).join('') + '</select></label>';
  }
  function ringsView(p, s) {
    var R = HC.calc(p), g = ET.circuitGroups(p, R), to = ET.circuitChoice(g, s.pick), fresh = g.filter(function (x) { return to[x.key] === 'uj'; }), used = g.filter(function (x) { return to[x.key]; }).length, dry;
    if (!g.length) return { head: H.head('Körök javaslata', ''), body: '<p class="none">Minden szerelvénynek van köre.</p>', foot: '<div class="hs-foot">' + btn('psopen', 'Vissza a lépésekhez', { main: true }) + '</div>' };
    dry = ET.addCircuits(ET.util.clone(p), g, s.pick, ui.settings());
    return {
      head: H.head('Körök javaslata', ''),
      body: '<p class="ps-sum" role="status"><b>' + fresh.length + ' új kör</b> ' + (fresh.length ? 'A kismegszakítóik a szekrénybe kerülnek.' : '') + '</p>' + (fresh.length ? spdNote(p) : '') + grown(dry, fresh.length) + g.map(function (x) {
        var c = ET.hintCircuit(ET.newDevice('mcb', ui.settings(), p.meta.supply), x, ui.settings()), what = x.fits.length > 1 ? x.fits.length + ' ' + (x.sort === 'dugalj' ? 'dugalj' : 'lámpa, kapcsoló') : ET.fittingName(ET.fittingById(p.home, x.fits[0]));
        return H.row(x.name || what, select('room:ps:ring:' + x.key, (x.name || what) + ' köre', to[x.key], [{ v: 'uj', t: 'Új kör, ' + c.params.char + c.params.In + ', ' + (ET.is3P(c) ? 5 : 3) + '×' + ET.csText(c.circuit.cs) }].concat(
          fresh.filter(function (y) { return y !== x; }).map(function (y) { return { v: '>' + y.key, t: 'Együtt: ' + y.name }; }), R.list.map(function (y) { return { v: y.id, t: y.no + '. ' + (y.name || ET.CIRCUIT_TYPES[y.dev.circuit.ctype].name) }; }), [{ v: '', t: 'Most kihagyom' }])), { sub: H.label(p, H.find(p, x.room)) + ' · ' + what, cls: 'hsel ps-row' });
      }).join('') + '<p class="note">Szobánként egy világítási és egy dugaljkört javaslok, a gépeknek és kiállásoknak külön-külön. A kismegszakító és a keresztmetszet a Beállításokból jön, körönként átírható.</p>',
      foot: '<div class="hs-foot">' + btn('psringsok', fresh.length ? 'Jóváhagyás, ' + fresh.length + ' új kör' : 'Jóváhagyás', { main: true, off: !used || !dry.ok }) + '</div>'
    };
  }
  // Szól, ha a túlfeszültség-levezető is bekerül
  function spdNote(p) { return ET.needsSpd(p) ? '<p class="note">A szekrényből hiányzik a túlfeszültség-levezető, ezt is beteszem a főelosztó kapcsok mögé. Ha nem kell, a Szekrény fülön törölheted.</p>' : ''; }
  function grown(dry, n) {
    return !n || dry.ok && !dry.grew ? '' : '<p class="hs-alert ' + (dry.ok ? 'warn' : 'error') + ' issue">' + ui.ic(dry.ok ? 'alert' : 'xc', 'sm') + '<span>' + (dry.ok ? 'A mostani szekrényben nem fér el, ezért nagyobb lesz: ' + esc(dry.grew) + '.' : 'Ennyi készülék a legnagyobb szekrényben sem fér el.') + '</span></p>';
  }

  // ---- Elosztó elkészítése ----
  // Az átnézőlap összesítője: minden szám az elfogadás utáni szekrényből jön (ET.boardReview)
  function sumView(v, open) { // open: van még kör, amelyiknek nem dőlt el az FI-je
    function item(name, value, sub, warn) { return '<div><dt>' + name + '</dt><dd><b>' + value + '</b>' + (sub ? '<small' + (warn ? ' class="warn"' : '') + '>' + sub + '</small>' : '') + '</dd></div>'; }
    function list(kombi) { return v.breakers.filter(function (b) { return b.kombi === kombi; }).map(function (b) { return b.n + ' × ' + b.name; }).join(', '); }
    var fi = v.fi, n = fi.old + fi.fresh, w = v.wires;
    return '<dl class="ps-review" role="status">' + item('Áramkör', v.rings, v.night ? 'a kis elosztó ' + v.night + ' köre nincs benne' : '') + (list(false) ? item('Kismegszakító', list(false)) : '') + (list(true) ? item('FI és kismegszakító egyben', list(true)) : '') +
      item('FI-relé', open && !n ? '?' : fi.fresh === n && n ? n + ' új' : n, open ? 'nincs megadva, hány kör lehet egy alatt' : [fi.fresh && fi.old && fi.fresh + ' új', fi.old && fi.old + ' már a szekrényben'].filter(Boolean).join(', '), open) +
      item('Túlfeszültség-levezető', v.spd === 'uj' ? 'bekerül' : v.spd ? 'van' : 'nincs', v.spd === 'uj' ? 'a főelosztó kapcsok mögé; ha nem kell, a Szekrény fülön törölheted' : v.spd ? 'már a szekrényben' : 'a Szekrény fülön tehetsz be') +
      (v.sw || v.swLack ? item('Főkapcsoló', !v.sw ? 'nem kerül be' : v.sw.fresh ? 'bekerül' : 'van', !v.sw ? 'nincs megadva, hány amperes' : v.sw.d.params.poles + ', ' + v.sw.d.params.In + ' A' + (v.sw.fresh ? '' : ', már a szekrényben'), !v.sw) : '') +
      item('Szekrény', esc(v.cabinet), !v.ok ? '' : open ? 'az FI-k beosztása után derül ki, elég-e' : v.grew ? 'nagyobb lesz, a mostani: <span class="ps-nb">' + esc(v.was) + '</span>' : 'a mostani, elfér benne', v.grew || open) +
      (v.three ? item('Fázisonként', loadText(v.loads), w ? 'a körök fázisa a villás sínhez igazítva; amit kézzel állítottál, az marad' : 'becsült áram, egyidejűséggel') : '') +
      item('Belső bekötés', !w ? 'nem készül' : tied(w) || 'nincs új vezeték', !w ? 'lent bekapcsolhatod' : [w.sized && w.sized + ' vezeték keresztmetszete változik', w.noCs && w.noCs + ' vezetéknél a keresztmetszet nincs megadva', w.lacks.length && 'nem teljes, lásd lent'].filter(Boolean).join('; '), !!w) + '</dl>' + (v.ok ? '' : grown({ ok: false }, 1));
  }
  function loadText(L) { return '<span class="ps-nb">' + ['L1', 'L2', 'L3'].map(function (k) { return k + ' ' + ET.fmt(L[k], 0) + ' A'; }).join('</span>, <span class="ps-nb">') + '</span>'; }
  // Mi készül a belső bekötésben: „61 vezeték, 5 villás sín”
  function tied(w) { return !w ? '' : [w.n && w.n + ' vezeték', w.bars && w.bars + ' villás sín'].filter(Boolean).join(', '); }
  // Ami a belső bekötésből kimarad, az okával
  function outView(v) { var l = v.ok && v.wires ? v.wires.lacks : []; return !l.length ? '' : '<div class="ps-out"><b>Kimarad a belső bekötésből</b><ul>' + l.map(function (x) { return '<li>' + esc(x.text) + '</li>'; }).join('') + '</ul></div>'; }
  /* Az öt kérdés, mind kihagyható; összecsukva is látszik, mennyi van megválaszolva. Értéket egyik sem tölt elő. own: a „mindig külön FI-re” választói */
  var ASK = { csmain: 'wireMain', csspd: 'wireSpd', csmcb: 'wireMcb', sw: 'mainSwitch', swin: 'mainIn', box: 'boxMode', depth: 'boxDepth', sjoint: 'spareJoint', sbox: 'spareBox', sboard: 'spareBoard' }, NONE = { v: '', t: 'kihagyom' };
  function pick(k, name, v, list, sub) { return H.row(name, select('room:ps:' + k, name, v === null ? '' : String(v), [NONE].concat(list)), { sub: sub, cls: 'hsel ps-row' }); }
  // A belső vezetékek három keresztmetszete; a kérdések között és közvetlenül a „Belső bekötés” sor alatt is
  function csView(a) {
    function cs(k, name, v, sub) { return pick(k, name, v, ET.CS.map(function (x) { return { v: String(x), t: ET.csText(x) }; }), sub); }
    return cs('csmain', 'Betáptól az FI-kig', a.cs.main, 'kapcsok, levezető teteje, főkapcsoló, sínek betápja') + cs('csspd', 'Levezető', a.cs.spd, 'az N és a PE vezetéke') + cs('csmcb', 'FI-től a kismegszakítókig', a.cs.mcb, 'ahol egy vezeték egy kört táplál');
  }
  // Amíg a lap nyitva van, a kitöltött sor is itt marad, hogy javítható legyen
  function csFirst(s, a, w) {
    if (w && w.noCs) s.cs = true; if (!s.cs || s.ask || s.nowire) return ''; var n = w && w.noCs;
    return '<div class="ps-cs" role="group" aria-label="Belső vezetékek keresztmetszete"><h3>Belső vezetékek keresztmetszete</h3><p class="note" role="status">' + (n ? n + ' vezetéknél még nincs megadva. Itt beírhatod, a Beállításokba is bekerül.' : 'Minden vezetéknél megvan.') + '</p>' + csView(a) + '</div>';
  }
  function askView(p, s, rules, a, own) {
    var has = ET.allDevices(p).some(function (d) { return d.type === 'fokapcsolo'; }), done = a.done.map(function (x, i) { return i === 2 && has || x; }), n = done.filter(Boolean).length;
    function spare(k, name, v) { var key = 'room:ps:' + k, bad = s.bad && s.bad[key]; return numRow(key, name, name + ', ráhagyás centiméterben', bad, v === null ? '' : v, 'cm', bad !== undefined ? 'egész centimétert írj, 0 és 999 között' : ''); }
    return '<div class="ps-ask"><button type="button" class="ps-askh" data-act="psask" data-key="act:psask" aria-expanded="' + !!s.ask + '"><span><b>Szakmai kérdések (nem kötelező)</b><small>' + (n ? n + ' megválaszolva az 5-ből' : 'egyik sincs megválaszolva, kihagyható') + '</small></span>' + ui.ic('down', 'sm') + '</button>' + (!s.ask ? '' : '<div class="ps-askb">' +
      '<h3>1. Vezetékek a szekrényben</h3>' + csView(a) +
      '<h3>2. FI-relék</h3>' + maxView(s, rules) + own +
      '<h3>3. Főkapcsoló</h3>' + (has ? '<p class="note">Már van a szekrényben, másikat nem teszek be.</p>' : pick('sw', 'Kerüljön be?', a.sw, [{ v: 'nem', t: 'nem kell' }, { v: 'igen', t: 'igen' }], '')) + (!has && a.sw === 'igen' ? pick('swin', 'Névleges áram', a.swIn, ET.mainSwitchIn().map(function (x) { return { v: String(x), t: x + ' A' }; }), a.swIn ? '' : 'enélkül nem kerül be') : '') +
      '<h3>4. Szerelvénydoboz és keret</h3><p class="note">Az anyagjegyzékhez kell.</p>' + pick('box', 'Hogyan számoljam?', a.box, [{ v: 'kulon', t: 'külön doboz' }, { v: 'csoport', t: 'közös doboz' }], a.box === 'csoport' ? 'dugaljcsoportonként egy doboz' : a.box ? 'dugaljanként és kapcsolónként; többes dugaljnál egy többes keret' : 'dugaljanként, vagy csoportonként egy') + pick('depth', 'Doboz mélysége', a.depth, [{ v: 'normal', t: 'normál' }, { v: 'mely', t: 'mély' }], '') +
      '<h3>5. Vezetékráhagyás</h3><p class="note">Az anyagjegyzékhez kell, a százalékos ráhagyás mellett.</p>' + spare('sjoint', 'Kötődobozonként', a.spareJoint) + spare('sbox', 'Szerelvénydobozonként', a.spareBox) + spare('sboard', 'Az elosztónál', a.spareBoard) + '</div>') + '</div>';
  }
  function numRow(key, name, label, bad, value, unit, sub) {
    return H.row(name, '<label class="hv lenf' + (bad !== undefined ? ' bad' : '') + '"><input data-key="' + key + '" inputmode="numeric" autocomplete="off" placeholder="?" aria-label="' + esc(label) + '" value="' + esc(bad !== undefined ? bad : value) + '"' + (bad !== undefined ? ' aria-invalid="true"' : '') + '><i>' + unit + '</i></label>', { sub: sub, warn: bad !== undefined });
  }
  function maxView(s, rules) {
    var bad = s.bad && s.bad['room:ps:max'], known = ET.fiKnown(rules);
    return numRow('room:ps:max', 'Egy FI alatt legfeljebb', 'Egy FI alatt legfeljebb hány kör', bad, known ? rules.maxPerFi : '', 'kör', bad !== undefined ? 'egész számot írj, 1 és 20 között' : known ? 'a Beállításokba is bekerül' : 'enélkül új FI nem készül, a körök beosztatlanok maradnak') +
      (known ? '' : '<div class="offer ps-offer"><button type="button" class="chip" data-act="psmax" data-key="act:psmax">' + rules.maxPerFi + ' <small>a Beállítások alapértéke</small></button></div>');
  }
  // A próbamásolaton futó átnézés; amíg semmi nem változik, nem számolja újra
  var memo = { key: '', v: null };
  function review(p, P, s) {
    var o = optionsOf(s), key = JSON.stringify([p, ui.settings(), s.move, o]); if (memo.key !== key) memo = { key: key, v: ET.boardReview(p, P, ui.settings(), o) }; return memo.v;
  }
  // Kör vagy cső nélküli kiállások, koppintásra a rajzon; hosszú listából először az első néhány
  var FEW = 5;
  function lacksView(p, s, k) {
    var l = k.list, few = !s.lacks && l.length > FEW + 1, off = l.filter(function (x) { return x.off; }).length, far = l.filter(function (x) { return x.far; }).length; if (k.board && !l.length) return '';
    return '<div class="ps-lacks" role="group" aria-label="Hiányok a rajzon"><h3 class="bx-h">Hiányok a rajzon<small>' + [off && off + ' kiállásnak nincs köre', far && far + ' nem ér el az elosztóig'].filter(Boolean).join(', ') + '</small></h3><div class="fit-list">' +
      (k.board ? '' : lack('psdraw', '', 'Az elosztó nincs a rajzon', 'Koppints, és tedd le')) + (few ? l.slice(0, FEW) : l).map(function (x) {
        return lack('psgo', x.id, esc(x.name) + (x.where ? ', ' + esc(x.where) : ''), [x.off && 'nincs köre', x.far && 'nem ér el ' + (x.night ? 'a kis elosztóig' : 'az elosztóig')].filter(Boolean).join(', '));
      }).join('') + '</div>' + (few ? '<button type="button" class="btn ps-more" data-act="pslacks" data-key="act:pslacks">Még ' + (l.length - FEW) + ' mutatása</button>' : '') + '</div>';
  }
  function lack(act, id, name, why) { return '<button type="button" class="op-row warn" data-act="' + act + '" data-id="' + esc(id) + '" data-key="' + act + ':' + esc(id) + '">' + ui.ic('alert', 'sm') + '<span class="tx"><b>' + name + '</b><span class="why">' + why + '</span></span>' + ui.ic('right', 'sm') + '</button>'; }
  function planOf(p, s) { return ET.fiPlan(p, ui.settings().rules, s.move); }
  function optionsOf(s) { return { In: s.In, sort: !s.keep, wire: !s.nowire, answers: ET.boardAnswers(ui.settings().rules) }; }
  function fiText(p, f) { return f.params.poles + ' · ' + f.params.In + ' A · ' + f.params.idn + ' mA · ' + f.params.rtype + ' típus'; }
  function fillView(p, s) {
    var set = ui.settings(), rules = set.rules, P = planOf(p, s), all = ET.circuits(p), R = HC.calc(p), base = ET.newDevice('fi', set, p.meta.supply), fresh = P.groups.filter(function (g) { return !g.fi; }), bad = Object.keys(s.bad || {}).length > 0, kinds = [], loose, dry, a, own, wires, busy;
    if (!all.length) return { head: H.head('Elosztó elkészítése', ''), body: '<p class="none">Még nincs kör a tervben.</p>' + lacksView(p, s, ET.homeLacks(p, R)), foot: '<div class="hs-foot">' + btn('psopen', 'Vissza a lépésekhez', { main: true }) + '</div>' };
    if (s.In === undefined) s.In = base.params.In;
    function has(l, c) { return l.some(function (x) { return x.dev === c.dev; }); }
    loose = all.filter(function (c) { return !has(P.fixed, c) && !has(P.none, c) && !P.groups.some(function (g) { return has(g.list, c); }); });
    all.forEach(function (c) { var k = c.dev.circuit.ctype; if (!has(P.fixed, c) && kinds.indexOf(k) < 0 && !ET.CIRCUIT_TYPES[k].ev) kinds.push(k); });
    dry = review(p, P, s); dry.three = p.meta.supply === '3F'; a = ET.boardAnswers(rules); dry.swLack = a.sw === 'igen' && !a.swIn; wires = dry.wires ? dry.wires.n : 0; busy = dry.kept || !p.boardFrom && !!p.home && ET.hasCircuits(p.home) || !!dry.wires && dry.wires.sized > 0 || P.change || dry.spd === 'uj' || !!dry.sw && dry.sw.fresh || wires > 0 || !!dry.wires && dry.wires.bars > 0 || loose.length > 0;
    var names = P.groups.map(function (g) { return { v: g.key, t: 'FI ' + g.no }; }).concat([{ v: 'uj', t: 'Másik, új FI' }, { v: '-', t: 'FI nélkül' }]);
    function line(c, at) { var q = R.by[c.dev.id], n = q ? q.fits.length : 0, name = c.no + '. ' + (c.dev.circuit.name || ET.CIRCUIT_TYPES[c.dev.circuit.ctype].name); return H.row(name, select('room:ps:fi:' + c.dev.id, name + ', melyik FI alá', at, at === '?' ? [{ v: '?', t: 'nincs beosztva' }].concat(names) : names), { sub: c.dev.params.char + c.dev.params.In + (dry.three && dry.ok ? ' · ' + (dry.phases[c.dev.id] === '3F' ? 'L1 L2 L3' : dry.phases[c.dev.id]) : '') + ' · ' + (n ? n + ' szerelvény' : 'a rajzon nincs szerelvénye'), warn: !n, cls: 'hsel ps-row' }); }
    function lines(l, at) { return l.map(function (c) { return line(c, at); }).join(''); }
    own = (kinds.length ? '<div class="ps-own" role="group" aria-label="Mindig külön FI-re"><b>Mindig külön FI-re</b><div>' + kinds.map(function (k) { return '<button type="button" class="chip" data-act="psown" data-id="' + k + '" data-key="psown:' + k + '" aria-pressed="' + ((rules.fiOwn || []).indexOf(k) >= 0) + '">' + ET.CIRCUIT_TYPES[k].name + '</button>'; }).join('') + '</div></div>' : '');
    return {
      head: H.head('Elosztó elkészítése', ''),
      body: sumView(dry, loose.length > 0) + csFirst(s, a, dry.wires) + (loose.length && !s.ask && !ET.fiKnown(rules) ? '<div class="ps-first">' + maxView(s, rules) + '</div>' : '') + lacksView(p, s, dry.lacks) + askView(p, s, rules, a, own) + outView(dry) +
        (fresh.length ? H.selectR('Az új FI-k árama', 'room:ps:in', String(s.In), ET.TYPES.fi.fields.filter(function (f) { return f.key === 'In'; })[0].options.map(function (n) { return { v: String(n), t: n + ' A' }; })) : '') +
        (loose.length ? '<h3 class="bx-h">Beosztásra vár</h3>' + lines(loose, '?') : '') +
        P.groups.map(function (g) {
          var q = g.fi || { params: Object.assign({}, base.params, { poles: p.meta.supply === '3F' ? '4P' : '2P', In: s.In, rtype: g.b ? 'B' : base.params.rtype }) };
          return '<h3 class="bx-h ps-fi">FI ' + g.no + '<small>' + (g.fi ? 'már a szekrényben' : 'új') + ' · ' + fiText(p, q) + '</small></h3>' + (g.over ? '<p class="hs-alert warn issue">' + ui.ic('alert', 'sm') + '<span>' + (g.wired + g.list.length) + ' kör van alatta, a szabályod ' + rules.maxPerFi + '.</span></p>' : '') + (g.wired ? '<p class="note">' + g.wired + ' kör már be van kötve alá.</p>' : g.list.length ? '' : '<p class="note">Nincs alatta kör.</p>') + lines(g.list, g.key);
        }).join('') + (P.none.length ? '<h3 class="bx-h">FI nélkül</h3>' + lines(P.none, '-') : '') +
        (P.free && P.groups.length ? H.segR('Sorrend a szekrényben', 'room:ps:order', s.keep ? 'marad' : 'fi', [{ v: 'fi', t: 'FI, mögötte a körei' }, { v: 'marad', t: 'Marad a mostani' }]) : '') +
        H.segR('Belső bekötés is', 'room:ps:wire', s.nowire ? 'nem' : 'igen', [{ v: 'igen', t: 'Igen' }, { v: 'nem', t: 'Nem' }], { sub: 'a kismegszakítókat villás sín köti össze, az FI-től vezeték megy hozzájuk; a kézzel kötötthöz nem nyúl' }) +
        '<p class="note">Alapból minden kört FI alá osztok; ha valamelyiknek nem kell, állítsd át. Javaslat, a szakmai ellenőrzés a tiéd: utána a Szekrény fülön minden vezeték és sín átállítható.</p>',
      foot: '<div class="hs-foot">' + btn('psfillok', !busy ? 'Nincs teendő' : ['Jóváhagyás', fresh.length && fresh.length + ' új FI', wires && wires + ' vezeték'].filter(Boolean).join(', '), { main: true, off: !busy || bad || !dry.ok }) + '</div>'
    };
  }

  // ---- Elosztó frissítése: mi változott a rajzon az elfogadás óta ----
  var skip = {}, skipOf = null, seen = { R: null, set: '', v: null }, tried = { key: '', v: null };
  function diff(p) { var R = HC.calc(p), set = JSON.stringify(ui.settings()); if (seen.R !== R || seen.set !== set) seen = { R: R, set: set, v: ET.boardDiff(p, ui.settings(), R) }; return seen.v; }
  function diffSum(D) { return [[D.fresh, 'új'], [D.gone, 'törölt'], [D.changed, 'módosult'], [D.conflicts, 'ütközés']].filter(function (x) { return x[0].length; }).map(function (x) { return x[0].length + ' ' + x[1]; }).join(', '); }
  function changeOf() { return { skip: skip, answers: ET.boardAnswers(ui.settings().rules) }; }
  function dryDiff(p) { var key = JSON.stringify([p, ui.settings(), skip]); if (tried.key !== key) tried = { key: key, v: ET.applyBoardDiff(ET.util.clone(p), ui.settings(), changeOf()) }; return tried.v; }
  function placeOf(p, id) { var f = ET.fittingById(p.home, id), r = f && H.find(p, f.room); return !f ? '' : ET.fittingName(f) + (f.name && f.kind !== 'egyeb' ? ' „' + f.name + '”' : '') + (r ? ', ' + H.label(p, r) : ''); }
  function places(p, l) { return l.slice(0, l.length > 3 ? 2 : 3).map(function (id) { return esc(placeOf(p, id)); }).join('; ') + (l.length > 3 ? ' és még ' + (l.length - 2) : ''); }
  function diffView(p) {
    var D = diff(p), dry, on, l; if (skipOf !== p.id) { skip = {}; skipOf = p.id; }
    if (!D.n && !D.conflicts.length) return { head: H.head('Elosztó frissítése', ''), body: '<p class="none">A szekrény megfelel a rajznak.</p>', foot: '<div class="hs-foot">' + btn('psopen', 'Vissza a lépésekhez', { main: true }) + '</div>' };
    on = D.fresh.concat(D.gone, D.changed).filter(function (x) { return !skip[x.key]; }).length; dry = on ? dryDiff(p) : null;
    // A sor bal oldala pipálható, a jobb oldala a rajzra visz; aminek a rajzon már nincs kiállása, az a szekrényhez
    function item(x, name, lines, to) {
      var off = !!skip[x.key], label = (x.no ? x.no + '. ' : '') + name;
      return '<div class="ps-item' + (off ? ' off' : '') + '"><button type="button" class="ps-tick" role="checkbox" aria-checked="' + !off + '" data-act="pstick" data-id="' + esc(x.key) + '" data-key="pstick:' + esc(x.key) + '" aria-label="' + esc(label) + ', elfogadom"><i>' + (off ? '' : TICK) + '</i></button>' + jump(to, x, '<b>' + esc(label) + '</b>' + lines.filter(Boolean).map(function (t) { return '<span>' + t + '</span>'; }).join('')) + '</div>';
    }
    function jump(to, x, html) { return '<button type="button" class="ps-jump" data-act="' + (to ? 'psgo' : 'show') + '" data-id="' + esc(to || x.id) + '" data-key="psjump:' + esc(x.key) + '"><span class="tx">' + html + '</span>' + ui.ic(to ? 'right' : 'grid', 'sm') + '</button>'; }
    function part(cls, title, sub, list, one) { return !list.length ? '' : '<section class="ps-part ' + cls + '" aria-label="' + title + '"><h3 class="bx-h">' + title + ' <em>' + list.length + '</em>' + (sub ? '<small>' + sub + '</small>' : '') + '</h3>' + list.map(one).join('') + '</section>'; }
    l = !dry ? [] : !dry.ok ? [] : [dry.fis && dry.fis + ' új FI-relé kerül be', dry.grew && 'nagyobb szekrény kell: ' + esc(dry.grew), dry.wires && dry.wires.n && dry.wires.n + ' vezetéket bekötök', dry.wires && dry.wires.bars && dry.wires.bars + ' villás sínt felteszek vagy átállítok', dry.wires && dry.wires.noCs && dry.wires.noCs + ' vezetéknél a keresztmetszet nincs megadva', p.meta.supply === '3F' && 'fázisonként: ' + loadText(dry.loads),
      dry.empty.length && dry.empty.map(esc).join(', ') + ' alatt nem marad kör; nem törlöm, a Szekrény fülön kiveheted', dry.trim && dry.trim + ' csőből kikerül a törölt körök maradék vezetéke'].filter(Boolean).concat(dry.wires ? dry.wires.lacks.map(function (x) { return esc(x.text); }) : []);
    return {
      head: H.head('Elosztó frissítése', ''),
      body: '<p class="note ps-lead">A rajz az elfogadás óta változott. Amíg nem fogadod el, a szekrény nem változik.</p>' +
        part('ps-new', 'Új', '', D.fresh, function (x) { return item(x, x.to || x.id ? x.name : x.name || 'Új kör', [(x.to ? 'csatlakozik ehhez a körhöz' : (x.id ? 'még nincs bekötve, ' : 'új kör, ') + ET.ringText(x.dev)), places(p, x.fits), x.lost && 'az előző kismegszakítóját törölted a szekrényből'], x.fits[0]); }) +
        part('ps-gone', 'Törölt', 'a kismegszakító és a vezetékei kikerülnek', D.gone, function (x) { return item(x, x.name, [ET.ringText(x.dev), 'a rajzon már nincs kiállása'], null); }) +
        part('ps-mod', 'Módosult', '', D.changed, function (x) {
          return item(x, x.name, x.what.map(function (w) { return w.name + ': ' + w.from + ' → <strong>' + w.to + '</strong>'; }).concat([x.added.length && 'bekerült: ' + places(p, x.added), x.removed.length && 'kikerült: ' + places(p, x.removed), x.deleted && x.deleted + ' kiállása törölve a rajzról', x.hand ? 'a kismegszakítót kézzel módosítottad, az marad' : !x.what.length && 'a kismegszakító nem változik']), x.added[0] || x.fits[0]);
        }) +
        part('ps-clash', 'Ütközés, kézzel módosítottad', 'ezekhez nem nyúlok, te döntesz', D.conflicts, function (x) { return '<div class="ps-item">' + jump(x.fits[0], x, '<b>' + esc(x.no + '. ' + x.name) + '</b><span>' + esc(x.text) + '</span>') + '</div><button type="button" class="btn ps-own-ok" data-act="pskeep" data-id="' + esc(x.id) + '" data-key="pskeep:' + esc(x.id) + '">Maradjon így, többet ne jelezd</button>'; }) +
        (dry && !dry.ok ? grown({ ok: false }, 1) : l.length ? '<div class="ps-with"><b>Ezzel együtt</b><ul>' + l.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul></div>' : '') +
        '<p class="note">Javaslat, a szakmai ellenőrzés a tiéd. A kábelhosszak maguktól frissülnek.</p>',
      foot: '<div class="hs-foot">' + (D.n ? btn('psdiffok', on ? 'Elfogadás, ' + on + ' változás' : 'Nincs kijelölve semmi', { main: true, off: !on || !dry.ok }) : btn('psopen', 'Vissza a lépésekhez', { main: true })) + '</div>'
    };
  }
  var TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  // A Szekrény lap tetejére: rövid jelzés, amely a frissítés lapjára visz
  function notice(p) { var D = p.home && p.boardFrom ? diff(p) : null; return !D || !D.n && !D.conflicts.length ? '' : '<button type="button" class="ps-notice" data-act="psupdate" data-key="act:psupdate">' + ui.ic('alert', 'sm') + '<span><b>' + (D.n ? 'A rajz változott, a szekrény még nem' : 'A rajz és a szekrény eltér') + '</b><small>' + diffSum(D) + '</small></span>' + ui.ic('right', 'sm') + '</button>'; }

  // ---- Műveletek ----
  // A Lakás fül alaprajza, a villany eszközeivel; utána fn
  function toPlan(fn) { ui.goTab('lakas', function () { H.toVillany(); if (H.view() !== 'plan') H.show('plan'); fn(); }); }
  function save() { ui.saveSettings(); ui.render(); }
  function trimText(n) { return n + ' csőből kikerült a törölt körök maradék vezetéke.'; }
  function click(act, el) {
    var s = ui.sheet(), res, rules = ui.settings().rules, id = el.getAttribute('data-id'), own;
    switch (act) {
      case 'psopen': H.leave(); ui.openSheet({ kind: 'steps' }); break;
      case 'psdraw': H.pickTool(HC.calc(ui.plan()).board ? 'dugalj' : 'eloszto'); break;
      case 'pspipe': H.pickTool('cso'); break;
      case 'psrings': ui.openSheet({ kind: 'rings', pick: {} }); break;
      case 'psbuild': H.leave(); ui.openSheet({ kind: 'fill', move: {} }); break; // a rajz sarkából
      case 'psfill': ui.openSheet({ kind: 'fill', move: {} }); break;
      case 'psdiff': H.leave(); ui.openSheet({ kind: 'diff' }); break;
      case 'psupdate': toPlan(function () { ui.openSheet({ kind: 'diff' }); }); break; // a Szekrény lapról
      case 'pstick': if (skip[id]) delete skip[id]; else skip[id] = true; ui.render(); break;
      case 'pskeep': if (ui.commitOp(function (p) { return ET.keepOwnRing(p, id); }).ok) ui.toast('Marad, ahogy beállítottad. Visszavonható.'); break;
      case 'psdiffok':
        if (!ui.commitOp(function (p) { return res = ET.applyBoardDiff(p, ui.settings(), changeOf()); }).ok) break; skip = {};
        ui.openSheet({ kind: 'steps' }); ui.toast('A szekrény frissült: ' + [res.fresh && res.fresh + ' új', res.gone && res.gone + ' törölt', res.changed && res.changed + ' módosult'].filter(Boolean).join(', ') + '.' + (res.fis ? ' ' + res.fis + ' új FI-relé.' : '') + (res.wires && !res.wires.ok ? ' A bekötés nem teljes, a hiányt az Ellenőrzés fül mutatja.' : '') + (res.grew ? ' Az új szekrény: ' + res.grew + '.' : '') + (res.trim ? ' ' + trimText(res.trim) : '') + ' Visszavonható.', 6000); break;
      case 'psring': toPlan(function () { HC.glow(id); }); break; // a készülék szerkesztőjéből a kör, illetve egy kiállása a rajzon
      case 'psfit': toPlan(function () { var f = ET.fittingById(ui.plan().home, id); if (!f) return; if (f.circuit) HC.glow(f.circuit); H.go({ room: f.room, fitting: id }); }); break;
      case 'pslacks': s.lacks = true; ui.render(); break;
      case 'psgo': res = ET.fittingById(ui.plan().home, id); if (res) H.go({ room: res.room, fitting: id }); break;
      case 'pswires':
        if (!ui.commitOp(function (p) { res = ET.offerAll(p, true); return { ok: res.n + res.trim > 0 }; }).ok) break;
        ui.toast((res.n ? res.n + ' csőbe bekerültek a vezetékek.' : '') + (res.trim ? (res.n ? ' ' : '') + trimText(res.trim) : '') + (res.over ? ' ' + res.over + ' csőben nem férnek el, ezeket a teendők közt látod.' : '') + (res.live ? ' A kapcsolók és lámpák kapcsolt szálait te add hozzá.' : '') + ' Visszavonható.', 8000); break;
      case 'psringsok':
        if (!ui.commitOp(function (p) { return res = ET.addCircuits(p, ET.circuitGroups(p), s.pick, ui.settings()); }).ok) break;
        ui.openSheet({ kind: 'steps' }); ui.toast((res.spd ? 'Túlfeszültség-levezető, ' : '') + (res.n ? res.n + ' új kör, ' : '') + res.fits + ' szerelvény kapott kört. Visszavonható.', 5000); break;
      case 'psask': s.ask = !s.ask; ui.render(); break;
      case 'psmax': rules.fiSet = true; if (s.bad) delete s.bad['room:ps:max']; save(); break;
      case 'psown': own = (rules.fiOwn || []).slice(); if (own.indexOf(id) >= 0) own.splice(own.indexOf(id), 1); else own.push(id); rules.fiOwn = own; s.move = {}; save(); break;
      case 'psfillok':
        if (!ui.commitOp(function (p) { return res = ET.acceptBoard(p, planOf(p, s), ui.settings(), optionsOf(s)); }).ok) break;
        if (ui.parts()) ui.goTab('szekreny', function () {}); else ui.openSheet({ kind: 'steps' }); // ahol a szekrény külön rész, ott az elfogadás oda visz
        id = [res.spd && 'túlfeszültség-levezető', res.sw && 'főkapcsoló', res.n && res.n + ' FI-relé', tied(res.wires)].filter(Boolean).join(', ');
        ui.toast((id ? 'A szekrénybe került: ' + id + '.' : 'A beosztás elmentve.') + (res.wires && !res.wires.ok ? ' A bekötés nem teljes, a hiányt az Ellenőrzés fül mutatja.' : '') + (res.grew ? ' Az új szekrény: ' + res.grew + '.' : '') + ' Visszavonható.', 6000); break;
    }
  }
  function field(s, key, v) {
    if (!s) return; var rules = ui.settings().rules, k = key.split(':')[0], id = key.slice(k.length + 1), t = v.trim(), was; s.bad = {};
    if (k === 'ring') s.pick[id] = v;
    else if (k === 'fi') {
      if (v !== 'uj') s.move[id] = v; else { was = planOf(ui.plan(), s).groups.map(function (g) { return g.key; }); s.move[id] = 'uj'; planOf(ui.plan(), s).groups.some(function (g) { if (was.indexOf(g.key) >= 0) return false; s.move[id] = g.key; return true; }); }
    } else if (k === 'in') s.In = Number(v);
    else if (k === 'wire') s.nowire = v === 'nem';
    else if (k === 'sjoint' || k === 'sbox' || k === 'sboard') { if (!t || /^\d{1,3}$/.test(t)) { rules[ASK[k]] = t ? Number(t) : null; ui.saveSettings(); } else s.bad['room:ps:' + k] = v; }
    else if (ASK[k]) { rules[ASK[k]] = v === '' ? null : /^[\d.]+$/.test(v) ? Number(v) : v; ui.saveSettings(); }
    else if (k === 'order') s.keep = v === 'marad';
    else if (k === 'max') { if (/^\d+$/.test(t) && Number(t) >= 1 && Number(t) <= 20) { rules.maxPerFi = Number(t); rules.fiSet = true; s.move = {}; ui.saveSettings(); } else if (t) s.bad['room:ps:max'] = v; else { rules.maxPerFi = ET.DEFAULT_SETTINGS.rules.maxPerFi; rules.fiSet = false; s.move = {}; ui.saveSettings(); } }
    ui.render();
  }

  root.HomePlan = { init: function (kit) { H = kit; ui = kit.ui; }, view: view, pill: pill, button: button, notice: notice, fitList: fitList, click: click, field: field };
})(window);
