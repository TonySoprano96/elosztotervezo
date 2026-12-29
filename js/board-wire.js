/* A szekrény belső bekötésének javaslata, képernyő nélkül (tests/home.test.js). Szilveszter döntése (2026-12-28): az elfogadott szekrény vezetékeit is a program készíti el, javaslatként;
   a szakmai ellenőrzés az övé. Vezeték kizárólag az ET.connect szabályain át kerül a tervbe, amit az elutasít, az kimarad, és az oka a listába kerül.

   A bekötés útja az ő szabályai szerint (TERV-bekotes.md):
     betáp → kapcsok → levezető teteje → főkapcsoló (ha van) → FI-k és kombik teteje; FI alja → kismegszakító alja, ahol lehet, villás sínnel. A levezető mindig az első a kapcsok után (Szilveszter, 2026-12-28).
     Több levezető külön kör, a program nem köti össze őket egymással (Szilveszter, 2026-12-29): csak az elsőt köti be, a többi betápját a felhasználó adja meg, addig a hiányok közt látszik.
     A kapcsokról PE és N a levezetőre, az N a kapocsról a főkapcsoló N pólusán át (ha van) az FI-k tetejére.
     PEN betápnál a szétválasztás a kapcsoknál van: PEN → PE-kapocs → N-kapocs.
     A körök kábelének PE ere a közös PE-sínre megy (a PE-kapocsról), az N ere FI-nként külön nullasínre, amely annak az FI-nek az alsó N pontjáról kap. Két FI nullája nem érhet össze (ET.neutralMix).
     FI nélkülinek kijelölt ('none') kör a főkapcsolóról, a levezetőről vagy a kapcsokról kap fázist, onnan az N-t is. Eldöntetlen FI-jű kört nem köt be, FI nélkül magától soha.
   Villás sín (Szilveszter, 2026-12-28; pontosítva 2026-12-29): a kismegszakítókat alul villás elosztósín köti össze, az FI alá a sín nem megy be, a nullájához nem ér. Az FI kimenő fáziskapcsairól vezeték megy
     az első kismegszakítókhoz: egy fázisnál egy, háromnál L1 az elsőhöz, L2 a másodikhoz, L3 a harmadikhoz. Három fázisnál a sín mintája ad fázist a még bekötetlen
     köröknek (ET.barPhases), de csak annak, amelyikét a program adta; a kézzel beállított és a már bekötött kör fázisa marad, ott a villa kimarad, és vezeték megy. Egy sín csak egymás melletti, ugyanahhoz az FI-hez tartozó készülékeket fog át, egy sorban. A sínek helyét úgy választja, hogy a legkevesebb vezeték
     maradjon; a sínre sávonként egy vezeték megy, a sín első kismegszakítójához, és ami nem fér sínre, oda is vezeték.
     A korábban az FI alá is beérő sínt (amíg a program jele rajta van) az elosztó újabb elkészítése állítja át.
     Ha egy FI körei nem férnek egy sorba, a következő sor sínje az FI-ről kap fázist: egy fázisnál 1, háromnál legfeljebb 3 vezetékkel, és a minta ott folytatódik, ahol az előző sorban abbamaradt.
     Ha ez a vezeték a sín ugyanazon sávján több kismegszakítót táplál, több kör áramát viszi, ezért a „Betáptól az FI-kig, sínek betápja” keresztmetszetet kapja, nem az FI-től a kismegszakítókigot.
   Ami már be van kötve (kézzel, sínnel, villás sínnel), ahhoz nem nyúl, csak a hiányzót köti hozzá.

   Amit a program készített, azon by: 'terv' van: a vezetéken (p.wires), a gyűjtősínen (p.busbars), a villás sínen (p.bars) és az új FI-n, levezetőn, főkapcsolón. A mentést túléli; a kézzel húzott vezetéken nincs,
   és ha a felhasználó egy vezetéket levesz és újraköt, vagy egy villás sínt átállít, az már az övé.

   p.board: a kérdésekre adott válaszokból az, amivel a terv anyagjegyzéke számol: { box: 'kulon' | 'csoport', depth: 'normal' | 'mely', spareJoint, spareBox, spareBoard: mm }.
   Ami nincs megadva, az hiányzik belőle; ha semmi, a mező sincs. A vezetékek keresztmetszete a vezetéken van (cs).

   p.boardFrom: az elfogadáskori pillanatkép, ebből derül ki, mi változott azóta a rajzon, és mit írt át a felhasználó (js/board-diff.js). Csak lakásos tervnél, az első elfogadáskor készül:
     { rings: [{ id: a kör kismegszakítója, fits: [a kiállásai azonosítói], want: milyen körtípus adódott a kiállásokból ('tuzhely|3F|P'; 3F: háromfázisú, P: a teljesítményhez méretezett),
                 char, In, poles, cs, cable, power, phase, rcd: a készülék elfogadáskori adatai (rcd: az FI azonosítója, 'none' = szándékosan FI nélkül, null = nem dőlt el),
                 own: true, ha már az elfogadáskor is más volt, mint ami a kiállásokból adódik }] }
     A kis elosztó körei nincsenek benne. A tétel az elfogadott változásokkal együtt frissül. */
(function (root) {
  'use strict';
  var ET = root.ET, clone = ET.util.clone, PH = ['L1', 'L2', 'L3'];

  // ---- Válaszok ----
  function one(v, list) { return list.indexOf(v) >= 0 ? v : null; }
  function cm(v) { return typeof v === 'number' && v >= 0 && v % 1 === 0 && v < 1000 ? v : null; }
  ET.mainSwitchIn = function () { return ET.TYPES.fokapcsolo.fields.filter(function (f) { return f.key === 'In'; })[0].options; };
  /* A Beállítások szabályaiból a kérdések válaszai, a hibás érték null. done: a kérdések sorrendjében, melyik van teljesen megválaszolva */
  ET.boardAnswers = function (rules) {
    var a = { cs: { main: one(rules.wireMain, ET.CS), spd: one(rules.wireSpd, ET.CS), mcb: one(rules.wireMcb, ET.CS) }, sw: one(rules.mainSwitch, ['igen', 'nem']), swIn: one(rules.mainIn, ET.mainSwitchIn()),
      box: one(rules.boxMode, ['kulon', 'csoport']), depth: one(rules.boxDepth, ['normal', 'mely']), spareJoint: cm(rules.spareJoint), spareBox: cm(rules.spareBox), spareBoard: cm(rules.spareBoard) };
    a.done = [!!(a.cs.main && a.cs.spd && a.cs.mcb), ET.fiKnown(rules), a.sw === 'nem' || a.sw === 'igen' && !!a.swIn, !!(a.box && a.depth), a.spareJoint !== null && a.spareBox !== null && a.spareBoard !== null]; return a;
  };
  // Az anyagjegyzékhez kellő válaszok a tervbe
  ET.keepAnswers = function (p, a) {
    var b = {}; ['box', 'depth'].forEach(function (k) { if (a[k]) b[k] = a[k]; }); ['spareJoint', 'spareBox', 'spareBoard'].forEach(function (k) { if (a[k] !== null && a[k] !== undefined) b[k] = a[k] * 10; });
    if (Object.keys(b).length) p.board = b; else delete p.board;
  };
  // Megnyitáskor: a hibás adat kimarad
  ET.fixBoard = function (p) {
    if (p.board === undefined) return; var b = p.board && typeof p.board === 'object' ? p.board : {}; function mm(v) { return cm(v / 10); }
    ET.keepAnswers(p, { box: one(b.box, ['kulon', 'csoport']), depth: one(b.depth, ['normal', 'mely']), spareJoint: mm(b.spareJoint), spareBox: mm(b.spareBox), spareBoard: mm(b.spareBoard) });
  };

  // ---- Ki kivel van összekötve ----
  /* A pontok szomszédai a vezetékeken, a villás síneken és a készülékek pólusain át. Kulcs: 'készülék|pont', gyűjtősínnél csak 'sín|'. all: az FI-k és kombik pólusain is átmegy; enélkül a nulla útja az FI-ig tart */
  function graph(p, all) {
    var next = {}, bus = {}; (p.busbars || []).forEach(function (b) { bus[b.id] = true; });
    function key(e) { return e.dev + '|' + (bus[e.dev] ? '' : e.pt); }
    function tie(a, b) { (next[a] = next[a] || []).push(b); (next[b] = next[b] || []).push(a); }
    (p.wires || []).forEach(function (w) { tie(key(w.a), key(w.b)); });
    ET.barMap(p).forEach(function (b, i) { b.tines.forEach(function (t) { if (t.state === 'on') tie('villa' + i + '|' + t.lane, t.dev + '|' + t.pt); }); });
    ET.allDevices(p).forEach(function (d) { var s = ET.pointSpec(d.type); if (!s.poles || !all && ET.typeOf(d).rcd) return; ET.pointsOf(p, d).forEach(function (x) { if (x.side === 'top') tie(d.id + '|' + x.id, d.id + '|b' + x.id.slice(1)); }); });
    return { key: key, from: function (start) { var seen = {}, list = start.map(key), i; list.forEach(function (k) { seen[k] = true; }); for (i = 0; i < list.length; i++) (next[list[i]] || []).forEach(function (k) { if (!seen[k]) { seen[k] = true; list.push(k); } }); return seen; } };
  }
  function mains(p) { return ET.pointsOf(p, 'main').map(function (x) { return { dev: 'main', pt: x.id }; }); }
  function rcds(p) { return ET.allDevices(p).filter(function (d) { return ET.typeOf(d).rcd; }); }
  // Melyik védelem utáni nullához tartozik a pont: ['main' és az FI-k, kombik azonosítói]; egynél több: összeérnek
  function zones(p, e, g) {
    var seen = (g || graph(p)).from([e]), out = rcds(p).filter(function (d) { return seen[d.id + '|bN']; }).map(function (d) { return d.id; }); if (mains(p).some(function (m) { return seen['main|' + m.pt]; })) out.unshift('main'); return out;
  }
  function neutral(p, d) { return ET.coresOf(p, d).concat(ET.pointsOf(p, d).filter(function (x) { return x.id === 'bN'; })).filter(function (x) { return x.wire === 'N'; })[0] || null; } // a kör nullájának helye: a kábel N ere, vagy a kismegszakító alsó N pontja
  /* A nullák ellenőrzése; az ET.connect ezt nem nézi. Hiba, ha két FI (kombi) kimenő nullája, vagy az egyiké a közös nullával összeér, és ha egy kör nullája nem ahhoz az FI-hez megy, amelyik a fázisát adja.
     [{ ids: az érintett készülékek, text }]; üres: rendben */
  ET.neutralMix = function (p) {
    var g = graph(p), out = [], said = {}; function name(id) { return id === 'main' ? 'a közös nulla' : ET.devName(p, ET.find(p, id).dev); }
    rcds(p).forEach(function (d) { var z = zones(p, { dev: d.id, pt: 'bN' }, g), k = z.join('|'); if (z.length > 1 && !said[k]) { said[k] = true; out.push({ ids: z.filter(function (x) { return x !== 'main'; }), text: 'Összeér két külön nulla: ' + z.map(name).join(' és ') + '.' }); } });
    ET.circuits(p).forEach(function (c) {
      var n = c.dev.type !== 'kombi' && ET.feedOf(p, c.dev) && neutral(p, c.dev), z = n ? zones(p, { dev: c.dev.id, pt: n.id }, g) : [], f = ET.rcdOf(p, c.dev), at = f ? f.id : 'main';
      if (z.length && z.indexOf(at) < 0) out.push({ ids: [c.dev.id], text: ET.devName(p, c.dev) + ': a nullája máshová megy (' + z.map(name).join(', ') + '), mint ahonnan a fázisa jön (' + (f ? name(at) : 'FI nélkül') + ').' });
    });
    return out;
  };

  // ---- Villás sín az FI és a kismegszakítói között ----
  var KINDS = { '1F': ['1P', '2P'], '3F': ['3P', '3P+N', '2P', '1P'] };
  // Melyik sáv melyik vezetőt viheti: a sávok összes kiosztása, mind más vezetővel; az N jelű sáv kötött, a többin N csak a 2P sínnél lehet
  function layouts(kind, phases) {
    var out = [[]]; ET.BARS[kind].lanes.forEach(function (name) {
      var may = name === 'N' ? ['N'] : kind === '2P' ? phases.concat('N') : phases, next = []; out.forEach(function (l) { may.forEach(function (w) { if (l.indexOf(w) < 0) next.push(l.concat(w)); }); }); out = next;
    });
    return out;
  }
  /* Egy sor sínjei. at: modulhelyenként null (oda nem érhet sín) vagy { w: a pont vezetője, null, ha ott a villa kimarad }.
     Egy sávon k összekötött pont k – 1 vezetéket vált ki. Sorrend: a legtöbb kiváltott vezeték, a legkevesebb sín, a legtöbb kismegszakító a sínen, a sávok felirata szerinti kiosztás.
     [{ kind, pos, len, first, off }] */
  function barsFor(at, supply) {
    var M = at.length, best = [], phases = supply === '3F' ? PH : ['L1'], kinds = KINDS[supply].map(function (k) { return { kind: k, n: ET.BARS[k].lanes.length, lay: layouts(k, phases) }; }), i; best[M] = { v: 0, bars: [] };
    function tryAt(from, k, no, lay, first) {
      var count = {}, off = [], v = 0, m, a; for (m = from; m < M && at[m] && m - from < ET.BAR_LENGTH; m++) {
        a = at[m]; if (!a.w || lay[(first + m - from) % k.n] !== a.w) { off.push(m - from); if (m === from) return; continue; }
        if (count[a.w]) v += 1e6; count[a.w] = true; v += 1e3; if (v < 1e6) continue;
        var odd = lay.filter(function (w, j) { return w !== ET.BARS[k.kind].lanes[j] && !(w === 'L1' && phases.length < 2); }).length, sum = v - 5e4 - no * 5 - odd + best[m + 1].v;
        if (sum > best[from].v) best[from] = { v: sum, bars: [{ kind: k.kind, pos: from, len: m - from + 1, first: first, off: off.slice() }].concat(best[m + 1].bars) };
      }
    }
    for (i = M - 1; i >= 0; i--) {
      best[i] = best[i + 1]; if (at[i] && at[i].w) kinds.forEach(function (k, no) { k.lay.forEach(function (lay) { for (var f = 0; f < (k.kind === '3P+N' ? k.n : 1); f++) tryAt(i, k, no, lay, f); }); });
    }
    return best[0].bars;
  }
  /* A kör fázisát a program adta-e, és ezért a sínhez igazítható-e. Kézinek számít, amit a felhasználó állított (circuit.phaseOwn), és az is, amiről nem tudni: a régi terv jel nélküli fázisa,
     és a szekrénybe kézzel felvett kismegszakító, amelyiknek nincs kiállása a rajzon */
  ET.phaseLoose = function (p, d) { var c = d.circuit; return p.meta.supply === '3F' && !!c && !ET.is3P(d) && c.phaseBy === 'terv' && !c.phaseOwn && !!p.home && ET.fittings(p.home).some(function (f) { return f.circuit === d.id; }); };
  /* Három fázisnál a háromfázisú sín mintája szerinti fázisok; nem módosít. Az FI első köre L1, ha a kézzel adott fázisok engedik. groups: [{ f: négypólusú FI, l: a hozzá tartozó körök (ET.circuits), sorrendben }], loose(készülék): átírható-e a fázisa.
     Soronként és FI-nként minden összefüggő szakaszra egy minta: 3P (L1 L2 L3 …) vagy 3P+N (L1 L2 L3 N …). Sorrend: a legkevesebb vezeték (a sín betápja és a sínről lemaradó köröké), a legkevesebb kör marad le a sínről,
     a minta L1-gyel indul, a következő sorban az előző sor végétől folytatódik, a legegyenletesebb terhelés, végül 3P a 3P+N előtt, L1-től. { készülék: fázis } */
  ET.barPhases = function (p, groups, loose) {
    var out = {}, runs = [], load = [0, 0, 0], taken = {}, turn, changed; (p.bars || []).forEach(function (b) { if (b.side === 'bottom') for (var k = b.pos; k < b.pos + b.len; k++) taken[b.row + '|' + k] = true; });
    ET.circuits(p).forEach(function (c) { out[c.dev.id] = c.dev.circuit.phase; });
    groups.forEach(function (g) {
      var is = {}, rows = {}, prev = null; g.l.forEach(function (c) { is[c.dev.id] = true; rows[c.r] = true; });
      Object.keys(rows).map(Number).sort(function (a, b) { return a - b; }).forEach(function (r) {
        var run = null, end = -1; ET.rowLayout(p, r).forEach(function (x) {
          var free = !x.line && is[x.dev.id], k; for (k = x.col; k < x.col + x.m; k++) if (taken[r + '|' + k]) free = false; if (!free) { run = null; return; }
          if (!run || end !== x.col) runs.push(prev = run = { from: x.col, list: [], prev: prev }); end = x.col + x.m; run.list.push({ d: x.dev, at: x.col, three: ET.is3P(x.dev), loose: loose(x.dev), I: ET.currentOf(x.dev) });
        });
      });
    });
    runs = runs.filter(function (r) { return r.list.some(function (x) { return x.loose; }); }); var open = {}; runs.forEach(function (r) { r.list.forEach(function (x) { if (x.loose) open[x.d.id] = true; }); });
    function add(ph, I) { var i = PH.indexOf(ph); if (i >= 0) load[i] += I; else [0, 1, 2].forEach(function (k) { load[k] += I; }); }
    ET.circuits(p).forEach(function (c) { if (!open[c.dev.id]) add(ET.is3P(c.dev) ? '3F' : out[c.dev.id], ET.currentOf(c.dev)); });
    // A szakasz legjobb mintája; n: a sávok száma, s: a from helyén melyik sáv áll
    function pick(run) {
      var best = null, prev = run.prev, last = prev && prev.list[prev.list.length - 1], follow = !last ? 'L1' : last.three ? 'L1' : PH[(PH.indexOf(out[last.d.id]) + 1) % 3];
      [3, 4].forEach(function (n) {
        for (var s = 0; s < n; s++) {
          var ph = {}, sum = load.slice(), off = 0, lanes = {}, cost;
          run.list.forEach(function (x) {
            var i = lane(x.at), ok = x.three ? i === 0 : i < 3 && (x.loose || out[x.d.id] === PH[i]); if (x.loose) { ph[x.d.id] = ok ? PH[i] : out[x.d.id]; sum[PH.indexOf(ph[x.d.id])] += x.I; }
            if (!ok) { off += x.three ? 3 : 1; return; } (x.three ? [0, 1, 2] : [i]).forEach(function (k) { lanes[k] = true; });
          });
          cost = [off + Object.keys(lanes).length, off, PH[lane(run.list[0].at)] !== follow ? 1 : 0, sum[0] * sum[0] + sum[1] * sum[1] + sum[2] * sum[2]]; if (!best || less(cost, best.cost)) best = { cost: cost, ph: ph };
        }
        function lane(at) { return (at - run.from + s) % n; }
      });
      return best.ph;
    }
    function less(a, b) { for (var i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-6) return a[i] < b[i]; return false; }
    // Előbb sorban egymás után, utána a többi ismeretében újra, amíg változik
    for (turn = 0, changed = true; changed && turn < 5; turn++) { changed = false; runs.forEach(function (run) {
      if (turn) run.list.forEach(function (x) { if (x.loose) add(out[x.d.id], -x.I); }); var ph = pick(run); run.list.forEach(function (x) { if (!x.loose) return; if (out[x.d.id] !== ph[x.d.id]) changed = true; out[x.d.id] = ph[x.d.id]; add(ph[x.d.id], x.I); });
    }); }
    return out;
  };
  // A tervezett beosztás csoportjai az ET.barPhases-nek
  function wideGroups(p, under) { return ET.rcds(p).filter(function (f) { return f.params.poles !== '2P' && under[f.id]; }).map(function (f) { return { f: f, l: under[f.id] }; }); }
  /* Még vezeték nélküli, a program által rendezett szekrényben a fázisok kiegyenlítése a körök sorrendjével: egy FI-csoporton belül két egyforma széles kismegszakító helyet cserél, ha attól a nagy fogyasztók jobban
     eloszlanak, vagy a legjobban és a legkevésbé terhelt fázis különbsége legalább 1 A-rel kisebb lesz; ennél kevesebbért a körök sorszáma nem változik */
  ET.levelRings = function (p) {
    if (p.meta.supply !== '3F') return; var turn, under = {}, groups, ph, best, pairs = []; function loose(d) { return ET.phaseLoose(p, d); }
    function score(ph) { var L = { L1: 0, L2: 0, L3: 0 }, B = { L1: 0, L2: 0, L3: 0 }, v; ET.circuits(p).forEach(function (c) { var I = ET.currentOf(c.dev), x = ph[c.dev.id]; if (!(x in L)) return; L[x] += I; if (ET.isBig(c.dev)) B[x]++; }); v = PH.map(function (k) { return L[k]; }); return { big: PH.reduce(function (s, k) { return s + B[k] * B[k]; }, 0), gap: Math.max.apply(null, v) - Math.min.apply(null, v) }; }
    for (turn = 0; turn < 30; turn++) {
      under = {}; ET.circuits(p).forEach(function (c) { var f = planned(p, c.dev); if (f) (under[f.id] = under[f.id] || []).push(c); }); groups = wideGroups(p, under); ph = ET.barPhases(p, groups, loose); best = null; var was = score(ph); pairs = [];
      groups.forEach(function (g) { var l = g.l.map(function (c) { return c.dev; }).filter(loose); l.forEach(function (a, i) { l.slice(i + 1).forEach(function (b) { if (ph[a.id] !== ph[b.id] && ET.modulesOf(a) === ET.modulesOf(b)) pairs.push([a, b]); }); }); });
      pairs.forEach(function (x) { var q = Object.assign({}, ph), s; q[x[0].id] = ph[x[1].id]; q[x[1].id] = ph[x[0].id]; s = score(q); if (s.big > was.big || s.big === was.big && s.gap > was.gap - 1) return; if (!best || s.big < best.s.big || s.big === best.s.big && s.gap < best.s.gap - 1e-6) best = { s: s, x: x }; });
      if (!best) return; swap(best.x[0].id, best.x[1].id);
    }
    function swap(a, b) { ET.reflow(p, function () { var x = ET.find(p, a), y = ET.find(p, b), at = x.dev.pos; x.dev.pos = y.dev.pos; y.dev.pos = at; p.rows[x.r][x.i] = y.dev; p.rows[y.r][y.i] = x.dev; }); }
  };
  function ours(p) { return (p.bars || []).filter(function (b) { return b.by === 'terv'; }); }
  /* A program sínjei a készülékek mai helyéhez igazítva: ahol már nincs mihez érnie, ott a villa kimarad, a sín vége rövidül; ami már semmit nem köt össze, az kikerül. A kötést nem változtatja meg */
  ET.tidyBars = function (p) {
    if (!ours(p).length) return; var state = ET.barMap(p), keep = [];
    p.bars.forEach(function (b, i) {
      if (b.by !== 'terv') { keep.push(b); return; } var on = state[i].tines.filter(function (t) { return t.state === 'on'; }), seen = {}, useful = on.some(function (t) { var was = seen[t.lane]; seen[t.lane] = true; return was; }), skip, is = {}; if (!useful) return;
      skip = on[0].i; on.forEach(function (t) { is[t.i] = true; }); b.off = state[i].tines.filter(function (t) { return !is[t.i] && t.i > skip && t.i < on[on.length - 1].i; }).map(function (t) { return t.i - skip; });
      b.len = on[on.length - 1].i - skip + 1; b.pos += skip; if (b.kind === '3P+N') b.first = (b.first + skip) % 4; keep.push(b);
    });
    if (keep.length) p.bars = keep; else delete p.bars;
  };
  // Egy készülék levétele a program sínjeiről
  ET.unbar = function (p, id) {
    ET.barMap(p).forEach(function (b) { if (b.bar.by !== 'terv') return; b.tines.forEach(function (t) { if (t.state === 'on' && t.dev === id) { ET.setTine(p, b.bar.id, t.i, false); b.bar.by = 'terv'; } }); }); ET.tidyBars(p);
  };

  // A teljesen bekötött körök: { készülék: true }, amelyiknek minden alsó (kombinál felső) fázispontjára eljut a betáp
  ET.liveRings = function (p) {
    var g = graph(p, true), seen = g.from(mains(p)), out = {}; ET.circuits(p).forEach(function (c) { var d = c.dev, side = d.type === 'kombi' ? 'top' : 'bottom'; if (ET.pointsOf(p, d).every(function (x) { return x.side !== side || x.wire.charAt(0) !== 'L' || seen[d.id + '|' + x.id]; })) out[d.id] = true; }); return out;
  };

  // Több kör betápja-e: a kismegszakító pontja egy villás sín sávján van, amelyen másik kismegszakító is
  function feeder(p, e) {
    return ET.barMap(p).some(function (b) {
      var on = b.tines.filter(function (t) { return t.state === 'on'; }), at = on.filter(function (t) { return t.dev === e.dev && t.pt === e.pt; })[0];
      return !!at && on.some(function (t) { return t.lane === at.lane && t.dev !== e.dev && !!((ET.find(p, t.dev) || {}).dev || {}).circuit; });
    });
  }
  /* A program sínjei és az FI-től a kismegszakítókhoz húzott vezetékei a megadott sorokból (rows: { sor: true }) kikerülnek, mert a készülékek helye változni fog; utána az ET.wireBoard köti be újra.
     { 'készülék|pont': { cs: a levett vezeték keresztmetszete, many: több kört táplált-e } } */
  ET.clearBars = function (p, rows) {
    var is = {}, hand = {}, kept = {}, map = ET.barMap(p); ET.circuits(p).forEach(function (c) { if (rows[c.r] && c.dev.type === 'mcb') is[c.dev.id] = true; });
    map.forEach(function (b) { if (b.bar.by !== 'terv') b.tines.forEach(function (t) { if (t.state === 'on') hand[t.dev] = true; }); });
    var out = p.wires.filter(function (w) { return w.by === 'terv' && [[w.a, w.b], [w.b, w.a]].some(function (e) { var f = ET.find(p, e[0].dev); if (!f || f.dev.type !== 'fi' || !/^bL/.test(e[0].pt) || !is[e[1].dev] || hand[e[1].dev] || !/^bL/.test(e[1].pt)) return false; kept[e[1].dev + '|' + e[1].pt] = { cs: w.cs || null, many: feeder(p, e[1]) }; return true; }); });
    map.forEach(function (b) { if (b.bar.by === 'terv' && rows[b.bar.row]) ET.removeBar(p, b.bar.id); }); out.forEach(function (w) { ET.disconnect(p, w); }); return kept;
  };

  // ---- Bekötés ----
  function planned(p, d) { var f = d.circuit.rcd && ET.find(p, d.circuit.rcd); return f && f.dev.type === 'fi' ? f.dev : null; }
  function nos(list) { return list.map(function (c) { return c.no + '.'; }).join(', '); }
  /* o: { cs: { main, spd, mcb: mm² vagy null },
     only: { készülék: true } vagy hiányzik; ha megvan, csak ezeket a köröket és FI-ket köti be, a többi kör vezetékeihez és a meglévő keresztmetszetekhez nem nyúl;
     keep: { készülék: true }, amelyiknek a fázisa marad, mert már be volt kötve; kept: az ET.clearBars eredménye }. Ugyanarra a tervre mindig ugyanaz az eredmény.
     Ha a program egyik sínje mellé új kör kerül, annak az FI-nek a program által tett sínjeit és fázisvezetékeit újraosztja; a megmaradó vezeték keresztmetszete nem változik.
     A cs.main a fázis teljes útjára érvényes a betáptól az FI-kig (a levezető tetején át is, mert ott a teljes áram megy tovább) és a sínek betápjára, a villás sínére is: az FI-től induló vezetékre, ha a sín ugyanazon sávján
     egynél több kismegszakítót táplál; a cs.mcb az FI-től egyetlen kismegszakítóhoz menőre; a cs.spd a levezető N és PE vezetékére.
     { ok: semmi nem maradt ki, n: új vezeték, bars: új villás sín, sized: hány meglévő, a program által kötött vezeték keresztmetszete változott, noCs: hány ilyen vezetéknek nincs megadva, lacks: [{ ids: [készülék], text: mi maradt ki és miért }] } */
  ET.wireBoard = function (p, o) {
    o = o || {}; var cs = o.cs || {}, three = p.meta.supply === '3F', pen = p.meta.earthing === 'PEN', phases = three ? PH : ['L1'], devs = ET.allDevices(p), out = { ok: true, n: 0, bars: 0, sized: 0, noCs: 0, lacks: [] }, src = {}, live = null, sw, spds, said = {}, again = {}, kept = Object.assign({}, o.kept), had = {}, barred = {}, moved = {};
    p.wires = p.wires || []; ET.tidyBars(p); function mine(d) { return !o.only || !!o.only[d.id] || !!again[d.id]; } p.wires.forEach(function (w) { had[ends2(w)] = true; }); (p.bars || []).forEach(function (b) { had[JSON.stringify(b)] = true; }); function ends2(w) { return JSON.stringify([w.a, w.b]); }
    function lack(ids, text) { out.lacks.push({ ids: ids, text: text }); ids.forEach(function (id) { said[id] = true; }); }
    function name(d) { return ET.devName(p, d); }
    function of(type) { return devs.filter(function (d) { return d.type === type; }); }
    function fed(e) { live = live || graph(p, true); return !!live.from(mains(p))[live.key(e)]; }
    function used(e) { return p.wires.some(function (w) { return [w.a, w.b].some(function (x) { return x.dev === e.dev && x.pt === e.pt; }); }); }
    // A készülék w vezetőjű pontja az adott oldalon; ph: a bármelyik fázisra köthető pont fázisa
    function pin(d, side, w, ph) {
      var x = ET.pointsOf(p, d).filter(function (x) { return (x.side === side || x.side === 'both') && (x.wire === w || x.wire === 'L' && w === (three ? ph : 'L1')); })[0]; return x ? { dev: d.id, pt: x.id } : null;
    }
    // Melyik válasz érvényes a vezetékre: a kismegszakítóé, a levezető N és PE vezetékéé, különben a betáp útjáé; a kábel erének nincs külön keresztmetszete, az a köré
    function sizeOf(a, b) {
      var l = [a, b].map(function (e) { return { e: e, d: (ET.find(p, e.dev) || {}).dev }; }), was = [a, b].filter(function (e) { return e.dev + '|' + e.pt in kept; })[0], many = l.some(function (x) { return x.d && x.d.type === 'mcb' && feeder(p, x.e); });
      if (was && kept[was.dev + '|' + was.pt].many === many) return kept[was.dev + '|' + was.pt].cs; if (ET.isCore(a) || ET.isCore(b)) return null; // ha közben a sín betápja lett, a régi keresztmetszete már nem érvényes
      return many ? cs.main : l.some(function (x) { return x.d && x.d.type === 'mcb'; }) ? cs.mcb : l.some(function (x) { return x.d && x.d.type === 'spd' && /(N|PE)$/.test(x.e.pt); }) ? cs.spd : cs.main;
    }
    function wire(from, to) {
      var size = sizeOf(from, to), isN = (ET.pointAt(p, to) || {}).wire === 'N', z, r;
      if (isN) { z = zones(p, from).concat(zones(p, to)).filter(function (x, i, l) { return l.indexOf(x) === i; }); if (z.length > 1) r = { ok: false, error: 'két külön nullát kötne össze.' }; }
      r = r || ET.connect(p, from, to, { cs: size, by: 'terv' }); if (!r.ok) { lack([to.dev === 'main' ? from.dev : to.dev], ET.pointName(p, from) + ' – ' + ET.pointName(p, to) + ': ' + r.error); return false; }
      live = null; return true;
    }
    // Betáp a to pontnak, ha még nincs neki
    function give(from, to) { return !from || !to || fed(to) ? !!to && fed(to) : wire(from, to); }

    ET.pointsOf(p, 'main').forEach(function (x) { src[x.wire] = { dev: 'main', pt: x.id }; });

    // Főkapcsoló: csak az első, és csak ha a pólusszáma illik a betáphoz
    sw = of('fokapcsolo'); function open(d) { return !ET.pointsOf(p, d).some(function (x) { return fed({ dev: d.id, pt: x.id }); }); }
    sw.slice(1).filter(open).forEach(function (d) { lack([d.id], name(d) + ': több főkapcsoló van, csak az elsőt kötöm be.'); }); sw = sw[0] || null;
    if (sw && !phases.every(function (w) { return pin(sw, 'top', w, null); })) { if (open(sw)) lack([sw.id], name(sw) + ': a pólusszáma (' + sw.params.poles + ') nem illik a betáphoz.'); sw = null; }

    // Kapcsok: vezetőnként az első kap a betáptól, a további ugyanolyan az elsőtől
    var blocks = devs.filter(function (d) { return ['fokapocs', 'fosorkapocs', 'npeblokk'].indexOf(d.type) >= 0; });
    function terminals(w, from) { var first = null; blocks.forEach(function (d) { var x = pin(d, 'both', w); if (!x) return; if (give(first || from, x) && !first) first = x; }); return first; }
    phases.forEach(function (w) { src[w] = terminals(w, src[w]) || src[w]; });
    if (pen) { src.PE = terminals('PE', src.PEN); src.N = src.PE && terminals('N', src.PE); if (!src.PE || !src.N) { lack([], 'PEN betáp: a szétválasztáshoz PE- és N-kapocs kell a szekrénybe, ezért a nulla és a védőföld kimaradt.'); src.N = src.PE = null; } }
    else ['N', 'PE'].forEach(function (w) { src[w] = terminals(w, src[w]) || src[w]; });

    // Levezető: a tetejére L és PE, az aljára N; a fázis a tetejéről megy tovább
    spds = of('spd'); var lead = spds.filter(function (d) { return !open(d); })[0] || spds[0]; // amelyik már kézzel be van kötve, az az első
    spds.forEach(function (d) {
      if (d !== lead) { if (open(d)) lack([d.id], name(d) + ' (' + (spds.indexOf(d) + 1) + '.): külön kör, ezért nem kötöm össze a másikkal. A betápját te kösd be.'); return; }
      var got = phases.filter(function (w) { var x = pin(d, 'top', w, 'L1'); if (!x) return false; if (give(src[w], x)) src[w] = x; return true; });
      give(src.PE, pin(d, 'top', 'PE')); give(src.N, pin(d, 'bottom', 'N')); if (got.length < phases.length) out.lacks.push({ ids: [d.id], text: name(d) + ': egyfázisú kivitel háromfázisú betápnál, csak az L1 fázisra került.' });
    });

    // Főkapcsoló a levezető után: a pólusain átmegy, ami egyáltalán van; a kimaradó pólus vezetője közvetlenül megy tovább. Amit kézzel már a kapcsok vagy a levezető elé kötöttek, az ott marad
    function behind(e) { var f = e && ET.find(p, e.dev); return !!f && ET.upstream(p, f.dev).indexOf(sw) >= 0; }
    if (sw && !phases.some(function (w) { return behind(src[w]); })) phases.concat('N').forEach(function (w) { var a = pin(sw, 'top', w), b = pin(sw, 'bottom', w); if (a && src[w] && give(src[w], a)) src[w] = b; });

    // Körök szétválogatása: melyik FI alatt, FI nélkül vagy eldöntetlen. A meglévő vezeték dönt, utána a terv
    var under = {}, free = [], wait = []; ET.circuits(p).forEach(function (c) {
      var d = c.dev, f; if (d.type === 'kombi') return; f = ET.rcdOf(p, d);
      if (f && f.type === 'fi' || !f && !ET.feedOf(p, d) && (f = planned(p, d))) (under[f.id] = under[f.id] || []).push(c); else if (f) return; else if (!mine(d)) return; else if (d.circuit.rcd === 'none' || ET.feedOf(p, d)) free.push(c); else wait.push(c);
    });
    if (wait.length) lack(wait.map(function (c) { return c.dev.id; }), (wait.length > 1 ? wait.length + ' kör (' + nos(wait) + ')' : 'A(z) ' + wait[0].no + '. kör') + ': nem dőlt el, melyik FI alá kerül, ezért nincs bekötve.');
    function legs(d) { return ET.is3P(d) ? phases : [three ? d.circuit.phase : 'L1']; }
    // A kör fázisai; igaz, ha bekerült vagy már megvolt. to: hová tartozna a nullája
    function phasesIn(c, of, zone) {
      var d = c.dev, n = neutral(p, d), z = n ? zones(p, { dev: d.id, pt: n.id }) : [], w = legs(d); if (ET.feedOf(p, d) && ET.liveRings(p)[d.id]) return true; // egy 3P körnek a sín egyik sávja hiányozhat
      if (z.length && z.indexOf(zone) < 0) { lack([d.id], name(d) + ': a nullája már máshová van kötve, ezért a fázisát nem kötöm be.'); return false; }
      if (!w.every(function (x) { return of(x) && pin(d, 'bottom', x, x); })) { lack([d.id], name(d) + ': az FI pólusszáma vagy fázisa nem felel meg a körnek (' + w.join(', ') + ').'); return false; }
      return w.map(function (x) { var to = pin(d, 'bottom', x, x), g = graph(p, true); return g.from([of(x)])[g.key(to)] || give(of(x), to); }).every(Boolean);
    }
    function end(c, w) { var d = c.dev, x = w === 'N' ? neutral(p, d) : ET.coresOf(p, d).filter(function (y) { return y.wire === w; })[0], e = x && { dev: d.id, pt: x.id }; return !e || used(e) || zones(p, e).length ? null : e; }
    // A program sínjei, amelyek az FI-hez vagy a köreihez érnek
    function barsOf(f, l) { var is = {}; is[f.id] = true; l.forEach(function (c) { is[c.dev.id] = true; }); return ET.barMap(p).filter(function (b) { return b.bar.by === 'terv' && b.tines.some(function (t) { return t.state === 'on' && is[t.dev]; }); }); }
    // Új, bekötetlen kör került a program egyik sínje mellé vagy alá: az FI sínjei és a program által kötött fázisvezetékei kikerülnek, a körei újra sorra kerülnek
    // Ugyanígy, ha a program régi sínje még az FI alá is beér; ilyenkor a körök fázisa is a mintához igazodhat
    function reopen(f, l) {
      var bars = barsOf(f, l), fedNow = {}, hand = {}, old = !o.only && bars.some(function (b) { return b.tines.some(function (t) { return t.state === 'on' && t.dev === f.id; }); }); if (!bars.length || !old && !l.some(function (c) { var m = ET.modulesOf(c.dev), at = ET.places(p, c.r)[c.i]; return mine(c.dev) && !ET.feedOf(p, c.dev) && bars.some(function (b) { return b.bar.row === c.r && at + m >= b.bar.pos && at <= b.bar.pos + b.bar.len; }); })) return;
      l.forEach(function (c) { if (ET.rcdOf(p, c.dev) === f) fedNow[c.dev.id] = true; }); ET.barMap(p).forEach(function (b) { if (b.bar.by !== 'terv') b.tines.forEach(function (t) { if (t.state === 'on') hand[t.dev] = true; }); });
      var fedMany = {}; l.forEach(function (c) { ET.pointsOf(p, c.dev).forEach(function (x) { var e = { dev: c.dev.id, pt: x.id }; if (used(e)) fedMany[e.dev + '|' + e.pt] = feeder(p, e); }); }); // melyik vezeték volt a sín betápja
      bars.forEach(function (b) { b.tines.forEach(function (t) { if (t.state === 'on' && !old) barred[t.dev] = true; }); ET.removeBar(p, b.bar.id); });
      p.wires.filter(function (w) { return w.by === 'terv' && [[w.a, w.b], [w.b, w.a]].some(function (e) { return e[0].dev === f.id && /^bL/.test(e[0].pt) && fedNow[e[1].dev] && !hand[e[1].dev] && /^bL/.test(e[1].pt) && (kept[e[1].dev + '|' + e[1].pt] = { cs: w.cs || null, many: !!fedMany[e[1].dev + '|' + e[1].pt] }, true); }); }).forEach(function (w) { ET.disconnect(p, w); });
      l.forEach(function (c) { if (fedNow[c.dev.id] && !ET.feedOf(p, c.dev)) { again[c.dev.id] = true; if (old) moved[c.dev.id] = true; c.dev.circuit.rcd = f.id; } }); live = null;
    }
    // A még bekötetlen körök fázisa a sín mintájához; az újra sorra kerülő, eddig bekötött köröké marad
    function adjust() {
      if (!three) return; var ph = ET.barPhases(p, wideGroups(p, under), function (d) { return mine(d) && !(o.keep && o.keep[d.id]) && (!again[d.id] || moved[d.id]) && !barred[d.id] && !ET.feedOf(p, d) && ET.phaseLoose(p, d) && !ET.pointsOf(p, d).some(function (x) { return x.wire.charAt(0) === 'L' && used({ dev: d.id, pt: x.id }); }); });
      ET.circuits(p).forEach(function (c) { if (!ET.is3P(c.dev)) c.dev.circuit.phase = ph[c.dev.id]; });
    }
    // Villás sínek az FI még bekötetlen körei alá, az FI-t kihagyva; ph: a kétpólusú FI fázisa
    function comb(f, l, ph) {
      var want = {}, member = {}, rows = {};
      l.forEach(function (c) {
        var d = c.dev, n = neutral(p, d), z = n ? zones(p, { dev: d.id, pt: n.id }) : [], w = legs(d); member[d.id] = true; if (!mine(d) || ET.feedOf(p, d) || z.length && z.indexOf(f.id) < 0) return;
        if (!w.every(function (x) { return pin(f, 'bottom', x, ph) && pin(d, 'bottom', x, x); })) return; rows[c.r] = true; w.forEach(function (x) { want[d.id + '|' + pin(d, 'bottom', x, x).pt] = x; }); if (n && n.id === 'bN' && !z.length && !used({ dev: d.id, pt: 'bN' })) want[d.id + '|bN'] = 'N';
      });
      Object.keys(rows).map(Number).forEach(function (r) {
        var at = [], spots = ET.barSpots(p, r, 'bottom'), i; for (i = 0; i < p.cabinet.modules; i++) at.push(null);
        ET.rowLayout(p, r).forEach(function (x) { if (!x.line && member[x.dev.id]) for (var k = x.col; k < x.col + x.m; k++) { var s = spots[k]; at[k] = { w: s && want[s.dev + '|' + s.pt.id] || null }; } });
        (p.bars || []).forEach(function (b) { if (b.row === r && b.side === 'bottom') for (var k = b.pos; k < b.pos + b.len; k++) at[k] = null; });
        barsFor(at, p.meta.supply).forEach(function (b) { ET.addBar(p, Object.assign({ row: r, side: 'bottom', by: 'terv' }, b)); });
      });
      live = null;
    }
    // Erek a közös sínre, amely a from pontról kap; új sín csak akkor készül, ha a meglévőn nincs hely
    function onBar(kind, from, ends) {
      ends.forEach(function (e, i) {
        if (zones(p, e).length) return; // egy villás sín N sávja közben már bekötötte
        var g = graph(p), seen = g.from([from]), left = ends.length - i, all = (p.busbars || []).filter(function (b) { return b.kind === kind; }), bar, r;
        function mine(b) { return !!seen[b.id + '|']; }
        bar = all.filter(function (b) { return mine(b) && ET.freeHole(p, b.id, 1); })[0];
        if (!bar && (bar = all.filter(function (b) { return mine(b) && b.by === 'terv' && b.holes < ET.BUSBAR.maxHoles; })[0])) ET.setBusbar(p, bar.id, { holes: Math.min(ET.BUSBAR.maxHoles, bar.holes + left) });
        if (!bar) {
          bar = all.filter(function (b) { return !ET.busbarUsed(p, b.id); })[0];
          if (!bar) { r = ET.addBusbar(p, kind); if (!r.ok) return; bar = r.bar; bar.by = 'terv'; if (left + 1 > bar.holes) ET.setBusbar(p, bar.id, { holes: Math.min(ET.BUSBAR.maxHoles, left + 1) }); }
          if (!wire(from, { dev: bar.id, pt: ET.freeHole(p, bar.id, 1) })) return;
        }
        wire({ dev: bar.id, pt: ET.freeHole(p, bar.id, 1) }, e);
      });
    }

    // FI-k: a tetejükre fázis és N, az aljukról a körök fázisa, a nullájuk a saját sínjükre. Kétpólusú FI-n háromfázisú betápnál egy fázis megy át: amelyiken a legtöbb köre van
    var earth = [], fis = ET.rcds(p); fis.forEach(function (f) { reopen(f, under[f.id] || []); }); adjust(); fis.forEach(function (f) {
      var l = under[f.id] || [], count = {}, ph; if (!mine(f) && !l.some(function (c) { return mine(c.dev); })) return; l.forEach(function (c) { var x = c.dev.circuit.phase; count[x] = (count[x] || 0) + 1; }); ph = PH.slice().sort(function (a, b) { return (count[b] || 0) - (count[a] || 0) || (a < b ? -1 : 1); })[0];
      phases.concat('N').forEach(function (w) { var x = pin(f, 'top', w, ph); if (x) give(src[w], x); });
      comb(f, l, ph);
      earth = earth.concat(l.filter(function (c) { return mine(c.dev) && phasesIn(c, function (w) { return pin(f, 'bottom', w, ph); }, f.id); }));
    });
    // Kombik: a saját FI-jük véd, a nullájuk is rajtuk megy át
    of('kombi').filter(mine).forEach(function (d) { legs(d).concat('N').forEach(function (w) { var x = pin(d, 'top', w, w); if (x && !fed({ dev: d.id, pt: 'b' + x.pt.slice(1) })) give(src[w], x); }); earth.push({ dev: d }); });
    // FI nélkülinek kijelölt körök
    free.forEach(function (c) { if (!phasesIn(c, function (w) { return src[w]; }, 'main')) return; earth.push(c); });
    // A nulla oda, ahonnan a fázis ténylegesen jön: egy villás sín más FI alá is köthet egy kört, mint ahová be volt osztva
    var real = {}; earth.forEach(function (c) {
      if (c.dev.type === 'kombi') return; var f = ET.rcdOf(p, c.dev), was = planned(p, c.dev), id = f ? f.id : ''; (real[id] = real[id] || []).push(c);
      if (was && was !== f && ET.barMap(p).length) lack([c.dev.id], name(c.dev) + ': a villás sín ' + (f ? 'az ' + name(f) + ' alá' : 'FI nélkül') + ' köti, pedig az ' + name(was) + ' alá volt beosztva.');
    });
    function ends(l) { return (l || []).map(function (c) { return end(c, 'N'); }).filter(Boolean); }
    if (src.N) { fis.forEach(function (f) { onBar('N', { dev: f.id, pt: 'bN' }, ends(real[f.id])); }); ends(real['']).forEach(function (e) { wire(src.N, e); }); }

    if (src.PE) onBar('PE', src.PE, earth.map(function (c) { return end(c, 'PE'); }).filter(Boolean));

    // A korábban a program által kötött vezetékek is megkapják a később megadott vagy átírt keresztmetszetet
    if (!o.only) p.wires = p.wires.map(function (w) { var x = w.by === 'terv' && sizeOf(w.a, w.b); if (!x || x === w.cs) return w; out.sized++; return { a: w.a, b: w.b, cs: x, by: w.by }; });

    // Ami más: a helyét nem tudjuk
    devs.forEach(function (d) { if (blocks.indexOf(d) < 0 && ['fokapcsolo', 'spd', 'fi', 'kombi', 'mcb', 'vakfedel'].indexOf(d.type) < 0 && open(d)) lack([d.id], name(d) + ': nem tudom, hová tartozik, ezért te kösd be.'); });
    ET.neutralMix(p).forEach(function (x) { lack(x.ids, x.text); });
    ET.wiringGaps(p).forEach(function (g) { if (g.level === 'error' && !said[g.dev.id]) lack([g.dev.id], name(g.dev) + ': ' + (ET.pointList(g.open.concat(g.dead)) || 'a kötése') + ' nincs rendben bekötve.'); });
    if (o.only) out.lacks = out.lacks.filter(function (x) { return !x.ids.length || x.ids.some(function (id) { return o.only[id]; }); }); // a régi hiányokról nem szól újra
    out.n = p.wires.filter(function (w) { return !had[ends2(w)]; }).length; out.bars = ours(p).filter(function (b) { return !had[JSON.stringify(b)]; }).length; out.noCs = ET.madeWires(p).noCs; out.ok = !out.lacks.length; return out;
  };
  // A program által kötött vezetékek: n, és noCs: hánynak nincs megadva a keresztmetszete (a kábelerek nélkül, azoké a kör adata)
  ET.madeWires = function (p) { var l = (p.wires || []).filter(function (w) { return w.by === 'terv'; }); return { n: l.length, noCs: l.filter(function (w) { return !w.cs && !ET.isCoreWire(w); }).length }; };
  /* A szekrény saját N- és PE-kapcsa (enclosure.terminals): a program által felvett sínek közül fajtánként az első ezt jelenti, ezért az anyagjegyzékben nem külön tétel.
     A kézzel felvett sín mindig külön tétel */
  ET.ownBars = function (p) {
    var e = p.cabinet.enclosure && ET.enclosure(p.cabinet.enclosure); if (!e || !e.terminals) return [];
    return ET.BUSBAR_ORDER.map(function (k) { return (p.busbars || []).filter(function (b) { return b.kind === k && b.by === 'terv'; })[0]; }).filter(Boolean);
  };
  // Van kör a szekrényben, de még egyetlen vezeték sincs benne
  ET.boardBare = function (p) { return !(p.wires || []).length && !(p.bars || []).length && ET.circuits(p).length > 0; };

  // ---- Elfogadás ----
  /* Az átnézett javaslat egy lépésben: szekrény (ET.buildCabinet), a válaszok a tervbe, utána a belső bekötés. Az átnézőlap ugyanezt futtatja egy másolaton (ET.boardReview).
     o: { In, sort: mint az ET.buildCabinet-nél, answers: ET.boardAnswers vagy hiányzik, wire: belső bekötés is }. { ok, n: új FI, grew, spd, sw: új főkapcsoló került-e be, wires: az ET.wireBoard eredménye vagy null } */
  ET.acceptBoard = function (p, plan, settings, o) {
    var a = o.answers, sw = null, touched = ET.boardTouched(p), res; if (a && a.sw === 'igen' && a.swIn && !ET.allDevices(p).some(function (d) { return d.type === 'fokapcsolo'; })) { sw = ET.newDevice('fokapcsolo', settings, p.meta.supply); sw.params.In = a.swIn; sw.by = 'terv'; }
    res = plan.change || sw || ET.needsSpd(p) || o.sort && plan.free && ET.frontMixed(p) ? ET.buildCabinet(p, plan, settings, Object.assign({}, o, { sw: sw })) : { ok: true, n: 0, grew: null, spd: false };
    res.sw = !!sw; res.wires = null; if (!res.ok) return res;
    if (a) ET.keepAnswers(p, a); if (o.wire && o.sort && plan.free) ET.levelRings(p); if (o.wire) res.wires = ET.wireBoard(p, { cs: a && a.cs }); ET.keepBoardFrom(p, touched, settings); return res;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
