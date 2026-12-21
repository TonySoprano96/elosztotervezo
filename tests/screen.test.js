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

  // ---- Mozgatás ujjal: valódi érintések a böngészőnek küldve, így a görgetés is úgy viselkedik, mint a telefonon ----
  const HOLD = 550;
  async function finger(page) {
    const cdp = await page.context().newCDPSession(page), wait = ms => page.waitForTimeout(ms);
    const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    let at;
    const f = {
      send, wait,
      down: async p => { at = p; await send('touchStart', [p]); },
      to: async (p, steps = 8) => { const a = at; for (let i = 1; i <= steps; i++) { at = [a[0] + (p[0] - a[0]) * i / steps, a[1] + (p[1] - a[1]) * i / steps]; await send('touchMove', [at]); await wait(16); } await wait(40); },
      up: async () => { await send('touchEnd', []); await wait(60); },
      hold: async p => { await f.down(p); await wait(HOLD); assert(await f.held(), 'hosszú nyomásra nem emelkedett meg'); },
      held: () => page.evaluate(() => !!document.querySelector('.ghost') && !!document.querySelector('.dev.dragging')),
      tip: () => page.locator('.ghost-tip').innerText(),
      // A készülék pontja: k = 0 a bal széle, 1 a jobb széle
      at: (id, k = 0.5) => page.$eval('.dev[data-id="' + id + '"]', (d, k) => { const b = d.getBoundingClientRect(); return [b.left + b.width * k, b.top + b.height / 2]; }, k),
      scroll: () => page.evaluate(() => [window.scrollY, document.querySelector('.cab-wrap').scrollLeft]),
      clean: async () => assert.strictEqual(await page.locator('.ghost, .drop-mark, .dragging, .rail.drop, .rail.full, body.grabbing').count(), 0, 'ottmaradt a húzás jelölése')
    };
    return f;
  }
  const resize = async (page, vals) => {
    await page.evaluate(() => { location.hash = location.hash.replace('szekreny', 'adatok'); });
    for (const k in vals) await page.selectOption('[data-key="cab.' + k + '"]', vals[k]);
    await page.evaluate(() => { location.hash = location.hash.replace('adatok', 'szekreny'); });
    await page.waitForSelector('.dev');
  };
  const undoOff = page => page.locator('[data-act="undo"]').isDisabled();

  await t('telefon, ujjal: soron belül és sorok között is áttehető, látszik a célhely, egy lépésben visszavonható', PHONE, 'lakas1f', async (h, page) => {
    const f = await finger(page), start = await h.rows(), ids = await h.ids(), id = ids[0][ids[0].length - 1], first = ids[0][0];
    const markAt = async (row, x) => {
      const m = await page.$$eval('.drop-mark', ms => ms.map(m => { const b = m.getBoundingClientRect(); return { x: b.left + b.width / 2, row: +m.closest('.rail').dataset.row }; }));
      assert.strictEqual(m.length, 1, 'nem látszik, hová kerül'); assert.strictEqual(m[0].row, row); assert(Math.abs(m[0].x - x) < 3, 'rossz helyen a jel: ' + m[0].x + ' / ' + x);
      assert.strictEqual(await page.locator('.rail.drop').getAttribute('data-row'), String(row));
      assert(await page.evaluate(() => document.querySelector('.drop-mark').getBoundingClientRect().bottom - document.querySelector('.ghost .dev').getBoundingClientRect().bottom > 70), 'a megemelt készülék eltakarja a célhely jelét');
    };
    // soron belül: az első elé
    await f.hold(await f.at(id)); await f.to(await f.at(first, 0.2));
    await markAt(0, (await f.at(first, 0))[0]); assert.strictEqual(await f.tip(), '1. sor');
    assert.deepStrictEqual(await h.ids(), ids, 'elengedés előtt már változott a terv');
    await f.up();
    let want = [[id, ...ids[0].filter(x => x !== id)], ids[1]];
    assert.deepStrictEqual(await h.ids(), want); assert.deepStrictEqual(await h.drawn(), want);
    assert(!(await h.open()), 'húzás után kinyílt a szerkesztő'); await f.clean();
    await page.click('[data-act="undo"]'); await h.settle();
    assert.deepStrictEqual(await h.rows(), start); assert(await undoOff(page), 'több lépés kellett a visszavonáshoz');
    // másik sorba, két készülék közé
    const [a, b] = ids[1];
    await f.hold(await f.at(id)); await f.to(await f.at(b, 0.2));
    await markAt(1, (await f.at(b, 0))[0]); assert.strictEqual(await f.tip(), '2. sor'); await f.up();
    want = [ids[0].filter(x => x !== id), [a, id, ...ids[1].slice(1)]];
    assert.deepStrictEqual(await h.ids(), want); assert.deepStrictEqual(await h.drawn(), want);
    const by = rows => Object.fromEntries(rows.flat().map(d => [d.id, d]));
    assert.deepStrictEqual(by(await h.rows()), by(start), 'a kötés vagy más adat megváltozott');
    await page.click('[data-act="undo"]'); await h.settle();
    assert.deepStrictEqual(await h.rows(), start); assert(await undoOff(page));
    // üres helyre: a sor végére
    const slot = await page.locator('.rail[data-row="1"] .slot').last().boundingBox();
    await f.hold(await f.at(first)); await f.to([slot.x + slot.width / 2, slot.y + 50]);
    await markAt(1, (await f.at(ids[1][ids[1].length - 1], 1))[0]); await f.up();
    assert.deepStrictEqual(await h.ids(), [ids[0].slice(1), [...ids[1], first]]);
  });

  await t('telefon, ujjal: tele sorba nem engedi, a helyén vagy a szekrényen kívül elengedve nem változik semmi', PHONE, 'haz3f', async (h, page) => {
    const f = await finger(page), start = await h.rows(), M = await page.locator('.rail[data-row="1"] > *').count();
    const big = await page.$$eval('.rail[data-row="1"] .dev', ds => ds.find(d => /span [2-9]/.test(d.style.gridColumn)).dataset.id);
    assert(await page.locator('.rail[data-row="0"] .slot').count() < 2 && M > 0);
    await f.hold(await f.at(big)); await f.to(await f.at(start[0][1].id, 0.2));
    assert.strictEqual(await page.locator('.rail.full').getAttribute('data-row'), '0');
    assert.strictEqual(await page.locator('.drop-mark, .rail.drop').count(), 0); assert((await f.tip()).includes('nincs elég hely'));
    await f.up();
    assert((await page.locator('#toast.on').innerText()).includes('nincs elég hely'));
    assert.deepStrictEqual(await h.rows(), start); assert(await undoOff(page)); await f.clean();
    // tele sorban belül viszont átrendezhető
    const [a, b] = start[0].map(d => d.id);
    await f.hold(await f.at(a)); await f.to(await f.at(b, 0.9)); await f.up();
    assert.deepStrictEqual((await h.ids())[0].slice(0, 2), [b, a]);
    await page.click('[data-act="undo"]'); await h.settle();
    // mozdulatlanul, a saját helyén és a szekrény alatt elengedve
    for (const go of [null, () => f.at(a, 0.9), () => f.at(b, 0.1)]) {
      await f.hold(await f.at(a)); if (go) await f.to(await go());
      assert.strictEqual(await f.tip(), 'Marad a helyén'); assert.strictEqual(await page.locator('.drop-mark').count(), 0); await f.up();
      assert.deepStrictEqual(await h.rows(), start); assert(await undoOff(page)); assert(!(await h.open())); await f.clean();
    }
    await page.evaluate(() => window.scrollTo(0, 9999)); await h.settle();
    const last = start[3][0].id, cab = await page.locator('.cab').boundingBox();
    await f.hold(await f.at(last)); await f.to([200, cab.y + cab.height + 40]);
    assert.strictEqual(await f.tip(), 'Marad a helyén'); await f.up();
    assert.deepStrictEqual(await h.rows(), start); await f.clean();
  });

  await t('telefon, ujjal: a készüléken indított görgetés megmarad, a rövid koppintás szerkeszt, húzás közben az oldal áll', PHONE, 'haz3f', async (h, page) => {
    const f = await finger(page), start = await h.rows(), id = start[1][1].id;
    let p = await f.at(id);
    await f.down(p); await f.to([p[0], p[1] - 200]); assert(!(await f.held())); await f.wait(HOLD); assert(!(await f.held()), 'görgetés közben megfogta'); await f.up();
    assert((await f.scroll())[0] > 100, 'a készüléken indítva nem görgethető az oldal');
    await page.evaluate(() => window.scrollTo(0, 0)); await f.wait(100);
    p = await f.at(id);
    await f.down(p); await f.to([p[0] - 90, p[1]]); await f.up();
    assert((await f.scroll())[1] > 40, 'a széles szekrény nem görgethető oldalra');
    await page.evaluate(() => { document.querySelector('.cab-wrap').scrollLeft = 0; }); await f.wait(100);
    assert.deepStrictEqual(await h.rows(), start); assert(!(await h.open())); await f.clean();
    p = await f.at(id); const before = await f.scroll();
    await f.hold(p); await f.to([p[0] + 60, p[1] + 120]); await f.to([p[0] + 40, p[1] + 20]);
    assert.deepStrictEqual(await f.scroll(), before, 'húzás közben elgördült az oldal'); await f.to(p); await f.up();
    await f.down(await f.at(id)); await f.wait(120); await f.up();
    assert(await h.open(), 'a rövid koppintás nem nyitotta meg a szerkesztőt'); assert.strictEqual(await h.selected(), id);
  });

  await t('telefon, ujjal: megszakadt érintés, második ujj és közbeni újrarajzolás', PHONE, 'lakas1f', async (h, page) => {
    const f = await finger(page), ids = await h.ids(), [a, b, c] = ids[0];
    await f.hold(await f.at(a)); await f.to(await f.at(c, 0.9)); await f.send('touchCancel', []); await h.settle();
    assert.deepStrictEqual(await h.ids(), ids); await f.clean();
    const p = await f.at(a), q = await f.at(ids[1][0]);
    await f.hold(p); await f.send('touchStart', [p, q]); await h.settle(); await f.clean();
    await f.send('touchMove', [[p[0] + 80, p[1]], q]); await f.up();
    assert.deepStrictEqual(await h.ids(), ids); assert(!(await h.open())); assert(await undoOff(page));
    // a felemelés előtt érkező második ujj (nagyítás) sem fog meg semmit
    await f.down(p); await f.send('touchStart', [p, q]); await f.wait(HOLD); assert(!(await f.held())); await f.up();
    await page.evaluate(() => { if (visualViewport.scale !== 1) throw new Error('nagyítva maradt'); });
    if (await h.open()) await h.close();
    // húzás közben visszavonás billentyűről: a rajz csak a letétel után frissül
    await f.hold(await f.at(a)); await f.to(await f.at(b, 0.9)); await f.up();
    assert.deepStrictEqual((await h.ids())[0].slice(0, 2), [b, a]);
    await f.hold(await f.at(c)); await f.to(await f.at(b, 0.2));
    await page.keyboard.press('Control+z'); await h.settle();
    assert.deepStrictEqual(await h.ids(), ids); assert(await f.held(), 'az újrarajzolás megszakította a húzást');
    await f.to(await f.at(ids[1][0], 0.1)); await f.up();
    const want = [ids[0].filter(x => x !== c), [c, ...ids[1]]];
    assert.deepStrictEqual(await h.ids(), want); assert.deepStrictEqual(await h.drawn(), want); await f.clean();
    // másik oldalra lépve a húzás megszűnik
    await f.hold(await f.at(a)); await page.evaluate(() => { location.hash = location.hash.replace('szekreny', 'korok'); }); await h.settle();
    await f.clean(); await f.up(); assert.strictEqual(await page.locator('.ctable').count(), 1); assert.deepStrictEqual(await h.ids(), want);
  });

  await t('telefon, ujjal: a képernyő széléhez húzva magától görget, lefelé és oldalra is', PHONE, 'haz3f', async (h, page) => {
    await resize(page, { rows: '8', modules: '24' });
    const f = await finger(page), ids = await h.ids(), id = ids[0][0];
    let p = await f.at(id);
    await f.hold(p); await f.wait(300);
    assert.deepStrictEqual(await f.scroll(), [0, 0], 'a felvételtől magától elindult a görgetés');
    await f.to([p[0], 765]); await page.waitForFunction(() => document.querySelector('.rail[data-row="7"]').getBoundingClientRect().bottom < innerHeight - 90);
    const y = (await page.locator('.rail[data-row="7"]').boundingBox()).y + 60;
    await f.to([380, y]); await page.waitForFunction(() => { const w = document.querySelector('.cab-wrap'); return w.scrollLeft + w.clientWidth >= w.scrollWidth - 1; });
    assert.strictEqual(await f.tip(), '8. sor');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'az oldal kiszélesedett');
    await f.up();
    assert.deepStrictEqual((await h.ids())[7], [id]);
    assert(await page.evaluate(() => document.querySelector('.dev.sel').getBoundingClientRect().bottom < document.querySelector('.selbar').getBoundingClientRect().top), 'a gombsor eltakarja a letett készüléket');
    assert((await f.at(id, 0))[0] >= 0, 'a letett készülék oldalra kicsúszott a képernyőről');
    // vissza, felfelé és balra
    await f.hold(await f.at(id)); await f.to([12, 75]);
    await page.waitForFunction(() => scrollY === 0 && document.querySelector('.cab-wrap').scrollLeft === 0);
    p = await f.at(ids[0][1], 0.2); await f.to(p); await f.up();
    assert.deepStrictEqual(await h.ids(), ids);
  });

  await t('telefon, ujjal: hosszú nyomásra nincs rendszermenü, szövegkijelölés és saját húzás', PHONE, 'lakas1f', async (h, page) => {
    const f = await finger(page), id = (await h.ids())[0][0];
    assert.strictEqual(await h.dev(id).evaluate(d => getComputedStyle(d).userSelect), 'none');
    assert.strictEqual(await page.locator('.strip-top').first().evaluate(d => getComputedStyle(d.parentElement.parentElement.parentElement.parentElement).userSelect), 'none');
    const menu = () => h.dev(id).evaluate(d => d.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    await f.down(await f.at(id)); assert.strictEqual(await h.dev(id).getAttribute('draggable'), 'false', 'az iPhone saját húzása megszakítaná');
    assert.strictEqual(await menu(), false); await f.wait(HOLD); assert.strictEqual(await menu(), false); await f.up();
    assert.strictEqual(await menu(), true, 'érintés nélkül a menü nem tiltható');
  });

  await t('gép: az egérhúzás továbbra is működik, tele sorba nem enged, egy lépésben visszavonható', DESKTOP, 'haz3f', async (h, page) => {
    const start = await h.rows(), ids = await h.ids(), [a, b] = ids[1];
    const drag = async (id, to, k) => { const w = (await h.dev(to).boundingBox()).width; await h.dev(id).dragTo(h.dev(to), { targetPosition: { x: w * k, y: 50 } }); await h.settle(); };
    await drag(a, ids[2][1], 0.2);
    assert.deepStrictEqual(await h.ids(), [ids[0], ids[1].slice(1), [ids[2][0], a, ...ids[2].slice(1)], ids[3]]);
    await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await h.rows(), start);
    await drag(a, b, 0.8); assert.deepStrictEqual((await h.ids())[1].slice(0, 2), [b, a]);
    await page.click('[data-act="undo"]'); await h.settle();
    const big = await page.$$eval('.rail[data-row="1"] .dev', ds => ds.find(d => /span [2-9]/.test(d.style.gridColumn)).dataset.id);
    await drag(big, ids[0][1], 0.2); assert.deepStrictEqual(await h.rows(), start);
    assert((await page.locator('#toast.on').innerText()).includes('nincs elég hely')); assert(!(await h.open()));
  });

  await browser.close();
  console.log(n + ' képernyőteszt rendben.');
})().catch(e => { console.error(e); process.exit(1); });
