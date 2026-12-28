/* Lakástervező – a négy lépés lapja, a körök javaslata és a szekrény összeállítása. A számítás: js/home-plan.js, a lapok kerete: js/home-ui.js.
   Minden CSS-osztálya és művelete ps- (ps) kezdetű. A terv csak a lapok alján lévő gombra változik, egy lépésben visszavonhatóan.

   s = { kind: 'steps' }
   { kind: 'rings', pick: { csoport: választás } }: körök a kör nélküli szerelvényekhez (ET.circuitGroups)
   { kind: 'fill', move: { kör: FI-csoport }, In, keep: a sorrend marad, lacks: minden hiány látszik }: „Elosztó elkészítése”, átnézőlap és FI-beosztás (ET.boardReview, ET.fiPlan) */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, HC = root.HomeCircuits, NAMES = { kiallas: 'Kiállások és körök', cso: 'Csövezés', vezetek: 'Vezetékezés', szekreny: 'Szekrény' };

  function esc(s) { return ui.esc(s); }
  function btn(act, text, o) { o = o || {}; return '<button type="button" class="btn' + (o.main ? ' primary' : '') + '" data-act="' + act + '" data-key="act:' + act + '"' + (o.id ? ' data-id="' + esc(o.id) + '"' : '') + (o.off ? ' disabled' : '') + '>' + text + '</button>'; }
  function steps(p) { return ET.homeSteps(p, HC.calc(p)); }
  function now(l) { return l.filter(function (x) { return !x.done; })[0] || null; }
  function view(p, s) { return !p.home ? null : s.kind === 'steps' ? stepsView(p) : s.kind === 'rings' ? ringsView(p, s) : fillView(p, s); }

  // ---- A négy lépés ----
  // A rajz sarkában: hol tart, és mi a következő
  function pill(p) {
    if (!H.villany() || H.tool() !== 'select') return ''; var l = steps(p), x = now(l);
    if (easy(p, l)) return '<button type="button" class="ps-pill ps-all" data-act="haopen" data-key="act:haopen" aria-label="Egész lakás elkészítése: körök, dobozok, csövek, vezetékek">' + ui.ic('bolt', 'sm') + '<span><span class="lo">Egész lakás elkészítése</span><span class="sh">Egész lakás</span></span></button>';
    if (x && x.id === 'szekreny' && x.circuits) return '<button type="button" class="ps-pill ps-build" data-act="psbuild" data-key="act:psbuild" aria-label="Elosztó elkészítése: körök, kismegszakítók, FI-relék átnézése">' + ui.ic('bolt', 'sm') + '<span><span class="lo">Elosztó elkészítése</span><span class="sh">Elosztó</span></span></button>';
    return '<button type="button" class="ps-pill" data-act="psopen" data-key="act:psopen" aria-label="A tervezés lépései: ' + (x ? l.indexOf(x) + 1 + '. ' + NAMES[x.id] : 'mind kész') + '"><b>' + (x ? l.indexOf(x) + 1 + '/4' : ui.ic('check', 'sm')) + '</b><span>' + (x ? NAMES[x.id] : 'Mind kész') + '</span></button>';
  }
  function text(x) {
    if (x.id === 'kiallas') return !x.fits ? 'Tedd le a dugaljakat, kapcsolókat, lámpákat és gépeket.' : x.fits + ' szerelvény, ' + (x.off ? x.off + ' még kör nélkül.' : 'mindnek van köre.') + (x.board ? '' : ' Az elosztó még nincs a rajzon.');
    if (x.id === 'cso') return !x.pipes ? 'Csövezd be az egész lakást. Vezetéket itt még nem kell megadni.' : x.pipes + ' cső, ' + (x.far.length ? x.far.length + ' szerelvényhez még nem ér el.' : 'minden szerelvényhez elér.');
    if (x.id === 'vezetek') return (x.bare.length ? x.bare.length + ' csőben még nincs vezeték. A körökből kiszámolom, te csak javítasz rajta.' : x.done ? 'Minden csőben van vezeték.' : x.changed.length ? '' : 'A csövek és a körök után jön.') + (x.changed.length ? ' ' + x.changed.length + ' csőnél azóta változtak a körök.' : '') + (x.boxes.length ? ' ' + x.boxes.length + ' kötődobozban van még szabad ér.' : '');
    return !x.circuits ? 'A körökből áll össze.' : x.circuits + ' kör, ' + x.fis + ' FI-relé.' + (x.open ? ' ' + x.open + ' körnél még nem dőlt el, melyik FI alá kerül.' : ' Minden körnek megvan a helye.');
  }
  function doing(p, x, main) {
    var o = { main: main }; switch (x.id) {
      case 'kiallas': return x.off ? btn('psrings', 'Körök javaslata', o) : !x.fits || !x.board ? btn('psdraw', 'Szerelvények lerakása', o) : '';
      case 'cso': return x.fits === 0 || x.done ? '' : btn('pspipe', 'Cső rajzolása', { main: main && !ET.autoRooms(p.home).length }) + (ET.autoRooms(p.home).length ? btn('haopen', 'Automatikus csövezés', o) : '');
      case 'vezetek': return (x.bare.length ? btn('pswires', 'Vezetékek mind ' + the(x.bare.length) + ' csőbe', o) : '') + (x.changed.length ? btn('bxpipe', 'Az első változott cső', { id: x.changed[0] }) : '') + (x.boxes.length ? btn('bxopen', 'Kötődoboz bekötése', { id: x.boxes[0], main: main && !x.bare.length }) : '');
      default: return (x.circuits ? btn('psfill', x.done ? 'Összeállítás újra' : 'Elosztó elkészítése', o) : '') + (x.done ? '<a class="btn primary" href="#/p/' + esc(p.id) + '/szekreny">Tovább a szekrényhez</a>' : '');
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
    var fi = v.fi, n = fi.old + fi.fresh;
    return '<dl class="ps-review" role="status">' + item('Áramkör', v.rings, v.night ? 'a kis elosztó ' + v.night + ' köre nincs benne' : '') + (list(false) ? item('Kismegszakító', list(false)) : '') + (list(true) ? item('FI és kismegszakító egyben', list(true)) : '') +
      item('FI-relé', open && !n ? '?' : fi.fresh === n && n ? n + ' új' : n, open ? 'írd be lent, hány kör lehet egy alatt' : [fi.fresh && fi.old && fi.fresh + ' új', fi.old && fi.old + ' már a szekrényben'].filter(Boolean).join(', '), open) +
      item('Túlfeszültség-levezető', v.spd === 'uj' ? 'bekerül' : v.spd ? 'van' : 'nincs', v.spd === 'uj' ? 'a főelosztó kapcsok mögé; ha nem kell, a Szekrény fülön törölheted' : v.spd ? 'már a szekrényben' : 'a Szekrény fülön tehetsz be') +
      item('Szekrény', esc(v.cabinet), !v.ok ? '' : open ? 'az FI-k beosztása után derül ki, elég-e' : v.grew ? 'nagyobb lesz, a mostani: <span class="ps-nb">' + esc(v.was) + '</span>' : 'a mostani, elfér benne', v.grew || open) + '</dl>' + (v.ok ? '' : grown({ ok: false }, 1));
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
  function optionsOf(s) { return { In: s.In, sort: !s.keep }; }
  function fiText(p, f) { return f.params.poles + ' · ' + f.params.In + ' A · ' + f.params.idn + ' mA · ' + f.params.rtype + ' típus'; }
  function fillView(p, s) {
    var set = ui.settings(), rules = set.rules, P = planOf(p, s), all = ET.circuits(p), R = HC.calc(p), base = ET.newDevice('fi', set, p.meta.supply), fresh = P.groups.filter(function (g) { return !g.fi; }), bad = s.bad && s.bad['room:ps:max'], kinds = [], loose, dry, spd = ET.needsSpd(p), busy = P.change || spd;
    if (!all.length) return { head: H.head('Elosztó elkészítése', ''), body: '<p class="none">Még nincs kör a tervben.</p>' + lacksView(p, s, ET.homeLacks(p, R)), foot: '<div class="hs-foot">' + btn('psopen', 'Vissza a lépésekhez', { main: true }) + '</div>' };
    if (s.In === undefined) s.In = base.params.In;
    function has(l, c) { return l.some(function (x) { return x.dev === c.dev; }); }
    loose = all.filter(function (c) { return !has(P.fixed, c) && !has(P.none, c) && !P.groups.some(function (g) { return has(g.list, c); }); });
    all.forEach(function (c) { var k = c.dev.circuit.ctype; if (!has(P.fixed, c) && kinds.indexOf(k) < 0 && !ET.CIRCUIT_TYPES[k].ev) kinds.push(k); }); dry = ET.boardReview(p, P, set, optionsOf(s));
    var names = P.groups.map(function (g) { return { v: g.key, t: 'FI ' + g.no }; }).concat([{ v: 'uj', t: 'Másik, új FI' }, { v: '-', t: 'FI nélkül' }]);
    function line(c, at) { var q = R.by[c.dev.id], n = q ? q.fits.length : 0, name = c.no + '. ' + (c.dev.circuit.name || ET.CIRCUIT_TYPES[c.dev.circuit.ctype].name); return H.row(name, select('room:ps:fi:' + c.dev.id, name + ', melyik FI alá', at, at === '?' ? [{ v: '?', t: 'nincs beosztva' }].concat(names) : names), { sub: c.dev.params.char + c.dev.params.In + ' · ' + (n ? n + ' szerelvény' : 'a rajzon nincs szerelvénye'), warn: !n, cls: 'hsel ps-row' }); }
    function lines(l, at) { return l.map(function (c) { return line(c, at); }).join(''); }
    return {
      head: H.head('Elosztó elkészítése', ''),
      body: sumView(dry, loose.length > 0) + lacksView(p, s, dry.lacks) +
        H.row('Egy FI alatt legfeljebb', '<label class="hv lenf' + (bad !== undefined ? ' bad' : P.known ? '' : ' need') + '"><input data-key="room:ps:max" inputmode="numeric" autocomplete="off" placeholder="?" aria-label="Egy FI alatt legfeljebb hány kör" value="' + esc(bad !== undefined ? bad : P.known ? rules.maxPerFi : '') + '"><i>kör</i></label>', { sub: bad !== undefined ? 'egész számot írj, 1 és 20 között' : P.known ? 'a Beállításokba is bekerül' : 'írd be, hány kört teszel egy FI alá', warn: bad !== undefined || !P.known }) +
        (P.known ? '' : '<div class="offer ps-offer"><button type="button" class="chip" data-act="psmax" data-key="act:psmax">' + rules.maxPerFi + ' <small>a Beállítások alapértéke</small></button></div>') +
        (kinds.length ? '<div class="ps-own" role="group" aria-label="Mindig külön FI-re"><b>Mindig külön FI-re</b><div>' + kinds.map(function (k) { return '<button type="button" class="chip" data-act="psown" data-id="' + k + '" data-key="psown:' + k + '" aria-pressed="' + ((rules.fiOwn || []).indexOf(k) >= 0) + '">' + ET.CIRCUIT_TYPES[k].name + '</button>'; }).join('') + '</div></div>' : '') +
        (fresh.length ? H.selectR('Az új FI-k árama', 'room:ps:in', String(s.In), ET.TYPES.fi.fields.filter(function (f) { return f.key === 'In'; })[0].options.map(function (n) { return { v: String(n), t: n + ' A' }; })) : '') +
        (loose.length ? '<h3 class="bx-h">Beosztásra vár</h3>' + lines(loose, '?') : '') +
        P.groups.map(function (g) {
          var q = g.fi || { params: Object.assign({}, base.params, { poles: p.meta.supply === '3F' ? '4P' : '2P', In: s.In, rtype: g.b ? 'B' : base.params.rtype }) };
          return '<h3 class="bx-h ps-fi">FI ' + g.no + '<small>' + (g.fi ? 'már a szekrényben' : 'új') + ' · ' + fiText(p, q) + '</small></h3>' + (g.over ? '<p class="hs-alert warn issue">' + ui.ic('alert', 'sm') + '<span>' + (g.wired + g.list.length) + ' kör van alatta, a szabályod ' + rules.maxPerFi + '.</span></p>' : '') + (g.wired ? '<p class="note">' + g.wired + ' kör már be van kötve alá.</p>' : g.list.length ? '' : '<p class="note">Nincs alatta kör.</p>') + lines(g.list, g.key);
        }).join('') + (P.none.length ? '<h3 class="bx-h">FI nélkül</h3>' + lines(P.none, '-') : '') +
        (P.free && P.groups.length ? H.segR('Sorrend a szekrényben', 'room:ps:order', s.keep ? 'marad' : 'fi', [{ v: 'fi', t: 'FI, mögötte a körei' }, { v: 'marad', t: 'Marad a mostani' }]) : '') +
        '<p class="note">Alapból minden kört FI alá osztok; ha valamelyiknek nem kell, állítsd át. A vezetékeket a szekrényben utána te kötöd be.</p>',
      foot: '<div class="hs-foot">' + btn('psfillok', fresh.length ? 'Jóváhagyás, ' + fresh.length + ' új FI a szekrénybe' : busy ? 'Jóváhagyás' : P.known || !loose.length ? 'Nincs teendő' : 'Előbb add meg a számot', { main: true, off: !busy || !!loose.length || !dry.ok }) + '</div>'
    };
  }

  // ---- Műveletek ----
  function save() { ui.saveSettings(); ui.render(); }
  function click(act, el) {
    var s = ui.sheet(), res, rules = ui.settings().rules, id = el.getAttribute('data-id'), own;
    switch (act) {
      case 'psopen': H.leave(); ui.openSheet({ kind: 'steps' }); break;
      case 'psdraw': H.pickTool(HC.calc(ui.plan()).board ? 'dugalj' : 'eloszto'); break;
      case 'pspipe': H.pickTool('cso'); break;
      case 'psrings': ui.openSheet({ kind: 'rings', pick: {} }); break;
      case 'psbuild': H.leave(); ui.openSheet({ kind: 'fill', move: {} }); break; // a rajz sarkából
      case 'psfill': ui.openSheet({ kind: 'fill', move: {} }); break;
      case 'pslacks': s.lacks = true; ui.render(); break;
      case 'psgo': res = ET.fittingById(ui.plan().home, id); if (res) H.go({ room: res.room, fitting: id }); break;
      case 'pswires':
        if (!ui.commitOp(function (p) { res = ET.offerAll(p); return { ok: res.n > 0 }; }).ok) break;
        ui.toast(res.n + ' csőbe bekerültek a vezetékek.' + (res.over ? ' ' + res.over + ' csőben nem férnek el, ezeket a teendők közt látod.' : '') + (res.live ? ' A kapcsolók és lámpák kapcsolt szálait te add hozzá.' : '') + ' Visszavonható.', 8000); break;
      case 'psringsok':
        if (!ui.commitOp(function (p) { return res = ET.addCircuits(p, ET.circuitGroups(p), s.pick, ui.settings()); }).ok) break;
        ui.openSheet({ kind: 'steps' }); ui.toast((res.spd ? 'Túlfeszültség-levezető, ' : '') + (res.n ? res.n + ' új kör, ' : '') + res.fits + ' szerelvény kapott kört. Visszavonható.', 5000); break;
      case 'psmax': rules.fiSet = true; if (s.bad) delete s.bad['room:ps:max']; save(); break;
      case 'psown': own = (rules.fiOwn || []).slice(); if (own.indexOf(id) >= 0) own.splice(own.indexOf(id), 1); else own.push(id); rules.fiOwn = own; s.move = {}; save(); break;
      case 'psfillok':
        if (!ui.commitOp(function (p) { return res = ET.buildCabinet(p, planOf(p, s), ui.settings(), optionsOf(s)); }).ok) break;
        ui.openSheet({ kind: 'steps' }); ui.toast((res.n || res.spd ? (res.spd ? 'Túlfeszültség-levezető' + (res.n ? ' és ' : '') : '') + (res.n ? res.n + ' FI-relé' : '') + ' a szekrénybe került.' : 'A beosztás elmentve.') + (res.grew ? ' Az új szekrény: ' + res.grew + '.' : '') + ' Visszavonható.', 6000); break;
    }
  }
  function field(s, key, v) {
    if (!s) return; var rules = ui.settings().rules, k = key.split(':')[0], id = key.slice(k.length + 1), t = v.trim(), was; s.bad = {};
    if (k === 'ring') s.pick[id] = v;
    else if (k === 'fi') {
      if (v !== 'uj') s.move[id] = v; else { was = planOf(ui.plan(), s).groups.map(function (g) { return g.key; }); s.move[id] = 'uj'; planOf(ui.plan(), s).groups.some(function (g) { if (was.indexOf(g.key) >= 0) return false; s.move[id] = g.key; return true; }); }
    } else if (k === 'in') s.In = Number(v);
    else if (k === 'order') s.keep = v === 'marad';
    else if (k === 'max') { if (/^\d+$/.test(t) && Number(t) >= 1 && Number(t) <= 20) { rules.maxPerFi = Number(t); rules.fiSet = true; s.move = {}; ui.saveSettings(); } else if (t || ET.fiKnown(rules)) s.bad['room:ps:max'] = v; }
    ui.render();
  }

  root.HomePlan = { init: function (kit) { H = kit; ui = kit.ui; }, view: view, pill: pill, button: button, click: click, field: field };
})(window);
