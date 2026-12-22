// A „Lakás” fül tesztjei igazi böngészőben. Futtatás: node tests/home-screen.test.js [név részlete] … [--resz=1/3]
// A részlet, a --resz és a kihagyás ugyanúgy működik, mint a tests/screen.test.js-ben.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const URL_ = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const args = process.argv.slice(2).map(s => s.toLowerCase()).filter(Boolean), only = args.filter(s => !s.startsWith('--')), flag = args.find(s => s.startsWith('--'));
const [part, parts] = flag ? (/^--resz=(\d+)\/(\d+)$/.exec(flag) || []).slice(1).map(Number) : [1, 1];
if (!(part >= 1 && part <= parts) || args.filter(s => s.startsWith('--')).length > 1) { console.error('Hibás kapcsoló: ' + args.join(' ') + ' (például --resz=2/6)'); process.exit(1); }
const skip = why => { console.log('– KIHAGYVA: a „Lakás” fül tesztjei nem futottak le (' + why + ').'); process.exit(0); };

let chromium;
try { chromium = require('playwright').chromium; } catch (e) {
  if (e.code !== 'MODULE_NOT_FOUND') throw e;
  skip('nincs telepítve a Playwright');
}

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const IPAD = { viewport: { width: 810, height: 1080 }, hasTouch: true, isMobile: true };
const DESKTOP = { viewport: { width: 1280, height: 800 } };
const SIZES = [['telefon', PHONE], ['iPad', IPAD], ['gép', DESKTOP]];
const TABS = ['Adatok', 'Lakás', 'Szekrény', 'Körök', 'Ellenőrzés', 'Anyag'];
const HOME = { rooms: [
  { id: 'r1', name: 'Nappali <b>&', height: 2700, level: 0,
    walls: [['w1', 5000, 'jobb'], ['w2', 3000, 'jobb'], ['w3', 2000, 'bal'], ['w4', 1500, 'jobb'], ['w5', 3000, 'jobb'], ['w6', 4500, 'jobb']].map(([id, len, turn]) => ({ id, len, turn })),
    openings: [{ id: 'o1', type: 'ajto', wall: 'w1', left: 800, width: 900, height: 2100 }, { id: 'o2', type: 'ablak', wall: 'w2', left: 0, width: 1200, height: 1500, sill: 900 }, { id: 'o3', type: 'atjaro', wall: 'w6', left: 1000, width: 1400, height: 2400 }] },
  { id: 'r2', name: '', height: null, level: 1, walls: [], openings: [] }
] };

(async () => {
  let browser, n = 0, seen = 0;
  try { browser = await chromium.launch(); } catch (e) { skip('a Chromium nem indul: ' + String(e.message).split('\n')[0]); }

  async function t(name, device, tpl, fn) {
    if (only.length && !only.some(s => name.toLowerCase().includes(s))) return;
    if (seen++ % parts !== part - 1) return;
    const ctx = await browser.newContext(device), page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.goto(URL_);
    if (tpl) { await page.click('[data-tpl="' + tpl + '"]'); await page.waitForSelector('.dev'); }
    try { await fn(helpers(page, !!device.hasTouch), page); assert.deepStrictEqual(errors, []); } catch (e) { console.error('✗ ' + name); throw e; }
    await ctx.close(); n++; console.log('✓ ' + name);
  }

  function helpers(page, touch) {
    const h = {
      press: l => touch ? l.tap() : l.click(),
      settle: () => page.evaluate(() => new Promise(r => setTimeout(r, 30))),
      tab: async name => { await h.press(page.locator('.tabbar').getByRole('link', { name })); await h.settle(); },
      current: () => page.locator('.tabbar [aria-current="page"]').innerText(),
      // A tárolt terv; az updated minden mentéskor változik
      plan: () => page.evaluate(() => { const { updated, ...p } = JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])); return p; }),
      // A lakás beírása a tárolt tervbe, mintha így mentették volna, majd a program újraindítása
      put: async home => {
        await page.evaluate(x => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)); p.home = x; localStorage.setItem(k, JSON.stringify(p)); }, home);
        await page.reload(); await page.waitForSelector('.tabbar');
      },
      open: async text => {
        const [chooser] = await Promise.all([page.waitForEvent('filechooser'), h.press(page.getByRole('button', { name: 'Terv megnyitása fájlból' }))]);
        await chooser.setFiles({ name: 'terv.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await page.waitForSelector('.dev');
      },
      // Szobák a tervben: { name, height, walls: [[hossz, sarok]] }
      rooms: async () => ((await h.plan()).home || { rooms: [] }).rooms.map(r => ({ name: r.name, height: r.height, walls: r.walls.map(w => [w.len, w.turn]) })),
      act: async (name, i = 0) => { await h.press(page.locator('[data-act="' + name + '"]').nth(i)); await h.settle(); },
      input: label => page.locator('#sheet').getByLabel(new RegExp('^' + label + '\\s*m?$')), // a mező neve mögött a mértékegység is ott van
      fill: async (label, v) => { const x = h.input(label); await h.press(x); await x.fill(v); await x.blur(); await h.settle(); },
      sheet: () => page.evaluate(() => document.getElementById('sheet').open),
      // Falak a nyitott szerkesztőben: '5,00 jobb' – az első fal már megvan, a többit a „Következő fal” adja
      walls: async list => { for (const [i, x] of list.entries()) {
        if (i) await h.act('walladd', await page.locator('[data-act="walladd"]').count() - 1);
        const [len, turn] = x.split(' '); await page.locator('.wall').nth(i).locator('input').fill(len); await h.press(page.locator('.wall').nth(i).locator('[data-val="' + turn + '"]')); await h.settle();
      } },
      // A látható méretek a rajzon, és ami a rajzról kilóg vagy egymást takarja
      labels: sel => page.$eval(sel, svg => {
        const S = svg.getBoundingClientRect(), all = [...svg.querySelectorAll('text')].filter(e => e.getAttribute('visibility') !== 'hidden').map(e => ({ t: e.textContent, dim: e.classList.contains('dim'), b: e.getBoundingClientRect() }));
        const bad = []; all.forEach((x, i) => { if (x.b.left < S.left || x.b.right > S.right || x.b.top < S.top || x.b.bottom > S.bottom) bad.push('kilóg: ' + x.t); all.slice(i + 1).forEach(y => { if (x.b.left < y.b.right - 1 && y.b.left < x.b.right - 1 && x.b.top < y.b.bottom - 1 && y.b.top < x.b.bottom - 1 && x.dim) bad.push(x.t + ' × ' + y.t); }); });
        return { dims: all.filter(x => x.dim).map(x => x.t), names: all.filter(x => !x.dim).map(x => x.t), bad };
      }),
      // Az első szoba két átellenes sarka a képernyőn, a rajz helye és mérete
      view: () => page.$eval('.home-plan', svg => { const b = svg.querySelector('.floor').getBoundingClientRect(), S = svg.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, S: { x: S.left, y: S.top, w: S.width, h: S.height } }; }),
      list: async () => { await h.press(page.getByRole('link', { name: 'Vissza a tervekhez' })); await page.waitForSelector('.pitem'); }
    };
    return h;
  }

  // Minden fül egy sorban (gépen egymás alatt) látszik, a felirat a saját fülén belül marad, és ujjal eltalálható
  for (const [label, device] of SIZES) await t('fülek, ' + label + ': a „Lakás” elfér a többi mellett, egyik fülön sem lóg ki semmi', device, 'lakas1f', async (h, page) => {
    for (const name of TABS) {
      await h.tab(name); assert((await h.current()).includes(name));
      const x = await page.evaluate(() => {
        const bar = document.querySelector('.tabbar').getBoundingClientRect();
        return { page: document.documentElement.scrollWidth <= innerWidth, bar: { l: bar.left, r: bar.right }, tabs: [...document.querySelectorAll('.tab')].map(e => {
          const b = e.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(e.lastChild); const c = g.getClientRects();
          return { name: e.lastChild.textContent, w: b.width, h: b.height, l: b.left, r: b.right, tl: c[0].left, tr: c[0].right, lines: c.length };
        }) };
      });
      assert(x.page, name + ': az oldal vízszintesen kilóg'); assert.deepStrictEqual(x.tabs.map(y => y.name), TABS);
      x.tabs.forEach(y => assert(y.w >= 44 && y.h >= 44 && y.lines === 1 && y.tl >= y.l && y.tr <= y.r && y.l >= x.bar.l && y.r <= x.bar.r, name + ': ' + JSON.stringify(y)));
    }
  });

  for (const [label, device] of SIZES) await t('üres állapot, ' + label + ': a fül megnyitása nem ír lakást a tervbe', device, 'haz3f', async (h, page) => {
    const was = await h.plan(); await h.tab('Lakás');
    assert((await page.locator('.home-empty').innerText()).includes('Még nincs szoba ebben a tervben')); assert.strictEqual(await page.locator('.room').count(), 0);
    assert(await page.locator('[data-act="undo"]').isDisabled()); assert.deepStrictEqual(await h.plan(), was); assert(!('home' in was));
    await page.reload(); await page.waitForSelector('.home-empty'); // a fül újratöltés után is nyitva marad
    await h.tab('Adatok'); await page.fill('[data-key="meta.customer"]', 'Próba'); await page.press('[data-key="meta.customer"]', 'Tab'); await h.settle();
    const p = await h.plan(); assert.strictEqual(p.meta.customer, 'Próba'); assert(!('home' in p));
  });

  await t('lakás a tervben, telefon: módosítás, visszavonás, fájlba mentés, újranyitás és másolás után is ugyanaz', PHONE, 'lakas1f', async (h, page) => {
    await h.put(HOME); await h.tab('Lakás');
    assert.strictEqual(await page.locator('.home-empty').count(), 0);
    assert.deepStrictEqual(await page.$$eval('.room', x => x.map(r => [...r.children].map(c => c.textContent))), [['Nappali <b>&', 'belmagasság 2,70 m · 6 fal · 1 ajtó · 1 ablak · 1 átjáró'], ['Névtelen szoba', 'belmagasság hiányzik · 0 fal']]);
    const same = async why => assert.strictEqual(JSON.stringify((await h.plan()).home), JSON.stringify(HOME), why);
    // mentés: bármelyik módosítás, visszavonás
    await h.tab('Adatok'); await page.fill('[data-key="meta.customer"]', 'Minta'); await page.press('[data-key="meta.customer"]', 'Tab'); await h.settle(); assert.strictEqual((await h.plan()).meta.customer, 'Minta'); await same('mentés');
    await h.press(page.locator('[data-act="undo"]')); await h.settle(); await same('visszavonás'); await h.press(page.locator('[data-act="redo"]')); await h.settle(); await same('újra');
    await page.reload(); await page.waitForSelector('.tabbar'); await same('újratöltés');
    // fájl
    const saved = await h.plan(), [dl] = await Promise.all([page.waitForEvent('download'), h.press(page.getByRole('button', { name: 'Mentés fájlba' }))]), text = fs.readFileSync(await dl.path(), 'utf8');
    assert.deepStrictEqual(JSON.parse(text).project.home, HOME);
    await h.list(); await h.press(page.locator('[data-act="pmenu"]')); page.once('dialog', d => d.accept()); await h.press(page.locator('[data-act="pdel"]')); await h.settle(); assert.strictEqual(await page.locator('.pitem').count(), 0);
    await h.open(text); assert.deepStrictEqual(await h.plan(), saved); await same('fájlból nyitás');
    // másolat
    await h.list(); await h.press(page.locator('[data-act="pmenu"]')); await h.press(page.locator('[data-act="pdup"]')); await h.settle();
    await h.press(page.locator('.pitem a').filter({ hasText: '(másolat)' })); await page.waitForSelector('.dev');
    assert.notStrictEqual((await h.plan()).id, saved.id); await same('másolat'); await h.tab('Lakás'); assert.strictEqual(await page.locator('.room').count(), 2);
  });

  await t('hibás lakás, telefon: a terv böngészőből és fájlból is megnyílik, minden fül használható', PHONE, 'lakas1f', async (h, page) => {
    const rows = (await h.plan()).rows;
    for (const [bad, rooms] of [[null, 0], ['x', 0], [[], 0], [{}, 0], [{ rooms: 5 }, 0], [{ rooms: [null, {}, { name: {}, height: 'x', walls: [null, 3], openings: [null, { type: 'toString' }] }] }, 2]]) {
      await h.put(bad);
      for (const name of ['Lakás', 'Szekrény', 'Ellenőrzés', 'Anyag']) { await h.tab(name); assert((await h.current()).includes(name)); }
      await h.tab('Lakás'); assert.strictEqual(await page.locator('.room').count(), rooms, JSON.stringify(bad)); assert.strictEqual(await page.locator('.home-empty').count(), rooms ? 0 : 1);
      const p = await h.plan(); assert.deepStrictEqual(p.rows, rows);
      await h.list(); page.once('dialog', d => d.accept()); await h.open(JSON.stringify({ kind: 'project', project: { ...p, home: bad } })); assert.deepStrictEqual((await h.plan()).rows, rows);
      await h.tab('Lakás'); assert.strictEqual(await page.locator('.room').count(), rooms);
    }
  });

  // Semmi nem lóg ki oldalra, és a gombok ujjal eltalálhatók
  const tidy = async (page, where) => assert.deepStrictEqual(await page.evaluate(() => {
    const box = document.getElementById('sheet').open ? document.getElementById('sheet') : document.querySelector('.content'), out = [], B = box.getBoundingClientRect();
    if (document.documentElement.scrollWidth > innerWidth) out.push('az oldal széles');
    box.querySelectorAll('button, input, b, p, .ctl, svg').forEach(e => {
      const b = e.getBoundingClientRect(); if (!b.width) return;
      if (b.left < B.left - .5 || b.right > B.right + .5 || e.scrollWidth > e.clientWidth + 1 && e.tagName === 'BUTTON') out.push('kilóg: ' + (e.textContent || e.className));
      if (e.tagName === 'BUTTON' && (b.height < 43.9 || b.width < 43.9)) out.push('kicsi: ' + (e.textContent || e.getAttribute('aria-label')) + ' ' + b.width + '×' + b.height);
    }); return out;
  }), [], where);
  const L = ['5,00 jobb', '3 jobb', '2.00 bal', '1,5 jobb', '3,0 jobb', '4,50 jobb'], LW = [[5000, 'jobb'], [3000, 'jobb'], [2000, 'bal'], [1500, 'jobb'], [3000, 'jobb'], [4500, 'jobb']];

  for (const [label, device] of SIZES) await t('téglalap szoba, ' + label + ': felvétel, átírás, másolás, törlés, mind visszavonható; a hiányzó méret üres és kérdezi', device, 'lakas1f', async (h, page) => {
    const start = await h.plan(); await h.tab('Lakás'); await h.press(page.getByRole('button', { name: 'Téglalap szoba' })); await h.settle();
    assert.deepStrictEqual(await h.rooms(), [{ name: '', height: null, walls: [[null, 'jobb'], [null, 'jobb'], [null, 'jobb'], [null, 'jobb']] }]);
    assert.deepStrictEqual(await page.$$eval('#sheet input', x => x.map(e => e.value)), ['', '', '', '']); assert.strictEqual(await page.locator('.lenf.need').count(), 3);
    await tidy(page, 'üres szerkesztő');
    await h.fill('Szoba neve', 'Háló'); await h.fill('Hossz', '4,20'); assert((await page.locator('.room-fix').innerText()).includes('Hiányzik a szélesség.'));
    await h.fill('Szélesség', '3.5'); await h.fill('Belmagasság', '2,7');
    assert.deepStrictEqual(await h.rooms(), [{ name: 'Háló', height: 2700, walls: [[4200, 'jobb'], [3500, 'jobb'], [4200, 'jobb'], [3500, 'jobb']] }]);
    assert.strictEqual(await page.locator('.room-sum').innerText(), 'Alapterület: 14,70 m²'); assert.strictEqual(await page.locator('.room-fix, .lenf.need').count(), 0);
    let l = await h.labels('.room-plan'); assert.deepStrictEqual([l.dims.sort(), l.bad], [['1. 4,20', '2. 3,50', '3. 4,20', '4. 3,50'], []]); await tidy(page, 'kitöltött szerkesztő');
    // amit nem ért, az nem kerül a tervbe, de nem is vész el
    await h.fill('Hossz', 'négy'); assert(await page.locator('.lenf.bad').count()); assert.strictEqual(await h.input('Hossz').inputValue(), 'négy'); assert((await page.locator('.room-bad').innerText()).includes('„négy”')); assert.strictEqual((await h.rooms())[0].walls[0][0], 4200); await tidy(page, 'nem értett méret');
    await h.fill('Hossz', '4,5'); assert.strictEqual(await page.locator('.lenf.bad').count(), 0); assert.strictEqual((await h.rooms())[0].walls[2][0], 4500);
    await h.act('roomcopy'); assert.deepStrictEqual((await h.rooms()).map(r => r.name), ['Háló', 'Háló (másolat)']); await h.fill('Szélesség', '2'); assert.deepStrictEqual((await h.rooms()).map(r => r.walls[1][0]), [3500, 2000]); // a másolat külön él
    await h.press(page.getByRole('button', { name: 'Kész' })); await h.settle(); assert(!await h.sheet());
    l = await h.labels('.home-plan'); assert.deepStrictEqual(l.bad, []); assert(l.names.includes('Háló') && l.names.includes('15,75 m²')); assert(l.dims.includes('4,50') && l.dims.includes('3,50') && l.dims.includes('2,00'), l.dims.join()); await tidy(page, 'fül');
    // a listából és a rajzról is megnyílik
    await h.press(page.locator('.room').nth(1)); await h.settle(); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Háló (másolat)'); await h.act('roomdel'); assert(!await h.sheet()); assert.strictEqual((await h.rooms()).length, 1);
    const v = await h.view(), at = [v.x + v.w * .3, v.y + v.h * .3]; if (device.hasTouch) await page.touchscreen.tap(...at); else await page.mouse.click(...at); await h.settle(); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Háló');
    await h.act('roomdel'); assert.strictEqual(await page.locator('.home-empty').count(), 1);
    while (!await page.locator('[data-act="undo"]').isDisabled()) { await h.act('undo'); }
    assert.deepStrictEqual(await h.plan(), start);
    while (!await page.locator('[data-act="redo"]').isDisabled()) await h.act('redo'); assert.deepStrictEqual(await h.rooms(), []);
    await h.act('undo'); assert.strictEqual((await h.rooms())[0].walls[0][0], 4500); await page.reload(); await page.waitForSelector('.home-plan'); assert((await h.labels('.home-plan')).dims.includes('4,50'));
  });

  for (const [label, device] of SIZES) await t('más alakú szoba, ' + label + ': falanként hossz és sarokirány; fal beszúrása és törlése; másolás, visszavonás', device, 'lakas1f', async (h, page) => {
    await h.tab('Lakás'); await h.press(page.getByRole('button', { name: 'Más alakú' })); await h.settle();
    assert.deepStrictEqual((await h.rooms())[0].walls, [[null, null]]); assert.strictEqual(await page.locator('.wall [aria-pressed="true"]').count(), 0); // a sarok irányát sem találja ki
    await h.walls(L.slice(0, 3)); assert.strictEqual((await h.labels('.room-plan')).dims.length, 3); await tidy(page, 'félig kész'); // félkészen is látszik a rajz
    await h.act('walladd', 3); await page.locator('.wall').nth(3).locator('input').fill(L[3].split(' ')[0]); await h.press(page.locator('.wall').nth(3).locator('[data-val="jobb"]')); await h.settle();
    for (const i of [4, 5]) { await h.act('walladd', i); assert(await page.locator('.wall').nth(i).locator('input').evaluate(e => e === document.activeElement), 'az új fal mezője kapja a fókuszt'); await page.keyboard.type(L[i].split(' ')[0]); await h.press(page.locator('.wall').nth(i).locator('[data-val="jobb"]')); await h.settle(); }
    assert.deepStrictEqual((await h.rooms())[0].walls, LW); assert.strictEqual(await page.locator('.room-sum').innerText(), 'Alapterület: 19,50 m²');
    let l = await h.labels('.room-plan'); assert.deepStrictEqual([l.dims.length, l.bad], [6, []]); await tidy(page, 'kész L');
    await h.fill('Szoba neve', 'Nappali'); await h.fill('Belmagasság', '2,70');
    // közbülső fal törlése és beszúrása
    await h.press(page.getByRole('button', { name: 'A 3. fal törlése' })); await h.settle(); assert.deepStrictEqual((await h.rooms())[0].walls, LW.filter((_, i) => i !== 2));
    await h.press(page.getByRole('button', { name: 'Új fal a 2. fal után' })); await h.settle(); assert.deepStrictEqual((await h.rooms())[0].walls[2], [null, null]); await page.keyboard.type('2'); await h.press(page.locator('.wall').nth(2).locator('[data-val="bal"]')); await h.settle(); assert.deepStrictEqual((await h.rooms())[0].walls, LW);
    await h.act('roomcopy'); await h.press(page.getByRole('button', { name: 'Kész' })); await h.settle();
    l = await h.labels('.home-plan'); assert.deepStrictEqual(l.bad, []); for (const x of ['5,00', '3,00', '4,50', '19,50 m²']) assert([...l.dims, ...l.names].includes(x), x + ': ' + l.dims);
    await tidy(page, 'fül');
    await h.act('undo'); assert.strictEqual((await h.rooms()).length, 1); l = await h.labels('.home-plan'); assert.strictEqual(l.dims.length, 6, 'egy szobánál minden méret olvasható'); assert.deepStrictEqual(await page.locator('.plan-more').isVisible(), false);
    // ami szemközt egyforma, az falanként felvéve is falanként marad, amíg szerkesztik
    await h.act('roomadd', 1); await h.walls(['4 jobb', '3 jobb', '4 jobb', '3 jobb']); assert.strictEqual(await page.locator('.wall').count(), 4); assert.strictEqual(await page.locator('.room-sum').innerText(), 'Alapterület: 12,00 m²');
  });

  for (const [label, device] of SIZES) await t('záró hiba, ' + label + ': magától semmi nem változik, a felhasználó választ falat, egy koppintással javul, visszavonható', device, 'lakas1f', async (h, page) => {
    await h.tab('Lakás'); await h.act('roomadd', 1); await h.walls(['4,00 jobb', '3,00 jobb', '3,95 jobb', '3,02 jobb']);
    const was = [[4000, 'jobb'], [3000, 'jobb'], [3950, 'jobb'], [3020, 'jobb']]; assert.deepStrictEqual((await h.rooms())[0].walls, was);
    const box = await page.locator('.room-fix').innerText(); assert(box.includes('A falak nem zárnak össze') && box.includes('5 cm az eltérés') && box.includes('2 cm az eltérés'), box);
    assert.deepStrictEqual(await page.locator('.room-fix .chip').allInnerTexts(), ['Az 1. fal: 4,00 → 3,95 m', 'A 3. fal: 3,95 → 4,00 m', 'A 2. fal: 3,00 → 3,02 m', 'A 4. fal: 3,02 → 3,00 m']); assert.strictEqual(await page.locator('.room-plan .gap').count(), 1); await tidy(page, 'záró hiba');
    await h.press(page.getByRole('button', { name: 'Kész' })); await h.settle(); assert.deepStrictEqual((await h.rooms())[0].walls, was); assert((await page.locator('.room-bad').innerText()).includes('nem zárnak össze')); assert.strictEqual(await page.locator('.home-plan .gap').count(), 1); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []); await tidy(page, 'fül');
    await h.press(page.locator('.room')); await h.settle(); await h.act('roomgo'); assert(await page.locator('.room-fix .chip').first().evaluate(e => { const b = e.getBoundingClientRect(), s = document.querySelector('.sheet-body').getBoundingClientRect(); return b.top >= s.top && b.bottom <= s.bottom; }), 'a javaslat a képernyőre görög'); await h.press(page.getByRole('button', { name: 'A 3. fal: 3,95 → 4,00 m' })); await h.settle(); assert.deepStrictEqual((await h.rooms())[0].walls.map(w => w[0]), [4000, 3000, 4000, 3020]);
    await h.press(page.getByRole('button', { name: 'A 2. fal: 3,00 → 3,02 m' })); await h.settle(); assert.deepStrictEqual((await h.rooms())[0].walls.map(w => w[0]), [4000, 3020, 4000, 3020]); assert.strictEqual(await page.locator('.room-fix').count(), 0); assert.strictEqual(await page.locator('.room-sum').innerText(), 'Alapterület: 12,08 m²');
    await h.press(page.getByRole('button', { name: 'Kész' })); await h.settle(); await h.act('undo'); await h.act('undo'); assert.deepStrictEqual((await h.rooms())[0].walls, was);
  });

  await t('szoba szerkesztése, telefon: a Vissza (Escape) és a fülváltás sem veszíti el az éppen írt méretet; változatlan mező nem ad visszavonási lépést', PHONE, 'lakas1f', async (h, page) => {
    await h.tab('Lakás'); await h.act('roomadd'); const x = h.input('Hossz');
    await x.fill('4,20'); await page.keyboard.press('Escape'); await h.settle(); assert(!await h.sheet()); assert.strictEqual((await h.rooms())[0].walls[0][0], 4200);
    await h.press(page.locator('.room')); await h.settle(); await h.input('Szélesség').fill('3'); await page.evaluate(() => { location.hash = location.hash.replace('lakas', 'adatok'); }); await h.settle(); assert(!await h.sheet()); await h.tab('Lakás'); assert.strictEqual((await h.rooms())[0].walls[1][0], 3000);
    await h.press(page.locator('.room')); await h.settle(); await h.fill('Hossz', '4.2'); await h.press(page.getByRole('button', { name: 'Kész' })); await h.settle(); await h.act('undo'); assert.strictEqual((await h.rooms())[0].walls[1][0], null);
    // falon lévő nyílás a fallal együtt törlődik, és együtt is jön vissza
    await h.put(HOME); await page.waitForSelector('.home-plan'); await h.press(page.locator('.room').first()); await h.settle(); await h.press(page.getByRole('button', { name: 'Az 1. fal törlése' })); await h.settle(); assert.deepStrictEqual((await h.plan()).home.rooms[0].openings.map(o => o.id), ['o2', 'o3']); assert((await page.locator('#toast').innerText()).includes('1 nyílással'));
    await h.press(page.getByRole('button', { name: 'Kész' })); await h.settle(); await h.act('undo'); assert.deepStrictEqual((await h.plan()).home, HOME);
  });

  const FLAT = { rooms: [['Nappali', [5000, 3000, 2000, 1500, 3000, 4500], 2], ['Háló', [4200, 3500, 4200, 3500]], ['Gyerekszoba', [3600, 3000, 3600, 3000]], ['Fürdő', [2400, 1800, 2400, 1800]], ['WC', [900, 1500, 900, 1500]], ['Konyha', [3200, 2600, 3200, 2600]], ['Előszoba nagyon hosszú névvel', [1200, 4000, 1200, 4000]]].map(([name, walls, notch], r) => ({ id: 'r' + r, name, height: 2700, level: 0, walls: walls.map((len, i) => ({ id: 'r' + r + 'w' + i, len, turn: i === notch ? 'bal' : 'jobb' })), openings: [] })) };
  for (const [label, device] of SIZES) await t('több szoba, ' + label + ': egymás mellett, átfedés nélkül, a feliratok nem takarják egymást', device, 'lakas1f', async (h, page) => {
    await h.put(FLAT); await h.tab('Lakás'); const l = await h.labels('.home-plan'); assert.deepStrictEqual(l.bad, []); for (const x of ['Nappali', 'Háló', 'Gyerekszoba', 'WC', 'Konyha']) assert(l.names.includes(x), x + ' – ' + l.names); assert(l.dims.length >= 12, l.dims.join());
    const boxes = await page.$$eval('.home-plan .floor', x => x.map(e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; })); assert.strictEqual(boxes.length, 7);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => assert(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]))); await tidy(page, 'fül');
  });

  for (const [label, device] of SIZES.slice(0, 2)) await t('alaprajz, ' + label + ', ujjal: két ujjal nagyítható és mozgatható, egy ujjal az oldal görög; a tervet nem változtatja', device, 'lakas1f', async (h, page) => {
    await h.put(FLAT); await h.tab('Lakás'); await page.evaluate(() => scrollTo(0, 0)); const cdp = await page.context().newCDPSession(page), was = await h.plan(), a = await h.view(), cx = Math.round(a.S.x + a.S.w / 2), cy = Math.round(a.S.y + a.S.h / 2);
    const touch = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
    const two = async (from, to) => { await touch('touchStart', from[0]); await touch('touchStart', ...from); for (let i = 1; i <= 8; i++) await touch('touchMove', ...from.map((p, j) => p.map((v, k) => v + (to[j][k] - v) * i / 8))); await touch('touchEnd'); await h.settle(); };
    const scroll = () => page.evaluate(() => [scrollY, visualViewport.scale]), near = (x, y, why) => assert(Math.abs(x - y) < 3, why + ': ' + x + ' ≠ ' + y);
    const px = a.x + 20, py = a.y + 20; // az ujjak közti pont ugyanott marad
    await two([[px - 30, py], [px + 30, py]], [[px - 90, py], [px + 90, py]]); let b = await h.view(); near(b.w, a.w * 3, 'háromszoros nagyítás'); near(b.x, px - 60, 'az ujjak alatti pont'); near(b.y, py - 60, 'az ujjak alatti pont');
    assert.deepStrictEqual(await scroll(), [0, 1]); assert((await h.labels('.home-plan')).dims.length > 0);
    await two([[cx - 30, cy], [cx + 30, cy]], [[cx - 80, cy - 40], [cx - 20, cy - 40]]); const c = await h.view(); near(c.w, b.w, 'mozgatáskor a méret'); near(c.x, b.x - 50, 'mozgatás'); near(c.y, b.y - 40, 'mozgatás'); assert.deepStrictEqual(await scroll(), [0, 1]);
    assert(!await h.sheet(), 'két ujj nem nyit szerkesztőt');
    await h.press(page.locator('.room').first()); await h.settle(); await h.fill('Szoba neve', 'Szoba'); await h.press(page.getByRole('button', { name: 'Kész' })); await h.settle(); near((await h.view()).w, c.w, 'szerkesztés után is marad a nagyítás'); await h.act('undo');
    await page.evaluate(() => scrollTo(0, 0)); await h.settle();
    await h.act('planfit'); const d = await h.view(); near(d.w, a.w, 'egész lakás'); near(d.x, a.x, 'egész lakás'); assert(await page.locator('[data-act="planfit"]').isDisabled());
    await touch('touchStart', [cx, cy + 60]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [cx, cy + 60 - i * 15]); await page.waitForTimeout(16); } await touch('touchEnd'); await page.waitForTimeout(300); if (label === 'telefon') assert((await scroll())[0] > 40, 'egy ujjal görög'); near((await h.view()).w, a.w, 'egy ujj nem nagyít'); assert(!await h.sheet());
    assert.deepStrictEqual(await h.plan(), was);
  });

  await t('alaprajz, gép: görgővel nagyítható, húzással mozgatható, húzás után nem nyílik szerkesztő; ablakméret-váltást követi', DESKTOP, 'lakas1f', async (h, page) => {
    await h.put(FLAT); await h.tab('Lakás'); const a = await h.view(), x = a.x + a.w / 2, y = a.y + a.h / 4; await page.mouse.move(x, y); await page.mouse.wheel(0, -300); await h.settle();
    const b = await h.view(); assert(b.w > a.w * 1.5); assert(Math.abs(b.x + b.w / 2 - x) < 2 && Math.abs(b.y + b.h / 4 - y) < 2); assert.strictEqual(await page.evaluate(() => scrollY), 0);
    await page.mouse.down(); await page.mouse.move(x - 40, y + 25, { steps: 5 }); await page.mouse.up(); await h.settle(); const c = await h.view(); assert(Math.abs(c.x - b.x + 40) < 2 && Math.abs(c.y - b.y - 25) < 2); assert(!await h.sheet());
    await page.mouse.click(x - 40, y + 25); await h.settle(); assert(await h.sheet()); await page.keyboard.press('Escape'); await h.settle();
    await page.mouse.wheel(0, 3000); await page.mouse.wheel(0, 3000); await page.mouse.wheel(0, 3000); await h.settle(); assert(Math.abs((await h.view()).w - a.w) < 1); await page.setViewportSize({ width: 700, height: 700 }); await page.waitForTimeout(100); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []); await tidy(page, 'keskeny ablak');
  });

  await browser.close();
  if (only.length && !seen) { console.error('Nincs ilyen nevű teszt: ' + only.join(', ')); process.exit(1); }
  console.log(n + ' képernyőteszt rendben' + (parts > 1 ? ' (' + part + '/' + parts + '. rész, összesen ' + seen + ' teszt).' : '.'));
})().catch(e => { console.error(e); process.exit(1); });
