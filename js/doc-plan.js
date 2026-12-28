/* A tervdokumentáció alaprajza és nyomvonalrajza nyomtatáshoz: szintenként egy álló A4-es lapra férő rajz, jelmagyarázattal. Az adatot a js/doc-full.js állítja össze, a falakat, a nyílásokat,
   a szerelvények jeleit és a csövek vonalát a js/home-ui.js rajzolja; itt csak a nyomtatott feliratok vannak: a kör száma a szerelvény mellett, a csőméret a csövön. Minden osztálya dp- kezdetű.

   Fekete-fehérben is olvasható: a felületet a vonal fajtája, a méretet felirat és vastagság, a kört a száma mutatja. A felirat nem kerül másik feliratra vagy jelre: ha nincs mellette hely, vezetővonallal
   odébb; ha ott sincs, a rajz alatti felsorolásba. Zsúfolt rajzon a jel és a betű arányosan kisebb. */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, W = 703, FACE = { fal: 'Falban', aljzat: 'Aljzatban', fodem: 'Födémben' }; // W: egy A4-es oldal hasznos szélessége képpontban, 12 mm-es margóval

  function esc(s) { return ui.esc(s); }
  function f1(v) { return v.toFixed(1); }
  function hits(a, b) { return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; }
  function grown(b, d) { return [b[0] - d, b[1] - d, b[2] + d, b[3] + d]; }

  // A lakás elrendezéséből egy szint; a szomszéd szintre átmenő csőnek csak az itteni része látszik
  function layoutOf(p, level) {
    var lay = H.layout(p), home = p.home; function here(id) { return !!level.rooms[id]; }
    function roomOf(op) { var r = home.rooms.filter(function (x) { return x.openings.some(function (o) { return o.id === op; }); })[0]; return r && r.id; }
    lay.rooms = lay.rooms.filter(function (o) { return here(o.room.id); }); lay.doors = (lay.doors || []).filter(function (d) { return here(roomOf(d.a.opening.id)) && here(roomOf(d.b.opening.id)); });
    lay.issues = []; lay.fittings = level.fits; lay.home = Object.assign({}, home, { pipes: level.pipes }); return lay;
  }

  /* A doboz (w × h) legjobb szabad helye. spots: [{ x, y: a közepe, c: mennyire messze van az eredeti helyétől, lead: vezetővonal kell-e }]; soft: a doboz további büntetése; taken: a foglalt helyek, ezeken a vezetővonal se menjen át, kivéve az own-t, ahonnan indul. null: nincs szabad hely */
  function best(spots, w, h, S, free, soft, taken, own) {
    var out = null; spots.forEach(function (q) {
      if (out && q.c >= out.cost) return; var b = H.boxAt(q.x, q.y, w, h), cost; if (b[0] < 1 || b[1] < 1 || b[2] > S.w - 1 || b[3] > S.h - 1 || !free(b)) return; cost = q.c + soft(b); if (q.lead) cost += 20 * taken.filter(function (t) { return t !== own && H.crosses([q.at[0], q.at[1], q.x, q.y], t); }).length; if (!out || cost < out.cost) out = { b: b, x: q.x, y: q.y, cost: cost, lead: q.lead, at: q.at };
    }); return out;
  }
  function around(x, y, list, w, h) { // vezetővonallal, egyre messzebb
    var l = []; list.forEach(function (d) { for (var i = 0; i < 12; i++) { var a = i * Math.PI / 6; l.push({ x: x + Math.sin(a) * (d + w / 2), y: y - Math.cos(a) * (d + h / 2), c: d + 8, lead: true, at: [x, y] }); } }); return l;
  }
  function lead(x, y, b, dot) { return '<path class="dp-lead" d="M' + f1(x) + ' ' + f1(y) + 'L' + f1(Math.max(b[0], Math.min(b[2], x))) + ' ' + f1(Math.max(b[1], Math.min(b[3], y))) + '"/>' + (dot ? '<circle class="dp-dot" cx="' + f1(x) + '" cy="' + f1(y) + '" r="2"/>' : ''); }

  /* { svg, kinds: [{ f: minta, n }] a rajzon lévő jelek, lost: [{ f, no }] amelyik szerelvény száma nem fért ki, plain: [cső] amelyiknek a mérete nincs a rajzon (függőleges, vagy nem fért ki) },
     null: nincs mit rajzolni. piped: nyomvonalrajz, room: a rajznak jutó magasság képpontban */
  function draw(p, level, R, piped, room) {
    var lay = layoutOf(p, level), sc = H.sceneOf(lay, {}), out = { kinds: [], lost: [], plain: [] }, b = sc.box, edge = piped ? 14 : 44, k, S, c, z, lines = [], html, top = ''; if (!b || !lay.rooms.length) return null;
    k = Math.min((W - 2 * edge) / (b.x1 - b.x0), (room - 2 * edge - 16) / (b.y1 - b.y0), .16); S = { w: W, h: Math.ceil((b.y1 - b.y0) * k + 2 * edge) }; S.all = S.h;
    z = Math.max(.62, Math.min(1.25, k / .052)); c = { k: k, x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: z }; if (!piped) sc.pipes = [];
    level.fits.forEach(function (f) { var name = ET.fittingName(f), q = out.kinds.filter(function (x) { return x.name === name; })[0]; if (q) q.n++; else out.kinds.push({ name: name, f: f, n: 1 }); });
    // A csövek tényleges vonala, a kötegben egymás mellé terítve
    if (piped) (function () {
      var P = H.screenOf(c, S), list = sc.pipes.map(function (q) { return { id: q.c.id, shape: q.shape }; }), by = H.lanesOf(list, P.X, P.Y).by;
      sc.pipes.forEach(function (q) {
        var segs = H.drawnSegs(q.shape, P.X, P.Y), lanes = by[q.c.id], ls = segs.map(function (s) { return s.l; }), paths = lanes && lanes.some(Boolean) ? ET.lanePath(ls, lanes) : ls.map(function (l) { return { pts: [[l[0], l[1]], [l[2], l[3]]] }; });
        paths.forEach(function (w) { for (var i = 1; i < w.pts.length; i++) lines.push({ id: q.c.id, l: [w.pts[i - 1][0], w.pts[i - 1][1], w.pts[i][0], w.pts[i][1]] }); });
        top += '<g data-pipe="' + esc(q.c.id) + '">' + H.pipeLines(q.shape, P.X, P.Y, false, q.c.size, lanes) + '</g>';
      });
    })();
    function under(b, id) { b = grown(b, 1); return lines.filter(function (s) { return s.id !== id && H.crosses(s.l, b); }).length; }
    sc.print = {
      dims: !piped,
      // A körök száma a szerelvények mellett
      marks: function (spots, free, taken, swung) {
        var walls = sc.walls.rects.map(function (q) { return [(q.x0 - c.x) * k + S.w / 2, (q.y0 - c.y) * k + S.h / 2, (q.x1 - c.x) * k + S.w / 2, (q.y1 - c.y) * k + S.h / 2]; }), svg = '', leads = '';
        function soft(b) { return (walls.some(function (q) { return hits(b, q); }) ? 14 : 0) + (swung(b) ? 4 : 0) + 12 * under(b); }
        spots.forEach(function (r) {
          var f = r.q.f, id = R.fits[f.id] && R.fits[f.id].circuit, text = id ? String(R.by[id].no) : ET.needsCircuit(f) ? '–' : '', w, h, X, Y, got; if (!text) return;
          w = Math.max(13 * z, H.widthOf(text, '700 ' + 10 * z + 'px') + 5 * z); h = 12.5 * z; X = (r.b[2] - r.b[0] + w) / 2 + 1; Y = (r.b[3] - r.b[1] + h) / 2 + 1;
          got = best([{ x: r.cx + X, y: r.cy, c: 0 }, { x: r.cx - X, y: r.cy, c: 1 }, { x: r.cx, y: r.cy + Y, c: 1 }, { x: r.cx, y: r.cy - Y, c: 1 }, { x: r.cx + X, y: r.cy + Y / 2, c: 2 }, { x: r.cx - X, y: r.cy + Y / 2, c: 2 }, { x: r.cx + X, y: r.cy - Y / 2, c: 2 }, { x: r.cx - X, y: r.cy - Y / 2, c: 2 }].concat(around(r.cx, r.cy, [16, 24, 34, 46, 60, 76], w, h)), w, h, S, free, soft, taken, r.b);
          if (!got) { out.lost.push({ f: f, no: text }); return; } taken.push(grown(got.b, 2));
          if (got.lead) leads += lead(r.cx, r.cy, got.b); svg += '<g class="dp-no" data-ft="' + esc(f.id) + '"><rect x="' + f1(got.b[0]) + '" y="' + f1(got.b[1]) + '" width="' + f1(w) + '" height="' + f1(h) + '" rx="' + f1(h / 2) + '"/><text x="' + f1(got.x) + '" y="' + f1(got.y) + '" style="font-size:' + f1(10 * z) + 'px">' + text + '</text></g>';
        }); return leads + svg; // a vezetővonalak a feliratok alatt
      },
      // A csövek mérete; a benne futó körök száma csak ahol a rövid feliratok után is elfér
      tags: function (X, Y, free, taken, walls) {
        var list = [], svg = '', leads = '', fs = 10 * Math.max(.75, z);
        function soft(id) { return function (b) { return 25 * under(b, id) + (walls.some(function (q) { return hits(b, q); }) ? 5 : 0); }; }
        function find(q, text) {
          var w = H.widthOf(text, '700 ' + fs + 'px') + 6, h = fs + 3, spots = []; q.own.slice(0, 4).forEach(function (s, i) { [.5, .3, .7, .15, .85].forEach(function (t, j) {
            var x = s.l[0] + (s.l[2] - s.l[0]) * t, y = s.l[1] + (s.l[3] - s.l[1]) * t, flat = Math.abs(s.l[2] - s.l[0]) > Math.abs(s.l[3] - s.l[1]);
            if (s.len >= (flat ? w : h) + 8) spots.push({ x: x, y: y, c: i + j * .5, at: [x, y] });
            [11, 18, 28, 40, 54, 70].forEach(function (d) { [1, -1].forEach(function (g) { spots.push({ x: x + (flat ? 0 : g * (d + w / 2 - 6)), y: y + (flat ? g * d : 0), c: 6 + d / 2 + i * 2 + j, lead: true, at: [x, y] }); }); });
          }); });
          var got = best(spots, w, h, S, free, soft(q.c.id), taken); if (!got) return null; got.text = text; got.w = w; got.h = h; return got;
        }
        sc.pipes.forEach(function (q) {
          var own = lines.filter(function (s) { return s.id === q.c.id; }).map(function (s) { return { l: s.l, len: Math.hypot(s.l[2] - s.l[0], s.l[3] - s.l[1]) }; }).filter(function (s) { return s.len >= 5; }).sort(function (a, b) { return b.len - a.len; });
          if (own.length) list.push({ c: q.c, own: own }); else out.plain.push(q.c);
        });
        list.sort(function (a, b) { return a.own[0].len - b.own[0].len; }); // a rövid csőnek kevesebb helye van, ezért az előbb
        list.forEach(function (q) { q.got = find(q, q.c.size ? String(q.c.size) : '?'); if (q.got) taken.push(q.got.b); else out.plain.push(q.c); });
        list.forEach(function (q) {
          var l = R.pipes[q.c.id] || [], i, more; if (!q.got || !l.length) return; i = taken.indexOf(q.got.b); taken.splice(i, 1);
          more = find(q, q.got.text + ' | ' + (l.length > 4 ? l.length + ' kör' : l.map(function (id) { return R.by[id].no; }).join(','))); if (more && more.cost <= q.got.cost + 6) q.got = more; taken.push(q.got.b);
        });
        list.forEach(function (q) {
          var g = q.got; if (!g) return; if (g.lead) leads += lead(g.at[0], g.at[1], g.b, true); svg += '<g class="dp-size" data-pipe="' + esc(q.c.id) + '"><rect x="' + f1(g.b[0]) + '" y="' + f1(g.b[1]) + '" width="' + f1(g.w) + '" height="' + f1(g.h) + '"/><text x="' + f1(g.x) + '" y="' + f1(g.y) + '" style="font-size:' + f1(fs) + 'px">' + esc(g.text) + '</text></g>';
        }); return leads + svg;
      }
    };
    html = H.labelsOf(sc, c, S, false);
    // lépték: a nyomtató kicsinyítésétől függetlenül igaz
    top += '<g class="dp-scale"><path d="M' + edge + ' ' + (S.h + 7) + 'h' + f1(1000 * k) + 'M' + edge + ' ' + (S.h + 3) + 'v8m' + f1(1000 * k) + ' -8v8"/><text x="' + f1(edge + 1000 * k + 14) + '" y="' + (S.h + 11) + '">1 m</text></g>';
    out.svg = '<svg class="plan dp-plan' + (piped ? ' dp-piped' : '') + '" viewBox="0 0 ' + W + ' ' + (S.h + 16) + '" role="img" aria-label="' + (piped ? 'Nyomvonalrajz' : 'Alaprajz') + (level.name ? ', ' + level.name : '') + '"><g class="geo" transform="translate(' + f1(S.w / 2 - c.x * k) + ' ' + f1(S.h / 2 - c.y * k) + ') scale(' + k + ')">' + sc.geo + '</g>' + top + '<g class="labels">' + html + '</g></svg>';
    return out;
  }

  // ---- Jelmagyarázat ----
  function metres(mm) { return (mm / 1000).toFixed(1).replace('.', ',') + ' m'; }
  function signs(list) { return list.map(function (x) { return '<span class="dp-key"><svg viewBox="-16 -3 32 28" aria-hidden="true">' + H.fitSVG(x.f, 0, x.f.on === 'fal' ? 1 : 11, { x: 0, y: 1 }, 1, 0, '', '') + '</svg>' + esc(x.name) + ': ' + x.n + ' db</span>'; }).join(''); }
  function where(p, f) { var r = p.home.rooms.filter(function (x) { return x.id === f.room; })[0]; return ET.fittingName(f) + (r ? ', ' + ET.roomLabel(p.home.rooms, r) : ''); }
  function many(l, text) { var by = {}, out = []; l.forEach(function (x) { var t = text(x); if (by[t]) by[t].n++; else out.push(by[t] = { t: t, n: 1 }); }); return out.map(function (x) { return x.t + (x.n > 1 ? ' (' + x.n + ' db)' : ''); }).join('; '); }
  /* Egy szint rajza a jelmagyarázattal, html. kind: 'alaprajz' | 'nyomvonal'; height: az egész rész magassága */
  function sheet(p, level, kind, R, height) {
    var piped = kind === 'nyomvonal', M = piped ? ET.homeMeasure(p) : null, ids = {}, sizes = [], on = {}, out, keys = '', notes = ''; level.pipes.forEach(function (c) { ids[c.id] = true; });
    var names = {}; level.fits.forEach(function (f) { names[ET.fittingName(f)] = true; }); var rows = Math.ceil((Object.keys(names).length + (piped ? 8 : 2)) / 4) + 2;
    out = H.unveiled(function () { return draw(p, level, R, piped, height - rows * 26); }); if (!out) return '<p class="note">Ennek a szintnek a szobái még nem rajzolhatók meg.</p>';
    if (piped) {
      level.pipes.forEach(function (c) { c.runs.forEach(function (r) { on[r.on] = true; }); });
      M.rows.forEach(function (r) { if (!ids[r.id]) return; var q = sizes.filter(function (x) { return x.size === r.size; })[0]; if (!q) sizes.push(q = { size: r.size, n: 0, raw: 0, sure: true }); q.n++; q.raw += r.raw; if (!r.sure) q.sure = false; });
      sizes.sort(function (a, b) { return (a.size || 1e9) - (b.size || 1e9); });
      keys = '<div class="dp-keys">' + ['fal', 'aljzat', 'fodem'].filter(function (k) { return on[k]; }).map(function (k) { return '<span class="dp-key"><svg viewBox="0 0 40 28" aria-hidden="true"><path class="hp-line hp-' + k + '" d="M2 14H38"/></svg>' + FACE[k] + '</span>'; }).join('') +
        '<span class="dp-key"><i class="dp-tag">25 | 3,7</i> csőméret mm-ben | a csőben futó körök száma, ahol kifér</span></div><p class="dp-sizes"><b>Csövek ráhagyás nélkül:</b> ' + sizes.map(function (x) { return (x.size ? x.size + ' mm' : 'méret nincs megadva (?)') + ': ' + x.n + ' szakasz, ' + (x.sure ? '' : 'legalább ') + metres(x.raw); }).join('; ') + '</p>';
      if (out.plain.length) notes += '<p class="dp-sizes"><b>A csőméret nem fért ki a rajzra</b> (függőleges, rövid vagy zsúfolt helyen lévő cső): ' + esc(many(out.plain, function (c) { return ET.pipeName(p.home, c) + ': ' + (c.size ? c.size + ' mm' : 'méret nincs megadva'); })) + '.</p>';
    }
    keys += '<div class="dp-keys"><span class="dp-key"><i class="dp-ring">7</i> a kör száma</span>' + (level.fits.some(function (f) { return ET.needsCircuit(f) && !(R.fits[f.id] && R.fits[f.id].circuit); }) ? '<span class="dp-key"><i class="dp-ring">–</i> nincs köre</span>' : '') + signs(out.kinds) + '</div>';
    if (out.lost.length) notes += '<p class="dp-sizes"><b>A rajzon nem fért ki a kör száma:</b> ' + esc(many(out.lost, function (x) { return where(p, x.f) + ': ' + x.no; })) + '.</p>';
    return '<div class="dp-sheet"><div class="dp-wrap">' + out.svg + '</div>' + keys + '</div>' + notes;
  }

  root.DocPlan = { init: function (kit) { H = kit; ui = kit.ui; }, sheet: sheet };
})(window);
