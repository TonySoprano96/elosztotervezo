/* Lakástervező – a „Lakás” fül képernyője: alaprajz, szobalista, a szoba és a nyílások szerkesztője, diktálás.
   A közös segédeket az app.js adja át (HomeUI.init): kirajzolás, mentés, visszavonás és ablak csak azokon keresztül. */
(function (root) {
  'use strict';
  var ET = root.ET, ui = null, HC = root.HomeCircuits, HW = root.HomeWires, HA = root.HomeAuto, HB = root.HomeBox, HS = root.HomePlan, HQ = root.HomePair, HV = root.HomePull, HZ = root.HomeZone; // HV: vezeték húzása pontról pontra (js/home-pull-ui.js), HA: az automatikus csövezés (js/home-auto-ui.js), HB: a kötődoboz bekötése, HS: a négy lépés és a szekrény összeállítása és a mennyiségek (js/home-box-ui.js), HC: a körök színei, kiemelése (js/home-circuit-ui.js), HW: a vezetékek a csőben (js/home-wire-ui.js)

  // ---------- Segédek ----------
  function num(mm) { return (mm / 1000).toFixed(mm % 10 ? 3 : 2).replace('.', ','); }
  function metres(mm) { return num(mm) + ' m'; }
  function sqm(mm2) { return (mm2 / 1e6).toFixed(2).replace('.', ',') + ' m²'; }
  function the(n) { return (n === 1 || n === 5 || (n >= 50 && n < 60) ? 'az ' : 'a ') + n + '.'; }
  function upper(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function cm(mm) { return String(mm / 10).replace('.', ',') + ' cm'; }
  function rooms(p) { return p.home ? p.home.rooms : []; }
  function layout(p) { var lay = ET.homeLayout(rooms(p), p.home && p.home.links); lay.links = p.home && p.home.links; lay.fittings = ET.fittings(p.home); lay.home = p.home; return lay; }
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
  /* A rajz két rétegű: a falak, a padló és a nyílások mm-ben vannak (geo), a feliratok, a méretvonalak és a falak sorszáma képernyőpontban (labels).
     Nagyításkor a geo csak elmozdul, a labels újra elkészül (place); a labels nem fog érintést, így a megkezdett mozdulat nem szakad meg.
     jelenet = { items: [{ room, shape, x, y, problem, floors, box }], walls: az ET.homeWalls eredménye, doors, issues, box: a teljes rajz mm-ben,
                 fits: [{ f: szerelvény, it, p: az ET.fittingPlace eredménye, bad, on }],
                 marks: [{ op, x, y, on }] „?” jelek, leaves: [{ x, y: a pánt, r, box }] a nyitott ajtók, on: { rooms: a kiválasztottak, nums: ezek kiemelve, a falak számával, wall, op } } */
  var scenes = {}, THIN = 60; // THIN: a falvastagság nélküli közös fal a rajzon
  function line(a, b, cls, id) {
    return '<line class="' + cls + '"' + (id ? ' data-wall="' + ui.esc(id) + '"' : '') + ' x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>';
  }
  function rectD(a) { return 'M' + a.x0 + ' ' + a.y0 + 'H' + a.x1 + 'V' + a.y1 + 'H' + a.x0 + 'Z'; }
  /* Egy nyílás a szoba rajzán: { geo: mm-ben, q: „?” jel, ha a szélessége vagy az ajtó nyitása még nem ismert, leaf: a nyitott ajtó helye }.
     deep: a fal vastagsága ott; sel: ez van kijelölve, bare: közös ajtó, amelynek a lapját a másik szoba rajza mutatja, itt csak a fal kivágása látszik */
  function openingSVG(room, wall, o, deep, sel, bare) {
    var p = ET.openingPlace(room, wall, o); if (!p) return { geo: '', q: null, leaf: null };
    var geo = '', w = o.width, n = wall.inside, D = deep || THIN, base = deep ? 0 : THIN / 2, leaf = null;
    function out(a, d) { return { x: a.x - n.x * d, y: a.y - n.y * d }; }
    function at(d) { return [out(p.from, d), out(p.to, d)]; }
    var mid = at(D / 2 - base), q = { x: (mid[0].x + mid[1].x) / 2, y: (mid[0].y + mid[1].y) / 2 };
    if (w !== null) {
      var a = at(-base), b = at(D - base), box = 'M' + a[0].x + ' ' + a[0].y + 'L' + a[1].x + ' ' + a[1].y + 'L' + b[1].x + ' ' + b[1].y + 'L' + b[0].x + ' ' + b[0].y + 'Z';
      geo = '<path class="cut" d="' + box + '"/>';
      if (bare) geo += '';
      else if (p.bad) geo += line(mid[0], mid[1], 'over');
      else if (o.type === 'ablak') geo += '<path class="glass" d="' + box + '"/>' + line(mid[0], mid[1], 'pane');
      else if (o.type === 'ajto') {
        if (p.leaf) { // a kifelé nyíló ajtó a fal külső síkján csukódik
          var d = o.swing === 'ki' ? D - base : -base, L = { hinge: out(p.leaf.hinge, d), tip: out(p.leaf.tip, d), end: out(p.leaf.end, d) };
          geo += '<path class="arc" d="M' + L.tip.x + ' ' + L.tip.y + 'A' + w + ' ' + w + ' 0 0 ' + (p.leaf.cw ? 1 : 0) + ' ' + L.end.x + ' ' + L.end.y + '"/>' + line(L.hinge, L.tip, 'leaf');
          var X = [L.hinge.x, L.tip.x, L.end.x], Y = [L.hinge.y, L.tip.y, L.end.y];
          leaf = { x: L.hinge.x, y: L.hinge.y, r: w, box: { x0: Math.min.apply(null, X), x1: Math.max.apply(null, X), y0: Math.min.apply(null, Y), y1: Math.max.apply(null, Y) } };
        } else geo += line(mid[0], mid[1], 'shut');
      } else geo += line(a[0], a[1], 'pass') + line(b[0], b[1], 'pass');
      geo = '<g class="op ' + (o.type || '') + (p.bad ? ' bad' : '') + (sel ? ' on' : '') + '" data-op="' + ui.esc(o.id) + '">' + geo + '</g>';
    }
    return { geo: geo, leaf: leaf, bad: p.bad, q: !bare && (w === null || !p.bad && (!o.type || o.type === 'ajto' && !p.leaf)) ? q : null };
  }
  // Az alak vízszintes sávokra bontva, téglalapokként; ami nem zár össze, annak a befoglalója
  function slabs(s) {
    var ys = [], out = [], pts = s.walls.map(function (w) { return w.from; }).concat(s.walls.map(function (w) { return w.to; }));
    if (s.area === null) { var xs = pts.map(function (p) { return p.x; }), yy = pts.map(function (p) { return p.y; }); return [{ x0: Math.min.apply(null, xs), x1: Math.max.apply(null, xs), y0: Math.min.apply(null, yy), y1: Math.max.apply(null, yy) }]; }
    pts.forEach(function (p) { if (ys.indexOf(p.y) < 0) ys.push(p.y); }); ys.sort(function (a, b) { return a - b; });
    for (var i = 1; i < ys.length; i++) {
      var m = (ys[i - 1] + ys[i]) / 2, x = s.walls.filter(function (w) { return w.dir.y && (w.from.y - m) * (w.to.y - m) < 0; }).map(function (w) { return w.from.x; }).sort(function (a, b) { return a - b; });
      for (var k = 1; k < x.length; k += 2) out.push({ x0: x[k - 1], x1: x[k], y0: ys[i - 1], y1: ys[i] });
    }
    return out;
  }
  function moved(b, it) { return { x0: b.x0 + it.x, x1: b.x1 + it.x, y0: b.y0 + it.y, y1: b.y1 + it.y }; }
  function around(list) { return list.reduce(function (m, b) { return m ? { x0: Math.min(m.x0, b.x0), y0: Math.min(m.y0, b.y0), x1: Math.max(m.x1, b.x1), y1: Math.max(m.y1, b.y1) } : { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }; }, null); }

  /* Az ET.homeLayout eredményéből jelenet és a geo réteg. on: { rooms: [azonosítók], wall, op, room: amelyik szobáé a wall }; partial: félig felvett szoba, padló nélkül */
  function sceneOf(lay, on, partial) {
    var W = ET.homeWalls(lay, lay.links || []), bare = {}, deep = {}, geo = '', marks = [], leaves = [], ops = '', bad = {}, over = '';
    on = on || {}; on.rooms = on.rooms || []; on.nums = on.nums || on.rooms;
    (lay.doors || []).forEach(function (d) {
      if (!d.joined) return; var a = d.a.opening, b = d.box;
      bare[d.type === 'ajto' && a.swing === 'ki' && a.hinge ? a.id : d.b.opening.id] = true; // az ajtólap ott látszik, amelyik szobába nyílik
      deep[a.id] = deep[d.b.opening.id] = d.thick || 0; if (d.thick === null) marks.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, op: a.id });
    });
    var items = lay.rooms.map(function (o, i) {
      var pb = partial ? null : problem(o.room, o.shape), it = { room: o.room, shape: o.shape, x: o.x, y: o.y, problem: pb, floors: slabs(o.shape).map(function (b) { return moved(b, o); }) }, list = [], hot = (on.tint || on.nums).indexOf(o.room.id) >= 0;
      it.box = around(it.floors); if (pb && pb.level === 'error') bad[i] = true;
      o.shape.walls.forEach(function (w) {
        var s = W.items[i].sides.filter(function (x) { return x.w === w; })[0];
        o.room.openings.forEach(function (x) {
          if (x.wall !== w.id) return; var u0 = s.start + s.step * (x.left || 0), u1 = u0 + s.step * (x.width || 1), d = deep[x.id] !== undefined ? deep[x.id] : W.depth(s, Math.min(u0, u1), Math.max(u0, u1));
          var q = openingSVG(o.room, w, x, d, on.op === x.id || on.twin === x.id, bare[x.id]); list.push(q); x = x.id;
          if (q.q && !marks.some(function (m) { return m.op === x; })) marks.push({ x: o.x + q.q.x, y: o.y + q.q.y, op: x, on: on.op === x });
          if (q.leaf) leaves.push({ x: o.x + q.leaf.x, y: o.y + q.leaf.y, r: q.leaf.r, box: moved(q.leaf.box, o) });
        });
      });
      list.sort(function (a, b) { return !!a.bad - !!b.bad; }); // a hibás nyílás kerül felülre
      var last = o.shape.walls[o.shape.walls.length - 1].to, open = last.x || last.y, move = '<g transform="translate(' + o.x + ' ' + o.y + ')">';
      ops += move + (open && bad[i] ? line(last, o.shape.walls[0].from, 'gap') : '') + list.map(function (q) { return q.geo; }).join('') + o.shape.walls.map(function (w) { return line(w.from, w.to, 'wl' + (on.wall === w.id || on.wall2 === w.id ? ' pick' : '') + (hotWall === w.id ? ' on' : ''), w.id); }).join('') + '</g>';
      it.floor = partial ? '' : move + '<path class="floor' + (hot ? ' sel' : '') + (bad[i] ? ' bad' : '') + '" d="M' + o.shape.corners.map(function (c) { return c.x + ' ' + c.y; }).join('L') + (open ? 'L' + last.x + ' ' + last.y : '') + 'Z"/></g>';
      return it;
    });
    function walls(test) { return W.rects.filter(test).map(rectD).join(''); }
    function isBad(q) { return !!bad[W.items.indexOf(q.item)]; }
    geo = '<path class="wall" d="' + walls(function (q) { return !q.thin && !isBad(q); }) + '"/><path class="wall bad" d="' + walls(function (q) { return !q.thin && isBad(q); }) + '"/>' +
      items.map(function (it) { return it.floor; }).join('') + '<path class="wall thin" d="' + walls(function (q) { return q.thin; }) + '"/>' + (partial ? '' : HZ.geo(lay, on.zn)) + ops;
    (lay.issues || []).forEach(function (e) {
      if (e.code === 'atfed') over += '<rect class="clash" x="' + e.box.x + '" y="' + e.box.y + '" width="' + e.box.w + '" height="' + e.box.h + '"/>';
      if (e.code === 'hurok') over += line(e.from, e.to, 'slip');
    });
    var place = { rooms: lay.rooms.map(function (o) { return o.room; }) }, fits = (lay.fittings || []).map(function (f) {
      var it = lay.rooms.filter(function (o) { return o.room.id === f.room; })[0], q = it && ET.fittingPlace(it, f); return q && { f: f, it: it, p: q, on: on.ft === f.id, bad: ET.fittingIssues(place, f).some(function (x) { return x.level === 'error'; }) };
    }).filter(Boolean);
    var pipes = (lay.home && lay.home.pipes || []).map(function (c) { return pipeItem(lay, c); });
    return { items: items, fits: fits, pipes: pipes, walls: W, marks: marks, leaves: leaves, on: on, partial: !!partial, box: around(W.rects.concat(leaves.map(function (l) { return l.box; }), items.map(function (it) { return it.box; }))), geo: geo + over };
  }
  // key: a jelenet helye a scenes-ben, a rajz ezen a néven találja meg
  function drawing(key, scene, cls, text, more) {
    scenes[key] = scene;
    return '<svg class="plan ' + cls + '"' + (more || '') + ' role="img" aria-label="' + ui.esc(text) + '" data-scene="' + ui.esc(key) + '">' + (key === 'home' ? '<g class="hd-grid"></g>' : '') + '<g class="geo">' + scene.geo + '</g>' + (key === 'home' ? '<g class="hp-pipes"></g>' : '') + '<g class="labels"></g>' + (key === 'home' ? '<g class="hd-hot"></g><g class="hd-grips"></g><g class="hd-ink"></g>' : '') + '</svg>';
  }

  /* Az alaprajz nézete: { id: a terv, k: képpont / mm, x, y: a közepén lévő pont mm-ben }, vagy null: az egész látszik. Nem része a tervnek.
     near: ugyanez, amíg egy lap van nyitva, { key: mi van kiválasztva }; ha nincs, a kiválasztott szoba kerül a szabad részbe. */
  var cam = null, near = null, MARGIN = 32, MARGIN_Y = 27, K_MAX = 0.6;
  function sceneAt(svg) { return scenes[svg.getAttribute('data-scene')]; }
  function isHome(svg) { return svg.classList.contains('home-plan'); }
  function short() { return matchMedia('(max-height: 500px)').matches; } // fektetett telefon: a gombok a rajz mellett vannak
  function sideways() { return short() || matchMedia('(min-width: 900px)').matches; } // a lap a rajz mellett nyílik
  // Gép, fekvő iPad: itt fér el az elemlista, és itt csukható össze a főmenü (js/app.js)
  function broad() { return matchMedia('(min-width: 900px) and (min-height: 501px)').matches; }
  function docked() { var s = ui.sheet(); return !!s && docks(s); }
  function roomy() { return docked() && !ui.sheet().mini; } // a rajzolás utáni kis lap mellett a rajz nézete nem változik
  // A rajz szabad része: ami a nyitott lap fölött marad, különben a bal alsó jelzés és a gombok fölött
  // still: húzás közben egy képkockán belül csak egyszer mérünk; minden újabb mérés a közben kiírt szöveg miatt újra elrendeztetné az oldalt
  var still = null;
  function sizeOf(svg) {
    if (still && still.svg === svg) return Object.assign({}, still.S);
    var b = svg.getBoundingClientRect(), S = { w: b.width, h: b.height, left: b.left, top: b.top, all: b.height }; if (!isHome(svg)) return S;
    var d = document.getElementById('sheet'), q = roomy() && d.open && !sideways() ? d.getBoundingClientRect() : null;
    if (q && q.top < b.bottom) S.h = Math.max(120, q.top - b.top); else if (!roomy() && !short()) S.h -= 52;
    return S;
  }
  function fitOf(svg, S) {
    var b = sceneAt(svg).box, w = b.x1 - b.x0, h = b.y1 - b.y0;
    return { k: Math.max(.002, Math.min((S.w - 2 * MARGIN) / Math.max(w, 1), (S.h - 2 * MARGIN_Y) / Math.max(h, 1), K_MAX)), x: b.x0 + w / 2, y: b.y0 + h / 2 };
  }
  // Nyitott lapnál a kiválasztott szoba a szabad rész közepére, de a lakás többi része is látszik körülötte
  function focusOf(svg, S) {
    var sc = sceneAt(svg), f = fitOf(svg, S), b = sc.box, own = sc.items.filter(function (it) { return sc.on.rooms.indexOf(it.room.id) >= 0; }); if (!own.length) return f;
    var r = around(own.map(function (it) { return it.box; })), k = Math.max(f.k, Math.min(K_MAX, (sc.on.spot || S.h < 260 ? .75 : .58) * Math.min((S.w - 2 * MARGIN) / (r.x1 - r.x0), (S.h - 2 * MARGIN_Y) / (r.y1 - r.y0)))), at = sc.on.spot || { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 }, n = at.n, less = n ? Math.max(0, 900 - Math.max(0, (n.x ? S.w : S.h) / 2 - 2 * MARGIN) / k) : 0;
    if (less) at = { x: at.x - n.x * less, y: at.y - n.y * less }; // kis szobánál, nagy nagyításnál a nyílás ne essen a képen kívülre
    function mid(v, lo, hi, room, edge) { var half = (room / 2 - edge) / k; return hi - lo <= 2 * half ? (lo + hi) / 2 : Math.min(Math.max(v, lo + half), hi - half); }
    return { k: k, x: mid(at.x, b.x0, b.x1, S.w, MARGIN), y: mid(at.y, b.y0, b.y1, S.h, MARGIN_Y) };
  }
  function camOf(svg, S) { return !isHome(svg) ? fitOf(svg, S) : roomy() ? near && near.key === onKey() ? near : focusOf(svg, S) : cam || fitOf(svg, S); }
  /* Rajzolás közben a nézet szabad (cam.free): az új szobától nem ugrik, és a lakáson túlra is tolható, kicsinyíthető. Az „Egész lakás” gomb oldja fel. */
  function loose() { return !roomy() && !!cam && !!cam.free; }
  function limitK(f, k) { return Math.min(Math.max(k, loose() ? Math.min(f.k, .02) / 2 : f.k), Math.max(K_MAX, f.k)); }
  function freeCam(svg) { if (!svg || !sceneAt(svg) || !isHome(svg)) return; if (!cam) { var S = sizeOf(svg), c = camOf(svg, S); cam = { id: ui.plan().id, k: c.k, x: c.x, y: c.y, whole: { k: c.k, x: c.x, y: c.y, w: S.w, h: S.h, W: innerWidth, H: innerHeight, box: JSON.stringify(sceneAt(svg).box) } }; stay(svg, S); } cam.free = true; }
  // Ha a cső magasságának sora miatt kisebb vagy nagyobb lett a rajz helye, és a rajz eddig egészben látszott, most is férjen ki
  function keepWhole(svg, S) {
    if (!cam || roomy()) return; stay(svg, S); var o = cam.whole, f; if (!o) return; if (o.k !== cam.k || o.x !== cam.x || o.y !== cam.y || JSON.stringify(sceneAt(svg).box) !== o.box) { delete cam.whole; return; }
    if (S.h <= o.h + 60 && S.w <= o.w + 60 && (S.h < o.h || S.w < o.w || S.h > o.h || S.w > o.w) && cam.seat.W === o.W && cam.seat.H === o.H) return; // a stay már a helyére tette
    if (o.w !== S.w || o.h !== S.h) { f = fitOf(svg, S); cam.k = o.k = f.k; cam.x = o.x = f.x; cam.y = o.y = f.y; o.w = S.w; o.h = S.h; o.W = innerWidth; o.H = innerHeight; }
  }
  /* Ha csak a rajz helye változott (más eszköznek több a sora, becsukták az elemlistát), a rajz a toll alatt ugyanott marad; ha eddig egészben látszott, annyit
     mozdul, hogy most is kiférjen. Átméretezett ablaknál a közepe marad. cam.seat: a rajz helye a képernyőn és az ablak mérete */
  function stay(svg, S) {
    var a = cam.seat, b = sceneAt(svg).box, was, now, f, o = cam.whole, on = o && o.x === cam.x && o.y === cam.y, slip = slidNow(), y0 = cam.y;
    function edges(q) { return [(b.x0 - cam.x) * cam.k + q.w / 2, q.w / 2 - (b.x1 - cam.x) * cam.k, (b.y0 - cam.y) * cam.k + q.h / 2, q.h / 2 - (b.y1 - cam.y) * cam.k]; } // ennyi hely van a rajz mellett: balra, jobbra, fent, lent
    if (a && a.W === innerWidth && a.H === innerHeight && (a.left !== S.left || a.top !== S.top || a.w !== S.w || a.h !== S.h)) {
      was = edges(a); cam.x += (S.left + S.w / 2 - a.left - a.w / 2) / cam.k; cam.y += (S.top + S.h / 2 - a.top - a.h / 2) / cam.k; now = edges(S);
      if (was.every(function (v) { return v >= 0; }) && now.some(function (v, i) { return v < Math.min(was[i], i < 2 ? MARGIN : MARGIN_Y); })) {
        f = fitOf(svg, S); if (f.k < cam.k) { cam.k = f.k; cam.x = f.x; cam.y = f.y; }
        else { cam.x += (Math.min(0, now[0] - MARGIN) || Math.max(0, MARGIN - now[1])) / cam.k; cam.y += (Math.min(0, now[2] - MARGIN_Y) || Math.max(0, MARGIN_Y - now[3])) / cam.k; }
      }
      if (on) { o.x = cam.x; o.y = cam.y; o.k = cam.k; } if (slip) { slid.from += cam.y - y0; slid.x = cam.x; slid.y = cam.y; slid.k = cam.k; }
    }
    cam.seat = { left: S.left, top: S.top, w: S.w, h: S.h, W: innerWidth, H: innerHeight };
  }
  function refit() { if (!cam || !cam.free) cam = null; }
  function setCam(svg, S, k, x, y) {
    var f = fitOf(svg, S), b = sceneAt(svg).box, whole, open = loose(), pad = open ? 10000 : 0; k = limitK(f, k); whole = !open && k <= f.k * 1.001;
    // a rajz nem tolható ki a képből
    var c = { id: ui.plan().id, k: k, x: whole ? f.x : Math.min(Math.max(x, b.x0 - pad), b.x1 + pad), y: whole ? f.y : Math.min(Math.max(y, b.y0 - pad), b.y1 + pad) }; if (open) c.free = true;
    if (roomy()) { c.key = onKey(); near = c; } else cam = whole ? null : c;
    place(svg);
  }
  // A képernyő (sx, sy) pontján lévő (mx, my) mm-es pont ott marad k nagyításnál is
  function zoomAt(svg, S, k, mx, my, sx, sy) {
    k = limitK(fitOf(svg, S), k);
    setCam(svg, S, k, mx - (sx - S.left - S.w / 2) / k, my - (sy - S.top - S.h / 2) / k);
  }
  function pointAt(svg, S, sx, sy) { var c = camOf(svg, S); return { x: c.x + (sx - S.left - S.w / 2) / c.k, y: c.y + (sy - S.top - S.h / 2) / c.k }; }

  // ---- Feliratok és méretvonalak ----
  var FONT = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', ink = null, wide = {};
  function widthOf(text, font) {
    var id = font + '|' + text; if (wide[id] === undefined) { ink = ink || document.createElement('canvas').getContext('2d'); ink.font = font + ' ' + FONT; wide[id] = ink.measureText(text).width; }
    return wide[id];
  }
  function hits(a, b) { return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; }
  function boxAt(x, y, w, h) { return [x - w / 2, y - h / 2, x + w / 2, y + h / 2]; }

  // ---- Szerelvények rajzjelei ----
  /* Egyezményes alaprajzi jelek, képernyőpontban. A falon lévőnél a (0, 0) a fal síkja, y a szoba belseje felé nő; a mennyezetinél a jel közepe.
     w: a fél szélesség, d: a mélység, svg: a jel, cap: [szöveg, y, méret] */
  function fitSymbol(f) {
    function c(y, r) { return '<circle cy="' + y + '" r="' + r + '"/>'; }
    var stem = f.on === 'fal', K = ET.FITTINGS[f.kind], y;
    if (f.kind === 'eloszto') return { w: 17, d: 14, svg: '<path class="hf-face" d="M-16 1H16V13H-16Z"/><path class="hf-fill" d="M-16 13L16 1V13Z"/>' };
    if (f.kind === 'dugalj') return { w: 8.5, d: f.count > 1 ? 19 : 14, svg: '<path d="M0 0V5M-7.5 5H7.5M-7 12A7 7 0 0 1 7 12"/>', cap: f.count > 1 ? [String(f.count), 14, 10] : null };
    if (f.kind === 'kiselo') return { w: 12, d: 11, svg: '<path class="hf-face" d="M-11 1H11V10H-11Z"/><path class="hf-fill" d="M-11 10L11 1V10Z"/>' };
    if (ET.FITTINGS[f.kind].tool === 'kapcsolo') { // a kar végén a vonás: egy pólus
      var arm = function (x, s) { return 'M' + 2.2 * x + ' ' + (10 + 2.4 * s) + 'L' + 6.6 * x + ' ' + (10 + 7.6 * s) + 'l' + 3 * x + ' ' + -2.5 * s; }, d = { kapcsolo: arm(1, 1), csillar: arm(1, 1) + arm(-1, 1), valto: arm(1, 1) + arm(-1, -1), kereszt: arm(1, 1) + arm(-1, -1) + arm(-1, 1) + arm(1, -1) }[f.kind];
      return { w: 10, d: 19, svg: '<path d="M0 0V7' + d + '"/><circle class="hf-face" cy="10" r="3.1"/>' };
    }
    y = stem ? 11 : 0; var out = { w: 8.5, d: stem ? 19 : 17, svg: stem ? '<path d="M0 0V4"/>' : '' };
    if (f.kind === 'lampa') out.svg += '<circle class="hf-face" cy="' + y + '" r="7.2"/><path d="M-5 ' + (y - 5) + 'l10 10M5 ' + (y - 5) + 'l-10 10"/>';
    else if (f.kind === 'doboz') out.svg += '<circle class="hf-face" cy="' + y + '" r="6.5"/><circle class="hf-fill" cy="' + y + '" r="2.2"/>';
    else if (f.kind === 'egyeb') { out.svg += '<path class="hf-face" d="M0 ' + (y - 8) + 'l8 8l-8 8l-8-8Z"/>'; out.cap = [(f.name.charAt(0) || '?').toUpperCase(), y, 9]; }
    else if (f.kind === 'klima') { out.w = 13; out.svg = (stem ? '' : '<g transform="translate(0 -9)">') + '<rect class="hf-face" x="-13" y="1" width="26" height="9" rx="2"/><path d="M-9 7H9M-7 13q2 2.5 0 5M0 13q2 2.5 0 5M7 13q2 2.5 0 5"/>' + (stem ? '' : '</g>'); }
    else if (/^fozolap/.test(f.kind)) { out.w = 11; out.d = 21; out.svg = '<rect class="hf-face" x="-11" y="1" width="22" height="20" rx="2"/><circle cx="-7.4" cy="4.6" r="1.9"/><circle cx="7.4" cy="4.6" r="1.9"/><circle cx="-7.4" cy="17.4" r="1.9"/><circle cx="7.4" cy="17.4" r="1.9"/>'; out.cap = [K.three ? '3F' : '1F', 11, 8]; }
    else if (f.kind === 'suto') { out.w = 10; out.svg = '<rect class="hf-face" x="-10" y="1" width="20" height="18" rx="2"/><path d="M-10 6.5H10M-6 3.8h.01M0 3.8h.01M6 3.8h.01"/><rect x="-6" y="9.5" width="12" height="6" rx="1"/>'; }
    else if (f.kind === 'bojler') { out.w = 9; out.svg = '<rect class="hf-face" x="-9" y="1" width="18" height="20" rx="6"/><path d="M-4.5 9q2.2-2.5 4.5 0t4.500 0M-4.5 14q2.2-2.5 4.5 0t4.500 0"/>'; }
    else { out.w = 11; out.svg += '<rect class="hf-face" x="-10" y="' + (y - 6.5) + '" width="20" height="13" rx="6.5"/>'; out.cap = [K.three ? '3F' : '1F', y, 9]; }
    return out;
  }
  // A jel a helyén. off: ennyivel beljebb kezdődik, mert a fal tövében már van egy másik
  function fitSVG(f, x, y, n, z, off, cls, style) {
    var s = fitSymbol(f), a = Math.round(Math.atan2(n.y, n.x) * 180 / Math.PI) - 90;
    return '<g class="hf-sym ' + (cls || '') + '"' + (style ? ' style="' + style + '"' : '') + ' data-ft="' + ui.esc(f.id || '') + '" transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + a + ') scale(' + z.toFixed(2) + ')">' + (off ? '<path class="hf-lead" d="M0 0V' + off + '"/>' : '') +
      '<g transform="translate(0 ' + off + ')">' + s.svg + (s.cap ? '<text transform="translate(0 ' + s.cap[1] + ') rotate(' + -a + ')" style="font-size:' + s.cap[2] + 'px">' + ui.esc(s.cap[0]) + '</text>' : '') + '</g></g>';
  }
  function isMain(sc) { return scenes.home === sc; } // a lapokon lévő kis rajzok nem
  function fitZoom(c) { return c.z || Math.min(1.6, Math.max(1, c.k / .1)); }
  /* Hol vannak a jelek a képernyőn (a rajz bal felső sarkától): [{ q: a jelenet eleme, x, y: a fal síkján vagy a közepe, cx, cy: a jel közepe, off, z, b: doboz }].
     Egymásra kerülő jelek (például dugalj a kapcsoló alatt) egymás mögé, a szoba belseje felé sorakoznak. A rajz és a koppintás is ezt használja. */
  function fitSpots(sc, c, S) {
    var z = fitZoom(c), taken = [];
    return (sc.fits || []).slice().sort(function (a, b) { return (b.f.kind === 'eloszto') - (a.f.kind === 'eloszto') || (a.f.height || 0) - (b.f.height || 0); }).map(function (q) {
      var s = fitSymbol(q.f), n = q.p.n, x = (q.p.x - c.x) * c.k + S.w / 2, y = (q.p.y - c.y) * c.k + S.h / 2, off = 0, r = { q: q, x: x, y: y, z: z }, k;
      function put() { var m = q.p.wall ? (off + s.d / 2) * z : 0; r.cx = x + n.x * m; r.cy = y + n.y * m; r.b = boxAt(r.cx, r.cy, (n.x ? s.d : 2 * s.w) * z, (n.x ? 2 * s.w : s.d) * z); }
      put(); if (q.p.wall) for (k = 0; k < 4 && taken.some(function (t) { return hits([r.b[0] + 1.5, r.b[1] + 1.5, r.b[2] - 1.5, r.b[3] - 1.5], t); }); k++) { off += 15; put(); }
      r.off = off; taken.push(r.b); return r;
    });
  }
  // A képernyő (sx, sy) pontjához legközelebbi szerelvény, ha egy ujjnyira van tőle: { q, d, … } vagy null
  var FINGER = 22;
  function pickFit(svg, sx, sy, reach) {
    var S = sizeOf(svg), best = null; fitSpots(sceneAt(svg), camOf(svg, S), S).forEach(function (r) { var d = Math.hypot(sx - S.left - r.cx, sy - S.top - r.cy); if (d <= (reach || FINGER) && (!best || d < best.d)) { r.d = d; best = r; } });
    return best;
  }

  function labelsOf(sc, c, S, zoomed) {
    var taken = [], lines = [], html = ''; sc.nums = []; sc.names = [];
    function X(mm) { return (mm - c.x) * c.k + S.w / 2; }
    function Y(mm) { return (mm - c.y) * c.k + S.h / 2; }
    function px(b) { return [X(b.x0), Y(b.y0), X(b.x1), Y(b.y1)]; }
    var walls = sc.walls.rects.map(px), floors = sc.items.reduce(function (l, it) { return l.concat(it.floors.map(px)); }, []), leaves = sc.leaves.map(function (l) { return { x: X(l.x), y: Y(l.y), r: l.r * c.k + 2, b: px(l.box) }; });
    function free(b) { return !taken.some(function (t) { return hits(b, t); }); }
    // a nyitott ajtó negyedköre: a dobozának az a pontja számít, amelyik a pánthoz a legközelebb van
    function swung(b) {
      return leaves.some(function (l) {
        if (!hits(b, l.b)) return false; var x = Math.min(Math.max(l.x, Math.max(b[0], l.b[0])), Math.min(b[2], l.b[2])), y = Math.min(Math.max(l.y, Math.max(b[1], l.b[1])), Math.min(b[3], l.b[3])); return Math.hypot(x - l.x, y - l.y) < l.r;
      });
    }
    function t(cls, x, y, text, more) { return '<text class="' + cls + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '"' + (more || '') + '>' + ui.esc(text) + '</text>'; }

    var pipes = pipeSegs(sc).map(function (g) { return [X(g.from.x), Y(g.from.y), X(g.to.x), Y(g.to.y)]; });
    function piped(b) { b = [b[0] - 3, b[1] - 3, b[2] + 3, b[3] + 3]; return pipes.some(function (l) { return crosses(l, b); }); } // csövön van-e; a felirat lehetőleg mellé kerül

    var grips = gripSpots(sc, c, S); grips.forEach(function (g) { taken.push(g.end ? boxAt(g.x, g.y, 20, 20) : boxAt(g.x, g.y, g.flat ? 30 : 18, g.flat ? 18 : 30)); });
    // a kiválasztott nyílás szélessége a fal mellett, lehetőleg a szoba felől
    var ends = sc.on.grip === 'op' ? gripSpots(sc, c, S, true) : []; if (ends.length) (function (g, h) {
      var wall = byId(g.wallIn.item.shape.walls, g.wallIn.id), n = wall.inside, text = num(byId(g.wallIn.item.room.openings, g.op).width), w = widthOf(text, '700 13px') + 8, x = (g.px + h.px) / 2, y = (g.py + h.py) / 2;
      var list = [18, 24, 32, -20, -28, -36].map(function (d) { return { b: g.flat ? boxAt(x, y + n.y * d, w, 15) : boxAt(x + n.x * d, y, 15, w), d: d }; }), ok = list.filter(function (q) { return free(q.b); }), best = ok.filter(function (q) { return !swung(q.b) && !walls.some(function (z) { return hits(q.b, z); }) && !piped(q.b); })[0] || ok[0] || list[0], b = best.b;
      taken.push(b); sc.nums.push({ b: b, op: g.op, hit: reach(b, g.flat, g.flat ? n.y * best.d : n.x * best.d) });
      html += '<g class="hd-w" data-width="' + ui.esc(g.op) + '"><text transform="translate(' + ((b[0] + b[2]) / 2).toFixed(1) + ' ' + ((b[1] + b[3]) / 2).toFixed(1) + ')' + (g.flat ? '' : ' rotate(-90)') + '">' + text + '</text></g>';
    })(ends[0], ends[1]);
    sc.marks.forEach(function (m) {
      var x = X(m.x), y = Y(m.y), b = boxAt(x, y, 18, 18); if (!free(b)) return; taken.push(b);
      html += '<g class="mark' + (m.on ? ' on' : '') + '" transform="translate(' + x + ' ' + y + ')"><circle r="9"/><text>?</text></g>';
    });

    var spots = fitSpots(!sc.print && HA.hides() ? Object.assign({}, sc, { fits: (sc.fits || []).filter(function (q) { return q.f.kind !== 'doboz'; }) }) : sc, c, S); spots.forEach(function (r) {
      var look = !sc.print && HC.fitLook(r.q.f) || {}; taken.push(r.b); if (r.off) taken.push([Math.min(r.x, r.cx) - 1, Math.min(r.y, r.cy) - 1, Math.max(r.x, r.cx) + 1, Math.max(r.y, r.cy) + 1]);
      html += (r.q.on ? '<circle class="hf-ring" cx="' + r.cx.toFixed(1) + '" cy="' + r.cy.toFixed(1) + '" r="' + (17 * r.z).toFixed(1) + '"/>' : '') + fitSVG(r.q.f, r.x, r.y, r.q.p.n, r.z, r.off, (r.q.p.wall ? '' : 'hf-top ') + (r.q.on ? 'on ' : '') + (r.q.bad ? 'bad ' : '') + (r.q.on ? '' : look.cls || ''), look.style);
    });
    // a szoba neve és területe: a szoba közepéhez legközelebbi hely, ahol falba, ajtóba és másik feliratba sem ér
    function nameOf(it) {
      if (sc.partial) return;
      var core = ET.roomCore(it.shape), cx = X(it.x + core.x + core.w / 2), cy = Y(it.y + core.y + core.h / 2), full = roomName(it.room), sub = it.problem ? it.problem.short : sqm(it.shape.area), b = px(it.box), found = null;
      var edges = it.shape.walls.map(function (w) { var x0 = X(it.x + w.from.x), x1 = X(it.x + w.to.x), y0 = Y(it.y + w.from.y), y1 = Y(it.y + w.to.y); return [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]; }), own = it.floors.map(px);
      function search(w, h, doors, clear) {
        var best = null, step = Math.max(3, Math.min(b[2] - b[0], b[3] - b[1]) / 26);
        function test(x, y) {
          var q = boxAt(x, y, w, h), d = Math.hypot(x - cx, y - cy); if (best && d >= best.d) return;
          if (!own.some(function (o) { return x > o[0] && x < o[2] && y > o[1] && y < o[3]; }) || edges.some(function (e) { return e[0] < q[2] && e[2] > q[0] && e[1] < q[3] && e[3] > q[1]; }) || !free(q) || doors && swung(q) || clear && piped(q)) return;
          best = { x: x, y: y, d: d };
        }
        test(cx, cy); for (var y = b[1] + h / 2; y <= b[3] - h / 2 + .1; y += step) for (var x = b[0] + w / 2; x <= b[2] - w / 2 + .1; x += step) test(x, y); return best;
      }
      (pipes.length ? [[13.5, true, true], [11.5, true, true]] : []).concat([[13.5, true], [11.5, true], [13.5, false], [11, false]]).some(function (v) {
        var w = Math.max(widthOf(full, '600 ' + v[0] + 'px'), v[1] ? widthOf(sub, '400 11.5px') : 0) + 6; found = search(w, v[1] ? 32 : 17, true, v[2]);
        if (found) { found.size = v[0]; found.two = v[1]; found.w = w; found.text = full; } return found;
      });
      if (!found) { // nincs szabad hely az egész névnek: rövidítve, ha kell, az ajtón
        var room = core.w * c.k, n = full.length, s = full; if (core.h * c.k < 15) return;
        while (n > 1 && widthOf(s, '600 11px') > room - 5) s = full.slice(0, --n).trim() + '…'; if (n <= 1) return;
        var q = boxAt(cx, cy, widthOf(s, '600 11px'), 15); found = search(q[2] - q[0], 15, true) || search(q[2] - q[0], 15, false); if (!found) return early[it.room.id] = false; found.size = 11; found.two = false; found.w = q[2] - q[0]; found.text = s;
      }
      taken.push(boxAt(found.x, found.y, found.w, found.two ? 32 : 16)); sc.names.push(taken[taken.length - 1]);
      html += t('n1', found.x, found.y + (found.two ? -3 : 4.5), found.text, found.size === 13.5 ? '' : ' style="font-size:' + found.size + 'px"') + (found.two ? t('n2', found.x, found.y + 12, sub) : '');
    }
    // nyomtatásban a szűk szobák neve előbb kap helyet, mint a körszámok: azok kitérnek, a név nem tud
    var early = {}; if (sc.print) sc.items.forEach(function (it) { var b = px(it.box); if (Math.min(b[2] - b[0], b[3] - b[1]) < 90) { early[it.room.id] = true; nameOf(it); } });
    if (sc.print) html += sc.print.marks(spots, free, taken, swung); // a nyomtatott rajz saját jelei (js/doc-plan.js)
    if (isMain(sc)) html += HC.badges(spots, free, taken, S) + HQ.badges(spots, free, taken, S);

    // a kiválasztott szoba falainak sorszáma a fal belső oldalán, a nyílások között
    sc.items.forEach(function (it) {
      if (sc.on.nums.indexOf(it.room.id) < 0) return;
      it.shape.walls.forEach(function (w, i) {
        var at = [.5, .35, .65, .2, .8, .1, .9].map(function (k) { return k * w.len; }), gap = null, best = null;
        ET.freeSpots(it.room, w.id).forEach(function (g) { if (!gap || g.to - g.from > gap.to - gap.from) gap = g; }); if (gap) at.unshift((gap.from + gap.to) / 2);
        var row = function (off) { return at.map(function (mm) { return { x: X(it.x + w.from.x + w.dir.x * mm) + w.inside.x * off, y: Y(it.y + w.from.y + w.dir.y * mm) + w.inside.y * off }; }); }, list = row(14); if (sc.on.grip) list = list.concat(row(22)); // rövid falon a pont mellől beljebb
        best = list.filter(function (p) { var b = boxAt(p.x, p.y, 19, 19); return free(b) && !swung(b); })[0] || list.filter(function (p) { return free(boxAt(p.x, p.y, 15, 15)); })[0] || list[0];
        taken.push(boxAt(best.x, best.y, 19, 19));
        html += '<g class="no' + (sc.on.wall === w.id || sc.on.wall2 === w.id || hotWall === w.id ? ' on' : '') + '" data-wall="' + ui.esc(w.id) + '" transform="translate(' + best.x.toFixed(1) + ' ' + best.y.toFixed(1) + ')"><circle r="8.5"/><text>' + (i + 1) + '</text></g>';
      });
    });

    sc.items.forEach(function (it) { if (!early[it.room.id]) nameOf(it); });

    /* Méretvonal a szobán kívül, a fal mellett; a szemközti egyforma falak egyet kapnak. Ha ott nincs hely, kijjebb, nagyítva a szobán belül.
       A hosszabb fal előbb kap helyet, ami végül sem fér el, az elmarad. */
    if (sc.print && !sc.print.dims) return html + sc.print.tags(X, Y, free, taken, walls);
    var list = [];
    sc.items.forEach(function (it, i) {
      var seen = {}; sc.walls.items[i].sides.forEach(function (s) { var id = s.axis + s.lo + ':' + s.hi; if (seen[id]) seen[id].sides.push(s); else list.push(seen[id] = { axis: s.axis, lo: s.lo, hi: s.hi, sides: [s] }); });
    });
    list.sort(function (a, b) { return b.hi - b.lo - a.hi + a.lo; }).forEach(function (d) {
      var flat = d.axis === 'x', P = flat ? X : Y, Q = flat ? Y : X, end = flat ? S.w : S.h, a = P(d.lo), b = P(d.hi), text = num(d.hi - d.lo), w = widthOf(text, '500 11px') + 6;
      var from = Math.max(a, 6), to = Math.min(b, end - 6), m = (from + to) / 2; if (to - from < Math.min(b - a, w)) return; // a látható rész közepén
      function put(at, face, loose, trim) { // at: a vonal helye a falra merőlegesen; trim: beugrónál a vonal vége a sarok másik falára ér
        var T = trim ? 160 * c.k + 6 : 0, M = flat ? [a - 3 + T, at - 2, b + 3 - T, at + 2] : [at - 2, a - 3 + T, at + 2, b + 3 - T];
        var c1 = at - 9.5, box = flat ? boxAt(m, c1, w, 13) : boxAt(c1, m, 13, w), L = flat ? [a - 3, at - 2, b + 3, at + 2] : [at - 2, a - 3, at + 2, b + 3];
        if (b - a < w - 4 || box[0] < 1 || box[1] < 1 || box[2] > S.w - 1 || box[3] > S.h - 1 || !free(box) || swung(box) || piped(box) || lines.some(function (l) { return hits(box, l.b) || l.flat === flat && hits([L[0] - (flat ? 0 : 7), L[1] - (flat ? 7 : 0), L[2] + (flat ? 0 : 7), L[3] + (flat ? 7 : 0)], l.b); }) || taken.some(function (q) { return hits(L, q); })) return false;
        if (walls.some(function (q) { return hits(box, q) || !loose && hits(M, q); }) || !loose && (floors.some(function (q) { return hits(box, q) || hits(M, q); }) || leaves.some(function (l) { return hits(M, l.b); }) || floors.some(function (q) { return hits(flat ? [a + 2, Math.min(at, face), b - 2, Math.max(at, face)] : [Math.min(at, face), a + 2, Math.max(at, face), b - 2], q); }))) return false; // a fal és a vonala között nem lehet másik szoba
        taken.push(box); lines.push({ b: L, flat: flat });
        var to = d.sides.map(function (s) { return c1 - Q(s.at); }).sort(function (p, q) { return Math.abs(p) - Math.abs(q); })[0]; sc.nums.push({ b: box, sides: d.sides, hit: reach(box, flat, to) });
        html += '<g class="dim" data-wall="' + ui.esc(d.sides.map(function (s) { return s.id; }).join(' ')) + '"><path d="' + (flat ? 'M' + a + ' ' + at + 'H' + b + 'M' + (a - 4) + ' ' + (at + 4) + 'l8-8M' + (b - 4) + ' ' + (at + 4) + 'l8-8' : 'M' + at + ' ' + a + 'V' + b + 'M' + (at - 4) + ' ' + (a + 4) + 'l8-8M' + (at - 4) + ' ' + (b + 4) + 'l8-8') + '"/>' +
          (flat ? t('d', m, at - 5, text) : '<text class="d" transform="translate(' + (at - 5).toFixed(1) + ' ' + m.toFixed(1) + ') rotate(-90)">' + text + '</text>') + '</g>';
        return true;
      }
      var sides = d.sides.slice().sort(function (p, q) { return p.at - q.at; });
      function outside(trim) { return [0, 16, 32].some(function (more) { return sides.some(function (s) { var e = Q(s.at) + s.out * (sc.walls.depth(s, d.lo, d.hi) || THIN / 2) * c.k; return put(e + (s.out < 0 ? -9 - more : 20 + more), e, false, trim); }); }); }
      outside(false) || outside(true) ||
        zoomed && sides.some(function (s) { return put(Q(s.at) + (s.out < 0 ? 24 : -9), 0, true); });
    });
    if (sc.print || HA.hides()) return html;
    if (isMain(sc)) html += bundleTags(sc, spots, S, X, Y, free, taken);
    return html + boreTags(sc, c, S, X, Y, pipes, free, taken, walls);
  }

  var hotWall = null; // a szerkesztett fal: a rajzon is kiemelve
  function place(svg) {
    var S = sizeOf(svg), sc = sceneAt(svg); if (!S.w || !S.h || !sc || !sc.box) return; if (isHome(svg)) keepWhole(svg, S);
    var c = camOf(svg, S), f = fitOf(svg, S);
    svg.querySelector('.geo').setAttribute('transform', 'translate(' + (S.w / 2 - c.x * c.k) + ' ' + (S.h / 2 - c.y * c.k) + ') scale(' + c.k + ')');
    var hp = svg.querySelector('.hp-pipes'); if (hp) hp.innerHTML = pipesSVG(sc, c, S) + (isMain(sc) ? HA.ghost(c, S) : ''); svg.querySelector('.labels').innerHTML = labelsOf(sc, c, S, c.k > f.k * 1.25);
    var fit = document.querySelector('[data-act="planfit"]'); if (fit && isHome(svg)) fit.disabled = !cam && !roomy();
    if (isHome(svg)) { drawGrid(svg, c, S); drawGrips(svg, c, S); drawInk(svg, c, S); drawMenu(svg, sc, c, S); placePad(svg, sc, c, S); }
  }
  function planSVG() { return document.querySelector('#app .home-plan'); }

  /* Mi van az alaprajznak ezen a pontján (képernyő)? { room, wall, op, at: a fal bal sarkától, item: a szoba helye a rajzon }; csak ami eltalálható, vagy null.
     A fal sávja legalább 44 képpont széles. Kicsinek látszó szobában a sáv nagyobb része kívülre esik, hogy a szoba közepe a szobáé maradjon. */
  var BAND = 44;
  function pick(svg, sx, sy) {
    var S = sizeOf(svg), k = camOf(svg, S).k, m = pointAt(svg, S, sx, sy), lay = layout(ui.plan()), best = null, home = null, own = null;
    lay.rooms.forEach(function (it) {
      var s = it.shape, x = m.x - it.x, y = m.y - it.y, pts = s.corners.concat(s.walls[s.walls.length - 1].to), core = ET.roomCore(s), inner = Math.min(BAND / 2, Math.min(core.w, core.h) * k / 4), inside = false;
      pts.forEach(function (a, i) { var b = pts[(i + 1) % pts.length]; if (a.y > y !== b.y > y && x < a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y)) inside = !inside; });
      if (inside) home = { room: it.room, item: it };
      s.walls.forEach(function (w) {
        var dx = x - w.from.x, dy = y - w.from.y, along = dx * w.dir.x + dy * w.dir.y, on = Math.min(Math.max(along, 0), w.len), d = Math.hypot(dx - w.dir.x * on, dy - w.dir.y * on) * k;
        if (d > (inside ? inner : BAND - inner)) return; var hit = { d: d, inside: inside, room: it.room, item: it, wall: w, at: Math.round(on / 10) * 10, op: null, along: along };
        if (!best || d < best.d) best = hit; if (inside && (!own || own.room !== it.room || d < own.d)) own = hit;
      });
    });
    // a szoba belseje előbbre való, mint a szomszéd szoba kívülre eső sávja; a közös falon a saját fala számít
    if (home && own && own.room === home.room) best = own; if (!best || home && home.room !== best.room) return home;
    best.at = Math.min(best.at, best.wall.len);
    var near = Infinity; best.room.openings.forEach(function (o) {
      if (o.wall !== best.wall.id || o.left === null) return;
      var w = o.width || 0, half = Math.max(w / 2, BAND / 2 / k), d = Math.abs(best.along - o.left - w / 2); if (d <= half && d < near) { near = d; best.op = o; }
    });
    return best;
  }

  // ---------- A fül ----------
  /* view: 'plan' | '3d' | 'rooms'. origin: ha a szoba a listából vagy a 3D képről nyílt, bezáráskor oda tér vissza.
     Az alsó lapok (docks) mellett a rajz látható és használható marad; a diktálás külön ablak. */
  var view = 'plan', origin = null, planId = null, DOCK = { circuits: 1, pull: 1, fitting: 1, pipe: 1, heights: 1, room: 1, opening: 1, align: 1, todo: 1, newroom: 1, help: 1, auto: 1, box: 1, sums: 1, steps: 1, rings: 1, fill: 1, diff: 1, zone: 1 };
  function docks(s) { return DOCK[s.kind] === 1; }
  function show(v) { origin = null; stopDraw(); leavePipe(); view = v; if (docked()) { leaveOpening(); ui.closeSheet(); } ui.render(); ui.now(); }
  // A szoba, a nyílás és az igazítás lapja mindig a rajz mellett nyílik
  function openS(s) {
    if (/^(room|opening|align|fitting|pipe|zone)$/.test(s.kind) && view !== 'plan') { origin = view; view = 'plan'; ui.render(); }
    ui.openSheet(s);
  }
  function closed() { document.getElementById('sheet').classList.remove('mini'); if (ui.sheet()) return; slideBack(); leaveOpening(); near = null; hotWall = null; if (origin) { view = origin; origin = null; ui.render(); } else paint(); }

  // Minden, ami hiányzik vagy hibás: [{ level, title, text, room, opening, link, focus: a mező }]; a hibák elöl
  function todos(p) {
    var list = [], h = p.home, lay, groups = {}, n; if (!h) return list; lay = layout(p);
    function add(level, title, text, more) { var x = { level: level, title: title, text: upper(text) }; for (var k in more) x[k] = more[k]; list.push(x); }
    h.rooms.forEach(function (r) {
      var bad = problem(r, ET.roomShape(r)); if (bad) add(bad.level, label(p, r), bad.text, { room: r.id });
      if (r.height === null) add('warn', label(p, r), 'hiányzik a belmagasság.', { room: r.id, focus: 'room:height' });
    });
    var short = {};
    ET.homeOpenings(h).forEach(function (x) {
      var r = x.room, o = x.opening, miss = [], me = { room: r.id, opening: o.id }, where = openingName(o) + ', ' + (x.twin ? label(p, r) + ' – ' + label(p, x.twin.room) : label(p, r));
      [[r, o]].concat(x.twin ? [[x.twin.room, x.twin.opening]] : []).forEach(function (q) { errorsOf(q[0], q[1]).forEach(function (e) { add('error', openingName(q[1]) + ', ' + label(p, q[0]), e.text, { room: q[0].id, opening: q[1].id }); }); });
      if (!o.type) miss.push('a fajtája'); if (!o.wall) miss.push('a fala'); if (o.left === null) miss.push('a helye'); if (o.width === null) miss.push('a szélessége'); if (miss.length && x.twin) short[x.twin.link.id] = true;
      if (o.height === null) miss.push('a magassága'); if (o.type === 'ablak' && (o.sill === null || o.sill === undefined)) miss.push('a parapetmagassága'); if (o.type === 'ajto' && (!o.hinge || !o.swing)) miss.push('a nyitásiránya');
      if (miss.length) add('warn', where, 'hiányzik ' + miss.slice(0, -1).join(', ') + (miss.length > 1 ? ' és ' : '') + miss[miss.length - 1] + '.', me);
    });
    ET.fittings(h).forEach(function (f) {
      var r = byId(h.rooms, f.room); if (r) ET.fittingIssues(h, f).forEach(function (e) { add(e.level, ET.fittingName(f) + ', ' + label(p, r), e.text, { room: r.id, fitting: f.id, focus: e.code === 'magassag' ? 'room:ft:height' : null }); });
    });
    HB.todos(p).forEach(function (e) { add(e.level, e.title, e.text, { room: e.room, fitting: e.fitting }); });
    HC.todos(p).forEach(function (e) { add('warn', e.title, e.text, { room: e.room, fitting: e.fitting, ring: true }); });
    HZ.todos(p, lay).forEach(function (e) { add(e.level, e.title, e.text, { room: e.room, zone: e.zone }); });
    pipeTodos(h, lay).forEach(function (e) { add(e.level, e.title, e.text, { pipe: e.pipe, pt: e.pt, focus: e.focus, own: e.own }); });
    lay.issues.forEach(function (e) { if (e.code !== 'hianyos' || !short[e.link]) add(e.level, e.title, e.code === 'vastagsag' ? 'hiányzik a falvastagság.' : e.text, { link: e.link, room: e.rooms[e.walls ? 0 : 1], walls: e.walls, focus: e.code === 'vastagsag' ? 'thick' : null }); });
    lay.rooms.forEach(function (o) { (groups[o.group] = groups[o.group] || []).push(o.room); }); n = Object.keys(groups).length;
    if (n > 1) {
      var lone = Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) { return a.length - b.length; })[0][0];
      add('warn', n === lay.rooms.length ? 'A szobák még nincsenek egymáshoz illesztve' : label(p, lone) + ' külön áll', (lay.rooms.some(function (o) { return o.fixed; }) ? 'húzd a helyére a rajzon, vagy ' : '') + 'a közös ajtónál add meg, melyik szobába nyílik.', { room: lone.id, tab: 'ops' });
    }
    return list.filter(function (x) { return x.level === 'error'; }).concat(list.filter(function (x) { return x.level !== 'error'; }));
  }
  // A 3D hibalistáján a teendők mellett: a hibás kapcsoló–lámpa párok (a Teendők számába nem számítanak bele)
  function checks(p) { return ET.pairIssues(p.home).map(function (e) { return { level: 'warn', title: 'Kapcsoló–lámpa pár', text: e.text, room: e.room, fitting: e.fitting }; }); }
  function todoText(list) {
    var bad = list.filter(function (x) { return x.level === 'error'; }).length, miss = list.length - bad;
    return [bad ? bad + ' hiba' : '', miss ? miss + ' hiányzó adat' : ''].filter(Boolean).join(' · ');
  }
  function todoGo(e) {
    if (e.walls) { openS({ kind: 'opening', id: e.room, wall: e.walls[0] }); focusKey('room:op:gap:' + e.walls[1]); return; }
    if (e.link) { var b = document.createElement('button'); b.setAttribute('data-link', e.link); b.setAttribute('data-id', e.room); fitClick('fit', b); if (e.focus === 'thick') focusKey(ui.sheet().kind === 'align' ? 'room:al:thick' : 'room:op:thick'); return; }
    if (e.pipe) { openPipe({ pipe: e.pipe, pt: e.pt }); if (e.focus) focusKey(e.focus); return; }
    openS(e.zone ? HZ.sheet(e.zone) : e.fitting ? { kind: 'fitting', id: e.room, ft: e.fitting } : e.opening ? { kind: 'opening', id: e.room, op: e.opening } : { kind: 'room', id: e.room, tab: e.tab }); if (e.focus) focusKey(e.focus);
  }

  // Ami most a rajzon ki van választva: a nyitott lapból, vagy ami a bezárása után kijelölve maradt (picked)
  function onOf(p) {
    var s = picked(p), on = { rooms: [], nums: [], wall: null, op: null }; if (!s) return on;
    if (s.kind === 'room') { on.rooms = on.nums = [s.id]; on.grip = 'room'; }
    if (s.kind === 'opening') { var r = find(p, s.id), o = r && s.op && byId(r.openings, s.op), t = o && ET.twinOf(p.home, o.id); on.rooms = [s.id]; on.op = s.op || null; on.wall = o ? null : s.wall; on.grip = o ? 'op' : 'wall'; if (t) on.twin = t.opening.id; if (!o || !o.wall || s.walls) on.nums = [s.id]; if (s.join) on.nums = on.nums.concat(s.join); }
    if (s.kind === 'fitting') { var ft = ET.fittingById(p.home, s.ft); on.rooms = [s.id]; on.ft = s.ft; if (ft && ft.on !== 'fal') on.nums = [s.id]; else if (ft) on.wall = ft.wall; }
    if (s.kind === 'zone') { on.rooms = [s.id]; on.zn = s.zn; }
    if (s.kind === 'pipe') { on.pipe = s.pipe; on.pt = s.pt || null; on.mark = s.mark || null; }
    if (s.mini && s.kind !== 'fitting' || s === kept) on.nums = []; if (s === kept) { on.kept = true; if (s.kind === 'room') on.tint = [s.id]; }
    if (s.kind === 'align' && s.d) { on.rooms = on.nums = [s.id].concat(s.d.room || []); on.wall = s.d.a; on.wall2 = s.d.b; }
    return on;
  }
  function onKey() { var on = onOf(ui.plan()); return JSON.stringify([on.rooms, on.op, on.ft]); }
  // Üres rajzlap: az első szobához nagyjából egy nyolcszor nyolc méteres rész látszik
  function sheetOfPaper(key) {
    var on = JSON.parse(key), sc = { items: [], walls: { items: [], sides: [], rects: [], depth: function () { return 0; } }, marks: [], leaves: [], on: on, partial: false, box: { x0: 0, y0: 0, x1: 8000, y1: 8000 }, geo: '' };
    return drawing('home', sc, 'home-plan' + drawCls(), 'Üres rajzlap', ' data-act="plan" data-on="' + ui.esc(key) + '"');
  }
  function drawCls() { return mode() === 'select' ? '' : ' hd-pen'; }
  // A rajz: az egész lakás; ha a nyitott szoba még nem rajzolható, akkor az eddig felvett falai
  function stage(p) {
    var lay = layout(p), on = onOf(p), id = on.rooms[0], key = JSON.stringify(on), solo = id && !lay.rooms.some(function (o) { return o.room.id === id; }) && find(p, id), sc, at;
    if (solo || !lay.rooms.length) {
      var r = solo || rooms(p)[0], path = r && ET.wallPath(r.walls); if (!path || !path.walls.length) return !solo && mode() !== 'select' ? sheetOfPaper(key) : '<div class="plan-none" data-on="' + ui.esc(key) + '">' + (solo ? 'Az első méret után itt látszik a rajz.' : 'A szobák méretei után itt látszik az alaprajz.') + '</div>';
      path.area = null; lay = { rooms: [{ room: r, shape: path, x: 0, y: 0, group: 0 }] }; if (!solo) on.rooms = [];
    }
    sc = sceneOf(lay, on, !lay.issues);
    if (on.op) sc.items.forEach(function (it) { // nyílásnál az ajtó helye legyen középen
      var o = byId(it.room.openings, on.op), w = o && it.shape.walls.filter(function (x) { return x.id === o.wall; })[0]; if (!w || o.left === null) return;
      at = o.left + (o.width || 0) / 2; on.spot = { x: it.x + w.from.x + w.dir.x * at + w.inside.x * 900, y: it.y + w.from.y + w.dir.y * at + w.inside.y * 900, n: w.inside };
    });
    if (on.ft) sc.fits.forEach(function (q) { if (q.on) on.spot = { x: q.p.x + (q.p.wall ? q.p.n.x * 700 : 0), y: q.p.y + (q.p.wall ? q.p.n.y * 700 : 0) }; });
    return drawing('home', sc, 'home-plan' + drawCls(), 'Alaprajz: ' + lay.rooms.map(function (o) { return roomName(o.room); }).join(', '), ' data-act="plan" data-on="' + ui.esc(key) + '"');
  }

  function roomRow(p, r) {
    var shape = ET.roomShape(r), bad = problem(r, shape), miss = todos({ home: { rooms: [r] } }).filter(function (x) { return x.opening; }), err = miss.filter(function (x) { return x.level === 'error'; }), w = r.walls, sub, level = '';
    if (bad) { sub = bad.title === 'Még nincs kész a szoba' || bad.title === 'Hiányzó méret' ? bad.text.replace(/\.$/, '') : bad.title; level = bad.level; }
    else if (err.length) { sub = err[0].title.split(',')[0] + ': ' + err[0].text.charAt(0).toLowerCase() + err[0].text.slice(1).replace(/\.$/, '') + (err.length > 1 ? ', és még ' + (err.length - 1) : ''); level = 'error'; }
    else if (r.height === null) { sub = 'Hiányzik a belmagasság'; level = 'warn'; }
    else if (miss.length) { sub = miss.length + ' ajtónál, ablaknál hiányzik adat'; level = 'warn'; }
    else sub = ET.isRect(r) ? num(w[0].len) + ' × ' + num(w[1].len) + ' m' : (w.length === 6 ? 'L alakú, ' : '') + w.length + ' fal';
    var fits = ET.fittings(p.home).filter(function (f) { return f.room === r.id; }), n = fits.length ? ' · ' + fits.length + ' szerelvény' + (fits.some(function (f) { return f.kind === 'eloszto'; }) ? ' · elosztó' : '') : '';
    return '<li><button type="button" class="room" data-act="room" data-id="' + ui.esc(r.id) + '"><span class="tx"><b>' + ui.esc(roomName(r)) + '</b>' + (n ? '<span><span class="' + level + '">' + ui.esc(sub) + '</span>' + n + '</span>' : '<span class="' + level + '">' + ui.esc(sub) + '</span>') + '</span><span class="v">' + (shape.area ? val(sqm(shape.area)) : '–') + '</span>' + ui.ic('right', 'sm') + '</button></li>';
  }
  // „19,50 m²”: a mértékegység halványabb
  function val(s) { var i = s.lastIndexOf(' '); return ui.esc(s.slice(0, i)) + '<small> ' + ui.esc(s.slice(i + 1)) + '</small>'; }
  function roomsView(p) {
    var all = ET.homeOpenings(p.home), sum = 0; rooms(p).forEach(function (r) { sum += ET.roomShape(r).area || 0; });
    function count(t) { return all.filter(function (o) { return o.type === t; }).length; }
    return '<div class="hm-list"><div class="hm-sum"><div><b>' + sqm(sum) + '</b>alapterület</div><div><b>' + rooms(p).length + '</b>szoba</div><div class="cnt"><b>' + count('ajto') + ' + ' + count('ablak') + (count('atjaro') ? ' + ' + count('atjaro') : '') + '</b>ajtó + ablak' + (count('atjaro') ? ' + átjáró' : '') + '</div></div>' +
      '<ul class="rooms">' + rooms(p).map(function (r) { return roomRow(p, r); }).join('') + '</ul></div>';
  }
  function tab(p) {
    if (planId !== p.id) { planId = p.id; laid = null; rise = RISE; cam = near = origin = null; view = 'plan'; tool = null; itemsTop = 0; itemsKey = ''; group = 'epites'; stamp = null; pen = []; stopDraw(); HC.reset(); HQ.reset(); HV.reset(); }
    if (tool === 'kor' && !HC.ready() || tool === 'par' && !HQ.ready()) tool = null; // a kör közben megszűnt
    checkLaid(); if (!rooms(p).length) group = 'epites'; var list = rooms(p), text = draftOf(p.id).text.trim(), todo = list.length ? todos(p) : [], err = todo.some(function (x) { return x.level === 'error'; }), now = list.length ? view : 'plan';
    var add = '<div class="hm-acts"><button type="button" class="btn primary" data-act="dict">' + ui.ic('mic') + '<span>' + (text ? 'Diktálás folytatása' : 'Diktálás') + '</span></button><button type="button" class="btn" data-act="roomnew" data-key="act:roomnew">' + ui.ic('plus') + '<span>Szoba</span></button></div>';
    var fabs = '<span class="sp"></span><button type="button" class="fab" data-act="help" data-key="act:help" aria-label="Súgó">' + ui.ic('help') + '</button><button type="button" class="fab" data-act="planfit" data-key="act:planfit" aria-label="Egész lakás">' + ui.ic('fit') + '</button></div>';
    var side = now === 'plan' && broad(), items = side && list.length > 0;
    return '<div class="hm v-' + now + (now === 'plan' && list.length && curTool() !== 'select' ? ' hd-draw' : '') + (HC.tinted() ? ' hc-by' : '') + '">' + (items && itemsOn ? itemsHTML(p) : '') + '<div class="hm-bar">' + (items ? '<button type="button" class="icon-btn hi-open" data-act="items" data-v="1" data-key="act:items" aria-expanded="false" aria-label="Elemlista megnyitása" title="Elemlista megnyitása">' + ui.ic('list') + '</button>' : '') + ('<div class="seg" role="group" aria-label="Nézet">' + [['plan', 'Alaprajz'], ['3d', '3D'], ['rooms', 'Szobák']].map(function (v) {
        return '<button type="button" data-act="' + (v[0] === '3d' ? 'home3d' : 'view') + '" data-v="' + v[0] + '" data-key="view:' + v[0] + '" aria-pressed="' + (now === v[0]) + '"' + (list.length || v[0] === 'plan' ? '' : ' disabled') + '>' + v[1] + '</button>'; }).join('') + '</div>') + (now === 'plan' ? toolsHTML(side) : now === '3d' ? pipeKinds('3d') : '') + '</div>' +
      (now === 'rooms' ? roomsView(p) : now === '3d' ? '<div class="hm-3d"></div>' : '<div class="hm-stage">' + stage(p) + (list.length ? '' : '<div class="home-empty"><b>Még nincs szoba ebben a tervben</b><span>Rajzold ide az elsőt, vagy diktáld be a méreteket.</span></div>') + '</div><div class="hm-over">' +
        (todo.length ? '<button type="button" class="hm-todo ' + (err ? 'error' : '') + '" data-act="todo" data-key="act:todo" data-n="' + todo.length + '">' + ui.ic('alert') + '<span>' + todoText(todo) + '</span></button>' : '') + (list.length ? HS.pill(p) : '') + fabs) +
      (now === '3d' ? '' : add) + '</div>';
  }

  // ---------- A lapok közös elemei ----------
  function head(title, sub, more) {
    return '<div class="grab" aria-hidden="true"></div><div class="hs-top">' + (title.charAt(0) === '<' ? title : '<h2>' + ui.esc(title) + '</h2>') + '<span class="hs-sub">' + (sub ? ui.esc(sub) : '') + '</span>' +
      (more ? '<button type="button" class="icon-btn" data-act="more" data-key="act:more" aria-label="További műveletek" aria-expanded="' + !!ui.sheet().menu + '">' + ui.ic('more') + '</button>' : '') + '<button type="button" class="icon-btn" data-act="close" aria-label="Bezárás">' + ui.ic('x') + '</button></div>' +
      (more && ui.sheet().menu ? '<div class="hs-menu">' + more + '</div>' : '');
  }
  function item(act, icon, text, cls) { return '<button type="button" class="' + (cls || '') + '" data-act="' + act + '">' + ui.ic(icon, 'sm') + '<span>' + text + '</span></button>'; }
  // Egy adat egy sorban. o: { sub: halvány szöveg a név alatt, warn: a sub figyelmeztetés, cls }
  function row(name, body, o) { o = o || {}; return '<div class="hr ' + (o.cls || '') + '"><span class="hl"><b>' + ui.esc(name) + '</b>' + (o.sub ? '<small class="' + (o.warn ? 'warn' : '') + '">' + ui.esc(o.sub) + '</small>' : '') + '</span>' + body + '</div>'; }
  // Beírható méret; name: a mező neve a felolvasónak, val: a kiírt érték
  function box(s, name, key, mm, text, unit) {
    var bad = s.bad && s.bad[key];
    return '<label class="hv lenf' + (bad !== undefined ? ' bad' : mm === null ? ' need' : '') + '"><input data-key="' + ui.esc(key) + '" inputmode="decimal" autocomplete="off" placeholder="?" aria-label="' + ui.esc(name) + '" value="' + ui.esc(bad !== undefined ? bad : mm === null ? '' : text) + '"' + (bad !== undefined ? ' aria-invalid="true"' : '') + '>' + (unit ? '<i>' + unit + '</i>' : '') + '</label>';
  }
  function lengthF(s, name, key, mm, o) { return row(name, box(s, name, key, mm, mm === null ? '' : num(mm), 'm'), o); }
  function segR(name, key, value, options, o) {
    o = o || {}; o.cls = 'hseg' + (value ? '' : ' need-seg');
    return row(name, '<div class="seg" role="group" aria-label="' + ui.esc(name) + '">' + options.map(function (x) { return '<button type="button" data-act="seg" data-key="' + ui.esc(key) + '" data-val="' + x.v + '" aria-pressed="' + (x.v === value) + '"><span>' + ui.esc(x.t) + '</span></button>'; }).join('') + '</div>', o);
  }
  function selectR(name, key, value, options) {
    return row(name, '<label class="hv"><select data-key="' + key + '" aria-label="' + ui.esc(name) + '">' + options.map(function (x) { return '<option value="' + ui.esc(x.v) + '"' + (x.v === value ? ' selected' : '') + '>' + ui.esc(x.t) + '</option>'; }).join('') + '</select></label>', { cls: 'hsel' });
  }
  function alerts(list) { return list.map(function (x) { return '<p class="hs-alert ' + x.level + ' issue">' + ui.ic(x.level === 'error' ? 'xc' : 'alert', 'sm') + '<span>' + ui.esc(upper(x.text)) + '</span></p>'; }).join(''); }

  function todoView(p) {
    var list = todos(p); if (!list.length) return null;
    return { head: head('Teendők', todoText(list)), body: '<div class="fit-list">' + list.map(function (e, i) {
      return '<div class="todo-row"><button type="button" class="op-row ' + e.level + '" data-act="todogo" data-i="' + i + '">' + ui.ic(e.level === 'error' ? 'xc' : 'alert', 'sm') + '<span class="tx"><b>' + ui.esc(e.title) + '</b><span class="why">' + ui.esc(e.text) + '</span></span>' + ui.ic('right', 'sm') + '</button>' + (e.pipe || e.fitting || e.opening || e.room ? '<button type="button" class="btn" data-act="todo3d" data-i="' + i + '" aria-label="Megmutatom 3D-ben: ' + ui.esc(e.title) + '">3D</button>' : '') + '</div>'; }).join('') + '</div>' };
  }
  function addView() {
    var svg = function (d) { return '<svg viewBox="0 0 48 40" aria-hidden="true"><path d="' + d + '"/></svg>'; };
    return { head: head('Új szoba', ''), body: '<div class="shapes"><button type="button" data-act="roomadd" data-shape="rect">' + svg('M5 6H43V34H5Z') + '<b>Téglalap</b><span>hossz, szélesség</span></button><button type="button" data-act="roomadd" data-shape="walls">' + svg('M5 4H43V22H27V36H5Z') + '<b>Más alakú</b><span>falanként</span></button><button type="button" data-act="roomscan">' + svg('M5 13V5H14M34 5H43V13M43 27V35H34M14 35H5V27M14 14H34V26H14Z') + '<b>Beolvasás</b><span>iPados .usdz fájl</span></button></div>' };
  }
  function helpView() {
    return { head: head('Súgó', ''), body: '<ul class="help"><li><b>Szoba közepe:</b> koppintásra a szoba adatai.</li><li><b>Szoba, Falak:</b> a szobát húzással, a falakat sarokról sarokra koppintva rajzolod. A pontos méret utána beírható.</li><li><b>Kijelölés:</b> koppintásra az adatok; nyomva tartva a szoba, a fal, az ajtó és az ablak arrébb húzható. A kiválasztott szoba falain és az ajtó, ablak két végén lévő pont rögtön húzható. A falra koppintva új ajtó, ablak vagy átjáró.</li><li><b>Méretszám:</b> koppints a fal vagy a kiválasztott nyílás méretére, és írd át helyben. A 4,2 és a 420 ugyanaz.</li><li><b>Kis menü:</b> a kiválasztott elem mellett; a lap bezárása után is ott marad, amíg üres helyre nem koppintasz.</li><li><b>Mágnes:</b> a rajz a falakhoz és az 5 cm-es rácshoz igazodik. Kikapcsolva szabadon rajzolsz.</li><li><b>Két ujj:</b> nagyítás és mozgatás. Két ujjal koppintva visszavonás, hárommal újra. Gépen görgő és húzás.</li>' +
      '<li><b>Bal saroktól:</b> a szobából a falra nézve a nyílás bal széléig mérj.</li><li><b>Falak száma:</b> a szobából nézve sorban jobbra haladnak.</li><li><b>Villany:</b> válaszd ki, mit teszel le, és koppints a falra; lámpa, kiállás és doboz a szoba belsejére koppintva a mennyezetre kerül. Lenyomva tartva odébb csúsztatható.</li><li><b>Cső:</b> koppints a kezdő szerelvényre, a töréspontokra, végül a másik szerelvényre; onnan rögtön folytathatod. A felület közben is váltható, a fel- és leállás ebből adódik. A kész csőre koppintva a pontjai húzhatók.</li><li><b>Szerelvény helye:</b> a bal és a jobb saroktól is a közepéig, a magassága a kész padlótól a közepéig.</li><li>A külső falak vastagsága csak jelkép.</li></ul>' };
  }

  // ---------- A szoba lapja ----------
  /* s = { kind: 'room', id, mode: 'rect' | 'walls', tab: 'walls' | 'ops', wall: a kinyitott fal, menu, bad }
     A mező: 'room:name', 'room:height', 'room:length', 'room:width', 'room:len:<fal>', 'room:turn:<fal>', 'room:mode' */
  function badText(s) {
    var keys = Object.keys(s.bad || {}); if (!keys.length) return '';
    return '<p class="room-bad error" role="alert">Nem értem ezt a méretet: ' + ui.esc(keys.map(function (k) { return '„' + s.bad[k] + '”'; }).join(', ')) + '. Írd méterben, például 4,20. Addig a korábbi érték marad.</p>';
  }
  function fixHTML(r, bad) {
    var sides = bad.level === 'error' ? ET.closingFixes(r) : [];
    return '<article class="room-fix ' + bad.level + '"><b>' + ui.ic(bad.level === 'error' ? 'xc' : 'alert', 'sm') + ui.esc(bad.title) + '</b><p>' + ui.esc(bad.text.replace(bad.title + '. ', '')) + '</p>' +
      sides.map(function (side, i) {
        var list = side.walls.map(function (w) {
          return '<button type="button" class="chip" data-act="roomfix" data-wall="' + ui.esc(w.id) + '" data-to="' + w.to + '">' + upper(the(w.no)) + ' fal: ' + num(w.len) + ' → ' + metres(w.to) + '</button>';
        }).join('');
        return list ? '<p class="fix-q">' + (i ? 'És a másik irányban melyiket?' : 'Melyik falat javítsam? Ha nem vagy biztos benne, mérd újra.') + '</p><div class="chips">' + list + '</div>'
          : '<p class="fix-q">Egyetlen fal javítása itt nem elég. Ellenőrizd a hosszakat és a sarkok irányát.</p>';
      }).join('') + '</article>';
  }
  function noTag(list) { return '<span class="nos">' + list.map(function (n) { return '<i>' + n + '</i>'; }).join('') + '</span>'; }
  // Egy fal sora: a száma és a hossza; a számra koppintva a sarok iránya és a fal műveletei. Amíg az irány hiányzik, magától nyitva van
  function wallRow(s, w, i, n) {
    var no = upper(the(i + 1)) + ' fal', open = s.wall === w.id || w.turn === null;
    return '<div class="wall' + (open ? ' open' : '') + '" data-row="' + ui.esc(w.id) + '"><div class="hr"><button type="button" class="hl" data-act="wallopen" data-wall="' + ui.esc(w.id) + '" data-key="act:wall:' + ui.esc(w.id) + '" aria-expanded="' + open + '" aria-label="' + no + ' műveletei">' + noTag([i + 1]) + (w.turn === 'bal' ? '<span>beugró sarok</span>' : '') + ui.ic('down', 'sm') + '</button>' +
      box(s, no + ' hossza', 'room:len:' + w.id, w.len, w.len === null ? '' : num(w.len), 'm') + '</div>' + (!open ? '' :
      '<div class="wall-turn' + (w.turn === null ? ' need' : '') + '"><span>' + (i === n - 1 && n > 3 ? 'A végén, az 1. fal felé' : 'A végén') + '</span><div class="seg" role="group" aria-label="' + no + ' vége">' + [['bal', 'Balra fordul'], ['jobb', 'Jobbra fordul']].map(function (v) { return '<button type="button" data-act="seg" data-key="room:turn:' + ui.esc(w.id) + '" data-val="' + v[0] + '" aria-pressed="' + (w.turn === v[0]) + '">' + v[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="wall-acts"><button type="button" class="btn" data-act="walladd" data-after="' + ui.esc(w.id) + '" aria-label="Új fal ' + the(i + 1) + ' fal után">' + ui.ic('plus', 'sm') + ' Fal utána</button><button type="button" class="btn danger" data-act="walldel" data-wall="' + ui.esc(w.id) + '" aria-label="' + no + ' törlése">' + ui.ic('trash', 'sm') + ' Fal törlése</button></div>') + '</div>';
  }
  // Kis rajz a diktálás előnézetéhez, a falak sorszámával; üres, ha még nincs mit rajzolni
  function miniPlan(r) {
    var shape = ET.roomShape(r), path = shape.walls.length ? shape : ET.wallPath(r.walls); if (!path.walls.length) return ''; if (path !== shape) path.area = null;
    return drawing('mini:' + r.id, sceneOf({ rooms: [{ room: r, shape: path, x: 0, y: 0, group: 0 }] }, { rooms: [r.id] }, path !== shape), 'room-plan', 'A szoba rajza');
  }
  function sheetView(p, s) {
    if (s.kind === 'dict') return dictView(p);
    if (s.kind === 'todo') return todoView(p);
    if (s.kind === 'newroom') return addView();
    if (s.kind === 'help') return helpView();
    if (s.kind === 'opening') return openingView(p, s);
    if (s.kind === 'fitting') return fittingView(p, s);
    if (s.kind === 'heights') return heightsView(p, s);
    if (s.kind === 'pipe') return pipeView(p, s);
    if (s.kind === 'circuits') return HC.listView(); if (s.kind === 'pull') return HV.view(p, s);
    if (s.kind === 'auto') return HA.view(p, s); if (s.kind === 'zone') return HZ.view(p, s);
    if (s.kind === 'box' || s.kind === 'sums') return HB.view(p, s);
    if (s.kind === 'steps' || s.kind === 'rings' || s.kind === 'fill' || s.kind === 'diff') return HS.view(p, s);
    if (s.kind === 'align') return alignView(p, s);
    var r = find(p, s.id); if (!r) return null;
    if (s.mini) return miniRoom(r, s);
    if (!s.mode) s.mode = ET.isRect(r) ? 'rect' : 'walls'; // írás közben a szerkesztő fajtája nem vált át magától
    var shape = ET.roomShape(r), bad = problem(r, shape), rect = ET.isRect(r), byWall = !rect || s.mode === 'walls', ops = s.tab === 'ops', fits = ET.fittings(p.home).filter(function (f) { return f.room === r.id; }), fts = s.tab === 'fits' && fits.length > 0, others = rooms(p).length > 1;
    var opBad = r.openings.some(function (o) { return ET.openingIssues(r, o).length; });
    var size = byWall ? '<div class="walls">' + r.walls.map(function (w, i) { return wallRow(s, w, i, r.walls.length); }).join('') + '</div>' + (bad ? '<p class="note">A szobából nézve haladj jobbra. A szokásos sarok jobbra fordul, a beugró balra.</p><button type="button" class="btn" data-act="walladd">' + ui.ic('plus', 'sm') + ' Következő fal</button>' : '')
      : ['Hossz', 'Szélesség'].map(function (n, i) { var key = i ? 'room:width' : 'room:length'; return '<div class="hr" data-row="' + ui.esc(r.walls[i].id) + '"><span class="hl">' + noTag([i + 1, i + 3]) + '<b>' + n + '</b></span>' + box(s, n, key, r.walls[i].len, r.walls[i].len === null ? '' : num(r.walls[i].len), 'm') + '</div>'; }).join('');
    return {
      head: head('<h2 class="nameh"><label class="auto" data-v="' + ui.esc(r.name || 'Szoba neve') + '"><input data-key="room:name" aria-label="Szoba neve" placeholder="Szoba neve" autocomplete="off" size="1" value="' + ui.esc(r.name) + '"></label></h2>', shape.area ? sqm(shape.area) : '',
        item('roomname', 'edit', 'Átnevezés') + item('roomcopy', 'copy', 'Másolás') + (rect ? item('roommode', 'list', byWall ? 'Méretek téglalapként' : 'Méretek falanként') : '') + (others ? item('alignnew', 'link', 'Falhoz igazítás') : '') + item('roomdel', 'trash', 'Szoba törlése', 'danger')) +
        '<div class="hs-tabs" role="tablist"><button type="button" role="tab" data-act="roomtab" data-tab="walls" data-key="act:tab:walls" aria-selected="' + (!ops && !fts) + '">Falak</button><button type="button" role="tab" data-act="roomtab" data-tab="ops" data-key="act:tab:ops" aria-selected="' + ops + '">Ajtók, ablakok' + (r.openings.length ? ' · ' + r.openings.length : '') + (opBad ? '<em aria-label="hiányzó vagy hibás adat"></em>' : '') + '</button>' + (fits.length ? '<button type="button" role="tab" data-act="roomtab" data-tab="fits" data-key="act:tab:fits" aria-selected="' + fts + '">Szerelvények · ' + fits.length + '</button>' : '') + '</div>',
      body: fts ? '<div class="op-list">' + fits.map(function (f) { return fittingRow(p, r, f); }).join('') + '</div>' : ops ? '<div class="ops">' + (r.openings.length ? '<div class="op-list">' + r.openings.map(function (o) { return openingRow(r, o); }).join('') + '</div>' : '<p class="none">Ebben a szobában még nincs ajtó vagy ablak.</p>') + '<button type="button" class="btn" data-act="opadd">' + ui.ic('plus', 'sm') + ' Ajtó, ablak, átjáró</button></div>'
        : (bad ? fixHTML(r, bad) : '') + badText(s) + size + lengthF(s, 'Belmagasság', 'room:height', r.height) + sameRow(s) + fitCard(p, r)
    };
  }
  // iPaddel beolvasott szobák (js/home-scan.js): fájlonként egy szoba, egy visszavonható lépésben. Az alaprajzon egymás mellé kerülnek, onnan húzhatók a helyükre
  function scanFiles(files) {
    var id = ui.plan().id; Promise.all(files.map(function (f) {
      var name = f.name.normalize('NFC').replace(/\.[^.]*$/, '').trim();
      return f.arrayBuffer().then(function (b) { return ET.readScan(b, name); }).catch(function (e) { return { error: name + ': ' + (e instanceof RangeError ? 'A fájl sérült.' : e.message) }; });
    })).then(function (list) {
      if (!ui.plan() || ui.plan().id !== id) return; var good = list.filter(function (x) { return x.room; }), text = list.map(function (x) { return x.error || x.notes.join(' '); }).filter(Boolean).join(' ');
      if (good.length) {
        ui.commitOp(function (p) { p.home = p.home || { rooms: [] }; good.forEach(function (x) { p.home.rooms.push(x.room); }); return { ok: true }; }); cam = null;
        if (good.length === 1) openS({ kind: 'room', id: good[0].room.id }); else ui.closeSheet();
        text = (good.length > 1 ? good.length + ' szoba beolvasva, húzd őket a helyükre.' : 'Szoba beolvasva, a méretek átírhatók.') + (text ? ' ' + text : '');
      }
      ui.toast(text, 8000);
    });
  }
  document.getElementById('scan').addEventListener('change', function (e) { var l = Array.prototype.slice.call(e.target.files || []); e.target.value = ''; if (l.length) scanFiles(l); });
  // Egy nyílás a szoba lapján, a hibáival; megnyomva a lapja nyílik
  function openingRow(r, o) {
    var twin = ET.twinOf(ui.plan().home, o.id), bad = ET.openingIssues(r, o), level = bad.some(function (x) { return x.level === 'error'; }) ? 'error' : bad.length ? 'warn' : '';
    return '<button type="button" class="op-row ' + level + '" data-act="op" data-room="' + ui.esc(r.id) + '" data-id="' + ui.esc(o.id) + '">' + noTag([wallNo(r, o.wall) || '?']) +
      '<span class="tx"><b>' + ui.esc(openingName(o) + (twin ? ' → ' + label(ui.plan(), twin.room) : '')) + '</b><span>' + ui.esc(openingText(r, o)) + '</span>' + bad.map(function (x) { return '<span class="why">' + ui.esc(upper(x.text)) + '</span>'; }).join('') + '</span>' + ui.ic('right', 'sm') + '</button>';
  }

  // ---------- Szobák illesztése ----------
  // A szoba lapján: mi nincs rendben a helyével, és a kézi igazításai
  function fitCard(p, r) {
    var all = rooms(p); if (all.length < 2) return '';
    var bad = layout(p).issues.filter(function (e) { return e.rooms.indexOf(r.id) >= 0; }), mine = function (id) { return !!byId(r.walls, id); }, links = (p.home.links || []).filter(function (l) { return l.type === 'fal' && (mine(l.a) || mine(l.b)); });
    if (!bad.length && !links.length) return '';
    return '<div class="fit"><h3>Helye a többi szobához képest</h3><div class="fit-list">' + bad.map(function (e) {
        return '<button type="button" class="op-row ' + e.level + '" data-act="fit" data-link="' + ui.esc(e.link || '') + '" data-id="' + ui.esc(e.rooms[e.walls ? 0 : 1]) + '"' + (e.walls ? ' data-wall="' + ui.esc(e.walls[0]) + '"' : '') + '>' + ui.ic(e.level === 'error' ? 'xc' : 'alert', 'sm') + '<span class="tx"><b>' + ui.esc(e.title) + '</b><span class="why">' + ui.esc(upper(e.text)) + '</span></span></button>'; }).join('') +
      links.map(function (l) {
        var o = all.filter(function (x) { return x !== r && x.walls.some(function (w) { return w.id === l.a || w.id === l.b; }); })[0];
        return '<button type="button" class="op-row" data-act="fit" data-link="' + ui.esc(l.id) + '">' + ui.ic('link', 'sm') + '<span class="tx"><b>' + ui.esc(wallNo(r, mine(l.a) ? l.a : l.b) + '. fal → ' + label(p, o) + ', ' + wallNo(o, mine(l.a) ? l.b : l.a) + '. fal') + '</b><span>Kézi igazítás · falvastagság ' + (l.thick === null ? '?' : cm(l.thick)) + '</span></span>' + ui.ic('right', 'sm') + '</button>';
      }).join('') + '</div></div>';
  }
  // Falvastagság centiben. Üres: null; amit nem ért biztosan: undefined
  function readThick(v) {
    v = v.trim(); if (!v) return null; if (/^0([.,]0*)?\s*(m|cm|mm)?$/i.test(v)) return 0;
    var bare = /^[\d.,]+$/.test(v), mm = ET.readLength(bare ? v + ' cm' : v); return mm === undefined || bare && mm < 10 || mm > ET.THICK_MAX ? undefined : mm;
  }
  // key: a mező, act: a felajánlott vastagságok gombja
  function thickF(p, s, key, mm, act) {
    var bad = s.bad && s.bad[key], list = mm === null ? ET.knownThick(p.home).slice(0, 3) : [];
    return row('Falvastagság', box(s, 'Falvastagság', key, mm, mm === null ? '' : cm(mm).replace(' cm', ''), 'cm')) +
      (bad !== undefined ? '<p class="room-bad error" role="alert">Ezt a falvastagságot nem értem. Írd centiben, például 12. Addig a korábbi érték marad.</p>' : '') +
      (list.length ? '<div class="offer"><span>Már megadtad:</span>' + list.map(function (v) { return '<button type="button" class="chip" data-act="' + act + '" data-mm="' + v + '">' + cm(v) + '</button>'; }).join('') + '</div>' : '');
  }
  // A falak sorszámmal; a rajzon ugyanezek a számok látszanak
  function wallPick(r, act, on) {
    return '<div class="wallpick">' + r.walls.map(function (w, i) { return '<button type="button" data-act="' + act + '" data-wall="' + ui.esc(w.id) + '" aria-pressed="' + (w.id === on) + '" aria-label="' + (i + 1) + '. fal' + (w.len === null ? '' : ', ' + metres(w.len)) + '">' + (i + 1) + '</button>'; }).join('') + '</div>';
  }
  function pickR(name, r, act, on, sub) { return '<div class="hr hpick' + (on ? '' : ' need') + '"><span class="hl"><b>' + ui.esc(name) + '</b><small>' + ui.esc(r.walls.length ? sub || '' : 'Előbb a szoba falai kellenek.') + '</small></span>' + (r.walls.length ? wallPick(r, act, on) : '') + '</div>'; }

  // A közös adat, amiben a két oldal eltér: kérdés és a két válasz, a nyitott szobából nézve
  var DIFF = { type: 'Melyik a jó: ajtó vagy átjáró?', width: 'A szélessége a két oldalon más. Melyik a jó?', height: 'A magassága a két oldalon más. Melyik a jó?', hinge: 'Innen nézve melyik oldalon van a pánt?', swing: 'Merre nyílik?' };
  function diffText(k, v) { return k === 'type' ? ET.OPENINGS[v].name : k === 'hinge' ? (v === 'bal' ? 'Bal oldalon' : 'Jobb oldalon') : k === 'swing' ? (v === 'be' ? 'Ebbe a szobába' : 'Innen kifelé') : metres(v); }
  /* A túloldal sorai a nyílás lapján: melyik szobába nyílik, és hol van onnan mérve. { place: a túloldali hely és a falvastagság, ask: az eltérések,
     room: a szoba választása }. s.join: a kiválasztott, de még össze nem kötött szoba */
  function joinRows(p, s, r, o) {
    var others = rooms(p).filter(function (x) { return x !== r; }), none = { place: '', ask: '', room: '' }; if (o.type !== 'ajto' && o.type !== 'atjaro' || !others.length) return none;
    var t = ET.twinOf(p.home, o.id), to = s.join && byId(others, s.join), name = 'Túloldali szoba';
    var pickRoom = selectR(name, 'room:op:to', to ? to.id : t ? t.room.id : '', [{ v: '', t: 'nincs megadva' }].concat(others.map(function (x) { return { v: x.id, t: label(p, x) }; })));
    if (to) {
      var free = to.openings.filter(function (x) { return x.type !== 'ablak' && !ET.twinOf(p.home, x.id); });
      return { place: '', ask: '', room: '<div class="join">' + pickRoom + (free.length ? '<div class="q"><p>Már felvetted ott? Koppints rá:</p><div class="chips">' + free.map(function (x) {
          return '<button type="button" class="chip pick" data-act="opjoin" data-op="' + ui.esc(x.id) + '">' + ui.esc(openingLabel(to, x) + (x.width === null ? '' : ' · ' + num(x.width) + ' széles')) + '</button>'; }).join('') + '</div></div>' : '') +
        '<div class="q need"><p>' + ui.esc((free.length ? 'Ha még nincs felvéve, melyik' : 'Melyik') + ' falon van ott? (' + label(p, to) + ')') + '</p>' + (to.walls.length ? wallPick(to, 'opjoinwall') : '<p class="note">Előbb annak a szobának a falai kellenek.</p>') + '</div>' +
        '<button type="button" class="btn" data-act="opjoinno">' + ui.ic('x', 'sm') + ' Mégse</button></div>' };
    }
    if (!t) return { place: '', ask: '', room: acrossHTML(p, o) + '<div class="join">' + pickRoom + '</div>' };
    var there = label(p, t.room);
    var bad = layout(p).issues.filter(function (e) { return e.link === t.link.id && e.code === 'hurok' || e.code === 'atfed' && (e.rooms.indexOf(r.id) >= 0 || e.rooms.indexOf(t.room.id) >= 0); });
    return {
      ask: ET.twinDiffs(o, t.opening).map(function (d) {
        return '<div class="q need"><p>' + DIFF[d.key] + '</p><div class="chips">' + [['here', 'itt'], ['there', 'ott']].map(function (x) { return '<button type="button" class="chip pick" data-act="opdiff" data-k="' + d.key + '" data-side="' + x[0] + '">' + ui.esc(d[x[0]] === null ? 'Nem ismert' : diffText(d.key, d[x[0]])) + ' <small>' + x[1] + ' felvéve</small></button>'; }).join('') + '</div></div>';
      }).join(''),
      place: '<div class="join">' + lengthF(s, 'Bal saroktól, ' + there, 'room:op:tleft', t.opening.left) + whyText(s, true) + thickF(p, s, 'room:op:thick', t.link.thick, 'opthick') +
        bad.map(function (e) { return '<p class="room-bad ' + e.level + '">' + ui.esc(e.code === 'hurok' ? upper(e.text) : e.title + ': ' + e.text) + '</p>'; }).join('') + '</div>',
      room: pickRoom
    };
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
    var d = s.d, to = d.room && find(p, d.room), others = rooms(p).filter(function (x) { return x !== r; });
    var bad = l ? layout(p).issues.filter(function (e) { return e.link === l.id && e.code !== 'vastagsag' || e.code === 'atfed' && (e.rooms.indexOf(r.id) >= 0 || e.rooms.indexOf(d.room) >= 0); }) : [];
    return {
      head: head('Falhoz igazítás', roomName(r)),
      body: alerts(bad.map(function (e) { return { level: e.level, text: e.link ? e.text : e.title + ': ' + e.text }; })) +
        pickR('Melyik fala?', r, 'ala', d.a, roomName(r)) + selectR('Melyik szobához?', 'room:al:room', d.room || '', [{ v: '', t: 'válassz' }].concat(others.map(function (x) { return { v: x.id, t: label(p, x) }; }))) +
        (to ? pickR('Fal a túloldalon', to, 'alb', d.b, label(p, to)) : '') +
        segR('Egy vonalban', 'room:al:end', d.end, [{ v: 'bal', t: 'Bal végük' }, { v: 'jobb', t: 'Jobb végük' }], { sub: 'innen a falra nézve' }) +
        lengthF(s, 'Eltolás', 'room:al:shift', Math.abs(d.shift)) + (d.shift ? segR('Merre van eltolva?', 'room:al:dir', d.shift < 0 ? 'bal' : 'jobb', [{ v: 'bal', t: 'Balra' }, { v: 'jobb', t: 'Jobbra' }], { sub: 'a másik szoba' }) : '') +
        (s.bad && s.bad['room:al:shift'] !== undefined ? '<p class="room-bad error" role="alert">Nem értem ezt a méretet: „' + ui.esc(s.bad['room:al:shift']) + '”. Írd méterben, például 0,50. Addig a korábbi érték marad.</p>' : '') + thickF(p, s, 'room:al:thick', d.thick, 'althick'),
      foot: '<div class="hs-foot">' + (l ? '<button type="button" class="btn del" data-act="alignoff" data-key="act:Bontás" aria-label="Igazítás bontása">' + ui.ic('trash') + '</button>' : '') +
        '<button type="button" class="btn' + (l ? ' primary' : '') + '" data-act="alignback" data-key="act:Kész">' + (l ? 'Kész' : 'Mégse') + '</button></div>'
    };
  }
  function alignSet(s, set) {
    var k; for (k in set) s.d[k] = set[k];
    var d = s.d, data = { a: d.a, b: d.b, end: d.end, shift: d.shift, thick: d.thick }; if (!alignReady(d)) { ui.render(); return; }
    change(s.id, function (r, p) {
      var l = s.link && byId(p.home.links, s.link), n = 0; if (!l) { s.link = ET.linkWalls(p.home, data).id; refit(); n++; }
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
        if (!l && wall) openS({ kind: 'opening', id: el.getAttribute('data-id'), wall: wall });
        else if (!l) openS({ kind: 'room', id: el.getAttribute('data-id') });
        else if (l.type === 'fal') openS({ kind: 'align', id: r.id, link: l.id, back: back });
        else {
          var own = back && find(p, back), side = own && byId(own.openings, l.b) ? l.b : l.a; if (side === l.b) r = own; // a nyitott szoba felőli oldal
          leaveOpening(); openS({ kind: 'opening', id: r.id, op: side, back: !!back }); var j = document.querySelector('#sheet .q, #sheet .join'); if (j) j.scrollIntoView({ block: 'nearest' });
        } break;
      }
      case 'alignnew': ui.openSheet({ kind: 'align', id: s.id, back: s.id, d: { a: null, room: null, b: null, end: null, shift: 0, thick: null } }); break;
      case 'alignback': leaveOpening(); if (s.back) ui.openSheet({ kind: 'room', id: s.back }); else ui.closeSheet(); break;
      case 'ala': alignSet(s, { a: wall }); break;
      case 'alb': alignSet(s, { b: wall }); break;
      case 'althick': if (s.bad) delete s.bad['room:al:thick']; alignSet(s, { thick: Number(el.getAttribute('data-mm')) }); break;
      case 'alignoff': {
        var id = s.link, to = s.back; s.bad = {};
        if (change(s.id, function (r, p) { p.home.links = p.home.links.filter(function (x) { return x.id !== id; }); })) { refit(); if (to) ui.openSheet({ kind: 'room', id: to }); else ui.closeSheet(); ui.toast('Igazítás bontva. Visszavonható.'); } break;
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
  function doubtText(r, o) {
    var L = ET.DICT_LIMITS, list = [];
    if (o.width !== null && (o.width < L.width.min || o.width > L.width.max)) list.push('szélesség ' + metres(o.width));
    if (o.height !== null && r.height === null && o.height > L.height.max) list.push('magasság ' + metres(o.height));
    return list.length ? '<p class="room-bad warn">Biztosan ennyi: ' + list.join(', ') + '? A méreteket méterben írd, például 0,90.</p>' : '';
  }
  function openingView(p, s) {
    var r = find(p, s.id), o = r && s.op ? byId(r.openings, s.op) : null; if (!r || s.op && !o) return null; editing = s;
    var n = wallNo(r, o ? o.wall : s.wall), ic = { ajto: 'M10 34V8h14v26M24 8l10 5v26l-10-5M6 34h8', ablak: 'M9 9h30v22H9zM24 9v22M9 20h30', atjaro: 'M12 34V10h24v24M6 34h6M36 34h6' };
    if (!o) return {
      head: head(n ? n + '. fal' : 'Új nyílás', roomName(r)),
      body: '<div class="shapes op-types">' + Object.keys(ET.OPENINGS).map(function (k) { return '<button type="button" data-act="opnew" data-type="' + k + '"><svg viewBox="0 0 48 40" aria-hidden="true"><path d="' + ic[k] + '"/></svg><b>' + ET.OPENINGS[k].name + '</b></button>'; }).join('') + '</div>' + gapRows(p, s) +
        '<button type="button" class="btn" data-act="opback">' + ui.ic(s.back ? 'back' : 'edit', 'sm') + (s.back ? ' Vissza a szobához' : ' A szoba adatai') + '</button>'
    };
    if (s.mini) return miniOpening(p, s, r, o);
    var len = n ? r.walls[n - 1].len : null, right = len !== null && o.left !== null && o.width !== null ? len - o.left - o.width : null, bad = ET.openingIssues(r, o), t = ET.twinOf(p.home, o.id), j = joinRows(p, s, r, o), v = function (mm) { return mm === undefined ? null : mm; };
    function B(name, key, unit) { return box(s, name, 'room:op:' + key, v(o[key]), v(o[key]) === null ? '' : num(o[key]), unit); }
    return {
      head: head(openingName(o), t ? roomName(r) + ' – ' + label(p, t.room) : roomName(r), t ? item('optwin', 'open', 'Megnyitás a másik szobából') + item('opunlink', 'link', 'Összekötés bontása') : ''),
      body: alerts(bad) + j.ask +
        '<div class="hr"><span class="hl"><b>Szélesség × magasság</b></span><span class="pair">' + B('Szélesség', 'width', '') + '<u>×</u>' + B('Magasság', 'height', 'm') + '</span></div>' +
        lengthF(s, 'Bal saroktól' + (t ? ', ' + roomName(r) : ''), 'room:op:left', o.left, s.tap !== undefined ? { sub: 'a koppintásból, hozzávetőleges', warn: true } : { sub: right !== null && right >= 0 ? 'jobb saroktól ' + metres(right) : '' }) + (o.type === 'ablak' ? row('Parapet', B('Parapet', 'sill', 'm'), { sub: 'padlótól az ablak aljáig' }) : '') + sameRow(s) + whyText(s) + doubtText(r, o) + j.place +
        (o.type === 'ajto' ? segR('Pánt', 'room:op:hinge', o.hinge, [{ v: 'bal', t: 'Bal' }, { v: 'jobb', t: 'Jobb' }], { sub: roomName(r) + ' felől nézve' }) + segR('Nyílik', 'room:op:swing', o.swing, [{ v: 'be', t: t ? roomName(r) : 'Befelé' }, { v: 'ki', t: t ? label(p, t.room) : 'Kifelé' }]) : '') + j.room +
        (!o.wall || s.walls ? pickR('Fal', r, 'opwall', o.wall, roomName(r)) : row('Fal', '<button type="button" class="hv pickv" data-act="opwalls" data-key="act:opwalls"><b>' + n + '.</b>' + ui.ic('down', 'sm') + '</button>')) + segR('Fajta', 'room:op:type', o.type, Object.keys(ET.OPENINGS).map(function (k) { return { v: k, t: ET.OPENINGS[k].name }; })),
      foot: '<div class="hs-foot"><button type="button" class="btn del" data-act="opdel" data-key="act:Törlés" aria-label="Törlés">' + ui.ic('trash') + '</button>' +
        '<button type="button" class="btn primary" data-act="' + (s.back ? 'opback' : 'close') + '" data-key="act:Kész">Kész</button></div>'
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
    change(s.id, function (r, p) { var x = byId(find(p, t.room.id).openings, t.opening.id); if (x.left === mm) return false; x.left = mm; });
  }
  function putThick(s, mm) {
    var o = byId(find(ui.plan(), s.id).openings, s.op); if (o && ET.splitOf(ui.plan().home, o.wall)) { splitThick(s.id, o.wall, mm); return; }
    change(s.id, function (r, p) { var l = ET.twinOf(p.home, s.op).link; if (l.thick === mm) return false; l.thick = mm; if (mm !== null) p.home.thick = mm; });
  }
  function unlink(s) {
    var other = null; s.join = null; s.bad = {}; s.why = {}; s.wait = {};
    if (change(s.id, function (r, p) { var t = ET.twinOf(p.home, s.op); if (!t) return false; other = roomName(t.room); p.home.links.splice(p.home.links.indexOf(t.link), 1); })) { refit(); ui.toast('Összekötés bontva. A nyílás mindkét szobában megmaradt (' + roomName(find(ui.plan(), s.id)) + ', ' + other + '), most kettőnek számít.', 6000); }
  }
  function openingField(s, key, v) {
    var r = find(ui.plan(), s.id), o = r && byId(r.openings, s.op); if (!o) return; var twin = ET.twinOf(ui.plan().home, s.op);
    // a közös ajtó mérete és nyitása a túloldalon is változik, a helye nem
    function put(set) { var was = ET.util.clone(o), same = []; change(s.id, function (r, p) { var x = byId(r.openings, s.op), n = 0; for (var k in set) if (k === 'left' || k === 'sill' || set.type === 'ablak') { if ((x[k] === undefined ? null : x[k]) !== set[k]) { x[k] = set[k]; n++; } } else if (ET.setShared(p.home, s.op, k, set[k])) n++; if (n && s.drawn) ET.keepSize(p.home, x); if (n && !set.type && sameOn()) for (k in set) same = same.concat(ET.sameOpening(p.home, s.op, k, was[k], set[k])); return n > 0; }); told(s, same); }
    if (key === 'to') {
      if (!v) { if (twin) unlink(s); else { s.join = null; ui.render(); } return; }
      s.join = twin && twin.room.id === v ? null : v; ui.render(); return;
    }
    if (key === 'tleft' || key === 'thick') { if (twin) linkField(s, twin, key, v); return; }
    if (key === 'type') { if (v === 'ablak' && twin) { s.join = null; refit(); ui.toast('Ablak nem köt össze két szobát, ezért az összekötés megszűnt. Visszavonható.', 6000); } put(v === 'ablak' && o.sill === undefined ? { type: v, sill: null } : { type: v }); return; }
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
      case 'op': leaveOpening(); openS({ kind: 'opening', id: el.getAttribute('data-room'), op: el.getAttribute('data-id'), back: !!s && s.kind === 'room' }); break;
      case 'opadd': ui.openSheet({ kind: 'opening', id: s.id, back: true }); break;
      case 'opback': leaveOpening(); ui.openSheet({ kind: 'room', id: s.id, tab: s.back ? 'ops' : 'walls' }); break;
      case 'opnew': {
        var made = null, r = find(ui.plan(), s.id), at = s.at === undefined ? null : s.at;
        if (change(s.id, function (r, p) { made = ET.newOpening(r, { type: el.getAttribute('data-type'), wall: s.wall || null, left: at }); if (sameOn()) ET.sameFresh(p.home, r, made); r.openings.push(made); })) {
          var next = { kind: 'opening', id: r.id, op: made.id, back: s.back }; if (at !== null) next.tap = at; ui.openSheet(next);
        } break;
      }
      case 'opwalls': s.walls = true; ui.render(); break;
      case 'opwall': {
        s.walls = false;
        var lost = false; s.bad = {}; s.why = {}; s.wait = {};
        if (change(s.id, function (r) {
          var o = byId(r.openings, s.op); if (o.wall === wall) return false;
          o.wall = wall; lost = o.left !== null && ET.openingIssues(r, o).some(function (x) { return x.code === 'lelog' || x.code === 'utkozik'; }); if (lost) o.left = null; // a régi helyén itt nem fér el: a helyét újra kérdezi
        })) { delete s.tap; if (lost) ui.toast('Ezen a falon a régi helyén nem fér el. Add meg, milyen messze van a bal saroktól.', 6000); } break;
      }
      case 'opdel': {
        var room = s.id, back = s.back, both = false, name = openingName(byId(find(ui.plan(), room).openings, s.op)); s.bad = {}; s.wait = {};
        if (change(room, function (r, p) {
          var o = byId(r.openings, s.op), t = ET.twinOf(p.home, s.op); if (!o) return false; r.openings.splice(r.openings.indexOf(o), 1);
          if (t) { both = true; t.room.openings.splice(t.room.openings.indexOf(t.opening), 1); } // a közös ajtó egy ajtó
        })) {
          if (back) ui.openSheet({ kind: 'room', id: room, tab: 'ops' }); else ui.closeSheet(); ui.toast((both ? 'A közös ajtó mindkét szobából törölve' : name + ' törölve') + ' – a visszavonás gombbal visszahozhatod.');
        } break;
      }
      case 'opjoin': case 'opjoinwall': {
        var op = el.getAttribute('data-op'), made2 = null;
        if (change(s.id, function (r, p) { made2 = op ? ET.linkDoors(p.home, s.op, op) : ET.linkToWall(p.home, s.op, wall); return !!made2; })) {
          s.join = null; refit(); ui.now(); document.querySelector('#sheet .q, #sheet .join').scrollIntoView({ block: 'nearest' });
        } break;
      }
      case 'opacross': {
        var L = null; if (change(s.id, function (r, p) { return !!(L = ET.linkAcross(p.home, s.op)); })) { refit(); if (!s.mini) ui.now(); } break;
      }
      case 'opswing': { var same = [], ways = { hinge: el.getAttribute('data-h'), swing: el.getAttribute('data-s') }; change(s.id, function (r, p) { var a = ET.setShared(p.home, s.op, 'hinge', ways.hinge), b = ET.setShared(p.home, s.op, 'swing', ways.swing); if ((a || b) && sameOn()) for (var k in ways) same = same.concat(ET.sameOpening(p.home, s.op, k, null, ways[k])); return a || b; }); told(s, same); break; }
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
  function forgetDraft(id) { delete drafts[id]; ui.store.del('et.dict.' + id); ui.store.del('et.pipeway.' + id); }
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
      (shape.walls.length ? miniPlan(r) : '') + (bad ? '<p class="room-bad ' + bad.level + '">' + ui.esc(bad.text) + ' A felvétel után a szoba szerkesztőjében javítható.</p>' : '') + facts(list);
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
    return (rooms.length || !odds.length ? '<div class="dict-sum' + (open || odds.length ? ' warn' : '') + '"><b>' + (rooms.length ? parts : 'Ebben még nincs szoba') + '</b><span>' + (!rooms.length ? 'Kezdd a szoba nevével, utána a hossza és a szélessége.' : open ? hint : '') + '</span></div>' : '') +
      (lost.length ? '<section class="card dict-lost" role="status"><b>A szöveg megváltozott, ezek a javításaid már nem érvényesek:</b><ul>' + lost.map(function (f) { return '<li>' + ui.esc(f.label) + '</li>'; }).join('') + '</ul><button type="button" class="btn" data-act="dictlost">Értem</button></section>' : '') +
      (odds.length ? '<section class="card dict-odd"><b>Ezt nem értettem, kimarad a tervből:</b>' + odds.join('') + '<p class="note">Rákoppintva a szövegben kijelölődik, és átírhatod.</p></section>' : '') + cards;
  }
  function dictFoot() {
    var n = dict.said ? dict.now.rooms.length : 0;
    return '<button class="btn" data-act="close" data-key="act:Később">Később</button><button class="btn primary" data-act="dictok" data-key="act:Rendben"' + (n ? '' : ' disabled') + '>' + '<span>Rendben' + (n ? ', ' + n + ' szoba' : '') + '</span></button>';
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
      head: head('Diktálás', ''),
      body: '<section class="dict-in"><textarea id="dict-text" data-key="dict-text" rows="4" lang="hu" aria-label="Szobák és méretek" placeholder="Koppints ide, és a billentyűzet mikrofonjával diktálj">' + ui.esc(d.text) + '</textarea>' +
        '<p class="say"' + (d.text.trim() ? ' hidden' : '') + '><b>Például</b>„Nappali, öt méter húsz szer négy tíz, belmagasság kettő hetven. Ajtó az első falon, a bal saroktól nyolcvan centire, kilencven széles.”</p>' +
        '<button type="button" class="btn clear" data-act="dictclear"' + (d.text ? '' : ' hidden') + '>' + ui.ic('trash', 'sm') + ' Szöveg törlése</button></section><div class="dict-out">' + dictHTML(d) + '</div>',
      foot: '<div class="hs-foot">' + dictFoot() + '</div>'
    };
  }
  // Csak az előnézet cserélődik: a szövegmezőt kicserélve megszakadna a diktálás
  function paintDict(fresh) {
    var out = document.querySelector('#sheet .dict-out'); if (!out) return;
    var d = draftOf(ui.plan().id), ae = document.activeElement, key = out.contains(ae) ? ae.getAttribute('data-key') : null, q = key === null && out.contains(ae) ? ae.getAttribute('data-q') : null;
    readDict(d, fresh);
    document.querySelector('#sheet .dict-in .say').hidden = !!d.text.trim(); document.querySelector('#sheet [data-act="dictclear"]').hidden = !d.text;
    out.innerHTML = dictHTML(d); document.querySelector('#sheet .hs-foot').innerHTML = dictFoot(); paint();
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
      case 'dictfind': { var t = document.getElementById('dict-text'); t.focus(); t.setSelectionRange(q.from, q.to); t.closest('.dict-in').scrollIntoView({ block: 'start' }); break; }
      case 'dictopen': { dict.open[i] = true; paintDict(false); var x = document.querySelector('#sheet [data-ask="' + i + '"] ' + (el.classList.contains('fixed') && choices(q).length ? '.chip' : 'input')); if (x) x.focus({ preventScroll: true }); break; }
      case 'dictpick': {
        var o = choices(q)[Number(el.getAttribute('data-o'))]; dict.bad = {};
        answer(i, el.getAttribute('aria-pressed') === 'true' ? undefined : o.value); dict.open[i] = false; paintDict(false); break;
      }
      case 'dictok': {
        var list = ET.util.clone(dict.now.rooms), taken; if (!list.length) break; taken = ET.takeHeights(rooms(ui.plan()), list);
        ui.commitOp(function (p) { p.home = p.home || { rooms: [] }; p.home.rooms = p.home.rooms.concat(list); return { ok: true }; });
        putText('', []); cam = null; view = 'plan'; origin = null; ui.closeSheet(); ui.toast(list.length + ' szoba felkerült a tervbe. Visszavonható.' + (taken ? ' Ahol nem hangzott el belmagasság, ott az előző szobáé lett.' : ''), taken ? 6000 : undefined); break;
      }
    }
  }

  // ---------- Módosítások ----------
  // fn(szoba, terv) false-t ad vissza, ha nincs mit változtatni: akkor visszavonható lépés sem készül
  function change(id, fn) {
    var fresh = [], note = '';
    var res = ui.commitOp(function (p) {
      var r = find(p, id), was = {}; if (!r) return { ok: false };
      var all = p.home.rooms.slice(); // a közös ajtó a másik szobában is változhat
      all.forEach(function (q) { q.openings.forEach(function (o) { errorsOf(q, o).forEach(function (x) { was[o.id + x.code] = true; }); }); });
      fitErrors(p.home).forEach(function (x) { was[x.id] = true; });
      var corners = ET.pipeCorners(p.home), was0 = all.some(function (q) { return q.at; }) ? layout(p) : null, old = p.home.pipes && p.home.pipes.length ? ET.util.clone(p.home) : null;
      if (fn(r, p) === false) return { ok: false };
      corners(); ET.fixLinks(p.home); ET.dropFittings(p.home); ET.dropPipes(p.home); // a törölt fal, nyílás vagy szoba kötése, szerelvénye, csöve is megszűnik
      if (was0) { ET.followHome(p.home, was0, id); var now = layout(p); if (parts(now) < parts(was0)) note = shiftedText(p, was0, now); }
      if (old) { var oldLay = ET.homeLayout(old.rooms, old.links), newLay = layout(p); ET.keepSquare(old, oldLay, p.home, newLay, ET.pipesMoved(p.home, oldLay, newLay, id)); } // a derékszögű cső az is marad
      all.forEach(function (q) { q.openings.forEach(function (o) { errorsOf(q, o).forEach(function (x) { if (!was[o.id + x.code]) fresh.push((q === r ? '' : roomName(q) + ', ') + openingLabel(q, o) + ': ' + x.text); }); }); });
      fitErrors(p.home).forEach(function (x) { if (!was[x.id]) fresh.push(x.text); });
      return { ok: true };
    });
    if (note) setTimeout(function () { ui.toast(note, 7000); }, 0);
    // ha a szoba változása miatt egy nyílás hibás helyre került, szólunk; magától nem változik
    if (fresh.length) setTimeout(function () { ui.toast('Figyelem! ' + fresh[0] + (fresh.length > 1 ? ' És még ' + (fresh.length - 1) + '.' : ''), 7000); }, 0);
    if (!res.ok) ui.render(); return res.ok;
  }
  function fitErrors(home) {
    return ET.fittings(home).reduce(function (l, f) { return l.concat(ET.fittingIssues(home, f).filter(function (e) { return e.level === 'error'; }).map(function (e) { return { id: f.id + e.code, text: ET.fittingName(f) + ', ' + ET.roomLabel(home.rooms, byId(home.rooms, f.room)) + ': ' + e.text }; })); }, []).concat(pipeErrors(home));
  }
  function pipeErrors(home) {
    var lay = home.pipes && home.pipes.length ? ET.homeLayout(home.rooms, home.links) : null; if (!lay) return [];
    return home.pipes.reduce(function (l, c) { return l.concat(ET.pipeIssues(home, c, lay).filter(function (e) { return e.level === 'error'; }).map(function (e) { return { id: c.id + e.code + (e.pt || e.opening || ''), text: 'Cső, ' + ET.pipeName(home, c) + ': ' + e.text }; })); }, []);
  }
  // Hány egymástól független részből áll a lakás: ha fogy, két rész most állt össze (a kötés hiányzó adatával is lehet)
  function parts(lay) { var by = {}; lay.rooms.forEach(function (it) { by[it.part] = true; }); return Object.keys(by).length; }
  // Összeálláskor: melyik kézzel rajzolt szoba került emiatt máshová, és mennyivel
  function shiftedText(p, was, now) {
    var list = now.rooms.map(function (it) {
      var b = was.rooms.filter(function (x) { return x.room.id === it.room.id; })[0]; if (!b || !b.fixed || b.x === it.x && b.y === it.y && b.rot === it.rot) return null;
      var dx = it.x - b.x, dy = it.y - b.y, d = function (v) { v = Math.abs(v); return v < 1000 ? cm(v) + '-rel' : num(v) + ' m-rel'; };
      return label(p, it.room) + ': ' + (b.rot !== it.rot ? 'elfordult, és a közös falhoz került' : [dx ? d(dx) + (dx > 0 ? ' jobbra' : ' balra') : '', dy ? d(dy) + (dy > 0 ? ' lejjebb' : ' feljebb') : ''].filter(Boolean).join(', '));
    }).filter(Boolean);
    return list.length ? 'Az összekötés miatt arrébb került: ' + list[0] + (list.length > 1 ? '; és még ' + (list.length - 1) + ' szoba' : '') + '. Visszavonható.' : '';
  }
  // on: ha nem a nyitott lap mezője, akkor annak a lapnak az adatai, amelyiken a mező lenne (a rajzon átírt méretszám)
  function field(key, v, on) {
    var s = on || ui.sheet(); if (key.indexOf('room:hp:') === 0) { pipeField(s, key.slice(8), v); return; } if (key.indexOf('room:hw:') === 0) { HW.field(s, key.slice(8), v); return; } if (key.indexOf('room:zn:') === 0) { HZ.field(s, key.slice(8), v); return; } if (key.indexOf('room:ha:') === 0) { HA.field(s, key.slice(8), v); return; } if (key.indexOf('room:bx:') === 0) { HB.field(s, key.slice(8), v); return; } if (key.indexOf('room:ps:') === 0) { HS.field(s, key.slice(8), v); return; } if (key.indexOf('room:hc:') === 0) { HC.field(key.slice(8), v); return; } if (key.indexOf('room:op:gap:') === 0) { gapField(s, key, v); return; } if (key.indexOf('room:ft:') === 0) { fittingField(s, key.slice(8), v); return; } if (s && s.kind === 'opening') { openingField(s, key.split(':')[2], v); return; }
    if (s && s.kind === 'align') { alignField(s, key.split(':')[2], v); return; } if (!s || s.kind !== 'room') return;
    var parts = key.split(':'), what = parts[1], wall = parts.slice(2).join(':');
    if (what === 'mode') { s.mode = v; ui.render(); return; }
    if (what === 'name') { v = v.trim(); change(s.id, function (r) { if (r.name === v) return false; r.name = v; }); return; }
    if (what === 'turn') { change(s.id, function (r) { var w = byId(r.walls, wall); if (!w || w.turn === v) return false; w.turn = v; }); return; }
    var mm = what === 'split' ? readThick(v) : ET.readLength(v); s.bad = s.bad || {};
    if (mm === undefined) { s.bad[key] = v; ui.render(); return; }
    delete s.bad[key]; if (what === 'split') { splitThick(s.id, wall, mm); return; }
    if (what !== 'height' && lengthBySplit(s.id, what === 'len' ? wall : (find(ui.plan(), s.id).walls[what === 'width' ? 1 : 0] || {}).id, mm)) return;
    var same = []; change(s.id, function (r, p) {
      var was = r.height, to = what === 'height' ? [r] : what === 'length' ? [r.walls[0], r.walls[2]] : what === 'width' ? [r.walls[1], r.walls[3]] : [byId(r.walls, wall)], k = what === 'height' ? 'height' : 'len';
      to = to.filter(function (x) { return x && x[k] !== mm; }); if (!to.length) return false;
      to.forEach(function (x) { x[k] = mm; }); if (k === 'height' && sameOn()) same = ET.sameHeight(p.home, r.id, was, mm);
    }); told(s, same);
  }
  // ---- Átvett méretek (js/home-same.js) ----
  function doorAt() { return Math.round((ui.settings().rules.doorSwitch || 0) * 10); }
  function matesOf(a) { return a.mates = a.mates || (underOn() ? ET.matesOf(ui.plan().home, a.fit).map(function (x) { return x.id; }) : []); } // a húzott szerelvénnyel együtt mozgók
  function underOn() { return ui.settings().rules.underSwitch !== 'nem'; } // Beállítások, Kapcsoló és dugalj
  function sameOn() { return ui.settings().rules.sameSizes !== 'nem'; } // Beállítások, Lakás méretei
  var SAME = { height: 'magasság', sill: 'parapet', width: 'szélesség', hinge: 'nyitásirány', swing: 'nyitásirány' };
  // A lapon marad, amíg nyitva van, a „Csak ennél” gombbal; a rajzon átírt méretszámnál csak üzenet
  function told(s, list) {
    if (list.length && s === ui.sheet()) { s.same = list; ui.render(); return; } if (s) delete s.same; if (list.length) ui.toast(sameText(list) + ' Visszavonható.', 5000);
  }
  function sameText(list) {
    var ids = {}, keys = [], q = list[0], o = null; list.forEach(function (x) { ids[x.id] = 1; if (keys.indexOf(SAME[x.key]) < 0) keys.push(SAME[x.key]); }); ids = Object.keys(ids).length;
    if (q.what === 'room') return ids + ' másik szoba belmagassága is ' + metres(q.now) + '.'; rooms(ui.plan()).forEach(function (r) { o = byId(r.openings, q.id) || o; });
    return ids + ' másik ' + openingName(o || {}).toLowerCase() + ' is megkapta: ' + keys.map(function (k) { var x = list.filter(function (y) { return SAME[y.key] === k; })[0]; return typeof x.now === 'number' ? k + ' ' + metres(x.now) : k; }).join(', ') + '.';
  }
  function sameRow(s) {
    if (!s.same) return ''; var home = ui.plan().home, on = s.same.some(function (q) { return home.rooms.some(function (r) { return q.what === 'room' ? r.id === q.id && r.height === q.now : (byId(r.openings, q.id) || {})[q.key] === q.now; }); }); if (!on) return '';
    return '<div class="offer same" role="status"><span>' + ui.esc(sameText(s.same)) + '</span><button type="button" class="chip" data-act="sameoff" data-key="act:sameoff">Csak ennél</button></div>';
  }
  function sameOff(s) { var list = s.same; if (!list) return; delete s.same; change(s.id, function (r, p) { return ET.sameBack(p.home, list) > 0; }); ui.render(); }
  function newWall() { return { id: ET.util.uid(), len: null, turn: null }; }
  function planClick(svg, e) {
    if (tapsOnly(mode()) && !fingerDraws()) { newAct('circ', svg, e.clientX, e.clientY); stepDraw(e.clientX, e.clientY); endDraw(); return; } // toll mellett az ujj koppintása is hozzárendel
    var n = numAt(svg, e.clientX, e.clientY), was = pad; closePad();
    if (n) { if (!was || (n.op ? n.op !== was.op : sideOf(n, e.clientX, e.clientY).id !== was.wall)) openPad(n, e.clientX, e.clientY); return; } if (was) { caught = null; return; } if (mode() !== 'select') { openCaught(svg, e.clientX, e.clientY); return; } // a nyitott számbillentyűk mellé koppintva: Mégse
    var at = pick(svg, e.clientX, e.clientY), hit = fitHit(svg, e.clientX, e.clientY, at), pipe = pipeUnder(svg, e.clientX, e.clientY, at, hit), grip = pickGrip(svg, e.clientX, e.clientY), zn;
    if (grip && grip.end && !pipe && !hit && !(at && at.op && at.op.id !== grip.op)) return; // a nyílás pontjára koppintva a nyílás marad kiválasztva
    leaveOpening(); var sign = !(hit && hit.d <= 14) && HC.marked(svg, e.clientX, e.clientY); if (sign) { ui.openSheet({ kind: 'fitting', id: sign.room, ft: sign.id }); return; }
    if (pipe) { HC.tapped(pipe.pipe); openPipe(pipe); return; } if (hit) { ui.openSheet({ kind: 'fitting', id: hit.q.f.room, ft: hit.q.f.id }); return; } if (!(at && at.op) && (zn = zoneAt(svg, e.clientX, e.clientY, at))) { ui.openSheet(HZ.sheet(zn.z.id)); return; } if (!at) { if (docked()) ui.closeSheet(); else if (kept) letGo(); return; }
    ui.openSheet(at.op ? { kind: 'opening', id: at.room.id, op: at.op.id } : at.wall ? { kind: 'opening', id: at.room.id, wall: at.wall.id, at: at.at } : { kind: 'room', id: at.room.id });
  }
  // e: a kattintás
  function click(act, el, e) {
    var s = ui.sheet(), id = el.getAttribute('data-id'), wall = el.getAttribute('data-wall'), lost;
    if (s && s.menu && act !== 'more') { s.menu = false; ui.render(); }
    if (/^(dict|todo|help|roomnew)$/.test(act)) leaveOpening();
    if (act.indexOf('dict') === 0) { dictClick(act, el); return; }
    if (act.indexOf('op') === 0 && act !== 'opmerge') { openingClick(act, el); return; }
    if (act.indexOf('ft') === 0) { fittingClick(act, el); return; }
    if (act.indexOf('hp') === 0) { pipeClick(act, el); return; }
    if (act.indexOf('hw') === 0) { HW.click(act, el); return; }
    if (act.indexOf('hc') === 0) { HC.click(act, el); return; }
    if (act.indexOf('hv') === 0) { HV.click(act, el); return; }
    if (act.indexOf('hq') === 0) { HQ.click(act, el); return; }
    if (act.indexOf('bx') === 0) { HB.click(act, el); return; }
    if (act.indexOf('ps') === 0) { HS.click(act, el); return; }
    if (act.indexOf('zn') === 0) { HZ.click(act, el); return; }
    if (act.indexOf('ha') === 0) { HA.click(act, el); return; }
    if (act.indexOf('al') === 0 || act === 'fit') { fitClick(act, el); return; }
    switch (act) {
      case 'hdmenu': menuClick(el); break;
      case 'hdundo': if (!backHalf()) ui.undo(); break;
      case 'hdredo': ui.redo(); break;
      case 'item': itemClick(el); break;
      case 'items': itemsOpen(el.getAttribute('data-v') === '1'); break;
      case 'hdpad': padKey(el.getAttribute('data-k')); break;
      case 'planfit': { var svg = planSVG(); if (roomy()) near = null; else cam = null; if (svg) place(svg); break; }
      case 'plan': planClick(el, e); break;
      case 'tool': pickTool(el.getAttribute('data-tool')); break;
      case 'fingerdraw': fingerOn = !fingerOn; ui.store.set('et.penfinger', fingerOn); paintTools(); ui.toast(fingerOn ? 'Mostantól az ujjad is rajzol.' : 'Az ujjad a rajzot mozgatja, a toll rajzol.'); break;
      case 'snap': flipSnap(); paintTools(); break;
      case 'penback': pen.pop(); paintTools(); repaint(); break;
      case 'penend': closePen(); break;
      case 'whole': s.mini = false; ui.render(); break;
      case 'splitgap': splitThick(s.id, wall, Number(el.getAttribute('data-mm'))); break;
      case 'opmerge': mergeInto(s, id); break;
      case 'sameoff': sameOff(s); break;
      case 'gap': gapSet(s, wall, Number(el.getAttribute('data-mm'))); break;
      case 'view': show(el.getAttribute('data-v')); break;
      case 'home3d': show('3d'); break;
      case 'todo': case 'help': ui.openSheet({ kind: act }); break;
      case 'todo3d': { var seen3 = todos(ui.plan())[Number(el.getAttribute('data-i'))]; ui.closeSheet(); show('3d'); if (seen3 && !root.Home3D.aim(seen3)) ui.toast('Ez még nem látszik 3D-ben, mert hiányzik a helye.'); break; }
      case 'todogo': todoGo(todos(ui.plan())[Number(el.getAttribute('data-i'))]); break;
      case 'roomnew': ui.openSheet({ kind: 'newroom' }); break;
      case 'roomscan': document.getElementById('scan').click(); break;
      case 'more': s.menu = !s.menu; ui.render(); break;
      case 'room': openS({ kind: 'room', id: id }); break;
      case 'roomtab': s.tab = el.getAttribute('data-tab'); ui.render(); break;
      case 'roommode': s.mode = s.mode === 'walls' ? 'rect' : 'walls'; s.tab = 'walls'; ui.render(); break;
      case 'roomname': ui.now(); focusKey('room:name'); break;
      case 'wallopen': s.wall = s.wall === wall ? null : wall; ui.render(); break;
      case 'roomadd': {
        var byWall = el.getAttribute('data-shape') === 'walls', r = ET.newRoom({ walls: byWall ? [newWall()] : ET.rectWalls(null, null) });
        ui.commitOp(function (p) { p.home = p.home || { rooms: [] }; ET.takeHeights(p.home.rooms, [r]); p.home.rooms.push(r); return { ok: true }; });
        cam = null; openS({ kind: 'room', id: r.id, mode: byWall ? 'walls' : 'rect' }); break;
      }
      case 'roomcopy': {
        var copy = null, board = false;
        change(s.id, function (r, p) { copy = ET.copyRoom(r); p.home.rooms.splice(p.home.rooms.indexOf(r) + 1, 0, copy); ET.copyFittings(p.home, r, copy); if (ET.fittings(p.home).some(function (f) { return f.kind === 'eloszto' && f.room === r.id; })) board = true; });
        if (copy) { cam = null; s.id = copy.id; s.bad = null; ui.toast('Másolat elkészült, most ezt szerkeszted.' + (board ? ' Az elosztó nem másolódott, mert abból csak egy lehet.' : ''), board ? 6000 : undefined); } break;
      }
      case 'roomdel':
        lost = lostText(function (f) { return f.room === s.id; }); var gone1 = label(ui.plan(), find(ui.plan(), s.id));
        if (change(s.id, function (r, p) { p.home.rooms.splice(p.home.rooms.indexOf(r), 1); })) { ui.closeSheet(); ui.toast('Szoba törölve (' + gone1 + ')' + (lost ? ', vele együtt: ' + lost : '') + ' – a visszavonás gombbal visszahozhatod.', lost ? 6000 : undefined); } break;
      case 'walladd': {
        var w = newWall(), after = el.getAttribute('data-after'); s.mode = 'walls'; s.wall = null;
        change(s.id, function (r) { r.walls.splice(after ? r.walls.indexOf(byId(r.walls, after)) + 1 : r.walls.length, 0, w); });
        ui.now(); focusKey('room:len:' + w.id); break;
      }
      case 'walldel': {
        var gone = 0; lost = lostText(function (f) { return f.wall === wall; }); s.mode = 'walls'; if (s.bad) delete s.bad['room:len:' + wall];
        if (change(s.id, function (r) {
          var on = r.openings.filter(function (o) { return o.wall === wall; }); gone = on.length;
          r.walls = r.walls.filter(function (x) { return x.id !== wall; }); r.openings = r.openings.filter(function (o) { return on.indexOf(o) < 0; });
        })) ui.toast('Fal törölve' + (gone ? ', a rajta lévő ' + gone + ' nyílással együtt' : '') + (lost ? (gone ? ', valamint: ' : ', vele együtt: ') + lost : '') + '. Visszavonható.', lost ? 6000 : undefined); break;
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
    el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center' });
  }
  // A szerkesztett fal a rajzon is kiemelve
  function markWall() {
    var row = document.activeElement && document.activeElement.closest('#sheet [data-row]'), id = row && row.getAttribute('data-row'), svg = planSVG(); if (!svg || id === hotWall) return;
    hotWall = id; svg.querySelectorAll('.wl').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-wall') === id); }); place(svg);
  }

  // ---------- Nyílás húzása ----------
  /* Ujjal HOLD_MS nyomva tartás után, egérrel és tollal azonnal. Húzás közben csak a rajz fölé kerül egy másolat, a terv az elengedéskor változik, egy lépésben.
     A megfogott elem a helyén marad (láthatatlanul), különben elveszne az érintés. */
  var HOLD_MS = 400, SLOP = 8, NUM_SLOP = 14, numSlop = false, held = null; // numSlop: a toll méretszámon ért le; a gyors koppintás közben elcsúszhat
  function hold(svg, x, y, at) {
    // a közös ajtó a helyükön maradó szobák között mozdul: a túloldalon ugyanannyival, ellenkező irányba. Ha a két oldala nem ér össze, csak ez az oldal
    var fit = layout(ui.plan()).doors.some(function (d) { return d.joined && (d.a.opening.id === at.op.id || d.b.opening.id === at.op.id); });
    return { svg: svg, twin: fit ? ET.twinOf(ui.plan().home, at.op.id) : null, room: at.room, item: at.item, wall: at.wall, op: at.op, x: x, y: y, off: at.along - at.op.left, to: at.op.left, on: false, timer: null };
  }
  function lift() {
    var h = held; if (!h || h.on || !h.svg.isConnected) return; closePad(); sheetAway(true); h.on = true;
    h.svg.classList.add('moving'); [h.op.id].concat(h.twin ? h.twin.opening.id : []).forEach(function (id) { h.svg.querySelectorAll('[data-op="' + CSS.escape(id) + '"]').forEach(function (g) { g.style.display = 'none'; }); });
    h.svg.querySelectorAll('.dim[data-wall~="' + CSS.escape(h.wall.id) + '"], .labels .no, .labels .mark').forEach(function (t) { t.setAttribute('visibility', 'hidden'); });
    h.tip = document.createElement('div'); h.tip.className = 'plan-tip'; h.svg.parentNode.appendChild(h.tip); showHeld();
  }
  function drop() {
    var h = held; held = null; if (!h) return null; clearTimeout(h.timer); if (!h.on) return h;
    sheetAway(false); h.tip.remove(); h.svg.classList.remove('moving'); h.svg.querySelectorAll('.drag').forEach(function (g) { g.remove(); }); h.svg.querySelectorAll('[data-op]').forEach(function (g) { g.style.display = ''; });
    if (h.svg.isConnected) place(h.svg); return h;
  }
  function moveHeld(x, y) {
    var h = held, m = pointAt(h.svg, sizeOf(h.svg), x, y), along = (m.x - h.item.x - h.wall.from.x) * h.wall.dir.x + (m.y - h.item.y - h.wall.from.y) * h.wall.dir.y;
    var to = ET.slideOpening(h.room, h.op, Math.round((along - h.off) / 10) * 10, h.twin); h.none = to === null; if (to !== null) h.to = to;
    showHeld(y);
  }
  function showHeld(y) {
    var h = held, svg = h.svg, S = sizeOf(svg), c = camOf(svg, S), w = h.wall, o = ET.util.clone(h.op), NS = 'http://www.w3.org/2000/svg', L = h.to, R = w.len - h.to - (o.width || 0); o.left = h.to;
    var sc = sceneAt(svg), it = sc.walls.items.filter(function (i) { return i.room === h.room; })[0], side = it && it.sides.filter(function (q) { return q.id === w.id; })[0], u = side ? side.start + side.step * (h.to + (o.width || 0) / 2) : 0;
    var d = openingSVG(h.room, w, o, side ? sc.walls.depth(side, u, u + 1) : THIN, true);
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
    var h = drop(), s; if (h && h.on && (s = follow(openingSheet(h)))) { leaveOpening(); ui.openSheet(s); } if (!h || !h.on) return; if (h.none || h.to === h.op.left) { clearOf(); return; }
    change(h.room.id, function (r, p) { var o = byId(r.openings, h.op.id), t = h.twin && ET.twinOf(p.home, h.op.id); if (!o) return false; if (t) t.opening.left -= h.to - o.left; o.left = h.to; }); ui.now(); clearOf();
  }

  // ---------- Rajzolás kézzel ----------
  /* Az eszköz (tool) és a félbehagyott falak sarkai (pen, mm) nem részei a tervnek. Rajzoló eszköznél egy ujj rajzol, két ujj nagyít és tol (ha már használtak tollat,
     a toll rajzol, és egy ujj is csak tol);
     Kijelölésnél nyomva tartva a szoba és a fal is megfogható. Mozdulat közben (act) csak az ink réteg változik, a terv az elengedéskor, egy lépésben.
     act = { kind: 'room' | 'walls' | 'open' | 'move' | 'wall', svg, x, y: a kezdete a képernyőn, from: ugyanaz mm-ben, far: elmozdult-e, lay, ink, say, … }
     ink = { outs: [{ pts, bad }] körvonalak, path: a félkész falak, dots, dims: [{ a, b, text, n: erre kerül a szöveg }], guides: [{ axis, at }], band: { a, b } } mm-ben */
  var tool = null, pen = [], act = null, due = null, snapOn = true, grabWait = null;
  // Használtak-e már tollat a rajzon (onnantól az ujj csak mozgat és nagyít), és ilyenkor is rajzoljon-e az ujj. A böngészőben marad meg, nem a tervben
  var penSeen = false, fingerOn = false;
  function fingerDraws() { return !penSeen || fingerOn; }
  var TOOLS = [
    { id: 'select', name: 'Kijelölés', icon: '<path d="M6 3l12 9-5.5 1L10 19z"/>', say: 'Koppintásra az adatok, nyomva tartva húzható.' },
    { id: 'room', name: 'Szoba', icon: '<rect x="4" y="6" width="16" height="12"/><path d="M4 6h.01M20 18h.01" stroke-width="4"/>', say: 'Húzd ki a szobát saroktól sarokig.' },
    { id: 'walls', name: 'Falak', icon: '<path d="M4 19V5h16v8h-7"/><path d="M4 19h.01M4 5h.01M20 5h.01M20 13h.01" stroke-width="4"/>', say: 'Koppints a szoba első sarkára.' },
    { id: 'ajto', name: 'Ajtó', icon: '<path d="M3 19h3M18 19h3M6 19V7a12 12 0 0112 12"/>', say: 'Koppints a falra, vagy húzd ki a szélességét.' },
    { id: 'ablak', name: 'Ablak', icon: '<path d="M2 12h4M18 12h4"/><rect x="6" y="9" width="12" height="6"/><path d="M6 12h12"/>', say: 'Koppints a falra, vagy húzd ki a szélességét.' },
    { id: 'atjaro', name: 'Átjáró', icon: '<path d="M2 12h5M17 12h5M7 8v8M17 8v8"/><path d="M10 12h.01M14 12h.01"/>', say: 'Koppints a falra, vagy húzd ki a szélességét.' },
    HZ.TOOL
  ];
  // A Villany csoport eszközei. A fajta (sorolás) a sáv alatti sorban választható, a legutóbbi megmarad
  var KIND_ICONS = (function (hob, stub) { return {
    klima: '<rect x="2" y="5" width="20" height="8" rx="2"/><path d="M6 10h12M7 16q1.5 2 0 4M12 16q1.5 2 0 4M17 16q1.5 2 0 4"/>', fozolap3: hob, fozolap1: hob,
    suto: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 8h16M8 5.5h.01M12 5.5h.01M16 5.5h.01"/><rect x="7.5" y="11" width="9" height="6.5" rx="1"/>', bojler: '<rect x="6" y="2.500" width="12" height="16" rx="4"/><path d="M9 8.500q1.500-1.500 3 0t3 0M9 12.500q1.500-1.500 3 0t3 0M10 18.500v3M14 18.500v3"/>', kiallas1: stub, kiallas3: stub
  }; })('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="2"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/><circle cx="16" cy="16" r="2"/>', '<path d="M12 3v5"/><rect x="3" y="8" width="18" height="12" rx="6"/><path d="M8 14.5c1.3-3 2.7-3 4 0s2.7 3 4 0"/>');
  var FIT_TOOLS = [
    { id: 'eloszto', name: 'Elosztó', icon: '<path d="M3 6h18v12H3z"/><path d="M3 18L21 6v12z" fill="currentColor"/>', say: 'Koppints a falra, ahová az elosztó kerül.' },
    { id: 'dugalj', name: 'Dugalj', icon: '<path d="M12 3v6M4 9h16M5 18a7 7 0 0114 0"/>', say: 'Koppints a falra, ahová a dugalj kerül.' },
    { id: 'kapcsolo', name: 'Kapcsoló', icon: '<circle cx="8.5" cy="15.5" r="3.5"/><path d="M11 13l7-8 3.5 3"/>', say: 'Koppints a falra, ahová a kapcsoló kerül.' },
    { id: 'lampa', name: 'Lámpa', icon: '<circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>', say: 'Koppints a mennyezetre (a szoba belsejére) vagy a falra.' },
    { id: 'kiallas', name: 'Gépek', icon: KIND_ICONS.fozolap3, say: 'Válaszd ki a gépet, és koppints a falra, ahová kerül.' },
    { id: 'doboz', name: 'Doboz', icon: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>', say: 'Koppints a falra vagy a mennyezetre.' }
  ];
  var PIPE_TOOL = { id: 'cso', name: 'Cső', icon: '<path d="M4 20v-8a5 5 0 015-5h11" stroke-width="3"/><path d="M4 20h.01M20 7h.01" stroke-width="6"/>', say: 'Koppints arra a szerelvényre vagy az elosztóra, ahonnan a cső indul.' };
  var WIRE_TOOL = { id: 'vezetek', name: 'Vezeték', icon: '<path d="M3 17c4 0 4-10 9-10s5 10 9 10"/><path d="M3 17h.01M12 7h.01M21 17h.01" stroke-width="6"/>', say: '' };
  var group = 'epites', stamp = null, kindOf = {}; // stamp: a másolt szerelvény, a következő koppintás ezt teszi le
  function fitTool(id) { return byId(FIT_TOOLS, id); }
  function wired() { var h = ui.plan().home; return !!(h && h.pipes && h.pipes.length) || tool === 'vezetek'; } // vezetéket csak csőben lehet húzni
  function groupTools() { return group === 'villany' ? [TOOLS[0]].concat(FIT_TOOLS, PIPE_TOOL, wired() ? WIRE_TOOL : []) : TOOLS; }
  // Amit a kiválasztott eszköz letesz: { kind, count }
  function chosen(t) {
    var kinds = Object.keys(ET.FITTINGS).filter(function (k) { return ET.FITTINGS[k].tool === t; }), kept = kindOf[t] || {}, k = kinds.indexOf(kept.kind) < 0 ? kinds[0] : kept.kind, max = ET.FITTINGS[k].count, o = { kind: k };
    if (max) o.count = kept.count >= 1 && kept.count <= max ? Math.round(kept.count) : 1; return o;
  }
  function kindsHTML() {
    var t = curTool(); if (t === 'vezetek') return HV.kinds(); if (t === 'zona') return HZ.kinds(); if (t === 'cso' || t === 'select' && group === 'villany' || tapsOnly(t)) return pipeKinds(t); if (!fitTool(t)) return '';
    if (stamp) return '<div class="hf-kinds"><span>Másolat: <b>' + ui.esc(ET.fittingName(stamp)) + '</b></span><button type="button" data-act="ftnostamp" data-key="act:ftnostamp">Mégse</button></div>';
    var list = kindList(t);
    return list.length < 2 ? '' : '<div class="hf-kinds' + (KIND_ICONS[list[0].v] ? ' hf-gep' : '') + '" role="radiogroup" aria-label="' + (list[0].n ? 'Sorolás' : 'Fajta') + '">' + list.map(function (x) { return '<button type="button" role="radio" data-act="ftkind" data-v="' + x.v + '"' + (x.n ? ' data-n="' + x.n + '"' : '') + ' data-key="ftkind:' + x.v + (x.n || '') + '" aria-checked="' + x.on + '">' + (KIND_ICONS[x.v] ? svgIc(KIND_ICONS[x.v]) + '<span>' + x.t + '</span>' : x.t) + '</button>'; }).join('') + '</div>';
  }
  // Egy eszköz választható fajtái vagy sorolásai: [{ v: fajta, n: darab, t: felirat, on: ez a kiválasztott }]; a 3D eszközsávja is ezt mutatja
  function kindList(t) {
    var now = chosen(t), max = ET.FITTINGS[now.kind].count; return max ? Array.apply(null, { length: max }).map(function (x, i) { return { v: now.kind, n: i + 1, t: i ? i + 1 + '-' + ET.countEnd(i + 1) : '1-es', on: now.count === i + 1 }; })
      : Object.keys(ET.FITTINGS).filter(function (k) { return ET.FITTINGS[k].tool === t; }).map(function (k) { return { v: k, t: ET.FITTINGS[k].short || ET.FITTINGS[k].name, on: now.kind === k }; });
  }
  function setKind(t, kind, n) { kindOf[t] = { kind: kind }; if (n) kindOf[t].count = Number(n); ui.store.set('et.fitkind', kindOf); }
  function curTool() { var p = ui.plan(); return tool || (p && rooms(p).length ? 'select' : 'room'); }
  function tapsOnly(t) { return t === 'kor' || t === 'par' || t === 'vezetek'; } // kör hozzárendelése, párosítás, vezeték húzása: a rajzon szerelvényt választ, semmit nem mozdít
  function brushOf() { return curTool() === 'par' ? HQ : curTool() === 'vezetek' ? HV : HC; }
  function mode() { return roomy() ? 'select' : curTool(); } // nyitott lap mellett a rajzon koppintani lehet
  function svgIc(d) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>'; }
  function sayOf() {
    if (curTool() === 'walls' && !pen.length && rooms(ui.plan()).length) return 'Új szoba: sarokról sarokra. Válaszfal: húzd a szoba falától a másik faláig.'; if (curTool() === 'walls' && pen.length && pen[0].room) return 'Válaszfal: a következő sarok, vagy a szoba fala.';
    if (curTool() === 'walls' && pen.length) return pen.length < 3 ? 'Koppints a következő sarokra.' : 'Következő sarok, vagy az elsőre koppintva bezárod.';
    if (curTool() === 'cso' && laid) return laidText(); if (curTool() === 'cso' && HA.strip('cso', null)) return 'Koppints a kezdő szerelvényre.'; // rövid, mellette az Automatikus csövezés gomb is elfér
    if (curTool() === 'kor') return HC.sayBrush(); if (curTool() === 'par') return HQ.say(); if (curTool() === 'vezetek') return HV.say();
    if (group === 'villany' && curTool() === 'select') return ET.fittings(ui.plan().home).length ? 'Koppintásra az adatok, nyomva tartva húzható.' : 'Válaszd ki lent, mit teszel le.';
    return byId(TOOLS.concat(FIT_TOOLS, PIPE_TOOL), curTool()).say;
  }
  function stripHTML() {
    var t = curTool();
    return '<div class="hf-groups" role="tablist" aria-label="Eszközök">' + [['epites', 'Építés'], ['villany', 'Villany']].map(function (g) { return '<button type="button" role="tab" data-act="ftgroup" data-v="' + g[0] + '" data-key="group:' + g[0] + '" aria-selected="' + (group === g[0]) + '">' + g[1] + '</button>'; }).join('') + '</div>' +
      '<span class="hd-say">' + (act && act.say || sayOf()) + '</span>' + (t === 'vezetek' ? '' : HC.strip(t)) + HQ.strip(t) + HV.strip(t) + HA.strip(t, laid) + (t === 'walls' && pen.length ? '<button type="button" data-act="penback" data-key="act:penback" aria-label="Utolsó sarok visszavétele">' + ui.ic('undo') + '</button>' +
        '<button type="button" class="ok" data-act="penend" data-key="act:penend" aria-label="Szoba bezárása"' + (ET.cornersRoom(pen) ? '' : ' disabled') + '>' + svgIc('<path d="M5 13l4 4L19 7"/>') + '</button>' : '') +
      (t === 'cso' && canTurn() ? '<button type="button" class="hp-turn" data-act="hpturn" data-key="act:hpturn" aria-label="Másik út a két pont között">' + svgIc('<path d="M5 19V9a4 4 0 014-4h10M15.5 1.5L19 5l-3.500 3.500"/><path d="M9 19h6a4 4 0 004-4v-2" stroke-dasharray="2.500 3"/>') + '<span>Másik út</span></button>' : '') +
      (t === 'cso' && laid ? '<button type="button" data-act="hpback" data-key="act:hpback" aria-label="Utolsó pont visszavonása">' + ui.ic('undo') + '</button><button type="button" class="hp-done" data-act="hpdone" data-key="act:hpdone">Kész</button>' : '') +
      (t === 'select' && group === 'villany' ? '<button type="button" data-act="ftheights" data-key="act:ftheights" aria-label="Alapmagasságok, csövek mélysége">' + svgIc('<path d="M4 3v18M4 21h5M20 3v18M17 6l3-3 3 3M17 18l3 3 3-3"/>') + '</button>' : '') +
      (penSeen && t !== 'select' ? '<button type="button" role="switch" data-act="fingerdraw" data-key="act:fingerdraw" aria-checked="' + fingerOn + '" aria-label="Rajzolás ujjal">' + svgIc('<path d="M9 12V5a1.8 1.8 0 013.6 0v6l4.6 1a2.4 2.4 0 011.8 2.7l-.7 4.3a2.4 2.4 0 01-2.4 2h-4.2a3 3 0 01-2.3-1.1L5.3 15.2a1.6 1.6 0 012.3-2.2L9 14.5"/>') + '</button>' : '') +
      (t === 'select' && group !== 'villany' || tapsOnly(t) ? '' : '<button type="button" role="switch" data-act="snap" data-key="act:snap" aria-checked="' + snapOn + '" aria-label="Igazodás a falakhoz és a rácshoz">' + svgIc('<path d="M6 4v8a6 6 0 0012 0V4h-4v8a2 2 0 01-4 0V4zM6 8h4M14 8h4"/>') + '</button>');
  }
  // steps: a Visszavonás és az Újra gomb az eszközök mellett is (széles képernyőn)
  function toolsHTML(steps) {
    return '<div class="hd-strip">' + stripHTML() + '</div><div class="hd-tools hf-' + group + (group === 'villany' && wired() && ET.boardOf(ui.plan().home) ? ' hf-wired' : '') + '" role="radiogroup" aria-label="Eszköz">' + groupTools().map(function (t) {
      return '<button type="button" role="radio" data-act="tool" data-tool="' + t.id + '" data-key="tool:' + t.id + '" aria-checked="' + (curTool() === t.id) + '">' + svgIc(t.icon) + '<span>' + t.name + '</span></button>'; }).join('') + '</div>' + (steps ? '<div class="hd-steps" role="group" aria-label="Visszavonás és újra">' + [['hdundo', 'undo', 'Visszavonás'], ['hdredo', 'redo', 'Újra']].map(function (b) {
      return '<button type="button" class="icon-btn" data-act="' + b[0] + '" data-key="act:' + b[0] + '" aria-label="' + b[2] + '" title="' + b[2] + '"' + (ui.can(b[1] === 'undo') ? '' : ' disabled') + '>' + ui.ic(b[1]) + '</button>'; }).join('') + '</div>' : '') + kindsHTML();
  }
  function flipSnap() { snapOn = !snapOn; ui.store.set('et.snap', snapOn); }
  function paintTools() { var el = document.querySelector('#app .hd-strip'); if (el) el.innerHTML = stripHTML(); }
  function say(html, bad) { act.say = html; act.warn = !!bad; var el = document.querySelector('#app .hd-say'); if (el) { el.innerHTML = html; el.classList.toggle('live', !bad); el.classList.toggle('bad', !!bad); } }
  function repaint() { var svg = planSVG(); if (svg) place(svg); }
  function pickTool(id) {
    stopDraw(); if (id !== 'cso') leavePipe(); if (id !== 'vezetek') HV.reset(); tool = id; stamp = null; leaveOpening(); if (docked()) ui.closeSheet(); if (id !== 'select') freeCam(planSVG());
    ui.render(); ui.now(); var on = document.querySelector('#app .hd-tools [aria-checked="true"]'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // ---- Igazodás ----
  function lastThick(home) { return home && ET.knownThick(home)[0] || 0; }
  function roundTo(v, base) { var g = snapOn ? ET.DRAW_GRID : 10; return base + Math.round((v - base) / g) * g; }
  // A rajzolt él helye: a közeli falhoz igazodva, különben a rácson. base: innen mérve kerek a távolság
  function snapped(axis, v, o, base) {
    if (snapOn) { var s = ET.snapEdge(act.sides, axis, v, { out: o.out, lo: o.lo, hi: o.hi, thick: act.thick, tol: act.tol }); if (s) { act.ink.guides.push({ axis: axis, at: s.at }); return s.at; } }
    return roundTo(v, base === undefined ? 0 : base);
  }
  function outline(it) { return it.shape.corners.map(function (c) { return { x: it.x + c.x, y: it.y + c.y }; }); }
  function wallDim(it, w) { return { a: { x: it.x + w.from.x, y: it.y + w.from.y }, b: { x: it.x + w.to.x, y: it.y + w.to.y }, text: num(w.len), n: { x: 0 - w.inside.x, y: 0 - w.inside.y } }; }
  function bareLayout(home) { return ET.homeLayout(home.rooms, home.links); }
  function areaText(mm2) { return '<small>' + sqm(mm2) + '</small>'; }

  // ---- A mozdulat ----
  function newAct(kind, svg, x, y) {
    closePad(); ghost = null;
    var home = ET.util.clone(ui.plan().home || { rooms: [] }), S = sizeOf(svg), k = camOf(svg, S).k; ET.pinHome(home);
    act = { kind: kind, svg: svg, x: x, y: y, from: pointAt(svg, S, x, y), far: false, base: home, lay: bareLayout(home), thick: lastThick(home), tol: Math.min(250, Math.max(30, 10 / k)), ink: null, say: null };
    act.sides = ET.wallSides(act.lay); return act;
  }
  function startDraw(svg, x, y) {
    var f = document.activeElement, dlg = document.getElementById('sheet'), m = mode(); if (f && dlg.contains(f)) f.blur();
    newAct(m === 'room' || m === 'walls' ? m : fitTool(m) ? 'fit' : 'open', svg, x, y); dlg.classList.add('hd-away'); svg.classList.add('hd-on');
    if (tapsOnly(m)) act.kind = 'circ';
    if (m === 'cso') act.kind = 'pipe'; if (m === 'zona') act.kind = 'zone';
    if (act.kind === 'open') { act.type = m; act.at = pick(svg, x, y); }
    if (act.kind === 'fit') { act.fit = stamp || chosen(m); svg.classList.add('hf-on'); }
    stepDraw(x, y);
  }
  // Húzás közben képkockánként legfeljebb egyszer rajzol; az elengedés a még hátralévőt is megrajzolja
  function nextDraw(x, y) { if (!due) requestAnimationFrame(dueDraw); due = { x: x, y: y }; }
  function dueDraw() { var q = due; due = null; if (!q || !act) return; if (act.svg.isConnected) stepDraw(q.x, q.y); else stopDraw(); }
  function stepDraw(x, y) {
    var a = act, S = sizeOf(a.svg), p = pointAt(a.svg, S, x, y); if (Math.hypot(x - a.x, y - a.y) > SLOP) a.far = true; still = { svg: a.svg, S: S };
    try { a.ink = { outs: [], dims: [], guides: [], dots: [] }; STEP[a.kind](a, p, x, y); drawInk(a.svg); } finally { still = null; } if (a.grip && a.kind !== 'pipemove') tipOf(a, y);
  }
  // A félbehagyott mozdulat eldobása: a terv nem változik
  function stopDraw() {
    dropWait(); due = null; if (!act) return; var svg = act.svg; if (act.tip) act.tip.remove(); act = null; document.getElementById('sheet').classList.remove('hd-away'); svg.classList.remove('hd-on', 'hd-lift', 'hf-on'); svg.querySelectorAll('.labels .hf-gone, .hp-pipes .hf-gone, .geo .hf-gone').forEach(function (g) { g.classList.remove('hf-gone'); }); paintTools(); var h = document.querySelector('#app .hd-say'); if (h) h.classList.remove('live', 'bad'); if (svg.isConnected) drawInk(svg);
  }
  function endDraw() {
    dueDraw(); var a = act; if (!a) return; stopDraw(); ui.release(); var next = DONE[a.kind](a), s = ui.sheet();
    if (next) { ui.openSheet(next); ui.now(); if (next.mini) reveal(next); } else { if (s && s.mini && a.kind !== 'move' && a.kind !== 'wall' && a.kind !== 'width' && a.kind !== 'fitmove' && a.kind !== 'pipemove' && a.kind !== 'zonemove') { leaveOpening(); ui.closeSheet(); } ui.now(); if (a.kind === 'fitmove' || a.kind === 'pipemove' || a.kind === 'zonemove') clearOf(); }
  }
  // Rajzoló eszköznél a húzás végén: a nyitott kis lap ne takarja el, amit most tettek arrébb
  function clearOf() { var s = ui.sheet(); if (mode() !== 'select' && s && s.mini) reveal(s); }
  function commitHome(home) { ui.commitOp(function (p) { p.home = home; return { ok: true }; }); }
  /* A kis lap miatt feljebb csúsztatott rajz a lap bezárásakor visszacsúszik, hogy elemről elemre ne vándoroljon el; ha közben eltolták vagy nagyították, és
     új szoba rajzolása után is, ott marad.
     slid: { from: az eredeti helye, x, y, k: ahová csúszott } */
  var slid = null;
  function slidNow() { return !!slid && !!cam && cam.x === slid.x && cam.y === slid.y && cam.k === slid.k; }
  function slideUp(svg, mm) { var from = slidNow() ? slid.from : cam.y; cam.y += mm; slid = { from: from, x: cam.x, y: cam.y, k: cam.k }; place(svg); }
  function slideBack() { if (slidNow()) cam.y = slid.from; slid = null; }
  /* Rajzoló eszköznél a kis lap ne ott legyen, ahol a következő elem kerül le: így nem kell hozzá becsukni. Bal oldalra, az elemlista fölé kerül, a rajzból csak a
     szélét takarja; ha épp ott a most letett elem, vagy nincs lista, akkor a rajznak arra a felére, ahol nem dolgoznak. Csak gépen és fekvő iPaden (broad) */
  function sideTo(left) { document.getElementById('sheet').classList.toggle('hd-left', left); }
  function dodge(svg, s) {
    if (!broad() || !s.mini || mode() === 'select') { sideTo(false); return; }
    var S = sizeOf(svg), sc = sceneAt(svg), c = camOf(svg, S), it = sc.items.filter(function (i) { return i.room.id === s.id; })[0], f = s.ft && sc.fits.filter(function (q) { return q.f.id === s.ft; })[0], o = s.op && it && byId(it.room.openings, s.op), w = o && byId(it.shape.walls, o.wall), at = null, d = document.getElementById('sheet'), listed = !!document.querySelector('#app .hm.items'), b, x, u;
    if (f) at = f.p; else if (w) { u = o.left + (o.width || 0) / 2; at = { x: it.x + w.from.x + w.dir.x * u, y: it.y + w.from.y + w.dir.y * u }; } else if (s.pipe) at = s.mark; else if (it) at = { x: listed ? it.box.x0 : (it.box.x0 + it.box.x1) / 2, y: it.box.y1 };
    if (!at || typeof at.x !== 'number') return; x = (at.x - c.x) * c.k;
    if (listed) { sideTo(true); b = d.getBoundingClientRect(); u = w ? (o.width || 0) * c.k / 2 : 0; if (S.left + S.w / 2 + x - u < b.right + 34 && S.top + S.h / 2 + (at.y - c.y) * c.k + u > b.top - 34) sideTo(false); }
    else if (Math.abs(x) > S.w * .06) sideTo(x > 0);
  }
  /* Álló iPaden, telefonon a kis lap alul nyílik. Ha a lakás alját takarná, és a rajz fölött van üres hely, az egész rajz egyszer feljebb kerül, és ott is marad:
     így az alsó falra is rögtön lehet tenni a következő elemet */
  function clear(svg, s) {
    if (!s.mini || mode() === 'select' || sideways() || !cam || !matchMedia('(min-height: 641px)').matches) return;
    var S = sizeOf(svg), c = camOf(svg, S), b = sceneAt(svg).box, top = document.getElementById('sheet').getBoundingClientRect().top, mid = S.top + S.h / 2, by = Math.min(mid + (b.y1 - c.y) * c.k + 8 - top, mid + (b.y0 - c.y) * c.k - S.top - MARGIN_Y);
    if (by > 0) { slideUp(svg, by / c.k); slid = null; }
  }
  // A kis lap ne takarja el, amit most rajzoltak: a rajz feljebb csúszik, a nagyítás nem változik
  function reveal(s) {
    var svg = planSVG(), it = svg && sceneAt(svg).items.filter(function (i) { return i.room.id === s.id; })[0], d = document.getElementById('sheet'); if (svg) { dodge(svg, s); clear(svg, s); } if (!it || !cam) return;
    var S = sizeOf(svg), c = camOf(svg, S), o = s.op && byId(it.room.openings, s.op), w = o && it.shape.walls.filter(function (x) { return x.id === o.wall; })[0], q = d.getBoundingClientRect(), Y = function (mm) { return S.top + S.h / 2 + (mm - c.y) * c.k; };
    if (s.ft) { revealFit(svg, s, S, c, q); return; } if (s.pipe) { revealPipe(svg, s, S, c, q); return; }
    var u = w ? o.left + (o.width || 0) / 2 : 0, y = w ? it.y + w.from.y + w.dir.y * u : 0, low = Y(w ? y + (o.width || 0) * Math.abs(w.dir.y) / 2 : it.box.y1) + 34, high = Y(w ? y - (o.width || 0) * Math.abs(w.dir.y) / 2 : it.box.y0) - 34, X = S.left + S.w / 2 + ((w ? it.x + w.from.x + w.dir.x * u : (it.box.x0 + it.box.x1) / 2) - c.x) * c.k;
    if (X < q.left || X > q.right) return; var by = Math.min(low - q.top, high - S.top); if (by > 0) { slideUp(svg, by / c.k); if (!w) slid = null; }
  }

  var STEP = {
    room: function (a, p) {
      var f = a.from, xo = p.x >= f.x ? -1 : 1, yo = p.y >= f.y ? -1 : 1, X = { lo: Math.min(f.x, p.x), hi: Math.max(f.x, p.x) }, Y = { lo: Math.min(f.y, p.y), hi: Math.max(f.y, p.y) };
      var into = a.far && ET.regionRoom(a.lay, boxPts(X.lo, Y.lo, X.hi, Y.hi)); a.cut = null; if (into) { stepCarve(a, into, X, Y); return; }
      function edge(axis, v, out, r, base) { return snapped(axis, v, { out: out, lo: r.lo, hi: r.hi }, base); }
      var x0 = edge('y', f.x, xo, Y), x1 = edge('y', p.x, 0 - xo, Y, x0), y0 = edge('x', f.y, yo, X), y1 = edge('x', p.y, 0 - yo, X, y0);
      if (!a.far) { a.ink.guides = []; a.ink.dots = [{ x: x0, y: y0 }]; return; }
      a.box = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; var b = a.box, P = [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
      var over = a.lay.rooms.filter(function (it) { return slabs(it.shape).some(function (s) { return s.x0 + it.x < b.x + b.w && s.x1 + it.x > b.x && s.y0 + it.y < b.y + b.h && s.y1 + it.y > b.y; }); })[0];
      a.ink.outs = [{ pts: P, bad: !!over }]; a.ink.dims = [{ a: P[0], b: P[1], text: num(b.w), n: { x: 0, y: -1 } }, { a: P[0], b: P[3], text: num(b.h), n: { x: -1, y: 0 } }];
      say('<b>' + num(b.w) + ' × ' + metres(b.h) + '</b>' + (over ? '<small class="over">belelóg: ' + ui.esc(roomName(over.room)) + '</small>' : areaText(b.w * b.h)));
    },
    walls: function (a, p, x, y) {
      var n = pen.length, S = sizeOf(a.svg), c = camOf(a.svg, S), first = pen[0], room; a.next = null; a.close = null; a.cut = null; a.ink.path = pen; a.ink.dots = pen.slice();
      if (n >= 3 && Math.hypot((first.x - c.x) * c.k + S.left + S.w / 2 - x, (first.y - c.y) * c.k + S.top + S.h / 2 - y) <= 26) {
        room = ET.cornersRoom(pen); if (!room) { say('Itt nem zárható be: a falak kereszteznék egymást.', true); return; }
        a.close = room; var it = bareLayout({ rooms: [ET.newRoom(room)] }).rooms[0]; if (carve(a, outline(it))) { a.ink.path = null; sayCut(a, '<b>Bezárul</b>'); return; } a.ink.outs = [{ pts: outline(it) }]; a.ink.dims = it.shape.walls.map(function (w) { return wallDim(it, w); }); a.ink.path = null; say('<b>Bezárul</b>' + areaText(it.shape.area)); return;
      }
      if (stepCut(a, p)) return;
      if (!n) { var q = cutCorner(a, p) || { x: snapped('y', p.x, { out: 0, lo: p.y, hi: p.y }), y: snapped('x', p.y, { out: 0, lo: p.x, hi: p.x }) }; q.cuts = q.cuts || ET.cutStarts(a.lay, p, cutReach(a)); a.next = [q]; a.ink.dots = [q]; a.ink.cross = q; if (q.cuts.length) a.ink.hits = [q]; say(q.cuts.length ? '<b>Falnál indul</b><small>húzd be a szobába</small>' : '<b>Első sarok</b>'); return; }
      var last = pen[n - 1], flat = Math.abs(p.x - last.x) >= Math.abs(p.y - last.y), to = { x: last.x, y: last.y }, k = flat ? 'x' : 'y', own = snapOn && pen.slice(0, -1).filter(function (z) { return Math.abs(z[k] - p[k]) <= a.tol && z[k] !== last[k]; })[0];
      if (own) { to[k] = own[k]; a.ink.guides.push({ axis: flat ? 'y' : 'x', at: own[k] }); } else if (first.inner) to[k] = lineUp(a, k, p[k], last[k]); else to[k] = snapped(flat ? 'y' : 'x', p[k], { out: 0, lo: flat ? last.y : last.x, hi: flat ? last.y : last.x }, last[k]);
      a.next = ET.addCorner(pen, to); a.ink.cross = to;
      if (!a.next) { a.ink.trial = { a: last, b: to }; if (Math.abs(to[k] - last[k]) < ET.DRAW_GRID) say('Húzd odébb a következő sarokig.'); else say('Ez a fal keresztezne egy másikat.', true); return; }
      a.ink.path = a.next; a.ink.dots = a.next; var s = a.next[a.next.length - 2], len = Math.abs(to.x - s.x) + Math.abs(to.y - s.y);
      a.ink.dims = [{ a: s, b: to, text: num(len), n: flat ? { x: 0, y: -1 } : { x: -1, y: 0 } }]; say('<b>' + metres(len) + '</b><small>' + (a.next.length - 1) + '. fal</small>');
    },
    fit: function (a, p, x, y) { stepFit(a, x, y); }, fitmove: function (a, p, x, y) { stepFit(a, x - a.dx, y - a.dy); fitPipes(a); }, pipe: stepPipe, pipemove: stepPipeMove,
    open: function (a, p) {
      var at = a.at, w = at && at.wall; a.set = null; if (!w) { say('Itt nincs fal. Koppints egy falra.', true); return; } if (at.op) { say(openingName(at.op)); return; }
      function along(q) { return (q.x - at.item.x - w.from.x) * w.dir.x + (q.y - at.item.y - w.from.y) * w.dir.y; }
      function on(mm) { return { x: at.item.x + w.from.x + w.dir.x * mm, y: at.item.y + w.from.y + w.dir.y * mm }; }
      var u0 = Math.min(Math.max(along(a.from), 0), w.len), u1 = along(p), spots = ET.freeSpots(at.room, w.id), g = spots.filter(function (s) { return u0 >= s.from && u0 <= s.to; })[0]; a.u = Math.round(u0 / 10) * 10;
      if (!g) { say('Itt már van ajtó vagy ablak.', true); return; } if (!a.far) { a.ink.dots = [on(u0)]; say(wallNo(at.room, w.id) + '. fal, ' + ui.esc(roomName(at.room))); return; }
      function stop(v, base) { if (snapOn && Math.abs(v - g.from) <= a.tol) return g.from; if (snapOn && Math.abs(v - g.to) <= a.tol) return g.to; return Math.min(Math.max(roundTo(v, base), g.from), g.to); }
      var s = stop(u0, 0), e = stop(u1, s), lo = Math.min(s, e), hi = Math.max(s, e); a.set = { left: lo, width: hi - lo };
      a.ink.band = { a: on(lo), b: on(hi) }; a.ink.dims = [{ a: on(lo), b: on(hi), text: num(hi - lo), n: { x: w.inside.x, y: w.inside.y } }]; say('<b>' + metres(hi - lo) + '</b><small>bal saroktól ' + metres(lo) + '</small>');
    },
    move: function (a, p) {
      var it = a.item, ids = ET.roomsWith(a.lay, it.room.id), dx = p.x - a.from.x, dy = p.y - a.from.y, best = {};
      var own = a.sides.filter(function (s) { return ids[s.item.room.id]; }), rest = a.sides.filter(function (s) { return !ids[s.item.room.id]; });
      if (snapOn) own.forEach(function (s) {
        var k = s.axis === 'x' ? 'y' : 'x', d = k === 'x' ? dx : dy, e = k === 'x' ? dy : dx, hit = ET.snapEdge(rest, s.axis, s.at + d, { out: s.out, lo: s.lo + e, hi: s.hi + e, thick: a.thick, tol: a.tol }); if (!hit) return;
        var off = hit.at - s.at; if (!best[k] || Math.abs(off - d) < Math.abs(best[k].d - d)) best[k] = { d: off, at: hit.at, axis: s.axis };
      });
      dx = best.x ? best.x.d : roundTo(dx, 0); dy = best.y ? best.y.d : roundTo(dy, 0); ['x', 'y'].forEach(function (k) { if (best[k]) a.ink.guides.push({ axis: best[k].axis, at: best[k].at }); });
      a.next = ET.util.clone(a.base); if (dx || dy) ET.moveRooms(a.next, it.room.id, dx, dy); shown(a, null);
      say('<b>' + ui.esc(roomName(it.room)) + '</b><small>' + ([dx ? metres(Math.abs(dx)) + (dx > 0 ? ' jobbra' : ' balra') : '', dy ? metres(Math.abs(dy)) + (dy > 0 ? ' le' : ' fel') : ''].filter(Boolean).join(', ') || 'húzd a helyére') + '</small>');
    },
    wall: function (a, p) {
      var w = a.wall, s = a.sides.filter(function (x) { return x.id === w; })[0], k = s.axis === 'x' ? 'y' : 'x', d = p[k] - a.from[k], near = {}; ET.contactsOf(a.lay, w).forEach(function (c) { near[c.b.item.room.id] = true; }); near[a.item.room.id] = true; // a vele mozduló szomszéd nem lehet cél
      var hit = snapOn && Math.abs(d) >= ET.DRAW_GRID && ET.snapEdge(a.sides.filter(function (x) { return !near[x.item.room.id]; }), s.axis, s.at + d, { out: s.out, lo: s.lo, hi: s.hi, thick: a.thick, tol: a.tol }); if (hit) a.ink.guides.push({ axis: s.axis, at: hit.at });
      a.next = ET.util.clone(a.base); var got = ET.moveWall(a.next, a.item.room.id, w, (hit ? hit.at - s.at : roundTo(d, 0)) * s.out); if (got === null) { a.next = a.last || ET.util.clone(a.base); } a.last = a.next;
      var it = shown(a, w); if (a.grip) knobOn(a, a.ink.band, p); var r = it.room, i = wallNo(r, w) - 1, n = r.walls.length, l = r.walls, ns = [(i + n - 1) % n, (i + 1) % n].sort(function (x, y) { return x - y; });
      say(ET.isRect(r) ? '<b>' + num(l[0].len) + ' × ' + metres(l[1].len) + '</b>' + areaText(it.shape.area) : ns.map(function (j) { return '<span>' + (j + 1) + '. fal <b>' + metres(l[j].len) + '</b></span>'; }).join(' '));
    },
    zone: HZ.step, zonemove: HZ.move, width: stepWidth, circ: function (a, p, x, y) { brushOf().step(a, x, y); }
  };
  // A mozgatott szobák az új helyükön; w: a tolt fal, a két szomszédja mérete is látszik. A megfogott szobát adja vissza
  function shown(a, w) {
    var lay = bareLayout(a.next), me = null; lay.rooms.forEach(function (it) {
      var was = a.lay.rooms.filter(function (o) { return o.room.id === it.room.id; })[0], own = it.room.id === a.item.room.id; if (own) me = it;
      if (own || was.x !== it.x || was.y !== it.y) a.ink.outs.push({ pts: outline(it) }); if (!own || !w) return;
      var W = it.shape.walls, i = wallNo(it.room, w) - 1; a.ink.dims = [W[(i + W.length - 1) % W.length], W[(i + 1) % W.length]].map(function (x) { return wallDim(it, x); }); var q = wallDim(it, W[i]); a.ink.band = { a: q.a, b: q.b };
    }); roomPipes(a, lay); return me;
  }
  function hint(text) { ui.toast(text, 4000); }

  // ---- Válaszfal: a szobán belül húzott fal kettéosztja (js/home-split.js) ----
  /* A Falak eszköznél a szoba falánál kezdett és befelé húzott fal válaszfal; ha a vége is falhoz ér, a szoba magától kettéválik. Egy mozdulattal, faltól falig is
     húzható. Szoba eszközzel és zárt körvonallal a szobán belül rajzolt alak ugyanígy leválik.
     pen[0]: { x, y, cuts: a falak, ahonnan indulhat (ET.cutStarts), inner: a szobán belül kezdték, room: ezt a szobát osztja, ha már válaszfal }
     act.cut: { res: az ET.splitRoom eredménye, home: a lakás utána, id: a szoba }, ha a mostani mozdulat végén szétválna */
  function cutReach(a) { return (snapOn ? 14 : 6) / camOf(a.svg, sizeOf(a.svg)).k; } // ennyiről ér a falhoz
  function boxPts(x0, y0, x1, y1) { return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]; }
  function roomIn(a, p) { return a.lay.rooms.filter(function (it) { return it.shape.area !== null && ET.insideRoom(it.shape, p.x - it.x, p.y - it.y); })[0] || null; }
  // Egy érték a k tengelyen: a közeli falsíkhoz igazodva, különben a base-től számolt rácson
  function lineUp(a, k, v, base) {
    var best = null; if (snapOn) a.sides.forEach(function (s) { if (s.axis === k) return; [s.at, s.at + s.out * a.thick].forEach(function (at) { var d = Math.abs(at - v); if (d <= a.tol && (!best || d < best.d)) best = { d: d, at: at }; }); });
    if (best) { a.ink.guides.push({ axis: k === 'x' ? 'y' : 'x', at: best.at }); return best.at; } return roundTo(v, base);
  }
  // Az első sarok a szobán belül, a falánál: a szoba falsíkján. null: nem ilyen helyen van
  function cutCorner(a, p) {
    var it = roomIn(a, p), s = it && ET.cutStarts(a.lay, p, cutReach(a)).filter(function (x) { return x.room === it.room.id; }), q, k; if (!it) return null; if (!s.length) return { x: lineUp(a, 'x', p.x, it.x), y: lineUp(a, 'y', p.y, it.y), inner: it.room.id, cuts: [] };
    k = s[0].axis; q = { x: s[0].x, y: s[0].y, inner: it.room.id, cuts: s }; q[k] = Math.min(Math.max(lineUp(a, k, q[k], s[0].lo), s[0].lo), s[0].hi); return q;
  }
  function tryCut(a, id, cut) {
    var key = JSON.stringify([id, cut]); if (!a.tried || a.tried.key !== key) { var home = ET.util.clone(a.base); a.tried = { key: key, id: id, home: home, res: ET.splitRoom(home, id, cut, a.thick) }; } a.cut = a.tried;
    var r = a.cut.res; if (r.ok) { a.ink.outs = [{ pts: r.plan.parts[0].pts }]; a.ink.bands = r.plan.bands; } else if (cut.region) a.ink.outs = [{ pts: cut.region, bad: true }]; return r;
  }
  // A rajzolt alak, ha egy szobában van; hamis: önálló szoba lesz
  function carve(a, pts) { var id = ET.regionRoom(a.lay, pts); if (id) tryCut(a, id, { region: pts }); return !!id; }
  function sayCut(a, head) { var r = a.cut.res; if (!r.ok) { say(ui.esc(r.text), true); return; } say(head + '<small>' + r.plan.parts.map(function (p) { return sqm(p.area); }).join(' + ') + '</small>'); }
  function stepCarve(a, id, X, Y) {
    var it = a.lay.rooms.filter(function (x) { return x.room.id === id; })[0], b = around(slabs(it.shape)), f = a.from, h = a.tol; a.tol = cutReach(a);
    function at(k, r, lo, hi) { var u = f[k] <= (r.lo + r.hi) / 2 ? [r.lo, r.hi] : [r.hi, r.lo], v = Math.min(Math.max(lineUp(a, k, u[0], lo), lo), hi), w = Math.min(Math.max(lineUp(a, k, u[1], v), lo), hi); return [Math.min(v, w), Math.max(v, w)]; }
    var x = at('x', X, it.x + b.x0, it.x + b.x1), y = at('y', Y, it.y + b.y0, it.y + b.y1), P = boxPts(x[0], y[0], x[1], y[1]); a.tol = h; a.box = { x: x[0], y: y[0], w: x[1] - x[0], h: y[1] - y[0] }; if (!a.box.w || !a.box.h) return;
    a.ink.dims = [{ a: P[0], b: P[1], text: num(a.box.w), n: { x: 0, y: -1 } }, { a: P[0], b: P[3], text: num(a.box.h), n: { x: -1, y: 0 } }]; tryCut(a, id, { region: P }); sayCut(a, '<b>' + num(a.box.w) + ' × ' + metres(a.box.h) + '</b>');
  }
  // A Falak eszköz egy lépése, ha válaszfal készül; hamis: szoba körvonala
  function stepCut(a, p) {
    var base = pen, n = pen.length, near = cutReach(a), first, last, room, starts, s, flat, k, u, dir, ray, to, pts, own;
    if (!n) { if (!a.far) return false; first = cutCorner(a, a.from); base = [first || { x: a.from.x, y: a.from.y, cuts: ET.cutStarts(a.lay, a.from, near) }]; }
    first = base[0]; last = base[base.length - 1]; room = first.room;
    if (!room) { // a falról befelé indul-e
      starts = (base.length === 1 && first.cuts || []).concat(ET.cutStarts(a.lay, last, 1)); s = starts.filter(function (x) { var i = x.axis === 'x' ? 'y' : 'x', go = (p[i] - x[i]) * x.dir; return go >= Math.max(n ? ET.DRAW_GRID : ET.DRAW_MIN, n ? 0 : near) && go >= Math.abs(p[x.axis] - last[x.axis]); })[0]; if (!s) return false;
      last = { x: s.x, y: s.y, room: room = s.room, cuts: [s] }; last[s.axis] = Math.min(Math.max(Math.round(first.inner || n ? base[base.length - 1][s.axis] : lineUp(a, s.axis, s[s.axis], s.lo)), s.lo), s.hi); base = [last];
    }
    if (!roomIn(a, last) || !a.lay.rooms.some(function (it) { return it.room.id === room; })) return false; // közben megváltozott a terv
    flat = Math.abs(p.x - last.x) >= Math.abs(p.y - last.y); k = flat ? 'x' : 'y'; u = flat ? 'y' : 'x'; dir = p[k] < last[k] ? -1 : 1; ray = ET.cutRay(a.lay, room, last, k, dir); to = { x: last.x, y: last.y };
    var hit = ray && (p[k] - ray.at) * dir >= 0 - near; own = snapOn && base.slice(0, -1).filter(function (z) { return Math.abs(z[k] - p[k]) <= a.tol && z[k] !== last[k]; })[0];
    to[k] = hit ? ray.at : own ? own[k] : lineUp(a, k, p[k], last[k]); if (!hit && own) a.ink.guides.push({ axis: u, at: own[k] }); pts = ET.addCorner(base, to); a.ink.cross = to; a.ink.path = a.ink.dots = base; a.ink.hits = [base[0]]; a.base0 = base;
    if (!pts) { a.ink.trial = { a: last, b: to }; if (Math.abs(to[k] - last[k]) < ET.DRAW_GRID) say('Húzd odébb a következő sarokig vagy a falig.'); else say('Ez a fal keresztezne egy másikat.', true); return true; }
    pts[0] = Object.assign({}, pts[0], { room: room, cuts: base[0].cuts }); a.ink.path = a.ink.dots = pts;
    if (hit) { a.ink.hits.push(to); a.ink.guides.push({ axis: u, at: ray.at }); tryCut(a, room, { line: pts.map(function (q) { return { x: q.x, y: q.y }; }) }); sayCut(a, '<b>Hozzáért: szétválik</b>'); return true; }
    a.next = pts; s = pts[pts.length - 2]; say('<b>' + metres(Math.abs(to.x - s.x) + Math.abs(to.y - s.y)) + '</b><small>válaszfal, húzd a falig</small>'); return true;
  }
  // A mozdulat végén: szétválasztás egy lépésben, utána a még névtelen szoba kis lapja; ha nem lehet, a terv marad, és megmondja, miért
  function doneCut(a) {
    var r = a.cut.res; if (!r.ok) { ui.toast(r.text, 7000); if (a.kind === 'walls' && !a.close && a.base0) pen = a.base0; paintTools(); repaint(); return null; }
    pen = []; commitHome(a.cut.home); var w = byId(rooms(ui.plan()), r.fresh).walls.filter(function (x) { return x.valasz; })[0]; return { kind: 'room', id: r.fresh, mini: true, tab: 'walls', split: w ? w.id : null };
  }
  /* A válaszfal módosítása a lapokról: fn(lakás) → { ok, text } vagy hamis. A csövek derékszögben maradnak */
  function splitEdit(id, fn) {
    var res = null; ui.commitOp(function (p) {
      var old = p.home, h = ET.util.clone(old), was, now; ET.pinHome(h); was = bareLayout(h); var ref = ET.util.clone(h); res = fn(h); if (!res || !res.ok) return { ok: false };
      now = bareLayout(h); if (h.pipes && h.pipes.length) ET.keepSquare(ref, was, h, now, ET.pipesMoved(h, was, now, id)); if (JSON.stringify(h) === JSON.stringify(old)) return { ok: false }; p.home = h; return { ok: true };
    }); if (res && !res.ok && res.text) ui.toast(res.text, 7000); ui.render(); return !!res && res.ok;
  }
  function splitThick(id, wall, mm) { return splitEdit(id, function (h) { return ET.setSplitThick(h, wall, mm); }); }
  /* Beírt falhossz: ha a fal egyik végén válaszfal áll, az tolódik, a ház külső fala nem. Igaz, ha így sikerült */
  function lengthBySplit(id, wall, mm) {
    var r = find(ui.plan(), id), i = r ? wallNo(r, wall) - 1 : -1, n = r ? r.walls.length : 0, w = r && r.walls[i], d; if (!w || w.len === null || mm === null || ET.roomShape(r).error) return false; d = mm - w.len; if (!d) return false;
    return [[(i + 1) % n, w.turn], [(i + n - 1) % n, r.walls[(i + n - 1) % n].turn]].some(function (e) {
      var x = r.walls[e[0]], go = e[1] === 'jobb' ? d : 0 - d; return !!x.valasz && splitEdit(id, function (h) { return ET.moveSplit(h, x.id, go) === go ? { ok: true } : { ok: false }; });
    });
  }
  // A válaszfal lapján: a vastagsága és a két szoba egyesítése
  function splitRows(p, s) {
    var list = ET.splitRooms(p.home, s.wall), c = ET.contactsOf(layout(p), s.wall)[0], key = c && 'room:op:gap:' + c.b.id; if (!c) return '';
    return thickRow(p, s, key, c.gap || null, 'gap', c.b.id) + list.map(function (r) { return '<button type="button" class="btn vf-join" data-act="opmerge" data-id="' + ui.esc(r.id) + '" data-key="act:opmerge:' + ui.esc(r.id) + '">' + ui.ic('trash', 'sm') + ' Válaszfal törlése' + (list.length > 1 ? ' – ' + ui.esc(label(p, r)) + ' felé' : ', egyesítés') + '</button>'; }).join('');
  }
  function thickRow(p, s, key, mm, act, wall) {
    var bad = s.bad && s.bad[key], list = mm ? [] : ET.knownThick(p.home).filter(Boolean).slice(0, 3);
    return row('Válaszfal vastagsága', box(s, 'Válaszfal vastagsága', key, mm, mm ? cm(mm).replace(' cm', '') : '', 'cm')) + (bad !== undefined ? '<p class="room-bad error" role="alert">Ezt a falvastagságot nem értem. Írd centiben, például 12.</p>' : '') +
      (list.length ? '<div class="offer"><span>Már megadtad:</span>' + list.map(function (v) { return '<button type="button" class="chip" data-act="' + act + '" data-wall="' + ui.esc(wall) + '" data-mm="' + v + '">' + cm(v) + '</button>'; }).join('') + '</div>' : '');
  }
  function mergeInto(s, to) {
    var res = null, names = [label(ui.plan(), find(ui.plan(), s.id)), label(ui.plan(), find(ui.plan(), to))], lost; leaveOpening(); if (!splitEdit(s.id, function (h) { return (res = ET.mergeRooms(h, s.wall, to)); })) return; ui.closeSheet();
    lost = [res.lost.openings.length ? res.lost.openings.length + ' nyílás' : '', ET.fittingSum(res.lost.fittings), res.lost.pipes.length ? res.lost.pipes.length + ' cső' : ''].filter(Boolean).join(', ');
    ui.toast('Egyesítve: ' + names.join(' és ') + (lost ? '. A válaszfallal együtt törölve: ' + lost : '') + '. Visszavonható.', 6000);
  }
  function addRoom(a, data) { var r = ET.newRoom(data); ET.takeHeights(a.base.rooms, [r]); a.base.rooms.push(r); commitHome(a.base); return { kind: 'room', id: r.id, mini: true, tab: 'walls' }; }
  function moved2(a) { var s = ui.sheet(); if (a.grip && s && s.bad) Object.keys(s.bad).forEach(function (k) { if (k !== 'room:height') delete s.bad[k]; }); if (a.next && JSON.stringify(a.next) !== JSON.stringify(a.base)) commitHome(a.next); return null; }
  var DONE = {
    room: function (a) {
      if (!a.box || a.box.w < ET.DRAW_MIN || a.box.h < ET.DRAW_MIN) { hint('Tedd az ujjad a szoba egyik sarkára, és húzd a szemközti sarokig.'); return null; } if (a.cut) { tool = 'room'; return doneCut(a); }
      tool = 'room'; return addRoom(a, { walls: ET.rectWalls(a.box.w, a.box.h), at: { x: a.box.x, y: a.box.y, rot: 0 } });
    },
    walls: function (a) { tool = 'walls'; if (a.cut) return doneCut(a); if (a.close) { pen = []; return addRoom(a, a.close); } if (a.next) pen = a.next; paintTools(); repaint(); return null; },
    open: function (a) {
      var at = a.at; if (!at || !at.wall) return null; if (at.op) return openingSheet(at);
      var last = ET.lastSize(ui.plan().home, a.type), spot = a.set, tap; if (!spot && !ET.freeSpots(at.room, at.wall.id).some(function (s) { return a.u >= s.from && a.u <= s.to; })) return null;
      if (spot && spot.width < ET.DRAW_GRID) spot = null; tap = newOpeningAt(at.room, a.type, at.wall.id, a.u, spot); if (tap.tight) hint('Ezen a falon a legutóbbi, ' + metres(last.width) + ' széles nem fér el. Add meg a szélességét.');
      var o = tap.o; ui.commitOp(function (p) { find(p, at.room.id).openings.push(o); ET.keepSize(p.home, o); return { ok: true }; });
      var s = { kind: 'opening', id: at.room.id, op: o.id, mini: true, drawn: true }; if (o.width === null) s.tap = o.left; return s;
    },
    fit: placeFit, fitmove: dropFit, pipe: donePipe, pipemove: donePipeMove, move: moved2, wall: moved2, zone: HZ.done, zonemove: HZ.moved, width: doneWidth, circ: function (a) { return brushOf().done(a); }
  };
  /* Új nyílás a fal u pontjára koppintva a legutóbbi méretével, vagy spot: { left, width } a kihúzott helyére. → { o, tight: a legutóbbi szélesség itt nem fér el }; a terv érintetlen. A 3D is ezt használja */
  function newOpeningAt(room, type, wall, u, spot) {
    var last = ET.lastSize(ui.plan().home, type), tap, tight = false, o = ET.newOpening(room, { type: type, wall: wall, left: null, width: null, height: last ? last.height : null, sill: last ? last.sill : null }); if (type !== 'ablak') delete o.sill;
      if (ET.openingIssues(room, Object.assign({}, o, { left: 0 })).some(function (x) { return x.code === 'magas'; })) { o.height = null; if (o.sill) o.sill = null; }
      if (spot) { o.left = spot.left; o.width = spot.width; }
      else if (last && (o.width = last.width) && (tap = ET.slideOpening(room, o, Math.round((u - last.width / 2) / 10) * 10)) !== null) o.left = tap;
      else { tight = !!last; o.width = null; o.left = u; } return { o: o, tight: tight };
  }
  function closePen() {
    var r = ET.cornersRoom(pen); if (!r) return; var svg = planSVG(), a = newAct('walls', svg, 0, 0); a.ink = { outs: [], guides: [] }; act = null; tool = 'walls'; var s; if (carve(a, outline(bareLayout({ rooms: [ET.newRoom(r)] }).rooms[0]))) { a.close = r; s = doneCut(a); if (!s) return; } else { pen = []; s = addRoom(a, r); } ui.openSheet(s); ui.now(); reveal(s);
  }
  // Kijelölésnél HOLD_MS nyomva tartás után a szoba vagy a fala megfogható; a gyors mozdulat a rajzot tolja. Tollal (now) az első mozdulatra, a nyitott lap mellett is
  function waitGrab(svg, x, y, at, start, now) {
    function go() {
      dropWait(); if (!svg.isConnected) return; start(); if (!roomy()) freeCam(svg); newAct(at.wall ? 'wall' : 'move', svg, x, y); act.item = act.lay.rooms.filter(function (it) { return it.room.id === at.room.id; })[0]; act.wall = at.wall && at.wall.id;
      svg.classList.add('hd-on', 'hd-lift'); if (navigator.vibrate && !now) { try { navigator.vibrate(15); } catch (er) { /* nem kritikus */ } } stepDraw(x, y);
    }
    grabWait = { x: x, y: y, timer: now ? null : setTimeout(go, HOLD_MS), go: now ? go : null };
  }
  // Szerelvénynél: ujjal nyomva tartás után, egérrel és tollal (now) az első mozdulatra. A nyitott lapja mellett is húzható
  function waitFit(svg, x, y, hit, now) {
    function go() {
      dropWait(); if (!svg.isConnected) return; if (!roomy()) freeCam(svg); newAct('fitmove', svg, x, y); var S = sizeOf(svg); act.fit = hit.q.f; act.dx = x - S.left - hit.x; act.dy = y - S.top - hit.y;
      sheetAway(true); svg.classList.add('hd-on', 'hf-on'); svg.querySelectorAll(matesOf(act).concat(hit.q.f.id).map(function (id) { return '.labels [data-ft="' + CSS.escape(id) + '"]'; }).join(', ') + ', .labels .hf-ring').forEach(function (g) { g.classList.add('hf-gone'); }); if (navigator.vibrate && !now) { try { navigator.vibrate(15); } catch (er) { /* nem kritikus */ } } stepDraw(x, y);
    }
    grabWait = { x: x, y: y, timer: now ? null : setTimeout(go, HOLD_MS), go: now ? go : null };
  }
  // A megjelölt hely (js/home-zone.js) az ujj alatt; a fal síkján a fal előbbre való (at: a pick eredménye)
  function zoneAt(svg, x, y, at) { if (!isHome(svg) || at && at.wall && at.d <= SLOP) return null; return HZ.at(layout(ui.plan()), pointAt(svg, sizeOf(svg), x, y)); }
  // Ugyanúgy fogható meg, mint a szerelvény; now: az első mozdulatra
  function waitZone(svg, x, y, q, now, start) {
    function go() {
      dropWait(); if (!svg.isConnected) return; if (start) start(); if (!roomy()) freeCam(svg); newAct('zonemove', svg, x, y); act.zone = q; sheetAway(true); svg.classList.add('hd-on');
      svg.querySelectorAll('.geo [data-zone="' + CSS.escape(q.z.id) + '"]').forEach(function (g) { g.classList.add('hf-gone'); }); if (navigator.vibrate && !now) { try { navigator.vibrate(15); } catch (er) { /* nem kritikus */ } } stepDraw(x, y);
    }
    grabWait = { x: x, y: y, timer: now ? null : setTimeout(go, HOLD_MS), go: now ? go : null };
  }
  /* Mit fog meg az ujj, a toll vagy az egér a képernyőnek ezen a pontján: { grip | fit | pipe | op | wall | room } közül egy, vagy null. A megfogás és a
     lebegéskor látszó kiemelés is ez alapján dönt. tip: toll; az a nyitott lap mellett is megfogja a szobát és a falat */
  function grabAt(svg, x, y, tip, wide) {
    if (mode() !== 'select') return takeAt(svg, x, y, wide); var g = pickGrip(svg, x, y), at = pick(svg, x, y), hit = fitHit(svg, x, y, at), h; if (g && !(hit && hit.d < g.d)) return { grip: g };
    if (hit) return { fit: hit }; if ((h = pipeGrab(svg, x, y, at))) return { pipe: h };
    if (at && at.op) return { op: at }; if ((h = zoneAt(svg, x, y, at))) return { zone: h }; if (!at || !at.item || roomy() && !tip || at.item.shape.area === null && at.wall) return null; return at.wall ? { wall: at } : { room: at };
  }

  /* Ugyanez rajzoló eszköznél: a meglévő szerelvény, ajtó, ablak; Cső eszköznél a cső, amíg nincs megkezdve egy új. Különben null: ott az eszköz rajzol.
     Szűkebb a tűrés (ujjnál wide), hogy a meglévő mellé is le lehessen tenni. A pontosan eltalált elem az első, utána a legközelebbi. A nyílásnak a Villany
     eszközeinél ujjal is csak a szűk sávja számít, különben alá vagy mellé nem kerülhetne dugalj */
  function takeAt(svg, x, y, wide) {
    var m = mode(), S = sizeOf(svg), px = x - S.left, py = y - S.top, near = wide ? FINGER : TIP, best = null, op, h; if (!isHome(svg) || /^(walls|kor|par|vezetek)$/.test(m)) return null;
    if (m === 'zona') { h = zoneAt(svg, x, y, null); return h && { zone: h }; }
    if (m === 'cso') { if (laid && !idle()) return null; h = pipeUnder(svg, x, y, null, pickFit(svg, x, y)); return h && (h.pt || h.d <= FINGER) ? { pipe: h } : null; }
    fitSpots(sceneAt(svg), camOf(svg, S), S).forEach(function (r) {
      var out = Math.hypot(Math.max(0, r.b[0] - px, px - r.b[2]), Math.max(0, r.b[1] - py, py - r.b[3])), d = Math.hypot(px - r.cx, py - r.cy);
      if (out && (wide ? d : out) > near || best && (out > best.out || out === best.out && d >= best.d)) return; r.out = out; r.d = d; best = r;
    });
    op = openingAt(svg, x, y, group === 'villany' ? TIP : near); return op && !(best && best.out <= op.out) ? { op: op } : best ? { fit: best } : null;
  }
  // A nyílás, amelynek a rajza legfeljebb near képpontra van; out: milyen messze
  function openingAt(svg, x, y, near) {
    var at = pick(svg, x, y), o = at && at.op, k, it, side, u, deep; if (!o) return null; k = camOf(svg, sizeOf(svg)).k;
    it = sceneAt(svg).walls.items.filter(function (i) { return i.room === at.room || i.room.id === at.room.id; })[0]; side = it && it.sides.filter(function (q) { return q.id === at.wall.id; })[0];
    if (at.inside) deep = 0; else { u = side ? side.start + side.step * (o.left + (o.width || 0) / 2) : 0; deep = side ? sceneAt(svg).walls.depth(side, u, u + 1) : THIN; }
    at.out = Math.hypot(Math.max(0, at.d - deep * k), Math.max(0, o.left - at.along, at.along - o.left - (o.width || 0)) * k); return at.out <= near ? at : null;
  }
  /* Rajzoló eszköznél a megfogott elem: az első mozdulatra húz, ujjal is; koppintva (caught) a kis lapja nyílik, az eszköz bekapcsolva marad */
  var TIP = 8, caught = null;
  // Amit a toll használata után, rajzoló eszköznél az ujj koppintva megnyit: csak meglévő elem, új nem kerül le. Félkész falnál, csőnél semmi
  function touchable(svg, x, y) {
    if (tapsOnly(mode()) || pen.length || laid && laid.back.length) return null; var hit;
    if (!/^(walls|cso)$/.test(mode())) return takeAt(svg, x, y, true);
    hit = pickFit(svg, x, y); if (hit) return { fit: hit }; if (mode() === 'cso' && (!laid || idle()) && (hit = pipeUnder(svg, x, y, null, null))) return { pipe: hit }; hit = openingAt(svg, x, y, TIP); return hit && { op: hit };
  }
  function take(svg, x, y, q) {
    var f = document.activeElement; if (f && document.getElementById('sheet').contains(f)) f.blur(); // az éppen írt érték előtte elmentődik
    caught = q; if (q.zone) waitZone(svg, x, y, q.zone, true); else if (q.fit) waitFit(svg, x, y, q.fit, true); else if (q.pipe) waitPipe(svg, x, y, q.pipe, true); else { held = hold(svg, x, y, q.op); held.now = true; }
  }
  function openCaught(svg, x, y) {
    var q = caught, s; caught = null; if (!q || !svg) return;
    leaveOpening(); s = q.zone ? HZ.sheet(q.zone.z.id) : q.fit ? { kind: 'fitting', id: q.fit.q.f.room, ft: q.fit.q.f.id, mini: true } : q.pipe ? pipeSheet(q.pipe) : openingSheet(q.op); ui.openSheet(s); ui.now(); reveal(s);
  }
  function openingSheet(at) { return { kind: 'opening', id: at.room.id, op: at.op.id, mini: true, drawn: true }; }
  // Rajzoló eszköznél a húzott elem lesz a kijelölt, ha épp egy másiknak a kis lapja van nyitva
  function follow(s) { var now = ui.sheet(); return mode() !== 'select' && now && now.mini && (now.kind !== s.kind || now.ft !== s.ft || now.op !== s.op || now.pipe !== s.pipe) ? s : null; }
  // Húzás közben a kis lap nem takarhatja a célt; a stopDraw és a drop hozza vissza
  function sheetAway(on) { document.getElementById('sheet').classList.toggle('hd-away', on && mode() !== 'select'); }

  // ---- Megfogható pontok ----
  /* A kiválasztott szoba minden falán egy, a nyílás két végén egy-egy pont, csak Kijelölésnél; tartás nélkül, azonnal húzhatók.
     [{ x, y: a képernyőn a rajz sarkától, room, flat, wall: ezt a falat tolja, vagy op, end: 'bal' | 'jobb', px, py: a nyílás valódi vége }] */
  var GRIP_GAP = 2 * FINGER;
  function gripSpots(sc, c, S, all) {
    var on = sc.on, it = on.grip && mode() === 'select' && sc.items.filter(function (i) { return i.room.id === on.rooms[0]; })[0], o, w, u, v, far, fits; if (!it || on.kept && !all) return []; // a lap bezárása után csak a kis menü marad
    function px(w, mm) { return { x: (it.x + w.from.x + w.dir.x * mm - c.x) * c.k + S.w / 2, y: (it.y + w.from.y + w.dir.y * mm - c.y) * c.k + S.h / 2 }; }
    if (on.grip === 'op') {
      o = byId(it.room.openings, on.op); w = o && byId(it.shape.walls, o.wall); if (!w || o.left === null || !o.width) return [];
      u = px(w, Math.min(o.left, w.len)); v = px(w, Math.min(o.left + o.width, w.len + 250)); far = Math.max(0, (GRIP_GAP - Math.hypot(v.x - u.x, v.y - u.y)) / 2); // a keskeny nyílás pontjai kijjebb kerülnek
      return [['bal', u, -far], ['jobb', v, far]].map(function (e) { return { x: e[1].x + w.dir.x * e[2], y: e[1].y + w.dir.y * e[2], px: e[1].x, py: e[1].y, room: it.room.id, flat: !!w.dir.x, op: o.id, end: e[0], wallIn: { item: it, id: w.id } }; });
    }
    if (it.shape.area === null) return []; fits = fitSpots(sc, c, S);
    var walls = it.shape.walls.filter(function (w) { return on.grip === 'room' || w.id === on.wall; }), spots = ET.spreadGrips(walls.map(function (w) {
      var m = px(w, w.len / 2), busy = it.room.openings.filter(function (o) { return o.wall === w.id && o.left !== null; }).map(function (o) { return [(o.left - w.len / 2) * c.k, (o.left + (o.width || 0) - w.len / 2) * c.k]; });
      fits.forEach(function (r) { if (r.q.p.wall && r.q.f.wall === w.id) busy.push([(r.q.f.at - w.len / 2) * c.k - 9, (r.q.f.at - w.len / 2) * c.k + 9]); });
      return { x: m.x, y: m.y, dir: w.dir, out: { x: 0 - w.inside.x, y: 0 - w.inside.y }, half: w.len * c.k / 2, busy: busy };
    }), GRIP_GAP);
    return walls.map(function (w, i) { return { x: spots[i].x, y: spots[i].y, room: it.room.id, flat: !!w.dir.x, wall: w.id }; });
  }
  // Az ujj alatti pont: a legközelebbi, ha a 44 képpontos területén belül van; { …, i, d } vagy null
  function pickGrip(svg, x, y) {
    if (!isHome(svg)) return null; var S = sizeOf(svg), best = null; gripSpots(sceneAt(svg), camOf(svg, S), S).forEach(function (g, i) {
      var dx = x - S.left - g.x, dy = y - S.top - g.y, d = Math.hypot(dx, dy); if (Math.max(Math.abs(dx), Math.abs(dy)) <= FINGER && (!best || d < best.d)) { g.i = i; g.d = d; best = g; }
    }); return best;
  }
  function knobSVG(x, y, flat, end) { return end ? '<circle class="knob" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="8"/>' : '<rect class="knob" x="' + (x - (flat ? 14 : 8)).toFixed(1) + '" y="' + (y - (flat ? 8 : 14)).toFixed(1) + '" width="' + (flat ? 28 : 16) + '" height="' + (flat ? 16 : 28) + '" rx="8"/>'; }
  // A láthatatlan négyzet hd-pen osztálya miatt a rajz a lenyomás alatt nem cserélődik ki (js/app.js), így egy közben mentett mező miatt sem vész el az érintés
  function drawGrips(svg, c, S) {
    heat(svg, null); svg.querySelector('.hd-grips').innerHTML = gripSpots(sceneAt(svg), c, S).map(function (g) {
      return '<g class="hd-grip" data-grip="' + ui.esc(g.wall || g.end) + '">' + (g.end && Math.hypot(g.x - g.px, g.y - g.py) > 1 ? '<path class="lead" d="M' + g.x.toFixed(1) + ' ' + g.y.toFixed(1) + 'L' + g.px.toFixed(1) + ' ' + g.py.toFixed(1) + '"/>' : '') +
        '<rect class="hd-pen' + (g.flat === !!g.end ? ' ew' : '') + '" x="' + (g.x - FINGER).toFixed(1) + '" y="' + (g.y - FINGER).toFixed(1) + '" width="' + 2 * FINGER + '" height="' + 2 * FINGER + '"/>' + knobSVG(g.x, g.y, g.flat, g.end) + '</g>';
    }).join('');
  }
  // Az első mozdulatra húz, ujjal is. Az éppen írt mező értéke előtte elmentődik; a nyitott lap mellett a nézet a húzás után is marad
  function waitGrip(svg, x, y, g) {
    var f = document.activeElement; if (f && document.getElementById('sheet').contains(f)) f.blur();
    grabWait = { x: x, y: y, timer: null, go: function () {
      dropWait(); if (!svg.isConnected) return; var S = sizeOf(svg), c = camOf(svg, S); if (!roomy()) freeCam(svg); else near = { id: ui.plan().id, key: onKey(), k: c.k, x: c.x, y: c.y };
      newAct(g.wall ? 'wall' : 'width', svg, x, y); act.grip = g; act.item = act.lay.rooms.filter(function (it) { return it.room.id === g.room; })[0]; act.wall = g.wall; if (!act.item || g.end && !startWidth(act)) { stopDraw(); return; }
      svg.classList.add('hd-on'); if (g.wall) svg.classList.add('hd-lift'); stepDraw(x, y);
    } };
  }
  function startWidth(a) {
    var o = a.op = byId(a.item.room.openings, a.grip.op), w = o && byId(a.item.shape.walls, o.wall); if (!w || o.left === null || !o.width) return false; a.side = w; a.twin = ET.twinOf(a.base, o.id);
    a.off = alongOf(a, a.from) - (a.grip.end === 'bal' ? o.left : o.left + o.width); a.got = { left: o.left, width: o.width, tleft: a.twin ? a.twin.opening.left : null };
    var d = a.lay.doors.filter(function (x) { return x.joined && (x.a.opening.id === o.id || x.b.opening.id === o.id); })[0], q = ET.homeWalls(a.lay, a.base.links || []), s = q.items.filter(function (i) { return i.room === a.item.room; })[0].sides.filter(function (x) { return x.w === w; })[0], m = s.start + s.step * (o.left + o.width / 2);
    a.deep = d ? d.thick || 0 : q.depth(s, m, m + 1);
    [o.id].concat(a.twin ? a.twin.opening.id : []).forEach(function (id) { a.svg.querySelectorAll('.geo [data-op="' + CSS.escape(id) + '"], .hp-warn[data-op="' + CSS.escape(id) + '"]').forEach(function (g) { g.classList.add('hf-gone'); }); }); return true;
  }
  function alongOf(a, p) { return (p.x - a.item.x - a.side.from.x) * a.side.dir.x + (p.y - a.item.y - a.side.from.y) * a.side.dir.y; }
  function stepWidth(a, p) {
    var it = a.item, w = a.side, got = ET.sizeOpening(it.room, a.op, a.grip.end, alongOf(a, p) - a.off, a.twin, { grid: snapOn ? ET.DRAW_GRID : 10, tol: snapOn ? a.tol : 0 }), o; a.none = !got; if (got) a.got = got;
    function on(mm) { return { x: it.x + w.from.x + w.dir.x * mm, y: it.y + w.from.y + w.dir.y * mm }; }
    o = Object.assign({}, a.op, { left: a.got.left, width: a.got.width }); a.ink.op = { room: it.room, wall: w, o: o, x: it.x, y: it.y, deep: a.deep }; a.ink.knob = on(a.grip.end === 'bal' ? o.left : o.left + o.width); a.ink.knob.end = true;
    a.ink.dims = [{ a: on(o.left), b: on(o.left + o.width), text: num(o.width), n: w.inside, min: 1 }];
    if (a.none) say('Itt a nyílás nem fér el. Előbb húzd arrébb.', true); else say('<b>' + metres(o.width) + '</b><small>bal saroktól ' + metres(o.left) + ', jobb saroktól ' + metres(Math.max(0, w.len - o.left - o.width)) + '</small>');
  }
  function doneWidth(a) {
    var g = a.got, s = ui.sheet(); if (a.none || g.left === a.op.left && g.width === a.op.width) return null;
    if (s && s.op === a.op.id) { ['left', 'width', 'tleft'].forEach(function (k) { [s.bad, s.why].forEach(function (m) { if (m) delete m['room:op:' + k]; }); if (s.wait) delete s.wait[k]; }); delete s.tap; }
    change(a.item.room.id, function (r, p) {
      var o = byId(r.openings, a.op.id), t = o && ET.twinOf(p.home, o.id); if (!o) return false; ET.setShared(p.home, o.id, 'width', g.width); o.left = g.left; if (t && g.tleft !== null) t.opening.left = g.tleft; if (s && s.drawn) ET.keepSize(p.home, o);
    }); return null;
  }
  // A tolt falon a pont az ujj mellett marad
  function knobOn(a, b, p) { var k = a.grip.flat ? 'x' : 'y', q = { x: b.a.x, y: b.a.y, flat: a.grip.flat }; q[k] = Math.min(Math.max(p[k], Math.min(b.a[k], b.b[k])), Math.max(b.a[k], b.b[k])); a.ink.knob = q; }
  // Ahol az eszközsáv a lap miatt nem látszik, ott a méret a rajz tetején, az ujj közelében az alján
  function tipOf(a, y) {
    var el = document.querySelector('#app .hd-say'), host = a.svg.parentNode, S = sizeOf(a.svg); if (el && el.getClientRects().length) return;
    if (!a.tip) { a.tip = document.createElement('div'); a.tip.className = 'plan-tip'; host.appendChild(a.tip); } a.tip.innerHTML = a.say;
    a.tip.style.top = S.top - host.getBoundingClientRect().top - host.clientTop + (y < S.top + 80 ? S.h - a.tip.offsetHeight - 8 : 8) + 'px';
  }

  // ---- Kiemelés lebegéskor ----
  /* A lebegő toll és a gomb nélkül mozgó egér alatt az látszik kiemelve, amit a lenyomás megfogna (grabAt), vagy a méretszám, amelyik koppintásra átírható (numAt). Csak a saját rétege változik, a rajz és a terv nem. */
  var hotNow = '';
  function heat(svg, q) {
    var S, P, html = '', key = '', k, o, w, g = svg.querySelector('.hd-hot'); if (!g) return;
    function seg(a, b, cls) { return '<path class="' + cls + '" d="M' + P.X(a.x) + ' ' + P.Y(a.y) + 'L' + P.X(b.x) + ' ' + P.Y(b.y) + '"/>'; }
    function onWall(at, mm) { return { x: at.item.x + at.wall.from.x + at.wall.dir.x * mm, y: at.item.y + at.wall.from.y + at.wall.dir.y * mm }; }
    if (q) {
      S = sizeOf(svg); P = screenOf(camOf(svg, S), S);
      if (q.num) html = '<rect x="' + (q.num.b[0] - 3).toFixed(1) + '" y="' + (q.num.b[1] - 3).toFixed(1) + '" width="' + (q.num.b[2] - q.num.b[0] + 6).toFixed(1) + '" height="' + (q.num.b[3] - q.num.b[1] + 6).toFixed(1) + '" rx="6"/>';
      else if (q.grip) key = 'grip:' + (q.grip.wall || q.grip.end);
      else if (q.fit) html = '<circle cx="' + q.fit.cx.toFixed(1) + '" cy="' + q.fit.cy.toFixed(1) + '" r="' + (17 * q.fit.z).toFixed(1) + '"/>';
      else if (q.pipe) { k = q.pipe; o = k.pt && sceneAt(svg).pipes.filter(function (x) { return x.c.id === k.pipe; })[0].shape.pts.filter(function (x) { return x.id === k.pt; })[0]; html = o ? '<circle cx="' + P.X(o.x) + '" cy="' + P.Y(o.y) + '" r="13"/>' : seg(k.seg.from, k.seg.to, 'thick'); }
      else if (q.op) { o = q.op.op; html = seg(onWall(q.op, o.left), onWall(q.op, o.left + (o.width || 1)), 'thick'); }
      else if (q.wall) { w = q.wall.wall; html = seg(onWall(q.wall, 0), onWall(q.wall, w.len), 'thick'); }
      else if (q.zone) { o = q.zone.box; html = '<path class="area" d="M' + P.X(o.x0) + ' ' + P.Y(o.y0) + 'H' + P.X(o.x1) + 'V' + P.Y(o.y1) + 'H' + P.X(o.x0) + 'Z"/>'; }
      else html = '<path class="area" d="M' + outline(q.room.item).map(function (p) { return P.X(p.x) + ' ' + P.Y(p.y); }).join('L') + 'Z"/>';
      key = key || html;
    }
    if (key === hotNow) return; hotNow = key; g.innerHTML = html;
    svg.querySelectorAll('.hd-grip').forEach(function (x) { x.classList.toggle('hot', !!q && !!q.grip && x.getAttribute('data-grip') === (q.grip.wall || q.grip.end)); });
  }
  function dropWait() { if (grabWait) clearTimeout(grabWait.timer); grabWait = null; }

  // ---- A rajz fölötti réteg ----
  function drawGrid(svg, c, S) {
    var g = svg.querySelector('.hd-grid'); if (!g) return; if (/^(select|kor|par)$/.test(mode()) && sceneAt(svg).items.length) { g.innerHTML = ''; return; }
    var B = svg.getBoundingClientRect(), fine = [50, 100, 500, 1000, 5000].filter(function (s) { return s * c.k >= 9; })[0] || 5000, big = fine < 1000 ? 1000 : fine * 5;
    function lines(step, skip) {
      var d = '', i, x0 = c.x - S.w / 2 / c.k, y0 = c.y - S.h / 2 / c.k; for (i = Math.ceil(x0 / step) * step; (i - x0) * c.k <= B.width; i += step) if (!skip || i % skip) d += 'M' + ((i - x0) * c.k).toFixed(1) + ' 0V' + B.height;
      for (i = Math.ceil(y0 / step) * step; (i - y0) * c.k <= B.height; i += step) if (!skip || i % skip) d += 'M0 ' + ((i - y0) * c.k).toFixed(1) + 'H' + B.width; return d;
    }
    g.innerHTML = '<path d="' + lines(fine, big) + '"/><path class="big" d="' + lines(big) + '"/>';
  }
  function drawInk(svg, c, S) {
    var g = svg.querySelector('.hd-ink'); if (!g) return; S = S || sizeOf(svg); c = c || camOf(svg, S); var walls = mode() === 'walls', k = act && act.ink || ghost && ghost.ink || (walls && pen.length ? { path: pen, dots: pen, hits: pen[0].cuts && pen[0].cuts.length && (pen.length < 2 || pen[0].room) ? [pen[0]] : [], outs: [], dims: [], guides: [] } : mode() === 'cso' && laid ? laidInk() : null), html = '';
    svg.parentNode.classList.toggle('hd-busy', !!k); if (!k) { g.innerHTML = ''; return; }
    function X(mm) { return ((mm - c.x) * c.k + S.w / 2).toFixed(1); } function Y(mm) { return ((mm - c.y) * c.k + S.h / 2).toFixed(1); }
    function L(a, b, cls) { return '<line class="' + cls + '" x1="' + X(a.x) + '" y1="' + Y(a.y) + '" x2="' + X(b.x) + '" y2="' + Y(b.y) + '"/>'; }
    function across(axis, at, cls) { return axis === 'y' ? '<line class="' + cls + '" x1="' + X(at) + '" x2="' + X(at) + '" y1="0" y2="' + S.all + '"/>' : '<line class="' + cls + '" y1="' + Y(at) + '" y2="' + Y(at) + '" x1="0" x2="' + S.w + '"/>'; }
    if (k.cross) html += across('y', k.cross.x, 'aid') + across('x', k.cross.y, 'aid');
    k.outs.forEach(function (o) { html += '<path class="out' + (o.bad ? ' bad' : '') + '" d="M' + o.pts.map(function (p) { return X(p.x) + ' ' + Y(p.y); }).join('L') + 'Z"/>'; });
    if (k.bands && k.bands.length) html += '<path class="vf-band" d="' + k.bands.map(function (r) { return 'M' + X(r.x0) + ' ' + Y(r.y0) + 'H' + X(r.x1) + 'V' + Y(r.y1) + 'H' + X(r.x0) + 'Z'; }).join('') + '"/>';
    k.guides.forEach(function (q) { html += across(q.axis, q.at, 'snap'); });
    if (k.path && k.path.length > 1) html += '<path class="run" d="M' + k.path.map(function (p) { return X(p.x) + ' ' + Y(p.y); }).join('L') + '"/>';
    if (k.op) html += '<g class="hd-op" transform="translate(' + (S.w / 2 + (k.op.x - c.x) * c.k) + ' ' + (S.h / 2 + (k.op.y - c.y) * c.k) + ') scale(' + c.k + ')">' + openingSVG(k.op.room, k.op.wall, k.op.o, k.op.deep, true).geo + '</g>';
    if (k.pipes) { var on = sceneAt(svg).on; html += pipesSVG({ pipes: k.pipes, on: { pipe: on.pipe, pt: on.pt } }, c, S); }
    if (k.fits) html += fitSpots({ fits: k.fits }, c, S).map(function (r) { return fitSVG(r.q.f, r.x, r.y, r.q.p.n, r.z, r.off, (r.q.p.wall ? '' : 'hf-top ') + (r.q.bad ? 'bad' : ''), (HC.fitLook(r.q.f) || {}).style); }).join('');
    if (k.fit && k.fit.mates) fitSpots({ fits: k.fit.mates.concat(k.fit) }, c, S).forEach(function (r) { if (r.q === k.fit) k.fit.off = r.off; else html += fitSVG(r.q.f, r.x, r.y, r.q.p.n, r.z, r.off, 'hf-mate', (HC.fitLook(r.q.f) || {}).style); });
    if (k.fit) html += fitInk(k.fit, c, S); if (k.pipe) html += '<g' + HC.pipeAttr(act && act.grip && act.grip.pipe || null) + '>' + pipeInk(k.pipe, c, S) + '</g>'; if (k.hc) html += HC.ink(k.hc); if (k.wire) (sceneAt(svg).pipes || []).forEach(function (q) { if (k.wire[q.c.id]) flatSegs(q.shape).forEach(function (g) { html += L(g.from, g.to, 'hv-run'); }); });
    if (k.trial) html += L(k.trial.a, k.trial.b, 'trial'); if (k.band) html += L(k.band.a, k.band.b, 'band');
    (k.dots || []).forEach(function (p, i) { html += '<circle class="dot' + (walls && !i && pen.length > 2 ? ' first' : '') + '" cx="' + X(p.x) + '" cy="' + Y(p.y) + '" r="' + (walls && !i && pen.length > 2 ? 9 : 5) + '"/>'; });
    (k.hits || []).forEach(function (p) { html += '<circle class="vf-hit" cx="' + X(p.x) + '" cy="' + Y(p.y) + '" r="13"/>'; });
    if (k.knob) html += '<g class="hd-grip hot">' + knobSVG(Number(X(k.knob.x)), Number(Y(k.knob.y)), k.knob.flat, k.knob.end) + '</g>';
    // a félkész falak mérete is látszik
    var dims = k.dims.slice(); if (k.path) k.path.slice(0, -1).forEach(function (a, i) { var b = k.path[i + 1]; if (!dims.some(function (d) { return d.b === b; })) dims.push({ a: a, b: b, text: num(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)), n: a.y === b.y ? { x: 0, y: -1 } : { x: -1, y: 0 } }); });
    dims.forEach(function (d) {
      var x = (Number(X(d.a.x)) + Number(X(d.b.x))) / 2 + d.n.x * 14, y = (Number(Y(d.a.y)) + Number(Y(d.b.y))) / 2 + d.n.y * 14; if (Math.hypot(d.a.x - d.b.x, d.a.y - d.b.y) * c.k < (d.min || 26)) return;
      html += '<text class="size" transform="translate(' + Math.min(Math.max(x, 12), S.w - 12).toFixed(1) + ' ' + Math.min(Math.max(y, 12), S.all - 12).toFixed(1) + ')' + (d.n.x ? ' rotate(-90)' : '') + '">' + d.text + '</text>';
    });
    g.innerHTML = html;
  }

  // ---- A rajzolás utáni kis lap: csak ami a pontosításhoz kell ----
  // del: a törlés művelete; a letétel vagy koppintás után egy érintés, nem kell hozzá a teljes lap
  function miniHead(title, sub, del) {
    return '<div class="grab" aria-hidden="true"></div><div class="hs-top">' + title + '<span class="hs-sub">' + ui.esc(sub) + '</span><button type="button" class="hd-all" data-act="whole" data-key="act:whole">Minden adat</button>' + (del ? '<button type="button" class="icon-btn hd-del" data-act="' + del + '" data-key="act:' + del + '" aria-label="Törlés">' + ui.ic('trash') + '</button>' : '') + '<button type="button" class="icon-btn" data-act="close" aria-label="Bezárás">' + ui.ic('x') + '</button></div>';
  }
  function miniRoom(r, s) {
    var shape = ET.roomShape(r), w = r.walls, rect = ET.isRect(r), B = function (n, key, i, unit) { return box(s, n, key, w[i].len, w[i].len === null ? '' : num(w[i].len), unit); };
    return {
      head: miniHead('<h2 class="nameh"><label class="auto" data-v="' + ui.esc(r.name || 'Szoba neve') + '"><input data-key="room:name" aria-label="Szoba neve" placeholder="Szoba neve" autocomplete="off" size="1" value="' + ui.esc(r.name) + '"></label></h2>', shape.area ? sqm(shape.area) : ''),
      body: badText(s) + (rect ? '<div class="hr"><span class="hl"><b>Hossz × szélesség</b></span><span class="pair">' + B('Hossz', 'room:length', 0, '') + '<u>×</u>' + B('Szélesség', 'room:width', 1, 'm') + '</span></div>'
        : row('Falak', '<button type="button" class="hv pickv" data-act="whole"><b>' + w.length + ' fal mérete</b>' + ui.ic('right', 'sm') + '</button>')) + lengthF(s, 'Belmagasság', 'room:height', r.height) + sameRow(s) + miniSplit(r, s)
    };
  }
  // Válaszfal húzása után a vastagsága itt is megadható
  function miniSplit(r, s) {
    var w = s.split && byId(r.walls, s.split), c = w && w.valasz && ET.contactsOf(layout(ui.plan()), w.id)[0]; return c ? thickRow(ui.plan(), s, 'room:split:' + w.id, c.gap || null, 'splitgap', w.id) : '';
  }
  // A négy lehetséges nyitás kis képe, a falra a szobából nézve; a szoba alul van
  function swingPic(h, v) {
    var l = h === 'bal', x = l ? 5 : 19, e = l ? 19 : 5, up = v !== 'be';
    return '<svg class="i" viewBox="0 -4 24 32" aria-hidden="true"><path d="M0 12h5M19 12h5" stroke-width="3.4"/><path d="M' + x + ' 12V' + (up ? -2 : 26) + '"/><path class="soft" d="M' + x + ' ' + (up ? -2 : 26) + 'A14 14 0 0 ' + (l === up ? 1 : 0) + ' ' + e + ' 12"/></svg>';
  }
  var WAYS = [['bal', 'be'], ['jobb', 'be'], ['bal', 'ki'], ['jobb', 'ki']];
  function miniOpening(p, s, r, o) {
    var t = ET.twinOf(p.home, o.id), V = function (k) { return o[k] === undefined ? null : o[k]; }, B = function (n, k, unit) { return box(s, n, 'room:op:' + k, V(k), V(k) === null ? '' : num(o[k]), unit); };
    return {
      head: miniHead('<h2>' + openingName(o) + '</h2>', t ? roomName(r) + ' – ' + label(p, t.room) : roomName(r), 'opdel'),
      body: alerts(errorsOf(r, o)) + acrossHTML(p, o) + '<div class="hr"><span class="hl"><b>Szélesség × magasság</b></span><span class="pair">' + B('Szélesség', 'width', '') + '<u>×</u>' + B('Magasság', 'height', 'm') + '</span></div>' +
        lengthF(s, 'Bal saroktól' + (t ? ', ' + roomName(r) : ''), 'room:op:left', o.left, s.tap !== undefined ? { sub: 'a koppintásból, hozzávetőleges', warn: true } : {}) + whyText(s) + doubtText(r, o) + (o.type === 'ablak' ? row('Parapet', B('Parapet', 'sill', 'm')) : '') + sameRow(s) +
        (o.type === 'ajto' ? '<div class="hr hd-ways' + (o.hinge && o.swing ? '' : ' need') + '"><span class="hl"><b>Nyílás iránya</b><small>a szobából nézve</small></span><div role="group" aria-label="Nyílás iránya">' + WAYS.map(function (w) {
          return '<button type="button" data-act="opswing" data-h="' + w[0] + '" data-s="' + w[1] + '" data-key="act:way:' + w.join() + '" aria-pressed="' + (o.hinge === w[0] && o.swing === w[1]) + '" aria-label="' + (w[1] === 'be' ? 'Befelé' : 'Kifelé') + ' nyílik, pánt ' + w[0] + 'ra">' + swingPic(w[0], w[1]) + '</button>'; }).join('') + '</div></div>' : '') +
        (t && t.link.thick === null ? thickF(p, s, 'room:op:thick', null, 'opthick') : '')
    };
  }
  // A túloldali szoba, ha az ajtó mindkettő falára ráfér: egy koppintás az összekötés
  function acrossHTML(p, o) {
    var a = ET.acrossOf(p.home, o.id); if (!a) return ''; return '<div class="hd-offer"><span>A túloldalon: <b>' + ui.esc(label(p, a.room)) + '</b></span><button type="button" class="btn primary" data-act="opacross" data-key="act:opacross">' + ui.ic('link', 'sm') + ' Összekötés</button></div>';
  }
  // Falra koppintva: az összeérő, össze nem kötött szobák közti fal vastagsága
  function gapRows(p, s) {
    if (!s.wall || !p.home.rooms.some(function (r) { return r.at; })) return ''; if (ET.splitOf(p.home, s.wall)) return splitRows(p, s); var seen = {};
    return ET.contactsOf(layout(p), s.wall).filter(function (c) { var id = c.b.item.room.id; if (seen[id] || c.a.item.part === c.b.item.part || !c.a.item.fixed || !c.b.item.fixed) return false; return (seen[id] = true); }).map(function (c) {
      var key = 'room:op:gap:' + c.b.id, bad = s.bad && s.bad[key], list = c.gap ? [] : ET.knownThick(p.home).slice(0, 3);
      return row('Falvastagság', box(s, 'Falvastagság', key, c.gap || null, c.gap ? cm(c.gap).replace(' cm', '') : '', 'cm'), { sub: label(p, c.b.item.room) + ' felé' }) + (bad !== undefined ? '<p class="room-bad error" role="alert">Ezt a falvastagságot nem értem. Írd centiben, például 12.</p>' : '') +
        (list.length ? '<div class="offer"><span>Már megadtad:</span>' + list.map(function (v) { return '<button type="button" class="chip" data-act="gap" data-wall="' + ui.esc(c.b.id) + '" data-mm="' + v + '">' + cm(v) + '</button>'; }).join('') + '</div>' : '');
    }).join('');
  }
  function gapField(s, key, v) {
    var mm = readThick(v); s.bad = s.bad || {}; delete s.bad[key]; if (mm === undefined) { s.bad[key] = v; ui.render(); return; } gapSet(s, key.slice('room:op:gap:'.length), mm);
  }
  function gapSet(s, wall, mm) {
    if (ET.splitOf(ui.plan().home, s.wall)) { splitThick(s.id, s.wall, mm); return; }
    ui.commitOp(function (p) { var c = ET.contactsOf(layout(p), s.wall).filter(function (x) { return x.b.id === wall; })[0]; if (!c || c.gap === (mm || 0)) return { ok: false }; if (!ET.setWallGap(p.home, s.wall, wall, mm || 0)) return { ok: false }; if (mm) p.home.thick = mm; return { ok: true }; }); ui.render();
  }

  // ---------- Szerelvények ----------
  /* s = { kind: 'fitting', id: a szoba, ft: a szerelvény, mini: a letétel utáni kis lap, back: a szoba lapjáról nyílt, bad, why: a nem elfogadott beírások }
     A mező: 'room:ft:kind', 'room:ft:count', 'room:ft:left', 'room:ft:right', 'room:ft:height', 'room:ft:name', mennyezetinél 'room:ft:x', 'room:ft:y',
     az alapmagasságok lapján ({ kind: 'heights' }) 'room:ft:def:<eszköz>' */
  var toolsAt = {}; // az eszközsáv görgetése csoportonként
  function fadeTools(back) {
    var t = document.querySelector('#app .hd-tools'); if (!t) return; if (back && toolsAt[group]) t.scrollLeft = toolsAt[group];
    var on = back && t.querySelector('[aria-checked="true"]'); if (on && t.scrollWidth > t.clientWidth && !toolsAt[group]) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    var low = back && t.scrollHeight > t.clientHeight + 1 && t.querySelector('[aria-checked="true"]'); if (low) low.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // fektetett telefon
    t.classList.toggle('hf-more', t.scrollLeft + t.clientWidth < t.scrollWidth - 2); t.classList.toggle('hf-less', t.scrollLeft > 2);
  }
  // Ami a test szerinti szerelvényekkel és töréspontokkal együtt eltűnik: „1 dugalj, 2 cső (…)”
  function lostText(test) { var h = ui.plan().home; return [ET.fittingSum(ET.fittings(h).filter(test)), ET.pipeSum(h, ET.pipesLost(h, test))].filter(Boolean).join(', '); }
  // A koppintott szerelvény; ha az ajtó vagy az ablak közelebb van az ujjhoz, akkor az az érvényes
  function fitHit(svg, x, y, at) {
    var hit = pickFit(svg, x, y); if (hit && hit.d > 11 && at && at.op && at.along >= at.op.left && at.along <= at.op.left + (at.op.width || 0)) return null; return hit;
  }

  // ---- Letétel és húzás ----
  /* act.fit: amit letesz vagy mozgat, act.to: a helye: { room, on, wall, at } vagy { room, on, x, y }. A falra tehető a falhoz, a többi a falnál a falra,
     beljebb a mennyezetre kerül. Húzás közben a falra való szerelvény a szoba legközelebbi falán marad. */
  function stepFit(a, x, y) {
    var ceil = ET.FITTINGS[a.fit.kind].ceil, at = pick(a.svg, x, y), home = ui.plan().home, S = sizeOf(a.svg), p = pointAt(a.svg, S, x, y), k = camOf(a.svg, S).k, w = at && at.wall, it, u, got, q, name = '<b>' + ui.esc(ET.fittingName(Object.assign({ name: '' }, a.fit, { on: w ? 'fal' : 'mennyezet' }))) + '</b>';
    if (at && !w && !ceil && (a.to || a.kind === 'fitmove')) { // a szoba belsejében: a legközelebbi fal
      at.item.shape.walls.forEach(function (v) {
        var dx = p.x - at.item.x - v.from.x, dy = p.y - at.item.y - v.from.y, l = dx * v.dir.x + dy * v.dir.y, on = Math.min(Math.max(l, 0), v.len), d = Math.hypot(dx - v.dir.x * on, dy - v.dir.y * on); if (!q || d < q.d) q = { d: d, w: v };
      }); w = q.w;
    }
    if (!at || !w && !ceil) { if (a.to) { a.ink = a.lastInk; return; } say(at ? 'Ez falra kerül: koppints egy falra.' : 'Koppints egy szoba falára' + (ceil ? ' vagy a belsejére.' : '.'), true); a.miss = true; return; }
    it = at.item; a.miss = false;
    if (w && ceil && at.inside && snapOn) { var hall = ET.roomCore(it.shape), thin = Math.min(hall.w, hall.h); if (thin <= ET.NARROW && at.d > thin * k / 8) w = null; } // keskeny folyosón a lámpa a mennyezeté, nem csúszik a falra
    if (w) {
      u = (p.x - it.x - w.from.x) * w.dir.x + (p.y - it.y - w.from.y) * w.dir.y; got = ET.snapFitting(home, it.room, w.id, u, { grid: snapOn ? ET.DRAW_GRID : 10, tol: snapOn ? Math.min(60, 8 / k) : -1, except: a.kind === 'fitmove' ? matesOf(a).concat(a.fit.id) : null, door: doorAt(), f: a.kind === 'fitmove' ? ET.switchOf(home, a.fit) : a.fit, reach: ET.DOOR_REACH });
      a.to = { room: it.room.id, on: 'fal', wall: w.id, at: got.at };
    } else {
      got = ET.snapCeiling(home, it.room, ET.roomPoint(it, p), { grid: snapOn ? ET.DRAW_GRID : 10, tol: snapOn ? a.tol : -1, except: a.fit.id }); a.to = { room: it.room.id, on: 'mennyezet', x: got.x, y: got.y }; // js/home-draw.js
      ['x', 'y'].forEach(function (c) { if (!got.on[c]) return; var flat = ((it.rot || 0) % 2 === 1) !== (c === 'x'), at0 = ET.fittingPlace(it, { on: 'mennyezet', x: a.to.x, y: a.to.y }); a.ink.guides.push(flat ? { axis: 'y', at: at0.x } : { axis: 'x', at: at0.y }); });
    }
    var f = Object.assign({ name: '' }, a.fit, { height: null }, a.to), pl = ET.fittingPlace(it, f), bad; if (a.fit.height !== undefined && a.to.on === 'fal') f.height = a.fit.height; else if (w) f.height = ET.defaultHeight(home, f.kind, a.to);
    bad = ET.fittingIssues(home, f).filter(function (e) { return e.code === 'nyilas' || e.code === 'kint' || e.code === 'magas'; })[0];
    a.ink.fit = { f: f, p: pl, bad: !!bad && bad.level === 'error' };
    if (a.kind === 'fitmove' && matesOf(a).length) { // a vele mozgó dugalj, kapcsoló a megszokott helyén: a falhoz közelebb az alsó
      a.ink.fit.mates = matesOf(a).map(function (id) { var x = ET.fittingById(home, id); return { f: x, p: ET.fittingPlace(it, Object.assign({}, x, w ? { room: a.to.room, wall: a.to.wall, at: Math.max(0, a.to.at + x.at - a.fit.at) } : {})) }; });
    }
    if (w) {
      var L = { x: it.x + w.from.x, y: it.y + w.from.y }, R = { x: it.x + w.to.x, y: it.y + w.to.y }; a.ink.fit.wall = [L, R]; a.ink.dims = [{ a: L, b: pl, text: num(a.to.at), n: w.inside, min: 58 }, { a: pl, b: R, text: num(w.len - a.to.at), n: w.inside, min: 58 }];
      if (got.to) a.ink.guides.push({ axis: w.dir.x ? 'y' : 'x', at: w.dir.x ? pl.x : pl.y });
      say(bad ? name + '<small class="over">' + ui.esc(upper(bad.text.split('. ')[0].replace(/\.$/, ''))) + '</small>' : (got.door ? '<span><b>' + metres(doorAt()) + '</b> az ajtótól</span>' : '') + '<span>bal saroktól <b>' + metres(a.to.at) + '</b></span><span>jobb saroktól <b>' + metres(w.len - a.to.at) + '</b></span>');
    } else {
      var O = function (x, y) { return ET.fittingPlace(it, { on: 'mennyezet', x: x, y: y }); }, A = O(0, a.to.y), B = O(a.to.x, 0), side = function (p, q) { return Math.abs(p.x - q.x) > Math.abs(p.y - q.y) ? { x: 0, y: -1 } : { x: -1, y: 0 }; };
      a.ink.dims = [{ a: A, b: pl, text: num(Math.abs(a.to.x)), n: side(A, pl), min: 40 }, { a: B, b: pl, text: num(Math.abs(a.to.y)), n: side(B, pl), min: 40 }]; a.ink.fit.rays = [A, B];
      say('<span>' + the(it.room.walls.length) + ' faltól <b>' + metres(Math.abs(a.to.x)) + '</b></span><span>' + the(1) + ' faltól <b>' + metres(Math.abs(a.to.y)) + '</b></span>' + (got.mid.x || got.mid.y ? '<span><b>' + (got.mid.x && got.mid.y ? 'a helyiség közepén' : 'a középvonalon') + '</b></span>' : '') + (bad ? '<small class="over">' + ui.esc(upper(bad.text)) + '</small>' : ''));
    }
    a.lastInk = a.ink;
  }
  function fitInk(q, c, S) {
    function X(p) { return ((p.x - c.x) * c.k + S.w / 2).toFixed(1); } function Y(p) { return ((p.y - c.y) * c.k + S.h / 2).toFixed(1); }
    function ray(a, b, cls) { return '<line class="' + cls + '" x1="' + X(a) + '" y1="' + Y(a) + '" x2="' + X(b) + '" y2="' + Y(b) + '"/>'; }
    return (q.wall ? ray(q.wall[0], q.wall[1], 'hf-run') : '') + (q.rays || []).map(function (r) { return ray(r, q.p, 'hf-ray'); }).join('') + fitSVG(q.f, Number(X(q.p)), Number(Y(q.p)), q.p.n, fitZoom(c) * 1.25, (q.off || 0) / 1.25, (q.p.wall ? '' : 'hf-top ') + 'on' + (q.bad ? ' bad' : ''));
  }
  function placeFit(a) {
    var home = ui.plan().home, board = ET.boardOf(home), made;
    if (!a.to) { hint(ET.FITTINGS[a.fit.kind].ceil ? 'Koppints egy szoba falára vagy a belsejére.' : (a.fit.kind === 'eloszto' ? 'Az elosztó' : ET.FITTINGS[a.fit.kind].name) + ' falra kerül. Koppints a falára.'); return null; }
    if (a.fit.kind === 'eloszto' && board) {
      ui.toast('Elosztóból csak egy lehet, és már van: ' + label(ui.plan(), byId(home.rooms, board.room)) + '. Fogd meg, és húzd át máshová.', 6000); return { kind: 'fitting', id: board.room, ft: board.id, mini: true };
    }
    made = ET.newFitting(home, Object.assign({}, a.fit, a.to)); var under = underOn() ? ET.socketUnder(home, made) : null; ui.commitOp(function (p) { p.home.fittings = (p.home.fittings || []).concat(under ? [made, under] : [made]); return { ok: true }; });
    if (under) ui.toast('Alá egy dugalj is került, ugyanabba a függőlegesbe. A Beállításokban kikapcsolható.', 5000);
    return { kind: 'fitting', id: made.room, ft: made.id, mini: true };
  }
  // A 3D szerkesztés (js/home3d-edit.js) ugyanazt a kijelölést, adatlapot, kis menüt és mentést használja
  function init3d() {
    root.Home3DEdit.init({
      home: function () { return ui.plan().home; }, snap: function (flip) { if (flip) flipSnap(); return snapOn; }, step: function (back) { ui.release(); ui.step(back); }, besides: besides, refresh: function () { ui.render(); }, door: doorAt, mates: function (id) { return underOn() ? ET.matesOf(ui.plan().home, ET.fittingById(ui.plan().home, id)).map(function (x) { return x.id; }) : []; }, menu: function () { return menuHTML(ui.plan()); },
      picked: function () { var s = picked(ui.plan()); return s && s.kind === 'fitting' ? s.ft : s && s.kind === 'opening' && s.op || s && s.kind === 'pipe' && s.pipe || s && s.kind === 'zone' && s.zn || null; },
      floor: floor, addPipe: function (data) { // a szálak a körökből, a méret a szálakhoz
        if (data.runs.some(function (r) { return r.on === 'aljzat'; })) data.way = floor(); return pipeCommit(function (p) { var r = ET.addPipe(p.home, data); if (r.ok) ET.takeOffer(p, r.pipe.id); return r; });
      },
      // Új elem letétele: az alaprajz eszközei, fajtái és letétele
      tools: function () { return FIT_TOOLS.concat(TOOLS.slice(3, 6), HZ.TOOL); }, icon: svgIc, kinds: function (t) { return t === 'zona' ? HZ.options() : fitTool(t) ? kindList(t) : []; }, setKind: function (t, v, n) { if (t === 'zona') HZ.pick(v); else setKind(t, v, n); },
      addZone: function (it, b) { var id = ET.util.uid(); HZ.add(it, b, id); ui.release(); ui.now(); return id; }, dropZone: function (id, b) { HZ.put(id, b); ui.release(); ui.now(); }, chosen: chosen, sizeOf: function (type) { return ET.lastSize(ui.plan().home, type); }, openingAt: newOpeningAt,
      addFit: function (fit, to) { var s = placeFit({ fit: fit, to: to }); ui.release(); ui.now(); return s && s.ft; },
      addOpening: function (room, o) { // lap nem nyílik: rögtön jöhet a következő
        ui.commitOp(function (p) { find(p, room).openings.push(o); ET.keepSize(p.home, o); return { ok: true }; }); ui.release(); ui.now(); return o.id; },
      remove: function (id) { // a letétel, csőrajzolás kis menüjéből: szerelvény vagy cső
        var p = ui.plan(), f = ET.fittingById(p.home, id), c = !f && pipeById(id), z = ET.zoneById(p.home, id), w = !f && !c && rooms(p).filter(function (r) { return !!byId(r.openings, id); })[0], n = f ? ET.fittingName(f) : c ? 'Cső' : w ? openingName(byId(w.openings, id)) : z ? ET.zoneName(z) : '', lost = f ? ET.pipeSum(p.home, ET.pipesLost(p.home, function (x) { return x.id === id; })) : ''; if (!n) return;
        if (z) HZ.remove(id); else if (f) change(f.room, function (r, p) { p.home.fittings = p.home.fittings.filter(function (x) { return x.id !== id; }); }); else if (w) change(w.id, function (r) { r.openings = r.openings.filter(function (x) { return x.id !== id; }); }); else ui.commitOp(function (p) { return { ok: ET.removePipe(p.home, id) }; });
        ui.toast(n + ' törölve' + (lost ? ', vele együtt: ' + lost : '') + '. Visszavonható.'); ui.release(); ui.now();
      },
      dropRooms: function (home) { commitHome(home); ui.release(); ui.now(); }, openRoom: function (id) { openS({ kind: 'room', id: id }); }, // a húzott fal, szoba, belmagasság; a szoba lapja
      dropPipe: function (home, id) { pipeCommit(function (p) { p.home = home; return { ok: true }; }); var s = ui.sheet(); if (s && s.pipe === id) { s.pt = null; s.mark = null; s.bad = {}; s.why = {}; } ui.release(); ui.now(); },
      open: function (id, room, kind) { leaveOpening(); ui.openSheet(kind === 'hely' ? HZ.sheet(id) : kind === 'cso' ? Object.assign(pipeSheet({ pipe: id }), { quiet: true }) : kind === 'nyilas' ? { kind: 'opening', id: room, op: id } : { kind: 'fitting', id: room, ft: id }); }, close: function () { leaveOpening(); if (docked()) ui.closeSheet(); else if (kept) letGo(); },
      ready: function () { var f = document.activeElement; if (f && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName)) { f.blur(); ui.release(); ui.now(); } }, // az éppen írt érték előbb elmentődik
      drop: function (home, id, to, note) { // to: nyílás új helye és mérete (ET.home3dSet), note: mi lett a közös ajtó párjával
        if (to) { var k = picked(ui.plan()); if (note) ui.toast(note, 7000); change(to.room, function (r, p) { return ET.home3dSet(p.home, id, to); }); if (k && k.op === id) { k.id = to.room; k.bad = {}; k.why = {}; k.wait = {}; delete k.tap; near = null; } ui.release(); ui.now(); return; }
        var s = ui.sheet(), f = ET.fittingById(home, id), e; pipeCommit(function (p) { p.home = home; return { ok: true }; }); if (s && s.ft === id) { s.id = f.room; s.bad = {}; s.why = {}; near = null; }
        e = ET.fittingIssues(home, f).filter(function (x) { return x.level === 'error'; })[0]; if (e) ui.toast('Figyelem! ' + ET.fittingName(f) + ': ' + e.text, 6000); ui.release(); ui.now();
      }
    });
  }
  function moveFit(home, id, to, lay) { return (underOn() ? ET.moveSet : ET.moveFitting)(home, id, to, lay); } // a kapcsoló és az alatta lévő dugalj egyben
  function dropFit(a) {
    var to = a.to, s = ui.sheet(); if (!to) return null;
    pipeCommit(function (p) {
      return { ok: moveFit(p.home, a.fit.id, to) };
    });
    if (s && s.ft === a.fit.id) { s.id = to.room; s.bad = {}; s.why = {}; near = null; } return follow({ kind: 'fitting', id: to.room, ft: a.fit.id, mini: true });
  }
  // A kis lap ne takarja el a most letett szerelvényt
  function revealFit(svg, s, S, c, q) {
    var r = fitSpots(sceneAt(svg), c, S).filter(function (x) { return x.q.f.id === s.ft; })[0]; if (!r) return; var x = S.left + r.cx, by = S.top + r.cy + 34 - q.top;
    if (x > q.left && x < q.right && by > 0) { slideUp(svg, by / c.k); }
  }

  // ---- A lapja ----
  function tall(mm) { return String(mm / 10).replace('.', ','); } // centiben
  // Magasság centiben; a puszta kis szám (például 1,1) biztosan méter akart lenni, ezért nem fogadja el
  function readHeight(v) {
    v = v.trim(); if (!v) return null; var bare = /^[\d.,]+$/.test(v), mm = ET.readLength(bare ? v + ' cm' : v); return mm === undefined || bare && mm < 50 ? undefined : mm;
  }
  function readBelow(v) { return /^\s*0\s*(cm)?\s*$/.test(v) ? 0 : readHeight(v); } // a mennyezet alatt 0 is lehet
  function heightRow(p, s, r, f) {
    var bad = s.bad && s.bad['room:ft:height'], base = ET.defaultHeight(p.home, f.kind, f), list = (f.kind === 'dugalj' ? [{ mm: base, t: 'alap' }, { mm: ET.COUNTER_HEIGHT, t: 'konyhapult fölött' }] : base ? (f.height === base ? [] : [{ mm: base, t: f.kind === 'doboz' ? 'a csövezésnél' : 'alap' }]) : ET.knownHeights(p.home, f.kind).filter(function (mm) { return mm !== f.height; }).slice(0, 3).map(function (mm) { return { mm: mm }; }));
    list = list.filter(function (x, i) { return !i || x.mm !== list[0].mm; }).filter(function (x) { return r.height === null || x.mm <= r.height; });
    return row('Magasság', box(s, 'Magasság', 'room:ft:height', f.height, f.height === null ? '' : tall(f.height), 'cm'), { sub: s.mini ? '' : 'a kész padlótól a közepéig' }) +
      (list.length ? '<div class="offer hf-offer">' + (base ? '' : '<span>Legutóbb:</span>') + list.map(function (x) { return '<button type="button" class="chip" data-act="ftheight" data-mm="' + x.mm + '" data-key="ftheight:' + x.mm + '" aria-pressed="' + (f.height === x.mm) + '">' + cm(x.mm) + (x.t ? ' <small>' + x.t + '</small>' : '') + '</button>'; }).join('') + '</div>' : '');
  }
  function nameRow(f) { return row('Név', '<label class="hv hf-name"><input data-key="room:ft:name" aria-label="Név" autocomplete="off" placeholder="' + (f.kind === 'egyeb' ? 'például csengő' : 'nem kötelező') + '" value="' + ui.esc(f.name) + '"></label>'); }
  function fitWhy(s) { return Object.keys(s.why || {}).map(function (k) { return '<p class="room-bad error" role="alert">' + ui.esc(s.why[k]) + ' Addig a korábbi érték marad.</p>'; }).join(''); }
  function placeRows(s, r, f) {
    var i = wallNo(r, f.wall) - 1, len = i < 0 ? null : r.walls[i].len, B = function (name, key, mm, unit) { return box(s, name, 'room:ft:' + key, mm, mm === null ? '' : num(mm), unit); };
    if (f.on === 'fal') {
      var right = len === null || f.at === null ? null : len - f.at; if (right !== null && right < 0) right = null;
      if (s.mini) return '<div class="hr"><span class="hl"><b>Bal és jobb saroktól</b></span><span class="pair">' + B('Bal saroktól', 'left', f.at, '') + '<u>|</u>' + B('Jobb saroktól', 'right', right, 'm') + '</span></div>';
      return row('Bal saroktól', B('Bal saroktól', 'left', f.at, 'm'), { sub: i < 0 ? '' : i + 1 + '. fal, a szobából nézve' }) + row('Jobb saroktól', B('Jobb saroktól', 'right', right, 'm'));
    }
    var rect = ET.isRect(r) && r.walls[0].len !== null && r.walls[1].len !== null, far = function (len, v) { return rect && v !== null && len - v >= 0 ? 'a szemközti faltól ' + metres(len - v) : ''; };
    return row(upper(the(1)) + ' faltól', B(the(1) + ' faltól', 'y', f.y, 'm'), { sub: s.mini ? '' : far(rect && r.walls[1].len, f.y) }) + row(upper(the(r.walls.length)) + ' faltól', B(the(r.walls.length) + ' faltól', 'x', f.x, 'm'), { sub: s.mini ? '' : far(rect && r.walls[0].len, f.x) });
  }
  // Gépnél, amíg nincs köre: milyen vezeték és kismegszakító kell hozzá
  function needRow(p, f) {
    if (!ET.FITTINGS[f.kind].gep || f.circuit) return ''; var d = ET.hintCircuit(ET.newDevice('mcb', ui.settings(), p.meta.supply), ET.circuitHint(p, f.id), ui.settings());
    return row('Vezeték hozzá', '<span class="hv">' + (ET.is3P(d) ? 5 : 3) + ' × ' + ui.esc(ET.csText(d.circuit.cs)) + ', ' + d.params.char + d.params.In + '</span>', { sub: 'saját körrel, ' + String(d.circuit.power).replace('.', ',') + ' kW-hoz' });
  }
  // A terv betápja (ugyanaz, mint az Adatok fülön, js/app.js: meta.supply): az elosztó lapján választó, a háromfázisú gépnél 1F betápnál egy gomb
  function supplyRow(p, f) {
    var now = p.meta && p.meta.supply; if (!now) return '';
    if (f.kind === 'eloszto') return segR('Betáp', 'meta.supply', now, [{ v: '1F', t: '1 fázis' }, { v: '3F', t: '3 fázis' }]);
    return ET.FITTINGS[f.kind].three && now !== '3F' ? '<button type="button" class="btn hf-supply" data-act="seg" data-key="meta.supply" data-val="3F">' + ui.ic('bolt', 'sm') + ' Átváltás 3 fázisra</button>' : '';
  }
  // Olcsó áram (js/home-night.js): a bojlernél választó, a kis elosztó lapján a készülékei
  function nightRows(p, f) {
    if (f.kind === 'bojler') return segR('Olcsó áram', 'room:ft:night', ET.isNight(p, f.circuit) ? 'van' : 'nincs', [{ v: 'nincs', t: 'Nincs' }, { v: 'van', t: 'Van' }], { sub: ET.isNight(p, f.circuit) ? 'külön kis elosztóról, külön csővel' : 'a főelosztóról megy' });
    if (f.kind !== 'kiselo') return ''; return ET.nightDevices(p).map(function (d) {
      var T = ET.TYPES[d.type], k = d.type === 'spd' ? 'cls' : 'In', F = T.fields.filter(function (x) { return x.key === k; })[0];
      return selectR(T.name, 'room:ft:nt:' + d.id + ':' + k, String(d.params[k]), F.options.map(function (v) { return { v: String(v), t: k === 'In' ? (d.type === 'mcb' ? d.params.char : '') + v + ' A' : String(v) }; }));
    }).join('') + '<p class="hc-via">Legalább ' + ET.nightModules(p) + ' modulos kis doboz kell hozzá. A mérőtől jövő betápja nincs a rajzon. A méretek a program alapértékei, ellenőrizd őket.</p>';
  }
  function fittingView(p, s) {
    var f = ET.fittingById(p.home, s.ft), r = f && find(p, f.room); if (!r) return null; editing = s; s.id = r.id;
    var K = ET.FITTINGS[f.kind], bad = ET.fittingIssues(p.home, f).filter(function (e) { return e.code !== 'magassag'; }), board = ET.boardOf(p.home), odd = ET.phaseNote(p, f); if (odd) bad = bad.concat({ level: 'warn', text: odd });
    var count = K.count ? segR('Sorolás', 'room:ft:count', String(f.count), Array.apply(null, { length: K.count }).map(function (x, i) { return { v: String(i + 1), t: String(i + 1) }; })).replace('hseg', 'hseg hf-count') : '';
    var kinds = Object.keys(ET.FITTINGS).filter(function (k) { return k === f.kind || (f.on === 'fal' || ET.FITTINGS[k].ceil) && (k !== 'eloszto' || !board) && k !== 'kiselo'; }); if (f.kind === 'kiselo') kinds = [];
    var core = f.on === 'fal' ? '' : '<button type="button" class="btn" data-act="ftmid">' + svgIc('<path d="M12 3v18M3 12h18"/>') + ' A szoba közepére</button>';
    if (s.mini) return { head: miniHead('<h2>' + ui.esc(ET.fittingName(f)) + '</h2>', roomName(r), 'ftdel'), body: alerts(bad) + supplyRow(p, f) + nightRows(p, f) + count + HB.button(p, f) + (f.kind === 'egyeb' ? nameRow(f) : '') + placeRows(s, r, f) + (f.on === 'fal' ? heightRow(p, s, r, f) : core) + fitWhy(s) };
    return {
      head: head(ET.fittingName(f), roomName(r) + (f.on === 'fal' ? '' : ', mennyezet')),
      body: alerts(bad) + supplyRow(p, f) + nightRows(p, f) + (ET.isBoard(f) && ET.pipesAt(p.home, f.id) ? row('Beérkező csövek', '<span class="hv">' + ET.pipesAt(p.home, f.id) + ' db</span>') : '') + (kinds.length > 1 ? selectR('Fajta', 'room:ft:kind', f.kind, kinds.map(function (k) { return { v: k, t: ET.FITTINGS[k].name }; })) : '') + count + HB.button(p, f) + needRow(p, f) + HC.fitRow(p, s, f) + HQ.fitRow(f) + HV.fitRows(p, f) + placeRows(s, r, f) + core + (f.on === 'fal' ? heightRow(p, s, r, f) : '') + fitWhy(s) + nameRow(f),
      foot: '<div class="hs-foot"><button type="button" class="btn del" data-act="ftdel" data-key="act:Törlés" aria-label="Törlés">' + ui.ic('trash') + '</button>' + (K.single ? '' : '<button type="button" class="btn" data-act="ftcopy" data-key="act:Másolás">' + ui.ic('copy', 'sm') + ' Másolás</button>') +
        '<button type="button" class="btn primary" data-act="' + (s.back ? 'ftback' : 'close') + '" data-key="act:Kész">Kész</button></div>'
    };
  }
  // Egy szerelvény a szoba lapján
  function fittingRow(p, r, f) {
    var bad = ET.fittingIssues(p.home, f), err = bad.some(function (e) { return e.level === 'error'; }), n = f.on === 'fal' ? wallNo(r, f.wall) : 0;
    return '<button type="button" class="op-row ' + (err ? 'error' : bad.length ? 'warn' : '') + '" data-act="ftopen" data-id="' + ui.esc(f.id) + '">' + (f.on === 'fal' ? noTag([n || '?']) : '<span class="nos"><i aria-label="mennyezet">M</i></span>') +
      '<span class="tx"><b>' + ui.esc(ET.fittingName(f) + (f.name && f.kind !== 'egyeb' ? ' – ' + f.name : '')) + '</b><span>' + (f.on !== 'fal' ? 'mennyezeten' : [f.at === null ? '' : 'bal saroktól ' + metres(f.at), f.height === null ? '' : cm(f.height) + ' magasan'].filter(Boolean).join(' · ')) + '</span>' + bad.map(function (e) { return '<span class="why">' + ui.esc(upper(e.text)) + '</span>'; }).join('') + '</span>' + ui.ic('right', 'sm') + '</button>';
  }
  function heightsView(p, s) {
    editing = s; var own = p.home && p.home.heights || {};
    return { head: head('Alapmagasságok, mélységek', ''), body: [['dugalj', 'Dugalj'], ['kapcsolo', 'Kapcsoló'], ['eloszto', 'Elosztó']].map(function (t) {
      var v = own[t[0]] || ET.FITTING_HEIGHTS[t[0]]; return row(t[1], box(s, t[1], 'room:ft:def:' + t[0], v, tall(v), 'cm'), { sub: own[t[0]] ? 'alapérték: ' + cm(ET.FITTING_HEIGHTS[t[0]]) : 'alapérték' });
    }).join('') + '<p class="note">A kész padlótól a szerelvény közepéig. Az ezután letett szerelvényekre érvényes, a meglévők nem változnak.</p>' + depthRows(p, s) + fitWhy(s) + '<p class="note">A fali cső magassága az ezután rajzolt csövekre érvényes, a meglévők nem változnak. Az aljzat és a födém mélysége az összes csőre. A mezőt kiürítve az alapérték tér vissza.</p>' };
  }
  function changeFit(s, set) {
    return change(s.id, function (r, p) { var f = ET.fittingById(p.home, s.ft), n = 0; if (!f) return false; if ('at' in set) return moveFit(p.home, f.id, set); for (var k in set) if (f[k] !== set[k]) { f[k] = set[k]; n++; } if (n && f.kind !== 'dugalj') delete f.count; return n > 0; });
  }
  function fittingField(s, key, v) {
    if (!s) return; var full = 'room:ft:' + key, mm, p = ui.plan(), f, r, len, set = {}; s.bad = s.bad || {}; s.why = s.why || {}; ['left', 'right'].concat(key).forEach(function (k) { if (k === key || /^(left|right)$/.test(key)) { delete s.bad['room:ft:' + k]; delete s.why['room:ft:' + k]; } });
    function no(why) { s.bad[full] = v; s.why[full] = why; ui.render(); }
    if (key.indexOf('def:') === 0) {
      var t = key.slice(4); mm = readHeight(v); if (mm === undefined) { no('A magasságot centiben írd, például 110.'); return; }
      ui.commitOp(function (p) { var h = p.home.heights || {}, to = mm === ET.FITTING_HEIGHTS[t] ? null : mm; if ((h[t] || null) === to) return { ok: false }; if (to) h[t] = to; else delete h[t]; if (Object.keys(h).length) p.home.heights = h; else delete p.home.heights; return { ok: true }; }); ui.render(); return;
    }
    f = ET.fittingById(p.home, s.ft); r = f && find(p, f.room); if (!r) return;
    if (key === 'night') {
      var got = null; ui.commitOp(function (q) { got = ET.setNight(q, f.id, v === 'van', ui.settings()); return got; }); ui.render();
      if (got && got.why) ui.toast(got.why); else if (got && got.ok) ui.toast(v !== 'van' ? 'A bojler a főelosztóról megy. A csövét húzd be újra.' : got.made ? 'Kis elosztó került a főelosztó mellé. Húzd oda, ahová kell.' : 'A bojler a kis elosztóról megy.', 5000); return;
    }
    if (key.indexOf('nt:') === 0) { len = key.split(':'); ui.commitOp(function (q) { var d = ET.nightDevices(q).filter(function (x) { return x.id === len[1]; })[0], to = len[2] === 'In' ? Number(v) : v; if (!d || d.params[len[2]] === to) return { ok: false }; d.params[len[2]] = to; return { ok: true }; }); ui.render(); return; }
    if (key === 'name') { changeFit(s, { name: v.trim() }); return; }
    if (key === 'count') { changeFit(s, { count: Number(v) }); return; }
    if (key === 'kind') { set.kind = v; if (ET.FITTINGS[v].count) set.count = f.count || 1; if (f.on === 'fal' && f.height === null) set.height = ET.defaultHeight(p.home, v, f); changeFit(s, set); return; }
    if (key === 'height') {
      mm = readHeight(v); if (mm === undefined) { no('A magasságot centiben írd, például 110.'); return; }
      if (r.height !== null && mm > r.height) { no('Ez magasabb, mint a belmagasság (' + metres(r.height) + ').'); return; }
      changeFit(s, { height: mm }); return;
    }
    mm = readField('left', v); if (mm === undefined || mm === null) { if (mm === undefined) no('Nem értem ezt a méretet: „' + v + '”. Írd méterben, például 0,90.'); else ui.render(); return; }
    if (f.on === 'fal') {
      len = (byId(r.walls, f.wall) || {}).len; if (len && mm > len) { no('Ez a fal csak ' + metres(len) + ' hosszú.'); return; }
      if (key === 'right' && !len) { ui.render(); return; } changeFit(s, { at: key === 'right' ? len - mm : mm }); return;
    }
    set[key] = mm; var shape = ET.roomShape(r), x = key === 'x' ? mm : f.x, y = key === 'y' ? mm : f.y; if (shape.area !== null && x !== null && y !== null && !ET.insideRoom(shape, x, y)) { no('Ez már a szobán kívül lenne.'); return; }
    changeFit(s, set);
  }
  function fittingClick(act, el) {
    var s = ui.sheet(), p = ui.plan(), id = el.getAttribute('data-id'), t = curTool(), f;
    switch (act) {
      case 'ftgroup': {
        var g = el.getAttribute('data-v'); if (g === group) break;
        if (g === 'villany' && !rooms(p).some(function (r) { return ET.roomShape(r).walls.length; })) { hint('Előbb rajzolj egy szobát: a szerelvény annak a falára vagy a mennyezetére kerül.'); break; }
        leavePipe(); group = g; tool = null; stamp = null; stopDraw(); leaveOpening(); if (docked()) ui.closeSheet(); freeCam(planSVG()); ui.render(); break;
      }
      case 'ftkind': setKind(t, el.getAttribute('data-v'), el.getAttribute('data-n')); ui.render(); break;
      case 'ftnostamp': stamp = null; ui.render(); break;
      case 'ftheights': leaveOpening(); ui.openSheet({ kind: 'heights' }); break;
      case 'ftopen': leaveOpening(); openS({ kind: 'fitting', id: s.id, ft: id, back: true }); break;
      case 'ftback': leaveOpening(); ui.openSheet({ kind: 'room', id: s.id, tab: 'fits' }); break;
      case 'ftheight': s.bad = {}; s.why = {}; changeFit(s, { height: Number(el.getAttribute('data-mm')) }); break;
      case 'ftmid': { var c = ET.roomCore(ET.roomShape(find(p, s.id))); s.bad = {}; s.why = {}; changeFit(s, { x: Math.round(c.x + c.w / 2), y: Math.round(c.y + c.h / 2) }); break; }
      case 'ftcopy': {
        f = ET.fittingById(p.home, s.ft); leaveOpening(); origin = null; ui.closeSheet(); group = 'villany'; view = 'plan'; pickTool(ET.FITTINGS[f.kind].tool); stamp = { kind: f.kind, name: f.name }; if (f.count) stamp.count = f.count; if (f.height) stamp.height = f.height; ui.render(); break;
      }
      case 'ftdel': {
        f = ET.fittingById(p.home, s.ft); var back = s.back, room = s.id, pipes = ET.pipeSum(p.home, ET.pipesLost(p.home, function (x) { return x.id === s.ft; })); s.bad = {};
        if (change(room, function (r, p) { p.home.fittings = p.home.fittings.filter(function (x) { return x.id !== s.ft; }); })) {
          if (back) ui.openSheet({ kind: 'room', id: room, tab: 'fits' }); else ui.closeSheet(); ui.toast(ET.fittingName(f) + ' törölve' + (pipes ? ', vele együtt: ' + pipes : '') + '. Visszavonható.', pipes ? 6000 : undefined);
        } break;
      }
    }
  }

  // ---------- Csövek ----------
  /* s = { kind: 'pipe', mini: true, pipe: a cső, id: az egyik végének szobája, pt: a kiválasztott töréspont, mark: { x, y } a megkoppintott hely a rajzon, bad, why }
     A mező: 'room:hp:on': a pont felülete, 'room:hp:height': a pont magassága, 'room:hp:level': az egész csőé a falban, 'room:hp:ref': honnan mérve (s.ref: 'alatt' | 'padlo'),
     'room:hp:run': a rajzolás magassága a falban, 'room:hp:room': a hiányzó belmagasság, 'room:hp:depth:<felület>'
     laid: a félkész cső, nem része a tervnek: { a: honnan, runs, back: a korábbi runs értékek, prev, last: az előző szakasz félkészen és
     a belőle lett cső azonosítója (idle: épp elkészült, a következő koppintás új kezdőpont), len: annak hossza, ask: a szoba, amelynek a belmagassága kellene }. surf: a rajzolás felülete, veiled: a most nem látszó felületek.
     rise: milyen magasan megy a rajzolt cső a falban, a Kész gombig: { ref: 'alatt' (a mennyezet alatt) | 'padlo' | 'szomszed' (a szomszédos szerelvényén), mm: a beírt érték vagy null }
     bore: a rajzolt cső mérete mm-ben, a legutóbb használt; null: még nem választott, ezért kérdezzük. boreOpen: kis képernyőn nyitva van-e a méretek sora.
     'room:hp:size': a kijelölt cső saját mérete, 'room:hp:bore': ugyanez rajzoláskor
     Két pont közé a program teszi be a sarkokat (ET.pipeStep). laid.other: a legutóbbi pontig vezető másik út; laid.turn: { runs, key, now } a kész cső másik útja (amíg a now szerinti) és a
     visszavonási lépése, a „Másik út” gombhoz. floor: az aljzatban 'derek' | 'egyenes', tervenként a böngészőben; 'room:hp:way': ugyanez a cső lapján.
     ghost: a lebegő toll vagy egér alatti előnézet, ugyanaz a lépés, mint amit a koppintás betenne.
     Az adatot csak a js/home-pipe.js műveletei módosítják. */
  var SURF = { fal: { name: 'Fal', on: 'falban' }, aljzat: { name: 'Aljzat', on: 'aljzatban' }, fodem: { name: 'Födém', on: 'födémben' } }, laid = null, surf = 'aljzat', veiled = {}, bore = null, boreOpen = false, RISE = { ref: 'alatt', mm: null }, rise = RISE;
  var ghost = null, floorOf = { id: null, way: 'derek' }, turns = 0;
  function floor() { var id = ui.plan().id; if (floorOf.id !== id) floorOf = { id: id, way: ui.store.get('et.pipeway.' + id) === 'egyenes' ? 'egyenes' : 'derek' }; return floorOf.way; }
  function setFloor(way) { floorOf = { id: ui.plan().id, way: way }; ui.store.set('et.pipeway.' + floorOf.id, way); }
  function about(mm) { return metres(Math.round(mm / 10) * 10); }
  function sample(on) { return '<svg class="hp-key" viewBox="0 0 30 8" aria-hidden="true"><path class="hp-line hp-' + on + '" d="M2 4H28"/></svg>'; }
  function pipeById(id) { var h = ui.plan().home; return byId(h && h.pipes || [], id); }

  // ---- Rajz ----
  // A jelenet eleme: { c: a cső, shape, warns: [{ x, y, level, on, op: a nyílás, amelyiken átmegy }] a figyelmeztetés helye a rajzon }
  var QUIET = { szint: 1, csomopont: 1 }; // ezt csak a lapja írja ki
  function pipeItem(lay, c) {
    var shape = ET.pipeShape(lay.home, c, lay), stops = ET.pipeStops(lay.home, c), warns = [];
    ET.pipeIssues(lay.home, c, lay, shape).forEach(function (e) {
      if (QUIET[e.code]) return; var at = null, on = null, far = null, q = e.pt && byId(stops, e.pt);
      if (e.opening) lay.rooms.forEach(function (it) { var o = byId(it.room.openings, e.opening); if (o) at = ET.fittingPlace(it, { on: 'fal', wall: o.wall, at: o.left + o.width / 2 }); });
      else if (q) { at = ET.pipeSpot(lay, q); on = q.on; }
      if (!at) (shape.gaps.length ? shape.gaps : shape.legs).forEach(function (g) { var l = Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y); if (!far || l > far.l) { far = { l: l }; on = g.on; at = { x: (g.from.x + g.to.x) / 2, y: (g.from.y + g.to.y) / 2 }; } });
      if (at) warns.push({ x: at.x, y: at.y, level: e.level, on: e.opening ? 'fal' : on, op: e.opening });
    });
    return { c: c, shape: shape, warns: warns };
  }
  function flatSegs(shape) { return shape.legs.concat(shape.gaps.map(function (g) { return { on: g.on, from: g.from, to: g.to, slot: g.slot, gap: true }; })).filter(function (g) { return !veiled[g.on]; }); }
  function pipeSegs(sc) { return (sc.pipes || []).reduce(function (l, q) { return l.concat(flatSegs(q.shape)); }, []); }
  // Az l = [x0, y0, x1, y1] szakasz és a b doboz
  function crosses(l, b) {
    var t0 = 0, t1 = 1; return [0, 1].every(function (i) { var d = l[i + 2] - l[i], p, q; if (!d) return l[i] > b[i] && l[i] < b[i + 2]; p = (b[i] - l[i]) / d; q = (b[i + 2] - l[i]) / d; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); return t0 < t1; });
  }
  // Egy cső látszó vízszintes részei a képernyőn, a nulla hosszúak nélkül: { seg, l: [x0, y0, x1, y1] }
  function drawnSegs(shape, X, Y) { return flatSegs(shape).map(function (g) { return { seg: g, l: [Number(X(g.from.x)), Number(Y(g.from.y)), Number(X(g.to.x)), Number(Y(g.to.y))] }; }).filter(function (q) { return q.l[0] !== q.l[2] || q.l[1] !== q.l[3]; }); }
  // Az együtt futó csövek egymás mellé terítve (js/home-lanes.js). list: [{ id, shape }]
  function lanesOf(list, X, Y) { return ET.pipeLanes(list.map(function (q) { return { id: q.id, segs: drawnSegs(q.shape, X, Y).map(function (s) { return s.l; }) }; })); }
  // Az egymást követő, azonos felületű részek egy vonalban: így a szaggatás folyamatos. lanes: a részek eltolása (ET.pipeLanes), step: a kötegben ilyen sűrűn fut
  function pipePaths(shape, X, Y, lanes) {
    var out = [], last = null, list = drawnSegs(shape, X, Y); if (lanes && !lanes.some(Boolean)) lanes = null;
    (lanes ? ET.lanePath(list.map(function (q) { return q.l; }), lanes) : list.map(function (q) { return { pts: [[q.l[0], q.l[1]], [q.l[2], q.l[3]]] }; })).forEach(function (p, i) {
      var g = list[i].seg, k = g.gap ? 'gap' : g.on, step = lanes && lanes[i] ? lanes[i].step : 0, pts = p.pts.map(function (v) { return v[0].toFixed(1) + ' ' + v[1].toFixed(1); }), a = pts[0], b = pts[pts.length - 1], rest = pts.slice(1).map(function (v) { return 'L' + v; }).join('');
      if (last && last.k === k && last.step === step && last.end === a) { last.d += rest; last.end = b; } else out.push(last = { k: k, d: 'M' + a + rest, end: b, step: step });
    }); return out;
  }
  // size: a cső mérete, a vonal vastagságához (ET.pipeWeight); kötegben vékonyabb, hogy a szomszédja is látszódjon
  function pipeLines(shape, X, Y, on, size, lanes) {
    var l = pipePaths(shape, X, Y, lanes), all = l.map(function (q) { return q.d; }).join(''), solo = l.filter(function (q) { return !q.step; }).map(function (q) { return q.d; }).join(''), f = ET.pipeWeight(size), wide = f === 1 ? '' : ' style="stroke-width:' + (3 * f + 3.5).toFixed(1) + 'px"';
    function own(q) {
      var k = q.k, w = (k === 'fodem' ? 4 : 3) * f, thin = q.step ? Math.max(1.4, Math.min(w, q.step - .8)) : w; if (k === 'gap' || f === 1 && thin === w) return '';
      return ' style="stroke-width:' + thin.toFixed(1) + 'px' + (k === 'fodem' ? ';stroke-dasharray:.1 ' + (q.step ? Math.max(4, thin * 1.9) : 7 * f).toFixed(1) : '') + '"';
    }
    return (on ? '<path class="hp-halo" d="' + all + '"/>' : '') + '<path class="hp-case"' + (solo ? wide : ' style="stroke-width:' + l.reduce(function (m, q) { return Math.min(m, q.step); }, 9) + 'px"') + ' d="' + (solo || all) + '"/>' + l.map(function (q) { return '<path class="hp-line hp-' + q.k + (q.step ? ' hp-lane' : '') + '"' + own(q) + ' d="' + q.d + '"/>'; }).join('');
  }
  function pipeDots(pts, X, Y, sel) { return pts.map(function (q) { return q.x === null || veiled[q.on] ? '' : '<circle class="hp-dot hp-' + q.on + (sel && q.id === sel ? ' on' : '') + '" cx="' + X(q.x) + '" cy="' + Y(q.y) + '" r="' + (sel && q.id === sel ? 9 : 6) + '"/>'; }).join(''); }
  function screenOf(c, S) { return { X: function (mm) { return ((mm - c.x) * c.k + S.w / 2).toFixed(1); }, Y: function (mm) { return ((mm - c.y) * c.k + S.h / 2).toFixed(1); } }; }
  var drawnPipes = []; // az alaprajzon lévő csövek, a rajzolás közbeni rétegnek
  function pipesSVG(sc, c, S) {
    if (HA.hides()) { drawnPipes = []; return ''; }
    drawnPipes = (sc.pipes || []).map(function (q) { return { id: q.c.id, shape: q.shape }; }); var P = screenOf(c, S), X = P.X, Y = P.Y, lanes = lanesOf(drawnPipes, X, Y).by, top = '', front = '', html = '', seen = {}, signs = [];
    (sc.pipes || []).forEach(function (q) {
      var on = sc.on.pipe === q.c.id, g = '<g data-pipe="' + ui.esc(q.c.id) + '"' + HC.pipeAttr(q.c.id) + '>' + pipeLines(q.shape, X, Y, on, q.c.size, lanes[q.c.id]) + (on ? pipeDots(q.shape.pts, X, Y, sc.on.pt) : '') + '</g>'; if (on) top = g; else if (HC.pipeLook(q.c.id).front) front += g; else html += g; // a kiemelt kör csövei felül
    });
    html += front + top; if (sc.on.mark) html += '<g class="hp-mark" transform="translate(' + X(sc.on.mark.x) + ' ' + Y(sc.on.mark.y) + ')"><circle r="9"/><path d="M-4.5 0H4.5M0-4.5V4.5"/></g>';
    (sc.pipes || []).forEach(function (q) { q.warns.forEach(function (w) {
      var k = X(w.x) + ' ' + Y(w.y); if (veiled[w.on]) return; if (seen[k]) { if (seen[k].ids.indexOf(q.c.id) < 0) seen[k].ids.push(q.c.id); if (w.level === 'error') seen[k].level = w.level; return; } signs.push(seen[k] = { at: k, w: w, level: w.level, ids: [q.c.id] });
    }); });
    return html + signs.map(function (s) { // egy helyen egy jel, a több csőé is
      return '<g class="hp-warn ' + s.level + '" data-pipes="' + ui.esc(JSON.stringify(s.ids)) + '"' + (s.w.op ? ' data-op="' + ui.esc(s.w.op) + '"' : '') + ' transform="translate(' + s.at + ')"><path d="M0-10.5L10.5 8H-10.5Z"/><path class="sign" d="M0-4V2M0 5.2v.01"/></g>';
    }).join('');
  }
  /* Húzás közben az érintett csövek a fenti rétegen (ink.pipes), a várható helyükön látszanak a jelzéseikkel; a régi helyükön addig semmi nem marad belőlük, a
     méretük felirata az elengedésig eltűnik. a.live: ezek a csövek, home: ilyen lenne a terv, ha most elengednék, lay: annak az ET.homeLayout-ja */
  function hidePipes(a, ids) {
    var live = a.live = a.live || {}, on = sceneAt(a.svg).on, fresh = ids.filter(function (id) { return !live[id]; }); if (!fresh.length) return; fresh.forEach(function (id) { live[id] = true; });
    a.svg.querySelectorAll('.hp-pipes [data-pipe], .labels .hp-tag').forEach(function (g) { if (live[g.getAttribute('data-pipe')]) g.classList.add('hf-gone'); });
    a.svg.querySelectorAll('.hp-pipes .hp-warn').forEach(function (g) { if (JSON.parse(g.getAttribute('data-pipes')).every(function (id) { return live[id]; })) g.classList.add('hf-gone'); });
    if (live[on.pipe]) a.svg.querySelectorAll('.hp-pipes .hp-mark').forEach(function (g) { g.classList.add('hf-gone'); });
  }
  function livePipes(a, ids, home, lay) {
    hidePipes(a, ids); lay.home = home; a.ink.pipes = (home.pipes || []).filter(function (c) { return a.live[c.id]; }).map(function (c) { return pipeItem(lay, c); });
  }
  function fitPipes(a) {
    var id = a.fit.id, home = a.base, all = matesOf(a).concat(id), ids = ET.pipesLost(home, function (q) { return all.indexOf(q.id) >= 0; }).map(function (c) { return c.id; }); if (!ids.length || a.ink.pipes) return; // a szobákon kívül az utolsó jó hely marad
    if (a.to) { home = ET.util.clone(home); moveFit(home, id, a.to, a.lay); } livePipes(a, ids, home, a.lay);
  }
  // Szoba és fal húzásakor; a mozduló szobák szerelvényei is a csövük végén látszanak
  function roomPipes(a, lay) {
    var ids = ET.pipesMoved(a.base, a.lay, lay, a.item.room.id), sc = sceneAt(a.svg); if (!ids.length && !a.live) return; ET.keepSquare(a.base, a.lay, a.next, lay, ids); livePipes(a, ids, a.next, lay); a.seen = a.seen || {};
    lay.rooms.forEach(function (it) {
      var o = byId(a.lay.rooms.map(function (x) { return { id: x.room.id, x: x.x, y: x.y }; }), it.room.id), id = it.room.id; if (a.seen[id] || id !== a.item.room.id && o.x === it.x && o.y === it.y) return; a.seen[id] = true;
      (sc.fits || []).forEach(function (q) { if (q.f.room === id) a.svg.querySelectorAll('.labels [data-ft="' + CSS.escape(q.f.id) + '"]' + (q.on ? ', .labels .hf-ring' : '')).forEach(function (g) { g.classList.add('hf-gone'); }); });
    });
    a.ink.fits = (sc.fits || []).filter(function (q) { return a.seen[q.f.room]; }).map(function (q) {
      var f = ET.fittingById(a.next, q.f.id), it = lay.rooms.filter(function (x) { return x.room.id === f.room; })[0]; return { f: f, p: ET.fittingPlace(it, f), bad: q.bad };
    });
  }
  // Hány cső fut egymás mellett: „11 cső” a kötegek legsűrűbb részénél, kettőnél még nem; és hány érkezik az elosztóba
  function bundleTags(sc, spots, S, X, Y, free, taken) {
    var home = ui.plan() && ui.plan().home, html = ''; if (!home || !(sc.pipes || []).length) return '';
    function put(cls, text, list) {
      var w = widthOf(text, '700 11px') + 10, ok = list(w).map(function (p) { return { x: p[0], y: p[1], b: boxAt(p[0], p[1], w, 16) }; }).filter(function (p) { return p.b[0] > 1 && p.b[1] > 1 && p.b[2] < S.w - 1 && p.b[3] < S.h - 1 && free(p.b); })[0]; if (!ok) return; taken.push(ok.b);
      html += '<g class="hp-bundle ' + cls + '" transform="translate(' + ok.x.toFixed(1) + ' ' + ok.y.toFixed(1) + ')"><rect x="' + (0 - w / 2).toFixed(1) + '" y="-8" width="' + w.toFixed(1) + '" height="16" rx="8"/><text>' + text + '</text></g>';
    }
    spots.forEach(function (r) {
      var n = r.q.f.kind === 'eloszto' ? ET.pipesAt(home, r.q.f.id) : 0, a = (r.b[2] - r.b[0]) / 2, h = (r.b[3] - r.b[1]) / 2; if (n < 3) return;
      put('hp-in', n + ' cső', function (w) { var l = []; [4, 14, 26].forEach(function (d) { [[r.q.p.n.x, r.q.p.n.y], [0, -1], [0, 1], [1, 0], [-1, 0]].forEach(function (v) { l.push([r.cx + v[0] * (a + w / 2 + d), r.cy + v[1] * (h + 8 + d)]); }); }); return l; });
    });
    lanesOf(sc.pipes.map(function (q) { return { id: q.c.id, shape: q.shape }; }), X, Y).bundles.filter(function (b) { return b.n > 2; }).sort(function (a, b) { return b.n - a.n; }).forEach(function (b) {
      put('hp-many', b.n + ' cső', function (w) { var l = []; if (b.hi - b.lo < 24) return l; [.5, .3, .7, .15, .85].forEach(function (t) { var u = b.lo + (b.hi - b.lo) * t; [1, -1].forEach(function (s) { var d = s * (b.wide / 2 + 4 + (b.flat ? 8 : w / 2)); l.push(b.flat ? [u, b.at + d] : [b.at + d, u]); }); }); return l; });
    });
    return html;
  }
  /* A csövek mérete és a vezetékeik száma („32 · 12 vez.”) a vonalon, a leghosszabb részeken keresve helyet: a többi felirat, jel és pont már a taken-ben van. Ami nem fér el, nagyítva jelenik meg.
     Előbb mindenki a rövid feliratát kapja meg, a darabszám csak a maradék helyre kerül, így a hosszabb felirat nem szorít ki más csőméretet */
  function boreTags(sc, c, S, X, Y, segs, free, taken, walls) {
    var html = ''; if (!(sc.pipes || []).some(function (q) { return q.c.size || q.c.wires; }) && !HC.on()) return html; taken = taken.slice();
    sc.pipes.forEach(function (q) {
      q.warns.forEach(function (w) { taken.push(boxAt(Number(X(w.x)), Number(Y(w.y)), 22, 20)); });
      if (sc.on.pipe === q.c.id) q.shape.pts.forEach(function (p) { if (p.x !== null) taken.push(boxAt(Number(X(p.x)), Number(Y(p.y)), 18, 18)); });
    });
    if (sc.on.mark) taken.push(boxAt(Number(X(sc.on.mark.x)), Number(Y(sc.on.mark.y)), 20, 20));
    function clear(b) { return free(b) && !taken.some(function (t) { return hits(b, t); }); }
    // a több kör közös csöve elsőbbséget kap; ha a méret nem fér ki a számok mellé, csak a számok
    var tagged = sc.pipes.map(function (q) { return { q: q, tags: HC.quiet(q.c.id, c.k >= .22) ? null : HC.chips(q.c.id) }; }).filter(function (k) { return k.tags && (k.q.c.size || k.q.c.wires || k.tags.length); }); // a kiemelt körön kívül nincs felirat
    tagged.filter(function (k) { return k.tags.length > 1; }).concat(tagged.filter(function (k) { return k.tags.length < 2; })).forEach(function (k) { k.at = k.q.c.size && put(k.q, k.tags, String(k.q.c.size)) || k.tags.length && put(k.q, k.tags, '') || null; });
    tagged.forEach(function (k) { if (!k.q.c.wires) return; if (k.at) taken.splice(taken.indexOf(k.at.b), 1); var at = put(k.q, k.tags, ET.wireTag(k.q.c)); if (at) k.at = at; else if (k.at) taken.push(k.at.b); });
    tagged.forEach(function (k) { if (!k.at) k.at = k.q.c.size && put(k.q, k.tags, ET.wireTag(k.q.c), true) || k.q.c.size && put(k.q, k.tags, String(k.q.c.size), true); }); // a vonal mellett, vezetővonallal
    tagged.forEach(function (k) { if (k.at) html += k.at.html; });
    // text: '' csak a körök számai. { b: a doboza, html }, vagy null, ha nincs hely
    function put(q, tags, text, far) {
      if (!text && !tags.length) return null;
      var got = null, w0 = text ? widthOf(text, '700 10.5px') + 7 : 0, wide = tags.map(function (t) { return Math.max(13, widthOf(t.text, '700 10px') + 6); }), w = w0 + wide.reduce(function (s, v) { return s + v + 1; }, 0) + (tags.length ? text ? 1 : 2 : 0), h = tags.length ? 16 : 14, list = flatSegs(q.shape).filter(function (g) { return !g.gap; }).map(function (g) {
        var l = [Number(X(g.from.x)), Number(Y(g.from.y)), Number(X(g.to.x)), Number(Y(g.to.y))]; return { on: g.on, l: l, len: Math.hypot(l[2] - l[0], l[3] - l[1]) };
      }).filter(function (g) { return g.len >= (far ? 26 : w + (text ? 18 : 8)); }).sort(function (a, b) { return b.len - a.len; }).slice(0, 3);
      [true, false].some(function (alone) { return list.some(function (g) { return [.5, .3, .7].some(function (t) { return (far ? [12, -12, 24, -24, 38, -38] : [0]).some(function (d) { // előbb ott, ahol más cső nem megy át alatta
        var x0 = g.l[0] + (g.l[2] - g.l[0]) * t, y0 = g.l[1] + (g.l[3] - g.l[1]) * t, nx = (g.l[3] - g.l[1]) / g.len, ny = (g.l[0] - g.l[2]) / g.len, r = d ? d + Math.sign(d) * (Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2) : 0, x = x0 + nx * r, y = y0 + ny * r, b = boxAt(x, y, w, h); if (far && (!alone || x0 < 0 || y0 < 0 || x0 > S.w || y0 > S.h || walls.some(function (o) { return hits(b, o); }))) return false; if (b[0] < 1 || b[1] < 1 || b[2] > S.w - 1 || b[3] > S.h - 1 || !clear(b)) return false;
        if (alone && segs.filter(function (s) { return crosses(s, b); }).length > (far ? 0 : 1)) return false; taken.push(b);
        var left = b[0] + (text ? w0 : 1.5), look = HC.pipeLook(q.c.id); got = { b: b, html: (far ? '<path class="hp-lead" d="M' + Math.max(b[0], Math.min(b[2], x0)).toFixed(1) + ' ' + Math.max(b[1], Math.min(b[3], y0)).toFixed(1) + 'L' + x0.toFixed(1) + ' ' + y0.toFixed(1) + '"/>' : '') + '<g class="hp-tag hp-' + g.on + (text && ET.pipeFill(q.c.size, q.c.wires).state === 'nem' ? ' hp-over' : '') + (look.cls ? ' ' + look.cls : '') + '"' + (look.style ? ' style="' + look.style + '"' : '') + ' data-pipe="' + ui.esc(q.c.id) + '"><rect x="' + b[0].toFixed(1) + '" y="' + b[1].toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h + '" rx="4"/>' + (text ? '<text x="' + (tags.length ? b[0] + w0 / 2 : x).toFixed(1) + '" y="' + y.toFixed(1) + '">' + text + '</text>' : '') + tags.map(function (t, i) {
          var at = left; left += wide[i] + 1; return '<g class="hc-in-tag"' + (t.c ? ' style="--hc:var(--hc-' + t.c.color + ')"' : '') + '><rect x="' + at.toFixed(1) + '" y="' + (b[1] + 1.5).toFixed(1) + '" width="' + wide[i].toFixed(1) + '" height="13" rx="3"/><text x="' + (at + wide[i] / 2).toFixed(1) + '" y="' + y.toFixed(1) + '">' + t.text + '</text></g>'; }).join('') + '</g>' }; return true;
      }); }); }); }); return got;
    } return html;
  }
  // A rajzolás közbeni réteg. q: { size, shape, aim: itt az ujj, end: a cél szerelvény helye, from: a kezdő szerelvényé, sel }
  function pipeInk(q, c, S) {
    var P = screenOf(c, S), ring = function (p, cls) { return p ? '<circle class="hp-ring' + cls + '" cx="' + P.X(p.x) + '" cy="' + P.Y(p.y) + '" r="19"/>' : ''; };
    var lanes = q.shape && !(act && act.grip) && drawnPipes.length ? lanesOf(drawnPipes.concat({ id: '', shape: q.shape }), P.X, P.Y).by[''] : null; // az új cső már húzás közben ott látszik, ahová a többi mellé kerül
    return ring(q.from, '') + ring(q.end, ' end') + (q.shape ? pipeLines(q.shape, P.X, P.Y, false, q.size, lanes) + pipeDots(q.shape.pts, P.X, P.Y, q.sel) : '') + (q.aim ? '<circle class="hp-aim" cx="' + P.X(q.aim.x) + '" cy="' + P.Y(q.aim.y) + '" r="10"/>' : '');
  }

  // ---- Melyik cső van az ujj alatt ----
  /* { pipe, pt: a töréspontja, seg: a legközelebbi része, mark: a hely a rajzon, d }, vagy null. A nyitott cső pontjai elöl vannak; egymáson futó csöveknél a
     következő koppintás a másikat választja, ha step igaz. A szerelvényt a hívó nézi: a közelebbi nyer */
  function pickPipe(svg, x, y, step) {
    var S = sizeOf(svg), c = camOf(svg, S), m = pointAt(svg, S, x, y), sel = ui.sheet() && ui.sheet().pipe, list = [], mine, best, near;
    (sceneAt(svg).pipes || []).forEach(function (q) {
      var h = { pipe: q.c.id, pt: null, seg: null, mark: null, d: Infinity }, dot = Infinity;
      flatSegs(q.shape).forEach(function (g) {
        var dx = g.to.x - g.from.x, dy = g.to.y - g.from.y, l = dx * dx + dy * dy, t = l ? Math.min(Math.max(((m.x - g.from.x) * dx + (m.y - g.from.y) * dy) / l, 0), 1) : 0, at = { x: g.from.x + dx * t, y: g.from.y + dy * t }, d = Math.hypot(at.x - m.x, at.y - m.y) * c.k;
        if (d < h.d - 1e-6 || d <= h.d + 1e-6 && l && h.flat) { h.d = d; h.seg = g; h.mark = at; h.t = t; h.flat = !l; }
      });
      q.shape.pts.forEach(function (p) { if (p.x === null || veiled[p.on]) return; var d = Math.hypot(p.x - m.x, p.y - m.y) * c.k; if (d <= (q.c.id === sel ? FINGER : 12) && d < dot) { dot = d; h.pt = p.id; h.dot = d; } });
      if (h.d <= FINGER || h.pt) list.push(h);
    });
    mine = byPipe(list, sel); if (mine && mine.pt) return mine;
    list.forEach(function (h) { if (!best || h.d < best.d) best = h; }); if (!best) return null;
    near = list.filter(function (h) { return h.d <= best.d + 3; }); mine = byPipe(near, sel); if (!mine) return best;
    return step ? near[(near.indexOf(mine) + 1) % near.length] : mine;
  }
  function byPipe(list, id) { return list.filter(function (h) { return h.pipe === id; })[0] || null; }
  /* Ugyanez a többi elemmel összevetve. at: a pick eredménye, hit: a fitHit eredménye. A szerelvény előbbre való, kivéve a nyitott cső közelebbi pontját.
     Az Építés eszközei mellett a fal és a nyílás is; ajtónál, ablaknál a Villany csoportban is csak a pontosan eltalált cső. open: csak a nyitott cső */
  function pipeUnder(svg, x, y, at, hit, open) {
    var h = pickPipe(svg, x, y, !open), own = h && ui.sheet() && ui.sheet().pipe === h.pipe; if (!h || open && !own) return null;
    if (hit && !(own && h.pt && h.dot < hit.d)) return null; if (own && h.pt) return h;
    if (group === 'epites' && !own && at && (at.wall || at.op) || at && at.op && h.d > 11) return null; return h;
  }

  // ---- Rajzolás ----
  function count(d) { return d.runs.reduce(function (n, r) { return n + r.pts.length; }, 0); }
  function below() { return rise.mm === null ? ET.pipeBelow(ui.plan().home) : rise.mm; }
  // Milyen magasan menjen a P megállótól a Q-ig (end: ott a vége; függőleges résznél nem kell magasság): az ET.pipeStep o paramétere, vagy { text, room } ha nem tudható
  function wayOf(home, on, P, Q, end) {
    if (on !== 'fal' || rise.ref === 'szomszed' || end && (P.on !== 'fal' || P.wall === Q.wall && P.at === Q.at)) return { height: null };
    if (rise.ref === 'padlo') return rise.mm === null ? { text: 'Írd be, a padlótól milyen magasan menjen a cső.' } : { height: rise.mm };
    var u = ET.pipeUnder(home, (P.on === 'fal' ? [P.room] : []).concat(Q.room), below()); return u.code ? { text: u.text, room: u.code === 'belmagassag' ? u.room : null } : { height: u.height };
  }
  // Az a szoba, amelynek a belmagassága nélkül nem folytatható a cső a mennyezet alatt
  function askRoom() {
    if (!laid || idle() || surf !== 'fal' || rise.ref !== 'alatt') return null; var home = ui.plan().home, stops = ET.pipeStops(home, laid), P = stops[stops.length - 1];
    return [P.on === 'fal' ? P.room : null, laid.ask].map(function (id) { return id && byId(home.rooms, id); }).filter(function (r) { return r && r.height === null; })[0] || null;
  }
  function laidShape(home, lay, d, to) { return ET.pipeShape(home, { a: d.a, b: to || null, runs: d.runs }, lay); }
  /* Az imént rajzolt cső elkészült, az eszköz bekapcsolva marad. laid.a ilyenkor a hub (ET.nextHub): a következő, még be nem csövezett szerelvényre koppintva onnan megy oda a cső; ami már össze van kötve vele, az új kezdőpont */
  function idle() { return !!laid && !!laid.last && !laid.back.length; }
  function laidInk(from) { var p = ui.plan(), lay = layout(p), d = { a: from || laid.a, runs: laid.runs }; return { outs: [], dims: [], guides: [], pipe: { size: bore, shape: laidShape(p.home, lay, d), from: ET.pipeSpot(lay, ET.fittingById(p.home, d.a)) } }; }
  function laidText() {
    var p = ui.plan(), n = count(laid), r = askRoom(); if (r) return '<span class="over">Hiányzik a belmagasság: ' + ui.esc(label(p, r)) + '.</span> Írd be a „?” mezőbe.'; if (n) return '<span>Eddig <b>' + about(laidShape(p.home, layout(p), laid).known) + '</b></span> Következő pont, vagy a végén szerelvény.';
    return idle() ? '<span>Kész: <b>' + about(laid.len) + '</b></span> Tovább innen: ' + ui.esc(ET.fittingName(ET.fittingById(p.home, laid.a))) + '. Hová menjen a következő?' : 'Innen indul: ' + ui.esc(ET.fittingName(ET.fittingById(p.home, laid.a))) + '. Koppints tovább.';
  }
  // Ami a rajzoláskor derül ki: az első hiba szövege, vagy ''. A félkész végről nem szól
  function wrong(shape) { var e = shape.issues.filter(function (x) { return !QUIET[x.code] && x.code !== 'nulla' && x.level === 'error'; })[0] || shape.issues.filter(function (x) { return x.code === 'magassag'; })[0]; return e ? '<small class="over">' + ui.esc(upper(e.text.split('. ')[0].replace(/\.$/, ''))) + '</small>' : ''; }
  // d: a félkész cső, was: mennyi volt eddig
  function sayPipe(shape, was, more) { say('<b>' + about(shape.known) + '</b>' + (wrong(shape) || '<small>' + (was === null ? '' : '+' + about(Math.max(0, shape.known - was)) + ' ') + more + '</small>')); }
  function aimOn(a, on, p, near) { return ET.aimPipe(a.base, a.lay, on, p, { snap: snapOn, tol: a.tol, reach: BAND / camOf(a.svg, sizeOf(a.svg)).k, near: near, prefer: near.map(function (q) { return q && q.wall; }) }); }
  function stepPipe(a, p, x, y) {
    var hit = pickFit(a.svg, x, y), f = hit && hit.q.f, on = surf, way, got, was, d, stops, step, from; a.start = a.end = a.next = a.stop = null;
    from = f && idle() && ET.nextStart(a.base, laid.a, f.id); // a dobozból tovább, visszalépés nélkül
    if (!laid || idle() && !from) {
      if (!hit && a === ghost && pipeUnder(a.svg, x, y, null, null)) { say('<b>Cső</b><small>koppintva a lapja, húzva odébb tolható</small>'); return; }
      if (!f) { say(ET.fittings(a.base).length > 1 ? 'Előbb a kezdő szerelvényre koppints.' : 'Előbb tegyél le legalább két szerelvényt.', true); return; }
      a.start = f.id; a.ink.pipe = { from: ET.pipeSpot(a.lay, f) }; say('<b>' + ui.esc(ET.fittingName(f)) + '</b><small>innen indul</small>'); return;
    }
    d = { a: from || laid.a, runs: laid.runs }; was = laidShape(a.base, a.lay, d).known; a.ink.pipe = laidInk(d.a).pipe; stops = ET.pipeStops(a.base, d);
    if (f && f.id === laid.a) { say(count(laid) ? 'Ide nem érkezhet: innen indult a cső.' : '<b>' + ui.esc(ET.fittingName(f)) + '</b><small>innen indul</small>', !!count(laid)); return; }
    if (f) {
      if (f.on !== 'fal') on = 'fodem'; // a mennyezeti szerelvényhez csak a födémben lehet érkezni
      way = wayOf(a.base, on, stops[stops.length - 1], f, true); if (way.text) { a.stop = way; say(ui.esc(way.text), true); return; }
      step = goOn(a, d, on, f, true, way); if (step.text) return;
      d.runs = step.runs; a.end = { a: d.a, b: f.id, runs: d.runs, other: step.other }; a.ink.pipe.shape = laidShape(a.base, a.lay, d, f.id); a.ink.pipe.end = ET.pipeSpot(a.lay, f); a.end.len = a.ink.pipe.shape.known;
      sayPipe(a.ink.pipe.shape, null, ui.esc(ET.fittingName(f)) + (on !== surf ? ', ' + SURF[on].on : '') + ' a vége'); return;
    }
    got = aimOn(a, on, p, [stops[stops.length - 1]]); if (!got) { say('Itt nincs szoba. Koppints egy szobába vagy a falára.', true); return; }
    way = wayOf(a.base, on, stops[stops.length - 1], got.place); if (way.text) { a.stop = way; say(ui.esc(way.text), true); return; }
    step = goOn(a, d, on, got.place, false, way); if (step.text) return; if (!step.runs) { say('Húzd odébb a következő pontig.'); return; }
    a.next = d.runs = step.runs; a.other = step.other; got.place = step.place; a.ink.pipe.shape = laidShape(a.base, a.lay, d); a.ink.pipe.aim = ET.pipeSpot(a.lay, Object.assign({ on: on }, got.place)); a.ink.guides = got.guides;
    var h = ET.pipeLevel(a.base, d); sayPipe(a.ink.pipe.shape, was, on === 'fal' ? wallNo(find(ui.plan(), got.place.room), got.place.wall) + '. fal' + (rise.ref === 'alatt' ? ', mennyezet alatt ' + cm(below()) : h === null ? '' : ', ' + cm(h) + ' magasan') : SURF[on].on);
  }
  // A következő szakasz; ha nem egyértelmű, merre menjen, kiírja, és semmi nem kerül a rajzra
  function goOn(a, d, on, to, end, way) {
    var step = ET.pipeStep(a.base, d, on, to, end, Object.assign({ straight: floor() === 'egyenes', lay: a.lay, far: true }, way)); if (step.text) { a.stop = { text: step.text }; say(ui.esc(step.text), true); } return step;
  }
  // A „Másik út” gomb: a legutóbb rajzolt szakasz a másik irányban vagy a másik töréssel. A kész csőnél a rajzolással egy visszavonási lépés
  function canTurn() { return !!laid && !!(laid.back.length ? laid.other : laid.turn && pipeById(laid.last) && JSON.stringify(pipeById(laid.last).runs) === laid.turn.now); }
  function turnLaid() {
    if (!canTurn()) return; var was, c, res; if (laid.back.length) { was = laid.runs; laid.runs = laid.other; laid.other = was; paintTools(); repaint(); return; }
    c = pipeById(laid.last); was = c.runs; res = pipeCommit(function (p) { return ET.turnPipe(p.home, laid.last, laid.turn.runs); }, laid.turn.key); if (!res.ok) { hint(res.text); return; }
    laid.turn.runs = was; laid.turn.now = JSON.stringify(res.pipe.runs); laid.len = ET.pipeShape(ui.plan().home, res.pipe).known; ui.render();
  }
  // Lebegő toll, egér: merre menne a következő szakasz, ha most koppintana. q: null, ha nincs a rajz fölött
  function ghostTo(svg, q) {
    if (!q || !laid || idle() || mode() !== 'cso') { if (ghost) { ghost = null; paintTools(); var el = document.querySelector('#app .hd-say'); if (el) el.classList.remove('live', 'bad'); if (svg) drawInk(svg); } return; }
    if (!ghost || ghost.svg !== svg) { newAct('pipe', svg, q.x, q.y); ghost = act; } act = ghost; ghost.ink = { outs: [], dims: [], guides: [], dots: [] };
    try { stepPipe(ghost, pointAt(svg, sizeOf(svg), q.x, q.y), q.x, q.y); } finally { act = null; } drawInk(svg);
  }
  function donePipe(a) {
    var res, home = ui.plan().home, f, data; boreOpen = false;
    if (!laid || idle() && !a.end) {
      if (!a.start) { hint(ET.fittings(home).length > 1 ? PIPE_TOOL.say : 'A cső két szerelvény között megy. Előbb tedd le a helyére az elosztót és a dugaljat.'); return null; }
      f = ET.fittingById(home, a.start); laid = { a: a.start, runs: [], back: [], prev: laid, hub: laid && laid.hub }; if (f.on !== 'fal') setSurf('fodem');
    } else if (a.end) {
      data = { a: a.end.a, b: a.end.b, runs: a.end.runs }; if (bore !== null) data.size = bore; if (data.runs.some(function (r) { return r.on === 'aljzat'; })) data.way = floor();
      var key = 'hpturn' + ++turns; res = pipeCommit(function (p) { return ET.addPipe(p.home, data); }, key); if (!res.ok) { hint(res.text); return null; }
      home = ET.nextHub(ui.plan().home, laid.hub, data.a, data.b); laid = { a: home, hub: home, runs: [], back: [], prev: laid, last: res.pipe.id, len: a.end.len, turn: a.end.other && { runs: a.end.other, key: key, now: JSON.stringify(res.pipe.runs) } };
    } else if (a.next) { laid.back.push(laid.runs); laid.runs = a.next; laid.other = a.other; laid.told = false; }
    else if (a.stop) { laid.ask = a.stop.room; hint(a.stop.text); }
    ui.render(); return null;
  }
  /* A rajzolt cső mérete. Ha eddig nem volt megválaszolva, a most rajzolt, kész csövekre is vonatkozik: az ő méretüket kérdeztük */
  function setBore(mm) {
    var asked = bore === null, done = [], d = laid; bore = mm; boreOpen = false; ui.store.set('et.pipesize', mm);
    for (; asked && mm !== null && d; d = d.prev) { var c = d.last && pipeById(d.last); if (c && c.size === undefined) done.push(c.id); }
    if (done.length) { ui.commitOp(function (p) { return { ok: ET.setPipeSize(p.home, done, mm) > 0 }; }); hint((done.length > 1 ? 'A most rajzolt ' + done.length + ' cső' : 'A most rajzolt cső') + ' mérete is ' + mm + ' mm. Visszavonható.'); }
    repaint(); ui.render();
  }
  function setSurf(on) { surf = on; veiled[on] = false; }
  function backPipe() {
    if (!laid) return; var last = laid.last, prev = laid.prev;
    laid.other = null; if (laid.back.length) laid.runs = laid.back.pop();
    else if (last && pipeById(last)) { laid = prev; ui.commitOp(function (p) { return { ok: ET.removePipe(p.home, last) }; }); }
    else laid = prev || null;
    paintTools(); repaint(); ui.render();
  }
  // Más eszközre, nézetre váltáskor: a félkész cső megmarad, de nincs a tervben, erről szólunk
  function leavePipe() { if (!laid) return; if (count(laid)) hint('A félkész cső még nincs a tervben, mert a vége nem ért szerelvényhez. A Cső eszközzel folytathatod.'); else { laid = null; rise = RISE; } }
  function hasStops(home, d) { return !!ET.fittingById(home, d.a) && d.runs.every(function (r) { return r.pts.every(function (q) { var room = byId(home.rooms, q.room); return room && (!q.wall || byId(room.walls, q.wall)); }); }); }
  // Visszavonás és törlés után: a félkész cső az utolsó meglévő állapotból folytatható
  function checkLaid() {
    var home = ui.plan().home || { rooms: [] }, had = laid && count(laid); function gone(d) { return !!d && !!d.last && !byId(home.pipes || [], d.last); }
    while (laid && (gone(laid) || !laid.last && !laid.back.length && gone(laid.prev))) laid = laid.prev; // a még üres új kezdőpont mögül is
    if (laid && !hasStops(home, laid)) { laid = null; if (had) hint('A félkész cső megszűnt, mert törölted, amin áthaladt vagy ahonnan indult.'); }
  }
  // Módosítás; ha egy cső emiatt lett hibás, szólunk, de nem javítjuk magától
  function pipeCommit(fn, key) {
    var was = {}, fresh; pipeErrors(ui.plan().home).forEach(function (e) { was[e.id] = true; }); var res = ui.commitOp(fn, key); if (!res.ok) return res;
    fresh = pipeErrors(ui.plan().home).filter(function (e) { return !was[e.id]; });
    if (fresh.length) setTimeout(function () { ui.toast('Figyelem! ' + fresh[0].text + (fresh.length > 1 ? ' És még ' + (fresh.length - 1) + '.' : ''), 7000); }, 0); return res;
  }

  // Két szerelvény közé a szokásos úton menő cső, a hiányzó cső pótlásához (js/home-pull-ui.js). A hiba szövege, vagy ''
  function joinPipe(a, b) {
    var p = ui.plan(), lay = layout(p), B = ET.fittingById(p.home, b), step = ET.home3dStep(p.home, { a: a, runs: [] }, B, { below: below(), straight: floor() === 'egyenes', lay: lay }), data, res; if (step.text) return step.text;
    data = { a: a, b: b, runs: ET.pipeUntangle(p.home, lay, { a: a, b: b, runs: step.runs }) }; if (bore !== null) data.size = bore; if (data.runs.some(function (r) { return r.on === 'aljzat'; })) data.way = floor(); res = pipeCommit(function (p) { return ET.addPipe(p.home, data); }); return res.ok ? '' : res.text;
  }

  // ---- Pont húzása ----
  function gripPipe(h, x, y) {
    var a = act, S = sizeOf(a.svg), m = pointAt(a.svg, S, x, y), q = h.pt && pipeStop(h.pipe, h.pt), at = q ? ET.pipeSpot(a.lay, q) : h.mark; a.kind = 'pipemove'; a.grip = h; a.pt = h.pt; a.line = h.pt ? null : ET.pipeLine(a.base, pipeById(h.pipe), h.seg.slot, h.seg.on, a.lay); a.stuck = !h.pt && (h.seg.on === 'fal' || !!h.flat); a.off = at ? { x: at.x - m.x, y: at.y - m.y } : { x: 0, y: 0 };
    hidePipes(a, [h.pipe]);
  }
  function pipeStop(id, pt) { var c = pipeById(id); return c && byId(ET.pipeStops(ui.plan().home, c), pt); }
  // Egy részen beszúrt pont helye: a falban a rész ottani magasságában
  function spotOn(home, lay, c, h) {
    var g = h.seg, got = ET.aimPipe(home, lay, g.on, h.mark, { snap: false, grid: 1, reach: Infinity, prefer: ET.pipeStops(home, c).map(function (s) { return s.wall; }) }); if (!got) return null;
    if (g.on === 'fal') got.place.height = g.from.z === null || g.to.z === null ? null : Math.round(g.from.z + (g.to.z - g.from.z) * h.t); return got.place;
  }
  function stepPipeMove(a, p) {
    var h = a.grip, home = Object.assign({}, a.base, { pipes: a.base.pipes.slice() }), c = byId(home.pipes, h.pipe), pt = h.pt, res, stops, k, got, to = { x: p.x + a.off.x, y: p.y + a.off.y };
    a.ink.pipe = { size: c.size, shape: ET.pipeShape(home, a.res || c, a.lay), sel: a.pt };
    if (!a.far) { say('<b>' + about(a.ink.pipe.shape.known) + '</b><small>' + (pt ? 'húzd a pontot a helyére' : a.stuck ? 'a falban' : 'húzd odébb a csövet') + '</small>'); return; }
    if (a.stuck) { say('Ez a rész a falban fut. A magassága a lapján írható át.', true); return; }
    if (a.line) { stepPipeLine(a, home, c, to); return; }
    if (!pt) { k = spotOn(home, a.lay, c, h); res = k && ET.addPipePoint(home, c.id, h.seg.slot, k, h.seg.on); if (!res || !res.ok) return; pt = res.point.id; c = res.pipe; }
    stops = ET.pipeStops(home, c); k = stops.map(function (s) { return s.id; }).indexOf(pt); got = aimOn(a, stops[k].on, to, [stops[k - 1], stops[k + 1]]); if (!got) { say('Itt nincs szoba.', true); return; }
    res = ET.dragPipePoint(home, c.id, pt, got.place, a.lay); if (!res.ok) { say(ui.esc(res.text), true); return; }
    a.res = res.pipe; a.pt = pt; a.ink.pipe = { size: c.size, shape: ET.pipeShape(home, res.pipe, a.lay), sel: pt, aim: ET.pipeSpot(a.lay, Object.assign({ on: stops[k].on }, got.place)) }; a.ink.guides = got.guides; sayPipe(a.ink.pipe.shape, null, SURF[stops[k].on].on);
  }
  // Az egyenes rész merőlegesen tolódik, a szomszédos részek követik; csak erre a tengelyre igazodik
  function stepPipeLine(a, home, c, to) {
    var h = a.grip, k = a.line.axis === 'x' ? 'y' : 'x', got, spot, res; to[a.line.axis] = h.mark[a.line.axis]; got = aimOn(a, h.seg.on, to, a.line.near); if (!got) { say('Itt nincs szoba.', true); return; }
    spot = ET.pipeSpot(a.lay, Object.assign({ on: h.seg.on }, got.place)); res = ET.dragPipeLine(home, c.id, h.seg.slot, h.seg.on, spot[k], a.lay); if (!res.ok) { say(ui.esc(res.text), true); return; }
    a.res = res.pipe; a.ink.pipe = { size: c.size, shape: ET.pipeShape(home, res.pipe, a.lay) }; a.ink.guides = got.guides.filter(function (g) { return g.axis === a.line.axis; }); sayPipe(a.ink.pipe.shape, null, SURF[h.seg.on].on);
  }
  function donePipeMove(a) {
    var s = ui.sheet(); if (!a.far || a.stuck) return pipeSheet(a.grip); if (!a.res) return null;
    pipeCommit(function (p) { var i = p.home.pipes.map(function (c) { return c.id; }).indexOf(a.res.id); if (i < 0 || JSON.stringify(p.home.pipes[i]) === JSON.stringify(a.res)) return { ok: false }; p.home.pipes[i] = a.res; return { ok: true }; });
    if (s && s.pipe === a.res.id) { s.pt = a.pt; s.mark = null; s.bad = {}; s.why = {}; } return follow(pipeSheet({ pipe: a.res.id, pt: a.pt }));
  }
  // Az Építés eszközei mellett csak a pontosan eltalált cső, különben a szoba.
  // A nyitott cső pontja rögtön húzható; máshol nyomva tartás után, egérrel és tollal (now) az első mozdulatra. 'now': az ujj innen már csak húzhat, true: vár
  function pipeGrab(svg, x, y, at) {
    var h = pipeUnder(svg, x, y, at, null); if (!h || ownPipe(h)) return h; h = group === 'villany' || h.pt || h.d <= TIP ? pickPipe(svg, x, y) : null;
    return h && !h.pt && h.seg.on === 'fal' && at && (at.wall || at.op) ? null : h; // a falban futó rész nem tolható: ott a fal vagy a nyílás mozdul, koppintva a cső lapja nyílik
  }
  function ownPipe(h) { return !!ui.sheet() && ui.sheet().pipe === h.pipe; }
  function waitPipe(svg, x, y, h, now, start) {
    now = now || ownPipe(h) && h.pt;
    function go() {
      dropWait(); if (!svg.isConnected) return; if (start) start(); if (!roomy()) freeCam(svg); newAct('pipemove', svg, x, y); gripPipe(h, x, y); sheetAway(true); svg.classList.add('hd-on'); if (!now && navigator.vibrate) { try { navigator.vibrate(15); } catch (er) { /* nem kritikus */ } } stepDraw(x, y);
    }
    grabWait = { x: x, y: y, timer: now ? null : setTimeout(go, HOLD_MS), go: now ? go : null }; return now ? 'now' : true;
  }

  // ---- A sáv alatti sor ----
  // Rajzoláskor a felület és a falban a magasság; Kijelölésnél, ha van cső, melyik felület látszik. Ez a jelmagyarázat is
  function pipeKinds(t) {
    var home = ui.plan().home, keys = Object.keys(SURF); if (t !== 'cso' && !(home && home.pipes && home.pipes.length)) return t === '3d' && HC.pill() ? '<div class="hf-kinds hp-kinds">' + HC.pill() + '</div>' : '';
    if (t !== 'cso') return '<div class="hf-kinds hp-kinds" role="group" aria-label="Melyik cső látszik">' + keys.map(function (k) { return '<button type="button" role="switch" data-act="hpshow" data-v="' + k + '" data-key="hpshow:' + k + '" aria-checked="' + !veiled[k] + '">' + sample(k) + '<span>' + SURF[k].name + '</span></button>'; }).join('') + (t === '3d' ? HC.pill() : '') + '</div>';
    return '<div class="hp-top"><div class="hf-kinds hp-kinds" role="radiogroup" aria-label="Hol megy a cső">' + keys.map(function (k) { return '<button type="button" role="radio" data-act="hpon" data-v="' + k + '" data-key="hpon:' + k + '" aria-checked="' + (surf === k) + '">' + sample(k) + '<span>' + SURF[k].name + '</span></button>'; }).join('') + (surf === 'aljzat' ? bendSeg() : '') +
      borePill() + '</div><div class="hp-bores' + (bore === null ? ' hp-want' : '') + (boreOpen ? ' hp-open' : '') + '"><b>' + (bore === null ? 'Hányas cső?' : 'Csőméret') + '</b>' + sizeSeg('hpbore', 'room:hp:bore', bore) + '</div></div>' + (surf === 'fal' ? liftRow(home) : '');
  }
  // Az aljzatban 90 fokban vagy egyenesen, átlósan is; a felületek sorában, hogy telefonon ne kelljen még egy sor
  function bendSeg() {
    return '<div class="hp-bend" role="radiogroup" aria-label="Hogyan megy a cső az aljzatban">' + [['derek', '90 fok'], ['egyenes', 'Egyenes']].map(function (x) { return '<button type="button" role="radio" data-act="hpfloor" data-v="' + x[0] + '" data-key="hpfloor:' + x[0] + '" aria-checked="' + (floor() === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
  }
  // A méretek egy koppintásra, mellettük a saját méret mezője. mm: a mostani, null: nincs megadva
  function sizeSeg(act, key, mm, bad) {
    var own = bad !== undefined || mm !== null && ET.PIPE_SIZES.indexOf(mm) < 0;
    return '<div class="hp-size" role="group" aria-label="Csőméret, mm">' + ET.PIPE_SIZES.map(function (v) { return '<button type="button" data-act="' + act + '" data-v="' + v + '" data-key="' + act + ':' + v + '" aria-pressed="' + (v === mm) + '" aria-label="' + v + ' mm">' + v + '</button>'; }).join('') +
      '<label class="hp-own' + (own ? ' on' : '') + (bad !== undefined ? ' bad' : '') + '"><input data-key="' + key + '" inputmode="numeric" autocomplete="off" placeholder="saját" aria-label="Saját csőméret, mm" value="' + ui.esc(bad !== undefined ? bad : own ? mm : '') + '"><i>mm</i></label></div>';
  }
  // Kis képernyőn a méretek sora helyett: a mostani méret, koppintásra nyílik a sor. A CSS dönti el, hol látszik
  function borePill() { return '<button type="button" class="hp-pill' + (bore === null ? ' hp-want' : '') + '" data-act="hpsizes" data-key="act:hpsizes" aria-expanded="' + boreOpen + '" aria-label="Csőméret' + (bore === null ? ', még nincs megadva' : ': ' + bore + ' mm') + '">' + (bore === null ? 'Méret?' : bore + '<i>mm</i>') + '</button>'; }
  // A beírt csőméret mm-ben; null: üres, undefined: nem értelmezhető
  function readSize(v) { v = v.trim().replace(/\s*mm$/i, ''); if (!v) return null; var mm = /^\d+$/.test(v) ? ET.pipeSizeOf(Number(v)) : null; return mm === null ? undefined : mm; }
  var SIZE_HELP = 'A csőméretet milliméterben írd, egész számmal, például 63.';
  // A fali cső magassága rajzoláskor: honnan mérve, és mennyi. Ha a belmagasság hiányzik, annak a helye
  function liftRow(home) {
    var r = askRoom(), h = rise.ref === 'alatt' ? below() : rise.ref === 'padlo' ? rise.mm : laid ? ET.pipeLevel(home, laid) : null, none = rise.ref === 'szomszed' && !laid;
    function field(key, name, mm, pre) { return '<label class="hp-level' + (mm === null ? ' need' : '') + (pre ? ' hp-ask' : '') + '">' + (pre ? '<b>' + pre + '</b>' : '') + '<input data-key="room:hp:' + key + '" inputmode="decimal" autocomplete="off" placeholder="?" aria-label="' + ui.esc(name) + '" value="' + (mm === null ? '' : tall(mm)) + '"><i>cm</i></label>'; }
    return '<div class="hp-lift"><div class="hp-from" role="radiogroup" aria-label="A fali cső magassága">' + [['alatt', 'Mennyezet alatt'], ['padlo', 'Padlótól'], ['szomszed', 'Szerelvénynél']].map(function (x) {
      return '<button type="button" role="radio" data-act="hplift" data-v="' + x[0] + '" data-key="hplift:' + x[0] + '" aria-checked="' + (rise.ref === x[0]) + '"' + (x[0] === 'szomszed' ? ' aria-label="A szomszédos szerelvény magasságán"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>' +
      (r ? field('room', 'Belmagasság, ' + label(ui.plan(), r) + ', cm', null, 'Belmag.') : none ? '' : field('run', rise.ref === 'alatt' ? 'A mennyezet alatt, cm' : 'A kész padlótól, cm', h)) + '</div>';
  }

  // ---- A cső lapja ----
  function pipeSheet(h) { var home = ui.plan().home, f = ET.fittingById(home, pipeById(h.pipe).a); return { kind: 'pipe', mini: true, pipe: h.pipe, id: f.room, pt: h.pt || null, mark: h.pt ? null : h.mark || null }; }
  function openPipe(h) { var s; if (!pipeById(h.pipe)) return; s = pipeSheet(h); openS(s); freeCam(planSVG()); ui.now(); reveal(s); }
  // A lap ne takarja el a kiválasztott pontot; ha nincs, a cső legalját
  function revealPipe(svg, s, S, c, q) {
    var me = (sceneAt(svg).pipes || []).filter(function (x) { return x.c.id === s.pipe; })[0], pts, low, top; if (!me) return;
    pts = s.mark ? [s.mark] : me.shape.pts.filter(function (p) { return p.id === s.pt && p.x !== null; }); if (!pts.length) pts = flatSegs(me.shape).reduce(function (l, g) { return l.concat(g.from, g.to); }, []);
    pts = pts.map(function (p) { return { x: S.left + S.w / 2 + (p.x - c.x) * c.k, y: S.top + S.h / 2 + (p.y - c.y) * c.k }; }).filter(function (p) { return p.x > q.left && p.x < q.right; }); if (!pts.length) return;
    low = Math.max.apply(null, pts.map(function (p) { return p.y; })) + 34 - q.top; top = Math.min.apply(null, pts.map(function (p) { return p.y; })) - S.top - 34; low = Math.min(low, top); if (low > 0) { slideUp(svg, low / c.k); }
  }
  function pipeTodos(home, lay) {
    return (home.pipes || []).reduce(function (l, c) {
      var ids = [c.a, c.b]; return l.concat(ET.pipeIssues(home, c, lay).filter(function (e) { return !/^(belmagassag|vastagsag|kulon|szint)$/.test(e.code) && ids.indexOf(e.pt) < 0; }) // ezek a szobánál, a kötésnél, a szerelvénynél már szerepelnek
        .map(function (e) { return { level: e.level, title: 'Cső, ' + ET.pipeName(home, c), text: e.text, pipe: c.id, pt: e.pt, focus: e.code === 'magassag' ? 'room:hp:height' : null }; }));
    }, []).concat(sizeTodo(home));
  }
  // Egy sor az összes méret nélküli csőre; az elsőre visz
  function sizeTodo(home) {
    var l = (home.pipes || []).filter(function (c) { return c.size === undefined; }); if (!l.length) return [];
    return [{ level: 'warn', title: l.length > 1 ? 'Csőméret, ' + l.length + ' cső' : 'Cső, ' + ET.pipeName(home, l[0]), text: 'nincs megadva a mérete.' + (l.length > 1 ? ' Az elsőt nyitja meg.' : ''), pipe: l[0].id, pt: null, focus: null, own: true }];
  }
  // Nyomvonal-ajánlások (js/home-route.js): csendes lista, nem hiba és nem teendő
  function tips(home, c, lay, shape) { var l = ET.routeTips(home, c, lay, ui.settings().rules, shape); return l.length ? '<div class="hp-tips"><b>Ajánlás</b>' + l.map(function (t) { return '<p>' + ui.esc(t.text) + '</p>'; }).join('') + '</div>' : ''; }
  function pipeView(p, s) {
    var c = pipeById(s.pipe), lay, shape, q, run; if (!c) return null; editing = s; lay = layout(p); shape = ET.pipeShape(p.home, c, lay); q = s.pt && byId(ET.pipeStops(p.home, c), s.pt); if (!q) s.pt = null; run = q && q.on;
    return {
      head: head('Cső · ' + (shape.len === null ? '?' : about(shape.len)), shape.len === null ? shape.known ? 'az ismert rész ' + about(shape.known) : '' : 'ráhagyással ' + about(ET.withSpare(p.home, shape.len))),
      body: '<p class="hp-ends">' + ui.esc(ET.pipeName(p.home, c)) + '</p><div class="hp-sum' + (HC.tinted() ? ' hc-sum' : '') + '">' + Object.keys(SURF).filter(function (k) { return shape.by[k] !== 0; }).map(function (k) { return '<span>' + sample(k) + SURF[k].name + ' <b>' + (shape.by[k] === null ? '?' : about(shape.by[k])) + '</b></span>'; }).join('') + '</div>' + sizeRow(p, s, c) + HW.block(p, s, c, shape.len) + HV.pipeRows(p, c) + HC.pipeRow(p, c) +
        alerts(shape.issues.reduce(function (l, e) { var o = l.filter(function (x) { return x.said === e.text; })[0]; if (o) o.text = e.text.replace(/\.$/, '') + ' (' + ++o.n + ' helyen).'; else l.push({ level: e.level, text: e.text, said: e.text, n: 1 }); return l; }, [])) + tips(p.home, c, lay, shape) + (q ? segR('Töréspont', 'room:hp:on', run, Object.keys(SURF).map(function (k) { return { v: k, t: SURF[k].name }; })) : '') +
        squareRow(p, c, lay) + (run === 'fal' ? pointRow(p, s, q) : q ? '' : wayRow(p, c, lay) + levelRows(p, s, c)) + fitWhy(s),
      foot: '<div class="hs-foot hp-foot"><button type="button" class="btn del" data-act="hpdel" data-key="act:hpdel">' + ui.ic('trash', 'sm') + ' Cső törlése</button>' +
        (q ? '<button type="button" class="btn" data-act="hpptdel" data-key="act:hpptdel">' + ui.ic('x', 'sm') + ' Pont törlése</button>' : s.mark ? '<button type="button" class="btn primary" data-act="hpadd" data-key="act:hpadd">' + ui.ic('plus', 'sm') + ' Pont ide</button>' : '') + '</div>'
    };
  }
  function wayRow(p, c, lay) { return c.runs.some(function (r) { return r.on === 'aljzat'; }) ? segR('Az aljzatban', 'room:hp:way', ET.pipeWay(p.home, c, lay), [{ v: 'derek', t: '90 fok' }, { v: 'egyenes', t: 'Egyenes' }]) : ''; }
  // Átlós csőnél: ez az egy, vagy a lakás összes átlós csöve egyszerre
  function skewed(p, lay) { return p.home.pipes.filter(function (c) { return ET.pipeSkew(p.home, c, lay); }); }
  function squareRow(p, c, lay) {
    if (!ET.pipeSkew(p.home, c, lay)) return ''; var all = skewed(p, lay).length;
    return '<div class="hp-square"><button type="button" class="btn" data-act="hpsquare" data-key="act:hpsquare">Igazítás 90 fokba</button>' + (all > 1 ? '<button type="button" class="btn" data-act="hpsquare" data-v="mind" data-key="act:hpsquareall">Mind a ' + all + ' átlós cső</button>' : '') + '</div>';
  }
  // ids igazítása egy lépésben
  function squareUp(ids) {
    var left = 0, res = pipeCommit(function (p) {
      var was = JSON.stringify(p.home.pipes), lay = layout(p); ids.forEach(function (id) { var r = ET.squarePipe(p.home, id, lay); if (!r.ok || r.left) left++; }); return { ok: JSON.stringify(p.home.pipes) !== was };
    });
    hint(left ? (ids.length > 1 ? left + ' csőnél' : 'Egy részen') + ' nem egyértelmű, merre menjen. Tegyél oda egy közbülső pontot.' : (ids.length > 1 ? ids.length + ' cső' : 'A cső') + ' 90 fokba igazítva. Visszavonható.'); return res;
  }
  function sizeRow(p, s, c) {
    var mm = c.size === undefined ? null : c.size, near = mm === null ? [] : ET.pipesUnsized(p.home, c.id);
    return row('Csőméret', sizeSeg('hpsize', 'room:hp:size', mm, s.bad && s.bad['room:hp:size']), { cls: 'hp-sizerow' + (mm === null ? ' need' : ''), sub: mm === null ? 'nincs megadva' : c.follow ? 'magától, a vezetékekhez' : '', warn: mm === null }) +
      (c.wires && !c.follow && ET.pipeFill(null, c.wires).to ? '<div class="offer hf-offer"><button type="button" class="chip" data-act="hpfit" data-key="act:hpfit">' + ET.pipeFill(null, c.wires).to + ' mm <small>a vezetékekhez, és velük együtt változik</small></button></div>' : '') +
      (near.length ? '<div class="offer hf-offer"><button type="button" class="chip" data-act="hpspread" data-key="act:hpspread">' + mm + ' mm <small>a kapcsolódó, méret nélküli ' + (near.length > 1 ? near.length + ' csőre' : 'csőre') + ' is</small></button></div>' : '');
  }
  function sizeTo(s, mm) {
    s.bad = {}; s.why = {}; ui.commitOp(function (p) { return { ok: ET.setPipeSize(p.home, [s.pipe], mm) > 0 }; });
    if (bore === null && mm !== null) { bore = mm; ui.store.set('et.pipesize', mm); } ui.render(); // a kérdés ezzel meg van válaszolva
  }
  function refRow(ref) { return segR('Honnan mérve', 'room:hp:ref', ref, [{ v: 'alatt', t: 'Mennyezettől' }, { v: 'padlo', t: 'Padlótól' }]); }
  // Egy fali töréspont magassága
  function pointRow(p, s, q) {
    var r = find(p, q.room), ref = s.ref || 'padlo', mm = ref === 'padlo' ? q.height : r && r.height !== null && q.height !== null ? r.height - q.height : null;
    return row('Magasság', box(s, 'Magasság', 'room:hp:height', mm, mm === null ? '' : tall(mm), 'cm'), { sub: ref === 'padlo' ? 'a kész padlótól' : r && r.height === null ? 'hiányzik a belmagasság' : 'a mennyezet alatt', warn: ref !== 'padlo' && r && r.height === null }) + refRow(ref);
  }
  // Az egész cső magassága a falban
  function levelRows(p, s, c) {
    var L = ET.pipeHeight(p.home, c), end, ref, mm, lacks, base = ET.pipeBelow(p.home), chips = ''; if (!L) return '';
    lacks = L.rooms.map(function (id) { return find(p, id); }).filter(function (r) { return r && r.height === null; })[0]; ref = s.ref || (lacks ? 'padlo' : 'alatt'); mm = ref === 'padlo' ? L.height : L.under;
    end = [c.a, c.b].map(function (id) { return ET.fittingById(p.home, id); }).filter(function (f) { return f && f.on === 'fal' && f.height !== null; })[0];
    if (!lacks && L.under !== base) chips += '<button type="button" class="chip" data-act="hpbase" data-key="act:hpbase">' + cm(base) + ' <small>a mennyezet alatt</small></button>';
    if (end && L.height !== end.height) chips += '<button type="button" class="chip" data-act="hplevel" data-mm="' + end.height + '" data-key="act:hplevel">' + cm(end.height) + ' <small>' + ui.esc(ET.fittingName(end).toLowerCase()) + ' magassága</small></button>';
    return row('Magasság a falban', box(s, 'Magasság a falban', 'room:hp:level', mm, mm === null ? '' : tall(mm), 'cm'), { sub: ref === 'alatt' && lacks ? 'hiányzik a belmagasság: ' + label(p, lacks) : mm === null && L.mixed ? 'most több magasságban megy' : ref === 'padlo' ? 'a kész padlótól' : 'a mennyezet alatt', warn: ref === 'alatt' && !!lacks }) + refRow(ref) + (chips ? '<div class="offer hf-offer">' + chips + '</div>' : '');
  }
  function setLevel(s, to) {
    var res; s.bad = {}; s.why = {}; res = pipeCommit(function (p) { var was = JSON.stringify(pipeById(s.pipe)), r = ET.setPipeHeight(p.home, s.pipe, to); return r.ok && JSON.stringify(r.pipe) === was ? { ok: false } : r; });
    if (res.text) hint(res.text); ui.render(); return res;
  }
  function depthRows(p, s) {
    var own = p.home && p.home.depths || {};
    var low = p.home && p.home.below, now = ET.pipeBelow(p.home);
    return row('Cső a falban', box(s, 'Cső a falban', 'room:hp:depth:fal', now, tall(now), 'cm'), { sub: 'új csőnél, a mennyezet alatt, alapérték' + (low === undefined ? '' : ': ' + cm(ET.PIPE_BELOW)) }) + [['aljzat', 'Cső az aljzatban', 'a kész padló alatt'], ['fodem', 'Cső a födémben', 'a mennyezet fölött']].map(function (t) {
      var v = ET.pipeDepth(p.home, t[0]), base = cm(ET.PIPE_DEPTHS[t[0]]); return row(t[1], box(s, t[1], 'room:hp:depth:' + t[0], v, tall(v), 'cm'), { sub: t[2] + (own[t[0]] === undefined ? ', alapérték' : ', alapérték: ' + base) });
    }).join('');
  }
  function pipeField(s, key, v) {
    var full = 'room:hp:' + key, mm, res, home = ui.plan().home;
    if (key === 'run') {
      mm = readBelow(v); if (mm === undefined) hint('A magasságot centiben írd, például ' + (rise.ref === 'alatt' ? '40.' : '230.')); else rise = { ref: rise.ref === 'szomszed' && mm !== null ? 'padlo' : rise.ref, mm: mm }; ui.render(); return;
    }
    if (key === 'room') {
      mm = readHeight(v); var ask = askRoom(), same = []; if (mm === undefined) hint('A belmagasságot centiben írd, például 270.'); else if (ask && mm) ui.commitOp(function (p) { find(p, ask.id).height = mm; if (sameOn()) same = ET.sameHeight(p.home, ask.id, null, mm); return { ok: true }; }); if (same.length) hint(sameText(same)); ui.render(); return;
    }
    if (key === 'bore') { mm = readSize(v); if (mm === undefined) { hint(SIZE_HELP); ui.render(); } else if (mm !== null || bore !== null && ET.PIPE_SIZES.indexOf(bore) < 0) setBore(mm); return; }
    if (!s) return; s.bad = s.bad || {}; s.why = s.why || {}; delete s.bad[full]; delete s.why[full]; function no(why) { s.bad[full] = v; s.why[full] = why; ui.render(); }
    if (key === 'ref') { s.ref = v; ui.render(); return; }
    if (key === 'way') { res = pipeCommit(function (p) { return pipeById(s.pipe).way === v ? { ok: false } : ET.setPipeWay(p.home, s.pipe, v, layout(p)); }); s.mark = null; if (res.text) hint(res.text); else if (res.left) hint('Egy részen nem egyértelmű, merre menjen. Tegyél oda egy közbülső pontot.'); ui.render(); return; }
    if (key === 'size') { mm = readSize(v); if (mm === undefined) no(SIZE_HELP); else sizeTo(s, mm); return; }
    if (key === 'depth:fal') {
      mm = readBelow(v); if (mm === undefined) { no('Írd be centiben, mennyivel menjen a mennyezet alatt, például 40.'); return; }
      ui.commitOp(function (p) { return { ok: ET.setPipeBelow(p.home, mm) }; }); ui.render(); return;
    }
    if (key === 'level') {
      var L = ET.pipeHeight(home, pipeById(s.pipe)), under = (s.ref || (L && L.rooms.some(function (id) { return find(ui.plan(), id).height === null; }) ? 'padlo' : 'alatt')) === 'alatt'; mm = readBelow(v);
      if (mm === undefined || mm === null) { no('A magasságot centiben írd, például ' + (under ? '40.' : '230.')); return; }
      res = setLevel(s, under ? { below: mm } : { height: mm }); return;
    }
    if (key.indexOf('depth:') === 0) {
      mm = readThick(v); if (mm === undefined) { no('A mélységet centiben írd, például 8.'); return; }
      ui.commitOp(function (p) { return { ok: ET.setPipeDepth(p.home, key.slice(6), mm) }; }); ui.render(); return;
    }
    if (key === 'on') {
      res = pipeCommit(function (p) { return byId(ET.pipeStops(p.home, pipeById(s.pipe)), s.pt).on === v ? { ok: false } : ET.setPipePointOn(p.home, s.pipe, s.pt, v, layout(p)); }); veiled[v] = false;
      if (res.whole) hint('Az aljzatból a födémbe csak falban lehet átmenni, ezért a teljes rész átkerült. Visszavonható.'); else if (res.text) hint(res.text); ui.render(); return;
    }
    mm = s.ref === 'alatt' ? readBelow(v) : readHeight(v); if (mm === undefined) { no('A magasságot centiben írd, például ' + (s.ref === 'alatt' ? '40.' : '230.')); return; }
    if (s.ref === 'alatt' && mm !== null) { var at = pipeStop(s.pipe, s.pt), up = ET.pipeUnder(home, [at.room], mm); if (up.code) { no(up.text); return; } mm = up.height; }
    res = pipeCommit(function (p) { var q = byId(ET.pipeStops(p.home, pipeById(s.pipe)), s.pt); return !q || q.height === mm ? { ok: false } : ET.movePipePoint(p.home, s.pipe, s.pt, { height: mm }); }); if (res.text) no(res.text); else ui.render();
  }
  // Egy pont törlése. A derékszögű cső az is marad: a törölt sarok helyett a másik oldalon törik; ahol nincs másik lehetőség, a pont marad
  function dropPoint(p, id, pt) {
    var h = p.home, lay = layout(p), i = h.pipes.map(function (c) { return c.id; }).indexOf(id), old = h.pipes[i], at = byId(ET.pipeStops(h, old), pt), bent = !ET.pipeSkew(h, old, lay), res = ET.removePipePoint(h, id, pt), spot;
    if (!res.ok || !bent || !ET.pipeSkew(h, h.pipes[i], lay)) return res; res = ET.squarePipe(h, id, lay, at); spot = ET.pipeSpot(lay, at);
    if (res.ok && !res.left && !ET.pipeStops(h, res.pipe).slice(1, -1).some(function (q) { var o = ET.pipeSpot(lay, q); return o && o.x === spot.x && o.y === spot.y && q.height === at.height; })) return res;
    h.pipes[i] = old; return { ok: false, text: 'Ez a sarok kell ahhoz, hogy a cső 90 fokban menjen. Húzd arrébb.' };
  }
  function pipeClick(act, el) {
    var s = ui.sheet(), v = el.getAttribute('data-v'), p = ui.plan(), res, c, h, svg;
    if (act !== 'hpsizes') boreOpen = false;
    switch (act) {
      case 'hpbore': setBore(Number(v)); break;
      case 'hpsizes': boreOpen = !boreOpen; ui.render(); break;
      case 'hpsize': sizeTo(s, Number(v)); break;
      case 'hpfit': ui.commitOp(function (p) { return { ok: ET.fitPipe(p.home.pipes.filter(function (c) { return c.id === s.pipe; })[0]) }; }); hint('A cső mérete a vezetékekhez igazodik, és velük együtt változik. Visszavonható.'); ui.render(); break;
      case 'hpspread': { var mm = pipeById(s.pipe).size, ids = ET.pipesUnsized(p.home, s.pipe); ui.commitOp(function (p) { return { ok: ET.setPipeSize(p.home, ids, mm) > 0 }; }); hint(ids.length + ' cső mérete ' + mm + ' mm lett. Visszavonható.'); ui.render(); break; }
      case 'hpon': setSurf(v); ui.store.set('et.pipeon', v); ui.render(); break;
      case 'hpshow': veiled[v] = !veiled[v]; if (s && s.kind === 'pipe') { leaveOpening(); ui.closeSheet(); } ui.render(); break;
      case 'hpfloor': setFloor(v); ui.render(); break;
      case 'hpturn': turnLaid(); break;
      case 'hpsquare': squareUp(v ? skewed(p, layout(p)).map(function (c) { return c.id; }) : [s.pipe]); s.mark = null; ui.render(); break;
      case 'hpback': backPipe(); break;
      case 'hpdone': if (count(laid)) hint('A félbehagyott rész nem került a tervbe, mert a vége nem ért szerelvényhez.'); laid = null; rise = RISE; ui.render(); break;
      case 'hplift': rise = { ref: v, mm: null }; ui.render(); break;
      case 'hplevel': setLevel(s, { height: Number(el.getAttribute('data-mm')) }); break;
      case 'hpbase': setLevel(s, { below: ET.pipeBelow(p.home) }); break;
      case 'hppath': root.Home3DEdit.draw(true, s.pipe); break; // az útja tollal újra végighúzható
      case 'hponto': res = pipeCommit(function (p) { return ET.pipeOnto(p.home, s.pipe, el.getAttribute('data-on'), { straight: floor() === 'egyenes' }); }); if (!res.ok) ui.toast(res.text); s.pt = null; s.mark = null; ui.render(); break;
      case 'hpother': c = ET.pipeOther(p.home, s.pipe); if (c) { pipeCommit(function (p) { return ET.turnPipe(p.home, s.pipe, c); }); s.pt = null; s.mark = null; ui.render(); } break;
      case 'hpdel': c = ET.pipeName(p.home, pipeById(s.pipe)); s.bad = {}; ui.commitOp(function (p) { return { ok: ET.removePipe(p.home, s.pipe) }; }); ui.closeSheet(); ui.toast('Cső törölve (' + c + '). Visszavonható.'); break;
      case 'hpptdel': { var pt = s.pt; s.bad = {}; s.why = {}; res = pipeCommit(function (p) { return dropPoint(p, s.pipe, pt); }); if (res.ok) s.pt = null; else hint(res.text); ui.render(); break; }
      case 'hpadd': { // a jelhez legközelebbi rész a mostani alakon
        c = pipeById(s.pipe); var lay = layout(p), best = null; flatSegs(ET.pipeShape(p.home, c, lay)).forEach(function (g) {
          var dx = g.to.x - g.from.x, dy = g.to.y - g.from.y, l = dx * dx + dy * dy, t; if (!l) return; t = Math.min(Math.max(((s.mark.x - g.from.x) * dx + (s.mark.y - g.from.y) * dy) / l, 0), 1);
          h = { seg: g, t: t, mark: { x: g.from.x + dx * t, y: g.from.y + dy * t } }; h.d = Math.hypot(h.mark.x - s.mark.x, h.mark.y - s.mark.y); if (!best || h.d < best.d) best = h;
        });
        h = best && spotOn(p.home, lay, c, best); if (!h) break; res = pipeCommit(function (p) { return ET.addPipePoint(p.home, s.pipe, best.seg.slot, h, best.seg.on); });
        if (res.ok) { s.pt = res.point.id; s.mark = null; ui.now(); svg = planSVG(); if (svg) reveal(s); } else hint(res.text); ui.render(); break;
      }
    }
  }

  // ---------- A rajz fölött lebegő dobozok ----------
  /* A méretszám számbillentyűi (pad) és a kijelölt elem kis menüje. A js/pen.js szerint nem részei a rajznak: a böngésző kattintása működteti őket.
     A helyüket a besides adja: a w × h méretű doboz bal felső sarka a near doboz mellett, az area-n belül, vagy null, ha nincs hely.
     hard: ezeket nem takarhatja, soft: [[doboz, súly]] ezeket lehetőleg nem, bad(doboz): egyéb tiltás. A dobozok [bal, fent, jobb, lent] alakúak. */
  function besides(w, h, near, area, hard, soft, bad) {
    var xs = [area[0], area[2] - w, near[0], (near[0] + near[2] - w) / 2, near[2] - w, near[0] - w, near[2]], ys = [area[1], area[3] - h, near[1], (near[1] + near[3] - h) / 2, near[3] - h, near[1] - h, near[3]], best = null;
    soft = soft.filter(function (q) { return hits(q[0], grown(near, 2 * h + w)); }); // a távoli nem számít
    hard.concat(soft.map(function (q) { return q[0]; })).forEach(function (b) { xs.push(b[0] - w, b[2]); ys.push(b[1] - h, b[3]); });
    xs = xs.filter(function (x) { return x >= area[0] && x + w <= area[2]; }); ys = ys.filter(function (y) { return y >= area[1] && y + h <= area[3]; });
    xs.forEach(function (x) { ys.forEach(function (y) {
      var b = [x, y, x + w, y + h], cost = Math.hypot(Math.max(0, near[0] - b[2], b[0] - near[2]), Math.max(0, near[1] - b[3], b[1] - near[3])) + Math.hypot(x + w / 2 - (near[0] + near[2]) / 2, y + h / 2 - (near[1] + near[3]) / 2) / 5;
      soft.forEach(function (q) { if (hits(b, q[0])) cost += q[1]; });
      if (best && cost >= best.cost || hard.some(function (q) { return hits(b, q); }) || bad && bad(b)) return; best = { x: x, y: y, cost: cost };
    }); });
    return best;
  }
  function grown(b, d) { return [b[0] - d, b[1] - d, b[2] + d, b[3] + d]; }

  // ---- Ami a lap bezárása után is kijelölve marad ----
  /* A koppintás az adatlapot nyitja; ha a felhasználó becsukja (keep), az elem a rajzon kijelölve marad a kis menüjével (a nyílás a szélességével is); a megfogható pontok csak a lap mellett látszanak.
     Ugyanolyan, mint egy lap: { kind, id, op, ft, pipe }. Üres helyre koppintva, Escape-re, más eszköznél megszűnik (letGo, paint). */
  var kept = null;
  function keep() {
    var s = ui.sheet(); kept = s && /^(room|opening|fitting|pipe|zone)$/.test(s.kind) && (s.kind !== 'opening' || s.op) && !origin && (view === 'plan' && s.kind !== 'zone' && curTool() === 'select' || view === '3d' && /^(fitting|opening|pipe|zone)$/.test(s.kind)) ? { kind: s.kind, id: s.id, op: s.op, ft: s.ft, pipe: s.pipe, zn: s.zn, quiet: s.quiet } : null;
  }
  function letGo() { kept = null; paint(); }
  // A kijelölt elem lapja: a nyitott, vagy ami a bezárása után megmaradt; null, ha nincs, vagy közben törölték
  function picked(p) {
    var s = ui.sheet(), k = kept, r, f; if (s) return docks(s) ? s : null; if (!k || !p.home) return null;
    if (k.kind === 'zone') return ET.zoneById(p.home, k.zn) && k; if (k.kind === 'pipe') return byId(p.home.pipes || [], k.pipe) && k; if (k.kind === 'fitting') { f = ET.fittingById(p.home, k.ft); if (f) k.id = f.room; return f && k; }
    r = find(p, k.id); return r && (k.kind === 'room' || byId(r.openings, k.op)) ? k : null;
  }

  // ---- Kis menü ----
  function menuHTML(p) {
    var s = (view === '3d' || mode() === 'select') && !pad && picked(p), r = s && find(p, s.id), f, o, i, list = [], next; if (!s) return '';
    function B(go, icon, text, more) { return '<button type="button" data-act="hdmenu" data-do="' + go + '" data-key="hdmenu:' + go + '"' + (more || '') + '>' + icon + '<span>' + text + '</span></button>'; }
    var del = function (go) { return B(go, ui.ic('trash', 'sm'), 'Törlés', ' class="danger"'); };
    if (s.kind === 'room' && r) list = [B('roomcopy', ui.ic('copy', 'sm'), 'Másolás'), del('roomdel')];
    else if (s.kind === 'opening' && s.op && r) {
      o = byId(r.openings, s.op); if (!o) return '';
      i = WAYS.map(String).indexOf(o.hinge + ',' + o.swing); next = WAYS[(i + 1) % WAYS.length];
      if (o.type === 'ajto') list.push(B('opswing', i < 0 ? swingPic(next[0], next[1]) : swingPic(o.hinge, o.swing), 'Nyitásirány', ' data-h="' + next[0] + '" data-s="' + next[1] + '" aria-label="Nyitásirány váltása"')); list.push(del('opdel'));
    } else if (s.kind === 'fitting' && (f = ET.fittingById(p.home, s.ft))) { if (!ET.FITTINGS[f.kind].single) list.push(B('ftcopy', ui.ic('copy', 'sm'), 'Másolás')); list.push(del('ftdel')); }
    else if (s.kind === 'pipe') list = (view === '3d' && root.Home3DEdit ? [B('hppath', '', 'Új út')] : []).concat(view === '3d' && ET.pipeOther(p.home, s.pipe) ? [B('hpother', ui.ic('swap', 'sm'), 'Másik út')] : []).concat(view === '3d' ? ontoButtons(p, s.pipe, B) : [], del('hpdel'));
    else if (s.kind === 'zone' && view === '3d') list = [del('zndel')];
    if (list.length && !ui.sheet()) list.unshift(B('info', ui.ic('edit', 'sm'), 'Adatok')); return list.join('');
  }
  // A kijelölt cső másik felületre: csak azok a gombok, ahová tényleg átvihető (ET.pipeOnto)
  var ontoWas = {}; // a 3D képkockánként kéri a menüt
  function ontoButtons(p, id, B) {
    var c = pipeById(id), key; if (!c) return []; key = JSON.stringify([c, floor(), ET.fittingById(p.home, c.a), ET.fittingById(p.home, c.b)]); if (ontoWas.key !== key) ontoWas = { key: key, list: [['fal', 'Falba'], ['aljzat', 'Aljzatba'], ['fodem', 'Födémbe']].filter(function (x) {
      return !c.runs.some(function (r) { return r.on === x[0]; }) && ET.pipeOnto(Object.assign({}, p.home, { pipes: p.home.pipes.slice() }), id, x[0], { straight: floor() === 'egyenes' }).ok;
    }) }; return ontoWas.list.map(function (x) { return B('hponto', '', x[1], ' data-on="' + x[0] + '"'); });
  }
  // A kijelölt elem helye a rajzon: { near: a doboza, own: a részei, bad(doboz): a csövet takarná-e }
  function spotOf(s, sc, c, S) {
    function X(mm) { return (mm - c.x) * c.k + S.w / 2; } function Y(mm) { return (mm - c.y) * c.k + S.h / 2; }
    function hull(l) { return [Math.min.apply(null, l.map(function (b) { return b[0]; })), Math.min.apply(null, l.map(function (b) { return b[1]; })), Math.max.apply(null, l.map(function (b) { return b[2]; })), Math.max.apply(null, l.map(function (b) { return b[3]; }))]; }
    var it = sc.items.filter(function (i) { return i.room.id === s.id; })[0], b, o, w, q, segs;
    if (s.kind === 'pipe') {
      q = (sc.pipes || []).filter(function (x) { return x.c.id === s.pipe; })[0]; segs = q ? flatSegs(q.shape).map(function (g) { return [X(g.from.x), Y(g.from.y), X(g.to.x), Y(g.to.y)]; }) : []; if (!segs.length) return null;
      var long = segs.slice().sort(function (a, b) { return Math.hypot(b[2] - b[0], b[3] - b[1]) - Math.hypot(a[2] - a[0], a[3] - a[1]); })[0], ends = segs.reduce(function (l, g) { return l.concat([boxAt(g[0], g[1], 2 * FINGER, 2 * FINGER)], [boxAt(g[2], g[3], 2 * FINGER, 2 * FINGER)]); }, []);
      return { near: grown(boxAt((long[0] + long[2]) / 2, (long[1] + long[3]) / 2, 0, 0), 14), own: ends, bad: function (b) { b = grown(b, 10); return segs.some(function (l) { return crosses(l, b); }); } };
    }
    if (s.kind === 'fitting') { q = fitSpots(sc, c, S).filter(function (r) { return r.q.f.id === s.ft; })[0]; if (!q) return null; b = boxAt(q.cx, q.cy, 40 * q.z, 40 * q.z); return { near: b, own: [b] }; }
    if (!it || !it.floors.length) return null; b = [X(it.box.x0), Y(it.box.y0), X(it.box.x1), Y(it.box.y1)];
    if (s.kind === 'opening') {
      o = byId(it.room.openings, s.op); w = o && byId(it.shape.walls, o.wall);
      if (w && o.left !== null) { q = [o.left, o.left + (o.width || 0)].map(function (mm) { return boxAt(X(it.x + w.from.x + w.dir.x * mm), Y(it.y + w.from.y + w.dir.y * mm), 28, 28); }); b = hull(q); return { near: b, own: [b] }; }
    }
    return { near: grown(b, 12), own: [grown(b, 12)], inside: b };
  }
  function drawMenu(svg, sc, c, S) {
    var host = svg.parentNode, el = host.querySelector('.hd-menu'), p = ui.plan(), html = menuHTML(p), at = html && spotOf(picked(p), sc, c, S), got = null, tall, over; if (!at) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.className = 'hd-menu'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'A kijelölt elem műveletei'); host.appendChild(el); }
    if (el.html !== html) { el.html = html; el.innerHTML = html; el.size = [false, true].map(function (t) { el.classList.toggle('tall', t); return [el.offsetWidth, el.offsetHeight]; }); }
    // ami a rajz fölött van: a gombok, a jelzés, a kis lap
    over = Array.prototype.map.call(document.querySelectorAll('#app .hm-over > button, #app .hd-strip, #sheet[open]'), function (x) { return x.getBoundingClientRect(); }).filter(function (b) { return b.width; }).map(function (b) { return grown([b.left - S.left, b.top - S.top, b.right - S.left, b.bottom - S.top], 6); });
    var grips = gripSpots(sc, c, S).map(function (g) { return boxAt(g.x, g.y, 2 * FINGER, 2 * FINGER); }), nums = sc.nums.map(function (q) { return grown(q.b, 4); }), names = sc.names, area = [8, 8, S.w - 8, S.h - 8];
    var fits = fitSpots(sc, c, S).map(function (r) { return r.b; }), mine = sc.nums.filter(function (q) { return q.op; }).map(function (q) { return q.b; }), leaves = sc.leaves.map(function (l) { return boxAt((l.box.x0 + l.box.x1) / 2 * c.k - c.x * c.k + S.w / 2, (l.box.y0 + l.box.y1) / 2 * c.k - c.y * c.k + S.h / 2, (l.box.x1 - l.box.x0) * c.k, (l.box.y1 - l.box.y0) * c.k); });
    function soft(l, n) { return l.map(function (b) { return [b, n]; }); }
    function look(own, hard, soft) { for (var i = 0; i < 2 && !got; i++) { got = besides(el.size[i][0], el.size[i][1], at.near, area, over.concat(grips, mine, own, hard), soft, at.bad); tall = !!i; } }
    look(at.own, [], soft(nums, 200).concat(soft(names, 50), soft(fits, 40), soft(leaves, 40)));
    // a képernyőt kitöltő szobánál a padló üres részén, végső esetben csak a pontokat kerüli ki
    if (!got && at.inside) { look([], nums.concat(names, fits, leaves), []); if (!got) look([], [], soft(nums, 200).concat(soft(names, 50), soft(fits, 40), soft(leaves, 40))); }
    el.style.visibility = got ? '' : 'hidden'; if (!got) return;
    el.classList.toggle('tall', tall); el.style.left = got.x.toFixed(1) + 'px'; el.style.top = got.y.toFixed(1) + 'px';
  }
  // A meglévő műveletek az elem lapján dolgoznak: ha nincs nyitva, a művelet idejére kinyílik
  function menuClick(el) {
    var s = ui.sheet(), shut = !s, go = el.getAttribute('data-do'); if (shut) { s = picked(ui.plan()); if (!s) return; if (s.kind === 'pipe' && view !== '3d') { openPipe({ pipe: s.pipe }); } else if (s.kind === 'pipe') ui.openSheet(Object.assign(pipeSheet({ pipe: s.pipe }), { quiet: true })); else ui.openSheet(Object.assign({}, s)); }
    if (go === 'info') return; click(go, el); if (shut && docked()) { keep(); ui.closeSheet(); }
  }

  // ---- Méretszám átírása a rajzon ----
  // A szám megnyomható területe: a fal mentén és a faltól kifelé is legalább 44 képpont; a fal felőli oldalon csak a szám széléig ér. out: merre van a faltól
  function reach(b, flat, out) {
    var i = flat ? 1 : 0, j = 1 - i, r = b.slice(), m = (b[j] + b[j + 2]) / 2, half = Math.max(FINGER, (b[j + 2] - b[j]) / 2); r[j] = m - half; r[j + 2] = m + half;
    if (out < 0) { r[i + 2] = b[i + 2] + 3; r[i] = r[i + 2] - 2 * FINGER; } else { r[i] = b[i] - 3; r[i + 2] = r[i] + 2 * FINGER; } return r;
  }
  /* A képernyő (x, y) pontján megnyomható méretszám (labelsOf: sc.nums), vagy null. Magán a számon a koppintás mindig az övé, hogy a pont vagy a nyílás
     mellett is elérhető legyen; körülötte a megfogható pont, a szerelvény, a cső és a másik nyílás előbbre való. Húzni onnan is a grabAt szerint lehet.
     Rajzoló eszköznél csak maga a szám nyomható meg, elkezdett falnál és csőnél az sem: ott a koppintás a következő pont. */
  function halfway() { return pen.length > 0 || !!(laid && laid.back.length); }
  function numAt(svg, x, y) {
    var S, px, py, best = null, g, draws = mode() !== 'select'; if (draws && halfway() || !isHome(svg)) return null; S = sizeOf(svg); px = x - S.left; py = y - S.top;
    (sceneAt(svg).nums || []).forEach(function (q) {
      var h = q.hit, d = Math.hypot(Math.max(0, q.b[0] - px, px - q.b[2]), Math.max(0, q.b[1] - py, py - q.b[3])); if (px < h[0] || px > h[2] || py < h[1] || py > h[3] || best && d >= best.d) return; best = { q: q, d: d };
    });
    if (!best) return null; if (draws) return best.d <= 6 ? best.q : null; if (best.d > 3 && (g = grabAt(svg, x, y, true)) && (g.grip || g.fit || g.pipe || g.op && g.op.op.id !== best.q.op)) return null; return best.q;
  }
  // Közös méretvonalnál a kijelölt szoba fala, különben a megnyomáshoz közelebbi
  function sideOf(q, x, y) {
    var svg = planSVG(), m = pointAt(svg, sizeOf(svg), x, y), on = onOf(ui.plan()).rooms, own = q.sides.filter(function (s) { return on.indexOf(s.item.room.id) >= 0; });
    return (own.length ? own : q.sides).slice().sort(function (a, b) { function d(s) { return Math.abs((s.axis === 'x' ? m.y : m.x) - s.at); } return d(a) - d(b); })[0];
  }
  /* pad = { key: az adatlap mezője, kind, id: a szoba, wall vagy op, title, sub, max: ennél nagyobb méterben hihetetlen, text: a beírt szám,
     fresh: az első billentyű lecseréli, why: miért nem fogadta el, el, b: a szám helye a képernyőn } */
  var pad = null;
  function padSheet() { var s = ui.sheet(); return s && pad && s.kind === pad.kind && s.id === pad.id && (!pad.op || s.op === pad.op) ? s : null; }
  function openPad(q, x, y) {
    var f = document.activeElement, p, r, o, s, i, rect, open; if (f && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName)) f.blur(); p = ui.plan(); // az éppen írt mező értéke előtte elmentődik
    if (q.op) {
      r = find(p, onOf(p).rooms[0]); o = r && byId(r.openings, q.op); if (!o) return;
      pad = { key: 'room:op:width', kind: 'opening', id: r.id, op: o.id, title: openingName(o) + ' szélessége', sub: label(p, r) + ', ' + wallNo(r, o.wall) + '. fal', max: ET.DICT_LIMITS.width.max, text: num(o.width) };
    } else {
      s = sideOf(q, x, y); r = find(p, s.item.room.id); i = r ? wallNo(r, s.id) - 1 : -1; if (i < 0 || r.walls[i].len === null) return; open = ui.sheet();
      rect = ET.isRect(r) && !(open && open.kind === 'room' && open.id === r.id && open.mode === 'walls'); // falanként megnyitott téglalapnál csak ez az egy fal, mint a lapon
      pad = { key: rect ? i % 2 ? 'room:width' : 'room:length' : 'room:len:' + s.id, kind: 'room', id: r.id, wall: s.id, title: label(p, r) + ', ' + (i + 1) + '. fal', sub: rect ? 'a szemközti ' + ((i + 2) % 4 + 1) + '. fallal együtt' : 'hossza', max: ET.DICT_LIMITS.wall.max, text: num(r.walls[i].len) };
    }
    buildPad();
  }
  function buildPad() {
    pad.fresh = true; pad.why = ''; var el = pad.el = document.createElement('div'); el.className = 'hd-pad'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', pad.title + (pad.sub ? ', ' + pad.sub : ''));
    function K(k, text, cls, name) { return '<button type="button" data-act="hdpad" data-k="' + k + '"' + (cls ? ' class="' + cls + '"' : '') + (name ? ' aria-label="' + name + '"' : '') + '>' + text + '</button>'; }
    el.innerHTML = '<p class="to"><b>' + ui.esc(pad.title) + '</b><small>' + ui.esc(pad.sub) + '</small></p><p class="val" aria-live="polite"><b></b><span></span></p><p class="why" role="alert"></p><div class="keys">' +
      ['1', '2', '3'].map(function (k) { return K(k, k); }).join('') + K('del', svgIc('<path d="M8 5h13v14H8l-6-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/>'), 'side', 'Utolsó számjegy törlése') + ['4', '5', '6'].map(function (k) { return K(k, k); }).join('') + K('no', 'Mégse', 'side') +
      ['7', '8', '9'].map(function (k) { return K(k, k); }).join('') + K('ok', 'Kész', 'ok') + K(',', ',', '', 'Vessző') + K('0', '0', 'zero') + '</div>';
    document.body.appendChild(el); showPad();
  }
  function closePad() { if (!pad) return; var el = pad.el; pad = null; el.remove(); repaint(); }
  /* Az adatlap és az eszközsáv számmezői. Ha már használtak tollat, a mezőre koppintva is a program számbillentyűi nyílnak: tollal koppintva az iPad
     a kézírás-felismerést indítja, a rendszer billentyűzete nem jön fel. Ilyenkor a mező csak olvasható, az érték ugyanazon a change eseményen megy, mint a gépelt. */
  var NUM_INPUT = '.lenf input, .hp-own input, .hp-level input';
  function numInput(el) { var l = el && el.closest && el.closest('.lenf, .hp-own, .hp-level'); return l && l.querySelector('input'); }
  function ownKeys() { if (penSeen) document.querySelectorAll(NUM_INPUT).forEach(function (i) { i.readOnly = true; i.setAttribute('inputmode', 'none'); }); }
  function padInput() { return Array.prototype.filter.call(document.querySelectorAll(NUM_INPUT), function (i) { return i.getAttribute('data-key') === pad.key && i.offsetWidth; })[0]; }
  function openField(i) {
    var key = i.getAttribute('data-key'), u = i.parentNode.querySelector('i'); if (pad && pad.unit && pad.key === key) return; closePad();
    pad = { key: key, unit: u ? u.textContent.trim() : 'm', title: i.getAttribute('aria-label'), sub: '', max: ET.DICT_LIMITS[/^room:op:(width|height)$/.test(key) ? 'width' : 'wall'].max, text: i.value.trim() }; pad.sub = pad.unit === 'm' || pad.unit === 'db' ? '' : pad.unit + '-ben'; buildPad();
  }
  // A mező mellé, a képernyőn belülre. Ha a lap közben kicserélődött vagy bezárult, a mezővel együtt a billentyűk is eltűnnek
  function placeField() {
    if (!pad || !pad.unit) return; var i = padInput(), dlg, b, q, at; if (!i) { closePad(); return; } dlg = i.closest('dialog'); dlg = dlg && dlg.matches(':modal') ? dlg : document.body; if (pad.el.parentNode !== dlg) dlg.appendChild(pad.el);
    b = i.parentNode.getBoundingClientRect(); b = [b.left, b.top, b.right, b.bottom]; q = document.getElementById('sheet'); q = q.open && q.contains(i) ? q.getBoundingClientRect() : null; // lehetőleg a lap mellé, hogy a többi mezője látszódjon
    at = besides(pad.el.offsetWidth, pad.el.offsetHeight, q ? [q.left - 10, b[1] - 10, q.right + 10, b[3] + 10] : grown(b, 10), [8, 8, innerWidth - 8, innerHeight - 8], [grown(b, 6)], q ? [[[q.left, q.top, q.right, q.bottom], 100]] : []) || { x: Math.max(8, (innerWidth - pad.el.offsetWidth) / 2), y: Math.max(8, innerHeight - pad.el.offsetHeight - 8) };
    pad.el.style.left = at.x.toFixed(1) + 'px'; pad.el.style.top = at.y.toFixed(1) + 'px';
  }
  function fieldDone() {
    var i = padInput(), v = pad.unit === 'm' ? padText() : pad.text, same = pad.fresh; closePad(); if (!i || same) return; i.blur(); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true }));
  }
  // Mértékegység nélkül méter, mint a lapon; ha vessző nélkül az hihetetlenül sok lenne, akkor centi, végül milli (4,2 = 420 = 4200)
  function padText() {
    var t = pad.text, n = Number(t); return !t ? '' : t.indexOf(',') >= 0 || n * 1000 <= pad.max ? t + ' m' : n * 10 <= pad.max ? t + ' cm' : t + ' mm';
  }
  function showPad() {
    var el = pad.el, mm = ET.readLength(padText()); el.classList.toggle('fresh', pad.fresh); el.querySelector('.val b').textContent = pad.text || '0'; el.querySelector('.val b').classList.toggle('none', !pad.text);
    el.querySelector('.val span').textContent = pad.unit && pad.unit !== 'm' ? pad.unit : mm ? '= ' + metres(mm) : ''; el.querySelector('.why').textContent = pad.why; repaint(); placeField();
  }
  // A szám mellé, a képernyőn belülre; ha a nézet miatt a szám épp nem látszik, a helyén marad
  function placePad(svg, sc, c, S) {
    if (!pad || pad.unit) return; var r = find(ui.plan(), pad.id), q, at, w = pad.el.offsetWidth, h = pad.el.offsetHeight, it, soft = []; if (!r || pad.op && !byId(r.openings, pad.op) || pad.wall && !byId(r.walls, pad.wall) || mode() !== 'select' && halfway()) { closePad(); return; }
    q = sc.nums.filter(function (n) { return pad.op ? n.op === pad.op : n.sides && n.sides.some(function (s) { return s.id === pad.wall; }); })[0]; if (q) pad.b = [q.b[0] + S.left, q.b[1] + S.top, q.b[2] + S.left, q.b[3] + S.top]; if (!pad.b) return;
    it = sc.items.filter(function (i) { return i.room.id === pad.id; })[0]; if (it) soft = [[[(it.box.x0 - c.x) * c.k + S.w / 2 + S.left, (it.box.y0 - c.y) * c.k + S.h / 2 + S.top, (it.box.x1 - c.x) * c.k + S.w / 2 + S.left, (it.box.y1 - c.y) * c.k + S.h / 2 + S.top], 60]];
    // lehetőleg a rajz területén, hogy a menü és az eszközök látszódjanak
    at = [[Math.max(8, S.left + 8), Math.max(8, S.top + 8), Math.min(innerWidth, S.left + S.w) - 8, Math.min(innerHeight, S.top + S.h) - 8], [8, 8, innerWidth - 8, innerHeight - 8]].reduce(function (m, area) { return m || besides(w, h, grown(pad.b, 10), area, [grown(pad.b, 6)], soft); }, null) || { x: Math.max(8, (innerWidth - w) / 2), y: Math.max(8, innerHeight - h - 8) };
    pad.el.style.left = at.x.toFixed(1) + 'px'; pad.el.style.top = at.y.toFixed(1) + 'px';
    // melyik falat írja
    if (pad.wall) heat(svg, { wall: { item: it, wall: byId(it.shape.walls, pad.wall) } }); else heat(svg, { num: q || null });
  }
  function padKey(k) {
    if (!pad) return; if (k === 'no') { closePad(); return; } if (k === 'ok') { padDone(); return; }
    if (k === 'del') pad.text = pad.fresh ? '' : pad.text.slice(0, -1);
    else { var t = pad.fresh ? '' : pad.text; if (t.length >= 7 || k === ',' && t.indexOf(',') >= 0) return; pad.text = k === ',' && !t ? '0,' : t === '0' && k !== ',' ? k : t + k; }
    pad.fresh = false; pad.why = ''; showPad();
  }
  // Ugyanaz az út, mint az adatlap mezőjéé (field). Ha a méret nem jó, a lap és a terv is a régi marad, az ok itt látszik
  function padDone() {
    if (pad.unit) { fieldDone(); return; }
    var v = padText(), open = padSheet(), s = open || { kind: pad.kind, id: pad.id, op: pad.op }, was, bad, key = pad.key, room = pad.wall && pad.id, r;
    if (pad.fresh) { if (!pad.why) closePad(); return; } if (!ET.readLength(v)) { pad.why = pad.text ? 'Ezt a méretet nem értem. Méterben vagy centiben írd, például 4,2 vagy 420.' : 'Írj be egy méretet, vagy válaszd a Mégsét.'; showPad(); return; }
    was = ET.util.clone({ bad: s.bad || {}, why: s.why || {}, wait: s.wait || {} }); field(key, v, s); bad = s.bad && s.bad[key] !== undefined;
    if (bad) { pad.why = s.why && s.why[key] || 'Ezt a méretet nem értem.'; pad.fresh = true; s.bad = was.bad; s.why = was.why; s.wait = was.wait; showPad(); return; }
    closePad(); r = room && find(ui.plan(), room); bad = r && problem(r, ET.roomShape(r)); if (bad && bad.level === 'error') setTimeout(function () { ui.toast(bad.text + ' Visszavonható.', 7000); }, 0);
  }
  // Gépen a billentyűzet is írja; máshová közben nem jut el
  function padType(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return; var f = document.activeElement; if (!pad && f && f.readOnly && f.matches(NUM_INPUT) && /^[0-9]$/.test(e.key)) openField(f);
    if (!pad) return; var k = /^[0-9]$/.test(e.key) ? e.key : { ',': ',', '.': ',', Backspace: 'del', Delete: 'del', Enter: 'ok', Escape: 'no' }[e.key]; if (!k) return;
    e.preventDefault(); e.stopPropagation(); padKey(k);
  }

  // Félbehagyott falaknál az utolsó sarkot, félkész csőnél az utolsó pontot veszi vissza a Visszavonás; ilyenkor a szövege, különben ''
  function backHalf() {
    if (!planSVG()) return ''; if (pen.length && mode() === 'walls') { pen.pop(); paintTools(); repaint(); return 'Az utolsó sarok visszavonva'; }
    if (laid && laid.back.length && mode() === 'cso') { backPipe(); return 'A cső utolsó pontja visszavonva'; } return '';
  }

  // ---------- Elemlista ----------
  /* Széles képernyőn a rajztól balra: szobánként a nyílások és a szerelvények, végül a csövek. A koppintás ugyanazt a lapot nyitja, mint a rajzon.
     itemsOn: nyitva van-e (a böngészőben marad meg), itemsTop: a görgetése, itemsKey: a legutóbb kiemelt sor.
     Ha a nyitott lap mellett nem maradna ROOM_W képpont a rajznak, a lista a lap bezárásáig félreáll (fitItems). */
  var itemsOn = true, itemsTop = 0, itemsKey = '', ROOM_W = 560;
  function itemsHTML(p) {
    var h = p.home, lay = layout(p), pipes = h.pipes || [], order = ['ajto', 'ablak', 'atjaro'];
    function R(kind, id, room, icon, name, sub, level, more) {
      return '<li><button type="button" class="hi-row' + (kind === 'room' ? ' hi-room' : '') + (level ? ' ' + level : '') + '" data-act="item" data-kind="' + kind + '" data-id="' + ui.esc(id) + '" data-room="' + ui.esc(room) + '" data-key="item:' + kind + ':' + ui.esc(id) + '">' + (icon ? svgIc(icon) : '') + '<span class="tx"><b>' + ui.esc(name) + '</b><span>' + ui.esc(sub) + '</span></span>' + (more || '') + '</button></li>';
    }
    function worst(l) { return l.some(function (e) { return e.level === 'error'; }) ? 'error' : l.length ? 'warn' : ''; }
    function wallText(r, id) { return (wallNo(r, id) || '?') + '. fal'; }
    return '<aside class="hm-items" aria-label="Elemlista"><div class="hi-head"><b>Elemek</b><button type="button" class="icon-btn" data-act="items" data-v="0" data-key="act:items" aria-expanded="true" aria-label="Elemlista elrejtése" title="Elemlista elrejtése">' + ui.ic('left') + '</button></div><div class="hi-list">' + h.rooms.map(function (r) {
      var shape = ET.roomShape(r), bad = problem(r, shape);
      return '<ul>' + R('room', r.id, r.id, '', label(p, r), bad ? upper(bad.short) : sqm(shape.area), bad ? bad.level : '') +
        r.openings.slice().sort(function (a, b) { return (order.indexOf(a.type) + 4) % 4 - (order.indexOf(b.type) + 4) % 4; }).map(function (o) {
          var twin = ET.twinOf(h, o.id); return R('opening', o.id, r.id, (byId(TOOLS, o.type) || byId(TOOLS, 'atjaro')).icon, openingName(o) + (twin ? ' → ' + label(p, twin.room) : ''), wallText(r, o.wall) + ' · ' + (o.width === null ? '? m' : metres(o.width)), worst(ET.openingIssues(r, o))); }).join('') +
        ET.fittings(h).filter(function (f) { return f.room === r.id; }).map(function (f) {
          return R('fitting', f.id, r.id, (fitTool(ET.FITTINGS[f.kind].tool) || FIT_TOOLS[0]).icon, ET.fittingName(f) + (f.name && f.kind !== 'egyeb' ? ' – ' + f.name : ''), f.on === 'fal' ? wallText(r, f.wall) + ' · ' + (f.height === null ? '? cm' : cm(f.height)) + ' magasan' : 'mennyezeten', worst(ET.fittingIssues(h, f)), HC.itemBadge(p, f)); }).join('') +
        ET.zones(h).filter(function (z) { return z.room === r.id; }).map(function (z) { return R('zone', z.id, r.id, HZ.TOOL.icon, ET.zoneName(z), num(z.w) + ' × ' + metres(z.d), ''); }).join('') + '</ul>';
    }).join('') + (pipes.length ? '<ul><li class="hi-cap">Csövek</li>' + pipes.map(function (c) {
      var s = ET.pipeShape(h, c, lay), f = ET.fittingById(h, c.a); return R('pipe', c.id, f ? f.room : '', PIPE_TOOL.icon, ET.pipeName(h, c), [ET.pipeText(c), s.len === null ? 'hossza ? m' : about(s.len) + ', ráhagyással ' + about(ET.withSpare(h, s.len))].filter(Boolean).join(' · '), ET.pipeIssues(h, c, lay, s).some(function (e) { return e.level === 'error'; }) ? 'error' : ''); }).join('') + '</ul>' + HB.sumsButton() : '') + HC.items(p) + '</div></aside>';
  }
  function itemsOpen(on) {
    if (on && itemsOn && roomy()) { leaveOpening(); keep(); ui.closeSheet(); } // a lap miatt állt félre: a lap csukódik be
    itemsOn = on; ui.store.set('et.items', on); ui.render();
  }
  function itemClick(el) {
    var kind = el.getAttribute('data-kind'), id = el.getAttribute('data-id'), room = el.getAttribute('data-room'), c;
    if (curTool() !== 'select') pickTool('select'); leaveOpening(); near = null; // ha a rajzot közben eltolták, most visszaáll rá
    if (kind === 'zone') { ui.openSheet(HZ.sheet(id)); return; }
    if (kind !== 'pipe') { ui.openSheet(kind === 'room' ? { kind: kind, id: id } : kind === 'opening' ? { kind: kind, id: room, op: id } : { kind: kind, id: room, ft: id }); return; }
    c = pipeById(id); if (!c) return; c = ET.pipeShape(ui.plan().home, c, layout(ui.plan())).legs.filter(function (g) { return veiled[g.on]; }); if (c.length) { c.forEach(function (g) { veiled[g.on] = false; }); ui.render(); ui.now(); } // az elrejtett felületű cső is látszódjon
    openPipe({ pipe: id }); showPipe(id);
  }
  // A cső a rajznak a lap melletti (vagy fölötti) szabad részén legyen; ha már ott van, a nézet nem változik
  function showPipe(id) {
    var svg = planSVG(), q = svg && (sceneAt(svg).pipes || []).filter(function (x) { return x.c.id === id; })[0], pts = q ? flatSegs(q.shape).reduce(function (l, g) { return l.concat(g.from, g.to); }, []) : [], S, c, d, b, free, best; if (!pts.length) return;
    S = sizeOf(svg); c = camOf(svg, S); d = document.getElementById('sheet').getBoundingClientRect(); b = around(pts.map(function (p) { return { x0: p.x, y0: p.y, x1: p.x, y1: p.y }; }));
    free = [[d.left - S.left, S.h], [S.w, d.top - S.top]].map(function (a) { return { w: Math.min(a[0], S.w), h: Math.min(a[1], S.h) }; });
    function X(mm) { return (mm - c.x) * c.k + S.w / 2; } function Y(mm) { return (mm - c.y) * c.k + S.h / 2; }
    if (free.some(function (a) { return X(b.x0) >= MARGIN && X(b.x1) <= a.w - MARGIN && Y(b.y0) >= MARGIN && Y(b.y1) <= a.h - MARGIN; })) return;
    free.forEach(function (a) { a.k = Math.min((a.w - 3 * MARGIN) / Math.max(b.x1 - b.x0, 1), (a.h - 3 * MARGIN) / Math.max(b.y1 - b.y0, 1)); if (!best || a.k > best.k) best = a; });
    if (best.k <= 0) return; best.k = Math.min(c.k, best.k); setCam(svg, S, best.k, (b.x0 + b.x1) / 2 + (S.w - best.w) / 2 / best.k, (b.y0 + b.y1) / 2 + (S.h - best.h) / 2 / best.k);
  }
  // Elfér-e a lista; a szélességek a css/app.css-ben vannak
  function fitItems(hm) {
    var css = getComputedStyle(hm), W = function (n) { return parseFloat(css.getPropertyValue(n)) || 0; };
    hm.classList.toggle('items', !!hm.querySelector('.hm-items') && broad() && hm.offsetWidth - W('--items') - (hm.classList.contains('side') ? W('--side') : 0) >= ROOM_W);
  }
  // A kijelölt elem a listában is kiemelve; ha a rajzon jelölték ki, a lista odagördül
  function markItems(hm, p) {
    var box = hm.querySelector('.hi-list'), s, key = '', row, a, b; if (!box || !hm.classList.contains('items')) return; box.scrollTop = itemsTop; s = picked(p);
    if (s) key = s.kind === 'zone' ? 'zone:' + s.zn : s.kind === 'pipe' ? 'pipe:' + s.pipe : s.kind === 'fitting' ? 'fitting:' + s.ft : s.kind === 'opening' && s.op ? 'opening:' + s.op : /^(room|opening|align)$/.test(s.kind) ? 'room:' + s.id : '';
    box.querySelectorAll('.hi-row').forEach(function (x) { if (x.getAttribute('data-key') === 'item:' + key) { row = x; x.setAttribute('aria-current', 'true'); } else x.removeAttribute('aria-current'); });
    if (row && key !== itemsKey) { a = box.getBoundingClientRect(); b = row.getBoundingClientRect(); if (b.top < a.top + 8) box.scrollTop -= a.top + 8 - b.top; else if (b.bottom > a.bottom - 8) box.scrollTop += b.bottom - a.bottom + 8; itemsTop = box.scrollTop; }
    itemsKey = key;
  }

  // ---------- Nagyítás és mozgatás ----------
  // Két ujjal nagyítható és mozgatható, a nagyított rajz egy ujjal is. Egérrel húzható, görgővel nagyítható.
  var quit = null; // a rajzon épp tartó mozdulat eldobása (abort)
  /* Mi van a rajz e pontján a hosszú nyomáshoz (js/home-info-ui.js): { fit } | { pipe }, vagy null. Letevő eszköznél csak a meglévő szerelvény, csőrajzolás közben a cső sem, hogy a következő pont helyén ne ugorjon fel */
  function infoAt(svg, x, y, wide) {
    var m = mode(), q, h; if (!isHome(svg) || m === 'room' || m === 'walls' || pen.length) return null; if (m !== 'select' && !tapsOnly(m) && m !== 'cso') { q = takeAt(svg, x, y, wide); return q && q.fit ? { fit: q.fit.q.f.id } : null; }
    if (m === 'select' && pickGrip(svg, x, y)) return null; q = pickFit(svg, x, y); if (q) return { fit: q.q.f.id }; if (m === 'cso' && laid && !idle()) return null; h = pipeUnder(svg, x, y, null, null); return h && h.d <= FINGER ? { pipe: h.pipe } : null;
  }
  function listen() {
    var touch = null, slide = null, drag = null, eat = false, stroke = null, nudge = null; // nudge: a toll mellett az ujj alatti meglévő elem, rövid koppintásra nyílik
    /* Toll: a mozdulatát a pointer események viszik, ugyanazon az úton, mint az egérét; a touch párját, a kattintását és a tenyeret a js/pen.js szűri ki.
       stroke = { id, x, y: hol ért le, used: elmozdult-e }; csak a rajzon lent lévő tollé, a lebegő toll nem számít. */
    var seen = null, mine = root.Pen.use({
      active: function () { return !!planSVG(); }, owns: function (el) { return !!el.closest && !!el.closest('#app .home-plan'); }, holds: function (el) { return !!el.closest && !!el.closest('.hd-pad'); }, frees: function (el) { return !!el.closest && !!el.closest('#app .hm-bar'); },
      // Két ujjal koppintva visszavonás, hárommal újra; az ujjak apró mozdulata a nézetet sem viszi el
      tapStart: function () { seen = ET.util.clone({ cam: cam, near: near }); },
      tap: function (n) {
        var f = document.activeElement, said; abort(); ui.release(); cam = seen.cam; near = seen.near; if (f && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName)) f.blur(); closePad(); // az éppen írt érték előtte elmentődik
        said = n === 2 && backHalf(); if (said) ui.toast(said); else ui.step(n === 2); repaint();
      }
    });
    function away(e, q) { var d = Math.max(Math.abs(e.clientX - q.x), Math.abs(e.clientY - q.y)); return e.pointerType === 'pen' ? d > (numSlop ? NUM_SLOP : SLOP) : d > SLOP; }
    // Rajzoló eszköznél a számról induló érintés csak az első elmozdulásra rajzol: koppintva a szám átírása nyílik. Nyitott számbillentyűk mellett a koppintás azokat zárja be
    function pressDraw(svg, x, y, wide) {
      var q = grabAt(svg, x, y, true, wide); caught = null; heat(svg, null);
      if (!pad && !numAt(svg, x, y)) { if (q) take(svg, x, y, q); else startDraw(svg, x, y); return; }
      grabWait = { x: x, y: y, timer: null, go: function () { dropWait(); closePad(); if (!svg.isConnected) return; if (!q) { startDraw(svg, x, y); return; } take(svg, x, y, q); if (grabWait) grabWait.go(); else if (held) lift(); } };
    }
    // A félbeszakadt mozdulat eldobása: a terv nem változik
    quit = abort; function abort() { if (act || held || stroke) ui.release(); caught = null; touch = slide = drag = stroke = null; drop(); stopDraw(); }
    function plan(e) { return e.target.closest && e.target.closest('#app .home-plan'); }
    function pair(t) { return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: Math.max(20, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)) }; }
    // a rajzon lévő két ujj; a harmadik nem számít. fs: a valódi ujjak, a lent maradt tenyér nélkül
    function start(e) {
      var svg = plan(e), fs = root.Pen.fingers(e.touches), f = fs[0], one = svg && fs.length === 1, sel = mode() === 'select'; touch = slide = caught = nudge = null; drop(); stopDraw();
      if (svg && !sel) freeCam(svg);
      if (one && !sel && fingerDraws()) { pressDraw(svg, f.clientX, f.clientY, true); return; }
      if (one && !sel) nudge = { q: touchable(svg, f.clientX, f.clientY), t: e.timeStamp };
      if (one && sel) {
        var q = grabAt(svg, f.clientX, f.clientY, true) || {}, me = onOf(ui.plan()); if (q.grip) { waitGrip(svg, f.clientX, f.clientY, q.grip); return; }
        if (q.fit) { waitFit(svg, f.clientX, f.clientY, q.fit, q.fit.q.f.id === me.ft); return; } // ami ki van jelölve, az tartás nélkül húzható
        if (q.zone) waitZone(svg, f.clientX, f.clientY, q.zone, q.zone.z.id === me.zn, function () { slide = null; });
        if (q.pipe && waitPipe(svg, f.clientX, f.clientY, q.pipe, false, function () { slide = null; }) === 'now') return;
        if (q.op && (held = hold(svg, f.clientX, f.clientY, q.op))) if (q.op.op.id === me.op) held.now = true; else held.timer = setTimeout(function () { lift(); if (navigator.vibrate) { try { navigator.vibrate(15); } catch (er) { /* nem kritikus */ } } }, HOLD_MS);
        if (q.wall || q.room) waitGrab(svg, f.clientX, f.clientY, q.wall || q.room, function () { slide = null; });
      }
      if (one) { var S1 = sizeOf(svg), c1 = camOf(svg, S1); slide = { svg: svg, x: f.clientX, y: f.clientY, k: c1.k, cx: c1.x, cy: c1.y, on: false }; }
      if (!svg || e.targetTouches.length < 1 || fs.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      var S = sizeOf(svg), t = pair(fs), c = camOf(svg, S); touch = { svg: svg, k: c.k, d: t.d, at: pointAt(svg, S, t.x, t.y) };
    }
    document.addEventListener('touchstart', start, { passive: false });
    document.addEventListener('touchmove', function (e) {
      var fs = root.Pen.fingers(e.touches), f = fs[0]; if (!f) return;
      if (act && fs.length === 1) { if (e.cancelable) e.preventDefault(); if (act.svg.isConnected) nextDraw(f.clientX, f.clientY); else stopDraw(); return; }
      if (grabWait && Math.max(Math.abs(f.clientX - grabWait.x), Math.abs(f.clientY - grabWait.y)) > SLOP) { if (grabWait.go && fs.length === 1) { if (e.cancelable) e.preventDefault(); grabWait.go(); if (act) stepDraw(f.clientX, f.clientY); return; } dropWait(); }
      if (held && fs.length === 1) {
        if (!held.svg.isConnected) { drop(); return; }
        if (held.on) { if (e.cancelable) e.preventDefault(); moveHeld(f.clientX, f.clientY); return; }
        if (Math.max(Math.abs(f.clientX - held.x), Math.abs(f.clientY - held.y)) <= SLOP) return;
        if (held.now) { slide = null; if (e.cancelable) e.preventDefault(); lift(); moveHeld(f.clientX, f.clientY); return; } drop();
      }
      if (slide && fs.length === 1 && slide.svg.isConnected) {
        var dx = f.clientX - slide.x, dy = f.clientY - slide.y; if (!slide.on && Math.max(Math.abs(dx), Math.abs(dy)) <= SLOP) return;
        slide.on = true; if (e.cancelable) e.preventDefault(); setCam(slide.svg, sizeOf(slide.svg), slide.k, slide.cx - dx / slide.k, slide.cy - dy / slide.k); return;
      }
      if (!touch || fs.length !== 2 || !touch.svg.isConnected) return;
      if (e.cancelable) e.preventDefault();
      var t = pair(fs); zoomAt(touch.svg, sizeOf(touch.svg), touch.k * t.d / touch.d, touch.at.x, touch.at.y, t.x, t.y);
    }, { passive: false });
    document.addEventListener('touchend', function (e) { touch = null; dropWait(); if (nudge && nudge.q && slide && !slide.on && e.timeStamp - nudge.t <= HOLD_MS) caught = nudge.q; nudge = null; if (act) { if (e.cancelable) e.preventDefault(); slide = null; endDraw(); return; } if (slide && slide.on && e.cancelable) e.preventDefault(); slide = null; if (held && held.on) { if (e.cancelable) e.preventDefault(); finishHeld(); } else drop(); }, { passive: false }); // húzás után nincs kattintás
    document.addEventListener('touchcancel', abort);
    document.addEventListener('pointercancel', function (e) { if (e.pointerType !== 'touch') abort(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) abort(); });
    window.addEventListener('blur', abort);
    document.addEventListener('contextmenu', function (e) { if (held || act || grabWait || stroke) e.preventDefault(); });
    document.addEventListener('gesturestart', function (e) { if (plan(e)) e.preventDefault(); }); // iPhone: az oldal nagyítása

    document.addEventListener('wheel', function (e) {
      var svg = plan(e); if (!svg) return; e.preventDefault();
      var S = sizeOf(svg), c = camOf(svg, S), m = pointAt(svg, S, e.clientX, e.clientY), step = e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 300 : 1) * (e.ctrlKey ? 5 : 1);
      zoomAt(svg, S, c.k * Math.exp(-Math.max(-300, Math.min(300, step)) / 500), m.x, m.y, e.clientX, e.clientY);
    }, { passive: false });
    document.addEventListener('pointerdown', function (e) {
      eat = false; drag = null; var svg = e.pointerType !== 'touch' && e.button === 0 && plan(e), tip = e.pointerType === 'pen';
      if (tip) abort(); if (!svg) return; // amit a toll előtt letett tenyér kezdett, az elvész
      if (tip && root.Pen.owned(mine)) { stroke = { id: e.pointerId, x: e.clientX, y: e.clientY, used: false }; if (!penSeen) { penSeen = true; ui.store.set('et.pen', true); } } // a kapcsoló a mozdulat végén jelenik meg
      numSlop = !!numAt(svg, e.clientX, e.clientY);
      if (mode() !== 'select') { freeCam(svg); pressDraw(svg, e.clientX, e.clientY); return; }
      dropWait(); var q = grabAt(svg, e.clientX, e.clientY, tip) || {}; heat(svg, null); if (q.grip) { waitGrip(svg, e.clientX, e.clientY, q.grip); return; }
      if (q.fit) { waitFit(svg, e.clientX, e.clientY, q.fit, true); return; } if (q.pipe) { waitPipe(svg, e.clientX, e.clientY, q.pipe, true); return; }
      if (q.zone) { waitZone(svg, e.clientX, e.clientY, q.zone, true); return; } if (q.op) { held = hold(svg, e.clientX, e.clientY, q.op); return; }
      if (q.wall || q.room) waitGrab(svg, e.clientX, e.clientY, q.wall || q.room, function () { drag = null; }, tip);
      var S = sizeOf(svg), c = camOf(svg, S); drag = { svg: svg, x: e.clientX, y: e.clientY, k: c.k, cx: c.x, cy: c.y, on: false };
    });
    // Lebegő toll, gomb nélkül mozgó egér: képkockánként legfeljebb egyszer
    var hover = null;
    function hovered() { var q = hover, svg = planSVG(), on, n; hover = null; if (!q || !svg || pad) return; on = q.over && q.over.isConnected && !act && !held && !grabWait && !drag && !touch && !slide; if (on) n = numAt(svg, q.x, q.y); heat(svg, n ? { num: n } : on ? grabAt(svg, q.x, q.y, q.tip) : null); ghostTo(svg, on && !n ? q : null); }
    function hoverTo(e, svg) { if (e.pointerType === 'touch') return; if (!hover) requestAnimationFrame(hovered); hover = { x: e.clientX, y: e.clientY, over: e.buttons ? null : svg, tip: e.pointerType === 'pen' }; }
    document.addEventListener('pointermove', function (e) { hoverTo(e, plan(e)); });
    document.addEventListener('pointerout', function (e) { if (plan(e) && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('#app .home-plan'))) hoverTo(e, null); });
    document.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'pen') { if (!stroke || e.pointerId !== stroke.id) return; if (away(e, stroke)) stroke.used = true; }
      if (act && e.pointerType !== 'touch') { if (!(e.buttons & 1) || !act.svg.isConnected) stopDraw(); else nextDraw(e.clientX, e.clientY); return; }
      if (grabWait && e.pointerType !== 'touch' && away(e, grabWait)) { if (grabWait.go && (e.buttons & 1)) { grabWait.go(); if (act) stepDraw(e.clientX, e.clientY); return; } dropWait(); }
      if (held && e.pointerType !== 'touch') {
        if (!(e.buttons & 1) || !held.svg.isConnected) { drop(); return; }
        if (!held.on && away(e, held)) lift(); if (held.on) moveHeld(e.clientX, e.clientY); return;
      }
      if (!drag) return; if (!(e.buttons & 1) || !drag.svg.isConnected) { drag = null; return; }
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.on && !away(e, drag)) return;
      if (!drag.on && e.pointerType === 'pen' && !roomy()) freeCam(drag.svg); // tollal a teljes egészében látszó rajz is tolható
      drag.on = true; setCam(drag.svg, sizeOf(drag.svg), drag.k, drag.cx - dx / drag.k, drag.cy - dy / drag.k);
    });
    document.addEventListener('pointerup', function (e) {
      var s = stroke; if (e.pointerType === 'pen') { if (!s || e.pointerId !== s.id) return; stroke = null; if (away(e, s)) s.used = true; if (act && act.svg.isConnected) stepDraw(e.clientX, e.clientY); }
      if (e.pointerType !== 'touch') { dropWait(); if (act) { eat = true; drag = null; endDraw(); return; } } eat = !!drag && drag.on; drag = null; if (held && e.pointerType !== 'touch') { eat = held.on; finishHeld(); }
      if (e.pointerType === 'pen' && !s.used) penTap(s.x, s.y);
    });
    // A toll rövid koppintása ugyanaz, mint a kattintás; az éppen írt mező értéke előtte elmentődik
    function penTap(x, y) {
      var f = document.activeElement, svg; if (f && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName)) f.blur();
      if ((svg = planSVG())) click('plan', svg, { clientX: x, clientY: y });
    }
    document.addEventListener('click', function (e) { if (eat && e.detail) { e.stopPropagation(); e.preventDefault(); } eat = false; }, true); // húzás után nem nyílik meg a szoba
    window.addEventListener('resize', paint);
    document.addEventListener('scroll', function (e) { if (e.target.classList && e.target.classList.contains('hd-tools')) { toolsAt[group] = e.target.scrollLeft; fadeTools(); } else if (e.target.classList && e.target.classList.contains('hi-list') && e.target.offsetHeight) itemsTop = e.target.scrollTop; }, true);
    // a fejléc Visszavonás gombja félbehagyott falaknál és csőnél az utolsó pontot veszi vissza
    document.addEventListener('click', function (e) { if (e.target.closest('[data-act="undo"]') && backHalf()) e.stopPropagation(); }, true);
    document.addEventListener('input', function (e) { if (e.target.id === 'dict-text') dictText(e.target); });
    document.addEventListener('change', function (e) { var k = e.target.getAttribute('data-key') || ''; if (k.indexOf('dict:') === 0) dictField(k.split(':'), e.target.value); });
    var dlg = document.getElementById('sheet'), pull = null;
    dlg.addEventListener('focusin', function (e) { markWall(); if (docked() && e.target.matches('.hv input') && !e.target.readOnly) e.target.select(); }); // koppintás után rögtön az új méret írható
    dlg.addEventListener('focusout', function () { setTimeout(markWall, 0); });
    dlg.addEventListener('input', function (e) { var a = e.target.closest('.auto'); if (a) a.setAttribute('data-v', e.target.value || e.target.placeholder); });
    dlg.addEventListener('close', closed);
    document.addEventListener('pointerdown', function (e) { // a megnyitott menü máshová koppintva bezárul
      var s = ui.sheet(); if (s && s.menu && !e.target.closest('.hs-menu, [data-act="more"]')) { s.menu = false; ui.render(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return; if (act) { stopDraw(); return; } var s = ui.sheet();
      if (s && docks(s)) { e.preventDefault(); var f = document.activeElement; if (f && dlg.contains(f)) f.blur(); if (s.menu) { s.menu = false; ui.render(); } else { keep(); ui.closeSheet(); } }
      else if (!s && kept && planSVG()) letGo();
      else if (!s && view === '3d' && document.querySelector('#app .hm-3d')) show('plan');
    });
    document.addEventListener('pointerdown', function (e) { if (pad && !plan(e) && !(e.target.closest && e.target.closest('.hd-pad'))) closePad(); }); // a rajzon a koppintás zárja be (planClick)
    window.addEventListener('keydown', padType, true);
    // Tollal a gomb és a mező a felemeléskor szól, akkor is, ha a toll közben elcsúszott annyit, hogy a böngésző már nem küldene kattintást
    var tipAt = null;
    document.addEventListener('pointerdown', function (e) {
      tipAt = null; if (e.pointerType !== 'pen') return; var i = numInput(e.target), k = e.target.closest && e.target.closest('.hd-pad [data-k]');
      if (i && !penSeen) { penSeen = true; ui.store.set('et.pen', true); } if (i) ownKeys(); if (i || k && root.Pen.owned(mine)) tipAt = { id: e.pointerId, x: e.clientX, y: e.clientY, i: i, k: k };
    });
    document.addEventListener('pointerup', function (e) {
      var q = tipAt; tipAt = null; if (!q || e.pointerId !== q.id || Math.hypot(e.clientX - q.x, e.clientY - q.y) > 2 * NUM_SLOP) return;
      ui.release(); // a kattintás már nem ér ide, a rajz ne várjon rá
      if (q.k) padKey(q.k.getAttribute('data-k')); else if (q.i.isConnected) openField(q.i);
    });
    document.addEventListener('click', function (e) { if (e.target.readOnly && e.target.matches(NUM_INPUT)) openField(e.target); });
    // A lap a fejlécénél fogva feljebb húzható, lefelé húzva bezárul
    dlg.addEventListener('pointerdown', function (e) { pull = docked() && !sideways() && e.target.closest('.sheet-head') && !e.target.closest('button, input') ? { y: e.clientY } : null; });
    document.addEventListener('pointermove', function (e) { if (pull) dlg.style.transform = e.clientY > pull.y ? 'translateY(' + (e.clientY - pull.y) + 'px)' : ''; });
    ['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, function (e) {
      if (!pull) return; var d = e.clientY - pull.y; pull = null; dlg.style.transform = ''; if (n !== 'pointerup') return;
      if (d < -30) dlg.classList.add('tall'); else if (d > 60) { if (dlg.classList.contains('tall')) dlg.classList.remove('tall'); else { keep(); ui.closeSheet(); return; } } paint();
    }); });
  }
  function paint() {
    var box = document.getElementById('dict-text'); if (box && box.scrollHeight > box.clientHeight) box.style.height = box.scrollHeight + 'px'; // a hosszabb szöveg is látszódjon, a max-height-ig
    drop(); stopDraw(); ghost = null; var sh = ui.sheet(); document.getElementById('sheet').classList.toggle('mini', !!sh && !!sh.mini); if (!sh || !sh.mini || mode() === 'select') sideTo(false);
    var p = ui.plan(), hm = document.querySelector('#app .hm'), st = hm && hm.querySelector('.hm-stage'), host = hm && hm.querySelector('.hm-3d');
    if (ui.sheet() || !(planSVG() ? curTool() === 'select' : host && kept && /^(fitting|opening|pipe|zone)$/.test(kept.kind))) kept = null; if (!planSVG() && !(pad && pad.unit)) closePad(); ownKeys(); placeField();
    if (hm) hm.classList.toggle('side', roomy() && document.getElementById('sheet').open && sideways());
    if (hm) { hm.classList.toggle('hd-full', roomy()); fitItems(hm); }
    if (!hm && laid && laid.back.length && !laid.told) { laid.told = true; leavePipe(); }
    if (st && st.firstElementChild.getAttribute('data-on') !== JSON.stringify(onOf(p))) st.firstElementChild.outerHTML = stage(p); // más szoba vagy nyílás lett kiválasztva
    var pre = host && HA.preview(); // az automatikus csövezés lapja mellett az elkészülő csövek látszanak, szerkeszteni addig nem lehet
    if (host) root.Home3D.show(pre ? pre.plan.home : p.home, { host: host, hidden: veiled, quiet: pre ? null : HC.quiet, icon: function (k) { return KIND_ICONS[k] ? svgIc(KIND_ICONS[k]) : ''; }, look: pre ? HW.look3d(HC.look3d(pre.plan, pre.R), pre.plan, pre.R) : HV.look3d(HW.look3d(HC.look3d())), edit: pre ? null : root.Home3DEdit, fix: todoGo, leave: function () { show('plan'); },
      todos: function () { return pre ? [] : todos(p).concat(checks(p)); }, auto: function () { HA.click('haopen', host); }, room: function (id) { openS({ kind: 'room', id: id }); } }); else root.Home3D.close();
    paintTools(); fadeTools(true); document.querySelectorAll('svg.plan').forEach(place); markWall(); if (hm) markItems(hm, p);
  }

  HC.link = function () {
    var kit = { ui: ui, head: head, row: row, segR: segR, selectR: selectR, openPipe: function (id) { openPipe({ pipe: id }); showPipe(id); }, label: label, find: find, picked: picked, pickFit: pickFit, pipeAt: function (svg, x, y) { var h = pipeUnder(svg, x, y, null, null); return h && h.d <= FINGER ? h.pipe : null; }, pickTool: function (id) { if (tapsOnly(id)) group = 'villany'; pickTool(id); }, tool: curTool, villany: function () { return group === 'villany'; }, toVillany: function () { if (group !== 'villany' || curTool() !== 'select') { group = 'villany'; pickTool('select'); } }, boxAt: boxAt,
      joinPipe: joinPipe, infoAt: infoAt, abort: function () { if (quit) quit(); }, say: say, hint: hint, broad: broad, leave: leaveOpening, view: function () { return view; }, show: show, calc: HC.calc,
      sizeSeg: sizeSeg, readSize: readSize, SIZE_HELP: SIZE_HELP, about: about, go: todoGo, screenOf: screenOf, pipeLines: pipeLines, lanesOf: lanesOf, fitSVG: fitSVG, fitZoom: fitZoom, fitSymbol: fitSymbol, sceneOf: sceneOf, labelsOf: labelsOf, widthOf: widthOf, boxAt: boxAt, crosses: crosses, drawnSegs: drawnSegs,
      unveiled: function (fn) { var v = veiled; veiled = {}; try { return fn(); } finally { veiled = v; } }, // a nyomtatott rajzon minden felület csövei látszanak
     
      num: num, box: box, alerts: alerts, layout: layout, roomIn: roomIn, pick: pick, roundTo: roundTo, snapOn: function () { return snapOn; } }; HC.init(kit); root.DocPlan.init(kit); HW.init(kit); HA.init(kit); HB.init(kit); HS.init(kit); HQ.init(kit); HV.init(kit); HZ.init(kit); root.HomeInfo.init(kit);
  };
  // A teljes dokumentáció hiánylistájához: a teendők és a párhibák, azok nélkül, amelyeket az ET.docLacks és az ET.homeBomNotes maga sorol fel
  function docTodos(p) { return todos(p).filter(function (x) { return !x.ring && !x.own; }).concat(checks(p)); }
  root.HomeUI = { todos: docTodos, wide: broad, owns: function (s) { return docks(s) || s.kind === 'dict'; }, docks: docks, init: function (helpers) { ui = helpers; snapOn = ui.store.get('et.snap') !== false; itemsOn = ui.store.get('et.items') !== false; penSeen = ui.store.get('et.pen') === true; fingerOn = ui.store.get('et.penfinger') === true; kindOf = ui.store.get('et.fitkind') || {}; surf = SURF[ui.store.get('et.pipeon')] ? ui.store.get('et.pipeon') : 'aljzat'; bore = ET.pipeSizeOf(ui.store.get('et.pipesize')); HC.link(); init3d(); listen(); }, tab: tab, sheet: sheetView, field: field, keep: keep, click: click, find: find, paint: paint, forget: forgetDraft };
})(window);
