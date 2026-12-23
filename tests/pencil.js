// Toll és tenyér: az iPad Safari eseményei a valódi sorrendben (pointer, majd touch, a végén kattintás), mesterségesen küldve
// Minden érintésnek neve van ('toll' a tollé, bármi más ujj vagy tenyér). A kattintás akkor is elmegy, ha a program letiltotta: így is csak egyszer számíthat
async function pencil(page) {
  await page.evaluate(() => {
    const live = {}; let n = 10;
    const ptr = (type, c, x, y, up) => { const el = c.el.isConnected ? c.el : document.elementFromPoint(x, y) || document.body; el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: type !== 'pointercancel', composed: true, pointerId: c.id, pointerType: c.pen ? 'pen' : 'touch', isPrimary: true, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: up ? 0 : 1, pressure: up ? 0 : .5 })); };
    const touch = c => { const t = new Touch({ identifier: c.id + 100, target: c.el, clientX: c.x, clientY: c.y, pageX: c.x + scrollX, pageY: c.y + scrollY }); if (window.noTouchType !== true) Object.defineProperty(t, 'touchType', { value: c.pen ? 'stylus' : 'direct' }); return t; };
    const tch = (type, c) => { const all = Object.values(live).map(touch), e = new TouchEvent(type, { bubbles: true, cancelable: type !== 'touchcancel', composed: true, touches: all, targetTouches: all.filter(t => t.target === c.el), changedTouches: [touch(c)] }); c.el.dispatchEvent(e); return e.defaultPrevented; };
    window.pencil = {
      down(name, x, y) { const c = live[name] = { id: n++, pen: name === 'toll', el: document.elementFromPoint(x, y), x, y }; if (c.pen) ptr('pointerover', c, x, y, true); ptr('pointerdown', c, x, y); c.stop = tch('touchstart', c); return c.stop; },
      move(name, x, y) { const c = live[name]; c.x = x; c.y = y; ptr('pointermove', c, x, y); return tch('touchmove', c); },
      up(name, click = true) { const c = live[name]; delete live[name]; ptr('pointerup', c, c.x, c.y, true); const stop = tch('touchend', c); if (click) (document.elementFromPoint(c.x, c.y) || document.body).dispatchEvent(new PointerEvent('click', { bubbles: true, cancelable: true, composed: true, detail: 1, clientX: c.x, clientY: c.y, pointerId: c.id, pointerType: c.pen ? 'pen' : 'touch' })); return stop; },
      hover(x, y) { ptr('pointermove', { id: 9, pen: true, el: document.elementFromPoint(x, y) }, x, y, true); }, // lebegő toll
      cancel(name) { const c = live[name]; delete live[name]; ptr('pointercancel', c, c.x, c.y, true); tch('touchcancel', c); }
    };
  });
  const wait = ms => page.waitForTimeout(ms), at = {}, call = (f, ...a) => page.evaluate(([f, a]) => window.pencil[f](...a), [f, a]);
  const c = {
    wait, frame: () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))),
    down: async (name, p) => { at[name] = p; return call('down', name, ...p); },
    to: async (name, p, steps = 8) => { const a = at[name]; let r; for (let i = 1; i <= steps; i++) { r = await call('move', name, a[0] + (p[0] - a[0]) * i / steps, a[1] + (p[1] - a[1]) * i / steps); await wait(8); } at[name] = p; await c.frame(); return r; },
    up: async (name, click) => { const r = await call('up', name, click); await wait(40); return r; },
    cancel: async name => { await call('cancel', name); await wait(40); },
    tap: async (name, p) => { await c.down(name, p); await c.up(name); },
    hover: p => call('hover', ...p),
    rest: () => wait(600) // a toll felemelése után ennyivel az ujj megint ujj
  };
  return c;
}
module.exports = pencil;
