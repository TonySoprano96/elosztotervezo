/* Lakástervező – automatikus csövezés gombnyomásra, képernyő nélkül (tests/home.test.js). A lap és az előnézet: js/home-auto-ui.js.

   Szilveszter szabálya (TERV.md, 13/g, 2026-12-23): az elosztótól szobánként egy gerinccső megy a szoba kötődobozáig, onnan ágazik le minden cső a dugaljakhoz,
   kapcsolókhoz, lámpákhoz, kiállásokhoz; mindegyik külön. Választható (chain), hogy egy szoba azonos körű dugaljai egymás után legyenek
   felfűzve: ilyenkor csak az elsőhöz megy cső a dobozból, a többi a legközelebbi előzőtől kap, a falban a legrövidebb úton, a dugalj magasságában is. A fali cső a falakon körbe, 90 fokban megy, ET.pipeBelow-val a mennyezet alatt,
   és csak a végén, függőlegesen megy le vagy fel. Feltételezés, amit a lap is kimond: a doboz helye és magassága, a lámpa csöve a födémben.
   Ez a dobozos mód; o.star mellett a js/home-star.js csillagpontos útjai készülnek (Szilveszter, 2026-12-24), a fali cső magassága és a doboz szabályai közösek.
   Csak hozzátesz: a meglévő csőhöz, szerelvényhez nem nyúl, és amihez már vezet cső (az elosztótól vagy a szoba dobozától), oda nem húz újat.
   A kész csövek ugyanolyanok, mint a kézzel rajzoltak: az ET.addPipe veszi fel őket, a hosszukat és a hibáikat az ET.pipeShape adja. */
(function (root) {
  'use strict';
  var ET = root.ET, uid = ET.util.uid;

  // Kapcsoló–lámpa párok, amelyek így nem köthetők be: [{ text, room, fitting: ahol javítható, rooms: a kapcsolók szobái }]
  ET.pairIssues = function (home) {
    var out = []; ET.pairs(home).forEach(function (q) {
      var turn = q.switches.filter(function (f) { return f.kind === 'valto' || f.kind === 'kereszt'; }), ends = turn.filter(function (f) { return f.kind === 'valto'; }).length, one = q.switches[0]; if (!one) return;
      function add(text) { out.push({ text: q.letter + ' pár: ' + text, room: one.room, fitting: one.id, rooms: q.switches.map(function (f) { return f.room; }) }); }
      if (turn.length && ends !== 2) add((ends === 1 ? 'csak egy váltókapcsoló van benne.' : ends + ' váltókapcsoló van benne.') + ' Két váltó kell hozzá, közéjük keresztkapcsoló jöhet.');
      if (!turn.length && q.lamps.length && q.switches.length > 1 && q.switches.length > q.lamps.length) add(q.switches.length + ' kapcsoló és ' + q.lamps.length + ' lámpa. Ha ugyanazt több helyről kapcsolják, oda váltókapcsoló kell.');
    }); return out;
  };

  // A nyomvonal szabályai egy helyen: ET.ROUTE (js/home-data.js); a mennyezet alatti magasság: ET.PIPE_BELOW, tervenként home.below
  var RULE = ET.ROUTE, EDGE = RULE.opening, BESIDE = RULE.boxDoor, NEAR_DOOR = RULE.boxNear, CORNER = RULE.boxCorner, APART = RULE.boxApart, MAX_SPINE = RULE.maxSpine;
  // Az útkeresés súlyai, nem méretek: ismeretlen magasságú nyíláson vagy vastagságú falon csak akkor megy át, ha nincs más út; nem a mennyezet alatt csak kényszerből fut
  var SOFT = 30000, LOW = 20, TURN = .01;

  function n(v) { return typeof v === 'number'; }
  function by(list, id) { return list.filter(function (x) { return x.id === id; })[0] || null; }
  function sum(list, fn) { return list.reduce(function (s, x) { return s + fn(x); }, 0); }
  function upper(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function consumer(f) { return !ET.isBoard(f) && f.kind !== 'doboz'; }

  // ---- A falak az útkereséshez ----
  /* { lay, sides: a zárt alakú szobák falai (ET.wallSides), us: a falon a szóba jövő helyek, holes: [{ lo, hi, z0, z1, sure }] a falat áttörő nyílások, a túloldalról
     felvettek is, contacts: a közös falak, thin: ismeretlen vastagságú, H: a mennyezet alatti magasság szobánként, null: nem számolható } */
  function world(home, lay) {
    var W = { lay: lay, below: ET.pipeBelow(home), side: {}, H: {} }, sides = ET.wallSides(lay).filter(function (s) { return s.item.shape.area !== null; }), all = ET.wallContacts(lay);
    W.sides = sides; sides.forEach(function (s, i) { s.no = i; W.side[s.id] = s; s.room = s.item.room; });
    W.contacts = all.filter(function (c) { return W.side[c.a.id] && W.side[c.b.id]; }).map(function (c) {
      var a = W.side[c.a.id], b = W.side[c.b.id], ids = [a.room.id, b.room.id];
      return { a: a, b: b, lo: c.lo, hi: c.hi, gap: c.gap, thin: !c.gap && !ET.splitOf(home, a.id) && lay.issues.some(function (e) { return e.code === 'vastagsag' && e.rooms.indexOf(ids[0]) >= 0 && e.rooms.indexOf(ids[1]) >= 0; }) };
    });
    lay.rooms.forEach(function (it) { var h = it.room.height; W.H[it.room.id] = it.shape.area !== null && n(h) && h > W.below ? h - W.below : null; });
    sides.forEach(function (s) { s.holes = []; s.next = {}; });
    function holesOf(w) {
      return w.room.openings.filter(function (o) { return o.wall === w.id && o.left !== null && o.width; }).map(function (o) {
        var u = w.start + w.step * o.left, v = u + w.step * o.width, low = !o.type || !ET.OPENINGS[o.type].sill ? 0 : n(o.sill) ? o.sill : null, top = low === null || o.height === null ? null : low + o.height;
        return { id: o.id, lo: Math.min(u, v), hi: Math.max(u, v), z0: low || 0, z1: top === null ? Infinity : top, sure: low !== null && top !== null, o: o, room: w.room };
      });
    }
    sides.forEach(function (s) {
      var from = [s]; W.contacts.forEach(function (c) { if (c.a === s) from.push(c.b); if (c.b === s) from.push(c.a); });
      from.forEach(function (w) { holesOf(w).forEach(function (h) { if (h.hi > s.lo && h.lo < s.hi && !s.holes.some(function (x) { return x.lo === h.lo && x.hi === h.hi && x.z0 === h.z0 && x.z1 === h.z1; })) s.holes.push(h); }); });
      s.us = [s.lo, s.hi]; free(s, EDGE).forEach(function (g) { s.us.push(g[0], g[1]); });
    });
    W.contacts.forEach(function (c) { [c.a, c.b].forEach(function (s) { s.us.push(c.lo, c.hi); }); });
    spread(W, null); spread(W, null); sides.forEach(function (s) { s.us = tidy(s.us); });
    lay.rooms.forEach(function (it) { it.shape.walls.forEach(function (w, i, l) { var a = W.side[w.id], b = W.side[l[(i + 1) % l.length].id]; if (a && b) { a.next[a.start + a.step * w.len] = b; b.next[b.start] = a; } }); });
    return W;
  }
  function tidy(l) { return l.slice().sort(function (a, b) { return a - b; }).filter(function (v, i, x) { return !i || v !== x[i - 1]; }); }
  // A közös falon az egyik oldal helyei a másikon is szóba jönnek: ott mehet át a cső. us: { fal: helyek }, null: a falak saját listái
  function spread(W, us) {
    W.contacts.forEach(function (c) {
      var a = us ? us[c.a.id] || c.a.us : c.a.us, b = us ? us[c.b.id] || c.b.us : c.b.us;
      function put(s, list, from) { var add = from.filter(function (u) { return u > c.lo && u < c.hi && list.indexOf(u) < 0; }); if (!add.length) return; if (us) us[s.id] = tidy(list.concat(add)); else add.forEach(function (u) { list.push(u); }); }
      put(c.b, b, a); put(c.a, a, b);
    });
  }
  // A fal nyílások közti részei, a nyílás szélétől gap távolságra: [[tól, ig]]; keskeny részen a közepe
  function free(s, gap) {
    var at = s.lo, out = []; s.holes.slice().sort(function (a, b) { return a.lo - b.lo; }).concat({ lo: s.hi, hi: s.hi }).forEach(function (h) {
      if (h.lo > at) { var l = at === s.lo ? at : at + gap, r = h.lo === s.hi ? h.lo : h.lo - gap; if (l > r) l = r = Math.round((at + h.lo) / 2); out.push([l, r]); } at = Math.max(at, h.hi);
    }); return out;
  }
  // Átmegy-e a szakasz (vagy a pont) nyíláson: 0: nem, 1: ismeretlen magasságún, 2: biztosan
  function hits(s, u0, u1, z0, z1) {
    var a = Math.min(u0, u1), b = Math.max(u0, u1), c = Math.min(z0, z1), d = Math.max(z0, z1), out = 0;
    s.holes.forEach(function (h) { if ((a === b ? a > h.lo && a < h.hi : b > h.lo && a < h.hi) && (c === d ? c > h.z0 && c < h.z1 : d > h.z0 && c < h.z1)) out = Math.max(out, h.sure ? 2 : 1); }); return out;
  }

  // ---- A legrövidebb út a falakban ----
  /* P, Q: { s: fal, u: helye a rajzon a fal tengelyén, z: magassága }. { cost, len, pts: a közbülső pontok, level }, vagy null, ha a falakban nem jut el oda.
     A vízszintes rész egy csőnél végig egy magasságban van: a bejárt szobák közül a legalacsonyabb mennyezete alatt */
  // near: a szerelvények magasságában is szabadon futhat vízszintesen, nem csak a mennyezet alatt (felfűzött dugaljak); szám: csak ebben a magasságban fut és megy át a falon, a mennyezet alá nem megy fel
  function route(W, P, Q, near) {
    var best = null, max = Math.min(W.H[P.s.room.id], W.H[Q.s.room.id]); if (W.H[P.s.room.id] === null || W.H[Q.s.room.id] === null || P.s.item.group !== Q.s.item.group) return null;
    if (n(near)) return search(W, P, Q, near, 1);
    tidy(Object.keys(W.H).map(function (id) { return W.H[id]; }).filter(function (h) { return h !== null && h <= max; })).reverse().forEach(function (L) {
      if (best && best.bare) return; var r = search(W, P, Q, L, near ? 1 : LOW); if (r && (!best || r.cost < best.cost - .5)) best = r;
    });
    return best;
  }
  function search(W, P, Q, L, low1) {
    var us = {}, base = {}, node = [], total = 0, dist, prev, done, heap = [], end = -1, s;
    [P, Q].forEach(function (p) { if (p.s.us.indexOf(p.u) < 0) us[p.s.id] = tidy((us[p.s.id] || p.s.us).concat(p.u)); }); if (Object.keys(us).length) { spread(W, us); spread(W, us); }
    function low(s) { return tidy([L].concat(s.room === P.s.room ? P.z : [], s.room === Q.s.room ? Q.z : [])); }
    W.sides.forEach(function (s) {
      if (s.item.group !== P.s.item.group || W.H[s.room.id] === null || W.H[s.room.id] < L) return; var U = us[s.id] || s.us, Z = low(s); base[s.id] = { at: total, U: U, Z: Z, s: s };
      U.forEach(function () { Z.forEach(function () { node.push(s.id); total++; }); });
    });
    if (!base[P.s.id] || !base[Q.s.id]) return null;
    function id(s, u, z) { var b = base[s.id], i = b ? b.U.indexOf(u) : -1, k = b ? b.Z.indexOf(z) : -1; return i < 0 || k < 0 ? -1 : b.at + i * b.Z.length + k; }
    function spot(k) { var b = base[node[k]], i = k - b.at; return { b: b, s: b.s, i: Math.floor(i / b.Z.length), k: i % b.Z.length, u: b.U[Math.floor(i / b.Z.length)], z: b.Z[i % b.Z.length] }; }
    // állapot: hely és az irány, amerről érkezett: 0, 1: vízszintesen az x, y tengelyen, 2: függőlegesen
    dist = new Float64Array(total * 3).fill(Infinity); prev = new Int32Array(total * 3).fill(-1); done = new Uint8Array(total * 3);
    function push(c, v) { var i = heap.length, up; heap.push([c, v]); while (i && heap[up = (i - 1) >> 1][0] > c) { heap[i] = heap[up]; i = up; } heap[i] = [c, v]; }
    function pop() {
      var top = heap[0], x = heap.pop(), i = 0, k, m = heap.length; if (!m) return top;
      while ((k = 2 * i + 1) < m) { if (k + 1 < m && heap[k + 1][0] < heap[k][0]) k++; if (heap[k][0] >= x[0]) break; heap[i] = heap[k]; i = k; } heap[i] = x; return top;
    }
    var from = id(P.s, P.u, P.z), to = id(Q.s, Q.u, Q.z); [0, 1, 2].forEach(function (d) { dist[from * 3 + d] = 0; push(0, from * 3 + d); });
    while (heap.length) {
      var q = pop(), v = q[1], at = Math.floor(v / 3), dir = v % 3, a, flat; if (done[v]) continue; done[v] = 1; if (at === to) { end = v; break; }
      a = spot(at); s = a.s; flat = s.axis === 'x' ? 0 : 1;
      var go = function (k, len, d, bad, more) {
        if (k < 0 || bad > 1) return; var w = k * 3 + d, c = q[0] + len * (more || 1) + (d === dir ? 0 : TURN) + (bad ? SOFT : 0); if (c < dist[w]) { dist[w] = c; prev[w] = v; push(c, w); }
      };
      [a.i - 1, a.i + 1].forEach(function (i) { var u = a.b.U[i]; if (u !== undefined) go(a.b.at + i * a.b.Z.length + a.k, Math.abs(u - a.u), flat, hits(s, a.u, u, a.z, a.z), a.z === L ? 1 : low1); });
      [a.k - 1, a.k + 1].forEach(function (k) { var z = a.b.Z[k]; if (z !== undefined) go(a.b.at + a.i * a.b.Z.length + k, Math.abs(z - a.z), 2, hits(s, a.u, a.u, a.z, z)); });
      if (s.next[a.u]) go(id(s.next[a.u], s.next[a.u].axis === s.axis ? a.u : s.at, a.z), 0, dir, 0); // a sarokban a szomszéd fal ugyanaz a hely
      if (a.z === L) W.contacts.forEach(function (c) {
        var o = c.a === s ? c.b : c.b === s ? c.a : null; if (!o || a.u < c.lo || a.u > c.hi || !base[o.id]) return; go(id(o, a.u, L), c.gap, 1 - flat, Math.max(hits(s, a.u, a.u, L, L), hits(o, a.u, a.u, L, L), c.thin ? 1 : 0));
      });
    }
    if (end < 0) return null; var path = [], len = 0, k; for (k = end; k >= 0; k = prev[k]) path.unshift(spot(Math.floor(k / 3)));
    path.forEach(function (p, i) { var o = path[i - 1]; if (o) len += o.s === p.s ? Math.abs(o.u - p.u) + Math.abs(o.z - p.z) : o.s.axis === p.s.axis && o.s.at !== p.s.at ? Math.abs(o.s.at - p.s.at) : 0; });
    return { cost: dist[end], len: len, level: L, bare: dist[end] - len < 1 && len <= Math.abs(L - P.z) + Math.abs(L - Q.z), pts: path.slice(1, -1).filter(function (p, i) { // csak a törések és a falváltások maradnak
      var a = path[i], b = path[i + 2]; return a.s !== p.s || b.s !== p.s || (a.u === p.u) !== (p.u === b.u);
    }).map(function (p) { return { room: p.s.room.id, wall: p.s.id, at: Math.round((p.u - p.s.start) * p.s.step), height: p.z }; }) };
  }
  /* P, Q: két fali hely { room, wall, at, height } bármelyik két szobában. A köztük lévő legrövidebb út pontjai a közbenső szobák falán át, a mennyezet alatt, nyílást
     nem keresztezve; null, ha a falakban nem jut el oda. Kézi rajzolásnál is ez keres utat (ET.pipeStep: far) */
  ET.wallRoute = function (home, lay, P, Q) {
    var W = world(home, lay), p = stop(W, P), q = stop(W, Q), r = p && q && route(W, p, q); return r ? r.pts.map(function (x) { return Object.assign({ on: 'fal' }, x); }) : null;
  };
  // Egy fali szerelvény az útkereséshez; null, ha nem ismert vagy hibás a helye
  function stop(W, f) { var s = W.side[f.wall]; return s && n(f.at) && n(f.height) && f.at <= s.hi - s.lo ? { s: s, u: s.start + s.step * f.at, z: f.height } : null; }

  // A cső vonala az egy egyenesbe eső részek összevonásával
  function trace(shape) {
    var out = []; (shape.path || []).forEach(function (p) {
      var a = out[out.length - 2], b = out[out.length - 1]; if (a && ['x', 'y', 'z'].filter(function (k) { return a[k] === b[k] && b[k] === p[k]; }).length === 2) out.pop(); out.push(p);
    }); return JSON.stringify([shape.path ? out : null, shape.issues.map(function (e) { return e.code + (e.opening || ''); }).sort()]);
  }
  // Minden pont kimarad, amelyik nélkül a cső ugyanott megy
  function lean(home, lay, pipe) {
    var want = trace(ET.pipeShape(home, pipe, lay));
    pipe.runs.forEach(function (r) { for (var i = 0; i < r.pts.length; i++) { var q = r.pts.splice(i, 1)[0]; if (trace(ET.pipeShape(home, pipe, lay)) === want && !ET.pipeSkew(home, pipe, lay)) i = -1; else r.pts.splice(i, 0, q); } });
    return pipe;
  }

  // ---- A födémben, egy szobán belül ----
  /* a, b: a rajz két pontja; first: ezen a tengelyen induljon, ha mindegy (a falra merőlegesen). A falakkal párhuzamos, a szobából ki nem lépő legrövidebb út
     törései szobához kötve; null, ha nincs ilyen */
  function ceiling(it, a, b, first) {
    var X, Y, best = {}, todo = [], hit = null, out = [], dx = b.x - a.x, dy = b.y - a.y;
    X = tidy(it.shape.corners.map(function (c) { return it.x + c.x; }).concat(a.x, b.x)); Y = tidy(it.shape.corners.map(function (c) { return it.y + c.y; }).concat(a.y, b.y));
    function put(i, j, d, cost, prev) { var k = i + ',' + j + ',' + d; if (best[k] && best[k].cost <= cost) return; todo.push(best[k] = { i: i, j: j, d: d, cost: cost, prev: prev }); }
    put(X.indexOf(a.x), Y.indexOf(a.y), first, 0, null); put(X.indexOf(a.x), Y.indexOf(a.y), first === 'x' ? 'y' : 'x', TURN / 2, null);
    while (todo.length) {
      var q = todo.reduce(function (m, x) { return x.cost < m.cost ? x : m; }); todo.splice(todo.indexOf(q), 1); if (X[q.i] === b.x && Y[q.j] === b.y) { hit = q; break; }
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (v) {
        var i = q.i + v[0], j = q.j + v[1], d = v[0] ? 'x' : 'y'; if (X[i] === undefined || Y[j] === undefined || !ET.insideRoom(it.shape, (X[i] + X[q.i]) / 2 - it.x, (Y[j] + Y[q.j]) / 2 - it.y)) return;
        put(i, j, d, q.cost + Math.abs(X[i] - X[q.i]) + Math.abs(Y[j] - Y[q.j]) + (d === q.d ? 0 : TURN), q);
      });
    }
    if (!hit) return null; if (straightish(dx, dy) && hit.cost < Math.abs(dx) + Math.abs(dy) + 1) return []; for (; hit.prev; hit = hit.prev) if (hit.prev.prev && hit.prev.d !== hit.d) out.unshift(hit.prev);
    return out.map(function (q) { var p = ET.roomPoint(it, { x: X[q.i], y: Y[q.j] }); return { room: it.room.id, x: Math.round(p.x), y: Math.round(p.y) }; });
  }
  // Ekkora eltérésnél a kézi rajzolás sem tesz be lépcsőt (ET.PIPE_STEP)
  function straightish(dx, dy) { var a = Math.min(Math.abs(dx), Math.abs(dy)), b = Math.max(Math.abs(dx), Math.abs(dy)); return !a || a <= ET.PIPE_STEP && a * 10 <= b; }

  // Egy cső futásai a dobozból (B) a mennyezeti szerelvényhez. { runs, cost, wall: az út és a falban futó része, csak a 'fal' útnál }, vagy null. lamp: 'fodem': a doboznál megy fel; 'fal': a fal mentén megy, amíg lehet
  function toCeiling(W, B, it, f, lamp) {
    var p = ET.fittingPlace(it, f), H = it.room.height, best = null, pts, u;
    if (lamp !== 'fal' && hits(B.s, B.u, B.u, B.z, H) < 2) { u = {}; u[B.s.axis] = B.u; u[B.s.axis === 'x' ? 'y' : 'x'] = B.s.at; pts = ceiling(it, u, p, B.s.axis === 'x' ? 'y' : 'x'); if (pts) return { runs: [{ on: 'fal', pts: [] }, { on: 'fodem', pts: pts }] }; }
    W.sides.forEach(function (s) {
      if (s.item !== it) return; var u = p[s.axis], k = s.axis === 'x' ? 'y' : 'x', far = Math.abs(p[k] - s.at), foot = {}, r; if (u < s.lo || u > s.hi || hits(s, u, u, W.H[it.room.id], H) > 1) return;
      foot[s.axis] = u; foot[k] = s.at; r = ceiling(it, foot, p, k); if (!r || r.length) return; r = route(W, B, { s: s, u: u, z: W.H[it.room.id] }); if (!r || best && best.cost <= r.cost + far) return;
      best = { cost: r.cost + far, wall: r.cost, runs: [{ on: 'fal', pts: r.pts.concat({ room: it.room.id, wall: s.id, at: Math.round((u - s.start) * s.step), height: W.H[it.room.id] }) }, { on: 'fodem', pts: [] }] };
    });
    return best;
  }

  // ---- A kötődoboz helye ----
  // Hová kerülhet doboz a szobában. { mine: a szoba falai, doorsOf(fal): ajtói, good(fal, hely a bal sarkától, távolság a többi szerelvénytől) }
  function boxRules(W, home, it) {
    var room = it.room, mine = W.sides.filter(function (s) { return s.item === it; }), shut = [];
    function doorsOf(s) { return room.openings.filter(function (o) { return o.wall === s.id && (o.type === 'ajto' || o.type === 'atjaro') && o.left !== null && o.width; }); }
    mine.forEach(function (s) { doorsOf(s).forEach(function (o) { // a kinyitott ajtó mögötti hely: a pánt oldalán a saját falán, sarokhoz közeli pántnál a szomszéd falon is
      if (o.type !== 'ajto' || o.swing !== 'be' || !o.hinge) return; var len = s.hi - s.lo, left = o.hinge === 'bal', pin = left ? o.left : o.left + o.width, k = room.walls.map(function (w) { return w.id; }).indexOf(s.id), m = room.walls.length, w;
      shut.push({ wall: s.id, lo: left ? pin - o.width : pin, hi: left ? pin : pin + o.width });
      if ((left ? pin : len - pin) <= CORNER + EDGE) { w = room.walls[(k + (left ? m - 1 : 1)) % m]; shut.push(left ? { wall: w.id, lo: w.len - o.width, hi: w.len } : { wall: w.id, lo: 0, hi: o.width }); }
    }); });
    // at: a fal bal sarkától
    function good(s, v, apart) {
      var u = s.start + s.step * v; if (v < CORNER || v > s.hi - s.lo - CORNER) return false; if (s.holes.some(function (h) { return u > h.lo - EDGE && u < h.hi + EDGE; })) return false;
      if (shut.some(function (x) { return x.wall === s.id && v > x.lo && v < x.hi; })) return false;
      return !ET.fittings(home).some(function (f) { return f.wall === s.id && n(f.at) && Math.abs(f.at - v) < apart; });
    }
    return { mine: mine, doorsOf: doorsOf, good: good };
  }
  /* A szoba ajtaja mellett, a mennyezet alatt; ajtók közül az elosztóhoz közelebbi mellett (board: ET-hely vagy null). Nem kerül sarokba, nyílásra, a befelé nyíló ajtó
     mögé és más szerelvényre. { wall, at, beside: ajtó mellett van-e }, vagy null, ha sehol nincs hely */
  function boxSpot(W, home, it, board, at) {
    var z = W.H[it.room.id], Q = boxRules(W, home, it), mine = Q.mine, doorsOf = Q.doorsOf, good = Q.good, found = null;
    function far(s, v) { // milyen messze van az elosztótól: a cső útja; ha nem vezethető, akkor légvonalban
      var Q = { s: s, u: s.start + s.step * v, z: z }, r = board && route(W, board, Q), p = {}; if (r) return r.cost; if (!at) return 0; p[s.axis] = Q.u; p[s.axis === 'x' ? 'y' : 'x'] = s.at; return 1e7 + Math.hypot(p.x - at.x, p.y - at.y);
    }
    APART.some(function (apart) {
      mine.forEach(function (s) { doorsOf(s).forEach(function (o) {
        var best = null; [[o.left - BESIDE, -1], [o.left + o.width + BESIDE, 1]].forEach(function (e) {
          for (var d = 0; d <= NEAR_DOOR - BESIDE; d += ET.DRAW_GRID) { var v = e[0] + e[1] * d; if (!good(s, v, apart)) continue; var q = { wall: s.id, at: v, off: d, far: far(s, v), beside: true }; if (!best || q.off < best.off || q.off === best.off && q.far < best.far) best = q; break; }
        });
        if (best && (!found || best.far < found.far)) found = best;
      }); }); return found;
    });
    if (found) return found;
    APART.some(function (apart) { // nincs ajtó, vagy nincs mellette hely: bármelyik fal, ahová a legrövidebb a gerinc
      mine.forEach(function (s) {
        var len = s.hi - s.lo, l = []; for (var v = CORNER; v <= len - CORNER; v += ET.DRAW_GRID) if (good(s, v, apart)) l.push(v);
        [l[0], l[l.length >> 1], l[l.length - 1]].forEach(function (v) { if (v === undefined) return; var d = far(s, v); if (!found || d < found.far) found = { wall: s.id, at: v, far: d, beside: false }; });
      }); return found;
    });
    return found;
  }

  // ---- Az egész ----
  // Azok a szobák, ahová csövet lehet húzni: van bennük bekötendő szerelvény vagy fali kötődoboz. [{ id, name, n: hány bekötendő szerelvény }]
  ET.autoRooms = function (home) {
    return home.rooms.map(function (r) { var l = ET.fittings(home).filter(function (f) { return f.room === r.id; }); return { id: r.id, name: ET.roomLabel(home.rooms, r), n: l.filter(consumer).length, box: l.some(function (f) { return f.kind === 'doboz' && f.on === 'fal'; }) }; }).filter(function (r) { return r.n || r.box; });
  };
  // Csővel összekötött szerelvények: a visszaadott függvény megmondja, van-e út a kettő között. A cső felvétele után add() hívandó
  function joints(home) {
    var up = {}; function top(id) { while (up[id] !== undefined) id = up[id]; return id; }
    function add(c) { var a = top(c.a), b = top(c.b); if (a !== b) up[a] = b; } (home.pipes || []).forEach(add); return { add: add, same: function (a, b) { return !!a && !!b && top(a) === top(b); } };
  }
  /* A hiányzó dobozok és csövek. Nem módosítja a tervet: a home a kiegészített lakás, azt a hívó teszi a tervbe.
     o: { ring: felújítás, csak falban, a mennyezet alatt (a star mellett; ilyenkor a via nem számít, a light 'aljzat' vagy 'fodem' is lehet, ha a boxes 'szoba' vagy 'ag': akkor a lámpák és a kapcsolók a js/home-star.js szerint), boxes: 'szoba': szobánként egy cső és egy doboz (js/home-ring.js), apart: { szoba: true }: ott a saját körű kiállás külön csövön | 'ag': minden lemenő ág fölött doboz | 'kor': körönként legfeljebb egy, fork, chain, count: { szoba: n }: hány doboz van egy szobában (js/home-ring.js), pass: a szomszéd szoba a kapcsoló alatti dugaljnál átfúrva kap, solo: { szoba: true }: ez mégis az elosztótól, crowd: [[szobák]]: ezek együtt nem férnek egy csőbe | trunk: az elosztótól a szobáig 'kor': körönként egy cső | 'szoba': egy közös;
     join: ami egy úton megy, az egy cső, több kör vezetékével, legfeljebb a MAX_SPINE csőben (js/home-star.js: shares, js/home-ring.js: connect);
     star: csillagpontosan, via: a dugaljak és a kiállások köre 'fal' | 'aljzat' | 'fodem', light: a világításé ugyanígy, híján a via, way: 'derek' | 'egyenes'; ilyenkor csak a rooms, a branch és a wires számít még; rooms: a szobák azonosítói vagy null (mind), spine, branch: a gerinc és a leágazás mérete, mm vagy null, each: körönként külön gerinccső, shared: egy közös gerinc az első dobozig, onnan a többi szoba doboza (ilyenkor az each nem számít), link: a dobozok közti cső mérete, chain: a dugaljak körönként felfűzve, lamp: 'fodem' | 'fal', wires: a vezetékek is a körökből; ilyenkor a meg nem adott méret a legkisebb, amelyikben elférnek (ET.PIPE_FILL), each lehet { szoba: true } is }
     { home, passes: [{ room, from }]: melyik szoba melyikből kap a dugaljaknál átfúrva, a bekötés sorrendjében (o.pass), paired: hány kapcsoló és lámpa kapott párt, boxes, spines, branches: az új elemek azonosítói, links: a spines közül a két doboz köztiek, len: az új csövek hossza, unsure: van köztük nem teljesen ismert hosszú, loose: van új doboz, amelyik nem ajtó mellé került,
       lamps: mennyezeti szerelvényhez is készült cső, over, tight: az új csövek, amelyekbe a vezetékek nem férnek, illetve szorosan, bare: hány vezetékes csőnek nincs mérete,
       notes: [{ level: 'error': kimaradt valami, 'warn', text, room, fitting, focus }] } */
  ET.autoPipe = function (p, o) {
    var home = ET.util.clone(p.home), lay = ET.homeLayout(home.rooms, home.links), W = world(home, lay), J = joints(home), board = ET.boardOf(home), B = board && stop(W, board), spot = null, todo = [];
    var out = { home: home, passes: [], paired: 0, boxes: [], spines: [], links: [], branches: [], len: 0, unsure: false, loose: false, lamps: false, over: [], tight: [], bare: 0, notes: [] }, want = ET.autoRooms(home).filter(function (r) { return !o.rooms || o.rooms.indexOf(r.id) >= 0; });
    function item(id) { return lay.rooms.filter(function (it) { return it.room.id === id; })[0] || null; }
    function name(id) { return ET.roomLabel(home.rooms, by(home.rooms, id)); }
    function note(level, text, more) { if (out.notes.some(function (x) { return x.text === text; })) return; out.notes.push(Object.assign({ level: level, text: text, room: null, fitting: null, focus: null }, more)); }
    function add(list, a, b, runs, size, circuit, way) {
      var c = { a: a, b: b, runs: runs }, res; if (size) c.size = size; if (circuit) c.circuit = circuit; if (way) c.way = way; res = ET.addPipe(home, lean(home, lay, c)); if (!res.ok) return false;
      J.add(res.pipe); list.push(res.pipe.id); return true;
    }
    if (board) { var bi = item(board.room), bp = bi && ET.fittingPlace(bi, board); if (bp) spot = { x: bp.x, y: bp.y }; }

    // ---- Elosztó ----
    if (!want.length) return out;
    if (!board) note('error', 'Még nincs elosztó a rajzon, ezért ' + (o.star ? 'cső' : 'gerinccső') + ' nem készül. Tedd le, és nyomd meg újra.', { tool: 'eloszto' });
    else if (!B) note('error', 'Az elosztónak hiányzik vagy hibás a ' + (n(board.height) ? 'helye' : 'magassága') + ', ezért ' + (o.star ? 'cső' : 'gerinccső') + ' nem készül.', { room: board.room, fitting: board.id, focus: n(board.height) ? null : 'room:ft:height' });
    else if (!usable(board.room, ' Itt van az elosztó, ezért ' + (o.star ? 'cső' : 'gerinccső') + ' sem készül.')) B = null;
    // false: ebben a szobában nem vezethető fali cső; kiírja, mi hiányzik
    function usable(id, more) {
      var r = by(home.rooms, id), it = item(id); if (W.H[id] !== undefined && W.H[id] !== null) return true;
      if (!it || it.shape.area === null) note('error', name(id) + ': a falai hiányosak vagy nem zárnak össze.' + more, { room: id }); else if (r.height === null) note('error', name(id) + ': hiányzik a belmagasság.' + more, { room: id, focus: 'room:height' });
      else note('error', name(id) + ': ' + ET.pipeUnder(home, [id], W.below).text + more, { room: id, focus: 'room:height' }); return false;
    }

    if (o.star) { star(); summary(); return out; }
    // Csillagpontosan (js/home-star.js): a párok, a bekötendő szerelvények, és amit a tervező kér
    function star() {
      var todo = [], ids = want.map(function (w) { return w.id; }), pairs = ET.autoPair(home, ids), lost = {}; out.paired = pairs.n;
      pairs.open.forEach(function (g) { note('warn', name(g.room) + ': nem egyértelmű, melyik kapcsoló melyik lámpát kapcsolja. Párosítsd a rajzon.', { room: g.room, pair: true }); });
      ET.pairIssues(home).forEach(function (e) { if (e.rooms.some(function (id) { return ids.indexOf(id) >= 0; })) note('warn', e.text, { room: e.room, fitting: e.fitting }); });
      if (!B) return; want.forEach(function (w) { if (usable(w.id, ' Ez a szoba kimaradt.')) ET.fittings(home).forEach(function (f) { if (f.room === w.id && consumer(f) && !J.same(f.id, board.id) && ready(f, w)) todo.push(f); }); });
      var kis = ET.nightBox(home), night = todo.filter(function (f) { return ET.isNight(p, f.circuit); }), boxes = {}, K; todo = todo.filter(function (f) { return night.indexOf(f) < 0; }); night = night.filter(function (f) { return kis && !J.same(f.id, kis.id); });
      K = {
        p: p, home: home, lay: lay, W: W, J: J, o: Object.assign({ via: 'fal' }, o, { light: o.light || o.via || 'fal' }), board: board, stop: stop, hits: hits, route: route, ceiling: ceiling, toCeiling: function (at, it, f) { return toCeiling(W, at, it, f, 'fal'); }, boxRules: boxRules, item: item,
        knows: function (f) { return W.H[f.room] !== null && W.H[f.room] !== undefined && !ET.fittingIssues(home, f).some(function (e) { return e.level === 'error'; }); },
        box: function (q) { var f = ET.newFitting(home, { kind: 'doboz', room: q.room, on: 'fal', wall: q.wall, at: q.at, height: q.height }); (home.fittings = home.fittings || []).push(f); out.boxes.push(f.id); boxes[q.key] = f.id; },
        add: function (a, b, runs, way) { a = boxes[a] || a; b = boxes[b] || b; if (J.same(b, board.id) && J.same(a, board.id)) return true; if (ET.fittingById(home, b).on !== 'fal') out.lamps = true; return add(a === board.id ? out.spines : out.branches, a, b, runs, o.branch, null, way); },
        pipe: function (a, b, runs, circuit) { a = boxes[a] || a; b = boxes[b] || b; if (ET.fittingById(home, b).on !== 'fal') out.lamps = true; return add(a === board.id ? out.spines : out.branches, a, b, runs, o.branch, circuit); },
        passed: function (l) { out.passes = l; },
        alone: function (f) { return ET.FITTINGS[f.kind].tool === 'kiallas' && (!f.circuit || !ET.fittings(home).some(function (x) { return x !== f && x.circuit === f.circuit; })); }, // saját körű gép vagy kiállás
        miss: function (f) { var x = lost[f.room] = lost[f.room] || []; if (x.indexOf(f) < 0) x.push(f); }
      };
      if (o.upperOnly) K.o.high = true;
      if (o.ring) { K.o.via = 'fal'; K.o.light = o.boxes !== 'kor' && o.light || 'fal'; K.o.high = true; }
      if (o.ring && o.boxes !== 'kor') { var up = K.o.light === 'fal' ? [] : todo.filter(function (f) { return ET.pairable(f) || f.on !== 'fal'; }); if (up.length) ET.starPipes(K, up); up = todo.filter(function (f) { return up.indexOf(f) < 0; }); if (up.length) { if(K.o.physicalTrunk) { out.physicalTrunk=ET.trunkPipes(K,up); if(!out.physicalTrunk) note('error','A közös fizikai főgerinc ezen a terven nem képezhető biztonságosan a modellben.'); } else ET.ringPipes(K, up); } } else ET.starPipes(K, todo); // felújítás: js/home-ring.js
      if (night.length && stop(W, kis) && usable(kis.room, ' Itt van a kis elosztó.')) ET.starPipes(Object.assign({}, K, { board: kis }), night); // olcsó áram: külön cső a kis elosztóból (js/home-night.js)
      Object.keys(lost).forEach(function (id) { if (lost[id].length === todo.concat(night).filter(function (f) { return f.room === id; }).length) { why({ id: id }); return; } lost[id].forEach(function (f) { note('error', name(id) + ': ' + ET.fittingName(f).toLowerCase() + ': csak ajtón vagy ablakon át lehetne odavezetni. Rajzold be kézzel.', { room: id, fitting: f.id }); }); });
    }

    // ---- Dobozok és leágazások ----
    want.forEach(function (w) {
      if (!usable(w.id, ' Ez a szoba kimaradt.')) return; var it = item(w.id), all = ET.fittings(home).filter(function (f) { return f.room === w.id; }), boxes = all.filter(function (f) { return f.kind === 'doboz' && f.on === 'fal'; }), good = boxes.filter(function (f) { return stop(W, f); }), box, place, D, miss;
      function pipes(f) { return (home.pipes || []).filter(function (c) { return c.a === f.id || c.b === f.id; }).length; }
      box = good.slice().sort(function (a, b) { return (board ? J.same(b.id, board.id) - J.same(a.id, board.id) : 0) || pipes(b) - pipes(a) || good.indexOf(a) - good.indexOf(b); })[0] || null;
      miss = all.filter(function (f) { return consumer(f) && !(board && J.same(f.id, board.id)) && !(box && J.same(f.id, box.id)); });
      if (!box && !miss.length) return; // minden be van kötve
      if (!box && boxes.length) { note('error', name(w.id) + ': a kötődoboznak hiányzik a ' + (n(boxes[0].height) ? 'helye' : 'magassága') + '. Ez a szoba kimaradt.', { room: w.id, fitting: boxes[0].id, focus: n(boxes[0].height) ? null : 'room:ft:height' }); return; }
      miss = miss.filter(function (f) { return ready(f, w); });
      if (!box) {
        if (!miss.length) return; place = boxSpot(W, home, it, B, spot);
        if (!place) { note('error', name(w.id) + ': a kötődoboznak nincs szabad hely a falon. Tedd le kézzel, és nyomd meg újra.', { room: w.id }); return; }
        box = ET.newFitting(home, { kind: 'doboz', room: w.id, on: 'fal', wall: place.wall, at: place.at, height: W.H[w.id] }); (home.fittings = home.fittings || []).push(box); out.boxes.push(box.id); if (!place.beside) out.loose = true;
      }
      D = stop(W, box);
      miss.map(function (f) {
        var S = f.on === 'fal' ? stop(W, f) : null, r = S && route(W, D, S), runs = S ? r && [{ on: 'fal', pts: r.pts }] : (toCeiling(W, D, it, f, o.lamp) || {}).runs; return { f: f, runs: runs, cost: r ? r.cost : 0 };
      }).sort(function (a, b) { return a.cost - b.cost; }).forEach(function (x) {
        if (J.same(x.f.id, box.id)) return; // egy most bekötött szerelvényről kézzel már tovább van fűzve
        if (!x.runs || !add(out.branches, box.id, x.f.id, x.runs, o.branch)) { note('error', name(w.id) + ': ' + ET.fittingName(x.f).toLowerCase() + ': csak ajtón vagy ablakon át lehetne odavezetni. Rajzold be kézzel.', { room: w.id, fitting: x.f.id }); return; }
        if (x.f.on !== 'fal') out.lamps = true;
        if (o.chain && x.f.kind === 'dugalj') chain(x.f, miss, box);
      });
      todo.push({ id: w.id, box: box, D: D });
    });
    // A dobozhoz most bekötött dugaljról sorban tovább az azonos körűekhez, mindig a legközelebbihez; amelyikhez így nem jut el, az a dobozból kap csövet
    function chain(f, list, box) {
      var left = list.filter(function (x) { return x.kind === 'dugalj' && (x.circuit || null) === (f.circuit || null) && !J.same(x.id, box.id); }), next;
      function closest() { return left.map(function (x) { return { f: x, r: route(W, stop(W, f), stop(W, x), true) }; }).filter(function (x) { return x.r; }).sort(function (a, b) { return a.r.cost - b.r.cost; })[0]; }
      while ((next = closest()) && add(out.branches, f.id, next.f.id, [{ on: 'fal', pts: next.r.pts }], o.branch)) { f = next.f; left = left.filter(function (x) { return !J.same(x.id, box.id); }); }
    }
    // Ismert és jó helyen van-e a szerelvény
    function ready(f, w) {
      var bad = ET.fittingIssues(home, f).filter(function (e) { return e.level === 'error' || e.code !== 'nyilas'; })[0]; if (!bad) return true;
      note('error', w.name + ': ' + ET.fittingName(f).toLowerCase() + ': ' + bad.text + ' Ehhez nem készül cső.', { room: w.id, fitting: f.id, focus: bad.code === 'magassag' ? 'room:ft:height' : null }); return false;
    }

    // ---- Gerinccsövek ----
    var R = ET.homeCircuits(Object.assign({}, p, { home: home }), lay);
    // Közös gerinc: az első szoba az elosztótól kap csövet, a többi mindig a legközelebbi, már bekötött doboztól; amelyikhez onnan nem jut el, az az elosztótól
    var hubs = o.shared && B ? ET.fittings(home).filter(function (f) { return f.kind === 'doboz' && f.on === 'fal' && J.same(f.id, board.id); }).map(function (f) { return { box: f, D: stop(W, f) }; }).filter(function (h) { return h.D; }) : [];
    // Egy közös gerincre csak annyi szoba kerül, amennyinek a vezetékei a választott, ennek híján a MAX_SPINE csőben elférnek; a következő új gerincet kap
    function rings(id) { return R.list.filter(function (c) { return c.fits.some(function (x) { return ET.fittingById(home, x).room === id; }); }); }
    function room(h, more) {
      for (; h && h.box !== board; h = h.up) {
        var list = h.on.concat(more.filter(function (c) { return h.on.indexOf(c) < 0; })).filter(function (c) { return ET.WIRE_SIZES.indexOf(Number(c.dev.circuit.cs)) >= 0; });
        if (list.length && ET.pipeFill((!h.up || h.up.box === board ? o.spine : o.link) || MAX_SPINE, ET.wireList(list.map(function (c) { return { n: ET.is3P(c.dev) ? 5 : 3, cs: Number(c.dev.circuit.cs) }; }))).state !== 'elfer') return false;
      } return true;
    }
    hubs.forEach(function (h) { h.on = rings(h.box.room); h.up = null; });
    if (B && o.shared) {
      var rest = todo.filter(function (x) { return !J.same(x.box.id, board.id); });
      while (rest.length) {
        var best = null; rest.forEach(function (x) { (hubs.length ? hubs : [{ box: board, D: B }]).forEach(function (h) { if (!room(h, rings(x.id))) return; var r = route(W, h.D, x.D); if (r && (!best || r.cost < best.r.cost)) best = { x: x, h: h, r: r }; }); });
        if (!best && hubs.length) rest.forEach(function (x) { var r = route(W, B, x.D); if (r && (!best || r.cost < best.r.cost)) best = { x: x, h: { box: board, D: B }, r: r }; });
        if (!best) { rest.forEach(why); break; }
        var trunk = best.h.box === board, was = out.spines.length; rest.splice(rest.indexOf(best.x), 1); add(out.spines, best.h.box.id, best.x.box.id, [{ on: 'fal', pts: best.r.pts }], trunk ? o.spine : o.link); if (!trunk) out.links = out.links.concat(out.spines.slice(was)); for (var up = best.h; up && up.box !== board; up = up.up) rings(best.x.id).forEach(function (c) { if (up.on.indexOf(c) < 0) up.on.push(c); }); hubs.push({ box: best.x.box, D: best.x.D, on: rings(best.x.id), up: best.h });
      }
    } else if (B) todo.map(function (x) { x.r = J.same(x.box.id, board.id) ? null : route(W, B, x.D); return x; }).sort(function (a, b) { return (a.r ? a.r.cost : 0) - (b.r ? b.r.cost : 0); }).forEach(function (x) {
      if (J.same(x.box.id, board.id)) return; if (!x.r) { why(x); return; }
      var on = ET.fittings(home).filter(function (f) { return consumer(f) && J.same(f.id, x.box.id); }), list = [null], none;
      if (o.each === true || o.each && o.each[x.id]) { // körönként egy; amelyik szerelvénynek még nincs köre, azoké egy közös
        list = R.list.filter(function (c) { return on.some(function (f) { return R.fits[f.id].circuit === c.id; }); }).map(function (c) { return c.id; }); none = on.some(function (f) { return !R.fits[f.id].circuit; });
        if (none || !list.length) { list.push(null); if (on.length) note('warn', name(x.id) + ': ' + (list.length > 1 ? 'a kör nélküli szerelvények egy közös gerinccsövet kapnak.' : 'még nincs megadva kör, ezért egy közös gerinccsövet kap.'), { room: x.id }); } if (list.length === 1) list = [null];
      }
      list.forEach(function (c) { add(out.spines, board.id, x.box.id, [{ on: 'fal', pts: ET.util.clone(x.r.pts) }], o.spine, c); });
    });
    // Miért nem vezet gerinc a szobába; a szoba a leágazásait ettől megkapja
    function why(x) {
      var seen = {}, list = [board.room], block; seen[board.room] = true; while (list.length) { var id = list.pop(); W.contacts.forEach(function (c) { [[c.a, c.b], [c.b, c.a]].forEach(function (e) { var r = e[1].room.id; if (e[0].room.id === id && !seen[r]) { seen[r] = true; list.push(r); } }); }); }
      var trunk = o.star ? 'Cső' : 'Gerinccső'; if (!seen[x.id]) { note('error', name(x.id) + ': külön áll, nincs közös fala az elosztó felőli szobákkal. ' + trunk + ' nem készül hozzá.', { room: x.id }); return; }
      block = home.rooms.filter(function (r) { return seen[r.id] && W.H[r.id] === null; })[0];
      note('error', name(x.id) + ': ' + (block ? 'az odavezető úton hiányzik a belmagasság (' + name(block.id) + ').' : 'csak ajtón vagy ablakon át lehetne odavezetni.') + ' ' + trunk + ' nem készül hozzá.', block ? { room: block.id, focus: 'room:height' } : { room: x.id });
    }

    // ---- Összegzés ----
    summary(); return out;
    function summary() {
      var fresh = out.spines.concat(out.branches), pipes = (home.pipes || []).filter(function (c) { return fresh.indexOf(c.id) >= 0; }), P2 = Object.assign({}, p, { home: home });
      if (o.wires && fresh.length) { var R = ET.homeCircuits(P2, lay); fresh.forEach(function (id) { ET.takeOffer(P2, id, R); }); }
      pipes.forEach(function (c) {
        var s = ET.pipeShape(home, c, lay), q = c.wires ? ET.pipeFill(c.size, c.wires) : null; out.len += s.known; if (s.len === null) out.unsure = true;
        if (q && q.state === 'nem') out.over.push(c.id); if (q && q.state === 'szoros') out.tight.push(c.id); if (q && q.state === 'meret') out.bare++;
        s.issues.forEach(function (e) {
          if (e.code === 'nyilas') home.rooms.forEach(function (r) { r.openings.forEach(function (x) { if (x.id === e.opening) note('warn', name(r.id) + ': egy ' + { ajto: 'ajtónak', ablak: 'ablaknak', atjaro: 'átjárónak' }[x.type || 'atjaro'] + ' hiányzik a magassága. A cső fölötte megy át, ha elfér.', { room: r.id, opening: x.id }); }); });
          else if (e.code === 'vastagsag') note('warn', 'Hiányzik egy falvastagság ' + (o.star ? 'a cső' : 'a gerinccső') + ' útján, a hossza ettől még változik.', { room: null });
        });
      });
    }
  };

  // Újrahúzáshoz: a terv másolata csövek és kötődobozok nélkül (a dobozokban lévő kötésekkel együtt). Nem módosít
  ET.withoutPipes = function (p) {
    var q = ET.util.clone(p), h = q.home; h.pipes = []; h.fittings = ET.fittings(h).filter(function (f) { return f.kind !== 'doboz'; }); ET.dropPipes(h); return q;
  };

  // ---- Az egész lakás egyszerre ----
  /* Körök a kör nélküli szerelvényekhez (ET.circuitGroups), dobozok, csövek, vezetékek és csőméretek. Nem módosít; o: mint az ET.autoPipe-nál, de az o.wires a köröket is jelenti.
     Ha egy szoba közös gerince a MAX_SPINE-nál nagyobb lenne, ott körönként külön gerinc készül. Amiben már van vezeték vagy méret, ahhoz nem nyúl.
     { plan: a kiegészített terv, res: az ET.autoPipe eredménye, rings: új körök, joined: kört kapott szerelvények, filled: hány korábbi, üres csőbe került vezeték, split: hány szobában lett külön gerinc, grew: a megnőtt szekrény, under: a kapcsolók alá került új dugaljak (o.under), doors: az ajtótól o.door mm-re állított kapcsolók, any: van-e mit megrajzolni } */
  // Azok a szobák, amelyek egy csövön osztoznak, de a sorukban egy cső a MAX_SPINE-nál vastagabb lenne, vagy nem fér bele minden: { rooms, last: az utoljára ráfűzött }; null: nincs ilyen
  function full32(res) {
    var from = {}, bad = {}; res.passes.forEach(function (x) { from[x.room] = x.from; }); function first(r) { while (from[r]) r = from[r]; return r; }
    res.spines.concat(res.branches).forEach(function (id) { var c = by(res.home.pipes, id); if (c.size > MAX_SPINE || res.over.indexOf(id) >= 0) bad[first(ET.fittingById(res.home, c.b).room)] = true; });
    var l = res.passes.filter(function (x) { return bad[first(x.room)]; }); if (!l.length) return null; var one = first(l[0].room); return { rooms: [one].concat(l.map(function (x) { return x.room; }).filter(function (r) { return first(r) === one; })), last: l[l.length - 1].room };
  }
  var CROWDS = 6; // ennyiszer keres új elosztást, ha egy közös cső megtelik; nem szakmai érték
  var NEAR_SWITCH = 600; // mm: az ajtószéltől eddig számít egy már letett kapcsoló az ajtó melletti kapcsolónak; nem szakmai érték
  ET.autoHome = function (p, o, settings) {
    var q = ET.util.clone(p), out = { plan: q, res: null, rings: 0, joined: 0, filled: 0, split: 0, grew: null, spd: false, any: false }, pick = {}, groups, made, big = {}, weak = [], full = false, under = null;
    if (o.upperOnly && Number.isFinite(o.below)) q.home.below = o.below;
    out.doors = o.door ? ET.doorSwitches(q.home, o.rooms, o.door, NEAR_SWITCH, o.under) : [];
    if (o.under) under = ET.addUnder(q.home, o.rooms); out.under = under ? under.made : [];
    if (o.wires) {
      groups = ET.circuitGroups(q, null, o.roomCircuits); groups.forEach(function (g) { if (o.rooms && o.rooms.indexOf(g.room) < 0) pick[g.key] = ''; else if (g.ctype === 'egyeb' && !g.to) weak.push(g); });
      made = ET.addCircuits(q, groups, pick, settings); if (made.ok) { out.rings = made.n; out.joined = made.fits; out.grew = made.grew; out.spd = made.spd; } else full = groups.some(function (g) { return pick[g.key] === undefined; });
    }
    out.res = ET.autoPipe(q, o);
    if (o.wires && !o.star && !o.shared && !o.each && !o.spine) {
      out.res.spines.forEach(function (id) { var c = by(out.res.home.pipes, id), box; if (!(c.size > MAX_SPINE)) return; box = ET.fittingById(out.res.home, c.b); big[box.room] = true; });
      out.split = Object.keys(big).length; if (out.split) out.res = ET.autoPipe(q, Object.assign({}, o, { each: big }));
    }
    // Szobánként egy cső: ahol a MAX_SPINE-ban, illetve a választott méretben nem fér el minden, ott a saját körű kiállás külön csövet kap
    if (o.wires && o.ring && o.boxes === 'szoba' && !o.physicalTrunk) {
      // Ahol a szomszédból továbbmenő körök miatt egy cső megtelne, ott ezek a szobák együtt nem mehetnek egy csövön, és új elosztást keres; ha néhány próba után sincs jó, az utoljára ráfűzött szoba külön csövet kap az elosztótól
      var solo = {}, crowd = [], last; while ((last = full32(out.res))) { if (crowd.length < CROWDS) crowd.push(last.rooms); else solo[last.last] = true; o = Object.assign({}, o, { solo: solo, crowd: crowd }); out.res = ET.autoPipe(q, o); }
      out.res.spines.forEach(function (id) { var c = by(out.res.home.pipes, id), box = ET.fittingById(out.res.home, c.b); if (box.kind === 'doboz' && (c.size > MAX_SPINE || out.res.over.indexOf(id) >= 0)) big[box.room] = true; });
      out.split = Object.keys(big).length; if (out.split) { groups = out.res.spines.length; out.res = ET.autoPipe(q, Object.assign({}, o, { apart: big })); if (out.res.spines.length > groups) out.res.notes.push({ level: 'warn', text: Object.keys(big).map(function (id) { return ET.roomLabel(q.home.rooms, by(q.home.rooms, id)); }).join(', ') + ': minden vezeték nem fér egy csőbe, ezért a saját körű kiállás külön csövet kap az elosztótól.', room: Object.keys(big)[0], fitting: null, focus: null }); }
    }
    if (under) [['bath', 'fürdőben a kapcsoló alá nem került dugalj, annak a helyét te döntsd el.'], ['fit', 'a kapcsoló alatt nincs hely dugaljnak, oda nem került.']].forEach(function (x) { var l = under[x[0]]; if (l.length) out.res.notes.push({ level: 'warn', text: ET.roomLabel(q.home.rooms, by(q.home.rooms, l[0].room)) + ': ' + x[1], room: l[0].room, fitting: l[0].id, focus: null }); });
    q.home = out.res.home; if (o.wires) out.filled = ET.offerAll(q).n;
    if (full) out.res.notes.unshift({ level: 'error', text: 'Az új körök kismegszakítói a legnagyobb szekrényben sem férnek el, ezért kör nem készült.', room: null, fitting: null, focus: null });
    if (weak.length && !full) out.res.notes.push({ level: 'warn', text: weak.length + ' kiállásnak nincs neve, ezért a Beállítások „Egyéb” körét kapja (' + settings.circuitDefaults.egyeb.char + settings.circuitDefaults.egyeb.In + '). Ha tűzhely, bojler, mosógép vagy hasonló, írd be a nevét, és abból tudni fogja.', room: weak[0].room, fitting: weak[0].fits[0], focus: null });
    ET.fittings(q.home).filter(function (f) { return ET.FITTINGS[f.kind].three && (!o.rooms || o.rooms.indexOf(f.room) >= 0); }).slice(0, p.meta.supply === '3F' ? 0 : 1).forEach(function (f) { out.res.notes.push({ level: 'warn', text: 'Háromfázisú ' + ((ET.FITTINGS[f.kind].gep || {}).noun || 'kiállás') + ' van a rajzon, de a terv betápja egyfázisú, ezért egyfázisú kört kap. A betáp az elosztó lapján vagy az Adatok fülön állítható.', room: f.room, fitting: f.id, focus: null }); });
    out.any = out.doors.length + out.under.length + out.joined + out.filled + out.res.boxes.length + out.res.spines.length + out.res.branches.length > 0; return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
