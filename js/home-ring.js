/* Lakástervező – automatikus csövezés a falban, képernyő nélkül (tests/home.test.js). Az ET.autoPipe (js/home-auto.js) hívja, ha o.ring és o.boxes 'szoba' vagy 'ag'; a lap: js/home-auto-ui.js.

   Szilveszter alapterve (2026-12-24, 23:03), o.boxes 'szoba': egy szobába egyetlen cső megy be az elosztótól, a szoba minden körével; a szobában egyetlen kötődoboz van, és onnan ágazik minden cső jobbra, balra, lefelé.
   A mi választásunk: a doboz valamelyik lemenő ág fölé kerül, ahonnan a legrövidebbek a csövek; minden szerelvényhez külön cső megy, csak a kapcsoló alatti dugalj kap a kapcsolótól; ha egy szobában csak egy szerelvény van, oda doboz nélkül megy a cső;
   o.apart = { szoba: true }: ott a saját körű kiállás külön csövet kap az elosztóból, mert a közös csőbe nem fér (js/home-auto.js: ET.autoHome).

   A többi az o.boxes 'ag' módé:

   Szilveszter 11 fotója szerint (2026-12-24): a vízszintes cső csak a falban fut, a mennyezet alatt, a sarkokon át és az ajtók fölött; minden lemenő ág fölött kötődoboz van, onnan egyenesen megy le a cső
   a kapcsolóhoz és a dugaljhoz. Ami ugyanabban a függőlegesben lejjebb van (kapcsoló alatt a dugalj), az a fölötte lévő szerelvényből folytatódik. Az elosztóból a csövek felfelé indulnak.
   A mi választásunk, nem a fotókról: a szobán belül a doboztól dobozig menő csőben a szoba minden köre együtt megy; az elosztótól a szoba első dobozáig körönként külön cső (o.trunk 'kor') vagy egy közös ('szoba');
   a lámpához a falon a vonalába eső dobozból a födémben megy a cső; a saját körű kiállás doboz nélkül, külön csövet kap. */
(function (root) {
  'use strict';
  var ET = root.ET, NEAR = 150, TUBE = .2, TRIES = 36, DEEP = [0, .1, .2, .3, .5, .8]; // NEAR: ennél közelebb nem kerül két doboz; a többi az útkeresés súlya, nem szakmai érték

  function has(l, x) { return l.indexOf(x) >= 0; }

  /* K, todo: mint az ET.starPipes-nál (js/home-star.js); K.pipe(a, b, futások, kör): cső akkor is, ha a két vége már össze van kötve */
  ET.ringPipes = function (K, todo) {
    var S = ET.starNet, ONE = K.o.boxes === 'szoba', G, B, seed = 7, best = null, reach, terms = [], hubs = ET.fittings(K.home).filter(function (f) { return f.kind === 'doboz' && f.on === 'fal' && K.J.same(f.id, K.board.id) && K.knows(f); }), rooms = [], i;
    G = S.graph(K, [K.board].concat(hubs, todo)); B = G.T[K.board.id]; reach = S.spread(G, [B], 1).D;
    todo = todo.filter(function (f) { if (reach[G.T[f.id]] < Infinity) return true; K.miss(f); return false; }); if (!todo.length) return; hubs = hubs.filter(function (f) { return reach[G.T[f.id]] < Infinity; });
    function place(f) { return ONE ? ET.loadRoom(K.home, f) : f.room; }
    todo.forEach(function (f) { if (!has(rooms, place(f))) rooms.push(place(f)); }); hubs = hubs.filter(function (f) { return has(rooms, f.room); });
    todo.concat(hubs).forEach(function (f) { var v = G.T[f.id]; if (v !== B && !has(terms, v)) terms.push(v); }); if (!terms.length) return;
    function rnd() { seed = seed * 16807 % 2147483647; return seed / 2147483647; }
    // Saját körű kiállás (tűzhely, bojler): kötés nélkül, egyenesen az elosztóból
    function alone(f) { return /^kiallas/.test(f.kind) && (!f.circuit || !ET.fittings(K.home).some(function (x) { return x !== f && x.circuit === f.circuit; })); }
    var tries = Math.max(12, Math.min(TRIES, Math.round(TRIES * 700 / G.N.length))); for (i = 0; i < tries; i++) attempt(S.tree(G, terms, B, rnd, DEEP[i % DEEP.length]));
    best.boxes.forEach(function (b) { K.box(b); }); best.out.forEach(function (c) { K.pipe(c.a, c.b, S.runs(G, c.w), c.circuit); });

    // Egy hálózaton a dobozok és a csövek; a legolcsóbb marad meg
    function attempt(tr) {
      var up = new Map([[B, -1]]), far = new Map([[B, 0]]), l = [B], boxes = [], out = [], used = new Set(), cost = 0, served = {}, direct = [], places = {};
      while (l.length) { var v = l.pop(); tr.get(v).forEach(function (x) { if (up.has(x)) return; up.set(x, v); far.set(x, far.get(v) + S.edge(G, v, x).len); l.push(x); }); }
      function walk(a, b) { var A = [], C = [], seen = new Map(), v, i = 0; for (v = a; v >= 0; v = up.get(v)) { seen.set(v, i++); A.push(v); } for (v = b; !seen.has(v); v = up.get(v)) C.push(v); return A.slice(0, seen.get(v) + 1).concat(C.reverse()); }
      function D(a, b) { var s = new Set(), v; for (v = a; v >= 0; v = up.get(v)) s.add(v); for (v = b; !s.has(v); v = up.get(v)); return far.get(a) + far.get(b) - 2 * far.get(v); }
      function pipe(a, b, w, circuit) {
        var j, x, k; for (j = 1; j < w.length; j++) { x = S.edge(G, w[j - 1], w[j]); cost += x.len * TUBE; k = S.key(w[j - 1], w[j]); if (!used.has(k)) { used.add(k); cost += x.c; } } out.push({ a: a, b: b, w: w, circuit: circuit || null });
      }
      // Hol ér az ág a vízszintes vonalra; -1: az elosztóval egy függőlegesben van, ott nem kell doboz
      function top(f) {
        var w = walk(G.T[f.id], B), i, q, x; if (G.N[w[0]].lamp) return w[1];
        for (i = 0; i < w.length - 1; i++) { q = G.N[w[i]]; x = G.N[w[i + 1]]; if (x.s === q.s && x.u === q.u || !level(q.z)) continue; return w[i]; } return -1;
      }
      function level(z) { return Object.keys(K.W.H).some(function (id) { return K.W.H[id] === z; }); }
      function spot(f) {
        var v = top(f), l = places[f.room] = places[f.room] || hubs.filter(function (h) { return h.room === f.room; }).map(function (h) { return { id: h.id, v: G.T[h.id], fits: [], old: true }; }), q = G.N[v], b; if (v < 0 || alone(f)) { direct.push(f); return; }
        b = l.filter(function (x) { var y = G.N[x.v]; return x.v === v || y.s === q.s && Math.abs(y.u - q.u) < NEAR && Math.abs(y.z - q.z) < NEAR; })[0];
        if (!b) { b = { id: v === G.T[f.id] ? f.id : 'ag' + boxes.length + '_' + f.id, v: v, fits: [] }; l.push(b); if (b.id !== f.id) boxes.push({ key: b.id, room: q.s.room.id, wall: q.s.id, at: Math.round((q.u - q.s.start) * q.s.step), height: q.z }); }
        if (b.id !== f.id) b.fits.push(f); b.all = (b.all || []).concat(f);
      }
      if (ONE) rooms.forEach(single); else todo.forEach(spot);
      if (!ONE) rooms.map(function (r) { var l = (places[r] || []).slice().sort(function (a, b) { return far.get(a.v) - far.get(b.v); }); return { l: l, d: l.length ? far.get(l[0].v) : 0 }; }).filter(function (x) { return x.l.length; }).sort(function (a, b) { return a.d - b.d; }).forEach(function (x) {
        var on = x.l.filter(function (b) { return b.old; }), left = x.l.filter(function (b) { return !b.old; }), rings = [], q;
        x.l.forEach(function (b) { (b.all || []).forEach(function (f) { if (f.circuit && !has(rings, f.circuit)) rings.push(f.circuit); }); });
        if (!on.length) {
          q = left.shift(); on.push(q); var own = K.o.trunk === 'szoba' ? [] : rings, linked = own.some(function (c) { return served[c]; });
          if (own.length < 2 && !linked) pipe(K.board.id, q.id, walk(B, q.v)); // a több szobára terjedő kör a már bekötött szobából megy tovább, hogy az elosztóból egy cső induljon hozzá
          else own.forEach(function (c) { var from = served[c] && near(served[c], [q]); if (from) pipe(from.a.id, q.id, walk(from.a.v, q.v), c); else pipe(K.board.id, q.id, walk(B, q.v), c); });
        }
        while (left.length) { q = near(on, left); pipe(q.a.id, q.b.id, walk(q.a.v, q.b.v)); on.push(q.b); left.splice(left.indexOf(q.b), 1); }
        rings.forEach(function (c) { served[c] = (served[c] || []).concat(x.l); }); x.l.forEach(drops);
      });
      direct.forEach(function (f) { pipe(K.board.id, f.id, walk(B, G.T[f.id])); });
      if (!best || cost < best.cost) best = { cost: cost, boxes: boxes, out: out };

      // Egy szoba: egy cső be, egy doboz, onnan minden
      function single(r) {
        var fits = todo.filter(function (f) { if (place(f) !== r) return false; if (K.o.apart && K.o.apart[r] && alone(f)) { direct.push(f); return false; } return true; }), old = hubs.filter(function (h) { return h.room === r; }), cand, b = null;
        if (!fits.length) return; if (!old.length && fits.length < 2) { direct.push(fits[0]); return; }
        cand = old.length ? old.map(function (h) { return { id: h.id, v: G.T[h.id], old: true }; }) : fits.map(top).filter(function (v, i, l) { return v >= 0 && l.indexOf(v) === i && G.N[v].s.room.id === r; }).map(function (v) { return { id: 'sz_' + r, v: v }; });
        cand.forEach(function (c) { var d = c.old ? 0 : D(B, c.v); fits.forEach(function (f) { d += D(c.v, G.T[f.id]); }); if (!b || d < b.d) { b = c; b.d = d; } }); if (!b) { direct = direct.concat(fits); return; }
        if (!b.old) { var q = G.N[b.v]; boxes.push({ key: b.id, room: r, wall: q.s.id, at: Math.round((q.u - q.s.start) * q.s.step), height: q.z }); pipe(K.board.id, b.id, walk(B, b.v)); } b.fits = fits; drops(b);
      }
      function near(on, list) { var best = null; list.forEach(function (b) { on.forEach(function (a) { var d = D(a.v, b.v); if (!best || d < best.d) best = { a: a, b: b, d: d }; }); }); return best; }
      // Egy doboz lemenő ágai: a dugalj a fölötte lévő szerelvényből folytatódik, a kapcsoló és a lámpa mindig a dobozból kap csövet
      function drops(b) {
        b.fits.map(function (f) { return { f: f, w: walk(b.v, G.T[f.id]) }; }).sort(function (x, y) { return x.w.length - y.w.length; }).forEach(function (x, i, l) {
          var over = ET.pairable(x.f) || x.f.on !== 'fal' ? null : l.slice(0, i).filter(function (y) { return y.f.on === 'fal' && has(x.w.slice(1, -1), G.T[y.f.id]); }).pop(); pipe(over ? over.f.id : b.id, x.f.id, over ? walk(G.T[over.f.id], G.T[x.f.id]) : x.w);
        });
      }
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
