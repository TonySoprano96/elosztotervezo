/* Lakástervező – kapcsolók és lámpák párosítása a képernyőn: betűjel a rajzon, sor a szerelvény lapján, lista a Körök lapon, párosítás koppintással. Adat: js/home-pair.js.
   Minden CSS-osztálya és művelete hq- (hq) kezdetű. brush: a párosítás eszköz (tool === 'par') párja; a mozdulat ugyanaz, mint a kör hozzárendelésénél (js/home-circuit-ui.js) */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, brush = null;

  function esc(s) { return ui.esc(s); }
  function home() { var p = ui.plan(); return p && p.home; }
  function tag(n, cls) { return '<i class="hq-no ' + (cls || '') + '">' + ET.pairLetter(n) + '</i>'; }
  function get(n) { return ET.pairs(home()).filter(function (q) { return q.n === n; })[0] || { n: n, letter: ET.pairLetter(n), switches: [], lamps: [] }; }
  function sum(q) { return q.switches.length + ' kapcsoló · ' + q.lamps.length + ' lámpa'; }

  // ---- A rajz ----
  function badges(spots, free, taken, S) {
    return spots.map(function (r) {
      var f = r.q.f, z = r.z, w = (r.b[2] - r.b[0]) / 2, h = (r.b[3] - r.b[1]) / 2, list, got; if (!ET.pairable(f) || !f.pair) return '';
      list = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(function (d) { var x = r.cx + d[0] * (w + 9), y = r.cy + d[1] * (h + 9); return { x: x, y: y, b: H.boxAt(x, y, 15, 15) }; }).filter(function (p) { return p.b[0] > 0 && p.b[1] > 0 && p.b[2] < S.w && p.b[3] < S.h; });
      if (!list.length) return ''; got = list.filter(function (p) { return free(p.b); })[0] || list[0]; taken.push(got.b);
      return '<g class="hq-mark' + (H.tool() === 'par' ? f.pair === brush ? ' on' : ' dim' : '') + '" data-ft="' + esc(f.id) + '" transform="translate(' + got.x.toFixed(1) + ' ' + got.y.toFixed(1) + ')"><rect x="-7.500" y="-7.500" width="15" height="15" rx="3.500"/><text>' + ET.pairLetter(f.pair) + '</text></g>';
    }).join('');
  }

  // ---- Lapok ----
  function fitRow(f) {
    if (!ET.pairable(f)) return ''; var q = f.pair && get(f.pair), lamp = f.kind === 'lampa';
    return H.row(lamp ? 'Melyik kapcsoló kapcsolja' : 'Melyik lámpát kapcsolja', '<button type="button" class="hv hq-pick" data-act="hqstart" data-id="' + esc(f.id) + '" data-key="act:hqstart">' + (q ? tag(q.n) + '<span>' + sum(q) + '</span>' : '<span>Párosítás</span>') + ui.ic('right', 'sm') + '</button>', { sub: q ? 'az azonos betűk tartoznak össze' : 'a rajzon, koppintással' });
  }
  function list(p) {
    var l = ET.pairs(p.home); if (!ET.fittings(p.home).some(function (f) { return f.kind === 'lampa'; }) || !ET.fittings(p.home).some(ET.isSwitch)) return '';
    return '<h3 class="bx-h">Kapcsolók és lámpák</h3><div class="hc-list hq-list">' + l.map(function (q) {
      return '<div class="hc-row"><button type="button" class="hc-main" data-act="hqbrush" data-v="' + q.n + '" data-key="hqbrush:' + q.n + '" aria-label="' + q.letter + ' pár módosítása a rajzon">' + tag(q.n) + '<span class="tx"><b>' + esc(rooms(p, q)) + '</b><span>' + sum(q) + '</span></span>' + ui.ic('right', 'sm') + '</button></div>';
    }).join('') + '</div><button type="button" class="btn hc-new" data-act="hqbrush" data-v="0" data-key="act:hqnew">' + ui.ic('plus', 'sm') + ' Új pár a rajzon</button>';
  }
  function rooms(p, q) { return q.switches.concat(q.lamps).map(function (f) { return H.label(p, H.find(p, f.room)); }).filter(function (x, i, l) { return l.indexOf(x) === i; }).join(', '); }

  // ---- Párosítás a rajzon ----
  function start(n) { if (ui.sheet()) ui.closeSheet(); if (H.view() !== 'plan') H.show('plan'); brush = n || ET.nextPair(home()); H.pickTool('par'); }
  function strip(t) { return t !== 'par' ? '' : '<button type="button" class="hq-next" data-act="hqnext" data-key="act:hqnext"' + (get(brush).switches.length + get(brush).lamps.length ? '' : ' disabled') + '>Új pár</button><button type="button" class="hp-done" data-act="hqdone" data-key="act:hqdone">Kész</button>'; }
  function say() { return tag(brush) + '<span class="hc-say">Koppints a kapcsolókra és a lámpákra <small>' + sum(get(brush)) + '</small></span>'; }
  function step(a, x, y) {
    var h = H.pickFit(a.svg, x, y), f = h && h.q.f, L = ET.pairLetter(brush); a.hit = null; if (!f) { H.say('Koppints egy kapcsolóra vagy lámpára.', true); return; }
    a.ink.hc = h; if (!ET.pairable(f)) { H.say('Ez nem kapcsoló és nem lámpa.', true); return; } a.hit = f.id;
    H.say('<b>' + esc(ET.fittingName(f)) + '</b><small>' + (f.pair === brush ? 'kikerül: ' + L : (f.pair ? ET.pairLetter(f.pair) + ' helyett ' : '') + L) + '</small>');
  }
  function done(a) {
    var f; if (!a.hit) { H.hint(a.ink && a.ink.hc ? 'Csak kapcsoló és lámpa párosítható.' : 'Koppints egy kapcsolóra vagy lámpára, vagy a Kész gombra.'); return null; } f = ET.fittingById(home(), a.hit);
    ui.commitOp(function (p) { return { ok: ET.setPair(p.home, [f.id], f.pair === brush ? null : brush) > 0 }; }); return null;
  }
  function click(act, el) {
    var id = el.getAttribute('data-id'), f, n;
    switch (act) {
      case 'hqstart': f = ET.fittingById(home(), id); if (!f) break; n = f.pair || ET.nextPair(home()); if (!f.pair) ui.commitOp(function (p) { return { ok: ET.setPair(p.home, [id], n) > 0 }; }); start(n); break;
      case 'hqbrush': start(Number(el.getAttribute('data-v'))); break;
      case 'hqnext': brush = ET.nextPair(home()); ui.render(); break;
      case 'hqdone': brush = null; H.pickTool('select'); break;
    }
  }

  root.HomePair = {
    init: function (kit) { H = kit; ui = H.ui; }, badges: badges, fitRow: fitRow, list: list, strip: strip, say: say, step: step, done: done, click: click, start: start, tag: tag,
    ready: function () { return !!brush; }, reset: function () { brush = null; }
  };
})(window);
