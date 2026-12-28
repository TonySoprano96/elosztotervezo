// A „Lakás” fül tesztjei igazi böngészőben. Futtatás: node tests/home-screen.test.js [név részlete] … [--resz=1/3]
// A részlet, a --resz és a kihagyás ugyanúgy működik, mint a tests/screen.test.js-ben.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const pencil = require('./pencil.js');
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

  // A következő újratöltéstől él. magaban: a letett kapcsoló alá nem kerül dugalj, és nem áll be az ajtóhoz; csillag: az „Új” munka csillagpontos módja; dobozos: ugyanott a szobánkénti gerinc (Szerelés sor)
  const magaban = page => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('et.settings')) || {}; s.rules = { ...s.rules, underSwitch: 'nem', doorSwitch: 0 }; localStorage.setItem('et.settings', JSON.stringify(s)); });
  const auto = async (page, o) => { await magaban(page); await page.evaluate(o => localStorage.setItem('et.auto', JSON.stringify(o)), { v: 5, ring: false, join: false, ...o }); }, csillag = page => auto(page, {}), dobozos = page => auto(page, { star: false });
  async function t(name, device, tpl, fn) {
    if (only.length && !only.some(s => name.toLowerCase().includes(s))) return;
    if (seen++ % parts !== part - 1) return;
    const ctx = await browser.newContext({ reducedMotion: 'reduce', ...device }), page = await ctx.newPage(), errors = []; // a nézetváltás mozgását külön teszt nézi
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.goto(URL_);
    if (tpl) { await page.click('[data-tpl="' + tpl + '"]'); await page.waitForSelector('.dev'); }
    try { await fn(helpers(page, !!device.hasTouch), page); assert.deepStrictEqual(errors, []); } catch (e) { console.error('✗ ' + name); throw e; }
    await ctx.close(); n++; console.log('✓ ' + name);
  }

  const MENU = ['roomname', 'roomcopy', 'roommode', 'roomdel', 'alignnew', 'optwin', 'opunlink'];
  const toPlan = async page => { const b = page.locator('.hm-bar [data-v="plan"][aria-pressed="false"]'); if (await b.count() && !await page.locator('.home-plan').count()) { await b.click(); await page.waitForTimeout(30); } };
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
      act: async (name, i = 0) => {
        if (MENU.includes(name) && !await page.locator('.hs-menu').count()) { await h.press(page.locator('#sheet [data-act="more"]')); await h.settle(); } // a ritkább műveletek a három pont mögött
        await h.press(page.locator('[data-act="' + name + '"]').nth(i)); await h.settle();
      },
      // Alaprajz / 3D / Szobák
      go: async v => { await h.press(page.locator('.hm-bar [data-v="' + v + '"]')); await h.settle(); },
      room: async i => { await h.go('rooms'); await h.press(page.locator('.room').nth(i)); await h.settle(); },
      inRooms: async fn => { const v = await page.locator('.hm-bar [aria-pressed="true"]').getAttribute('data-v'); await h.go('rooms'); const x = await fn(); await h.go(v); return x; },
      count: async () => { if (await page.locator('.home-empty').count()) return page.locator('.room').count(); return h.inRooms(() => page.locator('.room').count()); },
      // Az összesítő: alapterület, szobaszám, ajtó + ablak
      sum: () => h.inRooms(() => page.locator('.hm-sum b').allInnerTexts()),
      add: async i => { await h.act('roomnew'); await h.act('roomadd', i); },
      // A hiányzó és hibás adatok listája; todo nyitva hagyja, todos csak kiolvassa
      todo: async () => { await h.act('todo'); return page.locator('.fit-list .op-row'); },
      todos: async () => { if (!await page.locator('.hm-todo').count()) return []; const l = await (await h.todo()).allInnerTexts(); await h.act('close'); return l.map(x => x.replace(/\s*\n\s*/g, ' – ')); },
      title: async () => (await page.locator('#sheet .hs-top h2').innerText()) + ' – ' + await page.locator('#sheet .hs-sub').innerText(),
      // Kész a lap alján; a szoba lapja a bezárás gombbal csukódik. Utána az alaprajz látszik
      ready: async () => { const b = page.locator('#sheet .hs-foot .btn').last(); await h.press(await b.count() ? b : page.locator('#sheet [data-act="close"]')); await h.settle(); if (!await h.sheet()) await toPlan(page); },
      // A fal sorának kinyitása: sarokirány, beszúrás, törlés
      wall: async i => { const b = page.locator('#sheet .wall').nth(i).locator('[data-act="wallopen"]'); if (await b.getAttribute('aria-expanded') !== 'true') { await h.press(b); await h.settle(); } },
      input: label => page.locator('#sheet').getByLabel(new RegExp('^' + label + '\\s*(cm|m)?$')), // a mező neve mögött a mértékegység is ott van
      fill: async (label, v) => h.write(h.input(label), v),
      // Toll után a számmezőbe a program saját billentyűi írnak
      write: async (x, v) => {
        await h.press(x); if (!await x.evaluate(e => e.readOnly)) { await x.fill(v); await x.blur(); await h.settle(); return; }
        await h.settle(); for (const k of v) await h.press(page.locator('.hd-pad [data-k="' + k + '"]')); await h.press(page.locator('.hd-pad [data-k="ok"]')); await h.settle();
      },
      sheet: () => page.evaluate(() => document.getElementById('sheet').open),
      // Falak a nyitott szerkesztőben: '5,00 jobb' – az első fal már megvan, a többit a „Következő fal” adja
      walls: async list => { for (const [i, x] of list.entries()) {
        if (i) await h.act('walladd', await page.locator('[data-act="walladd"]').count() - 1);
        const [len, turn] = x.split(' '); await page.locator('#sheet .wall').nth(i).locator('input').fill(len); await h.press(page.locator('#sheet .wall').nth(i).locator('[data-val="' + turn + '"]')); await h.settle();
      } },
      // A látható méretek a rajzon, és ami a rajzról kilóg vagy egymást takarja
      labels: sel => page.$eval(sel, svg => {
        const S = svg.getBoundingClientRect(), kind = e => e.matches('.d') ? 'dim' : e.matches('.n1, .n2') ? 'name' : e.closest('.no') ? 'no' : '', all = [...svg.querySelectorAll('.labels text')].filter(e => getComputedStyle(e).visibility !== 'hidden').map(e => ({ t: e.textContent, k: kind(e), b: e.getBoundingClientRect() }));
        const bad = []; all.forEach((x, i) => { if (x.b.left < S.left || x.b.right > S.right || x.b.top < S.top || x.b.bottom > S.bottom) bad.push('kilóg: ' + x.t); all.slice(i + 1).forEach(y => { if (x.b.left < y.b.right - 1 && y.b.left < x.b.right - 1 && x.b.top < y.b.bottom - 1 && y.b.top < x.b.bottom - 1 && !(x.k === 'name' && y.k === 'name')) bad.push(x.t + ' × ' + y.t); }); });
        const of = k => all.filter(x => x.k === k).map(x => x.t); return { dims: of('dim'), names: of('name'), nos: of('no'), bad };
      }),
      // Az első szoba két átellenes sarka a képernyőn, a rajz helye és mérete
      view: async () => (await toPlan(page), page.$eval('.home-plan', svg => { const b = svg.querySelector('.floor').getBoundingClientRect(), S = svg.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, S: { x: S.left, y: S.top, w: S.width, h: S.height } }; })),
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
    assert((await page.locator('.home-empty').innerText()).includes('Még nincs szoba ebben a tervben')); assert.strictEqual(await h.count(), 0);
    assert(await page.locator('[data-act="undo"]').isDisabled()); assert.deepStrictEqual(await h.plan(), was); assert(!('home' in was));
    await page.reload(); await page.waitForSelector('.home-empty'); // a fül újratöltés után is nyitva marad
    await h.tab('Adatok'); await page.fill('[data-key="meta.customer"]', 'Próba'); await page.press('[data-key="meta.customer"]', 'Tab'); await h.settle();
    const p = await h.plan(); assert.strictEqual(p.meta.customer, 'Próba'); assert(!('home' in p));
  });

  await t('lakás a tervben, telefon: módosítás, visszavonás, fájlba mentés, újranyitás és másolás után is ugyanaz', PHONE, 'lakas1f', async (h, page) => {
    await h.put(HOME); await h.tab('Lakás');
    assert.strictEqual(await page.locator('.home-empty').count(), 0);
    await h.go('rooms'); assert.deepStrictEqual(await page.$$eval('.room', x => x.map(r => [...r.querySelectorAll('.tx > *, .v')].map(c => c.textContent))), [['Nappali <b>&', '1 ajtónál, ablaknál hiányzik adat', '19,50 m²'], ['Névtelen szoba', 'Legalább négy fal kell a szobához', '–']]);
    assert.deepStrictEqual(await page.locator('.hm-sum b').allInnerTexts(), ['19,50 m²', '2', '1 + 1 + 1']);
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
    assert.notStrictEqual((await h.plan()).id, saved.id); await same('másolat'); await h.tab('Lakás'); assert.strictEqual(await h.count(), 2);
  });

  await t('hibás lakás, telefon: a terv böngészőből és fájlból is megnyílik, minden fül használható', PHONE, 'lakas1f', async (h, page) => {
    const rows = (await h.plan()).rows;
    for (const [bad, rooms] of [[null, 0], ['x', 0], [[], 0], [{}, 0], [{ rooms: 5 }, 0], [{ rooms: [null, {}, { name: {}, height: 'x', walls: [null, 3], openings: [null, { type: 'toString' }] }] }, 2]]) {
      await h.put(bad);
      for (const name of ['Lakás', 'Szekrény', 'Ellenőrzés', 'Anyag']) { await h.tab(name); assert((await h.current()).includes(name)); }
      await h.tab('Lakás'); assert.strictEqual(await h.count(), rooms, JSON.stringify(bad)); assert.strictEqual(await page.locator('.home-empty').count(), rooms ? 0 : 1);
      const p = await h.plan(); assert.deepStrictEqual(p.rows, rows);
      await h.list(); page.once('dialog', d => d.accept()); await h.open(JSON.stringify({ kind: 'project', project: { ...p, home: bad } })); assert.deepStrictEqual((await h.plan()).rows, rows);
      await h.tab('Lakás'); assert.strictEqual(await h.count(), rooms);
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
    const start = await h.plan(); await h.tab('Lakás'); await h.add(0);
    assert.deepStrictEqual(await h.rooms(), [{ name: '', height: null, walls: [[null, 'jobb'], [null, 'jobb'], [null, 'jobb'], [null, 'jobb']] }]);
    assert.deepStrictEqual(await page.$$eval('#sheet input', x => x.map(e => e.value)), ['', '', '', '']); assert.strictEqual(await page.locator('.lenf.need').count(), 3);
    await tidy(page, 'üres szerkesztő');
    await h.fill('Szoba neve', 'Háló'); await h.fill('Hossz', '4,20'); assert((await page.locator('.room-fix').innerText()).includes('Hiányzik a szélesség.'));
    await h.fill('Szélesség', '3.5'); await h.fill('Belmagasság', '2,7');
    assert.deepStrictEqual(await h.rooms(), [{ name: 'Háló', height: 2700, walls: [[4200, 'jobb'], [3500, 'jobb'], [4200, 'jobb'], [3500, 'jobb']] }]);
    assert.strictEqual(await page.locator('#sheet .hs-sub').innerText(), '14,70 m²'); assert.strictEqual(await page.locator('.room-fix, .lenf.need').count(), 0);
    let l = await h.labels('.home-plan'); assert.deepStrictEqual([l.dims.sort(), l.nos.sort(), l.bad], [['3,50', '4,20'], ['1', '2', '3', '4'], []]); await tidy(page, 'kitöltött szerkesztő');
    // amit nem ért, az nem kerül a tervbe, de nem is vész el
    await h.fill('Hossz', 'négy'); assert(await page.locator('.lenf.bad').count()); assert.strictEqual(await h.input('Hossz').inputValue(), 'négy'); assert((await page.locator('.room-bad').innerText()).includes('„négy”')); assert.strictEqual((await h.rooms())[0].walls[0][0], 4200); await tidy(page, 'nem értett méret');
    await h.fill('Hossz', '4,5'); assert.strictEqual(await page.locator('.lenf.bad').count(), 0); assert.strictEqual((await h.rooms())[0].walls[2][0], 4500);
    await h.act('roomcopy'); assert.deepStrictEqual((await h.rooms()).map(r => r.name), ['Háló', 'Háló (másolat)']); await h.fill('Szélesség', '2'); assert.deepStrictEqual((await h.rooms()).map(r => r.walls[1][0]), [3500, 2000]); // a másolat külön él
    await h.ready(); assert(!await h.sheet());
    l = await h.labels('.home-plan'); assert.deepStrictEqual(l.bad, []); assert(l.names.includes('Háló') && l.names.includes('15,75 m²')); assert(l.dims.includes('4,50') && l.dims.includes('3,50') && l.dims.includes('2,00'), l.dims.join()); await tidy(page, 'fül');
    // a listából és a rajzról is megnyílik
    await h.room(1); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Háló (másolat)'); await h.act('roomdel'); assert(!await h.sheet()); assert.strictEqual((await h.rooms()).length, 1);
    const v = await h.view(), at = [v.x + v.w * .3, v.y + v.h * .3]; if (device.hasTouch) await page.touchscreen.tap(...at); else await page.mouse.click(...at); await h.settle(); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Háló');
    await h.act('roomdel'); assert.strictEqual(await page.locator('.home-empty').count(), 1);
    while (!await page.locator('[data-act="undo"]').isDisabled()) { await h.act('undo'); }
    assert.deepStrictEqual(await h.plan(), start);
    while (!await page.locator('[data-act="redo"]').isDisabled()) await h.act('redo'); assert.deepStrictEqual(await h.rooms(), []);
    await h.act('undo'); assert.strictEqual((await h.rooms())[0].walls[0][0], 4500); await page.reload(); await page.waitForSelector('.home-plan'); assert((await h.labels('.home-plan')).dims.includes('4,50'));
  });

  for (const [label, device] of SIZES) await t('más alakú szoba, ' + label + ': falanként hossz és sarokirány; fal beszúrása és törlése; másolás, visszavonás', device, 'lakas1f', async (h, page) => {
    await h.tab('Lakás'); await h.add(1);
    assert.deepStrictEqual((await h.rooms())[0].walls, [[null, null]]); assert.strictEqual(await page.locator('#sheet .wall [aria-pressed="true"]').count(), 0); // a sarok irányát sem találja ki
    await h.walls(L.slice(0, 3)); assert.strictEqual((await h.labels('.home-plan')).dims.length, 3); await tidy(page, 'félig kész'); // félkészen is látszik a rajz
    await h.press(page.getByRole('button', { name: 'Következő fal' })); await h.settle(); await page.locator('#sheet .wall').nth(3).locator('input').fill(L[3].split(' ')[0]); await h.press(page.locator('#sheet .wall').nth(3).locator('[data-val="jobb"]')); await h.settle();
    for (const i of [4, 5]) { await h.press(page.getByRole('button', { name: 'Következő fal' })); await h.settle(); assert(await page.locator('#sheet .wall').nth(i).locator('input').evaluate(e => e === document.activeElement), 'az új fal mezője kapja a fókuszt'); await page.keyboard.type(L[i].split(' ')[0]); await h.press(page.locator('#sheet .wall').nth(i).locator('[data-val="jobb"]')); await h.settle(); }
    assert.deepStrictEqual((await h.rooms())[0].walls, LW); assert.strictEqual(await page.locator('#sheet .hs-sub').innerText(), '19,50 m²');
    let l = await h.labels('.home-plan'); assert.deepStrictEqual([l.nos.length, l.bad], [6, []]); assert(l.dims.length >= 4, l.dims.join()); await tidy(page, 'kész L');
    await h.fill('Szoba neve', 'Nappali'); await h.fill('Belmagasság', '2,70');
    // közbülső fal törlése és beszúrása
    await h.wall(2); await h.press(page.getByRole('button', { name: 'A 3. fal törlése' })); await h.settle(); assert.deepStrictEqual((await h.rooms())[0].walls, LW.filter((_, i) => i !== 2));
    await h.wall(1); await h.press(page.getByRole('button', { name: 'Új fal a 2. fal után' })); await h.settle(); assert.deepStrictEqual((await h.rooms())[0].walls[2], [null, null]); await page.keyboard.type('2'); await h.press(page.locator('#sheet .wall').nth(2).locator('[data-val="bal"]')); await h.settle(); assert.deepStrictEqual((await h.rooms())[0].walls, LW);
    await h.act('roomcopy'); await h.ready();
    l = await h.labels('.home-plan'); assert.deepStrictEqual(l.bad, []); for (const x of ['5,00', '3,00', '4,50', '19,50 m²']) assert([...l.dims, ...l.names].includes(x), x + ': ' + l.dims);
    await tidy(page, 'fül');
    await h.act('undo'); assert.strictEqual((await h.rooms()).length, 1); l = await h.labels('.home-plan'); assert.strictEqual(l.dims.length, 6, 'egy szobánál minden méret olvasható');
    // ami szemközt egyforma, az falanként felvéve is falanként marad, amíg szerkesztik
    await h.add(1); await h.walls(['4 jobb', '3 jobb', '4 jobb', '3 jobb']); assert.strictEqual(await page.locator('#sheet .wall').count(), 4); assert.strictEqual(await page.locator('#sheet .hs-sub').innerText(), '12,00 m²');
  });

  for (const [label, device] of SIZES) await t('záró hiba, ' + label + ': magától semmi nem változik, a felhasználó választ falat, egy koppintással javul, visszavonható', device, 'lakas1f', async (h, page) => {
    await h.tab('Lakás'); await h.add(1); await h.walls(['4,00 jobb', '3,00 jobb', '3,95 jobb', '3,02 jobb']);
    const was = [[4000, 'jobb'], [3000, 'jobb'], [3950, 'jobb'], [3020, 'jobb']]; assert.deepStrictEqual((await h.rooms())[0].walls, was);
    const box = await page.locator('.room-fix').innerText(); assert(box.includes('A falak nem zárnak össze') && box.includes('5 cm az eltérés') && box.includes('2 cm az eltérés'), box);
    assert.deepStrictEqual(await page.locator('.room-fix .chip').allInnerTexts(), ['Az 1. fal: 4,00 → 3,95 m', 'A 3. fal: 3,95 → 4,00 m', 'A 2. fal: 3,00 → 3,02 m', 'A 4. fal: 3,02 → 3,00 m']); assert.strictEqual(await page.locator('.home-plan .gap').count(), 1); await tidy(page, 'záró hiba');
    await h.ready(); assert.deepStrictEqual((await h.rooms())[0].walls, was); assert((await h.todos()).join().includes('nem zárnak össze')); assert.strictEqual(await page.locator('.home-plan .gap').count(), 1); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []); await tidy(page, 'fül');
    await h.press((await h.todo()).first()); await h.settle(); assert(await page.locator('.room-fix .chip').first().evaluate(e => { const b = e.getBoundingClientRect(), s = document.querySelector('.sheet-body').getBoundingClientRect(); return b.top >= s.top && b.bottom <= s.bottom; }), 'a javaslat a képernyőre görög'); await h.press(page.getByRole('button', { name: 'A 3. fal: 3,95 → 4,00 m' })); await h.settle(); assert.deepStrictEqual((await h.rooms())[0].walls.map(w => w[0]), [4000, 3000, 4000, 3020]);
    await h.press(page.getByRole('button', { name: 'A 2. fal: 3,00 → 3,02 m' })); await h.settle(); assert.deepStrictEqual((await h.rooms())[0].walls.map(w => w[0]), [4000, 3020, 4000, 3020]); assert.strictEqual(await page.locator('.room-fix').count(), 0); assert.strictEqual(await page.locator('#sheet .hs-sub').innerText(), '12,08 m²');
    await h.ready(); await h.act('undo'); await h.act('undo'); assert.deepStrictEqual((await h.rooms())[0].walls, was);
  });

  await t('szoba szerkesztése, telefon: a Vissza (Escape) és a fülváltás sem veszíti el az éppen írt méretet; változatlan mező nem ad visszavonási lépést', PHONE, 'lakas1f', async (h, page) => {
    await h.tab('Lakás'); await h.add(0); const x = h.input('Hossz');
    await x.fill('4,20'); await page.keyboard.press('Escape'); await h.settle(); assert(!await h.sheet()); assert.strictEqual((await h.rooms())[0].walls[0][0], 4200);
    await h.room(0); await h.input('Szélesség').fill('3'); await page.evaluate(() => { location.hash = location.hash.replace('lakas', 'adatok'); }); await h.settle(); assert(!await h.sheet()); await h.tab('Lakás'); assert.strictEqual((await h.rooms())[0].walls[1][0], 3000);
    await h.room(0); await h.fill('Hossz', '4.2'); await h.ready(); await h.act('undo'); assert.strictEqual((await h.rooms())[0].walls[1][0], null);
    // falon lévő nyílás a fallal együtt törlődik, és együtt is jön vissza
    await h.put(HOME); await page.waitForSelector('.home-plan'); await h.room(0); await h.wall(0); await h.press(page.getByRole('button', { name: 'Az 1. fal törlése' })); await h.settle(); assert.deepStrictEqual((await h.plan()).home.rooms[0].openings.map(o => o.id), ['o2', 'o3']); assert((await page.locator('#toast').innerText()).includes('1 nyílással'));
    await h.ready(); await h.act('undo'); assert.deepStrictEqual((await h.plan()).home, HOME);
  });

  const FLAT = { rooms: [['Nappali', [5000, 3000, 2000, 1500, 3000, 4500], 2], ['Háló', [4200, 3500, 4200, 3500]], ['Gyerekszoba', [3600, 3000, 3600, 3000]], ['Fürdő', [2400, 1800, 2400, 1800]], ['WC', [900, 1500, 900, 1500]], ['Konyha', [3200, 2600, 3200, 2600]], ['Előszoba nagyon hosszú névvel', [1200, 4000, 1200, 4000]]].map(([name, walls, notch], r) => ({ id: 'r' + r, name, height: 2700, level: 0, walls: walls.map((len, i) => ({ id: 'r' + r + 'w' + i, len, turn: i === notch ? 'bal' : 'jobb' })), openings: [] })) };
  for (const [label, device] of SIZES) await t('több szoba, ' + label + ': egymás mellett, átfedés nélkül, a feliratok nem takarják egymást', device, 'lakas1f', async (h, page) => {
    await h.put(FLAT); await h.tab('Lakás'); const l = await h.labels('.home-plan'); assert.deepStrictEqual(l.bad, []); for (const x of ['Nappali', 'Háló', 'Gyerekszoba', 'WC', 'Konyha']) assert(l.names.includes(x), x + ' – ' + l.names); assert(l.dims.length >= 12, l.dims.join());
    const boxes = await page.$$eval('.home-plan .floor', x => x.map(e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; })); assert.strictEqual(boxes.length, 7);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => assert(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]))); await tidy(page, 'fül');
  });

  for (const [label, device] of SIZES.slice(0, 2)) await t('alaprajz, ' + label + ', ujjal: két ujjal nagyítható és mozgatható, egy ujjal csak a nagyított rajz mozdul, az oldal nem; a tervet nem változtatja', device, 'lakas1f', async (h, page) => {
    await h.put(FLAT); await h.tab('Lakás'); await page.evaluate(() => scrollTo(0, 0)); const cdp = await page.context().newCDPSession(page), was = await h.plan(), a = await h.view(), cx = Math.round(a.S.x + a.S.w / 2), cy = Math.round(a.S.y + a.S.h / 2);
    const touch = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
    const two = async (from, to) => { await touch('touchStart', from[0]); await touch('touchStart', ...from); for (let i = 1; i <= 8; i++) await touch('touchMove', ...from.map((p, j) => p.map((v, k) => v + (to[j][k] - v) * i / 8))); await touch('touchEnd'); await h.settle(); };
    const scroll = () => page.evaluate(() => [scrollY, visualViewport.scale]), near = (x, y, why) => assert(Math.abs(x - y) < 3, why + ': ' + x + ' ≠ ' + y);
    const px = a.x + 20, py = a.y + 20; // az ujjak közti pont ugyanott marad
    await two([[px - 30, py], [px + 30, py]], [[px - 90, py], [px + 90, py]]); let b = await h.view(); near(b.w, a.w * 3, 'háromszoros nagyítás'); near(b.x, px - 60, 'az ujjak alatti pont'); near(b.y, py - 60, 'az ujjak alatti pont');
    assert.deepStrictEqual(await scroll(), [0, 1]); assert((await h.labels('.home-plan')).dims.length > 0);
    await two([[cx - 30, cy], [cx + 30, cy]], [[cx - 80, cy - 40], [cx - 20, cy - 40]]); const c = await h.view(); near(c.w, b.w, 'mozgatáskor a méret'); near(c.x, b.x - 50, 'mozgatás'); near(c.y, b.y - 40, 'mozgatás'); assert.deepStrictEqual(await scroll(), [0, 1]);
    assert(!await h.sheet(), 'két ujj nem nyit szerkesztőt');
    await h.room(0); await h.fill('Szoba neve', 'Szoba'); await h.ready(); near((await h.view()).w, c.w, 'szerkesztés után is marad a nagyítás'); await h.act('undo');
    await page.evaluate(() => scrollTo(0, 0)); await h.settle();
    await h.act('planfit'); const d = await h.view(); near(d.w, a.w, 'egész lakás'); near(d.x, a.x, 'egész lakás'); assert(await page.locator('[data-act="planfit"]').isDisabled());
    const one = async () => { await touch('touchStart', [cx, cy + 60]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [cx, cy + 60 - i * 10]); await page.waitForTimeout(16); } await touch('touchEnd'); await page.waitForTimeout(300); };
    await one(); let e = await h.view(); near(e.w, a.w, 'egy ujj nem nagyít'); near(e.y, a.y, 'az egész lakás a helyén marad'); assert(!await h.sheet(), 'a húzás nem nyit szerkesztőt');
    await two([[cx - 30, cy], [cx + 30, cy]], [[cx - 90, cy], [cx + 90, cy]]); const f = await h.view(); await one(); e = await h.view(); near(e.w, f.w, 'egy ujj nem nagyít'); near(e.x, f.x, 'függőleges húzás'); near(e.y, f.y - 80, 'a nagyított rajz az ujjal mozdul'); assert(!await h.sheet(), 'a húzás nem nyit szerkesztőt'); assert.deepStrictEqual(await scroll(), [0, 1]);
    assert.deepStrictEqual(await h.plan(), was);
  });

  await t('alaprajz, gép: görgővel nagyítható, húzással mozgatható, húzás után nem nyílik szerkesztő; ablakméret-váltást követi', DESKTOP, 'lakas1f', async (h, page) => {
    await h.put(FLAT); await h.tab('Lakás'); const a = await h.view(), x = a.x + a.w / 2, y = a.y + a.h / 4; await page.mouse.move(x, y); await page.mouse.wheel(0, -300); await h.settle();
    const b = await h.view(); assert(b.w > a.w * 1.5); assert(Math.abs(b.x + b.w / 2 - x) < 2 && Math.abs(b.y + b.h / 4 - y) < 2); assert.strictEqual(await page.evaluate(() => scrollY), 0);
    await page.mouse.down(); await page.mouse.move(x - 40, y + 25, { steps: 5 }); await page.mouse.up(); await h.settle(); const c = await h.view(); assert(Math.abs(c.x - b.x + 40) < 2 && Math.abs(c.y - b.y - 25) < 2); assert(!await h.sheet());
    await page.mouse.click(x - 40, y + 25); await h.settle(); assert(await h.sheet()); await page.keyboard.press('Escape'); await h.settle();
    await page.mouse.wheel(0, 3000); await page.mouse.wheel(0, 3000); await page.mouse.wheel(0, 3000); await h.settle(); assert(Math.abs((await h.view()).w - a.w) < 1); await page.setViewportSize({ width: 700, height: 700 }); await page.waitForTimeout(100); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []); await tidy(page, 'keskeny ablak');
  });

  // ---- Nyílások ----
  const box = (name, r, ls, ops) => ({ id: r, name, height: 2700, level: 0, walls: ls.map((len, i) => ({ id: r + 'w' + (i + 1), len, turn: 'jobb' })), openings: ops.map((o, i) => ({ id: r + 'o' + (i + 1), type: 'ajto', left: null, width: null, height: null, ...(o.type === 'ablak' ? { sill: null } : {}), ...o, wall: o.wall ? r + 'w' + o.wall : null })) });
  // Az első szoba egy falának pontja a képernyőn, a bal saroktól mm-re; off: ennyi képponttal a szoba belseje felé
  const wallAt = async (page, id, mm, off = 0) => (await toPlan(page), page.evaluate(([id, mm, off]) => {
    const l = document.querySelector('.home-plan .wl[data-wall="' + id + '"]'), m = l.getScreenCTM(), p = n => new DOMPoint(+l.getAttribute('x' + n), +l.getAttribute('y' + n)).matrixTransform(m), a = p(1), b = p(2), d = Math.hypot(b.x - a.x, b.y - a.y), len = Math.hypot(l.getAttribute('x2') - l.getAttribute('x1'), l.getAttribute('y2') - l.getAttribute('y1')), ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
    return [a.x + ux * d * mm / len - uy * off, a.y + uy * d * mm / len + ux * off];
  }, [id, mm, off]));
  const ops = async h => (await h.plan()).home.rooms.flatMap(r => r.openings), op = async (h, i = 0) => (await ops(h))[i];
  const touches = async page => { const cdp = await page.context().newCDPSession(page); return (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) }); };
  const wallTo = async (h, page, i) => { if (!await page.locator('[data-act="opwall"]').count()) await h.act('opwalls'); await h.act('opwall', i); }; // másik falra: a „Fal” sor kinyitva mutatja a falakat
  const undoOff = page => page.locator('[data-act="undo"]').isDisabled();

  for (const [label, device] of SIZES) await t('nyílás, ' + label + ': falra koppintva felvehető, számmal átírható; ami lelógna vagy egymásba érne, nem kerül a tervbe; az ajtó nyitása látszik', device, 'lakas1f', async (h, page) => {
    await h.put({ rooms: [box('Szoba', 'a', [4000, 3000, 4000, 3000], [])] }); await h.tab('Lakás'); const start = await h.plan(), tap = async p => { await (device.hasTouch ? page.touchscreen.tap(...p) : page.mouse.click(...p)); await h.settle(); };
    for (const off of [-20, 0, 20]) { await tap(await wallAt(page, 'aw2', 1000, off)); assert((await h.title()).startsWith('2. fal'), 'legalább 44 képpontos sáv: ' + off); await h.act('close'); }
    await tap(await wallAt(page, 'aw1', 2000, 60)); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Szoba'); await h.act('close'); assert.deepStrictEqual(await h.plan(), start);
    await tap(await wallAt(page, 'aw1', 2000)); await tidy(page, 'fajta'); assert.strictEqual((await ops(h)).length, 0, 'a fajta választása előtt semmi nem kerül a tervbe'); await h.press(page.getByRole('button', { name: 'Ajtó', exact: true })); await h.settle();
    let o = await op(h); assert(Math.abs(o.left - 2000) <= 30, String(o.left)); assert.deepStrictEqual([o.type, o.wall, o.width, o.height, o.hinge, o.swing], ['ajto', 'aw1', null, null, undefined, undefined]); assert.strictEqual(await page.locator('.lenf.need').count(), 2); assert.strictEqual(await page.locator('.need-seg').count(), 2); assert((await page.locator('#sheet .issue').innerText()).includes('Hiányzik a szélessége.')); await tidy(page, 'új ajtó');
    assert.strictEqual(await page.locator('.home-plan .mark circle:not([visibility])').count(), 1);
    await h.fill('Szélesség', '0,9'); o = await op(h); assert(Math.abs(o.left - 1550) <= 30, 'a koppintás a közepe: ' + o.left); await h.fill('Bal saroktól', '80 cm'); await h.fill('Magasság', '2,10');
    await h.press(page.getByRole('button', { name: 'Bal', exact: true })); await h.settle(); assert.strictEqual(await page.locator('.home-plan .leaf').count(), 0); await h.press(page.getByRole('button', { name: 'Befelé' })); await h.settle(); assert.strictEqual(await page.locator('.home-plan .leaf').count(), 1);
    const good = { ...o, left: 800, height: 2100, hinge: 'bal', swing: 'be' }; assert.deepStrictEqual(await op(h), good); assert((await page.locator('#sheet').innerText()).includes('jobb saroktól 2,30 m')); assert.strictEqual(await page.locator('#sheet .issue, .need-seg, .lenf.need').count(), 0); await tidy(page, 'kész ajtó');
    // lelógna: nem kerül be, megmondja, mennyi fér; ha a másik adattal együtt már jó, bekerül
    await h.fill('Bal saroktól', '3,4'); assert.deepStrictEqual(await op(h), good); let why = await page.locator('#sheet .room-bad').innerText(); assert(why.includes('30 cm-rel lelóg az 1. falról') && why.includes('0,00–3,10 m'), why); assert.strictEqual(await h.input('Bal saroktól').inputValue(), '3,4'); await tidy(page, 'elutasított méret');
    await h.fill('Szélesség', '0,6'); assert.deepStrictEqual(await op(h), { ...good, left: 3400, width: 600 }); assert.strictEqual(await page.locator('#sheet .room-bad, .lenf.bad').count(), 0);
    await h.fill('Magasság', '3'); assert((await page.locator('#sheet .room-bad').innerText()).includes('30 cm-rel a belmagasság fölé ér')); await h.fill('Magasság', 'sok'); assert((await page.locator('#sheet .room-bad').innerText()).includes('„sok”')); await h.act('close'); assert((await page.locator('#toast').innerText()).includes('Nem került a tervbe: „sok”')); assert.strictEqual((await op(h)).height, 2100);
    // második nyílás ugyanarra a falra
    await tap(await wallAt(page, 'aw1', 1000)); await h.press(page.getByRole('button', { name: 'Ablak', exact: true })); await h.settle(); await h.fill('Bal saroktól', '2'); await h.fill('Szélesség', '1,5'); why = await page.locator('#sheet .room-bad').innerText(); assert(why.includes('10 cm-rel belelóg egy ajtóba') && why.includes('legfeljebb 1,40 m'), why); assert.strictEqual((await op(h, 1)).width, null);
    await h.fill('Szélesség', '1,4'); await h.fill('Parapet', '0'); o = await op(h, 1); assert.deepStrictEqual([o.left, o.width, o.sill], [2000, 1400, 0]); await tidy(page, 'ablak');
    // másik falra téve a helye megmarad; ha ott nem fér el, a program újra kérdezi
    await wallTo(h, page, 1); assert.deepStrictEqual([(await op(h, 1)).wall, (await op(h, 1)).left], ['aw2', null]); await wallTo(h, page, 2); await h.fill('Bal saroktól', '1'); await wallTo(h, page, 0); assert.deepStrictEqual([(await op(h, 1)).wall, (await op(h, 1)).left], ['aw1', 1000]);
    await h.act('opdel'); assert(!await h.sheet()); assert.strictEqual((await ops(h)).length, 1); await tidy(page, 'fül'); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []); assert.strictEqual(await page.locator('.home-plan .arc').count(), 1);
    // a rajzon a meglévőre koppintva az nyílik; minden visszavonható
    await tap(await wallAt(page, 'aw1', 3700)); assert.strictEqual(await h.input('Szélesség').inputValue(), '0,60'); await h.act('close');
    await page.reload(); await page.waitForSelector('.home-plan .arc'); assert.strictEqual((await op(h)).left, 3400);
  });

  for (const [label, device] of SIZES.slice(0, 2)) await t('nyílás húzása, ' + label + ', ujjal: nyomva tartva mozdul, mindkét saroktól mért távolság látszik, nem lóg át és nem lóg le; egy visszavonható lépés; görgetés és nagyítás marad', device, 'lakas1f', async (h, page) => {
    await h.put({ rooms: [box('Szoba', 'a', [4000, 3000, 4000, 3000], [{ wall: 1, left: 500, width: 900, height: 2100, hinge: 'bal', swing: 'ki' }, { wall: 1, type: 'ablak', left: 2000, width: 1000 }, { wall: 4, left: 200, width: 800 }])] }); await h.tab('Lakás'); const start = await h.plan(), touch = await touches(page), k = await page.$eval('.home-plan .wl', l => l.getScreenCTM().a);
    const drag = async (from, to, hold = 480) => { await touch('touchStart', from); await page.waitForTimeout(hold); for (let i = 1; i <= 8; i++) await touch('touchMove', from.map((v, j) => v + (to[j] - v) * i / 8)); };
    const near = (x, y) => assert(Math.abs(x - y) <= 20 + 2 / k, x + ' ≠ ' + y);
    const a = await wallAt(page, 'aw1', 950), y0 = await page.evaluate(() => scrollY); await drag(a, [a[0] + 300 * k, a[1] + 25]);
    const tip = await page.locator('.plan-tip').innerText(), [l, r] = [...tip.matchAll(/(\d+),(\d+) m/g)].map(m => +(m[1] + m[2]) * 10); assert(tip.includes('Bal saroktól') && tip.includes('jobb saroktól')); near(l, 800); assert.strictEqual(l + 900 + r, 4000);
    assert(await page.evaluate(() => { const t = document.querySelector('.plan-tip').getBoundingClientRect(), s = document.querySelector('.home-plan').getBoundingClientRect(); return t.left >= s.left && t.right <= s.right && t.top >= s.top && t.bottom <= s.bottom; }), 'a sáv a rajzon belül'); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []); assert.deepStrictEqual(await h.plan(), start, 'húzás közben a terv nem változik');
    await touch('touchEnd'); await h.settle(); assert.strictEqual((await op(h)).left, l); assert(!await h.sheet()); assert.strictEqual(await page.evaluate(() => scrollY), y0); assert.strictEqual(await page.locator('.plan-tip, .drag').count(), 0);
    await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page), 'egy húzás egy lépés');
    // az ablaknak ütközve megáll, azon túl a következő szabad helyre ugrik; a sarokban is megáll
    let p = await wallAt(page, 'aw1', 950); await drag(p, [p[0] + 700 * k, p[1]]); await touch('touchEnd'); await h.settle(); assert.strictEqual((await op(h)).left, 1100); await h.act('undo');
    p = await wallAt(page, 'aw1', 950); await drag(p, [p[0] + 2900 * k, p[1]]); await touch('touchEnd'); await h.settle(); assert.strictEqual((await op(h)).left, 3100); await h.act('undo');
    p = await wallAt(page, 'aw4', 600); await drag(p, [p[0], p[1] + 1500 * k]); await touch('touchEnd'); await h.settle(); assert.strictEqual((await op(h, 2)).left, 0); await h.act('undo'); // a bal oldali falon a bal sarok alul van
    assert.deepStrictEqual(await h.plan(), start);
    // mozdítás nélkül, megszakadva vagy második ujjal semmi nem változik
    p = await wallAt(page, 'aw1', 950); await touch('touchStart', p); await page.waitForTimeout(480); assert.strictEqual(await page.locator('.plan-tip').count(), 1); await touch('touchEnd'); await h.settle();
    await drag(p, [p[0] + 40, p[1]]); await touch('touchCancel'); await h.settle(); await touch('touchStart', p); await page.waitForTimeout(480); await touch('touchMove', [p[0] + 30, p[1]]); await touch('touchStart', [p[0] + 30, p[1]], [p[0] + 90, p[1] + 60]); assert.strictEqual(await page.locator('.plan-tip').count(), 0); await touch('touchEnd'); await h.settle();
    assert.deepStrictEqual(await h.plan(), start); assert(!await h.sheet()); assert(await undoOff(page));
    // a nyíláson indított gyors mozdulat a nagyított rajzot tolja, a két ujj nagyít
    const v = await h.view(); await touch('touchStart', p); await touch('touchStart', p, [p[0] + 60, p[1]]); for (let i = 1; i <= 6; i++) await touch('touchMove', [p[0] - i * 5, p[1]], [p[0] + 60 + i * 5, p[1]]); await touch('touchEnd'); await h.settle(); assert((await h.view()).w > v.w * 1.5); 
    { const z = await h.view(), q = await wallAt(page, 'aw1', 950); await touch('touchStart', q); for (let i = 1; i <= 8; i++) { await touch('touchMove', [q[0] - i * 5, q[1]]); await page.waitForTimeout(16); } await touch('touchEnd'); await page.waitForTimeout(100); const y = await h.view(); assert(Math.abs(y.x - z.x + 40) < 3 && Math.abs(y.w - z.w) < 1, JSON.stringify([z, y])); assert(!await h.sheet()); assert.strictEqual(await page.evaluate(() => scrollY), 0); }
    await h.act('planfit');
    assert.deepStrictEqual(await h.plan(), start);
  });

  await t('nyílás húzása, gép: egérrel azonnal húzható, a rajz nem mozdul, a szerkesztő nem nyílik meg', DESKTOP, 'lakas1f', async (h, page) => {
    await h.put({ rooms: [box('Szoba', 'a', [4000, 3000, 4000, 3000], [{ wall: 3, left: 500, width: 900 }])] }); await h.tab('Lakás'); const p = await wallAt(page, 'aw3', 950), v = await h.view();
    await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move(p[0] - 3000, p[1], { steps: 6 }); assert.strictEqual(await page.locator('.plan-tip').count(), 1); await page.mouse.up(); await h.settle(); assert.strictEqual((await op(h)).left, 3100); assert(!await h.sheet()); assert.deepStrictEqual(await h.view(), v);
    await h.act('undo'); assert.strictEqual((await op(h)).left, 500); assert(await undoOff(page));
  });

  await t('hibás és hiányos nyílás, telefon: a listában jelölve látszik, onnan javítható; fal rövidítésekor szól és nem töröl; másik szoba falát nem zavarja', PHONE, 'lakas1f', async (h, page) => {
    await h.put({ rooms: [box('Szoba', 'a', [4000, 3000, 4000, 3000], [{ wall: 1, left: 3500, width: 900 }, { wall: 2, left: 100, width: 900 }, { wall: 2, type: 'ablak', left: 800, width: 900 }, { wall: null, type: null }, { wall: 3, left: 2900, width: 900, hinge: 'bal', swing: 'be' }]), box('WC', 'b', [900, 1500, 900, 1500], [])] }); await h.tab('Lakás'); await h.todo();
    const rows = await page.$$eval('.op-row.error', x => x.map(e => [e.querySelector('b').textContent, e.querySelector('.why').textContent, e.classList.contains('error')])); assert.deepStrictEqual(rows, [['Ajtó, Szoba', '40 cm-rel lelóg az 1. falról.', true], ['Ajtó, Szoba', '20 cm-rel belelóg egy ablakba.', true], ['Ablak, Szoba', '20 cm-rel belelóg egy ajtóba.', true]]);
    assert.strictEqual(await page.locator('.home-plan .op.bad').count(), 3); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []); await tidy(page, 'fül'); assert.strictEqual((await ops(h)).length, 5);
    await h.press(page.locator('.fit-list .op-row').first()); await h.settle(); await tidy(page, 'hibás'); await h.fill('Szélesség', '0,5'); assert.strictEqual((await op(h)).width, 500); assert.strictEqual(await page.locator('#sheet .issue').count(), 0); await h.act('close');
    // a hiányos kitölthető; a szobából nyitva oda is tér vissza
    await h.room(0); await h.act('roomtab', 1); assert.strictEqual(await page.locator('#sheet .op-row').count(), 5); assert((await page.locator('#sheet .op-row').nth(3).innerText()).includes('Hiányzik a fajtája, a fal, a helye és a szélessége.')); assert(!await page.locator('#sheet .op-row').nth(3).evaluate(e => e.classList.contains('error'))); await tidy(page, 'szoba'); await h.press(page.locator('#sheet .op-row').nth(3)); await h.settle(); await h.press(page.getByRole('button', { name: 'Átjáró' })); await h.settle(); await wallTo(h, page, 3); await h.fill('Bal saroktól', '0'); await h.fill('Szélesség', '1'); assert.strictEqual(await page.locator('#sheet .issue').count(), 0); await tidy(page, 'átjáró');
    await h.ready(); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Szoba');
    // rövidítés: a 3. fal ajtaja lelóg
    await h.act('roomtab', 0); await h.fill('Hossz', '3,70'); await page.waitForTimeout(50); assert.strictEqual(await page.locator('#toast').innerText(), 'Figyelem! Ajtó, 1. fal: 30 cm-rel lelóg az 1. falról. És még 1.'); const now = await ops(h); assert.deepStrictEqual([now.length, now[4].left, now[4].width], [5, 2900, 900]); await h.ready(); assert((await h.todos()).join().includes('10 cm-rel lelóg a 3. falról'));
    // a hibás is húzható: a legközelebbi jó helyre kerül
    const touch = await touches(page), p = await wallAt(page, 'aw3', 3300); await touch('touchStart', p); await page.waitForTimeout(480); await touch('touchMove', [p[0] - 30, p[1]]); await touch('touchEnd'); await h.settle(); assert.strictEqual((await op(h, 4)).left, 2800);
    // a kicsinek látszó szoba közepe a szobáé
    const f = await page.$$eval('.home-plan .floor', x => { const b = x[1].getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }); await page.touchscreen.tap(...f); await h.settle(); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'WC'); await h.act('roomtab', 1); await h.act('opadd'); await h.act('opnew'); assert.deepStrictEqual([(await op(h, 5)).wall, (await op(h, 5)).left], [null, null]); await tidy(page, 'fal nélkül');
  });

  await t('hibás nyílás diktálva, telefon: az előnézet is jelzi, a felvétel után javítható; a hihetetlen méret sorsát az ablak kiírja', PHONE, 'lakas1f', async (h, page) => {
    await h.tab('Lakás'); await h.act('dict'); await page.fill('#dict-text', 'Szoba 4x3, belmagasság 2,7. Ajtó az 1. falon a bal saroktól 50 centire 90 széles. Ablak az 1. falon a bal saroktól 1 méterre 120 széles. Ajtó a 2. falon a bal saroktól 2 méter 50 centire 90 széles.'); await h.settle();
    assert.strictEqual(await page.locator('.dict-op .room-bad.error').count(), 3); const s = await page.locator('.dict-sum span').innerText(); assert(s.includes('hihetetlen méret az elhangzott értékkel kerül a tervbe') && !s.includes('üresen'), s); await tidy(page, 'előnézet');
    await h.act('dictok'); assert.deepStrictEqual((await ops(h)).map(o => [o.left, o.width]), [[500, 900], [1000, 1200], [2500, 900]]); await h.todo(); assert.strictEqual(await page.locator('.op-row.error').count(), 3); await h.act('todogo', 1); await h.fill('Bal saroktól', '1,4'); assert.strictEqual(await page.locator('#sheet .issue').count(), 0); await h.act('close'); await h.todo(); assert.strictEqual(await page.locator('.op-row.error').count(), 1); await h.act('close');
    await h.act('dict'); const text = async x => { await page.fill('#dict-text', x); await h.settle(); return page.locator('.dict-sum span').innerText(); };
    assert((await text('Nappali öt öt szer négy')).endsWith('üresen kerül a tervbe, később pótolhatod.')); assert((await text('Nappali öt öt szer négy, belmagasság 27 méter')).includes('a hiányzó adat üresen, a hihetetlen méret az elhangzott értékkel'));
  });

  // ---- Diktálás ----
  const GOOD = 'Nappali, öt méter húsz szer négy tíz, belmagasság kettő hetven. Ajtó az első falon, a bal saroktól nyolcvan centire, kilencven széles.';
  const ASK = 'Nappali öt öt szer négy, belmagasság 27 méter. Ajtó a szemközti falon, 90 széles. Fürdő, belmagasság 2,60. Kivéve a beugrót.';
  const dictate = async (h, page, text) => { await h.tab('Lakás'); await h.act('dict'); if (text) { await page.fill('#dict-text', text); await h.settle(); } };
  const pick = async (h, page, text) => { await h.press(page.locator('.ask .chip').getByText(text, { exact: true })); await h.settle(); };
  const sum = page => page.locator('.dict-sum b').innerText(), key = page => page.evaluate(() => 'et.dict.' + location.hash.split('/')[2]);

  for (const [label, device] of SIZES) await t('diktálás, ' + label + ': a szövegből előnézet készül, a tervbe csak a „Rendben” után kerül, a meglévő szobák mellé, egy visszavonható lépésben', device, 'lakas1f', async (h, page) => {
    await h.put(HOME); const start = await h.plan(); await h.tab('Lakás'); assert.deepStrictEqual(await page.locator('.hm .btn.primary').allInnerTexts(), ['Diktálás']);
    await h.act('dict'); const help = await page.locator('.dict-in').innerText(); assert((await page.locator('#dict-text').getAttribute('placeholder')).includes('mikrofonjával diktálj') && /Például\s*„Nappali/.test(help)); assert(await page.locator('[data-act="dictok"]').isDisabled()); await tidy(page, 'üres');
    await page.locator('#dict-text').pressSequentially(GOOD.slice(0, 40)); assert(await page.locator('#dict-text').evaluate(e => e === document.activeElement && e.selectionStart === 40), 'írás közben a mező nem cserélődik ki');
    await page.fill('#dict-text', GOOD); await h.settle(); assert.strictEqual(await sum(page), '1 szoba');
    const card = await page.locator('.dict-room').innerText(); for (const x of ['Nappali', '21,32 m²', 'Hossz 5,20 m', 'Szélesség 4,10 m', 'Belmagasság 2,70 m', 'Ajtó', 'Fal 1. fal', 'Bal saroktól 0,80 m', 'Szélesség 0,90 m', 'Magasság nem hangzott el']) assert(card.replace(/\s+/g, ' ').includes(x), x + ' – ' + card);
    assert.strictEqual(await page.locator('.ask').count(), 0); assert.strictEqual(await page.locator('.fact.quiet').count(), 1); const l = await h.labels('.dict-room .room-plan'); assert.deepStrictEqual([l.dims.sort(), l.nos.length, l.bad], [['4,10', '5,20'], 4, []]); await tidy(page, 'hibátlan szöveg');
    assert.deepStrictEqual(await h.plan(), start, 'a „Rendben” előtt a terv nem változik');
    await h.act('dictok'); assert(!await h.sheet()); const p = await h.plan(); assert.deepStrictEqual(p.home.rooms.slice(0, 2), HOME.rooms); assert.strictEqual(p.home.rooms.length, 3);
    const r = p.home.rooms[2]; assert.deepStrictEqual([r.name, r.height, r.walls.map(w => w.len)], ['Nappali', 2700, [5200, 4100, 5200, 4100]]); assert.deepStrictEqual(r.openings.map(({ id, ...o }) => o), [{ type: 'ajto', wall: r.walls[0].id, left: 800, width: 900, height: null }]);
    await tidy(page, 'felvétel után'); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); assert(await page.locator('[data-act="undo"]').isDisabled());
    // a felvett szöveg nem kerül be újra magától, de visszahozható
    await h.act('dict'); assert.strictEqual(await page.inputValue('#dict-text'), ''); await h.act('dictback'); assert.strictEqual(await page.inputValue('#dict-text'), GOOD); assert.strictEqual(await sum(page), '1 szoba');
    await h.act('dictclear'); assert.strictEqual(await page.locator('.dict-room').count(), 0); await h.act('dictback'); assert.strictEqual(await page.inputValue('#dict-text'), GOOD);
  });

  for (const [label, device] of SIZES) await t('diktálás kérdésekkel, ' + label + ': a kérdéses adat kiemelve, egy koppintással javítható; a hiányzó méret beírható; a nem értett rész látszik', device, 'lakas1f', async (h, page) => {
    await dictate(h, page, ASK); assert.strictEqual(await sum(page), '2 szoba · 5 kérdés · 1 nem értett rész'); assert.strictEqual(await page.locator('.unknown mark').innerText(), 'Kivéve a beugrót'); await tidy(page, 'kérdések');
    await h.act('dictfind'); assert.strictEqual(await page.evaluate(() => { const t = document.activeElement; return t.value.slice(t.selectionStart, t.selectionEnd); }), 'Kivéve a beugrót');
    await pick(h, page, '5,05 m'); await pick(h, page, '2,70 m'); await pick(h, page, '3. fal'); assert.strictEqual(await sum(page), '2 szoba · 2 kérdés · 1 nem értett rész'); assert.strictEqual(await page.locator('.fact.fixed').count(), 3);
    // a már megválaszolt átírható, a felajánlottak helyett más is beírható
    await h.press(page.locator('.fact.fixed').first()); await h.settle(); await h.fill('Más méret', '5,15'); assert((await page.locator('.dict-room').first().innerText()).includes('20,60 m²'));
    // közvetlenül a mezőből a „Rendben”-re koppintva sem vész el; a nem értett méret jelölve marad
    const len = page.locator('.dict-room').nth(1).getByLabel('Hossz'), wid = page.locator('.dict-room').nth(1).getByLabel('Szélesség');
    await len.fill('kettő'); await len.blur(); await page.waitForTimeout(80); assert.strictEqual(await len.inputValue(), 'kettő'); assert.strictEqual(await page.locator('.ask .room-bad').count(), 1); await len.fill('240'); await len.blur(); await page.waitForTimeout(80);
    await wid.fill('1,8'); await wid.blur(); await page.waitForTimeout(80); assert((await page.locator('.dict-room').nth(1).innerText()).includes('Biztosan ennyi?')); await h.press(page.locator('.dict-room').nth(1).locator('.fact.fixed')); await h.settle(); await len.fill('2,4'); await h.act('dictok');
    assert.deepStrictEqual((await h.rooms()).map(r => [r.name, r.height, r.walls.map(w => w[0])]), [['Nappali', 2700, [5150, 4000, 5150, 4000]], ['Fürdő', 2600, [2400, 1800, 2400, 1800]]]);
    const o = (await h.plan()).home.rooms[0]; assert.deepStrictEqual([o.openings[0].wall, o.openings[0].left, o.openings[0].height], [o.walls[2].id, null, null]);
  });

  await t('diktálás, telefon: nyitott kérdéssel is felvehető, a hiányzó adat a szobaszerkesztőben is hiányzik; a halvány adat megnyitva kitölthető', PHONE, 'lakas1f', async (h, page) => {
    await dictate(h, page, 'Nappali öt öt szer négy. Ablak az 1. falon a bal saroktól nulla méterre 120 széles'); assert.strictEqual(await sum(page), '1 szoba · 1 kérdés'); assert.strictEqual(await page.locator('.fact.quiet').count(), 3);
    await h.press(page.locator('.fact.quiet').last()); await h.settle(); assert(await page.locator('.ask.quiet input').evaluate(e => e === document.activeElement)); await page.keyboard.type('0'); await page.keyboard.press('Enter'); await page.waitForTimeout(80); assert((await page.locator('.fact.fixed').innerText()).includes('0,00 m'));
    await h.act('dictok'); assert.deepStrictEqual((await h.rooms())[0], { name: 'Nappali', height: null, walls: [[null, 'jobb'], [4000, 'jobb'], [null, 'jobb'], [4000, 'jobb']] }); assert.strictEqual((await h.plan()).home.rooms[0].openings[0].sill, 0);
    await h.room(0); assert.strictEqual(await h.input('Hossz').inputValue(), ''); assert.strictEqual(await h.input('Belmagasság').inputValue(), ''); assert.strictEqual(await page.locator('.lenf.need').count(), 2);
  });

  await t('diktálás, telefon: a szöveg és a javítás bezárás, Vissza, fülváltás, újratöltés és értelmezési hiba után is megvan, tervenként külön', PHONE, 'lakas1f', async (h, page) => {
    const kept = async why => { assert.strictEqual(await page.inputValue('#dict-text'), ASK, why); assert.strictEqual(await page.locator('.fact.fixed').count(), 1, why); };
    await dictate(h, page, ASK); await pick(h, page, '5,05 m'); await kept('javítás');
    await h.press(page.getByRole('button', { name: 'Bezárás' })); await h.settle(); assert.strictEqual(await page.locator('[data-act="dict"]').innerText(), 'Diktálás folytatása'); await tidy(page, 'félbehagyva'); await h.act('dict'); await kept('bezárás');
    await page.keyboard.press('Escape'); await h.settle(); await h.act('dict'); await kept('Escape');
    await page.evaluate(() => { location.hash = location.hash.replace('lakas', 'adatok'); }); await h.settle(); await h.tab('Lakás'); await h.act('dict'); await kept('fülváltás');
    await page.reload(); await page.waitForSelector('.hm'); await h.act('dict'); await kept('újratöltés'); assert.deepStrictEqual(await h.rooms(), []);
    // az értelmező hibája: a szöveg marad, a folytatás is mentődik
    await page.evaluate(() => { window.was = ET.readSpeech; ET.readSpeech = () => { throw new Error('próba'); }; }); await page.locator('#dict-text').pressSequentially(' x'); assert.strictEqual(await page.inputValue('#dict-text'), ASK + ' x'); assert((await page.locator('.dict-out').innerText()).includes('A szöveg megmaradt')); assert(await page.locator('[data-act="dictok"]').isDisabled());
    await page.reload(); await page.waitForSelector('.hm'); await h.act('dict'); assert.strictEqual(await page.inputValue('#dict-text'), ASK + ' x'); assert.strictEqual(await page.locator('.fact.fixed').count(), 1);
    // ha a böngésző nem tud menteni, a nyitott programban akkor is megmarad
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('tele'); }; }); await page.fill('#dict-text', 'Konyha 4x3'); await h.settle(); await page.keyboard.press('Escape'); await h.settle(); await h.act('dict'); assert.strictEqual(await page.inputValue('#dict-text'), 'Konyha 4x3');
    // másik terv: üres; a terv törlésével a szövege is törlődik
    await page.reload(); await page.waitForSelector('.hm'); const k = await key(page), stored = () => page.evaluate(x => localStorage.getItem(x), k); assert(await stored());
    await h.list(); await h.press(page.locator('[data-tpl="haz3f"]')); await page.waitForSelector('.dev'); await dictate(h, page); assert.strictEqual(await page.inputValue('#dict-text'), ''); await page.keyboard.press('Escape'); await h.settle();
    await h.list(); await h.press(page.locator('[data-act="pmenu"]').last()); page.once('dialog', d => d.accept()); await h.press(page.locator('[data-act="pdel"]')); await h.settle(); assert.strictEqual(await stored(), null);
  });

  await t('diktálás, telefon: a szöveg folytatása megtartja a javításokat; ami érvényét veszti, azt kiírja', PHONE, 'lakas1f', async (h, page) => {
    await dictate(h, page, 'Nappali öt öt szer négy.'); await pick(h, page, '5,50 m'); await page.locator('#dict-text').press('End'); await page.locator('#dict-text').pressSequentially(' Konyha 4x3, belmagasság 2,60.');
    assert.strictEqual(await sum(page), '2 szoba'); assert((await page.locator('.fact.fixed').innerText()).includes('5,50 m')); assert.strictEqual(await page.locator('.dict-lost').count(), 0);
    await page.evaluate(() => document.getElementById('dict-text').setSelectionRange(8, 14)); await page.keyboard.type('hat'); await h.settle();
    assert((await page.locator('.dict-lost').innerText()).includes('Nappali, hossz: 5,50 m')); assert((await page.locator('.dict-room').first().innerText()).includes('24,00 m²')); await tidy(page, 'elveszett javítás');
    await h.act('dictlost'); assert.strictEqual(await page.locator('.dict-lost').count(), 0); await h.act('dictok'); assert.deepStrictEqual((await h.rooms()).map(r => r.walls[0][0]), [6000, 4000]);
  });

  await t('diktálás, telefon: L alakú szoba falanként, sarokkérdés; minden kérdés látszik; a programhoz írt jelek nem zavarják', PHONE, 'lakas1f', async (h, page) => {
    await dictate(h, page, 'Nappali falai: 5 méter, 3 méter, 2 méter, 1,5 méter, 3 méter, 4,5 méter'); assert.strictEqual(await sum(page), '1 szoba · 6 kérdés'); await tidy(page, 'L alak');
    for (const x of ['jobbra', 'jobbra', 'balra', 'jobbra', 'jobbra', 'jobbra']) { await h.press(page.locator('.ask .chip').getByText(x, { exact: true }).first()); await h.settle(); }
    assert((await page.locator('.dict-room').innerText()).includes('19,50 m²')); await h.act('dictok'); assert.deepStrictEqual((await h.rooms())[0].walls, LW);
    await h.act('dict'); for (const x of ['<b>Szoba</b> & "x" 5x4 <img src=x onerror=alert(1)>', 'Nappali 1. fal 5 m, 2. fal 3 m, 3. fal 5 m, 4. fal 3 m.', 'Nappali L alakú, 5x4. Ajtó', 'Ajtó', 'Nappali 0 m x 4', 'Nyílás. szoba nyílás nyílás 5x4 5x3', 'Nappali 1. fal öt öt jobbra 2. fal 3 jobbra']) {
      await page.fill('#dict-text', x); await h.settle(); assert.strictEqual(await page.locator('.dict-out img, .dict-out .room-bad[role]').count(), 0); await tidy(page, x);
      const want = await page.evaluate(v => ET.readSpeech(v).questions.length, x); assert.strictEqual(await page.locator('.ask, .fact.quiet, .unknown').count(), want, x);
    }
  });

  // ---- Szobák egymáshoz illesztése ----
  // A mintalakás ugyanaz, mint a tests/home.test.js-ben, ott van a kézi számítás; fit: minden ajtó össze van kötve
  const four = fit => { const D = (id, wall, left, width) => ({ id, type: 'ajto', wall, left, width, height: 2100, hinge: 'bal', swing: 'be' }), R = (id, name, walls, notch, openings) => ({ id, name, height: 2700, level: 0, walls: walls.map((len, i) => ({ id: id + (i + 1), len, turn: i === notch ? 'bal' : 'jobb' })), openings });
    const home = { rooms: [R('e', 'Előszoba', [4000, 1500, 4000, 1500], -1, [D('en', 'e3', 1100, 900), D('ef', 'e1', 1000, 750)]), R('n', 'Nappali', [3000, 2000, 1500, 3000, 4500, 5000], 1, [D('ne', 'n6', 2500, 900), D('nh', 'n1', 380, 900)]), R('f', 'Fürdő', [2400, 1800, 2400, 1800], -1, [D('fe', 'f1', 1150, 750)]), R('h', 'Háló', [4200, 3600, 4200, 3600], -1, [D('hn', 'h1', 1800, 900)])] };
    if (fit) { for (const [r, o] of [[1, 0], [0, 1], [3, 0]]) Object.assign(home.rooms[r].openings[o], { hinge: 'jobb', swing: 'ki' }); home.links = [['l1', 'en', 'ne', 120], ['l2', 'fe', 'ef', 100], ['l3', 'nh', 'hn', 250]].map(([id, a, b, thick]) => ({ id, type: 'ajto', a, b, thick })); }
    return home; };
  const HOUSE = [[500, 1900, 4000, 1500], [0, 3520, 5000, 4500], [1000, 0, 2400, 1800], [5250, 2400, 3600, 4200]]; // x, y, szélesség, magasság
  // A szobák befoglalója a rajzon mm-ben, a legnagyobb nagyítási hiba 15 mm
  const placed = async (page, want, why) => { await toPlan(page); const got = await page.$$eval('.home-plan .floor', l => { const k = new DOMMatrix(getComputedStyle(document.querySelector('.home-plan .geo')).transform).a, b = l.map(e => e.getBoundingClientRect()), x = Math.min(...b.map(q => q.left)), y = Math.min(...b.map(q => q.top)); return b.map(q => [(q.left - x) / k, (q.top - y) / k, q.width / k, q.height / k].map(Math.round)); }); assert(got.length === want.length && got.every((g, i) => g.every((v, j) => Math.abs(v - want[i][j]) < 15)), why + ': ' + JSON.stringify(got)); };
  const homeOf = async h => (await h.plan()).home, opening = async (h, page, room, id) => { await h.room(room); await h.act('roomtab', 1); await h.press(page.locator('#sheet .op-row[data-id="' + id + '"]')); await h.settle(); };
  const choose = async (h, page, label, v) => { await page.locator('#sheet').getByLabel(label).selectOption(v); await h.settle(); }, done = async h => { while (await h.sheet()) await h.ready(); };
  const OTHER = /^Bal saroktól, (Háló|Fürdő)$/; // a túloldali szoba felől mért távolság
  const back = async (h, page, start) => { while (!await page.locator('[data-act="undo"]').isDisabled()) await h.act('undo'); assert.deepStrictEqual(await homeOf(h), start); };

  for (const [label, device] of SIZES) await t('illesztés, ' + label + ': a két szobánál külön felvett ajtó összepárosítva a helyére teszi a szobákat; eltérő szélességnél kérdez; visszavonható', device, 'lakas1f', async (h, page) => {
    const start = four(); start.rooms[1].openings[0].width = 850; await h.put(start); await h.tab('Lakás'); assert.deepStrictEqual((await h.sum()).slice(1), ['4', '6 + 0']); assert((await h.todos()).join().includes('még nincsenek egymáshoz illesztve'));
    await opening(h, page, 0, 'en'); await choose(h, page, 'Túloldali szoba', 'n'); assert.deepStrictEqual(await homeOf(h), start, 'a szoba kiválasztása még nem köt'); await tidy(page, 'választás');
    assert.deepStrictEqual(await page.locator('[data-act="opjoin"]').allInnerTexts(), ['Ajtó, 6. fal · 0,85 széles', 'Ajtó, 1. fal · 0,90 széles']); await h.act('opjoin');
    let j = await page.locator('#sheet .sheet-body').innerText(); assert(j.includes('Bal saroktól, Nappali') && j.includes('A szélessége a két oldalon más') && j.includes('Merre nyílik?'), j); await tidy(page, 'eltérések');
    assert.strictEqual((await homeOf(h)).links[0].thick, null); assert.strictEqual(await page.locator('.join .lenf.need').count(), 1, 'a falvastagságot kérdezi'); assert.strictEqual(await page.locator('[data-act="opthick"]').count(), 0, 'nem talál ki értéket');
    await h.press(page.locator('[data-k="width"][data-side="here"]')); await h.settle(); await h.press(page.locator('[data-k="swing"][data-side="there"]')); await h.settle(); assert.strictEqual(await page.locator('[data-act="opdiff"][data-k="width"], [data-act="opdiff"][data-k="swing"]').count(), 0);
    await h.press(page.locator('[data-k="hinge"][data-side="here"]')); await h.settle();
    let H = await homeOf(h); assert.deepStrictEqual([H.rooms[1].openings[0].width, H.rooms[0].openings[0].swing, H.rooms[1].openings[0].swing, H.rooms[1].openings[0].hinge], [900, 'ki', 'be', 'jobb']);
    await h.fill('Falvastagság', '120'); assert((await page.locator('.join .room-bad').innerText()).includes('centiben')); await h.fill('Falvastagság', '12'); assert.strictEqual((await homeOf(h)).links[0].thick, 120); assert.strictEqual(await h.input('Falvastagság').inputValue(), '12'); await tidy(page, 'kész kötés');
    await done(h, page); assert((await h.todos()).join().includes('külön áll'));
    // a következőnél a legutóbbi vastagságot ajánlja
    await opening(h, page, 2, 'fe'); await choose(h, page, 'Túloldali szoba', 'e'); await h.act('opjoin'); assert.deepStrictEqual(await page.locator('[data-act="opthick"]').allInnerTexts(), ['12 cm']); assert.strictEqual((await homeOf(h)).links[1].thick, null); await h.act('opthick'); assert.strictEqual((await homeOf(h)).links[1].thick, 120);
    await h.input('Falvastagság').fill('10'); await page.keyboard.press('Tab'); await h.settle(); await done(h, page);
    // a háló felől még nincs felvéve: elég a fal és a távolság
    await opening(h, page, 3, 'hn'); await h.act('opdel'); await done(h, page); await opening(h, page, 1, 'nh'); await choose(h, page, 'Túloldali szoba', 'h'); assert.strictEqual(await page.locator('[data-act="opjoin"]').count(), 0); await h.act('opjoinwall', 0);
    assert.strictEqual(await page.locator('.join .lenf.need').count(), 2); assert.deepStrictEqual(await page.locator('[data-act="opthick"]').allInnerTexts(), ['10 cm', '12 cm']); await page.locator('#sheet').getByLabel(OTHER).last().fill('1,80'); await page.keyboard.press('Tab'); await h.settle(); await h.input('Falvastagság').fill('25 cm'); await page.keyboard.press('Tab'); await h.settle(); await tidy(page, 'új a túloldalon'); await done(h, page);
    // a fürdő ajtajának nyitása még kérdés
    { const l = await h.todo(); assert.deepStrictEqual(await l.locator('b').allInnerTexts(), ['Ajtó, Fürdő – Előszoba']); await h.press(l); await h.settle(); } while (await page.locator('[data-act="opdiff"]').count()) await h.act('opdiff'); await done(h, page);
    await placed(page, HOUSE, 'mintalakás'); assert.deepStrictEqual(await h.todos(), []); assert.deepStrictEqual((await h.sum()).slice(1), ['4', '3 + 0']); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []); await tidy(page, 'fül');
    await page.reload(); await page.waitForSelector('.home-plan'); await placed(page, HOUSE, 'újratöltés után'); assert.strictEqual(await page.locator('.home-plan .leaf').count(), 3, 'egy ajtónak egy lapja van');
  });

  await t('illesztés, telefon: a hurok eltérését és az átfedést kiírja, a jelzésről az ajtó nyílik; a rajz a korábbi kötést követi', PHONE, 'lakas1f', async (h, page) => {
    const R = (id, name, openings, len = 4000) => ({ id, name, height: 2700, level: 0, walls: [len, 3000, len, 3000].map((l, i) => ({ id: id + (i + 1), len: l, turn: 'jobb' })), openings: openings.map(([o, w, left]) => ({ id: o, type: 'atjaro', wall: id + w, left, width: 900, height: 2100 })) }), L = (id, a, b) => ({ id, type: 'ajto', a, b, thick: 100 });
    const ring = { rooms: [R('a', 'Konyha', [['ab', 2, 1000], ['ac', 3, 1000]]), R('b', 'Nappali', [['ba', 4, 1100], ['bd', 3, 1000]]), R('c', 'Fürdő', [['ca', 1, 2100], ['cd', 2, 1000]]), R('d', 'Háló', [['db', 1, 2100], ['dc', 4, 1220]])], links: [L('l1', 'ab', 'ba'), L('l2', 'ac', 'ca'), L('l3', 'bd', 'db'), L('l4', 'cd', 'dc')] };
    await h.put(ring); await h.tab('Lakás'); const at = [[0, 0, 4000, 3000], [4100, 0, 4000, 3000], [0, 3100, 4000, 3000], [4100, 3100, 4000, 3000]]; await placed(page, at, 'hurok');
    assert.strictEqual(await page.locator('.home-plan .slip').count(), 1); await h.todo(); let x = page.locator('.fit-list .op-row.error'); assert.strictEqual(await x.count(), 1); assert.strictEqual(await x.locator('b').innerText(), 'Átjáró, Fürdő – Háló'); assert((await x.innerText()).includes('a fal mentén 12 cm az eltérés')); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []); await tidy(page, 'hurok');
    await h.press(x); await h.settle(); assert((await h.title()).includes('Átjáró – Fürdő')); assert((await page.locator('.join').innerText()).includes('12 cm az eltérés')); await tidy(page, 'hurok az ajtónál');
    await page.locator('#sheet').getByLabel(OTHER).last().fill('1,1'); await page.keyboard.press('Tab'); await h.settle(); assert(!(await page.locator('.join').innerText()).includes('eltérés')); await done(h, page); await placed(page, at, 'javítva'); assert.deepStrictEqual(await h.todos(), []); await back(h, page, ring);
    // a fürdő 5 m hosszú: 90 cm-re belelóg a hálóba
    ring.rooms[2] = R('c', 'Fürdő', [['ca', 1, 2100]], 5000); ring.links.pop(); await h.put(ring); await page.waitForSelector('.clash'); await h.todo(); x = page.locator('.fit-list .op-row.error'); assert.strictEqual(await x.locator('b').innerText(), 'Fürdő – Háló'); assert((await x.innerText()).includes('egymásba lóg 90 cm-rel, 300 cm hosszan')); await tidy(page, 'átfedés');
    await h.press(x); await h.settle(); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Háló'); assert((await page.locator('.fit').innerText()).includes('egymásba lóg')); await tidy(page, 'átfedés a szobánál');
  });

  for (const [label, device] of SIZES.slice(0, 2)) await t('illesztés közös ajtó nélkül, ' + label + ': falhoz igazítás, eltolás, átírás, bontás, visszavonás', device, 'lakas1f', async (h, page) => {
    const start = { rooms: four().rooms.filter(r => r.id === 'e' || r.id === 'h').map(r => ({ ...r, openings: [] })) }; await h.put(start); await h.tab('Lakás'); await h.room(0); await h.act('alignnew'); await tidy(page, 'üres igazítás');
    // előszoba 2. (jobb) fala, a háló 1. fala, a bal végük egy vonalban: a szobából nézve ez a felső
    await h.act('ala', 1); await choose(h, page, 'Melyik szobához?', 'h'); await h.act('alb', 0); assert.deepStrictEqual(await homeOf(h), start, 'amíg hiányos, a tervbe nem kerül'); await h.press(page.locator('[data-key="room:al:end"][data-val="bal"]')); await h.settle();
    let [l] = (await homeOf(h)).links; assert.deepStrictEqual({ ...l, id: 0 }, { id: 0, type: 'fal', a: 'e2', b: 'h1', end: 'bal', shift: 0, thick: null }); assert.strictEqual(await page.locator('.home-plan .floor').count(), 2); await tidy(page, 'kész igazítás');
    const th = h.input('Falvastagság'); await th.fill('30'); await page.keyboard.press('Tab'); await h.settle(); await h.fill('Eltolás', '0,5'); [l] = (await homeOf(h)).links; assert.deepStrictEqual([l.shift, l.thick], [500, 300]); await h.press(page.locator('[data-key="room:al:dir"][data-val="bal"]')); await h.settle(); [l] = (await homeOf(h)).links; assert.strictEqual(l.shift, -500); await tidy(page, 'eltolva');
    await h.act('alignback'); assert((await page.locator('.fit').innerText()).includes('2. fal → Háló, 1. fal')); await tidy(page, 'szoba igazítással'); await done(h, page);
    await placed(page, [[0, 500, 4000, 1500], [4300, 0, 3600, 4200]], 'balra (felfelé) 50 cm'); assert.deepStrictEqual(await h.todos(), []);
    await h.room(1); await h.press(page.locator('.fit [data-link]')); await h.settle(); assert.strictEqual(await page.locator('#sheet').getByLabel('Eltolás').inputValue(), '0,50'); await h.act('alignoff'); await done(h, page); assert.deepStrictEqual((await homeOf(h)).links, []);
    await h.act('undo'); assert.strictEqual((await homeOf(h)).links.length, 1); await back(h, page, start);
  });

  await t('illesztés, telefon: bontás, törlés és másolás után nincs hibás kötés; a közös ajtó mérete és húzása mindkét oldalon változik', PHONE, 'lakas1f', async (h, page) => {
    const start = four(true); await h.put(start); await h.tab('Lakás'); await placed(page, HOUSE, 'kezdet'); const links = async () => ((await homeOf(h)).links || []).map(l => l.id).join(' ');
    // méret és nyitás: mindkét oldalon
    await opening(h, page, 0, 'en'); await h.fill('Szélesség', '0,8'); await h.press(page.locator('[data-key="room:op:swing"][data-val="ki"]')); await h.settle(); let H = await homeOf(h); assert.deepStrictEqual([H.rooms[1].openings[0].width, H.rooms[1].openings[0].left, H.rooms[1].openings[0].swing, H.rooms[1].openings[0].hinge], [800, 2500, 'be', 'jobb']);
    // ami a túloldalon nem fér el, azt nem engedi: a nappali felől 2,50-nél legfeljebb 2,50 széles lehet
    await h.fill('Bal saroktól, Előszoba', '0'); await h.fill('Szélesség', '2,6'); assert((await page.locator('#sheet .room-bad').first().innerText()).includes('A túloldalon (Nappali) így 10 cm-rel lelóg')); assert.strictEqual((await homeOf(h)).rooms[0].openings[0].width, 800); await h.fill('Szélesség', '0,8');
    await h.act('optwin'); assert((await h.title()).includes('Ajtó – Nappali')); await done(h, page); await back(h, page, start);
    // bontás: az ajtó mindkét szobában megmarad, a nappali a hálóval együtt külön áll
    await opening(h, page, 0, 'en'); await h.act('opunlink'); await done(h, page); assert.strictEqual(await links(), 'l2 l3'); H = await homeOf(h); assert.strictEqual(H.rooms.flatMap(r => r.openings).length, 6); assert.strictEqual((await h.sum())[2], '4 + 0'); await back(h, page, start);
    await opening(h, page, 0, 'en'); await h.act('opdel'); await done(h, page); assert.strictEqual(await links(), 'l2 l3'); assert.strictEqual((await homeOf(h)).rooms.flatMap(r => r.openings).length, 4); await back(h, page, start);
    await h.room(1); await h.wall(0); await h.act('walldel'); assert.strictEqual(await links(), 'l1 l2'); await h.act('roomcopy'); assert.strictEqual(await links(), 'l1 l2'); await h.act('roomdel'); assert.strictEqual(await links(), 'l1 l2'); await back(h, page, start);
    await h.room(0); await h.act('roomdel'); assert.strictEqual(await links(), 'l3'); await back(h, page, start);
    // húzás egérrel: az ajtó mozdul, a szobák a helyükön maradnak
    const a = await wallAt(page, 'e3', 1550); await page.evaluate(() => scrollTo(0, 0)); const k = (await wallAt(page, 'e3', 1650))[0] - (await wallAt(page, 'e3', 1550))[0], q = await wallAt(page, 'e3', 1550); await page.mouse.move(...q); await page.mouse.down(); await page.mouse.move(q[0] + k * 5, q[1], { steps: 6 }); await page.mouse.up(); await h.settle(); assert(a);
    H = await homeOf(h); const [x, y] = [H.rooms[0].openings[0].left, H.rooms[1].openings[0].left]; assert(Math.abs(x - 1600) <= 30, String(x)); assert.strictEqual(x + y, 3600); await placed(page, HOUSE, 'húzás után'); assert(!await h.sheet()); await back(h, page, start);
  });

  // ---- 3D nézet ----
  const HOUSE3 = () => { const h = four(true), W = (id, wall, left, width, height, sill) => ({ id, type: 'ablak', wall, left, width, height, sill }); h.rooms[2].openings.push(W('fa', 'f3', 900, 600, 600, 1500)); h.rooms[3].openings.push(W('ha', 'h3', 1200, 1500, 1500, 900)); return h; };
  const three = page => page.evaluate(() => { const v = Home3D.view(); return { ...Home3D.stat, ...(v && { yaw: v.yaw, pit: v.pit, zoom: v.zoom, pan: v.pan, only: v.only }) }; });
  const rest = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))));
  // Egy mm-ben megadott pont a 3D képen, és a kép színe ott (a feliratok nélkül)
  // A kép közepe arrébb: a két szoba közti fal csak akkor áttetsző, ha a nézett hely már túl van rajta
  const look3 = async (page, x, y) => { await page.evaluate(([x, y]) => Home3D.look({ ...Home3D.look(), pan: [x, y] }), [x, y]); await rest(page); };
  const spot3 = (page, list) => page.evaluate(l => { const b = document.querySelector('.h3-view canvas').getBoundingClientRect(); return l.map(p => { const q = Home3D.view().spot(...p); return [b.left + q[0], b.top + q[1]]; }); }, list);
  const colors = async (page, list) => {
    const at = await spot3(page, list); await page.evaluate(() => { document.querySelectorAll('.h3-names, .h3-lead, .h3-auto, .h3-fade, .h3-miss').forEach(e => { e.style.opacity = 0; }); }); const png = (await page.screenshot({ scale: 'css' })).toString('base64'); await page.evaluate(() => { document.querySelectorAll('.h3-names, .h3-lead, .h3-auto, .h3-fade, .h3-miss').forEach(e => { e.style.opacity = ''; }); });
    return page.evaluate(async ([src, pts]) => { const i = new Image(); i.src = 'data:image/png;base64,' + src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return pts.map(p => [...x.getImageData(Math.round(p[0]), Math.round(p[1]), 1, 1).data].slice(0, 3)); }, [png, at]);
  };
  const warm = c => c[0] - c[2] > 25, dark = c => c[0] < 120 && c[2] > c[0]; // padló; a fal teteje
  const tidy3 = async (page, where) => assert.deepStrictEqual(await page.evaluate(() => {
    const out = [], D = document.querySelector('.h3-dlg').getBoundingClientRect(), V = document.querySelector('.h3-view').getBoundingClientRect(); if (D.left < -.5 || D.right > innerWidth + .5 || D.bottom > innerHeight + .5) out.push('az ablak kilóg'); if (V.height < 200) out.push('kicsi a kép');
    document.querySelectorAll('.h3-dlg button').forEach(e => { const b = e.getBoundingClientRect(); if (b.width && (b.height < 43.9 || b.width < 43.9)) out.push('kicsi: ' + e.textContent); if (b.width && !e.closest('.h3-rooms, .h3-mains, .h3-miss') && (b.left < D.left || b.right > D.right || b.bottom > D.bottom + .5)) out.push('kilóg: ' + e.textContent); });
    const n = [...document.querySelectorAll('.h3-names > *')].filter(e => e.style.visibility !== 'hidden').map(e => ({ t: e.textContent, b: e.getBoundingClientRect() }));
    n.forEach((x, i) => { if (x.b.left < V.left || x.b.right > V.right || x.b.top < V.top || x.b.bottom > V.bottom) out.push('kilóg: ' + x.t); n.slice(i + 1).forEach(y => { if (x.b.left < y.b.right && y.b.left < x.b.right && x.b.top < y.b.bottom && y.b.top < x.b.bottom) out.push(x.t + ' × ' + y.t); }); }); return out;
  }), [], where);
  const names3 = page => page.$$eval('.h3-names .nm', l => l.filter(e => e.style.visibility !== 'hidden').map(e => e.textContent));
  const open3 = async (h, page) => { await h.press(page.locator('[data-act="home3d"]')); await rest(page); };

  for (const [label, device] of SIZES) await t('3D, ' + label + ': a lakás az alaprajz szerint látszik, a néző felőli fal nem takar, a szoba külön is nézhető, vissza az alaprajzra', device, 'lakas1f', async (h, page) => {
    await h.put(HOUSE3()); await h.tab('Lakás'); const was = await h.plan(); await open3(h, page); await tidy3(page, 'megnyitva'); assert.deepStrictEqual((await names3(page)).sort(), ['Előszoba', 'Fürdő', 'Háló', 'Nappali']); assert(await page.locator('.h3-miss').isHidden());
    // minden szoba padlója látszik a néző felőli fala mögött is; az eleje a fal tövétől fél méterre
    let c = await colors(page, [[1000, 7400, 0], [6000, 5900, 0], [4000, 5900, 0]]); c.forEach((x, i) => assert(warm(x), 'padló ' + i + ': ' + x));
    c = await colors(page, [[4100, 2900, 0]]); assert(!warm(c[0]), 'a hátsó szobák előtt a fal teljes: ' + c); await look3(page, 0, -3500); c = await colors(page, [[4100, 2900, 0], [3000, 1350, 0]]); c.forEach((x, i) => assert(warm(x), 'padló hátul ' + i + ': ' + x));
    // felülről: a falak teteje, köztük a padló, a nyitott ajtók helyén padló (az ajtó közepén), a lakáson kívül háttér
    await h.press(page.locator('[data-h3="top"]')); await rest(page); await tidy3(page, 'felülről'); assert.strictEqual((await three(page)).pit, Math.PI / 2);
    c = await colors(page, [[5125, 6000, 2700], [4500, 3460, 2700], [8910, 3000, 2700], [2000, -60, 2700], [-60, 5000, 2700]]); c.forEach((x, i) => assert(dark(x), 'fal teteje ' + i + ': ' + x));
    c = await colors(page, [[2500, 6000, 0], [7400, 5600, 0], [4000, 2700, 0], [2700, 700, 0]]); c.forEach((x, i) => assert(warm(x), 'padló felülről ' + i + ': ' + x)); assert(!warm((await colors(page, [[7000, 1000, 0]]))[0]));
    await h.press(page.locator('.h3-rooms .chip', { hasText: 'Háló' })); await rest(page); await tidy3(page, 'egy szoba'); assert.strictEqual((await three(page)).only, 'h'); assert.deepStrictEqual(await names3(page), ['Háló']); assert.strictEqual(await page.locator('.h3-rooms [aria-pressed="true"]').innerText(), 'Háló');
    assert(warm((await colors(page, [[6000, 4500, 0]]))[0])); await h.press(page.locator('.h3-rooms .chip', { hasText: 'Egész lakás' })); await rest(page); assert.strictEqual((await names3(page)).length, 4);
    await h.go('plan'); assert.strictEqual(await page.locator('.h3-dlg').count(), 0); assert(await page.locator('.home-plan').isVisible()); assert.deepStrictEqual(await h.plan(), was); assert(await page.locator('[data-act="undo"]').isDisabled());
    assert.strictEqual((await three(page)).live, 0, 'bezárva nem marad WebGL-környezet');
  });

  await t('3D, telefon: egy ujjal forog, két ujjal nagyít és tol; magától nem rajzol; többszöri megnyitás után sem marad környezet', PHONE, 'lakas1f', async (h, page) => {
    await h.put(HOUSE3()); await h.tab('Lakás'); await open3(h, page); const cdp = await page.context().newCDPSession(page), touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const a = await three(page); assert.deepStrictEqual([a.contexts, a.live, a.draws], [1, 1, 1]); await page.waitForTimeout(400); assert.strictEqual((await three(page)).draws, 1, 'magától rajzol');
    await touch('touchStart', [[200, 450]]); for (let i = 1; i <= 8; i++) await touch('touchMove', [[200 + i * 10, 450 - i * 5]]); await touch('touchEnd', []); await rest(page); const b = await three(page); assert(b.yaw < a.yaw - .5 && b.pit < a.pit - .2 && b.zoom === 1, JSON.stringify(b)); assert(b.draws > 1 && b.draws <= 11);
    await touch('touchStart', [[150, 450], [250, 450]]); for (let i = 1; i <= 8; i++) await touch('touchMove', [[150 - i * 8, 450], [250 + i * 8, 450]]); await rest(page); const c = await three(page); assert(Math.abs(c.zoom - 2.28) < .1 && c.yaw === b.yaw && c.pit === b.pit, JSON.stringify(c));
    const p = (await spot3(page, [[2500, 5000, 0]]))[0]; for (let i = 1; i <= 5; i++) await touch('touchMove', [[86 + i * 8, 450 + i * 6], [314 + i * 8, 450 + i * 6]]); await rest(page); const q = (await spot3(page, [[2500, 5000, 0]]))[0], d = await three(page);
    assert(Math.abs(q[0] - p[0] - 40) < 12 && Math.abs(q[1] - p[1] - 30) < 14, 'nem az ujjal együtt mozdul: ' + p + ' → ' + q); assert(Math.abs(d.zoom - c.zoom) < .01); await touch('touchEnd', []); await rest(page); await tidy3(page, 'nagyítva');
    const n = (await three(page)).draws; await page.waitForTimeout(400); assert.strictEqual((await three(page)).draws, n); await h.press(page.locator('[data-h3="home"]')); await rest(page); const e = await three(page); assert.deepStrictEqual([e.yaw, e.pit, e.zoom, e.pan], [a.yaw, a.pit, 1, [0, 0]]);
    await h.press(page.locator('[data-h3="in"]')); await rest(page); assert((await three(page)).zoom > 1.3); await h.press(page.locator('[data-h3="out"]')); await rest(page); assert.strictEqual((await three(page)).zoom, 1);
    for (let i = 0; i < 20; i++) { await h.go('plan'); await open3(h, page); } const f = await three(page); assert.deepStrictEqual([f.contexts, f.live], [21, 1]); assert(await page.locator('.h3-off').isHidden());
    await page.goBack(); await h.settle(); assert.strictEqual(await page.locator('.h3-dlg').count(), 0); assert.strictEqual((await three(page)).live, 0);
  });

  await t('3D, gép: egérrel forog, jobb gombbal tolható, görgővel az egér alatti pont felé nagyít, nyilakkal is megy; Escape bezárja', DESKTOP, 'lakas1f', async (h, page) => {
    await h.put(HOUSE3()); await h.tab('Lakás'); await open3(h, page); const a = await three(page), drag = async button => { await page.mouse.move(600, 400); await page.mouse.down({ button }); await page.mouse.move(680, 430, { steps: 4 }); await page.mouse.up({ button }); await rest(page); return three(page); };
    const b = await drag('left'); assert(b.yaw < a.yaw - .5 && b.pit > a.pit + .1); const [m] = await spot3(page, [[7000, 5000, 0]]); await page.mouse.move(...m); await page.mouse.wheel(0, -300); await rest(page); const c = await three(page), [n] = await spot3(page, [[7000, 5000, 0]]); assert(c.zoom > 1.6); assert(Math.hypot(n[0] - m[0], n[1] - m[1]) < 25, m + ' → ' + n);
    const d = await drag('right'); assert.strictEqual(d.yaw, c.yaw); assert.notDeepStrictEqual(d.pan, c.pan); await page.locator('.h3-view canvas').focus(); await page.keyboard.press('ArrowLeft'); await rest(page); assert.notStrictEqual((await three(page)).yaw, d.yaw); await page.keyboard.press('Escape'); await h.settle(); assert.strictEqual(await page.locator('.h3-dlg').count(), 0); assert.strictEqual((await three(page)).live, 0);
  });

  await t('3D, telefon: a hiányzó adatot kiírja és a képen is jelöli; rákoppintva ott nyílik, ahol pótolható', PHONE, 'lakas1f', async (h, page) => {
    const x = HOUSE3(); x.rooms[3].height = null; x.rooms[2].openings[1].sill = null; x.links[0].thick = null; await h.put(x); await h.tab('Lakás'); await open3(h, page); await tidy3(page, 'hiányzó adat');
    assert((await names3(page)).includes('Hálóbelmagasság ?')); assert.strictEqual(await page.locator('.h3-names .q').count(), 1); const amber = (await colors(page, [[8850, 5500, 2000], [8850, 3000, 1600], [8850, 5700, 1200]])).filter(c => c[0] - c[2] > 60); assert(amber.length, 'nincs megkülönböztetve az ideiglenes magasságú fal');
    const miss = page.locator('.h3-miss'); assert.strictEqual(await miss.locator('summary').innerText(), '3 hiányzó vagy hibás adat'); await h.press(miss.locator('summary')); await rest(page); await tidy3(page, 'lista'); assert.deepStrictEqual(await miss.locator('b').allInnerTexts(), ['Háló', 'Ajtó, Előszoba – Nappali', 'Fürdő, ablak a 3. falon']);
    // koppintásra a kép odaáll és megjelöli a helyét, a javítás innen egy gomb
    const rows = miss.locator('[data-issue]'), aim = page.locator('.h3-aim'), fix = async i => { await h.press(rows.nth(i)); await rest(page); assert(await aim.isVisible()); const a = await aim.boundingBox(), v = await page.locator('.h3-view canvas').boundingBox(); assert(Math.abs(a.x + 22 - v.x - v.width / 2) < 3 && Math.abs(a.y + 22 - v.y - v.height / 2) < 3, 'nem középen van'); await tidy3(page, 'odaállt'); await h.press(miss.locator('[data-fix]')); await h.settle(); };
    await fix(0); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Háló'); await h.fill('Belmagasság', '2,6'); await h.act('close'); await open3(h, page); await h.press(miss.locator('summary')); assert.strictEqual(await rows.count(), 2);
    await fix(1); assert((await h.title()).includes('Ablak – Fürdő')); await h.act('close'); await open3(h, page); await h.press(miss.locator('summary')); await fix(0); assert(await page.locator('#sheet').getByLabel('Falvastagság').isVisible());
  });

  await t('3D, telefon: WebGL nélkül érthető üzenet jön, és van visszaút', PHONE, null, async (h, page) => {
    await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k) { return /webgl/.test(k) ? null : g.apply(this, arguments); }; });
    await page.reload(); await page.click('[data-tpl="lakas1f"]'); await page.waitForSelector('.dev'); await h.put(HOUSE3()); await h.tab('Lakás'); await open3(h, page); assert((await page.locator('.h3-off').innerText()).includes('nem tud 3D-ben rajzolni')); assert(await page.locator('.h3-names').isHidden());
    await h.press(page.locator('.h3-rooms .chip').nth(1)); await h.press(page.getByRole('button', { name: 'Vissza az alaprajzra' })); assert.strictEqual(await page.locator('.h3-dlg').count(), 0); assert(await page.locator('.home-plan').isVisible());
  });

  await t('3D, telefon: ha a telefon elveszi a rajzfelületet, szól, magától és gombbal is helyreáll; a szekrény 3D rajza közben a régi', PHONE, 'lakas1f', async (h, page) => {
    const pics = () => page.$$eval('.dev .v3', l => l.map(c => c.toDataURL())), cab = await pics(), st = await page.evaluate(() => ({ ...View3D.stat, first: 0 })); assert(cab.length > 3);
    await page.evaluate(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k) { const x = g.apply(this, arguments); if (/webgl/.test(k)) window.lastGL = x.getExtension('WEBGL_lose_context'); return x; }; });
    // újratöltés nélkül: a lakás a fájlból nyíló tervben van
    const p = await h.plan(); p.home = HOUSE3(); await h.list(); page.once('dialog', d => d.accept()); await h.open(JSON.stringify({ kind: 'project', project: p })); await h.tab('Lakás'); await open3(h, page); const floor = async () => warm((await colors(page, [[6500, 4500, 0]]))[0]), off = page.locator('.h3-off'); assert(await floor());
    await page.evaluate(() => lastGL.loseContext()); await off.waitFor({ state: 'visible' }); assert((await off.innerText()).includes('leállította a 3D rajzot')); await page.evaluate(() => lastGL.restoreContext()); await off.waitFor({ state: 'hidden' }); await rest(page); assert(await floor());
    await page.evaluate(() => lastGL.loseContext()); await h.press(page.getByRole('button', { name: 'Újraindítás' })); await rest(page); assert(await off.isHidden()); assert(await floor()); assert.strictEqual((await three(page)).live, 1); await h.go('plan'); assert.strictEqual((await three(page)).live, 0);
    await h.tab('Szekrény'); assert.deepStrictEqual(await pics(), cab); assert.deepStrictEqual(await page.evaluate(() => ({ ...View3D.stat, first: 0 })), st);
  });

  await t('3D, telefon: sötét módra váltva a rajz színe is vált; nyomtatásba nem kerül', { ...PHONE, colorScheme: 'light' }, 'lakas1f', async (h, page) => {
    await h.put(HOUSE3()); await h.tab('Lakás'); await open3(h, page); const at = [[6500, 4500, 0]], [a] = await colors(page, at); await page.emulateMedia({ colorScheme: 'dark' }); await rest(page); const [b] = await colors(page, at); assert(warm(a) && a[0] - b[0] > 60, a + ' → ' + b); await tidy3(page, 'sötét');
    await page.emulateMedia({ media: 'print' }); assert(await page.locator('.h3-dlg').isHidden()); await page.emulateMedia({ media: 'screen' });
  });

  await t('3D, telefon: nyolcszobás lakásnál is gyors, és mindegyik szoba neve olvasható', PHONE, 'lakas1f', async (h, page) => {
    const N = 8, home = { rooms: Array.from({ length: N }, (_, i) => ({ id: 'r' + i, name: 'Szoba ' + (i + 1), height: 2700, level: 0, walls: [4000, 3000, 4000, 3000].map((len, k) => ({ id: 'r' + i + k, len, turn: 'jobb' })), openings: [1, 3].filter(k => k === 1 ? i % 4 < 3 && i < 7 : i % 4 > 0).map(k => ({ id: 'o' + i + k, type: 'ajto', wall: 'r' + i + k, left: 1000 + (k === 3 ? 100 : 0), width: 900, height: 2100, hinge: k === 1 ? 'bal' : 'jobb', swing: k === 1 ? 'be' : 'ki' })).concat({ id: 'w' + i, type: 'ablak', wall: 'r' + i + (i < 4 ? 0 : 2), left: 1000, width: 1500, height: 1500, sill: 900 }) })), links: [] };
    for (let i = 0; i < N; i++) { if (i % 4 < 3) home.links.push({ id: 'l' + i, type: 'ajto', a: 'o' + i + '1', b: 'o' + (i + 1) + '3', thick: 100 }); if (i < 4) home.links.push({ id: 'f' + i, type: 'fal', a: 'r' + i + '2', b: 'r' + (i + 4) + '0', end: 'bal', shift: 0, thick: 200 }); }
    await h.put(home); await h.tab('Lakás'); await open3(h, page); await h.press(page.locator('[data-h3="top"]')); await rest(page); await tidy3(page, 'nyolc szoba'); assert.strictEqual((await names3(page)).length, N);
    const ms = await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])), C = {}; 'wall cap floor slab temp frame leaf metal glass'.split(' ').forEach(k => { C[k] = [1, 1, 1]; }); const t = performance.now(); ET.home3dMesh(ET.home3d(p.home.rooms, p.home.links), C); return performance.now() - t; }); assert(ms < 400, ms + ' ms');
  });

  // ---- 3D: folyamatos mozgás húzás közben ---- a felületet közvetlenül hívja, kézmozdulat nélkül
  // Nyolc szoba rögzített hellyel, közös ajtókkal, ablakokkal, 80 szerelvénnyel, elosztóval és 48 csővel: szobánként egy a falban a mennyezet alatt, a többi az elosztótól az aljzatban és a födémben
  const BIG3 = () => {
    const D = (i, k) => ({ id: 'o' + i + k, type: 'ajto', wall: 'r' + i + k, left: k === 1 ? 1000 : 1100, width: 900, height: 2100, hinge: k === 1 ? 'bal' : 'jobb', swing: k === 1 ? 'be' : 'ki' }), home = { rooms: [], links: [], fittings: [], pipes: [] };
    for (let i = 0; i < 8; i++) {
      const x = i % 4, up = i < 4, r = 'r' + i; home.rooms.push({ id: r, name: 'Szoba ' + (i + 1), height: 2700, level: 0, at: { x: x * 4100, y: up ? 0 : 3200, rot: 0 }, walls: [4000, 3000, 4000, 3000].map((len, k) => ({ id: r + k, len, turn: 'jobb' })), openings: [...(x < 3 ? [D(i, 1)] : []), ...(x ? [D(i, 3)] : []), { id: 'w' + i, type: 'ablak', wall: r + (up ? 0 : 2), left: 1000, width: 1500, height: 1500, sill: 900 }] });
      if (x < 3) home.links.push({ id: 'l' + i, type: 'ajto', a: 'o' + i + '1', b: 'o' + (i + 1) + '3', thick: 100 });
      for (let k = 0; k < 9; k++) home.fittings.push({ id: 's' + i + k, kind: k % 3 === 2 ? 'kapcsolo' : 'dugalj', ...(k % 3 === 2 ? {} : { count: 1 + k % 3 }), room: r, name: '', circuit: null, on: 'fal', wall: r + (k % 2 ? 0 : 2), at: 300 + k * 400, height: k % 3 === 2 ? 1100 : 300 });
      home.fittings.push({ id: 's' + i + 9, kind: 'lampa', room: r, name: '', circuit: null, on: 'mennyezet', x: 2000, y: 1500 });
      const W = (n, at, height) => ({ id: 'q' + i + n, room: r, wall: r + 0, at, height }), S = (n, x, y) => ({ id: 'q' + i + n, room: r, x, y });
      home.pipes.push({ id: 'c' + i + 0, a: 's' + i + 1, b: 's' + i + 3, size: 20, runs: [{ on: 'fal', pts: [W(0, 700, 2500), W(1, 1500, 2500)] }] });
      for (let k = 1; k < 6; k++) home.pipes.push({ id: 'c' + i + k, a: 'el', b: 's' + i + [0, 3, 9, 4, 6, 7][k], ...(k % 2 ? { size: k > 2 ? 25 : 16 } : {}), runs: [{ on: k === 2 || k === 4 ? 'fodem' : 'aljzat', pts: [S(2 * k, 600 + k * 300, 700), S(2 * k + 1, 600 + k * 300, 1500 + k * 100)] }] });
    }
    home.fittings.push({ id: 'el', kind: 'eloszto', room: 'r0', name: '', circuit: null, on: 'fal', wall: 'r03', at: 300, height: 1500 });
    return home;
  };
  // A böngészőben: mit mozgatunk, és hol tart a k. képkockában
  const mover = page => page.evaluate(() => {
    const plan = () => JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])).home, slide = (g, r, id, d) => { g.rooms[r].openings.find(o => o.id === id).left += d; };
    window.moves = {
      'szerelvény': [{ kind: 'szerelveny', id: 's13' }, (g, d) => { const f = g.fittings.find(x => x.id === 's13'); f.at += d; f.height += d; }],
      'ajtó': [{ kind: 'nyilas', id: 'o01' }, (g, d) => { slide(g, 0, 'o01', d); slide(g, 1, 'o13', -d); }],
      'külső fal': [{ kind: 'fal', id: 'r00', room: 'r0' }, (g, d) => { ET.moveWall(g, 'r0', 'r00', d); }],
      'közös fal': [{ kind: 'fal', id: 'r01', room: 'r0' }, (g, d) => { ET.moveWall(g, 'r0', 'r01', d); }],
      'cső az aljzatban': [{ kind: 'cso', id: 'c11' }, (g, d) => { const c = g.pipes.find(x => x.id === 'c11'); c.runs[0].pts[1].x += d; c.runs[0].pts[1].y += d; }],
      'cső a falban': [{ kind: 'cso', id: 'c10' }, (g, d) => { g.pipes.find(x => x.id === 'c10').runs[0].pts.forEach(q => { q.height -= d; }); }]
    };
    window.moved = (name, d) => { const g = plan(); moves[name][1](g, d); return [g, moves[name][0]]; };
    window.tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r)));
    window.picture = () => { const v = document.querySelector('.h3-view canvas'), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const x = c.getContext('2d'); x.drawImage(v, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
    // Kirajzolás után, ugyanabban a képkockában, amíg a vászon tartalma megvan
    window.shot = () => new Promise(r => requestAnimationFrame(() => r(picture())));
    window.differ = (a, b) => { let n = 0, most = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d) { n++; most = Math.max(most, d); } } return [n, most]; };
  });
  const big3 = async (h, page) => { await h.put(BIG3()); await h.tab('Lakás'); await open3(h, page); await mover(page); };

  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('3D mozgatás, ' + label + ': húzás közben a kép ugyanaz, mint elengedés után; elvetve az eredeti; a terv nem változik', device, 'lakas1f', async (h, page) => {
    await big3(h, page); const was = await h.plan();
    for (const name of ['szerelvény', 'ajtó', 'külső fal', 'közös fal', 'cső az aljzatban', 'cső a falban']) {
      const r = await page.evaluate(async name => {
        // a kép kérése a kirajzolás elé kerül a sorban, ezért a shot már az új képet látja
        const look = async fn => { const ok = fn(), p = await shot(); return [ok, p]; }, zero = (await look(() => Home3D.move(...moved(name, 0))))[1]; Home3D.cancel(); await tick(); const cam = JSON.stringify(Home3D.view().camera), out = {};
        // a mozgó képen a csövek ott vannak, ahová a másolat teszi őket
        for (let i = 1; i < 6; i++) { const m = moved(name, i * 30); Home3D.move(...m); await tick(); if (JSON.stringify(Home3D.view().model.pipes) !== JSON.stringify(ET.home3dPipes(m[0]).parts)) return { stale: i }; } const [ok, live] = await look(() => Home3D.move(...moved(name, 200))); out.ok = ok; out.moving = Home3D.view().moving; out.cam = JSON.stringify(Home3D.view().camera) === cam;
        const [, back] = await look(() => Home3D.cancel()); out.back = differ(zero, back); out.still = Home3D.view().moving; out.moved = differ(zero, live)[0];
        Home3D.move(...moved(name, 200)); await tick(); const [done, full] = await look(() => Home3D.drop()); out.done = done; out.full = differ(live, full); out.after = [Home3D.view().moving, JSON.stringify(Home3D.view().camera) === cam, Home3D.drop()]; return out;
      }, name);
      assert(r.ok && r.moving && r.cam && !r.still && r.done, name + ' ' + JSON.stringify(r)); assert(r.moved > 20, name + ': nem mozdult'); assert.deepStrictEqual(r.back, [0, 0], name + ': elvetve nem az eredeti'); assert(r.full[1] <= 2, name + ': elengedve más a kép ' + r.full); assert.deepStrictEqual(r.after, [false, true, false], name);
      assert.deepStrictEqual(await h.plan(), was); await h.go('plan'); await open3(h, page);
    }
  });

  await t('3D mozgatás csövekkel, iPad: a dugaljhoz kötött cső vége húzás közben is vele megy, a méret felirata a csővel; a cső a helyén megfogható, kikapcsolva nem', IPAD, 'lakas1f', async (h, page) => {
    await big3(h, page); const look = (d, name) => page.evaluate(async ([d, name]) => {
      if (d) { Home3D.move(...moved(name || 'szerelvény', d)); await tick(); } const v = Home3D.view(), m = v.model, f = m.fittings.find(x => x.id === 's13'), l = m.pipes.filter(p => p.pipe === 'c11'), end = l[l.length - 1].to, g = m.pipes.filter(p => p.pipe === 'c10' && p.leg === 1)[0], at = v.spot((g.from.x + g.to.x) / 2, (g.from.y + g.to.y) / 2, (g.from.z + g.to.z) / 2), pick = hidden => { const r = ET.home3dPick(m, v.camera, at[0], at[1], { radius: 6, hidden }); return r && [r.kind, r.id, r.leg]; };
      return { moving: v.moving, fit: [f.x, f.y, f.z], end: [end.x, end.y, end.z], on: pick(v.hidden), off: pick({ fal: true, aljzat: true, fodem: true }), bore: (e => e.style.visibility === 'hidden' ? '' : e.style.transform)(document.querySelector('.h3-bore[data-id="c10"]')) };
    }, [d, name]);
    const was = await look(0), now = await look(200); assert.deepStrictEqual([was.moving, now.moving], [false, true]); assert.deepStrictEqual(was.end, was.fit); assert.deepStrictEqual(now.end, now.fit); assert.notDeepStrictEqual(now.end, was.end);
    for (const r of [was, now]) { assert.deepStrictEqual(r.on.slice(0, 2), ['cso', 'c10']); assert.notStrictEqual((r.off || [])[0], 'cso'); }
    const low = await look(900, 'cső a falban'); assert.deepStrictEqual(low.on.slice(0, 2), ['nyilas', 'w1'], 'az ablakon átmenő csőnél az ablak a találat'); const near1 = await look(200, 'cső a falban'), Y = t => +/, ?(-?[\d.]+)px/.exec(t)[1]; assert(was.bore && near1.bore && Y(near1.bore) > Y(was.bore), 'a méret nem ment lejjebb a csővel: ' + JSON.stringify([was.bore, near1.bore, low.bore])); // ahol a szoba neve van az útban, ott a méret elbújik
    await page.evaluate(async () => { Home3D.cancel(); await tick(); }); const back = await look(0); assert.deepStrictEqual(back, was);
    const b = page.locator('.hm-bar [data-act="hpshow"][data-v="fal"]'); await h.press(b); await rest(page); assert.strictEqual(await page.evaluate(() => Home3D.view().hidden.fal), true);
  });

  await t('3D mozgatás, iPad: 200 képkocka alatt nem készül új WebGL-tároló, a programidő kicsi, és megálláskor nem rajzol', IPAD, 'lakas1f', async (h, page) => {
    await big3(h, page); const cdp = await page.context().newCDPSession(page);
    const run = (name, frames) => page.evaluate(async ([name, frames]) => {
      const P = WebGLRenderingContext.prototype, make = P.createBuffer, ms = [], n = Home3D.stat.draws; let made = 0; P.createBuffer = function () { made++; return make.apply(this, arguments); };
      for (let i = 0; i < frames; i++) { const m = moved(name, 1 + i % 100 * 4); Home3D.move(...m); Home3D.move(...m); await tick(); ms.push(Home3D.stat.ms); } P.createBuffer = make; const draws = Home3D.stat.draws - n;
      await new Promise(r => setTimeout(r, 300)); const rest = Home3D.stat.draws - n - draws; Home3D.cancel(); await tick(); return { made, draws, rest, ms: ms.sort((a, b) => a - b)[frames >> 1] };
    }, [name, frames]);
    // A célérték 8, lassítva 16 ms; itt háromszoros a tartalék, mert a teszt terhelt gépen is fut
    for (const [slow, most] of [[1, 24], [4, 48]]) { await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow }); for (const name of ['szerelvény', 'ajtó', 'külső fal', 'közös fal', 'cső az aljzatban', 'cső a falban']) { const r = await run(name, slow > 1 ? 40 : 200); if (process.env.MERES) console.log('  ' + slow + '× ' + name + ': ' + r.ms.toFixed(2) + ' ms'); assert.deepStrictEqual([r.made, r.draws, r.rest], [0, slow > 1 ? 40 : 200, 0], name); assert(r.ms < most, slow + '× ' + name + ': ' + r.ms + ' ms'); } }
  });

  // Szilveszter, 2026-12-25: a 3D-n „nem lehet kinézni semmit, hogy most mi hova mettünk meddig”
  await t('3D áttekintés, telefon: az egész lakáson a csövek feliratai rejtve; egy fő csőre koppintva az egész útja kiemelve, a többi halvány; mégegyszer koppintva vége', PHONE, 'lakas1f', async (h, page) => {
    const p = await h.plan(), q = await page.evaluate(p => { p.home = ET.HOUSES[0].full(); return ET.autoHome(p, { rooms: null, wires: true, under: true, door: 300, star: true, join: true, via: 'aljzat', light: 'fodem', way: 'derek' }, ET.mergeSettings(null)).plan; }, p);
    await h.list(); page.once('dialog', d => d.accept()); await h.open(JSON.stringify({ kind: 'project', project: q })); await h.tab('Lakás'); await open3(h, page); await rest(page);
    const shown = () => page.$$eval('.h3-bore, .h3-kor', l => l.filter(e => e.style.visibility !== 'hidden').length), chips = page.locator('.h3-mains .chip'); assert.strictEqual(await shown(), 0); assert(await chips.count() >= 2);
    // minden, az elosztóból induló cső más színű, a gombja ugyanolyan; a kiemelt cső szavakkal is ott van
    const inks = await chips.evaluateAll(l => l.map(e => getComputedStyle(e).getPropertyValue('--hc'))); assert(inks.every(Boolean)); assert.strictEqual(new Set(inks).size, inks.length); assert.strictEqual(await page.locator('.h3-board').innerText(), 'Elosztó'); assert.strictEqual(((await page.locator('.h3-dots').getAttribute('d')) || '').split('M').length - 1, q.home.fittings.filter(f => f.kind === 'doboz').length, 'minden kötődoboz karikát kap'); assert(await page.locator('.h3-say').isHidden());
    await h.press(chips.first()); await rest(page); assert.strictEqual(await chips.first().getAttribute('aria-pressed'), 'true'); assert(await shown() > 0); assert.match(await page.locator('.h3-say').innerText(), /^Elosztószekrény.* → .+\(.+\)\n\d\d-[a-zö]+ cső · \d+ vezeték · \d+,\d m/); await tidy3(page, 'kiemelve'); await h.press(chips.first()); await rest(page); assert.strictEqual(await shown(), 0);
    await h.press(page.locator('.h3-rooms .chip').nth(1)); await rest(page); assert(await page.locator('.h3-mains').isHidden()); assert(await shown() > 0, 'egy szobánál látszanak');
  });

  await t('3D mozgatás, telefon: ha közben elveszik a rajzfelület, az eredeti kép áll vissza, és az elengedés nem számít', PHONE, 'lakas1f', async (h, page) => {
    await page.evaluate(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k) { const x = g.apply(this, arguments); if (/webgl/.test(k)) window.lastGL = x.getExtension('WEBGL_lose_context'); return x; }; }); const p = await h.plan(); p.home = BIG3(); await h.list(); page.once('dialog', d => d.accept()); await h.open(JSON.stringify({ kind: 'project', project: p }));
    await h.tab('Lakás'); await open3(h, page); await mover(page); const spot = () => page.evaluate(() => { const v = Home3D.view(), f = v.model.fittings.find(x => x.id === 's13'); return [v.moving, f.x, f.z]; }), was = await spot(), off = page.locator('.h3-off');
    assert.strictEqual(await page.evaluate(async () => { const ok = Home3D.move(...moved('szerelvény', 300)); await tick(); return ok && Home3D.view().moving; }), true); assert.notDeepStrictEqual(await spot(), was);
    await page.evaluate(() => lastGL.loseContext()); await off.waitFor({ state: 'visible' }); assert.strictEqual(await page.evaluate(() => Home3D.move(...moved('szerelvény', 310))), false); await page.evaluate(() => lastGL.restoreContext()); await off.waitFor({ state: 'hidden' }); await rest(page);
    assert.deepStrictEqual(await page.evaluate(() => [Home3D.move(...moved('szerelvény', 320)), Home3D.drop()]), [false, false]); await rest(page); assert.deepStrictEqual(await spot(), was);
    assert.strictEqual(await page.evaluate(async () => { const ok = Home3D.move(...moved('szerelvény', 330)); await tick(); Home3D.cancel(); await tick(); return ok; }), true); assert.deepStrictEqual(await spot(), was);
    await h.press(page.locator('.h3-rooms .chip').nth(2)); await rest(page); assert.strictEqual(await page.evaluate(() => Home3D.move(...moved('szerelvény', 40))), true); await h.go('plan'); assert.deepStrictEqual(await page.evaluate(() => [Home3D.move({}, {}), Home3D.drop()]), [false, false]);
  });

  // Szobánként más kör (a világítás az 1.), a 2. szoba dugaljai a 4.-en; a c10 és a c11 csak a 4. köré
  const tinted3 = async (h, page) => {
    await h.put(BIG3()); await page.evaluate(() => {
      const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)), ids = ET.circuits(p).map(c => c.dev.id);
      p.home.fittings.forEach(f => { if (ET.takesCircuit(f) && f.id !== 's77') ET.assignCircuit(p, [f.id], f.kind === 'lampa' || f.kind === 'kapcsolo' ? ids[0] : f.room === 'r1' ? ids[3] : ids[4 + +f.room[1] % 3]); }); localStorage.setItem(k, JSON.stringify(p));
    });
    await page.reload(); await page.waitForSelector('.tabbar'); await h.tab('Lakás'); await open3(h, page); await mover(page);
    await page.evaluate(() => {
      const css = k => { const c = getComputedStyle(document.querySelector('.hm')).getPropertyValue(k).trim(); return [1, 3, 5].map(i => parseInt(c.substr(i, 2), 16)); };
      // a c10 cső fali, vízszintes részének mekkora hányada a 4. kör színe a képen; a szerelvény száma és halványsága, a cső felirata
      window.tint = p => {
        const v = Home3D.view(), W = document.querySelector('.h3-view canvas'), k = W.width / v.camera.w, g = v.model.pipes.find(x => x.pipe === 'c10' && x.leg === 1), no = [...document.querySelectorAll('.h3-kor')], e = no.find(x => x.dataset.ft === 's13'); let n = 0; if (e) window.want = css(e.firstChild.style.getPropertyValue('--hc').slice(4, -1));
        for (let i = 0; i < 40; i++) { const t = .1 + .8 * i / 39, q = v.spot(...['x', 'y', 'z'].map(a => g.from[a] + (g.to[a] - g.from[a]) * t)), at = (Math.round(q[1] * k) * W.width + Math.round(q[0] * k)) * 4; if (want.every((c, j) => Math.abs(c - p[at + j]) < 12)) n++; }
        if (!e) return { share: n / 40, marks: no.length, bore: document.querySelectorAll('.h3-bore[data-id="c10"]').length }; const f = v.model.fittings.find(x => x.id === 's13'), at = v.spot(f.x, f.y, f.z), b = e.getBoundingClientRect(), B = W.getBoundingClientRect(); return { share: n / 40, no: e.textContent, marks: no.length, near: e.style.visibility === 'hidden' || Math.hypot(b.left + b.width / 2 - B.left - at[0], b.top + b.height / 2 - B.top - at[1]) < 60, bore: document.querySelector('.h3-bore[data-id="c10"]').textContent };
      };
    });
  };
  const light3 = async (h, page, i) => { await h.press(page.locator('.hc-pill')); await h.settle(); await h.press(page.locator('#sheet .hc-main').nth(i)); await h.settle(); if (await h.sheet()) await h.act('close'); await rest(page); };

  await t('3D mozgatás, körök, iPad: a színek és a kiemelés húzás közben is megmaradnak, elengedve és elvetve is pontosak; nem készül új tároló', IPAD, 'lakas1f', async (h, page) => {
    await tinted3(h, page); const was = await h.plan(), pics = {};
    for (const state of ['körszínek', 'a 4. kör kiemelve', 'az 1. kör kiemelve']) {
      if (state !== 'körszínek') { if (await page.locator('.hc-pill.on').count()) await h.press(page.locator('.hc-pill.on')); await rest(page); await light3(h, page, state[2] === '4' ? 3 : 0); assert.strictEqual(await page.locator('.hc-pill.on').count(), 1); }
      const own = !state.startsWith('az'); pics[state] = await page.evaluate(async () => { Home3D.move(...moved('szerelvény', 0)); const p = await shot(); Home3D.cancel(); let n = 0; for (let i = 0; i < p.length; i += 4) n = (n * 31 + p[i] * 65536 + p[i + 1] * 256 + p[i + 2]) % 1e9; return n; });
      for (const name of ['szerelvény', 'ajtó', 'külső fal', 'közös fal', 'cső az aljzatban', 'cső a falban']) {
        const r = await page.evaluate(async name => {
          const look = fn => { fn(); return shot(); }, P = WebGLRenderingContext.prototype, make = P.createBuffer, out = {}; let made = 0; P.createBuffer = function () { made++; return make.apply(this, arguments); };
          const zero = await look(() => Home3D.move(...moved(name, 0))); await tick(); out.zero = tint(zero); Home3D.cancel(); await tick(); const cam = JSON.stringify(Home3D.view().camera);
          for (let i = 1; i < 5; i++) { Home3D.move(...moved(name, i * 30)); await tick(); } const live = await look(() => Home3D.move(...moved(name, 200))); await tick(); out.live = tint(live); out.moving = Home3D.view().moving; out.moved = differ(zero, live)[0];
          const back = await look(() => Home3D.cancel()); await tick(); out.back = [differ(zero, back), tint(back)]; Home3D.move(...moved(name, 200)); await tick(); out.made = made; const full = await look(() => Home3D.drop()); await tick(); out.full = differ(live, full); out.after = tint(full); out.cam = JSON.stringify(Home3D.view().camera) === cam; P.createBuffer = make; return out;
        }, name), where = state + ', ' + name + ' ' + JSON.stringify(r);
        assert(r.moving && r.cam && r.moved > 20, where); assert.strictEqual(r.made, 0, where); assert.deepStrictEqual(r.back, [[0, 0], r.zero], where); assert(r.full[1] <= 2, where); assert.deepStrictEqual(r.after, r.live, where);
        for (const x of [r.zero, r.live]) { if (!own) { assert.deepStrictEqual([x.share, x.no, x.bore], [0, undefined, 0], where); assert(x.marks > 5, where); } else { assert(x.share > .6, where); assert.strictEqual(x.no, '4', where); assert(x.near, where); assert(x.bore.endsWith('4'), where); } }
        assert.deepStrictEqual(await h.plan(), was); await h.go('plan'); await open3(h, page);
      }
    }
    // ha mozgatás közben szűnik meg a kiemelés, a mozdulat és a kamera marad
    const at = () => page.evaluate(() => { const v = Home3D.view(), f = v.model.fittings.find(x => x.id === 's13'); return [v.moving, JSON.stringify(v.camera), f.x, f.z]; });
    assert.strictEqual(await page.evaluate(async () => { const ok = Home3D.move(...moved('szerelvény', 200)); await tick(); return ok; }), true); const mid = await at(); assert(mid[0]); await h.press(page.locator('.hc-pill.on')); await rest(page); assert.strictEqual(await page.locator('.hc-pill.on').count(), 0); assert.deepStrictEqual(await at(), mid);
    const end = await page.evaluate(async () => { const live = await (Home3D.move(...moved('szerelvény', 200)), shot()), a = tint(live), ok = Home3D.drop(), full = await shot(); return { a, ok, d: differ(live, full) }; }); assert(end.ok && end.d[1] <= 2 && end.a.share > .6 && end.a.no === '4', JSON.stringify(end));
    assert.strictEqual(new Set(Object.values(pics)).size, 3, 'a kiemelés nem látszik a képen');
  });

  await t('3D mérés, iPad: a ?meres címmel megnyitva a kép kiírja a képkockaszámot és a programidőt, magától nem rajzol; nélküle nincs kiírás', IPAD, 'lakas1f', async (h, page) => {
    await big3(h, page); assert.strictEqual(await page.locator('.h3-meres').count(), 0);
    await page.goto(await page.evaluate(() => location.href.replace(/#.*/, '') + '?meres' + location.hash)); await page.waitForSelector('.tabbar'); await h.tab('Lakás'); if (!await page.locator('.h3-dlg').count()) await open3(h, page); await rest(page); await mover(page); const box = page.locator('.h3-meres'); assert((await box.innerText()).startsWith('Mérés'));
    await page.evaluate(async () => { for (let i = 0; i < 30; i++) { Home3D.move(...moved('ajtó', i * 5)); await tick(); } }); await page.waitForTimeout(400); const text = await box.innerText(); assert(/^\d+ kép\/mp · program \d+,\d ms, legtöbb \d+,\d ms · \d+ kép$/.test(text), text); await tidy3(page, 'méréssel');
    const [V, b] = await page.$$eval('.h3-view, .h3-meres', l => l.map(e => e.getBoundingClientRect().toJSON())); assert(b.left >= V.left && b.right <= V.right && b.top >= V.top && b.bottom <= V.bottom); const n = (await three(page)).draws; await page.waitForTimeout(500); assert.strictEqual((await three(page)).draws, n); assert.strictEqual(await box.innerText(), text);
  });

  // ---- Az új elrendezés: nézetváltó, alaprajz, teendők, alulról nyíló lapok ----
  const FLAT4 = () => { const h = HOUSE3(); h.rooms[2].height = null; return h; }; // a mintalakás, a fürdő belmagassága hiányzik
  const SMALL = { viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true }, SIDE = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true };
  const ALL = [...SIZES, ['kis telefon', SMALL], ['fektetett telefon', SIDE]];
  const rectOf = (page, sel) => page.$eval(sel, e => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; });

  for (const [label, device] of ALL) await t('nézetváltó, ' + label + ': Alaprajz, 3D és Szobák között mindenhonnan egy koppintás; a tervet nem változtatja', device, 'lakas1f', async (h, page) => {
    await h.put(FLAT4()); await h.tab('Lakás'); const was = await h.plan(), seen = { plan: '.home-plan', '3d': '.h3-view canvas', rooms: '.hm-sum' };
    assert.deepStrictEqual(await page.locator('.hm-bar .seg button').allInnerTexts(), ['Alaprajz', '3D', 'Szobák']);
    for (const v of ['plan', '3d', 'rooms', '3d', 'plan', 'rooms', 'plan']) {
      await h.go(v); for (const k in seen) assert.strictEqual(await page.locator(seen[k]).count(), k === v ? 1 : 0, v + ': ' + k);
      assert.strictEqual(await page.locator('.hm-bar [aria-pressed="true"]').getAttribute('data-v'), v); assert.strictEqual(await page.locator('.h3-dlg').count(), v === '3d' ? 1 : 0); await tidy(page, v);
      if (v === '3d') { const V = await rectOf(page, '.h3-view'), b = await rectOf(page, '.hm-bar .seg'); assert(V.h >= 200 && (V.t >= b.b || V.r <= b.l), 'a váltó nincs takarva: ' + JSON.stringify([V, b])); }
    }
    assert.deepStrictEqual(await h.plan(), was); await h.go('3d'); await h.tab('Szekrény'); assert.strictEqual(await page.locator('.h3-dlg').count(), 0, 'másik fülön nem marad ott a 3D');
  });

  for (const [label, device] of ALL) await t('alaprajz, ' + label + ': kitölti a helyet, a falak a megadott vastagsággal tömörek, a méretek a szobákon kívül, a neveket ajtó nem takarja', device, 'lakas1f', async (h, page) => {
    await h.put(FLAT4()); await h.tab('Lakás'); const S = await rectOf(page, '.hm-stage'), P = await rectOf(page, '.home-plan'), side = label === 'fektetett telefon', B = await rectOf(page, '.hm-bar'), A = await rectOf(page, '.hm-acts');
    assert(Math.abs(P.w - S.w) < 1 && Math.abs(P.h - S.h) < 1, 'a rajz akkora, mint a helye'); if (!side) assert(S.t - B.b < 2 && A.t - S.b < 60, JSON.stringify([B, S, A])); assert(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), 'nem kell görgetni');
    const x = await page.evaluate(() => {
      const R = e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }, all = s => [...document.querySelectorAll('.home-plan ' + s)];
      const rooms = all('.floor').map(R), names = all('.labels .n1, .labels .n2'), dims = all('.labels .dim'), out = [];
      dims.forEach(d => { if (!d.querySelector('path') || !d.querySelector('.d')) out.push('nincs méretvonala'); const b = R(d.querySelector('.d')); all('.floor').forEach(f => { const m = f.getScreenCTM().inverse(); [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]], [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]].forEach(q => { if (f.isPointInFill(new DOMPoint(...q).matrixTransform(m))) out.push('szobában: ' + d.textContent); }); }); });
      all('.arc, .leaf').forEach(e => { const m = e.getScreenCTM(), n = e.getTotalLength(); for (let i = 0; i <= 24; i++) { const p = e.getPointAtLength(n * i / 24).matrixTransform(m); names.forEach(t => { const b = R(t); if (p.x > b[0] && p.x < b[2] && p.y > b[1] && p.y < b[3]) out.push('ajtó takarja: ' + t.textContent); }); } });
      const F = [Math.min(...rooms.map(r => r[0])), Math.min(...rooms.map(r => r[1])), Math.max(...rooms.map(r => r[2])), Math.max(...rooms.map(r => r[3]))];
      return { out: [...new Set(out)], names: all('.labels .n1').map(e => e.textContent), dims: dims.length, F };
    });
    assert.deepStrictEqual(x.out, []); assert.deepStrictEqual(x.names.sort(), ['Előszoba', 'Fürdő', 'Háló', 'Nappali']); assert(x.dims >= 6); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []);
    const top = Math.max(S.t, 0), low = side ? S.b : (await rectOf(page, '.hm-over')).t; assert(Math.max((x.F[2] - x.F[0]) / S.w, (x.F[3] - x.F[1]) / (low - top)) > .6, 'a lakás kicsi a helyéhez képest: ' + x.F);
    // falvastagság: a sötét képpontok a falra merőlegesen
    const png = (await page.screenshot()).toString('base64'), dark = await page.evaluate(async src => {
      const i = new Image(); i.src = 'data:image/png;base64,' + src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const q = i.width / innerWidth;
      const f = [...document.querySelectorAll('.home-plan .floor')].map(e => e.getBoundingClientRect()), k = new DOMMatrix(getComputedStyle(document.querySelector('.home-plan .geo')).transform).a;
      const count = (x0, y0, dx, dy, n) => { let d = 0, m = 0; for (let j = 0; j < n * q; j++) { const p = g.getImageData(Math.round(x0 * q + dx * j), Math.round(y0 * q + dy * j), 1, 1).data, v = 1 - Math.min(1, (p[0] + p[1] + p[2]) / 700); d += v; m = Math.max(m, v); } return d / m / q / k; }; // m: a fal színe nem fekete, ez a teljes sötétje
      const [e, n, , h] = f; return { k, common: count(n.right - 6, h.top + 2800 * k, 1, 0, h.left - n.right + 12), thin: count(e.left + 3300 * k, e.bottom - 6, 0, 1, n.top - e.bottom + 12) };
    }, png);
    assert(Math.abs(dark.common - 250) < 40 + 1 / dark.k && Math.abs(dark.thin - 120) < 40 + 1 / dark.k && dark.common > dark.thin * 1.4, 'falvastagság: ' + JSON.stringify(dark));
    // hosszú magyarázat nincs a rajz mellett, a súgó kérésre nyílik
    assert.strictEqual(await page.locator('.hm .note').count(), 0); await h.act('help'); assert((await page.locator('#sheet').innerText()).includes('Két ujj')); await tidy(page, 'súgó'); await h.act('close');
  });

  for (const [label, device] of ALL) await t('teendők, ' + label + ': a jelzés a hiányzó adatok listáját nyitja, onnan a javítás helye; ha nincs hiány, nincs jelzés', device, 'lakas1f', async (h, page) => {
    await h.put(FLAT4()); await h.tab('Lakás'); assert.strictEqual((await page.locator('.hm-todo').innerText()).trim(), '1 hiányzó adat'); const l = await h.todo(); assert.strictEqual(await l.count(), 1); assert(/Fürdő\s+Hiányzik a belmagasság/.test(await l.innerText())); await tidy(page, 'teendők');
    await h.press(l); await h.settle(); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Fürdő'); await h.fill('Belmagasság', '2,6'); await h.act('close'); assert.strictEqual(await page.locator('.hm-todo').count(), 0); await h.act('undo'); assert.strictEqual(await page.locator('.hm-todo').count(), 1);
  });

  for (const [label, device] of ALL) await t('szoba lapja, ' + label + ': a rajz látszik mellette, a kiválasztott szoba a szabad részben, a falak számozva; fülek, sorban írható méret, három pont', device, 'lakas1f', async (h, page) => {
    await h.put(FLAT4()); await h.tab('Lakás');
    const free = async why => { // a kiválasztott szoba teljes egészében a lap és a váltó között van
      const f = await rectOf(page, '.home-plan .floor.sel'), d = await rectOf(page, '#sheet'), s = await rectOf(page, '.hm-stage'); assert(f.t >= s.t - 1 && f.l >= -1 && (f.b <= d.t + 1 || f.r <= d.l + 1) && f.r <= s.r + 1 && f.b <= s.b + 1, why + ': ' + JSON.stringify([f, d, s]));
    };
    const v = await page.$$eval('.home-plan .floor', l => { const b = l[1].getBoundingClientRect(); return [b.left + b.width * .3, b.top + b.height * .3]; }); await (device.hasTouch ? page.touchscreen.tap(...v) : page.mouse.click(...v)); await h.settle();
    assert.strictEqual(await h.title(), ' – 19,50 m²'); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Nappali'); await free('nappali'); assert.deepStrictEqual((await h.labels('.home-plan')).nos.sort(), ['1', '2', '3', '4', '5', '6']); await tidy(page, 'falak');
    assert.deepStrictEqual(await page.$$eval('#sheet .wall .hv input', l => l.map(e => e.value)), ['3,00', '2,00', '1,50', '3,00', '4,50', '5,00']); assert.strictEqual(await page.locator('#sheet .wall-turn').count(), 0, 'soronként egy adat');
    assert.deepStrictEqual((await page.locator('#sheet [role="tab"]').allInnerTexts()).map(x => x.trim()), ['Falak', 'Ajtók, ablakok · 2']); await h.act('roomtab', 1); assert.strictEqual(await page.locator('#sheet .op-row').count(), 2); await free('ajtók'); await tidy(page, 'ajtók'); await h.act('roomtab', 0);
    // sorban írható érték; a falhoz tartozó ritkább műveletek a sor kinyitásával
    await h.fill('Belmagasság', '2,65'); assert.strictEqual((await h.rooms())[1].height, 2650); await h.wall(1); assert.strictEqual(await page.locator('#sheet .wall-turn').count(), 1); assert(await page.getByRole('button', { name: 'A 2. fal törlése' }).isVisible() && await page.getByRole('button', { name: 'Új fal a 2. fal után' }).isVisible()); await tidy(page, 'kinyitott fal');
    await h.act('more'); assert.deepStrictEqual((await page.locator('.hs-menu button').allInnerTexts()).map(x => x.trim()), ['Átnevezés', 'Másolás', 'Falhoz igazítás', 'Szoba törlése']); await tidy(page, 'három pont'); await h.press(page.locator('#sheet .hs-sub')); await h.settle(); assert.strictEqual(await page.locator('.hs-menu').count(), 0, 'máshová koppintva bezárul');
    await h.act('roomname'); assert(await h.input('Szoba neve').evaluate(e => e === document.activeElement)); await page.keyboard.press('Escape'); await h.settle(); assert(!await h.sheet());
    // ahonnan nyílt, oda tér vissza
    assert.strictEqual(await page.locator('.home-plan').count(), 1); await h.room(3); await free('háló a listából'); await h.act('close'); assert.strictEqual(await page.locator('.hm-sum').count(), 1, 'a listából nyitva oda tér vissza');
    await h.press(page.locator('.room').nth(1)); await h.settle(); await h.act('roomtab', 1); await h.press(page.locator('#sheet .op-row').first()); await h.settle(); assert.strictEqual(await h.title(), 'Ajtó – Nappali – Előszoba'); assert.strictEqual(await page.locator('.home-plan .op.on').count() > 0, true); await tidy(page, 'ajtó'); await h.act('opwalls'); await tidy(page, 'ajtó fala');
  });

  for (const [label, device] of ALL) await t('szobák nézet, ' + label + ': összesít, soronként a méret vagy a hiányzó adat; a + Szoba alakot kérdez', device, 'lakas1f', async (h, page) => {
    await h.put(FLAT4()); await h.tab('Lakás'); await h.go('rooms'); assert.deepStrictEqual(await page.locator('.hm-sum > div').evaluateAll(l => l.map(e => e.textContent)), ['44,94 m²alapterület', '4szoba', '3 + 2ajtó + ablak']);
    assert.deepStrictEqual(await page.$$eval('.room', l => l.map(r => [...r.querySelectorAll('.tx > *, .v')].map(e => e.textContent).join(' | '))), ['Előszoba | 4,00 × 1,50 m | 6,00 m²', 'Nappali | L alakú, 6 fal | 19,50 m²', 'Fürdő | Hiányzik a belmagasság | 4,32 m²', 'Háló | 4,20 × 3,60 m | 15,12 m²']); await tidy(page, 'szobák');
    await h.act('roomnew'); assert.deepStrictEqual(await page.locator('[data-act="roomadd"] b').allInnerTexts(), ['Téglalap', 'Más alakú']); assert.strictEqual(await page.locator('[data-act="roomscan"] b').innerText(), 'Beolvasás'); await tidy(page, 'új szoba'); await h.act('close'); assert.strictEqual((await h.rooms()).length, 4); await h.add(0); assert.strictEqual((await h.rooms()).length, 5); await tidy(page, 'üres új szoba');
  });

  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('beolvasás, ' + label + ': több fájl egyszerre, egy visszavonás; hibás fájl csak szól', device, 'lakas1f', async (h, page) => {
    const { scanAttic } = require('./scan-sample.js'), file = (name, b) => ({ name, mimeType: 'model/vnd.usdz+zip', buffer: Buffer.from(b) });
    const pick = async list => { await h.act('roomnew'); const [c] = await Promise.all([page.waitForEvent('filechooser'), h.press(page.locator('[data-act="roomscan"]'))]); await c.setFiles(list); await page.waitForFunction(() => document.querySelector('#toast').classList.contains('on')); await h.settle(); };
    await h.tab('Lakás'); await pick([file('rossz.usdz', 'nem az')]); assert(/rossz: Ez nem USDZ/.test(await page.locator('#toast').innerText())); assert.strictEqual((await h.rooms()).length, 0); await h.act('close');
    await page.evaluate(() => document.querySelector('#toast').classList.remove('on')); await pick([file('Háló.usdz'.normalize('NFD'), scanAttic(17))]);
    assert.deepStrictEqual((await h.rooms()).map(r => [r.name, r.height, r.walls[0][0], r.walls[1][0]]), [['Háló', 2600, 5000, 3500]]); assert(/legmagasabb ponté: 2,60 m/.test(await page.locator('#toast').innerText())); assert.strictEqual(await page.locator('#sheet .hs-alert').count(), 0); await tidy(page, 'beolvasott szoba'); await h.act('close');
    await page.evaluate(() => document.querySelector('#toast').classList.remove('on')); await pick([file('A.usdz', scanAttic(0)), file('B.usdz', scanAttic(90))]); assert.strictEqual((await h.rooms()).length, 3); assert(/2 szoba beolvasva/.test(await page.locator('#toast').innerText()));
    await h.act('undo'); assert.strictEqual((await h.rooms()).length, 1); await h.act('redo'); assert.strictEqual((await h.rooms()).length, 3);
    assert.strictEqual(await page.locator('.home-plan').count(), 1); if (process.env.KEP) await page.screenshot({ path: process.env.KEP + '-' + label + '.png' });
  });

  await t('alaprajz, telefon: sötét módban a falak világosak, a szoba lapja és a diktálás is olvasható', { ...PHONE, colorScheme: 'dark' }, 'lakas1f', async (h, page) => {
    const light = sel => page.$eval(sel, e => { const c = document.createElement('canvas').getContext('2d'), s = getComputedStyle(e); c.fillStyle = s[e instanceof SVGElement ? 'fill' : 'color']; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return (d[0] + d[1] + d[2]) / 765; });
    await h.put(FLAT4()); await h.tab('Lakás'); for (const s of ['.home-plan path.wall', '.home-plan .n1', '.home-plan .d', '.hm-todo']) assert(await light(s) > .45, s + ' ' + await light(s)); assert(await light('.home-plan .floor') < .3); await h.room(1); assert(await light('#sheet .hl') > .45 && await light('#sheet .wall input') > .45); await tidy(page, 'szoba'); await h.act('close'); await h.act('dict'); assert(await light('#dict-text') > .45);
  });

  // ---- Rajzolás kézzel ----
  // Valódi érintések (gépen egér): a pontok képernyőpontban; hold: ennyi ideig nyomva a mozdulat előtt; stop: megállás az elengedés előtt
  const pen = async (h, page, device) => {
    const T = device.hasTouch ? await touches(page) : null, M = page.mouse, down = p => T ? T('touchStart', p) : M.move(...p).then(() => M.down()), move = p => T ? T('touchMove', p) : M.move(...p), up = () => T ? T('touchEnd') : M.up();
    const g = {
      T, tap: async p => { await down(p); await up(); await h.settle(); },
      drag: async (a, b, stop, hold) => { await down(a); if (hold) await page.waitForTimeout(hold); for (let i = 1; i <= 6; i++) await move(a.map((v, j) => v + (b[j] - v) * i / 6)); if (stop) await stop(); await up(); await h.settle(); },
      tool: async t => { await h.press(page.locator('[data-tool="' + t + '"]')); await h.settle(); assert.strictEqual(await page.locator('.hd-tools [aria-checked="true"]').getAttribute('data-tool'), t); },
      say: () => page.locator('.hd-say').innerText().then(x => x.replace(/\s+/g, ' ').trim()),
      // a rajz egy mm-ben megadott pontja a képernyőn, és a nagyítás
      at: (x, y) => page.evaluate(([x, y]) => { const svg = document.querySelector('.home-plan'), S = svg.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(svg.querySelector('.geo')).transform); return [S.left + m.e + x * m.a, S.top + m.f + y * m.a]; }, [x, y]),
      view: () => page.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.home-plan .geo')).transform), S = document.querySelector('.home-plan').getBoundingClientRect(); return [m.a * 1e4, S.left + m.e, S.top + m.f].map(Math.round); }),
      field: async (key, v) => { const l = page.locator('#sheet [data-key^="' + key + '"]').first(); await h.write(l, v); },
      close: async () => { await h.act('close'); },
      home: async () => (await h.plan()).home
    }; return g;
  };
  const size = r => r.walls.map(w => w.len), spotOf = r => [r.at.x, r.at.y, r.at.rot], drawn = (id, name, x, y, w, l, openings = []) => ({ id, name, height: 2700, level: 0, walls: [w, l, w, l].map((len, i) => ({ id: id + (i + 1), len, turn: 'jobb' })), openings, at: { x, y, rot: 0 } });

  for (const [label, device] of ALL) await t('rajzolás, szoba, ' + label + ': üres lapon azonnal kihúzható, a mérete közben látszik, ott marad, számmal pontosítható; a nézet nem ugrik; visszavonható', device, 'lakas1f', async (h, page) => {
    await h.tab('Lakás'); const g = await pen(h, page, device), start = await h.plan(); assert.strictEqual(await page.locator('.hd-tools [aria-checked="true"]').getAttribute('data-tool'), 'room'); assert.deepStrictEqual(await page.locator('.hd-tools button').allInnerTexts(), ['Kijelölés', 'Szoba', 'Falak', 'Ajtó', 'Ablak', 'Átjáró']); await tidy(page, 'üres rajzlap'); assert((await g.say()).includes('Húzd ki')); assert(await page.locator('.hd-grid path').count());
    const v = await g.view(), a = await g.at(1000, 1000), b = await g.at(5020, 4180), P = 10 / v[0] * 1e3; // egy képpont mm-ben
    await g.drag(a, b, async () => {
      const [, w, l] = /(\d+,\d+) × (\d+,\d+) m/.exec(await g.say()); assert(Math.abs(w.replace(',', '') * 10 - 4020) <= 60 + P * 2 && Math.abs(l.replace(',', '') * 10 - 3180) <= 60 + P * 2, w + ' ' + l); assert.deepStrictEqual((await page.locator('.hd-ink .size').allTextContents()).sort(), [l, w].sort()); assert.deepStrictEqual(await h.plan(), start, 'közben a terv nem változik'); assert(await page.locator('.home-empty').isHidden());
      const s = await rectOf(page, '.hd-say'); assert(s.b <= Math.min(a[1], b[1]) || s.l >= Math.max(a[0], b[0]), 'a méret nem az ujj alatt');
    });
    let H = await g.home(), r = H.rooms[0]; assert.strictEqual(H.rooms.length, 1); assert(Math.abs(r.at.x - 1000) <= 50 + P && Math.abs(r.at.y - 1000) <= 50 + P, JSON.stringify(r.at)); assert(size(r).every(x => x % 50 === 0) && r.at.x % 50 === 0 && r.at.y % 50 === 0, 'rácson'); assert.deepStrictEqual([r.name, r.height], ['', null]); assert.strictEqual((await g.view())[0], v[0], 'a nagyítás marad');
    assert(await h.sheet()); await tidy(page, 'kis lap'); const f = await rectOf(page, '.home-plan .floor'), d = await rectOf(page, '#sheet'); assert(f.b <= d.t + 1 || f.r <= d.l || f.l >= d.r, 'a rajzolt szobát nem takarja el: ' + JSON.stringify([f, d])); assert.strictEqual(await page.locator('#sheet .lenf.need').count(), 1, 'a belmagasságot kérdezi');
    const at = spotOf(r), k = await g.view(); await g.field('room:name', 'Háló'); await g.field('room:length', '4,07'); await g.field('room:width', '3,21'); await g.field('room:height', '2,7'); r = (await g.home()).rooms[0]; assert.deepStrictEqual([r.name, r.height, size(r), spotOf(r)], ['Háló', 2700, [4070, 3210, 4070, 3210], at]); assert.deepStrictEqual(await g.view(), k, 'méret írásakor sem ugrik');
    await h.act('whole'); assert(await page.locator('#sheet [role="tab"]').count()); await tidy(page, 'minden adat'); await g.close(); assert.deepStrictEqual(await h.todos(), []); await tidy(page, 'fül'); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []);
    // egyetlen koppintás nem rajzol szobát, csak segít
    await g.tap(await g.at(6500, 6000)); assert.strictEqual((await g.home()).rooms.length, 1); assert((await page.locator('#toast').innerText()).includes('húzd a szemközti sarokig')); assert(!await h.sheet());
    await page.reload(); await page.waitForSelector('.home-plan .floor'); assert.deepStrictEqual(spotOf((await g.home()).rooms[0]), at); assert.strictEqual(await page.locator('.hd-tools [aria-checked="true"]').getAttribute('data-tool'), 'select');
  });

  for (const [label, device] of SIZES) await t('rajzolás, igazodás, ' + label + ': a szomszéd fala mellé tapad; a hiányzó falvastagságot kérdezi, utána azt használja; a mágnes kikapcsolható', device, 'lakas1f', async (h, page) => {
    const start = { rooms: [drawn('a', 'Nappali', 0, 0, 4000, 3000)] }; await h.put(start); await h.tab('Lakás'); const g = await pen(h, page, device); await g.tool('room');
    const z = 10 / (await g.view())[0] * 1e3, px = n => n * z; await g.drag(await g.at(4000 + px(6), -px(5)), await g.at(5900, 2010), async () => assert(await page.locator('.hd-ink .snap').count() >= 2, 'segédvonal')); await g.field('room:height', '2,7'); await g.close(); let H = await g.home(); assert.deepStrictEqual(spotOf(H.rooms[1]), [4000, 0, 0]); assert.strictEqual(H.links, undefined, 'nem köt össze magától');
    assert.deepStrictEqual(await h.todos(), ['Nappali – Névtelen szoba – Hiányzik a falvastagság.']); await h.press((await h.todo()).first()); await h.settle(); await g.field('room:op:gap', 'sok'); assert(await page.locator('#sheet .room-bad').count()); await tidy(page, 'falvastagság'); await g.field('room:op:gap', '12'); H = await g.home(); assert.deepStrictEqual([H.thick, spotOf(H.rooms[0]), spotOf(H.rooms[1])], [120, [0, 0, 0], [4120, 0, 0]]); await g.close(); assert.deepStrictEqual(await h.todos(), []);
    // a következő már ekkora távolságra tapad, alulról is
    await g.drag(await g.at(px(5), 3120 - px(5)), await g.at(4000 - px(6), 5000)); await g.close(); H = await g.home(); assert.deepStrictEqual(spotOf(H.rooms[2]), [0, 3120, 0]); assert.strictEqual(size(H.rooms[2])[0], 4000, 'a jobb széle is egy vonalban');
    // a nappali pontosítása: a szomszédok követik, a szoba többi része marad
    await g.tool('select'); await g.tap(await g.at(1000, 2300)); await h.fill('Hossz', '4,03'); await h.fill('Szélesség', '2,96'); await g.close(); H = await g.home(); assert.deepStrictEqual(H.rooms.map(spotOf), [[0, 0, 0], [4150, 0, 0], [0, 3080, 0]]);
    await g.tool('room'); await h.act('snap'); assert.strictEqual(await page.locator('[data-act="snap"]').getAttribute('aria-checked'), 'false'); await g.drag(await g.at(4250, 3230), await g.at(5600, 4700)); await g.close(); H = await g.home(); assert(Math.abs(H.rooms[3].at.x - 4250) <= 30 && Math.abs(H.rooms[3].at.y - 3230) <= 30, JSON.stringify(H.rooms[3].at)); await tidy(page, 'fül');
    // egymásba rajzolva: rajzolás közben is jelzi
    if (label === 'gép') await h.act('planfit'); // a jobbra nyíló kis lap miatt a rajz feljebb csúszott
    await g.drag(await g.at(3000, 1500), await g.at(4900, 2500), async () => { assert((await g.say()).includes('belelóg')); assert.strictEqual(await page.locator('.hd-ink .out.bad').count(), 1); }); await g.close(); assert((await h.todos()).join().includes('Húzd arrébb'));
    while (!await undoOff(page)) await h.act('undo'); assert.deepStrictEqual(await g.home(), start);
  });

  for (const [label, device] of [...SIZES, ['fektetett telefon', SIDE]]) await t('rajzolás, falak, ' + label + ': sarokról sarokra koppintva L alakú szoba; az utolsó sarok visszavehető; az első sarokra koppintva bezárul', device, 'lakas1f', async (h, page) => {
    await h.tab('Lakás'); const g = await pen(h, page, device), start = await h.plan(); await g.tool('walls'); const v = await g.view(), C = [[1000, 1000], [6000, 1000], [6000, 4000], [4000, 4000], [4000, 5500], [1000, 5500]];
    for (const [i, [x, y]] of C.entries()) { const p = await g.at(x + (i ? 0 : 10), y + (i % 2 ? 60 : 0)); await g.tap(p); assert.strictEqual(await page.locator('.hd-ink .dot').count(), i + 1, 'sarok ' + i); } assert.deepStrictEqual(await h.plan(), start, 'a tervbe csak bezárva kerül'); assert.deepStrictEqual(await page.locator('.hd-ink .size').count(), 5); await tidy(page, 'félkész falak');
    await h.act('penback'); assert.strictEqual(await page.locator('.hd-ink .dot').count(), 5); await g.drag(await g.at(2500, 5400), await g.at(1000, 5530), async () => assert(/^3,00 m 5\. fal|^2,95 m 5\. fal|^3,05 m 5\. fal/.test(await g.say()), await g.say()));
    // kereszteződő fal nem vehető fel
    await g.tool('select'); await g.tool('walls'); assert.strictEqual(await page.locator('.hd-ink .dot').count(), 6, 'eszközváltáskor nem vész el'); await g.tap(await g.at(1000, 0)); assert.strictEqual(await page.locator('.hd-ink .dot').count(), 6); assert.deepStrictEqual(await g.view(), v);
    await g.tap(await g.at(1080, 1090)); let H = await g.home(), r = H.rooms[0]; assert.strictEqual(H.rooms.length, 1); assert(Math.abs(await page.evaluate(x => ET.roomShape(x).area, r) - 19.5e6) < 1.2e6); assert.strictEqual(r.walls.filter(w => w.turn === 'bal').length, 1); assert(Math.abs(r.at.x - 1000) <= 50 && Math.abs(r.at.y - 1000) <= 50); assert.strictEqual(await page.locator('.hd-ink .dot').count(), 0); await tidy(page, 'kis lap');
    await h.act('whole', 1); assert.strictEqual(await page.locator('#sheet .wall').count(), 6); await g.close(); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
    // három fal után a pipa is bezárja: a hiányzó sarok magától adódik
    for (const [x, y] of C.slice(0, 3)) await g.tap(await g.at(x, y)); await h.act('penend'); H = await g.home(); assert.strictEqual(H.rooms[0].walls.length, 4); assert.strictEqual(await page.evaluate(x => ET.isRect(x), H.rooms[0]), true);
  });

  for (const [label, device] of SIZES) await t('rajzolás, ajtó és ablak, ' + label + ': a falra húzva a szélessége, koppintva a legutóbbi méret; a túloldali szobát felajánlja, egy koppintás az összekötés', device, 'lakas1f', async (h, page) => {
    const start = { rooms: [drawn('a', 'Nappali', 0, 0, 4000, 3000), drawn('b', 'Háló', 4120, 0, 3000, 3000), drawn('c', 'Fürdő', 0, 3120, 4000, 2000)], thick: 120 }; await h.put(start); await h.tab('Lakás'); const g = await pen(h, page, device); await g.tool('ajto');
    // méret nélkül: a helye megvan, a szélességét kérdezi
    await g.tap(await g.at(3990, 1500)); let o = await op(h); assert.deepStrictEqual([o.type, o.wall, o.width, o.height], ['ajto', 'a2', null, null]); assert.strictEqual(await page.locator('#sheet .lenf.need').count(), 2); assert.strictEqual(await page.locator('.hd-offer').count(), 0); await tidy(page, 'méret nélkül'); await g.field('room:op:width', '0,9'); o = await op(h); assert(Math.abs(o.left - 1050) <= 40, 'a koppintás a közepe: ' + o.left); assert((await page.locator('.hd-offer').innerText()).includes('Háló')); await tidy(page, 'ajánlat');
    let H = await g.home(); assert.strictEqual((H.links || []).length, 0, 'kérdés nélkül nem köt'); const v = await g.view(); await h.act('opacross'); H = await g.home(); assert.deepStrictEqual(H.links.map(l => [l.type, l.thick]), [['ajto', 120]]); assert.deepStrictEqual(H.rooms.map(spotOf), start.rooms.map(spotOf), 'nem mozdul semmi'); assert.strictEqual(H.rooms[1].openings[0].left, 3000 - o.left - 900); assert.strictEqual(await page.locator('.hd-offer').count(), 0); assert.strictEqual(await h.title(), 'Ajtó – Nappali – Háló'); assert.deepStrictEqual(await g.view(), v);
    await g.field('room:op:height', '2,1'); await h.act('opswing', 2); H = await g.home(); assert.deepStrictEqual([H.rooms[0].openings[0].hinge, H.rooms[0].openings[0].swing, H.rooms[1].openings[0].hinge, H.rooms[1].openings[0].swing], ['bal', 'ki', 'jobb', 'be']); assert.strictEqual(await page.locator('.home-plan .leaf').count(), 1); await tidy(page, 'kész ajtó');
    await h.act('undo'); H = await g.home(); assert.strictEqual(H.rooms[0].openings[0].hinge, undefined, 'a nyitás egy lépés'); await h.act('redo'); await g.close();
    // koppintás: a legutóbbi méret, a koppintás közepére
    await g.tap(await g.at(2000, 3010)); o = (await g.home()).rooms[0].openings[1]; assert.deepStrictEqual([o.wall, o.width, o.height], ['a3', 900, 2100]); assert(Math.abs(o.left - 1550) <= 40, String(o.left)); assert((await page.locator('.hd-offer').innerText()).includes('Fürdő')); await g.close();
    // ablak húzással
    await g.tool('ablak'); await g.drag(await g.at(1000, 10), await g.at(2510, 30), async () => { assert(/1,[45]\d m bal saroktól/.test(await g.say()), await g.say()); assert.strictEqual(await page.locator('.hd-ink .band').count(), 1); }); o = (await g.home()).rooms[0].openings[2]; assert.deepStrictEqual([o.type, o.wall, o.height, o.sill], ['ablak', 'a1', null, null]); assert(Math.abs(o.left - 1000) <= 60 && Math.abs(o.width - 1500) <= 60 && o.width % 50 === 0, JSON.stringify(o)); assert.strictEqual(await page.locator('.hd-offer').count(), 0); await tidy(page, 'ablak'); await g.close();
    // ahol nincs fal, ott semmi nem készül; meglévőre koppintva az nyílik
    await g.tap(await g.at(2000, 1500)); assert(!await h.sheet()); await g.tap(await g.at(4000, 1500)); assert.strictEqual(await h.title(), 'Ajtó – Nappali – Háló'); await g.close(); assert.strictEqual((await ops(h)).length, 4);
    while (!await undoOff(page)) await h.act('undo'); assert.deepStrictEqual(await g.home(), start);
  });

  for (const [label, device] of SIZES) await t('rajzolás, mozgatás, ' + label + ': nyomva tartva a szoba az összekötöttekkel együtt húzható, a fal eltolható; egy-egy visszavonható lépés', device, 'lakas1f', async (h, page) => {
    const D = (id, wall, left, hinge, swing) => ({ id, type: 'ajto', wall, left, width: 900, height: 2100, hinge, swing }), start = { rooms: [drawn('a', 'Nappali', 0, 0, 4000, 3000, [D('x', 'a2', 1000, 'bal', 'be')]), drawn('b', 'Háló', 4120, 0, 3000, 3000, [D('y', 'b4', 1100, 'jobb', 'ki')]), drawn('c', 'Fürdő', 0, 4500, 2500, 2000)], links: [{ id: 'l', type: 'ajto', a: 'x', b: 'y', thick: 120 }], thick: 120 };
    await h.put(start); await h.tab('Lakás'); const g = await pen(h, page, device), HOLD = 480;
    // a fürdő a nappali aljához húzva hozzátapad
    await g.drag(await g.at(1250, 5500), await g.at(1330, 4180), async () => { assert((await g.say()).startsWith('Fürdő')); assert(await page.locator('.hd-ink .out').count() === 1); assert.deepStrictEqual(await g.home(), start); }, HOLD); let H = await g.home(); assert.deepStrictEqual(spotOf(H.rooms[2]), [0, 3120, 0]); assert(!await h.sheet()); assert.deepStrictEqual(size(H.rooms[2]), size(start.rooms[2]));
    await h.act('undo'); assert.deepStrictEqual(await g.home(), start); assert(await undoOff(page), 'egy húzás egy lépés');
    // a nappalival együtt a háló is
    await g.drag(await g.at(1000, 1000), await g.at(1000, 400), async () => assert.strictEqual(await page.locator('.hd-ink .out').count(), 2), HOLD); H = await g.home(); assert(H.rooms[0].at.y < -400 && H.rooms[0].at.y === H.rooms[1].at.y && H.rooms[1].at.x - H.rooms[0].at.x === 4120, JSON.stringify(H.rooms.map(spotOf))); assert.deepStrictEqual(spotOf(H.rooms[2]), [0, 4500, 0]); await h.act('undo');
    // fal: a nappali alsó fala; a szoba többi része marad
    const w = await wallAt(page, 'a3', 3400); await g.drag(w, [w[0], w[1] + ((await g.at(0, 700))[1] - (await g.at(0, 0))[1])], async () => assert(/^4,00 × 3,[67]\d m/.test(await g.say()), await g.say()), HOLD); H = await g.home(); const l = size(H.rooms[0]); assert(l[1] === l[3] && Math.abs(l[1] - 3700) <= 60 && l[0] === 4000, l.join()); assert.deepStrictEqual([spotOf(H.rooms[0]), H.rooms[0].openings[0].left, spotOf(H.rooms[1])], [[0, 0, 0], 1000, [4120, 0, 0]]); await h.act('undo'); assert.deepStrictEqual(await g.home(), start);
    // a bal fal: az ajtók és a háló a helyükön
    const q = await wallAt(page, 'a4', 1500); await g.drag(q, [q[0] - ((await g.at(500, 0))[0] - (await g.at(0, 0))[0]), q[1]], null, HOLD); H = await g.home(); assert(Math.abs(H.rooms[0].at.x + 500) <= 60 && size(H.rooms[0])[0] === 4000 - H.rooms[0].at.x, JSON.stringify(H.rooms[0])); assert.deepStrictEqual(spotOf(H.rooms[1]), [4120, 0, 0]); await h.act('undo'); assert.deepStrictEqual(await g.home(), start);
    // elengedés mozdítás nélkül: semmi
    await g.drag(await g.at(1000, 1000), await g.at(1000, 1000), null, HOLD); assert.deepStrictEqual(await g.home(), start); assert(await undoOff(page));
  });

  await t('rajzolás, telefon, két ujjal: rajzoló eszköznél is nagyít és tol, a félbehagyott mozdulat nem rajzol; rajzolás után a nagyítás marad', PHONE, 'lakas1f', async (h, page) => {
    await h.tab('Lakás'); const g = await pen(h, page, PHONE), v = await g.view(), start = await h.plan(); await g.T('touchStart', [100, 350]); await g.T('touchMove', [130, 380]); await g.T('touchStart', [130, 380], [230, 380]); for (let i = 1; i <= 6; i++) await g.T('touchMove', [130 - i * 10, 380], [230 + i * 10, 380]); await g.T('touchEnd'); await h.settle();
    const z = await g.view(); assert(Math.abs(z[0] / v[0] - 2.2) < .05, z + ' ' + v); assert.deepStrictEqual(await h.plan(), start); assert(!await h.sheet()); assert.strictEqual(await page.locator('.hd-ink > *').count(), 0);
    for (const [a, b] of [[[60, 330], [180, 420]], [[60, 470], [170, 560]]]) { await g.drag(a, b); await g.close(); assert.strictEqual((await g.view())[0], z[0]); } assert.strictEqual((await g.home()).rooms.length, 2); assert.strictEqual(await page.evaluate(() => visualViewport.scale), 1);
    await g.T('touchStart', [100, 350]); await g.T('touchMove', [200, 450]); await g.T('touchCancel'); await h.settle(); assert.strictEqual((await g.home()).rooms.length, 2, 'megszakítva nem rajzol'); await h.act('planfit'); assert.notStrictEqual((await g.view())[0], z[0]);
  });

  await t('rajzolás, telefon: ha az összekötés miatt egy szoba arrébb kerül, szól; a régi és a diktált szobák mellé is lehet rajzolni', PHONE, 'lakas1f', async (h, page) => {
    const far = { rooms: [drawn('a', 'Nappali', 0, 0, 4000, 3000, [{ id: 'x', type: 'ajto', wall: 'a2', left: 1000, width: 900, height: 2100, hinge: 'bal', swing: 'be' }]), drawn('b', 'Háló', 6000, 500, 3000, 3000)] }; await h.put(far); await h.tab('Lakás'); const g = await pen(h, page, PHONE);
    await opening(h, page, 0, 'x'); assert.strictEqual(await page.locator('.hd-offer').count(), 0); await choose(h, page, 'Túloldali szoba', 'b'); await h.act('opjoinwall', 3); await page.locator('#sheet').getByLabel(OTHER).last().fill('1,1'); await page.keyboard.press('Tab'); await h.settle(); assert.deepStrictEqual(spotOf((await g.home()).rooms[1]), [4000, 0, 0]);
    const tw = (await g.home()).rooms[1].openings[0]; assert.strictEqual(tw.left, 1100); await done(h, page);
    // két oldalon felvett ajtó összekötése rögtön mozdít
    far.rooms[1].openings = [{ id: 'y', type: 'ajto', wall: 'b4', left: 1100, width: 900, height: 2100, hinge: 'jobb', swing: 'ki' }]; await h.put(far); await opening(h, page, 0, 'x'); await choose(h, page, 'Túloldali szoba', 'b'); await h.act('opjoin'); await page.waitForTimeout(60); assert((await page.locator('#toast').innerText()).includes('Az összekötés miatt arrébb került: Háló: 2,00 m-rel balra, 50 cm-rel feljebb'), await page.locator('#toast').innerText()); await done(h, page);
    // régi lakás: rajzoláskor a többi szoba a helyén marad
    await h.put(four(true)); await page.waitForSelector('.home-plan'); await placed(page, HOUSE, 'régi lakás'); assert((await g.home()).rooms.every(r => !r.at), 'megnyitáskor nem kap helyet'); await g.tool('room'); await g.drag(await g.at(5300, -1500), await g.at(8000, 1500)); await g.close(); let H = await g.home(); assert.strictEqual(H.rooms.length, 5); assert.deepStrictEqual(H.rooms.slice(0, 4).map(r => [r.at.x, r.at.y]), [[4500, 3400], [5000, 3520], [3400, 1800], [5250, 6600]].map((q, i) => [H.rooms[i].at.x, H.rooms[i].at.y])); await placed(page, HOUSE.map(q => [q[0], q[1] - H.rooms[4].at.y, q[2], q[3]]).concat([[H.rooms[4].at.x, 0, size(H.rooms[4])[0], size(H.rooms[4])[1]]]), 'a régi szobák nem mozdultak'); await h.act('undo'); assert.deepStrictEqual(await g.home(), four(true));
    // diktálás rajzolt lakáshoz: a rajzolt marad, a diktált mellé kerül, és a helyére húzható
    await h.put({ rooms: [drawn('a', 'Nappali', 0, 0, 4000, 3000)] }); await dictate(h, page, 'Konyha 3x2, belmagasság 2,7.'); await h.act('dictok'); H = await g.home(); assert.deepStrictEqual([spotOf(H.rooms[0]), H.rooms[1].at], [[0, 0, 0], undefined]); assert((await h.todos()).join().toLowerCase().includes('húzd a helyére'));
    const f = await page.$$eval('.home-plan .floor', l => { const b = l[1].getBoundingClientRect(); return [b.left + b.width * .3, b.top + b.height * .3]; }), to = await g.at(4960, 660); await g.drag(f, to, null, 480); H = await g.home(); assert(H.rooms[1].at && H.rooms[1].at.x === 4000, JSON.stringify(H.rooms[1].at)); await h.go('rooms'); assert.strictEqual(await page.locator('.room').count(), 2); await h.go('3d'); assert.strictEqual((await names3(page)).length, 2);
  });

  await t('rajzolás, telefon, sötétben: az eszközök, a mért méret és a rács olvasható', { ...PHONE, colorScheme: 'dark' }, 'lakas1f', async (h, page) => {
    await h.tab('Lakás'); const g = await pen(h, page, PHONE), lum = sel => page.$eval(sel, e => { const c = document.createElement('canvas').getContext('2d'), s = getComputedStyle(e); c.fillStyle = e instanceof SVGElement ? s.fill : s.color; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return (d[0] + d[1] + d[2]) / 765; });
    await g.drag(await g.at(1000, 1000), await g.at(4000, 3500), async () => { assert(await lum('.hd-say b') > .5 && await lum('.hd-ink .size') > .5); }); assert(await lum('.hd-tools [aria-checked="false"]') > .5 && await lum('.hd-tools [aria-checked="true"]') < .3); await tidy(page, 'sötét');
  });

  // ---- Szerelvények ----
  const FROOMS = () => ({ rooms: [drawn('a', 'Nappali', 0, 0, 4000, 3000, [{ id: 'x', type: 'ajto', wall: 'a3', left: 500, width: 900, height: 2100, hinge: 'bal', swing: 'be' }]), drawn('b', 'Háló', 4120, 0, 3000, 3000)], thick: 120 });
  const villany = async (h, page) => { await h.press(page.getByRole('tab', { name: 'Villany' })); await h.settle(); }, fits = async h => (await h.plan()).home.fittings || [];
  const place = async (h, page, g, t, x, y) => { await g.tool(t); await g.tap(await g.at(x, y)); };

  for (const [label, device] of ALL) await t('szerelvények, ' + label + ': a Villany csoport egy koppintásra van, minden eszköze elérhető; az elosztó a falra koppintva kerül le, alapmagassággal; elosztóból egy lehet', device, 'lakas1f', async (h, page) => {
    await h.put(FROOMS()); await h.tab('Lakás'); const g = await pen(h, page, device), start = await h.plan(); assert(await page.getByRole('tab', { name: 'Villany' }).isVisible()); await villany(h, page); await tidy(page, 'villany');
    assert.deepStrictEqual(await page.locator('.hd-tools button').allInnerTexts(), ['Kijelölés', 'Elosztó', 'Dugalj', 'Kapcsoló', 'Lámpa', 'Kiállás', 'Doboz', 'Cső']); assert.deepStrictEqual(await h.plan(), start); assert.strictEqual(await page.locator('.hm-bar [aria-pressed="true"]').count(), 1);
    if (device.viewport.height > 500) assert(await page.$eval('.hd-tools', e => e.scrollWidth <= e.clientWidth), 'mind látszik görgetés nélkül'); if (label === 'telefon') { await page.setViewportSize({ width: 300, height: 700 }); await h.settle(); assert.strictEqual(await page.locator('.hd-tools.hf-more').count(), 1, 'ha nem fér ki, jelzi, hogy görgethető'); await page.setViewportSize(PHONE.viewport); await h.settle(); assert.strictEqual(await page.locator('.hd-tools.hf-more').count(), 0); }
    await place(h, page, g, 'eloszto', 1500, 15); let f = (await fits(h))[0]; assert.deepStrictEqual([f.kind, f.room, f.on, f.wall, f.height, f.circuit], ['eloszto', 'a', 'fal', 'a1', 1500, null]); assert(Math.abs(f.at - 1500) <= 60 && f.at % 50 === 0, String(f.at)); assert.strictEqual(await h.title(), 'Elosztószekrény – Nappali'); assert.strictEqual(await page.locator('.home-plan .hf-sym').count(), 1); await tidy(page, 'kis lap');
    const sym = await rectOf(page, '.home-plan .hf-sym'), d = await rectOf(page, '#sheet'); assert(sym.b <= d.t || sym.r <= d.l || sym.l >= d.r, 'a lap nem takarja'); await g.close();
    await g.tap(await g.at(6000, 15)); assert((await page.locator('#toast').innerText()).includes('csak egy lehet')); assert.strictEqual((await fits(h)).length, 1); assert.strictEqual(await h.title(), 'Elosztószekrény – Nappali'); await h.act('whole'); await tidy(page, 'minden adat'); assert.strictEqual(await page.locator('[data-act="ftcopy"]').count(), 0); await g.close();
    // falra való a szoba közepére nem kerül
    await g.tool('dugalj'); await tidy(page, 'sorolás'); await g.tap(await g.at(2000, 1500)); assert((await page.locator('#toast').innerText()).includes('falra kerül')); assert.strictEqual((await fits(h)).length, 1); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page));
  });

  for (const [label, device] of SIZES) await t('szerelvények, ' + label + ': dugalj sorolva, kapcsoló, lámpa falon és mennyezeten, kiállás; a fajta megmarad; hiányzó magasságot kérdezi, a legutóbbit ajánlja', device, 'lakas1f', async (h, page) => {
    await magaban(page); await h.put(FROOMS()); await h.tab('Lakás'); const g = await pen(h, page, device), kind = async k => { await h.press(page.locator('[data-key="ftkind:' + k + '"]')); await h.settle(); }, last = async () => (await fits(h)).pop(); await villany(h, page);
    await g.tool('dugalj'); await kind('dugalj3'); await g.tap(await g.at(1000, 20)); let f = await last(); assert.deepStrictEqual([f.kind, f.count, f.height], ['dugalj', 3, 300]); await h.press(page.locator('#sheet [data-mm="1100"]')); await h.settle(); assert.strictEqual((await last()).height, 1100); await tidy(page, 'dugalj'); await g.tap(await g.at(3000, 20)); f = await last(); assert.deepStrictEqual([f.count, f.height, (await fits(h)).length], [3, 300, 2], 'a nyitott kis lap mellett is letehető');
    await g.tool('kapcsolo'); await kind('valto'); await g.tap(await g.at(3990, 800)); f = await last(); assert.deepStrictEqual([f.kind, f.room, f.wall, f.height, 'count' in f], ['valto', 'a', 'a2', 1100, false]); await tidy(page, 'kapcsoló');
    await g.tool('lampa'); await g.tap(await g.at(1400, 2200)); f = await last(); assert.deepStrictEqual([f.on, 'height' in f, 'wall' in f], ['mennyezet', false, false]); assert(Math.abs(f.x - 1400) <= 60 && Math.abs(f.y - 2200) <= 60, JSON.stringify(f)); assert.strictEqual(await h.title(), 'Mennyezeti lámpa – Nappali'); await tidy(page, 'mennyezeti'); await h.act('ftmid'); f = await last(); assert.deepStrictEqual([f.x, f.y], [2000, 1500]);
    await g.tap(await g.at(7110, 1500)); f = await last(); assert.deepStrictEqual([f.on, f.room, f.wall, f.height], ['fal', 'b', 'b2', null]); assert.strictEqual(await page.locator('#sheet .lenf.need').count(), 1); assert.strictEqual(await page.locator('.hf-offer').count(), 0, 'nem talál ki magasságot'); await g.field('room:ft:height', '1,8'); assert(await page.locator('#sheet .room-bad').count()); await g.field('room:ft:height', '180'); assert.strictEqual((await last()).height, 1800); assert.strictEqual(await page.locator('#sheet .room-bad').count(), 0);
    await g.tap(await g.at(7110, 2300)); assert.strictEqual((await last()).height, null); await h.press(page.locator('.hf-offer .chip', { hasText: '180 cm' })); await h.settle(); assert.strictEqual((await last()).height, 1800);
    await g.tool('kiallas'); await kind('kiallas3'); await g.tap(await g.at(6000, 1500)); assert.deepStrictEqual([(await last()).kind, (await last()).on], ['kiallas3', 'mennyezet']); await g.tool('doboz'); await kind('egyeb'); await g.tap(await g.at(5500, 20)); await g.field('room:ft:name', 'Csengő'); assert.strictEqual(await h.title(), 'Csengő – Háló'); await tidy(page, 'egyéb'); await g.close();
    assert.deepStrictEqual((await h.labels('.home-plan')).bad, []); assert.deepStrictEqual((await h.todos()), ['Csengő, Háló – Hiányzik a magassága.']); await g.tool('dugalj'); assert.strictEqual(await page.locator('.hf-kinds [aria-checked="true"]').innerText(), '3-as'); await page.reload(); await page.waitForSelector('.home-plan'); await villany(h, page); await g.tool('kapcsolo'); assert.strictEqual(await page.locator('.hf-kinds [aria-checked="true"]').innerText(), 'Váltó', 'a fajta újratöltés után is megmarad'); assert.strictEqual(await page.locator('.home-plan .hf-sym').count(), 8);
    // a jelek nem takarják a szobanevet, a lista mutatja a darabszámot
    const over = await page.evaluate(() => { const R = e => e.getBoundingClientRect(), n = [...document.querySelectorAll('.home-plan .n1, .home-plan .n2')].map(R); return [...document.querySelectorAll('.home-plan .hf-sym')].filter(e => n.some(a => { const b = R(e); return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; })).length; }); assert.strictEqual(over, 0);
    await h.go('rooms'); assert.deepStrictEqual((await page.locator('.room .tx').allInnerTexts()).map(x => x.split('\n').pop()), ['4,00 × 3,00 m · 4 szerelvény', '3,00 × 3,00 m · 4 szerelvény']); await tidy(page, 'szobák');
    await h.go('3d'); await rest(page); assert((await page.locator('.h3-view canvas').getAttribute('aria-label')).includes('8 szerelvény')); await tidy3(page, '3D');
  });

  for (const [label, device] of SIZES) await t('szerelvények, ' + label + ': koppintásra a lapja, minden adata számmal is átírható, másolható, törölhető; hibás érték nem kerül a tervbe', device, 'lakas1f', async (h, page) => {
    const x = FROOMS(), W = (id, kind, wall, at, height, m) => ({ id, kind, room: 'a', on: 'fal', wall, at, height, name: '', circuit: null, ...m }); x.fittings = [W('d', 'dugalj', 'a1', 1000, 300, { count: 1 }), W('k', 'kapcsolo', 'a1', 1000, 1100), W('s', 'dugalj', 'a1', 1300, 300, { count: 2 })]; await h.put(x); await h.tab('Lakás'); const g = await pen(h, page, device), one = async id => (await fits(h)).find(f => f.id === id);
    // egymás fölött lévők: mindkettő jele látszik, a közelebbi nyílik
    const mid = id => page.$eval('.hf-sym[data-ft="' + id + '"] > g', e => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }); for (const [id, title] of [['k', 'Egypólusú kapcsoló – Nappali'], ['d', 'Dugalj – Nappali'], ['s', '2-es dugalj – Nappali']]) { await g.tap(await mid(id)); assert.strictEqual(await h.title(), title); await g.close(); }
    const q = await mid('s'); await g.tap([q[0] + 14, q[1] + 10]); assert.strictEqual(await h.title(), '2-es dugalj – Nappali', 'ujjnyi tűrés'); await tidy(page, 'lap'); const f = await rectOf(page, '.home-plan .hf-sym.on'), d = await rectOf(page, '#sheet'); assert(f.b < d.t || f.r < d.l, 'a lap nem takarja a szerelvényt');
    await g.field('room:ft:left', '1,55'); assert.strictEqual((await one('s')).at, 1550); assert.strictEqual(await h.input('Jobb saroktól').inputValue(), '2,45'); await g.field('room:ft:right', '1'); assert.strictEqual((await one('s')).at, 3000); await g.field('room:ft:left', '4,5'); assert((await page.locator('#sheet .room-bad').innerText()).includes('csak 4,00 m')); assert.strictEqual((await one('s')).at, 3000); await g.field('room:ft:left', '2,1'); assert.strictEqual(await page.locator('#sheet .room-bad').count(), 0);
    await g.field('room:ft:height', '300'); assert((await page.locator('#sheet .room-bad').innerText()).includes('belmagasság')); await g.field('room:ft:height', '45'); await h.press(page.locator('#sheet [data-key="room:ft:count"][data-val="4"]')); await h.settle(); await g.field('room:ft:name', 'TV mögött'); assert.deepStrictEqual(await one('s'), W('s', 'dugalj', 'a1', 2100, 450, { count: 4, name: 'TV mögött' })); await tidy(page, 'kitöltve');
    await choose(h, page, 'Fajta', 'valto'); assert.deepStrictEqual([(await one('s')).kind, 'count' in await one('s')], ['valto', false]); await h.act('undo'); assert.strictEqual((await one('s')).count, 4);
    // másolás: oda kerül, ahová a felhasználó koppint
    await h.act('ftcopy'); assert(!await h.sheet()); assert.strictEqual((await fits(h)).length, 3); assert((await page.locator('.hf-kinds').innerText()).includes('4-es dugalj')); await tidy(page, 'másolat'); await g.tap(await g.at(7110, 1500)); let c = (await fits(h))[3]; assert.deepStrictEqual([c.room, c.wall, c.count, c.height, c.name], ['b', 'b2', 4, 450, 'TV mögött']); await g.close(); await h.act('ftnostamp'); await g.tool('select');
    await g.tap(await mid(c.id)); await h.act('ftdel'); assert.strictEqual((await fits(h)).length, 3); assert(!await h.sheet()); await h.act('undo'); assert.strictEqual((await fits(h)).length, 4);
    // a szoba lapján is ott vannak; szoba törlésekor kiírja, mi törlődik vele
    await h.room(0); await h.press(page.locator('#sheet [data-tab="fits"]')); await h.settle(); assert.strictEqual(await page.locator('#sheet .op-row').count(), 3); await tidy(page, 'szoba szerelvényei'); await h.press(page.locator('#sheet .op-row').first()); await h.settle(); assert.strictEqual(await h.title(), 'Dugalj – Nappali'); await h.act('ftback'); await h.act('roomdel'); assert((await page.locator('#toast').innerText()).includes('2 dugalj, 1 kapcsoló')); assert.strictEqual((await fits(h)).length, 1); await h.act('undo'); assert.strictEqual((await fits(h)).length, 4);
    // alapmagasság a tervben
    await h.go('plan'); await h.act('ftheights'); await tidy(page, 'alapmagasságok'); await g.field('room:ft:def:dugalj', '40'); assert.deepStrictEqual((await h.plan()).home.heights, { dugalj: 400 }); assert.strictEqual((await one('d')).height, 300); await g.close(); await place(h, page, g, 'dugalj', 7110, 2500); assert.strictEqual((await fits(h)).pop().height, 400);
    await h.act('undo'); await h.act('undo'); assert(!('heights' in (await h.plan()).home));
  });

  for (const [label, device] of SIZES) await t('szerelvények, húzás, ' + label + ': nyomva tartva odébb, másik falra és másik szobába is; közben látszik a két távolság; igazodik, kikapcsolható; egy lépésben visszavonható', device, 'lakas1f', async (h, page) => {
    const x = FROOMS(); x.fittings = [{ id: 'd', kind: 'dugalj', count: 1, room: 'a', on: 'fal', wall: 'a1', at: 1000, height: 300, name: '', circuit: null }, { id: 'k', kind: 'kapcsolo', room: 'a', on: 'fal', wall: 'a1', at: 3130, height: 1100, name: '', circuit: null }, { id: 'l', kind: 'lampa', room: 'a', on: 'mennyezet', x: 1000, y: 1500, name: '', circuit: null }]; await h.put(x); await h.tab('Lakás'); const g = await pen(h, page, device), start = await h.plan(), one = async id => (await fits(h)).find(f => f.id === id), HOLD = 480;
    const S = async id => page.$eval('.hf-sym[data-ft="' + id + '"] > g', e => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }), by = async (id, dx, dy) => { const p = await S(id), a = await g.at(0, 0), b = await g.at(dx, dy); return [p, [p[0] + b[0] - a[0], p[1] + b[1] - a[1]]]; };
    await g.drag(...await by('d', 1000, 0), async () => { const s = await g.say(); assert(/^bal saroktól [12],\d\d m ?jobb saroktól [12],\d\d m$/.test(s), s); assert.strictEqual((await page.locator('.hd-ink .size').count()), 2); assert.deepStrictEqual(await h.plan(), start); assert.strictEqual(await page.locator('.labels .hf-gone').count(), 1); }, HOLD); let f = await one('d'); assert(Math.abs(f.at - 2000) <= 60 && f.at % 50 === 0, String(f.at)); assert(!await h.sheet()); assert.deepStrictEqual([f.wall, f.height, f.count], ['a1', 300, 1]);
    await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page), 'egy húzás egy lépés');
    // a másik szerelvény fölé: pontosan ugyanoda
    await g.drag(...await by('d', 2110, 0), async () => assert(await page.locator('.hd-ink .snap').count()), HOLD); assert.strictEqual((await one('d')).at, 3130); await h.act('undo');
    // másik falra, másik szobába
    await g.drag(await S('d'), await g.at(3900, 1500), null, HOLD); f = await one('d'); assert.deepStrictEqual([f.room, f.wall], ['a', 'a2']); await g.drag(await S('d'), await g.at(5500, 2930), null, HOLD); f = await one('d'); assert.deepStrictEqual([f.room, f.wall, f.on, f.height], ['b', 'b3', 'fal', 300]); await h.act('undo'); await h.act('undo');
    // a lámpa a mennyezetről a falra is; ott a magasságát kérdezi
    await g.drag(...await by('l', 1000, 500), async () => assert((await g.say()).includes('faltól')), HOLD); f = await one('l'); assert.strictEqual(f.x, 2000, 'a szoba közepéhez igazodik'); assert(Math.abs(f.y - 2000) <= 60); await g.drag(await S('l'), await g.at(3990, 2000), null, HOLD); f = await one('l'); assert.deepStrictEqual([f.on, f.wall, f.height, 'x' in f], ['fal', 'a2', null, false]); await h.act('undo'); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
    // ajtóba húzva már közben jelez
    await g.drag(await S('d'), await g.at(3050, 2990), async () => { assert((await g.say()).includes('ajtóba esik'), await g.say()); assert.strictEqual(await page.locator('.hd-ink .hf-sym.bad').count(), 1); }, HOLD); assert.strictEqual((await one('d')).wall, 'a3'); assert((await h.todos()).some(t => /^Dugalj, Nappali – Egy ajtóba esik/.test(t))); assert.strictEqual(await page.locator('.home-plan .hf-sym.bad').count(), 1); await h.act('undo');
    // a szobával együtt mozog
    await villany(h, page); await h.act('snap'); await g.drag(...await by('d', 733, 0), null, HOLD); assert.strictEqual((await one('d')).at % 10, 0); await h.act('undo'); await h.act('snap'); await g.drag(await g.at(2600, 1800), await g.at(2600, 1300), null, HOLD); assert.deepStrictEqual(await fits(h), start.home.fittings); assert((await g.home()).rooms[0].at.y < -300); await h.act('undo'); assert.deepStrictEqual(await g.home(), start.home);
    // szobamásolás: a szerelvények is, falttörléskor üzenet
    await h.room(0); await h.act('roomcopy'); assert.strictEqual((await fits(h)).length, 6); await h.act('undo'); await h.room(0); if (await page.locator('#sheet .wall').count() === 0) await h.act('roommode'); await h.wall(0); await h.act('walldel'); assert((await page.locator('#toast').innerText()).includes('vele együtt: 1 dugalj, 1 kapcsoló')); assert.deepStrictEqual((await fits(h)).map(f => f.id), ['l']); await h.act('undo'); assert.deepStrictEqual(await g.home(), start.home);
  });

  await t('nyomvonal, telefon: szerelvény, fal és szoba törlésekor az üzenet a megszűnő csöveket is megmondja, visszavonható; falhossz átírásakor a sarokpont a sarokban marad', PHONE, 'lakas1f', async (h, page) => {
    const F = (id, kind, wall, at, height, x) => ({ id, kind, ...x, room: wall[0], on: 'fal', wall, at, height, name: '', circuit: null }), home = { ...FROOMS(), fittings: [F('e', 'eloszto', 'a1', 500, 1500), F('d', 'dugalj', 'a1', 2500, 300, { count: 1 }), F('k', 'kapcsolo', 'a2', 1000, 1100), F('g', 'dugalj', 'b2', 1000, 300, { count: 1 })] }, len = home.rooms[0].walls[0].len;
    home.pipes = [{ id: 'p1', a: 'e', b: 'd', runs: [{ on: 'aljzat', pts: [] }] }, { id: 'p2', a: 'd', b: 'k', runs: [{ on: 'fal', pts: [{ id: 'c', room: 'a', wall: 'a1', at: len, height: 300 }, { id: 'c2', room: 'a', wall: 'a2', at: 1000, height: 300 }] }] }, { id: 'p3', a: 'k', b: 'g', runs: [{ on: 'aljzat', pts: [{ id: 'c3', room: 'b', x: 500, y: 500 }] }] }];
    await h.put(home); await h.tab('Lakás'); const pipes = async () => (await h.plan()).home.pipes, ids = async () => (await pipes()).map(c => c.id).join(), toast = () => page.locator('#toast').innerText(); assert.deepStrictEqual(await pipes(), home.pipes);
    await h.room(0); await h.press(page.locator('#sheet [data-tab="fits"]')); await h.settle(); await h.press(page.locator('#sheet .op-row').nth(1)); await h.settle(); await h.act('ftdel'); assert((await toast()).includes('Dugalj törölve, vele együtt: 2 cső (Elosztószekrény – Dugalj; Dugalj – Egypólusú kapcsoló)'), await toast()); assert.strictEqual(await ids(), 'p3'); await h.act('undo'); assert.deepStrictEqual(await pipes(), home.pipes);
    const box = await page.locator('#toast').boundingBox(); assert(!box || box.x >= 0 && box.x + box.width <= 390);
    await h.room(1); await h.act('roomdel'); assert((await toast()).includes('1 dugalj, 1 cső (Egypólusú kapcsoló (Nappali) – Dugalj (Háló))'), await toast()); assert.strictEqual(await ids(), 'p1,p2'); await h.act('undo');
    await h.room(0); if (await page.locator('#sheet .wall').count() === 0) await h.act('roommode'); await h.wall(1); await h.act('walldel'); assert((await toast()).includes('1 kapcsoló, 2 cső ('), await toast()); assert.strictEqual(await ids(), 'p1'); await h.act('undo'); assert.deepStrictEqual((await h.plan()).home.pipes, home.pipes);
    await h.room(0); await h.act('roomcopy'); assert.strictEqual((await pipes()).length, 4); await h.act('undo');
    await h.room(0); if (await page.locator('#sheet .wall').count()) await h.act('roommode'); await page.fill('#sheet [data-key="room:length"]', '4,6'); await page.locator('#sheet [data-key="room:length"]').blur(); await h.settle(); assert.strictEqual((await h.plan()).home.rooms[0].walls[0].len, 4600); assert.strictEqual((await pipes())[1].runs[0].pts[0].at, 4600); assert(!(await toast()).includes('Figyelem'), await toast()); await h.act('undo'); assert.deepStrictEqual((await h.plan()).home.pipes, home.pipes);
  });

  // ---- Nyomvonal rajzolása ----
  // Elosztó a nappali bal felén, dugaljak sorban, kapcsoló az ajtó mellett, mennyezeti lámpa; a háló a szomszéd szoba. Az ajtó a nappali alsó falán: x = 2600–3500
  const PF = (id, kind, wall, at, height) => ({ id, kind, ...(kind === 'dugalj' ? { count: 1 } : {}), room: wall[0], on: 'fal', wall, at, height, name: '', circuit: null });
  const PHOME = (pipes, x = {}) => ({ ...FROOMS(), fittings: [PF('e', 'eloszto', 'a4', 1500, 1500), PF('d1', 'dugalj', 'a2', 1500, 300), PF('d2', 'dugalj', 'a2', 500, 300), PF('d3', 'dugalj', 'a3', 400, 300), PF('g', 'dugalj', 'b2', 1500, 300), { id: 'l', kind: 'lampa', room: 'a', on: 'mennyezet', x: 2000, y: 800, name: '', circuit: null }], ...(pipes ? { pipes } : {}), ...x });
  const PXY = { e: [10, 1500], d1: [3990, 1500], d2: [3990, 500], d3: [3600, 2990], g: [7110, 1500], l: [2000, 800] }, bare = r => r.runs.map(x => [x.on, ...x.pts.map(q => q.wall ? [q.wall, q.at, q.height] : [q.room, q.x, q.y])]);
  const cso = async (h, page, g, on) => { await villany(h, page); await g.tool('cso'); if (on) await surfOf(h, page, on); }, surfOf = async (h, page, on) => { await h.press(page.locator('[data-act="hpon"][data-v="' + on + '"]')); await h.settle(); };
  // A fali cső magassága: 'alatt' (alap: a mennyezet alatt), 'padlo', 'szomszed' (a szomszédos szerelvényén, ahogy a 12/b. feladat előtt volt)
  const liftOf = async (h, page, ref) => { await h.press(page.locator('[data-act="hplift"][data-v="' + ref + '"]')); await h.settle(); };
  const pipesOf = async h => (await h.plan()).home.pipes || [], hit = async (g, ...ids) => { for (const id of ids) await g.tap(await g.at(...(Array.isArray(id) ? id : PXY[id]))); }, toastOf = page => page.locator('#toast').innerText();
  const near = (a, b, tol, m) => assert(Math.abs(a - b) <= tol, (m || '') + ' ' + a + ' ~ ' + b);

  for (const [label, device] of ALL) await t('nyomvonal rajzolása, ' + label + ': szerelvényről szerelvényre, töréspontokkal; közben látszik a hossz, a félkész cső nincs a tervben; a végén mentődik és visszavonható', device, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const g = await pen(h, page, device), start = await h.plan(); await cso(h, page, g, 'aljzat'); await tidy(page, 'Cső eszköz'); if (label === 'kis telefon') { // két ujjal a nappalira nagyítva: kis nagyításnál a szerelvény elveszi a mellette lévő helyet
      const [x, y] = await g.at(2000, 1500); await g.T('touchStart', [x - 30, y]); await g.T('touchStart', [x - 30, y], [x + 30, y]); for (let i = 1; i <= 6; i++) await g.T('touchMove', [x - 30 + (160 - 56 - x + 30) * i / 6, y + (372 - y) * i / 6], [x + 30 + (160 + 56 - x - 30) * i / 6, y + (372 - y) * i / 6]); await g.T('touchEnd'); await h.settle();
    }
    await hit(g, [1500, 2000]); assert((await toastOf(page)).includes('ahonnan a cső indul')); assert.deepStrictEqual(await h.plan(), start); await hit(g, 'e'); assert((await g.say()).includes('Elosztószekrény')); await tidy(page, 'elindítva'); assert.strictEqual(await page.locator('.hp-ring').count(), 1);
    await hit(g, [1000, 1500]); assert(/^Eddig \d,\d\d m/.test(await g.say()), await g.say()); await g.drag(await g.at(1000, 1700), await g.at(1015, 2400), async () => { assert(/^3,4\d m \+0,9\d m aljzatban|^3,5\d m \+[01],\d\d m aljzatban/.test(await g.say()), await g.say()); assert(await page.locator('.hd-ink .snap').count(), 'segédvonal'); assert.deepStrictEqual(await h.plan(), start); });
    await hit(g, [3000, 2400]); assert.strictEqual(await page.locator('.hd-ink .hp-dot').count(), 3); assert.deepStrictEqual(await h.plan(), start, 'a tervbe csak készen kerül'); await tidy(page, 'félkész'); await h.act('hpback'); assert.strictEqual(await page.locator('.hd-ink .hp-dot').count(), 2); await hit(g, [3000, 2400], 'd1');
    const [p] = await pipesOf(h); assert.deepStrictEqual([p.a, p.b, p.runs.length, p.runs[0].on, p.runs[0].pts.length], ['e', 'd1', 1, 'aljzat', 4]); const q = p.runs[0].pts; assert.strictEqual(q[0].y, 1500, 'derékszög a kezdethez'); assert.strictEqual(q[0].x, q[1].x); assert.strictEqual(q[1].y, q[2].y); assert.deepStrictEqual([q[3].x, q[3].y], [q[2].x, 1500], 'a dugaljhoz 90 fokos töréssel'); assert.strictEqual(p.way, 'derek'); assert(q.every(v => v.room === 'a'));
    assert(/^Kész: \d+,\d\d m/.test(await g.say()), await g.say()); await h.act('hpdone'); assert.strictEqual(await page.locator('.hd-ink > *').count(), 0); assert.strictEqual(await page.locator('.hp-pipes .hp-line.hp-aljzat').count(), 1); await tidy(page, 'kész'); if (label === 'kis telefon') await h.act('planfit'); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []);
    await h.act('undo'); assert.deepStrictEqual((await h.plan()).home, start.home); await h.act('redo'); await page.reload(); await page.waitForSelector('.hp-line'); assert.deepStrictEqual(await pipesOf(h), [p]);
  });

  await t('nyomvonal rajzolása, telefon: felületváltás közben, falon a sarokpont magától; felfűzés; mennyezeti lámpához födémben; másik szobába; igazodás kikapcsolva', PHONE, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const g = await pen(h, page, PHONE); await cso(h, page, g, 'fal'); await liftOf(h, page, 'szomszed'); await h.press(page.locator('[data-act="hpbore"][data-v="20"]')); await h.settle(); // mérettel, hogy a teendőkben csak az útvonal hibája lehessen
    // d1 → d2 egy falon, onnan rögtön tovább a sarkon át a lámpáig, a lámpától a födémben a hálóba
    await hit(g, 'd1', 'd2'); assert.deepStrictEqual((await pipesOf(h)).map(c => [c.a, c.b, bare(c)]), [['d1', 'd2', [['fal']]]]); await hit(g, [3000, 15]); await surfOf(h, page, 'fodem'); await hit(g, 'l', 'g'); let l = await pipesOf(h); assert.deepStrictEqual(l.map(c => c.a + c.b), ['d1d2', 'd2l', 'lg']);
    const r = bare(l[1]); assert.deepStrictEqual([r[0][0], r[0][1], r[1][0], r[1].length], ['fal', ['a2', 0, 300], 'fodem', 2]); assert.deepStrictEqual([r[0][2][0], r[0][2][2]], ['a1', 300]); near(r[0][2][1], 3000, 60); near(r[1][1][1], 3000, 60); assert.strictEqual(r[1][1][2], 800, 'a födémben 90 fokos töréssel'); assert.deepStrictEqual(bare(l[2]).map(x => [x[0], x.length]), [['fodem', 2]]); assert.deepStrictEqual(await h.todos(), []);
    // szobán belüli pont ahhoz a szobához tartozik, amelyikben van
    await hit(g, [5600, 2400]); await h.act('hpback'); await hit(g, [5600, 2400], 'e'); l = await pipesOf(h); { const q = l[3].runs[0].pts.find(v => Math.abs(v.y - 2400) <= 60 && Math.abs(v.x - (5600 - 4120)) <= 60); assert.strictEqual(q.room, 'b'); } await h.act('hpdone');
    // a falban megadott magasságon: függőlegesen fel és le
    await surfOf(h, page, 'fal'); await liftOf(h, page, 'szomszed'); await hit(g, 'e'); const f = page.locator('[data-key="room:hp:run"]'); assert.strictEqual(await f.inputValue(), '150'); await f.fill('230'); await f.blur(); await h.settle(); await tidy(page, 'magasság'); await hit(g, [2000, 2990]); assert((await g.say()).includes('Eddig')); await hit(g, 'd3'); l = await pipesOf(h); const w = bare(l[4])[0]; assert.deepStrictEqual([w[1], w[2], w[w.length - 1]], [['a4', 1500, 2300], ['a4', 0, 2300], ['a3', 400, 2300]]); assert.deepStrictEqual(await h.todos(), [], 'az ajtó fölött megy'); await h.act('hpdone');
    // igazodás nélkül ott marad, ahová tették
    await h.act('snap'); await surfOf(h, page, 'aljzat'); await h.press(page.locator('[data-act="hpfloor"][data-v="egyenes"]')); await h.settle(); await hit(g, 'e', [1030, 1560], 'd1'); l = await pipesOf(h); const z = l[5].runs[0].pts[0]; near(z.x, 1030, 15); near(z.y, 1560, 15); assert.notStrictEqual(z.y, 1500);
  });

  await t('nyomvonal rajzolása, telefon: félbehagyva nem marad a tervben, és szól; eszközváltás után folytatható; a visszavonás a félkész csőre és a kész szakaszra is jó', PHONE, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const g = await pen(h, page, PHONE), start = await h.plan(); await cso(h, page, g, 'aljzat'); await hit(g, 'e', [1500, 2200]); await g.tool('select'); assert((await toastOf(page)).includes('nincs a tervben')); assert.strictEqual(await page.locator('.hd-ink > *').count(), 0); assert.deepStrictEqual(await h.plan(), start);
    await g.tool('cso'); assert.strictEqual(await page.locator('.hd-ink .hp-dot').count(), 2); await h.act('hpdone'); assert((await toastOf(page)).includes('nem került a tervbe')); assert.deepStrictEqual(await h.plan(), start); assert.strictEqual(await page.locator('.hd-ink > *').count(), 0); await g.tool('select'); await g.tool('cso');
    // kész szakasz után a visszavétel az egészet, majd a pontokat
    await hit(g, 'e', [1500, 2200], 'd1'); assert.strictEqual((await pipesOf(h)).length, 1); await hit(g, [3000, 2200]); await h.act('undo'); assert.strictEqual((await pipesOf(h)).length, 1, 'előbb a félkész pont'); await h.act('undo'); assert.strictEqual((await pipesOf(h)).length, 0); assert.strictEqual(await page.locator('.hd-ink .hp-dot').count(), 2, 'az eleje megmaradt'); await hit(g, 'd2'); assert.deepStrictEqual((await pipesOf(h)).map(c => c.a + c.b), ['ed2']); await h.act('hpback'); assert.strictEqual((await pipesOf(h)).length, 0); await h.act('hpback'); await h.act('hpback'); assert.strictEqual(await page.locator('[data-act="hpback"]').count(), 0);
    // a kiindulóponthoz nem térhet vissza; két ujjal közben is nagyítható
    await hit(g, 'e', [1500, 2200], 'e'); assert.strictEqual((await pipesOf(h)).length, 0); const v = await g.view(); await g.T('touchStart', [130, 480]); await g.T('touchStart', [130, 480], [230, 480]); for (let i = 1; i <= 5; i++) await g.T('touchMove', [130 - i * 8, 480], [230 + i * 8, 480]); await g.T('touchEnd'); await h.settle(); assert((await g.view())[0] > v[0] * 1.5); assert.strictEqual(await page.locator('.hd-ink .hp-dot').count(), 2);
    await h.tab('Szekrény'); assert((await toastOf(page)).includes('nincs a tervben')); await h.tab('Lakás'); assert.strictEqual(await page.locator('.hd-ink .hp-dot').count(), 2);
  });

  const P1 = () => [{ id: 'p1', a: 'e', b: 'd1', runs: [{ on: 'aljzat', pts: [{ id: 'q1', room: 'a', x: 1000, y: 1500 }, { id: 'q2', room: 'a', x: 1000, y: 2300 }, { id: 'q3', room: 'a', x: 3000, y: 2300 }] }] }];
  for (const [label, device] of SIZES) await t('nyomvonal szerkesztése, ' + label + ': a lapja, a pont húzható, törölhető, beszúrható, másik felületre tehető; a szerelvény elsőbbséget kap; törlés', device, 'lakas1f', async (h, page) => {
    await h.put(PHOME(P1())); await h.tab('Lakás'); const g = await pen(h, page, device), start = await h.plan(), pts = async () => (await pipesOf(h))[0].runs.flatMap(r => r.pts); await villany(h, page);
    await hit(g, 'd1'); assert.strictEqual(await h.title(), 'Dugalj – Nappali', 'a szerelvény nyer'); await g.close(); await hit(g, [2000, 2300]); assert((await h.title()).startsWith('Cső · ')); const text = await page.locator('#sheet').innerText(); assert(text.includes('Elosztószekrény – Dugalj') && /Fal\s*1,80 m/.test(text) && /Aljzat/.test(text), text); await tidy(page, 'cső lapja'); assert.strictEqual(await page.locator('.hp-pipes .hp-dot').count(), 3); const m = await rectOf(page, '.hp-mark'), d = await rectOf(page, '#sheet'); assert(m.b <= d.t || m.r <= d.l || m.l >= d.r, 'a lap nem takarja a helyet');
    await h.act('hpadd'); let l = await pts(); assert.strictEqual(l.length, 4); near(l[2].x, 2000, 15); assert.strictEqual(l[2].y, 2300); await tidy(page, 'pont'); assert.strictEqual(await page.locator('.hp-dot.on').count(), 1); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
    // a nyitott cső pontja rögtön húzható, a derékszöghöz igazodva
    await g.close(); await hit(g, [2000, 2300]); await g.drag(await g.at(3000, 2300), await g.at(3300, 2700), async () => { assert.deepStrictEqual(await h.plan(), start); assert(/m aljzatban$/.test(await g.say()), await g.say()); }); l = await pts(); near(l[2].x, 3300, 60); near(l[2].y, 2700, 60); assert.strictEqual(l.length, 3); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page), 'egy húzás egy lépés');
    // kijelölés és törlés
    if (!await h.sheet()) await hit(g, [2000, 2300]); await hit(g, [1000, 2300]); assert.strictEqual(await page.locator('.hp-dot.on').count(), 1); await h.press(page.locator('#sheet [data-key="room:hp:on"][data-val="fal"]')); await h.settle(); assert.deepStrictEqual(bare((await pipesOf(h))[0]).map(r => r[0]), ['aljzat', 'fal', 'aljzat']); assert.strictEqual(await page.locator('#sheet [data-key="room:hp:height"]').count(), 1); await tidy(page, 'fali pont'); await g.field('room:hp:height', '1,1'); assert(await page.locator('#sheet .room-bad').count()); await g.field('room:hp:height', '110'); assert.strictEqual((await pipesOf(h))[0].runs[1].pts[0].height, 1100); await h.act('hpptdel'); assert.deepStrictEqual((await pts()).map(q => q.id), ['q1', 'q3']);
    // nyomva tartva a zárt cső egyenes része is arrébb tolható, új pont nélkül, a két vége vele megy
    await g.close(); await h.put(PHOME(P1())); await page.waitForSelector('.hp-line'); await villany(h, page); await g.drag(await g.at(2000, 2300), await g.at(2000, 2700), null, 480); l = await pts(); assert.deepStrictEqual(l.map(q => q.id), ['q1', 'q2', 'q3']); near(l[1].y, 2700, 60); assert.deepStrictEqual([l[0].y, l[1].x, l[2].x, l[2].y], [1500, 1000, 3000, l[1].y]); await h.act('undo'); assert.deepStrictEqual((await h.plan()).home, start.home);
    await hit(g, [2000, 2300]); await h.act('hpdel'); assert.deepStrictEqual(await pipesOf(h), []); assert(!await h.sheet()); assert((await toastOf(page)).includes('Cső törölve')); await h.act('undo'); assert.deepStrictEqual((await h.plan()).home, start.home);
  });

  await t('nyomvonal, telefon: a három felület színe és vonala is más, külön ki-be kapcsolható; a szobanév olvasható marad; az Építés eszközeinél a fal az első', PHONE, 'lakas1f', async (h, page) => {
    const p = P1(); p.push({ id: 'p2', a: 'd1', b: 'd2', runs: [{ on: 'fal', pts: [] }] }, { id: 'p3', a: 'e', b: 'l', runs: [{ on: 'fodem', pts: [] }] }); p[0].runs[0].pts = [{ id: 'q', room: 'a', x: 2000, y: 1500 }]; await h.put(PHOME(p)); await h.tab('Lakás'); const g = await pen(h, page, PHONE), start = await h.plan();
    const style = k => page.$eval('.hp-pipes .hp-line.hp-' + k, e => { const s = getComputedStyle(e); return [s.stroke, s.strokeDasharray]; }), all = [await style('fal'), await style('aljzat'), await style('fodem')]; for (const i of [0, 1]) assert.strictEqual(new Set(all.map(x => x[i])).size, 3, JSON.stringify(all));
    const L = await page.$$eval('.home-plan .n1', n => n.map(e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; })), y = (await g.at(0, 1500))[1]; assert(L.every(b => b[0] > 210 || b[3] < y || b[1] > y), 'a név nem a csövön: ' + JSON.stringify([L, y])); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []);
    await hit(g, [3990, 1000]); assert(!(await h.title()).startsWith('Cső'), 'Építésnél a falra új ajtó tehető'); await g.close(); await villany(h, page); await tidy(page, 'kapcsolók'); await hit(g, [3990, 1000]); assert((await h.title()).startsWith('Cső · 1,00 m')); await g.close();
    for (const k of ['fal', 'aljzat', 'fodem']) { const b = page.locator('[data-act="hpshow"][data-v="' + k + '"]'); await h.press(b); await h.settle(); assert.strictEqual(await b.getAttribute('aria-checked'), 'false'); assert.strictEqual(await page.locator('.hp-pipes .hp-line.hp-' + k).count(), 0); } assert.strictEqual(await page.locator('.hp-pipes .hp-line').count(), 0); await hit(g, [3990, 1000]); assert(!(await h.title()).startsWith('Cső'), 'ami nem látszik, nem fogható meg'); await g.close(); await h.press(page.locator('[data-act="hpshow"][data-v="fal"]')); await h.settle(); assert.strictEqual(await page.locator('.hp-pipes .hp-line').count(), 1); assert.deepStrictEqual(await h.plan(), start, 'a terv nem változik');
    await g.tool('cso'); await surfOf(h, page, 'fodem'); assert.strictEqual(await page.locator('.hp-line.hp-fodem').count(), 2, 'a választott felület mindig látszik');
  });

  await t('nyomvonal, telefon: ajtón átmenő fali cső, hiányzó magasság, másik falra húzott szerelvény: jel a rajzon és a teendők között, de megmarad; a mélység átírható', PHONE, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const g = await pen(h, page, PHONE); await cso(h, page, g, 'fal'); await liftOf(h, page, 'szomszed'); await h.press(page.locator('[data-act="hpbore"][data-v="20"]')); await h.settle(); const door = [3050, 3000]; // mérettel: a teendőkben csak az útvonal hibája lehet
    await hit(g, 'd3', [1000, 2990]); assert((await page.locator('.hd-ink').count())); await h.act('hpback'); await g.drag(await g.at(2300, 2990), await g.at(1000, 2990), async () => assert((await g.say()).includes('ajtón megy át'), await g.say())); await hit(g, 'e'); await page.waitForTimeout(30); assert((await toastOf(page)).includes('Figyelem! Cső')); await h.act('hpdone'); assert.strictEqual((await pipesOf(h)).length, 1, 'nem tiltja');
    const at = await rectOf(page, '.hp-warn.error'), q = await g.at(...door); near((at.l + at.r) / 2, q[0], 60); const td = await h.todos(); assert(td.length === 1 && td[0].startsWith('Cső, Dugalj – Elosztószekrény') && td[0].includes('ajtón megy át'), td.join()); await h.press((await h.todo()).first()); await h.settle(); assert((await h.title()).startsWith('Cső · ')); assert((await page.locator('#sheet .issue').innerText()).includes('ajtón megy át')); await tidy(page, 'figyelmeztetés'); await g.close();
    // hiányzó magasság a falon
    await h.put(PHOME([{ id: 'p', a: 'e', b: 'd3', size: 20, runs: [{ on: 'aljzat', pts: [] }, { on: 'fal', pts: [{ id: 'w', room: 'a', wall: 'a3', at: 1800, height: null }] }, { on: 'aljzat', pts: [] }] }])); await page.waitForSelector('.hp-warn.warn'); await h.press((await h.todo()).first()); await h.settle(); assert.strictEqual(await page.locator('#sheet .lenf.need').count(), 1); assert((await h.title()).includes('?')); await g.field('room:hp:height', '30'); assert.strictEqual(await page.locator('.hp-warn').count(), 0); await g.close(); assert.deepStrictEqual(await h.todos(), []);
    // a szerelvény másik falra kerül: a cső a falak mentén követi, nem szól
    await h.put(PHOME([{ id: 'p', a: 'd1', b: 'd2', runs: [{ on: 'fal', pts: [] }] }])); await page.waitForSelector('.hp-line', { state: 'attached' }); const pipes = await pipesOf(h); await villany(h, page); await g.drag(await g.at(3930, 500), await g.at(1000, 40), null, 480); assert.strictEqual((await fits(h))[2].wall, 'a1'); { const r = bare((await pipesOf(h))[0]); assert.deepStrictEqual(r, [['fal', ['a2', 0, 300]]], 'a sarkon át'); } assert.strictEqual(await page.locator('.hp-warn.error').count(), 0); assert.strictEqual(await page.locator('.hp-line.hp-gap').count(), 0); await h.act('undo'); assert.deepStrictEqual(await pipesOf(h), pipes);
    // ha nem lehet kitalálni, merre menjen (különálló szoba), a cső megmarad, és szól
    { const x = PHOME([{ id: 'p', a: 'd1', b: 'd2', runs: [{ on: 'fal', pts: [] }] }]); x.rooms[1].at.x = 5500; await h.put(x); await page.waitForSelector('.hp-line', { state: 'attached' }); await villany(h, page); await g.drag(await g.at(3930, 500), await g.at(7000, 40), null, 480); assert.strictEqual((await fits(h))[2].wall, 'b1'); await page.waitForTimeout(30); assert((await toastOf(page)).includes('Figyelem! Cső')); assert.deepStrictEqual(await pipesOf(h), pipes); assert.strictEqual(await page.locator('.hp-warn.error').count(), 1); assert.strictEqual(await page.locator('.hp-line.hp-gap').count(), 1); assert((await h.todos()).join().includes('nem egy falon')); }
    await h.act('ftheights'); assert((await page.locator('#sheet').innerText()).includes('alapérték')); assert(!/javas/.test(await page.locator('#sheet').innerText())); await tidy(page, 'mélységek'); await g.field('room:hp:depth:aljzat', 'sok'); assert(await page.locator('#sheet .room-bad').count()); await g.field('room:hp:depth:aljzat', '6'); assert.deepStrictEqual((await g.home()).depths, { aljzat: 60 }); await g.field('room:hp:depth:aljzat', ''); assert.strictEqual((await g.home()).depths, undefined);
  });

  // ---- A fali cső magassága és a csövek 3D-ben ----
  for (const [label, device] of ALL) await t('fali cső magassága, ' + label + ': alapból 30 cm-rel a mennyezet alatt, a két végén függőlegesen; rajzoláskor és utólag is átírható', device, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const g = await pen(h, page, device), at = (w, a, z) => [w, a, z], one = async (i = 0) => bare((await pipesOf(h))[i])[0].slice(1), run = page.locator('[data-key="room:hp:run"]'), type = async v => { await run.fill(v); await run.blur(); await h.settle(); };
    await cso(h, page, g, 'fal'); await tidy(page, 'magasság sora'); assert.deepStrictEqual([await page.locator('[data-act="hplift"][aria-checked="true"]').getAttribute('data-v'), await run.inputValue()], ['alatt', '30']); { const b = await rectOf(page, '.home-plan .geo'), s = await rectOf(page, '.hm-stage'); if (label !== 'fektetett telefon') assert(b.t >= s.t - 1 && b.b <= s.b + 1, 'a rajz a kisebb helyre is kifér'); }
    if (/kis|fektetett/.test(label)) return; // a rajzolás itt nagyítást kér, azt a „nyomvonal rajzolása” nézi
    await hit(g, 'd1', 'd2'); assert.deepStrictEqual(await one(), [at('a2', 1500, 2400), at('a2', 500, 2400)]); await type('60'); await hit(g, 'd1'); assert.deepStrictEqual(await one(1), [at('a2', 500, 2100), at('a2', 1500, 2100)]); await h.act('hpdone'); assert.strictEqual(await run.inputValue(), '30', 'a következő cső újra az alapértéken');
    await liftOf(h, page, 'padlo'); assert.strictEqual(await run.inputValue(), ''); await hit(g, 'd1', 'd2'); assert.strictEqual((await pipesOf(h)).length, 2, 'magasság nélkül nem találgat'); assert((await toastOf(page)).includes('Írd be')); await type('200'); await hit(g, 'd2'); assert.deepStrictEqual(await one(2), [at('a2', 1500, 2000), at('a2', 500, 2000)]); await h.act('hpdone');
    await liftOf(h, page, 'szomszed'); await hit(g, 'd1', 'd2'); assert.deepStrictEqual(await one(3), [], 'az eddigi viselkedés'); await h.act('hpdone');
    // utólag, a cső lapján
    await h.put(PHOME([{ id: 'p', a: 'd1', b: 'd2', runs: [{ on: 'fal', pts: [] }] }])); await page.waitForSelector('.hp-line', { state: 'attached' }); const start = await h.plan(); await villany(h, page); await hit(g, [3990, 1000]); const F = page.locator('#sheet [data-key="room:hp:level"]'), ref = async v => { await h.press(page.locator('#sheet [data-key="room:hp:ref"][data-val="' + v + '"]')); await h.settle(); };
    assert.strictEqual(await F.inputValue(), '240'); await ref('padlo'); assert.strictEqual(await F.inputValue(), '30'); assert.deepStrictEqual(await h.plan(), start); await g.field('room:hp:level', '230'); assert.deepStrictEqual(await one(), [at('a2', 1500, 2300), at('a2', 500, 2300)]); await ref('alatt'); assert.strictEqual(await F.inputValue(), '40'); await tidy(page, 'a cső lapja'); assert.strictEqual(await page.locator('#sheet .hseg span').evaluateAll(l => l.filter(e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth).length), 0, 'levágott felirat');
    await g.field('room:hp:level', 'sok'); assert.strictEqual(await page.locator('#sheet .room-bad').count(), 1); await g.field('room:hp:level', '300'); assert((await toastOf(page)).includes('belmagasság')); await g.field('room:hp:level', '50'); assert.strictEqual((await one())[0][2], 2200); await h.act('hpbase'); assert.strictEqual((await one())[0][2], 2400); await h.act('hplevel'); assert.deepStrictEqual(await one(), [], 'vissza a szerelvény magasságára');
    await h.act('undo'); assert.strictEqual((await one())[0][2], 2400); await h.act('undo'); await h.act('undo'); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
  });

  await t('fali cső magassága, telefon: a hiányzó belmagasságot kérdezi; az alapérték tervenként átírható; a belmagasság átírásakor a meglévő cső marad', PHONE, 'lakas1f', async (h, page) => {
    const x = PHOME(); x.rooms[0].height = null; await h.put(x); await h.tab('Lakás'); const g = await pen(h, page, PHONE), one = async i => bare((await pipesOf(h))[i])[0].slice(1).map(q => q[2]); await cso(h, page, g, 'fal'); await hit(g, 'd1'); assert((await g.say()).includes('Hiányzik a belmagasság: Nappali')); await tidy(page, 'kérdezi'); await page.setViewportSize({ width: 320, height: 568 }); await h.settle(); await tidy(page, 'kérdezi, kis telefon'); await page.setViewportSize(PHONE.viewport); await h.settle(); await hit(g, 'd2'); assert.deepStrictEqual(await pipesOf(h), []); assert((await toastOf(page)).includes('Hiányzik a belmagasság'));
    const f = page.locator('[data-key="room:hp:room"]'); await f.fill('260'); await f.blur(); await h.settle(); assert.strictEqual((await g.home()).rooms[0].height, 2600); assert.strictEqual(await f.count(), 0); await hit(g, 'd2'); assert.deepStrictEqual(await one(0), [2300, 2300]); await h.act('hpdone'); await g.tool('select');
    await h.act('ftheights'); assert.strictEqual(await page.locator('[data-key="room:hp:depth:fal"]').inputValue(), '30'); await tidy(page, 'alapértékek'); await g.field('room:hp:depth:fal', '40'); assert.strictEqual((await g.home()).below, 400); assert((await page.locator('#sheet').innerText()).includes('alapérték: 30 cm')); await g.close(); assert.deepStrictEqual(await one(0), [2300, 2300], 'a meglévő marad');
    await g.tool('cso'); await hit(g, 'd1', 'd2'); assert.deepStrictEqual(await one(1), [2200, 2200]); await h.act('hpdone'); const pipes = await pipesOf(h); await h.room(0); await h.fill('Belmagasság', '3'); assert.strictEqual((await g.home()).rooms[0].height, 3000); assert.deepStrictEqual(await pipesOf(h), pipes);
  });

  // ---- Csőméret ----
  const P2 = () => [{ id: 'p1', a: 'e', b: 'd1', runs: [{ on: 'aljzat', pts: [{ id: 'q1', room: 'a', x: 1000, y: 2300 }, { id: 'q2', room: 'a', x: 3000, y: 2300 }] }] }, { id: 'p2', a: 'd1', b: 'd2', runs: [{ on: 'fal', pts: [] }] }, { id: 'p3', a: 'd2', b: 'g', runs: [{ on: 'aljzat', pts: [{ id: 'q3', room: 'b', x: 1500, y: 500 }] }] }, { id: 'p4', a: 'e', b: 'd3', runs: [{ on: 'aljzat', pts: [{ id: 'q4', room: 'a', x: 500, y: 2700 }] }] }];
  const TAG = '.home-plan .hp-tag', sizesOf = async h => (await pipesOf(h)).map(c => c.size), widthAt = (page, id) => page.$eval('.hp-pipes [data-pipe="' + id + '"] .hp-line', e => parseFloat(getComputedStyle(e).strokeWidth));
  // Ahol a sor nem fér ki, a mostani méretre koppintva nyílik
  const boreOf = async (h, page, v) => { const pill = page.locator('.hp-pill:visible'); if (await pill.count()) { await h.press(pill.first()); await h.settle(); } if ([16, 20, 25, 32, 40, 50].includes(v)) { await h.press(page.locator('[data-act="hpbore"][data-v="' + v + '"]')); await h.settle(); } else { const f = page.locator('[data-key="room:hp:bore"]'); await f.fill(String(v)); await f.blur(); await h.settle(); } };
  for (const [label, device] of ALL) await t('csőméret rajzoláskor, ' + label + ': az elsőnél kérdezi, de nem akaszt meg; utána a legutóbbi marad, újratöltés után is; saját méret is írható', device, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const g = await pen(h, page, device), short = /kis|fektetett/.test(label); await cso(h, page, g, 'fal'); await tidy(page, 'kérdezi'); assert.strictEqual(await page.locator('.hp-want:visible').count(), 1); assert.strictEqual(await page.locator('.hp-size [aria-pressed="true"]').count(), 0, 'nincs alapméret');
    const inView = async () => { const b = await rectOf(page, '.hm-bar'), s = await rectOf(page, '.hm'); assert(b.b <= s.b + 1, 'a sáv alja levágva: ' + b.b + ' / ' + s.b); }; await inView();
    if (short) { const s = await rectOf(page, '.hm-stage'); await h.press(page.locator('.hp-pill:visible')); await h.settle(); await tidy(page, 'nyitva'); await inView(); assert.deepStrictEqual(await rectOf(page, '.hm-stage'), s, 'a rajz nem szorul ki'); await h.press(page.locator('[data-act="hpbore"][data-v="25"]')); await h.settle(); assert(await page.locator('.hp-bores').isHidden(), 'választás után bezárul'); assert.strictEqual((await page.locator('.hp-pill:visible').innerText()).replace(/\s/g, ''), '25mm'); await tidy(page, 'választva'); if (/kis|fektetett/.test(label)) return; }
    await surfOf(h, page, 'aljzat'); const first = short ? 25 : undefined; await hit(g, 'e', [1500, 2200], 'd1'); assert.deepStrictEqual(await sizesOf(h), [first], 'méret nélkül is elkészül'); assert(!short === !('size' in (await pipesOf(h))[0]));
    if (!short) { await boreOf(h, page, 20); assert((await toastOf(page)).includes('mérete is 20 mm')); assert.deepStrictEqual(await sizesOf(h), [20], 'a kérdés a most rajzoltra vonatkozott'); await h.act('undo'); assert.deepStrictEqual(await sizesOf(h), [undefined]); await h.act('redo'); assert.strictEqual(await page.locator('.hp-want').count(), 0); }
    // félkész cső közben is váltható; a kész cső a régi méretével marad
    await hit(g, [3000, 2000]); await boreOf(h, page, 32); assert.strictEqual(await page.locator('.hd-ink .hp-dot').count(), 2, 'a pont és a 90 fokos sarka'); await hit(g, 'd2'); await boreOf(h, page, 40); await tidy(page, 'saját'); await hit(g, 'l'); const s0 = short ? 25 : 20; assert.deepStrictEqual(await sizesOf(h), [s0, 32, 40]);
    await boreOf(h, page, '2,5'); assert((await toastOf(page)).includes('milliméterben')); await hit(g, 'd3'); assert.deepStrictEqual(await sizesOf(h), [s0, 32, 40, 40], 'a hibás érték nem változtat'); await h.act('hpdone'); assert.deepStrictEqual((await h.todos()).filter(x => /méret/.test(x)), []);
    await page.reload(); await page.waitForSelector('.hp-line', { state: 'attached' }); await cso(h, page, g, 'aljzat'); await hit(g, 'e', 'd3'); assert.strictEqual((await sizesOf(h))[4], 40, 'a legutóbbi marad'); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []);
  });

  for (const [label, device] of ALL) await t('csőméret a cső lapján, ' + label + ': egy koppintás, saját méret, törlés; a kapcsolódó csövekre is; a teendők jelzik, nem hibaként; a régi cső nem változik', device, 'lakas1f', async (h, page) => {
    await h.put(PHOME(P2())); await h.tab('Lakás'); const g = await pen(h, page, device), start = await h.plan(), one = async () => (await sizesOf(h)).map(v => v || 0), press = async (a, v) => { await h.press(page.locator('#sheet [data-act="' + a + '"]' + (v ? '[data-v="' + v + '"]' : ''))); await h.settle(); };
    assert.strictEqual(await page.locator(TAG).count(), 0); assert.strictEqual(await widthAt(page, 'p1'), 3, 'méret nélkül a szokásos vonal'); let td = await h.todos(); assert.deepStrictEqual(td, ['Csőméret, 4 cső – Nincs megadva a mérete. Az elsőt nyitja meg.']); assert.strictEqual(await page.locator('.hm-todo').innerText().then(x => x.trim()), '1 hiányzó adat'); assert.deepStrictEqual(await h.plan(), start);
    await h.press((await h.todo()).first()); await h.settle(); assert((await h.title()).startsWith('Cső · ')); assert((await page.locator('#sheet').innerText()).includes('nincs megadva')); await tidy(page, 'méret nélkül'); assert.strictEqual(await page.locator('#sheet [data-act="hpspread"]').count(), 0);
    await press('hpsize', 32); assert.deepStrictEqual(await one(), [32, 0, 0, 0]); assert(await widthAt(page, 'p1') > 4); await tidy(page, 'megadva'); await press('hpsize', 16); assert(await widthAt(page, 'p1') < 3); await g.field('room:hp:size', '40'); assert.deepStrictEqual(await one(), [40, 0, 0, 0]); await g.field('room:hp:size', '1000'); assert.strictEqual(await page.locator('#sheet .room-bad').count(), 1); assert.deepStrictEqual(await one(), [40, 0, 0, 0]); await tidy(page, 'hibás'); await g.field('room:hp:size', ''); assert(!('size' in (await pipesOf(h))[0]), 'üresen: nincs megadva');
    await press('hpsize', 20); const was = await h.plan(); await press('hpspread'); assert.deepStrictEqual(await one(), [20, 20, 20, 0], 'az elosztó másik köre marad'); assert.strictEqual(await page.locator('#sheet [data-act="hpspread"]').count(), 0); assert((await toastOf(page)).includes('2 cső mérete 20 mm')); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was, 'egy lépés'); await g.close(); td = await h.todos(); assert.deepStrictEqual(td, ['Csőméret, 3 cső – Nincs megadva a mérete. Az elsőt nyitja meg.']);
    for (let i = 0; i < 5; i++) await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
  });

  for (const [label, device] of ALL) await t('csőméret leolvasható, ' + label + ': az alaprajzon és 3D-ben, a nevek és méretek takarása nélkül; a cső ugyanúgy megfogható', device, 'lakas1f', async (h, page) => {
    const p = P2(); [16, 20, 25, 32].forEach((v, i) => { p[i].size = v; }); await h.put(PHOME(p)); await h.tab('Lakás'); await page.waitForSelector('.hp-line', { state: 'attached' }); const g = await pen(h, page, device); await villany(h, page);
    if (label !== 'kis telefon') { assert.deepStrictEqual((await page.locator(TAG).allTextContents()).sort(), ['16', '20', '25', '32']); }
    const clash = () => page.evaluate(() => { const R = e => e.getBoundingClientRect(), all = [...document.querySelectorAll('.home-plan .n1, .home-plan .n2, .home-plan .dim text, .home-plan .hf-sym > g')].map(R); return [...document.querySelectorAll('.home-plan .hp-tag')].filter(e => { const b = R(e); return all.some(a => a.left < b.right - 1.5 && b.left < a.right - 1.5 && a.top < b.bottom - 1.5 && b.top < a.bottom - 1.5); }).map(e => e.textContent); });
    assert.deepStrictEqual(await clash(), []); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []); const names = (await h.labels('.home-plan')).names; assert(names.includes('Nappali') || label === 'kis telefon');
    // a feliratra koppintva is a cső nyílik; húzáskor a felirat nem marad ott
    if (label !== 'kis telefon') { const b = await rectOf(page, TAG + '[data-pipe="p1"]'); await g.tap([(b.l + b.r) / 2, (b.t + b.b) / 2]); assert((await h.title()).startsWith('Cső · ')); assert.strictEqual(await page.locator('#sheet .hp-size [aria-pressed="true"]').innerText(), '16'); assert.deepStrictEqual(await clash(), []); await g.close(); await g.drag(await g.at(2000, 2300), await g.at(2000, 2700), async () => assert.strictEqual(await page.locator(TAG + '[data-pipe="p1"]:visible').count(), 0), 480); assert.strictEqual((await pipesOf(h))[0].size, 16); await h.act('undo'); }
    await h.press(page.locator('[data-act="hpshow"][data-v="aljzat"]')); await h.settle(); assert(!(await page.locator(TAG).allTextContents()).some(x => x !== '20')); await h.press(page.locator('[data-act="hpshow"][data-v="aljzat"]')); await h.settle();
    await h.go('3d'); await rest(page); await tidy3(page, 'méretekkel'); const seen3 = () => page.$$eval('.h3-bore', l => l.filter(e => getComputedStyle(e).visibility !== 'hidden').map(e => { const b = e.getBoundingClientRect(); return [e.textContent, e.getAttribute('data-on'), b.left, b.top, b.right, b.bottom]; })); let l = await seen3(); assert(l.length >= (label === 'kis telefon' || label === 'fektetett telefon' ? 1 : 3), JSON.stringify(l));
    const nm = await page.$$eval('.h3-names .nm', l => l.map(e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; })); l.concat(nm.map(b => ['', '', ...b])).forEach((a, i, all) => all.slice(i + 1).forEach(b => assert(!(a[2] < b[4] && b[2] < a[4] && a[3] < b[5] && b[3] < a[5]), 'egymáson: ' + a + ' | ' + b)));
    await h.press(page.locator('.hm-bar [data-act="hpshow"][data-v="aljzat"]')); await rest(page); assert((await seen3()).every(x => x[1] === 'fal'));
  });

  // ---- Vezetékek a csőben ----
  for (const [label, device] of [['iPad tollal', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }], ['telefon ujjal', PHONE]]) await t('vezetékek a csőben, ' + label + ': 3 db 2,5-ös három érintés; felirat, telítettség, nagyobb cső, javaslat; mind külön visszavonható', device, 'lakas1f', async (h, page) => {
    const shut = async () => { if (pencl) await pencl.rest(); await g.close(); }; const p0 = P2(); p0[0].size = 16; p0[1].size = 25; p0[2].size = 63; p0[3].size = 20; await h.put(PHOME(p0)); await h.tab('Lakás'); await page.waitForSelector('.hp-line', { state: 'attached' }); const g = await pen(h, page, device), start = await h.plan(), pencl = label === 'iPad tollal' ? await pencil(page) : null;
    const hitOn = async p => { if (pencl) { await pencl.tap('toll', p); await h.settle(); } else await g.tap(p); }, B = (a, v) => page.locator('#sheet [data-act="' + a + '"]' + (v === undefined ? '' : '[data-v="' + v + '"]')), press = async (a, v) => { const l = B(a, v); await l.scrollIntoViewIfNeeded(); const b = await l.boundingBox(); assert(b.width >= 44 && b.height >= 44, a + ' ' + JSON.stringify(b)); await hitOn([b.x + b.width / 2, b.y + b.height / 2]); };
    const field = async (k, v) => { if (pencl) await pencl.rest(); await g.field(k, v); }, wires = async (i = 0) => ((await pipesOf(h))[i].wires || []).map(w => [w.n, w.cs]), sheet = async () => (await page.locator('#sheet .hw').innerText()).replace(/\s+/g, ' '), openP = async (x, y) => { await hitOn(await g.at(x, y)); assert((await h.title()).startsWith('Cső · '), await h.title()); if (!pencl) await press('hwopen'); }, tag = id => page.locator(TAG + '[data-pipe="' + id + '"]').textContent();
    await openP(1700, 2300); await tidy(page, 'üres'); assert((await sheet()).startsWith('Vezetékek nincs megadva')); assert.strictEqual(await page.locator('#sheet .hw-cs [aria-checked="true"]').count(), 0); await press('hwadd', 3); assert((await toastOf(page)).includes('hányas vezeték')); assert.deepStrictEqual(await h.plan(), start);
    await press('hwcs', 2.5); assert.deepStrictEqual(await h.plan(), start, 'a választás nem írja a tervet'); await press('hwadd', 3); assert.deepStrictEqual(await wires(), [[3, 2.5]]); assert(/^16-os cső, 3 vezeték Elfér ?kb\. 100%/.test(await sheet()), await sheet()); await tidy(page, 'három');
    // − és +, szám beírva, hibás szám, törlés
    await press('hwmore', 2.5); assert.deepStrictEqual(await wires(), [[4, 2.5]]); assert((await sheet()).includes('Nem fér el')); await press('hwless', 2.5); await field('room:hw:2.5', '6'); assert.deepStrictEqual(await wires(), [[6, 2.5]]); await tidy(page, 'nem fér el'); assert((await sheet()).includes('Legkisebb, amelyikben elfér: 25-ös.'));
    await page.locator('#sheet [data-key="room:hw:2.5"]').evaluate(e => { e.value = '999'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await h.settle(); assert.strictEqual(await page.locator('#sheet .hw-n.bad').count(), 1); assert.strictEqual(await page.locator('#sheet .room-bad').count(), 1); assert.deepStrictEqual(await wires(), [[6, 2.5]]);
    await shut(); await page.keyboard.press('Escape'); await h.settle(); assert.strictEqual(await page.locator('.hp-pipes .hp-warn.error').count(), 1, 'látható jel a csövön'); const td = await h.todos(); assert(td.some(x => x.includes('16-os csőben 6 vezeték nem fér el')), td.join('\n')); const l = await h.todo(); await h.press(l.filter({ hasText: 'nem fér el' })); await h.settle(); assert((await h.title()).startsWith('Cső · '), 'a teendőről a csőre visz'); await tidy(page, 'csukva'); if (!pencl) assert.strictEqual(await B('hwadd').count(), 0);
    await press('hpsize', '25"][data-key="act:hwsize'); assert.strictEqual((await pipesOf(h))[0].size, 25); assert((await sheet()).includes('Elfér')); if (!pencl) await press('hwopen'); await press('hwcs', 1.5); await press('hwadd', 5); assert.deepStrictEqual(await wires(), [[5, 1.5], [6, 2.5]]); assert(/Szoros/.test(await sheet())); await press('hwdel', 1.5); assert.deepStrictEqual(await wires(), [[6, 2.5]]); await shut(); await page.keyboard.press('Escape'); await h.settle();
    assert.strictEqual(await page.locator('.hp-pipes .hp-warn.error').count(), 0); if (pencl) { assert.strictEqual(await tag('p1'), '25 · 6 vez.'); assert.strictEqual(await tag('p2'), '25'); assert((await page.locator('.hi-row[data-key="item:pipe:p1"]').innerText()).includes('25-ös cső, 6 vezeték')); } assert.deepStrictEqual((await h.labels('.home-plan')).bad, []);
    // a következő csőnél a keresztmetszet már ki van választva, újratöltés után is; saját méretre nincs adat; méret nélküli csőnél ajánl
    await page.reload(); await page.waitForSelector('.hp-line', { state: 'attached' }); const p2 = pencl ? await pencil(page) : null; if (p2) Object.assign(pencl, p2); await villany(h, page); await openP(470, 2560); assert.strictEqual(await page.locator('#sheet .hw-cs [aria-checked="true"]').getAttribute('data-v'), '1.5'); await press('hwadd', 3); assert.deepStrictEqual(await wires(3), [[3, 1.5]]); await field('room:hp:size', '63'); assert((await sheet()).includes('erre a méretre nincs adat')); assert(!/Elfér|Szoros|Nem fér el|amelyikben/.test(await sheet())); await page.locator('#sheet [data-key="room:hp:size"]').evaluate(e => { e.value = ''; e.dispatchEvent(new Event('change', { bubbles: true })); }); await h.settle(); assert(/Legkisebb, amelyikben elfér: 16-os/.test(await sheet())); await tidy(page, 'méret nélkül');
    if (pencl) await pencl.rest(); for (let i = 0; i < 3; i++) await h.act('undo'); assert.deepStrictEqual(await wires(3), []); await h.act('redo'); assert.deepStrictEqual(await wires(3), [[3, 1.5]]); await shut();
    // 3D: a csőfelirat része
    await h.go('3d'); await rest(page); assert((await page.locator('.h3-bore').allTextContents()).includes('256 vez.'), (await page.locator('.h3-bore').allTextContents()).join());
  });

  for (const lift of ['aljzat', 'fal']) await t('csőméretek a sávban, iPad, ' + lift + ': mind a hat és a saját látszik, a méret kérdésekor is legfeljebb három sor', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const g = await pen(h, page, IPAD), look = async what => {
      const x = await page.evaluate(() => { const R = e => e.getBoundingClientRect(), all = [...document.querySelectorAll('.hm-bar .hp-size button, .hm-bar .hp-own')].map(R), kids = [...document.querySelectorAll('.hm-bar > *')].filter(e => e.offsetHeight).map(R).sort((a, b) => a.top - b.top), rows = []; kids.forEach(b => { const r = rows[rows.length - 1]; if (r && b.top < r.b - 8) r.b = Math.max(r.b, b.bottom); else rows.push({ b: b.bottom }); });
        const box = R(document.querySelector('.hm-bar .hp-size')); return { n: all.length, rows: rows.length, ok: all.every(b => b.width >= 44 && b.height >= 44 && b.right <= box.right + 1 && b.left >= box.left - 1), from: [...document.querySelectorAll('.hp-from button')].every(e => e.scrollWidth <= e.clientWidth) }; }); assert.deepStrictEqual(x, { n: 7, rows: 3, ok: true, from: true }, what);
    }; await cso(h, page, g, lift); await look('kérdezi'); await boreOf(h, page, 50); await look('megadva'); await hit(g, 'e', 'd1'); assert.strictEqual((await pipesOf(h))[0].size, 50);
  });

  // A Nappali falán, aljzatában és födémében; a háló dugaljáig átmenve
  const PIPES3 = () => [{ id: 'pf', a: 'e', b: 'd2', runs: [{ on: 'fal', pts: [['a4', 1500], ['a4', 3000], ['a1', 4000], ['a2', 500]].map(([wall, at], i) => ({ id: 'f' + i, room: 'a', wall, at, height: 2300 })) }] },
    { id: 'pa', a: 'e', b: 'g', runs: [{ on: 'aljzat', pts: [{ id: 'q', room: 'a', x: 2000, y: 1500 }] }] }, { id: 'pm', a: 'e', b: 'l', runs: [{ on: 'fodem', pts: [{ id: 'm', room: 'a', x: 2000, y: 1500 }] }] }];
  const tubes = page => page.evaluate(() => Home3D.view().model.pipes);
  for (const [label, device] of ALL) await t('csövek 3D-ben, ' + label + ': a helyükön, az alaprajz színével; felületenként kikapcsolhatók; szobánként csak a saját rész; csak változáskor rajzol', device, 'lakas1f', async (h, page) => {
    await h.put(PHOME(PIPES3())); await h.tab('Lakás'); const was = await h.plan(), want = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.hm')); return ['fal', 'aljzat', 'fodem'].map(k => { const c = s.getPropertyValue('--hp-' + k).trim(); return [1, 3, 5].map(i => parseInt(c.substr(i, 2), 16)); }); });
    await h.go('3d'); await rest(page); await tidy3(page, 'csövekkel'); assert.deepStrictEqual(await page.locator('.h3-miss b').allTextContents(), ['Csőméret, 3 cső'], 'csak a méretek hiányoznak'); assert((await page.locator('.h3-view canvas').getAttribute('aria-label')).includes('3 cső')); const l = await tubes(page); assert.deepStrictEqual([...new Set(l.map(p => p.pipe))], ['pf', 'pa', 'pm']); assert(l.every(p => p.leg >= 0));
    // a szakasz mentén valahol pontosan a felület színe van; a szaggatott és a pontozott vonalnál közte más is
    const near3 = (c, w) => Math.max(...c.map((v, i) => Math.abs(v - w[i]))) < 30, along = (a, b) => Array.from({ length: 60 }, (_, i) => a.map((v, k) => v + (b[k] - v) * (.15 + .7 * i / 59))), LINES = [[[0, 0, 2300], [4000, 0, 2300]], [[0, 1500, -80], [2000, 1500, -80]], [[0, 1500, 2750], [2000, 1500, 2750]]];
    const share = async i => { const c = await colors(page, along(...LINES[i])); return c.filter(x => near3(x, want[i])).length / c.length; }, full = []; for (const i of [0, 1, 2]) full.push(await share(i)); assert(full[0] > .8, 'a fali folytonos: ' + full); for (const i of [1, 2]) assert(full[i] > .1 && full[i] < .85, 'szaggatott, pontozott: ' + full);
    const n = (await three(page)).draws; await page.waitForTimeout(300); assert.strictEqual((await three(page)).draws, n);
    for (const [i, k] of ['fal', 'aljzat', 'fodem'].entries()) { const b = page.locator('.hm-bar [data-act="hpshow"][data-v="' + k + '"]'); await h.press(b); await rest(page); assert.strictEqual(await b.getAttribute('aria-checked'), 'false'); assert.strictEqual(await share(i), 0, k); } await h.go('plan'); assert.strictEqual(await page.locator('.hp-pipes .hp-line').count(), 0, 'az alaprajzon is ugyanaz'); await h.go('3d'); await rest(page); for (const k of ['fal', 'aljzat', 'fodem']) await h.press(page.locator('.hm-bar [data-act="hpshow"][data-v="' + k + '"]')); await rest(page); assert(await share(0) > .8);
    await h.press(page.locator('.h3-rooms .chip', { hasText: 'Háló' })); await rest(page); await tidy3(page, 'egy szoba'); const b = await tubes(page); assert(b.length && b.every(p => p.pipe === 'pa' && p.from.x >= 4120 && p.to.x >= 4120), JSON.stringify(b)); assert.deepStrictEqual(await h.plan(), was);
  });

  await t('csövek 3D-ben, telefon: a hiányzó magasságú rész nem látszik, hanem jelzi, és onnan pótolható; a takart cső halványan látszik', PHONE, 'lakas1f', async (h, page) => {
    const x = PIPES3(); x[0].runs[0].pts[2].height = null; await h.put(PHOME(x)); await h.tab('Lakás'); await h.go('3d'); await rest(page); assert.strictEqual((await tubes(page)).filter(p => p.pipe === 'pf').length, 3); const miss = page.locator('.h3-miss'); assert.strictEqual(await miss.locator('summary').innerText(), '2 hiányzó vagy hibás adat'); await h.press(miss.locator('summary')); await h.press(miss.locator('[data-issue]').first()); await h.press(miss.locator('[data-fix]')); await h.settle(); assert((await h.title()).startsWith('Cső')); await page.locator('#sheet [data-key="room:hp:height"]').fill('230'); await page.locator('#sheet [data-key="room:hp:height"]').blur(); await h.settle(); await h.act('close'); await rest(page); assert.strictEqual(await miss.locator('summary').innerText(), '1 hiányzó vagy hibás adat'); assert.strictEqual((await tubes(page)).filter(p => p.pipe === 'pf').length, 5);
    // felülről a két szoba közti fal teteje takarja az aljzatban átmenő csövet: ott is látszik, de halványabban
    await h.press(page.locator('[data-h3="top"]')); for (let i = 0; i < 3; i++) await h.press(page.locator('[data-h3="in"]')); await rest(page); const line = Array.from({ length: 120 }, (_, i) => [3700 + i * 7, 1500, -80]), on = await colors(page, line), want = await page.evaluate(() => getComputedStyle(document.querySelector('.hm')).getPropertyValue('--hp-aljzat').trim()), full = [1, 3, 5].map(i => parseInt(want.substr(i, 2), 16)), far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    await h.press(page.locator('.hm-bar [data-act="hpshow"][data-v="aljzat"]')); await rest(page); const off = await colors(page, line), hid = off.map((c, i) => dark(c) ? i : -1).filter(i => i >= 0); assert(hid.length > 5, 'nincs takart rész'); assert(hid.some(i => far(on[i], off[i]) > 25), 'a takart cső nem látszik'); assert(hid.slice(2, -2).every(i => far(on[i], full) > 25), 'a takart cső nem halványabb'); assert(on.some(c => far(c, full) < 25), 'a szabad rész élénk');
  });

  await t('csövek 3D-ben, telefon: 80 szerelvénynél és csőnél sem akad', PHONE, 'lakas1f', async (h, page) => {
    const x = PHOME(); x.fittings = [x.fittings[0], ...Array.from({ length: 80 }, (_, i) => PF('s' + i, 'dugalj', ['a1', 'a2', 'a3', 'b1', 'b3'][i % 5], 100 + Math.floor(i / 5) * 160, 300))]; x.pipes = x.fittings.slice(1).map((f, i) => ({ id: 'p' + i, a: 'e', b: f.id, runs: [{ on: i % 2 ? 'aljzat' : 'fodem', pts: [{ id: 'q' + i, room: 'a', x: 1000 + i * 20, y: 1500 }] }] }));
    await h.put(x); await h.tab('Lakás'); await h.go('3d'); await rest(page); assert.strictEqual(new Set((await tubes(page)).map(p => p.pipe)).size, 80);
    const ms = await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])), t = performance.now(); ET.home3dPipes(p.home, null); return performance.now() - t; }); assert(ms < 250, ms + ' ms');
  });

  // ---- A cső húzás közben követi a szerelvényt, a pontot, a falat és a szobát ----
  // Egy csőből ami látszik: a vonalai, a kijelölése és a jelzések a rajz képpontjaiban; live: a húzás rétegéről
  const lines = (page, id, live) => page.evaluate(([id, live]) => {
    const g = document.querySelector((live ? '.home-plan .hd-ink' : '.home-plan .hp-pipes') + ' [data-pipe="' + id + '"]'), warns = [...document.querySelectorAll('.home-plan .hp-warn')].filter(e => getComputedStyle(e).visibility !== 'hidden').map(e => e.getAttribute('transform')).sort();
    return g && getComputedStyle(g).visibility !== 'hidden' ? { d: [...g.querySelectorAll('.hp-line')].map(e => e.getAttribute('class') + e.getAttribute('d')), halo: g.querySelectorAll('.hp-halo').length, warns } : null;
  }, [id, live]);
  // Fali cső a 3. falon a mennyezet alatt, az ajtó fölött; aljzatcső az elosztóhoz; egy pont nélküli, amely sosem érintett
  const LIVE = () => PHOME([{ id: 'u', a: 'd3', b: 'd4', size: 20, runs: [{ on: 'fal', pts: [{ id: 'u1', room: 'a', wall: 'a3', at: 400, height: 2300 }, { id: 'u2', room: 'a', wall: 'a3', at: 3500, height: 2300 }] }] }, { id: 'p', a: 'e', b: 'd1', size: 25, runs: [{ on: 'aljzat', pts: [{ id: 'q1', room: 'a', x: 1000, y: 2000 }, { id: 'q2', room: 'a', x: 3000, y: 2000 }] }] }, { id: 's', a: 'g', b: 'k', size: 16, runs: [{ on: 'aljzat', pts: [] }] }],
    { fittings: [...PHOME().fittings, PF('d4', 'dugalj', 'a3', 3500, 300), PF('k', 'dugalj', 'b1', 500, 300)] });
  // Húzás: közben az élő rajz, a terv változatlan; elengedve ugyanaz a rajz a helyén, egy lépésben visszavonható
  const follow = async (h, page, g, a, b, ids, hold, what, others = []) => {
    const start = await h.plan(); let mid = {}; const before = {}; for (const id of ids) before[id] = await lines(page, id);
    await g.drag(a, b, async () => {
      await rest(page); for (const id of ids) { mid[id] = await lines(page, id, true); assert(mid[id], what + ': ' + id + ' élőben látszik'); assert.strictEqual(await lines(page, id), null, what + ': ' + id + ' a régi helyén nem'); assert.strictEqual(await page.locator('.hp-tag[data-pipe="' + id + '"]:visible').count(), 0, what + ': felirat'); }
      for (const id of others) { assert(await lines(page, id), what + ': ' + id + ' marad'); assert.strictEqual(await lines(page, id, true), null); } assert.deepStrictEqual(await h.plan(), start, what + ': közben a terv nem változik');
    }, hold);
    const end = await h.plan(); assert.notDeepStrictEqual(end, start, what); for (const id of ids) { const now = await lines(page, id); assert.deepStrictEqual(now, mid[id], what + ': ' + id + ' elengedve ugyanaz'); } assert(ids.some(id => JSON.stringify(mid[id].d) !== JSON.stringify(before[id].d)), what + ': a cső elmozdult'); assert.strictEqual(await page.locator('.hd-ink *').count(), 0); assert.strictEqual(await page.locator('.home-plan .hf-gone').count(), 0);
    await h.act('undo'); assert.deepStrictEqual(await h.plan(), start, what + ': egy lépés'); return end.home;
  };
  for (const [label, device] of SIZES) await t('élő cső, ' + label + ': szerelvény, csőpont, fal és szoba húzásakor a cső követi; elengedve ugyanaz marad; egy húzás egy lépés', device, 'lakas1f', async (h, page) => {
    await h.put(LIVE()); await h.tab('Lakás'); const g = await pen(h, page, device), hold = 480; await villany(h, page); await g.tap(await g.at(2000, 2000)); await g.close(); await page.keyboard.press('Escape'); await h.settle(); // a nézet innentől szabad, a húzás nem váltja
    let H = await follow(h, page, g, await g.at(...PXY.d1), await g.at(3990, 700), ['p'], hold, 'szerelvény', ['u', 's']); near(H.fittings.find(f => f.id === 'd1').at, 700, 60);
    H = await follow(h, page, g, await g.at(500, 2990), await g.at(1200, 2990), ['u'], hold, 'fali cső', ['p', 's']); const at = H.fittings.find(f => f.id === 'd4').at; near(at, 2800, 60); assert.deepStrictEqual(bare(H.pipes[0]), [['fal', ['a3', 400, 2300], ['a3', at, 2300]]], 'a szár függőleges, a vízszintes a magasságán');
    await g.tap(await g.at(2000, 2000)); await g.close(); assert.strictEqual((await lines(page, 'p')).halo, 1); await follow(h, page, g, await g.at(...PXY.d1), await g.at(3990, 700), ['p'], hold, 'kijelölve'); await page.keyboard.press('Escape'); await h.settle();
    H = await follow(h, page, g, await g.at(4000, 1000), await g.at(3500, 1000), ['p', 'u', 's'], hold, 'fal'); assert(H.rooms[0].walls[0].len < 3700 && H.rooms[0].walls[0].len >= 3500); // a d3 és a sarok közt is
    await follow(h, page, g, await g.at(1300, 700), await g.at(900, 1000), ['p', 'u'], hold, 'szoba');
    await g.tap(await g.at(2000, 2000)); const start = await h.plan(); let mid; await g.drag(await g.at(3000, 2000), await g.at(3300, 2500), async () => { await rest(page); mid = await page.$eval('.hd-ink .hp-line', e => e.getAttribute('d')); assert.strictEqual(await lines(page, 'p'), null); }); assert.strictEqual((await lines(page, 'p')).d[0].endsWith(mid), true, 'csőpont'); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
  });

  await t('élő cső, telefon: másik falra húzva a falak mentén követi; különálló szobába húzva jelzi, és nem talál ki útvonalat; a jel húzás közben sem marad a régi helyén; visszahúzva a cső a régi', PHONE, 'lakas1f', async (h, page) => {
    const x = LIVE(); x.pipes[0].runs[0].pts.forEach(q => { q.height = 1000; }); await h.put(x); await h.tab('Lakás'); const g = await pen(h, page, PHONE), start = await h.plan(); await villany(h, page); await page.waitForSelector('.hp-warn'); assert.strictEqual((await lines(page, 'u')).warns.length, 1, 'az ajtón megy át');
    const H = await follow(h, page, g, await g.at(500, 2990), await g.at(30, 800), ['u'], 480, 'másik fal'); assert.strictEqual(H.fittings.find(f => f.id === 'd4').wall, 'a4'); { const r = bare(H.pipes[0])[0].slice(1); assert(r.some(q => q[0] === 'a3' && q[1] === 4000 && q[2] === 1000) && r.some(q => q[0] === 'a4' && q[1] > 2000 && q[2] === 1000), 'a sarkon át, a magasságán: ' + JSON.stringify(r)); }
    x.rooms[1].at.x = 5500; await h.put(x); await page.waitForSelector('.hp-warn'); await villany(h, page); const apart = await h.plan(), far = [7000, 40];
    // a másik falról visszahúzva, a szoba falaitól messze is látszik a cső
    const T = g.T, a = await g.at(500, 2990); await T('touchStart', a); await page.waitForTimeout(480); await T('touchMove', await g.at(30, 800)); await rest(page); assert.strictEqual(await page.locator('.hd-ink .hp-gap').count(), 0); await T('touchMove', await g.at(...far)); await rest(page); assert.strictEqual(await page.locator('.hd-ink .hp-gap').count(), 1); await T('touchMove', [a[0], a[1] + 200]); await rest(page); assert(await lines(page, 'u', true)); await T('touchMove', a); await rest(page); assert.strictEqual(await page.locator('.hd-ink .hp-gap').count(), 0); assert.strictEqual((await lines(page, 'u', true)).warns.length, 1); await T('touchEnd'); await h.settle(); assert.deepStrictEqual(await h.plan(), apart); assert(await undoOff(page));
    // az ajtó húzásakor a rajta lévő jel eltűnik; számmal átírva is a szár megy a szerelvénnyel
    await g.drag(await g.at(3050, 2990), await g.at(2450, 2990), async () => assert.strictEqual(await page.locator('.hp-warn:visible').count(), 0), 480); assert.strictEqual(await page.locator('.hp-warn').count(), 1); await h.act('undo'); await g.tap(await g.at(500, 2990)); await g.field('room:ft:left', '3'); assert.deepStrictEqual(bare((await pipesOf(h))[0]), [['fal', ['a3', 400, 1000], ['a3', 3000, 1000]]]);
  });

  await t('élő cső, telefon: a megszakított húzás semmit nem módosít, és a rajz visszaáll', PHONE, 'lakas1f', async (h, page) => {
    await h.put(LIVE()); await h.tab('Lakás'); const g = await pen(h, page, PHONE), T = g.T, start = await h.plan(); await villany(h, page); const shot = () => page.evaluate(() => ['.geo', '.hp-pipes', '.labels', '.hd-ink'].map(s => document.querySelector('.home-plan ' + s).outerHTML.replace(/ class=""/g, '').replace(/ "/g, '"'))); await rest(page);
    for (const [what, a, b] of [['szerelvény', PXY.d1, [3990, 700]], ['fali', [500, 2990], [1200, 2990]], ['fal', [4000, 1000], [3500, 1000]], ['szoba', [1300, 700], [900, 1000]], ['csőpont', [1000, 2000], [1300, 2500]]]) for (const how of ['touchCancel', 'két ujj', 'Escape']) {
      const p = await g.at(...a), q = await g.at(...b), was = await shot(); await T('touchStart', p); await page.waitForTimeout(480); await T('touchMove', q); await rest(page); assert(await page.locator('.hd-ink .hp-line').count(), what); await T('touchMove', [q[0] + 5, q[1]]); // ez a mozdulat még nincs megrajzolva
      if (how === 'Escape') { await page.keyboard.press('Escape'); await rest(page); assert.deepStrictEqual(await shot(), was, what + ', ' + how); await T('touchEnd'); } else if (how === 'két ujj') { await T('touchStart', q, [q[0] + 60, q[1] - 60]); await T('touchEnd'); } else await T('touchCancel');
      await rest(page); assert.deepStrictEqual(await shot(), was, what + ', ' + how); assert.deepStrictEqual(await h.plan(), start, what + ', ' + how); assert(await undoOff(page)); if (await h.sheet()) await g.close();
    }
  });

  await t('élő cső, iPad, toll: követi a tollat, és a pointercancel visszaállítja', IPAD, 'lakas1f', async (h, page) => {
    await h.put(LIVE()); await h.tab('Lakás'); const g = await pen(h, page, IPAD), c = await pencil(page), start = await h.plan(); await villany(h, page); const was = await lines(page, 'p'); await c.down('toll', await g.at(...PXY.d1)); await c.to('toll', await g.at(3990, 700)); const mid = await lines(page, 'p', true); assert(mid && JSON.stringify(mid.d) !== JSON.stringify(was.d)); await c.cancel('toll'); await rest(page); assert.deepStrictEqual(await lines(page, 'p'), was); assert.deepStrictEqual(await h.plan(), start);
    await c.down('toll', await g.at(...PXY.d1)); await c.to('toll', await g.at(3990, 700)); await c.up('toll'); await h.settle(); assert.deepStrictEqual(await lines(page, 'p'), mid); await c.rest(); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
  });

  // 8 szoba, 80 szerelvény, 80 cső; közülük sok az elosztóból indul
  const BIGPIPE = () => {
    const rooms = Array.from({ length: 8 }, (_, i) => drawn('r' + i, 'Szoba ' + (i + 1), i % 4 * 4120, Math.floor(i / 4) * 3120, 4000, 3000)), fittings = Array.from({ length: 80 }, (_, i) => ({ ...PF('s' + i, i ? 'dugalj' : 'eloszto', 'r' + i % 8 + (1 + i % 4), 200 + Math.floor(i / 8) * 280, i ? 300 : 1500), room: 'r' + i % 8 }));
    return { rooms, thick: 120, fittings, pipes: Array.from({ length: 80 }, (_, i) => { const b = 1 + i % 79, a = i % 2 || b < 9 ? 0 : b - 8, f = fittings[b]; return { id: 'p' + i, a: 's' + a, b: 's' + b, size: 20, runs: i % 2 ? [{ on: 'aljzat', pts: [{ id: 'q' + i, room: f.room, x: 1500, y: 1500 }] }] : [{ on: 'fodem', pts: [] }, { on: 'fal', pts: [{ id: 'q' + i, room: f.room, wall: f.wall, at: f.at, height: 2300 }] }] }; }) };
  };
  await t('élő cső, telefon: 8 szoba, 80 szerelvény, 80 cső: csak az érintett csövek rajza frissül, képkockánként legfeljebb egyszer, és nem akad', PHONE, 'lakas1f', async (h, page) => {
    await h.put(BIGPIPE()); await h.tab('Lakás'); const g = await pen(h, page, PHONE), start = await h.plan(); await villany(h, page);
    const scene = await page.evaluate(() => { const c = [...document.querySelectorAll('.hf-sym[data-ft]')].map(e => { const b = e.getBoundingClientRect(); return [e.dataset.ft, b.left + b.width / 2, b.top + b.height / 2]; }); return Object.fromEntries(c.map(([k, ...p]) => [k, p])); });
    for (let [what, a, d, few] of [['dugalj', scene.s77, [20, 0], 4], ['elosztó', scene.s0, [30, 0], 99], ['szoba', null, [-20, -20], 99], ['fal', null, [-15, 0], 99]]) {
      if (what === 'szoba') { // nagyítva, az Építés csoportban: a szoba üres részén és a falán a szoba, a fal az első
        await h.press(page.getByRole('tab', { name: 'Építés' })); await h.settle(); await page.mouse.move(...await g.at(3000, 1200)); await page.mouse.wheel(0, -500); await h.settle();
      }
      if (!a) a = await page.evaluate(([wall, o, k]) => { // a legtávolabb a csövektől, szerelvényektől
        const at = (x, y) => [o[0] + x * k, o[1] + y * k], S = document.querySelector('.home-plan').getBoundingClientRect(), hard = [...document.querySelectorAll('.hf-sym')].map(e => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
        if (!wall) document.querySelectorAll('.hp-pipes .hp-line').forEach(e => { const n = e.getTotalLength(), m = e.getScreenCTM(); for (let i = 0; i <= n; i += 4) { const p = e.getPointAtLength(i).matrixTransform(m); hard.push([p.x, p.y]); } });
        let best = null; for (let x = wall ? 4000 : 700; x <= (wall ? 4000 : 3300); x += 50) for (let y = 500; y <= 2500; y += 50) { const p = at(x, y); if (p[0] < S.left + 50 || p[0] > S.right - 50 || p[1] < S.top + 60 || p[1] > S.bottom - 60) continue; const d = Math.min(...hard.map(q => Math.hypot(q[0] - p[0], q[1] - p[1]))); if (!best || d > best.d) best = { d, p }; } return best.p;
      }, [what === 'fal', await g.at(0, 0), (await g.at(1000, 0))[0] - (await g.at(0, 0))[0] ].map((v, i) => i === 2 ? v / 1000 : v));
      const was = await h.plan(); await g.T('touchStart', a); await page.waitForTimeout(480); await g.T('touchMove', [a[0] + d[0], a[1] + d[1]]); await rest(page); assert.strictEqual(await page.locator('.home-plan.hd-lift').count(), what === 'szoba' || what === 'fal' ? 1 : 0, what);
      const run = page.evaluate(() => new Promise(done => { // a képkockánkénti rajzolás ideje és száma, amíg az ujj mozog
        const ink = document.querySelector('.home-plan .hd-ink'), old = document.querySelector('.home-plan .hp-pipes'), out = { frames: 0, draws: 0, most: 0, old: 0, ms: [], pipes: 0 }; let now = 0;
        const box = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML'), raf = window.requestAnimationFrame; Object.defineProperty(ink, 'innerHTML', { configurable: true, get: box.get, set(v) { now++; out.draws++; box.set.call(this, v); } });
        window.requestAnimationFrame = fn => raf(t => { const s = performance.now(); fn(t); document.querySelector('.home-plan').getBoundingClientRect(); if (ink.isConnected) out.ms.push(performance.now() - s); });
        new MutationObserver(l => { out.old += l.filter(m => m.type === 'childList').length; }).observe(old, { childList: true, subtree: true }); const from = performance.now();
        raf(function f() { out.most = Math.max(out.most, now); now = 0; out.frames++; if (performance.now() - from < 900) raf(f); else { window.requestAnimationFrame = raf; delete ink.innerHTML; out.pipes = ink.querySelectorAll('[data-pipe]').length; done(out); } });
      }));
      for (let i = 1; i <= 90; i++) { const p = n => [a[0] + d[0] * (1 + n / 90), a[1] + d[1] * (1 + n / 90)]; await Promise.all([g.T('touchMove', p(i - .6)), g.T('touchMove', p(i - .3)), g.T('touchMove', p(i))]); await page.waitForTimeout(4); } const r = await run; r.ms = r.ms.filter(v => v > .3).sort((x, y) => x - y); const mid = r.ms[Math.floor(r.ms.length / 2)], p95 = r.ms[Math.floor(r.ms.length * .95)];
      assert(r.draws > 3, what); assert(r.most <= 1, what + ': képkockánként ' + r.most);
      if (process.env.MERES) console.log('  ' + what + ': ' + r.pipes + ' cső, ' + r.draws + ' rajzolás ' + r.frames + ' képkocka alatt, medián ' + mid.toFixed(1) + ' ms, 95%: ' + p95.toFixed(1) + ' ms');
      assert.strictEqual(r.old, 0, what + ': a többi cső rajza nem frissül'); assert(r.pipes >= 1 && r.pipes <= few, what + ': ' + r.pipes); assert(mid < 60, what + ': ' + mid + ' ms'); // a párhuzamosan futó tesztek mellett is
      await g.T('touchCancel'); await rest(page); assert.deepStrictEqual(await h.plan(), was); if (await h.sheet()) await g.close();
    }
    assert.deepStrictEqual(await h.plan(), start);
  });

  if (!only.length || only.some(s => 'diktálás, telefon: hálózat nélkül is működik'.includes(s))) if (seen++ % parts === part - 1) {
    const http = require('http'), root = path.join(__dirname, '..'), TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/json' };
    const server = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TYPE[f.split('.').pop()] || 'text/plain' }); r.end(b); }); }); await new Promise(r => server.listen(0, '127.0.0.1', r));
    const ctx = await browser.newContext(PHONE), page = await ctx.newPage(), h = helpers(page, true); page.setDefaultTimeout(5000); await page.goto('http://127.0.0.1:' + server.address().port + '/');
    await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => navigator.serviceWorker.controller); server.closeAllConnections(); server.close(); await ctx.setOffline(true);
    await page.reload(); await page.click('[data-tpl="lakas1f"]'); await page.waitForSelector('.dev'); await dictate(h, page, GOOD); await page.reload(); await h.act('dict'); assert.strictEqual(await page.inputValue('#dict-text'), GOOD); await h.act('dictok'); assert.strictEqual((await h.rooms()).length, 1);
    await ctx.close(); n++; console.log('✓ diktálás, telefon: hálózat nélkül is működik');
  }

  // ---- 3D: mi van az ujj alatt ----
  for (const [label, device] of SIZES) await t('3D találat, ' + label + ': a kirajzolt kép kamerájával a megérintett helyen a dugalj, az ajtó, a fal és a padló van; forgatás és nagyítás után is', device, 'lakas1f', async (h, page) => {
    const home = { ...HOUSE3(), fittings: [{ id: 'd', kind: 'dugalj', count: 1, room: 'n', name: '', circuit: null, on: 'fal', wall: 'n1', at: 2000, height: 300 }] }; await h.put(home); await h.tab('Lakás'); const was = await h.plan(); await open3(h, page);
    const look = () => page.evaluate(() => {
      const v = Home3D.view(), c = v.camera, cv = document.querySelector('.h3-view canvas'), f = v.model.fittings[0], leaf = v.model.parts.find(p => p.kind === 'lap'), P = p => v.spot(...p), pick = (p, x = 0, y = 0) => { const q = P(p), g = q && ET.home3dPick(v.model, c, q[0] + x, q[1] + y); return g && [g.kind, g.id]; };
      return { size: [c.w, c.h, cv.clientWidth, cv.clientHeight], same: [[1000, 7400, 0], [f.x, f.y, f.z]].every(p => String(ET.home3dSpot(c, p)) === String(P(p))), fit: pick([f.x, f.y, f.z]), ring: pick([f.x, f.y, f.z], 0, 15), leaf: pick([(leaf.x0 + leaf.x1) / 2, (leaf.y0 + leaf.y1) / 2, 1900]), own: leaf.id, floor: pick([3000, 5500, 0]) };
    });
    const check = async where => { const r = await look(); assert.deepStrictEqual(r.size.slice(0, 2), r.size.slice(2), where); assert(r.same); assert.deepStrictEqual([r.fit, r.ring, r.leaf, r.floor], [['szerelveny', 'd'], ['szerelveny', 'd'], ['nyilas', r.own], ['padlo', 'n']], where); };
    await look3(page, 0, -2500); // a nyitott ajtólap a hátsó fal mögött van
    await check('megnyitva'); await page.locator('.h3-view canvas').focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowUp'); await h.press(page.locator('[data-h3="in"]')); await rest(page); await check('forgatva, nagyítva'); assert.deepStrictEqual(await h.plan(), was);
  });

  // ---- Toll, ujj és tenyér ----
  const PRO = { viewport: { width: 1194, height: 834 }, hasTouch: true, isMobile: true };
  // A lakás rajza tollal. draw: egy tollmozdulat a mm-ben megadott pontokon át, palm: közben letett, mozgó, elvett tenyerek
  const stylus = async (h, page, device) => {
    const c = await pencil(page), g = await pen(h, page, device), finger = '[data-act="fingerdraw"]', SPOT = [3000, 2200];
    const s = {
      c, g, finger, click: async sel => { await page.locator(sel).first().click(); await h.settle(); }, tool: id => s.click('[data-tool="' + id + '"]'), undo: () => s.click('[data-act="undo"]'), fit: async () => { if (await page.locator('[data-act="planfit"]').isEnabled()) await s.click('[data-act="planfit"]'); },
      close: async () => { if (await h.sheet()) await s.click('#sheet [data-act="close"]'); }, checked: () => page.locator(finger).getAttribute('aria-checked'),
      draw: async (pts, palm, stop) => {
        const P = []; for (const p of pts) P.push(await g.at(...p)); const q = await g.at(...SPOT);
        if (palm) { await c.down('tenyér', q); await c.wait(palm); } assert.strictEqual(await c.down('toll', P[0]), true, 'a böngésző görgethetne'); if (palm) await c.down('él', [q[0] + 30, q[1] + 20]);
        for (const p of P.slice(1)) { await c.to('toll', p); if (palm) { await c.to('él', [q[0] - 40, q[1] + 50], 3); await c.cancel('tenyér'); await c.down('tenyér', q); await c.up('tenyér'); } } if (stop) await stop();
        await c.up('toll'); if (palm) await c.up('él'); await h.settle();
      },
      still: async (want, why) => { await h.settle(); assert.deepStrictEqual(await h.plan(), want, why); assert.strictEqual(await page.locator('.hd-ink > :not(.hd-grid), .plan-tip, .drag, .hf-gone, .hd-on, .hd-lift').count(), 0, why + ': maradt valami a rajzon'); },
      hide: () => page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }), blur: () => page.evaluate(() => { window.dispatchEvent(new Event('blur')); })
    }; return s;
  };

  // ---- Csövek a fal mentén, 90 fokban ----
  const skewed = page => page.evaluate(() => { const p = JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])).home, lay = ET.homeLayout(p.rooms, p.links); return (p.pipes || []).filter(c => ET.pipeSkew(p, c, lay)).map(c => c.id); });
  const inkD = page => page.$$eval('.hd-ink .hp-line', l => l.map(e => e.getAttribute('d'))), slanted = d => { const n = d.match(/-?[\d.]+/g).map(Number); for (let i = 2; i < n.length; i += 2) if (Math.min(Math.abs(n[i] - n[i - 2]), Math.abs(n[i + 1] - n[i - 1])) > .6) return true; return false; };
  // ujj és egér: koppintás; toll: rajzolás letett tenyérrel
  const hands = async (h, page, how, device) => { if (how !== 'toll') { const g = await pen(h, page, device); return { g, go: async (...p) => { await hit(g, ...p); }, act: h.act, rest: async () => {} }; } const s = await stylus(h, page, device); return { g: s.g, s, go: async (...p) => { for (const q of p) await s.draw([Array.isArray(q) ? q : PXY[q]], 60); }, act: name => s.click('[data-act="' + name + '"]'), rest: s.c.rest }; };
  for (const [label, device, how] of [['telefon', PHONE, 'ujj'], ['iPad', IPAD, 'ujj'], ['iPad', IPAD, 'toll'], ['gép', DESKTOP, 'egér'], ['fektetett telefon', SIDE, 'ujj']]) await t('csövek 90 fokban, ' + label + ', ' + how + ': falban a falak mentén a szemközti falra is; a másik út egy koppintás, közben és készen is; egy cső egy lépés', device, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const { g, go, act } = await hands(h, page, how, device), start = await h.plan(); await cso(h, page, g, 'fal'); await go('e'); assert.strictEqual(await page.locator('[data-act="hpturn"]').count(), 0);
    // közbülső pontnál: a rajzon már a fal mentén, sarkokkal; a másik út a másik irányban
    await go([3990, 1000]); let d = await inkD(page); assert(d.length && !d.some(slanted), d.join()); assert.deepStrictEqual(await h.plan(), start); await tidy(page, 'másik út'); await act('hpturn'); let e = await inkD(page); assert.notDeepStrictEqual(e, d); assert(!e.some(slanted), e.join()); await act('hpturn'); assert.deepStrictEqual(await inkD(page), d); await act('hpback');
    await go('d2'); const [p] = await pipesOf(h), r = bare(p); assert.deepStrictEqual(r.map(x => x[0]), ['fal']); assert(r[0].slice(1).every(q => q[2] === 2400) && r[0].slice(1).every(q => q[0] !== 'a3'), 'a rövidebb: ' + JSON.stringify(r)); assert.deepStrictEqual(await skewed(page), []); assert(/^Kész: \d+,\d\d m/.test(await g.say()), await g.say()); await tidy(page, 'kész cső, másik út');
    await act('hpturn'); const q = bare((await pipesOf(h))[0]); assert(q[0].slice(1).some(x => x[0] === 'a3') || q[0].slice(1).some(x => x[0] === 'a4' && x[1] === 0), JSON.stringify(q)); assert.notDeepStrictEqual(q, r); assert.deepStrictEqual(await skewed(page), []); assert.strictEqual(await page.locator('.hp-warn.error').count(), 0, 'az ajtó fölött megy');
    await act('hpdone'); await act('undo'); assert.deepStrictEqual((await h.plan()).home, start.home, 'egy cső egy lépés'); assert(await undoOff(page));
  });

  await t('csövek 90 fokban, telefon: falban a közös falon át a másik szobába; különálló szobánál szól, és semmit nem rajzol', PHONE, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const g = await pen(h, page, PHONE); await cso(h, page, g, 'fal'); await hit(g, 'd1', 'g'); assert.strictEqual((await pipesOf(h)).length, 1); assert.deepStrictEqual(await skewed(page), []); assert.strictEqual(await page.locator('.hp-warn.error').count(), 0); await h.act('hpdone');
    const x = PHOME(); x.rooms[1].at.x = 5500; await h.put(x); await villany(h, page); await g.tool('cso'); await surfOf(h, page, 'fal'); const start = await h.plan(); await hit(g, 'd1'); const was = await inkD(page); await hit(g, [6500, 10]); assert(/közbülső pont|egy pontot/i.test(await toastOf(page)), await toastOf(page)); assert.deepStrictEqual(await inkD(page), was, 'nem húz átlót'); assert.deepStrictEqual(await h.plan(), start); await tidy(page, 'szól');
  });

  for (const [label, device, how] of [['telefon', PHONE, 'ujj'], ['iPad', IPAD, 'toll']]) await t('csövek 90 fokban, ' + label + ', ' + how + ': födémben egy 90 fokos törés, a másik törés egy koppintás; majdnem egy vonalban nincs apró lépcső', device, 'lakas1f', async (h, page) => {
    const x = PHOME(); x.fittings.push({ id: 'l2', kind: 'lampa', room: 'a', on: 'mennyezet', x: 700, y: 2200, name: '', circuit: null }, { id: 'l3', kind: 'lampa', room: 'a', on: 'mennyezet', x: 2030, y: 2400, name: '', circuit: null }); await h.put(x); await h.tab('Lakás'); const { g, go, act } = await hands(h, page, how, device); await cso(h, page, g, 'fodem');
    await go('l', [700, 2200]); const a = bare((await pipesOf(h))[0]); assert(a.length === 1 && a[0].length === 2, JSON.stringify(a)); await act('hpturn'); const b = bare((await pipesOf(h))[0]); assert.deepStrictEqual([a, b].map(r => r[0][1].join()).sort(), ['a,2000,2200', 'a,700,800']); assert.deepStrictEqual(await skewed(page), []);
    await act('hpdone'); await go('l', [2030, 2400]); assert.deepStrictEqual(bare((await pipesOf(h))[1]), [['fodem']], 'a 3 cm eltérés nem törés');
  });

  for (const [label, device, how] of [['telefon', PHONE, 'ujj'], ['iPad', IPAD, 'toll'], ['kis telefon', SMALL, 'ujj'], ['fektetett telefon', SIDE, 'ujj']]) await t('csövek 90 fokban, ' + label + ', ' + how + ': aljzatban 90 fok vagy egyenes, a felület mellett; tervenként megmarad; a cső lapján utólag is', device, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const { g, go, act, rest: quiet } = await hands(h, page, how, device), on = () => page.locator('[data-act="hpfloor"][aria-checked="true"]').getAttribute('data-v'), pick = async v => { await h.press(page.locator('[data-act="hpfloor"][data-v="' + v + '"]')); await h.settle(); };
    await cso(h, page, g, 'fal'); assert.strictEqual(await page.locator('[data-act="hpfloor"]').count(), 0, 'csak az aljzatnál kell'); await surfOf(h, page, 'aljzat'); assert.strictEqual(await on(), 'derek'); await tidy(page, 'aljzat módja'); if (label === 'kis telefon') { await pick('egyenes'); await tidy(page, 'egyenes'); return; } // a rajzolás itt nagyítást kér
    await go('e', 'd3'); assert.deepStrictEqual(await skewed(page), []); assert.strictEqual(bare((await pipesOf(h))[0])[0].length, 2); await act('hpdone'); await quiet(); await pick('egyenes'); await go('e', 'd2'); let l = await pipesOf(h); assert.deepStrictEqual(bare(l[1]), [['aljzat']]); assert.deepStrictEqual(l.map(c => c.way), ['derek', 'egyenes']); await act('hpdone'); await quiet();
    await page.reload(); await page.waitForSelector('.hp-line'); await villany(h, page); await h.press(page.locator('[data-tool="cso"]')); await h.settle(); await surfOf(h, page, 'aljzat'); assert.strictEqual(await on(), 'egyenes', 'ennél a tervnél ez maradt'); await h.press(page.locator('[data-tool="select"]')); await h.settle();
    // a lapján 90 fokra, majd vissza
    if (how === 'toll') return; const start = await h.plan(); await hit(g, [1000, 1250]); assert((await h.title()).startsWith('Cső · '), await h.title()); const way = v => page.locator('#sheet [data-key="room:hp:way"][data-val="' + v + '"]'); assert.strictEqual(await way('egyenes').getAttribute('aria-checked') || await way('egyenes').getAttribute('aria-pressed'), 'true'); assert.strictEqual(await page.locator('[data-act="hpsquare"]').count(), 0, 'szándékosan egyenes'); await tidy(page, 'a cső lapja');
    await h.press(way('derek')); await h.settle(); l = await pipesOf(h); assert.strictEqual(l[1].way, 'derek'); assert.deepStrictEqual(await skewed(page), []); assert.strictEqual(await page.locator('[data-act="hpsquare"]').count(), 0); await act('undo'); assert.deepStrictEqual((await h.plan()).home, start.home);
  });

  await t('csövek 90 fokban, iPad: a lebegő toll alatt látszik a következő szakasz és a hossza, és pont az kerül be', IPAD, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const s = await stylus(h, page, IPAD), { c, g } = s; for (const [on, from, to] of [['fal', 'e', 'd2'], ['fodem', 'l', 'g'], ['aljzat', 'e', 'd3']]) {
      await cso(h, page, g, on); await s.draw([PXY[from]]); await c.rest(); const start = await h.plan(), n = ((await pipesOf(h)) || []).length; await c.hover(await g.at(...PXY[to])); await c.frame(); const d = await inkD(page), say = await g.say(); assert(d.length && !d.some(slanted), on + ': ' + d); const m = say.match(/\d+,\d\d m/); assert(m, on + ': ' + say); assert.deepStrictEqual(await h.plan(), start, 'a lebegés nem módosít');
      await s.draw([PXY[to]]); const l = await pipesOf(h); assert.strictEqual(l.length, n + 1); assert((await g.say()).startsWith('Kész: ' + m[0]), on + ': ' + m[0] + ' / ' + await g.say()); assert.deepStrictEqual((await lines(page, l[n].id)).d.map(x => x.slice(x.indexOf('M'))), d.map(x => x.slice(x.indexOf('M'))), on + ': ugyanaz az út'); await s.click('[data-act="hpdone"]'); await c.rest();
    }
    // üres helyre: az előnézet pontja kerül be; a rajzról lelépve eltűnik
    await s.draw([PXY.e]); await c.rest(); await c.hover(await g.at(1800, 2300)); await c.frame(); const d = await inkD(page); assert(d.length); await c.hover([5, 5]); await c.frame(); assert.strictEqual((await inkD(page)).length, 0); await s.draw([[1800, 2300]]); assert.deepStrictEqual(await inkD(page), d);
  });

  // Derékszögű csövek mindhárom felületen: p aljzat, f födém, w fal
  const SQ = () => PHOME([{ id: 'p', a: 'e', b: 'd1', way: 'derek', runs: [{ on: 'aljzat', pts: [{ id: 'q1', room: 'a', x: 1000, y: 1500 }, { id: 'q2', room: 'a', x: 1000, y: 2300 }, { id: 'q3', room: 'a', x: 3000, y: 2300 }, { id: 'q4', room: 'a', x: 3000, y: 1500 }] }] }, { id: 'f', a: 'l', b: 'g', runs: [{ on: 'fodem', pts: [{ id: 'f1', room: 'b', x: 1500, y: 800 }, { id: 'f2', room: 'b', x: 1500, y: 1500 }] }] },
    { id: 'w', a: 'd1', b: 'd3', runs: [{ on: 'fal', pts: [{ id: 'w1', room: 'a', wall: 'a2', at: 1500, height: 2300 }, { id: 'w2', room: 'a', wall: 'a3', at: 0, height: 2300 }, { id: 'w3', room: 'a', wall: 'a3', at: 400, height: 2300 }] }] }]);
  for (const [label, device, how] of [['telefon', PHONE, 'ujj'], ['iPad', IPAD, 'toll']]) await t('csövek 90 fokban, ' + label + ', ' + how + ': pont, szerelvény, fal és szoba húzásakor is derékszögű marad, közben is, igazodás nélkül is', device, 'lakas1f', async (h, page) => {
    await h.put(SQ()); await h.tab('Lakás'); const hand = await hands(h, page, how, device), g = hand.g; await villany(h, page); assert.deepStrictEqual(await skewed(page), []); await hand.go([2000, 2300]); await hand.rest(); await g.close(); await page.keyboard.press('Escape'); await h.settle();
    const pull = async (what, a, b, open) => {
      const start = await h.plan(), mid = async () => { await rest(page); const d = await inkD(page); assert(d.length, what + ': látszik'); assert(!d.some(slanted), what + ' közben: ' + d.join(' | ')); }; if (open) { await hand.go(open); await hand.rest(); if (await h.sheet()) await g.close(); }
      if (hand.s) await hand.s.draw([a, b], 60, mid); else await g.drag(await g.at(...a), await g.at(...b), mid, 480);
      const end = await h.plan(); assert.notDeepStrictEqual(end.home, start.home, what); assert.deepStrictEqual(await skewed(page), [], what); await hand.rest(); await h.act('undo'); assert.deepStrictEqual((await h.plan()).home, start.home, what + ': egy lépés'); if (await h.sheet()) await g.close(); await page.keyboard.press('Escape'); await h.settle();
    };
    for (const snap of [true, false]) {
      if (!snap) { await cso(h, page, g, 'aljzat'); await h.act('snap'); await g.tool('select'); }
      await pull('aljzatpont', [1000, 2300], [1400, 2650], [2000, 2300]); await pull('födémpont', [5620, 800], [5200, 420], [3000, 800]); await pull('szerelvény', PXY.d1, [3990, 1130]); await pull('lámpa', PXY.l, [2300, 450]); await pull('fal', [4060, 2500], [3700, 2500]); await pull('szoba', [2000, 1800], [1700, 2100]);
    }
  });

  // ---- A lerakott elem újra megfogható a rajzoló eszközökkel ----
  // way: 'toll' | 'ujj' | 'egér'; a mozdulatok mm-ben, off: ennyi képponttal mellette fog
  const grabber = async (h, page, device, way) => {
    const g = await pen(h, page, device), c = way === 'toll' ? await pencil(page) : null, off = (p, d) => [p[0] + d[0], p[1] + d[1]];
    const click = async sel => { await page.locator(sel).first().click(); await h.settle(); }; // a tollhegy után közvetlenül az ujj tenyérnek számítana
    return { g, c, tool: async (grp, id) => { await click('[data-act="ftgroup"][data-v="' + grp + '"]'); await click('[data-tool="' + id + '"]'); },
      drag: async (a, b, d = [0, 0], stop) => { const p = off(await g.at(...a), d), q = off(await g.at(...b), d); if (!c) return g.drag(p, q, stop && (() => rest(page).then(stop))); await c.down('toll', p); await c.to('toll', q); if (stop) await stop(); await c.up('toll'); await h.settle(); },
      tap: async (a, d = [0, 0]) => { const p = off(await g.at(...a), d); if (c) await c.tap('toll', p); else await g.tap(p); await h.settle(); if (c) await c.rest(); },
      close: async () => { if (await h.sheet()) { await page.locator('#sheet [data-act="close"]').click(); await h.settle(); } }, undo: async () => { await page.locator('[data-act="undo"]').first().click(); await h.settle(); } };
  };
  const uncovered = async (page, sel, where) => { const a = await rectOf(page, sel), d = await rectOf(page, '#sheet'); assert(a.b <= d.t || a.t >= d.b || a.r <= d.l || a.l >= d.r, where + ': a lap eltakarja ' + JSON.stringify([a, d])); };
  const DRAWERS = [['epites', 'room'], ['epites', 'ajto'], ['epites', 'ablak'], ['epites', 'atjaro'], ['villany', 'eloszto'], ['villany', 'dugalj'], ['villany', 'kapcsolo'], ['villany', 'lampa'], ['villany', 'kiallas'], ['villany', 'doboz']];
  const WAYS = [['fekvő iPad', PRO, 'toll'], ['iPad', IPAD, 'ujj'], ['telefon', PHONE, 'ujj'], ['gép', DESKTOP, 'egér']];

  for (const [label, device, way] of WAYS) await t('újra megfogható, ' + label + ', ' + way + ': minden rajzoló eszköznél a meglévő szerelvény, elosztó, lámpa és ajtó húzható, koppintva a lapja nyílik, és nem kerül be új elem', device, 'lakas1f', async (h, page) => {
    await h.put(SQ()); await h.tab('Lakás'); const s = await grabber(h, page, device, way), start = await h.plan(), shape = H => [H.rooms.map(r => [r.id, ...r.openings.map(o => o.id)]), H.fittings.map(f => f.id), H.pipes.map(c => c.id)], f = (H, id) => H.fittings.find(x => x.id === id);
    const it = [['d2', PXY.d2, [3990, 1000], H => near(f(H, 'd2').at, 1000, 60), 'Dugalj'], ['e', PXY.e, [10, 1000], H => near(f(H, 'e').at, 2000, 60), 'Elosztószekrény'], ['l', PXY.l, [1500, 1200], H => { near(f(H, 'l').x, 1500, 60); near(f(H, 'l').y, 1200, 60); }, 'Mennyezeti lámpa'], ['x', [3050, 2990], [2450, 2990], H => near(H.rooms[0].openings[0].left, 1100, 60), 'Ajtó']];
    for (const [grp, id] of DRAWERS) { await s.tool(grp, id); for (const [what, a, b, check, title] of it) {
      const why = id + ' / ' + what, live = what === 'e' || what === 'l' ? async () => { const d = await inkD(page); assert(d.length && !d.some(slanted), why + ': a cső közben követi'); assert.deepStrictEqual(await h.plan(), start, why + ': közben a terv nem változik'); } : null;
      await s.drag(a, b, [0, 0], live); const H = (await h.plan()).home; assert.deepStrictEqual(shape(H), shape(start.home), why + ': új elem készült'); check(H); await s.close(); await s.undo(); assert.deepStrictEqual(await h.plan(), start, why + ': egy húzás egy lépés'); assert(await undoOff(page), why);
      await s.tap(a); assert(await h.sheet(), why + ': nem nyílt lap'); assert((await h.title()).startsWith(title), why + ': ' + await h.title()); assert.deepStrictEqual(await h.plan(), start, why + ': a koppintás módosított'); await uncovered(page, what === 'x' ? '.geo [data-op="x"]' : '.hf-sym[data-ft="' + what + '"]', why); await s.close();
      assert.strictEqual(await page.locator('.hd-tools [aria-checked="true"]').getAttribute('data-tool'), id, 'az eszköz bekapcsolva marad');
    } }
  });

  for (const [label, device, way] of WAYS) await t('újra megfogható, ' + label + ', ' + way + ': a most lerakott elem kijelölt, zárás és eszközváltás nélkül rögtön húzható, a lap nem takarja, utána tehető a következő; mellé is letehető', device, 'lakas1f', async (h, page) => {
    await magaban(page); await h.put(FROOMS()); await h.tab('Lakás'); const s = await grabber(h, page, device, way); let n = 0; const start = await h.plan();
    for (const [id, a, b] of [['eloszto', [10, 1500], [10, 1000]], ['dugalj', [1000, 10], [1600, 10]], ['dugalj', [7110, 1000], [7110, 2300]], ['kapcsolo', [2000, 2990], [1500, 2990]], ['lampa', [2000, 1500], [2600, 1300]], ['doboz', [5000, 1500], [5600, 2000]]]) {
      await s.tool('villany', id); await s.tap(a); n++; let l = await fits(h), q = l[l.length - 1]; assert.strictEqual(l.length, n, id); assert.strictEqual(await page.locator('.home-plan .hf-sym.on').getAttribute('data-ft'), q.id, id + ': kijelölt'); await uncovered(page, '.hf-sym[data-ft="' + q.id + '"]', id);
      const was = await h.plan(); await s.drag(a, b); l = await fits(h); assert.strictEqual(l.length, n, id + ': húzva új készült'); const z = l[l.length - 1]; assert(z.id === q.id && (z.at !== q.at || z.x !== q.x), id + ': nem mozdult'); assert(await h.sheet(), id + ': a lapja nyitva marad'); await uncovered(page, '.hf-sym[data-ft="' + q.id + '"]', id + ' húzás után');
      await s.undo(); assert.deepStrictEqual(await h.plan(), was, id + ': egy lépés'); await s.drag(a, b);
    }
    // a lap miatt feljebb csúszott rajz a bezáráskor visszacsúszik, így nem vándorol el
    await s.close(); { const v = await s.g.view(), was = await h.plan(); await s.tap([5000, 2900]); await uncovered(page, '.hf-sym.on', 'alul'); await s.drag([5000, 2900], [6500, 2900]); await uncovered(page, '.hf-sym.on', 'alul, húzva'); if (way === 'toll') assert.deepStrictEqual(await s.g.view(), v, 'a lap nem az elem fölött nyílik, így a rajz nem mozdul'); await s.close(); assert.deepStrictEqual(await s.g.view(), v); await s.undo(); await s.undo(); assert.deepStrictEqual(await h.plan(), was); }
    // szorosan mellé: tollnál, egérnél 8, ujjnál 22 képpontnál messzebb már új kerül le
    await s.tool('villany', 'dugalj'); const d = way === 'ujj' ? 27 : 28; await s.tap([1600, 10], [-d, 0]); assert.strictEqual((await fits(h)).length, ++n, 'mellé'); await s.close(); await s.tap([1600, 10], [way === 'ujj' ? 12 : 3, 0]); assert.strictEqual((await fits(h)).length, n, 'a közelébe koppintva az nyílik'); assert((await h.title()).startsWith('Dugalj')); await s.close();
    // nyílás: letétel után rögtön húzható
    await s.tool('epites', 'ajto'); await s.drag([5000, 10], [5900, 10]); let o = (await h.plan()).home.rooms[1].openings; assert.strictEqual(o.length, 1); await uncovered(page, '.geo [data-op="' + o[0].id + '"]', 'ajtó'); await s.drag([5400, 10], [6000, 10]); const z = (await h.plan()).home.rooms[1].openings; assert.strictEqual(z.length, 1); near(z[0].left - o[0].left, 600, 60); assert.strictEqual(z[0].width, o[0].width); assert.notDeepStrictEqual(await h.plan(), start);
  });

  await t('újra megfogható, iPad, toll: két közeli elem közül a közelebbi; 8 képpontig koppintás; a fogás helye a toll alatt marad; tenyér és megszakítás nem módosít', PRO, 'lakas1f', async (h, page) => {
    await h.put(PHOME(null, { fittings: [PF('d1', 'dugalj', 'a1', 1500, 300), PF('d2', 'dugalj', 'a1', 1700, 300), PF('k', 'kapcsolo', 'b2', 1500, 1100)] })); await h.tab('Lakás'); const s = await stylus(h, page, PRO), { c, g } = s, start = await h.plan(), at = async id => (await fits(h)).find(f => f.id === id).at; await villany(h, page); await s.tool('lampa');
    await s.draw([[1540, 60], [1040, 60]], 60); assert((await at('d1')) < 1100 && (await at('d2')) === 1700); await s.close(); await s.undo(); await c.rest(); await s.draw([[1680, 60], [2180, 60]]); assert((await at('d2')) > 2100 && (await at('d1')) === 1500); await s.close(); await s.undo(); assert.deepStrictEqual(await h.plan(), start);
    // 8 képpontig koppintás, fölötte húzás
    const p = await g.at(7060, 1500); await c.down('toll', p); await c.to('toll', [p[0], p[1] + 7]); await c.up('toll'); await h.settle(); assert.deepStrictEqual(await h.plan(), start); assert((await h.title()).startsWith('Egypólusú kapcsoló')); await s.close(); await c.down('toll', p); await c.to('toll', [p[0], p[1] + 40]); const M = await page.$eval('.hd-ink .hf-sym', e => new DOMMatrix(getComputedStyle(e).transform).f), S = await rectOf(page, '.home-plan'); near(M + S.t, (await g.at(7120, 1500))[1] + 40, 4, 'a toll alatt');
    for (const [why, stop] of [['megszakítva', () => c.cancel('toll')], ['háttér', s.hide], ['fókusz', s.blur]]) { await stop(); await s.still(start, why); if (why !== 'megszakítva') await c.up('toll'); await h.settle(); assert.deepStrictEqual(await h.plan(), start, why); assert.strictEqual(await page.locator('dialog.hd-away').count(), 0); await s.close(); await c.rest(); await c.down('toll', p); await c.to('toll', [p[0], p[1] + 40]); } await c.cancel('toll');
    await s.click('[data-act="ftgroup"][data-v="epites"]'); await s.tool('ablak'); await c.down('toll', await g.at(3050, 2990)); await c.to('toll', await g.at(2450, 2990)); await c.cancel('toll'); await s.still(start, 'ajtó'); assert(await undoOff(page));
  });

  for (const [label, device, way] of [WAYS[0], WAYS[2], WAYS[3]]) await t('újra megfogható, cső, ' + label + ', ' + way + ': a pontja és az egyenes része húzható a Cső eszköznél és Kijelölésnél is; a fali rész nem; a szerelvény végpont marad; a Falak eszköz rajzol', device, 'lakas1f', async (h, page) => {
    await h.put(SQ()); await h.tab('Lakás'); const s = await grabber(h, page, device, way), start = await h.plan(), p = async id => (await pipesOf(h)).find(c => c.id === id), back = async why => { assert.deepStrictEqual(await skewed(page), [], why); await s.close(); await s.undo(); assert.deepStrictEqual(await h.plan(), start, why); assert(await undoOff(page), why); };
    await s.tool('villany', 'cso');
    await s.drag([1000, 2300], [1400, 2650]); let q = (await p('p')).runs[0].pts; near(q.find(x => x.id === 'q2').x, 1400, 60); near(q.find(x => x.id === 'q2').y, 2650, 60); await back('pont');
    await s.drag([2000, 2300], [2300, 2700], [0, 0], async () => { const d = await inkD(page); assert(d.length && !d.some(slanted), d.join()); assert.deepStrictEqual(await h.plan(), start); }); q = (await p('p')).runs[0].pts; assert.deepStrictEqual(q.map(x => x.x), [1000, 1000, 3000, 3000], 'csak merőlegesen'); near(q[1].y, 2700, 60); assert.strictEqual(q[1].y, q[2].y); await back('egyenes rész');
    await s.tap([2000, 2300]); assert((await h.title()).startsWith('Cső · ')); assert.deepStrictEqual(await h.plan(), start); await s.close();
    await s.drag([4000, 2300], [3500, 2300]); assert.deepStrictEqual(await h.plan(), start, 'a fali cső nem jön el a faltól'); await s.close();
    await s.tap(PXY.e); assert(!await h.sheet(), 'a szerelvény a cső vége'); assert((await s.g.say()).startsWith('Innen indul'), await s.g.say()); await s.tap(PXY.d2); assert.strictEqual((await pipesOf(h)).length, 4); await page.locator('[data-act="hpdone"]').click(); await h.settle(); await s.undo(); assert.deepStrictEqual(await h.plan(), start);
    if (way !== 'ujj') { await s.tool('villany', 'select'); await s.drag([2000, 2300], [2000, 2700]); q = (await p('p')).runs[0].pts; assert.strictEqual(q.length, 4); near(q[1].y, 2700, 60); assert.strictEqual(q[1].y, q[2].y); await back('Kijelölés'); await s.tool('epites', 'select'); await s.drag([2000, 2300], [2000, 2700]); near((await p('p')).runs[0].pts[1].y, 2700, 60); assert.deepStrictEqual((await h.plan()).home.rooms, start.home.rooms); await back('Kijelölés, Építés'); }
    await s.tool('epites', 'walls'); await s.tap([3990, 500]); assert(!await h.sheet()); assert.strictEqual(await page.locator('[data-act="penback"]').count(), 1, 'első sarok'); assert.deepStrictEqual(await h.plan(), start);
  });

  await t('újra megfogható, fekvő iPad, toll: használati próba: elosztó, három dugalj, kapcsoló, lámpa; mindegyik rögtön odébb tehető, a magasság átírható, majd cső rajzolható, közben semmit nem kell bezárni', PRO, 'lakas1f', async (h, page) => {
    await magaban(page); await h.put(FROOMS()); await h.tab('Lakás'); const s = await grabber(h, page, PRO, 'toll'); await villany(h, page); let n = 0, tool = '';
    for (const [id, a, b] of [['eloszto', [10, 1500], [10, 900]], ['dugalj', [1000, 10], [1500, 10]], ['dugalj', [2500, 10], [3000, 10]], ['dugalj', [7110, 1500], [7110, 2000]], ['kapcsolo', [2400, 2990], [2300, 2990]], ['lampa', [2000, 1500], [2600, 1800]]]) { if (id !== tool) await s.tool('villany', tool = id); await s.tap(a); await s.drag(a, b); assert.strictEqual((await fits(h)).length, ++n, id); }
    await s.tap([1500, 10]); await h.write(page.locator('#sheet [data-key="room:ft:height"]'), '110'); assert.deepStrictEqual((await fits(h)).map(f => f.height), [1500, 1100, 300, 300, 1100, undefined]);
    await s.tool('villany', 'cso'); await page.locator('[data-act="hpon"][data-v="aljzat"]').click(); await h.settle(); await s.tap([10, 900]); await s.tap([1500, 2000]); await s.tap([2300, 2990]); assert.strictEqual((await pipesOf(h)).length, 1); await tidy(page, 'cső'); await s.drag([1500, 1500], [1000, 1500]); const [c] = await pipesOf(h); near(c.runs[0].pts[0].x, 1000, 60); assert.deepStrictEqual(await skewed(page), []);
  });

  for (const [label, device] of ALL.filter(x => x[0] !== 'gép')) await t('csövek 90 fokban, ' + label + ': a régi átlós cső magától nem változik; Igazítás 90 fokba egyenként vagy mind egyszerre, egy lépésben', device, 'lakas1f', async (h, page) => {
    const x = PHOME([{ id: 'p', a: 'e', b: 'd1', size: 20, runs: [{ on: 'aljzat', pts: [{ id: 'q1', room: 'a', x: 2000, y: 2300 }] }] }, { id: 'f', a: 'l', b: 'g', size: 20, runs: [{ on: 'fodem', pts: [] }] }, { id: 'w', a: 'e', b: 'd2', size: 20, runs: [{ on: 'fal', pts: [] }] }]); await h.put(x); await h.tab('Lakás'); const g = await pen(h, page, device), start = await h.plan(); assert.deepStrictEqual(start.home.pipes, x.pipes, 'megnyitva változatlan'); assert.deepStrictEqual(await skewed(page), ['p', 'f', 'w']); await villany(h, page);
    const open = async () => { if (await h.sheet()) return; await hit(g, [2000, 2300]); assert((await h.title()).startsWith('Cső · '), await h.title()); }; await open(); const b = page.locator('[data-act="hpsquare"]'); assert.deepStrictEqual(await b.allInnerTexts(), ['Igazítás 90 fokba', 'Mind a 3 átlós cső']); await tidy(page, 'igazítás'); await h.act('hpsquare'); assert.deepStrictEqual(await skewed(page), ['f', 'w']); assert((await toastOf(page)).includes('90 fokba igazítva')); assert.strictEqual(await b.count(), 0);
    await h.act('undo'); assert.deepStrictEqual((await h.plan()).home, start.home); await open(); await h.press(b.nth(1)); await h.settle(); assert.deepStrictEqual(await skewed(page), []); const H = (await h.plan()).home; assert.deepStrictEqual([H.pipes.map(c => c.a + c.b), H.fittings], [start.home.pipes.map(c => c.a + c.b), start.home.fittings]); await h.act('undo'); assert.deepStrictEqual((await h.plan()).home, start.home, 'egy lépés'); assert(await undoOff(page));
  });

  await t('csövek 90 fokban, telefon: sarok törlésekor a másik oldalon törik, vagy megmondja, miért marad', PHONE, 'lakas1f', async (h, page) => {
    await h.put(PHOME([{ id: 'f', a: 'l', b: 'g', runs: [{ on: 'fodem', pts: [{ id: 'f1', room: 'b', x: 2990, y: 800 }] }] }])); await h.tab('Lakás'); const g = await pen(h, page, PHONE), start = await h.plan(); await villany(h, page); await hit(g, [5000, 800]); assert((await h.title()).startsWith('Cső · ')); await hit(g, [7110, 800]); assert.strictEqual(await page.locator('.hp-dot.on').count(), 1); await h.act('hpptdel');
    const r = bare((await pipesOf(h))[0]); assert.deepStrictEqual(await skewed(page), []); if (JSON.stringify((await h.plan()).home) === JSON.stringify(start.home)) assert((await toastOf(page)).includes('90 fok')); else assert.deepStrictEqual(r, [['fodem', ['a', 2000, 1500]]]);
  });

  await t('toll, iPad: minden rajzoló eszközzel a toll rajzol, letett tenyérrel is; egy mozdulat egy visszavonható lépés', IPAD, 'lakas1f', async (h, page) => {
    await magaban(page); await h.put(FROOMS()); await h.tab('Lakás'); const s = await stylus(h, page, IPAD), start = await h.plan(); let group = 'epites';
    const made = async (id, strokes, check, g = 'epites') => {
      if (g !== group) { await s.click('[data-act="ftgroup"][data-v="' + g + '"]'); group = g; }
      for (const palm of [0, 60, 480]) {
        await s.tool(id); for (const p of strokes.slice(0, -1)) { await s.draw(p, palm); assert.deepStrictEqual(await h.plan(), start, id + ': félkész'); } await s.draw(strokes[strokes.length - 1], palm);
        await check((await h.plan()).home); await s.close(); await s.undo(); assert.deepStrictEqual(await h.plan(), start, id + ', ' + palm); assert(await undoOff(page), id + ': egynél több lépés'); await s.close(); if (palm) await s.c.rest();
      }
    };
    const about = (a, b, tol = 80) => assert(Math.abs(a - b) <= tol, a + ' ~ ' + b);
    await made('room', [[[300, 3700], [2500, 5500]]], H => { assert.strictEqual(H.rooms.length, 3); about(size(H.rooms[2])[0], 2200, 160); about(size(H.rooms[2])[1], 1800, 160); });
    await made('walls', [[300, 3700], [2500, 3700], [2500, 5500], [300, 5500], [300, 3700]].map(p => [p]), H => { assert.strictEqual(H.rooms.length, 3); assert.strictEqual(H.rooms[2].walls.length, 4); });
    for (const type of ['ajto', 'ablak', 'atjaro']) await made(type, [[[1000, 15], [2000, 15]]], H => { const o = H.rooms[0].openings; assert.strictEqual(o.length, 2); assert.strictEqual(o[1].type, type); about(o[1].left, 1000); about(o[1].width, 1000, 120); });
    for (const id of ['eloszto', 'dugalj', 'kapcsolo', 'lampa', 'kiallas', 'doboz']) await made(id, [[[1500, 15]]], H => { assert.strictEqual(H.fittings.length, 1); assert.strictEqual(H.fittings[0].wall, 'a1'); about(H.fittings[0].at, 1500); if (id === 'doboz') assert.strictEqual(H.fittings[0].height, H.rooms[0].height - 300, 'a doboz a csövezés magasságában'); }, 'villany');
    await made('dugalj', [[[1500, 15], [2500, 15]]], H => { assert.strictEqual(H.fittings.length, 1); about(H.fittings[0].at, 2500); }, 'villany');
  });

  await t('toll, iPad: a cső is tollal rajzolható, letett tenyérrel is; a tenyér egyedül, közvetlenül a toll után semmit nem tesz', IPAD, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const s = await stylus(h, page, IPAD), start = await h.plan(); await s.click('[data-act="ftgroup"][data-v="villany"]'); await s.tool('cso');
    for (const palm of [0, 60, 480]) {
      await s.draw([PXY.e], palm); await s.draw([[900, 1500], [1000, 2300]], palm); assert.deepStrictEqual(await h.plan(), start, 'félkész'); await s.draw([[3000, 2300]], palm); await s.draw([PXY.d1], palm); const l = await pipesOf(h); assert.deepStrictEqual(l.map(c => [c.a, c.b, c.runs.reduce((n, r) => n + r.pts.length, 0)]), [['e', 'd1', 4]]);
      await s.undo(); await s.click('[data-act="undo"]:not(:disabled), [data-tool="cso"]'); if ((await h.plan()).home.pipes) assert.deepStrictEqual(await pipesOf(h), []); while (await page.locator('[data-act="hpback"]').count()) await s.click('[data-act="hpback"]'); assert.deepStrictEqual((await h.plan()).home.fittings, start.home.fittings); await s.c.rest();
    }
    // tenyér a toll után: minden eszköznél hatástalan, akárhová ér és akármeddig marad
    const now = await h.plan(), c = s.c; for (const [g, tools] of [['villany', ['dugalj', 'lampa', 'cso', 'select']], ['epites', ['select', 'room', 'walls', 'ajto']]]) { await s.click('[data-act="ftgroup"][data-v="' + g + '"]'); for (const id of tools) {
      await s.tool(id); await c.down('toll', await s.g.at(-300, -500)); await c.cancel('toll'); await c.tap('tenyér', await s.g.at(1500, 15)); await s.still(now, id + ', koppintás'); assert(!await h.sheet(), id);
      await c.down('toll', await s.g.at(-300, -500)); await c.cancel('toll'); await c.down('tenyér', await s.g.at(1500, 15)); await c.wait(460); await c.to('tenyér', await s.g.at(2600, 900)); await c.up('tenyér'); await s.still(now, id + ', húzás'); assert(!await h.sheet(), id); assert.strictEqual(await page.locator('[data-act="hpback"], [data-act="penback"]').count(), 0, id);
    } }
  });

  await t('toll, iPad: Kijelölésnél tartás nélkül megfogja a szobát, falat, nyílást, szerelvényt, csövet és csőpontot, letett tenyérrel is; üres helyről a rajzot tolja', IPAD, 'lakas1f', async (h, page) => {
    const x = PHOME([{ id: 'p', a: 'e', b: 'd1', runs: [{ on: 'aljzat', pts: [{ id: 'q1', room: 'a', x: 1000, y: 2300 }, { id: 'q2', room: 'a', x: 3000, y: 2300 }] }] }]); x.rooms[1].at.x = 5500; await h.put(x); await h.tab('Lakás'); const s = await stylus(h, page, IPAD), start = await h.plan(), v0 = await s.g.view(); await s.tool('select');
    const pull = async (what, a, b, check) => { for (const palm of [0, 60, 480]) {
      const v = await s.g.view(); await s.draw([a, b], palm, async () => assert.deepStrictEqual(await h.plan(), start, what + ': közben a terv nem változik')); const p = await h.plan(); check(p.home); assert.deepStrictEqual(await s.g.view(), v, what + ': a rajz elmozdult'); if (what[0] !== '+') assert(!await h.sheet(), what); await s.undo(); assert.deepStrictEqual(await h.plan(), start, what); assert(await undoOff(page), what + ': egynél több lépés'); if (palm) await s.c.rest(); } };
    const about = (a, b) => assert(Math.abs(a - b) <= 90, a + ' ~ ' + b), roomB = H => H.rooms[1];
    await pull('szoba', [7000, 1600], [7000, 2600], H => about(roomB(H).at.y, 1000)); await pull('fal', [7000, 2990], [7000, 3600], H => { about(size(roomB(H))[1], 3600); about(roomB(H).at.y, 0); }); await pull('nyílás', [3050, 2990], [2450, 2990], H => about(H.rooms[0].openings[0].left, 1100));
    await pull('szerelvény', PXY.d2, [3990, 900], H => about(H.fittings.find(f => f.id === 'd2').at, 900)); await pull('mennyezeti lámpa', PXY.l, [1500, 1200], H => about(H.fittings.find(f => f.id === 'l').x, 1500));
    await s.click('[data-act="ftgroup"][data-v="villany"]'); await pull('cső', [2000, 2300], [2000, 2700], H => { assert.strictEqual(H.pipes[0].runs[0].pts.length, 2); H.pipes[0].runs[0].pts.forEach(q => about(q.y, 2700)); });
    // a rövid koppintás a lapot nyitja, pontosan egyszer; a nyitott cső pontja húzható
    const tap = async (p, title, palm) => { await s.draw([p], palm); assert.strictEqual(await h.sheet(), true, title); assert((title === 'Háló' ? await h.input('Szoba neve').inputValue() : await h.title()).startsWith(title), await h.title()); assert.deepStrictEqual(await h.plan(), start); await s.c.wait(400); assert(await h.sheet(), title + ': bezárult'); };
    await tap([2000, 2300], 'Cső'); await pull('+csőpont', [3000, 2300], [3300, 2700], H => { about(H.pipes[0].runs[0].pts[1].x, 3300); assert.strictEqual(H.pipes[0].runs[0].pts.length, 2); }); await s.close();
    await s.click('[data-act="ftgroup"][data-v="epites"]'); await s.c.rest(); for (const [p, title] of [[PXY.d1, 'Dugalj'], [[3050, 2990], 'Ajtó'], [[7000, 1600], 'Háló'], [[7000, 2990], 'Új']]) for (const palm of [0, 60]) { await s.fit(); await s.c.rest(); if (title === 'Új') { await s.draw([p], palm); assert(await h.sheet(), 'fal'); const t1 = await h.title(); await s.close(); await s.c.rest(); await s.g.tap(await s.g.at(...p)); assert.strictEqual(await h.title(), t1, 'ujjal ugyanaz'); } else await tap(p, title, palm); await s.close(); await s.c.rest(); }
    // kézremegés: még koppintás; a nyitott lap mellett is megfogható a szoba, az üres helyre koppintva a lap bezárul
    let q = await s.g.at(7000, 1600); await s.c.down('toll', q); await s.c.to('toll', [q[0] + 5, q[1] - 4], 2); await s.c.up('toll'); await h.settle(); assert(await h.sheet()); await s.draw([[7000, 1600], [7000, 2200]]); assert(Math.abs(roomB((await h.plan()).home).at.y - 600) <= 90, JSON.stringify(roomB((await h.plan()).home).at)); await s.undo(); assert.deepStrictEqual(await h.plan(), start); await s.close();
    // üres helyről a rajzot tolja; a szobára lépve sem fog meg semmit
    await s.fit(); assert.deepStrictEqual(await s.g.view(), v0); q = await s.g.at(4800, 1500); await s.c.down('toll', q); await s.c.down('tenyér', [q[0] + 80, q[1] + 60]); await s.c.to('toll', [q[0] - 90, q[1] + 50]); await s.c.up('toll'); await s.c.up('tenyér'); const v = await s.g.view(); assert(Math.abs(v[1] - v0[1] + 90) <= 2 && Math.abs(v[2] - v0[2] - 50) <= 2 && v[0] === v0[0], v + ' ' + v0); assert(!await h.sheet()); await s.still(start, 'tolás');
  });

  await t('toll, iPad: a toll első használata után rajzoló eszköznél egy ujj tol, két ujj nagyít; „Rajzolás ujjal” kapcsolóval újra rajzol; mindkettő megmarad, a tervbe nem kerül', IPAD, 'lakas1f', async (h, page) => {
    await h.put(FROOMS()); await h.tab('Lakás'); const s = await stylus(h, page, IPAD), { c, g } = s, start = await h.plan(), none = async () => assert.strictEqual(await page.locator(s.finger).count(), 0);
    // toll nélkül, és amíg a toll nem ér a rajzhoz, minden a régi
    await none(); await g.tool('room'); await none(); await c.hover(await g.at(2000, 5000)); await c.tap('toll', await page.locator('[data-tool="room"]').boundingBox().then(b => [b.x + b.width / 2, b.y + b.height / 2])); await c.rest(); await none(); await g.drag(await g.at(300, 3700), await g.at(2500, 5500)); assert.strictEqual((await g.home()).rooms.length, 3); await g.close(); await h.act('undo'); await none();
    // egy tollvonás után megjelenik a kapcsoló, kikapcsolva
    await s.draw([[300, 3700], [2500, 5500]]); assert.strictEqual((await g.home()).rooms.length, 3); await s.close(); await s.undo(); assert.strictEqual(await s.checked(), 'false'); await tidy(page, 'sáv'); await c.rest();
    const slides = async why => { const v = await g.view(), a = await g.at(4800, 4200); await g.T('touchStart', a); for (let i = 1; i <= 6; i++) { await g.T('touchMove', [a[0] - i * 10, a[1] + i * 40 / 6]); await page.waitForTimeout(16); } await page.waitForTimeout(30); await g.T('touchEnd'); await h.settle(); const w = await g.view(); assert(Math.abs(w[1] - v[1] + 60) <= 2 && Math.abs(w[2] - v[2] - 40) <= 2 && w[0] === v[0], why + ': ' + v + ' ' + w); await s.still(start, why); await g.tap(await g.at(1500, 15)); await g.drag(await g.at(3050, 2990), await g.at(3050, 2990), null, 480); await s.still(start, why); assert(!await h.sheet(), why); await s.fit(); };
    for (const id of ['room', 'walls', 'ajto', 'ablak', 'atjaro']) { await g.tool(id); await slides(id); } await villany(h, page); for (const id of ['eloszto', 'dugalj', 'kapcsolo', 'lampa', 'kiallas', 'doboz', 'cso']) { await g.tool(id); await slides(id); } await g.tool('select'); await none();
    await h.press(page.getByRole('tab', { name: 'Építés' })); await h.settle(); await g.tool('room'); const v = await g.view(); await g.T('touchStart', [300, 500]); await g.T('touchStart', [300, 500], [400, 500]); for (let i = 1; i <= 5; i++) await g.T('touchMove', [300 - i * 10, 500], [400 + i * 10, 500]); await g.T('touchEnd'); await h.settle(); assert(Math.abs((await g.view())[0] / v[0] - 2) < .05); await s.still(start, 'két ujj'); await s.fit();
    // a lent maradt tenyér mellett az ujj is tol
    await s.draw([[-300, -500]]); await c.down('tenyér', await g.at(3000, 2000)); await c.rest(); { const a = await g.at(4800, 4200), v = await g.view(); await c.down('ujj', a); await c.to('ujj', [a[0] - 50, a[1]]); await c.up('ujj'); await c.up('tenyér'); const w = await g.view(); assert(Math.abs(w[1] - v[1] + 50) <= 2 && w[0] === v[0], v + ' ' + w); await s.still(start, 'tenyér mellett'); await s.fit(); }
    // Kijelölésnél az ujj a régi: koppintás, tartás után húzás
    await g.tool('select'); await g.tap(await g.at(1500, 1800)); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Nappali'); await g.close(); await g.drag(await g.at(5600, 1500), await g.at(5600, 2300), null, 480); assert((await g.home()).rooms[1].at.y > 600); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
    // bekapcsolva az ujj rajzol, a fölötte lebegő toll nem zavarja; a tenyér a tollnál akkor sem számít
    await g.tool('room'); await h.act('fingerdraw'); assert.strictEqual(await s.checked(), 'true'); await g.drag(await g.at(300, 3700), await g.at(2500, 5500), async () => { await c.hover(await g.at(2600, 5400)); assert.strictEqual(await page.locator('.hd-ink .size').count(), 2, 'a lebegő toll megszakította'); }); assert.strictEqual((await g.home()).rooms.length, 3); await g.close(); await h.act('undo'); await s.draw([[300, 3700], [2500, 5500]], 60); assert.strictEqual((await g.home()).rooms.length, 3); await s.close(); await s.undo(); assert.deepStrictEqual(await h.plan(), start);
    const keep = async on => { await page.reload(); await page.waitForSelector('.home-plan'); await g.tool('room'); assert.strictEqual(await s.checked(), on); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page)); }; await keep('true'); await h.act('fingerdraw'); assert.strictEqual(await s.checked(), 'false'); await keep('false');
  });

  await t('toll, iPad: félbeszakadt mozdulat (toll elvéve, háttérbe kerülés, fókuszvesztés) nem módosítja a tervet, és a következő mozdulat rendben indul', IPAD, 'lakas1f', async (h, page) => {
    await h.put(PHOME([{ id: 'p', a: 'e', b: 'd1', runs: [{ on: 'aljzat', pts: [{ id: 'q1', room: 'a', x: 1000, y: 2300 }, { id: 'q2', room: 'a', x: 3000, y: 2300 }] }] }])); await h.tab('Lakás'); const s = await stylus(h, page, IPAD), { c, g } = s, start = await h.plan();
    const G = [['epites', 'room', [300, 3700], [2500, 5500]], ['epites', 'ablak', [1000, 15], [2000, 15]], ['epites', 'select', [5600, 1600], [5600, 2600]], ['epites', 'select', [5600, 2990], [5600, 3600]], ['epites', 'select', [3050, 2990], [2450, 2990]], ['villany', 'dugalj', [1500, 15], [2500, 15]], ['villany', 'select', PXY.d2, [3990, 900]], ['villany', 'select', [2000, 2300], [2000, 2700]]];
    for (const [group, id, a, b] of G) { await s.click('[data-act="ftgroup"][data-v="' + group + '"]'); await s.tool(id);
      for (const [why, stop] of [['megszakítva', () => c.cancel('toll')], ['háttér', s.hide], ['fókusz', s.blur]]) {
        await c.down('toll', await g.at(...a)); await c.to('toll', await g.at(...b)); await stop(); await s.still(start, why + ' ' + id); if (why !== 'megszakítva') { await c.to('toll', await g.at(...a)); await c.up('toll'); await s.still(start, why + ' ' + id); } assert(!await h.sheet(), why + ' ' + id); assert(await undoOff(page));
        await s.draw([a, b]); assert.notDeepStrictEqual(await h.plan(), start, 'utána nem indul: ' + why + ' ' + id); await s.close(); await s.undo(); assert.deepStrictEqual(await h.plan(), start);
      } }
    // ujjal is
    await s.click('[data-act="ftgroup"][data-v="epites"]'); await s.tool('room'); await c.rest(); await h.act('fingerdraw'); for (const stop of [() => c.cancel('ujj'), s.hide, s.blur]) { await c.down('ujj', await g.at(300, 3700)); await c.to('ujj', await g.at(2500, 5500)); await stop(); await s.still(start, 'ujj'); await c.up('ujj').catch(() => {}); await s.still(start, 'ujj'); await g.drag(await g.at(300, 3700), await g.at(2500, 5500)); assert.strictEqual((await g.home()).rooms.length, 3); await g.close(); await h.act('undo'); }
    // Escape után a mozdulat maradéka sem rajzol
    await c.down('toll', await g.at(300, 3700)); await c.to('toll', await g.at(2500, 5500)); await page.keyboard.press('Escape'); await c.to('toll', await g.at(2000, 5000)); await c.up('toll'); await s.still(start, 'Escape'); assert(!await h.sheet());
  });

  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD], ['fekvő iPad', PRO], ['fektetett telefon', SIDE]]) await t('toll, ' + label + ': a „Rajzolás ujjal” kapcsolóval az eszközsáv minden eszköznél elfér, a gombok elég nagyok', device, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const s = await stylus(h, page, device);
    const fits = async where => { await tidy(page, where); const bad = await page.evaluate(() => { const R = e => e.getBoundingClientRect(), s = document.querySelector('.hd-strip'), S = R(s), say = s.querySelector('.hd-say'), r = document.createRange(), out = []; r.selectNodeContents(say); const T = R(r), B = [...s.querySelectorAll('button')].filter(b => R(b).width).map(b => [b.getAttribute('aria-label') || b.textContent, R(b)]);
      if (innerHeight > 500 && (T.top < S.top - 1 || T.bottom > S.bottom + 1)) out.push('a szöveg magasabb a sávnál: ' + T.height + ' / ' + S.height); if (T.left < 0 || T.right > innerWidth) out.push('a szöveg kilóg'); B.forEach(([n, b], i) => { if (b.left < 0 || b.right > innerWidth || b.width < 43.9 || b.height < 43.9) out.push(n + ' ' + b.width + '×' + b.height); if (T.left < b.right - 1 && b.left < T.right - 1 && T.top < b.bottom - 1 && b.top < T.bottom - 1) out.push('a szöveg takarja: ' + n); B.slice(i + 1).forEach(([m, q]) => { if (b.left < q.right - 1 && q.left < b.right - 1 && b.top < q.bottom - 1 && q.top < b.bottom - 1) out.push(n + ' × ' + m); }); }); return out; }); assert.deepStrictEqual(bad, [], where); };
    await s.tool('walls'); await s.draw([[500, 500]]); assert.strictEqual(await page.locator(s.finger).count(), 1); await fits('félkész falak'); await s.draw([[2500, 500]]); await s.draw([[2500, 2500]]); await fits('három sarok'); await s.click('[data-act="penback"]'); while (await page.locator('[data-act="penback"]').count()) await s.click('[data-act="penback"]');
    for (const id of ['room', 'walls', 'ajto', 'ablak', 'atjaro', 'select']) { await s.tool(id); await fits(id); } await s.click('[data-act="ftgroup"][data-v="villany"]'); for (const id of ['eloszto', 'dugalj', 'kapcsolo', 'lampa', 'kiallas', 'doboz', 'cso']) { await s.tool(id); await fits(id); } await s.draw([PXY.e]); await fits('a cső kezdete'); await s.draw([[1000, 2300]]); await fits('félkész cső');
  });

  await t('toll, gép: touch események nélküli toll is rajzol, húz és koppint, egyszer', DESKTOP, 'lakas1f', async (h, page) => {
    await h.put(FROOMS()); await h.tab('Lakás'); const g = await pen(h, page, DESKTOP), start = await h.plan(), cdp = await page.context().newCDPSession(page), send = (type, [x, y], down) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !down ? 'none' : 'left', buttons: down ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'pen' });
    const go = async (a, b) => { const p = await g.at(...a), q = await g.at(...(b || a)); await send('mouseMoved', p); await send('mousePressed', p, true); if (b) for (let i = 1; i <= 8; i++) await send('mouseMoved', [p[0] + (q[0] - p[0]) * i / 8, p[1] + (q[1] - p[1]) * i / 8], true); await send('mouseReleased', q); await h.settle(); };
    await go([5600, 1500], [5600, 2300]); assert((await g.home()).rooms[1].at.y > 600); assert(!await h.sheet()); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); await go([5600, 1500]); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Háló'); await g.close(); await g.tool('room'); await go([300, 3700], [2500, 5500]); assert.strictEqual((await g.home()).rooms.length, 3); await g.close(); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
    await g.drag(await g.at(300, 3700), await g.at(2500, 5500)); assert.strictEqual((await g.home()).rooms.length, 3, 'az egér továbbra is rajzol');
  });

  // ---- Megfogható pontok ----
  // A pontok a képernyőn: { neve: [x, y, szélesség, magasság] }
  const knobs = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.home-plan > .hd-grips .hd-grip')].map(g => { const r = g.querySelector('.knob').getBoundingClientRect(); return [g.getAttribute('data-grip'), [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]]; })));
  const xy = p => p.slice(0, 2), GROOMS = () => { const x = FROOMS(); x.rooms[0].openings.push({ id: 'n', type: 'ablak', wall: 'a3', left: 2500, width: 1000, height: 1500, sill: 900 }); return x; };
  for (const [label, device] of [...SIZES, ['fekvő iPad', PRO], ['fektetett telefon', SIDE]]) await t('fogópont, ' + label + ': a kijelölt szoba falain és a nyílás két végén, tartás nélkül húzható; közben látszik a méret; egy-egy visszavonható lépés', device, 'lakas1f', async (h, page) => {
    await h.put(GROOMS()); await h.tab('Lakás'); const g = await pen(h, page, device), start = await h.plan(), k = async () => (await g.view())[0] / 1e4, T = g.T; assert.deepStrictEqual(await knobs(page), {});
    const shown = async want => { const l = await page.locator('.plan-tip, .hd-say').evaluateAll(l => l.filter(e => e.getClientRects().length).map(e => e.innerText).join(' ')), ink = await page.locator('.hd-ink .size').allInnerTexts(); assert(want.test(l) && ink.length, l + ' | ' + ink); };
    await g.tap(await g.at(1700, 1300)); let q = await knobs(page); assert.deepStrictEqual(Object.keys(q), ['a1', 'a2', 'a3', 'a4']); for (const n in q) assert(q[n][2] >= 14 && q[n][3] >= 14, n + ': ' + q[n]);
    for (const [n, x, y] of [['a1', 2000, 0], ['a2', 4000, 1500], ['a4', 0, 1500]]) { const p = await g.at(x, y); assert(Math.hypot(p[0] - q[n][0], p[1] - q[n][1]) < 2, n + ' nem a fal közepén: ' + q[n] + ' ' + p); }
    // a terület széléről is megfogható; a fal tolása
    let z = await k(), a = [q.a1[0] + 20, q.a1[1] + 20]; await g.drag(a, [a[0], a[1] + 500 * z], async () => { await shown(/4,00 × 2,[45]\d m/); assert.deepStrictEqual(await h.plan(), start); }); let H = await g.home(); assert(Math.abs(size(H.rooms[0])[1] - 2500) <= 60 && size(H.rooms[0])[0] === 4000, size(H.rooms[0]).join()); assert(await h.sheet()); assert.strictEqual(await page.locator('.plan-tip').count(), 0);
    const v = await g.view(); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page), 'egy húzás egy lépés'); assert.deepStrictEqual(await g.view(), v, 'a nézet nem ugrik'); await g.close(); assert.deepStrictEqual(await knobs(page), {});
    // nyílás: az ablakig nő, a saroknál megáll
    const door = async () => { await g.tap(await g.at(3050, 2990)); assert((await h.title()).startsWith('Ajtó')); return knobs(page); }; q = await door(); assert.deepStrictEqual(Object.keys(q), ['bal', 'jobb']); z = await k();
    await g.drag(xy(q.jobb), [q.jobb[0] - 400 * z, q.jobb[1]], () => shown(/1,[23][05] m/)); let o = (await g.home()).rooms[0].openings[0]; assert(o.left === 500 && Math.abs(o.width - 1300) <= 60 && o.width % 50 === 0, JSON.stringify(o)); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
    q = await knobs(page); await g.drag(xy(q.jobb), [q.jobb[0] - 2300 * z, q.jobb[1]]); o = (await g.home()).rooms[0].openings[0]; assert.deepStrictEqual([o.left, o.width], [500, 2000], 'a szomszéd ablakig'); await h.act('undo');
    q = await knobs(page); await g.drag(xy(q.bal), [q.bal[0] + 1500 * z, q.bal[1]]); o = (await g.home()).rooms[0].openings[0]; assert.deepStrictEqual([o.left, o.width], [0, 1400], 'a sarokig'); assert.strictEqual(await page.locator('.home-plan .op.bad').count(), 0); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
    // koppintás a ponton: semmi nem változik, a nyílás marad kiválasztva; félbeszakadva sem
    q = await knobs(page); await g.tap(xy(q.jobb)); assert((await h.title()).startsWith('Ajtó')); assert.deepStrictEqual(await h.plan(), start);
    if (T) { await T('touchStart', xy(q.jobb)); for (let i = 1; i < 5; i++) await T('touchMove', [q.jobb[0] - i * 8, q.jobb[1]]); await T('touchCancel'); await h.settle(); assert.deepStrictEqual(await h.plan(), start); assert.strictEqual(await page.locator('.plan-tip, .hd-ink > *, .hf-gone, .hd-on').count(), 0); }
    // az éppen írt méret nem vész el
    await g.close(); await g.tap(await g.at(1700, 1300)); const f = h.input('Belmagasság'); await h.press(f); await f.fill('2,5'); q = await knobs(page); z = await k(); await g.drag(xy(q.a4), [q.a4[0] + 400 * z, q.a4[1]]); H = await g.home(); assert.strictEqual(H.rooms[0].height, 2500); assert(Math.abs(size(H.rooms[0])[0] - 3600) <= 60, size(H.rooms[0]).join());
  });

  await t('fogópont, iPad: tollal is, tenyérrel is húzható; a közös ajtó mindkét oldalon változik, a szobák maradnak; rajzoló eszköznél és nyomtatásban nincs pont', IPAD, 'lakas1f', async (h, page) => {
    const x = { rooms: [drawn('a', 'Nappali', 0, 0, 4000, 3000, [{ id: 'x', type: 'ajto', wall: 'a2', left: 1000, width: 900, height: 2100 }]), drawn('b', 'Háló', 4120, 0, 3000, 3000, [{ id: 'y', type: 'ajto', wall: 'b4', left: 1100, width: 900, height: 2100 }])], links: [{ id: 'l', type: 'ajto', a: 'x', b: 'y', thick: 120 }], thick: 120 };
    await h.put(x); await h.tab('Lakás'); const s = await stylus(h, page, IPAD), { c, g } = s, start = await h.plan(); await s.draw([[3980, 1450]]); assert((await h.title()).startsWith('Ajtó'));
    for (const palm of [0, 60]) for (const [end, d, want] of [['jobb', 300, [1000, 1200, 800]], ['bal', -300, [700, 1200, 1100]]]) {
      const q = (await knobs(page))[end], z = (await g.view())[0] / 1e4; if (palm) await c.down('tenyér', [q[0] - 150, q[1] + 150]); await c.down('toll', xy(q)); await c.to('toll', [q[0], q[1] + d * z]); assert.deepStrictEqual(await h.plan(), start); await c.up('toll'); if (palm) await c.up('tenyér'); await h.settle();
      const H = await g.home(), [o] = H.rooms[0].openings, [w] = H.rooms[1].openings; assert.deepStrictEqual([o.left, o.width, w.left, w.width], [want[0], want[1], want[2], want[1]], end); assert.deepStrictEqual(H.rooms.map(spotOf), start.home.rooms.map(spotOf)); await s.undo(); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page)); if (palm) await c.rest();
    }
    await page.emulateMedia({ media: 'print' }); assert.strictEqual(await page.locator('.hd-grips').isVisible(), false); await page.emulateMedia({ media: 'screen' });
    await s.close(); await s.tool('room'); await s.draw([[300, 3700], [2500, 5500]]); assert(await h.sheet()); assert.deepStrictEqual(await knobs(page), {}, 'rajzoló eszköznél');
  });

  for (const [label, device] of SIZES) await t('fogópont, ' + label + ': kis szobánál és keskeny nyílásnál is mindegyik pont külön megfogható', device, 'lakas1f', async (h, page) => {
    await h.put({ rooms: [drawn('a', 'Csarnok', 0, 0, 30000, 20000), drawn('b', 'Akna', 5000, 20120, 400, 300), drawn('c', 'WC', 9000, 20120, 900, 1200, [{ id: 'k', type: 'ablak', wall: 'c3', left: 400, width: 100, height: 500, sill: 1500 }])], thick: 120 }); await h.tab('Lakás'); const g = await pen(h, page, device), start = await h.plan();
    const apart = async (n, why) => { const q = Object.values(await knobs(page)); assert.strictEqual(q.length, n, why); q.forEach((a, i) => q.slice(i + 1).forEach(b => assert(Math.hypot(a[0] - b[0], a[1] - b[1]) >= 43.9, why + ': ' + [a, b]))); };
    for (const [i, n, d] of [[1, ['b1', 'b2', 'b3', 'b4'], 1], [2, ['c1', 'c2', 'c3', 'c4'], 0]]) { await h.room(i); await h.settle(); await apart(4, n[0]);
      if (d) for (let step = 0; step < 4; step++) { const q = (await knobs(page))[n[step]], out = [[0, -1], [1, 0], [0, 1], [-1, 0]][step]; await g.drag(xy(q), [q[0] + out[0] * 40, q[1] + out[1] * 40]); const now = size((await g.home()).rooms[1]); assert(now[step % 2 ? 0 : 1] > [400, 300][step % 2 ? 0 : 1], n[step] + ': ' + now); assert.strictEqual(now[step % 2], [400, 300][step % 2]); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); } await g.close(); }
    await h.room(2); await h.act('roomtab', 1); await h.press(page.locator('#sheet .op-row').first()); await h.settle(); await apart(2, 'ablak'); for (const [n, d] of [['bal', 1], ['jobb', -1]]) { const q = (await knobs(page))[n]; await g.drag(xy(q), [q[0] + d * 40, q[1]]); const o = (await g.home()).rooms[2].openings[0]; assert(o.width > 100 && (n === 'bal' ? o.left + o.width === 500 : o.left === 400), n + JSON.stringify([o, q, await g.view(), await page.evaluate(q => document.elementFromPoint(...q).outerHTML.slice(0, 200), xy(q))])); await h.act('undo'); }
  });

  for (const [label, device] of [['iPad', IPAD], ['gép', DESKTOP]]) await t('fogópont, lebegtetés, ' + label + ': az emelődik ki, amit a lenyomás megfogna; a rajz nem épül újra, a terv nem változik', device, 'lakas1f', async (h, page) => {
    const x = PHOME(); await h.put(x); await h.tab('Lakás'); const s = await stylus(h, page, device), { c, g } = s, start = await h.plan(), tip = device === IPAD, over = async p => { await (tip ? c.hover(p) : page.mouse.move(...p)); await c.frame(); return page.evaluate(() => [document.querySelectorAll('.hd-hot > *').length, [...document.querySelectorAll('.hd-grips .hot')].map(e => e.getAttribute('data-grip')).join()]); };
    if (!tip) await page.mouse.move(1, 1); const seen = async p => { const [n, k] = await over(p); return k || (n ? await page.locator('.hd-hot > *').first().evaluate(e => e.tagName + (e.getAttribute('class') || '')) : ''); };
    await page.evaluate(() => { window.redraws = 0; new MutationObserver(l => { redraws += l.filter(m => !m.target.closest('.hd-hot')).length; }).observe(document.querySelector('.home-plan'), { childList: true, subtree: true }); });
    assert.strictEqual(await seen(await g.at(5600, 1500)), 'patharea', 'szoba'); assert.strictEqual(await seen(await g.at(5600, 2990)), 'paththick', 'fal'); assert.strictEqual(await seen(await g.at(3050, 2990)), 'paththick', 'nyílás'); assert.strictEqual(await seen(await g.at(...PXY.d2)), 'circle', 'szerelvény'); assert.strictEqual(await seen(await g.at(-250, -250)), '', 'üres hely');
    assert.strictEqual(await page.evaluate(() => redraws), 0, 'újrarajzolta'); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page));
    // a kiválasztott szoba pontjai: ami kiemelődik, azt fogja meg; a terület széle is
    if (tip) await s.draw([[1700, 1300]]); else await g.tap(await g.at(1700, 1300)); const q = await knobs(page); for (const n of Object.keys(q)) assert.strictEqual(await seen(xy(q[n])), n); assert.strictEqual(await seen([q.a1[0] + 21, q.a1[1]]), 'a1'); assert.notStrictEqual(await seen([q.a1[0] + 24, q.a1[1]]), 'a1');
    await seen(xy(q.a1)); if (tip) await s.c.down('toll', xy(q.a1)); else await page.mouse.down(); assert.strictEqual(await page.locator('.hd-hot > *, .hd-grips .hot').count(), 0); for (let i = 1; i < 6; i++) await (tip ? c.to('toll', [q.a1[0], q.a1[1] - i * 6], 1) : page.mouse.move(q.a1[0], q.a1[1] - i * 6)); await (tip ? c.up('toll') : page.mouse.up()); await h.settle(); assert(size((await g.home()).rooms[0])[1] > 3000); await s.undo(); assert.deepStrictEqual(await h.plan(), start);
    // a rajzról lelépve és rajzoló eszköznél nincs kiemelés
    if (!tip) { await seen(xy(q.a1)); await page.mouse.move(1, 1); await c.frame(); assert.strictEqual(await page.locator('.hd-grips .hot').count(), 0); } await s.close(); await s.tool('room'); assert.strictEqual(await seen(await g.at(5600, 1500)), '');
  });

  // ---- Méretszám helyben, kis menü ----
  const boxOf = (page, sel) => page.locator(sel).first().evaluate(e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }), midOf = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], over = (a, b, d = 1) => a[0] < b[2] - d && b[0] < a[2] - d && a[1] < b[3] - d && b[1] < a[3] - d;
  const NUM = id => '.labels .dim[data-wall~="' + id + '"] text', PAD = '.hd-pad', MENU_ = '.hd-menu', WIDTH = '.labels .hd-w text', padUp = page => page.locator(PAD).count();
  const editing = async (h, page) => {
    const key = async k => { await h.press(page.locator(PAD + ' [data-k="' + k + '"]')); await h.settle(); }, x = {
      key, type: async t => { for (const k of t) await key(k); }, says: () => page.locator(PAD + ' .val').innerText().then(t => t.replace(/\s+/g, ' ').trim()), title: () => page.locator(PAD + ' .to').innerText().then(t => t.replace(/\s+/g, ' ')), why: () => page.locator(PAD + ' .why').innerText(),
      // a képernyőn belül, a számot nem takarja, a gombok elég nagyok, a rendszer billentyűzete nem jön elő
      neat: async (b, where) => {
        const q = await page.evaluate(() => { const R = e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }, e = document.querySelector('.hd-pad'); return { b: R(e), keys: [...e.querySelectorAll('button')].map(k => [k.textContent || k.getAttribute('aria-label'), ...R(k)]), focus: document.activeElement.tagName, w: innerWidth, h: innerHeight, top: [...e.querySelectorAll('button')].every(k => { const r = k.getBoundingClientRect(); return k.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }) }; });
        assert(q.b[0] >= 0 && q.b[1] >= 0 && q.b[2] <= q.w && q.b[3] <= q.h, where + ': kilóg ' + q.b); assert(!over(q.b, b), where + ': takarja a számot'); assert(q.top, where + ': valami takarja a gombokat'); assert.strictEqual(q.keys.length, 14); q.keys.forEach(k => assert(k[3] - k[1] >= 47.9 && k[4] - k[2] >= 47.9, where + ': kicsi ' + k)); assert(!/INPUT|TEXTAREA|SELECT/.test(q.focus), where + ': billentyűzet');
      }
    }; return x;
  };
  const menuNeat = async (page, own, where) => {
    const q = await page.evaluate(() => { const R = e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }, e = document.querySelector('.hd-menu'); return { b: R(e), seen: getComputedStyle(e).visibility, S: R(document.querySelector('.home-plan')), names: [...e.querySelectorAll('button')].map(k => k.textContent), keys: [...e.querySelectorAll('button')].map(R), grips: [...document.querySelectorAll('.home-plan > .hd-grips .hd-pen')].map(R), top: [...e.querySelectorAll('button')].every(k => { const r = k.getBoundingClientRect(); return k.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }) }; });
    assert.strictEqual(q.seen, 'visible', where); if (own) (await page.locator('.labels .dim text').evaluateAll(l => l.map(e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }))).forEach(n => assert(!over(q.b, n), where + ': méretszámot takar')); assert(q.b[0] >= q.S[0] && q.b[1] >= q.S[1] && q.b[2] <= q.S[2] && q.b[3] <= q.S[3], where + ': kilóg ' + q.b); assert(q.top, where + ': valami takarja'); q.keys.forEach(k => assert(k[2] - k[0] >= 43.9 && k[3] - k[1] >= 43.9, where + ': kicsi ' + k)); q.grips.forEach(g => assert(!over(q.b, g), where + ': pontot takar')); if (own) assert(!over(q.b, own), where + ': az elemet takarja ' + q.b + ' / ' + own); return q.names;
  };
  // Üres hely a rajzon: semmi sincs fölötte, és a lakástól legalább egy ujjnyira van
  const emptyAt = async (page, g, [x0, y0, x1, y1] = [0, 0, 7120, 3000]) => { const a = await g.at(x0, y0), b = await g.at(x1, y1), p = await page.evaluate(([l, t, r, d]) => { const S = document.querySelector('.home-plan').getBoundingClientRect(); for (let y = S.top + 6; y < S.bottom; y += 8) for (let x = S.left + 6; x < S.right; x += 8) if ((x < l - 24 || x > r + 24 || y < t - 24 || y > d + 24) && document.elementFromPoint(x, y)?.closest('.home-plan')) return [x, y]; return null; }, [...a, ...b]); assert(p, 'nincs üres hely'); return p; };
  const roomBox = async (g, x, y, w, l) => [...await g.at(x, y), ...await g.at(x + w, y + l)];

  for (const [label, device] of [...SIZES, ['fekvő iPad', PRO], ['fektetett telefon', SIDE]]) await t('méret helyben, ' + label + ': a fal számára koppintva számbillentyűk nyílnak mellette; 4,2, 4,20 és 420 is jó; egy visszavonható lépés; a szomszéd szoba követi', device, 'lakas1f', async (h, page) => {
    await h.put(FROOMS()); await h.tab('Lakás'); const g = await pen(h, page, device), e = await editing(h, page), start = await h.plan();
    for (const [keys, says, want] of [['4,2', '4,2 = 4,20 m', 4200], ['4,20', '4,20 = 4,20 m', 4200], ['420', '420 = 4,20 m', 4200], ['3,75', '3,75 = 3,75 m', 3750]]) {
      const b = await boxOf(page, NUM('a1')); await g.tap(midOf(b)); assert(!await h.sheet(), 'a lap nem nyílik'); assert.strictEqual(await e.title(), 'Nappali, 1. fal a szemközti 3. fallal együtt'); assert.strictEqual(await e.says(), '4,00 = 4,00 m'); await e.neat(await boxOf(page, NUM('a1')), label);
      await e.type(keys); assert.strictEqual(await e.says(), says); assert.deepStrictEqual(await h.plan(), start, 'a Kész előtt a terv nem változik'); await e.key('ok'); assert.strictEqual(await padUp(page), 0);
      const H = (await h.plan()).home; assert.deepStrictEqual(size(H.rooms[0]), [want, 3000, want, 3000]); assert.deepStrictEqual(size(H.rooms[1]), [3000, 3000, 3000, 3000]); assert.strictEqual(await page.locator(NUM('a1')).first().textContent(), (want / 1000).toFixed(2).replace('.', ',')); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page), 'egynél több lépés');
    }
    // Mégse, mellé koppintás, változatlan érték: nincs lépés
    for (const stop of [() => e.key('no'), async () => g.tap(await emptyAt(page, g, [3000, 1500, 3001, 1501])), () => e.key('ok')]) { await g.tap(midOf(await boxOf(page, NUM('a1')))); assert.strictEqual(await padUp(page), 1); if (stop !== undefined && !String(stop).includes("'ok'")) await e.type('9'); await stop(); assert.strictEqual(await padUp(page), 0); assert(!await h.sheet()); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page)); }
    await g.tap(midOf(await boxOf(page, NUM('a1')))); await e.type('5'); await h.press(page.locator('.hm-bar [data-v="rooms"]')); await h.settle(); assert.strictEqual(await padUp(page), 0); assert.deepStrictEqual(await h.plan(), start);
  });

  await t('méret helyben, telefon: a nyitott lap ugyanazt az utat járja; közös méretvonal; szomszéd követi; nem záró szoba és kieső nyílás: szól, visszavonható', PHONE, 'lakas1f', async (h, page) => {
    const x = { rooms: [drawn('a', 'Nappali', 0, 0, 4000, 3000, [{ id: 'x', type: 'ajto', wall: 'a2', left: 1000, width: 900, height: 2100 }]), drawn('b', 'Háló', 4120, 0, 3000, 3000, [{ id: 'y', type: 'ajto', wall: 'b4', left: 1100, width: 900, height: 2100 }])], links: [{ id: 'l', type: 'ajto', a: 'x', b: 'y', thick: 120 }], thick: 120 };
    await h.put(x); await h.tab('Lakás'); const g = await pen(h, page, PHONE), e = await editing(h, page), start = await h.plan();
    // ugyanaz az eredmény, mint a lapon írva
    await g.tap(await g.at(1500, 1500)); await h.fill('Hossz', '4,60'); const want = (await h.plan()).home; assert.strictEqual(want.rooms[0].walls[0].len, 4600); await h.act('undo'); await g.close();
    await g.tap(midOf(await boxOf(page, NUM('a1')))); await e.type('460'); await e.key('ok'); assert.deepStrictEqual((await h.plan()).home, want); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
    // a nyitott lap elromlott mezője helyben kijavul, a lap frissül, és a számbillentyűk elférnek mellette
    await g.tap(await g.at(1500, 1500)); await h.fill('Hossz', 'xx'); assert.strictEqual(await page.locator('#sheet .lenf.bad').count(), 1); const b = await boxOf(page, NUM('a1')); await g.tap(midOf(b)); await e.neat(await boxOf(page, NUM('a1')), 'nyitott lap'); await e.type('5'); await e.key('ok'); assert.strictEqual(await page.locator('#sheet .lenf.bad').count(), 0); assert.strictEqual(await h.input('Hossz').inputValue(), '5,00'); await h.act('undo'); await g.close();
    // a 4. és a 2. fal egy oldalon: a megnyomáshoz közelebbi, kijelölt szobánál a szobáé
    assert.deepStrictEqual(await h.plan(), start);
    await h.put({ rooms: [{ id: 'r', name: 'Konyha', height: 2700, level: 0, at: { x: 0, y: 0, rot: 0 }, walls: [['w1', 5000, 'jobb'], ['w2', 3000, 'jobb'], ['w3', 2000, 'bal'], ['w4', 1500, 'jobb'], ['w5', 3000, 'jobb'], ['w6', 4500, 'jobb']].map(([id, len, turn]) => ({ id, len, turn })), openings: [{ id: 'o', type: 'ablak', wall: 'w2', left: 1800, width: 1000, height: 1200, sill: 900 }] }] }); const was = await h.plan();
    await g.tap(midOf(await boxOf(page, NUM('w1')))); assert.strictEqual(await e.title(), 'Konyha, 1. fal hossza'); await e.type('5,2'); await e.key('ok'); assert.strictEqual((await h.plan()).home.rooms[0].walls[0].len, 5200); assert((await toastOf(page)).includes('Visszavonható'), await toastOf(page)); assert(/zár/.test(await toastOf(page)), await toastOf(page)); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was);
    await h.put({ rooms: [drawn('c', 'Iroda', 0, 0, 5000, 3000, [{ id: 'o', type: 'ablak', wall: 'c1', left: 3500, width: 1000, height: 1200, sill: 900 }])] }); await g.tap(midOf(await boxOf(page, NUM('c1')))); await e.type('4'); await e.key('ok'); assert.strictEqual((await h.plan()).home.rooms[0].walls[0].len, 4000); assert((await toastOf(page)).includes('Figyelem!'), await toastOf(page)); assert.strictEqual((await h.plan()).home.rooms[0].openings[0].left, 3500, 'magától nem írja át');
  });

  await t('méret helyben, gép: közös méretvonalnál a kijelölt szoba fala számít, kijelölés nélkül a megnyomáshoz közelebbi', DESKTOP, 'lakas1f', async (h, page) => {
    await h.put({ rooms: [drawn('a', 'Nappali', 0, 0, 4000, 3000), drawn('b', 'Háló', 0, 3120, 4000, 3000)], thick: 120 }); await h.tab('Lakás'); const g = await pen(h, page, DESKTOP), e = await editing(h, page), ids = (await page.locator('.labels .dim').evaluateAll(l => l.map(x => x.getAttribute('data-wall')))).find(x => x.includes('a1') && x.includes('b1') || x.includes('a3') && x.includes('b1') || x.includes('a1') && x.includes('b3'));
    if (ids) { const at = async () => midOf(await boxOf(page, '.labels .dim[data-wall="' + ids + '"] text')); await g.tap(await at()); const near = (await at())[1] < (await g.at(0, 3000))[1] ? 'Nappali' : 'Háló'; assert((await e.title()).startsWith(near), await e.title()); await e.key('no');
      for (const [y, name, i] of [[1500, 'Nappali', 0], [4600, 'Háló', 1]]) { await g.tap(await g.at(2500, y)); await g.tap(await at()); assert((await e.title()).startsWith(name), await e.title()); await e.type('4,5'); await e.key('ok'); const H = (await h.plan()).home; assert.strictEqual(H.rooms[i].walls[0].len, 4500); assert.strictEqual(H.rooms[1 - i].walls[0].len, 4000); await h.act('undo'); await g.close(); await page.keyboard.press('Escape'); } }
    // a szám megnyomható területe legalább 44 képpont; a megfogható pont közelében is a sajátja a szám
    const b = await boxOf(page, NUM('a2')), hits = async p => { await g.tap(p); const n = await padUp(page); if (n) await e.key('no'); else if (await h.sheet()) await g.close(); await page.keyboard.press('Escape'); await h.settle(); return n; }, [cx, cy] = midOf(b), side = cx > (await g.at(4000, 0))[0] ? 1 : -1;
    for (const p of [[cx, cy - 21], [cx, cy + 21], [side > 0 ? b[0] - 2 : b[2] + 2, cy], [side > 0 ? b[0] + 40 : b[2] - 40, cy]]) assert.strictEqual(await hits(p), 1, String(p) + ' / ' + b);
    assert.strictEqual(await hits(await g.at(4000, 1500)), 0, 'a fal a falé');
    await g.tap(await g.at(2500, 1500)); await g.tap(midOf(await boxOf(page, NUM('a2')))); assert.strictEqual(await padUp(page), 1, 'kijelölt szobánál is'); await e.key('no'); const q = (await knobs(page)).a2; await g.tap(xy(q)); assert.strictEqual(await padUp(page), 0, 'a pont a ponté');
  });

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP], ['fekvő iPad', PRO]]) await t('méret helyben, nyílás, ' + label + ': a kijelölt ajtó szélessége átírható, a túloldalon is változik; ami nem fér el, azt megmondja, és a terv nem változik', device, 'lakas1f', async (h, page) => {
    const x = { rooms: [drawn('a', 'Nappali', 0, 0, 4000, 3000, [{ id: 'x', type: 'ajto', wall: 'a2', left: 1000, width: 900, height: 2100 }]), drawn('b', 'Háló', 4120, 0, 3000, 3000, [{ id: 'y', type: 'ajto', wall: 'b4', left: 1100, width: 900, height: 2100 }])], links: [{ id: 'l', type: 'ajto', a: 'x', b: 'y', thick: 120 }], thick: 120 };
    await h.put(x); await h.tab('Lakás'); const g = await pen(h, page, device), e = await editing(h, page), start = await h.plan(), wide = async () => (await h.plan()).home.rooms.map(r => r.openings[0].width); assert.strictEqual(await page.locator(WIDTH).count(), 0, 'kijelölés nélkül nincs');
    await g.tap(await g.at(3985, 1450)); assert((await h.title()).startsWith('Ajtó')); assert.strictEqual(await page.locator(WIDTH).textContent(), '0,90'); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []);
    for (const open of [true, false]) { // nyitott lap mellett és a bezárása után is
      if (!open) await g.close(); await g.tap(midOf(await boxOf(page, WIDTH))); assert(/^Ajtó szélessége Nappali, 2\. fal$/.test(await e.title()), await e.title()); await e.neat(await boxOf(page, WIDTH), label + ', ' + open);
      await e.type('100'); assert.strictEqual(await e.says(), '100 = 1,00 m'); await e.key('ok'); assert.strictEqual(await padUp(page), 0, open ? '' : 'zárva'); assert.deepStrictEqual(await wide(), [1000, 1000]); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page));
      await g.tap(midOf(await boxOf(page, WIDTH))); await e.type('250'); await e.key('ok'); assert.strictEqual(await padUp(page), 1); assert((await e.why()).includes('legfeljebb'), await e.why()); await e.neat(await boxOf(page, WIDTH), label + ', hiba'); assert.deepStrictEqual(await h.plan(), start); assert.strictEqual(await page.locator('#sheet .lenf.bad').count(), 0); await e.type('8'); assert.strictEqual(await e.why(), ''); await e.type('0'); await e.key('ok'); assert.deepStrictEqual(await wide(), [800, 800]); await h.act('undo');
      for (const bad of ['0', ',']) { await g.tap(midOf(await boxOf(page, WIDTH))); await e.type(bad); await e.key('ok'); assert((await e.why()).includes('nem értem'), await e.why()); await e.key('no'); } await g.tap(midOf(await boxOf(page, WIDTH))); await e.key('del'); await e.key('ok'); assert((await e.why()).includes('Írj be'), await e.why()); await e.key('no'); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page));
    }
  });

  await t('méret helyben, gép: billentyűzettel is írható; Enter kész, Esc mégse; közben a program többi billentyűje nem szól bele', DESKTOP, 'lakas1f', async (h, page) => {
    await h.put(FROOMS()); await h.tab('Lakás'); const g = await pen(h, page, DESKTOP), e = await editing(h, page), start = await h.plan(), K = async (...l) => { for (const k of l) await page.keyboard.press(k); await h.settle(); }, open = async () => g.tap(midOf(await boxOf(page, NUM('a1'))));
    await open(); await K('4', '.', '3', '5'); assert.strictEqual(await e.says(), '4,35 = 4,35 m'); await K('Backspace', 'x', ','); assert.strictEqual(await e.says(), '4,3 = 4,30 m'); await K('Enter'); assert.strictEqual((await h.plan()).home.rooms[0].walls[0].len, 4300); await h.act('undo');
    await open(); await K('7', 'Escape'); assert.strictEqual(await padUp(page), 0); assert.deepStrictEqual(await h.plan(), start); await open(); await e.key('4'); await K('4', '0', 'Enter'); assert.strictEqual((await h.plan()).home.rooms[0].walls[0].len, 4400, 'egérrel kezdve, billentyűvel folytatva'); await h.act('undo');
    // nyitott lap mellett az Esc csak a számbillentyűket zárja be; az éppen írt mező nem vész el
    await g.tap(await g.at(1700, 1300)); await h.input('Belmagasság').click(); await h.input('Belmagasság').fill('2,5'); await open(); await K('4', '5', '0', 'Escape'); assert(await h.sheet()); assert.strictEqual((await h.plan()).home.rooms[0].height, 2500); assert.strictEqual((await h.plan()).home.rooms[0].walls[0].len, 4000);
  });

  await t('méret helyben, iPad: tollal is, a lent lévő tenyér nem nyom meg semmit; a megfogható pont a szám mellől is húzható', PRO, 'lakas1f', async (h, page) => {
    await h.put(FROOMS()); await h.tab('Lakás'); const s = await stylus(h, page, PRO), { c, g } = s, e = await editing(h, page), start = await h.plan(), num = async id => midOf(await boxOf(page, NUM(id))), keyAt = async k => midOf(await boxOf(page, PAD + ' [data-k="' + k + '"]'));
    await c.hover(await num('a1')); await c.frame(); assert.strictEqual(await page.locator('.hd-hot rect').count(), 1, 'lebegéskor kiemelődik');
    for (const palm of [false, true]) {
      if (palm) await c.down('tenyér', await g.at(5000, 2000)); await c.tap('toll', await num('a1')); assert.strictEqual(await padUp(page), 1); await c.wait(400); assert.strictEqual(await padUp(page), 1, 'egyszer nyílik'); if (palm) { await c.down('toll', await keyAt('4')); await c.down('él', await keyAt('9')); await c.up('él'); await c.up('toll'); } else await c.tap('toll', await keyAt('4'));
      await c.tap('toll', await keyAt('4')); await c.tap('él', await keyAt('ok')); assert.strictEqual(await padUp(page), 1, 'a tenyér nem nyom'); await c.tap('toll', await keyAt('0')); assert.strictEqual(await e.says(), '440 = 4,40 m'); await c.tap('toll', await keyAt('ok')); await h.settle(); if (palm) await c.up('tenyér'); assert.strictEqual((await h.plan()).home.rooms[0].walls[0].len, 4400); assert(!await h.sheet()); await s.undo(); assert.deepStrictEqual(await h.plan(), start); await c.rest();
    }
    // a kis menü is: tollal egyszer, tenyérrel nem
    await s.draw([[2000, 1500]]); await s.close(); await c.tap('tenyér', midOf(await boxOf(page, MENU_ + ' [data-do="roomdel"]'))); assert.deepStrictEqual(await h.plan(), start); await c.rest(); await c.tap('toll', midOf(await boxOf(page, MENU_ + ' [data-do="roomdel"]'))); await h.settle(); assert.strictEqual((await h.plan()).home.rooms.length, 1); await s.undo(); assert.deepStrictEqual(await h.plan(), start);
    // húzni a szám mellől is a pontot lehet, a nyitott számbillentyűk közben bezárulnak
    await s.draw([[2000, 1500]]); const q = (await knobs(page)).a1; await c.tap('toll', await num('a1')); assert.strictEqual(await padUp(page), 1); await c.down('toll', xy(q)); await c.to('toll', [q[0], q[1] - 40]); assert.strictEqual(await padUp(page), 0); await c.up('toll'); await h.settle(); assert(size((await h.plan()).home.rooms[0])[1] > 3000); await s.undo(); assert.deepStrictEqual(await h.plan(), start);
  });

  for (const how of ['toll', 'ujj']) await t('méret helyben, iPad, ' + how + ': rajzoló eszköznél is átírható a szám; onnan húzva rajzol; elkezdett falnál a koppintás sarok marad', PRO, 'lakas1f', async (h, page) => {
    await h.put(FROOMS()); await h.tab('Lakás'); const s = await stylus(h, page, PRO), { c, g } = s, e = await editing(h, page), start = await h.plan(), num = async id => midOf(await boxOf(page, NUM(id))), tap = p => c.tap(how, p);
    for (const t of ['room', 'ajto', 'walls']) {
      await s.tool(t); await tap(await num('a1')); await h.settle(); assert.strictEqual(await padUp(page), 1, t); await e.neat(await boxOf(page, NUM('a1')), t); assert.deepStrictEqual(await h.plan(), start);
      await tap(await g.at(6000, 4500)); await h.settle(); assert.strictEqual(await padUp(page), 0, 'mellé koppintva bezárul'); assert.deepStrictEqual(await h.plan(), start, 'és nem rajzol');
    }
    await s.tool('room'); await tap(await num('a1')); await e.type('4,2'); await e.key('ok'); assert.strictEqual((await h.plan()).home.rooms[0].walls[0].len, 4200); await s.undo(); assert.deepStrictEqual(await h.plan(), start);
    // lendületes koppintás: a toll közben 10 képpontot csúszik
    if (how === 'toll') { const p = await num('a1'); await c.down('toll', p); await c.to('toll', [p[0] + 10, p[1] + 3], 2); await c.up('toll'); await h.settle(); assert.strictEqual(await padUp(page), 1, 'elcsúszva is'); await e.key('no'); }
    const p = await num('a1'); await c.down(how, p); await c.to(how, [p[0] + 160, p[1] - 90]); await c.up(how); await h.settle(); assert.strictEqual((await h.plan()).home.rooms.length, 3, 'a számról indulva is rajzol'); await s.undo(); await s.close();
    await s.tool('walls'); await tap(await emptyAt(page, g)); await h.settle(); assert(!(await g.say()).includes('első sarkára')); await tap(await num('b1')); await h.settle(); assert.strictEqual(await padUp(page), 0);
  });

  await t('húzás ujjal, iPad: a kijelölt szerelvény és ajtó tartás nélkül mozdul, a többi csak tartva; a szoba és a fal nyitott lap mellett is megfogható', PRO, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const c = await pencil(page), g = await pen(h, page, PRO), start = await h.plan(), back = async () => { await page.locator('[data-act="undo"]').first().click(); await h.settle(); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page), 'egynél több lépés'); };
    const drag = async (a, b, hold) => { await c.down('ujj', await g.at(...a)); if (hold) await c.wait(450); await c.to('ujj', await g.at(...b)); await c.up('ujj', false); await h.settle(); };
    for (const [a, b] of [[PXY.d1, [3990, 2300]], [[3050, 2990], [1900, 2990]]]) {
      await drag(a, b); assert.deepStrictEqual(await h.plan(), start, 'kijelölés nélkül csak a nézet mozog'); if (await page.locator('[data-act="planfit"]').isEnabled()) { await page.locator('[data-act="planfit"]').click(); await h.settle(); }
      await c.tap('ujj', await g.at(...a)); await h.settle(); assert(await h.sheet()); await drag(a, b); assert.notDeepStrictEqual((await h.plan()).home, start.home, 'nyitott lap mellett'); await back(); if (await h.sheet()) await g.close(); await page.keyboard.press('Escape'); await h.settle();
    }
    await c.tap('ujj', await g.at(1200, 2200)); await h.settle(); assert(await h.sheet()); await drag([1500, 0], [1500, -500], true); assert((await h.plan()).home.rooms[0].walls[1].len > 3000, 'fal'); await back();
    if (!await h.sheet()) { await c.tap('ujj', await g.at(1200, 2200)); await h.settle(); } await drag([5600, 2200], [5600, 2900], true); assert.notDeepStrictEqual((await h.plan()).home.rooms[1].at, start.home.rooms[1].at, 'szoba'); await back();
  });

  await t('számmezők, iPad: tollal a saját számbillentyűk nyílnak, a rendszeré nem; a beírt érték bekerül; ujjal toll előtt minden a régi', PRO, 'lakas1f', async (h, page) => {
    await h.put(FROOMS()); await h.tab('Lakás'); const s = await stylus(h, page, PRO), { c, g } = s, e = await editing(h, page), start = await h.plan(), f = k => page.locator('#sheet [data-key="' + k + '"]'), mid = async l => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    await g.tap(await g.at(1500, 1500)); assert(!await f('room:height').evaluate(i => i.readOnly), 'toll előtt a megszokott mező'); await f('room:height').click(); assert.strictEqual(await padUp(page), 0);
    await c.rest(); const at = await mid(f('room:height')); await c.down('toll', at); await c.to('toll', [at[0] + 9, at[1] + 4], 2); await c.up('toll'); await h.settle(); assert.strictEqual(await padUp(page), 1); assert.strictEqual(await e.title(), 'Belmagasság'); { const q = await boxOf(page, PAD), d = await boxOf(page, '#sheet'); assert(!over(q, d), 'a lap többi mezőjét sem takarja'); } assert(await f('room:height').evaluate(i => i.readOnly && i.inputMode === 'none'));
    for (const k of ['2', ',', '5']) await c.tap('toll', await mid(page.locator(PAD + ' [data-k="' + k + '"]'))); assert.strictEqual(await e.says(), '2,5 = 2,50 m'); await c.tap('toll', await mid(page.locator(PAD + ' [data-k="ok"]'))); await h.settle(); assert.strictEqual(await padUp(page), 0); assert.strictEqual((await h.plan()).home.rooms[0].height, 2500); assert.strictEqual(await f('room:height').inputValue(), '2,50');
    await s.undo(); assert.deepStrictEqual(await h.plan(), start); await c.rest();
    // ujjal is, centiben is; a Mégse és a mellé koppintás nem ír
    await c.tap('ujj', await mid(f('room:length'))); await e.type('420'); await e.key('ok'); assert.strictEqual((await h.plan()).home.rooms[0].walls[0].len, 4200); await s.undo(); await c.tap('ujj', await mid(f('room:length'))); await e.type('9'); await e.key('no'); assert.deepStrictEqual(await h.plan(), start);
    await c.tap('ujj', await mid(f('room:length'))); await e.type('9'); await c.tap('ujj', await mid(f('room:width'))); assert.strictEqual(await e.title(), 'Szélesség'); assert.deepStrictEqual(await h.plan(), start); await s.close(); assert.strictEqual(await padUp(page), 0, 'a lappal együtt bezárul');
  });

  for (const [label, device] of [...SIZES, ['fekvő iPad', PRO], ['fektetett telefon', SIDE]]) await t('kis menü, ' + label + ': szobánál, ajtónál, ablaknál, szerelvénynél és csőnél a hozzá illő gombok az elem mellett; a lap bezárása után az Adatok is; semmit nem takar', device, 'lakas1f', async (h, page) => {
    const x = PHOME([{ id: 'p', a: 'e', b: 'd1', runs: [{ on: 'aljzat', pts: [{ id: 'q1', room: 'a', x: 1000, y: 2300 }, { id: 'q2', room: 'a', x: 3000, y: 2300 }] }] }]); x.rooms[1].openings.push({ id: 'n', type: 'ablak', wall: 'b3', left: 1000, width: 1200, height: 1500, sill: 900 }); await h.put(x); await h.tab('Lakás'); const g = await pen(h, page, device), start = await h.plan(); assert.strictEqual(await page.locator(MENU_).count(), 0);
    const near = async (p, d) => { const q = await g.at(...p); return [q[0] - d, q[1] - d, q[0] + d, q[1] + d]; };
    for (const [what, p, names, own] of [['szoba', [5600, 1500], ['Másolás', 'Törlés'], () => roomBox(g, 4120, 0, 3000, 3000)], ['ajtó', [3050, 2985], ['Nyitásirány', 'Törlés'], () => roomBox(g, 2600, 2950, 900, 100)], ['ablak', [5520, 2985], ['Törlés'], () => roomBox(g, 4920, 2950, 1200, 100)], ['dugalj', PXY.g, ['Másolás', 'Törlés'], () => near(PXY.g, 12)], ['elosztó', PXY.e, ['Törlés'], () => near(PXY.e, 12)], ['cső', [2000, 2300], ['Törlés'], () => near([2000, 2300], 8)]]) {
      if (what === 'cső') await villany(h, page); await g.tap(await g.at(...p)); assert(await h.sheet(), what + ': a koppintás a lapot nyitja'); const tight = what === 'szoba' && device !== DESKTOP && device !== PRO; // a lap fölötti kis helyen a szoba üres padlójára kerülhet
      assert.deepStrictEqual(await menuNeat(page, tight ? null : await own(), what + ', nyitott lap'), names); await g.close(); assert(!await h.sheet()); assert.deepStrictEqual(await menuNeat(page, await own(), what), ['Adatok', ...names]);
      await h.press(page.locator(MENU_ + ' [data-do="info"]')); await h.settle(); assert(await h.sheet(), what + ': Adatok'); assert.deepStrictEqual(await menuNeat(page, null, what), names); await g.close(); assert.deepStrictEqual(await h.plan(), start);
      await g.tap(await emptyAt(page, g)); assert.strictEqual(await page.locator(MENU_).count(), 0, what + ': üres helyre koppintva megszűnik'); assert(!await h.sheet());
    }
    assert(await undoOff(page));
  });

  await t('kis menü, telefon: másolás, nyitásirány, törlés: ugyanaz, mint a lapon; a törlés megmondja, mi törlődött, és visszavonható', PHONE, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const g = await pen(h, page, PHONE), start = await h.plan(), pickIt = async p => { await g.tap(await g.at(...p)); await g.close(); }, go = async d => { await h.press(page.locator(MENU_ + ' [data-do="' + d + '"]')); await h.settle(); };
    const back = async (words, check) => { check((await h.plan()).home); const said = await toastOf(page); words.forEach(w => assert(said.includes(w), said)); assert(/isszavon/.test(said), said); assert(!await h.sheet()); assert.strictEqual(await page.locator(MENU_).count(), 0); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page)); };
    await pickIt([5600, 1500]); await go('roomdel'); await back(['Szoba törölve', 'Háló', 'dugalj'], H => assert.deepStrictEqual(H.rooms.map(r => r.id), ['a']));
    await pickIt([3050, 2985]); await go('opdel'); await back(['Ajtó törölve'], H => assert.strictEqual(H.rooms[0].openings.length, 0)); await pickIt(PXY.g); await go('ftdel'); await back(['Dugalj törölve'], H => assert(!H.fittings.some(f => f.id === 'g')));
    // nyitásirány: körbe, minden állás egyszer, a menü közben marad
    await pickIt([3050, 2985]); const seen = []; for (let i = 0; i < 4; i++) { await go('opswing'); const o = (await h.plan()).home.rooms[0].openings[0]; seen.push(o.hinge + ' ' + o.swing); assert(!await h.sheet()); assert.strictEqual(await page.locator(MENU_).count(), 1); } assert.deepStrictEqual([...seen].sort(), ['bal be', 'bal ki', 'jobb be', 'jobb ki']); assert.strictEqual(seen[3], 'bal be'); for (let i = 0; i < 4; i++) await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
    // másolás: a másolat lesz kijelölve; a szerelvény a következő koppintásra kerül le
    await pickIt([5600, 1500]); await go('roomcopy'); let H = (await h.plan()).home; assert.strictEqual(H.rooms.length, 3); assert(H.rooms[2].name.includes('másolat')); assert(!await h.sheet()); await go('info'); assert((await h.input('Szoba neve').inputValue()).includes('másolat')); await g.close(); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); assert.strictEqual(await page.locator(MENU_).count(), 0);
    await pickIt(PXY.g); await go('ftcopy'); assert((await page.locator('.hf-kinds').innerText()).includes('Másolat')); await g.tap(await g.at(1500, 15)); H = (await h.plan()).home; assert.strictEqual(H.fittings.length, start.home.fittings.length + 1);
  });

  await t('kis menü, gép: húzás közben eltűnik, utána az elem mellett van; Escape, eszközváltás, fülváltás után nincs kijelölés', DESKTOP, 'lakas1f', async (h, page) => {
    await h.put(FROOMS()); await h.tab('Lakás'); const g = await pen(h, page, DESKTOP), start = await h.plan(), sel = async () => { await g.tap(await g.at(5600, 1500)); await g.close(); assert.strictEqual(await page.locator(MENU_).isVisible(), true); }, gone = async why => { assert.strictEqual(await page.locator(MENU_).count(), 0, why); assert.deepStrictEqual(await knobs(page), {}, why); };
    await g.tap(await g.at(5600, 1500)); assert.strictEqual(Object.keys(await knobs(page)).length, 4); assert(await page.locator(MENU_).isVisible()); const q = (await knobs(page)).b2; await g.drag(xy(q), [q[0] + 60, q[1]], async () => assert.strictEqual(await page.locator(MENU_).isVisible(), false, 'húzás közben')); assert(size((await h.plan()).home.rooms[1])[0] > 3000); await menuNeat(page, await roomBox(g, 4120, 0, size((await h.plan()).home.rooms[1])[0], 3000), 'húzás után'); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); await g.close(); await sel();
    await g.drag(await g.at(5600, 1500), await g.at(5600, 2200), async () => assert.strictEqual(await page.locator(MENU_).isVisible(), false), 480); await h.act('undo');
    await page.keyboard.press('Escape'); await h.settle(); await gone('Escape'); await sel(); await g.tool('room'); await gone('eszköz'); await g.tool('select'); await gone('eszköz vissza'); await sel(); await h.tab('Körök'); await h.tab('Lakás'); await gone('fülváltás'); await sel(); await h.go('rooms'); await h.go('plan'); await gone('nézet');
    // az ajtó húzása közben is; nagyításnál követi az elemet; nyomtatásban nincs
    await g.tap(await g.at(3050, 2985)); await g.close(); await g.drag(await g.at(3050, 2990), await g.at(2450, 2990), async () => { assert.strictEqual(await page.locator(MENU_).isVisible(), false); assert.strictEqual(await page.locator(WIDTH).isVisible(), false); }); await menuNeat(page, null, 'ajtó'); await h.act('undo');
    await page.mouse.move(...await g.at(3050, 2990)); await page.mouse.wheel(0, -300); await h.settle(); await menuNeat(page, await roomBox(g, 2600, 2950, 900, 100), 'nagyítva'); await page.emulateMedia({ media: 'print' }); assert.strictEqual(await page.locator(MENU_).isVisible(), false); await page.emulateMedia({ media: 'screen' });
  });

  // ---- Koppintás két és három ujjal ----
  // n ujj egymás után ér le és emelkedik fel; by: ennyit mozdulnak, wait: ennyi ideig vannak lent. A böngésző kattintását is elküldi (tests/pencil.js)
  const fingers = c => async (pts, { by = 0, wait = 60, extra } = {}) => {
    const ids = pts.map((p, i) => 'ujj' + i); for (const [i, p] of pts.entries()) await c.down(ids[i], p); if (extra) await extra(); if (by) for (const [i, p] of pts.entries()) await c.to(ids[i], [p[0] + (i % 2 ? -by : by), p[1]], 2);
    await c.wait(wait); for (const id of ids) await c.up(id);
  };
  const around = (p, n) => [[-40, 0], [40, 0], [0, 50], [0, -50]].slice(0, n).map(d => [p[0] + d[0], p[1] + d[1]]);

  for (const [label, device] of [['telefon', PHONE], ['fekvő iPad', PRO]]) await t('ujjas visszavonás, ' + label + ': két ujjal koppintva visszavon, hárommal újra, szöveggel; a nézet nem mozdul, lap nem nyílik', device, 'lakas1f', async (h, page) => {
    await h.put(FROOMS()); await h.tab('Lakás'); const c = await pencil(page), tap = fingers(c), g = await pen(h, page, device), start = await h.plan(), mid = await g.at(2000, 1500), said = async want => { await h.settle(); assert.strictEqual(await toastOf(page), want); assert(!await h.sheet(), 'lap nyílt'); assert.strictEqual(await page.locator(MENU_).count(), 0); };
    await tap(around(mid, 2)); await said('Nincs mit visszavonni.'); await tap(around(mid, 3)); await said('Nincs mit újra végrehajtani.'); assert.deepStrictEqual(await h.plan(), start);
    await villany(h, page); await place(h, page, g, 'dugalj', 1500, 15); await g.close(); const one = await h.plan(); await place(h, page, g, 'dugalj', 2500, 15); await g.close(); const two = await h.plan(); assert.strictEqual(two.home.fittings.length, 2);
    // rajzoló eszközzel is: az első ujj koppintása nem tesz le semmit
    const v = await g.view(), wall = await g.at(1000, 15); await tap([wall, [wall[0] + 80, wall[1] + 60]], { by: 4 }); await said('Visszavonva'); assert.deepStrictEqual(await h.plan(), one, 'egy lépés'); assert.deepStrictEqual(await g.view(), v, 'a nézet elmozdult');
    await g.tool('select'); await tap(around(mid, 2), { by: 4 }); await said('Visszavonva'); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page)); await tap(around(mid, 3)); await said('Újra végrehajtva'); assert.deepStrictEqual(await h.plan(), one); await tap(around(mid, 3)); assert.deepStrictEqual(await h.plan(), two);
    // a böngésző valódi érintéseivel; utána egy ujj megint koppint
    const [p, q] = around(mid, 2); await g.T('touchStart', p); await g.T('touchStart', p, q); await g.T('touchEnd'); await said('Visszavonva'); assert.deepStrictEqual(await h.plan(), one); await g.tap(await g.at(5600, 1500)); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Háló');
    // a lap mellett is; az éppen írt érték előbb elmentődik, és azt vonja vissza
    await page.locator('#sheet [data-key="room:height"]').fill('2,5'); await tap(around(await g.at(5600, device === PHONE ? 1000 : 1500), 2)); await h.settle(); assert.deepStrictEqual(await h.plan(), one); assert.strictEqual(await page.locator('[data-act="redo"]').isDisabled(), false);
  });

  await t('ujjas visszavonás, iPad: nagyítás, tolás, hosszú vagy elmozduló érintés, négy ujj, a rajzon kívüli ujj, toll és tenyér nem váltja ki', IPAD, 'lakas1f', async (h, page) => {
    await h.put(FROOMS()); await h.tab('Lakás'); const c = await pencil(page), tap = fingers(c), g = await pen(h, page, IPAD), mid = await g.at(2000, 1500); await villany(h, page); await place(h, page, g, 'dugalj', 1500, 15); await g.close(); await g.tool('select'); const now = await h.plan(), same = async why => { await h.settle(); assert.deepStrictEqual(await h.plan(), now, why); assert.notStrictEqual(await toastOf(page), 'Visszavonva', why); if (await h.sheet()) await g.close(); };
    const v = await g.view(); await tap(around(mid, 2), { by: 14 }); await same('nagyítás'); assert.notDeepStrictEqual(await g.view(), v, 'a két ujj továbbra is nagyít'); await tap(around(mid, 2), { wait: 330 }); await same('hosszú'); await tap(around(mid, 4)); await same('négy ujj');
    { const [p, q] = around(mid, 2); await c.down('a', p); await c.down('b', q); await c.to('a', [p[0] + 12, p[1] + 12], 2); await c.to('b', [q[0] + 12, q[1] + 12], 2); await c.up('a'); await c.up('b'); await same('tolás'); await c.down('a', p); await c.up('a'); if (await h.sheet()) await g.close(); await c.down('b', q); await c.up('b'); await same('egymás után két koppintás'); await c.down('a', p); await c.down('b', q); await c.cancel('b'); await c.up('a'); await same('megszakítva'); }
    { const b = await page.locator('.hm-bar .seg').boundingBox(); await tap([mid, [b.x + 2, b.y + 2]]); await same('az egyik ujj a rajzon kívül'); await c.down('a', [b.x + 2, b.y + 2]); await c.wait(400); await tap([mid]); await c.up('a'); await same('máshol pihenő ujj'); }
    // toll előtte, közben, tenyérrel
    await c.down('toll', await g.at(-300, -600)); await c.up('toll', false); await tap(around(mid, 2)); await same('közvetlenül a toll után'); await c.rest();
    await c.down('toll', await g.at(-300, -600)); await tap(around(mid, 2)); await c.up('toll', false); await same('a toll lent van'); await c.rest(); await tap(around(mid, 2), { extra: async () => { await c.down('toll', await g.at(-300, -600)); await c.up('toll', false); } }); await same('közben toll'); await c.rest();
    await tap(around(mid, 2)); await h.settle(); assert.strictEqual((await h.plan()).home.fittings === undefined || !(await h.plan()).home.fittings.length, true, 'később megint él'); assert(await undoOff(page));
  });

  await t('ujjas visszavonás, iPad: az első ujjal kezdett rajzolás, húzás nyomtalanul eldobódik; félkész falnál és csőnél az utolsó pontot veszi vissza', IPAD, 'lakas1f', async (h, page) => {
    await h.put(PHOME()); await h.tab('Lakás'); const c = await pencil(page), tap = fingers(c), g = await pen(h, page, IPAD), start = await h.plan(), clean = async why => { await h.settle(); assert.strictEqual(await page.locator('.hd-ink > *, .plan-tip, .drag, .hf-gone, .hd-on, .hd-lift, .moving').count(), 0, why); assert(!await h.sheet(), why); };
    const base = async () => { await g.tool('select'); await g.tap(await g.at(5600, 1500)); await g.field('room:height', '2,5'); await g.close(); };
    // szoba rajzolása, a szoba, az ajtó és a szerelvény megfogása közben
    for (const [tool, x, y] of [['room', 300, 3700], ['ablak', 1500, 15], ['select', 1500, 1500], ['select', 3050, 2990], ['select', ...PXY.d2]]) { await base(); await g.tool(tool); const p = await g.at(x, y); await c.down('a', p); await c.to('a', [p[0] + 7, p[1] + 3], 2); await c.down('b', [p[0] + 60, p[1] + 60]); await c.up('b'); await c.up('a'); await clean(tool); assert.deepStrictEqual(await h.plan(), start, tool + ' ' + x); assert(await undoOff(page)); await c.wait(450); await clean(tool + ', később'); }
    // falak: a terv marad, a sarok tűnik el
    await base(); const now = await h.plan(); await g.tool('walls'); for (const p of [[300, 3700], [2500, 3700], [2500, 4700]]) await g.tap(await g.at(...p)); const dots = () => page.locator('.hd-ink .dot').count(), was = await dots(), far = await g.at(5500, 4600); await tap(around(far, 2)); assert.strictEqual(await dots(), was - 1); assert.strictEqual(await toastOf(page), 'Az utolsó sarok visszavonva'); assert.deepStrictEqual(await h.plan(), now); await tap(around(far, 2)); await tap(around(far, 2)); assert.strictEqual(await dots(), 0); assert.deepStrictEqual(await h.plan(), now); await tap(around(far, 2)); assert.deepStrictEqual(await h.plan(), start, 'utána a terv lépése');
    // cső
    await base(); await cso(h, page, g, 'aljzat'); await hit(g, 'e', [1000, 1500], [1000, 2300]); const n = await page.locator('.hd-ink .hp-dot').count(); await tap(around(await g.at(5500, 4600), 2)); assert.strictEqual(await page.locator('.hd-ink .hp-dot').count(), n - 1); assert.strictEqual(await toastOf(page), 'A cső utolsó pontja visszavonva'); assert.deepStrictEqual(await h.plan(), now);
  });

  // ---- Széles képernyő: főmenü, elemlista, adatlap ----
  const WIDE = { viewport: { width: 1366, height: 1024 }, hasTouch: true, isMobile: true };
  const FLAT5 = () => PHOME([{ id: 'p', a: 'e', b: 'd1', runs: [{ on: 'aljzat', pts: [{ id: 'q1', room: 'a', x: 1000, y: 2300 }, { id: 'q2', room: 'a', x: 3000, y: 2300 }] }] }]);
  const ROW = (kind, id) => '.hi-row[data-key="item:' + kind + ':' + id + '"]', current = page => page.locator('.hi-row[aria-current]').evaluateAll(l => l.map(e => e.getAttribute('data-key').slice(5)));
  // A menü, a lista, a rajz és az adatlap egymás mellett, átfedés és hézag nélkül
  const frame = (page, mini) => page.evaluate(mini => { const R = s => { const e = document.querySelector(s), b = e && e.getBoundingClientRect(); return b && b.width ? [b.left, b.right].map(Math.round) : null; }; return { nav: R('.tabbar'), list: R('.hm-items'), plan: R('.home-plan'), sheet: !mini && document.getElementById('sheet').open ? R('#sheet') : null, w: innerWidth, over: document.documentElement.scrollWidth > innerWidth }; }, mini);
  const beside = async (page, least, why) => { const f = await frame(page), l = [f.nav, f.list, f.plan, f.sheet].filter(Boolean); l.slice(1).forEach((b, i) => assert(Math.abs(b[0] - l[i][1]) <= 1, why + ': ' + JSON.stringify(f))); assert(!f.over && Math.abs(l[l.length - 1][1] - f.w) <= 1, why + ': ' + JSON.stringify(f)); assert(f.plan[1] - f.plan[0] >= least, why + ': kevés hely a rajznak ' + JSON.stringify(f)); return f; };

  for (const [label, device] of [['fekvő iPad', PRO], ['gép', DESKTOP]]) await t('elrendezés, főmenü, ' + label + ': minden fülön ikonsávvá csukható és visszanyitható, a választás megmarad, a címkék csukva is elérhetők', device, 'lakas1f', async (h, page) => {
    await h.put(FLAT5()); const fold = page.locator('[data-act="rail"]'), nav = async () => (await frame(page)).nav[1], look = async (slim, where) => {
      const x = await page.$$eval('.tabbar .tab, .tabbar .nav-fold', l => l.map(e => { const b = e.getBoundingClientRect(), i = e.querySelector('.i').getBoundingClientRect(); return { label: e.getAttribute('aria-label'), title: e.title, w: b.width, h: b.height, in: i.left >= b.left && i.right <= b.right }; })); assert(x.every(b => b.w >= 44 && b.h >= 44 && b.in), where + JSON.stringify(x));
      assert.strictEqual(await nav(), slim ? 56 : 210, where); assert.strictEqual(await fold.getAttribute('aria-expanded'), String(!slim)); if (slim) TABS.forEach((n, i) => assert(x[i + 1].label.startsWith(n) && x[i + 1].title.startsWith(n), where + n)); else assert(x.slice(1).every(b => !b.title)); assert(!(await frame(page)).over, where);
    };
    // amíg nem választ: a Lakás fülön ikonsáv, máshol a teljes menü
    for (const n of TABS) { await h.tab(n); await look(n === 'Lakás', n); } const was = await h.plan(); await h.press(fold); for (const n of TABS) { await h.tab(n); await look(true, n + ', csukva'); }
    await page.reload(); await page.waitForSelector('.tabbar'); await look(true, 'újratöltve'); assert(/hiba|figyelm/.test(await page.locator('.tab').nth(4).getAttribute('aria-label')), 'a jelzés szövege'); await h.press(fold); await h.tab('Lakás'); await look(false, 'Lakás, nyitva'); await page.reload(); await page.waitForSelector('.home-plan'); await look(false, 'Lakás, újratöltve'); await beside(page, 560, 'teljes menü'); assert.deepStrictEqual(await h.plan(), was); assert(await undoOff(page));
    await h.tab('Szekrény'); await h.press(page.locator('.cab .pt[data-side="bottom"]').first()); await h.settle(); if (await page.locator('.wiring-bar').count()) assert((await rectOf(page, '.wiring-bar')).l >= 210 && (await h.press(fold), (await rectOf(page, '.wiring-bar')).l >= 56));
  });

  for (const [label, device] of [['fekvő iPad', PRO], ['nagy iPad', WIDE], ['gép', DESKTOP]]) await t('elrendezés, elemlista, ' + label + ': szobánként minden elem; a koppintás ugyanazt nyitja és jelöli ki, mint a rajzon, és az elem látszik', device, 'lakas1f', async (h, page) => {
    const home = FLAT5(); home.rooms[0].openings.unshift({ id: 'n', type: 'ablak', wall: 'a1', left: 2500, width: 1000, height: 1500, sill: 900 }); await h.put(home); await h.tab('Lakás'); const g = await pen(h, page, device), start = await h.plan();
    assert.deepStrictEqual(await page.locator('.hi-list ul').evaluateAll(l => l.map(u => [...u.querySelectorAll('.hi-row')].map(e => e.getAttribute('data-key').slice(5)))), [['room:a', 'opening:x', 'opening:n', 'fitting:e', 'fitting:d1', 'fitting:d2', 'fitting:d3', 'fitting:l'], ['room:b', 'fitting:g'], ['pipe:p']]);
    const text = async (k, id) => (await page.locator(ROW(k, id)).innerText()).replace(/\s*\n\s*/g, ' | '); assert.strictEqual(await text('room', 'a'), 'Nappali | 12,00 m²'); assert.strictEqual(await text('opening', 'x'), 'Ajtó | 3. fal · 0,90 m'); assert.strictEqual(await text('opening', 'n'), 'Ablak | 1. fal · 1,00 m'); assert((await text('fitting', 'd1')).includes('2. fal · 30 cm magasan')); assert((await text('fitting', 'l')).includes('mennyezeten')); assert(/^Elosztószekrény – .*ugalj \| \d,\d\d m, ráhagyással \d,\d\d m$/.test(await text('pipe', 'p')), await text('pipe', 'p'));
    await tidy(page, 'fül'); await beside(page, 560, 'lap nélkül'); const spot = { 'room:b': [5600, 1500], 'opening:x': [3050, 2985], 'opening:n': [3000, 15], 'fitting:g': PXY.g, 'fitting:l': PXY.l, 'fitting:e': PXY.e, 'pipe:p': [2000, 2300] };
    for (const k in spot) {
      // a rajzot előtte elnagyítva, hogy az elem ne látszódjon
      const [kind, id] = k.split(':'), p = await g.at(...(kind === 'room' ? [500, 500] : [6800, 2800])); await page.mouse.move(...p); for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -300); await h.settle(); await h.press(page.locator(ROW(kind, id))); await h.settle(); const title = await h.title(); assert.deepStrictEqual(await current(page), [k]); await tidy(page, k); if (kind !== 'pipe') await beside(page, 560, k);
      const q = await g.at(...spot[k]), S = await rectOf(page, '.home-plan'), d = await rectOf(page, '#sheet'); assert(q[0] > S.l && q[0] < S.r && q[1] > S.t && q[1] < S.b && !(q[0] > d.l && q[1] > d.t), k + ' nem látszik: ' + q); assert(d.r >= device.viewport.width - 17, 'az adatlap jobbra nyílik');
      if (kind !== 'pipe') await menuNeat(page, null, k); const want = await page.locator('#sheet').innerText(); await g.close(); assert.deepStrictEqual(await current(page), [k], 'a lap bezárása után is'); await h.press(page.locator('[data-act="planfit"]')); await page.keyboard.press('Escape'); await h.settle(); assert.deepStrictEqual(await current(page), []);
      await g.tap(await g.at(...spot[k])); assert.strictEqual(await h.title(), title, k); if (kind !== 'pipe') assert.strictEqual(await page.locator('#sheet').innerText(), want); assert.deepStrictEqual(await current(page), [k], 'a rajzról'); await g.close(); await page.keyboard.press('Escape'); await h.settle();
    }
    // rajzoló eszköznél is kijelöl; az elrejtett felületű cső megjelenik
    await g.tool('room'); await h.press(page.locator(ROW('room', 'b'))); await h.settle(); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Háló'); assert.strictEqual(await page.locator('.hd-tools [aria-checked="true"]').getAttribute('data-tool'), 'select'); await g.close(); await villany(h, page); await h.press(page.locator('[data-act="hpshow"][data-v="aljzat"]')); await h.settle(); const lines = () => page.locator('.hp-pipes .hp-aljzat').count(); assert.strictEqual(await lines(), 0); await h.press(page.locator(ROW('pipe', 'p'))); await h.settle(); assert(await lines() > 0); assert.deepStrictEqual(await h.plan(), start);
  });

  await t('elrendezés, hosszú elemlista, fekvő iPad: magában görög, a rajzon kijelölthöz odagördül, módosításkor a helyén marad; becsukható, és ez megmarad', PRO, 'lakas1f', async (h, page) => {
    const home = { rooms: Array.from({ length: 12 }, (_, i) => drawn('sz' + i + '-', 'Szoba ' + (i + 1), i % 4 * 3120, Math.floor(i / 4) * 3120, 3000, 3000, [{ id: 'o' + i, type: 'ablak', wall: 'sz' + i + '-1', left: 1000, width: 900, height: 1500, sill: 900 }])), thick: 120 }; await h.put(home); await h.tab('Lakás'); const g = await pen(h, page, PRO), top = () => page.$eval('.hi-list', e => e.scrollTop), inside = async sel => { const a = await rectOf(page, '.hi-list'), b = await rectOf(page, sel); assert(b.t >= a.t && b.b <= a.b, sel + JSON.stringify([a, b])); };
    assert(await page.$eval('.hi-list', e => e.scrollHeight > e.clientHeight + 200)); assert(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1)); assert.strictEqual(await top(), 0);
    await g.tap(await g.at(3 * 3120 + 1500, 2 * 3120 + 2100)); assert.deepStrictEqual(await current(page), ['room:sz11-']); await inside(ROW('room', 'sz11-')); const y = await top(); assert(y > 100); await g.field('room:height', '2,5'); assert.strictEqual(await top(), y, 'módosítás után'); await g.close(); assert.strictEqual(await top(), y);
    await page.$eval('.hi-list', e => { e.scrollTop = 40; }); await page.waitForTimeout(60); await g.close().catch(() => {}); assert.strictEqual(await top(), 40, 'a kijelölés nem rántja vissza');
    // becsukva a rajz kapja a helyet
    const full = await frame(page), was = await g.view(); await h.press(page.locator('.hm-items [data-act="items"]')); await h.settle(); const f = await beside(page, 900, 'csukva'); assert.strictEqual(f.list, null); assert.strictEqual(f.plan[1] - f.plan[0], full.plan[1] - full.plan[0] + 218); assert((await g.view())[0] >= was[0]); await tidy(page, 'csukva'); await page.reload(); await page.waitForSelector('.home-plan'); assert.strictEqual((await frame(page)).list, null, 'megmarad'); await h.press(page.locator('.hi-open')); await h.settle(); assert((await frame(page)).list); await page.reload(); await page.waitForSelector('.home-plan'); assert((await frame(page)).list);
    await h.put({ rooms: [] }); await page.waitForSelector('.home-empty'); assert.strictEqual(await page.locator('.hm-items, .hi-open').count(), 0, 'üres terv'); await beside(page, 1100, 'üres');
  });

  await t('elrendezés, keskenyebb gép és elforgatás: ha a lap mellett nem maradna hely, a lista félreáll; álló iPaden és telefonon a mostani elrendezés', PRO, 'lakas1f', async (h, page) => {
    await h.put(FLAT5()); await h.tab('Lakás'); const g = await pen(h, page, PRO), only = '.nav-fold, .hd-steps, .hm-items, .hi-open', shown = () => page.locator(only).evaluateAll(l => l.filter(e => e.getClientRects().length).length);
    await page.setViewportSize({ width: 1080, height: 810 }); await h.settle(); assert((await frame(page)).list); await h.press(page.locator(ROW('opening', 'x'))); await h.settle(); assert((await h.title()).startsWith('Ajtó')); let f = await beside(page, 560, 'félreáll'); assert.strictEqual(f.list, null); await tidy(page, 'lap'); await h.press(page.locator('.hi-open')); await h.settle(); assert(!await h.sheet(), 'a lista gombja a lapot csukja be'); assert((await frame(page)).list); assert.deepStrictEqual(await current(page), ['opening:x']);
    // állóra fordítva, nyitott lappal is
    await h.press(page.locator(ROW('room', 'b'))); await h.settle(); await page.setViewportSize({ width: 810, height: 1080 }); await h.settle(); assert.strictEqual(await shown(), 0); assert.strictEqual(await page.locator(only).count(), 0); assert.strictEqual(await page.locator('.tab[aria-label], .navrail').count(), 0); assert(await h.sheet()); f = await frame(page); assert.deepStrictEqual(f.plan, [0, 810]); await g.close();
    await page.setViewportSize(PHONE.viewport); await h.settle(); assert.strictEqual(await page.locator(only).count(), 0); await page.setViewportSize({ width: 932, height: 430 }); await h.settle(); assert.strictEqual(await shown(), 0, 'fektetett telefon'); await page.setViewportSize(PRO.viewport); await h.settle(); await beside(page, 560, 'vissza'); assert((await frame(page)).list); await page.emulateMedia({ media: 'print' }); assert.strictEqual(await shown(), 0, 'nyomtatás'); await page.emulateMedia({ media: 'screen' });
    // a 3D és a Szobák nézet a menü mellett tölti ki a helyet, átméretezve is
    for (const v of ['3d', 'rooms']) { await h.go(v); assert.strictEqual(await page.locator('.hm-items, .hd-steps').count(), 0); await tidy(page, v); const w = () => rectOf(page, v === '3d' ? '.h3-dlg' : '.hm-list'); assert.strictEqual(Math.round((await w()).l), 56, v); if (v === '3d') assert.strictEqual(Math.round((await w()).r), 1194); await h.press(page.locator('[data-act="rail"]')); await h.settle(); assert.strictEqual(Math.round((await w()).l), 210, v); await h.press(page.locator('[data-act="rail"]')); await h.settle(); }
  });

  await t('elrendezés, visszavonás a rajz mellett, fekvő iPad: a két gombpár együtt vált, félkész falnál a sarkot veszi vissza; a kis lap bal oldalt, az elemlista fölött nyílik', PRO, 'lakas1f', async (h, page) => {
    await h.put(FROOMS()); await h.tab('Lakás'); const g = await pen(h, page, PRO), start = await h.plan(), pair = async (u, r) => { for (const [a, v] of [['undo', u], ['hdundo', u], ['redo', r], ['hdredo', r]]) assert.strictEqual(await page.locator('[data-act="' + a + '"]').isEnabled(), v, a); }; await pair(false, false); for (const e of await page.locator('.hd-steps button').all()) { const b = await e.boundingBox(); assert(b.width >= 44 && b.height >= 44); }
    const T = await rectOf(page, '.hd-tools'), U = await rectOf(page, '.hd-steps'), S = await rectOf(page, '.home-plan'); assert(U.l >= T.r - 1 && U.t < T.b && U.b > T.t && S.t - U.b < 30, 'az eszközsávnál');
    await villany(h, page); await place(h, page, g, 'dugalj', 1500, 15); await pair(true, false); const d = await rectOf(page, '#sheet'), q = await g.at(1500, 15); assert(d.l === 72 && d.r === 452 && d.b === 818, JSON.stringify(d)); assert(!(q[0] < d.r && q[1] > d.t)); const F = await rectOf(page, '[data-act="planfit"]'); assert(F.l >= d.r, 'a gombok nincsenek a lap alatt'); await g.close(); const one = await h.plan();
    await h.act('hdundo'); assert.deepStrictEqual(await h.plan(), start); await pair(false, true); await h.act('hdredo'); assert.deepStrictEqual(await h.plan(), one); await pair(true, false); await h.act('undo'); await pair(false, true); await h.act('redo'); await pair(true, false);
    await h.press(page.getByRole('tab', { name: 'Építés' })); await h.settle(); await g.tool('walls'); for (const p of [[300, 3700], [2500, 3700]]) await g.tap(await g.at(...p)); assert.strictEqual(await page.locator('.hd-ink .dot').count(), 2); await h.act('hdundo'); assert.strictEqual(await page.locator('.hd-ink .dot').count(), 1); assert.deepStrictEqual(await h.plan(), one); await tidy(page, 'félkész fal');
  });

  // ---- Körök ----
  // e – d1 – d2 a falban, e – l – g a födémben; d3-hoz nem megy cső
  const KHOME = () => PHOME([['p1', 'e', 'd1', 'aljzat', [['q1', 1000, 2300], ['q2', 3000, 2300]]], ['p2', 'd1', 'd2', 'fal', []], ['p3', 'e', 'l', 'fodem', []], ['p4', 'l', 'g', 'fodem', []]].map(([id, a, b, on, pts]) => ({ id, a, b, size: 20, runs: [{ on, pts: pts.map(([id, x, y]) => ({ id, room: 'a', x, y })) }] })));
  const kors = async h => { const p = await h.plan(), order = await h.page.evaluate(p => ET.circuits(p).map(c => c.dev.id), p); return { ids: order, of: Object.fromEntries(p.home.fittings.map(f => [f.id, f.circuit ? order.indexOf(f.circuit) + 1 : 0])), colors: p.home.colors }; };
  const kset = async (h, of) => { const o = (await kors(h)).ids; await h.page.evaluate(([m, o]) => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)); for (const id in m) ET.assignCircuit(p, [id], o[m[id] - 1]); localStorage.setItem(k, JSON.stringify(p)); }, [of, o]); await h.page.reload(); await h.page.waitForSelector('.home-plan'); };
  // mi látszik: a szerelvények jele és a halványak; a csövek színe
  const kview = page => page.evaluate(() => {
    const svg = document.querySelector('.home-plan'), marks = {}, faded = []; svg.querySelectorAll('.hc-mark').forEach(g => { marks[g.dataset.ft] = g.textContent + (g.classList.contains('hc-far') && !g.classList.contains('hc-off') ? '~' : ''); if (g.classList.contains('hc-dim')) faded.push(g.dataset.ft); });
    const col = e => getComputedStyle(e).stroke, pipes = {}; svg.querySelectorAll('.hp-pipes .hp-line').forEach(e => { const g = e.closest('g[data-cso]') || e.closest('g'); (pipes[e.classList[1]] = pipes[e.classList[1]] || []).push(col(e) + (e.closest('.hc-dim') ? ' halvány' : '')); });
    const by = {}; svg.querySelectorAll('.hc-mark:not(.hc-off) circle').forEach(e => { by[e.parentNode.dataset.ft] = e.parentNode.classList.contains('hc-far') ? col(e) : getComputedStyle(e).fill; }); return { marks, faded: faded.sort(), pipes, by };
  });
  const kstart = async (h, page, device, of) => { h.page = page; await h.put(KHOME()); await h.tab('Lakás'); if (of) await kset(h, of); const g = await pen(h, page, device); await villany(h, page); return g; };

  for (const [label, device] of [['iPad', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }], ['telefon', PHONE]]) await t('vezetékek, javaslat a körből, ' + label + ': csak gombra kerül be, egy lépés; a kör változását jelzi, az adat marad; a lámpánál szól a hiányzó szálakról', device, 'lakas1f', async (h, page) => {
    const p0 = P2().slice(0, 1); p0[0].size = 20; p0.push({ id: 'pl', a: 'd1', b: 'l', size: 20, runs: [{ on: 'fodem', pts: [] }] }); await h.put(PHOME(p0)); await h.tab('Lakás'); h.page = page; const ids = (await kors(h)).ids; await kset(h, { d1: 4 }); const g = await pen(h, page, device), was = await h.plan(), W1 = async () => (await pipesOf(h))[0].wires, box = page.locator('#sheet .hw-offer');
    await g.tap(await g.at(1700, 2300)); assert(/Javaslat a körökből: 3 × 2,5 mm²/.test(await box.innerText()), await box.innerText()); assert(!(await box.innerText()).includes('játszószál')); assert.deepStrictEqual(await h.plan(), was); await tidy(page, 'javaslat'); const b = await page.locator('[data-act="hwtake"]').boundingBox(); assert(b.height >= 44); await h.act('hwtake'); assert.deepStrictEqual(await W1(), [{ n: 3, cs: 2.5 }]); assert.strictEqual(await box.count(), 0); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was); await h.act('redo'); await g.close();
    await page.evaluate(id => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)); p.rows.flat().find(d => d.id === id).circuit.cs = 4; localStorage.setItem(k, JSON.stringify(p)); }, ids[3]); await page.reload(); await page.waitForSelector('.home-plan'); const g2 = await pen(h, page, device);
    await g2.tap(await g2.at(1700, 2300)); assert(/megváltoztak a körök.*3 × 4 mm²/s.test(await box.innerText()), await box.innerText()); await tidy(page, 'eltérés'); assert.deepStrictEqual(await W1(), [{ n: 3, cs: 2.5 }], 'az adat marad'); await h.act('hwkeep'); assert.strictEqual(await page.locator('.hw-drift').count(), 0); assert.deepStrictEqual(await W1(), [{ n: 3, cs: 2.5 }]); if (device === PHONE) await h.act('hwopen'); await h.act('hwtake'); assert.deepStrictEqual(await W1(), [{ n: 3, cs: 4 }]); await g2.close(); await page.keyboard.press('Escape'); await h.settle();
    await kset(h, { l: 1 }); const g3 = await pen(h, page, device); await g3.tap(await g3.at(3000, 1150)); assert((await box.innerText()).includes('játszószálakat még nem tudja'), await box.innerText());
  });

  for (const [label, device] of [['telefon', PHONE], ['fekvő iPad', PRO], ['gép', DESKTOP]]) await t('körök, hozzárendelés, ' + label + ': a szerelvény lapján választva, majd egymás után koppintva; mind külön visszavonható; magától semmit', device, 'lakas1f', async (h, page) => {
    const g = await kstart(h, page, device), start = await h.plan(), hit = async k => g.tap(await g.at(...PXY[k])); assert.strictEqual(await page.locator('.hc-mark, .hc-tint, .hc-no').count(), 0, 'hozzárendelés nélkül a mostani rajz'); assert.deepStrictEqual(await h.todos(), []);
    await hit('d1'); assert.strictEqual(await page.locator('#sheet .hc-fit .hv').innerText(), 'nincs körhöz rendelve'); await tidy(page, 'lap'); await h.act('hcpick'); assert.strictEqual(await page.locator('.hc-grid .hc-chip').count(), 9); for (const e of await page.locator('.hc-grid .hc-chip').all()) assert((await e.boundingBox()).height >= 44); await tidy(page, 'választó');
    await h.press(page.locator('.hc-grid .hc-chip', { hasText: 'Nappali, szobák dugalj' })); await h.settle(); assert.deepStrictEqual((await kors(h)).of, { e: 0, d1: 4, d2: 0, d3: 0, g: 0, l: 0 }); assert.strictEqual((await page.locator('#sheet .hc-fit .hv').innerText()).replace(/\s+/g, ' '), '4 Nappali, szobák dugalj'); await g.close(); await page.keyboard.press('Escape'); await h.settle();
    await hit('d2'); assert((await page.locator('.hf-offer .hc-chip').innerText()).includes('Nappali, szobák dugalj'), 'a szomszéd köre csak ajánlat'); assert.strictEqual((await kors(h)).of.d2, 0); await g.close(); await page.keyboard.press('Escape'); await h.settle();
    // egymás után
    await h.act('hclist'); await tidy(page, 'körök'); await h.press(page.locator('.hc-row', { hasText: 'Nappali, szobák dugalj' }).locator('.hc-add')); await h.settle(); assert(!await h.sheet()); assert(/^4 Koppints a szerelvényekre .*1 db$/.test(await g.say()), await g.say()); await tidy(page, 'eszköz');
    for (const k of ['d2', 'd3']) await hit(k); assert.deepStrictEqual((await kors(h)).of, { e: 0, d1: 4, d2: 4, d3: 4, g: 0, l: 0 }); assert(/3 db$/.test(await g.say())); await hit('e'); assert((await kors(h)).of.e === 0 && (await toastOf(page)).includes('elosztóból')); await g.tap(await g.at(1000, 1300)); await hit('d3'); assert.strictEqual((await kors(h)).of.d3, 0, 'újra koppintva kikerül'); await h.act('undo'); assert.strictEqual((await kors(h)).of.d3, 4);
    assert.deepStrictEqual((await kview(page)).marks, { d1: '4', d2: '4', d3: '4~', g: '–', l: '–' }); await h.act('hcdone'); assert.strictEqual(await page.locator('.hd-tools [aria-checked="true"]').getAttribute('data-tool'), 'select'); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []); await tidy(page, 'kész'); const full = await h.plan();
    const todo = await h.todos(); assert(todo.some(x => x.startsWith('2 szerelvény nincs körhöz rendelve')) && todo.some(x => /^Dugalj, .*nem ér el az elosztóig/i.test(x)), todo.join('\n')); assert.deepStrictEqual(await h.plan(), full);
    for (const n of [{ d3: 0 }, { d2: 0 }, { d1: 0 }]) { await h.act('undo'); const of = (await kors(h)).of; for (const k in n) assert.strictEqual(of[k], 0); } assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page)); for (let i = 0; i < 3; i++) await h.act('redo'); assert.deepStrictEqual(await h.plan(), full); await page.reload(); await page.waitForSelector('.hc-mark'); assert.strictEqual((await kview(page)).marks.d2, '4');
  });

  for (const [label, device] of [['telefon', PHONE], ['fekvő iPad', PRO], ['sötét iPad', { ...PRO, colorScheme: 'dark' }]]) await t('körök, szín és kiemelés, ' + label + ': a cső a köre színével, a közösben több szám; a megkoppintott kör marad erős, egy koppintással vége', device, 'lakas1f', async (h, page) => {
    const g = await kstart(h, page, device, { d1: 4, d2: 4, l: 1, g: 2, d3: 3 }), was = await h.plan(); let v = await kview(page); const [c1, c2, c4] = [v.by.l, v.by.g, v.by.d1]; assert.strictEqual(new Set([c1, c2, c4, v.by.d3]).size, 4); assert.strictEqual(v.by.d2, c4); assert.deepStrictEqual(v.marks, { d1: '4', d2: '4', d3: '3~', g: '2', l: '1' });
    assert.deepStrictEqual([v.pipes['hp-fal'].every(c => c === c4), v.pipes['hp-aljzat'].every(c => c === c4)], [true, true]); assert(v.pipes['hp-fodem'].includes(c2) && v.pipes['hp-fodem'].some(c => ![c1, c2, c4].includes(c)), 'a közös cső semleges: ' + v.pipes['hp-fodem']); assert((await page.locator('.hp-tag').allTextContents()).some(x => /^(20)?12$/.test(x.replace(/\s/g, ''))), 'a közös cső számai');
    // csőről: a kis lap marad, a kör kiemelve
    await g.tap(await g.at(2000, 2300)); v = await kview(page); assert.deepStrictEqual(v.faded, ['d3', 'g', 'l']); assert(v.pipes['hp-fodem'].every(c => c.endsWith('halvány')) && !v.pipes['hp-aljzat'].some(c => c.endsWith('halvány'))); assert((await h.title()).startsWith('Cső')); assert((await page.locator('#sheet .hc-in').innerText()).includes('Nappali, szobák dugalj')); await tidy(page, 'cső'); await g.close(); await h.act('hcoff'); assert.deepStrictEqual((await kview(page)).faded, []); await page.keyboard.press('Escape'); await h.settle();
    // közös cső: a lapján mindkettő, onnan kiemelhető
    const mid = [1000, 1150]; await g.tap(await g.at(...mid)); assert.deepStrictEqual((await page.locator('#sheet .hc-in .hc-chip').allInnerTexts()).map(x => x.replace(/\s+/g, ' ')), ['1 Világítás nappali, konyha', '2 Világítás szobák, fürdő']); assert.deepStrictEqual((await kview(page)).faded, []); await h.press(page.locator('#sheet .hc-in .hc-chip').nth(1)); await h.settle(); assert.deepStrictEqual((await kview(page)).faded, ['d1', 'd2', 'd3'], 'a lámpa is útba esik'); await h.press(page.locator('#sheet .hc-in .hc-chip').nth(1)); await h.settle(); assert.deepStrictEqual((await kview(page)).faded, []); await g.close(); await page.keyboard.press('Escape'); await h.settle();
    // szerelvényről és a listáról
    await g.tap(await g.at(...PXY.l)); await h.press(page.locator('#sheet .hc-eye')); await h.settle(); await g.close(); assert.deepStrictEqual((await kview(page)).faded, ['d1', 'd2', 'd3', 'g']); await h.act('hclist'); await h.press(page.locator('#sheet .hc-main').nth(3)); await h.settle(); if (await h.sheet()) await g.close(); assert.deepStrictEqual((await kview(page)).faded, ['d3', 'g', 'l']); await tidy(page, 'kiemelve');
    // közben a megszokott kijelölés, húzás és törlés
    await g.tap(await g.at(...PXY.g)); assert((await h.title()).includes('Háló')); await g.close(); await page.keyboard.press('Escape'); await h.settle(); assert.strictEqual(await page.locator('[data-act="hcoff"]').count(), 1, 'az Esc a kijelölést szünteti meg'); await g.drag(await g.at(...PXY.l), await g.at(2500, 1400), null, 450); const moved = (await h.plan()).home.fittings.find(f => f.id === 'l'); assert(moved.x > 2300 && moved.circuit, JSON.stringify(moved)); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was);
    if (await h.sheet()) await g.close(); await h.act('hcoff'); assert.deepStrictEqual((await kview(page)).faded, []); assert.strictEqual(await page.locator('.hc-now').count(), 0);
    // a cső színe a felületé
    await h.act('hclist'); await h.press(page.locator('#sheet').getByRole('button', { name: 'Felület', exact: true })).catch(async () => h.press(page.locator('#sheet').getByText('Felület', { exact: true }))); await h.settle(); await g.close(); v = await kview(page); assert(![c1, c2, c4].includes(v.pipes['hp-aljzat'][0])); assert.strictEqual(v.marks.d1, '4'); assert.strictEqual(await page.locator('.hc-by').count(), 0); await page.reload(); await page.waitForSelector('.hc-mark'); assert.deepStrictEqual((await kview(page)).pipes, v.pipes, 'megmarad'); assert.deepStrictEqual(await h.plan(), was);
  });

  for (const [label, device] of [['telefon', PHONE], ['fekvő iPad', PRO]]) await t('körök, 3D, ' + label + ': ugyanaz a szám és kiemelés; a listából is, egy koppintással vége', device, 'lakas1f', async (h, page) => {
    const g = await kstart(h, page, device, { d1: 4, d2: 4, l: 1, g: 2 }); await h.go('3d'); await page.waitForSelector('.h3-dlg canvas'); await page.waitForTimeout(150); const see = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.h3-kor')].map(e => [e.dataset.ft, e.textContent + (e.firstChild.classList.contains('hc-off') ? '!' : '')])));
    assert.deepStrictEqual(await see(), { d1: '4', d2: '4', g: '2', l: '1' }, 'a kör nélküli jele csak hozzárendeléskor'); const shot = () => page.locator('.h3-dlg canvas').screenshot(), all = await shot(); await tidy(page, '3D'); await h.press(page.locator('.hc-pill')); await h.settle(); await h.press(page.locator('#sheet .hc-main').nth(1)); await h.settle(); if (await h.sheet()) await g.close(); await page.waitForTimeout(150);
    assert.deepStrictEqual(Object.keys(await see()), ['g', 'l']); assert(!(await shot()).equals(all), 'a rajz is halványul'); await tidy(page, '3D, kiemelve'); await h.go('plan'); assert.deepStrictEqual((await kview(page)).faded, ['d1', 'd2'], 'az alaprajzon is ez a kör'); await h.go('3d'); await h.press(page.locator('.hc-pill')); await h.settle(); await page.waitForTimeout(150); assert.strictEqual(Object.keys(await see()).length, 4);
  });

  for (const [label, device] of [['telefon', PHONE], ['fekvő iPad', PRO]]) await t('körök, új kör és törlés, ' + label + ': a szerelvény lapjáról felvett kör egy lépés; törléskor a szerelvény marad, visszavonáskor a hozzárendelés is visszajön, a többi színe nem változik', device, 'lakas1f', async (h, page) => {
    const g = await kstart(h, page, device, { d1: 4, d2: 4, l: 1 }), was = await h.plan(), look = await kview(page), id = (await kors(h)).ids[3]; await g.tap(await g.at(...PXY.d3)); await h.act('hcpick'); await h.press(page.locator('.hc-plus')); await h.settle(); let k = await kors(h); assert.strictEqual(k.ids.length, 9); const added = (await h.plan()).home.fittings.find(f => f.id === 'd3').circuit; assert(added && !was.home.colors[added] && k.ids.includes(added)); assert(await h.sheet(), 'a kör lapja'); await g.close(); assert.strictEqual((await kview(page)).by.d1, look.by.d1); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was);
    await h.tab('Körök'); assert.strictEqual(await page.locator('.ctable .hc-no').count(), 8); await h.press(page.locator('tr[data-id="' + id + '"]')); await h.settle(); await h.press(page.locator('#sheet').getByRole('button', { name: /Törlés/ })); await h.settle(); assert((await toastOf(page)).includes('2 szerelvény kör nélkül maradt'), await toastOf(page)); await h.tab('Lakás'); let v = await kview(page); assert.deepStrictEqual(v.marks, { d1: '–', d2: '–', l: '1' }); assert.strictEqual(v.by.l, look.by.l); assert.strictEqual((await fits(h)).length, 6);
    await g.tap(await g.at(...PXY.d1)); assert((await page.locator('#sheet .hc-fit').innerText()).includes('a köre törölve lett')); await g.close(); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was); assert.deepStrictEqual((await kview(page)).by, look.by);
  });

  for (const [label, device] of [['telefon', PHONE], ['kis telefon', { ...PHONE, viewport: { width: 320, height: 568 } }], ['fektetett telefon', { ...PHONE, viewport: { width: 844, height: 390 } }]]) await t('körök, elrendezés, ' + label + ': nincs új sor a rajz fölött, a rajz kiemeléskor sem ugrik; a közös csövön látszik a két szám', device, 'lakas1f', async (h, page) => {
    const g = await kstart(h, page, device), first = await rectOf(page, '.home-plan'), bar = () => page.$eval('.hd-strip', e => Math.round(e.getBoundingClientRect().height)), tall = await bar(), at = await g.view(); await kset(h, { d1: 4, d2: 4, l: 1, g: 2 }); await villany(h, page); const before = await rectOf(page, '.home-plan'); assert.strictEqual(await bar(), tall); if (label !== 'fektetett telefon') assert.deepStrictEqual([before, await g.view()], [first, at]); // fektetve az új teendő jelzése kétsoros lehet
    await tidy(page, 'fül');
    await h.act('hclist'); await tidy(page, 'lista'); await h.press(page.locator('#sheet .hc-main').first()); await h.settle(); if (await h.sheet()) await g.close(); await h.act('planfit'); assert.deepStrictEqual([await rectOf(page, '.home-plan'), await bar()], [before, tall], 'kiemelve'); await tidy(page, 'kiemelve'); for (const e of await page.locator('.hd-strip button').all()) if (await e.isVisible()) { const b = await e.boundingBox(); assert(b.width >= 43.9 && b.height >= 43.9, JSON.stringify(b)); }
    if (label !== 'kis telefon') assert((await page.locator('.hp-tag').allTextContents()).some(x => /^(20)?12$/.test(x.replace(/\s/g, ''))));
  });

  await t('körök, elemlista, fekvő iPad: a szerelvény mellett a köre, a végén a körök; a lista és az adatlap mellett is elfér', PRO, 'lakas1f', async (h, page) => {
    const g = await kstart(h, page, PRO, { d1: 4, d2: 4, l: 1 }), badge = k => page.locator(ROW('fitting', k) + ' .hc-no').innerText(); assert.deepStrictEqual([await badge('d1'), await badge('l'), await badge('g')], ['4', '1', '–']); assert.strictEqual(await page.locator(ROW('fitting', 'e') + ' .hc-no').count(), 0);
    const row = page.locator('.hc-items [data-act="hcfocus"]'); assert.strictEqual(await row.count(), 2); await h.press(row.nth(1)); await h.settle(); assert.deepStrictEqual((await kview(page)).faded, ['d3', 'g', 'l']); await beside(page, 560, 'kiemelve'); await h.press(page.locator(ROW('fitting', 'd1'))); await h.settle(); await beside(page, 560, 'lappal'); await tidy(page, 'lappal'); await g.close(); await h.press(row.nth(1)); await h.settle(); assert.deepStrictEqual((await kview(page)).faded, []);
  });

  // ---- Válaszfal a házon belül ----
  // a ház 8,00 × 6,50 m, a program által ismert fal 12 cm; stroke: egy mozdulat ujjal, egérrel vagy tollal (letett tenyérrel)
  const VHOUSE = (openings = [], fittings = []) => ({ rooms: [drawn('a', 'Ház', 0, 0, 8000, 6500, openings)], fittings, thick: 120 }), VWAYS = [['telefon', PHONE, 'ujj'], ['iPad', IPAD, 'ujj'], ['iPad', IPAD, 'toll'], ['gép', DESKTOP, 'egér']];
  const vstart = async (h, page, device, how, home) => {
    await h.put(home || VHOUSE()); await h.tab('Lakás'); const s = await stylus(h, page, device), g = s.g, near = (a, b, tol) => assert(Math.abs(a - b) <= (tol || 60), a + ' ≠ ' + b);
    return { g, s, near, stroke: async (a, b, stop) => { if (how === 'toll') { await s.draw([a, b], 40, stop); await s.c.rest(); } else await g.drag(await g.at(...a), await g.at(...b), stop); }, rooms: async () => (await g.home()).rooms, hits: () => page.locator('.vf-hit').count(), area: r => { const [w, l] = size(r); return w * l / 1e6; } };
  };
  for (const [label, device, how] of VWAYS) await t('válaszfal, ' + label + ', ' + how + ': faltól falig egy vonal kettéosztja a szobát; az érintés látszik, a név és a vastagság a kis lapon, egy lépés visszavonni', device, 'lakas1f', async (h, page) => {
    const v = await vstart(h, page, device, how), { g } = v, start = await h.plan(); await g.tool('walls'); assert((await g.say()).includes('Válaszfal'), await g.say());
    await v.stroke([3000, 60], [3030, 6440], async () => { assert(/Hozzáért: szétválik \d+,\d+ m² \+ \d+,\d+ m²/.test(await g.say()), await g.say()); assert.strictEqual(await v.hits(), 2, 'mindkét végén jel'); assert.deepStrictEqual(await h.plan(), start, 'közben a terv nem változik'); });
    const [a, b] = await v.rooms(); assert.strictEqual((await v.rooms()).length, 2); assert.deepStrictEqual([a.id, a.name, a.height, b.name, b.height], ['a', 'Ház', 2700, '', 2700]); v.near(b.walls[0].len, 3000); assert.strictEqual(a.walls[0].len + b.walls[0].len + 120, 8000); assert.deepStrictEqual([a.walls[1].len, b.walls[1].len], [6500, 6500]); assert.strictEqual(await v.hits(), 0); await tidy(page, 'szétvált');
    assert(await h.sheet(), 'a név azonnal megadható'); await g.field('room:name', 'Háló'); await g.field('room:split', '10'); const [c, d] = await v.rooms(); assert.strictEqual(d.name, 'Háló'); assert.strictEqual(c.walls[0].len + d.walls[0].len + 100, 8000, 'a külső méret marad'); await g.close(); assert.deepStrictEqual(await h.todos(), [], 'nincs „egymásba lóg”'); assert.deepStrictEqual((await h.labels('.home-plan')).bad, []);
    for (let i = 0; i < 3; i++) await h.act('undo'); assert.deepStrictEqual(await h.plan(), start, 'a rajzolás egy lépés'); assert(await undoOff(page));
  });

  for (const [label, device, how] of VWAYS) await t('válaszfal, ' + label + ', ' + how + ': L alakban, sarkonként rajzolva, a második falnál magától kész; utána húzható, a két szoba együtt követi; törléssel egyesül', device, 'lakas1f', async (h, page) => {
    const v = await vstart(h, page, device, how), { g } = v, start = await h.plan(); await g.tool('walls'); await v.stroke([50, 2000], [3600, 2030]); assert.deepStrictEqual(await h.plan(), start, 'még nincs kész'); assert(!await h.sheet()); assert((await g.say()).includes('vagy a szoba fala'), await g.say()); assert.strictEqual(await v.hits(), 1); await tidy(page, 'félkész');
    await v.stroke([3600, 1200], [3600, 40], async () => { assert((await g.say()).includes('Hozzáért')); }); let [a, b] = await v.rooms(); assert.strictEqual((await v.rooms()).length, 2); assert.deepStrictEqual([a.walls.length, b.walls.length], [6, 4]); v.near(b.walls[0].len, 3600); v.near(b.walls[1].len, 2000); await g.close(); assert.deepStrictEqual(await h.todos(), []);
    const made = await h.plan(), w = b.walls[0].len, l = b.walls[1].len; await g.tool('select'); await g.drag(await g.at(w + 60, 1000), await g.at(w - 540, 1000), null, 450); if (await h.sheet()) await g.close();
    [a, b] = await v.rooms(); assert(b.walls[0].len < w - 400, 'keskenyebb: ' + b.walls[0].len); assert.strictEqual(b.walls[1].len, l); const box = a.walls.map(x => x.len); assert.strictEqual(Math.max(...box), 8000); assert(box.includes(8000 - b.walls[0].len - 120), box.join()); assert.deepStrictEqual(await h.todos(), []); await h.act('undo'); assert.deepStrictEqual(await h.plan(), made, 'a húzás egy lépés');
    await g.tap(await g.at(w + 60, 1000)); await h.act('opmerge'); [a] = await v.rooms(); assert.strictEqual((await v.rooms()).length, 1); assert.deepStrictEqual([a.name, size(a)], ['Ház', [8000, 6500, 8000, 6500]]); assert((await toastOf(page)).includes('Egyesítve')); await h.act('undo'); assert.deepStrictEqual(await h.plan(), made);
  });

  for (const [label, device, how] of VWAYS) await t('válaszfal, ' + label + ', ' + how + ': a Szoba eszköz és a bezárt körvonal is kettéoszt; a belül lebegő szobára szól, a házon kívül a régi módon rajzol', device, 'lakas1f', async (h, page) => {
    const v = await vstart(h, page, device, how), { g } = v, start = await h.plan(); await g.tool('room'); await v.stroke([60, 60], [3000, 2000], async () => assert((await g.say()).includes('+'), await g.say())); let [a, b] = await v.rooms(); assert.strictEqual((await v.rooms()).length, 2); assert.deepStrictEqual(spotOf(b), [0, 0, 0]); assert.strictEqual(a.walls.length, 6); await g.close(); assert.deepStrictEqual(await h.todos(), []); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
    await v.stroke([2500, 2000], [5000, 4000]); assert.deepStrictEqual(await h.plan(), start, 'nem ront el semmit'); assert(/egyik falához sem ér/.test(await toastOf(page)), await toastOf(page)); assert(!await h.sheet());
    await g.tool('walls'); for (const [p, q] of [[[5000, 2000], [5000, 4000]], [[5000, 4000], [7960, 4000]]]) await v.stroke(p, q); assert.strictEqual((await v.rooms()).length, 1); while (await page.locator('[data-act="penback"]').count()) await h.act('penback');
    assert.deepStrictEqual(await h.plan(), start); await v.stroke([5000, 6460], [5000, 4000]); await v.stroke([5000, 4000], [7960, 4000]); [a, b] = await v.rooms(); assert.strictEqual((await v.rooms()).length, 2, await g.say()); const m = size(b).sort(); v.near(m[0], 2500); v.near(m[3], 3000); await g.close(); await h.act('undo');
    const o = await vstart(h, page, device, how, { ...VHOUSE(), rooms: [drawn('a', 'Ház', 0, 0, 4000, 6500)] }); await o.g.tool('room'); await o.stroke([4120, 100], [6500, 2500]); [a, b] = await o.rooms(); assert.deepStrictEqual(size(a), [4000, 6500, 4000, 6500], 'a meglévő szoba nem változik'); assert(b && !b.walls.some(x => x.valasz)); await o.g.close(); assert.deepStrictEqual((await h.todos()).filter(x => !/belmagasság/.test(x)), []);
  });

  for (const [label, device, how] of [['telefon', PHONE, 'ujj'], ['iPad', IPAD, 'toll']]) await t('válaszfal, ' + label + ', ' + how + ': nyíláson, szerelvényen nem megy át, megmondja, miért; a többi a jó szobához kerül; ajtó tehető bele', device, 'lakas1f', async (h, page) => {
    const v = await vstart(h, page, device, how, VHOUSE([{ id: 'n', type: 'ablak', wall: 'a1', left: 2500, width: 1500, height: 1500, sill: 900 }, { id: 'm', type: 'ajto', wall: 'a3', left: 500, width: 900, height: 2100, hinge: 'bal', swing: 'be' }], [PF('k', 'dugalj', 'a4', 1000, 300)])), { g } = v, start = await h.plan(); await g.tool('walls');
    await v.stroke([3000, 60], [3000, 6440], async () => assert(/ablak/.test(await g.say()), await g.say())); assert.deepStrictEqual(await h.plan(), start); assert(/ablak/.test(await toastOf(page)), await toastOf(page)); while (await page.locator('[data-act="penback"]').count()) await h.act('penback');
    await v.stroke([5000, 60], [5000, 6440]); const H = await g.home(), own = id => H.rooms.find(r => r.openings.some(o => o.id === id)).name; assert.strictEqual(H.rooms.length, 2, await g.say()); assert.deepStrictEqual([own('n'), own('m'), H.rooms.find(r => r.id === H.fittings[0].room).name, H.fittings[0].at], ['Ház', '', 'Ház', 1000]); await g.close(); const made = await h.plan();
    const x = H.rooms[1].at.x - 60; await g.tool('ajto'); if (how === 'toll') { await v.s.draw([[x, 3000]]); await v.s.c.rest(); } else await g.tap(await g.at(x, 3000)); assert.strictEqual((await g.home()).rooms.flatMap(r => r.openings).length, 3); assert(await h.sheet()); if (await h.sheet()) await g.close(); await h.act('undo'); assert.deepStrictEqual(await h.plan(), made);
  });

  await t('válaszfal, iPad, toll: megszakítva, második ujjal vagy eszközváltással nem marad utána semmi', IPAD, 'lakas1f', async (h, page) => {
    const v = await vstart(h, page, IPAD, 'toll'), { g, s } = v, start = await h.plan(), clean = async why => { assert.deepStrictEqual(await h.plan(), start, why); assert.strictEqual(await page.locator('.vf-hit, .vf-band').count(), 0, why); }; await g.tool('walls');
    await s.c.down('toll', await g.at(3000, 60)); await s.c.to('toll', await g.at(3000, 6440)); assert.strictEqual(await v.hits(), 2); await s.c.cancel('toll'); await h.settle(); await clean('pointercancel');
    await s.c.down('toll', await g.at(3000, 60)); await s.c.to('toll', await g.at(3000, 6440)); await s.hide(); await h.settle(); await s.c.up('toll'); await h.settle(); await clean('háttérbe ment');
    await v.stroke([50, 2000], [3600, 2000]); await g.tool('select'); await clean('eszközváltás'); assert.strictEqual(await page.locator('.hd-ink > :not(.hd-grid)').count(), 0);
  });

  // ---- Tervezés iPaden, tollal: a rajz helye, az eszközsáv, a kis lap ----
  const AIR = { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true };
  // Négy szoba, köztük vastagság nélküli, közös falak
  const FOUR = () => ({ rooms: [drawn('p', 'Nappali', 0, 0, 4200, 3400), drawn('q', 'Háló', 4200, 0, 3700, 3400), drawn('r', 'Konyha', 0, 3400, 4200, 3500), drawn('s', 'Fürdő', 4200, 3400, 3700, 3500)] });

  for (const [label, device, most] of [['fekvő iPad', AIR, [600, 560]], ['álló iPad', { ...AIR, viewport: { width: 820, height: 1180 } }, [900, 830]], ['iPad mini', { ...AIR, viewport: { width: 1133, height: 744 } }, [530, 440]]]) await t('rajz helye, ' + label + ': a cső és a dugalj beállításai nem veszik el a rajz helyét; minden gomb legalább 44 képpontos; eszközváltáskor a rajz nem ugrik', device, 'lakas1f', async (h, page) => {
    await h.put(FOUR()); await h.tab('Lakás'); const g = await pen(h, page, device), high = async () => (await rectOf(page, '.home-plan')).h; assert(await page.locator('[data-act="dict"]').isVisible(), 'Kijelölésnél ott a Diktálás');
    await villany(h, page); await g.tool('dugalj'); const v = await g.view(); assert(await high() >= most[0], 'dugalj: ' + await high()); assert(await page.locator('[data-act="dict"]').isHidden(), 'rajzolás közben a Diktálás helye a rajzé'); await tidy(page, 'dugalj');
    for (const id of ['cso', 'kapcsolo', 'dugalj']) { await g.tool(id); if (id === 'cso') { await h.press(page.locator('[data-act="hpon"][data-v="fal"]')); await h.settle(); assert(await high() >= most[1], 'cső: ' + await high()); await tidy(page, 'cső'); } const w = await g.view(), b = await rectOf(page, '.home-plan .geo'), S = await rectOf(page, '.home-plan'); assert(b.t >= S.t - 1 && b.b <= S.b + 1, id + ': kifér'); if (label === 'álló iPad') assert(w[0] === v[0] && Math.abs(w[1] - v[1]) <= 1 && Math.abs(w[2] - v[2]) <= 14, id + ': legfeljebb annyit mozdul, hogy kiférjen: ' + v + ' ' + w);
      const low = await page.evaluate(() => [...document.querySelectorAll('.hm-bar button, .hm-bar label:has(input)')].filter(e => e.offsetWidth).map(e => [e.textContent.trim() || e.getAttribute('aria-label'), Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]).filter(x => x[2] < 44 || x[1] < 36)); assert.deepStrictEqual(low, [], id); }
    // a kijelölt fül aláhúzása nem lóg a gombsorra
    const [tab, tools] = [await rectOf(page, '.hf-groups [aria-selected="true"]'), await rectOf(page, '.hd-tools')]; assert(tab.b <= tools.t + 1, JSON.stringify([tab, tools]));
  });

  await t('sorozat tollal, iPad: a közös belső falra is kerül ajtó, kapcsoló, dugalj; nyolc dugalj nyolc koppintás, a kis lapot nem kell becsukni; a kis lapról egy érintés a törlés', AIR, 'lakas1f', async (h, page) => {
    await magaban(page); await h.put(FOUR()); await h.tab('Lakás'); const s = await stylus(h, page, AIR), { g, c } = s, free = async (x, y) => { const p = await g.at(x, y); assert(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest('.home-plan'), p), 'takarva: ' + x + ', ' + y); return p; }, put = async (x, y) => { await c.tap('toll', await free(x, y)); await h.settle(); };
    await g.tool('ajto'); for (const p of [[4240, 1200], [4160, 5200], [2000, 3440]]) await put(...p); let H = await g.home(); assert.deepStrictEqual(H.rooms.map(r => r.openings.map(o => o.wall)), [[], ['q4'], ['r2', 'r1'], []], 'az ajtó annak a szobának a falára kerül, ahová koppintottak'); await s.close();
    await c.rest(); await villany(h, page); await g.tool('kapcsolo'); await put(4260, 2600); await put(4140, 2100); assert.deepStrictEqual((await fits(h)).map(f => [f.room, f.wall]), [['q', 'q4'], ['p', 'p2']]);
    await c.rest(); await g.tool('dugalj'); for (const p of [[600, 40], [3600, 40], [40, 1500], [5200, 40], [7300, 40], [7860, 4600], [5500, 6860], [3400, 6860]]) await put(...p); assert.strictEqual((await fits(h)).length, 10); assert(await h.sheet()); await tidy(page, 'kis lap');
    await c.rest(); await h.act('ftdel'); assert.strictEqual((await fits(h)).length, 9); assert(!await h.sheet()); await s.undo(); assert.strictEqual((await fits(h)).length, 10);
  });

  await t('toll után ujjal, iPad: rajzoló eszköznél a meglévő elem lapja nyílik, új elem nem kerül le; az eszközsáv a toll felemelése után azonnal koppintható', AIR, 'lakas1f', async (h, page) => {
    await h.put(FOUR()); await h.tab('Lakás'); const s = await stylus(h, page, AIR), { g, c } = s; await villany(h, page); await g.tool('dugalj'); await s.draw([[600, 40]]); await s.close(); await c.rest(); const start = await h.plan(), touch = async (x, y) => { await c.tap('ujj', await g.at(x, y)); await h.settle(); };
    await touch(3000, 40); await s.still(start, 'üres fal'); assert(!await h.sheet()); await touch(600, 40); assert.strictEqual(await h.title(), 'Dugalj – Nappali'); await s.still(start, 'dugalj'); await s.close();
    await g.tool('kapcsolo'); await touch(600, 40); assert.strictEqual(await h.title(), 'Dugalj – Nappali', 'más eszköznél is'); await s.close();
    // félkész csőnél az ujj semmit nem nyit
    await g.tool('cso'); await h.press(page.locator('[data-act="hpon"][data-v="aljzat"]')); await h.settle(); await s.draw([[600, 40]]); await s.draw([[1500, 1500]]); await c.rest(); await touch(600, 40); assert(!await h.sheet(), 'félkész cső');
    // rögtön a toll után
    await s.draw([[2500, 1500]]); const b = await page.locator('[data-tool="lampa"]').boundingBox(); await c.tap('ujj', [b.x + b.width / 2, b.y + b.height / 2]); await h.settle(); assert.strictEqual(await page.locator('.hd-tools [aria-checked="true"]').getAttribute('data-tool'), 'lampa');
  });

  // ---- 3D: kijelölés és szerelvény húzása ----
  const EDIT3 = () => {
    const R = (id, name, x, y, w, d, openings = []) => ({ id, name, height: 2700, level: 0, walls: [w, d, w, d].map((len, i) => ({ id: id + (i + 1), len, turn: 'jobb' })), openings, at: { x, y, rot: 0 } }), F = (id, kind, x) => ({ id, kind, room: 'a', name: '', circuit: null, on: 'fal', wall: 'a1', at: 1000, height: 300, ...(kind === 'dugalj' ? { count: 1 } : {}), ...x });
    return { rooms: [R('a', 'Nappali', 0, 0, 5000, 3500, [{ id: 'o', type: 'ajto', wall: 'a1', left: 3500, width: 900, height: 2100, hinge: 'bal', swing: 'be' }]), R('b', 'Háló', 5120, 0, 3500, 3500), R('c', 'Konyha', 0, 3620, 5000, 3000)],
      fittings: [F('e', 'eloszto', { wall: 'a4', at: 1500, height: 1500 }), F('d', 'dugalj', { at: 2000 }), F('k', 'kapcsolo', { at: 1200, height: 1100 }), F('l', 'lampa', { on: 'mennyezet', wall: undefined, at: undefined, height: undefined, x: 2500, y: 1700 }), F('n', 'dugalj', { room: 'b', wall: 'b1', at: 1500, count: 2 }), F('u', 'dugalj', { at: 2800, height: null })],
      pipes: [{ id: 'p', a: 'e', b: 'd', size: 20, runs: [{ on: 'fal', pts: [['1', 'a4', 1500], ['2', 'a1', 0], ['3', 'a1', 2000]].map(([id, wall, at]) => ({ id, room: 'a', wall, at, height: 2300 })) }] }] };
  };
  // Megnyitva; at: a szerelvény közepe a képernyőn, live: a képen, fit: a mentett tervben, cam: a nézet
  const edit3 = async (h, page, snap = false, home = EDIT3()) => {
    home = JSON.parse(JSON.stringify(home)); await page.evaluate(x => localStorage.setItem('et.snap', JSON.stringify(x)), snap); await h.put(home); await h.tab('Lakás'); await open3(h, page);
    await page.evaluate(() => { window.saves = 0; const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k) { if (/^et\.p\./.test(k)) window.saves++; return set.apply(this, arguments); }; });
    const live = id => page.evaluate(id => { const v = Home3D.view(), f = v.model.fittings.find(x => x.id === id); return f && { x: f.x, y: f.y, z: f.z, moving: v.moving }; }, id);
    const g = { live, at: async id => { const f = await live(id); return (await spot3(page, [[f.x, f.y, f.z]]))[0]; }, go: async (id, mm) => { const f = await live(id), [p, q] = await spot3(page, [[f.x, f.y, f.z], [f.x + mm, f.y, f.z]]); return [q[0] - p[0], q[1] - p[1]]; }, /* az 1. fal mentén ennyi képpont */ spot: async (...p) => (await spot3(page, [p]))[0], fit: async id => (await h.plan()).home.fittings.find(f => f.id === id), cam: async () => { const v = await three(page); return JSON.stringify([v.yaw, v.pit, v.zoom, v.pan]); },
      picked: () => page.evaluate(() => { const r = document.querySelector('.h3-ring'), m = document.querySelector('.h3-over .hd-menu'), on = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; return [!!r && !!r.getAttribute('d'), on(m)]; }), saves: () => page.evaluate(() => window.saves), settle: () => rest(page),
      tip: () => page.evaluate(() => { const e = document.querySelector('.h3-tip'), b = e && e.getBoundingClientRect(); return b && b.width && getComputedStyle(e).visibility !== 'hidden' ? { text: e.innerText, top: b.top, bottom: b.bottom, left: b.left, right: b.right } : null; }) };
    return g;
  };
  const near3 = (p, q, tol, why) => assert(Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol, why + ': ' + p + ' ↔ ' + q), PRO3 = { viewport: { width: 1194, height: 834 }, hasTouch: true, isMobile: true };

  for (const [label, device] of [['fekvő iPad', PRO3], ['telefon', PHONE]]) await t('3D szerkesztés, toll, ' + label + ': koppintva kijelöl, tartás nélkül húz a fogási ponttal, a távolságok a toll fölött; egy mentés, egy visszavonás; üres helyen nem forgat', device, 'lakas1f', async (h, page) => {
    const g = await edit3(h, page), c = await pencil(page), was = await h.plan(), cam = await g.cam(); let p = await g.at('d');
    await c.tap('toll', p); await g.settle(); assert(await h.sheet()); assert((await h.title()).includes('Dugalj')); assert.deepStrictEqual(await g.picked(), [true, true]); assert.deepStrictEqual(await h.plan(), was, 'a koppintás nem módosít');
    const box = await rectOf(page, '.h3-view'), sheet = await rectOf(page, '#sheet'); assert(box.h >= 200, 'a kép a lap mellett is látszik'); p = await g.at('d'); assert(p[1] < box.b && p[0] < box.r && (p[0] < sheet.l || p[1] < sheet.t), 'a lap eltakarja a kijelöltet');
    // 7 képpont még koppintás
    await c.down('toll', p); await c.to('toll', [p[0] + 7, p[1]], 3); assert.strictEqual((await g.live('d')).moving, false); await c.up('toll'); assert.deepStrictEqual(await h.plan(), was);
    p = await g.at('d'); const from = [p[0] + 5, p[1] - 4], saves = await g.saves(), [dx, dy] = await g.go('d', 1100), to = [from[0] + dx, from[1] + dy + 2]; await c.down('toll', from); await c.to('toll', to, 12); const mid = await g.at('d'), tip = await g.tip();
    assert.strictEqual((await g.live('d')).moving, true); assert(Math.hypot(mid[0] - p[0] - dx, mid[1] - p[1] - dy) < 4, 'a fogási pont a toll alatt marad: ' + p + ' → ' + mid); assert(tip && /bal/.test(tip.text) && /jobb/.test(tip.text) && /padlótól 30\scm/.test(tip.text), JSON.stringify(tip)); assert(tip.bottom <= to[1] - 8 && tip.top >= 0 && tip.left >= 0 && tip.right <= device.viewport.width, 'a felirat a toll fölött: ' + JSON.stringify(tip));
    assert.strictEqual(await g.saves(), saves, 'húzás közben nem ment'); assert.deepStrictEqual(await g.picked(), [true, false]); await c.up('toll'); await g.settle(); const f = await g.fit('d'); assert(f.at > 2100 && f.height === 300 && f.wall === 'a1', JSON.stringify(f)); assert.strictEqual(await g.saves(), saves + 1); assert.strictEqual(await g.tip(), null);
    // Tartás nélkül egy nem kijelöltet is
    p = await g.at('k'); await c.down('toll', p); { const [x, y] = await g.go('k', 500); await c.to('toll', [p[0] + x, p[1] + y]); } await c.up('toll'); assert((await g.fit('k')).at > 1230); assert.strictEqual((await g.fit('k')).height, 1100);
    // Üres helyen a toll nem forgat; koppintva a kijelölés szűnik meg
    const empty = [box.l + 12, box.t + (label === 'telefon' ? 70 : 90)]; await g.settle(); assert.strictEqual((await g.cam()).split(',[')[0], cam.split(',[')[0], 'a lap nyílása nem forgat'); await c.down('toll', empty); await c.to('toll', [empty[0] + 60, empty[1] + 30]); await c.up('toll'); await g.settle(); { const [x, y, z, w] = JSON.parse(await g.cam()), o = JSON.parse(cam); assert.deepStrictEqual([x, y, z], o.slice(0, 3)); if (label !== 'telefon') { near(w[0], o[3][0], 100); near(w[1], o[3][1], 100); } } // a lap bezárult, a kép a kiinduló helyén
    await c.tap('toll', empty); await g.settle(); assert.deepStrictEqual(await g.picked(), [false, false]); if (await h.sheet()) await h.act('close');
    await c.rest(); await h.go('plan'); await h.act('undo'); assert.strictEqual((await g.fit('k')).at, 1200); assert.strictEqual((await g.fit('d')).at, f.at); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was);
  });

  for (const [label, device] of [['iPad', IPAD], ['telefon', PHONE]]) await t('3D szerkesztés, ujj, ' + label + ': koppintva kijelöl, csak a kijelölt húzható, máshol forgat; a csípés után maradó ujj nem fog meg semmit', device, 'lakas1f', async (h, page) => {
    const g = await edit3(h, page), c = await pencil(page), was = await h.plan(), cam = await g.cam(); let p = await g.at('k');
    await c.down('ujj', p); await c.to('ujj', [p[0] + 40, p[1]]); await c.up('ujj'); assert.deepStrictEqual(await h.plan(), was); assert.notStrictEqual(await g.cam(), cam, 'a nem kijelöltön az ujj forgat'); p = await g.at('k'); await c.down('ujj', p); await c.to('ujj', [p[0] - 40, p[1]]); await c.up('ujj');
    await c.tap('ujj', await g.at('k')); await g.settle(); assert(await h.sheet()); assert((await h.title()).includes('kapcsoló'), await h.title()); assert.deepStrictEqual(await g.picked(), [true, true]);
    if (label === 'telefon') { await h.act('close'); await g.settle(); assert.deepStrictEqual(await g.picked(), [true, true], 'a lap bezárása után is kijelölt'); assert((await page.locator('.h3-over .hd-menu').innerText()).includes('Adatok')); }
    const c2 = await g.cam(); p = await g.at('k'); const [x, y] = await g.go('k', 700); await c.down('ujj', p); await c.to('ujj', [p[0] + x, p[1] + y]); assert.strictEqual((await g.live('k')).moving, true); await c.up('ujj'); assert.strictEqual(await g.cam(), c2, 'húzás közben a kép áll'); const f = await g.fit('k'); assert(f.at > 1230 && f.height === 1100, JSON.stringify(f));
    // Csípés a kijelölt fölött, majd az egyik ujj fent
    const now = await h.plan(); p = await g.at('k'); await c.down('egy', p); await c.down('ketto', [p[0] + 60, p[1]]); await c.to('ketto', [p[0] + 90, p[1]]); await c.up('ketto', false); await c.to('egy', [p[0] - 30, p[1] + 20]); assert.strictEqual((await g.live('k')).moving, false); await c.up('egy', false); assert.deepStrictEqual(await h.plan(), now); assert.notStrictEqual(await g.cam(), c2);
  });

  // Szilveszter, 2026-12-27: a cső 3D-ben is húzható és rajzolható, mindig 90 fokban
  for (const [label, device] of [['fekvő iPad', PRO3], ['telefon', PHONE]]) await t('3D cső, ' + label + ': koppintva adatlap, tollal és kijelölve ujjal húzható, 90 fokos marad; rajzolás szerelvénytől szerelvényig; minden egy visszavonás', device, 'lakas1f', async (h, page) => {
    const g = await edit3(h, page), c = await pencil(page), was = await h.plan(), pipe = async i => (await h.plan()).home.pipes[i], at = (x, y, z) => spot3(page, [[x, y, z]]).then(l => l[0]);
    const mid = id => page.evaluate(id => { const v = Home3D.view(), k = ET.tubeScale(v.camera); let best = null; v.model.pipes.forEach((s, i) => { if (s.pipe !== id) return; const L = v.model.lanes[i], l = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y); if (best && l < best.l) return; best = { l, p: ['x', 'y', 'z'].map((a, j) => (s.from[a] + s.to[a]) / 2 + (L ? L.p[j] + L.v[j] * k : 0)) }; }); return best.p; }, id);
    const square = q => page.evaluate(([home, id]) => ET.pipeShape(home, home.pipes.find(x => x.id === id)).legs.every(l => [l.from.x !== l.to.x, l.from.y !== l.to.y, l.from.z !== l.to.z].filter(Boolean).length <= 1), q);
    // Koppintás: a cső adatlapja; a kép nem forog, a terv nem változik
    let m = await mid('p'), p = await at(...m); await c.tap('toll', p); await g.settle(); assert(await h.sheet(), 'a koppintott cső adatlapja'); assert.deepStrictEqual(await g.picked(), [true, true]); assert.deepStrictEqual(await h.plan(), was);
    if (label === 'telefon') { await c.rest(); await h.act('close'); await page.locator('.chip[data-room="a"]').tap(); await g.settle(); await g.settle(); } // a lap mellett kicsi a kép
    // Toll: lejjebb a falon
    const drag = async (who, dz) => { m = await mid('p'); p = await at(...m); const q = await at(m[0], m[1], m[2] + dz), saves = await g.saves(); await c.down(who, p); await c.to(who, [p[0] + q[0] - p[0], p[1] + q[1] - p[1]], 10); const tip = await g.tip(); assert(tip && /padlótól/.test(tip.text) && /cső/.test(tip.text), JSON.stringify(tip)); assert.strictEqual(await g.saves(), saves, 'húzás közben nem ment'); await c.up(who); await g.settle(); assert.strictEqual(await g.saves(), saves + 1, 'egy húzás egy mentés'); };
    await drag('toll', -500); const one = (await h.plan()).home; assert(one.pipes[0].runs[0].pts.some(t => Math.abs(t.height - 1800) <= 60), JSON.stringify(one.pipes[0].runs)); assert(await square([one, 'p']), 'a cső 90 fokos marad');
    // Ujj: a kijelölt cső feljebb
    await c.rest(); await drag('ujj', 300); const two = (await h.plan()).home; assert(two.pipes[0].runs[0].pts.some(t => Math.abs(t.height - 2100) <= 60), JSON.stringify(two.pipes[0].runs)); assert(await square([two, 'p']));
    // Új cső: a dugaljtól a kapcsolóig, közben egy pont a falon
    if (await h.sheet()) await h.act('close'); await page.locator('[data-h3="pipe"]').tap(); await g.settle(); const say = () => page.locator('.h3-draw:visible p').innerText();
    assert(/szerelvénytől a másikig/.test(await say()), await say()); await c.tap('ujj', await g.at('d')); await g.settle(); assert(/^Innen: /.test(await say()), await say()); await c.tap('ujj', await at(700, 0, 600)); await g.settle(); assert(/Eddig/.test(await say()), await say());
    await c.tap('ujj', await g.at('k')); await g.settle(); assert(/Másfelé menjen/.test(await say()), await say()); const n = await pipe(1); assert.deepStrictEqual([n.a, n.b], ['d', 'k']); assert(n.runs[0].pts.some(t => Math.abs(t.height - 600) <= 50), JSON.stringify(n.runs)); assert(await square([(await h.plan()).home, n.id]), 'a rajzolt cső 90 fokos');
    await page.locator('.h3-draw:visible [data-h3d="end"]').tap(); await g.settle(); assert(!await page.locator('.h3-draw:visible').count());
    await h.go('plan'); await h.act('undo'); assert.deepStrictEqual((await h.plan()).home, two); await h.act('undo'); assert.deepStrictEqual((await h.plan()).home, one); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was);
  });

  // Szilveszter, 2026-12-28: a nagyítás, kicsinyítés, megfordítás, nézetváltás „katasztrófa”
  for (const [label, device] of [['fekvő iPad', PRO3], ['telefon', PHONE]]) await t('3D kamera, ' + label + ': két ujj közt a hely ott marad csípve, húzva, csavarva; csípés után a lent maradt ujj nem forgat; forgatáskor a ház nem úszik el; nézetváltáskor rövid mozgás', { ...device, reducedMotion: 'no-preference' }, 'lakas1f', async (h, page) => {
    await h.put(HOUSE3()); await h.tab('Lakás'); await open3(h, page); const cdp = await page.context().newCDPSession(page), touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id], i) => ({ x, y, id: id ?? i })) }), P = [2500, 6000, 0], [m] = await spot3(page, [P]), at = async () => (await spot3(page, [P]))[0], off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const two = (d, a, x = 0, y = 0) => [[m[0] + x - d * Math.cos(a), m[1] + y - d * Math.sin(a)], [m[0] + x + d * Math.cos(a), m[1] + y + d * Math.sin(a)]], a = await three(page);
    await touch('touchStart', two(40, 0)); for (let i = 1; i <= 8; i++) await touch('touchMove', two(40 + i * 7, 0)); await rest(page); let c = await three(page); assert(c.zoom > 2.2, c.zoom); assert.strictEqual(c.yaw, a.yaw, 'sima csípés nem forgat'); assert(off(await at(), m) < 3, 'csípés: ' + await at() + ' / ' + m);
    for (let i = 1; i <= 8; i++) await touch('touchMove', two(96, i * .1)); await rest(page); c = await three(page); assert(c.yaw > a.yaw + .5 && c.yaw < a.yaw + .81, 'csavarva forog: ' + c.yaw); assert(off(await at(), m) < 3, 'csavarás: ' + await at() + ' / ' + m);
    for (let i = 1; i <= 8; i++) await touch('touchMove', two(96, .8, -i * 4, i * 3)); await rest(page); assert(off(await at(), [m[0] - 32, m[1] + 24]) < 3, 'tolás'); const b = await three(page);
    await touch('touchEnd', []); const e = await pencil(page), [k1, k2] = two(96, .8, -32, 24); await e.down('egy', k1); await e.down('ketto', k2); await e.up('egy', false); await e.to('ketto', [k2[0] - 60, k2[1] - 20], 5); await rest(page); c = await three(page); assert.deepStrictEqual([c.yaw, c.pit, c.zoom, c.pan], [b.yaw, b.pit, b.zoom, b.pan], 'a lent maradt ujj nem forgat'); await e.up('ketto', false);
    // kicsinyítés az egésznél kisebbre, ugrás nélkül
    await touch('touchStart', two(100, 0)); let was = await at(), far = 0; for (let i = 1; i <= 12; i++) { await touch('touchMove', two(100 - i * 6, 0)); await rest(page); const q = await at(); far = Math.max(far, off(q, was)); was = q; } await touch('touchEnd', []); assert(far < 40, 'ugrik: ' + far); c = await three(page); assert(c.zoom < 1, c.zoom);
    // Alapnézet: rövid mozgással, a végén pontosan ott; forgatva a kép közepe és a távolság állandó
    const shots = await page.evaluate(() => new Promise(r => { const l = []; document.querySelector('[data-h3="home"]').click(); const f = () => { const v = Home3D.view(); l.push(v.zoom); l.length < 60 && performance.now() - t < 900 ? requestAnimationFrame(f) : r(l); }, t = performance.now(); requestAnimationFrame(f); })); assert(new Set(shots).size > 2, 'mozgás közben: ' + shots); c = await three(page); assert.deepStrictEqual([c.yaw, c.pit, c.zoom, c.pan], [a.yaw, a.pit, 1, [0, 0]]);
    const cam = () => page.evaluate(() => { const v = Home3D.view().camera; return [v.d, ...v.T]; }), d = await cam(), y = m[1]; await touch('touchStart', [[60, y]]); for (let i = 1; i <= 8; i++) await touch('touchMove', [[60 + i * 25, y]]); await touch('touchEnd', []); await rest(page); assert.notStrictEqual((await three(page)).yaw, a.yaw); assert.deepStrictEqual(await cam(), d, 'forgatva se közelebb, se arrébb');
    const n = (await three(page)).draws; await page.waitForTimeout(300); assert.strictEqual((await three(page)).draws, n, 'a mozgás végén megáll');
  });

  // Szilveszter videója, 2026-12-28: a falak hiányoztak, az elem a levegőbe vagy ajtóra került; amerre néz, az a fal legyen teljes
  for (const [label, device] of [['fekvő iPad', PRO3], ['telefon', PHONE], ['fektetett telefon', { ...PHONE, viewport: { width: 844, height: 390 } }]]) await t('3D szemből, ' + label + ': egy koppintással szembefordul a fallal, az teljes egészében a képen van; újra koppintva a szoba következő fala; szobánál is; a doboz arra a falra kerül', device, 'lakas1f', async (h, page) => {
    await h.put(HOUSE3()); await h.tab('Lakás'); const was = await h.plan(); await open3(h, page); await look3(page, -500, 2500); const b = page.locator('[data-h3="front"]'), foot = await page.locator('.h3-dlg .v3-foot .btn').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(); return [r.width, r.height, e.scrollWidth - e.clientWidth]; })); foot.forEach(x => assert(x[0] >= 44 && x[1] >= 44 && x[2] <= 0, 'gomb: ' + x)); assert.strictEqual(await b.innerText(), 'Szemből');
    const seen = () => page.evaluate(() => { // melyik fal van a kép közepén, és a négy sarka a képen van-e
      const v = Home3D.view(), c = v.camera, f = ET.home3dFace(v.model, c, c.w / 2, c.h / 2), s = v.model.shapes.flatMap(r => r.sides).find(s => s.id === f.wall); if (!s) return {}; const x = s.axis === 'x', P = [s.lo, s.hi].flatMap(u => [0, s.item.height].map(z => v.spot(...(x ? [u, s.at, z] : [s.at, u, z])))); return { room: f.room, wall: f.wall, face: f.face, inside: P.every(p => p && p[0] >= -1 && p[0] <= c.w + 1 && p[1] >= -1 && p[1] <= c.h + 1), look: Math.abs((x ? c.dir.y : c.dir.x) - s.out) }; });
    const got = []; for (let i = 0; i < 5; i++) { await b.tap(); await rest(page); assert.strictEqual(await b.innerText(), 'Másik fal'); const q = await seen(); if (q.wall) { assert(q.room === 'n' && q.inside && q.look < .001, JSON.stringify(q)); got.push(q.wall); } }
    assert.strictEqual(await page.locator('.h3-rooms [aria-pressed="true"]').innerText(), 'Nappali', 'csak ez a szoba látszik');
    assert(new Set(got).size >= 3, 'körbejár: ' + got); await page.locator('.h3-rooms .chip').filter({ hasText: 'Háló' }).tap(); await rest(page); assert.strictEqual(await b.innerText(), 'Szemből'); await b.tap(); await rest(page); for (let i = 0; i < 4 && !(await seen()).wall; i++) { await b.tap(); await rest(page); } const q = await seen(); assert.strictEqual(q.room, 'h'); assert.deepStrictEqual(await h.plan(), was, 'a terv nem változik');
    await page.locator('[data-h3="add"]').tap(); await rest(page); await page.locator('[data-gear="doboz"]:visible').tap(); await rest(page); const v = await rectOf(page, '.h3-view canvas'); await page.touchscreen.tap(v.l + (v.r - v.l) / 2, v.t + (v.b - v.t) / 2); await rest(page); const l = (await h.plan()).home.fittings; assert.deepStrictEqual([l.length, l[0].kind, l[0].room, l[0].wall], [1, 'doboz', 'h', q.wall]);
  });

  // Szilveszter, 2026-12-28: a cső útja a vonal szerint; összekötés után is átvezethető, a szakaszai húzhatók
  for (const [label, device] of [['fekvő iPad', PRO3], ['telefon', PHONE]]) await t('3D félkész cső, ' + label + ': firkálva sem hurkolódik, a rákoppintás nem ad hozzá, visszahúzva rövidül, Törlés és Elvetés gombbal eldobható, a terv nem változik', device, 'lakas1f', async (h, page) => {
    const g = await edit3(h, page, true), c = await pencil(page), was = await h.plan(), say = () => page.locator('.h3-draw:visible p').innerText(), btn = k => page.locator('.h3-draw:visible [data-h3d="' + k + '"]'), len = async () => { const x = /Eddig ([\d,]+) m/.exec(await say()); return x ? parseFloat(x[1].replace(',', '.')) : 0; }, path = () => page.locator('.h3-plan').getAttribute('d'), legs = async () => ((await path()) || '').split('M').length - 1;
    await page.locator('.chip[data-room="a"]').tap(); await g.settle(); await page.locator('[data-h3="pipe"]').tap(); await g.settle(); assert(await btn('end').isVisible()); assert(!await btn('drop').isVisible());
    const D = await page.evaluate(() => { const f = Home3D.view().model.fittings.find(x => x.id === 'd'); return [f.x, f.y, f.z]; }), wall = (y, z) => [0, y, z];
    const stroke = async pts => { const l = []; for (const p of pts) l.push(await g.spot(...p)); await c.down('toll', l[0]); for (const q of l.slice(1)) await c.to('toll', q, 6); await c.up('toll'); await g.settle(); };
    // firkáló vonal a hátsó falon, hurkokkal
    const scrib = [D, [60, 0, 1200]]; for (let i = 0; i < 14; i++) scrib.push(wall(500 + i * 170 + (i % 2 ? 500 : 0), 700 + (i * 7 % 5) * 280)); scrib.push(wall(3000, 700)); await stroke(scrib);
    assert(/^Félkész cső/.test(await say()), await say()); assert(/addig nem kerül a tervbe/.test(await say())); assert(await legs() <= 6, await legs() + ' szakasz a firkából: ' + await path()); assert(!await btn('end').isVisible(), 'félkész csőnél nincs Kész'); assert(await btn('drop').isVisible()); assert.deepStrictEqual(await h.plan(), was);
    const box = await btn('drop').boundingBox(), vp = page.viewportSize(); assert(box.height >= 44 && box.x >= 0 && box.x + box.width <= vp.width, JSON.stringify(box));
    // a félkész csőre koppintva nem lesz hosszabb
    const end = async () => page.evaluate(() => { const l = document.querySelector('.h3-plan').getAttribute('d').split('M').filter(Boolean).map(s => s.match(/-?[\d.]+/g).map(Number)), q = l[l.length - 1], b = document.querySelector('.h3-view canvas').getBoundingClientRect(); return [b.left + (q[0] + q[2]) / 2, b.top + (q[1] + q[3]) / 2]; }); // az utolsó szakasz közepe
    const full = await len(), d0 = await path(), E = await end(); for (let i = 0; i < 4; i++) { await c.tap('toll', [E[0] + i, E[1] - i]); await g.settle(); } assert.strictEqual(await path(), d0, 'koppintás a félkész csövön'); assert(/rövidül/.test(await say()), await say());
    // toll után az ujj koppintása sem rajzol
    await c.rest(); await c.tap('ujj', await g.spot(3500, 2500, 0)); await g.settle(); assert.strictEqual(await path(), d0, 'ujj a toll után'); await c.rest(); await page.screenshot({ path: '/tmp/felkesz-' + (device === PHONE ? 'telefon' : 'ipad') + '.png' });
    // a vonalán visszafelé húzva rövidül
    const back = await page.evaluate(() => { const l = document.querySelector('.h3-plan').getAttribute('d').split('M').filter(Boolean).map(s => s.match(/-?[\d.]+/g).map(Number)), q = l[l.length - 1], b = document.querySelector('.h3-view canvas').getBoundingClientRect(); return [[b.left + q[2], b.top + q[3]], [b.left + (q[0] + q[2]) / 2, b.top + (q[1] + q[3]) / 2]]; });
    await c.down('toll', back[0]); await c.to('toll', back[1], 8); await c.up('toll'); await g.settle(); const cut = await len(); assert(cut < full && cut > 0, full + ' → ' + cut); assert(await legs() <= 6);
    await btn('back').tap(); await g.settle(); assert.strictEqual(await path(), d0, 'a Vissza az utolsó lépést veszi vissza');
    // eldobás: a sávból, aztán a cső végén lévő kis menüből
    await btn('drop').tap(); await g.settle(); assert.strictEqual(await path(), ''); assert(await btn('end').isVisible()); assert(/^Egy szerelvénytől/.test(await say()), await say());
    await c.rest(); await stroke(scrib.slice(0, 5)); assert(/^Félkész/.test(await say()), await say()); assert(!await page.locator('.h3-over .hd-menu').isVisible(), 'a menü nem takar, amíg nem koppint rá'); await c.rest(); await c.tap('ujj', await end()); await g.settle(); await page.locator('.h3-over .hd-menu [data-h3d="drop"]').tap(); await g.settle(); assert.strictEqual(await path(), ''); await btn('end').tap(); await g.settle(); assert.deepStrictEqual(await h.plan(), was, 'a terv nem változott');
  });
  for (const [label, device] of [['fekvő iPad', PRO3], ['telefon', PHONE]]) await t('3D cső útja, ' + label + ': tollal végighúzva arra megy; a kész cső kijelölve marad, új vonallal átvezethető, a köröknél húzható; ujjal is rajzolható; minden egy visszavonás', device, 'lakas1f', async (h, page) => {
    const g = await edit3(h, page, true), c = await pencil(page), was = await h.plan(), pipes = async () => (await h.plan()).home.pipes, say = () => page.locator('.h3-draw:visible p').innerText(), n = was.home.pipes.length;
    const place = id => page.evaluate(id => { const f = Home3D.view().model.fittings.find(x => x.id === id); return [f.x, f.y, f.z]; }, id), walls = p => [...new Set(p.runs.filter(r => r.on === 'fal').flatMap(r => r.pts.map(q => q.wall)))];
    const stroke = async (who, pts) => { const l = []; for (const p of pts) l.push(await g.spot(...p)); await c.down(who, l[0]); for (const q of l.slice(1)) await c.to(who, q, 8); }, square = q => page.evaluate(([home, id]) => ET.pipeShape(home, home.pipes.find(x => x.id === id)).legs.every(l => [l.from.x !== l.to.x, l.from.y !== l.to.y, l.from.z !== l.to.z].filter(Boolean).length <= 1), q);
    await page.locator('.chip[data-room="a"]').tap(); await g.settle(); await page.locator('[data-h3="pipe"]').tap(); await g.settle(); const D = await place('d'), K = await place('k');
    // a dugaljtól a kapcsolóig a szobán körbe, a falak lábánál
    const round = [D, [60, 0, 0], [0, 60, 0], [0, 3440, 0], [60, 3500, 0], [4940, 3500, 0], [5000, 3440, 0], [5000, 60, 0], [4940, 0, 0], K];
    await stroke('toll', round); assert(await page.locator('.h3-trail').getAttribute('d'), 'a vonal látszik'); assert.deepStrictEqual(await h.plan(), was); /*kép1*/ await c.up('toll'); await g.settle(); let l = await pipes(); assert.strictEqual(l.length, n + 1); const id = l[n].id; assert.deepStrictEqual([l[n].a, l[n].b], ['d', 'k']); assert(['a2', 'a3', 'a4'].every(w => walls(l[n]).includes(w)), JSON.stringify(l[n].runs)); assert(await square([(await h.plan()).home, id])); const one = await h.plan(); /*kép2*/
    assert(/Másfelé menjen/.test(await say()), await say()); assert((await page.locator('.h3-knobs').getAttribute('d')).length > 10, 'látszanak a fogási helyek');
    // ugyanaz a két szerelvény, másik vonal: ugyanaz a cső megy máshová
    await stroke('toll', [D, [D[0] + 60, 0, 0], [K[0] - 60, 0, 0], K]); await c.up('toll'); await g.settle(); l = await pipes(); assert.strictEqual(l.length, n + 1); assert.strictEqual(l[n].id, id); assert.deepStrictEqual(walls(l[n]), ['a1'], JSON.stringify(l[n].runs)); const two = await h.plan();
    // rajzolás közben is törölhető
    await page.locator('.h3-over .hd-menu [data-h3d="del"]').tap(); await g.settle(); assert.strictEqual((await pipes()).length, n); await c.rest(); await page.locator('[data-act="undo"]').first().tap(); await g.settle(); assert.deepStrictEqual(await h.plan(), two); await c.rest(); await c.tap('ujj', await page.evaluate(id => { const v = Home3D.view(), i = v.model.pipes.findIndex(s => s.pipe === id && Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y) > 500), s = v.model.pipes[i], L = v.model.lanes[i], k = ET.tubeScale(v.camera), b = document.querySelector('.h3-view canvas').getBoundingClientRect(), q = v.spot(...['x', 'y', 'z'].map((a, j) => (s.from[a] + s.to[a]) / 2 + (L ? L.p[j] + L.v[j] * k : 0))); return [b.left + q[0], b.top + q[1]]; }, id)); await g.settle(); assert(await page.locator('.h3-over .hd-menu [data-h3d="del"]').isVisible(), 'a megkoppintott cső kijelölve');
    // a kész cső szakasza ujjal is rögtön húzható
    await c.rest(); const mid = await page.evaluate(id => { const v = Home3D.view(), k = ET.tubeScale(v.camera); let b = null; v.model.pipes.forEach((s, i) => { if (s.pipe !== id) return; const L = v.model.lanes[i], l = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y); if (!b || l > b.l) b = { l, p: ['x', 'y', 'z'].map((a, j) => (s.from[a] + s.to[a]) / 2 + (L ? L.p[j] + L.v[j] * k : 0)) }; }); return b.p; }, id);
    await c.down('ujj', await g.spot(...mid)); await c.to('ujj', await g.spot(mid[0], mid[1], mid[2] - 700), 8); assert(/padlótól/.test((await g.tip() || {}).text), JSON.stringify([await g.tip(), mid])); await c.up('ujj'); await g.settle(); l = await pipes(); assert(l[n].runs[0].pts.every(q => q.height < 2000), JSON.stringify(l[n].runs)); const three = await h.plan();
    // másik szerelvénytől ujjal húzva új cső indul; félúton megállva folytatható
    await page.locator('.h3-draw:visible [data-h3d="end"]').tap(); await g.settle(); assert.deepStrictEqual((await g.picked())[0], true, 'a cső kijelölve marad'); if (await h.sheet()) await h.act('close'); await g.settle(); await h.go('plan'); await h.act('undo'); assert.deepStrictEqual(await h.plan(), two); await h.act('undo'); assert.deepStrictEqual(await h.plan(), one); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was); assert(three);
  });

  for (const [label, device] of [['fekvő iPad', PRO3], ['telefon', PHONE]]) await t('3D cső felülete, ' + label + ': a falból a padlóra húzva az aljzatba kerül; a kis menüből födémbe és falba; egy lépés egy visszavonás', device, 'lakas1f', async (h, page) => {
    const g = await edit3(h, page), c = await pencil(page), was = await h.plan(), ons = async () => (await h.plan()).home.pipes[0].runs.map(r => r.on); await page.locator('.chip[data-room="a"]').tap(); await g.settle();
    const p = await page.evaluate(() => { const v = Home3D.view(), k = ET.tubeScale(v.camera), i = v.model.pipes.findIndex(s => s.from.y === s.to.y && s.from.x !== s.to.x), s = v.model.pipes[i], L = v.model.lanes[i]; return ['x', 'y', 'z'].map((a, j) => (s.from[a] + s.to[a]) / 2 + (L ? L.p[j] + L.v[j] * k : 0)); });
    await c.down('toll', await g.spot(...p)); await c.to('toll', await g.spot(2000, 1500, 0), 12); assert(/aljzatba/.test((await g.tip()).text), JSON.stringify(await g.tip())); assert.deepStrictEqual(await h.plan(), was); await c.up('toll'); await g.settle(); assert.deepStrictEqual(await ons(), ['aljzat']); const low = await h.plan();
    await c.rest(); const q = await page.evaluate(() => { const v = Home3D.view(), l = v.model.pipes.filter(s => s.on === 'aljzat').sort((a, b) => Math.hypot(b.to.x - b.from.x, b.to.y - b.from.y) - Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y))[0]; return [(l.from.x + l.to.x) / 2, (l.from.y + l.to.y) / 2, l.from.z]; }); await c.tap('ujj', await g.spot(...q)); await g.settle(); if (label === 'telefon') { await h.act('close'); await g.settle(); }
    const menu = on => page.locator('.h3-over .hd-menu [data-do="hponto"][data-on="' + on + '"]'); await menu('fodem').tap(); await g.settle(); assert.deepStrictEqual(await ons(), ['fodem']); await menu('fal').tap(); await g.settle(); assert.deepStrictEqual(await ons(), ['fal']);
    if (await h.sheet()) await h.act('close'); await h.go('plan'); await h.act('undo'); await h.act('undo'); assert.deepStrictEqual(await h.plan(), low); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was);
  });

  // Szilveszter, 2026-12-27: új elem 3D-ben is letehető
  for (const [label, device] of [['fekvő iPad', PRO3], ['telefon', PHONE]]) await t('3D új elem, ' + label + ': koppintva letehető, tollal előbb látszik; a letett ujjal húzható; ajtó két széllel; egy elem egy visszavonás', device, 'lakas1f', async (h, page) => {
    await magaban(page); const g = await edit3(h, page, true), c = await pencil(page), was = await h.plan(), fits = async () => (await h.plan()).home.fittings, at = (...p) => g.spot(...p), text = () => page.locator('.h3-new:not(.h3-shell, .h3-line) p').innerText(), tool = async id => { await page.locator('.h3-new:not(.h3-shell, .h3-line) [data-gear="' + id + '"]').tap(); await g.settle(); }, n = was.home.fittings.length;
    await page.locator('.chip[data-room="a"]').tap(); await g.settle(); await page.locator('[data-h3="add"]').tap(); await g.settle(); assert(await page.locator('.h3-new:not(.h3-shell, .h3-line)').isVisible()); assert(!await page.locator('[data-h3="pipe"]').isVisible());
    const low = await page.evaluate(() => [...document.querySelectorAll('.h3-new:not(.h3-shell, .h3-line) button')].map(e => e.getBoundingClientRect()).filter(b => b.height < 44 || b.width < 44).length); assert.strictEqual(low, 0, 'kicsi gomb');
    // ujjal koppintva; a sorolás választható
    await page.locator('.h3-new:not(.h3-shell, .h3-line) [data-sort="dugalj"][data-n="2"]').tap(); await g.settle(); await c.tap('ujj', await at(500, 0, 1810)); await g.settle(); let l = await fits(), f = l[n]; assert.deepStrictEqual([l.length, f.kind, f.count, f.wall, f.at, f.height], [n + 1, 'dugalj', 2, 'a1', 500, 1800]); assert(!await h.sheet(), 'nem nyílik lap');
    // a letett ujjal rögtön húzható
    let p = await g.at(f.id), q = await at(1500, 0, 1800); await c.down('ujj', p); await c.to('ujj', q, 8); await c.up('ujj'); await g.settle(); l = await fits(); assert.strictEqual(l.length, n + 1); assert(l[n].at > 1300, JSON.stringify(l[n]));
    // Szilveszter, 2026-12-28: a letett elem koppintás után a kis menüből is törölhető, a mód megmarad
    const kill = page.locator('.h3-over .hd-menu [data-h3d="del"]'), full = await h.plan(); assert(await kill.isVisible()); await c.tap('ujj', await g.at('k')); await g.settle(); await kill.tap(); await g.settle(); l = await fits(); assert(!l.some(x => x.id === 'k'), 'a régi is törölhető'); assert(l.some(x => x.id === f.id)); assert(await page.locator('.h3-new:not(.h3-shell, .h3-line)').isVisible()); await page.locator('[data-act="undo"]').first().tap(); await g.settle(); assert.deepStrictEqual(await h.plan(), full);
    // toll: lenyomva látszik, a terv még a régi, felemelve kerül le; megszakítva nem marad utána semmi
    await tool('lampa'); const mid = await h.plan(); await c.down('toll', await at(1000, 2500, 0)); await g.settle(); assert.strictEqual((await g.live('uj-elem')).moving, true); assert.deepStrictEqual(await h.plan(), mid); assert(/faltól/.test((await g.tip()).text)); await c.cancel('toll'); await g.settle(); assert.deepStrictEqual(await h.plan(), mid); assert(!await g.live('uj-elem'));
    await c.down('toll', await at(1000, 2500, 0)); await c.to('toll', await at(1500, 2500, 0), 5); await c.up('toll'); await g.settle(); l = await fits(); assert.deepStrictEqual([l.length, l[n + 1].kind, l[n + 1].on, l[n + 1].x, l[n + 1].y], [n + 2, 'lampa', 'mennyezet', 1500, 2500]); assert(!await g.live('uj-elem'));
    // rossz hely: szól, nem tesz le semmit
    await tool('kapcsolo'); await c.tap('toll', await at(2500, 1800, 0)); await g.settle(); assert(/falra/.test(await text()), await text() + JSON.stringify((await fits()).slice(n))); assert.strictEqual((await fits()).length, n + 2);
    // ablak: nincs még mérete, a két széle kell
    await tool('ablak'); assert(/egyik szélére/.test(await text()), await text()); await c.rest(); await c.tap('ujj', await at(5000, 1000, 1500)); await g.settle(); assert(/másik/.test(await text())); await c.tap('ujj', await at(5000, 2200, 1500)); await g.settle();
    const o = (await h.plan()).home.rooms[0].openings; assert.deepStrictEqual([o.length, o[1].type, o[1].wall, o[1].left, o[1].width, o[1].height], [2, 'ablak', 'a2', 1000, 1200, null]); assert(await h.sheet(), 'a mérete a lapján írható'); assert(!await page.locator('.h3-new:not(.h3-shell, .h3-line)').isVisible());
    await h.act('close'); await c.rest(); await h.go('plan'); for (let i = 0; i < 4; i++) await h.act('undo'); assert.deepStrictEqual(await h.plan(), was);
  });

  // Szilveszter, 2026-12-27: a fal, a szoba és a belmagasság 3D-ben is húzható
  for (const [label, device] of [['fekvő iPad', PRO3], ['telefon', PHONE]]) await t('3D falak, ' + label + ': tollal rögtön, ujjal kijelölve húzható a fal; a felső pontján a belmagasság; a padlónál fogva a szoba; egy húzás egy visszavonás', device, 'lakas1f', async (h, page) => {
    const g = await edit3(h, page, true), c = await pencil(page), was = await h.plan(), at = (...p) => g.spot(...p), room = async id => (await h.plan()).home.rooms.find(r => r.id === id), text = () => page.locator('.h3-shell p').innerText();
    await look3(page, 0, -1500); await page.locator('[data-h3="walls"]').tap(); await g.settle(); assert(await page.locator('.h3-shell').isVisible()); assert(!await page.locator('[data-h3="add"]').isVisible()); assert(/Koppints/.test(await text()));
    // a mód nélkül kijelöletlen falon az ujj forgat
    let cam = await g.cam(), p = await at(2000, 0, 1900); await c.down('ujj', p); await c.to('ujj', [p[0] + 40, p[1] + 10], 5); await c.up('ujj'); await g.settle(); assert.notStrictEqual(await g.cam(), cam); assert.deepStrictEqual(await h.plan(), was);
    // toll: a fal rögtön jön, közben a terv a régi; megszakítva visszaáll
    p = await at(1000, 0, 1900); const q = await at(1000, -500, 1900); await c.down('toll', p); await c.to('toll', q, 8); const tip = await g.tip(); assert(tip && /m²/.test(tip.text) && /szélesség/.test(tip.text), JSON.stringify(tip)); assert.deepStrictEqual(await h.plan(), was); await c.cancel('toll'); await g.settle(); assert.deepStrictEqual(await h.plan(), was);
    await c.down('toll', p); await c.to('toll', q, 8); const saves = await g.saves(); await c.up('toll'); await g.settle(); assert.strictEqual(await g.saves(), saves + 1); let a = await room('a'); const w0 = was.home.rooms.find(r => r.id === 'a'); assert.strictEqual(a.walls[1].len, w0.walls[1].len + 500, JSON.stringify(a)); assert(/1\. fal/.test(await text()), await text()); const one = await h.plan();
    // ujj: a kijelölt fal felső pontja a belmagasság
    await c.rest(); cam = await g.cam(); const top = await page.evaluate(() => { const v = Home3D.view(), s = v.model.shapes.find(r => r.room.id === 'a').sides.find(s => s.id === 'a1'); return [(s.lo + s.hi) / 2, s.at, s.item.height]; }); await c.down('ujj', await at(...top)); await c.to('ujj', await at(top[0], top[1], top[2] - 700), 8); assert(/belmagasság/.test((await g.tip()).text), JSON.stringify(await g.tip())); await c.up('ujj'); await g.settle(); a = await room('a'); assert.strictEqual(a.height, w0.height - 700); assert.strictEqual(await g.cam(), cam, 'a kép közben nem fordul el'); const two = await h.plan();
    // a padlóra koppintva a szoba van kijelölve; a lapja a gombbal nyílik
    await c.tap('ujj', await at(2500, 900, 0)); await g.settle(); assert(/padlójánál/.test(await text()), await text()); await page.locator('.h3-shell [data-h3d="size"]').tap(); await g.settle(); assert(await h.sheet()); await h.act('close'); await g.settle();
    p = await at(2500, 900, 0); await c.down('ujj', p); await c.to('ujj', await at(2500, -100, 0), 8); assert(/előre-hátra/.test((await g.tip()).text), JSON.stringify(await g.tip())); await c.up('ujj'); await g.settle(); a = await room('a'); const a2 = two.home.rooms.find(r => r.id === 'a'); assert.strictEqual(a.at.y, a2.at.y - 1000, JSON.stringify(a.at)); assert.deepStrictEqual(a.walls, a2.walls);
    await page.locator('.h3-shell [data-h3d="end"]').tap(); await g.settle(); assert(!await page.locator('.h3-shell').isVisible()); assert(await page.locator('[data-h3="walls"]').isVisible());
    await h.go('plan'); await h.act('undo'); assert.deepStrictEqual(await h.plan(), two); await h.act('undo'); assert.deepStrictEqual(await h.plan(), one); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was);
  });

  // Szilveszter, 2026-12-24: a kapcsoló és az alatta lévő dugalj lerakás után is egyben mozog
  for (const [label, device] of [['fekvő iPad', PRO3], ['telefon', PHONE]]) await t('3D szerkesztés, ' + label + ': a kapcsoló és az alatta lévő dugalj egyben húzható, közben is; egy visszavonás; kikapcsolva külön', device, 'lakas1f', async (h, page) => {
    const x = EDIT3(), d = x.fittings.find(f => f.id === 'd'); x.fittings.push({ id: 'kd', kind: 'kapcsolo', room: d.room, name: '', circuit: null, on: 'fal', wall: d.wall, at: d.at, height: 1100 }); await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('et.settings')) || {}; s.rules = { ...s.rules, underSwitch: 'igen' }; localStorage.setItem('et.settings', JSON.stringify(s)); }); await page.reload(); await page.waitForSelector('.tabbar');
    const g = await edit3(h, page, false, x), c = await pencil(page), was = await h.plan();
    for (const id of ['d', 'kd']) { const p = await g.at(id), [dx, dy] = await g.go(id, 700); await c.down('toll', p); await c.to('toll', [p[0] + dx, p[1] + dy], 10); const a = await g.live('d'), b = await g.live('kd'); assert(a.moving); assert.strictEqual(a.x, b.x); assert.strictEqual(a.y, b.y); await c.up('toll'); await g.settle(); const f = await g.fit('d'), k = await g.fit('kd'); assert(f.at > d.at + 300, JSON.stringify(f)); assert.deepStrictEqual([k.wall, k.at], [f.wall, f.at]); assert.strictEqual(id === 'd' ? k.height : f.height, id === 'd' ? 1100 : 300); await c.rest(); await h.act('undo'); await g.settle(); assert.deepStrictEqual(await h.plan(), was, 'egy visszavonás'); }
  });
  await t('3D szerkesztés, fekvő iPad: a lap kinyílásakor és bezárásakor a kijelölt elem a helyén marad, így ugyanott rögtön húzható', PRO3, 'lakas1f', async (h, page) => {
    const g = await edit3(h, page), c = await pencil(page), p = await g.at('k'), wide = await page.evaluate(() => Home3D.view().camera.w); await c.tap('ujj', p); await g.settle(); assert(await page.evaluate(() => Home3D.view().camera.w) < wide - 100, 'a lap nem nyílt ki a kép mellett');
    const q = await g.at('k'); near(q[0], p[0], 2); near(q[1], p[1], 2); await c.down('ujj', p); await c.to('ujj', [p[0] + 30, p[1]]); assert.strictEqual((await g.live('k')).moving, true); await c.up('ujj'); await g.settle(); const r = await g.at('k'); await h.act('close'); await g.settle(); const s = await g.at('k'); near(s[0], r[0], 2); near(s[1], r[1], 2);
  });
  await t('3D szerkesztés, gép: egérrel kattintva kijelöl, a kijelölt húzható, máshol forgat, jobb gombbal tol; Törlés, Másolás; Escape előbb a kijelölést szünteti meg', DESKTOP, 'lakas1f', async (h, page) => {
    const g = await edit3(h, page), was = await h.plan(), drag = async (p, dx, dy, button = 'left') => { await page.mouse.move(...p); await page.mouse.down({ button }); await page.mouse.move(p[0] + dx, p[1] + dy, { steps: 6 }); await page.mouse.up({ button }); await rest(page); }; let cam = await g.cam();
    await drag(await g.at('d'), 60, 0); assert.notStrictEqual(await g.cam(), cam); assert.deepStrictEqual(await h.plan(), was); await drag(await g.at('d'), -60, 0); await page.mouse.click(...await g.at('d')); await g.settle(); assert(await h.sheet()); assert.deepStrictEqual(await g.picked(), [true, true]);
    cam = await g.cam(); await drag(await g.at('d'), ...await g.go('d', 900)); assert.strictEqual(await g.cam(), cam); const f = await g.fit('d'); assert(f.at > 2050 && f.height === 300, JSON.stringify(f)); await drag(await g.at('d'), 50, 20, 'right'); assert.notStrictEqual(await g.cam(), cam, 'a jobb gomb a kijelöltön is tol'); assert.deepStrictEqual(await g.fit('d'), f);
    // Escape húzás közben: visszaáll; utána a kijelölés, végül a nézet
    const p = await g.at('d'); await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move(p[0] + 60, p[1], { steps: 5 }); await rest(page); assert.strictEqual((await g.live('d')).moving, true); await page.locator('.h3-view canvas').focus(); await page.keyboard.press('Escape'); await page.mouse.move(p[0] + 80, p[1]); await page.mouse.up(); await rest(page); assert.deepStrictEqual(await g.fit('d'), f); assert.strictEqual((await g.live('d')).moving, false);
    await page.locator('.h3-view canvas').focus(); await page.keyboard.press('Escape'); await rest(page); assert.deepStrictEqual(await g.picked(), [false, false]); assert.strictEqual(await page.locator('.h3-dlg').count(), 1);
    await page.mouse.click(...await g.at('k')); await g.settle(); await page.locator('.h3-over .hd-menu [data-do="ftdel"]').click(); await h.settle(); assert.strictEqual(await g.fit('k'), undefined); assert.strictEqual(await g.live('k'), undefined);
    if (await h.sheet()) await h.act('close'); await page.mouse.click(...await g.at('d')); await g.settle(); await page.locator('.h3-over .hd-menu [data-do="ftcopy"]').click(); await h.settle(); assert.strictEqual(await page.locator('.h3-dlg').count(), 0, 'a másolat helyét az alaprajzon kell megmutatni'); assert.strictEqual(await page.locator('.home-plan').count(), 1);
  });

  await t('3D szerkesztés, fekvő iPad: megszakítás (második ujj, pointercancel, háttér, fókuszvesztés, elvett rajzfelület) után a terv és a kép a régi; a tenyér nem számít', PRO3, 'lakas1f', async (h, page) => {
    await page.evaluate(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k) { const x = get.apply(this, arguments); if (/webgl/.test(k)) window.lastGL = x.getExtension('WEBGL_lose_context'); return x; }; });
    const p0 = await h.plan(); p0.home = JSON.parse(JSON.stringify(EDIT3())); await h.list(); page.once('dialog', d => d.accept()); await h.open(JSON.stringify({ kind: 'project', project: p0 })); await page.evaluate(() => localStorage.setItem('et.snap', 'false')); await h.tab('Lakás'); await open3(h, page);
    const live = () => page.evaluate(() => { const v = Home3D.view(), f = v.model.fittings.find(x => x.id === 'd'); return [f.x, f.y, f.z, v.moving]; }), at = async () => { const f = await live(); return (await spot3(page, [f.slice(0, 3)]))[0]; }, was = await h.plan(), spot = await live(), c = await pencil(page);
    const half = async who => { const p = await at(); await c.down(who, p); await c.to(who, [p[0] + 80, p[1]]); assert.strictEqual((await live())[3], true, who); return p; }, same = async why => { await rest(page); assert.deepStrictEqual(await live(), spot, why); assert.deepStrictEqual(await h.plan(), was, why); };
    await c.tap('ujj', await at()); await rest(page); assert(await h.sheet());
    let p = await half('ujj'); await c.down('masik', [p[0] - 100, p[1] + 60]); await same('második ujj'); await c.to('ujj', [p[0] + 130, p[1]]); await c.up('ujj', false); await c.up('masik', false); await same('második ujj, fent');
    await half('ujj'); await c.cancel('ujj'); await same('pointercancel');
    for (const [why, fn] of [['háttér', () => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }], ['fókuszvesztés', () => window.dispatchEvent(new Event('blur'))]]) { p = await half('toll'); await page.evaluate(fn); await same(why); await c.to('toll', [p[0] + 120, p[1]]); await c.up('toll', false); await same(why + ', utána'); }
    await half('toll'); await c.cancel('toll'); await same('toll elvéve');
    await half('toll'); await page.evaluate(() => lastGL.loseContext()); await page.locator('.h3-off').waitFor({ state: 'visible' }); await c.up('toll', false); assert.deepStrictEqual(await h.plan(), was); await page.evaluate(() => lastGL.restoreContext()); await page.locator('.h3-off').waitFor({ state: 'hidden' }); await same('elvett rajzfelület');
    // Tenyér előbb is, közben is lent: a toll húz, a kép áll
    const cam = async () => page.evaluate(() => { const v = Home3D.view(); return JSON.stringify([v.yaw, v.pit, v.zoom, v.pan]); }), look = await cam(); p = await at(); await c.down('tenyer', [p[0] + 60, p[1] + 90]); await c.down('toll', p); await c.to('toll', [p[0] + 40, p[1]]); await c.down('tenyer2', [p[0] + 120, p[1] + 60]); await c.to('tenyer', [p[0] + 90, p[1] + 130]); await c.to('toll', [p[0] + 80, p[1]]); assert.strictEqual((await live())[3], true); await c.up('toll'); await c.up('tenyer', false); await c.up('tenyer2', false);
    assert.strictEqual(await cam(), look, 'a tenyér nem mozgatja a képet'); assert((await h.plan()).home.fittings.find(f => f.id === 'd').at > 2050);
  });

  await t('3D szerkesztés, fekvő iPad: az igazodás az alaprajz kapcsolójával ki- és bekapcsolható; az ismeretlen magasság oldalra húzva ismeretlen marad; a lapon pontos méret írható', PRO3, 'lakas1f', async (h, page) => {
    const home = EDIT3(); home.fittings.push({ id: 'm', kind: 'dugalj', count: 1, room: 'a', name: '', circuit: null, on: 'fal', wall: 'a1', at: 600, height: 900 }); const g = await edit3(h, page, true, home), c = await pencil(page);
    // A 30 cm-es dugalj mellé, 1 képponttal följebb: igazodva pontosan 30 cm
    const over = async () => { const p = await g.at('m'), q = await g.spot(600, 0, 300); await c.down('toll', p); await c.to('toll', [q[0], q[1] - 1], 16); const aid = await page.evaluate(() => [...document.querySelectorAll('.h3-over .h3-aid, .h3-over .h3-snap')].some(e => e.getAttribute('d'))); await c.up('toll'); await rest(page); const f = await g.fit('m'); if (await h.sheet()) await h.act('close'); return [f.height, f.at, aid]; };
    const on = await over(); assert.deepStrictEqual(on.slice(0, 2), [300, 600]); assert(on[2], 'a segédvonal látszik'); await c.rest(); await h.go('plan'); await h.act('undo'); await villany(h, page); await h.press(page.locator('[data-act="snap"]')); await h.settle(); await open3(h, page); const off = await over(); assert(off[0] !== 300 && Math.abs(off[0] - 300) < 80, 'kikapcsolva nem ugrik oda: ' + off); assert.strictEqual(off[1], 600);
    // Az ismeretlen magasságú a képen jelzett helyen áll
    { const p = await g.at('u'); await c.down('toll', p); { const [x, y] = await g.go('u', -900); await c.to('toll', [p[0] + x, p[1] + y]); } await c.up('toll'); const f = await g.fit('u'); assert(f.at < 2780 && f.height === null, JSON.stringify(f)); }
    if (await h.sheet()) await h.act('close'); await c.tap('toll', await g.at('d')); await rest(page); await h.fill('Magasság', '45'); await rest(page); assert.strictEqual((await g.fit('d')).height, 450); assert.strictEqual(Math.round((await g.live('d')).z), 450, 'a kép is ezt mutatja');
  });

  await t('3D szerkesztés, fekvő iPad: másik falra, szobába, lámpa a falra; ajtó helyére téve szól, de engedi; a cső vége húzás közben is vele megy, és az alaprajz is ezt mutatja', PRO3, 'lakas1f', async (h, page) => {
    const g = await edit3(h, page), c = await pencil(page), go = async (id, p, look, via) => { const v = await rectOf(page, '.h3-view'); await c.tap('toll', [v.l + 12, v.t + 90]); await rest(page); if (typeof p === 'function') p = await p(); const a = await g.at(id); await c.down('toll', a); if (via) await c.to('toll', await via(), 30); await c.to('toll', p, 30); const r = look && await look(); await c.up('toll'); await rest(page); return r; }, end = () => page.evaluate(() => { const l = Home3D.view().model.pipes.filter(p => p.pipe === 'p'), e = l[l.length - 1], f = Home3D.view().model.fittings.find(f => f.id === 'd'); return Math.round(Math.min(...[e.from, e.to].map(q => Math.hypot(q.x - f.x, q.z - f.z)))); });
    await look3(page, 0, -1500);
    assert((await go('d', () => g.spot(2400, 0, 300), end)) < 60, 'a cső vége a dugaljnál van húzás közben is'); assert(await end() < 60);
    // Az ajtó helyére: a program szól, de engedi
    await go('d', () => g.spot(3950, 0, 300)); let f = await g.fit('d'); assert(f.at > 3500 && f.at < 4400 && f.wall === 'a1', JSON.stringify(f)); assert((await toastOf(page)).includes('Figyelem!'), await toastOf(page));
    await go('k', () => g.spot(0, 2600, 1100)); f = await g.fit('k'); assert(f.wall === 'a4' && f.room === 'a', JSON.stringify(f)); near3([f.at, f.height], [900, 1100], 160, 'a bal oldali falon'); const kept = f;
    await go('n', () => g.spot(1700, 0, 900)); f = await g.fit('n'); assert(f.room === 'a' && f.wall === 'a1', 'másik szobába: ' + JSON.stringify(f));
    await go('l', () => g.spot(2500, 900, 2700)); f = await g.fit('l'); assert.strictEqual(f.on, 'mennyezet'); near3([f.x, f.y], [2500, 900], 150, 'a mennyezeten'); await go('l', () => g.spot(2500, 0, 1900), null, () => g.spot(2500, 0, 2690)); f = await g.fit('l'); assert(f.on === 'fal' && f.wall === 'a1', JSON.stringify(f));
    const plan = (await h.plan()).home; if (await h.sheet()) await h.act('close'); await c.rest(); await h.go('plan'); assert.deepStrictEqual((await h.plan()).home, plan); const near = await page.evaluate(() => [...document.querySelectorAll('.home-plan [data-ft]')].map(e => e.getAttribute('data-ft'))); assert(near.includes('k') && kept.at === (await g.fit('k')).at);
  });

  // ---- 3D: ajtó, ablak, átjáró ----
  const HOLES3 = () => { const h = EDIT3(), [a, b] = h.rooms; a.openings = [{ id: 'w', type: 'ablak', wall: 'a1', left: 1503, width: 1500, height: 1200, sill: 900 }, { id: 'o2', type: 'ajto', wall: 'a2', left: 1000, width: 900, height: 2100, hinge: 'bal', swing: 'be' }]; b.openings = [{ id: 'o4', type: 'ajto', wall: 'b4', left: 1600, width: 900, height: 2100, hinge: 'jobb', swing: 'ki' }]; h.links = [{ id: 'k1', type: 'ajto', a: 'o2', b: 'o4', thick: 120 }];
    h.fittings = h.fittings.filter(f => f.id === 'e' || f.id === 'd'); h.fittings.find(f => f.id === 'd').at = 3150; h.pipes = []; return h; };
  const holes3 = async (h, page, snap = false, home = HOLES3()) => {
    const g = await edit3(h, page, snap, home), hole = async id => (await h.plan()).home.rooms.flatMap(r => r.openings.map(o => ({ ...o, room: r.id }))).find(o => o.id === id);
    const live = id => page.evaluate(id => { const v = Home3D.view(), o = v.model.openings.find(x => x.id === id || x.twin === id); return { ...o.box, moving: v.moving }; }, id), mid = async id => { const b = await live(id); return g.spot((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2); };
    const grips = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.h3-grip')].filter(e => e.style.display !== 'none').map(e => { const b = e.querySelector('circle').getBoundingClientRect(); return [e.getAttribute('data-part'), [b.left + b.width / 2, b.top + b.height / 2]]; })));
    return { ...g, hole, live, mid, grips };
  };
  const parts3 = l => Object.keys(l).sort();

  for (const [label, device, who] of [['fekvő iPad, toll', PRO3, 'toll'], ['iPad, ujj', IPAD, 'ujj'], ['telefon, ujj', PHONE, 'ujj'], ['telefon, toll', PHONE, 'toll']]) await t('3D nyílás, ' + label + ': koppintva kijelöl, fogópontokkal; a falon húzható és mind a négy éle külön; egy mozdulat egy mentés, egy visszavonás', device, 'lakas1f', async (h, page) => {
    const g = await holes3(h, page), c = await pencil(page), was = await h.plan(); assert.deepStrictEqual(await g.grips(), {}, 'kijelölés nélkül nincs fogópont'); if (device === PHONE) { await page.locator('.h3-rooms .chip').nth(1).tap(); await g.settle(); await page.locator('[data-h3="in"]').tap(); await g.settle(); } let p = await g.mid('w');
    if (who === 'ujj') { const cam = await g.cam(); await c.down('ujj', p); await c.to('ujj', [p[0] + 30, p[1]]); await c.up('ujj'); assert.deepStrictEqual(await h.plan(), was); assert.notStrictEqual(await g.cam(), cam, 'a nem kijelöltön az ujj forgat'); p = await g.mid('w'); await c.down('ujj', p); await c.to('ujj', [p[0] - 30, p[1]]); await c.up('ujj'); }
    await c.tap(who, await g.mid('w')); await g.settle(); assert(await h.sheet()); assert((await h.title()).includes('Ablak')); assert.deepStrictEqual(await g.picked(), [true, true]); let l = await g.grips(); assert.deepStrictEqual(parts3(l), ['alja', 'bal', 'jobb', 'teteje']); assert.deepStrictEqual(await h.plan(), was, 'a koppintás nem módosít');
    { const P = [...Object.values(l), await g.mid('w')], v = await rectOf(page, '.h3-view'), m = await rectOf(page, '.h3-over .hd-menu'); P.forEach((a, i) => P.slice(0, i).forEach(b => assert(Math.hypot(a[0] - b[0], a[1] - b[1]) >= 43.5, 'egymást takarják: ' + JSON.stringify(P)))); P.forEach(q => { assert(q[0] > v.l && q[0] < v.r && q[1] > v.t && q[1] < v.b, 'a képen kívül'); assert(q[0] < m.l - 20 || q[0] > m.r + 20 || q[1] < m.t - 20 || q[1] > m.b + 20, 'a menü takarja: ' + JSON.stringify([q, m])); }); }
    // 7 képpont még koppintás, a ponton is; a kijelölés megmarad
    await c.down(who, l.jobb); await c.to(who, [l.jobb[0] + 7, l.jobb[1]], 3); assert.strictEqual((await g.live('w')).moving, false); await c.up(who); await g.settle(); assert.deepStrictEqual(await h.plan(), was); assert.deepStrictEqual(await g.picked(), [true, true]);
    // Az egész, kicsit a közepe mellett fogva
    p = await g.mid('w'); let from = [p[0] + 4, p[1] - 3], x = (await g.live('w')).x0 + 750, [s, e] = [await g.spot(x, 0, 1500), await g.spot(x + 350, 0, 1500)], to = [from[0] + e[0] - s[0], from[1] + e[1] - s[1]], saves = await g.saves(), cam = await g.cam();
    await c.down(who, from); await c.to(who, to, 10); await rest(page); const q = await g.mid('w'), tip = await g.tip(); assert.strictEqual((await g.live('w')).moving, true); near3(q, [p[0] + e[0] - s[0], p[1] + e[1] - s[1]], 6, 'a fogási pont a toll alatt marad'); assert(tip && /bal 1,8/.test(tip.text) && /jobb 1,6/.test(tip.text), JSON.stringify(tip)); assert(tip.bottom <= to[1] - 8 && tip.top >= 0 && tip.left >= 0 && tip.right <= device.viewport.width, JSON.stringify(tip));
    assert.strictEqual(await g.saves(), saves, 'húzás közben nem ment'); assert.deepStrictEqual(await g.grips(), {}); await c.up(who); await g.settle(); assert.strictEqual(await g.cam(), cam, 'húzás közben a kép áll'); let o = await g.hole('w'); near(o.left, 1853, 60); assert.deepStrictEqual([o.width, o.height, o.sill], [1500, 1200, 900]); assert.strictEqual(await g.saves(), saves + 1); assert.strictEqual(await g.tip(), null);
    // A négy él; mindig csak a hozzá tartozó adat változik, a szemközti él áll
    const pull = async (part, dx, dz, words) => { const a = await g.hole('w'), k = (await g.grips())[part], b = await g.live('w'), A = await g.spot(b.x1, 0, b.z1), B = await g.spot(b.x1 + dx, 0, b.z1 + dz); await c.down(who, k); await c.to(who, [k[0] + B[0] - A[0], k[1] + B[1] - A[1]], 10); await rest(page); const t = await g.tip(), on = parts3(await g.grips()); await c.up(who); await g.settle(); assert(words.every(w => t.text.includes(w)), part + ': ' + JSON.stringify(t)); assert.deepStrictEqual(on, [part]); return [a, await g.hole('w')]; };
    let [a, b] = await pull('jobb', 300, 0, ['szélesség', 'bal', 'jobb']); near(b.width - a.width, 300, 90); assert.deepStrictEqual({ ...b, width: 0 }, { ...a, width: 0 });
    [a, b] = await pull('bal', -300, 0, ['szélesség']); near(b.width - a.width, 300, 90); assert.strictEqual(b.left + b.width, a.left + a.width); assert.deepStrictEqual([b.height, b.sill], [a.height, a.sill]);
    [a, b] = await pull('teteje', 0, 250, ['magasság']); near(b.height - a.height, 250, 90); assert.deepStrictEqual({ ...b, height: 0 }, { ...a, height: 0 });
    [a, b] = await pull('alja', 0, -300, ['parapet', 'magasság']); near(a.sill - b.sill, 300, 90); assert.strictEqual(b.sill + b.height, a.sill + a.height); assert.deepStrictEqual([b.left, b.width], [a.left, a.width]);
    if (await h.sheet()) await h.act('close'); await c.rest(); await h.go('plan'); const last = await h.plan(); for (let i = 0; i < 4; i++) await h.act('undo'); assert.deepStrictEqual(await g.hole('w'), o); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was); assert.notDeepStrictEqual(last, was);
  });

  for (const [label, device] of [['fekvő iPad', PRO3], ['telefon', PHONE]]) await t('3D nyílás, ' + label + ': messziről a kicsi ablak közepe is húzható; a nyitásirány a kis menüből fordul, a lap bezárása után is; a közös ajtó túloldala húzás közben is vele megy', device, 'lakas1f', async (h, page) => {
    const g = await holes3(h, page), c = await pencil(page); await c.tap('ujj', await g.mid('w')); await g.settle(); if (await h.sheet()) await h.act('close'); await g.settle(); assert.deepStrictEqual(parts3(await g.grips()), ['alja', 'bal', 'jobb', 'teteje'], 'a lap bezárása után is'); let p = await g.mid('w'), o = await g.hole('w'), a = await g.spot(2000, 0, 1500), b = await g.spot(2300, 0, 1500); await c.down('ujj', [p[0] + 14, p[1] + 10]); await c.to('ujj', [p[0] + 14 + b[0] - a[0], p[1] + 10 + b[1] - a[1]]); await c.up('ujj'); await g.settle(); const q = await g.hole('w'); assert(q.left > o.left + 100 && q.width === o.width && q.sill === o.sill && q.height === o.height, JSON.stringify(q));
    await c.tap('toll', await g.mid('o2')); await g.settle(); assert((await h.title()).includes('Ajtó')); const id = await page.evaluate(() => document.querySelector('.h3-over .hd-menu [data-do="opswing"]') && 1); assert(id, 'nincs Nyitásirány gomb'); if (label === 'telefon') { await h.act('close'); await g.settle(); }
    await c.rest(); const seen = new Set(); for (let i = 0; i < 4; i++) { await h.press(page.locator('.h3-over .hd-menu [data-do="opswing"]')); await h.settle(); await g.settle(); const x = await g.hole('o2'), y = await g.hole('o4'); seen.add(x.hinge + x.swing); assert(x.hinge !== y.hinge && x.swing !== y.swing, 'a túloldal fordítottja'); assert.deepStrictEqual(await g.picked(), [true, true]); } assert.strictEqual(seen.size, 4);
    // húzás közben a képen egy ajtó van, és a két szoba áll; utána mindkét oldal ugyanannyit mozdult
    const step = label === 'telefon' ? 900 : 400; p = await g.mid('o2'); a = await g.spot(5000, 1450, 1050); b = await g.spot(5000, 1450 + step, 1050); const x0 = await g.hole('o2'), y0 = await g.hole('o4'), r0 = (await h.plan()).home.rooms.map(r => r.at); await c.down('toll', p); await c.to('toll', [p[0] + b[0] - a[0], p[1] + b[1] - a[1]]); await rest(page); const L = await g.live('o2'); near(L.y0, 1000 + step, 90); assert.strictEqual(await page.evaluate(() => Home3D.view().model.issues.filter(e => e.level === 'error').length), 0); await c.up('toll'); await g.settle();
    const x1 = await g.hole('o2'), y1 = await g.hole('o4'); assert(x1.left > x0.left + 200); assert.strictEqual(x1.left - x0.left, y0.left - y1.left); assert.deepStrictEqual((await h.plan()).home.rooms.map(r => r.at), r0); await c.rest(); if (await h.sheet()) await h.act('close'); await h.go('plan'); await h.act('undo'); assert.deepStrictEqual([await g.hole('o2'), await g.hole('o4')], [x0, y0]);
  });

  await t('3D nyílás, gép: egérrel kijelöl és húz; Escape húzás közben visszaállít; az ablak melletti dugalj pontos találatra a dugalj; a lapon pontos méret írható', DESKTOP, 'lakas1f', async (h, page) => {
    const g = await holes3(h, page), drag = async (p, q, stop) => { await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move(...q, { steps: 8 }); await rest(page); if (stop) await stop(); await page.mouse.up(); await rest(page); }; await page.mouse.click(...await g.mid('w')); await g.settle(); assert((await h.title()).includes('Ablak')); const was = await h.plan();
    let l = await g.grips(); await drag(l.jobb, [l.jobb[0] + 60, l.jobb[1]], async () => { assert.strictEqual((await g.live('w')).moving, true); await page.locator('.h3-view canvas').focus(); await page.keyboard.press('Escape'); }); assert.deepStrictEqual(await h.plan(), was); assert.deepStrictEqual(await g.picked(), [true, true]);
    l = await g.grips(); await drag(l.jobb, [l.jobb[0] - 60, l.jobb[1] + 10]); const o = await g.hole('w'); assert(o.width < 1400 && o.left === 1503, JSON.stringify(o));
    await h.fill('Parapet', '0,85'); await rest(page); assert.strictEqual((await g.hole('w')).sill, 850); near((await g.live('w')).z0, 850, 1);
    const d = await page.evaluate(() => { const f = Home3D.view().model.fittings.find(x => x.id === 'd'); return [f.x, f.y, f.z]; }); await page.mouse.click(...(await spot3(page, [d]))[0]); await g.settle(); assert((await h.title()).includes('Dugalj'), await h.title()); assert.deepStrictEqual(await g.grips(), {});
  });

  await t('3D nyílás, fekvő iPad: megszakítás (második ujj, pointercancel, háttér, fókuszvesztés) után a terv és a kép a régi, az egészénél és az élénél is', PRO3, 'lakas1f', async (h, page) => {
    const g = await holes3(h, page), c = await pencil(page); await c.tap('ujj', await g.mid('w')); await g.settle(); const was = await h.plan(), spot = await g.live('w');
    const ends = { 'második ujj': async who => { await c.down('masik', [300, 600]); await c.up('masik', false); }, pointercancel: who => c.cancel(who), 'háttér': () => page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }), 'fókuszvesztés': () => page.evaluate(() => window.dispatchEvent(new Event('blur'))) };
    for (const [why, fn] of Object.entries(ends)) for (const part of [null, 'jobb', 'teteje']) { const p = part ? (await g.grips())[part] : await g.mid('w'); await c.down('ujj', p); await c.to('ujj', [p[0] + 50, p[1] - 40]); assert.strictEqual((await g.live('w')).moving, true, why + part); await fn('ujj'); await rest(page); if (why !== 'pointercancel') { await c.up('ujj', false); await rest(page); } assert.deepStrictEqual(await g.live('w'), spot, why + part); assert.deepStrictEqual(await h.plan(), was, why + part); }
  });

  await t('3D nyílás, fekvő iPad: átfedésnél megáll és kiírja az okát; az igazodás kikapcsolható; másik falra és szobába átvihető, a közös ajtónál szól; az alaprajz ugyanezt mutatja', PRO3, 'lakas1f', async (h, page) => {
    const home = HOLES3(); home.rooms[0].openings.push({ id: 't', type: 'atjaro', wall: 'a1', left: 3800, width: 900, height: 2100 }); home.fittings = []; const g = await holes3(h, page, true, home), c = await pencil(page);
    const go = async (id, to, look) => { const p = await g.mid(id); await c.down('toll', p); await c.to('toll', typeof to === 'function' ? await to() : to, 25); await rest(page); const r = look && await look(); await c.up('toll'); await rest(page); return r; };
    const tip = await go('w', () => g.spot(3800, 0, 1500), g.tip); assert(/belelóg/.test(tip.text), tip.text); assert.strictEqual((await g.hole('w')).left, 2300);
    // szélesség: igazodva 5 cm-es, kikapcsolva 1 cm-es lépés
    await c.tap('toll', await g.mid('w')); await g.settle(); const size = async () => { const k = (await g.grips()).bal; await c.down('toll', k); await c.to('toll', [k[0] - 31, k[1] + 6], 8); await c.up('toll'); await rest(page); return (await g.hole('w')).width; }; const on = await size(); assert.strictEqual(on % 50, 0); assert(on > 1500);
    if (await h.sheet()) await h.act('close'); await c.rest(); await h.go('plan'); await h.act('undo'); await villany(h, page); await h.press(page.locator('[data-act="snap"]')); await h.settle(); await open3(h, page); await c.tap('toll', await g.mid('w')); await g.settle(); const off = await size(); assert.strictEqual(off % 10, 0); near(off, on, 60);
    if (await h.sheet()) await h.act('close'); await g.settle(); const w = await g.hole('w'); await go('w', () => g.spot(7000, 0, 1500)); const m = await g.hole('w'); assert(m.room === 'b' && m.wall === 'b1', JSON.stringify(m)); assert.deepStrictEqual([m.width, m.height, m.sill], [w.width, w.height, w.sill]);
    const said = await go('o2', () => g.spot(0, 2600, 1050), g.tip); assert(/összekötés megszűnik/.test(said.text), said.text); const o = await g.hole('o2'), end = (await h.plan()).home; assert(o.room === 'a' && o.wall === 'a4', JSON.stringify(o)); assert.strictEqual(end.links.length, 0); assert.deepStrictEqual(end.rooms.map(r => r.at), home.rooms.map(r => r.at), 'elmozdult egy szoba'); assert.deepStrictEqual(await g.hole('o4'), { ...home.rooms[1].openings[0], room: 'b' }); assert((await toastOf(page)).includes('a túloldali ajtó a helyén maradt (Háló)'), await toastOf(page));
    if (await h.sheet()) await h.act('close'); await c.rest(); await h.go('plan'); assert.deepStrictEqual((await h.plan()).home, end); await h.act('undo'); assert.strictEqual((await h.plan()).home.links.length, 1); assert.strictEqual((await g.hole('o2')).wall, 'a2');
  });

  await t('3D nyílás, fekvő iPad: kötésből összeálló lakásban a közös ajtó falváltásakor minden szoba a helyén marad; ha egy másik kötés mozdítaná, a saját falán áll meg és megmondja', PRO3, 'lakas1f', async (h, page) => {
    const home = HOLES3(); home.rooms.pop(); home.fittings = []; home.rooms.forEach(r => delete r.at); const g = await holes3(h, page, false, home), c = await pencil(page), was = await h.plan(), at = () => page.evaluate(() => Home3D.view().model.shapes.map(s => [s.room.id, s.x, s.y])), spots = await at();
    const go = async look => { const p = await g.mid('o2'); await c.down('toll', p); await c.to('toll', await g.spot(0, 2000, 1050), 25); await rest(page); const r = [await g.tip(), await at(), (await g.live('o2')).x0]; await c.up('toll'); await c.rest(); if (await h.sheet()) await h.act('close'); return r; };
    let r = await go(); assert(/összekötés megszűnik/.test(r[0].text), r[0].text); assert.deepStrictEqual(r[1], spots, 'húzás közben elmozdult'); assert.deepStrictEqual(await at(), spots, 'elengedve elmozdult'); assert.strictEqual((await g.hole('o2')).wall, 'a4'); assert.deepStrictEqual((await h.plan()).home.links, []); assert((await toastOf(page)).includes('a túloldali ajtó a helyén maradt'), await toastOf(page));
    await c.rest(); await h.go('plan'); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was, 'egy lépés');
    // két közös ajtó, a második 10 cm-rel elcsúszva
    home.rooms[0].openings.push({ id: 'x2', type: 'atjaro', wall: 'a2', left: 2200, width: 800, height: 2100 }); home.rooms[1].openings.push({ id: 'x4', type: 'atjaro', wall: 'b4', left: 600, width: 800, height: 2100 }); home.links.push({ id: 'k2', type: 'ajto', a: 'x2', b: 'x4', thick: 120 }); await h.put(home); await h.tab('Lakás'); await open3(h, page); const two = await h.plan(), before = await at();
    { const c2 = await pencil(page), p = await g.mid('o2'); await c2.down('toll', p); await c2.to('toll', await g.spot(0, 2000, 1050), 25); await rest(page); const tip = await g.tip(), x = (await g.live('o2')).x0; await c2.up('toll'); await rest(page); assert(/szobák elmozdulnának/.test(tip.text), tip.text); assert.strictEqual(x, 5000, 'nem a saját falán állt meg'); assert.deepStrictEqual(await at(), before); const end = await h.plan(), o = await g.hole('o2'), d = o.left - 1000; assert.strictEqual(o.wall, 'a2'); assert.deepStrictEqual(end.home.links, two.home.links); assert.strictEqual((await g.hole('o4')).left, 1600 - d, 'a párja vele csúszott'); assert.deepStrictEqual(await at(), before); }
  });

  // ---- 3D: röntgen, igazodás, visszavonás ----
  const flip3 = async (h, page, k) => { await h.press(page.locator('[data-h3="' + k + '"]')); await rest(page); }, isOn = (page, k) => page.locator('[data-h3="' + k + '"]').getAttribute('aria-checked');

  for (const [label, device] of ALL) await t('3D röntgen, ' + label + ': a cső végig látszik, a kerete a saját színű, a belseje világos; a falak és a padló áttetszők; kikapcsolva a kép képpontra a régi; az állása nézetváltáskor megmarad', device, 'lakas1f', async (h, page) => {
    await h.put(PHOME(PIPES3())); await h.tab('Lakás'); await open3(h, page); await mover(page); await tidy3(page, 'kikapcsolva'); const was = await h.plan(), n0 = (await three(page)).contexts; for (const k of ['xray', 'snap']) { const b = await page.locator('[data-h3="' + k + '"]').boundingBox(); assert(b.width >= 43.9 && b.height >= 43.9, k + ': ' + JSON.stringify(b)); } assert.strictEqual(await isOn(page, 'xray'), 'false');
    const want = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.hm')).getPropertyValue('--hp-fal').trim(); return [1, 3, 5].map(i => parseInt(c.substr(i, 2), 16)); });
    // a fali cső minden részének ekkora hányada pontosan a saját színű; mögötte és előtte is lehet fal
    const share = async () => { const l = await page.evaluate(() => { const v = Home3D.view(), m = v.model, s = ET.tubeScale(v.camera), at = (p, L) => { const q = {}; ['x', 'y', 'z'].forEach((k, i) => { q[k] = p[k] + (L ? L.p[i] + L.v[i] * s : 0); }); return q; }; return m.pipes.map((p, i) => ({ pipe: p.pipe, from: at(p.from, m.lanes[i]), to: at(p.to, m.lanes[i]) })).filter(p => p.pipe === 'pf'); }), pts = l.flatMap(p => [.2, .35, .5, .65, .8].map(k => ['x', 'y', 'z'].map(a => p.from[a] + (p.to[a] - p.from[a]) * k))), on = await isOn(page, 'xray') === 'true', col = on ? [238, 241, 245] : want, c = await colors(page, pts), hit = (x, k, d) => x.every((v, i) => Math.abs(v - k[i]) <= d); if (on) { const mm = await page.evaluate(() => Home3D.view().camera.mm), near = []; for (const d of [2.5, 3, 4]) for (const s of [-1, 1]) near.push(...await colors(page, pts.map((q, i) => [q[0], q[1], q[2] + s * d * mm])), ...await colors(page, pts.map(q => [q[0] + s * d * mm, q[1], q[2]]))); edge = pts.filter((q, i) => near.some((x, j) => j % pts.length === i && hit(x, want, 80))).length / pts.length; } return c.filter(x => hit(x, col, on ? 40 : 3)).length / c.length; }; let edge = 0; // röntgennél a cső belseje világos, a kerete a saját színe (egy képpontnál vékonyabb, ezért csak a többsége)
    await page.evaluate(async () => { Home3D.look({ ...Home3D.look(), yaw: 2.6, pit: .5 }); window.first = await shot(); }); const dull = await share(); await flip3(h, page, 'xray'); assert.strictEqual(await isOn(page, 'xray'), 'true'); await tidy3(page, 'bekapcsolva'); const full = await share(); assert(full > .85 && full > dull && edge > .6, 'a cső nem látszik végig: ' + [dull, full, edge]);
    assert(await page.evaluate(async () => { Home3D.ask(); return differ(first, await shot())[0]; }) > 1000, 'a kép nem változott'); const n = (await three(page)).draws; await page.waitForTimeout(300); assert.strictEqual((await three(page)).draws, n, 'magától rajzol');
    await h.go('plan'); await open3(h, page); assert.strictEqual(await isOn(page, 'xray'), 'true', 'nézetváltás után'); assert.strictEqual(await page.evaluate(() => Home3D.view().camera.xray), true); await page.evaluate(() => { Home3D.look({ ...Home3D.look(), yaw: 2.6, pit: .5 }); }); await rest(page);
    await flip3(h, page, 'xray'); assert.deepStrictEqual(await page.evaluate(async () => { Home3D.ask(); return differ(first, await shot()); }), [0, 0], 'kikapcsolva nem a régi'); assert.strictEqual((await three(page)).contexts, n0 + 1); assert.deepStrictEqual(await h.plan(), was);
  });

  await t('3D, iPad: a falak csúszkája csak röntgennél van; a szoba nevére koppintva átnevezhető; az automatikus nyomvonalépítés innen indul, és a képen látszik, mi készülne', PRO3, 'lakas1f', async (h, page) => {
    const x = HOUSE3(); await h.put(x); await h.tab('Lakás'); await open3(h, page); await mover(page); const fade = page.locator('.h3-fade'); assert(await fade.isHidden()); await flip3(h, page, 'xray'); assert(await fade.isVisible()); await tidy3(page, 'csúszka');
    const set = (v, k) => page.evaluate(async ([v, k]) => { const e = document.querySelector('.h3-fade input'); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); window[k] = await shot(); }, [v, k]), plan = await h.plan(); await set(0, 'thin'); await set(60, 'thick'); assert(await page.evaluate(() => differ(thin, thick)[0]) > 1000, 'a csúszka nem változtat'); assert.deepStrictEqual(await h.plan(), plan); await flip3(h, page, 'xray'); assert(await fade.isHidden());
    const nm = page.locator('.h3-names .nm').filter({ hasText: 'Nappali' }), b = await nm.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await h.settle(); assert.strictEqual(await h.input('Szoba neve').inputValue(), 'Nappali'); await h.act('close');
    await page.locator('[data-h3="auto"]').tap(); await h.settle(); assert(await page.locator('#sheet [data-act="hadraw"]').isVisible()); assert(await page.locator('.h3-dlg').isVisible());
  });

  await t('3D röntgen, iPad: forgatáskor nem villog; a húzás képe ugyanaz, mint elengedés után; új WebGL-tároló nélkül, kis programidővel', PRO3, 'lakas1f', async (h, page) => {
    await big3(h, page); await flip3(h, page, 'xray'); const cdp = await page.context().newCDPSession(page);
    // Egy fordulat apró lépésekben: ha a felületek sorrendje cserélődne, egy lépésnél a kép nagy része egyszerre ugrana
    const jumps = await page.evaluate(async () => {
      const out = []; let was = null; for (let i = 0; i < 90; i++) { Home3D.look({ yaw: i * .07, pit: .6, zoom: 1, pan: [0, 0] }); const a = await shot(); Home3D.look({ yaw: i * .07 + .00001, pit: .6, zoom: 1, pan: [0, 0] }); const b = await shot(); let n = 0; for (let j = 0; j < a.length; j += 4) if (Math.abs(a[j] - b[j]) > 12) n++; out.push(n / (a.length / 4)); } return Math.max(...out);
    }); assert(jumps < .004, 'villog: ' + jumps);
    await page.evaluate(() => Home3D.look({ yaw: -.45, pit: .95, zoom: 1, pan: [0, 0] }));
    for (const name of ['szerelvény', 'ajtó', 'közös fal', 'cső a falban']) { const r = await page.evaluate(async name => { const zero = (Home3D.ask(), await shot()); Home3D.move(...moved(name, 200)); const live = await shot(); Home3D.cancel(); const back = await shot(); Home3D.move(...moved(name, 200)); await tick(); Home3D.drop(); const full = await shot(); return [differ(zero, live)[0], differ(zero, back), differ(live, full)[1]]; }, name); assert(r[0] > 20, name); assert.deepStrictEqual(r[1], [0, 0], name); assert(r[2] <= 2, name + ': elengedve más a kép ' + r[2]); await h.go('plan'); await open3(h, page); }
    for (const [slow, most] of [[1, 24], [4, 48]]) { await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow }); for (const name of ['szerelvény', 'ajtó', 'külső fal', 'közös fal', 'cső a falban', 'forgatás']) {
      const r = await page.evaluate(async ([name, frames]) => { const P = WebGLRenderingContext.prototype, make = P.createBuffer, ms = []; let made = 0; P.createBuffer = function () { made++; return make.apply(this, arguments); }; for (let i = 0; i < frames; i++) { if (name === 'forgatás') Home3D.look({ yaw: i * .03, pit: .8, zoom: 1, pan: [0, 0] }); else Home3D.move(...moved(name, 1 + i % 100 * 4)); await tick(); ms.push(Home3D.stat.ms); } P.createBuffer = make; Home3D.cancel(); await tick(); return { made, ms: ms.sort((a, b) => a - b)[frames >> 1] }; }, [name, slow > 1 ? 40 : 200]);
      if (process.env.MERES) console.log('  ' + slow + '× röntgen, ' + name + ': ' + r.ms.toFixed(2) + ' ms'); assert.strictEqual(r.made, 0); assert(r.ms < most, slow + '× ' + name + ': ' + r.ms); } }
  });

  await t('3D röntgen, fekvő iPad: a tömör fal mögötti dugalj koppintásra kijelölődik és tollal húzható; kikapcsolva a fal takarja', PRO3, 'lakas1f', async (h, page) => {
    const home = EDIT3(); home.fittings.push({ id: 'z', kind: 'dugalj', count: 1, room: 'b', name: '', circuit: null, on: 'fal', wall: 'b3', at: 1000, height: 300 }); const g = await edit3(h, page, false, home), c = await pencil(page);
    // olyan nézet, amelyben a dugaljat tömör fal takarja, és a saját fala szembe látszik
    const view = await page.evaluate(() => { const v = Home3D.view(), f = v.model.fittings.find(x => x.id === 'z'), W = v.camera.w, H = v.camera.h; for (let yaw = 0; yaw < 6.28; yaw += .03) for (let pit = .16; pit < 1.2; pit += .06) { const c = ET.home3dCamera(v.model.box, { yaw, pit, zoom: 1, pan: [0, 0] }, W, H), q = ET.home3dSpot(c, [f.x, f.y, f.z]), r = ET.home3dRay(c, ...q), p = ET.home3dPick(v.model, c, ...q); if (Math.abs(r.d[1]) > .45 && p && p.kind === 'fal' && ET.home3dFace(v.model, c, ...q).t < Math.hypot(f.x - r.o[0], f.y - r.o[1], f.z - r.o[2]) - 200) return { yaw, pit, zoom: 1, pan: [0, 0] }; } return null; });
    assert(view, 'nincs ilyen nézet'); await page.evaluate(v => Home3D.look(v), view); await rest(page); await c.tap('toll', await g.at('z')); await g.settle(); assert.deepStrictEqual(await g.picked(), [false, false]); assert(!await h.sheet());
    await c.rest(); await flip3(h, page, 'xray'); await c.tap('toll', await g.at('z')); await g.settle(); assert((await h.title()).includes('Dugalj')); await c.rest(); await h.act('close'); await g.settle(); const p = await g.at('z'), [x, y] = await g.go('z', -500); await c.down('toll', p); await c.to('toll', [p[0] + x, p[1] + y]); await c.up('toll'); await g.settle(); const f = await g.fit('z'); assert.deepStrictEqual([f.wall, f.height], ['b3', 300]); near(f.at, 1500, 60);
  });

  for (const [label, device] of [['telefon', PHONE], ['fekvő iPad', PRO3]]) await t('3D igazodás kapcsolója, ' + label + ': ugyanaz az állapot, mint az alaprajzon, oda és vissza; a húzásra rögtön hat', device, 'lakas1f', async (h, page) => {
    const g = await edit3(h, page, true), c = await pencil(page), flat = async () => { await h.go('plan'); await villany(h, page); return page.locator('.hd-strip [data-act="snap"]').getAttribute('aria-checked'); }, pull = async () => { const p = await g.at('k'), [x, y] = await g.go('k', 437); await c.down('toll', p); await c.to('toll', [p[0] + x, p[1] + y]); await c.up('toll'); await c.rest(); if (await h.sheet()) await h.act('close'); return (await g.fit('k')).at; };
    assert.strictEqual(await isOn(page, 'snap'), 'true'); assert.strictEqual(await pull() % 50, 0); await flip3(h, page, 'snap'); assert.strictEqual(await isOn(page, 'snap'), 'false'); assert.strictEqual(await page.evaluate(() => localStorage.getItem('et.snap')), 'false'); const at = []; for (let i = 0; i < 4; i++) at.push(await pull()); assert(at.some(v => v % 50), 'kikapcsolva is a rácsra ugrik: ' + at);
    assert.strictEqual(await flat(), 'false'); await h.press(page.locator('.hd-strip [data-act="snap"]')); await h.settle(); await open3(h, page); assert.strictEqual(await isOn(page, 'snap'), 'true');
  });

  for (const [label, device] of [['telefon', PHONE], ['fekvő iPad', PRO3]]) await t('ujjas visszavonás 3D-ben, ' + label + ': két ujjal vissza, hárommal újra; a nézet nem mozdul; csípés, forgatás, hosszú érintés, toll nem váltja ki', device, 'lakas1f', async (h, page) => {
    const g = await edit3(h, page), c = await pencil(page), tap = fingers(c), start = await h.plan(), v = await rectOf(page, '.h3-view'), mid = [(v.l + v.r) / 2, (v.t + v.b) / 2], said = async want => { await g.settle(); assert.strictEqual(await toastOf(page), want); };
    await tap(around(mid, 2)); await said('Nincs mit visszavonni.'); const move = async () => { const p = await g.at('k'), [x, y] = await g.go('k', 400); await c.down('toll', p); await c.to('toll', [p[0] + x, p[1] + y]); await c.up('toll'); await c.rest(); if (await h.sheet()) await h.act('close'); }; await move(); const one = await h.plan(); assert.notDeepStrictEqual(one, start); await move(); const two = await h.plan(), cam = await g.cam();
    await tap(around(mid, 2), { by: 4 }); await said('Visszavonva'); assert.deepStrictEqual(await h.plan(), one, 'egy lépés'); assert.strictEqual(await g.cam(), cam, 'a nézet elmozdult'); assert.strictEqual((await g.live('k')).x, one.home.fittings.find(f => f.id === 'k').at, 'a kép is ezt mutatja'); await tap(around(mid, 2)); await said('Visszavonva'); assert.deepStrictEqual(await h.plan(), start); await tap(around(mid, 3)); await said('Újra végrehajtva'); assert.deepStrictEqual(await h.plan(), one); await tap(around(mid, 3)); assert.deepStrictEqual(await h.plan(), two); assert.strictEqual(await g.cam(), cam);
    const same = async why => { await g.settle(); assert.deepStrictEqual(await h.plan(), two, why); if (await h.sheet()) await h.act('close'); };
    await tap(around(mid, 2), { by: -16 }); await same('csípés'); assert.notStrictEqual(await g.cam(), cam, 'a csípés továbbra is nagyít'); await tap(around(mid, 2), { wait: 330 }); await same('hosszú'); await tap(around(mid, 4)); await same('négy ujj'); await c.down('a', mid); await c.to('a', [mid[0] + 40, mid[1] + 20], 4); await c.up('a'); await same('forgatás');
    await c.down('toll', [v.l + 14, v.b - 14]); await tap(around(mid, 2)); await c.up('toll', false); await same('a toll lent van'); await c.rest();
    // a kijelölt elemen kezdett mozdulatot a második ujj eldobja, és visszavon
    await page.locator('[data-h3="home"]').tap(); await g.settle(); await c.tap('ujj', await g.at('k')); await g.settle(); if (await h.sheet()) await h.act('close'); await g.settle(); const p = await g.at('k'); await tap([p, [p[0] + 60, p[1] + 50]], { by: 4 }); await said('Visszavonva'); assert.deepStrictEqual(await h.plan(), one);
  });

  await t('3D nyílás, iPad: húzás közben képkockánként egyszer rajzol, új WebGL-tároló nélkül, kis programidővel; megálláskor nem rajzol', PRO3, 'lakas1f', async (h, page) => {
    await h.put(BIG3()); await h.tab('Lakás'); await open3(h, page); const c = await pencil(page), cdp = await page.context().newCDPSession(page), mid = async () => { const b = await page.evaluate(() => Home3D.view().model.openings.find(x => x.id === 'o11').box); return (await spot3(page, [[(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 1500]]))[0]; };
    for (const part of [null, 'jobb']) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); let p = await mid(); if (part) { await c.tap('toll', p); await rest(page); p = await page.evaluate(k => { const b = document.querySelector('.h3-grip[data-part="' + k + '"] circle').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, part); }
      await c.down('toll', p); await c.to('toll', [p[0] + 5, p[1] + 10], 4); assert.strictEqual(await page.evaluate(() => Home3D.view().moving), true, 'a húzás elindult: ' + part);
      for (const [slow, most] of [[1, 24], [4, 60]]) {
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow }); const r = await page.evaluate(async ([x, y, frames]) => {
          const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r))), P = WebGLRenderingContext.prototype, make = P.createBuffer, ms = []; let made = 0; await tick(); await tick(); P.createBuffer = function () { made++; return make.apply(this, arguments); }; const n = Home3D.stat.draws;
          for (let i = 0; i < frames; i++) { window.pencil.move('toll', x, y + i % 40); window.pencil.move('toll', x, y + i % 40 + 1); await tick(); ms.push(Home3D.stat.ms); } P.createBuffer = make; const draws = Home3D.stat.draws - n; await new Promise(r => setTimeout(r, 300)); return { made, draws, rest: Home3D.stat.draws - n - draws, ms: ms.sort((a, b) => a - b)[frames >> 1], top: ms[Math.floor(frames * .95)] };
        }, [p[0], p[1], slow > 1 ? 60 : 200]);
        if (process.env.MERES) console.log('  ' + slow + '× nyílás ' + (part || 'egész') + ': ' + r.ms.toFixed(2) + ' ms, 95%: ' + r.top.toFixed(2) + ', ' + r.draws + ' kép'); assert.strictEqual(r.made, 0); assert(r.draws <= (slow > 1 ? 60 : 200) && r.draws > 0, 'rajzolás: ' + r.draws); assert(r.rest <= 1, 'megállva: ' + r.rest); assert(r.ms < most, slow + '×: ' + r.ms);
      }
      await c.up('toll'); await rest(page);
    }
  });

  await t('3D szerkesztés, iPad: húzás közben képkockánként egyszer rajzol, új WebGL-tároló nélkül, kis programidővel; megálláskor nem rajzol', PRO3, 'lakas1f', async (h, page) => {
    await h.put(BIG3()); await h.tab('Lakás'); await open3(h, page); const c = await pencil(page), cdp = await page.context().newCDPSession(page), id = 's13', at = async () => { const f = await page.evaluate(id => { const f = Home3D.view().model.fittings.find(x => x.id === id); return [f.x, f.y, f.z]; }, id); return (await spot3(page, [f]))[0]; };
    await page.locator('.h3-rooms .chip').nth(2).tap(); await rest(page); const p = await at(); await c.down('toll', p); await c.to('toll', [p[0] + 12, p[1]], 4); assert.strictEqual(await page.evaluate(() => Home3D.view().moving), true, 'a húzás elindult');
    for (const [slow, most] of [[1, 24], [4, 48]]) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow }); const r = await page.evaluate(async ([x, y, frames]) => {
        const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r))), P = WebGLRenderingContext.prototype, make = P.createBuffer, ms = []; let made = 0; await tick(); await tick(); P.createBuffer = function () { made++; return make.apply(this, arguments); }; const n = Home3D.stat.draws;
        for (let i = 0; i < frames; i++) { window.pencil.move('toll', x + i % 60, y); window.pencil.move('toll', x + i % 60 + 1, y); await tick(); ms.push(Home3D.stat.ms); } P.createBuffer = make; const draws = Home3D.stat.draws - n; await new Promise(r => setTimeout(r, 300)); return { made, draws, rest: Home3D.stat.draws - n - draws, ms: ms.sort((a, b) => a - b)[frames >> 1], top: ms[Math.floor(frames * .95)] };
      }, [p[0] + 12, p[1], slow > 1 ? 60 : 200]);
      if (process.env.MERES) console.log('  ' + slow + '× húzás tollal: ' + r.ms.toFixed(2) + ' ms, 95%: ' + r.top.toFixed(2) + ', ' + r.draws + ' kép'); assert.strictEqual(r.made, 0); assert(r.draws <= (slow > 1 ? 60 : 200) && r.draws > 0, 'rajzolás: ' + r.draws); assert(r.rest <= 1, 'megállva: ' + r.rest); assert(r.ms < most, slow + '×: ' + r.ms);
    }
    await c.up('toll');
  });

  // ---- Automatikus csövezés ----
  const AROOM = (id, name, x, y, w, l, openings, height = 2700) => ({ ...drawn(id, name, x, y, w, l, openings), height }), ADOOR = (id, wall, left) => ({ id, type: 'ajto', wall, left, width: 900, height: 2100, hinge: 'bal', swing: 'be' });
  const AFLAT = () => ({ thick: 100, rooms: [AROOM('a', 'Előszoba', 0, 0, 4000, 2000, [ADOOR('x', 'a1', 300), ADOOR('y', 'a3', 300)]), AROOM('b', 'Nappali', 0, 2100, 5000, 4000, [ADOOR('y2', 'b1', 2800)]), AROOM('c', 'Háló', 0, -3100, 4000, 3000, [ADOOR('x2', 'c3', 2800)], null)],
    fittings: [['e', 'eloszto', 'a', 'a4', 1000, 1500], ['k', 'kapcsolo', 'a', 'a1', 2200, 1100], ['d1', 'dugalj', 'b', 'b3', 1000, 300], ['d2', 'dugalj', 'b', 'b2', 2000, 300], ['d3', 'dugalj', 'c', 'c2', 1000, 300]].map(([id, kind, room, wall, at, height]) => ({ id, kind, room, name: '', circuit: null, on: 'fal', wall, at, height, ...(kind === 'dugalj' ? { count: 1 } : {}) })).concat({ id: 'l', kind: 'lampa', room: 'b', name: '', circuit: null, on: 'mennyezet', x: 2500, y: 2000 }) });
  // A szobánkénti kötődobozos mód, amit a lapon a „Szerelés” sorban lehet választani; a következő újratöltéstől él

  for (const [label, device] of [['iPad tollal', IPAD], ['telefon ujjal', PHONE]]) await t('automatikus csövezés, ' + label + ': lap előnézettel és összegzéssel; a hiányra koppintva odavisz; megrajzolás egy lépésben, visszavonható, utána csak a hiányzót pótolja', device, 'lakas1f', async (h, page) => {
    await dobozos(page); await h.put(AFLAT()); await h.tab('Lakás'); const g = await pen(h, page, device), pn = label === 'iPad tollal' ? await pencil(page) : null, start = await h.plan(); await villany(h, page);
    const tap = async l => { await l.scrollIntoViewIfNeeded(); if (!pn) await h.press(l); else { const b = await l.boundingBox(); await pn.tap('toll', [b.x + b.width / 2, b.y + b.height / 2]); await pn.rest(); } await h.settle(); }, key = k => page.locator('[data-key="' + k + '"]'), sum = () => page.locator('.ha-sum').innerText(), ghosts = () => page.locator('.home-plan .ha-ghost .hp-case').count();
    assert.strictEqual(await page.locator('.ha-open').count(), 0); await g.tool('cso'); await tidy(page, 'gomb'); await tap(page.locator('.ha-open')); assert(/^2 új kötődoboz · 6 cső · \d+,\d\d m/.test(await sum()), await sum()); assert.strictEqual(await ghosts(), 6); assert.strictEqual(await page.locator('.ha-ghost .hf-sym').count(), 2); assert.deepStrictEqual(await h.plan(), start, 'az előnézet nem ment'); await tidy(page, 'lap');
    assert.strictEqual(await page.locator('.ha-size.need').count(), 0, 'a program választ méretet'); assert(/\d+ új kör/.test(await sum())); assert.strictEqual(await page.locator('[data-act="hamore"]').getAttribute('aria-expanded'), 'false'); await tap(page.locator('[data-act="hawires"]')); assert(!/új kör/.test(await sum())); await tap(page.locator('[data-act="hamore"]')); assert.strictEqual(await page.locator('.ha-size.need').count(), 2); assert((await page.locator('.ha-guess').innerText()).includes('30 cm-rel a mennyezet alá')); await tap(key('haspine:25')); await tap(key('habranch:16')); assert.strictEqual(await page.locator('.ha-size.need').count(), 0); await tap(key('haroom:a')); assert(/^1 új kötődoboz · 4 cső/.test(await sum()), await sum()); await tap(key('haroom:a'));
    const slab = () => page.locator('.ha-ghost .hp-line.hp-fodem').count(); assert(await slab() > 0); await tap(page.locator('[data-key="room:ha:lamp"][data-val="fal"]')); assert(!(await page.locator('.ha-guess').innerText()).includes('födémben')); await tap(page.locator('[data-key="room:ha:lamp"][data-val="fodem"]'));
    // a hiányzó adat: a sora a szobába visz, a mezőre
    const note = page.locator('[data-act="hago"]'); assert.strictEqual(await note.count(), 1); assert((await note.innerText()).includes('Háló: hiányzik a belmagasság')); await tap(note); assert.strictEqual(await page.evaluate(() => document.activeElement.getAttribute('data-key')), 'room:height'); await h.act('close'); assert.deepStrictEqual(await h.plan(), start); assert.strictEqual(await ghosts(), 0);
    // megrajzolás körök és vezetékek nélkül: a méretek megmaradtak
    await tap(page.locator('.ha-open')); await tap(page.locator('[data-act="hawires"]')); assert.strictEqual(await page.locator('.ha-size.need').count(), 0); await tap(page.locator('[data-act="hadraw"]')); const p = (await h.plan()).home; assert.deepStrictEqual([p.pipes.length, p.fittings.length], [6, 8]); assert.deepStrictEqual(p.pipes.map(c => c.size).sort(), [16, 16, 16, 16, 25, 25]); assert.strictEqual(await ghosts(), 0); assert(await page.locator('#toast').innerText().then(x => x.includes('6 cső és 2 kötődoboz elkészült'))); assert(!(await page.locator('#sheet').evaluate(d => d.open))); await tidy(page, 'kész');
    await h.act('undo'); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page)); await h.act('redo'); assert.deepStrictEqual((await h.plan()).home, p);
    // a pótolt magassággal már csak a harmadik szoba készül
    const full = JSON.parse(JSON.stringify(p)); full.rooms[2].height = 2700; await h.put(full); if (pn) Object.assign(pn, await pencil(page)); if (!await page.locator('.home-plan').count()) await h.tab('Lakás'); await villany(h, page); await g.tool('cso'); await tap(page.locator('.ha-open')); await tap(page.locator('[data-act="hawires"]')); assert(/^1 új kötődoboz · 2 cső/.test(await sum()), await sum()); await tap(page.locator('[data-act="hadraw"]')); const q = (await h.plan()).home; assert.deepStrictEqual(q.pipes.slice(0, 6), p.pipes); assert.strictEqual(q.pipes.length, 8);
    await g.tool('cso'); await tap(page.locator('.ha-open')); await tap(page.locator('[data-act="hawires"]')); assert(/A mostani 8 cső helyett/.test(await sum()), 'minden be van kötve: újrahúzást ajánl'); await tap(page.locator('[data-act="haredo"]')); assert((await sum()).startsWith('Minden be van kötve')); const kept = await h.plan(); await tap(page.locator('[data-act="hadraw"]')); assert(/újrahúzása/.test(await page.locator('#toast').innerText()), 'a gomb megmondja, miért nem rajzol'); assert.deepStrictEqual(await h.plan(), kept);
  });
  await t('automatikus csövezés, fektetve és gépen: körönként külön gerinc, a vezetékek csak bekapcsolva; saját méret; elosztó nélkül megmondja; kész csövek 3D-ben', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }, 'lakas1f', async (h, page) => {
    await dobozos(page); const x = AFLAT(); x.rooms[2].height = 2700; const ids = await page.evaluate(() => ET.circuits(JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2]))).map(c => c.dev.id)); x.fittings.forEach(f => { if (f.id === 'd1' || f.id === 'd2') f.circuit = ids[f.id === 'd1' ? 0 : 1]; }); await h.put(x); await h.tab('Lakás'); await villany(h, page); const tap = async s => { const l = page.locator(s); await l.scrollIntoViewIfNeeded(); await h.press(l); await h.settle(); }, sum = () => page.locator('.ha-sum').innerText();
    await tap('[data-tool="cso"]'); await tap('.ha-open'); await tap('[data-act="hawires"]'); await tap('[data-act="hamore"]'); assert(/^3 új kötődoboz · 8 cső/.test(await sum()), await sum()); assert(!await page.locator('.hp-top').isVisible(), 'a rajzolás méretsora nem zavar'); await tap('[data-key="room:ha:each"][data-val="kulon"]'); assert(/^3 új kötődoboz · 10 cső/.test(await sum()), await sum()); await tap('[data-key="haspine:20"]');
    const own = page.locator('[data-key="room:ha:branch"]'); await own.fill('abc'); await own.press('Enter'); await h.settle(); assert.strictEqual(await page.locator('.ha-size .hp-own.bad').count(), 1); await own.fill('63'); await own.press('Enter'); await h.settle(); assert.strictEqual(await page.locator('.ha-size .hp-own.bad').count(), 0);
    assert.strictEqual(await page.locator('[data-act="hawires"]').getAttribute('aria-checked'), 'false'); await tap('[data-act="hawires"]'); await tidy(page, 'körökkel'); await tap('[data-act="hadraw"]'); const p = (await h.plan()).home; assert.strictEqual(p.pipes.length, 9, 'mindennek van köre, nincs kör nélküli gerinc'); const own2 = p.pipes.filter(c => c.circuit).map(c => c.circuit); assert(ids.slice(0, 2).every(id => own2.includes(id))); assert(p.pipes.every(c => c.wires)); assert(p.pipes.some(c => c.size === 63)); await open3(h, page); await tidy(page, '3D');
    const y = AFLAT(); y.fittings.shift(); await h.put(y); await h.tab('Lakás'); await villany(h, page); await tap('[data-tool="cso"]'); await tap('.ha-open'); const n = page.locator('[data-act="hago"]', { hasText: 'nincs elosztó' }); await h.press(n); await h.settle(); assert.strictEqual(await page.locator('[data-tool="eloszto"]').getAttribute('aria-checked'), 'true');
  });

  for (const [label, device] of ALL) await t('egész lakás egyszerre, ' + label + ': egy gomb a rajzon, előnézet, egy koppintás; körök, dobozok, csövek mérettel, vezetékek; egyetlen visszavonás', device, 'lakas1f', async (h, page) => {
    const x = AFLAT(); x.rooms[2].height = 2700; await h.put(x); await h.tab('Lakás'); await villany(h, page); const start = await h.plan(), tap = async s => { const l = page.locator(s).first(); await l.scrollIntoViewIfNeeded(); await h.press(l); await h.settle(); };
    if (await page.locator('.ps-all').isVisible()) { const b = await page.locator('.ps-all').boundingBox(), o = await page.locator('.hm-over > button:not(.ps-all)').evaluateAll(l => l.filter(e => e.offsetParent).map(e => e.getBoundingClientRect()).map(r => [r.left, r.right, innerWidth])); assert(b.height >= 43.9); o.forEach(r => assert(r[1] <= r[2] && r[0] >= b.x + b.width, 'elfér: ' + r)); /*kép:gomb*/ await tap('.ps-all'); } else { await tap('[data-act="hclist"]'); await tap('#sheet [data-act="psopen"]'); await tap('.ps-whole .btn'); }
    assert.deepStrictEqual(await h.plan(), start, 'az előnézet nem ment'); assert(/\d+ új kör/.test(await page.locator('.ha-sum').innerText())); await tidy(page, 'egész lakás'); /*kép:lap*/ if (await page.locator('[data-act="hatips"]').count()) { await tap('[data-act="hatips"]'); assert(await page.locator('.hp-tips p').count() > 1); await tidy(page, 'ajánlások'); /*kép:tipp*/ } await tap('[data-act="hadraw"]');
    const p = await h.plan(); assert(p.home.pipes.length && p.home.pipes.every(c => c.wires && c.size)); assert(p.home.fittings.every(f => f.kind === 'eloszto' || f.kind === 'doboz' || f.circuit)); assert(/kör elkészült/.test(await page.locator('#toast').innerText())); assert.strictEqual(await page.locator('.ps-all').count(), 0); await tidy(page, 'kész'); /*kép:kesz*/
    await h.act('undo'); await h.settle(); assert.deepStrictEqual(await h.plan(), start); assert(await undoOff(page)); await h.act('redo'); await h.settle(); assert.deepStrictEqual(await h.plan(), p);
  });

  // Szilveszter, 2026-12-24: csillagpontosan, falban, aljzatban, födémben; és melyik kapcsoló melyik lámpáé
  for (const [label, device] of ALL) await t('csillagpontos csövezés, ' + label + ': falban, aljzatban vagy födémben; marás és faláttörés kiírva; körönként egy cső az elosztóból; a választás megmarad', device, 'lakas1f', async (h, page) => {
    await csillag(page); const x = AFLAT(); x.rooms[2].height = 2700; await h.put(x); await h.tab('Lakás'); await villany(h, page); const start = await h.plan(), tap = async s => { const l = page.locator(s).first(); await l.scrollIntoViewIfNeeded(); await h.press(l); await h.settle(); }, sum = () => page.locator('.ha-sum').innerText(), open = async () => { await tap('[data-tool="cso"]'); await tap('.ha-open'); }, via = v => page.locator('[data-key="room:ha:via"][data-val="' + v + '"]'), light = v => page.locator('[data-key="room:ha:light"][data-val="' + v + '"]');
    await open(); assert.strictEqual(await via('aljzat').getAttribute('aria-pressed'), 'true'); assert.strictEqual(await light('fodem').getAttribute('aria-pressed'), 'true', 'alapból a lámpák a födémben, a dugaljak az aljzatban'); assert(!/faláttörés/.test(await sum())); await tidy(page, 'alap'); await h.press(via('fal')); await h.settle(); await h.press(light('fal')); await h.settle(); assert(/Marás a falban \d+ m.*faláttörés/s.test(await sum()), await sum()); for (const v of ['fal', 'aljzat', 'fodem']) { const b = await via(v).boundingBox(); assert(b.height >= 43.9); assert(await via(v).locator('span').evaluate(e => e.scrollWidth <= e.clientWidth), 'a felirat kifér'); } await tidy(page, 'falban');
    await tap('[data-key="room:ha:light"][data-val="aljzat"]'); await tap('[data-key="room:ha:via"][data-val="aljzat"]'); assert(await page.locator('.ha-ghost .hp-line.hp-aljzat').count() > 0); await tap('[data-act="hamore"]'); await tap('[data-key="room:ha:way"][data-val="egyenes"]'); await tidy(page, 'aljzatban'); assert.deepStrictEqual(await h.plan(), start, 'az előnézet nem ment'); await tap('[data-act="hadraw"]');
    let p = (await h.plan()).home; assert(p.pipes.some(c => c.way === 'egyenes')); assert(!p.fittings.some(f => f.kind === 'doboz')); assert.deepStrictEqual(p.fittings.filter(f => f.pair).map(f => f.id).sort(), []); await h.act('undo'); await h.settle(); assert.deepStrictEqual(await h.plan(), start);
    await page.reload(); await page.waitForSelector('.tabbar'); if (!await page.locator('.home-plan').count()) await h.tab('Lakás'); await villany(h, page); await open(); assert.strictEqual(await via('aljzat').getAttribute('aria-pressed'), 'true'); assert.strictEqual(await light('aljzat').getAttribute('aria-pressed'), 'true'); await tap('[data-key="room:ha:light"][data-val="fodem"]'); await tap('[data-key="room:ha:via"][data-val="fodem"]'); await tap('[data-act="hadraw"]');
    p = (await h.plan()).home; assert(p.pipes.every(c => c.wires && c.size && c.runs.every(r => r.on !== 'aljzat'))); assert.strictEqual(p.pipes.filter(c => c.a === 'e').length, new Set(p.fittings.map(f => f.circuit).filter(Boolean)).size, 'körönként egy cső'); await tidy(page, 'födémben');

    assert.strictEqual(await page.locator('.hp-bundle.hp-in text').textContent(), p.pipes.filter(c => c.a === 'e').length + ' cső', 'az elosztónál látszik, hány cső érkezik'); assert(await page.locator('.hp-lane').count() > 0, 'az együtt futó csövek egymás mellett látszanak');
    const full = await h.plan(); await open(); assert(new RegExp('A mostani ' + full.home.pipes.length + ' cső helyett').test(await sum())); assert.strictEqual(await page.locator('[data-act="haredo"]').getAttribute('aria-checked'), 'true'); await tap('[data-act="haredo"]'); assert(/Minden be van kötve/.test(await sum())); await tap('[data-key="room:ha:light"][data-val="fal"]'); await tap('[data-act="haredo"]'); assert.strictEqual(await page.locator('[data-pipe] .hp-line, .hp-tag, .hp-bundle').count(), 0, 'a régi cső nem látszik az új alatt'); assert(await page.locator('.ha-ghost .hp-line').count() > 0); await tidy(page, 'újrahúzás'); assert.deepStrictEqual(await h.plan(), full); await tap('[data-act="hadraw"]');
    p = (await h.plan()).home; assert(!p.pipes.some(c => full.home.pipes.some(o => o.id === c.id))); assert.deepStrictEqual(p.fittings.filter(f => f.kind !== 'doboz').map(f => [f.id, f.circuit]), full.home.fittings.map(f => [f.id, f.circuit]), 'a körök maradnak'); await h.act('undo'); await h.settle(); assert.deepStrictEqual(await h.plan(), full);
  });
  // Szilveszter 11 fotója, 2026-12-24: felújítás, falban a mennyezet alatt, a dobozolás egy koppintással átállítható
  for (const [label, device] of ALL) await t('felújítási csövezés, ' + label + ': Munka és Kötődobozok választó; dobozok a rajzon; a választás megmarad; vissza az új építésre', device, 'lakas1f', async (h, page) => {
    const x = AFLAT(); x.rooms[2].height = 2700; await h.put(x); await h.tab('Lakás'); await villany(h, page); const start = await h.plan(), tap = async s => { const l = page.locator(s).first(); await l.scrollIntoViewIfNeeded(); await h.press(l); await h.settle(); }, sum = () => page.locator('.ha-sum').innerText(), open = async () => { await tap('[data-tool="cso"]'); await tap('.ha-open'); }, seg = (k, v) => '[data-key="room:ha:' + k + '"][data-val="' + v + '"]', on = async (k, v) => await page.locator(seg(k, v)).getAttribute('aria-pressed') === 'true';
    await open(); assert(await on('ring', 'fel')); assert(await on('boxes', 'szoba'), 'alapból szobánként egy doboz'); assert(/3 új kötődoboz|2 új kötődoboz/.test(await sum()), await sum()); const n1 = async () => +/(\d+) cső indul/.exec(await sum())[1]; assert(await n1() < 3, 'közös csővel kevesebb indul'); await tap('[data-act="hamore"]'); await tap(seg('join', 'kulon')); await tap('[data-act="hamore"]'); const one = await n1(); assert.strictEqual(one, 3, 'szobánként egy cső'); await tidy(page, 'szobánként'); assert(/1 új dugalj a kapcsolók alá/.test(await sum())); await tap('[data-act="haunder"]'); assert(!/új dugalj/.test(await sum())); await tap('[data-act="hamore"]'); assert(await on('fork', 'kulon')); assert(await on('line', 'kulon'), 'alapból minden dugaljhoz külön cső'); for (const [k, v] of [['pass', 'nem'], ['pass', 'at'], ['line', 'kulon'], ['line', 'lanc'], ['fork', 'doboz'], ['fork', 'mind'], ['fork', 'kulon']]) { await tap(seg(k, v)); assert(await on(k, v)); assert(await page.locator(seg(k, v)).locator('span').evaluate(e => e.scrollWidth <= e.clientWidth), 'kifér: ' + v); } await tap(seg('fork', 'mind')); assert.strictEqual(await page.locator(seg('line', 'lanc')).count(), 0, 'dugaljanként doboznál nincs mit választani'); await tidy(page, 'dugaljanként doboz'); await tap(seg('fork', 'kulon')); await tidy(page, 'átmenet és felfűzés'); await tap('[data-act="hamore"]'); await tap(seg('ring', 'uj')); assert.strictEqual(await page.locator(seg('boxes', 'ag')).count(), 0); await tap(seg('ring', 'fel')); await tap(seg('boxes', 'ag')); assert(await on('boxes', 'ag')); assert.strictEqual(await page.locator(seg('via', 'fal')).count(), 0); const many = +/(\d+) új kötődoboz/.exec(await sum())[1]; assert(many >= 4, await sum()); assert.strictEqual(await page.locator('.ha-ghost .hp-line.hp-aljzat').count(), 0);
    for (const [k, v] of [['ring', 'uj'], ['ring', 'fel'], ['boxes', 'szoba'], ['boxes', 'ag'], ['boxes', 'kor']]) { const l = page.locator(seg(k, v)); await l.scrollIntoViewIfNeeded(); assert((await l.boundingBox()).height >= 43.9); assert(await l.locator('span').evaluate(e => e.scrollWidth <= e.clientWidth), 'a felirat kifér: ' + v); } await tidy(page, 'felújítás');
    await tap(seg('boxes', 'kor')); assert(!new RegExp('^' + many + ' új').test(await sum()), await sum()); await tidy(page, 'körönként egy doboz'); await tap(seg('boxes', 'ag')); await tap('[data-act="hamore"]'); await tap(seg('trunk', 'szoba')); await tidy(page, 'szobánként egy cső'); await tap(seg('trunk', 'kor')); assert.deepStrictEqual(await h.plan(), start, 'az előnézet nem ment'); await tap('[data-act="hadraw"]');
    const p = await h.plan(); assert.strictEqual(p.home.fittings.filter(f => f.kind === 'doboz').length, many); assert(p.home.pipes.every(c => c.size && c.wires && c.runs.every(r => r.on !== 'aljzat'))); await tidy(page, 'kész'); await h.act('undo'); await h.settle(); assert.deepStrictEqual(await h.plan(), start, 'egy visszavonás'); await h.act('redo'); await h.settle(); assert.deepStrictEqual(await h.plan(), p);
    await page.reload(); await page.waitForSelector('.tabbar'); if (!await page.locator('.home-plan').count()) await h.tab('Lakás'); await villany(h, page); await open(); assert(await on('ring', 'fel')); assert(await on('boxes', 'ag')); await tap(seg('ring', 'uj')); assert(await on('via', 'aljzat')); assert(await on('light', 'fodem')); await tap('[data-act="hadraw"]'); assert(!(await h.plan()).home.fittings.some(f => f.kind === 'doboz'), 'az új építés szerint doboz nélkül');
  });
  // Szilveszter, 2026-12-25: „Nem működik az ajtótól a 30 centis sáv, hogy … ha húzom a kurzort, akkor oda rakja le.” A kész házon, ott, ahol az ajtótól messzebb engedi el
  for (const [label, device] of [['fekvő iPad', PRO3], ['gép', DESKTOP]]) for (const mode of ['alaprajz', '3D']) await t('kapcsoló az ajtónál, ' + label + ', ' + mode + ': a közelébe húzva magától 30 cm-re áll, a dugaljával együtt, már húzás közben; messzebb szabadon tehető', device, 'lakas1f', async (h, page) => {
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('et.settings')) || {}; s.rules = { ...s.rules, underSwitch: 'igen', doorSwitch: 30 }; localStorage.setItem('et.settings', JSON.stringify(s)); });
    await page.reload(); await page.waitForSelector('.tabbar'); const x = await page.evaluate(() => ET.HOUSES[0].home()), n = x.rooms.find(r => r.name === 'Háló'), o = n.openings.find(q => q.type === 'ajto'); // az ajtó a fal 2,00–2,90 m-én; jobbra a sarok miatt nincs hely
    x.fittings = [['k', 'kapcsolo', 1100], ['d', 'dugalj', 300]].map(([id, kind, height]) => ({ id, kind, room: n.id, name: '', circuit: null, on: 'fal', wall: o.wall, at: 400, height }));
    const at = async () => (await h.plan()).home.fittings.map(f => f.at), kind = label === 'gép' ? null : 'toll'; let c = null;
    const drag = async (p, q, mid) => { if (c) { await c.down(kind, p); await c.to(kind, q, 10); await rest(page); if (mid) await mid(); await c.up(kind); await c.rest(); } else { await page.mouse.move(...p); await page.mouse.down(); await page.waitForTimeout(500); await page.mouse.move(...q, { steps: 10 }); await rest(page); if (mid) await mid(); await page.mouse.up(); } await h.settle(); };
    if (mode === '3D') {
      const g = await edit3(h, page, true, x), go = async (v, mid) => { const p = await g.at('k'), now = (await at())[0], [dx, dy] = await g.go('k', now - v); await drag(p, [p[0] + dx, p[1] + dy], mid); await g.settle(); };
      if (kind) c = await pencil(page); else { await page.mouse.click(...await g.at('k')); await g.settle(); }
      await go(1400); assert.deepStrictEqual(await at(), [1700, 1700]); await go(700); assert((await at())[0] < 1200, JSON.stringify(await at())); return;
    }
    await h.put(x); await h.tab('Lakás'); await villany(h, page); const g = await pen(h, page, device), w = await page.evaluate(([r, id, q]) => { const l = ET.homeLayout(q.rooms, q.links), i = l.rooms.find(q => q.room.id === r), v = i.shape.walls.find(q => q.id === id); return [i.x + v.from.x, i.y + v.from.y, v.dir.x, v.dir.y, v.inside.x, v.inside.y]; }, [n.id, o.wall, x]); if (kind) c = await pencil(page);
    const spot = (v, k = 20) => g.at(w[0] + w[2] * v + w[4] * k, w[1] + w[3] * v + w[5] * k), hold = async (a, b) => { await drag(await spot(a), await spot(b)); };
    await hold(400, 1400); assert.deepStrictEqual(await at(), [1700, 1700]); await hold(1700, 2800); assert.deepStrictEqual(await at(), [1700, 1700], 'a sarok felé is az ajtó jó oldalán marad'); await hold(1700, 700); assert((await at())[0] < 1200, JSON.stringify(await at()));
    // új kapcsoló ugyanígy
    await g.tool('kapcsolo'); const p = await spot(3060); if (c) { await c.tap('toll', p); await h.settle(); } else await g.tap(p); const l = (await fits(h)).filter(f => f.kind === 'kapcsolo'); assert.deepStrictEqual([l.length, l[1].at], [2, 1700]);
  });
  // Szilveszter, 2026-12-25: „ha adott egy keskeny folyosó, akkor is jelezze, meg húzzon a folyosónak a közepére a kurzor, hogy oda rakjam a lámpát”
  for (const [label, device] of ALL) await t('lámpa a folyosón, ' + label + ': letéve és húzva is a középvonalra áll, húzás közben jelzi, a hosszának a közepén is', device, 'lakas1f', async (h, page) => {
    const x = await page.evaluate(() => ET.HOUSES[0].home()), n = x.rooms.find(r => r.name === 'Közlekedő'); await h.put(x); await h.tab('Lakás'); await villany(h, page); const g = await pen(h, page, device), lamp = async () => { const f = (await fits(h)).pop(); return [f.room, f.on, f.y]; };
    const c = await page.evaluate(([id, q]) => { const i = ET.homeLayout(q.rooms, q.links).rooms.find(z => z.room.id === id); return [i.x, i.y]; }, [n.id, x]), spot = (u, v) => g.at(c[0] + u, c[1] + v);
    await g.tool('lampa'); await g.tap(await spot(1500, 400)); assert.deepStrictEqual(await lamp(), [n.id, 'mennyezet', 700]); if (await h.sheet()) await g.close(); await g.tool('select');
    let said = '', lines = 0; const f = (await fits(h)).pop(); await g.drag(await spot(f.x, 700), await spot(3230, 1000), async () => { await rest(page); said = await g.say(); lines = await page.locator('.hd-ink .snap').count(); }, 480);
    assert.deepStrictEqual(await lamp(), [n.id, 'mennyezet', 700]); assert.strictEqual((await fits(h)).pop().x, 3250); assert(/a helyiség közepén/.test(said), said); assert(lines >= 2, String(lines));
  });
  await t('lámpa a folyosón, fekvő iPad, 3D: húzva a középvonalra áll, és jelzi', PRO3, 'lakas1f', async (h, page) => {
    const x = await page.evaluate(() => ET.HOUSES[0].home()), n = x.rooms.find(r => r.name === 'Közlekedő'); x.fittings = [{ id: 'l', kind: 'lampa', room: n.id, on: 'mennyezet', x: 1500, y: 400, name: '', circuit: null }];
    const g = await edit3(h, page, true, x), c = await pencil(page), p = await g.at('l'), [dx, dy] = await g.go('l', 1000); await c.down('toll', p); await c.to('toll', [p[0] + dx, p[1] + dy], 10); await rest(page); const tip = await g.tip(), line = await page.locator('.h3-snap').first().getAttribute('d').catch(() => null); await c.up('toll'); await g.settle();
    const f = await g.fit('l'); assert.deepStrictEqual([f.on, f.y], ['mennyezet', 700]); assert(/középvonalon/.test(tip.text), JSON.stringify(tip)); assert(line === null || line);
  });
  // Szilveszter, 2026-12-25: megnyitáskor választható, mit csinál; van egy kész ház, amibe csak a villanyt kell berajzolni
  for (const [label, device] of ALL) await t('kezdőoldal, ' + label + ': ház, szekrény vagy korábbi terv; a kész házba rögtön rajzolható a villany; a terv ott folytatódik, ahol abbamaradt', device, 'lakas1f', async (h, page) => {
    const home = async () => { await page.evaluate(() => { location.hash = '#/'; }); await page.waitForSelector('.starts'); await h.settle(); }, go = async s => { const b = page.locator(s); await b.scrollIntoViewIfNeeded(); assert((await b.boundingBox()).height >= 43.9); await h.press(b); await h.settle(); };
    await home(); assert.strictEqual(await page.locator('h1').innerText(), 'Mit szeretnél csinálni?'); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepStrictEqual(await page.locator('.start h2').allInnerTexts(), ['Ház, lakás tervezése', 'Elosztószekrény tervezése']);
    await go('[data-full="haz4"]'); assert(/lakas$/.test(page.url())); const full = (await h.plan()).home; assert(full.fittings.length > 30 && !full.pipes, 'berendezett ház'); await home(); await go('[data-house="haz4"]'); assert(/lakas$/.test(page.url())); assert.strictEqual((await h.plan()).home.rooms.length, 10); assert(await page.locator('.home-plan').count()); await villany(h, page); await page.locator('[data-tool="cso"]').waitFor();
    await home(); await go('.pitem a >> nth=0'); assert(/lakas$/.test(page.url()), 'a Lakás lapon folytatódik'); await home(); await go('[data-house="ures"]'); assert(/lakas$/.test(page.url())); assert(!(await h.plan()).home); await home(); await go('[data-tpl="lakas1f"]'); assert(/szekreny$/.test(page.url()));
  });
  // Szilveszter alapterve, 2026-12-24: minden kapcsoló alá dugalj, egy függőlegesben
  for (const [label, device] of ALL) await t('dugalj a letett kapcsoló alatt, ' + label + ': egy lépésben kerül be; a Beállításokban kikapcsolható', device, 'lakas1f', async (h, page) => {
    const x = AFLAT(); x.fittings = []; await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('et.settings')) || {}; s.rules = { ...s.rules, underSwitch: 'igen' }; localStorage.setItem('et.settings', JSON.stringify(s)); }); await page.reload(); await h.put(x); await h.tab('Lakás'); const g = await pen(h, page, device); await villany(h, page); const start = await h.plan();
    await g.tool('kapcsolo'); await g.tap(await g.at(2500, 10)); await h.settle(); const f = (await h.plan()).home.fittings; assert.deepStrictEqual(f.map(q => [q.kind, q.wall, q.height]), [['kapcsolo', 'a1', 1100], ['dugalj', 'a1', 300]]); assert.strictEqual(f[0].at, f[1].at); assert((await toastOf(page)).includes('Alá egy dugalj is került')); await tidy(page, 'kapcsoló és dugalj'); await h.act('undo'); await h.settle(); assert.deepStrictEqual(await h.plan(), start, 'egy visszavonás');
    // lerakás után a kettő egyben mozog, a dugaljat fogva és másik falra is; közben mindkettő látszik
    await h.act('redo'); await h.settle(); if (await h.sheet()) await g.close(); await g.tool('select'); const both = await h.plan(), spot = id => page.evaluate(id => { const b = document.querySelector('.labels [data-ft="' + id + '"] > g').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, id), where = async () => (await h.plan()).home.fittings.map(q => [q.wall, q.at, q.height]);
    if (/kis|fektetett/.test(label)) return; // ott az egész lakás 40 képpont széles, a húzás célja nem választható el
    for (const [k, to] of [[1, [1500, 10]], [0, [3300, 10]], [1, [3990, 1500]]]) { const had = await where(); await g.drag(await spot(f[k].id), await g.at(...to), async () => assert.strictEqual(await page.locator('.hd-ink .hf-sym').count(), 2, 'húzás közben mindkettő látszik'), 650); const now = await where(); assert.notDeepStrictEqual(now, had); assert.strictEqual(now[0][0], now[1][0]); assert.strictEqual(now[0][1], now[1][1]); assert.deepStrictEqual(now.map(q => q[2]), [1100, 300]); if (await h.sheet()) await g.close(); }
    assert.strictEqual((await where())[0][0], 'a2'); await h.act('undo'); await h.act('undo'); await h.act('undo'); await h.settle(); assert.deepStrictEqual(await h.plan(), both, 'egy húzás egy lépés');
    await page.evaluate(() => { location.hash = '#/beallitasok'; }); await h.settle(); const no = page.locator('[data-key="set:rules.underSwitch"][data-val="nem"]'); await no.scrollIntoViewIfNeeded(); await h.press(no); await h.settle(); assert.strictEqual(await no.getAttribute('aria-pressed'), 'true');
  });
  // Szilveszter, 2026-12-24: amit egy ablaknál, ajtónál vagy a belmagasságnál megad, menjen át a többire is
  for (const [label, device] of ALL) await t('egy beírt méret átmegy a többire, ' + label + ': belmagasság és ablak; „Csak ennél” visszaveszi; egy visszavonás; a Beállításokban kikapcsolható', device, 'lakas1f', async (h, page) => {
    const x = AFLAT(); x.rooms.forEach(r => { r.height = null; r.openings.forEach(o => { o.height = null; }); }); x.rooms[0].openings.push({ id: 'zz1', type: 'ablak', wall: x.rooms[0].walls[3].id, left: 300, width: 900, height: null, sill: null }, { id: 'zz2', type: 'ablak', wall: x.rooms[0].walls[3].id, left: 1500, width: 900, height: null, sill: null });
    await h.put(x); await h.tab('Lakás'); const start = await h.plan(), ops = async () => Object.fromEntries((await h.plan()).home.rooms.flatMap(r => r.openings).map(o => [o.id, [o.height, o.sill]])), type = async (key, v) => { const i = page.locator('#sheet [data-key="' + key + '"]').first(); await i.scrollIntoViewIfNeeded(); await i.fill(v); await i.blur(); await h.settle(); };
    await page.evaluate(id => { const b = document.createElement('button'); b.id = 'zzgo'; b.dataset.act = 'op'; b.dataset.room = id; b.dataset.id = 'zz1'; b.style.cssText = 'position:fixed;left:50%;top:50%;z-index:99;width:50px;height:50px'; document.querySelector('.home-plan').parentNode.appendChild(b); b.click(); b.remove(); }, x.rooms[0].id); await h.settle();
    await type('room:op:height', '1,50'); assert.deepStrictEqual((await ops()).zz2, [1500, null]); assert(/1 másik ablak is megkapta: magasság 1,50/.test(await page.locator('.offer.same').innerText())); const b = await page.locator('[data-act="sameoff"]').boundingBox(); assert(b.height >= 43.9); await tidy(page, 'átvett méret');
    await type('room:op:sill', '0,90'); assert.deepStrictEqual((await ops()).zz2, [1500, 900]); await h.act('sameoff'); await h.settle(); assert.deepStrictEqual((await ops()).zz2, [1500, null]); assert.deepStrictEqual((await ops()).zz1, [1500, 900]); assert.strictEqual(await page.locator('.offer.same').count(), 0);
    await h.act('undo'); await h.act('undo'); await h.act('undo'); await h.settle(); assert.deepStrictEqual(await h.plan(), start, 'az átvétel a beírással együtt egy lépés');
    await page.evaluate(() => { location.hash = '#/beallitasok'; }); await h.settle(); const no = page.locator('[data-key="set:rules.sameSizes"][data-val="nem"]'); await no.scrollIntoViewIfNeeded(); await h.press(no); await h.settle(); assert.strictEqual(await no.getAttribute('aria-pressed'), 'true'); await page.goBack(); await page.waitForSelector('.tabbar'); if (!await page.locator('.home-plan').count()) await h.tab('Lakás');
    await page.evaluate(id => { const b = document.createElement('button'); b.dataset.act = 'op'; b.dataset.room = id; b.dataset.id = 'zz1'; document.querySelector('.home-plan').parentNode.appendChild(b); b.click(); b.remove(); }, x.rooms[0].id); await h.settle(); await type('room:op:height', '1,40'); assert.deepStrictEqual(await ops().then(o => [o.zz1, o.zz2]), [[1400, null], [null, null]], 'kikapcsolva csak annál az egynél');
  });
  for (const [label, device] of ALL) await t('kapcsoló és lámpa párosítása, ' + label + ': a lapjáról indul, koppintás be és ki, új pár, betűjel a rajzon, lista a Körök lapon', device, 'lakas1f', async (h, page) => {
    const x = AFLAT(); x.rooms[2].height = 2700; await h.put(x); await h.tab('Lakás'); const g = await pen(h, page, device); await villany(h, page); const at = { k: [2200, 0], l: [2500, 4100], d1: [4000, 6100] }, hit = async k => g.tap(await g.at(...at[k])), pairs = async () => Object.fromEntries((await h.plan()).home.fittings.filter(f => f.pair).map(f => [f.id, f.pair]));
    const start = await h.plan(); await hit('l'); if (!await page.locator('[data-act="hqstart"]').count()) await h.act('whole'); const row = page.locator('[data-act="hqstart"]'); await row.scrollIntoViewIfNeeded(); assert((await row.boundingBox()).height >= 43.9); await tidy(page, 'lap'); await h.press(row); await h.settle(); assert.deepStrictEqual(await pairs(), { l: 1 }); assert(!await h.sheet()); assert(/^A Koppints a kapcsolókra .*0 kapcsoló · 1 lámpa$/.test(await g.say()), await g.say());
    await hit('k'); assert.deepStrictEqual(await pairs(), { l: 1, k: 1 }); await hit('d1'); assert((await toastOf(page)).includes('Csak kapcsoló és lámpa')); await hit('k'); assert.deepStrictEqual(await pairs(), { l: 1 }, 'újra koppintva kikerül'); await h.act('undo'); assert.deepStrictEqual(await pairs(), { l: 1, k: 1 }); await tidy(page, 'párosítás');
    await h.act('hqnext'); assert(/^B /.test(await g.say())); await hit('k'); assert.deepStrictEqual(await pairs(), { l: 1, k: 2 }); await h.act('undo'); await h.act('hqdone'); assert.strictEqual(await page.locator('.hd-tools [aria-checked="true"]').getAttribute('data-tool'), 'select'); assert.deepStrictEqual(await page.locator('.hq-mark text').allTextContents(), ['A', 'A']); await tidy(page, 'kész');
    await h.act('hclist'); const l = page.locator('.hq-list .hc-main'); await l.scrollIntoViewIfNeeded(); assert(/A.*1 kapcsoló · 1 lámpa/s.test(await l.innerText())); await tidy(page, 'lista'); await h.press(l); await h.settle(); assert(/1 kapcsoló · 1 lámpa$/.test(await g.say())); await h.act('hqdone'); await h.act('undo'); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start);
  });

  // ---- Vezeték húzása pontról pontra (js/home-pull-ui.js) ----
  // Egy szoba: elosztó, kötődoboz, három dugalj, kapcsoló, lámpa; minden cső a dobozból indul
  const PULLROOM = () => {
    const W = (id, kind, at, height, wall = 'a1') => ({ id, kind, room: 'a', name: '', circuit: null, on: 'fal', wall, at, height, ...(kind === 'dugalj' && { count: 1 }) }), top = (wall, at) => ({ id: 'q' + wall + at, room: 'a', wall, at, height: 2400 });
    const fal = (id, a, b, ...pts) => ({ id, a, b, runs: [{ on: 'fal', pts: pts.map((q, i) => ({ ...top(...q), id: id + i })) }] });
    return { rooms: [AROOM('a', 'Nappali', 0, 0, 6000, 4000, [])], fittings: [W('e', 'eloszto', 600, 1500), W('bx', 'doboz', 2600, 2400), W('d1', 'dugalj', 4600, 300), W('k', 'kapcsolo', 3600, 1100), W('d2', 'dugalj', 1500, 300, 'a2'), W('d3', 'dugalj', 3000, 300, 'a2'), { id: 'l', kind: 'lampa', room: 'a', name: '', circuit: null, on: 'mennyezet', x: 2600, y: 2200 }],
      pipes: [fal('pe', 'e', 'bx', ['a1', 600]), fal('p1', 'bx', 'd1', ['a1', 4600]), fal('pk', 'bx', 'k', ['a1', 3600]), fal('p2', 'bx', 'd2', ['a1', 5900], ['a2', 1500]), fal('p3', 'bx', 'd3', ['a1', 5800], ['a2', 3000]), { id: 'pl', a: 'bx', b: 'l', runs: [{ on: 'fodem', pts: [] }] }] };
  };
  for (const [label, device] of ALL) await t('vezeték húzása, ' + label + ': két koppintás vagy végighúzva; egy dobozon három kör, csak az elsőt kell kötni; egy húzás egy visszavonás; törlés', device, 'lakas1f', async (h, page) => {
    const pic = async n => process.env.KEPEK && page.screenshot({ path: process.env.KEPEK + '/' + label.replace(/\W+/g, '-') + '-' + n + '.png' });
    await h.put(PULLROOM()); await h.tab('Lakás'); const g = await pen(h, page, device), AT = { e: [600, 0], bx: [2600, 0], d1: [4600, 0], k: [3600, 0], d2: [6000, 1500], d3: [6000, 3000], l: [2600, 2200] }, tap = async sel => { const l = page.locator(sel).first(); await l.scrollIntoViewIfNeeded(); await h.press(l); await h.settle(); }, hit = async id => g.tap(await g.at(...AT[id])), H = async () => (await h.plan()).home, n = async id => ((await H()).pipes.find(c => c.id === id).wires || []).reduce((s, w) => s + w.n, 0);
    await villany(h, page); await g.tool('vezetek'); const start = await h.plan(); await tidy(page, 'eszköz'); await hit('e'); assert(/^Innen: /.test(await g.say()), await g.say()); assert.deepStrictEqual(await h.plan(), start);
    // kör nélkül megkérdezi, melyik köré
    await hit('d1'); assert.strictEqual(await page.locator('[data-act="hvring"]').count(), await page.evaluate(() => ET.circuits(JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2]))).length)); await tidy(page, 'kör választása'); await pic('kor'); await tap('[data-act="hvring"] >> nth=0'); assert.deepStrictEqual([await n('pe'), await n('p1')], [3, 3]); assert.strictEqual((await H()).pulls.length, 1); assert(/Behúzva: /.test(await g.say()), await g.say()); await pic('huzva'); await tidy(page, 'behúzva');
    assert.strictEqual(await page.locator('.hp-pipes .hv-on').count(), 2); await h.act('undo'); assert.deepStrictEqual(await h.plan(), start, 'egy húzás egy visszavonás'); await h.act('redo'); if (await page.evaluate(() => HomePull.start())) await h.act('hvdone');
    if (label === 'kis telefon') return; // ott a szoba 130 képpont széles, a végighúzás pontjai nem választhatók el
    // végighúzva, a dobozon át
    for (const [i, id] of [[1, 'd2'], [2, 'd3']]) { await g.drag(await g.at(...AT.e), await g.at(...AT[id])); assert(await page.locator('[data-act="hvring"]').count(), 'kör választása ' + id); await tap('[data-act="hvring"] >> nth=' + i); await h.act('hvdone'); }
    assert.deepStrictEqual([await n('pe'), await n('p2'), await n('p3')], [9, 3, 3]); await hit('k'); await hit('l'); await tap('[data-act="hvring"] >> nth=0'); await h.act('hvdone'); assert.deepStrictEqual([await n('pe'), await n('pk'), await n('pl')], [9, 2, 3]); await pic('mind'); if (await page.locator('[data-act="hvdrop"]').count()) await h.act('hvdone');
    // a doboz lapja: az első kör itt van kötve, a másik kettő csak átmegy
    await tap('[data-tool="select"]'); await hit('bx'); if (!await page.locator('[data-act="bxopen"]').count()) await h.act('whole'); await tap('[data-act="bxopen"]'); await tidy(page, 'doboz'); await pic('doboz'); assert.strictEqual(await page.locator('.bx-knot').count(), 0, 'magától nem köt'); assert(/^1 /.test(await page.locator('.bx-here').innerText())); assert.strictEqual(await page.locator('.bx-thru').count(), 0); assert.strictEqual(await page.locator('.bx-via').count(), 0, 'az átmenő csukva');
    { const loose = await page.locator('.bx-core').count(), one = side => page.locator('.bx-' + side + ' .bx-core', { hasText: 'Nulla' }).first(), was = await h.plan(); assert(new RegExp('Még ' + loose + ' ér vár kötésre').test(await page.locator('.bx-foot').innerText()), await page.locator('.bx-foot').innerText()); for (const side of ['in', 'out']) { await one(side).scrollIntoViewIfNeeded(); await h.press(one(side)); await h.settle(); } assert.strictEqual(await page.locator('.bx-knot').innerText(), '3', 'két koppintás, az elágazás egy kötés'); await tidy(page, 'kötve'); await pic('doboz-kotve'); await tap('.bx-foot .btn.primary'); await h.act('undo'); assert.deepStrictEqual(await h.plan(), was); if (!await page.locator('[data-act="bxopen"]').count()) { await hit('bx'); if (!await page.locator('[data-act="bxopen"]').count()) await h.act('whole'); } await tap('[data-act="bxopen"]'); }
    await tap('[data-act="bxvia"]'); await tidy(page, 'átmenők'); assert.strictEqual(await page.locator('.bx-via .hc-row').count(), 3);
    await tap('[data-act="bxcut"] >> nth=1'); assert.strictEqual(await page.locator('.bx-via .hc-row').count(), 2); assert(await page.locator('.bx-thru').count() >= 6); await tidy(page, 'kötés itt'); await pic('kotes-itt');
    // törlés a lapról
    await tap('.bx-foot .btn.primary'); await h.ready(); await g.tool('vezetek'); await hit('e'); await hit('d2'); assert.strictEqual((await H()).pulls.length, 4, 'a meglévőt kijelöli'); await h.act('hvdrop'); assert.deepStrictEqual([await n('pe'), await n('p2')], [6, 0]); await h.act('undo'); assert.strictEqual(await n('p2'), 3);
  });
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('vezeték húzása 3D-ben, ' + label + ': két koppintás, végighúzva, hiányzó cső', device, 'lakas1f', async (h, page) => {
    const x = PULLROOM(); x.pipes = x.pipes.filter(c => c.id !== 'p2'); await h.put(x); await h.tab('Lakás'); const id = await page.evaluate(() => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)), c = ET.circuits(p)[0].dev.id; p.home.fittings.forEach(f => { if (f.kind !== 'eloszto' && f.kind !== 'doboz') f.circuit = c; }); localStorage.setItem(k, JSON.stringify(p)); return c; }); await page.reload(); await page.waitForSelector('.tabbar');
    await open3(h, page); await h.press(page.locator('[data-h3="wire"]')); await rest(page); const at = async id => page.evaluate(id => { const v = Home3D.view(), b = document.querySelector('.h3-view canvas').getBoundingClientRect(), f = v.model.fittings.find(q => q.id === id), q = v.spot(f.x, f.y, f.z); return [b.left + q[0], b.top + q[1]]; }, id), H = async () => (await h.plan()).home, say = () => page.locator('.h3-wire p').innerText();
    const tap = async id => { const p = await at(id); await page.touchscreen.tap(...p); await rest(page); }; await tap('e'); assert(/^Innen: /.test(await say()), await say()); await tap('d1'); assert.strictEqual((await H()).pulls.length, 1); assert.strictEqual((await H()).pulls[0].circuit, id); assert(/Behúzva: /.test(await say()), await say()); if (process.env.KEPEK) await page.screenshot({ path: process.env.KEPEK + '/3d-' + label + '.png' });
    await h.press(page.locator('.h3-wire [data-h3d="end"]')); await rest(page); await h.press(page.locator('[data-h3="wire"]')); await rest(page); const c = await pencil(page), a = await at('e'), b = await at('l'); await c.down('toll', a); for (let i = 1; i <= 5; i++) await c.to('toll', a.map((v, j) => v + (b[j] - v) * i / 5)); await c.up('toll'); await c.rest(); await rest(page); assert.deepStrictEqual((await H()).pulls.map(u => u.a + u.b), ['ed1', 'el'], await say());
    await h.press(page.locator('.h3-wire [data-h3d="end"]')); await rest(page); await h.press(page.locator('[data-h3="wire"]')); await rest(page); const was = await h.plan(); await tap('e'); await tap('d2'); assert(/Itt hiányzik/.test(await say()), await say()); assert.deepStrictEqual(await h.plan(), was);
  });

  // Szilveszter iPades képei, 2026-12-28: a kapcsoló a dugaljhoz menő csövön ül; a sáv felcsúszott a szobagombokra; a lámpa lapján egymásra csúsztak a sorok
  for (const [label, device] of [['fekvő iPad', { ...PRO, viewport: { width: 1288, height: 833 } }], ['iPad', IPAD], ['telefon', PHONE]]) await t('vezeték az elosztóból a csövön ülő kapcsolóba, ' + label + ': csak fázis, 3D-ben; a sáv a helyén van; a lámpa lapja olvasható', device, 'lakas1f', async (h, page) => {
    const x = PULLROOM(); x.fittings.find(f => f.id === 'k').at = 4600; x.pipes = x.pipes.filter(c => c.id !== 'pk'); await h.put(x); await h.tab('Lakás'); await page.evaluate(() => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)), c = ET.circuits(p)[0].dev.id; p.home.fittings.forEach(f => { if (f.kind !== 'eloszto' && f.kind !== 'doboz') f.circuit = c; }); localStorage.setItem(k, JSON.stringify(p)); }); await page.reload(); await page.waitForSelector('.tabbar');
    const pic = async n => process.env.KEPEK && page.screenshot({ path: process.env.KEPEK + '/k-' + label.replace(/\W+/g, '-') + '-' + n + '.png' }), box = sel => page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }, sel), H = async () => (await h.plan()).home, say = () => page.locator('.h3-wire p').innerText();
    await open3(h, page); const canvas = await box('.h3-view canvas'), inPlace = async () => { const w = await box('.h3-wire'), c = await box('.h3-view canvas'), top = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.h3-top button')].filter(b => b.offsetWidth).map(b => b.getBoundingClientRect().bottom))); assert(w[1] >= top - 1, 'a sáv a gombok alatt: ' + w + ' ' + top); assert(w[3] <= c[1] + 1, 'a sáv nem lóg a képre: ' + w + ' ' + c); };
    await h.press(page.locator('[data-h3="wire"]')); await rest(page); await inPlace(); await h.press(page.locator('.h3-wire [data-v="L"]')); await rest(page); assert.strictEqual(await page.locator('.h3-wire [data-v="L"]').getAttribute('aria-pressed'), 'true'); await inPlace();
    const tap = async id => { const p = await page.evaluate(id => { const v = Home3D.view(), b = document.querySelector('.h3-view canvas').getBoundingClientRect(), f = v.model.fittings.find(q => q.id === id), q = v.spot(f.x, f.y, f.z); return [b.left + q[0], b.top + q[1]]; }, id); await page.touchscreen.tap(...p); await rest(page); };
    await tap('e'); await inPlace(); await tap('k'); assert(/^Behúzva: .*fázis/.test(await say()), await say()); await inPlace(); await pic('fazis'); const u = (await H()).pulls; assert.deepStrictEqual(u.map(q => [q.a, q.b, q.kinds]), [['e', 'k', ['L']]]); assert.deepStrictEqual((await H()).pipes.filter(c => c.wires).map(c => c.wires.map(w => w.n)), [[1], [1]]); assert((await H()).pipes.some(c => c.a === 'k' && c.b === 'd1'));
    // onnan a lámpába: a program a kapcsolt fázist ajánlja; a kapcsolóra újra rákoppintva is onnan indul; a már bent lévőt kiírja; a kézi választás él
    const on = () => page.locator('.h3-wire [aria-pressed="true"]').evaluateAll(l => l.map(b => b.dataset.v)), kinds = async () => (await H()).pulls.map(q => q.b + ':' + q.kinds); assert.deepStrictEqual(await on(), ['K']); await tap('k'); assert(/^Innen: Egypólusú/.test(await say()), await say()); await tap('l'); assert(/^Behúzva: .*kapcsolt fázis/.test(await say()), await say()); assert.deepStrictEqual(await kinds(), ['k:L', 'l:K']); await inPlace(); await pic('kapcsolt');
    await tap('k'); assert(/^Ez már be van húzva: /.test(await say()), await say()); assert.strictEqual((await H()).pulls.length, 2); await h.press(page.locator('.h3-wire [data-v="J"]')); await rest(page); assert.deepStrictEqual(await on(), ['J']); await h.press(page.locator('.h3-wire [data-v="K"]')); await rest(page); assert.deepStrictEqual(await on(), ['K']); await h.act('undo'); await rest(page); assert.deepStrictEqual(await kinds(), ['k:L']); assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('.h3-view')).userSelect), 'none');
    await h.press(page.locator('.h3-wire [data-h3d="end"]')); await rest(page); assert(!await page.locator('.h3-wire').isVisible()); assert.deepStrictEqual(await box('.h3-view canvas'), canvas, 'a kép visszatér a helyére');
    await h.press(page.locator('[data-h3="wire"]')); await rest(page); assert.strictEqual(await page.locator('.h3-wire [data-v="L"]').getAttribute('aria-pressed'), 'false', 'most a kapcsolt a választott'); await h.press(page.locator('.h3-wire [data-v="L"]')); await h.press(page.locator('.h3-wire [data-v=""]')); await tap('k'); await tap('l'); assert.strictEqual((await H()).pulls.length, 2, await say()); await inPlace(); await h.press(page.locator('.h3-wire [data-h3d="end"]')); await rest(page);
    // a lámpa lapja
    await tap('l'); if (await page.locator('[data-act="whole"]').count()) await h.act('whole'); await page.locator('.hv-list').scrollIntoViewIfNeeded(); await tidy(page, 'lámpa lapja'); await pic('lampa');
    // a behúzott ér fajtája utólag a lapon
    const row = page.locator('.hv-list .hc-main').first(); await h.press(row); await h.settle(); if (await page.locator('.hv-list .hv-kinds').count() === 0) { await h.press(row); await h.settle(); } const kind = page.locator('.hv-list [data-act="hvkind"][data-v="K"]'); await kind.scrollIntoViewIfNeeded(); await h.press(kind); await h.settle(); assert.deepStrictEqual((await H()).pulls[1].kinds, ['K']); assert(/Kapcsolt fázis/.test(await row.innerText())); await tidy(page, 'fajta a lapon'); await pic('fajta');
    const bad = await page.evaluate(() => { const rect = e => e.getBoundingClientRect(), out = [], S = rect(document.querySelector('#sheet .sheet-body')); document.querySelectorAll('#sheet .hr').forEach(r => { const a = rect(r.querySelector('.hl')), b = r.lastElementChild; if (b.classList.contains('hl')) return; [...b.children].forEach(k => { if (rect(k).width && rect(k).left < a.right - 1 && rect(k).top < a.bottom - 1 && rect(k).bottom > a.top + 1) out.push(r.innerText); }); }); const l = rect(document.querySelector('.hv-list .hc-list')); if (l.width < S.width * .8) out.push('keskeny lista ' + l.width); const kids = [...document.querySelector('#sheet .sheet-body').children].map(rect).filter(r => r.height); kids.forEach((r, i) => { if (i && r.top < kids[i - 1].bottom - 1) out.push('egymáson ' + i); }); return out; }); assert.deepStrictEqual(bad, []);
  });
  // Szilveszter, 2026-12-28 („nem engedi megint behúzni a fázist vagy a játszószálat a kapcsolótól a lámpáig”): az előszobája a mintaházban; a kapcsolt fázis már bent volt, másik eret választva a lámpára újra koppintva semmi nem történt, a világító „Fázis” gomb pedig kikapcsolt
  for (const [label, device] of [['fekvő iPad', { ...PRO, viewport: { width: 1288, height: 833 } }], ['telefon', PHONE]]) await t('vezeték a kapcsolóból a lámpába a mintaház előszobájában, ' + label + ': fázis és játszószál a meglévő mellé, toll, mellékoppintás, vonal a levegőbe', device, 'lakas1f', async (h, page) => {
    const ids = await page.evaluate(() => {
      const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)), H = p.home = ET.HOUSES[0].full(), hall = H.rooms.find(r => r.name === 'Előszoba'), of = x => H.fittings.find(f => f.room === hall.id && f.kind === x).id, c = ET.circuits(p).map(x => x.dev.id), id = { e: of('eloszto'), k: of('kapcsolo'), d: of('dugalj'), l: of('lampa'), b: 'box1' };
      H.fittings.push({ id: 'box1', kind: 'doboz', room: hall.id, on: 'fal', wall: hall.walls[2].id, at: 100, height: 2400, name: '', circuit: null }); [['e', 'b', 32], ['b', 'd', 20], ['b', 'l', 16]].forEach(([a, b, size]) => { ET.addPipe(H, { a: id[a], b: id[b], runs: [{ on: 'fal', pts: [] }].concat(b === 'l' ? { on: 'fodem', pts: [] } : []) }).pipe.size = size; });
      [['e', 'd', 2], ['e', 'k', 0, ['L']], ['k', 'l', 0, ['K']]].forEach(([a, b, ring, kinds]) => { if (!ET.pullWire(p, [id[a], id[b]], c[ring], kinds).ok) throw Error(a + b); }); localStorage.setItem(k, JSON.stringify(p)); return id;
    });
    await page.reload(); await page.waitForSelector('.tabbar'); await h.tab('Lakás'); if (!await page.locator('.h3-view').count()) await open3(h, page); await h.press(page.locator('[data-h3="wire"]')); await rest(page);
    await page.evaluate(id => { const f = Home3D.view().model.fittings.find(q => q.id === id); Home3D.look({ ...Home3D.look(), yaw: 2.75, pit: .75, zoom: 4, pan: [f.x - 6100, f.y - 4200] }); }, ids.l); await rest(page);
    const at = id => page.evaluate(id => { const v = Home3D.view(), b = document.querySelector('.h3-view canvas').getBoundingClientRect(), f = v.model.fittings.find(q => q.id === id), q = v.spot(f.x, f.y, f.z); return [b.left + q[0], b.top + q[1]]; }, ids[id]), tap = async (id, dx = 0) => { const p = await at(id); await page.touchscreen.tap(p[0] + dx, p[1]); await rest(page); }, pick = async k => { await h.press(page.locator('.h3-wire [data-v="' + k + '"]')); await rest(page); };
    const say = () => page.locator('.h3-wire p').innerText(), got = async () => ((await h.plan()).home.pulls || []).slice(2).map(u => (u.a === ids.k && u.b === ids.l ? 'kl' : '?') + u.kinds), on = () => page.locator('.h3-wire [aria-pressed="true"]').evaluateAll(l => l.map(b => b.dataset.v)), pic = async n => process.env.KEPEK && page.screenshot({ path: process.env.KEPEK + '/eloszoba-' + label.replace(/\W+/g, '-') + '-' + n + '.png' });
    await pick('L'); await tap('k'); await tap('l'); assert.deepStrictEqual(await got(), ['klK', 'klL'], await say()); await h.act('undo'); await rest(page); await h.press(page.locator('.h3-wire [data-h3d="end"]')); await rest(page); await h.press(page.locator('[data-h3="wire"]')); await rest(page);
    await tap('k'); assert.deepStrictEqual(await on(), ['K']); await pick('K'); assert.deepStrictEqual(await on(), ['K'], 'az ajánlott gomb megnyomva is az marad'); await tap('l'); assert(/^Ez már be van húzva: .*kapcsolt fázis\. Más érhez/.test(await say()), await say()); await pic('bent');
    await pick('J'); await tap('l'); assert.deepStrictEqual(await got(), ['klK', 'klJ'], await say()); assert(/^Behúzva: .*játszószál/.test(await say()), await say()); await pic('jatszo'); await pick('L'); await tap('l'); assert.deepStrictEqual(await got(), ['klK', 'klJ', 'klL'], await say()); await tap('k'); await tap('l'); assert(/fázis, kapcsolt fázis, játszószál/.test(await say()), await say());
    // bezárás gomb: a „Kész” mellett, a félbehagyott kezdőpont nem marad meg, a terv nem változik
    const was = await h.plan(), shut = page.locator('.h3-wire').getByRole('button', { name: 'Bezárás' }), sb = await shut.boundingBox(), eb = await page.locator('.h3-wire [data-h3d="end"]').boundingBox(); assert(sb.width >= 43.9 && sb.height >= 43.9 && sb.x + sb.width <= eb.x && Math.abs(sb.y - eb.y) < 2, JSON.stringify([sb, eb])); await h.press(shut); await rest(page); assert(!await page.locator('.h3-wire').isVisible());
    await h.press(page.locator('[data-h3="wire"]')); await rest(page); await tap('k'); await pic('bezaras'); if (label !== 'telefon') assert.strictEqual(new Set(await page.locator('.h3-wire .hv-kinds button').evaluateAll(l => l.map(b => Math.round(b.getBoundingClientRect().top)))).size, 1, 'az érfajták egy sorban'); await h.press(shut); await rest(page); await h.press(page.locator('[data-h3="wire"]')); await rest(page); assert(/^Koppints a kezdőpontra/.test(await say()), await say()); assert.deepStrictEqual(await h.plan(), was);
    // sok csőnél csak a kijelölt út felirata látszik; kör nélküli szerelvényen nincs jel
    assert.strictEqual(await page.locator('.h3-kor .hc-off').count(), 0);
    // tollal végighúzva; a levegőben véget érő vonal után a kezdőpont megmarad; kicsit mellékoppintva is a lámpa
    await h.act('undo'); await h.act('undo'); await rest(page); assert.deepStrictEqual(await got(), ['klK']); const c = await pencil(page), line = async part => { const a = await at('k'), z = await at('l'), to = a.map((v, j) => v + (z[j] - v) * part); await c.down('toll', a); for (let i = 1; i <= 8; i++) await c.to('toll', a.map((v, j) => v + (to[j] - v) * i / 8)); await c.up('toll'); await c.rest(); await rest(page); };
    await pick('J'); await line(.5); assert(/^A vonal vége nem ért szerelvényhez/.test(await say()), await say()); await tap('l', 26); assert.deepStrictEqual(await got(), ['klK', 'klJ'], await say()); await h.act('undo'); await rest(page); await pick('L'); await line(1); assert.deepStrictEqual(await got(), ['klK', 'klL'], await say());
  });
  // Szilveszter, 2026-12-28: az egyszer kiválasztott vezetékfajta az összes többire is menjen át; ha másik kell, arra legyen külön lehetőség
  for (const [label, device] of ALL) await t('vezeték fajtája, ' + label + ': egy választás az egész lakásra; „Csak ennél” a többit visszaadja; „Mindenhol” újra közös', device, 'lakas1f', async (h, page) => {
    const x = PULLROOM(); x.pipes.forEach(c => { c.wires = [{ n: 3, cs: c.id === 'pe' ? 2.5 : 1.5 }]; }); await h.put(x); await h.tab('Lakás'); const g = await pen(h, page, device), H = async () => (await h.plan()).home, own = async () => (await H()).pipes.flatMap(c => c.wires.filter(w => w.t).map(w => [c.id, w.t]));
    await page.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'bxpipe'; b.dataset.id = 'pl'; document.querySelector('.home-plan').parentNode.appendChild(b); b.click(); b.remove(); }); await h.settle();
    const press = async sel => { const l = page.locator(sel).first(); await l.scrollIntoViewIfNeeded(); await h.press(l); await h.settle(); }, choose = async v => { await page.locator('[data-key="room:hw:t:1.5"]').selectOption(v); await h.settle(); }, all = '[data-act="hwall"]', only = '[data-act="hwonly"]';
    if (await page.locator('[data-act="hwopen"][aria-expanded="false"]').count()) await press('[data-act="hwopen"]'); await press('[data-act="hwkind"]'); assert.strictEqual(await page.locator(all).count(), 0);
    const start = await h.plan(); await choose('H07V-U'); assert.strictEqual((await H()).wtype, 'H07V-U'); assert.deepStrictEqual(await own(), []); assert((await page.locator(only).boundingBox()).height >= 43.9); await tidy(page, 'mindenhol'); if (process.env.KEPEK) await page.screenshot({ path: process.env.KEPEK + '/fajta-' + label.replace(/\W+/g, '-') + '.png' });
    await choose('H07V-K'); assert.strictEqual((await H()).wtype, 'H07V-K'); await press(only); assert.strictEqual((await H()).wtype, 'H07V-U', 'a többi a régi marad'); assert.deepStrictEqual(await own(), [['pl', 'H07V-K']]);
    await choose('H07V-R'); assert.strictEqual((await H()).wtype, 'H07V-U'); assert.deepStrictEqual(await own(), [['pl', 'H07V-R']]); await tidy(page, 'csak ennél'); await press(all); assert.strictEqual((await H()).wtype, 'H07V-R'); assert.deepStrictEqual(await own(), []);
    for (let i = 0; i < 5; i++) await h.act('undo'); assert.deepStrictEqual(await h.plan(), start, 'minden lépés egy visszavonás');
  });

  // ---- Kötődoboz bekötése és mennyiségek (js/home-box-ui.js) ----
  // Automatikusan megcsövezett lakás két körrel és a körökből vett vezetékekkel; a nappali doboza kézzel van letéve
  const boxed = async (h, page, spare) => {
    const x = AFLAT(); x.rooms[2].height = 2700; x.fittings.push({ id: 'bx', kind: 'doboz', room: 'b', name: '', circuit: null, on: 'fal', wall: 'b1', at: 2000, height: 2300 }, { id: 'kb', kind: 'kapcsolo', room: 'b', name: '', circuit: null, on: 'fal', wall: 'b1', at: 4200, height: 1100 });
    const home = await page.evaluate(home => { const p = JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])), id = cs => ET.circuits(p).find(c => c.dev.circuit.cs === cs).dev.id; p.home = home; ET.assignCircuit(p, ['d1', 'd2'], id(2.5)); ET.assignCircuit(p, ['kb'], id(1.5)); return ET.autoPipe(p, { rooms: null, spine: 25, branch: 16, lamp: 'fodem', wires: true }).home; }, x);
    if (spare) home.pipes.find(c => c.a === 'kb' || c.b === 'kb').wires.forEach(w => { w.n = 3; }); // tartalék ér: a szerepét a program nem tudja
    await h.put(home); await h.tab('Lakás'); return home;
  };
  for (const [label, device] of ALL) await t('kötődoboz bekötése, ' + label + ': látszik, melyik ér honnan jön; két koppintás összeköt, a hibás kötést jelzi; megnevezés, bontás, visszavonás', device, 'lakas1f', async (h, page) => {
    await boxed(h, page, true); const g = await pen(h, page, device), tap = async l => { await l.scrollIntoViewIfNeeded(); await h.press(l); await h.settle(); }, f = async () => (await h.plan()).home.fittings.find(q => q.id === 'bx'), core = (side, name, i = 0) => page.locator('.bx-' + side + ' .bx-core', { hasText: name }).nth(i);
    await villany(h, page); await g.tap(await g.at(2000, 2100)); if (!await page.locator('[data-act="bxopen"]').count()) await g.tap(await g.at(2000, 2140)); await tidy(page, 'doboz lapja'); await tap(page.locator('[data-act="bxopen"]')); await tidy(page, 'bekötés'); /*kép:doboz-ures*/
    assert.strictEqual(await page.locator('.bx-in .bx-head').count(), 1); assert((await page.locator('.bx-in .bx-head').innerText()).includes('Elosztó')); assert.strictEqual(await page.locator('.bx-out .bx-head').count(), 4); assert.strictEqual(await page.locator('.bx-in .bx-core').count(), 5, 'az átmenő ér nincs a rajzon'); assert(/Egyben átmegy: 1 ér/.test(await page.locator('.bx-more').innerText())); assert(await page.locator('.bx-out .bx-what').count() === 2, 'három érnél a kapcsoló két ere ismeretlen');
    const low = await page.locator('.bx-core, .bx-head, .bx-knot').evaluateAll(l => l.filter(e => e.getBoundingClientRect().height < 43.9).length); assert.strictEqual(low, 0);
    const before = await h.plan(); await tap(core('in', 'Föld', 0)); await tidy(page, 'kiválasztva'); assert.strictEqual(await page.locator('.bx-roles .chip').count(), 5); await tap(core('out', 'Föld', 0)); assert.strictEqual((await f()).joins.length, 1); assert.strictEqual(await page.locator('.bx-knot').count(), 1);
    // a csomóra koppintva bővül
    await tap(core('out', 'Föld', 1)); await tap(page.locator('.bx-knot')); assert.strictEqual((await f()).joins[0].length, 3); assert.strictEqual(await page.locator('.bx-knot').innerText(), '3');
    await tap(core('in', 'Nulla', 0)); await tap(core('out', 'Fázis', 0)); assert.strictEqual(await page.locator('.bx-knot.error').count(), 1); assert((await page.locator('#sheet .hs-alert').first().innerText()).includes('Zárlat')); await page.evaluate(() => document.querySelector('#sheet .sheet-body').scrollTop = 0); /*kép:doboz-hiba*/
    await tap(page.locator('.bx-knot.error')); await tidy(page, 'kötés'); await tap(page.locator('[data-act="bxdrop"]')); assert.strictEqual((await f()).joins.length, 1);
    await tap(page.locator('.bx-what').first()); await tap(page.locator('.bx-roles [data-v="K"]')); await rest(page); assert.strictEqual(await page.locator('.bx-what').count(), 1); assert.deepStrictEqual(Object.values((await h.plan()).home.pipes.find(c => c.cores).cores), ['K']); await tap(page.locator('[data-act="bxoff"]')); await tidy(page, 'megnevezve'); /*kép:doboz-kesz*/
    await tap(page.locator('.bx-foot .btn.primary')); assert((await page.locator('[data-act="bxopen"]').innerText()).includes('1 kötés')); await h.ready(); for (let i = 0; i < 5; i++) await h.act('undo'); assert.deepStrictEqual((await h.plan()).home, before.home);
  });
  for (const [label, device] of ALL) await t('csövek és vezetékek, ' + label + ': szakaszonként és összesen, ráhagyás, fajta; a kör hossza a rajzból, a kézi marad; az anyagjegyzékben is', device, 'lakas1f', async (h, page) => {
    const home = await boxed(h, page), tap = async l => { await l.scrollIntoViewIfNeeded(); await h.press(l); await h.settle(); }; await villany(h, page); await tap(page.locator('[data-act="hclist"]').first()); await tap(page.locator('#sheet [data-act="bxsums"]')); await tidy(page, 'összesen'); /*kép:osszesen*/
    assert.strictEqual(await page.locator('.bx-seg').count(), home.pipes.length); const say = () => page.locator('.bx-sum').innerText(); assert(/Gégecső 16 mm\s+\d+ m/.test(await say()), await say()); assert(/Vezeték 2,5 mm²\s+\d+ m/.test(await say())); const with20 = await say();
    const box = page.locator('[data-key="room:bx:spare"]'); await h.write(box, '0'); assert.notStrictEqual(await say(), with20); assert.strictEqual((await h.plan()).home.spare, 0); await h.write(box, '20'); assert.strictEqual(await say(), with20);
    await page.locator('[data-key="room:bx:type"]').selectOption('H07V-U'); await h.settle(); assert((await say()).includes('Vezeték H07V-U 2,5 mm²')); await tap(page.locator('.bx-seg', { hasText: '×' }).last()); await tidy(page, 'cső lapja'); assert(/Cső · .* – ráhagyással/.test(await h.title())); /*kép:cso*/
    if (await page.locator('.hw-fold').count()) await tap(page.locator('.hw-fold')); await tap(page.locator('.hw-name').first()); await page.locator('.hw-type select').first().selectOption('H07V-K'); await h.settle(); assert.strictEqual((await h.plan()).home.wtype, 'H07V-K', 'egy választás mindenhol'); await tap(page.locator('[data-act="hwonly"]')); assert.strictEqual((await h.plan()).home.wtype, 'H07V-U'); assert((await h.plan()).home.pipes.some(c => c.wires && c.wires.some(w => w.t === 'H07V-K'))); await tidy(page, 'vezeték fajtája'); /*kép:fajta*/ await tap(page.locator('#sheet [data-act="close"]').first());
    await h.tab('Anyag'); assert(/Gégecső 25 mm/.test(await page.locator('.bom').innerText())); assert(/Vezeték H07V-K/.test(await page.locator('.bom').innerText())); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await page.locator('.bom tr', { hasText: 'Gégecső 25 mm' }).scrollIntoViewIfNeeded(); /*kép:anyag*/
    // a kör lapja: a sablon beírt hossza marad, a rajzé átvehető
    const id = home.fittings.find(q => q.id === 'd1').circuit, dev = async () => (await h.plan()).rows.flat().find(d => d.id === id).circuit, was = (await dev()).length; assert(was > 0); await h.tab('Körök'); await tap(page.locator('.ctable [data-id="' + id + '"]').first()); await page.locator('[data-act="runtake"]').scrollIntoViewIfNeeded(); /*kép:kor*/ await tap(page.locator('[data-act="runtake"]'));
    const run = await dev(); assert.strictEqual(run.lengthFrom, 'rajz'); assert.notStrictEqual(run.length, was); assert((await page.locator('#sheet').innerText()).includes('a lakás rajzából jön')); const input = page.getByLabel(/^Kábelhossz/); await input.fill('33'); await input.blur(); await h.settle(); assert.deepStrictEqual([(await dev()).length, (await dev()).lengthFrom], [33, undefined]);
    await input.fill(''); await input.blur(); await h.settle(); assert.strictEqual((await dev()).length, run.length, 'üresen hagyva a rajzé');
  });

  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('gördülékeny tervezés, ' + label + ': közös gerinc és felfűzött dugaljak választhatók; új kör a szerelvény nevével; a kör neve legfelül; a kábel alapértéke egyszerre állítható', device, 'lakas1f', async (h, page) => {
    await dobozos(page); const x = AFLAT(); x.rooms[2].height = 2700; await h.put(x); await h.tab('Lakás'); await villany(h, page); const tap = async s => { const l = page.locator(s).first(); await l.scrollIntoViewIfNeeded(); await h.press(l); await h.settle(); };
    await tap('[data-tool="cso"]'); await tap('.ha-open'); await tap('[data-act="hawires"]'); await tap('[data-act="hamore"]'); await tap('[data-key="room:ha:shared"][data-val="kozos"]'); await tap('[data-key="room:ha:chain"][data-val="lanc"]'); assert.strictEqual(await page.locator('[data-key^="room:ha:each"]').count(), 0); await tap('[data-key="haspine:32"]'); await tap('[data-key="halink:25"]'); await tap('[data-key="habranch:16"]'); await tidy(page, 'közös gerinc'); /*kép:kozos*/ await tap('[data-act="hadraw"]');
    const p = (await h.plan()).home; assert.strictEqual(p.pipes.filter(c => c.a === 'e' && c.size === 32).length, 1); assert.strictEqual(p.pipes.filter(c => c.size === 25).length, 2); assert.strictEqual(p.pipes.filter(c => /^d[12]$/.test(c.a) && /^d[12]$/.test(c.b)).length, 1);
    const g = await pen(h, page, device); await g.tap(await g.at(4000, 6040)); if (!await page.locator('[data-act="hcpick"]').count()) await tap('[data-act="whole"]'); await tap('[data-act="hcpick"]'); await tap('[data-act="hcnew"]');
    const cards = await page.locator('#sheet .card .h2').allInnerTexts(); assert(/áramkör/i.test(cards[0]), cards.join()); assert.strictEqual(await page.getByLabel('Megnevezés').first().inputValue(), 'Nappali dugalj'); await page.locator('#sheet [data-act="close"]').first().scrollIntoViewIfNeeded(); await h.press(page.locator('#sheet [data-act="close"]').first()); await h.settle();
    await page.evaluate(() => { location.hash = '#/beallitasok'; }); const all = page.locator('[data-key="allcable"]'); await all.scrollIntoViewIfNeeded(); await all.selectOption('H07V-K'); await h.settle(); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); /*kép:beallitas*/
    assert.deepStrictEqual([...new Set(await page.locator('[data-key$="/cable"]').evaluateAll(l => l.map(e => e.value)))], ['H07V-K']);
  });

  // ---- A tervezés négy lépése és a szekrény összeállítása (js/home-plan-ui.js) ----
  for (const [label, device] of ALL) await t('négy lépés, ' + label + ': körök javaslata, automatikus csövezés, vezeték minden csőbe, szekrény összeállítása; semmi nem kerül be jóváhagyás nélkül', device, 'lakas1f', async (h, page) => {
    await csillag(page); const x = AFLAT(); x.rooms[2].height = 2700; await page.evaluate(() => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)); p.rows = p.rows.map(() => []); p.wires = []; p.bars = []; p.busbars = []; p.cabinet.enclosure = null; p.cabinet.rows = 1; p.rows = [[]]; localStorage.setItem(k, JSON.stringify(p)); }); await page.reload(); await h.put(x); await h.tab('Lakás'); await villany(h, page);
    const tap = async s => { const l = typeof s === 'string' ? page.locator(s).first() : s; await l.scrollIntoViewIfNeeded(); await h.press(l); await h.settle(); }, types = async () => (await h.plan()).rows.flat().map(d => d.type), mark = () => page.locator('.ps-pill').innerText(), stepBar = '.ps-pill[data-act="psopen"]', steps = async () => { if (await page.locator(stepBar).count() && await page.locator(stepBar).isVisible()) return tap(stepBar); await tap('[data-act="hclist"]'); await tap('#sheet [data-act="psopen"]'); };
    const small = async () => { const l = await page.locator('#sheet :is(button, select, input)').evaluateAll(l => l.filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.9 && !e.closest('label')).map(e => e.outerHTML.slice(0, 120))); assert.deepStrictEqual(l, []); };
    assert.strictEqual(await page.locator('.ps-all').count(), 1); /*kép:jel*/ await steps(); await tidy(page, 'lépések'); await small(); /*kép:lepesek*/ assert.strictEqual(await page.locator('.ps-steps li').count(), 4); assert.strictEqual(await page.locator('.ps-now').count(), 1);
    // 1. körök: csak a jóváhagyás után
    await tap('[data-act="psrings"]'); await tidy(page, 'körök javaslata'); await small(); /*kép:korok*/ assert.deepStrictEqual(await types(), []); await tap('[data-act="psringsok"]'); const rings = (await types()).length; assert(rings > 1); assert((await types()).every(k => k === 'mcb')); assert((await h.plan()).home.fittings.every(f => f.kind === 'eloszto' || f.kind === 'doboz' || f.circuit)); assert.strictEqual(await page.locator('.ps-done').count(), 1);
    // 2. csövezés: vezetékről itt nem kérdez
    await tap('.ps-steps [data-act="haopen"]'); await tap('[data-act="hawires"]'); await tap('[data-act="hadraw"]'); assert(/3\/4\s*Vezetékezés/.test(await mark()), await mark()); if (await page.locator('.ps-pill').isVisible()) { const row = await page.locator('.hm-over > button').evaluateAll(l => l.map(e => e.getBoundingClientRect()).map(b => [b.left, b.top, b.right, b.bottom])); row.forEach((a, i) => row.slice(i + 1).forEach(b => assert(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1], 'a gombok nem takarják egymást'))); } await page.evaluate(() => { document.getElementById('toast').style.opacity = 0; }); /*kép:csovezve*/ await page.evaluate(() => { document.getElementById('toast').style.opacity = ''; }); if (await page.locator('[data-act="todo"]').count()) { await tap('[data-act="todo"]'); assert(!/vezeték/i.test(await page.locator('#sheet').innerText())); await tap('#sheet [data-act="close"]'); }
    // 3. egy gomb, egy visszavonás
    const before = (await h.plan()).home; assert(before.pipes.every(c => !c.wires)); await steps(); /*kép:vezetek*/ await tap('[data-act="pswires"]'); assert((await h.plan()).home.pipes.every(c => c.wires)); assert.strictEqual(await page.locator('.ps-done').count(), 3);
    // 4. a számot tőle kérdezi
    await tap('[data-act="psfill"]'); await tidy(page, 'szekrény'); await small(); /*kép:kerdez*/ const ok = page.locator('[data-act="psfillok"]'); assert(await ok.isDisabled()); assert.strictEqual(await page.locator('[data-key="room:ps:max"]').inputValue(), ''); assert.strictEqual((await types()).length, rings);
    await h.write(page.locator('[data-key="room:ps:max"]'), '0'); assert(await ok.isDisabled()); await h.write(page.locator('[data-key="room:ps:max"]'), '2'); await tidy(page, 'beosztva'); /*kép:beosztva*/ const fis = await page.locator('.ps-fi').count(); assert.strictEqual(fis, Math.ceil(rings / 2)); assert(!await ok.isDisabled());
    const one = page.locator('[data-key^="room:ps:fi:"]').first(); await one.selectOption('-'); await h.settle(); assert((await page.locator('#sheet').innerText()).includes('FI nélkül')); await page.locator('[data-key^="room:ps:fi:"]').last().selectOption('n1'); await h.settle();
    const own = page.locator('[data-act="psown"]').first(); await tap(own); assert.strictEqual(await own.getAttribute('aria-pressed'), 'true'); await tap(own); assert.strictEqual((await types()).length, rings, 'még semmi nem került be'); await ok.scrollIntoViewIfNeeded(); await tap(ok);
    const done = await types(); assert.strictEqual(done.filter(k => k === 'fi').length, fis); assert.strictEqual(done[0], 'fi'); assert.deepStrictEqual((await h.plan()).wires, []); assert.strictEqual(await page.locator('.ps-done').count(), 4); /*kép:kesz*/ await tidy(page, 'kész');
    await h.act('undo'); await h.settle(); assert.strictEqual((await types()).length, rings); await h.act('redo'); await h.settle(); if (!await page.locator('.ps-steps').count()) await steps(); await tap('.ps-steps a.btn'); assert(/szekreny/.test(page.url())); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); /*kép:szekreny*/
  });

  await browser.close();
  if (only.length && !seen) { console.error('Nincs ilyen nevű teszt: ' + only.join(', ')); process.exit(1); }
  console.log(n + ' képernyőteszt rendben' + (parts > 1 ? ' (' + part + '/' + parts + '. rész, összesen ' + seen + ' teszt).' : '.'));
})().catch(e => { console.error(e); process.exit(1); });
