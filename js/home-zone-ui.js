/* Lakástervező – a kád, a zuhany, a WC és más tiltott hely megjelölése az alaprajzon. A számítás: js/home-zone.js, a mozdulatok és a lapok kerete: js/home-ui.js.
   Minden művelete zn kezdetű. A Tiltott eszközzel saroktól sarokig húzható ki, a mérete a húzásból jön; Kijelölésnél és a Tiltott eszközzel is megfogható és arrébb húzható. A 3D szerkesztés is ezt hívja (add, put, remove, options, pick).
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
  function shape(kind, b, cls, id, back) { // back: melyik oldala van a falnál (ET.zoneBack)
    var w = b.x1 - b.x0, h = b.y1 - b.y0, m = Math.min(w, h), x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, wide = w >= h, d = '', i;
    function oval(cx, cy, rx, ry) { return 'M' + (cx - rx) + ' ' + cy + 'a' + rx + ' ' + ry + ' 0 1 0 ' + 2 * rx + ' 0a' + rx + ' ' + ry + ' 0 1 0 ' + -2 * rx + ' 0Z'; }
    if (kind === 'kad') d = '<rect x="' + (b.x0 + m * .1) + '" y="' + (b.y0 + m * .1) + '" width="' + (w - m * .2) + '" height="' + (h - m * .2) + '" rx="' + m * .3 + '"/><path d="' + (wide ? oval(b.x0 + m * .35, y, m * .06, m * .06) : oval(x, b.y0 + m * .35, m * .06, m * .06)) + '"/>';
    else if (kind === 'zuhany') d = '<path d="M' + b.x0 + ' ' + b.y0 + 'L' + b.x1 + ' ' + b.y1 + 'M' + b.x1 + ' ' + b.y0 + 'L' + b.x0 + ' ' + b.y1 + oval(x, y, m * .1, m * .1) + '"/>';
    else if (kind === 'wc') {
      var up = back.charAt(0) === 'x', far = back.charAt(1) === '1', t = (up ? w : h) * .2, at = (far ? b[back] - t : b[back] + t), mid = far ? -t / 2 : t / 2;
      d = '<path d="' + (up ? oval(x + mid, y, w * .34, h * .36) + 'M' + at + ' ' + b.y0 + 'V' + b.y1 : oval(x, y + mid, w * .36, h * .34) + 'M' + b.x0 + ' ' + at + 'H' + b.x1) + '"/>';
    }
    else { for (i = m / 2; i < w + h; i += m / 2) d += 'M' + (b.x0 + Math.min(i, w)) + ' ' + (b.y0 + Math.max(0, i - w)) + 'L' + (b.x0 + Math.max(0, i - h)) + ' ' + (b.y0 + Math.min(i, h)); d = '<path d="' + d + '"/>'; }
    return '<g class="zn' + cls + '"' + (id ? ' data-zone="' + ui.esc(id) + '"' : '') + '><rect class="zn-box" x="' + b.x0 + '" y="' + b.y0 + '" width="' + w + '" height="' + h + '"/>' + d + '</g>';
  }
  function geo(lay, on) {
    return ET.zones(lay.home).map(function (z) { var it = itemOf(lay, z.room), b; if (!it || it.shape.area === null) return ''; b = ET.zoneBox(it, z); return shape(z.kind, b, (on === z.id ? ' on' : '') + (ET.zoneFits(it, b) ? '' : ' bad'), z.id, ET.zoneBack(it, b)); }).join('');
  }
  // Az ujj, a toll alatti hely; ha több van egymáson, a kisebbik. p: mm
  function at(lay, p) {
    var best = null; ET.zones(lay.home).forEach(function (z) {
      var it = itemOf(lay, z.room), b, s; if (!it || it.shape.area === null) return; b = ET.zoneBox(it, z); s = (b.x1 - b.x0) * (b.y1 - b.y0); if (p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1 && (!best || s < best.s)) best = { z: z, it: it, box: b, s: s };
    }); return best;
  }

  // ---- Mozdulatok: a = a js/home-ui.js mozdulata ----
  function rule(a) { return { tol: H.snapOn() ? a.tol : -1, round: H.roundTo }; }
  function pts(b) { return [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }]; }
  function dims(a, b, bad) {
    var P = pts(b); a.ink.outs = [{ pts: P, bad: bad }];
    a.ink.dims = [{ a: P[0], b: P[1], text: H.num(b.x1 - b.x0), n: { x: 0, y: -1 } }, { a: P[0], b: P[3], text: H.num(b.y1 - b.y0), n: { x: -1, y: 0 } }];
  }
  function sizeText(b) { return H.num(b.x1 - b.x0) + ' × ' + H.num(b.y1 - b.y0) + ' m'; }
  function step(a, p) {
    var it = a.item = a.item || H.roomIn(a, a.from) || (H.pick(a.svg, a.x, a.y) || {}).item, b = null; a.box = null; // a falon kezdve is a szobáé
    if (!it) { H.say('Itt nincs szoba. A szobán belül kezdd.', true); return; } if (!a.far) { a.ink.dots = [a.from]; return; }
    b = ET.zoneSpan(a.base, it, a.from, p, rule(a));
    a.box = b; a.fits = ET.zoneFits(it, b); dims(a, b, !a.fits); H.say('<b>' + sizeText(b) + '</b><small' + (a.fits ? '>' + ET.ZONES[kind].name : ' class="over">kilóg a szobából') + '</small>');
  }
  function add(it, b, id) {
    var first = ET.isBath(it.room) && !ET.zones(home()).some(function (z) { return z.room === it.room.id; });
    ui.commitOp(function (p) { (p.home.zones = p.home.zones || []).push(ET.setZoneBox(it, { id: id, kind: kind, room: it.room.id, name: '' }, b)); return { ok: true }; });
    if (first) ui.toast('Jelölj meg mindent, ami alatt nem mehet cső. Mostantól ennek a szobának a padlójában is mehet cső, ezeket kikerülve.', 4000);
  }
  function done(a) {
    var b = a.box, id = ET.util.uid(); if (!a.item) return null; if (!b || b.x1 - b.x0 < ET.ZONE_MIN || b.y1 - b.y0 < ET.ZONE_MIN) { H.hint('Tedd le a hely egyik sarkán, és húzd a szemközti sarokig.'); return null; }
    if (!a.fits) { H.hint('Ez kilógna a szobából. Rajzold a falakon belülre.'); return null; }
    add(a.item, b, id);
    return sheet(id);
  }
  function sheet(id) { var z = ET.zoneById(home(), id); return { kind: 'zone', id: z.room, zn: id, mini: true }; }
  // A megfogott hely húzása: a falhoz, a szomszéd helyhez pattan, a szobából nem megy ki
  function move(a, p) {
    var q = a.zone, R = ET.zoneRoom(q.it), b = ET.zoneSlide(a.base, q.it, q.z.id, q.box, p.x - a.from.x, p.y - a.from.y, rule(a));
    a.box = b; a.fits = ET.zoneFits(q.it, b); dims(a, b, !a.fits); H.say('<b>' + ui.esc(ET.zoneName(q.z)) + '</b><small' + (a.fits ? '>bal faltól ' + H.num(b.x0 - R.x0) + ', felső faltól ' + H.num(b.y0 - R.y0) + ' m' : ' class="over">itt kilóg a szobából') + '</small>');
  }
  function moved(a) {
    var q = a.zone, b = a.box; if (!b || b.x0 === q.box.x0 && b.y0 === q.box.y0) return null; if (!a.fits) { H.hint('Ott kilógna a szobából, ezért a helyén maradt.'); return null; }
    change(q.z.id, function (z) { ET.setZoneBox(q.it, z, b); }); return null;
  }

  // ---- Lap ----
  function view(p, s) {
    var z = ET.zoneById(p.home, s.zn), lay = H.layout(p), it = z && itemOf(lay, z.room), b, R, bad; if (!it || it.shape.area === null) return null; s.id = z.room; b = ET.zoneBox(it, z); R = ET.zoneRoom(it);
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
    it = itemOf(H.layout(ui.plan()), z.room); b = ET.zoneBox(it, z); R = ET.zoneRoom(it);
    if (key === 'w') b.x1 = b.x0 + mm; else if (key === 'd') b.y1 = b.y0 + mm; else { mm += R[key + '0'] - b[key + '0']; b[key + '0'] += mm; b[key + '1'] += mm; }
    if (!ET.zoneFits(it, b)) { s.bad[full] = v; H.hint('Ezzel a mérettel kilógna a szobából, addig a korábbi marad.'); ui.render(); return; }
    change(z.id, function (z) { ET.setZoneBox(it, z, b); }); ui.render();
  }
  function remove(id) { return change(id, function (z, h) { h.zones = h.zones.filter(function (x) { return x !== z; }); if (!h.zones.length) delete h.zones; }); }
  function pick(v) { kind = v; ui.store.set('et.zone', v); }
  function options() { return KINDS.map(function (k) { return { v: k, t: ET.ZONES[k].short || ET.ZONES[k].name, on: k === kind }; }); }
  function click(act, el) {
    var s = ui.sheet(); if (act === 'znkind') { pick(el.getAttribute('data-v')); ui.render(); return; }
    if (act === 'zndel' && s && remove(s.zn)) { ui.closeSheet(); ui.toast('Törölve. A visszavonás gombbal visszahozhatod.'); }
  }
  // A Tiltott eszköz mellett: mit jelöl
  function kinds() {
    return '<div class="hf-kinds" role="radiogroup" aria-label="Mi van ott">' + KINDS.map(function (k) { return '<button type="button" role="radio" data-act="znkind" data-v="' + k + '" data-key="znkind:' + k + '" aria-checked="' + (k === kind) + '">' + (ET.ZONES[k].short || ET.ZONES[k].name) + '</button>'; }).join('') + '</div>';
  }
  function todos(p, lay) { return ET.zoneIssues(p.home, lay).map(function (e) { return { level: 'warn', title: ET.zoneName(ET.zoneById(p.home, e.zone)) + ', ' + H.label(p, H.find(p, e.room)), text: e.text, room: e.room, zone: e.zone }; }); }

  root.HomeZone = { TOOL: TOOL, init: function (kit) { H = kit; ui = kit.ui; if (KINDS.indexOf(ui.store.get('et.zone')) >= 0) kind = ui.store.get('et.zone'); }, geo: geo, at: at, step: step, done: done, move: move, moved: moved, sheet: sheet, view: view, field: field, click: click, kinds: kinds, todos: todos, options: options, pick: pick, add: add, put: function (id, b) { change(id, function (z, h) { ET.setZoneBox(itemOf(H.layout(ui.plan()), z.room), z, b); }); }, remove: remove, icon: TOOL.icon };
})(window);
