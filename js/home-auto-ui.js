/* Lakástervező – az „Automatikus csövezés” lapja és halvány előnézete az alaprajzon. A számítás: js/home-auto.js, a rajz és a lapok: js/home-ui.js.
   Minden CSS-osztálya és művelete ha- (ha) kezdetű. A terv csak a Megrajzolás gombra változik, egy lépésben.

   opt: a legutóbbi választás, a böngészőben marad meg (et.auto): { ring: felújítás (js/home-ring.js), boxes: ott a dobozok 'szoba' | 'ag' | 'kor', trunk: az elosztótól 'kor' | 'szoba', pass: szobánként egy doboznál a szomszéd szoba a kapcsoló alatti dugaljnál átfúrva kap, fork: ott hány kötődoboz van a szobában: 'kulon': egy | 'doboz': az elágazásoknál is, addig egy cső | 'mind': minden dugalj fölött is, köztük a gerinc; line: a 'mind' kivételével a dugaljak csöve: 'lanc': fent, egyiktől a másikig | 'kulon': mindhez külön; star: csillagpontosan, az elosztóból körönként (js/home-star.js), különben szobánkénti kötődobozokkal; via: a dugaljak, light: a lámpák köre 'fal' | 'aljzat' | 'fodem', way: az aljzatban 'derek' | 'egyenes', csak csillagpontnál;
   spine, branch: a gerinc és a leágazás mérete, mm vagy null: a program választja a vezetékekhez (ET.autoHome); csillagpontnál a branch minden csőé, each: körönként külön gerinccső, shared: közös gerinc több szobának, link: a dobozok közti cső mérete, chain: a dugaljak felfűzve, lamp: 'fodem' | 'fal' }.
   join: ami egy úton megy, egy csőben, több kör vezetékével (Szilveszter, 2026-12-25), különben csillagpontnál körönként, felújításnál szobánként külön cső.
   off: a kihagyott szobák, wires: a körök, a vezetékek és a csőméretek is, redo: a meglévő csövek és dobozok helyett (ET.withoutPipes); ezek csak erre a megnyitásra szólnak. */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, opt = null, off = {}, wires = true, redo = false, last = { key: null };

  function esc(s) { return ui.esc(s); }
  function open() { var s = ui.sheet(); return !!s && s.kind === 'auto'; }
  // Az eredmény a mostani választással; addig nem számol újra, amíg a terv és a választás ugyanaz
  function calc(p) {
    var R = H.calc(p), rooms = ET.autoRooms(p.home), key = JSON.stringify([opt, off, wires, redo, under(), ui.settings().circuitDefaults, ui.settings().rules]), all, res, lay; if (last.R === R && last.key === key) return last;
    all = ET.autoHome(redo ? ET.withoutPipes(p) : p, { rooms: rooms.filter(function (r) { return !off[r.id]; }).map(function (r) { return r.id; }), star: opt.star || opt.ring, ring: opt.ring, boxes: opt.boxes, trunk: opt.trunk, via: opt.via, light: opt.light, way: opt.way, spine: opt.star || opt.ring ? opt.branch : opt.spine, branch: opt.branch, each: opt.each, shared: opt.shared, link: opt.link, chain: !opt.ring ? opt.chain : opt.fork === 'mind' ? 'doboz' : opt.line, fork: opt.fork === 'kulon' ? 'kulon' : 'doboz', join: opt.join, pass: opt.pass, lamp: opt.lamp, wires: wires, under: under(), door: door() }, ui.settings()); res = all.res;
    lay = ET.homeLayout(res.home.rooms, res.home.links); last = { R: R, key: key, rooms: rooms, all: all, res: res, lay: lay, fresh: res.spines.concat(res.branches) };
    last.work = ET.pipeWork(res.home, last.fresh, lay); last.tips = ET.routeSummary(res.home, last.fresh, lay, ui.settings().rules);
    last.shapes = (res.home.pipes || []).filter(function (c) { return last.fresh.indexOf(c.id) >= 0; }).map(function (c) { return { c: c, shape: ET.pipeShape(res.home, c, lay) }; });
    last.fits = res.boxes.concat(all.under).map(function (id) { var f = ET.fittingById(res.home, id), it = lay.rooms.filter(function (x) { return x.room.id === f.room; })[0]; return { f: f, p: ET.fittingPlace(it, f) }; }); return last;
  }

  function under() { return ui.settings().rules.underSwitch !== 'nem'; } // a Beállításokkal közös kapcsoló
  function door() { return Math.round((ui.settings().rules.doorSwitch || 0) * 10); } // mm, 0: kikapcsolva
  var WAYS = [{ v: 'fal', t: 'Falban' }, { v: 'aljzat', t: 'Aljzatban' }, { v: 'fodem', t: 'Födémben' }];
  function way(v, basic) { return WAYS.some(function (w) { return w.v === v; }) ? v : basic; }
  // Csillagpontnál mit feltételez a program a választott utakról
  function guess(below, r) {
    var on = [opt.light, opt.via], t = []; function any(v) { return on.indexOf(v) >= 0; }
    if (any('aljzat')) t.push('az aljzat még nyitott, a cső ott az ajtókon megy át, a megjelölt kádat, zuhanyt, WC-t kikerüli. Amelyik fürdőben még semmi nincs megjelölve (Építés, Tiltott), annak a padlójába nem megy, oda ' + (opt.light === 'fal' ? 'a falban, a mennyezet alatt' : 'a födémből') + ' jön.'); if (any('fodem') || opt.light === 'aljzat') t.push('a födémben vagy a mennyezet fölött van hely a csőnek.');
    if (any('fal')) t.push('a falban a cső ' + below + ' cm-rel a mennyezet alatt vagy a dugaljak magasságában fut, a szomszéd szobába átfúrva.' + (r.boxes.length ? ' Kötődoboz csak ott van, ahol legalább 3 m csövet spórol, körönként legfeljebb egy.' : '')); else t.push('a falban csak függőlegesen kell marni' + (opt.light === 'fodem' || opt.light === 'aljzat' ? ', és a kapcsolók fölött vízszintesen, a lámpa vonaláig. A kapcsoló csöve a lámpánál csatlakozik, ott van a kötés.' : '.'));
    if (opt.join) t.unshift('egy csőben több kör vezetéke is megy, az idegen kör a szerelvénydobozon csak áthalad, ezért mély szerelvénydoboz kell.'); return t.map(function (x, i) { return i ? x.charAt(0).toUpperCase() + x.slice(1) : x; }).join(' ');
  }

  function renew(below) {
    return 'a cső a falban fut, ' + below + ' cm-rel a mennyezet alatt, a sarkokon át és az ajtók fölött, a szomszéd szobába átfúrva. ' + (opt.boxes === 'szoba' ? 'Egy szobába egy cső megy, a szoba saját köreivel; a doboz a kapcsoló fölött van, ' + (opt.fork === 'kulon' ? 'onnan ágazik minden. ' : 'és ahol az egy falon futó csövek szétválnak, ott még egy. ') + (opt.pass ? 'A szomszéd szobába a kapcsoló alatti dugaljnál megy át a falon, ott fel a kapcsolóig, onnan a dobozig; ahol ez kerülő, ajtó van az útban, vagy nem férne el egy csőben, az elosztótól jön a cső. ' : '') + (opt.fork === 'mind' ? 'A cső fent végigfut, minden dugalj fölött külön kötődobozzal.' : opt.line === 'lanc' ? 'Egy dugaljtól a cső vissza felmegy, fent arrébb, majd le a következőhöz.' : opt.fork === 'doboz' ? 'Minden dugalj dobozból kap csövet.' : 'Minden dugaljhoz külön cső megy a szoba dobozából.') : opt.boxes === 'ag' ? 'A dobozok közt a szoba körei egy csőben mennek, a kapcsoló alatti dugalj a kapcsolótól kap csövet, a saját körű kiállás doboz nélkül.' : 'Kötődoboz csak ott van, ahol legalább 3 m csövet spórol, körönként legfeljebb egy.') + ' A lámpáig a fal és a lámpa közt a mennyezeten kell marni.';
  }

  // Újrahúzásnál a régi csövek az előnézet alatt nem látszanak
  function hides() { return open() && redo; }

  // A 3D kép előnézete: a kiegészített terv a köreivel, vagy null
  function preview() { var p = ui.plan(), k = open() && p && p.home ? calc(p) : null; if (!k || !k.all.any) return null; k.rings = k.rings || ET.homeCircuits(k.all.plan); return { plan: k.all.plan, R: k.rings }; }

  // ---- Előnézet ----
  function ghost(c, S) {
    var p = ui.plan(), k, P, z, lanes; if (!open() || !p || !p.home) return ''; k = calc(p); P = H.screenOf(c, S); lanes = H.lanesOf(k.shapes.map(function (q) { return { id: q.c.id, shape: q.shape }; }), P.X, P.Y).by; z = H.fitZoom(c);
    return '<g class="ha-ghost">' + k.shapes.map(function (q) { return H.pipeLines(q.shape, P.X, P.Y, false, q.c.size, lanes[q.c.id]); }).join('') + k.fits.map(function (q) { return H.fitSVG(q.f, Number(P.X(q.p.x)), Number(P.Y(q.p.y)), q.p.n, z, 0, 'ha-box'); }).join('') + '</g>';
  }

  // ---- A lap ----
  // Az eszközsávban: a Cső eszköznél, amíg nincs félkész cső
  function strip(t, laid) {
    return t === 'cso' && !laid && ET.autoRooms(ui.plan().home).length ? '<button type="button" class="ha-open" data-act="haopen" data-key="act:haopen" aria-label="Automatikus csövezés"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v9a3 3 0 003 3h4M4 9h9a3 3 0 013 3v1"/><path d="M17.500 14.500l1.100 2.600 2.600 1.100-2.600 1.100-1.100 2.600-1.100-2.600-2.600-1.100 2.600-1.100z"/></svg><span>Automatikus<i> csövezés</i></span></button>' : '';
  }
  function size(s, name, sub, act, key) {
    var mm = opt[key], full = 'room:ha:' + key, bad = s.bad && s.bad[full];
    return H.row(name, H.sizeSeg(act, full, mm, bad), { cls: 'hp-sizerow ha-size' + (mm === null && !wires ? ' need' : ''), sub: bad !== undefined ? H.SIZE_HELP : mm === null ? wires ? 'a program választja a vezetékekhez' : 'nincs választva, méret nélkül készül' : sub, warn: mm === null && !wires || bad !== undefined });
  }
  // Mennyi munka: „Marás a falban 71 m, a mennyezeten 13 m · 14 faláttörés”
  function workText(k) {
    function m(mm) { return Math.max(1, Math.round(mm / 1000)) + ' m'; }
    var w = k.work, cut = [w.fal ? 'a falban ' + m(w.fal) : '', w.men && !(opt.star && !opt.ring && opt.via !== 'fal' && opt.light !== 'fal') ? 'a mennyezeten ' + m(w.men) : ''].filter(Boolean);
    return '<span>' + [cut.length ? 'Marás ' + cut.join(', ') : '', w.holes ? w.holes + ' faláttörés' : ''].filter(Boolean).join(' · ') + '</span>' + (w.side > 1 ? '<span>Legfeljebb ' + w.side + ' cső egymás mellett</span>' : '');
  }
  function flag(level, text) { return '<p class="ha-flag ha-' + level + '">' + ui.ic(level === 'error' ? 'xc' : 'alert', 'sm') + '<span>' + text + '</span></p>'; }
  function view(p, s) {
    if (!p.home) return null; var k = calc(p), r = k.res, some = k.all.any, lack = r.notes.some(function (e) { return e.level === 'error'; }), on = k.rooms.some(function (x) { return !off[x.id]; }), lamps = ET.fittings(p.home).some(function (f) { return f.on === 'mennyezet'; }), below = String(ET.pipeBelow(p.home) / 10).replace('.', ',');
    return {
      head: H.head(wires ? 'Egész lakás elkészítése' : 'Automatikus csövezés', ''),
      body: H.segR('Munka', 'room:ha:ring', opt.ring ? 'fel' : 'uj', MODES, { sub: opt.ring ? 'csak falban, a mennyezet alatt körbe' : 'falban, aljzatban vagy födémben' }) + (opt.ring ? H.segR('Egy kötődoboz jut', 'room:ha:boxes', opt.boxes, BOXES, { sub: opt.boxes === 'szoba' ? 'a szobába egy cső megy, onnan ágazik minden' : opt.boxes === 'ag' ? 'minden lemenő cső fölé kerül' : 'csak ahol sok csövet spórol' }) : opt.star ? H.segR('Lámpák csöve', 'room:ha:light', opt.light, WAYS, { sub: opt.light === 'aljzat' ? 'a kapcsolóig az aljzatban, onnan a födémben' : 'az elosztótól a kapcsolókig és a lámpákig' }) + H.segR('Dugaljak csöve', 'room:ha:via', opt.via, WAYS, { sub: 'a kiállásoké is' }) + (opt.via === 'aljzat' || opt.light === 'aljzat' ? H.segR('Az aljzatban', 'room:ha:way', opt.way, [{ v: 'egyenes', t: 'Átlósan' }, { v: 'derek', t: 'Fal mentén' }], { sub: (opt.way === 'derek' ? '90 fokban, a falak mellett' : 'a szobán át, egyenesen') + '; a fürdő padlójába nem megy' }) : '') : '') +
        '<div class="ha-sum" role="status">' + (some ? '<b>' + ((opt.star || opt.ring) && !r.boxes.length ? '' : r.boxes.length + ' új kötődoboz · ') + k.fresh.length + ' cső · ' + (r.unsure ? 'legalább ' : '') + H.about(r.len) + '</b>' + (redo && (p.home.pipes || []).length ? '<span>A mostani ' + p.home.pipes.length + ' cső helyett; visszavonható</span>' : '') + '<span>' + (opt.star || opt.ring ? r.spines.length + ' cső indul az elosztóból' + (r.passes.length ? ', ' + r.passes.length + ' szoba a szomszédból kap' : '') : r.spines.length + ' gerinc, ' + r.branches.length + ' leágazás; a rajzon halványan látszik') + '</span>' + (k.fresh.length ? workText(k) : '') + (k.all.under.length ? '<span>' + k.all.under.length + ' új dugalj a kapcsolók alá</span>' : '') + (k.all.doors.length ? '<span>' + k.all.doors.length + ' kapcsoló az ajtótól ' + String(door() / 10).replace('.', ',') + ' cm-re kerül</span>' : '') + (r.paired ? '<span>' + r.paired + ' kapcsoló és lámpa kap betűjelet a párosításhoz</span>' : '') + ringText(k.all)
          : '<b>' + (!on ? 'Válassz legalább egy szobát' : lack ? 'Most nem készül cső' : 'Minden be van kötve') + '</b><span>' + (!on ? '' : lack ? 'Előbb az alábbiakat kell pótolni.' : 'Nincs mit megrajzolni.') + '</span>') + '</div>' +
        (r.over.length ? flag('error', r.over.length + ' csőben nem férnek el a vezetékek. Válassz nagyobb méretet' + (opt.star || opt.ring ? '.' : ', vagy külön csövet körönként.')) : '') + (r.tight.length ? flag('warn', r.tight.length + ' csőben csak szorosan férnek el a vezetékek.') : '') + (r.bare ? flag('warn', r.bare + ' csőnek nincs mérete, ott nem tudni, elférnek-e a vezetékek.') : '') +
        (r.notes.length ? '<div class="fit-list ha-notes">' + r.notes.map(function (e, i) { var go = e.room || e.tool, tag = go ? 'button' : 'div'; return '<' + tag + (go ? ' type="button" data-act="hago" data-i="' + i + '" data-key="hago:' + i + '"' : '') + ' class="op-row ' + e.level + '">' + ui.ic(e.level === 'error' ? 'xc' : 'alert', 'sm') + '<span class="tx"><span class="why">' + esc(e.text) + '</span></span>' + (go ? ui.ic('right', 'sm') : '') + '</' + tag + '>'; }).join('') + '</div>' : '') +
        (k.tips.length ? '<button type="button" class="ha-more" data-act="hatips" data-key="act:hatips" aria-expanded="' + !!s.tips + '"><span><b>Ajánlások a nyomvonalhoz</b><small>' + k.tips.length + ' megjegyzés, nem akadály</small></span>' + ui.ic('right', 'sm') + '</button>' + (s.tips ? '<div class="hp-tips">' + k.tips.map(function (t) { return '<p>' + esc(t.text) + '</p>'; }).join('') + '<p class="note">A határok a Beállításokban átírhatók vagy kikapcsolhatók.</p></div>' : '') : '') +
        ((p.home.pipes || []).length ? H.row('Meglévő csövek újrahúzása', '<button type="button" class="toggle ha-toggle" role="switch" data-act="haredo" data-key="act:haredo" aria-checked="' + redo + '" aria-label="Meglévő csövek újrahúzása"><i aria-hidden="true"></i></button>', { sub: redo ? 'a régi csövek és kötődobozok helyett, a kézzel rajzoltaké is' : 'a mostani ' + p.home.pipes.length + ' cső marad, csak a hiányzó készül' }) : '') +
        H.row('Dugalj minden kapcsoló alá', '<button type="button" class="toggle ha-toggle" role="switch" data-act="haunder" data-key="act:haunder" aria-checked="' + under() + '" aria-label="Dugalj minden kapcsoló alá"><i aria-hidden="true"></i></button>', { sub: under() ? 'ahol még nincs; fürdőbe nem tesz' : 'csak a berajzolt dugaljak' }) +
        H.row('Kapcsolók az ajtótól ' + String((door() || 300) / 10).replace('.', ',') + ' cm-re', '<button type="button" class="toggle ha-toggle" role="switch" data-act="hadoor" data-key="act:hadoor" aria-checked="' + !!door() + '" aria-label="Kapcsolók az ajtótól megadott távolságra"><i aria-hidden="true"></i></button>', { sub: door() ? 'az ajtó mellettiek, amelyekhez még nem megy cső' : 'mind ott marad, ahová tetted' }) +
        H.row('Körök, vezetékek, csőméretek is', '<button type="button" class="toggle ha-toggle" role="switch" data-act="hawires" data-key="act:hawires" aria-checked="' + wires + '" aria-label="Körök, vezetékek, csőméretek is"><i aria-hidden="true"></i></button>', { sub: wires ? 'a program számolja, utána átírható' : 'csak a dobozok és a csövek' }) +
        '<button type="button" class="ha-more" data-act="hamore" data-key="act:hamore" aria-expanded="' + !!s.more + '"><span><b>Beállítások</b><small>' + (opt.ring ? opt.boxes === 'kor' ? 'csőméret, szobák' : opt.boxes === 'szoba' ? (opt.pass ? 'átmenet a konnektoroknál' : 'mind az elosztótól') + ', ' + { kulon: 'egy doboz', doboz: 'doboz az elágazásnál', mind: 'dugaljanként doboz' }[opt.fork] : opt.join ? 'közös cső több körnek' : opt.trunk === 'szoba' ? 'az elosztótól szobánként egy cső' : 'az elosztótól körönként egy cső' : opt.star ? opt.join ? 'csillagpontos, közös cső több körnek' : 'csillagpontos, körönként egy cső' : (opt.shared ? 'közös gerinc' : 'szobánként külön gerinc') + ', ' + (opt.chain ? 'felfűzött dugaljak' : 'külön dugaljcsövek')) + (skipped() ? ', ' + skipped() + ' szoba kihagyva' : '') + '</small></span>' + ui.ic('right', 'sm') + '</button>' + (s.more ? '' +
        (opt.ring || opt.star ? H.segR('Ami egy úton megy', 'room:ha:join', opt.join ? 'kozos' : 'kulon', [{ v: 'kozos', t: 'Egy csőben' }, { v: 'kulon', t: 'Külön' }], { sub: opt.join ? 'több kör vezetéke is, a csőméret ehhez igazodik' : opt.ring && opt.boxes === 'szoba' ? 'minden szobába külön cső' : 'minden körnek külön cső' }) : '') +
        (opt.ring ? (opt.boxes === 'szoba' ? H.segR('Szomszéd szobába', 'room:ha:pass', opt.pass ? 'at' : 'nem', [{ v: 'at', t: 'Átfúrva' }, { v: 'nem', t: 'Külön' }], { sub: opt.pass ? 'a kapcsoló alatti dugaljnál át a falon' : 'minden szobába külön cső jön' }) + H.segR('Kötődoboz a szobában', 'room:ha:fork', opt.fork, [{ v: 'kulon', t: 'Egy' }, { v: 'doboz', t: 'Elágazásnál' }, { v: 'mind', t: 'Dugaljnál' }], { sub: { kulon: 'egy doboz, onnan mindenhez külön cső', doboz: 'egy cső az elágazásig, ott még egy doboz', mind: 'a gerinc fent végigmegy, minden dugalj fölött doboz, onnan le' }[opt.fork] }) + (opt.fork === 'mind' ? '' : H.segR('Dugaljak csöve', 'room:ha:line', opt.line, [{ v: 'kulon', t: 'Külön cső' }, { v: 'lanc', t: 'Sorban' }], { sub: opt.line === 'lanc' ? 'az egyiktől vissza fel, arrébb, majd le a következőhöz' : 'mindegyik dugalj saját csövet kap, dobozból' })) : opt.boxes === 'ag' && !opt.join ? H.segR('Az elosztótól a szobáig', 'room:ha:trunk', opt.trunk, [{ v: 'kor', t: 'Körönként' }, { v: 'szoba', t: 'Szobánként' }], { sub: opt.trunk === 'kor' ? 'minden kör külön csőben' : 'a szoba körei egy csőben' }) : '') + size(s, 'Cső', 'minden új cső', 'habranch', 'branch') :
        H.segR('Szerelés', 'room:ha:star', opt.star ? 'csillag' : 'doboz', [{ v: 'csillag', t: 'Csillagpont' }, { v: 'doboz', t: 'Dobozos' }], { sub: opt.star ? opt.join ? 'kötődoboz nélkül, szerelvénytől szerelvényig' : 'az elosztóból körönként egy cső' : 'szobánként egy gerinc és egy doboz' }) + (opt.star ? size(s, 'Cső', 'minden új cső', 'habranch', 'branch') :
        (k.rooms.length > 1 ? H.segR('Gerinc', 'room:ha:shared', opt.shared ? 'kozos' : 'kulon', [{ v: 'kulon', t: 'Külön' }, { v: 'kozos', t: 'Közös' }], { sub: opt.shared ? 'egy cső az első dobozig, onnan tovább' : 'szobánként az elosztótól' }) : '') +
        size(s, 'Gerinccső', opt.shared ? 'az elosztótól az első dobozig' : 'az elosztótól a dobozokig', 'haspine', 'spine') + (opt.shared && k.rooms.length > 1 ? size(s, 'Dobozok között', 'az egyik doboztól a másik szobáéig', 'halink', 'link') : '') + size(s, 'Leágazás', 'a doboztól a szerelvényekig', 'habranch', 'branch') +
        (opt.shared ? '' : H.segR('Egy szoba körei', 'room:ha:each', opt.each ? 'kulon' : 'kozos', [{ v: 'kozos', t: 'Közös cső' }, { v: 'kulon', t: 'Külön cső' }], { sub: 'a gerincen' })) +
        (k.rooms.some(function (x) { return ET.fittings(p.home).filter(function (f) { return f.kind === 'dugalj' && f.room === x.id; }).length > 1; }) ? H.segR('Dugaljak csöve', 'room:ha:chain', opt.chain ? 'lanc' : 'kulon', [{ v: 'kulon', t: 'Mind külön' }, { v: 'lanc', t: 'Felfűzve' }], { sub: opt.chain ? 'körönként, egyik a másik után' : 'a doboztól' }) : '') +
        (lamps ? H.segR('Lámpák csöve', 'room:ha:lamp', opt.lamp, [{ v: 'fodem', t: 'Födémben' }, { v: 'fal', t: 'Falban' }], { sub: opt.lamp === 'fal' ? 'csak a végén a födémben' : 'a dobozig a falban' }) : ''))) +
        '<div class="ha-rooms" role="group" aria-label="Szobák"><b>Szobák</b><div>' + k.rooms.map(function (x) { return '<button type="button" class="ha-room" data-act="haroom" data-id="' + esc(x.id) + '" data-key="haroom:' + esc(x.id) + '" aria-pressed="' + !off[x.id] + '">' + (off[x.id] ? '' : ui.ic('check', 'sm')) + '<span>' + esc(x.name) + '</span></button>'; }).join('') + '</div></div>' : '') +
        '<p class="note ha-guess"><b>Feltételezés:</b> ' + (opt.ring ? renew(below) : opt.star ? guess(below, r) : 'az új kötődoboz az elosztó felőli ajtó mellé kerül, ' + below + ' cm-rel a mennyezet alá.' + (r.loose ? ' Ahol ott nincs hely, a legközelebbi szabad falra.' : '') + (lamps && opt.lamp === 'fodem' ? ' A lámpák csöve a födémben fut.' : '')) + ' Utána minden húzható.' + (redo ? '' : ' A meglévő csövekhez nem nyúl.') + '</p>',
      foot: '<div class="hs-foot"><button type="button" class="btn primary' + (some ? '' : ' ha-no') + '" data-act="hadraw" data-key="act:hadraw">' + ui.ic('check', 'sm') + (redo ? ' Újrarajzolás' : ' Megrajzolás') + '</button></div>'
    };
  }

  function skipped() { return Object.keys(off).length; }
  // Ha már vannak csövek, és nem hiányzik egy sem, a gomb csak az újrahúzást jelentheti; különben a Megrajzolás nem csinálna semmit (Szilveszter, 2026-12-24)
  function again(p) { if (!p.home || !(p.home.pipes || []).length || calc(p).fresh.length) return false; redo = true; return calc(p).fresh.length > 0; }
  // Miért nem lehet most rajzolni
  function why(k) {
    var e = k.res.notes.filter(function (x) { return x.level === 'error'; })[0]; if (!k.rooms.some(function (x) { return !off[x.id]; })) return 'Válassz legalább egy szobát.';
    return e ? 'Most nem készül cső. ' + e.text : 'Minden be van kötve. Ha újra akarod húzni, kapcsold be a „Meglévő csövek újrahúzása” kapcsolót.';
  }
  // Ami a csöveken kívül készül
  function ringText(a) {
    var count = {}, old = ET.circuits(ui.plan()).map(function (c) { return c.dev.id; }); if (!wires) return '';
    ET.circuits(a.plan).forEach(function (c) { var k = c.dev.params.char + c.dev.params.In; if (old.indexOf(c.dev.id) < 0) count[k] = (count[k] || 0) + 1; });
    return '<span>' + (a.rings ? a.rings + ' új kör (' + Object.keys(count).map(function (k) { return count[k] + ' × ' + k; }).join(', ') + '), a kismegszakítók a szekrénybe kerülnek. ' : '') + (a.spd ? 'A hiányzó túlfeszültség-levezető is bekerül a szekrénybe. ' : '') + (a.joined ? a.joined + ' szerelvény kap kört. ' : '') + (a.filled ? a.filled + ' korábbi, üres csőbe is kerül vezeték. ' : '') + '</span>' + (a.grew ? '<span>A szekrény nagyobb lesz: ' + esc(a.grew) + '.</span>' : '');
  }
  var MODES = [{ v: 'uj', t: 'Új' }, { v: 'fel', t: 'Felújítás' }], BOXES = [{ v: 'szoba', t: 'Egy szobára' }, { v: 'ag', t: 'Egy ágra' }, { v: 'kor', t: 'Egy körre' }];
  function set(key, v) { opt[key] = v; ui.store.set('et.auto', Object.assign({ v: 7 }, opt)); ui.render(); }
  function sizeTo(key, v) { var s = ui.sheet(); if (s.bad) delete s.bad['room:ha:' + key]; set(key, v); }
  function draw() {
    var p = ui.plan(), k = calc(p), r = k.res, a = k.all, left = r.notes.filter(function (e) { return e.level === 'error'; }).length; if (!a.any) { ui.toast(why(k), 7000); return; }
    if (!ui.commitOp(function (p) { var q = ET.util.clone(a.plan); Object.keys(q).forEach(function (x) { p[x] = q[x]; }); return { ok: true }; }).ok) { ui.toast('A csöveket nem sikerült a tervbe tenni.', 7000); return; } off = {}; wires = true; redo = false; H.pickTool('select');
    var done = [k.fresh.length ? k.fresh.length + ' cső' : '', r.boxes.length ? r.boxes.length + ' kötődoboz' : '', a.under.length ? a.under.length + ' dugalj' : '', a.rings ? a.rings + ' kör' : ''].filter(Boolean);
    ui.toast((done.length ? done.slice(0, -1).join(', ') + (done.length > 1 ? ' és ' : '') + done[done.length - 1] + ' elkészült.' : 'A körök és a vezetékek elkészültek.') + ' Visszavonható.' + (left ? ' Ami kimaradt, pótlás után ugyanitt, a Cső eszköznél pótolható.' : ''), left ? 7000 : 4000);
  }
  function click(act, el) {
    var id = el.getAttribute('data-id'), v = Number(el.getAttribute('data-v')), e;
    if (act === 'haopen') { H.leave(); off = {}; wires = true; redo = false; redo = again(ui.plan()); ui.openSheet({ kind: 'auto' }); return; } if (!open()) return;
    switch (act) {
      case 'haroom': if (off[id]) delete off[id]; else off[id] = 1; ui.render(); break;
      case 'haspine': sizeTo('spine', opt.spine === v ? null : v); break;
      case 'halink': sizeTo('link', opt.link === v ? null : v); break;
      case 'habranch': sizeTo('branch', opt.branch === v ? null : v); break;
      case 'hatips': ui.sheet().tips = !ui.sheet().tips; ui.render(); break;
      case 'hamore': ui.sheet().more = !ui.sheet().more; ui.render(); break;
      case 'haredo': redo = !redo; off = {}; ui.render(); break;
      case 'haunder': ui.settings().rules.underSwitch = under() ? 'nem' : 'igen'; ui.saveSettings(); ui.render(); break;
      case 'hadoor': ui.settings().rules.doorSwitch = door() ? 0 : ET.DEFAULT_SETTINGS.rules.doorSwitch; ui.saveSettings(); ui.render(); break;
      case 'hawires': wires = !wires; ui.render(); break;
      case 'hago': e = calc(ui.plan()).res.notes[Number(el.getAttribute('data-i'))]; if (!e) break; if (e.pair) root.HomePair.start(); else if (e.tool) H.pickTool(e.tool); else H.go(e); break;
      case 'hadraw': draw(); break;
    }
  }
  function field(s, key, v) {
    if (!open()) return; if (key === 'each') { set('each', v === 'kulon'); return; } if (key === 'shared') { set('shared', v === 'kozos'); return; } if (key === 'chain') { set('chain', v === 'lanc'); return; } if (key === 'line' || key === 'fork') { set(key, v); return; } if (key === 'pass') { set('pass', v === 'at'); return; } if (key === 'join') { set('join', v === 'kozos'); return; } if (key === 'lamp' || key === 'via' || key === 'light' || key === 'way') { set(key, v); return; } if (key === 'ring') { set('ring', v === 'fel'); return; } if (key === 'boxes' || key === 'trunk') { set(key, v); return; } if (key === 'star') { set('star', v === 'csillag'); return; }
    var mm = H.readSize(v); if (mm === undefined) { s.bad = s.bad || {}; s.bad['room:ha:' + key] = v; ui.render(); return; } if (mm === null && ET.PIPE_SIZES.indexOf(opt[key]) >= 0) { if (s.bad) delete s.bad['room:ha:' + key]; ui.render(); return; } sizeTo(key, mm); // az üres saját mező a gombbal választott méretet nem törli
  }

  root.HomeAuto = {
    init: function (kit) { H = kit; ui = kit.ui; var o = ui.store.get('et.auto') || {}; if (!(o.v >= 4)) o.via = null; if (!(o.v >= 5)) { o.ring = true; o.boxes = 'szoba'; } if (!(o.v >= 6) && o.line !== 'doboz') o.line = 'kulon'; // a 6. változat óta minden dugaljhoz külön cső megy a dobozból (Szilveszter, 2026-12-27); az 5. változat óta Szilveszter alapterve az alap: szobánként egy cső és egy doboz; a 4. változat óta a lámpák és a dugaljak útja külön választható
      if (!(o.v >= 2)) o.spine = o.link = o.branch = null; opt = { ring: o.ring === true, boxes: o.boxes === 'kor' || o.boxes === 'ag' ? o.boxes : 'szoba', trunk: o.trunk === 'szoba' ? 'szoba' : 'kor', star: o.star !== false, via: way(o.via, 'aljzat'), light: way(o.light, 'fodem'), way: o.way === 'derek' && o.v >= 7 ? 'derek' : 'egyenes', // a 7. változat óta az aljzatban átlósan is mehet a cső (Szilveszter, 2026-12-28); a 2. változat óta a program választ méretet, a korábbi választás nem ragad benne
      spine: ET.pipeSizeOf(o.spine), branch: ET.pipeSizeOf(o.branch), each: o.each === true, shared: o.shared === true, link: ET.pipeSizeOf(o.link), join: o.join !== false, chain: o.chain === true, pass: o.pass !== false, fork: o.fork === 'doboz' || o.fork === 'mind' ? o.fork : o.line === 'doboz' ? 'mind' : 'kulon', line: o.line === 'lanc' ? 'lanc' : 'kulon', lamp: o.lamp === 'fal' ? 'fal' : 'fodem' }; },
    view: view, ghost: ghost, hides: hides, preview: preview, strip: strip, click: click, field: field
  };
})(window);
