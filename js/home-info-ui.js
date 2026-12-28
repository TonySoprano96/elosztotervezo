/* Lakástervező – hosszú nyomásra felugró kis ablak: milyen vezeték, honnan hová, be van-e kötve. A tartalma: js/home-info.js. Minden CSS-osztálya hn- kezdetű.
   Szilveszter, 2026-12-28. Működik a körgombokon és a listákban, a doboz erein, az alaprajzon és 3D-ben a szerelvényen, dobozon, csövön, körszámon és a cső feliratán; tollal, ujjal, egérrel.

   A rövid koppintás nem változik. HOLD ms nyugalom után jön; ha utána elhúzza az ujját, eltűnik, és a húzás a szokásos; ha ott emeli fel, a nyomásból nem lesz sem koppintás, sem húzás, sem letétel.
   Felemelés után az ablak marad, és a kör útja kiemelkedik; a következő érintésre mindkettő eltűnik. Semmit nem ment a tervbe. */
(function (root) {
  'use strict';
  var ET = root.ET, H = null, ui = null, HC = null, HOLD = 500, SLOP = 8, EAT = 700;
  var press = null, shown = null, eat = 0, lit = null; // press: { id, x, y, timer, what, place, open: látszik-e már }; shown: az ablak eleme; eat: eddig nyeli el a kattintást; lit: { id, was: az előző kiemelés }

  function esc(s) { return ui.esc(s); }
  function inside(e, x, y, more) { var b = e.getBoundingClientRect(), v = getComputedStyle(e); return b.width > 0 && v.visibility !== 'hidden' && v.opacity !== '0' && x >= b.left - more && x <= b.right + more && y >= b.top - more && y <= b.bottom + more; }
  function hit(box, sel, x, y) { return Array.prototype.filter.call(box.querySelectorAll(sel), function (e) { return inside(e, x, y, 4); })[0] || null; }
  function ringOf(id) { var f = ET.fittingById(ui.plan().home, id); return f && f.circuit ? { ring: f.circuit } : { fit: id }; }
  // Mi van az ujj alatt: { place: 'terv' | '3d' | 'lap', what: az ET.infoOf kérdése }, vagy null
  function under(e) {
    var t = e.target, p = ui.plan(), x = e.clientX, y = e.clientY, m, el, id, s; if (!p || !p.home || !t.closest || t.closest('input, select, textarea, .hn-pop')) return null;
    if ((el = t.closest('#app .home-plan'))) { m = hit(el, '.hc-mark[data-ft], .hp-tag[data-pipe]', x, y); m = m ? m.hasAttribute('data-ft') ? ringOf(m.getAttribute('data-ft')) : { pipe: m.getAttribute('data-pipe') } : H.infoAt(el, x, y, e.pointerType === 'touch'); return m && { place: 'terv', what: m }; }
    if ((el = t.closest('.h3-view'))) { m = hit(el, '.h3-kor[data-ft], .h3-bore[data-id]', x, y); m = m ? m.hasAttribute('data-ft') ? ringOf(m.getAttribute('data-ft')) : { pipe: m.getAttribute('data-id') } : t.tagName === 'CANVAS' ? root.Home3DEdit.info(x, y) : null; return m && { place: '3d', what: m }; }
    if (!t.closest('#sheet, #app .hm, #app .ctable')) return null; el = t.closest('[data-end], [data-ft], [data-pipe], [data-id]'); if (!el) return null; s = ui.sheet();
    if ((id = el.getAttribute('data-end'))) return s && s.ft ? { place: 'lap', what: { end: id, fit: s.ft } } : null;
    id = el.getAttribute('data-ft') || el.getAttribute('data-pipe') || el.getAttribute('data-id'); if (!id) return null;
    m = ET.homeRings(p).some(function (c) { return c.dev.id === id; }) ? { ring: id } : ET.fittingById(p.home, id) ? { fit: id } : (p.home.pipes || []).some(function (c) { return c.id === id; }) ? { pipe: id } : ET.pullById(p.home, id) ? { pull: id } : null; return m && { place: 'lap', what: m };
  }

  // ---- Az ablak ----
  function core(r) { return '<span class="hn-core"><i class="hv-dot hv-' + (/^L/.test(r) ? 'L' : r) + '" aria-hidden="true"></i>' + esc(ET.coreWord(r)) + '</span>'; }
  function html(o, R) {
    return '<h3>' + esc(o.title) + '</h3>' + (o.sub ? '<p class="hn-sub">' + esc(o.sub) + '</p>' : '') + (o.say ? '<p class="hn-say ' + (o.ok ? 'ok' : o.ok === false ? 'no' : 'so') + '">' + (o.ok === null ? '' : ui.ic(o.ok ? 'check' : 'alert', 'sm')) + '<b>' + esc(o.say) + '</b></p>' : '') + (o.miss.length ? '<ul>' + o.miss.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '') +
      '<dl>' + o.rows.map(function (r) { return '<div><dt>' + esc(r.k) + '</dt><dd>' + (r.ring && R.by[r.ring] ? HC.badge(R.by[r.ring]) + ' ' : '') + (r.v ? esc(r.v) : '') + (r.roles && r.roles.length ? '<span class="hn-cores">' + r.roles.map(core).join('') + '</span>' : '') + '</dd></div>'; }).join('') + '</dl>';
  }
  function place(el, x, y) {
    var w = el.offsetWidth, h = el.offsetHeight, W = innerWidth, V = innerHeight, l = Math.max(8, Math.min(W - w - 8, x - w / 2)), t = y - h - 28;
    if (t < 8) { t = y + 28; if (t + h > V - 8) { t = Math.max(8, Math.min(V - h - 8, y - h / 2)); l = x - w - 32 >= 8 ? x - w - 32 : x + 32 + w <= W - 8 ? x + 32 : l; } } // felül, alul, végül az ujj mellett
    el.style.left = Math.round(l) + 'px'; el.style.top = Math.round(t) + 'px';
  }
  function open(q) {
    var p = ui.plan(), R = HC.calc(p), o = ET.infoOf(p, q.what, R), el, dlg = document.getElementById('sheet'); if (!o) return false;
    el = shown = document.createElement('div'); el.className = 'hn-pop'; el.setAttribute('role', 'status'); el.innerHTML = html(o, R); el.ring = o.ring;
    // a telefonon mindent eltakaró lap fölé is
    if (el.showPopover) { el.setAttribute('popover', 'manual'); document.body.appendChild(el); try { el.showPopover(); } catch (er) { /* a lap fölött marad a sima elem */ } } else (dlg.open && dlg.matches(':modal') ? dlg : document.body).appendChild(el);
    place(el, q.x, q.y); if (navigator.vibrate) { try { navigator.vibrate(15); } catch (er) { /* nem kritikus */ } } return true;
  }
  function shut() { if (shown) { shown.remove(); shown = null; } }
  function glow(id) { if (!id || HC.glow() === id) return; lit = { id: id, was: HC.glow() }; HC.glow(id); }
  function dim() { var l = lit; lit = null; if (l && ui.plan() && HC.glow() === l.id) HC.glow(l.was); } // amit közben ő emelt ki, az marad
  function later() { if (lit) setTimeout(dim, 60); } // a koppintás előbb célba ér, a rajz csak utána frissül
  function off() { if (press) clearTimeout(press.timer); press = null; }

  // ---- A nyomás ----
  function fire() { var q = press; if (!q) return; q.timer = null; q.open = open(q); if (!q.open) press = null; }
  // A felemelés: a megkezdett mozdulat nyom nélkül eldobódik
  function release(q) { eat = performance.now() + EAT; if (q.place === 'terv') H.abort(); else if (q.place === '3d') root.Home3D.rest(); var id = shown && shown.ring; setTimeout(function () { if (shown) glow(id); }, 0); }
  function listen() {
    function on(n, fn, o) { window.addEventListener(n, fn, o || true); }
    on('pointerdown', function (e) {
      var had = shown, own = had && had.contains(e.target), u; eat = 0; if (press) { off(); shut(); later(); return; } shut(); if (own) { eat = performance.now() + EAT; e.stopPropagation(); later(); return; }
      if (e.button > 0 || e.isPrimary === false && e.pointerType === 'touch') return; u = under(e); if (!u) return; press = { id: e.pointerId, x: e.clientX, y: e.clientY, what: u.what, place: u.place, open: false, timer: setTimeout(fire, HOLD) };
    });
    on('pointermove', function (e) { if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) { off(); shut(); } });
    on('pointerup', function (e) { var q = press; if (q && e.pointerId === q.id) { off(); if (q.open) release(q); } later2(e); });
    on('pointercancel', function (e) { if (press && e.pointerId === press.id) { off(); shut(); } });
    function later2() { if (lit && !shown) later(); }
    on('touchend', function (e) { if (performance.now() < eat && e.cancelable) e.preventDefault(); }, { capture: true, passive: false });
    on('click', function (e) { if (performance.now() < eat) { eat = 0; e.stopImmediatePropagation(); e.preventDefault(); } });
    on('contextmenu', function (e) { if (press || shown) e.preventDefault(); });
    on('keydown', function (e) { if (!shown) return; if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); } off(); shut(); later(); });
    function end() { off(); shut(); later(); } on('wheel', function () { if (shown) end(); }, { capture: true, passive: true }); on('resize', end); on('hashchange', end); on('blur', function (e) { if (e.target === window) end(); }); document.addEventListener('visibilitychange', function () { if (document.hidden) end(); });
  }

  root.HomeInfo = { init: function (kit) { H = kit; ui = H.ui; HC = root.HomeCircuits; listen(); } };
})(window);
