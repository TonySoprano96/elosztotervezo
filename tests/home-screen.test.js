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

  await browser.close();
  if (only.length && !seen) { console.error('Nincs ilyen nevű teszt: ' + only.join(', ')); process.exit(1); }
  console.log(n + ' képernyőteszt rendben' + (parts > 1 ? ' (' + part + '/' + parts + '. rész, összesen ' + seen + ' teszt).' : '.'));
})().catch(e => { console.error(e); process.exit(1); });
