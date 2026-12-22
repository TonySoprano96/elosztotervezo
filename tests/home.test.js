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

// falak: hossz mm-ben, a beugró (balra forduló) sarkú fal után 'b'
const shape = spec => ET.roomShape(ET.newRoom({ walls: spec.split(' ').map((x, i) => ({ id: 'f' + (i + 1), len: parseInt(x, 10), turn: x.endsWith('b') ? 'bal' : 'jobb' })) }));
const xy = list => list.map(c => [c.x, c.y]);

t('Téglalap szoba: 4,00 × 3,00 m = 12,00 m², sarkok és falak a helyükön', () => {
  const room = ET.newRoom({ walls: ET.rectWalls(4000, 3000) }), was = JSON.stringify(room), s = ET.roomShape(room);
  assert.deepStrictEqual([s.area, s.gap, s.error], [12e6, { x: 0, y: 0 }, null]);
  assert.deepStrictEqual(xy(s.corners), [[0, 0], [4000, 0], [4000, 3000], [0, 3000]]);
  assert.deepStrictEqual(s.walls.map(w => w.id), room.walls.map(w => w.id));
  s.walls.forEach((w, i) => { assert.deepStrictEqual(w.from, s.corners[i]); assert.deepStrictEqual(w.to, s.corners[(i + 1) % 4]); });
  assert.deepStrictEqual(s.walls.map(w => [w.dir, w.inside]), [[{ x: 1, y: 0 }, { x: 0, y: 1 }], [{ x: 0, y: 1 }, { x: -1, y: 0 }], [{ x: -1, y: 0 }, { x: 0, y: -1 }], [{ x: 0, y: -1 }, { x: 1, y: 0 }]]);
  assert.strictEqual(JSON.stringify(room), was); // a kiszámolt adat nem kerül a tervbe
});

t('L alakú szoba: 5,00 – 3,00 – 2,00 – 1,50 – 3,00 – 4,50 m = 19,50 m², bármelyik falnál kezdve', () => {
  const s = ET.roomShape(HOME().rooms[0]);
  assert.deepStrictEqual([s.area, s.error], [19.5e6, null]);
  assert.deepStrictEqual(xy(s.corners), [[0, 0], [5000, 0], [5000, 3000], [3000, 3000], [3000, 4500], [0, 4500]]);
  const walls = '5000 3000 2000b 1500 3000 4500'.split(' ');
  walls.forEach((_, i) => { const r = shape([...walls.slice(i), ...walls.slice(0, i)].join(' ')); assert.deepStrictEqual([r.area, r.error], [19.5e6, null], i + 1 + '. faltól'); });
});

t('Ha a falak nem zárnak össze, megmondja, melyik irányban hány centi az eltérés, és melyik fal a hosszabb', () => {
  let s = shape('4000 3000 3950 3000');
  assert.deepStrictEqual([s.error.code, s.gap, s.area], ['nyitott', { x: 50, y: 0 }, null]);
  assert.strictEqual(s.error.text, 'A falak nem zárnak össze. Az 1. fallal párhuzamosan 5 cm az eltérés: az 1. fal hosszabb, mint a 3. fal.');
  assert.deepStrictEqual(xy(s.corners), [[0, 0], [4000, 0], [4000, 3000], [50, 3000]]); assert.deepStrictEqual(s.walls[3].to, { x: 50, y: 0 }); // így is rajzolható
  s = shape('4000 3000 4000 3012');
  assert.deepStrictEqual(s.gap, { x: 0, y: -12 });
  assert.strictEqual(s.error.text, 'A falak nem zárnak össze. Az 1. falra merőlegesen 1,2 cm az eltérés: a 4. fal hosszabb, mint a 2. fal.');
  s = shape('5000 3000 2000b 1500 3100 4480'); // mindkét irányban
  assert.deepStrictEqual([s.error.code, s.gap], ['nyitott', { x: -100, y: 20 }]);
  assert.strictEqual(s.error.text, 'A falak nem zárnak össze. Az 1. fallal párhuzamosan 10 cm az eltérés: a 3. és az 5. fal együtt hosszabb, mint az 1. fal. Az 1. falra merőlegesen 2 cm az eltérés: a 2. és a 4. fal együtt hosszabb, mint a 6. fal.');
  assert.deepStrictEqual(shape('4000 3000 4000 3001').gap, { x: 0, y: -1 }); // 1 mm sem tűnik el
});

t('Az önmagát metsző vagy önmagához érő alakzatot elutasítja, és megnevezi a két falat', () => {
  const u = notch => `6000 4000 2000 ${notch}b 2000b ${notch} 2000 4000`; // U alak, notch mély beugróval
  assert.deepStrictEqual([shape(u(3000)).area, shape(u(3999)).error], [18e6, null]);
  [[u(5000), 1, 4],                             // a beugró átmetszi az 1. falat
    [u(4000), 1, 4],                            // a beugró éppen hozzáér
    ['4000 2000 2000 4000b 2000b 2000b', 1, 4], // nyolcas
    ['4000 3000 4000 3000 4000 3000 4000 3000', 1, 4] // kétszer körbe
  ].forEach(([spec, a, b]) => {
    const s = shape(spec);
    assert.deepStrictEqual([s.error.code, s.area, s.gap], ['metszi', null, { x: 0, y: 0 }], spec);
    assert.match(s.error.text, new RegExp('^A szoba falai keresztezik vagy érintik egymást: az? ' + a + '\\. és az? ' + b + '\\. fal\\. '));
  });
});

t('Rossz irányú sarok, kevés fal, hiányzó adat: érthető üzenet, terület nélkül', () => {
  let s = shape('5000 3000 2000 1500 3000 4500'); assert.deepStrictEqual([s.error.code, s.area], ['sarkok', null]);
  s = shape('4000b 3000b 4000b 3000b'); assert.strictEqual(s.error.code, 'sarkok'); // fordított körüljárás
  s = shape('4000 3000 4000 3000b'); assert.strictEqual(s.error.code, 'sarkok');
  assert.strictEqual(shape('4000 3000').error.code, 'keves'); assert.strictEqual(ET.roomShape(ET.newRoom()).error.code, 'keves');
  s = ET.roomShape(ET.newRoom({ walls: [{ len: 4000, turn: 'jobb' }, { turn: 'jobb' }, { len: 4000 }, { len: 3000, turn: 'jobb' }] }));
  assert.deepStrictEqual(s, { corners: [], walls: [], area: null, gap: null, error: { code: 'hianyos', text: 'Hiányzik a 2. fal hossza és a 3. fal végén a sarok iránya.' } });
  assert.strictEqual(ET.roomShape(ET.newRoom({ walls: ET.rectWalls(4000, null) })).error.text, 'Hiányzik a 2. és a 4. fal hossza.');
});

t('Beírt hossz: méterben, vesszővel és ponttal, mértékegységgel is; amit nem ért, azt nem találja ki', () => {
  [['4', 4000], ['4,2', 4200], ['4.20', 4200], [' 3,985 ', 3985], ['4,', 4000], [',9', 900], ['4,20 m', 4200], ['420cm', 4200], ['4200 mm', 4200], ['0,1', 100]].forEach(([s, mm]) => assert.strictEqual(ET.readLength(s), mm, s));
  ['', '  '].forEach(s => assert.strictEqual(ET.readLength(s), null));
  ['0', '0,0', '-4', 'öt', '4 20', '4,2,1', '1.234,5', '4 x 3', ',', 'm', '4 km', '1e3', '9'.repeat(30)].forEach(s => assert.strictEqual(ET.readLength(s), undefined, s));
});

t('Téglalapnak az számít, aminél hosszal és szélességgel minden fal megadható', () => {
  const rect = walls => ET.isRect(ET.newRoom({ walls }));
  assert(rect(ET.rectWalls(4000, 3000))); assert(rect(ET.rectWalls(null, null))); assert(rect(ET.rectWalls(4000, null)));
  const odd = ET.rectWalls(4000, 3000); odd[2].len = 3950; assert(!rect(odd)); assert(!rect([])); assert(!ET.isRect(HOME().rooms[0]));
  const turn = ET.rectWalls(4000, 3000); turn[1].turn = 'bal'; assert(!rect(turn));
});

t('Félig felvett szoba falai az első hiányzó adatig', () => {
  const path = walls => ET.wallPath(ET.newRoom({ walls }).walls);
  assert.deepStrictEqual(path([]), { corners: [], walls: [], to: { x: 0, y: 0 } });
  let p = path([{ len: 5000, turn: 'jobb' }, { len: 3000, turn: 'jobb' }, { turn: 'bal' }, { len: 100, turn: 'jobb' }]); assert.deepStrictEqual([xy(p.corners), p.to], [[[0, 0], [5000, 0]], { x: 5000, y: 3000 }]);
  p = path([{ len: 5000 }, { len: 3000, turn: 'jobb' }]); assert.deepStrictEqual([p.walls.length, p.to], [1, { x: 5000, y: 0 }]);
});

t('Záró hiba: irányonként a szóba jövő falak kiszámolt hossza; a szobát nem módosítja', () => {
  const fixes = spec => { const r = ET.newRoom({ walls: spec.split(' ').map(x => ({ len: parseInt(x, 10), turn: x.endsWith('b') ? 'bal' : 'jobb' })) }), was = JSON.stringify(r), f = ET.closingFixes(r); assert.strictEqual(JSON.stringify(r), was);
    // bármelyiket választva (két iránynál egyet-egyet) a szoba összezár
    const pick = (i, set) => { if (i === f.length) { const c = copy(r); c.walls.forEach(w => { w.len = set[w.id] || w.len; }); return [ET.roomShape(c).error === null]; } return f[i].walls.flatMap(w => pick(i + 1, { ...set, [w.id]: w.to })); };
    if (f.length === 1) assert(pick(0, {}).every(Boolean), spec); else if (f.length) assert(pick(0, {}).some(Boolean), spec);
    return f.map(s => [s.axis, ...s.walls.map(w => [w.no, w.len, w.to])]); };
  assert.deepStrictEqual(fixes('4000 3000 3950 3000'), [['x', [1, 4000, 3950], [3, 3950, 4000]]]);
  assert.deepStrictEqual(fixes('4000 3000 4000 3012'), [['y', [2, 3000, 3012], [4, 3012, 3000]]]);
  assert.deepStrictEqual(fixes('5000 3000 2000b 1500 3100 4480'), [['x', [1, 5000, 5100], [3, 2000, 1900], [5, 3100, 3000]], ['y', [2, 3000, 2980], [4, 1500, 1480], [6, 4480, 4500]]]);
  assert.deepStrictEqual(fixes('5000 3000 50b 1500 5100 4500'), [['x', [1, 5000, 5150], [5, 5100, 4950]]]); // a 3. fal hossza nem lehetne pozitív
  assert.deepStrictEqual(fixes('6000 4000 2000 4500b 2000b 3000 2000 4000'), [['y', [2, 4000, 5500], [4, 4500, 3000]]]); // a 6. vagy a 8. fallal a beugró átmetszené az 1. falat
  ['4000 3000 4000 3000', '4000 3000', '4000 3000 4000 3000b'].forEach(spec => assert.deepStrictEqual(fixes(spec), []));
});

t('Másolat: ugyanazok a méretek, saját azonosítók, a nyílások a megfelelő falon', () => {
  const src = HOME().rooms[0], was = copy(src), c = ET.copyRoom(src); assert.deepStrictEqual(src, was);
  assert.strictEqual(c.name, 'Nappali (másolat)'); assert.strictEqual(ET.copyRoom({ ...src, name: '' }).name, '');
  assert.deepStrictEqual(c.walls.map(w => [w.len, w.turn]), src.walls.map(w => [w.len, w.turn])); assert.strictEqual(c.height, src.height);
  assert.deepStrictEqual(c.openings.map(o => [o.type, c.walls.findIndex(w => w.id === o.wall), o.left]), src.openings.map(o => [o.type, src.walls.findIndex(w => w.id === o.wall), o.left]));
  const ids = r => [r.id, ...r.walls.map(w => w.id), ...r.openings.map(o => o.id)], all = [...ids(src), ...ids(c)]; assert.strictEqual(new Set(all).size, all.length);
  const home = { rooms: [src, c] }; assert.deepStrictEqual(opened(home).home, home);
});

t('A szoba neve a legnagyobb belső téglalapba kerül', () => {
  assert.deepStrictEqual(ET.roomCore(shape('4000 3000 4000 3000')), { x: 0, y: 0, w: 4000, h: 3000 });
  assert.deepStrictEqual(ET.roomCore(ET.roomShape(HOME().rooms[0])), { x: 0, y: 0, w: 5000, h: 3000 });
  assert.deepStrictEqual(ET.roomCore(shape('6000 4000 1000 3000b 4000b 3000 1000 4000')), { x: 0, y: 0, w: 6000, h: 1000 });
  assert.deepStrictEqual(ET.roomCore(shape('4000 3000 3950 3000')), { x: 0, y: 0, w: 4000, h: 3000 }); // nem zár össze: befoglaló
});

t('Illesztés előtt a szobák egymás mellett, átfedés nélkül állnak; a hiányos kimarad', () => {
  const rooms = ['4000 3000 4000 3000', '5000 3000 2000b 1500 3000 4500', '1000 1500 1000 1500', '3000b 2000 2000 5000 5000 3000', '9000 1200 9000 1200', '4000 3000 3950 3000', '3500 3500 3500 3500'].map((s, i) => ({ ...ET.newRoom({ walls: s.split(' ').map(x => ({ len: parseInt(x, 10), turn: x.endsWith('b') ? 'bal' : 'jobb' })) }), name: String(i) }));
  const lay = ET.homeLayout([ET.newRoom(), ...rooms]); assert.deepStrictEqual(lay.rooms.map(r => r.room.name), rooms.map(r => r.name));
  const boxes = lay.rooms.map(r => { const xs = r.shape.walls.flatMap(w => [w.from.x, w.to.x]).map(v => v + r.x), ys = r.shape.walls.flatMap(w => [w.from.y, w.to.y]).map(v => v + r.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  boxes.forEach((a, i) => { assert(a[0] >= 0 && a[1] >= 0 && a[2] <= lay.w && a[3] <= lay.h); boxes.slice(i + 1).forEach(b => assert(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1], i + '. szoba átfed')); });
  assert.deepStrictEqual(ET.homeLayout([]), { rooms: [], w: 0, h: 0 });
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
