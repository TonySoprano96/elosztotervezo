// A képernyő tesztjei igazi böngészőben. Futtatás: node tests/screen.test.js [név részlete] [másik részlet] …
// Megadott részletnél csak azok a tesztek futnak, amelyek nevében bármelyik szerepel (pl. "gép", "ujjal", "vezeték"),
// így több részre bontva, egyszerre is futtatható. Részlet nélkül minden teszt lefut.
// Playwright és Chromium kell hozzá; ha nincs a gépen, a teszt üzenettel kimarad (a számítások tesztje ettől még fut).
const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');
const URL_ = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const only = process.argv.slice(2).map(s => s.toLowerCase()).filter(Boolean);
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
    if (only.length && !only.some(s => name.toLowerCase().includes(s))) return;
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
      // Az alkalmazás a húzást képkockánként rajzolja: az utolsó mozdulat után megvárja, hogy ez a képkocka lefusson
      frame: () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))),
      down: async p => { at = p; await send('touchStart', [p]); },
      to: async (p, steps = 8) => { const a = at; for (let i = 1; i <= steps; i++) { at = [a[0] + (p[0] - a[0]) * i / steps, a[1] + (p[1] - a[1]) * i / steps]; await send('touchMove', [at]); await wait(16); } await wait(40); await f.frame(); },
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
      // Egyetlen lépésben olvasva: a szélhez közel tartott ujjnál az alkalmazás minden képkockában új jelet tesz ki,
      // a page.$$eval pedig előbb keres, utána olvas, így a kettő között a megtalált jel kikerülhet az oldalból
      const m = await page.evaluate(() => {
        const box = e => e.getBoundingClientRect(), marks = [...document.querySelectorAll('.drop-mark')], rails = [...document.querySelectorAll('.rail.drop')];
        return { marks: marks.map(e => ({ x: box(e).left + box(e).width / 2, row: +e.closest('.rail').dataset.row })), drop: rails.map(e => +e.dataset.row),
          gap: marks.length ? box(marks[0]).bottom - box(document.querySelector('.ghost .dev')).bottom : 0 };
      });
      assert.strictEqual(m.marks.length, 1, 'nem látszik, hová kerül'); assert.strictEqual(m.marks[0].row, row); assert(Math.abs(m.marks[0].x - x) < 3, 'rossz helyen a jel: ' + m.marks[0].x + ' / ' + x);
      assert.deepStrictEqual(m.drop, [row]);
      assert(m.gap > 70, 'a megemelt készülék eltakarja a célhely jelét');
    };
    // soron belül: az első elé
    await f.hold(await f.at(id)); await f.to(await f.at(first, 0.2));
    await markAt(0, (await f.at(first, 0))[0]); assert.strictEqual(await f.tip(), '1. sor');
    assert.deepStrictEqual(await h.ids(), ids, 'elengedés előtt már változott a terv');
    await f.up();
    let want = [[id, ...ids[0].filter(x => x !== id)], ...ids.slice(1)];
    assert.deepStrictEqual(await h.ids(), want); assert.deepStrictEqual(await h.drawn(), want);
    assert(!(await h.open()), 'húzás után kinyílt a szerkesztő'); await f.clean();
    await page.click('[data-act="undo"]'); await h.settle();
    assert.deepStrictEqual(await h.rows(), start); assert(await undoOff(page), 'több lépés kellett a visszavonáshoz');
    // másik sorba, két készülék közé
    const [a, b] = ids[1];
    await f.hold(await f.at(id)); await f.to(await f.at(b, 0.2));
    await markAt(1, (await f.at(b, 0))[0]); assert.strictEqual(await f.tip(), '2. sor'); await f.up();
    want = [ids[0].filter(x => x !== id), [a, id, ...ids[1].slice(1)], ids[2]];
    assert.deepStrictEqual(await h.ids(), want); assert.deepStrictEqual(await h.drawn(), want);
    const by = rows => Object.fromEntries(rows.flat().map(d => [d.id, d]));
    assert.deepStrictEqual(by(await h.rows()), by(start), 'a kötés vagy más adat megváltozott');
    await page.click('[data-act="undo"]'); await h.settle();
    assert.deepStrictEqual(await h.rows(), start); assert(await undoOff(page));
    // üres helyre: a sor végére
    const slot = await page.locator('.rail[data-row="1"] .slot').last().boundingBox();
    const fk = ids[0][1]; // a kapocs ide szélesebb a szabad helynél
    await f.hold(await f.at(fk)); await f.to([slot.x + slot.width / 2, slot.y + 50]);
    await markAt(1, (await f.at(ids[1][ids[1].length - 1], 1))[0]); await f.up();
    assert.deepStrictEqual(await h.ids(), [ids[0].filter(x => x !== fk), [...ids[1], fk], ids[2]]);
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
    // előbb oldalra görgetve, mert a jobb fele különben a képernyő görgető szélére esik, és a sor elmozdulna az ujj alól
    const side = x => page.evaluate(x => { document.querySelector('.cab-wrap').scrollLeft = x; }, x);
    await side(100); await f.hold(await f.at(a)); await f.to(await f.at(b, 0.6)); assert.strictEqual((await f.scroll())[1], 100); await f.up();
    assert.deepStrictEqual((await h.ids())[0].slice(0, 2), [b, a]);
    await page.click('[data-act="undo"]'); await h.settle(); await side(0);
    // mozdulatlanul, a saját helyén és a szekrény alatt elengedve
    for (const go of [null, () => f.at(a, 0.9), () => f.at(b, 0.1)]) {
      await f.hold(await f.at(a)); if (go) await f.to(await go());
      assert.strictEqual(await f.tip(), 'Marad a helyén'); assert.strictEqual(await page.locator('.drop-mark').count(), 0); await f.up();
      assert.deepStrictEqual(await h.rows(), start); assert(await undoOff(page)); assert(!(await h.open())); await f.clean();
    }
    await page.evaluate(() => { document.querySelector('.cab').scrollIntoView({ block: 'end' }); window.scrollBy(0, 250); }); await h.settle(); // a szekrény alja alatt is maradjon hely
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
    const want = [ids[0].filter(x => x !== c), [c, ...ids[1]], ids[2]];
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
    await f.to([p[0], 600]); // a szélétől elhúzva megáll a görgetés; előbb mérve a sor még elmozdulna az ujj alól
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

  // ---- Vezetékek ----
  // A kirajzolt vezetékek összevetése a tárolt tervvel és a készülékek tényleges helyével
  async function checkWires(h, page) {
    const devs = (await h.rows()).flat().filter(d => d.type !== 'vakfedel');
    const r = await page.evaluate(() => {
      const box = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
      const at = l => { const m = l.getScreenCTM(), P = (x, y) => [m.a * x + m.e, m.d * y + m.f]; return [P(l.x1.baseVal.value, l.y1.baseVal.value), P(l.x2.baseVal.value, l.y2.baseVal.value)]; };
      const cab = document.querySelector('.cab'), devs = {};
      cab.querySelectorAll('.dev[data-id]').forEach(d => { devs[d.dataset.id] = box(d); });
      return {
        devs, cab: box(cab), unfed: [...cab.querySelectorAll('.dev > .nofeed')].map(x => x.parentElement.dataset.id),
        faces: [...cab.querySelectorAll('.face,.k-fokapocs .t,.k-fokapocs .top,.strip-top,.cab-rowhead span')].map(box), tags: [...cab.querySelectorAll('.wires .tag rect')].map(box),
        ducts: [...cab.querySelectorAll('.wires .duct')].map(box), rails: [...cab.querySelectorAll('.rail')].map(box),
        wires: [...cab.querySelectorAll('.wire')].map(w => ({ from: w.dataset.from, to: w.dataset.to, group: w.dataset.group, look: w.getAttribute('stroke') + '/' + w.getAttribute('stroke-dasharray'), segs: [...w.querySelectorAll('line')].map(at) }))
      };
    });
    const near = (a, b, d = 1) => Math.abs(a - b) <= d, inside = (p, b) => p[0] > b.l && p[0] < b.r && p[1] > b.t && p[1] <= b.b;
    const hit = (a, b, s = .5) => a.l < b.r - s && b.l < a.r - s && a.t < b.b - s && b.t < a.b - s;
    assert.deepStrictEqual(r.wires.map(w => [w.from, w.to]).sort(), devs.filter(d => d.feed).map(d => [d.feed, d.id]).sort(), 'nem minden kapcsolat látszik');
    assert.deepStrictEqual(r.unfed.sort(), devs.filter(d => !d.feed).map(d => d.id).sort(), 'rossz a bekötetlenek jelölése');
    for (const w of r.wires) {
      const S = w.segs, start = S[0][0], end = S[S.length - 1][1];
      S.forEach(([a, b], i) => {
        assert(near(a[0], b[0], .1) || near(a[1], b[1], .1), 'nem derékszögű szakasz');
        if (i) assert(near(S[i - 1][1][0], a[0], .1) && near(S[i - 1][1][1], a[1], .1), 'megszakad a vonal');
        const s = { l: Math.min(a[0], b[0]) - 1, r: Math.max(a[0], b[0]) + 1, t: Math.min(a[1], b[1]) - 1, b: Math.max(a[1], b[1]) + 1 };
        assert(!r.faces.some(f => hit(s, f)), 'a vezeték feliratot takar');
        assert(s.l > r.cab.l && s.r < r.cab.r && s.b < r.cab.b, 'a vezeték kilóg a szekrényből');
        if (near(a[1], b[1], .1)) assert(r.ducts.some(d => a[1] > d.t && a[1] < d.b), 'vízszintes szakasz a sávon kívül');
      });
      assert(inside(end, r.devs[w.to]), 'a vezeték nem a készülékhez ér');
      if (w.from !== 'main') assert(inside(start, r.devs[w.from]), 'a vezeték nem a forrásból indul');
    }
    r.ducts.forEach(d => assert(r.rails.some(x => d.t > x.t && d.b < x.b), 'a sáv kilóg a sorból'));
    r.tags.forEach((a, i) => { assert(!r.faces.some(f => hit(a, f)), 'a jel feliratot takar'); assert(!r.tags.some((b, j) => j > i && hit(a, b)), 'egymásra csúszó jelek'); });
    // párhuzamosan futó, különböző forrású vezetékek nem esnek egybe
    const flat = r.wires.flatMap(w => w.segs.map(s => ({ from: w.from, s })));
    for (const x of flat) for (const y of flat) if (x.from < y.from) for (const k of [0, 1]) {
      const [a, b] = x.s, [c, d] = y.s, o = 1 - k;
      if (near(a[k], b[k], .1) && near(c[k], d[k], .1) && Math.abs(a[k] - c[k]) < 3)
        assert(Math.min(Math.max(a[o], b[o]), Math.max(c[o], d[o])) - Math.max(Math.min(a[o], b[o]), Math.min(c[o], d[o])) < 1, 'egybeeső vezetékek');
    }
    const looks = {}; r.wires.forEach(w => { looks[w.group] = w.look; });
    assert.strictEqual(new Set(Object.values(looks)).size, Object.keys(looks).length, 'két csoport egyforma');
    return r;
  }
  // A tárolt terv átírása, majd újranyitása
  async function rewrite(page, fn) {
    await page.evaluate(src => {
      const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k));
      new Function('p', '(' + src + ')(p)')(p); localStorage.setItem(k, JSON.stringify(p));
    }, fn.toString());
    await page.reload(); await page.waitForSelector('.dev');
  }
  // Minden eset egyben: sorok közötti, közbeiktatott, FI utáni FI, kombi mint forrás, bekötetlen, túltöltött sor
  const tangled = p => {
    const [top, r0, r1] = p.rows; r0.unshift(...top.splice(1)); // főkapcsoló és levezető az FI 1 elé
    const m = (type, id, feed, params) => ({ type, id, feed, params: params || {} });
    r0[3].feed = r1[0].id; r0[4].feed = 'k'; r1[1].feed = r0[2].id; r1[2].feed = 'kb'; r1[3].feed = null; r1[0].feed = r0[2].id;
    r0.push(m('kombi', 'kb', 'main')); r1.push(m('magneskapcsolo', 'k', r0[2].id), m('magneskapcsolo', 'nyitott', null), m('egyeb', 'utana', 'nyitott'));
  };

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) {
    for (const tpl of ['lakas1f', 'haz3f']) await t('vezetékek, ' + label + ', ' + tpl + ': minden kapcsolat a helyén, számozva, jelmagyarázattal, a dokumentációban is', device, tpl, async (h, page) => {
      const r = await checkWires(h, page), fis = (await h.rows()).flat().filter(d => d.type === 'fi').length;
      assert.strictEqual(new Set(r.wires.map(w => w.group)).size, fis + 2); // főbetáp, kapocs, FI-k
      const legend = await page.locator('.wire-legend').innerText();
      for (let i = 1; i <= fis; i++) assert(legend.includes('FI ' + i));
      assert(/csak azonosító/.test(legend) && /nem a bekötéshez használandó ér színét/.test(legend));
      const nums = await page.$$eval('.cab .tag:not(.src) text', x => x.map(y => y.textContent));
      assert.strictEqual(nums.length, r.wires.length); assert.strictEqual(new Set(nums).size, fis + 2);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'az oldal vízszintesen kilóg');
      await page.evaluate(() => { location.hash = location.hash.replace('szekreny', 'nyomtat'); }); await page.waitForSelector('.doc');
      assert.strictEqual(await page.locator('.doc .cab .wire').count(), r.wires.length);
      assert((await page.locator('.doc .wire-legend').innerText()).includes('csak azonosító'));
      // nyomtatásban más a szélesség: a jelek ott is a készülékük alatt vannak
      await page.emulateMedia({ media: 'print' });
      assert(await page.evaluate(() => { const d = [...document.querySelectorAll('.doc .cab .dev')].map(x => x.getBoundingClientRect()); return [...document.querySelectorAll('.doc .cab .tag:not(.src) rect')].every(x => { const b = x.getBoundingClientRect(), c = (b.left + b.right) / 2; return d.some(e => c > e.left && c < e.right && b.top >= e.bottom && b.top < e.bottom + 5); }); }));
    });

    await t('vezetékek, ' + label + ': sorok közötti, közbeiktatott, bekötetlen készülék, túltöltött sor és széles szekrény', device, 'lakas1f', async (h, page) => {
      await rewrite(page, tangled);
      assert(await page.locator('.cab-row.over').count() > 0, 'nincs túltöltött sor');
      let r = await checkWires(h, page); assert.deepStrictEqual(r.unfed.length, 2);
      assert(/Nincs bekötve \(2\)/.test(await page.locator('.wire-legend').innerText()));
      assert((await h.dev('nyitott').getAttribute('aria-label')).includes('nincs bekötve'));
      await resize(page, { rows: '3', modules: '24' }); await checkWires(h, page);
      await page.evaluate(() => { document.querySelector('.cab-wrap').scrollLeft = 200; }); await checkWires(h, page);
      if (!device.hasTouch) for (const width of [905, 1700]) { await page.setViewportSize({ width, height: 800 }); await checkWires(h, page); }
    });

    await t('vezetékek, ' + label + ': követik a mozgatást, a törlést és a visszavonást; a kapcsoló megjegyzi az állását', device, 'haz3f', async (h, page) => {
      const c = (await h.rows())[1][1], wire = page.locator('.cab .wire[data-to="' + c.id + '"]'), old = await wire.innerHTML();
      await h.tap(c.id);
      await h.press(h.btn('Mozgatás jobbra')); await h.settle();
      assert.notStrictEqual(await wire.innerHTML(), old); await checkWires(h, page);
      const fi = (await h.rows())[1].find(d => d.type === 'fi'), n = (await h.rows()).flat().filter(d => d.feed === fi.id).length;
      await h.close(); await h.tap(fi.id); await h.press(h.btn('Törlés')); await h.settle();
      assert.strictEqual((await checkWires(h, page)).unfed.length, n);
      const sw = page.locator('[data-act="wires"]');
      await h.press(sw);
      assert.strictEqual(await sw.getAttribute('aria-checked'), 'false'); assert.strictEqual(await page.locator('.cab .wire').count(), 0);
      assert.strictEqual(await page.locator('.dev > .nofeed').count(), n, 'kikapcsolt vezetékeknél is jelölni kell a bekötetlent');
      await page.reload(); await page.waitForSelector('.dev');
      assert.strictEqual(await page.locator('.cab .wire').count(), 0, 'elfelejtette a kapcsoló állását');
      await page.evaluate(() => { location.hash = location.hash.replace('szekreny', 'nyomtat'); }); await page.waitForSelector('.doc');
      assert.strictEqual(await page.locator('.doc .cab .wire').count(), 0); assert.strictEqual(await page.locator('.doc .dev > .nofeed').count(), n);
      await page.evaluate(() => { location.hash = location.hash.replace('nyomtat', 'szekreny'); }); await page.waitForSelector('.dev[data-id]');
      await h.press(sw); await checkWires(h, page);
      await page.reload(); await page.waitForSelector('.dev'); await checkWires(h, page);
    });
  }

  await t('vezetékek, telefon, ujjal: nem fogják el az érintést, húzás után a készülékkel mennek', PHONE, 'lakas1f', async (h, page) => {
    const f = await finger(page), ids = await h.ids(), id = ids[0][ids[0].length - 1];
    const end = () => page.$eval('.cab .wire[data-to="' + id + '"]', w => { const b = w.lastElementChild.getBoundingClientRect(); return [(b.left + b.right) / 2, b.top + 3]; });
    await f.hold(await end()); await f.to(await f.at(ids[1][1], 0.2)); await f.up();
    assert.deepStrictEqual((await h.ids())[1][1], id); await checkWires(h, page);
    // a sávra ejtve is a sorba kerül
    const duct = await page.locator('.duct').first().boundingBox();
    await f.hold(await f.at(id)); await f.to([duct.x + duct.width - 10, duct.y + duct.height / 2]); await f.up();
    assert.deepStrictEqual(await h.ids(), ids);
    const p = await end(); await page.touchscreen.tap(p[0], p[1]); assert(await h.open()); assert.strictEqual(await h.selected(), id);
  });

  // ---- Kötés mód ----
  const bar = page => page.locator('.wiring-bar');
  const feeds = async h => Object.fromEntries((await h.rows()).flat().map(d => [d.id, d.feed]));
  const enter = async (h, page) => { await h.press(page.getByRole('button', { name: 'Kötés mód' })); await bar(page).waitFor(); };
  const inBar = (page, name) => bar(page).getByRole('button', { name, exact: true });
  // Koppintás a rajzon kötés módban: a szerkesztő ilyenkor nem nyílhat meg, a sáv végig látszik
  const hit = async (h, page, id) => {
    await h.press(h.dev(id)); await h.settle();
    assert(!(await h.open()), 'kötés módban kinyílt a szerkesztő');
    const b = await bar(page).boundingBox(), v = page.viewportSize();
    assert(b.x >= 0 && b.x + b.width <= v.width && b.y > 0 && b.y + b.height <= v.height, 'a kötés mód sávja nem látszik');
    const t = await page.locator('#toast').boundingBox();
    assert(t.y + t.height <= b.y, 'az üzenet a sávot takarja');
  };
  const said = page => page.locator('#toast.on').innerText();

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) {
    await t('kötés mód, ' + label + ': egy FI alá több kör egymás után, átkötés, bontás, lépésenkénti visszavonás, ugyanaz a szerkesztőben', device, 'haz3f', async (h, page) => {
      const start = await feeds(h), devs = (await h.rows()).flat(), fis = devs.filter(d => d.type === 'fi'), fi = fis[0], other = devs.filter(d => d.feed === fis[1].id).slice(0, 3), own = devs.find(d => d.feed === fi.id);
      const want = Object.assign({}, start), steps = [start];
      await enter(h, page);
      assert(/1\. lépés/.test(await bar(page).innerText())); assert(await inBar(page, 'Kilépés').isVisible());
      await hit(h, page, fi.id);
      assert(/Forrás: FI 1/.test(await bar(page).innerText())); assert.deepStrictEqual(await feeds(h), start, 'a forrás kiválasztása nem módosíthat');
      for (const d of other) {
        await hit(h, page, d.id); want[d.id] = fi.id; steps.push({ ...want });
        assert.deepStrictEqual(await feeds(h), want);
        assert(/átkötve, FI 2 helyett FI 1/.test(await said(page)), await said(page));
        assert(await h.dev(d.id).evaluate(x => x.classList.contains('linked')), 'nem látszik, hogy innen kötött');
        await checkWires(h, page);
      }
      await hit(h, page, own.id); want[own.id] = null; steps.push({ ...want });
      assert.deepStrictEqual(await feeds(h), want); assert(/bontva/.test(await said(page))); assert(/Nincs bekötve: 1/.test(await bar(page).innerText()));
      await hit(h, page, own.id); want[own.id] = fi.id; steps.push({ ...want });
      assert.deepStrictEqual(await feeds(h), want); assert(/bekötve, forrás: FI 1/.test(await said(page)));
      // forrásváltás a mód elhagyása nélkül
      await h.press(inBar(page, 'Másik forrás')); await hit(h, page, fis[2].id); assert(/Forrás: FI 3/.test(await bar(page).innerText()));
      await hit(h, page, other[0].id); want[other[0].id] = fis[2].id; assert.deepStrictEqual(await feeds(h), want);
      for (const s of steps.reverse()) { await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await feeds(h), s); }
      assert(await undoOff(page)); assert(await bar(page).isVisible(), 'a visszavonás kiléptetett');
      await page.click('[data-act="redo"]'); await h.settle();
      await h.press(inBar(page, 'Kilépés')); assert.strictEqual(await bar(page).count(), 0);
      await h.tap(other[0].id);
      const sel = page.locator('#sheet [data-key="dev:feed"]');
      assert.strictEqual(await sel.inputValue(), fi.id);
      await sel.selectOption(''); await h.settle(); assert.strictEqual((await feeds(h))[other[0].id], null);
      await h.close(); await enter(h, page); await hit(h, page, fi.id);
      assert(!(await h.dev(other[0].id).evaluate(x => x.classList.contains('linked')))); assert(await h.dev(own.id).evaluate(x => x.classList.contains('linked')));
    });

    await t('kötés mód, ' + label + ': főbetáp → főkapcsoló → FI → kombi, a szerkesztőben minden készüléknél látszik és állítható', device, 'lakas1f', async (h, page) => {
      await rewrite(page, p => { p.rows[1].push({ type: 'kombi', id: 'kb', feed: 'main', params: {} }, { type: 'magneskapcsolo', id: 'mk', feed: null, params: {} }); p.rows[0].find(d => d.type === 'fokapcsolo').feed = null; });
      const devs = (await h.rows()).flat(), fk = devs.find(d => d.type === 'fokapcsolo').id, [f1, f2] = devs.filter(d => d.type === 'fi').map(d => d.id);
      await enter(h, page);
      await h.press(inBar(page, 'Főbetáp')); assert(/Forrás: Főbetáp/.test(await bar(page).innerText())); await hit(h, page, fk);
      await h.press(inBar(page, 'Másik forrás')); await hit(h, page, fk); await hit(h, page, f1); await hit(h, page, f2);
      await h.press(inBar(page, 'Másik forrás')); await hit(h, page, f1); await hit(h, page, 'kb'); await hit(h, page, 'mk');
      const now = await feeds(h);
      assert.deepStrictEqual([fk, f1, f2, 'kb', 'mk'].map(x => now[x]), ['main', fk, fk, f1, f1]);
      await h.press(inBar(page, 'Kilépés'));
      const sel = page.locator('#sheet [data-key="dev:feed"]');
      for (const d of (await h.rows()).flat()) { await h.tap(d.id); assert.strictEqual(await sel.inputValue(), d.feed, d.type); await h.close(); }
      await h.tap(fk); assert(/Innen kap betápot: FI 1; FI 2/.test(await page.locator('#sheet .fed').innerText()));
      assert(await sel.locator('option[value="' + f1 + '"]').evaluate(o => o.disabled), 'körbe érő kötés választható');
      await h.close(); await h.tap(f2); await sel.selectOption('mk'); await h.settle();
      assert.strictEqual((await feeds(h))[f2], 'mk'); await h.close(); await checkWires(h, page);
    });

    await t('kötés mód, ' + label + ': a tiltott kötés okát magyar üzenet mondja meg, a terv nem változik', device, 'lakas1f', async (h, page) => {
      await rewrite(page, p => { p.rows[1].push({ type: 'vakfedel', id: 'vak', feed: null, params: {} }); });
      const devs = (await h.rows()).flat(), fi = devs.find(d => d.type === 'fi').id, k = devs.find(d => d.feed === fi).id, start = await feeds(h);
      await enter(h, page);
      await hit(h, page, 'vak'); assert(/Vakfedélről nem lehet betápot adni/.test(await said(page))); assert(/1\. lépés/.test(await bar(page).innerText()));
      await hit(h, page, k);
      await hit(h, page, fi); assert(/önmagába térne vissza/.test(await said(page)));
      await hit(h, page, k); assert(/nem kaphat betápot önmagától/.test(await said(page)));
      await hit(h, page, 'vak'); assert(/vakfedelet nem kell bekötni/.test(await said(page)));
      assert.deepStrictEqual(await feeds(h), start); assert(await undoOff(page));
    });

    await t('kötés mód, ' + label + ': kikapcsolt vezetékeknél is látszanak, kilépés után a kapcsoló és a koppintás a régi', device, 'lakas1f', async (h, page) => {
      const id = (await h.ids())[0][0], fi = (await h.rows()).flat().find(d => d.type === 'fi').id, sw = page.locator('[data-act="wires"]'), wires = page.locator('.cab .wire');
      await h.press(sw); assert.strictEqual(await wires.count(), 0);
      const outs = [() => h.press(inBar(page, 'Kilépés')), () => page.keyboard.press('Escape'),
        async () => { for (const x of ['korok', 'szekreny']) { await page.evaluate(x => { location.hash = location.hash.replace(/[^/]+$/, x); }, x); await h.settle(); } }];
      for (const out of outs) {
        await enter(h, page); await checkWires(h, page); await hit(h, page, fi); await checkWires(h, page);
        await out(); await h.settle();
        assert.strictEqual(await bar(page).count(), 0); assert.strictEqual(await wires.count(), 0); assert.strictEqual(await sw.getAttribute('aria-checked'), 'false');
        assert.strictEqual(await page.locator('.dev.src, .dev.linked').count(), 0); assert.strictEqual(await page.$eval('body', b => b.className), '');
        await h.tap(id); await h.close();
      }
      await page.reload(); await page.waitForSelector('.dev'); assert.strictEqual(await wires.count(), 0);
    });
  }

  await t('kötés mód, telefon, ujjal: görgethető, a görgetés és a hosszú nyomás nem köt és nem mozgat, utána a mozgatás a régi', PHONE, 'haz3f', async (h, page) => {
    const f = await finger(page), start = await h.rows(), id = start[1][2].id, fi = start[2][0].id;
    await enter(h, page); await page.evaluate(() => window.scrollTo(0, 0)); await hit(h, page, fi);
    let p = await f.at(id);
    await f.down(p); await f.to([p[0], p[1] - 200]); await f.up();
    assert((await f.scroll())[0] > 100, 'nem görgethető'); await page.evaluate(() => window.scrollTo(0, 0)); await f.wait(100);
    p = await f.at(id); await f.down(p); await f.to([p[0] - 90, p[1]]); await f.up(); assert((await f.scroll())[1] > 40, 'oldalra nem görgethető');
    await page.evaluate(() => { document.querySelector('.cab-wrap').scrollLeft = 0; }); await f.wait(100);
    p = await f.at(id); await f.down(p); await f.wait(HOLD); assert(!(await f.held()), 'kötés módban megemelkedett'); await f.to([p[0] + 60, p[1] + 60]); await f.up();
    assert.deepStrictEqual(await h.rows(), start);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'az oldal vízszintesen kilóg');
    // a legalsó sor is elérhető a sáv felett, és kötés közben nem mozdul el az ujj alól
    await page.evaluate(() => window.scrollTo(0, 9999)); await h.settle();
    const last = start[3][1].id; assert((await h.dev(last).boundingBox()).y + 116 <= (await bar(page).boundingBox()).y, 'a sáv takarja az alsó sort');
    await page.evaluate(() => window.scrollTo(0, 200)); await h.settle();
    const y = (await h.dev(id).boundingBox()).y; await f.down(await f.at(id)); await f.wait(60); await f.up(); await h.settle();
    assert.strictEqual((await feeds(h))[id], fi); assert(Math.abs((await h.dev(id).boundingBox()).y - y) < 2, 'elmozdult az ujj alól');
    await page.click('[data-act="undo"]'); await h.press(inBar(page, 'Kilépés')); await page.evaluate(() => window.scrollTo(0, 0)); await f.wait(100);
    const [a, b] = start[0].map(d => d.id);
    await f.hold(await f.at(a)); await f.to(await f.at(b, 0.6)); await f.up(); assert.deepStrictEqual((await h.ids())[0].slice(0, 2), [b, a]);
  });

  // ---- Főelosztó kapocs ----
  const goTab = async (h, page, tab) => { await page.evaluate(x => { location.hash = location.hash.replace(/[^/]+$/, x); }, tab); await h.settle(); };
  const poles = page => page.$$eval('.cab .k-fokapocs .tb', x => x.map(y => y.innerText.trim()));
  const L1F = ['L', 'N', 'PE'], L3F = ['L1', 'L2', 'L3', 'N', 'PE'];

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) {
    for (const [tpl, want] of [['lakas1f', L1F], ['haz3f', L3F]]) await t('főelosztó kapocs, ' + label + ', ' + tpl + ': külön kapcsokként látszik mindenhol, az FI-k jele elkülönül a főbetápétól', device, tpl, async (h, page) => {
      const devs = (await h.rows()).flat(), k = devs.find(d => d.type === 'fokapocs'), other = devs.find(d => d.type === 'fokapcsolo');
      assert.deepStrictEqual(await poles(page), want);
      const b = await page.$$eval('.k-fokapocs .tb', x => x.map(y => { const r = y.getBoundingClientRect(); return [r.left, r.right, y.scrollWidth <= y.clientWidth]; }));
      b.forEach((x, i) => { assert(x[2], 'nem fér ki a jel'); if (i) assert(x[0] - b[i - 1][1] >= 3, 'összeérnek a kapcsok'); });
      // kinézet: tetőnként két oszlopban négy-négy nyílás, alul egy nagyobb; a nulla kék, a PE zöld, a fázisok semleges szürkék; a jel nem lóg ki
      const looks = async sel => page.$$eval(sel + ' .k-fokapocs .tb', x => x.map(y => {
        const c = e => e.getBoundingClientRect(), h = [...y.querySelectorAll('.top i')].map(c), T = c(y.querySelector('.top')), t = c(y.querySelector('.t')), g = c(y.querySelector('.big')), B = c(y);
        const [r, G, b] = getComputedStyle(y.querySelector('.top')).backgroundColor.match(/\d+/g).map(Number);
        return { holes: h.length, cols: new Set(h.map(a => Math.round(a.left))).size, rows: new Set(h.map(a => Math.round(a.top))).size,
          fits: h.every(a => a.left >= T.left && a.right <= T.right && a.top >= T.top && a.bottom <= T.bottom) && t.top >= T.bottom && t.bottom <= g.top && g.bottom <= B.bottom && t.left >= B.left && t.right <= B.right && g.width > h[0].width * 1.5,
          color: Math.max(r, G, b) - Math.min(r, G, b) < 20 ? 'szürke' : b > r && b > G ? 'kék' : G > r && G > b ? 'zöld' : 'más' };
      }));
      const look = want.map(x => ({ holes: 8, cols: 2, rows: 4, fits: true, color: x === 'N' ? 'kék' : x === 'PE' ? 'zöld' : 'szürke' }));
      assert.deepStrictEqual(await looks('.cab'), look);
      const wires = page.locator('.cab .wire'), group = id => page.locator('.cab .wire[data-to="' + id + '"]').getAttribute('data-group');
      for (const f of devs.filter(d => d.type === 'fi')) assert.strictEqual(await group(f.id), k.id);
      assert.deepStrictEqual([await group(k.id), await group(other.id)], ['main', 'main']); assert(await wires.count() > 0);
      const legend = (await page.locator('.wire-legend').innerText()).replace(/\s+/g, ' ');
      assert(/B Főbetápról, FI nélkül/.test(legend) && /E Főelosztó kapocsról, FI nélkül/.test(legend), legend);
      await h.tap(k.id);
      assert((await page.locator('#sheet').innerText()).includes('Főelosztó kapocs (' + want.join(', ') + ') · ' + want.length * 2 + ' modul'));
      await page.selectOption('[data-key="dev:params.w"]', '1.3'); await h.settle();
      assert((await page.locator('#sheet').innerText()).includes(Math.ceil(want.length * 1.3) + ' modul')); await checkWires(h, page);
      assert.deepStrictEqual(await looks('.cab'), look);
      await page.selectOption('[data-key="dev:params.w"]', '1'); await h.settle(); await checkWires(h, page); assert.deepStrictEqual(await looks('.cab'), look);
      await h.close(); await page.click('[data-act="undo"]'); await page.click('[data-act="undo"]'); await h.settle();
      await goTab(h, page, 'anyag');
      assert(new RegExp(want.length + ' db').test(await page.locator('.bom tr.it').filter({ hasText: 'Főelosztó kapocs' }).innerText()));
      await goTab(h, page, 'nyomtat'); assert.deepStrictEqual(await poles(page), want); assert.deepStrictEqual(await looks('.doc'), look);
      await goTab(h, page, 'felirat'); assert.deepStrictEqual(await page.locator('.labels .terms i').allTextContents(), want);
      assert((await page.locator('.labels').innerText()).includes('Főelosztó kapocs'));
    });

    await t('főelosztó kapocs, ' + label + ': a betáp váltását követi, túltelt sornál szól, egy lépésben visszavonható', device, 'lakas1f', async (h, page) => {
      const start = await h.rows(), ids = await h.ids();
      await goTab(h, page, 'adatok');
      await h.press(page.getByRole('button', { name: '3F', exact: true })); await h.settle();
      assert(/1\. sorban így nem fér el/.test(await page.locator('#toast.on').innerText()));
      await goTab(h, page, 'szekreny');
      assert.deepStrictEqual(await poles(page), L3F); assert.deepStrictEqual(await h.ids(), ids); assert.deepStrictEqual(await h.drawn(), ids);
      assert.strictEqual(await page.locator('.cab-row.over').count(), 1); await checkWires(h, page);
      await page.reload(); await page.waitForSelector('.dev'); assert.deepStrictEqual(await poles(page), L3F);
      // a sornál szélesebb kapocs sem lóg ki a rajzból
      await resize(page, { modules: '8' }); await checkWires(h, page);
      await page.click('[data-act="undo"]'); await h.settle();
      await goTab(h, page, 'adatok'); await h.press(page.getByRole('button', { name: '1F', exact: true })); await h.settle(); assert.deepStrictEqual(await h.rows(), start);
      await h.press(page.getByRole('button', { name: '3F', exact: true })); await h.settle(); await page.click('[data-act="undo"]'); await h.settle();
      assert.deepStrictEqual(await h.rows(), start);
      await goTab(h, page, 'szekreny'); assert.deepStrictEqual(await poles(page), L1F);
    });

    await t('főelosztó kapocs, ' + label + ': új terv kapoccsal indul; régi tervbe felvéve az FI-k kötés módban köthetők rá', device, 'lakas1f', async (h, page) => {
      // régi terv: nincs benne kapocs, az FI-k a főbetápról mennek
      await rewrite(page, p => { p.rows[0].shift(); p.rows.flat().forEach(d => { if (d.type === 'fi') d.feed = 'main'; }); });
      const start = await feeds(h), fis = (await h.rows()).flat().filter(d => d.type === 'fi').map(d => d.id);
      assert.strictEqual(await page.locator('.k-fokapocs').count(), 0);
      await h.press(page.locator('[data-act="addmenu"]')); await h.press(page.locator('.type[data-type="fokapocs"]')); await h.settle();
      assert(/Kötés mód/.test(await said(page)));
      const k = (await h.rows()).flat().find(d => d.type === 'fokapocs').id;
      assert.deepStrictEqual(await feeds(h), Object.assign({ [k]: 'main' }, start), 'a meglévő kötések megváltoztak');
      await enter(h, page); await hit(h, page, k); for (const f of fis) await hit(h, page, f);
      assert(/átkötve, Főbetáp helyett Főelosztó kapocs/.test(await said(page)));
      assert.deepStrictEqual(await feeds(h), Object.assign({}, start, { [k]: 'main', [fis[0]]: k, [fis[1]]: k })); await checkWires(h, page);
      await h.press(inBar(page, 'Kilépés'));
      await h.tap(fis[0]); assert.strictEqual(await page.locator('#sheet [data-key="dev:feed"]').inputValue(), k); await h.close();
      // új, üres terv
      await page.evaluate(() => { location.hash = '#/'; }); await h.press(page.getByRole('button', { name: 'Új terv' })); await h.settle();
      await h.press(page.getByRole('button', { name: '3F', exact: true })); await h.settle(); await goTab(h, page, 'szekreny');
      assert.deepStrictEqual(await poles(page), L3F);
      await h.press(page.locator('.chip[data-type="fi"]')); await h.settle();
      const now = (await h.rows()).flat(); assert.deepStrictEqual(now.map(d => [d.type, d.feed]), [['fokapocs', 'main'], ['fi', now[0].id]]); await checkWires(h, page);
    });
  }

  // ---- Kötési lista a dokumentációban ----
  // Bekötetlen kör, FI nélküli kör, kombi (FI alatt és forrásként is), közbeiktatott készülék, bekötetlenről táplált készülék
  const mixed = p => {
    const c = p.rows.flat().filter(d => d.type === 'mcb'), fi = p.rows.flat().find(d => d.type === 'fi').id, m = (type, id, feed, name) => Object.assign({ type, id, feed, params: {} }, name ? { circuit: { name } } : {});
    p.cabinet.rows++; p.rows.push([m('magneskapcsolo', 'mk', fi), m('kombi', 'kb', 'main', 'Kombi kör'), m('kombi', 'kf', fi, 'Kombi FI alatt'), m('fi', 'ures', 'main'), m('almero', 'nyitott', null)]);
    c[0].feed = 'mk'; c[1].feed = 'main'; c[2].feed = null; c[3].feed = 'kb'; c[4].feed = 'nyitott';
  };
  const listRows = page => page.$$eval('.doc .wlist tr[data-id]', x => x.map(r => ({ id: r.dataset.id, tag: r.querySelector('.tag text, .nofeed').textContent, sec: r.parentElement.dataset.kind, cells: [...r.cells].map(c => c.innerText.trim()) })));
  // A lista a rajz tényleges vezetékeivel, azok jeleivel és a ✕ jelekkel
  async function checkList(h, page) {
    const devs = (await h.rows()).flat(), rows = await listRows(page);
    const wires = await page.evaluate(() => {
      // magas szekrénynél a nyomtatáshoz sorokra tört másolat is van az oldalban; itt a képernyőn látszó, teljes rajz számít
      const cab = [...document.querySelectorAll('.doc .cab')].filter(c => c.offsetHeight); if (cab.length !== 1) throw new Error('nem egy rajz látszik');
      const w = [...cab[0].querySelectorAll('.wire')], t = [...cab[0].querySelectorAll('.tag:not(.src) text')];
      if (w.length !== t.length) throw new Error('nem minden vezetéknek van jele');
      return w.map((x, i) => [x.dataset.to, t[i].textContent]);
    });
    assert.deepStrictEqual(rows.filter(r => r.tag !== '✕').map(r => [r.id, r.tag]).sort(), wires.sort(), 'a lista nem egyezik a rajz vezetékeivel');
    assert.deepStrictEqual(rows.filter(r => r.tag === '✕').map(r => r.id).sort(), devs.filter(d => d.type !== 'vakfedel' && !d.feed).map(d => d.id).sort());
    assert.strictEqual(await page.locator('.doc .cab-sheet:not(.print-only) .cab .dev > .nofeed').count(), rows.filter(r => r.tag === '✕').length);
    rows.forEach(r => assert.strictEqual(r.sec === 'open', r.tag === '✕'));
    return rows;
  }

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) for (const tpl of ['lakas1f', 'haz3f'])
    await t('kötési lista, ' + label + ', ' + tpl + ': egyezik a rajzzal, a bekötetlen és az FI nélküli kör külön, kikapcsolt vezetékeknél is', device, tpl, async (h, page) => {
      await goTab(h, page, 'nyomtat'); await checkList(h, page);
      assert.strictEqual(await page.locator('.doc .wlist tbody[data-kind="open"], .doc .wlist tbody[data-kind="norcd"]').count(), 0);
      await goTab(h, page, 'szekreny'); await rewrite(page, mixed);
      const c = (await h.rows()).flat().filter(d => d.type === 'mcb');
      await goTab(h, page, 'nyomtat');
      const rows = await checkList(h, page), by = id => { const r = rows.find(x => x.id === id); return [r.sec, r.tag, r.cells[3]]; };
      const kb = rows.find(r => r.id === 'kb').cells[1].split('.')[0];
      const mk = by(c[0].id); assert(/^Mágneskapcsoló/.test(mk[2])); assert.deepStrictEqual(mk.slice(0, 2), ['rcd', '1']);
      assert.deepStrictEqual(by('mk'), ['rcd', '1', 'FI 1']);
      assert.deepStrictEqual(by(c[1].id), ['norcd', 'B', 'Főbetáp']);
      assert.deepStrictEqual(by(c[2].id), ['open', '✕', 'nincs bekötve']);
      assert.deepStrictEqual(by(c[3].id), ['rcd', 'K' + kb, kb + '. kör · Kombi kör']);
      assert.deepStrictEqual(by(c[4].id), ['loose', '?', 'Almérő']);
      assert.deepStrictEqual([by('kb'), by('kf')], [['kombi', 'B', 'Főbetáp'], ['kombi', '1', 'FI 1']]);
      assert((await page.locator('.doc .wlist thead th').nth(1).boundingBox()).width >= 95, 'túl keskeny a név oszlopa');
      const text = await page.locator('.doc .wlist').innerText();
      assert(/Nincs hozzá kötve semmi/.test(text), 'az üres FI nem látszik');
      assert(!/mm²|érszín/.test(text));
      // a körlista FI oszlopa a dokumentációban és a Körök lapon
      const nos = Object.fromEntries((await h.rows()).flat().filter(d => d.circuit).map((d, i) => [d.id, i + 1]));
      const cell = id => page.locator('.doc .circs tbody tr').nth(nos[id] - 1).locator('td').nth(8).innerText();
      assert.deepStrictEqual([await cell(c[1].id), await cell(c[2].id), await cell('kb')], ['nincs FI', 'nincs bekötve', 'saját (kombi)']);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'az oldal vízszintesen kilóg');
      await goTab(h, page, 'korok');
      const line = id => page.locator('.ctable tr[data-id="' + id + '"]').innerText();
      assert(/nincs FI/.test(await line(c[1].id)) && !/nincs bekötve/.test(await line(c[1].id))); assert(/nincs bekötve/.test(await line(c[2].id)));
      // kikapcsolt vezetékeknél a lista ugyanaz marad
      await goTab(h, page, 'szekreny'); await h.press(page.locator('[data-act="wires"]')); await goTab(h, page, 'nyomtat');
      assert.strictEqual(await page.locator('.doc .cab .wire').count(), 0); assert.deepStrictEqual(await listRows(page), rows);
      // nyomtatásban: ismétlődő fejléc, egyben maradó sorok
      await page.emulateMedia({ media: 'print' });
      assert(await page.locator('.doc .wlist').isVisible());
      assert.deepStrictEqual(await page.evaluate(() => [getComputedStyle(document.querySelector('.wlist thead')).display, getComputedStyle(document.querySelector('.wlist tbody tr')).breakInside, getComputedStyle(document.querySelector('.wlist .sec')).breakAfter]), ['table-header-group', 'avoid', 'avoid']);
    });

  // ---- Szekrényrajz nyomtatásban: A4-es oldal 10 mm-es margóval, 190 × 277 mm ----
  const A4 = { width: 718, height: 1046 };
  const sheets = page => page.evaluate(() => [...document.querySelectorAll('.cab-sheet')].filter(s => s.offsetHeight).map(s => {
    const b = s.getBoundingClientRect(), box = s.querySelector('.cab-in').getBoundingClientRect(), cut = s.querySelector('.wire-cut');
    const devs = [...s.querySelectorAll('.dev')].map(d => d.getBoundingClientRect()), rows = [...s.querySelectorAll('.cab-row')];
    // a részbe eső vezetékjelek; mindegyik a készüléke alatt van
    const tags = [...s.querySelectorAll('.tag:not(.src) rect')].map(x => x.getBoundingClientRect()).filter(t => t.top >= box.top && t.bottom <= box.bottom);
    return { top: b.top + scrollY, bottom: b.bottom + scrollY, h: b.height, zoom: +getComputedStyle(s.querySelector('.cab')).zoom, legend: s.querySelectorAll('.legend').length, title: s.querySelector('h2').innerText,
      avoid: [s, ...rows].every(e => getComputedStyle(e).breakInside === 'avoid'), cut: !cut || getComputedStyle(cut).overflow === 'hidden',
      rows: rows.map(r => +r.querySelector('.rail').dataset.row), tags: tags.length,
      placed: tags.every(t => { const c = (t.left + t.right) / 2; return devs.some(d => c > d.left && c < d.right && t.top >= d.bottom - .5 && t.top < d.bottom + 5); }) };
  }));
  const printed = async (h, page) => {
    await goTab(h, page, 'nyomtat'); const screen = await sheets(page);
    assert.strictEqual(screen.length, 1); assert.strictEqual(screen[0].zoom, 1, 'a képernyőn is kisebb lett a rajz');
    const old = page.viewportSize(); await page.setViewportSize(A4); await page.emulateMedia({ media: 'print' });
    const r = await sheets(page), links = await page.locator('.cab-sheet').first().locator('.cab .wire').count();
    await page.emulateMedia({ media: null }); await page.setViewportSize(old);
    assert.deepStrictEqual(r.flatMap(x => x.rows), screen[0].rows, 'hiányzó vagy ismétlődő sor');
    assert.strictEqual(r.reduce((n, x) => n + x.tags, 0), links, 'hiányzó vagy ismétlődő vezeték');
    r.forEach((x, i) => {
      assert(x.h <= A4.height, 'nem fér egy oldalra: ' + x.title + ', ' + x.h); assert(x.avoid && x.cut && x.placed, JSON.stringify(x));
      assert(x.zoom >= .73 && x.zoom <= 1, 'olvashatatlanul kicsi: ' + x.zoom);
      assert.strictEqual(x.legend > 0, i === r.length - 1, 'a jelmagyarázat az utolsó résznél legyen');
    });
    return r;
  };
  for (const tpl of ['lakas1f', 'haz3f']) {
    await t('nyomtatás, ' + tpl + ': a szekrényrajz a jelmagyarázattal együtt az első oldalon marad', PHONE, tpl, async (h, page) => {
      for (const wires of [true, false]) {
        if (!wires) await h.press(page.locator('[data-act="wires"]'));
        const r = await printed(h, page);
        assert.strictEqual(r.length, 1); assert(r[0].bottom <= A4.height, 'kettétörik: ' + r[0].bottom);
        await goTab(h, page, 'szekreny');
      }
    });
  }
  await t('nyomtatás: a magas szekrény rajza sorok között törik, minden sor és vezeték egyszer látszik', DESKTOP, 'haz3f', async (h, page) => {
    await resize(page, { rows: '5', modules: '18' }); assert.strictEqual((await printed(h, page)).length, 1);
    await goTab(h, page, 'szekreny'); await resize(page, { rows: '8', modules: '24' });
    await rewrite(page, p => { const src = p.rows.flat().filter(d => d.circuit).slice(0, 7); let n = 0; for (let r = 4; r < 8; r++) p.rows[r] = src.map(d => ({ ...JSON.parse(JSON.stringify(d)), id: 'uj' + n++ })); });
    const r = await printed(h, page); assert(r.length > 1); assert(r[0].bottom <= A4.height, 'az első rész nem fér a fejléc alá');
    assert.strictEqual(r[0].title, 'Szekrényrajz, 1–' + (r[0].rows.length) + '. sor');
  });

  await t('egyidejűség, telefon: a körök adatait nem változtatja, a megjegyzés is ezt mondja', PHONE, 'lakas1f', async (h, page) => {
    const read = async () => {
      await goTab(h, page, 'szekreny'); await h.tap((await h.rows()).flat().find(d => d.circuit).id);
      const calc = await page.locator('#sheet .calc').innerText(); await h.close(); return calc;
    };
    const before = await read(); assert(/\d A[\s\S]*\d %/.test(before), before);
    await goTab(h, page, 'adatok');
    assert((await page.locator('#app, body').first().innerText()).includes('a kábel és a kismegszakító ellenőrzése mindig a kör teljes áramával számol'));
    await page.fill('[data-key="meta.simultaneity"]', '1'); await page.locator('[data-key="meta.simultaneity"]').blur(); await h.settle();
    assert.strictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])).meta.simultaneity), 1);
    assert.strictEqual(await read(), before);
  });

  await browser.close();
  if (only.length && !n) { console.error('Nincs ilyen nevű teszt: ' + only.join(', ')); process.exit(1); }
  console.log(n + ' képernyőteszt rendben.');
})().catch(e => { console.error(e); process.exit(1); });
