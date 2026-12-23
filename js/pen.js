/* Toll, ujj és tenyér megkülönböztetése (iPad, Apple Pencil).
   A toll egy érintése kétszer jön: pointer eseményként (pointerType: 'pen'), majd touch eseményként (touchType: 'stylus'). A mozdulatot a pointer
   események viszik; a touch pár csak arra kell, hogy a böngésző közben ne görgessen, ne nagyítson, és ne küldjön kattintást.
   Tenyér: minden nem toll érintés, amely a toll lent léte alatt a képernyőn van, vagy a toll felemelése után PALM_MS-en belül érkezik; a felemeléséig
   az marad. Toll nélkül semmi nem tenyér. A szűrés csak azokon az oldalakon él, amelyek kérik (Pen.use), máshol az események változatlanok.
   Két vagy három ujjal koppintva az oldal tap műveletét hívja (visszavonás, újra). */
(function () {
  'use strict';
  var PALM_MS = 500, CLICK_MS = 700, CLICK_NEAR = 25, TAP_MS = 300, TAP_SLOP = 10;
  var on = false, upAt = -Infinity, at = null, own = null, touchId = null, tipHeld = false; // a toll: lent van-e, mikor emelték fel, hol van, melyik oldal kezeli, a touch párja, az oldal lebegő billentyűin ért-e le
  var ptrs = {}, fingers = {}; // a képernyőn lévő nem toll érintések: { palm, mute }, pointerId és Touch.identifier szerint
  var ghosts = []; // ezeken a helyeken a hamarosan érkező kattintás már kezelt tollkoppintásé vagy tenyéré
  var pages = []; // az oldalak, amelyek a szűrést kérik; egyszerre legfeljebb egy látszik
  // A több ujjal koppintás: { o: az oldal, t: az első ujj ideje, at: az ujjak kezdőhelye, n: hány ujj, up: volt-e már felemelés, bad: ez már nem koppintás }
  var tap = null;
  function page() { return pages.filter(function (o) { return o.active(); })[0] || null; }

  function penStart(e, p) {
    var o = page(); on = true; tipHeld = !!(o && o.holds && o.holds(e.target)); own = o && (o.owns(e.target) || o.holds && o.holds(e.target)) ? o : null; at = { x: p.clientX, y: p.clientY };
    [ptrs, fingers].forEach(function (m) { Object.keys(m).forEach(function (k) { m[k].palm = true; }); }); // ami már lent volt, az a tenyér
    ghosts = ghosts.filter(function (g) { return g.palm; }); tap = null;
  }
  function penEnd(time) { on = false; upAt = time; }
  // Az imént tollal megnyitott billentyűkre rögtön jöhet az ujj is; ha a toll már azokon járt, ott is tenyér. Az eszközsáv gombjaira a felemelt toll után is
  function late(e) { var o = page(); if (!on && o && o.frees && o.frees(e.target)) return false; return on || e.timeStamp - upAt < PALM_MS && !(o && o.holds && !tipHeld && o.holds(e.target)); }
  function muted(f) { if (f && f.palm && page()) f.mute = true; return !!f && !!f.mute; }
  function ghost(p, e, palm) { ghosts.push({ x: p.clientX, y: p.clientY, t: e.timeStamp, palm: palm }); }
  function swallow(e) { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); }
  function isPen(t) { return t.touchType === 'stylus' || t.identifier === touchId; }
  function list(l) { return Array.prototype.slice.call(l); }

  /* A két (három) ujj TAP_MS-en belül leér és fel is emelkedik, egyik sem mozdul TAP_SLOP-nál többet, és mind az oldal saját rajzán van.
     Csak a valódi ujj számít; az eseményt a rajz is megkapja, ezért az első ujjal elkezdett mozdulatot a második ujj ugyanúgy eldobja, mint nagyításkor. */
  function tapTrack(e, fs) {
    var type = e.type, changed = list(e.changedTouches), o = page(), done;
    function has(l, id) { return l.some(function (t) { return t.identifier === id; }); }
    if (type === 'touchstart') {
      if (tap && !Object.keys(tap.at).some(function (id) { return has(list(e.touches), Number(id)); })) tap = null; // a vége nem ért ide
      if (!fs.length) return;
      if (!tap) { tap = { o: o, t: e.timeStamp, at: {}, n: 0, up: false, bad: !o || !o.tap || !fs.every(function (f) { return has(changed, f.identifier); }) }; if (!tap.bad && o.tapStart) o.tapStart(); }
      fs.forEach(function (f) { if (!has(changed, f.identifier)) return; tap.at[f.identifier] = { x: f.clientX, y: f.clientY }; if (++tap.n > 3 || tap.up || tap.o !== o || !o || !o.owns(f.target)) tap.bad = true; });
      return;
    }
    if (!tap) return; if (type === 'touchcancel' || e.timeStamp - tap.t > TAP_MS) tap.bad = true;
    changed.forEach(function (t) { var a = tap.at[t.identifier]; if (a && Math.hypot(t.clientX - a.x, t.clientY - a.y) > TAP_SLOP) tap.bad = true; });
    if (type === 'touchmove') return;
    tap.up = true; if (!tap.bad && tap.n > 1) { if (e.cancelable) e.preventDefault(); changed.forEach(function (t) { ghost(t, e, false); }); } // ne jöjjön kattintás
    if (fs.length) return; done = tap; tap = null; if (!done.bad && done.n > 1) done.o.tap(done.n);
  }

  function onPointer(e) {
    var type = e.type, end = type === 'pointerup' || type === 'pointercancel', f;
    if (e.pointerType === 'pen') {
      if (type === 'pointerdown') { touchId = null; penStart(e, e); return; }
      if (!on) return;
      at = { x: e.clientX, y: e.clientY };
      if (end) { penEnd(e.timeStamp); if (own) ghost(e, e, false); } else if (!e.buttons) penEnd(e.timeStamp); // a felemelés jelzése elveszett, a toll már csak lebeg
      return;
    }
    if (type === 'pointerdown') {
      if (e.pointerType === 'touch') ptrs[e.pointerId] = { palm: late(e) };
      if (!muted(ptrs[e.pointerId])) { ghosts = []; return; }
    }
    f = ptrs[e.pointerId]; if (!f) return;
    if (end) delete ptrs[e.pointerId];
    if (!muted(f)) return;
    if (type === 'pointerup') ghost(e, e, true); // a touchend nem mindig ér ide: közben kicserélődhetett az elem
    swallow(e);
  }
  function onTouch(e) {
    var type = e.type, changed = list(e.changedTouches), end = type === 'touchend' || type === 'touchcancel', skip;
    if (type === 'touchstart') {
      var live = {}; list(e.touches).forEach(function (t) { live[t.identifier] = true; });
      // az eltűnt elemen kezdett érintés vége nem ér ide
      Object.keys(fingers).forEach(function (k) { if (!live[k]) delete fingers[k]; });
      if (on && touchId !== null && !live[touchId]) penEnd(e.timeStamp);
      changed.forEach(function (t) {
        // ahol a böngésző nem adja meg a touchType-ot (Android), ott a toll helyén érkező érintés a tollé
        if (t.touchType === 'stylus' || (t.touchType === undefined && on && touchId === null && Math.max(Math.abs(t.clientX - at.x), Math.abs(t.clientY - at.y)) <= 3)) { if (!on) penStart(e, t); touchId = t.identifier; }
      });
      changed.forEach(function (t) { if (!isPen(t)) fingers[t.identifier] = { palm: late(e) }; });
    }
    // a toll megszakítását az oldal is megkapja, a tenyérét nem
    skip = changed.length && changed.every(function (t) { return isPen(t) ? own && type !== 'touchcancel' : muted(fingers[t.identifier]); });
    if (end) changed.forEach(function (t) {
      if (isPen(t)) { penEnd(e.timeStamp); touchId = null; if (own) ghost(t, e, false); return; }
      if (muted(fingers[t.identifier])) ghost(t, e, true);
      delete fingers[t.identifier];
    });
    if (skip) swallow(e); else tapTrack(e, window.Pen.fingers(e.touches));
  }
  function onClick(e) {
    ghosts = ghosts.filter(function (g) { return e.timeStamp - g.t < CLICK_MS; });
    if (ghosts.some(function (g) { return !(g.palm && e.pointerType === 'pen') && Math.max(Math.abs(g.x - e.clientX), Math.abs(g.y - e.clientY)) <= CLICK_NEAR; })) swallow(e);
  }
  function lost() { tap = null; if (on) penEnd(performance.now()); }

  // A window elfogó szakasza minden más figyelőt megelőz
  ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (n) { window.addEventListener(n, onPointer, true); });
  ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(function (n) { window.addEventListener(n, onTouch, { capture: true, passive: false }); });
  window.addEventListener('click', onClick, true);
  window.addEventListener('blur', function (e) { if (e.target === window) lost(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) lost(); });

  window.Pen = {
    // o.active(): szűrjön-e most; o.owns(elem): az innen induló tollmozdulatot az oldal maga kezeli (nincs görgetés és kattintás);
    // o.holds(elem): ugyanez a rajzon kívül, csak a tollra (a több ujjal koppintásra nem);
    // o.frees(elem): ide az ujj a toll felemelése után rögtön koppinthat (eszközsáv);
    // o.tap(n): két vagy három ujjal koppintottak ugyanitt; o.tapStart(): leért az első ujj, amelyből ez még lehet
    use: function (o) { pages.push(o); return o; },
    down: function () { return on; },
    owned: function (o) { return on && own === o; }, // a lent lévő tollat az o oldal kezeli-e
    // Egy TouchList valódi ujjai: toll és tenyér nélkül
    fingers: function (l) { return list(l).filter(function (t) { return !isPen(t) && !muted(fingers[t.identifier]); }); }
  };
})();
