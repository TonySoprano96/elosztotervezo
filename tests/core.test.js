// Egyszerű tesztek a számításokhoz. Futtatás: node tests/core.test.js
const assert = require('assert');
require('../js/data.js');
require('../js/core.js');
require('../js/oneline.js');
const ET = globalThis.ET;
const S = ET.mergeSettings(null);
let n = 0;
// A nulla és a PE kapocsnak nincs betápja (a feed a fázis útja)
const isNPE = d => d.type === 'fokapocs' && /^(N|PE)$/.test(d.params.pole);
// A sablon bekötve, ahogy a felhasználó régi terve megnyílik: a vezetékek a régi helyzeti szabály szerint (az új terv vezeték nélkül indul)
function full(tpl) { const p = ET.newProject(S, tpl); delete p.wires; ET.allDevices(p).forEach(d => { delete d.feed; }); return ET.normalize(p, S); }
// A nulla és a PE bekötése a felhasználó szabálya szerint: betáp → kapocs → levezető alja, FI-k, kombik és a többi készülék felső N pontja; PE a levezető tetejére
function npe(p) {
  const all = ET.allDevices(p), at = x => { const d = all.find(d => d.type === 'fokapocs' && d.params.pole === x); return { dev: d ? d.id : 'main', pt: x }; }, link = (a, b) => { const r = ET.connect(p, a, b); assert(r.ok, r.error); };
  ['N', 'PE'].forEach(x => { if (at(x).dev !== 'main') link({ dev: 'main', pt: x }, at(x)); });
  all.filter(d => !['mcb', 'fokapocs', 'vakfedel'].includes(d.type)).forEach(d => ET.pointsOf(p, d).filter(x => /^(N|PE)$/.test(x.wire) && (x.side !== 'bottom' || d.type === 'spd')).forEach(x => link(at(x.wire), { dev: d.id, pt: x.id })));
  return p;
}
// A jelzésben szereplő készülékek; a közös jelzés mindegyik készüléke számít
const named = i => i.items ? i.items.map(x => x.id) : [i.id];
// Felvétel és bekötés egy lépésben; a program magától nem köt be semmit
function addFed(p, d, after, source) { assert(ET.addDevice(p, d, after).ok); assert.strictEqual(d.feed, null); const n = p.wires.length; assert(ET.setFeed(p, d.id, source).ok); assert(p.wires.length > n); return d; }
// A sikeres tesztek neve csak RESZLETES=1 mellett látszik
function t(name, fn) { try { fn(); } catch (e) { console.error('✗ ' + name); throw e; } n++; if (process.env.RESZLETES) console.log('✓ ' + name); }

t('Sablonok elférnek és van bennük kör', () => {
  ET.TEMPLATES.forEach(tpl => {
    const p = full(tpl);
    p.rows.forEach(r => assert(ET.rowUsed(r) <= p.cabinet.modules, tpl.name));
    assert(ET.circuits(p).length > 0);
  });
});

t('Lakás 1F sablon: nincs hiba', () => {
  const p = npe(full(ET.TEMPLATES[0]));
  const res = ET.analyze(p, S);
  assert.strictEqual(res.count.error, 0, JSON.stringify(res.issues, null, 1));
});

t('Családi ház 3F sablon: nincs hiba', () => {
  const p = npe(full(ET.TEMPLATES[1]));
  const res = ET.analyze(p, S);
  assert.strictEqual(res.count.error, 0, JSON.stringify(res.issues, null, 1));
});

t('B20 1,5 mm²-en hiba', () => {
  const p = full(ET.TEMPLATES[0]);
  const c = ET.circuits(p)[0].dev; c.params.In = 20; c.circuit.cs = 1.5;
  const res = ET.analyze(p, S);
  assert(res.issues.some(i => i.level === 'error' && i.id === c.id && /kábel/.test(i.title)));
});

t('Dugalj FI nélkül hiba', () => {
  const p = full(ET.TEMPLATES[0]);
  const c = ET.circuits(p).find(c => c.dev.circuit.ctype === 'dugalj').dev; ET.setFeed(p, c.id, 'main');
  assert(ET.analyze(p, S).issues.some(i => i.level === 'error' && i.id === c.id));
});

t('EV-töltő A típusú FI-vel hiba, 6 mA DC jelöléssel rendben', () => {
  const p = full(ET.TEMPLATES[1]);
  const ev = ET.circuits(p).find(c => c.dev.circuit.ctype === 'ev').dev;
  const fi = ET.rcdOf(p, ev); fi.params.rtype = 'A';
  assert(ET.analyze(p, S).issues.some(i => i.id === ev.id && /EV/.test(i.title)));
  ev.circuit.ev6 = true;
  assert(!ET.analyze(p, S).issues.some(i => i.id === ev.id && /EV/.test(i.title)));
});

t('Feszültségesés számítás', () => {
  const d = { type: 'mcb', params: { poles: '1P', In: 16 }, circuit: { ctype: 'dugalj', power: 2.3, length: 50, cs: 2.5 } };
  // I = 10 A, dU = 2*50*10*0.0225/2.5 = 9 V -> 3,9 %
  assert(Math.abs(ET.vdrop(d) - 9 / 230 * 100) < 0.01);
});

t('Kevés tartalékhely figyelmeztetés', () => {
  const p = full(ET.TEMPLATES[0]);
  for (let i = 0; i < 5; i++) p.rows[1].push(ET.newDevice('mcb', S, '1F'));
  assert(ET.analyze(p, S).issues.some(i => /tartalék/i.test(i.title)));
});

t('Túltöltött sor hiba', () => {
  const p = full(ET.TEMPLATES[0]);
  for (let i = 0; i < 9; i++) p.rows[1].push(ET.newDevice('mcb', S, '1F'));
  assert(ET.analyze(p, S).issues.some(i => /Kifogyott/.test(i.title)));
});

t('Anyagjegyzék és CSV', () => {
  const p = full(ET.TEMPLATES[0]);
  const S2 = ET.mergeSettings({ prices: { 'Kismegszakító B16 1P 6 kA': 2000 }, vat: 27 });
  const b = ET.bom(p, S2);
  const mcb = b.items.find(i => i.name === 'Kismegszakító B16 1P 6 kA');
  assert.strictEqual(mcb.qty, 5);
  assert.strictEqual(mcb.total, 10000);
  assert.strictEqual(b.totals.gross, 10000 + 2700);
  const csv = ET.bomCsv(p, S2);
  assert(csv.startsWith('\ufeff') && csv.includes('Kismegszakító B16 1P 6 kA;;5;db;2000;10000'));
});

t('Fájl betöltése (normalize)', () => {
  const p = full(ET.TEMPLATES[1]);
  const q = ET.normalize(JSON.parse(JSON.stringify(p)), S);
  assert.strictEqual(ET.circuits(q).length, ET.circuits(p).length);
  assert.throws(() => ET.normalize({ foo: 1 }, S));
});

t('Valós szekrény az anyagjegyzékben (cikkszámmal, N/PE kapocs nélkül)', () => {
  const p = full(ET.TEMPLATES[0]);
  p.cabinet.enclosure = '135202';
  const b = ET.bom(p, S);
  const e = b.items.find(i => i.article === '135202');
  assert(e && /PractiboxS 2 sor 12 modul/.test(e.name));
  assert(!b.items.some(i => /N sín|PE sín/.test(i.name)));
});

// ---- Mozgatás, másolás, törlés ----
const ids = p => p.rows.map(r => r.map(d => d.id));
// 1F sablon: az 1. sor 12/12 (kapocs, főkapcsoló, levezető), a 2. sor 7/12, a 3. sor 9/12 modul
const lakas = () => full(ET.TEMPLATES[0]);
// Ugyanez kézzel 2 modulra állított levezetővel és csengőtrafóval: 10/12, 7/12, 7/12
const lakas2 = () => { const p = lakas(); ET.allDevices(p).filter(d => /^(spd|csengotrafo)$/.test(d.type)).forEach(d => assert(ET.setWidth(p, d.id, 2).ok)); return p; };

t('Léptetés soron belül és szomszédos sorba', () => {
  const p = lakas2(), a = ids(p);
  const last = a[0][a[0].length - 1];
  const steps = (id, dir, n) => { for (let i = 0; i < n; i++) assert(ET.moveStep(p, id, dir).ok); }; // üres helyen egy lépés egy modul
  assert(ET.moveStep(p, last, -1).ok);
  assert.deepStrictEqual(ids(p)[0].slice(-2), [last, a[0][a[0].length - 2]]);
  assert(ET.moveStep(p, last, 1).ok);
  assert.deepStrictEqual(ids(p), a);
  steps(last, 1, 2); assert.deepStrictEqual(ids(p), a); // a sor végén 2 üres modul van
  assert(ET.moveStep(p, last, 1).ok); // sor végéről a következő sor elejére
  assert.deepStrictEqual(ids(p), [a[0].slice(0, -1), [last].concat(a[1]), a[2]]);
  assert(ET.moveStep(p, last, -1).ok); // és vissza az előző sor végére
  assert.deepStrictEqual(ids(p), a);
  assert.strictEqual(ET.moveStep(p, a[0][0], -1).ok, false);
  steps(a[2][a[2].length - 1], 1, 5);
  assert.strictEqual(ET.moveStep(p, a[2][a[2].length - 1], 1).ok, false);
  assert.deepStrictEqual(ids(p), a);
});

t('Áthelyezés adott készülék elé vagy a sor végére', () => {
  const p = lakas(), a = ids(p), id = a[1][3];
  assert(ET.moveDevice(p, id, 2, a[2][2]).ok);
  assert.deepStrictEqual(ids(p)[2], [a[2][0], a[2][1], id].concat(a[2].slice(2)));
  assert(ET.moveDevice(p, id, 2, null).ok);
  assert.deepStrictEqual(ids(p)[2], a[2].concat(id));
  assert(ET.moveDevice(p, id, 1, a[1][4]).ok);
  assert.deepStrictEqual(ids(p), a);
  assert(ET.moveDevice(p, id, 1, id).ok); // önmaga elé: marad a helyén
  assert.deepStrictEqual(ids(p), a);
});

t('Másolat az eredeti mellé kerül, tőle független, új azonosítóval, bekötetlenül', () => {
  const p = lakas(), src = p.rows[1][1], before = JSON.stringify(src);
  const c = ET.duplicateDevice(p, src.id).dev;
  assert.strictEqual(p.rows[1][2], c);
  assert.notStrictEqual(c.id, src.id);
  assert.strictEqual(c.pos, src.pos + 1);
  assert.deepStrictEqual(Object.assign({}, c, { id: src.id, pos: src.pos, feed: src.feed }), src); assert.strictEqual(c.feed, null);
  c.circuit.name = 'Más'; c.params.In = 6;
  assert.strictEqual(JSON.stringify(src), before);
});

t('Másoláskor azonosító-ütközésnél is egyedi az azonosító', () => {
  const p = lakas(), rnd = Math.random, now = Date.now;
  try {
    Math.random = () => 0.5; Date.now = () => 1700000000000;
    for (let i = 0; i < 4; i++) assert(ET.duplicateDevice(p, p.rows[1][1].id).ok);
  } finally { Math.random = rnd; Date.now = now; }
  const all = ids(p).flat();
  assert.strictEqual(new Set(all).size, all.length);
});

t('Törlés csak az adott készüléket veszi ki', () => {
  const p = lakas(), a = ids(p);
  assert.strictEqual(ET.removeDevice(p, a[1][4]).dev.id, a[1][4]);
  assert.deepStrictEqual(ids(p), [a[0], a[1].filter(x => x !== a[1][4]), a[2]]);
});

t('Elutasított művelet nem változtat a terven', () => {
  const p = lakas2();
  p.rows[0].push(ET.newDevice('mcb', S, '1F')); // az 1. sorban 1 szabad modul marad
  p.rows.push([ET.newDevice('mcb', S, '1F'), ET.newDevice('mcb', S, '1F')]); // 4. sor egy 3 soros szekrényben: nem fér el
  const a = ids(p);
  while (p.rows[2][p.rows[2].length - 1].pos < 10) assert(ET.moveStep(p, a[2][a[2].length - 1], 1).ok); // a sor széléig (2 modul széles)
  const s = JSON.stringify(p);
  [
    () => ET.moveDevice(p, a[1][0], 0, null), // 2 modul az 1 szabad helyre
    () => ET.duplicateDevice(p, a[0][0]),
    () => ET.moveDevice(p, a[1][3], 3, null), // szekrényen kívüli sorba
    () => ET.moveStep(p, a[2][a[2].length - 1], 1),
    () => ET.duplicateDevice(p, a[3][0]),
    () => ET.moveDevice(p, a[1][3], -1, null),
    () => ET.moveDevice(p, a[1][3], NaN, null),
    () => ET.moveDevice(p, 'nincs', 0, null),
    () => ET.moveStep(p, 'nincs', 1),
    () => ET.duplicateDevice(p, 'nincs'),
    () => ET.removeDevice(p, 'nincs')
  ].forEach((op, i) => { assert.strictEqual(op().ok, false, i + '. eset'); assert.strictEqual(JSON.stringify(p), s, i + '. eset'); });
  assert(ET.moveDevice(p, a[3][0], 1, null).ok); // kifelé viszont kimenthető
});

// Rögzített magú véletlen (mulberry32): hiba esetén ugyanaz a sorozat újra lefut
function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// A tárolt helyek: elférő sorban nincs átfedés és túlnyúlás, túltöltött sorban a készülékek hézag nélkül állnak
function checkPlaces(p, msg) {
  p.rows.forEach(row => {
    const over = ET.rowUsed(row) > p.cabinet.modules; let end = 0;
    row.forEach(d => { assert(Number.isInteger(d.pos) && (over ? d.pos === end : d.pos >= end), msg + ': átfedés'); end = d.pos + ET.modulesOf(d); });
    assert(over || end <= p.cabinet.modules, msg + ': túlnyúlik a soron');
  });
}

function randomOps(p, seed, count) {
  const rand = rng(seed), int = k => Math.floor(rand() * k), M = p.cabinet.modules;
  const data = d => JSON.stringify(Object.assign({}, d, { pos: 0 })); // a hely változhat, azt a checkPlaces nézi
  const expected = new Map(ET.allDevices(p).map(d => [d.id, data(d)])); // független nyilvántartás
  const stat = { step: [0, 0], move: [0, 0], dup: [0, 0], del: [0, 0] };
  for (let i = 0; i < count; i++) {
    const all = ET.allDevices(p), id = all[int(all.length)].id, x = rand();
    // kevés készüléknél nem törlünk tovább, hogy mindig legyen mit mozgatni
    const op = x < 0.3 ? 'step' : x < 0.6 ? 'move' : x < 0.85 || all.length < 6 ? 'dup' : 'del';
    const used = p.rows.map(ET.rowUsed), before = JSON.stringify(p);
    const fed = all.filter(d => d.id !== id && ET.feedOf(p, d) === id).map(d => d.id); // törléskor csak ezek kötése bomlik
    // a háromfázisú készülék a megmaradó fáziskapocsról kap tovább betápot; a kisebb számú fázis az első
    const other = Object.fromEntries(fed.map(x => [x, p.wires.flatMap(w => w.a.dev === x ? [w.b] : w.b.dev === x ? [w.a] : []).filter(e => e.dev !== id && /^L\d$/.test(e.pt)).sort((a, b) => a.pt < b.pt ? -1 : 1).map(e => e.dev)[0] || null]));
    let res;
    if (op === 'step') res = ET.moveStep(p, id, rand() < 0.5 ? -1 : 1);
    else if (op === 'move') {
      const r = int(p.rows.length), row = p.rows[r], k = int(row.length + 1);
      res = ET.moveDevice(p, id, r, k < row.length ? row[k].id : null);
    } else if (op === 'dup') res = ET.duplicateDevice(p, id);
    else res = ET.removeDevice(p, id);

    const msg = 'mag: ' + seed + ', ' + i + '. művelet: ' + op;
    stat[op][res.ok ? 0 : 1]++;
    if (!res.ok) assert.strictEqual(JSON.stringify(p), before, msg);
    else if (op === 'del') {
      expected.delete(id);
      fed.forEach(x => expected.set(x, JSON.stringify(Object.assign(JSON.parse(expected.get(x)), { feed: other[x] }))));
      assert.deepStrictEqual(res.unwired.map(d => d.id), fed.filter(x => !other[x]), msg);
    }
    else if (op === 'dup') {
      assert(!expected.has(res.dev.id), msg);
      expected.set(res.dev.id, JSON.stringify(Object.assign(JSON.parse(expected.get(id)), { id: res.dev.id, feed: null })));
    }
    const now = ET.allDevices(p);
    assert.strictEqual(now.length, expected.size, msg);
    assert.strictEqual(new Set(now.map(d => d.id)).size, now.length, msg);
    now.forEach(d => assert.strictEqual(data(d), expected.get(d.id), msg));
    if (res.ok) checkPlaces(p, msg);
    // eleve túltöltött vagy szekrényen kívüli sor maradhat, de nem telhet tovább
    p.rows.forEach((row, r) => assert(ET.rowUsed(row) <= Math.max(r < p.cabinet.rows ? M : 0, used[r] || 0), msg));
  }
  Object.keys(stat).forEach(k => assert(stat[k][0] > 20, k + ' alig futott le: ' + stat[k]));
  ['step', 'move', 'dup'].forEach(k => assert(stat[k][1] > 5, k + ': alig volt elutasítás: ' + stat[k]));
}

t('1000 véletlenszerű mozgatás, másolás, törlés (mindkét sablon, több mag)', () => {
  ET.TEMPLATES.forEach(tpl => [1, 2, 3, 4, 5].forEach(seed => randomOps(full(tpl), seed, 1000)));
});

t('1000 véletlenszerű művelet eleve túltöltött és szekrényen kívüli sorral', () => {
  const p = lakas();
  for (let i = 0; i < 9; i++) p.rows[1].push(ET.newDevice('mcb', S, '1F'));
  p.rows.push([ET.newDevice('fi', S, '1F'), ET.newDevice('mcb', S, '1F')]);
  randomOps(p, 6, 1000);
});

// ---- Kapcsolatok: honnan kap betápot ----
const byName = (p, name) => ET.circuits(p).find(c => c.dev.circuit.name === name).dev;
// Tárolt kötések nélküli terv: a betáp a régi szabályból (circuit.rcd, helyzet) adódik
const unwired = p => { delete p.wires; ET.allDevices(p).forEach(d => { delete d.feed; }); return p; };
// Független körkeresés: a feedOf lépésein végigmenve minden készüléktől véget kell érnie az útnak
function assertNoLoop(p, msg) {
  const all = ET.allDevices(p);
  all.forEach(d => {
    let x = d, steps = 0;
    while (x) { assert(steps++ <= all.length, 'önmagába visszatérő kötés ' + (msg || '')); const f = ET.feedOf(p, x); x = f && f !== 'main' ? ET.find(p, f).dev : null; }
  });
}

t('Minden készüléknek van betápja: másik készülék, főbetáp vagy nincs bekötve', () => {
  const p = unwired(lakas()), [fi1, fi2] = ET.rcds(p), d = byName(p, 'Bojler');
  ET.allDevices(p).filter(x => !isNPE(x)).forEach(x => assert(ET.feedOf(p, x) === 'main' || ET.find(p, ET.feedOf(p, x)), x.type));
  assert.strictEqual(ET.feedOf(p, d), fi2.id); // kötés nélkül a régi szabály: a balra eső FI
  assert(ET.setFeed(p, d.id, fi1.id).ok);
  assert.strictEqual(ET.feedOf(p, d), fi1.id);
  assert.strictEqual(ET.rcdOf(p, d), fi1);
  assert(ET.setFeed(p, d.id, 'main').ok);
  assert.strictEqual(ET.feedOf(p, d), 'main');
  assert.strictEqual(ET.rcdOf(p, d), null);
  assert(ET.setFeed(p, d.id, null).ok);
  assert.strictEqual(ET.feedOf(p, d), null);
  assert.strictEqual(ET.rcdOf(p, d), null);
});

t('Az FI közbeiktatott készülékeken át is megtalálható', () => {
  const p = lakas(), fi1 = ET.rcds(p)[0], d = byName(p, 'Mosógép');
  const k = ET.newDevice('magneskapcsolo', S, '1F'), m = ET.newDevice('almero', S, '1F');
  p.rows[1].push(k, m);
  assert(ET.setFeed(p, d.id, k.id).ok);
  assert.strictEqual(ET.rcdOf(p, d), null); // a mágneskapcsoló még a főbetápról megy
  assert(ET.analyze(p, S).issues.some(i => i.id === d.id && /30 mA/.test(i.title)));
  assert(ET.setFeed(p, k.id, m.id).ok);
  assert(ET.setFeed(p, m.id, fi1.id).ok);
  assert.strictEqual(ET.rcdOf(p, d), fi1);
  assert.deepStrictEqual(ET.upstream(p, d).map(x => x.id), [k.id, m.id, fi1.id, ET.terminalBlocks(p)[0].id]);
  assert(!ET.analyze(p, S).issues.some(i => i.id === d.id && /30 mA/.test(i.title)));
  assert(ET.setFeed(p, m.id, null).ok); // a lánc közepén bontva a kör sincs FI alatt
  assert.strictEqual(ET.rcdOf(p, d), null);
});

t('Kombi után kötött kört a kombi védi', () => {
  const p = lakas(), d = byName(p, 'Mosógép'), kombi = ET.newDevice('kombi', S, '1F');
  p.rows[1].push(kombi);
  assert(ET.setFeed(p, d.id, kombi.id).ok);
  assert.strictEqual(ET.rcdOf(p, d), kombi);
  assert.strictEqual(ET.rcdName(p, kombi, kombi), 'saját (kombi)');
  assert.notStrictEqual(ET.rcdName(p, kombi, d), 'saját (kombi)');
});

t('Önmagába visszatérő és értelmetlen kötés nem hozható létre', () => {
  const p = unwired(lakas()), fi1 = ET.rcds(p)[0], k = ET.newDevice('magneskapcsolo', S, '1F'), v = ET.newDevice('vakfedel', S, '1F');
  p.rows[1].push(k, v);
  const d = byName(p, 'Konyha dugalj'); // sorrend szerint az FI 1 alatt van
  assert(ET.setFeed(p, k.id, d.id).ok);
  const s = JSON.stringify(p);
  [[d.id, d.id], [d.id, k.id], [fi1.id, k.id], [fi1.id, d.id], [d.id, 'nincs'], ['nincs', 'main'], [d.id, undefined], [d.id, v.id], [v.id, 'main']].forEach(([a, b], i) => {
    const r = ET.setFeed(p, a, b);
    assert.strictEqual(r.ok, false, i + '. eset'); assert(r.reason, i + '. eset');
    assert.strictEqual(JSON.stringify(p), s, i + '. eset');
  });
});

t('Mozgatás sem hozhat létre önmagába visszatérő kötést', () => {
  const p = unwired(lakas()), fi1 = ET.rcds(p)[0], d = ET.newDevice('mcb', S, '1F');
  p.rows[0].unshift(d); // nincs tőle balra FI: főbetáp
  assert(ET.setFeed(p, fi1.id, d.id).ok); // kismegszakító az FI előtt
  assert(ET.moveDevice(p, d.id, 1, null).ok); // az FI 1 mellé, tőle jobbra
  assertNoLoop(p);
  assert.strictEqual(ET.feedOf(p, d), 'main');
});

t('Véletlenszerű kötés, mozgatás, másolás és törlés után sincs önmagába visszatérő kötés', () => {
  [p => p, unwired].forEach(prep => ET.TEMPLATES.forEach((tpl, ti) => [1, 2, 3, 4, 5].forEach(seed => {
    const p = prep(full(tpl)), rand = rng(seed * 10 + ti), int = k => Math.floor(rand() * k);
    let ok = 0, no = 0;
    for (let i = 0; i < 1000; i++) {
      const all = ET.allDevices(p), id = all[int(all.length)].id, x = rand();
      if (x < 0.5) { const b = int(all.length + 2); ET.setFeed(p, id, b < all.length ? all[b].id : b === all.length ? 'main' : null).ok ? ok++ : no++; }
      else if (x < 0.8) ET.moveDevice(p, id, int(p.rows.length), all[int(all.length)].id);
      else if (x < 0.9 || all.length < 8) ET.duplicateDevice(p, id);
      else ET.removeDevice(p, id);
      assertNoLoop(p, 'mag: ' + seed + ', ' + i + '. művelet');
    }
    assert(ok > 50 && no > 20, ok + '/' + no);
    const feeds = q => ET.allDevices(q).map(d => ET.feedOf(q, d));
    assert.deepStrictEqual(feeds(ET.normalize(JSON.parse(JSON.stringify(p)), S)), feeds(p));
  })));
});

t('Az FI terhelése a kapcsolatokat követi, közbeiktatott készüléken és másik FI-n át is', () => {
  const p = lakas(), [fi1, fi2] = ET.rcds(p), k = ET.newDevice('magneskapcsolo', S, '1F');
  p.rows[1].push(k); p.meta.simultaneity = 1;
  ET.circuits(p).forEach(c => { c.dev.circuit.power = 0; ET.setFeed(p, c.dev.id, 'main'); });
  const d = byName(p, 'Bojler'); d.circuit.power = 6.9; // 30 A
  const over = f => ET.analyze(p, S).issues.some(i => i.id === f.id && /túlterhelt/.test(i.title));
  fi1.params.In = 25; fi2.params.In = 25;
  assert(!over(fi1) && !over(fi2));
  ET.setFeed(p, d.id, k.id); ET.setFeed(p, k.id, fi1.id);
  assert(over(fi1) && !over(fi2));
  assert.deepStrictEqual(ET.loadsUnder(p, fi1), { L1: 30, L2: 0, L3: 0 });
  ET.setFeed(p, fi1.id, fi2.id); // FI az FI után: az elöl lévőn is átfolyik
  assert(over(fi1) && over(fi2));
  assert.strictEqual(ET.rcdOf(p, d), fi1);
});

t('30 mA-es védelem akkor is megvan, ha a két egymás utáni FI közül az elöl lévő 30 mA-es', () => {
  const p = lakas(), [fi1, fi2] = ET.rcds(p), d = byName(p, 'Mosógép');
  const missing = () => ET.analyze(p, S).issues.some(i => i.id === d.id && /30 mA/.test(i.title));
  fi2.params.idn = 300;
  assert(missing());
  ET.setFeed(p, fi2.id, fi1.id);
  assert(!missing());
});

t('Mentett kötések megnyitáskor megmaradnak, a hibás kötés bontott lesz', () => {
  const p = lakas(), [fi1, fi2] = ET.rcds(p), a = byName(p, 'Bojler'), b = byName(p, 'Klíma'), c = byName(p, 'Mosógép');
  ET.setFeed(p, a.id, fi1.id); ET.setFeed(p, b.id, null); ET.setFeed(p, c.id, 'main');
  const reopen = () => ET.normalize(JSON.parse(JSON.stringify(p)), S);
  let q = reopen();
  assert.deepStrictEqual([a, b, c].map(d => ET.feedOf(q, ET.find(q, d.id).dev)), [fi1.id, null, 'main']);
  assert.strictEqual(JSON.stringify(ET.normalize(JSON.parse(JSON.stringify(q)), S)), JSON.stringify(q));
  // kézzel elrontott fájl: kör a kötésben, nem létező forrás
  fi1.feed = a.id; c.feed = 'nincs';
  ET.analyze(p, S); // javítás nélkül sem akad el
  q = reopen(); assertNoLoop(q);
  assert.deepStrictEqual([fi1, c].map(d => ET.find(q, d.id).dev.feed), [ET.trace(p).feed[fi1.id], 'main']); // vezetékes tervben a vezeték dönt
  const r = JSON.parse(JSON.stringify(p)); delete r.wires; q = ET.normalize(r, S); assertNoLoop(q); assert.strictEqual(ET.find(q, c.id).dev.feed, null); // a vezetékek előtti tervben bontott
  // a visszatérés rejtett is lehet: a forrásnak nincs tárolt kötése, de a helye szerint épp ez az FI védi
  const p2 = unwired(lakas()), f2 = ET.rcds(p2)[1]; f2.feed = byName(p2, 'Bojler').id;
  assertNoLoop(ET.normalize(p2, S));
});

// ---- Régi tervek átalakítása ----
// A várt értékek kézzel, a régi szabály szerint rögzítettek: kör neve -> hányadik FI védi (null: egyik sem)
const reopen = p => ET.normalize(JSON.parse(JSON.stringify(p)), S);
const feedsById = p => new Map(ET.allDevices(p).map(d => [d.id, d.feed]));
const rcdMap = p => {
  const m = {}, fis = ET.rcds(p);
  ET.circuits(p).forEach(c => { const f = ET.rcdOf(p, c.dev); m[c.dev.circuit.name] = !f ? null : f === c.dev ? 'saját' : fis.indexOf(f) + 1; });
  return m;
};
const TEMPLATE_RCDS = {
  lakas1f: {
    'Világítás nappali, konyha': 1, 'Világítás szobák, fürdő': 1, 'Konyha dugalj': 1, 'Nappali, szobák dugalj': 1, 'Fürdő dugalj': 1,
    'Bojler': 2, 'Klíma': 2, 'Mosógép': 2
  },
  haz3f: {
    'Világítás földszint': 1, 'Világítás emelet': 1, 'Kültéri világítás': 1, 'Konyha dugalj 1': 1,
    'Konyha dugalj 2': 2, 'Nappali dugalj': 2, 'Szobák dugalj': 2, 'Fürdő dugalj': 2, 'Kerti dugalj': 2, 'Tűzhely': 2,
    'Bojler': 3, 'Klíma': 3, 'Mosógép, szárító': 3, 'EV-töltő': 4
  }
};
// Régi formátumú terv, ahogy az első változat mentette (nincs benne feed)
const oldPlan = () => {
  const kor = (id, name, rcd, type) => ({ id, type: type || 'mcb', params: { char: 'B', In: 16 }, circuit: { name, ctype: 'dugalj', phase: 'L1', cable: 'NYM-J', cs: 2.5, length: 10, power: 1, rcd, ev6: false } });
  const noRcd = kor('k9', 'mező nélkül'); delete noRcd.circuit.rcd;
  return {
    v: 1, id: 'regi', created: 1, updated: 2, meta: { customer: 'Régi', supply: '1F', mainFuse: 32, simultaneity: 0.5 },
    cabinet: { rows: 3, modules: 18, mount: 'Falon kívüli', ip: 'IP40' }, labor: [],
    rows: [
      [{ id: 'fk', type: 'fokapcsolo', params: {} }, kor('k1', 'auto, FI előtt', 'auto'), { id: 'f1', type: 'fi', params: {} }, kor('k2', 'auto, FI 1 után', 'auto'),
        kor('k3', 'kézzel FI 3', 'f3'), kor('k4', 'nincs FI', 'none'), kor('k5', 'törölt FI', 'torolt')],
      [{ id: 'f2', type: 'fi', params: {} }, kor('k6', 'auto, FI 2 után', 'auto'), { id: 'v', type: 'vakfedel', params: {} }, { id: 'f3', type: 'fi', params: {} },
        kor('k7', 'auto, FI 3 után', 'auto'), kor('k8', 'kézzel FI 1', 'f1'), noRcd, kor('k10', 'kombi', 'auto', 'kombi')],
      [kor('k11', 'auto, FI nélküli sor', 'auto'), kor('k12', 'nem FI-re mutat', 'k1')]
    ]
  };
};
const OLD_RCDS = {
  'auto, FI előtt': null, 'auto, FI 1 után': 1, 'kézzel FI 3': 3, 'nincs FI': null, 'törölt FI': null, 'auto, FI 2 után': 2, 'auto, FI 3 után': 3,
  'kézzel FI 1': 1, 'mező nélkül': 3, 'kombi': 'saját', 'auto, FI nélküli sor': null, 'nem FI-re mutat': null
};
const allStored = p => ET.allDevices(p).forEach(d => assert(d.feed === null || d.feed === 'main' || ET.find(p, d.feed), d.type + ': nincs tárolt kötés'));

t('Átalakítás: a sablonok minden köre a régi FI-jéhez tartozik, kétszer megnyitva is', () => {
  ET.TEMPLATES.forEach(tpl => {
    const p = full(tpl), old = unwired(full(tpl)); // old: az első változattal sablonból mentett terv
    [p, reopen(p), reopen(old)].forEach(q => {
      allStored(q);
      assert.deepStrictEqual(rcdMap(q), TEMPLATE_RCDS[tpl.id]);
      assert.strictEqual(JSON.stringify(reopen(q)), JSON.stringify(q));
    });
  });
});

t('Átalakítás: régi formátumú fájl minden köre a régi FI-jéhez tartozik, kétszer megnyitva is', () => {
  const p = ET.normalize(oldPlan(), S);
  allStored(p);
  assert.deepStrictEqual(rcdMap(p), OLD_RCDS);
  const feed = id => ET.find(p, id).dev.feed;
  assert.deepStrictEqual(['k2', 'k3', 'k4', 'k5', 'k10', 'f1', 'v'].map(feed), ['f1', 'f3', 'main', null, 'main', 'main', null]);
  const q = reopen(p);
  assert.strictEqual(JSON.stringify(q), JSON.stringify(p));
  assert.deepStrictEqual(rcdMap(q), OLD_RCDS);
});

t('Átalakítás után hozzáadott készülék bárhová kerül, bekötetlenül indul, a többi kötés nem változik', () => {
  const p = ET.normalize(oldPlan(), S), feeds = feedsById(p), wires = JSON.stringify(p.wires);
  [['mcb', 'k6'], ['mcb', 'k11'], ['fi', 'f1'], ['mcb', 'f1'], ['kombi', 'k2']].forEach(([type, after]) => { // FI mögé és meglévő körök elé is
    const r = ET.addDevice(p, ET.newDevice(type, S, '1F'), after); assert(r.ok); feeds.set(r.dev.id, null);
    assert.deepStrictEqual(new Map([...feedsById(p)].sort()), new Map([...feeds].sort())); assert.strictEqual(JSON.stringify(p.wires), wires);
  });
  assert.strictEqual(ET.find(p, 'k2').dev.feed, 'f1');
  assert.strictEqual(JSON.stringify(reopen(p)), JSON.stringify(p));
});

t('Hozzáadás: a kijelölt mögé, különben az első sorba, ahol elfér; tele szekrénybe nem', () => {
  const p = lakas2(), mk = type => ET.newDevice(type, S, '1F');
  p.rows[0].push(mk('mcb')); const a = ids(p);
  const m = mk('mcb'), f = mk('fi'); // az 1. sorban 1, a 2. és a 3. sorban 5-5 szabad modul van
  assert(ET.addDevice(p, f, a[0][2]).ok); // 2 modul: az 1. sorban nem fér el
  assert(ET.addDevice(p, m, a[1][0]).ok);
  assert.deepStrictEqual(ids(p), [a[0], [a[1][0], m.id].concat(a[1].slice(1), f.id), a[2]]);
  while (ET.addDevice(p, mk('mcb'), null).ok);
  p.rows.forEach(r => assert.strictEqual(ET.rowUsed(r), 12));
  const s = JSON.stringify(p);
  assert.strictEqual(ET.addDevice(p, mk('mcb'), a[0][2]).ok, false);
  assert.strictEqual(JSON.stringify(p), s);
});

// ---- Mozgatás és törlés hatása a bekötésre ----
const unwiredIssues = p => ET.analyze(p, S).issues.filter(i => /nincs bekötve/.test(i.title));

t('Áthelyezés után minden kör az eredeti FI-jéhez tartozik (kör és FI mozgatása, minden helyre)', () => {
  ET.TEMPLATES.forEach(tpl => {
    const base = full(tpl), feeds = feedsById(base);
    let moved = 0;
    const check = (p, msg) => { assert.deepStrictEqual(feedsById(p), feeds, msg); assert.deepStrictEqual(feedsById(reopen(p)), feeds, msg); };
    ET.allDevices(base).forEach(d => {
      base.rows.forEach((row, r) => row.map(x => x.id).concat(null).forEach(before => {
        const p = JSON.parse(JSON.stringify(base));
        if (ET.moveDevice(p, d.id, r, before).ok) { moved++; check(p, d.type + ' -> ' + r + '. sor'); }
      }));
      [-1, 1].forEach(dir => { const p = JSON.parse(JSON.stringify(base)); while (ET.moveStep(p, d.id, dir).ok) check(p, d.type + ' léptetés'); });
    });
    assert(moved > 100);
  });
  // az eredeti hiba: az FI 1 köre a 3. sorba, az FI 2 mögé téve
  const p = lakas(), [fi1, fi2] = ET.rcds(p), d = byName(p, 'Konyha dugalj');
  assert(ET.moveDevice(p, d.id, 2, null).ok);
  assert(ET.find(p, d.id).r === ET.find(p, fi2.id).r && ET.find(p, d.id).i > ET.find(p, fi2.id).i);
  assert.strictEqual(ET.rcdOf(p, d), fi1);
});

t('FI törlésekor a körei „nincs bekötve” állapotba kerülnek, és az ellenőrzés mindegyiket jelzi', () => {
  ET.TEMPLATES.forEach(tpl => ET.rcds(full(tpl)).forEach((_, k) => {
    const p = npe(full(tpl)), fi = ET.rcds(p)[k], under = ET.circuitsUnder(p, fi).map(c => c.dev), feeds = feedsById(p);
    assert(under.length > 0);
    assert.deepStrictEqual(unwiredIssues(p), []);
    assert.deepStrictEqual(ET.removeDevice(p, fi.id).unwired, under);
    feeds.delete(fi.id); under.forEach(d => feeds.set(d.id, null));
    assert.deepStrictEqual(feedsById(p), feeds); // a többi kötés nem változik
    under.forEach(d => assert.strictEqual(ET.rcdOf(p, d), null));
    const iss = unwiredIssues(p);
    assert.deepStrictEqual(iss.flatMap(named).sort(), under.map(d => d.id).sort());
    iss.forEach(i => assert.strictEqual(i.level, 'error'));
    assert(!JSON.stringify(ET.allDevices(p)).includes(fi.id)); // nem marad hivatkozás a törölt FI-re
    assert.deepStrictEqual(feedsById(reopen(p)), feeds);
    ET.setFeed(p, under[0].id, 'main');
    assert.deepStrictEqual(unwiredIssues(p).flatMap(named).sort(), under.slice(1).map(d => d.id).sort());
  }));
});

t('Kombi vagy közbeiktatott készülék törlésekor a közvetlenül utána kötöttek lesznek bekötetlenek', () => {
  ['kombi', 'magneskapcsolo', 'almero', 'mcb'].forEach(type => {
    const p = npe(lakas()), [fi1, fi2] = ET.rcds(p), d = byName(p, 'Mosógép'), k = ET.newDevice(type, S, '1F');
    p.rows[1].push(k);
    assert(ET.setFeed(p, k.id, fi1.id).ok && ET.setFeed(p, d.id, k.id).ok);
    assert.deepStrictEqual(ET.removeDevice(p, k.id).unwired, [d]);
    assert.strictEqual(d.feed, null);
    assert.deepStrictEqual(unwiredIssues(p).map(i => i.id), [d.id], type);
    // ha az FI kapta innen a betápot: az FI lesz bekötetlen, a körei az FI-n maradnak
    const n2 = ET.circuitsUnder(p, fi2).length, k2 = ET.newDevice(type, S, '1F');
    p.rows[1].push(k2);
    [[d.id, 'main'], [k2.id, 'main'], [fi2.id, k2.id]].forEach(([x, src]) => assert(ET.setFeed(p, x, src).ok));
    assert.deepStrictEqual(ET.removeDevice(p, k2.id).unwired, [fi2]);
    assert.strictEqual(ET.circuitsUnder(p, fi2).length, n2);
    const iss = unwiredIssues(p);
    assert.deepStrictEqual(iss.map(i => i.id), [fi2.id]);
    assert(iss[0].title.startsWith('FI 2') && iss[0].text.includes(n2 + ' kör'));
  });
});

t('Bekötetlen vakfedél nem hiba', () => {
  const p = npe(lakas()); assert(ET.addDevice(p, ET.newDevice('vakfedel', S, '1F'), null).ok);
  assert.deepStrictEqual(unwiredIssues(p), []);
});

// ---- Saját felirat, gyártó, cikkszám, megjegyzés ----
const B16 = 'Kismegszakító B16 1P 6 kA';
const b16s = p => ET.allDevices(p).filter(d => ET.typeOf(d).bom(d.params) === B16);
const lines = (p, s, name = B16) => ET.bom(p, s).items.filter(i => i.name === name);

t('Saját adatok minden készüléktípusnál megmaradnak mentés és újranyitás után, másoláskor is', () => {
  ET.TYPE_ORDER.forEach(type => {
    const p = ET.newProject(S), d = ET.newDevice(type, S, '1F'); p.cabinet.modules = 40; // a legszélesebb készülék másolata is elférjen
    const own = { label: 'Pince <1>', brand: 'Gyártó "A"', article: 'X-1;2', note: 'első sor\nmásodik' };
    assert(ET.addDevice(p, Object.assign(d, own), null).ok);
    assert.deepStrictEqual(ET.ownData(reopen(p).rows[0][0]), own);
    assert.deepStrictEqual(ET.ownData(ET.duplicateDevice(p, d.id).dev), own);
  });
  // régi fájl: nincs ilyen mező; hibás fájl: nem szöveg
  const p = lakas(); assert.deepStrictEqual(ET.ownData(p.rows[0][0]), { label: '', brand: '', article: '', note: '' });
  Object.assign(p.rows[0][0], { label: 12, brand: null, article: { a: 1 } });
  assert.deepStrictEqual(ET.ownData(reopen(p).rows[0][0]), { label: '12', brand: '', article: '', note: '' });
});

t('Felirat: üresen a kör megnevezése, kitöltve a felirat; a kör megnevezése nem változik', () => {
  const p = lakas(), d = byName(p, 'Mosógép');
  assert.strictEqual(ET.labelOf(d), 'Mosógép');
  d.label = ' Mosó '; assert.strictEqual(ET.labelOf(d), 'Mosó'); assert.strictEqual(d.circuit.name, 'Mosógép');
  assert.strictEqual(ET.labelOf(ET.rcds(p)[0]), '');
});

t('Anyagjegyzék: eltérő gyártó vagy cikkszám külön sor, az összes darabszám nem változik', () => {
  const p = lakas(), d = b16s(p), before = ET.bom(p, S);
  assert.strictEqual(d.length, 5);
  Object.assign(d[0], { brand: 'Alfa', article: 'A-16' });
  Object.assign(d[1], { brand: ' alfa ', article: 'a-16' }); // csak írásmódban tér el
  d[2].brand = 'Béta';
  Object.assign(d[3], { brand: 'Alfa', article: 'A-17' });
  assert.deepStrictEqual(lines(p, S).map(i => [i.article, i.qty]), [['Alfa A-16', 2], ['Béta', 1], ['Alfa A-17', 1], ['', 1]]);
  const all = ET.bom(p, S).items, at = all.map((i, k) => i.name === B16 ? k : -1).filter(k => k >= 0);
  assert.strictEqual(at[3] - at[0], 3); // egymás alatt vannak
  assert.strictEqual(all.reduce((s, i) => s + i.qty, 0), before.items.reduce((s, i) => s + i.qty, 0));
  const csv = ET.bomCsv(p, S);
  assert(csv.includes(B16 + ';Alfa A-16;2;db;') && csv.includes(B16 + ';Béta;1;db;') && csv.includes(B16 + ';;1;db;'));
  // felirat és megjegyzés nem bont külön sort
  const q = lakas(); b16s(q).forEach((x, k) => { x.label = 'F' + k; x.note = 'M' + k; });
  assert.deepStrictEqual(ET.bom(q, S), Object.assign(ET.bom(q, S), { items: before.items }));
});

t('Anyagjegyzék: a gyártóval megadott vakfedél is külön sor', () => {
  const p = lakas(), v = ET.newDevice('vakfedel', S, '1F'), blank = lines(p, S, 'Vakfedél')[0].qty; v.params.m = 2;
  assert(ET.addDevice(p, v, null).ok);
  assert.deepStrictEqual(lines(p, S, 'Vakfedél').map(i => i.qty), [blank]);
  v.brand = 'Alfa';
  assert.deepStrictEqual(lines(p, S, 'Vakfedél').map(i => [i.article, i.qty]), [['', blank - 2], ['Alfa', 2]]);
});

t('Árlista: a mentett ár és cikkszám megmarad, a gyártónak saját ára lehet', () => {
  const p = lakas(), d = b16s(p);
  const s = (articles, more) => ET.mergeSettings({ prices: Object.assign({ [B16]: 2000 }, more), articles });
  const get = st => lines(p, st).map(i => [i.article, i.price, !!i.inherited, i.total]);
  const gen = { [B16]: 'Alfa A-16' };
  assert.deepStrictEqual(get(s(gen)), [['Alfa A-16', 2000, false, 10000]]); // gyártó nélkül mint eddig
  assert.strictEqual(lines(p, s(gen))[0].key, B16);
  d[0].brand = 'Alfa';
  assert.deepStrictEqual(get(s(gen)), [['Alfa A-16', 2000, true, 2000], ['Alfa A-16', 2000, false, 8000]]); // ugyanaz a termék
  assert.deepStrictEqual(get(s({})), [['Alfa', 2000, true, 2000], ['', 2000, false, 8000]]);
  d[0].brand = 'Béta'; // más gyártó: nem kaphatja meg az Alfa árát
  assert.deepStrictEqual(get(s(gen)), [['Béta', 0, false, 0], ['Alfa A-16', 2000, false, 8000]]);
  assert.strictEqual(ET.bom(p, s(gen)).missingPrices, ET.bom(lakas(), s(gen)).missingPrices + 1);
  const key = lines(p, s(gen))[0].key;
  assert.deepStrictEqual(get(s(gen, { [key]: 3000 })), [['Béta', 3000, false, 3000], ['Alfa A-16', 2000, false, 8000]]);
});

t('CSV: a beírt szöveg nem töri szét a sort, és nem fut le képletként', () => {
  const p = lakas(), d = b16s(p);
  Object.assign(d[0], { brand: '=HYPERLINK("http://x";"y")', article: '' });
  Object.assign(d[1], { brand: '@a', article: 'b;c' });
  p.meta.customer = '+36 cég'; p.labor.push({ id: 'x', name: 'Kedvezmény', unit: 'db', qty: 1, price: -500, auto: null });
  const csv = ET.bomCsv(p, S);
  assert(csv.includes(';"\'=HYPERLINK(""http://x"";""y"")";1;db;'));
  assert(csv.includes(';"\'@a b;c";1;db;') && csv.includes("Megrendelő;'+36 cég"));
  assert(csv.includes('Kedvezmény;;1;db;-500;-500')); // a negatív szám szám marad
});

t('Vezetékek: minden bekötött készülékhez pontosan egy, az FI-je szerinti csoporttal', () => {
  ET.TEMPLATES.forEach(tpl => {
    const p = full(tpl), before = JSON.stringify(p), w = ET.wires(p), devs = ET.allDevices(p).filter(ET.takesFeed);
    assert.strictEqual(JSON.stringify(p), before);
    assert.deepStrictEqual(w.open, []);
    assert.deepStrictEqual(w.links.map(l => l.to), devs.map(d => d.id));
    w.links.forEach(l => {
      const d = ET.find(p, l.to).dev, rcd = d.type === 'mcb' && ET.rcdOf(p, d), block = ET.terminalBlocks(p)[0].id;
      assert.strictEqual(l.from, ET.feedOf(p, d));
      assert.strictEqual(l.group, rcd ? rcd.id : d.type === 'fi' ? block : 'main');
    });
    assert.deepStrictEqual(w.groups.map(g => g.label), ['L', 'L', ...ET.rcds(p).map((f, i) => String(i + 1))]);
    assert.deepStrictEqual(w.groups.map(g => g.key), ['main', ET.terminalBlocks(p)[0].id, ...ET.rcds(p).map(f => f.id)]);
    assert.deepStrictEqual(w.groups.slice(2).map(g => g.name), ET.rcds(p).map(f => ET.rcdName(p, f)));
  });
});

t('Vezetékek: közbeiktatott készülék, FI az FI után, kombi mint forrás, bekötetlen készülék', () => {
  const p = ET.newProject(S, null), add = type => { const d = ET.newDevice(type, S, '1F'); p.rows[0].push(d); d.feed = 'main'; return d; };
  const [fi1, fi2, k, a, b, c, kombi, e, open, f, vak] = ['fi', 'fi', 'magneskapcsolo', 'mcb', 'mcb', 'mcb', 'kombi', 'mcb', 'magneskapcsolo', 'mcb', 'vakfedel'].map(add);
  vak.feed = null;
  [[fi2, fi1], [k, fi1], [a, k], [b, fi2], [c, 'main'], [e, kombi], [open, null], [f, open]].forEach(([d, s]) => assert(ET.setFeed(p, d.id, s && s.id || s).ok));
  let w = ET.wires(p);
  const by = () => Object.fromEntries(w.links.map(l => [l.to, [l.from, (w.groups.find(g => g.key === l.group) || {}).label]]));
  assert.deepStrictEqual(by(), {
    [fi1.id]: ['main', 'L'], [fi2.id]: [fi1.id, '1'], [k.id]: [fi1.id, '1'], [a.id]: [k.id, '1'], [b.id]: [fi2.id, '2'],
    [c.id]: ['main', 'L'], [kombi.id]: ['main', 'L'], [e.id]: [kombi.id, 'K4'], [f.id]: [open.id, '?']
  });
  assert.deepStrictEqual(w.open, [open]); // a vakfedelet nem kell bekötni, a bekötetlenről táplált kör pedig be van kötve
  assert.strictEqual(w.groups.find(g => g.label === 'K4').name, ET.rcdName(p, kombi, e));
  assert.strictEqual(new Set(w.groups.map(g => g.no)).size, w.groups.length);
  // mozgatás után ugyanazok a kapcsolatok, törölt FI után a körei bekötetlenek
  const before = by(); assert(ET.moveDevice(p, b.id, 1, null).ok); w = ET.wires(p); assert.deepStrictEqual(Object.keys(by()).length, 9);
  assert.strictEqual(by()[b.id][0], before[b.id][0]);
  ET.removeDevice(p, fi2.id); w = ET.wires(p);
  assert.deepStrictEqual(w.open.map(d => d.id).sort(), [open.id, b.id].sort());
  // teljesen bekötetlen FI körei az FI csoportjában maradnak
  ET.setFeed(p, fi1.id, null); w = ET.wires(p);
  assert.strictEqual(by()[a.id][1], '1'); assert(w.open.includes(fi1));
});

const block = p => ET.terminalBlocks(p)[0];
t('Kötés: a forrás önmagában is ellenőrizhető, az ok ugyanaz, mint kötéskor; a bekötetlen készülék hibája megmondja, hol köthető be', () => {
  const p = npe(lakas()), d = ET.circuits(p)[0].dev, vak = ET.newDevice('vakfedel', S, '1F');
  p.rows[1].push(vak); vak.feed = null;
  assert.strictEqual(ET.sourceProblem(p, 'main'), null);
  ET.allDevices(p).filter(x => x !== vak && !isNPE(x)).forEach(x => assert.strictEqual(ET.sourceProblem(p, x.id), null, x.type));
  for (const bad of [vak.id, 'nincs']) {
    const why = ET.sourceProblem(p, bad), feed = d.feed;
    assert(why); assert.deepStrictEqual(ET.setFeed(p, d.id, bad), { ok: false, reason: why }); assert.strictEqual(d.feed, feed);
  }
  const fk = ET.allDevices(p).find(x => x.type === 'fokapcsolo');
  [d, fk].forEach(x => ET.setFeed(p, x.id, null));
  const open = ET.analyze(p, S).issues.filter(i => /nincs bekötve/.test(i.title));
  assert.deepStrictEqual(open.map(i => i.id).sort(), [d.id, fk.id].sort());
  open.forEach(i => assert(/A Szekrény fülön köthető be/.test(i.text)));
});

// ---- Főelosztó kapocs ----
const types = p => p.rows.map(r => r.map(d => d.type));
const titles = p => ET.analyze(p, S).issues.map(i => i.title);

const names = p => ET.terminalBlocks(p).map(d => ET.poleName(d.params));
const P1 = ['L', 'N', 'PE'], P3 = ['L1', 'L2', 'L3', 'N', 'PE'];
t('Főelosztó kapocs: 1F-nél 3, 3F-nél 5 külön készülék, egyenként 2 modul, átállítható és mozgatható', () => {
  const all = supply => ET.poles(supply).map(pole => { const d = ET.newDevice('fokapocs', S, supply); d.params.pole = pole; return d; });
  assert.deepStrictEqual(all('1F').map(d => [ET.poleName(d.params), ET.modulesOf(d)]), P1.map(x => [x, 2]));
  assert.deepStrictEqual(all('3F').map(d => [ET.poleName(d.params), ET.modulesOf(d)]), P3.map(x => [x, 2]));
  assert.deepStrictEqual([1, 3].map(w => { const d = all('1F')[0]; d.params.w = w; return ET.modulesOf(d); }), [1, 3]);
  const p = lakas(), [l, n, pe] = ET.terminalBlocks(p), at = () => [l, n, pe].map(d => [ET.find(p, d.id).r, d.pos]), feeds = feedsById(p);
  assert(ET.placeDevice(p, n.id, 1, 10).ok); assert.deepStrictEqual(at(), [[0, 0], [1, 10], [0, 4]]); assert.deepStrictEqual(feedsById(p), feeds);
  assert.deepStrictEqual(ET.removeDevice(p, n.id).unwired, []); assert.deepStrictEqual(names(p), ['L', 'PE']);
});

t('Főelosztó kapocs: az új terv és a sablonok kapocs, FI-relék sorrendje; vezeték nélkül indulnak, bekötve hibajelzés nélkül', () => {
  const blank = ET.newProject(S, ET.NEW_PLAN);
  assert.deepStrictEqual(types(blank), [['fokapocs', 'fokapocs', 'fokapocs', 'spd'], []]); assert.deepStrictEqual(names(blank), P1);
  assert.deepStrictEqual(ET.terminalBlocks(blank).map(d => d.feed), [null, null, null]); assert.deepStrictEqual(blank.wires, []);
  [['fi', 'fokapcsolo'], ['kombi', 'mcb']].forEach(([a, b]) => {
    const x = ET.newDevice(a, S, '1F'), y = ET.newDevice(b, S, '1F');
    assert(ET.addDevice(blank, x, null).ok && ET.addDevice(blank, y, block(blank).id).ok);
    assert.deepStrictEqual([x.feed, y.feed, blank.wires], [null, null, []]);
  });
  ET.TEMPLATES.forEach(tpl => {
    const p = npe(full(tpl)), k = block(p);
    assert.deepStrictEqual(names(p), p.meta.supply === '3F' ? P3 : P1); assert.strictEqual(p.rows[0][0], k);
    ET.allDevices(p).filter(d => d.type !== 'mcb' && !isNPE(d)).forEach(d => assert.strictEqual(d.feed, d.type === 'fi' ? k.id : 'main', d.type));
    const res = ET.analyze(p, S);
    assert.deepStrictEqual(res.issues, []); assert(res.stats.reservePct >= S.rules.reserve);
  });
});

t('Túlfeszültség-levezető: új tervben alapból benne van; a betáp váltását követi; törlés után nem kerül vissza', () => {
  const p = ET.newProject(S, ET.NEW_PLAN), spd = () => ET.allDevices(p).filter(d => d.type === 'spd'), id = spd()[0].id, start = JSON.stringify(p);
  assert.deepStrictEqual([spd().length, spd()[0].params.poles, spd()[0].pos, ET.needsSpd(p)], [1, '1P+N', 6, false]); assert(!titles(p).includes('Nincs túlfeszültség-védelem'));
  // 12 modulos sorban a 3F levezető a kapcsok mellett már nem fér el: a második sorba kerül
  assert.deepStrictEqual(ET.setSupply(p, '3F').over, []); checkPlaces(p); let f = ET.find(p, id); assert.deepStrictEqual([f.r, f.dev.params.poles], [1, '3P+N']); ET.setSupply(p, '1F'); checkPlaces(p); assert.strictEqual(ET.find(p, id).dev.params.poles, '1P+N');
  // a konkrét gyártmány és a bekötött levezető marad, a vezetéke is
  const q = JSON.parse(start); ET.find(q, id).dev.article = 'X1'; ET.setSupply(q, '3F'); assert.strictEqual(ET.find(q, id).dev.params.poles, '1P+N');
  const w = JSON.parse(start); assert(ET.connect(w, { dev: ET.terminalBlocks(w)[0].id, pt: 'L1' }, { dev: id, pt: 'tL' }).ok); assert.strictEqual(ET.setSupply(w, '3F').cut, 0); assert.strictEqual(ET.find(w, id).dev.params.poles, '1P+N'); assert.strictEqual(w.wires.length, 1);
  assert(ET.removeDevice(p, id).ok); assert.deepStrictEqual([spd().length, ET.needsSpd(p), ET.needsSpd(reopen(p))], [0, false, false]);
  const old = reopen({ ...JSON.parse(start), rows: [ET.terminalBlocks(JSON.parse(start)), []] }); assert.strictEqual(ET.needsSpd(old), true); assert.strictEqual(ET.needsSpd(ET.newProject(S)), false, 'kapocs nélküli tervbe magától nem kerül');
});

t('Fázisok szétosztása: a nagy fogyasztók külön fázison, a terhelés kiegyenlített; a kézi beállítás és a bekötött kör marad; 2P FI körei együtt', () => {
  const p = ET.newProject(S); Object.assign(p.cabinet, { rows: 4, modules: 24 }); while (p.rows.length < 4) p.rows.push([]);
  const add = (name, ctype, power, poles) => { const d = ET.newDevice('mcb', S, '3F'); ET.applyCircuitDefaults(d, ctype, S); d.circuit.name = name; if (power !== undefined) d.circuit.power = power; assert(ET.addDevice(p, d, null).ok); if (poles) ET.setParam(p, d.id, 'poles', poles); return d; };
  const hob = add('Főzőlap', 'tuzhely', 7, '3P'), l1 = add('Fény 1', 'vilagitas'), s = [1, 2, 3, 4].map(i => add('Dugalj ' + i, 'dugalj')), boiler = add('Bojler', 'bojler'), ac = add('Klíma', 'klima'), l2 = add('Fény 2', 'vilagitas'), ph = d => d.circuit.phase;
  assert.deepStrictEqual(ET.spreadPhases(p), { n: 0, kept: 0 }, 'egy fázisnál nincs mit'); ET.setSupply(p, '3F');
  assert.strictEqual(ph(hob), '3F'); assert.notStrictEqual(ph(boiler), ph(ac)); const L = ET.phaseLoads(p), v = Object.values(L); assert((Math.max(...v) - Math.min(...v)) / Math.max(...v) * 100 <= S.rules.asym, JSON.stringify(L)); assert(!titles(p).includes('Fázisaszimmetria'));
  assert.deepStrictEqual(ET.spreadPhases(p), { n: 0, kept: 0 }, 'újra ugyanaz');
  // kézzel beállított kör marad; új kör a legkevésbé terhelt fázisra, a többi nem mozdul
  assert(ET.setPhase(p, s[0].id, 'L3').ok); assert.strictEqual(ET.spreadPhases(p).kept, 1); assert.strictEqual(ph(s[0]), 'L3'); const was = ET.circuits(p).map(c => ph(c.dev)), x = add('Új', 'dugalj'), low = ET.phaseLoads(p); low.L1 -= ET.currentOf(x) * p.meta.simultaneity; ET.spreadPhases(p, [x.id]);
  assert.strictEqual(low[ph(x)], Math.min(...Object.values(low))); assert.deepStrictEqual(ET.circuits(p).filter(c => c.dev !== x).map(c => ph(c.dev)), was);
  // egy 2P FI alá tervezett körök egy fázison
  const fi = ET.newDevice('fi', S, '1F'); assert(ET.addDevice(p, fi, null).ok); s.slice(1).forEach(d => { d.circuit.rcd = fi.id; }); ET.spreadPhases(p); assert.strictEqual(new Set(s.slice(1).map(ph)).size, 1);
  assert.strictEqual(JSON.stringify(reopen(p)), JSON.stringify(p)); ET.setSupply(p, '1F'); assert(ET.circuits(p).filter(c => c.dev !== hob).every(c => ph(c.dev) === 'L1' && !c.dev.circuit.phaseOwn));
  // bekötött kör marad
  const w = ET.newProject(S), f = ET.newDevice('fi', S, '3F'), m = ET.newDevice('mcb', S, '3F'); w.cabinet.modules = 24; ET.setSupply(w, '3F'); [f, m].forEach(d => assert(ET.addDevice(w, d, null).ok)); assert.strictEqual(f.params.poles, '4P');
  assert(ET.connect(w, { dev: f.id, pt: 'bL2' }, { dev: m.id, pt: 'bL' }).ok); const at = ph(m); assert.strictEqual(ET.spreadPhases(w).kept, 1); assert.strictEqual(ph(m), at);
});

t('Betápváltás: az FI, a főkapcsoló, a levezető és az almérő is a betáphoz igazodik; a bekötött és a cikkszámos marad; a sorrend marad', () => {
  const p = ET.newProject(S, ET.NEW_PLAN); p.cabinet.rows = 4; while (p.rows.length < 4) p.rows.push([]); const add = type => { const d = ET.newDevice(type, S, '1F'); assert(ET.addDevice(p, d, null).ok); return d; }, order = () => ET.allDevices(p).filter(d => !/L[23]/.test(d.params.pole)).map(d => d.id);
  const sw = add('fokapcsolo'), fi = add('fi'), c = [add('mcb'), add('mcb')], meter = add('almero'), was = order(); assert.deepStrictEqual(ET.setSupply(p, '3F').over, []); checkPlaces(p);
  assert.deepStrictEqual([sw.params.poles, fi.params.poles, meter.params.ph, ET.allDevices(p).find(d => d.type === 'spd').params.poles], ['4P', '4P', '3F', '3P+N']); assert.deepStrictEqual(order(), was); assert.deepStrictEqual(ET.unmatched(p), []); assert(c.every(d => d.params.poles === '1P'));
  ET.setSupply(p, '1F'); checkPlaces(p); assert.deepStrictEqual([sw.params.poles, fi.params.poles, meter.params.ph], ['2P', '2P', '1F']);
  fi.article = 'X'; assert(ET.connect(p, { dev: ET.terminalBlocks(p)[0].id, pt: 'L1' }, { dev: sw.id, pt: 'tL' }).ok); const n = p.wires.length; ET.setSupply(p, '3F'); assert.strictEqual(p.wires.length, n); assert.deepStrictEqual(ET.unmatched(p).map(d => d.type).sort(), ['fi', 'fokapcsolo']);
});

t('Főelosztó kapocs: a sablonok kör–FI párosítása ugyanaz, mint a kapocs előtt', () => {
  const pairs = ET.TEMPLATES.map(tpl => { const p = full(tpl); return ET.circuits(p).map(c => ET.rcds(p).indexOf(ET.rcdOf(p, c.dev)) + 1).join(''); });
  assert.deepStrictEqual(pairs, ['11111222', '11112222223334']);
});

t('Főelosztó kapocs: a betáp váltását a kapcsok száma és a szélesség követi, készülék és meglévő kötés nem vész el, új kötés nem készül', () => {
  const p = lakas(), feeds = feedsById(p), a = ids(p), start = JSON.stringify(p), k = block(p).id;
  assert.deepStrictEqual(ET.setSupply(p, '3F'), { ok: true, over: [0], cut: 0 }); // 10 + 2 + 2 modul a 12-es sorban
  assert.deepStrictEqual(names(p), P3); checkPlaces(p);
  assert(titles(p).includes('Kifogyott a modulhely'));
  const added = ids(p)[0].slice(1, 3); assert.deepStrictEqual(ids(p), [[k, ...added, ...a[0].slice(1)], a[1], a[2]]);
  added.forEach(id => feeds.set(id, null)); assert.deepStrictEqual(feedsById(p), feeds); assert.strictEqual(JSON.stringify(p.wires), JSON.stringify(JSON.parse(start).wires));
  assert.deepStrictEqual(ET.setSupply(p, '3F').over, []); assert.deepStrictEqual(names(p), P3); // csak az újonnan túltelt sorokat adja vissza
  added.forEach((id, i) => assert(ET.connect(p, { dev: 'main', pt: 'L' + (i + 2) }, { dev: id, pt: 'L' + (i + 2) }).ok));
  assert.deepStrictEqual(ET.setSupply(p, '1F'), { ok: true, over: [], cut: 2 }); // az L2 és az L3 kapocs vezetéke
  assert.strictEqual(JSON.stringify(p), start);
  // oda-vissza váltva akkor sem marad fölös kapocs, ha az új fázisok közül egy sincs, vagy csak az egyik van bekötve
  [0, 1].forEach(k => { ET.setSupply(p, '3F'); ET.phaseSets(p).flat().filter(d => d.params.pole === 'L3').slice(0, k).forEach(d => assert(ET.connect(p, { dev: 'main', pt: 'L3' }, { dev: d.id, pt: 'L3' }).ok));
    assert.deepStrictEqual(ET.setSupply(p, '1F'), { ok: true, over: [], cut: k }); assert.strictEqual(JSON.stringify(p), start); });
  const q = full(ET.TEMPLATES[1]); ET.setSupply(q, '1F');
  ET.circuits(q).forEach(c => assert.strictEqual(c.dev.circuit.phase, 'L1'));
  // kézzel átírt régi fájl: megnyitáskor az egybefüggő kapocs a betáphoz igazodik, a szélesség beállítása marad
  p.meta.supply = '3F'; p.rows[0].splice(0, 3, { id: k, type: 'fokapocs', params: { ph: '1F', w: 1 }, feed: 'main', pos: 0 });
  assert.deepStrictEqual(ET.terminalBlocks(reopen(p)).map(d => [ET.poleName(d.params), ET.modulesOf(d)]), P3.map(x => [x, 1]));
});

t('Főelosztó kapocs: régi tervbe magától nem kerül, a kötése nem változik; felvéve sem', () => {
  const p = ET.normalize(oldPlan(), S), before = JSON.stringify(p);
  assert.strictEqual(ET.terminalBlocks(p).length, 0); assert(!before.includes('fokapocs'));
  const fi = ET.newDevice('fi', S, '1F'); addFed(p, fi, 'k12', 'main'); ET.removeDevice(p, fi.id);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p)), JSON.parse(before));
  const feeds = feedsById(p), k = ET.newDevice('fokapocs', S, '1F'); assert(ET.addDevice(p, k, 'k12').ok);
  assert.strictEqual(k.feed, null); feeds.set(k.id, null);
  assert.deepStrictEqual(feedsById(p), feeds); assert.deepStrictEqual(feedsById(reopen(p)), feeds);
  assert(ET.setFeed(p, k.id, 'main').ok && ET.setFeed(p, 'f1', k.id).ok); assert.strictEqual(ET.rcdOf(p, ET.find(p, 'k2').dev).id, 'f1');
});

t('Főelosztó kapocs: második felvételekor vagy másolásakor a kötések maradnak, az ellenőrzés jelzi, a vezetékek jele eltér', () => {
  [p => ET.duplicateDevice(p, block(p).id), p => ET.addDevice(p, ET.newDevice('fokapocs', S, '3F'), null)].forEach(op => { // mindkettő egy második L1 kapocs
    const p = full(ET.TEMPLATES[1]), first = block(p), feeds = feedsById(p);
    p.cabinet.modules = 30;
    const res = op(p); assert(res.ok);
    assert.strictEqual(res.dev.feed, null); feeds.set(res.dev.id, null); assert.deepStrictEqual(feedsById(p), feeds); assert(ET.setFeed(p, res.dev.id, 'main').ok);
    const iss = ET.analyze(p, S).issues.filter(i => /főelosztó kapocs/.test(i.title));
    assert.deepStrictEqual(iss.map(i => [i.level, i.id]), [['tip', res.dev.id]]);
    const fi = addFed(p, ET.newDevice('fi', S, '3F'), null, res.dev.id);
    const w = ET.wires(p), g = id => w.groups.find(x => x.key === w.links.find(l => l.to === id).group);
    assert.deepStrictEqual([first.id, ET.rcds(p).find(x => x !== fi).id, fi.id].map(id => g(id).label), ['L', 'L', 'L']);
    assert.strictEqual(new Set(w.groups.map(x => x.no)).size, w.groups.length); assert.strictEqual(new Set(w.groups.map(x => x.name)).size, w.groups.length);
  });
});

t('Főelosztó kapocs: a fázis kapcsai együtt egy forrás, közös a kötésük; a nulla és a PE nem forrás, és nem kell bekötni', () => {
  const p = npe(full(ET.TEMPLATES[1])), [l1, l2, l3, n, pe] = ET.terminalBlocks(p), [f1, f2] = ET.rcds(p), fk = ET.allDevices(p).find(d => d.type === 'fokapcsolo');
  assert.deepStrictEqual(ET.phaseSets(p), [[l1, l2, l3]]);
  assert.deepStrictEqual([l1, l2, l3, n, fk].map(d => ET.sourceId(p, d.id)), [l1.id, l1.id, l1.id, n.id, fk.id]); assert.strictEqual(ET.sourceId(p, 'main'), 'main');
  assert(ET.setFeed(p, f1.id, l3.id).ok); assert.strictEqual(f1.feed, l1.id); // bármelyik fázisra kötve ugyanaz a forrás
  const before = JSON.stringify(p);
  [n, pe].forEach(d => { assert(ET.sourceProblem(p, d.id)); assert(/nulla/.test(ET.setFeed(p, f1.id, d.id).reason)); assert(/nulla/.test(ET.setFeed(p, d.id, 'main').reason)); });
  assert(/önmagától/.test(ET.setFeed(p, l2.id, l3.id).reason)); assert(/önmagába/.test(ET.setFeed(p, l2.id, f1.id).reason));
  assert.strictEqual(JSON.stringify(p), before);
  assert(ET.setFeed(p, l2.id, fk.id).ok); assert.deepStrictEqual([l1, l2, l3, n, pe].map(d => d.feed), [fk.id, fk.id, fk.id, null, null]);
  assert(/önmagába/.test(ET.setFeed(p, fk.id, l3.id).reason));
  // bontva: egyetlen hiba szól róla, a körök számával
  assert(ET.setFeed(p, l3.id, null).ok); const open = unwiredIssues(p); assert.strictEqual(open.length, 1); assert.deepStrictEqual(named(open[0]), [l1.id, l2.id, l3.id]); assert(/14 kör/.test(open[0].text));
  assert.deepStrictEqual(ET.wires(p).open, [l1, l2, l3]); assert.strictEqual(ET.feedOf(p, f2), l1.id);
  assert.deepStrictEqual(ET.feedOf(p, reopen(p).rows[0][1]), null);
});

t('Főelosztó kapocs: egyenként felvéve összeáll a készlet; a vezető átállítható, a hiányzó és a többszörös kapcsot az ellenőrzés jelzi', () => {
  const p = ET.normalize(oldPlan(), S), tips = () => ET.analyze(p, S).issues.filter(i => /főelosztó kapocs/.test(i.title)).map(i => i.title); p.cabinet.modules = 40; ET.setSupply(p, '3F'); assert.deepStrictEqual([names(p), tips()], [[], []]);
  const add = () => { const d = ET.newDevice('fokapocs', S, '3F'); d.params.pole = ET.nextPole(p); assert(ET.addDevice(p, d, null).ok); assert.strictEqual(d.feed, null); return d; };
  const l1 = add(); assert.deepStrictEqual(tips(), ['Hiányzó főelosztó kapocs: L2, L3, N, PE']);
  const m = addFed(p, ET.newDevice('fokapcsolo', S, '3F'), null, 'main');
  const [l2, l3, n, pe] = [add(), add(), add(), add()]; assert.deepStrictEqual(ET.phaseSets(p), [[l1, l2, l3]]); assert(ET.setFeed(p, l1.id, m.id).ok);
  assert.deepStrictEqual([l1, l2, l3, n, pe].map(d => [d.params.pole, d.feed]), [['L1', m.id], ['L2', m.id], ['L3', m.id], ['N', null], ['PE', null]]);
  assert.deepStrictEqual(tips(), []); assert.strictEqual(ET.nextPole(p), 'L1');
  const fi = addFed(p, ET.newDevice('fi', S, '1F'), null, l1.id); // 2P, csak az L1-ről
  // fázisból nulla: mint a törlésnél, ami innen kapott betápot, az bekötetlen; vissza fázisra is az marad, magától nem köt vissza
  assert.deepStrictEqual(ET.setPole(p, l1.id, 'N').unwired, [fi]); assert.deepStrictEqual([l1.feed, fi.feed], [null, null]);
  assert.deepStrictEqual(tips(), ['Több azonos főelosztó kapocs: N', 'Hiányzó főelosztó kapocs: L1']);
  const n0 = p.wires.length; assert.deepStrictEqual(ET.setPole(p, l1.id, 'L1').unwired, []); assert.deepStrictEqual([l1.feed, fi.feed, p.wires.length], [null, null, n0]); assert(ET.setFeed(p, l1.id, m.id).ok); assert.deepStrictEqual(ET.phaseSets(p), [[l1, l2, l3]]);
});

t('Főelosztó kapocs: betápváltáskor a saját adatok, a helyek és a szétrakott kapcsok kötése nem vész el', () => {
  const p = ET.newProject(S, ET.NEW_PLAN), [l, n, pe] = ET.terminalBlocks(p); p.cabinet.modules = 18; Object.assign(l, { brand: 'Alfa', article: 'K1' });
  const start = JSON.stringify(p); ET.setSupply(p, '3F'); checkPlaces(p);
  let [l1, l2, l3] = ET.phaseSets(p)[0]; assert.strictEqual(l1, l); assert.deepStrictEqual([l1, l2, l3, n, pe].map(d => d.pos), [0, 2, 4, 6, 8]);
  assert.deepStrictEqual([l2, l3].map(d => [d.brand, d.article, d.label]), [['Alfa', 'K1', undefined], ['Alfa', 'K1', undefined]]);
  ET.setSupply(p, '1F'); assert.strictEqual(JSON.stringify(p), start);
  // saját adattal megjelölt kapocs megmarad, és az ellenőrzés szól róla
  ET.setSupply(p, '3F'); [l1, l2, l3] = ET.phaseSets(p)[0]; l2.note = 'laza csavar'; ET.setSupply(p, '1F'); assert.deepStrictEqual(names(p), ['L', 'L2', 'N', 'PE']); checkPlaces(p);
  assert(ET.analyze(p, S).issues.some(i => i.level === 'error' && i.id === l2.id)); ET.setSupply(p, '3F'); assert.deepStrictEqual(names(p).sort(), [...P3].sort());
  // az L1 törölve, a 4P FI az L2-ről és az L3-ról még kap betápot; az L2-ről megy: 1F-re váltva ez lesz az L, de a megszűnt L2 pont vezetékei bontódnak, magától nem köt át
  const q = full(ET.TEMPLATES[1]), [a, b] = ET.phaseSets(q)[0], fi = ET.rcds(q)[0]; assert.deepStrictEqual(ET.removeDevice(q, a.id).unwired, []); assert.strictEqual(fi.feed, b.id); ET.setFeed(q, fi.id, b.id);
  assert(ET.placeDevice(q, b.id, 2, 16).ok); ET.setSupply(q, '1F'); assert.deepStrictEqual(names(q).sort(), P1); assert.deepStrictEqual([b.feed, fi.feed], [null, null]); assert.strictEqual(b.params.pole, 'L1'); checkPlaces(q);
});

// Az egybefüggő kapoccsal mentett terv: a sablon külön kapcsai helyett egyetlen készülék (a 9/b feladat formátuma)
function oldBlockPlan(i, params, more) {
  const p = JSON.parse(JSON.stringify(full(ET.TEMPLATES[i]))), n = i ? 5 : 3, id = p.rows[0][0].id, w = (params || {}).w || 2;
  delete p.wires; delete p.meta.earthing; p.rows[0].splice(0, n, Object.assign({ id, type: 'fokapocs', params: Object.assign({ ph: i ? '3F' : '1F', w: 2 }, params), feed: 'main', pos: 0 }, more));
  return p;
}
t('A korábbi, egybefüggő kapocs megnyitáskor külön kapcsokra bomlik: ugyanott, ugyanolyan szélesen, a számítás és a többi készülék változatlan', () => {
  [0, 1].forEach(i => {
    const now = full(ET.TEMPLATES[i]), old = oldBlockPlan(i), n = i ? 5 : 3, rest = JSON.stringify(old.rows.flat().slice(1)), p = ET.normalize(JSON.parse(JSON.stringify(old)), S);
    assert.deepStrictEqual(names(p), i ? P3 : P1); assert.strictEqual(block(p).id, old.rows[0][0].id);
    assert.deepStrictEqual(p.rows[0].slice(0, n).map(d => [d.pos, ET.modulesOf(d), d.feed]), ET.poles(p.meta.supply).map((x, k) => [k * 2, 2, /L/.test(x) ? 'main' : null]));
    assert.strictEqual(JSON.stringify(ET.allDevices(p).slice(n)), rest); assert.strictEqual(new Set(ids(p).flat()).size, ids(p).flat().length);
    assert.deepStrictEqual(ET.normalize(JSON.parse(JSON.stringify(old)), S).rows, p.rows); assert.deepStrictEqual(reopen(p).rows, p.rows); // mindig ugyanaz, másodszorra sem változik
    assert.deepStrictEqual(ET.phaseLoads(p), ET.phaseLoads(now)); assert.deepStrictEqual(ET.rcds(p).map(f => ET.loadsUnder(p, f)), ET.rcds(now).map(f => ET.loadsUnder(now, f)));
    assert.deepStrictEqual(ET.analyze(npe(p), S).issues, []); assert.strictEqual(ET.analyze(p, S).stats.free, ET.analyze(now, S).stats.free);
  });
  // a régi szélességek: 1, 1,3 (összesen felfelé kerekítve), 3 modul; a sor közepén álló kapocs ott marad
  [[0, 1, [1, 1, 1]], [1, 1, [1, 1, 1, 1, 1]], [0, 1.3, [2, 1, 1]], [1, 1.3, [2, 2, 1, 1, 1]], [0, 3, [3, 3, 3]]].forEach(([i, w, want]) => {
    const old = oldBlockPlan(i, { w }); old.cabinet.modules = 24; old.rows[0].slice(1).forEach(d => { d.pos += 12; }); old.rows[0][0].pos = 2;
    const p = ET.normalize(old, S), b = ET.terminalBlocks(p); assert.deepStrictEqual(b.map(ET.modulesOf), want); assert.strictEqual(b[0].pos, 2); checkPlaces(p);
    b.slice(1).forEach((d, k) => assert.strictEqual(d.pos, b[k].pos + ET.modulesOf(b[k])));
  });
  // felirat, gyártó, cikkszám minden kapcson, a megjegyzés egyszer; a helyek nélkül mentett, bekötetlen kapocs is
  const own = { label: 'Fő', brand: 'Alfa', article: 'K1', note: 'jegyzet', feed: null }, o = oldBlockPlan(1, {}, own); delete o.rows[0][0].pos; const p = ET.normalize(o, S);
  assert.deepStrictEqual(ET.terminalBlocks(p).map(d => [d.label, d.brand, d.article, d.note, d.feed]), P3.map((x, k) => ['Fő', 'Alfa', 'K1', k ? undefined : 'jegyzet', null]));
  ET.setSupply(p, '1F'); assert.deepStrictEqual(names(p), P1);
  // FI mögött álló második kapocs: a róla menő kör védelme ugyanaz marad
  const two = oldBlockPlan(0), fi = two.rows[1][0].id, c = two.rows[2][1].id; two.cabinet.rows = 4; two.rows.push([{ id: 'kk', type: 'fokapocs', params: { ph: '1F', w: 2 }, feed: fi, pos: 3 }]); two.rows[2][1].feed = 'kk';
  const q = ET.normalize(two, S); assert.strictEqual(ET.rcdOf(q, ET.find(q, c).dev).id, fi); assert.strictEqual(ET.find(q, c).dev.feed, 'kk'); assert.deepStrictEqual(ET.phaseSets(q).length, 2);
});

t('Betáp módja: alapból N + PE, a régi tervekben is; a PEN tárolódik, a számításon nem változtat', () => {
  [ET.newProject(S), ET.newProject(S, ET.NEW_PLAN), ...ET.TEMPLATES.map(x => ET.newProject(S, x)), ET.normalize(oldPlan(), S)].forEach(p => assert.strictEqual(p.meta.earthing, 'N+PE'));
  const p = lakas(), before = ET.analyze(p, S), b = ET.bom(p, S); p.meta.earthing = 'PEN'; assert.strictEqual(reopen(p).meta.earthing, 'PEN');
  assert.deepStrictEqual(ET.analyze(p, S), before); assert.deepStrictEqual(ET.bom(p, S), b); assert(ET.setSupply(p, '3F').ok); assert.strictEqual(p.meta.earthing, 'PEN');
  p.meta.earthing = 'x'; assert.strictEqual(reopen(p).meta.earthing, 'N+PE');
});

t('Főelosztó kapocs: törlésekor az FI-k bekötetlenek lesznek, és az ellenőrzés jelzi', () => {
  const p = npe(lakas()), fis = ET.rcds(p);
  assert.deepStrictEqual(ET.removeDevice(p, block(p).id).unwired, fis);
  assert.deepStrictEqual(unwiredIssues(p).map(i => i.id), fis.map(f => f.id));
});

t('Főelosztó kapocs az anyagjegyzékben: vezetőnként egy darab, külön a kör oldali N és PE síntől; a korábbi közös ár és cikkszám érvényes marad', () => {
  [[0, P1], [1, P3]].forEach(([i, want]) => {
    const p = full(ET.TEMPLATES[i]), qty = name => ET.bom(p, S).items.filter(x => x.name === name).map(x => [x.qty, x.unit]);
    const lines = s => ET.bom(p, ET.mergeSettings(s)).items.filter(x => /^Főelosztó kapocs/.test(x.name));
    assert.deepStrictEqual(lines({}).map(x => [x.name, x.qty, x.unit]), want.map(x => ['Főelosztó kapocs ' + x, 1, 'db']));
    assert.deepStrictEqual([qty('N sín (sorkapocs)'), qty('PE sín (sorkapocs)')], [[[1, 'db']], [[1, 'db']]]);
    want.forEach(x => assert(ET.bomCsv(p, S).includes('Főelosztó kapocs ' + x + ';;1;db;')));
    assert.strictEqual(ET.bom(p, ET.mergeSettings({ prices: { 'Főelosztó kapocs': 100 } })).totals.material, want.length * 100);
    const s = { prices: { 'Főelosztó kapocs': 100, 'Főelosztó kapocs N': 70 }, articles: { 'Főelosztó kapocs': 'Alfa K1' } };
    assert.deepStrictEqual(lines(s).map(x => [x.price, x.article]), want.map(x => [x === 'N' ? 70 : 100, 'Alfa K1']));
    // a régi, gyártóval megadott kapocs saját ára is
    ET.terminalBlocks(p).forEach(d => { d.brand = 'Béta'; }); s.prices[JSON.stringify(['Főelosztó kapocs', 'béta', ''])] = 90;
    assert.deepStrictEqual(lines(s).map(x => [x.price, x.article, !!x.inherited]), want.map(() => [90, 'Béta', false]));
    p.cabinet.modules = 24; ET.duplicateDevice(p, block(p).id); if (p.meta.supply === '1F') assert.strictEqual(lines(s)[0].qty, 2);
  });
});

// ---- Szabad elhelyezés ----
// Üres terv egyetlen sorral, 12 modullal; a készülékek: 'név:szélesség@hely'
const place = p => p.rows.map(r => r.map(d => d.id + '@' + d.pos).join(' '));
function board(...rows) {
  const p = ET.newProject(S); p.cabinet.rows = rows.length;
  p.rows = rows.map(row => row.split(' ').filter(Boolean).map(x => { const [, id, m, pos] = x.match(/(.+):(\d+)@(\d+)/); return { id, type: 'egyeb', params: { name: id, m: +m }, feed: 'main', pos: +pos }; }));
  return p;
}
const dev = (id, m) => ({ id, type: 'egyeb', params: { name: id, m } });

t('Szabad elhelyezés: a sor közepére és végére tett készülék ott marad, mentés és újranyitás után is', () => {
  const p = board('a:2@0 b:1@2', '');
  const at = (r, want, places) => { assert(ET.placeDevice(p, 'b', r, want).ok); assert.deepStrictEqual(place(p), places); assert.deepStrictEqual(place(reopen(p)), places); };
  at(0, 6, ['a@0 b@6', '']); at(0, 11, ['a@0 b@11', '']); at(1, 5, ['a@0', 'b@5']); at(1, 40, ['a@0', 'b@11']); at(1, -3, ['a@0', 'b@0']); at(0, 4.4, ['a@0 b@4', '']);
  assert(ET.placeDevice(p, 'a', 0, 9).ok); assert.deepStrictEqual(place(p), ['b@4 a@9', '']); // a tömb hely szerint rendezett
  assert.deepStrictEqual(ET.spotFor(p, 'a', 0, 9.3), { ok: true, k: 1, pos: 9, stay: true });
  [[0, NaN], [2, 0], [-1, 0]].forEach(([r, x]) => assert.strictEqual(ET.placeDevice(p, 'a', r, x).ok, false));
});

t('Szabad elhelyezés: régi, hely nélküli terv balra tömörítve nyílik, a túltöltött sora is; kétszer megnyitva ugyanaz', () => {
  const p = lakas(); ET.allDevices(p).forEach(d => { delete d.pos; });
  for (let i = 0; i < 9; i++) p.rows[1].push(ET.newDevice('mcb', S, '1F'));
  const q = reopen(p), order = ids(p);
  assert.deepStrictEqual(ids(q), order);
  assert.deepStrictEqual(q.rows.map(r => r.map(d => d.pos)), [[0, 2, 4, 6, 8], [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], [0, 2, 3, 4, 5]]);
  assert.strictEqual(JSON.stringify(reopen(q)), JSON.stringify(q));
  assert.deepStrictEqual(ET.rowLayout(q, 1).slice(-5).map(x => [x.line, x.col]), [[0, 11], [1, 0], [1, 1], [1, 2], [1, 3]]); // 12 fér egy vonalba
});

t('Szabad elhelyezés: hibás, egymásra eső vagy túlnyúló hely a fájlban megnyitáskor rendbe jön', () => {
  const p = board('a:2@0 b:2@1 c:1@30 d:1@30', 'e:2@7'); p.rows[1][0].pos = 'x'; p.rows[1].push(Object.assign(dev('f', 1), { pos: 5 }), Object.assign(dev('g', 1), { pos: 5.5 }));
  assert.deepStrictEqual(place(reopen(p)), ['a@0 b@2 c@10 d@11', 'e@0 f@5 g@6']);
});

t('Szabad elhelyezés: foglalt helyre ejtve csak a szükséges szomszédok mozdulnak, mellette szabad helyre kerül', () => {
  const go = (rows, id, r, want, at) => { const p = board(...rows), res = ET.placeDevice(p, id, r, want, at); return res.ok ? place(p) : null; };
  assert.deepStrictEqual(go(['a:2@0 b:2@6', 'x:2@0'], 'x', 0, 5), ['a@0 x@4 b@6', '']); // b bal felére: elé, tolás nélkül
  assert.deepStrictEqual(go(['a:2@0 b:2@6', 'x:2@0'], 'x', 0, 7), ['a@0 b@6 x@8', '']); // b jobb felére: mögé
  assert.deepStrictEqual(go(['a:2@0 b:1@2 c:1@3 d:1@8', 'x:2@0'], 'x', 0, 1.2), ['a@0 x@2 b@4 c@5 d@8', '']); // két összeérő közé: d a helyén
  assert.deepStrictEqual(go(['a:2@2 b:2@8 c:2@10', 'x:2@0'], 'x', 0, 9.2), ['a@2 b@6 x@8 c@10', '']); // jobbra nincs hely: balra tol
  assert.deepStrictEqual(go(['a:2@0 b:1@2 c:1@3'], 'a', 0, 1.4), ['a@0 b@2 c@3']); // b közepéig nem ért el: marad
  assert.deepStrictEqual(go(['a:2@0 b:1@2 c:1@3'], 'a', 0, 1.6), ['b@0 a@1 c@3']); // helycsere a sorban, c a helyén
  assert.deepStrictEqual(go(['a:6@0 b:5@6', 'x:2@0'], 'x', 0, 3), null); // összesen sincs hely
  assert.deepStrictEqual(go(['a:5@1 b:5@7', 'x:2@4'], 'x', 0, 6), ['a@0 x@5 b@7', '']); // csak szétszórva van hely, éppen elég
});

t('Szabad elhelyezés: léptetés egy modullal, foglalt szomszédnál helycsere, a szélen át a másik sorba', () => {
  const p = board('a:2@0 b:1@4 c:2@5', 'd:1@11'), go = (id, dir, places) => { assert(ET.moveStep(p, id, dir).ok); assert.deepStrictEqual(place(p), places); };
  go('a', 1, ['a@1 b@4 c@5', 'd@11']); go('a', 1, ['a@2 b@4 c@5', 'd@11']);
  go('a', 1, ['b@2 a@3 c@5', 'd@11']); go('a', 1, ['b@2 c@3 a@5', 'd@11']); go('a', -1, ['b@2 a@3 c@5', 'd@11']);
  go('c', 1, ['b@2 a@3 c@6', 'd@11']); for (let i = 7; i <= 10; i++) go('c', 1, ['b@2 a@3 c@' + i, 'd@11']);
  go('c', 1, ['b@2 a@3', 'c@0 d@11']); go('c', -1, ['b@2 a@3 c@10', 'd@11']);
  go('d', -1, ['b@2 a@3 c@10', 'd@10']);
  assert.strictEqual(ET.moveStep(board('a:6@0 b:6@6', 'x:1@0'), 'x', -1).ok, false);
});

t('Szabad elhelyezés: törlés után a többi a helyén marad, a másolat az eredeti mellé kerül', () => {
  const p = board('a:2@0 b:1@4 c:2@8');
  ET.removeDevice(p, 'a'); assert.deepStrictEqual(place(p), ['b@4 c@8']);
  const x = ET.duplicateDevice(p, 'b'); assert.strictEqual(x.packed, null); x.dev.id = 'b2'; assert.deepStrictEqual(place(p), ['b@4 b2@5 c@8']);
  const y = ET.duplicateDevice(p, 'c'); y.dev.id = 'c2'; assert.deepStrictEqual(place(p), ['b@4 b2@5 c@8 c2@10']);
});

t('Szabad elhelyezés: új készülék az első egybefüggő helyre; ha csak szétszórva van hely, összetolja a sort és jelzi', () => {
  const p = board('a:2@1 b:2@4 c:2@7', 'd:1@6 e:3@9');
  const add = (x, after) => { const r = ET.addDevice(p, x, after || null); assert(r.ok); return [r.packed, ...place(p)]; };
  assert.deepStrictEqual(add(dev('x', 3)), [null, 'a@1 b@4 c@7 x@9', 'd@6 e@9']);
  assert.deepStrictEqual(add(dev('y', 6)), [null, 'a@1 b@4 c@7 x@9', 'y@0 d@6 e@9']);
  assert.deepStrictEqual(add(dev('z', 2)), [null, 'a@1 b@4 c@7 x@9', 'y@0 d@6 z@7 e@9']);
  assert.deepStrictEqual(add(dev('w', 2)), [0, 'a@0 b@2 c@4 x@6 w@9', 'y@0 d@6 z@7 e@9']);
  assert.strictEqual(ET.addDevice(p, dev('v', 2), null).ok, false);
  assert.deepStrictEqual(add(dev('u', 1), 'a'), [null, 'a@0 u@2 b@3 c@5 x@7 w@10', 'y@0 d@6 z@7 e@9']); // a kijelölt mögé
  const q = board('a:5@1 b:5@7'), r = ET.addDevice(q, dev('x', 2), 'a'); assert.deepStrictEqual([r.packed, ...place(q)], [0, 'a@0 x@5 b@7']);
});

t('Szabad elhelyezés: szélesedéskor nincs átfedés és túlnyúlás, a túltelt sor jelezve; a tartalék és a vakfedél az üres hellyel számol', () => {
  const p = board('a:2@0 b:2@5 c:2@10'), wide = (id, m) => { const over = ET.reflow(p, () => { ET.find(p, id).dev.params.m = m; }); checkPlaces(p, id); return [over, ...place(p)]; };
  const stats = () => { const r = ET.analyze(p, S); return [r.stats.free, ET.bom(p, S).items.find(x => x.name === 'Vakfedél').qty, r.passed.includes('Minden készülék elfér a szekrényben')]; };
  assert.deepStrictEqual(stats(), [6, 6, true]);
  assert.deepStrictEqual(wide('a', 6), [[], 'a@0 b@6 c@10']); assert.deepStrictEqual(stats(), [2, 2, true]);
  assert.deepStrictEqual(wide('c', 4), [[], 'a@0 b@6 c@8']);
  assert.deepStrictEqual(wide('b', 4), [[0], 'a@0 b@6 c@10']); assert(titles(p).includes('Kifogyott a modulhely'));
  assert.deepStrictEqual(wide('a', 1), [[], 'a@0 b@1 c@5']);
  assert.deepStrictEqual(ET.reflow(p, () => { p.cabinet.modules = 18; }), []); ET.placeDevice(p, 'c', 0, 14); assert.deepStrictEqual(place(p), ['a@0 b@1 c@14']);
  ET.reflow(p, () => { p.cabinet.modules = 12; }); assert.deepStrictEqual(place(p), ['a@0 b@1 c@8']);
  const k = ET.newProject(S, ET.NEW_PLAN); ET.setSupply(k, '3F'); const fi = ET.newDevice('fi', S, '1F'); assert(ET.addDevice(k, fi, null).ok); assert.strictEqual(fi.pos, 10);
});

t('Szabad elhelyezés: 3000 véletlen letétel után sincs átfedés; csak a célhely szomszédai mozdulnak, a szabad helyre tett pontosan ott van', () => {
  const rand = rng(11), int = k => Math.floor(rand() * k), p = board('a:2@0 b:1@3 c:4@6', 'd:1@0 e:3@5', 'f:2@2 g:1@8'); let exact = 0, no = 0;
  for (let i = 0; i < 3000; i++) {
    const all = ET.allDevices(p), d = all[int(all.length)], m = ET.modulesOf(d), r = int(3), want = int(13 - m), before = JSON.parse(JSON.stringify(p.rows)), home = ET.find(p, d.id).r;
    const others = before[r].filter(x => x.id !== d.id), free = others.every(x => x.pos + ET.modulesOf(x) <= want || x.pos >= want + m);
    if (rand() < .2 && all.length < 20) ET.duplicateDevice(p, d.id); else if (rand() < .1 && all.length > 12) ET.removeDevice(p, d.id);
    else {
      const res = ET.placeDevice(p, d.id, r, want); if (!res.ok) { no++; assert.deepStrictEqual(JSON.parse(JSON.stringify(p.rows)), before); continue; }
      const now = ET.find(p, d.id); assert.strictEqual(now.r, r);
      if (free) { exact++; assert.strictEqual(now.dev.pos, want); others.forEach(x => assert.strictEqual(ET.find(p, x.id).dev.pos, x.pos)); }
      before.forEach((row, k) => { if (k !== r) row.forEach(x => { if (x.id !== d.id) assert.strictEqual(ET.find(p, x.id).dev.pos, x.pos, home + ''); }); });
    }
    checkPlaces(p, i + '. lépés');
  }
  assert(exact > 200 && no > 20, exact + ' ' + no);
});

// ---- Kötési lista ----
// Olvasható alak: szakasz → „vezető honnan > hová, hová”; ! = nem jut el a betápig
const listOf = (p, name) => { const at = e => e.dev === 'main' ? 'main' : name(ET.find(p, e.dev).dev); return ET.wiringList(p).sections.map(s => [s.kind + (s.rcd ? ':' + name(s.rcd) : ''), s.rows.map(r => r.kind + ' ' + at(r.from) + ' > ' + r.to.map(at).join(', ') + (r.live ? '' : ' !'))]); };
// Bármilyen tervnél: a lista pontosan a rajz vezetékeit tartalmazza, mindet egyszer; a körök a saját FI-jüknél vannak; a sínek és a bekötetlenek hiánytalanok
function assertListMatches(p, msg) {
  const w = ET.wires(p), list = ET.wiringList(p), dev = id => ET.find(p, id).dev, key = (a, b, k) => [a.dev, a.pt, b.dev, b.pt, k].join('|');
  assert.deepStrictEqual(w.links.map(l => l.to).concat(w.open.map(d => d.id)).sort(), ET.allDevices(p).filter(ET.takesFeed).map(d => d.id).sort(), msg);
  w.links.forEach(l => assert.strictEqual(l.from, ET.feedOf(p, dev(l.to)), msg));
  const rows = list.sections.flatMap(s => s.rows);
  assert.deepStrictEqual(rows.flatMap(r => r.to.map(t => key(r.from, t, r.kind))).sort(), ET.wireMap(p).wires.map(x => key(x.from, x.to, x.kind)).sort(), msg);
  list.sections.forEach(s => {
    const from = s.rows.map(r => r.from.dev + r.from.pt + r.kind); assert.strictEqual(new Set(from).size, from.length, msg); // azonos pontból egy sor
    assert(s.rows.length || (s.rcd && s.rcd.type === 'fi'), msg);
    s.rows.forEach(r => r.to.map(t => dev(t.dev)).forEach(d => {
      const up = ET.upstream(p, d).find(x => ET.typeOf(x).rcd), box = /^(fokapocs|fosorkapocs|npeblokk)$/.test(d.type);
      if (box) assert.strictEqual(s.kind, 'terminals', msg); else if (/^(spd|fi|kombi)$/.test(d.type)) assert(s.kind === d.type || s.kind === 'terminals', msg);
      if (s.kind === 'rcd') assert.strictEqual(up, s.rcd, msg);
      if (s.kind === 'norcd') assert(d.type === 'mcb' && !up, msg);
      if (s.kind === 'other') assert(!d.circuit && !up, msg);
    }));
  });
  const order = ['terminals', 'spd', 'other', 'fi', 'rcd', 'kombi', 'rcd', 'norcd']; let at = 0; list.sections.forEach(s => { while (order[at] !== s.kind) assert(++at < order.length, msg + ': rossz sorrend'); }); // szerelési sorrend
  assert.deepStrictEqual(list.sections.filter(s => s.rcd && s.rcd.type === 'fi').map(s => s.rcd), ET.rcds(p), msg);
  const tines = ET.barMap(p).flatMap(b => b.tines.map(t => [b.bar.id, t.mod, t.state === 'on' ? t.dev + t.pt : t.state === 'free' ? '' : 'ki'].join()));
  assert.deepStrictEqual(list.bars.flatMap(b => [...b.lanes.flatMap(l => l.pts.map(x => [b.bar.id, x.mod, x.dev + x.pt].join())), ...b.free.map(m => [b.bar.id, m, ''].join()), ...b.out.map(t => [b.bar.id, t.mod, 'ki'].join())]).sort(), tines.sort(), msg);
  // ahová fázis nem érkezik és nincs is rákötve semmi, az mind a bekötetlenek közt van
  const open = list.open.map(g => g.dev.id); assert.strictEqual(new Set(open).size, open.length, msg);
  const touched = new Set(ET.wireMap(p).wires.flatMap(x => /^L/.test(x.kind) ? [x.from.dev, x.to.dev] : []).concat(ET.barMap(p).flatMap(b => b.tines.filter(t => t.state === 'on' && /^b?t?L/.test(t.pt)).map(t => t.dev))));
  w.open.filter(d => !touched.has(d.id)).forEach(d => assert(open.includes(d.id), msg + ': ' + d.type + ' hiányzik a bekötetlenek közül'));
}

t('Kötési lista: a sablonokban minden kör a saját FI-je alatt, a többi készülék a betápnál', () => {
  ET.TEMPLATES.forEach(tpl => {
    const p = full(tpl), before = JSON.stringify(p), list = ET.wiringList(p);
    assert.strictEqual(JSON.stringify(p), before); assertListMatches(p);
    const secs = list.sections, to = s => [...new Set(s.rows.flatMap(r => r.to.map(x => x.dev)))].sort(), idsOf = f => ET.allDevices(p).filter(f).map(d => d.id).sort();
    assert.deepStrictEqual(secs.map(s => s.kind), ['terminals', 'spd', 'other', 'fi', ...ET.rcds(p).map(() => 'rcd')]);
    ET.rcds(p).forEach((f, i) => assert.deepStrictEqual([secs[i + 4].rcd, to(secs[i + 4])], [f, ET.circuitsUnder(p, f).map(c => c.dev.id).sort()]));
    assert.deepStrictEqual(secs.slice(0, 4).map(to), [idsOf(d => d.type === 'fokapocs' && !isNPE(d)), idsOf(d => d.type === 'spd'), idsOf(d => !d.circuit && !/^(fokapocs|spd|fi)$/.test(d.type)), idsOf(d => d.type === 'fi')]);
    // a régi tervben csak fázisvezeték van: az N és a PE hiánya a bekötetlenek közt, kapcsonként és készülékenként
    assert.deepStrictEqual(list.open.map(g => [g.dev.type, ET.pointList(g.open)]), [['fokapocs', 'az N'], ['fokapocs', 'a PE'], ['spd', 'a felső PE, az alsó N'], ...ET.rcds(p).map(() => ['fi', 'a felső N'])]); assert.deepStrictEqual(ET.wiringList(npe(p)).open, []); assertListMatches(p);
  });
  assert.deepStrictEqual(ET.wiringList(ET.newProject(S, null)), { sections: [], bars: [], open: [] });
});

t('Kötési lista: közbeiktatott készülék, kombi, FI nélküli, bekötetlen és bekötetlenről táplált kör elkülönül', () => {
  const p = ET.newProject(S, null), names = new Map(), name = d => names.get(d);
  const add = (type, n) => { const d = ET.newDevice(type, S, '1F'); p.rows[0].push(d); d.feed = 'main'; names.set(d, n); return d; };
  const [k, fi1, fi2, ures, m, a, b, c, e, kb, kfi, ka, nyitott, f, x, kx, vak] = [['fokapocs', 'kapocs'], ['fi', 'FI1'], ['fi', 'FI2'], ['fi', 'FI3'], ['magneskapcsolo', 'mágnes'], ['mcb', 'a'], ['mcb', 'b'], ['mcb', 'c'], ['mcb', 'e'], ['kombi', 'kb'], ['kombi', 'kfi'], ['mcb', 'ka'], ['magneskapcsolo', 'nyitott'], ['mcb', 'f'], ['mcb', 'x'], ['kombi', 'kx'], ['vakfedel', 'vak']].map(z => add(...z));
  vak.feed = null;
  [[fi1, k], [fi2, fi1], [ures, k], [m, fi1], [a, m], [b, fi2], [e, k], [kfi, fi1], [ka, kb], [nyitott, null], [f, nyitott], [x, null], [kx, null]].forEach(([d, s]) => assert(ET.setFeed(p, d.id, s && s.id).ok));
  assertListMatches(p);
  assert.deepStrictEqual(listOf(p, name), [
    ['terminals', ['L1 main > kapocs']],
    ['fi', ['L1 kapocs > FI1, FI3', 'L1 FI1 > FI2']],
    ['rcd:FI1', ['L1 FI1 > mágnes', 'L1 mágnes > a']],
    ['rcd:FI2', ['L1 FI2 > b']],
    ['rcd:FI3', []],
    ['kombi', ['L1 main > kb', 'L1 FI1 > kfi']],
    ['rcd:kb', ['L1 kb > ka']],
    ['norcd', ['L nyitott > f !', 'L1 main > c', 'L1 kapocs > e']]
  ]);
  // a végén a bekötetlenek: ahová fázis sem érkezik, és ahol csak az N hiányzik; a bekötetlenről táplált f a nyitott készüléknél jelenik meg
  const open = () => ET.wiringList(p).open.map(g => name(g.dev) + ': ' + ET.pointList(g.open) + (g.none ? ' (semmi)' : ''));
  assert.deepStrictEqual(open(), ['FI1: a felső N', 'FI2: a felső N', 'FI3: a felső N', 'nyitott: a felső L (semmi)', 'kb: a felső N', 'kfi: a felső N', 'kx: a felső L és N (semmi)', 'x: az alsó L (semmi)']);
  // bekötetlen FI: a körei nála maradnak, de látszik, hogy nem kapnak betápot
  ET.setFeed(p, fi1.id, null); assertListMatches(p);
  assert.deepStrictEqual(listOf(p, name).find(s => s[0] === 'rcd:FI1')[1], ['L FI1 > mágnes !', 'L mágnes > a !']); assert(listOf(p, name).find(s => s[0] === 'fi')[1].includes('L FI1 > FI2 !'));
  assert(open().includes('FI1: a felső L és N (semmi)'));
  // bekötetlen kapocs: a róla menő kör sem kap betápot
  ET.setFeed(p, k.id, null); assertListMatches(p);
  assert.deepStrictEqual(listOf(p, name).find(s => s[0] === 'norcd')[1], ['L nyitott > f !', 'L1 main > c', 'L1 kapocs > e !']);
});

t('Kötési lista: 300 véletlen átkötés, mozgatás és törlés után is egyezik a rajzzal', () => {
  const rnd = rng(10), p = full(ET.TEMPLATES[1]), pick = a => a[Math.floor(rnd() * a.length)];
  p.cabinet.modules = 40;
  ['kombi', 'kombi', 'magneskapcsolo', 'almero', 'fokapocs'].forEach(x => addFed(p, ET.newDevice(x, S, '3F'), null, 'main')); assert(ET.addDevice(p, ET.newDevice('vakfedel', S, '3F'), null).ok);
  for (let i = 0; i < 300; i++) {
    const devs = ET.allDevices(p), d = pick(devs), what = rnd();
    if (what < .8) ET.setFeed(p, d.id, pick([null, 'main', pick(devs).id, pick(devs).id, pick(devs).id]));
    else if (what < .95) ET.moveStep(p, d.id, rnd() < .5 ? -1 : 1);
    else if (devs.length > 15) ET.removeDevice(p, d.id);
    assertListMatches(p, i + '. lépés');
  }
});

t('A körlista FI oszlopában más a „nincs FI” és a „nincs bekötve”', () => {
  const p = lakas(), [a, b, c] = ET.circuits(p).map(x => x.dev), k = ET.newDevice('kombi', S, '1F'); addFed(p, k, null, 'main');
  ET.setFeed(p, b.id, 'main'); ET.setFeed(p, c.id, null);
  assert.deepStrictEqual([a, b, c, k].map(d => ET.protectionText(p, d)), ['FI 1', 'nincs FI', 'nincs bekötve', 'saját (kombi)']);
  ET.setFeed(p, a.id, k.id); assert.strictEqual(ET.protectionText(p, a), ET.rcdName(p, k, a));
  ET.setFeed(p, k.id, null); assert.strictEqual(ET.protectionText(p, k), 'saját (kombi), nincs bekötve');
});

// ---- A felhasználó által jóváhagyott, kézzel kiszámolt példák (TERV-bekotes.md, 2026-12-21) ----
// A várt értékek rögzített számok, ne képletből jöjjenek, és csak a felhasználó jóváhagyásával változhatnak.
// Az összevetés a képernyő kerekítésével (ET.fmt, egy tizedes) történik; a záró nullát a program nem írja ki (1,0 → „1”).
const BOJLER = { ctype: 'bojler', power: 2.3, length: 20, cs: 2.5, phase: 'L1' };
const EGYEB = { ctype: 'egyeb', power: 4.6, phase: 'L2' };
const TUZHELY = { ctype: 'tuzhely', power: 11, length: 25, cs: 4 };
const shown = o => Object.keys(o).map(k => ET.fmt(o[k]));
// Terv a megadott egyidejűséggel, egy FI-vel; circuits: [kör adatai, az FI alatt van-e, készülék adatai]
function approved(supply, k, circuits) {
  const p = ET.newProject(S), add = d => { return addFed(p, d, null, 'main'); };
  p.cabinet = Object.assign(p.cabinet, { rows: 2, modules: 24 }); p.rows = [[], []];
  ET.setSupply(p, supply); p.meta.simultaneity = k;
  const fi = ET.newDevice('fi', S, supply); fi.params.poles = supply === '3F' ? '4P' : '2P'; add(fi);
  const devs = circuits.map(([circuit, underFi, params]) => {
    const d = ET.newDevice('mcb', S, supply);
    Object.assign(d.circuit, circuit); Object.assign(d.params, { poles: circuit === TUZHELY ? '3P' : '1P' }, params); add(d);
    assert(ET.setFeed(p, d.id, underFi ? fi.id : 'main').ok);
    return d;
  });
  return { p, fi, devs };
}
const approved1F = k => approved('1F', k, [[BOJLER, true], [EGYEB, false]]);
const approved3F = k => approved('3F', k, [[TUZHELY, true], [BOJLER, true], [EGYEB, false]]);

t('Jóváhagyott példa, áram: 1F bojler 10 A, 3F tűzhely 15,9 A', () => {
  assert.strictEqual(ET.fmt(ET.currentOf(approved1F(0.5).devs[0])), '10');
  assert.strictEqual(ET.fmt(ET.currentOf(approved3F(0.5).devs[0])), '15,9');
});

t('Jóváhagyott példa, feszültségesés: 1F bojler 1,6 %, 3F tűzhely 1,0 %', () => {
  assert.strictEqual(ET.fmt(ET.vdrop(approved1F(0.5).devs[0])), '1,6');
  assert.strictEqual(ET.fmt(ET.vdrop(approved3F(0.5).devs[0])), '1');
});

t('Jóváhagyott példa, fázisterhelés: 1F 15 A, 3F 12,9 / 17,9 / 7,9 A', () => {
  const a = approved1F(0.5).p, b = approved3F(0.5).p;
  assert.deepStrictEqual(shown(ET.phaseLoads(a)), ['15', '0', '0']);
  assert.deepStrictEqual(shown(ET.phaseLoads(b)), ['12,9', '17,9', '7,9']);
  assert.deepStrictEqual([a, b].map(p => ET.fmt(ET.analyze(p, S).stats.maxPhase)), ['15', '17,9']);
});

t('Jóváhagyott példa, FI-terhelés: 1F 5 A, 3F 12,9 / 7,9 / 7,9 A', () => {
  const a = approved1F(0.5), b = approved3F(0.5);
  assert.deepStrictEqual(shown(ET.loadsUnder(a.p, a.fi)), ['5', '0', '0']);
  assert.deepStrictEqual(shown(ET.loadsUnder(b.p, b.fi)), ['12,9', '7,9', '7,9']);
});

t('Jóváhagyott példa, anyagösszesítő: 1F 31 500 / 40 005 Ft, 3F 79 500 / 100 965 Ft', () => {
  // devices: [típus, pólus, darab, egységár]; minden más tétel ár nélküli
  function totals(supply, devices) {
    const p = ET.newProject(S), prices = {};
    p.cabinet.modules = 24; ET.setSupply(p, supply);
    p.labor.find(l => l.auto === 'circuits').price = 5000;
    devices.forEach(([type, poles, qty, price]) => {
      for (let i = 0; i < qty; i++) {
        const d = ET.newDevice(type, S, supply); d.params.poles = poles; assert(ET.addDevice(p, d, null).ok);
        prices[ET.typeOf(d).bom(d.params)] = price;
      }
    });
    const { net, gross } = ET.bom(p, ET.mergeSettings({ prices, vat: 27 })).totals;
    return [net, gross];
  }
  assert.deepStrictEqual(totals('1F', [['fi', '2P', 1, 12000], ['mcb', '1P', 3, 1500]]), [31500, 40005]);
  assert.deepStrictEqual(totals('3F', [['fi', '4P', 2, 18000], ['mcb', '1P', 5, 1500], ['mcb', '3P', 1, 6000]]), [79500, 100965]);
});

t('Szabály: az egyidejűség csak a fázis-, a főbiztosító- és az FI-terhelésre hat, a kábel és a kismegszakító ellenőrzésére nem', () => {
  // Szándékosan hibás körök: a kismegszakító nagyobb a kábelnél, illetve kisebb a teljes áramnál, de nagyobb a felezettnél
  const bad = {
    '1F': [[BOJLER, true, { In: 25 }], [BOJLER, true, { In: 6 }], [EGYEB, false]],
    '3F': [[TUZHELY, true, { In: 32 }], [TUZHELY, true, { In: 10 }], [BOJLER, true], [EGYEB, false]]
  };
  const isLoad = i => /^Főbiztosító |^FI 1 túlterhelt|^Fázisaszimmetria/.test(i.title);
  for (const supply of ['1F', '3F']) {
    const [half, full] = [0.5, 1].map(k => {
      const x = approved(supply, k, bad[supply]); x.p.meta.mainFuse = 32; x.fi.params.In = supply === '1F' ? 16 : 25;
      const issues = ET.analyze(x.p, S).issues, at = id => x.devs.findIndex(d => d.id === id);
      return {
        circuits: x.devs.map(d => [ET.currentOf(d), ET.vdrop(d)]),
        checks: issues.filter(i => !isLoad(i)).map(i => [i.level, i.title, i.text, at(i.id)]),
        load: issues.filter(isLoad).map(i => i.title), phases: ET.phaseLoads(x.p), under: ET.loadsUnder(x.p, x.fi)
      };
    });
    assert.deepStrictEqual(half.circuits, full.circuits);
    assert.deepStrictEqual(half.checks, full.checks);
    assert(half.checks.some(c => /kábel túl vékony/.test(c[1]) && c[3] === 0), supply);
    assert(half.checks.some(c => /a terhelés nagyobb a kismegszakítónál/.test(c[1]) && c[3] === 1), supply);
    for (const key of ['phases', 'under']) for (const L of ['L1', 'L2', 'L3']) assert(Math.abs(full[key][L] - 2 * half[key][L]) < 1e-9);
    const over = x => ['Főbiztosító túlterhelve', 'FI 1 túlterhelt'].map(s => x.load.includes(s));
    assert.deepStrictEqual([over(half), over(full)], [[false, false], [true, true]], supply);
  }
});

t('Szabály: a feszültségesés 0,0225 Ω·mm²/m értékkel számol (0,0175-tel 1,2 % és 0,8 % lenne)', () => {
  // A jóváhagyott példák több tizedessel, hogy a fajlagos ellenállás kis eltérése is kiderüljön
  assert.strictEqual(ET.vdrop(approved1F(0.5).devs[0]).toFixed(3), '1.565');
  assert.strictEqual(ET.vdrop(approved3F(0.5).devs[0]).toFixed(3), '0.967');
});

// ---- Szélességek a felhasználó táblázata szerint (TERV-bekotes.md 14/b, 2026-12-22) ----
// [típus, adatok, mm, modul]: rögzített számok, ne a js/data.js-ből jöjjenek
const WIDTHS = [
  ['mcb', { poles: '1P' }, 18, 1], ['mcb', { poles: '2P' }, 36, 2], ['mcb', { poles: '3P' }, 54, 3], ['mcb', { poles: '4P' }, 72, 4],
  ['kombi', { poles: '1P+N' }, 36, 2], ['kombi', { poles: '3P+N' }, 72, 4], ['fi', { poles: '2P' }, 36, 2], ['fi', { poles: '4P' }, 72, 4],
  ['spd', { poles: '1P+N' }, 70, 4], ['spd', { poles: '3P+N' }, 140, 8],
  ['fokapcsolo', { poles: '1P' }, 18, 1], ['fokapcsolo', { poles: '2P' }, 36, 2], ['fokapcsolo', { poles: '3P' }, 54, 3], ['fokapcsolo', { poles: '4P' }, 72, 4],
  ['impulzusrele', {}, 18, 1], ['fazisjelzo', {}, 18, 1], ['jelzolampa', {}, 18, 1],
  ['magneskapcsolo', { contacts: '2 záró', In: 25 }, 36, 2], ...['4 záró', '2 záró + 2 bontó'].flatMap(contacts => [25, 40, 63].map(In => ['magneskapcsolo', { contacts, In }, 72, 4])),
  ['csengotrafo', {}, 72, 4], ['idokapcsolo', { kind: 'digitális' }, 54, 3], ['idokapcsolo', { kind: 'analóg' }, 54, 3], ['idokapcsolo', { kind: 'digitális, 1 modulos' }, 18, 1], ['csengo', {}, 18, 1], ['alkonykapcsolo', {}, 45, 3], ['dindugalj', {}, 54, 3],
  ['almero', { ph: '1F' }, 18, 1], ['almero', { ph: '3F', In: 63 }, 90, 5], ['almero', { ph: '3F', In: 125 }, 105, 6], ['atkapcsolo', {}, 105, 6],
  ['fosorkapocs', {}, 176, 10], ['fokapocs', {}, 36.5, 2], ['npeblokk', {}, 276, 16]
];
const widthPlan = (v, devs, modules = 24) => ({ v, id: 'w', meta: { supply: '3F' }, cabinet: { rows: devs.length, modules }, rows: devs });

t('Szélesség: a táblázat minden sora, új készülékként hozzáadva', () => {
  WIDTHS.forEach(([type, params, mm, m]) => {
    const p = ET.newProject(S), d = ET.newDevice(type, S, '1F'), msg = type + ' ' + JSON.stringify(params); p.cabinet.modules = 18;
    assert(ET.addDevice(p, d, null).ok); Object.keys(params).forEach(k => assert(ET.setParam(p, d.id, k, params[k]).ok));
    assert.strictEqual(ET.modulesOf(d), m, msg); assert.strictEqual(ET.toModules(mm), m, msg); assert(JSON.stringify(ET.WIDTH_MM[type]).includes(String(mm)), msg);
    assert(ET.TYPE_ORDER.includes(type), msg); assert.strictEqual(ET.modulesOf(reopen(p).rows[0][0]), m, msg);
    const f = ET.TYPES[type].fields; Object.keys(params).forEach(k => { const o = f.find(x => x.key === k).options; assert((typeof o === 'function' ? o(d.params) : o).some(x => (x.v === undefined ? x : x.v) === params[k]), msg + ' nem választható'); });
  });
  // alapból, ahogy a készülékválasztóból bekerül
  const def = supply => type => ET.modulesOf(ET.newDevice(type, S, supply)), all = ['mcb', 'fi', 'kombi', 'spd', 'fokapcsolo', 'almero', 'magneskapcsolo', 'csengotrafo', 'idokapcsolo'];
  assert.deepStrictEqual(all.map(def('1F')), [1, 2, 2, 4, 2, 1, 2, 4, 3]); assert.deepStrictEqual(all.map(def('3F')), [1, 4, 2, 8, 4, 5, 2, 4, 3]);
  // amire a táblázatban nincs sor, az a korábbi értéken marad
  const other = (type, params) => ET.modulesOf({ type, params });
  assert.deepStrictEqual([other('mcb', { poles: '1P+N' }), other('lepcsohazi', {}), ...[15, 30, 60, 100].map(w => other('tapegyseg', { w })), ...[['2 záró', 20], ['2 záró', 40], ['4 záró', 20]].map(([contacts, In]) => other('magneskapcsolo', { contacts, In }))], [2, 1, 2, 3, 4, 6, 1, 3, 2]);
});

t('Főkapcsoló kivitele: a forgókaros 3P 90 mm, más pólusszámnál a billenőkaros szélessége marad; hiánya billenőkarost jelent; az anyagjegyzékben szerepel', () => {
  const m = (poles, style) => ET.modulesOf({ type: 'fokapcsolo', params: { poles, In: 40, ...(style && { style }) } }), all = ['1P', '2P', '3P', '4P'];
  assert.deepStrictEqual(all.map(x => m(x)), [1, 2, 3, 4]); assert.deepStrictEqual(all.map(x => m(x, 'billenőkaros')), [1, 2, 3, 4]); assert.deepStrictEqual(all.map(x => m(x, 'forgókaros')), [1, 2, 5, 4]); assert.strictEqual(ET.toModules(90), 5);
  // régi terv: a mező nem kerül bele, a méret és a megnevezés nem változik
  [1, 2].forEach(v => { const d = ET.normalize(widthPlan(v, [[{ id: 'k', type: 'fokapcsolo', params: { poles: '3P', In: 63 } }]]), S).rows[0][0]; assert.deepStrictEqual(d.params, { poles: '3P', In: 63 }); assert.strictEqual(ET.modulesOf(d), 3); assert.strictEqual(d.width, undefined); });
  // átállításkor a szélesség követi, a pontok maradnak, a kézzel állított szélesség is
  const p = ET.newProject(S), d = ET.newDevice('fokapcsolo', S, '3F'), bom = () => ET.bom(p, S).items.map(x => x.name).filter(x => /^Főkapcsoló/.test(x)); p.cabinet.modules = 18; assert(ET.addDevice(p, d, null).ok); ET.setParam(p, d.id, 'poles', '3P'); const pts = ET.pointsOf(p, d).map(x => x.id);
  assert.deepStrictEqual(bom(), ['Főkapcsoló 3P 40 A']); assert(ET.setParam(p, d.id, 'style', 'forgókaros').ok); assert.strictEqual(ET.modulesOf(ET.find(reopen(p), d.id).dev), 5); assert.deepStrictEqual(ET.pointsOf(p, d).map(x => x.id), pts); assert.deepStrictEqual(bom(), ['Főkapcsoló 3P 40 A forgókaros']);
  ET.setParam(p, d.id, 'style', 'billenőkaros'); assert.strictEqual(ET.modulesOf(d), 3); assert.deepStrictEqual(bom(), ['Főkapcsoló 3P 40 A']); ET.setWidth(p, d.id, 4); ET.setParam(p, d.id, 'style', 'forgókaros'); assert.strictEqual(ET.modulesOf(d), 4);
});

t('Szélesség: készülékenként átállítható; pólus vagy kivitel váltásakor a táblázatot követi, ha nincs kézzel átállítva', () => {
  const p = ET.newProject(S), d = ET.newDevice('spd', S, '3F'), n = ET.newDevice('mcb', S, '3F'); p.cabinet.modules = 18; assert(ET.addDevice(p, d, null).ok && ET.addDevice(p, n, null).ok);
  const m = () => { checkPlaces(p); assert.strictEqual(ET.modulesOf(ET.find(reopen(p), d.id).dev), ET.modulesOf(d)); return [ET.modulesOf(d), n.pos]; };
  assert.deepStrictEqual(m(), [8, 8]);
  ET.setParam(p, d.id, 'poles', '1P+N'); assert.strictEqual(m()[0], 4); ET.setParam(p, d.id, 'poles', '3P+N'); assert.deepStrictEqual(m(), [8, 8]);
  assert(ET.setWidth(p, d.id, 4).ok); assert.strictEqual(m()[0], 4); // a felhasználó saját, 4 modulos 3P+N levezetője
  ET.setParam(p, d.id, 'poles', '1P+N'); ET.setParam(p, d.id, 'poles', '3P+N'); assert.strictEqual(m()[0], 4);
  assert.strictEqual(ET.modulesOf(ET.duplicateDevice(p, d.id).dev), 4);
  ET.setWidth(p, d.id, 0); assert.strictEqual(m()[0], 8); assert.strictEqual('width' in d, false);
  // hibás érték a fájlban: az alapszélesség marad; a saját szélességmezős készülékeknél nincs külön átállítás
  ['x', -1, 2.5, 99, null].forEach(w => { const q = JSON.parse(JSON.stringify(p)); q.rows[0][0].width = w; assert.strictEqual(ET.modulesOf(ET.normalize(q, S).rows[0][0]), 8, String(w)); });
  const k = ET.newDevice('vakfedel', S, '3F'); p.rows[1].push(k); assert.strictEqual(ET.setWidth(p, k.id, 3).ok, false);
});

t('Szélesség: a korábban mentett terv készülékei a mostani szélességüket és helyüket megtartják, többször megnyitva is', () => {
  // [típus, adatok, szélesség a táblázat előtt]; a sor tele van, a táblázat szerint nem férne el
  const OLD = [
    [['spd', { cls: 'T2', poles: '3P+N' }, 4], ['spd', { cls: 'T2', poles: '1P+N' }, 2], ['csengotrafo', { v: '8 V' }, 2], ['almero', { ph: '1F', mid: 'igen' }, 2], ['almero', { ph: '3F', mid: 'igen' }, 4], ['idokapcsolo', { kind: 'analóg' }, 1], ['idokapcsolo', { kind: 'digitális' }, 2], ['magneskapcsolo', { In: 20, contacts: '2 záró' }, 1]],
    [['magneskapcsolo', { In: 25, contacts: '2 záró' }, 1], ['magneskapcsolo', { In: 25, contacts: '4 záró' }, 2], ['magneskapcsolo', { In: 40, contacts: '2 záró' }, 3], ['magneskapcsolo', { In: 63, contacts: '2 záró + 2 bontó' }, 3], ['kombi', { poles: '1P+N', In: 16 }, 2], ['mcb', { poles: '1P+N', In: 16 }, 2], ['fi', { poles: '4P' }, 4], ['impulzusrele', {}, 1]]
  ];
  const make = v => { let n = 0; return widthPlan(v, OLD.map(row => { let pos = 0; return row.map(([type, params, m]) => { const d = { id: 'd' + n++, type, params, feed: 'main', pos }; pos += m; return d; }); }), 18); };
  const look = p => p.rows.map(r => r.map(d => [d.type, ET.modulesOf(d), d.pos]));
  const want = OLD.map(r => { let pos = 0; return r.map(([type, , m]) => { pos += m; return [type, m, pos - m]; }); });
  for (const v of [1, undefined]) {
    const raw = make(v), p = ET.normalize(JSON.parse(JSON.stringify(raw)), S);
    assert.deepStrictEqual(look(p), want); assert.strictEqual(p.v, 3); assert(!titles(p).includes('Kifogyott a modulhely'));
    assert.deepStrictEqual(ET.normalize(JSON.parse(JSON.stringify(raw)), S).rows, p.rows);
    let q = p; for (let i = 0; i < 3; i++) { q = reopen(q); assert.strictEqual(JSON.stringify(q), JSON.stringify(p)); }
    ET.allDevices(p).forEach((d, i) => { Object.keys(raw.rows.flat()[i].params).forEach(k => assert.strictEqual(d.params[k], raw.rows.flat()[i].params[k])); });
    assert.strictEqual(ET.typeOf(p.rows[0][4]).bom(p.rows[0][4].params), 'Almérő 3F MID'); // a saját árlista tétele is ugyanaz
  }
  assert.strictEqual(ET.modulesOf(ET.normalize(make(2), S).rows[0][0]), 8); // az új tervre ez nem vonatkozik
  // régi tervben a kivitel váltásakor már a táblázat szerinti, más adat átírásakor marad; a kézzel állított is marad
  const p = ET.normalize(make(1), S), [a, b] = p.rows[0]; p.cabinet.modules = 40;
  ET.setParam(p, a.id, 'cls', 'T1+T2'); assert.strictEqual(ET.modulesOf(a), 4); ET.setParam(p, a.id, 'poles', '1P+N'); ET.setParam(p, a.id, 'poles', '3P+N'); assert.strictEqual(ET.modulesOf(a), 8);
  ET.setWidth(p, b.id, 2); ET.setParam(p, b.id, 'poles', '3P+N'); assert.strictEqual(ET.modulesOf(b), 2);
  const add = ET.newDevice('csengotrafo', S, '3F'); assert(ET.addDevice(p, add, null).ok); assert.strictEqual(ET.modulesOf(ET.find(reopen(p), add.id).dev), 4); // régi tervbe felvett új készülék
});

t('Szélesség: ami egy sorba nem fér be, nem kerül a szekrénybe, és az üzenet megmondja, miért', () => {
  const p = lakas(), d = ET.newDevice('npeblokk', S, '1F'), before = JSON.stringify(p);
  assert.strictEqual(ET.addDevice(p, d, null).ok, false); assert.strictEqual(JSON.stringify(p), before);
  assert(/16 modul széles.*csak 12 modul fér.*legalább 16/.test(ET.roomProblem(p, d))); assert(/^Nincs elég hely/.test(ET.roomProblem(p, ET.newDevice('spd', S, '3F'))));
  assert.strictEqual(ET.roomProblem(p, ET.newDevice('mcb', S, '1F')), null);
  ET.reflow(p, () => { p.cabinet.rows = 4; p.cabinet.modules = 18; p.rows.push([]); }); assert.strictEqual(ET.roomProblem(p, d), null); assert(ET.addDevice(p, d, null).ok); assert.strictEqual(ET.find(p, d.id).r, 3);
});

t('Az új pólusszámok a meglévő szabályok szerint számolnak: 4P és 3P+N háromfázisú, 2P egyfázisú', () => {
  const plan = (type, poles, supply = '3F') => {
    const p = ET.newProject(S), d = ET.newDevice(type, S, supply); p.cabinet.modules = 24; ET.setSupply(p, supply); p.meta.simultaneity = 1; assert(ET.addDevice(p, d, null).ok);
    Object.assign(d.circuit, TUZHELY, { phase: 'L2' }); d.params.In = 20; ET.setParam(p, d.id, 'poles', poles); return { p, d };
  };
  const look = ({ p, d }) => [ET.is3P(d), d.circuit.phase, ET.fmt(ET.currentOf(d)), ET.fmt(ET.vdrop(d)), ...shown(ET.phaseLoads(p))];
  const three = [true, '3F', '15,9', '1', '15,9', '15,9', '15,9'], one = [false, 'L2', '47,8', '5,8', '0', '47,8', '0'];
  [['mcb', '3P'], ['mcb', '4P'], ['kombi', '3P+N']].forEach(([type, poles]) => assert.deepStrictEqual(look(plan(type, poles)), three, type + poles));
  [['mcb', '1P'], ['mcb', '1P+N'], ['mcb', '2P'], ['kombi', '1P+N']].forEach(([type, poles]) => assert.deepStrictEqual(look(plan(type, poles)), one, type + poles));
  const x = plan('mcb', '4P'); ET.setParam(x.p, x.d.id, 'poles', '2P'); assert.strictEqual(x.d.circuit.phase, 'L1');
  // a kábel háromfázisú terhelhetősége: 2,5 mm² 20 A-ig (2 terhelt érnél 23 A)
  const thin = (type, poles) => { const { p, d } = plan(type, poles); d.circuit.cs = 2.5; d.params.In = 22; return titles(p).some(x => /kábel túl vékony/.test(x)); };
  assert.deepStrictEqual([['mcb', '3P'], ['mcb', '4P'], ['kombi', '3P+N'], ['mcb', '2P'], ['kombi', '1P+N']].map(x => thin(...x)), [true, true, true, false, false]);
  // 1 fázisú betápnál hiba, 2 pólusú FI alatt is
  const wrong = (type, poles) => titles(plan(type, poles, '1F').p).includes('3 fázisú készülék 1 fázisú betápnál');
  assert.deepStrictEqual([['mcb', '3P'], ['mcb', '4P'], ['kombi', '3P+N'], ['mcb', '2P'], ['kombi', '1P+N']].map(x => wrong(...x)), [true, true, true, false, false]);
  const { p, d } = plan('mcb', '4P'), fi = ET.newDevice('fi', S, '1F'); ET.addDevice(p, fi, null); ET.setFeed(p, d.id, fi.id); assert(titles(p).some(x => /2 pólusú FI több fázison/.test(x)));
});

t('Az új készülékek a számításokat nem befolyásolják, az anyagjegyzékben szerepelnek; az N/PE blokknak nem kell betáp', () => {
  const p = npe(full(ET.TEMPLATES[1])), before = ET.analyze(p, S), fi = ET.rcds(p)[0], loads = ET.loadsUnder(p, fi), added = {};
  ET.reflow(p, () => { p.cabinet.modules = 60; });
  ['dindugalj', 'jelzolampa', 'atkapcsolo', 'fosorkapocs', 'npeblokk', 'almero'].forEach(type => { const d = added[type] = ET.newDevice(type, S, '3F'); if (type === 'npeblokk') { assert(ET.addDevice(p, d, null).ok); assert.strictEqual(d.feed, null); } else addFed(p, d, null, 'main'); });
  // a szabály nélküli készülékek N pontja csak javaslat; a sorkapcsok N és PE pontja kötelező, mert a betáp ide érkezik
  let after = ET.analyze(p, S); assert.deepStrictEqual(after.issues.map(i => [i.level, named(i)]), [['error', [added.fosorkapocs.id]], ['error', [added.npeblokk.id]], ['tip', ['dindugalj', 'jelzolampa', 'atkapcsolo', 'almero'].map(x => added[x].id)]].map(x => [x[0], x[1].sort((a, b) => ET.allDevices(p).findIndex(d => d.id === a) - ET.allDevices(p).findIndex(d => d.id === b))]));
  const Nk = ET.terminalBlocks(p).find(d => d.params.pole === 'N'), PEk = ET.terminalBlocks(p).find(d => d.params.pole === 'PE'); [...['dindugalj', 'jelzolampa', 'atkapcsolo', 'almero'].map(x => [Nk, 'N', added[x], 'tN']), [Nk, 'N', added.fosorkapocs, 'N'], [Nk, 'N', added.npeblokk, 'N'], [PEk, 'PE', added.npeblokk, 'PE']].forEach(([a, x, b, y]) => assert(ET.connect(p, { dev: a.id, pt: x }, { dev: b.id, pt: y }).ok));
  after = ET.analyze(p, S); assert.deepStrictEqual(after.issues, []); assert.deepStrictEqual(after.stats.phases, before.stats.phases); assert.deepStrictEqual(ET.loadsUnder(p, fi), loads); assertListMatches(p);
  const names = ET.bom(p, S).items.map(x => x.name); ['DIN sínre szerelhető dugalj', 'Jelzőlámpa', 'Kézi átkapcsoló 4P 63 A', 'Főelosztó sorkapocs 4P 125 A', 'N/PE sorkapocs-blokk', 'Almérő 3F 63 A MID'].forEach(x => assert(names.includes(x), x));
  assert(/nulla/.test(ET.sourceProblem(p, added.npeblokk.id))); assert(/nulla/.test(ET.setFeed(p, added.npeblokk.id, 'main').reason));
  assert(ET.setFeed(p, fi.id, added.fosorkapocs.id).ok); assert.deepStrictEqual(ET.loadsUnder(p, fi), loads);
  // a sorkapocs-tömb mellé a benne lévő vezetők külön kapcsa nem hiányzik
  const q = ET.newProject(S); q.cabinet.modules = 24; ET.setSupply(q, '3F'); [['fosorkapocs'], ['fokapocs', 'PE']].forEach(([type, pole]) => { const d = ET.newDevice(type, S, '3F'); if (pole) d.params.pole = pole; assert(ET.addDevice(q, d, null).ok); });
  assert(!titles(q).some(x => /Hiányzó/.test(x))); ET.removeDevice(q, q.rows[0][0].id); assert(titles(q).includes('Hiányzó főelosztó kapocs: L1, L2, L3, N'));
});

t('A sablonok a táblázat szerinti szélességekkel is elférnek, tartalékhellyel', () => {
  assert.deepStrictEqual(ET.TEMPLATES.map(tpl => { const p = npe(full(tpl)), r = ET.analyze(p, S); assert.deepStrictEqual(r.issues, []); assert(ET.allDevices(p).every(d => !d.width)); return [p.cabinet.rows + '×' + p.cabinet.modules, p.rows.map(ET.rowUsed), r.stats.free]; }),
    [['3×12', [12, 7, 9], 8], ['4×24', [22, 9, 12, 18], 35]]);
  ET.TEMPLATES.forEach(tpl => assert(tpl.desc.startsWith(tpl.cabinet.rows + '×' + tpl.cabinet.modules + ' modul')));
});

// ---- Csatlakozópontok és vezetékek (TERV-bekotes.md 15) ----
const pts = (p, d) => ET.pointsOf(p, d).map(x => x.id + ':' + x.name + '@' + x.at + (x.side === 'both' ? '' : x.side === 'top' ? '↑' : '↓')).join(' ');
const end = (d, pt) => ({ dev: d === 'main' ? d : d.id, pt });
const link = (p, ...list) => list.forEach(([a, x, b, y]) => { const r = ET.connect(p, end(a, x), end(b, y)); assert.deepStrictEqual(r, { ok: true }, r.error); });
const refuse = (p, a, x, b, y, why) => { const s = JSON.stringify(p), [r, q] = [ET.connect(p, end(a, x), end(b, y)), ET.connect(p, end(b, y), end(a, x))]; assert(!r.ok && !q.ok && why.test(r.error) && why.test(q.error), r.error + ' / ' + q.error); assert.strictEqual(JSON.stringify(p), s); };
const wired = p => p.wires.map(w => [w.a, w.b].map(e => e.dev + '.' + e.pt).join('–'));
// Vezeték nélküli terv; items: [típus, adatok]
function bare(supply, earthing, ...items) {
  const p = ET.newProject(S); p.cabinet = Object.assign(p.cabinet, { rows: 3, modules: 40 }); p.rows = [[], [], []]; ET.setSupply(p, supply); ET.setEarthing(p, earthing);
  const devs = items.map(([type, params, circuit]) => { const d = ET.newDevice(type, S, supply); Object.assign(d.params, params); if (circuit) Object.assign(d.circuit, circuit); assert(ET.addDevice(p, d, null).ok); return d; });
  assert(devs.every(d => d.feed === null)); assert.deepStrictEqual(p.wires, []);
  return [p, ...devs];
}
const terms = supply => ET.poles(supply).map(pole => ['fokapocs', { pole }]);

t('Pontok: minden készüléktípusnak megvannak a felső és alsó pontjai a vezető nevével, a felhasználó szabálya szerint', () => {
  const p1 = ET.newProject(S), p3 = ET.newProject(S); ET.setSupply(p3, '3F');
  const at = (type, params, p = p3) => pts(p, { id: 'x', type, params: Object.assign({}, ET.TYPES[type].defaults, params) });
  assert.deepStrictEqual([pts(p1, 'main'), pts(p3, 'main')], ['L1:L@null N:N@null PE:PE@null', 'L1:L1@null L2:L2@null L3:L3@null N:N@null PE:PE@null']);
  p1.meta.earthing = p3.meta.earthing = 'PEN'; assert.deepStrictEqual([pts(p1, 'main'), pts(p3, 'main')], ['L1:L@null PEN:PEN@null', 'L1:L1@null L2:L2@null L3:L3@null PEN:PEN@null']);
  // levezető: 3P+N felül L, L, L, föld, alul a 2. modulnál N; 1P+N felül L és föld, alul N
  assert.strictEqual(pts(p3, { id: 'x', type: 'spd', params: { poles: '3P+N' }, width: 4 }), 'tL1:L1@0.5↑ tL2:L2@1.5↑ tL3:L3@2.5↑ tPE:PE@3.5↑ bN:N@1.5↓');
  assert.strictEqual(at('spd', { poles: '3P+N' }), 'tL1:L1@1↑ tL2:L2@3↑ tL3:L3@5↑ tPE:PE@7↑ bN:N@3↓');
  assert.strictEqual(at('spd', { poles: '1P+N' }), 'tL:L@1↑ tPE:PE@3↑ bN:N@2↓');
  // kapcsok: vezetőnként egy közös pont
  assert.deepStrictEqual([at('fokapocs', { pole: 'L1' }, p1), at('fokapocs', { pole: 'L2' }), at('fokapocs', { pole: 'PE' }), at('fosorkapocs'), at('npeblokk')], ['L1:L@1', 'L2:L2@1', 'PE:PE@1', 'L1:L1@1.25 L2:L2@3.75 L3:L3@6.25 N:N@8.75', 'N:N@4 PE:PE@12']);
  // a többi: pólusonként felül és alul egy-egy pont
  const one = 'tL:L@0.5↑ bL:L@0.5↓', two = m => `tL:L@${m / 4}↑ tN:N@${m * 3 / 4}↑ bL:L@${m / 4}↓ bN:N@${m * 3 / 4}↓`, four = (m, list = ['L1', 'L2', 'L3', 'N']) => ['t↑', 'b↓'].map(s => list.map((w, i) => s[0] + w + ':' + w + '@' + (i + .5) * m / list.length + s[1]).join(' ')).join(' ');
  [['mcb', { poles: '1P' }, one], ['mcb', { poles: '2P' }, two(2)], ['mcb', { poles: '1P+N' }, two(2)], ['mcb', { poles: '3P' }, four(3, ['L1', 'L2', 'L3'])], ['mcb', { poles: '4P' }, four(4)], ['kombi', { poles: '1P+N' }, two(2)], ['kombi', { poles: '3P+N' }, four(4)],
    ['fi', { poles: '2P' }, two(2)], ['fi', { poles: '4P' }, four(4)], ['fokapcsolo', { poles: '1P' }, one], ['fokapcsolo', { poles: '2P' }, two(2)], ['fokapcsolo', { poles: '3P' }, four(3, ['L1', 'L2', 'L3'])], ['fokapcsolo', { poles: '4P' }, four(4)],
    ['almero', { ph: '1F' }, two(1)], ['almero', { ph: '3F', In: 63 }, four(5)], ['magneskapcsolo', { contacts: '2 záró', In: 25 }, two(2)], ['magneskapcsolo', { contacts: '4 záró', In: 25 }, four(4)], ['atkapcsolo', {}, four(6)], ['vakfedel', {}, ''],
    ['csengo', {}, 'bL:L@0.25↓ bN:N@0.75↓'], ['alkonykapcsolo', {}, two(3)], ['idokapcsolo', { kind: 'digitális, 1 modulos' }, two(1)],
    ...['fazisjelzo', 'jelzolampa', 'impulzusrele', 'idokapcsolo', 'lepcsohazi', 'csengotrafo', 'dindugalj', 'tapegyseg', 'egyeb'].map(x => [x, {}, two(ET.defaultModules(ET.newDevice(x, S, '3F')))])
  ].forEach(([type, params, want]) => assert.strictEqual(at(type, params), want, type + JSON.stringify(params)));
  ET.TYPE_ORDER.forEach(type => ['1F', '3F'].forEach(supply => { const d = ET.newDevice(type, S, supply), l = ET.pointsOf(p3, d); assert.strictEqual(new Set(l.map(x => x.id)).size, l.length); l.forEach(x => assert(x.at > 0 && x.at < ET.modulesOf(d) && /^(L[123]?|N|PE)$/.test(x.wire))); }));
});

// A felhasználó bekötése: kapcsokról a levezető tetejére L és PE, az aljára N; a levezető tetejéről az L az FI tetejére, az N is;
// az FI aljáról a fázis a kismegszakítók aljára. A körök a jóváhagyott példák, egy az FI előtt.
[['1F', 'N+PE'], ['1F', 'PEN'], ['3F', 'N+PE'], ['3F', 'PEN']].forEach(([supply, earthing]) => t('A felhasználó teljes bekötése végigköthető, és a számítás a jóváhagyott értékeket adja: ' + supply + ', ' + earthing, () => {
  const three = supply === '3F', Ls = three ? ['L1', 'L2', 'L3'] : ['L1'], pole = l => three ? l : 'L', circuits = three ? [['mcb', { poles: '3P' }, TUZHELY], ['mcb', {}, Object.assign({}, BOJLER, { phase: 'L3' })], ['mcb', {}, EGYEB]] : [['mcb', {}, BOJLER], ['mcb', {}, EGYEB]];
  const [p, ...all] = bare(supply, earthing, ...terms(supply), ['spd', { poles: three ? '3P+N' : '1P+N' }], ['fi', { poles: three ? '4P' : '2P' }], ...circuits);
  const n = Ls.length, L = all.slice(0, n), [N, PE, spd, fi, ...mcb] = all.slice(n), [bojler, egyeb] = mcb.slice(-2); p.meta.simultaneity = .5;
  // vezeték nélkül egyetlen összefoglaló jelzés szól, a bekötéstől függő ellenőrzések nélkül; az első vezeték után készülékenként
  const wiringIssues = () => ET.analyze(p, S).issues.filter(i => /beköt|FI/.test(i.title));
  assert.deepStrictEqual(wiringIssues().map(i => [i.level, i.title, i.id]), [['error', 'Még nincs bekötve semmi', null]]); assert(/^\d+ készülék/.test(wiringIssues()[0].text));
  { const q = reopen(p); assert(ET.connect(q, end(N, 'N'), end(fi, 'tN')).ok); assert.deepStrictEqual(unwiredIssues(q).flatMap(named).sort(), ET.allDevices(q).map(d => d.id).sort()); }
  if (earthing === 'PEN') { link(p, ['main', 'PEN', PE, 'PE'], [N, 'N', PE, 'PE']); refuse(p, 'main', 'N', N, 'N', /nem található/); } else link(p, ['main', 'N', N, 'N'], ['main', 'PE', PE, 'PE']);
  Ls.forEach((l, i) => link(p, ['main', l, L[i], l], [L[i], l, spd, 't' + pole(l)], [spd, 't' + pole(l), fi, 't' + pole(l)]));
  link(p, [PE, 'PE', spd, 'tPE'], [N, 'N', spd, 'bN'], [N, 'N', fi, 'tN']);
  if (three) Ls.forEach(l => link(p, [fi, 'b' + l, mcb[0], 'b' + l]));
  link(p, [fi, 'b' + pole('L1'), bojler, 'bL'], [L[three ? 1 : 0], Ls[three ? 1 : 0], egyeb, 'bL']);
  assert.strictEqual(p.wires.length, three ? 19 : 10);
  assert.deepStrictEqual([...L, N, PE, spd, fi, bojler, egyeb].map(d => d.feed), [...L.map(() => 'main'), null, null, L[0].id, spd.id, fi.id, L[three ? 1 : 0].id]);
  assert.deepStrictEqual([bojler, egyeb].map(d => d.circuit.phase), three ? ['L1', 'L2'] : ['L1', 'L1']); // a vezeték szerinti fázis
  assert.deepStrictEqual(ET.upstream(p, bojler), [fi, spd, L[0]]); assert.strictEqual(ET.rcdOf(p, bojler), fi); assert.strictEqual(ET.rcdOf(p, egyeb), null); // a levezető és a kapocs nem védelem
  assert.deepStrictEqual(shown(ET.phaseLoads(p)), three ? ['12,9', '17,9', '7,9'] : ['15', '0', '0']);
  assert.deepStrictEqual(shown(ET.loadsUnder(p, fi)), three ? ['12,9', '7,9', '7,9'] : ['5', '0', '0']); assert.deepStrictEqual(ET.loadsUnder(p, spd), ET.loadsUnder(p, fi));
  assert.deepStrictEqual(unwiredIssues(p), []); assertListMatches(p); assert(ET.allDevices(p).every(d => !ET.takesFeed(d) || ET.trace(p).live[d.id]));
  // a rajz vezetékei: mind egyszer, a betáp felől irányítva, a vezető jelével; az 1P kör L pontja a tényleges fázist mutatja
  const map = ET.wireMap(p), nm = d => d === 'main' ? 'main' : { [N.id]: 'N', [PE.id]: 'PE', [spd.id]: 'spd', [fi.id]: 'fi', [bojler.id]: 'bojler', [egyeb.id]: 'egyeb' }[d] || (three && d === mcb[0].id ? 'tűzhely' : L.findIndex(x => x.id === d) >= 0 ? Ls[L.findIndex(x => x.id === d)] : '?');
  assert.deepStrictEqual(map.wires.map(w => p.wires.indexOf(w.wire)).sort((a, b) => a - b), p.wires.map((w, i) => i));
  assert.deepStrictEqual(map.wires.map(w => nm(w.from.dev) + '>' + nm(w.to.dev) + ' ' + w.kind).sort(), [...Ls.flatMap(l => ['main>' + l, l + '>spd', 'spd>fi'].map(x => x + ' ' + l)), ...(three ? Ls.map(l => 'fi>tűzhely ' + l) : []),
    ...(earthing === 'PEN' ? ['main>PE PEN', 'PE>N N'] : ['main>N N', 'main>PE PE']), 'PE>spd PE', 'N>spd N', 'N>fi N', 'fi>bojler L1', (three ? 'L2>egyeb L2' : 'L1>egyeb L1')].sort());
  assert.deepStrictEqual([map.kinds[bojler.id + '|bL'], map.kinds[egyeb.id + '|tL']], three ? ['L1', 'L2'] : ['L1', 'L1']);
  assert.strictEqual(JSON.stringify(reopen(p)), JSON.stringify(p)); assert.strictEqual(JSON.stringify(reopen(reopen(p))), JSON.stringify(p));
  // a betáp levétele: a kötések maradnak, de a kapocs bekötetlen; a mozgatás semmit nem változtat
  const w = JSON.stringify(p.wires); assert.strictEqual(ET.placeDevice(p, fi.id, 2, 30).cut, 0); assert.strictEqual(ET.moveStep(p, bojler.id, 1).cut, 0); assert.strictEqual(JSON.stringify(p.wires), w);
  Ls.forEach((l, i) => assert(ET.disconnect(p, end(L[i], l), end('main', l)).ok)); assert.deepStrictEqual(L.map(d => d.feed), L.map(() => null)); assert.strictEqual(bojler.feed, fi.id); assert.strictEqual(fi.feed, spd.id);
}));

t('Moduláris csengő, alkonykapcsoló és 1 modulos digitális időkapcsoló: modulszám, anyagjegyzék, bekötés, mentés és visszanyitás; a régi időkapcsoló nem változik', () => {
  const p = ET.newProject(S), add = type => { const d = ET.newDevice(type, S, '1F'); assert(ET.addDevice(p, d, null).ok); return d; }, bom = q => ET.bom(q, S).items.filter(x => /csengő|Alkony|Időkapcs/i.test(x.name)).map(x => [x.name, x.qty]);
  p.cabinet.modules = 18; const cs = add('csengo'), al = add('alkonykapcsolo'), ido = add('idokapcsolo'), all = [cs, al, ido], m = q => all.map(d => ET.modulesOf(ET.find(q, d.id).dev));
  assert.deepStrictEqual(m(p), [1, 3, 3]); assert.strictEqual(ido.params.kind, 'digitális'); assert(ET.setParam(p, ido.id, 'kind', 'digitális, 1 modulos').ok); assert.deepStrictEqual(m(p), [1, 3, 1]);
  assert.deepStrictEqual(bom(p).sort(), [['Alkonykapcsoló, asztronómiai, 10 A', 1], ['Időkapcsoló, digitális, 1 modulos', 1], ['Moduláris csengő 230 V', 1]]);
  // a csengő az alján kap betápot; bekötés előtt az alsó L hiányzik, utána az N csak javaslat
  const kap = pole => { const d = ET.newDevice('fokapocs', S, '1F'); d.params.pole = pole; assert(ET.addDevice(p, d, null).ok); return d; }, L = kap('L1'), N = kap('N'); link(p, ['main', 'L1', L, 'L1'], ['main', 'N', N, 'N']);
  const gap = () => ET.wiringGaps(p).filter(g => g.dev.id === cs.id).map(g => [g.level, g.open.map(x => x.id)]); assert.deepStrictEqual(gap(), [['error', ['bL']]]);
  link(p, [L, 'L1', cs, 'bL']); assert.strictEqual(cs.feed, L.id); assert.deepStrictEqual(gap(), [['tip', ['bN']]]); link(p, [N, 'N', cs, 'bN']); assert.deepStrictEqual(gap(), []);
  const q = reopen(p); assert.strictEqual(JSON.stringify(q), JSON.stringify(p)); assert.deepStrictEqual(m(q), [1, 3, 1]); assert.deepStrictEqual(bom(q), bom(p));
  ET.setParam(p, ido.id, 'kind', 'analóg'); assert.deepStrictEqual(m(p), [1, 3, 3]);
  // régi terv: a kivitel, a méret és a megnevezés marad
  [[1, 2, 1], [2, 3, 3]].forEach(([v, a, b]) => { const r = ET.normalize(widthPlan(v, [[{ id: 'a', type: 'idokapcsolo', params: { kind: 'digitális' } }, { id: 'b', type: 'idokapcsolo', params: { kind: 'analóg' } }]]), S).rows[0]; assert.deepStrictEqual(r.map(d => [d.params.kind, ET.modulesOf(d)]), [['digitális', a], ['analóg', b]]); });
});

t('Nincs automata kötés: az új terv, a sablon, a felvett és a másolt készülék, a pólus-, vezető- és betápváltás egyetlen vezetéket sem tesz be', () => {
  [ET.newProject(S), ET.newProject(S, ET.NEW_PLAN), ...ET.TEMPLATES.map(x => ET.newProject(S, x))].forEach(p => {
    const none = msg => { assert.deepStrictEqual(p.wires, [], msg); assert(ET.allDevices(p).every(d => d.feed === null), msg); assert.strictEqual(JSON.stringify(reopen(p)), JSON.stringify(p), msg); };
    none('új terv'); ET.reflow(p, () => { p.cabinet.modules = 300; });
    ET.TYPE_ORDER.forEach(type => { const d = ET.newDevice(type, S, p.meta.supply); assert(ET.addDevice(p, d, null).ok); assert(ET.duplicateDevice(p, d.id).ok); none(type); });
    ET.allDevices(p).filter(d => d.params.poles).forEach(d => ['1P', '4P', '2P', '3P'].forEach(x => { ET.setParam(p, d.id, 'poles', x); none(d.type + x); }));
    ['3F', '1F', '3F'].forEach(x => { ET.setSupply(p, x); none(x); }); ['PEN', 'N+PE'].forEach(x => { ET.setEarthing(p, x); none(x); });
    ET.terminalBlocks(p).forEach(d => ['N', 'L1', 'PE', 'L2'].forEach(x => { ET.setPole(p, d.id, x); none(x); }));
    ET.circuits(p).forEach(c => { ET.setPhase(p, c.dev.id, 'L2'); none('fázis'); });
  });
  // a sablon jelzései: egyetlen hiba, a tervezéshez tartozó figyelmeztetések nélkül
  ET.TEMPLATES.forEach(x => { const r = ET.analyze(ET.newProject(S, x), S); assert.deepStrictEqual(r.issues.map(i => i.title), ['Még nincs bekötve semmi']); assert(!r.passed.some(y => /FI-védelem|FI-k terhelése|be van kötve/.test(y))); });
  assert.deepStrictEqual(ET.analyze(ET.newProject(S), S).issues.filter(i => /beköt/.test(i.title)), []); // üres szekrény
});

t('Összeköthető pontok: pontonként ugyanazt mondja, mint maga a kötés', () => {
  ['1F', '3F'].forEach(supply => ['N+PE', 'PEN'].forEach(earthing => {
    const [p, ...devs] = bare(supply, earthing, ...terms(supply), ['spd', { poles: supply === '3F' ? '3P+N' : '1P+N' }], ['fi', { poles: supply === '3F' ? '4P' : '2P' }], ['mcb'], ['npeblokk'], ['vakfedel']), all = ['main', ...devs.map(d => d.id)].flatMap(d => ET.pointsOf(p, d).concat(ET.coresOf(p, d)).map(x => ({ dev: d, pt: x.id })));
    link(p, ['main', 'L1', devs[0], 'L1'], [devs[0], 'L1', devs.find(d => d.type === 'mcb'), 'bL']); let yes = 0;
    all.forEach(a => { const js = JSON.stringify(p), m = ET.connectable(p, a); assert.strictEqual(JSON.stringify(p), js); assert.deepStrictEqual(Object.keys(m).sort(), all.map(b => b.dev + '|' + b.pt).sort());
      all.forEach(b => { const r = ET.connect(JSON.parse(js), a, b); assert.strictEqual(m[b.dev + '|' + b.pt], r.ok ? null : r.error); if (r.ok) yes++; }); });
    assert(yes > 10);
  }));
});

t('Vezeték: a hibás kötést érthető üzenettel elutasítja, a terv nem változik', () => {
  const [p, l1, l2, l3, n, pe, fi, a, b, vak] = bare('3F', 'N+PE', ...terms('3F'), ['fi', { poles: '4P' }], ['mcb'], ['mcb'], ['vakfedel']);
  refuse(p, l1, 'L1', n, 'N', /L1 és az N nem köthető össze|N és az L1 nem köthető össze/); refuse(p, l1, 'L1', pe, 'PE', /különböző vezetők/); refuse(p, l1, 'L1', l2, 'L2', /Két különböző fázis/); refuse(p, n, 'N', pe, 'PE', /Csak PEN betápnál/); refuse(p, a, 'bL', n, 'N', /különböző vezetők/);
  refuse(p, vak, 'tL', l1, 'L1', /vakfedélnek nincs/); refuse(p, l1, 'L2', a, 'bL', /nem található/); refuse(p, { id: 'nincs' }, 'tL', a, 'bL', /nem található/); refuse(p, a, 'bL', a, 'bL', /önmagával/); refuse(p, a, 'bL', a, 'tL', /Egy készülék két pontját/); refuse(p, fi, 'tN', fi, 'bN', /Egy készülék két pontját/); refuse(p, a, '__proto__', l1, 'L1', /nem található/);
  link(p, [l1, 'L1', a, 'bL']); refuse(p, l1, 'L1', a, 'bL', /már össze van kötve/); refuse(p, a, 'tL', l2, 'L2', /két különböző fázist kötne össze \(L[12] és L[12]\)/);
  link(p, [a, 'tL', b, 'bL']); refuse(p, b, 'tL', l3, 'L3', /két különböző fázist/); refuse(p, b, 'tL', fi, 'tL2', /két különböző fázist/); // több készüléken át is
  refuse(p, b, 'tL', l1, 'L1', /kört zárna/); refuse(p, a, 'tL', l1, 'L1', /kört zárna/);
  assert.deepStrictEqual(ET.disconnect(p, end(b, 'tL'), end(l1, 'L1')), { ok: false, error: 'Ez a két pont nincs összekötve.' }); assert.strictEqual(ET.disconnect(p, null).ok, false); assert.strictEqual(ET.disconnect(p, p.wires[0]).ok, true); assert.strictEqual(p.wires.length, 1);
});

t('Vezeték keresztmetszete és jele: kötéskor megadható, a hibás kimarad, mentés, sínfurat és bontás után is a vezetéken marad; nélküle a vezeték a régi', () => {
  const [p, l, n, , fi] = bare('1F', 'N+PE', ...terms('1F'), ['fi']), b = ET.addBusbar(p, 'N').bar, go = (a, x, more) => assert(ET.connect(p, end(...a), end(...x), more).ok), of = q => q.wires.map(w => [w.cs, w.by]);
  go(['main', 'L1'], [l, 'L1'], { cs: 10, by: 'terv' }); go([fi, 'tL'], [l, 'L1'], { cs: 7, by: 'más' }); go(['main', 'N'], [n, 'N']); go([fi, 'bN'], [b, 'f16'], { cs: 6 }); const want = [[10, 'terv'], [undefined, undefined], [undefined, undefined], [6, undefined]].map(String).sort();
  assert.deepStrictEqual(of(p).map(String).sort(), want); p.wires.filter(w => !w.cs).forEach(w => assert.deepStrictEqual(Object.keys(w), ['a', 'b'])); assert.strictEqual(JSON.stringify(reopen(p)), JSON.stringify(p)); assert(ET.setBusbar(p, b.id, { holes: 4 }).ok); assert.deepStrictEqual(of(p).map(String).sort(), want); assert(ET.disconnect(p, end('main', 'N'), end(n, 'N')).ok); assert.strictEqual(of(p).filter(x => x[0]).length, 2);
  const rows = ET.wiringList(p).sections.flatMap(s => s.rows).flatMap(r => r.to.map(x => x.cs)); assert.deepStrictEqual(rows.filter(Boolean).sort(), [10, 6]);
});
t('PEN betáp: a szétválasztás köthető, N + PE módban nem; módváltáskor a megszűnő pontok vezetékei tűnnek el', () => {
  const [p, l, n, pe, fi, spd, blokk] = bare('1F', 'PEN', ...terms('1F'), ['fi'], ['spd'], ['npeblokk']);
  link(p, ['main', 'PEN', n, 'N'], ['main', 'PEN', pe, 'PE'], [n, 'N', pe, 'PE'], [blokk, 'N', blokk, 'PE'], ['main', 'L1', l, 'L1'], [l, 'L1', fi, 'tL'], [n, 'N', fi, 'tN']);
  refuse(p, 'main', 'PEN', l, 'L1', /PEN és az L|L és a PEN/); refuse(p, fi, 'bN', pe, 'PE', /csak az N- és a PE-kapocs között/); refuse(p, spd, 'bN', spd, 'tPE', /csak az N- és a PE-kapocs/);
  assert.strictEqual(JSON.stringify(reopen(p)), JSON.stringify(p));
  assert.deepStrictEqual(ET.setEarthing(p, 'N+PE'), { ok: true, cut: 4 }); assert.strictEqual(p.wires.length, 3); assert.strictEqual(fi.feed, l.id);
  link(p, ['main', 'N', n, 'N'], ['main', 'PE', pe, 'PE']); assert.strictEqual(ET.setEarthing(p, 'PEN').cut, 2); assert.strictEqual(p.wires.length, 3);
});

t('Fázis: az 1P kör a vezetékéét veszi fel, átkötve követi, levéve megmarad; bekötve nem állítható át, a vezetéket nem köti át', () => {
  const [p, l1, l2, l3, n, pe, fi, a] = bare('3F', 'N+PE', ...terms('3F'), ['fi', { poles: '4P' }], ['mcb', {}, { phase: 'L3', power: 2.3 }]); p.meta.simultaneity = 1;
  assert.strictEqual(a.circuit.phase, 'L3');
  link(p, [fi, 'bL2', a, 'bL']); assert.deepStrictEqual([a.circuit.phase, a.feed], ['L2', fi.id]); assert.deepStrictEqual(shown(ET.phaseLoads(p)), ['0', '10', '0']); // betáp nélkül is a pólus fázisa
  assert(ET.disconnect(p, end(fi, 'bL2'), end(a, 'bL')).ok); assert.deepStrictEqual([a.circuit.phase, a.feed], ['L2', null]);
  link(p, [a, 'bL', fi, 'bL1']); assert.strictEqual(a.circuit.phase, 'L1');
{ const js = JSON.stringify(p), r = ET.setPhase(p, a.id, 'L3'); assert(!r.ok && /L1 fázison van/.test(r.error)); assert.strictEqual(JSON.stringify(p), js); assert(ET.setPhase(p, a.id, 'L1').ok); }
  assert(ET.disconnect(p, end(fi, 'bL1'), end(a, 'bL')).ok); assert(ET.setPhase(p, a.id, 'L3').ok); assert.deepStrictEqual([a.circuit.phase, a.feed, p.wires], ['L3', null, []]); link(p, [fi, 'bL3', a, 'bL']); assert.deepStrictEqual([a.circuit.phase, ET.wiredPhase(p, a)], ['L3', 'L3']);
  // 2P FI-n át: az FI-re kötött fázis megy tovább
  const f2 = ET.newDevice('fi', S, '1F'), b = ET.newDevice('mcb', S, '3F'); [f2, b].forEach(d => { assert(ET.addDevice(p, d, null).ok); ET.setFeed(p, d.id, null); });
  link(p, [f2, 'bL', b, 'bL']); assert.strictEqual(b.circuit.phase, 'L1'); link(p, [l2, 'L2', f2, 'tL']); assert.strictEqual(b.circuit.phase, 'L2'); refuse(p, f2, 'bL', l3, 'L3', /két különböző fázist/);
});

t('Hurok a kézzel átírt fájlban: nem akad el, jelzi, megnyitáskor a kört záró és a hibás vezeték kimarad', () => {
  const [p, l, n, pe, fi, a, b] = bare('1F', 'N+PE', ...terms('1F'), ['fi'], ['mcb'], ['mcb']), w = (x, i, y, j) => ({ a: end(x, i), b: end(y, j) });
  p.wires = [w('main', 'L1', l, 'L1'), w(l, 'L1', fi, 'tL'), w(fi, 'bL', a, 'bL'), w(a, 'tL', b, 'bL'), w(b, 'tL', l, 'L1'), w(l, 'L1', n, 'N'), w(l, 'L1', a, 'x'), null, { a: 1 }, w(fi, 'tL', l, 'L1')];
  const r = ET.trace(p); assert.strictEqual(r.bad.length, 6); assert.strictEqual(r.bad.filter(x => /kört zárna|már össze van kötve/.test(x.error)).length, 2); assert(r.bad.some(x => /kört zárna/.test(x.error)));
  p.wires.push(w(a, 'bL', b, 'tL')); ET.trace(p); ET.allDevices(p).forEach(d => { delete d.feed; });
  const q = reopen(p); assert.strictEqual(q.wires.length, 4); assertNoLoop(q); assert.deepStrictEqual(ET.trace(q).bad, []); assert.strictEqual(JSON.stringify(reopen(q)), JSON.stringify(q)); ET.analyze(q, S);
  p.wires = 'x'; assert.strictEqual(reopen(p).wires.length, 4); // hibás lista: mint a régi terv
});

t('Törlés, másolás, pólus- és betápváltás: csak a megszűnő pontok vezetékei tűnnek el, és a számuk visszajön', () => {
  const [p, l1, l2, l3, n, pe, spd, fi, a, b] = bare('3F', 'N+PE', ...terms('3F'), ['spd', { poles: '3P+N' }], ['fi', { poles: '4P' }], ['mcb'], ['mcb']);
  [[l1, 'L1'], [l2, 'L2'], [l3, 'L3']].forEach(([d, x]) => link(p, ['main', x, d, x], [d, x, spd, 't' + x], [spd, 't' + x, fi, 't' + x]));
  link(p, [n, 'N', fi, 'tN'], [n, 'N', spd, 'bN'], [fi, 'bL2', a, 'bL'], [fi, 'bL3', b, 'bL']); assert.strictEqual(p.wires.length, 13);
  const start = JSON.stringify(p), go = fn => { const q = JSON.parse(start), before = new Set(wired(q)), r = fn(q, x => ET.find(q, x.id).dev), now = wired(q); assert(now.every(x => before.has(x))); assert.strictEqual(before.size - now.length, r.cut); assert.strictEqual(JSON.stringify(reopen(q)), JSON.stringify(q)); return [r.cut, q, r]; };
  let [cut, q, r] = go(q => ET.removeDevice(q, a.id)); assert.strictEqual(cut, 1); assert.deepStrictEqual(r.unwired, []);
  [cut, q, r] = go(q => ET.removeDevice(q, spd.id)); assert.strictEqual(cut, 7); assert.deepStrictEqual(r.unwired.map(d => d.id), [fi.id]); assert.strictEqual(ET.find(q, a.id).dev.feed, fi.id); // a levezetőről átkötött FI bekötetlen, a köre nála marad
  [cut, q, r] = go(q => ET.removeDevice(q, l1.id)); assert.strictEqual(cut, 2); assert.strictEqual(ET.find(q, spd.id).dev.feed, l2.id); assert.deepStrictEqual(r.unwired, []); // a másik két fázis megmarad
  [cut, q] = go(q => ET.setParam(q, fi.id, 'poles', '2P')); assert.strictEqual(cut, 5); assert.deepStrictEqual([fi, a, b].map(d => ET.find(q, d.id).dev).map(d => [d.feed, d.circuit && d.circuit.phase]), [[null, undefined], [null, 'L2'], [null, 'L3']]); assert(wired(q).some(x => x.includes(fi.id + '.tN')));
  [cut, q] = go(q => ET.setParam(q, fi.id, 'In', 63)); assert.strictEqual(cut, 0);
  [cut, q] = go(q => ET.setPole(q, l3.id, 'N')); assert.strictEqual(cut, 2);
  [cut, q] = go(q => ET.setEarthing(q, 'PEN')); assert.strictEqual(cut, 0); [cut] = go(q => ET.moveDevice(q, fi.id, 1, null)); assert.strictEqual(cut, 0);
  // 1F-re váltva az L2 és az L3 útja szűnik meg
  q = JSON.parse(start); r = ET.setSupply(q, '1F'); assert.strictEqual(r.cut, 4); assert.strictEqual(q.wires.length, 9); assert.strictEqual(ET.find(q, a.id).dev.feed, fi.id); assert.strictEqual(JSON.stringify(reopen(q)), JSON.stringify(q));
  // a másolat bekötetlen, az eredeti vezetékei maradnak
  q = JSON.parse(start); r = ET.duplicateDevice(q, a.id); assert.strictEqual(r.cut, 0); assert.strictEqual(r.dev.feed, null); assert.strictEqual(r.dev.circuit.phase, 'L2'); assert.deepStrictEqual(q.wires, JSON.parse(start).wires);
});

t('Régi terv: a „honnan kap betápot” adatból az elvárt oldalak szerinti fázisvezetékek lesznek, N és PE nélkül', () => {
  const p = ET.normalize(oldPlan(), S), at = p => wired(p).map(x => x.replace(/main/g, 'B')).sort();
  assert.deepStrictEqual(at(p), ['B.L1–f1.tL', 'B.L1–f2.tL', 'B.L1–f3.tL', 'B.L1–fk.tL', 'B.L1–k1.bL', 'B.L1–k10.tL', 'B.L1–k11.bL', 'B.L1–k4.bL', 'f1.bL–k2.bL', 'f1.bL–k8.bL', 'f2.bL–k6.bL', 'f3.bL–k3.bL', 'f3.bL–k7.bL', 'f3.bL–k9.bL']);
  assert.strictEqual(p.v, 3); assert.strictEqual(JSON.stringify(reopen(p)), JSON.stringify(p));
  ET.TEMPLATES.forEach(tpl => { const q = reopen(unwired(full(tpl))), want = full(tpl); assert(q.wires.length >= ET.allDevices(q).filter(ET.takesFeed).length); assert.strictEqual(q.wires.length, want.wires.length); assert(!wired(q).some(x => /\.(t|b)?(N|PE)\b/.test(x))); });
});

t('Régi terv: 400 véletlen és a két sablon szerinti tervnél a vezetékekből ugyanaz a betáp, FI és terhelés adódik, mint a régi adatból', () => {
  const kinds = ['mcb', 'mcb', 'mcb', 'mcb', 'fi', 'kombi', 'fokapcsolo', 'spd', 'almero', 'magneskapcsolo', 'csengotrafo'];
  const old = seed => {
    const r = rng(seed), int = k => Math.floor(r() * k), pick = a => a[int(a.length)], supply = pick(['1F', '3F']), three = supply === '3F', devs = [], n = 4 + int(25);
    // 3 fázisnál minden készülék négypólusú, hogy a kötés vezetékkel is megvalósítható legyen
    for (let i = 0; i < n; i++) { const d = ET.newDevice(pick(kinds), S, supply); d.id = 'd' + i; if (d.type === 'fi' || d.type === 'fokapcsolo') d.params.poles = three ? '4P' : '2P'; if (d.type === 'almero') d.params.ph = supply; if (d.type === 'magneskapcsolo') d.params.contacts = three ? '4 záró' : '2 záró'; if (d.type === 'csengotrafo' || (d.circuit && r() < .7)) d.leaf = true;
      if (d.circuit) { Object.assign(d.circuit, { name: 'k' + i, power: int(80) / 10, phase: three ? pick(['L1', 'L2', 'L3']) : 'L1' }); if (three && !d.leaf) { d.params.poles = d.type === 'mcb' ? '3P' : '3P+N'; } }
      const src = devs.filter(x => !x.leaf); d.feed = r() < .06 ? null : r() < .25 || !src.length ? 'main' : pick(src).id; devs.push(d); }
    devs.forEach(d => { delete d.leaf; }); const rows = [[], [], []]; devs.sort(() => r() - .5).forEach(d => rows[int(3)].push(d));
    return { v: pick([1, 2]), id: 'r', meta: { supply, simultaneity: .5, mainFuse: 32 }, cabinet: { rows: 3, modules: 60 }, labor: [], rows };
  };
  // Független számítás csak a régi feed adatból
  const byFeed = raw => {
    const devs = raw.rows.flat(), get = id => devs.find(d => d.id === id), up = d => { const l = []; for (let x = get(d.feed); x; x = get(x.feed)) l.push(x); return l; }, under = {}, rcd = {}, live = {};
    devs.forEach(d => { const u = up(d); live[d.id] = (u.length ? u[u.length - 1] : d).feed === 'main'; if (d.circuit) { rcd[d.id] = (d.type === 'kombi' ? d : u.find(x => x.type === 'fi' || x.type === 'kombi') || { id: null }).id; } });
    devs.filter(d => d.type === 'fi').forEach(f => { const L = under[f.id] = { L1: 0, L2: 0, L3: 0 }; devs.filter(d => d.circuit && up(d).includes(f)).forEach(d => { const I = ET.currentOf(d) * raw.meta.simultaneity; (/^3P/.test(d.params.poles) ? ['L1', 'L2', 'L3'] : [d.circuit.phase]).forEach(x => { L[x] += I; }); }); });
    return { feed: Object.fromEntries(devs.map(d => [d.id, d.feed])), rcd, under, live };
  };
  const near = o => JSON.stringify(o, (k, v) => typeof v === 'number' ? +v.toFixed(6) : v);
  for (let i = 0; i < 402; i++) {
    const raw = i < 400 ? old(i) : JSON.parse(JSON.stringify(ET.newProject(S, ET.TEMPLATES[i - 400]))); delete raw.wires;
    const want = byFeed(raw), p = ET.normalize(JSON.parse(JSON.stringify(raw)), S), bareWires = JSON.parse(JSON.stringify(p)); assert.strictEqual(JSON.stringify(reopen(p)), JSON.stringify(p));
    // csak a vezetékekből: a tárolt betáp és fázis nélkül
    ET.allDevices(bareWires).forEach(d => { delete d.feed; }); const tr = ET.trace(bareWires); assert.deepStrictEqual(tr.bad, []);
    ET.allDevices(p).filter(ET.takesFeed).forEach(d => {
      assert.strictEqual(d.feed, want.feed[d.id], i + '. terv'); assert.strictEqual(!!tr.live[d.id], want.live[d.id], i + '. terv, ' + d.type);
      if (want.live[d.id]) assert.strictEqual(tr.feed[d.id], want.feed[d.id], i + '. terv, ' + d.type);
      if (tr.phase[d.id]) assert.strictEqual(tr.phase[d.id], d.circuit.phase);
      if (d.circuit) assert.strictEqual((ET.rcdOf(p, d) || { id: null }).id, want.rcd[d.id]);
    });
    ET.rcds(p).forEach(f => assert.strictEqual(near(ET.loadsUnder(p, f)), near(want.under[f.id]), i + '. terv'));
  }
});

t('Átmenet: a vezetékkel nem megvalósítható régi kötés adata és hibajelzése megmarad, a pólusváltás után a kötés pótolható', () => {
  const { p, d } = (() => { const p = ET.newProject(S), d = ET.newDevice('mcb', S, '3F'); p.cabinet.modules = 24; ET.setSupply(p, '3F'); addFed(p, d, null, 'main'); return { p, d }; })();
  const fi = ET.newDevice('fi', S, '1F'), e = ET.newDevice('mcb', S, '3F'); ET.addDevice(p, fi, null); ET.addDevice(p, e, fi.id); e.circuit.phase = 'L2'; [d, e].forEach(x => assert(ET.setFeed(p, x.id, fi.id).ok));
  assert.deepStrictEqual([d.circuit.phase, e.circuit.phase], ['L1', 'L2']); assert(titles(p).some(x => /2 pólusú FI több fázison/.test(x))); assert.strictEqual(JSON.stringify(reopen(p)), JSON.stringify(p));
  ET.setParam(p, fi.id, 'poles', '4P'); assert.deepStrictEqual([fi, d, e].map(x => x.feed), [null, null, null]);
  [[fi, 'main'], [d, fi.id], [e, fi.id]].forEach(([x, src]) => ET.setFeed(p, x.id, src)); assert.deepStrictEqual([e.circuit.phase, ET.trace(p).phase[e.id]], ['L2', 'L2']); assert(!titles(p).some(x => /2 pólusú/.test(x)));
});

t('Vezeték: 2000 véletlen kötés, bontás és törlés: csak az érintett vezeték változik, nincs hurok, az újranyitás nem változtat', () => {
  let ok = 0, no = 0;
  ['1F', '3F'].forEach((supply, si) => [1, 2, 3, 4, 5].forEach(seed => {
    const three = si === 1, rnd = rng(seed * 100 + si), int = k => Math.floor(rnd() * k);
    const [p] = bare(supply, seed % 2 ? 'PEN' : 'N+PE', ...terms(supply), ['spd', { poles: three ? '3P+N' : '1P+N' }], ['fi', { poles: three ? '4P' : '2P' }], ['fi', { poles: '2P' }], ['fokapcsolo'], ['kombi'], ['npeblokk'], ['mcb'], ['mcb'], ['mcb'], ['mcb', { poles: three ? '3P' : '1P' }], ['vakfedel']);
    for (let i = 0; i < 200; i++) {
      const before = wired(p), js = JSON.stringify(p), all = ET.allDevices(p), x = rnd(), pick = () => { const d = int(6) ? all[int(all.length)] : 'main', l = ET.pointsOf(p, d); return l.length ? end(d, l[int(l.length)].id) : pick(); };
      const msg = supply + ' ' + seed + '. mag, ' + i + '. lépés'; let gone = 0, added = 0;
      if (x < .9) { if (ET.connect(p, pick(), pick()).ok) { ok++; added = 1; } else { no++; assert.strictEqual(JSON.stringify(p), js, msg); } }
      else if (x < .97 && p.wires.length) { assert(ET.disconnect(p, p.wires[int(p.wires.length)]).ok); gone = 1; }
      else if (all.length > 8) gone = ET.removeDevice(p, all[int(all.length)].id).cut;
      const now = wired(p); assert.strictEqual(now.length, before.length + added - gone, msg); assert.strictEqual(now.filter(w => !before.includes(w)).length, added, msg);
      const tr = ET.trace(p); assert.deepStrictEqual(tr.bad, [], msg); assertNoLoop(p, msg); assert.strictEqual(JSON.stringify(reopen(p)), JSON.stringify(p), msg);
      ET.allDevices(p).forEach(d => { assert.strictEqual(d.feed || null, tr.feed[d.id] || null, msg); if (tr.phase[d.id]) assert.strictEqual(d.circuit.phase, three ? tr.phase[d.id] : 'L1', msg); });
    }
  }));
  assert(ok > 150 && no > 500, ok + ' ' + no);
});

// ---- Villás elosztósín (17/b) ----
const barAt = (p, b) => ET.barMap(p).find(x => x.bar.id === b.id).tines, states = (p, b) => barAt(p, b).map(t => t.state).join(' '), sameSaved = p => assert.strictEqual(JSON.stringify(reopen(p)), JSON.stringify(p));
// A betáptól az FI-ig bekötött sor: 1F-ben 2P, 3F-ben 4P FI, utána n darab 1P kör
function barPlan(three, n) {
  const p = ET.newProject(S); p.cabinet.modules = 24; if (three) ET.setSupply(p, '3F');
  const add = (type, params, row) => { const d = ET.newDevice(type, S, p.meta.supply); Object.assign(d.params, params); assert(ET.addDevice(p, d, null).ok); if (row !== undefined) assert(ET.placeDevice(p, d.id, row, 23).ok); return d; };
  const fi = add('fi', { poles: three ? '4P' : '2P' }), c = Array.from({ length: n }, () => add('mcb', { poles: '1P' })); c.forEach(d => { d.circuit.power = 2.3; });
  const link = (a, x, b, y) => { const r = ET.connect(p, { dev: a.id || a, pt: x }, { dev: b.id || b, pt: y }); assert(r.ok, r.error); };
  (three ? ['L1', 'L2', 'L3'] : ['L1']).forEach(l => link('main', l, fi, 't' + (three ? l : 'L'))); link('main', 'N', fi, 'tN');
  return { p, fi, c, add, link };
}

t('Villás sín: FI és 5 kismegszakító 1P sínnel 1F-ben: mind az FI-től kap betápot, az FI N pontjánál a villa kimarad', () => {
  const { p, fi, c } = barPlan(false, 5), used = p.rows.map(ET.rowUsed), wires = JSON.stringify(p.wires), spec = ET.suggestBar(p, '1P', null);
  assert.deepStrictEqual(spec, { kind: '1P', row: 0, side: 'bottom', pos: 0, len: 7 });
  const r = ET.addBar(p, spec); assert(r.ok); assert.deepStrictEqual(r.skipped.map(x => x.mod), [1]); assert(/2\. modulnál N pont van, de ez a sáv fázist visz/.test(r.skipped[0].error));
  assert.strictEqual(states(p, r.bar), 'on off on on on on on'); assert.deepStrictEqual(barAt(p, r.bar).map(x => x.label), Array(7).fill('L'));
  c.forEach(d => { assert.strictEqual(d.feed, fi.id); assert.strictEqual(ET.rcdOf(p, d), fi); assert(ET.trace(p).live[d.id]); });
  assert.deepStrictEqual(p.rows.map(ET.rowUsed), used, 'a sín modulhelyet foglal'); assert.strictEqual(JSON.stringify(p.wires), wires);
  assert(Math.abs(ET.loadsUnder(p, fi).L1 - 5 * 10 * p.meta.simultaneity) < 1e-9); assert(!titles(p).some(x => /nincs bekötve|Villás|FI nélkül|hiányzó/.test(x)), titles(p).join()); sameSaved(p);
  // ugyanaz, mint vezetékekkel
  const q = barPlan(false, 5); q.c.forEach(d => q.link(q.fi, 'bL', d, 'bL')); assert.deepStrictEqual(ET.phaseLoads(p), ET.phaseLoads(q.p)); assert.deepStrictEqual(ET.loadsUnder(p, fi), ET.loadsUnder(q.p, q.fi));
  assert(ET.removeBar(p, r.bar.id).ok); assert(!('bars' in p)); c.forEach(d => assert.strictEqual(d.feed, null)); sameSaved(p);
});

t('Villás sín: 4P FI és 1P körök 3P sínnel 3F-ben: a fázisok körönként L1, L2, L3', () => {
  // a sín a köröknél kezdődik, az FI-től három vezeték megy az első három kör pontjára
  const { p, fi, c, link } = barPlan(true, 6), r = ET.addBar(p, { kind: '3P', row: 0, side: 'bottom', pos: 4, len: 6 }); assert(r.ok && !r.skipped.length);
  assert.deepStrictEqual(barAt(p, r.bar).map(x => x.label + (x.kind || '-')), ['L1-', 'L2-', 'L3-', 'L1-', 'L2-', 'L3-']); c.forEach(d => assert.strictEqual(d.feed, null));
  ['L1', 'L2', 'L3'].forEach((l, i) => link(fi, 'b' + l, c[i], 'bL'));
  assert.deepStrictEqual(c.map(d => [d.feed, d.circuit.phase]), ['L1', 'L2', 'L3', 'L1', 'L2', 'L3'].map(l => [fi.id, l])); assert(ET.rcdsOf(p, c[5]).length === 1);
  assert.deepStrictEqual(barAt(p, r.bar).map(x => x.kind), ['L1', 'L2', 'L3', 'L1', 'L2', 'L3']); const L = ET.loadsUnder(p, fi); assert(L.L1 > 0 && Math.abs(L.L1 - L.L2) < 1e-9 && Math.abs(L.L2 - L.L3) < 1e-9); sameSaved(p);
  // ha a sín az FI-hez is hozzáér, a minta az FI N pontján is továbblép: vezeték nélkül, L2, L3, L1 sorrendben
  const b = barPlan(true, 6), s = ET.addBar(b.p, ET.suggestBar(b.p, '3P', b.c[2].id)); assert.deepStrictEqual([s.bar.pos, s.bar.len, s.skipped.map(x => x.mod)], [0, 10, [3]]);
  assert.deepStrictEqual(b.c.map(d => [d.feed, d.circuit.phase]), ['L2', 'L3', 'L1', 'L2', 'L3', 'L1'].map(l => [b.fi.id, l])); sameSaved(b.p);
  // a sávok a rájuk kötött vezetőt veszik fel, nem a feliratukat
  const x = barPlan(true, 3), y = ET.addBar(x.p, { kind: '3P', row: 0, side: 'bottom', pos: 4, len: 3 }); ['L3', 'L1', 'L2'].forEach((l, i) => x.link(x.fi, 'b' + l, x.c[i], 'bL')); assert.deepStrictEqual(barAt(x.p, y.bar).map(z => z.label), ['L3', 'L1', 'L2']); assert.deepStrictEqual(x.c.map(d => d.circuit.phase), ['L3', 'L1', 'L2']);
});

t('Villás sín: 2P sín 1F-ben L és N sávval, 3P+N sín N sávval, a szélesebb osztású készüléknél a villa szabad', () => {
  const p = ET.newProject(S); p.cabinet.modules = 24; const add = (type, params) => { const d = ET.newDevice(type, S, '1F'); Object.assign(d.params, params); assert(ET.addDevice(p, d, null).ok); return d; };
  const fi = add('fi'), a = add('mcb', { poles: '1P+N' }), b = add('mcb', { poles: '1P+N' }), trafo = add('csengotrafo');
  const r = ET.addBar(p, { kind: '2P', row: 0, side: 'bottom', pos: 0, len: 10 }); assert(r.ok && !r.skipped.length); assert.strictEqual(states(p, r.bar), 'on on on on on on free free free free');
  assert.deepStrictEqual(barAt(p, r.bar).slice(0, 4).map(x => x.label), ['L1', 'N', 'L1', 'N']); assert.deepStrictEqual([a.feed, b.feed, trafo.feed, fi.feed], [fi.id, fi.id, null, null]);
  const n = ET.barMap(p)[0].tines.filter(x => x.kind === 'N').map(x => x.pt); assert.deepStrictEqual(n, Array(5).fill(undefined).map((_, i) => i < 3 ? 'bN' : null)); sameSaved(p);
  // 3P+N: a 4P FI-hez a minta kezdete a darabolással igazodik (L1 L2 L3 N)
  const q = barPlan(true, 0), k = q.add('mcb', { poles: '4P' }), z = ET.addBar(q.p, ET.suggestBar(q.p, '3P+N', null)); assert.deepStrictEqual([z.bar.first, z.bar.len, z.skipped.length], [1, 8, 0]);
  assert.deepStrictEqual(barAt(q.p, z.bar).map(x => x.label), ['L1', 'L2', 'L3', 'N', 'L1', 'L2', 'L3', 'N']); assert.strictEqual(k.feed, q.fi.id); sameSaved(q.p);
  assert.deepStrictEqual(ET.setBar(q.p, z.bar.id, { first: 0 }).skipped.map(x => x.mod), [0, 3, 4, 7]);
});

t('Villás sín: ami két vezetőt kötne össze, az elutasítva; villa kihagyása és visszatétele; hurok', () => {
  const { p, fi, c, add, link } = barPlan(true, 6), r = ET.addBar(p, { kind: '1P', row: 0, side: 'bottom', pos: 4, len: 6 }), js = () => JSON.stringify(p); link(fi, 'bL1', c[0], 'bL');
  c.forEach(d => assert.deepStrictEqual([d.feed, d.circuit.phase], [fi.id, 'L1']));
  let was = js(), e = ET.connect(p, { dev: fi.id, pt: 'bL2' }, { dev: c[5].id, pt: 'bL' }); assert(!e.ok && /két különböző fázist kötne össze \(L2 és L1\)/.test(e.error) && /sín/.test(e.error)); assert.strictEqual(js(), was);
  e = ET.connect(p, { dev: c[1].id, pt: 'bL' }, { dev: c[5].id, pt: 'bL' }); assert(!e.ok && /sín már összeköti/.test(e.error)); assert.strictEqual(js(), was); assert(/sín már/.test(ET.connectable(p, { dev: c[1].id, pt: 'bL' })[c[2].id + '|bL']));
  e = ET.connect(p, { dev: fi.id, pt: 'bL1' }, { dev: c[4].id, pt: 'bL' }); assert(!e.ok && /kört zárna/.test(e.error));
  // kihagyva külön köthető, visszatenni csak akkor lehet, ha nem lenne belőle zárlat
  assert(ET.setTine(p, r.bar.id, 5, false).ok); assert.strictEqual(c[5].feed, null); link(fi, 'bL2', c[5], 'bL'); assert.strictEqual(c[5].circuit.phase, 'L2');
  was = js(); e = ET.setTine(p, r.bar.id, 5, true); assert(!e.ok && /10\. modulnál két különböző fázist/.test(e.error)); assert.strictEqual(js(), was); sameSaved(p);
  assert(ET.disconnect(p, { dev: fi.id, pt: 'bL2' }, { dev: c[5].id, pt: 'bL' }).ok); assert(ET.setTine(p, r.bar.id, 5, true).ok); assert.deepStrictEqual([c[5].feed, c[5].circuit.phase, r.bar.off], [fi.id, 'L1', []]);
  assert(!ET.addBar(p, { kind: '3P', row: 0, side: 'bottom', pos: 9, len: 5 }).ok); assert(ET.addBar(p, { kind: '3P', row: 0, side: 'bottom', pos: 10, len: 5 }).ok); assert(ET.addBar(p, { kind: '1P', row: 0, side: 'top', pos: 0, len: 5 }).ok);
  // meglévő vezetékek mellé: a már összekötött pontok villája kimarad, a vezeték marad
  const q = barPlan(false, 3); q.c.forEach(d => q.link(q.fi, 'bL', d, 'bL')); const n = q.p.wires.length, s = ET.addBar(q.p, ET.suggestBar(q.p, '1P', null)); assert.deepStrictEqual(s.skipped.map(x => x.mod), [1, 2, 3, 4]); assert(/más úton már össze van kötve/.test(s.skipped[1].error)); assert.strictEqual(q.p.wires.length, n);
});

t('Villás sín: mozgatás, törlés, pólusváltás után a sín a helyén marad, a zárlatos villa kimarad és az ellenőrzés jelzi', () => {
  const { p, fi, c, link } = barPlan(false, 5), { bar } = ET.addBar(p, ET.suggestBar(p, '1P', null)), pos = JSON.stringify(p.bars);
  assert(ET.placeDevice(p, c[4].id, 0, 15).ok); assert.strictEqual(c[4].feed, null); assert.strictEqual(states(p, bar), 'on off on on on on free'); assert.strictEqual(JSON.stringify(p.bars), pos); sameSaved(p);
  assert(ET.placeDevice(p, c[4].id, 0, 6).ok); assert.strictEqual(c[4].feed, fi.id);
  assert.strictEqual(ET.removeDevice(p, c[2].id).ok, true); assert.strictEqual(c[3].feed, fi.id); assert.strictEqual(states(p, bar), 'on off on on free on on');
  const cp = ET.duplicateDevice(p, c[1].id); assert.strictEqual(cp.dev.feed, fi.id, 'a sín fölé került másolat is hozzáér'); sameSaved(p);
  // 1P+N: az N pontja a fázissáv fölé kerül
  assert(ET.removeDevice(p, c[3].id).ok); ET.setParam(p, cp.dev.id, 'poles', '1P+N'); assert.strictEqual(states(p, bar), 'on off on on on bad on'); assert(ET.analyze(p, S).issues.some(i => i.level === 'error' && /Villás sín.*kihagyott villa/.test(i.title) && /6\. modulnál N pont/.test(i.text) && i.id === cp.dev.id)); sameSaved(p);
  assert.strictEqual(ET.barProblems(p).length, 1); assert(ET.setTine(p, bar.id, 5, false).ok); assert(!titles(p).some(x => /kihagyott villa/.test(x)));
  // az FI törlésekor a bekötetlenek közé számít mind, visszatéve magától nem lesz kötés
  const gone = ET.removeDevice(p, fi.id); assert.strictEqual(gone.unwired.length, ET.circuits(p).length); ET.circuits(p).forEach(x => assert.strictEqual(x.dev.feed, null)); assert(p.bars.length === 1); sameSaved(p);
  // két külön fázison lévő kör egymás mellé, a sín alá kerül
  const q = barPlan(true, 2), b2 = ET.addBar(q.p, { kind: '1P', row: 0, side: 'bottom', pos: 4, len: 3 }).bar; assert(ET.placeDevice(q.p, q.c[1].id, 0, 12).ok); q.link(q.fi, 'bL1', q.c[0], 'bL'); q.link(q.fi, 'bL2', q.c[1], 'bL');
  assert(ET.placeDevice(q.p, q.c[1].id, 0, 5).ok); assert.strictEqual(states(q.p, b2), 'on bad free'); assert.deepStrictEqual(q.c.map(d => d.circuit.phase), ['L1', 'L2']); assert.strictEqual(q.p.wires.length, 6); assert(/zárlat/.test(ET.barProblems(q.p)[0].tine.error)); sameSaved(q.p);
  // keskenyebb sor: a sín megmarad, az ellenőrzés jelzi
  ET.setBar(q.p, b2.id, { pos: 8, len: 10 }); ET.reflow(q.p, () => { q.p.cabinet.modules = 12; }); assert.strictEqual(q.p.bars[0].len, 10); assert(titles(q.p).some(x => /túlnyúlik/.test(x))); sameSaved(q.p);
});

t('Villás sín: kombi, visszatáplált oldal, betáp nélküli rész: nem keletkezik hamis FI-védelem', () => {
  // két kombi felső pontja közös sínen: egyik sem védi a másikat
  const p = ET.newProject(S), k = [0, 1].map(() => { const d = ET.newDevice('kombi', S, '1F'); assert(ET.addDevice(p, d, null).ok); return d; }); const s = ET.suggestBar(p, '2P', k[0].id); assert.deepStrictEqual([s.side, s.len], ['top', 4]); assert(ET.addBar(p, s).ok);
  assert(ET.connect(p, { dev: 'main', pt: 'L1' }, { dev: k[0].id, pt: 'tL' }).ok); assert.deepStrictEqual(k.map(d => d.feed), ['main', 'main']); assert.deepStrictEqual(ET.rcdsOf(p, k[1]), [k[1]]); sameSaved(p);
  // az FI alá, a sínre közvetlenül kötött betáp megkerüli az FI-t
  const { p: q, fi, c } = barPlan(false, 3); q.wires.slice().filter(w => [w.a, w.b].some(e => e.pt === 'tL')).forEach(w => assert(ET.disconnect(q, w).ok)); assert(ET.addBar(q, ET.suggestBar(q, '1P', null)).ok); c.forEach(d => assert.strictEqual(d.feed, fi.id, 'betáp nélkül is az FI a forrás'));
  assert(ET.connect(q, { dev: 'main', pt: 'L1' }, { dev: c[0].id, pt: 'bL' }).ok); c.forEach(d => { assert.strictEqual(d.feed, 'main'); assert.strictEqual(ET.rcdOf(q, d), null); }); sameSaved(q);
});

t('Villás sín: hibás adat fájlból nem okoz elakadást, a sín nélküli terv változatlan', () => {
  const { p } = barPlan(false, 5); assert(!('bars' in p) && !('bars' in reopen(p)) && !('bars' in full(ET.TEMPLATES[0])));
  const good = { id: 'x', kind: '1P', row: 0, side: 'bottom', pos: 0, len: 7, first: 0, off: [1] }, open = bars => { const q = JSON.parse(JSON.stringify(p)); q.bars = bars; const r = ET.normalize(q, S); ET.analyze(r, S); ET.bom(r, S); ET.wireMap(r); sameSaved(r); return r; };
  [null, 5, 'x', {}, [], [null, 3, 'a', {}, []], [{ kind: '1P' }], [{ kind: 'toString', row: 0, side: 'top', pos: 0, len: 3 }], [{ ...good, row: 99 }], [{ ...good, row: '0' }], [{ ...good, row: -1 }], [{ ...good, side: 'x' }]].forEach(x => assert(!('bars' in open(x)), JSON.stringify(x)));
  const fixed = open([good, { ...good, side: 'top', pos: -4, len: 1e9, off: [3, 'a', 3, -1, 99, null] }, { ...good, row: 1, pos: 1e9, len: null, off: 'x', first: {} }, { ...good, pos: 3 }]).bars; assert.strictEqual(fixed.length, 3, 'az egymásra kerülő sín kimarad');
  assert.deepStrictEqual(fixed[0], good); assert.deepStrictEqual([fixed[1].pos, fixed[1].len, fixed[1].off], [0, 18, [3]]); assert.strictEqual(new Set(fixed.map(b => b.id)).size, 3);
  const bad = open([{ ...good, off: [] }]); assert.strictEqual(states(bad, bad.bars[0]), 'on bad on on on on on'); assert.strictEqual(ET.barProblems(bad).length, 1);
});

t('Villás sín: anyagjegyzék fajtánként, darabszám, összes modul, az automatikus fésűs sín nem duplázódik', () => {
  const p = full(ET.TEMPLATES[0]), items = () => ET.bom(p, S).items, comb = () => items().find(i => /Fésűs/.test(i.name)); assert.strictEqual(comb().qty, 2);
  p.wires = p.wires.filter(w => w.a.dev === 'main'); const add = spec => { const r = ET.addBar(p, spec); assert(r.ok, r.error); return r.bar; };
  add(ET.suggestBar(p, '1P', null)); assert.strictEqual(comb().qty, 1); add(ET.suggestBar(p, '1P', p.rows[2][0].id)); assert.strictEqual(comb(), undefined);
  let it = items().find(i => i.name === 'Villás elosztósín 1P'); assert.deepStrictEqual([it.qty, it.unit, it.detail, it.price], [12, 'modul', '2 db: 7 + 5 modul; 1 db 18 modulos szálból kivágható', 0]);
  add({ kind: '1P', row: 0, side: 'top', pos: 0, len: 12 }); it = items().find(i => i.name === 'Villás elosztósín 1P'); assert.strictEqual(it.detail, '3 db: 12 + 7 + 5 modul; 2 db 18 modulos szálból kivágható');
  add({ kind: '3P', row: 1, side: 'top', pos: 0, len: 12 }); assert.strictEqual(items().find(i => i.name === 'Villás elosztósín 3P').qty, 12); assert(ET.bomCsv(p, S).includes('Villás elosztósín 1P (3 db: 12 + 7 + 5 modul'));
  // három 12-es darab két szál hosszúságú, de két szálból nem vágható ki: a szálszám nem kerül ki
  add({ kind: '3P', row: 2, side: 'top', pos: 0, len: 12 }); add({ kind: '3P', row: 0, side: 'bottom', pos: 0, len: 12 }); assert.strictEqual(items().find(i => i.name === 'Villás elosztósín 3P').detail, '3 db: 12 + 12 + 12 modul');
});

t('Anyagjegyzék: az automatikus fésűs sín a régi módban marad, vezetékkel vagy villás sínnel bekötött sorra nem kerül', () => {
  const combs = p => ET.bom(p, S).items.filter(i => /Fésűs/.test(i.name)).map(i => i.qty), link = (p, a, x, b, y) => { const r = ET.connect(p, { dev: a, pt: x }, { dev: b, pt: y }); assert(r.ok, r.error); };
  for (const [i, n] of [[0, 2], [1, 3]]) {
    const old = full(ET.TEMPLATES[i]); assert.deepStrictEqual(combs(old), [n]); assert.deepStrictEqual(combs(ET.normalize(ET.util.clone(old), S)), [n]); // régi terv, csak fázissal
    const raw = ET.newProject(S, ET.TEMPLATES[i]); assert.deepStrictEqual(combs(raw), [n]); // egyetlen vezeték sincs
    const mats = p => ET.bom(p, S).items.filter(x => !/Fésűs/.test(x.name)), before = mats(old); npe(old); assert.deepStrictEqual(combs(old), []); assert.deepStrictEqual(mats(old), before); // kézzel, teljesen bekötve
    // soronként: a még bekötetlen sorokra megmarad a becslés
    const three = i === 1, fi = raw.rows[1].find(d => d.type === 'fi'), c = raw.rows[1].filter(d => d.circuit), N = ET.allDevices(raw).find(d => d.params.pole === 'N').id;
    link(raw, N, 'N', fi.id, 'tN'); assert.deepStrictEqual(combs(raw), [n]);
    c.forEach((d, k) => link(raw, fi.id, 'b' + (three ? d.circuit.phase : 'L'), d.id, 'bL')); assert.deepStrictEqual(combs(raw), [n - 1]);
  }
});

t('Villás sín: 1500 véletlen lépés: nincs csendes zárlat vagy hurok, minden kimaradt villa jelezve, az újranyitás nem változtat', () => {
  let bars = 0, bads = 0;
  ['1F', '3F'].forEach((supply, si) => [1, 2, 3, 4, 5].forEach(seed => {
    const three = si === 1, rnd = rng(seed * 77 + si), int = k => Math.floor(rnd() * k), pick = a => a[int(a.length)];
    const [p] = bare(supply, 'N+PE', ...terms(supply), ['fi', { poles: three ? '4P' : '2P' }], ['mcb'], ['mcb'], ['mcb', { poles: '1P+N' }], ['mcb'], ['fi', { poles: '2P' }], ['kombi'], ['mcb', { poles: three ? '3P' : '2P' }], ['mcb'], ['fazisjelzo']);
    for (let i = 0; i < 150; i++) {
      const msg = supply + ' ' + seed + '/' + i, all = ET.allDevices(p), x = rnd(), pt = () => { const d = int(5) ? pick(all) : 'main', l = ET.pointsOf(p, d); return l.length ? { dev: d.id || d, pt: pick(l).id } : null; }, js = JSON.stringify(p), wires = p.wires.length, b = p.bars && pick(p.bars); let res;
      if (x < .45) { res = ET.connect(p, pt(), pt()); assert.strictEqual(p.wires.length, wires + (res.ok ? 1 : 0), msg); }
      else if (x < .6) res = ET.addBar(p, { kind: pick(ET.BAR_ORDER), row: int(p.rows.length), side: pick(['top', 'bottom']), pos: int(p.cabinet.modules), len: 1 + int(9) });
      else if (x < .66 && b) res = ET.setBar(p, b.id, pick([{ pos: int(9) }, { len: 1 + int(12) }, { kind: pick(ET.BAR_ORDER) }, { side: 'top' }, { row: int(p.rows.length) }]));
      else if (x < .76 && b) res = ET.setTine(p, b.id, int(b.len), !!int(2));
      else if (x < .8 && b) res = ET.removeBar(p, b.id);
      else if (x < .94) { res = ET.placeDevice(p, pick(all).id, int(p.rows.length), int(p.cabinet.modules)); assert.strictEqual(p.wires.length, wires, msg); }
      else if (x < .97 && wires) res = ET.disconnect(p, pick(p.wires)); else res = { ok: true };
      if (!res.ok) assert.strictEqual(JSON.stringify(p), js, msg);
      const gaps = ET.wiringGaps(p), map = ET.barMap(p), tr = ET.trace(p), bad = ET.barProblems(p); assertListMatches(p, msg); assert.deepStrictEqual(tr.bad, [], msg); bars += map.length; bads += bad.length;
      assert.strictEqual(ET.analyze(p, S).issues.filter(q => /kihagyott villa/.test(q.title)).length, bad.length, msg);
      // egy sávon csak egyféle vezető van: a vezetékek és a sávok együtt, függetlenül bejárva
      const at = {}, join = {}; const name = e => e.dev + '|' + e.pt, tie = (a, c) => { (join[a] = join[a] || []).push(c); (join[c] = join[c] || []).push(a); };
      ['main', ...ET.allDevices(p)].forEach(d => ET.pointsOf(p, d).forEach(q => { const k = (d.id || d) + '|' + q.id; at[k] = q.wire; if (d !== 'main' && ET.pointSpec(d.type).poles && q.side === 'top') tie(k, d.id + '|b' + q.id.slice(1)); }));
      p.wires.forEach(w => tie(name(w.a), name(w.b))); map.forEach(m => m.tines.forEach(q => { if (q.state === 'on') tie(name(q), 'sín ' + m.bar.id + q.lane); })); const seen = {};
      Object.keys(at).forEach(k => { if (seen[k]) return; const todo = [k], kinds = new Set(); seen[k] = true; for (const n of todo) { if (at[n] && at[n] !== 'L') kinds.add(at[n]); (join[n] || []).forEach(m => { if (!seen[m]) { seen[m] = true; todo.push(m); } }); if (at[n] === 'L') kinds.add('L?'); }
        const real = [...kinds].filter(z => z !== 'L?'); assert(real.length < 2 && !(kinds.has('L?') && real.some(z => /N|PE/.test(z))), msg + ': ' + [...kinds]);
        // ami össze van kötve valamivel, de nem ér el a betápig, arról szól jelzés; ami elér, arról nem mondja, hogy nem
        const devs = [...new Set(todo.filter(z => z.includes('|')).map(z => z.split('|')[0]))]; if (todo.some(z => z.startsWith('main|'))) assert(!gaps.some(g => g.dead.some(e => seen[g.dev.id + '|' + e.id] && todo.includes(g.dev.id + '|' + e.id))), msg); else if (devs.length > 1) assert(devs.some(z => gaps.some(g => g.level !== 'tip' && g.dev.id === z)), msg + ': jelzés nélküli, betáp nélküli rész'); });
      ET.allDevices(p).forEach(d => { assert.strictEqual(d.feed || null, tr.feed[d.id] || null, msg); const up = ET.upstream(p, d); assert(!up.length || ET.feedOf(p, up[up.length - 1]) === null || ET.feedOf(p, up[up.length - 1]) === 'main', msg + ': önmagába tér vissza'); });
      assert.strictEqual(JSON.stringify(reopen(p)), JSON.stringify(p), msg);
    }
  }));
  assert(bars > 500 && bads > 20, bars + ' ' + bads);
});

// ---- Bekötetlen pontok (18. feladat) ----
const gapsOf = (p, name) => ET.wiringGaps(p).map(g => [g.level, name(g.dev), ET.pointList(g.open), ET.pointList(g.dead)].join(' | '));
const wiringOf = p => ET.analyze(p, S).issues.filter(i => /beköt|betáp|N nélkül|régi kötése|fázisra köti/.test(i.title));
[['1F', 'N+PE'], ['1F', 'PEN'], ['3F', 'N+PE'], ['3F', 'PEN']].forEach(([supply, earthing]) => t('Bekötetlen pontok: a felhasználó bekötése lépésenként, mindig pontosan a még hiányzó kötelező pont látszik: ' + supply + ', ' + earthing, () => {
  const three = supply === '3F', Ls = three ? ['L1', 'L2', 'L3'] : ['L1'], pl = l => three ? l : 'L', LL = three ? 'L1, L2, L3' : 'L';
  const [p, ...all] = bare(supply, earthing, ...terms(supply), ['spd', { poles: three ? '3P+N' : '1P+N' }], ['fi', { poles: three ? '4P' : '2P' }], ['kombi', { poles: three ? '3P+N' : '1P+N' }], ['mcb'], ['mcb', { poles: three ? '3P' : '2P' }]);
  const L = all.slice(0, Ls.length), [N, PE, spd, fi, kb, a, b] = all.slice(Ls.length), nm = d => d === spd ? 'spd' : d === fi ? 'fi' : d === kb ? 'kombi' : d === a ? 'a' : d === b ? 'b' : d.params.pole;
  const full = ['L1', ...(three ? ['L2', 'L3'] : []), 'N', 'PE'].map(x => `error | ${x} | ${x === 'PE' ? 'a' : 'az'} ${ET.poleName({ pole: x, ph: supply })} | `).concat(`error | spd | a felső ${LL} és PE, az alsó N | `, `error | fi | a felső ${LL} és N | `, `error | kombi | a felső ${LL} és N | `, 'error | a | az alsó L | ', `error | b | az alsó ${three ? 'L1, L2 és L3' : 'L'} | `);
  let left = full.slice(); assert.deepStrictEqual(gapsOf(p, nm), left); assert.deepStrictEqual(wiringOf(p).map(i => i.title), ['Még nincs bekötve semmi']); assert(wiringOf(p)[0].text.startsWith(all.length + ' készülék'));
  const step = (links, name, now) => { link(p, ...links); left = left.map(x => x.split(' | ')[1] === name ? now && `error | ${name} | ${now} | ` : x).filter(Boolean); assert.deepStrictEqual(gapsOf(p, nm), left, name + ' után'); };
  Ls.forEach((l, i) => step([['main', l, L[i], l]], l, ''));
  // PEN: a PE kapocsra érkezik, az N-kapocs azon át kapja; a szétválasztásig az N hiányzik
  if (earthing === 'PEN') { step([['main', 'PEN', PE, 'PE']], 'PE', ''); step([[PE, 'PE', N, 'N']], 'N', ''); } else { step([['main', 'N', N, 'N']], 'N', ''); step([['main', 'PE', PE, 'PE']], 'PE', ''); }
  step([[PE, 'PE', spd, 'tPE']], 'spd', `a felső ${three ? 'L1, L2 és L3' : 'L'}, az alsó N`); step(Ls.map((l, i) => [L[i], l, spd, 't' + pl(l)]), 'spd', 'az alsó N'); step([[N, 'N', spd, 'bN']], 'spd', '');
  if (three) { step([[spd, 'tL1', fi, 'tL1']], 'fi', 'a felső L2, L3 és N'); step([[spd, 'tL2', fi, 'tL2'], [spd, 'tL3', fi, 'tL3']], 'fi', 'a felső N'); } else step([[spd, 'tL', fi, 'tL']], 'fi', 'a felső N');
  const one = wiringOf(p).find(i => i.id === fi.id); assert.deepStrictEqual([one.level, one.title, one.pt], ['error', 'FI 1: nincs bekötve a felső N', 'tN']);
  step([[N, 'N', fi, 'tN']], 'fi', ''); // az FI alsó N pontját nem kéri
  step(Ls.map((l, i) => [L[i], l, kb, 't' + pl(l)]), 'kombi', 'a felső N'); step([[N, 'N', kb, 'tN']], 'kombi', ''); // a kör N, PE vezetőjét sem
  step([[fi, 'b' + pl('L1'), a, 'bL']], 'a', ''); step(three ? Ls.map(l => [fi, 'b' + l, b, 'b' + l]) : [[fi, 'bL', b, 'bL']], 'b', ''); // a 2P kismegszakító N pontját sem
  assert.deepStrictEqual(left, []); assert.deepStrictEqual(wiringOf(p), []); assert(ET.analyze(p, S).passed.includes('Minden készülék be van kötve')); assert.deepStrictEqual(ET.wiringList(p).open, []); assertListMatches(p);
}));

t('Vezetékfolytonosság: az összekötött, de a betápig el nem jutó N, PE és fázis egyszer, a betáphoz legközelebbi készüléknél szerepel', () => {
  const [p, l, n, pe, spd, fi, f2, a] = bare('1F', 'N+PE', ...terms('1F'), ['spd', { poles: '1P+N' }], ['fi'], ['fi'], ['mcb']), nm = d => ({ [l.id]: 'L', [n.id]: 'N', [pe.id]: 'PE', [spd.id]: 'spd', [fi.id]: 'fi1', [f2.id]: 'fi2', [a.id]: 'a' })[d.id] || d.type;
  link(p, ['main', 'L1', l, 'L1'], [l, 'L1', spd, 'tL'], [spd, 'tL', fi, 'tL'], [spd, 'tL', f2, 'tL'], [fi, 'bL', a, 'bL']);
  // az N-kapocs, a levezető és az FI-k össze vannak kötve, de a betáptól nem jön N
  link(p, [n, 'N', spd, 'bN'], [n, 'N', fi, 'tN'], [n, 'N', f2, 'tN'], [pe, 'PE', spd, 'tPE']); assert.deepStrictEqual(gapsOf(p, nm), ['error | N |  | az N', 'error | PE |  | a PE']);
  let i = wiringOf(p); assert.strictEqual(i.length, 1); assert.deepStrictEqual([i[0].title, named(i[0])], ['Főelosztó kapcsok: nincs bekötve a betáphoz az N és PE', [n.id, pe.id]]);
  link(p, ['main', 'PE', pe, 'PE'], ['main', 'N', n, 'N']); assert.deepStrictEqual(gapsOf(p, nm), []);
  // két FI felső N-je csak egymással van összekötve
  [[n, fi], [n, f2]].forEach(([x, y]) => assert(ET.disconnect(p, end(x, 'N'), end(y, 'tN')).ok)); link(p, [fi, 'tN', f2, 'tN']); assert.deepStrictEqual(gapsOf(p, nm), ['error | fi1 |  | a felső N']);
  i = wiringOf(p); assert.deepStrictEqual(i.map(x => [x.title, x.id, x.pt]), [['FI 1: a felső N nem jut el a betápig', fi.id, 'tN']]); assert(i[0].text.includes('Össze van kötve ezzel: FI 2 felső N')); assert(!ET.analyze(p, S).passed.includes('Minden készülék be van kötve'));
  // az FI alsó N-jére kötött betáp nem helyettesíti a felsőt (a felhasználó szabálya)
  assert(ET.disconnect(p, end(fi, 'tN'), end(f2, 'tN')).ok); link(p, [n, 'N', f2, 'tN'], [n, 'N', fi, 'bN']); assert.deepStrictEqual(gapsOf(p, nm), ['error | fi1 | a felső N | ']);
  // szabály nélküli készülékek egymással összekötött N-je figyelmeztetés; ha csak hiányzik, közös javaslat
  link(p, [n, 'N', fi, 'tN']); const [t1, t2] = ['csengotrafo', 'jelzolampa'].map(x => { const d = ET.newDevice(x, S, '1F'); assert(ET.addDevice(p, d, null).ok); return d; });
  assert.deepStrictEqual(wiringOf(p).map(x => [x.level, x.title]), [['error', 'Csengőtrafó: nincs bekötve'], ['error', 'Jelzőlámpa: nincs bekötve']]);
  link(p, [l, 'L1', t1, 'tL'], [l, 'L1', t2, 'tL']); i = wiringOf(p); assert.deepStrictEqual(i.map(x => [x.level, x.title, named(x)]), [['tip', 'N nélkül: Csengőtrafó, Jelzőlámpa', [t1.id, t2.id]]]);
  link(p, [t1, 'tN', t2, 'tN']); assert.deepStrictEqual(wiringOf(p).map(x => [x.level, x.title]), [['warn', 'Csengőtrafó: a felső N nem jut el a betápig']]); link(p, [t2, 'bN', n, 'N']); assert.deepStrictEqual(wiringOf(p), []); // a készüléken át is folytonos
});

t('Régi, vezetékkel meg nem valósítható kötés: érthető jelzés, amíg újra be nem kötik; a számítás a régi adattal megy', () => {
  // L2 kör az L1-re kötött 2P FI alatt
  const p = ET.newProject(S), fi = ET.newDevice('fi', S, '3F'), [a, b] = [1, 2].map(() => ET.newDevice('mcb', S, '3F')); p.cabinet.modules = 24; ET.setSupply(p, '3F'); fi.params.poles = '2P'; [fi, a, b].forEach(d => { assert(ET.addDevice(p, d, null).ok); }); fi.feed = 'main'; a.feed = b.feed = fi.id; b.circuit.phase = 'L2'; delete p.wires;
  const q = ET.normalize(JSON.parse(JSON.stringify(p)), S), B = ET.find(q, b.id).dev, f = ET.rcds(q)[0], mine = () => ET.analyze(q, S).issues.filter(i => i.id === b.id && /fázisra köti/.test(i.title));
  assert.deepStrictEqual([B.feed, B.circuit.phase, ET.trace(q).phase[b.id]], [fi.id, 'L2', 'L1']); assert.deepStrictEqual(mine().map(i => [i.level, i.title, i.pt]), [['error', '2. kör: a vezetéke az L1 fázisra köti, de L2 van beállítva', 'bL']]); assert(/régi változatából/.test(mine()[0].text));
  assert(titles(q).includes('FI 1: 2 pólusú FI több fázison')); assert.strictEqual(ET.wiringList(q).open.filter(g => g.dev === B)[0].phase, 'L1');
  assert(ET.disconnect(q, end(f, 'bL'), end(B, 'bL')).ok); link(q, ['main', 'L2', B, 'bL']); assert.deepStrictEqual([mine(), B.circuit.phase], [[], 'L2']);
  // a forrás megvan a mentésben, de vezeték nem vezethet belőle: a kapocs vezetője más fázis, mint az FI pólusa
  const r = bare('3F', 'N+PE', ['fokapocs', { pole: 'L2' }], ['kombi', { poles: '3P+N' }])[0], [k2, kb] = ET.allDevices(r); kb.feed = k2.id; const w = ET.analyze(r, S).issues.find(i => i.id === kb.id && /régi kötése/.test(i.title)); assert.strictEqual(w.level, 'error'); assert(/korábbi változatában innen: Főelosztó kapocs L2/.test(w.text) && /Két különböző fázis nem köthető össze/.test(w.text), w.text); assert(!ET.analyze(r, S).issues.some(i => i.id === kb.id && /nincs bekötve/.test(i.title)));
});

t('Bekötetlen kismegszakítók: soronként egy közös jelzés, mindegyik készülék benne van; a rajzon is mindegyik kap jelet', () => {
  const p = npe(full(ET.TEMPLATES[1])), rows = p.rows.map(r => r.filter(d => d.type === 'mcb').map(d => d.id)); ET.rcds(p).forEach(f => p.wires.slice().filter(w => [w.a, w.b].some(e => e.dev === f.id && e.pt[0] === 'b')).forEach(w => assert(ET.disconnect(p, w).ok)));
  const iss = wiringOf(p), marks = ET.issuesByDevice(ET.analyze(p, S)), big = rows.filter(r => r.length > 2); assert(big.length > 1);
  assert.deepStrictEqual(iss.filter(i => i.items).map(named), big); iss.filter(i => i.items).forEach(i => { assert.match(i.title, new RegExp('^\\d\\. sor: ' + i.items.length + ' kismegszakító nincs bekötve$')); i.items.forEach(x => assert(/^\d+\. kör · ./.test(x.name) && /^bL1?$/.test(x.pt))); });
  assert.deepStrictEqual(iss.filter(i => /kismegszakító|kör/.test(i.title)).flatMap(named).sort(), rows.flat().sort()); rows.flat().forEach(id => assert.strictEqual(marks[id], 'error'));
  assert.strictEqual(new Set(iss.flatMap(named)).size, iss.flatMap(named).length, 'egy készülék csak egyszer');
});

t('Kötési lista: a teljes bekötés sorai a szerelési sorrendben, az azonos pontból indulók egy sorban; a villás sín külön, a kimaradó villával', () => {
  const [p, l, n, pe, spd, f1, f2, a, b, c, d] = bare('1F', 'N+PE', ...terms('1F'), ['spd', { poles: '1P+N' }], ['fi'], ['fi'], ['mcb'], ['mcb'], ['mcb'], ['mcb']), nm = x => ({ [l.id]: 'L', [n.id]: 'N', [pe.id]: 'PE', [spd.id]: 'levezető', [f1.id]: 'FI1', [f2.id]: 'FI2', [a.id]: '1', [b.id]: '2', [c.id]: '3', [d.id]: '4' })[x.id];
  link(p, [f1, 'bL', b, 'bL'], [f1, 'bL', a, 'bL'], [n, 'N', f2, 'tN'], [n, 'N', f1, 'tN'], [n, 'N', spd, 'bN'], [spd, 'tL', f2, 'tL'], [spd, 'tL', f1, 'tL'], [pe, 'PE', spd, 'tPE'], [l, 'L1', spd, 'tL'], ['main', 'N', n, 'N'], ['main', 'PE', pe, 'PE'], ['main', 'L1', l, 'L1']);
  const pos = ET.places(p, 0), at = x => pos[p.rows[0].indexOf(x)]; assert(ET.placeDevice(p, c.id, 1, 2).ok && ET.placeDevice(p, d.id, 1, 3).ok && ET.placeDevice(p, f2.id, 1, 0).ok); assert(at(a) > 0); const { bar } = ET.addBar(p, { kind: '1P', row: 1, side: 'bottom', pos: 0, len: 5 });
  assert.deepStrictEqual(listOf(p, nm), [['terminals', ['L1 main > L', 'N main > N', 'PE main > PE']], ['spd', ['L1 L > levezető', 'N N > levezető', 'PE PE > levezető']], ['fi', ['L1 levezető > FI1, FI2', 'N N > FI1, FI2']], ['rcd:FI1', ['L1 FI1 > 1, 2']], ['rcd:FI2', []]]);
  const [x] = ET.wiringList(p).bars; assert.strictEqual(x.bar, bar); assert.deepStrictEqual([x.lanes.map(y => [y.label, y.pts.map(z => [nm(ET.find(p, z.dev).dev), z.pt, z.mod])]), x.out.map(z => [z.mod, z.dev, z.pt]), x.free], [[['L', [['FI2', 'bL', 0], ['3', 'bL', 2], ['4', 'bL', 3]]]], [[1, f2.id, 'bN']], [4]]);
  assert.deepStrictEqual(ET.wiringList(p).open, []); assertListMatches(p);
  // PEN: a szétválasztás a kapcsoknál
  const q = bare('1F', 'PEN', ...terms('1F'))[0], [, qn, qp] = ET.allDevices(q); link(q, ['main', 'PEN', qp, 'PE'], [qp, 'PE', qn, 'N']); assert.deepStrictEqual(listOf(q, y => y.params.pole), [['terminals', ['PEN main > PE', 'N PE > N']]]);
});

// ---- Nulla- és PE-gyűjtősín (21) ----
const bus = (p, kind, patch) => { const { bar } = ET.addBusbar(p, kind); if (patch) assert(ET.setBusbar(p, bar.id, patch).ok); return bar; };
const no = (p, a, x, b, y, re) => { const js = JSON.stringify(p), r = ET.connect(p, end(a, x), end(b, y)); assert(!r.ok); assert.match(r.error, re); assert.strictEqual(JSON.stringify(p), js); };
const noOverlap = p => ET.busbarLayout(p).forEach(lane => lane.forEach(line => line.forEach((x, i) => { assert(x.col >= 0 && x.col + x.m <= p.cabinet.modules); line.forEach((y, j) => { if (j > i) assert(x.col + x.m <= y.col || y.col + y.m <= x.col, 'átfedés'); }); })));

t('Gyűjtősín: alapból 16 közös furat, az utolsó sor alatt; nem foglal modulhelyet; egy sávban nem fedik egymást; sorszám és saját felirat', () => {
  const p = ET.newProject(S, ET.TEMPLATES[0]), used = p.rows.map(ET.rowUsed), before = ET.analyze(p, S);
  const a = bus(p, 'N'), b = bus(p, 'N', { label: 'FI 2' }), c = bus(p, 'PE');
  assert.deepStrictEqual([a.kind, a.no, a.lane, a.pos, a.len, a.holes], ['N', 1, p.cabinet.rows, 0, ET.BUSBAR.len, 16]); assert.deepStrictEqual([a, b, c].map(x => ET.devName(p, x)), ['Nullasín 1', 'Nullasín 2 · FI 2', 'PE-sín 1']);
  assert.deepStrictEqual(ET.busbarLayout(p).map(l => l.map(x => x.map(y => y.bar.id))), [[], [], [], [[a.id], [b.id], [c.id]]]); noOverlap(p);
  const pts = ET.pointsOf(p, a); assert.strictEqual(pts.length, 16); assert(pts.every((x, i) => x.id === 'f' + (i + 1) && x.wire === 'N' && x.side === 'both' && x.at > 0 && x.at < a.len && (!i || x.at > pts[i - 1].at)));
  assert.deepStrictEqual(p.rows.map(ET.rowUsed), used); const res = ET.analyze(p, S); assert.deepStrictEqual([res.count.error, res.count.warn, res.stats], [before.count.error, before.count.warn, before.stats]);
  assert.deepStrictEqual(res.issues.filter(i => [a.id, b.id, c.id].includes(i.id)).map(i => [i.level, i.title, i.pt]), [['tip', 'Nullasín 1: nincs rajta vezeték', 'f1'], ['tip', 'Nullasín 2 · FI 2: nincs rajta vezeték', 'f1'], ['tip', 'PE-sín 1: nincs rajta vezeték', 'f1']]);
  // széles szekrényben egymás mellé fér; törlés után a többi sorszáma marad, a legkisebb szabad szám újra kiosztható
  const q = ET.newProject(S); q.cabinet.modules = 24; const [x, y] = [bus(q, 'N'), bus(q, 'PE')]; assert.deepStrictEqual([x.pos, y.pos, ET.busbarLayout(q)[2].length], [0, ET.BUSBAR.len, 1]);
  assert(ET.removeBusbar(p, a.id).ok); assert.strictEqual(ET.devName(p, b), 'Nullasín 2 · FI 2'); assert.strictEqual(bus(p, 'N').no, 1); [...p.busbars].forEach(z => ET.removeBusbar(p, z.id)); assert(!('busbars' in p)); assert(!ET.addBusbar(p, 'L').ok);
});

t('Gyűjtősín: N csak N-hez, PE csak PE-hez köthető, egy furatba egy vezeték; közös pontként visz tovább, az elutasítás nem változtat a terven', () => {
  const [p, l, n, pe, spd, fi, c] = bare('1F', 'N+PE', ...terms('1F'), ['spd', { poles: '1P+N' }], ['fi'], ['mcb']), N = bus(p, 'N'), N2 = bus(p, 'N'), G = bus(p, 'PE');
  link(p, ['main', 'N', n, 'N'], [n, 'N', N, 'f3'], [N, 'f16', fi, 'tN'], ['main', 'PE', pe, 'PE'], [pe, 'PE', G, 'f1'], [G, 'f2', spd, 'tPE'], [fi, 'bN', N2, 'f8']);
  no(p, l, 'L1', N, 'f1', /különböző vezetők/); no(p, l, 'L1', G, 'f5', /különböző vezetők/); no(p, n, 'N', G, 'f5', /különböző vezetők.*Csak PEN betápnál/); no(p, N, 'f1', G, 'f5', /különböző vezetők/); no(p, spd, 'bN', G, 'f5', /különböző vezetők/);
  no(p, spd, 'bN', N, 'f3', /3\. furat foglalt: egy furatba egy vezeték/); no(p, n, 'N', N, 'f4', /már rá van kötve erre a sínre/); no(p, N, 'f1', N, 'f2', /sín belül közös/); no(p, c, 'bL', N, 'f1', /különböző vezetők/); no(p, spd, 'bN', N, 'f17', /nem található/);
  const can = ET.connectable(p, end(spd, 'bN')); assert.strictEqual(can[N.id + '|f1'], null); assert.match(can[N.id + '|f3'], /foglalt/); assert.match(can[G.id + '|f5'], /különböző/); assert.strictEqual(Object.keys(can).filter(k => k.startsWith(N.id + '|')).length, 16);
  link(p, [spd, 'bN', N, 'f2']); assert.deepStrictEqual(ET.wiringGaps(p).filter(g => g.dev === spd).map(g => g.open.map(x => x.id)), [['tL']]); // a sínen át az N és a PE is a betápig ér
  // a vezetékek iránya és a kötési lista: a valódi furattal, az FI-ről táplált sín az FI alatt
  const w = ET.wireMap(p).wires.map(x => [x.from, x.to].map(e => ET.pointName(p, e)).join(' > ')); ['Főelosztó kapocs N > Nullasín 1, 3. furat', 'Nullasín 1, 16. furat > FI 1 felső N', 'Nullasín 1, 2. furat > Túlfeszültség-levezető alsó N', 'Főelosztó kapocs PE > PE-sín 1, 1. furat', 'PE-sín 1, 2. furat > Túlfeszültség-levezető felső PE', 'FI 1 alsó N > Nullasín 2, 8. furat'].forEach(x => assert(w.includes(x), x + '\n' + w.join('\n')));
  const rows = k => ET.wiringList(p).sections.find(s => s.kind === k).rows.map(r => [r.kind, ET.pointName(p, r.from), r.to.map(e => ET.pointName(p, e)).join(), r.live]);
  assert.deepStrictEqual(rows('busbars'), [['N', 'Főelosztó kapocs N', 'Nullasín 1, 3. furat', true], ['PE', 'Főelosztó kapocs PE', 'PE-sín 1, 1. furat', true]]); assert.deepStrictEqual(rows('rcd'), [['N', 'FI 1 alsó N', 'Nullasín 2, 8. furat', true]]);
  assert.strictEqual(ET.wiringList(p).sections.flatMap(s => s.rows).reduce((k, r) => k + r.to.length, 0), p.wires.length);
  assert.deepStrictEqual([ET.freeHole(p, N.id, 3), ET.freeHole(p, N.id, 16), ET.busbarUsed(p, N.id)], ['f4', 'f15', 3]);
  const cut = ET.removeBusbar(p, N.id).cut; assert.strictEqual(cut, 3); assert(!p.wires.some(x => [x.a, x.b].some(e => e.dev === N.id)));
});

t('Gyűjtősín betápja: vezetékkel, de betáp nélkül hiba, egyszer szerepel; bekötve nincs jelzés; a sínen lévő FI alsó N nem helyettesíti a felsőt', () => {
  const [p, , n, pe, , fi] = bare('1F', 'N+PE', ...terms('1F'), ['spd', { poles: '1P+N' }], ['fi']), N = bus(p, 'N'), G = bus(p, 'PE'), of = b => ET.analyze(p, S).issues.filter(i => i.id === b.id);
  const lamp = ET.newDevice('jelzolampa', S, '1F'); assert(ET.addDevice(p, lamp, null).ok);
  link(p, ['main', 'L1', lamp, 'tL'], [lamp, 'tN', N, 'f5']); let i = of(N); assert.deepStrictEqual(i.map(x => [x.level, x.title, x.pt]), [['error', 'Nullasín 1: az N nem jut el a betápig', 'f5']]); assert.match(i[0].text, /Jelzőlámpa felső N/);
  link(p, [n, 'N', N, 'f1']); assert.deepStrictEqual(of(N), []); // a hiány most a kapocsnál van, ott jelzi
  assert(ET.wiringGaps(p).some(g => g.dev === n && g.dead.length)); link(p, ['main', 'N', n, 'N']); assert(!ET.wiringGaps(p).some(g => [n, N].includes(g.dev)));
  link(p, [fi, 'bN', N, 'f2']); assert.deepStrictEqual(ET.wiringGaps(p).find(g => g.dev === fi).open.map(x => x.id), ['tL', 'tN']);
  assert.deepStrictEqual(of(G).map(x => x.level), ['tip']); assert(ET.setPole(p, pe.id, 'PE').ok);
});

t('Gyűjtősín PEN betápnál: a szétválasztás a sínekkel is a kapcsok szabálya szerint; N + PE-re váltva a vezetékei megszűnnek', () => {
  const [p, , n] = bare('1F', 'PEN', ...terms('1F'), ['fi']), fi = ET.rcds(p)[0], N = bus(p, 'N'), G = bus(p, 'PE');
  link(p, ['main', 'PEN', G, 'f1'], [G, 'f2', N, 'f1'], [N, 'f2', fi, 'tN']); no(p, fi, 'bN', G, 'f3', /PEN betápnál is csak az N- és a PE-oldali/);
  assert.deepStrictEqual(ET.wireMap(p).wires.map(w => [w.from.dev, w.from.pt, w.to.dev, w.to.pt, w.kind]), [['main', 'PEN', G.id, 'f1', 'PEN'], [G.id, 'f2', N.id, 'f1', 'N'], [N.id, 'f2', fi.id, 'tN', 'N']]);
  link(p, [n, 'N', G, 'f4']); assert.strictEqual(ET.setEarthing(p, 'N+PE').cut, 3); assert.deepStrictEqual(p.wires.length, 1); assert.strictEqual(p.busbars.length, 2);
});

t('Gyűjtősín áthelyezése és átállítása: sávok, lépések, helycsere, hossz és furatszám; a vezeték nem vész el', () => {
  const [p, , n] = bare('1F', 'N+PE', ...terms('1F'), ['fi'], ['fi'], ['fi']); p.cabinet.modules = 12; const fis = ET.rcds(p), a = bus(p, 'N'), b = bus(p, 'PE'), R = p.cabinet.rows, M = p.cabinet.modules, order = k => ET.busbarLayout(p)[k].map(l => l.map(x => x.bar.kind).join('')).join('|');
  assert.strictEqual(order(R), 'N|PE'); assert(ET.stepBusbar(p, b.id, 0, -1).ok); assert.strictEqual(order(R), 'PE|N'); assert(ET.stepBusbar(p, b.id, 0, -1).ok); assert.strictEqual(b.lane, R - 1); assert(ET.stepBusbar(p, b.id, 0, 1).ok); assert.deepStrictEqual([b.lane, order(R)], [R, 'PE|N']); assert(ET.stepBusbar(p, b.id, 0, 1).ok); assert.strictEqual(order(R), 'N|PE'); assert(!ET.stepBusbar(p, b.id, 0, 1).ok);
  while (ET.stepBusbar(p, a.id, 0, -1).ok); assert.strictEqual(a.lane, 0); let k = 0; while (ET.stepBusbar(p, a.id, 1, 0).ok) k++; assert.deepStrictEqual([k, a.pos], [M - a.len, M - a.len]); assert(ET.moveBusbar(p, a.id, 99, -5).ok); assert.deepStrictEqual([a.lane, a.pos], [R, 0]); noOverlap(p);
  link(p, [n, 'N', a, 'f16'], [fis[0], 'tN', a, 'f15'], [fis[1], 'tN', a, 'f2']); const ends = () => p.wires.flatMap(w => [w.a, w.b]).filter(e => e.dev === a.id).map(e => e.pt).sort();
  assert(ET.setBusbar(p, a.id, { holes: 4 }).ok); assert.strictEqual(a.holes, 4); assert.deepStrictEqual([p.wires.length, ends()], [3, ['f2', 'f3', 'f4']]); const js = JSON.stringify(p), r = ET.setBusbar(p, a.id, { holes: 2 }); assert(!r.ok); assert.match(r.error, /3 vezeték van, ezért legalább 3 furat/); assert.strictEqual(JSON.stringify(p), js);
  assert(ET.setBusbar(p, a.id, { len: 1 }).ok); assert.strictEqual(a.len, 2); assert(ET.setBusbar(p, a.id, { holes: 24 }).ok); assert.strictEqual(a.len, Math.min(M, 12)); assert.strictEqual(p.wires.length, 3); noOverlap(p);
});

t('Gyűjtősín: mentés és újranyitás változatlan; kisebb szekrényben érvényes helyre kerül; a hibás adat nem akaszt meg', () => {
  const [p, , n, pe] = bare('1F', 'N+PE', ...terms('1F'), ['fi']), a = bus(p, 'N', { label: '<b>x</b>' }), b = bus(p, 'PE', { pos: 3 }); link(p, [n, 'N', a, 'f7'], [pe, 'PE', b, 'f9'], ['main', 'N', n, 'N']);
  const again = ET.normalize(JSON.parse(JSON.stringify(p)), S); assert.deepStrictEqual([again.busbars, again.wires], [p.busbars, p.wires]); assert.strictEqual(JSON.stringify(ET.normalize(JSON.parse(JSON.stringify(again)), S)), JSON.stringify(again));
  p.cabinet.rows = 1; p.cabinet.modules = 6; ET.fitBusbars(p); assert.deepStrictEqual(p.busbars.map(x => [x.lane, x.pos, x.len, x.holes]), [[1, 0, 6, 16], [1, 0, 6, 16]]); noOverlap(p); assert.strictEqual(p.wires.length, 3);
  const q = JSON.parse(JSON.stringify(again)), dev = q.rows.flat()[0].id;
  q.busbars = [null, 5, 'x', {}, { kind: 'L' }, { kind: 'constructor' }, { kind: 'N' }, { kind: 'N', id: dev, lane: 'x', pos: -4, len: 1e9, holes: -1, no: 1.5, label: {} }, { kind: 'PE', id: '__proto__', lane: 1e9, pos: 1e9, holes: 1e9 }, { kind: 'N', id: 'main', no: 1 }, a, a];
  q.wires.push({ a: { dev: a.id, pt: 'f99' }, b: { dev: n.id, pt: 'N' } }, { a: { dev: a.id, pt: 'constructor' }, b: { dev: 'main', pt: 'N' } }, { a: { dev: a.id, pt: 'f7' }, b: { dev: 'main', pt: 'N' } });
  const z = ET.normalize(q, S); assert.strictEqual(z.busbars.length, 6); assert.strictEqual(new Set(z.busbars.map(x => x.id)).size, 6); assert.strictEqual(new Set(z.busbars.map(x => x.kind + x.no)).size, 6); noOverlap(z); z.busbars.forEach(x => assert(x.lane >= 0 && x.lane <= z.cabinet.rows && x.holes >= 2 && typeof x.label === 'string'));
  const taken = z.wires.flatMap(w => [w.a, w.b]).filter(e => z.busbars.some(x => x.id === e.dev)).map(e => e.dev + e.pt); assert.strictEqual(new Set(taken).size, taken.length); ET.analyze(z, S); ET.bom(z, S); ET.wiringList(z);
  for (const bad of [5, 'x', {}, null]) { const y = JSON.parse(JSON.stringify(again)); y.busbars = bad; assert(!('busbars' in ET.normalize(y, S))); }
  ET.TEMPLATES.forEach(x => assert(!('busbars' in full(x)))); // régi tervbe nem kerül sín
});

t('Gyűjtősín az anyagjegyzékben: furatszámonként egy tétel; csak a saját fajtája automatikus tételét váltja ki', () => {
  const p = ET.newProject(S, ET.TEMPLATES[0]), items = () => ET.bom(p, S).items.filter(i => /^(N|PE)[ -]sín/.test(i.name)).map(i => [i.name, i.qty, i.unit]);
  assert.deepStrictEqual(items(), [['N sín (sorkapocs)', 1, 'db'], ['PE sín (sorkapocs)', 1, 'db']]);
  bus(p, 'N'); bus(p, 'N'); const c = bus(p, 'N', { holes: 8 }); assert.deepStrictEqual(items(), [['N-sín, 16 furat', 2, 'db'], ['N-sín, 8 furat', 1, 'db'], ['PE sín (sorkapocs)', 1, 'db']]);
  bus(p, 'PE'); assert.deepStrictEqual(items().slice(2), [['PE-sín, 16 furat', 1, 'db']]); [...p.busbars].forEach(b => ET.removeBusbar(p, b.id)); assert.deepStrictEqual(items().length, 2); assert(c);
  const enc = ET.ENCLOSURES.find(e => e.terminals); p.cabinet.enclosure = enc.ref; assert.deepStrictEqual(items(), []); bus(p, 'PE'); assert.deepStrictEqual(items(), [['PE-sín, 16 furat', 1, 'db']]);
});

// ---- Egy készülék áramútja (ET.pathOf) ----
// Olvasható alak: a készülékek és a vezetékek neve; a terv közben nem változhat
function pathAs(p, names, d) {
  const js = JSON.stringify(p), r = ET.pathOf(p, d.id), nm = id => id === 'main' ? 'main' : Object.keys(names).find(k => names[k].id === id) || id; assert.strictEqual(JSON.stringify(p), js, 'a terv megváltozott');
  assert.deepStrictEqual(r.wires, [...new Set(r.wires)].sort((a, b) => a - b)); r.wires.forEach(i => [p.wires[i].a, p.wires[i].b].forEach(e => assert(r.points[e.dev + '|' + e.pt], 'a vezeték vége nincs kiemelve')));
  return { devs: Object.keys(r.devs).map(nm).sort().join(' '), wires: r.wires.map(i => [p.wires[i].a, p.wires[i].b].map(e => nm(e.dev) + '.' + e.pt).sort().join('–')).sort(), tines: Object.keys(r.tines).map(k => r.tines[k].join()).join('|'), live: r.live, empty: r.empty };
}
const wires = (...x) => x.map(w => w.split('–').sort().join('–')).sort();
// A felhasználó bekötése 1F-ben: kapcsok → levezető → FI-k → kismegszakítók
function path1F(mode) {
  const [p, l, n, pe, spd, f1, f2, a, b, c] = bare('1F', mode || 'N+PE', ...terms('1F'), ['spd', { poles: '1P+N' }], ['fi'], ['fi'], ['mcb'], ['mcb'], ['mcb']);
  if (mode === 'PEN') link(p, ['main', 'PEN', pe, 'PE'], [pe, 'PE', n, 'N']); else link(p, ['main', 'N', n, 'N'], ['main', 'PE', pe, 'PE']);
  link(p, ['main', 'L1', l, 'L1'], [l, 'L1', spd, 'tL'], [n, 'N', spd, 'bN'], [pe, 'PE', spd, 'tPE'], [spd, 'tL', f1, 'tL'], [spd, 'tL', f2, 'tL'], [n, 'N', f1, 'tN'], [n, 'N', f2, 'tN'], [f1, 'bL', a, 'bL'], [f1, 'bL', b, 'bL'], [f2, 'bL', c, 'bL']);
  return { p, d: { L: l, N: n, PE: pe, spd, f1, f2, a, b, c } };
}
const UP1 = ['main.L1–L.L1', 'main.N–N.N', 'main.PE–PE.PE', 'L.L1–spd.tL', 'N.N–spd.bN', 'PE.PE–spd.tPE', 'spd.tL–f1.tL', 'N.N–f1.tN'];

t('Áramút, 1F: a kismegszakítótól a betápig L, N és PE a kapcsokon, a levezetőn és a saját FI-n át; a másik FI és a többi kör nem', () => {
  const { p, d } = path1F(), r = pathAs(p, d, d.a);
  assert.deepStrictEqual(r, { devs: 'L N PE a f1 spd', wires: wires(...UP1, 'f1.bL–a.bL'), tines: '', live: true, empty: false });
  assert.deepStrictEqual(ET.pathOf(p, d.a.id).points[d.f2.id + '|tL'], undefined);
  // az FI kiválasztva: a fölé vezető út és az összes köre; a másik FI, bár a levezető ugyanazon pontjáról megy, nem
  assert.deepStrictEqual(pathAs(p, d, d.f1), { ...r, devs: 'L N PE a b f1 spd', wires: wires(...UP1, 'f1.bL–a.bL', 'f1.bL–b.bL') });
  // a levezető nem ad tovább betápot: csak a hozzá vezető út
  assert.deepStrictEqual(pathAs(p, d, d.spd), { ...r, devs: 'L N PE spd', wires: wires(...UP1.slice(0, 6)) });
  // a fázis kapocs: a saját betápja és az összes fázisút alatta; a nulla kapocs: a nulla útja
  assert.deepStrictEqual(pathAs(p, d, d.L), { ...r, devs: 'L a b c f1 f2 spd', wires: wires('main.L1–L.L1', 'L.L1–spd.tL', 'spd.tL–f1.tL', 'spd.tL–f2.tL', 'f1.bL–a.bL', 'f1.bL–b.bL', 'f2.bL–c.bL') });
  assert.deepStrictEqual(pathAs(p, d, d.N), { ...r, devs: 'N f1 f2 spd', wires: wires('main.N–N.N', 'N.N–spd.bN', 'N.N–f1.tN', 'N.N–f2.tN') });
  assert.deepStrictEqual(pathAs(p, d, d.PE), { ...r, devs: 'PE spd', wires: wires('main.PE–PE.PE', 'PE.PE–spd.tPE') });
});

t('Áramút, PEN: a nulla útja a szétválasztáson, a PE kapcson át megy a betápig', () => {
  const { p, d } = path1F('PEN'); assert.deepStrictEqual(pathAs(p, d, d.a), { devs: 'L N PE a f1 spd', wires: wires('main.PEN–PE.PE', 'PE.PE–N.N', ...UP1.filter(x => !/main\.(N|PE)/.test(x)), 'f1.bL–a.bL'), tines: '', live: true, empty: false });
  assert.deepStrictEqual(pathAs(p, d, d.PE).devs, 'N PE f1 f2 spd', 'a PE kapocsról megy tovább a nulla is'); assert.deepStrictEqual(pathAs(p, d, d.N).wires, wires('main.PEN–PE.PE', 'PE.PE–N.N', 'N.N–spd.bN', 'N.N–f1.tN', 'N.N–f2.tN'));
});

t('Áramút, 3F: az 1P körnél csak a saját fázisa, a 3P-nél és az FI-nél mindhárom', () => {
  const [p, l1, l2, l3, n, pe, spd, fi, a, b, c] = bare('3F', 'N+PE', ...terms('3F'), ['spd', { poles: '3P+N' }], ['fi', { poles: '4P' }], ['mcb'], ['mcb', { poles: '3P' }], ['mcb']), d = { L1: l1, L2: l2, L3: l3, N: n, PE: pe, spd, fi, a, b, c }, L = ['L1', 'L2', 'L3'];
  link(p, ['main', 'N', n, 'N'], ['main', 'PE', pe, 'PE'], [n, 'N', spd, 'bN'], [pe, 'PE', spd, 'tPE'], [n, 'N', fi, 'tN'], [fi, 'bL2', a, 'bL'], [fi, 'bL3', c, 'bL']);
  L.forEach(x => link(p, ['main', x, d[x], x], [d[x], x, spd, 't' + x], [spd, 't' + x, fi, 't' + x], [fi, 'b' + x, b, 'b' + x]));
  const np = ['main.N–N.N', 'main.PE–PE.PE', 'N.N–spd.bN', 'PE.PE–spd.tPE', 'N.N–fi.tN'], ph = x => ['main.' + x + '–' + x + '.' + x, x + '.' + x + '–spd.t' + x, 'spd.t' + x + '–fi.t' + x];
  assert.deepStrictEqual(pathAs(p, d, a), { devs: 'L2 N PE a fi spd', wires: wires(...np, ...ph('L2'), 'fi.bL2–a.bL'), tines: '', live: true, empty: false });
  assert.deepStrictEqual(pathAs(p, d, b), { devs: 'L1 L2 L3 N PE b fi spd', wires: wires(...np, ...L.flatMap(ph), ...L.map(x => 'fi.b' + x + '–b.b' + x)), tines: '', live: true, empty: false });
  assert.strictEqual(pathAs(p, d, fi).wires.length, p.wires.length); assert.strictEqual(pathAs(p, d, fi).devs, 'L1 L2 L3 N PE a b c fi spd');
  assert.deepStrictEqual(pathAs(p, d, l3), { devs: 'L3 b c fi spd', wires: wires(...ph('L3'), 'fi.bL3–b.bL3', 'fi.bL3–c.bL'), tines: '', live: true, empty: false });
});

t('Áramút, villás sín: a fogadó és a saját villa; az első kismegszakítón csak átkötött pont az úté, az FI-nél minden villa', () => {
  const { p, fi, c, link } = barPlan(true, 6), { bar } = ET.addBar(p, { kind: '3P', row: 0, side: 'bottom', pos: 4, len: 6 }); ['L1', 'L2', 'L3'].forEach((l, i) => link(fi, 'b' + l, c[i], 'bL'));
  const r = ET.pathOf(p, c[4].id); assert.deepStrictEqual({ ...r.tines }, { [bar.id]: [1, 4] }); assert(r.live && r.devs[fi.id] && r.devs[c[4].id]); assert(r.points[c[1].id + '|bL'] && !r.devs[c[1].id], 'a másik kör csak a pontjával érintett'); assert(!r.points[c[1].id + '|tL'] && !r.points[c[0].id + '|bL']);
  assert.deepStrictEqual({ ...ET.pathOf(p, c[1].id).tines }, {}); // hozzá a vezeték közvetlenül megy
  const f = ET.pathOf(p, fi.id); assert.deepStrictEqual({ ...f.tines }, { [bar.id]: [0, 1, 2, 3, 4, 5] }); c.forEach(x => assert(f.devs[x.id]));
  assert(ET.setTine(p, bar.id, 4, false).ok); const cut = ET.pathOf(p, c[4].id); assert(cut.empty && !cut.live && !cut.wires.length); assert.deepStrictEqual({ ...ET.pathOf(p, fi.id).tines }, { [bar.id]: [0, 1, 2, 3, 5] });
});

t('Áramút, kapcsoló és FI sorban: az FI tetejéről átkötött másik FI nem az első alatt van, a kapcsoló minden alatta lévőt kiemel', () => {
  const [p, k, f1, f2, a, m] = bare('1F', 'N+PE', ['fokapcsolo', { poles: '2P' }], ['fi'], ['fi'], ['mcb'], ['magneskapcsolo', { contacts: '2 záró' }]), top = ET.pointsOf(p, k).map(x => x.id), d = { k, f1, f2, a, m }; assert.deepStrictEqual(top, ['tL', 'tN', 'bL', 'bN']);
  link(p, ['main', 'L1', k, 'tL'], ['main', 'N', k, 'tN'], [k, 'bL', f1, 'tL'], [k, 'bN', f1, 'tN'], [f1, 'tL', f2, 'tL'], [f1, 'tN', f2, 'tN'], [f2, 'bL', a, 'bL'], [a, 'tL', m, 'tL'], [f2, 'bN', m, 'tN']);
  assert.deepStrictEqual(pathAs(p, d, a), { devs: 'a f2 k m', wires: wires('main.L1–k.tL', 'main.N–k.tN', 'k.bL–f1.tL', 'k.bN–f1.tN', 'f1.tL–f2.tL', 'f1.tN–f2.tN', 'f2.bL–a.bL', 'a.tL–m.tL'), tines: '', live: true, empty: false });
  assert.strictEqual(pathAs(p, d, f1).devs, 'f1 k'); assert.strictEqual(pathAs(p, d, f2).devs, 'a f2 k m'); assert.strictEqual(pathAs(p, d, k).devs, 'a f1 f2 k m'); assert.strictEqual(pathAs(p, d, k).wires.length, p.wires.length);
  assert.strictEqual(pathAs(p, d, m).devs, 'a f2 k m'); assert.strictEqual(pathAs(p, d, m).wires.length, p.wires.length);
});

t('Áramút, gyűjtősín: a körnél a saját FI nullasínje is; a sín kiválasztva csak a rákötött vezetékeket emeli ki', () => {
  const { p, d } = path1F(), n1 = bus(p, 'N'), n2 = bus(p, 'N'), g = bus(p, 'PE'); Object.assign(d, { n1, n2, g }); link(p, [d.f1, 'bN', n1, 'f3'], [d.f2, 'bN', n2, 'f1'], [d.PE, 'PE', g, 'f2']);
  assert.deepStrictEqual(pathAs(p, d, d.a), { devs: 'L N PE a f1 n1 spd', wires: wires(...UP1, 'f1.bL–a.bL', 'f1.bN–n1.f3'), tines: '', live: true, empty: false });
  assert.deepStrictEqual(pathAs(p, d, n1), { devs: 'f1 n1', wires: wires('f1.bN–n1.f3'), tines: '', live: true, empty: false }); assert(pathAs(p, d, d.f2).devs.includes('n2')); assert.strictEqual(pathAs(p, d, d.PE).devs, 'PE g spd');
  // az FI a sínen át kapja a nullát, a furatok is az úté
  const [q, l, n, f, a] = bare('1F', 'N+PE', ['fokapocs', { pole: 'L1' }], ['fokapocs', { pole: 'N' }], ['fi'], ['mcb']), s = bus(q, 'N'), e = { L: l, N: n, f, a, s }; link(q, ['main', 'L1', l, 'L1'], ['main', 'N', n, 'N'], [l, 'L1', f, 'tL'], [n, 'N', s, 'f1'], [s, 'f16', f, 'tN'], [f, 'bL', a, 'bL']);
  assert.deepStrictEqual(pathAs(q, e, a).devs, 'L N a f s'); assert.strictEqual(pathAs(q, e, a).wires.length, 6); assert.deepStrictEqual(Object.keys(ET.pathOf(q, a.id).points).filter(x => x.startsWith(s.id)).sort(), [s.id + '|f1', s.id + '|f16']);
  assert(ET.pathOf(q, bus(q, 'PE').id).empty);
});

t('Áramút, bekötetlen: vezeték nélkül üres; betáp nélkül a meglévő rész látszik a legfelső készülékig', () => {
  const [p, l, f, a, b, v] = bare('1F', 'N+PE', ['fokapocs', { pole: 'L1' }], ['fi'], ['mcb'], ['mcb'], ['vakfedel']), d = { l, f, a, b }; [a, f, l, v].forEach(x => assert.deepStrictEqual(pathAs(p, { x }, x), { devs: 'x', wires: [], tines: '', live: false, empty: true }));
  link(p, [f, 'bL', a, 'bL'], [f, 'bL', b, 'bL']); assert.deepStrictEqual(pathAs(p, d, a), { devs: 'a f', wires: wires('f.bL–a.bL'), tines: '', live: false, empty: false }); assert.strictEqual(pathAs(p, d, f).devs, 'a b f');
  link(p, [l, 'L1', f, 'tL']); assert.deepStrictEqual(pathAs(p, d, a), { devs: 'a f l', wires: wires('f.bL–a.bL', 'l.L1–f.tL'), tines: '', live: false, empty: false }); assert.strictEqual(pathAs(p, d, l).devs, 'a b f l');
  link(p, ['main', 'L1', l, 'L1']); assert.strictEqual(pathAs(p, d, a).live, true);
});

t('Áramút, hibás adat: ismeretlen készülék null, a hibás vezeték kimarad, a hurok nem akad el; minden sablon minden készüléke bejárható', () => {
  const { p, d } = path1F(); ['', 'nincs', 'main', '__proto__', null, undefined, 5, {}].forEach(x => assert.strictEqual(ET.pathOf(p, x), null)); const good = pathAs(p, d, d.a), n = p.wires.length;
  p.wires.push(null, 5, {}, { a: { dev: d.a.id }, b: null }, { a: { dev: 'x', pt: 'y' }, b: { dev: d.a.id, pt: 'bL' } }); assert.strictEqual(ET.pathOf(p, d.a.id).wires.length, good.wires.length); assert(ET.pathOf(p, d.a.id).wires.every(i => i < n));
  p.wires.push({ a: { dev: d.f2.id, pt: 'bL' }, b: { dev: d.a.id, pt: 'bL' } }); assert(ET.pathOf(p, d.a.id).live); assert(ET.pathOf(p, d.f2.id).live); // kört záró fázisvezeték
  p.wires = 'x'; assert(ET.pathOf(p, d.a.id).empty); delete p.wires; assert(ET.pathOf(p, d.a.id).empty);
  const q = path1F(); link(q.p, [q.d.f1, 'tN', q.d.f2, 'tN']); assert(pathAs(q.p, q.d, q.d.f2).live); // nulla hurok
  ET.TEMPLATES.forEach(x => { const z = npe(full(x)); ET.allDevices(z).filter(y => y.type !== 'vakfedel').forEach(y => { const r = pathAs(z, {}, y); if (y.feed) assert(r.live && !r.empty, y.type); ET.upstream(z, y).filter(u => u.type === 'fi').forEach(u => assert(ET.pathOf(z, y.id).devs[u.id])); }); });
});

// ---- A körök elmenő kábelének N és PE ere ----
// Teljesen bekötött 1F terv egy FI-vel, három körrel, nullasínnel (az FI alsó N pontjáról) és PE-sínnel; a kábelerek még nincsenek bekötve
const cable1F = () => { const [p, l, n, pe, spd, fi, a, b, c] = bare('1F', 'N+PE', ...terms('1F'), ['spd', { poles: '1P+N' }], ['fi'], ['mcb'], ['mcb'], ['mcb', { poles: '1P+N' }]), N = bus(p, 'N'), G = bus(p, 'PE');
  link(p, ['main', 'L1', l, 'L1'], ['main', 'N', n, 'N'], ['main', 'PE', pe, 'PE'], [l, 'L1', spd, 'tL'], [pe, 'PE', spd, 'tPE'], [n, 'N', spd, 'bN'], [spd, 'tL', fi, 'tL'], [n, 'N', fi, 'tN'], [fi, 'bL', a, 'bL'], [a, 'bL', b, 'bL'], [b, 'bL', c, 'bL'], [fi, 'bN', c, 'bN'], [fi, 'bN', N, 'f1'], [pe, 'PE', G, 'f1']);
  return { p, d: { L: l, N: n, PE: pe, spd, f1: fi, a, b, c, n1: N, g: G } }; };

t('Kábelerek: a kör N és PE ere külön végpont; ahol a készüléknek van N pontja, ott csak a PE; a készülék pontjai nem változnak', () => {
  const [p, ...x] = bare('3F', 'N+PE', ['mcb'], ['mcb', { poles: '3P' }], ['mcb', { poles: '1P+N' }], ['mcb', { poles: '2P' }], ['mcb', { poles: '4P' }], ['kombi', { poles: '1P+N' }], ['kombi', { poles: '3P+N' }], ['fi'], ['spd'], ['csengotrafo']);
  assert.deepStrictEqual(x.map(d => ET.coresOf(p, d).map(y => y.id).join()), ['kN,kPE', 'kN,kPE', 'kPE', 'kPE', 'kPE', 'kPE', 'kPE', '', '', '']); assert.deepStrictEqual(ET.coresOf(p, 'main'), []); assert.deepStrictEqual(ET.coresOf(p, 'nincs'), []);
  x.forEach(d => { assert(ET.pointsOf(p, d).every(y => !ET.isCore({ dev: d.id, pt: y.id }))); ET.coresOf(p, d.id).forEach(y => assert(y.at > 0 && y.at < ET.modulesOf(d))); });
});

t('Kábelerek kötése: N csak N-hez, PE csak PE-hez, egy ér egy helyre; két ér egymással nem; a jóváhagyott számok, az FI-védelem és az anyagjegyzék nem változik', () => {
  const { p, d } = cable1F(), before = ET.analyze(p, S), bom = JSON.stringify(ET.bom(p, S)), feeds = JSON.stringify(p.rows); assert.deepStrictEqual(before.issues.filter(i => /[Kk]ábelér/.test(i.title)), []); // a be nem kötött ér nem jelzés
  no(p, d.a, 'kN', d.g, 'f2', /különböző vezetők/); no(p, d.a, 'kPE', d.n1, 'f2', /különböző vezetők/); no(p, d.a, 'kN', d.L, 'L1', /különböző vezetők/); no(p, d.a, 'kN', d.b, 'kN', /Két kábelér/); no(p, d.c, 'kN', d.n1, 'f2', /nem található/);
  link(p, [d.a, 'kN', d.n1, 'f2'], [d.n1, 'f5', d.b, 'kN'], [d.g, 'f2', d.a, 'kPE'], [d.b, 'kPE', d.g, 'f3'], [d.c, 'kPE', d.PE, 'PE']); no(p, d.a, 'kN', d.N, 'N', /már be van kötve/); no(p, d.a, 'kN', d.n1, 'f7', /már rá van kötve/); no(p, d.spd, 'bN', d.n1, 'f2', /foglalt/);
  assert.deepStrictEqual([ET.busbarUsed(p, d.n1.id), ET.busbarUsed(p, d.g.id)], [3, 3]); assert.strictEqual(JSON.stringify(p.rows), feeds); assert.strictEqual(JSON.stringify(ET.bom(p, S)), bom); const after = ET.analyze(p, S); assert.deepStrictEqual(after.issues, before.issues); assert.deepStrictEqual(after.stats, before.stats);
  // kötési lista: külön szakasz, vezetőnként a körök sorrendjében, és minden vezeték egyszer
  assert.deepStrictEqual(ET.wiringList(p).sections.find(s => s.kind === 'cores').rows.map(r => [r.kind, ET.pointName(p, r.from), r.to.map(e => ET.pointName(p, e)).join(), r.live]), [['N', 'Nullasín 1, 2. furat', '1. kör, kábel N', true], ['N', 'Nullasín 1, 5. furat', '2. kör, kábel N', true], ['PE', 'PE-sín 1, 2. furat', '1. kör, kábel PE', true], ['PE', 'PE-sín 1, 3. furat', '2. kör, kábel PE', true], ['PE', 'Főelosztó kapocs PE', '3. kör, kábel PE', true]]);
  assert.strictEqual(ET.wiringList(p).sections.flatMap(s => s.rows).reduce((k, r) => k + r.to.length, 0), p.wires.length);
  // PEN: a szabály a többi ponté; a kábel két ere ott sem köthető össze
  const [q, , n, pe, m] = bare('1F', 'PEN', ...terms('1F'), ['mcb']); link(q, ['main', 'PEN', m, 'kPE']); no(q, m, 'kN', pe, 'PE', /PEN betápnál is csak/); no(q, m, 'kN', m, 'kPE', /különböző/); link(q, [m, 'kN', n, 'N']);
});

t('Kábelerek: javaslat csak akkor, ha már van bekötött, egy közös jelzésben, a rajzon jel nélkül; az áramút mutatja őket', () => {
  const { p, d } = cable1F(), tips = () => ET.analyze(p, S).issues.filter(i => /Kábelér/.test(i.title)); link(p, [d.a, 'kN', d.n1, 'f2']);
  const [i, ...rest] = tips(); assert.deepStrictEqual(rest, []); assert.strictEqual(i.level, 'tip'); assert.match(i.text, /N: 2\. kör; PE: 1\., 2\., 3\. kör\./); assert.deepStrictEqual(i.items.map(x => [x.id, x.pt]), [[d.a.id, 'kPE'], [d.b.id, 'kN'], [d.c.id, 'kPE']]); assert.deepStrictEqual(ET.issuesByDevice({ issues: [i] }), {});
  // N: a sínen át az FI alsó N pontjáig és tovább; PE nélkül az FI nullája eddig is látszott, bekötetlen érnél most sem változik
  const way = pathAs(p, d, d.a).wires; assert(way.includes('a.kN–n1.f2') && way.includes('f1.bN–n1.f1')); assert(!pathAs(p, d, d.b).wires.includes('a.kN–n1.f2')); assert(pathAs(p, d, d.b).wires.includes('f1.bN–n1.f1'));
  link(p, [d.a, 'kPE', d.g, 'f2']); assert(pathAs(p, d, d.a).wires.includes('PE.PE–g.f1')); assert(pathAs(p, d, d.n1).wires.includes('a.kN–n1.f2')); assert(pathAs(p, d, d.f1).wires.includes('a.kN–n1.f2'));
});

t('Kábelerek: mentés, törlés, másolás, pólusváltás, furatszám, sín törlése; hibás adat kimarad', () => {
  const { p, d } = cable1F(); link(p, [d.a, 'kN', d.n1, 'f9'], [d.a, 'kPE', d.g, 'f2'], [d.b, 'kPE', d.g, 'f3']); const js = JSON.stringify(reopen(p)); assert.strictEqual(js, JSON.stringify(p));
  const q = JSON.parse(js), W = (a, x, b, y) => q.wires.push({ a: { dev: a.id, pt: x }, b: { dev: b.id, pt: y } }); W(d.a, 'kN', d.n1, 'f12'); W(d.a, 'kN', d.b, 'kN'); W(d.c, 'kN', d.n1, 'f4'); W(d.f1, 'kPE', d.g, 'f6'); W(d.b, 'kL', d.n1, 'f7'); assert.strictEqual(ET.normalize(q, S).wires.length, p.wires.length); assert.deepStrictEqual(ET.trace(q).bad, []);
  assert(ET.setBusbar(p, d.n1.id, { holes: 4 }).ok); assert(p.wires.some(w => ET.isCoreWire(w) && [w.a, w.b].some(e => e.dev === d.n1.id && +e.pt.slice(1) <= 4)));
  const n = p.wires.length; assert(ET.duplicateDevice(p, d.b.id).ok); assert.strictEqual(p.wires.length, n); ET.setParam(p, d.a.id, 'poles', '1P+N'); assert.deepStrictEqual(p.wires.filter(ET.isCoreWire).length, 2);
  ET.removeDevice(p, d.b.id); assert.strictEqual(p.wires.filter(ET.isCoreWire).length, 1); assert.strictEqual(ET.busbarUsed(p, d.g.id), 2); ET.removeBusbar(p, d.g.id); assert.strictEqual(p.wires.filter(ET.isCoreWire).length, 0);
  // régi tervben nincs ilyen vezeték, és nem is keletkezik
  ET.TEMPLATES.forEach(x => assert(!npe(full(x)).wires.some(ET.isCoreWire)));
});

// ---- Egyvonalas rajz ----
// A fa szövegként: készüléktípus vagy körszám, zárójelben ami mögötte van
const tree = (p, g) => g.kids.map(x => (x.dev.circuit ? ET.circuits(p).find(c => c.dev === x.dev).no : x.dev.type) + (x.kids.length ? '(' + tree(p, x) + ')' : '')).join(' ');
function plan1(supply, rows) { const p = ET.newProject(S, { meta: { supply, mainFuse: 32 }, cabinet: { rows: rows.length, modules: 24 }, rows }); return { p, all: ET.allDevices(p) }; }
const lk = (p, ...list) => list.forEach(([a, x, b, y]) => { const r = ET.connect(p, { dev: a.id || a, pt: x }, { dev: b.id || b, pt: y }); assert(r.ok, r.error); });
const M = name => ({ type: 'mcb', params: { char: 'B', In: 16, poles: '1P', kA: 6 }, circuit: { name, ctype: 'dugalj', phase: 'L1', cable: 'NYM-J', cs: 2.5, length: 10, power: 2 } });
const D = (type, params) => ({ type, params: params || {} });

t('Egyvonalas: a sablonok bekötve egyetlen fát adnak, minden kör egyszer szerepel', () => {
  const [a, b] = ET.TEMPLATES.map(x => npe(full(x))), one = ET.oneLine(a), three = ET.oneLine(b);
  assert.strictEqual(one.count + three.count, 0); assert(/fi\(1 2 3 4 5\) fi\(6 7 8\)$/.test(tree(a, one.root)), tree(a, one.root));
  assert(/fi\(1 2 3 4\) fi\(5 6 7 8 9 10\) fi\(11 12 13\) fi\(14\)$/.test(tree(b, three.root)), tree(b, three.root));
  assert.deepStrictEqual(three.root.terms.map(d => d.params.pole), ['L1', 'L2', 'L3', 'N', 'PE']);
  const fi = three.root.kids.filter(x => x.dev.type === 'fi')[1]; assert.deepStrictEqual(fi.phases, ['L1', 'L2', 'L3']); assert.deepStrictEqual(fi.kids.map(x => x.phases.join('')), ['L2', 'L3', 'L1', 'L2', 'L3', 'L1L2L3']);
});

t('Egyvonalas: a tovább fűzött kötés párhuzamos ág, a készüléken átmenő soros; a villás sín is számít', () => {
  const { p, all: [L, N, PE, fk, spd, f1, a, b, c, rel] } = plan1('1F', [[D('fokapocs', { ph: '1F', pole: 'L1' }), D('fokapocs', { ph: '1F', pole: 'N' }), D('fokapocs', { ph: '1F', pole: 'PE' }), D('fokapcsolo'), D('spd')], [D('fi'), M('a'), M('b'), M('c'), D('impulzusrele')]]);
  // betáp → főkapcsoló → kapocs → levezető teteje → FI teteje; a és b aljáról fűzve; c → relé
  lk(p, ['main', 'L1', fk, 'tL'], [fk, 'bL', L, 'L1'], [L, 'L1', spd, 'tL'], [spd, 'tL', f1, 'tL'], [f1, 'bL', a, 'bL'], [a, 'bL', b, 'bL'], [b, 'bL', c, 'bL'], [c, 'tL', rel, 'tL']);
  const o = ET.oneLine(p); assert.strictEqual(tree(p, o.root), 'fokapcsolo(spd fi(1 2 3(impulzusrele)))'); assert.strictEqual(o.count, 0);
  assert.deepStrictEqual(o.root.kids[0].terms.map(d => d.params.pole), ['L1', 'N', 'PE']); assert.deepStrictEqual(o.root.terms, []);
  const svg = ET.oneLineSVG(p).svg; assert(/data-type="fokapcsolo"[^>]*rotate\(90\)/.test(svg), 'a főkapcsoló a fővonalon van');
  ET.disconnect(p, { dev: a.id, pt: 'bL' }, { dev: b.id, pt: 'bL' }); ET.disconnect(p, { dev: b.id, pt: 'bL' }, { dev: c.id, pt: 'bL' });
  assert(ET.addBar(p, { kind: '1P', row: 1, side: 'bottom', pos: 2, len: 3 }).ok); assert(/fi\(1 2 3\(impulzusrele\)\)/.test(tree(p, ET.oneLine(p).root)), tree(p, ET.oneLine(p).root));
});

t('Egyvonalas: amihez a betáp nem jut el, külön szerepel, és bekötés után a helyére kerül', () => {
  const p = ET.newProject(S, ET.TEMPLATES[0]), n = ET.allDevices(p).filter(ET.takesFeed).length, o = ET.oneLine(p);
  assert.strictEqual(o.root.kids.length, 0); assert.strictEqual(o.count, n); assert.strictEqual(ET.oneLineSVG(p).loose, n); assert(ET.oneLineSVG(p).svg.includes('Nincs bekötve'));
  // betáp nélküli FI alatt a köre
  const all = ET.allDevices(p), fi = all.find(d => d.type === 'fi'), m = all.find(d => d.circuit); lk(p, [fi, 'bL', m, 'bL']);
  assert(ET.oneLine(p).loose.some(g => tree(p, g) === 'fi(1)'));
  lk(p, ['main', 'L1', fi, 'tL']); assert.strictEqual(tree(p, ET.oneLine(p).root), 'fi(1)'); assert.strictEqual(ET.oneLine(p).count, n - 2);
});

t('Egyvonalas: minden kör a rajzon van, és sok körnél is a megadott magasságban marad', () => {
  ET.TEMPLATES.forEach(x => { const p = npe(full(x)), r = ET.oneLineSVG(p, { height: 900 }); assert.strictEqual(r.count, ET.circuits(p).length); assert(r.height <= 900); assert(!/NaN|undefined/.test(r.svg)); });
  const rows = [[D('fokapocs', { ph: '1F', pole: 'L1' }), D('fi')]]; for (let i = 0; i < 6; i++) rows.push(Array.from({ length: 24 }, (_, k) => M('Kör <' + i + '/' + k + '> & nagyon hosszú megnevezés, ami biztosan nem fér ki')));
  const { p, all } = plan1('1F', rows); lk(p, ['main', 'L1', all[0], 'L1'], [all[0], 'L1', all[1], 'tL']); all.slice(2).forEach(d => lk(p, [all[1], 'bL', d, 'bL']));
  const r = ET.oneLineSVG(p, { height: 800 }); assert.strictEqual(r.count, 144); assert(r.height <= 801, String(r.height)); assert(!r.svg.includes('Kör <')); assert.strictEqual(r.loose, 0);
  ET.TYPE_ORDER.forEach(type => { const q = plan1('1F', [[ET.newDevice(type, S, '1F')]]).p; assert(!/NaN|undefined/.test(ET.oneLineSVG(q).svg), type); });
});

t('terv kész: részenként zárható, módosítástól csak az érintett rész nyílik újra, régi tervben nincs', () => {
  const p = ET.newProject(S, ET.TEMPLATES[0]); assert(!('done' in ET.normalize(JSON.parse(JSON.stringify(p)), S))); assert(!ET.partDone(p, 'lakas'));
  ET.setDone(p, 'lakas', true); ET.setDone(p, 'szekreny', true); const zart = () => ET.normalize(JSON.parse(JSON.stringify(p)), S); assert.deepStrictEqual(zart().done, p.done);
  const eset = (fn, work) => { const was = zart(), q = zart(); fn(q); return [ET.reopenChanged(q, was, work), ET.partDone(q, 'lakas'), ET.partDone(q, 'szekreny')]; };
  assert.deepStrictEqual(eset(q => { q.meta.note = 'x'; }, 'szekreny'), [[], true, true]);
  assert.deepStrictEqual(eset(q => { q.rows[0].pop(); q.home = { x: 1 }; }, 'szekreny'), [['szekreny'], true, false], 'a szekrényből az alaprajz zárva marad');
  assert.deepStrictEqual(eset(q => { q.home = { x: 1 }; }, 'lakas'), [['lakas'], false, true]);
  p.done = { lakas: 'x', szekreny: null, mas: 1 }; assert(!('done' in zart())); p.done = 5; assert(!('done' in zart()));
});

t('szélesség lépésenként: a választékon és a sorban lévő helyen belül', () => {
  const p = plan1('1F', [[ET.newDevice('fokapocs', S, '1F'), ET.newDevice('mcb', S, '1F'), ET.newDevice('vakfedel', S, '1F')]]).p, [k, m, v] = p.rows[0]; p.cabinet.modules = 12;
  assert.deepStrictEqual(ET.widthStep(p, k.id, 1), { path: 'params.w', v: 3 }); assert.deepStrictEqual(ET.widthStep(p, k.id, -1), { path: 'params.w', v: 1 });
  assert.deepStrictEqual(ET.widthStep(p, m.id, 1), { path: 'width', v: 2 }); assert(/keskenyebb/.test(ET.widthStep(p, m.id, -1).why));
  ET.setWidth(p, m.id, 2); assert.deepStrictEqual(ET.widthStep(p, m.id, -1), { path: 'width', v: 0 });
  ET.setParam(p, v.id, 'm', 4); assert.deepStrictEqual(ET.widthStep(p, v.id, 1), { path: 'params.m', v: 6 }); p.cabinet.modules = 9; assert(/nincs hely/.test(ET.widthStep(p, v.id, 1).why)); assert.strictEqual(ET.widthStep(p, 'nincs', 1).why, '');
});

console.log(n + ' teszt rendben.');
