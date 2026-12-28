/* Lakástervező – a lakás anyagjegyzéke: szerelvények, szerelvénydobozok, cső, és a vezeték szerep szerint. Képernyő nélkül (tests/home.test.js); az ET.bom veszi át (js/core.js).

   Szerelvények: a rajzon lévő darab. A dugaljnál a mechanika számít: a hármas dugalj 3 db. Az elosztók nincsenek köztük, azok a szekrény és a kis elosztó tételei.
   Szerelvénydoboz és keret: csak ha a felhasználó megadta (p.board.box, js/board-wire.js). 'kulon': ahányas a dugalj, annyi doboz, kapcsolónként egy; 'csoport': dugaljanként egy, a többesnél közös doboz.
     Keret mindkét esetben helyenként egy, ahányas a dugalj. Lámpának, gépkiállásnak nincs doboza. Válasz nélkül nem kerül be, a hiány látszik (ET.homeBomNotes).

   Vezeték szerepe (ET.homeRoles): csak ami a meglévő adatból következik: a kézzel húzott és a megnevezett erek (cső.pulled, cső.cores), a körök és a kapcsoló–lámpa párok (ET.ringCores, TERV.md K5).
     Ha a csőben több szál van, mint amennyi kell, a többlet szerep nélkül marad; ha kevesebb, egyiknek a szerepe sem tudható. A váltókapcsoló közös szála fázis vagy kapcsolt: szerep nélküli, külön jelezve.
     A szerepek hosszának összege keresztmetszetenként és fajtánként mindig az ET.homeMeasure hossza.

   Ráhagyás: a százalékos (ET.homeSpare) a csőre és a vezetékre; a darabonkénti (p.board.spareJoint, spareBox, spareBoard) csak a vezetékre, minden szálvéghez egyszer:
     kötődoboz: minden ott elvágott szál vége; ami egyben megy át (az ET.boxView szerint thru), annak ott nincs vége;
     szerelvénydoboz: a dugaljnál és a kapcsolónál végződő szál; más kör ott átmenő szála nem számít;
     elosztó: a szekrényben és a kis elosztóban végződő szál. Lámpánál és gépkiállásnál nincs ilyen ráhagyás, mert nem kérdeztük.
     A kör feszültségeséshez használt hossza (ET.circuitRun) ettől nem változik.
   Kerekítés tételenként egyszer, a végén, felfelé egész méterre. */
(function (root) {
  'use strict';
  var ET = root.ET, ROLES = ['L', 'N', 'PE', 'K', 'J', '']; // a tételek sorrendje; '': szerep nélkül
  var NAMES = { L: 'fázis', N: 'nulla (kék)', PE: 'védőföld (zöld-sárga)', K: 'kapcsolt', J: 'váltószál', '': 'szerep nélkül' }, SPARE = { joint: 'spareJoint', box: 'spareBox', board: 'spareBoard' };

  function plug(f) { return f.kind === 'dugalj'; }
  function gangs(f) { return plug(f) && f.count > 1 ? f.count : 1; }
  function pct(v) { return String(v).replace('.', ','); }
  function m(mm) { return (Math.round(mm / 10) / 100).toFixed(2).replace('.', ',') + ' m'; }

  // ---- Az erek szerepe ----
  // Egy kör erei a csőben, ahogy a kör és a kapcsolás kiadja; null: ennek az érnek a szerepe nem tudható, '?': váltókapcsoló közös szála
  // alone: a kör erei úgy, mintha egyedül menne a csőben; a lámpánál, kapcsolónál kötött csőben az ET.ringCores több körnél nem mond semmit
  function needOf(p, c, R, id, alone) {
    var dev = R.by[id].dev, own, up, down, f, only; if (ET.is3P(dev)) return ['L1', 'L2', 'L3', 'N', 'PE'];
    if (alone && R.pipes[c.id].length > 1) { only = Object.assign({}, R, { pipes: Object.assign({}, R.pipes) }); only.pipes[c.id] = [id]; }
    own = ET.ringCores(p, c, only || R, id); if (own) return own.map(function (r) { return r || '?'; });
    function mine(x) { return x && ET.pairable(x) && x.circuit === id ? x : null; }
    up = R.ups[c.id]; f = ET.fittingById(p.home, up === c.a ? c.b : c.a); up = mine(ET.fittingById(p.home, up)); down = mine(f);
    if (down && ET.isSwitch(down)) return down.kind === 'valto' || down.kind === 'kereszt' ? [null, null, null] : ['L', null, null]; // a kapcsolóhoz a fázis biztosan megy
    return down || up && ET.isSwitch(up) && f.kind === 'doboz' ? [null, 'N', 'PE'] : ['L', 'N', 'PE'];
  }
  /* Egy cső megadott vezetékeinek erei: [{ key: mint az ET.pipeCores-nál, cs, t, circuit, role: az ET.CORE_ROLES egyike vagy null, turn: váltókapcsoló közös szála }]; vezeték nélküli csőnél üres.
     Pontosan annyi, ahány szál meg van adva. R: az ET.homeCircuits eredménye */
  ET.pipeRoles = function (p, c, R) {
    if (!c.wires) return []; var own = c.cores || {}, hand = c.pulled || {}, list = ET.pipeCores(p, c, R).list.map(function (x) { return { key: x.key, cs: x.cs, t: x.t, circuit: x.circuit, role: own[x.key] || hand[x.key] && ET.pulledCore(x.key).role || null, sure: !!(own[x.key] || hand[x.key]), turn: false }; });
    function wanted(w, alone) {
      var need = []; (R.pipes[c.id] || []).forEach(function (id) { if (Number(R.by[id].dev.circuit.cs) === w.cs) needOf(p, c, R, id, alone).forEach(function (r) { need.push({ role: r, circuit: id }); }); });
      // amit a felhasználó húzott vagy megnevezett, azt a körből már nem kell keresni
      list.forEach(function (x) { if (x.cs !== w.cs || !x.sure) return; var i = -1; need.some(function (q, k) { var hit = q.role === x.role && (!x.circuit || q.circuit === x.circuit); if (hit) i = k; return hit; }); if (i >= 0) need.splice(i, 1); }); return need;
    }
    c.wires.forEach(function (w) {
      var free = list.filter(function (x) { return x.cs === w.cs && !x.sure; }), need = wanted(w, true); if (need.length > free.length) need = wanted(w, false); if (need.length > free.length) return;
      need.forEach(function (q) { // előbb az az ér, amelyiknek a kulcsa is ezt mondja
        var x = free.filter(function (y) { return !y.done && y.key === q.circuit + '.' + q.role; })[0] || free.filter(function (y) { return !y.done && y.circuit === q.circuit; })[0] || free.filter(function (y) { return !y.done; })[0];
        x.done = true; x.circuit = q.circuit; if (q.role === '?') x.turn = true; else x.role = q.role;
      });
    });
    return list;
  };

  function group(role) { return !role ? '' : /^L/.test(role) ? 'L' : role; }
  /* { spare: %, rows: [{ cs, t, role: 'L' | 'N' | 'PE' | 'K' | 'J' | '', raw: a szálak hossza, len: ráhagyással, ends: { joint, box, board: hány szálvég kap darabonkénti ráhagyást }, extra: ezek összege,
       turn: ebből váltókapcsoló közös szála, mind mm; sure: minden cső hossza ismert }] } keresztmetszet, fajta és szerep szerint. M, R: ha már megvan */
  ET.homeRoles = function (p, M, R) {
    var home = p.home, out = { spare: ET.homeSpare(home), rows: [] }, b = p.board || {}, raws = {}, thru = {}; if (!home || !home.pipes || !home.pipes.length) return out;
    M = M || ET.homeMeasure(p); R = R || ET.homeCircuits(p); M.rows.forEach(function (r) { raws[r.id] = r; });
    if (b.spareJoint) ET.fittings(home).forEach(function (f) { if (f.kind === 'doboz') ET.boxView(p, f.id, R).pipes.forEach(function (q) { q.cores.forEach(function (x) { if (x.thru) thru[f.id + '|' + x.end] = true; }); }); });
    // Hol végződik a szál: melyik darabonkénti ráhagyás jár neki
    function endAt(c, x, id) {
      var f = ET.fittingById(home, id); if (!f) return null; if (ET.isBoard(f)) return 'board'; if (f.kind === 'doboz') return x.role && thru[id + '|' + c.id + '|' + x.key] ? null : 'joint';
      return (plug(f) || ET.isSwitch(f)) && !(x.circuit && f.circuit && x.circuit !== f.circuit) ? 'box' : null;
    }
    home.pipes.forEach(function (c) {
      ET.pipeRoles(p, c, R).forEach(function (x) {
        var r = group(x.role), q = out.rows.filter(function (y) { return y.cs === x.cs && y.t === x.t && y.role === r; })[0], row = raws[c.id]; if (!q) out.rows.push(q = { cs: x.cs, t: x.t, role: r, raw: 0, len: 0, ends: { joint: 0, box: 0, board: 0 }, extra: 0, turn: 0, sure: true });
        q.raw += row.raw; if (x.turn) q.turn += row.raw; if (!row.sure) q.sure = false; [c.a, c.b].forEach(function (id) { var e = endAt(c, x, id), v = e && b[SPARE[e]]; if (v) { q.ends[e]++; q.extra += v; } });
      });
    });
    out.rows.forEach(function (q) { q.len = ET.withSpare(home, q.raw) + q.extra; });
    out.rows.sort(function (x, y) { return x.cs - y.cs || String(x.t || '').localeCompare(String(y.t || '')) || ROLES.indexOf(x.role) - ROLES.indexOf(y.role); }); return out;
  };

  // ---- Tételek ----
  function sizes(list) { // „12 egyes, 3 kettes”
    var WORD = ['', 'egyes', 'kettes', 'hármas', 'négyes', 'ötös'], n = {}; list.forEach(function (f) { n[gangs(f)] = (n[gangs(f)] || 0) + 1; }); return Object.keys(n).map(function (k) { return n[k] + ' ' + WORD[k]; }).join(', ');
  }
  /* A lakás tételei: [{ name, qty, unit, detail, general: a tétel közös neve; annak az ára a tartalék }]; darab, cső és vezeték egész méterben */
  ET.homeBom = function (p) {
    if (!p.home) return []; var M = ET.homeMeasure(p), W = ET.homeRoles(p, M), all = ET.fittings(p.home), b = p.board || {}, deep = { mely: ', mély', normal: ', normál' }[b.depth] || '', out = [], mounts = all.filter(function (f) { return plug(f) || ET.isSwitch(f); });
    function put(name, qty, detail) { if (!qty) return; var x = out.filter(function (y) { return y.name === name; })[0]; if (x) x.qty += qty; else out.push({ name: name, qty: qty, unit: 'db', detail: detail || '' }); }
    var plugs = all.filter(plug); put('Dugalj', plugs.reduce(function (s, f) { return s + gangs(f); }, 0), plugs.some(function (f) { return gangs(f) > 1; }) ? plugs.length + ' helyen: ' + sizes(plugs) : '');
    Object.keys(ET.FITTINGS).forEach(function (k) {
      if (k === 'dugalj' || ET.isBoard({ kind: k })) return;
      all.forEach(function (f) { if (f.kind === k) put(k === 'lampa' ? ET.fittingName(f) + 'hely' : k === 'egyeb' ? 'Egyéb' + (f.name ? ': ' + String(f.name).slice(0, 100) : '') : ET.FITTINGS[k].name + (ET.FITTINGS[k].gep ? ' (kiállás)' : ''), 1); });
    });
    if (b.box) {
      mounts.forEach(function (f) { var g = gangs(f); if (b.box === 'kulon' || g === 1) put('Szerelvénydoboz' + deep, g); }); // a közös doboz más termék, külön tétel
      [2, 3, 4, 5].forEach(function (g) { if (b.box === 'csoport') put('Szerelvénydoboz, ' + g + '-' + ET.countEnd(g) + ' közös' + deep, mounts.filter(function (f) { return gangs(f) === g; }).length); });
      [1, 2, 3, 4, 5].forEach(function (g) { put('Keret, ' + g + '-' + ET.countEnd(g), mounts.filter(function (f) { return gangs(f) === g; }).length); });
    }
    function metre(name, x, more, general) {
      var q = ET.wholeMetres(x.len), e = x.ends, at = e ? [e.joint && e.joint + ' kötődobozban', e.box && e.box + ' szerelvénydobozban', e.board && e.board + ' elosztóban'].filter(Boolean).join(', ') : ''; if (q > 0) out.push({ name: name, qty: q, unit: 'm', general: general,
        detail: (x.sure ? '' : 'legalább ennyi, mert van ismeretlen hosszú cső; ') + more + m(x.raw) + ' + ' + pct(M.spare) + '% ráhagyás' + (x.extra ? ' + ' + m(x.extra) + ' ráhagyás a szálvégeken (' + at + ')' : '') + (x.turn ? '; ebből ' + m(x.turn) + ' váltókapcsoló közös szála: fázis vagy kapcsolt' : '') });
    }
    M.pipes.forEach(function (x) { metre('Gégecső' + (x.size ? ' ' + x.size + ' mm' : ', méret nélkül'), x, x.n + ' szakasz, '); });
    W.rows.forEach(function (x) { var base = 'Vezeték ' + (x.t ? x.t + ' ' : '') + ET.csText(x.cs); metre(base + ', ' + NAMES[x.role], x, '', base); }); return out;
  };

  /* Ami a lakás anyagjegyzékéből hiányzik (lacks), és ami csak tájékoztató, mert nincs hozzá hossz vagy külön tétel (info): { lacks: [mondat], info: [mondat] } */
  ET.homeBomNotes = function (p) {
    var out = { lacks: [], info: [] }, L, S, b = p.board || {}, n = {}; if (!ET.fittings(p.home).length) return out; L = ET.homeMeasure(p).lacks;
    function pipes(l, text) { if (l.length) out.lacks.push(l.length + ' csőnél ' + text); }
    pipes(L.len, 'nem számolható a teljes hossz, csak az ismert része van benne.'); pipes(L.size, 'nincs megadva a méret.'); pipes(L.wires, 'nincs megadva vezeték, az hiányzik a jegyzékből.');
    S = ET.spareWires(p); if (S.all.length) out.lacks.push(S.all.length + ' csőben maradék vezeték van: a körök változása óta több, mint amennyi kell, és a többlet is benne van a jegyzékben. ' + (S.own.length ? 'Kivehető a Lakás lapon: a tervezés 3. lépése.' : 'A cső lapján állítható.'));
    if (ET.fittings(p.home).some(function (f) { return plug(f) || ET.isSwitch(f); }) && !(b.box && b.depth)) out.lacks.push((b.box ? 'A szerelvénydoboz mélysége nincs megadva.' : 'Szerelvénydoboz és keret: nincs megadva, hogyan számoljam, ezért nincsenek a jegyzékben.') + ' Pótolható a Lakás lapon: a tervezés 4. lépése, szakmai kérdések.');
    // A szekrény belső vezetékei: mért út nincs, ezért csak darab; a kábelerek a körök kábeléhez tartoznak
    (p.wires || []).forEach(function (w) { if (ET.isCoreWire(w)) return; var a = ET.pointAt(p, w.a) || {}, z = ET.pointAt(p, w.b) || {}, v = a.wire && a.wire !== 'L' ? a.wire : z.wire || a.wire, k = (w.cs || 0) + '|' + group(v); n[k] = (n[k] || 0) + 1; });
    Object.keys(n).sort(function (x, y) { return parseFloat(x) - parseFloat(y) || ROLES.indexOf(x.split('|')[1]) - ROLES.indexOf(y.split('|')[1]); }).forEach(function (k) { var q = k.split('|'); out.info.push('Szekrényen belüli vezeték, ' + (Number(q[0]) ? ET.csText(Number(q[0])) : 'keresztmetszet nincs megadva') + ', ' + (q[1] === 'PEN' ? 'PEN' : NAMES[q[1]] || q[1]) + ': ' + n[k] + ' db'); });
    L = ET.ownBars(p); if (L.length) out.info.push('A szekrény saját ' + L.map(function (x) { return ET.BUSBARS[x.kind].bom; }).join(' és ') + ' kapcsa a szekrény része, ezért nem külön tétel.');
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
