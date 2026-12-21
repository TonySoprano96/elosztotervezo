// A képernyő tesztjei igazi böngészőben. Futtatás: node tests/screen.test.js
// Playwright és Chromium kell hozzá; ha nincs a gépen, a teszt üzenettel kimarad (a számítások tesztje ettől még fut).
const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');
const URL_ = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const skip = why => { console.log('– KIHAGYVA: a képernyő tesztjei nem futottak le (' + why + ').'); process.exit(0); };

let chromium;
try { chromium = require('playwright').chromium; } catch (e) {
  if (e.code !== 'MODULE_NOT_FOUND') throw e;
  skip('nincs telepítve a Playwright');
}

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const DESKTOP = { viewport: { width: 1280, height: 800 } };

(async () => {
  let browser, n = 0;
  try { browser = await chromium.launch(); } catch (e) { skip('a Chromium nem indul: ' + String(e.message).split('\n')[0]); }

  async function t(name, device, tpl, fn) {
    const ctx = await browser.newContext(device), page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.goto(URL_);
    await page.click('[data-tpl="' + tpl + '"]');
    await page.waitForSelector('.dev');
    const h = helpers(page, !!device.hasTouch);
    try { await fn(h, page); assert.deepStrictEqual(errors, []); } catch (e) { console.error('✗ ' + name); throw e; }
    await ctx.close(); n++; console.log('✓ ' + name);
  }

  function helpers(page, touch) {
    const press = l => touch ? l.tap() : l.click();
    const h = {
      press,
      // A tárolt terv, vagyis ami újranyitáskor is megmarad
      rows: () => page.evaluate(() => {
        const id = location.hash.split('/')[2]; return JSON.parse(localStorage.getItem('et.p.' + id)).rows;
      }),
      ids: async () => (await h.rows()).map(r => r.map(d => d.id)),
      drawn: () => page.$$eval('.rail', rs => rs.map(r => [...r.querySelectorAll('.dev')].map(d => d.dataset.id))),
      dev: id => page.locator('.dev[data-id="' + id + '"]'),
      open: () => page.$eval('#sheet', d => d.open),
      tap: async id => { await press(h.dev(id)); assert(await h.open(), 'nem nyílt meg az ablak'); },
      btn: name => page.locator('#sheet .sheet-foot').getByRole('button', { name, exact: true }),
      close: async () => { await press(h.btn('Kész')); assert(!(await h.open())); },
      selected: () => page.$eval('.dev.sel', d => d.dataset.id),
      settle: () => page.evaluate(() => new Promise(r => setTimeout(r, 30))),
      // A kijelölt készülék teljes egészében a fejléc és az ablak között látszik
      visible: async () => {
        const v = await page.evaluate(() => {
          const b = s => document.querySelector(s).getBoundingClientRect(), d = b('.dev.sel');
          return { l: d.left, r: d.right, t: d.top, b: d.bottom, top: b('.topbar').bottom, sheet: b('#sheet').top, w: innerWidth };
        });
        assert(v.l >= 0 && v.r <= v.w && v.t >= v.top && v.b <= v.sheet, 'a készülék nem látszik: ' + JSON.stringify(v));
      }
    };
    return h;
  }

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) {
    for (const tpl of ['lakas1f', 'haz3f']) {
      await t(label + ', ' + tpl + ': bármelyik készülékre egyszer koppintva megnyílik az ablaka', device, tpl, async h => {
        for (const id of (await h.ids()).flat()) {
          await h.tap(id);
          assert.strictEqual(await h.selected(), id);
          await h.visible();
          for (const b of ['Törlés', 'Másolás', 'Mozgatás balra', 'Mozgatás jobbra', 'Kész']) {
            const box = await h.btn(b).boundingBox();
            assert(box.width >= 44 && box.height >= 44, b + ' gomb túl kicsi: ' + JSON.stringify(box));
            assert(box.x >= 0 && box.x + box.width <= device.viewport.width && box.y + box.height <= device.viewport.height, b + ' gomb kilóg');
          }
          await h.close();
        }
      });
    }

    await t(label + ': az átírt adat rögtön látszik a rajzon, és egy lépésben visszavonható', device, 'lakas1f', async (h, page) => {
      const d = (await h.rows()).flat().find(x => x.type === 'mcb'), old = d.circuit.name;
      const name = page.locator('[data-key="dev:circuit.name"]'), strip = () => page.locator('.strip-top').allTextContents().then(x => x.join('|'));
      await h.tap(d.id);
      await name.fill('');
      await name.pressSequentially('Próba kör');
      await h.settle();
      assert((await strip()).includes('Próba kör'), 'gépelés közben nem frissült a rajz');
      assert(await name.evaluate(el => el === document.activeElement), 'gépelés közben elveszett a fókusz');
      assert.strictEqual(await name.inputValue(), 'Próba kör');
      // szövegmezőből egyetlen, valódi hosszúságú kattintással bezárható
      if (device.hasTouch) await h.press(h.btn('Kész')); else await h.btn('Kész').click({ delay: 80 });
      assert(!(await h.open()), 'az első kattintás elveszett');
      await page.click('[data-act="undo"]'); await h.settle();
      assert.strictEqual((await h.rows()).flat().find(x => x.id === d.id).circuit.name, old);
      assert(!(await strip()).includes('Próba'));
      await h.tap(d.id);
      await page.selectOption('[data-key="dev:params.In"]', '20'); await h.settle();
      assert((await h.dev(d.id).innerText()).includes('20'), 'az áramerősség nem látszik a rajzon');
      assert(await h.open());
    });

    await t(label + ': gombos mozgatás az ablakból, a készülék végig látszik', device, 'haz3f', async h => {
      const id = (await h.ids())[0][0];
      await h.tap(id);
      const at = await h.btn('Mozgatás jobbra').boundingBox();
      for (let k = 0; k < 9; k++) {
        const before = await h.ids();
        await h.press(h.btn('Mozgatás jobbra')); await h.settle();
        const after = await h.ids();
        assert.deepStrictEqual(await h.drawn(), after);
        assert.deepStrictEqual(after.flat().sort(), before.flat().sort());
        assert(await h.open()); assert.strictEqual(await h.selected(), id); await h.visible();
        const now = await h.btn('Mozgatás jobbra').boundingBox();
        assert(Math.abs(now.x - at.x) < 1 && Math.abs(now.y - at.y) < 1, 'a gomb elmozdult az ujj alól');
        if (JSON.stringify(after) === JSON.stringify(before)) break;
      }
      assert.notStrictEqual((await h.ids())[0][0], id);
      const before = await h.ids();
      await h.press(h.btn('Mozgatás balra')); await h.settle();
      assert.notDeepStrictEqual(await h.ids(), before);
      await h.visible();
    });

    await t(label + ': másolás és törlés az ablakból, visszavonással', device, 'lakas1f', async (h, page) => {
      const start = await h.ids(), rows = await h.rows();
      // olyan sor, ahol van hely a másolatnak
      const free = await page.$$eval('.rail', rs => rs.findIndex(r => r.querySelector('.slot'))), src = rows[free][rows[free].length - 1];
      await h.tap(src.id);
      await h.press(h.btn('Másolás')); await h.settle();
      const copy = await h.selected();
      assert.notStrictEqual(copy, src.id); assert(await h.open()); await h.visible();
      assert.strictEqual((await h.ids())[free][start[free].length], copy);
      assert(await page.$eval('#toast', x => !!x.closest('dialog[open]')), 'az üzenetet eltakarja az ablak');
      await h.press(h.btn('Törlés')); await h.settle();
      assert(!(await h.open())); assert.deepStrictEqual(await h.ids(), start); assert.deepStrictEqual(await h.drawn(), start);
      await page.click('[data-act="undo"]'); await h.settle();
      assert((await h.ids()).flat().includes(copy));
    });

    await t(label + ': nyitott ablaknál a rajz másik készülékére koppintva arra vált, a rajzon kívül bezár', device, 'lakas1f', async (h, page) => {
      const [a, b] = (await h.ids())[0];
      await h.tap(a);
      const box = await h.dev(b).boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
      if (device.hasTouch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
      assert(await h.open()); assert.strictEqual(await h.selected(), b);
      if (device.hasTouch) await page.touchscreen.tap(5, 5); else await page.mouse.click(5, 5);
      assert(!(await h.open()));
      await h.tap(b); // a már kijelölt készülékre is elsőre nyílik
      await page.keyboard.press('Escape'); await h.settle();
      assert(!(await h.open()));
      assert.strictEqual(await page.$eval('body', x => x.className), '');
    });

    await t(label + ': az új készülék a legutóbb szerkesztett mögé kerül', device, 'haz3f', async (h, page) => {
      const free = await page.$$eval('.rail', rs => rs.findIndex(r => r.querySelector('.slot'))), start = await h.ids(), first = start[free][0];
      await h.tap(first); await h.close();
      await h.press(page.locator('.chip[data-type="mcb"]')); await h.settle();
      const now = await h.ids();
      assert.strictEqual(now[free][0], first); assert(!start.flat().includes(now[free][1]));
      assert.strictEqual(await h.selected(), now[free][1]); assert(await h.open()); await h.visible();
    });
  }

  await t('telefon: széles szekrényben a jobb szélső készülék is látszik szerkesztés és mozgatás közben', PHONE, 'haz3f', async (h, page) => {
    await page.evaluate(() => { location.hash = location.hash.replace('szekreny', 'adatok'); });
    await page.selectOption('[data-key="cab.modules"]', '24');
    await page.evaluate(() => { location.hash = location.hash.replace('adatok', 'szekreny'); });
    await page.waitForSelector('.dev');
    const row = (await h.ids())[0], id = row[row.length - 1];
    await h.tap(id); await h.visible();
    for (const dir of ['balra', 'balra', 'jobbra', 'jobbra', 'jobbra']) { await h.press(h.btn('Mozgatás ' + dir)); await h.settle(); await h.visible(); }
  });

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) {
    await t(label + ': saját felirat, gyártó, cikkszám és megjegyzés – rajz, újranyitás, anyagjegyzék, dokumentáció, feliratcsík', device, 'lakas1f', async (h, page) => {
      const bad = '<img src=x onerror="throw 1">', B16 = 'Kismegszakító B16 1P 6 kA';
      const strip = () => page.locator('.strip-top').allTextContents().then(x => x.join('|'));
      const goTo = async tab => { await page.evaluate(x => { location.hash = location.hash.replace(/[^/]+$/, x); }, tab); await h.settle(); };
      const fill = async (id, vals) => {
        await h.tap(id);
        for (const k in vals) { await page.fill('[data-key="dev:' + k + '"]', vals[k]); await h.settle(); }
        assert(await page.$eval('.sheet-body', b => b.scrollWidth <= b.clientWidth), 'az ablak vízszintesen kilóg');
      };
      const devs = (await h.rows()).flat(), fi = devs.find(d => d.type === 'fi'), fk = devs.find(d => d.type === 'fokapcsolo');
      const [a, b] = devs.filter(d => d.type === 'mcb' && d.params.In === 16 && d.params.char === 'B');
      await fill(a.id, { label: 'Pult', brand: 'Alfa\\"' + bad, article: 'A-16', note: 'első\nmásodik ' + bad });
      assert((await strip()).includes(' Pult'), 'a felirat gépelés közben nem látszik a rajzon');
      assert(!(await strip()).includes(a.circuit.name));
      await h.close();
      await fill(b.id, { brand: 'Béta' }); await h.close();
      await fill(fi.id, { label: 'Földszint' }); await h.close();
      await fill(fk.id, { label: bad }); await h.close();

      await page.reload(); await page.waitForSelector('.dev');
      const drawn = await strip();
      for (const x of ['Pult', 'FI 1 Földszint', bad, b.circuit.name]) assert(drawn.includes(x), x + ' nincs a rajzon: ' + drawn);
      await h.tap(a.id);
      const val = k => page.inputValue('[data-key="dev:' + k + '"]');
      assert.deepStrictEqual([await val('label'), await val('brand'), await val('article'), await val('note')], ['Pult', 'Alfa\\"' + bad, 'A-16', 'első\nmásodik ' + bad]);
      assert.strictEqual(await val('circuit.name'), a.circuit.name);
      await page.fill('[data-key="dev:label"]', ''); await h.settle();
      assert((await strip()).includes(a.circuit.name), 'üres feliratnál a megnevezés jelenik meg');
      await h.close(); await page.click('[data-act="undo"]'); await h.settle();
      assert((await strip()).includes('Pult'), 'a felirat törlése egy lépésben visszavonható');

      await goTo('anyag');
      const rows = page.locator('.bom tr.it').filter({ hasText: B16 });
      assert.strictEqual(await rows.count(), 3);
      const own = rows.filter({ hasText: 'A-16' }); assert((await own.innerText()).includes(bad));
      const price = own.locator('input'); await price.fill('1500'); await price.press('Enter'); await h.settle();
      assert.strictEqual(await own.locator('input').inputValue(), '1500');
      assert.strictEqual(await rows.filter({ hasText: 'Béta' }).locator('input').inputValue(), '');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'az Anyag fül vízszintesen kilóg');

      await goTo('nyomtat');
      const doc = await page.locator('.doc').innerText();
      for (const x of ['Pult', 'Földszint', 'A-16', 'Béta', 'második ' + bad, a.circuit.name]) assert(doc.includes(x), x + ' nincs a dokumentációban');
      await goTo('felirat');
      const labels = await page.locator('.labels').innerText();
      for (const x of ['Pult', 'Földszint', bad]) assert(labels.includes(x), x + ' nincs a feliratcsíkon');
      assert(!labels.includes(a.circuit.name) && !labels.includes('A-16'));
      assert.strictEqual(await page.locator('#app img, dialog img').count(), 0, 'a beírt szövegből HTML lett');
    });
  }

  await browser.close();
  console.log(n + ' képernyőteszt rendben.');
})().catch(e => { console.error(e); process.exit(1); });
