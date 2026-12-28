/* Lakástervező – a kád, a zuhany, a WC és más tiltott hely megjelölése az alaprajzon. A számítás: js/home-zone.js, a mozdulatok és a lapok kerete: js/home-ui.js.
   Minden művelete zn kezdetű. A Tiltott eszközzel saroktól sarokig húzható ki, a mérete a húzásból jön; Kijelölésnél és a Tiltott eszközzel is megfogható és arrébb húzható.
   s = { kind: 'zone', id: a szoba, zn: a hely, mini: true } */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, kind = 'kad';
  var KINDS = Object.keys(ET.ZONES), TOOL = { id: 'zona', name: 'Tiltott', icon: '<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M4 14l8-8M8 18L20 6M16 18l4-4"/>', say: 'Húzd ki a helyét saroktól sarokig.' };

  function home() { return ui.plan().home; }
  function itemOf(lay, room) { return lay.rooms.filter(function (i) { return i.room.id === room; })[0] || null; }
  function change(id, fn) { return ui.commitOp(function (p) { var z = ET.zoneById(p.home, id); if (!z || fn(z, p.home) === false) return { ok: false }; return { ok: true }; }).ok; }

  // ---- A rajzon ----
  // Egy hely képe a szobák rajzán, mm-ben
  function shape(kind, b, cls, id) {
    var w = b.x1 - b.x0, h = b.y1 - b.y0, m = Math.min(w, h), x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, wide = w >= h, d = '', i;
    function oval(cx, cy, rx, ry) { return 'M' + (cx - rx) + ' ' + cy + 'a' + rx + ' ' + ry + ' 0 1 0 ' + 2 * rx + ' 0a' + rx + ' ' + ry + ' 0 1 0 ' + -2 * rx + ' 0Z'; }
    if (kind === 'kad') d = '<rect x="' + (b.x0 + m * .1) + '" y="' + (b.y0 + m * .1) + '" width="' + (w - m * .2) + '" height="' + (h - m * .2) + '" rx="' + m * .3 + '"/><path d="' + (wide ? oval(b.x0 + m * .35, y, m * .06, m * .06) : oval(x, b.y0 + m * .35, m * .06, m * .06)) + '"/>';
    else if (kind === 'zuhany') d = '<path d="M' + b.x0 + ' ' + b.y0 + 'L' + b.x1 + ' ' + b.y1 + 'M' + b.x1 + ' ' + b.y0 + 'L' + b.x0 + ' ' + b.y1 + oval(x, y, m * .1, m * .1) + '"/>';
    else if (kind === 'wc') d = '<path d="' + (wide ? oval(x + w * .1, y, w * .34, h * .36) + 'M' + (b.x0 + w * .2) + ' ' + b.y0 + 'V' + b.y1 : oval(x, y + h * .1, w * .36, h * .34) + 'M' + b.x0 + ' ' + (b.y0 + h * .2) + 'H' + b.x1) + '"/>';
    else { for (i = m / 2; i < w + h; i += m / 2) d += 'M' + (b.x0 + Math.min(i, w)) + ' ' + (b.y0 + Math.max(0, i - w)) + 'L' + (b.x0 + Math.max(0, i - h)) + ' ' + (b.y0 + Math.min(i, h)); d = '<path d="' + d + '"/>'; }
    return '<g class="zn' + cls + '"' + (id ? ' data-zone="' + ui.esc(id) + '"' : '') + '><rect class="zn-box" x="' + b.x0 + '" y="' + b.y0 + '" width="' + w + '" height="' + h + '"/>' + d + '</g>';
  }
  function geo(lay, on) {
    return ET.zones(lay.home).map(function (z) { var it = itemOf(lay, z.room), b; if (!it || it.shape.area === null) return ''; b = ET.zoneBox(it, z); return shape(z.kind, b, (on === z.id ? ' on' : '') + (ET.zoneFits(it, b) ? '' : ' bad'), z.id); }).join('');
  }
  // Az ujj, a toll alatti hely; ha több van egymáson, a kisebbik. p: mm
  function at(lay, p) {
    var best = null; ET.zones(lay.home).forEach(function (z) {
      var it = itemOf(lay, z.room), b, s; if (!it || it.shape.area === null) return; b = ET.zoneBox(it, z); s = (b.x1 - b.x0) * (b.y1 - b.y0); if (p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1 && (!best || s < best.s)) best = { z: z, it: it, box: b, s: s };
    }); return best;
  }

  // ---- Mozdulatok: a = a js/home-ui.js mozdulata ----
  function around(it) { var c = it.shape.corners, X = c.map(function (q) { return q.x + it.x; }), Y = c.map(function (q) { return q.y + it.y; }); return { x0: Math.min.apply(null, X), x1: Math.max.apply(null, X), y0: Math.min.apply(null, Y), y1: Math.max.apply(null, Y) }; }
  // A szoba falai és a többi megjelölt hely, amihez az él odapattan
  function edges(a, it, skip) {
    var l = { x: [], y: [] }; it.shape.corners.forEach(function (q) { l.x.push(q.x + it.x); l.y.push(q.y + it.y); });
    ET.zones(a.base).forEach(function (z) { if (z.room !== it.room.id || z.id === skip) return; var b = ET.zoneBox(it, z); l.x.push(b.x0, b.x1); l.y.push(b.y0, b.y1); }); return l;
  }
  function near(list, v, tol) { return list.reduce(function (best, e) { var d = Math.abs(e - v); return d <= tol && (best === null || d < Math.abs(best - v)) ? e : best; }, null); }
  function pts(b) { return [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }]; }
  function dims(a, b, bad) {
    var P = pts(b); a.ink.outs = [{ pts: P, bad: bad }];
    a.ink.dims = [{ a: P[0], b: P[1], text: H.num(b.x1 - b.x0), n: { x: 0, y: -1 } }, { a: P[0], b: P[3], text: H.num(b.y1 - b.y0), n: { x: -1, y: 0 } }];
  }
  function sizeText(b) { return H.num(b.x1 - b.x0) + ' × ' + H.num(b.y1 - b.y0) + ' m'; }
  function step(a, p) {
    var it = a.item = a.item || H.roomIn(a, a.from) || (H.pick(a.svg, a.x, a.y) || {}).item, R, L, b = null; a.box = null; // a falon kezdve is a szobáé
    if (!it) { H.say('Itt nincs szoba. A szobán belül kezdd.', true); return; } if (!a.far) { a.ink.dots = [a.from]; return; }
    R = around(it); L = edges(a, it); function put(k, v, base) { var e; v = Math.min(Math.max(v, R[k + '0']), R[k + '1']); e = H.snapOn() ? near(L[k], v, a.tol) : null; return e !== null ? e : Math.min(Math.max(H.roundTo(v, base), R[k + '0']), R[k + '1']); }
    var x0 = put('x', a.from.x, R.x0), y0 = put('y', a.from.y, R.y0), x1 = put('x', p.x, x0), y1 = put('y', p.y, y0); b = { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) };
    a.box = b; a.fits = ET.zoneFits(it, b); dims(a, b, !a.fits); H.say('<b>' + sizeText(b) + '</b><small' + (a.fits ? '>' + ET.ZONES[kind].name : ' class="over">kilóg a szobából') + '</small>');
  }
  function done(a) {
    var b = a.box, id = ET.util.uid(), first; if (!a.item) return null; if (!b || b.x1 - b.x0 < ET.ZONE_MIN || b.y1 - b.y0 < ET.ZONE_MIN) { H.hint('Tedd le a hely egyik sarkán, és húzd a szemközti sarokig.'); return null; }
    if (!a.fits) { H.hint('Ez kilógna a szobából. Rajzold a falakon belülre.'); return null; }
    first = ET.isBath(a.item.room) && !ET.zones(home()).some(function (z) { return z.room === a.item.room.id; });
    ui.commitOp(function (p) { (p.home.zones = p.home.zones || []).push(ET.setZoneBox(a.item, { id: id, kind: kind, room: a.item.room.id, name: '' }, b)); return { ok: true }; });
    if (first) H.hint('Jelölj meg mindent, ami alatt nem mehet cső. Mostantól ennek a szobának a padlójában is mehet cső, ezeket kikerülve.'); return sheet(id);
  }
  function sheet(id) { var z = ET.zoneById(home(), id); return { kind: 'zone', id: z.room, zn: id, mini: true }; }
  // A megfogott hely húzása: a falhoz, a szomszéd helyhez pattan, a szobából nem megy ki
  function move(a, p) {
    var q = a.zone, o = q.box, R = around(q.it), L = edges(a, q.it, q.z.id), b = {};
    [['x', p.x - a.from.x], ['y', p.y - a.from.y]].forEach(function (k) {
      var lo = o[k[0] + '0'], w = o[k[0] + '1'] - lo, v = lo + k[1], e = H.snapOn() ? near(L[k[0]], v, a.tol) : null, f = H.snapOn() ? near(L[k[0]], v + w, a.tol) : null;
      if (e !== null && (f === null || Math.abs(e - v) <= Math.abs(f - v - w))) v = e; else if (f !== null) v = f - w; else v = H.roundTo(v, lo); v = Math.max(Math.min(v, R[k[0] + '1'] - w), R[k[0] + '0']); b[k[0] + '0'] = v; b[k[0] + '1'] = v + w;
    });
    a.box = b; a.fits = ET.zoneFits(q.it, b); dims(a, b, !a.fits); H.say('<b>' + ui.esc(ET.zoneName(q.z)) + '</b><small' + (a.fits ? '>bal faltól ' + H.num(b.x0 - R.x0) + ', felső faltól ' + H.num(b.y0 - R.y0) + ' m' : ' class="over">itt kilóg a szobából') + '</small>');
  }
  function moved(a) {
    var q = a.zone, b = a.box; if (!b || b.x0 === q.box.x0 && b.y0 === q.box.y0) return null; if (!a.fits) { H.hint('Ott kilógna a szobából, ezért a helyén maradt.'); return null; }
    change(q.z.id, function (z) { ET.setZoneBox(q.it, z, b); }); return null;
  }

  // ---- Lap ----
  function view(p, s) {
    var z = ET.zoneById(p.home, s.zn), lay = H.layout(p), it = z && itemOf(lay, z.room), b, R, bad; if (!it || it.shape.area === null) return null; s.id = z.room; b = ET.zoneBox(it, z); R = around(it);
    bad = ET.zoneIssues(p.home, lay).filter(function (e) { return e.zone === z.id; }).map(function (e) { return e.text; }).filter(function (x, i, l) { return l.indexOf(x) === i; });
    function F(name, key, mm, unit) { return H.box(s, name, 'room:zn:' + key, mm, H.num(mm), unit); }
    return {
      head: '<div class="grab" aria-hidden="true"></div><div class="hs-top"><h2>' + ui.esc(ET.zoneName(z)) + '</h2><span class="hs-sub">' + ui.esc(H.label(p, it.room)) + '</span><button type="button" class="icon-btn hd-del" data-act="zndel" data-key="act:zndel" aria-label="Törlés">' + ui.ic('trash') + '</button><button type="button" class="icon-btn" data-act="close" aria-label="Bezárás">' + ui.ic('x') + '</button></div>',
      body: H.alerts(bad.map(function (x) { return { level: 'warn', text: x }; })) + H.segR('Mi ez?', 'room:zn:kind', z.kind, KINDS.map(function (k) { return { v: k, t: ET.ZONES[k].short || ET.ZONES[k].name }; })) +
        '<div class="hr"><span class="hl"><b>Szélesség × mélység</b></span><span class="pair">' + F('Szélesség a rajzon vízszintesen', 'w', b.x1 - b.x0, '') + '<u>×</u>' + F('Mélység a rajzon függőlegesen', 'd', b.y1 - b.y0, 'm') + '</span></div>' +
        '<div class="hr"><span class="hl"><b>Bal faltól, felső faltól</b></span><span class="pair">' + F('Távolság a bal faltól', 'x', b.x0 - R.x0, '') + '<u>,</u>' + F('Távolság a felső faltól', 'y', b.y0 - R.y0, 'm') + '</span></div>'
    };
  }
  function field(s, key, v) {
    var full = 'room:zn:' + key, z = ET.zoneById(home(), s.zn), it, b, R, mm; if (!z) return;
    if (key === 'kind') { kind = v; change(z.id, function (z) { if (z.kind === v) return false; z.kind = v; z.name = ''; }); ui.render(); return; }
    s.bad = s.bad || {}; delete s.bad[full]; mm = /^(x|y)$/.test(key) && /^0([.,]0*)?\s*(m|cm|mm)?$/i.test(v.trim()) ? 0 : ET.readLength(v); if (mm === undefined || mm === null) { if (mm === undefined) s.bad[full] = v; ui.render(); return; }
    it = itemOf(H.layout(ui.plan()), z.room); b = ET.zoneBox(it, z); R = around(it);
    if (key === 'w') b.x1 = b.x0 + mm; else if (key === 'd') b.y1 = b.y0 + mm; else { mm += R[key + '0'] - b[key + '0']; b[key + '0'] += mm; b[key + '1'] += mm; }
    if (!ET.zoneFits(it, b)) { s.bad[full] = v; H.hint('Ezzel a mérettel kilógna a szobából, addig a korábbi marad.'); ui.render(); return; }
    change(z.id, function (z) { ET.setZoneBox(it, z, b); }); ui.render();
  }
  function click(act, el) {
    var s = ui.sheet(); if (act === 'znkind') { kind = el.getAttribute('data-v'); ui.store.set('et.zone', kind); ui.render(); return; }
    if (act === 'zndel' && s && change(s.zn, function (z, h) { h.zones = h.zones.filter(function (x) { return x !== z; }); if (!h.zones.length) delete h.zones; })) { ui.closeSheet(); ui.toast('Törölve. A visszavonás gombbal visszahozhatod.'); }
  }
  // A Tiltott eszköz mellett: mit jelöl
  function kinds() {
    return '<div class="hf-kinds" role="radiogroup" aria-label="Mi van ott">' + KINDS.map(function (k) { return '<button type="button" role="radio" data-act="znkind" data-v="' + k + '" data-key="znkind:' + k + '" aria-checked="' + (k === kind) + '">' + (ET.ZONES[k].short || ET.ZONES[k].name) + '</button>'; }).join('') + '</div>';
  }
  function todos(p, lay) { return ET.zoneIssues(p.home, lay).map(function (e) { return { level: 'warn', title: ET.zoneName(ET.zoneById(p.home, e.zone)) + ', ' + H.label(p, H.find(p, e.room)), text: e.text, room: e.room, zone: e.zone }; }); }

  root.HomeZone = { TOOL: TOOL, init: function (kit) { H = kit; ui = kit.ui; if (KINDS.indexOf(ui.store.get('et.zone')) >= 0) kind = ui.store.get('et.zone'); }, geo: geo, at: at, step: step, done: done, move: move, moved: moved, sheet: sheet, view: view, field: field, click: click, kinds: kinds, todos: todos };
})(window);
