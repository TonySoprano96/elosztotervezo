/* Lakástervező – a kötődoboz bekötésének lapja és a mennyiségek lapja. A számítás: js/home-box.js, js/home-measure.js, a lapok kerete: js/home-ui.js.
   Minden CSS-osztálya és művelete bx- (bx) kezdetű. Kötés két koppintásra készül; ahol a kézzel húzott vezeték elágazik, ott magától látszik.
   Körönként csoportosítva: amelyik kör csak átmegy a dobozon, az a rajz fölött egy sor, abból nem kell kötni; a „Kötés itt” gombbal (s.cut) a rajzra kerül.

   s = { kind: 'box', id: a szoba, ft: a doboz, pick: a kiválasztott ér vége, knot: a kiválasztott kötés sorszáma, back: a doboz lapjáról nyílt-e }
   { kind: 'sums' }: csövek és vezetékek szakaszonként és összesen */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, HC = root.HomeCircuits;
  // Csak rajzi értékek, képpont; a css/app.css .bx- méreteivel egyeznek
  var HEAD = 46, ROW = 44, KNOT = 44, MID = 84;

  function esc(s) { return ui.esc(s); }
  function color(role) { return role ? ET.coreLook(role).color : '#94A3B8'; }
  function name(x) { return x.role ? ET.CORE_ROLES[x.role] : 'Mi ez?'; }
  function m(mm) { return (Math.round(mm / 10) / 100).toFixed(2).replace('.', ',') + ' m'; }
  function place(p, id, here) { // here: ha ugyanebben a szobában van, a szoba neve elmarad
    var f = ET.fittingById(p.home, id), r = f && H.find(p, f.room); return !f ? '?' : f.kind === 'eloszto' ? 'Elosztó' : (f.name ? f.name : ET.fittingName(f)) + (r && r.id !== here ? ', ' + H.label(p, r) : '');
  }
  function view(p, s) { return s.kind === 'sums' ? sums(p, s) : box(p, s); }

  // ---- A doboz ----
  function find(V, end) { for (var i = 0; i < V.pipes.length; i++) { var x = V.pipes[i].cores.filter(function (c) { return c.end === end; })[0]; if (x) return x; } return null; }
  function box(p, s) {
    var f = ET.fittingById(p.home, s.ft), R = HC.calc(p), V, sides, high, at = {}, knots, body, x, y; if (!f) return null; s.id = f.room; V = ET.boxView(p, s.ft, R);
    var passing = through(V, R, s), bound = R.list.filter(function (c) { return passing.all.indexOf(c.id) >= 0 && !passing.by[c.id]; }); V.pipes.forEach(function (q) { q.had = q.cores.length; q.cores = q.cores.filter(function (c) { return !passing.by[c.circuit]; }); }); V.pipes = V.pipes.filter(function (q) { return q.cores.length || !q.had; });
    if (s.pick && !find(V, s.pick)) s.pick = null; if (s.knot !== undefined && !V.joins[s.knot]) delete s.knot;
    sides = [V.pipes.filter(function (q) { return q.from; }), V.pipes.filter(function (q) { return !q.from; })];
    // az erek helye: csövenként egy fejléc és soronként egy ér
    sides.forEach(function (l, side) { y = 0; l.forEach(function (q) { y += HEAD; if (!q.cores.length) y += ROW; q.cores.forEach(function (c) { at[c.end] = { side: side, y: y + ROW / 2 }; y += ROW; }); }); l.high = y; });
    knots = V.joins.filter(function (j) { return j.ends.length; }).map(function (j) { return { j: j, y: j.ends.reduce(function (n, c) { return n + at[c.end].y; }, 0) / j.ends.length }; }).sort(function (a, b) { return a.y - b.y; });
    knots.forEach(function (k, i) { k.y = Math.max(k.y, i ? knots[i - 1].y + KNOT : KNOT / 2); }); high = Math.max(sides[0].high, sides[1].high, knots.length ? knots[knots.length - 1].y + KNOT / 2 : 0);
    function column(l, side) {
      return '<div class="bx-col bx-' + (side ? 'out' : 'in') + '">' + (l.length || passing.list.length ? '' : '<p class="note">' + (side ? 'Innen nem megy tovább cső.' : 'Ide nem jön cső az elosztótól.') + '</p>') + l.map(function (q) {
        return '<div class="bx-pipe"><button type="button" class="bx-head" data-act="bxpipe" data-id="' + esc(q.id) + '" data-key="bxpipe:' + esc(q.id) + '"><b>' + (side ? '→ ' : '← ') + esc(place(p, q.other, f.room)) + '</b><small>' + (q.size ? q.size + ' mm' : 'nincs méret') + ' · ' + q.cores.length + ' ér</small></button>' + (q.cores.length ? '' : '<p class="bx-none">nincs vezeték megadva</p>') + q.cores.map(function (c) {
          var circ = c.circuit && R.by[c.circuit];
          return '<button type="button" class="bx-core' + (c.role ? '' : ' bx-what') + (c.join >= 0 ? ' bx-done' : c.thru ? ' bx-thru' : '') + '" style="--bx:' + color(c.role) + '" data-act="bxcore" data-end="' + esc(c.end) + '" data-key="bxcore:' + esc(c.end) + '" aria-pressed="' + (s.pick === c.end) + '" aria-label="' + esc((side ? 'megy: ' : 'jön: ') + place(p, q.other, f.room) + ', ' + name(c) + ', ' + ET.csText(c.cs) + (circ ? ', ' + circ.no + '. kör' : '') + (c.join >= 0 ? ', bekötve' : c.thru ? ', egyben megy át' : '')) + '">' + (circ ? HC.badge(circ) : '') + '<span><b>' + name(c) + '</b><small>' + ET.csText(c.cs) + '</small></span><i class="bx-wire"></i></button>';
        }).join('') + '</div>';
      }).join('') + '</div>';
    }
    body = '<div class="bx-box">' + column(sides[0], 0) + '<div class="bx-mid" style="height:' + high + 'px"><svg viewBox="0 0 ' + MID + ' ' + high + '" width="' + MID + '" height="' + high + '" aria-hidden="true">' + sides[0].concat(sides[1]).map(function (q) { return q.cores.map(function (c) { var a = at[c.end], b = c.thru && at[c.thru], x0, x1, m; if (!b || c.end > c.thru) return ''; x0 = a.side ? MID : 0; x1 = b.side ? MID : 0; m = x0 === x1 ? (x0 ? 16 : MID - 16) : MID / 2; return '<path class="bx-pass" style="stroke:' + color(c.role) + '" d="M' + x0 + ' ' + a.y + 'C' + m + ' ' + a.y + ' ' + m + ' ' + b.y + ' ' + x1 + ' ' + b.y + '"/>'; }).join(''); }).join('') + knots.map(function (k) {
      return k.j.ends.map(function (c) { var q = at[c.end], x0 = q.side ? MID : 0, x1 = MID / 2; return '<path class="' + (s.knot === k.j.i ? 'on' : '') + '" style="stroke:' + color(c.role) + '" d="M' + x0 + ' ' + q.y + 'C' + (x0 + x1) / 2 + ' ' + q.y + ' ' + (x0 + x1) / 2 + ' ' + k.y + ' ' + x1 + ' ' + k.y + '"/>'; }).join('');
    }).join('') + '</svg>' + knots.map(function (k) {
      var bad = k.j.issues[0]; return '<button type="button" class="bx-knot' + (bad ? ' ' + bad.level : '') + '" style="top:' + (k.y - KNOT / 2) + 'px" data-act="bxknot" data-i="' + k.j.i + '" data-key="bxknot:' + k.j.i + '" aria-pressed="' + (s.knot === k.j.i) + '" aria-label="Kötés, ' + k.j.ends.length + ' ér' + (bad ? ', ' + esc(bad.text) : '') + '"><i>' + k.j.ends.length + '</i></button>';
    }).join('') + '</div>' + column(sides[1], 1) + '</div>';
    var issues = [], lost = 0; V.joins.forEach(function (j) { lost += j.lost; j.issues.forEach(function (e) { if (!issues.some(function (o) { return o.text === e.text; })) issues.push(e); }); });
    return {
      head: H.head('Kötődoboz bekötése', H.label(p, H.find(p, f.room))),
      body: issues.map(function (e) { return '<p class="hs-alert ' + e.level + ' issue">' + ui.ic(e.level === 'error' ? 'xc' : 'alert', 'sm') + '<span>' + esc(e.text) + '</span></p>'; }).join('') + (lost ? '<p class="note bx-lost">' + lost + ' bekötött ér a csőből azóta kikerült, a rajzon nem látszik.</p>' : '') +
        (passing.list.length ? '<h3 class="bx-h">Csak átmegy, nem kell kötni</h3><div class="hc-list bx-via">' + passing.list.map(function (c) { return viaRow(p, c, passing.by[c.id], f.room); }).join('') + '</div>' : '') + (bound.length && (passing.list.length || bound.length > 1) ? '<h3 class="bx-h bx-here">Itt kötve: ' + bound.map(function (c) { return HC.badge(c) + ' ' + esc(c.name || ET.CIRCUIT_TYPES[c.dev.circuit.ctype].name); }).join(', ') + '</h3>' : '') +
        (!V.pipes.length && passing.list.length ? '' : V.pipes.length ? body + (V.pipes.some(function (q) { return q.cores.some(function (c) { return c.thru; }); }) ? '<p class="note">Szaggatott vonal: az ér egyben megy át, nem kell kötni.</p>' : '') + (V.pipes.some(function (q) { return q.guess && q.cores.length; }) ? '<p class="note">Ahol nem adtad meg a vezetékeket, ott a körökből számolt javaslat látszik. A cső nevére koppintva megadhatod.</p>' : '') : '<p class="none">Ehhez a dobozhoz még nem vezet cső.</p>'),
      foot: foot(V, s, R, passing.list.length)
    };
  }
  // A dobozon csak áthaladó körök: { all: [a dobozban lévő körök], list: [kör], by: { kör: [a szálai, csövenként] } }; s.cut: amelyiket a felhasználó mégis köti
  function through(V, R, s) {
    var by = {}, out = { all: [], list: [], by: {} }; V.pipes.forEach(function (q) { q.cores.forEach(function (c) { if (c.circuit) (by[c.circuit] = by[c.circuit] || []).push(c); }); }); out.all = Object.keys(by);
    out.list = R.list.filter(function (c) { return by[c.id] && !(s.cut && s.cut[c.id]) && by[c.id].every(function (x) { return x.thru; }); }); out.list.forEach(function (c) { out.by[c.id] = by[c.id]; }); return out;
  }
  function viaRow(p, c, l, here) {
    var ends = [], pipes = {}; l.forEach(function (x) { if (!pipes[x.pipe]) { pipes[x.pipe] = true; ends.push(p.home.pipes.filter(function (q) { return q.id === x.pipe; })[0]); } });
    return '<div class="hc-row"><div class="hc-main">' + HC.badge(c) + '<span class="tx"><b>' + esc(c.name || ET.CIRCUIT_TYPES[c.dev.circuit.ctype].name) + '</b><span>' + ends.map(function (q) { return esc(place(p, boxEnd(p, q), here)); }).join(' → ') + ' · ' + l.length / 2 + ' ér egyben</span></span></div><button type="button" class="hc-add" data-act="bxcut" data-id="' + esc(c.id) + '" data-key="bxcut:' + esc(c.id) + '" aria-label="' + c.no + '. kör kötése ebben a dobozban"><span>Kötés itt</span></button></div>';
  }
  function boxEnd(p, q) { var s = ui.sheet(), id = s && s.ft; return q.a === id ? q.b : q.a; }
  function foot(V, s, R, passes) {
    var x = s.pick && find(V, s.pick), j = s.knot !== undefined && V.joins[s.knot], back = '<button type="button" class="btn primary" data-act="' + (s.back ? 'bxback' : 'close') + '" data-key="act:Kész">Kész</button>';
    if (x) return '<div class="hs-foot bx-foot"><p><b>' + name(x) + ', ' + ET.csText(x.cs) + '</b> Koppints arra az érre vagy kötésre, amivel összekötöd.</p><div class="bx-roles" role="group" aria-label="Mi ez az ér?">' + roles(x, R).map(function (r) { return '<button type="button" class="chip" data-act="bxrole" data-v="' + r + '" data-key="bxrole:' + r + '" aria-pressed="' + (x.role === r) + '" style="--bx:' + color(r) + '"><i class="bx-dot"></i>' + ET.CORE_ROLES[r] + '</button>'; }).join('') + '</div><div>' +
      (x.join >= 0 && !V.joins[x.join].auto ? '<button type="button" class="btn" data-act="bxsplit" data-key="act:bxsplit">Kivétel a kötésből</button>' : '') + '<button type="button" class="btn" data-act="bxoff" data-key="act:bxoff">Mégse</button></div></div>';
    if (j && j.auto) return '<div class="hs-foot bx-foot"><p><b>' + j.ends.length + ' ér egy kötésben:</b> itt ágazik el a húzott vezeték.</p><div><button type="button" class="btn" data-act="bxoff" data-key="act:bxoff">Rendben</button></div></div>';
    if (j) return '<div class="hs-foot bx-foot"><p><b>' + j.ends.length + ' ér egy kötésben:</b> ' + j.ends.map(function (c) { return name(c).toLowerCase(); }).join(', ') + '</p><div><button type="button" class="btn del" data-act="bxdrop" data-key="act:bxdrop">' + ui.ic('trash', 'sm') + ' Kötés bontása</button><button type="button" class="btn" data-act="bxoff" data-key="act:bxoff">Mégse</button></div></div>';
    return '<div class="hs-foot bx-foot"><p>' + (!V.pipes.length ? passes ? 'Itt minden kör egyben megy át, nem kell kötni.' : 'Előbb rajzolj hozzá csövet.' : V.free ? 'Koppints két érre, és összekötöm őket. Még ' + V.free + ' ér szabad.' : 'Nincs bekötetlen ér.') + '</p><div>' + back + '</div></div>';
  }
  function roles(x, R) { var three = x.circuit && R.by[x.circuit] && ET.is3P(R.by[x.circuit].dev); return (three ? ['L1', 'L2', 'L3'] : ['L']).concat('N', 'PE', 'K', 'J'); }
  // A doboz lapjára
  function button(p, f) {
    if (f.kind !== 'doboz') return ''; var V = ET.boxView(p, f.id, HC.calc(p)), bad = V.joins.some(function (j) { return j.issues.length; });
    return '<button type="button" class="btn bx-open" data-act="bxopen" data-id="' + esc(f.id) + '" data-key="act:bxopen">' + ui.ic(bad ? 'alert' : 'link', 'sm') + ' Bekötés a dobozban' + (V.joins.length ? ' · ' + V.joins.length + ' kötés' : '') + '</button>';
  }
  // Teendők: csak a felhasználó kötéseinek hibái
  function todos(p) {
    var out = [], R; ET.fittings(p.home).forEach(function (f) { if (!f.joins) return; R = R || HC.calc(p); ET.boxView(p, f.id, R).joins.forEach(function (j) { j.issues.forEach(function (e) { out.push({ level: e.level, title: 'Kötődoboz, ' + H.label(p, H.find(p, f.room)), text: e.text, fitting: f.id, room: f.room }); }); }); }); return out;
  }

  // ---- Mennyiségek ----
  function sums(p, s) {
    if (!p.home) return null; var M = ET.homeMeasure(p), L = M.lacks, pipes = p.home.pipes || [], bad = s.bad && s.bad['room:bx:spare'], spare = String(M.spare).replace('.', ',');
    function line(name, x) { return '<li><span>' + esc(name) + '</span><b>' + (x.sure ? '' : 'legalább ') + ET.wholeMetres(x.len) + ' m</b></li>'; }
    function lack(l, text) { return l.length ? '<button type="button" class="op-row warn" data-act="bxpipe" data-id="' + esc(l[0]) + '" data-key="bxlack:' + text + '">' + ui.ic('alert', 'sm') + '<span class="tx"><span class="why">' + l.length + ' csőnél ' + text + '</span></span>' + ui.ic('right', 'sm') + '</button>' : ''; }
    return {
      head: H.head('Csövek és vezetékek', ''),
      body: (pipes.length ? '<h3 class="bx-h">Összesen, ráhagyással</h3><ul class="bx-sum">' + M.pipes.map(function (x) { return line('Gégecső' + (x.size ? ' ' + x.size + ' mm' : ', nincs megadva a mérete'), x); }).join('') + M.wires.map(function (x) { return line('Vezeték ' + (x.t ? x.t + ' ' : '') + ET.csText(x.cs), x); }).join('') + '</ul>' + lack(L.len, 'nem számolható a teljes hossz.') + lack(L.size, 'nincs megadva a méret.') + lack(L.wires, 'nincs megadva vezeték, ott nem számol vele.') : '<p class="none">Még nincs cső a rajzon.</p>') +
        H.row('Ráhagyás', '<label class="hv lenf' + (bad !== undefined ? ' bad' : '') + '"><input data-key="room:bx:spare" inputmode="numeric" autocomplete="off" aria-label="Ráhagyás, %" value="' + esc(bad !== undefined ? bad : spare) + '"><i>%</i></label>', { sub: bad !== undefined ? 'egész számot írj, 0 és 100 között' : 'csőre és vezetékre', warn: bad !== undefined }) +
        H.selectR('Vezeték fajtája', 'room:bx:type', p.home.wtype || '', typeList('nincs megadva')) +
        (M.rows.length ? '<h3 class="bx-h">Szakaszonként</h3><div class="op-list">' + M.rows.map(function (r) {
          var c = pipes.filter(function (q) { return q.id === r.id; })[0]; return '<button type="button" class="op-row bx-seg" data-act="bxpipe" data-id="' + esc(r.id) + '" data-key="bxseg:' + esc(r.id) + '"><span class="tx"><b>' + esc(ET.pipeName(p.home, c)) + '</b><span>' + (r.size ? r.size + ' mm · ' : '') + (r.wires.length ? r.wires.map(function (w) { return w.n + ' × ' + ET.csText(w.cs) + (w.t ? ' ' + w.t : ''); }).join(' + ') : 'vezeték nincs megadva') + '</span></span><span class="bx-len"><b>' + (r.sure ? '' : '? ') + m(r.raw) + '</b><small>+' + spare + '%: ' + m(r.len) + '</small></span></button>';
        }).join('') + '</div>' : '') + '<p class="note">Az anyagjegyzékbe is ez kerül, tételenként felfelé, egész méterre kerekítve.</p>',
      foot: '<div class="hs-foot"><button type="button" class="btn primary" data-act="close" data-key="act:Kész">Kész</button></div>'
    };
  }
  function typeList(none) { return [{ v: '', t: none }].concat(Object.keys(ET.WIRE_TYPES).map(function (k) { return { v: k, t: k + ' (' + ET.WIRE_TYPES[k] + ')' }; })); }
  function sumsButton() { return '<button type="button" class="btn bx-open" data-act="bxsums" data-key="act:bxsums">' + ui.ic('list', 'sm') + ' Csövek és vezetékek összesen</button>'; }

  // ---- Műveletek: egy koppintás egy visszavonás ----
  function change(fn) { return ui.commitOp(function (p) { return { ok: fn(p) }; }).ok; }
  function click(act, el) {
    var s = ui.sheet(), p = ui.plan(), id = el.getAttribute('data-id'), end = el.getAttribute('data-end'), V, x, i;
    if (act === 'bxsums') { H.leave(); ui.openSheet({ kind: 'sums' }); return; }
    if (act === 'bxopen') { x = ET.fittingById(p.home, id); H.leave(); ui.openSheet({ kind: 'box', id: x.room, ft: id, back: true }); return; }
    if (act === 'bxpipe') { H.leave(); H.openPipe(id); return; } if (!s || s.kind !== 'box') return;
    switch (act) {
      case 'bxback': ui.openSheet({ kind: 'fitting', id: s.id, ft: s.ft }); return;
      case 'bxcore': {
        i = s.knot; delete s.knot; x = s.pick; if (!x) { s.pick = end; break; } if (x === end) { s.pick = null; break; } V = ET.boxView(p, s.ft, HC.calc(p));
        if (find(V, x).join >= 0 && find(V, x).join === find(V, end).join) { s.pick = end; break; } s.pick = null; join(s, x, end); break;
      }
      case 'bxknot': i = Number(el.getAttribute('data-i')); if (s.pick) { V = ET.boxView(p, s.ft, HC.calc(p)); x = s.pick; s.pick = null; if (find(V, x).join !== i) join(s, x, V.joins[i].ends[0].end); else s.knot = i; } else if (s.knot === i) delete s.knot; else s.knot = i; break;
      case 'bxcut': s.cut = s.cut || {}; s.cut[id] = true; break;
      case 'bxoff': s.pick = null; delete s.knot; break;
      case 'bxrole': { var r = el.getAttribute('data-v'); x = s.pick; V = find(ET.boxView(p, s.ft, HC.calc(p)), x); change(function (p) { return ET.nameCore(p.home, x, V.role === r ? null : r); }); break; }
      case 'bxsplit': x = s.pick; s.pick = null; change(function (p) { return ET.splitCore(p.home, s.ft, x); }); break;
      case 'bxdrop': i = s.knot; delete s.knot; if (change(function (p) { return ET.dropJoin(p.home, s.ft, i); })) ui.toast('Kötés felbontva. Visszavonható.'); break;
    }
    ui.render();
  }
  function join(s, a, b) {
    if (!change(function (p) { return ET.joinEnds(p, s.ft, a, b); })) return; var V = ET.boxView(ui.plan(), s.ft, HC.calc(ui.plan())), j = V.joins[find(V, a).join], bad = j && j.issues[0]; if (bad) ui.toast('Figyelem! ' + bad.text, 6000);
  }
  function field(s, key, v) {
    if (!s) return; s.bad = {};
    if (key === 'type') { change(function (p) { return ET.setHomeWire(p.home, v); }); ui.render(); return; }
    if (key === 'spare') { var t = v.trim().replace(/\s*%$/, ''), n = t === '' ? null : /^\d+$/.test(t) && Number(t) <= 100 ? Number(t) : undefined; if (n === undefined) s.bad['room:bx:spare'] = v; else change(function (p) { return ET.setHomeSpare(p.home, n); }); ui.render(); }
  }

  root.HomeBox = { init: function (kit) { H = kit; ui = kit.ui; }, view: view, button: button, sumsButton: sumsButton, typeList: typeList, todos: todos, click: click, field: field };
})(window);
