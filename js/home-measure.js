/* Lakástervező – mennyi cső és vezeték kell: szakaszonként, a kör kábelhosszához és az anyagjegyzékbe. Képernyő nélkül (tests/home.test.js).

   Szilveszter szabályai (2026-12-22, 2026-12-23): minden szakasz (elosztó → kötődoboz, kötődoboz → dugalj …) külön hossz, a saját csőméretével; egy rajzolt cső egy szakasz.
   A vezeték hossza szakaszonként a szakasz hossza × a megadott darab, keresztmetszet és fajta szerint. Ráhagyás a csőre és a vezetékre is ET.HOME_SPARE, tervenként
   átírható (p.home.spare). Kerekítés csak az anyagjegyzékben, tételenként, felfelé egész méterre. Ami nincs megadva, azt a program nem pótolja, csak jelzi. */
(function (root) {
  'use strict';
  var ET = root.ET, EPS = 1e-6;

  ET.homeSpare = function (home) { return home && typeof home.spare === 'number' ? home.spare : ET.HOME_SPARE; };
  ET.setHomeSpare = function (home, v) { if (ET.homeSpare(home) === v) return false; if (v === null || v === ET.HOME_SPARE) { if (home.spare === undefined) return false; delete home.spare; } else home.spare = v; return true; };
  // Egy hossz ráhagyással, mm
  ET.withSpare = function (home, mm) { return mm * (100 + ET.homeSpare(home)) / 100; };
  // Egy vezetéktétel fajtája: a sajátja, különben a lakásé; null: nincs megadva
  ET.wireTypeOf = function (home, w) { return w.t || home.wtype || null; };
  ET.setHomeWire = function (home, t) { if ((home.wtype || null) === (t || null)) return false; if (t) home.wtype = t; else delete home.wtype; return true; };

  /* { spare: %, rows: [{ id: a cső, raw: az ismert hossza, sure: végig ismert-e, len: ráhagyással, size, wires: [{ n, cs, t, len: az összes szál együtt, ráhagyással }] }],
       pipes: [{ size: mm vagy null, raw, len, n: hány szakasz, sure }] méret szerint, wires: [{ cs, t, raw, len, sure }] keresztmetszet és fajta szerint, raw és len: mm,
       lacks: { len, size, wires: [a csövek azonosítói, amelyeknél hiányzik] } } */
  ET.homeMeasure = function (p, lay) {
    var home = p.home, out = { spare: ET.homeSpare(home), rows: [], pipes: [], wires: [], lacks: { len: [], size: [], wires: [] } }; if (!home || !home.pipes || !home.pipes.length) return out;
    lay = lay || ET.homeLayout(home.rooms, home.links);
    function into(list, what, raw, sure) {
      var k = Object.keys(what), x = list.filter(function (q) { return k.every(function (i) { return q[i] === what[i]; }); })[0]; if (!x) list.push(x = Object.assign({ raw: 0, len: 0, n: 0, sure: true }, what));
      x.raw += raw; x.len += ET.withSpare(home, raw); x.n++; if (!sure) x.sure = false;
    }
    home.pipes.forEach(function (c) {
      var s = ET.pipeShape(home, c, lay), raw = s.len === null ? s.known : s.len, sure = s.len !== null, size = c.size || null; if (!sure) out.lacks.len.push(c.id); if (!size) out.lacks.size.push(c.id); if (!c.wires) out.lacks.wires.push(c.id);
      out.rows.push({ id: c.id, raw: raw, sure: sure, len: ET.withSpare(home, raw), size: size, wires: (c.wires || []).map(function (w) { var t = ET.wireTypeOf(home, w); into(out.wires, { cs: w.cs, t: t }, raw * w.n, sure); return { n: w.n, cs: w.cs, t: t, len: ET.withSpare(home, raw * w.n) }; }) });
      into(out.pipes, { size: size }, raw, sure);
    });
    out.pipes.sort(function (a, b) { return (a.size || 1e9) - (b.size || 1e9); }); out.wires.sort(function (a, b) { return a.cs - b.cs || String(a.t || '').localeCompare(String(b.t || '')); }); return out;
  };
  // Felfelé egész méter; a lebegőpontos maradék nem ad hozzá még egyet
  ET.wholeMetres = function (mm) { return Math.ceil(mm / 1000 - EPS); };
  function m(mm) { return (Math.round(mm / 10) / 100).toFixed(2).replace('.', ',') + ' m'; }
  // Az anyagjegyzék tételei: [{ name, qty: egész méter, detail }]
  ET.homeBom = function (p) {
    if (!p.home) return []; var M = ET.homeMeasure(p);
    function item(name, x, more) { return { name: name, qty: ET.wholeMetres(x.len), detail: (x.sure ? '' : 'legalább ennyi, mert van ismeretlen hosszú cső; ') + more + m(x.raw) + ' + ' + String(M.spare).replace('.', ',') + '% ráhagyás' }; }
    return M.pipes.map(function (x) { return item('Gégecső' + (x.size ? ' ' + x.size + ' mm' : ', méret nélkül'), x, x.n + ' szakasz, '); }).concat(M.wires.map(function (x) { return item('Vezeték ' + (x.t ? x.t + ' ' : '') + ET.csText(x.cs), x, ''); })).filter(function (x) { return x.qty > 0; });
  };

  // ---- A kör kábelhossza ----
  /* Az elosztótól a kör legtávolabbi szerelvényéig, ráhagyással, méterben, két tizedesre; null, ha a rajzból még nem számolható (nincs szerelvénye, valamelyik nem ér el
     az elosztóig, vagy ismeretlen hosszú cső van az úton). R: az ET.homeCircuits eredménye */
  ET.circuitRun = function (p, id, R) { var c = p.home && R.by[id]; return !c || c.run === null ? null : Math.round(ET.withSpare(p.home, c.run) / 10) / 100; };
  /* Minden módosítás után: az üres és a korábban is a rajzból vett hossz (circuit.lengthFrom === 'rajz') a rajzé lesz; a kézzel beírthoz nem nyúl */
  ET.keepCircuitLengths = function (p, R) {
    var list = ET.homeRings(p).filter(function (c) { return c.dev.circuit.lengthFrom === 'rajz' || !Number(c.dev.circuit.length); }), n = 0; if (!list.length || !p.home && !list.some(function (c) { return c.dev.circuit.lengthFrom; })) return 0;
    if (p.home) R = R || ET.homeCircuits(p);
    list.forEach(function (c) { var q = c.dev.circuit, v = p.home ? ET.circuitRun(p, c.dev.id, R) : null; if (v === null) { if (q.lengthFrom) { delete q.lengthFrom; q.length = 0; n++; } return; } if (q.length !== v || !q.lengthFrom) n++; q.length = v; q.lengthFrom = 'rajz'; });
    return n;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
