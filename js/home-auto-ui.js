/* Lakástervező – az „Automatikus csövezés” lapja és halvány előnézete az alaprajzon. A számítás: js/home-auto.js, a rajz és a lapok: js/home-ui.js.
   Minden CSS-osztálya és művelete ha- (ha) kezdetű. A terv csak a Megrajzolás gombra változik, egy lépésben.

   opt: a legutóbbi választás, a böngészőben marad meg (et.auto): { via: a dugaljak, light: a lámpák és a kapcsolók csöve 'fal' | 'aljzat' | 'fodem' (Szilveszter, 2026-12-28: ez legyen az első, amit az indítás előtt választani lehet). Ha a dugaljaké 'fal', a cső a mennyezet alatt fut, kötődobozokkal (ring(), js/home-ring.js), különben az elosztóból induló csövek szerelvénytől szerelvényig mennek (js/home-star.js);
   way: az aljzatban 'derek' | 'egyenes'; fork: hány kötődoboz van egy szobában: 'mind': minden kapcsoló és dugalj fölött, a sor utolsóját kivéve | 'doboz': csak ahol sok csövet spórol | 'kulon': egy; line: egy doboznál a dugaljak csöve: 'lanc': fent, egyiktől a másikig | 'kulon': mindhez külön; pass: a szomszéd szoba a kapcsoló alatti dugaljnál átfúrva kap; star: false: a régi, szobánként egy gerinc és egy doboz;
   spine, branch: a gerinc és a leágazás mérete, mm vagy null: a program választja a vezetékekhez (ET.autoHome); csillagpontnál a branch minden csőé, each: körönként külön gerinccső, shared: közös gerinc több szobának, link: a dobozok közti cső mérete, chain: a dugaljak felfűzve, lamp: 'fodem' | 'fal' }.
   join: ami egy úton megy, egy csőben, több kör vezetékével (Szilveszter, 2026-12-25), különben csillagpontnál körönként, felújításnál szobánként külön cső.
   off: a kihagyott szobák, wires: a körök, a vezetékek és a csőméretek is, redo: a meglévő csövek és dobozok helyett (ET.withoutPipes); ezek csak erre a megnyitásra szólnak. count: { szoba: hány doboz } külön megadva, az újratöltésig. */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, opt = null, off = {}, count = {}, wires = true, redo = false, last = { key: null };

  function ring() { return opt.star && opt.via === 'fal'; } // falban, kötődobozokkal
  function esc(s) { return ui.esc(s); }
  function open() { var s = ui.sheet(); return !!s && s.kind === 'auto'; }
  // Az eredmény a mostani választással; addig nem számol újra, amíg a terv és a választás ugyanaz
  function calc(p) {
    var R = H.calc(p), rooms = ET.autoRooms(p.home), key = JSON.stringify([opt, off, count, wires, redo, under(), ui.settings().circuitDefaults, ui.settings().rules]), all, res, lay; if (last.R === R && last.key === key) return last;
    all = (opt.optimize && !redo ? ET.optimizeHome : ET.autoHome)(redo ? ET.withoutPipes(p) : p, { below: opt.optimize ? upperBelow(p) : undefined, rooms: rooms.filter(function (r) { return !off[r.id]; }).map(function (r) { return r.id; }), star: opt.star, ring: ring(), boxes: 'szoba', count: count, via: opt.via, light: opt.light, way: opt.way, spine: opt.star ? opt.branch : opt.spine, branch: opt.branch, each: opt.each, shared: opt.shared, link: opt.link, chain: !ring() ? opt.chain : opt.fork === 'mind' ? 'doboz' : opt.line, fork: opt.fork === 'kulon' ? 'kulon' : 'doboz', join: opt.join, pass: opt.pass, lamp: opt.lamp, wires: wires, under: under(), door: door() }, ui.settings()); res = all.res;
    lay = ET.homeLayout(res.home.rooms, res.home.links); last = { R: R, key: key, rooms: rooms, all: all, res: res, lay: lay, fresh: all.optimization && all.optimization.blocked ? [] : res.spines.concat(res.branches) };
    last.work = ET.pipeWork(res.home, last.fresh, lay); last.tips = ET.routeSummary(res.home, last.fresh, lay, ui.settings().rules);
    last.shapes = (res.home.pipes || []).filter(function (c) { return last.fresh.indexOf(c.id) >= 0; }).map(function (c) { return { c: c, shape: ET.pipeShape(res.home, c, lay) }; });
    last.fits = (all.optimization && all.optimization.blocked ? [] : res.boxes.concat(all.under)).map(function (id) { var f = ET.fittingById(res.home, id), it = lay.rooms.filter(function (x) { return x.room.id === f.room; })[0]; return { f: f, p: ET.fittingPlace(it, f) }; }); return last;
  }

  function upperBelow(p) { return opt.below || ([400,500,600].indexOf(p.home.below)>=0 ? p.home.below : 500); }
  function under() { return ui.settings().rules.underSwitch !== 'nem'; } // a Beállításokkal közös kapcsoló
  function door() { return Math.round((ui.settings().rules.doorSwitch || 0) * 10); } // mm, 0: kikapcsolva
  var WAYS = [{ v: 'fal', t: 'Falban' }, { v: 'aljzat', t: 'Aljzatban' }, { v: 'fodem', t: 'Födémben' }];
  function way(v, basic) { return WAYS.some(function (w) { return w.v === v; }) ? v : basic; }
  // Csillagpontnál mit feltételez a program a választott utakról
  function guess(below, r) {
    var on = [opt.light, opt.via], t = []; function any(v) { return on.indexOf(v) >= 0; }
    if (any('aljzat')) t.push('az aljzat még nyitott, a cső ott az ajtókon megy át, a megjelölt kádat, zuhanyt, WC-t kikerüli. Amelyik fürdőben még semmi nincs megjelölve (Építés, Tiltott), annak a padlójába nem megy, oda ' + (opt.light === 'fal' ? 'a falban, a mennyezet alatt' : 'a födémből') + ' jön.'); if (any('fodem') || opt.light === 'aljzat') t.push('a födémben vagy a mennyezet fölött van hely a csőnek.');
    if (any('fal')) t.push('a falban a cső ' + below + ' cm-rel a mennyezet alatt vagy a dugaljak magasságában fut, a szomszéd szobába átfúrva.' ); else t.push('a falban csak függőlegesen kell marni' + (opt.light === 'fodem' || opt.light === 'aljzat' ? ', és a kapcsolók fölött vízszintesen, a lámpa vonaláig. A kapcsoló csöve a lámpánál csatlakozik, ott van a kötés.' : '.'));
    if (opt.join) t.unshift('egy csőben több kör vezetéke is megy, az idegen kör a szerelvénydobozon csak áthalad, ezért mély szerelvénydoboz kell.'); return t.map(function (x, i) { return i ? x.charAt(0).toUpperCase() + x.slice(1) : x; }).join(' ');
  }

  function renew(below) {
    return 'a dugaljak csöve a falban fut, ' + below + ' cm-rel a mennyezet alatt, a sarkokon át és az ajtók fölött, a szomszéd szobába átfúrva. A kötődoboz mindig egy kapcsoló vagy egy dugalj fölött van. ' + { mind: 'A cső dobozról dobozra megy, a sor utolsó dugalja az előző dobozból kap.', doboz: 'Új doboz csak ott van, ahol legalább 1 m csövet spórol.', kulon: opt.line === 'lanc' ? 'Egy dugaljtól a cső vissza felmegy, fent arrébb, majd le a következőhöz.' : 'Egy szobában egy doboz van, onnan mindenhez külön cső megy.' }[opt.fork] +
      (opt.light === 'fal' ? (opt.pass ? ' A szomszéd szobába a kapcsoló alatti dugaljnál megy át a falon, ahol az rövidebb, és elfér egy csőben.' : '') + ' A lámpáig a fal és a lámpa közt a mennyezeten kell marni.' : ' A lámpák és a kapcsolók csöve ' + (opt.light === 'fodem' ? 'a födémben megy' : 'a kapcsolóig az aljzatban, onnan a födémben megy') + ', a kötés a lámpánál van.');
  }

  // ---- Kötődobozok szobánként ----
  // [{ id, name, n: ennyi doboz van, max: ennyi helyre kerülhet }]: ahová most új doboz kerül
  function perRoom(k) {
    var home = k.res.home, fresh = k.res.boxes; if (!ring()) return [];
    return k.rooms.map(function (x) {
      var l = ET.fittings(home).filter(function (f) { return f.room === x.id && f.on === 'fal'; }), at = [], n = l.filter(function (f) { return f.kind === 'doboz'; }).length;
      l.forEach(function (f) { if ((f.kind === 'dugalj' || opt.light === 'fal' && ET.isSwitch(f)) && !at.some(function (q) { return q.wall === f.wall && Math.abs(q.at - f.at) < 150; })) at.push(f); });
      return { id: x.id, name: x.name, n: n, max: Math.max(n, at.length), on: l.some(function (f) { return fresh.indexOf(f.id) >= 0; }) };
    }).filter(function (x) { return x.on; });
  }
  function perView(k, s) {
    var l = perRoom(k); if (!l.length) return '';
    return '<button type="button" class="ha-more" data-act="haper" data-key="act:haper" aria-expanded="' + !!s.per + '"><span><b>Dobozok száma szobánként</b><small>' + esc(l.map(function (x) { return x.name + ': ' + x.n; }).join(', ')) + '</small></span>' + ui.ic('right', 'sm') + '</button>' + (s.per ? '<div class="ha-per">' + l.map(function (x) {
      function b(v, t, off) { return '<button type="button" data-act="hacount" data-id="' + esc(x.id) + '" data-v="' + v + '" data-key="hacount:' + esc(x.id) + ':' + t + '" aria-label="' + esc(x.name) + ': ' + (t === '+' ? 'eggyel több' : 'eggyel kevesebb') + ' doboz"' + (off ? ' disabled' : '') + '>' + t + '</button>'; }
      return H.row(x.name, '<div class="ha-step">' + b(x.n - 1, '−', x.n < 2) + '<output>' + x.n + '</output>' + b(x.n + 1, '+', x.n >= x.max || count[x.id] > x.n) + '</div>', { sub: count[x.id] ? 'te állítottad' : '' });
    }).join('') + '</div>' : '');
  }

  // Újrahúzásnál a régi csövek és kötődobozok az előnézet alatt nem látszanak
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
    var w = k.work, cut = [w.fal ? 'a falban ' + m(w.fal) : '', w.men && !(opt.star && opt.light !== 'fal') ? 'a mennyezeten ' + m(w.men) : ''].filter(Boolean);
    return '<span>' + [cut.length ? 'Marás ' + cut.join(', ') : '', w.holes ? w.holes + ' faláttörés' : ''].filter(Boolean).join(' · ') + '</span>' + (w.side > 1 ? '<span>Legfeljebb ' + w.side + ' cső egymás mellett</span>' : '');
  }
  function flag(level, text) { return '<p class="ha-flag ha-' + level + '">' + ui.ic(level === 'error' ? 'xc' : 'alert', 'sm') + '<span>' + text + '</span></p>'; }
  function noteList(list, level) {
    return list.some(function (e) { return e.level === level; }) ? '<div class="fit-list ha-notes">' + list.map(function (e, i) { if (e.level !== level) return ''; var go = e.room || e.tool, tag = go ? 'button' : 'div'; return '<' + tag + (go ? ' type="button" data-act="hago" data-i="' + i + '" data-key="hago:' + i + '"' : '') + ' class="op-row ' + e.level + '">' + ui.ic(e.level === 'error' ? 'xc' : 'alert', 'sm') + '<span class="tx"><span class="why">' + esc(e.text) + '</span></span>' + (go ? ui.ic('right', 'sm') : '') + '</' + tag + '>'; }).join('') + '</div>' : '';
  }
  function view(p, s) {
    if (!p.home) return null; var k = calc(p), r = k.res, warns = r.notes.filter(function (e) { return e.level !== 'error'; }).length, some = k.all.any, lack = r.notes.some(function (e) { return e.level === 'error'; }), on = k.rooms.some(function (x) { return !off[x.id]; }), lamps = ET.fittings(p.home).some(function (f) { return f.on === 'mennyezet'; }), below = String((opt.optimize ? upperBelow(p) : ET.pipeBelow(p.home)) / 10).replace('.', ',');
    return {
      head: H.head(wires ? 'Egész lakás elkészítése' : 'Automatikus csövezés', ''),
      // Elöl csak az út és a dobozok (Szilveszter, 2026-12-28: „túl komplikált”), minden más a Részletekben
      body: H.row('Kivitelezésoptimalizálás (próba)', '<button type="button" class="toggle ha-toggle" role="switch" data-act="haoptimize" data-key="act:haoptimize" aria-checked="' + !!opt.optimize + '" aria-label="Kivitelezésoptimalizálás"><i aria-hidden="true"></i></button>', { sub: 'Minimális marás, doboz, kötés; meglévő terv megőrzése' }) +
        (k.all.optimization ? '<div class="ha-sum"><b>' + esc(k.all.optimization.selected || 'Nincs elfogadható változat') + '</b>' + (k.all.optimization.blocked ? '' : '<span>' + k.all.res.spines.length + ' cső az elosztóból · ' + H.about(k.all.res.len) + ' cső · ' + k.all.res.boxes.length + ' új doboz</span>') + (k.all.res.physicalTrunk ? '<span>Közös fizikai csőszakaszok a táblázat szerinti méretben; csak valódi elágazásnál új doboz.</span>' : '') + '<details><summary>Változatok összehasonlítása</summary>' + k.all.optimization.alternatives.map(function(c) { var m=c.metrics; return '<span>' + esc(c.name) + ': ' + (c.errors.length ? 'kizárva – ' + esc(c.errors[0]) : c.score.toFixed(2) + ' pont') + ' · ' + H.about(m.chase) + ' marás · ' + m.boxes + ' doboz · ' + m.splices + ' kötés · ' + H.about(m.pipe) + ' cső · ' + H.about(m.parallel) + ' párhuzamos többlet</span>'; }).join('') + '</details><span>Nem igazolt villamos méretezés; csak tervezési javaslat.</span></div>' : '') +
        (opt.optimize ? '<div class="ha-upper">' + H.segR('Nyomvonal a mennyezettől', 'room:ha:below', String(upperBelow(p)), [{v:'400',t:'40 cm'},{v:'500',t:'50 cm'},{v:'600',t:'60 cm'}], {sub:'Falban, felül; nyílásnál helyi felső kerülő. Már megrajzolt csőnél előbb vond vissza a rajzolást.'}) + '</div><div class="ha-sum"><b>Szobánként külön világítás és dugalj</b><span>A kiállások külön körön; közös cső csak külön erekkel.</span></div>' : '') +
        (opt.optimize && k.all.optimization && !k.all.optimization.blocked ? '<div class="ha-sum"><b>' + ET.homeCircuits(k.all.plan).list.filter(function(c){return c.fits.length;}).length + ' külön áramkör</b><span>' + esc(ET.homeCircuits(k.all.plan).list.filter(function(c){return c.fits.length;}).map(function(c){return c.no + '. ' + c.name;}).join(' · ')) + '</span></div>' : '') +
        (opt.star && !opt.optimize ? H.segR('Dugaljak csöve', 'room:ha:via', opt.via, WAYS) + H.segR('Lámpák csöve', 'room:ha:light', opt.light, WAYS) +
        (ring() ? H.segR('Kötődoboz egy szobában', 'room:ha:fork', opt.fork, [{ v: 'mind', t: 'Dugaljnál' }, { v: 'doboz', t: 'Kevesebb' }, { v: 'kulon', t: 'Egy' }]) : '') : '') +
        ((p.home.pipes || []).length ? H.row('Meglévő csövek újrahúzása', '<button type="button" class="toggle ha-toggle" role="switch" data-act="haredo" data-key="act:haredo" aria-checked="' + redo + '" aria-label="Meglévő csövek újrahúzása"><i aria-hidden="true"></i></button>', { sub: redo ? 'a régi csövek és kötődobozok helyett, a kézzel rajzoltaké is' : 'a mostani ' + p.home.pipes.length + ' cső marad, csak a hiányzó készül' }) : '') +
        '<div class="ha-sum" role="status">' + (some ? '<b>' + (opt.star && !r.boxes.length ? '' : r.boxes.length + ' új kötődoboz · ') + k.fresh.length + ' cső · ' + (r.unsure ? 'legalább ' : '') + H.about(r.len) + '</b><span>Halvány előnézet, a terv csak a gombra változik.</span>'
          : '<b>' + (!on ? 'Válassz legalább egy szobát' : lack ? 'Most nem készül cső' : 'Minden be van kötve') + '</b><span>' + (!on ? '' : lack ? 'Előbb az alábbiakat kell pótolni.' : 'Nincs mit megrajzolni.') + '</span>') + '</div>' +
        (r.over.length ? flag('error', r.over.length + ' csőben nem férnek el a vezetékek. Válassz nagyobb méretet' + (opt.star ? '.' : ', vagy külön csövet körönként.')) : '') + noteList(r.notes, 'error') +
        '<button type="button" class="ha-more" data-act="hamore" data-key="act:hamore" aria-expanded="' + !!s.more + '"><span><b>Részletek</b><small>' + ([warns && warns + ' megjegyzés', skipped() && skipped() + ' szoba kihagyva'].filter(Boolean).join(', ') || 'nem kötelező megnyitni') + '</small></span>' + ui.ic('right', 'sm') + '</button>' + (s.more ? '<div class="ha-det">' +
        (some ? '<div class="ha-sum">' + (redo && (p.home.pipes || []).length ? '<span>A mostani ' + p.home.pipes.length + ' cső helyett; visszavonható</span>' : '') + '<span>' + (opt.star ? r.spines.length + ' cső indul az elosztóból' + (r.passes.length ? ', ' + r.passes.length + ' szoba a szomszédból kap' : '') : r.spines.length + ' gerinc, ' + r.branches.length + ' leágazás; a rajzon halványan látszik') + '</span>' + (k.fresh.length ? workText(k) : '') + (k.all.under.length ? '<span>' + k.all.under.length + ' új dugalj a kapcsolók alá</span>' : '') + (k.all.doors.length ? '<span>' + k.all.doors.length + ' kapcsoló az ajtótól ' + String(door() / 10).replace('.', ',') + ' cm-re kerül</span>' : '') + (r.paired ? '<span>' + r.paired + ' kapcsoló és lámpa kap betűjelet a párosításhoz</span>' : '') + ringText(k.all) + '</div>' : '') + (r.tight.length ? flag('warn', r.tight.length + ' csőben csak szorosan férnek el a vezetékek.') : '') + (r.bare ? flag('warn', r.bare + ' csőnek nincs mérete, ott nem tudni, elférnek-e a vezetékek.') : '') + noteList(r.notes, 'warn') +
        perView(k, s) + (opt.star ? (opt.via === 'aljzat' || opt.light === 'aljzat' ? H.segR('Az aljzatban', 'room:ha:way', opt.way, [{ v: 'egyenes', t: 'Átlósan' }, { v: 'derek', t: 'Fal mentén' }], { sub: (opt.way === 'derek' ? '90 fokban, a falak mellett' : 'a szobán át, egyenesen') + '; a megjelölt vizes helyeket kikerüli' }) : '') : '') +
        H.row('Dugalj minden kapcsoló alá', '<button type="button" class="toggle ha-toggle" role="switch" data-act="haunder" data-key="act:haunder" aria-checked="' + under() + '" aria-label="Dugalj minden kapcsoló alá"><i aria-hidden="true"></i></button>', { sub: under() ? 'ahol még nincs; fürdőbe nem tesz' : 'csak a berajzolt dugaljak' }) +
        H.row('Kapcsolók az ajtótól ' + String((door() || 300) / 10).replace('.', ',') + ' cm-re', '<button type="button" class="toggle ha-toggle" role="switch" data-act="hadoor" data-key="act:hadoor" aria-checked="' + !!door() + '" aria-label="Kapcsolók az ajtótól megadott távolságra"><i aria-hidden="true"></i></button>', { sub: door() ? 'az ajtó mellettiek, amelyekhez még nem megy cső' : 'mind ott marad, ahová tetted' }) +
        H.row('Körök, vezetékek, csőméretek is', '<button type="button" class="toggle ha-toggle" role="switch" data-act="hawires" data-key="act:hawires" aria-checked="' + wires + '" aria-label="Körök, vezetékek, csőméretek is"><i aria-hidden="true"></i></button>', { sub: wires ? 'a program számolja, utána átírható' : 'csak a dobozok és a csövek' }) +
        (opt.star ? H.segR('Ami egy úton megy', 'room:ha:join', opt.join ? 'kozos' : 'kulon', [{ v: 'kozos', t: 'Egy csőben' }, { v: 'kulon', t: 'Külön' }], { sub: opt.join ? 'több kör vezetéke is, a csőméret ehhez igazodik' : ring() ? 'minden szobába külön cső' : 'minden körnek külön cső' }) : '') +
        (ring() && opt.light === 'fal' ? H.segR('Szomszéd szobába', 'room:ha:pass', opt.pass ? 'at' : 'nem', [{ v: 'at', t: 'Átfúrva' }, { v: 'nem', t: 'Külön' }], { sub: opt.pass ? 'a kapcsoló alatti dugaljnál át a falon' : 'a dobozok közt vagy az elosztótól' }) : '') +
        (ring() && opt.fork === 'kulon' ? H.segR('Dugaljak sorrendje', 'room:ha:line', opt.line, [{ v: 'kulon', t: 'Külön cső' }, { v: 'lanc', t: 'Sorban' }], { sub: opt.line === 'lanc' ? 'az egyiktől vissza fel, arrébb, majd le a következőhöz' : 'mindegyik dugalj saját csövet kap, dobozból' }) : '') +
        H.segR('Szerelés', 'room:ha:star', opt.star ? 'csillag' : 'doboz', [{ v: 'csillag', t: 'Választott út' }, { v: 'doboz', t: 'Régi dobozos' }], { sub: opt.star ? 'ahogy fent beállítottad' : 'szobánként egy gerinc és egy doboz' }) + (opt.star ? size(s, 'Cső', 'minden új cső', 'habranch', 'branch') :
        (k.rooms.length > 1 ? H.segR('Gerinc', 'room:ha:shared', opt.shared ? 'kozos' : 'kulon', [{ v: 'kulon', t: 'Külön' }, { v: 'kozos', t: 'Közös' }], { sub: opt.shared ? 'egy cső az első dobozig, onnan tovább' : 'szobánként az elosztótól' }) : '') +
        size(s, 'Gerinccső', opt.shared ? 'az elosztótól az első dobozig' : 'az elosztótól a dobozokig', 'haspine', 'spine') + (opt.shared && k.rooms.length > 1 ? size(s, 'Dobozok között', 'az egyik doboztól a másik szobáéig', 'halink', 'link') : '') + size(s, 'Leágazás', 'a doboztól a szerelvényekig', 'habranch', 'branch') +
        (opt.shared ? '' : H.segR('Egy szoba körei', 'room:ha:each', opt.each ? 'kulon' : 'kozos', [{ v: 'kozos', t: 'Közös cső' }, { v: 'kulon', t: 'Külön cső' }], { sub: 'a gerincen' })) +
        (k.rooms.some(function (x) { return ET.fittings(p.home).filter(function (f) { return f.kind === 'dugalj' && f.room === x.id; }).length > 1; }) ? H.segR('Dugaljak csöve', 'room:ha:chain', opt.chain ? 'lanc' : 'kulon', [{ v: 'kulon', t: 'Mind külön' }, { v: 'lanc', t: 'Felfűzve' }], { sub: opt.chain ? 'körönként, egyik a másik után' : 'a doboztól' }) : '') +
        (lamps ? H.segR('Lámpák csöve', 'room:ha:lamp', opt.lamp, [{ v: 'fodem', t: 'Födémben' }, { v: 'fal', t: 'Falban' }], { sub: opt.lamp === 'fal' ? 'csak a végén a födémben' : 'a dobozig a falban' }) : '')) +
        '<div class="ha-rooms" role="group" aria-label="Szobák"><b>Szobák</b><div>' + k.rooms.map(function (x) { return '<button type="button" class="ha-room" data-act="haroom" data-id="' + esc(x.id) + '" data-key="haroom:' + esc(x.id) + '" aria-pressed="' + !off[x.id] + '">' + (off[x.id] ? '' : ui.ic('check', 'sm')) + '<span>' + esc(x.name) + '</span></button>'; }).join('') + '</div></div>' +
        (k.tips.length ? '<button type="button" class="ha-more" data-act="hatips" data-key="act:hatips" aria-expanded="' + !!s.tips + '"><span><b>Ajánlások a nyomvonalhoz</b><small>' + k.tips.length + ' megjegyzés, nem akadály</small></span>' + ui.ic('right', 'sm') + '</button>' + (s.tips ? '<div class="hp-tips">' + k.tips.map(function (t) { return '<p>' + esc(t.text) + '</p>'; }).join('') + '<p class="note">A határok a Beállításokban átírhatók vagy kikapcsolhatók.</p></div>' : '') : '') +
        '<p class="note ha-guess"><b>Feltételezés:</b> ' + (ring() ? renew(below) : opt.star ? guess(below, r) : 'az új kötődoboz az elosztó felőli ajtó mellé kerül, ' + below + ' cm-rel a mennyezet alá.' + (r.loose ? ' Ahol ott nincs hely, a legközelebbi szabad falra.' : '') + (lamps && opt.lamp === 'fodem' ? ' A lámpák csöve a födémben fut.' : '')) + ' Utána minden húzható.' + (redo ? '' : ' A meglévő csövekhez nem nyúl.') + '</p>' + '</div>' : ''),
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
  function set(key, v) { opt[key] = v; ui.store.set('et.auto', Object.assign({ v: 8 }, opt)); ui.render(); }
  function sizeTo(key, v) { var s = ui.sheet(); if (s.bad) delete s.bad['room:ha:' + key]; set(key, v); }
  function draw() {
    var p = ui.plan(), k = calc(p), r = k.res, a = k.all, left = r.notes.filter(function (e) { return e.level === 'error'; }).length; if (!a.any) { ui.toast(why(k), 7000); return; }
    if (!ui.commitOp(function (p) { var q = ET.util.clone(a.plan); Object.keys(q).forEach(function (x) { p[x] = q[x]; }); return { ok: true }; }).ok) { ui.toast('A csöveket nem sikerült a tervbe tenni.', 7000); return; } off = {}; wires = true; redo = false; H.pickTool('select');
    var done = [k.fresh.length ? k.fresh.length + ' cső' : '', r.boxes.length ? r.boxes.length + ' kötődoboz' : '', a.under.length ? a.under.length + ' dugalj' : '', a.rings ? a.rings + ' kör' : ''].filter(Boolean);
    ui.toast((done.length ? done.slice(0, -1).join(', ') + (done.length > 1 ? ' és ' : '') + done[done.length - 1] + ' elkészült.' : 'A körök és a vezetékek elkészültek.') + ' Visszavonható.' + (left ? ' Ami kimaradt, pótlás után ugyanitt, a Cső eszköznél pótolható.' : ''), left ? 7000 : 4000);
  }
  function click(act, el) {
    var id = el.getAttribute('data-id'), v = Number(el.getAttribute('data-v')), e;
    if (act === 'haopen') { H.leave(); off = {}; wires = true; redo = false; redo = !opt.optimize && again(ui.plan()); ui.openSheet({ kind: 'auto' }); return; } if (!open()) return;
    switch (act) {
      case 'haoptimize': redo = false; set('optimize', !opt.optimize); break;
      case 'haroom': if (off[id]) delete off[id]; else off[id] = 1; ui.render(); break;
      case 'haspine': sizeTo('spine', opt.spine === v ? null : v); break;
      case 'halink': sizeTo('link', opt.link === v ? null : v); break;
      case 'habranch': sizeTo('branch', opt.branch === v ? null : v); break;
      case 'haper': ui.sheet().per = !ui.sheet().per; ui.render(); break;
      case 'hacount': count[id] = v; ui.render(); break;
      case 'hatips': ui.sheet().tips = !ui.sheet().tips; ui.render(); break;
      case 'hamore': ui.sheet().more = !ui.sheet().more; ui.render(); break;
      case 'haredo': if (opt.optimize) { ui.toast('Optimalizálási módban a meglévő nyomvonal megmarad.'); break; } redo = !redo; off = {}; ui.render(); break;
      case 'haunder': ui.settings().rules.underSwitch = under() ? 'nem' : 'igen'; ui.saveSettings(); ui.render(); break;
      case 'hadoor': ui.settings().rules.doorSwitch = door() ? 0 : ET.DEFAULT_SETTINGS.rules.doorSwitch; ui.saveSettings(); ui.render(); break;
      case 'hawires': wires = !wires; ui.render(); break;
      case 'hago': e = calc(ui.plan()).res.notes[Number(el.getAttribute('data-i'))]; if (!e) break; if (e.pair) root.HomePair.start(); else if (e.tool) H.pickTool(e.tool); else H.go(e); break;
      case 'hadraw': draw(); break;
    }
  }
  function field(s, key, v) {
    if (!open()) return; if (key === 'below') { if (['400','500','600'].indexOf(String(v))>=0) set('below', Number(v)); return; } if (key === 'each') { set('each', v === 'kulon'); return; } if (key === 'shared') { set('shared', v === 'kozos'); return; } if (key === 'chain') { set('chain', v === 'lanc'); return; } if (key === 'line') { set(key, v); return; } if (key === 'fork') { count = {}; set(key, v); return; } if (key === 'pass') { set('pass', v === 'at'); return; } if (key === 'join') { set('join', v === 'kozos'); return; } if (key === 'lamp' || key === 'via' || key === 'light' || key === 'way') { set(key, v); return; } if (key === 'star') { set('star', v === 'csillag'); return; }
    var mm = H.readSize(v); if (mm === undefined) { s.bad = s.bad || {}; s.bad['room:ha:' + key] = v; ui.render(); return; } if (mm === null && ET.PIPE_SIZES.indexOf(opt[key]) >= 0) { if (s.bad) delete s.bad['room:ha:' + key]; ui.render(); return; } sizeTo(key, mm); // az üres saját mező a gombbal választott méretet nem törli
  }

  root.HomeAuto = {
    init: function (kit) {
      H = kit; ui = kit.ui; var o = ui.store.get('et.auto') || {}, v = o.v || 0; if (v < 4) o.via = null; if (v < 2) o.spine = o.link = o.branch = null; // a 2. változat óta a program választ méretet; a 4. óta a lámpák és a dugaljak útja külön választható
      if (v < 8) { if (v < 5 || o.ring !== false) { o.via = o.light = 'fal'; o.star = true; } o.fork = 'mind'; } // a 8. változat óta nincs külön Új és Felújítás, az út dönt; a dobozok Szilveszter szabálya szerint (2026-12-28)
      opt = { below: [400,500,600].indexOf(o.below)>=0 ? o.below : null, optimize: o.optimize === true, star: o.star !== false, via: way(o.via, 'aljzat'), light: way(o.light, 'fodem'), way: o.way === 'derek' && v >= 7 ? 'derek' : 'egyenes', // a 7. változat óta az aljzatban átlósan is mehet a cső (Szilveszter, 2026-12-28)
        fork: o.fork === 'doboz' || o.fork === 'kulon' ? o.fork : 'mind', line: o.line === 'lanc' ? 'lanc' : 'kulon', pass: o.pass !== false, join: o.join !== false,
        spine: ET.pipeSizeOf(o.spine), branch: ET.pipeSizeOf(o.branch), each: o.each === true, shared: o.shared === true, link: ET.pipeSizeOf(o.link), chain: o.chain === true, lamp: o.lamp === 'fal' ? 'fal' : 'fodem' };
    },
    view: view, ghost: ghost, hides: hides, preview: preview, strip: strip, click: click, field: field
  };
})(window);
