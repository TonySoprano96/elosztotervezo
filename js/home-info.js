/* Lakástervező – mi micsoda, és be van-e kötve: a hosszú nyomásra felugró kis ablak tartalma. Képernyő nélkül (tests/home.test.js); a felület: js/home-info-ui.js.
   Szilveszter, 2026-12-28: „ha hosszan rákoppintok egy adott adatot tartalmazó valamire, akkor kiírja, hogy milyen vezeték, be van kötve, nincs bekötve, stb.”

   Semmit nem tárol és nem módosít. Bekötöttnek az az ér számít, amelyik a csövekbe megadott vezetékeken (cső.wires) végigkövethető:
     a fázis, a nulla és a föld az elosztóig, a kapcsolt fázis egy kapcsolóig, a játszószál egy másik váltóig vagy keresztig.
     A kötődobozon csak kötésen vagy egyben átmenő éren jut át (ET.boxView); más szerelvényen a kapcsain át megy tovább. Amelyik ér szerepe nincs megadva, arról nem állít semmit. */
(function (root) {
  'use strict';
  var ET = root.ET, NAME = { L: 'fázis', L1: 'fázis L1', L2: 'fázis L2', L3: 'fázis L3', N: 'nulla', PE: 'föld', K: 'kapcsolt fázis', J: 'játszószál' }, ORDER = ['L', 'L1', 'L2', 'L3', 'K', 'J', 'N', 'PE'];
  ET.coreWord = function (role) { return role ? NAME[role] : 'ismeretlen ér'; };
  function turn(f) { return f.kind === 'valto' || f.kind === 'kereszt'; }

  /* Egy szerelvény helye szavakkal; here: ha ugyanebben a szobában van, a szoba neve elmarad */
  ET.placeText = function (home, id, here) {
    var f = ET.fittingById(home, id), r = f && home.rooms.filter(function (x) { return x.id === f.room; })[0]; if (!f) return '?'; if (f.kind === 'eloszto') return 'Elosztó';
    return (f.name || ET.fittingName(f)) + (r && r.id !== here ? ', ' + ET.roomLabel(home.rooms, r) : '');
  };

  // A terv egy állapotának bejárása; R: ET.homeCircuits(p)
  ET.wireTrace = function (p, R) {
    var home = p.home, had = {}, boxes = {}; R = R || ET.homeCircuits(p);
    function cores(c) { return had[c.id] || (had[c.id] = c.wires ? ET.pipeCores(p, c, R).list : []); }
    function at(id) { return (home.pipes || []).filter(function (c) { return c.a === id || c.b === id; }); }
    // A szerelvénynél végződő erek: [{ pipe, core }]
    function endsAt(id) { return at(id).reduce(function (l, c) { return l.concat(cores(c).map(function (x) { return { pipe: c, core: x }; })); }, []); }
    function box(id) { return boxes[id] || (boxes[id] = ET.boxView(p, id, R)); }
    // Végigmegy az eren a szerelvénytől. '' ha odaér, ahová kell, különben az első akadály: { at: szerelvény, box: kötés hiányzik a dobozban }
    function follow(f, start) {
      var todo = [{ pipe: start.pipe, key: start.core.key, from: f.id }], seen = {}, stop = null, role = start.core.role, ring = start.core.circuit;
      while (todo.length) {
        var q = todo.shift(), to = q.pipe.a === q.from ? q.pipe.b : q.pipe.a, g = ET.fittingById(home, to), k = q.pipe.id + '|' + q.key, x, V, next; if (seen[k + to]) continue; seen[k + to] = true; if (!g) continue;
        if (role === 'K' ? ET.isSwitch(g) : role === 'J' ? turn(g) && g !== f : g.kind === 'eloszto') return '';
        if (g.kind === 'eloszto') { stop = stop || { at: to }; continue; }
        if (g.kind === 'doboz') {
          V = box(to); x = null; V.pipes.forEach(function (l) { l.cores.forEach(function (c) { if (c.end === k) x = c; }); }); next = !x ? [] : x.thru ? [x.thru] : x.join < 0 ? [] : V.joins.filter(function (j) { return j.i === x.join; })[0].ends.map(function (c) { return c.end; }).filter(function (e) { return e !== k; });
          if (!next.length) stop = stop || { at: to, box: true };
          next.forEach(function (e) { var i = e.indexOf('|'), c = home.pipes.filter(function (y) { return y.id === e.slice(0, i); })[0]; if (c) todo.push({ pipe: c, key: e.slice(i + 1), from: to }); }); continue;
        }
        next = endsAt(to).filter(function (y) { return y.pipe !== q.pipe && y.core.role === role && y.core.circuit === ring; }); if (!next.length) stop = stop || { at: to };
        next.forEach(function (y) { todo.push({ pipe: y.pipe, key: y.core.key, from: to }); });
      }
      return stop || { at: f.id };
    }
    /* Egy szerelvény bekötése: { ok, roles: [a hozzá érő erek szerepe], blank: hány ér szerepe nincs megadva, miss: [mi hiányzik, mondat] } */
    function state(id) {
      var f = ET.fittingById(home, id), out = { ok: false, roles: [], blank: 0, miss: [] }, ring = R.by[f.circuit], l = at(id), ends, tool = ET.FITTINGS[f.kind].tool, need;
      if (!ring) { out.miss.push('Nincs körhöz rendelve.'); return out; } if (!l.length) { out.miss.push('Nem ér hozzá cső.'); return out; }
      if (!l.some(function (c) { return c.wires; })) { out.miss.push('Cső már van hozzá, vezeték még nincs benne.'); return out; }
      ends = endsAt(id).filter(function (x) { return !x.core.circuit || x.core.circuit === ring.id; }); out.blank = ends.filter(function (x) { return !x.core.role; }).length;
      function of(r) { return ends.filter(function (x) { return x.core.role === r; }); }
      out.roles = ORDER.filter(function (r) { return of(r).length; });
      need = f.kind === 'valto' ? [['L', 'K'], ['J']] : f.kind === 'kereszt' ? [['J']] : tool === 'kapcsolo' ? [['L'], ['K']] : (tool === 'lampa' ? [['K', 'L']] : ET.is3P(ring.dev) ? [['L1'], ['L2'], ['L3']] : [['L']]).concat([['N'], ['PE']]);
      need.forEach(function (set) {
        var r = set.filter(function (x) { return of(x).length; })[0], res; if (!r) { if (!out.blank) out.miss.push(upper(the(set[0])) + ' nincs behúzva' + (tool === 'kapcsolo' && set[0] === 'K' ? ' innen a lámpához.' : ' idáig.')); return; }
        if (r === 'K' && tool === 'kapcsolo') return; // a lámpa felől derül ki, odaér-e
        res = of(r).map(function (x) { return follow(f, x); }); if (res.some(function (x) { return !x; })) return; res = res[0];
        out.miss.push(res.box ? upper(the(r)) + ' nincs megkötve: ' + ET.placeText(home, res.at) + '.' : res.at === id ? upper(the(r)) + ' nem vezet sehová.' : r === 'K' ? 'A kapcsolt fázis nem kapcsolóból jön.' : upper(the(r)) + ' megszakad itt: ' + ET.placeText(home, res.at) + '.');
      });
      if (out.blank) out.miss.push(out.blank + ' ér szerepe nincs megadva.'); out.ok = !out.miss.length; return out;
    }
    return { R: R, cores: cores, state: state };
  };
  function the(role) { return 'a ' + NAME[role]; }
  function upper(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function uniq(l) { return l.filter(function (x, i) { return l.indexOf(x) === i; }); }
  function sorted(l) { return uniq(l).sort(function (a, b) { return ORDER.indexOf(a) - ORDER.indexOf(b); }); }
  function sizes(list) { return uniq(list.map(function (x) { return ET.csText(x.cs) + (x.t ? ', ' + x.t : ''); })).join('; '); }
  function some(l, n) { return l.length > n ? l.slice(0, n).join('; ') + ' és még ' + (l.length - n) : l.join('; '); }

  /* A kis ablak tartalma, vagy null: { ring: a kör, amelyik kiemelhető, vagy null, title, sub, rows: [{ k: címke, v: szöveg, roles: [erek], ring: kör }], ok: true: be van kötve, false: nincs, null: nem kérdés, say: a bekötés egy sorban, miss: [mi hiányzik] }
     what: { ring } | { fit } | { pipe } | { pull } | { end: „cső|ér kulcsa”, fit: a doboz } */
  ET.infoOf = function (p, what, R) {
    var home = p.home, T, f, c, u, x; if (!home) return null; T = ET.wireTrace(p, R); R = T.R;
    if (what.ring) return R.by[what.ring] ? ringInfo(R.by[what.ring]) : null;
    if (what.end) { c = pipe(what.end.slice(0, what.end.indexOf('|'))); return c ? endInfo(c, what.end, what.fit) : null; }
    if (what.pull) { u = ET.pullById(home, what.pull); return u ? pullInfo(u) : null; }
    if (what.pipe) { c = pipe(what.pipe); return c ? pipeInfo(c) : null; }
    f = ET.fittingById(home, what.fit); if (!f) return null; return f.kind === 'eloszto' ? boardInfo(f) : f.kind === 'doboz' ? boxInfo(f) : fitInfo(f);

    function pipe(id) { return (home.pipes || []).filter(function (q) { return q.id === id; })[0] || null; }
    function base(o) { return Object.assign({ ring: null, title: '', sub: '', rows: [], ok: null, say: '', miss: [] }, o); }
    function type(r) { return ET.CIRCUIT_TYPES[r.dev.circuit.ctype].name; }
    function brand(r) { return r.name || type(r); }
    function given(r) { var cs = Number(r.dev.circuit.cs); return cs ? ET.csText(cs) + (home.wtype ? ', ' + home.wtype : '') : 'nincs megadva'; }
    function inPipe(q, ring) { return T.cores(q).filter(function (y) { return y.circuit === ring; }); }
    function judge(o, s) { o.ok = s.ok; o.say = s.ok ? 'Be van kötve' : 'Nincs készen a bekötése'; o.miss = s.miss; return o; }
    function ringInfo(r) {
      var o = base({ ring: r.id, title: r.no + '. ' + brand(r), sub: type(r) + (r.dev.params.In ? ' · ' + (r.dev.params.char || '') + r.dev.params.In : '') }), all = [], bad = [], n = 0;
      r.pipes.forEach(function (id) { all = all.concat(inPipe(pipe(id), r.id)); }); if (all.length) o.rows.push({ k: 'Erek', roles: sorted(all.map(function (y) { return y.role; }).filter(Boolean)) }); o.rows.push({ k: 'Vezeték', v: all.length ? sizes(all) : given(r) });
      if (!r.fits.length) { o.ok = false; o.say = 'Még nincs szerelvénye'; return o; }
      o.rows.push({ k: 'Honnan hová', v: 'Elosztó → ' + some(r.fits.map(function (id) { return ET.placeText(home, id); }), 3) });
      r.fits.forEach(function (id) { var g = ET.fittingById(home, id), s; if (g.kind === 'doboz') return; n++; s = T.state(id); if (!s.ok) bad.push(ET.placeText(home, id) + ': ' + s.miss[0].charAt(0).toLowerCase() + s.miss[0].slice(1)); });
      o.ok = n > 0 && !bad.length; o.say = o.ok ? 'Be van kötve' : !n ? 'Még csak doboz van benne' : n - bad.length + ' / ' + n + ' szerelvény van bekötve'; o.miss = bad.slice(0, 4).concat(bad.length > 4 ? ['és még ' + (bad.length - 4) + ' szerelvény'] : []); return o;
    }
    function fitInfo(g) {
      var r = R.by[g.circuit], s = T.state(g.id), l = [], o = base({ ring: r ? r.id : null, title: g.name || ET.fittingName(g), sub: roomOf(g) }); if (r) o.rows.push({ k: 'Kör', v: brand(r), ring: r.id });
      if (s.roles.length) { o.rows.push({ k: 'Erek', roles: s.roles }); (home.pipes || []).forEach(function (q) { if (q.a === g.id || q.b === g.id) l = l.concat(inPipe(q, r.id)); }); o.rows.push({ k: 'Vezeték', v: sizes(l) }); }
      l = (home.pipes || []).filter(function (q) { return q.a === g.id || q.b === g.id; }).map(function (q) { return ET.placeText(home, q.a === g.id ? q.b : q.a, g.room); }); if (l.length) o.rows.push({ k: 'Csővel ide', v: some(l, 3) }); return judge(o, s);
    }
    function roomOf(g) { var r = home.rooms.filter(function (q) { return q.id === g.room; })[0]; return r ? ET.roomLabel(home.rooms, r) : ''; }
    function pipeInfo(q) {
      var l = T.cores(q), rings = R.pipes[q.id] || [], fill = q.wires && q.size ? ET.pipeFill(q.size, q.wires) : null, loose, by = {}, o = base({ ring: rings.length === 1 ? rings[0] : null, title: q.size ? ET.sizeWord(q.size) + ' cső' : 'Cső, mérete nincs megadva', sub: ET.placeText(home, q.a) + ' → ' + ET.placeText(home, q.b) });
      l.forEach(function (y) { if (y.circuit) (by[y.circuit] = by[y.circuit] || []).push(y); }); Object.keys(by).sort(function (a, b) { return R.by[a].no - R.by[b].no; }).forEach(function (id) { o.rows.push({ k: 'Kör', v: brand(R.by[id]) + ' · ' + sizes(by[id]), ring: id, roles: sorted(by[id].map(function (y) { return y.role; }).filter(Boolean)) }); });
      if (!l.length) { rings.forEach(function (id) { o.rows.push({ k: 'Kör', v: brand(R.by[id]), ring: id }); }); o.ok = false; o.say = 'Még nincs benne vezeték'; return o; }
      loose = l.filter(function (y) { return !y.role; }).length; if (loose) o.miss.push(loose + ' ér szerepe nincs megadva.'); o.rows.push({ k: 'Összesen', v: l.length + ' ér' });
      if (fill) { o.ok = fill.state === 'elfer' ? true : fill.state === 'nem' ? false : null; o.say = { elfer: 'Elfér benne', szoros: 'Szorosan fér el', nem: 'Nem fér el benne' }[fill.state] || ''; if (fill.state === 'nem') o.miss.push(ET.fillAdvice(fill)); } return o;
    }
    function boxInfo(g) {
      var V = ET.boxView(p, g.id, R), by = {}, wait = 0, o = base({ title: g.name || ET.fittingName(g), sub: roomOf(g) }), real = V.pipes.filter(function (q) { return pipe(q.id).wires; });
      real.forEach(function (q) { q.cores.forEach(function (y) { var k = y.circuit || ''; by[k] = by[k] || { thru: 0, done: 0, wait: [] }; if (y.join >= 0) by[k].done++; else if (y.thru) by[k].thru++; else { by[k].wait.push(y.role); wait++; } }); });
      R.list.forEach(function (r) { var b = by[r.id]; if (b) o.rows.push({ k: 'Kör', v: brand(r) + ' · ' + (b.wait.length ? b.wait.length + ' ér nincs megkötve' : b.done ? 'megkötve' : 'egyben megy át'), ring: r.id }); });
      if (!real.length) { o.ok = false; o.say = V.pipes.length ? 'Még nincs benne vezeték' : 'Nem ér hozzá cső'; return o; }
      o.rows.push({ k: 'Kötés', v: V.joins.length ? V.joins.length + ' db' : 'nincs' }); V.joins.forEach(function (j) { j.issues.forEach(function (e) { if (e.level === 'error') o.miss.push(e.text); }); });
      R.list.forEach(function (r) { var b = by[r.id], known = b && sorted(b.wait.filter(Boolean)); if (known && known.length) o.miss.push(r.no + '. ' + brand(r) + ': a ' + known.map(function (k) { return NAME[k]; }).join(', a ') + ' nincs megkötve.'); });
      if (by['']) o.miss.push(by[''].wait.length + ' ér köre és szerepe nincs megadva.'); o.ok = !wait && !o.miss.length; o.say = o.ok ? 'Minden rendben, nincs bekötetlen ér' : wait ? wait + ' ér vár kötésre' : 'Hibás kötés'; return o;
    }
    function boardInfo(g) {
      var o = base({ title: ET.fittingName(g), sub: roomOf(g) }), l = R.list.filter(function (r) { return r.fits.length; }), lack = l.filter(function (r) { return !ringInfo(r).ok; }); l.forEach(function (r) { o.rows.push({ k: 'Kör', v: brand(r) + (lack.indexOf(r) < 0 ? ' · bekötve' : ' · nincs készen'), ring: r.id }); });
      if (l.length) { o.ok = !lack.length; o.say = o.ok ? 'Minden kör be van kötve' : l.length - lack.length + ' / ' + l.length + ' kör van bekötve'; } else o.say = 'Még egy körnek sincs szerelvénye'; return o;
    }
    function pullInfo(q) {
      var r = R.by[q.circuit], l = [], o = base({ ring: r ? r.id : null, title: 'Húzott vezeték', sub: ET.placeText(home, q.a) + ' → ' + ET.placeText(home, q.b) }); if (r) o.rows.push({ k: 'Kör', v: brand(r), ring: r.id });
      q.pipes.forEach(function (id) { var g = pipe(id); if (g && r) l = l.concat(inPipe(g, r.id).filter(function (y) { return !q.kinds || q.kinds.indexOf(y.role && y.role.charAt(0) === 'L' ? 'L' : y.role) >= 0; })); });
      if (l.length) o.rows.push({ k: 'Erek', roles: sorted(l.map(function (y) { return y.role; }).filter(Boolean)) }, { k: 'Vezeték', v: sizes(l) }); o.rows.push({ k: 'Útja', v: q.pipes.length + ' cső' });
      var bad = []; [q.a, q.b].forEach(function (id) { var g = ET.fittingById(home, id), s; if (!g || !ET.needsCircuit(g)) return; s = T.state(id); s.miss.forEach(function (t) { bad.push(ET.placeText(home, id) + ': ' + t.charAt(0).toLowerCase() + t.slice(1)); }); }); o.ok = !bad.length; o.say = o.ok ? 'A végei be vannak kötve' : 'A végein még hiányzik valami'; o.miss = bad; return o;
    }
    function endInfo(q, end, id) {
      var V = ET.boxView(p, id, R), y = null, r, o; V.pipes.forEach(function (l) { l.cores.forEach(function (z) { if (z.end === end) y = z; }); }); if (!y) return null; r = R.by[y.circuit];
      o = base({ ring: r ? r.id : null, title: upper(ET.coreWord(y.role)), sub: ET.placeText(home, q.a) + ' → ' + ET.placeText(home, q.b), ok: y.join >= 0 || !!y.thru, say: y.join >= 0 ? 'Meg van kötve' : y.thru ? 'Egyben megy át' : 'Nincs megkötve' }); if (r) o.rows.push({ k: 'Kör', v: brand(r), ring: r.id }); o.rows.push({ k: 'Vezeték', v: sizes([y]) }); if (!y.role) o.miss.push('A szerepe nincs megadva.'); return o;
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
