// Egyszerű tesztek a számításokhoz. Futtatás: node tests/core.test.js
const assert = require('assert');
require('../js/data.js');
require('../js/core.js');
const ET = globalThis.ET;
const S = ET.mergeSettings(null);
let n = 0;
function t(name, fn) { fn(); n++; console.log('✓ ' + name); }

t('Sablonok elférnek és van bennük kör', () => {
  ET.TEMPLATES.forEach(tpl => {
    const p = ET.newProject(S, tpl);
    p.rows.forEach(r => assert(ET.rowUsed(r) <= p.cabinet.modules, tpl.name));
    assert(ET.circuits(p).length > 0);
  });
});

t('Lakás 1F sablon: nincs hiba', () => {
  const p = ET.newProject(S, ET.TEMPLATES[0]);
  const res = ET.analyze(p, S);
  assert.strictEqual(res.count.error, 0, JSON.stringify(res.issues, null, 1));
});

t('Családi ház 3F sablon: nincs hiba', () => {
  const p = ET.newProject(S, ET.TEMPLATES[1]);
  const res = ET.analyze(p, S);
  assert.strictEqual(res.count.error, 0, JSON.stringify(res.issues, null, 1));
});

t('B20 1,5 mm²-en hiba', () => {
  const p = ET.newProject(S, ET.TEMPLATES[0]);
  const c = ET.circuits(p)[0].dev; c.params.In = 20; c.circuit.cs = 1.5;
  const res = ET.analyze(p, S);
  assert(res.issues.some(i => i.level === 'error' && i.id === c.id && /kábel/.test(i.title)));
});

t('Dugalj FI nélkül hiba', () => {
  const p = ET.newProject(S, ET.TEMPLATES[0]);
  const c = ET.circuits(p).find(c => c.dev.circuit.ctype === 'dugalj').dev; c.circuit.rcd = 'none';
  assert(ET.analyze(p, S).issues.some(i => i.level === 'error' && i.id === c.id));
});

t('EV-töltő A típusú FI-vel hiba, 6 mA DC jelöléssel rendben', () => {
  const p = ET.newProject(S, ET.TEMPLATES[1]);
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
  const p = ET.newProject(S, ET.TEMPLATES[0]);
  for (let i = 0; i < 5; i++) p.rows[1].push(ET.newDevice('mcb', S, '1F'));
  assert(ET.analyze(p, S).issues.some(i => /tartalék/i.test(i.title)));
});

t('Túltöltött sor hiba', () => {
  const p = ET.newProject(S, ET.TEMPLATES[0]);
  for (let i = 0; i < 9; i++) p.rows[1].push(ET.newDevice('mcb', S, '1F'));
  assert(ET.analyze(p, S).issues.some(i => /Kifogyott/.test(i.title)));
});

t('Anyagjegyzék és CSV', () => {
  const p = ET.newProject(S, ET.TEMPLATES[0]);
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
  const p = ET.newProject(S, ET.TEMPLATES[1]);
  const q = ET.normalize(JSON.parse(JSON.stringify(p)), S);
  assert.strictEqual(ET.circuits(q).length, ET.circuits(p).length);
  assert.throws(() => ET.normalize({ foo: 1 }, S));
});

t('Valós szekrény az anyagjegyzékben (cikkszámmal, N/PE kapocs nélkül)', () => {
  const p = ET.newProject(S, ET.TEMPLATES[0]);
  p.cabinet.enclosure = '135202';
  const b = ET.bom(p, S);
  const e = b.items.find(i => i.article === '135202');
  assert(e && /PractiboxS 2 sor 12 modul/.test(e.name));
  assert(!b.items.some(i => /N sín|PE sín/.test(i.name)));
});

// ---- Mozgatás, másolás, törlés ----
const ids = p => p.rows.map(r => r.map(d => d.id));
// 1F sablon: az 1. sor 11/12, a 2. sor 7/12 modul
const lakas = () => ET.newProject(S, ET.TEMPLATES[0]);

t('Léptetés soron belül és szomszédos sorba', () => {
  const p = lakas(), a = ids(p);
  const last = a[0][a[0].length - 1];
  assert(ET.moveStep(p, last, -1).ok);
  assert.deepStrictEqual(ids(p)[0].slice(-2), [last, a[0][a[0].length - 2]]);
  assert(ET.moveStep(p, last, 1).ok);
  assert.deepStrictEqual(ids(p), a);
  assert(ET.moveStep(p, last, 1).ok); // sor végéről a következő sor elejére
  assert.deepStrictEqual(ids(p), [a[0].slice(0, -1), [last].concat(a[1])]);
  assert(ET.moveStep(p, last, -1).ok); // és vissza az előző sor végére
  assert.deepStrictEqual(ids(p), a);
  assert.strictEqual(ET.moveStep(p, a[0][0], -1).ok, false);
  assert.strictEqual(ET.moveStep(p, a[1][a[1].length - 1], 1).ok, false);
  assert.deepStrictEqual(ids(p), a);
});

t('Áthelyezés adott készülék elé vagy a sor végére', () => {
  const p = lakas(), a = ids(p), id = a[0][3];
  assert(ET.moveDevice(p, id, 1, a[1][2]).ok);
  assert.deepStrictEqual(ids(p)[1], [a[1][0], a[1][1], id].concat(a[1].slice(2)));
  assert(ET.moveDevice(p, id, 1, null).ok);
  assert.deepStrictEqual(ids(p)[1], a[1].concat(id));
  assert(ET.moveDevice(p, id, 0, a[0][4]).ok);
  assert.deepStrictEqual(ids(p), a);
  assert(ET.moveDevice(p, id, 0, id).ok); // önmaga elé: marad a helyén
  assert.deepStrictEqual(ids(p), a);
});

t('Másolat az eredeti mellé kerül, tőle független, új azonosítóval', () => {
  const p = lakas(), src = p.rows[1][1], before = JSON.stringify(src);
  const c = ET.duplicateDevice(p, src.id).dev;
  assert.strictEqual(p.rows[1][2], c);
  assert.notStrictEqual(c.id, src.id);
  assert.deepStrictEqual(Object.assign({}, c, { id: src.id }), src);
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
  assert.strictEqual(ET.removeDevice(p, a[0][4]).dev.id, a[0][4]);
  assert.deepStrictEqual(ids(p), [a[0].filter(x => x !== a[0][4]), a[1]]);
});

t('Elutasított művelet nem változtat a terven', () => {
  const p = lakas();
  p.rows.push([ET.newDevice('mcb', S, '1F'), ET.newDevice('mcb', S, '1F')]); // 3. sor egy 2 soros szekrényben: nem fér el
  const s = JSON.stringify(p), a = ids(p);
  [
    () => ET.moveDevice(p, a[1][0], 0, null), // 2 modul az 1 szabad helyre
    () => ET.duplicateDevice(p, a[0][0]),
    () => ET.moveDevice(p, a[0][3], 2, null), // szekrényen kívüli sorba
    () => ET.moveStep(p, a[1][a[1].length - 1], 1),
    () => ET.duplicateDevice(p, a[2][0]),
    () => ET.moveDevice(p, a[0][3], -1, null),
    () => ET.moveDevice(p, a[0][3], NaN, null),
    () => ET.moveDevice(p, 'nincs', 0, null),
    () => ET.moveStep(p, 'nincs', 1),
    () => ET.duplicateDevice(p, 'nincs'),
    () => ET.removeDevice(p, 'nincs')
  ].forEach((op, i) => { assert.strictEqual(op().ok, false, i + '. eset'); assert.strictEqual(JSON.stringify(p), s, i + '. eset'); });
  assert(ET.moveDevice(p, a[2][0], 1, null).ok); // kifelé viszont kimenthető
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

function randomOps(p, seed, count) {
  const rand = rng(seed), int = k => Math.floor(rand() * k), M = p.cabinet.modules;
  const expected = new Map(ET.allDevices(p).map(d => [d.id, JSON.stringify(d)])); // független nyilvántartás
  const stat = { step: [0, 0], move: [0, 0], dup: [0, 0], del: [0, 0] };
  for (let i = 0; i < count; i++) {
    const all = ET.allDevices(p), id = all[int(all.length)].id, x = rand();
    // kevés készüléknél nem törlünk tovább, hogy mindig legyen mit mozgatni
    const op = x < 0.3 ? 'step' : x < 0.6 ? 'move' : x < 0.85 || all.length < 6 ? 'dup' : 'del';
    const used = p.rows.map(ET.rowUsed), before = JSON.stringify(p);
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
    else if (op === 'del') expected.delete(id);
    else if (op === 'dup') {
      assert(!expected.has(res.dev.id), msg);
      expected.set(res.dev.id, JSON.stringify(Object.assign(JSON.parse(expected.get(id)), { id: res.dev.id })));
    }
    const now = ET.allDevices(p);
    assert.strictEqual(now.length, expected.size, msg);
    assert.strictEqual(new Set(now.map(d => d.id)).size, now.length, msg);
    now.forEach(d => assert.strictEqual(JSON.stringify(d), expected.get(d.id), msg));
    // eleve túltöltött vagy szekrényen kívüli sor maradhat, de nem telhet tovább
    p.rows.forEach((row, r) => assert(ET.rowUsed(row) <= Math.max(r < p.cabinet.rows ? M : 0, used[r] || 0), msg));
  }
  Object.keys(stat).forEach(k => assert(stat[k][0] > 20, k + ' alig futott le: ' + stat[k]));
  ['step', 'move', 'dup'].forEach(k => assert(stat[k][1] > 5, k + ': alig volt elutasítás: ' + stat[k]));
}

t('1000 véletlenszerű mozgatás, másolás, törlés (mindkét sablon, több mag)', () => {
  ET.TEMPLATES.forEach(tpl => [1, 2, 3, 4, 5].forEach(seed => randomOps(ET.newProject(S, tpl), seed, 1000)));
});

t('1000 véletlenszerű művelet eleve túltöltött és szekrényen kívüli sorral', () => {
  const p = lakas();
  for (let i = 0; i < 9; i++) p.rows[1].push(ET.newDevice('mcb', S, '1F'));
  p.rows.push([ET.newDevice('fi', S, '1F'), ET.newDevice('mcb', S, '1F')]);
  randomOps(p, 6, 1000);
});

console.log(n + ' teszt rendben.');
