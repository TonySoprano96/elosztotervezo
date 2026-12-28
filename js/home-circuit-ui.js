/* Lakástervező – a körök a Lakás fülön: színek, jelek, kiemelés, hozzárendelés. A számítás: js/home-circuit.js, a rajz és a lapok: js/home-ui.js.
   Minden CSS-osztálya és művelete hc- (hc) kezdetű. A terv adatát csak az ET.assignCircuit módosítja.

   focus: a kiemelt kör (nem része a tervnek); a megkoppintott cső köre is kiemelt, amíg a cső ki van jelölve (current).
   brush: a „Kör hozzárendelése” eszköz (tool === 'kor') köre: a koppintott szerelvény ezé lesz, vagy ha már ezé, kikerül belőle.
   byCircuit: a csövek színe a köré; false: a felületé. A böngészőben marad meg (et.pipecolor). */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, focus = null, brush = null, byCircuit = true, last = { p: null, R: null }, FEW = 4; // ennyi csőnél több esetén a csövek feliratából csak az látszik, amivel épp dolga van

  function esc(s) { return ui.esc(s); }
  function title(c) { return c.no + '. kör' + (c.name ? ' · ' + c.name : ''); }
  function name(c) { return c.name || ET.CIRCUIT_TYPES[c.dev.circuit.ctype].name; }
  // „a 3.”, „az 1.”
  function the(n) { return (n === 1 || n === 5 || n >= 50 && n < 60 ? 'az ' : 'a ') + n + '.'; }
  // A terv körei; módosításig (keep) egyszer számol. lay, shapeOf: ha a hívónál már megvan
  function calc(p, lay, shapeOf) {
    if (last.p !== p) last = { p: p, R: ET.homeCircuits(p, lay, shapeOf) }; return last.R;
  }
  function now() { var p = ui.plan(); return p && p.home ? calc(p) : null; }
  function on() { var R = now(); return !!R && R.on; }
  function fill(c) { return '--hc:var(--hc-' + c.color + ')'; }
  // Kis jel a kör számával, a színével
  function badge(c, cls) { return '<i class="hc-no ' + (cls || '') + '" style="' + fill(c) + '">' + c.no + '</i>'; }

  // A kör fázisa: 'L1' … 'L3', háromfázisú körnél '3F'; egyfázisú betápnál '' (nincs mit választani)
  function phase(c) { return ui.plan().meta.supply !== '3F' ? '' : ET.is3P(c.dev) ? '3F' : c.dev.circuit.phase; }

  // ---- Kiemelés ----
  // A kijelölt cső köre, ha egy van
  function ofPipe(R) { var s = H.picked(ui.plan()), l = s && s.kind === 'pipe' && !s.quiet && R.pipes[s.pipe]; return l && l.length === 1 ? R.by[l[0]] : null; }
  function current(R) { R = R || now(); if (!R) return null; return brush && H.tool() === 'kor' && R.by[brush] || ofPipe(R) || focus && R.by[focus] || null; }
  function setFocus(id) { focus = id; ui.render(); }
  function endFocus() { var s = H.picked(ui.plan()); focus = null; if (s && s.kind === 'pipe') s.quiet = true; ui.render(); }

  // ---- Alaprajz ----
  // Egy cső a rajzon: { cls, style }; body: a rétegbe kerülő <g> osztálya. Hozzárendelés nélküli tervnél üres
  function pipeLook(id) {
    var R = now(), l, f, c, on = root.HomePull.lit(); if (!R || !R.on || !R.pipes[id]) return { cls: '', style: '' };
    if (on) { l = R.pipes[id]; c = l.length === 1 ? R.by[l[0]] : null; return { cls: (byCircuit ? 'hc-tint' : '') + (on[id] ? ' hv-on' : ' hc-dim'), style: byCircuit ? c ? fill(c) : '--hc:var(--text)' : '', front: !!on[id] }; } // a kijelölt húzott vezeték útja
    l = R.pipes[id]; f = current(R); c = f && l.indexOf(f.id) >= 0 ? f : l.length === 1 ? R.by[l[0]] : null;
    return { cls: (byCircuit ? 'hc-tint' + (l.length ? '' : ' hc-none') : '') + (f && c !== f ? ' hc-dim' : ''), style: byCircuit ? (c ? fill(c) : '--hc:var(' + (l.length ? '--text' : '--faint') + ')') : '', front: !!f && c === f };
  }
  // id: null: a most rajzolt cső, annak még nincs köre
  function pipeAttr(id) { var k = id === null ? { style: on() && byCircuit ? '--hc:var(--text)' : '', cls: on() && byCircuit ? 'hc-tint' : '' } : pipeLook(id); return (k.cls ? ' class="' + k.cls + '"' : '') + (k.style ? ' style="' + k.style + '"' : ''); }
  // A cső melletti felirat körei: [{ text, c }]; három fölött csak a darabszám. Kiemeléskor a többi csőnek nincs felirata: null
  function chips(id, R) {
    var l, f; R = R || now(); if (!R || !R.on) return []; l = R.pipes[id] || []; f = current(R); if (f && l.indexOf(f.id) < 0) return null;
    return l.length > 3 ? [{ text: l.length + ' kör', c: null }] : l.map(function (x) { return { text: String(R.by[x].no), c: R.by[x] }; });
  }
  // A „–” jel: ennek nincs köre. Csak a kör hozzárendelése közben látszik, vagy ha a körét törölték; máskor a hibalista és a szerelvény lapja mondja meg
  function off(f, q) { return ET.needsCircuit(f) && (H.tool() === 'kor' || !!q.gone); }
  /* Sok csőnél rejtve van-e a cső felirata. Látszik: a kijelölt csőé, a kiemelt köré, a kijelölt húzott vezeték útjáé, és közel nagyítva (near) mindé */
  function quiet(id, near) {
    var p = ui.plan(), s = H.picked(p), lit = root.HomePull.lit(); if (!p.home || (p.home.pipes || []).length <= FEW || near) return false; if (lit) return !lit[id]; return !(s && s.kind === 'pipe' && s.pipe === id) && !current();
  }
  // Egy szerelvény a rajzon: { c: a köre, cls, style, mark: a jel szövege vagy null, note }
  function fitLook(f, R) {
    var q, c, u; R = R || now(); if (!R || !R.on || !(q = R.fits[f.id])) return null; c = q.circuit && R.by[q.circuit]; u = current(R);
    return { c: c, style: c ? '--volt:var(--hc-' + c.color + ')' : '', cls: u && c !== u && f !== R.board && q.through.indexOf(u.id) < 0 ? 'hc-dim' : '', mark: c ? c.no + (phase(c) ? ' ' + phase(c) : '') : off(f, q) ? '–' : null, far: !q.reach };
  }
  /* A körök számai a szerelvények mellett: tömör: be van kötve; szaggatott szélű: a csövön nem érhető el az elosztó; „–”: nincs köre (off).
     spots: a fitSpots eredménye, free(doboz), taken: a foglalt helyek; mindegyik jel kikerül, ha kell, takarva is */
  function badges(spots, free, taken, S) {
    if (!on()) return ''; return spots.map(function (r) {
      var f = r.q.f, k = fitLook(f), n = r.q.p.n, wall = r.q.p.wall, z = r.z, R = 8.5, mark = k && k.mark, X = mark && mark.length > 3 ? 6 + mark.length * 2.9 : R, w, list, got, lead; if (!k || !k.mark) return ''; w = (r.b[2] - r.b[0]) / 2; var h = (r.b[3] - r.b[1]) / 2;
      // Háromfázisú betápnál a szám mellett a fázis is ott van; ahol szélesebben nincs hely, csak a szám
      function around() {
      function at(x, y) { return { x: r.cx + x * (w + X + 1), y: r.cy + y * (h + R + 1) }; }
      list = [at(n.y ? 1 : 0, n.y ? 0 : 1), at(n.y ? -1 : 0, n.y ? 0 : -1)]; list = wall ? list.concat(at(n.x, n.y), { x: r.cx + (n.y ? 1 : n.x) * (w + 5), y: r.cy + (n.x ? 1 : n.y) * (h + 5) }, { x: r.cx + (n.y ? -1 : n.x) * (w + 5), y: r.cy + (n.x ? -1 : n.y) * (h + 5) }) : [at(1, 0), at(-1, 0), at(0, -1), at(0, 1)];
      list = list.map(function (p) { p.b = H.boxAt(p.x, p.y, 2 * X, 2 * R); return p; }).filter(function (p) { return p.b[0] > 0 && p.b[1] > 0 && p.b[2] < S.w && p.b[3] < S.h; }); return list;
      }
      list = around(); got = list.filter(function (p) { return free(p.b); })[0]; lead = ''; if (!got && X > R) { X = R; mark = String(k.c.no); list = around(); } if (!list.length) return '';
      got = got || list.filter(function (p) { return free(p.b); })[0];
      if (!got) { [28, 40, 54].some(function (d) { return [0, 1, 2, 3, 4, 5, 6, 7].some(function (i) { var q = { x: r.cx + d * Math.sin(i * Math.PI / 4), y: r.cy - d * Math.cos(i * Math.PI / 4) }; q.b = H.boxAt(q.x, q.y, 2 * X, 2 * R); if (q.b[0] < 1 || q.b[1] < 1 || q.b[2] > S.w - 1 || q.b[3] > S.h - 1 || !free(q.b)) return false; got = q; return true; }); }); if (got) lead = '<path class="hp-lead" d="M' + r.cx.toFixed(1) + ' ' + r.cy.toFixed(1) + 'L' + got.x.toFixed(1) + ' ' + got.y.toFixed(1) + '"/>'; } // távolabb, vezetővonallal
      got = got || list[0]; taken.push(got.b);
      return lead + '<g class="hc-mark' + (k.c ? '' : ' hc-off') + (k.far ? ' hc-far' : '') + (k.cls ? ' ' + k.cls : '') + ' ' + root.HomePull.mark(f.id) + '" data-ft="' + esc(f.id) + '"' + (k.c ? ' style="' + fill(k.c) + '"' : '') + ' transform="translate(' + got.x.toFixed(1) + ' ' + got.y.toFixed(1) + ')">' + (X > R ? '<rect x="' + (.75 - X) + '" y="' + (.75 - R) + '" width="' + (2 * X - 1.5) + '" height="' + (2 * R - 1.5) + '" rx="' + (R - .75) + '"/>' : '<circle r="' + (R - .75) + '"/>') + '<text>' + mark + '</text></g>';
    }).join('');
  }

  // 3 fázisnál a kör jelére koppintva is a szerelvény lapja nyílik, ott állítható a fázis. box: a rajz; a jel alatti szerelvény, vagy null
  function marked(box, x, y) {
    if (ui.plan().meta.supply !== '3F' || !on()) return null; var e = Array.prototype.filter.call(box.querySelectorAll('.hc-mark[data-ft], .h3-kor[data-ft]'), function (m) { var r = m.getBoundingClientRect(); return r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }).pop();
    return e ? ET.fittingById(ui.plan().home, e.getAttribute('data-ft')) : null;
  }

  // ---- 3D: ugyanaz a szín és kiemelés. key: ha változik, újra kell rajzolni ----
  // plan, R: még nem elfogadott terv és a körei
  function look3d(plan, R) {
    var f; R = R || now(); if (!R || !R.on) return null; f = current(R);
    return {
      key: JSON.stringify([byCircuit, H.tool() === 'kor', f && f.id, R.list.map(function (c) { return [c.id, c.no, c.color, c.fits, phase(c)]; }), R.pipes, R.far]),
      pipe: function (id) { var l = R.pipes[id] || [], c = f && l.indexOf(f.id) >= 0 ? f : l.length === 1 ? R.by[l[0]] : null; return { color: !byCircuit ? null : c ? '--hc-' + c.color : l.length ? '--text' : '--faint', dim: !!f && c !== f, chips: chips(id, R) }; },
      fit: function (id) { var x = ET.fittingById((plan || ui.plan()).home, id), k = x && fitLook(x, R); return k && { dim: !!k.cls, far: k.far, mark: k.cls ? null : k.mark, color: k.c ? '--hc-' + k.c.color : null }; }
    };
  }

  // ---- A sáv ----
  // Az eszközsáv fölötti sor kiemeléskor és hozzárendeléskor; '' ha most a szokásos szöveg kell. A sor magassága nem változik
  function strip(t) {
    var R = now(), c = current(R), x; if (!R) return ''; x = '<button type="button" data-act="hcoff" data-key="act:hcoff" aria-label="Kiemelés vége" title="Kiemelés vége">' + ui.ic('x') + '</button>';
    if (t === 'kor') return c ? '<button type="button" class="hp-done" data-act="hcdone" data-key="act:hcdone">Kész</button>' : '';
    if (!c) return t === 'select' && H.villany() && ET.fittings(ui.plan().home).some(ET.takesCircuit) ? '<button type="button" class="hc-open" data-act="hclist" data-key="act:hclist">Körök</button>' : '';
    return '<button type="button" class="hc-now" data-act="hclist" data-key="act:hclist" aria-label="Kiemelve: ' + esc(title(c)) + '. A körök listája">' + badge(c) + '<span>' + esc(name(c)) + '</span></button>' + (t === 'select' ? '<button type="button" data-act="hcbrush" data-id="' + esc(c.id) + '" data-key="act:hcbrush" aria-label="Szerelvények hozzáadása koppintással" title="Szerelvények hozzáadása">' + ui.ic('plus') + '</button>' : '') + x;
  }
  function sayBrush() { var c = current(); return c ? badge(c) + '<span class="hc-say">Koppints a szerelvényekre <small>' + esc(name(c)) + ' · ' + c.fits.length + ' db</small></span>' : ''; }
  // 3D-ben a csövek sorának végén: a körök listája, kiemeléskor a kör és a megszüntetése
  function pill() {
    var c = current(); if (!on()) return '';
    return c ? '<button type="button" class="hc-pill on" data-act="hcoff" data-key="act:hcoff" aria-label="' + esc(title(c)) + ', kiemelés vége">' + badge(c) + ui.ic('x', 'sm') + '</button>' : '<button type="button" class="hc-pill" data-act="hclist" data-key="act:hclist">Körök</button>';
  }

  // ---- Lapok ----
  function sum(c) { return c.fits.length ? c.fits.length + ' szerelvény' + (c.pipes.length ? ' · ' + c.pipes.length + ' cső' : '') : 'nincs szerelvénye'; }
  // Háromfázisú betápnál: a fázisok becsült árama és a szétosztás gombja
  function phaseSum(p) {
    if (p.meta.supply !== '3F' || !ET.circuits(p).length) return ''; var L = ET.phaseLoads(p);
    return H.row('Fázisok terhelése', '<button type="button" class="chip" data-act="hcspread" data-key="act:hcspread">Szétosztás</button>', { sub: ['L1', 'L2', 'L3'].map(function (x) { return x + ': ' + ET.fmt(L[x], 0) + ' A'; }).join(' · ') + ', becslés' });
  }
  // A kör kismegszakítója a szekrényben: „B16 · FI 1”; planned: még nincs bekötve, az FI csak terv szerinti
  function breaker(p, c) {
    var d = c.dev, f = ET.rcdOf(p, d), id = d.circuit.rcd, g = !f && id && id !== 'auto' && id !== 'none' && ET.find(p, id);
    return (ET.is3P(d) ? '3P ' : '') + d.params.char + d.params.In + ' · ' + (f ? ET.rcdName(p, f, d) : g && g.dev.type === 'fi' ? ET.rcdName(p, g.dev, d) + ', nincs bekötve' : ET.feedOf(p, d) || id === 'none' ? 'FI nélkül' : 'nincs bekötve');
  }
  // A szerelvény lapján: a kismegszakító, koppintásra a Szekrény lapon
  function deviceRow(p, c) {
    if (!c || c.night) return ''; return H.row('Kismegszakító', '<span class="hc-pick"><button type="button" class="hv hc-dev" data-act="show" data-id="' + esc(c.id) + '" data-key="act:hcdev" aria-label="' + esc(title(c)) + ', ' + esc(breaker(p, c)) + '. Megmutatom a szekrényben">' + badge(c) + '<span>' + esc(breaker(p, c)) + '</span></button></span>', { cls: 'hc-devrow', sub: 'koppintásra a szekrényben' });
  }
  // A szerelvény lapján: a köre fázisa; az egész körre szól
  function phaseRow(p, c) {
    var x = c && phase(c); if (!x) return ''; if (x === '3F') return H.row('A kör fázisa', '<span class="hv">mindhárom</span>');
    if (ET.wiredPhase(p, c.dev)) return H.row('A kör fázisa', '<span class="hv">' + x + '</span>', { sub: 'a szekrényben így van bekötve' });
    return H.segR('A kör fázisa', 'room:hc:phase', x, ['L1', 'L2', 'L3'].map(function (v) { return { v: v, t: v }; }));
  }
  function listView() {
    var R = now(), c = current(R), p = ui.plan(); if (!R) return null;
    return { head: H.head('Körök', R.on && R.off.length ? R.off.length + ' szerelvény kör nélkül' : ''), body: phaseSum(p) + '<div class="hc-list">' + (R.list.length ? '' : '<p class="note">Még nincs kör a tervben.</p>') + R.list.map(function (x) {
      return '<div class="hc-row' + (c === x ? ' on' : '') + '"><button type="button" class="hc-main" data-act="hcfocus" data-id="' + esc(x.id) + '" data-key="hcfocus:' + esc(x.id) + '" aria-pressed="' + (c === x) + '" aria-label="' + esc(title(x)) + ', kiemelés">' + badge(x) + '<span class="tx"><b>' + esc(name(x)) + '</b><span>' + esc(x.night ? x.dev.params.char + x.dev.params.In : breaker(p, x)) + (phase(x) ? ' · ' + phase(x) : '') + ' · ' + sum(x) + '</span></span></button>' + (x.night ? '' : '<button type="button" class="hc-dev-go" data-act="show" data-id="' + esc(x.id) + '" data-key="hcshow:' + esc(x.id) + '" aria-label="' + esc(the(x.no)) + ' kör kismegszakítója a szekrényben" title="A szekrényben">' + ui.ic('grid', 'sm') + '</button>') + '<button type="button" class="hc-add" data-act="hcbrush" data-id="' + esc(x.id) + '" data-key="hcbrush:' + esc(x.id) + '" aria-label="' + esc(the(x.no)) + ' körhöz szerelvények hozzáadása koppintással">' + ui.ic('plus', 'sm') + '<span>Hozzáadás</span></button></div>'; }).join('') + '</div>' +
      '<button type="button" class="btn hc-new" data-act="hcnew" data-key="act:hcnew">' + ui.ic('plus', 'sm') + ' Új kör</button>' + (p.home.pipes && p.home.pipes.length ? root.HomeBox.sumsButton() : '') + root.HomePlan.button() + root.HomePair.list(p) +
      (R.on ? (p.home.pipes && p.home.pipes.length ? H.segR('A csövek színe', 'room:hc:color', byCircuit ? 'kor' : 'felulet', [{ v: 'kor', t: 'Kör' }, { v: 'felulet', t: 'Felület' }]) : '') + legend(p) : '<p class="note">A Hozzáadás után egymás után koppints a szerelvényekre a rajzon.</p>') };
  }
  function legend(p) {
    var L = function (style, text) { return '<li><svg class="hp-key" viewBox="0 0 30 8" aria-hidden="true"><path class="hp-line" style="stroke:var(' + style + ')" d="M2 4H28"/></svg><span>' + text + '</span></li>'; }, M = function (cls, t, text) { return '<li><i class="hc-no ' + cls + '">' + t + '</i><span>' + text + '</span></li>'; };
    return '<ul class="hc-key">' + (byCircuit && p.home.pipes && p.home.pipes.length ? L('--text', 'több kör közös csöve') + L('--faint', 'nem megy rajta kör') : '') + M('hc-far', '1', 'a szerelvény még nincs csővel az elosztóig bekötve') + M('hc-off', '–', 'nincs körhöz rendelve') + '</ul>';
  }
  // A szerelvény lapján: a köre, a választó, az ajánlat. s.hc: nyitva van-e a választó
  function fitRow(p, s, f) {
    if (!ET.takesCircuit(f)) return ''; var R = calc(p), q = R.fits[f.id], c = q.circuit && R.by[q.circuit], u = current(R), offers = c ? [] : ET.circuitOffers(p, f.id).slice(0, 2), sub = '', warn = false;
    if (q.gone) { sub = 'a köre törölve lett'; warn = true; } else if (c && !q.reach) { sub = 'a cső nem ér el az elosztóig'; warn = true; } else if (!c && !ET.needsCircuit(f)) sub = 'nem kell; ami átmegy rajta, látszik';
    return H.row('Kör', '<span class="hc-pick"><button type="button" class="hv" data-act="hcpick" data-key="act:hcpick" aria-expanded="' + !!s.hc + '" aria-label="' + (c ? esc(title(c)) : 'Nincs körhöz rendelve') + '. Kör választása">' + (c ? badge(c) + '<span>' + esc(name(c)) + '</span>' : '<span class="' + (R.on && ET.needsCircuit(f) ? 'hc-lack' : 'hc-nil') + '">nincs körhöz rendelve</span>') + '</button>' +
      (c ? '<button type="button" class="hc-eye" data-act="hcfocus" data-id="' + esc(c.id) + '" data-key="act:hcfocus" aria-pressed="' + (u === c) + '" aria-label="A kör kiemelése a rajzon" title="A kör kiemelése">' + EYE + '</button>' : '') + '</span>', { cls: 'hc-fit', sub: sub, warn: warn }) + (s.hc ? '' : deviceRow(p, c) + phaseRow(p, c)) +
      (q.through.length && !c ? '<p class="hc-via">Áthalad rajta: ' + q.through.map(function (id) { return badge(R.by[id]); }).join(' ') + '</p>' : '') +
      (offers.length && !s.hc ? '<div class="offer hf-offer">' + offers.map(function (id) { var o = R.by[id]; return '<button type="button" class="chip hc-chip" data-act="hcset" data-id="' + esc(id) + '" data-key="hcset:' + esc(id) + '">' + badge(o) + '<span>' + esc(name(o)) + '</span> <small>a csővel hozzákötött szomszédé</small></button>'; }).join('') + '</div>' : '') +
      (s.hc ? '<div class="hc-grid" role="group" aria-label="Kör választása">' + R.list.filter(function (o) { return !o.night || o === c; }).map(function (o) { return '<button type="button" class="hc-chip" data-act="hcset" data-id="' + esc(o.id) + '" data-key="hcset:' + esc(o.id) + '" aria-pressed="' + (o === c) + '">' + badge(o) + '<span>' + esc(name(o)) + '</span></button>'; }).join('') +
        (f.circuit ? '<button type="button" class="hc-chip" data-act="hcset" data-id="" data-key="hcset:"><i class="hc-no hc-off">–</i><span>Nincs köre</span></button>' : '') + '<button type="button" class="hc-chip hc-plus" data-act="hcnew" data-key="act:hcnew">' + ui.ic('plus', 'sm') + '<span>Új kör</span></button></div>' : '');
  }
  var EYE = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  // A cső lapján: mely körök mennek benne
  function pipeRow(p, c) {
    var R = calc(p), l = R.pipes[c.id] || [], u = current(R); if (!R.on) return '';
    return '<div class="hc-in"><b>' + (l.length > 1 ? l.length + ' kör megy benne' : l.length ? 'Kör' : 'Nem megy benne kör') + '</b>' + (l.length ? '<div>' + l.map(function (id) { var o = R.by[id]; return '<button type="button" class="hc-chip" data-act="hcfocus" data-id="' + esc(id) + '" data-key="hcfocus:' + esc(id) + '" aria-pressed="' + (o === u) + '" aria-label="' + esc(title(o)) + ', kiemelés">' + badge(o) + '<span>' + esc(name(o)) + '</span></button>'; }).join('') + '</div>'
      : '<small>Nem vezet az elosztóból körhöz rendelt szerelvényhez, vagy van oda rövidebb út.</small>') + '</div>';
  }
  // Teendők: egy sor az összes kör nélküli, egy az elosztótól el nem érhető szerelvényre
  function todos(p) {
    var R = p.rows ? calc(p) : null, out = []; if (!R || !R.on) return out;
    function add(l, one, many, text) { if (l.length) { var f = ET.fittingById(p.home, l[0]); out.push({ title: l.length > 1 ? l.length + ' ' + many : ET.fittingName(f) + ', ' + H.label(p, H.find(p, f.room)), text: (l.length > 1 ? '' : one + ' ') + text + (l.length > 1 ? ' Az elsőt nyitja meg.' : ''), fitting: f.id, room: f.room }); } }
    add(R.off, 'nincs körhöz rendelve.', 'szerelvény nincs körhöz rendelve', 'Válaszd ki a körét, vagy a Körök gombnál add hozzá koppintással.');
    add(R.far, 'nem ér el az elosztóig.', 'szerelvény nem ér el az elosztóig', R.board ? 'Rajzolj hozzá csövet az elosztótól vagy egy bekötött szerelvénytől.' : 'Még nincs elosztó a rajzon.'); return out;
  }
  // Az elemlista végén: a használt körök
  function items(p) {
    var R = calc(p), c = current(R); if (!R.on) return '';
    return '<ul class="hc-items"><li class="hi-cap">Körök</li>' + R.list.filter(function (x) { return x.fits.length; }).map(function (x) { return '<li><button type="button" class="hi-row" data-act="hcfocus" data-id="' + esc(x.id) + '" data-key="item:kor:' + esc(x.id) + '" aria-pressed="' + (c === x) + '">' + badge(x) + '<span class="tx"><b>' + esc(name(x)) + '</b><span>' + sum(x) + '</span></span></button></li>'; }).join('') + '<li><button type="button" class="hi-row" data-act="hclist" data-key="item:korok"><span class="tx"><b class="hc-all">Összes kör, hozzáadás</b></span></button></li></ul>';
  }
  function itemBadge(p, f) { var R = calc(p), q = R.fits[f.id], c = q && q.circuit && R.by[q.circuit]; return !R.on || f === R.board ? '' : c ? badge(c, q.reach ? '' : 'hc-far') : off(f, q) ? '<i class="hc-no hc-off">–</i>' : ''; }
  // A Körök fül sorszáma: ha a lakásban van hozzárendelés, a kör színével
  function number(p, id, no) { var R = p.home && calc(p); return R && R.on && R.by[id] ? badge(R.by[id]) : String(no); }

  // ---- Hozzárendelés ----
  function assign(ids, to) { return ui.commitOp(function (p) { return { ok: ET.assignCircuit(p, ids, to) > 0 }; }).ok; }
  function startBrush(id) { if (ui.sheet()) ui.closeSheet(); if (H.view() !== 'plan') H.show('plan'); brush = focus = id; H.pickTool('kor'); }
  // A mozdulat (js/home-ui.js: STEP, DONE): a koppintott, vagy elengedéskor az ujj alatti szerelvény
  function step(a, x, y) {
    var h = H.pickFit(a.svg, x, y), f = h && h.q.f, R = now(), c = R && R.by[brush], q; a.hit = null; if (!c) return;
    if (!f) { H.say('Koppints egy szerelvényre.', true); return; } a.ink.hc = h; if (!ET.takesCircuit(f)) { H.say('Az elosztóból indul minden kör. Koppints egy szerelvényre.', true); return; }
    a.hit = f.id; q = R.fits[f.id].circuit; H.say('<b>' + esc(ET.fittingName(f)) + '</b><small>' + (q === c.id ? 'kikerül ' + the(c.no) + ' körből' : q ? the(R.by[q].no) + ' körből ' + the(c.no) + ' körbe' : the(c.no) + ' körbe') + '</small>');
  }
  function done(a) {
    var R = now(), c = R && R.by[brush], was, f; if (!c) return null; if (!a.hit) { H.hint(a.ink && a.ink.hc ? 'Az elosztóból indul minden kör, ahhoz nem kell kört rendelni.' : 'Koppints egy szerelvényre, vagy a Kész gombra.'); return null; }
    was = R.fits[a.hit].circuit; f = ET.fittingById(ui.plan().home, a.hit); assign([a.hit], was === c.id ? null : c.id);
    if (was) ui.toast(ET.fittingName(f) + (was === c.id ? ' kikerült ' + the(c.no) + ' körből.' : ': ' + the(R.by[was].no) + ' körből ' + the(c.no) + ' körbe került.') + ' Visszavonható.'); return null;
  }
  function ink(h) { return h ? '<circle class="hc-aim" cx="' + h.cx.toFixed(1) + '" cy="' + h.cy.toFixed(1) + '" r="' + (17 * h.z).toFixed(1) + '"/>' : ''; }

  function click(act, el) {
    var s = ui.sheet(), id = el.getAttribute('data-id'), R = now(), c;
    switch (act) {
      case 'hclist': H.leave(); ui.openSheet({ kind: 'circuits' }); break;
      case 'hcoff': endFocus(); break;
      case 'hcfocus':
        c = current(R); if (c && c.id === id) { endFocus(); break; } focus = id; if (s && s.kind === 'pipe') s.quiet = true; if (s && s.kind === 'circuits' && !H.broad()) ui.closeSheet(); ui.render(); break;
      case 'hcbrush': startBrush(id); break;
      case 'hcdone': brush = null; H.pickTool('select'); break;
      case 'hcpick': s.hc = !s.hc; ui.render(); break;
      case 'hcspread': { var got; ui.commitOp(function (p) { got = ET.spreadPhases(p); return { ok: got.n > 0 }; });
        ui.toast((got.n ? got.n + ' kör került másik fázisra. Visszavonható.' : 'A körök elosztása nem változott.') + (got.kept ? ' ' + got.kept + ' kör maradt, mert te állítottad be, vagy már be van kötve.' : ''), 5000); break; }
      case 'hcset': s.hc = false; if (!assign([s.ft], id || null)) ui.render(); break;
      case 'hcnew': { // a meglévő út: kismegszakító a szekrénybe, utána a kör lapja; a szerelvényhez rendeléssel együtt egy lépés
        var ft = s && s.kind === 'fitting' ? s.ft : null; id = ui.newCircuit(ft ? function (p, id) { ET.assignCircuit(p, [ft], id); } : null, ft && ET.circuitHint(ui.plan(), ft)); if (id) focus = id; break;
      }
    }
  }
  function field(key, v) {
    if (key === 'phase') { var s = ui.sheet(), f = s && ET.fittingById(ui.plan().home, s.ft), res = f && f.circuit && ui.commitOp(function (p) { return ET.setPhase(p, f.circuit, v); }); if (res && !res.ok && res.error) ui.toast(res.error, 6000); ui.render(); return; }
    if (key === 'color') { byCircuit = v === 'kor'; ui.store.set('et.pipecolor', v); ui.render(); } }
  /* Megkoppintott cső: ha egy köre van, az lesz a kiemelt; más kör kiemelése alatt átvált rá */
  function tapped(pipe) { var R = now(), l = R && R.on && R.pipes[pipe]; if (focus && l && l.length === 1) focus = l[0]; }

  root.HomeCircuits = {
    init: function (helpers) { H = helpers; ui = H.ui; byCircuit = ui.store.get('et.pipecolor') !== 'felulet'; },
    calc: calc, badge: badge, on: on, tinted: function () { return on() && byCircuit; }, current: current, pipeLook: pipeLook, pipeAttr: pipeAttr, chips: chips, quiet: quiet, fitLook: fitLook, badges: badges, marked: marked, look3d: look3d,
    strip: strip, sayBrush: sayBrush, pill: pill, listView: listView, fitRow: fitRow, pipeRow: pipeRow, todos: todos, items: items, itemBadge: itemBadge, number: number,
    step: step, done: done, ink: ink, click: click, field: field, tapped: tapped, ready: function () { var R = now(); return !!(R && brush && R.by[brush]); },
    keep: function (p, before) { if (p.home) { if (p.home.pipes && before) ET.trimWires(p, JSON.parse(before)); ET.keepCircuitColors(p); ET.keepPulls(p); ET.keepJoins(p); } ET.keepCircuitLengths(p); last = { p: null, R: null }; }, // minden módosítás után (js/app.js: commitOp)
    glow: function (id) { if (id === undefined) return focus; if (focus !== id) setFocus(id); return focus; }, // átmeneti kiemelés (js/home-info-ui.js)
    reset: function () { focus = brush = null; }
  };
})(window);
