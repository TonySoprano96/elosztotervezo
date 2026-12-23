/* Lakástervező – az „Automatikus csövezés” lapja és halvány előnézete az alaprajzon. A számítás: js/home-auto.js, a rajz és a lapok: js/home-ui.js.
   Minden CSS-osztálya és művelete ha- (ha) kezdetű. A terv csak a Megrajzolás gombra változik, egy lépésben.

   opt: a legutóbbi választás, a böngészőben marad meg (et.auto): { spine, branch: a gerinc és a leágazás mérete, mm vagy null: még nem választott, each: körönként külön gerinccső, shared: közös gerinc több szobának, link: a dobozok közti cső mérete, chain: a dugaljak felfűzve, lamp: 'fodem' | 'fal' }.
   off: a kihagyott szobák, wires: a vezetékek beírása; ezek csak erre a megnyitásra szólnak. */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, opt = null, off = {}, wires = false, last = { key: null };

  function esc(s) { return ui.esc(s); }
  function open() { var s = ui.sheet(); return !!s && s.kind === 'auto'; }
  // Az eredmény a mostani választással; addig nem számol újra, amíg a terv és a választás ugyanaz
  function calc(p) {
    var R = H.calc(p), rooms = ET.autoRooms(p.home), key = JSON.stringify([opt, off, wires]), res, lay; if (last.R === R && last.key === key) return last;
    res = ET.autoPipe(p, { rooms: rooms.filter(function (r) { return !off[r.id]; }).map(function (r) { return r.id; }), spine: opt.spine, branch: opt.branch, each: opt.each, shared: opt.shared, link: opt.link, chain: opt.chain, lamp: opt.lamp, wires: wires });
    lay = ET.homeLayout(res.home.rooms, res.home.links); last = { R: R, key: key, rooms: rooms, res: res, lay: lay, fresh: res.spines.concat(res.branches) };
    last.shapes = (res.home.pipes || []).filter(function (c) { return last.fresh.indexOf(c.id) >= 0; }).map(function (c) { return { c: c, shape: ET.pipeShape(res.home, c, lay) }; });
    last.fits = res.boxes.map(function (id) { var f = ET.fittingById(res.home, id), it = lay.rooms.filter(function (x) { return x.room.id === f.room; })[0]; return { f: f, p: ET.fittingPlace(it, f) }; }); return last;
  }

  // ---- Előnézet ----
  function ghost(c, S) {
    var p = ui.plan(), k, P, z; if (!open() || !p || !p.home) return ''; k = calc(p); P = H.screenOf(c, S); z = H.fitZoom(c);
    return '<g class="ha-ghost">' + k.shapes.map(function (q) { return H.pipeLines(q.shape, P.X, P.Y, false, q.c.size); }).join('') + k.fits.map(function (q) { return H.fitSVG(q.f, Number(P.X(q.p.x)), Number(P.Y(q.p.y)), q.p.n, z, 0, 'ha-box'); }).join('') + '</g>';
  }

  // ---- A lap ----
  // Az eszközsávban, a Cső eszköznél, amíg nincs félkész cső
  function strip(t, laid) {
    return t === 'cso' && !laid && ET.autoRooms(ui.plan().home).length ? '<button type="button" class="ha-open" data-act="haopen" data-key="act:haopen" aria-label="Automatikus csövezés"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v9a3 3 0 003 3h4M4 9h9a3 3 0 013 3v1"/><path d="M17.500 14.500l1.100 2.600 2.600 1.100-2.600 1.100-1.100 2.600-1.100-2.600-2.600-1.100 2.600-1.100z"/></svg><span>Automatikus<i> csövezés</i></span></button>' : '';
  }
  function size(s, name, sub, act, key) {
    var mm = opt[key], full = 'room:ha:' + key, bad = s.bad && s.bad[full];
    return H.row(name, H.sizeSeg(act, full, mm, bad), { cls: 'hp-sizerow ha-size' + (mm === null ? ' need' : ''), sub: bad !== undefined ? H.SIZE_HELP : mm === null ? 'nincs választva, méret nélkül készül' : sub, warn: mm === null || bad !== undefined });
  }
  function flag(level, text) { return '<p class="ha-flag ha-' + level + '">' + ui.ic(level === 'error' ? 'xc' : 'alert', 'sm') + '<span>' + text + '</span></p>'; }
  function view(p, s) {
    if (!p.home) return null; var k = calc(p), r = k.res, some = k.fresh.length + r.boxes.length > 0, on = k.rooms.some(function (x) { return !off[x.id]; }), lamps = ET.fittings(p.home).some(function (f) { return f.on === 'mennyezet'; }), below = String(ET.pipeBelow(p.home) / 10).replace('.', ',');
    return {
      head: H.head('Automatikus csövezés', ''),
      body: '<div class="ha-sum" role="status">' + (some ? '<b>' + r.boxes.length + ' új kötődoboz · ' + k.fresh.length + ' cső · ' + (r.unsure ? 'legalább ' : '') + H.about(r.len) + '</b><span>' + r.spines.length + ' gerinc, ' + r.branches.length + ' leágazás; a rajzon halványan látszik</span>'
          : '<b>' + (!on ? 'Válassz legalább egy szobát' : r.notes.length ? 'Most nem készül cső' : 'Minden be van kötve') + '</b><span>' + (!on ? '' : r.notes.length ? 'Előbb az alábbiakat kell pótolni.' : 'Nincs mit megrajzolni.') + '</span>') + '</div>' +
        (r.over.length ? flag('error', r.over.length + ' csőben nem férnek el a vezetékek. Válassz nagyobb méretet, vagy külön csövet körönként.') : '') + (r.tight.length ? flag('warn', r.tight.length + ' csőben csak szorosan férnek el a vezetékek.') : '') + (r.bare ? flag('warn', r.bare + ' csőnek nincs mérete, ott nem tudni, elférnek-e a vezetékek.') : '') +
        (r.notes.length ? '<div class="fit-list ha-notes">' + r.notes.map(function (e, i) { var go = e.room || e.tool, tag = go ? 'button' : 'div'; return '<' + tag + (go ? ' type="button" data-act="hago" data-i="' + i + '" data-key="hago:' + i + '"' : '') + ' class="op-row ' + e.level + '">' + ui.ic(e.level === 'error' ? 'xc' : 'alert', 'sm') + '<span class="tx"><span class="why">' + esc(e.text) + '</span></span>' + (go ? ui.ic('right', 'sm') : '') + '</' + tag + '>'; }).join('') + '</div>' : '') +
        (k.rooms.length > 1 ? H.segR('Gerinc', 'room:ha:shared', opt.shared ? 'kozos' : 'kulon', [{ v: 'kulon', t: 'Külön' }, { v: 'kozos', t: 'Közös' }], { sub: opt.shared ? 'egy cső az első dobozig, onnan tovább' : 'szobánként az elosztótól' }) : '') +
        size(s, 'Gerinccső', opt.shared ? 'az elosztótól az első dobozig' : 'az elosztótól a dobozokig', 'haspine', 'spine') + (opt.shared && k.rooms.length > 1 ? size(s, 'Dobozok között', 'az egyik doboztól a másik szobáéig', 'halink', 'link') : '') + size(s, 'Leágazás', 'a doboztól a szerelvényekig', 'habranch', 'branch') +
        (opt.shared ? '' : H.segR('Egy szoba körei', 'room:ha:each', opt.each ? 'kulon' : 'kozos', [{ v: 'kozos', t: 'Közös cső' }, { v: 'kulon', t: 'Külön cső' }], { sub: 'a gerincen' })) +
        (k.rooms.some(function (x) { return ET.fittings(p.home).filter(function (f) { return f.kind === 'dugalj' && f.room === x.id; }).length > 1; }) ? H.segR('Dugaljak csöve', 'room:ha:chain', opt.chain ? 'lanc' : 'kulon', [{ v: 'kulon', t: 'Mind külön' }, { v: 'lanc', t: 'Felfűzve' }], { sub: opt.chain ? 'körönként, egyik a másik után' : 'a doboztól' }) : '') +
        (lamps ? H.segR('Lámpák csöve', 'room:ha:lamp', opt.lamp, [{ v: 'fodem', t: 'Födémben' }, { v: 'fal', t: 'Falban' }], { sub: opt.lamp === 'fal' ? 'csak a végén a födémben' : 'a dobozig a falban' }) : '') +
        (ET.hasCircuits(p.home) ? H.row('Vezetékek beírása a körökből', '<button type="button" class="toggle ha-toggle" role="switch" data-act="hawires" data-key="act:hawires" aria-checked="' + wires + '" aria-label="Vezetékek beírása a körökből"><i aria-hidden="true"></i></button>') : '') +
        '<div class="ha-rooms" role="group" aria-label="Szobák"><b>Szobák</b><div>' + k.rooms.map(function (x) { return '<button type="button" class="ha-room" data-act="haroom" data-id="' + esc(x.id) + '" data-key="haroom:' + esc(x.id) + '" aria-pressed="' + !off[x.id] + '">' + (off[x.id] ? '' : ui.ic('check', 'sm')) + '<span>' + esc(x.name) + '</span></button>'; }).join('') + '</div></div>' +
        '<p class="note ha-guess"><b>Feltételezés:</b> az új kötődoboz az elosztó felőli ajtó mellé kerül, ' + below + ' cm-rel a mennyezet alá.' + (r.loose ? ' Ahol ott nincs hely, a legközelebbi szabad falra.' : '') + (lamps && opt.lamp === 'fodem' ? ' A lámpák csöve a födémben fut.' : '') + ' Utána minden húzható. A meglévő csövekhez nem nyúl.</p>',
      foot: '<div class="hs-foot"><button type="button" class="btn primary" data-act="hadraw" data-key="act:hadraw"' + (some ? '' : ' disabled') + '>' + ui.ic('check', 'sm') + ' Megrajzolás</button></div>'
    };
  }

  function set(key, v) { opt[key] = v; ui.store.set('et.auto', opt); ui.render(); }
  function sizeTo(key, v) { var s = ui.sheet(); if (s.bad) delete s.bad['room:ha:' + key]; set(key, v); }
  function draw() {
    var p = ui.plan(), k = calc(p), r = k.res, left = r.notes.filter(function (e) { return e.level === 'error'; }).length; if (!k.fresh.length && !r.boxes.length) return;
    if (!ui.commitOp(function (p) { p.home = r.home; return { ok: true }; }).ok) return; off = {}; wires = false; H.pickTool('select');
    ui.toast(k.fresh.length + ' cső' + (r.boxes.length ? ' és ' + r.boxes.length + ' kötődoboz' : '') + ' elkészült. Visszavonható.' + (left ? ' Ami kimaradt, pótlás után ugyanitt, a Cső eszköznél pótolható.' : ''), left ? 7000 : 4000);
  }
  function click(act, el) {
    var id = el.getAttribute('data-id'), v = Number(el.getAttribute('data-v')), e;
    if (act === 'haopen') { H.leave(); off = {}; wires = false; ui.openSheet({ kind: 'auto' }); return; } if (!open()) return;
    switch (act) {
      case 'haroom': if (off[id]) delete off[id]; else off[id] = 1; ui.render(); break;
      case 'haspine': sizeTo('spine', opt.spine === v ? null : v); break;
      case 'halink': sizeTo('link', opt.link === v ? null : v); break;
      case 'habranch': sizeTo('branch', opt.branch === v ? null : v); break;
      case 'hawires': wires = !wires; ui.render(); break;
      case 'hago': e = calc(ui.plan()).res.notes[Number(el.getAttribute('data-i'))]; if (!e) break; if (e.tool) H.pickTool(e.tool); else H.go(e); break;
      case 'hadraw': draw(); break;
    }
  }
  function field(s, key, v) {
    if (!open()) return; if (key === 'each') { set('each', v === 'kulon'); return; } if (key === 'shared') { set('shared', v === 'kozos'); return; } if (key === 'chain') { set('chain', v === 'lanc'); return; } if (key === 'lamp') { set('lamp', v); return; }
    var mm = H.readSize(v); if (mm === undefined) { s.bad = s.bad || {}; s.bad['room:ha:' + key] = v; ui.render(); return; } if (mm === null && ET.PIPE_SIZES.indexOf(opt[key]) >= 0) { if (s.bad) delete s.bad['room:ha:' + key]; ui.render(); return; } sizeTo(key, mm); // az üres saját mező a gombbal választott méretet nem törli
  }

  root.HomeAuto = {
    init: function (kit) { H = kit; ui = kit.ui; var o = ui.store.get('et.auto') || {}; opt = { spine: ET.pipeSizeOf(o.spine), branch: ET.pipeSizeOf(o.branch), each: o.each === true, shared: o.shared === true, link: ET.pipeSizeOf(o.link), chain: o.chain === true, lamp: o.lamp === 'fal' ? 'fal' : 'fodem' }; },
    view: view, ghost: ghost, strip: strip, click: click, field: field
  };
})(window);
