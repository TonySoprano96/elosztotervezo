/* Lakástervező – vezeték húzása a képernyőn, pontról pontra, ugyanazokkal a mozdulatokkal, mint a cső: két koppintás, vagy végighúzva a pontokon. Számítás: js/home-pull.js.
   Az alaprajz eszköze a 'vezetek' (js/home-ui.js: circ mozdulat), a 3D-é a js/home3d-edit.js; a kiindulópont és a kijelölés közös. Minden CSS-osztálya és művelete hv- (hv) kezdetű.
   start: innen indul a következő, vagy null; sel: a kijelölt húzások azonosítói, ezek útja élénk, a többi cső halvány. Egyik sem része a tervnek. */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, HC = null, start = null, sel = [], note = null, solid = false, cores = [], CORE = { L: 'fázis', N: 'nulla', PE: 'föld' }; // cores: amelyik ereket most húzza, üres: amelyik oda kell; nem része a tervnek, a böngészőben marad meg (et.wirecores)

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

  function coreText(l) { return l && l.length ? l.map(function (k) { return CORE[k]; }).join(', ') : ''; }
  // Melyik ereket húzza; az alaprajzon a felületek jelmagyarázata helyén, 3D-ben a sávban
  function kinds() {
    return '<div class="hv-kinds" role="group" aria-label="Melyik eret húzod">' + ['', 'L', 'N', 'PE'].map(function (k) { return '<button type="button" data-act="hvcore" data-v="' + k + '" data-key="hvcore:' + k + '" aria-pressed="' + (k ? cores.indexOf(k) >= 0 : !cores.length) + '">' + (k ? '<i class="hv-dot hv-' + k + '" aria-hidden="true"></i>' + CORE[k].charAt(0).toUpperCase() + CORE[k].slice(1) : '<span>Mind<span class="hv-far">, ami kell</span></span>') + '</button>'; }).join('') + '</div>';
  }
  function choose(k) { cores = !k ? [] : ['L', 'N', 'PE'].filter(function (x) { return (x === k) !== (cores.indexOf(x) >= 0); }); ui.store.set('et.wirecores', cores); note = null; ui.render(); }

  // ---- Húzás; a stops a megérintett pontok sorban ----
  function pull(stops, circuit) {
    var res; note = null; ui.commitOp(function (p) { res = ET.pullWire(p, stops, circuit, cores); return res; });
    if (res.ok) { sel = res.made; start = stops[stops.length - 1]; var over = overfull(res.legs); if (over) ui.toast('Figyelem! ' + over, 7000); }
    else if (res.same) { sel = res.same; start = stops[stops.length - 1]; }
    else if (res.ask) { ui.openSheet({ kind: 'pull', stops: stops }); return res; }
    else { note = res.text; H.hint(res.text); }
    ui.render(); return res;
  }
  function overfull(legs) { var e = null; legs.forEach(function (g) { g.pipes.forEach(function (id) { var c = home().pipes.filter(function (x) { return x.id === id; })[0]; e = e || (ET.fillIssues(c)[0] || {}).text; }); }); return e; }
  // Egy koppintás vagy végighúzás eredménye. seen: a pontok, amelyeken átment
  function go(seen) {
    check(); note = null; var l = seen.slice(); if (!l.length) return null;
    if (l.length === 1) { if (start === l[0]) { start = null; ui.render(); return null; } if (!start) { start = l[0]; sel = []; ui.render(); return null; } l.unshift(start); }
    return pull(l);
  }
  // Megkoppintott cső: a benne futó vezetékek egymás után kijelölhetők
  function next(pipe) { var l = ET.pullsIn(home(), pipe).map(function (u) { return u.id; }), i; if (!l.length) return false; i = l.indexOf(chosen()[0]); sel = [l[(i + 1) % l.length]]; start = null; note = null; ui.render(); return true; }
  function drop() { var l = chosen(); if (!l.length) return; ui.commitOp(function (p) { return { ok: ET.dropPull(p, l) }; }); sel = []; start = null; ui.toast('Vezeték törölve. Visszavonható.'); ui.render(); }

  // ---- Az alaprajz sávja és mozdulata ----
  function tail(l) { var t = coreText(l[l.length - 1].cores); return t && ', ' + t; }
  function text() {
    check(); var l = chosen().map(function (id) { return ET.pullById(home(), id); }); if (note) return esc(note); // 3D-ben is ez a szöveg
    if (l.length) return 'Behúzva: ' + l.map(function (u) { return name(u.a); }).concat(name(l[l.length - 1].b)).join(' → ') + tail(l) + (start ? '. Innen folytathatod.' : '');
    return start ? 'Innen: ' + name(start) + '. Koppints oda, ameddig menjen.' : 'Koppints a kezdőpontra, vagy húzd végig a pontokon.';
  }
  function say() { var l = chosen(); return (l.length ? badge(ET.pullById(home(), l[0])) : '') + '<span class="hc-say">' + (l.length && !note ? 'Behúzva: <span class="hv-far">' + esc(l.map(function (id) { return name(ET.pullById(home(), id).a); }).join(' → ')) + ' → </span>' + esc(name(ET.pullById(home(), l[l.length - 1]).b) + tail([ET.pullById(home(), l[l.length - 1])])) + (start ? '<span class="hv-far">. Innen folytathatod.</span>' : '') : esc(text())) + '</span>'; }
  function strip(t) { check(); return t !== 'vezetek' ? '' : (chosen().length && !note ? '<button type="button" class="hq-next hv-del" data-act="hvdrop" data-key="act:hvdrop">Törlés</button>' : '') + '<button type="button" class="hp-done" data-act="hvdone" data-key="act:hvdone">Kész</button>'; }
  // Ha visszafelé ér egy már érintett ponthoz, addig rövidül
  function trail(l, id) { var i = l.indexOf(id); if (i < 0) l.push(id); else l.length = i + 1; return l; }
  function step(a, x, y) {
    var h = H.pickFit(a.svg, x, y), f = h && h.q.f, l, q; a.seen = a.seen || []; a.pipe = null; note = null; if (f) { a.ink.hc = h; trail(a.seen, f.id); }
    if (!f && !a.seen.length) { a.pipe = H.pipeAt(a.svg, x, y); q = a.pipe ? ET.pullsIn(home(), a.pipe).length : 0; H.say(q ? '<b>Cső</b><small>' + q + ' behúzott vezeték, koppintva látszik, merre fut</small>' : 'Koppints egy szerelvényre vagy az elosztóra.', !q); return; }
    l = a.seen.length > 1 || !start || start === a.seen[0] ? a.seen : [start].concat(a.seen); a.ink.wire = {}; if (l.length < 2) { H.say('<b>' + esc(name(l[0])) + '</b><small>' + (start === l[0] ? 'újra koppintva máshonnan indulhatsz' : 'innen indul') + '</small>'); return; }
    q = ET.pullPlan(ui.plan(), l, null, cores); (q.legs || []).forEach(function (g) { g.pipes.forEach(function (id) { a.ink.wire[q.was && q.was[id] || id] = true; }); });
    H.say('<b>' + l.map(function (id) { return esc(name(id)); }).join(' → ') + '</b>' + (q.text && !q.ask && !q.same ? '<small class="over">' + esc(q.text) + '</small>' : ''), !!q.gap);
  }
  function done(a) { if (a.seen && a.seen.length) go(a.seen); else if (!(a.pipe && next(a.pipe))) H.hint(home() && ET.fittings(home()).length ? a.pipe ? 'Ebben a csőben nincs kézzel húzott vezeték.' : 'Egy szerelvényre vagy az elosztóra koppints.' : 'Előbb tedd le az elosztót és a szerelvényeket.'); return null; }
  function begin(id) { if (ui.sheet()) ui.closeSheet(); start = id || null; sel = []; note = null; if (H.view() === '3d') { root.Home3DEdit.wire(true); return; } H.pickTool('vezetek'); }

  // ---- Lapok ----
  function rows(p, l) {
    return l.map(function (u) { var on = sel.indexOf(u.id) >= 0; return '<div class="hc-row' + (on ? ' on' : '') + '"><button type="button" class="hc-main" data-act="hvsel" data-id="' + esc(u.id) + '" data-key="hvsel:' + esc(u.id) + '" aria-pressed="' + on + '" aria-label="' + esc(label(u)) + ', útja a rajzon">' + badge(u) + '<span class="tx"><b>' + esc(label(u)) + '</b><span>' + (u.cores ? coreText(u.cores).replace(/^./, function (c) { return c.toUpperCase(); }) + ' · ' : '') + (on ? 'az útja kiemelve' : 'koppintva látszik az útja') + '</span></span></button><button type="button" class="hc-add hv-bin" data-act="hvdel" data-id="' + esc(u.id) + '" data-key="hvdel:' + esc(u.id) + '" aria-label="' + esc(label(u)) + ' vezeték törlése">' + ui.ic('trash', 'sm') + '</button></div>'; }).join('');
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
      case 'hvsel': sel = sel.length === 1 && sel[0] === id ? [] : [id]; ui.render(); break;
      case 'hvdel': sel = [id]; drop(); break;
      case 'hvstart': begin(id); break;
      case 'hvring': stops = s.stops; ui.closeSheet(); pull(stops, id); break;
      case 'hvnew':
        stops = s.stops; f = stops.filter(function (x) { return ET.needsCircuit(ET.fittingById(home(), x)); }).pop() || stops[stops.length - 1];
        ui.closeSheet(); id = ui.newCircuit(function (p, dev) { res = ET.pullWire(p, stops, dev, cores); }, ET.circuitHint(ui.plan(), f)); if (id && res && res.ok) { sel = res.made; start = stops[stops.length - 1]; } else if (res && res.text) ui.toast(res.text, 6000); break;
    }
  }
  // 3D: a kijelölt vezeték útja élénk
  function look3d(look) {
    var on = lit(); if (!on) return look;
    return { key: JSON.stringify([look && look.key, on]), pipe: function (id) { var k = look ? look.pipe(id) : { color: null, dim: false, chips: [] }; return { color: k.color, dim: !on[id], chips: on[id] ? k.chips || [] : null }; }, fit: function (id) { return look ? look.fit(id) : null; }, cores: look && look.cores };
  }

  root.HomePull = {
    init: function (kit) { H = kit; ui = H.ui; HC = root.HomeCircuits; var l = ui.store.get('et.wirecores'); cores = Array.isArray(l) ? ['L', 'N', 'PE'].filter(function (k) { return l.indexOf(k) >= 0; }) : []; }, strip: strip, say: say, text: text, step: step, done: done, click: click, view: view, pipeRows: pipeRows, fitRows: fitRows, lit: lit, look3d: look3d, kinds: kinds, choose: choose, go: go, next: next, drop: drop, trail: trail,
    start: function () { check(); return start; }, space: function (on) { solid = on; }, picked: function () { return chosen().length > 0; }, bad: function () { return !!note; }, warn: function (t) { note = t; }, reset: function () { start = null; sel = []; note = null; }
  };
})(window);
