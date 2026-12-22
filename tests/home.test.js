// A lakástervező számításainak tesztjei. Futtatás: node tests/home.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
['data', 'core', 'home-data', 'home'].forEach(f => require('../js/' + f + '.js'));
const ET = globalThis.ET, S = ET.mergeSettings(null), copy = o => JSON.parse(JSON.stringify(o));
let n = 0;
function t(name, fn) { try { fn(); } catch (e) { console.error('✗ ' + name); throw e; } n++; console.log('✓ ' + name); }

const plan = home => { const p = ET.newProject(S, ET.TEMPLATES[0]); if (home !== undefined) p.home = home; return p; };
const opened = home => ET.normalize(copy(plan(home)), S);
// L alakú szoba beugró sarokkal, mindhárom nyílásfajtával, és egy téglalap az emeleten
const HOME = () => ({ rooms: [
  { id: 'r1', name: 'Nappali', height: 2700, level: 0,
    walls: [['w1', 5000, 'jobb'], ['w2', 3000, 'jobb'], ['w3', 2000, 'bal'], ['w4', 1500, 'jobb'], ['w5', 3000, 'jobb'], ['w6', 4500, 'jobb']].map(([id, len, turn]) => ({ id, len, turn })),
    openings: [{ id: 'o1', type: 'ajto', wall: 'w1', left: 800, width: 900, height: 2100 }, { id: 'o2', type: 'ablak', wall: 'w2', left: 0, width: 1200, height: 1500, sill: 900 }, { id: 'o3', type: 'atjaro', wall: 'w6', left: 1000, width: 1400, height: 2400 }] },
  { id: 'r2', name: 'Háló', height: 2650, level: 1, walls: [4000, 3000, 4000, 3000].map((len, i) => ({ id: 'x' + i, len, turn: 'jobb' })), openings: [] }
] });

t('Lakás nélküli tervbe megnyitáskor sem kerül lakás', () => {
  [ET.newProject(S), ET.newProject(S, ET.NEW_PLAN), ...ET.TEMPLATES.map(x => ET.newProject(S, x))].forEach(p => {
    assert(!('home' in p)); assert(!('home' in ET.normalize(copy(p), S)));
  });
});

t('A jó lakás megnyitáskor egyetlen adatában sem változik, másodszorra sem', () => {
  const p = opened(HOME()); assert.strictEqual(p.v, 3);
  assert.strictEqual(JSON.stringify(p.home), JSON.stringify(HOME()));
  assert.strictEqual(JSON.stringify(ET.normalize(copy(p), S).home), JSON.stringify(HOME()));
  assert.deepStrictEqual(opened({ rooms: [] }).home, { rooms: [] });
});

t('A program számára ismeretlen mező megmarad', () => {
  const h = HOME(); h.uj = { a: 1 }; h.rooms[0].uj = [1]; h.rooms[0].walls[0].uj = 'x'; h.rooms[0].openings[0].uj = false;
  assert.deepStrictEqual(opened(copy(h)).home, h);
});

t('Ami nem lakás, az kimarad, a terv megnyílik', () => {
  [null, 'x', '', 0, 5, true, false, [], [1]].forEach(bad => { const p = opened(bad); assert(!('home' in p), JSON.stringify(bad)); assert(p.rows.flat().length > 0); });
  [{}, { rooms: null }, { rooms: 'x' }, { rooms: {} }, { rooms: [null, 1, 'x', []] }].forEach(bad => assert.deepStrictEqual(opened(bad).home, { rooms: [] }));
});

t('Hiányos szoba: a hiány ismeretlenként megmarad, a program nem ír helyette számot', () => {
  const r = opened({ rooms: [{}, { name: 12, height: '2700', level: '1', walls: [{ len: '4000' }, null, { len: 3000.4, turn: 'fel' }], openings: [{ type: 'ablak', left: 0 }, null, { type: 'kapu', wall: 'nincs' }] }] }).home.rooms;
  assert.strictEqual(typeof r[0].id, 'string');
  assert.deepStrictEqual({ ...r[0], id: 0 }, { id: 0, name: '', height: null, level: 0, walls: [], openings: [] });
  assert.deepStrictEqual([r[1].name, r[1].height, r[1].level], ['12', 2700, 1]);
  assert.deepStrictEqual(r[1].walls.map(w => [w.len, w.turn]), [[4000, null], [null, null], [3000, null]]); // a hibás fal helye is megmarad
  assert.deepStrictEqual(r[1].openings.map(({ id, ...o }) => o), [{ type: 'ablak', left: 0, wall: null, width: null, height: null, sill: null }, { type: null, wall: null, left: null, width: null, height: null }]);
});

t('Csak pozitív, egyértelmű méret marad meg, egész milliméterben', () => {
  const len = v => { const p = plan({ rooms: [{ walls: [{ len: v }] }] }); return ET.normalize(p, S).home.rooms[0].walls[0].len; };
  [[4000, 4000], ['4000', 4000], [1234.5, 1235], ['1234,4', 1234]].forEach(([v, want]) => assert.strictEqual(len(v), want));
  [0, -5, 0.2, NaN, Infinity, 1e300, '4 m', '', ' ', 'öt', true, null, undefined, {}, [4000]].forEach(v => assert.strictEqual(len(v), null, String(v)));
});

t('Hiányzó és ismétlődő azonosító: mind egyedi lesz, a nyílás a saját szobája falán marad', () => {
  const room = () => ({ id: 'a', walls: [{ id: 'a', len: 1 }, { id: 'b', len: 2 }, { id: 'b', len: 3 }, { id: '__proto__', len: 4 }, { len: 5 }], openings: [{ id: 'b', type: 'ajto', wall: 'b' }, { type: 'ajto', wall: '__proto__' }, { type: 'ajto', wall: 'toString' }] });
  const home = opened({ rooms: [room(), room()] }).home, ids = [];
  home.rooms.forEach(r => {
    ids.push(r.id, ...r.walls.map(w => w.id), ...r.openings.map(o => o.id));
    assert.deepStrictEqual(r.openings.map(o => (r.walls.find(w => w.id === o.wall) || {}).len), [2, 4, undefined]);
  });
  assert(ids.every(x => typeof x === 'string' && x)); assert.strictEqual(new Set(ids).size, ids.length);
});

t('Bármelyik adat bármire cserélve is megnyílik a terv, és a kijavított lakás már nem változik tovább', () => {
  const bad = [undefined, null, 0, -1, 1.5, '', 'x', true, [], {}, [null], [[]], { id: {} }];
  const spots = (o, at = []) => Object.keys(o).flatMap(k => [[...at, k], ...(o[k] && typeof o[k] === 'object' ? spots(o[k], [...at, k]) : [])]);
  spots(HOME()).forEach(at => bad.forEach(v => {
    const home = HOME(), last = at[at.length - 1]; at.slice(0, -1).reduce((o, k) => o[k], home)[last] = v;
    const p = { rows: [[]], home }, once = ET.normalize(p, S).home;
    assert.deepStrictEqual(ET.normalize(copy(p), S).home, copy(once), at.join('.') + ' = ' + JSON.stringify(v));
  }));
});

t('Új szoba és nyílás: a megadott adatokkal, a többi ismeretlen; megnyitáskor nem változik', () => {
  const src = { name: 'Konyha', height: 2700, walls: [{ len: 4000, turn: 'jobb' }] }, r = ET.newRoom(src); assert(!('id' in src));
  assert.deepStrictEqual([r.name, r.height, r.level, r.walls[0].len, r.openings], ['Konyha', 2700, 0, 4000, []]);
  const o = ET.newOpening(r, { type: 'ablak', wall: r.walls[0].id, left: 500, width: 900 }); assert.deepStrictEqual([o.wall, o.left, o.width, o.height, o.sill], [r.walls[0].id, 500, 900, null, null]);
  r.openings.push(o); assert.deepStrictEqual(opened({ rooms: [copy(r)] }).home.rooms[0], r);
});

// tests/home-baseline.json: a lakástervező előtti program eredménye. Csak akkor cserélhető, ha az elosztó számítása szándékosan változik.
t('Mindkét sablonnál az ellenőrzés és az anyagjegyzék a lakástervező előttivel egyezik, lakással a tervben is', () => {
  const was = JSON.parse(fs.readFileSync(path.join(__dirname, 'home-baseline.json'), 'utf8'));
  const wired = tpl => { const p = ET.newProject(S, tpl); delete p.wires; ET.allDevices(p).forEach(d => { delete d.feed; }); return ET.normalize(p, S); };
  // a véletlen azonosítók helyett sorszám
  const result = p => { let s = JSON.stringify({ analyze: ET.analyze(p, S), bom: ET.bom(p, S) }); ET.allDevices(p).concat(p.labor).forEach((d, i) => { s = s.split(d.id).join('#' + i); }); return JSON.parse(s); };
  assert.deepStrictEqual(ET.TEMPLATES.map(x => x.id), Object.keys(was));
  ET.TEMPLATES.forEach(x => [['uj', ET.newProject(S, x)], ['bekotve', wired(x)]].forEach(([k, p]) => {
    assert.deepStrictEqual(result(p), was[x.id][k], x.id + ', ' + k);
    p.home = HOME(); assert.deepStrictEqual(result(ET.normalize(p, S)), was[x.id][k], x.id + ', ' + k + ', lakással');
  }));
});

t('Új fájl nem maradhat ki: amit az index.html betölt, az térerő nélkül is megvan', () => {
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), sw = read('sw.js'), list = [...read('index.html').matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  ['js/home-data.js', 'js/home.js', 'js/home-ui.js'].forEach(f => assert(list.includes(f), f)); list.forEach(f => assert(sw.includes("'" + f + "'"), f));
});

console.log(n + ' lakásteszt rendben.');
