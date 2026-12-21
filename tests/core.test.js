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

console.log(n + ' teszt rendben.');
