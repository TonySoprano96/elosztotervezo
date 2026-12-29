// A lakástervező számításainak tesztjei. Futtatás: node tests/home.test.js [név részlete] …
const assert = require('assert');
const fs = require('fs');
const path = require('path');
['data', 'core', 'home-data', 'home', 'home-zone', 'home-draw', 'home-pipe', 'home-split', 'home-circuit', 'home-wire', 'home-measure', 'home-bom', 'home-box', 'home-lanes', 'home-same', 'home-pair', 'home-pull', 'home-info', 'home-sample', 'home-scan', 'home-plan', 'board-wire', 'board-diff', 'home-route', 'home-night', 'doc-full', 'home-star', 'home-ring', 'home-auto', 'home-speech', 'home3d-tube', 'home3d', 'home3d-room', 'home3d-route', 'home3d-edit'].forEach(f => require('../js/' + f + '.js'));
const ET = globalThis.ET, S = ET.mergeSettings(null), copy = o => JSON.parse(JSON.stringify(o));
let n = 0;
const only = process.argv.slice(2).map(s => s.toLowerCase());
function t(name, fn) { if (only.length && !only.some(s => name.toLowerCase().includes(s))) return; try { fn(); } catch (e) { console.error('✗ ' + name); throw e; } n++; if (process.env.RESZLETES) console.log('✓ ' + name); }

// A számpéldák 8 cm-es aljzattal és 40 cm-es fali sávval készültek; az alapérték 2026-12-24 óta 5 és 30 cm, a számolás ettől nem változott
const old = (name, fn) => t(name, () => { const d = ET.PIPE_DEPTHS.aljzat, b = ET.PIPE_BELOW; ET.PIPE_DEPTHS.aljzat = 80; ET.PIPE_BELOW = 400; try { fn(); } finally { ET.PIPE_DEPTHS.aljzat = d; ET.PIPE_BELOW = b; } });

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
  assert.deepStrictEqual(ET.homeLayout([]), { rooms: [], w: 0, h: 0, doors: [], issues: [] });
});

// ---- Diktált szöveg ----
/* Az eredmény tömören: „Név magasság: falak; nyílás fal bal szélesség×magasság parapet”, cm-ben; a beugró sarok 'b', a hiányzó adat '-'.
   Utána a kérdések, a nem elhangzott adatok nélkül: „kód mező „szövegrész” ajánlatok” */
const cm = v => v === null ? '-' : typeof v === 'number' ? v / 10 : v;
function heard(text) {
  const r = ET.readSpeech(text), spot = {}; r.rooms.forEach(m => m.walls.forEach((w, i) => { spot[w.id] = i + 1 + '.'; }));
  const rooms = r.rooms.map(m => [m.name + ' ' + cm(m.height) + ': ' + m.walls.map(w => cm(w.len) + ({ bal: 'b', jobb: '' }[w.turn] ?? '?')).join(' '),
    ...m.openings.map(o => [o.type || '-', spot[o.wall] || '-', cm(o.left), cm(o.width) + '×' + cm(o.height), ...(o.type === 'ablak' ? [cm(o.sill)] : [])].join(' '))].join('; '));
  r.questions.forEach(q => {
    assert.strictEqual(q.quote, text.slice(q.from, q.to), text); assert(q.quote && q.text, text);
  });
  return [...rooms, ...r.questions.filter(q => q.code !== 'hianyzik').map(q => (q.code + ' ' + q.key + ' „' + q.quote + '” ' + q.options.map(o => spot[o.value] || cm(o.value)).join('|')).trim())];
}
const N54 = 'Nappali -: 500 400 500 400';
const SPEECH = {
  'Diktálás: a terv példája': [
    ['Nappali, öt méter húsz szer négy tíz, belmagasság kettő hetven. Ajtó az első falon, a bal saroktól nyolcvan centire, kilencven széles.', 'Nappali 270: 520 410 520 410; ajto 1. 80 90×-'],
    ['nappali 5 m 20 szer 4 10 belmagassag 2 70 ajto az elso falon a bal saroktol 80 centire 90 szeles', 'Nappali 270: 520 410 520 410; ajto 1. 80 90×-']
  ],
  'Diktálás: számok számjeggyel és betűvel, méterben és centiben, minden szorzásalakkal': [
    ['Konyha 4x3', 'Konyha -: 400 300 400 300'],
    ['Konyha 4,20 m x 3,10 m', 'Konyha -: 420 310 420 310'],
    ['Konyha 5.20 × 4.10. Belmagasság 2.70.', 'Konyha 270: 520 410 520 410'],
    ['Konyha 5 méter 20-szor 4 10', 'Konyha -: 520 410 520 410'],
    ['Konyha 5m20 x 4m10', 'Konyha -: 520 410 520 410'],
    ['Konyha 5:20 x 4:10', 'Konyha -: 520 410 520 410'],
    ['Konyha öt húsz, szer, négy tíz', 'Konyha -: 520 410 520 410'],
    ['Konyha négyszer három, belmagassag ketto hetvenot', 'Konyha 275: 400 300 400 300'],
    ['Konyha ötször négyes, két hetvenes belmagassággal', 'Konyha 270: 500 400 500 400'],
    ['Konyha 3,5 szorozva 4,2-vel', 'Konyha -: 350 420 350 420'],
    ['Konyha öt méter szorozva négy méter tízzel', 'Konyha -: 500 410 500 410'],
    ['Konyha két és fél méter szer három és fél', 'Konyha -: 250 350 250 350'],
    ['Konyha másfélszer három, belmagasság kettőhetven', 'Konyha 270: 150 300 150 300'],
    ['Konyha öt egész két tized szer négy egész öt század', 'Konyha -: 520 405 520 405'],
    ['Konyha öt méter hetvenöt centi szer négy méter öt centi', 'Konyha -: 575 405 575 405'],
    ['Konyha 420 x 310 cm', 'Konyha -: 420 310 420 310'],
    ['Konyha 420 szor 310', 'Konyha -: 420 310 420 310'],
    ['Konyha 5200 x 4100, belmagasság 2700 mm', 'Konyha 270: 520 410 520 410'],
    ['Konyha háromszáz húsz centi szer hetven öt centi', 'Konyha -: 320 75 320 75'],
    ['Konyha 5 méter hosszú 4 méter széles 2,70 magas', 'Konyha 270: 500 400 500 400'],
    ['Konyha hossza 5 méter szélessége 4 méter magassága 2,70', 'Konyha 270: 500 400 500 400'],
    ['Konyha 5 méter hossz 4 méter szélesség 2,70 belmagasság', 'Konyha 270: 500 400 500 400']
  ],
  'Diktálás: több szoba egymás után, ismeretlen névvel is': [
    ['nappali 5x4 belmagasság 2,70 konyha 4x3 belmagasság 2,60 fürdő 2x2', 'Nappali 270: 500 400 500 400', 'Konyha 260: 400 300 400 300', 'Fürdő -: 200 200 200 200'],
    ['Borospince, 4x3. Zsófi szobája, 3,5x4. 2. szoba 4x4. Háló 2, 4x3', 'Borospince -: 400 300 400 300', 'Zsófi szobája -: 350 400 350 400', '2. szoba -: 400 400 400 400', 'Háló 2 -: 400 300 400 300'],
    ['Szoba 3x4. Szoba 4x4. A szoba belmagassága 2,60', 'Szoba -: 300 400 300 400', 'Szoba 260: 400 400 400 400'],
    ['Konyha étkező 6x4\nAmerikai konyhás nappali 6x5', 'Konyha étkező -: 600 400 600 400', 'Amerikai konyhás nappali -: 600 500 600 500'],
    ['Hát, a következő szoba a nappali, az öt méter hosszú és négy méter széles, a belmagasság pedig két méter hetven.', 'Nappali 270: 500 400 500 400'],
    ['Nappali 5x4. Konyha 4x3. A nappaliban ablak a 3. falon.', N54 + '; ablak 3. - -×- -', 'Konyha -: 400 300 400 300'],
    ['Az első szoba a nappali, 5x4. Második szoba: 3x4.', N54, 'Második szoba -: 300 400 300 400'],
    ['4x3', ' -: 400 300 400 300'],
    ['Konyha 4x3 ajtó az első falon a bal saroktól 10 centire 90 széles 210 magas borospince 3x2', 'Konyha -: 400 300 400 300; ajto 1. 10 90×210', 'Borospince -: 300 200 300 200', 'ketertelmu name „borospince” Borospince']
  ],
  'Diktálás: L alakú szoba falanként, jobbra és balra fordulással': [
    ['Nappali L alakú, öt méter, jobbra, három méter, jobbra, kettő, balra, egy ötven, jobbra, három, jobbra, négy ötven, jobbra. Belmagasság 2,70.', 'Nappali 270: 500 300 200b 150 300 450'],
    ['nappali első fal 5 méter jobbra második fal 3 méter jobbra harmadik fal 2 méter balra 4. fal 1,5 m jobbra 5. fal 3 m jobbra 6. fal 4 m 50 jobbra', 'Nappali -: 500 300 200b 150 300 450'],
    ['Nappali 5 m jobbra 3 m jobbra 5 m jobbra 3 m jobbra ajtó az első falon 90 centi széles, a bal saroktól 1 m', 'Nappali -: 500 300 500 300; ajto 1. 100 90×-'],
    ['Nappali, L alakú, 5x4', 'Nappali -: ', 'ketertelmu walls „L alakú, 5x4”']
  ],
  'Diktálás: ajtó, ablak, átjáró, magassággal és parapettel': [
    ['Nappali 5x4. Ablak a második falon, a bal saroktól egy méterre, egy húsz széles, egy ötven magas, parapet kilencven.', N54 + '; ablak 2. 100 120×150 90'],
    ['Nappali 5x4. A második falon a bal saroktól egy méterre egy 120x150-es ablak 90-es parapettel', N54 + '; ablak 2. 100 120×150 90'],
    ['Nappali 5x4. Ablak a 2. falon. Szélesség: 120, magasság: 150, parapet: 90, bal saroktól: 100.', N54 + '; ablak 2. 100 120×150 90'],
    ['Nappali 5x4. Ablak a 3. falon a bal sarkától hetvenöt centire, a padlótól 90 centire, szélessége 1 m 20 cm, magassága 150 cm', N54 + '; ablak 3. 75 120×150 90'],
    ['Nappali 5x4. Átjáró a harmadik falon, balról másfél méter, 1,4 széles, 2,4 magas', N54 + '; atjaro 3. 150 140×240'],
    ['Nappali 5x4. Ajtó az 1. falon, bal saroktól fél méter, 90/210', N54 + '; ajto 1. 50 90×210'],
    ['Nappali 5,20-szor 4,10 belmagasság 2,70 ajtó az 1. falon a bal saroktól 80 cm-re 90 cm széles 2 m 10 magas ablak a 3. falon a bal saroktól 1 m 20-ra 1 m 50 széles 1 m 40 magas parapet 90', 'Nappali 270: 520 410 520 410; ajto 1. 80 90×210; ablak 3. 120 150×140 90'],
    ['Nappali 5x4 ajtó az utolsó falon 80 centire a bal saroktól 75-ös', N54 + '; ajto 4. 80 75×-'],
    ['Nappali 5x4 az első falon a bal saroktól 50 centire ajtó 90 széles a második falon a bal saroktól 60 centire ablak 120 széles', N54 + '; ajto 1. 50 90×-; ablak 2. 60 120×- -'],
    ['Nappali 5x4. Ajtó az első falon, 75 széles, és egy 90 centi széles ablak a második falon', N54 + '; ajto 1. - 75×-; ablak 2. - 90×- -']
  ],
  'Diktálás: hihetetlen méretnél rákérdez, de az értéket nem dobja el': [
    ['Nappali 52 m x 4 m', 'Nappali -: 5200 400 5200 400', 'hihetetlen len „52 m” 5200|520|52'],
    ['Nappali öt centi szer négy méter', 'Nappali -: 5 400 5 400', 'hihetetlen len „öt centi” 5|50|500'],
    ['Nappali 5x4, belmagasság 27 méter', 'Nappali 2700: 500 400 500 400', 'hihetetlen height „belmagasság 27 méter” 2700|270'],
    ['Nappali 5x4. Ajtó az első falon, a bal saroktól 1 méterre, 9 méter széles', N54 + '; ajto 1. 100 900×-', 'hihetetlen left „bal saroktól 1 méterre” 100', 'hihetetlen width „9 méter széles” 900|90'],
    ['Nappali 5x4. Ajtó az első falon a bal saroktól 4,5 méterre 90 széles', N54 + '; ajto 1. 450 90×-', 'hihetetlen left „bal saroktól 4,5 méterre” 450|45'],
    ['Nappali 5x4 belmagasság 2,7. Ablak az első falon a bal saroktól 1 méterre, 1,5 széles, 1,5 magas, 1,5 parapet', 'Nappali 270: 500 400 500 400; ablak 1. 100 150×150 150', 'hihetetlen sill „1,5 parapet” 150|15']
  ],
  'Diktálás: a kétértelmű résznél nem tippel, a lehetséges értékeket felajánlja': [
    ['Nappali öt öt szer négy', 'Nappali -: - 400 - 400', 'ketertelmu len „öt öt” 505|550'],
    ['Nappali 52 x 4', 'Nappali -: - 400 - 400', 'ketertelmu len „52” 520|52'],
    ['Nappali 5 20 4 10', 'Nappali -: - - - -', 'ketertelmu len „5 20” 520', 'ketertelmu len „4 10” 410'],
    ['Nappali kb 5 méter szer 4 vagy 5 méter', 'Nappali -: - - - -', 'ketertelmu len „kb 5 méter” 500', 'ketertelmu len „4 vagy 5 méter” 400|500'],
    ['Nappali 5x4x2,70', N54, 'ketertelmu height „2,70” 270'],
    ['Nappali 5x4, 5,2x4', 'Nappali -: - 400 - 400', 'ellentmondas len „5x4, 5,2” 500|520'],
    ['Konyha 4 méter szer 3 méter 90 széles ajtó az első falon', 'Konyha -: 400 - 400 -; ajto 1. - -×-', 'ketertelmu len „3 méter 90” 390', 'nemertett null „széles”'],
    ['Nappali 5x4. Egy kilencven széles ajtó az első falon', N54 + '; ajto 1. - -×-', 'ketertelmu width „Egy kilencven széles” 190|90'],
    ['Nappali 5x4. Ajtó az első falon 90 széles ablak a második falon', N54 + '; ajto 1. - -×-; ablak 2. - -×- -', 'ketertelmu width „90 széles” 90'],
    ['Nappali 5x4. Két méter tíz magas, kilencven széles ajtó az első falon', N54 + '; ajto 1. - 90×-', 'ketertelmu height „Két méter tíz magas” 210'],
    ['Nappali 5x4. Ajtó az első falon, a jobb saroktól 80 centire, 90 széles', N54 + '; ajto 1. - 90×-', 'ketertelmu left „jobb saroktól 80 centire” 330'],
    ['Nappali 5x4. Ajtó az első falon, 80 centire, 90 széles', N54 + '; ajto 1. - 90×-', 'ketertelmu left „80 centire” 80|330'],
    ['Nappali 5x4. Ajtó az első falon középen, 90 széles', N54 + '; ajto 1. - 90×-', 'ketertelmu left „középen” 205'],
    ['Nappali 5x4. Ajtó a szemközti falon, a bal saroktól 2, 90 széles', N54 + '; ajto - - 90×-', 'ketertelmu wall „szemközti falon” 1.|2.|3.|4.', 'ketertelmu left „bal saroktól 2” 200|2'],
    ['Nappali 5x4. Ajtó a hetedik falon', N54 + '; ajto - - -×-', 'ketertelmu wall „hetedik falon” 1.|2.|3.|4.'],
    ['Nappali 5x4. Nyílás az első falon 90 széles', N54 + '; - 1. - 90×-', 'ketertelmu type „Nyílás” ajto|ablak|atjaro']
  ],
  'Diktálás: a nem értett szövegrészt visszaadja': [
    ['bla bla bla', 'nemertett null „bla bla bla”'],
    ['Nappali 20 m2', 'Nappali -: ', 'nemertett null „20 m2”'],
    ['Nappali 5,3,5,3', 'Nappali -: ', 'nemertett null „5,3,5,3”'],
    ['Nappali 5x4, kivéve a beugrót', N54, 'nemertett null „kivéve a beugrót”'],
    ['Nappali 5x4. Ajtó az első falon a konyha felé, 90 széles, jobbra nyílik', N54 + '; ajto 1. - 90×-', 'nemertett null „konyha felé”', 'nemertett null „jobbra nyílik”'],
    ['Nappali 5x4 két ablak a második falon 120 széles', N54 + '; ablak 2. - 120×- -', 'nemertett null „két”'],
    ['Ajtó az első falon', 'nemertett null „Ajtó az első falon”'],
    [''], [' \n ']
  ]
};
Object.entries(SPEECH).forEach(([name, list]) => t(name + ' (' + list.length + ' mondat)', () => list.forEach(([text, ...want]) => assert.deepStrictEqual(heard(text), want, text))));

t('Diktálás: ami nem hangzott el, az null, és pontosan egy kérdés szól róla, a megfelelő azonosítóval', () => {
  const r = ET.readSpeech('Nappali 5x4. Ablak a 2. falon, 120 széles.'), [m] = r.rooms, [o] = m.openings, miss = r.questions.map(q => [q.code, q.room, q.items, q.key, q.quote]);
  assert.deepStrictEqual(miss, [['hianyzik', m.id, [m.id], 'height', 'Nappali'], ...['height', 'sill', 'left'].map(k => ['hianyzik', m.id, [o.id], k, 'Ablak'])]);
  // téglalapnál egy kérdés szól a két szemközti falról
  const q = ET.readSpeech('Nappali 52 m x 4 m'); assert.deepStrictEqual(q.questions.find(x => x.key === 'len').items, [q.rooms[0].walls[0].id, q.rooms[0].walls[2].id]);
  // a sarok iránya: négy falnál csak jobbra lehet, ez egy kérdés; L alaknál falanként
  const turns = s => ET.readSpeech(s).questions.filter(x => x.key === 'turn').map(x => [x.items.length, x.options.map(v => v.value).join()]);
  assert.deepStrictEqual(turns('Nappali 1. fal 5 m, 2. fal 3 m, 3. fal 5 m, 4. fal 3 m.'), [[4, 'jobb']]);
  assert.deepStrictEqual(turns('Nappali falai: 5 méter, 3 méter, 2 méter, 1,5 méter, 3 méter, 4,5 méter'), Array(6).fill([1, 'jobb,bal']));
  assert.deepStrictEqual(ET.readSpeech('4x3').questions.map(x => x.key), ['name', 'height']);
  assert.deepStrictEqual(ET.readSpeech('Nappali').questions.map(x => x.key), ['walls', 'height']);
});

t('Diktálás: a határokon belül nem kérdez, azokon kívül igen', () => {
  const asks = s => ET.readSpeech(s).questions.some(q => q.code === 'hihetetlen');
  [['fal', v => 'Nappali ' + v + ' mm x 4 m', 100, 20000], ['belmagasság', v => 'Nappali 5x4 belmagasság ' + v + ' mm', 1800, 6000], ['nyílás', v => 'Nappali 9x9 ajtó az első falon ' + v + ' mm széles', 300, 6000]].forEach(([name, say, min, max]) =>
    assert.deepStrictEqual([min - 1, min, max, max + 1].map(v => asks(say(v))), [true, false, false, true], name));
});

t('Diktálás: bármilyen szósorrendnél minden hiányzó adathoz van kérdés, és az eredmény a tervbe téve nem változik', () => {
  const words = 'nappali|konyha|szoba|ajtó|ablak|átjáró|az első falon|a 2. falon|első fal|a bal saroktól|a jobb saroktól|80 centire|öt méter|öt|húsz|egy|2,70|4x3|szer|széles|magas|hosszú|belmagasság|parapet|jobbra|balra|.|,|és|középen|közepe|L alakú|falanként|bla|vagy|kb|5:20|egész|fél|120x150-es|következő szoba|m2|-|között|nem'.split('|');
  let seed = 7; const next = k => { seed = Math.imul(seed, 48271) >>> 0; return (seed >>> 8) % k; };
  for (let i = 0; i < 5000; i++) {
    const text = Array.from({ length: 1 + next(14) }, () => words[next(words.length)]).join(' '), r = ET.readSpeech(text), known = (o, keys) => keys.forEach(k => assert((o[k] !== null && o[k] !== '') || r.questions.some(q => q.key === k && q.items.includes(o.id)), k + ' – ' + text));
    r.rooms.forEach(m => { known(m, ['name', 'height']); m.walls.forEach(w => known(w, ['len', 'turn'])); m.openings.forEach(o => known(o, ['type', 'wall', 'left', 'width', 'height', 'sill'])); });
    r.questions.forEach(q => assert(q.quote && q.quote === text.slice(q.from, q.to), text));
    assert.deepStrictEqual(opened({ rooms: copy(r.rooms) }).home, copy({ rooms: r.rooms }), text);
  }
});

// A szöveg szerkesztése: at helyen del karakter helyett ins; a kurzor az új rész végén áll
const edit = (fixes, was, at, del, ins) => { const now = was.slice(0, at) + ins + was.slice(at + del); return [ET.shiftFixes(fixes, was, now, at + ins.length), now]; };
const fixOf = (said, key, value, n = 0) => ET.speechFix(said, said.questions.filter(q => q.key === key)[n], value);
const state = (text, fixes) => { const r = ET.applyFixes(ET.readSpeech(text), fixes); return [r.rooms.map(m => [m.name, m.height, ...m.walls.slice(0, 2).map(w => w.len)].join(' ')), r.answers.filter(Boolean).length, r.lost.length]; };

t('Javítás: a szöveg folytatása és más helyen írása után is megmarad; ha a szöveg mást mond, nem dobja el szó nélkül', () => {
  const A = 'Nappali öt öt szer négy', said = ET.readSpeech(A), was = copy(said), fixes = [fixOf(said, 'len', 5500), fixOf(said, 'height', 2700)];
  assert.deepStrictEqual(state(A, fixes), [['Nappali 2700 5500 4000'], 2, 0]); assert.deepStrictEqual(copy(said), was); // az értelmezés eredményét nem írja át
  let [f, x] = edit(fixes, A, A.length, 0, '. Konyha 4x3'); assert.deepStrictEqual(state(x, f), [['Nappali 2700 5500 4000', 'Konyha  4000 3000'], 2, 0]);
  [f, x] = edit(f, x, 0, 0, 'Háló 3x3. '); assert.deepStrictEqual(state(x, f), [['Háló  3000 3000', 'Nappali 2700 5500 4000', 'Konyha  4000 3000'], 2, 0]);
  [f, x] = edit(fixes, A, 0, 7, 'nappali'); assert.deepStrictEqual(state(x, f), [['Nappali 2700 5500 4000'], 2, 0]); // a telefon kijavítja a nagybetűt
  // elhangzott a hiányzó adat: ugyanaz → nincs mit jelezni; más → az új szöveg számít, a javítás a listában
  [f, x] = edit(fixes, A, A.length, 0, ', belmagasság 2,70'); assert.deepStrictEqual(state(x, f), [['Nappali 2700 5500 4000'], 1, 0]);
  [f, x] = edit(fixes, A, A.length, 0, ', belmagasság 2,80'); assert.deepStrictEqual(state(x, f), [['Nappali 2800 5500 4000'], 1, 1]);
  [f, x] = edit(f, x, x.length - 18, 18, ''); assert.deepStrictEqual(state(x, f), [['Nappali 2700 5500 4000'], 2, 0]); // visszaírva megint él
  [f, x] = edit(fixes, A, 8, 6, 'öt hat'); assert.deepStrictEqual(state(x, f), [['Nappali 2700  4000'], 1, 1]);
  assert.deepStrictEqual(state('', edit(fixes, A, 0, A.length, '')[0]), [[], 0, 2]);
});

t('Javítás: két egyforma szoba közül az elsőt törölve a javítása nem kerül át a másikra', () => {
  const A = 'Szoba 3x4. Szoba 3x4.', said = ET.readSpeech(A), first = [fixOf(said, 'height', 2700, 0)], second = [fixOf(said, 'height', 2600, 1)];
  assert.deepStrictEqual(state(A, second)[0], ['Szoba  3000 4000', 'Szoba 2600 3000 4000']);
  let [f, x] = edit(first, A, 0, 11, ''); assert.deepStrictEqual(state(x, f), [['Szoba  3000 4000'], 0, 1]);
  [f, x] = edit(second, A, 0, 11, ''); assert.deepStrictEqual(state(x, f), [['Szoba 2600 3000 4000'], 1, 0]);
});

t('Javítás: a nyílás falát, helyét és a szoba hiányzó méretét is kitölti, falanként csak a kérdezett falat', () => {
  let A = 'Nappali 5x4. Ajtó a szemközti falon, 90 széles. Ajtó a 2. falon', said = ET.readSpeech(A), r = ET.applyFixes(said, [fixOf(said, 'wall', 2), fixOf(said, 'left', 0, 1)]), [m] = r.rooms;
  assert.deepStrictEqual(m.openings.map(o => [m.walls.findIndex(w => w.id === o.wall), o.left]), [[2, null], [1, 0]]);
  A = 'Nappali. Ajtó 90 széles'; said = ET.readSpeech(A); r = ET.applyFixes(said, [fixOf(said, 'wall', 3), fixOf(said, 'walls', [5000, null])]); [m] = r.rooms;
  assert.deepStrictEqual([m.walls.map(w => w.len), m.openings[0].wall], [[5000, null, 5000, null], m.walls[3].id]);
  A = 'Nappali falai: 5 méter jobbra, 3 méter jobbra, 5 méter jobbra, öt öt jobbra'; said = ET.readSpeech(A);
  assert.deepStrictEqual(ET.applyFixes(said, [fixOf(said, 'len', 5050)]).rooms[0].walls.map(w => w.len), [5000, 3000, 5000, 5050]);
  assert.strictEqual(ET.readSpeech('Nappali L alakú').questions.find(q => q.key === 'walls').text, 'Az L alakú szobát falanként add meg: hossz, aztán jobbra vagy balra fordul.');
});

t('Javítás: bármilyen szerkesztés után minden javítás vagy érvényes, vagy a listában van, vagy a szöveg is azt mondja', () => {
  const words = 'nappali|konyha|szoba|ajtó|ablak|a szemközti falon|a 2. falon|80 centire|öt öt|5 20|4x3|52x4|90 széles|2,10 magas|belmagasság 2,70|parapet|jobbra|falanként|.|,|bla'.split('|');
  let seed = 11; const next = k => { seed = Math.imul(seed, 48271) >>> 0; return (seed >>> 8) % k; };
  const say = k => Array.from({ length: k }, () => words[next(words.length)]).join(' ');
  for (let i = 0; i < 1500; i++) {
    let text = say(3 + next(9)), said = ET.readSpeech(text), qs = said.questions.filter(q => q.key && (q.options.length || q.code === 'hianyzik') && !(q.key === 'walls' && said.rooms.find(r => r.id === q.room).walls.length));
    let fixes = qs.map(q => ET.speechFix(said, q, q.key === 'wall' ? 0 : q.key === 'walls' ? [4000, 3000] : q.options.length ? q.options[0].value : q.key === 'name' ? 'Név' : 1234));
    assert.strictEqual(ET.applyFixes(said, fixes).lost.length, 0, text);
    for (let k = 0; k < 3; k++) {
      const at = next(text.length + 1); [fixes, text] = edit(fixes, text, at, next(Math.min(20, text.length - at) + 1), next(2) ? ' ' + say(1 + next(3)) + ' ' : '');
      const r = ET.applyFixes(ET.readSpeech(text), fixes), live = r.answers.filter(Boolean); r.lost.forEach(f => assert(!live.includes(f)));
      fixes.forEach(f => assert(!f.place && r.lost.includes(f) || f.place && f.place.from < f.place.to && f.place.to <= text.length, text));
      assert.deepStrictEqual(opened({ rooms: copy(r.rooms) }).home, copy({ rooms: r.rooms }), text);
    }
  }
});

// ---- Nyílások ----
const hall = (ops, height = 2700) => ({ id: 'h', name: 'Szoba', height, walls: [4000, 3000, 4000, 3000].map((len, i) => ({ id: 'w' + (i + 1), len, turn: 'jobb' })), openings: ops.map((o, i) => ({ id: 'o' + (i + 1), type: 'ajto', wall: 'w1', left: null, width: null, height: null, ...o })) });
const issues = r => r.openings.map(o => ET.openingIssues(r, o).map(x => x.code + ': ' + x.text));

t('Nyílás: két nyílás nem lóghat egymásba, a falról sem lóghat le; ami egymás mellé ér, az jó', () => {
  assert.deepStrictEqual(issues(hall([{ left: 0, width: 900 }, { left: 900, width: 3100, type: 'ablak' }, { left: 0, width: 3000, wall: 'w2' }])), [[], [], []]);
  assert.deepStrictEqual(issues(hall([{ left: 800, width: 900 }, { left: 1600, width: 900 }, { left: 100, width: 710, type: 'ablak' }])), [['utkozik: 10 cm-rel belelóg egy másik ajtóba.', 'utkozik: 1 cm-rel belelóg egy ablakba.'], ['utkozik: 10 cm-rel belelóg egy másik ajtóba.'], ['utkozik: 1 cm-rel belelóg egy ajtóba.']]);
  assert.deepStrictEqual(issues(hall([{ left: 3200, width: 905 }, { left: 0, width: 4001, wall: 'w3' }, { left: null, width: 5000, wall: 'w2' }])), [['lelog: 10,5 cm-rel lelóg az 1. falról.'], ['lelog: 0,1 cm-rel lelóg a 3. falról.'], ['hianyos: hiányzik a helye.', 'lelog: 200 cm-rel szélesebb, mint a 2. fal.']]);
});

t('Nyílás: a hiányzó adatot megnevezi, nem találja ki; a hiányos nyílás a jót nem rontja el', () => {
  const r = hall([{}, { type: null, wall: null }, { left: 1000 }, { left: 800, width: 900 }, { wall: null, left: 100, width: 100 }, { wall: 'nincs', left: 9000, width: 900 }]), was = copy(r);
  assert.deepStrictEqual(issues(r), [['hianyos: hiányzik a helye és a szélessége.'], ['hianyos: hiányzik a fajtája, a fal, a helye és a szélessége.'], ['hianyos: hiányzik a szélessége.', 'utkozik: beleesik egy másik ajtóba.'], [], ['hianyos: hiányzik a fal.'], ['hianyos: hiányzik a fal.']]);
  assert.deepStrictEqual(r, was); r.walls[0].len = null; assert.deepStrictEqual(ET.openingIssues(r, r.openings[3]), []);
});

t('Nyílás: a belmagasság fölé nem érhet; ismeretlen belmagasságnál nem jelez', () => {
  const o = { left: 0, width: 900, height: 1500, type: 'ablak', sill: 1300 };
  assert.deepStrictEqual(issues(hall([o])), [['magas: 10 cm-rel a belmagasság fölé ér.']]); assert.deepStrictEqual(issues(hall([o], null)), [[]]); assert.deepStrictEqual(issues(hall([{ ...o, sill: 1200 }])), [[]]);
  assert.deepStrictEqual(issues(hall([{ ...o, sill: null, height: 2700 }])), [[]]); assert.deepStrictEqual(issues(hall([{ ...o, type: 'ajto' }])), [[]]); // ajtónál nincs parapet
});

t('Nyílás: szabad helyek a falon, a húzott nyílás a legközelebbi szabad helyre kerül', () => {
  const r = hall([{ left: 1000, width: 900 }, { left: 2500, width: 500 }, { left: 0, width: 600, wall: 'w2' }]), o = r.openings[1];
  assert.deepStrictEqual(ET.freeSpots(r, 'w1'), [{ from: 0, to: 1000 }, { from: 1900, to: 2500 }, { from: 3000, to: 4000 }]); assert.deepStrictEqual(ET.freeSpots(r, 'w1', 'o2'), [{ from: 0, to: 1000 }, { from: 1900, to: 4000 }]);
  for (const [to, want] of [[2700, 2700], [-300, 0], [9000, 3500], [1500, 1900], [700, 500], [1199, 500], [1201, 1900]]) assert.strictEqual(ET.slideOpening(r, o, to), want, String(to));
  assert.strictEqual(ET.slideOpening(r, { ...o, width: 2200 }, 0), null); assert.strictEqual(ET.slideOpening(r, { ...o, width: null }, 1200), 1000); assert.strictEqual(ET.slideOpening(r, { ...o, wall: null }, 0), null);
  // véletlen elhelyezéssel: a kapott hely mindig hibátlan, és nincs nála közelebbi
  let seed = 7; const next = n => (seed = seed * 48271 % 2147483647) % n;
  for (let i = 0; i < 300; i++) {
    const h = hall([0, 1, 2, 3].map(() => ({ left: next(400) * 10, width: 100 + next(120) * 10 }))), x = h.openings[0], to = next(5000) - 500, at = ET.slideOpening(h, x, to), ok = left => !ET.openingIssues(h, { ...x, left }).length;
    if (at !== null) assert(ok(at)); for (let l = 0; l <= 4000; l += 10) if (at === null || Math.abs(l - to) < Math.abs(at - to)) assert(!ok(l), JSON.stringify([h.openings, to, at, l]));
  }
});

t('Nyílás a rajzon: mind a négy falon a bal saroktól mér; az ajtólap a pánt oldalán, befelé vagy kifelé nyílik', () => {
  const at = (wall, o) => { const r = hall([{ wall, left: 500, width: 900, ...o }]), s = ET.roomShape(r); return ET.openingPlace(r, s.walls.find(w => w.id === wall), r.openings[0]); }, p = q => [q.x, q.y];
  assert.deepStrictEqual(['w1', 'w2', 'w3', 'w4'].map(w => { const x = at(w, {}); return [p(x.from), p(x.to)]; }), [[[500, 0], [1400, 0]], [[4000, 500], [4000, 1400]], [[3500, 3000], [2600, 3000]], [[0, 2500], [0, 1600]]]);
  const leaf = (w, hinge, swing) => { const l = at(w, { hinge, swing }).leaf; return [p(l.hinge), p(l.tip), p(l.end), l.cw]; };
  assert.deepStrictEqual(leaf('w1', 'bal', 'be'), [[500, 0], [500, 900], [1400, 0], false]); assert.deepStrictEqual(leaf('w1', 'jobb', 'be'), [[1400, 0], [1400, 900], [500, 0], true]);
  assert.deepStrictEqual(leaf('w1', 'bal', 'ki'), [[500, 0], [500, -900], [1400, 0], true]); assert.deepStrictEqual(leaf('w3', 'jobb', 'ki'), [[2600, 3000], [2600, 3900], [3500, 3000], false]);
  // az ív iránya a vektorszorzatból is ez
  for (const w of ['w1', 'w2', 'w3', 'w4']) for (const h of ['bal', 'jobb']) for (const s of ['be', 'ki']) { const l = at(w, { hinge: h, swing: s }).leaf, a = [l.tip.x - l.hinge.x, l.tip.y - l.hinge.y], b = [l.end.x - l.hinge.x, l.end.y - l.hinge.y]; assert.strictEqual(l.cw, a[0] * b[1] - a[1] * b[0] > 0, w + h + s); }
  assert.strictEqual(at('w1', { hinge: 'bal' }).leaf, null); assert.strictEqual(at('w1', { left: null }), null); assert.strictEqual(at('w1', { type: 'ablak', hinge: 'bal', swing: 'be' }).leaf, null);
  const over = at('w1', { left: 3900, hinge: 'bal', swing: 'be' }); assert.deepStrictEqual([over.bad, over.leaf, p(over.from), p(over.to)], [true, null, [3900, 0], [4250, 0]]);
});

t('Nyílás: a kifelé nyíló ajtó is befér a rajzra, és nem lóg a szomszéd szobára', () => {
  const a = hall([{ left: 500, width: 900, hinge: 'bal', swing: 'ki' }, { wall: 'w2', left: 0, width: 800, hinge: 'jobb', swing: 'ki' }]), b = hall([]), lay = ET.homeLayout([a, b]);
  assert.deepStrictEqual(ET.roomBox(a, lay.rooms[0].shape), { l: 0, t: -900, r: 4800, b: 3000 }); assert.deepStrictEqual([lay.rooms[0].x, lay.rooms[0].y], [0, 900]);
  const one = ET.homeLayout([a]); assert.deepStrictEqual([one.w, one.h], [4800, 3900]);
});

t('Ajtó nyitása mentéskor megmarad; a hibás érték ismeretlen lesz; régi tervbe nem kerül új mező', () => {
  const h = { rooms: [hall([{ hinge: 'bal', swing: 'ki' }, { hinge: 'fel', swing: 3 }, {}])] }, o = opened(copy(h)).home.rooms[0].openings;
  assert.deepStrictEqual([o[0].hinge, o[0].swing, o[1].hinge, o[1].swing, 'hinge' in o[2], 'swing' in o[2]], ['bal', 'ki', null, null, false, false]);
});

// ---- Szobák egymáshoz illesztése ----
const room_ = (id, name, walls, openings = []) => ({ id, name, height: 2700, level: 0, walls: walls.split(' ').map((x, i) => ({ id: id + (i + 1), len: parseInt(x, 10), turn: x.endsWith('b') ? 'bal' : 'jobb' })), openings: openings.map(([o, wall, left, width, more]) => ({ id: o, type: 'ajto', wall: id + wall, left, width, height: 2100, ...more })) });
const door = (id, a, b, thick) => ({ id, type: 'ajto', a, b, thick });
const corners = lay => Object.fromEntries(lay.rooms.map(r => [r.room.name, r.shape.corners.map(c => [c.x + r.x, c.y + r.y])]));
const codes = lay => lay.issues.map(e => e.code + '/' + e.level);
/* Négyszobás mintalakás, minden szobát más faltól kezdve mértek. Kézzel számolva, mm, y lefelé; az előszoba bal felső sarka a (0, 0):

     Előszoba 4000 × 1500, az 1. fala a felső:             (0, 0) (4000, 0) (4000, 1500) (0, 1500)
     Nappali, L alakú, az előszoba alatt, 12 cm-es fallal:  a felső fala y = 1500 + 120 = 1620
       a közös ajtó x = 2000–2900. Az előszobából az alsó (3.) falon balról mérve 4000 − 2900 = 1100.
       A nappaliból a felső falon 2500-ra van a bal saroktól, tehát a bal sarok x = 2000 − 2500 = −500.
       A felső fal 5000, jobb vége x = 4500; innen le 3000 (y = 4620), balra 2000 (x = 2500), le 1500 (y = 6120), balra 3000 (x = −500), fel 4500.
       Az 1. fala a jobb oldali (lefelé megy), ezért egy negyeddel van elforgatva; a felső fal a 6.
     Fürdő 2400 × 1800, az előszoba fölött, 10 cm-es fallal: az alsó fala y = −100, a felső y = −100 − 1800 = −1900
       a közös ajtó x = 1000–1750, az előszobából a felső falon 1000. A fürdőből az alsó falon 1150-re van, a bal sarka tehát
       x = 1750 + 1150 = 2900, a másik x = 2900 − 2400 = 500. Az 1. fala az alsó (balra megy): két negyed.
     Háló 3600 × 4200, a nappalitól jobbra, 25 cm-es fallal:  a bal fala x = 4500 + 250 = 4750, a jobb x = 4750 + 3600 = 8350
       a közös ajtó y = 2000–2900, a nappaliból a jobb falon 2000 − 1620 = 380. A hálóból a bal falon 1800-ra van, a bal sarka tehát
       y = 2900 + 1800 = 4700, a másik y = 4700 − 4200 = 500. Az 1. fala a bal oldali (felfelé megy): három negyed.

     A rajz bal felső pontja a legkisebb x és y: (−500, −1900), ezért a rajzon mindenhez 500 és 1900 adódik.
     Méret: 8350 + 500 = 8850 széles, 6120 + 1900 = 8020 magas. */
const FOUR = () => ({ rooms: [
  room_('e', 'Előszoba', '4000 1500 4000 1500', [['en', 3, 1100, 900], ['ef', 1, 1000, 750]]),
  room_('n', 'Nappali', '3000 2000b 1500 3000 4500 5000', [['ne', 6, 2500, 900], ['nh', 1, 380, 900]]),
  room_('f', 'Fürdő', '2400 1800 2400 1800', [['fe', 1, 1150, 750]]),
  room_('h', 'Háló', '4200 3600 4200 3600', [['hn', 1, 1800, 900]])
], links: [door('l1', 'en', 'ne', 120), door('l2', 'fe', 'ef', 100), door('l3', 'nh', 'hn', 250)] });
const FOUR_AT = { // a fenti számok, 500 és 1900 hozzáadva, az 1. fal elejétől
  Előszoba: [[500, 1900], [4500, 1900], [4500, 3400], [500, 3400]],
  Nappali: [[5000, 3520], [5000, 6520], [3000, 6520], [3000, 8020], [0, 8020], [0, 3520]],
  Fürdő: [[3400, 1800], [1000, 1800], [1000, 0], [3400, 0]],
  Háló: [[5250, 6600], [5250, 2400], [8850, 2400], [8850, 6600]]
};

t('Illesztés: a négyszobás mintalakás minden sarka a kézzel kiszámolt helyére kerül, bármelyik szobát bármelyik faltól kezdve mérték', () => {
  const home = FOUR(), was = copy(home), lay = ET.homeLayout(home.rooms, home.links);
  assert.deepStrictEqual(corners(lay), FOUR_AT); assert.deepStrictEqual([lay.w, lay.h, lay.rooms.map(r => [r.room.name, r.rot, r.group])], [8850, 8020, [['Előszoba', 0, 0], ['Nappali', 1, 0], ['Fürdő', 2, 0], ['Háló', 3, 0]]]);
  assert.deepStrictEqual(lay.issues, []); assert.deepStrictEqual(home, was); // nem tárol és nem módosít
  // az ajtók a két falsík között; előszoba–nappali: x 2000–2900, y 1500–1620, és így tovább
  assert.deepStrictEqual(lay.doors.map(d => [d.link, d.joined, d.thick, d.box]), [['l1', true, 120, { x: 2500, y: 3400, w: 900, h: 120 }], ['l2', true, 100, { x: 1500, y: 1800, w: 750, h: 100 }], ['l3', true, 250, { x: 5000, y: 3900, w: 250, h: 900 }]]);
  // a fal bal vége elforgatva is a szobából nézve bal: a szoba a fal irányától jobbra esik
  lay.rooms.forEach(r => r.shape.walls.forEach(w => assert.deepStrictEqual([-w.dir.y + 0, w.dir.x], [w.inside.x, w.inside.y])));
  // bármelyik faltól kezdve, bármilyen kötéssorrendben és oldallal ugyanez a lakás; az első szoba adja az állását, ezért az marad
  for (let k = 1; k < 48; k++) {
    const h = FOUR(); h.rooms.slice(1).forEach((r, i) => { const n = (k >> i) % r.walls.length; r.walls = r.walls.slice(n).concat(r.walls.slice(0, n)); });
    if (k % 2) h.links.reverse(); if (k % 3) h.links.forEach(l => { [l.a, l.b] = [l.b, l.a]; });
    const c = corners(ET.homeLayout(h.rooms, h.links)); for (const x in FOUR_AT) assert.deepStrictEqual(c[x].map(String).sort(), FOUR_AT[x].map(String).sort(), k + ' ' + x);
  }
});

t('Illesztés: a közös ajtó csak egyszer számít, mindkét szobából nézve megvan', () => {
  const home = FOUR(); assert.strictEqual(home.rooms.flatMap(r => r.openings).length, 6); home.rooms[2].openings.push({ id: 'fa', type: 'ablak', wall: 'f3', left: 500, width: 600, height: 600, sill: 1500 });
  assert.deepStrictEqual(ET.homeOpenings(home).map(o => [o.type, o.opening.id, o.twin && o.twin.opening.id]), [['ajto', 'en', 'ne'], ['ajto', 'ef', 'fe'], ['ajto', 'nh', 'hn'], ['ablak', 'fa', null]]);
  home.links.pop(); assert.strictEqual(ET.homeOpenings(home).filter(o => o.type === 'ajto').length, 4); assert.strictEqual(ET.homeOpenings({ rooms: [] }).length, 0);
});

/* Négy 4000 × 3000-es szoba 2 × 2-ben, 10 cm-es falakkal, mind a bal felső saroktól körbe mérve:
     A (0, 0)   B (4100, 0)
     C (0, 3100)   D (4100, 3100)
   Az ajtó mindenhol 1000-re van a bal saroktól, az átellenes oldalról 4000 − 1000 − 900 = 2100, illetve 3000 − 1000 − 900 = 1100. */
const RING = () => ({ rooms: [
  room_('a', 'A', '4000 3000 4000 3000', [['ab', 2, 1000, 900], ['ac', 3, 1000, 900]]), room_('b', 'B', '4000 3000 4000 3000', [['ba', 4, 1100, 900], ['bd', 3, 1000, 900]]),
  room_('c', 'C', '4000 3000 4000 3000', [['ca', 1, 2100, 900], ['cd', 2, 1000, 900]]), room_('d', 'D', '4000 3000 4000 3000', [['db', 1, 2100, 900], ['dc', 4, 1100, 900]])
], links: [door('l1', 'ab', 'ba', 100), door('l2', 'ac', 'ca', 100), door('l3', 'bd', 'db', 100), door('l4', 'cd', 'dc', 100)] });
const spots = lay => Object.fromEntries(lay.rooms.map(r => [r.room.name, [r.x, r.y]]));

t('Illesztés: a körbeért ajtók jó méreteknél összeérnek; hibásnál a korábban megadott kötés marad, és kiírja, melyik ajtónál mennyi az eltérés', () => {
  let h = RING(), lay = ET.homeLayout(h.rooms, h.links); const good = { A: [0, 0], B: [4100, 0], C: [0, 3100], D: [4100, 3100] };
  assert.deepStrictEqual([spots(lay), lay.issues, lay.doors.map(d => d.joined)], [good, [], [true, true, true, true]]);
  // a D-ben 12 cm-rel arrébb mérték a C felőli ajtót: a D a B-hez igazodik, a C–D ajtó két oldala a fal mentén 12 cm-rel elcsúszik
  h.rooms[3].openings[1].left += 120; lay = ET.homeLayout(h.rooms, h.links);
  assert.deepStrictEqual([spots(lay), lay.doors.map(d => d.joined)], [good, [true, true, true, false]]);
  let [e] = lay.issues; assert.deepStrictEqual([lay.issues.length, e.code, e.level, e.link, e.rooms, e.along, e.across], [1, 'hurok', 'error', 'l4', ['c', 'd'], 120, 0]);
  assert.strictEqual(e.title, 'Ajtó, C – D'); assert(e.text.includes('a fal mentén 12 cm az eltérés'), e.text);
  // ha a C–D ajtót adták meg előbb, az marad, és a B–D ajtónál jelez ugyanennyit
  h.links = [h.links[3], h.links[0], h.links[1], h.links[2]]; lay = ET.homeLayout(h.rooms, h.links);
  assert.deepStrictEqual([spots(lay).D, lay.issues.map(x => [x.link, x.along, x.across]).flat()], [[4100, 3220], ['l3', 0, 120]]);
  // vastagabb fal: 5 cm a falra merőlegesen
  h = RING(); h.links[3].thick = 150; assert.deepStrictEqual(ET.homeLayout(h.rooms, h.links).issues.map(x => [x.along, x.across]), [[0, 50]]);
  // a kör rossz falon jön vissza
  h = RING(); h.rooms[3].openings[1].wall = 'd3'; [e] = ET.homeLayout(h.rooms, h.links).issues; assert(e.text.includes('nem egymással szemben áll'), e.text);
});

t('Illesztés: hiányzó falvastagságot nem talál ki; amíg nincs meg, a hurok és az átfedés csak figyelmeztetés', () => {
  const h = RING(); h.links[1].thick = null; const lay = ET.homeLayout(h.rooms, h.links); assert.deepStrictEqual(spots(lay).C, [0, 3000]);
  assert.deepStrictEqual(codes(lay), ['vastagsag/warn', 'hurok/warn']); assert(lay.issues[1].text.includes('Hiányzik még egy falvastagság')); assert.strictEqual(lay.doors[1].thick, null); assert.strictEqual(lay.doors[1].box.h, 0);
});

t('Illesztés: az egymásba lógó szobákat jelzi, a méretével együtt; ami csak összeér, az jó', () => {
  // A 4000 × 3000 a (0, 0)-ban. B jobbra, x = 4100-tól, 5000 magas: y 0–5000. C lent, y = 3100-tól, 5000 széles: x 0–5000.
  // Közös részük: x 4100–5000 = 90 cm, y 3100–5000 = 190 cm.
  const mk = c => ({ rooms: [room_('a', 'A', '4000 3000 4000 3000', [['ab', 2, 1000, 900], ['ac', 3, 1000, 900]]), room_('b', 'B', '4000 5000 4000 5000', [['ba', 4, 3100, 900]]), room_('c', 'C', c + ' 4000 ' + c + ' 4000', [['ca', 1, 2100, 900]])], links: [door('l1', 'ab', 'ba', 100), door('l2', 'ac', 'ca', 100)] });
  let h = mk(5000), lay = ET.homeLayout(h.rooms, h.links), [e] = lay.issues; assert.deepStrictEqual(spots(lay), { A: [0, 0], B: [4100, 0], C: [0, 3100] });
  assert.deepStrictEqual([lay.issues.length, e.code, e.level, e.rooms, e.box], [1, 'atfed', 'error', ['b', 'c'], { x: 4100, y: 3100, w: 900, h: 1900 }]); assert(e.text.includes('90 cm-rel, 190 cm hosszan'), e.text); assert.strictEqual(e.title, 'B – C');
  h = mk(4100); assert.deepStrictEqual(ET.homeLayout(h.rooms, h.links).issues, []); h = mk(4101); assert.deepStrictEqual(codes(ET.homeLayout(h.rooms, h.links)), ['atfed/error']);
  // az L alak beugrójában (x > 3000, y > 3000) lévő szoba nem átfedés, bár a befoglaló téglalapok fedik egymást:
  // az ajtó y = 3100–3800, a K bal fala ettől 600-zal lejjebb kezdődik (y = 4400) és 1300 hosszú, tehát a teteje y = 3100
  h = { rooms: [room_('l', 'L', '5000 3000 2000b 1500 3000 4500', [['lk', 4, 100, 700]]), room_('k', 'K', '1800 1300 1800 1300', [['kl', 4, 600, 700]])], links: [door('l1', 'lk', 'kl', 100)] };
  assert.deepStrictEqual(codes(ET.homeLayout(h.rooms, h.links)), []);
});

t('Illesztés közös ajtó nélkül: két fal bal vagy jobb vége egy vonalban, eltolással, a kiválasztott szobából nézve', () => {
  // Az A alsó (3.) falára nézve a bal kéz felőli sarok a (4000, 3000). A B 2000 széles, a felső (1.) fala kerül elé, 10 cm-re: y = 3100.
  const at = (end, shift) => { const h = { rooms: [room_('a', 'A', '4000 3000 4000 3000'), room_('b', 'B', '2000 1000 2000 1000')], links: [{ id: 'l', type: 'fal', a: 'a3', b: 'b1', end, shift, thick: 100 }] }, lay = ET.homeLayout(h.rooms, h.links); assert.deepStrictEqual(lay.issues, []); const b = lay.rooms[1], a = lay.rooms[0]; return [b.x - a.x, b.y - a.y, b.rot]; };
  assert.deepStrictEqual(at('bal', 0), [2000, 3100, 0]);     // x 2000–4000: a bal végük közös
  assert.deepStrictEqual(at('jobb', 0), [0, 3100, 0]);       // x 0–2000: a jobb végük közös
  assert.deepStrictEqual(at('bal', 300), [1700, 3100, 0]);   // jobbra tolva: innen nézve jobbra a kisebb x van
  assert.deepStrictEqual(at('jobb', -500), [500, 3100, 0]);  // balra tolva
});

t('Illesztés: amihez hiányzik adat, azt megnevezi, és nem illeszti; az össze nem kötött szobák külön, átfedés nélkül állnak', () => {
  const h = FOUR(); h.rooms[1].openings[0].left = null; h.rooms[3].walls[1].len = null; h.rooms.push(room_('k', 'Kamra', '1000 1000 1000 1000')); const lay = ET.homeLayout(h.rooms, h.links);
  assert.deepStrictEqual(codes(lay), ['hianyos/warn', 'hianyos/warn']); assert(lay.issues[0].text.includes('Nappali: milyen messze van a bal saroktól')); assert(lay.issues[1].text.includes('Háló: a szoba méretei'));
  assert.deepStrictEqual(lay.rooms.map(r => [r.room.name, r.group]), [['Előszoba', 0], ['Nappali', 1], ['Fürdő', 0], ['Kamra', 2]]);
  const box = lay.rooms.map(r => { const c = r.shape.corners, xs = c.map(p => p.x + r.x), ys = c.map(p => p.y + r.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  box.forEach((a, i) => { assert(a[0] >= 0 && a[1] >= 0 && a[2] <= lay.w && a[3] <= lay.h); box.slice(i + 1).forEach(b => assert(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1])); });
});

t('Kötés: két külön felvett ajtó összepárosítható; a hiányzó adat átkerül, az eltérő szélesség kérdés marad', () => {
  const h = FOUR(); delete h.links; const [e, n] = h.rooms, en = e.openings[0], ne = n.openings[0]; ne.width = 850; ne.height = null; en.hinge = 'bal'; en.swing = 'ki';
  const l = ET.linkDoors(h, 'en', 'ne'); assert.deepStrictEqual([l.type, l.a, l.b, l.thick, ne.height, ne.hinge, ne.swing], ['ajto', 'en', 'ne', null, 2100, 'jobb', 'be']);
  assert.deepStrictEqual(ET.twinDiffs(en, ne), [{ key: 'width', here: 900, there: 850 }]);
  let lay = ET.homeLayout(h.rooms, h.links); assert.deepStrictEqual(codes(lay), ['elter/warn', 'vastagsag/warn']); assert(lay.issues[0].text.includes('90 cm és 85 cm'));
  assert.strictEqual(ET.setShared(h, 'ne', 'width', 850), true); assert.deepStrictEqual([en.width, ne.width, ET.twinDiffs(en, ne)], [850, 850, []]); assert.strictEqual(ET.setShared(h, 'ne', 'width', 850), false);
  ET.setShared(h, 'ne', 'swing', 'ki'); assert.strictEqual(en.swing, 'be'); assert.strictEqual(ET.twinOf(h, 'ne').room, e); assert.strictEqual(ET.twinOf(h, 'nh'), null);
  // új párral a régi kötés megszűnik, az ajtó egyszerre csak egy helyre vezet
  ET.linkDoors(h, 'en', 'fe'); assert.deepStrictEqual(h.links.map(x => [x.a, x.b]), [['en', 'fe']]);
  assert.strictEqual(ET.linkDoors(h, 'en', 'ef'), null); // ugyanaz a szoba
});

t('Kötés: ha a túloldalon még nincs felvéve, elég a fal; a helyét onnan mérve kérdezi', () => {
  const h = FOUR(); delete h.links; h.rooms[3].openings = []; const l = ET.linkToWall(h, 'nh', 'h1'), [o] = h.rooms[3].openings;
  assert.deepStrictEqual({ ...o, id: 0 }, { id: 0, type: 'ajto', wall: 'h1', left: null, width: 900, height: 2100 }); assert.strictEqual(l.b, o.id);
  assert.deepStrictEqual(codes(ET.homeLayout(h.rooms, h.links)), ['vastagsag/warn', 'hianyos/warn']); o.left = 1800; l.thick = 250;
  h.links.push(door('l1', 'en', 'ne', 120), door('l2', 'fe', 'ef', 100)); assert.deepStrictEqual(corners(ET.homeLayout(h.rooms, h.links)), FOUR_AT);
});

t('Kötés: törlés és másolás után nem marad érvénytelen hivatkozás; a jó kötés mentéskor változatlan', () => {
  const h = FOUR(); h.thick = 250; h.links.push({ id: 'l4', type: 'fal', a: 'f2', b: 'h2', end: 'bal', shift: -200, thick: null }); assert.strictEqual(JSON.stringify(opened(copy(h)).home), JSON.stringify(h));
  const left = fn => { const x = FOUR(); x.links.push({ id: 'l4', type: 'fal', a: 'f2', b: 'h2', end: 'bal', shift: 0, thick: null }); fn(x); ET.fixLinks(x); return x.links.map(l => l.id).join(' '); };
  assert.strictEqual(left(x => { x.rooms.splice(3, 1); }), 'l1 l2'); assert.strictEqual(left(x => { x.rooms[0].openings.shift(); }), 'l2 l3 l4'); assert.strictEqual(left(x => { x.rooms[2].walls.splice(1, 1); }), 'l1 l2 l3');
  assert.strictEqual(left(x => { x.rooms[0].openings[0].type = 'ablak'; }), 'l2 l3 l4'); assert.strictEqual(left(x => { x.rooms.push(ET.copyRoom(x.rooms[0])); }), 'l1 l2 l3 l4');
  const c = ET.copyRoom(h.rooms[0]); h.rooms.push(c); c.openings.forEach(o => assert.strictEqual(ET.twinOf(h, o.id), null));
  // hibás fájl
  const bad = FOUR(); bad.thick = 'x'; bad.links = [null, 5, {}, door('l1', 'en', 'nincs', 1), door('l1', 'en', 'ef', 1), door('l1', 'en', 'ne', '120'), door('l1', 'en', 'fe', 1), door('l1', 'nh', 'hn', -4), { type: 'fal', a: 'e1', b: 'f1', end: 'x' }];
  const got = opened(bad).home; assert(!('thick' in got)); assert.deepStrictEqual(got.links.map(l => [l.type, l.a, l.b, l.thick, l.shift, l.end]), [['ajto', 'en', 'ne', 120, undefined, undefined], ['ajto', 'nh', 'hn', null, undefined, undefined], ['fal', 'e1', 'f1', null, null, null]]);
  assert.strictEqual(new Set(got.links.map(l => l.id)).size, 3); assert.deepStrictEqual(codes(ET.homeLayout(got.rooms, got.links)), ['vastagsag/warn', 'vastagsag/warn', 'hianyos/warn']);
  assert(!('links' in opened({ rooms: [], links: 'x' }).home));
});

t('Kötés: a legutóbb megadott falvastagságot ajánlja elöl, mindegyiket egyszer', () => {
  const h = FOUR(); assert.deepStrictEqual(ET.knownThick(h), [250, 100, 120]); h.thick = 120; assert.deepStrictEqual(ET.knownThick(h), [120, 250, 100]); assert.deepStrictEqual(ET.knownThick({ rooms: [] }), []);
});

t('Közös ajtó húzása: csak olyan helyre kerül, ahol mindkét szobában elfér', () => {
  const h = FOUR(), [e, n] = h.rooms, o = e.openings[0], t = ET.twinOf(h, 'en'); // előszoba 1100, nappali 2500; a kettő összege mindig 3600
  assert.strictEqual(ET.slideOpening(e, o, 1500, t), 1500); assert.strictEqual(ET.slideOpening(e, o, 9000, t), 3100); assert.strictEqual(ET.slideOpening(e, o, 0, t), 0);
  n.openings.push({ id: 'na', type: 'ablak', wall: 'n6', left: 0, width: 1500 }); assert.strictEqual(ET.slideOpening(e, o, 9000, t), 2100); assert.strictEqual(ET.slideOpening(e, o, 9000), 3100);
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
  ['js/home-data.js', 'js/home.js', 'js/home-draw.js', 'js/home-pipe.js', 'js/home-speech.js', 'js/home-ui.js', 'js/home3d.js', 'js/home3d-edit.js'].forEach(f => assert(list.includes(f), f)); list.forEach(f => assert(sw.includes("'" + f + "'"), f));
});

// ---- 3D nézet: a modell és a felületei képernyő nélkül ----
// A négyszobás mintalakás nyitott ajtókkal, ablakokkal; a számok a FOUR rajzából (500 és 1900 hozzáadva)
const FOUR3 = () => {
  const h = FOUR(), o = (r, i, more) => Object.assign(h.rooms[r].openings[i], more), win = (id, wall, left, width, height, sill) => ({ id, type: 'ablak', wall, left, width, height, sill });
  o(0, 0, { hinge: 'bal', swing: 'be' }); o(1, 0, { hinge: 'jobb', swing: 'ki' }); o(0, 1, { hinge: 'jobb', swing: 'ki' }); o(2, 0, { hinge: 'bal', swing: 'be' }); o(1, 1, { hinge: 'bal', swing: 'be' }); o(3, 0, { hinge: 'jobb', swing: 'ki' });
  h.rooms[2].openings.push(win('fa', 'f3', 900, 600, 600, 1500)); h.rooms[3].openings.push(win('ha', 'h3', 1200, 1500, 1500, 900)); return h;
};
const three = (h, only) => ET.home3d(h.rooms, h.links, only), span = b => [b.x0, b.x1, b.y0, b.y1, b.z0, b.z1];

t('3D: a falak, ajtók és ablakok az alaprajz szerinti helyen állnak, szemöldökkel és parapettel', () => {
  const h = FOUR3(), was = copy(h), m = three(h), at = Object.fromEntries(m.openings.map(o => [o.id, span(o.box)])); assert.deepStrictEqual(m.issues, []); assert.deepStrictEqual(h, was);
  // a fürdő ablaka a felső falán: a 3. fal a bal felső saroktól megy jobbra, x = 1000 + 900; a hálóé a jobb falán, y = 2400 + 1200. Kifelé a jelképes 120
  assert.deepStrictEqual(at, { en: [2500, 3400, 3400, 3520, 0, 2100], fe: [1500, 2250, 1800, 1900, 0, 2100], nh: [5000, 5250, 3900, 4800, 0, 2100], fa: [1900, 2500, -120, 0, 1500, 2100], ha: [8850, 8970, 3600, 5100, 900, 2400] });
  // az alaprajzzal egyezik: minden szoba belseje üres, padlóval; minden fal a belső síkjától kifelé tömör, kivéve a nyílásokat
  ET.homeLayout(h.rooms, h.links).rooms.forEach(r => {
    const c = ET.roomCore(r.shape), x = r.x + c.x + c.w / 2, y = r.y + c.y + c.h / 2; assert.deepStrictEqual([m.at(x, y, -10), m.at(x, y, 10), m.at(x, y, 2690)], ['padlo', null, null]);
    r.shape.walls.forEach(w => { for (let u = 5; u < w.len; u += 50) for (const z of [5, 600, 1000, 1600, 2050, 2150, 2450, 2695]) {
      const px = r.x + w.from.x + w.dir.x * u, py = r.y + w.from.y + w.dir.y * u, hole = r.room.openings.some(o => o.wall === w.id && u > o.left && u < o.left + o.width && z > (o.sill || 0) && z < (o.sill || 0) + o.height);
      assert.strictEqual(m.at(px - w.inside.x * 2, py - w.inside.y * 2, z), hole ? null : 'fal', [r.room.name, w.id, u, z].join(' ')); assert.strictEqual(m.at(px + w.inside.x * 2, py + w.inside.y * 2, z), null);
    } });
  });
  assert.strictEqual(m.at(5000, 5000, 2701), null); assert.deepStrictEqual([m.box.z1, m.rooms.map(r => r.name)], [2700, ['Előszoba', 'Nappali', 'Fürdő', 'Háló']]);
});

t('3D: a közös ajtó egyszer van, a lapja a pántnál, a nyitás szobájában; a közös fal tömör és hézagmentes', () => {
  const m = three(FOUR3()), kinds = k => m.parts.filter(p => p.kind === k).map(p => p.id); assert.deepStrictEqual(m.openings.map(o => [o.id, o.twin]), [['en', 'ne'], ['fe', 'ef'], ['nh', 'hn'], ['fa', null], ['ha', null]]);
  assert.deepStrictEqual(kinds('lap'), ['en', 'fe', 'nh']); assert.deepStrictEqual(kinds('uveg'), ['fa', 'ha']);
  // az előszoba 3. fala jobbról balra megy: a bal pánt x = 4500 − 1100 = 3400, a lap felfelé (y csökken) 900
  assert.deepStrictEqual(m.openings.map(o => o.leaf), [{ hinge: { x: 3400, y: 3400 }, tip: { x: 3400, y: 2500 }, room: 'e' }, { hinge: { x: 2250, y: 1800 }, tip: { x: 2250, y: 1050 }, room: 'f' }, { hinge: { x: 5000, y: 3900 }, tip: { x: 4100, y: 3900 }, room: 'n' }, null, null]);
  m.openings.slice(0, 3).forEach(o => { const p = m.parts.find(q => q.kind === 'lap' && q.id === o.id), x = [o.leaf.hinge.x, o.leaf.tip.x].sort((a, b) => a - b), y = [o.leaf.hinge.y, o.leaf.tip.y].sort((a, b) => a - b); assert(p.x0 >= x[0] - 40 && p.x1 <= x[1] + 40 && p.y0 >= y[0] - 40 && p.y1 <= y[1] + 40 && p.z1 <= 2100, JSON.stringify(p)); });
  // nappali–háló fal 25 cm, előszoba–nappali 12 cm, a két fal eltérő vastagsága közti rés is tömör
  for (const z of [3, 1000, 2099, 2101, 2699]) {
    for (let y = 3525; y < 6520; y += 45) for (let x = 5005; x < 5250; x += 15) assert.strictEqual(m.at(x, y, z), y > 3900 && y < 4800 && z < 2100 ? null : 'fal', [x, y, z].join(' '));
    for (let x = 505; x < 4500; x += 45) for (let y = 3405; y < 3520; y += 15) assert.strictEqual(m.at(x, y, z), x > 2500 && x < 3400 && z < 2100 ? null : 'fal', [x, y, z].join(' '));
    for (let x = 5001; x < 5250; x += 4) assert.strictEqual(m.at(x, 3450, z), 'fal', 'rés: ' + x);
  }
  // az első szobából nézve kifelé nyíló, nem közös ajtó lapja a fal túloldalán van
  const r = room_('a', 'A', '4000 3000 4000 3000', [['o', 1, 1000, 900, { hinge: 'jobb', swing: 'ki' }]]), one = ET.home3d([r], []).openings[0].leaf; assert.deepStrictEqual([one.hinge.x, one.hinge.y - one.tip.y, one.room], [1900, 780 + 120, null]);
});

t('3D: a hiányzó adat jelzés, a rajz ideiglenes, megkülönböztetett mérettel elkészül', () => {
  const h = FOUR3(), D = ET.HOME3D_DRAW; h.rooms[3].height = null; h.rooms[3].openings[1].height = null; h.rooms[2].openings[1].sill = null; h.rooms[0].openings[0].hinge = h.rooms[1].openings[0].hinge = null; const was = copy(h), m = three(h), by = Object.fromEntries(m.openings.map(o => [o.id, o]));
  assert.deepStrictEqual(h, was); assert.deepStrictEqual(m.issues.map(e => [e.level, e.title, e.text]), [['warn', 'Háló', 'hiányzik a belmagassága. A falai addig csíkosak, 2,40 m ideiglenes magassággal.'], ['warn', 'Előszoba, ajtó a 3. falon', 'hiányzik a nyitásiránya.'], ['warn', 'Fürdő, ablak a 3. falon', 'hiányzik a parapetmagassága.'], ['warn', 'Háló, ablak a 3. falon', 'hiányzik a magassága.']]);
  assert.deepStrictEqual(m.rooms.map(r => [r.name, r.height, r.temp]), [['Előszoba', 2700, false], ['Nappali', 2700, false], ['Fürdő', 2700, false], ['Háló', D.height, true]]);
  assert.strictEqual(m.at(8900, 3000, D.height - 5), 'fal'); assert.strictEqual(m.at(8900, 3000, D.height + 5), null); assert.strictEqual(m.at(5100, 6000, 2695), 'fal', 'a közös fal a nappali ismert magasságáig ér');
  assert(m.grid.cells.some(c => c.temp) && m.grid.cells.some(c => c.wall && !c.temp)); assert(by.ha.temp && by.fa.temp && by.en.temp && !by.fe.temp); assert.strictEqual(by.en.leaf, null); assert(m.parts.filter(p => p.id === 'ha').every(p => p.temp)); assert(m.parts.filter(p => p.id === 'fe').every(p => !p.temp));
  // magas ajtó fölé is kerül fal
  const r = room_('a', 'A', '4000 3000 4000 3000', [['o', 1, 1000, 900]]); r.height = null; r.openings[0].height = 2600; assert.strictEqual(ET.home3d([r], []).at(1300, -60, 2650), 'fal');
  // hiányzó falvastagság: vékony lap a közös vonalon, az ajtó egyszer
  const k = FOUR3(); k.links[2].thick = null; const n = three(k), b = n.openings.find(o => o.id === 'nh').box; assert.strictEqual(b.x1 - b.x0, D.thin); assert.strictEqual(n.at((b.x0 + b.x1) / 2, 6000, 1000), 'fal'); assert(n.issues.some(e => e.what === 'link' && e.link === 'l3' && e.text.includes('hiányzik a falvastagság')));
});

t('3D: hibás vagy félig felvett szoba nem akasztja meg, és kiírja, mi nem látszik', () => {
  assert.deepStrictEqual(span(ET.home3d([], []).box).slice(0, 4), [0, 0, 0, 0]); const C = Object.fromEntries('wall cap floor slab temp frame leaf metal glass'.split(' ').map(k => [k, [1, 1, 1]])); ET.home3dMesh(ET.home3d([ET.newRoom({ name: 'Üres' })], []), C); assert.strictEqual(ET.home3d([ET.newRoom({ name: 'Üres' })], []).issues[0].what, 'shape');
  const open = room_('a', 'Nyitott', '4000 3000 3900 3000', [['o', 1, 1000, 900]]), m = ET.home3d([open], []); assert.strictEqual(m.rooms[0].closed, false); assert(m.issues[0].text.includes('nem zárnak össze')); assert.strictEqual(m.openings.length, 1); ET.home3dMesh(m, C);
  const bad = room_('b', 'B', '4000 3000 4000 3000', [['o', 1, 3500, 900], ['p', 2, 100, 900], ['q', 2, 500, 900], ['r', 3, null, 900], ['s', 4, 100, 900]]); bad.openings[4].height = 2900; const x = ET.home3d([bad], []);
  assert.deepStrictEqual(x.openings.map(o => [o.id, o.box.z1]), [['s', 2700]]); assert.deepStrictEqual(x.issues.filter(e => e.what === 'place').map(e => e.opening), ['o', 'p', 'q', 'r']); assert(x.issues.some(e => e.what === 'high' && e.opening === 's')); ET.home3dMesh(x, C);
  // a körbeért ajtók 12 cm eltérésénél is egy ajtó van
  const ring = RING(); ring.rooms[3].openings[1].left += 120; assert.strictEqual(three(ring).openings.length, 4);
});

t('3D: egy szoba külön is, a saját falaival és nyílásaival, ugyanott', () => {
  const m = three(FOUR3(), 'n'); assert.deepStrictEqual(m.rooms.map(r => r.name), ['Nappali']); assert.deepStrictEqual(m.openings.map(o => [o.id, ...span(o.box)]), [['ne', 2500, 3400, 3400, 3520, 0, 2100], ['nh', 5000, 5250, 3900, 4800, 0, 2100]]);
  assert.strictEqual(m.at(5100, 6000, 1000), 'fal'); assert.strictEqual(m.at(7000, 4000, -10), null, 'a háló padlója nincs ott'); assert.deepStrictEqual(span(m.box), [-120, 5250, 3400, 8140, -150, 2700]);
});

t('3D: a néző felőli fal áttetsző, a túlsó tömör, felülről mind tömör', () => {
  const a = (key, x, y, flat) => ET.home3dAlpha(key, { x, y }, flat); // bitek: 1 x+, 2 y+, 4 x−, 8 y− felé van szoba
  assert(a('8', 0, -1, .7) < .2, 'alsó külső fal alulról nézve'); assert.strictEqual(a('2', 0, -1, .7), 1, 'felső külső fal'); assert(a('10', 0, -1, .7) < .2 && a('10', 0, 1, .7) < .2, 'két szoba közt mindkét irányból'); assert.strictEqual(a('5', 0, -1, .7), 1, 'éléről nézve');
  assert.strictEqual(a('8', 0, -1, 0), 1); assert.strictEqual(a('1&8', 0, -1, .7), 1, 'a sarok a tömör falé'); assert(a('8&8', 0, -1, .7) < .2);
});

t('3D: a felületek zártak, egyik sincs kétszer, és a számok végesek', () => {
  const C = Object.fromEntries('wall cap floor slab temp frame leaf metal glass'.split(' ').map((k, i) => [k, [i, i, i]])), S = ET.HOME3D_STRIDE, h = FOUR3(); h.rooms[3].height = 3000; const g = three(h), M = ET.home3dMesh({ ...g, parts: [] }, C), seen = new Set(), edges = {};
  Object.entries(M.faces).forEach(([k, l]) => { assert.strictEqual(l.length % (S * 3), 0, k); assert(l.every(Number.isFinite)); if (k.includes('|')) return;
    for (let i = 0; i < l.length; i += S * 3) {
      const P = [0, 1, 2].map(j => l.slice(i + j * S, i + j * S + 3).join()), id = P.slice().sort().join(';') + '/' + l.slice(i + 3, i + 6).join(); assert(!seen.has(id), 'kétszer: ' + id); seen.add(id);
      P.forEach((p, j) => { const q = P[(j + 1) % 3]; edges[p + '>' + q] = (edges[p + '>' + q] || 0) + 1; });
    } });
  // zárt test: minden élhez tartozik egy ellenkező irányú; így nem lehet hézag vagy kifordult lap
  Object.keys(edges).forEach(e => { const [a, b] = e.split('>'); assert.strictEqual(edges[e], edges[b + '>' + a], e); });
  assert(M.shade.length && M.shade.every(Number.isFinite)); assert.strictEqual(M.shade.length % (S * 3), 0); assert(ET.home3dMesh(g, C).glass.length > 0);
});

// ---- Kézi berajzolás ----
const D = (id, x, y, w, h, more = {}) => ({ id, name: id, height: 2700, level: 0, walls: [w, h, w, h].map((len, i) => ({ id: id + (i + 1), len, turn: 'jobb' })), openings: [], ...(x === null ? {} : { at: { x, y, rot: 0 } }), ...more });
const OP = (id, wall, left, width, type = 'ajto') => ({ id, type, wall, left, width, height: 2100 });
const placeOf = h => Object.fromEntries(ET.homeLayout(h.rooms, h.links).rooms.map(o => [o.room.id, [o.x, o.y, o.rot]])), atOf = h => Object.fromEntries(h.rooms.map(q => [q.id, q.at && [q.at.x, q.at.y, q.at.rot]]));

t('Kézzel rajzolt hely: megmarad, a hibás eltűnik, a régi lakás helye ugyanaz, a másolat nem kerül az eredetire', () => {
  const h = { rooms: [D('a', -700, 1450, 4000, 3000)], sizes: { ajto: { width: 900, height: 2100 }, ablak: { width: 1200, height: null, sill: 900 } }, links: [] }; assert.deepStrictEqual(opened(h).home, h);
  [null, 5, {}, { x: 1, y: 'x', rot: 0 }, { x: 1, y: 2, rot: 4 }, { x: 1, y: 2 }].forEach(at => assert(!('at' in opened({ rooms: [{ ...D('a', 0, 0, 4000, 3000), at }] }).home.rooms[0]), JSON.stringify(at)));
  assert.deepStrictEqual(opened({ rooms: [], sizes: { ajto: { width: 'x' }, valami: { width: 1 }, atjaro: { width: 800 } } }).home.sizes, { atjaro: { width: 800, height: null } }); assert(!('sizes' in opened({ rooms: [], sizes: 5 }).home));
  assert(!('at' in ET.copyRoom(h.rooms[0]))); const old = FOUR(), was = placeOf(old); ET.settleHome(old); assert.deepStrictEqual(old, FOUR()); ET.pinHome(old); assert.deepStrictEqual(placeOf(old), was, 'rögzítéskor semmi nem mozdul'); assert.deepStrictEqual(codes(ET.homeLayout(old.rooms, old.links)), []);
});

t('Elrendezés kézzel rajzolt helyekkel: ott maradnak, a többi melléjük kerül, a kötés erősebb', () => {
  const h = { rooms: [D('a', -1000, -500, 4000, 3000), D('b', 3120, 200, 2000, 2000), D('c', null, null, 1000, 1000), D('d', null, null, 1500, 1000)] }; let p = placeOf(h); assert.deepStrictEqual([p.a, p.b], [[-1000, -500, 0], [3120, 200, 0]]);
  const lay = ET.homeLayout(h.rooms); assert.strictEqual(new Set(lay.rooms.map(o => o.group)).size, 3); assert(p.c[1] >= 2500 + ET.ROOM_GAP && p.d[1] >= 2500 + ET.ROOM_GAP, JSON.stringify(p)); assert.deepStrictEqual(lay.issues, []);
  // b kötése: a jobb falához, a felső végük egy vonalban
  h.links = [{ id: 'l', type: 'fal', a: 'a2', b: 'b4', end: 'bal', shift: 0, thick: 100 }]; assert.deepStrictEqual(placeOf(h).b, [3100, -500, 0]); const L = ET.homeLayout(h.rooms, h.links, 'b').rooms.map(o => [o.x, o.y]); assert.deepStrictEqual(L.slice(0, 2), [[-980, 200], [3120, 200]], 'a megnevezett szoba marad');
  ET.settleHome(h); assert.deepStrictEqual(atOf(h), { a: [-1000, -500, 0], b: [3100, -500, 0], c: undefined, d: undefined }); h.links = []; assert.deepStrictEqual(placeOf(h).b, [3100, -500, 0], 'bontás után is ott marad');
  // elforgatott szoba: a b felső fala kerül az a jobb falához
  h.links = [{ id: 'l', type: 'fal', a: 'a2', b: 'b1', end: 'bal', shift: 0, thick: 100 }]; assert.deepStrictEqual(placeOf(h).b, [3100, 1500, 3]); assert.deepStrictEqual(codes(ET.homeLayout(h.rooms, h.links)), []);
});

t('Egymás mellé rajzolva: összeérve a falvastagság hiányzik, távolsággal ismert; egymásba lógva hiba', () => {
  const h = { rooms: [D('a', 0, 0, 4000, 3000), D('b', 4000, 0, 2000, 3000), D('c', 0, 3120, 4000, 2000)] }; let q = ET.homeLayout(h.rooms).issues; assert.deepStrictEqual(q.map(x => [x.code, x.level, x.title, x.walls, x.link]), [['vastagsag', 'warn', 'a – b', ['a2', 'b4'], null]]);
  assert.strictEqual(ET.setWallGap(h, 'a2', 'b4', 120), true); assert.deepStrictEqual(atOf(h), { a: [0, 0, 0], b: [4120, 0, 0], c: [0, 3120, 0] }); assert.deepStrictEqual(ET.homeLayout(h.rooms).issues, []); assert.strictEqual(ET.setWallGap(h, 'a2', 'c1', 100), false);
  h.rooms[1].at.x = 3900; q = ET.homeLayout(h.rooms).issues; assert.deepStrictEqual(q.map(x => [x.code, x.level]), [['atfed', 'error']]); assert(q[0].text.includes('Húzd arrébb'));
  const m = ET.home3d([D('a', 0, 0, 4000, 3000), D('b', 4120, 0, 2000, 3000)]); assert.deepStrictEqual([m.at(3900, 1500, -50), m.at(4060, 1500, 500), m.at(4200, 1500, -50)], ['padlo', 'fal', 'padlo'], 'a 3D is a rajzolt helyet követi'); assert.deepStrictEqual(m.issues, []);
});

t('Méret átírása: a szoba bal felső sarka marad, a hozzá érő szomszédok sorban követik a falat, a méretük nem változik', () => {
  const h = { rooms: [D('a', 0, 0, 4000, 3000), D('b', 4120, 0, 2000, 3000), D('c', 6240, 0, 1000, 3000), D('d', 0, 3120, 4000, 1000), D('e', 9000, 0, 1000, 1000)] };
  const len = (r, i, mm) => { const was = ET.homeLayout(h.rooms, h.links); r.walls[i].len = r.walls[i + 2].len = mm; ET.followHome(h, was, r.id); };
  len(h.rooms[0], 0, 4070); assert.deepStrictEqual(atOf(h), { a: [0, 0, 0], b: [4190, 0, 0], c: [6310, 0, 0], d: [0, 3120, 0], e: [9000, 0, 0] }); len(h.rooms[0], 1, 2950); assert.deepStrictEqual(atOf(h).d, [0, 3070, 0]); assert.deepStrictEqual(atOf(h).b, [4190, 0, 0]); assert.deepStrictEqual(h.rooms.map(q => q.walls[0].len), [4070, 2000, 1000, 4000, 1000]);
  // ajtóval összekötve is: a b az a-val együtt, a c a b után
  h.rooms[0].openings.push(OP('x', 'a2', 1000, 900)); assert(ET.linkAcross(h, 'x')); len(h.rooms[0], 0, 4000); assert.deepStrictEqual([atOf(h).b, atOf(h).c], [[4120, 0, 0], [6240, 0, 0]]);
  // a később rajzolt szoba szerkesztésekor is a szerkesztett marad a helyén
  len(h.rooms[1], 0, 2100); assert.deepStrictEqual([atOf(h).a, atOf(h).b, atOf(h).c], [[0, 0, 0], [4120, 0, 0], [6340, 0, 0]]);
});

t('Szoba tolása: az összekötöttek együtt mozdulnak, a többi marad', () => {
  const h = { rooms: [D('a', 0, 0, 4000, 3000), D('b', 4120, 0, 2000, 3000), D('c', 0, 3120, 4000, 1000)] }; h.rooms[0].openings.push(OP('x', 'a2', 1000, 900)); ET.linkAcross(h, 'x');
  ET.moveRooms(h, 'b', 300, -50); assert.deepStrictEqual(atOf(h), { a: [300, -50, 0], b: [4420, -50, 0], c: [0, 3120, 0] }); assert.deepStrictEqual(placeOf(h).b, [4420, -50, 0]);
});

t('Fal eltolása: csak a két szomszédos fal hossza változik, az ajtók a helyükön maradnak; nem tolható nyíláson át és önmagára', () => {
  const mk = () => ({ rooms: [D('a', 0, 0, 4000, 3000, { openings: [OP('p', 'a1', 2500, 900), OP('q', 'a3', 500, 900)] })] }); let h = mk(), q = h.rooms[0]; const spot = id => { const it = ET.homeLayout(h.rooms).rooms[0], o = it.room.openings.find(x => x.id === id), w = it.shape.walls.find(x => x.id === o.wall); return [it.x + w.from.x + w.dir.x * o.left, it.y + w.from.y]; }, P = spot('p'), Q = spot('q');
  assert.strictEqual(ET.moveWall(h, 'a', 'a2', 250), 250); assert.deepStrictEqual(q.walls.map(w => w.len), [4250, 3000, 4250, 3000]); assert.deepStrictEqual([spot('p'), spot('q')], [P, Q]); assert.strictEqual(q.openings[1].left, 750);
  assert.strictEqual(ET.moveWall(h, 'a', 'a2', -2000), -750, 'a 2. fal az ablakos sarokig'); assert.deepStrictEqual(spot('p'), P); assert.strictEqual(ET.moveWall(h, 'a', 'a4', 300), 300); assert.deepStrictEqual([q.at, spot('p'), spot('q')], [{ x: -300, y: 0, rot: 0 }, P, Q]);
  h = mk(); q = h.rooms[0]; assert.strictEqual(ET.moveWall(h, 'a', 'a1', 400), 400); assert.deepStrictEqual([q.at.y, q.walls[1].len, spot('p')], [-400, 3400, [2500, -400]]); assert.strictEqual(ET.moveWall(h, 'a', 'nincs', 10), null);
  // L alak: a beugró fala is tolható, de nem lyukaszthatja ki a szobát
  const L = { rooms: [{ ...HOME().rooms[0], openings: [], at: { x: 0, y: 0, rot: 0 } }] }; assert.strictEqual(ET.moveWall(L, 'r1', 'w4', 500), 500); assert.deepStrictEqual(L.rooms[0].walls.map(w => w.len), [5000, 3000, 1500, 1500, 3500, 4500]); assert.strictEqual(ET.roomShape(L.rooms[0]).error, null);
  const got = ET.moveWall(L, 'r1', 'w4', -9000), sh = ET.roomShape(L.rooms[0]); assert.strictEqual(sh.error, null, String(got));
  // a szomszéd követi, a kötött is
  h = { rooms: [D('a', 0, 0, 4000, 3000), D('b', 4120, 0, 2000, 3000)] }; ET.moveWall(h, 'b', 'b4', 200); assert.deepStrictEqual([atOf(h), h.rooms[1].walls[0].len], [{ a: [-200, 0, 0], b: [3920, 0, 0] }, 2200]);
});

t('Igazodás: szemközti falhoz falvastagságnyira, egy vonalban lévőhöz síkba, a tűrésen túl nem', () => {
  const s = ET.wallSides(ET.homeLayout([D('a', 0, 0, 4000, 3000)])), go = (axis, at, o) => (ET.snapEdge(s, axis, at, { lo: 100, hi: 2000, thick: 120, tol: 200, ...o }) || {}).at;
  assert.strictEqual(go('y', 4050, { out: -1 }), 4120); assert.strictEqual(go('y', 4050, { out: -1, thick: 0 }), 4000); assert.strictEqual(go('y', 4330, { out: -1 }), undefined); assert.strictEqual(go('y', 60, { out: -1, lo: 3120, hi: 5000 }), 0, 'bal szélek egy vonalban'); assert.strictEqual(go('x', 3050, { out: -1 }), 3120); assert.strictEqual(go('y', 4040, { out: 0, lo: 500, hi: 500 }), 4120); assert.strictEqual(go('y', 4040, { out: 0, lo: 3500, hi: 3500 }), 4000);
});

t('Falak sarokról sarokra: téglalap és L alak bármelyik irányban, a hiányzó sarok, az egyenes folytatás és a kereszteződés', () => {
  const P = l => l.map(([x, y]) => ({ x, y })), walls = q => q.walls.map(w => w.len + (w.turn === 'bal' ? 'b' : '')).join(' ');
  let q = ET.cornersRoom(P([[0, 0], [4000, 0], [4000, 3000], [0, 3000]])); assert.deepStrictEqual([walls(q), q.at], ['4000 3000 4000 3000', { x: 0, y: 0, rot: 0 }]); q = ET.cornersRoom(P([[0, 0], [4000, 0], [4000, 3000]])); assert.strictEqual(walls(q), '4000 3000 4000 3000');
  const L = [[0, 0], [5000, 0], [5000, 3000], [3000, 3000], [3000, 4500], [0, 4500]]; for (const l of [L, [L[0], ...L.slice(1).reverse()], [...L.slice(2), ...L.slice(0, 2)]]) { q = ET.cornersRoom(P(l)); const h = { rooms: [ET.newRoom(q)] }, it = ET.homeLayout(h.rooms).rooms[0]; assert.strictEqual(it.shape.area, 19.5e6); assert.deepStrictEqual(it.shape.corners.map(c => [it.x + c.x, it.y + c.y].join()).sort(), L.map(String).sort()); }
  assert.strictEqual(walls(ET.cornersRoom(P(L.slice(0, 5)))), '5000 3000 2000b 1500 3000 4500'); assert.strictEqual(ET.cornersRoom(P([[0, 0], [4000, 0]])), null); assert.strictEqual(walls(ET.cornersRoom(P([[2000, 0], [4000, 0], [4000, 3000], [0, 3000], [0, 0]]))), '3000 4000 3000 4000');
  const a = P([[0, 0], [4000, 0]]); assert.deepStrictEqual(ET.addCorner(a, { x: 5000, y: 0 }), P([[0, 0], [5000, 0]])); assert.strictEqual(ET.addCorner(a, { x: 4000, y: 0 }), null); assert.strictEqual(ET.addCorner(a, { x: 0, y: 0 }), null); assert.deepStrictEqual(ET.addCorner([], { x: 1, y: 2 }), P([[1, 2]]));
  assert.strictEqual(ET.addCorner(P([[0, 0], [4000, 0], [4000, 3000], [2000, 3000]]), { x: 2000, y: -500 }), null, 'keresztezne'); assert.strictEqual(ET.addCorner(P([[0, 0], [4000, 0], [4000, 3000], [2000, 3000]]), { x: 2000, y: 500 }).length, 5);
});

t('Az ajtó túloldala: felismeri, felajánlja, és összekötéskor semmi nem mozdul; a külön felvett ajtóval is összepárosul', () => {
  const mk = gap => { const h = { rooms: [D('a', 0, 0, 4000, 3000), D('b', 4000 + gap, 500, 2000, 3000)] }; h.rooms[0].openings.push(OP('x', 'a2', 1000, 900)); return h; }; let h = mk(120), c = ET.acrossOf(h, 'x'); assert.deepStrictEqual([c.room.id, c.wall, c.left, c.gap, c.opening], ['b', 'b4', 1600, 120, null]); assert.strictEqual((h.links || []).length, 0);
  const was = placeOf(h); assert.strictEqual(ET.linkAcross(h, 'x').thick, 120); assert.deepStrictEqual(placeOf(h), was); assert.deepStrictEqual(ET.homeLayout(h.rooms, h.links).issues.filter(e => e.code !== 'elter'), []); assert.strictEqual(ET.acrossOf(h, 'x'), null); assert.strictEqual(ET.homeOpenings(h).length, 1);
  h = mk(0); assert.strictEqual(ET.linkAcross(h, 'x').thick, null); h = mk(120); h.rooms[0].openings[0].left = 100; assert.strictEqual(ET.acrossOf(h, 'x'), null, 'kilóg a közös falból'); h = mk(120); h.rooms[0].openings[0].type = 'ablak'; assert.strictEqual(ET.acrossOf(h, 'x'), null); h = mk(700); assert.strictEqual(ET.acrossOf(h, 'x'), null);
  h = mk(120); h.rooms[1].openings.push(OP('y', 'b4', 1500, 900)); assert.strictEqual(ET.acrossOf(h, 'x').opening, 'y'); const before = ET.homeLayout(h.rooms); ET.linkAcross(h, 'x'); ET.followHome(h, before, 'a'); assert.deepStrictEqual(atOf(h), { a: [0, 0, 0], b: [4120, 400, 0] }, 'a mért helyekhez igazodik'); h.rooms[1].openings[0].type = 'ablak'; h.links = []; assert.strictEqual(ET.acrossOf(h, 'x'), null);
});

t('Legutóbbi nyílásméret: fajtánként, csak ha a felhasználó már adott meg ilyet', () => {
  const h = { rooms: [D('a', 0, 0, 4000, 3000)] }; assert.strictEqual(ET.lastSize(undefined, 'ajto'), null); assert.strictEqual(ET.lastSize(h, 'ajto'), null); h.rooms[0].openings.push(OP('x', 'a2', 1000, 850)); assert.strictEqual(ET.lastSize(h, 'ajto').width, 850); assert.strictEqual(ET.lastSize(h, 'ablak'), null);
  ET.keepSize(h, { type: 'ajto', width: 750, height: 2000 }); assert.deepStrictEqual(h.sizes, { ajto: { width: 750, height: 2000 } }); assert.strictEqual(ET.lastSize(h, 'ajto').width, 750); ET.keepSize(h, { type: 'ajto', width: null }); assert.strictEqual(h.sizes.ajto.width, 750);
});

// ---- Szerelvények ----
const FT = (id, kind, x) => ({ id, kind, room: 'a', name: '', circuit: null, on: 'fal', wall: 'a1', at: 1000, height: 300, ...(kind === 'dugalj' ? { count: 1 } : {}), ...x }), CL = (id, kind, x, y, m) => ({ id, kind, room: 'a', name: '', circuit: null, on: 'mennyezet', x, y, ...m });
const FH = (fittings, ops = []) => ({ rooms: [D('a', 0, 0, 4000, 3000, { openings: ops }), D('b', 4120, 0, 2000, 3000)], fittings });
const spotOfFit = (h, id) => { const f = ET.fittingById(h, id), it = ET.homeLayout(h.rooms, h.links).rooms.find(x => x.room.id === f.room), p = ET.fittingPlace(it, f); return [p.x, p.y]; };

t('Szerelvény: a jó adat megnyitáskor változatlan, a régi tervbe nem kerül semmi', () => {
  const h = FH([FT('e', 'eloszto', { height: 1500 }), FT('d', 'dugalj', { count: 3, circuit: 'k1', uj: 1 }), CL('l', 'lampa', 2000, 1500, { name: 'Csillár' })]); h.heights = { dugalj: 400 };
  assert.deepStrictEqual(opened(copy(h)).home, h); assert.strictEqual(JSON.stringify(opened(opened(copy(h)).home).home), JSON.stringify(h)); assert.strictEqual(JSON.stringify(opened(HOME()).home), JSON.stringify(HOME()));
});

t('Szerelvény: a hibás adat javítva vagy ismeretlenként nyílik meg, a második elosztó nem vész el', () => {
  [null, 'x', 5, {}].forEach(bad => assert(!('fittings' in opened({ rooms: [], fittings: bad }).home))); assert(!('heights' in opened({ rooms: [], heights: { dugalj: 'x', lampa: 100, toString: 5 } }).home));
  const h = opened(FH([null, 1, { room: 'nincs', kind: 'dugalj' }, { room: 'a', kind: 'dugalj', count: 9, wall: 'b1', at: '-5', height: '300' }, { room: 'a', kind: 'robot', wall: 'a1', at: 100.4, circuit: 5 }, FT('e', 'eloszto'), FT('e', 'eloszto', { at: 2000 }), { room: 'a', kind: 'kapcsolo', on: 'mennyezet', x: 1, y: 2 }, { room: 'a', kind: 'lampa', on: 'mennyezet', x: 'a', y: 5, wall: 'a1' }])).home, l = h.fittings;
  assert.deepStrictEqual(l.map(f => f.kind), ['dugalj', 'egyeb', 'eloszto', 'egyeb', 'kapcsolo', 'lampa']); assert.deepStrictEqual([l[0].count, l[0].wall, l[0].at, l[0].height], [5, null, null, 300]); assert.deepStrictEqual([l[1].name, l[1].at, l[1].circuit, l[1].height], ['robot', 100, '5', null]);
  assert.strictEqual(l[3].name, 'Elosztószekrény'); assert.strictEqual(new Set(l.map(f => f.id)).size, l.length); assert.deepStrictEqual([l[4].on, l[4].wall, 'x' in l[4]], ['fal', null, false]); assert.deepStrictEqual([l[5].x, l[5].y, 'wall' in l[5]], [null, 5, false]); assert(l.every(f => ET.fittingIssues(h, f)));
  // ismétlődő szoba- és falazonosító: a szerelvény az elsőnél marad
  const two = { rooms: [D('a', 0, 0, 4000, 3000), D('a', 5000, 0, 4000, 3000)], fittings: [FT('d', 'dugalj')] }, q = opened(two).home; assert.deepStrictEqual([q.fittings[0].room, q.fittings[0].wall], [q.rooms[0].id, q.rooms[0].walls[0].id]);
});

t('Alapmagasság: dugalj 30, kapcsoló 110, elosztó 150 cm; a kötődoboz a csövezésnél, a többinél nincs; tervenként átírható, a meglévőt nem módosítja', () => {
  const h = FH([]), put = (kind, x) => { const f = ET.newFitting(h, { kind, room: 'a', on: 'fal', wall: 'a1', at: 500, ...x }); h.fittings.push(f); return f; };
  assert.deepStrictEqual(['dugalj', 'kapcsolo', 'csillar', 'valto', 'kereszt', 'eloszto', 'lampa', 'kiallas1', 'kiallas3', 'doboz', 'egyeb'].map(k => put(k).height), [300, 1100, 1100, 1100, 1100, 1500, null, null, null, 2400, null]); assert.strictEqual(ET.COUNTER_HEIGHT, 1100);
  const was = copy(h.fittings); h.heights = { dugalj: 450 }; assert.strictEqual(put('dugalj').height, 450); assert.deepStrictEqual(h.fittings.slice(0, -1), was); assert.strictEqual(put('dugalj', { height: 1100 }).height, 1100);
  put('kiallas1', { height: 700 }); put('kiallas3', { height: 900 }); assert.deepStrictEqual(ET.knownHeights(h, 'kiallas1'), [900, 700]); assert.deepStrictEqual(ET.knownHeights(h, 'lampa'), []);
  const l = ET.newFitting(h, { kind: 'lampa', room: 'a', on: 'mennyezet', x: 10, y: 20 }); assert.deepStrictEqual([l.x, l.y, 'height' in l, l.circuit], [10, 20, false, null]);
});

t('Szerelvény helye: a bal saroktól a szobából nézve, elforgatott szobában is; a rajz pontjából vissza', () => {
  const l = [FT('1', 'dugalj'), FT('2', 'dugalj', { wall: 'a2' }), FT('3', 'dugalj', { wall: 'a3' }), FT('4', 'dugalj', { wall: 'a4' }), CL('l', 'lampa', 1000, 500)], want = [[[1000, 0], [4000, 1000], [3000, 3000], [0, 2000], [1000, 500]], [[0, 1000], [-1000, 4000], [-3000, 3000], [-2000, 0], [-500, 1000]]];
  [0, 1].forEach(rot => { const h = FH(l); h.rooms[0].at = { x: 0, y: 0, rot }; assert.deepStrictEqual(l.map(f => spotOfFit(h, f.id)), want[rot]); });
  [0, 1, 2, 3].forEach(rot => { const h = FH(l); h.rooms[0].at = { x: 70, y: -30, rot }; const it = ET.homeLayout(h.rooms).rooms[0], p = ET.fittingPlace(it, l[4]); assert.deepStrictEqual(ET.roomPoint(it, p), { x: 1000, y: 500 }); });
});

t('Nyílásba tett szerelvény jelez; a parapet alatti, az ajtó fölötti és a mellette lévő nem', () => {
  const ops = [OP('x', 'a1', 1000, 900), { id: 'w', type: 'ablak', wall: 'a1', left: 2500, width: 1000, height: 1500, sill: 900 }], h = FH([], ops), go = (at, height, x) => ET.fittingIssues(h, FT('f', 'dugalj', { at, height, ...x })).map(e => e.code + ':' + e.level).join();
  assert.deepStrictEqual([go(1500, 300), go(1000, 300), go(999, 300), go(1500, 2300), go(3000, 300), go(3000, 1100), go(3000, 2450)], ['nyilas:error', 'nyilas:error', '', '', '', 'nyilas:error', '']); assert.strictEqual(go(1500, 300, { wall: 'a3' }), '');
  assert.strictEqual(go(1500, null), 'nyilas:warn,magassag:warn'); h.rooms[0].openings[1].sill = null; assert.strictEqual(go(3000, 300), 'nyilas:warn', 'hiányzó parapetnél csak kérdez');
  assert.strictEqual(go(4100, 300), 'lelog:error'); assert.strictEqual(go(100, 2750), 'magas:error'); assert.strictEqual(go(100, 300, { wall: null }), 'hianyos:warn'); assert.deepStrictEqual([[2000, 1500], [0, 0], [4001, 10]].map(q => ET.fittingIssues(h, CL('l', 'lampa', ...q)).map(e => e.code).join()), ['', '', 'kint']);
});

t('A szerelvény a szobával és a fallal mozog: eltoláskor a többi a helyén marad, a fal nem tolható át rajta', () => {
  const mk = () => FH([FT('p', 'dugalj', { wall: 'a2', at: 2000 }), FT('q', 'dugalj', { wall: 'a1', at: 1000 }), FT('r', 'dugalj', { wall: 'a4', at: 1000 }), CL('l', 'lampa', 1500, 1000)]), all = h => ['p', 'q', 'r', 'l'].map(id => spotOfFit(h, id)); let h = mk(), was = all(h);
  ET.moveRooms(h, 'a', 300, -200); assert.deepStrictEqual(all(h), was.map(([x, y]) => [x + 300, y - 200]));
  h = mk(); ET.moveWall(h, 'a', 'a1', 500); assert.deepStrictEqual(all(h), [was[0], [1000, -500], was[2], was[3]], 'az 1. fal'); h = mk(); ET.moveWall(h, 'a', 'a4', 500); assert.deepStrictEqual(all(h), [was[0], was[1], [-500, 2000], was[3]], 'a 4. fal'); h = mk(); ET.moveWall(h, 'a', 'a3', -400); assert.deepStrictEqual(all(h), was);
  h = mk(); assert.strictEqual(ET.moveWall(h, 'a', 'a4', -3000), -1000, 'a dugaljig');
  for (const rot of [1, 2, 3]) { h = mk(); h.rooms[0].at.rot = rot; was = all(h); for (const w of ['a1', 'a4']) { assert(ET.moveWall(h, 'a', w, 250)); const now = all(h); assert.deepStrictEqual(now[3], was[3], rot + w); assert.deepStrictEqual(now[0], was[0]); } }
});

t('Szoba másolása: a szerelvények is, az elosztó nem; fal és szoba törlésekor velük együtt törlődnek', () => {
  const h = FH([FT('e', 'eloszto'), FT('d', 'dugalj', { wall: 'a3', circuit: 'k' }), CL('l', 'lampa', 100, 200)]), c = ET.copyRoom(h.rooms[0]); h.rooms.push(c); ET.copyFittings(h, h.rooms[0], c); const n = h.fittings.slice(3); assert.deepStrictEqual(n.map(f => [f.kind, f.room, f.wall, f.at, f.circuit]), [['dugalj', c.id, c.walls[2].id, 1000, null], ['lampa', c.id, undefined, undefined, null]]); assert.strictEqual(h.fittings[1].circuit, 'k'); assert.strictEqual(new Set(h.fittings.map(f => f.id)).size, 5);
  assert.strictEqual(ET.fittingSum(h.fittings), 'elosztó, 2 dugalj, 2 lámpa'); h.rooms[0].walls.splice(0, 1); assert.deepStrictEqual(ET.dropFittings(h).map(f => f.id), ['e']); h.rooms.shift(); assert.deepStrictEqual(ET.dropFittings(h).map(f => f.id), ['d', 'l']); assert.strictEqual(h.fittings.length, 2);
});

t('Szerelvény igazodása: 5 cm-es rács, a falon lévő másik szerelvény, kikapcsolva centire; a falról nem lóg le', () => {
  const h = FH([FT('d', 'dugalj', { at: 1130 })]), r = h.rooms[0], on = { grid: 50, tol: 60 }, go = (at, o = on, w = 'a1') => { const s = ET.snapFitting(h, r, w, at, o); return [s.at, s.to && s.to.id]; };
  assert.deepStrictEqual([go(1100), go(1212), go(1180, { ...on, except: 'd' }), go(1100, on, 'a3'), go(1137, { grid: 10, tol: -1 }), go(-50), go(9000)], [[1130, 'd'], [1200, null], [1200, null], [1100, null], [1140, null], [0, null], [4000, null]]);
});

t('3D: a szerelvények a falon és a mennyezeten, a szoba felőli oldalon; hiányzó magasság jelölve; nélkülük a modell a régi', () => {
  const C = {}; 'wall cap floor slab temp frame leaf metal glass'.split(' ').forEach(k => { C[k] = [1, 1, 1]; }); const l = Object.keys(ET.FITTINGS).map((k, i) => FT(k, k, { at: k === 'dugalj' ? 500 : 230 * (i + 1), height: 1200, count: 3 })), h = FH(l.concat(CL('l', 'lampa', 2000, 1500), CL('k', 'kiallas3', 500, 500), CL('x', 'doboz', 3500, 500), FT('m', 'dugalj', { wall: 'a3', height: null }))), m = ET.home3d(h.rooms, h.links, null, h.fittings), parts = id => m.parts.filter(p => p.kind === 'szerelveny' && p.id === id);
  assert.strictEqual(m.fittings.length, h.fittings.length); h.fittings.forEach(f => { const q = parts(f.id); assert(q.length, f.id); q.forEach(p => assert(p.x0 >= 0 && p.x1 <= 4000 && p.y0 >= -.01 && p.y1 <= 3000.01 && p.z0 >= 0 && p.z1 <= 2700.01 && p.x1 > p.x0 && p.y1 > p.y0 && p.z1 > p.z0, f.id + JSON.stringify(p))); });
  const d = parts('dugalj')[0]; assert.deepStrictEqual([(d.x0 + d.x1) / 2, d.y0, (d.z0 + d.z1) / 2], [500, 0, 1200]); assert(parts('l').some(p => p.z1 === 2700)); assert(parts('m').every(p => p.temp && Math.abs(p.y1 - 3000) < 16)); assert(m.issues.some(e => e.fitting === 'm' && /magassága/.test(e.text)));
  const mesh = ET.home3dMesh(m, C); assert(Object.values(mesh.faces).every(f => f.every(Number.isFinite))); assert.strictEqual(ET.home3d(h.rooms, h.links, 'b', h.fittings).fittings.length, 0); const none = ET.home3d(h.rooms, h.links); assert.strictEqual(none.fittings.length, 0); assert.strictEqual(none.parts.length, 0);
});

// ---- Nyomvonal ----
// 5 × 4 m-es szoba, mellette 12 cm-es fallal egy másik; e: elosztó az 1. falon, d1–d3: dugaljak, l: mennyezeti lámpa
const RN = (on, ...pts) => ({ on, pts }), WP = (id, wall, at, height, room = wall[0]) => ({ id, room, wall, at, height }), SP = (id, x, y, room = 'a') => ({ id, room, x, y });
const PP = (id, a, b, ...runs) => ({ id, a, b, runs });
const PH = (pipes, x = {}) => ({ rooms: [D('a', 0, 0, 5000, 4000, { openings: x.ops || [] }), D('b', 5120, 0, 3000, 4000)], fittings: [FT('e', 'eloszto', { at: 500, height: 1500 }), FT('d1', 'dugalj', { at: 4500 }), FT('d2', 'dugalj', { at: 2500 }), FT('d3', 'dugalj', { wall: 'a2', at: 1000 }), CL('l', 'lampa', 500, 3000), FT('g', 'dugalj', { room: 'b', wall: 'b4', at: 3000 })], pipes });
const SH = (h, i = 0) => ET.pipeShape(h, h.pipes[i]), codesOf = s => s.issues.map(e => e.code + ':' + e.level).join(), xyz = s => s.path.map(p => [p.x, p.y, p.z].join(' ')).join(' | ');
const close = (a, b, m) => assert(Math.abs(a - b) < 1e-6, (m || '') + ' ' + a + ' ≠ ' + b);

old('Nyomvonal, 1–4. számpélda: a nyers hosszak', () => {
  const h = PH([PP('1', 'e', 'd1', RN('aljzat')), PP('2', 'e', 'l', RN('fodem')), PP('3', 'd1', 'd2', RN('fal')), PP('4', 'd1', 'd3', RN('fal', WP('c', 'a1', 5000, 300)))]);
  let s = SH(h); assert.deepStrictEqual([s.len, s.known, s.by, s.issues], [5960, 5960, { fal: 1800, aljzat: 4160, fodem: 0 }, []]); assert.strictEqual(xyz(s), '500 0 1500 | 500 0 -80 | 4500 0 -80 | 4500 0 300');
  s = SH(h, 1); assert.deepStrictEqual([s.len, s.by, s.issues], [4300, { fal: 1200, aljzat: 0, fodem: 3100 }, []]); assert.strictEqual(xyz(s), '500 0 1500 | 500 0 2750 | 500 3000 2750 | 500 3000 2700');
  s = SH(h, 2); assert.deepStrictEqual([s.len, s.by], [2000, { fal: 2000, aljzat: 0, fodem: 0 }]);
  s = SH(h, 3); assert.deepStrictEqual([s.len, s.issues, xyz(s)], [1500, [], '4500 0 300 | 5000 0 300 | 5000 1000 300'], 'saroknál a másik falon folytatódik');
  const len = i => SH(h, i).len; assert.strictEqual(len(0) + len(2) + len(3), 9460); assert.strictEqual(Math.max(len(0) + len(2), len(0) + len(3)), 7960);
});

old('Nyomvonal: falban, aljzatban és födémben váltva is, a függőleges részekkel; ferdén és két szobán át', () => {
  // elosztó → falban lefelé 1,00-ra → oldalra → aljzat, egy törésponttal → falban fel → födém → lámpa
  let s = SH(PH([PP('p', 'e', 'l', RN('fal', WP('1', 'a1', 500, 1000), WP('2', 'a1', 1000, 1000)), RN('aljzat', SP('3', 1000, 2000)), RN('fal', WP('4', 'a4', 2000, 1200)), RN('fodem'))]));
  assert.deepStrictEqual(s.issues, []); assert.strictEqual(xyz(s), '500 0 1500 | 500 0 1000 | 1000 0 1000 | 1000 0 -80 | 1000 2000 -80 | 0 2000 -80 | 0 2000 1200 | 0 2000 2750 | 500 3000 2750 | 500 3000 2700');
  close(s.by.fal, 500 + 500 + 1000 + 1200 + 1500); close(s.by.aljzat, 80 + 2000 + 1000 + 80); close(s.by.fodem, 50 + Math.hypot(500, 1000) + 50); close(s.len, s.by.fal + s.by.aljzat + s.by.fodem); s.legs.forEach(l => assert(l.len > 0));
  // minden rész az előző végén folytatódik
  s.legs.slice(1).forEach((l, i) => assert.deepStrictEqual(l.from, s.legs[i].to));
  s = SH(PH([PP('p', 'd2', 'g', RN('aljzat', SP('1', 2500, 1000), SP('2', 300, 1000, 'b')))])); assert.deepStrictEqual(s.issues, []); close(s.len, 300 + 80 + 1000 + 2920 + Math.hypot(300, 0) + 80 + 300, 'a falvastagsággal együtt');
  // a szoba közös falán át, egymással szemben
  const h = PH([PP('p', 'd3', 'g', RN('fal'))]); s = SH(h); assert.deepStrictEqual(s.issues, []); close(s.len, 120); h.fittings[3].at = 500; close(SH(h).len, 620);
});

old('Nyomvonal: a szobával, a fallal és a szerelvénnyel együtt mozog', () => {
  const mk = () => PH([PP('p', 'e', 'd3', RN('fal', WP('1', 'a1', 500, 1000)), RN('aljzat', SP('2', 500, 2000), SP('3', 4000, 2000)), RN('fal', WP('4', 'a2', 2000, 300))), PP('q', 'd1', 'd3', RN('fal', WP('5', 'a1', 5000, 300)))]), L = h => h.pipes.map((p, i) => SH(h, i).len), pts = h => SH(h).pts.map(p => [p.x, p.y]);
  let h = mk(), was = L(h), at = pts(h); const data = copy(h.pipes); assert(was.every(v => v > 0));
  ET.moveRooms(h, 'a', 300, -200); assert.deepStrictEqual(pts(h), at.map(([x, y]) => [x + 300, y - 200])); assert.deepStrictEqual(L(h), was); assert.deepStrictEqual(h.pipes, data);
  for (const rot of [1, 2, 3]) { h = mk(); h.rooms[0].at.rot = rot; L(h).forEach((v, i) => close(v, was[i], 'elforgatva')); }
  // az 1. fal kijjebb: a falon lévő pont vele megy, az aljzatban lévő és a másik falon lévő marad, a sarokpont a sarokban
  h = mk(); assert.strictEqual(ET.moveWall(h, 'a', 'a1', 400), 400); assert.deepStrictEqual(pts(h), [[500, -400], [500, 2000], [4000, 2000], [5000, 2000]]); assert.deepStrictEqual(SH(h, 1).issues, []); close(L(h)[1], was[1] + 400);
  h = mk(); assert.strictEqual(ET.moveWall(h, 'a', 'a2', -100), -100); assert.deepStrictEqual(pts(h), [[500, 0], [500, 2000], [4000, 2000], [4900, 2000]]); assert.strictEqual(h.pipes[1].runs[0].pts[0].at, 4900); assert.deepStrictEqual(SH(h, 1).issues, []);
  h = mk(); assert.strictEqual(ET.moveWall(h, 'a', 'a4', 300), 300); assert.deepStrictEqual([pts(h), h.pipes[1].runs[0].pts[0].at], [at, 5300]); h = mk(); assert.strictEqual(ET.moveWall(h, 'a', 'a4', -3000), -500, 'az elosztóig és a töréspontig');
  // beírt falhossznál is a sarokban marad
  h = mk(); const keep = ET.pipeCorners(h); h.rooms[0].walls[0].len = h.rooms[0].walls[2].len = 5200; keep(); assert.strictEqual(h.pipes[1].runs[0].pts[0].at, 5200); assert.deepStrictEqual(SH(h, 1).issues, []);
  // szerelvény: a cső vége követi
  h = PH([PP('p', 'e', 'd1', RN('aljzat'))]); h.fittings[1].at = 3500; assert.strictEqual(SH(h).len, 4960); h.fittings[1].height = 1100; assert.strictEqual(SH(h).len, 5760); Object.assign(h.fittings[1], { wall: 'a3', at: 4500 }); assert.strictEqual(SH(h).len, 1500 + 80 + 4000 + 80 + 1100);
});

t('Nyomvonal: a mélység tervenként átírható, egy helyen van', () => {
  assert.deepStrictEqual(ET.PIPE_DEPTHS, { aljzat: 50, fodem: 50 }); const h = PH([PP('1', 'e', 'd1', RN('aljzat')), PP('2', 'e', 'l', RN('fodem'))]); h.depths = { aljzat: 100 }; assert.deepStrictEqual([SH(h).len, SH(h, 1).len], [6000, 4300]); assert.deepStrictEqual(opened(copy(h)).home, h);
  assert(!('depths' in opened({ rooms: [], depths: { aljzat: 'x', fal: 5 } }).home)); assert(!('depths' in opened({ rooms: [], depths: 7 }).home));
});

old('Nyomvonal: a hiányzó adat ismeretlen hosszt ad, és jelzi, mi hiányzik', () => {
  let h = PH([PP('p', 'e', 'd1', RN('aljzat')), PP('q', 'e', 'l', RN('fodem'))]); h.fittings[1].height = null; let s = SH(h); assert.deepStrictEqual([s.len, s.known, s.by, codesOf(s)], [null, 5660, { fal: null, aljzat: 4160, fodem: 0 }, 'magassag:warn']); assert(s.issues[0].text.includes('magassága'));
  h.rooms[0].height = null; s = SH(h, 1); assert.deepStrictEqual([s.len, s.by.fal, s.by.fodem, codesOf(s)], [null, null, 3100, 'belmagassag:warn']); assert(s.legs.every(l => l.len !== 0));
  h = PH([PP('p', 'e', 'd1', RN('fal', WP('1', 'a1', 1000, null)))]); assert.deepStrictEqual([SH(h).len, codesOf(SH(h))], [null, 'magassag:warn']); h.pipes[0].runs[0].pts[0] = WP('1', null, 1000, 300, 'a'); assert.deepStrictEqual([SH(h).len, SH(h).path, codesOf(SH(h))], [null, null, 'hianyos:warn']);
  h.pipes[0].runs = []; assert.deepStrictEqual([SH(h).len, codesOf(SH(h))], [null, 'hianyos:warn']); h.pipes[0].runs = [RN(null)]; assert.strictEqual(codesOf(SH(h)), 'hianyos:warn');
  // ismeretlen falvastagságon át, illetve egymáshoz nem illesztett szobák között a vízszintes rész nem ismert
  h = PH([PP('p', 'd2', 'g', RN('aljzat')), PP('q', 'e', 'd1', RN('aljzat')), PP('r', 'd3', 'g', RN('fal'))]); h.rooms[1].at.x = 5000; assert.deepStrictEqual([0, 1, 2].map(i => [SH(h, i).len, codesOf(SH(h, i))]), [[null, 'vastagsag:warn'], [5960, ''], [null, 'vastagsag:warn']]); delete h.rooms[1].at; assert.deepStrictEqual([SH(h).len, SH(h).known, codesOf(SH(h))], [null, 760, 'kulon:warn']);
  // eltérő belmagasság: a födémben lépcső
  h = PH([PP('p', 'd2', 'g', RN('fodem'))]); const len = SH(h).len; h.rooms[1].height = 3000; s = SH(h); close(s.len, len + 300 + 300); assert.strictEqual(codesOf(s), 'szint:warn');
});

old('Nyomvonal: ami nem vezethető így, azt megmondja', () => {
  const go = (a, b, ...runs) => { const s = SH(PH([PP('p', a, b, ...runs)])); return [s.len, codesOf(s)]; };
  assert.deepStrictEqual(go('e', 'd3', RN('fal')), [null, 'sik:error'], 'két fal, sarokpont nélkül'); assert.deepStrictEqual(go('e', 'l', RN('fal')), [null, 'felulet:error'], 'a mennyezeti lámpához födém kell'); assert.deepStrictEqual(go('e', 'l', RN('aljzat')), [null, 'felulet:error']);
  assert.deepStrictEqual(go('e', 'l', RN('aljzat', SP('1', 500, 1000)), RN('fodem', SP('2', 500, 1000))), [null, 'felulet:error'], 'aljzatból födémbe csak falban'); assert.strictEqual(go('e', 'l', RN('aljzat'), RN('fal', WP('1', 'a4', 1000, 1000)), RN('fodem'))[1], '');
  assert.strictEqual(go('e', 'd1', RN('fal', WP('1', 'a1', 5500, 300)))[1], 'lelog:error'); assert.strictEqual(go('e', 'd1', RN('fal', WP('1', 'a1', 2000, 2800)))[1], 'magas:error'); assert.strictEqual(go('e', 'd1', RN('aljzat', SP('1', 2000, -900)))[1], 'kint:error'); assert.strictEqual(go('d2', 'g', RN('aljzat', SP('1', 5060, 1000)))[1], '', 'a két szoba közti falban');
  assert.strictEqual(go('e', 'nincs', RN('aljzat'))[1], 'csomopont:error'); const s = SH(PH([PP('p', 'e', null, RN('aljzat', SP('1', 500, 1000)))])); assert.deepStrictEqual([s.len, s.known], [null, 2580], 'rajzolás közben, vég nélkül is mérhető');
});

t('Nyomvonal: nyíláson átmenő fali cső jelez, a fölötte, alatta és az aljzatban menő nem', () => {
  const ops = [OP('x', 'a1', 1500, 900), { id: 'w', type: 'ablak', wall: 'a1', left: 3000, width: 1000, height: 1200, sill: 900 }], go = (runs, y = {}, a = 'e', b = 'd1') => codesOf(SH(PH([PP('p', a, b, ...runs)], { ops: ops.map(o => ({ ...o, ...y[o.id] })) })));
  assert.strictEqual(go([RN('aljzat')]), ''); assert.strictEqual(go([RN('fodem')]), ''); const at = (z, end = 300) => [RN('fal', WP('1', 'a1', 500, z), WP('2', 'a1', 4500, z))];
  assert.strictEqual(go(at(300)), 'nyilas:error', 'csak az ajtó'); assert.strictEqual(go(at(1000)), 'nyilas:error,nyilas:error'); assert.strictEqual(go(at(2100)), '', 'az ajtó fölött, a szélén'); assert.strictEqual(go(at(2500)), '');
  assert.strictEqual(go(at(2500), { x: { height: null } }), 'nyilas:warn', 'ismeretlen magasságnál csak kérdez'); assert.strictEqual(go([RN('fal', WP('1', 'a1', 500, null), WP('2', 'a1', 1000, null)), RN('aljzat')]), 'magassag:warn,magassag:warn');
  assert.strictEqual(go([RN('fal', WP('0', 'a1', 500, 2500), WP('1', 'a1', 3500, 2500)), RN('aljzat')]), 'nyilas:error', 'a függőleges rész az ablakon megy át');
  // a szomszéd szobában felvett nyílás ugyanabban a falban; a közös ajtó egyszer számít
  const h = PH([PP('p', 'd3', 'k', RN('fal'))]); h.fittings.push(FT('k', 'dugalj', { wall: 'a2', at: 3500 })); assert.strictEqual(codesOf(SH(h)), ''); h.rooms[1].openings.push(OP('y', 'b4', 1500, 900)); assert.strictEqual(codesOf(SH(h)), 'nyilas:error'); assert(ET.linkAcross(h, 'y')); assert.strictEqual(ET.homeOpenings(h).length, 1); assert.strictEqual(codesOf(SH(h)), 'nyilas:error');
});

old('Nyomvonal műveletei: létrehozás, pont beszúrása, mozgatása, törlése, törlés; lebegő és nulla hosszú nem lehet', () => {
  const h = PH([]); delete h.pipes; const no = (r, code) => { assert.deepStrictEqual([r.ok, r.code], [false, code], JSON.stringify(r)); assert(r.text); };
  no(ET.addPipe(h, { a: 'e', b: 'nincs', runs: [RN('aljzat')] }), 'csomopont'); no(ET.addPipe(h, { a: 'e', b: null, runs: [RN('aljzat')] }), 'csomopont'); no(ET.addPipe(h, { a: 'e', b: 'e', runs: [RN('aljzat', SP('', 1, 1))] }), 'ugyanaz'); no(ET.addPipe(h, { a: 'e', b: 'd1', runs: [] }), 'felulet'); no(ET.addPipe(h, { a: 'e', b: 'd1', runs: [RN('tapeta')] }), 'felulet'); no(ET.addPipe(h, { a: 'e', b: 'd1', runs: [RN('fal', { room: 'a', wall: 'b1', at: 5, height: 5 })] }), 'hely'); assert(!('pipes' in h));
  h.fittings.push(FT('m', 'doboz', { at: 4500 })); no(ET.addPipe(h, { a: 'd1', b: 'm', runs: [RN('fal')] }), 'nulla'); assert(!('pipes' in h)); h.fittings.pop();
  const src = { a: 'e', b: 'd1', runs: [RN('aljzat')] }, r = ET.addPipe(h, src), id = r.pipe.id; assert(r.ok && id); assert.strictEqual(h.pipes[0], r.pipe); assert.deepStrictEqual(src, { a: 'e', b: 'd1', runs: [RN('aljzat')] }); const P = () => h.pipes[0], shape = () => P().runs.map(x => x.on + x.pts.length).join(' '), leg = n => SH(h).legs[n];
  // a rajz egy részére koppintva: a rész slot-ja mondja meg, hová kerül az új pont
  let q = ET.addPipePoint(h, id, leg(2).slot, { room: 'a', x: 2000, y: 1000 }); assert(q.ok); assert.strictEqual(shape(), 'aljzat1'); close(SH(h).by.aljzat, 160 + Math.hypot(1500, 1000) + Math.hypot(2500, 1000));
  assert(ET.addPipePoint(h, id, leg(3).slot, { room: 'a', x: 3000, y: 1000 }).ok); assert.deepStrictEqual(P().runs[0].pts.map(p => p.x), [2000, 3000]); const pt = q.point.id;
  let w = ET.addPipePoint(h, id, leg(0).slot, { room: 'a', wall: 'a1', at: 700, height: 1500 }); assert(w.ok); assert.strictEqual(shape(), 'fal1 aljzat2'); assert.deepStrictEqual(SH(h).issues, []); const last = SH(h).legs.length - 1; assert(ET.addPipePoint(h, id, leg(last).slot, { room: 'a', wall: 'a1', at: 4600, height: 300 }).ok); assert.strictEqual(shape(), 'fal1 aljzat2 fal1'); assert.deepStrictEqual(SH(h).issues, []);
  // más felület pontja a futás közepén: kettéosztja
  w = ET.addPipePoint(h, id, { run: 1, i: 1 }, { room: 'a', wall: 'a3', at: 2500, height: 500 }); assert.strictEqual(shape(), 'fal1 aljzat1 fal1 aljzat1 fal1'); assert.deepStrictEqual(SH(h).issues, []); assert(ET.removePipePoint(h, id, w.point.id).ok); assert.strictEqual(shape(), 'fal1 aljzat2 fal1', 'törlés után újra egy');
  assert(ET.movePipePoint(h, id, pt, { x: 2100 }).ok); assert.strictEqual(P().runs[1].pts[0].x, 2100); let was = copy(h); no(ET.movePipePoint(h, id, pt, { x: 3000, y: 1000 }), 'nulla'); no(ET.movePipePoint(h, id, pt, { room: 'nincs' }), 'hely'); no(ET.movePipePoint(h, id, 'nincs', { x: 1 }), 'nincs'); no(ET.movePipePoint(h, id, pt, { wall: 'a1', at: 5, height: 5 }), 'hely'); no(ET.addPipePoint(h, 'nincs', { run: 0, i: 0 }, { room: 'a', x: 1, y: 1 }), 'nincs'); no(ET.addPipePoint(h, id, { run: 1, i: 1 }, { room: 'a', x: 2100, y: 1000 }), 'nulla'); assert.deepStrictEqual(h, was, 'elutasítva semmi nem változik');
  P().runs.flatMap(x => x.pts).map(p => p.id).forEach(k => assert(ET.removePipePoint(h, id, k).ok)); assert.strictEqual(shape(), 'aljzat0'); assert.strictEqual(SH(h).len, 5960); assert(ET.removePipe(h, id)); assert(!ET.removePipe(h, id)); assert.deepStrictEqual(h.pipes, []);
});

old('Nyomvonal: a jó adat megnyitáskor változatlan, a hibás javítva, a lebegő kimarad', () => {
  const h = PH([PP('p', 'e', 'd1', RN('fal', WP('1', 'a1', 700, 1500)), RN('aljzat', SP('2', -5, 7)), RN('fal', WP('3', 'a2', 5, null))), PP('q', 'd1', 'd2', RN('fal'))]); h.pipes[0].uj = 1; assert.strictEqual(JSON.stringify(opened(copy(h)).home), JSON.stringify(h));
  [null, 'x', 5, {}].forEach(bad => assert(!('pipes' in opened({ rooms: [], pipes: bad }).home))); assert(!('pipes' in opened(HOME()).home)); assert(!('pipes' in opened(FH([FT('d', 'dugalj')])).home));
  const bad = PH([null, 3, {}, PP('p', 'e', 'nincs', RN('fal')), PP('p', 'e', 'e', RN('fal')), PP('e', 'e', 'd1'), PP('q', 'e', 'd1', RN('x'), null, RN('aljzat', null, { room: 'nincs', x: '5', y: 6.4 }, { room: 'a', x: 'a', wall: 'a1' })), PP('q', 'e', 'd1', RN('fal'), RN('aljzat', SP('1', 10, 10), SP('1', 10, 10), SP('1', 20, 10)), RN('aljzat', SP('1', 30, 10)), RN('fal', { room: 'a', wall: 'b1', at: -1, height: 'x' }))]); delete bad.pipes[5].runs;
  const got = opened(bad).home, l = got.pipes; assert.strictEqual(l.length, 3); assert.deepStrictEqual(l[0].runs, []); assert.deepStrictEqual(l[1].runs.map(r => r.on), [null, 'aljzat']); assert.deepStrictEqual(l[1].runs[1].pts.map(({ id, ...p }) => p), [{ room: null, x: 5, y: 6 }, { room: 'a', x: null, y: null }]);
  assert.deepStrictEqual(l[2].runs.map(r => r.on + r.pts.map(p => p.x)), ['aljzat10,20,30', 'fal']); assert.deepStrictEqual((({ id, ...p }) => p)(l[2].runs[1].pts[0]), { room: 'a', wall: null, at: null, height: null }); const ids = l.flatMap(p => [p.id, ...p.runs.flatMap(r => r.pts.map(q => q.id))]).concat(got.fittings.map(f => f.id)); assert.strictEqual(new Set(ids).size, ids.length); assert.strictEqual(JSON.stringify(opened(copy(got)).home), JSON.stringify(got)); l.forEach(p => assert(ET.pipeShape(got, p)));
  // átnevezett (ismétlődő azonosítójú) szoba és szerelvény után is a sajátjára mutat
  const two = opened({ rooms: [D('a', 0, 0, 5000, 4000)], fittings: [FT('a', 'eloszto', { at: 500, height: 1500 }), FT('d', 'dugalj', { at: 4500 })], pipes: [PP('d', 'a', 'd', RN('aljzat', SP('a', 2500, 0)))] }).home; assert.strictEqual(two.pipes[0].a, two.fittings[0].id); assert.strictEqual(SH(two).len, 5960);
});

t('Nyomvonal: szerelvény, fal és szoba törlésekor megmondja, mely csövek szűnnek meg; másoláskor csak a szobán belüli másolódik', () => {
  const mk = () => PH([PP('p', 'e', 'd1', RN('aljzat')), PP('q', 'd1', 'd2', RN('fal')), PP('r', 'd1', 'd3', RN('fal', WP('1', 'a1', 5000, 300))), PP('s', 'd3', 'g', RN('aljzat', SP('2', 4000, 1000))), PP('t', 'e', 'l', RN('fal', WP('3', 'a3', 9, 9)), RN('fodem'))]); let h = mk(); const lost = test => ET.pipesLost(h, test).map(p => p.id).join('');
  assert.strictEqual(lost(f => f.id === 'd1'), 'pqr'); assert.strictEqual(lost(f => f.wall === 'a3'), 't'); assert.strictEqual(lost(f => f.room === 'b'), 's'); assert.strictEqual(lost(f => f.room === 'a'), 'pqrst');
  assert.strictEqual(ET.pipeName(h, h.pipes[0]), 'Elosztószekrény – Dugalj'); assert.strictEqual(ET.pipeSum(h, ET.pipesLost(h, f => f.id === 'd2')), '1 cső (Dugalj – Dugalj)'); assert.strictEqual(ET.pipeSum(h, h.pipes), '5 cső (Elosztószekrény – Dugalj; Dugalj – Dugalj; Dugalj – Dugalj és még 2)'); assert.strictEqual(ET.pipeSum(h, []), '');
  h.fittings = h.fittings.filter(f => f.id !== 'd1'); assert.deepStrictEqual(ET.dropPipes(h).map(p => p.id), ['p', 'q', 'r']); assert.deepStrictEqual(h.pipes.map(p => p.id), ['s', 't']); h.rooms[0].walls.splice(2, 1); ET.dropFittings(h); assert.deepStrictEqual(ET.dropPipes(h).map(p => p.id), ['t']); h.rooms.pop(); ET.dropFittings(h); assert.deepStrictEqual(ET.dropPipes(h).map(p => p.id), ['s']);
  h = mk(); const c = ET.copyRoom(h.rooms[0]); h.rooms.push(c); ET.copyFittings(h, h.rooms[0], c); assert.strictEqual(h.pipes.length, 7); const [x, y] = h.pipes.slice(5), at = id => ET.fittingById(h, id); assert.deepStrictEqual([x, y].map(p => [at(p.a).room, at(p.b).room]), [[c.id, c.id], [c.id, c.id]]); assert.deepStrictEqual([SH(h, 5).len, SH(h, 6).len], [2000, 1500]); assert.strictEqual(y.runs[0].pts[0].wall, c.walls[0].id); assert.strictEqual(new Set(h.pipes.flatMap(p => [p.id, ...p.runs.flatMap(r => r.pts.map(k => k.id))])).size, 7 + 4); assert.deepStrictEqual(opened(copy(h)).home, h);
});

t('Csőméret: a lista egy helyen, alapméret nincs; egész mm-ben tárolódik, a hibás érték törlődik, a régi cső változatlan', () => {
  assert.deepStrictEqual(ET.PIPE_SIZES, [16, 20, 25, 32, 40, 50]); const at = size => opened(PH([PP('p', 'e', 'd1', RN('aljzat'))].map(p => size === undefined ? p : { ...p, size }))).home.pipes[0];
  assert(!('size' in at(undefined))); for (const [v, want] of [[16, 16], [40, 40], ['25', 25], [20.4, 20], ['32,0', 32]]) assert.strictEqual(at(v).size, want); for (const bad of [null, 0, -20, 'x', '', {}, [], true, NaN, 4, 201, 1e9]) assert(!('size' in at(bad)), String(bad));
  const h = PH([PP('p', 'e', 'd1', RN('aljzat')), { ...PP('q', 'd1', 'd2', RN('fal')), size: 63 }]); assert.strictEqual(JSON.stringify(opened(copy(h)).home), JSON.stringify(h));
  const r = ET.addPipe(h, { a: 'e', b: 'd2', runs: [RN('aljzat')], size: 20 }); assert.strictEqual(r.pipe.size, 20); assert(!('size' in ET.addPipe(h, { a: 'e', b: 'd3', runs: [RN('aljzat')] }).pipe)); const len = SH(h, 1).len; ET.addPipePoint(h, 'q', { run: 0, i: 0 }, { room: 'a', wall: 'a1', at: 4900, height: 300 }); ET.setPipeHeight(h, 'q', { height: 2300 }); assert.strictEqual(h.pipes[1].size, 63, 'szerkesztéskor megmarad');
  assert.strictEqual(ET.setPipeSize(h, ['p', 'q'], 63), 1); assert.strictEqual(ET.setPipeSize(h, ['p', 'q'], 63), 0); assert.strictEqual(ET.setPipeSize(h, ['p'], null), 1); assert(!('size' in h.pipes[0])); assert(len > 0);
  const m = PH([{ ...PP('p', 'd1', 'd2', RN('fal')), size: 25 }]), c = ET.copyRoom(m.rooms[0]); m.rooms.push(c); ET.copyFittings(m, m.rooms[0], c); assert.strictEqual(m.pipes[1].size, 25, 'szobamásoláskor is');
  assert(ET.home3dPipes(m).parts.every(p => p.size === 25)); assert.strictEqual(ET.pipeWeight(undefined), 1); assert(ET.pipeWeight(16) < 1 && ET.pipeWeight(32) > ET.pipeWeight(25) && ET.pipeWeight(200) <= 1.8);
});

t('Csőméret: a kapcsolódó, méret nélküli csövek; az elosztón és a már megadott méretű csövön nem megy át', () => {
  const h = PH([PP('p', 'e', 'd1', RN('aljzat')), PP('q', 'd1', 'd2', RN('fal')), PP('r', 'd2', 'g', RN('aljzat')), PP('s', 'e', 'd3', RN('aljzat')), PP('t', 'd3', 'l', RN('fodem'))]), of = id => ET.pipesUnsized(h, id).sort().join('');
  assert.strictEqual(of('p'), 'qr'); assert.strictEqual(of('r'), 'pq'); assert.strictEqual(of('s'), 't', 'a másik kör az elosztónál nem'); h.pipes[1].size = 20; assert.strictEqual(of('p'), ''); assert.strictEqual(of('q'), 'pr'); assert.strictEqual(of('nincs'), '');
  h.pipes.push(PP('u', 'd1', 'l', RN('fodem'))); assert.strictEqual(of('s'), 'ptu', 'a lámpán át');
});

// ---- 3D: kamera és találat ----
const DEG = Math.PI / 180, cam3 = (m, yaw, pit, zoom = 1, pan = [0, 0], w = 810, h = 900) => ET.home3dCamera(m.box, { yaw, pit, zoom, pan }, w, h);
// ismételhető véletlen
const rnd3 = seed => () => { seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
const pick3 = (m, c, p, dx = 0, dy = 0, o) => { const q = ET.home3dSpot(c, p); return ET.home3dPick(m, c, q[0] + dx, q[1] + dy, o); };
const model3 = h => ET.home3d(h.rooms, h.links, null, h.fittings);

t('3D találat: 1000 véletlen kameraállásból a pont → képpont → pont út 1 mm-en belül visszaér falon, padlón, mennyezeten', () => {
  const R = rnd3(5), m = three(FOUR3()), B = m.box, sides = m.shapes.flatMap(r => r.sides.map(s => [r, s])); let done = 0;
  for (let i = 0; i < 1000; i++) {
    const c = cam3(m, (R() * 2 - 1) * Math.PI, .16 + R() * (Math.PI / 2 - .16), 1 + R() * 7, [(R() - .5) * (B.x1 - B.x0), (R() - .5) * (B.y1 - B.y0)], 300 + R() * 1100, 300 + R() * 900);
    const [r, s] = sides[Math.floor(R() * sides.length)], u = R() * (s.hi - s.lo), z = R() * r.height, v = s.start + s.step * u, P = s.axis === 'x' ? [v, s.at, z] : [s.at, v, z], room = r.room.id;
    const back = (p, where) => { const q = ET.home3dSpot(c, p); if (!q) return null; const g = ET.home3dOn(m, ET.home3dRay(c, ...q), where); assert(g && Math.hypot(g.x - p[0], g.y - p[1], g.z - p[2]) < 1, JSON.stringify([i, p, g])); done++; return g; };
    const g = back(P, { room, wall: s.id }); if (g) { assert(Math.abs(g.at - u) < 1 && Math.abs(g.height - z) < 1); assert.strictEqual(g.wall, s.id); }
    const core = ET.roomCore(r.shape), x = r.x + core.x + R() * core.w, y = r.y + core.y + R() * core.h; [['padlo', 0], ['mennyezet', r.height]].forEach(([on, level]) => { const f = back([x, y, level], { room, on }); if (f) assert.strictEqual(f.inside, true); }); back([x, y, 1234], { z: 1234 });
  }
  assert(done > 3000, String(done));
});

t('3D találat: a sík a fal szélén túl is folytatódik, és megmondja, hogy kilóg; ami nem metszi, az null', () => {
  const m = model3(FH([])), c = cam3(m, 0, .8), on = (p, where) => ET.home3dOn(m, ET.home3dRay(c, ...ET.home3dSpot(c, p)), where), wall = { room: 'a', wall: 'a1' };
  let g = on([1000, 0, 300], wall); assert.deepStrictEqual([Math.round(g.at), Math.round(g.height), g.inside, g.y], [1000, 300, true, 0]); g = on([-200, 0, 300], wall); assert.deepStrictEqual([Math.round(g.at), g.inside], [-200, false]); assert.strictEqual(on([1000, 0, 2800], wall).inside, false);
  // a 3. fal jobbról balra megy: a bal sarka x = 4000
  assert.strictEqual(Math.round(on([1000, 3000, 300], { room: 'a', wall: 'a3' }).at), 3000); assert.strictEqual(on([-500, 100, 0], { room: 'a', on: 'padlo' }).inside, false); assert.strictEqual(on([10, 10, 0], { room: 'a', wall: 'nincs' }), null); assert.strictEqual(on([10, 10, 0], { room: 'nincs', on: 'padlo' }), null);
  assert.strictEqual(ET.home3dOn(m, { o: [0, 0, 100], d: [1, 0, 0], near: 1, far: 9 }, { z: 0 }), null); assert.strictEqual(ET.home3dOn(m, { o: [0, 0, 100], d: [0, 0, 1], near: 1, far: 9 }, { z: 0 }), null);
});

t('3D találat: fal, padló, szerelvény és nyílás a helyével; a rajzi részletek a saját nyílásukhoz tartoznak', () => {
  const h = FH([FT('d', 'dugalj'), FT('k', 'kapcsolo', { wall: 'a4', at: 1500, height: 1100 }), CL('l', 'lampa', 2000, 1500)], [{ id: 'o', type: 'ajto', wall: 'a1', left: 2400, width: 900, height: 2100, hinge: 'bal', swing: 'be' }, { id: 'w', type: 'ablak', wall: 'a4', left: 200, width: 900, height: 1200, sill: 900 }]), m = model3(h), c = cam3(m, .45, .7);
  const say = g => [g.kind, g.id, g.room, g.wall, g.part, g.off]; let g = pick3(m, c, [1000, 12, 300]); assert.deepStrictEqual(say(g), ['szerelveny', 'd', 'a', 'a1', null, 0]); assert(Math.abs(g.at - 1000) < 40 && Math.abs(g.height - 300) < 40); assert.strictEqual(g.item, m.fittings[0]);
  g = pick3(m, c, [19, 1500, 1100]); assert.deepStrictEqual(say(g), ['szerelveny', 'k', 'a', 'a4', null, 0]); assert(Math.abs(g.at - 1500) < 40, 'a 4. fal alulról felfelé megy'); g = pick3(m, c, [2000, 1500, 2300]); assert.deepStrictEqual([g.id, g.room, g.wall, g.at, g.height], ['l', 'a', null, null, null]);
  g = pick3(m, c, [1700, 0, 1500]); assert.deepStrictEqual(say(g), ['fal', 'a1', 'a', 'a1', null, 0]); assert(Math.abs(g.at - 1700) < 1 && Math.abs(g.height - 1500) < 1 && !g.clear); g = pick3(m, c, [1500, 1500, 0]); assert.deepStrictEqual(say(g), ['padlo', 'a', 'a', null, null, 0]); assert(Math.abs(g.x - 1500) < 1 && Math.abs(g.y - 1500) < 1 && g.at === null); assert.strictEqual(g.item, m.rooms[0]);
  // minden rajzi rész, amelyik látszik, a saját nyílását adja
  const seen = new Set(); [-.45, -1.2, .5].forEach(yaw => m.parts.filter(p => p.kind !== 'szerelveny').forEach(p => { const v = cam3(m, yaw, .7), e = pick3(m, v, [(p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2, (p.z0 + p.z1) / 2], 0, 0, { radius: 0 }); if (e.kind === 'nyilas' && e.id === p.id && (e.part === p.kind)) seen.add(p.kind); })); assert.deepStrictEqual([...seen].sort(), ['kilincs', 'lap', 'parkany', 'tok', 'uveg']);
  // üres átjáró: a nyílás maga; a közös ajtó egy elem
  const gate = model3(FH([], [{ id: 'g', type: 'atjaro', wall: 'a1', left: 1000, width: 1200, height: 2100 }])); g = pick3(gate, cam3(gate, 0, .5), [1600, -60, 1000]); assert.deepStrictEqual(say(g), ['nyilas', 'g', 'a', 'a1', 'nyilas', 0]);
  assert.strictEqual(ET.home3dPick(m, c, 2, 2), null); assert.strictEqual(ET.home3dPick(ET.home3d([], []), cam3(ET.home3d([], []), 0, 1), 100, 100), null);
});

t('3D falak: a két szoba közti fal teljes, amíg a kép közepe előtte van, és simán tűnik el, ha túlment rajta; az ajtaja vele együtt; a külső fal nem függ ettől', () => {
  const h = FH([FT('d', 'dugalj', { wall: 'a2', at: 1500 })], [{ id: 'o', type: 'ajto', wall: 'a2', left: 300, width: 900, height: 2100, hinge: 'bal', swing: 'be' }]), m = model3(h), key = m.walls.o, [bits, at] = key.split('@'); assert.strictEqual(bits, '5'); const x = parseFloat(at);
  const a = X => ET.home3dAlpha(key, { x: 1, y: 0 }, .8, [X, 1500]), back = X => ET.home3dAlpha(key, { x: -1, y: 0 }, .8, [X, 1500]);
  assert.strictEqual(a(x - 1000), 1); assert.strictEqual(a(x), 1); assert(a(x + 1000) < .2); assert(back(x - 1000) < .2); assert.strictEqual(back(x + 1000), 1);
  let was = 1; for (let X = x; X <= x + 500; X += 20) { const v = a(X); assert(v <= was && was - v < .08, 'ugrik: ' + X); was = v; }
  const near = cam3(m, -Math.PI / 2, .7, 2, [-2000, 0]), far = cam3(m, -Math.PI / 2, .7, 2, [2000, 0]), leaf = m.parts.find(p => p.id === 'o' && p.kind === 'lap'), mid = [(leaf.x0 + leaf.x1) / 2, (leaf.y0 + leaf.y1) / 2, 1000], q = (c, p) => ET.home3dFace(m, c, ...ET.home3dSpot(c, p));
  assert.deepStrictEqual([q(near, [4000, 2000, 1500]).wall, q(near, [4000, 2000, 1500]).face], ['a2', true], 'a letétel arra a falra megy, amelyik látszik'); assert.notStrictEqual(q(far, [4000, 2000, 1500]).wall, 'a2');
  assert.strictEqual(pick3(m, near, mid, 0, 0, { radius: 0 }).id, 'o'); assert.strictEqual(pick3(m, far, mid, 0, 0, { radius: 0 }).id, 'o', 'mögötte nincs elem');
  assert.strictEqual(ET.home3dAlpha('1', { x: 1, y: 0 }, .8, [-9000, 0]), ET.home3dAlpha('1', { x: 1, y: 0 }, .8));
});

t('3D találat: a közös fal mindkét oldalról a néző felőli szobáé; két szoba falát a tetején is szétválasztja', () => {
  const m = model3(FH([])), plus = cam3(m, Math.PI / 2, .9, 1, [-1500, 0]), minus = cam3(m, -Math.PI / 2, .9, 1, [1500, 0]), walls = g => g.through.map(x => x.room + ' ' + x.wall); // az x tengely két vége felől
  let g = pick3(m, plus, [4120, 1500, 1000]); assert.strictEqual(g.kind, 'padlo'); assert.strictEqual(g.room, 'a'); assert.deepStrictEqual(walls(g).slice(-1), ['b b4']); assert(Math.abs(g.through.slice(-1)[0].at - 1500) < 1 && Math.abs(g.through.slice(-1)[0].height - 1000) < 1);
  g = pick3(m, minus, [4000, 1500, 1000]); assert.deepStrictEqual([g.kind, g.room, walls(g).slice(-1)[0]], ['padlo', 'b', 'a a2']);
  const top = cam3(m, 0, Math.PI / 2); assert.deepStrictEqual([[4020, 1500], [4100, 1500], [2000, -60], [6180, 1500]].map(([x, y]) => pick3(m, top, [x, y, 2700]).wall), ['a2', 'b4', 'a1', 'b2']);
  // ha mögötte nincs semmi, az áttetsző fal maga a találat; a töve mindig tömör
  const half = D('a', 0, 0, 4000, 3000); half.walls[3].len = 1000; const n = model3({ rooms: [half] }), v = cam3(n, Math.PI / 2, .5); g = pick3(n, v, [4120, 1000, 1200]); assert.deepStrictEqual([g.kind, g.wall, g.clear, g.through], ['fal', 'a2', true, []]); assert(Math.abs(g.at - 1000) < 1 && Math.abs(g.height - 1200) < 1); assert.strictEqual(pick3(n, v, [4120, 1000, 100]).clear, false);
});

t('3D találat: a látható elem nyer a takarttal szemben; az áttetsző fal nem fogja el a mögötte lévőt', () => {
  const h = FH([FT('hatso', 'dugalj', { at: 2000, height: 1000 }), FT('elso', 'dugalj', { wall: 'a3', at: 2000, height: 1000 })]), m = model3(h), c = cam3(m, 0, .4); // y+ felől: az a3 fal áttetsző
  assert(ET.home3dAlpha('8', c.dir, c.flat) < .2); let g = pick3(m, c, [2000, 12, 1000]); assert.deepStrictEqual([g.id, g.off], ['hatso', 0]); assert.deepStrictEqual(g.through.map(x => [x.kind, x.wall, x.clear]), [['fal', 'a3', true]]);
  g = pick3(m, c, [2000, 1500, 0]); assert.strictEqual(g.kind, 'padlo'); assert.strictEqual(pick3(m, c, [1000, 0, 1500]).wall, 'a1'); // a túlsó fal és a padló is az áttetszőn át
  // két szoba közös falán: a szobája felől látszik, a fal túloldaláról az eleje áttetsző falon át is
  const w = model3({ rooms: [D('a', 0, 0, 4000, 3000), D('b', 0, 3120, 4000, 3000)], fittings: [FT('t', 'dugalj', { room: 'b', wall: 'b1', at: 2000, height: 300 }), FT('v', 'dugalj', { room: 'b', wall: 'b1', at: 2600, height: 300 })] });
  g = pick3(w, cam3(w, Math.PI, .5, 1, [0, 1500]), [2000, 3130, 300]); assert.deepStrictEqual([g.id, g.off], ['t', 0]); g = pick3(w, cam3(w, 0, .5), [2000, 3132, 300]); assert.deepStrictEqual([g.id, g.off], ['t', 0]);
  // egymás mögött két lámpa: az elülső
  const two = model3(FH([CL('x', 'lampa', 2000, 500), CL('y', 'lampa', 2000, 2500)])), v = cam3(two, 0, .16), q = ET.home3dSpot(v, [2000, 2580, 2250]); assert.strictEqual(ET.home3dPick(two, v, ...q).id, 'y');
});

t('3D találat: a kis elem 22 képpontos körben is eltalálható, közeli elemeknél a legközelebbi nyer; a takart így sem', () => {
  const h = FH([FT('a', 'dugalj', { at: 1000 }), FT('b', 'dugalj', { at: 1300 }), FT('z', 'doboz', { at: 3000, height: 2300 })]), m = model3(h), c = cam3(m, .2, .6, 1, [0, 0], 390, 600), at = f => ET.home3dSpot(c, [f.x, f.y, f.z]), A = at(m.fittings[0]), B = at(m.fittings[1]), Z = at(m.fittings[2]);
  for (let i = 0; i < 24; i++) { const g = ET.home3dPick(m, c, Z[0] + Math.cos(i * 15 * DEG) * 21.9, Z[1] + Math.sin(i * 15 * DEG) * 21.9); assert.strictEqual(g.id, 'z', 'irány: ' + i); assert(g.off > 0 && g.off <= 22); assert(Math.abs(g.at - 3000) < 60, 'a hely az elemen van'); }
  for (let i = 0; i < 8; i++) assert.notStrictEqual((ET.home3dPick(m, c, Z[0] + Math.cos(i * 45 * DEG) * 40, Z[1] + Math.sin(i * 45 * DEG) * 40) || {}).id, 'z'); assert.strictEqual(ET.home3dPick(m, c, Z[0], Z[1] + 20, { radius: 0 }).kind, 'fal');
  assert(Math.hypot(A[0] - B[0], A[1] - B[1]) < 40); [[.1, 'a'], [.4, 'a'], [.6, 'b'], [.9, 'b']].forEach(([k, id]) => [-12, 0, 12].forEach(dy => assert.strictEqual(ET.home3dPick(m, c, A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k + dy).id, id, k + ' ' + dy)));
  // kapcsoló az ajtó mellett: az ajtófélfán a kapcsoló, az ajtó közepén az ajtó
  const e = model3(FH([FT('k', 'kapcsolo', { at: 1950, height: 1100 })], [{ id: 'o', type: 'ajto', wall: 'a1', left: 1000, width: 900, height: 2100, hinge: 'bal', swing: 'ki' }])), v = cam3(e, 0, .5, 1, [0, 0], 390, 600); assert.strictEqual(pick3(e, v, [1880, 0, 1100]).id, 'k'); assert.strictEqual(pick3(e, v, [1450, 0, 1050]).id, 'o');
  // felülről nézve a fal teteje takarja a túloldali, alatta lévő dugaljat: 22 képponton belül sem adja
  const deep = model3(FH([FT('t', 'dugalj', { room: 'b', wall: 'b4', at: 1500 }), FT('u', 'dugalj', { wall: 'a4', at: 1500 })])), up = cam3(deep, 0, Math.PI / 2); let g = pick3(deep, up, [4132, 1500, 300]); assert.deepStrictEqual([g.kind, g.wall], ['fal', 'a2']); for (let i = 0; i < 12; i++) assert.notStrictEqual(pick3(deep, up, [4132, 1500, 300], Math.cos(i * 30 * DEG) * 15, Math.sin(i * 30 * DEG) * 15).id, 't'); assert.strictEqual(pick3(deep, up, [12, 1500, 300], 0, 15).id, 'u', 'ami látszik, az igen');
});

// ---- 3D: mozgatás húzás közben ----
const MC = Object.fromEntries('wall cap floor slab temp frame leaf metal glass board dark lamp'.split(' ').map((k, i) => [k, [i / 13, i / 7, .5]]));
// Négy szoba egymás mellett, közös ajtókkal, két ablakkal, szerelvényekkel; a helyük rögzített
const MOVE3 = () => {
  const O = (id, type, wall, left, m) => ({ id, type, wall, left, width: 900, height: 2100, ...m }), R = (id, x, ops, m) => D(id, x, 0, 4000, 3000, { openings: ops, ...m });
  return { rooms: [R('a', 0, [O('ab', 'ajto', 'a2', 1000, { hinge: 'bal', swing: 'be' }), O('aw', 'ablak', 'a1', 1000, { height: 1500, sill: 900 })]), R('b', 4100, [O('ba', 'ajto', 'b4', 1100, { hinge: 'jobb', swing: 'ki' }), O('bk', 'ajto', 'b3', 500, { hinge: 'bal', swing: 'be' })]), R('c', 8300, [O('cw', 'ablak', 'c1', 1000, { height: 1500, sill: null })], { height: null })],
    links: [{ id: 'l', type: 'ajto', a: 'ab', b: 'ba', thick: 100 }], fittings: [FT('d', 'dugalj', { at: 3000, count: 2 }), FT('k', 'kapcsolo', { wall: 'a2', at: 500, height: 1100 }), CL('l', 'lampa', 2000, 1500), FT('m', 'dugalj', { room: 'b', wall: 'b1' }), FT('n', 'doboz', { room: 'c', wall: 'c3', height: null })] };
};
// Egy háromszöghalmaz elemenként: { 'réteg kulcs elem': számok }, a kihagyott elemek nélkül, az arrébb toltak a helyükön
const byOwn3 = (M, c = { skip: {}, shift: {} }) => {
  const S = ET.HOME3D_STRIDE, out = {}, take = (name, list, own, size) => own.forEach(o => { if (c.skip[o.id]) return; const l = Array.from(list.subarray(o.from, o.to)), d = c.shift[o.id]; if (d) for (let i = 0; i < l.length; i += size) for (let k = 0; k < 3; k++) l[i + k] += d[k]; assert(!out[name + ' ' + o.id]); out[name + ' ' + o.id] = l; });
  for (const [t, n] of [['faces', S], ['lines', 3]]) for (const k in M[t]) take(t + ' ' + k, M[t][k], M.own[t][k], n); take('shade', M.shade, M.own.shade, S); take('glass', M.glass, M.own.glass, S); return out;
};
const same3 = (got, want, where) => { assert.deepStrictEqual(Object.keys(got).sort(), Object.keys(want).sort(), where); for (const k in want) { assert.strictEqual(got[k].length, want[k].length, where + ' ' + k); const i = want[k].findIndex((v, n) => !(Math.abs(v - got[k][n]) < .005)); assert(i < 0, where + ' ' + k + ' ' + i + ': ' + got[k][i] + ' ≠ ' + want[k][i]); } };
const both3 = (B, m, c, where) => { const a = byOwn3(B, c), b = byOwn3(ET.home3dMesh(m, MC, c)); Object.keys(b).forEach(k => assert(!a[k], where + ': kétszer van ' + k)); return Object.assign(a, b); };
t('3D mozgatás: az álló kép maradéka és a mozgó rész együtt pontosan a teljes újraszámolás; csak a megváltozott elem készül újra, a terv nem változik', () => {
  const h = MOVE3(), text = JSON.stringify(h), base = model3(h), B = ET.home3dMesh(base, MC), fit = (g, id) => g.fittings.find(f => f.id === id), op = (g, r, id) => g.rooms[r].openings.find(o => o.id === id);
  const cases = [
    ['dugalj a falon', { kind: 'szerelveny', id: 'd' }, g => { fit(g, 'd').at = 3210; fit(g, 'd').height = 455; }, [], ['sd'], 0, 0],
    ['dugalj másik szobába', { kind: 'szerelveny', id: 'd' }, g => { Object.assign(fit(g, 'd'), { room: 'c', wall: 'c2', at: 900 }); }, ['sd'], [], 0, 0],
    ['lámpa', { kind: 'szerelveny', id: 'l' }, g => { fit(g, 'l').x = 1234; }, [], ['sl'], 0, 0],
    ['törölt helyű szerelvény', { kind: 'szerelveny', id: 'k' }, g => { fit(g, 'k').at = null; }, ['sk'], [], 0, 0],
    ['ajtó', { kind: 'nyilas', id: 'bk' }, g => { op(g, 1, 'bk').left = 1777; }, ['fal'], ['nbk'], 1, 0],
    ['közös ajtó', { kind: 'nyilas', id: 'ab' }, g => { op(g, 0, 'ab').left = 1300; op(g, 1, 'ba').left = 800; }, ['fal'], ['nab'], 1, 0],
    ['ablak, hiányzó parapettel', { kind: 'nyilas', id: 'cw' }, g => { op(g, 2, 'cw').left = 1500; }, ['fal'], ['ncw'], 1, 0],
    ['külső fal', { kind: 'fal', id: 'a3', room: 'a' }, g => assert.strictEqual(ET.moveWall(g, 'a', 'a3', 370), 370), ['arnyek', 'fal'], [], 1, 1],
    ['közös fal', { kind: 'fal', id: 'a2', room: 'a' }, g => assert.strictEqual(ET.moveWall(g, 'a', 'a2', -250), -250), null, null, 1, 1],
    ['helyben', { kind: 'fal', id: 'a2', room: 'a' }, () => {}, [], [], 0, 0]
  ];
  cases.forEach(([name, what, change, skip, shift, walls, shade]) => {
    const g = JSON.parse(text); change(g); const gt = JSON.stringify(g), m = ET.home3dMove(base, g, what), c = ET.home3dChange(base, m), full = model3(g);
    if (skip) assert.deepStrictEqual([Object.keys(c.skip).sort(), Object.keys(c.shift).sort()], [skip, shift], name); assert.deepStrictEqual([c.walls, c.shade], [!!walls, !!shade], name);
    same3(both3(B, m, c, name), byOwn3(ET.home3dMesh(full, MC)), name);
    const flat = x => [x.fittings, x.parts, x.openings].map(l => l.map(e => JSON.stringify(e)).sort()); assert.deepStrictEqual(flat(m), flat(full), name); assert.strictEqual(JSON.stringify(g), gt); assert.strictEqual(JSON.stringify(h), text);
    if (what.kind === 'szerelveny') assert.strictEqual(m.grid, base.grid, 'szerelvénynél a falak rácsa nem készül újra');
  });
  same3(byOwn3(ET.home3dMesh(base, MC)), byOwn3(B), 'az eredeti modell érintetlen');
});
t('3D mozgatás: véletlen lépések egymás után, mindig az eredetihez képest; egy szoba nézetében is', () => {
  const R = rnd3(5), h = MOVE3(); for (const only of [null, 'a', 'b']) {
    const full = g => ET.home3d(g.rooms, g.links, only, g.fittings), base = full(h), B = ET.home3dMesh(base, MC);
    for (let i = 0; i < 40; i++) {
      const g = JSON.parse(JSON.stringify(h)), pick = i % 3, f = g.fittings[Math.floor(R() * 4)]; let what;
      if (!pick) { what = { kind: 'szerelveny', id: f.id }; if (f.on === 'fal') { f.at = Math.round(R() * 3000); f.height = Math.round(R() * 2700); } else { f.x = Math.round(R() * 4000); f.y = Math.round(R() * 3000); } }
      else if (pick === 1) { what = { kind: 'nyilas', id: 'aw' }; g.rooms[0].openings[1].left = Math.round(R() * 3300); }
      else { const w = 'a' + (1 + Math.floor(R() * 4)); what = { kind: 'fal', id: w, room: 'a' }; if (ET.moveWall(g, 'a', w, Math.round(R() * 1200 - 400)) === null) continue; }
      const m = ET.home3dMove(base, g, what), c = ET.home3dChange(base, m); const name = only + ' ' + i + ' ' + JSON.stringify(what); same3(both3(B, m, c, name), byOwn3(ET.home3dMesh(full(g), MC)), name);
    }
  }
});

t('3D mozgatás csövekkel: a mozgó állapot csövei és hibái pontosan a teljes újraszámoláséi; csak az érintett cső készül újra, a szerelvényhez kötött vele megy', () => {
  const mk = () => { const h = MOVE3(); h.fittings.push(FT('e', 'eloszto', { wall: 'a4', at: 1500, height: 1500 })); h.pipes = [PP('p', 'e', 'd', RN('aljzat', SP('1', 1000, 1500))), PP('q', 'd', 'k', RN('fal', WP('2', 'a1', 3000, 2500), WP('3', 'a1', 4000, 2500))), PP('r', 'e', 'm', RN('fodem')), { ...PP('s', 'm', 'n', RN('aljzat', SP('4', 300, 2000, 'c'))), size: 25 }, PP('v', 'e', 'l', RN('fodem', SP('5', 700, 700)))]; return h; };
  const full = (h, only) => ET.home3dHome(h, only || null), fit = (g, id) => g.fittings.find(f => f.id === id), pts = (g, i) => g.pipes[i].runs[0].pts;
  const ok = (base, g, what, only, where) => { const text = JSON.stringify(g), m = ET.home3dMove(base, g, what), want = full(g, only), pure = ET.home3dPipes(g, only || null), pipeIssues = l => l.filter(e => e.what === 'pipe'); assert.deepStrictEqual(m.pipes, pure.parts, where); assert.deepStrictEqual(want.pipes, pure.parts, where); assert.deepStrictEqual(pipeIssues(m.issues), pure.issues, where); assert.strictEqual(JSON.stringify(g), text); return m; };
  const h = mk(), base = full(h), was = JSON.stringify([h, base.pipes]), fresh = m => h.pipes.map(c => c.id).filter(id => m.tubes.made[id] !== base.tubes.made[id]).join('');
  const go = (what, change) => { const g = copy(h); change(g); const m = ok(base, g, what, null, JSON.stringify(what)); return [m, ET.home3dChange(base, m)]; };
  let [m, c] = go({ kind: 'szerelveny', id: 'd' }, g => { fit(g, 'd').at = 3300; pts(g, 1)[0].at = 3300; }); assert.strictEqual(fresh(m), 'pq'); assert.strictEqual(c.pipes, true); assert.strictEqual(m.grid, base.grid); const end = m.pipes.filter(p => p.pipe === 'p').pop().to; assert.deepStrictEqual([end.x, end.y, end.z], [3300, 0, 300]);
  [m, c] = go({ kind: 'cso', id: 'p' }, g => { pts(g, 0)[0].x = 1444; }); assert.strictEqual(fresh(m), 'p'); assert.deepStrictEqual([c.pipes, c.walls, c.shade, c.skip, c.shift, c.parts], [true, false, false, {}, {}, []]); assert(m.pipes.some(p => p.pipe === 'p' && p.to.x === 1444));
  [m, c] = go({ kind: 'cso', id: 's' }, g => { g.pipes[3].b = 'k'; }); assert.strictEqual(fresh(m), 's'); // másik szerelvényre kötve
  [m] = go({ kind: 'cso', id: 'q' }, g => { pts(g, 1).forEach(q => { q.height = 2200; }); }); assert.strictEqual(fresh(m), 'q'); [m] = go({ kind: 'cso', id: 'q' }, g => { pts(g, 1)[0].height = null; }); assert(m.issues.some(e => e.pipe === 'q'));
  [m, c] = go({ kind: 'nyilas', id: 'bk' }, g => { g.rooms[1].openings.find(o => o.id === 'bk').left = 1700; }); assert.deepStrictEqual([fresh(m), c.pipes, m.pipes === base.pipes], ['', false, true]);
  [m] = go({ kind: 'fal', id: 'a3', room: 'a' }, g => ET.moveWall(g, 'a', 'a3', 370)); [m] = go({ kind: 'fal', id: 'a2', room: 'a' }, g => ET.moveWall(g, 'a', 'a2', -250)); assert(fresh(m).includes('r')); [, c] = go({ kind: 'cso', id: 'p' }, () => {}); assert.strictEqual(c.pipes, false);
  assert.strictEqual(JSON.stringify([h, base.pipes]), was, 'az eredeti érintetlen');
  // ismeretlen falvastagság, egymáshoz nem kötött szobák, hiányzó magasság; szobánként is
  const R = rnd3(9), odd = [mk(), mk(), mk()]; odd[0].links[0].thick = null; odd[1].rooms[1].at = undefined; delete odd[1].rooms[1].at; odd[1].links = []; odd[1].rooms[2].height = null; odd[2].depths = { aljzat: 120, fodem: 90 }; let moved = 0;
  for (const a of odd) for (const only of [null, 'a', 'b', 'c']) { const from = full(a, only); for (let i = 0; i < 24; i++) {
    const g = copy(a), n = i % 4; let what; if (n === 0) { const f = g.fittings[Math.floor(R() * g.fittings.length)]; what = { kind: 'szerelveny', id: f.id }; if (f.on === 'fal') { f.at = Math.round(R() * 3000); f.height = Math.round(R() * 2700); } else f.x = Math.round(R() * 4000); }
    else if (n === 1) { what = { kind: 'cso', id: 'q' }; pts(g, 1)[i % 2].height = Math.round(R() * 2700); pts(g, 1)[0].at = Math.round(R() * 4000); } else if (n === 2) { what = { kind: 'cso', id: 's' }; Object.assign(pts(g, 3)[0], { x: Math.round(R() * 4000), y: Math.round(R() * 3000), room: R() < .5 ? 'c' : 'b' }); }
    else { const w = 'a' + (1 + Math.floor(R() * 4)); what = { kind: 'fal', id: w, room: 'a' }; if (ET.moveWall(g, 'a', w, Math.round(R() * 1200 - 400)) === null) continue; } ok(from, g, what, only, only + ' ' + i + JSON.stringify(what)); moved++;
  } } assert(moved > 200, String(moved));
});

old('3D találat csövön: a legközelebbi cső, a helye és hogy hányadik része; a takart is fogható, a kikapcsolt nem; szerelvény és nyílás megelőzi', () => {
  const h = FH([FT('e', 'eloszto', { wall: 'a4', at: 1500, height: 1500 }), FT('d', 'dugalj', { at: 3000 }), FT('k', 'dugalj', { room: 'b', wall: 'b2', at: 1500 })], [{ id: 'o', type: 'ajto', wall: 'a1', left: 1000, width: 900, height: 2100, hinge: 'bal', swing: 'ki' }]);
  h.pipes = [PP('p', 'e', 'd', RN('fal', WP('1', 'a4', 1500, 2400), WP('2', 'a4', 3000, 2400), WP('3', 'a1', 3000, 2400))), PP('q', 'e', 'k', RN('aljzat')), { ...PP('r', 'd', 'k', RN('fodem')), size: 32 }];
  const m = ET.home3dHome(h, null), c = cam3(m, .3, .7), legs = id => ET.pipeShape(h, h.pipes.find(x => x.id === id)).legs, say = g => [g.kind, g.id, g.leg, g.part, g.room, g.wall], near = (g, p, d = 2) => assert(Math.hypot(g.x - p[0], g.y - p[1], g.z - p[2]) < d, JSON.stringify([g.x, g.y, g.z, p]));
  // minden rész három pontja: a hely mm-re a megérintett pont, a leg a pipeShape részének a sorszáma
  let g; m.pipes.forEach((p, n) => [.3, .5, .7].forEach(k => { const at = ['x', 'y', 'z'].map(q => p.from[q] + (p.to[q] - p.from[q]) * k), L = m.lanes[n], drawn = L ? at.map((v, i) => v + L.p[i] + L.v[i] * ET.tubeScale(c)) : at; g = pick3(m, c, drawn, 0, 0, { radius: 0 }); if (!g || g.kind !== 'cso' || g.id !== p.pipe) return; near(g, at); assert.strictEqual(g.leg, p.leg); assert.strictEqual(legs(g.id)[g.leg].on, g.part); assert.strictEqual(g.item, p); p.seen = true; })); assert(m.pipes.filter(p => p.seen).length >= m.pipes.length - 2);
  g = pick3(m, c, [2000, 0, 2400]); assert.deepStrictEqual(say(g), ['cso', 'p', g.leg, 'fal', 'a', 'a1']); near(g, [2000, 0, 2400]); assert(Math.abs(g.at - 2000) < 2 && Math.abs(g.height - 2400) < 2 && !g.hid && g.off === 0);
  g = pick3(m, c, [2000, 0, 2400], 0, 12); assert.strictEqual(g.id, 'p'); assert(g.off > 5 && g.off < 12.1); assert.notStrictEqual((pick3(m, c, [2000, 0, 2400], 0, -40) || {}).id, 'p'); assert.strictEqual(pick3(m, c, [2000, 0, 2400], 0, 12, { radius: 0 }).kind, 'fal');
  // az aljzatban: a helye a padló alatt, a szobája az, amelyik fölötte van; kikapcsolva nem fogható
  const mid = [1500, 1500, -80]; g = pick3(m, c, mid); assert.deepStrictEqual([g.kind, g.id, g.part, g.room, g.wall, g.at], ['cso', 'q', 'aljzat', 'a', null, null]); near(g, mid, 5); assert.strictEqual(g.hid, false, 'a padló alatt futó cső a képen is a padlón látszik'); assert.strictEqual(pick3(m, c, mid, 0, 0, { hidden: { aljzat: true } }).kind, 'padlo'); assert.strictEqual(pick3(m, c, mid, 0, 0, { hidden: { fal: true } }).id, 'q');
  // takarva: felülről a két szoba közti fal teteje alatt, és hátulról a tömör falon át
  const top = cam3(m, 0, Math.PI / 2); g = pick3(m, top, [4060, 1500, -80]); assert.deepStrictEqual([g.kind, g.id, g.hid], ['cso', 'q', true]); near(g, [4060, 1500, -80], 5); assert.strictEqual(pick3(m, top, [4060, 1500, -80], 0, 0, { hidden: { aljzat: true } }).kind, 'fal');
  // áttetsző falon át: a through megmondja, melyiken
  const back = cam3(m, Math.PI, .4); assert(ET.home3dAlpha('2', back.dir, back.flat) < .2); g = pick3(m, back, [2000, 0, 2400]); assert.deepStrictEqual([g.kind, g.id], ['cso', 'p']); g = pick3(m, cam3(m, 0, .5), [1500, 1500, -80]); assert.deepStrictEqual([g.kind, g.id, g.through.map(x => x.wall)], ['cso', 'q', ['a3']]);
  // a cső a dugaljban végződik: ott és a köre szélén a dugalj; az ajtón az ajtó; a cső a falat, a padlót előzi meg
  const D = m.fittings.find(f => f.id === 'd'); for (const [dx, dy] of [[0, 0], [0, -15], [10, 10], [-15, 0]]) assert.strictEqual(pick3(m, c, [D.x, D.y, D.z], dx, dy).id, 'd');
  const door = copy(h); door.pipes = [PP('x', 'e', 'd', RN('fal', WP('1', 'a4', 1500, 1000), WP('2', 'a4', 3000, 1000), WP('3', 'a1', 3000, 1000)))]; const n = ET.home3dHome(door, null), v = cam3(n, .3, .7); assert(n.pipes.some(p => p.from.z === 1000 && p.to.z === 1000)); assert.deepStrictEqual([pick3(n, v, [1450, 0, 1000]).id, pick3(n, v, [2400, 0, 1000]).id], ['o', 'x']);
  const far = cam3(m, .3, .7, 1, [0, 0], 200, 200); assert.strictEqual(pick3(m, far, [1450, 0, 2400]).id, 'p', 'az ajtó fölött futó csövön állva a cső, pedig az ajtó is a körben van');
  // két cső közül a közelebbi; közelről, a kamera mögé nyúló résszel is véges a hely
  const two = FH([FT('a', 'dugalj', { at: 500 }), FT('b', 'dugalj', { at: 3500 })]); two.pipes = [1500, 1800].map((z, i) => PP('c' + i, 'a', 'b', RN('fal', WP('1' + i, 'a1', 500, z), WP('2' + i, 'a1', 3500, z)))); const w = ET.home3dHome(two, null), u = cam3(w, 0, .5, 1, [0, 0], 390, 600); assert.deepStrictEqual([1560, 1740].map(z => pick3(w, u, [2000, 0, z]).id), ['c0', 'c1']);
  const R = rnd3(3); let hits = 0; for (let i = 0; i < 1000; i++) { const z = cam3(m, R() * 6.28, .16 + R() * 1.4, 1 + R() * 7, [R() * 4000 - 2000, R() * 2000 - 1000]), sx = R() * z.w, sy = R() * z.h; g = ET.home3dPick(m, z, sx, sy); if (!g || g.kind !== 'cso') continue; hits++; const L = m.lanes[m.pipes.indexOf(g.item)], s = ET.home3dSpot(z, [g.x, g.y, g.z].map((v, i) => L ? v + L.p[i] + L.v[i] * ET.tubeScale(z) : v)); assert(s && Math.abs(Math.hypot(s[0] - sx, s[1] - sy) - g.off) < 4.9, JSON.stringify([s, sx, sy, g.off])); assert(g.off <= 22 && g.leg >= 0); } assert(hits > 40, String(hits));
  assert.strictEqual(ET.home3dPick(ET.home3dHome({ rooms: [], pipes: [] }, null), cam3(ET.home3d([], []), 0, 1), 100, 100), null);
});

t('3D találat: véletlen képpontokban ugyanazt adja, amit a kirajzolt háromszögek közül legelöl látni', () => {
  const C = Object.fromEntries('wall cap floor slab temp frame leaf metal glass board dark lamp'.split(' ').map((k, i) => [k, [i, i, i]])), S = ET.HOME3D_STRIDE, h = FOUR3(); h.rooms[3].height = 3000;
  h.fittings = [FT('1', 'dugalj', { room: 'n', wall: 'n1', at: 700, count: 3 }), FT('2', 'eloszto', { room: 'e', wall: 'e2', at: 500, height: 1500 }), CL('3', 'lampa', 1500, 1500, { room: 'n' }), CL('4', 'kiallas3', 1200, 1300, { room: 'h' }), FT('5', 'lampa', { room: 'h', wall: 'h2', at: 1500, height: 1900 })];
  const m = model3(h), M = ET.home3dMesh(m, C), R = rnd3(11), tris = Object.entries(M.faces).map(([k, l]) => [k.split('|'), l]); let hits = 0, kinds = new Set(), off = 0;
  for (let n = 0; n < 60; n++) {
    const c = cam3(m, (R() * 2 - 1) * Math.PI, .16 + R() * 1.41, 1 + R() * R() * 5), al = k => k === 'tomor' ? 1 : ET.home3dAlpha(k, c.dir, c.flat, c.at), solid = a => a > .995;
    const shown = tris.filter(([k]) => solid(al(k[0])) && (!k[1] || !solid(al(k[1]))));
    for (let i = 0; i < 12; i++) {
      const sx = R() * c.w, sy = R() * c.h, ray = ET.home3dRay(c, sx, sy), g = ET.home3dPick(m, c, sx, sy, { radius: 0 }); let best = Infinity;
      shown.forEach(([, l]) => { for (let q = 0; q < l.length; q += S * 3) {
        const N = [l[q + 3], l[q + 4], l[q + 5]], dn = N[0] * ray.d[0] + N[1] * ray.d[1] + N[2] * ray.d[2]; if (dn >= 0) continue; const a = [l[q], l[q + 1], l[q + 2]], e = [0, 1, 2].map(z => l[q + S + z] - a[z]), f = [0, 1, 2].map(z => l[q + 2 * S + z] - a[z]);
        const P = [ray.d[1] * f[2] - ray.d[2] * f[1], ray.d[2] * f[0] - ray.d[0] * f[2], ray.d[0] * f[1] - ray.d[1] * f[0]], det = e[0] * P[0] + e[1] * P[1] + e[2] * P[2]; if (Math.abs(det) < 1e-9) continue; const T = [0, 1, 2].map(z => ray.o[z] - a[z]), u = (T[0] * P[0] + T[1] * P[1] + T[2] * P[2]) / det; if (u < 0 || u > 1) continue;
        const Q = [T[1] * e[2] - T[2] * e[1], T[2] * e[0] - T[0] * e[2], T[0] * e[1] - T[1] * e[0]], v = (ray.d[0] * Q[0] + ray.d[1] * Q[1] + ray.d[2] * Q[2]) / det, t = (f[0] * Q[0] + f[1] * Q[1] + f[2] * Q[2]) / det; if (v >= 0 && u + v <= 1 && t >= ray.near && t <= ray.far) best = Math.min(best, t);
      } });
      const soft = !g || g.clear || g.part === 'nyilas' || g.part === 'uveg' || g.kind === 'nyilas' && !solid(al(m.walls[g.id])), t = g && Math.hypot(g.x - ray.o[0], g.y - ray.o[1], g.z - ray.o[2]);
      if (soft) { if (!g || g.clear) assert.strictEqual(best, Infinity, 'látszik valami, de nincs találat'); else assert(t <= best + 1); continue; } hits++; kinds.add(g.kind); if (Math.abs(t - best) > 1) off++;
    }
  }
  assert(hits > 300, String(hits)); assert(off <= 2, 'eltérés: ' + off + ' / ' + hits); assert(kinds.has('fal') && kinds.has('padlo') && kinds.has('nyilas'));
});

// ---- Nyomvonal rajzolása ----
const LAY = h => ET.homeLayout(h.rooms, h.links), AIM = (h, on, x, y, o = {}) => ET.aimPipe(h, LAY(h), on, { x, y }, { snap: true, tol: 100, reach: 300, ...o }), RUNS = r => r.map(x => x.on + ' ' + x.pts.map(q => q.wall ? q.wall + '@' + q.at + '/' + q.height : q.room + '@' + q.x + ',' + q.y).join(' ')).join(' | ');

t('Nyomvonal rajzolása: a pont a derékszöghöz, a szerelvényhez, a falhoz és a rácshoz igazodik, kikapcsolva nem; ahhoz a szobához tartozik, amelyikben van', () => {
  const h = PH([]), start = JSON.stringify(h), pl = (...a) => { const r = AIM(h, ...a); return r && r.place; }, near = [ET.fittingById(h, 'e')];
  assert.deepStrictEqual(pl('aljzat', 1012, 1988), { room: 'a', x: 1000, y: 2000 }); assert.deepStrictEqual(pl('aljzat', 1012, 1988, { snap: false }), { room: 'a', x: 1010, y: 1990 });
  assert.deepStrictEqual(AIM(h, 'aljzat', 590, 2020, { near }), { place: { room: 'a', x: 500, y: 2000 }, guides: [{ axis: 'y', at: 500 }] }, 'derékszög'); assert.deepStrictEqual(pl('aljzat', 4430, 60), { room: 'a', x: 4500, y: 0 }, 'szerelvény és fal'); assert.deepStrictEqual(pl('aljzat', 4430, 60, { snap: false }), { room: 'a', x: 4430, y: 60 });
  assert.deepStrictEqual(pl('fodem', 6120, 2000), { room: 'b', x: 1000, y: 2000 }); assert.deepStrictEqual([pl('fodem', 5050, 2000), pl('fodem', 5080, 2000)], [{ room: 'a', x: 5000, y: 2000 }, { room: 'b', x: 0, y: 2000 }], 'a két szoba közti falban a közelebbihez'); assert.strictEqual(AIM(h, 'aljzat', 2000, -900), null); assert.strictEqual(pl('aljzat', 2010, -100).y, 0, 'kicsit kívül: a falhoz');
  assert.deepStrictEqual(pl('fal', 2460, 700), { room: 'a', wall: 'a1', at: 2500 }, 'a legközelebbi fal, a szerelvény alatt'); assert.deepStrictEqual(pl('fal', 1410, -50, { snap: false }), { room: 'a', wall: 'a1', at: 1410 }); assert.deepStrictEqual(pl('fal', 4940, 30), { room: 'a', wall: 'a1', at: 5000 }, 'sarok'); assert.deepStrictEqual(pl('fal', 4990, 2010, { near: [{ on: 'aljzat', room: 'a', x: 100, y: 2090 }] }), { room: 'a', wall: 'a2', at: 2090 });
  assert.strictEqual(JSON.stringify(h), start);
});

old('Nyomvonal rajzolása: a falban vízszintesen és függőlegesen megy a megadott magasságon, a sarokba pont kerül', () => {
  const h = PH([]), to = (d, on, place, o = {}) => ET.pipeTo(h, d, on, place, { height: null, ...o }), end = (d, on, b, o = {}) => ET.pipeEnd(h, d, on, ET.fittingById(h, b), { height: null, ...o }), D0 = { a: 'e', runs: [] }, made = (runs, b) => { const r = ET.addPipe(h, { a: 'e', b, runs }); assert(r.ok, r.text); const s = ET.pipeShape(h, r.pipe); h.pipes = []; return s; };
  let r = end(D0, 'aljzat', 'd1'); assert.strictEqual(RUNS(r), 'aljzat '); assert.strictEqual(made(r, 'd1').len, 5960, '1. számpélda');
  r = end(D0, 'fal', 'd1'); assert.strictEqual(RUNS(r), 'fal a1@4500/1500'); assert.strictEqual(made(r, 'd1').len, 5200); 
  r = end(D0, 'fal', 'd1', { height: 2300 }); assert.strictEqual(RUNS(r), 'fal a1@500/2300 a1@4500/2300'); assert.strictEqual(made(r, 'd1').len, 800 + 4000 + 2000);
  r = to(D0, 'fal', { room: 'a', wall: 'a2', at: 800 }); assert.strictEqual(RUNS(r), 'fal a1@5000/1500 a2@800/1500', 'sarokpont'); r = end({ a: 'e', runs: r }, 'fal', 'd3'); assert.strictEqual(RUNS(r), 'fal a1@5000/1500 a2@800/1500 a2@1000/1500'); assert.deepStrictEqual(made(r, 'd3').issues, []);
  r = to(D0, 'fal', { room: 'a', wall: 'a4', at: 3500 }); assert.strictEqual(RUNS(r), 'fal a1@0/1500 a4@3500/1500', 'a másik irányban is'); assert.strictEqual(RUNS(end(D0, 'fal', 'd3')), 'fal a1@5000/1500 a2@1000/1500', 'nem ferdén');
  // felületváltás és falon át a másik szobába
  r = to(D0, 'aljzat', { room: 'a', x: 500, y: 2000 }); r = to({ a: 'e', runs: r }, 'fal', { room: 'a', wall: 'a2', at: 2000 }); assert.strictEqual(RUNS(r), 'aljzat a@500,2000 | fal a2@2000/1500'); r = to({ a: 'e', runs: r }, 'fodem', { room: 'b', x: 1000, y: 2000 }); assert.strictEqual(RUNS(end({ a: 'e', runs: r }, 'fodem', 'g')), 'aljzat a@500,2000 | fal a2@2000/1500 | fodem b@1000,2000 b@1000,1000', 'a födémben 90 fokos töréssel');
  assert.strictEqual(to({ a: 'e', runs: r }, 'fodem', { room: 'b', x: 1000, y: 2000 }), null, 'ugyanoda nem kerül még egy'); assert.strictEqual(ET.pipeLevel(h, { a: 'l', runs: [] }), null); assert.strictEqual(RUNS(to({ a: 'l', runs: [] }, 'fal', { room: 'a', wall: 'a1', at: 700 })), 'fal a1@700/null', 'nem talál ki magasságot');
  r = ET.pipeShape(h, { a: 'e', runs: [{ on: 'fal', pts: [{ room: 'a', wall: 'a3', at: 1000, height: 300 }] }] }); assert.strictEqual(r.path, null); assert.deepStrictEqual(r.gaps.map(g => [g.on, g.from.x, g.to.x, g.to.y]), [['fal', 500, 4000, 4000]]);
});

old('Nyomvonal szerkesztése: húzáskor másik falra kerülve a sarokba is jut pont; a pont másik felületre tehető; a mélység tervenként átírható', () => {
  let h = PH([PP('p', 'e', 'd1', RN('fal', WP('1', 'a1', 2000, 1500)))]); const txt = () => RUNS(h.pipes[0].runs);
  let r = ET.dragPipePoint(h, 'p', '1', { room: 'a', wall: 'a4', at: 3000 }); assert(r.ok); assert.strictEqual(r.point.id, '1'); assert.strictEqual(txt(), 'fal a1@0/1500 a4@3000/1500 a4@4000/1500 a1@4500/1500'); assert.deepStrictEqual(SH(h).issues, []); assert.strictEqual(new Set(h.pipes[0].runs[0].pts.map(q => q.id)).size, 4); assert.strictEqual(ET.dragPipePoint(h, 'p', 'x', {}).ok, false);
  h = PH([PP('p', 'e', 'd1', RN('fal', WP('1', 'a1', 2000, 1500)))]); r = ET.setPipePointOn(h, 'p', '1', 'aljzat', LAY(h)); assert(r.ok && !r.whole); assert.strictEqual(txt(), 'aljzat a@2000,0'); assert.strictEqual(r.point.id, '1'); assert.strictEqual(SH(h).len, 5960);
  r = ET.setPipePointOn(h, 'p', '1', 'fodem', LAY(h)); assert.strictEqual(txt(), 'fodem a@2000,0'); assert.deepStrictEqual(SH(h).issues, []); r = ET.setPipePointOn(h, 'p', '1', 'fal', LAY(h)); assert.strictEqual(txt(), 'fodem  | fal a1@2000/1500 | fodem '); assert.deepStrictEqual(SH(h).issues, []);
  h = PH([PP('p', 'e', 'd1', RN('aljzat', SP('1', 500, 2000), SP('2', 3000, 2000)))]); r = ET.setPipePointOn(h, 'p', '2', 'fodem', LAY(h)); assert(r.whole); assert.strictEqual(txt(), 'fodem a@500,2000 a@3000,2000'); assert.deepStrictEqual(SH(h).issues, []);
  assert(ET.setPipeDepth(h, 'fodem', 70)); assert.deepStrictEqual(h.depths, { fodem: 70 }); assert(!ET.setPipeDepth(h, 'fodem', 70)); assert(ET.setPipeDepth(h, 'aljzat', 0)); assert.strictEqual(ET.pipeDepth(h, 'aljzat'), 0); assert(ET.setPipeDepth(h, 'aljzat', 80) && ET.setPipeDepth(h, 'fodem', null)); assert(!('depths' in h));
});

t('A fali cső alapmagassága: 30 cm-rel a mennyezet alatt, tervenként átírható; ismeretlen belmagasságnál nem talál ki értéket', () => {
  assert.strictEqual(ET.PIPE_BELOW, 300); const h = PH([]); assert.strictEqual(ET.pipeBelow(h), 300); assert.deepStrictEqual(ET.pipeUnder(h, ['a'], 400), { height: 2300 }); h.rooms[1].height = 2500; assert.deepStrictEqual(ET.pipeUnder(h, ['a', 'b'], 400), { height: 2100 }, 'az alacsonyabb szerint'); h.rooms[1].height = null; assert.deepStrictEqual([ET.pipeUnder(h, ['a', 'b'], 400).code, ET.pipeUnder(h, ['a', 'b'], 400).room, ET.pipeUnder(h, ['a'], 2700).code], ['belmagassag', 'b', 'alacsony']);
  assert(ET.setPipeBelow(h, 400)); assert(!ET.setPipeBelow(h, 400)); assert.strictEqual(ET.pipeBelow(h), 400); assert.strictEqual(opened(copy(h)).home.below, 400); assert(ET.setPipeBelow(h, null)); assert(!('below' in h)); assert(!('below' in opened({ rooms: [], below: 'x' }).home));
  const runs = ET.pipeEnd(h, { a: 'e', runs: [] }, 'fal', ET.fittingById(h, 'd1'), { height: ET.pipeUnder(h, ['a'], 400).height }); assert.strictEqual(RUNS(runs), 'fal a1@500/2300 a1@4500/2300'); assert(ET.addPipe(h, { a: 'e', b: 'd1', runs }).ok); assert.strictEqual(xyz(SH(h)), '500 0 1500 | 500 0 2300 | 4500 0 2300 | 4500 0 300'); assert.strictEqual(SH(h).len, 800 + 4000 + 2000);
  h.rooms[0].height = 3000; assert.strictEqual(SH(h).len, 6800, 'a meglévő nem változik'); assert.deepStrictEqual([ET.pipeHeight(h, h.pipes[0]).height, ET.pipeHeight(h, h.pipes[0]).under], [2300, 700]);
});

t('A cső magassága utólag: a padlótól vagy a mennyezet alatt, a végein függőlegesen; vissza a szerelvény magasságára; elutasítva nem változik', () => {
  const txt = (h, i = 0) => RUNS(h.pipes[i].runs), H = (h, i = 0) => { const x = ET.pipeHeight(h, h.pipes[i]); return x && [x.height, x.under, x.mixed]; }, set = (h, to, id = 'p') => ET.setPipeHeight(h, id, to);
  let h = PH([PP('p', 'e', 'd1', RN('fal', WP('1', 'a1', 4500, 1500)))]); assert.deepStrictEqual(H(h), [1500, 1200, false]); assert(set(h, { below: 400 }).ok); assert.strictEqual(txt(h), 'fal a1@500/2300 a1@4500/2300'); assert.strictEqual(h.pipes[0].runs[0].pts[1].id, '1'); assert(set(h, { height: 1500 }).ok); assert.strictEqual(txt(h), 'fal a1@4500/1500'); assert(set(h, { height: 300 }).ok); assert.strictEqual(txt(h), 'fal a1@500/300');
  h = PH([PP('p', 'e', 'd3', RN('fal', WP('1', 'a1', 5000, 1500), WP('2', 'a2', 1000, 1000)))]); assert.deepStrictEqual(H(h), [null, null, true]); assert(set(h, { height: 2000 }).ok); assert.strictEqual(txt(h), 'fal a1@500/2000 a1@5000/2000 a2@1000/2000'); assert.deepStrictEqual(SH(h).issues, []);
  // felületváltás után a fali pont magassága változik, a másik rész nem
  h = PH([PP('p', 'e', 'd1', RN('aljzat', SP('1', 1000, 1000)), RN('fal', WP('2', 'a1', 3000, 500))), PP('q', 'e', 'd1', RN('aljzat'))]); assert(set(h, { below: 400 }).ok); assert.strictEqual(txt(h), 'aljzat a@1000,1000 | fal a1@3000/2300 a1@4500/2300'); assert.strictEqual(H(h, 1), null, 'csak függőleges része van a falban');
  const was = copy(h); let r = set(h, { below: 2700 }); assert.deepStrictEqual([r.ok, r.code], [false, 'alacsony']); h.rooms[0].height = was.rooms[0].height = null; r = set(h, { below: 400 }); assert.deepStrictEqual([r.ok, r.code], [false, 'belmagassag']); assert.deepStrictEqual(h, was); assert.deepStrictEqual(H(h), [2300, null, false]); assert.strictEqual(set(h, { height: 1 }, 'nincs').ok, false);
});

old('Csövek 3D-ben: minden rész a számított helyén, tudja, melyik csőé; szobánként levágva; a hiányzó magasságú kimarad és jelez', () => {
  const h = PH([PP('p', 'e', 'd1', RN('fal', WP('1', 'a1', 500, 2300), WP('2', 'a1', 4500, 2300))), PP('q', 'd2', 'g', RN('aljzat')), PP('r', 'e', 'l', RN('fodem'))]), get = only => ET.home3dPipes(h, only), was = copy(h);
  let m = get(); assert.deepStrictEqual(m.issues, []); h.pipes.forEach(c => { const legs = ET.pipeShape(h, c).legs; assert.deepStrictEqual(m.parts.filter(x => x.pipe === c.id).map(x => [x.leg, x.on, x.from, x.to]), legs.map((g, i) => [i, g.on, g.from, g.to])); }); assert.deepStrictEqual(m.parts[1], { pipe: 'p', leg: 1, on: 'fal', from: { x: 500, y: 0, z: 2300 }, to: { x: 4500, y: 0, z: 2300 } });
  m = get('b'); assert(m.parts.length > 0 && m.parts.every(x => x.pipe === 'q' && x.from.x >= 5120 && x.to.x >= 5120)); assert(m.parts.some(x => x.on === 'aljzat' && x.from.x === 5120 && x.from.z === -80)); assert(get('a').parts.every(x => x.from.x <= 5000 && x.to.x <= 5000)); assert.deepStrictEqual(h, was);
  h.pipes[0].runs[0].pts[0].height = null; m = get(); assert.deepStrictEqual(m.parts.filter(x => x.pipe === 'p').map(x => x.leg), [2]); assert.deepStrictEqual(m.issues.map(e => [e.pipe, e.pt, e.what, e.level]), [['p', '1', 'pipe', 'warn']]); assert.deepStrictEqual(get('b').issues, []);
  h.rooms[0].height = null; m = get(); assert(m.parts.every(x => [x.from, x.to].every(q => Number.isFinite(q.z)))); assert(!m.parts.some(x => x.pipe === 'r' && x.on === 'fodem')); assert(m.issues.some(e => e.pipe === 'r')); delete h.pipes; assert.deepStrictEqual(get(), { parts: [], issues: [] });
});

t('Fogópont, nyílás szélessége: a másik vége marad, nem lóg le és nem lóg a szomszédba; a közös ajtó túloldala a helyén nő', () => {
  const O = { grid: 50, tol: 0 }, r = D('a', 0, 0, 4000, 3000, { openings: [OP('p', 'a1', 1000, 900), OP('q', 'a1', 2500, 600, 'ablak')] }), p = r.openings[0], was = JSON.stringify(r), S = (end, to, o = O, t = null) => { const g = ET.sizeOpening(r, p, end, to, t, o); return g && [g.left, g.width]; };
  for (const [end, to, want] of [['jobb', 2130, [1000, 1150]], ['jobb', 9000, [1000, 1500]], ['jobb', 1200, [1000, 200]], ['jobb', -500, [1000, 50]], ['jobb', 1890, [1000, 900]], ['bal', 730, [750, 1150]], ['bal', -300, [0, 1900]], ['bal', 3000, [1850, 50]]]) assert.deepStrictEqual(S(end, to), want, end + ' ' + to);
  assert.deepStrictEqual(S('jobb', 2430, { grid: 10, tol: 100 }), [1000, 1500], 'a szomszéd széléhez tapad'); assert.strictEqual(JSON.stringify(r), was, 'nem módosít');
  p.width = 1000; r.openings[1].left = 1900; assert.deepStrictEqual(S('jobb', 1990), [1000, 900], 'ami belelógott, kihúzható'); assert.strictEqual(ET.sizeOpening(r, r.openings[1], 'jobb', 2600, null, O), null, 'a maradó vége sincs szabad helyen');
  // közös ajtó: a túloldal bal széle úgy változik, hogy a szobák a helyükön maradnak
  const mk = () => { const h = { rooms: [D('a', 0, 0, 4000, 3000, { openings: [OP('x', 'a2', 1000, 900)] }), D('b', 4120, 0, 3000, 3000)] }; ET.linkAcross(h, 'x'); return h; };
  for (const [end, to, want] of [['jobb', 2200, [1000, 1200, 800]], ['bal', 600, [600, 1300, 1100]]]) {
    const h = mk(), at = placeOf(h), t = ET.twinOf(h, 'x'), o = h.rooms[0].openings[0], g = ET.sizeOpening(h.rooms[0], o, end, to, t, O); assert.deepStrictEqual([g.left, g.width, g.tleft], want);
    o.left = g.left; ET.setShared(h, 'x', 'width', g.width); t.opening.left = g.tleft; assert.deepStrictEqual(placeOf(h), at); assert(ET.homeLayout(h.rooms, h.links).doors[0].joined); assert.deepStrictEqual(ET.openingIssues(h.rooms[1], t.opening), []);
  }
  const h = mk(), t = ET.twinOf(h, 'x'); h.rooms[1].openings.push(OP('n', 'b4', 500, 300, 'ablak')); let g = ET.sizeOpening(h.rooms[0], h.rooms[0].openings[0], 'jobb', 2900, t, O); assert.deepStrictEqual([g.left, g.width, g.tleft], [1000, 1200, 800], 'a túloldali ablakig');
  t.opening.width = 700; t.opening.left = 1200; const at = placeOf(h); g = ET.sizeOpening(h.rooms[0], h.rooms[0].openings[0], 'jobb', 2000, t, O); h.rooms[0].openings[0].left = g.left; ET.setShared(h, 'x', 'width', g.width); t.opening.left = g.tleft; assert.deepStrictEqual(placeOf(h), at, 'eltérő szélességről indulva sem mozdul a szoba');
});

t('Fogópont, a pontok helye: ahol elfér, a fal közepén; ajtóról lecsúszik; kis szobánál is legalább 44 képpontra vannak egymástól', () => {
  const rect = (w, h, busy = []) => [[w / 2, 0, 1, 0, 0, -1, w], [w, h / 2, 0, 1, 1, 0, h], [w / 2, h, -1, 0, 0, 1, w], [0, h / 2, 0, -1, -1, 0, h]].map(([x, y, a, b, c, d, l], i) => ({ x, y, dir: { x: a, y: b }, out: { x: c, y: d }, half: l / 2, busy: i ? [] : busy }));
  const xy = l => l.map(p => [p.x, p.y]), least = l => Math.min(...l.flatMap((a, i) => l.slice(i + 1).map(b => Math.hypot(a.x - b.x, a.y - b.y))));
  assert.deepStrictEqual(xy(ET.spreadGrips(rect(300, 200), 44)), [[150, 0], [300, 100], [150, 200], [0, 100]]); assert.deepStrictEqual(ET.spreadGrips([], 44), []);
  const [a] = ET.spreadGrips(rect(300, 200, [[-30, 30]]), 44); assert(a.y === 0 && Math.abs(a.x - 150) >= 52 && Math.abs(a.x - 150) <= 56, JSON.stringify(a)); assert.deepStrictEqual(xy(ET.spreadGrips(rect(100, 200, [[-50, 50]]), 44))[0], [50, 0], 'ha nincs szabad hely, középen marad');
  for (const [w, h] of [[8, 8], [20, 30], [30, 200], [44, 44], [400, 12]]) { const l = ET.spreadGrips(rect(w, h), 44); assert(least(l) >= 44, w + '×' + h + ': ' + JSON.stringify(l)); }
});

t('Szerelvény húzása: ugyanazon a falon a fali cső függőleges szára vele megy, a vízszintes rész a magasságán marad; máshová tett pont nem mozdul', () => {
  const txt = (h, i = 0) => RUNS(h.pipes[i].runs), up = () => PH([PP('p', 'e', 'd1', RN('fal', WP('1', 'a1', 500, 2300), WP('2', 'a1', 4500, 2300))), PP('q', 'd1', 'd3', RN('fal', WP('3', 'a1', 4500, 2300), WP('4', 'a1', 5000, 2300), WP('5', 'a2', 1000, 2300)))]);
  let h = up(), was = copy(h); assert.strictEqual(ET.moveFitting(h, 'd1', { at: 4500 }), false); assert.strictEqual(ET.moveFitting(h, 'nincs', { at: 1 }), false); assert.deepStrictEqual(h, was);
  assert(ET.moveFitting(h, 'd1', { room: 'a', on: 'fal', wall: 'a1', at: 3000 })); assert.deepStrictEqual([txt(h), txt(h, 1)], ['fal a1@500/2300 a1@3000/2300', 'fal a1@3000/2300 a1@5000/2300 a2@1000/2300'], 'mindkét csövén, a cső elejénél és végénél is'); assert.strictEqual(xyz(SH(h)), '500 0 1500 | 500 0 2300 | 3000 0 2300 | 3000 0 300'); assert.strictEqual(h.pipes[0].runs[0].pts[1].id, '2');
  assert(ET.moveFitting(h, 'd1', { at: 4500 })); assert.deepStrictEqual(h, was, 'visszahúzva a régi');
  // a máshová tett pont marad, akkor is, ha csak egy centire van; a szár közbülső pontja is vele megy
  h = PH([PP('p', 'e', 'd1', RN('fal', WP('1', 'a1', 4490, 2300)))]); ET.moveFitting(h, 'd1', { at: 3000 }); assert.strictEqual(txt(h), 'fal a1@4490/2300'); h = PH([PP('p', 'd1', 'e', RN('fal', WP('1', 'a1', 4500, 1000), WP('2', 'a1', 4500, 2300), WP('3', 'a1', 2000, 2300), WP('4', 'a1', 4500, 2500)))]); ET.moveFitting(h, 'd1', { at: 3000 }); assert.strictEqual(txt(h), 'fal a1@3000/1000 a1@3000/2300 a1@2000/2300 a1@4500/2500');
  // másik felületre váltó cső: a fali rész megy, az aljzatban lévő pont marad
  h = PH([PP('p', 'd1', 'e', RN('fal', WP('1', 'a1', 4500, 100)), RN('aljzat', SP('2', 4500, 1000)))]); ET.moveFitting(h, 'd1', { at: 3000 }); assert.strictEqual(txt(h), 'fal a1@3000/100 | aljzat a@4500,1000'); h = PH([PP('p', 'e', 'd1', RN('aljzat', SP('2', 4500, 1000)))]); was = copy(h.pipes); ET.moveFitting(h, 'd1', { at: 3000 }); assert.deepStrictEqual(h.pipes, was);
  // másik falra: a szár vele megy, a cső a falakon körbe követi; mennyezetre: a pontjai maradnak
  h = up(); was = copy(h.pipes); assert(ET.moveFitting(h, 'd1', { room: 'a', on: 'fal', wall: 'a3', at: 1000 })); assert.deepStrictEqual([txt(h), txt(h, 1)], ['fal a1@500/2300 a1@0/2300 a4@0/2300 a3@1000/2300', 'fal a3@1000/2300 a2@4000/2300 a2@1000/2300'], 'a rövidebb irányban'); assert.deepStrictEqual([codesOf(SH(h)), codesOf(SH(h, 1))], ['', '']);
  h = up(); assert(ET.moveFitting(h, 'd1', { room: 'a', on: 'mennyezet', x: 2000, y: 2000 })); assert.deepStrictEqual(h.pipes, was); assert.strictEqual(codesOf(SH(h)), 'felulet:error'); h.fittings[4] = FT('l', 'lampa', { at: 4500, height: 2000 }); assert(ET.moveFitting(h, 'l', { room: 'a', on: 'mennyezet', x: 10, y: 20 })); const l = h.fittings[4]; assert.deepStrictEqual([l.on, l.x, l.y, 'wall' in l, 'at' in l, 'height' in l], ['mennyezet', 10, 20, false, false, false]); ET.moveFitting(h, 'l', { room: 'a', on: 'fal', wall: 'a1', at: 700 }); assert.deepStrictEqual([l.at, l.height, 'x' in l], [700, null, false]);
});

t('Szerelvény húzása: egymás alatti szerelvényeknél és egybeeső pontnál is derékszögű marad, és visszahúzva ugyanaz', () => {
  const txt = h => RUNS(h.pipes[0].runs); let h = PH([PP('p', 'e', 'd1', RN('fal', WP('1', 'a1', 500, 2300), WP('2', 'a1', 4500, 2300)))]);
  ET.moveFitting(h, 'd1', { at: 500 }); assert.strictEqual(txt(h), 'fal a1@500/2300', 'a két szár egybeesik, a pont egyszer van meg'); assert.deepStrictEqual(opened(copy(h)).home, h); ET.moveFitting(h, 'd1', { at: 2000 }); assert.strictEqual(txt(h), 'fal a1@500/2300 a1@2000/2300'); assert.strictEqual(new Set(h.pipes[0].runs[0].pts.map(q => q.id)).size, 2);
  ET.moveFitting(h, 'd1', { at: 500 }); ET.moveFitting(h, 'e', { at: 1000 }); assert.strictEqual(txt(h), 'fal a1@1000/2300 a1@500/2300'); h = PH([PP('p', 'e', 'd1', RN('fal'))]); ET.moveFitting(h, 'd1', { at: 600 }); assert.strictEqual(txt(h), 'fal ', 'pont nélküli csőbe nem tesz pontot');
});

t('Szoba és fal húzása: mely csövek mennek másképp', () => {
  const h = PH([PP('p', 'e', 'd1', RN('aljzat')), PP('q', 'g', 'k', RN('aljzat')), PP('r', 'g', 'e', RN('aljzat'))]); h.rooms.push(D('c', 20000, 0, 3000, 3000)); h.fittings.push(FT('k', 'dugalj', { room: 'b', wall: 'b3' }), FT('m', 'dugalj', { room: 'c', wall: 'c1' }), FT('o', 'dugalj', { room: 'c', wall: 'c3' })); h.pipes.push(PP('s', 'm', 'o', RN('aljzat')));
  const go = fn => { const x = copy(h), own = fn(x), was = ET.homeLayout(h.rooms); return ET.pipesMoved(x, was, ET.homeLayout(x.rooms), own).join(); };
  assert.strictEqual(go(x => { ET.moveRooms(x, 'c', 100, 0); return 'c'; }), 's', 'a messzi szoba csöve egyedül'); assert.strictEqual(go(x => { ET.moveRooms(x, 'b', 100, 0); return 'b'; }), 'p,q,r', 'a közös fal túloldala is'); assert.strictEqual(go(x => { ET.moveWall(x, 'a', 'a2', 200); return 'a'; }), 'p,q,r');
});

// ---- Csövek a fal mentén, 90 fokban (13/b.) ----
// Átlós-e a cső: a rajzon nem tengelyirányú rész, amelynek a kisebbik eltérése is több a megengedettnél
const slant = s => s.gaps.length + s.legs.filter(l => { const d = [l.to.x - l.from.x, l.to.y - l.from.y, (l.to.z || 0) - (l.from.z || 0)].map(Math.abs).sort((a, b) => a - b); return d[1] > 50; }).length;
const STEP = (h, a, runs, on, to, end, o = {}) => ET.pipeStep(h, { a, runs }, on, end ? ET.fittingById(h, to) : to, !!end, { height: null, ...o });
const LL = () => ({ rooms: [{ id: 'k', name: 'L', height: 2700, level: 0, walls: [['k1', 5000, 'jobb'], ['k2', 2000, 'jobb'], ['k3', 3000, 'bal'], ['k4', 2000, 'jobb'], ['k5', 2000, 'jobb'], ['k6', 4000, 'jobb']].map(([id, len, turn]) => ({ id, len, turn })), openings: [], at: { x: 0, y: 0, rot: 0 } }], fittings: [], pipes: [] });

t('Fali út: nem szomszédos falak között a falakon körbe, a rövidebb irányban; a másik irány is megvan; a hossza a tényleges útból számolódik', () => {
  const h = PH([]); h.fittings.push(FT('m', 'dugalj', { wall: 'a3', at: 1000 })); let r = STEP(h, 'e', [], 'fal', 'm', true, { height: 2300 });
  assert.strictEqual(RUNS(r.runs), 'fal a1@500/2300 a1@0/2300 a4@0/2300 a3@1000/2300'); assert.strictEqual(RUNS(r.other), 'fal a1@500/2300 a1@5000/2300 a2@4000/2300 a3@1000/2300');
  for (const [runs, len] of [[r.runs, 800 + 500 + 4000 + 4000 + 2000], [r.other, 800 + 4500 + 4000 + 1000 + 2000]]) { const s = ET.pipeShape(h, { a: 'e', b: 'm', runs }); assert.deepStrictEqual([s.len, codesOf(s), slant(s)], [len, '', 0]); }
  // ugyanazon a falon és szomszédos falon is megkerülhető; ugyanabban a pontban nincs másik
  r = STEP(h, 'e', [], 'fal', 'd1', true, { height: 2300 }); assert.strictEqual(RUNS(r.runs), 'fal a1@500/2300 a1@4500/2300'); assert.strictEqual(RUNS(r.other), 'fal a1@500/2300 a1@0/2300 a4@0/2300 a3@0/2300 a2@0/2300 a1@4500/2300');
  // magasság nélkül is a falon marad; a hiányzó falhosszú szobánál nem talál ki utat
  assert.strictEqual(RUNS(STEP(h, 'e', [], 'fal', 'm', true).runs), 'fal a1@0/1500 a4@0/1500 a3@1000/1500'); h.rooms[0].walls[1].len = h.rooms[0].walls[3].len = null; r = STEP(h, 'e', [], 'fal', 'm', true, { height: 2300 }); assert(r.text && !r.runs, 'pontot kér');
  // a szoba elforgatva és L alakúnál is
  const q = LL(); q.fittings = [FT('e', 'eloszto', { room: 'k', wall: 'k6', at: 1000, height: 1500 }), FT('m', 'dugalj', { room: 'k', wall: 'k3', at: 1000 })]; for (const rot of [0, 1, 2, 3]) { q.rooms[0].at.rot = rot; r = STEP(q, 'e', [], 'fal', 'm', true, { height: 2300 }); for (const runs of [r.runs, r.other]) { const s = ET.pipeShape(q, { a: 'e', b: 'm', runs }); assert.deepStrictEqual([codesOf(s), slant(s)], ['', 0], 'elforgatva ' + rot); } }
});

t('Fali út másik szobába: a közös falon megy át; ahol nem egyértelmű, közbülső pontot kér, és nem húz semmit', () => {
  const h = PH([]), len = (runs, b) => { const s = ET.pipeShape(h, { a: 'd3', b, runs }); assert.deepStrictEqual([codesOf(s), slant(s)], ['', 0], RUNS(runs)); return s.len; };
  // d3 a közös falon, g vele szemben: a túloldal magasságában megy át (b4 bal sarka alul van: at 3000 = y 1000)
  let r = STEP(h, 'd3', [], 'fal', 'g', true, { height: 2300 }); assert.strictEqual(RUNS(r.runs), 'fal a2@1000/2300 b4@3000/2300'); assert.strictEqual(len(r.runs, 'g'), 2000 + 120 + 2000);
  // a háló túlsó falára: d3-nál át, majd körbe a rövidebb irányban; a másik irány a másik oldalon
  h.fittings.push(FT('k', 'dugalj', { room: 'b', wall: 'b2', at: 1500 }), FT('w', 'dugalj', { wall: 'a4', at: 3000 })); r = STEP(h, 'd3', [], 'fal', 'k', true, { height: 2300 }); assert.strictEqual(RUNS(r.runs), 'fal a2@1000/2300 b4@3000/2300 b4@4000/2300 b1@3000/2300 b2@1500/2300'); assert.strictEqual(len(r.runs, 'k'), 2000 + 120 + 1000 + 3000 + 1500 + 2000); assert(len(r.other, 'k') > len(r.runs, 'k'));
  // egyik vége sincs a közös falon
  r = ET.pipeStep(h, { a: 'w', runs: [] }, 'fal', ET.fittingById(h, 'k'), true, { height: 2300 }); for (const runs of [r.runs, r.other]) { const s = ET.pipeShape(h, { a: 'w', b: 'k', runs }); assert.deepStrictEqual([codesOf(s), slant(s)], ['', 0], RUNS(runs)); } assert.strictEqual(ET.pipeShape(h, { a: 'w', b: 'k', runs: r.runs }).len, 2000 + 1000 + 5000 + 120 + 3000 + 1500 + 2000);
  // nincs közös fal, vagy több is van
  h.rooms.push(D('c', 8240, 0, 3000, 4000), D('d', 30000, 0, 1000, 1000)); h.fittings.push(FT('far', 'dugalj', { room: 'c', wall: 'c2', at: 500 })); r = STEP(h, 'd3', [], 'fal', 'far', true, { height: 2300 }); assert(!r.runs && /közbülső pont/.test(r.text), JSON.stringify(r)); assert.strictEqual(ET.pipeEnd(h, { a: 'd3', runs: [] }, 'fal', ET.fittingById(h, 'far'), { height: 2300 }), null);
  // Szilveszter, 2026-12-28: „mikor egy szobán túl akarok csövezni”: kézzel rajzolva a közbenső szoba falán át magától odatalál
  { const far = STEP(h, 'd3', [], 'fal', 'far', true, { height: 2300, far: true }), s = far.runs && ET.pipeShape(h, { a: 'd3', b: 'far', runs: far.runs }); assert(far.runs, far.text); assert.deepStrictEqual([codesOf(s), slant(s)], ['', 0], RUNS(far.runs)); assert(far.runs[0].pts.some(p => p.room === 'b'), RUNS(far.runs)); assert(s.legs.every(l => l.on === 'fal'));
    const alone = STEP(h, 'd3', [], 'fal', { room: 'd', wall: 'd1', at: 500 }, false, { height: 2300, far: true }); assert(alone.text && !alone.runs, 'a különálló szobához nincs út'); }
  const q = LL(); q.rooms.push({ ...D('n', 2120, 2120, 3000, 2000) }); q.fittings = [FT('e', 'eloszto', { room: 'k', wall: 'k6', at: 1000, height: 1500 }), FT('m', 'dugalj', { room: 'n', wall: 'n2', at: 1000 })]; r = STEP(q, 'e', [], 'fal', 'm', true, { height: 2300 }); assert(!r.runs && /több közös fal/.test(r.text), JSON.stringify(r)); r = STEP(q, 'e', [], 'fal', { room: 'k', wall: 'k4', at: 1000 }, false, { height: 2300 }); r = STEP(q, 'e', r.runs, 'fal', 'm', true, { height: 2300 }); assert(r.runs, 'közbülső ponttal megvan'); const s = ET.pipeShape(q, { a: 'e', b: 'm', runs: r.runs }); assert.deepStrictEqual([codesOf(s), slant(s)], ['', 0]);
});

old('Födém és aljzat: 90 fokos törés, a másik törés is választható; az aljzatban egyenes is lehet; szinte egy vonalban nincs lépcső', () => {
  const h = PH([]), len = (runs, a, b) => { const s = ET.pipeShape(h, { a, b, runs }); assert.deepStrictEqual([codesOf(s)], [''], RUNS(runs)); return s; };
  // d3 (5000,1000) – l (500,3000): a falra merőlegesen indul
  let r = STEP(h, 'd3', [], 'fodem', 'l', true); assert.deepStrictEqual([RUNS(r.runs), RUNS(r.other)], ['fodem a@500,1000', 'fodem a@5000,3000']); let s = len(r.runs, 'd3', 'l'); assert.strictEqual(slant(s), 0); assert.strictEqual(s.len, 2400 + 50 + 4500 + 2000 + 50); assert.strictEqual(RUNS(STEP(h, 'd3', [], 'fodem', 'l', true, { straight: true }).runs), 'fodem a@500,1000', 'a födémben mindig');
  r = STEP(h, 'e', [], 'aljzat', 'd3', true); assert.strictEqual(slant(len(r.runs, 'e', 'd3')), 0); assert(r.other); r = STEP(h, 'e', [], 'aljzat', 'd3', true, { straight: true }); assert.deepStrictEqual([RUNS(r.runs), r.other], ['aljzat ', null]); assert.strictEqual(slant(len(r.runs, 'e', 'd3')), 1);
  // felületváltásnál a törés az aljzatban van
  r = STEP(h, 'e', [{ on: 'aljzat', pts: [SP('1', 1000, 2000)] }], 'fal', { room: 'a', wall: 'a2', at: 3000 }, false, { height: 2300 }); assert.strictEqual(r.runs.length, 2); assert.strictEqual(r.runs[0].pts.length, 2); assert.deepStrictEqual(xyz(ET.pipeShape(h, { a: 'e', b: null, runs: r.runs })).split(' | ').slice(-4), ['1000 2000 -80', '1000 3000 -80', '5000 3000 -80', '5000 3000 2300']);
  // szinte egy vonalban: a szabad pont a vonalba kerül, két szerelvény közt egyenes marad
  r = STEP(h, 'd3', [], 'fodem', { room: 'a', x: 2000, y: 1040 }); assert.strictEqual(RUNS(r.runs), 'fodem a@2000,1000'); assert.deepStrictEqual([r.place.x, r.place.y, r.other], [2000, 1000, null]); h.fittings.push(FT('m', 'doboz', { wall: 'a4', at: 2960, height: 2000 })); r = STEP(h, 'd3', [], 'fodem', 'm', true); assert.strictEqual(RUNS(r.runs), 'fodem '); assert.strictEqual(ET.pipeSkew(h, { id: 'x', a: 'd3', b: 'm', runs: r.runs }), false);
  // továbbmenve nem fordul vissza, és ugyanoda nem tesz még egy pontot
  r = STEP(h, 'd3', [{ on: 'fodem', pts: [SP('1', 3000, 1000)] }], 'fodem', { room: 'a', x: 1000, y: 3000 }); assert.strictEqual(RUNS(r.runs), 'fodem a@3000,1000 a@1000,1000 a@1000,3000'); assert.strictEqual(STEP(h, 'd3', r.runs, 'fodem', { room: 'a', x: 1000, y: 3000 }).runs, null);
  // másik szobában lévő törés a saját szobájához kötve; közös fal nélküli, külön álló szobánál nem tesz pontot
  r = STEP(h, 'l', [], 'fodem', { room: 'b', x: 1000, y: 1000 }); assert.strictEqual(slant(ET.pipeShape(h, { a: 'l', b: null, runs: r.runs })), 0); for (const runs of [r.runs, r.other]) assert.deepStrictEqual(ET.pipeShape(h, { a: 'l', b: null, runs }).issues.filter(e => e.code === 'kint'), []);
});

t('L alakú szoba: a törés a szobán belül marad, elforgatva is', () => {
  // k1 5 m, k2 2 m, k3 3 m balra, k4 2 m le, k5 2 m, k6 4 m: a jobb alsó rész hiányzik
  for (const rot of [0, 1, 2, 3]) for (const [a, b] of [[[4500, 1500], [1500, 3500]], [[1500, 3500], [4500, 1500]]]) {
    const h = LL(); h.rooms[0].at.rot = rot; h.fittings = [{ ...CL('l', 'lampa', a[0], a[1]), room: 'k' }]; const r = ET.pipeStep(h, { a: 'l', runs: [] }, 'fodem', { room: 'k', x: b[0], y: b[1] }, false, {}); assert.strictEqual(RUNS(r.runs), 'fodem k@1500,1500 k@' + b.join(), rot + ': ' + a); assert.deepStrictEqual(ET.pipeShape(h, { a: 'l', b: null, runs: r.runs }).issues.filter(e => e.code === 'kint'), []); assert(r.other, 'a másik is választható');
  }
});

t('Pont húzása: a szomszédos részek derékszögben maradnak; a szabad szomszéd csúszik, a szerelvénynél sarok kerül be; az „Egyenes” és a régi átlós szabadon megy', () => {
  // e (500,0) – 1 (500,2000) – 2 (3000,2000) – d2 (2500…): d1 (4500,0)
  const mk = (on, way) => PH([{ ...PP('p', 'e', 'd1', RN(on, SP('1', 500, 2000), SP('2', 4500, 2000))), ...(way ? { way } : {}) }]), txt = h => RUNS(h.pipes[0].runs), ok = h => { const s = SH(h); assert.deepStrictEqual([codesOf(s), slant(s)], ['', 0], txt(h)); };
  for (const [on, way] of [['fodem'], ['aljzat', 'derek'], ['aljzat']]) {
    let h = mk(on, way); assert(ET.dragPipePoint(h, 'p', '1', { x: 500, y: 2500 }).ok); assert.strictEqual(txt(h), on + ' a@500,2500 a@4500,2500', 'a másik sarok vele csúszik'); ok(h);
    h = mk(on, way); assert(ET.dragPipePoint(h, 'p', '1', { x: 1500, y: 2500 }).ok); ok(h); const l = h.pipes[0].runs[0].pts; assert.strictEqual(l.length, 3, 'a szerelvénynél egy új sarok'); assert.deepStrictEqual([l[1].id, l[1].x, l[1].y, l[2].y], ['1', 1500, 2500, 2500]); assert.strictEqual(new Set(l.map(q => q.id)).size, 3);
    // középen kihúzva az egész rész tolódik
    h = mk(on, way); const q = ET.addPipePoint(h, 'p', { run: 0, i: 1 }, { room: 'a', x: 2000, y: 2000 }, on); ET.dragPipePoint(h, 'p', q.point.id, { x: 2200, y: 3000 }); assert.strictEqual(txt(h), on + ' a@500,3000 a@2200,3000 a@4500,3000'); ok(h);
    // visszafelé húzva nem marad oda-vissza menő pont
    h = mk(on, way); ET.dragPipePoint(h, 'p', '1', { x: 500, y: 0 }); ok(h);
  }
  let h = mk('aljzat', 'egyenes'); ET.dragPipePoint(h, 'p', '1', { x: 1500, y: 2500 }); assert.strictEqual(txt(h), 'aljzat a@1500,2500 a@4500,2000');
  h = PH([PP('p', 'e', 'd3', RN('fodem', SP('1', 1500, 2000), SP('2', 3000, 3000)))]); assert.strictEqual(ET.pipeSkew(h, h.pipes[0]), true); ET.dragPipePoint(h, 'p', '1', { x: 1600, y: 2100 }); assert.strictEqual(txt(h), 'fodem a@1600,2100 a@3000,3000', 'a régi átlós magától nem változik');
  // falban: a szár tetejét odébb húzva a szerelvény fölött marad egy pont; másik falra a falakon körbe
  h = PH([PP('p', 'e', 'd1', RN('fal', WP('1', 'a1', 500, 2300), WP('2', 'a1', 4500, 2300)))]); ET.dragPipePoint(h, 'p', '2', { room: 'a', wall: 'a1', at: 3000 }); assert.strictEqual(txt(h), 'fal a1@500/2300 a1@3000/2300 a1@4500/2300'); ok(h);
  h = PH([PP('p', 'e', 'd1', RN('fal', WP('1', 'a1', 500, 2300), WP('2', 'a1', 4500, 2300)))]); ET.dragPipePoint(h, 'p', '2', { room: 'a', wall: 'a3', at: 1000 }); ok(h); assert(h.pipes[0].runs[0].pts.some(q => q.id === '2' && q.wall === 'a3'));
});

t('Szerelvény, fal és szoba mozgatása: a derékszögű cső derékszögű marad, az átlós átlós; a módja mentve marad', () => {
  const ok = (h, i = 0) => { const s = SH(h, i); assert.deepStrictEqual([codesOf(s), slant(s)], ['', 0], RUNS(h.pipes[i].runs)); };
  let h = PH([PP('p', 'd3', 'l', RN('fodem', SP('1', 500, 1000))), PP('q', 'e', 'd3', RN('aljzat', SP('2', 500, 1000)))]); ET.moveFitting(h, 'd3', { at: 2000 }); assert.deepStrictEqual(h.pipes.map(c => RUNS(c.runs)), ['fodem a@500,2000', 'aljzat a@500,2000']); ok(h); ok(h, 1);
  ET.moveFitting(h, 'l', { x: 1500, y: 2500 }); ok(h); assert.strictEqual(RUNS(h.pipes[0].runs), 'fodem a@1500,2000'); ET.moveFitting(h, 'd3', { room: 'a', on: 'fal', wall: 'a3', at: 2000 }); ok(h); ok(h, 1);
  h = PH([PP('p', 'e', 'd3', RN('fodem'))]); ET.moveFitting(h, 'd3', { at: 2000 }); assert.strictEqual(RUNS(h.pipes[0].runs), 'fodem ', 'az átlós marad');
  // sarkon át vezetett fali csőnél nem marad oda-vissza rész
  h = PH([PP('p', 'e', 'd3', RN('fal', WP('1', 'a1', 500, 2300), WP('2', 'a1', 5000, 2300), WP('3', 'a2', 1000, 2300)))]); ET.moveFitting(h, 'd3', { room: 'a', on: 'fal', wall: 'a1', at: 2000 }); assert.strictEqual(RUNS(h.pipes[0].runs), 'fal a1@500/2300 a1@2000/2300'); ok(h);
  // másik szobába, ahová nincs egyértelmű út: a pontjai maradnak, és jelzi
  h.rooms.push(D('c', 20000, 0, 3000, 3000)); const was = copy(h.pipes); ET.moveFitting(h, 'd3', { room: 'c', on: 'fal', wall: 'c1', at: 500 }); assert.deepStrictEqual(h.pipes, was); assert.strictEqual(codesOf(SH(h)), 'sik:error');
  // fal és szoba: két szoba közti cső
  const move = fn => { const w = copy(x), lay = LAY(x), own = fn(x), now = LAY(x); ET.keepSquare(w, lay, x, now, ET.pipesMoved(x, lay, now, own)); }; let x = PH([PP('p', 'e', 'g', RN('fodem', SP('1', 500, 1000))), PP('q', 'e', 'g', RN('aljzat')), PP('r', 'd3', 'g', RN('fal', WP('5', 'a2', 1000, 2300), WP('6', 'b4', 3000, 2300, 'b')))]);
  const diag = copy(x.pipes[1]); move(() => { ET.moveRooms(x, 'b', 0, 700); return 'b'; }); ok(x); ok(x, 2); assert.deepStrictEqual(x.pipes[1], diag); x.pipes.splice(1, 1); move(() => { ET.moveWall(x, 'a', 'a1', 300); return 'a'; }); ok(x); ok(x, 1);
  // a mód mentés után is megvan, a hibás érték eltűnik
  h = PH([{ ...PP('p', 'e', 'd1', RN('aljzat')), way: 'egyenes' }, { ...PP('q', 'e', 'd3', RN('aljzat')), way: 'x' }]); h = opened(h).home; assert.deepStrictEqual(h.pipes.map(c => c.way), ['egyenes', undefined]); assert.deepStrictEqual(h.pipes.map(c => ET.pipeWay(h, c)), ['egyenes', 'egyenes']); assert.strictEqual(ET.pipeWay(h, PP('z', 'e', 'd1', RN('aljzat'))), 'derek');
});

t('Igazítás 90 fokba: a pontok maradnak, sarkok kerülnek közéjük; az aljzatban választott „Egyenes” nem hiba, de derékszögre váltható; a törölt sarok a másik oldalra kerül', () => {
  const ok = (h, i = 0) => { const s = SH(h, i); assert.deepStrictEqual([codesOf(s), slant(s), ET.pipeSkew(h, h.pipes[i])], ['', 0, false], RUNS(h.pipes[i].runs)); };
  let h = PH([PP('p', 'e', 'd3', RN('fodem', SP('1', 1500, 2000), SP('2', 3000, 2030))), PP('q', 'e', 'd3', RN('aljzat', SP('3', 2000, 3000))), PP('r', 'e', 'd1', RN('fal')), PP('s', 'e', 'd3', RN('fal', WP('4', 'a3', 1000, 2300)))]), was = copy(h);
  assert.deepStrictEqual(h.pipes.map(c => ET.pipeSkew(h, c)), [true, true, true, true]); assert.deepStrictEqual(h, was); for (const c of was.pipes) { const r = ET.squarePipe(h, c.id); assert(r.ok && !r.left, c.id); } h.pipes.forEach((c, i) => ok(h, i)); assert.strictEqual(h.pipes[1].way, 'derek'); assert(h.pipes[0].runs[0].pts.some(q => q.id === '1' && q.x === 1500 && q.y === 2000)); assert.strictEqual(h.pipes[0].runs[0].pts.find(q => q.id === '2').y, 2000, 'a szinte egy vonalban lévő pont a vonalba kerül');
  assert.strictEqual(RUNS(h.pipes[2].runs), 'fal a1@4500/1500', 'a magasabb szerelvény magasságán'); const twice = copy(h.pipes); h.pipes.slice().forEach(c => ET.squarePipe(h, c.id)); assert.deepStrictEqual(h.pipes, twice, 'másodszorra nem változik');
  h = PH([PP('q', 'e', 'd3', RN('aljzat'))]); assert(ET.setPipeWay(h, 'q', 'egyenes').ok); assert.deepStrictEqual([ET.pipeSkew(h, h.pipes[0]), RUNS(h.pipes[0].runs)], [false, 'aljzat ']); assert(ET.setPipeWay(h, 'q', 'derek').ok); ok(h); const one = h.pipes[0].runs[0].pts[0], gone = { on: 'aljzat', ...one }; ET.removePipePoint(h, 'q', one.id); assert(ET.squarePipe(h, 'q', null, gone).ok); ok(h); assert.notDeepStrictEqual([h.pipes[0].runs[0].pts[0].x, h.pipes[0].runs[0].pts[0].y], [one.x, one.y]);
  // ahol nem egyértelmű: marad, és megmondja
  h = PH([PP('p', 'e', 'far', RN('fal'))]); h.rooms.push(D('c', 20000, 0, 3000, 3000)); h.fittings.push(FT('far', 'dugalj', { room: 'c', wall: 'c1', at: 500 })); assert.strictEqual(ET.squarePipe(h, 'p').left, true); assert.strictEqual(ET.squarePipe(h, 'nincs').ok, false);
});

t('Húzás sok helyzetben: minden derékszögű cső derékszögű marad, két külön pont nem esik egybe', () => {
  let seed = 7; const rnd = m => (seed = seed * 16807 % 2147483647) % m, round = v => Math.round(v / 50) * 50;
  for (let i = 0; i < 400; i++) {
    const h = PH([]), on = ['fodem', 'aljzat', 'fal'][i % 3], d = { a: 'e', runs: [] }, spot = () => { const b = rnd(2), w = 1 + rnd(4); return on === 'fal' ? { room: 'a', wall: 'a' + w, at: round(rnd(w % 2 ? 5000 : 4000)) } : { room: b ? 'b' : 'a', x: round(rnd(b ? 3000 : 5000)), y: round(rnd(4000)) }; };
    for (let k = 0; k <= rnd(3); k++) { const r = ET.pipeStep(h, d, on, spot(), false, { height: 2300 }); assert(!r.text, r.text); d.runs = r.runs || d.runs; } const e = ET.pipeStep(h, d, on, ET.fittingById(h, 'd3'), true, { height: 2300 }), c = ET.addPipe(h, { a: 'e', b: 'd3', runs: e.runs }); assert(c.ok, c.text); assert.strictEqual(slant(SH(h)), 0, i + ': ' + RUNS(e.runs)); assert.strictEqual(ET.pipeSkew(h, h.pipes[0]), false);
    for (let k = 0; k < 4; k++) { const was = RUNS(h.pipes[0].runs), pts = h.pipes[0].runs.flatMap(r => r.pts); if (k === 3 || !pts.length) ET.moveFitting(h, 'd3', { room: 'a', on: 'fal', wall: 'a' + (1 + rnd(4)), at: round(rnd(4000)) }); else ET.dragPipePoint(h, h.pipes[0].id, pts[rnd(pts.length)].id, spot()); assert.strictEqual(slant(SH(h)), 0, i + '.' + k + ' ' + on + ': ' + was + ' → ' + RUNS(h.pipes[0].runs)); }
  }
});

// ---- Körök ----
// Minden cső padlón, pont nélkül; a hossza a két szerelvény helyéből adódik
const HP = (id, a, b, x) => ({ id, a, b, runs: [{ on: 'aljzat', pts: [] }], ...x });
const KP = (fittings, pipes) => { const p = ET.newProject(S, ET.TEMPLATES.find(x => x.id === 'lakas1f')); p.home = { ...FH(fittings), pipes }; return p; };
const KF = [FT('e', 'eloszto', { at: 200, height: 1500 }), FT('d1', 'dugalj', { at: 1000 }), FT('d2', 'dugalj', { at: 2000 }), FT('d3', 'dugalj', { at: 3000 }), FT('x', 'doboz', { at: 3500 }), CL('l', 'lampa', 2000, 1500)];
const cid = (p, no) => ET.circuits(p)[no - 1].dev.id, inPipes = (p, R) => Object.fromEntries(Object.entries(R.pipes).map(([k, l]) => [k, l.map(id => R.by[id].no)]));

t('Kör: a csövé az elosztótól a szerelvényig vezető útból; a közös csőben több kör, a körüljárás véget ér, az eredmény mindig ugyanaz', () => {
  const p = KP(copy(KF), [HP('p1', 'e', 'd1'), HP('p2', 'd1', 'd2'), HP('p3', 'd2', 'd3'), HP('p4', 'd3', 'd1'), HP('p5', 'd2', 'd2')]), was = JSON.stringify(p); let R = ET.homeCircuits(p);
  assert.deepStrictEqual([R.on, R.off, JSON.stringify(p) === was], [false, ['d1', 'd2', 'd3', 'l'], true]); assert(Object.values(R.pipes).every(l => !l.length));
  ET.assignCircuit(p, ['d1', 'd3'], cid(p, 4)); ET.assignCircuit(p, ['d2'], cid(p, 3)); const kept = JSON.stringify(p); R = ET.homeCircuits(p);
  assert.deepStrictEqual(inPipes(p, R), { p1: [3, 4], p2: [3], p3: [], p4: [4], p5: [] }); assert.deepStrictEqual(R.by[cid(p, 4)].pipes, ['p1', 'p4']); assert.deepStrictEqual(R.fits.d1.through, [cid(p, 3), cid(p, 4)]); assert.deepStrictEqual([R.off, R.far], [['l'], ['l']]); assert.strictEqual(JSON.stringify(p), kept, 'a számítás nem módosít');
  for (let i = 0; i < 3; i++) assert.strictEqual(JSON.stringify(ET.homeCircuits(copy(p))), JSON.stringify(R));
  // a fordítva rajzolt csövek ugyanazt adják; két egyforma hosszú közül a korábban rajzolt a köré
  p.home.pipes.forEach(c => { [c.a, c.b] = [c.b, c.a]; }); assert.deepStrictEqual(inPipes(p, ET.homeCircuits(p)), { p1: [3, 4], p2: [3], p3: [], p4: [4], p5: [] }); p.home.pipes.unshift(HP('p0', 'e', 'd1')); assert.deepStrictEqual([inPipes(p, ET.homeCircuits(p)).p0, inPipes(p, ET.homeCircuits(p)).p1], [[3, 4], []]);
});

t('Kör: az el nem érhető és a kör nélküli szerelvény külön jelzés; a dobozon átmegy, neki nem kell; elosztó nélkül sincs hiba', () => {
  const p = KP(copy(KF), [HP('p1', 'e', 'x'), HP('p2', 'x', 'd1'), HP('p3', 'd2', 'd3')]); ET.assignCircuit(p, ['d1', 'd2'], cid(p, 3)); let R = ET.homeCircuits(p);
  assert.deepStrictEqual(inPipes(p, R), { p1: [3], p2: [3], p3: [] }); assert.deepStrictEqual([R.off, R.far, R.fits.x.through, R.fits.d1.reach, R.fits.d2.reach], [['d3', 'l'], ['d2', 'd3', 'l'], [cid(p, 3)], true, false]);
  assert(!ET.takesCircuit(p.home.fittings[0]) && ET.takesCircuit(p.home.fittings[4]) && !ET.needsCircuit(p.home.fittings[4]));
  p.home.pipes.push(HP('rossz', 'e', 'nincs')); p.home.fittings.shift(); p.home.pipes.shift(); R = ET.homeCircuits(p); assert.strictEqual(R.board, null); assert(R.far.includes('d1')); delete p.home.pipes; assert(ET.homeCircuits(p).on); delete p.home; assert(!ET.homeCircuits(p).on);
});

t('Kör: hozzárendelni csak meglévőt lehet, elosztóhoz nem; a szín más kör törlésekor és új körnél is marad, a törölt köré a „nincs” állapot', () => {
  const p = KP(copy(KF), []), clean = JSON.stringify(p); assert.strictEqual(ET.assignCircuit(p, ['d1'], 'nincs'), 0); assert.strictEqual(ET.assignCircuit(p, ['e'], cid(p, 1)), 0); assert.strictEqual(ET.assignCircuit(p, ['d1'], null), 0); assert.strictEqual(JSON.stringify(p), clean);
  assert.strictEqual(ET.assignCircuit(p, ['d1', 'd2'], cid(p, 3)), 2); assert.strictEqual(ET.assignCircuit(p, ['d1', 'd2'], cid(p, 3)), 0); ET.assignCircuit(p, ['d3'], cid(p, 4)); const col = ET.circuitColors(p), ids = Object.keys(col), gone = cid(p, 3); assert.strictEqual(new Set(Object.values(col)).size, ids.length, 'nyolc körnek nyolc színe');
  ET.removeDevice(p, gone); ET.keepCircuitColors(p); let now = ET.circuitColors(p); assert(!(gone in now)); ids.filter(id => id !== gone).forEach(id => assert.strictEqual(now[id], col[id])); let R = ET.homeCircuits(p); assert.deepStrictEqual([R.fits.d1, R.on, R.off], [{ circuit: null, gone: true, reach: false, through: [] }, true, ['d1', 'd2', 'l']]); assert.strictEqual(p.home.fittings[1].circuit, gone, 'a visszavonáshoz és a jelzéshez megmarad');
  const dev = ET.newDevice('mcb', S, '1F'); assert(ET.addDevice(p, dev, null).ok); ET.keepCircuitColors(p); assert.strictEqual(ET.circuitColors(p)[dev.id], col[gone], 'a felszabadult szín'); Object.keys(now).forEach(id => assert.strictEqual(ET.circuitColors(p)[id], now[id]));
  // megnyitás után ugyanaz; hibás színadattal is
  const back = ET.normalize(copy(p), S); assert.deepStrictEqual(back.home, p.home); assert.deepStrictEqual(ET.circuitColors(back), ET.circuitColors(p)); [null, 5, 'x', { [dev.id]: 'a' }, { [dev.id]: -1 }, { [dev.id]: 1.5 }].forEach(bad => { back.home.colors = bad; assert(Object.values(ET.circuitColors(back)).every(v => v >= 0 && v < ET.CIRCUIT_COLORS && v % 1 === 0)); });
  // az utolsó hozzárendelés törlésével nem marad nyoma
  const q = KP(copy(KF), []), was = JSON.stringify(q); ET.assignCircuit(q, ['d1'], cid(q, 1)); assert(q.home.colors); ET.assignCircuit(q, ['d1'], null); assert.strictEqual(JSON.stringify(q), was);
});

t('Kör: az ajánlat a csővel hozzákötött szomszédé, dobozon át is, az elosztón túl nem; magától nem rendel hozzá', () => {
  const p = KP(copy(KF), [HP('p1', 'e', 'd1'), HP('p2', 'd1', 'x'), HP('p3', 'x', 'd2'), HP('p4', 'e', 'd3'), HP('p5', 'x', 'd1')]), was = JSON.stringify(p); assert.deepStrictEqual(ET.circuitOffers(p, 'd2'), []); assert.strictEqual(JSON.stringify(p), was);
  ET.assignCircuit(p, ['d1'], cid(p, 4)); ET.assignCircuit(p, ['d3'], cid(p, 3)); assert.deepStrictEqual(ET.circuitOffers(p, 'd2'), [cid(p, 4)]); assert.deepStrictEqual(ET.circuitOffers(p, 'l'), []); ET.removeDevice(p, cid(p, 4)); assert.deepStrictEqual(ET.circuitOffers(p, 'd2'), []);
});

t('Kör: az ellenőrzés és az anyaglista nem változik a hozzárendeléstől; a hozzárendelés nélküli terv megnyitva változatlan', () => {
  const p = KP(copy(KF), [HP('p1', 'e', 'd1', { size: 20 })]), an = JSON.stringify(ET.analyze(p, S)), bom = JSON.stringify(ET.bom(p, S)); assert.deepStrictEqual(ET.normalize(copy(p), S).home, p.home); assert(!('colors' in ET.normalize(copy(p), S).home));
  ET.assignCircuit(p, ['d1', 'd2', 'l'], cid(p, 2)); assert.strictEqual(JSON.stringify(ET.analyze(p, S)), an); assert.strictEqual(JSON.stringify(ET.bom(p, S)), bom);
});

t('Fali cső részének tolása (3D): vízszintes fel-le, függőleges oldalra, sarkon át is 90 fokban; szerelvénynél sarok kerül be; másik út körbe a falon', () => {
  const mk = (b, ...pts) => PH([PP('p', 'e', b, RN('fal', ...pts))]), ok = h => { const s = SH(h); assert.deepStrictEqual([codesOf(s), slant(s)], ['', 0], RUNS(h.pipes[0].runs)); }, z = h => h.pipes[0].runs[0].pts.map(q => q.height), leg = (h, flat) => SH(h).legs.find(g => g.on === 'fal' && (flat ? g.from.z === g.to.z && g.len > 1 : g.from.z !== g.to.z));
  let h = mk('d1', WP('1', 'a1', 500, 2300), WP('2', 'a1', 4500, 2300)), f = leg(h, true), was = copy(h); assert(ET.pipeWallLine(h, h.pipes[0], f.slot).flat); assert(ET.dragPipeWall(h, 'p', f.slot, { height: 2000 }).ok); assert(z(h).every(v => v === 2000), z(h).join()); ok(h);
  assert.strictEqual(ET.dragPipeWall(h, 'p', f.slot, { height: 99999 }).ok, false); h = copy(was); const o = ET.pipeOther(h, 'p'); assert(o && ET.turnPipe(h, 'p', o).ok); ok(h); assert.notStrictEqual(RUNS(h.pipes[0].runs), RUNS(was.pipes[0].runs));
  h = copy(was); f = leg(h, false); const l = ET.pipeWallLine(h, h.pipes[0], f.slot); assert.strictEqual(l.flat, false); const s = SH(h).legs.find(g => g === f) || f, r = ET.dragPipeWall(h, 'p', f.slot, { x: f.from.x + 200, y: f.from.y + 200 }); assert(r.ok, r.text); ok(h);
});

t('Cső egyenes részének tolása: csak merőlegesen, a szomszédos részek hossza követi; szerelvénynél sarok kerül be; falban, átlósan és szobán kívülre nem megy', () => {
  const mk = (on, ...pts) => PH([{ ...PP('p', 'e', 'd1', RN(on, ...pts)), way: 'derek' }]), txt = h => RUNS(h.pipes[0].runs), ok = h => { const s = SH(h); assert.deepStrictEqual([codesOf(s), slant(s), new Set(h.pipes[0].runs[0].pts.map(q => q.id)).size], ['', 0, h.pipes[0].runs[0].pts.length], txt(h)); };
  for (const on of ['fodem', 'aljzat']) {
    const U = () => mk(on, SP('1', 500, 2000), SP('2', 4500, 2000)), go = (h, i, at) => ET.dragPipeLine(h, 'p', { run: 0, i }, on, at);
    let h = U(); assert.strictEqual(ET.pipeLine(h, h.pipes[0], { run: 0, i: 1 }, on).axis, 'x'); assert(go(h, 1, 3000).ok); assert.strictEqual(txt(h), on + ' a@500,3000 a@4500,3000'); assert.deepStrictEqual(h.pipes[0].runs[0].pts.map(q => q.id), ['1', '2']); ok(h);
    h = U(); assert(go(h, 0, 1000).ok); assert.strictEqual(txt(h), on + ' a@1000,0 a@1000,2000 a@4500,2000', 'a szerelvénynél sarok'); ok(h);
    h = U(); assert(go(h, 2, 4000).ok); assert.strictEqual(txt(h), on + ' a@500,2000 a@4000,2000 a@4000,0'); ok(h);
    h = mk(on); assert(go(h, 0, 1500).ok); assert.strictEqual(txt(h), on + ' a@500,1500 a@4500,1500', 'két szerelvény között egyenesen'); ok(h);
    h = mk(on, SP('1', 500, 2000), SP('k', 2000, 2000), SP('2', 4500, 2000)); assert(go(h, 1, 3000).ok); assert.strictEqual(txt(h), on + ' a@500,3000 a@2000,3000 a@4500,3000', 'a rajta lévő pont is megy'); ok(h);
    h = U(); const was = JSON.stringify(h); assert.strictEqual(go(h, 1, 9000).ok, false); assert.strictEqual(JSON.stringify(h), was, 'szobán kívül nem változik');
    h = PH([PP('p', 'e', 'd3', RN(on, SP('1', 1500, 2000), SP('2', 3000, 3000)))]); assert.strictEqual(go(h, 1, 2500).ok, false, 'átlós');
  }
  const h = PH([PP('p', 'e', 'd1', RN('fal', WP('1', 'a1', 500, 2300), WP('2', 'a1', 4500, 2300)))]); assert.strictEqual(ET.pipeLine(h, h.pipes[0], { run: 0, i: 1 }, 'fal'), null); assert.strictEqual(ET.dragPipeLine(h, 'p', { run: 0, i: 1 }, 'fal', 500).ok, false);
});

// ---- Válaszfal a házon belül ----
{
  const RM = (id, name, sizes, turns, openings = [], at = { x: 0, y: 0, rot: 0 }) => ({ id, name, height: 2700, level: 0, walls: sizes.map((len, i) => ({ id: id + (i + 1), len, turn: turns && turns[i] === 'b' ? 'bal' : 'jobb' })), openings, at });
  const HOUSE8 = (more = {}) => ({ rooms: [RM('h', 'Ház', [8000, 6500, 8000, 6500])], thick: 120, ...more }), LH = () => ({ rooms: [RM('l', 'L ház', [8000, 3000, 5000, 3000, 3000, 6000], 'jjbjjj')], thick: 100 });
  const LAY = h => ET.homeLayout(h.rooms, h.links), areaOf = (h, id) => ET.roomShape(h.rooms.find(r => r.id === id)).area, lens = r => r.walls.map(w => w.len), by = (h, id) => h.rooms.find(r => r.id === id);
  const clean = h => { const l = LAY(h); assert.deepStrictEqual(l.issues.filter(e => e.level === 'error' || e.code === 'atfed'), []); h.rooms.forEach(r => assert.strictEqual(ET.roomShape(r).error, null)); assert.strictEqual(JSON.stringify(ET.normalize(copy(plan(h)), S).home), JSON.stringify(h), 'mentés után ugyanaz'); return l; };
  const boxOf = h => { const p = LAY(h).rooms.flatMap(it => it.shape.corners.map(c => [it.x + c.x, it.y + c.y])); return [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))]; };
  const pt = (x, y) => ({ x, y }), line = (...p) => ({ line: p.map(q => pt(...q)) }), region = (...p) => ({ region: p.map(q => pt(...q)) });
  // minden szerelvény, nyílás és csőpont helye a rajzon
  const spots = h => { const l = LAY(h), it = id => l.rooms.find(x => x.room.id === id), W = (id, wall, at) => { const p = ET.fittingPlace(it(id), { on: 'fal', wall, at }); return [p.x, p.y]; }, o = {}; ET.fittings(h).forEach(f => { const p = ET.fittingPlace(it(f.room), f); o[f.id] = [p.x, p.y]; }); h.rooms.forEach(r => r.openings.forEach(x => { o[x.id] = [...W(r.id, x.wall, x.left), ...W(r.id, x.wall, x.left + x.width)]; }));
    (h.pipes || []).forEach(c => { const s = ET.pipeShape(h, c, l); o[c.id] = [s.len, s.path]; }); return o; };
  const cut = (h, id, c, t) => { const r = ET.splitRoom(h, id, c, t); assert(r.ok, r.text); return r; };

  t('Válaszfal, egyenes: faltól falig kettéosztja a szobát; a vonal a kisebbik szoba falsíkja, a két terület és a fal együtt az eredeti', () => {
    const h = HOUSE8(), r = cut(h, 'h', line([3000, 0], [3000, 6500])); assert.strictEqual(h.rooms.length, 2); assert.deepStrictEqual([areaOf(h, r.room), areaOf(h, 'h'), r.plan.wall], [3000 * 6500, 4880 * 6500, 120 * 6500]); assert.strictEqual(areaOf(h, r.room) + areaOf(h, 'h') + r.plan.wall, 52e6);
    assert.deepStrictEqual([by(h, 'h').name, by(h, r.room).name, by(h, r.room).height], ['Ház', '', 2700]); assert.deepStrictEqual(boxOf(h), [0, 0, 8000, 6500]); clean(h); const c = ET.wallContacts(LAY(h)); assert.deepStrictEqual(c.map(x => [x.gap, x.lo, x.hi]), [[120, 0, 6500]]);
    const marked = h.rooms.map(x => x.walls.filter(w => w.valasz)); assert.deepStrictEqual(marked.map(l => l.length), [1, 1]); assert.strictEqual(marked[0][0].valasz, marked[1][0].valasz);
    const g = HOUSE8(); cut(g, 'h', line([8000, 2500], [0, 2500])); assert.deepStrictEqual(boxOf(g), [0, 0, 8000, 6500]); clean(g); // a másik irányból húzva is
    const u = HOUSE8({ thick: undefined }); delete u.thick; cut(u, 'h', line([3000, 0], [3000, 6500])); assert.strictEqual(u.rooms.reduce((s, x) => s + ET.roomShape(x).area, 0), 52e6); assert.deepStrictEqual(LAY(u).issues.map(e => e.code), ['vastagsag'], 'ismeretlen vastagság: csak kérdezi'); assert(!('thick' in u));
  });

  t('Válaszfal, L: két fal egy sarokszobát választ le, plusz fal nélkül; több törés is; a válaszfaltól újabb indulhat', () => {
    const h = HOUSE8(), r = cut(h, 'h', line([0, 2000], [3600, 2000], [3600, 0])); assert.strictEqual(areaOf(h, r.room), 7.2e6); assert.deepStrictEqual(lens(by(h, r.room)).slice().sort(), [2000, 2000, 3600, 3600]); assert.strictEqual(by(h, 'h').walls.length, 6); assert.strictEqual(r.plan.wall, 120 * (3600 + 2000 + 120)); assert.strictEqual(areaOf(h, 'h') + 7.2e6 + r.plan.wall, 52e6);
    assert.deepStrictEqual(boxOf(h), [0, 0, 8000, 6500]); clean(h); assert.deepStrictEqual(h.rooms.map(x => x.walls.filter(w => w.valasz).length), [2, 2]);
    const z = HOUSE8(); const q = cut(z, 'h', line([2000, 0], [2000, 3000], [5000, 3000], [5000, 6500])); clean(z); assert.strictEqual(ET.roomShape(by(z, q.room)).area + areaOf(z, 'h') + q.plan.wall, 52e6); assert.strictEqual(q.plan.wall, 120 * (3000 + 3000 + 3500));
    cut(h, 'h', line([3720, 1000], [8000, 1000])); assert.strictEqual(h.rooms.length, 3, 'a válaszfaltól is indulhat a következő'); clean(h);
  });

  t('Válaszfal L alakú szobában: a nyaknál, a beugró sarokhoz igazítva is; a külső falak a helyükön', () => {
    for (const [c, small] of [[line([3000, 3000], [3000, 0]), 3000 * 6000], [line([3000, 3000], [0, 3000]), 9e6], [line([0, 4000], [3000, 4000]), 6e6], [line([5000, 3000], [5000, 0]), 9e6]]) {
      const h = LH(), was = areaOf(h, 'l'), r = cut(h, 'l', c); assert.strictEqual(was, 33e6); const all = areaOf(h, r.room) + areaOf(h, 'l') + r.plan.wall; assert.strictEqual(all, was); assert(Math.abs(areaOf(h, r.room) - small) <= 3e6, String(areaOf(h, r.room))); assert.deepStrictEqual(boxOf(h), [0, 0, 8000, 6000]); clean(h);
      const w = h.rooms.flatMap(x => x.walls).find(x => x.valasz), back = ET.mergeRooms(h, w.id, h.rooms.find(x => !x.walls.includes(w)).id); assert(back.ok, back.text); assert.deepStrictEqual([h.rooms.length, areaOf(h, h.rooms[0].id)], [1, was]); assert.strictEqual(h.rooms[0].walls.length, 6); clean(h);
    }
  });

  const FULL = () => { const D = (id, wall, left, type = 'ajto', width = 900) => ({ id, type, wall, left, width, height: 2100, ...(type === 'ablak' ? { sill: 900 } : { hinge: 'bal', swing: 'be' }) });
    const h = { rooms: [RM('h', 'Ház', [8000, 6500, 8000, 6500], null, [D('o1', 'h1', 500, 'ablak', 1200), D('o2', 'h1', 5000, 'ablak', 1500), D('o3', 'h3', 1000), D('o4', 'h4', 3000)]), RM('k', 'Kamra', [2000, 6500, 2000, 6500], null, [{ ...D('o5', 'k4', 1000), hinge: null, swing: null }], { x: 8120, y: 0, rot: 0 })], thick: 120,
      fittings: [FT('e', 'eloszto', { room: 'h', wall: 'h1', at: 2500, height: 1500 }), FT('a', 'dugalj', { room: 'h', wall: 'h1', at: 4000 }), FT('b', 'dugalj', { room: 'h', wall: 'h3', at: 7000 }), FT('c', 'dugalj', { room: 'h', wall: 'h2', at: 2000 }), FT('m', 'lampa', { room: 'h', on: 'mennyezet', x: 1500, y: 3000 }), FT('n', 'lampa', { room: 'h', on: 'mennyezet', x: 6000, y: 3000 })],
      pipes: [{ id: 'p1', a: 'e', b: 'a', runs: [{ on: 'fal', pts: [{ id: 'q1', room: 'h', wall: 'h1', at: 2500, height: 2300 }, { id: 'q2', room: 'h', wall: 'h1', at: 4000, height: 2300 }] }] }, { id: 'p2', a: 'e', b: 'c', runs: [{ on: 'aljzat', pts: [{ id: 'q3', room: 'h', x: 2500, y: 2000 }, { id: 'q4', room: 'h', x: 6000, y: 2000 }] }], way: 'derek' }, { id: 'p3', a: 'm', b: 'n', runs: [{ on: 'fodem', pts: [{ id: 'q5', room: 'h', x: 3050, y: 3000 }] }] }, { id: 'p4', a: 'e', b: 'b', runs: [{ on: 'fal', pts: [{ id: 'q6', room: 'h', wall: 'h1', at: 0, height: 2300 }, { id: 'q7', room: 'h', wall: 'h4', at: 0, height: 2300 }, { id: 'q8', room: 'h', wall: 'h3', at: 7000, height: 2300 }] }] }] };
    ET.fixHome({ home: h }); return h; };

  t('Válaszfal: nyílás, szerelvény és cső a jó szobához kerül, a helye és a hossza nem változik; egyesítés után minden a régi', () => {
    for (const c of [line([3000, 0], [3000, 6500]), line([3000, 0], [3000, 4500], [8000, 4500]), region([3000, 0], [8000, 0], [8000, 4500], [3000, 4500])]) for (const thick of [120, 0]) {
      const h = FULL(), start = copy(h), was = spots(h), r = cut(h, 'h', c, thick); clean(h); const now = spots(h); for (const k in was) if (k[0] !== 'p') assert.deepStrictEqual(now[k], was[k], k); else assert.strictEqual(now[k][0], was[k][0], k + ' hossza');
      const l = LAY(h); ET.fittings(h).forEach(f => { const it = l.rooms.find(x => x.room.id === f.room), p = ET.fittingPlace(it, f); assert(ET.insideRoom(it.shape, p.x - it.x, p.y - it.y), f.id); assert.deepStrictEqual(ET.fittingIssues(h, f).filter(e => e.level === 'error'), []); });
      assert.strictEqual(new Set(h.fittings.map(f => f.room)).size, 2); assert.deepStrictEqual(by(h, 'k'), start.rooms[1]);
      const w = by(h, r.fresh).walls.find(x => x.valasz), m = ET.mergeRooms(h, w.id, 'h'); assert(m.ok); assert.deepStrictEqual([m.lost.openings, m.lost.fittings, m.lost.pipes], [[], [], []]); const back = spots(h); for (const k in was) assert.deepStrictEqual(k[0] === 'p' ? back[k][0] : back[k], k[0] === 'p' ? was[k][0] : was[k], k); assert.deepStrictEqual(lens(by(h, 'h')), [8000, 6500, 8000, 6500]); clean(h);
    }
  });

  t('Válaszfal nyíláson, szerelvényen vagy csőponton nem megy át: megmondja, és semmi nem változik', () => {
    for (const [c, code, word] of [[line([5500, 0], [5500, 6500]), 'nyilas', 'ablakon'], [line([6550, 0], [6550, 6500]), 'nyilas', 'ablakon'], [line([4100, 0], [4100, 3000], [8000, 3000]), 'szerelveny', 'dugalj'], [line([1450, 0], [1450, 6500]), 'nyilas', 'ablakon'], [line([2450, 0], [2450, 6500]), 'szerelveny', 'elosztó'], [line([0, 2900], [8000, 2900]), 'nyilas', 'ajtón']]) {
      const h = FULL(), was = JSON.stringify(h), r = ET.splitRoom(h, 'h', c); assert.strictEqual(r.ok, false); assert(r.text.includes(word), r.text); assert.strictEqual(r.code, code, r.text); assert.strictEqual(JSON.stringify(h), was);
    }
    const h = HOUSE8(), was = JSON.stringify(h); for (const [c, code] of [[line([3000, 0], [3000, 3000]), 'nemer'], [region([1000, 1000], [3000, 1000], [3000, 3000], [1000, 3000]), 'belso'], [region([0, 0], [8000, 0], [8000, 6500], [0, 6500]), 'egesz'], [line([100, 0], [100, 6500]), 'keskeny'], [line([4000, 0], [4000, 100], [8000, 100]), 'keskeny']]) { const r = ET.splitRoom(h, 'h', c); assert.deepStrictEqual([r.ok, r.code, !!r.text], [false, code, true]); assert.strictEqual(JSON.stringify(h), was); }
  });

  t('Válaszfal, rajzolt alak: a falhoz érő téglalap pontosan akkora szoba lesz; a szélesebb maradék az eredeti; átérő sávnál három szoba', () => {
    let h = HOUSE8(), r = cut(h, 'h', region([0, 0], [3600, 0], [3600, 2000], [0, 2000])); assert.deepStrictEqual([areaOf(h, r.room), by(h, 'h').walls.length], [7.2e6, 6]); clean(h);
    h = HOUSE8(); r = cut(h, 'h', region([2000, 0], [4000, 0], [4000, 1500], [2000, 1500])); assert.strictEqual(areaOf(h, r.room), 3e6); assert.strictEqual(by(h, 'h').walls.length, 8); clean(h); assert.strictEqual(new Set(h.rooms.flatMap(x => x.walls.map(w => w.id))).size, 12);
    h = HOUSE8(); r = cut(h, 'h', region([0, 0], [6000, 0], [6000, 6500], [0, 6500])); assert.deepStrictEqual([r.room, areaOf(h, 'h'), areaOf(h, r.fresh)], ['h', 39e6, 1880 * 6500]); clean(h);
    h = HOUSE8(); r = cut(h, 'h', region([3000, 0], [4000, 0], [4000, 6500], [3000, 6500])); assert.strictEqual(h.rooms.length, 3); clean(h); assert.strictEqual(h.rooms.reduce((s, x) => s + ET.roomShape(x).area, 0) + r.plan.wall, 52e6);
    const l = LAY(HOUSE8()); assert.strictEqual(ET.regionRoom(l, [pt(7000, 0), pt(9000, 0), pt(9000, 1000), pt(7000, 1000)]), null, 'félig kint: önálló szoba'); assert.strictEqual(ET.regionRoom(l, [pt(5000, 0), pt(8100, 0), pt(8100, 1000), pt(5000, 1000)]), 'h');
  });

  t('Válaszfal tolása: mindkét szoba követi, a külső falak, a nyílások és a szerelvények a helyükön; T alakú csatlakozásnál mindhárom szoba', () => {
    const h = FULL(), r = cut(h, 'h', line([3000, 0], [3000, 6500])), w = by(h, r.room).walls.find(x => x.valasz), was = spots(h); assert.strictEqual(ET.moveWall(h, r.room, w.id, 300), 300); clean(h); assert.deepStrictEqual([areaOf(h, r.room), areaOf(h, 'h')], [3300 * 6500, 4580 * 6500]); assert.deepStrictEqual(boxOf(h), [0, 0, 10120, 6500]); const now = spots(h); for (const k in was) if (k[0] !== 'p') assert.deepStrictEqual(now[k], was[k], k);
    // a külső fali dugaljra nem állhat rá: előtte áll meg, de át lehet tolni rajta, és akkor a másik szobáé lesz
    assert.strictEqual(ET.moveWall(h, r.room, w.id, 650), 550); clean(h); assert.strictEqual(by(h, 'h').walls.some(x => x.id === h.fittings[1].wall), true); assert.strictEqual(ET.moveWall(h, r.room, w.id, 200), 200); assert.strictEqual(h.fittings[1].room, r.room); clean(h); assert.strictEqual(ET.moveWall(h, r.room, w.id, -1050), -1050); clean(h);
    const g = HOUSE8(), a = cut(g, 'h', line([0, 3000], [8000, 3000])), b = cut(g, a.room, line([4000, 0], [4000, 3000])), m = by(g, 'h').walls.find(x => x.valasz); assert.strictEqual(g.rooms.length, 3); clean(g); assert.strictEqual(ET.moveWall(g, 'h', m.id, 500), 500); clean(g); assert.strictEqual(areaOf(g, 'h'), 8000 * 3880); assert.strictEqual(ET.wallContacts(LAY(g)).every(c => c.gap === 120), true); assert.deepStrictEqual(boxOf(g), [0, 0, 8000, 6500]);
    const v = by(g, b.fresh).walls.find(x => x.valasz && x.valasz !== m.valasz); assert.strictEqual(Math.abs(ET.moveWall(g, b.fresh, v.id, 250)), 250); clean(g); assert.strictEqual(ET.wallContacts(LAY(g)).every(c => c.gap === 120), true);
  });

  t('Válaszfal egy vonalban a ház falával: tolásnál beugró sarok keletkezik, visszatolva eltűnik', () => {
    const h = LH(), r = cut(h, 'l', line([0, 3000], [3000, 3000])), n = h.rooms.map(x => x.walls.length).join(), key = h.rooms.flatMap(x => x.walls).find(w => w.valasz), room = h.rooms.find(x => x.walls.includes(key)); clean(h);
    for (const d of [400, -400, -300, 300]) { const id = h.rooms.flatMap(x => x.walls).find(w => w.valasz === key.valasz), q = h.rooms.find(x => x.walls.includes(id)); assert.strictEqual(ET.moveSplit(h, id.id, d), d); clean(h); assert.deepStrictEqual(boxOf(h), [0, 0, 8000, 6000]); assert(ET.wallContacts(LAY(h)).every(c => c.gap === 100)); } assert.strictEqual(h.rooms.map(x => x.walls.length).join(), n);
  });

  t('Válaszfal vastagsága: utólag megadva a nagyobbik oldalból jön le, a külső falak maradnak; közös ajtóval is', () => {
    for (const c of [line([3000, 0], [3000, 6500]), line([0, 2000], [3600, 2000], [3600, 0])]) {
      const h = HOUSE8(); delete h.thick; const r = cut(h, 'h', c), w = by(h, r.room).walls.find(x => x.valasz), small = areaOf(h, r.room); const p = ET.newOpening(by(h, r.room), { type: 'ajto', wall: w.id, left: 500, width: 900, height: 2100 }); by(h, r.room).openings.push(p); assert(ET.linkAcross(h, p.id)); assert.strictEqual(h.links[0].thick, null);
      for (const mm of [100, 150, 120]) { assert(ET.setSplitThick(h, w.id, mm).ok); clean(h); assert.strictEqual(areaOf(h, r.room), small); assert.deepStrictEqual([h.thick, h.links[0].thick], [mm, mm]); assert.deepStrictEqual(boxOf(h), [0, 0, 8000, 6500]); assert(ET.wallContacts(LAY(h)).every(x => x.gap === mm)); assert(LAY(h).doors[0].joined); }
      const o = by(h, r.room).openings[0].left; assert(ET.moveSplit(h, w.id, 200) === 200); clean(h); assert(LAY(h).doors[0].joined); assert.deepStrictEqual(boxOf(h), [0, 0, 8000, 6500]);
      const m = ET.mergeRooms(h, w.id, 'h'); assert(m.ok); assert.deepStrictEqual([m.lost.openings.length, h.links.length, areaOf(h, 'h')], [2, 0, 52e6]); clean(h);
    }
  });

  t('Válaszfal, régi terv változatlan; hibás jelölés nem marad; a szoba másolata nem része a válaszfalnak; együtt mozog a ház', () => {
    const old = opened(HOME()); assert(!JSON.stringify(old.home).includes('valasz')); const h = HOUSE8(), r = cut(h, 'h', line([3000, 0], [3000, 6500])); const bad = copy(h); bad.rooms[0].walls[0].valasz = 5; bad.rooms[0].walls[1].valasz = 'x'; const o = opened(bad).home; assert(!('valasz' in o.rooms[0].walls[0]));
    assert(!JSON.stringify(ET.copyRoom(by(h, r.room))).includes('valasz')); ET.moveRooms(h, 'h', 500, -300); assert.deepStrictEqual(boxOf(h), [500, -300, 8500, 6200]); clean(h);
  });

  t('Válaszfal: kézi igazítással hozzákötött szomszéd a helyén marad', () => {
    for (const end of ['bal', 'jobb']) { const h = HOUSE8(); h.rooms.push(RM('k', 'Kamra', [2000, 3000, 2000, 3000], null, [], { x: 8120, y: 1000, rot: 0 })); ET.linkWalls(h, { a: 'h2', b: 'k4', end, shift: end === 'bal' ? 1000 : -2500, thick: 120 }); const P = () => { const it = LAY(h).rooms.find(x => x.room.id === 'k'); return [it.x, it.y]; }; assert.deepStrictEqual(P(), [8120, 1000]); const r = cut(h, 'h', line([0, 2500], [8000, 2500])); assert.deepStrictEqual(P(), [8120, 1000]); clean(h); const w = by(h, r.room).walls.find(x => x.valasz); assert(ET.mergeRooms(h, w.id, 'h').ok); assert.deepStrictEqual(P(), [8120, 1000]); clean(h); }
  });

  t('Válaszfal, 600 véletlen eset: érvényes szobák, egyező terület, mozdulatlan elemek, visszaegyesíthető', () => {
    let seed = 7, done = 0; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); }, g = (lo, hi) => Math.round((lo + rnd(hi - lo)) / 50) * 50;
    for (let i = 0; i < 600; i++) {
      const h = i % 3 ? HOUSE8() : LH(); h.rooms[0].at = { x: g(-3000, 3000), y: g(-3000, 3000), rot: rnd(4) }; const id = h.rooms[0].id, it = LAY(h).rooms[0], W = it.shape.walls; h.fittings = [0, 1, 2, 3].map(k => { const w = W[rnd(W.length)]; return ET.newFitting(h, { kind: 'dugalj', room: id, on: 'fal', wall: w.id, at: g(0, w.len) }); });
      const w = W[rnd(W.length)], at = g(300, w.len - 300), a = { x: it.x + w.from.x + w.dir.x * at, y: it.y + w.from.y + w.dir.y * at }, k = w.inside.x ? 'x' : 'y', lay = LAY(h); let pts = [a]; const ray = ET.cutRay(lay, id, a, k, w.inside[k]); assert(ray); if (rnd(2)) pts.push({ ...a, [k]: ray.at }); else { const c = { ...a, [k]: a[k] + w.inside[k] * g(300, Math.abs(ray.at - a[k]) - 300) }, u = k === 'x' ? 'y' : 'x', q = ET.cutRay(lay, id, c, u, rnd(2) ? 1 : -1); pts.push(c, { ...c, [u]: q ? q.at : c[u] }); }
      const was = JSON.stringify(h), pos = spots(h), full = it.shape.area, b0 = boxOf(h), r = ET.splitRoom(h, id, { line: pts }); if (!r.ok) { assert.strictEqual(JSON.stringify(h), was); continue; } done++; clean(h); assert.strictEqual(h.rooms.reduce((s, x) => s + ET.roomShape(x).area, 0) + r.plan.wall, full); assert.deepStrictEqual(spots(h), pos); assert.deepStrictEqual(boxOf(h), b0);
      const m = by(h, r.fresh).walls.find(x => x.valasz) || by(h, id).walls.find(x => x.valasz), own = h.rooms.find(x => x.walls.includes(m)); ET.moveSplit(h, m.id, g(-600, 600)); clean(h); assert.deepStrictEqual(boxOf(h), b0); assert.deepStrictEqual(ET.fittings(h).filter(f => pos[f.id]).length, 4); assert.deepStrictEqual(spots(h), pos);
      const key = h.rooms.flatMap(x => x.walls).find(x => x.valasz), from = h.rooms.find(x => x.walls.includes(key)), z = ET.mergeRooms(h, key.id, h.rooms.find(x => x !== from).id); assert(z.ok, z.text); assert.strictEqual(ET.roomShape(h.rooms[0]).area, full); clean(h);
    } assert(done > 240, String(done));
  });
}

t('Szobában lévő pont a beugró sarok vonalában: a mennyezeti elem ott is a szobában van', () => {
  // L alakú szoba: a bal alsó 2000 x 2600 mm hiányzik; a (2400, 4300) a beugró sarokkal egy magasságban van
  const r = { id: 'l', name: '', height: 2700, level: 0, openings: [], walls: [[7900, 'jobb'], [6900, 'jobb'], [5900, 'jobb'], [2600, 'bal'], [2000, 'jobb'], [4300, 'jobb']].map(([len, turn], i) => ({ id: 'l' + i, len, turn })) }, s = ET.roomShape(r);
  assert.strictEqual(s.area, 7900 * 6900 - 2000 * 2600); [[2400, 4300, true], [7000, 4300, true], [1000, 4300, true], [2000, 5000, true], [1000, 4301, false], [-10, 4300, false], [8000, 4300, false], [1900, 6900, false]].forEach(([x, y, want]) => assert.strictEqual(ET.insideRoom(s, x, y), want, x + ', ' + y));
  const h = { rooms: [r], links: [], fittings: [{ id: 'd', kind: 'doboz', room: 'l', on: 'mennyezet', x: 2400, y: 4300, name: '', circuit: null }] }; assert.deepStrictEqual(ET.fittingIssues(h, h.fittings[0]).filter(e => e.level === 'error'), []);
});

// ---- 3D: szerelvény húzása ---- a mozdulat számítása (js/home3d-edit.js)
const DRAG3 = () => ({ rooms: [D('a', 0, 0, 4000, 3000, { openings: [{ id: 'o', type: 'ajto', wall: 'a1', left: 2600, width: 900, height: 2100, hinge: 'bal', swing: 'ki' }] }), D('b', 4120, 0, 3000, 3000), D('c', 0, 3120, 4000, 3000)],
  fittings: [FT('d', 'dugalj', { at: 1003, height: 317 }), FT('k', 'kapcsolo', { at: 2020, height: 1100 }), CL('l', 'lampa', 2000, 1500), FT('n', 'dugalj', { at: 500, height: null }), FT('e', 'eloszto', { wall: 'a4', at: 1500, height: 1500 })] });
const drag3 = (h, id, yaw = -.45, pit = .95, zoom = 1, pan = [0, -1500]) => { // a kép közepe az a szobában: annak a túlsó falai teljesek, az innensők áttetszőek
  const m = ET.home3dHome(h, null), c = ET.home3dCamera(m.box, { yaw, pit, zoom, pan }, 1194, 700), g = ET.home3dGrab(m, h, c, id), at = p => ET.home3dSpot(c, p);
  return { m, c, g, at, by: (dx, dy, snap = true) => ET.home3dAim(g, g.hold[0] + dx, g.hold[1] + dy, snap), to: (p, snap = true) => ET.home3dAim(g, ...at(p), snap) };
};
const where3 = r => r.to.on === 'fal' ? [r.to.room, r.to.wall, r.to.at, r.to.height] : [r.to.room, 'M', r.to.x, r.to.y];

t('3D húzás: oldalra a magasság, fel-le a hely pontosan a régi; az ismeretlen magasság csak magasságban húzva lesz szám', () => {
  const h = DRAG3(), text = JSON.stringify(h); let q = drag3(h, 'd'); assert.deepStrictEqual(where3(q.to([1600, 0, 317])), ['a', 'a1', 1600, 317]); assert.deepStrictEqual(where3(q.to([1800, 0, 340])), ['a', 'a1', 1800, 317], 'kis eltérésnél is a régi');
  q = drag3(h, 'd'); assert.deepStrictEqual(where3(q.to([1003, 0, 1500])), ['a', 'a1', 1003, 1500]); assert.deepStrictEqual(where3(q.to([1020, 0, 1650])), ['a', 'a1', 1003, 1650]); assert.deepStrictEqual(where3(q.to([1700, 0, 1512])), ['a', 'a1', 1700, 1500], 'ferdén mindkettő'); assert.deepStrictEqual(where3(q.by(0, 0)).slice(2), [1003 - 3, 317], 'visszahúzva a magasság megint a régi');
  q = drag3(h, 'd'); q.to([1500, 0, 317]); assert.deepStrictEqual(where3(q.to([2000, 0, -150])).slice(3), [317], 'oldalra húzva a padló vonala alá érve is marad a magasság');
  q = drag3(h, 'n'); assert.deepStrictEqual(where3(q.to([900, 0, 1200])), ['a', 'a1', 900, null]); assert.deepStrictEqual(where3(q.to([4000, 1500, 900])).slice(0, 2).concat(q.to([4000, 1500, 900]).to.height), ['a', 'a2', null], 'másik falon is ismeretlen'); q = drag3(h, 'n'); assert.deepStrictEqual(where3(q.to([500, 0, 2000])), ['a', 'a1', 500, 2000]);
  // mennyezeten: az egyik irányba húzva a másik méret marad
  h.fittings[2].y = 1511; q = drag3(h, 'l'); assert.deepStrictEqual(where3(q.to([2600, 1511, 2700])), ['a', 'M', 2600, 1511]); h.fittings[2].y = 1500; assert.strictEqual(JSON.stringify(h), text, 'a terv érintetlen');
});

t('3D új elem: a fal pontjára kerül, az alapmagasság vonzza; padlóra koppintva a lámpa a pont fölé, a mennyezetre; a dugalj csak falra', () => {
  const h = DRAG3(), text = JSON.stringify(h), q = drag3(h, 'd'), put = (p, what, o = {}) => ET.home3dNew(q.m, h, q.c, ...q.at(p), what, { snap: true, door: 0, ...o }), D1 = { kind: 'dugalj', count: 1 }, base = ET.defaultHeight(h, 'dugalj');
  assert.deepStrictEqual(where3(put([1510, 0, base + 90], D1)), ['a', 'a1', 1500, base], 'alapmagasság'); assert.deepStrictEqual(where3(put([1510, 0, 1810], D1)), ['a', 'a1', 1500, 1800], 'ahová mutat'); assert.deepStrictEqual(where3(put([1514, 0, base + 94], D1, { snap: false })), ['a', 'a1', 1510, base + 90], 'igazodás nélkül 1 cm-es lépés');
  assert.deepStrictEqual(where3(put([5120, 0, 1810], D1)), ['b', 'b1', 1000, 1800]); assert(/falra/.test(put([2000, 600, 0], D1).why)); assert(put([-9000, 0, 0], D1).why);
  const top = drag3(h, 'd', 0, Math.PI / 2), cap = ET.home3dNew(top.m, h, top.c, ...top.at([1500, 60, 0]), D1, { snap: true, door: 0 }); assert.deepStrictEqual([cap.to.wall, cap.to.height], ['a1', base], 'felülről a fal mellé koppintva is falra, alapmagasságon');
  assert.deepStrictEqual(where3(put([1300, 700, 0], { kind: 'lampa' })), ['a', 'M', 1300, 700]); assert.strictEqual(put([1510, 0, 1810], { kind: 'lampa' }).to.on, 'fal');
  assert.deepStrictEqual(put([1510, 0, 1000], { type: 'ablak' }).to, { room: 'a', wall: 'a1', at: 1500 }); assert.strictEqual(JSON.stringify(h), text, 'a terv érintetlen');
});

t('Új kötődoboz a csövezés magasságában: a mennyezet alatt, vagy ahol ott a cső fut; a beírt érték és a már lerakott marad', () => {
  const h = DRAG3(), H = h.rooms[0].height, at = (home, o) => ET.newFitting(home, { kind: 'doboz', room: 'a', on: 'fal', wall: 'a1', at: 1500, ...o }).height; assert.strictEqual(at(h), H - ET.PIPE_BELOW); assert.strictEqual(at({ ...h, below: 450 }), H - 450); assert.strictEqual(at(h, { height: 1200 }), 1200); assert.strictEqual(at(h, { kind: 'egyeb' }), null);
  const none = { ...h, rooms: h.rooms.map(r => ({ ...r, height: null })) }; assert.strictEqual(at(none), null, 'belmagasság nélkül nem talál ki számot'); assert(!('height' in ET.newFitting(h, { kind: 'doboz', room: 'a', on: 'mennyezet', x: 1000, y: 1000 })));
  const base = { rooms: [D('a', 0, 0, 4000, 3000)], fittings: [FT('d', 'dugalj', { at: 500, height: 300 }), FT('k', 'kapcsolo', { at: 3000, height: 1100 }), FT('b', 'doboz', { at: 3800, height: 2000 })], pipes: [{ id: 'p', a: 'd', b: 'k', size: 20, runs: [{ on: 'fal', pts: [{ id: '1', room: 'a', wall: 'a1', at: 500, height: 2250 }, { id: '2', room: 'a', wall: 'a1', at: 3000, height: 2250 }] }] }] };
  assert.strictEqual(at(base), 2250, 'a cső vonalában'); assert.strictEqual(at(base, { at: 3500 }), base.rooms[0].height - ET.PIPE_BELOW, 'ahol nem fut cső'); assert.strictEqual(at(base, { wall: 'a3' }), base.rooms[0].height - ET.PIPE_BELOW);
  const q = drag3(h, 'd'), r = ET.home3dNew(q.m, h, q.c, ...q.at([1510, 0, 900]), { kind: 'doboz' }, { snap: true, door: 0 }); assert.strictEqual(r.to.height, H - ET.PIPE_BELOW, '3D-ben bárhol koppint a falra');
  ET.moveFitting(base, 'b', { at: 1000 }); assert.strictEqual(base.fittings[2].height, 2000, 'a lerakott magassága marad');
});

// Szilveszter képe, 2026-12-28: a lámpától az előszoba falán, majd a külső falon a kamráig, nem a WC és a fürdő felett
t('3D cső a végighúzott vonal szerint: a falakra áll, 90 fokban, reszkető kézzel és négy nézetből is; lámpától, félútig, szabadon', () => {
  const h = ET.HOUSES[0].full(), R = n => h.rooms.find(r => r.name === n), F = (k, n) => h.fittings.find(f => f.kind === k && f.room === R(n).id), d = ET.newFitting(h, { kind: 'dugalj', room: R('Kamra').id, on: 'fal', wall: R('Kamra').walls[2].id, at: 300 }); h.fittings.push(d); const text = JSON.stringify(h), m = ET.home3dHome(h, null), at = f => { const q = m.fittings.find(x => x.id === f.id); return [q.x, q.y, q.z]; };
  const go = (cam, a, b, P) => { const c = ET.home3dCamera(m.box, { yaw: -.45, pit: .95, zoom: 2, pan: [0, 0], ...cam }, 1194, 700), line = [ET.home3dSpot(c, P[0])]; let i = 0; P.slice(1).forEach(q => { const o = line[line.length - 1], s = ET.home3dSpot(c, q); for (let t = 1; t <= 10; t++, i++) line.push([o[0] + (s[0] - o[0]) * t / 10 + 6 * Math.sin(i * 1.7), o[1] + (s[1] - o[1]) * t / 10 + 6 * Math.cos(i * 2.3)]); });
    const ends = { a: a.id, b: b && b.id }, r = ET.home3dRoute(h, m.lay, ends, ET.home3dStroke(m, h, c, line, ends).vias, {}); assert(!r.text, r.text); const s = ET.pipeShape(h, { ...ends, runs: r.runs }, m.lay); if (b) assert.deepStrictEqual(s.issues.filter(x => x.level === 'error'), []); s.legs.forEach(l => assert([l.from.x !== l.to.x, l.from.y !== l.to.y, l.from.z !== l.to.z].filter(Boolean).length <= 1, 'ferde')); return { len: s.len, on: r.runs.map(x => x.on), walls: r.runs.flatMap(x => x.pts.filter(q => q.wall).map(q => q.wall)) }; };
  const L = F('lampa', 'Előszoba'), hall = R('Előszoba').walls, N = F('lampa', 'Nappali');
  [{}, { yaw: .8 }, { yaw: 2.2, pan: [-2000, 3400] }, { pit: 1.4 }].forEach(cam => {
    let r = go(cam, L, d, [at(L), [5600, 7600, 0], [5600, 9150, 0], [6000, 9200, 0], at(d)]); assert.deepStrictEqual([r.on, r.len, r.walls[0], r.walls[r.walls.length - 1]], [['fodem', 'fal'], 6100, hall[1].id, R('Kamra').walls[2].id], JSON.stringify(cam)); assert(!r.walls.includes(R('WC').walls[1].id));
    r = go(cam, F('eloszto', 'Előszoba'), L, [at(F('eloszto', 'Előszoba')), [5600, 6500, 0], [5600, 7350, 0], at(L)]); assert.strictEqual(r.len, 3100);
    r = go(cam, L, null, [at(L), [3700, 7350, 0], [3700, 8900, 0]]); assert.deepStrictEqual([...new Set(r.walls)], [hall[3].id], 'félútig');
    r = go(cam, L, N, [at(L), [4650, 5450, 2700], [4650, 2700, 2700], at(N)]); assert.deepStrictEqual(r.on, ['fodem'], 'két lámpa közt a födémben');
  });
  const e = ET.home3dRoute(h, m.lay, { a: L.id, b: d.id }, [], {}); assert(e.runs || e.text); assert.strictEqual(JSON.stringify(h), text, 'a terv érintetlen');
});

// Szilveszter képe, 2026-12-28: a konyha falán összevissza hurkolódó félkész cső
t('3D félkész cső: a hurok és az oda-vissza rész kimarad; a vonalán visszafelé húzva odáig rövidül', () => {
  const h = DRAG3(), text = JSON.stringify(h), m = ET.home3dHome(h, null), a = h.fittings.find(f => f.on === 'fal'), w = a.wall, W = h.rooms.find(r => r.id === a.room).walls.find(x => x.id === w).len, P = (at, height) => ({ room: a.room, wall: w, at, height }), run = l => [{ on: 'fal', pts: l.map(q => P(...q)) }], X = a.at, Z = a.height, S = X < W / 2 ? 1 : -1;
  const clean = l => ET.pipeUntangle(h, m.lay, { a: a.id, b: null, runs: run(l) }), len = r => ET.pipeShape(h, { a: a.id, b: null, runs: r }, m.lay).legs.reduce((s, g) => s + Math.abs(g.from.x - g.to.x) + Math.abs(g.from.y - g.to.y) + Math.abs(g.from.z - g.to.z), 0), ends = r => { const q = r[r.length - 1].pts.slice(-1)[0]; return [q.at, q.height]; };
  const straight = [[X, 2400], [X + S * 1500, 2400]]; assert.deepStrictEqual(clean(straight), run(straight), 'a jó cső nem változik');
  let r = clean([[X, 2400], [X + S * 900, 2400], [X + S * 900, 2000], [X + S * 500, 2000], [X + S * 500, 2600], [X + S * 1500, 2600]]); assert.deepStrictEqual(ends(r), [X + S * 1500, 2600]); assert.strictEqual(len(r), 2600 - Z + 1500, 'hurok: ' + JSON.stringify(r));
  r = clean([[X, 2400], [X + S * 1500, 2400], [X + S * 700, 2400]]); assert.deepStrictEqual(ends(r), [X + S * 700, 2400]); assert.strictEqual(len(r), 2400 - Z + 700, 'oda-vissza: ' + JSON.stringify(r));
  // huszonöt találomra koppintott pont: nem marad benne önmagát keresztező rész
  let n = 7; const rnd = k => (n = (n * 1103515245 + 12345) % 2147483648) % k, l = [[X, 2400]]; for (let i = 0; i < 25; i++) { const q = l[l.length - 1]; l.push(i % 2 ? [q[0], 300 + 10 * rnd(220)] : [100 + 10 * rnd((W - 200) / 10), q[1]]); }
  r = clean(l); assert.deepStrictEqual(ends(r), l[l.length - 1]); const L = ET.pipeShape(h, { a: a.id, b: null, runs: r }, m.lay).legs; assert(L.length <= 12, L.length + ' szakasz');
  assert.deepStrictEqual(ET.pipeUntangle(h, m.lay, { a: a.id, b: null, runs: r }), r, 'másodszorra már nem változik');
  // rövidítés: a vonal a cső végén indul, és rajta megy visszafelé
  const s = m.lay.rooms.find(x => x.id === a.room) || {}, side = ET.wallSides(m.lay).find(x => x.id === w), at3 = (u, z) => { const v = side.start + side.step * u; return side.axis === 'x' ? [v, side.at, z] : [side.at, v, z]; };
  const c = ET.home3dCamera(m.box, { yaw: -.45, pit: .6, zoom: 1.5, pan: [0, 0] }, 1194, 700), line = (p, q) => Array.from({ length: 21 }, (x, i) => ET.home3dSpot(c, at3(p[0] + (q[0] - p[0]) * i / 20, p[1] + (q[1] - p[1]) * i / 20)));
  r = ET.home3dTrim(h, m.lay, c, { a: a.id, runs: run(straight) }, line([X + S * 1500, 2400], [X + S * 600, 2400])); assert(r && !r.same); assert(Math.abs(ends(r.runs)[0] - (X + S * 600)) <= 20, JSON.stringify(r)); assert.strictEqual(ends(r.runs)[1], 2400); assert(s);
  assert.strictEqual(ET.home3dTrim(h, m.lay, c, { a: a.id, runs: run(straight) }, line([X + S * 1500, 600], [X + S * 600, 600])), null, 'mellette nem rövidít'); assert.strictEqual(JSON.stringify(h), text, 'a terv érintetlen');
});

t('3D fal, szoba, belmagasság: a fal a szomszéddal és az elemeivel mozog, a kész méretekhez igazodik; a szoba odébb húzható; a magasság a többihez igazodik', () => {
  const h = DRAG3(); Object.assign(h.rooms[1], { height: 2500 }); const text = JSON.stringify(h), m = ET.home3dHome(h, null), c = ET.home3dCamera(m.box, { yaw: -.45, pit: .95, zoom: 1, pan: [0, 0] }, 1194, 700), room = (r, id) => r.home.rooms.find(x => x.id === id), lens = r => r.walls.map(w => w.len);
  const pull = (part, id, wall, p, q, snap = true, cam = c) => { const g = ET.home3dGrabRoom(m, h, cam, { part, room: id, wall }, { x: p[0], y: p[1], z: p[2] }); return ET.home3dAimRoom(g, ...ET.home3dSpot(cam, q), snap); };
  let r = pull('fal', 'a', 'a3', [2000, 3000, 1000], [2000, 3400, 1000]); assert.deepStrictEqual(lens(room(r, 'a')), [4000, 3400, 4000, 3400]); assert.deepStrictEqual(lens(room(r, 'b')), lens(h.rooms[1]), 'a másik szoba érintetlen'); assert.strictEqual(r.area, 4000 * 3400); assert.deepStrictEqual(r.say, [['hossz', 4000], ['szélesség', 3400]]); assert.strictEqual(r.why, '');
  assert.deepStrictEqual(pull('fal', 'a', 'a3', [2000, 3000, 1000], [2000, 3000, 1000]).home.rooms, ET.home3dGrabRoom(m, h, c, { part: 'fal', room: 'a', wall: 'a3' }, { x: 2000, y: 3000, z: 1000 }).base.rooms, 'visszahúzva a régi');
  assert.strictEqual(room(pull('fal', 'a', 'a3', [2000, 3000, 1000], [2000, 3214, 1000], false), 'a').walls[1].len, 3210, 'igazodás nélkül 1 cm-es lépés');
  r = pull('fal', 'a', 'a2', [4000, 1500, 1000], [4500, 1500, 1000]); assert.strictEqual(room(r, 'a').walls[0].len, 4500); assert.strictEqual(room(r, 'b').at.x - h.rooms[1].at.x, 500, 'a szomszéd tolódik'); assert.strictEqual(r.home.fittings.length, h.fittings.length);
  const side = ET.home3dCamera(m.box, { yaw: 0, pit: 0, zoom: 1, pan: [0, 0] }, 1194, 700); assert(['a2', 'a3'].some(w => /fordítsd el/.test(pull('fal', 'a', w, w === 'a2' ? [4000, 1500, 1350] : [2000, 3000, 1350], [2000, 1500, 1350], true, side).why)), 'szemből nem húzható');
  r = pull('szoba', 'b', null, [5500, 1500, 0], [5500, 2100, 0]); assert.deepStrictEqual([room(r, 'b').at.x - h.rooms[1].at.x, room(r, 'b').at.y - h.rooms[1].at.y, room(r, 'a').at.y], [0, 600, h.rooms[0].at.y]);
  r = pull('magas', 'a', 'a1', [2000, 0, h.rooms[0].height], [2000, 0, 2515]); assert.deepStrictEqual([room(r, 'a').height, room(r, 'b').height], [2500, 2500], 'a másik szoba magassága'); assert.strictEqual(room(pull('magas', 'a', 'a1', [2000, 0, h.rooms[0].height], [2000, 0, 3012]), 'a').height, 3000); assert.strictEqual(JSON.stringify(h), text, 'a terv érintetlen');
});

t('3D cső másik felületre: a falból a padlóra húzva az aljzatba, a mennyezet fölé húzva a födémbe, a falra vissza; 90 fokos, a vége a helyén', () => {
  const base = { rooms: [D('a', 0, 0, 4000, 3000), D('b', 4120, 0, 3000, 3000)], fittings: [FT('d', 'dugalj', { at: 500, height: 300 }), FT('k', 'kapcsolo', { at: 3500, height: 1100 }), CL('l', 'lampa', 2000, 1500)], pipes: [{ id: 'p', a: 'd', b: 'k', size: 20, runs: [{ on: 'fal', pts: [{ id: '1', room: 'a', wall: 'a1', at: 500, height: 2400 }, { id: '2', room: 'a', wall: 'a1', at: 3500, height: 2400 }] }] }] };
  const begin = h => { const m = ET.home3dHome(h, null), c = ET.home3dCamera(m.box, { yaw: -.45, pit: .95, zoom: 1, pan: [0, 0] }, 1194, 700), i = m.pipes.reduce((b, g, i) => { const l = Math.hypot(g.from.x - g.to.x, g.from.y - g.to.y); return l > b.l ? { l, i } : b; }, { l: 0 }).i, s = m.pipes[i], p = [(s.from.x + s.to.x) / 2, (s.from.y + s.to.y) / 2, (s.from.z + s.to.z) / 2]; const g = ET.home3dGrabPipe(m, h, c, { id: 'p', leg: s.leg, room: 'a', wall: s.on === 'fal' ? 'a1' : null, x: p[0], y: p[1], z: p[2] }); assert.strictEqual(g.why, ''); return (q, snap = true) => ET.home3dAimPipe(g, ...ET.home3dSpot(c, q), snap); };
  const good = r => { assert(!r.why, r.why); const s = ET.pipeShape(r.home, r.pipe); assert(s.len > 0); s.legs.forEach(l => assert([l.from.x !== l.to.x, l.from.y !== l.to.y, l.from.z !== l.to.z].filter(Boolean).length <= 1, 'ferde')); return r.pipe.runs.map(x => x.on); }, text = JSON.stringify(base), to = begin(base);
  assert.deepStrictEqual(good(to([2000, 0, 1800])), ['fal']); const low = to([2000, 1200, 0]); assert.deepStrictEqual(good(low), ['aljzat']); assert(low.pipe.runs[0].pts.some(q => Math.abs(q.y - 1200) <= 60), 'az ujj alatt: ' + JSON.stringify(low.pipe.runs)); assert.deepStrictEqual(good(to([2000, 0, 3300])), ['fodem']); assert.deepStrictEqual(good(to([2000, 0, 2400])), ['fal'], 'visszahúzva'); assert.strictEqual(JSON.stringify(base), text);
  const back = begin(low.home)([2000, 0, 1500]); assert.deepStrictEqual(good(back), ['fal']); assert(back.pipe.runs[0].pts.every(q => q.wall === 'a1' && q.height === 1500), JSON.stringify(back.pipe.runs));
  const lamp = JSON.parse(text); Object.assign(lamp.pipes[0], { b: 'l', runs: [{ on: 'fodem', pts: [] }] }); assert(ET.pipeOnto(lamp, 'p', 'aljzat').text); assert(ET.pipeOnto(lamp, 'p', 'fal').text); assert.deepStrictEqual([lamp.pipes[0].a, lamp.pipes[0].b], ['d', 'l']);
});

t('3D húzás: a megfogott pont az ujj alatt marad, az igazodás az alaprajzé, és kikapcsolható', () => {
  const h = DRAG3(), q = drag3(h, 'd'); [[1700, 0, 1500], [2300, 0, 2000], [600, 0, 900]].forEach(p => { const r = q.to(p, false), s = q.at([r.x, r.y, r.z]), w = q.at(p); assert(Math.hypot(s[0] - w[0], s[1] - w[1]) < 2, p + ': ' + JSON.stringify(r.to)); });
  const on = drag3(h, 'd'), off = drag3(h, 'd'); assert.deepStrictEqual(where3(on.to([1980, 0, 1600])).slice(2), [2020, 1600], 'a kapcsolóhoz'); assert.deepStrictEqual(on.to([1980, 0, 1600]).snap.map(f => f.id), ['k']); assert.deepStrictEqual(where3(on.to([1628, 0, 1130])).slice(2), [1650, 1100], 'a kapcsoló magasságához és a rácshoz');
  assert.deepStrictEqual(where3(off.to([1984, 0, 1604], false)).slice(2), [1980, 1600], '1 cm-es lépés'); assert.deepStrictEqual(off.to([1984, 0, 1604], false).snap, []);
  // ugyanaz a hely, mint amit az alaprajz ad
  const room = h.rooms[0]; [700, 1333, 1990, 2510].forEach(u => assert.strictEqual(drag3(h, 'd').to([u, 0, 317]).to.at, ET.snapFitting(h, room, 'a1', u, { grid: 50, tol: 60, except: 'd' }).at));
  // közelről a képen ugyanakkora a tűrés, mm-ben kisebb
  const near = drag3(h, 'd', -.45, .95, 8), s = near.at([2020, 0, 1600]), r = ET.home3dAim(near.g, s[0] - 7, s[1], true), out = ET.home3dAim(near.g, s[0] - 12, s[1], true); assert.deepStrictEqual([r.snap.map(f => f.id), out.snap.map(f => f.id), out.to.at], [['k'], ['l'], 2000], 'a kapcsolótól távolabb már a lámpa vonalához igazodik');
});

t('3D húzás: másik falra, másik szobába, falról mennyezetre és vissza, ha a fajtája engedi; ajtóba is letehető, jelzéssel', () => {
  const h = DRAG3(); let q = drag3(h, 'd'); assert.deepStrictEqual(where3(q.to([4000, 1500, 1000])).slice(0, 2), ['a', 'a2'], 'a szobák közti áttetsző fal is megfogható'); q = drag3(h, 'd'); let r = q.to([5500, 0, 1000]); assert.deepStrictEqual(where3(r), ['b', 'b1', 1400, 1000]);
  q = drag3(h, 'd'); assert.deepStrictEqual(where3(q.to([2000, 2900, 0])).slice(0, 2), ['a', 'a3'], 'a padlón a legközelebbi fal'); assert.strictEqual(drag3(h, 'd').to([2000, 1700, 0]).to.on, 'fal'); assert.strictEqual(drag3(h, 'e').to([2000, 0, 1500]).to.wall, 'a1');
  q = drag3(h, 'd'); r = q.to([3050, 0, 317]); assert.deepStrictEqual(where3(r), ['a', 'a1', 3050, 317]); const put = ET.home3dPlace(h, 'd', r.to); assert.deepStrictEqual(ET.fittingIssues(put, put.fittings[0]).map(e => e.code), ['nyilas']); assert.deepStrictEqual(where3(q.to([3050, 0, 1500])).slice(0, 2), ['a', 'a1'], 'az ajtónyíláson át nem ugrik a túloldalra');
  q = drag3(h, 'l'); assert.deepStrictEqual(where3(q.to([2600, 900, 2700])), ['a', 'M', 2600, 900]); q.to([2600, 60, 2700]); r = q.to([2600, 0, 2400]); assert.deepStrictEqual(where3(r), ['a', 'a1', 2600, 2400]); assert.deepStrictEqual(where3(q.to([2600, 0, 1800])), ['a', 'a1', 2600, 1800]);
  q.to([2600, 0, 0]); r = q.to([2200, 1000, 2700]); assert.strictEqual(r.to.on, 'fal', 'a fal előtt még a falé'); r = q.to([1500, 2500, 2700]); assert.strictEqual(r.to.on, 'mennyezet'); const lamp = ET.home3dPlace(h, 'l', r.to).fittings[2]; assert(!('wall' in lamp) && !('height' in lamp));
  assert.deepStrictEqual(ET.home3dSpans(h, { room: 'a', on: 'fal', wall: 'a1', at: 1000, height: 317 }), [['bal', 1000], ['jobb', 3000], ['padlótól', 317]]);
});

t('3D húzás: éléről látszó felületen sem ugrik; 2500 véletlen mozdulatban az elem véges, egész helyen van, a falán belül', () => {
  const h = DRAG3(), m = ET.home3dHome(h, null), R = rnd3(11); let n = 0;
  // oldalról, a fal síkjában nézve: apró mozdulatra nem kerül méterekkel arrébb
  [Math.PI / 2, Math.PI / 2 - .05, -Math.PI / 2 + .1].forEach(yaw => [.16, .5, .95].forEach(pit => { const g = drag3(h, 'd', yaw, pit); for (let i = 0; i < 24; i++) { const a = i * 15 * DEG, r = g.by(Math.cos(a) * 10, Math.sin(a) * 10); if (r) assert(Math.hypot(r.x - 1003, r.y, r.z - 317) < 700, [yaw, pit, i, JSON.stringify(r.to)].join()); } }));
  assert.strictEqual(drag3(h, 'd', 0, Math.PI / 2).to([1003, 0, 2500]).to.height, 317, 'felülről a magasság nem változik'); assert.deepStrictEqual(where3(drag3(h, 'd', 0, Math.PI / 2).to([2000, 12, 317])), ['a', 'a1', 2000, 317].map((v, i) => i === 2 ? 2020 : v));
  for (let k = 0; k < 2500; k++) {
    const c = ET.home3dCamera(m.box, { yaw: R() * 6.28, pit: .16 + R() * 1.41, zoom: 1 + R() * 3, pan: [0, 0] }, 1194, 700), id = ['d', 'l', 'n', 'e'][k % 4], g = ET.home3dGrab(m, h, c, id); if (!g) continue; const a = R() * 6.28; let last = null;
    for (let i = 0; i < 24; i++) {
      const r = ET.home3dAim(g, g.hold[0] + Math.cos(a) * i * 6, g.hold[1] + Math.sin(a) * i * 6, !(k % 3)); if (!r) continue; n++; const x = r.to; assert([x.at, x.height, x.x, x.y].every(v => v === undefined || v === null || Number.isInteger(v)), JSON.stringify(x));
      if (x.on === 'fal') assert(x.at >= 0 && x.at <= h.rooms.find(o => o.id === x.room).walls.find(w => w.id === x.wall).len && (x.height === null || x.height >= 0 && x.height <= 2700)); else assert.strictEqual(id, 'l');
      if (last && last.to.wall === x.wall && last.to.room === x.room) assert(Math.hypot(r.x - last.x, r.y - last.y, r.z - last.z) < 1500, id + ' ' + JSON.stringify([last, r])); last = r;
    }
  } assert(n > 30000, String(n));
});

t('3D húzás: a cső vége a számítás szerint követi, az eredeti lakás nem változik, a gyors kép ugyanaz, mint a teljes', () => {
  const h = DRAG3(); h.pipes = [PP('x', 'e', 'd', RN('fal', WP('1', 'a4', 1500, 2300), WP('2', 'a1', 0, 2300), WP('3', 'a1', 1003, 2300)))]; const text = JSON.stringify(h), q = drag3(h, 'd'), r = q.to([1600, 0, 317]), put = ET.home3dPlace(h, 'd', r.to), ends = ET.home3dMove(q.m, put, { kind: 'szerelveny', id: 'd', room: 'a' }).pipes;
  assert.strictEqual(JSON.stringify(h), text); const p = ends[ends.length - 1]; assert.deepStrictEqual([p.from.x, p.from.z, p.to.x, p.to.z], [1600, 2300, 1600, 317]); assert.deepStrictEqual(ends, ET.home3dPipes(put, null).parts); const plan = copy(h); ET.moveFitting(plan, 'd', r.to); assert.deepStrictEqual(put, plan);
});

// ---- 3D: ajtó, ablak, átjáró húzása és méretezése ----
const OPEN3 = () => { // az a és a b szoba közös ajtaja: o2 (a2) – o4 (b4)
  const h = DRAG3(); h.rooms[0].openings.push({ id: 'w', type: 'ablak', wall: 'a1', left: 603, width: 1207, height: 1203, sill: 907 }, { id: 'o2', type: 'ajto', wall: 'a2', left: 1000, width: 900, height: 2100, hinge: 'bal', swing: 'be' });
  h.rooms[1].openings.push({ id: 'o4', type: 'ajto', wall: 'b4', left: 1100, width: 900, height: 2100, hinge: 'jobb', swing: 'ki' }); h.links = [{ id: 'k1', type: 'ajto', a: 'o2', b: 'o4', thick: 120 }]; h.fittings = []; return h;
};
const hole3 = (h, id, part, yaw = -.45, pit = .95, zoom = 1) => {
  const m = ET.home3dHome(h, null), c = ET.home3dCamera(m.box, { yaw, pit, zoom, pan: [0, -1500] }, 1194, 700), g = ET.home3dGrab(m, h, c, id, part), at = p => ET.home3dSpot(c, p);
  return { m, c, g, at, to: (p, snap = true) => ET.home3dAim(g, ...at(p), snap) };
};
const op3 = (h, id) => h.rooms.flatMap(r => r.openings).find(o => o.id === id), only3 = r => { const { room, on, wall, ...x } = r.to; return x; };

t('3D nyílás: oldalra húzva csak a helye változik, az alaprajz szabályával; átfedésnél, a fal végén megáll és indokol', () => {
  const h = OPEN3(), text = JSON.stringify(h); let q = hole3(h, 'w'); assert(q.g.op); const mid = 907 + 1203 / 2, center = u => [u + 1207 / 2, 0, mid];
  let r = q.to(center(812)); assert.deepStrictEqual(only3(r), { left: 810 }); assert.strictEqual(r.why, ''); assert.strictEqual(r.to.left, ET.slideOpening(h.rooms[0], op3(h, 'w'), 810)); const put = ET.home3dPut(h, 'w', r.to); assert.deepStrictEqual(op3(put, 'w'), { ...op3(h, 'w'), left: 810 }); assert.strictEqual(JSON.stringify(h), text, 'a terv érintetlen');
  r = q.to(center(1600)); assert.deepStrictEqual(only3(r), { left: 2600 - 1207 }); assert(/belelóg egy ajtóba/.test(r.why), r.why); r = q.to(center(-500)); assert.deepStrictEqual(only3(r), { left: 0 }); assert(/fal végén/.test(r.why), r.why);
  // fel-le húzva sem mozdul el, és a mérete betűre a régi
  r = q.to([603 + 1207 / 2, 0, 2400]); assert.deepStrictEqual(only3(r), { left: 600 }, '1 cm-es lépés, mint az alaprajzon'); assert.deepStrictEqual(only3(q.to([1300, 0, mid])), { left: 700 }); assert.strictEqual(q.g.from.left, 603);
  // ismeretlen adat ismeretlen marad
  const u = OPEN3(); Object.assign(op3(u, 'w'), { height: null, sill: null }); q = hole3(u, 'w'); r = q.to([1500, 0, q.g.spot[2]]); const o = op3(ET.home3dPut(u, 'w', r.to), 'w'); assert.deepStrictEqual([o.width, o.height, o.sill], [1207, null, null]); assert.notStrictEqual(o.left, 603);
});

t('3D nyílás: a széleivel a szélessége, a tetejével a magassága, az ablak aljával a parapete állítható; a szemközti él áll', () => {
  const h = OPEN3(), W = op3(h, 'w'), end = 603 + 1207, room = h.rooms[0]; let q = hole3(h, 'w', 'jobb'), r = q.to([2003, 0, q.g.spot[2]]);
  assert.deepStrictEqual(only3(r), { left: 603, width: 1400 }); assert.deepStrictEqual(only3(q.to([2012, 0, q.g.spot[2]], false)), { left: 603, width: 1410 }, 'igazodás nélkül 1 cm'); assert.deepStrictEqual(only3(q.to([end, 0, q.g.spot[2]])), { left: 603, width: 1207 }, 'visszahúzva pontosan a régi');
  r = q.to([2900, 0, q.g.spot[2]]); assert.deepStrictEqual(only3(r), { left: 603, width: 2600 - 603 }); assert(/belelóg egy ajtóba/.test(r.why), r.why); r = q.to([500, 0, q.g.spot[2]]); assert.strictEqual(r.to.width, 50); assert(/keskenyebb/.test(r.why));
  q = hole3(h, 'w', 'bal'); r = q.to([410, 0, q.g.spot[2]]); assert.deepStrictEqual(only3(r), { left: end - 1400, width: 1400 }); const p = ET.sizeOpening(room, W, 'bal', 410, null, { grid: 50, tol: 60 }); assert.deepStrictEqual(only3(r), { left: p.left, width: p.width });
  // magasság: az alja, a szélessége és a helye a régi
  q = hole3(h, 'w', 'teteje'); const u = 603 + 1207 / 2; r = q.to([u, 0, 907 + 1410]); assert.deepStrictEqual(only3(r), { left: 603, height: 1400 }); assert.deepStrictEqual(only3(q.to([u, 0, 907 + 1410], false)), { left: 603, height: 1410 }); r = q.to([u, 0, 3200]); assert.deepStrictEqual(only3(r), { left: 603, height: 2700 - 907 }); assert(/belmagasság/.test(r.why));
  // parapet: a teteje áll
  q = hole3(h, 'w', 'alja'); r = q.to([u, 0, 612]); assert.deepStrictEqual(only3(r), { left: 603, sill: 600, height: 907 + 1203 - 600 }); r = q.to([u, 0, -200]); assert.deepStrictEqual([r.to.sill, r.to.height], [0, 2110]); assert(/padló/.test(r.why)); assert.strictEqual(q.to([u, 0, 2600]).to.height, 50);
  // csak az lesz ismert, amelyiket húzzák
  Object.assign(W, { height: null }); q = hole3(h, 'w', 'alja'); assert.deepStrictEqual(only3(q.to([u, 0, 612])), { left: 603, sill: 600, height: null }); Object.assign(W, { height: 1203, sill: null }); q = hole3(h, 'w', 'alja'); assert.deepStrictEqual(only3(q.to([u, 0, 612])), { left: 603, sill: 600, height: 1203 });
  q = hole3(h, 'w', 'teteje'); r = q.to([u, 0, q.m.openings.find(x => x.id === 'w').box.z0 + 1000]); assert.deepStrictEqual(only3(r), { left: 603, height: 1000 }); assert.strictEqual(op3(ET.home3dPut(h, 'w', r.to), 'w').sill, null);
});

t('3D nyílás, közös ajtó: a túloldal ugyanannyit mozdul, a mérete közös; a gyors kép ugyanaz, mint a teljes', () => {
  const h = OPEN3(); for (const [id, x] of [['o2', 4000], ['o4', 4120]]) {
    const q = hole3(h, id), r = q.to([x, 1450 + 300, 1050]), put = ET.home3dPut(h, id, r.to); assert.deepStrictEqual([op3(put, 'o2').left, op3(put, 'o4').left], [1300, 800], id); assert.deepStrictEqual(put.rooms.map(r => r.at), h.rooms.map(r => r.at), 'a szobák állnak');
    const fast = ET.home3dMove(q.m, put, { kind: 'nyilas', id }), full = ET.home3dHome(put, null); assert.deepStrictEqual(fast.openings, full.openings); assert.deepStrictEqual(fast.parts, full.parts);
  }
  let q = hole3(h, 'o2', 'jobb'), r = q.to([4000, 2200, 1050]), put = ET.home3dPut(h, 'o2', r.to); assert.deepStrictEqual([op3(put, 'o2').left, op3(put, 'o2').width, op3(put, 'o4').left, op3(put, 'o4').width], [1000, 1200, 800, 1200]); assert(ET.homeLayout(put.rooms, put.links).doors[0].joined);
  q = hole3(h, 'o2', 'teteje'); r = q.to([4000, 1450, 2300]); put = ET.home3dPut(h, 'o2', r.to); assert.deepStrictEqual([op3(put, 'o2').height, op3(put, 'o4').height], [2300, 2300]);
  // a túloldalon lévő akadály is megállítja
  h.rooms[1].openings.push({ id: 'x', type: 'atjaro', wall: 'b4', left: 200, width: 700, height: 2000 }); q = hole3(h, 'o2'); r = q.to([4000, 1450 + 600, 1050]); assert.strictEqual(r.to.left, 1200); assert(/túloldalon/.test(r.why), r.why);
});

t('3D nyílás: másik falra, másik szobába; a közös ajtó összekötése megszűnik, a túloldala és minden szoba a helyén marad; ahol nem fér el, az utolsó jó helyen marad', () => {
  let h = OPEN3(), q = hole3(h, 'w'), z = 1508, r = q.to([5700, 0, z]), put; assert.deepStrictEqual([r.to.room, r.to.wall, r.to.left], ['b', 'b1', 5700 - 4120 - 600]); put = ET.home3dPut(h, 'w', r.to); assert.deepStrictEqual(put.rooms.map(r => r.openings.map(o => o.id)), [['o', 'o2'], ['o4', 'w'], []]); assert.deepStrictEqual(op3(put, 'w'), { ...op3(h, 'w'), wall: 'b1', left: 980 });
  q = hole3(h, 'w'); r = q.to([0, 1500, z]); assert.deepStrictEqual([r.to.room, r.to.wall], ['a', 'a4']); r = q.to([1300, 0, z]); assert.deepStrictEqual([r.to.wall, r.to.left], ['a1', 700], 'vissza a saját falára');
  // közös ajtó a szoba másik falára: a kötés megszűnik, a túloldali ajtó marad, egyetlen szoba sem mozdul
  q = hole3(h, 'o2'); r = q.to([0, 1500, 1050]); assert.strictEqual(r.to.wall, 'a4'); assert.deepStrictEqual(ET.home3dPair(h, 'o2', r.to), { room: h.rooms[1], how: 'bont' }); put = ET.home3dPut(h, 'o2', r.to); const plan = copy(h); plan.links = []; Object.assign(op3(plan, 'o2'), { wall: 'a4', left: r.to.left }); assert.deepStrictEqual(put, plan); assert.deepStrictEqual(op3(put, 'o4'), op3(h, 'o4')); assert.deepStrictEqual(put.rooms.map(x => x.at), h.rooms.map(x => x.at)); assert.strictEqual(h.links.length, 1, 'az eredeti érintetlen'); assert.strictEqual(ET.home3dPair(h, 'o2', { room: 'a', wall: 'a2' }), null, 'a saját falán marad a kötés');
  // másik szobába: az összekötés megszűnik, a túloldali ajtó megmarad
  r = { to: { room: 'c', on: 'fal', wall: 'c1', left: 1000 } }; assert.strictEqual(ET.home3dPair(h, 'o2', r.to).how, 'bont'); put = ET.home3dPut(h, 'o2', r.to); assert.deepStrictEqual(put.links, []); assert.deepStrictEqual(op3(put, 'o4'), op3(h, 'o4')); assert.strictEqual(h.links.length, 1);
  // széles nyílás rövidebb falra
  h = OPEN3(); h.rooms[0].openings = [{ id: 'w', type: 'ablak', wall: 'a1', left: 100, width: 3500, height: 1200, sill: 900 }]; h.links = []; q = hole3(h, 'w'); r = q.to([0, 1500, 1500]); assert.strictEqual(r.to.wall, 'a1'); assert(/nem fér el/.test(r.why), r.why);
  // nem kézzel rajzolt lakásban húzás közben sem mozdul egyik szoba sem
  h = OPEN3(); h.rooms.forEach(r => delete r.at); q = hole3(h, 'o2'); const at = m => m.shapes.map(s => [s.x, s.y]), to = { room: 'a', on: 'fal', wall: 'a4', left: 900 }, m = ET.home3dMove(q.m, ET.home3dPut(h, 'o2', to), { kind: 'nyilas', id: 'o2' }); assert.deepStrictEqual(at(m), at(q.m));
});

t('3D nyílás, közös ajtó: a csak kötésből adódó hely előbb rögzül; ha egy másik kötés mozdítaná a szobákat, a saját falán áll meg, és megmondja', () => {
  const places = h => ET.homeLayout(h.rooms, h.links).rooms.map(r => [r.room.id, r.x, r.y, r.rot]);
  // egyik szobának sincs helye; csak az egyiknek van; mindkettőnek, de a túloldalié elavult
  for (const prep of [h => h.rooms.forEach(r => delete r.at), h => { delete h.rooms[1].at; }, h => { h.rooms[1].at.x = 9000; }]) for (const to of [{ room: 'a', on: 'fal', wall: 'a4', left: 900 }, { room: 'c', on: 'fal', wall: 'c1', left: 1000 }]) {
    const h = OPEN3(); prep(h); const was = places(h), text = JSON.stringify(h), put = ET.home3dPut(h, 'o2', to); assert.deepStrictEqual(places(put), was); assert.deepStrictEqual(put.links, []); assert.strictEqual(JSON.stringify(h), text); assert.deepStrictEqual(op3(put, 'o4'), op3(h, 'o4')); assert(put.rooms.slice(0, 2).every(r => r.at));
    ET.home3dSet(h, 'o2', to); assert.deepStrictEqual(h, put, 'a mentés ugyanaz'); const q = hole3(OPEN3(), 'o2'); assert.strictEqual(q.to([0, 1500, 1050]).to.wall, 'a4');
  }
  // két közös ajtó, a második 10 cm-rel elcsúszva: a rajz az elsőt követi; nélküle a szoba elmozdulna
  const h = OPEN3(); h.rooms[0].openings.push({ id: 'x2', type: 'atjaro', wall: 'a2', left: 2000, width: 800, height: 2100 }); h.rooms[1].openings.push({ id: 'x4', type: 'atjaro', wall: 'b4', left: 300, width: 800, height: 2100 }); h.links.push({ id: 'k2', type: 'ajto', a: 'x2', b: 'x4', thick: 120 });
  let q = hole3(h, 'o2'), r = q.to([0, 1500, 1050]); assert.strictEqual(r.to.wall, 'a2'); assert.strictEqual(r.to.left, 1000); assert(/elmozdulnának/.test(r.why), r.why); q = hole3(h, 'x2'); r = q.to([0, 1500, 1050]); assert.strictEqual(r.to.wall, 'a4', 'a második kötés nélkül semmi nem mozdul'); assert.deepStrictEqual(places(ET.home3dPut(h, 'x2', r.to)), places(h));
  Object.assign(op3(h, 'x4'), { left: 200 }); q = hole3(h, 'o2'); assert.strictEqual(q.to([0, 1500, 1050]).to.wall, 'a4', 'egyező második kötéssel szabad');
});

t('3D húzás: ferdén látszó falra is átkerül, nem akad el azon, hogy a mozdulat elején hogyan látszott', () => {
  const h = DRAG3(); h.rooms[0].openings = []; h.fittings = [FT('d', 'dugalj', { at: 1000, height: 300 })]; let n = 0;
  for (const yaw of [-1.9, -1.8, -1.7]) for (const pit of [.2, .5]) { const q = drag3(h, 'd', yaw, pit, 2.5), s = q.at([2000, 3000, 300]), H = q.g.hold; let r; for (let i = 1; i <= 30; i++) r = ET.home3dAim(q.g, H[0] + (s[0] - H[0]) * i / 30, H[1] + (s[1] - H[1]) * i / 30, false); if (yaw < -1.85 && pit < .3) continue; assert(r, 'elakadt: ' + [yaw, pit]); assert.strictEqual(r.to.wall, 'a3', [yaw, pit].join()); assert(Math.abs(r.to.at - 2000) < 60); n++; }
  assert.strictEqual(n, 5);
});

t('3D röntgen: a fal nem fogja el a mögötte lévőt, a fal töve sem; a padló és a cső is találat; tömör fal mögött is megfogható és húzható', () => {
  const h = DRAG3(); h.fittings.push(FT('h', 'dugalj', { room: 'c', wall: 'c3', at: 1000, height: 300 })); h.pipes = [PP('p', 'e', 'k', RN('fal', WP('1', 'a4', 1500, 2300), WP('2', 'a1', 0, 2300), WP('3', 'a1', 2020, 2300)))]; const m = ET.home3dHome(h, null);
  // hátulról: a mennyezet alatti lapos nézetben a c szoba falai mögött
  const cam = (yaw, pit, xray) => ET.home3dCamera(m.box, { yaw, pit, zoom: 1, pan: [0, 0], xray }, 1194, 700), pick = (c, p, o) => ET.home3dPick(m, c, ...ET.home3dSpot(c, p), o); assert.deepStrictEqual({ ...cam(.3, .5, true), xray: false }, cam(.3, .5)); assert.strictEqual(cam(.3, .5).xray, false);
  const R = rnd3(23); let more = 0; for (let k = 0; k < 400; k++) {
    const yaw = R() * 6.28, pit = .16 + R() * 1.2, X = cam(yaw, pit, true), N = cam(yaw, pit); h.fittings.filter(f => f.kind === 'dugalj').forEach(f => { const s = m.fittings.find(x => x.id === f.id), a = pick(X, [s.x, s.y, s.z], { radius: 0 }), b = pick(N, [s.x, s.y, s.z], { radius: 0 }); if (b && b.id === f.id && a.kind !== 'nyilas') assert.strictEqual(a.id, f.id); /* röntgennél az ajtó tömör */ if (a.id === f.id && !(b && b.id === f.id)) more++; assert(a.kind !== 'fal', 'fal a találat: ' + JSON.stringify([yaw, pit, a.id])); });
  } assert(more > 10, 'a röntgen nem mutatott meg többet: ' + more);
  const X = cam(.3, .7, true); let g = pick(X, [1500, 1500, 0]); assert.deepStrictEqual([g.kind, g.id], ['padlo', 'a']); g = pick(cam(Math.PI + .3, .4, true), [1000, 0, 2300]); assert.deepStrictEqual([g.kind, g.id, g.hid], ['cso', 'p', false]);
  // A tömör fal mögötti dugalj a saját falán húzható; röntgen nélkül nem is található el
  let seen = 0; const s = m.fittings.find(x => x.id === 'h'), p = [s.x, s.y, s.z]; for (let yaw = 0; yaw < 6.28; yaw += .05) for (let pit = .16; pit < 1.4; pit += .12) {
    const N = cam(yaw, pit), C = cam(yaw, pit, true), g = ET.home3dGrab(m, h, C, 'h'), ray = ET.home3dRay(C, ...g.hold), far = Math.hypot(p[0] - ray.o[0], p[1] - ray.o[1], p[2] - ray.o[2]); if (ET.home3dFace(m, N, ...g.hold).t > far - 200 || ray.d[1] < .4 || pick(C, p).id === 'e') continue; seen++; // az elosztó előtte áll
    assert.notStrictEqual((pick(N, p, { radius: 0 }) || {}).id, 'h'); assert.strictEqual(pick(C, p).id, 'h'); const r = ET.home3dAim(g, ...ET.home3dSpot(C, [s.x - 300, s.y, s.z]), false); assert.deepStrictEqual([r.to.wall, r.to.height], ['c3', 300], [yaw, pit].join()); assert(Math.abs(r.to.at - 1300) < 40, String(r.to.at));
  } assert(seen >= 5, 'takart helyzet: ' + seen);
});

t('3D nyílás: a fogópontok 44 képpontra vannak egymástól és a közepétől, messziről és ferdén is; ajtónak nincs alsó pontja', () => {
  const h = OPEN3(), m = ET.home3dHome(h, null), R = rnd3(5); let n = 0, small = 0, all = 0;
  for (let k = 0; k < 3000; k++) {
    const id = ['w', 'o', 'o2', 'o4'][k % 4], c = ET.home3dCamera(m.box, { yaw: R() * 6.28, pit: .16 + R() * 1.41, zoom: 1 + R() * R() * 7, pan: [0, 0] }, k % 2 ? 390 : 1194, k % 2 ? 420 : 700), b = m.openings.find(o => o.id === id || o.twin === id).box, mid = ET.home3dSpot(c, [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2]); if (!mid || mid[0] < 80 || mid[0] > c.w - 80 || mid[1] < 80 || mid[1] > c.h - 80) continue;
    const l = ET.home3dGrips(m, h, c, id); all++; assert(l.every(g => g.x >= 0 && g.x <= c.w && g.y >= 0 && g.y <= c.h), 'a képen kívül: ' + JSON.stringify(l)); assert(!l.some(g => g.part === 'alja') || id === 'w'); if (l.length > 2) n++;
    const g0 = ET.home3dGrab(m, h, c, id, null), P = l.map(g => [g.x, g.y]).concat([g0.hold]); P.forEach((p, i) => P.slice(0, i).forEach(q => assert(Math.hypot(p[0] - q[0], p[1] - q[1]) >= 44, k + ' ' + id + ' ' + JSON.stringify(P)))); if (l.some(g => Math.hypot(g.x - g.px, g.y - g.py) > 5)) small++;
  } assert(n > 900 && small > 300, [all, n, small].join()); const top = ET.home3dCamera(m.box, { yaw: 0, pit: Math.PI / 2, zoom: 1, pan: [0, 0] }, 1194, 700); assert.deepStrictEqual(ET.home3dGrips(m, h, top, 'w').map(g => g.part), ['bal', 'jobb'], 'felülről a magasság nem fogható');
});

t('3D nyílás: 2000 véletlen mozdulatban a hely és a méret egész, a falon belül van, átfedés nélkül; a nem húzott adat a régi', () => {
  const h = OPEN3(), m = ET.home3dHome(h, null), R = rnd3(17), PARTS = [null, 'bal', 'jobb', 'teteje', 'alja']; let n = 0;
  for (let k = 0; k < 2000; k++) {
    const id = ['w', 'o', 'o2', 'o4'][k % 4], part = PARTS[Math.floor(R() * (id === 'w' ? 5 : 4))], c = ET.home3dCamera(m.box, { yaw: R() * 6.28, pit: .16 + R() * 1.41, zoom: 1 + R() * 3, pan: [0, 0] }, 1194, 700), g = ET.home3dGrab(m, h, c, id, part), a = R() * 6.28, o = op3(h, id); if (!g) continue;
    for (let i = 0; i < 14; i++) {
      const r = ET.home3dAim(g, g.hold[0] + Math.cos(a) * i * 12, g.hold[1] + Math.sin(a) * i * 12, !(k % 3)), put = ET.home3dPut(h, id, r.to), x = op3(put, id), room = put.rooms.find(q => q.openings.includes(x)), keys = { bal: ['left', 'width'], jobb: ['width'], teteje: ['height'], alja: ['sill', 'height'] }[part] || ['left', 'wall']; n++;
      ['left', 'width', 'height'].forEach(f => assert(Number.isInteger(x[f]) && x[f] >= 0, f)); assert.deepStrictEqual(ET.openingIssues(room, x), [], JSON.stringify([id, part, r.to])); Object.keys(o).forEach(f => { if (!keys.includes(f)) assert.deepStrictEqual(x[f], o[f], part + ' ' + f); }); if (part === 'bal') assert.strictEqual(x.left + x.width, o.left + o.width); if (part === 'alja') assert.strictEqual(x.sill + x.height, o.sill + o.height);
    }
  } assert(n > 20000, String(n));
});

t('3D találat: a fal mögött csak halványan látszó szerelvény nem nyer a körön belüli, jól látszóval szemben', () => {
  // jobbról nézve a két szoba közti fal éppen tömörödik: a belső oldalán lévő dugalj halvány, mellette a képen a másik szoba hátsó falán lévő jól látszik
  const both = (yaw, list = ['jo', 'fal']) => {
    const m = model3(FH([FT('jo', 'dugalj', { room: 'b', wall: 'b1', at: 60, height: 900 }), FT('fal', 'dugalj', { wall: 'a2', at: 60, height: 900 })].filter(f => list.includes(f.id)))), c = cam3(m, yaw, .5, 1, [0, 0], 390, 600), s = ET.home3dSpot(c, [4000, 60, 900]), t = ET.home3dSpot(c, [4180, 0, 900]);
    assert(Math.hypot(s[0] - t[0], s[1] - t[1]) < 21, 'nincsenek elég közel'); return [ET.home3dPick(m, c, ...s).id, ET.home3dAlpha('5', c.dir, c.flat)];
  };
  const dull = both(.17), clear = both(.4); assert(dull[1] > .5 && dull[1] < .99 && clear[1] < .3, dull + ' ' + clear); assert.strictEqual(dull[0], 'jo'); assert.strictEqual(both(.17, ['fal'])[0], 'fal', 'egyedül a halvány is megfogható'); assert.strictEqual(clear[0], 'fal', 'jól átlátszó falon át az nyer, amelyiken az ujj áll');
});

// ---- Vezetékek a csőben ----
// Szilveszter táblázata (TERV.md, 13/f, 2026-12-23): cső, majd 1,5 / 2,5 / 4 / 6 / 10 / 16 mm²
const FILL = `16 4–5 3 3 2 1 –
20 7–10 5–6 5 4 2 1
25 13–17 8–11 8 7 3 2
32 23–30 15–20 15 12 6 4
40 38–49 25–33 25 21 11 7
50 61–80 41–54 41 33 18 12`.split('\n').map(l => l.split(' ')), W = (...l) => l.map(([n, cs]) => ({ n, cs }));

t('Csőtelítettség: a táblázat minden cellájának alsó értékéig elfér, a felsőig szoros, eggyel fölötte nem fér el', () => {
  let cells = 0; assert.deepStrictEqual(ET.WIRE_SIZES, [1.5, 2.5, 4, 6, 10, 16]); assert.deepStrictEqual(FILL.map(l => Number(l[0])), ET.PIPE_SIZES);
  FILL.forEach(([size, ...row]) => row.forEach((x, i) => {
    const cs = ET.WIRE_SIZES[i], state = n => ET.pipeFill(Number(size), W([n, cs])).state, [low, high = low] = x.split('–').map(Number); cells++;
    if (x === '–') { assert.strictEqual(state(1), 'nem'); return; }
    for (let n = 1; n <= high + 2; n++) assert.strictEqual(state(n), n <= low ? 'elfer' : n <= high ? 'szoros' : 'nem', size + '-es, ' + n + ' × ' + cs);
  })); assert.strictEqual(cells, 36);
});

t('Csőtelítettség: vegyesen arányosan összeadva; a jóváhagyott 96%-os példa; saját méretre nincs adat', () => {
  const F = (s, ...l) => ET.pipeFill(s, W(...l)); let q = F(25, [6, 1.5], [4, 2.5]); assert.strictEqual(q.state, 'elfer'); assert.strictEqual(Math.round(q.low * 100), 96);
  q = F(25, [7, 1.5], [4, 2.5]); assert.strictEqual(q.state, 'szoros'); assert(q.low > 1 && q.high < 1); assert.strictEqual(F(25, [12, 1.5], [4, 2.5]).state, 'nem'); assert.strictEqual(F(25, [4, 2.5], [4, 4]).state, 'elfer', 'pontosan 100%');
  assert.strictEqual(F(40, [19, 1.5], [7, 2.5], [7, 6]).state, 'szoros'); assert.strictEqual(F(16, [1, 1.5], [1, 16]).state, 'nem', 'amelyikből egy sem fér el'); assert.strictEqual(F(16, [1, 16]).low, Infinity);
  // a legkisebb, amelyikben elfér; a szoros csak akkor, ha nincs jobb
  q = F(16, [6, 2.5]); assert.deepStrictEqual([q.state, q.to, q.tight], ['nem', 25, false], 'a 20-asban csak szorosan férne el'); q = F(16, [70, 1.5]); assert.deepStrictEqual([q.to, q.tight], [50, true]); assert.strictEqual(F(16, [81, 1.5]).to, null); assert.strictEqual(F(25, [6, 1.5]).to, null);
  for (const s of [17, 63, 5, 200]) { q = F(s, [3, 2.5]); assert.deepStrictEqual([q.state, q.low, q.high, q.to], ['nincs', null, null, null]); assert.deepStrictEqual(ET.fillIssues({ size: s, wires: W([200, 16]) }), []); }
  assert.deepStrictEqual([F(undefined, [3, 2.5]).state, F(undefined, [3, 2.5]).to], ['meret', 16]); assert.strictEqual(F(16).state, 'ures'); assert.strictEqual(ET.pipeFill(16, undefined).state, 'ures');
  assert.deepStrictEqual(ET.fillIssues({ size: 20, wires: W([6, 2.5]) }), [], 'a szoros nem hiba'); assert.deepStrictEqual(ET.fillIssues({ size: 16, wires: W([6, 2.5]) }).map(e => [e.level, e.text]), [['error', '16-os csőben 6 vezeték nem fér el. Legkisebb, amelyikben elfér: 25-ös.']]);
  assert.deepStrictEqual([5, 16, 20, 25, 32, 40, 50, 63, 75, 100, 110, 200].map(ET.sizeWord), ['5-ös', '16-os', '20-as', '25-ös', '32-es', '40-es', '50-es', '63-as', '75-ös', '100-as', '110-es', '200-as']);
  assert.strictEqual(ET.pipeText({ size: 32, wires: W([12, 1.5]) }), '32-es cső, 12 vezeték'); assert.strictEqual(ET.wireTag({ size: 32, wires: W([6, 1.5], [6, 4]) }), '32 · 12 vez.'); assert.strictEqual(ET.pipeText({}), ''); assert.strictEqual(ET.wireText(W([6, 1.5], [4, 2.5])), '6 × 1,5 mm² + 4 × 2,5 mm²');
});

t('Vezetékek a csövön: a régi terv változatlan, a hibás tétel megnyitáskor törlődik; szerkesztéskor és szobamásoláskor megmarad', () => {
  const at = more => opened(PH([{ ...PP('p', 'e', 'd1', RN('aljzat')), size: 25, ...more }])).home.pipes[0], old = PH([{ ...PP('p', 'e', 'd1', RN('aljzat')), size: 20 }]); assert.strictEqual(JSON.stringify(opened(copy(old)).home), JSON.stringify(old)); assert(!('wires' in at({})));
  for (const bad of [null, 'x', 3, {}, [], [null], [{}], W([0, 2.5]), W([-1, 2.5]), W([1.5, 2.5]), W([201, 2.5]), W([3, 3]), W([3, null]), W([null, 2.5]), W([true, 2.5]), W(['', 2.5]), W([[3], 2.5])]) { const c = at({ wires: bad, offer: W([3, 2.5]) }); assert(!('wires' in c) && !('offer' in c), JSON.stringify(bad)); assert.strictEqual(c.size, 25); }
  assert.deepStrictEqual(at({ wires: W([4, 2.5], [0, 4], [2, 1.5], [2, 2.5]) }).wires, W([2, 1.5], [6, 2.5])); assert.deepStrictEqual(at({ wires: W(['3', '2,5']) }).wires, W([3, 2.5])); assert(!('offer' in at({ wires: W([3, 2.5]), offer: 'x' })));
  const h = PH([{ ...PP('p', 'd1', 'd2', RN('fal')), size: 25, wires: W([3, 2.5]), offer: W([3, 2.5]) }]); assert.strictEqual(JSON.stringify(opened(copy(h)).home), JSON.stringify(h)); ET.setPipeHeight(h, 'p', { height: 2300 }); assert.deepStrictEqual(h.pipes[0].wires, W([3, 2.5]));
  const c = ET.copyRoom(h.rooms[0]); h.rooms.push(c); ET.copyFittings(h, h.rooms[0], c); assert.deepStrictEqual(h.pipes[1].wires, W([3, 2.5])); assert.notStrictEqual(h.pipes[1].wires, h.pipes[0].wires); assert(!('offer' in h.pipes[1]), 'a másolatnak nincs köre, így nincs mitől eltérnie');
  const g = PH([PP('p', 'e', 'd1', RN('aljzat'))]), w = () => g.pipes[0].wires; assert(ET.addWires(g, 'p', 2.5, 3)); assert(ET.addWires(g, 'p', 1.5, 1)); assert.deepStrictEqual(w(), W([1, 1.5], [3, 2.5])); assert(!ET.setWires(g, 'p', 2.5, 3), 'változás nélkül'); assert(ET.addWires(g, 'p', 1.5, -1)); assert.deepStrictEqual(w(), W([3, 2.5])); assert(!ET.addWires(g, 'p', 3, 1)); assert(ET.setWires(g, 'p', 2.5, 0)); assert(!('wires' in g.pipes[0])); assert(!ET.addWires(g, 'nincs', 2.5, 1));
  assert(!ET.pipeIssues(g, g.pipes[0], ET.homeLayout(g.rooms, g.links)).some(e => e.code === 'telitett')); g.pipes[0].size = 16; ET.addWires(g, 'p', 2.5, 4); assert(ET.pipeIssues(g, g.pipes[0], ET.homeLayout(g.rooms, g.links)).some(e => e.code === 'telitett'));
});

t('Vezetékjavaslat a körökből: körönként 3, háromfázisúnál 5 szál a kör keresztmetszetével; átvétel után az eltérést jelzi, az adatot nem írja át', () => {
  const p = plan(PH([PP('p', 'e', 'd1', RN('aljzat')), PP('q', 'd1', 'd2', RN('fal'))])), list = ET.circuits(p).map(c => c.dev), pick = cs => list.filter(d => d.circuit.cs === cs && !ET.is3P(d)), a = pick(2.5)[0], b = pick(1.5)[0], O = id => ET.wireOffer(p, id || 'p'), was = () => JSON.stringify(p.home.pipes);
  assert.strictEqual(O().state, 'nincs'); ET.assignCircuit(p, ['d1'], a.id); const start = was(); assert.deepStrictEqual([O().state, O().wires, O().three, O().live], ['uj', W([3, 2.5]), false, false]); assert.strictEqual(O('q').state, 'nincs'); ET.assignCircuit(p, ['d2'], b.id); assert.deepStrictEqual(O().wires, W([3, 1.5], [3, 2.5])); assert.deepStrictEqual(O('q').wires, W([3, 1.5])); assert.strictEqual(was(), start, 'magától nem ír');
  assert(ET.takeOffer(p, 'p')); assert.strictEqual(O().state, 'egyezik'); assert.deepStrictEqual(p.home.pipes[0].wires, W([3, 1.5], [3, 2.5]));
  const kept = was(); b.circuit.cs = 2.5; assert.strictEqual(O().state, 'valtozott'); assert.deepStrictEqual(O().wires, W([6, 2.5])); assert.strictEqual(was(), kept); assert(ET.keepWires(p, 'p')); assert.strictEqual(O().state, 'kezi'); assert.deepStrictEqual(p.home.pipes[0].wires, W([3, 1.5], [3, 2.5])); assert(!ET.keepWires(p, 'p'));
  ET.assignCircuit(p, ['d1', 'd2'], null); assert.deepStrictEqual([O().state, O().wires], ['valtozott', null]); assert(!ET.takeOffer(p, 'p')); assert(ET.keepWires(p, 'p')); assert.strictEqual(O().state, 'nincs');
  // háromfázisú kör; a választékban nem szereplő keresztmetszet kimarad, és megmondja; kapcsoló és lámpa
  a.type = 'mcb'; a.params.poles = '3P'; a.circuit.cs = 4; ET.assignCircuit(p, ['d2'], a.id); assert.deepStrictEqual([O().wires, O().three], [W([5, 4]), true]); a.circuit.cs = 25; assert.deepStrictEqual([O().wires, O().skip.map(k => k.cs)], [null, [25]]); a.circuit.cs = null; assert.deepStrictEqual(O().skip.map(k => k.cs), [null]);
  ET.fittingById(p.home, 'd2').kind = 'valto'; assert.deepStrictEqual([O().live, O('q').live], [false, true]); ET.fittingById(p.home, 'd1').kind = 'lampa'; assert(O().live);
});

// ---- Automatikus csövezés (js/home-auto.js) ----
const AR = (id, x, y, w, h, openings = [], height = 2700) => ({ id, name: id.toUpperCase(), height, level: 0, at: { x, y, rot: 0 }, walls: [w, h, w, h].map((len, i) => ({ id: id + (i + 1), len, turn: 'jobb' })), openings: openings.map((o, i) => ({ id: id + 'o' + i, height: 2100, ...o })) });
const AD = (wall, left, x) => ({ type: 'ajto', wall, left, width: 900, hinge: 'bal', swing: 'be', ...x }), AW = (wall, left, width, x) => ({ type: 'ablak', wall, left, width, sill: 900, height: 1400, ...x });
const AF = (id, kind, room, wall, at, height) => ({ id, kind, room, name: '', circuit: null, on: 'fal', wall, at, height, ...(kind === 'dugalj' ? { count: 1 } : {}) }), AL = (id, room, x, y) => ({ id, kind: 'lampa', room, name: '', circuit: null, on: 'mennyezet', x, y });
const AO = x => ({ rooms: null, spine: null, branch: null, each: false, lamp: 'fodem', wires: false, ...x }), auto = (home, o) => { const p = plan(home), was = JSON.stringify(home), r = ET.autoPipe(p, AO(o)); assert.strictEqual(JSON.stringify(p.home), was, 'a terv magától nem változik'); return r; };
const made = (r, a, b) => r.home.pipes.filter(c => c.a === a && c.b === b), errs = r => r.notes.filter(e => e.level === 'error').map(e => e.text);
// Minden új cső hibátlan és 90 fokos; újra lefuttatva semmi nem változik
const sound = (r, o) => {
  const lay = ET.homeLayout(r.home.rooms, r.home.links); r.spines.concat(r.branches).forEach(id => { const c = r.home.pipes.find(x => x.id === id); assert.deepStrictEqual(ET.pipeIssues(r.home, c, lay).filter(e => e.level === 'error'), [], JSON.stringify(c)); assert(!ET.pipeSkew(r.home, c, lay), 'ferde: ' + JSON.stringify(c)); });
  r.boxes.forEach(id => assert.deepStrictEqual(ET.fittingIssues(r.home, ET.fittingById(r.home, id)), [])); const p = plan(r.home), again = ET.autoPipe(p, AO(o)); assert.deepStrictEqual([again.boxes, again.spines, again.branches], [[], [], []]); assert.strictEqual(JSON.stringify(again.home), JSON.stringify(r.home)); return lay;
};
const FLAT = () => ({ rooms: [AR('elo', 0, 0, 4000, 2000, [AD('elo1', 300), AD('elo2', 500), AD('elo3', 300)]), AR('nap', 0, 2100, 5000, 4000, [AD('nap1', 2800), AW('nap3', 1500, 2000)]), AR('ha', 0, -3100, 4000, 3000, [AD('ha3', 2800), AW('ha1', 1000, 1500)]), AR('fu', 4100, 0, 2500, 2000, [AD('fu4', 600)])],
  fittings: [AF('e', 'eloszto', 'elo', 'elo4', 1000, 1500), AF('k0', 'kapcsolo', 'elo', 'elo1', 1400, 1100), AL('l0', 'elo', 2000, 1000), AF('d1', 'dugalj', 'nap', 'nap3', 500, 300), AF('d2', 'dugalj', 'nap', 'nap3', 2500, 300), AF('d3', 'dugalj', 'nap', 'nap2', 1000, 300), AF('d4', 'dugalj', 'nap', 'nap2', 1080, 300), AF('k1', 'kapcsolo', 'nap', 'nap1', 3850, 1100), AL('l1', 'nap', 2500, 2000),
    AF('d5', 'dugalj', 'ha', 'ha4', 500, 300), AF('d6', 'dugalj', 'ha', 'ha2', 800, 300), AL('l2', 'ha', 2000, 1500), AF('k2', 'kapcsolo', 'ha', 'ha3', 2600, 1100), AF('d7', 'dugalj', 'fu', 'fu1', 1200, 1100), AL('l3', 'fu', 1200, 1000), AF('ki', 'kiallas1', 'fu', 'fu2', 900, 1800)] });

old('Automatikus csövezés, egy szoba: doboz az ajtó mellett, 40 cm-rel a mennyezet alatt; a cső a falon a legrövidebb úton, felesleges pont nélkül; a lámpáé a födémben vagy a falban', () => {
  const home = () => ({ rooms: [AR('a', 0, 0, 5000, 4000, [AD('a1', 1000, { hinge: 'jobb' })])], fittings: [AF('e', 'eloszto', 'a', 'a1', 400, 1500), AF('d', 'dugalj', 'a', 'a2', 1000, 300), AL('l', 'a', 2500, 2000)] }), r = auto(home()), lay = sound(r), b = ET.fittingById(r.home, r.boxes[0]);
  assert.deepStrictEqual([r.boxes.length, r.spines.length, r.branches.length, errs(r), r.loose], [1, 1, 2, [], false]); assert.deepStrictEqual([b.kind, b.room, b.on, b.wall, b.height], ['doboz', 'a', 'fal', 'a1', 2300]); assert(b.at < 1000 && b.at > 400 || b.at > 1900 && b.at < 2900, 'az ajtó mellett: ' + b.at);
  const len = (a, z) => ET.pipeShape(r.home, made(r, a, z)[0], lay).len; assert.strictEqual(len('e', b.id), 800 + Math.abs(b.at - 400), 'fel, majd a falon'); assert.strictEqual(len(b.id, 'd'), 5000 - b.at + 1000 + 2000); assert(made(r, b.id, 'd')[0].runs.every(x => x.on === 'fal' && x.pts.length === 2), 'csak a sarkon és ahol lefordul'); assert.strictEqual(made(r, 'e', b.id)[0].runs[0].pts.length, 1);
  const up = ET.pipeShape(r.home, made(r, b.id, 'l')[0], lay); assert.deepStrictEqual([up.by.fal, up.by.fodem], [400, Math.abs(b.at - 2500) + 2000 + 2 * ET.PIPE_DEPTHS.fodem], 'a falban fel, a födémben a fallal párhuzamosan'); assert(r.lamps); assert(made(r, 'e', b.id).every(c => !('size' in c) && !('wires' in c)), 'méretet nem talál ki');
  const f = auto(home(), { lamp: 'fal', spine: 25, branch: 16 }), slab = x => { const l = ET.homeLayout(x.home.rooms); return ET.pipeShape(x.home, made(x, x.boxes[0], 'l')[0], l).by.fodem; }; sound(f, { lamp: 'fal' }); assert(slab(f) <= slab(r)); assert.strictEqual(made(f, 'e', f.boxes[0])[0].size, 25); assert(f.branches.every(id => f.home.pipes.find(c => c.id === id).size === 16));
  // más mélység a tervben: a doboz és a cső is ott
  const deep = home(); deep.below = 300; assert.strictEqual(auto(deep).home.fittings[3].height, 2400);
});

t('Automatikus csövezés, több szoba: szobánként egy doboz és egy gerinc a falakban, minden szerelvényhez külön leágazás; a szobák választhatók, a többit később pótolja', () => {
  const r = auto(FLAT()); sound(r); assert.deepStrictEqual([r.boxes.length, r.spines.length, r.branches.length, r.notes, r.over, r.unsure], [4, 4, 15, [], [], false]);
  assert.deepStrictEqual(r.boxes.map(id => ET.fittingById(r.home, id).room).sort(), ['elo', 'fu', 'ha', 'nap']); r.spines.forEach(id => { const c = r.home.pipes.find(x => x.id === id); assert.strictEqual(c.a, 'e'); assert(r.boxes.includes(c.b)); assert.deepStrictEqual(c.runs.map(x => x.on), ['fal']); });
  FLAT().fittings.slice(1).forEach(f => { const l = r.home.pipes.filter(c => c.b === f.id); assert.strictEqual(l.length, 1, f.id); assert.strictEqual(ET.fittingById(r.home, l[0].a).room, f.room); }); const R = ET.homeCircuits(plan(r.home)); FLAT().fittings.slice(1).forEach(f => assert(R.fits[f.id].reach, f.id));
  const one = auto(FLAT(), { rooms: ['ha'] }); assert.deepStrictEqual([one.boxes.length, one.spines.length, one.branches.length], [1, 1, 4]); const rest = ET.autoPipe(plan(one.home), AO()); assert.deepStrictEqual([rest.boxes.length, rest.spines.length, rest.branches.length], [3, 3, 11]); assert.strictEqual(JSON.stringify(rest.home.pipes.slice(0, 5)), JSON.stringify(one.home.pipes)); assert.deepStrictEqual(auto(FLAT(), { rooms: [] }).home, FLAT());
});

old('Automatikus csövezés, L alakú szoba: a cső a beugró sarkon is a falakat követi, a rövidebb irányban', () => {
  const a = AR('a', 0, 0, 5000, 4500); a.walls = [[5000, 'jobb'], [3000, 'jobb'], [2000, 'bal'], [1500, 'jobb'], [3000, 'jobb'], [4500, 'jobb']].map(([len, turn], i) => ({ id: 'a' + (i + 1), len, turn }));
  const r = auto({ rooms: [a], fittings: [AF('e', 'eloszto', 'a', 'a1', 4800, 1500), AF('b', 'doboz', 'a', 'a2', 1000, 2300), AF('d', 'dugalj', 'a', 'a4', 500, 300)] }), lay = sound(r); assert.deepStrictEqual([r.boxes.length, r.spines.length, r.branches.length], [0, 1, 1]);
  assert.strictEqual(ET.pipeShape(r.home, made(r, 'e', 'b')[0], lay).len, 800 + 200 + 1000); assert.strictEqual(ET.pipeShape(r.home, made(r, 'b', 'd')[0], lay).len, 2000 + 2000 + 500 + 2000);
});

t('Automatikus csövezés: a meglévő dobozt használja, a kézi csőhöz és szerelvényhez nem nyúl, a már bekötötthöz nem húz még egyet', () => {
  const h = FLAT(); h.fittings.push(AF('sajat', 'doboz', 'nap', 'nap4', 2000, 2300)); [{ a: 'e', b: 'd1', runs: [{ on: 'aljzat', pts: [] }] }, { a: 'sajat', b: 'd3', runs: [{ on: 'fal', pts: [] }] }, { a: 'k2', b: 'd6', runs: [{ on: 'aljzat', pts: [] }] }].forEach(c => assert(ET.addPipe(h, c).ok)); const was = copy(h), r = auto(h); sound(r);
  assert.deepStrictEqual(r.home.pipes.slice(0, 3), was.pipes); assert.deepStrictEqual(r.home.fittings.slice(0, was.fittings.length), was.fittings); assert(!r.boxes.some(id => ET.fittingById(r.home, id).room === 'nap')); assert.strictEqual(made(r, 'e', 'sajat').length, 1);
  assert.deepStrictEqual(['d1', 'd3'].map(id => r.home.pipes.filter(c => c.b === id).length), [1, 1]); assert.strictEqual(made(r, 'sajat', 'd2').length, 1); assert.strictEqual(r.home.pipes.filter(c => c.b === 'k2' || c.b === 'd6').length, 2, 'a felfűzött pár egy leágazást kap');
});

t('Automatikus csövezés: hiányzó belmagasság, elosztó vagy külön álló szoba: érthető mondat, a többi elkészül, magasságot nem talál ki', () => {
  const h = FLAT(); h.rooms[3].height = null; let r = auto(h); sound(r); assert.deepStrictEqual([r.boxes.length, r.spines.length], [3, 3]); assert.strictEqual(r.notes.length, 1); assert(/FU: hiányzik a belmagasság/.test(errs(r)[0])); assert.deepStrictEqual([r.notes[0].room, r.notes[0].focus], ['fu', 'room:height']); assert.strictEqual(r.home.rooms[3].height, null);
  const no = FLAT(); no.fittings.shift(); r = auto(no); assert.deepStrictEqual([r.boxes.length, r.spines.length, r.branches.length], [4, 0, 15]); assert.deepStrictEqual(r.notes.map(e => e.tool), ['eloszto']);
  const far = FLAT(); far.rooms[3].at.x = 9000; r = auto(far); sound(r); assert.deepStrictEqual([r.boxes.length, r.spines.length, r.branches.length], [4, 3, 15]); assert(/FU: külön áll/.test(errs(r)[0])); assert.strictEqual(r.notes[0].room, 'fu');
  const blind = FLAT(); blind.fittings[3].height = null; r = auto(blind); assert.strictEqual(r.branches.length, 14); assert.deepStrictEqual(r.notes.map(e => [e.fitting, e.focus]), [['d1', 'room:ft:height']]);
  const hall = FLAT(); hall.rooms[0].height = null; r = auto(hall); assert.strictEqual(r.spines.length, 0); assert(errs(r).length && r.branches.length === 13); assert.deepStrictEqual([auto({ rooms: [], fittings: [] }).notes, ET.autoRooms({ rooms: [] })], [[], []]);
});

t('Automatikus csövezés: körönként külön gerinc a kör jelével, a vezetékek csak kérésre; a „nem fér el” az összegzésben is', () => {
  const p = plan(FLAT()), ids = ET.circuits(p).map(c => c.dev.id); ET.assignCircuit(p, ['d1', 'd2', 'd5', 'k0'], ids[0]); ET.assignCircuit(p, ['d3', 'l1'], ids[1]);
  let r = ET.autoPipe(p, AO({ each: true })); sound(r, { each: true }); const box = room => r.boxes.find(id => ET.fittingById(r.home, id).room === room), nap = made(r, 'e', box('nap')); assert.deepStrictEqual(nap.map(c => c.circuit || null).sort(), [ids[0], ids[1], null].sort()); assert(r.notes.every(e => e.level === 'warn')); assert(r.home.pipes.every(c => !c.wires));
  const R = ET.homeCircuits({ ...p, home: r.home }); nap.filter(c => c.circuit).forEach(c => assert.deepStrictEqual(R.pipes[c.id], [c.circuit], 'a kör a saját csövén megy')); assert.deepStrictEqual(ET.normalize(copy({ ...p, home: r.home }), S).home, r.home, 'megnyitáskor megmarad');
  r = ET.autoPipe(p, AO({ wires: true, spine: 16, branch: 16 })); const common = made(r, 'e', box('nap'))[0]; assert(common.wires && common.wires.length); r.spines.concat(r.branches).forEach(id => { const c = r.home.pipes.find(x => x.id === id); if (c.wires) assert.strictEqual(r.over.includes(id), ET.pipeFill(16, c.wires).state === 'nem'); }); r = ET.autoPipe(p, AO({ wires: true })); assert.strictEqual(r.bare, 0, 'a meg nem adott méret a vezetékekhez választva'); r.home.pipes.filter(c => c.wires).forEach(c => { assert.strictEqual(ET.pipeFill(c.size, c.wires).state, 'elfer'); assert(Object.keys(ET.PIPE_FILL).every(mm => mm >= c.size || ET.pipeFill(Number(mm), c.wires).state !== 'elfer'), 'a legkisebb jó'); });
});

t('Automatikus csövezés, felfűzött dugaljak: körönként egymás után, a dugalj magasságában, ajtót kikerülve; rövidebb, mint külön; alapból nincs', () => {
  const row = (openings = []) => ({ rooms: [AR('a', 0, 0, 6000, 4000, openings)], fittings: [AF('e', 'eloszto', 'a', 'a1', 400, 1500), AF('b', 'doboz', 'a', 'a1', 800, 2300), AF('d1', 'dugalj', 'a', 'a3', 1000, 300), AF('d2', 'dugalj', 'a', 'a3', 3000, 300), AF('d3', 'dugalj', 'a', 'a3', 5000, 300), AF('k', 'kapcsolo', 'a', 'a2', 500, 1100)] });
  const len = (r, a, b) => { const c = r.home.pipes.find(x => x.a === a && x.b === b || x.a === b && x.b === a); return c && ET.pipeShape(r.home, c, ET.homeLayout(r.home.rooms)).len; };
  let r = auto(row(), { chain: true }); sound(r, { chain: true }); assert.deepStrictEqual([len(r, 'd1', 'd2'), len(r, 'd2', 'd3')], [2000, 2000], 'vízszintesen, a dugalj magasságában'); assert.strictEqual(r.home.pipes.filter(c => c.a === 'b').length, 2, 'egy a dugaljakhoz, egy a kapcsolóhoz'); assert(r.len < auto(row()).len); assert.strictEqual(auto(row()).home.pipes.filter(c => c.a === 'b').length, 4);
  r = auto(row([AD('a3', 1600)]), { chain: true }); sound(r, { chain: true }); assert(len(r, 'd1', 'd2') > 2000, 'az ajtó fölött'); // más kör: külön lánc
  const p = plan(row()), ids = ET.circuits(p).map(c => c.dev.id); ET.assignCircuit(p, ['d1', 'd3'], ids[0]); ET.assignCircuit(p, ['d2'], ids[1]); r = ET.autoPipe(p, AO({ chain: true })); assert(len(r, 'd1', 'd3')); assert(len(r, 'b', 'd2')); assert(!len(r, 'd1', 'd2'));
});

t('Új kör a szerelvényből: típus és név a fajtából és a szobából; a belmagasság az előző szobáé', () => {
  const home = { rooms: [AR('n', 0, 0, 5000, 4000), AR('f', 5100, 0, 2000, 2000)], fittings: [AL('l', 'n', 2000, 1000), AF('k', 'valto', 'n', 'n1', 500, 1100), AF('d', 'dugalj', 'n', 'n2', 500, 300), AF('fd', 'dugalj', 'f', 'f1', 500, 1100), AF('k1', 'kiallas1', 'f', 'f2', 500, 1500), { ...AF('bo', 'kiallas1', 'f', 'f3', 500, 1500), name: 'Bojler' }, AF('k3', 'kiallas3', 'n', 'n3', 500, 600)] };
  home.rooms[0].name = 'Nappali'; home.rooms[1].name = 'Fürdő'; const p = plan(home), H = id => { const h = ET.circuitHint(p, id); return [h.ctype, h.name, h.three]; }; ET.circuits(p).forEach(c => { c.dev.circuit.name = ''; }); p.meta.supply = '3F';
  assert.deepStrictEqual(['l', 'k', 'd', 'fd', 'k1', 'bo', 'k3'].map(H), [['vilagitas', 'Nappali világítás', false], ['vilagitas', 'Nappali világítás', false], ['dugalj', 'Nappali dugalj', false], ['furdo', 'Fürdő dugalj', false], ['egyeb', 'Fürdő kiállás', false], ['bojler', 'Bojler', false], ['egyeb', 'Nappali kiállás', true]]);
  ET.circuits(p)[0].dev.circuit.name = 'Nappali világítás'; assert.strictEqual(H('l')[1], 'Nappali világítás 2'); p.home.rooms[0].name = ''; assert.strictEqual(H('d')[1], 'Dugalj'); assert.strictEqual(ET.circuitHint(p, 'nincs'), null);
  const R = h => ({ height: h }), run = (a, b) => { const n = ET.takeHeights(a, b); return [n, b.map(r => r.height)]; }; assert.deepStrictEqual(run([R(2700), R(null)], [R(null), R(2500), R(null)]), [2, [2700, 2500, 2500]]); assert.deepStrictEqual(run([], [R(null), R(2600)]), [0, [null, 2600]]);
});

t('Automatikus csövezés: 250 véletlen lakás: hibátlan, 90 fokos csövek, a meglévő érintetlen, újra futtatva nem változik, ami kimarad, arról szól', () => {
  let seed = 20261223; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, ri = (a, b) => Math.floor(a + rnd() * (b - a + 1)), one = l => l[ri(0, l.length - 1)]; let pipes = 0;
  for (let k = 0; k < 250; k++) {
    const X = [0], Y = [0], rooms = [], fittings = [], cols = ri(1, 3), rows = ri(1, 3); for (let i = 0; i < cols; i++) X.push(X[i] + one([1500, 2400, 3000, 4150, 5000]) + 100); for (let i = 0; i < rows; i++) Y.push(Y[i] + one([1400, 2000, 3000, 4350]) + 100);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if (rnd() > .1 || !rooms.length) { const w = X[i + 1] - X[i] - 100, h = Y[j + 1] - Y[j] - 100, r = AR('r' + i + j, X[i], Y[j], w, h, [], rnd() < .05 ? null : one([2700, 2700, 2700, 3000])); if (rnd() < .3 && w >= 2400 && h >= 2000) r.walls = [[w, 'jobb'], [h - 600, 'jobb'], [800, 'bal'], [600, 'jobb'], [w - 800, 'jobb'], [h, 'jobb']].map(([len, turn], q) => ({ id: r.id + (q + 1), len, turn })); rooms.push(r); }
    let c = 0; rooms.forEach(r => {
      for (let q = ri(0, 3); q--;) { const w = one(r.walls), W = one([700, 900, 1500]); if (w.len < W + 100) continue; const o = rnd() < .7 ? AD(w.id, ri(0, w.len - W), { height: one([2100, 2100, 2400, null]) }) : AW(w.id, ri(0, w.len - W), W); if (!r.openings.some(x => x.wall === w.id && x.left < o.left + W && x.left + x.width > o.left)) r.openings.push({ height: 2100, ...o, id: r.id + 'o' + q, width: W }); }
      for (let q = ri(0, 6); q--;) { const w = one(r.walls), kind = one(['dugalj', 'dugalj', 'kapcsolo', 'lampa', 'kiallas1']), core = ET.roomCore(ET.roomShape(r)), f = kind === 'lampa' ? AL('f' + c++, r.id, core.x + ri(0, core.w), core.y + ri(0, core.h)) : AF('f' + c++, kind, r.id, w.id, ri(0, w.len), kind === 'dugalj' ? 300 : 1100); if (!ET.fittingIssues({ rooms }, f).some(e => e.level === 'error')) fittings.push(f); }
    });
    const er = one(rooms), ew = one(er.walls); fittings.push(AF('e', 'eloszto', er.id, ew.id, ri(0, ew.len), 1500)); const home = { rooms, fittings }; if (fittings.length > 3 && rnd() < .5) ET.addPipe(home, { a: fittings[0].id, b: fittings[1].id, runs: [{ on: 'aljzat', pts: [] }] });
    const o = { lamp: one(['fodem', 'fal']), chain: k % 2 === 1, shared: k % 3 === 1 }, was = copy(home), r = auto(home, o), old = (was.pipes || []).length; sound(r, o); pipes += r.spines.length + r.branches.length; assert.deepStrictEqual((r.home.pipes || []).slice(0, old), was.pipes || []); assert.deepStrictEqual(r.home.fittings.slice(0, was.fittings.length), was.fittings);
    const R = ET.homeCircuits(plan(r.home)); if (fittings.some(f => f.kind !== 'eloszto' && !R.fits[f.id].reach)) assert(errs(r).length, 'szó nélkül kimaradt: ' + JSON.stringify(home));
  }
  assert(pipes > 1000, String(pipes));
});

// ---- Mennyiségek és a kötődoboz bekötése (js/home-measure.js, js/home-box.js) ----
// elosztó –4 m falban– d1 –2 m falban– d2: Szilveszternek megmutatott számpéldák (2026-12-23)
const RUN = () => ({ rooms: [AR('a', 0, 0, 9000, 4000)], fittings: [AF('e', 'eloszto', 'a', 'a1', 1000, 1500), AF('d1', 'dugalj', 'a', 'a1', 5000, 300), AF('d2', 'dugalj', 'a', 'a1', 7000, 300)],
  pipes: [{ id: 'p1', a: 'e', b: 'd1', size: 20, runs: [{ on: 'fal', pts: [{ id: 'q1', room: 'a', wall: 'a1', at: 1000, height: 2300 }, { id: 'q2', room: 'a', wall: 'a1', at: 5000, height: 2300 }] }] }, { id: 'p2', a: 'd1', b: 'd2', size: 16, runs: [{ on: 'fal', pts: [] }] }] });
t('Mennyiség: a jóváhagyott számpéldák; szakaszonként, méretenként; a vezeték az érszámból; csak a végén kerekít felfelé', () => {
  const home = RUN(), near = (a, b) => assert(Math.abs(a - b) < .001, a + ' ≠ ' + b); home.pipes[0].wires = [{ n: 2, cs: 1.5, t: 'H07V-K' }, { n: 3, cs: 2.5 }]; home.pipes[1].wires = [{ n: 3, cs: 2.5 }]; let p = plan(home), M = ET.homeMeasure(p);
  assert.deepStrictEqual(M.rows.map(r => [r.id, r.raw, r.size, r.sure]), [['p1', 6800, 20, true], ['p2', 2000, 16, true]]); near(M.rows[0].len, 8160); near(M.rows[1].len, 2400); assert.deepStrictEqual(M.lacks, { len: [], size: [], wires: [] });
  assert.deepStrictEqual(M.wires.map(w => [w.cs, w.t, w.raw]), [[1.5, 'H07V-K', 13600], [2.5, null, 26400]]); near(M.wires[1].len, 31680);
  assert.deepStrictEqual(ET.homeBom(p).map(x => [x.name, x.qty]), [['Dugalj', 2], ['Gégecső 16 mm', 3], ['Gégecső 20 mm', 9], ['Vezeték H07V-K 1,5 mm², szerep nélkül', 17], ['Vezeték 2,5 mm², szerep nélkül', 32]]); assert(ET.homeBom(p)[2].detail.includes('6,80 m + 20% ráhagyás'));
  home.pipes[1].size = 20; assert.strictEqual(ET.homeBom(plan(home))[1].qty, 11, '10,56 m egy méretből'); assert.strictEqual(ET.wholeMetres(3000.0000001), 3);
  p = plan(home); const b = ET.bom(p, S); assert.deepStrictEqual(b.items.filter(i => i.group === 'Lakás').map(i => [i.name, i.qty, i.unit]), [['Dugalj', 2, 'db'], ['Gégecső 20 mm', 11, 'm'], ['Vezeték H07V-K 1,5 mm², szerep nélkül', 17, 'm'], ['Vezeték 2,5 mm², szerep nélkül', 32, 'm']]); assert(ET.bomCsv(p, S).includes('Lakás;"Gégecső 20 mm') || ET.bomCsv(p, S).includes('Lakás;Gégecső 20 mm'));
  ET.setHomeWire(p.home, 'H07V-U'); ET.setHomeSpare(p.home, 0); assert.deepStrictEqual(ET.homeBom(p).map(x => x.name + ' ' + x.qty), ['Dugalj 2', 'Gégecső 20 mm 9', 'Vezeték H07V-K 1,5 mm², szerep nélkül 14', 'Vezeték H07V-U 2,5 mm², szerep nélkül 27']); assert.deepStrictEqual(ET.normalize(copy(p), S).home, p.home);
  { const a = copy(p.home), c = a.pipes.find(x => x.wires), w = c.wires[0]; ET.chooseWireType(a, c.id, w.cs, 'H07V-R'); assert.strictEqual(a.wtype, 'H07V-R'); assert(!('t' in w)); ET.chooseWireType(a, c.id, w.cs, 'H07V-K', true, 'H07V-U'); assert.deepStrictEqual([a.wtype, w.t], ['H07V-U', 'H07V-K']); assert(!ET.chooseWireType(a, c.id, w.cs, 'H07V-K', true)); }
  ET.setHomeSpare(p.home, 20); assert(!('spare' in p.home)); p.home.spare = 'x'; p.home.wtype = 'rossz'; const n = ET.normalize(copy(p), S).home; assert(!('spare' in n) && !('wtype' in n));
  delete home.pipes[0].size; delete home.pipes[0].wires; home.fittings[1].height = null; M = ET.homeMeasure(plan(home)); assert.deepStrictEqual([M.lacks.size, M.lacks.wires], [['p1'], ['p1']]); assert(M.lacks.len.includes('p1')); assert(ET.homeBom(plan(home)).some(x => /legalább/.test(x.detail)));
  assert.deepStrictEqual(ET.homeBom(plan({ rooms: [], fittings: [] })), []);
});

t('Kör hossza a rajzból: a legtávolabbi szerelvényig, ráhagyással; a kézzel beírtat nem írja felül; ha már nem számolható, kiürül', () => {
  const p = plan(RUN()), c = ET.circuits(p).map(x => x.dev), keep = () => ET.keepCircuitLengths(p); ET.assignCircuit(p, ['d1', 'd2'], c[0].id); ET.assignCircuit(p, ['d1'], c[1].id); ET.assignCircuit(p, ['d1', 'd2'], c[0].id); c[0].circuit.length = 0; keep();
  assert.deepStrictEqual([c[0].circuit.length, c[0].circuit.lengthFrom], [10.56, 'rajz']); assert.strictEqual(keep(), 0); p.home.spare = 0; keep(); assert.strictEqual(c[0].circuit.length, 8.8); delete p.home.spare;
  c[0].circuit.length = 15; delete c[0].circuit.lengthFrom; keep(); assert.strictEqual(c[0].circuit.length, 15); c[0].circuit.lengthFrom = 'rajz'; keep(); assert.strictEqual(c[0].circuit.length, 10.56);
  ET.removePipe(p.home, 'p2'); keep(); assert.deepStrictEqual([c[0].circuit.length, 'lengthFrom' in c[0].circuit], [0, false]); assert.strictEqual(ET.circuitRun(p, c[0].id, ET.homeCircuits(p)), null);
});

const BOX = () => { const h = RUN(); h.fittings.push(AF('b', 'doboz', 'a', 'a1', 3000, 2300), AF('k', 'kapcsolo', 'a', 'a1', 8000, 1100), AL('l', 'a', 3000, 2000)); h.pipes = [['pe', 'e', 'b'], ['pd', 'b', 'd1'], ['pk', 'b', 'k'], ['pl', 'l', 'b']].map(([id, a, b]) => ({ id, a, b, runs: [{ on: 'fal', pts: [] }] })); return h; };
t('Kötődoboz: honnan jön és hová megy a cső, melyik kör melyik ere; a ki nem osztott ér szerepét nem találja ki', () => {
  const p = plan(BOX()), c = ET.circuits(p).map(x => x.dev); c[0].circuit.cs = 2.5; c[1].circuit.cs = 1.5; ET.assignCircuit(p, ['d1'], c[0].id); ET.assignCircuit(p, ['k', 'l'], c[1].id); const V = () => ET.boxView(p, 'b'), say = id => V().pipes.find(q => q.id === id).cores.map(x => [x.circuit && ET.circuits(p).find(k => k.dev.id === x.circuit).no, x.role, x.cs]);
  assert.deepStrictEqual(V().pipes.map(q => [q.id, q.other, q.from, q.guess]), [['pe', 'e', true, true], ['pd', 'd1', false, true], ['pk', 'k', false, true], ['pl', 'l', false, true]]); assert.deepStrictEqual(say('pd'), [[1, 'L', 2.5], [1, 'N', 2.5], [1, 'PE', 2.5]]); assert.strictEqual(say('pe').length, 6);
  assert.deepStrictEqual(say('pk'), [[2, 'L', 1.5], [2, 'K', 1.5]], 'egypólusú kapcsoló: fázis és kapcsolt szál'); ET.setWires(p.home, 'pl', 1.5, 4); assert.deepStrictEqual(say('pl').map(x => x[1]), ['L', 'N', 'PE', null]);
  const extra = V().pipes[3].cores[3].end; assert(ET.nameCore(p.home, extra, 'K')); assert(!ET.nameCore(p.home, extra, 'K')); assert.strictEqual(say('pl')[3][1], 'K'); assert.deepStrictEqual(ET.normalize(copy(p), S).home, p.home); assert(ET.nameCore(p.home, extra, null)); assert(!('cores' in p.home.pipes[3]));
});

t('Kötődoboz: kötés, bővítés, összevonás, kivétel, bontás; a hibás kötést jelzi, nem tiltja; törölt cső vége kikerül; mentve marad, másoláskor nem megy át', () => {
  const p = plan(BOX()), c = ET.circuits(p).map(x => x.dev); c[0].circuit.cs = c[1].circuit.cs = 1.5; ET.assignCircuit(p, ['d1'], c[0].id); ET.assignCircuit(p, ['l'], c[1].id); const f = () => ET.fittingById(p.home, 'b'), E = (pipe, no, r) => pipe + '|' + c[no].id + '.' + r, J = (a, b) => ET.joinCores(p.home, 'b', a, b), said = () => ET.boxView(p, 'b').joins.map(j => j.issues.map(e => e.level));
  assert(!('joins' in f())); assert(J(E('pe', 0, 'PE'), E('pd', 0, 'PE'))); assert(!J(E('pd', 0, 'PE'), E('pe', 0, 'PE'))); assert(J(E('pe', 1, 'PE'), E('pl', 1, 'PE'))); assert.strictEqual(f().joins.length, 2); assert(J(E('pe', 0, 'PE'), E('pe', 1, 'PE'))); assert.strictEqual(f().joins.length, 1); assert.strictEqual(f().joins[0].length, 4); assert.deepStrictEqual(said(), [[]], 'a föld közös lehet');
  J(E('pe', 0, 'L'), E('pd', 0, 'L')); J(E('pe', 0, 'N'), E('pl', 1, 'N')); assert.deepStrictEqual(said(), [[], [], ['warn']]); J(E('pd', 0, 'N'), E('pl', 1, 'L')); assert.deepStrictEqual(said()[3], ['error', 'warn']);
  assert.deepStrictEqual(ET.normalize(copy(p), S).home, p.home); assert(ET.dropJoin(p, 'b', 3)); assert(ET.splitCore(p, 'b', E('pl', 1, 'N'))); assert.strictEqual(f().joins.length, 2); assert(!ET.splitCore(p, 'b', 'nincs|x'));
  ET.removePipe(p.home, 'pl'); ET.keepJoins(p); assert.deepStrictEqual(f().joins.map(l => l.length), [3, 2]); ET.removePipe(p.home, 'pd'); ET.removePipe(p.home, 'pe'); ET.keepJoins(p); assert(!('joins' in f()));
  const bad = plan(BOX()); bad.home.fittings.find(x => x.id === 'b').joins = [['a|b', 'a|b'], 7, ['a|x', null, 'c|y'], ['a|x', 'd|z']]; bad.home.fittings.find(x => x.id === 'd1').joins = [['a|b', 'c|d']]; bad.home.pipes[0].cores = { x: 'rossz' }; const n = ET.normalize(bad, S).home; assert.deepStrictEqual(n.fittings.map(x => x.joins).filter(Boolean), [[['a|x', 'c|y']]]); assert(!('cores' in n.pipes[0]));
});

// ---- A tervezés négy lépése és a szekrény összeállítása (js/home-plan.js) ----
const PLAN_HOME = () => ({ rooms: [AR('a', 0, 0, 9000, 4000), AR('b', 0, 4100, 9000, 4000)], fittings: [AF('e', 'eloszto', 'a', 'a1', 1000, 1500), AF('d1', 'dugalj', 'a', 'a1', 5000, 300), AF('d2', 'dugalj', 'a', 'a1', 7000, 300), AF('k1', 'kapcsolo', 'a', 'a1', 3000, 1100), AL('l1', 'a', 3000, 2000), AF('d3', 'dugalj', 'b', 'b1', 5000, 300), AF('x1', 'kiallas1', 'b', 'b1', 2000, 1200)] });
const bareP = home => { const p = ET.newProject(S, null); p.home = home; return p; };
// n darab kör, a megadott típusokkal
const ringed = (types, cab) => { const p = bareP(PLAN_HOME()); Object.assign(p.cabinet, cab || { rows: 4, modules: 18 }); while (p.rows.length < p.cabinet.rows) p.rows.push([]); types.forEach((k, i) => { const d = ET.newDevice('mcb', S, '1F'); ET.applyCircuitDefaults(d, k, S); d.circuit.name = 'K' + (i + 1); assert(ET.addDevice(p, d, null).ok); }); return p; };
const RULES = (max, own) => ({ ...S.rules, maxPerFi: max, fiSet: true, fiOwn: own || [] }), ringNames = l => l.map(c => c.dev.circuit.name), fiSets = P => P.groups.map(g => ringNames(g.list).join('+'));

t('Körök javaslata: szobánként fény és dugalj, a kiállás külön; összevonás, meglévő kör, kihagyás; egy lépésben kerül be', () => {
  const p = bareP(PLAN_HOME()), was = copy(p), g = ET.circuitGroups(p); assert.deepStrictEqual(g.map(x => [x.name, x.fits, x.to]), [['A dugalj', ['d1', 'd2'], null], ['A világítás', ['k1', 'l1'], null], ['B dugalj', ['d3'], null], ['B kiállás', ['x1'], null]]); assert.deepStrictEqual(p, was, 'a javaslat nem módosít');
  const key = i => g[i].key, r = ET.addCircuits(p, g, { [key(2)]: '>' + key(0), [key(3)]: '' }, S); assert.deepStrictEqual([r.ok, r.n, r.fits, r.grew], [true, 2, 5, null]);
  const R = ET.homeCircuits(p); assert.deepStrictEqual(R.list.map(c => [c.name, c.dev.circuit.ctype, c.fits]), [['A dugalj', 'dugalj', ['d1', 'd2', 'd3']], ['A világítás', 'vilagitas', ['k1', 'l1']]]); assert.deepStrictEqual(R.off, ['x1']); assert.strictEqual(p.wires.length, 0);
  // a szoba meglévő, azonos típusú köre az ajánlat
  p.home.fittings.push(AF('d4', 'dugalj', 'a', 'a1', 8000, 300)); const h = ET.circuitGroups(p); assert.strictEqual(h.find(x => x.fits[0] === 'd4').to, R.list[0].id); assert.strictEqual(ET.addCircuits(p, h, { x1: '' }, S).n, 0); assert.strictEqual(ET.fittingById(p.home, 'd4').circuit, R.list[0].id);
  // ha akivel együtt lenne, az kimarad, saját kört kap; azonos nevű szobáknál sorszám
  assert.deepStrictEqual(ET.circuitChoice(g, { [key(0)]: '', [key(2)]: '>' + key(0) })[key(2)], 'uj'); const two = PLAN_HOME(); two.rooms[1].name = 'A'; assert.deepStrictEqual(ET.circuitGroups(bareP(two)).map(x => x.name).filter(x => /dugalj/.test(x)), ['A dugalj', 'A dugalj 2']);
});

t('Túlfeszültség-levezető: a korábbi tervből hiányzót az új körök és a szekrény összeállítása is beteszi a kapcsok mögé; a törölt nem jön vissza', () => {
  const old = supply => { const p = ET.newProject(S, ET.NEW_PLAN); p.home = PLAN_HOME(); ET.removeDevice(p, ET.allDevices(p).find(d => d.type === 'spd').id); ET.setSupply(p, supply || '1F'); return p; }, spds = p => ET.allDevices(p).filter(d => d.type === 'spd');
  const kept = old(); assert.strictEqual(ET.addCircuits(kept, ET.circuitGroups(kept), {}, S).spd, false); assert.strictEqual(spds(kept).length, 0, 'a törölt nem jön vissza');
  const p = old(); delete p.meta.noSpd; const q = copy(p), r = ET.addCircuits(p, ET.circuitGroups(p), {}, S); assert.deepStrictEqual([r.ok, r.spd, spds(p).length], [true, true, 1]); assert.deepStrictEqual(p.rows[0].slice(0, 4).map(d => d.type), ['fokapocs', 'fokapocs', 'fokapocs', 'spd']);
  assert.strictEqual(ET.addCircuits(q, ET.circuitGroups(q), Object.fromEntries(ET.circuitGroups(q).map(g => [g.key, ''])), S).ok, false); assert.strictEqual(spds(q).length, 0, 'új kör nélkül nem nyúl a szekrényhez');
  [['1F', true, '1P+N'], ['1F', false, '1P+N'], ['3F', true, '3P+N']].forEach(([supply, sort, poles]) => {
    const x = old(supply); for (let i = 0; i < 5; i++) assert(ET.addDevice(x, ET.newDevice('mcb', S, supply), null).ok); delete x.meta.noSpd;
    const b = ET.buildCabinet(x, ET.fiPlan(x, RULES(6)), S, { In: 40, sort }); assert.deepStrictEqual([b.ok, b.n, b.spd, spds(x).length, spds(x)[0].params.poles, x.wires.length], [true, 1, true, 1, poles, 0]);
    const all = ET.allDevices(x).map(d => d.type), at = all.indexOf('spd'); if (sort) assert.deepStrictEqual([all[at - 1], all[at + 1]], ['fokapocs', 'fi'], 'betáp kapocs, levezető, FI, kismegszakítók');
    assert.strictEqual(ET.buildCabinet(x, ET.fiPlan(x, RULES(6)), S, { In: 40, sort }).spd, false);
  });
});

// ---- Elosztó elkészítése: átnézőlap az elfogadás előtt (ET.boardReview, ET.homeLacks) ----
const FULL = supply => { const p = ET.newProject(S, ET.NEW_PLAN); p.home = ET.HOUSES[0].full(); if (supply === '3F') ET.switchSupply(p, '3F', S); return p; }, FULLOPT = { rooms: null, wires: true, under: true, door: 300, star: true, join: true, via: 'fal', light: 'fal', way: 'egyenes', fork: 'mind', line: 'kulon', pass: true };
const kinds = p => { const n = {}; ET.allDevices(p).forEach(d => { n[d.type] = (n[d.type] || 0) + 1; }); return n; };
t('Elosztó átnézése, berendezett 4 szobás ház: az összesítő számai egyeznek az elfogadás utáni szekrénnyel, egy- és három fázison; a terv nem változik', () => {
  for (const supply of ['1F', '3F']) for (const spd of [true, false]) {
    const p = ET.autoHome(FULL(supply), FULLOPT, S).plan, was0 = ET.homeSteps(p).map(s => s.done); assert.deepStrictEqual(was0, [true, true, true, false]);
    if (!spd) { ET.removeDevice(p, ET.allDevices(p).find(d => d.type === 'spd').id); delete p.meta.noSpd; } const was = copy(p), P = ET.fiPlan(p, RULES(6)), o = { In: 40, sort: true }, v = ET.boardReview(p, P, S, o); assert.deepStrictEqual(p, was, 'az átnézés nem módosít');
    assert.deepStrictEqual(v.lacks, { board: true, list: [] }); assert.strictEqual(v.spd, spd ? 'van' : 'uj'); assert(v.ok); assert.strictEqual(v.was, ET.cabinetName(p.cabinet));
    const r = ET.buildCabinet(p, P, S, o), k = kinds(p); assert(r.ok); assert.strictEqual(v.rings, ET.circuits(p).length); assert.strictEqual(v.breakers.reduce((s, b) => s + b.n, 0), k.mcb); assert.deepStrictEqual([v.fi.old, v.fi.fresh], [0, k.fi]); assert.strictEqual(k.spd, 1); assert.strictEqual(v.cabinet, ET.cabinetName(p.cabinet)); assert.strictEqual(v.grew, !!r.grew); assert.deepStrictEqual(p.wires, was.wires, 'vezetéket nem köt');
    v.breakers.forEach(b => assert.strictEqual(ET.circuits(p).filter(c => (ET.is3P(c.dev) ? '3P ' : '') + c.dev.params.char + c.dev.params.In === b.name).length, b.n, b.name));
    // elfogadás után újra megnyitva: minden meglévő, nincs mit megnövelni
    const w = ET.boardReview(p, ET.fiPlan(p, RULES(6)), S, o); assert.deepStrictEqual([w.fi, w.spd, w.grew, w.cabinet, w.breakers], [{ old: k.fi, fresh: 0 }, 'van', false, v.cabinet, v.breakers]);
  }
});

// ---- Belső bekötés javaslata (js/board-wire.js) ----
const ASKED = (max, more) => ({ ...RULES(max), wireMain: 10, wireSpd: 16, wireMcb: 4, ...more }), accept = (p, rules, more) => ET.acceptBoard(p, ET.fiPlan(p, rules, more && more.move), S, { In: 40, sort: true, wire: true, answers: ET.boardAnswers(rules), ...more });
const errors = p => ET.wiringGaps(p).filter(g => g.level === 'error').map(g => ET.devName(p, g.dev)), devOf = (p, id) => id === 'main' ? { type: 'main' } : (ET.find(p, id) || {}).dev || { type: 'sin', ...ET.findBusbar(p, id) };
const HOUSED = {}, housed = (supply, earthing) => { if (!HOUSED[supply]) HOUSED[supply] = ET.autoHome(FULL(supply), FULLOPT, S).plan; const p = copy(HOUSED[supply]); ET.setEarthing(p, earthing); return p; };
// A vezetékekből, az ET.neutralMix-től függetlenül: melyik nullasín melyik FI-é, és minden kör N ere a saját FI-je sínjére megy-e
const apart = p => { const own = {}; p.wires.forEach(w => [[w.a, w.b], [w.b, w.a]].forEach(([x, y]) => { if (devOf(p, x.dev).type === 'fi' && x.pt === 'bN') { assert.strictEqual(devOf(p, y.dev).kind, 'N'); assert(!own[y.dev] || own[y.dev] === x.dev, 'két FI egy sínen'); own[y.dev] = x.dev; } }));
  p.wires.forEach(w => assert(!(own[w.a.dev] && own[w.b.dev]), 'két nullasín összekötve')); p.wires.forEach(w => [[w.a, w.b], [w.b, w.a]].forEach(([x, y]) => { if (x.pt === 'kN') { const f = ET.rcdOf(p, devOf(p, x.dev)); if (f) assert.strictEqual(own[y.dev], f.id); else assert(!own[y.dev]); } })); return Object.keys(own).length; };
// Hány kismegszakítót táplál az FI-től induló vezeték: a végén lévő, és ami a villás sín ugyanazon sávján van
const feeds = (p, w) => { const e = [w.a, w.b].find(x => devOf(p, x.dev).type === 'mcb'), out = [e.dev]; ET.barMap(p).forEach(b => { const on = b.tines.filter(x => x.state === 'on'), me = on.find(x => x.dev === e.dev && x.pt === e.pt); if (me) on.forEach(x => { if (x.lane === me.lane && devOf(p, x.dev).type === 'mcb' && !out.includes(x.dev)) out.push(x.dev); }); }); return out; };
for (const supply of ['1F', '3F']) for (const earthing of ['N+PE', 'PEN']) t('Belső bekötés, berendezett 4 szobás ház, ' + supply + ', ' + earthing + ': nincs bekötetlen készülék, a kötési lista teljes, FI-nként külön nulla, a keresztmetszetek a helyükön; levezetővel és nélküle, főkapcsolóval és nélküle; a sorrend kapcsok, levezető, főkapcsoló, FI-k', () => {
  for (const main of [false, true]) for (const spd of [true, false]) {
    const p = housed(supply, earthing); if (!spd) ET.removeDevice(p, ET.allDevices(p).find(d => d.type === 'spd').id); const rules = ASKED(6, main ? { mainSwitch: 'igen', mainIn: 63 } : { mainSwitch: 'nem' }), q = copy(p), P = ET.fiPlan(p, rules), v = ET.boardReview(p, P, S, { In: 40, sort: true, wire: true, answers: ET.boardAnswers(rules) }); assert.deepStrictEqual(p, q, 'az átnézés nem módosít');
    const r = accept(p, rules), what = [main, spd].join(); assert(r.ok, what); assert.deepStrictEqual([v.wires.n, v.wires.lacks.length, v.wires.noCs, !!v.sw], [p.wires.length, r.wires.lacks.length, 0, main], 'az átnézőlap számai'); assert.strictEqual(r.wires.n, p.wires.length); assert(p.wires.every(w => w.by === 'terv'));
    const line = ET.oneLine(p); assert.deepStrictEqual([line.loose.length, line.count], [0, 0], what); assert.deepStrictEqual(errors(p), [], what); assert.deepStrictEqual(ET.coreGaps(p).open, [], what); assert.deepStrictEqual(ET.neutralMix(p), [], what);
    assert.deepStrictEqual(r.wires.lacks, [], what);
    const list = ET.wiringList(p), rows = list.sections.flatMap(s => s.rows); assert.strictEqual(rows.reduce((s, x) => s + x.to.length, 0), p.wires.length); assert(rows.every(x => x.live)); assert.deepStrictEqual(list.open, []);
    ET.circuits(p).forEach(c => { assert.deepStrictEqual(ET.rcdsOf(p, c.dev).map(f => f.id), [c.dev.circuit.rcd]); if (!ET.is3P(c.dev)) assert.strictEqual(ET.wiredPhase(p, c.dev), c.dev.circuit.phase); }); assert.strictEqual(apart(p), ET.rcds(p).length); if (supply === '3F') assert.strictEqual(new Set(ET.circuits(p).filter(c => !ET.is3P(c.dev)).map(c => ET.wiredPhase(p, c.dev))).size, 3);
    p.wires.forEach(w => { const d = [w.a, w.b].map(e => devOf(p, e.dev).type), core = ET.isCoreWire(w), want = core ? undefined : d.includes('mcb') ? feeds(p, w).length > 1 ? 10 : 4 : d.includes('spd') && [w.a, w.b].some(e => devOf(p, e.dev).type === 'spd' && /(N|PE)$/.test(e.pt)) ? 16 : 10; assert.strictEqual(w.cs, want, JSON.stringify(w)); });
    // a bekötés útja és a szekrénybeli sorrend is: kapcsok, levezető, főkapcsoló, FI-k a köreikkel
    const sw = ET.allDevices(p).filter(d => d.type === 'fokapcsolo'), sp = ET.allDevices(p).find(d => d.type === 'spd'), up = d => ET.upstream(p, d).map(x => x.type); assert.strictEqual(sw.length, main ? 1 : 0); const head = spd ? ['spd', 'fokapocs'] : ['fokapocs']; if (main) assert.deepStrictEqual([sw[0].params.In, sw[0].params.poles, up(sw[0])], [63, supply === '3F' ? '4P' : '2P', head]); assert.strictEqual(!!sp, spd);
    if (sp) assert.deepStrictEqual(up(sp), ['fokapocs']); ET.rcds(p).forEach(f => assert.deepStrictEqual(up(f), [...(main ? ['fokapcsolo'] : []), ...head]));
    const types = ET.allDevices(p).map(d => d.type), nT = ET.terminalBlocks(p).length; assert.deepStrictEqual(types.slice(0, nT), Array(nT).fill('fokapocs')); assert.deepStrictEqual(types.slice(nT).filter((x, i, l) => l.indexOf(x) === i), [...(spd ? ['spd'] : []), ...(main ? ['fokapcsolo'] : []), 'fi', 'mcb'], what); assert.strictEqual(ET.frontMixed(p), false);
    if (main) { const near = pt => p.wires.filter(w => [w.a, w.b].some(e => e.dev === sw[0].id && e.pt === pt)).map(w => devOf(p, w.a.dev === sw[0].id ? w.b.dev : w.a.dev)); assert.deepStrictEqual(near('tN').map(d => [d.type, d.params.pole]), [['fokapocs', 'N']], 'a nulla a kapocsról, PEN-nél is'); assert(near('bN').length > 0 && near('bN').every(d => d.type === 'fi')); }
    const secs = list.sections.filter(s => s.rows.length), first = type => secs.findIndex(s => s.rows.some(x => x.to.some(e => devOf(p, e.dev).type === type))), order = ['fokapocs', ...(spd ? ['spd'] : []), ...(main ? ['fokapcsolo'] : []), 'fi', 'mcb'].map(first); assert(order.every((x, i) => x >= 0 && (!i || x > order[i - 1])), 'a kötési lista sorrendje');
    const root = line.root.kids.map(x => x.dev.type); assert.deepStrictEqual(root.slice(0, spd + main), [...(spd ? ['spd'] : []), ...(main ? ['fokapcsolo'] : [])], 'az egyvonalas rajz sorrendje');
    if (earthing === 'PEN') assert.strictEqual(p.wires.filter(w => [w.a, w.b].some(e => e.pt === 'PEN')).length, 1, 'a PEN egy helyre, a PE-kapocsra megy');
    const pe = p.busbars.filter(b => b.kind === 'PE'); assert.strictEqual(pe.length, 1); assert.strictEqual(ET.busbarUsed(p, pe[0].id), ET.circuits(p).length + 1); p.busbars.forEach(b => assert.strictEqual(b.by, 'terv'));
    // mentve és újra megnyitva semmi nem változik; újra futtatva nincs mit tenni
    const o = ET.normalize(copy(p), S); assert.deepStrictEqual([o.wires, o.busbars, o.rows], [p.wires, p.busbars, p.rows]); assert.strictEqual(JSON.stringify(ET.normalize(copy(o), S)), JSON.stringify(o)); const again = ET.wireBoard(o, { cs: { main: 10, spd: 16, mcb: 4 } }); assert.deepStrictEqual([again.n, again.sized], [0, 0]); assert.deepStrictEqual(o.wires, p.wires);
    const twin = copy(q); ET.fiPlan(twin, rules); const bare = copy(p); bare.wires = []; delete bare.busbars; ET.allDevices(bare).forEach(d => { d.feed = null; }); const w1 = copy(bare), w2 = copy(bare); ET.wireBoard(w1, {}); ET.wireBoard(w2, {}); assert.deepStrictEqual(w1, w2, 'mindig ugyanaz');
  }
});

t('Belső bekötés: az FI-től a villás sín betápja, ami több kört visz, a betáp keresztmetszetét kapja, az egy kört tápláló az FI–kismegszakító értéket; ha a betápé nincs megadva, a hiánya látszik', () => {
  for (const supply of ['1F', '3F']) {
    const p = housed(supply, 'N+PE'); accept(p, ASKED(6)); const legs = q => q.wires.filter(w => !ET.isCoreWire(w) && [w.a, w.b].some(e => devOf(q, e.dev).type === 'mcb') && [w.a, w.b].some(e => devOf(q, e.dev).type === 'fi')), many = q => legs(q).filter(w => feeds(q, w).length > 1), one = q => legs(q).filter(w => feeds(q, w).length === 1);
    if (supply === '1F') assert(many(p).length > 0, 'van sínbetáp'); else assert(one(p).length > 0, 'van egyes vezeték'); assert(many(p).every(w => w.cs === 10)); assert(one(p).every(w => w.cs === 4));
    // a betáp értéke nélkül a sínbetáp is megadatlan, a kismegszakítóé nem kerül a helyére
    const q = housed(supply, 'N+PE'), r = accept(q, ASKED(6, { wireMain: null })); assert.strictEqual(many(q).length, many(p).length); assert(many(q).every(w => !w.cs)); assert(one(q).every(w => w.cs === 4)); assert.strictEqual(r.wires.noCs, q.wires.filter(w => !w.cs && !ET.isCoreWire(w)).length); assert(r.wires.noCs >= many(q).length);
  }
});

t('Belső bekötés megválaszolatlan kérdésekkel: nincs új FI, a beosztatlan kör kimarad és szerepel a hiányok közt; a keresztmetszet hiánya látszik, később pótolható', () => {
  const p = housed('1F', 'N+PE'), v = ET.boardAnswers(S.rules); assert.deepStrictEqual([v.done, v.cs, v.sw, v.box], [[false, false, false, false, false], { main: null, spd: null, mcb: null }, null, null]); const r = accept(p, S.rules), n = ET.circuits(p).length;
  assert.deepStrictEqual([r.ok, r.n, r.sw, ET.rcds(p).length, 'board' in p], [true, 0, false, 0, false]); assert.strictEqual(r.wires.lacks.length, 1); assert(r.wires.lacks[0].text.startsWith(n + ' kör') && /nem dőlt el/.test(r.wires.lacks[0].text)); assert(ET.circuits(p).every(c => !c.dev.feed && !p.wires.some(w => w.a.dev === c.dev.id || w.b.dev === c.dev.id)), 'FI nélkül magától nem köt');
  assert(r.wires.n > 0); assert.strictEqual(r.wires.noCs, r.wires.n); assert.deepStrictEqual(ET.madeWires(p), { n: r.wires.n, noCs: r.wires.n }); assert.strictEqual(ET.homeSteps(p)[3].done, false);
  // utólag megadott válaszok: a hiányzó körök bekerülnek, a korábbi vezetékek megkapják a keresztmetszetet
  const x = accept(p, ASKED(6)); assert.deepStrictEqual([errors(p), ET.oneLine(p).count, ET.coreGaps(p).open, ET.neutralMix(p), x.wires.noCs, x.wires.lacks], [[], 0, [], [], 0, []]); assert.strictEqual(x.wires.sized, r.wires.n); apart(p);
  // főkapcsoló áram nélkül nem kerül be; árammal bekerül, bekötve
  const a = housed('1F', 'N+PE'); accept(a, ASKED(6, { mainSwitch: 'igen' })); assert(!ET.allDevices(a).some(d => d.type === 'fokapcsolo')); const b = housed('3F', 'N+PE'), y = accept(b, ASKED(6, { mainSwitch: 'igen', mainIn: 80 })); assert.deepStrictEqual([y.sw, errors(b), y.wires.lacks.length], [true, [], 0]); assert(ET.circuits(b).every(c => ET.trace(b).live[c.dev.id]));
  assert.strictEqual(accept(b, ASKED(6, { mainSwitch: 'igen', mainIn: 80 })).sw, false, 'második nem kerül be');
  // csak a szekrény
  const c = housed('1F', 'N+PE'); assert.strictEqual(accept(c, ASKED(6), { wire: false }).wires, null); assert.strictEqual(c.wires.length, 0); assert.deepStrictEqual([ET.homeSteps(c)[3].done, ET.homeSteps(c)[3].bare], [true, true]); assert(accept(c, ASKED(6)).wires.ok); assert.strictEqual(ET.homeSteps(c)[3].bare, false);
});

t('Belső bekötés: a kézi vezeték, sín és villás sín érintetlen, csak a hiányzó kerül mellé; az elutasított kötés az okával kimarad', () => {
  const E = (dev, pt) => ({ dev, pt }), make = () => { const p = housed('1F', 'N+PE'); accept(p, ASKED(6), { wire: false }); return p; }, p = make(), fi = ET.rcds(p), T = Object.fromEntries(ET.terminalBlocks(p).map(d => [d.params.pole, d.id])), c = ET.circuits(p).filter(x => x.dev.circuit.rcd === fi[0].id).map(x => x.dev);
  // kézzel: betáp L, az első FI teteje közvetlenül a kapocsról (nem a levezetőről), egy kör a fázisával, saját nullasín, PE-sín
  const bar = ET.addBusbar(p, 'N').bar, pe = ET.addBusbar(p, 'PE').bar; [['main', 'L1', T.L1, 'L1'], [T.L1, 'L1', fi[0].id, 'tL'], [fi[0].id, 'bL', c[0].id, 'bL'], [fi[0].id, 'bN', bar.id, 'f3'], [bar.id, 'f5', c[0].id, 'kN'], [T.PE, 'PE', pe.id, 'f1']].forEach(([a, b, x, y]) => assert(ET.connect(p, E(a, b), E(x, y)).ok));
  const hand = copy(p.wires), bars = copy(p.busbars), r = ET.wireBoard(p, { cs: { main: 10, spd: null, mcb: null } }), has = w => p.wires.some(x => JSON.stringify(x) === JSON.stringify(w)); assert(hand.every(has), 'a kézi vezeték változatlan, keresztmetszet és jel nélkül'); assert.deepStrictEqual(p.busbars.slice(0, 2), bars); assert(ET.oneLine(p).count === 0 && !errors(p).length); assert.deepStrictEqual(ET.neutralMix(p), []); apart(p); assert.deepStrictEqual(r.lacks, []);
  assert.strictEqual(p.wires.filter(w => !w.by).length, hand.length); assert(c.slice(1).every(d => p.wires.some(w => [w.a, w.b].some(e => e.dev === d.id && e.pt === 'kN') && [w.a, w.b].some(e => e.dev === bar.id))), 'a többi kör az ő sínjére');
  // kézzel elrontott nulla: a kör N ere a másik FI sínjén; a fázisát nem köti be, megmondja; a két FI nulláját összekötő vezetéket az ellenőrző megtalálja
  const q = make(), g = ET.rcds(q), k = ET.circuits(q).filter(x => x.dev.circuit.rcd === g[0].id)[0].dev, n2 = ET.addBusbar(q, 'N').bar; [[g[1].id, 'bN', n2.id, 'f1'], [n2.id, 'f2', k.id, 'kN']].forEach(([a, b, x, y]) => assert(ET.connect(q, E(a, b), E(x, y)).ok)); const w = ET.wireBoard(q, {}); assert(w.lacks.some(x => x.ids[0] === k.id && /nullája már máshová/.test(x.text))); assert(!k.feed); assert.strictEqual(w.ok, false); assert.deepStrictEqual(errors(q), [ET.devName(q, k)]);
  const z = make(); ET.wireBoard(z, {}); assert.deepStrictEqual(ET.neutralMix(z), []); const N = z.busbars.filter(b => b.kind === 'N'); assert(ET.connect(z, E(N[0].id, ET.freeHole(z, N[0].id, 16)), E(N[1].id, ET.freeHole(z, N[1].id, 16))).ok, 'a connect ezt átengedi'); assert.strictEqual(ET.neutralMix(z).filter(x => /Összeér/.test(x.text)).length, 1);
  const y = make(); ET.wireBoard(y, {}); const y1 = y.busbars.find(b => b.kind === 'N'); assert(ET.connect(y, E(ET.terminalBlocks(y).find(d => d.params.pole === 'N').id, 'N'), E(y1.id, ET.freeHole(y, y1.id, 9))).ok); assert(/közös nulla/.test(ET.neutralMix(y)[0].text));
  // villás sín a kismegszakítók alján: amit az összeköt, ahhoz nem kerül vezeték
  const v = make(), s = ET.suggestBar(v, '1P', ET.rcds(v)[0].id); assert(ET.addBar(v, s).ok); const vb = copy(v.bars), vr = ET.wireBoard(v, {}), first = ET.barMap(v)[0].tines.filter(x => x.state === 'on'); assert.deepStrictEqual(v.bars.filter(b => !b.by), vb); assert(first.length > 2); assert(v.wires.filter(w => first.some(x => devOf(v, x.dev).type === 'mcb' && [w.a, w.b].some(e => e.dev === x.dev && e.pt === x.pt))).length <= 1, 'legfeljebb egy: a sín betápja'); assert.deepStrictEqual([ET.oneLine(v).count, errors(v), ET.neutralMix(v), vr.lacks], [0, [], [], []]);
  // a villás sín két FI köreit fogja össze: a nulla a tényleges FI-é, és szól, hogy nem a beosztás szerint van
  const u = make(), row = u.rows.findIndex(r => new Set(r.filter(d => d.type === 'mcb').map(d => d.circuit.rcd)).size > 1), ms = u.rows[row].filter(d => d.type === 'mcb'); assert(ET.addBar(u, { kind: '1P', row, side: 'bottom', pos: 0, len: 12 }).ok); const ur = ET.wireBoard(u, {}); assert.strictEqual(new Set(ms.map(d => ET.rcdOf(u, d).id)).size, 1); assert.deepStrictEqual([ET.neutralMix(u), errors(u), ET.coreGaps(u).open], [[], [], []]); apart(u); assert(ur.lacks.length > 0 && ur.lacks.every(x => /villás sín az FI/.test(x.text)));
});

t('Belső bekötés: FI nélkülinek kijelölt kör, kombi, 2P FI háromfázison, ismeretlen készülék, hiányzó PEN-kapocs, sok kör egy FI alatt', () => {
  const add = (p, type, params) => { const d = ET.newDevice(type, S, p.meta.supply); Object.assign(d.params, params); if (d.circuit) d.circuit.phase = ET.is3P(d) ? '3F' : 'L1'; assert(ET.addDevice(p, d, null).ok); return d; }, start = (supply, n) => { const p = ET.newProject(S, ET.NEW_PLAN); p.home = PLAN_HOME(); if (supply === '3F') ET.setSupply(p, '3F'); Object.assign(p.cabinet, { rows: 8, modules: 24, enclosure: null }); while (p.rows.length < 8) p.rows.push([]); return { p, c: Array.from({ length: n }, () => add(p, 'mcb')) }; };
  let { p, c } = start('1F', 3); const kombi = add(p, 'kombi'), bell = add(p, 'csengotrafo'), r = accept(p, ASKED(6), { move: { [c[0].id]: '-' } }); assert.strictEqual(c.length, 3); const dev = id => ET.find(p, id).dev, near = (id, pt) => p.wires.filter(w => [w.a, w.b].some(e => e.dev === id && e.pt === pt)).map(w => devOf(p, w.a.dev === id ? w.b.dev : w.a.dev));
  assert.strictEqual(ET.rcdOf(p, dev(c[0].id)), null); assert.deepStrictEqual([near(c[0].id, 'bL')[0].type, near(c[0].id, 'kN')[0].params.pole, near(c[0].id, 'kPE')[0].kind], ['spd', 'N', 'PE']); assert.strictEqual(ET.rcdOf(p, dev(kombi.id)).id, kombi.id); assert.strictEqual(near(kombi.id, 'bN').length, 0, 'a kombi nullája a saját kimenete'); assert.deepStrictEqual([near(kombi.id, 'tL')[0].type, near(kombi.id, 'tN')[0].params.pole], ['spd', 'N']); assert.deepStrictEqual(ET.neutralMix(p), []); apart(p);
  assert.deepStrictEqual(r.wires.lacks.map(x => x.ids), [[bell.id]]); assert.strictEqual(near(bell.id, 'tL').length, 0); assert.deepStrictEqual(errors(p), ['Csengőtrafó']);
  // 2P FI háromfázison: egy fázis megy át rajta, a másik fázisú köre kimarad
  ({ p, c } = start('3F', 3)); const f = add(p, 'fi', { poles: '2P' }); c.forEach((d, i) => { d.circuit.phase = i < 2 ? 'L2' : 'L3'; d.circuit.rcd = f.id; }); const x = ET.wireBoard(p, {}); assert.deepStrictEqual(c.map(d => ET.wiredPhase(p, d)), ['L2', 'L2', null]); assert.deepStrictEqual(x.lacks.map(l => l.ids[0]), [c[2].id]); assert.strictEqual(c[2].circuit.phase, 'L3');
  // PEN a PE-kapocs nélkül: nincs hol szétválasztani
  ({ p, c } = start('1F', 1)); ET.setEarthing(p, 'PEN'); ET.removeDevice(p, ET.terminalBlocks(p).find(d => d.params.pole === 'PE').id); const y = accept(p, ASKED(6)); assert(y.wires.lacks.some(l => /PEN betáp/.test(l.text))); assert(!p.wires.some(w => [w.a, w.b].some(e => e.pt === 'PEN')));
  // sok kör: a sín furatszáma nő, a legnagyobb fölött második sín ugyanarról az FI-ről
  ({ p, c } = start('1F', 40)); const z = accept(p, ASKED(20), { move: Object.fromEntries(c.map(d => [d.id, 'n1'])) }); assert.deepStrictEqual([z.wires.lacks, errors(p), ET.coreGaps(p).open, ET.neutralMix(p)], [[], [], [], []]); assert.strictEqual(apart(p), 2); assert(p.busbars.every(b => b.holes <= ET.BUSBAR.maxHoles && ET.busbarUsed(p, b.id) <= b.holes)); assert.strictEqual(p.busbars.length, 4);
});

t('A szekrény eleje: kapcsok, levezető, főkapcsoló; a meglévőket is ebbe a sorrendbe teszi, de a „marad” sorrendnél és bekötött szekrényben nem nyúl hozzájuk; a kézzel a kapcsok elé kötött főkapcsoló ott marad', () => {
  const list = p => ET.allDevices(p).map(d => d.type).filter(x => x !== 'fokapocs' && x !== 'mcb' && x !== 'fi'), front = p => ET.allDevices(p).slice(0, ET.terminalBlocks(p).length).every(d => d.type === 'fokapocs'), E = (dev, pt) => ({ dev, pt });
  // elöl a főkapcsoló és egy csengőtrafó, a levezető a sor végén
  const make = () => { const p = housed('1F', 'N+PE'), spd = ET.allDevices(p).find(d => d.type === 'spd'), T = ET.terminalBlocks(p); ET.removeDevice(p, spd.id); delete p.meta.noSpd; const sw = ET.newDevice('fokapcsolo', S, '1F'); assert(ET.withRoom(p, q => ET.addDevice(q, copy(sw), T[T.length - 1].id).ok && ET.addDevice(q, ET.newDevice('csengotrafo', S, '1F'), T[T.length - 1].id).ok && ET.addDevice(q, copy(spd), null).ok).ok); return p; };
  const p = make(); assert.deepStrictEqual(list(p), ['fokapcsolo', 'csengotrafo', 'spd']); assert(accept(p, ASKED(6), { wire: false }).ok); assert.deepStrictEqual([list(p), front(p)], [['spd', 'fokapcsolo', 'csengotrafo'], true]);
  const k = make(), was = list(k); assert(accept(k, ASKED(6), { wire: false, sort: false }).ok); assert.deepStrictEqual(list(k), was, 'marad a mostani');
  // „marad”: az új levezető és az új főkapcsoló is a kapcsok mögé, a levezető elöl; a meglévő levezető mögé kerül az új főkapcsoló
  for (const old of [true, false]) { const n = housed('1F', 'N+PE'); if (!old) { ET.removeDevice(n, ET.allDevices(n).find(d => d.type === 'spd').id); delete n.meta.noSpd; } assert(accept(n, ASKED(6, { mainSwitch: 'igen', mainIn: 63 }), { wire: false, sort: false }).ok); assert.deepStrictEqual([list(n), front(n), ET.allDevices(n)[ET.terminalBlocks(n).length].type], [['spd', 'fokapcsolo'], true, 'spd']); }
  // az elfogadott, még bekötetlen szekrénybe később betett főkapcsoló is a helyére kerül
  const l = housed('1F', 'N+PE'); accept(l, ASKED(6), { wire: false }); assert(ET.withRoom(l, q => ET.addDevice(q, ET.newDevice('fokapcsolo', S, '1F'), null).ok).ok); assert.strictEqual(ET.frontMixed(l), true); assert(accept(l, ASKED(6)).wires.ok); assert.strictEqual(ET.frontMixed(l), false); assert.deepStrictEqual(list(l), ['spd', 'fokapcsolo']);
  // kézzel: betáp, főkapcsoló, kapcsok; semmi nem mozdul, a hiányzó mögé kerül, a főkapcsolón nem megy át még egyszer
  const w = make(), sw = ET.allDevices(w).find(d => d.type === 'fokapcsolo'), T = Object.fromEntries(ET.terminalBlocks(w).map(d => [d.params.pole, d.id])); [['main', 'L1', sw.id, 'tL'], ['main', 'N', sw.id, 'tN'], [sw.id, 'bL', T.L1, 'L1'], [sw.id, 'bN', T.N, 'N']].forEach(([a, b, x, y]) => assert(ET.connect(w, E(a, b), E(x, y)).ok));
  const hand = copy(w.wires), order = list(w); assert(accept(w, ASKED(6)).ok); assert.deepStrictEqual(list(w), order); assert(hand.every(x => w.wires.some(y => JSON.stringify(x) === JSON.stringify(y)))); assert.strictEqual(w.wires.filter(x => [x.a, x.b].some(e => e.dev === sw.id)).length, 4); ET.rcds(w).forEach(f => assert.deepStrictEqual(ET.upstream(w, f).map(d => d.type), ['spd', 'fokapocs', 'fokapcsolo'])); assert.deepStrictEqual([errors(w), ET.neutralMix(w)], [['Csengőtrafó'], []]);
});

t('Szakmai kérdések: a régi beállítás alapból üres válaszokkal nyílik, a hibás érték üres; ami az anyagjegyzékhez kell, a tervvel mentődik; a régi terv nem kap új mezőt', () => {
  const old = ET.mergeSettings({ rules: { maxPerFi: 4, fiOwn: ['ev'] } }).rules; ['wireMain', 'wireSpd', 'wireMcb', 'mainSwitch', 'mainIn', 'boxMode', 'boxDepth', 'spareJoint', 'spareBox', 'spareBoard'].forEach(k => assert.strictEqual(old[k], null, k)); assert.deepStrictEqual(ET.boardAnswers(old).done, [false, true, false, false, false]);
  const good = ASKED(6, { mainSwitch: 'igen', mainIn: 63, boxMode: 'kulon', boxDepth: 'mely', spareJoint: 15, spareBox: 0, spareBoard: 100 }), a = ET.boardAnswers(ET.mergeSettings({ rules: good }).rules); assert.deepStrictEqual(a.done, [true, true, true, true, true]); assert.strictEqual(ET.boardAnswers(ASKED(6, { mainSwitch: 'nem' })).done[2], true); assert.strictEqual(ET.boardAnswers(ASKED(6, { mainSwitch: 'igen' })).done[2], false);
  assert(!('mainAt' in ET.mergeSettings({ rules: { mainAt: 'elott' } }).rules), 'egy ki nem adott változat mezője elmarad');
  const bad = ET.boardAnswers({ ...S.rules, wireMain: 7, wireSpd: '10', mainSwitch: 'x', mainIn: 64, boxMode: 'y', boxDepth: null, spareJoint: -1, spareBox: 1.5, spareBoard: '10' }); assert.deepStrictEqual([bad.cs, bad.sw, bad.swIn, bad.box, bad.spareJoint, bad.spareBox, bad.spareBoard], [{ main: null, spd: null, mcb: null }, null, null, null, null, null, null]);
  const p = housed('1F', 'N+PE'); assert.strictEqual(accept(p, good).ok, true); assert.deepStrictEqual(p.board, { box: 'kulon', depth: 'mely', spareJoint: 150, spareBox: 0, spareBoard: 1000 }); assert.deepStrictEqual(ET.normalize(copy(p), S).board, p.board); const q = copy(p); q.board = { box: 'z', spareJoint: 'a', spareBox: 200 }; assert.deepStrictEqual(ET.normalize(q, S).board, { spareBox: 200 }); q.board = 5; assert(!('board' in ET.normalize(q, S))); assert(!('board' in ET.normalize(copy(plan(PLAN_HOME())), S)));
});

// ---- Teljes anyagjegyzék: szerelvények, dobozok, vezeték szerep szerint (js/home-bom.js) ----
const bomOf = p => Object.fromEntries(ET.bom(p, S).items.map(i => [i.name, i.qty])), rolesOf = p => Object.fromEntries(ET.homeRoles(p).rows.map(r => [r.cs + ' ' + r.role, Math.round(r.len)]));
// A falon 90 fokos, egyenes csövek; a hosszak fejben is számolhatók: e–b 3000, b–d 2000, b–k 1000, k–l 2000 mm
const SMALL = () => {
  const p = ET.newProject(S, ET.TEMPLATES[0]), run = () => [{ on: 'fal', pts: [] }], H = 1500, at = (id, kind, x, y, more) => ({ ...AF(id, kind, 'a', 'a1', x, y), ...more }), c = ET.circuits(p).map(x => x.dev); c[0].circuit.cs = 1.5; c[1].circuit.cs = 2.5;
  p.home = { spare: 0, rooms: [AR('a', 0, 0, 9000, 4000)], fittings: [at('e', 'eloszto', 1000, H), at('b', 'doboz', 4000, H), at('d', 'dugalj', 6000, H, { count: 3, circuit: c[1].id }), at('k', 'kapcsolo', 4000, 500, { pair: 1, circuit: c[0].id }), at('l', 'lampa', 4000, 2300, { pair: 1, circuit: c[0].id })],
    pipes: [{ id: 'eb', a: 'e', b: 'b', size: 20, runs: run() }, { id: 'bd', a: 'b', b: 'd', size: 16, runs: run() }, { id: 'bk', a: 'b', b: 'k', size: 16, runs: run() }, { id: 'bl', a: 'b', b: 'l', size: 16, runs: run() }] };
  const R = ET.homeCircuits(p); p.home.pipes.forEach(x => assert(ET.takeOffer(p, x.id, R))); return p;
};
t('Anyagjegyzék, kézzel számolt példa: dugalj, kapcsoló és lámpa egy dobozból; szerepek, ráhagyás szálvégenként, dobozok és keretek', () => {
  const p = SMALL(); assert.deepStrictEqual(ET.homeMeasure(p).rows.map(r => r.raw), [3000, 2000, 1000, 800]);
  // e–b: L N PE mindkét körből; b–d: L N PE; b–k: L K; b–l: K N PE
  assert.deepStrictEqual(rolesOf(p), { '1.5 L': 4000, '1.5 N': 3800, '1.5 PE': 3800, '1.5 K': 1800, '2.5 L': 5000, '2.5 N': 5000, '2.5 PE': 5000 });
  let b = bomOf(p); assert.deepStrictEqual([b['Dugalj'], b['Egypólusú kapcsoló'], b['Mennyezeti lámpahely'] || b['Fali lámpahely'], b['Kötődoboz'], b['Vezeték 1,5 mm², fázis'], b['Vezeték 1,5 mm², nulla (kék)'], b['Vezeték 1,5 mm², védőföld (zöld-sárga)'], b['Vezeték 1,5 mm², kapcsolt'], b['Vezeték 2,5 mm², fázis']], [3, 1, 1, 1, 4, 4, 4, 2, 5]);
  assert(!Object.keys(b).some(x => /Szerelvénydoboz|Keret|szerep nélkül/.test(x))); assert(/nincs megadva, hogyan számoljam/.test(ET.bom(p, S).lacks.join())); const run = ET.circuitRun(p, ET.circuits(p)[0].dev.id, ET.homeCircuits(p));
  // elosztó 100, szerelvénydoboz 10 mm: a szálvégek számjegyenként olvashatók
  p.board = { spareBoard: 100, spareBox: 10 }; assert.deepStrictEqual(rolesOf(p), { '1.5 L': 4110, '1.5 N': 3900, '1.5 PE': 3900, '1.5 K': 1810, '2.5 L': 5110, '2.5 N': 5110, '2.5 PE': 5110 });
  { const V = ET.boxView(p, 'b'), cut = V.pipes.flatMap(q => q.cores).filter(x => !x.thru).map(x => x.role).sort(); assert.deepStrictEqual(cut, ['K', 'K', 'L', 'L'], 'a doboz lapja szerint ezek vannak elvágva'); }
  p.board = { spareJoint: 1 }; assert.deepStrictEqual(rolesOf(p), { '1.5 L': 4002, '1.5 N': 3800, '1.5 PE': 3800, '1.5 K': 1802, '2.5 L': 5000, '2.5 N': 5000, '2.5 PE': 5000 }, 'ami egyben megy át, annak nincs vége a dobozban');
  assert.strictEqual(ET.circuitRun(p, ET.circuits(p)[0].dev.id, ET.homeCircuits(p)), run, 'a kör hossza nem változik'); assert.strictEqual(bomOf(p)['Gégecső 16 mm'], 4);
  p.board = { spareBox: 200, box: 'kulon', depth: 'mely' }; let i = ET.bom(p, S).items.find(x => x.name === 'Vezeték 2,5 mm², fázis'); assert.strictEqual(i.qty, 6); assert(i.detail.includes('5,00 m + 0% ráhagyás + 0,20 m ráhagyás a szálvégeken (1 szerelvénydobozban)'), i.detail);
  for (const [board, want] of [[{ box: 'kulon', depth: 'mely' }, { 'Szerelvénydoboz, mély': 4, 'Keret, 1-es': 1, 'Keret, 3-as': 1 }], [{ box: 'kulon', depth: 'normal' }, { 'Szerelvénydoboz, normál': 4, 'Keret, 1-es': 1, 'Keret, 3-as': 1 }], [{ box: 'csoport', depth: 'mely' }, { 'Szerelvénydoboz, mély': 1, 'Szerelvénydoboz, 3-as közös, mély': 1, 'Keret, 1-es': 1, 'Keret, 3-as': 1 }], [{ box: 'csoport' }, { 'Szerelvénydoboz': 1, 'Szerelvénydoboz, 3-as közös': 1, 'Keret, 1-es': 1, 'Keret, 3-as': 1 }], [{ depth: 'mely' }, {}]]) {
    p.board = board; assert.deepStrictEqual(Object.fromEntries(Object.entries(bomOf(p)).filter(([k]) => /Szerelvénydoboz|Keret/.test(k))), want); assert.strictEqual(!!ET.bom(p, S).lacks, !(board.box && board.depth), JSON.stringify(board));
  }
  // a régi, közös vezetéktétel ára a szerepeké is, amíg nincs sajátjuk
  const priced = ET.bom(p, { ...S, prices: { 'Vezeték 2,5 mm²': 100, 'Vezeték 2,5 mm², fázis': 120 } }).items.filter(x => /2,5 mm²/.test(x.name)).map(x => x.price); assert.deepStrictEqual(priced, [120, 100, 100]);
  // CSV: tételek, hiány, tájékoztató
  p.board = { box: 'kulon' }; const csv = ET.bomCsv(p, S); assert(/Lakás;"?Dugalj/.test(csv) && /Lakás;"?Vezeték 1,5 mm², kapcsolt/.test(csv) && /Hiányzik;.*mélysége/.test(csv), csv);
});
t('Vezeték szerepe: váltópár; kézzel átírt darabszámnál a többlet szerep nélkül, a hiányosnál semmi nem találgatás; a megnevezett ér a felhasználóé', () => {
  let p = SMALL(); const H = () => p.home, f = id => ET.fittingById(H(), id), take = () => { const R = ET.homeCircuits(p); H().pipes.forEach(x => ET.takeOffer(p, x.id, R)); }; f('k').kind = 'valto'; H().fittings.push({ ...copy(f('k')), id: 'k2', at: 3000 }); H().fittings.find(x => x.id === 'k2').height = 1500; H().fittings.find(x => x.id === 'k2').at = 3000; f('e').at = 500;
  H().pipes.push({ id: 'bk2', a: 'b', b: 'k2', size: 16, runs: [{ on: 'fal', pts: [] }] }); take(); // e–b 3500, b–k 1000, b–k2 1000, b–l 800
  assert.deepStrictEqual(rolesOf(p), { '1.5 L': 3500, '1.5 N': 4300, '1.5 PE': 4300, '1.5 K': 800, '1.5 J': 4000, '1.5 ': 2000, '2.5 L': 5500, '2.5 N': 5500, '2.5 PE': 5500 });
  const i = ET.bom(p, S).items.find(x => x.name === 'Vezeték 1,5 mm², szerep nélkül'); assert(/ebből 2,00 m váltókapcsoló közös szála: fázis vagy kapcsolt/.test(i.detail), i.detail); assert.strictEqual(bomOf(p)['Váltókapcsoló'], 2);
  p = SMALL(); const roles = id => ET.pipeRoles(p, H().pipes.find(c => c.id === id), ET.homeCircuits(p)).map(x => x.role); assert.deepStrictEqual(roles('bl'), ['K', 'N', 'PE']); ET.setWires(H(), 'bl', 1.5, 5); assert.deepStrictEqual(roles('bl').slice().sort(), ['K', 'N', 'PE', null, null].sort());
  ET.setWires(H(), 'bl', 1.5, 2); assert.deepStrictEqual(roles('bl'), [null, null]); ET.setWires(H(), 'bd', 2.5, 2); assert.deepStrictEqual(roles('bd'), [null, null]); ET.addWires(H(), 'bd', 4, 1); assert.deepStrictEqual(roles('bd'), [null, null, null]);
  ET.setWires(H(), 'bk', 1.5, 3); const key = ET.pipeRoles(p, H().pipes.find(c => c.id === 'bk'), ET.homeCircuits(p)).find(x => !x.role).key; assert(ET.nameCore(H(), 'bk|' + key, 'PE')); assert.deepStrictEqual(roles('bk').slice().sort(), ['K', 'L', 'PE']);
  const M = ET.homeMeasure(p); M.wires.forEach(w => assert.strictEqual(ET.homeRoles(p).rows.filter(r => r.cs === w.cs).reduce((s, r) => s + r.raw, 0), w.raw));
});
t('Berendezett 4 szobás ház: a jegyzék a rajzot és a szekrényt adja ki, a szerepek összege az ET.homeMeasure hossza; semmi nincs kétszer', () => {
  for (const supply of ['1F', '3F']) for (const o of [FULLOPT, { ...FULLOPT, star: false }]) for (const [box, depth, sp] of [['kulon', 'mely', 0], ['csoport', 'normal', 15], [null, null, null]]) {
    const q = FULL(supply); q.home.fittings.push(ET.newFitting(q.home, { kind: 'bojler', room: q.home.rooms.find(r => r.name === 'Fürdő' || r.name === 'Konyha').id, on: 'fal', wall: q.home.rooms.find(r => r.name === 'Fürdő' || r.name === 'Konyha').walls[0].id, at: 700, height: 600 }));
    const p = ET.autoHome(q, o, S).plan; assert(accept(p, ASKED(6, { boxMode: box, boxDepth: depth, spareJoint: sp, spareBox: sp, spareBoard: sp })).ok); const B = ET.bom(p, S), b = bomOf(p), all = p.home.fittings, num = k => all.filter(f => f.kind === k).length, near = (x, y, w) => assert(Math.abs(x - y) < .01, w + ': ' + x + ' ≠ ' + y);
    const gangs = all.filter(f => f.kind === 'dugalj').reduce((s, f) => s + (f.count || 1), 0), sw = all.filter(ET.isSwitch).length, sum = re => Object.entries(b).filter(([k]) => re.test(k)).reduce((s, [, n]) => s + n, 0);
    assert.deepStrictEqual([b['Dugalj'], b['Egypólusú kapcsoló'] || 0, sum(/lámpahely$/), b['Kötődoboz'] || 0, b['Bojler (kiállás)']], [gangs, num('kapcsolo'), num('lampa'), num('doboz'), 1]); assert(!b['Elosztószekrény']); assert.strictEqual(new Set(B.items.map(i => i.key)).size, B.items.length);
    assert.strictEqual(sum(/^Szerelvénydoboz/), !box ? 0 : box === 'kulon' ? gangs + sw : num('dugalj') + sw); assert.strictEqual(sum(/^Keret/), box ? num('dugalj') + sw : 0);
    // minden Lakás-darab a rajzról jön: nincs több tétel, mint szerelvény (dugaljnál mechanika)
    assert.strictEqual(B.items.filter(i => i.group === 'Lakás' && i.unit === 'db' && !/^(Szerelvénydoboz|Keret)/.test(i.name)).reduce((s, i) => s + i.qty, 0), all.filter(f => !ET.isBoard(f)).length + gangs - num('dugalj'));
    const M = ET.homeMeasure(p), W = ET.homeRoles(p, M); M.wires.forEach(w => { const l = W.rows.filter(r => r.cs === w.cs && r.t === w.t); near(l.reduce((s, r) => s + r.raw, 0), w.raw, 'mért'); near(l.reduce((s, r) => s + r.len - r.extra, 0), w.len, 'ráhagyással'); assert.strictEqual(l.some(r => r.extra > 0), !!sp); });
    assert.strictEqual(W.rows.length, new Set(W.rows.map(r => r.cs + '|' + r.t + '|' + r.role)).size); M.pipes.forEach(x => assert.strictEqual(b['Gégecső ' + x.size + ' mm'], ET.wholeMetres(x.len))); assert(!W.rows.some(r => r.role === ''), 'itt minden ér szerepe ismert');
    // független számolás: ahány szál, annyi szálvég kap ráhagyást az elosztónál
    if (sp) { const e = all.find(f => f.kind === 'eloszto').id, n = p.home.pipes.filter(c => c.a === e || c.b === e).reduce((s, c) => s + c.wires.reduce((k, w) => k + w.n, 0), 0); assert.strictEqual(W.rows.reduce((s, r) => s + r.ends.board, 0), n); }
    const devs = ET.allDevices(p), k = kinds(p); assert.strictEqual(sum(/^Kismegszakító/), k.mcb); assert.strictEqual(sum(/^FI-relé/), k.fi); assert.strictEqual(B.items.filter(i => i.group === 'Készülékek').reduce((s, i) => s + i.qty, 0), devs.length);
    assert.strictEqual(sum(/^N-sín/), p.busbars.filter(x => x.kind === 'N').length); assert.strictEqual(sum(/^PE-sín/), 1); assert(!Object.keys(b).some(x => /Fésűs|sorkapocs\)/.test(x)), 'bekötött szekrénynél nincs fésűs sín és automatikus sín');
    assert.strictEqual(B.info.filter(x => /^Szekrényen belüli/.test(x)).reduce((s, x) => s + Number(/: (\d+) db$/.exec(x)[1]), 0), p.wires.filter(w => !ET.isCoreWire(w)).length); assert.strictEqual(!!B.lacks, !box);
  }
});
t('A szekrény saját N- és PE-kapcsa mellett a program első sínje nem külön tétel; a kézzel felvett igen; lakás nélkül nincs új mező', () => {
  const p = housed('1F', 'N+PE'), e = ET.ENCLOSURES.find(x => x.terminals), n = k => ET.bom(p, S).items.filter(i => i.name.startsWith(k + '-sín')).reduce((s, i) => s + i.qty, 0); assert(accept(p, ASKED(6)).ok); const N = n('N'); assert(N > 1); assert.strictEqual(n('PE'), 1); p.cabinet.enclosure = e.id || e.ref; assert(ET.enclosure(p.cabinet.enclosure)); assert.deepStrictEqual([n('N'), n('PE')], [N - 1, 0]); assert(ET.bom(p, S).info.some(x => /saját N-sín és PE-sín kapcsa/.test(x)));
  p.busbars.find(x => x.kind === 'PE').by = undefined; assert.strictEqual(n('PE'), 1, 'a kézzel felvett sín tétel');
  ET.TEMPLATES.forEach(x => { const b = ET.bom(ET.newProject(S, x), S); assert(!('lacks' in b) && !('info' in b)); assert(!/Hiányzik|Tájékoztató/.test(ET.bomCsv(ET.newProject(S, x), S))); });
});

// ---- Változáskövetés az alaprajz és az elfogadott elosztó között (js/board-diff.js) ----
// A berendezett házhoz egy egyfázisú főzőlap is kerül a konyhába, saját körrel
const boarded = (supply, rules) => { const p = housed(supply, 'N+PE'); addFit(p, 'fozolap1', p.home.rooms.find(r => r.name === 'Konyha')); assert.strictEqual(ET.addCircuits(p, ET.circuitGroups(p), {}, S).n, 1); assert(accept(p, rules || DR()).wires.ok); return p; }, DR = () => ASKED(6), DS = () => ({ ...S, rules: DR() }), bdiff = p => ET.boardDiff(p, DS()), bapply = (p, skip) => ET.applyBoardDiff(p, DS(), { skip, answers: ET.boardAnswers(DR()) });
const sizes = D => [D.fresh.length, D.gone.length, D.changed.length, D.conflicts.length], ringOf = (p, id) => ET.homeCircuits(p).by[id], rowsOf = p => copy([p.rows, p.wires, p.busbars || null, p.cabinet]);
const wall = (p, r) => { const w = r.walls.find(w => w.len > 1500 && !r.openings.some(o => o.wall === w.id)) || r.walls[0]; return w.id; }, addFit = (p, kind, room, more) => { const f = { ...ET.newFitting(p.home, { kind, room: room.id, on: 'fal', wall: wall(p, room), at: 700, height: 300 }), ...more }; p.home.fittings.push(f); return f; };
const dropFit = (p, ids) => { p.home.fittings = p.home.fittings.filter(f => !ids.includes(f.id)); p.home.pipes = p.home.pipes.filter(c => !ids.includes(c.a) && !ids.includes(c.b)); }, plainRing = (p, k) => ET.homeCircuits(p).list.filter(c => c.dev.circuit.ctype === (k || 'dugalj') && c.fits.length > 1 && c.fits.every(id => ET.fittingById(p.home, id).kind === (k ? 'lampa' : 'dugalj')))[0] || ET.homeCircuits(p).list.filter(c => c.dev.circuit.ctype === (k || 'dugalj') && c.fits.length > 1)[0];
// Elfogadás után minden rendben: nincs bekötetlen, minden kiállásnak köre van, és nincs több eltérés
const settled = (p, clash) => { assert.deepStrictEqual([ET.oneLine(p).loose.length, errors(p), ET.neutralMix(p), ET.coreGaps(p).open, ET.homeCircuits(p).off], [0, [], [], [], []]); assert.deepStrictEqual(sizes(bdiff(p)), [0, 0, 0, clash || 0]); apart(p); ET.circuits(p).forEach(c => { if (!ET.is3P(c.dev)) assert.strictEqual(ET.wiredPhase(p, c.dev), c.dev.circuit.phase); }); const o = ET.normalize(copy(p), S); assert.deepStrictEqual([rowsOf(o), o.boardFrom], [rowsOf(p), p.boardFrom]); assert.strictEqual(JSON.stringify(o.boardFrom), JSON.stringify(p.boardFrom)); assert.strictEqual(JSON.stringify(ET.normalize(copy(o), S)), JSON.stringify(o), 'újra megnyitva ugyanaz'); assert.deepStrictEqual(sizes(bdiff(o)), [0, 0, 0, clash || 0]); };

for (const supply of ['1F', '3F']) t('Változáskövetés, 4 szobás ház, ' + supply + ': változatlan rajznál üres, újranyitva is; új, törölt és módosult kiállás külön, elfogadásig a szekrény marad, utána minden a helyén', () => {
  const p = boarded(supply), n = ET.circuits(p).length; assert.strictEqual(p.boardFrom.rings.length, n); assert(p.boardFrom.rings.every(e => e.fits.length && !e.own)); assert.deepStrictEqual(sizes(bdiff(p)), [0, 0, 0, 0]); assert.strictEqual(bdiff(p).same.length, n); settled(p);
  const u = copy(p); u.home.fittings.find(f => f.kind === 'dugalj').at += 50; ET.keepCircuitLengths(u); assert.strictEqual(bdiff(u).n, 0, 'az arrébb húzás nem változás'); const lab = copy(p); Object.assign(ET.circuits(lab)[0].dev, { label: 'x', note: 'y' }); ET.circuits(lab)[0].dev.circuit.name = 'Más név'; assert.strictEqual(bdiff(lab).n + bdiff(lab).conflicts.length, 0);
  // új: egy szoba meglévő dugaljköréhez csatlakozik, egy új szobában saját kört kap; törölt: egy kör minden kiállása; módosult: egyfázisú géphely háromfázisú lesz, vagy klíma
  const rings = ET.homeCircuits(p).list, sock = plainRing(p), room = p.home.rooms.find(r => r.id === ET.fittingById(p.home, sock.fits[0]).room), was = rowsOf(p);
  const extra = ET.newRoom({ walls: ET.rectWalls(3000, 3000) }); Object.assign(extra, { name: 'Gardrób', height: 2700 }); p.home.rooms.push(extra); const a = addFit(p, 'dugalj', extra), b = addFit(p, 'dugalj', room); assert.strictEqual(ET.circuitGroups(p).find(g => g.fits.includes(b.id)).to, sock.id);
  const dead = plainRing(p, 'vilagitas') || rings.find(c => c !== sock); dropFit(p, dead.fits); const one = rings.find(c => c.fits.length === 1 && c !== dead && ET.FITTINGS[ET.fittingById(p.home, c.fits[0]).kind].tool === 'kiallas' && !ET.is3P(c.dev)); assert(one, 'van egykiállásos kör'); const m = ET.fittingById(p.home, one.fits[0]); m.kind = supply === '3F' ? 'fozolap3' : 'kiallas1'; m.name = supply === '3F' ? '' : 'Klíma';
  const D = bdiff(p); assert.deepStrictEqual(sizes(D), [2, 1, 1, 0], JSON.stringify(D.changed.map(c => [c.name, c.what])) ); const fresh = D.fresh.find(x => x.fits[0] === a.id), join = D.fresh.find(x => x.fits[0] === b.id); assert.deepStrictEqual([fresh.id, fresh.to, fresh.name, join.to, D.gone[0].id, D.changed[0].id], [null, null, 'Gardrób dugalj', sock.id, dead.id, one.id]);
  assert.strictEqual(D.changed[0].what[0].k, 'mcb'); assert(supply === '3F' ? /^3P /.test(D.changed[0].what[0].to) : /^C/.test(D.changed[0].what[0].to)); assert.deepStrictEqual(rowsOf(p), was, 'elfogadásig a szekrény nem változik');
  // csak a törölt: a többi eltérés marad, más készülék és vezeték nem mozdul
  const part = copy(p), r0 = bapply(part, Object.fromEntries([...D.fresh, ...D.changed].map(x => [x.key, true]))); assert.deepStrictEqual([r0.ok, r0.fresh, r0.gone, r0.changed], [true, 0, 1, 0]); assert(!ET.find(part, dead.id)); assert.deepStrictEqual(sizes(bdiff(part)), [2, 0, 1, 0]); { const rest = p.wires.filter(w => w.a.dev !== dead.id && w.b.dev !== dead.id).map(w => JSON.stringify(w)), now = part.wires.map(w => JSON.stringify(w)), fresh = part.wires.filter(w => !rest.includes(JSON.stringify(w))); assert(rest.every(w => now.includes(w)), 'a többi vezeték marad');
    // ha a törölt kör vitte a táplálást a villás sínre, sávonként egy vezeték a sín egy másik köréhez, ugyanarról a pontról, ugyanolyan vastag; ha a sávon már csak egy kör maradt, az FI–kismegszakító keresztmetszettel
    const mates = p.wires.filter(w => !ET.isCoreWire(w) && [w.a.dev, w.b.dev].includes(dead.id)).map(w => { const [from, own] = w.a.dev === dead.id ? [w.b, w.a] : [w.a, w.b], b = ET.barMap(p).find(b => b.tines.some(x => x.state === 'on' && x.dev === own.dev && x.pt === own.pt)), t0 = b && b.tines.find(x => x.dev === own.dev && x.pt === own.pt); return { from, cs: w.cs, to: b ? b.tines.filter(x => x.state === 'on' && x.lane === t0.lane && x !== t0).map(x => x.dev) : [] }; }).filter(m => m.to.length);
    assert.strictEqual(fresh.length, mates.length); mates.forEach(m => assert(fresh.some(w => w.by === 'terv' && w.cs === (m.to.length > 1 ? m.cs : 4) && [[w.a, w.b], [w.b, w.a]].some(([x, y]) => x.dev === m.from.dev && x.pt === m.from.pt && m.to.includes(y.dev))))); } assert.deepStrictEqual(ET.allDevices(part), ET.allDevices(p).filter(d => d.id !== dead.id));
  // mind
  const order = ET.circuits(p).map(c => c.dev.id), others = ET.allDevices(p).filter(d => ![dead.id, one.id].includes(d.id)).map(d => [d.id, d.params, d.circuit && { ...d.circuit }]), r = bapply(p); assert.deepStrictEqual([r.ok, r.fresh, r.gone, r.changed, r.wires.lacks], [true, 2, 1, 1, []]); settled(p); assert.strictEqual(ET.circuits(p).length, n); assert(!ET.find(p, dead.id) && !p.wires.some(w => [w.a.dev, w.b.dev].includes(dead.id)));
  const d = ET.find(p, one.id).dev; assert.strictEqual(ET.is3P(d), supply === '3F'); { const fresh = ET.fittingById(p.home, a.id).circuit, rest = order.filter(id => id !== dead.id); all = ET.circuits(p), at = all.findIndex(c => c.dev.id === fresh), end = r => { const l = p.rows[r], x = l[l.length - 1]; return x.pos + ET.modulesOf(x); };
    if (supply === '1F') assert.deepStrictEqual(all.map(c => c.dev.id), [...rest, fresh], 'az új kör a sor végén, a többi száma marad');
    else { assert.deepStrictEqual(all.map(c => c.dev.id).filter(id => id !== fresh), [...rest.filter(id => id !== one.id), one.id], 'a kiszélesedő gép az utolsó szabad helyre kerül, a többi sorrendje marad'); const r = all[at].r; assert.strictEqual(p.rows[r][p.rows[r].length - 1].id, fresh); p.rows.slice(r + 1).forEach((l, k) => assert.strictEqual(end(r + 1 + k), p.cabinet.modules, 'csak akkor nem a végén, ha mögötte nincs hely')); } } assert.strictEqual(ringOf(p, sock.id).fits.includes(b.id), true); assert.strictEqual(ET.fittingById(p.home, a.id).circuit, ET.circuits(p).find(c => c.dev.circuit.name === 'Gardrób dugalj').dev.id);
  others.forEach(([id, params, circuit]) => { const x = ET.find(p, id).dev; assert.deepStrictEqual(x.params, params); if (circuit) assert.deepStrictEqual({ ...x.circuit }, circuit); }); assert(p.wires.every(w => w.by === 'terv')); was[1].filter(w => ![w.a.dev, w.b.dev].some(x => [dead.id, one.id].includes(x))).forEach(w => assert(p.wires.some(v => JSON.stringify(v) === JSON.stringify(w)), 'a többi vezeték marad'));
  assert.strictEqual(bapply(p).ok, false, 'nincs mit tenni');
});

t('Változáskövetés, ütközés: a kézzel átírt vagy kézzel kötött készülék érintetlen, az ütközés látszik; ha a felhasználó megtartja, többet nem jelez', () => {
  const p = boarded('3F'), R = ET.homeCircuits(p), solo = R.list.filter(c => c.fits.length === 1 && ET.FITTINGS[ET.fittingById(p.home, c.fits[0]).kind].tool === 'kiallas'), one = solo.find(c => !ET.is3P(c.dev)), sock = plainRing(p), lamp = R.list.find(c => c.dev.circuit.ctype === 'vilagitas');
  // kézi módosítás rajzi változás nélkül: nincs mit jelezni
  ET.setParam(p, one.id, 'In', 20); ET.find(p, one.id).dev.circuit.cs = 4; assert.deepStrictEqual(sizes(bdiff(p)), [0, 0, 0, 0]);
  const fi = ET.rcdOf(p, sock.dev), at = ph => ({ dev: fi.id, pt: 'b' + ph }); ET.unbar(p, sock.id); p.wires.filter(w => [w.a, w.b].some(e => e.dev === sock.id && !ET.isCore(e))).forEach(w => ET.disconnect(p, w)); assert(ET.connect(p, at(sock.dev.circuit.phase), { dev: sock.id, pt: 'bL' }).ok); assert.deepStrictEqual(errors(p), [], 'a villás sínről levéve, kézzel az FI-re kötve'); assert.deepStrictEqual(sizes(bdiff(p)), [0, 0, 0, 0]);
  Object.assign(ET.fittingById(p.home, one.fits[0]), { kind: 'fozolap3', name: '' }); dropFit(p, sock.fits); dropFit(p, lamp.fits); const D = bdiff(p); assert.deepStrictEqual(sizes(D), [0, 1, 0, 2]); assert.strictEqual(D.gone[0].id, lamp.id);
  const by = id => D.conflicts.find(x => x.id === id); assert(/A rajz szerint 3P .* lenne, most B20, 3×4 mm²\. Mivel kézzel átírtad, marad\./.test(by(one.id).text), by(one.id).text); assert(/már nincs kiállása.*kézzel kötötted be/.test(by(sock.id).text), by(sock.id).text);
  const keep = id => JSON.stringify([ET.find(p, id), p.wires.filter(w => w.a.dev === id || w.b.dev === id)]), was = [keep(one.id), keep(sock.id)]; assert(bapply(p).ok); assert.deepStrictEqual([keep(one.id), keep(sock.id)], was); assert(!ET.find(p, lamp.id)); settled(p, 2);
  // a teljes összeállítás újra elfogadva sem felejti el, mi volt kézi
  const again = copy(p); accept(again, DR()); assert.deepStrictEqual(sizes(bdiff(again)), [0, 0, 0, 0], 'az újra elfogadott rajz az új alap'); ET.fittingById(again.home, one.fits[0]).kind = 'kiallas1'; ET.fittingById(again.home, one.fits[0]).name = 'Klíma'; assert.deepStrictEqual(sizes(bdiff(again)), [0, 0, 0, 1]);
  assert(ET.keepOwnRing(p, one.id).ok && ET.keepOwnRing(p, sock.id).ok); assert.deepStrictEqual([keep(one.id), keep(sock.id)], was); settled(p);
  // csak a kiállások listája változik egy kézzel átírt körön: módosult, de a készülék marad
  const q = boarded('1F'), s = plainRing(q); ET.setParam(q, s.id, 'In', 10); const room = q.home.rooms.find(r => r.id === ET.fittingById(q.home, s.fits[0]).room), f = addFit(q, 'dugalj', room, { circuit: s.id }); let E = bdiff(q); assert.deepStrictEqual(sizes(E), [0, 0, 1, 0]); assert.deepStrictEqual([E.changed[0].added, E.changed[0].what, E.changed[0].hand], [[f.id], [], true]); const before = rowsOf(q); assert(bapply(q).ok); assert.deepStrictEqual(rowsOf(q), before); assert.deepStrictEqual(sizes(bdiff(q)), [0, 0, 0, 0]);
  // áthelyezve egy másik körbe és törölve: melyik került ki, és hány tűnt el
  const o = ET.homeCircuits(q).list.find(c => c.dev.circuit.ctype === 'dugalj' && c.id !== s.id && c.fits.length > 1), gone = o.fits[0]; ET.assignCircuit(q, [f.id], o.id); dropFit(q, [gone]); E = bdiff(q); assert.deepStrictEqual(E.changed.map(c => [c.id, c.added, c.removed, c.deleted]).sort(), [[s.id, [], [f.id], 0], [o.id, [f.id], [], 1]].sort());
});

t('Változáskövetés: automatikus csövezés utáni új kör, törölt kismegszakító, üresen maradt FI, kis elosztó, betápváltás, pillanatkép nélküli és hibás terv', () => {
  // az automatikus csövezés már körbe tette: az új kör még beosztatlan
  const p = boarded('1F'), extra = ET.newRoom({ walls: ET.rectWalls(3000, 3000) }); Object.assign(extra, { name: 'Gardrób', height: 2700 }); p.home.rooms.push(extra); const a = addFit(p, 'dugalj', extra); assert(ET.addCircuits(p, ET.circuitGroups(p), {}, S).ok); let D = bdiff(p); assert.deepStrictEqual(sizes(D), [1, 0, 0, 0]); assert.deepStrictEqual([D.fresh[0].id, D.fresh[0].fits], [ET.fittingById(p.home, a.id).circuit, [a.id]]);
  const id = D.fresh[0].id; assert(bapply(p).ok); settled(p); assert(ET.rcdOf(p, ET.find(p, id).dev)); assert.strictEqual(ET.circuits(p).pop().dev.id, ET.fittingById(p.home, a.id).circuit);
  // a felhasználó a szekrényből törölte: a kiállás új kört kapna
  ET.removeDevice(p, id); D = bdiff(p); assert.deepStrictEqual([sizes(D), D.fresh[0].lost], [[1, 0, 0, 0], true]); assert(bapply(p).ok); settled(p);
  // egy FI összes köre törölve: az FI marad, a neve a jelzésben
  const f = ET.rcds(p)[0], under = ET.circuitsUnder(p, f).map(c => c.dev.id); dropFit(p, p.home.fittings.filter(x => under.includes(x.circuit)).map(x => x.id)); const r = bapply(p); assert.deepStrictEqual([r.gone, r.empty], [under.length, ['FI 1']]); assert(ET.find(p, f.id)); assert.deepStrictEqual(sizes(bdiff(p)), [0, 0, 0, 0]);
  // a kis elosztó köre nem számít
  const n = housed('1F', 'N+PE'), boiler = n.home.fittings.find(x => x.kind === 'bojler') || addFit(n, 'bojler', n.home.rooms[0]); if (ET.setNight(n, boiler.id, true, S).ok) { accept(n, DR()); assert(!n.boardFrom.rings.some(e => ET.isNight(n, e.id))); assert.deepStrictEqual(sizes(bdiff(n)), [0, 0, 0, 0]); }
  // bekötetlen szekrénynél a betápváltás a program dolga, nem kézi módosítás
  const u = housed('1F', 'N+PE'); accept(u, DR(), { wire: false }); assert.strictEqual(u.wires.length, 0); ET.switchSupply(u, '3F', S); assert.deepStrictEqual(sizes(bdiff(u)), [0, 0, 0, 0]); dropFit(u, plainRing(u).fits); D = bdiff(u); assert.deepStrictEqual(sizes(D), [0, 1, 0, 0]); assert.strictEqual(bapply(u).wires, null); assert.strictEqual(u.wires.length, 0, 'bekötés nélkül elfogadott szekrénybe nem köt');
  // pillanatkép nélkül, lakás nélkül, hibásan
  const old = boarded('1F'); delete old.boardFrom; old.home.fittings.pop(); assert.deepStrictEqual([bdiff(old).on, bdiff(old).n], [false, 0]); assert(!('boardFrom' in ET.normalize(copy(old), S))); const bare = ET.newProject(S, ET.TEMPLATES[0]); accept(bare, DR()); assert(!('boardFrom' in bare));
  const bad = boarded('1F'), good = copy(bad.boardFrom.rings); bad.boardFrom.rings.push(null, { id: 5 }, good[0], { ...good[1], id: 'x', In: 'sok' }); bad.boardFrom.at = 'elott'; const fixed = ET.normalize(copy(bad), S); assert.deepStrictEqual(fixed.boardFrom, { rings: good }); bad.boardFrom = 7; assert(!('boardFrom' in ET.normalize(copy(bad), S)));
});

// ---- Villás sín az FI és a kismegszakítói között (Szilveszter, 2026-12-28) ----
const ourBars = p => (p.bars || []).filter(b => b.by === 'terv'), forks = (p, b) => ET.barMap(p).find(x => x.bar.id === b.id).tines.map(x => x.state === 'on' ? x.kind : x.state).join(' ');
// Az FI alsó fázispontjáról a kismegszakítókhoz menő vezetékek: ['L1 > 3. kör', …]
const feeders = p => p.wires.flatMap(w => [[w.a, w.b], [w.b, w.a]]).filter(([x, y]) => devOf(p, x.dev).type === 'fi' && /^bL/.test(x.pt) && devOf(p, y.dev).type === 'mcb').map(([x, y]) => (x.pt === 'bL' ? 'L' : x.pt.slice(1)) + " > " + ET.circuits(p).find(c => c.dev.id === y.dev).no).sort();
// Sorok kézzel: 'fi' vagy a kismegszakító fázisa; '3F': 3P. Minden kör az előtte álló FI alá tartozik
const combed = (supply, rows, more) => {
  const p = ET.newProject(S, ET.NEW_PLAN); if (supply === '3F') ET.setSupply(p, '3F'); Object.assign(p.cabinet, { rows: rows.length + 2, modules: 24, enclosure: null }); while (p.rows.length < p.cabinet.rows) p.rows.push([]); let fi = null;
  const D = rows.map((row, r) => row.map(x => { const d = ET.newDevice(x === 'fi' ? 'fi' : 'mcb', S, supply); if (x === 'fi') { d.params.poles = supply === '3F' ? '4P' : '2P'; fi = d; } else { const [ph, poles] = x.split('/'); d.params.poles = poles || (ph === '3F' ? '3P' : '1P'); d.circuit.phase = ph; d.circuit.rcd = fi.id; } const last = p.rows[r + 2][p.rows[r + 2].length - 1]; if (last) assert(ET.addDevice(p, d, last.id).ok); else ET.reflow(p, () => { d.pos = 0; d.feed = null; p.rows[r + 2].push(d); }); return d; }));
  return { p, D: D.flat(), go: o => ET.wireBoard(p, { cs: { main: 10, spd: 16, mcb: 4 }, ...o }), ...more };
};
// Minden be van kötve, a saját FI alá, a saját fázisára; nincs zárlat, hurok, összeérő nulla; nincs árva, hibás vagy egymásra kerülő sín; újranyitva és újra futtatva ugyanaz
const boundOk = (p, phases, msg) => {
  assert.deepStrictEqual([errors(p), ET.neutralMix(p), ET.coreGaps(p).open, ET.oneLine(p).count, ET.trace(p).bad, ET.barProblems(p)], [[], [], [], 0, [], []], msg);
  ET.circuits(p).forEach(c => { assert.strictEqual(c.dev.circuit.phase, phases[c.dev.id], msg); if (!ET.is3P(c.dev)) assert.strictEqual(ET.wiredPhase(p, c.dev), c.dev.circuit.phase, msg); assert.strictEqual((ET.rcdOf(p, c.dev) || {}).id, c.dev.circuit.rcd, msg); });
  ET.barMap(p).forEach(b => { if (b.bar.by !== 'terv') return; const on = b.tines.filter(x => x.state === 'on'); assert(on.length > 1 && b.tines[0].state === 'on' && b.tines[b.tines.length - 1].state === 'on', msg); assert(new Set(on.map(x => x.lane)).size < on.length, 'valamit összeköt'); assert(!b.tines.some(x => x.state === 'free' || x.state === 'bad'), msg); });
  const list = ET.wiringList(p); assert.strictEqual(list.sections.flatMap(s => s.rows).reduce((s, x) => s + x.to.length, 0), p.wires.length); assert.strictEqual(list.bars.length, (p.bars || []).length); assert.deepStrictEqual(list.open, []);
  const o = ET.normalize(copy(p), S); assert.deepStrictEqual([o.bars, o.wires, o.busbars, o.rows], [p.bars, p.wires, p.busbars, p.rows], msg); const r = ET.wireBoard(o, { cs: { main: 10, spd: 16, mcb: 4 } }); assert.deepStrictEqual([r.n, r.bars, o.bars, o.wires], [0, 0, p.bars, p.wires], msg);
};
// A villás sínen lévő kismegszakítók, a szekrény sorrendjében
const onBars = p => { const is = {}; ET.barMap(p).forEach(b => b.tines.forEach(x => { if (x.state === 'on') is[x.dev] = true; })); return ET.circuits(p).filter(c => is[c.dev.id]).map(c => c.no); };
const phasesOf = p => Object.fromEntries(ET.circuits(p).map(c => [c.dev.id, c.dev.circuit.phase]));

t('Villás sín a bekötésben, kézzel átlátható példák: 1F és 3F, kimaradó villa, sorhatár, másik FI, 3P és 1P+N kismegszakító', () => {
  const run = (supply, rows, want, wires) => { const { p, go } = combed(supply, rows), was = phasesOf(p), r = go(); assert.deepStrictEqual(r.lacks, []); assert.deepStrictEqual(ourBars(p).map(b => [b.kind, b.row - 2, b.pos, forks(p, b)]), want); assert.deepStrictEqual(feeders(p), wires); assert.strictEqual(r.bars, want.length); assert.strictEqual(r.n, p.wires.length); boundOk(p, was); return p; };
  // 1F: a sín csak a 3 kismegszakítón fut, az FI-ből egy vezeték megy az elsőhöz (Szilveszter, 2026-12-29)
  const a = run('1F', [['fi', 'L1', 'L1', 'L1']], [['1P', 0, 2, 'L1 L1 L1']], ['L > 1']); assert.deepStrictEqual(ET.circuits(a).map(c => ET.feedOf(a, c.dev)), Array(3).fill(ET.rcds(a)[0].id)); assert.strictEqual(a.wires.filter(w => [w.a, w.b].some(e => e.pt === 'kN')).length, 3, 'a körök nullája az FI N-sínjére megy');
  // 3F: a sín a 6 kismegszakítón van, és fázisonként egy vezeték táplálja: L1 az elsőt, L2 a másodikat, L3 a harmadikat
  run('3F', [['fi', 'L1', 'L2', 'L3', 'L1', 'L2', 'L3']], [['3P', 0, 4, 'L1 L2 L3 L1 L2 L3']], ['L1 > 1', 'L2 > 2', 'L3 > 3']);
  // ha az FI is ráférne a sín mintájára, a sín akkor sem megy alá
  run('3F', [['fi', 'L2', 'L3', 'L1', 'L2', 'L3', 'L1']], [['3P', 0, 4, 'L2 L3 L1 L2 L3 L1']], ['L1 > 3', 'L2 > 1', 'L3 > 2']);
  // a 4. kismegszakító más fázison van, mint a minta: a villája kimarad, vezetéket kap
  run('3F', [['fi', 'L2', 'L3', 'L1', 'L1', 'L3', 'L1']], [['3P', 0, 4, 'L2 L3 L1 off L3 L1']], ['L1 > 3', 'L1 > 4', 'L2 > 1', 'L3 > 2']);
  // 3P és 1P vegyesen
  run('3F', [['fi', 'L2', 'L3', '3F', 'L1']], [['3P', 0, 4, 'L2 L3 L1 L2 L3 L1']], ['L1 > 3', 'L2 > 1', 'L3 > 2']);
  // sorhatár: a második sor saját sínt kap, egy vezetékkel; két FI köreit egy sín sem fogja össze
  run('1F', [['fi', 'L1', 'L1'], ['L1', 'L1', 'L1', 'fi', 'L1', 'L1']], [['1P', 0, 2, 'L1 L1'], ['1P', 1, 0, 'L1 L1 L1'], ['1P', 1, 5, 'L1 L1']], ['L > 1', 'L > 3', 'L > 6']);
  // egyetlen kör a sorhatáron túl: nincs mivel összefogni, vezeték
  run('1F', [['fi', 'L1'], ['L1']], [], ['L > 1', 'L > 2']);
  // 2P kismegszakító 1F-ben: a 2P sín L és N sávja pontosan illik, a nullája is a sínen megy; 1P mellett a másik sáv kimarad
  const n = run('1F', [['fi', 'L1/2P', 'L1/2P']], [['2P', 0, 2, 'L1 N L1 N']], ['L > 1']); assert.strictEqual(n.wires.filter(w => [w.a, w.b].some(e => devOf(n, e.dev).type === 'mcb' && e.pt === 'bN')).length, 1, 'a sín N sávja egy vezetéket kap');
});

t('Villás sín a bekötésben: üres hely nem hidalható át; a kézi sín és vezeték marad; az átállított sín a felhasználóé; törölt, új és visszatett kör után nincs árva vagy dupla sín', () => {
  const E = (dev, pt) => ({ dev, pt }), M = d => d.id;
  { const { p, D, go } = combed('1F', [['fi', 'L1', 'L1', 'L1', 'L1']]); ET.removeDevice(p, M(D[2])); go(); assert.deepStrictEqual(ourBars(p).map(b => [b.pos, forks(p, b)]), [[4, 'L1 L1']]); assert.deepStrictEqual(feeders(p), ['L > 1', 'L > 2']); boundOk(p, phasesOf(p)); }
  { // kézi sín két körön, kézi vezeték egy harmadikon: mindkettő marad, a kézi sínre egy vezeték megy
    const { p, D, go } = combed('1F', [['fi', 'L1', 'L1', 'L1', 'L1', 'L1']]); assert(ET.addBar(p, { kind: '1P', row: 2, side: 'bottom', pos: 3, len: 2 }).ok); assert(ET.connect(p, E(M(D[0]), 'bL'), E(M(D[4]), 'bL')).ok); const hand = copy([p.bars, p.wires]), r = go(); assert.deepStrictEqual(r.lacks, []); assert.deepStrictEqual(p.bars.filter(b => !b.by), hand[0]); assert(hand[1].every(w => p.wires.some(x => JSON.stringify(x) === JSON.stringify(w)))); assert.deepStrictEqual(ourBars(p).map(b => forks(p, b)), []); assert.deepStrictEqual(feeders(p), ['L > 1', 'L > 2', 'L > 4', 'L > 5']); boundOk(p, phasesOf(p));
  }
  { // átállítás: lekerül róla a jel, és utána nem nyúl hozzá; változatlan adattal marad
    const { p, D, go } = combed('1F', [['fi', 'L1', 'L1', 'L1']]); go(); const id = p.bars[0].id; assert(ET.setBar(p, id, { pos: 2 }).ok); assert.strictEqual(ET.findBar(p, id).by, 'terv'); const q = copy(p); assert(ET.setTine(q, id, 2, false).ok); assert(!('by' in ET.findBar(q, id))); const mine = copy(q.bars), r = ET.wireBoard(q, { cs: { mcb: 4 } }); assert.deepStrictEqual([r.n, r.bars, q.bars, feeders(q)], [1, 0, mine, ['L > 1', 'L > 3']]); boundOk(q, phasesOf(q));
    const k = copy(p); assert(ET.setBar(k, id, { len: 2 }).ok); assert(!('by' in ET.findBar(k, id))); assert(!('by' in ET.normalize(copy(k), S).bars[0])); const x = copy(p); x.bars[0].by = 'más'; assert(!('by' in ET.normalize(x, S).bars[0]));
    // a szélső és egy közbülső kör törölve: a sín rövidül, a villa kimarad; a visszatett körre a sín visszaáll; minden kör törölve: a sín is kikerül
    const y = copy(p), last = copy(ET.find(y, M(D[3])).dev); ET.removeDevice(y, M(D[3])); ET.wireBoard(y, {}); assert.deepStrictEqual(y.bars.map(b => [b.pos, b.len, b.by]), [[2, 2, 'terv']]); last.feed = null; assert(ET.addDevice(y, last, M(D[2])).ok); ET.wireBoard(y, { cs: { mcb: 4 } }); assert.deepStrictEqual(y.bars.map(b => [b.pos, forks(y, b), b.by]), [[2, 'L1 L1 L1', 'terv']]); assert.deepStrictEqual(feeders(y), ['L > 1']); boundOk(y, phasesOf(y));
    ET.removeDevice(y, M(D[2])); ET.wireBoard(y, {}); assert.deepStrictEqual(y.bars.map(b => forks(y, b)), ['L1 off L1']); [1, 3].forEach(i => ET.removeDevice(y, M(D[i]))); ET.wireBoard(y, {}); assert(!('bars' in y), 'nincs árva sín');
  }
  { // új kör a sín mellett, only: a saját FI-je újraosztva, a megmaradó vezeték keresztmetszete a régi; a másik FI nem változik
    const { p, D, go } = combed('3F', [['fi', 'L1', 'L2', 'L3', 'L1'], ['fi', 'L2', 'L3']]); go(); const side = () => copy([ourBars(p).filter(b => b.row === 3), p.wires.filter(w => [w.a.dev, w.b.dev].includes(M(D[5])))]), was = side(), d = ET.newDevice('mcb', S, '3F'); Object.assign(d.params, { poles: '1P' }); Object.assign(d.circuit, { phase: 'L2', rcd: M(D[0]) }); assert(ET.addDevice(p, d, M(D[4])).ok); const r = ET.wireBoard(p, { cs: { mcb: 6 }, only: { [M(d)]: true } }); assert.deepStrictEqual(r.lacks, []); assert.deepStrictEqual(side(), was);
    assert.deepStrictEqual(errors(p), []); assert.deepStrictEqual(ourBars(p).filter(b => b.row === 2).map(b => forks(p, b)), ['L1 L2 L3 L1 L2']); assert.deepStrictEqual(feeders(p), ['L1 > 1', 'L2 > 2', 'L2 > 6', 'L3 > 3', 'L3 > 7']); p.wires.filter(w => !ET.isCoreWire(w) && [w.a.dev, w.b.dev].some(x => devOf(p, x).type === 'mcb')).forEach(w => { const no = ET.circuits(p).find(c => [w.a.dev, w.b.dev].includes(c.dev.id)).no; assert.strictEqual(w.cs, { 1: 10, 2: undefined }[no] || (no === 2 ? undefined : 4), no + '. kör: az L2 közben a sín betápja lett, annak a keresztmetszete most nincs megadva'); });
  }
});

for (const supply of ['1F', '3F']) t('Villás sín a bekötésben, berendezett 4 szobás ház, ' + supply + ': ami sínen van, ahhoz nem megy vezeték; az anyagjegyzékben a sín egyszer; frissítés után nincs árva sín, a régi, vezetékes terv érintetlen', () => {
  const p = housed(supply, 'N+PE'), before = copy(p); assert(accept(p, ASKED(6)).ok); const phases = phasesOf(p), n = ET.circuits(p).reduce((s, c) => s + (ET.is3P(c.dev) ? 3 : 1), 0), left = feeders(p).length, bars = ourBars(p); boundOk(p, phases); assert(bars.length > 0); assert.strictEqual(bars.length, p.bars.length);
  // a sorrend ugyanaz, mint bekötés nélkül elfogadva; egy fázisnál a fázisok is, háromnál a sín mintája adja őket
  const dry = copy(before); accept(dry, ASKED(6), { wire: false }); assert.deepStrictEqual(ET.circuits(dry).map(c => supply === '1F' ? [c.dev.id, c.dev.circuit.phase] : c.dev.id), supply === '1F' ? Object.entries(phases) : Object.keys(phases)); if (supply === '1F') assert.strictEqual(left, bars.filter(b => !ET.barMap(p).find(x => x.bar.id === b.id).tines.some(x => x.state === 'on' && devOf(p, x.dev).type === 'fi')).length, 'sínenként egy betáp'); else assert.deepStrictEqual([n, onBars(p).length, bars.length, feeders(p)], [20, 18, 4, ['L1 > 1', 'L1 > 11', 'L1 > 16', 'L1 > 6', 'L1 > 9', 'L2 > 12', 'L2 > 15', 'L2 > 17', 'L2 > 2', 'L2 > 7', 'L3 > 13', 'L3 > 18', 'L3 > 3', 'L3 > 8']], 'az FI első három köréhez, és a sorváltásnál megy vezeték');
  // sávonként egy betáp; az FI egy sínen sincs rajta
  ET.barMap(p).forEach(b => { const lanes = {}; b.tines.filter(x => x.state === 'on').forEach(x => (lanes[x.lane] = lanes[x.lane] || []).push(x)); Object.values(lanes).forEach(l => { const fed = p.wires.filter(w => [[w.a, w.b], [w.b, w.a]].some(([x, y]) => devOf(p, x.dev).type === 'fi' && l.some(q => q.dev === y.dev && q.pt === y.pt && devOf(p, q.dev).type === 'mcb'))).length; assert(l.every(q => devOf(p, q.dev).type === 'mcb'), 'a sín nem ér az FI-hez'); assert.strictEqual(fed, 1); }); });
  const items = ET.bom(p, S).items.filter(i => /Villás|Fésűs/.test(i.name)); assert.strictEqual(items.reduce((s, i) => s + i.qty, 0), bars.reduce((s, b) => s + b.len, 0)); assert.strictEqual(items.reduce((s, i) => s + Number(/^(\d+) db/.exec(i.detail)[1]), 0), bars.length); assert(!items.some(i => /Fésűs/.test(i.name)));
  // frissítés: minden kör sorra törölve a rajzról, végül egy sín sem marad; közben végig minden rendben
  let q = boarded(supply), k = 0; const rings = ET.homeCircuits(q).list.filter(c => c.fits.length).map(c => c.id); while (rings.length) { const ids = rings.splice(0, 4); dropFit(q, ids.flatMap(id => ringOf(q, id).fits)); q.home.fittings.forEach(f => { if (ids.includes(f.circuit)) f.circuit = null; }); const r = bapply(q); if (!r.ok) break; k++; ET.barMap(q).forEach(b => assert(!b.tines.some(x => x.state === 'free' || x.state === 'bad'))); assert.deepStrictEqual([errors(q), ET.neutralMix(q)], [[], []]); } assert(k > 2); assert(ET.circuits(q).length > 0 || !q.bars, 'nincs árva sín');
  // régi, sín nélkül elfogadott terv: megnyitva és újra elfogadva a vezetékei maradnak, sín nem kerül rá
  const o = copy(p); delete o.bars; o.wires = o.wires.filter(w => ET.isCoreWire(w) || ![w.a.dev, w.b.dev].some(x => devOf(o, x).type === 'mcb')); ET.allDevices(o).forEach(d => { if (d.type === 'mcb') d.feed = null; }); ET.circuits(o).forEach(c => { const f = c.dev.circuit.rcd; (ET.is3P(c.dev) ? ['L1', 'L2', 'L3'] : [supply === '3F' ? c.dev.circuit.phase : 'L']).forEach(w => assert(ET.connect(o, { dev: f, pt: 'b' + w }, { dev: c.dev.id, pt: ET.is3P(c.dev) ? 'b' + w : 'bL' }, { cs: 4, by: 'terv' }).ok)); });
  const old = ET.normalize(copy(o), S), w0 = copy(old.wires); accept(old, ASKED(6)); assert.deepStrictEqual(old.wires, w0); assert(!('bars' in old)); assert.deepStrictEqual(sizes(bdiff(old)), [0, 0, 0, 0]);
});

t('Villás sín a bekötésben, véletlen szekrények: a fázisok nem változnak, nincs zárlat, minden kör be van kötve; törlés és pótlás után is', () => {
  let seed = 7; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 40; i++) {
    const supply = i % 2 ? '3F' : '1F', one = () => supply === '1F' ? ['L1', 'L1', 'L1', 'L1/2P', 'L1/1P+N'][rnd(5)] : ['L1', 'L2', 'L3', 'L1', 'L2', 'L3', '3F', '3F/4P', 'L2/1P+N'][rnd(9)], rows = [['fi'], []].map(r => { while (r.length < 7) r.push(rnd(6) ? one() : 'fi'); return r.slice(0, 6); }), { p, D, go } = combed(supply, rows), was = phasesOf(p), r = go(), msg = JSON.stringify(rows); assert.deepStrictEqual(r.lacks, [], msg); boundOk(p, was, msg);
    const out = D.filter(d => d.type === 'mcb' && !rnd(3)); out.forEach(d => ET.removeDevice(p, d.id)); assert.deepStrictEqual(go().lacks, [], msg); boundOk(p, was, msg); const back = out[0]; if (back) { back.feed = null; back.circuit.phase = was[back.id]; assert(ET.addDevice(p, back, null).ok); assert.deepStrictEqual(go().lacks, [], msg); boundOk(p, { ...was, [back.id]: back.circuit.phase }, msg); }
  }
});

// Lakásos terv, minden körnek egy kiállása van; a fázisokat a program osztotta szét
const fitted = (supply, n, cab, more) => {
  const p = ET.newProject(S, ET.NEW_PLAN); if (supply === '3F') ET.setSupply(p, '3F'); Object.assign(p.cabinet, { enclosure: null }, cab); while (p.rows.length < cab.rows) p.rows.push([]); p.home = PLAN_HOME(); p.home.fittings.splice(1); const D = [];
  for (let i = 0; i < n; i++) { const d = ET.newDevice('mcb', S, supply); d.params.poles = '1P'; Object.assign(d.circuit, { name: 'K' + (i + 1), ctype: 'dugalj', power: 2, phase: 'L1' }); if (more) more(d, i); assert(ET.addDevice(p, d, null).ok); p.home.fittings.push({ ...AF('f' + i, 'dugalj', 'a', 'a1', 1500 + i * 200, 300), circuit: d.id }); D.push(d); }
  ET.spreadPhases(p); return { p, D };
}, row = p => ET.circuits(p).map(c => c.dev.circuit.phase).join(' '), PHS = ['L1', 'L2', 'L3'];

t('Villás sín sorváltásnál: egy FI 10 köre nem fér egy sorba; 1F-nél soronként pontosan 1, 3F-nél pontosan 3 vezeték, a minta folytatódik, minden kismegszakító sínen; előnézet = elfogadott, két futás azonos', () => {
  for (const [supply, modules, want, phs] of [['1F', 10, ['L > 1', 'L > 9'], Array(10).fill('L1').join(' ')], ['3F', 10, ['L1 > 1', 'L1 > 7', 'L2 > 2', 'L2 > 8', 'L3 > 3', 'L3 > 9'], 'L1 L2 L3 L1 L2 L3 L1 L2 L3 L1'], ['3F', 11, ['L1 > 1', 'L1 > 7', 'L2 > 2', 'L2 > 8', 'L3 > 3', 'L3 > 9'], 'L1 L2 L3 L1 L2 L3 L1 L2 L3 L1']]) {
    const { p } = fitted(supply, 10, { rows: 5, modules }), was = copy(p), rules = ASKED(10), o = { In: 40, sort: true, wire: true, answers: ET.boardAnswers(rules) }, v = ET.boardReview(p, ET.fiPlan(p, rules), S, o); assert.deepStrictEqual(p, was); const q = copy(p), r = accept(p, rules); assert.deepStrictEqual([r.ok, r.wires.lacks, r.grew], [true, [], null]);
    assert.strictEqual(onBars(p).length, 10); assert.deepStrictEqual(feeders(p), want); assert.strictEqual(row(p), phs); assert.deepStrictEqual(ourBars(p).map(b => b.kind), Array(2).fill(supply === '1F' ? '1P' : '3P')); assert.strictEqual(new Set(ourBars(p).map(b => b.row)).size, 2); const second = Math.max(...ourBars(p).map(b => b.row)); assert.strictEqual(p.rows[second][0].type, 'mcb', 'a folytatás a sor elején'); assert.strictEqual(p.rows[second][0].pos, 0);
    p.wires.filter(w => !ET.isCoreWire(w) && [w.a, w.b].some(e => devOf(p, e.dev).type === 'mcb')).forEach(w => assert.strictEqual(w.cs, feeds(p, w).length > 1 ? 10 : 4)); boundOk(p, phasesOf(p));
    assert.deepStrictEqual([v.phases, v.loads, v.wires.n, v.wires.bars], [phasesOf(p), ET.phaseLoads(p), r.wires.n, 2], 'az átnézőlap a végleges fázisokat mutatja'); accept(q, rules); const plain = x => JSON.stringify([x.rows.map(l => l.map(d => [d.type, d.pos, d.circuit && d.circuit.name, d.circuit && d.circuit.phase])), x.bars]); assert.strictEqual(plain(q), plain(p), 'kétszer ugyanaz');
  }
});

const boundOkFree = p => assert.deepStrictEqual([errors(p), ET.neutralMix(p), ET.oneLine(p).count, ET.trace(p).bad, ET.barProblems(p)], [[], [], 0, [], []]);
t('Villás sín 3F, fázisok: a kézzel állított, a jel nélküli régi és a kiállás nélküli kézi kismegszakító fázisa marad; a kézi vezeték is; 3P+N sín, háromfázisú kör és kiegyenlítés a körök sorrendjével', () => {
  const rules = ASKED(10), cab = { rows: 5, modules: 12 };
  { const { p, D } = fitted('3F', 6, cab); assert(ET.setPhase(p, D[2].id, 'L3').ok); assert(ET.setPhase(p, D[3].id, 'L3').ok); accept(p, rules); assert.strictEqual(row(p), 'L1 L2 L3 L3 L1 L2'); assert.deepStrictEqual([onBars(p), feeders(p), ourBars(p).map(b => b.kind)], [[1, 2, 3, 5, 6], ['L1 > 1', 'L2 > 2', 'L3 > 3', 'L3 > 4'], ['3P+N']]); boundOk(p, phasesOf(p)); }
  { const { p, D } = fitted('3F', 6, cab); const d = ET.find(p, D[1].id).dev, e = ET.find(p, D[3].id).dev; delete d.circuit.phaseBy; d.circuit.phase = 'L1'; p.home.fittings = p.home.fittings.filter(f => f.circuit !== e.id); e.circuit.phase = 'L1'; const o = ET.normalize(copy(p), S); accept(o, rules); assert.strictEqual(row(o), 'L1 L1 L3 L1 L2 L3'); assert.deepStrictEqual(feeders(o), ['L1 > 1', 'L1 > 2', 'L2 > 5', 'L3 > 3']); boundOk(o, phasesOf(o)); }
  { // kézi vezeték: a kör fázisa és a vezeték marad
    const { p } = fitted('3F', 6, cab); accept(p, rules, { wire: false }); const f = ET.rcds(p)[0], d = ET.circuits(p)[2].dev; assert(ET.connect(p, { dev: f.id, pt: 'bL2' }, { dev: d.id, pt: 'bL' }).ok); const hand = copy(p.wires[0]); accept(p, rules); assert(p.wires.some(w => JSON.stringify(w) === JSON.stringify(hand))); assert.strictEqual(row(p), 'L3 L1 L2 L3 L1 L2'); boundOk(p, phasesOf(p)); }
  { // 1 kör: az FI első köre L1; sín nem kell alá
    const { p, D } = fitted('3F', 2, cab); assert(ET.setPhase(p, D[1].id, 'L2').ok); ET.find(p, D[1].id).dev.circuit.rcd = 'none'; accept(p, rules); assert.strictEqual(row(p), 'L1 L2'); assert.deepStrictEqual(ourBars(p).map(b => [b.kind, forks(p, b)]), []); assert.deepStrictEqual(feeders(p), ['L1 > 1']); boundOkFree(p); }
  { // a program régi sínje az FI alá is beért: az elosztó újabb elkészítése átállítja, az L1 az első körhöz kerül; a felhasználó ugyanilyen sínjéhez nem nyúl
    const { p } = fitted('3F', 6, cab); accept(p, rules, { wire: false }); ET.circuits(p).forEach((c, i) => { c.dev.circuit.phase = PHS[(i + 1) % 3]; }); const f = ET.rcds(p)[0], at = ET.find(p, f.id), add = ET.addBar(p, { kind: '3P', row: at.r, side: 'bottom', pos: f.pos, len: 10, first: 0, off: [3], by: 'terv' }); assert(add.ok, add.error); const own = copy(p); delete own.bars[0].by;
    accept(p, rules); assert.strictEqual(row(p), 'L1 L2 L3 L1 L2 L3'); assert.deepStrictEqual([ourBars(p).map(b => [b.pos, forks(p, b)]), feeders(p)], [[[f.pos + 4, 'L1 L2 L3 L1 L2 L3']], ['L1 > 1', 'L2 > 2', 'L3 > 3']]); boundOk(p, phasesOf(p));
    const bars = copy(own.bars); accept(own, rules); assert.deepStrictEqual([own.bars, row(own), feeders(own)], [bars, 'L2 L3 L1 L2 L3 L1', []]); }
  { // háromfázisú kör: az első helyre kerül, ott egybeesik a mintával
    const { p } = fitted('3F', 5, { rows: 5, modules: 14 }, (d, i) => { if (!i) { d.params.poles = '3P'; d.circuit.phase = '3F'; } }); accept(p, rules); assert.strictEqual(row(p), '3F L1 L2 L3 L1'); assert.deepStrictEqual([onBars(p).length, feeders(p)], [5, ['L1 > 1', 'L2 > 1', 'L3 > 1']]); boundOk(p, phasesOf(p)); }
  { // két nagy fogyasztó, a sorrend szerint mindkettő L1-re kerülne: az egyik helyet cserél
    const { p } = fitted('3F', 6, cab, (d, i) => { if (i === 0 || i === 3) Object.assign(d.circuit, { ctype: 'bojler', power: 3 }); }); accept(p, rules); const big = ET.circuits(p).filter(c => c.dev.circuit.ctype === 'bojler').map(c => c.dev.circuit.phase); assert.strictEqual(new Set(big).size, 2); assert.strictEqual(row(p), 'L1 L2 L3 L1 L2 L3'); assert.strictEqual(onBars(p).length, 6); boundOk(p, phasesOf(p)); }
});

t('Villás sín 3F, frissítés: a bekötött körök fázisa nem változik, az új köré a sínhez igazodik; a kézi vezeték és sín marad', () => {
  const { p } = fitted('3F', 5, { rows: 5, modules: 12 }), rules = ASKED(10), set = { ...S, rules }; accept(p, rules); const was = phasesOf(p); assert.strictEqual(row(p), 'L1 L2 L3 L1 L2'); const room = p.home.rooms.find(r => r.id === 'b'); addFit(p, 'kiallas1', room); const D = ET.boardDiff(p, set); assert.strictEqual(D.fresh.length, 1);
  const back = copy(p), r = ET.applyBoardDiff(p, set, { answers: ET.boardAnswers(rules) }); assert.deepStrictEqual([r.ok, r.wires.lacks], [true, []]); Object.entries(was).forEach(([id, ph]) => assert.strictEqual(ET.find(p, id).dev.circuit.phase, ph)); assert.strictEqual(row(p), 'L1 L2 L3 L1 L2 L3'); assert.deepStrictEqual([onBars(p).length, feeders(p), ourBars(p).length], [6, ['L1 > 1', 'L2 > 2', 'L3 > 3'], 1]); assert.deepStrictEqual(r.loads, ET.phaseLoads(p)); boundOk(p, phasesOf(p));
  const h = copy(back); ET.unbar(h, ET.circuits(h)[4].dev.id); const f = ET.rcds(h)[0].id, d = ET.circuits(h)[4].dev.id; assert(ET.connect(h, { dev: f, pt: 'bL2' }, { dev: d, pt: 'bL' }).ok); const hand = copy(h.wires.filter(w => !w.by)); assert.strictEqual(hand.length, 1); assert(ET.applyBoardDiff(h, set, { answers: ET.boardAnswers(rules) }).ok); assert.deepStrictEqual(h.wires.filter(w => !w.by), hand); assert.deepStrictEqual(row(h).split(' ').slice(0, 5), Object.values(was)); ET.wireBoard(h, { cs: { main: 10, spd: 16, mcb: 4 } }); /* a kézi vezeték miatt már csak egy kört tápláló vezeték a kismegszakítóé */ boundOk(h, phasesOf(h));
});

t('Villás sín 3F, véletlen szekrények a program adta fázisokkal: nincs zárlat, a kézi fázis marad, a nullák külön; soronként és FI-nként legfeljebb 3 vezeték a mintára illő köröknek', () => {
  let seed = 11; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 25; i++) {
    const n = 4 + rnd(16), { p, D } = fitted('3F', n, { rows: 7, modules: [10, 12, 18, 24][rnd(4)] }, d => { d.circuit.power = 1 + rnd(4); if (!rnd(9)) { d.params.poles = '3P'; d.circuit.phase = '3F'; } else if (!rnd(9)) d.params.poles = '1P+N'; }), own = {}; D.forEach(d => { const x = ET.find(p, d.id).dev; if (!ET.is3P(x) && !rnd(6)) { const ph = PHS[rnd(3)]; assert(ET.setPhase(p, d.id, ph).ok); own[d.id] = ph; } });
    const msg = 'véletlen ' + i, r = accept(p, ASKED(3 + rnd(8))); assert.deepStrictEqual([r.ok, r.wires.lacks], [true, []], msg); Object.entries(own).forEach(([id, ph]) => assert.strictEqual(ET.find(p, id).dev.circuit.phase, ph, msg)); boundOk(p, phasesOf(p), msg);
    if (!Object.keys(own).length && !ET.circuits(p).some(c => ET.is3P(c.dev))) ET.rcds(p).forEach(f => p.rows.forEach((l, k) => { const c = ET.circuitsUnder(p, f).filter(x => x.r === k), fed = feeders(p).filter(x => c.some(y => y.no === Number(x.split(' > ')[1]))); assert(fed.length <= 3, msg); }));
    // frissítés: két új és két törölt kiállás; ami már be volt kötve, annak a fázisa marad, akkor is, ha a sorban helyet kellett csinálni
    const was = phasesOf(p), set = { ...S, rules: ASKED(3 + rnd(8)) }, gone = p.home.fittings.filter(f => f.circuit).slice(1 + rnd(2), 3); p.home.fittings = p.home.fittings.filter(f => !gone.includes(f)); p.home.fittings.push({ ...AF('u1', 'fozolap3', 'b', 'b1', 3000, 300) }, { ...AF('u2', 'kiallas1', 'b', 'b1', 4000, 300) }); const u = ET.applyBoardDiff(p, set, { answers: ET.boardAnswers(set.rules) }); assert(u.ok, msg);
    ET.circuits(p).forEach(c => { if (was[c.dev.id]) assert.strictEqual(c.dev.circuit.phase, was[c.dev.id], msg); }); assert.deepStrictEqual(u.wires.lacks, [], msg); const full = ET.wireBoard(p, { cs: { main: 10, spd: 16, mcb: 4 } }); assert.deepStrictEqual([full.n, full.bars, full.lacks], [0, 0, []], msg + ', a frissítés teljes; legfeljebb egy megmaradt sínbetáp keresztmetszete lett kisebb'); boundOk(p, phasesOf(p), msg + ', frissítve');
  }
});

t('Elosztó átnézése: ha nem fér el, azt jelzi; a kis elosztó körei nincsenek a számokban', () => {
  const q = ringed(Array(14).fill('dugalj'), { rows: 8, modules: 2 }), v = ET.boardReview(q, ET.fiPlan(q, RULES(6)), S, { In: 40, sort: true }); assert.deepStrictEqual([v.ok, v.grew, v.cabinet], [false, false, v.was]);
  const p = FULL(), f = ET.fittings(p.home).find(x => x.kind === 'bojler') || p.home.fittings[p.home.fittings.push({ ...ET.fittings(p.home).find(x => x.kind === 'dugalj'), id: 'boj', kind: 'bojler', count: undefined, height: 1500 }) - 1]; assert(ET.setNight(p, f.id, true, S).ok);
  const a = ET.autoHome(p, FULLOPT, S).plan, w = ET.boardReview(a, ET.fiPlan(a, RULES(6)), S, { In: 40, sort: true }); assert.strictEqual(w.night, 1); assert.strictEqual(w.rings, ET.circuits(a).length); assert.strictEqual(w.rings + 1, ET.homeRings(a).length); assert.strictEqual(w.fi.old + w.fi.fresh, ET.fiPlan(a, RULES(6)).groups.length); assert.strictEqual(w.spd, 'van');
  a.home.pipes = a.home.pipes.filter(c => c.a !== f.id && c.b !== f.id); const l = ET.homeLacks(a).list.find(x => x.id === f.id); assert.deepStrictEqual([l.off, l.far, l.night], [false, true, true]);
});

t('Elosztó átnézése, hiányok: a kör nélküli és az el nem ért kiállás névvel és szobával; elosztó nélkül az elosztó hiányzik, nem a csövek', () => {
  const p = ET.autoHome(FULL(), FULLOPT, S).plan, label = id => ET.roomLabel(p.home.rooms, p.home.rooms.find(r => r.id === ET.fittingById(p.home, id).room)), leaf = p.home.fittings.filter(f => f.kind === 'dugalj' && p.home.pipes.filter(c => c.a === f.id || c.b === f.id).length === 1), [a, b] = leaf;
  a.circuit = null; b.name = 'hűtő'; p.home.pipes = p.home.pipes.filter(c => c.a !== b.id && c.b !== b.id); const l = ET.homeLacks(p); assert.strictEqual(l.board, true);
  assert.deepStrictEqual(l.list.map(x => [x.id, x.room, x.name, x.where, x.off, x.far]).sort(), [[a.id, a.room, ET.fittingName(a), label(a.id), true, false], [b.id, b.room, ET.fittingName(b) + ' „hűtő”', label(b.id), false, true]].sort());
  assert(ET.boardReview(p, ET.fiPlan(p, RULES(6)), S, { In: 40, sort: true }).ok, 'a hiány nem tiltja az elfogadást');
  p.home.fittings = p.home.fittings.filter(f => f.kind !== 'eloszto'); const m = ET.homeLacks(p); assert.strictEqual(m.board, false); assert.deepStrictEqual(m.list.map(x => [x.id, x.off, x.far]), [[a.id, true, false]]); assert.deepStrictEqual(ET.homeLacks(bareP(undefined)), { board: false, list: [] });
});

t('Vezetékek az összes csőbe: csak az üresekbe, a kézzel megadott marad', () => {
  const p = plan(RUN()), c = ET.circuits(p).find(x => x.dev.circuit.cs === 2.5).dev; ET.assignCircuit(p, ['d1', 'd2'], c.id); p.home.pipes[0].wires = [{ n: 7, cs: 1.5 }];
  let st = ET.homeSteps(p); assert.deepStrictEqual(st.map(x => x.id), ['kiallas', 'cso', 'vezetek', 'szekreny']); assert.deepStrictEqual([st[0].done, st[1].done, st[2].done, st[2].bare], [true, true, false, ['p2']]);
  assert.deepStrictEqual(ET.offerAll(p), { n: 1, live: 0, over: 0 }); assert.deepStrictEqual(p.home.pipes[0].wires, [{ n: 7, cs: 1.5 }]); assert.deepStrictEqual(p.home.pipes[1].wires.map(w => [w.n, w.cs]), [[3, 2.5]]); assert.strictEqual(ET.homeSteps(p)[2].done, true); assert.strictEqual(ET.offerAll(p).n, 0);
});

t('FI-javaslat: megadott határ nélkül nem oszt be; egyenletesen; külön típusok; EV külön, B típussal; átírható', () => {
  const p = ringed(['dugalj', 'dugalj', 'dugalj', 'vilagitas', 'vilagitas', 'furdo', 'bojler']), was = copy(p); let P = ET.fiPlan(p, S.rules); assert.strictEqual(P.known, false); assert.strictEqual(P.groups.length, 0); assert.strictEqual(P.change, false);
  assert.deepStrictEqual(fiSets(ET.fiPlan(p, RULES(6))), ['K1+K2+K3+K4', 'K5+K6+K7']); assert.deepStrictEqual(fiSets(ET.fiPlan(p, RULES(7))), ['K1+K2+K3+K4+K5+K6+K7']); assert.deepStrictEqual(fiSets(ET.fiPlan(p, RULES(6, ['furdo', 'bojler']))), ['K1+K2+K3+K4+K5', 'K6', 'K7']); assert.deepStrictEqual(p, was);
  const id = i => ET.circuits(p)[i].dev.id; P = ET.fiPlan(p, RULES(3), { [id(0)]: '-', [id(6)]: 'n1' }); assert.deepStrictEqual(ringNames(P.none), ['K1']); assert.deepStrictEqual(fiSets(P), ['K2+K3+K4+K7', 'K5+K6']); assert.deepStrictEqual(P.groups.map(g => g.over), [true, false]);
  P = ET.fiPlan(ringed(['dugalj', 'ev']), RULES(6)); assert.deepStrictEqual(fiSets(P), ['K1', 'K2']); assert.deepStrictEqual(P.groups.map(g => g.b), [false, true]);
});

t('Szekrény összeállítása: FI, mögötte a körei; vezetéket nem köt; újra megnyitva nincs teendő; az új kör a meglévő FI alá kerül', () => {
  const p = ringed(['dugalj', 'dugalj', 'vilagitas', 'furdo']), sw = ET.newDevice('fokapcsolo', S, '1F'); ET.addDevice(p, sw, null); let P = ET.fiPlan(p, RULES(3, ['furdo'])), r = ET.buildCabinet(p, P, S, { In: 40, sort: true }); assert.deepStrictEqual([r.ok, r.n, r.grew], [true, 2, null]);
  assert.deepStrictEqual(ET.allDevices(p).map(d => d.circuit ? d.circuit.name : d.type), ['fokapcsolo', 'fi', 'K1', 'K2', 'K3', 'fi', 'K4']); assert.strictEqual(p.wires.length, 0); assert(ET.allDevices(p).every(d => !d.feed)); assert(ET.homeSteps(p)[3].done);
  let end = 0; p.rows[0].forEach((d, i) => { assert(ET.places(p, 0)[i] >= end); end = ET.places(p, 0)[i] + ET.modulesOf(d); }); assert.deepStrictEqual(ET.normalize(copy(p), S).rows, p.rows, 'mentve megmarad');
  P = ET.fiPlan(p, RULES(3, ['furdo'])); assert.strictEqual(P.change, false); assert.deepStrictEqual(fiSets(P), ['K1+K2+K3', 'K4']);
  const d = ET.newDevice('mcb', S, '1F'); d.circuit.name = 'K5'; ET.addDevice(p, d, null); assert.deepStrictEqual(fiSets(ET.fiPlan(p, RULES(4, ['furdo']))), ['K1+K2+K3+K5', 'K4']); assert.deepStrictEqual(fiSets(ET.fiPlan(p, RULES(3, ['furdo']))), ['K1+K2+K3', 'K4', 'K5']); assert.strictEqual(ET.homeSteps(p)[3].open, 1);
  ET.removeDevice(p, ET.rcds(p)[1].id); assert.strictEqual(ET.homeSteps(p)[3].open, 2, 'a törölt FI köre újra eldöntendő');
  // 3 fázis: 4P
  const q = ringed(['dugalj']); q.meta.supply = '3F'; ET.buildCabinet(q, ET.fiPlan(q, RULES(6)), S, { In: 63, sort: true }); assert.deepStrictEqual([ET.rcds(q)[0].params.poles, ET.rcds(q)[0].params.In], ['4P', 63]);
});

t('Szekrény összeállítása: bekötött szekrényben semmi nem mozdul és a vezeték marad; ha nem fér el, a sorozat nagyobb doboza jön, különben több sor', () => {
  const p = plan(PLAN_HOME()), wires = copy(p.wires), a = ET.circuits(p)[0].dev; ET.setFeed(p, a.id, 'main'); assert(p.wires.length); const pos = copy(p.rows.map(r => r.map(d => [d.id, d.pos]))), w = copy(p.wires), P = ET.fiPlan(p, RULES(4)); assert.strictEqual(P.free, false);
  const r = ET.buildCabinet(p, P, S, { In: 40, sort: true }); assert(r.ok); assert.deepStrictEqual(p.wires, w); const now = {}; p.rows.forEach((row, i) => row.forEach(d => { now[d.id] = [i, d.pos]; })); pos.forEach((row, i) => row.forEach(([id]) => assert.strictEqual(now[id][0], i, 'ugyanabban a sorban')));
  let q = ringed(Array(12).fill('dugalj'), { rows: 1, modules: 12, enclosure: '135201', mount: 'Falon kívüli', ip: 'IP40' }); let s = ET.buildCabinet(q, ET.fiPlan(q, RULES(6)), S, { In: 40, sort: true }); assert(s.ok); assert.strictEqual(q.cabinet.enclosure, '137206', '16 modul: az egysoros, 18 modulos a következő'); assert(/1 × 18/.test(s.grew)); assert(ET.rowUsed(q.rows[0]) === 16);
  q = ringed(Array(12).fill('dugalj'), { rows: 1, modules: 12 }); s = ET.buildCabinet(q, ET.fiPlan(q, RULES(6)), S, { In: 40, sort: true }); assert.deepStrictEqual([q.cabinet.rows, q.cabinet.enclosure], [2, null]);
  q = ringed([], { rows: 8, modules: 8 }); const was = copy(q); assert.strictEqual(ET.withRoom(q, () => false).ok, false); assert.deepStrictEqual(q, was);
});

t('Automatikus csövezés, közös gerinc: egy cső az elosztótól az első dobozig, onnan a többi szoba; minden kör eléri az elosztót', () => {
  const r = auto(FLAT(), { shared: true, spine: 32, link: 25, branch: 16 }); sound(r, { shared: true }); const from = id => r.home.pipes.find(c => c.id === id); assert.strictEqual(r.spines.filter(id => from(id).a === 'e').length, 1); assert.strictEqual(r.links.length, 3); assert.deepStrictEqual([from(r.spines[0]).size, ...r.links.map(id => from(id).size)], [32, 25, 25, 25]);
  r.links.forEach(id => assert(ET.fittingById(r.home, from(id).a).kind === 'doboz' && ET.fittingById(r.home, from(id).b).kind === 'doboz')); const R = ET.homeCircuits(plan(r.home)); r.home.fittings.forEach(f => assert(R.fits[f.id].reach)); assert.strictEqual(auto(FLAT()).links.length, 0);
});

// ---- Az egész lakás egyszerre (ET.autoHome) ----
const BARE = () => { const h = FLAT(); h.fittings.forEach(f => { f.circuit = null; }); return h; }, whole = (home, o = {}, edit) => { const p = plan(home); p.rows = [[], []]; p.wires = []; p.bars = []; p.busbars = []; p.cabinet.rows = 2; p.cabinet.enclosure = null; if (edit) edit(p); const was = copy(p), a = ET.autoHome(p, { rooms: null, spine: null, link: null, branch: null, lamp: 'fodem', wires: true, ...o }, S); assert.deepStrictEqual(p, was, 'a tervhez nem nyúl'); return { p, a, q: a.plan }; };
t('Egész lakás egyszerre: körök, dobozok, csövek, vezetékek és a legkisebb jó csőméret; szobánként legfeljebb egy világítási és egy dugaljkör', () => {
  for (const o of [{}, { shared: true }, { shared: true, chain: true }, { each: true }]) {
    const { a, q } = whole(BARE(), o), cs = ET.circuits(q), room = c => id => ET.fittingById(q.home, id).room; assert(a.any && a.rings > 1 && a.res.boxes.length); assert.strictEqual(cs.length, a.rings); assert.deepStrictEqual(ET.homeSteps(q).map(s => s.done), [true, true, true, false]);
    q.home.pipes.forEach(c => { assert(c.wires, 'van vezeték'); assert.strictEqual(c.size, ET.pipeFill(null, c.wires).to, 'a legkisebb jó méret'); if (o.shared) assert(c.size <= ET.ROUTE.maxSpine, 'közös gerinc: ' + c.size); });
    const seen = {}; cs.forEach(c => { const r = new Set(ET.homeCircuits(q).list.find(x => x.id === c.dev.id).fits.map(id => ET.fittingById(q.home, id)).filter(f => /^(dugalj|lampa|kapcsolo)$/.test(f.kind)).map(f => f.room + (f.kind === 'dugalj' ? ' dugalj' : ' világítás'))); r.forEach(k => { assert(!seen[k], k); seen[k] = 1; }); });
    assert.deepStrictEqual(ET.normalize(copy(q), S).home, q.home); assert.strictEqual(ET.autoHome(q, { rooms: null, spine: null, branch: null, lamp: 'fodem', wires: true, ...o }, S).any, false, 'másodszorra nincs mit tenni');
  }
});
t('Egész lakás egyszerre: a kézzel rajzolt cső, a megadott kör és méret marad; kikapcsolt vezetékkel csak csövez; a háromfázisú és a névtelen kiállásra szól', () => {
  const first = whole(BARE(), { wires: false }); assert.strictEqual(first.a.rings, 0); assert(first.q.home.pipes.length && first.q.home.pipes.every(c => !c.wires && !c.size)); assert.deepStrictEqual(first.q.rows, first.p.rows);
  const h = copy(first.q.home); h.pipes[0].size = 40; const { q } = whole(h); assert.strictEqual(q.home.pipes[0].size, 40); q.home.pipes.forEach((c, i) => assert.deepStrictEqual(c.runs, h.pipes[i].runs)); assert.strictEqual(q.home.pipes.length, h.pipes.length);
  const some = whole(BARE(), { rooms: ['nap'] }); assert(some.q.home.fittings.every(f => !f.circuit || f.room === 'nap'));
  const k = BARE(); k.fittings.push({ id: 'k3', kind: 'kiallas3', room: 'nap', name: '', circuit: null, on: 'fal', wall: 'nap2', at: 3500, height: 600 }); const say = (home, s) => whole(home, {}, p => { p.meta.supply = s; }).a.res.notes.map(x => x.text).join('|'); assert(/nincs neve/.test(say(k, '3F'))); assert(!/Háromfázisú/.test(say(k, '3F'))); assert(/Háromfázisú/.test(say(k, '1F')));
  const many = () => Number((/(\d+) kiállásnak nincs neve/.exec(say(k, '3F')) || [0, 0])[1]), was = many(); k.fittings[k.fittings.length - 1].name = 'Tűzhely'; assert.strictEqual(many(), was - 1);
});
t('A kapcsoló és a lámpa csövében az erek száma a fajtájából jön', () => {
  const { q } = whole(BARE()), R = ET.homeCircuits(q); let n = 0; q.home.pipes.forEach(c => { const f = [c.a, c.b].map(id => ET.fittingById(q.home, id)).find(f => f.kind === 'kapcsolo' || f.kind === 'lampa'); if (!f) return; n++; const w = ET.endCores(q, c, R); if (f.id === 'l3') { assert.strictEqual(w, null, 'kapcsoló nélküli lámpánál nem tudja'); return; } assert(w && w.length); assert.strictEqual(c.wires.reduce((s, x) => s + x.n, 0), w.length); }); assert(n > 1);
});

// ---- Párosítás és csillagpontos csövezés (js/home-pair.js, js/home-star.js) ----
const VIAS = [{ via: 'fal' }, { via: 'aljzat', way: 'derek' }, { via: 'aljzat', way: 'egyenes' }, { via: 'fodem' }, { via: 'aljzat', light: 'fodem', way: 'derek' }, { via: 'aljzat', light: 'fal', way: 'derek' }, { via: 'fal', light: 'fodem' }];
t('Kapcsoló és lámpa párja: betű, egyértelműnél magától, különben megkérdezi; fajtaváltáskor és hibás adatnál eltűnik', () => {
  assert.deepStrictEqual([1, 2, 26, 27, 53].map(ET.pairLetter), ['A', 'B', 'Z', 'AA', 'BA']); const h = FLAT(); let r = ET.autoPair(h, null); assert.deepStrictEqual([r.n, r.open], [6, []]); assert.deepStrictEqual(ET.pairs(h).map(q => [q.letter, q.switches.map(f => f.id), q.lamps.map(f => f.id)]), [['A', ['k0'], ['l0']], ['B', ['k1'], ['l1']], ['C', ['k2'], ['l2']]]); assert.strictEqual(ET.autoPair(h, null).n, 0);
  const add = (...l) => { const x = FLAT(); x.fittings.push(...l); return x; }, two = add(AF('kx', 'kapcsolo', 'nap', 'nap1', 4000, 1100)); r = ET.autoPair(two, ['nap']); assert.deepStrictEqual([r.n, r.open.map(g => g.room)], [0, ['nap']], 'két egypólusú: nem találgat'); assert.strictEqual(ET.setPair(two, ['k1', 'kx', 'l1', 'd1'], 3), 3, 'a dugalj nem párosítható'); assert.strictEqual(ET.nextPair(two), 1); assert.strictEqual(ET.setPair(two, ['kx'], null), 1); assert(!('pair' in ET.fittingById(two, 'kx')));
  const turn = add(AF('v2', 'valto', 'ha', 'ha2', 2000, 1100)); ET.fittingById(turn, 'k2').kind = 'valto'; assert.strictEqual(ET.autoPair(turn, ['ha']).n, 3); const more = copy(turn); more.fittings.push(AL('lx', 'ha', 1000, 1000)); assert.deepStrictEqual([ET.autoPair(more, null).open, ET.fittingById(more, 'lx').pair], [[], 1], 'a szoba egyetlen párjához kerül');
  const twin = copy(turn), room = ET.copyRoom(twin.rooms[2]); twin.rooms.push(room); ET.copyFittings(twin, twin.rooms[2], room); assert.deepStrictEqual(ET.pairs(twin).map(q => [q.letter, q.switches.length, q.lamps.length]), [['A', 2, 1], ['B', 2, 1]], 'a másolt szoba új betűt kap');
  const bad = copy(turn); ET.fittingById(bad, 'l2').pair = 'x'; ET.fittingById(bad, 'd1').pair = 2; const n = ET.normalize(plan(bad), S).home; assert.deepStrictEqual(n.fittings.filter(f => f.pair).map(f => f.id).sort(), ['k2', 'v2']);
});
t('Csillagpontosan falban, aljzatban, födémben: minden bekötve, hibátlan és 90 fokos cső; körönként egy cső az elosztóból és legfeljebb egy doboz; mindig ugyanaz', () => {
  for (const o of VIAS) {
    const { a, q } = whole(BARE(), { star: true, ...o }), h = q.home, lay = ET.homeLayout(h.rooms, h.links), R = ET.homeCircuits(q), say = JSON.stringify(o); assert.deepStrictEqual(errs(a.res), [], say); assert.deepStrictEqual(R.far, [], say);
    h.pipes.forEach(c => { assert.deepStrictEqual(ET.pipeIssues(h, c, lay).filter(e => e.level === 'error'), [], say + JSON.stringify(c)); assert(o.way === 'egyenes' || !ET.pipeSkew(h, c, lay), say + JSON.stringify(c)); assert(c.wires && c.size); if (o.via !== 'aljzat') assert(c.runs.every(r => r.on !== 'aljzat')); });
    R.list.forEach(c => { const mine = h.pipes.filter(x => x.a === 'e' && (R.pipes[x.id] || []).includes(c.id)); assert.strictEqual(mine.length, 1, say + c.name); assert(new Set(h.pipes.filter(x => (R.pipes[x.id] || []).includes(c.id)).flatMap(x => [x.a, x.b]).filter(id => ET.fittingById(h, id).kind === 'doboz')).size <= 1); }); if (o.via !== 'fal') assert.strictEqual(a.res.boxes.length, 0);
    assert.deepStrictEqual(ET.normalize(copy(q), S).home, h); assert.strictEqual(ET.autoHome(q, { rooms: null, wires: true, star: true, ...o }, S).any, false, 'másodszorra nincs mit tenni'); const again = whole(BARE(), { star: true, ...o }).q.home; assert.deepStrictEqual(again.pipes.map(c => c.runs.map(r => [r.on, r.pts.map(p => [p.wall, p.at, p.x, p.y, p.height])])), h.pipes.map(c => c.runs.map(r => [r.on, r.pts.map(p => [p.wall, p.at, p.x, p.y, p.height])])));
  }
  const cut = o => { const h = whole(BARE(), o).q.home, w = ET.pipeWork(h, null); return w.fal + w.men; }; assert(cut({ star: true, via: 'fal' }) < cut({}), 'kevesebb marás, mint dobozonként'); assert(ET.pipeWork(whole(BARE(), { star: true, via: 'aljzat' }).q.home, null).holes === 0, 'az aljzatban az ajtókon át');
});
t('Csillagpontosan: a már bekötötthöz nem nyúl, onnan folytatja; kihagyott szoba, hiányzó adat és különálló szoba nem akasztja meg', () => {
  for (const o of VIAS) {
    const some = whole(BARE(), { star: true, ...o, rooms: ['nap', 'elo'] }); assert(some.q.home.pipes.length); assert(some.q.home.fittings.every(f => !f.circuit || f.room === 'nap' || f.room === 'elo')); const h = copy(some.q.home); h.fittings.push(AF('dx', 'dugalj', 'nap', 'nap4', 2000, 300)); ET.fittingById(h, 'dx').circuit = ET.fittingById(h, 'd1').circuit;
    const p = copy(some.q); p.home = h; const r = ET.autoHome(p, { rooms: null, wires: true, star: true, ...o }, S), to = r.plan.home.pipes.filter(c => c.b === 'dx'); assert.deepStrictEqual(r.plan.home.pipes.slice(0, h.pipes.length).map(c => c.runs), h.pipes.map(c => c.runs)); assert.strictEqual(to.length, 1); assert(/^d[1-4]$/.test(to[0].a), 'a kör dugaljáról megy tovább: ' + to[0].a); assert.deepStrictEqual(ET.homeCircuits(r.plan).far, []);
    const gap = BARE(); gap.rooms[2].height = null; gap.rooms.push(AR('tav', 20000, 0, 3000, 3000)); gap.fittings.push(AF('dt', 'dugalj', 'tav', 'tav1', 1000, 300)); ET.fittingById(gap, 'd4').height = null; const g = whole(gap, { star: true, ...o }), say = errs(g.a.res).join('|'); assert(/HA: hiányzik a belmagasság/.test(say), say); assert(/TAV/.test(say), say); assert(/magasság/.test(say)); assert(g.q.home.pipes.length > 5); assert(!g.q.home.pipes.some(c => /^(dt|d4|d5)$/.test(c.b)));
    const none = BARE(); none.fittings.shift(); const m = whole(none, { star: true, ...o }).a.res; assert(/nincs elosztó/.test(errs(m).join())); assert.strictEqual(m.spines.length + m.branches.length + m.boxes.length, 0);
    const odd = BARE(); odd.fittings.push(AF('dw', 'dugalj', 'ha', 'ha1', 1700, 300), AF('dq', 'dugalj', 'ha', 'ha1', 1700, 2500)); const z = whole(odd, { star: true, ...o }), lay = ET.homeLayout(z.q.home.rooms); z.q.home.pipes.forEach(c => assert.deepStrictEqual(ET.pipeIssues(z.q.home, c, lay).filter(e => e.level === 'error'), [], 'ablak alatt és fölött: ' + JSON.stringify([o, c])));
  }
  const L = { ...AR('l', 0, 0, 1, 1), walls: [[6000, 'jobb'], [2000, 'jobb'], [3000, 'bal'], [3000, 'jobb'], [3000, 'jobb'], [5000, 'jobb']].map(([len, turn], i) => ({ id: 'l' + (i + 1), len, turn })) }, el = { rooms: [L], fittings: [AF('e', 'eloszto', 'l', 'l1', 5000, 1500), AF('ka', 'kapcsolo', 'l', 'l2', 1000, 1100), AL('la', 'l', 1500, 4000), AF('da', 'dugalj', 'l', 'l5', 1500, 300), AF('db', 'dugalj', 'l', 'l6', 2500, 300)] };
  for (const o of VIAS) { const { a, q } = whole(copy(el), { star: true, ...o }), lay = ET.homeLayout(q.home.rooms); assert.deepStrictEqual(errs(a.res), []); q.home.pipes.forEach(c => assert.deepStrictEqual(ET.pipeIssues(q.home, c, lay).filter(e => e.level === 'error'), [], JSON.stringify([o, c]))); assert.deepStrictEqual(ET.homeCircuits(q).far, []); }
});
t('Csillagpontosan a váltósor: váltó, kereszt, váltó, lámpa; az erek száma a párból; a hiányos párra szól', () => {
  const home = () => { const h = BARE(); ET.fittingById(h, 'k1').kind = 'valto'; h.fittings.push(AF('v2', 'valto', 'nap', 'nap4', 1000, 1100), AF('x1', 'kereszt', 'nap', 'nap2', 3500, 1100), AL('lb', 'nap', 1200, 2000)); ET.fittingById(h, 'k2').kind = 'csillar'; return h; };
  for (const o of VIAS) {
    const { a, q } = whole(home(), { star: true, ...o }), h = q.home, R = ET.homeCircuits(q), next = id => h.pipes.filter(c => c.a === id).map(c => c.b), cores = (x, y) => { const c = h.pipes.find(c => c.a === x && c.b === y), n = ET.wireCount(c.wires); assert.strictEqual(n, ET.endCores(q, c, R).length); return n; }; assert.deepStrictEqual(errs(a.res), []); if (a.res.boxes.length) continue;
    if ((o.light || o.via) !== 'fal') { // a födémben minden kapcsolóhoz egyetlen cső megy, a pár egyik lámpájától
      const hub = h.pipes.find(c => c.b === 'x1').a; assert(/^l[1b]$/.test(hub)); for (const k of ['k1', 'v2', 'x1']) { assert.deepStrictEqual(h.pipes.filter(c => c.a === k || c.b === k).map(c => c.a), [hub]); } assert.deepStrictEqual([cores('e', hub), cores(hub, 'k1'), cores(hub, 'x1'), cores(hub, 'v2'), cores(hub, hub === 'l1' ? 'lb' : 'l1')], [3, 3, 4, 3, 3]); assert.deepStrictEqual([cores('l2', 'k2'), cores('l0', 'k0')], [3, 2]); continue;
    }
    const first = h.pipes.find(c => c.a === 'e' && /^(k1|v2)$/.test(c.b)).b, last = first === 'k1' ? 'v2' : 'k1'; assert.deepStrictEqual([next(first), next('x1')], [['x1'], [last]]); assert.deepStrictEqual([cores('e', first), cores(first, 'x1'), cores('x1', last)], [3, 4, 4]); const l = next(last)[0]; assert.strictEqual(cores(last, l), 3); assert.strictEqual(cores('k2', 'l2'), 4, 'csillár: két kapcsolt ér'); assert.strictEqual(cores('k0', 'l0'), 3);
  }
  const one = BARE(); ET.fittingById(one, 'k1').kind = 'valto'; assert(whole(one, { star: true, via: 'fal' }).a.res.notes.some(e => /csak egy váltókapcsoló/.test(e.text))); const two = BARE(); two.fittings.push(AF('kx', 'kapcsolo', 'nap', 'nap1', 4000, 1100)); const w = whole(two, { star: true, via: 'fal' }).a.res; assert(w.notes.some(e => e.pair && /nem egyértelmű/.test(e.text))); assert(w.spines.length);
});

// ---- Nyomvonal-ajánlások (js/home-route.js) ----
t('Vegyesen csövezve: a lámpák a födémben, a dugaljak az aljzatban; fele fel, fele le; nincs faláttörés, doboz, ferde cső, és idegen lámpán nem megy át', () => {
  const L = require('./flat-irregular.js'), go = o => { const p = plan(L()); return ET.autoHome(p, { rooms: null, wires: true, star: true, ...o }, S); };
  for (const o of VIAS) {
    const a = go(o), h = a.plan.home, lay = ET.homeLayout(h.rooms, h.links), say = JSON.stringify(o), lamps = h.fittings.filter(f => f.on !== 'fal').map(f => ({ id: f.id, ...ET.fittingPlace(lay.rooms.find(i => i.room.id === f.room), f) })); assert.deepStrictEqual(errs(a.res), [], say);
    h.pipes.forEach(c => { if (o.way !== 'egyenes') assert(!ET.pipeSkew(h, c, lay), say + ET.pipeName(h, c)); ET.pipeShape(h, c, lay).legs.filter(g => g.on === 'fodem').forEach(g => lamps.forEach(l => { if (l.id === c.a || l.id === c.b) return; const on = (v, p, q) => v >= Math.min(p, q) && v <= Math.max(p, q); assert(!(on(l.x, g.from.x, g.to.x) && on(l.y, g.from.y, g.to.y)), say + ' lámpán át: ' + ET.pipeName(h, c)); })); });
  }
  const a = go({ via: 'aljzat', light: 'fodem', way: 'derek' }), h = a.plan.home, w = ET.pipeWork(h, null), from = h.pipes.filter(c => c.a === ET.boardOf(h).id), on = v => from.filter(c => c.runs.some(r => r.on === v)).length; assert.deepStrictEqual([w.holes, a.res.boxes.length, from.length, on('fodem'), on('aljzat')], [0, 0, 12, 6, 6]); assert(w.side <= 6, 'legfeljebb 6 cső egy helyen'); const all = ET.pipeWork(go({ via: 'fal' }).plan.home, null).fal; assert(w.fal < all, 'kevesebb falmarás, mint falban');
  assert(ET.pipeWork(h, h.pipes.filter(c => !ET.isSwitch(ET.fittingById(h, c.b))).map(c => c.id)).fal < all / 2, 'a kapcsolók csövén kívül csak függőleges marás'); h.fittings.filter(ET.isSwitch).forEach(f => assert.strictEqual(h.pipes.filter(c => c.a === f.id || c.b === f.id).length, 1, 'egy kapcsolóhoz egy cső'));
  const lay = ET.homeLayout(h.rooms, h.links); h.pipes.forEach(c => { const A = ET.fittingById(h, c.a), B = ET.fittingById(h, c.b); if (A.room === B.room) assert(c.runs.every(r => r.pts.every(p => p.room === A.room)), 'egy szobán belül nem megy ki: ' + ET.pipeName(h, c)); });
});
// Szilveszter három rajza, 2026-12-24: aljzatban a fal mentén, a sarkon át; a kapcsolótól a falban a lámpa vonaláig; a kapcsolóhoz egy cső megy, nem kettő
t('Értelmes nyomvonal: aljzatban a sarkon át, a lámpához a falban és onnan merőlegesen; a kapcsolónál egyetlen cső', () => {
  const go = (fits, o) => { const p = plan({ rooms: [AR('r', 0, 0, 5000, 4000)], fittings: [AF('e', 'eloszto', 'r', 'r1', 4000, 1500), ...fits] }); const a = ET.autoHome(p, { rooms: null, wires: true, star: true, via: 'aljzat', light: 'fodem', way: 'derek', ...o }, S), h = a.plan.home, lay = ET.homeLayout(h.rooms, h.links); assert.deepStrictEqual(errs(a.res), []); return { h, plan: a.plan, legs: c => ET.pipeShape(h, c, lay).legs.filter(g => g.from.x !== g.to.x || g.from.y !== g.to.y) }; };
  // két szomszédos falon: a jobb oldali és a szemközti fal; a cső mindig legfeljebb 30 cm-re van egy faltól
  const s = go([AF('d1', 'dugalj', 'r', 'r2', 2000, 300), AF('d2', 'dugalj', 'r', 'r3', 2000, 300)]), c = s.h.pipes.find(q => q.a === 'd1' && q.b === 'd2'); assert(c); s.legs(c).forEach(g => { const m = { x: (g.from.x + g.to.x) / 2, y: (g.from.y + g.to.y) / 2 }; assert(Math.min(m.x, 5000 - m.x, m.y, 4000 - m.y) <= 300, JSON.stringify(m)); });
  const l = go([AL('l1', 'r', 2500, 2000), AF('k1', 'kapcsolo', 'r', 'r2', 1000, 1100)]), mine = l.h.pipes.filter(q => q.a === 'k1' || q.b === 'k1'); assert.deepStrictEqual(mine.map(q => [q.a, q.b, ET.wireCount(q.wires)]), [['l1', 'k1', 2]]); assert.deepStrictEqual(l.h.pipes.map(q => [q.a, q.b]).sort(), [['e', 'l1'], ['l1', 'k1']]);
  assert.deepStrictEqual(l.legs(mine[0]).map(g => [g.on, Math.abs(g.from.x - g.to.x), Math.abs(g.from.y - g.to.y)]), [['fodem', 2500, 0], ['fal', 0, 1000]], 'merőlegesen a falig, onnan a falban a kapcsoló fölé'); assert.deepStrictEqual(ET.homeCircuits(l.plan).far, []);
});
// Szilveszter 11 fotója egy felújításról, 2026-12-24 (js/home-ring.js): falban a mennyezet alatt körbe, minden lemenő ág fölött kötődoboz, onnan egyenesen le
t('Felújítás: vízszintesen csak a mennyezet alatt, minden ág fölött kötődoboz, onnan egyenesen le; az elosztótól körönként egy cső, a szobában dobozról dobozra egy', () => {
  const go = (h, o) => { const p = plan(h), a = ET.autoHome(p, { rooms: null, wires: true, ring: true, star: true, boxes: 'ag', trunk: 'kor', ...o }, S), q = a.plan; return { a, q, h: q.home, R: ET.homeCircuits(q), lay: ET.homeLayout(q.home.rooms, q.home.links) }; }, F = (h, id) => ET.fittingById(h, id), walls = x => x.runs.map(r => [r.on, r.pts.map(p => [p.wall, p.at, p.x, p.y, p.height])]);
  const under = (h, f) => h.rooms.some(r => r.openings.some(o => o.wall === f.wall && f.at > o.left - 1 && f.at < o.left + o.width + 1)); // ablak alatt nem lehet egyenesen lemenni
  for (const home of [BARE, require('./flat-irregular.js')]) for (const o of [{}, { trunk: 'szoba' }, { boxes: 'kor' }]) {
    const { a, q, h, R, lay } = go(home(), o), say = JSON.stringify(o), board = ET.boardOf(h).id; assert.deepStrictEqual([errs(a.res), R.far, a.res.over], [[], [], []], say);
    h.pipes.forEach(c => { const s = ET.pipeShape(h, c, lay); assert.deepStrictEqual(s.issues.filter(e => e.level === 'error'), [], say); assert(!ET.pipeSkew(h, c, lay)); assert(c.wires && c.size); s.legs.forEach(g => { assert.notStrictEqual(g.on, 'aljzat', 'a padlóban nincs cső'); if (g.on === 'fal' && g.from.z === g.to.z) assert(g.from.z >= 2100 || [c.a, c.b].some(id => under(h, F(h, id))), say + ' vízszintes cső ' + g.from.z + ' magasan'); }); });
    assert.deepStrictEqual(go(home(), o).h.pipes.map(walls), h.pipes.map(walls), 'mindig ugyanaz'); assert.strictEqual(ET.autoHome(q, { rooms: null, wires: true, ring: true, star: true, boxes: 'ag', trunk: 'kor', ...o }, S).any, false, 'másodszorra nincs mit tenni'); assert.deepStrictEqual(ET.normalize(copy(q), S).home, h);
    if (o.boxes === 'kor') { R.list.forEach(c => assert(new Set(h.pipes.filter(x => (R.pipes[x.id] || []).includes(c.id)).flatMap(x => [x.a, x.b]).filter(id => F(h, id).kind === 'doboz')).size <= 1, 'körönként legfeljebb egy doboz')); continue; }
    const from = h.pipes.filter(c => c.a === board); if (o.trunk) assert(from.length < new Set(h.fittings.map(f => f.circuit).filter(Boolean)).size, 'szobánként egy cső'); else R.list.filter(c => h.fittings.some(f => f.circuit === c.id)).forEach(c => assert.strictEqual(from.filter(x => (R.pipes[x.id] || []).includes(c.id)).length, 1, 'körönként egy cső az elosztóból'));
    h.fittings.filter(f => f.kind !== 'doboz' && f.id !== board).forEach(f => { // minden szerelvény fölött doboz van, vagy a fölötte lévő szerelvényből jön a cső
      const up = h.pipes.filter(c => c.b === f.id), x = up[0] && F(h, up[0].a); assert.strictEqual(up.length, 1, f.id); if (f.on !== 'fal' || x.id === board || under(h, f)) return; if (x.kind !== 'doboz') { assert(x.wall === f.wall && Math.abs(x.at - f.at) < 150 && x.height > f.height, 'egy függőlegesben'); return; }
      ET.pipeShape(h, up[0], lay).legs.forEach(g => assert(g.from.z !== g.to.z || g.len <= 300, 'a doboztól egyenesen le: ' + ET.pipeName(h, up[0]) + ' ' + g.len));
    });
    const seen = new Set(); h.pipes.forEach(c => { const k = [c.a, c.b].sort().join(); if (c.a !== board) assert(!seen.has(k), 'két doboz közt egy cső'); seen.add(k); });
  }
  // kapcsoló, alatta ugyanazon a függőlegesen dugalj: a dugalj a kapcsolótól kap csövet
  const one = go({ rooms: [AR('r', 0, 0, 5000, 4000)], fittings: [AF('e', 'eloszto', 'r', 'r1', 4000, 1500), AF('k', 'kapcsolo', 'r', 'r2', 2000, 1100), AF('d', 'dugalj', 'r', 'r2', 2000, 300), AL('l', 'r', 2500, 2000)] }), box = one.h.fittings.find(f => f.kind === 'doboz'); assert(box); assert.deepStrictEqual([box.wall, box.at, box.height], ['r2', 2000, 2700 - ET.pipeBelow(one.h)]); assert.deepStrictEqual(one.h.pipes.filter(c => c.b === 'd').map(c => c.a), ['k']); assert.strictEqual(one.h.pipes.filter(c => c.b === 'k').length, 1);
  // a már bekötötthöz nem nyúl, a kihagyott szobába nem megy
  const some = go(BARE(), { rooms: ['nap', 'elo'] }), was = some.h.pipes.map(walls), p = copy(some.q); assert(was.length); assert(!some.h.fittings.some(f => f.kind === 'doboz' && !/^(nap|elo)$/.test(f.room))); p.home.fittings.push(AF('dx', 'dugalj', 'nap', 'nap4', 2000, 300)); const more = ET.autoHome(p, { rooms: null, wires: true, ring: true, star: true, boxes: 'ag', trunk: 'kor' }, S).plan; assert.deepStrictEqual(more.home.pipes.slice(0, was.length).map(walls), was); assert.strictEqual(more.home.pipes.filter(c => c.b === 'dx').length, 1); assert.deepStrictEqual(ET.homeCircuits(more).far, []);
  const none = BARE(); none.fittings.shift(); assert(/nincs elosztó/.test(errs(go(none).a.res).join())); const gap = BARE(); gap.rooms[2].height = null; const g = go(gap); assert(/HA: hiányzik a belmagasság/.test(errs(g.a.res).join())); assert(g.h.pipes.length > 5);
});
t('Felújításnál a dobozok közti csőben ennyi ér megy: a kapcsolt szál és a váltók két szála is, a dugaljkörrel együtt', () => {
  const home = kinds => ({ rooms: [AR('r', 0, 0, 5000, 4000)], fittings: [AF('e', 'eloszto', 'r', 'r1', 500, 1500), ...kinds.map(([kind, wall, at], i) => AF('k' + i, kind, 'r', wall, at, 1100)), AF('d', 'dugalj', 'r', 'r3', 2500, 300), AL('l', 'r', 4000, 2000)] }), go = h => { const q = ET.autoHome(plan(h), { rooms: null, wires: true, ring: true, star: true, boxes: 'ag', trunk: 'kor' }, S).plan, R = ET.homeCircuits(q); return q.home.pipes.map(c => ({ a: ET.fittingById(q.home, c.a), b: ET.fittingById(q.home, c.b), n: ET.wireCount(c.wires), roles: ET.pipeCores(q, c, R).list.map(x => x.role) })); };
  const to = (l, id) => l.find(x => x.b.id === id), mids = l => l.filter(x => x.a.kind === 'doboz' && x.b.kind === 'doboz'), num = (x, r) => x.roles.filter(v => v === r).length;
  const a = go(home([['kapcsolo', 'r1', 2500]])); assert.deepStrictEqual([to(a, 'k0').n, to(a, 'l').n, to(a, 'd').n], [2, 3, 3]); assert.deepStrictEqual([to(a, 'k0').roles, to(a, 'l').roles], [['L', 'K'], ['K', 'N', 'PE']]); assert(mids(a).length); mids(a).forEach(x => { assert.strictEqual(x.n, x.roles.length); assert(!x.roles.includes(null)); }); assert(mids(a).some(x => num(x, 'K') === 1), 'a kapcsolt szál a dobozok közt megy a lámpáig');
  const v = go(home([['valto', 'r1', 2500], ['valto', 'r4', 2000]])); assert.deepStrictEqual([to(v, 'k0').n, to(v, 'k1').n], [3, 3]); assert(mids(v).some(x => num(x, 'J') === 2), 'a két váltó közt két szál');
});
// Szilveszter alapterve, 2026-12-24: szobánként egy cső és egy kötődoboz; minden kapcsoló alá dugalj; ami a szobába kerül, egy vonalba igazodjon
t('Szobánként egy cső és egy kötődoboz, onnan minden ág; a kapcsoló alatti dugalj a kapcsolótól; másik szoba kapcsolója a lámpája dobozából', () => {
  const o = { rooms: null, wires: true, ring: true, star: true, boxes: 'szoba' }, go = (h, m) => { const a = ET.autoHome(plan(h), { ...o, ...m }, S), q = a.plan; return { a, q, h: q.home, R: ET.homeCircuits(q), lay: ET.homeLayout(q.home.rooms, q.home.links), F: id => ET.fittingById(q.home, id) }; }, kind = (g, id) => g.F(id).kind;
  for (const home of [BARE, require('./flat-irregular.js')]) for (const under of [false, true]) {
    const g = go(home(), { under }), { a, q, h, R, lay } = g, board = ET.boardOf(h).id; assert.deepStrictEqual([errs(a.res), R.far, a.res.over], [[], [], []]);
    h.pipes.forEach(c => { assert.deepStrictEqual(ET.pipeShape(h, c, lay).issues.filter(e => e.level === 'error'), []); assert(!ET.pipeSkew(h, c, lay)); assert(c.size && c.wires); assert(c.runs.every(r => r.on !== 'aljzat')); });
    h.rooms.forEach(r => { const into = h.pipes.filter(c => c.a === board && g.F(c.b).room === r.id), boxes = h.fittings.filter(f => f.kind === 'doboz' && f.room === r.id), n = h.fittings.filter(f => f.room === r.id && !/^(doboz|eloszto)$/.test(f.kind)).length; assert(boxes.length <= 1, r.id); if (n > 1) assert.strictEqual(boxes.length, 1, r.id); if (n) assert.strictEqual(into.length, 1, r.id + ': egy cső megy be'); });
    h.fittings.forEach(f => { if (f.id === board) return; const up = h.pipes.filter(c => c.b === f.id); assert.strictEqual(up.length, 1); const from = kind(g, up[0].a); assert(from === 'doboz' || from === 'eloszto' || f.kind === 'dugalj' && g.F(up[0].a).wall === f.wall, from + ' – ' + f.kind); });
    assert.strictEqual(ET.autoHome(q, { ...o, under }, S).any, false, 'másodszorra nincs mit tenni'); assert.deepStrictEqual(ET.normalize(copy(q), S).home, h);
    if (under) h.fittings.filter(ET.isSwitch).forEach(f => { const s = h.fittings.filter(x => x.kind === 'dugalj' && x.wall === f.wall && Math.abs(x.at - f.at) < 150); assert(ET.isBath(h.rooms.find(r => r.id === f.room)) ? true : s.length === 1, f.id); }); else assert.strictEqual(a.under.length, 0);
  }
  // a kapcsoló csövében a dugalj köre is megy: L, K és L, N, PE
  const one = { rooms: [AR('r', 0, 0, 5000, 4000), AR('b', 0, 4100, 5000, 3000)], fittings: [AF('e', 'eloszto', 'r', 'r1', 4000, 1500), AF('k', 'kapcsolo', 'r', 'r2', 2000, 1100), AL('l', 'r', 2500, 2000), AF('kb', 'kapcsolo', 'r', 'r3', 1500, 1100), AL('lb', 'b', 2500, 1500), AF('db', 'dugalj', 'b', 'b2', 1500, 300)] }; ET.setPair(one, ['k', 'l'], 1); ET.setPair(one, ['kb', 'lb'], 2);
  const g = go(one, { under: true }), up = id => g.h.pipes.find(c => c.b === id); assert.deepStrictEqual(errs(g.a.res), []); assert.strictEqual(g.a.under.length, 2); assert.strictEqual(g.F(up('kb').a).room, 'b', 'a szomszéd szoba lámpájának kapcsolója'); assert.strictEqual(g.F('kb').circuit, g.F('lb').circuit); assert.deepStrictEqual(ET.pipeCores(g.q, up('k'), g.R).list.map(x => x.role), ['L', 'K', 'L', 'N', 'PE']); assert.strictEqual(ET.wireCount(up('kb').wires), 2);
  // ami nem fér egy 32-es csőbe: a saját körű kiállás külön
  const big = { rooms: [AR('r', 0, 0, 5000, 4000)], fittings: [AF('e', 'eloszto', 'r', 'r1', 4500, 1500), AF('k', 'kapcsolo', 'r', 'r2', 1000, 1100), AL('l', 'r', 2500, 2000), ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(i => ({ ...AF('q' + i, 'kiallas1', 'r', 'r3', 350 * i, 600), name: 'Gép ' + i }))] }, b = go(big); assert.deepStrictEqual(errs(b.a.res), []); assert.strictEqual(b.h.pipes.filter(c => c.a === 'e').length, 13); assert(b.a.res.notes.some(e => /külön csövet kap/.test(e.text)));
});
// Szilveszter, 2026-12-24 23:59–00:07: a szomszéd szobába a kapcsoló alatti konnektornál megy át a cső, onnan fel a kapcsolóig, onnan a dobozig; külön áramkör, több vezeték, egy cső
t('Szobából szobába a kapcsoló alatti dugaljnál: saját körrel, egy csőben, a doboz a kapcsoló fölött; ha nem fér el vagy ajtó van az útban, az elosztótól; a dugaljak háromféleképp', () => {
  const o = { rooms: null, wires: true, ring: true, star: true, boxes: 'szoba', under: true, pass: true, chain: 'lanc', door: 300 }, DO = (id, wall, left) => ({ id, wall, type: 'ajto', left, width: 900, height: 2100 });
  const flat = kind => { const h = { thick: 100, rooms: [AR('n', 0, 0, 6000, 4000), AR('k', 6100, 0, 3000, 4000)], fittings: [AF('e', 'eloszto', 'n', 'n4', 2000, 1500), AF('sn', 'kapcsolo', 'n', 'n2', 1400, 1100), AL('ln', 'n', 3000, 2000), AF('d1', 'dugalj', 'n', 'n3', 2000, 300), AF('d2', 'dugalj', 'n', 'n3', 4000, 300), AF('sk', kind || 'kapcsolo', 'k', 'k4', 2650, 1100), AL('lk', 'k', 1500, 2000), AF('d3', 'dugalj', 'k', 'k2', 2000, 300)] }; h.rooms[0].openings.push(DO('o1', 'n2', 200)); h.rooms[1].openings.push(DO('o2', 'k4', 2900)); return h; };
  const go = (h, m) => { const p = plan(h), a = ET.autoHome(p, { ...o, ...m }, S), q = a.plan, R = ET.homeCircuits(q), F = id => ET.fittingById(q.home, id); return { a, q, h: q.home, R, F, into: id => q.home.pipes.filter(c => c.b === id) }; };
  const g = go(flat()), sn = g.F('sn'), sk = g.F('sk'), mate = f => ET.matesOf(g.h, f)[0], box = r => g.h.fittings.find(f => f.kind === 'doboz' && f.room === r), board = 'e'; assert.deepStrictEqual([errs(g.a.res), g.R.far, g.a.res.over], [[], [], []]);
  assert.deepStrictEqual(g.a.doors, ['sk']); assert.deepStrictEqual([sn.at, sk.at], [1400, 2600]); assert.deepStrictEqual(g.a.res.passes, [{ room: 'k', from: 'n' }]); ['n', 'k'].forEach(r => { const s = r === 'n' ? sn : sk, b = box(r); assert.deepStrictEqual([b.wall, b.at, b.height], [s.wall, s.at, 2400]); });
  assert.deepStrictEqual(g.h.pipes.filter(c => c.a === board).map(c => c.b), [box('n').id], 'az elosztótól egyetlen cső'); const un = mate(sn), uk = mate(sk); assert.deepStrictEqual([g.into(uk.id)[0].a, g.into('sk')[0].a, g.into(box('k').id)[0].a, g.into('sn')[0].a, g.into(un.id)[0].a], [un.id, uk.id, 'sk', box('n').id, 'sn']);
  const lay = ET.homeLayout(g.h.rooms, g.h.links), hole = ET.pipeShape(g.h, g.into(uk.id)[0], lay); assert.deepStrictEqual(hole.issues, []); hole.legs.forEach(l => assert(l.from.z === 300 && l.to.z === 300)); assert.strictEqual(ET.pipeWork(g.h, [g.into(uk.id)[0].id], lay).holes, 1);
  // saját kör: négy külön, a közös csőben mind a négy; a dobozig menő csőben a táp és a kapcsolt szál
  assert.notStrictEqual(sk.circuit, sn.circuit); assert.notStrictEqual(uk.circuit, un.circuit); const first = g.h.pipes.find(c => c.a === board); assert.strictEqual(g.R.pipes[first.id].length, 4); assert.strictEqual(ET.wireCount(first.wires), 12); assert.strictEqual(ET.wireCount(g.into(uk.id)[0].wires), 6); assert.strictEqual(ET.pipeFill(first.size, first.wires).state, 'elfer');
  const roles = c => ET.pipeCores(g.q, c, g.R).list.map(x => x.role); assert.deepStrictEqual(roles(g.into(box('k').id)[0]), ['L', 'N', 'PE', 'K', 'L', 'N', 'PE']); assert.deepStrictEqual(roles(g.into('sk')[0]), ['L', 'N', 'PE', 'L', 'N', 'PE']);
  const two = go(flat('csillar')); assert.strictEqual(ET.wireCount(two.into(two.h.fittings.find(f => f.kind === 'doboz' && f.room === 'k').id)[0].wires), 8);
  assert.deepStrictEqual([g.into('d2')[0].a, g.into('d1')[0].a], ['d1', box('n').id], 'a távolabbi dugalj a közelebbitől'); const apart = go(flat(), { chain: false }); assert.strictEqual(apart.F(apart.into('d2')[0].a).kind, 'doboz');
  // lent, a dugaljak magasságában nincs felfűzés; dobozzal: a sorban következő az előzőtől kap
  for (const chain of ['lanc', 'doboz', 'kulon']) { const v = go(flat(), { chain }), y = ET.homeLayout(v.h.rooms, v.h.links); assert.deepStrictEqual([errs(v.a.res), v.R.far, v.a.res.over], [[], [], []]); v.h.pipes.forEach(c => { const s = ET.pipeShape(v.h, c, y); assert.deepStrictEqual(s.issues.filter(e => e.level === 'error'), []); if (v.F(c.a).kind !== 'dugalj' || v.F(c.a).room === v.F(c.b).room) s.legs.forEach(l => assert(l.on !== 'fal' || l.from.z !== l.to.z || l.from.z >= 2100, chain + ': vízszintesen csak fent')); }); }
  // Szilveszter, 2026-12-28: a sor utolsó dugalja fölé nem kell doboz, az előzőből kap
  const dob = go(flat(), { chain: 'doboz' }), over = id => dob.F(dob.into(id)[0].a), on = (b, f) => assert.deepStrictEqual([b.kind, b.wall, b.at, b.height], ['doboz', f.wall, f.at, 2400]); on(over('d1'), dob.F('d1')); assert.strictEqual(over('d2').id, over('d1').id); on(over('d3'), dob.F('sk')); assert.strictEqual(dob.F(dob.into(over('d1').id)[0].a).at, 1400);
  assert.deepStrictEqual(go(flat(), { pass: false }).a.res.passes, []); const no = flat(); no.rooms[1].openings.push(DO('o3', 'k4', 1700)); no.fittings.find(f => f.id === 'sk').at = 1400; assert.deepStrictEqual(go(no, { door: 0 }).a.res.passes, [], 'ajtó van az útban');
  const small = go(flat(), { branch: 20 }); assert.deepStrictEqual(small.a.res.passes, [], 'a választott csőben nem férne el'); assert.strictEqual(small.h.pipes.filter(c => c.a === 'e').length, 2); assert.strictEqual(ET.autoHome(g.q, o, S).any, false); assert.deepStrictEqual(ET.normalize(copy(g.q), S).home, g.h);
});
// Szilveszter, 2026-12-25: „miért van 3-4 cső a semmire, mikor az egy csövön mehet az egész”; eltérő alaprajzokon is
t('Eltérő lakások: minden be van kötve, és az elosztótól nem fut két cső egymás mellett, ha a vezetékeik egy 32-esben kényelmesen elférnének', () => {
  for (const seed of [1, 2, 6, 10, 14, 21, 22]) {
    const a = ET.autoHome(plan(require('./home-random.js')(ET, seed)), { rooms: null, wires: true, ring: true, star: true, boxes: 'szoba', under: true, pass: true, join: true, chain: 'lanc', door: 300 }, S), h = a.plan.home, lay = ET.homeLayout(h.rooms, h.links), board = ET.boardOf(h).id;
    assert.deepStrictEqual([errs(a.res), ET.homeCircuits(a.plan).far, a.res.over], [[], [], []], 'lakás: ' + seed); h.pipes.forEach(c => { assert.deepStrictEqual(ET.pipeShape(h, c, lay).issues.filter(e => e.level === 'error'), []); assert(c.size <= 32); });
    h.fittings.forEach(f => assert(f.id === board || h.pipes.filter(c => c.b === f.id).length === 1, seed + ': ' + f.kind));
    const flat = c => ET.pipeShape(h, c, lay).legs.filter(l => l.on === 'fal' && l.from.z === l.to.z).map(l => { const m = l.from.x !== l.to.x ? 'x' : 'y'; return { k: m + l.from[m === 'x' ? 'y' : 'x'], lo: Math.min(l.from[m], l.to[m]), hi: Math.max(l.from[m], l.to[m]) }; }), main = h.pipes.filter(c => c.a === board);
    main.forEach((c, i) => main.slice(i + 1).forEach(d => {
      let side = 0; const sum = {}; flat(c).forEach(p => flat(d).forEach(q => { if (p.k === q.k) side += Math.max(0, Math.min(p.hi, q.hi) - Math.max(p.lo, q.lo)); })); c.wires.concat(d.wires).forEach(w => { sum[w.cs] = (sum[w.cs] || 0) + w.n; });
      assert(side < 1000 || ET.pipeFill(32, Object.keys(sum).map(cs => ({ n: sum[cs], cs: Number(cs) }))).state !== 'elfer', seed + ': ' + side + ' mm egymás mellett');
    }));
  }
});
// Szilveszter, 2026-12-27: „elmegy ugye az egy főgerinc, kötődoboz, le a dugajhoz. Megy tovább a gerinc, a következő kötődoboz, le”; választható: egy doboz, az elágazásnál is, vagy dugaljanként
t('Dobozok a szobában: egy; az elágazásnál is, addig egy cső; vagy minden dugalj fölött, köztük a gerinc', () => {
  const o = { rooms: null, wires: true, ring: true, star: true, boxes: 'szoba', under: true, pass: true, join: true, door: 300 }, go = (h, m) => { const a = ET.autoHome(plan(h), { ...o, ...m }, S), q = a.plan; assert.deepStrictEqual([errs(a.res), ET.homeCircuits(q).far, a.res.over], [[], [], []]); return { a, q, h: q.home, F: id => ET.fittingById(q.home, id), up: id => q.home.pipes.filter(c => c.b === id) }; };
  const one = () => { const h = { rooms: [AR('r', 0, 0, 6000, 4000)], fittings: [AF('e', 'eloszto', 'r', 'r4', 2000, 1500), AF('k', 'kapcsolo', 'r', 'r1', 500, 1100), AL('l', 'r', 5400, 2000), AF('d1', 'dugalj', 'r', 'r1', 2000, 300), AF('d2', 'dugalj', 'r', 'r1', 3500, 300), AF('d3', 'dugalj', 'r', 'r1', 5000, 300)] }; ET.setPair(h, ['k', 'l'], 1); return h; };
  const mind = go(one(), { fork: 'doboz', chain: 'doboz' }), boxes = ['d1', 'd2'].map(id => { assert.strictEqual(mind.up(id).length, 1); const b = mind.F(mind.up(id)[0].a), d = mind.F(id); assert.deepStrictEqual([b.kind, b.wall, b.at, b.height], ['doboz', d.wall, d.at, 2400]); return b.id; });
  assert.strictEqual(mind.up(boxes[1])[0].a, boxes[0], 'a gerinc doboztól dobozig megy'); assert.deepStrictEqual([mind.up('d3')[0].a, mind.up('l')[0].a], [boxes[1], boxes[1]], 'a sor utolsó dugalja és a lámpa az utolsó dobozból (Szilveszter, 2026-12-28)'); assert.strictEqual(mind.h.pipes.filter(c => c.a === 'e').length, 1);
  assert.deepStrictEqual(ET.pipeCores(mind.q, mind.up(boxes[1])[0], ET.homeCircuits(mind.q)).list.map(x => x.role).sort(), ['K', 'L', 'N', 'N', 'PE', 'PE'], 'a dugalj és a lámpa erei egy csőben');
  assert.strictEqual(go(one(), { fork: 'kulon', chain: 'lanc' }).h.fittings.filter(f => f.kind === 'doboz').length, 1);
  for (const seed of [1, 6, 10, 14]) {
    const home = () => require('./home-random.js')(ET, seed), len = g => g.h.pipes.reduce((s, c) => s + ET.pipeShape(g.h, c).known, 0), was = len(go(home(), { fork: 'kulon', chain: 'kulon' }));
    for (const chain of ['lanc', 'kulon', 'doboz']) { const g = go(home(), { fork: 'doboz', chain }), lay = ET.homeLayout(g.h.rooms, g.h.links); assert(len(g) < was, seed + ' ' + chain); g.h.pipes.forEach(c => { assert.deepStrictEqual(ET.pipeShape(g.h, c, lay).issues.filter(e => e.level === 'error'), []); assert(c.size <= 32); }); g.h.fittings.forEach(f => assert.strictEqual(g.up(f.id).length, f.kind === 'eloszto' ? 0 : 1)); assert.strictEqual(ET.autoHome(g.q, { ...o, fork: 'doboz', chain }, S).any, false); }
  }
});
// Szilveszter, 2026-12-28: „a kötődobozok mindig direktbe a kapcsoló fölé mennek, vagy a dugalj fölé … van 4 dugalj egy szobába. 3 dugalj fölé doboz. A 4. … a 3-ból jön ki”; „egy szobában hány kötődoboz”
t('Kötődobozok száma szobánként: mind kapcsoló vagy dugalj fölött; 4 dugaljnál 3, a 4. a harmadikból; megadott számmal is; a lámpák mehetnek a födémben', () => {
  const o = { rooms: null, wires: true, ring: true, star: true, boxes: 'szoba', under: true, pass: true, join: true, door: 0, fork: 'doboz', chain: 'doboz' };
  const room = () => { const h = { rooms: [AR('r', 0, 0, 6000, 5000)], fittings: [AF('e', 'eloszto', 'r', 'r4', 1000, 1500), AF('k', 'kapcsolo', 'r', 'r1', 600, 1100), AL('l', 'r', 3000, 2500), AF('d1', 'dugalj', 'r', 'r1', 600, 300), AF('d2', 'dugalj', 'r', 'r1', 4500, 300), AF('d3', 'dugalj', 'r', 'r2', 1500, 300), AF('d4', 'dugalj', 'r', 'r2', 4000, 300)] }; ET.setPair(h, ['k', 'l'], 1); return h; };
  const go = (h, m) => { const p = plan(h); p.meta.supply = '3F'; const a = ET.autoHome(p, { ...o, ...m }, S), q = a.plan, lay = ET.homeLayout(q.home.rooms, q.home.links), F = id => ET.fittingById(q.home, id); assert.deepStrictEqual([errs(a.res), ET.homeCircuits(q).far, a.res.over], [[], [], []]); q.home.pipes.forEach(c => assert.deepStrictEqual(ET.pipeShape(q.home, c, lay).issues.filter(e => e.level === 'error'), []));
    const boxes = q.home.fittings.filter(f => f.kind === 'doboz'); boxes.forEach(b => assert(q.home.fittings.some(f => (f.kind === 'dugalj' || ET.isSwitch(f)) && f.wall === b.wall && f.at === b.at && f.height < b.height), 'a doboz egy kapcsoló vagy dugalj fölött van')); assert.strictEqual(ET.autoHome(q, { ...o, ...m }, S).any, false); return { a, q, h: q.home, F, boxes, from: id => { const l = q.home.pipes.filter(c => c.b === id); assert.strictEqual(l.length, 1, id); return F(l[0].a); } }; };
  const g = go(room()), col = f => [f.wall, f.at]; assert.deepStrictEqual(g.boxes.map(col), [['r1', 600], ['r1', 4500], ['r2', 1500]]); assert.deepStrictEqual(['d2', 'd3', 'd4'].map(id => col(g.from(id))), [['r1', 4500], ['r2', 1500], ['r2', 1500]]); assert.strictEqual(g.from('d1').id, 'k'); assert.deepStrictEqual(g.boxes.slice(1).map(b => g.from(b.id).id), g.boxes.slice(0, 2).map(b => b.id), 'a gerinc dobozról dobozra megy');
  for (const n of [1, 2, 3, 4]) assert.strictEqual(go(room(), { count: { r: n } }).boxes.length, n); assert.strictEqual(go(room(), { count: { r: 9 } }).boxes.length, 4, 'több, mint ahány hely van, nem lesz'); assert.deepStrictEqual(go(room(), { count: { r: 2 } }).boxes.map(col)[0], ['r1', 600]);
  // a lámpa és a kapcsoló a födémben, a dugaljak a falban, a doboz akkor is a kapcsoló fölött
  const up = go(room(), { light: 'fodem' }); assert.deepStrictEqual(up.boxes.map(col), g.boxes.map(col)); assert(up.h.pipes.filter(c => c.b === 'l' || c.b === 'k').every(c => c.runs.some(r => r.on === 'fodem'))); assert.strictEqual(up.from('l').id, 'e');
  // a főzőlap a szoba közös csövében, a méret a vezetékekhez; ha nem fér el, külön; a gépről más nem kap csövet (Szilveszter, 2026-12-28: „ha elfér, ahhoz kell méretezni a csövet, és akkor mehet egybe”)
  const hob = (kind, height) => { const h = room(); h.fittings.push(AF('f', kind || 'fozolap3', 'r', 'r3', 2000, height || 600)); return h; };
  const mix = go(hob()), main = mix.h.pipes.filter(c => c.a === 'e'); assert.strictEqual(mix.from('f').kind, 'doboz'); assert.strictEqual(main.length, 1); assert.strictEqual(ET.wireCount(main[0].wires), 11); assert.strictEqual(ET.pipeFill(main[0].size, main[0].wires).state, 'elfer');
  assert.strictEqual(go(hob(), { branch: 20 }).from('f').kind, 'eloszto', 'a választott csőben nem fér el');
  const ways = [{}, { light: 'fodem' }, { ring: false, via: 'aljzat', light: 'fodem' }, { ring: false, via: 'fodem', light: 'fodem' }]; for (const m of ways) { const x = go(hob(), m); assert(!x.h.pipes.some(c => c.a === 'f')); assert.deepStrictEqual(x.h.pipes.find(c => c.b === 'f').wires, [{ n: 5, cs: 2.5 }]); }
  for (const seed of [1, 6, 10, 14, 21]) { const h = () => require('./home-random.js')(ET, seed); go(h()); go(h(), { light: 'fodem' }); const one = go(h(), { count: Object.fromEntries(h().rooms.map(r => [r.id, 1])) }); h().rooms.forEach(r => assert(one.boxes.filter(b => b.room === r.id).length <= 1)); }
});
// Szilveszter, 2026-12-28: „a bojlert is be kellene építeni. A vízmelegítőt. A fürdőszobába. Annak külön kör kell”
t('Bojler a fürdőben: saját bojlerkör, a csöve és a vezetéke az automatikával is elkészül', () => {
  const p = plan({ thick: 100, rooms: [AR('r', 0, 0, 5000, 4000), { ...AR('f', 5100, 0, 3000, 4000), name: 'Fürdő' }], fittings: [AF('e', 'eloszto', 'r', 'r4', 1000, 1500), AF('df', 'dugalj', 'f', 'f2', 3000, 1200), AF('b', 'bojler', 'f', 'f2', 1500, 1700)] });
  const a = ET.autoHome(p, { rooms: null, wires: true, ring: true, star: true, boxes: 'szoba', under: false, pass: true, join: true, door: 0, fork: 'doboz', chain: 'doboz' }, S), h = a.plan.home; const c = h.pipes.find(x => x.b === 'b'), ring = ET.circuits(a.plan).find(x => x.dev.id === ET.fittingById(h, 'b').circuit).dev;
  assert.deepStrictEqual([errs(a.res), ET.homeCircuits(a.plan).far, ring.circuit.ctype, h.fittings.filter(f => f.circuit === ring.id).length, c.wires], [[], [], 'bojler', 1, [{ n: 3, cs: 2.5 }]]);
});
// Szilveszter, 2026-12-28: „Ha van olcsó áram, akkor külön körön megy, teljesen különálló mindentől. Ha nincs olcsó áram, akkor meg ugye a főelosztóba.” „Egy akkora kisebb elosztódoboz kell, amiben elfér a …”
t('Olcsó áram: a bojler külön kis elosztóról, külön csővel; négy készülék; visszaváltva a főelosztóról; törlésnél nem marad árva kör; mentés után ugyanaz', () => {
  const home = () => { const h = { thick: 100, rooms: [AR('r', 0, 0, 5000, 4000), { ...AR('f', 5100, 0, 3000, 4000), name: 'Fürdő' }], fittings: [AF('e', 'eloszto', 'r', 'r4', 1000, 1500), AF('k', 'kapcsolo', 'r', 'r1', 600, 1100), AL('l', 'r', 2500, 2000), AF('d', 'dugalj', 'r', 'r1', 3000, 300), AF('kf', 'kapcsolo', 'f', 'f4', 600, 1100), AL('lf', 'f', 1500, 2000), AF('df', 'dugalj', 'f', 'f2', 3000, 1200), AF('b', 'bojler', 'f', 'f2', 1500, 1700)] }; ET.setPair(h, ['k', 'l'], 1); ET.setPair(h, ['kf', 'lf'], 2); return h; };
  const base = { rooms: null, wires: true, ring: true, star: true, boxes: 'szoba', under: false, pass: true, join: true, door: 0, fork: 'doboz', chain: 'doboz' }, boil = p => ET.circuits(p).filter(c => c.dev.circuit.ctype === 'bojler').length, main = ET.circuits(plan(home())).length, had = boil(plan(home())); // a mintaterv szekrényében már lehet egy
  for (const m of [{}, { light: 'fodem' }, { ring: false, via: 'aljzat', light: 'fodem' }, { ring: false, via: 'fodem', light: 'fodem' }]) {
    const p = plan(home()), set = ET.setNight(p, 'b', true, S); assert(set.ok && set.made); assert.deepStrictEqual(p.home.night.map(d => d.type), ['fokapcsolo', 'spd', 'fi', 'mcb']); assert.strictEqual(ET.circuits(p).length, main, 'a szekrénybe nem kerül kör');
    const a = ET.autoHome(p, { ...base, ...m }, S), q = a.plan, h = q.home, kis = ET.nightBox(h), up = h.pipes.filter(c => c.a === kis.id || c.b === kis.id), R = ET.homeCircuits(q); assert.deepStrictEqual([errs(a.res), R.far, R.off], [[], [], []], JSON.stringify(m));
    assert.strictEqual(up.length, 1); assert.deepStrictEqual([up[0].a, up[0].b, up[0].wires], [kis.id, 'b', [{ n: 3, cs: 2.5 }]]); assert.strictEqual(h.pipes.filter(c => c.a === 'b' || c.b === 'b').length, 1); assert.deepStrictEqual(R.pipes[up[0].id], [ET.fittingById(h, 'b').circuit]); assert(R.by[ET.fittingById(h, 'b').circuit].run > 0);
    assert.strictEqual(boil(q), had, 'a főelosztóba nem kerül bojlerkör'); assert.strictEqual(ET.autoHome(q, { ...base, ...m }, S).any, false); ET.addCircuits(q, ET.circuitGroups(q), {}, S); assert.strictEqual(ET.assignCircuit(q, ['d'], ET.fittingById(h, 'b').circuit), 0, 'más nem kerülhet rá');
    const names = ET.bom(q, S).items; assert(names.some(x => /Kis elosztódoboz/.test(x.name)));
    const copy = JSON.parse(JSON.stringify(q)); ET.fixHome(copy); assert.strictEqual(JSON.stringify(copy.home), JSON.stringify(h));
    assert(ET.setNight(q, 'b', false, S).ok); assert.strictEqual(q.home.night, undefined); assert.strictEqual(ET.nightBox(q.home), null); const back = ET.autoHome(q, { ...base, ...m }, S); assert.strictEqual(boil(back.plan), had + 1); assert.deepStrictEqual(ET.homeCircuits(back.plan).far, []);
    copy.home.fittings = copy.home.fittings.filter(f => f.kind !== 'kiselo'); ET.dropPipes(copy.home); ET.keepCircuitColors(copy); assert.deepStrictEqual([copy.home.night, ET.fittingById(copy.home, 'b').circuit], [undefined, null]);
  }
  // a főelosztóban már meglévő bojlerkör átkerül, nem marad ott árván; elosztó nélkül megmondja
  const old = ET.autoHome(plan(home()), base, S).plan, n = ET.circuits(old).length; ET.setNight(old, 'b', true, S); assert.strictEqual(ET.circuits(old).length, n - 1); const bare = home(); bare.fittings.shift(); assert(/főelosztó/.test(ET.setNight(plan(bare), 'b', true, S).why));
});
// Szilveszter, 2026-12-28: „nem kell a falon … fal mellett, hogy menjen, hanem átlósan is … Csak a fürdőszobánál nem mindegy, hogy hol vannak a vizes dolgok”
t('Aljzatban átlósan: egy szobán belül egyenesen, a beugró sarkot kerülve, rövidebben, mint a fal mentén; a fürdő padlójában nincs cső, a szomszéd nem a fürdőből kap', () => {
  const o = { rooms: null, wires: true, star: true, join: true, under: true, door: 300, via: 'aljzat' }, floor = (h, lay) => h.pipes.flatMap(c => ET.pipeShape(h, c, lay).legs.filter(l => l.on === 'aljzat' && l.from.z === l.to.z));
  const go = (home, m) => { const a = ET.autoHome(plan(home), { ...o, light: 'fodem', ...m }, S), h = a.plan.home, lay = ET.homeLayout(h.rooms, h.links); assert.deepStrictEqual([errs(a.res), ET.homeCircuits(a.plan).far, a.res.over], [[], [], []]); h.pipes.forEach(c => assert.deepStrictEqual(ET.pipeShape(h, c, lay).issues.filter(e => e.level === 'error'), [])); return { h, lay, len: floor(h, lay).reduce((s, l) => s + l.len, 0) }; };
  for (const home of [() => ET.HOUSES[0].full(), require('./flat-irregular.js'), ...[1, 3, 5, 8].map(i => () => require('./home-random.js')(ET, i))]) for (const light of ['fodem', 'fal']) {
    const a = go(home(), { way: 'egyenes', light }), b = go(home(), { way: 'derek', light }); assert(a.len < b.len, a.len + ' / ' + b.len);
    for (const g of [a, b]) {
      const baths = g.lay.rooms.filter(i => ET.isBath(i.room)); floor(g.h, g.lay).forEach(l => { for (let k = 1; k < 40; k++) baths.forEach(i => assert(!ET.insideRoom(i.shape, l.from.x + (l.to.x - l.from.x) * k / 40 - i.x, l.from.y + (l.to.y - l.from.y) * k / 40 - i.y), 'cső a fürdő padlójában')); });
      g.h.pipes.forEach(c => { const x = ET.fittingById(g.h, c.a), y = ET.fittingById(g.h, c.b); if (y.kind === 'dugalj' && x.room !== y.room) assert(!baths.some(i => i.room.id === x.room), 'a szomszéd nem a fürdőből kap'); });
    }
  }
  // L alak: a beugró sarkot egyetlen töréssel kerüli meg
  const L = { rooms: [{ id: 'r', name: 'Nappali', height: 2700, level: 0, walls: [['w1', 5000, 'jobb'], ['w2', 3000, 'jobb'], ['w3', 2000, 'bal'], ['w4', 1500, 'jobb'], ['w5', 3000, 'jobb'], ['w6', 4500, 'jobb']].map(([id, len, turn]) => ({ id, len, turn })), openings: [] }], fittings: [AF('e', 'eloszto', 'r', 'w2', 1500, 1500), AF('d', 'dugalj', 'r', 'w4', 1200, 300)] };
  const q = go(L, { way: 'egyenes', under: false }).h.pipes; assert.strictEqual(q.length, 1); assert.deepStrictEqual(q[0].runs.filter(r => r.on === 'aljzat').map(r => r.pts.length), [1]);
});
t('Megjelölt kád, zuhany, WC: az aljzatban futó cső kikerüli, a fürdőbe lent megy; ahová nem fér oda, oda fentről; a hely a szobával együtt marad meg', () => {
  const o = { rooms: null, wires: true, star: true, join: true, under: true, door: 300, via: 'aljzat', light: 'fodem' }; let lent = 0;
  const put = (home, room, kind, x, y, w, d) => (home.zones = home.zones || []).push({ id: 'z' + home.zones.length, kind, room: room.id, name: '', x, y, w, d });
  const go = (home, m) => { const a = ET.autoHome(plan(home), { ...o, ...m }, S), h = a.plan.home, lay = ET.homeLayout(h.rooms, h.links); assert.deepStrictEqual([errs(a.res), ET.homeCircuits(a.plan).far, a.res.over, ET.zoneIssues(h, lay)], [[], [], [], []]); h.pipes.forEach(c => assert.deepStrictEqual(ET.pipeShape(h, c, lay).issues.filter(e => e.level === 'error'), [])); return { h, lay }; };
  const inBath = g => g.h.pipes.some(c => ET.pipeShape(g.h, c, g.lay).legs.some(l => l.on === 'aljzat' && l.len > 100 && l.from.z === l.to.z && g.lay.rooms.some(i => ET.isBath(i.room) && ET.insideRoom(i.shape, l.to.x - i.x, l.to.y - i.y) && ET.insideRoom(i.shape, l.from.x - i.x, l.from.y - i.y))));
  for (const home of [() => ET.HOUSES[0].full(), require('./flat-irregular.js'), ...[1, 3, 5].map(i => () => require('./home-random.js')(ET, i))]) for (const way of ['egyenes', 'derek']) {
    const all = home(), mid = home(); // egy szoba közepén nagy tiltott hely, a fürdő sarkában kád
    mid.rooms.forEach(r => { const c = ET.roomCore(ET.roomShape(r)); if (ET.isBath(r)) { put(all, r, 'kad', c.x, c.y, c.w, c.h); put(mid, r, 'kad', c.x + c.w - 700, c.y + c.h - 1200, 700, 1200); } else if (c.w > 2500 && c.h > 2500) put(mid, r, 'egyeb', c.x + c.w / 2 - 600 | 0, c.y + c.h / 2 - 600 | 0, 1200, 1200); });
    assert.deepStrictEqual(ET.zoneIssues(mid), [], 'a próba helyei a szobában vannak'); assert(!inBath(go(all, { way })), 'ha az egész padló foglalt, fentről jön'); lent += inBath(go(mid, { way }));
  }
  assert(lent >= 6, 'megjelölt káddal a fürdőbe is mehet lent: ' + lent);
  // a kézi cső a kád alatt: szól; a kilógó hely is
  const R = { rooms: [{ id: 'r', name: 'Fürdő', height: 2700, level: 0, at: { x: 0, y: 0, rot: 0 }, walls: ET.rectWalls(3000, 2000).map((w, i) => ({ ...w, id: 'w' + (i + 1) })), openings: [] }], fittings: [AF('d1', 'dugalj', 'r', 'w1', 1500, 300), AF('d2', 'dugalj', 'r', 'w3', 1500, 300)], pipes: [{ id: 'c', a: 'd1', b: 'd2', runs: [{ on: 'aljzat', pts: [] }] }] };
  put(R, R.rooms[0], 'kad', 1000, 600, 1700, 700); put(R, R.rooms[0], 'wc', 2900, 100, 400, 500);
  assert.deepStrictEqual(ET.zoneIssues(R).map(e => [e.zone, e.pipe]), [['z0', 'c'], ['z1', null]]);
  // megnyitáskor a hibás kimarad; szoba másolása, kettéosztása, az 1. fal tolása után a rajzon a helyén marad
  const P = ET.normalize({ ...plan(copy(R)), home: { ...copy(R), zones: [{ id: 'z0', kind: 'kad', room: 'r', x: 100.4, y: 0, w: 1700, d: 700 }, { kind: 'bidé', room: 'r', x: 0, y: 900, w: 400, d: 500 }, { kind: 'wc', room: 'nincs', x: 0, y: 0, w: 1, d: 1 }, { kind: 'wc', room: 'r', x: 0, y: 0, w: null, d: 1 }] } }, S).home;
  assert.deepStrictEqual(P.zones.map(z => [z.kind, z.name, z.x, z.w]), [['kad', '', 100, 1700], ['egyeb', 'bidé', 0, 400]]); delete P.pipes; P.fittings = [];
  const box = () => P.zones.map(z => ET.zoneBox(ET.homeLayout(P.rooms, P.links).rooms.find(i => i.room.id === z.room), z)), was = box(); ET.moveWall(P, 'r', 'w1', 500); assert.deepStrictEqual(box(), was); assert.strictEqual(P.zones[0].y, 500);
  const cut = ET.splitRoom(P, 'r', { line: [{ x: 2000, y: -500 }, { x: 2000, y: 2000 }] }, 100); assert(cut.ok, cut.text); assert.deepStrictEqual(box(), was); assert(P.rooms.length === 2);
  const c = ET.copyRoom(P.rooms[0]); P.rooms.push(c); ET.copyFittings(P, P.rooms[0], c); assert(P.zones.filter(z => z.room === c.id).length === P.zones.filter(z => z.room === P.rooms[0].id).length); P.rooms = []; ET.dropFittings(P); assert.strictEqual(P.zones, undefined);
});
// Szilveszter, 2026-12-28: „beraktam a WC-t, meg mindent 2D-be, 3D-ben nem jelent meg”
t('Megjelölt hely 3D-ben: ott áll, ahol az alaprajzon; eltalálható, húzva a szobában marad; elforgatott szobában és egy szobát nézve is', () => {
  for (const rot of [0, 1, 2, 3]) {
    const h = { rooms: [{ id: 'r', name: 'Fürdő', height: 2700, level: 0, at: { x: 500, y: 700, rot }, walls: ET.rectWalls(3000, 2400).map((w, i) => ({ ...w, id: 'w' + (i + 1) })), openings: [] }], links: [], zones: Object.keys(ET.ZONES).map((kind, i) => ({ id: 'z' + i, kind, room: 'r', name: '', x: [0, 2100, 2200, 1000][i], y: [0, 0, 1700, 1500][i], w: [1700, 900, 400, 500][i], d: [750, 900, 700, 500][i] })) };
    const m = ET.home3dHome(h), it = m.lay.rooms[0], near = (a, b) => assert(Math.abs(a - b) < 1, a + ' ' + b); assert.strictEqual(m.zones.length, 4); assert.deepStrictEqual(ET.home3dHome(h, 'r').zones, m.zones);
    h.zones.forEach(z => { const b = ET.zoneBox(it, z), l = m.parts.filter(p => p.kind === 'hely' && p.id === z.id); assert(l.length, z.kind); l.forEach(p => assert(p.x0 >= b.x0 - 1 && p.x1 <= b.x1 + 1 && p.y0 >= b.y0 - 1 && p.y1 <= b.y1 + 1 && p.z0 >= 0 && p.z1 > p.z0, z.kind + JSON.stringify([p, b]))); near(Math.min(...l.map(p => p.x0)), b.x0); near(Math.max(...l.map(p => p.y1)), b.y1); });
    const back = ET.zoneBack(it, ET.zoneBox(it, h.zones[2])), tank = m.parts.filter(p => p.id === 'z2').sort((a, b) => b.z1 - a.z1)[0], box = ET.zoneBox(it, h.zones[2]), mid = back[0] === 'x' ? (tank.x0 + tank.x1) / 2 : (tank.y0 + tank.y1) / 2; assert(Math.abs(mid - box[back]) < 200, 'a tartály a falnál van');
    const cam = ET.home3dCamera(m.box, { yaw: -.45, pit: 1.4, zoom: 1, pan: [0, 0] }, 900, 700), spot = i => ET.home3dSpot(cam, [m.zones[i].x, m.zones[i].y, 0]);
    [0, 1, 3].forEach(i => { const q = spot(i); assert.deepStrictEqual([ET.home3dPick(m, cam, q[0], q[1], { places: true })].map(p => [p.kind, p.id]), [['hely', 'z' + i]]); assert.strictEqual(ET.home3dPick(m, cam, q[0], q[1], {}).kind, 'padlo', 'csőrajzolásnál átnéz rajta'); });
    const g = ET.home3dGrab(m, h, cam, 'z3', null), was = copy(h), r = ET.home3dAim(g, g.hold[0], g.hold[1], true); assert.deepStrictEqual(r.to, ET.zoneBox(it, h.zones[3])); const far = ET.home3dAim(g, g.hold[0] + 5000, g.hold[1], true), n = ET.home3dPlace(h, 'z3', far.to); assert.deepStrictEqual(h, was);
    assert(ET.zoneFits(it, far.to)); assert.deepStrictEqual(ET.zoneBox(it, n.zones[3]), far.to); const b3 = ET.zoneBox(it, h.zones[3]), n2 = ET.home3dPlace(h, 'z3', { x0: b3.x0 + 50, x1: b3.x1 + 50, y0: b3.y0, y1: b3.y1 }), mv = ET.home3dMove(m, n2, { kind: 'hely', id: 'z3' }), ch = ET.home3dChange(m, mv); assert.deepStrictEqual([ch.walls, ch.shade, ch.pipes, Object.keys(ch.shift), ch.parts.length], [false, false, false, ['hz3'], 0]); assert.deepStrictEqual(mv.parts, ET.home3dHome(n2).parts);
  }
});
// Szilveszter, 2026-12-25: egy kész 4 szobás ház, nagy nappalival, WC-vel, amibe csak a villanyt kell berajzolni
t('Kész alaprajz: a ház zárt, hibátlan, minden szoba elérhető, villany nincs benne; berajzolva az automatikus csövezés mindent beköt', () => {
  ET.HOUSES.forEach(x => {
    const h = x.home(), lay = ET.homeLayout(h.rooms, h.links), was = copy(h); assert.deepStrictEqual(ET.normalize(plan(copy(h)), S).home, was); assert(!h.fittings && !h.pipes); assert.notStrictEqual(x.home().rooms[0].id, h.rooms[0].id);
    ['Nappali', 'WC', 'Konyha', 'Fürdő'].forEach(n => assert(h.rooms.some(r => r.name === n), n)); assert(ET.roomShape(h.rooms[0]).area >= 30e6); lay.rooms.forEach(it => assert.deepStrictEqual([it.x, it.y], [it.room.at.x, it.room.at.y], it.room.name)); assert.strictEqual(new Set(lay.rooms.map(it => it.group)).size, 1);
    h.links.forEach(l => { const a = ET.twinOf(h, l.a), o = h.rooms.flatMap(r => r.openings).find(q => q.id === l.a); assert(a); assert.deepStrictEqual(ET.twinDiffs(o, a.opening), []); }); assert.deepStrictEqual(ET.home3d(h.rooms, h.links, null, []).issues, []);
    const seen = new Set([h.rooms[0].id]); for (let i = 0; i < h.rooms.length; i++) h.rooms.filter(r => seen.has(r.id)).forEach(r => r.openings.forEach(o => { const t = ET.twinOf(h, o.id); if (t) seen.add(t.room.id); })); assert.strictEqual(seen.size, h.rooms.length, 'ajtókon át mind elérhető');
    // villany: elosztó az előszobában, minden szobában lámpa, kapcsoló az ajtó mellett, két dugalj
    const R = n => h.rooms.find(r => r.name === n), put = f => { const q = ET.newFitting(h, f); if (ET.fittingIssues(h, q).some(e => e.level === 'error')) return false; h.fittings = (h.fittings || []).concat(q); return true; }; put({ kind: 'eloszto', room: R('Előszoba').id, on: 'fal', wall: R('Előszoba').walls[1].id, at: 1000 });
    h.rooms.forEach(r => { put({ kind: 'lampa', room: r.id, on: 'mennyezet', x: r.walls[0].len / 2, y: r.walls[1].len / 2 }); const o = r.openings.find(q => q.type === 'ajto'); [o.left + o.width + 400, o.left - 400].some(at => at > 0 && at < r.walls.find(w => w.id === o.wall).len && put({ kind: 'kapcsolo', room: r.id, on: 'fal', wall: o.wall, at })); if (r.walls[0].len > 2500) [500, r.walls[0].len - 500].forEach(at => put({ kind: 'dugalj', room: r.id, on: 'fal', wall: r.walls[0].id, at })); });
    const a = ET.autoHome(plan(h), { rooms: null, wires: true, ring: true, star: true, boxes: 'szoba', under: true, pass: true, chain: 'lanc', door: 300 }, S); assert.deepStrictEqual(errs(a.res), []); assert.deepStrictEqual([ET.homeCircuits(a.plan).far, a.res.over], [[], []]); assert(a.res.passes.length);
  });
});
// Szilveszter, 2026-12-25: „mikor az egy csövön mehet az egész”; „állítsa be a méretet az adott vezeték szálakhoz mérten”
t('Berendezett ház: hibátlan, minden kapcsolónak van lámpája; közös csővel kevesebb cső indul, a méret a vezetékekhez áll', () => {
  const h = ET.HOUSES[0].full(), P = m => ET.autoHome(plan(copy(h)), { rooms: null, wires: true, under: true, door: 300, star: true, via: 'aljzat', light: 'fodem', way: 'derek', ...m }, S); assert.deepStrictEqual(h.fittings.flatMap(f => ET.fittingIssues(h, f)), []); assert(!h.pipes && !h.fittings.some(f => f.circuit));
  h.fittings.filter(ET.isSwitch).forEach(k => assert(h.fittings.some(l => l.kind === 'lampa' && l.pair === k.pair && l.room === k.room))); h.rooms.forEach(r => assert(h.fittings.some(f => ET.isSwitch(f) && f.room === r.id), r.name));
  for (const m of [{}, { via: 'fal', light: 'fal' }, { via: 'fodem' }, { ring: true, boxes: 'szoba', pass: true, chain: 'lanc' }]) {
    const a = P(m), b = P({ ...m, join: true }), g = b.plan.home, from = r => r.plan.home.pipes.filter(c => [c.a, c.b].includes(ET.boardOf(r.plan.home).id)).length;
    assert(from(b) * 2 <= from(a) + 1, JSON.stringify(m) + from(b) + '/' + from(a)); assert.deepStrictEqual([errs(b.res), ET.homeCircuits(b.plan).far, b.res.over], [[], [], []]);
    g.pipes.forEach(c => { assert.strictEqual(c.size, ET.pipeFill(null, c.wires).to); assert(c.size <= 32 && c.follow); }); assert.deepStrictEqual(copy(ET.normalize(copy(b.plan), S).home), copy(g));
    // egy kiemelt cső útja az elosztótól indul, és minden cső elérhető
    const w = ET.pipeFlow(g); assert.strictEqual(Object.keys(w.from).length, g.pipes.length); assert.strictEqual(w.mains.length, from(b)); g.pipes.forEach(c => { const t = ET.pipeTrail(g, c.id, w); assert(t.pipes[c.id] && t.fits[ET.boardOf(g).id]); });
  }
  const g = P({ join: true }).plan.home, c = g.pipes.find(x => x.size === 16); ET.setWires(g, c.id, 1.5, 12); assert.strictEqual(c.size, 25, 'követi a szálakat'); ET.setPipeSize(g, [c.id], 20); ET.setWires(g, c.id, 1.5, 20); assert.deepStrictEqual([c.size, c.follow], [20, undefined], 'a kézi méret marad'); assert.strictEqual(ET.fillIssues(c).length, 1); ET.fitPipe(c); assert.deepStrictEqual([c.size, c.follow], [32, true]);
});
t('Letétel és húzás: foglalt helyre nem kerül rá, mellé áll; más magasságú fölé vagy alá továbbra is beáll', () => {
  const h = { rooms: [AR('r', 0, 0, 6000, 3000)], fittings: [AF('a', 'kapcsolo', 'r', 'r1', 1500, 1100), AF('ad', 'dugalj', 'r', 'r1', 1500, 300), AF('b', 'kapcsolo', 'r', 'r1', 3000, 1100), AF('bd', 'dugalj', 'r', 'r1', 3000, 300)] }, r = h.rooms[0]; r.openings.push({ id: 'o', wall: 'r1', type: 'ajto', left: 300, width: 900, height: 2100 });
  const S = (at, f, except) => ET.snapFitting(h, r, 'r1', at, { grid: 50, tol: 60, except, door: 300, reach: 800, f }).at, B = h.fittings[2];
  for (const at of [1200, 1450, 1500, 1530]) { const v = S(at, B, ['b', 'bd']); assert(Math.abs(v - 1500) >= 80, at + ' → ' + v); } assert.strictEqual(S(1530, B, ['b', 'bd']), 1580); assert.strictEqual(S(1480, { kind: 'dugalj', count: 3 }), 1340); assert.strictEqual(S(3020, { kind: 'lampa', height: 2000 }), 3000);
});
t('Dugalj a kapcsoló alatt: egy függőlegesben, másodikat nem tesz; fürdőbe, ablak elé nem; a kapcsolóval együtt mozog', () => {
  const h = { rooms: [AR('r', 0, 0, 5000, 4000), { ...AR('f', 0, 4100, 3000, 2000), name: 'Fürdő' }], fittings: [AF('k', 'kapcsolo', 'r', 'r1', 1000, 1100), AF('kf', 'kapcsolo', 'f', 'f1', 1000, 1100), AF('v', 'valto', 'r', 'r2', 1000, 1100), AF('d', 'dugalj', 'r', 'r2', 1050, 300)] }, r = ET.addUnder(h, null), q = ET.fittingById(h, r.made[0]); assert.strictEqual(r.made.length, 1); assert.deepStrictEqual([q.kind, q.wall, q.at, q.height], ['dugalj', 'r1', 1000, 300]); assert.deepStrictEqual(r.bath.map(f => f.id), ['kf']); assert.deepStrictEqual(ET.addUnder(h, null).made, []);
  assert.strictEqual(ET.moveSet(h, 'k', { at: 2000 }), true); assert.strictEqual(q.at, 2000, 'a kapcsolót fogva'); ET.moveSet(h, q.id, { at: 2500 }); assert.strictEqual(ET.fittingById(h, 'k').at, 2500, 'a dugaljat fogva is');
  ET.moveSet(h, 'v', { at: 1500 }); assert.strictEqual(ET.fittingById(h, 'd').at, 1550, 'a korábban letett pár a kis eltérésével együtt'); ET.moveSet(h, 'k', { height: 1200 }); assert.strictEqual(q.height, 300);
  // másik szoba falára a köztük lévő csővel együtt
  h.pipes = [PP('c', 'k', q.id, RN('fal', WP('1', 'r1', 2500, 1200), WP('2', 'r1', 2500, 300)))]; h.pipes[0].runs[0].pts.forEach(x => { x.room = 'r'; }); ET.moveSet(h, q.id, { room: 'f', on: 'fal', wall: 'f2', at: 700 });
  assert.deepStrictEqual([q, ET.fittingById(h, 'k')].map(f => [f.room, f.wall, f.at, f.height]), [['f', 'f2', 700, 300], ['f', 'f2', 700, 1200]]); assert(h.pipes[0].runs.every(x => x.pts.every(y => y.room === 'f' && y.wall === 'f2' && y.at === 700)));
  const l = { rooms: h.rooms, fittings: [AF('a', 'dugalj', 'r', 'r1', 500, 300), AF('b', 'dugalj', 'r', 'r1', 500, 1100)] }; assert.deepStrictEqual(ET.matesOf(l, l.fittings[0]), [], 'két dugalj kapcsoló nélkül nem pár');
});
t('Kapcsoló az ajtótól: letéve és kérésre a nyílás szélétől 30 centire, a dugaljával együtt; ahol nem fér el, marad', () => {
  const DO = (id, wall, left, width) => ({ id, wall, type: 'ajto', left, width, height: 2100 });
  const h = { rooms: [AR('r', 0, 0, 5000, 4000)], fittings: [AF('k', 'kapcsolo', 'r', 'r1', 2000, 1100), AF('d', 'dugalj', 'r', 'r1', 2000, 300), AF('m', 'kapcsolo', 'r', 'r3', 900, 1100)] }, r = h.rooms[0]; r.openings.push(DO('o', 'r1', 1000, 900), DO('p', 'r3', 0, 800));
  const S = (at, o) => { const s = ET.snapFitting(h, r, 'r1', at, { grid: 50, tol: 60, except: ['k', 'd'], door: 300, f: h.fittings[0], ...o }); return [s.at, !!s.door]; };
  assert.deepStrictEqual([S(2150), S(2600, { reach: 800 }), S(700, { reach: 800 }), S(2600), S(2150, { door: 0 }), S(2150, { f: { kind: 'dugalj' } })], [[2200, true], [2200, true], [700, true], [2600, false], [2150, false], [2150, false]]);
  assert.strictEqual(ET.doorSpot({ rooms: [{ ...r, openings: [DO('o', 'r1', 200, 900)] }] }, AF('x', 'kapcsolo', 'r', 'r1', 100, 1100), 300, 600), null, 'a sarokban nincs hely');
  // húzás a kész ház szűk helyein is: a sarokba nem kerül doboz; ahol az egyik oldalon nem fér el, a nyílásból és a sarokból az ajtó másik oldalára áll
  const c = { rooms: [{ ...AR('c', 0, 0, 3000, 3000), openings: [DO('s', 'c1', 300, 900)] }], fittings: [] }, C = at => { const s = ET.snapFitting(c, c.rooms[0], 'c1', at, { grid: 50, tol: 60, door: 300, reach: 800, f: { kind: 'kapcsolo' } }); return [s.at, !!s.door]; };
  assert.deepStrictEqual([C(100), C(500), C(1300), C(1950), C(2300)], [[1500, true], [1500, true], [1500, true], [1500, true], [2300, false]]);
  assert.deepStrictEqual(ET.doorSwitches(h, null, 300, 600, true), ['k', 'm']); assert.deepStrictEqual(h.fittings.map(f => f.at), [2200, 2200, 1100]); assert.deepStrictEqual(ET.doorSwitches(h, null, 300, 600, true), []);
});
t('Egy vonalba igazodás: a fali szerelvény a lámpához és a szemközti falhoz, a lámpa a kapcsolóhoz', () => {
  const h = { rooms: [AR('r', 0, 0, 5000, 4000)], fittings: [AL('l', 'r', 1730, 2110), AF('d', 'dugalj', 'r', 'r3', 1000, 300)] }, r = h.rooms[0], go = (w, at, tol = 60) => { const s = ET.snapFitting(h, r, w, at, { grid: 50, tol }); return [s.at, s.to && s.to.id]; };
  assert.deepStrictEqual([go('r1', 1700), go('r1', 4030), go('r2', 2080), go('r1', 1700, -1), go('r1', 1500)], [[1730, 'l'], [4000, 'd'], [2110, 'l'], [1700, null], [1500, null]]); const c = ET.snapCeiling(h, r, { x: 3980, y: 1000 }, { grid: 50, tol: 60 }); assert.deepStrictEqual([c.x, c.to.map(f => f.id)], [4000, ['d']]);
  // keskeny folyosó: keresztben mindig a középvonal, hosszában szabad, a közepénél az is fog; kikapcsolva semmi. L alakúnál a saját szárának a közepe
  const f = { rooms: [AR('f', 0, 0, 6500, 1400)], fittings: [AF('k', 'kapcsolo', 'f', 'f2', 500, 1100)] }, F = (x, y, tol = 60) => { const s = ET.snapCeiling(f, f.rooms[0], { x, y }, { grid: 50, tol }); return [s.x, s.y, !!s.mid.x, !!s.mid.y]; };
  assert.deepStrictEqual([F(1010, 380), F(3230, 1100), F(1010, 520), F(1012, 384, -1)], [[1000, 700, false, true], [3250, 700, true, true], [1000, 700, false, true], [1000, 400, false, false]]);
  assert.deepStrictEqual(ET.spanAt(ET.roomShape(r), { x: 100, y: 900 }, 'x'), { lo: 0, hi: 5000 }); assert.strictEqual(ET.spanAt(ET.roomShape(r), { x: 100, y: 9000 }, 'x'), null);
});
t('Együtt futó csövek a rajzon: egymás mellé kerülnek, a köteg tudja, hány cső; a cső vége a helyén marad', () => {
  const r = ET.pipeLanes([{ id: 'a', segs: [[0, 10, 100, 10], [100, 10, 100, 60]] }, { id: 'b', segs: [[0, 10, 80, 10]] }, { id: 'c', segs: [[0, 10, 100, 10]] }, { id: 'd', segs: [[0, 50, 60, 50]] }]);
  assert.strictEqual(r.bundles.length, 1); assert.strictEqual(r.bundles[0].n, 3); assert.strictEqual(new Set(['a', 'b', 'c'].map(k => r.by[k][0].d[1])).size, 3); assert.strictEqual(r.by.d[0], null); assert.strictEqual(r.by.a[1], null); const l = ET.lanePath([[0, 10, 100, 10], [100, 10, 100, 60]], r.by.a); assert.deepStrictEqual(l[0].pts[0], [0, 10]); assert.deepStrictEqual(l[1].pts[l[1].pts.length - 1], [100, 60]);
});
t('Egy beírt méret átmegy a többire: ami hiányzik vagy ugyanannyi volt; a külön átírt marad; ahová nem fér, oda nem; visszavehető', () => {
  const op = (id, type, wall, left, height, sill) => ({ id, type, wall, left, width: 900, height, ...(type === 'ablak' ? { sill } : { hinge: null, swing: null }) }), home = () => { const h = BARE(); h.rooms.forEach((r, i) => { r.height = i === 1 ? 2500 : 2700; r.openings = []; }); h.links = []; const [a, b, c] = h.rooms; a.openings.push(op('w1', 'ablak', a.walls[0].id, 100, 1500, 900), op('w2', 'ablak', a.walls[2].id, 100, 1500, null), op('d1', 'ajto', a.walls[1].id, 100, 2100)); b.openings.push(op('w3', 'ablak', b.walls[0].id, 100, 600, 1500)); c.openings.push(op('w4', 'ablak', c.walls[0].id, 100, null, null), op('d2', 'ajto', c.walls[1].id, 100, null)); return h; };
  const h = home(), at = id => h.rooms.flatMap(r => r.openings).find(o => o.id === id), set = (id, k, v) => { const was = at(id)[k]; at(id)[k] = v; return ET.sameOpening(h, id, k, was, v); }; let l = set('w1', 'height', 1400); assert.deepStrictEqual(l.map(q => q.id), ['w2', 'w4']); assert.deepStrictEqual([at('w3').height, at('d2').height], [600, null]);
  assert.strictEqual(ET.sameBack(h, l), 2); assert.deepStrictEqual([at('w2').height, at('w4').height], [1500, null]); assert.deepStrictEqual(set('d1', 'height', 2000).map(q => q.id), ['d2']); assert.deepStrictEqual(set('d1', 'swing', 'be').map(q => q.id), ['d2']); assert.deepStrictEqual(set('d1', 'swing', 'ki'), [], 'a nyitás csak oda megy, ahol hiányzik'); assert.deepStrictEqual(set('w1', 'left', 300), []); at('w4').height = null; at('w2').sill = 0; at('w4').sill = 900; assert.deepStrictEqual(set('w2', 'height', 2600).map(q => q.id), [], 'a parapettel együtt nem férne be');
  const rooms = home(), was = rooms.rooms[0].height; rooms.rooms[2].height = null; rooms.rooms[0].height = 2800; l = ET.sameHeight(rooms, rooms.rooms[0].id, was, 2800); assert.strictEqual(rooms.rooms[1].height, 2500, 'a külön átírt marad'); assert.strictEqual(rooms.rooms[2].height, 2800); ET.sameBack(rooms, l); assert.strictEqual(rooms.rooms[2].height, null);
  const fresh = { id: 'u', type: 'ablak', wall: null, left: null, width: null, height: null, sill: null }; ET.sameFresh(h, h.rooms[0], fresh); assert(fresh.height && fresh.sill);
});
t('Nyomvonal-ajánlások: fürdő, vastag cső vízszintes horonyban, húzódoboz, sarok és nyílás, aljzat; 0-val kikapcsol, és nem lesz belőle hiba', () => {
  const T = S.rules, wall = (id, w, pts) => ({ id, a: 'x', b: 'y', runs: [{ on: 'fal', pts }], ...w }), base = (name = 'Szoba', at = 1500) => ({ rooms: [AR('a', 0, 0, 5000, 4000, [AD('a1', 2000)])].map(r => ({ ...r, name })), fittings: [AF('x', 'doboz', 'a', 'a1', 500, 2300), AF('y', 'dugalj', 'a', 'a1', at, 300)] });
  const codes = (h, c, R = T) => { const lay = ET.homeLayout(h.rooms, h.links), was = copy(h), l = ET.routeTips(h, c, lay, R).map(x => x.code); assert.deepStrictEqual(h, was); return l; }, P = (at, height) => ({ id: 'q' + at, room: 'a', wall: 'a1', at, height });
  assert.deepStrictEqual(codes(base(), wall('p', { size: 16 }, [P(1500, 2300)])), []); assert.deepStrictEqual(codes(base('Fürdő'), wall('p', { size: 16 }, [P(1500, 2300)])), ['furdo']); assert.deepStrictEqual(codes(base('Szoba', 1950), wall('p', { size: 16 }, [P(1950, 2300)])), ['szel']); assert.deepStrictEqual(codes(base('Szoba', 1900), wall('p', { size: 16 }, [P(1900, 2300)])), []); assert.deepStrictEqual(codes(base('Szoba', 4950), wall('p', { size: 16 }, [P(4950, 2300)])), ['szel']);
  assert.deepStrictEqual(codes(base('Szoba', 1800), wall('p', { size: 32 }, [P(1800, 2300)])), ['horony']); assert.deepStrictEqual(codes(base('Szoba', 1800), wall('p', { size: 20 }, [P(1800, 2300)])), []); assert.deepStrictEqual(codes(base('Szoba', 1800), wall('p', {}, [P(1800, 2300)])), [], 'ismeretlen méretnél nem találgat');
  const zig = wall('p', { size: 16 }, [P(800, 2300), P(800, 1500), P(1500, 1500)]); assert.deepStrictEqual(codes(base(), zig), ['huzo']); assert.deepStrictEqual(codes(base(), zig, { ...T, tipBends: 0 }), []); assert.deepStrictEqual(codes(base(), wall('p', { size: 16 }, [P(1500, 2300)]), { ...T, tipPull: 2 }), ['huzo']);
  const floor = d => ({ id: 'p', a: 'x', b: 'y', size: 16, runs: [{ on: 'aljzat', pts: [{ id: 'r', room: 'a', x: 500, y: d }, { id: 's', room: 'a', x: 1500, y: d }] }] }), F = { ...T, tipBends: 0 }; assert.deepStrictEqual(codes(base(), floor(100), F), ['aljzat']); assert.deepStrictEqual(codes(base(), floor(300), F), []);
  const off = { ...T, tipEdge: 0, tipFloor: 0, tipPull: 0, tipBends: 0, tipGroove: 0, tipBath: 0 }, { q } = whole(BARE()), lay = ET.homeLayout(q.home.rooms, q.home.links); assert.deepStrictEqual(ET.routeSummary(q.home, null, lay, off), []); const sums = ET.routeSummary(q.home, null, lay, T); sums.forEach(x => assert(x.n === x.pipes.length && x.n > 0 && x.text)); assert(!sums.some(x => x.code === 'szel'), 'az automatikus cső nem megy sarokban'); q.home.pipes.forEach(c => assert(!ET.pipeIssues(q.home, c, lay).some(e => e.level === 'error')));
});

// ---- A csövek térbeli rajza (js/home3d-tube.js), hibalista, túltöltött cső ----
const close3 = (a, b, tol) => assert(Math.abs(a - b) <= tol, a + ' ≠ ' + b), TP = (pipe, on, a, b, size) => ({ pipe, on, size: size || 16, from: { x: a[0], y: a[1], z: a[2] }, to: { x: b[0], y: b[1], z: b[2] } });
t('3D csövek: ami egymáson fut, egymás mellé kerül, átfedés nélkül; az egyedül futó a helyén marad', () => {
  const l = ['a', 'b', 'c'].map(id => TP(id, 'aljzat', [0, 1000, -50], [4000, 1000, -50])).concat(TP('d', 'aljzat', [0, 2500, -50], [4000, 2500, -50])), L = ET.tubeLanes(l, []); assert.strictEqual(L[3], null); assert.deepStrictEqual(L.slice(0, 3).map(x => x.n), [3, 3, 3]);
  for (const s of [1, 6]) { const y = [0, 1, 2].map(i => l[i].from.y + L[i].p[1] + L[i].v[1] * s).sort((a, b) => a - b); assert(y[1] - y[0] >= 16 && y[2] - y[1] >= 16, s + ': ' + y); close3((y[0] + y[2]) / 2, 1000, 1); }
  assert(L.slice(0, 3).every(x => x.p[0] === 0 && x.v[0] === 0 && x.p[2] === 0 && x.v[2] === 0), 'csak oldalra tolódik');
});
t('3D csövek: a sarkon 3×D sugarú ív, a két végén a szerelvényig ér, sehol sem ferde kitérő', () => {
  const l = [TP('a', 'aljzat', [0, 0, -50], [3000, 0, -50], 20), TP('a', 'aljzat', [3000, 0, -50], [3000, 2000, -50], 20)], S = ET.tubePath(l, ET.tubeLanes(l, [])), P = S.map(x => [x.a.p, x.b.p]); assert.deepStrictEqual(P[0][0], [0, 0, -50]); assert.deepStrictEqual(P[P.length - 1][1], [3000, 2000, -50]);
  P.slice(1).forEach((x, i) => close3(Math.hypot(...x[0].map((v, k) => v - P[i][1][k])), 0, .01)); const arc = P.flat().filter(q => q[0] > 2940.1 && q[1] < 59.9); assert(arc.length >= 3); arc.forEach(q => close3(Math.hypot(q[0] - 2940, q[1] - 60), 60, .5)); assert.strictEqual(ET.TUBE_DRAW.bend, 3);
});
t('3D csövek: az erek a csövön belül, egymást nem fedve; a színük: L fekete, K barna, J szürke, N kék, PE zöld-sárga', () => {
  for (const n of [1, 2, 3, 5, 9]) { const c = ET.tubeCores(n); assert.strictEqual(c.length, n); c.forEach((x, i) => { assert(Math.abs(x.at) + x.half <= 1.001, n + '. ' + i); if (i) assert(x.at - c[i - 1].at >= x.half + c[i - 1].half - .001); }); }
  const look = ['L', 'K', 'J', 'N', 'PE'].map(k => JSON.stringify(ET.coreLook(k))); assert.strictEqual(new Set(look).size, 5); assert(ET.coreLook('PE').two); assert(!ET.coreLook('N').two);
});
t('3D: két cső kereszteződése a falban jelzés; a sarkon találkozó és a mennyezetnél leágazó nem', () => {
  const a = TP('a', 'fal', [0, 0, 1000], [3000, 0, 1000]), up = TP('b', 'fal', [1500, 0, 300], [1500, 0, 2300]); assert.deepStrictEqual(ET.pipeCrossings([a, up]).map(x => [x.a, x.b, x.x, x.y, x.z]), [['a', 'b', 1500, 0, 1000]]);
  assert.deepStrictEqual(ET.pipeCrossings([a, TP('b', 'fal', [1500, 0, 1000], [1500, 0, 2300]), TP('c', 'fal', [0, 0, 300], [0, 0, 2300]), TP('d', 'aljzat', [1500, -500, 1000], [1500, 500, 1000]), TP('a', 'fal', [2000, 0, 300], [2000, 0, 2300])]), []);
});
t('3D: a hibalista sorához tartozó hely: cső, szerelvény, nyílás, szoba; ami nincs a képen, null', () => {
  const h = FH([FT('e', 'eloszto', { at: 500, height: 1500 }), FT('d', 'dugalj', { at: 3500 })]); h.pipes = [PP('p', 'e', 'd', RN('fal', WP('1', 'a1', 500, 2400), WP('2', 'a1', 3500, 2400)))]; const m = ET.home3dHome(h, null), f = m.fittings.find(x => x.id === 'd');
  assert.deepStrictEqual(ET.home3dFocus(m, { pipe: 'p', room: 'a' }).at, [2000, m.pipes[1].from.y, 2400]); assert.deepStrictEqual(ET.home3dFocus(m, { fitting: 'd', room: 'a' }).at, [f.x, f.y, f.z]); assert.strictEqual(ET.home3dFocus(m, { room: 'a' }).at[2], 0); assert.deepStrictEqual(ET.home3dFocus(m, { pipe: 'p', x: 1, y: 2, z: 3 }).at, [1, 2, 3]);
  for (const e of [{ pipe: 'nincs' }, { fitting: 'nincs' }, { room: 'nincs' }]) assert.strictEqual(ET.home3dFocus(m, e), null);
});
t('Túltöltött cső: a második cső ugyanazon az úton viszi a felesleges kört; egy körrel nem osztható', () => {
  const p = KP(copy(KF), [HP('p1', 'e', 'd1'), HP('p2', 'd1', 'd2')]); ET.assignCircuit(p, ['d1'], cid(p, 4)); ET.assignCircuit(p, ['d2'], cid(p, 3)); const c = p.home.pipes[0], cs = [3, 4].map(k => ET.circuits(p)[k - 1].dev.circuit.cs); c.size = 16; [...new Set(cs)].forEach(k => ET.setWires(p.home, 'p1', k, 3 * cs.filter(x => x === k).length)); assert.strictEqual(ET.pipeFill(16, c.wires).state, 'nem');
  const all = () => p.home.pipes.filter(x => x.id !== 'p2').flatMap(x => x.wires).reduce((n, w) => n + w.n, 0), n0 = all(); assert.strictEqual(ET.splitPipe(p, 'p1'), 1); const add = p.home.pipes[2]; assert.deepStrictEqual([add.a, add.b, add.size], ['e', 'd1', 16]); assert(add.circuit); assert.strictEqual(all(), n0, 'ér nem vész el');
  const R = ET.homeCircuits(p); assert.deepStrictEqual(R.pipes[add.id], [add.circuit]); assert.strictEqual(R.pipes.p1.length, 1); assert.notStrictEqual(R.pipes.p1[0], add.circuit); assert.deepStrictEqual(R.far, ET.homeCircuits(p).far); for (const x of [c, add]) assert.notStrictEqual(ET.pipeFill(x.size, x.wires).state, 'nem');
  assert.strictEqual(ET.splitPipe(p, 'p1'), 0); assert.strictEqual(ET.splitPipe(p, 'nincs'), 0);
});

// ---- Beolvasott szoba (js/home-scan.js): kitalált minta, a RoomVector fájljainak szerkezetével ----
const { scanFile, scanWall, scanHole, scanAttic } = require('./scan-sample.js');
const lens = r => r.walls.map(w => [w.len, w.turn]);
t('Beolvasás: tetőtéri szoba elforgatva: méretek, ajtó, ablak, belmagasság a legmagasabb pontnál, egyszeri szöveggel', () => {
  for (const deg of [0, 17, 133, 290]) {
    const { room: r, notes } = ET.readScan(scanAttic(deg), 'Tető'); assert.deepStrictEqual(notes, ['A falak nem egyforma magasak, a belmagasság a legmagasabb ponté: 2,60 m.']); assert.strictEqual(r.name, 'Tető'); assert.strictEqual(r.height, 2600); assert.deepStrictEqual(lens(r), [[5000, 'jobb'], [3500, 'jobb'], [5000, 'jobb'], [3500, 'jobb']]);
    const [a, b] = r.openings; assert.deepStrictEqual([a.type, r.walls.findIndex(w => w.id === a.wall), a.left, a.width, a.height, a.hinge, a.swing], ['ajto', 0, 700, 900, 2100, null, null]);
    assert.deepStrictEqual([b.type, r.walls.findIndex(w => w.id === b.wall), b.left, b.width, b.height, b.sill], ['ablak', 1, 300, 1000, 1200, 900]);
  }
});
t('Beolvasás: L alakú szoba beugró sarokkal, egyenes mennyezettel', () => {
  const W = [[0, 0, 5, 0], [5, 0, 5, 2], [5, 2, 3, 2], [3, 2, 3, 4], [3, 4, 0, 4], [0, 4, 0, 0]].map((q, i) => scanWall('Wall' + i, q, 2.7)), { room: r, notes } = ET.readScan(scanFile(W.reverse()), 'L');
  assert.deepStrictEqual(notes, []); assert.deepStrictEqual(lens(r), [[5000, 'jobb'], [2000, 'jobb'], [2000, 'bal'], [2000, 'jobb'], [3000, 'jobb'], [4000, 'jobb']]);
});
t('Beolvasás: ami nem olvasható vagy nem derékszögű, arra érthető hiba jön; a kimaradt fal szóba kerül', () => {
  assert.throws(() => ET.readScan(new ArrayBuffer(10), ''), /nem USDZ/); assert.throws(() => ET.readScan(scanFile([]), ''), /három fal/);
  const sq = [[0, 0, 4, 0], [4, 0, 4, 3], [4, 3, 0, 3], [0, 3, 0, 0]]; assert.throws(() => ET.readScan(scanFile([[0, 0, 4, 0], [4, 0, 5, 3], [5, 3, 0, 3], [0, 3, 0, 0]].map((q, i) => scanWall('Wall' + i, q, 2.7))), ''), /ferde alaprajzú/);
  const out = ET.readScan(scanFile(sq.concat([[1, 1.5, 2, 1.5]]).map((q, i) => scanWall('Wall' + i, q, 2.7))), ''); assert.strictEqual(out.room.walls.length, 4); assert(/1 falat nem/.test(out.notes[0]));
});
t('Beolvasás: két szoba a közös ajtónál fogva összeáll, a másik odafordul', () => {
  const home = { rooms: [ET.readScan(scanAttic(0), 'A').room, ET.readScan(scanAttic(90), 'B').room], links: [] }, [a, b] = home.rooms; ET.linkDoors(home, a.openings[0].id, b.openings[0].id).thick = 100;
  const lay = ET.homeLayout(home.rooms, home.links); assert.strictEqual(lay.doors[0].joined, true); assert.deepStrictEqual(lay.issues.filter(e => e.level === 'error'), []); assert.strictEqual((lay.rooms[1].rot - lay.rooms[0].rot + 4) % 4, 2);
});

// ---- Kézzel húzott vezeték (js/home-pull.js) ----
// e – b doboz – d1, d2, d3, k, l; mindegyik dugalj külön körön
const PULL = () => { const h = BOX(); h.fittings.find(f => f.id === 'd2') || h.fittings.push(AF('d2', 'dugalj', 'a', 'a1', 7000, 300)); h.fittings.push(AF('d3', 'dugalj', 'a', 'a1', 8500, 300)); ['d2', 'd3'].forEach(id => h.pipes.push({ id: 'p' + id, a: 'b', b: id, runs: [{ on: 'fal', pts: [] }] })); const p = plan(h), c = ET.circuits(p).map(x => x.dev); c.forEach(d => { d.circuit.cs = 1.5; }); return { p, c, pipe: id => p.home.pipes.find(q => q.id === id), n: id => ET.wireCount(p.home.pipes.find(q => q.id === id).wires), V: () => ET.boxView(p, 'b') }; };
t('Vezeték húzása: egy dobozon 3 kör megy át, csak az elsőt kell kötni, a másik kettő egyben megy tovább; törölve minden a régi', () => {
  const { p, c, pipe, n, V } = PULL(); assert(c.length >= 3); const start = copy(p.home); ['d1', 'd2', 'd3'].forEach((id, i) => { const r = ET.pullWire(p, ['e', id], c[i].id); assert(r.ok, r.text); assert.deepStrictEqual(ET.pullById(p.home, r.made[0]).pipes, ['pe', id === 'd1' ? 'pd' : 'p' + id]); assert.strictEqual(ET.fittingById(p.home, id).circuit, c[i].id); });
  assert.deepStrictEqual([n('pe'), n('pd'), n('pd2')], [9, 3, 3]); assert.strictEqual(V().joins.length, 0); assert.strictEqual(V().free, 0, 'az átmenő nem bekötetlen'); assert(V().pipes.flatMap(q => q.cores).every(x => x.thru)); assert(pipe('pe').size && pipe('pe').follow);
  // az első kör a dobozban elágazik: a táp egyszer megy az elosztótól, a kötés csak ezé a köré
  assert(ET.pullWire(p, ['k', 'l'], c[0].id).ok); assert(ET.pullWire(p, ['b', 'k']).ok); assert.strictEqual(n('pe'), 9); assert.deepStrictEqual([n('pk'), n('pl')], [2, 3]); assert.strictEqual(ET.fittingById(p.home, 'k').pair, ET.fittingById(p.home, 'l').pair);
  assert.deepStrictEqual(V().joins.map(j => [j.auto, j.ends.length, j.ends[0].role, j.issues.length]), [[true, 3, 'L', 0], [true, 3, 'N', 0], [true, 3, 'PE', 0]], 'az elágazó kört magától köti'); assert.strictEqual(V().free, 0); assert(V().pipes.flatMap(q => q.cores).filter(x => x.circuit !== c[0].id).every(x => x.thru)); assert(!ET.fittingById(p.home, 'b').joins);
  // amit ő bont, az bontva marad; két koppintás: ugyanannak az érnek mindhárom vége egy kötésbe kerül
  { const q = copy(p); for (let i = 0; i < 3; i++) assert(ET.dropJoin(q, 'b', 0)); ET.keepPulls(q); ET.keepJoins(q); const waits = () => ET.boxView(q, 'b').pipes.flatMap(z => z.cores).filter(x => x.wait); assert.strictEqual(ET.boxView(q, 'b').joins.length, 0); assert(waits().length === 9 && waits().every(x => x.circuit === c[0].id && x.wait.length === 3 && /^Te bontottad/.test(x.why))); assert.deepStrictEqual(ET.normalize(copy(q), S).home, q.home);
    const [a, b] = waits().filter(x => x.role === 'N'); assert(ET.joinEnds(q, 'b', a.end, b.end)); const w = ET.boxView(q, 'b'); assert.deepStrictEqual(w.joins.map(j => [j.ends.length, j.ends[0].role, j.issues.length]), [[3, 'N', 0]]); assert.strictEqual(w.free, 6); }
  assert.deepStrictEqual(ET.normalize(copy(p), S).home, p.home); const same = ET.pullWire(p, ['d1', 'e']); assert(!same.ok && same.same.length === 1);
  assert(!ET.setWires(p.home, 'pe', 1.5, 8)); assert(ET.addWires(p.home, 'pe', 1.5, 1)); ET.addWires(p.home, 'pe', 1.5, -1);
  assert(ET.dropPull(p, p.home.pulls.filter(u => u.b === 'd2').map(u => u.id))); assert.deepStrictEqual([n('pe'), n('pd2'), 'pulled' in pipe('pd2')], [6, 0, false]); assert(ET.dropPull(p, p.home.pulls.map(u => u.id))); assert.deepStrictEqual(p.home.pipes, start.pipes);
});
t('Kötődoboz: az összetartozó erek maguktól; külön kör, más keresztmetszet, játszószál, másik kapcsoló ere nem; az okát megmondja; kivett ér nem kerül vissza', () => {
  const { p, c, V } = PULL(), all = () => V().pipes.flatMap(q => q.cores), knots = () => V().joins.map(j => j.ends.map(x => x.pipe + ' ' + x.role).sort().join(', ')).sort(), why = (pipe, role) => all().find(x => x.pipe === pipe && x.role === role).why, end = (pipe, role) => all().find(x => x.pipe === pipe && x.role === role).end;
  ET.assignCircuit(p, ['d1', 'd2'], c[0].id); ET.assignCircuit(p, ['d3'], c[1].id); ['pe', 'pd', 'pd2', 'pd3'].forEach(id => ET.takeOffer(p, id));
  assert.deepStrictEqual(knots(), ['L', 'N', 'PE'].map(r => ['pd', 'pd2', 'pe'].map(x => x + ' ' + r).join(', '))); assert(all().filter(x => x.pipe === 'pd3').every(x => x.thru), 'a másik kör egyben megy át'); assert.strictEqual(V().free, 0); assert(V().joins.every(j => new Set(j.ends.map(x => x.circuit)).size === 1));
  // kivétel, majd kézzel vissza; a kötés a felhasználóé lesz
  assert(ET.splitCore(p, 'b', end('pd', 'N'))); ET.keepJoins(p); assert(knots().includes('pd2 N, pe N')); assert(/^Te bontottad/.test(why('pd', 'N'))); assert.deepStrictEqual(ET.normalize(copy(p), S).home, p.home); assert(ET.joinEnds(p, 'b', end('pd', 'N'), end('pe', 'N'))); assert(knots().includes('pd N, pd2 N, pe N')); assert(!('loose' in ET.fittingById(p.home, 'b'))); assert.strictEqual(V().joins.filter(j => !j.auto).length, 1);
  // a felhasználó hibás kötését nem bővíti
  { const q = copy(p); ET.joinCores(q.home, 'b', end('pd3', 'L'), end('pd', 'PE')); assert(ET.boxView(q, 'b').joins.some(j => j.ends.length === 2 && j.issues.length)); assert(ET.boxView(q, 'b').joins.some(j => j.auto && j.ends.map(x => x.pipe + x.role).sort().join() === 'pd2PE,pePE')); }
  ET.setWires(p.home, 'pd2', 1.5, 0); ET.setWires(p.home, 'pd2', 2.5, 3); all().filter(x => x.pipe === 'pd2').forEach(x => assert(x.join < 0)); assert.strictEqual(all().find(x => x.pipe === 'pd2').why, all().find(x => x.pipe === 'pd2').role ? 'Eltér a keresztmetszete: ' + ET.csText(2.5) + ' és ' + ET.csText(1.5) + '.' : 'Nincs megadva, melyik ér.');
  const bad = copy(p); ET.fittingById(bad.home, 'b').loose = ['a|b', 'a|b', 7, 'rossz']; ET.fittingById(bad.home, 'd1').loose = ['a|b']; const n = ET.normalize(bad, S).home; assert.deepStrictEqual(n.fittings.map(x => x.loose).filter(Boolean), [['a|b']]); ET.keepJoins({ home: n }); assert(!n.fittings.some(x => x.loose), 'a megszűnt cső vége kikerül');
  // kapcsolt fázis csak a saját lámpájához, játszószál semmihez
  const q = plan(BOX()), r = ET.circuits(q)[0].dev, W = () => ET.boxView(q, 'b'); r.circuit.cs = 1.5; q.home.fittings.push(AF('k2', 'kapcsolo', 'a', 'a1', 6000, 1100), AL('l2', 'a', 5000, 2000)); q.home.pipes.push(...[['pk2', 'k2'], ['pl2', 'l2']].map(([id, b]) => ({ id, a: 'b', b, runs: [{ on: 'fal', pts: [] }] })));
  ['pk', 'pk2', 'pl', 'pl2'].forEach(id => { ET.setWires(q.home, id, 1.5, 3); }); ET.assignCircuit(q, ['k', 'k2', 'l', 'l2'], r.id); const K = () => { const l = W().pipes.flatMap(z => z.cores).filter(x => x.role === 'K'); return [l.length, W().joins.filter(j => j.ends[0].role === 'K').map(j => j.ends.map(x => x.pipe).sort().join())]; };
  ['pk', 'pk2'].forEach(id => { const x = W().pipes.find(z => z.id === id).cores[1]; ET.nameCore(q.home, x.end, 'K'); }); assert.deepStrictEqual(K(), [4, []]); assert(W().pipes.flatMap(z => z.cores).filter(x => x.role === 'K').every(x => /Nem egyértelmű/.test(x.why))); ET.setPair(q.home, ['k', 'l'], 1); ET.setPair(q.home, ['k2', 'l2'], 2);
  assert.deepStrictEqual(K()[1].sort(), ['pk,pl', 'pk2,pl2']); W().pipes.flatMap(z => z.cores).filter(x => x.role === 'K').forEach(x => ET.nameCore(q.home, x.end, 'J')); assert(W().pipes.flatMap(z => z.cores).filter(x => x.role === 'J').every(x => x.join < 0 && /Játszószál/.test(x.why)));
});
t('Vezeték húzása: több ponton végig; hiányzó cső, két kör, ismeretlen kör és keresztmetszet; törölt cső; meglévő erek nem duplázódnak; kézi kötés az átmenőn', () => {
  let { p, c, pipe, n, V } = PULL(); const h = p.home; assert.strictEqual(ET.pullPlan(p, ['e', 'd1']).ask, 'kor'); assert.strictEqual(ET.pullWire(p, ['e', 'b', 'd1', 'b', 'd2'], c[0].id).made.length, 2); assert.deepStrictEqual(h.pulls.map(u => [u.a, u.b]), [['e', 'd1'], ['d1', 'd2']]); assert.deepStrictEqual([n('pe'), n('pd'), n('pd2')], [3, 3, 3]);
  ET.assignCircuit(p, ['d3'], c[1].id); assert(/Nem egy körön vannak: .* [0-9]+\. kör, .* [0-9]+\. kör/.test(ET.pullPlan(p, ['d1', 'd3']).text)); c[1].circuit.cs = null; assert(/keresztmetszete/.test(ET.pullPlan(p, ['e', 'd3']).text)); c[1].circuit.cs = 2.5;
  ET.removePipe(h, 'pd3'); const g = ET.pullPlan(p, ['e', 'd3']); assert(/Itt hiányzik/.test(g.text)); assert(g.gap.includes('d3')); const was = copy(p); assert(!ET.pullWire(p, ['e', 'd3']).ok); assert.deepStrictEqual(p, was);
  ET.removePipe(h, 'pd2'); ET.keepPulls(p); assert.deepStrictEqual(h.pulls.map(u => u.b), ['d1']); assert.deepStrictEqual([n('pe'), n('pd')], [3, 3]);
  const at = id => V().pipes.find(q => q.id === id).cores.find(x => x.role === 'L').end; assert(ET.joinEnds(p, 'b', at('pe'), at('pd'), ET.homeCircuits(p))); assert.deepStrictEqual(V().joins.map(j => j.ends.length), [2]); assert.deepStrictEqual(V().pipes.flatMap(q => q.cores).filter(x => x.thru).map(x => x.role), ['N', 'PE', 'N', 'PE']); assert.strictEqual(V().free, 0);
  ({ p, c, pipe, n, V } = PULL()); ET.assignCircuit(p, ['d1'], c[0].id); ['pe', 'pd'].forEach(id => ET.takeOffer(p, id)); assert(ET.pullWire(p, ['e', 'd1']).ok); assert.deepStrictEqual([n('pe'), n('pd')], [3, 3], 'a javaslatból már bent volt');
  c[0].circuit.cs = 2.5; ET.keepPulls(p); assert.deepStrictEqual(pipe('pd').wires, [{ n: 3, cs: 2.5 }]);
});
t('Vezeték húzása: váltókapcsolók egy dobozból és kapcsolón át felfűzve', () => {
  let { p, c, n, V } = PULL(); const h = p.home; h.fittings.find(f => f.id === 'k').kind = 'valto'; h.fittings.find(f => f.id === 'd1').kind = 'valto';
  assert(ET.pullWire(p, ['k', 'd1'], c[0].id).ok); assert(ET.pullWire(p, ['d1', 'l']).ok); assert(ET.pullWire(p, ['e', 'k']).ok); assert.deepStrictEqual(['pe', 'pk', 'pd', 'pl'].map(n), [3, 3, 3, 3]); assert.strictEqual(V().free, 0); assert.strictEqual(V().joins.length, 0, 'két váltó, egy lámpa: minden szál egyben megy át');
  ({ p, c, n, V } = PULL()); p.home.pipes = [['q1', 'e', 'k'], ['q2', 'k', 'l']].map(([id, a, b]) => ({ id, a, b, runs: [{ on: 'fal', pts: [] }] })); assert(ET.pullWire(p, ['e', 'k', 'l'], c[0].id).ok); assert.deepStrictEqual(['q1', 'q2'].map(n), [3, 3], 'a kapcsolón át: kapcsolt, nulla, föld');
});
// Szilveszter iPades próbája, 2026-12-28: a cső a kapcsolón át a dugaljig megy, az elosztóból a kapcsolóba csak a fázist húzná
t('Vezeték húzása: a csövön ülő kapcsoló is végpont; külön húzott fázis, nulla, föld összeadódik', () => {
  const make = way => { const h = { rooms: [AR('a', 0, 0, 6000, 4000)], fittings: [AF('e', 'eloszto', 'a', 'a1', 600, 1500), AF('b', 'doboz', 'a', 'a1', 2600, 2300), AF('k', 'kapcsolo', 'a', 'a1', 3600, 1100), AF('d', 'dugalj', 'a', 'a1', 3600, 300)], pipes: [{ id: 'pe', a: 'e', b: 'b', size: 20, runs: [{ on: 'fal', pts: [{ id: 'x1', room: 'a', wall: 'a1', at: 600, height: 2300 }] }] }, way ? { id: 'pd', a: 'd', b: 'b', runs: [{ on: 'fodem', pts: [] }] } : { id: 'pd', a: 'b', b: 'd', size: 20, runs: [{ on: 'fal', pts: [{ id: 'x2', room: 'a', wall: 'a1', at: 3600, height: 2300 }] }] }] }, p = plan(h), c = ET.circuits(p)[0].dev; c.circuit.cs = 1.5; return { p, c }; };
  for (const way of [false, true]) {
    const { p, c } = make(way), h = () => p.home, by = id => h().pipes.find(q => q.id === id), len = () => h().pipes.reduce((s, q) => s + ET.pipeShape(h(), q).len, 0), L = len(), at = q => ET.wireCount(q.wires); assert(ET.pullWire(p, ['e', 'd'], c.id).ok); const was = copy(p); assert.strictEqual(ET.pullPlan(p, ['e', 'k'], c.id, ['L']).legs[0].kinds[0], 'L'); assert.deepStrictEqual(p, was, 'a terv érintetlen');
    const r = ET.pullWire(p, ['e', 'k'], c.id, ['L']); assert(r.ok, r.text); assert.strictEqual(h().pipes.length, 3); assert.strictEqual(len(), L, 'a csövek hossza nem változik'); assert(h().pipes.every(q => at(q) === 3)); const all = h().pulls.find(u => u.b === 'd'); assert.strictEqual(all.pipes.length, 3); assert.strictEqual(h().pulls.length, 2); assert.deepStrictEqual(h().pulls[1].kinds, ['L']); assert(h().pipes.every(q => !ET.pipeShape(h(), q).issues.some(e => e.level === 'error')));
    assert(ET.dropPull(p, [all.id])); const top = by(h().pulls[0].pipes[1]), low = h().pipes.find(q => q !== top && q.id !== 'pe'); assert.deepStrictEqual([at(by('pe')), at(top), low.wires ? at(low) : 0], [1, 1, 0], 'csak a fázis'); assert.deepStrictEqual(Object.keys(top.pulled), [c.id + '.L']);
    assert(ET.pullWire(p, ['e', 'k'], null, ['L']).same); assert(ET.pullWire(p, ['k', 'e'], null, ['N', 'L']).ok); assert.strictEqual(at(top), 2); assert(ET.pullWire(p, ['e', 'k'], null, ['PE']).ok); assert.strictEqual(at(by('pe')), 3); assert.deepStrictEqual(ET.normalize(copy(p), S).home, p.home);
    const bad = copy(p); bad.home.pulls[0].kinds = ['rossz']; assert(!('kinds' in ET.normalize(bad, S).home.pulls[0]));
  }
  const { p, c } = make(false); p.home.fittings.find(f => f.id === 'k').at = 3700; assert(ET.pullPlan(p, ['e', 'k'], c.id).gap, 'ami nincs a csövön, ahhoz cső kell');
  { const { p, c } = PULL(); assert(ET.pullWire(p, ['k', 'l'], c[0].id, ['K']).ok); assert(p.home.pipes.filter(q => q.pulled).every(q => Object.keys(q.pulled).every(k => ET.pulledCore(k).role === 'K')), 'kapcsoló és lámpa közt a kapcsolt ér'); }
});
// Szilveszter, 2026-12-28: a kapcsolóba behúzott fázis után a kapcsolóból a lámpába a kapcsolt szál, két váltó közt a játszószál megy
t('Vezeték húzása: kapcsolt fázis és játszószál; az ajánlott ér; utólag más ér; a régi húzás átalakul', () => {
  const roles = (p, id) => Object.keys((p.home.pipes.find(q => q.id === id) || {}).pulled || {}).map(k => ET.pulledCore(k).role).sort().join(); let { p, c, n, V } = PULL(); const f = id => ET.fittingById(p.home, id);
  assert(ET.pullWire(p, ['e', 'k'], c[0].id, ['L']).ok); assert.strictEqual(ET.pullLive(p.home, 'k'), 'K'); assert.strictEqual(ET.pullLive(p.home, 'k', 'l'), 'K'); assert.strictEqual(ET.pullLive(p.home, 'l', 'k'), 'K'); assert.strictEqual(ET.pullLive(p.home, 'e', 'k'), 'L'); assert.strictEqual(ET.pullLive(p.home, 'e', 'l'), 'L');
  assert(!f('k').pair); assert(ET.pullWire(p, ['e', 'l'], c[0].id, ['N', 'PE']).ok); assert.strictEqual(roles(p, 'pl'), 'N,PE'); assert(!f('l').pair, 'nulla és föld nem párosít'); const r = ET.pullWire(p, ['k', 'l'], null, ['K']); assert(r.ok, r.text); assert(f('k').pair && f('k').pair === f('l').pair);
  assert.deepStrictEqual(['pe', 'pk', 'pl'].map(x => roles(p, x)), ['L,N,PE', 'K,L', 'K,N,PE']); assert.strictEqual(V().free, 0); assert(V().pipes.flatMap(q => q.cores).filter(x => x.role === 'K').every(x => x.thru));
  const id = r.made[0]; assert(ET.setPullKinds(p, id, ['L'])); assert.deepStrictEqual(['pk', 'pl'].map(x => roles(p, x)), ['L', 'L,N,PE']); assert(!ET.setPullKinds(p, id, ['L'])); assert(ET.setPullKinds(p, id, ['K'])); assert.deepStrictEqual([n('pk'), n('pl')], [2, 3]); assert.deepStrictEqual(ET.normalize(copy(p), S).home, p.home);
  const old = copy(p); old.home.pulls.forEach(u => { u.cores = u.kinds.map(k => k === 'K' ? 'L' : k); delete u.kinds; }); assert.deepStrictEqual(ET.normalize(old, S).home.pulls, p.home.pulls);
  ({ p, c, n, V } = PULL()); f('k').kind = 'valto'; f('d1').kind = 'valto'; assert(ET.pullWire(p, ['e', 'k'], c[0].id, ['L']).ok); assert.strictEqual(ET.pullLive(p.home, 'k'), 'J'); assert.strictEqual(ET.pullLive(p.home, 'k', 'd1'), 'J');
  assert(ET.pullWire(p, ['k', 'd1'], null, (a, b) => [ET.pullLive(p.home, a, b)]).ok); assert.strictEqual(roles(p, 'pd'), 'J,J'); assert.strictEqual(roles(p, 'pk'), 'J,J,L'); assert.strictEqual(ET.pullLive(p.home, 'd1'), 'K'); assert(ET.pullWire(p, ['d1', 'l'], null, ['K']).ok); assert.strictEqual(roles(p, 'pd'), 'J,J,K'); assert.strictEqual(roles(p, 'pl'), 'K'); assert.strictEqual(V().free, 0);
});

// Szilveszter, 2026-12-28: hosszan nyomva kiírja, milyen vezeték, be van-e kötve, és ha nincs, mi hiányzik
t('Információs ablak: a bekötés az elosztóig követve; a hiányzó ér, a megkötetlen doboz és az ismeretlen szerep külön; semmit nem módosít', () => {
  const { p, c, V } = PULL(), info = w => ET.infoOf(p, w), miss = w => info(w).miss; assert.deepStrictEqual([info({ fit: 'd1' }).ok, miss({ fit: 'd1' })], [false, ['Nincs körhöz rendelve.']]); assert.strictEqual(info({ ring: c[0].id }).say, 'Még nincs szerelvénye'); assert.strictEqual(info({ ring: 'nincs' }), null);
  assert(ET.pullWire(p, ['e', 'd1'], c[0].id).ok); let q = info({ fit: 'd1' }); assert.deepStrictEqual([q.ok, q.ring, q.miss], [true, c[0].id, []]); assert.deepStrictEqual(q.rows.find(r => r.k === 'Erek').roles, ['L', 'N', 'PE']); assert(/1,5 mm²/.test(q.rows.find(r => r.k === 'Vezeték').v)); q = info({ ring: c[0].id }); assert.strictEqual(q.say, 'Be van kötve'); assert(/^Elosztó → /.test(q.rows.find(r => r.k === 'Honnan hová').v));
  // csak a fázis: a nulla és a föld hiányzik
  assert(ET.pullWire(p, ['e', 'd2'], c[1].id, ['L']).ok); assert.deepStrictEqual(miss({ fit: 'd2' }), ['A nulla nincs behúzva idáig.', 'A föld nincs behúzva idáig.']); assert.strictEqual(info({ ring: c[1].id }).say, '0 / 1 szerelvény van bekötve'); assert(/a nulla nincs behúzva/.test(miss({ ring: c[1].id })[0]));
  // elágazás a dobozban: magától megkötve jó; felbontva megmondja, hol és miért; megkötve jó, a kapcsolt fázis a kapcsolóig
  assert(ET.pullWire(p, ['k', 'l'], c[0].id).ok); assert(ET.pullWire(p, ['b', 'k']).ok); assert.deepStrictEqual(['l', 'b'].map(id => miss({ fit: id })), [[], []]); for (let i = 0; i < 3; i++) assert(ET.dropJoin(p, 'b', 0)); assert(miss({ fit: 'l' }).some(x => /^A nulla nincs megkötve: Kötődoboz/.test(x)), miss({ fit: 'l' }).join()); assert.strictEqual(info({ fit: 'b' }).ok, false); assert(/9 ér nincs megkötve/.test(info({ fit: 'b' }).say)); assert(miss({ fit: 'b' }).some(x => /1\. kör, nulla: te bontottad fel/.test(x)), miss({ fit: 'b' }).join()); assert(!miss({ fit: 'l' }).some(x => /kapcsolt/.test(x)), 'az egyben megy a kapcsolóig');
  const was = copy(p); ['pipe', 'fit', 'ring'].forEach(k => (k === 'pipe' ? p.home.pipes : k === 'fit' ? p.home.fittings : c).forEach(x => assert(info({ [k]: x.id }).title))); p.home.pulls.forEach(u => assert(info({ pull: u.id }).title)); assert.deepStrictEqual(p, was);
  ['L', 'N', 'PE'].forEach(r => { const [a, b] = V().pipes.flatMap(x => x.cores).filter(x => x.wait && x.role === r); assert(ET.joinEnds(p, 'b', a.end, b.end)); }); assert.deepStrictEqual(['l', 'k', 'd1', 'b'].map(id => [info({ fit: id }).ok, miss({ fit: id })]), [[true, []], [true, []], [true, []], [true, []]]); const end = V().pipes[0].cores[0].end; assert.strictEqual(ET.infoOf(p, { end, fit: 'b' }).ok, true);
  // ismeretlen szerepű érről nem állít hiányt
  p.home.pipes.push({ id: 'px', a: 'b', b: 'd3', runs: [{ on: 'fal', pts: [] }], wires: [{ n: 4, cs: 6 }] }); p.home.fittings.find(f => f.id === 'd3').circuit = c[2].id; assert(miss({ fit: 'd3' }).some(x => /szerepe nincs megadva/.test(x)), miss({ fit: 'd3' }).join()); assert(!miss({ fit: 'd3' }).some(x => /behúzva/.test(x)));
  const e = info({ pipe: 'pe' }); assert.strictEqual(e.say, 'Elfér benne'); assert.strictEqual(e.rows.filter(r => r.ring).length, 2); assert.strictEqual(info({ fit: 'e' }).say, '1 / 3 kör van bekötve');
});
t('Klíma, főzőlap, sütő: saját kör a megfelelő kismegszakítóval és keresztmetszettel; a szoba dugaljai nem a sütő körére kerülnek; fázisjelzés', () => {
  const make = (supply, kinds) => { const h = PLAN_HOME(); h.fittings = h.fittings.filter(f => f.id !== 'x1'); h.rooms[1].name = 'Konyha'; kinds.forEach((k, i) => h.fittings.push(AF('g' + i, k, 'b', 'b1', 1000 + 900 * i, 700))); const p = bareP(h); p.meta.supply = supply; Object.assign(p.cabinet, { rows: 4, modules: 18 }); while (p.rows.length < 4) p.rows.push([]); return p; };
  const facts = (supply, kinds) => { const p = make(supply, kinds), r = ET.addCircuits(p, ET.circuitGroups(p), {}, S); assert(r.ok); return kinds.map((k, i) => { const c = ET.find(p, ET.fittingById(p.home, 'g' + i).circuit).dev; return [c.circuit.name, c.circuit.ctype, c.params.poles, c.params.char + c.params.In, c.circuit.cs]; }); };
  assert.deepStrictEqual(facts('3F', ['klima', 'fozolap3', 'suto']), [['Konyha klíma', 'klima', '1P', 'C16', 2.5], ['Konyha főzőlap', 'tuzhely', '3P', 'B16', 2.5], ['Konyha sütő', 'dugalj', '1P', 'B16', 2.5]]);
  assert.deepStrictEqual(facts('1F', ['fozolap1']), [['Konyha főzőlap', 'tuzhely', '1P', 'B32', 6]]); assert.deepStrictEqual(facts('3F', ['fozolap1'])[0].slice(2), ['1P', 'B32', 6]); assert.deepStrictEqual(facts('1F', ['fozolap3'])[0].slice(2), ['1P', 'B32', 6]);
  // a saját szabály vastagabbat is kérhet
  const own = copy(S); own.rules.maxMcb[6] = 25; assert.strictEqual(ET.hintCircuit(ET.newDevice('mcb', own, '1F'), { ctype: 'tuzhely', name: 'x', size: true }, own).circuit.cs, 10);
  const p = make('3F', ['suto', 'fozolap3', 'fozolap1', 'klima']), g = ET.circuitGroups(p).filter(x => x.fits[0] === 'g0'); ET.addCircuits(p, g, {}, S); assert.strictEqual(ET.circuitGroups(p).find(x => x.fits[0] === 'd3').to, null, 'a dugaljak nem a sütő körére');
  const at = id => ET.fittingById(p.home, id), oven = at('g0').circuit; assert.strictEqual(ET.phaseNote(p, at('g1')), null); at('g1').circuit = oven; assert(/köre .*egyfázisú/.test(ET.phaseNote(p, at('g1')))); p.meta.supply = '1F'; assert(/betápja egyfázisú/.test(ET.phaseNote(p, at('g1')))); assert.strictEqual(ET.phaseNote(p, at('g2')), null);
  at('g3').height = 2200; at('g1').height = 600; assert.deepStrictEqual([ET.knownHeights(p.home, 'klima'), ET.knownHeights(p.home, 'fozolap1')], [[2200], [700, 600]], 'gépenként külön'); assert.deepStrictEqual(ET.normalize(copy(p), S).home, p.home);
});
t('Betápváltás a lakásban: a háromfázisú főzőlap köre és a szekrény készülékei 3 fázisúak, a többi kör szétosztva; ha nem fér el, nagyobb szekrény; vissza is', () => {
  const p = ET.newProject(S, ET.NEW_PLAN), h = PLAN_HOME(); h.rooms[1].name = 'Konyha'; ['klima', 'fozolap3', 'suto'].forEach((k, i) => h.fittings.push(AF('g' + i, k, 'b', 'b1', 1000 + 900 * i, 700))); p.home = h;
  assert(ET.addCircuits(p, ET.circuitGroups(p), {}, S).ok); assert(ET.buildCabinet(p, ET.fiPlan(p, RULES(6)), S, { In: 40, sort: true }).ok); const of = id => ET.find(p, ET.fittingById(p.home, id).circuit).dev, face = d => [d.params.poles, d.params.char + d.params.In, d.circuit.cs, d.circuit.phase]; assert.deepStrictEqual(face(of('g1')), ['1P', 'B32', 6, 'L1']);
  const order = ET.allDevices(p).filter(d => d.type !== 'fokapocs').map(d => d.id), r = ET.switchSupply(p, '3F', S); assert.deepStrictEqual([r.ok, r.over, r.left], [true, [], []]); assert(r.grew, 'két sorban nem férne el'); assert(p.rows.every(row => ET.rowUsed(row) <= p.cabinet.modules));
  assert.deepStrictEqual(face(of('g1')), ['3P', 'B16', 2.5, '3F']); assert(ET.rcds(p).every(f => f.params.poles === '4P')); assert.deepStrictEqual(ET.allDevices(p).filter(d => d.type !== 'fokapocs').map(d => d.id), order, 'a sorrend marad'); assert.deepStrictEqual([...new Set(ET.circuits(p).map(c => c.dev.circuit.phase))].sort(), ['3F', 'L1', 'L2', 'L3']);
  assert(!ET.analyze(p, S).issues.some(i => /aszimmetria|egyfázisú betáp|Kifogyott/.test(i.title))); assert.strictEqual(ET.phaseNote(p, ET.fittingById(p.home, 'g1')), null);
  ET.switchSupply(p, '1F', S); assert.deepStrictEqual(face(of('g1')), ['1P', 'B32', 6, 'L1']); assert(ET.rcds(p).every(f => f.params.poles === '2P'));
  // amit kézzel írtak át, abból csak a pólusszám változik
  of('g1').params.In = 25; ET.switchSupply(p, '3F', S); assert.deepStrictEqual(face(of('g1')), ['3P', 'B25', 6, '3F']);
  // új terv 3 fázison: az automata körök rögtön szétosztva
  const q = ET.newProject(S, ET.NEW_PLAN); q.home = PLAN_HOME(); ET.switchSupply(q, '3F', S); ET.addCircuits(q, ET.circuitGroups(q), {}, S); assert.strictEqual(new Set(ET.circuits(q).map(c => c.dev.circuit.phase)).size, 3);
});
t('Egész lakás egyszerre: a gépek a hozzájuk való vezetéket kapják', () => {
  for (const o of [{}, { star: true }, { star: true, ring: true, join: true, boxes: 'szoba' }]) {
    const h = BARE(); h.fittings.push(...['fozolap3', 'klima'].map((k, i) => ({ id: 'g' + i, kind: k, room: 'nap', name: '', circuit: null, on: 'fal', wall: 'nap2', at: 2500 + i * 1000, height: 600 }))); const { q, a } = whole(h, o, p => { p.meta.supply = '3F'; }), T = ET.wireTrace(q);
    assert(!/Háromfázisú|főzőlap/.test(a.res.notes.map(x => x.text).join('|')), a.res.notes.map(x => x.text).join('|')); const cores = id => q.home.pipes.filter(c => c.a === id || c.b === id).flatMap(c => T.cores(c)).filter(x => x.circuit === ET.fittingById(q.home, id).circuit).map(x => x.role + ' ' + x.cs);
    assert.deepStrictEqual(cores('g0'), ['L1 2.5', 'L2 2.5', 'L3 2.5', 'N 2.5', 'PE 2.5']); assert.deepStrictEqual(cores('g1'), ['L 2.5', 'N 2.5', 'PE 2.5']); assert(T.state('g0').ok, T.state('g0').miss.join());
  }
});

// Szilveszter, 2026-12-28: a kézi vezetékezés „borzalom”: egy szerelvényre koppintva minden ere a helyére kerül, a kapcsolójával együtt
t('Egyben bekötés: egy szerelvény minden ere; párosít, körét kitalálja; hiányzó csőnél szól; semmit nem húz kétszer', () => {
  const ok = (p, id) => ET.infoOf(p, { fit: id }).ok; let { p, c, n } = PULL(), was = copy(p); assert.strictEqual(ET.likelyRing(p, 'l'), null); let r = ET.wireFit(p, 'l'); assert.deepStrictEqual([r.ok, r.ask], [false, 'kor']); assert.deepStrictEqual(p, was, 'kérdésnél a terv érintetlen');
  r = ET.wireFit(p, 'l', c[0].id); assert(r.ok, r.text); assert.deepStrictEqual(r.fits.slice().sort(), ['k', 'l']); assert.deepStrictEqual([ok(p, 'l'), ok(p, 'k')], [true, true]); assert.strictEqual(ET.fittingById(p.home, 'k').pair, ET.fittingById(p.home, 'l').pair); assert.deepStrictEqual([n('pe'), n('pk'), n('pl')], [3, 2, 3]); assert.deepStrictEqual(ET.normalize(copy(p), S).home, p.home);
  was = copy(p); for (const id of ['l', 'k']) { r = ET.wireFit(p, id); assert(!r.ok && r.same, id); assert.deepStrictEqual(p, was); }
  // a szoba dugaljköre: az első után a többi nem kérdez
  assert.strictEqual(ET.wireFit(p, 'd1').ask, 'kor'); assert(ET.wireFit(p, 'd1', c[1].id).ok); assert.strictEqual(ET.likelyRing(p, 'd2'), c[1].id); r = ET.wireFit(p, 'd2'); assert(r.ok, r.text); assert.strictEqual(r.circuit, c[1].id); assert(ok(p, 'd1') && ok(p, 'd2'));
  // félbehagyott: csak a fázis volt bent a kapcsolóig, a többit pótolja
  ({ p, c, n } = PULL()); assert(ET.pullWire(p, ['e', 'k'], c[0].id, ['L']).ok); r = ET.wireFit(p, 'l'); assert(r.ok, r.text); assert(ok(p, 'l') && ok(p, 'k')); assert.deepStrictEqual([n('pe'), n('pk'), n('pl')], [3, 2, 3]);
  // hiányzó cső: megmondja, hol, és semmi nem marad félig
  ({ p, c } = PULL()); ET.removePipe(p.home, 'pd3'); was = copy(p); r = ET.wireFit(p, 'd3', c[0].id); assert(!r.ok && r.gap && r.gap.includes('d3'), JSON.stringify(r)); assert.deepStrictEqual(p, was);
  // két lámpa egy kapcsolóhoz: megkérdezi a párját; megadva megy
  ({ p, c } = PULL()); p.home.fittings.push({ ...copy(ET.fittingById(p.home, 'l')), id: 'l2', x: ET.fittingById(p.home, 'l').x + 500 }); was = copy(p); assert.strictEqual(ET.wireFit(p, 'l', c[0].id).ask, 'par'); assert.deepStrictEqual(p, was); assert(ET.wireFit(p, 'l', c[0].id, 'k').ok); assert(ok(p, 'l'));
  // elosztó nélkül szól
  p.home.fittings = p.home.fittings.filter(f => f.kind !== 'eloszto'); assert(/elosztó/.test(ET.wireFit(p, 'd2', c[0].id).text));
});
// Szilveszter, 2026-12-28: „az ajtó útba van”: a 3D képen a nyitott ajtólap nem takar falat, csövet
t('3D ajtólap: a képre csak a padlón fekvő csík marad belőle, a nyílás és a tok a régi', () => {
  const h = { rooms: [AR('a', 0, 0, 6000, 4000)], fittings: [], pipes: [] }; h.rooms[0].height = 2700; h.rooms[0].openings = [{ id: 'o', type: 'ajto', wall: h.rooms[0].walls[0].id, left: 1000, width: 900, height: 2100, sill: 0, hinge: 'bal', opens: 'be' }]; const a = ET.home3dHome(h, null), b = ET.home3dOpenDoors(ET.home3dHome(h, null)), of = (m, k) => m.parts.filter(p => p.kind === k);
  assert.strictEqual(of(a, 'lap').length, 1); assert(of(a, 'lap')[0].z1 > 1500); assert.strictEqual(of(b, 'lap').length, 1); const [x] = of(a, 'lap'), [y] = of(b, 'lap'); assert(y.z1 - y.z0 <= 50); assert.deepStrictEqual([y.x0, y.x1, y.y0, y.y1, y.z0], [x.x0, x.x1, x.y0, x.y1, x.z0]); assert.strictEqual(of(b, 'kilincs').length, 0);
  const rest = m => m.parts.filter(p => p.kind !== 'lap' && p.kind !== 'kilincs'); assert.deepStrictEqual(rest(b), rest(a)); assert.deepStrictEqual(b.openings, a.openings);
});
// Szilveszter, 2026-12-28: csövezéskor ne kelljen minden csőnél visszamenni a dobozhoz
t('Csövezés sorban: a következő cső a dobozból indul; a bekötött szerelvény új kezdőpont; a kapcsoló alatti dugalj a kapcsolóból', () => {
  const h = { rooms: [AR('a', 0, 0, 6000, 4000)], fittings: [AF('e', 'eloszto', 'a', 'a1', 600, 1500), AF('b', 'doboz', 'a', 'a1', 2600, 2300), AF('k', 'kapcsolo', 'a', 'a1', 3600, 1100), AF('u', 'dugalj', 'a', 'a1', 3650, 300), AF('d', 'dugalj', 'a', 'a1', 5000, 300)], pipes: [] }, add = (a, b) => h.pipes.push({ id: a + b, a, b, runs: [{ on: 'fal', pts: [] }] });
  assert.strictEqual(ET.nextStart(h, null, 'b'), null); add('e', 'b'); assert.strictEqual(ET.nextHub(h, null, 'e', 'b'), 'b', 'a dobozba érve onnan megy tovább'); assert.strictEqual(ET.nextStart(h, 'b', 'u'), 'b'); assert.strictEqual(ET.nextStart(h, 'b', 'k'), 'b'); add('b', 'k'); assert.strictEqual(ET.nextHub(h, 'b', 'b', 'k'), 'b');
  assert.strictEqual(ET.nextStart(h, 'b', 'u'), 'k'); add('k', 'u'); assert.strictEqual(ET.nextHub(h, 'b', 'k', 'u'), 'b', 'utána újra a doboz'); assert.strictEqual(ET.nextStart(h, 'b', 'd'), 'b'); assert.strictEqual(ET.nextStart(h, 'b', 'k'), null, 'ami már össze van kötve, az új kezdőpont'); assert.strictEqual(ET.nextStart(h, 'b', 'e'), null);
});

// ---- Két levezető külön kör (Szilveszter, 2026-12-29) ----
for (const supply of ['1F', '3F']) t('Belső bekötés, két levezető, ' + supply + ': a program nem köti össze őket, a második bekötetlen marad és a hiányok közt van; a kézzel kötött marad', () => {
  const two = () => { const p = housed(supply, 'N+PE'), a = ET.allDevices(p).find(d => d.type === 'spd'), b = ET.newDevice('spd', S, supply); assert(ET.withRoom(p, q => ET.addDevice(q, copy(b), a.id).ok || ET.addDevice(q, copy(b), null).ok)); return [p, a.id, ET.allDevices(p).filter(d => d.type === 'spd').map(d => d.id).find(x => x !== a.id)]; }, on = (p, id) => p.wires.filter(w => [w.a.dev, w.b.dev].includes(id));
  let [p, a, b] = two(), r = accept(p, ASKED(6)); assert(r.ok); assert(on(p, a).length > 2); assert.deepStrictEqual(on(p, b), []); assert(!p.wires.some(w => [w.a.dev, w.b.dev].includes(a) && [w.a.dev, w.b.dev].includes(b)));
  const lack = r.wires.lacks.filter(x => x.ids.includes(b)); assert.strictEqual(lack.length, 1); assert(/külön kör/.test(lack[0].text)); assert.strictEqual(r.wires.lacks.length, 1, 'minden más be van kötve'); ET.rcds(p).forEach(f => assert(ET.feedOf(p, f), 'az FI kap betápot'));
  // a második már kézzel be van kötve a kapocsról: az marad, és akkor az elsőt nem köti hozzá
  [p, a, b] = two(); const T = ET.terminalBlocks(p).find(d => /^L/.test(d.params.pole)), pt = (d, side) => ET.pointsOf(p, d).find(x => x.wire.charAt(0) === 'L' && (x.side === side || x.side === 'both')).id, hand = ET.connect(p, { dev: T.id, pt: pt(T, 'top') }, { dev: b, pt: pt(devOf(p, b), 'top') }); assert(hand.ok);
  const w0 = copy(p.wires); r = accept(p, ASKED(6)); assert(r.ok); w0.forEach(w => assert(p.wires.some(x => JSON.stringify(x) === JSON.stringify(w)))); assert.deepStrictEqual(on(p, a), []); assert.deepStrictEqual(r.wires.lacks.map(x => x.ids), [[a]]);
});

// ---- Törölt kör maradék vezetéke (ET.trimWires, ET.spareWires) ----
// Ahogy a képernyő módosít (js/app.js: commitOp): a művelet után az ET.trimWires a művelet előtti tervvel; raw: nélküle, mint egy régi, már elmentett tervnél
const step = (p, fn) => { const was = copy(p); fn(p); return ET.trimWires(p, was); }, trunkRing = p => { const R = ET.homeCircuits(p), sock = R.list.filter(c => c.pipes.some(id => R.pipes[id].length > 1 && new Set(R.pipes[id].map(k => R.by[k].dev.circuit.cs)).size < R.pipes[id].length)); return sock.find(c => c.dev.circuit.ctype === 'dugalj') || sock[0]; };
const loose = p => ET.homeRoles(p).rows.filter(r => r.role === '').reduce((s, r) => s + r.raw - r.turn, 0), metres = p => ET.homeMeasure(p).wires.reduce((s, w) => s + w.raw, 0), sums = p => { const M = ET.homeMeasure(p), W = ET.homeRoles(p, M); M.wires.forEach(w => assert.strictEqual(W.rows.filter(r => r.cs === w.cs && r.t === w.t).reduce((s, r) => s + r.raw, 0), w.raw)); };
// Körönként: { kör: ereinek hossza }
const perRing = p => { const R = ET.homeCircuits(p), raw = Object.fromEntries(ET.homeMeasure(p).rows.map(r => [r.id, r.raw])), out = {}; p.home.pipes.forEach(c => ET.pipeRoles(p, c, R).forEach(x => { if (x.circuit) out[x.circuit] = (out[x.circuit] || 0) + raw[c.id]; })); return out; };
for (const supply of ['1F', '3F']) t('Törölt kör vezetéke, 4 szobás ház, ' + supply + ': a rajzon törölt, a régi tervben maradt, a szekrényben törölt és az áttett körnél is kikerül a közös csövekből; a többi kör, a többi cső és a csőméret változatlan', () => {
  const p0 = boarded(supply), ring = trunkRing(p0), without = l => l.filter(c => !ring.pipes.includes(c.id)), others = o => { const x = { ...o }; delete x[ring.id]; return x; }, was = perRing(p0); assert.strictEqual(loose(p0), 0); assert(was[ring.id] > 0);
  const check = (p, id = ring.id) => { sums(p); assert.strictEqual(loose(p), 0); assert(!(id in perRing(p))); assert(!Object.keys(bomOf(p)).some(k => /szerep nélkül/.test(k))); assert(!/maradék vezeték/.test((ET.bom(p, S).lacks || []).join())); assert.deepStrictEqual(ET.spareWires(p), { all: [], own: [] }); };
  const calm = p => { const now = perRing(p); Object.entries(others(was)).forEach(([id, len]) => assert.strictEqual(now[id], len)); assert.deepStrictEqual(without(p.home.pipes), without(p0.home.pipes)); p.home.pipes.forEach(c => assert.strictEqual(c.size, p0.home.pipes.find(x => x.id === c.id).size)); };
  // régi terv: a kiállásokat trimWires nélkül törölték. Megnyitáskor marad, látszik, az elfogadás rendezi
  const old = copy(p0); dropFit(old, ring.fits); const left = loose(old), all = metres(old); assert(left > 0); assert(/csőben maradék vezeték van/.test(ET.bom(old, S).lacks.join())); const before = JSON.stringify(old.home.pipes); ET.normalize(old, S); assert.strictEqual(JSON.stringify(old.home.pipes), before);
  assert(ET.homeSteps(old)[2].spare.length > 0); const again = copy(old), r = bapply(old); assert(r.ok && r.gone === 1 && r.trim > 0); check(old); calm(old); assert.strictEqual(all - metres(old), left, 'pontosan a maradék került ki');
  const x = ET.offerAll(again, true); assert.strictEqual(x.trim, r.trim); check(again); assert.strictEqual(JSON.stringify(again.home.pipes), JSON.stringify(old.home.pipes)); if (process.env.SZAM) console.log(supply, 'maradék', left / 1000, 'összes', all / 1000, '→', metres(old) / 1000);
  // a rajzon: egyenként törölve, mindig a művelettel együtt; az elfogadásnak már nincs dolga vele
  const one = copy(p0); let cut = 0; ring.fits.forEach(id => { cut += step(one, q => dropFit(q, [id])); if (!ET.homeCircuits(one).far.length) assert.strictEqual(loose(one), 0); }); // felfűzött dugaljnál a megszakadt körnek a végéig marad a vezetéke
  assert(cut > 0); calm(one); check(one); const a = bapply(one); assert.deepStrictEqual([a.ok, a.gone, a.trim], [true, 1, 0]); check(one); assert.strictEqual(JSON.stringify(one.home.pipes), JSON.stringify(old.home.pipes));
  // a szekrényben törölve a kiállások a rajzon maradnak: új kört kapnak, a vezetékük a helyén van; ha a kiállások is törlődnek, a vezeték is
  const cab = copy(p0), pipes = JSON.stringify(cab.home.pipes); step(cab, q => ET.removeDevice(q, ring.id)); assert.strictEqual(JSON.stringify(cab.home.pipes), pipes); const both = copy(cab); assert(bapply(cab).ok); assert.strictEqual(JSON.stringify(cab.home.pipes), pipes); check(cab);
  assert(step(both, q => dropFit(q, ring.fits)) > 0); check(both); calm(both);
  // minden kiállása másik körre téve: a régi kör vezetéke kikerül, az új köré a régi csöveiben benne van
  const to = ET.homeCircuits(p0).list.find(c => c.id !== ring.id && c.dev.circuit.ctype === 'dugalj' && c.dev.circuit.cs === ring.dev.circuit.cs), mv = copy(p0); step(mv, q => ET.assignCircuit(q, ring.fits, to.id)); check(mv); assert(metres(mv) < metres(p0)); assert(bapply(mv).ok); check(mv);
});
t('Törölt kör vezetéke: a kézzel átírt cső érintetlen, a kézi többlet látszik; üres cső marad és hiányként látszik; új kiállás és törlés együtt', () => {
  const p = boarded('1F'), ring = trunkRing(p), shared = ring.pipes.filter(id => ET.homeCircuits(p).pipes[id].length > 1), pipe = (q, id) => q.home.pipes.find(c => c.id === id), hand = shared[0], w = pipe(p, hand).wires[0]; assert(ET.addWires(p.home, hand, w.cs, 1)); const was = JSON.stringify(pipe(p, hand));
  const q = copy(p), n = step(q, x => dropFit(x, ring.fits)); assert.strictEqual(JSON.stringify(pipe(q, hand)), was); assert.strictEqual(ET.wireOffer(q, hand).state, 'valtozott'); assert.deepStrictEqual(ET.spareWires(q), { all: [hand], own: [] }); assert(/^1 csőben maradék vezeték van.*A cső lapján állítható\.$/.test(ET.bom(q, S).lacks.find(x => /maradék/.test(x)))); assert(bapply(q).ok); assert.strictEqual(JSON.stringify(pipe(q, hand)), was); assert(n >= shared.length - 1);
  // cső, amely csak a törölt kör dobozához vezetett: marad, vezeték nélkül, a mérete is
  const b = plan({ rooms: [HOME().rooms[0]], links: [], fittings: [AF('e', 'eloszto', 'r1', 'w1', 200, 1500), AF('d1', 'dugalj', 'r1', 'w1', 2500, 300), { id: 'x', kind: 'doboz', room: 'r1', name: '', circuit: null, on: 'fal', wall: 'w1', at: 1500, height: 2500 }], pipes: [{ id: 'a', a: 'e', b: 'x', runs: [{ on: 'fal', pts: [] }] }, { id: 'b', a: 'x', b: 'd1', runs: [{ on: 'fal', pts: [] }] }] });
  ET.addCircuits(b, ET.circuitGroups(b), {}, S); assert.strictEqual(ET.offerAll(b).n, 2); const size = pipe(b, 'a').size; assert(size); step(b, x => dropFit(x, ['d1'])); assert.deepStrictEqual([pipe(b, 'a').wires, pipe(b, 'a').offer, pipe(b, 'a').size], [undefined, undefined, size]); assert(/^1 csőnél nincs megadva vezeték/.test(ET.bom(b, S).lacks[0]), ET.bom(b, S).lacks[0]);
  // egyszerre új dugalj és egy másik kör törlése, egy elfogadással
  const m = boarded('3F'), dead = trunkRing(m), extra = ET.newRoom({ walls: ET.rectWalls(3000, 3000) }); Object.assign(extra, { name: 'Gardrób', height: 2700 }); m.home.rooms.push(extra); addFit(m, 'dugalj', extra); dropFit(m, dead.fits); const r = bapply(m); assert.deepStrictEqual([r.ok, r.fresh, r.gone], [true, 1, 1]); assert(r.trim > 0); sums(m); assert.strictEqual(loose(m), 0); assert(!(dead.id in perRing(m)));
  // ha egy megmaradó kör csöve szakadt meg, annak a vezetéke nem vész el
  const R0 = ET.homeCircuits(m), live = trunkRing(m), far = live.pipes.find(id => R0.pipes[id].length === 1), k = copy(m), keep = JSON.stringify(k.home.pipes.filter(c => c.id !== far)); k.home.pipes = k.home.pipes.filter(c => c.id !== far); assert.strictEqual(ET.trimWires(k), 0); assert.strictEqual(JSON.stringify(k.home.pipes), keep);
});

// ---- Teljes tervdokumentáció (js/doc-full.js) ----
const DOC = (p, o) => ET.fullDoc(p, S, o), partOf = (D, id) => D.parts.find(x => x.id === id), PARTS = ['fedlap', 'alaprajz', 'nyomvonal', 'korok', 'egyvonalas', 'szekreny', 'kotes', 'anyag', 'ellenorzes'];
for (const supply of ['1F', '3F']) t('Teljes dokumentáció, berendezett 4 szobás ház, ' + supply + ': minden rész a sorrendben, minden kör egyszer, az adatai a szekrényéi, a hossza a csövekből összeadva; semmit nem módosít', () => {
  const p = housed(supply, 'N+PE'); assert(accept(p, ASKED(6)).ok); ET.keepCircuitLengths(p); p.meta.customer = 'Teszt Elek'; const was = copy(p), D = DOC(p); assert.deepStrictEqual(copy(p), was); assert.deepStrictEqual(D.parts.map(x => [x.id, x.no, x.empty]), PARTS.map((id, i) => [id, i + 1, null])); assert(/szakmai ellenőrzés a tervező feladata/.test(D.claim));
  const rows = partOf(D, 'korok').data.rows, devs = ET.allDevices(p).filter(d => d.circuit); assert.deepStrictEqual(rows.map(r => r.id).sort(), devs.map(d => d.id).sort()); assert.strictEqual(new Set(rows.map(r => r.no)).size, rows.length);
  const R = ET.homeCircuits(p), len = Object.fromEntries(ET.homeMeasure(p).rows.map(r => [r.id, r.len])), pipe = Object.fromEntries(p.home.pipes.map(c => [c.id, c])), board = ET.boardOf(p.home).id;
  rows.forEach(r => {
    const d = devs.find(x => x.id === r.id), q = d.circuit; assert.deepStrictEqual([r.name, r.breaker, r.cs, r.cable, r.phase, r.cores, r.fi], [q.name, d.params.char + d.params.In + ' A', q.cs, q.cable, supply === '1F' ? 'L' : ET.wiredPhase(p, d), 3, ET.rcdName(p, ET.rcdOf(p, d), d)]);
    // a kör csövein az elosztótól a legtávolabbi kiállásig
    const far = { [board]: 0 }, todo = [board], mine = R.by[r.id].pipes; while (todo.length) { const at = todo.shift(); mine.forEach(id => { const c = pipe[id], to = c.a === at ? c.b : c.b === at ? c.a : null; if (to && !(to in far)) { far[to] = far[at] + len[id]; todo.push(to); } }); } const max = Math.max(...R.by[r.id].fits.map(id => far[id])) / 1000;
    assert(Math.abs(r.length - max) < .006, r.name + ': ' + r.length + ' ≠ ' + max); assert.strictEqual(r.length, q.length); assert.strictEqual(r.vdrop, ET.vdrop(d)); assert(r.vdrop > 0);
  });
  assert.deepStrictEqual(partOf(D, 'fedlap').data.rows.map(x => x[0]), ['Megrendelő', 'Dátum', 'Betáp', 'Szekrény'], 'az üres cím és megjegyzés nincs rajta'); assert.strictEqual(partOf(D, 'fedlap').data.company, null); assert.strictEqual(partOf(D, 'fedlap').data.rows[0][1], 'Teszt Elek');
  const [L] = partOf(D, 'alaprajz').data.levels; assert.deepStrictEqual([L.name, L.fits.length, L.pipes.length], ['', p.home.fittings.length, p.home.pipes.length]); assert.deepStrictEqual(partOf(D, 'anyag').data, ET.bom(p, S)); assert.deepStrictEqual(partOf(D, 'ellenorzes').data.issues, ET.analyze(p, S).issues); assert.deepStrictEqual(partOf(D, 'ellenorzes').data.groups.map(g => g.title), ['Anyagjegyzék']); // a szerelvénydoboz kérdése megválaszolatlan
  // kikapcsolt rész nincs benne, a többi újraszámozva
  const off = DOC(p, { off: ['nyomvonal', 'anyag'] }); assert.deepStrictEqual(off.parts.map(x => [x.id, x.no]), PARTS.filter(x => x !== 'nyomvonal' && x !== 'anyag').map((id, i) => [id, i + 1])); assert.deepStrictEqual(off.all.map(x => [x.id, x.on]), PARTS.map(id => [id, id !== 'nyomvonal' && id !== 'anyag'])); assert.deepStrictEqual(DOC(p, { off: PARTS }).parts, []);
});

t('Teljes dokumentáció, hiányos terv: nem dob hibát, az üres rész megmondja, miért üres, az ismeretlen adat null, a hiány névvel látszik', () => {
  const empty = p => DOC(p).parts.filter(x => x.empty).map(x => x.id), lacks = p => partOf(DOC(p), 'ellenorzes').data.groups.flatMap(g => g.items.map(i => i.title + ': ' + i.text));
  const a = FULL('1F'); assert.deepStrictEqual(empty(a), ['nyomvonal', 'korok', 'egyvonalas', 'kotes']); assert(DOC(a).parts.filter(x => x.empty).every(x => x.data === null && /\.$/.test(x.empty))); assert(lacks(a).some(x => /^Mennyezeti lámpa, Nappali: nincs köre/.test(x)));
  // körök csővel és vezetékkel, elfogadott szekrény nélkül
  const b = housed('3F', 'N+PE'), rows = partOf(DOC(b), 'korok').data.rows; assert.deepStrictEqual(empty(b), ['kotes']); assert(rows.every(r => r.fi === null && r.length > 0)); assert(lacks(b).some(x => /nem dőlt el, melyik FI/.test(x)) && lacks(b).some(x => /belső bekötése még nem készült el/.test(x)));
  // hossz és keresztmetszet nélkül
  const c = housed('1F', 'N+PE'); accept(c, ASKED(6, { wireMain: null, wireMcb: null })); const cut = c.home.pipes.filter(x => x.a !== ET.boardOf(c.home).id && x.b !== ET.boardOf(c.home).id); c.home.pipes = cut; const r = partOf(DOC(c), 'korok').data.rows.filter(x => x.length === null); assert(r.length > 0 && r.every(x => x.vdrop === null)); assert(lacks(c).some(x => /a kör hossza nincs megadva/.test(x)) && lacks(c).some(x => /vezetéknél a keresztmetszet nincs megadva/.test(x)) && lacks(c).some(x => /nem ér el az elosztóig/.test(x)));
  // elosztó nélkül, alak nélküli szobával
  const d = FULL('1F'); d.home.fittings = d.home.fittings.filter(f => f.kind !== 'eloszto'); assert(lacks(d).includes('Elosztó: Nincs elosztó a rajzon.')); assert.deepStrictEqual(empty(opened({ rooms: [{ name: 'Üres' }] })).slice(0, 2), ['alaprajz', 'nyomvonal']);
  // két szint: külön lap, a köztük menő cső mindkettőn
  const e = opened(HOME()); const [x, y] = DOC(e).parts.find(q => q.id === 'alaprajz').data.levels; assert.deepStrictEqual([x.name, Object.keys(x.rooms), y.name, Object.keys(y.rooms)], ['Földszint', ['r1'], '1. emelet', ['r2']]);
});

t('Lakás nélküli tervnél nincs teljes dokumentáció, szoba nélküli lakásnál sincs', () => {
  ET.TEMPLATES.forEach(x => assert.strictEqual(ET.hasFullDoc(ET.newProject(S, x)), false)); assert.strictEqual(ET.hasFullDoc(opened({ rooms: [] })), false); assert.strictEqual(ET.hasFullDoc(FULL('1F')), true);
});

console.log(n + ' lakásteszt rendben.');
