/* Elosztószekrény-tervező – egyvonalas rajz.
   A kötésekből (ET.oneLine, js/core.js) egyetlen, A4-es lapra férő SVG rajzot készít. Képernyőtől független, szöveget ad vissza. */
(function (root) {
  'use strict';
  var ET = root.ET;

  // W: a lap hasznos szélessége képpontban (186 mm); ROW: egy sor magassága, ha van elég hely; sok körnél minden arányosan kisebb lesz
  var W = 703, ROW = 26, FONT = 11.5, LEVEL = 46, TRUNK = 20;

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function r1(v) { return Math.round(v * 10) / 10; }

  // ---- Rajzjelek (MSZ EN 60617 szerint) ----
  // Mind 28 egység széles, a vezeték a 0;0 pontban lép be és a 28;0 pontban ki. A levezetőnek és a végponti készülékeknek nincs kimenete.
  var BLADE = '<path d="M0 0H7M21 0H28M21 0L8 -7"/>', CROSS = '<path d="M4.5 -2.5l5 5M4.5 2.5l5 -5"/>', BAR = '<path d="M7 -3.5v7"/>';
  var RING = '<ellipse cx="24.5" cy="0" rx="1.9" ry="5.5"/><path d="M24.5 -5.5V-9H13V-4.6" stroke-dasharray="2 1.4"/>';
  function box(inner) { return '<path d="M0 0H5M23 0H28"/><rect x="5" y="-8" width="18" height="16" fill="#fff"/>' + inner; }
  function word(t) { return '<text x="14" y="2.6" font-size="' + (t.length > 3 ? 5.4 : 7.5) + '" text-anchor="middle" stroke="none" fill="#000">' + t + '</text>'; }
  var SYMBOLS = {
    mcb: BLADE + CROSS,
    fi: BLADE + BAR + RING,
    kombi: BLADE + CROSS + RING,
    fokapcsolo: BLADE + BAR + '<circle cx="9.3" cy="0" r="2.2" fill="#fff"/>',
    atkapcsolo: '<path d="M0 0H8M8 0L20 -5M20 -6H28M20 6H28M28 -6V6"/><circle cx="8" cy="0" r="1.4" fill="#000"/>',
    spd: '<path d="M0 0H12M20 0H23M23 -6V6M25.5 -4V4M28 -2V2"/><rect x="5" y="-5" width="15" height="10" fill="none"/><path d="M9.5 -2.5L14 0L9.5 2.5Z" fill="#000"/>',
    almero: box(word('kWh')),
    magneskapcsolo: BLADE + '<path d="M7 -3a3 3 0 010 6"/>',
    impulzusrele: box('<path d="M8 4h4v-8h4v8h4"/>'),
    idokapcsolo: box('<circle cx="14" cy="0" r="5.5"/><path d="M14 -3.5V0H17"/>'),
    lepcsohazi: box('<circle cx="14" cy="0" r="5.5"/><path d="M14 -3.5V0L11.5 2"/>'),
    alkonykapcsolo: box('<path d="M16.5 -5a5.2 5.2 0 100 10a6.5 6.5 0 010 -10z"/>'),
    csengotrafo: '<path d="M0 0H5M23 0H28"/><circle cx="11" cy="0" r="6"/><circle cx="17" cy="0" r="6"/>',
    tapegyseg: box('<path d="M5 8L23 -8M7.5 -3.5q1.6 -2.6 3 0t3 0M15 3h5M15 5.4h5"/>'),
    fazisjelzo: '<path d="M0 0H7"/><circle cx="14" cy="0" r="7"/><path d="M9 -5L19 5M9 5L19 -5"/>',
    csengo: '<path d="M0 0H9M9 -7V7A7 7 0 009 -7"/>',
    dindugalj: '<path d="M0 0H9M16 -7A7 7 0 0016 7M9 -7V7"/>'
  };
  SYMBOLS.jelzolampa = SYMBOLS.fazisjelzo;
  function symbol(d) { return SYMBOLS[d.type] || box(word(esc(String(ET.typeOf(d).label(d.params || {}).t || '?').slice(0, 5)))); }

  // A készülék felirata: vastag a neve, utána a műszaki adatai
  function title(p, d) {
    var own = ET.labelOf(d), t = ET.typeOf(d), name = d.type === 'fi' ? 'FI ' + (ET.rcds(p).indexOf(d) + 1) + (own ? ' · ' + own : '') : own;
    return { name: name, data: t.bom(d.params || {}) || t.name };
  }
  function rating(d) { // a kör védelmének rövid adata a vonal fölött
    var q = d.params, s = q.char + q.In + (q.poles && q.poles !== '1P' ? ' ' + q.poles : '');
    return d.type === 'kombi' ? s + ' ' + q.idn + ' mA ' + q.rtype : s;
  }
  function single(g) { return g.kids.filter(function (x) { return x.kids.length || x.terms.length || x.dev.circuit; }); }
  // A betáp vonalába eső készülék (főkapcsoló, mérő): egyedül viszi tovább az egész szekrényt, ezért a függőleges fővonalra kerül
  function inline(g) { var s = single(g); return s.length === 1 && !s[0].dev.circuit && !ET.typeOf(s[0].dev).rcd ? s[0] : null; }

  // opts.height: legfeljebb ekkora magasság (képpont, a W szélességhez). Eredmény: { svg, width, height, scale: a sorok kicsinyítése, count: rajzolt körök, loose: bekötetlen készülékek száma }
  ET.oneLineSVG = function (p, opts) {
    var tree = ET.oneLine(p), three = p.meta.supply === '3F', nos = {}, circs = ET.circuits(p), rows = 0, deep = 1;
    circs.forEach(function (c) { nos[c.dev.id] = c.no; });
    var HEAD = 4.2, GAP = .35; // a betáp és a fejléc, illetve két ág közti hely, sorokban

    // 1. menet: hány sor kell, és milyen mélyek az ágak
    function measure(g, lv, trunk) {
      deep = Math.max(deep, lv);
      if (g.terms.length) rows += 1;
      var way = trunk && inline(g);
      g.kids.forEach(function (x) {
        if (x === way) return;
        if (x.kids.length && !x.dev.circuit) rows += GAP;
        rows += 1; if (x.kids.length || x.terms.length) measure(x, lv + 1);
      });
      if (way) { rows += 1.5; measure(way, lv, true); }
    }
    measure(tree.root, 1, true);
    if (tree.loose.length) rows += 1.6;
    tree.loose.forEach(function (g) { measure(g, 1); });
    var max = (opts && opts.height) || 940, u = Math.min(ROW, max / (HEAD + rows + .6)), k = Math.min(1, u / 22), f = Math.min(FONT, u * .72), H = Math.ceil(u * (HEAD + rows + .6));
    var LV = Math.min(LEVEL * k, 150 / deep), sk = Math.min(k, LV / 34), SYM = 28 * sk, IN = Math.min(8 * k, LV - SYM);

    var out = '', y = 0, table = 0;
    function line(x1, y1, x2, y2, cls) { out += '<path class="' + (cls || 'l') + '" d="M' + r1(x1) + ' ' + r1(y1) + 'L' + r1(x2) + ' ' + r1(y2) + '"/>'; }
    function dot(x, yy) { out += '<circle cx="' + r1(x) + '" cy="' + r1(yy) + '" r="' + r1(2.2 * k) + '" fill="#000"/>'; }
    function wide(s, size) { return String(s).length * size * .56; }
    // room: ennyi hely van; ha nem fér ki, előbb kisebb betű, aztán rövidítés
    function text(x, yy, s, o) {
      o = o || {}; s = String(s); if (!s) return 0;
      var size = f * (o.k || 1), full = s;
      if (o.room && wide(s, size) > o.room) { size = Math.max(size * .8, size * o.room / wide(s, size)); var n = Math.floor(o.room / (size * .56)); if (s.length > n) s = s.slice(0, Math.max(1, n - 1)) + '…'; }
      out += '<text x="' + r1(x) + '" y="' + r1(yy) + '" font-size="' + r1(size) + '"' + (o.end ? ' text-anchor="end"' : '') + (o.bold ? ' font-weight="700"' : '') + '>' + (s !== full ? '<title>' + esc(full) + '</title>' : '') + esc(s) + '</text>';
      return wide(s, size) * (o.bold ? 1.06 : 1);
    }
    // vastag név és utána az adat, egy sorban; ami nem fér ki, az adat végéből marad el
    function pair(x, yy, name, data, room) {
      if (!name) return text(x, yy, data, { room: room });
      var most = Math.floor(room / (f * .56)), cut = function (s, n) { return s.length > n ? s.slice(0, Math.max(1, n - 1)) + '…' : s; }, a = cut(name, Math.floor(most * .65)), b = cut(data, most - a.length - 2);
      out += '<text x="' + r1(x) + '" y="' + r1(yy) + '" font-size="' + r1(f) + '"><tspan font-weight="700">' + esc(a) + '</tspan><tspan dx="' + r1(f * .6) + '">' + esc(b) + '</tspan></text>';
    }
    function mid(yy) { return yy + f * .35; }
    function put(d, x, yy, turn) { out += '<g class="sym" data-dev="' + esc(d.id) + '" data-type="' + esc(d.type) + '" transform="translate(' + r1(x) + ' ' + r1(yy) + ')' + (turn ? ' rotate(90)' : '') + ' scale(' + Math.round(sk * 1000) / 1000 + ')">' + symbol(d) + '</g>'; }

    // az oszlopok: a körök vonala a TX-nél ér véget
    var TX = TRUNK + deep * LV + 100 * Math.max(.6, f / FONT), C = { no: TX + 26, name: TX + 32, ph: 478, cable: 536, len: 648, pow: W - 3 };
    function circuit(d, x, yy, phases) {
      var c = d.circuit, up = ET.is3P(d), type = (ET.CIRCUIT_TYPES[c.ctype] || {}).name || '';
      var w = text(x + 5 * k, mid(yy), rating(d), { room: TX - x - 24 * k }) * 1.08; // a felirat a vonal megszakításában áll
      line(x, yy, x + 2 * k, yy); line(x + 8 * k + w, yy, TX - 5 * k, yy);
      out += '<path d="M' + r1(TX - 5 * k) + ' ' + r1(yy - 3 * k) + 'L' + r1(TX) + ' ' + r1(yy) + 'L' + r1(TX - 5 * k) + ' ' + r1(yy + 3 * k) + 'Z" fill="#000"/>';
      text(C.no, mid(yy), nos[d.id] + '.', { bold: true, end: true });
      text(C.name, mid(yy), c.name || type, { room: C.ph - C.name - 6 });
      text(C.ph, mid(yy), !three ? 'L' : up ? 'L1 L2 L3' : phases[0] || c.phase, { room: C.cable - C.ph - 4 });
      text(C.cable, mid(yy), (c.cable ? c.cable + ' ' : '') + (up ? '5' : '3') + '×' + ET.fmt(ET.util.num(c.cs)), { room: 78 });
      if (ET.util.num(c.length)) text(C.len, mid(yy), ET.fmt(ET.util.num(c.length), 0) + ' m', { end: true });
      if (ET.util.num(c.power)) text(C.pow, mid(yy), ET.fmt(ET.util.num(c.power)) + ' kW', { end: true });
      line(TX + 4, yy + u / 2, W, yy + u / 2, 'g');
      table++;
      return x + 13 * k + w; // a felirat után: innen ágazik el, ami a kör mögé van kötve
    }
    function label(d, x, yy) { var t = title(p, d); pair(x, mid(yy), t.name, t.data, W - x); }
    function terms(g, x) {
      y += u; var yy = y - u / 2, names = [];
      g.terms.forEach(function (d) { var n = d.type === 'fokapocs' ? ET.poleName(d.params) : ET.typeOf(d).bom(d.params); if (names.indexOf(n) < 0) names.push(n); });
      var blocks = g.terms.some(function (d) { return d.type === 'fokapocs'; });
      out += '<path class="bus" d="M' + r1(x - 8 * k) + ' ' + r1(yy) + 'H' + r1(x + 34 * k) + '"/>';
      pair(x + 40 * k, mid(yy), blocks ? 'Főelosztó kapocs' : '', names.join(', '), W - x - 44 * k);
      return yy;
    }
    // Egy csomópont mögötti ágak az x-nél futó függőleges vonalról; from: a vonal teteje. free: nincs közös vonal (bekötetlen készülékek); tap: leágazás a kör vonaláról
    function draw(g, x, from, trunk, free, tap) {
      if (tap) dot(x, from);
      var last = from, way = trunk && inline(g);
      if (g.terms.length) last = terms(g, x);
      g.kids.forEach(function (n) {
        if (n === way) return;
        var d = n.dev, on = n.kids.length || n.terms.length;
        if (n.kids.length && !d.circuit) y += GAP * u;
        y += u; var yy = y - u / 2, sx = x + IN, ex = x + LV; last = yy;
        if (!free) dot(x, yy);
        line(x, yy, sx, yy); put(d, sx, yy);
        if (d.circuit) { ex = circuit(d, sx + SYM, yy, n.phases); if (on) draw(n, ex, yy, false, false, true); }
        else if (on) { line(sx + SYM, yy, ex, yy); label(d, ex + 8 * k, yy); draw(n, ex, yy); }
        else label(d, ex + 8 * k, yy);
      });
      if (way) {
        y += 1.5 * u; var a = y - 1.5 * u + (1.5 * u - SYM) / 2;
        line(x, from, x, a); put(way.dev, x, a, true); label(way.dev, x + 16 * k, a + SYM / 2);
        draw(way, x, a + SYM, true);
      } else if (!free && last > from) line(x, from, x, last);
    }

    // Betáp: nyíl, főbiztosító, vezetők száma, összesített teljesítmény, táblázatfejléc
    var m = p.meta, sum = circs.reduce(function (s, c) { return s + ET.util.num(c.dev.circuit.power); }, 0), kE = ET.util.num(m.simultaneity, 1) || 1, tx = TRUNK + 16 * k, fuseY = 1.35 * u, fuseH = 18 * k;
    out += '<path d="M' + (TRUNK - 4 * k) + ' ' + r1(.2 * u) + 'h' + 8 * k + 'l' + -4 * k + ' ' + 7 * k + 'z" fill="#000"/>';
    line(TRUNK, .2 * u, TRUNK, HEAD * u);
    out += '<rect x="' + r1(TRUNK - 4 * k) + '" y="' + r1(fuseY) + '" width="' + r1(8 * k) + '" height="' + r1(fuseH) + '" fill="none"/>';
    pair(tx, mid(.55 * u), 'Betáp', (three ? '3×230/400 V' : '230 V') + ', 50 Hz, ' + (m.earthing === 'PEN' ? 'PEN' : 'N + PE'), 330);
    pair(tx, mid(fuseY + fuseH / 2), 'Főbiztosító', (three ? '3×' : '') + (m.mainFuse || '–') + ' A', 330);
    line(TRUNK - 4 * k, 2.75 * u + 4 * k, TRUNK + 4 * k, 2.75 * u - 4 * k); text(TRUNK + 6 * k, mid(2.75 * u), ET.supplyPoles(m.supply, m.earthing).length, { k: .75 }); // a vezetők száma
    if (sum) { text(W - 3, mid(.55 * u), 'Beépített teljesítmény: ' + ET.fmt(sum) + ' kW', { end: true }); text(W - 3, mid(.55 * u) + f * 1.35, 'Egyidejűséggel (' + ET.fmt(kE, 2) + '): ' + ET.fmt(sum * kE) + ' kW', { end: true }); }
    var hy = (HEAD - .45) * u;
    text(C.no, hy, 'Kör', { bold: true, end: true, k: .88 }); text(C.name, hy, 'Megnevezés', { bold: true, k: .88 }); text(C.ph, hy, 'Fázis', { bold: true, k: .88 }); text(C.cable, hy, 'Kábel (mm²)', { bold: true, k: .88 }); text(C.len, hy, 'Hossz', { bold: true, end: true, k: .88 }); text(C.pow, hy, 'Telj.', { bold: true, end: true, k: .88 });
    line(TX + 4, hy + f * .45, W, hy + f * .45, 'g2');
    y = HEAD * u;
    draw(tree.root, TRUNK, HEAD * u, true);

    if (tree.loose.length) {
      y += 1.6 * u; text(TRUNK - 8 * k, y - .45 * u, 'Nincs bekötve: ezekhez a betáp még nem jut el', { bold: true });
      out += '<g class="loose">'; tree.loose.forEach(function (g) { draw(g, TRUNK, y + u / 2, false, !g.terms.length); }); out += '</g>';
    }
    return {
      width: W, height: H, scale: u / ROW, count: table, loose: tree.count,
      svg: '<svg class="oneline" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Egyvonalas kapcsolási rajz" font-family="Inter, Arial, sans-serif" fill="#000">' + out + '</svg>'
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
