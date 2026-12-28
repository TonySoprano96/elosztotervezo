/* Változáskövetés az alaprajz és az elfogadott elosztó között, képernyő nélkül (tests/home.test.js). A lapja: js/home-plan-ui.js.
   Szilveszter döntése (2026-12-28): ha az alaprajz később változik, a program megmutatja, mi változna az elosztóban (új, törölt, módosult), és csak az elfogadása után írja át.
   Amit kézzel módosított vagy kötött be, ahhoz nem nyúl; ütközésnél szól.

   Az összehasonlítás alapja az elfogadáskori pillanatkép, a p.boardFrom (leírása: js/board-wire.js). Pillanatkép nélküli tervnél nincs eltérés.
   Kézzel módosított: a készülék adata eltér a pillanatképtől (a felirat, a megjegyzés, a név és a kábelhossz nem számít). Kézzel bekötött: megy rá olyan vezeték, amelyiken nincs by, vagy olyan villás sín villája, amelyiket nem a program tette be.
   Az új és a más kismegszakítót az ET.circuitHint és az ET.hintCircuit adja, itt új szakmai szabály nincs. A kis elosztó (js/home-night.js) körei kimaradnak. */
(function (root) {
  'use strict';
  var ET = root.ET, clone = ET.util.clone;

  function rings(p, R) { return R.list.filter(function (c) { return !c.night; }); }
  function deviceOf(p, id) { var f = ET.find(p, id); return f && f.dev.circuit ? f.dev : null; }
  function known(p, id) { return p.boardFrom && p.boardFrom.rings.filter(function (e) { return e.id === id; })[0] || null; }
  function made(p) { return (p.wires || []).some(function (w) { return w.by === 'terv'; }); } // a belső bekötést a program készítette
  // Melyik FI védi: a bekötése, annak hiányában a tervezett; 'none': szándékosan FI nélkül, null: nem dőlt el
  function rcdNow(p, d) {
    if (d.type === 'kombi') return null; var f = ET.rcdOf(p, d), id = d.circuit.rcd, g; if (f) return f.id; if (id === 'none') return id; g = id && id !== 'auto' && ET.find(p, id); return g && g.dev.type === 'fi' ? id : null;
  }
  function given(p, d) { var c = d.circuit; return { char: d.params.char, In: Number(d.params.In), poles: d.params.poles, cs: Number(c.cs), cable: c.cable, power: Number(c.power) || 0, phase: c.phase, rcd: rcdNow(p, d) }; }
  // Az elfogadás óta kézzel átírták-e. A fázis csak akkor számít, ha kézzel állították vagy be van kötve: a bekötetlen köröket a program is szétosztja
  function edited(p, e, d) {
    var g = given(p, d); if (['char', 'In', 'poles', 'cs', 'cable', 'power'].some(function (k) { return g[k] !== e[k]; })) return true;
    return g.phase !== e.phase && !!(d.circuit.phaseOwn || ET.feedOf(p, d)) || e.rcd !== null && g.rcd !== e.rcd;
  }
  // { készülék: true }, amelyikre kézzel húzott vezeték vagy villás sín megy
  function hands(p) {
    var m = {}; (p.wires || []).forEach(function (w) { if (w.by !== 'terv') m[w.a.dev] = m[w.b.dev] = true; });
    ET.barMap(p).forEach(function (b) { if (b.bar.by !== 'terv') b.tines.forEach(function (t) { if (t.state === 'on') m[t.dev] = true; }); }); return m;
  }

  // ---- Milyen kismegszakító adódik a kiállásokból ----
  // A kör jellegét adó kiállás: ugyanúgy választva, mint az ET.circuitGroups-ban (az első név nélküli dugalj vagy lámpa, különben az első)
  function hintOf(p, fits) {
    var l = fits.map(function (id) { return ET.fittingById(p.home, id); }), sort = l.length && ET.fitSort(l[0]), lead = sort && l.filter(function (f) { return ET.fitSort(f) === sort && !(f.name || '').trim(); })[0] || l[0]; return lead ? ET.circuitHint(p, lead.id) : null;
  }
  function sign(h) { return h ? h.ctype + (h.three ? '|3F' : '') + (h.size ? '|P' : '') : ''; }
  function target(p, h, settings) { return ET.hintCircuit(ET.newDevice('mcb', settings, p.meta.supply), h, settings); }
  function mcbText(d) { return (ET.is3P(d) ? '3P ' : '') + d.params.char + d.params.In; }
  function cableText(d) { return (ET.is3P(d) ? 5 : 3) + '×' + ET.csText(d.circuit.cs); }
  ET.ringText = function (d) { return (d.type === 'kombi' ? 'FI + ' : '') + mcbText(d) + ', ' + cableText(d); };
  // Miben más a kiállásokból adódó: [{ k: 'mcb' | 'cs', name, from, to }]
  function delta(d, t) {
    var out = []; if (mcbText(d) !== mcbText(t)) out.push({ k: 'mcb', name: 'Kismegszakító', from: mcbText(d), to: mcbText(t) });
    if (cableText(d) !== cableText(t)) out.push({ k: 'cs', name: 'Kábel', from: cableText(d), to: cableText(t) }); return out;
  }

  // ---- Pillanatkép ----
  function entry(p, d, fits, settings) {
    var h = hintOf(p, fits), e = Object.assign({ id: d.id, fits: fits.slice(), want: sign(h) }, given(p, d)); if (d.type === 'kombi' || h && delta(d, target(p, h, settings)).length) e.own = true; return e;
  }
  // { kör: true }, amit az elfogadás óta kézzel átírtak; egy program által végzett átírás előtt kell elkérni, utána ET.boardFollow vagy ET.keepBoardFrom
  ET.boardTouched = function (p) { var m = {}; (p.boardFrom ? p.boardFrom.rings : []).forEach(function (e) { var d = deviceOf(p, e.id); if (d && edited(p, e, d)) m[e.id] = true; }); return m; };
  // A program írta át (betápváltás): a kézzel nem módosított körök adatai követik
  ET.boardFollow = function (p, was) { (p.boardFrom ? p.boardFrom.rings : []).forEach(function (e) { var d = deviceOf(p, e.id); if (d && !was[e.id]) Object.assign(e, given(p, d)); }); };
  /* Elfogadáskor: a teljes szekrény pillanatképe. was: az elfogadás előtti ET.boardTouched; ami kézzel módosított volt, annak a program adta régi adatai maradnak, így továbbra is kézinek számít */
  ET.keepBoardFrom = function (p, was, settings) {
    if (!p.home || !ET.hasCircuits(p.home)) return; var old = p.boardFrom, out = { rings: [] };
    rings(p, ET.homeCircuits(p)).forEach(function (c) { var o = old && was[c.id] && known(p, c.id), e = entry(p, c.dev, c.fits, settings); if (o) { e = Object.assign({}, o, { fits: e.fits, want: e.want }); } out.rings.push(e); });
    p.boardFrom = out;
  };
  // Megnyitáskor: a hibás tétel kimarad; lakás nélkül nincs mit követni
  ET.fixBoardFrom = function (p) {
    if (p.boardFrom === undefined) return; var b = p.boardFrom, seen = {}; if (!p.home || !b || typeof b !== 'object' || !Array.isArray(b.rings)) { delete p.boardFrom; return; }
    delete b.at; // egy ki nem adott változat mezője
    function text(v) { return typeof v === 'string'; } function many(v) { return typeof v === 'number' && isFinite(v); }
    b.rings = b.rings.filter(function (e) {
      if (!e || !text(e.id) || !e.id || seen[e.id] || !Array.isArray(e.fits) || ![e.want, e.char, e.poles, e.cable, e.phase].every(text) || ![e.In, e.cs, e.power].every(many) || e.rcd !== null && !text(e.rcd)) return false;
      seen[e.id] = true; e.fits = e.fits.filter(function (x, i) { return text(x) && e.fits.indexOf(x) === i; }); return true;
    });
  };

  // ---- Eltérés ----
  /* Nem módosít. R: az ET.homeCircuits eredménye, ha már megvan.
     { on: van-e pillanatkép, n: hány elfogadható tétel (új, törölt, módosult),
       fresh:     [{ key, id: a már meglévő, beosztatlan vagy bekötetlen kör, vagy null, to: meglévő kör, amelyikhez csatlakozna, vagy null, name, no, fits, dev: a javasolt (vagy meglévő) kismegszakító, lost: a köre a szekrényből lett törölve }],
       gone:      [{ key, id, no, name, dev }]: a rajzon már nincs egyetlen kiállása,
       changed:   [{ key, id, no, name, dev, fits, added: [kiállás], removed: [kiállás, amelyik máshová került], deleted: hány kiállás tűnt el a rajzról, what: [{ k, name, from, to }], hand: kézzel módosított vagy bekötött; ilyenkor a what üres }],
       conflicts: [{ key, id, no, name, dev, fits, kind: 'gone' | 'changed', text: mit adna a rajz és mi van most }],
       same:      [változatlan kör] } */
  ET.boardDiff = function (p, settings, R) {
    var out = { on: !!(p.home && p.boardFrom), n: 0, fresh: [], gone: [], changed: [], conflicts: [], same: [] }, hand, wired, by = {}, was = {}; if (!out.on) return out; R = R || ET.homeCircuits(p); hand = hands(p); wired = made(p);
    p.boardFrom.rings.forEach(function (e) { by[e.id] = e; e.fits.forEach(function (f) { was[f] = e.id; }); });
    ET.circuitGroups(p, R).forEach(function (g) {
      var to = g.to && R.by[g.to]; if (to && to.night) to = null;
      out.fresh.push({ key: 'f:' + g.key, id: null, to: to ? to.id : null, no: to ? to.no : null, name: to ? to.name : g.name, fits: g.fits, dev: to ? to.dev : target(p, g, settings), lost: g.fits.some(function (f) { return was[f] && !deviceOf(p, was[f]); }), group: g });
    });
    rings(p, R).forEach(function (c) {
      var e = by[c.id], d = c.dev, item, added, left, h, what = [], name = c.name || ET.CIRCUIT_TYPES[d.circuit.ctype].name, mine; item = { id: c.id, no: c.no, name: name, dev: d, fits: c.fits };
      if (!e) { // az elfogadás óta készült: amíg nincs beosztva és bekötve, új; ha kézzel már kötötték, az a felhasználóé
        if (c.fits.length && !hand[c.id] && (!ET.fiSettled(p, d) || wired && !ET.feedOf(p, d))) out.fresh.push(Object.assign(item, { key: 'f:' + c.id, to: null })); return;
      }
      mine = [edited(p, e, d) && 'átírtad', hand[c.id] && 'kötötted be'].filter(Boolean).map(function (x) { return 'kézzel ' + x; }).join(' és ');
      if (!c.fits.length) {
        if (!e.fits.length) out.same.push(c.id); else if (!mine) out.gone.push(Object.assign(item, { key: 'g:' + c.id }));
        else out.conflicts.push(Object.assign(item, { key: 'u:' + c.id, kind: 'gone', text: 'A rajzon már nincs kiállása, ezért kikerülne. Mivel ' + mine + ', marad: ' + ET.ringText(d) + '.' })); return;
      }
      added = c.fits.filter(function (f) { return e.fits.indexOf(f) < 0; }); left = e.fits.filter(function (f) { return c.fits.indexOf(f) < 0; });
      h = hintOf(p, c.fits); if (sign(h) !== e.want) what = delta(d, target(p, h, settings));
      if (what.length && (mine || e.own)) {
        out.conflicts.push(Object.assign(item, { key: 'u:' + c.id, kind: 'changed', text: 'A rajz szerint ' + ET.ringText(target(p, h, settings)) + ' lenne, most ' + ET.ringText(d) + '. ' + (mine ? 'Mivel ' + mine : 'Mivel már az elfogadáskor is mást adtál meg') + ', marad.' })); return;
      }
      if (!what.length && !added.length && !left.length) { out.same.push(c.id); return; }
      out.changed.push(Object.assign(item, { key: 'c:' + c.id, added: added, removed: left.filter(function (f) { return ET.fittingById(p.home, f); }), deleted: left.filter(function (f) { return !ET.fittingById(p.home, f); }).length, what: what, hand: !!mine }));
    });
    out.n = out.fresh.length + out.gone.length + out.changed.length; return out;
  };

  // ---- Elfogadás ----
  function unwire(p, id) { p.wires.filter(function (w) { return w.by === 'terv' && (w.a.dev === id || w.b.dev === id); }).forEach(function (w) { ET.disconnect(p, w); }); ET.unbar(p, id); }
  // A kör kismegszakítója a kiállásaihoz igazodik. Igaz, ha utána újra be kell osztani vagy kötni; null, ha nem fér el
  function retune(p, id, settings, fits) {
    var h = hintOf(p, fits), t = target(p, h, settings), d = deviceOf(p, id), three = ET.is3P(t), turn = ET.is3P(d) !== three, rules = settings.rules, other = ET.fiKnown(rules) && ET.fiBin(d.circuit, rules) !== ET.fiBin(t.circuit, rules), rcd = rcdNow(p, d), res;
    if (turn || other) { unwire(p, id); d.circuit.rcd = other && rcd !== 'none' ? 'auto' : rcd || 'auto'; }
    ['char', 'In'].forEach(function (k) { ET.setParam(p, id, k, t.params[k]); }); ['ctype', 'cs', 'cable', 'power'].forEach(function (k) { d.circuit[k] = t.circuit[k]; });
    if (!turn) return other;
    // a szélessége is más: ha a helyén a többi mozdulna tőle, másik szabad helyre kerül
    res = ET.withRoom(p, function (q) {
      var x = clone(q), at = places(q, id), f, dev; ET.setParam(x, id, 'poles', t.params.poles); f = ET.find(x, id);
      if (ET.rowUsed(x.rows[f.r]) <= x.cabinet.modules && places(x, id) === at) { q.rows = x.rows; return true; }
      dev = ET.removeDevice(q, id).dev; dev.params.poles = t.params.poles; dev.circuit.phase = three ? '3F' : 'L1'; if (dev.kept) { delete dev.width; delete dev.kept; } return ET.addDevice(q, dev, null).ok;
    });
    if (!res.ok) return null; ET.spreadPhases(p, [id]); return res.grew || true;
  }
  // Az új kör a régiek mögé, ha ott van üres hely, hogy a meglévő körök száma ne változzon; ha nincs, a hátulról első olyan sor végére, ahol elfér
  ET.ringToEnd = function (p, d, old) {
    var last = ET.circuits(p).filter(function (c) { return old[c.dev.id]; }).pop(), m = ET.modulesOf(d), r; if (!last) return;
    function room(r) { var row = (p.rows[r] || []).filter(function (x) { return x !== d; }), x = row[row.length - 1]; return p.cabinet.modules - (x ? x.pos + ET.modulesOf(x) : 0) >= m; }
    for (r = last.r; r < p.cabinet.rows; r++) if (room(r)) { ET.moveDevice(p, d.id, r, null); return; }
    for (r = last.r - 1; r >= 0; r--) if (room(r)) { ET.moveDevice(p, d.id, r, null); return; }
  };
  function places(p, id) { return JSON.stringify(p.rows.map(function (row) { return row.filter(function (d) { return d.id !== id; }).map(function (d) { return [d.id, d.pos]; }); })); }

  /* A kijelölt tételek végrehajtása egy lépésben. Csak azokat a köröket osztja be és köti be, amelyek ebben a változásban szerepelnek; ha a belső bekötést nem a program készítette, nem köt.
     o: { skip: { tétel kulcsa: true }, amelyik most kimarad, answers: ET.boardAnswers, clear: csak belső hívásnál, { sor: true } }. Ha nem fér el, a terv változatlan.
     { ok, fresh, gone, changed: hány tétel, fis: hány új FI, grew: a megnőtt szekrény neve vagy null, wires: az ET.wireBoard eredménye vagy null, empty: [a változástól üresen maradt FI neve], loads: a fázisonkénti terhelés utána,
       trim: hány csőből került ki a törölt kör vezetéke (ET.trimWires) } */
  ET.applyBoardDiff = function (p, settings, o) {
    o = o || {}; var q = clone(p), D = ET.boardDiff(q, settings), skip = o.skip || {}, a = o.answers || null, out = { ok: false, fresh: 0, gone: 0, changed: 0, fis: 0, grew: null, wires: null, empty: [], trim: 0 };
    var wired = made(q), fed, clean = {}, only = {}, todo = {}, joined = {}, groups, was = {}, full = {}, res, x, P, kept, moved;
    function mine(c) { return !!only[c.dev.id]; }
    function on(l) { return l.filter(function (i) { return !skip[i.key]; }); } function grown(r) { if (r.grew) out.grew = r.grew; return r.ok; } function under() { var m = {}; ET.circuits(q).forEach(function (c) { var id = rcdNow(q, c.dev); if (id) m[id] = true; }); return m; }
    D.fresh = on(D.fresh); D.gone = on(D.gone); D.changed = on(D.changed); out.fresh = D.fresh.length; out.gone = D.gone.length; out.changed = D.changed.length; if (!D.on || !(out.fresh + out.gone + out.changed)) return out;
    D.same.forEach(function (id) { clean[id] = true; }); full = under(); ET.circuits(q).forEach(function (c) { was[c.dev.id] = true; });

    fed = ET.liveRings(q); ET.tidyBars(q); if (o.clear) kept = ET.clearBars(q, o.clear);
    // Törölt: a készülék a program által kötött vezetékeivel együtt
    D.gone.forEach(function (c) { ET.removeDevice(q, c.id); q.boardFrom.rings = q.boardFrom.rings.filter(function (e) { return e.id !== c.id; }); }); ET.tidyBars(q);
    // Módosult
    if (!D.changed.every(function (c) { todo[c.id] = c.hand ? 'fits' : 'all'; if (!c.what.length) return true; var r = retune(q, c.id, settings, c.fits); if (r) only[c.id] = true; if (typeof r === 'string') out.grew = r; return r !== null; })) return out;
    // Új: kör nélküli kiállások, és a már meglévő, beosztatlan vagy bekötetlen körök
    groups = D.fresh.filter(function (c) { return !c.id; }); if (groups.length && !grown(ET.addCircuits(q, groups.map(function (c) { return Object.assign({}, c.group, { to: c.to }); }), {}, settings))) return out;
    groups.forEach(function (c) { if (c.to) joined[c.to] = (joined[c.to] || []).concat(c.fits); }); D.fresh.forEach(function (c) { if (c.id) { only[c.id] = true; todo[c.id] = 'all'; } });
    ET.circuits(q).forEach(function (c) { var id = c.dev.id; if (!was[id]) { only[id] = true; todo[id] = 'all'; } });
    ET.circuits(q).filter(function (c) { return !was[c.dev.id]; }).forEach(function (c) { ET.ringToEnd(q, c.dev, was); });

    // FI-k: az ET.fiPlan szabályai szerint, de csak az érintett köröknek; a többi beosztatlan úgy marad
    if (Object.keys(only).length) {
      x = clone(q); ET.circuits(x).forEach(function (c) { if (!only[c.dev.id] && !ET.fiSettled(x, c.dev)) c.dev.circuit.rcd = 'none'; }); P = ET.fiPlan(x, settings.rules);
      P.groups.forEach(function (g) { g.list = g.list.filter(mine); }); P.groups = P.groups.filter(function (g) { return g.fi || g.list.length; }); P.none = P.none.filter(mine);
      res = ET.buildCabinet(q, P, settings, { sort: false }); if (!grown(res)) return out; out.fis = res.n; if (res.n) ET.rcds(q).forEach(function (f) { if (!ET.find(p, f.id)) only[f.id] = true; });
    }
    // Ha egy sorban helyet kellett csinálni, és ettől a program sínje alatt elmozdult egy kör, más fázisra kerülne: elölről, de ennek a sornak a sínjei nélkül, amelyek a végén a mostani fázisokhoz készülnek újra
    moved = Object.assign({}, o.clear); ET.barMap(p).forEach(function (b) { if (b.bar.by === 'terv' && b.tines.some(function (t) { var f = t.state === 'on' && ET.find(q, t.dev), g = f && ET.find(p, t.dev); return !!f && (f.r !== g.r || f.dev.pos !== g.dev.pos); })) moved[b.bar.row] = true; });
    if (Object.keys(moved).length > Object.keys(o.clear || {}).length) return ET.applyBoardDiff(p, settings, Object.assign({}, o, { clear: moved }));
    // Amelyik kör a villás sín betápja volt, annak a helyére a sín többi köre kap vezetéket
    x = ET.liveRings(q); ET.circuits(q).forEach(function (c) { if (fed[c.dev.id] && !x[c.dev.id]) only[c.dev.id] = true; });
    D.changed.forEach(function (c) { if (c.what.length) delete fed[c.id]; }); // aminek a kismegszakítója változott, az új fázist kaphat; a többi eddig bekötött köré marad
    if (wired && Object.keys(only).length) out.wires = ET.wireBoard(q, { cs: a && a.cs, only: only, keep: fed, kept: kept });
    x = under(); ET.rcds(q).forEach(function (f) { if (full[f.id] && !x[f.id]) out.empty.push(ET.devName(q, f)); });

    out.trim = ET.trimWires(q); // még a régi pillanatképpel: abból látszik, melyik kiállásnak lehetett már vezetéke

    // Pillanatkép: csak ami most került elfogadásra
    rings(q, ET.homeCircuits(q)).forEach(function (c) {
      var e = known(q, c.id), n; if (!e) { if (todo[c.id]) q.boardFrom.rings.push(entry(q, c.dev, c.fits, settings)); return; }
      if (!todo[c.id] && !joined[c.id]) return; if (!todo[c.id] && !clean[c.id]) { e.fits = e.fits.concat(joined[c.id].filter(function (f) { return e.fits.indexOf(f) < 0; })); return; }
      n = entry(q, c.dev, c.fits, settings); if (todo[c.id] !== 'all') n = Object.assign({}, e, { fits: n.fits, want: n.want });
      q.boardFrom.rings[q.boardFrom.rings.indexOf(e)] = n;
    });
    Object.keys(p).forEach(function (k) { if (!(k in q)) delete p[k]; }); Object.keys(q).forEach(function (k) { p[k] = q[k]; }); out.loads = ET.phaseLoads(p); out.ok = true; return out;
  };
  // Ütközésnél a felhasználó a sajátja mellett dönt: a készülék marad, és erről a változásról többet nem szól
  ET.keepOwnRing = function (p, id) {
    var e = known(p, id), c; if (!e || !p.home) return { ok: false };
    c = rings(p, ET.homeCircuits(p)).filter(function (x) { return x.id === id; })[0]; if (!c) return { ok: false }; e.fits = c.fits.slice(); e.want = sign(hintOf(p, c.fits)); return { ok: true };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
