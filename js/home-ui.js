/* Lakástervező – a „Lakás” fül képernyője: alaprajz, szobalista, a szoba és a nyílások szerkesztője, diktálás.
   A közös segédeket az app.js adja át (HomeUI.init): kirajzolás, mentés, visszavonás és ablak csak azokon keresztül. */
(function (root) {
  'use strict';
  var ET = root.ET, ui = null;

  // ---------- Segédek ----------
  function num(mm) { return (mm / 1000).toFixed(mm % 10 ? 3 : 2).replace('.', ','); }
  function metres(mm) { return num(mm) + ' m'; }
  function sqm(mm2) { return (mm2 / 1e6).toFixed(2).replace('.', ',') + ' m²'; }
  function the(n) { return (n === 1 || n === 5 || (n >= 50 && n < 60) ? 'az ' : 'a ') + n + '.'; }
  function upper(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function cm(mm) { return String(mm / 10).replace('.', ',') + ' cm'; }
  function rooms(p) { return p.home ? p.home.rooms : []; }
  function layout(p) { return ET.homeLayout(rooms(p), p.home && p.home.links); }
  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0] || null; }
  function find(p, id) { return byId(rooms(p), id); }
  function roomName(r) { return r.name || 'Névtelen szoba'; }
  function label(p, r) { return ET.roomLabel(rooms(p), r); } // ha több egyforma nevű szoba van, sorszámmal

  // Ami a szoba alakjából hiányzik vagy hibás: { level, title, short: a rajzra, text }, vagy null
  var TITLES = { nyitott: ['A falak nem zárnak össze', 'nem zár össze'], metszi: ['A falak keresztezik egymást', 'falak kereszteződnek'], sarkok: ['Rossz a sarkok iránya', 'rossz sarokirány'] };
  function problem(r, shape) {
    var e = shape.error; if (!e) return null;
    if (ET.isRect(r)) {
      var miss = [r.walls[0].len === null ? 'a hossz' : '', r.walls[1].len === null ? 'a szélesség' : ''].filter(Boolean);
      if (miss.length) return { level: 'warn', title: 'Hiányzó méret', short: 'hiányzó méret', text: 'Hiányzik ' + miss.join(' és ') + '.' };
    }
    var t = TITLES[e.code];
    return t ? { level: 'error', title: t[0], short: t[1], text: e.text } : { level: 'warn', title: 'Még nincs kész a szoba', short: 'még nincs kész', text: e.text };
  }

  // ---- Nyílás szövegben ----
  function openingName(o) { return o.type ? ET.OPENINGS[o.type].name : 'Nyílás'; }
  function wallNo(r, id) { return r.walls.map(function (w) { return w.id; }).indexOf(id) + 1; }
  function errorsOf(r, o) { return ET.openingIssues(r, o).filter(function (x) { return x.level === 'error'; }); }
  // „Ajtó, 1. fal: ”, így egy szobában több ajtó között is azonosítható
  function openingLabel(r, o) { var n = wallNo(r, o.wall); return openingName(o) + (n ? ', ' + n + '. fal' : ''); }
  function openingText(r, o) {
    var q = function (mm) { return mm === null || mm === undefined ? '?' : num(mm); }, sizes = o.width === null && o.height === null ? '' : q(o.width) + ' × ' + q(o.height) + ' m', parts = [o.left === null ? '' : 'bal saroktól ' + metres(o.left), sizes];
    if (o.type && ET.OPENINGS[o.type].sill) parts.push('parapet ' + (q(o.sill) === '?' ? '?' : metres(o.sill)));
    if (o.type === 'ajto') parts.push(o.hinge && o.swing ? (o.swing === 'be' ? 'befelé' : 'kifelé') + ' nyílik, pánt ' + o.hinge + 'ra' : 'nyitásirány\u00a0?');
    return parts.filter(Boolean).join(' · ');
  }

  // ---------- Rajz ----------
  /* A rajz két rétegű: a falak mm-ben vannak, a feliratok képernyőpontban. Nagyításkor csak a helyük változik (place), az elemek maradnak,
     így az ujjal megkezdett mozdulat nem szakad meg. */
  function line(a, b, cls, id) {
    return '<line class="' + cls + '"' + (id ? ' data-wall="' + ui.esc(id) + '"' : '') + ' x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>';
  }
  /* Egy nyílás a szoba rajzán: { geo: mm-ben, mark: „?” jel, ha a szélessége vagy az ajtó nyitása még nem ismert }. sel: ez van kijelölve,
     bare: közös ajtó, amelynek a lapját a másik szoba rajza mutatja, itt csak a fal kivágása látszik */
  function openingSVG(room, wall, o, sel, x, y, bare) {
    var p = ET.openingPlace(room, wall, o); if (!p) return { geo: '', mark: '' };
    var geo = '', w = o.width, mid = { x: (p.from.x + p.to.x) / 2, y: (p.from.y + p.to.y) / 2 };
    function jamb(a) { var n = wall.inside, J = 60; return line({ x: a.x - n.x * J, y: a.y - n.y * J }, { x: a.x + n.x * J, y: a.y + n.y * J }, 'jamb'); }
    if (w !== null) {
      geo = line(p.from, p.to, 'cut') + (bare ? '' : p.bad ? line(p.from, p.to, 'over') : o.type === 'ablak' ? line(p.from, p.to, 'glass') + line(p.from, p.to, 'pane')
        : o.type === 'ajto' ? (p.leaf ? '<path class="arc" d="M' + p.leaf.tip.x + ' ' + p.leaf.tip.y + 'A' + w + ' ' + w + ' 0 0 ' + (p.leaf.cw ? 1 : 0) + ' ' + p.leaf.end.x + ' ' + p.leaf.end.y + '"/>' + line(p.leaf.hinge, p.leaf.tip, 'leaf') : line(p.from, p.to, 'shut'))
          : line(p.from, p.to, 'pass')) + jamb(p.from) + jamb(p.to);
      geo = '<g class="op ' + (o.type || '') + (p.bad ? ' bad' : '') + (sel ? ' on' : '') + '" data-op="' + ui.esc(o.id) + '">' + geo + '</g>';
    }
    return { geo: geo, mark: bare ? '' : w === null || !p.bad && (!o.type || o.type === 'ajto' && !p.leaf) ? '<g class="mark' + (sel ? ' on' : '') + '" data-op="' + ui.esc(o.id) + '" data-x="' + (x + mid.x) + '" data-y="' + (y + mid.y) + '"><circle r="9"/><text>?</text></g>' : '' };
  }
  // A méretfelirat a fal leghosszabb szabad szakaszának közepére kerül, hogy a nyílást ne takarja; ha oda nem fér, a fal közepére
  function dimSpot(room, w) {
    var best = null; if (room) ET.freeSpots(room, w.id).forEach(function (g) { if (!best || g.to - g.from > best.to - best.from) best = g; });
    return best && best.to - best.from < w.len ? { at: (best.from + best.to) / 2, len: best.to - best.from } : null;
  }
  // Egy szoba: o = { shape, x, y, problem, room (alaprajzon), of: a szoba, amelynek a nyílásait mutatja, sel: a kijelölt nyílás, wall: a kijelölt fal, numbers: a falak sorszáma is,
  // bare: { a máshol megrajzolt közös ajtó azonosítója: true } }
  function roomSVG(o) {
    var s = o.shape, walls = s.walls, last = walls[walls.length - 1].to, open = last.x !== 0 || last.y !== 0, bad = o.problem && o.problem.level === 'error', src = o.of || o.room, ops = [];
    // a hibás nyílás kerül felülre
    walls.forEach(function (w) { if (src) src.openings.forEach(function (x) { if (x.wall === w.id) ops.push(openingSVG(src, w, x, o.sel === x.id, o.x, o.y, o.bare && o.bare[x.id])); }); });
    ops.sort(function (a, b) { return / bad/.test(a.geo) - / bad/.test(b.geo); });
    var d = 'M' + s.corners.map(function (c) { return c.x + ' ' + c.y; }).join('L') + (open ? 'L' + last.x + ' ' + last.y : '') + 'Z';
    var geo = '<g transform="translate(' + o.x + ' ' + o.y + ')"><path class="floor" d="' + d + '"/>' +
      walls.map(function (w) { return line(w.from, w.to, 'wl' + (o.wall === w.id ? ' pick' : ''), w.id); }).join('') + (open && bad ? line(last, walls[0].from, 'gap') : '') + ops.map(function (p) { return p.geo; }).join('') + '</g>';
    var core = o.room ? ET.roomCore(s) : null;
    var labels = (core ? '<g class="nm" data-x="' + (o.x + core.x + core.w / 2) + '" data-y="' + (o.y + core.y + core.h / 2) + '" data-w="' + core.w + '" data-h="' + core.h + '">' +
      '<text class="n1" y="-3" data-full="' + ui.esc(roomName(o.room)) + '">' + ui.esc(roomName(o.room)) + '</text><text class="n2" y="13">' + ui.esc(o.problem ? o.problem.short : sqm(s.area)) + '</text></g>' : '') +
      walls.map(function (w, i) {
        var g = dimSpot(src, w), alt = g ? ' data-gap="' + g.len + '" data-gx="' + (o.x + w.from.x + w.dir.x * g.at) + '" data-gy="' + (o.y + w.from.y + w.dir.y * g.at) + '"' : '';
        return '<text class="dim" data-wall="' + ui.esc(w.id) + '" data-x="' + (o.x + (w.from.x + w.to.x) / 2) + '" data-y="' + (o.y + (w.from.y + w.to.y) / 2) + '" data-nx="' + w.inside.x + '" data-ny="' + w.inside.y + '" data-len="' + w.len + '"' + alt + '>' +
          (o.numbers ? '<tspan class="no">' + (i + 1) + '.</tspan><tspan class="v"> ' + num(w.len) + '</tspan>' : num(w.len)) + '</text>';
      }).join('') + ops.map(function (p) { return p.mark; }).join('');
    return { geo: '<g class="pr' + (bad ? ' bad' : '') + '">' + geo + '</g>', labels: labels };
  }
  // Egy ET.homeLayout eredmény rajza részekben: a szobák, a közös ajtók a két fal között, az átfedések és az össze nem érő ajtók
  function layoutSVG(lay, more) {
    var bare = {}, under = '', over = '', marks = '';
    lay.doors.forEach(function (d) {
      if (!d.joined) return; var b = d.box, a = d.a.opening, S = [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x, y: b.y + b.h }, { x: b.x + b.w, y: b.y + b.h }];
      bare[d.type === 'ajto' && a.swing === 'ki' && a.hinge ? a.id : d.b.opening.id] = true; // az ajtólap ott látszik, amelyik szobába nyílik
      var it = lay.rooms.filter(function (x) { return x.room === d.a.room; })[0], up = it.shape.walls.filter(function (w) { return w.id === a.wall; })[0].dir.x;
      under += '<g class="op way" data-op="' + ui.esc(a.id) + '"><rect x="' + b.x + '" y="' + b.y + '" width="' + b.w + '" height="' + b.h + '"/>' + (d.thick ? line(S[0], S[up ? 2 : 1], 'jamb') + line(S[up ? 1 : 2], S[3], 'jamb') : '') + '</g>';
      if (d.thick === null) marks += '<g class="mark" data-x="' + (b.x + b.w / 2) + '" data-y="' + (b.y + b.h / 2) + '"><circle r="9"/><text>?</text></g>';
    });
    lay.issues.forEach(function (e) {
      if (e.code === 'atfed') over += '<rect class="clash" x="' + e.box.x + '" y="' + e.box.y + '" width="' + e.box.w + '" height="' + e.box.h + '"/>';
      if (e.code === 'hurok') over += line(e.from, e.to, 'slip');
    });
    return [{ geo: under, labels: marks }].concat(lay.rooms.map(function (o) { var x = { room: o.room, shape: o.shape, x: o.x, y: o.y, problem: problem(o.room, o.shape), bare: bare }; for (var k in more) x[k] = more[k]; return roomSVG(x); }), { geo: over, labels: '' });
  }
  // box: a teljes rajz mm-ben
  function drawing(parts, box, cls, label) {
    return '<svg class="plan ' + cls + '"' + (cls === 'home-plan' ? ' data-act="plan"' : '') + ' role="img" aria-label="' + ui.esc(label) + '" data-box="' + [box.x, box.y, box.w, box.h].join(' ') + '"><g class="geo">' +
      parts.map(function (x) { return x.geo; }).join('') + '</g><g class="labels">' + parts.map(function (x) { return x.labels; }).join('') + '</g></svg>';
  }

  // Az alaprajz nézete: { id: a terv, k: képpont / mm, x, y: a közepén lévő pont mm-ben }, vagy null: az egész látszik. Nem része a tervnek.
  var cam = null, MARGIN = 14, K_MAX = 0.6;
  function sizeOf(svg) { var b = svg.getBoundingClientRect(); return { w: b.width, h: b.height, left: b.left, top: b.top }; }
  function fitOf(svg, S) {
    var b = svg.getAttribute('data-box').split(' ').map(Number);
    return { k: Math.min((S.w - 2 * MARGIN) / Math.max(b[2], 1), (S.h - 2 * MARGIN) / Math.max(b[3], 1), K_MAX), x: b[0] + b[2] / 2, y: b[1] + b[3] / 2, box: b };
  }
  function camOf(svg, S) { return svg.classList.contains('home-plan') && cam ? cam : fitOf(svg, S); }
  function setCam(svg, S, k, x, y) {
    var f = fitOf(svg, S), b = f.box; k = Math.min(Math.max(k, f.k), Math.max(K_MAX, f.k));
    // a rajz nem tolható ki a képből
    cam = k <= f.k * 1.001 ? null : { id: ui.plan().id, k: k, x: Math.min(Math.max(x, b[0]), b[0] + b[2]), y: Math.min(Math.max(y, b[1]), b[1] + b[3]) };
    place(svg);
  }
  // A képernyő (sx, sy) pontján lévő (mx, my) mm-es pont ott marad k nagyításnál is
  function zoomAt(svg, S, k, mx, my, sx, sy) {
    var f = fitOf(svg, S); k = Math.min(Math.max(k, f.k), Math.max(K_MAX, f.k));
    setCam(svg, S, k, mx - (sx - S.left - S.w / 2) / k, my - (sy - S.top - S.h / 2) / k);
  }
  function pointAt(svg, S, sx, sy) { var c = camOf(svg, S); return { x: c.x + (sx - S.left - S.w / 2) / c.k, y: c.y + (sy - S.top - S.h / 2) / c.k }; }

  function place(svg) {
    var S = sizeOf(svg); if (!S.w || !S.h) return;
    var c = camOf(svg, S), taken = [], hidden = 0;
    function X(mm) { return (mm - c.x) * c.k + S.w / 2; }
    function Y(mm) { return (mm - c.y) * c.k + S.h / 2; }
    function at(el, n) { return Number(el.getAttribute('data-' + n)); }
    // egymásra nem kerülhet két felirat: a később jövő elmarad
    function claim(x, y, w, h) {
      var b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      if (taken.some(function (t) { return b[0] < t[2] && t[0] < b[2] && b[1] < t[3] && t[1] < b[3]; })) return false;
      taken.push(b); return true;
    }
    function show(el, on) { if (on) el.removeAttribute('visibility'); else el.setAttribute('visibility', 'hidden'); }
    svg.querySelector('.geo').setAttribute('transform', 'translate(' + X(0) + ' ' + Y(0) + ') scale(' + c.k + ')');
    svg.querySelectorAll('.nm').forEach(function (g) {
      var a = g.firstChild, b = g.lastChild, w = at(g, 'w') * c.k - 5, h = at(g, 'h') * c.k, full = a.getAttribute('data-full'), n = full.length;
      a.textContent = full; a.style.fontSize = ''; if (a.getComputedTextLength() > w) a.style.fontSize = '11px'; // kis szobában előbb kisebb betű, csak aztán rövidítés
      if (g.w2 === undefined) g.w2 = b.getComputedTextLength();
      while (n > 1 && a.getComputedTextLength() > w) a.textContent = full.slice(0, --n).trim() + '…';
      var two = h >= 66 && g.w2 <= w, one = h >= 18 && w >= 14; show(b, two); show(a, one); a.setAttribute('y', two ? -3 : 5);
      g.setAttribute('transform', 'translate(' + X(at(g, 'x')) + ' ' + Y(at(g, 'y')) + ')');
      if (one) claim(X(at(g, 'x')), Y(at(g, 'y')), Math.max(a.getComputedTextLength(), two ? g.w2 : 0) + 4, two ? 34 : 18);
    });
    // a „?” jel előbb: a méret arrébb is kerülhet a fal mentén
    svg.querySelectorAll('.mark').forEach(function (g) {
      var x = X(at(g, 'x')), y = Y(at(g, 'y')), on = claim(x, y, 16, 16); g.setAttribute('transform', 'translate(' + x + ' ' + y + ')'); show(g.firstChild, on); show(g.lastChild, on);
    });
    // a hosszabb fal mérete előbb kap helyet
    Array.prototype.slice.call(svg.querySelectorAll('.dim')).sort(function (a, b) { return at(b, 'len') - at(a, 'len'); }).forEach(function (t) {
      if (t.w1 === undefined) { t.w1 = t.getComputedTextLength(); t.w0 = t.firstElementChild ? t.firstElementChild.getComputedTextLength() : 0; }
      var nx = at(t, 'nx'), ny = at(t, 'ny'), len = at(t, 'len'), x, y, mid = [at(t, 'x'), at(t, 'y')], spots = [[mid[0], mid[1], len]];
      if (t.hasAttribute('data-gap')) spots.unshift([at(t, 'gx'), at(t, 'gy'), at(t, 'gap')]);
      [-.25, .25].forEach(function (k) { spots.push([mid[0] + ny * len * k, mid[1] + nx * len * k, len / 2]); }); // ha középen más van, a fal negyedénél
      function fits(w) {
        return spots.some(function (s) { x = X(s[0]) + nx * 12; y = Y(s[1]) + ny * 12; return w + 6 <= s[2] * c.k && claim(x, y, nx ? 15 : w + 6, nx ? w + 6 : 15); });
      }
      var on = fits(t.w1); if (t.w0) t.lastElementChild.style.display = on ? '' : 'none'; // ha a méret nem fér ki, a fal sorszáma még kiférhet
      if (!on && t.w0) on = fits(t.w0);
      t.setAttribute('transform', 'translate(' + x + ' ' + y + ')' + (nx ? ' rotate(-90)' : '')); show(t, on); if (!on) hidden++;
    });
    var note = svg.parentNode.querySelector('.plan-more'); if (note) note.hidden = !hidden;
    var fit = document.querySelector('[data-act="planfit"]'); if (fit && svg.classList.contains('home-plan')) fit.disabled = !cam;
  }
  function planSVG() { return document.querySelector('#app .home-plan'); }

  /* Mi van az alaprajznak ezen a pontján (képernyő)? { room, wall, op, at: a fal bal sarkától, item: a szoba helye a rajzon }; csak ami eltalálható, vagy null.
     A fal sávja legalább 44 képpont széles. Kicsinek látszó szobában a sáv nagyobb része kívülre esik, hogy a szoba közepe a szobáé maradjon. */
  var BAND = 44;
  function pick(svg, sx, sy) {
    var S = sizeOf(svg), k = camOf(svg, S).k, m = pointAt(svg, S, sx, sy), lay = layout(ui.plan()), best = null, home = null;
    lay.rooms.forEach(function (it) {
      var s = it.shape, x = m.x - it.x, y = m.y - it.y, pts = s.corners.concat(s.walls[s.walls.length - 1].to), core = ET.roomCore(s), inner = Math.min(BAND / 2, Math.min(core.w, core.h) * k / 4), inside = false;
      pts.forEach(function (a, i) { var b = pts[(i + 1) % pts.length]; if (a.y > y !== b.y > y && x < a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y)) inside = !inside; });
      if (inside) home = { room: it.room, item: it };
      s.walls.forEach(function (w) {
        var dx = x - w.from.x, dy = y - w.from.y, along = dx * w.dir.x + dy * w.dir.y, on = Math.min(Math.max(along, 0), w.len), d = Math.hypot(dx - w.dir.x * on, dy - w.dir.y * on) * k;
        if (d <= (inside ? inner : BAND - inner) && (!best || d < best.d)) best = { d: d, inside: inside, room: it.room, item: it, wall: w, at: Math.round(on / 10) * 10, op: null, along: along };
      });
    });
    // a szoba belseje előbbre való, mint a szomszéd szoba kívülre eső sávja
    if (!best || home && home.room !== best.room) return home;
    best.at = Math.min(best.at, best.wall.len);
    var near = Infinity; best.room.openings.forEach(function (o) {
      if (o.wall !== best.wall.id || o.left === null) return;
      var w = o.width || 0, half = Math.max(w / 2, BAND / 2 / k), d = Math.abs(best.along - o.left - w / 2); if (d <= half && d < near) { near = d; best.op = o; }
    });
    return best;
  }

  // ---------- A fül ----------
  function roomRow(r) {
    var parts = [r.height === null ? 'belmagasság hiányzik' : 'belmagasság ' + metres(r.height), r.walls.length + ' fal'], bad = problem(r, ET.roomShape(r));
    Object.keys(ET.OPENINGS).forEach(function (type) {
      var n = r.openings.filter(function (o) { return o.type === type; }).length;
      if (n) parts.push(n + ' ' + ET.OPENINGS[type].name.toLowerCase());
    });
    var n = r.openings.filter(function (o) { return !o.type; }).length; if (n) parts.push(n + ' nyílás');
    return '<li><button type="button" class="room" data-act="room" data-id="' + ui.esc(r.id) + '"><b>' + ui.esc(roomName(r)) + '</b><span>' + ui.esc(parts.join(' · ')) + '</span></button>' +
      (bad ? '<p class="room-bad ' + bad.level + '">' + ui.esc(bad.text) + '</p>' : '') + r.openings.filter(function (o) { return ET.openingIssues(r, o).length; }).map(function (o) { return openingRow(r, o, true); }).join('') + '</li>';
  }
  // Egy nyílás a listában, a hibáival; megnyomva a szerkesztője nyílik. short: csak a neve és a hibája
  function openingRow(r, o, short) {
    var twin = !short && ET.twinOf(ui.plan().home, o.id), bad = ET.openingIssues(r, o), level = bad.some(function (x) { return x.level === 'error'; }) ? 'error' : bad.length ? 'warn' : '';
    return '<button type="button" class="op-row ' + level + (short ? ' short' : '') + '" data-act="op" data-room="' + ui.esc(r.id) + '" data-id="' + ui.esc(o.id) + '">' + (bad.length ? ui.ic(level === 'error' ? 'xc' : 'alert', 'sm') : '') +
      '<span class="tx"><b>' + ui.esc(openingLabel(r, o) + (twin ? ' → ' + label(ui.plan(), twin.room) : '')) + '</b>' + (short ? '' : '<span>' + ui.esc(openingText(r, o)) + '</span>') + bad.map(function (x) { return '<span class="why">' + ui.esc(upper(x.text)) + '</span>'; }).join('') + '</span></button>';
  }
  var ADD = function (p) {
    var text = draftOf(p.id).text.trim();
    return '<button class="btn primary big" data-act="dict">' + ui.ic('mic') + (text ? ' Diktálás folytatása' : ' Diktálás') + '</button>' + (text ? '<p class="note dict-left">Félbehagyott szöveg: „' + ui.esc(text.length > 70 ? text.slice(0, 70).trim() + '…' : text) + '”</p>' : '') +
      '<div class="room-add"><button class="btn" data-act="roomadd" data-shape="rect">' + ui.ic('plus', 'sm') + ' Téglalap szoba</button>' +
      '<button class="btn" data-act="roomadd" data-shape="walls">' + ui.ic('plus', 'sm') + ' Más alakú</button></div>';
  };
  // Az illesztés hibái és hiányai; megnyomva az az ajtó, igazítás vagy szoba nyílik meg, ahol javítható.
  function linkIssues(list) {
    return list.map(function (e) {
      return '<button type="button" class="op-row short ' + e.level + '" data-act="fit" data-link="' + ui.esc(e.link || '') + '" data-id="' + ui.esc(e.rooms[1]) + '">' + ui.ic(e.level === 'error' ? 'xc' : 'alert', 'sm') +
        '<span class="tx"><b>' + ui.esc(e.title) + '</b><span class="why">' + ui.esc(upper(e.text)) + '</span></span></button>';
    }).join('');
  }
  function planCard(p) {
    var lay = layout(p), groups = {}, n; if (!lay.rooms.length) return '';
    lay.rooms.forEach(function (o) { groups[o.group] = true; }); n = Object.keys(groups).length;
    return '<section class="card plan-card"><div class="plan-head"><div class="h2">Alaprajz</div><span class="plan-btns"><button class="btn" data-act="planfit">Egész lakás</button><button class="btn" data-act="home3d" data-key="act:home3d" aria-label="3D nézet">' + ui.ic('box', 'sm') + ' 3D</button></span></div>' +
      drawing(layoutSVG(lay), { x: 0, y: 0, w: lay.w, h: lay.h }, 'home-plan', 'Alaprajz: ' + lay.rooms.map(function (o) { return roomName(o.room); }).join(', ')) +
      (lay.issues.length ? '<div class="fit-list">' + linkIssues(lay.issues) + '</div>' : '') +
      '<p class="note">A méretek méterben. Két ujjal, gépen görgővel nagyítható és húzással mozgatható. A szoba közepére koppintva a szoba szerkeszthető, a falára koppintva ajtó, ablak vagy átjáró vehető fel. A meglévő ujjal nyomva tartva, egérrel rögtön arrébb húzható.<span class="plan-more" hidden> A ki nem férő méretek nagyítva látszanak.</span>' +
      (lay.rooms.length < 2 || n < 2 ? '' : n === lay.rooms.length ? ' A szobák még nincsenek egymáshoz illesztve: a közös ajtónál add meg, melyik szobába nyílik.' : ' Ami még nincs a többihez illesztve, külön áll.') + '</p></section>';
  }
  // „4 szoba · 5 ajtó · 3 ablak”; a közös ajtó egynek számít
  function totals(p) {
    var all = ET.homeOpenings(p.home), parts = [rooms(p).length + ' szoba'];
    Object.keys(ET.OPENINGS).forEach(function (t) { var n = all.filter(function (o) { return o.type === t; }).length; if (n) parts.push(n + ' ' + ET.OPENINGS[t].name.toLowerCase()); });
    return parts.join(' · ') + (all.some(function (o) { return o.twin; }) ? ' (a közös ajtó és átjáró egynek számít)' : '');
  }
  function tab(p) {
    var list = rooms(p); if (cam && cam.id !== p.id) cam = null;
    return planCard(p) + '<section class="card home-card"><div class="h2">' + (list.length ? 'Szobák' : 'Lakás') + '</div>' + (list.length
      ? '<p class="note totals">' + totals(p) + '</p><ul class="rooms">' + list.map(roomRow).join('') + '</ul>'
      : '<div class="empty-state home-empty">' + ui.ic('home') + '<b>Még nincs szoba ebben a tervben</b>' +
        '<span>Diktáld be a méreteket, vagy írd be kézzel: téglalapnál elég a hossz, a szélesség és a belmagasság, más alaknál falanként add meg.</span></div>') + ADD(p) + '</section>';
  }

  // ---------- A szoba szerkesztője ----------
  // A mező: 'room:name', 'room:height', 'room:length', 'room:width', 'room:len:<fal>', 'room:turn:<fal>', 'room:mode'
  function lengthF(s, label, key, mm) {
    var bad = s.bad && s.bad[key];
    return '<div class="lenf' + (bad !== undefined ? ' bad' : mm === null ? ' need' : '') + '">' +
      ui.inputF(label, key, bad !== undefined ? bad : mm === null ? '' : num(mm), { mode: 'decimal', unit: 'm', ph: '?', attrs: ' autocomplete="off"' + (bad !== undefined ? ' aria-invalid="true"' : '') }) + '</div>';
  }
  function badText(s) {
    var keys = Object.keys(s.bad || {}); if (!keys.length) return '';
    return '<p class="room-bad error" role="alert">Nem értem ezt a méretet: ' + ui.esc(keys.map(function (k) { return '„' + s.bad[k] + '”'; }).join(', ')) + '. Írd méterben, például 4,20. Addig a korábbi érték marad.</p>';
  }
  function fixHTML(r, bad) {
    var sides = bad.level === 'error' ? ET.closingFixes(r) : [];
    return '<article class="issue ' + bad.level + ' room-fix"><span class="ii">' + ui.ic(bad.level === 'error' ? 'xc' : 'alert', 'sm') + '</span><div class="ib"><b>' + ui.esc(bad.title) + '</b><p>' + ui.esc(bad.text.replace(bad.title + '. ', '')) + '</p>' +
      sides.map(function (side, i) {
        var list = side.walls.map(function (w) {
          return '<button class="chip" data-act="roomfix" data-wall="' + ui.esc(w.id) + '" data-to="' + w.to + '">' + upper(the(w.no)) + ' fal: ' + num(w.len) + ' → ' + metres(w.to) + '</button>';
        }).join('');
        return list ? '<p class="fix-q">' + (i ? 'És a másik irányban melyiket?' : 'Melyik falat javítsam? Ha nem vagy biztos benne, mérd újra.') + '</p><div class="chips">' + list + '</div>'
          : '<p class="fix-q">Egyetlen fal javítása itt nem elég. Ellenőrizd a hosszakat és a sarkok irányát.</p>';
      }).join('') + '</div></article>';
  }
  function wallRow(s, w, i, n) {
    var no = upper(the(i + 1)) + ' fal';
    return '<div class="wall" data-row="' + ui.esc(w.id) + '"><b>' + (i + 1) + '. fal</b>' + lengthF(s, no + ' hossza', 'room:len:' + w.id, w.len) +
      '<button class="icon-btn" data-act="walladd" data-after="' + ui.esc(w.id) + '" aria-label="Új fal ' + the(i + 1) + ' fal után">' + ui.ic('plus', 'sm') + '</button>' +
      '<button class="icon-btn" data-act="walldel" data-wall="' + ui.esc(w.id) + '" aria-label="' + no + ' törlése">' + ui.ic('trash', 'sm') + '</button>' +
      '<div class="turn' + (w.turn === null ? ' need' : '') + '">' + ui.segF((i === n - 1 && n > 3 ? 'A végén, az 1. fal felé' : 'A végén') + (w.turn === null ? ' – melyik irányba?' : ''), 'room:turn:' + w.id, w.turn, [{ v: 'bal', t: 'Balra fordul' }, { v: 'jobb', t: 'Jobbra fordul' }]) + '</div></div>';
  }
  // Egy szoba rajza a falak sorszámával; üres, ha még nincs mit rajzolni
  function miniPlan(r, bad, mark) {
    var path = ET.wallPath(r.walls); if (!path.walls.length) return '';
    var b = ET.roomBox(r, path);
    return drawing([roomSVG({ shape: path, x: 0, y: 0, problem: bad, numbers: true, of: r, sel: mark && mark.op, wall: mark && mark.wall })], { x: b.l, y: b.t, w: b.r - b.l, h: b.b - b.t }, 'room-plan', 'A szoba rajza');
  }
  function sheetView(p, s) {
    if (s.kind === 'dict') return dictView(p);
    if (s.kind === 'opening') return openingView(p, s);
    if (s.kind === 'align') return alignView(p, s);
    var r = find(p, s.id); if (!r) return null;
    if (!s.mode) s.mode = ET.isRect(r) ? 'rect' : 'walls'; // írás közben a szerkesztő fajtája nem vált át magától
    var shape = ET.roomShape(r), bad = problem(r, shape), rect = ET.isRect(r), byWall = !rect || s.mode === 'walls';
    var pre = miniPlan(r, bad) || '<div class="room-plan none">Az első méret után itt látszik a rajz.</div>';
    var size = byWall
      ? '<p class="note">A szobából a falra nézve haladj sorban jobbra. A szokásos sarok jobbra fordul, a szobába beugró sarok balra.</p>' + badText(s) +
        '<div class="walls">' + r.walls.map(function (w, i) { return wallRow(s, w, i, r.walls.length); }).join('') + '</div><button class="btn big" data-act="walladd">' + ui.ic('plus') + ' Következő fal</button>'
      : '';
    return {
      title: roomName(r),
      lead: '<div class="room-pre">' + pre + (bad && bad.level === 'error' ? '<button class="room-sum error" data-act="roomgo">' + ui.esc(bad.title) + ' – javítás' + ui.ic('down', 'sm') + '</button>'
          : '<div class="room-sum ' + (bad ? bad.level : '') + '">' + (bad ? ui.esc(bad.title) : 'Alapterület: <b>' + sqm(shape.area) + '</b>') + '</div>') + '</div>',
      body: '<section class="card">' + ui.inputF('Szoba neve', 'room:name', r.name, { ph: 'pl. Nappali' }) +
        (rect ? ui.segF('Méretek', 'room:mode', byWall ? 'walls' : 'rect', [{ v: 'rect', t: 'Téglalap' }, { v: 'walls', t: 'Falanként' }]) : '') +
        '<div class="' + (byWall ? '' : 'grid3') + '">' + (byWall ? '' : lengthF(s, 'Hossz', 'room:length', r.walls[0].len) + lengthF(s, 'Szélesség', 'room:width', r.walls[1].len)) +
        lengthF(s, 'Belmagasság', 'room:height', r.height) + '</div>' + (byWall ? '' : badText(s)) + size + '</section>' + (bad ? fixHTML(r, bad) : '') +
        '<section class="card ops"><div class="h2">Ajtók, ablakok, átjárók</div>' + (r.openings.length ? '<div class="op-list">' + r.openings.map(function (o) { return openingRow(r, o); }).join('') + '</div>' : '') +
        '<button class="btn" data-act="opadd">' + ui.ic('plus', 'sm') + ' Ajtó, ablak, átjáró</button></section>' + fitCard(p, r),
      foot: '<div class="sheet-foot three"><button class="btn danger" data-act="roomdel" data-key="act:Törlés">' + ui.ic('trash', 'sm') + '<span>Törlés</span></button>' +
        '<button class="btn" data-act="roomcopy" data-key="act:Másolás">' + ui.ic('copy', 'sm') + '<span>Másolás</span></button>' +
        '<button class="btn primary" data-act="close" data-key="act:Kész">' + ui.ic('check', 'sm') + '<span>Kész</span></button></div>'
    };
  }

  // ---------- Szobák illesztése ----------
  // A szoba szerkesztőjében: mi nincs rendben a helyével, és a kézi igazításai
  function fitCard(p, r) {
    var all = rooms(p); if (all.length < 2) return '';
    var bad = layout(p).issues.filter(function (e) { return e.rooms.indexOf(r.id) >= 0; }), mine = function (id) { return !!byId(r.walls, id); };
    return '<section class="card fit"><div class="h2">Helye a többi szobához képest</div>' + (bad.length ? '<div class="fit-list">' + linkIssues(bad) + '</div>' : '') +
      (p.home.links || []).filter(function (l) { return l.type === 'fal' && (mine(l.a) || mine(l.b)); }).map(function (l) {
        var o = all.filter(function (x) { return x !== r && x.walls.some(function (w) { return w.id === l.a || w.id === l.b; }); })[0];
        return '<button type="button" class="op-row" data-act="fit" data-link="' + ui.esc(l.id) + '"><span class="tx"><b>' + ui.esc(wallNo(r, mine(l.a) ? l.a : l.b) + '. fal → ' + label(p, o) + ', ' + wallNo(o, mine(l.a) ? l.b : l.a) + '. fal') + '</b><span>Kézi igazítás · falvastagság ' + (l.thick === null ? '?' : cm(l.thick)) + '</span></span></button>';
      }).join('') + '<p class="note">A közös ajtó magától a helyére teszi a szobát: az ajtónál add meg, melyik szobába nyílik. Ha nincs közös ajtó, két fal kézzel is egymáshoz igazítható.</p>' +
      '<button class="btn" data-act="alignnew">' + ui.ic('plus', 'sm') + ' Falhoz igazítás</button></section>';
  }
  // Falvastagság centiben. Üres: null; amit nem ért biztosan: undefined
  function readThick(v) {
    v = v.trim(); if (!v) return null; if (/^0([.,]0*)?\s*(m|cm|mm)?$/i.test(v)) return 0;
    var bare = /^[\d.,]+$/.test(v), mm = ET.readLength(bare ? v + ' cm' : v); return mm === undefined || bare && mm < 10 || mm > ET.THICK_MAX ? undefined : mm;
  }
  // key: a mező, act: a felajánlott vastagságok gombja
  function thickF(p, s, key, mm, act) {
    var bad = s.bad && s.bad[key], list = mm === null ? ET.knownThick(p.home).slice(0, 3) : [];
    return { field: '<div class="lenf' + (bad !== undefined ? ' bad' : mm === null ? ' need' : '') + '">' + ui.inputF('Falvastagság', key, bad !== undefined ? bad : mm === null ? '' : cm(mm).replace(' cm', ''), { mode: 'decimal', unit: 'cm', ph: '?', attrs: ' autocomplete="off"' + (bad !== undefined ? ' aria-invalid="true"' : '') }) + '</div>',
      offer: (bad !== undefined ? '<p class="room-bad error" role="alert">Ezt a falvastagságot nem értem. Írd centiben, például 12. Addig a korábbi érték marad.</p>' : '') +
        (list.length ? '<div class="field">Falvastagság, amit már megadtál<div class="chips">' + list.map(function (v) { return '<button type="button" class="chip" data-act="' + act + '" data-mm="' + v + '">' + cm(v) + '</button>'; }).join('') + '</div></div>' : '') };
  }
  function wallChips(r, act, on) {
    return '<div class="chips">' + r.walls.map(function (w, i) { return '<button type="button" class="chip pick" data-act="' + act + '" data-wall="' + ui.esc(w.id) + '" aria-pressed="' + (w.id === on) + '">' + (i + 1) + '. fal' + (w.len === null ? '' : ' · ' + num(w.len)) + '</button>'; }).join('') + '</div>';
  }

  // A közös adat, amiben a két oldal eltér: kérdés és a két válasz, a nyitott szobából nézve
  var DIFF = { type: 'Melyik a jó: ajtó vagy átjáró?', width: 'A szélessége a két oldalon más. Melyik a jó?', height: 'A magassága a két oldalon más. Melyik a jó?', hinge: 'Innen nézve melyik oldalon van a pánt?', swing: 'Merre nyílik?' };
  function diffText(k, v) { return k === 'type' ? ET.OPENINGS[v].name : k === 'hinge' ? (v === 'bal' ? 'Bal oldalon' : 'Jobb oldalon') : k === 'swing' ? (v === 'be' ? 'Ebbe a szobába' : 'Innen kifelé') : metres(v); }
  // Az ajtó szerkesztőjében: melyik szobába nyílik, és hol van a túloldalról mérve. s.join: a kiválasztott, de még össze nem kötött szoba
  function joinCard(p, s, r, o) {
    var others = rooms(p).filter(function (x) { return x !== r; }); if (o.type !== 'ajto' && o.type !== 'atjaro' || !others.length) return '';
    var t = ET.twinOf(p.home, o.id), to = s.join && byId(others, s.join), html = '<section class="card join">' +
      ui.selectF(o.type === 'ajto' ? 'Melyik szobába nyílik?' : 'Melyik szobába vezet?', 'room:op:to', to ? to.id : t ? t.room.id : '', [{ v: '', t: 'Nincs megadva, vagy a lakásból ki' }].concat(others.map(function (x) { return { v: x.id, t: label(p, x) }; })));
    if (to) {
      var free = to.openings.filter(function (x) { return x.type !== 'ablak' && !ET.twinOf(p.home, x.id); });
      return html + (free.length ? '<div class="field">Már felvetted ott? Koppints rá:<div class="chips">' + free.map(function (x) {
          return '<button type="button" class="chip pick" data-act="opjoin" data-op="' + ui.esc(x.id) + '">' + ui.esc(openingLabel(to, x) + (x.width === null ? '' : ' · ' + num(x.width) + ' széles')) + '</button>'; }).join('') + '</div></div>' : '') +
        '<div class="field need">' + ui.esc((free.length ? 'Ha még nincs felvéve, melyik' : 'Melyik') + ' falon van ott? (' + label(p, to) + ')') + (to.walls.length ? wallChips(to, 'opjoinwall') : '<p class="note">Előbb annak a szobának a falai kellenek.</p>') + '</div>' +
        '<button type="button" class="btn" data-act="opjoinno">' + ui.ic('x', 'sm') + ' Mégse</button></section>';
    }
    if (!t) return html + '<p class="note">Ha megadod, a két szoba a rajzon a közös ajtónál összeillik.</p></section>';
    var th = thickF(p, s, 'room:op:thick', t.link.thick, 'opthick'), name = label(p, t.room), n = wallNo(t.room, t.opening.wall), code = {};
    var bad = layout(p).issues.filter(function (e) { if (e.link === t.link.id) code[e.code] = true; return e.link === t.link.id && e.code === 'hurok' || e.code === 'atfed' && (e.rooms.indexOf(r.id) >= 0 || e.rooms.indexOf(t.room.id) >= 0); });
    return html + '<button type="button" class="op-row twin" data-act="optwin"><span class="tx"><b>' + ui.esc('A túloldal: ' + name + (n ? ', ' + n + '. fal' : ', a fal még nincs megadva')) + '</b><span>Megnyitás onnan nézve</span></span></button>' +
      ET.twinDiffs(o, t.opening).map(function (d) {
        return '<div class="field need">' + DIFF[d.key] + '<div class="chips">' + [['here', 'itt'], ['there', 'ott']].map(function (x) { return '<button type="button" class="chip pick" data-act="opdiff" data-k="' + d.key + '" data-side="' + x[0] + '">' + ui.esc(d[x[0]] === null ? 'Nem ismert' : diffText(d.key, d[x[0]])) + ' <small>' + x[1] + ' felvéve</small></button>'; }).join('') + '</div></div>';
      }).join('') +
      '<div class="grid2">' + lengthF(s, 'Ott a bal saroktól', 'room:op:tleft', t.opening.left) + th.field + '</div>' + whyText(s, true) + th.offer +
      '<p class="note">„Ott”: a másik szobából a falra nézve, a bal saroktól az ajtó bal széléig.</p>' +
      bad.map(function (e) { return '<p class="room-bad ' + e.level + '">' + ui.esc(e.code === 'hurok' ? upper(e.text) : e.title + ': ' + e.text) + '</p>'; }).join('') +
      '<button type="button" class="btn" data-act="opunlink">Összekötés bontása</button></section>';
  }
  // A nem elfogadott beírások oka. link: az összekötés mezőié, különben a többié
  function whyText(s, link) {
    return Object.keys(s.why || {}).filter(function (k) { return /:(tleft|thick)$/.test(k) === !!link && k !== 'room:op:thick'; }).map(function (k) { return s.why[k]; }).filter(function (x, i, l) { return l.indexOf(x) === i; })
      .map(function (x) { return '<p class="room-bad error" role="alert">' + ui.esc(x) + ' Addig a korábbi érték marad.</p>'; }).join('');
  }

  /* Kézi igazítás, s = { kind: 'align', id: az a szoba, link: a kötés, ha már megvan, d: { a, room, b, end, shift, thick } a beírt adatok, back }.
     A kötés akkor kerül a tervbe, amikor a két fal és a közös végük is megvan; onnantól minden módosítás rögtön érvényes. */
  function alignReady(d) { return !!(d.a && d.b && d.end); }
  function alignView(p, s) {
    var r = find(p, s.id), l = s.link ? byId(p.home && p.home.links || [], s.link) : null; if (!r || s.link && !l) return null; editing = s;
    if (l && (!s.d || alignReady(s.d))) s.d = { a: l.a, b: l.b, room: rooms(p).filter(function (x) { return byId(x.walls, l.b); })[0].id, end: l.end, shift: l.shift || 0, thick: l.thick };
    var d = s.d, to = d.room && find(p, d.room), lay = l && alignReady(d) ? ET.homeLayout([r, to], [l]) : null, pre, others = rooms(p).filter(function (x) { return x !== r; });
    if (lay && lay.rooms.length === 2 && lay.rooms[0].group === lay.rooms[1].group) pre = drawing(layoutSVG(lay, { numbers: true, wall: d.a }), { x: 0, y: 0, w: lay.w, h: lay.h }, 'room-plan', 'A két szoba egymáshoz igazítva');
    else pre = miniPlan(r, problem(r, ET.roomShape(r)), { wall: d.a });
    var th = thickF(p, s, 'room:al:thick', d.thick, 'althick'), bad = l ? layout(p).issues.filter(function (e) { return e.link === l.id && e.code !== 'vastagsag' || e.code === 'atfed' && (e.rooms.indexOf(r.id) >= 0 || e.rooms.indexOf(d.room) >= 0); }) : [];
    return {
      title: 'Falhoz igazítás – ' + roomName(r), lead: pre ? '<div class="room-pre">' + pre + '</div>' : '',
      body: bad.map(function (e) { return '<article class="issue ' + e.level + ' one"><span class="ii">' + ui.ic(e.level === 'error' ? 'xc' : 'alert', 'sm') + '</span><div class="ib"><p>' + ui.esc(e.link ? upper(e.text) : e.title + ': ' + e.text) + '</p></div></article>'; }).join('') +
        '<section class="card"><div class="field' + (d.a ? '' : ' need') + '">' + ui.esc(roomName(r)) + ': melyik fala?' + wallChips(r, 'ala', d.a) + '</div>' +
        ui.selectF('Melyik szobához?', 'room:al:room', d.room || '', [{ v: '', t: 'Válassz szobát' }].concat(others.map(function (x) { return { v: x.id, t: label(p, x) }; }))) +
        (to ? '<div class="field' + (d.b ? '' : ' need') + '">' + ui.esc(label(p, to)) + ': melyik fala van a túloldalon?' + wallChips(to, 'alb', d.b) + '</div>' : '') + '</section>' +
        '<section class="card">' + needSeg(ui.segF('Melyik végük van egy vonalban, innen nézve?', 'room:al:end', d.end, [{ v: 'bal', t: 'A bal végük' }, { v: 'jobb', t: 'A jobb végük' }]), !d.end) +
        '<div class="grid2">' + lengthF(s, 'Eltolás', 'room:al:shift', Math.abs(d.shift)) + th.field + '</div>' + (d.shift ? ui.segF('Merre van eltolva a másik szoba?', 'room:al:dir', d.shift < 0 ? 'bal' : 'jobb', [{ v: 'bal', t: 'Balra' }, { v: 'jobb', t: 'Jobbra' }]) : '') +
        (s.bad && s.bad['room:al:shift'] !== undefined ? '<p class="room-bad error" role="alert">Nem értem ezt a méretet: „' + ui.esc(s.bad['room:al:shift']) + '”. Írd méterben, például 0,50. Addig a korábbi érték marad.</p>' : '') + th.offer +
        '<p class="note">Állj be gondolatban ebbe a szobába, és nézz a falra. A 0 eltolás azt jelenti, hogy a két fal vége pontosan egy vonalban van.</p></section>',
      foot: '<div class="sheet-foot ' + (l ? 'two' : 'one') + '">' + (l ? '<button class="btn danger" data-act="alignoff" data-key="act:Bontás">' + ui.ic('trash', 'sm') + '<span>Bontás</span></button>' : '') +
        '<button class="btn' + (l ? ' primary' : '') + '" data-act="alignback" data-key="act:Kész">' + ui.ic(l ? 'check' : 'x', 'sm') + '<span>' + (l ? 'Kész' : 'Mégse') + '</span></button></div>'
    };
  }
  function alignSet(s, set) {
    var k; for (k in set) s.d[k] = set[k];
    var d = s.d, data = { a: d.a, b: d.b, end: d.end, shift: d.shift, thick: d.thick }; if (!alignReady(d)) { ui.render(); return; }
    change(s.id, function (r, p) {
      var l = s.link && byId(p.home.links, s.link), n = 0; if (!l) { s.link = ET.linkWalls(p.home, data).id; cam = null; n++; }
      else for (var k in data) if (l[k] !== data[k]) { l[k] = data[k]; n++; }
      if (set.thick !== undefined && set.thick !== null && p.home.thick !== set.thick) { p.home.thick = set.thick; n++; } return n > 0;
    });
  }
  function alignField(s, key, v) {
    var full = 'room:al:' + key, mm; s.bad = s.bad || {};
    if (key === 'room') { alignSet(s, { room: v || null, b: null }); return; }
    if (key === 'end') { alignSet(s, { end: v }); return; }
    if (key === 'dir') { alignSet(s, { shift: Math.abs(s.d.shift) * (v === 'bal' ? -1 : 1) }); return; }
    mm = key === 'thick' ? readThick(v) : !v.trim() ? 0 : readField('left', v); delete s.bad[full];
    if (mm === undefined) { s.bad[full] = v; ui.render(); return; }
    alignSet(s, key === 'thick' ? { thick: mm } : { shift: s.d.shift < 0 ? 0 - mm : mm });
  }
  function fitClick(act, el) {
    var s = ui.sheet(), p = ui.plan(), wall = el.getAttribute('data-wall'), back = s && (s.kind === 'room' ? s.id : null);
    switch (act) {
      case 'fit': { // egy hiba vagy igazítás a listából
        var l = byId(p.home.links || [], el.getAttribute('data-link')), key = l && l.type === 'fal' ? 'walls' : 'openings', r = l && rooms(p).filter(function (x) { return byId(x[key], l.a); })[0];
        if (!l) ui.openSheet({ kind: 'room', id: el.getAttribute('data-id') });
        else if (l.type === 'fal') ui.openSheet({ kind: 'align', id: r.id, link: l.id, back: back });
        else {
          var own = back && find(p, back), side = own && byId(own.openings, l.b) ? l.b : l.a; if (side === l.b) r = own; // a nyitott szoba felőli oldal
          ui.openSheet({ kind: 'opening', id: r.id, op: side, back: !!back }); var j = document.querySelector('#sheet .join'); if (j) j.scrollIntoView({ block: 'start' });
        } break;
      }
      case 'alignnew': ui.openSheet({ kind: 'align', id: s.id, back: s.id, d: { a: null, room: null, b: null, end: null, shift: 0, thick: null } }); break;
      case 'alignback': leaveOpening(); if (s.back) ui.openSheet({ kind: 'room', id: s.back }); else ui.closeSheet(); break;
      case 'ala': alignSet(s, { a: wall }); break;
      case 'alb': alignSet(s, { b: wall }); break;
      case 'althick': if (s.bad) delete s.bad['room:al:thick']; alignSet(s, { thick: Number(el.getAttribute('data-mm')) }); break;
      case 'alignoff': {
        var id = s.link, to = s.back; s.bad = {};
        if (change(s.id, function (r, p) { p.home.links = p.home.links.filter(function (x) { return x.id !== id; }); })) { cam = null; if (to) ui.openSheet({ kind: 'room', id: to }); else ui.closeSheet(); ui.toast('Igazítás bontva. Visszavonható.'); } break;
      }
    }
  }

  // ---------- A nyílás szerkesztője ----------
  /* s = { kind: 'opening', id: a szoba, op: a nyílás (hiányzik, amíg a fajtáját nem választották ki), wall, at: a megkoppintott fal és hely,
           tap: a helye még csak a koppintásból van, itt a közepe, back: a szoba szerkesztőjéből nyílt,
           bad: a nem elfogadott beírások mezőnként, why: az okuk, wait: ezek közül a mérete már érthető,
           join: a túloldalnak kiválasztott, még össze nem kötött szoba }
     A mező: 'room:op:type', 'room:op:wall:<fal>', 'room:op:left', 'room:op:width', 'room:op:height', 'room:op:sill', 'room:op:hinge', 'room:op:swing',
     a közös ajtónál 'room:op:to': a másik szoba, 'room:op:tleft': a helye a túloldalról, 'room:op:thick': falvastagság */
  var editing = null; // a nyitott nyílásszerkesztő; bezáráskor innen tudjuk, maradt-e el nem fogadott beírás
  function needSeg(html, need) { return need ? '<div class="need-seg">' + html + '</div>' : html; }
  function doubtText(r, o) {
    var L = ET.DICT_LIMITS, list = [];
    if (o.width !== null && (o.width < L.width.min || o.width > L.width.max)) list.push('szélesség ' + metres(o.width));
    if (o.height !== null && r.height === null && o.height > L.height.max) list.push('magasság ' + metres(o.height));
    return list.length ? '<p class="room-bad warn">Biztosan ennyi: ' + list.join(', ') + '? A méreteket méterben írd, például 0,90.</p>' : '';
  }
  function openingView(p, s) {
    var r = find(p, s.id), o = r && s.op ? byId(r.openings, s.op) : null; if (!r || s.op && !o) return null; editing = s;
    var n = wallNo(r, o ? o.wall : s.wall), shape = ET.roomShape(r), pre = miniPlan(r, problem(r, shape), { op: s.op, wall: o ? o.wall : s.wall });
    if (!o) return {
      title: (n ? n + '. fal' : 'Új nyílás') + ' – ' + roomName(r), lead: pre ? '<div class="room-pre">' + pre + '</div>' : '',
      body: '<section class="card"><div class="h2">Mit vegyek fel ide?</div><div class="op-types">' + Object.keys(ET.OPENINGS).map(function (k) { return '<button class="btn big" data-act="opnew" data-type="' + k + '">' + ET.OPENINGS[k].name + '</button>'; }).join('') + '</div>' +
        '<p class="note">' + (n ? 'Oda kerül, ahová koppintottál. A pontos helyét és a méretét utána írhatod be.' : 'A falat, a helyét és a méretét utána adhatod meg.') + '</p></section>' + (s.back ? '' : '<button class="btn" data-act="opback">' + ui.ic('edit', 'sm') + ' Inkább a szobát szerkesztem</button>'),
      foot: '<div class="sheet-foot one"><button class="btn" data-act="' + (s.back ? 'opback' : 'close') + '" data-key="act:Mégse">' + ui.ic('x', 'sm') + '<span>Mégse</span></button></div>'
    };
    var len = n ? r.walls[n - 1].len : null, right = len !== null && o.left !== null && o.width !== null ? len - o.left - o.width : null, bad = ET.openingIssues(r, o);
    function L(label, key, mm) { return lengthF(s, label, 'room:op:' + key, mm === undefined ? null : mm); }
    return {
      title: openingName(o) + ' – ' + roomName(r), lead: pre ? '<div class="room-pre">' + pre + '</div>' : '',
      body: bad.map(function (x) { return '<article class="issue ' + x.level + ' one"><span class="ii">' + ui.ic(x.level === 'error' ? 'xc' : 'alert', 'sm') + '</span><div class="ib"><p>' + ui.esc(upper(x.text)) + '</p></div></article>'; }).join('') +
        '<section class="card">' + needSeg(ui.segF('Fajta', 'room:op:type', o.type, Object.keys(ET.OPENINGS).map(function (k) { return { v: k, t: ET.OPENINGS[k].name }; })), !o.type) +
        '<div class="grid2">' + L('Bal saroktól', 'left', o.left) + L('Szélesség', 'width', o.width) + L('Magasság', 'height', o.height) + (o.type === 'ablak' ? L('Parapet', 'sill', o.sill) : '') + '</div>' +
        whyText(s) + doubtText(r, o) +
        '<p class="note">' + (s.tap !== undefined ? 'A helye most a koppintásból van, csak hozzávetőleges: írd be a mértet. ' : '') + 'A bal saroktól a nyílás bal széléig mérj, a szobából a falra nézve.' + (right !== null && right >= 0 ? ' A jobb saroktól így ' + metres(right) + '.' : '') + (o.type === 'ablak' ? ' A parapet a kész padlótól az ablak aljáig ér.' : '') + '</p></section>' +
        (o.type === 'ajto' ? '<section class="card">' + needSeg(ui.segF('Pánt, a szobából nézve', 'room:op:hinge', o.hinge, [{ v: 'bal', t: 'Bal oldalon' }, { v: 'jobb', t: 'Jobb oldalon' }]), !o.hinge) +
          needSeg(ui.segF('Merre nyílik', 'room:op:swing', o.swing, [{ v: 'be', t: 'Ebbe a szobába' }, { v: 'ki', t: 'Innen kifelé' }]), !o.swing) + '</section>' : '') + joinCard(p, s, r, o) +
        '<section class="card"><div class="field' + (n ? '' : ' need') + '">Melyik falon van?<div class="chips">' + r.walls.map(function (w, i) {
          return '<button class="chip" data-act="opwall" data-wall="' + ui.esc(w.id) + '" aria-pressed="' + (w.id === o.wall) + '">' + (i + 1) + '. fal' + (w.len === null ? '' : ' · ' + num(w.len)) + '</button>';
        }).join('') + '</div>' + (r.walls.length ? '' : 'Előbb a szoba falai kellenek.') + '</div></section>',
      foot: '<div class="sheet-foot two"><button class="btn danger" data-act="opdel" data-key="act:Törlés">' + ui.ic('trash', 'sm') + '<span>Törlés</span></button>' +
        '<button class="btn primary" data-act="' + (s.back ? 'opback' : 'close') + '" data-key="act:Kész">' + ui.ic('check', 'sm') + '<span>Kész</span></button></div>'
    };
  }
  // Bezáráskor az el nem fogadott beírás ne tűnjön el szó nélkül
  function leaveOpening() {
    var s = editing, keys = s && Object.keys(s.bad || {}) || []; editing = null; if (!keys.length) return;
    ui.toast('Nem került a tervbe: ' + keys.map(function (k) { return '„' + s.bad[k] + '”'; }).join(', ') + '. ' + (s.why && s.why[keys[0]] || 'Nem értem ezt a méretet.'), 7000);
  }

  function readField(key, v) { return /^(left|sill)$/.test(key) && /^0([.,]0*)?\s*(m|cm|mm)?$/i.test(v.trim()) ? 0 : ET.readLength(v); } // csak ez a kettő lehet nulla
  /* A beírt méretek (set) a nyíláson, ha így a helyére kerülhet: { set }, különben { why }. Olyan hely és méret, amellyel a falról lelógna
     vagy másik nyílásba érne, nem kerülhet a tervbe. */
  function tryOpening(s, r, o, set) {
    var x = ET.util.clone(o), place = set.left !== undefined || set.width !== undefined, tall = set.height !== undefined || set.sill !== undefined, key;
    set = ET.util.clone(set);
    if (s.tap !== undefined && set.width && set.left === undefined) { // a megkoppintott hely a nyílás közepe legyen
      x.width = set.width; var at = ET.slideOpening(r, x, Math.round((s.tap - set.width / 2) / 10) * 10); if (at !== null) set.left = at;
    }
    for (key in set) x[key] = set[key];
    var e = ET.openingIssues(r, x).filter(function (i) { return place && /^(lelog|utkozik)$/.test(i.code) || tall && i.code === 'magas'; })[0]; if (!e) return { set: set };
    if (e.code === 'magas') return { why: 'Így ' + e.text.replace(/\.$/, '') + ' (' + metres(r.height) + ').' };
    var free = ET.freeSpots(r, x.wall, x.id), hint = '';
    if (set.width && set.left === undefined) {
      var g = x.left === null ? free : free.filter(function (f) { return x.left >= f.from && x.left < f.to; }), most = g.reduce(function (m, f) { return Math.max(m, f.to - (s.tap === undefined && x.left !== null ? x.left : f.from)); }, 0);
      if (most) hint = (s.tap === undefined && x.left !== null ? 'Itt' : 'Ezen a falon') + ' legfeljebb ' + metres(most) + ' széles fér el.';
    } else {
      var ok = free.filter(function (f) { return f.to - f.from >= (x.width || 0); }).map(function (f) { return num(f.from) + '–' + num(f.to - (x.width || 0)); });
      hint = ok.length ? 'A bal saroktól ennyire lehet: ' + ok.join(', ') + ' m.' : 'Ezen a falon ekkora nem fér el.';
    }
    return { why: 'Így ' + e.text + (hint ? ' ' + hint : '') };
  }
  // A közös ajtó új mérete a túloldalon is elférjen; különben az ok
  function twinWhy(t, set) {
    if (!t || set.width === undefined && set.height === undefined) return null; var x = ET.util.clone(t.opening), k; for (k in set) if (k === 'width' || k === 'height') x[k] = set[k];
    var e = ET.openingIssues(t.room, x).filter(function (i) { return set.width !== undefined && /^(lelog|utkozik)$/.test(i.code) || set.height !== undefined && i.code === 'magas'; })[0];
    return e ? 'A túloldalon (' + roomName(t.room) + ') így ' + e.text : null;
  }
  // A túloldal és a falvastagság mezői
  function linkField(s, t, key, v) {
    var full = 'room:op:' + key, mm = key === 'thick' ? readThick(v) : readField('left', v); s.bad = s.bad || {}; s.why = s.why || {}; delete s.bad[full]; delete s.why[full];
    function no(why) { s.bad[full] = v; s.why[full] = why; ui.render(); }
    if (key === 'thick') { if (mm === undefined) no('A falvastagságot centiben írd, például 12.'); else putThick(s, mm); return; }
    if (mm === undefined) { no('Nem értem ezt a méretet: „' + v + '”. Írd méterben, például 0,90.'); return; }
    var got = tryOpening({}, t.room, t.opening, { left: mm }); if (!got.set) { no('A túloldalon: ' + got.why.charAt(0).toLowerCase() + got.why.slice(1)); return; }
    change(t.room.id, function (r) { var x = byId(r.openings, t.opening.id); if (x.left === mm) return false; x.left = mm; });
  }
  function putThick(s, mm) {
    change(s.id, function (r, p) { var l = ET.twinOf(p.home, s.op).link; if (l.thick === mm) return false; l.thick = mm; if (mm !== null) p.home.thick = mm; });
  }
  function unlink(s) {
    var other = null; s.join = null; s.bad = {}; s.why = {}; s.wait = {};
    if (change(s.id, function (r, p) { var t = ET.twinOf(p.home, s.op); if (!t) return false; other = roomName(t.room); p.home.links.splice(p.home.links.indexOf(t.link), 1); })) { cam = null; ui.toast('Összekötés bontva. A nyílás mindkét szobában megmaradt (' + roomName(find(ui.plan(), s.id)) + ', ' + other + '), most kettőnek számít.', 6000); }
  }
  function openingField(s, key, v) {
    var r = find(ui.plan(), s.id), o = r && byId(r.openings, s.op); if (!o) return; var twin = ET.twinOf(ui.plan().home, s.op);
    // a közös ajtó mérete és nyitása a túloldalon is változik, a helye nem
    function put(set) { change(s.id, function (r, p) { var x = byId(r.openings, s.op), n = 0; for (var k in set) if (k === 'left' || k === 'sill' || set.type === 'ablak') { if ((x[k] === undefined ? null : x[k]) !== set[k]) { x[k] = set[k]; n++; } } else if (ET.setShared(p.home, s.op, k, set[k])) n++; return n > 0; }); }
    if (key === 'to') {
      if (!v) { if (twin) unlink(s); else { s.join = null; ui.render(); } return; }
      s.join = twin && twin.room.id === v ? null : v; ui.render(); return;
    }
    if (key === 'tleft' || key === 'thick') { if (twin) linkField(s, twin, key, v); return; }
    if (key === 'type') { if (v === 'ablak' && twin) { s.join = null; cam = null; ui.toast('Ablak nem köt össze két szobát, ezért az összekötés megszűnt. Visszavonható.', 6000); } put(v === 'ablak' && o.sill === undefined ? { type: v, sill: null } : { type: v }); return; }
    if (key === 'hinge' || key === 'swing') { var one = {}; one[key] = v; put(one); return; }
    var mm = readField(key, v), full = 'room:op:' + key, set = {}, all; s.bad = s.bad || {}; s.why = s.why || {}; s.wait = s.wait || {};
    delete s.bad[full]; delete s.why[full]; delete s.wait[key];
    if (mm === undefined) { s.bad[full] = v; s.why[full] = 'Nem értem ezt a méretet: „' + v + '”. Írd méterben, például 0,90.'; ui.render(); return; }
    set[key] = mm; all = ET.util.clone(s.wait); all[key] = mm;
    // ami előbb nem fért el, az ezzel együtt már elférhet
    var got = tryOpening(s, r, o, all); if (!got.set) { got = tryOpening(s, r, o, set); all = set; }
    if (!got.set) { s.bad[full] = v; s.why[full] = got.why; s.wait[key] = mm; ui.render(); return; }
    var no = twinWhy(twin, got.set); if (no) { s.bad[full] = v; s.why[full] = no; s.wait[key] = mm; ui.render(); return; }
    Object.keys(all).forEach(function (k) { delete s.wait[k]; delete s.bad['room:op:' + k]; delete s.why['room:op:' + k]; });
    if (all.left !== undefined) delete s.tap;
    put(got.set);
  }
  function openingClick(act, el) {
    var s = ui.sheet(), wall = el.getAttribute('data-wall');
    switch (act) {
      case 'op': leaveOpening(); ui.openSheet({ kind: 'opening', id: el.getAttribute('data-room'), op: el.getAttribute('data-id'), back: !!s && s.kind === 'room' }); break;
      case 'opadd': ui.openSheet({ kind: 'opening', id: s.id, back: true }); break;
      case 'opback': leaveOpening(); ui.openSheet({ kind: 'room', id: s.id }); document.querySelector('#sheet .ops').scrollIntoView({ block: 'nearest' }); break;
      case 'opnew': {
        var made = null, r = find(ui.plan(), s.id), at = s.at === undefined ? null : s.at;
        if (change(s.id, function (r) { made = ET.newOpening(r, { type: el.getAttribute('data-type'), wall: s.wall || null, left: at }); r.openings.push(made); })) {
          var next = { kind: 'opening', id: r.id, op: made.id, back: s.back }; if (at !== null) next.tap = at; ui.openSheet(next);
        } break;
      }
      case 'opwall': {
        var lost = false; s.bad = {}; s.why = {}; s.wait = {};
        if (change(s.id, function (r) {
          var o = byId(r.openings, s.op); if (o.wall === wall) return false;
          o.wall = wall; lost = o.left !== null && ET.openingIssues(r, o).some(function (x) { return x.code === 'lelog' || x.code === 'utkozik'; }); if (lost) o.left = null; // a régi helyén itt nem fér el: a helyét újra kérdezi
        })) { delete s.tap; if (lost) ui.toast('Ezen a falon a régi helyén nem fér el. Add meg, milyen messze van a bal saroktól.', 6000); } break;
      }
      case 'opdel': {
        var room = s.id, back = s.back, both = false; s.bad = {}; s.wait = {};
        if (change(room, function (r, p) {
          var o = byId(r.openings, s.op), t = ET.twinOf(p.home, s.op); if (!o) return false; r.openings.splice(r.openings.indexOf(o), 1);
          if (t) { both = true; t.room.openings.splice(t.room.openings.indexOf(t.opening), 1); } // a közös ajtó egy ajtó
        })) {
          if (back) ui.openSheet({ kind: 'room', id: room }); else ui.closeSheet(); ui.toast((both ? 'A közös ajtó mindkét szobából törölve' : 'Törölve') + ' – a visszavonás gombbal visszahozhatod.');
        } break;
      }
      case 'opjoin': case 'opjoinwall': {
        var op = el.getAttribute('data-op'), made2 = null;
        if (change(s.id, function (r, p) { made2 = op ? ET.linkDoors(p.home, s.op, op) : ET.linkToWall(p.home, s.op, wall); return !!made2; })) {
          s.join = null; cam = null; ui.now(); document.querySelector('#sheet .join').scrollIntoView({ block: 'start' });
        } break;
      }
      case 'opjoinno': s.join = null; ui.render(); break;
      case 'opunlink': unlink(s); break;
      case 'optwin': { var tw = ET.twinOf(ui.plan().home, s.op); leaveOpening(); ui.openSheet({ kind: 'opening', id: tw.room.id, op: tw.opening.id }); document.querySelector('#sheet .sheet-body').scrollTop = 0; break; }
      case 'opthick': if (s.bad) { delete s.bad['room:op:thick']; delete s.why['room:op:thick']; } putThick(s, Number(el.getAttribute('data-mm'))); break;
      case 'opdiff': {
        var k = el.getAttribute('data-k'), t = ET.twinOf(ui.plan().home, s.op), me = byId(find(ui.plan(), s.id).openings, s.op), d = ET.twinDiffs(me, t.opening).filter(function (x) { return x.key === k; })[0], set = {}, no; if (!d) break;
        set[k] = d[el.getAttribute('data-side')]; no = twinWhy(t, set) || twinWhy({ room: find(ui.plan(), s.id), opening: me }, set); if (no) { ui.toast(no.replace('A túloldalon (', 'Ezzel nem fér el (').replace(') így ', '): ') + ' Előbb a helyét javítsd.', 7000); break; }
        change(s.id, function (r, p) { return ET.setShared(p.home, s.op, k, set[k]); }); break;
      }
    }
  }

  // ---------- Diktálás ----------
  /* A piszkozat: { text, fixes: javítások (js/home-speech.js), prev: az utoljára felvett vagy törölt { text, fixes } }. Tervenként, a terven kívül
     tárolódik, minden leütés után, még az értelmezés előtt: így bezárás, újratöltés vagy hiba után is megmarad. A tervbe csak a „Rendben” ír. */
  var drafts = {}; // ha a böngésző nem tud menteni, amíg a program nyitva van, innen folytatható
  function draftOf(id) {
    var d = drafts[id] || ui.store.get('et.dict.' + id) || {};
    return (drafts[id] = { text: typeof d.text === 'string' ? d.text : '', fixes: Array.isArray(d.fixes) ? d.fixes : [], prev: d.prev && d.prev.text ? d.prev : null });
  }
  function keepDraft(id, d) { drafts[id] = d; if (d.text || d.prev) ui.store.set('et.dict.' + id, d); else ui.store.del('et.dict.' + id); }
  function forgetDraft(id) { delete drafts[id]; ui.store.del('et.dict.' + id); }
  // A képernyőn lévő előnézet: { said: ET.readSpeech, now: ET.applyFixes, open: kézzel megnyitott, bad: nem értett beírás, kérdésenként }
  var dict = null;

  var FACT = { name: 'Név', height: 'Magasság', left: 'Bal saroktól', width: 'Szélesség', sill: 'Parapet', type: 'Fajta', wall: 'Fal', walls: 'Méret' };
  var DIM = { height: 1, sill: 1 }; // ha nem hangzott el, csak halványan látszik
  function isLength(key) { return /^(len|height|left|width|sill)$/.test(key); }
  function quiet(q) { return q.code === 'hianyzik' && DIM[q.key] === 1; }
  function answered(i) { var f = dict.now.answers[i]; return !!f && (f.key !== 'walls' || f.value.indexOf(null) < 0); }
  function valueText(key, v) {
    return v === null || v === '' ? '?' : isLength(key) ? metres(v) : key === 'wall' ? v + 1 + '. fal' : key === 'type' ? ET.OPENINGS[v].name : key === 'turn' ? v + 'ra' :
      key === 'walls' ? v.map(function (x) { return x === null ? '?' : num(x); }).join(' × ') + ' m' : String(v);
  }
  // A választható értékek; fal helyett a sorszáma, mert az azonosítója minden értelmezéskor más
  function choices(q) {
    if (q.key !== 'wall') return q.options;
    var room = dict.said.rooms.map(function (r) { return r.id; }).indexOf(q.room), was = dict.said.rooms[room].walls.map(function (w) { return w.id; });
    return q.options.length ? q.options.map(function (o) { return { value: was.indexOf(o.value), text: o.text }; }) : dict.now.rooms[room].walls.map(function (_, i) { return { value: i, text: i + 1 + '. fal' }; });
  }
  // A gépelt méretre is rákérdez, ha hihetetlen; amit a felajánlottak közül választott, arra nem
  function odd(q, v) {
    if (q.key === 'walls') return v.some(function (x) { return odd({ key: 'len', options: [] }, x); });
    if (q.options.some(function (o) { return o.value === v; })) return false;
    var L = ET.DICT_LIMITS, lim = q.key === 'len' ? L.wall : q.key === 'height' && q.items[0] === q.room ? L.height : q.key === 'width' ? L.width : null; return !!lim && (v < lim.min || v > lim.max);
  }

  // Egy adat: rendben lévő (szöveg), megválaszolt vagy halvány (gomb), kérdéses (nyitott doboz a válaszokkal)
  function fact(label, value, i) {
    var q = dict.said.questions[i], f = q && dict.now.answers[i]; if (q) dict.shown[i] = true;
    if (!q) return '<span class="fact"><i>' + ui.esc(label) + '</i> <b>' + ui.esc(value) + '</b></span>';
    if (!dict.open[i] && (answered(i) || quiet(q))) {
      return '<button type="button" class="fact ' + (f ? 'fixed' : 'quiet') + '" data-act="dictopen" data-q="' + i + '"><i>' + ui.esc(label) + '</i> <b>' + (f ? ui.esc(valueText(f.key, f.value)) + '</b>' + (odd(q, f.value) ? ' <em>Biztosan ennyi? Méterben írd.</em>' : '') + ui.ic('edit', 'sm') : 'nem hangzott el</b>') + '</button>';
    }
    var list = choices(q), typed = f && !list.some(function (o) { return o.value === f.value; }), sizes = q.key === 'walls' && q.code === 'hianyzik' && !dict.said.rooms.filter(function (r) { return r.id === q.room; })[0].walls.length;
    var free = isLength(q.key) || q.key === 'name', html = '<div class="ask' + (quiet(q) ? ' quiet' : '') + '" data-ask="' + i + '"><p><b>' + ui.esc(q.text) + '</b>' + (q.code !== 'hianyzik' ? ' <q>' + ui.esc(q.quote) + '</q>' : '') + '</p>';
    function input(name, k, v, unit) {
      var bad = dict.bad[i + ':' + k];
      return '<div class="lenf' + (bad !== undefined ? ' bad' : '') + '">' + ui.inputF(name, 'dict:' + i + ':' + k, bad !== undefined ? bad : v, unit ? { mode: 'decimal', unit: 'm', ph: '?', attrs: ' autocomplete="off"' } : { ph: 'pl. Nappali', attrs: ' autocomplete="off"' }) + '</div>';
    }
    if (list.length) {
      html += '<div class="chips">' + list.map(function (o, k) { return '<button type="button" class="chip" data-act="dictpick" data-q="' + i + '" data-o="' + k + '" aria-pressed="' + !!(f && f.value === o.value) + '">' + ui.esc(o.text) + '</button>'; }).join('') +
        (free && !typed && !dict.open[i] ? '<button type="button" class="chip more" data-act="dictopen" data-q="' + i + '">Más…</button>' : '') + '</div>';
    }
    if (sizes) html += '<div class="grid2">' + ['Hossz', 'Szélesség'].map(function (n, k) { return input(n, k, f && f.value[k] !== null ? num(f.value[k]) : '', true); }).join('') + '</div>';
    else if (free && (!list.length || typed || dict.open[i])) html += input(q.key === 'name' ? 'Szoba neve' : list.length ? 'Más méret' : 'Méret', 0, typed ? (isLength(q.key) ? num(f.value) : f.value) : '', isLength(q.key));
    else if (!list.length) html += '<p class="note">' + (q.key === 'wall' ? 'Előbb a szoba mérete kell.' : 'Folytasd a szöveget, vagy a felvétel után add meg a szoba szerkesztőjében.') + '</p>';
    if (Object.keys(dict.bad).some(function (k) { return k.split(':')[0] === String(i); })) html += '<p class="room-bad error" role="alert">Ezt a méretet nem értem. Írd méterben, például 4,20.</p>';
    return html + '</div>';
  }
  function facts(list) { return '<div class="facts">' + list.join('') + '</div>'; }
  function roomCard(r, n) {
    var qs = dict.said.questions, raw = dict.said.rooms[n], list = [];
    // a kérdés sorszáma; rel: a szoba, a nyílás vagy a fal
    function ask(id, key) { for (var i = 0; i < qs.length; i++) if (qs[i].key === key && qs[i].items.indexOf(id) >= 0) return i; return -1; }
    function add(id, key, label, v) { var i = ask(id, key); if (i < 0 || !dict.shown[i]) list.push(fact(label, valueText(key, v), i)); }
    if (ask(raw.id, 'name') >= 0) add(raw.id, 'name', 'Név', r.name);
    var rect = ET.isRect(raw) && !raw.walls.some(function (w) { var q = qs[ask(w.id, 'len')]; return q && q.items.length === 1; });
    if (ask(raw.id, 'walls') >= 0) add(raw.id, 'walls', 'Méret', null);
    if (rect) { add(raw.walls[0].id, 'len', 'Hossz', r.walls[0].len); add(raw.walls[1].id, 'len', 'Szélesség', r.walls[1].len); }
    else raw.walls.forEach(function (w, i) {
      var turn = ask(w.id, 'turn') < 0 ? ', ' + r.walls[i].turn + 'ra' : '';
      if (ask(w.id, 'len') < 0) list.push(fact(i + 1 + '. fal', metres(r.walls[i].len) + turn, -1)); else add(w.id, 'len', i + 1 + '. fal' + turn, r.walls[i].len);
      if (!turn) add(w.id, 'turn', qs[ask(w.id, 'turn')].items.length > 1 ? 'Sarkok' : i + 1 + '. fal vége', r.walls[i].turn);
    });
    add(raw.id, 'height', 'Belmagasság', r.height);
    var shape = ET.roomShape(r), bad = shape.walls.length ? problem(r, shape) : null, html = '<article class="card dict-room"><h3>' + ui.esc(roomName(r)) + (shape.area ? '<span>' + sqm(shape.area) + '</span>' : '') + '</h3>' +
      (shape.walls.length ? miniPlan(r, bad) : '') + (bad ? '<p class="room-bad ' + bad.level + '">' + ui.esc(bad.text) + ' A felvétel után a szoba szerkesztőjében javítható.</p>' : '') + facts(list);
    r.openings.forEach(function (o, k) {
      var id = raw.openings[k].id, at = r.walls.map(function (w) { return w.id; }).indexOf(o.wall); list = [];
      ['type', 'wall', 'left', 'width', 'height', 'sill'].forEach(function (key) {
        if (key === 'type' && ask(id, 'type') < 0 || key === 'sill' && raw.openings[k].type !== 'ablak') return;
        add(id, key, FACT[key], key === 'wall' ? (at < 0 ? null : at) : o[key]);
      });
      html += '<div class="dict-op"><h4>' + openingName(o) + '</h4>' + facts(list) + errorsOf(r, o).map(function (x) { return '<p class="room-bad error">' + ui.esc(upper(x.text)) + ' A felvétel után is javítható.</p>'; }).join('') + '</div>';
    });
    return html + '</article>';
  }
  // A nem értett rész a környezetével; megnyomva a szövegmezőben kijelölődik
  function unknown(q, i, text) {
    var a = Math.max(0, q.from - 24), b = Math.min(text.length, q.to + 24); if (a) a = text.indexOf(' ', a) + 1 || a; if (a > q.from) a = q.from; if (b < text.length) b = Math.max(q.to, text.lastIndexOf(' ', b));
    dict.shown[i] = true;
    return '<button type="button" class="unknown" data-act="dictfind" data-q="' + i + '">' + (a ? '…' : '') + ui.esc(text.slice(a, q.from)) + '<mark>' + ui.esc(q.quote) + '</mark>' + ui.esc(text.slice(q.to, b)) + (b < text.length ? '…' : '') + '</button>';
  }
  function dictHTML(d) {
    if (!d.text.trim()) return d.prev ? '<button type="button" class="btn" data-act="dictback">' + ui.ic('undo', 'sm') + ' Az előző szöveg visszahozása</button>' : '';
    if (!dict.said) return '<p class="room-bad error" role="alert">Ezt a szöveget most nem sikerült értelmezni. A szöveg megmaradt: írd át, vagy folytasd.</p>';
    var qs = dict.said.questions, rooms = dict.now.rooms, odds = [], lost = dict.now.lost, parts; dict.shown = {};
    qs.forEach(function (q, i) { if (q.code === 'nemertett') odds.push(unknown(q, i, d.text)); });
    var cards = rooms.map(roomCard).join(''), left = qs.filter(function (q, i) { return q.code !== 'nemertett' && !quiet(q) && !answered(i); }), open = left.length;
    // a hiányzó és a nem egyértelmű adat üres marad, a hihetetlen méret viszont értékkel kerül be
    var odd = left.filter(function (q) { return q.code === 'hihetetlen'; }).length;
    var hint = 'Ha most nem tudod, hagyd nyitva: ' + (!odd ? 'üresen kerül a tervbe, később pótolhatod.' : (odd < open ? 'a hiányzó adat üresen, ' : '') + 'a hihetetlen méret az elhangzott értékkel kerül a tervbe, később javíthatod.');
    parts = [rooms.length + ' szoba', open ? open + ' kérdés' : '', odds.length ? odds.length + ' nem értett rész' : ''].filter(Boolean).join(' · ');
    return (rooms.length || !odds.length ? '<div class="dict-sum' + (open || odds.length ? ' warn' : '') + '"><b>' + (rooms.length ? parts : 'Ebben még nincs szoba') + '</b><span>' + (!rooms.length ? 'Kezdd a szoba nevével, utána a hossza és a szélessége.' : open ? hint : 'A tervbe csak a „Rendben” után kerül.') + '</span></div>' : '') +
      (lost.length ? '<section class="card dict-lost" role="status"><b>A szöveg megváltozott, ezek a javításaid már nem érvényesek:</b><ul>' + lost.map(function (f) { return '<li>' + ui.esc(f.label) + '</li>'; }).join('') + '</ul><button type="button" class="btn" data-act="dictlost">Értem</button></section>' : '') +
      (odds.length ? '<section class="card dict-odd"><b>Ezt nem értettem, kimarad a tervből:</b>' + odds.join('') + '<p class="note">Rákoppintva a szövegben kijelölődik, és átírhatod.</p></section>' : '') + cards;
  }
  function dictFoot() {
    var n = dict.said ? dict.now.rooms.length : 0;
    return '<button class="btn" data-act="close" data-key="act:Később">' + ui.ic('x', 'sm') + '<span>Később</span></button><button class="btn primary" data-act="dictok" data-key="act:Rendben"' + (n ? '' : ' disabled') + '>' + ui.ic('check', 'sm') + '<span>Rendben' + (n ? ', ' + n + ' szoba a tervbe' : '') + '</span></button>';
  }
  // Értelmezés és a javítások alkalmazása. fresh: a szöveg változott
  function readDict(d, fresh) {
    try {
      if (fresh || !dict || !dict.said) dict = { said: ET.readSpeech(d.text), open: {}, bad: {} };
      dict.now = ET.applyFixes(dict.said, d.fixes);
    } catch (e) { dict = { said: null, open: {}, bad: {} }; }
  }
  function dictView(p) {
    var d = draftOf(p.id); readDict(d, true);
    return {
      title: 'Diktálás', lead: '',
      body: '<section class="card dict-in"><label class="field" for="dict-text">Szobák és méretek<span class="ctl"><textarea id="dict-text" data-key="dict-text" rows="4" lang="hu" placeholder="Ide koppints">' + ui.esc(d.text) + '</textarea></span></label>' +
        '<p class="note">Koppints a mezőbe, és a telefon billentyűzetének mikrofonjával diktálj. Írhatod is.</p>' +
        '<p class="note say"' + (d.text.trim() ? ' hidden' : '') + '>Például: „Nappali, öt méter húsz szer négy tíz, belmagasság kettő hetven. Ajtó az első falon, a bal saroktól nyolcvan centire, kilencven széles.” Utána mondhatod a következő szobát.</p>' +
        '<button type="button" class="btn clear" data-act="dictclear"' + (d.text ? '' : ' hidden') + '>' + ui.ic('trash', 'sm') + ' Szöveg törlése</button></section><div class="dict-out">' + dictHTML(d) + '</div>',
      foot: '<div class="sheet-foot two">' + dictFoot() + '</div>'
    };
  }
  // Csak az előnézet cserélődik: a szövegmezőt kicserélve megszakadna a diktálás
  function paintDict(fresh) {
    var out = document.querySelector('#sheet .dict-out'); if (!out) return;
    var d = draftOf(ui.plan().id), ae = document.activeElement, key = out.contains(ae) ? ae.getAttribute('data-key') : null, q = key === null && out.contains(ae) ? ae.getAttribute('data-q') : null;
    readDict(d, fresh);
    document.querySelector('#sheet .dict-in .say').hidden = !!d.text.trim(); document.querySelector('#sheet [data-act="dictclear"]').hidden = !d.text;
    out.innerHTML = dictHTML(d); document.querySelector('#sheet .sheet-foot').innerHTML = dictFoot(); paint();
    if (key || q) { var el = out.querySelector(key ? '[data-key="' + key + '"]' : '[data-q="' + q + '"]'); if (el) el.focus({ preventScroll: true }); }
  }
  function dictText(el) {
    var id = ui.plan().id, d = draftOf(id), was = d.text; d.text = el.value;
    keepDraft(id, d); // előbb a szöveg, hogy semmilyen hiba ne vihesse el
    if (d.fixes.length) { d.fixes = ET.shiftFixes(d.fixes, was, d.text, el.selectionStart); keepDraft(id, d); }
    paintDict(true);
  }
  function putText(text, fixes) {
    var id = ui.plan().id, d = draftOf(id), el = document.getElementById('dict-text'), old = { text: d.text, fixes: d.fixes };
    d.text = text; d.fixes = fixes; d.prev = text ? null : old; keepDraft(id, d); el.value = text; paintDict(true);
  }
  // A felhasználó válasza egy kérdésre; undefined: a válasz visszavonása
  function answer(i, value) {
    var id = ui.plan().id, d = draftOf(id), q = dict.said.questions[i], f = ET.speechFix(dict.said, q, value), slot = function (x) { return JSON.stringify([x.key, x.place, x.opening, x.walls]); };
    d.fixes = d.fixes.filter(function (x) { return slot(x) !== slot(f); });
    if (value !== undefined) {
      var room = dict.now.rooms[dict.said.rooms.map(function (r) { return r.id; }).indexOf(q.room)], what = q.key === 'height' && !f.opening ? 'belmagasság' : q.key === 'len' ? (f.walls.length > 1 ? (f.walls[0] ? 'szélesség' : 'hossz') : f.walls[0] + 1 + '. fal') : q.key === 'turn' ? 'sarok iránya' : FACT[q.key].toLowerCase();
      f.label = roomName(room) + ', ' + (f.opening ? q.text.split(/[,:]/)[0].toLowerCase() + ', ' : '') + what + ': ' + valueText(q.key, value); d.fixes.push(f);
    }
    keepDraft(id, d); readDict(d, false); // a kirajzolás várhat, a „Rendben” addig is a friss adatot veszi fel
  }
  function dictField(parts, v) {
    var i = Number(parts[1]), k = Number(parts[2]), q = dict && dict.said && dict.said.questions[i], f = q && dict.now.answers[i], to; if (!q) return;
    v = v.trim(); delete dict.bad[i + ':' + k];
    if (q.key === 'name') to = v || undefined;
    else {
      to = readField(q.key, v);
      if (to === undefined) dict.bad[i + ':' + k] = v;
      else if (q.key === 'walls') { var two = f ? f.value.slice() : [null, null]; two[k] = to; to = two[0] === null && two[1] === null ? undefined : two; }
      else if (to === null) to = undefined;
    }
    if (dict.bad[i + ':' + k] === undefined) {
      answer(i, to); if (to !== undefined) dict.open[i] = false;
    }
    // a lenyomott gombot nem cseréljük ki, különben elveszne a koppintás
    setTimeout(function go() { if (ui.pressing()) setTimeout(go, 30); else paintDict(false); }, 0);
  }
  function dictClick(act, el) {
    var id = ui.plan().id, d = draftOf(id), i = Number(el.getAttribute('data-q')), q = dict && dict.said && dict.said.questions[i];
    switch (act) {
      case 'dict': { ui.openSheet({ kind: 'dict' }); var t0 = document.getElementById('dict-text'); t0.setSelectionRange(t0.value.length, t0.value.length); break; } // a végén folytatódik
      case 'dictclear': putText('', []); document.getElementById('dict-text').focus(); break;
      case 'dictback': putText(d.prev.text, d.prev.fixes || []); break;
      case 'dictlost': d.fixes = d.fixes.filter(function (f) { return dict.now.lost.indexOf(f) < 0; }); keepDraft(id, d); paintDict(false); break;
      case 'dictfind': { var t = document.getElementById('dict-text'); t.focus(); t.setSelectionRange(q.from, q.to); t.closest('.card').scrollIntoView({ block: 'start' }); break; }
      case 'dictopen': { dict.open[i] = true; paintDict(false); var x = document.querySelector('#sheet [data-ask="' + i + '"] ' + (el.classList.contains('fixed') && choices(q).length ? '.chip' : 'input')); if (x) x.focus({ preventScroll: true }); break; }
      case 'dictpick': {
        var o = choices(q)[Number(el.getAttribute('data-o'))]; dict.bad = {};
        answer(i, el.getAttribute('aria-pressed') === 'true' ? undefined : o.value); dict.open[i] = false; paintDict(false); break;
      }
      case 'dictok': {
        var list = ET.util.clone(dict.now.rooms); if (!list.length) break;
        ui.commitOp(function (p) { p.home = p.home || { rooms: [] }; p.home.rooms = p.home.rooms.concat(list); return { ok: true }; });
        putText('', []); cam = null; ui.closeSheet(); ui.toast(list.length + ' szoba felkerült a tervbe. Visszavonható.'); break;
      }
    }
  }

  // ---------- Módosítások ----------
  // fn(szoba, terv) false-t ad vissza, ha nincs mit változtatni: akkor visszavonható lépés sem készül
  function change(id, fn) {
    var fresh = [];
    var res = ui.commitOp(function (p) {
      var r = find(p, id), was = {}; if (!r) return { ok: false };
      var all = p.home.rooms.slice(); // a közös ajtó a másik szobában is változhat
      all.forEach(function (q) { q.openings.forEach(function (o) { errorsOf(q, o).forEach(function (x) { was[o.id + x.code] = true; }); }); });
      if (fn(r, p) === false) return { ok: false };
      ET.fixLinks(p.home); // a törölt fal, nyílás vagy szoba kötése is megszűnik
      all.forEach(function (q) { q.openings.forEach(function (o) { errorsOf(q, o).forEach(function (x) { if (!was[o.id + x.code]) fresh.push((q === r ? '' : roomName(q) + ', ') + openingLabel(q, o) + ': ' + x.text); }); }); });
      return { ok: true };
    });
    // ha a szoba változása miatt egy nyílás hibás helyre került, szólunk; magától nem változik
    if (fresh.length) setTimeout(function () { ui.toast('Figyelem! ' + fresh[0] + (fresh.length > 1 ? ' És még ' + (fresh.length - 1) + '.' : ''), 7000); }, 0);
    if (!res.ok) ui.render(); return res.ok;
  }
  function field(key, v) {
    var s = ui.sheet(); if (s && s.kind === 'opening') { openingField(s, key.split(':')[2], v); return; }
    if (s && s.kind === 'align') { alignField(s, key.split(':')[2], v); return; } if (!s || s.kind !== 'room') return;
    var parts = key.split(':'), what = parts[1], wall = parts.slice(2).join(':');
    if (what === 'mode') { s.mode = v; ui.render(); return; }
    if (what === 'name') { v = v.trim(); change(s.id, function (r) { if (r.name === v) return false; r.name = v; }); return; }
    if (what === 'turn') { change(s.id, function (r) { var w = byId(r.walls, wall); if (!w || w.turn === v) return false; w.turn = v; }); return; }
    var mm = ET.readLength(v); s.bad = s.bad || {};
    if (mm === undefined) { s.bad[key] = v; ui.render(); return; }
    delete s.bad[key];
    change(s.id, function (r) {
      var to = what === 'height' ? [r] : what === 'length' ? [r.walls[0], r.walls[2]] : what === 'width' ? [r.walls[1], r.walls[3]] : [byId(r.walls, wall)], k = what === 'height' ? 'height' : 'len';
      to = to.filter(function (x) { return x && x[k] !== mm; }); if (!to.length) return false;
      to.forEach(function (x) { x[k] = mm; });
    });
  }
  function newWall() { return { id: ET.util.uid(), len: null, turn: null }; }
  function planClick(svg, e) {
    var at = pick(svg, e.clientX, e.clientY); if (!at) return;
    ui.openSheet(at.op ? { kind: 'opening', id: at.room.id, op: at.op.id } : at.wall ? { kind: 'opening', id: at.room.id, wall: at.wall.id, at: at.at } : { kind: 'room', id: at.room.id });
  }
  // A 3D nézetben megnyomott jelzés: ott nyílik meg, ahol az adat pótolható
  function fixFrom3d(e) {
    if (e.link) { var b = document.createElement('button'); b.setAttribute('data-link', e.link); b.setAttribute('data-id', e.room); fitClick('fit', b); }
    else ui.openSheet(e.opening ? { kind: 'opening', id: e.room, op: e.opening } : { kind: 'room', id: e.room });
  }
  // e: a kattintás
  function click(act, el, e) {
    var s = ui.sheet(), id = el.getAttribute('data-id'), wall = el.getAttribute('data-wall');
    if (act.indexOf('dict') === 0) { dictClick(act, el); return; }
    if (act.indexOf('op') === 0) { openingClick(act, el); return; }
    if (act.indexOf('al') === 0 || act === 'fit') { fitClick(act, el); return; }
    switch (act) {
      case 'planfit': { cam = null; var svg = planSVG(); if (svg) place(svg); break; }
      case 'plan': planClick(el, e); break;
      case 'home3d': root.Home3D.open(ui.plan().home, { fix: fixFrom3d }); break;
      case 'room': ui.openSheet({ kind: 'room', id: id }); break;
      case 'roomgo': document.querySelector('#sheet .room-fix').scrollIntoView({ block: 'start' }); break;
      case 'roomadd': {
        var byWall = el.getAttribute('data-shape') === 'walls', r = ET.newRoom({ walls: byWall ? [newWall()] : ET.rectWalls(null, null) });
        ui.commitOp(function (p) { p.home = p.home || { rooms: [] }; p.home.rooms.push(r); return { ok: true }; });
        cam = null; ui.openSheet({ kind: 'room', id: r.id, mode: byWall ? 'walls' : 'rect' }); break;
      }
      case 'roomcopy': {
        var copy = null;
        change(s.id, function (r, p) { copy = ET.copyRoom(r); p.home.rooms.splice(p.home.rooms.indexOf(r) + 1, 0, copy); });
        if (copy) { cam = null; s.id = copy.id; s.bad = null; ui.toast('Másolat elkészült, most ezt szerkeszted.'); } break;
      }
      case 'roomdel':
        if (change(s.id, function (r, p) { p.home.rooms.splice(p.home.rooms.indexOf(r), 1); })) { ui.closeSheet(); ui.toast('Szoba törölve – a visszavonás gombbal visszahozhatod.'); } break;
      case 'walladd': {
        var w = newWall(), after = el.getAttribute('data-after'); s.mode = 'walls';
        change(s.id, function (r) { r.walls.splice(after ? r.walls.indexOf(byId(r.walls, after)) + 1 : r.walls.length, 0, w); });
        ui.now(); focusKey('room:len:' + w.id); break;
      }
      case 'walldel': {
        var gone = 0; s.mode = 'walls'; if (s.bad) delete s.bad['room:len:' + wall];
        if (change(s.id, function (r) {
          var on = r.openings.filter(function (o) { return o.wall === wall; }); gone = on.length;
          r.walls = r.walls.filter(function (x) { return x.id !== wall; }); r.openings = r.openings.filter(function (o) { return on.indexOf(o) < 0; });
        })) ui.toast('Fal törölve' + (gone ? ', a rajta lévő ' + gone + ' nyílással együtt' : '') + '. Visszavonható.'); break;
      }
      case 'roomfix': {
        var to = Number(el.getAttribute('data-to')), no = 0;
        if (change(s.id, function (r) { var x = byId(r.walls, wall); if (!x) return false; no = r.walls.indexOf(x) + 1; x.len = to; })) {
          if (s.bad) delete s.bad['room:len:' + wall]; ui.toast(upper(the(no)) + ' fal hossza most ' + metres(to) + '.');
        } break;
      }
    }
  }
  function focusKey(key) {
    var el = Array.prototype.filter.call(document.querySelectorAll('#sheet [data-key]'), function (x) { return x.getAttribute('data-key') === key; })[0]; if (!el) return;
    el.focus({ preventScroll: true }); el.closest('.wall').scrollIntoView({ block: 'center' });
  }
  // A szerkesztett fal a kis rajzon is kiemelve
  function markWall() {
    var row = document.activeElement && document.activeElement.closest('.wall'), id = row && row.getAttribute('data-row');
    document.querySelectorAll('#sheet .room-plan [data-wall]').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-wall') === id); });
  }

  // ---------- Nyílás húzása ----------
  /* Ujjal HOLD_MS nyomva tartás után, egérrel azonnal. Húzás közben csak a rajz fölé kerül egy másolat, a terv az elengedéskor változik, egy lépésben.
     A megfogott elem a helyén marad (láthatatlanul), különben elveszne az érintés. */
  var HOLD_MS = 400, SLOP = 10, held = null;
  function hold(svg, x, y) {
    var at = pick(svg, x, y); if (!at || !at.op) return null;
    // a közös ajtó a helyükön maradó szobák között mozdul: a túloldalon ugyanannyival, ellenkező irányba. Ha a két oldala nem ér össze, csak ez az oldal
    var fit = layout(ui.plan()).doors.some(function (d) { return d.joined && (d.a.opening.id === at.op.id || d.b.opening.id === at.op.id); });
    return { svg: svg, twin: fit ? ET.twinOf(ui.plan().home, at.op.id) : null, room: at.room, item: at.item, wall: at.wall, op: at.op, x: x, y: y, off: at.along - at.op.left, to: at.op.left, on: false, timer: null };
  }
  function lift() {
    var h = held; if (!h || h.on || !h.svg.isConnected) return; h.on = true;
    h.svg.classList.add('moving'); [h.op.id].concat(h.twin ? h.twin.opening.id : []).forEach(function (id) { h.svg.querySelectorAll('[data-op="' + CSS.escape(id) + '"]').forEach(function (g) { g.style.display = 'none'; }); });
    h.svg.querySelectorAll('.dim[data-wall="' + CSS.escape(h.wall.id) + '"]').forEach(function (t) { t.setAttribute('visibility', 'hidden'); });
    h.tip = document.createElement('div'); h.tip.className = 'plan-tip'; h.svg.parentNode.appendChild(h.tip); showHeld();
  }
  function drop() {
    var h = held; held = null; if (!h) return null; clearTimeout(h.timer); if (!h.on) return h;
    h.tip.remove(); h.svg.classList.remove('moving'); h.svg.querySelectorAll('.drag').forEach(function (g) { g.remove(); }); h.svg.querySelectorAll('[data-op]').forEach(function (g) { g.style.display = ''; });
    if (h.svg.isConnected) place(h.svg); return h;
  }
  function moveHeld(x, y) {
    var h = held, m = pointAt(h.svg, sizeOf(h.svg), x, y), along = (m.x - h.item.x - h.wall.from.x) * h.wall.dir.x + (m.y - h.item.y - h.wall.from.y) * h.wall.dir.y;
    var to = ET.slideOpening(h.room, h.op, Math.round((along - h.off) / 10) * 10, h.twin); h.none = to === null; if (to !== null) h.to = to;
    showHeld(y);
  }
  function showHeld(y) {
    var h = held, svg = h.svg, S = sizeOf(svg), c = camOf(svg, S), w = h.wall, o = ET.util.clone(h.op), NS = 'http://www.w3.org/2000/svg', L = h.to, R = w.len - h.to - (o.width || 0); o.left = h.to;
    var d = openingSVG(h.room, w, o, true, 0, 0);
    svg.querySelectorAll('.drag').forEach(function (g) { g.remove(); });
    function layer(sel, html, move) { var g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'drag'); if (move) g.setAttribute('transform', move); g.innerHTML = html; svg.querySelector(sel).appendChild(g); }
    layer('.geo', line(w.from, w.to, 'wl pick') + d.geo, 'translate(' + h.item.x + ' ' + h.item.y + ')');
    function px(mm) { return { x: (h.item.x + w.from.x + w.dir.x * mm - c.x) * c.k + S.w / 2 + w.inside.x * 13, y: (h.item.y + w.from.y + w.dir.y * mm - c.y) * c.k + S.h / 2 + w.inside.y * 13 }; }
    // a két távolság a fal mellett, ahová kifér; a rajz szélén lévő sávban mindig
    function dist(from, to) { var p = px((from + to) / 2); return to - from > 0 && (to - from) * c.k >= 32 ? '<text class="dist" transform="translate(' + p.x + ' ' + p.y + ')' + (w.inside.x ? ' rotate(-90)' : '') + '">' + num(to - from) + '</text>' : ''; }
    var at = px(h.to), n = w.inside; at.x -= n.x * 13; at.y -= n.y * 13;
    layer('.labels', dist(0, L) + dist(w.len - R, w.len) + (o.width === null ? '<g class="mark on" transform="translate(' + at.x + ' ' + at.y + ')"><circle r="9"/><text>?</text></g>' : ''));
    h.tip.innerHTML = h.none ? '<b>Ezen a falon ekkora nem fér el</b>' : '<span>Bal saroktól <b>' + metres(L) + '</b></span><span>jobb saroktól <b>' + metres(Math.max(R, 0)) + '</b></span>';
    if (y !== undefined) h.low = y < S.top + 110; // az ujj ne takarja
    h.tip.style.top = S.top - svg.parentNode.getBoundingClientRect().top - svg.parentNode.clientTop + (h.low ? S.h - h.tip.offsetHeight - 8 : 8) + 'px';
  }
  function finishHeld() {
    var h = drop(); if (!h || !h.on || h.none || h.to === h.op.left) return;
    change(h.room.id, function (r, p) { var o = byId(r.openings, h.op.id), t = h.twin && ET.twinOf(p.home, h.op.id); if (!o) return false; if (t) t.opening.left -= h.to - o.left; o.left = h.to; });
  }

  // ---------- Nagyítás és mozgatás ----------
  // Egy ujjal az oldal görög, két ujjal a rajz mozog. Egérrel húzható, görgővel nagyítható.
  function listen() {
    var touch = null, drag = null, eat = false;
    function plan(e) { return e.target.closest && e.target.closest('#app .home-plan'); }
    function pair(t) { return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: Math.max(20, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)) }; }
    // a rajzon lévő két ujj; a harmadik nem számít
    function start(e) {
      var svg = plan(e); touch = null; drop();
      if (svg && e.touches.length === 1 && (held = hold(svg, e.touches[0].clientX, e.touches[0].clientY))) held.timer = setTimeout(function () { lift(); if (navigator.vibrate) { try { navigator.vibrate(15); } catch (er) { /* nem kritikus */ } } }, HOLD_MS);
      if (!svg || e.targetTouches.length < 1 || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      var S = sizeOf(svg), t = pair(e.touches), c = camOf(svg, S); touch = { svg: svg, k: c.k, d: t.d, at: pointAt(svg, S, t.x, t.y) };
    }
    document.addEventListener('touchstart', start, { passive: false });
    document.addEventListener('touchmove', function (e) {
      if (held && e.touches.length === 1) {
        var f = e.touches[0]; if (!held.svg.isConnected) { drop(); return; }
        if (held.on) { if (e.cancelable) e.preventDefault(); moveHeld(f.clientX, f.clientY); } else if (Math.max(Math.abs(f.clientX - held.x), Math.abs(f.clientY - held.y)) > SLOP) drop(); // görgetés
        return;
      }
      if (!touch || e.touches.length !== 2 || !touch.svg.isConnected) return;
      if (e.cancelable) e.preventDefault();
      var t = pair(e.touches); zoomAt(touch.svg, sizeOf(touch.svg), touch.k * t.d / touch.d, touch.at.x, touch.at.y, t.x, t.y);
    }, { passive: false });
    document.addEventListener('touchend', function (e) { touch = null; if (held && held.on) { if (e.cancelable) e.preventDefault(); finishHeld(); } else drop(); }, { passive: false }); // húzás után nincs kattintás
    document.addEventListener('touchcancel', function () { touch = null; drop(); });
    document.addEventListener('contextmenu', function (e) { if (held) e.preventDefault(); });
    document.addEventListener('gesturestart', function (e) { if (plan(e)) e.preventDefault(); }); // iPhone: az oldal nagyítása

    document.addEventListener('wheel', function (e) {
      var svg = plan(e); if (!svg) return; e.preventDefault();
      var S = sizeOf(svg), c = camOf(svg, S), m = pointAt(svg, S, e.clientX, e.clientY), step = e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 300 : 1) * (e.ctrlKey ? 5 : 1);
      zoomAt(svg, S, c.k * Math.exp(-Math.max(-300, Math.min(300, step)) / 500), m.x, m.y, e.clientX, e.clientY);
    }, { passive: false });
    document.addEventListener('pointerdown', function (e) {
      eat = false; drag = null; var svg = e.pointerType !== 'touch' && e.button === 0 && plan(e); if (!svg) return;
      if ((held = hold(svg, e.clientX, e.clientY))) return;
      var S = sizeOf(svg), c = camOf(svg, S); drag = { svg: svg, x: e.clientX, y: e.clientY, k: c.k, cx: c.x, cy: c.y, on: false };
    });
    document.addEventListener('pointermove', function (e) {
      if (held && e.pointerType !== 'touch') {
        if (!(e.buttons & 1) || !held.svg.isConnected) { drop(); return; }
        if (!held.on && Math.max(Math.abs(e.clientX - held.x), Math.abs(e.clientY - held.y)) >= 5) lift(); if (held.on) moveHeld(e.clientX, e.clientY); return;
      }
      if (!drag) return; if (!(e.buttons & 1) || !drag.svg.isConnected) { drag = null; return; }
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.on && Math.max(Math.abs(dx), Math.abs(dy)) < 5) return;
      drag.on = true; setCam(drag.svg, sizeOf(drag.svg), drag.k, drag.cx - dx / drag.k, drag.cy - dy / drag.k);
    });
    document.addEventListener('pointerup', function (e) { eat = !!drag && drag.on; drag = null; if (held && e.pointerType !== 'touch') { eat = held.on; finishHeld(); } });
    document.addEventListener('click', function (e) { if (eat && e.detail) { e.stopPropagation(); e.preventDefault(); } eat = false; }, true); // húzás után nem nyílik meg a szoba
    window.addEventListener('resize', paint);
    document.addEventListener('input', function (e) { if (e.target.id === 'dict-text') dictText(e.target); });
    document.addEventListener('change', function (e) { var k = e.target.getAttribute('data-key') || ''; if (k.indexOf('dict:') === 0) dictField(k.split(':'), e.target.value); });
    document.getElementById('sheet').addEventListener('focusin', markWall); document.getElementById('sheet').addEventListener('close', leaveOpening);
  }
  function paint() {
    var box = document.getElementById('dict-text'); if (box && box.scrollHeight > box.clientHeight) box.style.height = box.scrollHeight + 'px'; // a hosszabb szöveg is látszódjon, a max-height-ig
    drop(); document.querySelectorAll('svg.plan').forEach(place); markWall();
  }

  root.HomeUI = { owns: function (s) { return s.kind === 'room' || s.kind === 'opening' || s.kind === 'align' || s.kind === 'dict'; }, init: function (helpers) { ui = helpers; listen(); }, tab: tab, sheet: sheetView, field: field, click: click, find: find, paint: paint, forget: forgetDraft };
})(window);
