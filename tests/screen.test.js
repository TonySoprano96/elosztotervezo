// A képernyő tesztjei igazi böngészőben. Futtatás: node tests/screen.test.js [név részlete] [másik részlet] …
// Megadott részletnél csak azok a tesztek futnak, amelyek nevében bármelyik szerepel (pl. "gép", "ujjal", "vezeték"),
// így több részre bontva, egyszerre is futtatható. Részlet nélkül minden teszt lefut.
// Playwright és Chromium kell hozzá; ha nincs a gépen, a teszt üzenettel kimarad (a számítások tesztje ettől még fut).
const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');
const pencil = require('./pencil.js');
const URL_ = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
// --resz=2/6: a (névszűrővel kiválasztott) tesztek közül minden hatodik, a másodiktól; a hat rész együtt minden tesztet pontosan egyszer futtat.
const args = process.argv.slice(2).map(s => s.toLowerCase()).filter(Boolean), only = args.filter(s => !s.startsWith('--')), flag = args.find(s => s.startsWith('--'));
const [part, parts] = flag ? (/^--resz=(\d+)\/(\d+)$/.exec(flag) || []).slice(1).map(Number) : [1, 1];
if (!(part >= 1 && part <= parts) || args.filter(s => s.startsWith('--')).length > 1) { console.error('Hibás kapcsoló: ' + args.join(' ') + ' (például --resz=2/6)'); process.exit(1); }
const skip = why => { console.log('– KIHAGYVA: a képernyő tesztjei nem futottak le (' + why + ').'); process.exit(0); };

let chromium;
try { chromium = require('playwright').chromium; } catch (e) {
  if (e.code !== 'MODULE_NOT_FOUND') throw e;
  skip('nincs telepítve a Playwright');
}

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const IPAD = { viewport: { width: 810, height: 1080 }, hasTouch: true, isMobile: true };
const DESKTOP = { viewport: { width: 1280, height: 800 } };
// A vakfedélnek, a nulla és a PE kapocsnak nincs betápja
const takesFeed = d => d.type !== 'vakfedel' && d.type !== 'npeblokk' && !(d.type === 'fokapocs' && /^(N|PE)$/.test(d.params.pole));

(async () => {
  let browser, n = 0, seen = 0;
  try { browser = await chromium.launch(); } catch (e) { skip('a Chromium nem indul: ' + String(e.message).split('\n')[0]); }

  // A sablon bekötve indul (mint egy vezetékek előtti, megnyitott terv: a régi helyzeti szabály szerinti fázisvezetékekkel); raw: ahogy a program adja, vezeték nélkül
  async function t(name, device, tpl, fn, raw) {
    if (only.length && !only.some(s => name.toLowerCase().includes(s))) return;
    if (seen++ % parts !== part - 1) return;
    const ctx = await browser.newContext(device), page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.goto(URL_);
    if (tpl) { await page.click('[data-tpl="' + tpl + '"]'); await page.waitForSelector('.dev'); if (!raw) { await rewrite(page, p => { p.rows.flat().forEach(d => { delete d.feed; }); }); await page.evaluate(() => { const k = 'et.p.' + location.hash.split('/')[2]; localStorage.setItem(k, JSON.stringify(ET.normalize(JSON.parse(localStorage.getItem(k)), ET.DEFAULT_SETTINGS))); }); } } // sablon nélkül a kezdőlapról indul
    const h = helpers(page, !!device.hasTouch);
    try { await fn(h, page); assert.deepStrictEqual(errors, []); } catch (e) { console.error('✗ ' + name); throw e; }
    await ctx.close(); n++; if (process.env.RESZLETES) console.log('✓ ' + name);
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
      const before = await h.rows(); // a sor végén üres hely is van, ott egy lépés csak a helyet változtatja
      await h.press(h.btn('Mozgatás balra')); await h.settle();
      assert.notDeepStrictEqual(await h.rows(), before);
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
      // Ami oldalt kilóg a képernyőről, azt előbb odagörgeti, és úgy fogja meg
      grab: async (id, k) => { await page.$eval('.dev[data-id="' + id + '"]', d => { const w = d.closest('.cab-wrap'), W = w.getBoundingClientRect(), b = d.getBoundingClientRect(); if (b.left < W.left + 50 || b.right > W.right - 50) w.scrollLeft += (b.left + b.right - W.left - W.right) / 2; }); await wait(80); await f.hold(await f.at(id, k)); },
      // Húzás egy ponthoz; ha az oldalt kilóg, a képernyő szélén tartva az alkalmazás görgeti elő, ahogy ujjal is történik
      go: async where => {
        for (let i = 0; i < 60; i++) {
          const p = await where(), [l, r, s, max] = await page.evaluate(() => { const w = document.querySelector('.cab-wrap'), b = w.getBoundingClientRect(); return [b.left, b.right, w.scrollLeft, w.scrollWidth - w.clientWidth]; });
          if ((p[0] > l + 48 || s <= 0) && (p[0] < r - 48 || s >= max - 1)) { await f.to(p); const q = await where(); if (Math.abs(q[0] - p[0]) < 2 && Math.abs(q[1] - p[1]) < 2) return; continue; } // a szélétől elindulva a sor még kicsit elmozdulhat
          await f.to([p[0] <= l + 48 ? l + 4 : r - 4, p[1]], 2);
        }
        assert.fail('nem görgethető oda');
      },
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
        return { marks: marks.map(e => ({ x: box(e).left, row: +e.closest('.rail').dataset.row })), drop: rails.map(e => +e.dataset.row),
          gap: marks.length ? box(marks[0]).bottom - box(document.querySelector('.ghost .dev')).bottom : 0 };
      });
      assert.strictEqual(m.marks.length, 1, 'nem látszik, hová kerül'); assert.strictEqual(m.marks[0].row, row); assert(Math.abs(m.marks[0].x - x) < 3, 'rossz helyen a jel: ' + m.marks[0].x + ' / ' + x);
      assert.deepStrictEqual(m.drop, [row]);
      assert(m.gap > 70, 'a megemelt készülék eltakarja a célhely jelét');
    };
    // a jel bal széle a készülék leendő helyének bal széle
    // soron belül: az első elé
    await f.grab(id); await f.go(() => f.at(first, 0.2));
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
    await f.grab(id); await f.go(() => f.at(b, 0.2));
    await markAt(1, (await f.at(b, 0))[0]); assert.strictEqual(await f.tip(), '2. sor'); await f.up();
    want = [ids[0].filter(x => x !== id), [a, id, ...ids[1].slice(1)], ids[2]];
    assert.deepStrictEqual(await h.ids(), want); assert.deepStrictEqual(await h.drawn(), want);
    const by = rows => Object.fromEntries(rows.flat().map(({ pos, ...d }) => [d.id, d])); // a hely változhat
    assert.deepStrictEqual(by(await h.rows()), by(start), 'a kötés vagy más adat megváltozott');
    await page.click('[data-act="undo"]'); await h.settle();
    assert.deepStrictEqual(await h.rows(), start); assert(await undoOff(page));
    // üres helyre: a sor végére
    const slot = async () => { const b = await page.locator('.rail[data-row="1"] .slot').last().boundingBox(); return [b.x + b.width / 2, b.y + 50]; };
    const fk = ids[0][1]; // a kapocs ide szélesebb a szabad helynél
    await f.grab(fk); await f.go(slot);
    const two = await page.locator('.rail[data-row="1"] .slot').nth(3).boundingBox(); // 2 modul széles, a sor utolsó két helyére kerül
    await markAt(1, two.x); await f.up();
    assert.deepStrictEqual(await h.ids(), [ids[0].filter(x => x !== fk), [...ids[1], fk], ids[2]]);
  });

  await t('telefon, ujjal: tele sorba nem engedi, a helyén vagy a szekrényen kívül elengedve nem változik semmi', PHONE, 'haz3f', async (h, page) => {
    const f = await finger(page), start = await h.rows(), M = await page.locator('.rail[data-row="1"] > *').count();
    const big = await page.$$eval('.rail[data-row="1"] .dev', ds => ds.find(d => /span [2-9]/.test(d.style.gridColumn)).dataset.id);
    assert(await page.locator('.rail[data-row="0"] .slot').count() < 4 && M > 0); // a 4 modulos FI-nek nincs hely
    await f.grab(big); await f.go(() => f.at(start[0][1].id, 0.2));
    assert.strictEqual(await page.locator('.rail.full').getAttribute('data-row'), '0');
    assert.strictEqual(await page.locator('.drop-mark, .rail.drop').count(), 0); assert((await f.tip()).includes('nincs elég hely'));
    await f.up();
    assert((await page.locator('#toast.on').innerText()).includes('nincs elég hely'));
    assert.deepStrictEqual(await h.rows(), start); assert(await undoOff(page)); await f.clean();
    // tele sorban belül viszont átrendezhető
    const [a, b] = start[0].slice(4).map(d => d.id); // a PE kapocs és a főkapcsoló
    // előbb oldalra görgetve, mert a jobb fele különben a képernyő görgető szélére esik, és a sor elmozdulna az ujj alól
    const side = x => page.evaluate(x => { document.querySelector('.cab-wrap').scrollLeft = x; }, x);
    const mid = await page.evaluate(id => { const w = document.querySelector('.cab-wrap'), b = document.querySelector('.dev[data-id="' + id + '"]').getBoundingClientRect(); return Math.round(w.scrollLeft + b.left - w.getBoundingClientRect().left - 90); }, a);
    await side(mid); await f.hold(await f.at(a)); await f.to(await f.at(b, 0.6)); assert.strictEqual((await f.scroll())[1], mid); await f.up();
    assert.deepStrictEqual((await h.ids())[0].slice(4, 6), [b, a]);
    await page.click('[data-act="undo"]'); await h.settle(); await side(0);
    // mozdulatlanul, a saját helyén és a szekrény alatt elengedve
    await side(mid);
    for (const go of [null, () => f.at(a, 0.9), () => f.at(b, 0.1)]) {
      await f.hold(await f.at(a)); if (go) await f.to(await go());
      assert.strictEqual(await f.tip(), 'Marad a helyén'); assert.strictEqual(await page.locator('.drop-mark').count(), 0); await f.up();
      assert.deepStrictEqual(await h.rows(), start); assert(await undoOff(page)); assert(!(await h.open())); await f.clean();
    }
    await page.evaluate(() => { document.querySelector('.cab').scrollIntoView({ block: 'end' }); window.scrollBy(0, 250); document.querySelector('.cab-wrap').scrollLeft = 0; }); await h.settle(); // a szekrény alja alatt is maradjon hely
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
    await page.evaluate(() => window.scrollTo(0, 150)); await f.wait(100); p = await f.at(id); const before = await f.scroll(); // a képernyő közepén, a görgető szélektől távol
    await f.hold(p); await f.to([p[0] - 60, p[1] + 120]); await f.to([p[0] - 40, p[1] + 20]);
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
    const drag = async (id, to, k) => { await page.evaluate(x => { const y = Math.min(...x.map(i => document.querySelector('.dev[data-id="' + i + '"]').getBoundingClientRect().top)); window.scrollBy(0, y - 130); }, [id, to]); /* mindkét sor látszódjon */ const w = (await h.dev(to).boundingBox()).width; await h.dev(id).dragTo(h.dev(to), { targetPosition: { x: w * k, y: 50 } }); await h.settle(); };
    await drag(a, ids[2][1], 0.2);
    assert.deepStrictEqual(await h.ids(), [ids[0], ids[1].slice(1), [ids[2][0], a, ...ids[2].slice(1)], ids[3]]);
    await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await h.rows(), start);
    await drag(a, b, 0.8); assert.deepStrictEqual((await h.ids())[1].slice(0, 2), [b, a]);
    await page.click('[data-act="undo"]'); await h.settle();
    const big = await page.$$eval('.rail[data-row="1"] .dev', ds => ds.find(d => /span [2-9]/.test(d.style.gridColumn)).dataset.id);
    await drag(big, ids[0][1], 0.2); assert.deepStrictEqual(await h.rows(), start);
    assert((await page.locator('#toast.on').innerText()).includes('nincs elég hely')); assert(!(await h.open()));
  });

  // ---- Szabad elhelyezés ----
  const spots = async h => (await h.rows()).map(r => Object.fromEntries(r.map(d => [d.id, d.pos])));
  // A rajzon minden készülék és üres hely pontosan a tárolt modulhelyén van, átfedés nélkül
  async function checkSpots(h, page, root = '.cab') {
    const rows = await h.rows(), drawn = await page.$$eval(root + ' .cab-row', rs => rs.filter(r => r.offsetHeight).map(r => {
      const rail = r.querySelector('.rail'), b = rail.getBoundingClientRect(), M = +getComputedStyle(rail.closest('.cab')).getPropertyValue('--m'), one = (b.width - 5) / M;
      const at = e => { const x = e.getBoundingClientRect(); return [(x.left - b.left - 3) / one, (x.width + 1) / one]; };
      return { M, devs: [...rail.querySelectorAll('.dev')].map(at), slots: [...rail.querySelectorAll('.slot')].map(at), strip: [...r.querySelectorAll('.strip-top > span')].map(e => [e.title, (e.getBoundingClientRect().left - b.left - 3) / one]).filter(x => x[0]) };
    }));
    assert.strictEqual(drawn.length, rows.length);
    drawn.forEach((d, r) => {
      const near = (a, b) => assert(Math.abs(a - b) < .25, r + 1 + '. sor: ' + JSON.stringify([d, rows[r].map(x => x.pos)]));
      assert.strictEqual(d.devs.length, rows[r].length); d.devs.forEach((x, i) => { near(x[0], rows[r][i].pos); near(d.strip[i][1], rows[r][i].pos); });
      const taken = [...d.devs, ...d.slots].flatMap(([x, w]) => Array.from({ length: Math.round(w) }, (_, i) => Math.round(x) + i)).sort((a, b) => a - b);
      assert.deepStrictEqual(taken, Array.from({ length: d.M }, (_, i) => i), 'átfedés vagy hiányzó hely');
    });
  }
  for (const [label, device] of [['telefon, ujjal', PHONE], ['gép, egérrel', DESKTOP]]) {
    await t('szabad elhelyezés, ' + label + ': üres sor közepére és végére tehető, ott marad újranyitás és törlés után is; foglalt helyre nem kerül egymásra', device, 'lakas1f', async (h, page) => {
      const f = device.hasTouch && await finger(page), ids = await h.ids(), [fi, a, b] = ids[1], id = a;
      await resize(page, { rows: '4' });
      const slotAt = async (row, col) => { const x = await page.$eval('.rail[data-row="' + row + '"]', (r, col) => { const b = r.getBoundingClientRect(); return [b.left + 3 + (b.width - 5) / 12 * (col + .5), b.top + 60]; }, col); return x; };
      // a készüléket a közepénél fogva a megadott sor col. modulja fölé viszi; közben a célhely jele a rajzon
      const drag = async (id, row, col, want = col) => {
        await h.dev(id).evaluate(e => { const y = e.getBoundingClientRect().top; if (y > 330 || y < 120) window.scrollBy(0, y - 180); }); await h.settle();
        const from = await h.dev(id).boundingBox(), p = [from.x + from.width / 2, from.y + 58];
        if (f) { await f.grab(id); await f.go(() => slotAt(row, col)); } else { await page.mouse.move(...p); await page.mouse.down(); const q = await slotAt(row, col); await page.mouse.move(q[0] - 5, q[1], { steps: 4 }); await page.mouse.move(...q); await page.waitForTimeout(60); }
        const mark = await page.evaluate(() => { const m = document.querySelector('.drop-mark'), b = m && m.getBoundingClientRect(); return m && [+m.closest('.rail').dataset.row, b.left, b.width]; }), at = await slotAt(row, want - .5);
        assert(mark && mark[0] === row && Math.abs(mark[1] - at[0]) < 3, 'rossz helyen a jel: ' + JSON.stringify([mark, at])); assert(Math.abs(mark[2] - from.width) < 3, 'a jel nem olyan széles, mint a készülék');
        if (f) await f.up(); else await page.mouse.up();
        await h.settle(); assert.strictEqual(await page.locator('.drop-mark, .drop, .dragging').count(), 0);
        await checkSpots(h, page); await checkWires(h, page);
      };
      const start = await spots(h);
      await drag(id, 3, 5); assert.deepStrictEqual((await spots(h))[3], { [id]: 5 });
      const rest = { ...start[1] }; delete rest[id]; assert.deepStrictEqual((await spots(h))[1], rest, 'a sor többi készüléke elcsúszott');
      await drag(id, 3, 11); assert.deepStrictEqual((await spots(h))[3], { [id]: 11 });
      await drag(b, 3, 6); assert.deepStrictEqual((await spots(h))[3], { [b]: 6, [id]: 11 });
      await page.reload(); await page.waitForSelector('.dev'); assert.deepStrictEqual((await spots(h))[3], { [b]: 6, [id]: 11 }); await checkSpots(h, page);
      // foglalt helyre: b mellé, a szomszéd nem mozdul; két összeérő készülék közé: csak a szükséges mozdul
      await drag(fi, 3, 7, 7); assert.deepStrictEqual((await spots(h))[3], { [b]: 6, [fi]: 7, [id]: 11 });
      await drag(id, 3, 7); assert.deepStrictEqual((await spots(h))[3], { [b]: 6, [id]: 7, [fi]: 8 });
      await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual((await spots(h))[3], { [b]: 6, [fi]: 7, [id]: 11 });
      await h.tap(b); await h.press(h.btn('Törlés')); await h.settle(); assert.deepStrictEqual((await spots(h))[3], { [fi]: 7, [id]: 11 }); await checkSpots(h, page);
      // feliratcsík: az üres hely a sor elején és közben is kimarad, valós méretben
      await page.evaluate(() => { location.hash = location.hash.replace('szekreny', 'felirat'); }); await page.waitForSelector('.labels .strip'); await page.setViewportSize({ width: 1280, height: 800 });
      const cells = await page.locator('.labels .strip').last().locator('.cell').evaluateAll(x => x.map(e => [e.classList.contains('gap'), Math.round(e.getBoundingClientRect().width / (17.5 * 96 / 25.4) * 10) / 10]));
      assert.deepStrictEqual(cells, [[true, 7], [false, 2], [true, 2], [false, 1]]);
      // nyomtatott dokumentáció és tartalék
      await page.evaluate(() => { location.hash = location.hash.replace('felirat', 'nyomtat'); }); await page.waitForSelector('.doc'); await checkSpots(h, page, '.doc .cab-sheet:first-of-type');
      await page.emulateMedia({ media: 'print' }); await checkSpots(h, page, '.doc .cab-sheet:first-of-type'); await page.emulateMedia({ media: null }); await page.setViewportSize(device.viewport);
      await page.evaluate(() => { location.hash = location.hash.replace('nyomtat', 'szekreny'); }); await page.waitForSelector('.dev[data-id]');
      const used = (await page.locator('.cab-rowhead span:last-child').allTextContents()).map(x => parseInt(x, 10)); assert.deepStrictEqual(used, [12, 3, 9, 3]);
      assert((await page.locator('.content').innerText()).includes('(' + (48 - 27) + ' modul)'), 'rossz a tartalék');
    });
  }
  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) {
    await t('szabad elhelyezés, ' + label + ': gombokkal egy modult lép, foglaltnál cserél, a szélen sort vált; szélesítéskor nincs átfedés', device, 'lakas1f', async (h, page) => {
      const ids = await h.ids(), [fi, a, b, c, d, e] = ids[1], step = async (dir, n = 1) => { for (let i = 0; i < n; i++) { await h.press(h.btn('Mozgatás ' + dir)); await h.settle(); await h.visible(); } await checkSpots(h, page); };
      await h.tap(e); await step('jobbra', 3); assert.deepStrictEqual((await spots(h))[1], { [fi]: 0, [a]: 2, [b]: 3, [c]: 4, [d]: 5, [e]: 9 });
      await page.reload(); await page.waitForSelector('.dev'); assert.strictEqual((await spots(h))[1][e], 9);
      await h.tap(e); await step('jobbra', 2); assert.strictEqual((await spots(h))[1][e], 11);
      await step('jobbra'); assert.strictEqual((await spots(h))[2][e], 0); await step('balra'); assert.strictEqual((await spots(h))[1][e], 11);
      await h.close(); await h.tap(d); await step('balra'); assert.deepStrictEqual((await spots(h))[1], { [fi]: 0, [a]: 2, [b]: 3, [d]: 4, [c]: 5, [e]: 11 });
      await page.selectOption('[data-key="dev:params.poles"]', '3P'); await h.settle(); await checkSpots(h, page);
      assert.deepStrictEqual((await spots(h))[1], { [fi]: 0, [a]: 2, [b]: 3, [d]: 4, [c]: 7, [e]: 11 });
    });
  }
  await t('szabad elhelyezés, telefon: ha csak szétszórva van hely, összetolja a sort és szól; régi terv balra tömörítve nyílik', PHONE, 'lakas1f', async (h, page) => {
    await rewrite(page, p => { p.rows.flat().forEach(d => { delete d.pos; if (/^(spd|csengotrafo)$/.test(d.type)) d.width = 2; }); });
    await h.tap((await h.ids())[0][4]); await h.press(h.btn('Mozgatás jobbra')); await h.settle(); await h.close(); await checkSpots(h, page); // az első módosításkor tárolódik
    assert.deepStrictEqual((await spots(h)).map(r => Object.values(r)), [[0, 2, 4, 6, 9], [0, 2, 3, 4, 5, 6], [0, 2, 3, 4, 5]]);
    await rewrite(page, p => { p.cabinet.rows = 1; const c = p.rows[1].slice(1, 5); c.forEach((d, i) => { d.pos = i * 3 + 1; d.feed = 'main'; }); p.rows = [c]; });
    await h.press(page.locator('.chip[data-act="addmenu"]')); await h.press(page.locator('.type[data-type="fokapcsolo"]')); await h.settle(); assert.strictEqual((await spots(h))[0][(await h.ids())[0][1]], 2, 'volt egybefüggő hely');
    await rewrite(page, p => { let end = 0; p.rows[0] = p.rows[0].filter(d => d.type === 'mcb'); p.rows[0].push(...[5, 6, 7, 8].map(i => ({ ...JSON.parse(JSON.stringify(p.rows[0][0])), id: 'x' + i }))); p.rows[0].forEach((d, i) => { d.pos = Math.min(i * 2, 11); }); });
    assert.deepStrictEqual(Object.values((await spots(h))[0]), [0, 2, 4, 6, 8, 10, 11, 11]); // a tárolt; megnyitva ezek nem fedhetik egymást
    await h.press(page.locator('.chip[data-act="addmenu"]')); await h.press(page.locator('.type[data-type="fokapcsolo"]')); await h.settle();
    assert(/1\. sorban csak szétszórva volt elég hely/.test(await page.locator('#toast.on').innerText())); await checkSpots(h, page);
    assert.deepStrictEqual(Object.values((await spots(h))[0]), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  // ---- Vezetékek ----
  async function stored(page) { return page.evaluate(() => { const p = ET.normalize(JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])), ET.DEFAULT_SETTINGS); return { wires: p.wires, meta: p.meta, bars: ET.barMap(p) }; }); } // ahogy a program megnyitja
  // A csatlakozópontok, a jelek és a keretek helye: minden a saját készülékén belül van, a pontot semmi nem takarja, a készülékek nem érnek egymásba
  async function checkPoints(h, page, root = '.cab', zoom = 1) {
    const r = await page.evaluate(root => {
      const box = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
      const cab = [...document.querySelectorAll(root)].find(c => c.offsetHeight), p = ET.normalize(JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])), ET.DEFAULT_SETTINGS);
      const devs = [...cab.querySelectorAll('.dev')], list = p.rows.flat();
      if (devs.length !== list.length) throw new Error('nem minden készülék látszik');
      return devs.map((el, i) => {
        const s = getComputedStyle(el), after = getComputedStyle(el, '::after'), d = list[i];
        return { id: d.id, type: d.type, m: ET.modulesOf(d), box: box(el), want: ET.pointsOf(p, d).flatMap(x => (x.side === 'both' ? ['top', 'bottom'] : [x.side]).map(side => [x.id, side, x.at, x.wire, x.name])),
          pts: [...el.querySelectorAll('.pt')].map(x => ({ dev: x.dataset.dev, pt: x.dataset.pt, side: x.dataset.side, text: x.textContent, on: x.classList.contains('on'), fits: x.scrollWidth <= x.clientWidth + 1, box: box(x) })),
          marks: [...el.querySelectorAll('.mark,.nofeed,.role,.fib,.no,.testb,.t')].filter(x => x.offsetHeight).map(x => [x.className, box(x)]),
          shadow: s.boxShadow, outline: s.outlineStyle, overflow: s.overflow, frame: after.content === 'none' ? null : ['top', 'right', 'bottom', 'left'].map(k => after[k]).join() + '/' + after.boxShadow, framed: /\b(sel|src|linked)\b/.test(el.className) };
      });
    }, root);
    const hit = (a, b, s = .4) => a.l < b.r - s && b.l < a.r - s && a.t < b.b - s && b.t < a.b - s, within = (a, b, s = .4) => a.l >= b.l - s && a.r <= b.r + s && a.t >= b.t - s && a.b <= b.b + s;
    r.forEach((d, i) => {
      r.forEach((e, j) => { if (j > i) assert(!hit(d.box, e.box), d.type + ' és ' + e.type + ' egymásra lóg'); });
      // a keret belső: a készüléken kívülre csak a házak elmosott árnyéka eshet, kiterjedés nélkül
      assert.strictEqual(d.overflow, 'hidden'); assert.strictEqual(d.outline, 'none');
      for (const s of d.shadow === 'none' ? [] : d.shadow.split(/,(?![^(]*\))/)) assert(/inset/.test(s) || / 0px$/.test(s.trim()), d.type + ' kerete kilóg: ' + s);
      assert.strictEqual(!!d.frame, d.framed); if (d.framed) assert(/^0px,0px,0px,0px\/.*inset$/.test(d.frame), d.frame);
      assert.deepStrictEqual(d.pts.map(x => [x.pt, x.side]).sort(), d.want.map(x => [x[0], x[1]]).sort(), d.type + ' pontjai');
      const W = d.box.r - d.box.l, H = d.box.b - d.box.t;
      d.pts.forEach((x, k) => {
        const [, side, at, wire, name] = d.want.find(w => w[0] === x.pt && w[1] === x.side), c = (x.box.l + x.box.r) / 2, y = (x.box.t + x.box.b) / 2;
        assert.strictEqual(x.dev, d.id); assert(x.text === name || (wire === 'L' && /^L\d?$/.test(x.text)), d.type + ' pontjának jele: ' + x.text);
        assert(Math.abs(c - d.box.l - at / d.m * W) < 1.5, d.type + ' ' + x.pt + ' pontja nincs a helyén'); assert(side === 'top' ? y < d.box.t + H * .16 : y > d.box.b - H * .16);
        assert(within(x.box, d.box) && x.fits && x.box.r - x.box.l >= 8 * zoom, d.type + ' ' + x.pt + ' pontja kilóg vagy nem olvasható');
        d.pts.forEach((z, l) => { if (l > k) assert(!hit(x.box, z.box), d.type + ' pontjai egymásra lógnak'); });
        d.marks.forEach(([cls, b]) => assert(!hit(b, x.box), d.type + ': ' + cls + ' takarja a pontot'));
      });
      d.marks.forEach(([cls, b]) => { if (!/^t$/.test(cls)) assert(within(b, d.box), d.type + ': ' + cls + ' kilóg a készülékből'); });
      const small = d.marks.filter(([cls]) => /mark|nofeed|fib|^no$/.test(cls)); small.forEach(([c, a], k) => small.forEach(([e, b], l) => { if (l > k) assert(!hit(a, b, 1.5), d.type + ': ' + c + ' és ' + e + ' egymáson'); }));
    });
    return r;
  }
  // A kirajzolt vezetékek összevetése a tárolt vezetékekkel és a pontok tényleges helyével
  async function checkWires(h, page, root = '.cab', zoom = 1) {
    const all = (await h.rows()).flat(), devs = all.filter(takesFeed), p = await stored(page), points = await checkPoints(h, page, root, zoom);
    const r = await page.evaluate(root => {
      const box = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
      const cab = [...document.querySelectorAll(root)].find(c => c.offsetHeight), svg = cab.querySelector('svg.wires'), B = svg.getBoundingClientRect(), k = B.height / svg.height.baseVal.value;
      const at = l => { const P = (x, y) => [B.left + x * k, B.top + y * k]; return [P(l.x1.baseVal.value, l.y1.baseVal.value), P(l.x2.baseVal.value, l.y2.baseVal.value)]; }, devs = {};
      cab.querySelectorAll('.dev').forEach((d, i) => { devs[d.querySelector('.pt') ? d.querySelector('.pt').dataset.dev : 'x' + i] = box(d); });
      return {
        devs, cab: box(cab), unfed: [...cab.querySelectorAll('.dev > .nofeed')].map(x => x.parentElement.querySelector('.pt').dataset.dev),
        texts: [...cab.querySelectorAll('.strip-top,.cab-rowhead span,.supply > span')].map(box), supply: [...cab.querySelectorAll('.supply .pt')].map(x => [x.dataset.dev, x.dataset.pt, x.textContent]),
        pts: [...cab.querySelectorAll('.pt')].map(x => ({ key: x.dataset.dev + '|' + x.dataset.pt, side: x.dataset.side, main: x.dataset.dev === 'main', on: x.classList.contains('on'), text: x.textContent, color: x.style.getPropertyValue('--pc'), box: box(x) })),
        ducts: [...cab.querySelectorAll('.wires .duct:not(.sup)')].map(box), head: [...cab.querySelectorAll('.wires .duct.sup')].map(box), rails: [...cab.querySelectorAll('.rail')].map(box),
        wires: [...cab.querySelectorAll('.wire')].map(w => ({ n: +w.dataset.wire, from: w.dataset.from, to: w.dataset.to, a: w.dataset.from + '|' + w.dataset.fromPt, b: w.dataset.to + '|' + w.dataset.toPt, kind: w.dataset.kind, bus: w.dataset.bus, color: w.getAttribute('stroke'), look: w.getAttribute('stroke') + '/' + w.getAttribute('stroke-dasharray'), segs: [...w.querySelectorAll('line')].map(at) }))
      };
    }, root);
    const near = (a, b, d = 1) => Math.abs(a - b) <= d, one = p.meta.supply !== '3F', Ls = one ? ['L'] : ['L1', 'L2', 'L3'];
    const hit = (a, b, s = .5) => a.l < b.r - s && b.l < a.r - s && a.t < b.b - s && b.t < a.b - s;
    // a betáp a szekrény szélén: L (L1, L2, L3), majd N és PE vagy PEN
    assert.deepStrictEqual(r.supply.map(x => x[2]), Ls.concat(p.meta.earthing === 'PEN' ? ['PEN'] : ['N', 'PE'])); assert(r.supply.every(x => x[0] === 'main'));
    const ends = (a, b) => [a, b].sort().join(' – ');
    assert.deepStrictEqual(r.wires.map(w => ends(w.a, w.b)).sort(), p.wires.map(w => ends(w.a.dev + '|' + w.a.pt, w.b.dev + '|' + w.b.pt)).sort(), 'nem minden vezeték látszik');
    r.wires.forEach(w => { const x = p.wires[w.n]; assert.strictEqual(ends(w.a, w.b), ends(x.a.dev + '|' + x.a.pt, x.b.dev + '|' + x.b.pt), 'rossz sorszám'); });
    assert.deepStrictEqual(r.unfed.sort(), devs.filter(d => !d.feed).map(d => d.id).sort(), 'rossz a bekötetlenek jelölése');
    // a betáp iránya: a vezeték a tápláló készüléktől indul (a fázis kapcsai együtt egy forrás)
    const isL = new Set(all.filter(d => d.type === 'fokapocs').map(d => d.id)), same = (x, y) => x === y || (isL.has(x) && isL.has(y));
    for (const d of devs) if (d.feed) assert(p.bars.some(b => b.tines.some(x => x.state === 'on' && x.dev === d.id && /^L/.test(x.kind || 'L'))) || r.wires.some(w => /^L/.test(w.kind) && w.to === d.id && same(w.from, d.feed)), d.type + ': nem látszik, honnan kap betápot');
    const used = new Set(r.wires.flatMap(w => [w.a, w.b]).concat(p.bars.flatMap(b => b.tines.filter(x => x.state === 'on').map(x => x.dev + '|' + x.pt)))); r.pts.forEach(x => assert.strictEqual(x.on, used.has(x.key), x.key + ' bekötöttsége'));
    for (const w of r.wires) {
      const S = w.segs, start = S[0][0], end = S[S.length - 1][1], ownEnds = [[start, w.a], [end, w.b]].map(([e, key]) => {
        const pt = r.pts.find(x => x.key === key && e[0] > x.box.l && e[0] < x.box.r && near(e[1], x.main || x.side === 'bottom' ? x.box.b : x.box.t, 1)); assert(pt, 'a vezeték nem a pontjához ér: ' + w.a + ' → ' + w.b); return pt;
      });
      // a vezető jele mindkét végén olvasható, a színe a pontéval egyezik
      const names = ownEnds.map(x => x.text), want = w.kind === 'L1' && one ? 'L' : w.kind; assert(names.includes(want) || (w.kind === 'PEN' && names.includes('PEN')), w.kind + ': ' + names); if (/^L/.test(w.kind)) assert(names.every(x => x === want || (one && x === 'L1')), names.join()); // egyfázisú tervben a többpólusú készülék pólusa L1
      if (w.kind !== 'PEN') assert.strictEqual(ownEnds.find(x => x.text === want).color, w.color);
      S.forEach(([a, b], i) => {
        assert(near(a[0], b[0], .1) || near(a[1], b[1], .1), 'nem derékszögű szakasz');
        if (i) assert(near(S[i - 1][1][0], a[0], .1) && near(S[i - 1][1][1], a[1], .1), 'megszakad a vonal');
        const s = { l: Math.min(a[0], b[0]) - 1, r: Math.max(a[0], b[0]) + 1, t: Math.min(a[1], b[1]), b: Math.max(a[1], b[1]) }, flat = near(a[1], b[1], .1);
        if (flat) { s.t--; s.b++; }
        assert(!r.texts.some(f => hit(s, f)), 'a vezeték feliratot takar');
        for (const id in r.devs) if (hit(s, r.devs[id])) assert(!flat && (id === w.from || id === w.to) && Math.min(s.b - r.devs[id].t, r.devs[id].b - s.t) <= 4, 'a vezeték készüléken megy át');
        r.pts.forEach(x => assert(!hit(s, x.box, 1), 'a vezeték pontot takar: ' + x.key));
        assert(s.l > r.cab.l && s.r < r.cab.r && s.b < r.cab.b, 'a vezeték kilóg a szekrényből');
        if (flat && !near(a[0], b[0], .1)) assert(r.ducts.some(d => a[1] > d.t && a[1] < d.b) || (w.from === 'main' && r.head.some(d => a[1] > d.t && a[1] < d.b)), 'vízszintes szakasz a csatornán kívül');
      });
      // a felső pont vezetéke a készülék felett, az alsóé alatta fut
      [S[0].slice().reverse(), S[S.length - 1]].forEach(([track, e], i) => { if (!ownEnds[i].main) assert(ownEnds[i].side === 'top' ? track[1] < e[1] : track[1] > e[1]); });
    }
    r.head.forEach(d => assert(r.rails.every(x => d.b <= x.t), 'a betáp sávja készülékre lóg')); // a dokumentációban nincs
    r.ducts.forEach(d => assert(r.rails.some(x => d.t > x.t && d.b < x.b), 'a csatorna kilóg a sorból'));
    // párhuzamosan futó, különböző pontból induló vezetékek nem esnek egybe
    const flat = r.wires.flatMap(w => w.segs.map(s => ({ bus: w.bus, s })));
    for (const x of flat) for (const y of flat) if (x.bus < y.bus) for (const k of [0, 1]) {
      const [a, b] = x.s, [c, d] = y.s, o = 1 - k;
      if (near(a[k], b[k], .1) && near(c[k], d[k], .1) && Math.abs(a[k] - c[k]) < 3 * zoom)
        assert(Math.min(Math.max(a[o], b[o]), Math.max(c[o], d[o])) - Math.max(Math.min(a[o], b[o]), Math.min(c[o], d[o])) < 1, 'egybeeső vezetékek: ' + x.bus + ', ' + y.bus);
    }
    const looks = {}; r.wires.forEach(w => { if (w.kind !== 'L') looks[w.kind] = w.look; }); // L: még ismeretlen fázis, a jele különbözteti meg
    assert.strictEqual(new Set(Object.values(looks)).size, Object.keys(looks).length, 'két vezető egyforma');
    return Object.assign(r, { points });
  }
  // A tárolt terv átírása, majd újranyitása; a vezetékek a megadott betápok (feed) szerint készülnek el újra, mint a vezetékek előtti tervnél
  async function rewrite(page, fn) {
    await page.evaluate(src => {
      const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k));
      new Function('p', '(' + src + ')(p)')(p); delete p.wires; localStorage.setItem(k, JSON.stringify(p));
    }, fn.toString());
    await page.reload(); await page.waitForSelector('.dev');
  }
  // Minden eset egyben: sorok közötti, közbeiktatott, FI utáni FI, kombi mint forrás, bekötetlen, túltöltött sor
  const tangled = p => {
    const [top, r0, r1] = p.rows; r0.unshift(...top.splice(3)); // főkapcsoló és levezető az FI 1 elé
    const m = (type, id, feed, params) => ({ type, id, feed, params: params || {} });
    r0[3].feed = r1[0].id; r0[4].feed = 'k'; r1[1].feed = r0[2].id; r1[2].feed = 'kb'; r1[3].feed = null; r1[0].feed = r0[2].id;
    r0.push(m('kombi', 'kb', 'main')); r1.push(m('magneskapcsolo', 'k', r0[2].id), m('magneskapcsolo', 'nyitott', null), m('egyeb', 'utana', 'nyitott'));
  };

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) {
    for (const tpl of ['lakas1f', 'haz3f']) await t('vezetékek, ' + label + ', ' + tpl + ': minden vezeték a pontjai között, vezetőnként jelölve, FI-jelekkel és jelmagyarázattal, a dokumentációban is', device, tpl, async (h, page) => {
      const r = await checkWires(h, page), devs = (await h.rows()).flat(), fis = devs.filter(d => d.type === 'fi'), n = r.wires.length, Ls = tpl === 'haz3f' ? ['L1', 'L2', 'L3'] : ['L'];
      // melyik FI alatt van: minden készüléken a tápláló FI száma, az FI-n a sajátja; az áramkör száma is ott van
      const marks = () => page.$$eval('.cab .dev', x => x.filter(d => d.offsetHeight).map(d => [(d.querySelector('.fib') || { textContent: '' }).textContent, (d.querySelector('.no') || { textContent: '' }).textContent, getComputedStyle(d.querySelector('.fib') || d).backgroundColor]));
      let no = 0; const seen = await marks(), want = devs.map(d => ['fi' === d.type ? 'FI ' + (fis.indexOf(d) + 1) : fis.some(f => f.id === d.feed) ? 'FI ' + (fis.findIndex(f => f.id === d.feed) + 1) : '', d.circuit ? String(++no) : '']);
      assert.deepStrictEqual(seen.map(x => x.slice(0, 2)), want); assert.strictEqual(new Set(seen.filter(x => x[0]).map(x => x[2])).size, fis.length, 'két FI jele egyforma színű');
      for (const d of devs.filter(x => x.circuit)) assert((await h.dev(d.id).getAttribute('aria-label')).includes('FI ' + (fis.findIndex(f => f.id === d.feed) + 1) + ' alatt'));
      const legend = (await page.locator('.wire-legend').innerText()).replace(/\s+/g, ' ');
      assert(legend.includes(fis.map((f, i) => 'FI ' + (i + 1)).join(' ') + ' melyik FI alatt van'), legend); assert(/alatta annak az FI-nek a jele, amely alatt van/.test(legend));
      for (const x of [...Ls.map(l => l + ' fázis'), 'N nulla', 'PE védőföld']) assert(legend.includes(x), legend);
      assert(/Minden vonal egy vezeték/.test(legend) && legend.includes(tpl === 'haz3f' ? 'L1 fekete, L2 barna, L3 szürke' : 'L fekete')); assert(!/főbetápról|kapocsról/i.test(legend));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'az oldal vízszintesen kilóg');
      await page.evaluate(() => { location.hash = location.hash.replace('szekreny', 'nyomtat'); }); await page.waitForSelector('.doc');
      assert.strictEqual(await page.locator('.doc .cab .wire').count(), n); assert.strictEqual((await page.locator('.doc .wire-legend').innerText()).replace(/\s+/g, ' '), legend.replace(/Minden vonal.*?egymást\. /, ''));
      assert.deepStrictEqual(await marks(), seen); if (!device.hasTouch) await checkWires(h, page, '.doc .cab');
      // nyomtatásban más a szélesség és kisebb a rajz: a vezetékek ott is a pontjaikhoz érnek
      await page.setViewportSize({ width: 703, height: 1031 }); await page.emulateMedia({ media: 'print' });
      await checkWires(h, page, '.doc .cab', await page.locator('.doc .cab').first().evaluate(c => +getComputedStyle(c).zoom));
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
      const c = (await h.rows())[1][1], wire = page.locator('.cab .wire[data-to="' + c.id + '"]').first(), old = await wire.innerHTML();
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
    const end = () => page.$eval('.cab .wire[data-to="' + id + '"]', w => { const b = w.lastElementChild.getBoundingClientRect(); return [(b.left + b.right) / 2, b.bottom - 1]; }); // a készülék tetején, ahol a vezeték a pontjához ér
    await page.evaluate(() => { document.querySelector('.cab-wrap').scrollLeft = 9999; }); await f.wait(80); await f.hold(await end()); await f.go(() => f.at(ids[1][1], 0.2)); await f.up();
    assert.deepStrictEqual((await h.ids())[1][1], id); await checkWires(h, page);
    // a sávra ejtve is a sorba kerül
    const duct = async () => { const b = await page.locator('.duct:not(.sup)').first().boundingBox(); return [b.x + b.width - 10, b.y + b.height / 2]; };
    await f.grab(id); await f.go(duct); await f.up();
    assert.deepStrictEqual(await h.ids(), ids);
    await page.evaluate(() => { document.querySelector('.cab-wrap').scrollLeft = 9999; }); await f.wait(80); const p = await end(); await page.touchscreen.tap(p[0], p[1]); await h.settle(); assert(!(await h.open())); assert.strictEqual(await page.locator('.pt.src').getAttribute('data-dev'), id); // a széle a pontja
    await h.tap(id); assert.strictEqual(await h.selected(), id);
  });

  // ---- Kötés a rajzon, külön mód nélkül ----
  const goTab = async (h, page, tab) => { await page.evaluate(x => { location.hash = location.hash.replace(/[^/]+$/, x); }, tab); await h.settle(); };
  const bar = page => page.locator('.wiring-bar');
  const feeds = async h => Object.fromEntries((await h.rows()).flat().map(d => [d.id, d.feed]));
  const inBar = (page, name) => bar(page).getByRole('button', { name, exact: true });
  // Egy pont megnyomása, ahogy ujjal szokás: nem a jel közepén, hanem a készülék felső vagy alsó sávjában, a ponttól kicsit oldalt és befelé
  // (bal és jobb felé felváltva). Ha nem látszik, előbb odagörget. Utána a szerkesztő zárva; ha van sáv, keskeny, és az üzenet nem takarja.
  let lean = 1;
  const spot = async (page, dev, pt, side) => {
    lean = -lean;
    return page.evaluate(([dev, pt, side, lean]) => {
      const el = [...document.querySelectorAll('.cab .pt')].find(x => x.dataset.dev === dev && x.dataset.pt === pt && (!side || x.dataset.side === side)), box = e => e.getBoundingClientRect(); if (!el) throw new Error('nincs ilyen pont: ' + dev + ' ' + pt);
      const wrap = el.closest('.cab-wrap'), nav = document.querySelector('.cab-nav'), top = Math.max(box(document.querySelector('.topbar')).bottom + 60, nav ? box(nav).bottom + 20 : 0), menu = box(document.querySelector('.tabbar')).top, low = (menu > innerHeight / 2 ? menu : innerHeight) - 130; let b = box(el), w = box(wrap);
      if (b.left < w.left + 30 || b.right > w.right - 30) wrap.scrollLeft += b.left - (w.left + w.right) / 2;
      if (b.top < top || b.bottom > low) window.scrollBy(0, b.top - (top + low) / 2);
      b = box(el); const d = el.closest('.dev'), x = (b.left + b.right) / 2; if (!d) return [x + lean * 14, (b.top + b.bottom) / 2];
      const D = box(d), n = d.querySelectorAll('.pts.' + el.dataset.side + ' .pt').length; return [x + lean * .35 * D.width / n, el.dataset.side === 'top' ? D.top + 38 : D.bottom - 38];
    }, [dev, pt, side, lean]);
  };
  // Nincs kijelölt pont vagy vezeték, a készülékek gombjai a megszokottak
  const nothing = async page => assert.strictEqual(await page.locator('.pt.src, .pt.linked, .pt.can, .pt.off, .wires .pick, .wire.on').count(), 0, 'maradt kijelölés');
  const after = async (h, page) => {
    await h.settle(); assert(!(await h.open()), 'a pontra nyomva kinyílt a szerkesztő');
    if (!(await bar(page).count())) { await nothing(page); return; }
    const b = await bar(page).boundingBox(), v = page.viewportSize(), t = await page.locator('#toast').boundingBox();
    assert(b.x >= 0 && b.x + b.width <= v.width && b.y > 0 && b.y + b.height <= v.height && b.height <= 64, 'a sáv nem látszik vagy túl nagy: ' + JSON.stringify(b)); if (await page.locator('#toast.on').count()) assert(t.y + t.height <= b.y, 'az üzenet a sávot takarja');
  };
  const poke = (page, [x, y]) => page.viewportSize().width < 1000 ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  const tapPt = async (h, page, dev, pt, side) => { await poke(page, await spot(page, dev, pt, side)); await after(h, page); };
  // A tárolt vezetékek, sorrendtől függetlenül összevethető alakban; key: 'készülék.pont' párok
  const key = (...e) => e.sort().join(' – ');
  const wiresOf = async page => (await stored(page)).wires.map(w => key(w.a.dev + '.' + w.a.pt, w.b.dev + '.' + w.b.pt)).sort();
  const cls = (page, dev, pt) => page.evaluate(([d, p]) => [...document.querySelectorAll('.cab .pt')].filter(x => x.dataset.dev === d && x.dataset.pt === p).map(x => ['src', 'linked', 'can', 'off'].filter(c => x.classList.contains(c)).join()).filter((x, i, a) => a.indexOf(x) === i).join('|'), [dev, pt]);
  // Egy kötés: pont, pont, köztes gomb nélkül; utána nincs kijelölés
  const pair = async (h, page, a, b) => { await tapPt(h, page, ...a.split('.')); assert.strictEqual(await cls(page, ...a.split('.')), 'src', a); await tapPt(h, page, ...b.split('.')); await nothing(page); };
  const said = page => page.locator('#toast.on').innerText();

  // A felhasználó szabálya szerinti teljes kézi bekötés a sablon készülékein: kapcsokról a levezető tetejére L és PE, az aljára N;
  // a levezető tetejéről az L az FI-k tetejére, az N is; az FI-k aljáról a fázis a kismegszakítók aljára
  const userWiring = p => {
    const all = p.rows.flat(), three = p.meta.supply === '3F', Ls = three ? ['L1', 'L2', 'L3'] : ['L1'], pt = l => three ? l : 'L', kap = x => all.find(d => d.type === 'fokapocs' && d.params.pole === x), spd = all.find(d => d.type === 'spd'), N = kap('N'), PE = kap('PE');
    const link = (a, x, b, y) => { const r = ET.connect(p, { dev: a.id || a, pt: x }, { dev: b.id || b, pt: y }); if (!r.ok) throw new Error(r.error); };
    p.meta.earthing = MODE; p.wires = []; all.forEach(d => { d.feed = null; });
    Ls.forEach(l => { link('main', l, kap(l), l); link(kap(l), l, spd, 't' + pt(l)); });
    if (MODE === 'PEN') { link('main', 'PEN', PE, 'PE'); link(PE, 'PE', N, 'N'); } else { link('main', 'N', N, 'N'); link('main', 'PE', PE, 'PE'); }
    link(PE, 'PE', spd, 'tPE'); link(N, 'N', spd, 'bN');
    p.rows.forEach(row => { let fi = null; row.forEach(d => {
      if (d.type === 'fi') { fi = d; Ls.forEach(l => link(spd, 't' + pt(l), d, 't' + pt(l))); link(N, 'N', d, 'tN'); }
      else if (d.circuit) (d.params.poles === '3P' ? Ls : [d.circuit.phase]).forEach(l => link(fi, 'b' + pt(l), d, 'b' + (d.params.poles === '3P' ? l : 'L')));
    }); });
  };
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD], ['gép', DESKTOP]]) for (const [tpl, mode] of [['lakas1f', 'N+PE'], ['lakas1f', 'PEN'], ['haz3f', 'N+PE'], ['haz3f', 'PEN']])
    await t('pontok és vezetékek, ' + label + ', ' + tpl + ', ' + mode + ': a felhasználó teljes bekötése a tényleges pontok között, a kijelölés nem lóg a szomszédra', device, tpl, async (h, page) => {
      const run = userWiring.toString().replaceAll('MODE', JSON.stringify(mode)), three = tpl === 'haz3f';
      await page.evaluate(src => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)); new Function('p', '(' + src + ')(p)')(p); localStorage.setItem(k, JSON.stringify(p)); }, run);
      await page.reload(); await page.waitForSelector('.dev');
      const r = await checkWires(h, page), devs = (await h.rows()).flat(), spd = devs.find(d => d.type === 'spd'), fi = devs.find(d => d.type === 'fi'), mcb = devs.find(d => d.type === 'mcb'), find = (from, to, kind) => r.wires.filter(w => w.from === from && w.to === to && w.kind === kind);
      assert.strictEqual(r.wires.length, three ? 44 : 18);
      // a levezetőnél a felhasználó képe szerint: felül L, L, L, föld, alul a 2. pólus alatt N; az FI-be fölül, a kismegszakítóba alul megy
      const at = r.points.find(x => x.id === spd.id), mid = x => ((x.box.l + x.box.r) / 2 - at.box.l) / (at.box.r - at.box.l);
      assert.deepStrictEqual(at.pts.map(x => [x.side, x.text]), three ? [['top', 'L1'], ['top', 'L2'], ['top', 'L3'], ['top', 'PE'], ['bottom', 'N']] : [['top', 'L'], ['top', 'PE'], ['bottom', 'N']]);
      if (three) { const bN = at.pts[4], tL2 = at.pts[1]; assert(Math.abs(mid(bN) - mid(tL2)) < .02 && Math.abs(mid(bN) - .375) < .02, 'az N nem a 2. pólus alatt van'); }
      assert.strictEqual(find(spd.id, fi.id, three ? 'L2' : 'L1').length, 1); assert.strictEqual(find(fi.id, mcb.id, 'L1').length, 1); assert.strictEqual(r.wires.filter(w => w.kind === 'PEN').length, mode === 'PEN' ? 1 : 0);
      assert.strictEqual(new Set(r.wires.filter(w => w.from === fi.id && w.kind === 'L1').map(w => w.bus)).size, 1, 'az FI-ről induló azonos fázis nem közös sínen megy');
      // színek: a nulla kék, a PE zöld, az L1 fekete, az L2 barna, az L3 szürke (a felhasználó döntése)
      const rgb = k => { const c = r.wires.find(w => w.kind === k).color; return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); }, [nr, ng, nb] = rgb('N'), [pr, pg, pb] = rgb('PE');
      assert(nb > nr + 80 && nb > ng + 60, 'a nulla nem kék'); assert(pg > pr + 60 && pg > pb + 40, 'a PE nem zöld'); assert(Math.max(...rgb('L1')) < 40, 'az L1 nem fekete');
      if (three) { const [r2, g2, b2] = rgb('L2'), l3 = rgb('L3'); assert(r2 > g2 + 50 && g2 > b2 + 30 && r2 < 170, 'az L2 nem barna'); assert(Math.max(...l3) - Math.min(...l3) < 25 && Math.min(...l3) > 95 && Math.max(...l3) < 140, 'az L3 nem szürke'); }
      assert.strictEqual(r.wires.length, new Set(r.wires.map(w => w.n)).size); assert(!/^[BE]$/m.test(await page.locator('.cab').innerText()));
      // kijelölve is minden a készülékén belül marad, a szomszéd pontja és jelzése látszik (ellenőrizve minden készüléken)
      for (const id of [fi.id, mcb.id, spd.id, devs[1].id]) { await h.tap(id); await h.close(); const x = (await checkWires(h, page)).points.find(d => d.id === id); assert(x.framed && x.frame); }
      await h.press(page.locator('[data-act="desel"]')); await tapPt(h, page, fi.id, three ? 'bL1' : 'bL'); await checkWires(h, page); assert.strictEqual(await page.locator('.pt.src').count(), 1); assert.strictEqual(await page.locator('.wire.on').count(), r.wires.filter(w => w.from === fi.id && w.kind === 'L1').length);
      await h.press(inBar(page, 'Mégse')); await nothing(page);
      // kikapcsolt vezetékeknél a pontok maradnak (a betápé is), és semmi nem mozdul el
      const places = () => page.$$eval('.cab .dev, .cab .pt', x => x.map(e => { const b = e.getBoundingClientRect(); return [b.left, b.top + scrollY, b.width, b.height].map(Math.round).join(); })), was = await places();
      await h.press(page.locator('[data-act="wires"]')); assert.strictEqual(await page.locator('.cab .wire').count(), 0); assert.strictEqual(await page.locator('.cab .supply .pt').count(), r.supply.length); assert.deepStrictEqual(await places(), was); await checkPoints(h, page); await h.press(page.locator('[data-act="wires"]'));
      await checkWires(h, page);
    });

  // ---- Fázisszínek ----
  for (const [label, device, tpl] of [['telefon', PHONE, 'haz3f'], ['iPad', IPAD, 'haz3f'], ['telefon', PHONE, 'lakas1f']]) await t('fázisszínek, ' + label + ', ' + tpl + ': L1 fekete, L2 barna, L3 szürke mindenhol, a képernyőn folytonos, nyomtatva mintás vonallal', device, tpl, async (h, page) => {
    const three = tpl === 'haz3f', Ls = three ? ['L1', 'L2', 'L3'] : ['L1'], want = { L: '#111418', L1: '#111418', L2: '#8F4714', L3: '#6E7580' }, print = { L1: null, L2: '9px, 3.5px', L3: '2.5px, 2.5px' };
    await page.evaluate(src => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)); new Function('p', '(' + src + ')(p)')(p); const m = p.rows.find(r => r.some(d => d.type === 'fi')).find(d => d.type === 'fi'); const b = ET.suggestBar(p, p.meta.supply === '3F' ? '3P' : '1P', m.id); ET.addBar(p, b); localStorage.setItem(k, JSON.stringify(p)); }, userWiring.toString().replaceAll('MODE', '"N+PE"'));
    await page.reload(); await page.waitForSelector('.dev');
    const look = root => page.evaluate(root => {
      const hex = c => '#' + c.match(/\d+/g).slice(0, 3).map(x => (+x).toString(16).padStart(2, '0')).join('').toUpperCase(), cab = [...document.querySelectorAll(root + ' .cab')].find(c => c.offsetHeight), leg = [...document.querySelectorAll(root + ' .wire-legend')].find(c => c.offsetHeight);
      const line = g => { const s = getComputedStyle(g.querySelector('line')); return [hex(s.stroke), s.strokeDasharray === 'none' ? null : s.strokeDasharray]; };
      return { wires: [...cab.querySelectorAll('.wire[data-kind^="L"]')].map(w => [w.dataset.kind, ...line(w)]), pts: [...cab.querySelectorAll('.pt')].filter(x => /^L/.test(x.textContent)).map(x => { const s = getComputedStyle(x); return [x.textContent, x.classList.contains('on'), hex(s.borderTopColor), hex(x.classList.contains('on') ? s.backgroundColor : s.color), hex(x.classList.contains('on') ? s.color : s.backgroundColor)]; }),
        key: [...leg.querySelectorAll('.cond')].filter(x => x.querySelector('.pt') && /^L/.test(x.querySelector('.pt').textContent)).map(x => [x.querySelector('.pt').textContent, hex(getComputedStyle(x.querySelector('.pt')).backgroundColor), ...line(x.querySelector('svg'))]),
        comb: [...cab.querySelectorAll('.comb-t text.live.on')].map(x => [x.textContent, hex(getComputedStyle(x.previousElementSibling).fill), hex(getComputedStyle(x).fill)]) };
    }, root);
    const check = async (root, dashed) => {
      const x = await look(root), dash = k => dashed ? print[k] : null; assert.deepStrictEqual([...new Set(x.wires.map(w => w[0]))].sort(), Ls);
      x.wires.forEach(w => assert.deepStrictEqual(w, [w[0], want[w[0]], dash(w[0])])); x.pts.forEach(p => assert.deepStrictEqual(p.slice(2), [want[p[0]], want[p[0]], '#FFFFFF'], p.join()));
      assert.deepStrictEqual(x.key, Ls.map(l => [three ? l : 'L', want[l], want[l], dash(l)])); assert(x.comb.length >= (three ? 3 : 1)); x.comb.forEach(c => assert.deepStrictEqual(c.slice(1), [want[c[0]], '#FFFFFF']));
    };
    await check('#app', false);
    // olvasható: fehér felirat a színen, a vonal a csatorna alapján, és a fázisok egymáshoz képest
    const lum = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
    for (const l of Ls) { assert(ratio(want[l], '#FFFFFF') >= 4.5, l + ' felirata'); assert(ratio(want[l], '#EEF0EC') >= 3.5, l + ' vonala'); } assert(ratio(want.L1, want.L3) > 3 && ratio(want.L1, want.L2) > 2 && ratio(want.L2, want.L3) > 1.4);
    // kijelölt pontnál a többi vezeték jóval halványabb és vékonyabb: a halvány fekete világosabb, mint az L3 szürkéje
    const fi = (await h.rows()).flat().filter(d => d.type === 'fi')[three ? 1 : 0].id; await tapPt(h, page, fi, three ? 'bL3' : 'bL');
    const w = await page.evaluate(() => { const cab = document.querySelector('.cab'), op = e => { let o = 1; for (; e !== cab; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; }, q = s => [...cab.querySelectorAll(s)].map(g => [op(g), parseFloat(getComputedStyle(g.querySelector('line')).strokeWidth)]); return { on: q('.wire.on'), off: q('.wire:not(.on)') }; });
    assert(w.on.length && w.on.every(x => x[0] === 1 && x[1] > 3) && w.off.every(x => x[0] <= .25 && x[1] < 2), JSON.stringify(w)); await h.press(inBar(page, 'Mégse'));
    await page.emulateMedia({ media: 'print' }); await check('#app', true); await page.emulateMedia({ media: null });
    await goTab(h, page, 'nyomtat'); await check('.doc', false); await page.emulateMedia({ media: 'print' }); await check('.doc', true);
    for (const [k, bg] of await page.$$eval('.wlist .wrow[data-wire-kind^="L"]', x => x.map(r => [r.dataset.wireKind, getComputedStyle(r.querySelector('.pt')).getPropertyValue('--pc').trim()]))) assert.strictEqual(bg, want[k]);
  });

  // ---- Sorba kötés húzással ----
  // A pont helye most (nem görget); a sor első FI-je és utána a kismegszakítói egyszerre látszanak
  const ptAt = (page, dev, pt) => page.evaluate(([d, p]) => { const b = [...document.querySelectorAll('.cab .pt')].filter(x => x.dataset.dev === d && x.dataset.pt === p).pop().getBoundingClientRect(); return [(b.left + b.right) / 2, (b.top + b.bottom) / 2]; }, [dev, pt]);
  const showRow = async (page, id) => { await page.evaluate(id => { const e = document.querySelector('.dev[data-id="' + id + '"]'), w = e.closest('.cab-wrap'); scrollBy(0, e.getBoundingClientRect().top - 330); w.scrollLeft += e.getBoundingClientRect().left - w.getBoundingClientRect().left - 8; }, id); await page.waitForTimeout(120); };
  const PULL = '.pull-layer, .pull-wires, .pt.pull-got, .pt.pull-no, .pt.armed, body.pulling, body.grabbing';
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('sorba kötés, ' + label + ', ujjal: FI → 4 kismegszakító egy húzással, élő előnézettel, egy visszavonással; a rövid tartás is indítja', device, 'haz3f', async (h, page) => {
    const f = await finger(page), row = (await h.rows())[1], fi = row.find(d => d.type === 'fi').id, own = row.filter(d => d.circuit).map(d => d.id), start = await h.rows(), clean = async () => assert.strictEqual(await page.locator(PULL).count(), 0); assert.strictEqual(own.length, 4);
    const want = own.map(x => key(fi + '.bL1', x + '.bL')).sort(), done = async () => { await h.settle(); assert.deepStrictEqual(await wiresOf(page), want); await clean(); await nothing(page); await f.clean(); await checkWires(h, page); (await h.rows()).flat().filter(d => own.includes(d.id)).forEach(d => assert.deepStrictEqual([d.feed, d.circuit.phase], [fi, 'L1'])); };
    // kijelölt pontról azonnal
    assert(/Sorba kötéshez a kijelölt pontról húzz végig a többin/.test(await page.locator('.wire-how').innerText()));
    await tapPt(h, page, fi, 'bL1'); await showRow(page, fi); const sc = await f.scroll(); await f.down(await ptAt(page, fi, 'bL1'));
    for (let i = 0; i < 2; i++) await f.to(await ptAt(page, own[i], 'bL')); assert.strictEqual(await page.locator('.pull-layer b').innerText(), '2 vezeték'); assert.strictEqual(await page.locator('.pt.pull-got').count(), 2); assert.strictEqual(await page.locator('.pull-wires .now').count(), 1);
    assert.deepStrictEqual(await wiresOf(page), [], 'elengedés előtt már kötött'); if (label === 'iPad') assert.deepStrictEqual(await f.scroll(), sc, 'görgetett');
    await f.go(() => ptAt(page, own[3], 'bL')); assert.strictEqual(await page.locator('.pull-layer b').innerText(), '4 vezeték'); await f.up(); await done(); assert(/^4 vezeték bekötve innen: FI 1 alsó L1\.$/.test(await said(page)), await said(page));
    await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await wiresOf(page), []); assert.deepStrictEqual(await h.rows(), start); assert(await undoOff(page)); await page.click('[data-act="redo"]'); await done(); await page.click('[data-act="undo"]'); await h.settle();
    // kijelölés nélkül: 0,25 mp tartás (jelzi), de 0,4 mp előtt húzva. Lassú gépen is pontos: az idő a böngészőben telik
    await showRow(page, fi); const a = await ptAt(page, fi, 'bL1'); await page.evaluate(() => { window.armed = new Promise(r => { const m = new MutationObserver(() => { if (document.querySelector('.pt.armed')) { m.disconnect(); r(); } }); m.observe(document.querySelector('.cab'), { subtree: true, attributes: true }); }); }); await f.down(a); await page.evaluate(() => window.armed); await f.send('touchMove', [[a[0] + 16, a[1]]]);
    await h.settle(); assert.strictEqual(await page.locator('body.pulling').count(), 1, 'a tartás után nem indult'); assert(!(await f.held())); await f.go(() => ptAt(page, own[3], 'bL')); await f.up(); await done();
  }, true);

  await t('sorba kötés, telefon, ujjal: húzás közben az oldal áll, a képernyő szélén megpihenve gördül tovább', PHONE, 'haz3f', async (h, page) => {
    const f = await finger(page), fi = (await h.rows())[1].find(d => d.type === 'fi').id; await tapPt(h, page, fi, 'bL1'); { const [, v] = await ptAt(page, fi, 'bL1'); await page.evaluate(d => window.scrollBy(0, d), v - 350); } await h.settle(); const a = await ptAt(page, fi, 'bL1'), bar = await page.locator('.tabbar').boundingBox(), low = bar.y - 8;
    assert(a[1] < low - 80, 'a pont látszik'); const y = () => page.evaluate(() => scrollY), y0 = await y(); await f.down(a); await f.to([a[0] + 40, a[1]]); assert.strictEqual(await page.locator('body.pulling').count(), 1);
    // a szélre ér, de rögtön vissza: áll (az idő a böngészőben telik); megpihenve gördül
    await f.send('touchMove', [[a[0] + 40, low]]); await page.evaluate(() => new Promise(r => setTimeout(r, 120))); await f.send('touchMove', [[a[0] + 40, a[1] + 40]]); await page.evaluate(() => new Promise(r => setTimeout(r, 500))); assert.strictEqual(await y(), y0, 'áthaladáskor elgördült');
    await f.send('touchMove', [[a[0] + 40, low]]); await page.waitForFunction(v => scrollY > v + 20, y0); await f.send('touchCancel', []); await h.settle();
  }, true);

  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('sorba kötés, ' + label + ', ujjal: a nem köthető kimarad és az üzenet megnevezi; görgetés, hosszú nyomás, megszakított érintés nem köt', device, 'haz3f', async (h, page) => {
    const f = await finger(page), rows = await h.rows(), row = rows[1], fi = row.find(d => d.type === 'fi').id, own = row.filter(d => d.circuit).map(d => d.id), clean = async () => { assert.strictEqual(await page.locator(PULL).count(), 0); await f.clean(); };
    // a második kör már az FI L2 pontján van, az első már innen kap
    await pair(h, page, fi + '.bL2', own[1] + '.bL'); await pair(h, page, fi + '.bL1', own[0] + '.bL'); const w0 = await wiresOf(page), sweep = async () => { await f.down(await ptAt(page, fi, 'bL1')); await f.go(() => ptAt(page, own[3], 'bL')); };
    await tapPt(h, page, fi, 'bL1'); await showRow(page, fi); await sweep(); assert.strictEqual(await page.locator('.pull-layer b').innerText(), '2 vezeték'); assert.strictEqual(await page.locator('.pt.pull-no').count(), 2);
    // megszakítva semmi nem változik, a kijelölés megmarad
    await f.send('touchCancel', []); await h.settle(); await clean(); assert.deepStrictEqual(await wiresOf(page), w0); assert.strictEqual(await cls(page, fi, 'bL1'), 'src');
    // második ujj is megszakítja
    await showRow(page, fi); const a = await ptAt(page, fi, 'bL1'); await f.down(a); await f.to([a[0] + 60, a[1]]); assert.strictEqual(await page.locator('body.pulling').count(), 1); await f.send('touchStart', [[a[0] + 60, a[1]], [a[0], a[1] + 90]]); await h.settle(); await clean(); await f.up(); assert.deepStrictEqual(await wiresOf(page), w0);
    await showRow(page, fi); await sweep(); await f.up(); await h.settle(); assert.deepStrictEqual(await wiresOf(page), w0.concat(own.slice(2).map(x => key(fi + '.bL1', x + '.bL'))).sort()); await clean(); await nothing(page);
    assert(/^2 vezeték bekötve innen: FI 1 alsó L1\. Kimaradt 2: 1\. kör[^()]* \(már be van kötve\), 2\. kör[^()]* \(más fázis\)\.$/.test(await said(page)), await said(page)); const t = await page.locator('#toast').boundingBox(); assert(t.x >= 0 && t.x + t.width <= device.viewport.width);
    await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await wiresOf(page), w0);
    // másik vezető (N) semmit nem köt a kismegszakítókon
    await tapPt(h, page, fi, 'bN'); await showRow(page, fi); await f.down(await ptAt(page, fi, 'bN')); await f.go(() => ptAt(page, own[3], 'bL')); await f.up(); await h.settle(); assert(/^Nem készült kötés\. Kimaradt 4: .*más vezető.* és még 2\.$/.test(await said(page)), await said(page)); assert.deepStrictEqual(await wiresOf(page), w0); assert.strictEqual(await cls(page, fi, 'bN'), 'src'); await h.press(inBar(page, 'Mégse'));
    // tartás nélkül a pontról indulva is görget, oldalra és lefelé
    await showRow(page, fi); let p = await ptAt(page, own[2], 'bL'), s = await f.scroll(); await f.down(p); await f.to([p[0] - 90, p[1]]); await f.up(); assert((await f.scroll())[1] > s[1] + 40, 'oldalra nem görget'); p = await ptAt(page, own[3], 'bL'); s = await f.scroll(); await f.down(p); await f.to([p[0], p[1] - 150]); await f.up(); assert((await f.scroll())[0] > s[0] + 60, 'lefelé nem görget'); await nothing(page);
    // hosszan nyomva a pont sávján is a készülék mozdul, nem kötés készül
    await f.wait(300); await showRow(page, fi); await f.hold(await ptAt(page, own[3], 'bL')); assert.strictEqual(await page.locator('.pt.armed, body.pulling').count(), 0); await f.go(async () => { const q = await f.at(own[0], .2); return [q[0], q[1] + 45]; }); await f.up(); assert.deepStrictEqual((await h.ids())[1].filter(x => own.includes(x)), [own[3], own[0], own[1], own[2]]); await clean(); assert.deepStrictEqual(await wiresOf(page), w0);
  }, true);

  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('sorba kötés, ' + label + ', ujjal: két túlfeszültség-levezetőt egy húzás nem köt össze, koppintva köthető', device, 'lakas1f', async (h, page) => {
    const f = await finger(page), one = (await h.rows()).flat().find(d => d.type === 'spd').id; await page.evaluate(id => { const k = Object.keys(localStorage).find(x => /^et\.p\./.test(x)), p = JSON.parse(localStorage.getItem(k)); const d = JSON.parse(JSON.stringify(ET.find(p, id).dev)); d.id = 'masik'; d.feed = null; if (!ET.withRoom(p, q => ET.addDevice(q, d, id).ok).ok) throw Error('nincs hely ' + JSON.stringify(p.cabinet)); localStorage.setItem(k, JSON.stringify(p)); }, one); await page.reload(); await h.settle();
    const all = (await h.rows()).flat(), [a, b] = all.filter(d => d.type === 'spd').map(d => d.id), T = all.filter(d => d.type === 'fokapocs').pop().id; await tapPt(h, page, T, 'PE'); await showRow(page, T); await f.down(await ptAt(page, T, 'PE')); await f.go(() => ptAt(page, a, 'tPE')); await f.go(() => ptAt(page, b, 'tPE')); await f.up(); await h.settle();
    assert(/^1 vezeték bekötve.*Kimaradt \d+: .*Túlfeszültség-levezető[^:]*\(külön kör\)/.test(await said(page)), await said(page)); const w = await wiresOf(page); assert.strictEqual(w.length, 1); assert(w[0].includes(a) && !w[0].includes(b));
    await pair(h, page, T + '.PE', b + '.tPE'); assert.strictEqual((await wiresOf(page)).length, 2);
  }, true);

  await t('sorba kötés, telefon, ujjal: a szélen a sor görög, így a távoli készülék is elérhető; keresztezett sor nem kötődik be; gyűjtősínről minden vezeték külön furatba kerül', PHONE, 'haz3f', async (h, page) => {
    const f = await finger(page), rows = await h.rows(), fis = rows.flat().filter(d => d.type === 'fi').map(d => d.id), r3 = rows[2].filter(d => d.circuit), ones = r3.filter(d => d.params.poles === '1P').map(d => d.id), big = r3.find(d => d.params.poles === '3P').id;
    await tapPt(h, page, fis[1], 'bL1'); await showRow(page, fis[1]); const x0 = (await f.scroll())[1]; await f.down(await ptAt(page, fis[1], 'bL1')); await f.go(() => ptAt(page, big, 'bL3')); assert((await f.scroll())[1] > x0 + 60, 'nem görgetett'); await f.up(); await h.settle();
    assert.deepStrictEqual(await wiresOf(page), ones.map(x => key(fis[1] + '.bL1', x + '.bL')).concat(key(fis[1] + '.bL1', big + '.bL1')).sort()); assert(!/Kimaradt/.test(await said(page)), await said(page)); await page.click('[data-act="undo"]'); await h.settle();
    // másik sorba lefelé átmenve a közbenső pontok kimaradnak
    const own = rows[1].filter(d => d.circuit).map(d => d.id); await tapPt(h, page, fis[0], 'bL1'); await showRow(page, fis[0]); const a = await ptAt(page, fis[0], 'bL1'), c = await ptAt(page, ones[1], 'bL'); await f.down(a); await f.to([a[0], a[1] + 56]); await f.to([c[0], a[1] + 56]); await f.to(c, 14); await f.up(); await h.settle(); assert.deepStrictEqual(await wiresOf(page), [key(fis[0] + '.bL1', ones[1] + '.bL')]); await page.click('[data-act="undo"]'); await h.settle();
    // nullasín: az FI-k felső N pontjai egy húzással
    const bus = await page.evaluate(() => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)), b = ET.addBusbar(p, 'N').bar; ET.moveBusbar(p, b.id, 3, 0); localStorage.setItem(k, JSON.stringify(p)); return b.id; }); await page.reload(); await page.waitForSelector('.dev');
    await spot(page, bus, 'f1'); await poke(page, await ptAt(page, bus, 'f1')); await after(h, page); assert.strictEqual(await cls(page, bus, 'f1'), 'src'); await page.evaluate(id => { document.querySelector('.cab-wrap').scrollLeft = 60; scrollBy(0, document.querySelector('.bb').getBoundingClientRect().top - 400); }, bus); await f.wait(120); await f.down(await ptAt(page, bus, 'f1')); const low = await ptAt(page, fis[2], 'tN'); await f.to([low[0] - 20, low[1]]); await f.to(low); await f.to([low[0] + 4, low[1]]); await f.wait(260); await f.go(() => ptAt(page, fis[3], 'tN')); await f.up(); await h.settle();
    assert.deepStrictEqual(await wiresOf(page), [key(bus + '.f1', fis[2] + '.tN'), key(bus + '.f2', rows[3].find(d => d.type === 'csengotrafo').id + '.tN'), key(bus + '.f3', fis[3] + '.tN')].sort()); // a két FI közti trafó is útba esik
  }, true);

  // ---- Toll és tenyér: a küldő segéd a tests/pencil.js-ben ----
  const devAt = (page, id, k = .5) => page.$eval('.dev[data-id="' + id + '"]', (d, k) => { const b = d.getBoundingClientRect(); return [b.left + b.width * k, b.top + b.height / 2]; }, k);
  const planOf = page => page.evaluate(() => JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2]))); // a teljes tárolt terv
  const held = page => page.locator('.ghost .dev, .ghost .bb').count();

  // Szilveszter, 2026-12-28: a készülék szélessége hosszú nyomással, a pontok sávján is; koppintva ott kötés indult helyette
  for (const [label, device, how] of [['telefon', PHONE, 'ujj'], ['iPad', IPAD, 'ujj'], ['fekvő iPad', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }, 'ujj'], ['iPad', IPAD, 'toll'], ['gép', DESKTOP, 'egér']]) await t('hosszú nyomás, ' + label + ', ' + how + ': elhúzás nélkül elengedve a szélesség állítható', device, 'haz3f', async (h, page) => {
    await resize(page, { modules: '24' });
    const f = how === 'ujj' && await finger(page), c = how === 'toll' && await pencil(page), pop = page.locator('.wide-pop'), start = await h.rows(), id = start[0][0].id, m = page.mouse;
    const at = k => page.$eval('.dev[data-id="' + id + '"]', (d, k) => { const b = d.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height * k]; }, k);
    const hold = async k => { const p = await at(k); if (f) { if (await page.locator('.pt.src').count()) { await f.down(p); await f.wait(HOLD); } else await f.hold(p); await f.up(); await f.clean(); } else if (c) { await c.rest(); await c.down('toll', p); await c.wait(HOLD); await c.up('toll'); } else { await m.move(...p); await m.down(); await page.waitForTimeout(HOLD); await m.up(); } await h.settle(); };
    const tap = async k => { const p = await at(k); if (f) { await f.down(p); await f.wait(60); await f.up(); } else if (c) { await c.rest(); await c.tap('toll', p); } else await m.click(...p); await h.settle(); };
    const w = async () => (await h.rows()).flat().find(d => d.id === id).params.w, btn = n => pop.getByRole('button', { name: n, exact: true });
    // a pontok sávján, a közepén és alul is ugyanaz nyílik, kötés nem indul, a terv nem változik
    for (const k of [.12, .5, .88]) {
      await hold(k); assert.strictEqual(await pop.count(), 1, 'nem nyílt meg: ' + k); assert.match(await pop.innerText(), /Főelosztó kapocs L1[^]*2 modul széles/); assert.strictEqual(await page.locator('.pt.src').count(), 0); assert(!(await h.open())); assert.deepStrictEqual(await h.rows(), start);
      const b = await pop.boundingBox(), d = await h.dev(id).boundingBox(); assert(b.x >= 0 && b.y >= 0 && b.x + b.width <= device.viewport.width && b.y + b.height <= device.viewport.height, 'kilóg'); assert(b.y >= d.y + d.height || b.y + b.height <= d.y, 'eltakarja a készüléket');
      await tap(.12); assert.strictEqual(await pop.count(), 0); assert.strictEqual(await page.locator('.pt.src').count(), 0, 'a bezáró koppintás kötést indított');
    }
    await hold(.12); const x = await btn('Szélesebb').boundingBox(); await h.press(btn('Szélesebb')); await h.settle(); assert.strictEqual(await w(), 3); assert.match(await pop.innerText(), /3 modul széles[^]*szélesebb nem lehet/); assert(await btn('Szélesebb').isDisabled());
    assert.deepStrictEqual(await btn('Szélesebb').boundingBox(), x, 'elmozdult a gomb');
    await h.press(btn('Keskenyebb')); await h.press(btn('Keskenyebb')); await h.settle(); assert.strictEqual(await w(), 1); assert(await btn('Keskenyebb').isDisabled());
    await h.press(btn('Összes adat')); await h.settle(); assert(await h.open()); assert.strictEqual(await pop.count(), 0); await h.close();
    for (let i = 0; i < 3; i++) await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await h.rows(), start);
    // véletlenül kijelölt ponton tartva is
    await tap(.12); assert.strictEqual(await page.locator('.pt.src').count() > 0, true); await hold(.12); assert.strictEqual(await pop.count(), 1, 'kijelölt ponton nem nyílt meg'); await page.keyboard.press('Escape'); assert.strictEqual(await pop.count(), 0);
  });

  await t('toll, iPad: a készülék tartás nélkül húzható; a húzás előtt, közben és utána letett tenyér nem számít; megszakítva nem változik semmi', IPAD, 'lakas1f', async (h, page) => {
    const c = await pencil(page), f = await finger(page), ids = await h.ids(), [a, b] = ids[0], palm = await devAt(page, ids[1][1]), palm2 = await devAt(page, ids[2][0]), swapped = [[b, a, ...ids[0].slice(2)], ids[1], ids[2]];
    const back = async () => { await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await h.ids(), ids); assert(await undoOff(page), 'egynél több lépés készült'); };
    const pull = async () => { await c.to('toll', await devAt(page, b, .9)); assert.strictEqual(await held(page), 1, 'nem emelkedett meg'); assert.strictEqual(await page.locator('.drop-mark').count(), 1); };
    const placed = async () => { await h.settle(); assert.deepStrictEqual(await h.ids(), swapped); assert.deepStrictEqual(await h.drawn(), swapped); await f.clean(); assert(!(await h.open())); };
    // csak a toll
    assert.strictEqual(await c.down('toll', await devAt(page, a)), true, 'a böngésző görgethetne'); assert.strictEqual(await page.locator('.cab.tap [draggable="true"]').count(), 0, 'a böngésző saját húzása indulhat'); await pull(); await c.up('toll'); await placed(); await back();
    // közben leérő, mozgó, majd felemelt vagy a rendszer által elvett tenyér; a toll után is marad egy
    await c.down('toll', await devAt(page, a)); await c.to('toll', await devAt(page, a, .9)); assert.strictEqual(await c.down('tenyér', palm), true); await c.down('él', palm2); await pull(); await c.to('tenyér', [palm[0] + 40, palm[1] + 30]); assert.strictEqual(await held(page), 1); await c.cancel('tenyér'); assert.strictEqual(await held(page), 1, 'a tenyér elvette a készüléket');
    await c.down('tenyér', palm); await c.up('tenyér'); assert.strictEqual(await held(page), 1); await c.up('toll'); await placed(); await c.wait(700); assert.strictEqual(await held(page), 0, 'a lent maradt tenyér megfogott valamit'); await c.up('él'); await placed(); await back();
    // előtte letett tenyér: rövid ideje, és olyan régen, hogy már megemelt egy készüléket
    for (const ms of [50, HOLD]) { await c.rest(); await c.down('tenyér', palm); await c.wait(ms); await c.down('toll', await devAt(page, a)); assert.strictEqual(await held(page), 0); await pull(); await c.up('toll'); await c.up('tenyér'); await placed(); await back(); }
    // megszakadt mozdulat: toll elvéve, háttérbe kerülés
    await c.down('toll', await devAt(page, a)); await pull(); await c.cancel('toll'); await h.settle(); await f.clean(); assert.deepStrictEqual(await h.ids(), ids);
    await c.down('toll', await devAt(page, a)); await pull(); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }); await f.clean(); await c.to('toll', await devAt(page, b, .9)); await c.up('toll'); await h.settle(); await f.clean(); assert.deepStrictEqual(await h.ids(), ids); assert(await undoOff(page)); assert(!(await h.open()));
  });

  await t('toll, iPad: a gyűjtősín tartás nélkül húzható, letett tenyérrel is', IPAD, 'haz3f', async (h, page) => {
    const id = await page.evaluate(() => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)), b = ET.addBusbar(p, 'N').bar; ET.moveBusbar(p, b.id, 1, 0); localStorage.setItem(k, JSON.stringify(p)); return b.id; }); await page.reload(); await page.waitForSelector('.bb');
    const c = await pencil(page), bus = async () => (await planOf(page)).busbars.find(b => b.id === id), o = await bus(), grip = async () => { const b = await page.locator('.bb .bb-b').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const p = await grip(), one = await page.$eval('.cab .rail', r => r.getBoundingClientRect().width - 5) / (await planOf(page)).cabinet.modules;
    await c.down('tenyér', await devAt(page, (await h.ids())[2][1])); await c.down('toll', p); await c.to('toll', [p[0] + one * 2, p[1]]); assert.strictEqual(await held(page), 1, 'nem emelkedett meg'); await c.up('toll'); await c.up('tenyér'); await h.settle();
    const n = await bus(); assert.strictEqual(n.pos, o.pos + 2); assert.strictEqual(n.lane, o.lane); assert.strictEqual(await page.locator('.ghost, .drop-mark, .pt.src').count(), 0); assert(!(await h.open()));
  });

  // ujjal a húzás végén a letiltott touchend miatt a böngésző nem küld kattintást
  for (const how of ['toll', 'ujj']) await t('húzás, iPad, ' + how + ': a villás sín is mozgatható; ahol nem fér el, ott marad', IPAD, 'lakas1f', async (h, page) => {
    await page.evaluate(() => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)); p.wires = []; const r = ET.addBar(p, { kind: '1P', row: 1, side: 'bottom', pos: 0, len: 3 }); if (!r.ok) throw new Error(r.error); ET.addBar(p, { kind: '1P', row: 1, side: 'top', pos: 4, len: 3 }); localStorage.setItem(k, JSON.stringify(p)); }); await page.reload(); await page.waitForSelector('.comb');
    const c = await pencil(page), bars = async () => (await planOf(page)).bars.sort((x, y) => x.id < y.id ? -1 : 1).map(b => [b.row, b.side, b.pos, b.len]), grip = async () => { const b = await page.locator('.comb[data-bar="sin-1"]').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; }, was = await bars(), one = await page.$eval('.cab .rail', r => (r.getBoundingClientRect().width - 5) / 12), hold = () => how === 'ujj' ? c.wait(HOLD) : null; assert.deepStrictEqual(was[0], [1, 'bottom', 0, 3]);
    let p = await grip(); await c.down(how, p); await hold(); await c.to(how, [p[0] + one * 2, p[1]]); await c.frame(); assert.strictEqual(await page.locator('.ghost .comb').count(), 1, 'nem emelkedett meg'); assert.strictEqual(await page.locator('.comb-mark:not(.no)').count(), 1); assert.deepStrictEqual(await bars(), was, 'közben a terv nem változik'); await c.up(how, how === 'toll'); await h.settle();
    assert.deepStrictEqual(await bars(), [[1, 'bottom', 2, 3], was[1]]); assert(!(await h.open())); assert.strictEqual(await page.locator('.ghost, .drop-mark').count(), 0); await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await bars(), was); assert(await undoOff(page), 'egynél több lépés'); await c.rest();
    // a másik sínre húzva: nem fér el, a terv marad
    p = await grip(); await c.down(how, p); await hold(); const top = await page.locator('.comb[data-bar="sin-2"]').boundingBox(); await c.to(how, [top.x + top.width / 2, top.y + top.height / 2]); await c.frame(); assert.strictEqual(await page.locator('.comb-mark.no').count(), 1); await c.up(how, how === 'toll'); await h.settle(); assert.deepStrictEqual(await bars(), was); await c.rest();
    // rövid koppintás: a szerkesztője
    await c.tap(how, await grip()); await h.settle(); assert(await h.open()); assert.strictEqual(await page.locator('#sheet [data-key="bar:pos"]').count(), 1);
  });

  for (const how of ['toll', 'ujj']) await t('húzás, iPad, ' + how + ': nyitott szerkesztő mellett is megfogható a készülék; koppintásra a másik készülék szerkesztője nyílik', IPAD, 'lakas1f', async (h, page) => {
    const c = await pencil(page), ids = await h.ids(), [a, b, y] = ids[0], start = await planOf(page); await c.tap(how, await devAt(page, a)); await h.settle(); assert(await h.open()); await c.rest();
    await c.tap(how, await devAt(page, y)); await h.settle(); assert(await h.open()); assert.strictEqual(await page.locator('.dev.sel').getAttribute('data-id'), y); await c.rest();
    await c.down(how, await devAt(page, a)); if (how === 'ujj') await c.wait(HOLD); await c.to(how, await devAt(page, b, .9)); await c.frame(); assert.strictEqual(await held(page), 1, 'nem emelkedett meg'); assert(!(await h.open())); await c.up(how, how === 'toll'); await h.settle();
    assert.deepStrictEqual((await h.ids())[0].slice(0, 2), [b, a]); assert.strictEqual(await page.locator('.ghost, .drop-mark').count(), 0); await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual((await planOf(page)).rows, start.rows); assert(await undoOff(page));
  });

  await t('toll, iPad: a rövid koppintás pontosan egyszer hat, letett tenyérrel is; a tenyér egyedül semmit nem tesz, az ujj kicsit később megint él', IPAD, 'haz3f', async (h, page) => {
    const c = await pencil(page), row = (await h.rows())[1], fi = row.find(d => d.type === 'fi').id, own = row.filter(d => d.circuit).map(d => d.id), ids = await h.ids(), low = ids[2][1]; await showRow(page, fi);
    const src = () => cls(page, fi, 'bL1'), tapPen = async (dev, pt) => c.tap('toll', await ptAt(page, dev, pt)), top = () => page.evaluate(() => [scrollY, document.querySelector('.cab-wrap').scrollLeft]);
    // pont: kijelöl, újra megnyomva megszűnik; pár: egy vezeték
    await tapPen(fi, 'bL1'); assert.strictEqual(await src(), 'src'); await tapPen(fi, 'bL1'); await nothing(page);
    await c.down('tenyér', await devAt(page, low)); await tapPen(fi, 'bL1'); assert.strictEqual(await src(), 'src'); await tapPen(own[0], 'bL'); await c.up('tenyér'); await h.settle(); const w = [key(fi + '.bL1', own[0] + '.bL')]; assert.deepStrictEqual(await wiresOf(page), w); await nothing(page); assert(!(await h.open()));
    // a kézremegés még koppintás
    await c.down('toll', await ptAt(page, fi, 'bL1')); const q = await ptAt(page, fi, 'bL1'); await c.to('toll', [q[0] + 4, q[1] - 3], 2); await c.up('toll'); assert.strictEqual(await src(), 'src');
    // a tenyér egyedül, a toll után: nem köt, nem szünteti meg a kijelölést, nem nyit és nem fog meg semmit, akármeddig marad
    const before = await planOf(page), same = async () => { await h.settle(); assert.deepStrictEqual(await planOf(page), before); assert.strictEqual(await src(), 'src'); assert(!(await h.open())); assert.strictEqual(await held(page), 0); };
    await c.tap('tenyér', await ptAt(page, own[1], 'bL')); await same(); await tapPen(fi, 'bL1'); await tapPen(fi, 'bL1'); await c.tap('tenyér', await devAt(page, own[2])); await same();
    await tapPen(fi, 'bL1'); await tapPen(fi, 'bL1'); await c.down('tenyér', await devAt(page, own[2])); await c.wait(700); await same(); await c.up('tenyér'); await same();
    await tapPen(fi, 'bL1'); await tapPen(fi, 'bL1'); const undo = await page.locator('[data-act="undo"]').boundingBox(); await c.tap('tenyér', [undo.x + undo.width / 2, undo.y + undo.height / 2]); await same();
    // kicsivel később az ujj megint köt, görget, és középen a szerkesztőt nyitja
    await c.rest(); await poke(page, await ptAt(page, own[1], 'bL')); await h.settle(); assert.strictEqual((await wiresOf(page)).length, 2, 'az ujj nem köt'); await nothing(page);
    const f = await finger(page), p = await devAt(page, own[2]), s = await top(); await tapPen(fi, 'bL1'); await tapPen(fi, 'bL1'); await c.rest(); await f.down(p); await f.to([p[0] - 120, p[1] - 150]); await f.up(); const e = await top(); assert(Math.max(e[0] - s[0], e[1] - s[1]) > 60, 'az ujj nem görget'); await showRow(page, fi);
    await tapPen(fi, 'bL1'); await c.tap('toll', await devAt(page, own[2])); assert(await h.open(), 'a toll nem nyitotta meg a szerkesztőt'); assert.strictEqual(await h.selected(), own[2]); await h.settle(); assert(await h.open()); await c.rest(); await h.close();
    // ahol a böngésző nem adja meg az érintés fajtáját (Android), ott is egyszer számít
    await page.evaluate(() => { window.noTouchType = true; }); await showRow(page, fi); assert.strictEqual(await src(), 'src', 'a szerkesztő megszüntette a kijelölést'); await tapPen(fi, 'bL1'); await nothing(page); await tapPen(fi, 'bL1'); assert.strictEqual(await src(), 'src'); await c.down('toll', await ptAt(page, fi, 'bL1')); await c.down('tenyér', await devAt(page, low)); await c.up('toll'); await c.up('tenyér'); await nothing(page);
  }, true);

  await t('toll, iPad: sorba kötés a kijelölt pontról azonnal, más pontról rövid tartás után; a tenyér előtte, közben és utána sem szakítja meg', IPAD, 'haz3f', async (h, page) => {
    const c = await pencil(page), row = (await h.rows())[1], fi = row.find(d => d.type === 'fi').id, own = row.filter(d => d.circuit).map(d => d.id), low = (await h.ids())[2][1], want = own.map(x => key(fi + '.bL1', x + '.bL')).sort(); await showRow(page, fi);
    const sweep = async mid => { for (let i = 0; i < own.length; i++) { await c.to('toll', await ptAt(page, own[i], 'bL')); if (i === 1 && mid) await mid(); } assert.strictEqual(await page.locator('.pull-layer b').innerText(), '4 vezeték'); };
    const done = async () => { await h.settle(); assert.deepStrictEqual(await wiresOf(page), want); assert.strictEqual(await page.locator(PULL).count(), 0); await nothing(page); assert(!(await h.open())); await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await wiresOf(page), []); assert(await undoOff(page)); await showRow(page, fi); };
    await c.tap('toll', await ptAt(page, fi, 'bL1')); await c.down('toll', await ptAt(page, fi, 'bL1')); await sweep(); await c.up('toll'); await done();
    await c.tap('toll', await ptAt(page, fi, 'bL1')); await c.down('tenyér', await devAt(page, low)); await c.down('toll', await ptAt(page, fi, 'bL1')); await sweep(async () => { await c.down('él', await ptAt(page, own[3], 'bL')); await c.to('él', await devAt(page, own[0])); await c.cancel('tenyér'); }); await c.up('toll'); await c.up('él'); await done();
    await c.down('toll', await ptAt(page, fi, 'bL1')); await c.wait(320); await sweep(); await c.up('toll'); await done();
    // tartás nélkül más pontról a készülék mozdul; megszakítva nem köt, a kijelölés marad
    await c.down('toll', await ptAt(page, own[3], 'bL')); await c.to('toll', await devAt(page, own[0], .2)); assert.strictEqual(await held(page), 1); await c.cancel('toll');
    await c.tap('toll', await ptAt(page, fi, 'bL1')); await c.down('toll', await ptAt(page, fi, 'bL1')); await sweep(); await c.cancel('toll'); await h.settle(); assert.strictEqual(await page.locator(PULL).count(), 0); assert.deepStrictEqual(await wiresOf(page), []); assert.strictEqual(await cls(page, fi, 'bL1'), 'src');
    // Escape után a mozdulat maradéka sem fog meg semmit
    await c.down('toll', await ptAt(page, fi, 'bL1')); await sweep(); await page.keyboard.press('Escape'); await c.to('toll', await devAt(page, own[0])); assert.strictEqual(await held(page), 0); await c.up('toll'); await h.settle(); assert.deepStrictEqual(await wiresOf(page), []); assert(!(await h.open()));
  }, true);

  await t('toll, gép: touch események nélküli toll is húz és koppint, a böngésző saját húzása nem indul el', DESKTOP, 'lakas1f', async (h, page) => {
    const cdp = await page.context().newCDPSession(page), ids = await h.ids(), [a, b] = ids[0], send = (type, [x, y], down) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !down ? 'none' : 'left', buttons: down ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'pen' });
    await page.evaluate(() => { window.native = 0; document.addEventListener('dragstart', () => { window.native++; }, true); });
    const p = await devAt(page, a), q = await devAt(page, b, .9); await send('mouseMoved', p); await send('mousePressed', p, true); for (let i = 1; i <= 8; i++) await send('mouseMoved', [p[0] + (q[0] - p[0]) * i / 8, p[1]], true); await page.waitForTimeout(40); assert.strictEqual(await held(page), 1); await send('mouseReleased', q); await h.settle();
    assert.deepStrictEqual((await h.ids())[0].slice(0, 2), [b, a]); assert.strictEqual(await page.evaluate(() => window.native), 0); assert(!(await h.open()));
    const r = await devAt(page, a); await send('mouseMoved', r); await send('mousePressed', r, true); await send('mouseReleased', r); await h.settle(); assert(await h.open()); assert.strictEqual(await h.selected(), a);
  });

  await t('toll, iPad: a Körök fülön az érintések szűrés nélkül mennek tovább', IPAD, 'lakas1f', async (h, page) => {
    const c = await pencil(page); await goTab(h, page, 'korok'); await page.evaluate(() => { window.got = []; ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click'].forEach(n => document.addEventListener(n, e => window.got.push(n), true)); });
    const p = [400, 20]; await c.down('toll', p); await c.down('ujj', p); await c.up('ujj'); await c.up('toll'); const one = ['pointerdown', 'touchstart'], end = ['pointerup', 'touchend', 'click']; assert.deepStrictEqual(await page.evaluate(() => window.got), [...one, ...one, ...end, ...end]);
  });

  await t('sorba kötés, gép, egérrel: kijelölt pontról azonnal, más pontról rövid tartás után; tartás nélkül a készülék mozdul; Escape megszakítja', DESKTOP, 'haz3f', async (h, page) => {
    const row = (await h.rows())[1], fi = row.find(d => d.type === 'fi').id, own = row.filter(d => d.circuit).map(d => d.id), want = own.map(x => key(fi + '.bL1', x + '.bL')).sort(), clean = async () => { await h.settle(); assert.strictEqual(await page.locator(PULL).count(), 0); await nothing(page); assert(!(await h.open())); };
    const drag = async (hold, up = true) => { await showRow(page, fi); const a = await ptAt(page, fi, 'bL1'), b = await ptAt(page, own[3], 'bL'); await page.mouse.move(...a); await page.mouse.down(); await page.waitForTimeout(hold); await page.mouse.move(a[0] + 12, a[1], { steps: 3 }); await page.mouse.move(...b, { steps: 12 }); await page.waitForTimeout(60); assert.strictEqual(await page.locator('.pull-layer b').innerText(), '4 vezeték'); if (up) await page.mouse.up(); };
    await tapPt(h, page, fi, 'bL1'); await drag(0); await clean(); assert.deepStrictEqual(await wiresOf(page), want); await checkWires(h, page); await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await wiresOf(page), []); assert(await undoOff(page));
    await drag(500); await clean(); assert.deepStrictEqual(await wiresOf(page), want); await page.click('[data-act="undo"]'); await h.settle();
    await drag(500, false); await page.keyboard.press('Escape'); await page.mouse.up(); await clean(); assert.deepStrictEqual(await wiresOf(page), []);
    // utána a sima kattintás és a készülék húzása is él
    await pair(h, page, fi + '.bL1', own[0] + '.bL'); assert.strictEqual((await wiresOf(page)).length, 1);
    await showRow(page, fi); const a = await ptAt(page, own[3], 'bL'), b = await h.dev(own[0]).boundingBox(); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(a[0] - 20, a[1], { steps: 3 }); await page.mouse.move(b.x + 5, a[1], { steps: 8 }); await page.mouse.up(); await h.settle(); assert.strictEqual((await h.ids())[1].filter(x => own.includes(x))[0], own[3]); assert.strictEqual((await wiresOf(page)).length, 1);
  }, true);

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) {
    await t('kötés, ' + label + ': bontás, egy FI alá több kör gomb nélkül és az „Innen többet is” gombbal, lépésenkénti visszavonás, ugyanaz a szerkesztőben', device, 'haz3f', async (h, page) => {
      const start = await feeds(h), w0 = await wiresOf(page), devs = (await h.rows()).flat(), fis = devs.filter(d => d.type === 'fi'), fi = fis[0], own = devs.find(d => d.feed === fi.id && d.circuit.phase === 'L1');
      const other = devs.filter(d => d.feed === fis[1].id && d.params.poles === '1P').slice(0, 3), steps = [w0], want = new Set(w0), same = async msg => assert.deepStrictEqual(await wiresOf(page), [...want].sort(), msg), step = () => steps.push([...want].sort());
      const text = async () => (await bar(page).innerText()).replace(/\s+/g, ' ');
      assert.strictEqual(await page.getByRole('button', { name: /kötés mód/i }).count(), 0); assert(/nyomj meg egy csatlakozópontot/.test(await page.locator('.wire-how').innerText())); assert.strictEqual(await bar(page).count(), 0);
      // bontás: két már összekötött pont megnyomása felajánlja; csak a gomb törli, egyetlen vezeték tűnik el
      const cutOff = async (a, b) => { await tapPt(h, page, ...a.split('.')); await tapPt(h, page, ...b.split('.')); assert(/Már össze vannak kötve/.test(await text())); assert.strictEqual(await page.locator('.wires .pick').count(), 1); await same('a kijelölés nem bonthat'); await h.press(inBar(page, 'Törlés')); await h.settle(); want.delete(key(a, b)); step(); await same(); };
      for (const d of other) { await cutOff(fis[1].id + '.b' + d.circuit.phase, d.id + '.bL'); assert(/törölve/.test(await said(page))); await nothing(page); }
      // az első pár gomb nélkül, a kijelölés megszűnik; az „Innen többet is” után a kiindulás megmarad, sorban nyomhatók a többiek
      const joined = async d => {
        want.add(key(fi.id + '.bL1', d.id + '.bL')); step(); await same(); await checkWires(h, page);
        const x = (await h.rows()).flat().find(y => y.id === d.id); assert.deepStrictEqual([x.feed, x.circuit.phase], [fi.id, 'L1']);
      };
      await tapPt(h, page, fi.id, 'bL1'); assert(/FI 1 alsó L1/.test(await text())); await same('a pont kiválasztása nem módosíthat');
      await tapPt(h, page, other[0].id, 'bL'); await nothing(page); await joined(other[0]); assert(/Összekötve FI 1 alsó L1 – \d+\. kör/.test(await text()), await text());
      const more = await inBar(page, 'Innen többet is').boundingBox(); assert(more.height >= 44); await h.press(inBar(page, 'Innen többet is')); assert.strictEqual(await cls(page, fi.id, 'bL1'), 'src'); await same();
      for (const d of other.slice(1)) { await tapPt(h, page, d.id, 'bL'); assert.strictEqual(await cls(page, fi.id, 'bL1'), 'src'); assert.strictEqual(await cls(page, d.id, 'bL'), 'linked', 'nem látszik, hogy innen kötött'); await joined(d); }
      // közben a már bekötött megnyomása itt is törlést ajánl, a kiindulás megmarad; „Kész” után új párok jöhetnek
      await tapPt(h, page, own.id, 'bL'); assert.strictEqual(await page.locator('.wires .pick').count(), 1); await same(); await h.press(inBar(page, 'Mégse')); assert.strictEqual(await cls(page, fi.id, 'bL1'), 'src'); await same();
      await tapPt(h, page, own.id, 'bL'); await h.press(inBar(page, 'Törlés')); await h.settle(); want.delete(key(fi.id + '.bL1', own.id + '.bL')); step(); await same(); assert.strictEqual((await feeds(h))[own.id], null); assert(/Nincs bekötve \(1\)/.test(await page.locator('.wire-legend').innerText()));
      await tapPt(h, page, own.id, 'bL'); await joined(own); await h.press(inBar(page, 'Kész')); await nothing(page); assert.strictEqual(await bar(page).count(), 0); await same();
      // a kijelölés megszűnik: ugyanazt a pontot újra megnyomva, a Mégse gombbal, üres helyen; a terv nem változik
      const outs = [() => tapPt(h, page, fi.id, 'bL1'), () => h.press(inBar(page, 'Mégse')), async () => { const head = page.locator('.cab-rowhead').nth(1); await head.evaluate(e => e.scrollIntoView({ block: 'center' })); const b = await head.boundingBox(); await poke(page, [Math.max(b.x, 0) + 120, b.y + b.height / 2]); }];
      for (const out of outs) { await page.evaluate(() => { document.querySelector('.cab-wrap').scrollLeft = 0; }); await tapPt(h, page, fi.id, 'bL1'); assert.strictEqual(await cls(page, fi.id, 'bL1'), 'src'); await out(); await h.settle(); await nothing(page); assert.strictEqual(await bar(page).count(), 0); assert(!(await h.open())); await same(); }
      for (const s of steps.reverse()) { assert.deepStrictEqual(await wiresOf(page), s); if (s !== w0) { await page.click('[data-act="undo"]'); await h.settle(); } }
      assert.deepStrictEqual(await feeds(h), start); assert(await undoOff(page));
      for (let i = 0; i < 4; i++) { await page.click('[data-act="redo"]'); await h.settle(); } assert.deepStrictEqual(await wiresOf(page), steps[steps.length - 5]);
      // a szerkesztőben pontonként ugyanez látszik, és onnan is törölhető
      await h.tap(other[0].id); const card = page.locator('#sheet .wires-card'), rows = () => card.locator('.pw').evaluateAll(x => x.map(r => [r.querySelector('.pt').textContent, ...[...r.querySelectorAll('.pwn span, .pwl')].map(e => e.innerText.trim())]));
      assert.deepStrictEqual(await rows(), [['L', 'felül', 'nincs bekötve'], ['L', 'alul', 'FI 1 alsó L1']]); assert.strictEqual(await page.locator('#sheet [data-key="dev:feed"]').count(), 0, 'megmaradt a régi választó');
      const del = card.getByRole('button', { name: /^Vezeték törlése/ }), box = await del.boundingBox(); assert(box.width >= 44 && box.height >= 44);
      await h.press(del); await h.settle(); assert(await h.open()); assert.strictEqual((await feeds(h))[other[0].id], null); assert.deepStrictEqual((await rows())[1], ['L', 'alul', 'nincs bekötve']); assert.strictEqual((await wiresOf(page)).length, steps[steps.length - 5].length - 1);
      assert(/Bekötni a rajzon lehet/.test(await card.innerText())); await h.close(); await tapPt(h, page, fi.id, 'bL1'); assert.strictEqual(await cls(page, other[0].id, 'bL'), 'can'); assert.strictEqual(await cls(page, own.id, 'bL'), 'linked');
    });

    await t('kötés, ' + label + ': főbetáp → főkapcsoló → FI → kombi, a szerkesztőben minden készüléknél látszanak a vezetékei', device, 'lakas1f', async (h, page) => {
      await rewrite(page, p => { p.rows[1].push({ type: 'kombi', id: 'kb', feed: null, params: {} }, { type: 'magneskapcsolo', id: 'mk', feed: null, params: {} }); p.rows.flat().forEach(d => { if (d.type === 'fokapcsolo' || d.type === 'fi') d.feed = null; }); });
      const devs = (await h.rows()).flat(), fk = devs.find(d => d.type === 'fokapcsolo').id, [f1, f2] = devs.filter(d => d.type === 'fi').map(d => d.id), n = (await wiresOf(page)).length;
      await tapPt(h, page, 'main', 'L1'); assert(/Betáp L$/.test((await bar(page).locator('b').innerText()).trim())); await tapPt(h, page, fk, 'tL');
      for (const [a, b] of [[fk + '.bL', f1 + '.tL'], [fk + '.bL', f2 + '.tL'], [f1 + '.bL', 'kb.tL'], [f1 + '.bL', 'mk.tL']]) await pair(h, page, a, b);
      const now = await feeds(h); assert.deepStrictEqual([fk, f1, f2, 'kb', 'mk'].map(x => now[x]), ['main', fk, fk, f1, f1]);
      const all = await wiresOf(page); assert.strictEqual(all.length, n + 5); for (const w of [['main.L1', fk + '.tL'], [fk + '.bL', f1 + '.tL'], [fk + '.bL', f2 + '.tL'], [f1 + '.bL', 'kb.tL'], [f1 + '.bL', 'mk.tL']]) assert(all.includes(key(...w)), w.join());
      await checkWires(h, page);
      for (const d of (await h.rows()).flat()) { // minden vezetéke egyszer, a saját pontjánál
        await h.tap(d.id); const got = await page.locator('#sheet .pwl > div').count(); assert.strictEqual(got, all.join(' ').split(' ').filter(x => x.startsWith(d.id + '.')).length, d.type); await h.close();
      }
      await h.tap(f1); assert(/Főkapcsoló alsó L/.test(await page.locator('#sheet .wires-card').innerText())); await h.close(); await checkWires(h, page);
    });

    await t('kötés, ' + label + ': a tiltott kötés okát magyar üzenet mondja meg, a terv nem változik, a kijelölés marad', device, 'lakas1f', async (h, page) => {
      await rewrite(page, p => { p.rows[1].push({ type: 'vakfedel', id: 'vak', feed: null, params: {} }); });
      const devs = (await h.rows()).flat(), kap = x => devs.find(d => d.type === 'fokapocs' && d.params.pole === x).id, fi = devs.find(d => d.type === 'fi').id, [k, k2] = devs.filter(d => d.feed === fi).map(d => d.id), start = await wiresOf(page);
      const no = async (dev, pt, why) => { await tapPt(h, page, dev, pt); assert(why.test(await said(page)), await said(page)); assert.strictEqual(await page.locator('.pt.src').first().getAttribute('data-dev'), k); assert.deepStrictEqual(await wiresOf(page), start); };
      // a vakfedélnek nincs pontja: a széle is a szerkesztőt nyitja
      const v = await h.dev('vak').evaluate(d => { d.scrollIntoView({ block: 'center', inline: 'center' }); const b = d.getBoundingClientRect(); return [(b.left + b.right) / 2, b.bottom - 10]; }); await poke(page, v); await h.settle(); assert(await h.open()); assert.strictEqual(await h.selected(), 'vak'); await h.close();
      await tapPt(h, page, k, 'bL');
      assert.deepStrictEqual([await cls(page, kap('N'), 'N'), await cls(page, fi, 'tN'), await cls(page, 'main', 'PE'), await cls(page, fi, 'bL')], ['off', 'off', 'off', 'linked']);
      await no(kap('N'), 'N', /N és az L|L és az N/); await no(fi, 'tN', /különböző vezetők/); await no(k, 'tL', /Egy készülék két pontját/); await no(k2, 'bL', /kört zárna/); await no('main', 'PE', /nem köthető össze/);
      assert(await undoOff(page));
    });

    await t('kötés, ' + label + ': kikapcsolt vezetékeknél az első pont visszakapcsolja őket, a rajz nem mozdul; Escape és fülváltás megszünteti a kijelölést', device, 'lakas1f', async (h, page) => {
      const id = (await h.ids())[0][0], fi = (await h.rows()).flat().find(d => d.type === 'fi').id, sw = page.locator('[data-act="wires"]'), wires = page.locator('.cab .wire');
      const at = () => page.$$eval('.cab .dev, .cab .pt', x => x.map(e => { const b = e.getBoundingClientRect(); return [b.left, b.top + scrollY, b.width, b.height].map(Math.round).join(); }));
      const outs = [() => h.press(inBar(page, 'Mégse')), () => page.keyboard.press('Escape'),
        async () => { for (const x of ['korok', 'szekreny']) { await goTab(h, page, x); if (x === 'korok') assert.strictEqual(await bar(page).count(), 0); } }];
      for (const out of outs) {
        await h.press(sw); assert.strictEqual(await wires.count(), 0); assert.strictEqual(await sw.getAttribute('aria-checked'), 'false');
        await tapPt(h, page, fi, 'bL'); assert(/vezetékek újra látszanak/.test(await said(page))); assert.strictEqual(await sw.getAttribute('aria-checked'), 'true'); await checkWires(h, page);
        const p = await at(); await out(); await h.settle(); assert.deepStrictEqual(await at(), p, 'a rajz átméreteződött');
        assert.strictEqual(await bar(page).count(), 0); await nothing(page); assert.strictEqual(await page.$eval('body', b => b.className), '');
        await h.tap(id); await h.close();
      }
      // tervváltás is megszünteti
      await tapPt(h, page, fi, 'bL'); const url = page.url(); await page.evaluate(() => { location.hash = '#/'; }); await h.settle(); await page.evaluate(u => { location.href = u; }, url); await page.waitForSelector('.dev'); await nothing(page); assert.strictEqual(await bar(page).count(), 0);
      await page.reload(); await page.waitForSelector('.dev'); assert(await wires.count() > 0);
    });
  }

  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('kötés, ' + label + ', ujjal: a görgetés és a hosszú nyomás nem köt, a kijelölés megmarad, az alsó sor is elérhető, kötéskor semmi nem mozdul el az ujj alól', device, 'haz3f', async (h, page) => {
    const f = await finger(page), id = (await h.rows())[1][2].id, fi = (await h.rows())[2][0].id;
    // a kör szabad alsó pontja kell: előbb a saját vezetéke le
    const old = (await wiresOf(page)).find(w => w.includes(id + '.bL')); await tapPt(h, page, id, 'bL'); await tapPt(h, page, ...old.split(' – ').find(x => !x.startsWith(id)).split('.')); await h.press(inBar(page, 'Törlés'));
    const start = await h.rows(), w0 = await wiresOf(page), low = async () => { const p = await f.at(id); return [p[0], p[1] + 45]; }; // az alsó sáv, nem a közepe
    await tapPt(h, page, fi, 'bL2'); const top = () => page.evaluate(() => { window.scrollTo(0, 150); document.querySelector('.cab-wrap').scrollLeft = 0; });
    await top(); await f.wait(100); let p = await low();
    await f.down(p); await f.to([p[0], p[1] - 200]); await f.up(); assert((await f.scroll())[0] > 250, 'nem görgethető');
    await top(); await f.wait(100); p = await low(); await f.down(p); await f.to([p[0] - 90, p[1]]); await f.up(); assert((await f.scroll())[1] > 40, 'oldalra nem görgethető');
    assert.strictEqual(await cls(page, fi, 'bL2'), 'src', 'görgetés közben elveszett a kijelölés'); assert.deepStrictEqual(await wiresOf(page), w0);
    // hosszú nyomás a pont sávján: megemelkedik; mozdulatlanul letéve semmi nem változik
    await top(); await f.wait(100); await f.hold(await low()); await f.up(); await f.clean(); await h.settle(); assert(!(await h.open()));
    assert.deepStrictEqual(await h.rows(), start); assert.deepStrictEqual(await wiresOf(page), w0); assert.strictEqual(await cls(page, fi, 'bL2'), 'src');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'az oldal vízszintesen kilóg');
    // a legalsó sor is elérhető a sáv felett, és kötés közben nem mozdul el az ujj alól
    await page.evaluate(() => window.scrollTo(0, 9999)); await h.settle();
    const last = start[3][1].id, lb = await h.dev(last).boundingBox(); assert(lb.y + lb.height <= (await bar(page).boundingBox()).y, 'a sáv takarja az alsó sort');
    p = await spot(page, id, 'bL'); const y = (await h.dev(id).boundingBox()).y; await f.down(p); await f.wait(60); await f.up(); await h.settle();
    assert.strictEqual((await feeds(h))[id], fi); assert(Math.abs((await h.dev(id).boundingBox()).y - y) < 2, 'elmozdult az ujj alól'); await nothing(page);
    await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await wiresOf(page), w0); await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('.cab-wrap').scrollLeft = 0; }); await f.wait(100);
    const [a, b] = start[0].map(d => d.id);
    await f.hold(await f.at(a)); await f.to(await f.at(b, 0.6)); await f.up(); assert.deepStrictEqual((await h.ids())[0].slice(0, 2), [b, a]); assert.strictEqual(start.flat().length, (await h.ids()).flat().length);
  });

  // A 20. feladat feltétele: külön mód és köztes gomb nélkül, csak a rajzra nyomva
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('folyamatos kötés, ' + label + ': nyolc kötés egymás után csak pontok megnyomásával, a rajz két nyomás között nem mozdul, a készülék közepe a szerkesztőt nyitja', device, 'haz3f', async (h, page) => {
    const f = await finger(page), devs = (await h.rows()).flat(), kap = x => devs.find(d => d.type === 'fokapocs' && d.params.pole === x).id, spd = devs.find(d => d.type === 'spd').id, fi = devs.find(d => d.type === 'fi').id, own = (await h.rows()).find(r => r.some(d => d.id === fi)).filter(d => d.circuit && d.params.poles === '1P').slice(0, 2);
    const list = [['main.L1', kap('L1') + '.L1'], [kap('L1') + '.L1', spd + '.tL1'], [spd + '.tL1', fi + '.tL1'], ['main.N', kap('N') + '.N'], [kap('N') + '.N', spd + '.bN'], [kap('N') + '.N', fi + '.tN'], ...own.map(d => [fi + '.bL1', d.id + '.bL'])], want = [];
    // a program minden kattintása számít: a rajzon kívül semmit nem nyomunk meg
    await page.evaluate(() => { window.presses = []; document.addEventListener('click', e => presses.push(!!e.target.closest('.cab')), true); });
    const places = () => page.$$eval('.cab .dev, .cab .pt', x => x.map(e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(v => Math.round(v * 10)).join(); }));
    for (const [a, b] of list) {
      await spot(page, ...a.split('.')); await f.wait(30); const before = await places(), sc = await f.scroll(), p = await spot(page, ...a.split('.')); await poke(page, p); await after(h, page);
      assert.strictEqual(await cls(page, ...a.split('.')), 'src'); assert.deepStrictEqual(await wiresOf(page), want.slice().sort()); assert.deepStrictEqual(await f.scroll(), sc); assert.deepStrictEqual(await places(), before, 'a rajz elmozdult az első nyomásra');
      await tapPt(h, page, ...b.split('.')); want.push(key(a, b)); assert.deepStrictEqual(await wiresOf(page), want.slice().sort(), a + ' → ' + b); await nothing(page);
    }
    const n = await page.evaluate(() => presses); assert.strictEqual(n.length, 16); assert(n.every(Boolean)); await checkWires(h, page);
    // minden 1 modulos készüléken 44 px magas sáv köt felül és alul, közte 44 px a szerkesztőé
    const c = own[0].id, box = await h.dev(c).evaluate(d => { d.scrollIntoView({ block: 'center', inline: 'center' }); const b = d.getBoundingClientRect(); return [(b.left + b.right) / 2, b.top, b.bottom, b.width]; }); assert(box[3] >= 43 && box[2] - box[1] >= 132, box.join());
    for (const [y, pt] of [[2, 'tL'], [42, 'tL'], [46, null], [66, null], [86, null], [90, 'bL'], [130, 'bL']]) {
      const b = await h.dev(c).boundingBox(); await poke(page, [b.x + b.width / 2, b.y + y]); await h.settle();
      if (pt) { assert(!(await h.open()), y + ' px'); assert.strictEqual(await cls(page, c, pt), 'src', y + ' px'); await poke(page, [b.x + b.width / 2, b.y + y]); await h.settle(); await nothing(page); }
      else { assert(await h.open(), y + ' px'); assert.strictEqual(await h.selected(), c); await h.close(); }
    }
    // a közepe kijelölt pontnál is a szerkesztőt nyitja, a kijelölés utána is megvan; a nyitott ablak mellől is köthető
    await tapPt(h, page, fi, 'bL2'); await h.tap(c); await h.close(); assert.strictEqual(await cls(page, fi, 'bL2'), 'src'); await tapPt(h, page, fi, 'bL2'); await nothing(page);
    await h.tap(c); const b = await h.dev(c).boundingBox(); await poke(page, [b.x + b.width / 2, b.y + 20]); await after(h, page); assert.strictEqual(await cls(page, c, 'tL'), 'src');
    assert.deepStrictEqual(await wiresOf(page), want.sort());
  }, true);

  await t('ujjal: rövid koppintás akkor sem vész el, ha a böngésző közben elakad; középen a szerkesztő nyílik, a szélén a pont kijelölődik', PHONE, 'haz3f', async (h, page) => {
    const f = await finger(page), start = await h.rows(), id = start[1][2].id;
    // a lenyomás után a program 600 ms-ig nem jut szóhoz, az ujj közben, 60 ms után már felemelkedik
    const jam = async p => { await f.down(p); const busy = page.evaluate(() => { const t = performance.now(); while (performance.now() - t < 600); }); await f.wait(60); await f.up(); await busy; await f.wait(400); };
    for (let i = 0; i < 3; i++) { await jam(await f.at(id)); assert(await h.open(), 'elveszett a koppintás'); assert.strictEqual(await h.selected(), id); assert(!(await f.held())); await h.close(); }
    await jam(await spot(page, id, 'bL')); assert.strictEqual(await cls(page, id, 'bL'), 'src'); assert(!(await h.open())); assert.deepStrictEqual(await h.rows(), start);
  });

  // ---- Bekötés tisztán érintésekkel, vezeték nélküli sablonból (a felhasználó szabályai, TERV-bekotes.md) ----
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) for (const [tpl, mode] of [['lakas1f', 'N+PE'], ['lakas1f', 'PEN'], ['haz3f', 'N+PE'], ['haz3f', 'PEN']])
    await t('kötés pontról pontra, ' + label + ', ' + tpl + ', ' + mode + ': a felhasználó bekötése érintésekkel végigköthető, pontosan a megnyomott pontok között', device, tpl, async (h, page) => {
      const three = tpl === 'haz3f', Ls = three ? ['L1', 'L2', 'L3'] : ['L1'], pt = l => three ? l : 'L', devs = (await h.rows()).flat(), kap = x => devs.find(d => d.type === 'fokapocs' && d.params.pole === x).id, spd = devs.find(d => d.type === 'spd').id, fis = devs.filter(d => d.type === 'fi').map(d => d.id), N = kap('N'), PE = kap('PE');
      assert.deepStrictEqual(await wiresOf(page), []); assert(devs.every(d => d.feed === null)); assert.strictEqual(await page.locator('.cab .wire').count(), 0);
      if (mode === 'PEN') { await goTab(h, page, 'adatok'); await h.press(page.locator('[data-key="meta.earthing"][data-val="PEN"]')); await h.settle(); await goTab(h, page, 'szekreny'); }
      // egy modulra és a betápra legalább ujjnyi hely jut
      const size = await page.evaluate(() => { const b = s => { const x = document.querySelector(s).getBoundingClientRect(); return [x.width, x.height]; }; return [b('.dev.k-mcb'), b('.supply .pt')]; }); assert(size[0][0] >= 42 && size[0][1] / 3 >= 44 && size[1][0] >= 44 && size[1][1] >= 40, JSON.stringify(size));
      const want = [];
      const run = async (from, ...to) => { for (const x of to) { await pair(h, page, from, x); want.push(key(from, x)); assert.deepStrictEqual(await wiresOf(page), want.slice().sort(), from + ' → ' + x); } }; // köztes gomb nélkül
      for (const l of Ls) { await run('main.' + l, kap(l) + '.' + l); await run(kap(l) + '.' + l, spd + '.t' + pt(l)); await run(spd + '.t' + pt(l), ...fis.map(f => f + '.t' + pt(l))); }
      if (mode === 'PEN') { await run('main.PEN', PE + '.PE'); await run(PE + '.PE', N + '.N', spd + '.tPE'); } else { await run('main.N', N + '.N'); await run('main.PE', PE + '.PE'); await run(PE + '.PE', spd + '.tPE'); }
      await run(N + '.N', spd + '.bN', ...fis.map(f => f + '.tN'));
      for (const row of await h.rows()) { let fi = null; const by = {}; row.forEach(d => { if (d.type === 'fi') fi = d.id; else if (d.circuit) (d.params.poles === '3P' ? Ls : [d.circuit.phase]).forEach(l => (by[fi + '.b' + pt(l)] = by[fi + '.b' + pt(l)] || []).push(d.id + '.b' + (d.params.poles === '3P' ? l : 'L'))); }); for (const k in by) await run(k, ...by[k]); }
      assert.strictEqual(want.length, three ? 44 : 18); await checkWires(h, page);
      // minden kör a saját FI-je alatt, a tervezett fázison; a készülékek és a helyük változatlan
      const now = (await h.rows()).flat(), strip = d => { const { feed, ...x } = d; return x; }; assert.deepStrictEqual(now.map(strip), devs.map(strip));
      for (const row of await h.rows()) { let fi = null; row.forEach(d => { if (d.type === 'fi') { fi = d.id; assert.strictEqual(d.feed, spd); } else if (d.circuit) assert.strictEqual(d.feed, fi); }); }
      await page.reload(); await page.waitForSelector('.dev'); assert.deepStrictEqual(await wiresOf(page), want.sort());
      await goTab(h, page, 'ellenorzes'); const err = await page.locator('.issue.error').allInnerTexts(); assert(err.every(x => /^(Főkapcsoló|Csengőtrafó|Fázisjelző): nincs bekötve/.test(x.trim())), err.join('\n')); assert.strictEqual(err.length, three ? 3 : 2); // ezeket a felhasználó szabálya nem köti be
    }, true);

  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('kötés pontról pontra, ' + label + ': vezeték kijelölése és törlése érintéssel, távoli pontok görgetés és nagyítás után, pólusváltás', device, 'haz3f', async (h, page) => {
    const devs = (await h.rows()).flat(), fis = devs.filter(d => d.type === 'fi').map(d => d.id), rows = await h.rows(), c = rows[1].filter(d => d.circuit).map(d => d.id), far = rows[3][rows[3].length - 1].id;
    for (const x of c.slice(0, 2)) await pair(h, page, fis[0] + '.bL1', x + '.bL');
    const w1 = await wiresOf(page); assert.strictEqual(w1.length, 2);
    // a vezetéket nem kell pontosan eltalálni: 14 px-szel mellette is kijelöli; a közös sínen újra megnyomva a másikat
    const at = await page.evaluate(id => { const l = [...document.querySelectorAll('.cab .wire[data-to="' + id + '"] line')].map(x => x.getBoundingClientRect()).sort((a, b) => b.width - a.width)[0], w = document.querySelector('.cab-wrap').getBoundingClientRect(); window.scrollBy(0, l.top - 420); const b = [...document.querySelectorAll('.cab .wire[data-to="' + id + '"] line')].map(x => x.getBoundingClientRect()).sort((a, b) => b.width - a.width)[0]; return [Math.min(Math.max(b.left, w.left) + 20, w.right - 20), b.top + 14]; }, c[1]);
    const picked = async () => (await bar(page).locator('b').innerText());
    await poke(page, at); await after(h, page); const a = await picked(); assert(/ – /.test(a) && /\(1\/2\)/.test(await bar(page).innerText()), await bar(page).innerText()); assert.deepStrictEqual(await wiresOf(page), w1);
    await poke(page, at); await after(h, page); const b = await picked(); assert.notStrictEqual(a, b); assert.strictEqual(await page.locator('.wires .pick').count(), 1);
    await h.press(inBar(page, 'Mégse')); assert.strictEqual(await page.locator('.wires .pick').count(), 0); assert.deepStrictEqual(await wiresOf(page), w1);
    await poke(page, at); await after(h, page); const name = await picked(); await h.press(inBar(page, 'Törlés')); await h.settle(); assert((await said(page)).includes(name)); const w2 = await wiresOf(page); assert.strictEqual(w2.length, 1); assert(w1.includes(w2[0]));
    await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await wiresOf(page), w1); await page.click('[data-act="redo"]'); await h.settle(); assert.deepStrictEqual(await wiresOf(page), w2); await page.click('[data-act="undo"]'); await h.settle();
    // távoli pont: a kijelölés oldalra és lefelé görgetve, nagyítva is megmarad
    await tapPt(h, page, fis[0], 'bL2'); const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 }); await h.settle(); assert.strictEqual(await cls(page, fis[0], 'bL2'), 'src'); await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 }); await h.settle();
    await page.evaluate(() => { document.querySelector('.cab-wrap').scrollLeft = 9999; window.scrollTo(0, 9999); }); await h.settle(); assert.strictEqual(await cls(page, fis[0], 'bL2'), 'src');
    const x = await page.evaluate(() => document.querySelector('.cab-wrap').scrollLeft); assert(x > 200); await tapPt(h, page, far, 'bL2'); assert(await page.evaluate(() => document.querySelector('.cab-wrap').scrollLeft) > 200, 'kötéskor visszaugrott'); assert((await wiresOf(page)).includes(key(fis[0] + '.bL2', far + '.bL2')));
    // pólusváltás: ami a megszűnő pontokon volt, bontódik, üzenettel; semmi nem kötődik át
    const n = (await wiresOf(page)).length; await nothing(page); await h.tap(fis[0]); await page.selectOption('#sheet [data-key="dev:params.poles"]', '2P'); await h.settle(); assert(/^3 vezeték bontva/.test(await said(page)), await said(page)); assert.strictEqual((await wiresOf(page)).length, n - 3); await h.close();
    await page.click('[data-act="undo"]'); await h.settle(); assert.strictEqual((await wiresOf(page)).length, n);
    // a másolat és az új készülék vezeték nélkül kerül be
    await h.tap(c[0]); await h.press(h.btn('Másolás')); await h.settle(); assert.strictEqual((await feeds(h))[await h.selected()], null); await h.close(); await h.press(page.locator('.chip[data-type="fi"]')); await h.settle(); assert.strictEqual((await wiresOf(page)).length, n);
  }, true);

  await t('kötés pontról pontra, telefon: vezeték nélküli sablonnál az Ellenőrzés egyetlen jelzéssel szól a bekötésről', PHONE, 'haz3f', async (h, page) => {
    assert(/nyomj meg egy csatlakozópontot.*aztán a másikat/.test(await page.locator('.wire-how').innerText())); await goTab(h, page, 'ellenorzes');
    assert.deepStrictEqual(await page.locator('.issue b').allInnerTexts(), ['Még nincs bekötve semmi']); assert(/készülék vár bekötésre.*nyomd meg az egyik csatlakozópontot, utána a másikat/.test(await page.locator('.issue').innerText()));
  }, true);

  // ---- Főelosztó kapocs ----
  const poles = page => page.$$eval('.cab .k-fokapocs .tb', x => x.map(y => y.innerText.trim()));
  const L1F = ['L', 'N', 'PE'], L3F = ['L1', 'L2', 'L3', 'N', 'PE'];

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) {
    for (const [tpl, want] of [['lakas1f', L1F], ['haz3f', L3F]]) await t('főelosztó kapocs, ' + label + ', ' + tpl + ': külön kapcsokként látszik mindenhol, a betáp és az FI-k vezetéke is a saját pontjukba megy', device, tpl, async (h, page) => {
      const devs = (await h.rows()).flat(), k = devs.find(d => d.type === 'fokapocs'), other = devs.find(d => d.type === 'fokapcsolo');
      assert.deepStrictEqual(await poles(page), want);
      const b = await page.$$eval('.k-fokapocs .tb', x => x.map(y => { const r = y.getBoundingClientRect(); return [r.left, r.right, y.scrollWidth <= y.clientWidth]; }));
      b.forEach((x, i) => { assert(x[2], 'nem fér ki a jel'); if (i) assert(x[0] - b[i - 1][1] >= 3, 'összeérnek a kapcsok'); });
      // kinézet: tetőnként két oszlopban négy-négy nyílás, alul egy nagyobb; a nulla kék, a PE zöld, a fázisok semleges szürkék; a jel nem lóg ki
      const ks = devs.filter(d => d.type === 'fokapocs'), phases = ks.filter(takesFeed); assert.strictEqual(ks.length, want.length);
      const looks = async sel => page.$$eval(sel + ' .k-fokapocs .tb', x => x.map(y => {
        const c = e => e.getBoundingClientRect(), h = [...y.querySelectorAll('.top i')].map(c), T = c(y.querySelector('.top')), t = c(y.querySelector('.t')), g = c(y.querySelector('.big')), B = c(y);
        const [r, G, b] = getComputedStyle(y.querySelector('.top')).backgroundColor.match(/\d+/g).map(Number);
        return { holes: h.length, cols: new Set(h.map(a => Math.round(a.left))).size, rows: new Set(h.map(a => Math.round(a.top))).size,
          fits: h.every(a => a.left >= T.left && a.right <= T.right && a.top >= T.top && a.bottom <= T.bottom) && t.top >= T.bottom && t.bottom <= g.top && g.bottom <= B.bottom && t.left >= B.left && t.right <= B.right && g.width > h[0].width * 1.5,
          color: Math.max(r, G, b) - Math.min(r, G, b) < 20 ? 'szürke' : b > r && b > G ? 'kék' : G > r && G > b ? 'zöld' : 'más' };
      }));
      const look = want.map(x => ({ holes: 8, cols: 2, rows: 4, fits: true, color: x === 'N' ? 'kék' : x === 'PE' ? 'zöld' : 'szürke' }));
      assert.deepStrictEqual(await looks('.cab'), look);
      const wires = page.locator('.cab .wire'), from = (id, attr = 'data-from') => page.locator('.cab .wire[data-to="' + id + '"][data-kind^="L"]').evaluateAll((x, a) => x.map(w => w.getAttribute(a)), attr);
      for (const f of devs.filter(d => d.type === 'fi')) { assert.deepStrictEqual(await from(f.id), phases.map(d => d.id)); assert.deepStrictEqual(await from(f.id, 'data-to-pt'), want.slice(0, phases.length).map(x => 't' + x)); }
      for (const d of phases) assert.deepStrictEqual(await from(d.id), ['main']); assert.deepStrictEqual(await from(other.id), phases.map(() => 'main')); assert(await wires.count() > 0);
      const legend = (await page.locator('.wire-legend').innerText()).replace(/\s+/g, ' ');
      assert(legend.includes(tpl === 'lakas1f' ? 'L fázis N nulla PE védőföld' : 'L1 fázis L2 fázis L3 fázis N nulla PE védőföld'), legend);
      await h.tap(k.id);
      assert((await page.locator('#sheet').innerText()).includes('Főelosztó kapocs ' + want[0] + ' · 2 modul'));
      await page.selectOption('[data-key="dev:params.w"]', '3'); await h.settle();
      assert((await page.locator('#sheet').innerText()).includes('Főelosztó kapocs ' + want[0] + ' · 3 modul')); await checkWires(h, page);
      assert.deepStrictEqual(await looks('.cab'), look);
      await page.selectOption('[data-key="dev:params.w"]', '1'); await h.settle(); await checkWires(h, page); assert.deepStrictEqual(await looks('.cab'), look);
      await h.close(); await page.click('[data-act="undo"]'); await page.click('[data-act="undo"]'); await h.settle();
      await goTab(h, page, 'anyag');
      const lines = await page.locator('.bom tr.it').filter({ hasText: 'Főelosztó kapocs' }).evaluateAll(x => x.map(r => [r.querySelector('.nm').innerText.trim(), r.querySelector('.q').innerText]));
      assert.deepStrictEqual(lines, want.map(x => ['Főelosztó kapocs ' + x, '1 db']));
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
      const now = await h.ids(), more = now[0].slice(1, 3); // L2 és L3 az első fázis mellé kerül
      assert.deepStrictEqual(await poles(page), L3F); assert.deepStrictEqual(now, [[ids[0][0], ...more, ...ids[0].slice(1)], ...ids.slice(1)]); assert.deepStrictEqual(await h.drawn(), now);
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

    await t('főelosztó kapocs, ' + label + ': új terv kapoccsal indul; régi tervbe felvéve az FI-k átköthetők rá', device, 'lakas1f', async (h, page) => {
      // régi terv: nincs benne kapocs, az FI-k a főbetápról mennek
      await rewrite(page, p => { p.rows[0].splice(0, 3); p.rows.flat().forEach(d => { if (d.type === 'fi') d.feed = 'main'; }); });
      const start = await feeds(h), fis = (await h.rows()).flat().filter(d => d.type === 'fi').map(d => d.id);
      assert.strictEqual(await page.locator('.k-fokapocs').count(), 0);
      for (const x of L1F) { // egyenként, mindig a következő hiányzó vezető
        await h.press(page.locator('.chip[data-act="addmenu"]')); const item = page.locator('.type[data-type="fokapocs"]'); assert((await item.innerText()).includes('most: ' + x)); await h.press(item); await h.settle();
        if (x === 'L') assert(/a rajzon kösd át/.test(await said(page)));
      }
      assert.deepStrictEqual((await poles(page)).sort(), L1F); const npe = Object.fromEntries((await h.rows()).flat().filter(d => !takesFeed(d)).map(d => [d.id, null])); assert.strictEqual(Object.keys(npe).length, 2); Object.assign(start, npe);
      const k = (await h.rows()).flat().find(d => d.type === 'fokapocs').id;
      assert.deepStrictEqual(await feeds(h), Object.assign({ [k]: null }, start), 'a meglévő kötések megváltoztak');
      // a saját rövidzár ellen véd: a kapocs a betápra, majd az FI a régi vezetéke bontása után a kapocsra
      await pair(h, page, 'main.L1', k + '.L1'); for (const f of fis) { await tapPt(h, page, 'main', 'L1'); await tapPt(h, page, f, 'tL'); await h.press(inBar(page, 'Törlés')); await h.settle(); }
      for (const f of fis) await pair(h, page, k + '.L1', f + '.tL');
      const w = await wiresOf(page); assert(w.includes(key('main.L1', k + '.L1')) && fis.every(f => w.includes(key(k + '.L1', f + '.tL')) && !w.includes(key('main.L1', f + '.tL'))), w.join());
      assert.deepStrictEqual(await feeds(h), Object.assign({}, start, { [k]: 'main', [fis[0]]: k, [fis[1]]: k })); await checkWires(h, page);
      await h.tap(fis[0]); assert(/Főelosztó kapocs/.test(await page.locator('#sheet .wires-card').innerText())); await h.close();
      // új, üres terv
      await page.evaluate(() => { location.hash = '#/'; }); await h.press(page.getByRole('button', { name: 'Üres szekrény' })); await h.settle();
      await h.press(page.getByRole('button', { name: '3F', exact: true })); await h.settle(); await goTab(h, page, 'szekreny');
      assert.deepStrictEqual(await poles(page), L3F);
      await h.press(page.locator('.chip[data-type="fi"]')); await h.settle();
      const now = (await h.rows()).flat(); assert.deepStrictEqual(now.map(d => [d.type, d.params.pole, d.feed]), [['fokapocs', 'L1', null], ['fokapocs', 'L2', null], ['fokapocs', 'L3', null], ['fokapocs', 'N', null], ['fokapocs', 'PE', null], ['spd', undefined, null], ['fi', undefined, null]]); assert.strictEqual(now[6].params.poles, '4P', '3 fázisnál az új FI 4 pólusú'); assert.deepStrictEqual(await wiresOf(page), []); await checkWires(h, page);
    });
  }

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) {
    await t('vezetékek adata, ' + label + ': fázis-, pólus- és PEN-váltás, törlés után a tárolt vezetékek a kötést követik', device, 'haz3f', async (h, page) => {
      const wires = () => page.evaluate(() => JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])).wires.map(w => [w.a, w.b].map(e => e.dev + '.' + e.pt)));
      const into = async (id, x) => (await wires()).map(w => w.find(e => e === id + '.' + x) && w.find(e => e !== id + '.' + x)).filter(Boolean);
      const devs = (await h.rows()).flat(), fi = devs.find(d => d.type === 'fi').id, c = devs.find(d => d.feed === fi).id, start = await feeds(h);
      assert.deepStrictEqual(await into(c, 'bL'), [fi + '.bL1']);
      const set = async (id, key, v) => { await h.tap(id); await page.locator('#sheet [data-key="dev:' + key + '"]').selectOption(v); await h.settle(); await h.close(); };
      // bekötött körnél a fázist a vezeték adja: a választó zárva; pólusváltáskor a megszűnt pont vezetéke bontódik, új nem készül
      await h.tap(c); assert(await page.locator('#sheet [data-key="dev:circuit.phase"]').isDisabled()); await h.close();
      const w0 = await wires(); await set(c, 'params.poles', '3P'); assert(/^1 vezeték bontva/.test(await said(page)), await said(page)); assert.strictEqual((await wires()).length, w0.length - 1); assert.deepStrictEqual(await feeds(h), Object.assign({}, start, { [c]: null }));
      for (const l of ['L1', 'L2', 'L3']) { await pair(h, page, fi + '.b' + l, c + '.b' + l); assert.deepStrictEqual(await into(c, 'b' + l), [fi + '.b' + l]); } assert.deepStrictEqual(await feeds(h), start);
      const w1 = await wires(), own = w1.filter(w => w.some(e => e.startsWith(fi + '.'))).length, kids = Object.keys(start).filter(x => start[x] === fi); await set(fi, 'params.poles', '2P'); assert.strictEqual((await wires()).length, w1.length - own); assert((await said(page)).startsWith(own + ' vezeték bontva')); assert.deepStrictEqual(await feeds(h), Object.assign({}, start, { [fi]: null }, Object.fromEntries(kids.map(x => [x, null]))));
      await set(fi, 'params.poles', '4P'); assert.strictEqual((await wires()).length, w1.length - own, 'magától visszakötött'); await checkWires(h, page); await page.click('[data-act="undo"]'); await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await wires(), w1); await checkWires(h, page);
      const n = (await wires()).length; await h.tap(c); await h.press(h.btn('Törlés')); await h.settle(); assert.strictEqual((await wires()).length, n - 3);
      // PEN-re váltva a betáp N és PE pontja megszűnik, a rajtuk lévő két vezeték bontódik
      const kap = x => devs.find(d => d.type === 'fokapocs' && d.params.pole === x).id; for (const x of ['N', 'PE']) await pair(h, page, 'main.' + x, kap(x) + '.' + x); assert.strictEqual((await wires()).length, n - 1);
      await h.press(page.getByRole('link', { name: 'Adatok' }).or(page.getByRole('button', { name: 'Adatok' })).first()); await h.press(page.locator('[data-key="meta.earthing"][data-val="PEN"]')); await h.settle(); assert(/2 vezeték bontva/.test(await said(page))); assert.strictEqual((await wires()).length, n - 3); assert(!(await wires()).flat().some(e => /^main\.(N|PE)/.test(e)));
    });
    await t('főelosztó kapocs, ' + label + ': a kapcsok egyenként mozgathatók és átállíthatók, mindegyik csak a saját vezetőjével köthető, átállításkor a vezetéke bontódik', device, 'haz3f', async (h, page) => {
      const ks = (await h.rows())[0].filter(d => d.type === 'fokapocs').map(d => d.id), [l1, l2, l3, n, pe] = ks, start = await feeds(h), fk = (await h.rows())[0][5].id, fi = (await h.rows()).flat().find(d => d.type === 'fi').id;
      const w0 = await wiresOf(page), pole = page.locator('#sheet [data-key="dev:params.pole"]');
      // egyetlen kapocs mozdul, a többi a helyén marad
      await h.tap(n); await h.press(h.btn('Mozgatás balra')); await h.settle(); assert.deepStrictEqual(await poles(page), ['L1', 'L2', 'N', 'L3', 'PE']); await checkSpots(h, page); await checkWires(h, page);
      assert.deepStrictEqual(await wiresOf(page), w0); assert.deepStrictEqual(await pole.locator('option').allTextContents(), L3F); assert.deepStrictEqual(await feeds(h), start); await h.close(); await page.click('[data-act="undo"]'); await h.settle();
      // a PE kapocs a fázishoz nem köthető, a nullához csak PEN betápnál; a hiba után a kijelölés marad
      await tapPt(h, page, pe, 'PE'); for (const [d, x] of [[fi, 'tL1'], [l1, 'L1'], [fi, 'tN'], ['main', 'N']]) { await tapPt(h, page, d, x); assert(/nem köthető|különböző|PE/.test(await said(page)), await said(page)); assert.strictEqual(await cls(page, pe, 'PE'), 'src'); } assert.deepStrictEqual(await wiresOf(page), w0);
      await tapPt(h, page, pe, 'PE'); await tapPt(h, page, l2, 'L2'); assert.deepStrictEqual([await cls(page, fi, 'tL2'), await cls(page, 'main', 'L2'), await cls(page, l1, 'L1'), await cls(page, fi, 'tL1')], ['linked', 'linked', 'off', 'off']); await tapPt(h, page, l2, 'L2'); await nothing(page);
      // az FI egy fázisa bontva: a többi fázis kapcsa továbbra is a forrása; mindhárom nélkül bekötetlen
      const drop = async (k, x) => { await tapPt(h, page, k, x); await tapPt(h, page, fi, 't' + x); await h.press(inBar(page, 'Törlés')); await h.settle(); };
      await drop(l2, 'L2'); assert.deepStrictEqual(await wiresOf(page), w0.filter(w => w !== key(l2 + '.L2', fi + '.tL2'))); assert.strictEqual((await feeds(h))[fi], start[fi]); await drop(l1, 'L1'); await drop(l3, 'L3'); assert.strictEqual((await feeds(h))[fi], null); assert.strictEqual((await wiresOf(page)).length, w0.length - 3);
      for (const [k, x] of [[l1, 'L1'], [l2, 'L2'], [l3, 'L3']]) await pair(h, page, k + '.' + x, fi + '.t' + x); assert.deepStrictEqual(await wiresOf(page), w0); assert.deepStrictEqual(await feeds(h), start); await checkWires(h, page);
      // a kapcsok a főkapcsoló alsó pontjairól is köthetők, a betáp vezetékének bontása után
      for (const [k, x] of [[l1, 'L1'], [l2, 'L2'], [l3, 'L3']]) { await tapPt(h, page, k, x); await tapPt(h, page, 'main', x); await h.press(inBar(page, 'Törlés')); await h.settle(); await pair(h, page, k + '.' + x, fk + '.b' + x); }
      assert.deepStrictEqual(await feeds(h), Object.assign({}, start, { [l1]: fk, [l2]: fk, [l3]: fk })); await checkWires(h, page);
      for (let i = 0; i < 6; i++) { await page.click('[data-act="undo"]'); await h.settle(); } assert.deepStrictEqual(await wiresOf(page), w0); assert.deepStrictEqual(await feeds(h), start);
      // a vezető átállítása: a kapocs minden vezetéke bontódik, és ezt meg is mondja
      const mine = w0.filter(w => w.includes(l1 + '.')); await h.tap(l1); await pole.selectOption('N'); await page.locator('#toast.on').filter({ hasText: mine.length + ' vezeték bontva' }).waitFor(); await h.settle();
      assert.deepStrictEqual(await wiresOf(page), w0.filter(w => !mine.includes(w))); assert.deepStrictEqual(await poles(page), ['N', 'L2', 'L3', 'N', 'PE']); await checkWires(h, page); await h.close(); await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await poles(page), L3F); assert.deepStrictEqual(await feeds(h), start);
    });
  }

  for (const [tpl, want] of [['lakas1f', L1F], ['haz3f', L3F]]) await t('főelosztó kapocs, telefon, ' + tpl + ': a korábbi, egybefüggő kapoccsal mentett terv külön kapcsokkal nyílik, a helyek, kötések és számok változatlanok', PHONE, tpl, async (h, page) => {
    const look = async () => { const out = [await poles(page), await page.$$eval('.cab .wire', x => x.map(w => [w.dataset.from.replace(/-L\d$/, ''), w.dataset.to.replace(/-L\d$/, ''), w.dataset.fromPt, w.dataset.toPt, w.dataset.kind].join()).sort()), await page.$$eval('.rail .dev', x => x.map(d => d.style.gridColumn))]; for (const x of ['korok', 'ellenorzes']) { await goTab(h, page, x); out.push(await page.locator('.content').innerText()); } await goTab(h, page, 'szekreny'); return out; };
    const old = p => { const k = p.rows[0].filter(d => d.type === 'fokapocs'); delete p.meta.earthing; p.rows[0].splice(0, k.length, { id: 'regi', type: 'fokapocs', params: { ph: p.meta.supply, w: 2 }, feed: 'main', pos: 0 }); p.rows.flat().forEach(d => { if (d.feed === k[0].id) d.feed = 'regi'; }); };
    const k = (await h.rows())[0].slice(0, want.length).map(d => d.id), before = JSON.parse(JSON.stringify(await look()).replaceAll(k[0], 'regi').replace(new RegExp(k[1] + '|' + k[2], 'g'), 'regi'));
    await rewrite(page, old); assert.deepStrictEqual((await h.rows())[0].filter(d => d.type === 'fokapocs').length, 1); assert.deepStrictEqual(await poles(page), want);
    const after = await look(); [before, after].forEach(x => x[1].sort()); assert.deepStrictEqual(after, before); // a készülékek neve cserélődött, ezért csak itt rendezve
  });

  await t('főelosztó kapocs, telefon: a betáp módja az Adatok lapon választható, megmarad, visszavonható, és a dokumentációban is szerepel', PHONE, 'lakas1f', async (h, page) => {
    const b = name => page.getByRole('group', { name: 'Betáp módja' }).getByRole('button', { name, exact: true }), on = async name => (await b(name).getAttribute('aria-pressed')) === 'true';
    const doc = async () => { await goTab(h, page, 'nyomtat'); const x = await page.locator('.doc .kv').innerText(); await goTab(h, page, 'adatok'); return x; };
    await goTab(h, page, 'adatok'); assert.deepStrictEqual([await on('N + PE'), await on('PEN')], [true, false]); assert((await doc()).includes('1 fázis, 32 A, N + PE'));
    await h.press(b('PEN')); await h.settle(); assert(await on('PEN')); assert((await doc()).includes('1 fázis, 32 A, PEN'));
    await page.reload(); await page.waitForSelector('[data-key="meta.earthing"]'); assert.deepStrictEqual([await on('N + PE'), await on('PEN')], [false, true]);
    await h.press(b('N + PE')); await h.settle(); assert(await on('N + PE')); await page.click('[data-act="undo"]'); await h.settle(); assert(await on('PEN'));
  });

  // ---- Szélességek a felhasználó táblázata szerint, új készülékek ----
  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) {
    await t('szélesség, ' + label + ': az új készülékek a listából hozzáadhatók, a rajzuk rendezett, a túl széles érthető üzenetet ad', device, 'lakas1f', async (h, page) => {
      const pick = async type => { const old = (await h.ids()).flat(); await h.press(page.locator('.chip[data-act="addmenu"]')); const b = page.locator('.type[data-type="' + type + '"]'), text = await b.innerText(); await h.press(b); await h.settle(); return { text, dev: (await h.rows()).flat().find(d => !old.includes(d.id)) }; };
      const start = await h.rows(), no = await pick('npeblokk');
      assert(/16 modul, nem fér egy sorba/.test(no.text)); assert.strictEqual(no.dev, undefined); assert(/16 modul széles.*csak 12 modul fér/.test(await said(page)), await said(page)); assert.deepStrictEqual(await h.rows(), start);
      if (await h.open()) await h.press(page.locator('#sheet .sheet-head [data-act="close"]'));
      await resize(page, { rows: '8', modules: '24' });
      const want = { fosorkapocs: 10, npeblokk: 16, atkapcsolo: 6, dindugalj: 3, jelzolampa: 1, almero: 1, spd: 4, csengotrafo: 4, idokapcsolo: 3, magneskapcsolo: 2, csengo: 1, alkonykapcsolo: 3 };
      for (const type in want) {
        const { text, dev } = await pick(type); assert(text.includes(want[type] + ' modul') && !/nem fér/.test(text), text); if (type === 'almero') assert(/Fogyasztásmérő/.test(text));
        assert((await h.dev(dev.id).getAttribute('style')).includes('span ' + want[type] + ';'), type);
        const bad = await h.dev(dev.id).evaluate(d => { const D = d.getBoundingClientRect(); return [...d.querySelectorAll('.top i,.big,.t,.bar,.bar i,.lamp,.sock,.knob,.face')].filter(e => { const b = e.getBoundingClientRect(); return b.width < 3 || b.left < D.left - 1 || b.right > D.right + 1 || b.top < D.top - 1 || b.bottom > D.bottom + 1; }).map(e => e.className || e.tagName); });
        assert.deepStrictEqual(bad, [], type + ' rajza kilóg');
      }
      await checkSpots(h, page); await checkWires(h, page);
      await goTab(h, page, 'anyag'); const bom = await page.locator('.bom').innerText(); for (const x of ['Főelosztó sorkapocs 4P 125 A', 'N/PE sorkapocs-blokk', 'Kézi átkapcsoló 4P 63 A', 'DIN sínre szerelhető dugalj', 'Jelzőlámpa', 'Moduláris csengő 230 V', 'Alkonykapcsoló, asztronómiai, 10 A']) assert(bom.includes(x), x);
      // a feliratcsíkon a papírnál szélesebb készülék két darabban
      await goTab(h, page, 'felirat'); assert.deepStrictEqual((await page.locator('.labels .cell b').allTextContents()).filter(x => /blokk/.test(x)), ['N/PE sorkapocs-blokk 1/2', 'N/PE sorkapocs-blokk 2/2']);
    });
    await t('szélesség, ' + label + ': a szerkesztőben átállítható, különben a pólusszámot követi; régi terv megnyitásakor nem változik', device, 'haz3f', async (h, page) => {
      const spd = (await h.rows())[0].find(d => d.type === 'spd').id, w = page.locator('[data-key="dev:width"]'), span = async id => +(await h.dev(id).getAttribute('style')).match(/span (\d+)/)[1];
      assert.strictEqual(await span(spd), 8); await h.tap(spd); assert.strictEqual(await w.locator('option').first().innerText().then(x => x.trim()), '8 (alapérték)');
      await w.selectOption('4'); await h.settle(); assert.strictEqual(await span(spd), 4); await checkSpots(h, page);
      await page.selectOption('[data-key="dev:params.poles"]', '1P+N'); await page.waitForTimeout(80); await page.selectOption('[data-key="dev:params.poles"]', '3P+N'); await h.settle(); assert.strictEqual(await span(spd), 4);
      await w.selectOption('0'); await h.settle(); assert.strictEqual(await span(spd), 8); await page.selectOption('[data-key="dev:params.poles"]', '1P+N'); await h.settle(); assert.strictEqual(await span(spd), 4); await h.close();
      const c = (await h.rows()).flat().find(d => d.type === 'mcb'); await h.tap(c.id); await page.selectOption('[data-key="dev:params.poles"]', '4P'); await h.settle();
      assert.strictEqual(await span(c.id), 4); assert.strictEqual(await page.locator('#sheet [data-key="dev:circuit.phase"]').count(), 0); await h.close(); await checkSpots(h, page); await checkWires(h, page);
      // a táblázat előtt mentett terv: 18 modulos, tele sor
      await rewrite(page, p => { p.v = 1; p.cabinet.modules = 18; p.rows = [[['fokapcsolo', 4, { poles: '4P' }], ['spd', 4, { poles: '3P+N' }], ['csengotrafo', 2], ['almero', 4, { ph: '3F' }], ['idokapcsolo', 2], ['magneskapcsolo', 2, { In: 25, contacts: '4 záró' }]].reduce((a, [type, m, params]) => a.concat({ id: 'r' + a.length, type, params: params || {}, feed: 'main', pos: a.length ? a[a.length - 1].pos + a[a.length - 1].m : 0, m }), []).map(({ m, ...d }) => d), [], [], []]; });
      const cols = () => page.$$eval('.rail .dev', x => x.map(d => +d.style.gridColumn.match(/span (\d+)/)[1]));
      for (let i = 0; i < 2; i++) { assert.deepStrictEqual(await cols(), [4, 4, 2, 4, 2, 2]); assert.strictEqual(await page.locator('.cab-row.over').count(), 0); await page.reload(); await page.waitForSelector('.dev'); }
      await h.tap('r2'); await page.fill('[data-key="dev:label"]', 'Csengő'); await h.settle(); await h.close(); await page.reload(); await page.waitForSelector('.dev'); assert.deepStrictEqual(await cols(), [4, 4, 2, 4, 2, 2]); // mentés után is
    });
  }

  // ---- Kötési lista a dokumentációban ----
  // Bekötetlen kör, FI nélküli kör, kombi (FI alatt és forrásként is), közbeiktatott készülék, bekötetlenről táplált készülék
  const mixed = p => {
    const c = p.rows.flat().filter(d => d.type === 'mcb'), fi = p.rows.flat().find(d => d.type === 'fi').id, m = (type, id, feed, name) => Object.assign({ type, id, feed, params: {} }, name ? { circuit: { name } } : {});
    p.cabinet.rows++; p.rows.push([m('magneskapcsolo', 'mk', fi), m('kombi', 'kb', 'main', 'Kombi kör'), m('kombi', 'kf', fi, 'Kombi FI alatt'), m('fi', 'ures', 'main'), m('almero', 'nyitott', null)]);
    c[0].feed = 'mk'; c[1].feed = 'main'; c[2].feed = null; c[3].feed = 'kb'; c[4].feed = 'nyitott';
  };
  // Soronként: szakasz, vezető, honnan, hová (készülék|pont), a körök előtti FI-jel; bars: a sínek sávjai; open: a bekötetlen készülékek
  const listRows = page => page.evaluate(() => {
    const doc = document.querySelector('.doc .wlist'), at = x => x.dataset.dev + '|' + x.dataset.pt, mark = x => (x.querySelector('.fib') || { textContent: '' }).textContent, sec = r => r.parentElement.dataset.kind;
    const cell = x => ({ at: at(x), id: x.dataset.dev, mark: mark(x), text: x.textContent });
    return { rows: [...doc.querySelectorAll('.wrow')].map(r => ({ sec: sec(r), rcd: r.parentElement.dataset.rcd || null, kind: r.dataset.wireKind, sign: r.cells[0].textContent, from: cell(r.cells[1].querySelector('.we')), dead: !!r.querySelector('.dead'), to: [...r.cells[2].querySelectorAll('.we')].map(cell) })),
      bars: [...doc.querySelectorAll('.brow')].map(r => ({ bar: r.dataset.bar, sign: r.cells[0].textContent, pts: [...r.querySelectorAll('.we')].map(cell) })), heads: [...doc.querySelectorAll('.bhead')].map(r => r.innerText), open: [...doc.querySelectorAll('.orow')].map(r => ({ id: r.dataset.id, name: r.cells[1].innerText, text: r.cells[2].innerText })), text: doc.innerText };
  });
  // A lista pontosan a rajz vezetékeit sorolja fel, mindet egyszer, a rajz vezetőjelével; a körök jele a rajzon látható FI-jel; a sínek villái és a bekötetlenek is egyeznek
  async function checkList(h, page) {
    const devs = (await h.rows()).flat(), list = await listRows(page);
    const drawn = await page.evaluate(() => {
      // magas szekrénynél a nyomtatáshoz sorokra tört másolat is van az oldalban; itt a képernyőn látszó, teljes rajz számít
      const cab = [...document.querySelectorAll('.doc .cab')].filter(c => c.offsetHeight); if (cab.length !== 1) throw new Error('nem egy rajz látszik');
      const p = ET.normalize(JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])), ET.DEFAULT_SETTINGS);
      return { marks: [...cab[0].querySelectorAll('.dev')].map(d => (d.querySelector('.fib') || { textContent: '' }).textContent), wires: [...cab[0].querySelectorAll('.wire')].map(w => [w.dataset.from + '|' + w.dataset.fromPt, w.dataset.to + '|' + w.dataset.toPt, w.dataset.kind].join()),
        crossed: [...cab[0].querySelectorAll('.dev > .nofeed')].map(x => x.parentElement.querySelector('.pt').dataset.dev), tines: ET.barMap(p).flatMap(b => b.tines.filter(t => t.state === 'on').map(t => b.bar.id + ' ' + t.dev + '|' + t.pt)), gaps: ET.wiringGaps(p).filter(g => g.level !== 'tip').map(g => g.dev.id), wired: p.wires.length, supply: p.meta.supply };
    });
    const mine = list.rows.flatMap(r => r.to.map(x => [r.from.at, x.at, r.kind].join())).sort(); assert.strictEqual(mine.length, drawn.wired, 'nem minden vezeték szerepel egyszer a listán');
    if (drawn.wires.length) assert.deepStrictEqual(mine, drawn.wires.slice().sort(), 'a lista nem egyezik a rajzzal'); // kikapcsolt vezetékeknél a rajzon nincs mihez hasonlítani
    assert.strictEqual(new Set(list.rows.map(r => r.sec + r.rcd + r.from.at + r.kind)).size, list.rows.length, 'azonos pontból induló kötések nincsenek összevonva');
    list.rows.flatMap(r => [r.from, ...r.to]).concat(list.bars.flatMap(b => b.pts)).filter(x => x.id !== 'main').forEach(x => { const i = devs.findIndex(d => d.id === x.id); assert.strictEqual(x.mark, devs[i].circuit ? drawn.marks[i] : '', 'a lista jele nem egyezik a rajzéval: ' + x.text); });
    list.rows.forEach(r => assert.strictEqual(r.sign, r.kind === 'L1' && drawn.supply !== '3F' ? 'L' : r.kind));
    assert.deepStrictEqual(list.bars.flatMap(b => b.pts.map(x => b.bar + ' ' + x.at)).sort(), drawn.tines.sort());
    assert.deepStrictEqual(list.open.map(x => x.id), drawn.gaps);
    const touched = new Set(list.rows.filter(r => /^L/.test(r.kind)).flatMap(r => [r.from.id, ...r.to.map(x => x.id)]).concat(list.bars.flatMap(b => b.pts.map(x => x.id)))); drawn.crossed.filter(id => !touched.has(id)).forEach(id => assert(list.open.some(x => x.id === id), 'a rajzon ✕ jelű készülék nincs a bekötetlenek közt'));
    const order = ['terminals', 'spd', 'other', 'fi', 'rcd', 'kombi', 'rcd', 'norcd', 'bars', 'open'], secs = await page.$$eval('.doc .wlist tbody', x => x.map(b => b.dataset.kind)); let k = 0; secs.forEach(x => { while (order[k] !== x) assert(++k < order.length, 'nem a szerelés sorrendje: ' + secs); });
    // a táblázat semmilyen méretben nem lóg ki
    assert(await page.evaluate(() => { const t = document.querySelector('.doc .wlist').getBoundingClientRect(), d = document.querySelector('.doc').getBoundingClientRect(); return t.right <= d.right + .5 && [...document.querySelectorAll('.doc .wlist td, .doc .wlist th')].every(c => c.scrollWidth <= c.clientWidth + 1); }), 'a kötési lista kilóg');
    return list;
  }

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) for (const tpl of ['lakas1f', 'haz3f'])
    await t('kötési lista, ' + label + ', ' + tpl + ': egyezik a rajzzal, a bekötetlen és az FI nélküli kör külön, kikapcsolt vezetékeknél is', device, tpl, async (h, page) => {
      await goTab(h, page, 'nyomtat'); let list = await checkList(h, page);
      assert.strictEqual(await page.locator('.doc .wlist tbody[data-kind="norcd"]').count(), 0);
      const fis0 = (await h.rows()).flat().filter(d => d.type === 'fi').length; assert.deepStrictEqual(list.open.map(x => x.text), ['az N', 'a PE', 'a felső PE, az alsó N', ...Array(fis0).fill('a felső N')]); // a régi tervben csak fázisvezeték van
      await goTab(h, page, 'szekreny'); await rewrite(page, mixed);
      const c = (await h.rows()).flat().filter(d => d.type === 'mcb'), fi1 = (await h.rows()).flat().find(d => d.type === 'fi').id;
      await goTab(h, page, 'nyomtat'); list = await checkList(h, page);
      const no = Object.fromEntries((await h.rows()).flat().filter(d => d.circuit).map((d, i) => [d.id, i + 1])), by = id => { const r = list.rows.filter(x => /^L/.test(x.kind) && x.to.some(y => y.id === id))[0]; return [r.sec, r.rcd, r.to.find(y => y.id === id).mark, r.from.id, r.dead]; };
      assert.deepStrictEqual(by('mk'), ['rcd', fi1, '', fi1, false]); assert.deepStrictEqual(by(c[0].id), ['rcd', fi1, 'FI 1', 'mk', false]);
      assert.deepStrictEqual(by(c[1].id), ['norcd', null, '', 'main', false]); assert.deepStrictEqual(by(c[3].id), ['rcd', 'kb', 'K' + no.kb, 'kb', false]); assert.deepStrictEqual(by(c[4].id), ['norcd', null, '', 'nyitott', true]);
      assert.deepStrictEqual([by('kb'), by('kf')], [['kombi', null, '', 'main', false], ['kombi', null, 'FI 1', fi1, false]]);
      const gone = list.open.find(x => x.id === c[2].id); assert(/^az alsó L/.test(gone.text) && gone.name.startsWith(no[c[2].id] + '. kör'), JSON.stringify(gone)); assert(list.open.some(x => x.id === 'nyitott')); assert(/nem jut el a betápig/.test(list.text));
      assert((await page.locator('.doc .wlist thead th').nth(1).boundingBox()).width >= 95, 'túl keskeny a név oszlopa');
      const text = list.text;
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
      assert.strictEqual(await page.locator('.doc .cab .wire').count(), 0); assert.deepStrictEqual(await checkList(h, page), list);
      // nyomtatásban: ismétlődő fejléc, egyben maradó sorok
      await page.emulateMedia({ media: 'print' });
      assert(await page.locator('.doc .wlist').isVisible());
      assert.deepStrictEqual(await page.evaluate(() => [getComputedStyle(document.querySelector('.wlist thead')).display, getComputedStyle(document.querySelector('.wlist tbody tr')).breakInside, getComputedStyle(document.querySelector('.wlist .sec')).breakAfter]), ['table-header-group', 'avoid', 'avoid']);
    });

  // ---- Szekrényrajz nyomtatásban: A4-es oldal 12 mm-es margóval, 186 × 273 mm ----
  const A4 = { width: 703, height: 1031 };
  const sheets = page => page.evaluate(() => [...document.querySelectorAll('.cab-sheet')].filter(s => s.offsetHeight).map(s => {
    const b = s.getBoundingClientRect(), box = s.querySelector('.cab-in').getBoundingClientRect(), cut = s.querySelector('.wire-cut');
    const rows = [...s.querySelectorAll('.cab-row')];
    // a részbe eső vezetékvégek; mindegyik a saját pontjához ér
    const k = +getComputedStyle(s.querySelector('.cab')).zoom || 1, svg = s.querySelector('svg.wires'), S = svg && svg.getBoundingClientRect(), pts = [...s.querySelectorAll('.pt')].map(x => ({ key: x.dataset.dev + '|' + x.dataset.pt, b: x.getBoundingClientRect() }));
    const ends = !svg ? [] : [...svg.querySelectorAll('.wire')].map(w => { const l = [...w.querySelectorAll('line')].pop(); return { key: w.dataset.to + '|' + w.dataset.toPt, x: S.left + l.x2.baseVal.value * k, y: S.top + l.y2.baseVal.value * k }; }).filter(t => t.y >= box.top && t.y <= box.bottom);
    return { top: b.top + scrollY, bottom: b.bottom + scrollY, h: b.height, zoom: +getComputedStyle(s.querySelector('.cab')).zoom, legend: s.querySelectorAll('.legend').length, title: s.querySelector('h2').innerText,
      avoid: [s, ...rows].every(e => getComputedStyle(e).breakInside === 'avoid'), cut: !cut || getComputedStyle(cut).overflow === 'hidden',
      rows: rows.map(r => +r.querySelector('.rail').dataset.row), ends: ends.length,
placed: ends.every(t => pts.some(d => d.key === t.key && t.x > d.b.left && t.x < d.b.right && t.y > d.b.top - 2 && t.y < d.b.bottom + 2)) };
  }));
  const printed = async (h, page) => {
    await goTab(h, page, 'nyomtat'); const screen = await sheets(page);
    assert.strictEqual(screen.length, 1); assert.strictEqual(screen[0].zoom, 1, 'a képernyőn is kisebb lett a rajz');
    const old = page.viewportSize(); await page.setViewportSize(A4); await page.emulateMedia({ media: 'print' });
    const r = await sheets(page), links = await page.locator('.cab-sheet').first().locator('.cab .wire').count();
    await page.emulateMedia({ media: null }); await page.setViewportSize(old);
    assert.deepStrictEqual(r.flatMap(x => x.rows), screen[0].rows, 'hiányzó vagy ismétlődő sor');
    assert.strictEqual(r.reduce((n, x) => n + x.ends, 0), links, 'hiányzó vagy ismétlődő vezeték');
    r.forEach((x, i) => {
      assert(x.h <= A4.height, 'nem fér egy oldalra: ' + x.title + ', ' + x.h); assert(x.avoid && x.cut && x.placed, JSON.stringify(x));
      assert(x.zoom >= .73 && x.zoom <= 1, 'olvashatatlanul kicsi: ' + x.zoom);
      assert.strictEqual(x.legend > 0, i === r.length - 1, 'a jelmagyarázat az utolsó résznél legyen');
    });
    return r;
  };
  for (const tpl of ['lakas1f', 'haz3f']) {
    await t('nyomtatás, ' + tpl + ': a szekrényrajz a jelmagyarázattal együtt egy oldalon marad, az elsőn, ha a fejléc alatt olvashatóan elfér', PHONE, tpl, async (h, page) => {
      for (const wires of [true, false]) {
        if (!wires) await h.press(page.locator('[data-act="wires"]'));
        const r = await printed(h, page);
        assert.strictEqual(r.length, 1); // a 3F rajz vezetékekkel csak külön oldalra fér, ilyenkor az elsőt a körök táblázata tölti ki
        if (tpl === 'lakas1f' || !wires) assert(r[0].bottom <= A4.height, 'kettétörik: ' + r[0].bottom); else assert(await page.evaluate(() => !!(document.querySelector('.doc .circs').compareDocumentPosition(document.querySelector('.cab-sheet')) & 4)), 'az első oldalon csak a fejléc van');
        await goTab(h, page, 'szekreny');
      }
    });
  }
  await t('nyomtatás: a magas szekrény rajza sorok között törik, minden sor és vezeték egyszer látszik', DESKTOP, 'haz3f', async (h, page) => {
    await resize(page, { rows: '5', modules: '24' }); assert.strictEqual((await printed(h, page)).length, 1);
    await goTab(h, page, 'szekreny'); await resize(page, { rows: '8', modules: '24' });
    await rewrite(page, p => { const src = p.rows.flat().filter(d => d.circuit).slice(0, 7); let n = 0; for (let r = 4; r < 8; r++) p.rows[r] = src.map(d => ({ ...JSON.parse(JSON.stringify(d)), id: 'uj' + n++ })); });
    const r = await printed(h, page); assert(r.length > 1); assert(r[0].bottom <= A4.height, 'az első rész nem fér a fejléc alá: ' + JSON.stringify(r.map(x => [x.title, x.top, x.bottom, x.zoom])));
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

  // ---- Fektetett telefon: a rajz fölött nincs hely, az ablak és a kötés sávja mégsem takarhatja a készüléket ----
  for (const [w, height] of [[844, 390], [932, 430], [667, 375]]) await t('fektetett telefon, ' + w + '×' + height + ': szerkesztés, mozgatás és kötés közben is látszik a készülék', { ...PHONE, viewport: { width: w, height } }, 'haz3f', async (h, page) => {
    // a készülék teljes egészében a képernyőn, a fejléc alatt van, és egyik megadott elem sem takarja
    const clear = async (id, sels) => {
      const r = await page.evaluate(([id, sels]) => {
        const box = e => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
        const d = box(document.querySelector('.dev[data-id="' + id + '"]')), wrap = box(document.querySelector('.cab-wrap'));
        return { d, wrap, wide: d.r - d.l > wrap.r - wrap.l - 16, top: box(document.querySelector('.topbar')).b, over: sels.map(s => box(document.querySelector(s))) };
      }, [id, sels]), d = r.d;
      assert(d.l >= 0 && (d.r <= w || r.wide) && d.t >= r.top - 1 && d.b <= height, 'a készülék nem látszik: ' + JSON.stringify(r));
      if (r.wide) { assert(sels[0] === '#sheet' && d.l < r.wrap.l + 12, 'a széles készülék eleje nem látszik: ' + JSON.stringify(r)); return; } // a 8 modulos levezető az ablak mellé nem fér ki: az eleje látszik, a többi görgethető
      r.over.forEach((o, i) => assert(!(d.l < o.r - 1 && d.r > o.l + 1 && d.t < o.b - 1 && d.b > o.t + 1), sels[i] + ' takarja a készüléket: ' + JSON.stringify(r)));
    };
    const all = (await h.ids()).flat(); assert((await h.rows()).flat().filter(d => d.type === 'spd').length === 1);
    for (const id of all) {
      await h.tap(id); await clear(id, ['#sheet']);
      for (const b of ['Törlés', 'Másolás', 'Mozgatás balra', 'Mozgatás jobbra', 'Kész']) {
        const x = await h.btn(b).boundingBox();
        assert(x.width >= 44 && x.height >= 44 && x.x >= 0 && x.x + x.width <= w && x.y + x.height <= height, b + ' gomb kilóg vagy túl kicsi');
      }
      assert(await page.$eval('.sheet-body', b => b.scrollWidth <= b.clientWidth && b.clientHeight >= 120), 'a mezőknek nem marad hely');
      await h.close();
    }
    await h.tap(all[1]);
    for (let i = 0; i < 4; i++) { await h.press(h.btn('Mozgatás jobbra')); await h.settle(); await clear(all[1], ['#sheet']); }
    await h.close();
    // a kijelölt készülék gombsora mellett is marad hely egy egész készüléknek
    const room = s => page.evaluate(s => document.querySelector(s).getBoundingClientRect().top - document.querySelector('.topbar').getBoundingClientRect().bottom, s);
    await page.evaluate(() => { document.querySelector('.rail').scrollIntoView(); }); assert(await room('.selbar') >= 124, 'a gombsor mellett nem fér el egy készülék');
    await h.press(page.locator('[data-act="desel"]'));
    const devs = (await h.rows()).flat(), fi = devs.filter(d => d.type === 'fi')[1];
    const see = async id => { await h.dev(id).evaluate(d => { const top = document.querySelector('.topbar').getBoundingClientRect().bottom; window.scrollBy(0, d.getBoundingClientRect().top - top - 6); }); await h.settle(); await clear(id, []); };
    await rewrite(page, p => { p.rows.flat().forEach(d => { if (d.circuit) d.feed = null; }); });
    await see(fi.id); for (const [i, d] of devs.filter(d => d.circuit && d.params.poles === '1P').slice(0, 4).entries()) { await tapPt(h, page, fi.id, 'b' + d.circuit.phase); await see(d.id); await clear(d.id, ['.wiring-bar']); await tapPt(h, page, d.id, 'bL'); await clear(d.id, ['.wiring-bar']); assert.strictEqual((await feeds(h))[d.id], fi.id); assert((await wiresOf(page)).includes(key(fi.id + '.b' + d.circuit.phase, d.id + '.bL'))); }
    assert(await page.locator('.tabbar').isVisible(), 'kötés után nem jött vissza a menü');
  });

  await t('jelzés pontja, telefon: a javaslatnak is van színe, a rajzon és a Körök lapon', PHONE, 'lakas1f', async (h, page) => {
    const c = (await h.rows()).flat().filter(d => d.type === 'mcb'); // 1: javaslat; 2: figyelmeztetés és javaslat; 3: hiba
    await rewrite(page, p => { const c = p.rows.flat().filter(d => d.type === 'mcb'); c[0].circuit.name = ''; c[1].circuit.name = ''; c[1].circuit.power = 3; c[2].feed = null; });
    const look = l => l.evaluate(e => { const b = getComputedStyle(e).backgroundColor; return [e.className.split(' ').pop(), b !== 'rgba(0, 0, 0, 0)' && b]; });
    const marks = []; for (const d of c.slice(0, 3)) marks.push(await look(h.dev(d.id).locator('.mark')));
    assert.deepStrictEqual(marks.map(x => x[0]), ['tip', 'warn', 'error']); assert(marks.every(x => x[1])); assert.strictEqual(new Set(marks.map(x => x[1])).size, 3);
    await goTab(h, page, 'korok');
    const dots = [], titles = []; for (const d of c.slice(0, 3)) { const l = page.locator('.ctable tr[data-id="' + d.id + '"] .dot'); dots.push(await look(l)); titles.push(await l.getAttribute('title')); }
    assert.deepStrictEqual(titles, ['Javaslat', 'Figyelmeztetés', 'Hiba']); assert(dots.every(x => x[1])); assert.strictEqual(new Set(dots.map(x => x[1])).size, 3);
  });

  await t('telefon: egyik oldal sem szélesebb a képernyőnél, a Beállítások és a dokumentáció sem', PHONE, 'haz3f', async (h, page) => {
    const fits = async name => { await h.settle(); const w = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.deepStrictEqual(w, [390, 390], name + ' vízszintesen kilóg'); };
    await goTab(h, page, 'anyag');
    for (const [i, x] of (await page.locator('.bom .pr input').all()).entries()) if (i < 3) { await x.fill('123456'); await x.blur(); await h.settle(); }
    for (const x of ['adatok', 'szekreny', 'korok', 'ellenorzes', 'anyag', 'nyomtat']) { await goTab(h, page, x); await fits(x); }
    await page.evaluate(() => { location.hash = '#/beallitasok'; }); await page.waitForSelector('.rules'); await fits('Beállítások');
    await page.evaluate(() => { location.hash = '#/'; }); await page.waitForSelector('.pitem'); await fits('Kezdőlap');
  });

  // ---- Az egész munkamenet egyben, üres tervtől a dokumentációig ----
  await t('teljes folyamat, telefon: üres terv, készülékek, szerkesztés, mozgatás, kötés, ellenőrzés, fájl, újranyitás, dokumentáció', PHONE, null, async (h, page) => {
    const f = await finger(page), w2 = key;
    const field = k => page.locator('#sheet [data-key="dev:' + k + '"]');
    const plan = () => page.evaluate(() => JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])));
    const byName = async n => (await h.rows()).flat().find(d => d.circuit && d.circuit.name === n);
    const tab = async name => { await h.press(page.locator('.tabbar').getByRole('link', { name })); await h.settle(); };
    const type = async (sel, v) => { await sel.fill(v); await sel.blur(); await h.settle(); };
    const calc = async () => (await page.locator('#sheet .calc b').allInnerTexts());
    page.on('dialog', d => d.accept());

    // 1. új üres terv, projektadatok és betáp
    assert.strictEqual(await page.locator('.pitem').count(), 0);
    await h.press(page.getByRole('button', { name: 'Üres szekrény' })); await h.settle();
    await type(page.locator('[data-key="meta.customer"]'), 'Próba Péter'); await type(page.locator('[data-key="meta.address"]'), 'Minta utca 1.');
    await h.press(page.getByRole('button', { name: '3F', exact: true })); await h.settle();
    await type(page.locator('[data-key="meta.mainFuse"]'), '25'); await type(page.locator('[data-key="meta.simultaneity"]'), '0,5');
    await page.selectOption('[data-key="cab.rows"]', '3'); await h.settle();
    let p = await plan();
    assert.deepStrictEqual([p.meta.customer, p.meta.address, p.meta.supply, p.meta.mainFuse, p.meta.simultaneity, p.cabinet.rows, p.cabinet.modules], ['Próba Péter', 'Minta utca 1.', '3F', 25, 0.5, 3, 12]);
    await h.press(page.getByRole('link', { name: 'Tovább a szekrényhez' })); await page.waitForSelector('.dev');
    assert.deepStrictEqual((await h.rows()).map(r => r.map(d => [d.type, d.params.ph, d.params.pole, d.feed])), [['L1', 'L2', 'L3', 'N', 'PE'].map(x => ['fokapocs', '3F', x, null]), [['spd', undefined, undefined, null]], []]);
    // a túlfeszültség-levezető alapból benne van, a betápot követi, és törölhető; törlés után nem kerül vissza
    const spd = (await h.rows())[1][0]; assert.strictEqual(spd.params.poles, '3P+N'); await h.tap(spd.id); await h.press(h.btn('Törlés')); await h.settle();
    assert.deepStrictEqual((await h.rows()).map(r => r.length), [5, 0, 0]); assert.strictEqual((await plan()).meta.noSpd, true);
    const blocks = (await h.ids())[0], block = blocks[0];

    // 2. készülékek hozzáadása: vezeték nélkül kerülnek be
    const add = async t => { const old = (await h.ids()).flat(); await h.press(page.locator('.chip[data-type="' + t + '"]')); await h.settle(); return (await h.rows()).flat().find(d => !old.includes(d.id)); };
    const fi1 = await add('fi'); assert.deepStrictEqual([fi1.feed, fi1.params.poles], [null, '4P']); assert.deepStrictEqual(await h.ids(), [blocks, [fi1.id], []], 'a 4P FI az első sorban nem fér el');
    await h.tap(fi1.id); await field('params.poles').selectOption('2P'); await h.settle(); await h.press(h.btn('Mozgatás balra')); await h.settle(); assert.deepStrictEqual(await h.ids(), [[...blocks, fi1.id], [], []]); await field('params.poles').selectOption('4P'); await page.locator('#toast.on').waitFor();
    assert(/a sorban így nem fér el/.test(await said(page)), 'nem szólt a túltelt sorról'); await h.settle();
    await h.press(h.btn('Mozgatás jobbra')); await h.settle(); await h.close(); // a 4P FI átlép a következő sorba
    assert.deepStrictEqual(await h.ids(), [blocks, [fi1.id], []]);
    // 3. szerkesztés a megnyíló ablakban; a számok a felhasználó által jóváhagyott példák
    const boiler = await add('mcb'); assert(await h.open()); assert.strictEqual(boiler.feed, null);
    await field('circuit.ctype').selectOption('bojler'); await h.settle(); await type(field('circuit.name'), 'Bojler');
    await type(field('circuit.power'), '2,3'); await type(field('circuit.length'), '20'); await field('circuit.cs').selectOption('2.5'); await h.settle();
    assert.deepStrictEqual(await calc(), ['10 A', '1,6 %']); await h.close();
    const stove = await add('mcb');
    await field('params.poles').selectOption('3P'); await h.settle(); await field('params.In').selectOption('20'); await h.settle();
    await type(field('circuit.name'), 'Tűzhely'); await type(field('circuit.power'), '11'); await type(field('circuit.length'), '25'); await field('circuit.cs').selectOption('4'); await h.settle();
    assert.deepStrictEqual(await calc(), ['15,9 A', '1 %']); await h.close();
    const lamp = await add('mcb');
    await field('circuit.ctype').selectOption('vilagitas'); await h.settle(); await type(field('circuit.name'), 'Világítás'); await field('circuit.phase').selectOption('L2'); await h.settle(); await h.close();
    let d = await byName('Bojler'); assert.deepStrictEqual([d.id, d.circuit.ctype, d.circuit.power, d.circuit.length, d.circuit.cs, d.feed], [boiler.id, 'bojler', 2.3, 20, 2.5, null]);
    d = await byName('Tűzhely'); assert.deepStrictEqual([d.id, d.params.poles, d.params.In, d.circuit.power, d.circuit.length, d.circuit.cs, d.circuit.phase, d.feed], [stove.id, '3P', 20, 11, 25, 4, '3F', null]);
    d = await byName('Világítás'); assert.deepStrictEqual([d.id, d.circuit.ctype, d.circuit.phase, d.feed], [lamp.id, 'vilagitas', 'L2', null]);
    assert.deepStrictEqual(await h.ids(), [blocks, [fi1.id, boiler.id, stove.id, lamp.id], []]);
    assert((await page.locator('.strip-top').allTextContents()).join().includes('2 Tűzhely'));
    // második FI a többi típus közül
    await h.press(page.locator('.chip[data-act="addmenu"]')); await h.press(page.locator('.type[data-type="fi"]')); await h.settle();
    const fi2 = (await h.rows()).flat().find(x => x.type === 'fi' && x.id !== fi1.id); if (!(await h.open())) await h.tap(fi2.id); await field('params.poles').selectOption('2P'); await h.settle(); await h.close(); assert.strictEqual(fi2.feed, null); assert.deepStrictEqual(await wiresOf(page), []);

    // 4. mozgatás ujjal: a második FI és a lámpakör a harmadik sorba; a kötés nem változik
    const drag = async (id, row, before, first) => {
      const start = await h.rows();
      await page.evaluate(() => { document.querySelector('.rail[data-row="1"]').scrollIntoView({ block: 'start' }); window.scrollBy(0, -110); }); await f.wait(80);
      const slots = page.locator('.rail[data-row="' + row + '"] .slot'), slot = async () => { const b = await (first ? slots.first() : slots.last()).boundingBox(); return [b.x + b.width / 2, b.y + 50]; };
      await f.grab(id); await f.go(before ? () => f.at(before, 0.2) : slot); await f.up(); await f.clean();
      const by = rows => rows.flat().map(({ pos, ...d }) => d).sort((a, b) => a.id < b.id ? -1 : 1); assert.deepStrictEqual(by(await h.rows()), by(start), 'a mozgatás mást is megváltoztatott');
    };
    await drag(fi2.id, 2, null, true); await drag(lamp.id, 2);
    const order = [blocks, [fi1.id, boiler.id, stove.id], [fi2.id, lamp.id]];
    assert.deepStrictEqual(await h.ids(), order); assert.deepStrictEqual(await h.drawn(), order);
    await drag(stove.id, 1, boiler.id); order[1] = [fi1.id, stove.id, boiler.id]; assert.deepStrictEqual(await h.ids(), order);

    // 5. addig egyetlen jelzés a bekötésről; aztán a rajzon, pontról pontra minden, a bojler kivételével
    const issues = level => page.locator('.issue.' + level).allInnerTexts();
    await tab('Ellenőrzés'); assert.deepStrictEqual((await issues('error')).map(x => x.trim().split('\n')[0].slice(0, 24)), ['Még nincs bekötve semmi'], (await issues('error')).join('\n')); await tab('Szekrény');
    if (await page.locator('[data-act="desel"]').count()) await h.press(page.locator('[data-act="desel"]'));
    const links = [], run = async (from, ...to) => { for (const x of to) { await pair(h, page, from, x); links.push(w2(from, x)); } };
    const L3 = ['L1', 'L2', 'L3']; for (const [i, l] of L3.entries()) { await run('main.' + l, blocks[i] + '.' + l); await run(blocks[i] + '.' + l, fi1.id + '.t' + l, ...(l === 'L2' ? [fi2.id + '.tL'] : [])); await run(fi1.id + '.b' + l, stove.id + '.b' + l); }
    await run('main.N', blocks[3] + '.N'); await run(blocks[3] + '.N', fi1.id + '.tN', fi2.id + '.tN'); await run('main.PE', blocks[4] + '.PE'); await run(fi2.id + '.bL', lamp.id + '.bL'); assert.deepStrictEqual(await wiresOf(page), links.sort());
    const want = { [block]: 'main', [blocks[1]]: 'main', [blocks[2]]: 'main', [blocks[3]]: null, [blocks[4]]: null, [fi1.id]: block, [fi2.id]: blocks[1], [stove.id]: fi1.id, [boiler.id]: null, [lamp.id]: fi2.id };
    assert.deepStrictEqual(await feeds(h), want); await checkWires(h, page);

    // 6. ellenőrzés: a bekötetlen bojler hiba, onnan a rajzra lépve bekötve megszűnik
    await tab('Ellenőrzés');
    let err = await issues('error'); assert(err.some(x => /Bojler/.test(x) && /nincs bekötve/.test(x)), err.join('\n')); assert(!err.some(x => /Tűzhely|Világítás/.test(x)));
    assert.strictEqual(await page.locator('.counts .err b').innerText(), String(err.length));
    await h.press(page.locator('.issue.error').filter({ hasText: 'Bojler' }).first().locator('[data-act="show"]')); await page.waitForSelector('.dev.sel');
    assert.strictEqual(await h.selected(), boiler.id);
    await h.press(page.locator('[data-act="desel"]')); await pair(h, page, fi1.id + '.bL1', boiler.id + '.bL');
    want[boiler.id] = fi1.id; assert.deepStrictEqual(await feeds(h), want);
    await tab('Ellenőrzés'); assert.deepStrictEqual(await issues('error'), []);
    await tab('Körök');
    const lines = await page.locator('.ctable tr.row').evaluateAll(x => x.map(r => [r.dataset.id, r.querySelector('.m1').textContent + ' · ' + r.closest('tbody').querySelector('.gn').textContent, r.querySelector('.m2').textContent]));
    assert.deepStrictEqual(lines.map(x => x[0]), [stove.id, boiler.id, lamp.id]);
    assert(/3F · FI 1$/.test(lines[0][1]) && /L1 · FI 1$/.test(lines[1][1]) && /L2 · FI 2$/.test(lines[2][1]), JSON.stringify(lines));
    assert(/5×4 mm² · 25 m · 11 kW · ΔU 1 %/.test(lines[0][2]) && /3×2,5 mm² · 20 m · 2,3 kW · ΔU 1,6 %/.test(lines[1][2]), JSON.stringify(lines));

    // 7. mentés fájlba, törlés a telefonról, megnyitás a fájlból, újratöltés
    const saved = await plan(), pick = p => { const { updated, ...rest } = p; return rest; };
    const [dl] = await Promise.all([page.waitForEvent('download'), h.press(page.getByRole('button', { name: 'Mentés fájlba' }))]);
    assert(/^Proba_Peter_.*\.elosztoterv\.json$/.test(dl.suggestedFilename()), dl.suggestedFilename());
    const file = await dl.path(), json = JSON.parse(require('fs').readFileSync(file, 'utf8'));
    assert.strictEqual(json.kind, 'project'); assert.deepStrictEqual(json.project, saved);
    await h.press(page.getByRole('link', { name: 'Vissza a tervekhez' })); await h.press(page.locator('[data-act="pmenu"]')); await h.press(page.locator('[data-act="pdel"]')); await h.settle();
    assert.strictEqual(await page.locator('.pitem').count(), 0); assert.strictEqual(await page.evaluate(id => localStorage.getItem('et.p.' + id), saved.id), null);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), h.press(page.getByRole('button', { name: 'Terv megnyitása fájlból' }))]);
    await chooser.setFiles({ name: dl.suggestedFilename(), mimeType: 'application/json', buffer: require('fs').readFileSync(file) });
    await page.waitForSelector('.dev'); assert.deepStrictEqual(pick(await plan()), pick(saved), 'a fájlból megnyitott terv eltér');
    await page.reload(); await page.waitForSelector('.dev');
    assert.deepStrictEqual(pick(await plan()), pick(saved)); assert.deepStrictEqual(await h.drawn(), order); assert.deepStrictEqual(await feeds(h), want); await checkWires(h, page);

    // 8. dokumentáció: adatok, rajz, kötési lista, körök, anyagjegyzék, nyomtatás
    await tab('Anyag'); await h.press(page.getByRole('link', { name: 'Dokumentáció (PDF)' })); await page.waitForSelector('.doc');
    const list = await checkList(h, page), at = id => { const r = list.rows.find(x => x.to.some(y => y.id === id)); return [r.sec, r.kind, r.from.text, r.to.map(y => y.text).join('; ')]; };
    assert.deepStrictEqual([block, fi1.id, fi2.id, stove.id, boiler.id, lamp.id].map(at), [['terminals', 'L1', 'Betáp L1', 'Főelosztó kapocs L1'], ['fi', 'L1', 'Főelosztó kapocs L1', 'FI 1 felső L1'], ['fi', 'L2', 'Főelosztó kapocs L2', 'FI 1 felső L2; FI 2 felső L'], ['rcd', 'L1', 'FI 1 alsó L1', 'FI 1 1. kör · Tűzhely alsó L1; FI 1 2. kör · Bojler alsó L'], ['rcd', 'L1', 'FI 1 alsó L1', 'FI 1 1. kör · Tűzhely alsó L1; FI 1 2. kör · Bojler alsó L'], ['rcd', 'L2', 'FI 2 alsó L', 'FI 2 3. kör · Világítás alsó L']]); assert.deepStrictEqual(list.open, []);
    const text = await page.locator('.doc').innerText(); for (const x of ['Próba Péter', 'Minta utca 1.', '3 fázis, 3×25 A, N + PE', '3×12 modul']) assert(text.includes(x), x + ' nincs a dokumentációban');
    const circs = await page.$$eval('.doc .circs tbody tr', x => x.map(r => [...r.cells].map(c => c.textContent.trim())));
    assert.deepStrictEqual(circs.map(c => [c[1], c[4], c[8], c[9]]), [['Tűzhely', '3F', 'FI 1', '1 %'], ['Bojler', 'L1', 'FI 1', '1,6 %'], ['Világítás', 'L2', 'FI 2', '']]);
    const bom = await page.locator('.doc table').filter({ hasText: 'Bruttó végösszeg' }).innerText();
    assert(L3F.every(x => new RegExp('Főelosztó kapocs ' + x + '\\s+1 db').test(bom)) && /FI-relé 4P[^\n]*1 db/.test(bom) && /3P[^\n]*1 db/.test(bom), bom);
    await page.evaluate(() => { window.print = () => { window.printed = (window.printed || 0) + 1; }; });
    await h.press(page.getByRole('button', { name: 'Nyomtatás / PDF' })); assert.strictEqual(await page.evaluate(() => window.printed), 1);
    const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true }); assert.strictEqual(pdf.subarray(0, 5).toString(), '%PDF-'); assert(pdf.length > 20000);
  });

  // ---- Ellenőrzés: bekötetlen pontok (18) ----
  // A felhasználó teljes bekötése a tárolt tervbe; skip(készülék, pont, vezető): amit ki kell hagyni; bar: a 2. sor villás síne
  const wireAll = async (page, skip, bar) => {
    await page.evaluate(([skip, bar]) => {
      const no = eval(skip), k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)), three = p.meta.supply === '3F', all = p.rows.flat(), kap = x => all.find(d => d.type === 'fokapocs' && d.params.pole === x), fis = all.filter(d => d.type === 'fi'), spd = all.find(d => d.type === 'spd'), Ls = three ? ['L1', 'L2', 'L3'] : ['L1'], pt = l => three ? l : 'L';
      const link = (a, x, b, y) => { if (no(b, y, fis.indexOf(b))) return; const r = ET.connect(p, { dev: a.id || a, pt: x }, { dev: b.id, pt: y }); if (!r.ok) throw new Error(r.error); };
      Ls.forEach(l => { link('main', l, kap(l), l); link(kap(l), l, spd, 't' + pt(l)); fis.forEach(f => link(spd, 't' + pt(l), f, 't' + pt(l))); }); link('main', 'N', kap('N'), 'N'); link('main', 'PE', kap('PE'), 'PE'); link(kap('PE'), 'PE', spd, 'tPE'); link(kap('N'), 'N', spd, 'bN'); fis.forEach(f => link(kap('N'), 'N', f, 'tN'));
      all.filter(d => /^(fokapcsolo|csengotrafo|fazisjelzo)$/.test(d.type)).forEach(d => ET.pointsOf(p, d).filter(x => x.side === 'top').forEach(x => { const w = x.wire === 'L' ? 'L1' : x.wire; link(kap(w), w, d, x.id); }));
      if (bar) { const r = ET.addBar(p, bar); if (!r.ok) throw new Error(r.error); }
      p.rows.forEach((row, r) => { let fi = null; const c = row.filter(d => d.circuit); row.forEach(d => { if (d.type === 'fi') fi = d; else if (d.circuit) (d.params.poles === '3P' ? Ls : [d.circuit.phase]).forEach(l => { if (bar && r === bar.row && (!bar.feed || c.indexOf(d) > 2)) return; link(fi, 'b' + pt(l), d, 'b' + (d.params.poles === '3P' ? l : 'L')); }); }); });
      localStorage.setItem(k, JSON.stringify(p));
    }, [String(skip || (() => false)), bar || null]);
    await page.reload(); await page.waitForSelector('.dev');
  };
  const issueList = page => page.$$eval('.issue', x => x.map(i => [i.className.split(' ')[1], i.querySelector('b').innerText, [...i.querySelectorAll('[data-act="show"]')].map(b => b.dataset.id + '|' + (b.dataset.pt || ''))]));
  // A megmutatott pont kiemelve, a fejléc és a kijelölt készülék sávja között, teljes egészében látszik
  const shownAt = async page => { await page.waitForSelector('.cab .pt.aim'); return page.evaluate(() => { const l = [...document.querySelectorAll('.cab .pt.aim')], b = l[0].getBoundingClientRect(), hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2); return { n: l.length, at: l[0].dataset.dev + '|' + l[0].dataset.pt, sel: document.querySelector('.dev.sel').dataset.id, seen: b.left >= 0 && b.right <= innerWidth && b.top > document.querySelector('.topbar').getBoundingClientRect().bottom && b.bottom < Math.min(innerHeight, document.querySelector('.selbar').getBoundingClientRect().top), front: l[0].contains(hit) || hit.closest('.dev') === l[0].closest('.dev') }; }); };

  for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) await t('bekötetlen pontok, ' + label + ': készülékenként egy jelzés a hiányzó ponttal, a jelzés a rajzon arra a pontra ugrik; a körök soronként összevonva', device, 'haz3f', async (h, page) => {
    // hiányzik: a 2. FI felső N-je, a levezető PE-je, a főkapcsoló és a jelző N-je, a 3. sor összes köre, a 4. sor első köre
    await wireAll(page, `(d, pt, fi) => (fi === 1 && pt === 'tN') || (d.type === 'spd' && pt === 'tPE') || (/^(fokapcsolo|fazisjelzo)$/.test(d.type) && pt === 'tN') || (d.circuit && (p.rows[2].includes(d) || p.rows[3].indexOf(d) === 1))`.replace(/p\.rows/g, "JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])).rows.map(r => r.map(x => x.id))").replace(/includes\(d\)/, 'includes(d.id)').replace(/indexOf\(d\)/, 'indexOf(d.id)'));
    const rows = await h.rows(), all = rows.flat(), one = f => all.find(f).id, fis = all.filter(d => d.type === 'fi').map(d => d.id), c3 = rows[2].filter(d => d.circuit);
    assert(!(await page.locator('.pt.aim').count())); await goTab(h, page, 'ellenorzes');
    const list = await issueList(page), wiring = list.filter(x => /beköt|N nélkül/.test(x[1])), at = { spd: one(d => d.type === 'spd') + '|tPE', fi: fis[1] + '|tN' };
    assert.deepStrictEqual(wiring.map(x => [x[0], x[1].replace(/ · .*?:/, ':')]), [['error', 'Túlfeszültség-levezető: nincs bekötve a felső PE'], ['error', 'FI 2: nincs bekötve a felső N'], ['error', '3. sor: 6 kismegszakító nincs bekötve'], ['error', '11. kör: nincs bekötve az alsó L'], ['tip', 'N nélkül: Főkapcsoló, Fázisjelző']]);
    assert.deepStrictEqual(wiring.map(x => x[2]), [[at.spd], [at.fi], c3.map(d => d.id + (d.params.poles === '3P' ? '|bL1' : '|bL')), [rows[3][1].id + '|bL'], [one(d => d.type === 'fokapcsolo') + '|tN', one(d => d.type === 'fazisjelzo') + '|tN']]);
    // a sok egyforma kör összecsukva, egyenként megnyitható
    const more = page.locator('.issue details.more'); assert.strictEqual(await more.count(), 1); assert(!(await more.locator('.chip').first().isVisible())); const box = await more.locator('summary').boundingBox(); assert(box.height >= 44);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'az oldal vízszintesen kilóg');
    const jump = async (loc, key) => { await h.press(loc); const s = await shownAt(page); assert.deepStrictEqual(s, { n: 1, at: key, sel: key.split('|')[0], seen: true, front: true }); assert.strictEqual(await page.locator('.dev.sel').count(), 1); };
    const show = text => page.locator('.issue').filter({ hasText: text }).locator('[data-act="show"]');
    await jump(show('felső PE'), at.spd); await checkPoints(h, page); await goTab(h, page, 'ellenorzes'); await jump(show('FI 2: nincs'), at.fi); await checkPoints(h, page);
    for (const i of [0, c3.length - 1]) { await goTab(h, page, 'ellenorzes'); await h.press(more.locator('summary')); for (const b of await more.locator('.chip').all()) { const x = await b.boundingBox(); assert(x.height >= 44 && x.x >= 0 && x.x + x.width <= device.viewport.width); } await jump(more.locator('.chip').nth(i), wiring[2][2][i]); }
    // a kijelölés megszüntetésével a jelölés is eltűnik; bekötve a jelzés megszűnik
    await h.press(page.locator('[data-act="desel"]')); assert.strictEqual(await page.locator('.pt.aim').count(), 0);
    await pair(h, page, one(d => d.type === 'fokapocs' && d.params.pole === 'N') + '.N', fis[1] + '.tN'); await goTab(h, page, 'ellenorzes');
    assert.deepStrictEqual((await issueList(page)).filter(x => /beköt|N nélkül/.test(x[1])).map(x => x[2]), wiring.filter(x => x[2][0] !== at.fi).map(x => x[2]));
  }, true);

  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('teljes bekötés villás sínnel, ' + label + ': nincs bekötési jelzés, a kötési lista a szerelés sorrendjében, nyomtatásban a rajz egy A4-es oldalon ugyanez', device, 'haz3f', async (h, page) => {
    await wireAll(page, '() => false', { kind: '3P', row: 1, side: 'bottom', pos: 5, len: 4 }); const rows = await h.rows(), c = rows[1].filter(d => d.circuit), fi = rows[1].find(d => d.type === 'fi').id;
    await page.evaluate(([fi, c]) => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)); ['L1', 'L2', 'L3'].forEach((l, i) => { const r = ET.connect(p, { dev: fi, pt: 'b' + l }, { dev: c[i].id, pt: 'bL' }); if (!r.ok) throw new Error(r.error); }); localStorage.setItem(k, JSON.stringify(p)); }, [fi, c]); await page.reload(); await page.waitForSelector('.dev'); await checkBars(h, page);
    await goTab(h, page, 'ellenorzes'); assert.deepStrictEqual((await issueList(page)).map(x => x[1]), []);
    await goTab(h, page, 'nyomtat'); const list = await checkList(h, page); assert.deepStrictEqual(list.open, []);
    assert.deepStrictEqual(await page.$$eval('.doc .wlist tbody', x => x.map(b => b.dataset.kind)), ['terminals', 'spd', 'other', 'fi', 'rcd', 'rcd', 'rcd', 'rcd', 'bars']);
    // a levezető L1 pontjáról mind a négy FI egy sorban; a sín három sávja, a 4. kör csak a sínen át, az FI 1 jelével
    const spd = rows.flat().find(d => d.type === 'spd').id; assert.deepStrictEqual(list.rows.filter(r => r.from.at === spd + '|tL1').map(r => r.to.map(x => x.text)), [['FI 1 felső L1', 'FI 2 felső L1', 'FI 3 felső L1', 'FI 4 felső L1']]);
    assert.deepStrictEqual(list.bars.map(b => [b.sign, b.pts.map(x => [x.id, x.mark])]), [['L1', [[c[0].id, 'FI 1'], [c[3].id, 'FI 1']]], ['L2', [[c[1].id, 'FI 1']]], ['L3', [[c[2].id, 'FI 1']]]]); assert.strictEqual(list.heads[0].trim(), 'Villás sín 3P, 2. sor alul, 6–9. modul');
    await page.setViewportSize(A4); await page.emulateMedia({ media: 'print' }); const s = await sheets(page); assert.strictEqual(s.length, 1); assert(s[0].h <= A4.height && s[0].zoom >= .73 && s[0].legend === 2 && s[0].avoid, JSON.stringify(s)); await checkBars(h, page, '.doc .cab', s[0].zoom);
  }, true);

  // ---- Egyvonalas rajz ----
  const wireAll2 = async page => { const back = await page.evaluate(() => { const x = location.hash; location.hash = x.replace(/[^/]+$/, 'szekreny'); return x; }); await page.waitForSelector('.dev'); await wireAll(page); await page.evaluate(x => { location.hash = x; }, back); await page.waitForSelector('.oneline'); };
  for (const tpl of ['lakas1f', 'haz3f']) for (const [label, device] of [['telefon', PHONE], ['gép', DESKTOP]]) await t('egyvonalas rajz, ' + label + ', ' + tpl + ': az Anyag lapról nyílik, minden kör rajta van, a feliratok nem érnek össze, egy A4-es lapra fér; a dokumentációban is benne van', device, tpl, async (h, page) => {
    await goTab(h, page, 'anyag'); await h.press(page.locator('a.out', { hasText: 'Egyvonalas rajz' })); await page.waitForSelector('.oneline'); assert(await page.locator('.one-open').count(), 'nincs jelezve a bekötetlen készülék');
    await wireAll2(page); assert.strictEqual(await page.locator('.one-open').count(), 0);
    const n = (await h.rows()).flat().filter(d => d.circuit).length;
    const check = async () => {
      const r = await page.evaluate(() => { const s = document.querySelector('.oneline'), S = s.getBoundingClientRect(), b = [...s.querySelectorAll('text')].filter(x => !x.closest('.sym')).map(x => ({ t: x.textContent, b: x.getBoundingClientRect() })), hit = [];
        b.forEach((x, i) => { if (x.b.left < S.left - 1 || x.b.right > S.right + 1 || x.b.bottom > S.bottom + 1) hit.push('kilóg: ' + x.t); b.slice(i + 1).forEach(y => { if (Math.min(x.b.right, y.b.right) - Math.max(x.b.left, y.b.left) > 1 && Math.min(x.b.bottom, y.b.bottom) - Math.max(x.b.top, y.b.top) > 3) hit.push(x.t + ' / ' + y.t); }); });
        return { hit, circuits: s.querySelectorAll('.sym[data-type="mcb"], .sym[data-type="kombi"]').length, h: document.querySelector('.one-sheet').getBoundingClientRect().height, bottom: document.querySelector('.one-sheet').getBoundingClientRect().bottom - document.querySelector('.doc').getBoundingClientRect().top, over: document.documentElement.scrollWidth - innerWidth }; });
      assert.deepStrictEqual(r.hit, []); assert.strictEqual(r.circuits, n); assert(r.over <= 0, 'vízszintesen kilóg'); return r;
    };
    await check(); const old = page.viewportSize(), print = async () => { await page.setViewportSize(A4); await page.emulateMedia({ media: 'print' }); const r = await check(); await page.emulateMedia({ media: null }); await page.setViewportSize(old); return r; };
    assert((await print()).bottom <= A4.height, 'nem fér egy lapra'); await goTab(h, page, 'nyomtat'); assert((await print()).h <= A4.height, 'nem fér egy lapra');
  }, true);
  for (const tpl of ['lakas1f', 'haz3f']) await t('nyomtatás, ' + tpl + ': bekötött tervnél sem marad csak a fejléc az 1. oldalon, az utolsó oldalra nem csak a záró sor jut', PHONE, tpl, async (h, page) => {
    await wireAll(page); await goTab(h, page, 'nyomtat'); await page.setViewportSize(A4); await page.emulateMedia({ media: 'print' }); const [s] = await sheets(page); assert(s.h <= A4.height);
    const at = await page.evaluate(() => { const y = q => { const b = document.querySelector(q).getBoundingClientRect(); return [b.top + scrollY, b.bottom + scrollY]; }; return { kv: y('.doc .kv'), circs: y('.doc .circs'), last: document.querySelector('.doc').lastElementChild.className, glue: getComputedStyle(document.querySelector('.doc .mat tr:last-child')).breakBefore, disc: !!document.querySelector('h2 + .disc') }; });
    // vagy a rajz fér ki a fejléc alatt, vagy a körök táblázata tölti ki az oldalt, és a rajz utána jön
    if (s.bottom > A4.height) assert(at.circs[0] > at.kv[1] && at.circs[1] < s.top && at.circs[1] > A4.height / 2, JSON.stringify([at, s])); else assert(at.circs[0] > s.bottom);
    assert.strictEqual(s.bottom > A4.height, tpl === 'haz3f'); assert.deepStrictEqual([at.last, at.glue, at.disc], ['mat', 'avoid', true]);
  }, true);

  // ---- Egymásra lógó jelek: minden készüléktípus és kivitel, FI alatt hiányzó N-nel és bekötetlenül is ----
  const EVERY = `(()=>{const k='et.p.'+location.hash.split('/')[2],q=JSON.parse(localStorage.getItem(k)),S=ET.mergeSettings(null),three=q.meta.supply==='3F';q.cabinet.modules=24;q.rows=[[]];q.wires=[];
 const mk=(t,o)=>{const d=ET.newDevice(t,S,q.meta.supply);Object.assign(d.params,o);if(d.circuit)d.circuit.name='Konyha';d.feed=null;let r=q.rows.findIndex(x=>ET.rowUsed(x)+ET.modulesOf(d)<=24);if(r<0){q.rows.push([]);r=q.rows.length-1}d.pos=ET.rowUsed(q.rows[r]);q.rows[r].push(d);return d};
 const list=()=>[['mcb',{poles:'1P'}],['mcb',{poles:'2P'}],['mcb',{poles:'3P'}],['mcb',{poles:'4P'}],['kombi',{poles:'1P+N'}],['kombi',{poles:'3P+N'}],['fi',{poles:'2P'}],['fi',{poles:'4P'}],['fokapcsolo',{poles:'1P'}],['fokapcsolo',{poles:'2P'}],['fokapcsolo',{poles:'4P'}],['spd',{poles:'1P+N'}],['spd',{poles:'3P+N'}],...['fazisjelzo','jelzolampa','almero','magneskapcsolo','impulzusrele','idokapcsolo','lepcsohazi','csengotrafo','csengo','alkonykapcsolo','dindugalj','atkapcsolo','tapegyseg','fosorkapocs','npeblokk','egyeb'].map(x=>[x,{}]),['idokapcsolo',{kind:'analóg'}],['idokapcsolo',{kind:'digitális, 1 modulos'}]];
 ['L1','L2','L3','N','PE'].forEach(x=>mk('fokapocs',{pole:x}));
 const f=mk('fi',{poles:'4P'});for(let i=0;i<2;i++)list().forEach(x=>{const d=mk(...x);if(!i)d.want=1});
 q.cabinet.rows=q.rows.length;const L=(a,x,b,y)=>ET.connect(q,{dev:a.id||a,pt:x},{dev:b.id,pt:y});
 q.rows.flat().filter(d=>d.want).forEach(d=>{delete d.want;const spec=ET.pointSpec(d.type),s=spec.input==='bottom'?'b':'t';ET.pointsOf(q,d).filter(x=>/^L/.test(x.wire)&&(x.side!=='bottom'||s==='b')&&!(x.side==='top'&&s==='b')).forEach(x=>L(f,'b'+(x.wire==='L'?'L1':x.wire),d,x.id))});
 localStorage.setItem(k,JSON.stringify(q))})()`;
  // A készülék kiírásai, jelei, pontjai és kezelőszervei páronként; a kapocs alsó nyílása szándékosan a pont mögött van
  const overlaps = page => page.evaluate(() => {
    const out = new Set(); let n = 0;
    [...document.querySelectorAll('.cab')].find(c => c.offsetHeight).querySelectorAll('.dev').forEach(d => {
      const D = d.getBoundingClientRect(), el = [...d.querySelectorAll('.t,.c,.no,.testb,.fib,.nofeed,.mark,.pt,.lever,.lcd,.led,.leds,.wins,.lamp,.sock,.knob,.dial')].filter(e => e.offsetHeight).map(e => {
        const cls = String(e.className.baseVal || e.className).split(' ')[0], o = e.getBoundingClientRect(); if (!/^[tc]$/.test(cls)) return [cls, o];
        const R = document.createRange(); R.selectNodeContents(e); const b = R.getBoundingClientRect(), k = b.height * .18; return [cls, { left: Math.max(b.left, o.left), right: Math.min(b.right, o.right), top: b.top + k, bottom: b.bottom - k }]; // a sorköz nem számít
      }).filter(x => x[1].right > x[1].left);
      el.forEach(([c, a], i) => { n++; if (a.left < D.left - .5 || a.right > D.right + .5 || a.top < D.top - .5 || a.bottom > D.bottom + .5) out.add(d.className + ': ' + c + ' kilóg'); el.slice(i + 1).forEach(([e, b]) => { if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > .5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .5) out.add(d.className + ': ' + c + ' és ' + e); }); });
    });
    return { n, bad: [...out] };
  });
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('egymásra lógó jelek, ' + label + ': egyik készüléken sem takarja egymást pont, felirat, FI-jel, ✕, hibajel, T gomb és kar; kijelölt pontnál és nyomtatásban sem', device, 'haz3f', async (h, page) => {
    await page.evaluate(EVERY); await page.reload(); await page.waitForSelector('.dev');
    const clean = async where => { const r = await overlaps(page); assert(r.n > 300, String(r.n)); assert.deepStrictEqual(r.bad, [], where); };
    assert(await page.locator('.dev.k-fi > .nofeed').count() > 1 && await page.locator('.dev.marked > .fib').count() > 5); await clean('rajz'); await checkPoints(h, page);
    const fi = (await h.rows()).flat().find(d => d.type === 'fi').id; await tapPt(h, page, fi, 'bL1'); await clean('kijelölt pont'); await h.press(inBar(page, 'Mégse')); await goTab(h, page, 'nyomtat'); await page.setViewportSize(A4); await page.emulateMedia({ media: 'print' }); await clean('nyomtatás');
  }, true);

  // ---- Villás elosztósín (17/b) ----
  // A sínek rajza a tényleges pontokhoz és vezetékekhez képest: a villa a saját pontjának közepénél, a készülék szélén van, a felirat egyik vezetékkel,
  // ponttal és felirattal sem ütközik, a sín a csatornában, a soron belül marad
  async function checkBars(h, page, root = '.cab', zoom = 1) {
    await checkWires(h, page, root, zoom);
    const r = await page.evaluate(root => {
      const box = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; }, cab = [...document.querySelectorAll(root)].find(c => c.offsetHeight);
      const p = ET.normalize(JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])), ET.DEFAULT_SETTINGS), rails = [...cab.querySelectorAll('.rail')];
      return ET.barMap(p).map(b => {
        const q = c => cab.querySelector(c + '[data-bar="' + b.bar.id + '"]'), g = q('.comb-g'), t = q('.comb-t'), hit = q('.comb'), rail = rails[b.bar.row];
        return { bar: b.bar, tines: b.tines.map((x, i) => ({ ...x, want: x.label, box: box(g.querySelectorAll('.tine path')[i]), cls: g.querySelectorAll('.tine')[i].getAttribute('class'), text: t.querySelectorAll('text')[i].textContent, label: box(t.querySelectorAll('text')[i]), plate: box(t.querySelectorAll('.comb-l')[i]),
          point: x.dev && box([...cab.querySelectorAll('.pt')].find(e => e.dataset.dev === x.dev && e.dataset.pt === x.pt && e.dataset.side === b.bar.side)) })), crosses: t.querySelectorAll('.comb-x').length, over: [...cab.querySelectorAll('.wire')].every(w => w.compareDocumentPosition(t) & 4) && [...t.querySelectorAll('.comb-l')].every(l => { const f = getComputedStyle(l); return /^rgb\(/.test(f.fill) && f.opacity === '1' && f.fillOpacity === '1'; }),
          body: box(g.querySelector('.comb-b')), hit: hit && box(hit), rail: box(rail), devs: [...rail.querySelectorAll('.dev')].map(box), lines: [...cab.querySelectorAll('.wire line')].map(box), pts: [...cab.querySelectorAll('.pt')].map(box), strips: [...cab.querySelectorAll('.strip-top')].map(box) };
      });
    }, root);
    const hits = (a, b, s = .3) => a.l < b.r - s && b.l < a.r - s && a.t < b.b - s && b.t < a.b - s, mid = b => (b.l + b.r) / 2;
    for (const b of r) {
      const top = b.bar.side === 'top', edge = top ? Math.min(...b.devs.map(d => d.t)) : Math.max(...b.devs.map(d => d.b));
      assert(b.body.l > b.rail.l && b.body.r < b.rail.r + .5 && b.body.t > b.rail.t && b.body.b < b.rail.b, 'a sín kilóg a sorból'); assert(!b.devs.some(d => hits(d, b.body)), 'a sín készüléket takar');
      if (b.hit) assert(b.hit.l < b.body.l + 2 && b.hit.r > b.body.r - 2 && (top ? b.hit.t < b.body.t + 1 : b.hit.b > b.body.b - 1), 'a megnyomható felület nem a sínen van');
      b.tines.forEach(x => {
        assert.strictEqual(x.cls, 'tine ' + x.state); assert.strictEqual(x.text, x.want); assert(x.label.l > b.body.l - .5 && x.label.r < b.body.r + .5 && x.label.t > b.body.t - 1 && x.label.b < b.body.b + 1, 'a felirat kilóg a sínről');
        if (x.point) assert(Math.abs(mid(x.box) - mid(x.point)) < 1.5, 'a villa nem a pontja alatt van');
        if (x.state === 'on') assert(top ? x.box.b > edge + .5 && x.box.b < x.point.t + 1.5 : x.box.t < edge - .5 && x.box.t > x.point.b - 1.5, 'a villa nem ér a pontjához'); else assert(top ? x.box.b < edge + .5 : x.box.t > edge - .5, x.state + ': a nem kötő villa hozzáér');
        // a felirat a villa alatt középen van, a vezetékek felett rajzolt, átlátszatlan alapon, amely minden alatta elmenő vezetéket eltakar; a szomszéd alapjához nem ér
        assert(Math.abs(mid(x.label) - mid(x.box)) < 1 && Math.abs(mid(x.plate) - mid(x.box)) < 1, 'a felirat nem a villa alatt van: ' + x.text); assert(x.plate.l <= x.label.l && x.plate.r >= x.label.r && x.plate.l > b.body.l && x.plate.r < b.body.r);
        b.tines.forEach(y => { if (y.i > x.i) assert(!hits(x.plate, y.plate), 'a sín feliratai egymásra lógnak'); }); b.lines.forEach(l => assert(!hits(l, x.label, .3) || (l.l > x.plate.l && l.r < x.plate.r), 'vezeték takarja a sín feliratát: ' + x.text)); assert(b.over, 'a felirat nincs a vezetékek felett'); b.pts.concat(b.strips).forEach(q => assert(!hits(q, x.box, 2 * zoom) && !hits(q, x.label), 'a sín pontot vagy feliratot takar'));
      });
      assert.strictEqual(b.crosses, b.tines.filter(x => x.state === 'bad').length);
    }
    return r;
  }
  // A betáptól az első FI-ig kötött terv, a fenti kötésekkel; a sín hozzáadása a felületen
  const feedFirst = async page => {
    await page.evaluate(() => {
      const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)), all = p.rows.flat(), three = p.meta.supply === '3F', kap = x => all.find(d => d.type === 'fokapocs' && d.params.pole === x), fi = all.find(d => d.type === 'fi');
      const link = (a, x, b, y) => { const r = ET.connect(p, { dev: a.id || a, pt: x }, { dev: b.id || b, pt: y }); if (!r.ok) throw new Error(r.error); };
      (three ? ['L1', 'L2', 'L3'] : ['L1']).forEach(l => { link('main', l, kap(l), l); link(kap(l), l, fi, 't' + (three ? l : 'L')); }); link('main', 'N', kap('N'), 'N'); link(kap('N'), 'N', fi, 'tN');
      localStorage.setItem(k, JSON.stringify(p));
    });
    await page.reload(); await page.waitForSelector('.dev');
  };
  const addBar = async (h, page, kind) => { await h.press(page.getByRole('button', { name: 'Továbbiak…' })); await h.press(page.getByRole('button', { name: new RegExp('^Villás sín ' + kind.replace('+', '\\+') + ' ') })); await h.settle(); assert(await h.open()); };
  const barsOf = page => page.evaluate(() => JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])).bars || []);
  const barField = (page, k) => page.locator('#sheet [data-key="bar:' + k + '"]');

  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) {
    await t('villás sín, ' + label + ': FI és 5 kör 1P sínnel, jó alapértékek, villánként kihagyható, törölhető, visszavonható', device, 'lakas1f', async (h, page) => {
      await feedFirst(page); const start = await feeds(h), [, row] = await h.rows(), fi = row[0], c = row.slice(1);
      await h.press(page.getByRole('button', { name: 'Továbbiak…' })); const names = await page.locator('#sheet [data-act="addbar"] b').allInnerTexts(); assert.deepStrictEqual(names, ['Villás sín 1P', 'Villás sín 2P', 'Villás sín 3P', 'Villás sín 3P+N']); await page.locator('#sheet [data-act="close"]').first().click();
      await addBar(h, page, '1P'); assert.match(await said(page), /1 villa kihagyva: A 2\. modulnál N pont van/);
      assert.deepStrictEqual(await barsOf(page), [{ id: 'sin-1', kind: '1P', row: 1, side: 'bottom', pos: 0, len: 7, first: 0, off: [1] }]);
      let now = await feeds(h); c.forEach(d => assert.strictEqual(now[d.id], fi.id)); assert.strictEqual(await page.locator('.comb.sel').count(), 1);
      // az ablak mellett a sín látszik
      const vis = await page.evaluate(() => { const b = document.querySelector('.comb.sel').getBoundingClientRect(); return [b.top > document.querySelector('.topbar').getBoundingClientRect().bottom, b.bottom < document.getElementById('sheet').getBoundingClientRect().top]; }); assert.deepStrictEqual(vis, [true, true]);
      // villánként kihagyható és visszatehető; ami zárlat lenne, az nem
      const tine = i => page.locator('#sheet .tine-b').nth(i); for (let i = 0; i < 7; i++) { const b = await tine(i).boundingBox(); assert(b.height >= 44 && b.width >= 100); }
      await h.press(tine(6)); await h.settle(); assert.deepStrictEqual((await barsOf(page))[0].off, [1, 6]); assert.strictEqual((await feeds(h))[c[4].id], null); assert.strictEqual(await tine(6).getAttribute('aria-pressed'), 'false');
      await h.press(tine(1)); await h.settle(); assert.match(await said(page), /2\. modulnál N pont van.*kihagyva marad/); assert.deepStrictEqual((await barsOf(page))[0].off, [1, 6]);
      await h.press(tine(6)); await h.settle(); assert.deepStrictEqual((await barsOf(page))[0].off, [1]);
      await h.close(); const g = await checkBars(h, page); assert.deepStrictEqual(g[0].tines.map(x => x.state), ['on', 'off', 'on', 'on', 'on', 'on', 'on']);
      // újranyitva ugyanaz; a sínre koppintva nyílik, a többi készülék ablaka is mutatja
      const saved = await h.rows(), bars = await barsOf(page); await page.reload(); await page.waitForSelector('.comb'); assert.deepStrictEqual([await h.rows(), await barsOf(page)], [saved, bars]);
      await h.tap(c[0].id); await h.press(page.locator('#sheet .wires-card').getByRole('button', { name: /^Szerkesztés: Villás sín 1P/ })); assert.match(await page.locator('#sheet h2').first().innerText(), /Villás sín 1P/); await h.close();
      await h.press(page.locator('.comb')); assert(await h.open());
      await barField(page, 'len').selectOption('5'); await h.settle(); now = await feeds(h); assert.deepStrictEqual(c.map(d => now[d.id]), [fi.id, fi.id, fi.id, null, null]);
      await h.press(page.locator('#sheet').getByRole('button', { name: 'Törlés' })); await h.settle(); assert(!(await h.open())); assert.deepStrictEqual(await barsOf(page), []); assert.deepStrictEqual(await feeds(h), start); assert.strictEqual(await page.locator('.comb, .comb-g').count(), 0);
      for (const n of [5, 7]) { await page.click('[data-act="undo"]'); await h.settle(); assert.strictEqual((await barsOf(page))[0].len, n); } await checkBars(h, page);
      // anyagjegyzék: fajta, hossz, darabszám; a 2. sorra nem kerül automatikus fésűs sín
      await page.evaluate(() => { location.hash = location.hash.replace(/szekreny$/, 'anyag'); }); await page.waitForSelector('.bom'); const bom = await page.locator('.bom').innerText(); assert.match(bom, /Villás elosztósín 1P\s*1 db: 7 modul; 1 db 18 modulos szálból kivágható[\s\S]*?7 modul/); assert.match(bom, /Fésűs sín[^\n]*[\s\S]*?1 db/);
    }, true);

    await t('villás sín, ' + label + ': 4P FI és 1P körök 3P sínnel, vezeték a sín alá, kijelölt pontnál a sínre koppintva is, nyomtatásban is látszik', device, 'haz3f', async (h, page) => {
      await feedFirst(page); const row = (await h.rows())[1], fi = row.find(d => d.type === 'fi'), c = row.filter(d => d.circuit);
      await addBar(h, page, '3P'); assert.match(await said(page), /5\. modulnál N pont van.*kör fázisa a sín szerint átállt/); await barField(page, 'pos').selectOption({ label: '6.' }); await h.settle(); await barField(page, 'len').selectOption('4'); await h.settle(); await h.close();
      assert.deepStrictEqual((await barsOf(page)).map(b => [b.kind, b.row, b.pos, b.len, b.off]), [['3P', 1, 5, 4, []]]); let now = await feeds(h); c.forEach(d => assert.strictEqual(now[d.id], null)); await checkBars(h, page);
      for (let i = 0; i < 3; i++) {
        const l = 'L' + (i + 1); await tapPt(h, page, fi.id, 'b' + l);
        if (i < 2) await tapPt(h, page, c[i].id, 'bL');
        else { const at = await page.evaluate(() => { const e = document.querySelector('.comb'), w = e.closest('.cab-wrap'); let b = e.getBoundingClientRect(); w.scrollLeft += b.left - 40; window.scrollBy(0, b.top - 350); b = e.getBoundingClientRect(); return [b.left + b.width * 2.4 / 4, b.top + b.height * .6]; }); await poke(page, at); await after(h, page); }
        assert.match((await bar(page).innerText()).replace(/\s+/g, ' '), new RegExp('^Összekötve FI 1 alsó ' + l)); await nothing(page);
      }
      const rows = (await h.rows())[1].filter(d => d.circuit); assert.deepStrictEqual(rows.map(d => [d.feed, d.circuit.phase]), ['L1', 'L2', 'L3', 'L1'].map(l => [fi.id, l])); await checkBars(h, page);
      // a sávon lévő másik fázis kötése elutasítva, a már összekötött pontok jelölve
      const n = (await wiresOf(page)).length; await tapPt(h, page, fi.id, 'bL2'); await tapPt(h, page, c[3].id, 'bL'); assert.match(await said(page), /két különböző fázist kötne össze/); assert.strictEqual((await wiresOf(page)).length, n); await h.press(inBar(page, 'Mégse'));
      await tapPt(h, page, c[0].id, 'bL'); assert.strictEqual(await cls(page, c[3].id, 'bL'), 'linked'); await tapPt(h, page, c[3].id, 'bL'); assert.match(await said(page), /villás sín már összeköti/); await h.press(inBar(page, 'Mégse')); await checkBars(h, page);
      // kijelölt pont nélkül a sínre nyomva a sín szerkeszthető
      const mid = await page.evaluate(() => { const b = document.querySelector('.comb').getBoundingClientRect(); return [Math.max(b.left, 0) + 30, b.top + b.height * .6]; }); await poke(page, mid); await h.settle(); assert(await h.open()); assert.strictEqual(await page.locator('.comb.sel').count(), 1); await h.close();
      // vezetékek nélkül is látszik a sín, és nyomtatásban is
      await h.press(page.locator('[data-act="wires"]')); assert.strictEqual(await page.locator('.cab .wire').count(), 0); assert.strictEqual(await page.locator('.comb-g .tine.on').count(), 4); await checkPoints(h, page); await h.press(page.locator('[data-act="wires"]'));
      await page.evaluate(() => { location.hash = location.hash.replace(/szekreny$/, 'nyomtat'); }); await page.waitForSelector('.doc .comb-g'); assert(/villás sín/.test(await page.locator('.doc .wire-legend').first().innerText())); assert.strictEqual(await page.locator('.doc button.comb').count(), 0);
      if (label === 'iPad') { await page.emulateMedia({ media: 'print' }); const z = await page.evaluate(() => +getComputedStyle([...document.querySelectorAll('.doc .cab')].find(c => c.offsetHeight)).zoom || 1); await checkBars(h, page, '.doc .cab', z); }
    }, true);

    await t('villás sín, ' + label + ': mozgatáskor a helyén marad, a zárlatos villa kimarad és üzenet szól róla; 2P, 3P+N és felső sín', device, 'lakas1f', async (h, page) => {
      await feedFirst(page); const row = (await h.rows())[1], c = row.slice(1);
      await addBar(h, page, '1P'); await h.close();
      await h.tap(c[0].id); await page.selectOption('#sheet [data-key="dev:params.poles"]', '1P+N'); await h.settle(); assert.match(await said(page), /kihagyott villa: A 4\. modulnál N pont van/);
      assert(/Villás sín 1P \(2\. sor alul\): kihagyott villa/.test(await page.locator('#sheet').innerText())); await h.close(); const g = await checkBars(h, page); assert.deepStrictEqual(g[0].tines.map(x => x.state), ['on', 'off', 'on', 'bad', 'on', 'on', 'on']);
      await page.click('[data-act="undo"]'); await h.settle(); assert(!(await checkBars(h, page))[0].tines.some(x => x.state === 'bad'));
      await h.tap(c[4].id); await h.press(h.btn('Mozgatás jobbra')); await h.settle(); assert.strictEqual((await feeds(h))[c[4].id], null); assert.strictEqual((await barsOf(page))[0].pos, 0); await h.close(); assert.strictEqual((await checkBars(h, page))[0].tines[6].state, 'free');
      // ugyanoda másik sín nem tehető, a túloldalra igen
      await addBar(h, page, '2P'); const b2 = (await barsOf(page))[1]; assert.deepStrictEqual([b2.kind, b2.row], ['2P', 2]); await barField(page, 'row').selectOption({ label: '2. sor' }); await h.settle(); assert.match(await said(page), /már van villás sín/); assert.strictEqual((await barsOf(page))[1].row, 2); assert.strictEqual(await barField(page, 'row').inputValue(), '2');
      await barField(page, 'side').selectOption('top'); await h.settle(); await barField(page, 'row').selectOption({ label: '2. sor' }); await h.settle(); await h.close(); await checkBars(h, page);
      await addBar(h, page, '3P+N'); assert.strictEqual(await barField(page, 'first').count(), 1); await h.close(); await checkBars(h, page); assert.strictEqual(await page.locator('.bars-list .chip').count(), 3);
      // kevesebb sor: a sín sora megmarad, amíg sín van rajta
      await page.evaluate(() => { location.hash = location.hash.replace(/szekreny$/, 'adatok'); }); await page.selectOption('[data-key="cab.rows"]', '1'); await h.settle(); assert.strictEqual((await barsOf(page)).length, 3); assert.strictEqual((await h.rows()).length, 3);
    }, true);
  }

  // ---- Az egész munkamenet az új bekötéssel (19): üres terv → elhelyezés üres helyekkel → betáp módja → kötés két ponttal, a felhasználó szabálya szerint →
  // villás sín → hibátlan ellenőrzés → fájl, visszanyitás, újratöltés → dokumentáció. Minden csak érintéssel, lépésenként a tárolt adattal összevetve
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) for (const [supply, mode] of [['1F', 'N+PE'], ['3F', 'PEN']])
    await t('teljes folyamat pontról pontra, ' + label + ', ' + supply + ', ' + mode + ': üres tervtől a dokumentációig, villás sínnel, az Ellenőrzés hibátlan', device, null, async (h, page) => {
      const f = await finger(page), three = supply === '3F', Ls = three ? ['L1', 'L2', 'L3'] : ['L1'], pt = l => three ? l : 'L', poles = three ? ['L1', 'L2', 'L3', 'N', 'PE'] : ['L1', 'N', 'PE'];
      const tab = async name => { await h.press(page.locator('.tabbar').getByRole('link', { name })); await h.settle(); };
      const type = async (sel, v) => { await sel.fill(v); await sel.blur(); await h.settle(); }, field = k => page.locator('#sheet [data-key="dev:' + k + '"]');
      const pick = p => { const { updated, ...rest } = p; return rest; }, devs = async () => (await h.rows()).flat(), plan = () => page.evaluate(() => JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])));
      page.on('dialog', d => d.accept());

      // 1. üres terv, a betáp fázisszáma és módja
      await h.press(page.getByRole('button', { name: 'Üres szekrény' })); await h.settle(); await type(page.locator('[data-key="meta.customer"]'), 'Próba Péter');
      await h.press(page.getByRole('button', { name: supply, exact: true })); await h.settle(); await h.press(page.locator('[data-key="meta.earthing"][data-val="' + mode + '"]')); await h.settle();
      await page.selectOption('[data-key="cab.rows"]', '4'); await h.settle(); let p = await plan();
      assert.deepStrictEqual([p.meta.customer, p.meta.supply, p.meta.earthing, p.cabinet.rows, p.cabinet.modules, p.wires, p.bars || []], ['Próba Péter', supply, mode, 4, 12, [], []]);
      await tab('Szekrény'); await page.waitForSelector('.dev'); assert.deepStrictEqual((await h.rows()).map(r => r.map(d => [d.type, d.params.pole, d.pos])), three ? [poles.map((x, i) => ['fokapocs', x, 2 * i]), [['spd', undefined, 0]], [], []] : [poles.map((x, i) => ['fokapocs', x, 2 * i]).concat([['spd', undefined, 6]]), [], [], []]); // a levezető alapból benne van
      const spd = (await devs()).find(d => d.type === 'spd').id, K = Object.fromEntries((await devs()).filter(d => d.type === 'fokapocs').map(d => [d.params.pole, d.id]));

      // 2. készülékek hozzáadása, és mind a saját helyére: soronként ujjal húzva, a soron belül a gombokkal is; közben üres helyek maradnak
      const add = async (kind, set = {}) => { const old = (await h.ids()).flat(); await h.press(page.locator('.chip[data-act="addmenu"]')); await h.press(page.locator('.type[data-type="' + kind + '"]')); await h.settle(); const d = (await devs()).find(x => !old.includes(x.id)); assert.strictEqual(d.type, kind); assert.strictEqual(d.feed, null); if (Object.keys(set).length) { if (!(await h.open())) await h.tap(d.id); for (const k in set) { const x = field(k); if (await x.evaluate(e => e.tagName) === 'SELECT') { await x.selectOption(set[k]); await h.settle(); } else await type(x, set[k]); } } if (await h.open()) await h.close(); return d.id; };
      const where = async id => { const s = await spots(h), r = s.findIndex(x => id in x); return [r, s[r][id]]; };
      const place = async (id, row, col) => {
        for (let [r] = await where(id); r !== row; [r] = await where(id)) {
          const to = r + Math.sign(row - r); await page.evaluate(([a, id]) => { const el = document.querySelector('.rail[data-row="' + a + '"]'); window.scrollBy(0, el.getBoundingClientRect().top - 130); const w = document.querySelector('.cab-wrap'), d = document.querySelector('.dev[data-id="' + id + '"]').getBoundingClientRect(); w.scrollLeft += d.left - 120; }, [Math.min(r, to), id]); await f.wait(80);
          const from = await f.at(id), y = await page.$eval('.rail[data-row="' + to + '"]', e => { const b = e.getBoundingClientRect(); return (b.top + b.bottom) / 2; }); await f.hold(from); await f.to([Math.min(Math.max(from[0], 70), page.viewportSize().width - 70), y]); await f.up(); await f.clean(); await h.settle(); assert.strictEqual((await where(id))[0], to, 'nem került a szomszéd sorba');
        }
        await h.tap(id); for (let [, c] = await where(id), n = 0; c !== col; [, c] = await where(id)) { assert(n++ < 24); await h.press(h.btn(c < col ? 'Mozgatás jobbra' : 'Mozgatás balra')); await h.settle(); } await h.close(); assert.deepStrictEqual(await where(id), [row, col]);
      };
      const fi1 = await add('fi', { 'params.poles': three ? '4P' : '2P' }); await place(fi1, 2, 1); await place(spd, 1, 2); const w = three ? 4 : 2;
      const c = []; for (const [i, name] of ['Nappali', 'Konyha', 'Fürdő'].entries()) { c.push(await add('mcb', { 'circuit.name': name, 'circuit.length': '12', ...(three ? { 'circuit.phase': Ls[i] } : {}) })); await place(c[i], 2, 1 + w + i); }
      const fi2 = await add('fi', { 'params.poles': '2P' }); await place(fi2, 3, 3); const lamp = await add('mcb', { 'circuit.ctype': 'vilagitas', 'circuit.name': 'Lámpák', 'circuit.length': '15', ...(three ? { 'circuit.phase': 'L2' } : {}) }); await place(lamp, 3, 9);
      const layout = [Object.fromEntries(poles.map((x, i) => [K[x], 2 * i])), { [spd]: 2 }, { [fi1]: 1, [c[0]]: 1 + w, [c[1]]: 2 + w, [c[2]]: 3 + w }, { [fi2]: 3, [lamp]: 9 }];
      assert.deepStrictEqual(await spots(h), layout); await checkSpots(h, page); assert.deepStrictEqual(await wiresOf(page), []);
      const byId = Object.fromEntries((await devs()).map(d => [d.id, d])); assert.deepStrictEqual([spd, fi1, fi2, ...c, lamp].map(id => byId[id].params.poles), [three ? '3P+N' : '1P+N', three ? '4P' : '2P', '2P', '1P', '1P', '1P', '1P']);
      await tab('Ellenőrzés'); assert.deepStrictEqual((await issueList(page)).filter(x => x[0] === 'error').map(x => x[1]), ['Még nincs bekötve semmi']); await tab('Szekrény');

      // 3. bekötés két pont megnyomásával: kapcsok, levezető, FI-k; minden kötés után pontosan a megnyomott pontok között van vezeték
      const want = [];
      const run = async (from, ...to) => { for (const x of to) { await pair(h, page, from, x); want.push(key(from, x)); assert.deepStrictEqual(await wiresOf(page), want.slice().sort(), from + ' → ' + x); } };
      for (const l of Ls) { await run('main.' + l, K[l] + '.' + l); await run(K[l] + '.' + l, spd + '.t' + pt(l)); await run(spd + '.t' + pt(l), fi1 + '.t' + pt(l), ...(l === (three ? 'L2' : 'L1') ? [fi2 + '.tL'] : [])); }
      if (mode === 'PEN') { await run('main.PEN', K.PE + '.PE'); await run(K.PE + '.PE', K.N + '.N', spd + '.tPE'); } else { await run('main.N', K.N + '.N'); await run('main.PE', K.PE + '.PE'); await run(K.PE + '.PE', spd + '.tPE'); }
      await run(K.N + '.N', spd + '.bN', fi1 + '.tN', fi2 + '.tN'); await run(fi2 + '.bL', lamp + '.bL');
      // a 2. FI köre vezetékkel, az elsőé villás sínnel: 1F-ben a sín az FI-t is összefogja, 3F-ben a sín alá fázisonként egy vezeték megy
      if (three) for (const [i, l] of Ls.entries()) await run(fi1 + '.b' + l, c[i] + '.bL');
      let now = await feeds(h); assert.deepStrictEqual([now[spd], now[fi1], now[fi2], now[lamp]], [K.L1, spd, spd, fi2]);
      if (await page.locator('[data-act="desel"]').count()) await h.press(page.locator('[data-act="desel"]')); await h.tap(three ? c[0] : fi1); await h.close(); await addBar(h, page, three ? '3P' : '1P');
      if (three) { for (const [k, v] of [['row', { label: '3. sor' }], ['pos', { label: 2 + w + '.' }], ['len', '3']]) { await barField(page, k).selectOption(v); await h.settle(); } } await h.close();
      const [bar] = await barsOf(page); assert.deepStrictEqual([(await barsOf(page)).length, bar.kind, bar.row, bar.side, bar.pos, bar.len, bar.off], three ? [1, '3P', 2, 'bottom', 5, 3, []] : [1, '1P', 2, 'bottom', 1, 5, [1]]);
      const fed = { ...now, [c[0]]: fi1, [c[1]]: fi1, [c[2]]: fi1 }; assert.deepStrictEqual(await feeds(h), fed); assert.deepStrictEqual((await devs()).filter(d => d.circuit).map(d => d.circuit.phase), three ? ['L1', 'L2', 'L3', 'L2'] : ['L1', 'L1', 'L1', 'L1']); assert.deepStrictEqual(await wiresOf(page), want.sort()); await checkBars(h, page); await checkSpots(h, page);

      // 4. ellenőrzés: sem hiba, sem bekötési jelzés
      await tab('Ellenőrzés'); assert.deepStrictEqual((await issueList(page)).filter(x => x[0] !== 'tip'), []); assert.strictEqual(await page.locator('.counts .err b').innerText(), '0');
      await tab('Körök'); assert.deepStrictEqual(await page.locator('.ctable tr.row').evaluateAll(l => l.map(r => r.closest('tbody').querySelector('.gn').textContent)), ['FI 1', 'FI 1', 'FI 1', 'FI 2']);

      // 5. mentés fájlba, törlés, visszanyitás, újratöltés
      const saved = await plan(), [dl] = await Promise.all([page.waitForEvent('download'), h.press(page.getByRole('button', { name: 'Mentés fájlba' }))]), buffer = require('fs').readFileSync(await dl.path()); assert.deepStrictEqual(JSON.parse(buffer).project, saved);
      await h.press(page.getByRole('link', { name: 'Vissza a tervekhez' })); await h.press(page.locator('[data-act="pmenu"]')); await h.press(page.locator('[data-act="pdel"]')); await h.settle(); assert.strictEqual(await page.locator('.pitem').count(), 0);
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), h.press(page.getByRole('button', { name: 'Terv megnyitása fájlból' }))]); await chooser.setFiles({ name: dl.suggestedFilename(), mimeType: 'application/json', buffer }); await page.waitForSelector('.dev');
      for (const again of [false, true]) { if (again) { await page.reload(); await page.waitForSelector('.dev'); } assert.deepStrictEqual(pick(await plan()), pick(saved)); assert.deepStrictEqual(await spots(h), layout); assert.deepStrictEqual(await feeds(h), fed); await checkBars(h, page); }

      // 6. dokumentáció: betáp módja, rajz, kötési lista, anyagjegyzék fölösleges fésűs sín nélkül, nyomtatás
      await tab('Anyag'); await h.press(page.getByRole('link', { name: 'Dokumentáció (PDF)' })); await page.waitForSelector('.doc'); const list = await checkList(h, page); assert.deepStrictEqual(list.open, []); assert.strictEqual(list.bars.length, three ? 3 : 1); assert.strictEqual(list.rows.reduce((n, r) => n + r.to.length, 0), want.length);
      const text = await page.locator('.doc').innerText(); assert(text.includes(mode === 'PEN' ? '32 A, PEN' : 'A, N + PE'), text.slice(0, 400)); assert(/Az ellenőrzés nem talált hibát|Javaslat/.test(text) && !/Figyelmeztetés|Nincs bekötve/.test(text));
      const mat = await page.locator('.doc .mat').innerText(); assert(!/Fésűs/.test(mat), mat); assert(new RegExp('Villás elosztósín ' + (three ? '3P' : '1P') + '[\\s\\S]*' + (three ? 3 : 5) + ' modul').test(mat), mat);
      await page.setViewportSize(A4); await page.emulateMedia({ media: 'print' }); const s = await sheets(page); assert.strictEqual(s.length, 1); assert(s[0].h <= A4.height && s[0].placed); assert.strictEqual((await page.pdf({ format: 'A4', preferCSSPageSize: true })).subarray(0, 5).toString(), '%PDF-');
    });

  // ---- Nulla- és PE-gyűjtősín (21) ----
  const busOf = page => page.evaluate(() => JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])).busbars || []);
  const addBus = async (h, page, name) => { await h.press(page.getByRole('button', { name: 'Továbbiak…' })); await h.press(page.locator('#sheet').getByRole('button', { name: new RegExp('^' + name + ' ') })); await h.settle(); assert.strictEqual(await page.locator('.bb.sel').count(), 1); return (await busOf(page)).at(-1).id; };
  const see = (page, sel) => page.evaluate(sel => { const el = document.querySelector(sel), w = el.closest('.cab-wrap'), b = () => el.getBoundingClientRect(), W = w.getBoundingClientRect(); scrollBy(0, b().top - innerHeight * .45); w.scrollLeft += b().left - W.left - W.width / 2; return [(b().left + b().right) / 2, (b().top + b().bottom) / 2]; }, sel);
  const holeSel = (id, k) => '.cab [data-dev="' + id + '"][data-pt="f' + k + '"]';
  const tapHole = async (h, page, id, k) => { await poke(page, await see(page, holeSel(id, k))); await after(h, page); };
  // A sínek helye és a vezetékeik vége a tárolt adathoz képest: semmi nem fedi egymást, a furatok elférnek, a vezeték a saját furatához ér
  async function checkBus(page, root = '.cab', min = 22) {
    const r = await page.evaluate(root => {
      const box = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; }, cab = [...document.querySelectorAll(root)].find(c => c.offsetHeight), p = JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])), all = q => [...cab.querySelectorAll(q)];
      return { p: { busbars: p.busbars || [], wires: p.wires, M: p.cabinet.modules }, cab: box(cab.querySelector('.cab-in')), rows: all('.cab-row').map(box), rail: box(cab.querySelector('.rail')),
        bus: all('.bb').map(b => ({ id: b.dataset.busbar, body: box(b.querySelector('.bb-b')), head: box(b.querySelector('.bb-h')), name: b.querySelector('.bb-h span').textContent, round: parseFloat(getComputedStyle(b.querySelector('.bb-b')).borderRadius), color: getComputedStyle(b).getPropertyValue('--bb').trim(), holes: [...b.querySelectorAll('.hole')].map(x => ({ id: x.dataset.pt, on: x.classList.contains('on'), radius: getComputedStyle(x).borderRadius, ...box(x) })) })),
        wires: all('.wire').map(w => ({ from: w.dataset.from + '.' + w.dataset.fromPt, to: w.dataset.to + '.' + w.dataset.toPt, lines: [...w.querySelectorAll('line')].map(box) })) };
    }, root), hits = (a, b, s = .5) => a.l < b.r - s && b.l < a.r - s && a.t < b.b - s && b.t < a.b - s, one = (r.rail.r - r.rail.l) / r.p.M, zoom = one < 40 ? .5 : 1;
    assert.strictEqual(r.bus.length, r.p.busbars.length);
    r.bus.forEach((b, i) => {
      const d = r.p.busbars.find(x => x.id === b.id), used = r.p.wires.flatMap(w => [w.a, w.b]).filter(e => e.dev === b.id).map(e => e.pt);
      assert.strictEqual(b.color, d.kind === 'N' ? '#1C9CE0' : '#10AE57'); assert(b.round >= 6 && b.name.startsWith(d.kind === 'N' ? 'Nullasín ' : 'PE-sín '));
      assert(b.body.l >= r.cab.l && b.body.r <= r.cab.r + .5 && b.head.t >= r.cab.t && b.body.b <= r.cab.b, 'a sín kilóg a szekrényből'); assert(Math.abs(b.body.l - r.rail.l - d.pos * one) < 4 && Math.abs(b.body.r - r.rail.l - (d.pos + d.len) * one) < 4, 'a sín nem a modulhelyén van');
      r.bus.forEach((c, j) => { if (j > i) [b.body, b.head].forEach(x => [c.body, c.head].forEach(y => assert(!hits(x, y), 'két sín fedi egymást'))); }); r.rows.forEach(x => assert(!hits(b.body, x) && !hits(b.head, x), 'a sín sort takar'));
      assert.strictEqual(r.rows.filter(x => x.b <= b.head.t + .5).length, d.lane, 'nem a saját sávjában van');
      assert.strictEqual(b.holes.length, d.holes); b.holes.forEach((x, k) => { assert(x.radius === '50%' && Math.abs((x.r - x.l) - (x.b - x.t)) < .6, 'a furat nem kerek'); assert(x.l > b.body.l && x.r < b.body.r && x.t > b.body.t && x.b < b.body.b, 'a furat kilóg'); if (k) assert(b.holes[k - 1].r < x.l && x.l - b.holes[k - 1].l >= min, 'a furatok túl sűrűn vannak'); });
      assert.deepStrictEqual(b.holes.filter(x => x.on).map(x => x.id).sort(), used.sort());
      r.wires.forEach(w => { [w.from, w.to].forEach((e, side) => { const [id, pt] = e.split('.'); if (id !== b.id) return; const hole = b.holes.find(x => x.id === pt), mid = (hole.l + hole.r) / 2; assert(w.lines.some(l => Math.abs((l.l + l.r) / 2 - mid) < 1.5 && l.b > hole.t - 4 && l.t < hole.b + 4 && l.b - l.t > 2), 'a vezeték nem ér a furatához: ' + e); }); w.lines.forEach(l => assert(!hits(l, b.head), 'vezeték fut át a sín nevén')); });
    });
    return r;
  }

  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) {
    await t('gyűjtősín, ' + label + ': felvétel, kapocs → nullasín, FI alsó N → nullasín, kapocs → PE-sín érintéssel; foglalt furat helyett a legközelebbi szabad', device, 'lakas1f', async (h, page) => {
      await h.press(page.getByRole('button', { name: 'Továbbiak…' })); assert.deepStrictEqual(await page.locator('#sheet [data-act="addbusbar"] b').allInnerTexts(), ['Nullasín', 'PE-sín']); await page.locator('#sheet [data-act="close"]').first().click();
      const rows = await h.rows(), all = rows.flat(), kap = x => all.find(d => d.type === 'fokapocs' && d.params.pole === x).id, [f1, f2] = all.filter(d => d.type === 'fi').map(d => d.id), mcb = all.find(d => d.type === 'mcb').id;
      const n1 = await addBus(h, page, 'Nullasín'); assert.match(await said(page), /Nullasín 1 felvéve, a 3\. sor alatt/); await h.close(); const n2 = await addBus(h, page, 'Nullasín'); await h.close(); const pe = await addBus(h, page, 'PE-sín'); await h.close();
      assert.deepStrictEqual((await busOf(page)).map(b => [b.kind, b.no, b.lane, b.holes]), [['N', 1, 3, 16], ['N', 2, 3, 16], ['PE', 1, 3, 16]]); assert.deepStrictEqual(await h.rows(), rows); await checkBus(page);
      await tapPt(h, page, kap('N'), 'N'); assert.strictEqual(await cls(page, n1, 'f3'), 'can'); assert.strictEqual(await cls(page, pe, 'f3'), 'off'); await tapHole(h, page, n1, 3); await nothing(page);
      await tapPt(h, page, f1, 'bN'); await tapHole(h, page, n2, 3); await tapPt(h, page, kap('PE'), 'PE'); await tapHole(h, page, pe, 16);
      let want = [key(kap('N') + '.N', n1 + '.f3'), key(f1 + '.bN', n2 + '.f3'), key(kap('PE') + '.PE', pe + '.f16')]; assert.deepStrictEqual(await wiresOf(page), want.slice().sort()); await checkBus(page);
      // foglalt furatra nyomva a legközelebbi szabad; a sínről is indulhat a kötés
      await tapPt(h, page, f1, 'tN'); await tapHole(h, page, n1, 3); want.push(key(f1 + '.tN', n1 + '.f2')); await tapHole(h, page, pe, 16); assert.strictEqual(await cls(page, pe, 'f15'), 'src'); await tapHole(h, page, pe, 15); await nothing(page);
      await tapHole(h, page, n1, 3); assert.strictEqual(await cls(page, n1, 'f4'), 'src'); await tapHole(h, page, n1, 9); assert.strictEqual(await cls(page, n1, 'f9'), 'src'); await tapPt(h, page, f2, 'tN'); want.push(key(f2 + '.tN', n1 + '.f9')); assert.deepStrictEqual(await wiresOf(page), want.slice().sort());
      // hibás kötés: üzenet, a terv marad
      await tapPt(h, page, mcb, 'bL'); await tapHole(h, page, n1, 5); assert.match(await said(page), /Az L és az N nem köthető össze/); await h.press(inBar(page, 'Mégse')); await tapHole(h, page, n1, 5); await tapHole(h, page, pe, 5); assert.match(await said(page), /különböző vezetők/); await h.press(inBar(page, 'Mégse'));
      // ugyanarra a sínre másodszor: a meglévő vezeték jelölődik ki
      await tapPt(h, page, kap('N'), 'N'); await tapHole(h, page, n1, 14); assert.match(await bar(page).innerText(), /Már össze vannak kötve/); await h.press(inBar(page, 'Mégse')); assert.deepStrictEqual(await wiresOf(page), want.slice().sort());
      // sorban többet a sínről: minden kötés új furatba kerül
      const trafo = all.find(d => d.type === 'csengotrafo').id; await tapHole(h, page, n2, 10); await tapPt(h, page, trafo, 'tN'); await h.press(inBar(page, 'Innen többet is')); assert.strictEqual(await cls(page, n2, 'f9'), 'src'); await tapPt(h, page, f2, 'bN'); await h.press(inBar(page, 'Kész')); want.push(key(n2 + '.f10', trafo + '.tN'), key(n2 + '.f9', f2 + '.bN')); assert.deepStrictEqual(await wiresOf(page), want.slice().sort());
      await checkBus(page); await page.reload(); await page.waitForSelector('.bb'); assert.deepStrictEqual(await wiresOf(page), want.slice().sort());
      // tele sín: érthető üzenet
      await poke(page, await see(page, '[data-busbar="' + n1 + '"] .bb-h')); await h.settle(); assert(await h.open()); await page.selectOption('[data-key="bb:holes"]', '3'); await h.settle(); assert.deepStrictEqual((await busOf(page)).map(b => b.holes), [3, 16, 16]); await page.selectOption('[data-key="bb:holes"]', '2'); await h.settle(); assert.match(await said(page), /3 vezeték van, ezért legalább 3 furat kell/); await h.close();
      assert.strictEqual((await wiresOf(page)).length, want.length); await poke(page, await see(page, holeSel(n1, 2))); await h.settle(); assert.match(await said(page), /Nullasín 1: mind a\(z\) 3 furata foglalt/); await nothing(page); await checkBus(page);
    }, true);

    await t('gyűjtősín, ' + label + ': ujjal áthúzható bármelyik sor fölé vagy alá, bármelyik modulhelyre; egymást nem fedik; gombokkal is; visszavonható', device, 'lakas1f', async (h, page) => {
      const f = await finger(page), a = await addBus(h, page, 'Nullasín'); await h.close(); const b = await addBus(h, page, 'PE-sín'); await h.close(); const rows = await h.rows(), at = async id => { const x = (await busOf(page)).find(y => y.id === id); return [x.lane, x.pos]; };
      const drag = async (id, k, lane, mods) => { // a k. furatnál megfogva a sáv fölé, mods modullal jobbra
        const p = await see(page, holeSel(id, k)), start = JSON.stringify(await busOf(page)); await f.down(p); await f.wait(HOLD); assert.strictEqual(await page.locator('.ghost .bb').count(), 1); assert.strictEqual(await page.locator('.bb.dragging').count(), 1);
        const one = await page.$eval('.cab .rail', r => (r.getBoundingClientRect().width - 5) / 12); const goal = () => page.evaluate(l => { const r = [...document.querySelectorAll('.cab .cab-row')].map(x => x.getBoundingClientRect()); return r[l] ? r[l].top + 6 : r[r.length - 1].bottom - 6; }, lane); let q;
        for (let i = 0; i < 40; i++) { q = await goal(); const top = 200, low = device.viewport.height - 170; if (q > top && q < low) break; await f.to([p[0], q <= top ? 70 : device.viewport.height - 80], 2); await f.wait(60); }
        await f.to([p[0] + mods * one, q]); await f.wait(60); q = await goal(); /* a szélről kilépve még gördülhetett */ await f.to([p[0] + mods * one, q]); assert.strictEqual(await page.locator('.drop-mark.bus').count(), 1); assert.strictEqual(JSON.stringify(await busOf(page)), start); const tip = await f.tip(); await f.up(); await h.settle(); await f.clean(); return tip;
      };
      assert.match(await drag(a, 6, 1, 2), /1\. és a 2\. sor között, 3\. modultól/); assert.deepStrictEqual(await at(a), [1, 2]); assert.deepStrictEqual(await at(b), [3, 0]); await checkBus(page); assert(!(await h.open()));
      await drag(b, 6, 1, 1); assert.deepStrictEqual(await at(b), [1, 1]); await checkBus(page); await drag(b, 6, 0, -1); assert.deepStrictEqual(await at(b), [0, 0]); await checkBus(page); assert.deepStrictEqual(await h.rows(), rows);
      for (const x of [[1, 1], [3, 0]]) { await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await at(b), x); }
      // rövid érintés a testén nem mozdít és nem nyit ablakot; a nevére nyomva gombokkal is mozdul
      await poke(page, await see(page, '[data-busbar="' + a + '"] .bb-h')); await h.settle(); assert(await h.open()); const go = async n => { const g = h.btn(n), x = await g.boundingBox(); assert(x.width >= 44 && x.height >= 44, n + JSON.stringify(x)); await h.press(g); await h.settle(); };
      await go('Mozgatás balra'); assert.deepStrictEqual(await at(a), [1, 1]); await go('Mozgatás fel'); assert.deepStrictEqual(await at(a), [0, 1]); await go('Mozgatás fel'); assert.match(await said(page), /nincs tovább hely/); await go('Mozgatás le'); await go('Mozgatás le'); await go('Mozgatás jobbra'); assert.deepStrictEqual(await at(a), [2, 2]);
      await page.selectOption('[data-key="bb:lane"]', { label: 'a 3. sor alatt' }); await h.settle(); await page.selectOption('[data-key="bb:len"]', '12'); await h.settle(); await page.locator('[data-key="bb:label"]').fill('FI 1 <nulla>'); await page.locator('[data-key="bb:label"]').blur(); await h.settle(); assert.deepStrictEqual((await busOf(page)).find(x => x.id === a), { id: a, kind: 'N', no: 1, lane: 3, pos: 0, len: 12, holes: 16, label: 'FI 1 <nulla>' });
      const v = await page.evaluate(() => { const b = document.querySelector('.bb.sel .bb-b').getBoundingClientRect(); return b.top > document.querySelector('.topbar').getBoundingClientRect().bottom && b.bottom < document.getElementById('sheet').getBoundingClientRect().top; }); assert(v, 'a szerkesztett sín nem látszik'); await h.close(); const r = await checkBus(page); assert(r.bus.some(x => x.name === 'Nullasín 1 · FI 1 <nulla>'));
      // törlés és visszavonás
      await poke(page, await see(page, '[data-busbar="' + b + '"] .bb-h')); await h.settle(); await go('Törlés'); assert(!(await h.open())); assert.deepStrictEqual((await busOf(page)).map(x => x.id), [a]); await page.click('[data-act="undo"]'); await h.settle(); assert.strictEqual((await busOf(page)).length, 2);
    }, true);
  }

  await t('gyűjtősín, iPad: sorok számának csökkenése, Ellenőrzés, kötési lista, anyagjegyzék, nyomtatás', IPAD, 'lakas1f', async (h, page) => {
    const n1 = await addBus(h, page, 'Nullasín'); await h.close(); const pe = await addBus(h, page, 'PE-sín'); await h.close(); const all = (await h.rows()).flat(), kap = x => all.find(d => d.type === 'fokapocs' && d.params.pole === x).id;
    await tapPt(h, page, 'main', 'N'); await tapPt(h, page, kap('N'), 'N'); await tapPt(h, page, kap('N'), 'N'); await tapHole(h, page, n1, 1); const wires = await wiresOf(page);
    await goTab(h, page, 'ellenorzes'); const iss = await issueList(page); assert.deepStrictEqual(iss.filter(i => /sín/.test(i[1])), [['tip', 'PE-sín 1: nincs rajta vezeték', [pe + '|f1']]]);
    await h.press(page.locator('[data-act="show"][data-id="' + pe + '"]')); await page.waitForSelector('.cab .hole.aim'); assert(await page.$eval('.cab .hole.aim', e => { const b = e.getBoundingClientRect(); return b.top > 60 && b.bottom < innerHeight - 60; }));
    await goTab(h, page, 'adatok'); await page.selectOption('[data-key="cab.rows"]', '1'); await h.settle(); assert.deepStrictEqual((await busOf(page)).map(b => b.lane), [1, 1]); assert.deepStrictEqual(await wiresOf(page), wires); await page.selectOption('[data-key="cab.modules"]', '8'); await h.settle(); assert.deepStrictEqual((await busOf(page)).map(b => [b.pos, b.len, b.holes]), [[0, 8, 16], [0, 8, 16]]); await goTab(h, page, 'szekreny'); assert.strictEqual(await page.locator('.bb').count(), 2);
    for (let i = 0; i < 2; i++) { await page.click('[data-act="undo"]'); await h.settle(); } await checkBus(page);
    await goTab(h, page, 'anyag'); const bom = await page.locator('.bom').innerText(); assert(/N-sín, 16 furat/.test(bom) && /PE-sín, 16 furat/.test(bom) && !/sorkapocs\)/.test(bom), bom);
    await goTab(h, page, 'nyomtat'); await page.waitForSelector('.doc'); const list = await page.locator('.wlist').innerText(); assert(/NULLA- ÉS PE-SÍNEK|Nulla- és PE-sínek/.test(list) && /Főelosztó kapocs N\s+Nullasín 1, 1\. furat/.test(list), list);
    await page.setViewportSize(A4); await page.emulateMedia({ media: 'print' }); const s = await sheets(page); assert.strictEqual(s.length, 1); assert(s[0].h <= A4.height && s[0].placed); await checkBus(page, '.doc .cab', 8);
  }, true);

  await t('gyűjtősín, gép: egérrel is áthúzható', DESKTOP, 'haz3f', async (h, page) => {
    const id = await addBus(h, page, 'PE-sín'); await h.close(); const rows = await h.rows(), [x, y] = await see(page, holeSel(id, 8)), one = await page.$eval('.cab .rail', r => (r.getBoundingClientRect().width - 5) / 24), goal = await page.$$eval('.cab .cab-row', r => r[3].getBoundingClientRect().top + 70);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 20, y - 20, { steps: 4 }); await page.mouse.move(x + 5 * one, goal, { steps: 8 }); assert.strictEqual(await page.locator('.drop-mark.bus').count(), 1); await page.mouse.up(); await h.settle();
    assert.deepStrictEqual((await busOf(page)).map(b => [b.lane, b.pos]), [[3, 5]]); assert.deepStrictEqual(await h.rows(), rows); await checkBus(page, '.cab', 16); assert.strictEqual(await page.locator('.dragging, .drop-mark, body.grabbing').count(), 0);
  });

  // ---------- A körök kábelének N és PE ere ----------
  // A lakas1f sablon PE-sínnel a 2. sor fölött, két nullasínnel, a 2. sor fölött villás sínnel is; 3D nélkül, hogy gyors legyen
  const corePlan = page => page.evaluate(() => {
    const k = 'et.p.' + location.hash.split('/')[2], q = JSON.parse(localStorage.getItem(k)), pe = ET.addBusbar(q, 'PE').bar, n = ET.addBusbar(q, 'N').bar; ET.moveBusbar(q, pe.id, 1, 0); ET.moveBusbar(q, n.id, 1, 0);
    const own = q.rows[1].filter(d => d.circuit); ET.addBar(q, { kind: '1P', row: 1, side: 'top', pos: own[0].pos, len: 2 }); localStorage.setItem(k, JSON.stringify(q)); localStorage.setItem('et.fi3d', 'false'); return { pe: pe.id, n: n.id, own: own.map(d => d.id), other: q.rows[2].filter(d => d.circuit).map(d => d.id) };
  }).then(async x => { await page.reload(); await page.waitForSelector('.dev'); return x; });
  // Az erek nem lógnak egymásra, készülékre, villás sínre, feliratra; a vezetékük a saját erüknél és furatuknál végződik
  const checkCores = async (page, wired, root = '.cab', z = 1) => {
    const r = await page.evaluate(([root, z]) => {
      const cab = [...document.querySelectorAll(root)].find(c => c.offsetHeight), B = e => e.getBoundingClientRect(), pts = [...cab.querySelectorAll('.cores .pt')], bad = [], other = [...cab.querySelectorAll('.dev, .strip-top, .comb-b, .comb-t rect, .bb, .cab-rowhead')], cross = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > .5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .5;
      pts.forEach((p, i) => { pts.slice(i + 1).concat(other).forEach(o => { if (cross(B(p), B(o))) bad.push(p.dataset.dev + p.dataset.pt + ' × ' + (o.className.baseVal || o.className)); }); if (p.scrollWidth > p.clientWidth + 1) bad.push('szöveg'); });
      const w = [...cab.querySelectorAll('.wire')].filter(g => /^k(N|PE)$/.test(g.dataset.toPt)); w.forEach(g => {
        const l = [...g.querySelectorAll('line')].map(B), a = l[0], c = l[l.length - 1], hole = B(cab.querySelector('[data-dev="' + g.dataset.from + '"][data-pt="' + g.dataset.fromPt + '"]')), pt = B(cab.querySelector('.cores [data-dev="' + g.dataset.to + '"][data-pt="' + g.dataset.toPt + '"]')), mid = b => (b.left + b.right) / 2;
        if (Math.abs(mid(a) - mid(hole)) > 1.5 * z || Math.abs(mid(c) - mid(pt)) > 1.5 * z || c.bottom < pt.top - 1 || c.bottom > pt.top + 6) bad.push('vezeték ' + g.dataset.to + g.dataset.toPt + JSON.stringify([mid(a), mid(hole), mid(c), mid(pt), c.bottom, pt.top]));
      });
      return { bad, n: pts.length, wires: w.length, packs: cab.querySelectorAll('.pack').length };
    }, [root, z]); assert.deepStrictEqual(r.bad, []); assert.strictEqual(r.wires, wired); return r;
  };
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('körök N és PE, ' + label + ': kapcsolóval jelenik meg; érintéssel és húzással sínre köthető; kikapcsolva a rajz a régi, a furat foglalt marad; törlés, visszavonás, ellenőrzés, nyomtatás', device, 'lakas1f', async (h, page) => {
    const { pe, n, own, other } = await corePlan(page), sw = page.locator('[data-act="cores"]'), cores = page.locator('.cores .pt'), shot = () => page.$eval('.cab', c => c.outerHTML), start = await shot(), plan = JSON.stringify(await stored(page));
    const center = (d, pt, dx = 0) => see(page, '.cores [data-dev="' + d + '"][data-pt="' + pt + '"]').then(([x, y]) => [x + dx, y]);
    assert.strictEqual(await sw.getAttribute('aria-checked'), 'false'); assert.strictEqual(await cores.count(), 0); const b = await sw.boundingBox(); assert(b.height >= 44 && b.x >= 0 && b.x + b.width <= device.viewport.width, JSON.stringify(b));
    await h.press(sw); assert.strictEqual(await cores.count(), 2 * (own.length + other.length)); assert.strictEqual(JSON.stringify(await stored(page)), plan); await checkCores(page, 0); await page.reload(); await page.waitForSelector('.cores'); await checkBus(page);
    // ér → sín; innen a sín a kiindulás tovább, és a készülék fölött bárhol nyomva az azonos vezetőjű ér kötődik
    await poke(page, await center(own[0], 'kN')); await after(h, page); assert.strictEqual(await cls(page, own[0], 'kN'), 'src'); assert.strictEqual(await cls(page, pe, 'f1'), 'off'); await tapHole(h, page, n, 2); assert.deepStrictEqual((await wiresOf(page)).filter(w => /\.k/.test(w)), [key(n + '.f2', own[0] + '.kN')]);
    await h.press(inBar(page, 'Innen többet is')); await after(h, page); await poke(page, await center(own[1], 'kPE')); await after(h, page); await h.press(inBar(page, 'Kész')); const two = [key(n + '.f2', own[0] + '.kN'), key(n + '.f1', own[1] + '.kN')].sort(); assert.deepStrictEqual((await wiresOf(page)).filter(w => /\.k/.test(w)), two);
    // PE-sínről végighúzva a körökön
    await tapHole(h, page, pe, 1); const f = await finger(page); await showRow(page, own[0]); await page.evaluate(() => { scrollBy(0, -60); document.querySelector('.cab-wrap').scrollLeft = 60; }); await f.wait(120); await f.down(await ptAt(page, pe, 'f1')); const a = await ptAt(page, own[0], 'kPE'); await f.to([a[0] - 8, a[1]]); await f.to(a); await f.go(() => ptAt(page, own[own.length - 1], 'kPE')); await f.up(); await h.settle();
    const all = await wiresOf(page); assert.deepStrictEqual(all.filter(w => /\.kPE/.test(w)), own.map((d, i) => key(pe + '.f' + (i + 1), d + '.kPE')).sort(), await said(page)); await nothing(page); const seen = await checkCores(page, own.length + 2); assert.strictEqual(seen.packs, 2); await checkBus(page);
    // kikapcsolva a rajz a régi, csak a furatok foglaltak; a kötés megvan
    const drawnOff = s => s.replace(/<div class="bb-lane".*?<\/div><\/div><\/div>(?=<div class="cab-row")/g, '').replace(/ data-wire="\d+"/g, ''); await h.press(sw); assert.strictEqual(await page.locator('.cores, .cores-bg, .pack, .wire[data-to-pt^="k"]').count(), 0); assert.strictEqual(drawnOff(await shot()), drawnOff(start)); assert.deepStrictEqual(await wiresOf(page), all); assert.strictEqual(await page.locator('[data-busbar="' + pe + '"] .hole.on').count(), own.length); assert.match(await page.locator('[data-busbar="' + n + '"] small').innerText(), /^2\/16$/); await h.press(sw);
    // áramút, törlés a szerkesztőből, visszavonás; a készülék törlésével az erei is
    await h.tap(own[0]); assert.strictEqual(await page.locator('.wire.hi[data-to-pt^="k"]').count(), 2); assert.strictEqual(await page.locator('.cores .pt.hi').count(), 2); await h.press(h.btn('Törlés')); await h.settle(); assert.strictEqual((await wiresOf(page)).filter(w => /\.k/.test(w)).length, own.length); await page.click('[data-act="undo"]'); await h.settle(); assert.deepStrictEqual(await wiresOf(page), all);
    // a vezeték a rajzon megnyomva törölhető
    const c = await center(own[1], 'kN'); await poke(page, [c[0], c[1] - 24]); await h.settle(); await h.press(inBar(page, 'Törlés')); await h.settle(); assert.deepStrictEqual(await wiresOf(page), all.filter(w => w !== two.find(x => x.includes(own[1])))); await page.click('[data-act="undo"]'); await h.settle();
    // Ellenőrzés: egy javaslat, amely kikapcsolt nézetből is az érhez visz
    await h.press(sw); await goTab(h, page, 'ellenorzes'); const tip = (await issueList(page)).filter(i => /Kábelér/.test(i[1])); assert.strictEqual(tip.length, 1); assert.strictEqual(tip[0][0], 'tip'); assert(tip[0][2].includes(other[0] + '|kN')); if (await page.locator('details.more', { has: page.locator('[data-pt="kN"]') }).count()) await h.press(page.locator('details.more', { has: page.locator('[data-pt="kN"]') }).locator('summary')); await h.press(page.locator('[data-act="show"][data-id="' + other[0] + '"][data-pt="kN"]')); await page.waitForSelector('.cores .pt.aim');
    if (label !== 'iPad') return;
    await goTab(h, page, 'nyomtat'); assert.match(await page.locator('.wlist tbody[data-kind="cores"]').innerText(), /Nullasín 1, 2\. furat\s[\s\S]{0,40}1\. kör[^\n]*, kábel N\n/); await page.setViewportSize(A4); await page.emulateMedia({ media: 'print' });
    const s = await sheets(page); assert(s.every(x => x.h <= A4.height)); await checkCores(page, own.length + 2, '.doc .cab'); await page.evaluate(() => localStorage.setItem('et.cores', 'false')); await page.reload(); await page.waitForSelector('.doc'); assert.strictEqual(await page.locator('.cores, .pack').count(), 0); assert.strictEqual(await page.locator('.wlist tbody[data-kind="cores"]').count(), 1);
  });

  // ---------- 3D FI-relé (próba) ----------
  // A 3D képek a rajzon: a készülék helye, a kép helye és a képpontok (kitöltött arány a szélen, különböző színek száma)
  const pics = (page, kind = 'fi', inset = 2) => page.$$eval('.cab.tap .dev.k-' + kind, (x, inset) => x.map(d => {
    const c = d.querySelector('.v3'), D = d.getBoundingClientRect(); if (!c || !c.offsetWidth) return null;
    const b = c.getBoundingClientRect(), px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set(); let edge = 0;
    for (let i = 0; i < px.length; i += 4) seen.add(px[i] >> 4 << 8 | px[i + 1] >> 4 << 4 | px[i + 2] >> 4);
    for (let y = 0; y < c.height; y++) [inset, c.width - 1 - inset].forEach(q => { if (px[(y * c.width + q) * 4 + 3] > 200) edge++; });
    return { fits: Math.abs(b.left - D.left) < 1 && Math.abs(b.right - D.right) < 1 && Math.abs(b.top - D.top) < 1 && Math.abs(b.bottom - D.bottom) < 1, sharp: c.width >= 1.9 * D.width, edge: edge / c.height / 2, colors: seen.size, flat: (d.querySelector('.face') || d.querySelector('.top, .bar i')).offsetHeight };
  }), inset);
  for (const [label, device, tpl] of [['telefon', PHONE, 'lakas1f'], ['iPad', IPAD, 'haz3f']]) {
    await t('3D FI, ' + label + ': a kép kitölti az FI helyét, egyetlen WebGL-környezettel; a pontok a helyükön maradnak és köthetők; ki- és bekapcsolható, a tervet nem érinti', device, tpl, async (h, page) => {
      const fi = (await h.rows()).flat().find(d => d.type === 'fi').id, plan = await h.rows(), n = await page.locator('.cab .dev.k-fi').count(), sw = page.locator('[data-act="fi3d"]');
      const good = async () => { const p = await pics(page); assert.strictEqual(p.length, n); p.forEach(x => assert(x && x.fits && x.sharp && x.edge > .97 && x.colors > 40 && !x.flat, JSON.stringify(x))); };
      const pts = () => page.$$eval('.dev.k-fi .pt', x => x.map(e => { const b = e.getBoundingClientRect(), d = e.closest('.dev').getBoundingClientRect(); return [e.textContent, Math.round(b.left - d.left), Math.round(b.top - d.top), Math.round(b.width), Math.round(b.height)]; }));
      await good(); const at = await pts(), st = await page.evaluate(() => View3D.stat); assert.strictEqual(st.contexts, 1); assert(st.draws <= n + await page.evaluate(() => new Set([...document.querySelectorAll('.dev.d3:not(.k-fi)')].map(d => d.className.split(' ')[1] + d.offsetWidth + '/' + d.querySelectorAll('.pt').length + (d.matches('.k-fokapocs') ? d.querySelector('.tb').className : ''))).size)); // a többi készülék fajtánként és méretenként egy képet kap, a főelosztó kapocs színenként is
      assert.strictEqual(await page.locator('.dev.k-fi > .fib').count(), n); await checkPoints(h, page);
      await h.press(sw); assert.strictEqual(await sw.getAttribute('aria-checked'), 'false'); assert((await pics(page)).every(x => x === null)); assert(await page.locator('.dev.k-fi .face').first().isVisible()); assert.deepStrictEqual(await pts(), at);
      await page.reload(); await page.waitForSelector('.dev'); assert((await pics(page)).every(x => x === null)); await h.press(sw); await good(); assert.deepStrictEqual(await h.rows(), plan);
      // kötés a 3D képen; a kijelölés és az újrarajzolás új WebGL-rajz nélkül
      const draws = await page.evaluate(() => View3D.stat.draws), Ls = tpl === 'haz3f' ? 'L1' : 'L', mcb = plan.flat().find(d => d.type === 'mcb').id, was = await wiresOf(page);
      await tapPt(h, page, fi, 'bN'); assert.strictEqual(await page.locator('.dev[data-id="' + fi + '"] .pt.src').count(), 1); await h.press(inBar(page, 'Mégse'));
      const own = was.find(w => w.includes(fi + '.b' + Ls)); assert(own, was.join());
      await tapPt(h, page, fi, 'bN'); await tapPt(h, page, plan.flat().filter(d => d.type === 'fi')[1].id, 'bN'); assert.strictEqual((await wiresOf(page)).length, was.length + 1); await good(); assert(mcb);
      assert.strictEqual(await page.evaluate(() => View3D.stat.draws), draws);
      // az átírt adat új képet ad
      await h.tap(fi); assert(await page.locator('.dev.k-fi.sel .v3').isVisible()); await page.selectOption('[data-key="dev:params.In"]', '63'); await h.settle(); assert.strictEqual(await page.evaluate(() => View3D.stat.draws), draws + 1); await h.close(); await good();
    });
  }

  await t('3D FI, telefon: a forgatható nézet az FI adataival nyílik, ujjal forog, a kar kapcsolható; bezárás után nem rajzol', PHONE, 'lakas1f', async (h, page) => {
    const d = (await h.rows()).flat().find(x => x.type === 'fi'), draws = () => page.evaluate(() => View3D.stat.draws), wait = ms => page.waitForTimeout(ms), cv = page.locator('.v3-dlg canvas'), btn = n => page.locator('.v3-dlg').getByRole('button', { name: n, exact: true });
    const look = () => cv.evaluate(c => { const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0; for (let i = 0; i < x.length; i += 4) if (x[i + 3]) { n++; s = (s * 31 + x[i]) >>> 0; } return { s, n }; });
    // terhelt gépen a következő képkocka késhet: a várt állapotig figyel, legfeljebb 4 mp-ig
    const until = async (ok, msg) => { let v; for (let i = 0; i < 80; i++) { v = await look(); if (ok(v)) return v; await wait(50); } assert.fail(msg + ' ' + JSON.stringify(v)); };
    const calm = async () => { let n = await draws(), same = 0; while (same < 4) { await wait(50); const m = await draws(); same = m === n ? same + 1 : 0; n = m; } return n; };
    const plan = await h.rows(); await h.tap(d.id); await h.press(page.locator('[data-act="rotate3d"]')); await until(v => v.n > 5000, 'nincs kép'); await calm();
    assert.strictEqual(await page.locator('.v3-dlg h2').innerText(), 'FI 1\nFI-relé 2P ' + d.params.In + ' A ' + d.params.idn + ' mA ' + d.params.rtype + ' típus');
    const a = await look(); assert(a.n > 5000); let n = await draws(); await wait(200); assert.strictEqual(await draws(), n, 'magától rajzol');
    const box = await cv.boundingBox(), cdp = await page.context().newCDPSession(page), x = box.x + box.width / 2, y = box.y + box.height / 2, touch = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
    await touch('touchStart', [x, y]); await touch('touchMove', [x + 70, y + 20]); await touch('touchEnd'); await until(v => v.s !== a.s, 'nem forog'); await calm(); const b = await look();
    await touch('touchStart', [x - 40, y], [x + 40, y]); await touch('touchMove', [x - 50, y], [x + 50, y]); await touch('touchMove', [x - 80, y], [x + 80, y]); await touch('touchEnd'); await until(v => v.n > b.n * 1.3, 'két ujjal nem nagyít'); await wait(500); // a böngésző a kétujjas mozdulat után 0,1 mp-en belüli koppintásból nem mindig csinál kattintást
    await h.press(btn('Alapnézet')); await until(v => v.s === a.s, 'nem áll vissza az alapnézet');
    await h.press(btn('Lekapcsolás')); await until(v => v.s !== a.s, 'nem mozdul a kar'); await calm(); assert.match(await cv.getAttribute('aria-label'), /kikapcsolva/); n = await draws(); await wait(150); assert.strictEqual(await draws(), n);
    await h.press(btn('Felkapcsolás')); await h.press(btn('Bezárás')); assert.strictEqual(await page.locator('.v3-dlg').count(), 0); assert(await h.open()); n = await draws();
    await page.setViewportSize({ width: 400, height: 844 }); await wait(300); assert(await draws() <= n + 1); assert.deepStrictEqual(await h.rows(), plan); // elforgatáskor csak a rajz képe frissül
    await h.press(page.locator('[data-act="rotate3d"]')); await page.keyboard.press('Escape'); await wait(50); assert.strictEqual(await page.locator('.v3-dlg').count(), 0); assert(await h.open()); assert.strictEqual(await page.evaluate(() => View3D.stat.contexts), 1);
  });

  await t('3D FI, iPad: nyomtatásban a 2D rajz marad', IPAD, 'lakas1f', async (h, page) => {
    assert((await pics(page)).every(Boolean)); await page.emulateMedia({ media: 'print' }); assert((await pics(page)).every(x => x === null)); assert(await page.locator('.cab .dev.k-fi .face').first().isVisible()); await page.emulateMedia({ media: null });
    await goTab(h, page, 'nyomtat'); assert.strictEqual(await page.locator('.v3, .d3').count(), 0); assert(await page.locator('.doc .dev.k-fi .face').first().isVisible());
  });

  await t('3D FI, WebGL nélkül: a 2D rajz látszik, a 3D gombok nem', PHONE, null, async (h, page) => {
    await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k) { return /webgl/.test(k) ? null : g.apply(this, arguments); }; });
    await page.reload(); await page.click('[data-tpl="lakas1f"]'); await page.waitForSelector('.dev'); assert(await page.locator('.dev.k-fi .face').first().isVisible()); assert.strictEqual(await page.locator('.v3, .d3, [data-act="fi3d"]').count(), 0);
    await h.tap((await h.rows()).flat().find(d => d.type === 'fi').id); assert.strictEqual(await page.locator('[data-act="rotate3d"]').count(), 0); await h.close();
  });

  // ---------- 3D kismegszakító ----------
  // Minden pólusszám és szélesség, FI alatt és bekötetlenül is; more: ennyi további 1 modulos kismegszakító, FI-nként kilenc
  const mcbPlan = (page, more = 0) => page.evaluate(more => {
    const k = 'et.p.' + location.hash.split('/')[2], q = JSON.parse(localStorage.getItem(k)), S = ET.mergeSettings(null); q.cabinet.modules = 12; q.rows = [[]]; q.wires = [];
    const mk = (type, o, w) => { const d = ET.newDevice(type, S, q.meta.supply); Object.assign(d.params, o); if (w) d.width = w; d.feed = null; let r = q.rows.length - 1; if (ET.rowUsed(q.rows[r]) + ET.modulesOf(d) > 12) { q.rows.push([]); r++; } d.pos = ET.rowUsed(q.rows[r]); q.rows[r].push(d); return d; };
    let f = mk('fi', { poles: '2P' }); const feed = d => { const x = ET.connect(q, { dev: f.id, pt: 'bL' }, { dev: d.id, pt: ET.pointsOf(q, d).find(p => p.side === 'bottom').id }); if (!x.ok) throw new Error(x.error); };
    if (more) for (let i = 0; i < more; i++) { if (i && i % 9 === 0) f = mk('fi', { poles: '2P' }); feed(mk('mcb', { In: [10, 16, 20][i % 3] })); }
    else for (const [o, w] of [[{ char: 'C', In: 63 }], [{ poles: '1P+N' }], [{ poles: '2P' }], [{ poles: '3P' }], [{ poles: '4P' }], [{}, 2], [{ poles: '1P+N' }, 1], [{ poles: '3P' }, 2], [{ poles: '4P' }, 2], [{ poles: '4P' }, 3]]) { feed(mk('mcb', o, w)); mk('mcb', o, w); }
    q.cabinet.rows = Math.min(8, q.rows.length); localStorage.setItem(k, JSON.stringify(q));
  }, more).then(() => page.reload()).then(() => page.waitForSelector('.dev'));
  // A jelek alatt a képen nincs sötét rész (kar, csavarnyílás); az oszlopok közti vékony rés és a sarokba tett hibajel nem számít
  const covered = page => page.$$eval('.cab.tap .dev.k-mcb', x => x.flatMap(d => {
    const c = d.querySelector('.v3'), D = c.getBoundingClientRect(), k = c.width / D.width, g = c.getContext('2d');
    return [...d.querySelectorAll('.t, .no, .fib, .nofeed')].filter(e => !d.matches('.one:not(.p1)') || !e.matches('.nofeed')).map(e => {
      const R = document.createRange(); R.selectNodeContents(e); const b = (e.matches('.t') ? R : e).getBoundingClientRect(), p = g.getImageData(Math.round((b.left - D.left) * k), Math.round((b.top - D.top + 1) * k), Math.round(b.width * k), Math.round((b.height - 2) * k)).data; let n = 0;
      for (let i = 0; i < p.length; i += 4) if (p[i] + p[i + 1] + p[i + 2] < 210) n++;
      return n / (p.length / 4) > .12 ? d.className + ' ' + e.className + ' ' + (n / (p.length / 4)).toFixed(2) : '';
    }).filter(Boolean);
  }));
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD], ['gép', DESKTOP]]) {
    await t('3D kismegszakító, ' + label + ': minden pólusszám és szélesség a helyét kitölti; a felirat nem kisebb a 2D-snél; a jelek egymást, a karokat és a csavarokat nem takarják', device, 'haz3f', async (h, page) => {
      await mcbPlan(page); const all = await pics(page, 'mcb'); assert.strictEqual(all.length, 20); all.forEach(x => assert(x && x.fits && x.sharp && x.edge > .97 && x.colors > 40, JSON.stringify(x)));
      assert.strictEqual(await page.locator('.dev.k-mcb > .fib').count(), 10); assert.strictEqual(await page.locator('.dev.k-mcb > .nofeed').count(), 10); await checkPoints(h, page);
      const o = await overlaps(page); assert(o.n > 100); assert.deepStrictEqual(o.bad, []); assert.deepStrictEqual(await covered(page), []);
      const text = () => page.$$eval('.dev.k-mcb', x => x.map(d => { const t = d.querySelector('.t'), n = d.querySelector('.no'); return { t: t.innerText, no: n.innerText, size: parseFloat(getComputedStyle(t).fontSize), small: parseFloat(getComputedStyle(n).fontSize), whole: t.scrollWidth <= t.clientWidth }; }));
      const a = await text(); await h.press(page.locator('[data-act="fi3d"]')); const b = await text(); assert((await pics(page, 'mcb')).concat(await pics(page)).every(x => x === null)); assert.deepStrictEqual((await overlaps(page)).bad, []);
      a.forEach((x, i) => { assert(x.whole && x.size >= b[i].size + 1 && x.small >= b[i].small, JSON.stringify([x, b[i]])); assert.deepStrictEqual([x.t, x.no], [b[i].t, b[i].no]); }); assert.strictEqual(a[0].t, 'C63');
    });
  }

  for (const [label, device, tpl] of [['telefon', PHONE, 'lakas1f'], ['iPad', IPAD, 'haz3f']]) {
    await t('3D kismegszakító, ' + label + ': egy „3D” kapcsoló az FI-vel közös; pontra nyomva köthető, középen nyomva szerkeszthető; az átírt felirathoz nem kell új kép', device, tpl, async (h, page) => {
      const sw = page.locator('[data-act="fi3d"]'), good = async on => { const p = (await pics(page)).concat(await pics(page, 'mcb')); assert(p.length > 5 && p.every(x => on ? x && x.fits : x === null)); }, draws = () => page.evaluate(() => View3D.stat.draws);
      assert.strictEqual((await sw.innerText()).trim(), '3D'); await good(true); await h.press(sw); await good(false); await page.reload(); await page.waitForSelector('.dev'); await good(false); await h.press(sw); await good(true); assert.strictEqual(await page.evaluate(() => View3D.stat.contexts), 1);
      const plan = (await h.rows()).flat(), fi = plan.find(d => d.type === 'fi'), m = plan.find(d => d.type === 'mcb' && !/[34]P/.test(d.params.poles)), was = (await wiresOf(page)).length;
      await rewrite(page, p => { p.rows.flat().find(d => d.type === 'mcb' && !/[34]P/.test(d.params.poles)).feed = null; }); assert.strictEqual((await wiresOf(page)).length, was - 1);
      await tapPt(h, page, m.id, 'bL'); assert.strictEqual(await page.locator('.dev[data-id="' + m.id + '"] .pt.src').count(), 1); await good(true); await tapPt(h, page, fi.id, tpl === 'haz3f' ? 'b' + m.circuit.phase : 'bL'); assert.strictEqual((await wiresOf(page)).length, was); await good(true);
      await h.tap(m.id); assert(await page.locator('.dev.k-mcb.sel .v3').isVisible()); const n = await draws(); await page.selectOption('[data-key="dev:params.In"]', '25'); await h.settle(); assert((await h.dev(m.id).innerText()).includes(m.params.char + '25')); assert.strictEqual(await draws(), n); await h.close(); await good(true);
    });
  }

  await t('3D kismegszakító, telefon: 45 készüléknél az egyformák egy képet használnak, egyetlen WebGL-környezettel; az újrarajzolás nem számol új képet', PHONE, 'lakas1f', async (h, page) => {
    await mcbPlan(page, 40); const st = () => page.evaluate(() => ({ ...View3D.stat, first: 0 })), a = await st(); assert.strictEqual(await page.locator('.cab .dev.k-mcb .v3').count(), 40); assert.strictEqual(await page.locator('.cab .dev.k-fi .v3').count(), 5);
    assert.strictEqual(a.contexts, 1); assert.strictEqual(a.draws, 2); assert.strictEqual(new Set((await pics(page, 'mcb')).map(x => JSON.stringify(x))).size, 1);
    await h.press(page.locator('[data-act="wires"]')); await h.press(page.locator('[data-act="wires"]')); assert.deepStrictEqual(await st(), a);
  });

  await t('3D kismegszakító, telefon: a forgatható nézet a készülék adataival nyílik, a kar kapcsolható; bezárás után az ablak és a terv változatlan', PHONE, 'haz3f', async (h, page) => {
    const plan = await h.rows(), cv = page.locator('.v3-dlg canvas'), btn = n => page.locator('.v3-dlg').getByRole('button', { name: n, exact: true }), sum = () => cv.evaluate(c => { const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < x.length; i += 4) s = (s * 31 + x[i] + x[i + 3]) >>> 0; return s; });
    const until = async (ok, msg) => { for (let i = 0; i < 80; i++) { if (ok(await sum())) return; await page.waitForTimeout(50); } assert.fail(msg); };
    for (const poles of ['1P', '3P']) {
      const d = plan.flat().find(x => x.type === 'mcb' && x.params.poles === poles); await h.tap(d.id); const no = await page.locator('.dev.sel .no').innerText(); await h.press(page.locator('[data-act="rotate3d"]')); await until(s => s, 'nincs kép'); await page.waitForTimeout(200);
      assert.strictEqual(await page.locator('.v3-dlg h2').innerText(), (no + ' ' + d.circuit.name).trim() + '\nKismegszakító ' + d.params.char + d.params.In + ' ' + poles + ' ' + d.params.kA + ' kA');
      assert.match(await cv.getAttribute('aria-label'), new RegExp('3D kismegszakító: ' + poles + ', ' + d.params.char + d.params.In + '.*bekapcsolva')); const a = await sum();
      await h.press(btn('Lekapcsolás')); await until(s => s !== a, 'nem mozdul a kar'); assert.match(await cv.getAttribute('aria-label'), /kikapcsolva/); await h.press(btn('Bezárás')); assert.strictEqual(await page.locator('.v3-dlg').count(), 0); assert(await h.open()); await h.close();
    }
    assert.strictEqual(await page.evaluate(() => View3D.stat.contexts), 1); assert.deepStrictEqual(await h.rows(), plan);
  });

  await t('3D kismegszakító, iPad: nyomtatásban a 2D rajz marad', IPAD, 'haz3f', async (h, page) => {
    const flat = () => page.$$eval('.cab .dev.k-mcb', x => x.every(d => d.querySelector('.face').offsetHeight > 50 && d.querySelector('.lever').offsetHeight > 10 && getComputedStyle(d.querySelector('.t')).position === 'static'));
    assert(!(await flat())); await page.emulateMedia({ media: 'print' }); assert((await pics(page, 'mcb')).every(x => x === null)); assert(await flat()); await page.emulateMedia({ media: null });
    await goTab(h, page, 'nyomtat'); assert.strictEqual(await page.locator('.v3, .d3').count(), 0); assert(await page.locator('.doc .dev.k-mcb .lever').first().isVisible());
  });

  await t('3D kismegszakító, WebGL nélkül: a 2D rajz látszik, a 3D gombok nem', PHONE, null, async (h, page) => {
    await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k) { return /webgl/.test(k) ? null : g.apply(this, arguments); }; });
    await page.reload(); await page.click('[data-tpl="lakas1f"]'); await page.waitForSelector('.dev'); assert(await page.locator('.dev.k-mcb .lever').first().isVisible()); assert.strictEqual(await page.locator('.v3, .d3, [data-act="fi3d"]').count(), 0);
    await h.tap((await h.rows()).flat().find(d => d.type === 'mcb').id); assert.strictEqual(await page.locator('[data-act="rotate3d"]').count(), 0); await h.close();
  });

  // ---------- 3D levezető, kombi, főkapcsoló (billenő- és forgókaros), fogyasztásmérő ----------
  // Minden kivitel FI alatt és bekötetlenül is; a végén néhány kézzel átállított szélesség
  const TURN = { style: 'forgókaros' }, KINDS = [['spd', { poles: '1P+N' }], ['spd', { poles: '3P+N' }], ['kombi', { poles: '1P+N', idn: 100, In: 32 }], ['kombi', { poles: '3P+N', idn: 100 }], ...['1P', '2P', '3P', '4P'].flatMap(poles => [['fokapcsolo', { poles }], ['fokapcsolo', { poles, ...TURN }]]), ['almero', { ph: '1F' }], ['almero', { ph: '3F', In: 63 }], ['almero', { ph: '3F', In: 125 }],
    ['spd', { poles: '3P+N' }, 4], ['spd', { poles: '1P+N' }, 2], ['kombi', { poles: '3P+N' }, 3], ['almero', { ph: '1F' }, 2]];
  const kindPlan = (page, list = KINDS, modules = 12) => page.evaluate(([kinds, M]) => {
    const k = 'et.p.' + location.hash.split('/')[2], q = JSON.parse(localStorage.getItem(k)), S = ET.mergeSettings(null); q.cabinet.modules = M; q.rows = [[]]; q.wires = [];
    const mk = (type, o, w) => { const d = ET.newDevice(type, S, '3F'); Object.assign(d.params, o); if (w) d.width = w; d.feed = null; let r = q.rows.length - 1; if (ET.rowUsed(q.rows[r]) + ET.modulesOf(d) > M) { q.rows.push([]); r++; } d.pos = ET.rowUsed(q.rows[r]); q.rows[r].push(d); return d; };
    const f = mk('fi', { poles: '4P' }); for (const x of kinds) { const d = mk(...x), pt = ET.pointsOf(q, d)[0]; if (pt && /^L/.test(pt.wire)) { const y = ET.connect(q, { dev: f.id, pt: 'bL1' }, { dev: d.id, pt: pt.id }); if (!y.ok) throw new Error(y.error); } mk(...x); }
    q.cabinet.rows = q.rows.length; localStorage.setItem(k, JSON.stringify(q));
  }, [list, modules]).then(() => page.reload()).then(() => page.waitForSelector('.dev'));
  const NEW = ['spd', 'kombi', 'fokapcsolo', 'almero'];
  // A szövegek és jelek alatt a kép egyszínű: nincs ott kar, gomb, kijelző, csavar (az árnyalat és a két oszlop közti vékony rés nem számít)
  const busy = page => page.$$eval('.cab.tap .dev.d3:not(.k-fi):not(.k-mcb)', x => x.flatMap(d => {
    const c = d.querySelector('.v3'), D = c.getBoundingClientRect(), k = c.width / D.width, g = c.getContext('2d');
    return [...d.querySelectorAll('.t, .c, .no, .fib, .nofeed')].filter(e => e.offsetHeight && !(d.matches('.one') && e.matches('.nofeed'))).map(e => {
      const R = document.createRange(); R.selectNodeContents(e); const o = e.getBoundingClientRect(), q = (e.matches('.t, .c') ? R : e).getBoundingClientRect(), b = { left: Math.max(o.left, q.left), width: Math.min(o.width, q.width), top: q.top, height: q.height }, p = g.getImageData(Math.round((b.left - D.left) * k), Math.round((b.top - D.top + 2) * k), Math.round(b.width * k), Math.round((b.height - 4) * k)).data, v = []; for (let i = 0; i < p.length; i += 4) v.push(p[i] + p[i + 1] + p[i + 2]);
      const mid = [...v].sort((a, b) => a - b)[v.length >> 1], n = v.filter(q => Math.abs(q - mid) > 120).length / v.length; return n > .12 ? d.className + ' ' + e.className + ' ' + n.toFixed(2) : '';
    }).filter(Boolean);
  }));
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD], ['gép', DESKTOP]]) await t('3D levezető, kombi, főkapcsoló, mérő, ' + label + ': minden kivitel és szélesség a helyét kitölti; a feliratok és jelek olvashatók, nem fedik egymást; a „3D” kapcsoló és a nyomtatás 2D rajzot ad', device, 'haz3f', async (h, page) => {
    await kindPlan(page); const n = 2 * KINDS.length, all = async () => (await Promise.all(NEW.map(k => pics(page, k)))).flat(), a = await all(); assert.strictEqual(a.length, n); a.forEach(x => assert(x && x.fits && x.sharp && x.edge > .97 && x.colors > 25, JSON.stringify(x)));
    const st = await page.evaluate(() => View3D.stat); assert.strictEqual(st.contexts, 1); assert(!st.full && st.draws <= KINDS.length + 1, JSON.stringify(st)); await checkPoints(h, page);
    assert.strictEqual(await page.locator('.dev.d3:not(.k-fi) > .fib').count(), KINDS.length); assert.strictEqual(await page.locator('.dev.d3:not(.k-fi) > .nofeed').count(), KINDS.length);
    const o = await overlaps(page); assert(o.n > 200); assert.deepStrictEqual(o.bad, []); assert.deepStrictEqual(await busy(page), []);
    const text = () => page.$$eval('.dev:not(.k-fi) .t', x => x.map(t => ({ t: t.innerText, size: parseFloat(getComputedStyle(t).fontSize), whole: t.scrollWidth <= t.clientWidth + 1 }))), d3 = await text(), nos = await page.locator('.dev.k-kombi .no').allInnerTexts();
    const flat = async () => { assert((await all()).every(x => x === null)); assert.strictEqual(await page.locator('.dev.k-spd .wins:visible').count(), 8); assert.strictEqual(await page.locator('.dev.k-fokapcsolo .knob.turn:visible').count(), 8); assert.strictEqual(await page.locator('.dev.k-almero .lcd:visible').count(), 8); assert.deepStrictEqual((await overlaps(page)).bad.filter(x => /k-fokapcsolo|k-spd/.test(x)), []); };
    await page.emulateMedia({ media: 'print' }); assert((await all()).every(x => x === null)); assert(await page.$$eval('.cab .dev:not(.k-fi) .t', x => x.every(t => getComputedStyle(t).position === 'static'))); await page.emulateMedia({ media: null });
    await h.press(page.locator('[data-act="fi3d"]')); await flat(); const d2 = await text(); d3.forEach((x, i) => assert(x.whole && x.t === d2[i].t && x.size >= d2[i].size, JSON.stringify([x, d2[i]]))); assert.deepStrictEqual(await page.locator('.dev.k-kombi .no').allInnerTexts(), nos);
    await h.press(page.locator('[data-act="fi3d"]')); assert((await all()).every(x => x && x.fits));
  });

  await t('3D levezető, kombi, főkapcsoló, mérő, telefon: a forgatható nézet a terv adataival nyílik, a karos készülék kapcsolható; a főkapcsoló kivitele átállítható', PHONE, 'haz3f', async (h, page) => {
    await kindPlan(page); const plan = (await h.rows()).flat(), cv = page.locator('.v3-dlg canvas'), btn = n => page.locator('.v3-dlg').getByRole('button', { name: n, exact: true }), sum = () => cv.evaluate(c => { const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < x.length; i += 4) s = (s * 31 + x[i] + x[i + 3]) >>> 0; return s; });
    const until = async (ok, msg) => { for (let i = 0; i < 80; i++) { if (ok(await sum())) return; await page.waitForTimeout(50); } assert.fail(msg); };
    const look = async (d, title, about, lever) => {
      await h.tap(d.id); await h.press(page.locator('[data-act="rotate3d"]')); await until(s => s, 'nincs kép'); await page.waitForTimeout(150); assert.strictEqual((await page.locator('.v3-dlg h2').innerText()).split('\n')[1], title); assert.strictEqual(await cv.getAttribute('aria-label'), '3D ' + about + (lever ? ', bekapcsolva' : ''));
      if (lever) { const a = await sum(); await h.press(btn('Lekapcsolás')); await until(s => s !== a, 'nem mozdul a kar'); assert.match(await cv.getAttribute('aria-label'), /kikapcsolva/); } else assert.strictEqual(await btn('Lekapcsolás').count(), 0);
      await h.press(btn('Bezárás')); await h.close();
    }, one = (type, q) => plan.find(d => d.type === type && Object.keys(q).every(k => d.params[k] === q[k]));
    await look(one('spd', { poles: '3P+N' }), 'Túlfeszültség-levezető T1+T2 3P+N', 'túlfeszültség-levezető: 3P+N, T1+T2');
    await look(one('kombi', { poles: '3P+N' }), 'FI/kismegszakító B16 3P+N 100 mA A típus 6 kA', 'FI/kismegszakító kombi: 3P+N, B16, 100 mA, A típus, 6 kA', true);
    await look(one('almero', { In: 125 }), 'Almérő 3F 125 A MID', 'fogyasztásmérő: 3F, 125 A, MID');
    const fk = one('fokapcsolo', { poles: '3P' }), style = page.locator('[data-key="dev:params.style"]'); assert.strictEqual(fk.params.style, undefined); await look(fk, 'Főkapcsoló 3P 40 A', 'főkapcsoló: 3P, 40 A', true);
    await h.tap(fk.id); assert.strictEqual(await style.inputValue(), 'billenőkaros'); await style.selectOption('forgókaros'); await h.settle(); await h.close(); const now = (await h.rows()).flat().find(d => d.id === fk.id); assert.strictEqual(now.params.style, 'forgókaros'); assert(await page.locator('.dev[data-id="' + fk.id + '"].v3dark .v3').isVisible());
    await look(now, 'Főkapcsoló 3P 40 A forgókaros', 'forgókaros főkapcsoló: 3P, 40 A', true); assert.strictEqual(await page.evaluate(() => View3D.stat.contexts), 1);
  });

  // ---------- 3D impulzusrelé, időkapcsoló, lépcsőházi automata, csengő, alkonykapcsoló ----------
  const ONE = { kind: 'digitális, 1 modulos' }, SMALL = [['impulzusrele', {}], ['idokapcsolo', ONE], ['lepcsohazi', {}], ['csengo', {}], ['idokapcsolo', { kind: 'digitális' }], ['idokapcsolo', { kind: 'analóg' }], ['alkonykapcsolo', {}],
    ['impulzusrele', {}, 2], ['idokapcsolo', { kind: 'analóg' }, 2], ['idokapcsolo', { kind: 'digitális' }, 2], ['lepcsohazi', {}, 2], ['csengo', {}, 2], ['alkonykapcsolo', {}, 2], ['alkonykapcsolo', {}, 5]], SKINDS = ['impulzusrele', 'idokapcsolo', 'lepcsohazi', 'csengo', 'alkonykapcsolo'];
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD], ['gép', DESKTOP]]) await t('3D impulzusrelé, időkapcsoló, lépcsőházi automata, csengő, alkonykapcsoló, ' + label + ': minden kivitel és szélesség a helyét kitölti; a feliratok és jelek olvashatók, nem fedik egymást; a „3D” kapcsoló és a nyomtatás 2D rajzot ad', device, 'haz3f', async (h, page) => {
    await kindPlan(page, SMALL); const n = 2 * SMALL.length, all = async () => (await Promise.all(SKINDS.map(k => pics(page, k)))).flat(), a = await all(); assert.strictEqual(a.length, n); a.forEach(x => assert(x && x.fits && x.sharp && x.edge > .97 && x.colors > 25, JSON.stringify(x)));
    const st = await page.evaluate(() => View3D.stat); assert.strictEqual(st.contexts, 1); assert(!st.full && st.draws <= SMALL.length + 1, JSON.stringify(st)); await checkPoints(h, page);
    assert.strictEqual(await page.locator('.dev.d3:not(.k-fi) > .fib').count(), SMALL.length); assert.strictEqual(await page.locator('.dev.d3:not(.k-fi) > .nofeed').count(), SMALL.length); assert.strictEqual(await page.locator('.dev.k-csengo .pts.top .pt').count(), 0);
    const o = await overlaps(page); assert(o.n > 150, String(o.n)); assert.deepStrictEqual(o.bad, []); assert.deepStrictEqual(await busy(page), []);
    const text = () => page.$$eval('.dev:not(.k-fi) .t', x => x.map(t => ({ t: t.innerText, size: parseFloat(getComputedStyle(t).fontSize), whole: t.scrollWidth <= t.clientWidth + 1 }))), d3 = await text();
    await page.emulateMedia({ media: 'print' }); assert((await all()).every(x => x === null)); assert(await page.$$eval('.cab .dev:not(.k-fi) .t', x => x.every(t => getComputedStyle(t).position === 'static'))); await page.emulateMedia({ media: null });
    await h.press(page.locator('[data-act="fi3d"]')); assert((await all()).every(x => x === null)); assert.strictEqual(await page.locator('.dev .dial:visible').count(), 4); assert.strictEqual(await page.locator('.dev .lcd:visible').count(), 12); assert.strictEqual(await page.locator('.dev .horn:visible').count(), 4); assert.deepStrictEqual((await overlaps(page)).bad.filter(x => !/k-fi/.test(x)), []);
    const d2 = await text(); d3.forEach((x, i) => assert(x.whole && x.t === d2[i].t && x.size >= d2[i].size, JSON.stringify([x, d2[i]]))); await h.press(page.locator('[data-act="fi3d"]')); assert((await all()).every(x => x && x.fits));
    // a csengő az alsó pontjáról köthető a képen; kijelölve is a képe látszik
    const plan = (await h.rows()).flat(), fi = plan.find(d => d.type === 'fi').id, bell = plan.filter(d => d.type === 'csengo')[1].id, was = await wiresOf(page); await pair(h, page, fi + '.bL2', bell + '.bL'); assert.deepStrictEqual(await wiresOf(page), was.concat(key(fi + '.bL2', bell + '.bL')).sort());
    if (await page.locator('[data-act="desel"]').count()) await h.press(page.locator('[data-act="desel"]')); await h.tap(bell); assert(await page.locator('.dev.k-csengo.sel .v3').isVisible());
  });

  await t('3D impulzusrelé, időkapcsoló, lépcsőházi automata, csengő, alkonykapcsoló, telefon: a forgatható nézet a készülék nevével nyílik, forog; az impulzusrelé kapcsolható; az időkapcsoló kivitele átállítható', PHONE, 'haz3f', async (h, page) => {
    await kindPlan(page, SMALL.slice(0, 7)); const plan = (await h.rows()).flat(), cv = page.locator('.v3-dlg canvas'), btn = n => page.locator('.v3-dlg').getByRole('button', { name: n, exact: true }), sum = () => cv.evaluate(c => { const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < x.length; i += 4) s = (s * 31 + x[i] + x[i + 3]) >>> 0; return s; });
    const until = async (ok, msg) => { for (let i = 0; i < 80; i++) { if (ok(await sum())) return; await page.waitForTimeout(50); } assert.fail(msg); };
    const look = async (d, title, about, lever) => {
      await h.tap(d.id); await h.press(page.locator('[data-act="rotate3d"]')); await until(s => s, 'nincs kép'); await page.waitForTimeout(150); assert.strictEqual((await page.locator('.v3-dlg h2').innerText()).split('\n').pop(), title); assert.strictEqual(await cv.getAttribute('aria-label'), '3D ' + about + (lever ? ', bekapcsolva' : ''));
      const a = await sum(); if (lever) { await h.press(btn('Lekapcsolás')); await until(s => s !== a, 'nem mozdul a kar'); assert.match(await cv.getAttribute('aria-label'), /kikapcsolva/); } else { assert.strictEqual(await btn('Lekapcsolás').count(), 0); await cv.focus(); await page.keyboard.press('ArrowRight'); await until(s => s !== a, 'nem forog'); }
      await h.press(btn('Bezárás')); await h.close();
    }, one = (type, kind) => plan.find(d => d.type === type && d.params.kind === kind);
    await look(one('impulzusrele'), 'Impulzusrelé 16 A', 'impulzusrelé: 16 A', true); await look(one('lepcsohazi'), 'Lépcsőházi automata', 'lépcsőházi automata'); await look(one('csengo'), 'Moduláris csengő 230 V', 'moduláris csengő: 230 V');
    await look(one('alkonykapcsolo'), 'Alkonykapcsoló, asztronómiai, 10 A', 'alkonykapcsoló: 10 A'); await look(one('idokapcsolo', 'analóg'), 'Időkapcsoló, analóg', 'időkapcsoló: analóg'); await look(one('idokapcsolo', ONE.kind), 'Időkapcsoló, digitális, 1 modulos', 'időkapcsoló: digitális, 1 modulos');
    const ido = one('idokapcsolo', 'digitális'), span = async () => +(await h.dev(ido.id).getAttribute('style')).match(/span (\d+)/)[1]; await look(ido, 'Időkapcsoló, digitális', 'időkapcsoló: digitális'); assert.strictEqual(await span(), 3);
    await h.tap(ido.id); await page.selectOption('[data-key="dev:params.kind"]', ONE.kind); await h.settle(); await h.close(); assert.strictEqual(await span(), 1); assert(await h.dev(ido.id).locator('.v3').isVisible()); assert.strictEqual(await page.evaluate(() => View3D.stat.contexts), 1);
  });

  // ---------- 3D kapcsok, mágneskapcsoló, trafó, dugalj, átkapcsoló, tápegység, lámpák, vakfedél, egyéb ----------
  const REST = [['fokapocs', { pole: 'L1' }], ['fokapocs', { pole: 'N' }], ['fokapocs', { pole: 'PE' }], ['fosorkapocs', {}], ['npeblokk', {}], ['magneskapcsolo', { In: 25, contacts: '2 záró' }], ['magneskapcsolo', { In: 63, contacts: '2 záró + 2 bontó' }], ['csengotrafo', {}], ['dindugalj', {}], ['atkapcsolo', {}], ['tapegyseg', { v: '12 V DC', w: 60 }], ['fazisjelzo', {}], ['jelzolampa', {}], ['vakfedel', { m: 1 }], ['vakfedel', { m: 3 }], ['egyeb', { name: 'Hőmérő', short: 'Hőm' }],
    ['fokapocs', { pole: 'L1', w: 1 }], ['fokapocs', { pole: 'L1', w: 3 }], ['magneskapcsolo', { In: 20, contacts: '2 záró' }], ['csengotrafo', {}, 2], ['csengotrafo', {}, 1], ['dindugalj', {}, 2], ['dindugalj', {}, 1], ['atkapcsolo', {}, 4], ['atkapcsolo', {}, 2], ['tapegyseg', { w: 15 }], ['tapegyseg', { w: 100 }], ['tapegyseg', { w: 15 }, 1], ['fazisjelzo', {}, 2], ['jelzolampa', {}, 2], ['fosorkapocs', {}, 6], ['npeblokk', {}, 8], ['egyeb', { short: 'Vezérlőegység', m: 4 }], ['egyeb', { short: 'Vezérlőegység', m: 1 }]], RKINDS = [...new Set(REST.map(x => x[0]))];
  const NAMES = 'főelosztó kapocs és sorkapcsok, mágneskapcsoló, csengőtrafó, dugalj, átkapcsoló, tápegység, lámpák, vakfedél, egyéb';
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD], ['gép', DESKTOP]]) await t('3D ' + NAMES + ', ' + label + ': minden kivitel és szélesség a helyét kitölti; a feliratok és jelek olvashatók, nem fedik egymást; a „3D” kapcsoló és a nyomtatás 2D rajzot ad', device, 'haz3f', async (h, page) => {
    await kindPlan(page, REST, 16); const n = 2 * REST.length, all = async () => (await Promise.all(RKINDS.map(async k => (await pics(page, k, k === 'fokapocs' ? 6 : 2)).map(x => x && { k, ...x })))).flat(), a = await all(); assert.strictEqual(a.length, n); a.forEach(x => assert(x && x.fits && x.sharp && x.edge > .97 && x.colors > (x.k === 'vakfedel' ? 8 : 25), JSON.stringify(x))); // a különálló kapcsok közt a sín látszik
    const st = await page.evaluate(() => View3D.stat); assert.strictEqual(st.contexts, 1); assert(!st.full && st.draws <= REST.length + 1, JSON.stringify(st)); await checkPoints(h, page);
    const wired = REST.filter(([k, o]) => k !== 'npeblokk' && k !== 'vakfedel' && !/^(N|PE)$/.test(o.pole)).length; assert.strictEqual(await page.locator('.dev.d3:not(.k-fi) > .nofeed:visible').count(), wired); assert.strictEqual(await page.locator('.dev.d3:not(.k-fi) > .fib:visible').count(), REST.filter(([k]) => !/kapocs|blokk|vakfedel/.test(k)).length);
    const o = await overlaps(page); assert(o.n > 300, String(o.n)); assert.deepStrictEqual(o.bad, []); assert.deepStrictEqual(await busy(page), []);
    // a kapcsok színe a képen: a fázis szürke, a nulla kék, a PE zöld
    const tint = await page.$$eval('.dev.k-fokapocs', x => x.map(d => { const c = d.querySelector('.v3'), p = c.getContext('2d').getImageData(c.width >> 1, Math.round(c.height * .42), 1, 1).data; return d.querySelector('.t').textContent + (p[2] > p[0] + 60 && p[2] > p[1] + 40 ? ' kék' : p[1] > p[0] + 40 && p[1] > p[2] + 40 ? ' zöld' : Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]) < 25 ? ' szürke' : ' más ' + p.join()); })); assert.deepStrictEqual([...new Set(tint)], ['L1 szürke', 'N kék', 'PE zöld']);
    const text = () => page.$$eval('.dev:not(.k-fi) .t', x => x.map(t => ({ k: t.closest('.dev').className, t: t.innerText, size: parseFloat(getComputedStyle(t).fontSize), whole: t.scrollWidth <= t.clientWidth + 1 }))), d3 = await text();
    const flat = async () => { assert((await all()).every(x => x === null)); for (const [q, m] of [['.top', 'fokapocs|fosorkapocs'], ['.bar i', 'npeblokk'], ['.lamp', 'jelzolampa'], ['.leds', 'fazisjelzo'], ['.sock', 'dindugalj'], ['.knob', 'atkapcsolo'], ['.led', 'magneskapcsolo|csengotrafo|tapegyseg|egyeb'], ['.blank', 'vakfedel']]) assert(await page.$$eval('.cab .dev', (x, [q, m]) => x.filter(d => new RegExp('k-(' + m + ')\\b').test(d.className)).every(d => { const e = d.querySelector(q); return e.offsetHeight > 3 && getComputedStyle(e).opacity === '1'; }), [q, m]), q); };
    await page.emulateMedia({ media: 'print' }); await flat(); assert(await page.$$eval('.cab .dev:not(.k-fi) .t', x => x.every(t => getComputedStyle(t).position === 'static'))); await page.emulateMedia({ media: null });
    await h.press(page.locator('[data-act="fi3d"]')); await flat(); const d2 = await text(); assert.deepStrictEqual((await overlaps(page)).bad.filter(x => !/k-fi/.test(x) && !/two|k-dindugalj|k-atkapcsolo/.test(x)), []);
    d3.forEach((x, i) => { const long = /Vezérlő/.test(x.t) && /one/.test(x.k); assert((long || x.whole) && x.t === d2[i].t && (long || x.size >= d2[i].size), JSON.stringify([x, d2[i]])); }); await h.press(page.locator('[data-act="fi3d"]')); assert((await all()).every(x => x && x.fits));
    // kötés a képen, kijelölve is látszik
    const plan = (await h.rows()).flat(), fi = plan.find(d => d.type === 'fi').id, k = plan.filter(d => d.type === 'magneskapcsolo')[1].id, was = await wiresOf(page); await pair(h, page, fi + '.bL2', k + '.tL'); assert.deepStrictEqual(await wiresOf(page), was.concat(key(fi + '.bL2', k + '.tL')).sort());
    if (await page.locator('[data-act="desel"]').count()) await h.press(page.locator('[data-act="desel"]')); await h.tap(k); assert(await page.locator('.dev.k-magneskapcsolo.sel .v3').isVisible());
  });

  await t('3D ' + NAMES + ', telefon: a forgatható nézet a terv adataival nyílik, forog; kar nélkül nincs kapcsoló gomb, az átkapcsoló mindhárom állásba fordítható', PHONE, 'haz3f', async (h, page) => {
    await kindPlan(page, REST.slice(0, 16), 16); const plan = (await h.rows()).flat(), cv = page.locator('.v3-dlg canvas'), sum = () => cv.evaluate(c => { const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < x.length; i += 4) s = (s * 31 + x[i] + x[i + 3]) >>> 0; return s; });
    const until = async (ok, msg) => { for (let i = 0; i < 80; i++) { if (ok(await sum())) return; await page.waitForTimeout(50); } assert.fail(msg); }, lever = page.locator('.v3-dlg [data-v3="lever"]');
    for (const [type, q, title, about] of [['fokapocs', { pole: 'N' }, 'Főelosztó kapocs N', 'főelosztó kapocs: N'], ['fosorkapocs', {}, 'Főelosztó sorkapocs 4P 125 A', 'főelosztó sorkapocs: 4P, 125 A'], ['npeblokk', {}, 'N/PE sorkapocs-blokk', 'N/PE sorkapocs-blokk'], ['magneskapcsolo', { In: 63 }, 'Mágneskapcsoló 63 A 2 záró + 2 bontó', 'mágneskapcsoló: 63 A, 2 záró + 2 bontó'], ['csengotrafo', {}, 'Csengőtrafó 8/12 V', 'csengőtrafó: 8/12 V'], ['dindugalj', {}, 'DIN sínre szerelhető dugalj', 'DIN dugalj: 230 V'],
      ['tapegyseg', {}, 'Tápegység 12 V DC 60 W', 'tápegység: 12 V DC, 60 W'], ['fazisjelzo', {}, 'Fázisjelző lámpa', 'fázisjelző: L1, L2, L3'], ['jelzolampa', {}, 'Jelzőlámpa', 'jelzőlámpa'], ['vakfedel', { m: 3 }, 'Vakfedél (tartalék)', 'vakfedél: 3 modul'], ['egyeb', {}, 'Hőmérő', 'egyéb készülék: Hőm'], ['atkapcsolo', {}, 'Kézi átkapcsoló 4P 63 A', 'kézi átkapcsoló: 4P, 63 A, 0 állás']]) {
      const d = plan.find(d => d.type === type && Object.keys(q).every(k => d.params[k] === q[k])); await h.tap(d.id); await h.press(page.locator('[data-act="rotate3d"]')); await until(s => s, 'nincs kép'); await page.waitForTimeout(150);
      assert.strictEqual((await page.locator('.v3-dlg h2').innerText()).split('\n').pop(), title); assert.strictEqual(await cv.getAttribute('aria-label'), '3D ' + about);
      // az egész készülék látszik: a kép széle üres
      assert(await cv.evaluate(c => { const g = c.getContext('2d'), e = (x, y, w, h) => g.getImageData(x, y, w, h).data.every(v => !v); return e(0, 0, 2, c.height) && e(c.width - 2, 0, 2, c.height); }), type + ' kilóg a képből');
      let a = await sum(); if (type === 'atkapcsolo') for (const [to, next] of [['I', '0'], ['0', 'II'], ['II', '0'], ['0', 'I']]) { assert.strictEqual(await lever.innerText(), 'Kapcsolás: ' + to); await h.press(lever); await until(s => s !== a, 'nem fordul a kar'); await page.waitForTimeout(400); a = await sum(); assert((await cv.getAttribute('aria-label')).endsWith(', ' + to + ' állás')); assert.strictEqual(await lever.innerText(), 'Kapcsolás: ' + next); }
      else { assert.strictEqual(await lever.count(), 0); await cv.focus(); await page.keyboard.press('ArrowRight'); await until(s => s !== a, 'nem forog'); }
      await h.press(page.locator('.v3-dlg [data-v3="close"]')); await h.close();
    }
    const st = await page.evaluate(() => View3D.stat); assert.strictEqual(st.contexts, 1); assert(!st.full); assert.deepStrictEqual((await h.rows()).flat(), plan);
  });

  // ---------- Áramút kiemelése ----------
  // A kiemelt részek a rajzon; a tests/core.test.js ellenőrzi, hogy az ET.pathOf mit ad, itt az, hogy pontosan az látszik
  const lit = page => page.evaluate(() => {
    const cab = document.querySelector('.cab.tap'), op = e => { let o = 1; for (; e && e !== cab; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; }, veil = e => getComputedStyle(e, '::before').content !== 'none', q = s => [...cab.querySelectorAll(s)], ov = cab.querySelector('.wires .path');
    return { focus: cab.classList.contains('focus'), devs: q('.dev').filter(e => !veil(e)).map(e => e.dataset.id).sort(), veiled: q('.dev').filter(veil).map(e => e.dataset.id).sort(), buses: q('.bb').filter(e => op(e) === 1).map(e => e.dataset.busbar).sort(), wires: q('.wire.hi').map(e => +e.dataset.wire).sort((a, b) => a - b), all: q('.wire').length,
      lines: q('.wires .lines').map(op)[0], over: ov ? { n: ov.querySelectorAll('.halo line').length, op: op(ov), w: ov.querySelector('g:not(.halo) line') && parseFloat(getComputedStyle(ov.querySelector('g:not(.halo) line')).strokeWidth) } : null, segs: q('.wire.hi line').length, pts: q('.pt').filter(e => op(e) === 1).map(e => e.dataset.dev + '|' + e.dataset.pt), faint: Math.min(...q('.pt, .bb, .comb-g, .comb-t').map(op)) };
  });
  const wayOf = (page, id) => page.evaluate(id => { const p = JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])), r = ET.pathOf(p, id), bus = x => (p.busbars || []).some(b => b.id === x); return { devs: Object.keys(r.devs).filter(x => !bus(x)).sort(), buses: Object.keys(r.devs).filter(bus).sort(), wires: r.wires, points: Object.keys(r.points), empty: r.empty }; }, id);
  const plain = async page => { const x = await lit(page); assert(!x.focus && !x.over && !x.wires.length && !x.veiled.length && x.lines === 1 && x.faint === 1, 'maradt halvány vagy kiemelt rész: ' + JSON.stringify(x)); assert.strictEqual(await page.locator('.cab .hi').count(), 0); };
  const shows = async (page, id) => {
    const x = await lit(page), w = await wayOf(page, id); assert(x.focus); assert.deepStrictEqual([x.devs, x.buses, x.wires], [w.devs, w.buses, w.wires]); assert(x.over.op === 1 && x.over.n === x.segs && x.over.w > 3, JSON.stringify(x.over)); w.points.forEach(k => assert(x.pts.includes(k), 'halvány pont az úton: ' + k));
    assert(x.lines >= .25 && x.lines < .6 && x.faint >= .35, 'olvashatatlanul halvány vagy nem halvány'); return x;
  };
  // Teljes 3F bekötés, FI-nként nullasínnel; a fázisjelző bekötetlen
  const wayPlan = async page => {
    const run = userWiring.toString().replaceAll('MODE', '"N+PE"'); await page.evaluate(src => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)); new Function('p', '(' + src + ')(p)')(p); ET.rcds(p).slice(0, 2).forEach((f, i) => { const b = ET.addBusbar(p, 'N').bar; ET.moveBusbar(p, b.id, i + 1, 0); const r = ET.connect(p, { dev: f.id, pt: 'bN' }, { dev: b.id, pt: 'f1' }); if (!r.ok) throw new Error(r.error); }); localStorage.setItem(k, JSON.stringify(p)); }, run);
    await page.reload(); await page.waitForSelector('.dev'); return page.evaluate(() => JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])));
  };
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) for (const d3 of [true, false]) {
    await t('áramút, ' + label + ', ' + (d3 ? '3D' : '2D') + ': a készülék útja erős, a többi halvány; bezárva és üres helyre nyomva minden visszaáll, a rajz nem mozdul', device, 'haz3f', async (h, page) => {
      const p = await wayPlan(page), all = p.rows.flat(), fi = all.find(d => d.type === 'fi'), mcb = all.filter(d => d.type === 'mcb'), own = mcb.filter(d => d.feed === fi.id), L2 = all.find(d => d.type === 'fokapocs' && d.params.pole === 'L2'), spd = all.find(d => d.type === 'spd'), lamp = all.find(d => d.type === 'fazisjelzo');
      if (!d3) await h.press(page.locator('[data-act="fi3d"]')); assert.strictEqual(await page.locator('.cab .dev.d3').count() > 0, d3); await plain(page);
      const places = () => page.$$eval('.cab .dev, .cab .pt, .cab .bb', x => { const c = document.querySelector('.cab').getBoundingClientRect(); return x.map(e => { const b = e.getBoundingClientRect(); return [b.left - c.left, b.top - c.top, b.width, b.height].map(Math.round).join(); }); }), was = await places();
      await h.tap(own[1].id); let x = await shows(page, own[1].id); await h.visible(); assert.deepStrictEqual(await places(), was);
      assert(x.devs.includes(fi.id) && x.devs.includes(spd.id) && x.buses.length === 1 && x.wires.length < x.all && x.veiled.includes(own[0].id));
      // a készülék mellett az út egy darabja is látszik a fejléc és az ablak között
      assert(await page.evaluate(() => { const top = document.querySelector('.topbar').getBoundingClientRect().bottom, s = document.querySelector('#sheet').getBoundingClientRect().top; return [...document.querySelectorAll('.wires .path .halo line')].filter(l => { const b = l.getBoundingClientRect(); return b.right > 0 && b.left < innerWidth && b.bottom > top && b.top < s; }).length >= 3; }), 'az útból nem látszik semmi');
      await h.close(); await plain(page);
      // az FI alatt minden köre is; a nyitott ablak mellett egy halvány készülék is megnyomható, és az ő útja látszik
      await h.tap(fi.id); x = await shows(page, fi.id); own.forEach(d => assert(x.devs.includes(d.id))); assert(!x.devs.includes(mcb.find(d => d.feed !== fi.id).id));
      if (lamp) { const b = await h.dev(lamp.id).boundingBox(); await poke(page, [b.x + b.width / 2, b.y + b.height / 2]); await h.settle(); assert.strictEqual(await h.selected(), lamp.id); await plain(page); } // bekötetlen: nincs mit kiemelni, nem halványul semmi
      const gap = await page.evaluate(() => { const b = document.querySelector('.topbar').getBoundingClientRect(); return [3, b.bottom + 40]; }); await poke(page, gap); await h.settle(); assert(!(await h.open())); await plain(page);
      await h.tap(L2.id); x = await shows(page, L2.id); assert(x.wires.length > 6 && x.devs.includes(fi.id)); await page.keyboard.press('Escape'); await h.settle(); await h.settle(); assert(!(await h.open())); await plain(page);
      // a gyűjtősín a nevére nyomva: a rákötött vezeték és a másik vége
      await h.press(page.locator('.bb .bb-h').first()); x = await shows(page, p.busbars[0].id); assert.deepStrictEqual([x.devs, x.wires.length], [[fi.id], 1]); await h.close(); await plain(page);
    });
  }
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD]]) await t('áramút, ' + label + ': kötés közben nincs halványítás, a szerkesztés közbeni változást követi, a nyomtatás mindig teljes színű', device, 'haz3f', async (h, page) => {
    const p = await wayPlan(page), all = p.rows.flat(), fi = all.find(d => d.type === 'fi'), a = all.find(d => d.feed === fi.id && d.type === 'mcb');
    await tapPt(h, page, fi.id, 'bL1'); assert.strictEqual(await page.locator('.cab.focus, .wires .path, .cab .hi').count(), 0); assert.strictEqual(await cls(page, fi.id, 'bL1'), 'src');
    await page.locator('.dev[data-id="' + a.id + '"] .core').tap(); assert(await h.open()); assert.strictEqual(await page.locator('.cab.focus, .wires .path').count(), 0); await h.close(); await h.press(inBar(page, 'Mégse')); await nothing(page); await plain(page);
    // az ablak mellől egy pont sávjára nyomva kezdődik a kötés, a halványítás megszűnik
    await h.tap(a.id); const n = (await shows(page, a.id)).wires.length; await poke(page, await spot(page, a.id, 'bL')); await h.settle(); assert(!(await h.open())); assert.strictEqual(await page.locator('.cab.focus, .wires .path').count(), 0); assert.strictEqual(await cls(page, a.id, 'bL'), 'src'); await h.press(inBar(page, 'Mégse'));
    // vezeték törlése az ablakból: az út rögtön követi, visszavonva visszajön
    await h.tap(a.id); await h.press(page.locator('#sheet [data-act="cut"]').first()); await h.settle(); await plain(page); await h.close(); await h.press(page.locator('[data-act="undo"]')); await h.settle(); await h.tap(a.id); assert.strictEqual((await shows(page, a.id)).wires.length, n);
    // nyomtatás nyitott szerkesztővel: semmi nem halvány; a dokumentációban nincs kiemelés
    await page.emulateMedia({ media: 'print' }); const x = await lit(page); assert.strictEqual(x.veiled.length, 0); assert.strictEqual(x.lines, 1); assert.strictEqual(x.faint, 1); assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('.wires .path')).display), 'none'); await page.emulateMedia({ media: null }); await shows(page, a.id);
    await goTab(h, page, 'nyomtat'); assert(await page.locator('.cab .wire').count() > 40); assert.strictEqual(await page.locator('.focus, .hi, .wires .path').count(), 0);
  });
  await t('áramút, telefon: villás sínnél a fogadó és a saját villa erős; félig bekötött készüléknél a meglévő rész látszik', PHONE, 'lakas1f', async (h, page) => {
    const d = await page.evaluate(() => { const k = 'et.p.' + location.hash.split('/')[2], p = JSON.parse(localStorage.getItem(k)); p.wires = []; ET.allDevices(p).forEach(x => { x.feed = null; }); const fi = ET.rcds(p)[0], b = ET.addBar(p, ET.suggestBar(p, '1P', fi.id)).bar, m = ET.barMap(p)[0].tines.filter(x => x.state === 'on' && x.dev !== fi.id); localStorage.setItem(k, JSON.stringify(p)); return { bar: b.id, on: m.map(x => [x.i, x.dev]), other: ET.rcds(p).find(x => x !== fi && !m.some(y => y.dev === x.id)).id }; });
    await page.reload(); await page.waitForSelector('.dev'); const [, last] = d.on[d.on.length - 1]; await h.tap(last); const x = await lit(page); assert(x.focus && x.wires.length === 0);
    const tines = await page.$$eval('.comb-g .tine', e => e.filter(y => getComputedStyle(y).opacity === '1').map(y => +y.dataset.tine)), way = await page.evaluate(id => ET.pathOf(JSON.parse(localStorage.getItem('et.p.' + location.hash.split('/')[2])), id).tines, last); assert.deepStrictEqual(tines, way[d.bar]); assert(tines.length >= 2); await h.close(); await plain(page);
    await h.tap(d.other); await plain(page); await h.close();
  });

  // ---------- Minden készüléktípus ----------
  // A katalógus összes típusa, a kivitelekkel együtt; új típusnál magától bővül
  const EACH = page => page.evaluate(() => Object.keys(ET.TYPES).map(k => [k, {}]).concat([['fokapcsolo', { style: 'forgókaros' }], ['idokapcsolo', { kind: 'analóg' }]]));
  await t('3D, telefon: a katalógus minden készüléktípusának van 3D modellje: képe van a szekrényben és forgatható', PHONE, 'haz3f', async (h, page) => {
    const list = await EACH(page); assert(list.length > 20); assert.deepStrictEqual(await page.evaluate(() => Object.keys(ET.TYPES).filter(k => !View3D.has(k))), [], 'nincs 3D modellje'); await kindPlan(page, list, 24);
    for (const [k] of list) (await pics(page, k)).forEach(x => assert(x && x.fits && x.colors > 8, k)); assert.strictEqual(await page.locator('.cab .dev:not(.d3)').count(), 0);
    const plan = (await h.rows()).flat(); for (const type of new Set(list.map(x => x[0]))) { await h.tap(plan.find(d => d.type === type).id); await h.press(page.locator('[data-act="rotate3d"]')); await page.waitForFunction(() => { const c = document.querySelector('.v3-dlg canvas'); return c && c.width && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(Boolean); }); await h.press(page.locator('.v3-dlg [data-v3="close"]')); await h.close(); }
    const st = await page.evaluate(() => View3D.stat); assert.strictEqual(st.contexts, 1); assert(!st.full);
  });

  await t('3D, WebGL nélkül: minden készüléktípusnál a 2D rajz látszik, a 3D gombok nem', PHONE, 'haz3f', async (h, page) => {
    const list = await EACH(page); await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k) { return /webgl/.test(k) ? null : g.apply(this, arguments); }; });
    await kindPlan(page, list, 24); const none = async () => assert.strictEqual(await page.locator('.v3, .d3, .v3at, .v3sw, [data-act="fi3d"], [data-act="rotate3d"]').count(), 0); await none();
    const plan = (await h.rows()).flat(), shown = await page.$$eval('.cab .dev', x => x.map(d => [...d.querySelectorAll('.face, .tb .top, .bar')].filter(e => e.offsetHeight > 20 && getComputedStyle(e).opacity === '1').length)); assert.strictEqual(shown.length, plan.length); assert(shown.every(Boolean));
    for (const type of new Set(list.map(x => x[0]))) { assert(plan.some(d => d.type === type)); await h.tap(plan.find(d => d.type === type).id); await none(); await h.close(); }
  });

  await t('3D, telefon: 60 vegyes készüléknél készülékfajtánként egy kép készül; a görgetés és az újrarajzolás nem számol újat', PHONE, 'haz3f', async (h, page) => {
    const list = await EACH(page); await kindPlan(page, list.concat(list.slice(0, 60)).slice(0, 30), 24); const n = await page.locator('.cab .dev').count(), st = () => page.evaluate(() => ({ ...View3D.stat, first: 0 })), a = await st(); assert(n >= 60, String(n)); assert.strictEqual(await page.locator('.cab .dev .v3').count(), n); assert.strictEqual(a.contexts, 1); assert(a.draws <= list.length + 1, JSON.stringify(a));
    await page.evaluate(async () => { const w = document.querySelector('.cab-wrap'); for (let i = 0; i < 20; i++) { w.scrollLeft += 40; scrollBy(0, 60); await new Promise(requestAnimationFrame); } }); await h.press(page.locator('[data-act="wires"]')); await h.press(page.locator('[data-act="wires"]')); assert.deepStrictEqual(await st(), a);
  });

  // ---- Kis szekrényrajz és áttekintő ----
  await t('áttekintő, telefon: a kis rajzra koppintva oda ugrik, a keret és a felirat követi; a tervek listájában is ott a kis rajz, régi mentésnél is', PHONE, 'haz3f', async (h, page) => {
    const map = page.locator('.nav-map'), label = () => page.locator('.nav-tx b').innerText(), before = await h.rows(), b = await map.boundingBox();
    const jump = async (x, y) => { const m = await map.boundingBox(); await page.touchscreen.tap(m.x + m.width * x, m.y + m.height * y); await page.waitForTimeout(80); };
    assert(b.width >= 44 && b.height >= 44); await jump(.9, .9); assert.match(await label(), /4\. sor/); assert(await page.evaluate(() => scrollY > 100 && document.querySelector('.cab-wrap').scrollLeft > 100));
    const seen = await page.evaluate(() => { const r = [...document.querySelectorAll('.cab .rail')][3].getBoundingClientRect(); return r.top > document.querySelector('.cab-nav').getBoundingClientRect().bottom - 1 && r.bottom <= document.querySelector('.tabbar').getBoundingClientRect().top + 1; }); assert(seen, 'a 4. sor nem látszik');
    await jump(.1, .1); assert.match(await label(), /^1/); assert.deepStrictEqual(await h.rows(), before); assert(!(await h.open()));
    await page.evaluate(() => { const x = JSON.parse(localStorage.getItem('et.index')); x.forEach(p => { delete p.mini; }); localStorage.setItem('et.index', JSON.stringify(x)); location.hash = '#/'; }); await page.reload(); await page.waitForSelector('.pitem'); assert.strictEqual(await page.locator('.pitem .mini').count(), 1); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });

  // ---- Koppintás két és három ujjal ----
  for (const [label, device] of [['telefon', PHONE], ['iPad', IPAD], ['fekvő iPad', { viewport: { width: 1194, height: 834 }, hasTouch: true, isMobile: true }]]) await t('ujjas visszavonás, szekrény, ' + label + ': két ujjal koppintva visszavon, hárommal újra; nem köt, nem nyit meg és nem mozdít semmit; nagyítás, toll és tenyér nem váltja ki', device, 'lakas1f', async (h, page) => {
    const c = await pencil(page), f = await finger(page), ids = await h.ids(), [a, b] = ids[0], said = () => page.locator('#toast').innerText();
    const tap = async (pts, by = 0, wait = 60, click = true) => { for (const [i, p] of pts.entries()) await c.down('ujj' + i, p); if (by) for (const [i, p] of pts.entries()) await c.to('ujj' + i, [p[0] + (i % 2 ? by : -by), p[1]], 2); await c.wait(wait); for (const i of pts.keys()) await c.up('ujj' + i, click); await h.settle(); };
    const none = async why => { assert(!await h.open(), why); assert.strictEqual(await page.locator('.wiring-bar, .grab-layer, .pull-wires, .dragging, .pt.src, .armed').count(), 0, why); };
    await f.hold(await f.at(a)); await f.to(await f.at(b, 0.9)); await f.up(); const moved = await h.ids(); assert.deepStrictEqual(moved[0].slice(0, 2), [b, a]); await page.keyboard.press('Escape'); await h.settle();
    const two = async () => [await devAt(page, ids[0][2]), await devAt(page, ids[1][0])], P = await two(); await tap(P, 5); assert.deepStrictEqual(await h.ids(), ids); assert.strictEqual(await said(), 'Visszavonva'); await none('visszavonás'); await tap([...P, await devAt(page, ids[1][1])]); assert.deepStrictEqual(await h.ids(), moved); assert.strictEqual(await said(), 'Újra végrehajtva'); await none('újra');
    /* nem koppintás: kattintást a böngésző sem küld */ await tap(P, 15, 60, false); assert.deepStrictEqual(await h.ids(), moved, 'nagyítás'); await tap(P, 0, 330, false); assert.deepStrictEqual(await h.ids(), moved, 'hosszú'); await c.down('toll', [3, 300]); await c.up('toll', false); await tap(P); assert.deepStrictEqual(await h.ids(), moved, 'toll után'); await c.rest(); await none('kimaradt');
    // a kijelölt pontról kezdett kötés eldobódik
    const wires = async () => (await planOf(page)).wires.length, w = await wires(); await page.evaluate(() => scrollBy(0, 100)); /* a kötés sávja ne takarja a pontot */ const Q = (await two())[0], pt = await page.locator('.dev[data-id="' + ids[1][0] + '"] .pt[data-side="bottom"]').first().boundingBox(), at = [pt.x + pt.width / 2, pt.y + pt.height / 2]; await c.tap('ujj', at); await h.settle(); assert.strictEqual(await page.locator('.pt.src').count() > 0, true); await tap([at, Q], 6); assert.strictEqual(await wires(), w); assert.deepStrictEqual(await h.ids(), ids); assert.strictEqual(await page.locator('.grab-layer, .pull-wires, .pull-got').count(), 0); assert(await undoOff(page));
  });

  await browser.close();
  if (only.length && !seen) { console.error('Nincs ilyen nevű teszt: ' + only.join(', ')); process.exit(1); }
  console.log(n + ' képernyőteszt rendben' + (parts > 1 ? ' (' + part + '/' + parts + '. rész, összesen ' + seen + ' teszt).' : '.'));
})().catch(e => { console.error(e); process.exit(1); });
