/* Lakástervező – vezeték húzása a képernyőn, pontról pontra, ugyanazokkal a mozdulatokkal, mint a cső: két koppintás, vagy végighúzva a pontokon. Számítás: js/home-pull.js.
   Az alaprajz eszköze a 'vezetek' (js/home-ui.js: circ mozdulat), a 3D-é a js/home3d-edit.js; a kiindulópont és a kijelölés közös. Minden CSS-osztálya és művelete hv- (hv) kezdetű.
   start: innen indul a következő, vagy null; sel: a kijelölt húzások azonosítói, ezek útja élénk, a többi cső halvány. Egyik sem része a tervnek. */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, HC = null, start = null, sel = [], note = null, solid = false, again = false, made = false, kinds = [], given = null, last = null, KIND = { L: 'fázis', K: 'kapcsolt fázis', J: 'játszószál', N: 'nulla', PE: 'föld' };
  /* A kész húzás után start üres: a következő koppintás új kezdőpont. made: a kijelölt vezeték most készült, ezért a gombok a következő húzásra szólnak, nem az átírására */
  /* kinds: amelyik ereket húzza, üres: amelyik oda kell; a böngészőben marad meg (et.wirekinds). A fázis, a kapcsolt fázis és a játszószál közül a két végponthoz illőt a program ajánlja (wanted).
     given: amit a felhasználó a következő húzáshoz maga választott; azt a program nem cseréli ki, dobozon át folytatva sem. last: az utolsó húzás pontjai; más eret választva a végpontra újra koppintani is elég */

  function esc(s) { return ui.esc(s); }
  function home() { var p = ui.plan(); return p && p.home; }
  function name(id) { var f = ET.fittingById(home(), id); return f ? ET.fittingName(f) : ''; }
  function chosen() { return sel.filter(function (id) { return !!ET.pullById(home(), id); }); }
  // Törlés, visszavonás után a megszűnt pont és vezeték nem marad kijelölve
  function check() { if (start && !ET.fittingById(home(), start)) start = null; sel = chosen(); }
  function badge(u) { var c = HC.calc(ui.plan()).by[u.circuit]; return c ? HC.badge(c) : ''; }
  function where(id, room) { var p = ui.plan(), f = ET.fittingById(p.home, id), r = f && H.find(p, f.room); return !f ? '?' : ET.fittingName(f) + (r && r.id !== room && f.kind !== 'eloszto' ? ', ' + H.label(p, r) : ''); }
  function label(u) { return where(u.a) + ' → ' + where(u.b); }
  // A kijelölt vezeték csövei: { cső: true }, vagy null; csak húzás közben, vagy amíg nyitva van a lap, amelyen kijelölték. solid: a 3D-ben épp húz-e
  function lit() { var s = ui.sheet(), l = home() && ((H.view() === '3d' ? solid : H.tool() === 'vezetek') || s && (s.kind === 'pipe' || s.kind === 'fitting')) ? chosen() : [], o = {}; if (!l.length) return null; l.forEach(function (id) { ET.pullById(home(), id).pipes.forEach(function (x) { o[x] = true; }); }); return o; }

  function kindText(l) { return l && l.length ? l.map(function (k) { return KIND[k]; }).join(', ') : ''; }
  function upper(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function live(k) { return k === 'L' || k === 'K' || k === 'J'; }
  function wanted(a, b) {
    if (given) return given; if (!kinds.some(live)) return kinds; var to = a ? ET.pullLive(home(), a, b) : kinds.filter(live)[0];
    return ET.PULL_KINDS.filter(function (k) { return k === to || !live(k) && kinds.indexOf(k) >= 0; });
  }
  // A kijelölt, már behúzott vezeték, amelynek a fajtája a sávban átírható: csak ha épp nem folytat egy húzást
  function edited() { var l = chosen(); return !start && !made && l.length === 1 ? ET.pullById(home(), l[0]) : null; }
  function chips(on, act, id) {
    return '<div class="hv-kinds" role="group" aria-label="Melyik ér">' + [''].concat(ET.PULL_KINDS).map(function (k) { return '<button type="button" data-act="' + act + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + ' data-v="' + k + '" data-key="' + act + ':' + (id || '') + k + '" aria-pressed="' + (k ? on.indexOf(k) >= 0 : !on.length) + '">' + (k ? '<i class="hv-dot hv-' + k + '" aria-hidden="true"></i><span>' + (k === 'K' ? 'Kapcsolt<span class="hv-long"> fázis</span>' : k === 'J' ? 'Játszó<span class="hv-long">szál</span>' : upper(KIND[k])) + '</span>' : '<span>Mind<span class="hv-far">, ami kell</span></span>') + '</button>'; }).join('') + '</div>';
  }
  // Melyik ereket húzza; az alaprajzon a felületek jelmagyarázata helyén, 3D-ben a sávban
  function bar() { check(); var u = edited(); return chips(u ? u.kinds || [] : wanted(start), 'hvcore'); }
  function flip(l, k) { return !k ? [] : ET.PULL_KINDS.filter(function (x) { return (x === k) !== (l.indexOf(x) >= 0); }); }
  // A fázis, a kapcsolt fázis és a játszószál egymást váltja, a nulla és a föld hozzáadódik
  // A világító egyetlen gomb újra megnyomva is az marad; a „Mind” külön gomb
  function pickKind(l, k) { return live(k) && l.length === 1 && l[0] === k ? l : flip(live(k) && l.indexOf(k) < 0 ? l.filter(function (x) { return !live(x); }) : l, k); }
  function choose(k) { check(); var u = edited(); if (u) { change(u.id, k); return; } var l = wanted(start); given = !given && live(k) && l.indexOf(k) >= 0 ? l : pickKind(l, k); keepKinds(given); note = null; ui.render(); }
  function keepKinds(l) { kinds = l; ui.store.set('et.wirekinds', l); }
  function change(id, k) { var u = ET.pullById(home(), id); if (!u) return; ui.commitOp(function (p) { return { ok: ET.setPullKinds(p, id, pickKind(u.kinds || [], k)) }; }); ui.render(); }

  // ---- Húzás; a stops a megérintett pontok sorban ----
  function pull(stops, circuit) {
    var res; note = null; again = false; made = true; last = stops; ui.commitOp(function (p) { res = ET.pullWire(p, stops, circuit, wanted); return res; });
    if (res.ok) { if (ET.fittingById(home(), stops[stops.length - 1]).kind !== 'doboz') given = null; sel = res.made; start = null; var over = overfull(res.legs); if (over) ui.toast('Figyelem! ' + over, 7000); }
    else if (res.same) { given = null; again = true; sel = res.same; start = null; }
    else if (res.ask) { ui.openSheet({ kind: 'pull', stops: stops }); return res; }
    else { note = res.text; H.hint(res.text); }
    ui.render(); return res;
  }
  function overfull(legs) { var e = null; legs.forEach(function (g) { g.pipes.forEach(function (id) { var c = home().pipes.filter(function (x) { return x.id === id; })[0]; e = e || (ET.fillIssues(c)[0] || {}).text; }); }); return e; }
  // Ahonnan rendszerint tovább megy a vezeték: ott az újabb koppintás új kezdőpont. Lámpánál, dugaljnál más eret választva a végére koppintani is elég, ugyanaz az út még egyszer
  function onward(id) { var K = ET.FITTINGS[ET.fittingById(home(), id).kind].tool; return K === 'kapcsolo' || K === 'doboz' || K === 'eloszto'; }
  // Egy koppintás vagy végighúzás eredménye. seen: a pontok, amelyeken átment
  function go(seen) {
    check(); note = null; var l = seen.slice(); if (!l.length) return null;
    if (l.length === 1) { if (!start && made && given && sel.length && last && last[last.length - 1] === l[0] && (again || !onward(l[0]))) return pull(last); if (start === l[0]) { start = null; ui.render(); return null; } if (!start) { start = l[0]; sel = []; ui.render(); return null; } l.unshift(start); }
    return pull(clean(l));
  }
  // Végighúzva útba eshet egy szerelvény, amelyhez a vezeték nem mehet (más kör, nincs csöve): ha a két vége közt nélküle megy, kimarad
  function clean(l) {
    if (l.length < 3) return l; var q = ET.pullPlan(ui.plan(), l, null, wanted), few; if (!q.text || q.ask || q.same) return l;
    few = l.filter(function (id, i) { return !i || i === l.length - 1 || ET.fittingById(home(), id).kind === 'doboz'; }); q = ET.pullPlan(ui.plan(), few, null, wanted); return !q.text || q.ask || q.same ? few : l;
  }
  // A végighúzott vonal csak a kezdőpontot érte el: onnan indul, és megmondja, mi hiányzik
  function loose(id) { check(); start = id; sel = []; note = 'A vonal vége nem ért szerelvényhez. Innen: ' + name(id) + '. Húzd vagy koppints pontosan oda, ameddig menjen.'; ui.render(); }
  // Megkoppintott cső: a benne futó vezetékek egymás után kijelölhetők
  function next(pipe) { var l = ET.pullsIn(home(), pipe).map(function (u) { return u.id; }), i; if (!l.length) return false; i = l.indexOf(chosen()[0]); sel = [l[(i + 1) % l.length]]; again = made = false; start = null; note = null; ui.render(); return true; }
  function drop() { var l = chosen(); if (!l.length) return; ui.commitOp(function (p) { return { ok: ET.dropPull(p, l) }; }); sel = []; start = null; ui.toast('Vezeték törölve. Visszavonható.'); ui.render(); }

  // ---- Az alaprajz sávja és mozdulata ----
  // Ha már bent volt, mindent felsorol, ami a két pont közt megy
  function tail(l) {
    var u = l[l.length - 1], all = again ? ET.pullsAt(home(), u.a).filter(function (x) { return x.a === u.b || x.b === u.b; }) : [u], t = kindText(ET.PULL_KINDS.filter(function (k) { return all.some(function (x) { return x.kinds && x.kinds.indexOf(k) >= 0; }); }));
    if (again && all.some(function (x) { return !x.kinds; })) t = 'minden, ami kell' + (t ? ', és ' + t : ''); return t && ', ' + t;
  }
  function text() {
    check(); var l = chosen().map(function (id) { return ET.pullById(home(), id); }); if (note) return esc(note); // 3D-ben is ez a szöveg
    if (l.length) return (again ? 'Ez már be van húzva: ' : 'Behúzva: ') + l.map(function (u) { return name(u.a); }).concat(name(l[l.length - 1].b)).join(' → ') + tail(l) + (!made ? '' : again ? '. Más érhez válassz lent, és koppints újra ide.' : '. Jöhet a következő kezdőpont.');
    return start ? 'Innen: ' + name(start) + '. Koppints oda, ameddig menjen.' : 'Koppints a kezdőpontra, vagy húzd végig a pontokon.';
  }
  function say() { var l = chosen(); return (l.length ? badge(ET.pullById(home(), l[0])) : '') + '<span class="hc-say">' + (l.length && !note ? (again ? 'Már bent van: ' : 'Behúzva: ') + '<span class="hv-far">' + esc(l.map(function (id) { return name(ET.pullById(home(), id).a); }).join(' → ')) + ' → </span>' + esc(name(ET.pullById(home(), l[l.length - 1]).b) + tail([ET.pullById(home(), l[l.length - 1])])) + (made ? '<span class="hv-far">. ' + (again ? 'Másik érhez válassz, és koppints újra ide.' : 'Jöhet a következő kezdőpont.') + '</span>' : '') : esc(text())) + '</span>'; }
  function strip(t) { check(); return t !== 'vezetek' ? '' : (chosen().length && !note ? '<button type="button" class="hq-next hv-del" data-act="hvdrop" data-key="act:hvdrop">Törlés</button>' : '') + '<button type="button" class="hp-done" data-act="hvdone" data-key="act:hvdone">Kész</button>'; }
  // Ha visszafelé ér egy már érintett ponthoz, addig rövidül
  function trail(l, id) { var i = l.indexOf(id); if (i < 0) l.push(id); else l.length = i + 1; return l; }
  function step(a, x, y) {
    var h = H.pickFit(a.svg, x, y), f = h && h.q.f, l, q; a.seen = a.seen || []; a.pipe = null; note = null; if (f) { a.ink.hc = h; trail(a.seen, f.id); }
    if (!f && !a.seen.length) { a.pipe = H.pipeAt(a.svg, x, y); q = a.pipe ? ET.pullsIn(home(), a.pipe).length : 0; H.say(q ? '<b>Cső</b><small>' + q + ' behúzott vezeték, koppintva látszik, merre fut</small>' : 'Koppints egy szerelvényre vagy az elosztóra.', !q); return; }
    l = a.seen.length > 1 || !start || start === a.seen[0] ? a.seen : [start].concat(a.seen); a.ink.wire = {}; if (l.length < 2) { H.say('<b>' + esc(name(l[0])) + '</b><small>' + (start === l[0] ? 'újra koppintva máshonnan indulhatsz' : 'innen indul') + '</small>'); return; }
    q = ET.pullPlan(ui.plan(), l, null, wanted); (q.legs || []).forEach(function (g) { g.pipes.forEach(function (id) { a.ink.wire[q.was && q.was[id] || id] = true; }); });
    H.say('<b>' + l.map(function (id) { return esc(name(id)); }).join(' → ') + '</b>' + (q.text && !q.ask && !q.same ? '<small class="over">' + esc(q.text) + '</small>' : ''), !!q.gap);
  }
  function done(a) { if (a.seen && a.seen.length) go(a.seen); else if (!(a.pipe && next(a.pipe))) H.hint(home() && ET.fittings(home()).length ? a.pipe ? 'Ebben a csőben nincs kézzel húzott vezeték.' : 'Egy szerelvényre vagy az elosztóra koppints.' : 'Előbb tedd le az elosztót és a szerelvényeket.'); return null; }
  function begin(id) { if (ui.sheet()) ui.closeSheet(); start = id || null; sel = []; note = null; if (H.view() === '3d') { root.Home3DEdit.wire(true); return; } H.pickTool('vezetek'); }

  // ---- Lapok ----
  function rows(p, l) {
    return l.map(function (u) { var on = sel.indexOf(u.id) >= 0; return '<div class="hc-row' + (on ? ' on' : '') + '"><button type="button" class="hc-main" data-act="hvsel" data-id="' + esc(u.id) + '" data-key="hvsel:' + esc(u.id) + '" aria-pressed="' + on + '" aria-label="' + esc(label(u)) + ', útja a rajzon">' + badge(u) + '<span class="tx"><b>' + esc(label(u)) + '</b><span>' + (u.kinds ? upper(kindText(u.kinds)) + ' · ' : '') + (on ? 'az útja kiemelve' : 'koppintva látszik az útja') + '</span></span></button><button type="button" class="hc-add hv-bin" data-act="hvdel" data-id="' + esc(u.id) + '" data-key="hvdel:' + esc(u.id) + '" aria-label="' + esc(label(u)) + ' vezeték törlése">' + ui.ic('trash', 'sm') + '</button></div>' + (on ? chips(u.kinds || [], 'hvkind', u.id) : ''); }).join('');
  }
  function block(p, l, more) { return !l.length && !more ? '' : '<section class="hv-list" aria-label="Húzott vezetékek">' + (l.length ? '<h3 class="bx-h">Húzott vezetékek</h3><div class="hc-list">' + rows(p, l) + '</div>' : '') + more + '</section>'; }
  function pipeRows(p, c) { return block(p, ET.pullsIn(p.home, c.id), ''); }
  function fitRows(p, f) { return !(p.home.pipes || []).length ? '' : block(p, ET.pullsAt(p.home, f.id), '<button type="button" class="btn bx-open" data-act="hvstart" data-id="' + esc(f.id) + '" data-key="act:hvstart">Vezeték húzása innen</button>'); }
  function view(p, s) { // melyik kör vezetéke
    if (!s.stops.every(function (id) { return ET.fittingById(p.home, id); })) return null; var R = HC.calc(p);
    return { head: H.head('Melyik kör vezetéke?', s.stops.map(name).join(' → ')), body: '<p class="note">A végpontok is ebbe a körbe kerülnek. A vezeték keresztmetszete a köréből jön.</p><div class="hc-grid" role="group" aria-label="Kör választása">' + R.list.map(function (c) { return '<button type="button" class="hc-chip" data-act="hvring" data-id="' + esc(c.id) + '" data-key="hvring:' + esc(c.id) + '">' + HC.badge(c) + '<span>' + esc(c.name || ET.CIRCUIT_TYPES[c.dev.circuit.ctype].name) + '</span></button>'; }).join('') +
      '<button type="button" class="hc-chip hc-plus" data-act="hvnew" data-key="act:hvnew">' + ui.ic('plus', 'sm') + '<span>Új kör</span></button></div>' };
  }
  function click(act, el) {
    var id = el.getAttribute('data-id'), s = ui.sheet(), stops, f, res;
    switch (act) {
      case 'hvdone': note = null; if (start) { start = null; ui.render(); break; } sel = []; H.pickTool('select'); break;
      case 'hvdrop': drop(); break;
      case 'hvcore': choose(el.getAttribute('data-v')); break;
      case 'hvkind': change(id, el.getAttribute('data-v')); break;
      case 'hvsel': again = made = false; sel = sel.length === 1 && sel[0] === id ? [] : [id]; ui.render(); break;
      case 'hvdel': sel = [id]; drop(); break;
      case 'hvstart': begin(id); break;
      case 'hvring': stops = s.stops; ui.closeSheet(); pull(stops, id); break;
      case 'hvnew':
        stops = s.stops; f = stops.filter(function (x) { return ET.needsCircuit(ET.fittingById(home(), x)); }).pop() || stops[stops.length - 1];
        ui.closeSheet(); id = ui.newCircuit(function (p, dev) { res = ET.pullWire(p, stops, dev, wanted); }, ET.circuitHint(ui.plan(), f)); if (id && res && res.ok) { given = null; sel = res.made; start = null; made = true; } else if (res && res.text) ui.toast(res.text, 6000); break;
    }
  }
  // 3D: a kijelölt vezeték útja élénk
  function look3d(look) {
    var on = lit(); if (!on) return look;
    return { key: JSON.stringify([look && look.key, on]), pipe: function (id) { var k = look ? look.pipe(id) : { color: null, dim: false, chips: [] }; return { color: k.color, dim: !on[id], chips: on[id] ? k.chips || [] : null }; }, fit: function (id) { return look ? look.fit(id) : null; }, cores: look && look.cores };
  }

  root.HomePull = {
    init: function (kit) { H = kit; ui = H.ui; HC = root.HomeCircuits; var l = ui.store.get('et.wirekinds') || ui.store.get('et.wirecores'); kinds = ET.PULL_KINDS.filter(function (k) { return Array.isArray(l) && l.indexOf(k) >= 0; }); }, strip: strip, say: say, text: text, step: step, done: done, click: click, view: view, pipeRows: pipeRows, fitRows: fitRows, lit: lit, look3d: look3d, kinds: bar, choose: choose, go: go, loose: loose, next: next, drop: drop, trail: trail,
    start: function () { check(); return start; }, space: function (on) { solid = on; }, picked: function () { return chosen().length > 0; }, bad: function () { return !!note; }, warn: function (t) { note = t; }, reset: function () { start = null; sel = []; note = given = last = null; again = made = false; }
  };
})(window);
