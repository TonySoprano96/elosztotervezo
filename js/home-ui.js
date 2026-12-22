/* Lakástervező – a „Lakás” fül képernyője: alaprajz, szobalista, a szoba szerkesztője.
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
  function rooms(p) { return p.home ? p.home.rooms : []; }
  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0] || null; }
  function find(p, id) { return byId(rooms(p), id); }
  function roomName(r) { return r.name || 'Névtelen szoba'; }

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

  // ---------- Rajz ----------
  /* A rajz két rétegű: a falak mm-ben vannak, a feliratok képernyőpontban. Nagyításkor csak a helyük változik (place), az elemek maradnak,
     így az ujjal megkezdett mozdulat nem szakad meg. */
  function line(a, b, cls, id) {
    return '<line class="' + cls + '"' + (id ? ' data-wall="' + ui.esc(id) + '"' : '') + ' x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>';
  }
  // Egy szoba: o = { shape, x, y, problem, room (alaprajzon), numbers: a falak sorszáma is }
  function roomSVG(o) {
    var s = o.shape, walls = s.walls, last = walls[walls.length - 1].to, open = last.x !== 0 || last.y !== 0, bad = o.problem && o.problem.level === 'error';
    var d = 'M' + s.corners.map(function (c) { return c.x + ' ' + c.y; }).join('L') + (open ? 'L' + last.x + ' ' + last.y : '') + 'Z';
    var geo = '<g transform="translate(' + o.x + ' ' + o.y + ')"><path class="floor" d="' + d + '"/>' +
      walls.map(function (w) { return line(w.from, w.to, 'wl', w.id); }).join('') + (open && bad ? line(last, walls[0].from, 'gap') : '') + '</g>';
    var core = o.room ? ET.roomCore(s) : null;
    var labels = (core ? '<g class="nm" data-x="' + (o.x + core.x + core.w / 2) + '" data-y="' + (o.y + core.y + core.h / 2) + '" data-w="' + core.w + '" data-h="' + core.h + '">' +
      '<text class="n1" y="-3" data-full="' + ui.esc(roomName(o.room)) + '">' + ui.esc(roomName(o.room)) + '</text><text class="n2" y="13">' + ui.esc(o.problem ? o.problem.short : sqm(s.area)) + '</text></g>' : '') +
      walls.map(function (w, i) {
        return '<text class="dim" data-wall="' + ui.esc(w.id) + '" data-x="' + (o.x + (w.from.x + w.to.x) / 2) + '" data-y="' + (o.y + (w.from.y + w.to.y) / 2) + '" data-nx="' + w.inside.x + '" data-ny="' + w.inside.y + '" data-len="' + w.len + '">' +
          (o.numbers ? '<tspan class="no">' + (i + 1) + '.</tspan><tspan class="v"> ' + num(w.len) + '</tspan>' : num(w.len)) + '</text>';
      }).join('');
    return { geo: '<g class="pr' + (bad ? ' bad' : '') + '"' + (o.room ? ' data-act="room" data-id="' + ui.esc(o.room.id) + '"' : '') + '>' + geo + '</g>', labels: labels };
  }
  // box: a teljes rajz mm-ben
  function drawing(parts, box, cls, label) {
    return '<svg class="plan ' + cls + '" role="img" aria-label="' + ui.esc(label) + '" data-box="' + [box.x, box.y, box.w, box.h].join(' ') + '"><g class="geo">' +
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
    // a hosszabb fal mérete előbb kap helyet
    Array.prototype.slice.call(svg.querySelectorAll('.dim')).sort(function (a, b) { return at(b, 'len') - at(a, 'len'); }).forEach(function (t) {
      if (t.w1 === undefined) { t.w1 = t.getComputedTextLength(); t.w0 = t.firstElementChild ? t.firstElementChild.getComputedTextLength() : 0; }
      var nx = at(t, 'nx'), ny = at(t, 'ny'), x = X(at(t, 'x')) + nx * 12, y = Y(at(t, 'y')) + ny * 12;
      function fits(w) { return w + 6 <= at(t, 'len') * c.k && claim(x, y, nx ? 15 : w + 6, nx ? w + 6 : 15); }
      var on = fits(t.w1); if (t.w0) t.lastElementChild.style.display = on ? '' : 'none'; // ha a méret nem fér ki, a fal sorszáma még kiférhet
      if (!on && t.w0) on = fits(t.w0);
      t.setAttribute('transform', 'translate(' + x + ' ' + y + ')' + (nx ? ' rotate(-90)' : '')); show(t, on); if (!on) hidden++;
    });
    var note = svg.parentNode.querySelector('.plan-more'); if (note) note.hidden = !hidden;
    var fit = document.querySelector('[data-act="planfit"]'); if (fit && svg.classList.contains('home-plan')) fit.disabled = !cam;
  }
  function planSVG() { return document.querySelector('#app .home-plan'); }

  // ---------- A fül ----------
  function roomRow(r) {
    var parts = [r.height === null ? 'belmagasság hiányzik' : 'belmagasság ' + metres(r.height), r.walls.length + ' fal'], bad = problem(r, ET.roomShape(r));
    Object.keys(ET.OPENINGS).forEach(function (type) {
      var n = r.openings.filter(function (o) { return o.type === type; }).length;
      if (n) parts.push(n + ' ' + ET.OPENINGS[type].name.toLowerCase());
    });
    return '<li><button type="button" class="room" data-act="room" data-id="' + ui.esc(r.id) + '"><b>' + ui.esc(roomName(r)) + '</b><span>' + ui.esc(parts.join(' · ')) + '</span></button>' +
      (bad ? '<p class="room-bad ' + bad.level + '">' + ui.esc(bad.text) + '</p>' : '') + '</li>';
  }
  var ADD = function (first) {
    return '<div class="room-add"><button class="btn ' + (first ? 'primary' : '') + '" data-act="roomadd" data-shape="rect">' + ui.ic('plus', 'sm') + ' Téglalap szoba</button>' +
      '<button class="btn" data-act="roomadd" data-shape="walls">' + ui.ic('plus', 'sm') + ' Más alakú</button></div>';
  };
  function planCard(list) {
    var lay = ET.homeLayout(list); if (!lay.rooms.length) return '';
    var parts = lay.rooms.map(function (o) { return roomSVG({ room: o.room, shape: o.shape, x: o.x, y: o.y, problem: problem(o.room, o.shape) }); });
    return '<section class="card plan-card"><div class="plan-head"><div class="h2">Alaprajz</div><button class="btn" data-act="planfit">Egész lakás</button></div>' +
      drawing(parts, { x: 0, y: 0, w: lay.w, h: lay.h }, 'home-plan', 'Alaprajz: ' + lay.rooms.map(function (o) { return roomName(o.room); }).join(', ')) +
      '<p class="note">A méretek méterben. Két ujjal, gépen görgővel nagyítható és húzással mozgatható. Egy szobára koppintva szerkeszthető.<span class="plan-more" hidden> A ki nem férő méretek nagyítva látszanak.</span>' +
      (lay.rooms.length > 1 ? ' A szobák még nincsenek egymáshoz illesztve.' : '') + '</p></section>';
  }
  function tab(p) {
    var list = rooms(p); if (cam && cam.id !== p.id) cam = null;
    return planCard(list) + '<section class="card home-card"><div class="h2">' + (list.length ? 'Szobák' : 'Lakás') + '</div>' + (list.length
      ? '<ul class="rooms">' + list.map(roomRow).join('') + '</ul>'
      : '<div class="empty-state home-empty">' + ui.ic('home') + '<b>Még nincs szoba ebben a tervben</b>' +
        '<span>Vedd fel az elsőt: téglalapnál elég a hossz, a szélesség és a belmagasság, más alaknál falanként add meg a méreteket.</span></div>') + ADD(!list.length) + '</section>';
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
  function sheetView(p, s) {
    var r = find(p, s.id); if (!r) return null;
    if (!s.mode) s.mode = ET.isRect(r) ? 'rect' : 'walls'; // írás közben a szerkesztő fajtája nem vált át magától
    var shape = ET.roomShape(r), bad = problem(r, shape), rect = ET.isRect(r), byWall = !rect || s.mode === 'walls', path = ET.wallPath(r.walls), pre;
    if (path.walls.length) {
      var xs = [0].concat(path.walls.map(function (w) { return w.to.x; })), ys = [0].concat(path.walls.map(function (w) { return w.to.y; })), x = Math.min.apply(null, xs), y = Math.min.apply(null, ys);
      pre = drawing([roomSVG({ shape: path, x: 0, y: 0, problem: bad, numbers: true })], { x: x, y: y, w: Math.max.apply(null, xs) - x, h: Math.max.apply(null, ys) - y }, 'room-plan', 'A szoba rajza');
    } else pre = '<div class="room-plan none">Az első méret után itt látszik a rajz.</div>';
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
        lengthF(s, 'Belmagasság', 'room:height', r.height) + '</div>' + (byWall ? '' : badText(s)) + size + '</section>' + (bad ? fixHTML(r, bad) : ''),
      foot: '<div class="sheet-foot three"><button class="btn danger" data-act="roomdel" data-key="act:Törlés">' + ui.ic('trash', 'sm') + '<span>Törlés</span></button>' +
        '<button class="btn" data-act="roomcopy" data-key="act:Másolás">' + ui.ic('copy', 'sm') + '<span>Másolás</span></button>' +
        '<button class="btn primary" data-act="close" data-key="act:Kész">' + ui.ic('check', 'sm') + '<span>Kész</span></button></div>'
    };
  }

  // ---------- Módosítások ----------
  // fn(szoba, terv) false-t ad vissza, ha nincs mit változtatni: akkor visszavonható lépés sem készül
  function change(id, fn) {
    var res = ui.commitOp(function (p) { var r = find(p, id); return { ok: !!r && fn(r, p) !== false }; });
    if (!res.ok) ui.render(); return res.ok;
  }
  function field(key, v) {
    var s = ui.sheet(); if (!s || s.kind !== 'room') return;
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
  function click(act, el) {
    var s = ui.sheet(), id = el.getAttribute('data-id'), wall = el.getAttribute('data-wall');
    switch (act) {
      case 'planfit': { cam = null; var svg = planSVG(); if (svg) place(svg); break; }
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

  // ---------- Nagyítás és mozgatás ----------
  // Egy ujjal az oldal görög, két ujjal a rajz mozog. Egérrel húzható, görgővel nagyítható.
  function listen() {
    var touch = null, drag = null, eat = false;
    function plan(e) { return e.target.closest && e.target.closest('#app .home-plan'); }
    function pair(t) { return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: Math.max(20, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)) }; }
    // a rajzon lévő két ujj; a harmadik nem számít
    function start(e) {
      var svg = plan(e); touch = null; if (!svg || e.targetTouches.length < 1 || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      var S = sizeOf(svg), t = pair(e.touches), c = camOf(svg, S); touch = { svg: svg, k: c.k, d: t.d, at: pointAt(svg, S, t.x, t.y) };
    }
    document.addEventListener('touchstart', start, { passive: false });
    document.addEventListener('touchmove', function (e) {
      if (!touch || e.touches.length !== 2 || !touch.svg.isConnected) return;
      if (e.cancelable) e.preventDefault();
      var t = pair(e.touches); zoomAt(touch.svg, sizeOf(touch.svg), touch.k * t.d / touch.d, touch.at.x, touch.at.y, t.x, t.y);
    }, { passive: false });
    ['touchend', 'touchcancel'].forEach(function (n) { document.addEventListener(n, function () { touch = null; }); });
    document.addEventListener('gesturestart', function (e) { if (plan(e)) e.preventDefault(); }); // iPhone: az oldal nagyítása

    document.addEventListener('wheel', function (e) {
      var svg = plan(e); if (!svg) return; e.preventDefault();
      var S = sizeOf(svg), c = camOf(svg, S), m = pointAt(svg, S, e.clientX, e.clientY), step = e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 300 : 1) * (e.ctrlKey ? 5 : 1);
      zoomAt(svg, S, c.k * Math.exp(-Math.max(-300, Math.min(300, step)) / 500), m.x, m.y, e.clientX, e.clientY);
    }, { passive: false });
    document.addEventListener('pointerdown', function (e) {
      eat = false; drag = null; var svg = e.pointerType !== 'touch' && e.button === 0 && plan(e); if (!svg) return;
      var S = sizeOf(svg), c = camOf(svg, S); drag = { svg: svg, x: e.clientX, y: e.clientY, k: c.k, cx: c.x, cy: c.y, on: false };
    });
    document.addEventListener('pointermove', function (e) {
      if (!drag) return; if (!(e.buttons & 1) || !drag.svg.isConnected) { drag = null; return; }
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.on && Math.max(Math.abs(dx), Math.abs(dy)) < 5) return;
      drag.on = true; setCam(drag.svg, sizeOf(drag.svg), drag.k, drag.cx - dx / drag.k, drag.cy - dy / drag.k);
    });
    document.addEventListener('pointerup', function () { eat = !!drag && drag.on; drag = null; });
    document.addEventListener('click', function (e) { if (eat && e.detail) { e.stopPropagation(); e.preventDefault(); } eat = false; }, true); // húzás után nem nyílik meg a szoba
    window.addEventListener('resize', paint);
    document.getElementById('sheet').addEventListener('focusin', markWall);
  }
  function paint() { document.querySelectorAll('svg.plan').forEach(place); markWall(); }

  root.HomeUI = { init: function (helpers) { ui = helpers; listen(); }, tab: tab, sheet: sheetView, field: field, click: click, find: find, paint: paint };
})(window);
