/* Elosztószekrény-tervező – képernyők és kezelés.
   Egyszerű felépítés: minden változás után az egész képernyő újrarajzolódik a terv adataiból. */
(function () {
  'use strict';
  var ET = window.ET, V3 = window.View3D, U = ET.util, num = U.num, fmt = ET.fmt;
  /* Befogadó program (a vállalatirányítási app), ha abban fut: window.ET_HOST; önállóan nincs, és semmi nem változik.
       saved(id), removed(id), settingsSaved(): a böngészőbe mentés, törlés után; created(p): új terv, az első mentés előtt
       head(), note(), badge(id), menu(id), bom(p): kész HTML a kezdőlap tetejére, aljára, egy terv sorába, menüjébe és az Anyag lapra
       act(név, elem): a saját gombjai, igaz, ha kezelte; removeText: a törlés kérdése; ready(api): indulás előtt, api: lent, az indulásnál
     Elhagyható:
       part: melyik résszel induljon, 'lakas' (alaprajz és nyomvonal) | 'szekreny' (elosztószekrény) | 'dokumentacio' (a kész tervdokumentáció); nélküle nincsenek részek, minden fül látszik
       exit(): kész HTML a dokumentáció eszköztárába, kilépés a befogadóba; known(id): { customer, address }, megnyitáskor csak az üres mezőbe kerül; fixed: rögzített beállítások, pl. { vat: 0 }; prices(): a saját eladási árak az Anyag laphoz és a táblázathoz (ET.bom own)
       finish(id): a „Terv kész” után vissza a befogadóba, a következő lépéshez; csak ezzel (és part mellett) van „Terv kész” gomb. A terv jele: p.done, js/core.js, ET.partDone */
  var HOST = window.ET_HOST || null;
  function hostPrices() { return HOST && HOST.prices ? HOST.prices() : null; }
  function hostHtml(name, x) { return HOST && HOST[name] ? HOST[name](x) : ''; }

  // ---------- Tárolás a böngészőben ----------
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) {
      try { localStorage.setItem(k, JSON.stringify(v)); return true; }
      catch (e) { toast('Nem sikerült menteni a böngészőbe. Mentsd a tervet fájlba!'); return false; }
    },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* nincs teendő */ } }
  };

  function readSettings(saved) { var s = ET.mergeSettings(saved); if (HOST && HOST.fixed) Object.assign(s, HOST.fixed); return s; }
  var settings = readSettings(LS.get('et.settings'));
  var index = LS.get('et.index', []), lastTab = LS.get('et.tabs', {}) || {}; // lastTab: tervenként az utoljára nyitott lap, a kezdőoldalról ott folytatódik
  var P = null, hist = [], fut = [], sel = null, sheet = null, view = { name: 'home' };
  var wiresOn = LS.get('et.wires', true) !== false; // vezetékek a rajzon: a nézet beállítása, nem a tervé
  var fi3d = LS.get('et.fi3d', true) !== false; // a készülékek 3D képe a rajzon; ez is csak nézet
  var coresOn = LS.get('et.cores', false) === true; // a körök kábelének N és PE ere a rajzon; alapból nem látszik, ez is csak nézet
  // Kötés a rajzon. src: a kijelölt pont ({ dev, pt }) vagy null; hold: a kiindulás az összekötés után is megmarad; done: az utolsó összekötés
  // ({ a: a kiindulás, b }), amíg másba nem kezd; wire: a kijelölt vezeték ({ a, b }) vagy null, linked: két már összekötött pont megnyomása jelölte ki,
  // tap: a vezeték megnyomásának helye és a közeli vezetékek. A tervben nem tárolódik, fül- vagy tervváltáskor megszűnik.
  function noWiring() { return { src: null, hold: false, done: null, wire: null, linked: false, tap: null }; }
  var wiring = noWiring();
  // Az Ellenőrzés lapról megmutatott pont: { dev, pt (üres: csak a készülék), jump: a következő kirajzolás görgessen oda }
  var aim = null;
  var grab = null; // ujjal vagy tollal megfogott készülék
  var stroke = null; // a toll mostani mozdulata a rajzon
  var railOn = LS.get('et.rail', null); // a főmenü ikonsávként: true, false, vagy null, amíg a felhasználó nem választott
  var mouseDrag = !(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  var app = document.getElementById('app');
  var dlg = document.getElementById('sheet');

  // Alanyi adómentesnél nincs nettó és bruttó, csak ár
  function netto(w) { return num(settings.vat, 0) ? 'Nettó ' + w : w.charAt(0).toUpperCase() + w.slice(1); }
  function saveSettings() { LS.set('et.settings', settings); if (HOST) HOST.settingsSaved(); }

  // ---------- Segédek ----------
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var ICONS = {
    back: '<path d="M15 18l-6-6 6-6"/>', undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>',
    redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>', save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3"/><path d="M8 21v-7h8v7"/>',
    doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7"/>', grid: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18M9 4v16M15 4v16"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>', shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    box: '<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
    file: '<path d="M4 7a2 2 0 012-2h4l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H6a2 2 0 01-2-2z"/>', left: '<path d="M15 18l-6-6 6-6"/>', right: '<path d="M9 18l6-6-6-6"/>', up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>',
    swap: '<path d="M4 8h15l-4-4M20 16H5l4 4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>',
    alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.01"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.01"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    xc: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>', check: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>', pdf: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 13h6M9 17h4"/>',
    sheet: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 3v18"/>', tag: '<path d="M3 12V4h8l10 10-8 8z"/><path d="M7.5 7.5h.01"/>',
    link: '<circle cx="5" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 6h4a3 3 0 013 3v6a3 3 0 003 3"/>',
    fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', help: '<path d="M8.5 9a3.5 3.5 0 116 2.4c-1.3 1-2.5 1.6-2.5 3.1M12 18.5h.01"/>',
    side: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
    bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
    more: '<path d="M12 5h.01M12 12h.01M12 19h.01"/>', print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>', open: '<path d="M4 20h16M12 4v12M7 11l5 5 5-5"/>'
  };
  function ic(n, cls) { return '<svg class="i ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[n] + '</svg>'; }

  // A nyitott ablak mindent eltakar, ezért az üzenet olyankor az ablakon belülre kerül
  var toastT, toastEl = document.getElementById('toast');
  var barNote = ''; // a következő üzenet végére kerül (commitOp)
  function placeToast() { var box = dlg.open ? dlg : document.body; if (toastEl.parentNode !== box) box.appendChild(toastEl); }
  function toast(msg, ms) {
    if (barNote) { msg = (msg ? msg + ' ' : '') + barNote; ms = Math.max(ms || 0, 8000); barNote = ''; }
    placeToast();
    var t = toastEl; t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, ms || 3200);
  }

  function get(obj, path) { return path.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, obj); }
  function setp(obj, path, val) { var ks = path.split(path.indexOf('/') >= 0 ? '/' : '.'), last = ks.pop(); var o = ks.reduce(function (o, k) { return o[k] = o[k] || {}; }, obj); o[last] = val; }

  // ---------- Kis szekrényrajz (Tervek listája, áttekintő) ----------
  // A rajzhoz elég: m: modul soronként, r: soronként [hely, szélesség, fajta]. A tervek listájával együtt mentődik, így a Tervek nem nyit meg minden tervet.
  var MINI = { fokapcsolo: 'sw', atkapcsolo: 'sw', spd: 'spd', fi: 'fi', kombi: 'fi', mcb: 'm', vakfedel: 'v' };
  function miniOf(p) {
    var r = []; for (var i = 0; i < Math.max(p.cabinet.rows, p.rows.length); i++) r.push(ET.rowLayout(p, i).filter(function (x) { return !x.line; }).map(function (x) {
      var d = x.dev, pole = d.type === 'fokapocs' ? d.params.pole : '';
      return [x.col, x.m, pole ? (/^(N|PE)$/.test(pole) ? pole : 'L') : MINI[d.type] || 'x'];
    }));
    return { m: p.cabinet.modules, r: r };
  }
  function miniSVG(q) {
    var U = 10, H = 44, G = 11, E = 9, W = q.m * U + 2 * E, T = q.r.length * (H + G) - G + 2 * E, FILL = { L: '#8E949A', N: '#1D63D8', PE: '#3F9629', spd: '#BFC3C8', v: '#C9CDC8', x: '#D2D6D3' };
    function box(x, y, w, h, c, rx) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + c + '"' + (rx ? ' rx="' + rx + '"' : '') + '/>'; }
    var o = box(0, 0, W, T, '#59636A', 7) + box(3, 3, W - 6, T - 6, '#F4F5F0', 4.5);
    q.r.forEach(function (row, i) {
      var y = E + i * (H + G); o += box(E, y, q.m * U, H, '#2D3338', 1.5) + box(E, y + 18, q.m * U, 8, '#A9B0B4');
      row.forEach(function (d) {
        var x = E + d[0] * U, m = d[1], k = d[2], j; o += box(x + .6, y + 2, m * U - 1.2, H - 4, FILL[k] || '#E6E8E2', 1.2);
        if (k === 'L' || k === 'N' || k === 'PE') o += box(x + .6, y + 24, m * U - 1.2, 18, '#D5D8D3');
        if (k === 'm') { for (j = 0; j < m; j++) o += box(x + j * U + 3, y + 16, 4, 11, '#2A2F33', .8); if (m > 1) o += box(x + 5, y + 20, (m - 1) * U, 2, '#7F8890'); }
        if (k === 'sw') o += box(x + 3, y + 17, Math.max(4, m * U - 6), 9, '#C8281E', 1);
        if (k === 'spd') for (j = 0; j < m; j++) o += box(x + j * U + 3, y + 17, 4, 3, '#1F8A46');
        if (k === 'fi') o += box(x + m * U - 9, y + 16, 5, 11, '#E8861A', .8) + (m > 1 ? box(x + 3, y + 18, (m * U - 14) * .7, 3, '#59636A') : '');
      });
    });
    return '<svg class="mini" viewBox="0 0 ' + W + ' ' + T + '" style="--r:' + W / T + ';--mw:' + W + '" aria-hidden="true">' + o + '</svg>';
  }
  // A régebben mentett listában még nincs benne a rajz
  function miniFor(x) {
    if (!x.mini) { var p = LS.get('et.p.' + x.id); try { x.mini = p && miniOf(ET.normalize(p, settings)); } catch (e) { x.mini = null; } }
    return x.mini ? miniSVG(x.mini) : '';
  }

  // ---------- Terv mentése, visszavonás ----------
  function projSummary(p) {
    var res = ET.analyze(p, settings);
    return {
      id: p.id, title: p.meta.customer || 'Névtelen terv', addr: p.meta.address || '',
      sub: p.meta.supply + ' · ' + p.cabinet.rows + '×' + p.cabinet.modules + ' modul · ' + ET.circuits(p).length + ' kör' + (p.home && p.home.rooms.length ? ' · ' + p.home.rooms.length + ' helyiség' : ''), mini: miniOf(p),
      updated: p.updated, err: res.count.error, warn: res.count.warn, done: { lakas: ET.partDone(p, 'lakas'), szekreny: ET.partDone(p, 'szekreny') }
    };
  }
  function saveProject() {
    P.updated = Date.now();
    LS.set('et.p.' + P.id, P);
    var s = projSummary(P), i = index.findIndex(function (x) { return x.id === P.id; });
    if (i >= 0) index[i] = s; else index.unshift(s);
    index.sort(function (a, b) { return b.updated - a.updated; });
    LS.set('et.index', index);
    if (HOST) HOST.saved(P.id);
  }
  function commit(fn) { commitOp(function (p) { fn(p); return { ok: true }; }); }
  // Elutasítható művelet: ha az eredmény nem ok, a visszavonási előzmények is érintetlenek maradnak
  // typing: gépelés közben ugyanannak a mezőnek a leütései egyetlen visszavonható lépést adnak
  var typingKey = null;
  function commitOp(fn, typing) {
    var before = JSON.stringify(P), was = {}; ET.barProblems(P).forEach(function (x) { was[x.key] = true; });
    var res = fn(P);
    if (!res.ok) return res;
    ET.fitBusbars(P); // a szekrény mérete is változhatott
    window.HomeCircuits.keep(P, before); // a lakás körszínei, a törölt kör vezetéke
    // villás sín: ami a változtatás miatt összeférhetetlen lett, arról mindig szólunk
    var bad = ET.barProblems(P).filter(function (x) { return !was[x.key]; });
    if (bad.length) { barNote = 'Villás sín, kihagyott villa: ' + bad[0].tine.error + (bad.length > 1 ? ' És még ' + (bad.length - 1) + '.' : ''); setTimeout(function () { if (barNote) toast(''); }, 0); }
    if (!typing || typing !== typingKey) { hist.push(before); if (hist.length > 100) hist.shift(); }
    typingKey = typing || null; fut = [];
    if (P.done && canFinish()) { // a lezárt rész a módosítástól újra nyitott, így a „kész” mindig igaz
      var open = ET.reopenChanged(P, JSON.parse(before), work);
      if (open.length) { barNote = (barNote ? barNote + ' ' : '') + open.map(function (k) { return PARTS[k].name; }).join(' és ') + ': újra nyitva, mert módosítottad.'; setTimeout(function () { if (barNote) toast(''); }, 0); }
    }
    saveProject(); scheduleRender();
    return res;
  }
  function undo() { if (window.Home3DEdit && Home3DEdit.back()) return; typingKey = null; if (!hist.length) return; fut.push(JSON.stringify(P)); P = JSON.parse(hist.pop()); saveProject(); if (sel && !ET.find(P, sel)) sel = null; if (sheet && sheet.id && !shown(sheet.id)) closeSheet(); scheduleRender(); toast('Visszavonva'); }
  function redo() { typingKey = null; if (!fut.length) return; hist.push(JSON.stringify(P)); P = JSON.parse(fut.pop()); saveProject(); if (sheet && sheet.id && !shown(sheet.id)) closeSheet(); scheduleRender(); }
  // Két ujjal koppintva visszavonás, hárommal újra
  function tapStep(back) {
    if (!(back ? hist : fut).length) { toast(back ? 'Nincs mit visszavonni.' : 'Nincs mit újra végrehajtani.'); return; }
    if (back) undo(); else { redo(); toast('Újra végrehajtva'); }
  }
  function shown(id) { return ET.find(P, id) || ET.findBar(P, id) || ET.findBusbar(P, id) || HomeUI.find(P, id); }

  function openProject(id) {
    var p = LS.get('et.p.' + id);
    if (!p) return false;
    try { P = ET.normalize(p, settings); } catch (e) { return false; }
    hist = []; fut = []; sel = null; fillKnown(); return true;
  }
  // Amit a befogadó tud a projektről (megrendelő, cím): csak az üresen hagyott mezőbe
  function fillKnown() {
    var x = HOST && HOST.known && HOST.known(P.id), n = 0; if (!x) return;
    ['customer', 'address'].forEach(function (k) { if (x[k] && !String(P.meta[k] || '').trim()) { P.meta[k] = x[k]; n++; } });
    if (n) saveProject();
  }

  // ---------- Útvonalak ----------
  var TABS = [
    { id: 'adatok', name: 'Adatok', icon: 'doc' }, { id: 'lakas', name: 'Lakás', icon: 'home' }, { id: 'szekreny', name: 'Szekrény', icon: 'grid' },
    { id: 'korok', name: 'Körök', icon: 'list' }, { id: 'ellenorzes', name: 'Ellenőrzés', icon: 'shield' }, { id: 'anyag', name: 'Anyag', icon: 'box' }
  ];
  /* Részek, ha a befogadó kéri (HOST.part): ugyanaz a terv két külön felületen, és a közös dokumentáció. Mindig csak a megnyitott rész fülei látszanak, a menüben átlépés a másik kettőbe.
     Az Adatok és az Anyag mindkettőben ott van; ezeknél és a nyomtatható lapoknál a cím vége mondja meg, melyik részből nyílt (#/p/<terv>/anyag/lakas), így újratöltés és visszalépés után is ott folytatódik. */
  var PARTS = {
    lakas: { name: 'Alaprajz és nyomvonal', short: 'Alaprajz', icon: 'home', tab: 'lakas', tabs: ['adatok', 'lakas', 'anyag'] },
    szekreny: { name: 'Elosztószekrény', short: 'Elosztó', icon: 'grid', tab: 'szekreny', tabs: ['adatok', 'szekreny', 'korok', 'ellenorzes', 'anyag'] },
    dokumentacio: { name: 'Tervdokumentáció', short: 'Tervdok.', icon: 'pdf', tab: 'nyomtat', tabs: [] }
  };
  var part = HOST && PARTS[HOST.part] ? HOST.part : null, work = part === 'dokumentacio' ? null : part; // work: a két szerkeszthető rész közül az utóbbi
  function workOf(p) { return work || (ET.hasFullDoc(p) ? 'lakas' : 'szekreny'); }
  function enter(tab, own) { // melyik részben vagyunk a megnyitott lapon
    if (tab === 'lakas') work = 'lakas'; else if (['szekreny', 'korok', 'ellenorzes'].indexOf(tab) >= 0) work = 'szekreny'; else work = own === 'lakas' || own === 'szekreny' ? own : workOf(P);
    part = tab === 'nyomtat' ? 'dokumentacio' : work;
  }
  // A megnyitott rész lezárása („Terv kész”): csak befogadóban, ami tudja a következő lépést
  function canFinish() { return !!(HOST && HOST.finish && part && work); }
  function finishBtn() {
    if (!canFinish()) return ''; var on = ET.partDone(P, work);
    return '<button class="btn fin' + (on ? ' on' : ' primary') + '" data-act="finask" data-key="act:finask" aria-label="' + PARTS[work].name + (on ? ': kész, lezárva' : ': terv kész, lezárás') + '">' + ic('check', 'sm') + '<span class="lo">' + (on ? 'Lezárva' : 'Terv kész') + '</span><span class="sh" aria-hidden="true">Kész</span></button>';
  }
  function finishSheet() {
    var on = ET.partDone(P, work), other = work === 'lakas' ? 'szekreny' : 'lakas', bad = work === 'szekreny' ? ET.analyze(P, settings).count.error : 0, go = on ? 'fingo' : 'finok';
    return '<div class="menu-list fin-list">' + (bad ? '<p class="fin-bad">' + bad + ' hiba van az Ellenőrzés fülön. Lezárhatod, de érdemes előbb megnézni.</p>' : '') +
      '<button class="btn primary" data-act="' + go + '">' + ic('check', 'sm') + (on ? ' Tovább a projekthez' : ' Kész, tovább a projekthez') + '</button>' +
      '<button class="btn" data-act="' + go + '" data-to="' + other + '">' + ic(PARTS[other].icon, 'sm') + (on ? ' Tovább: ' : ' Kész, tovább: ') + PARTS[other].name + (ET.partDone(P, other) ? ' (lezárva)' : '') + '</button>' +
      (on ? '<button class="btn" data-act="finopen">' + ic('undo', 'sm') + ' Újra megnyitom</button>' : '') +
      '<p class="note">' + (on ? 'Ha módosítasz rajta, magától újra megnyílik.' : 'Később bármikor újra megnyithatod, vagy csak módosíts rajta.') + '</p></div>';
  }
  // Egy terv lapjának címe; részek nélkül a megszokott
  function to(tab, id) { return '#/p/' + (id || P.id) + '/' + tab + (part && work && ['lakas', 'szekreny', 'korok', 'ellenorzes'].indexOf(tab) < 0 ? '/' + work : ''); }
  function partTabs() { return part ? TABS.filter(function (t) { return PARTS[work].tabs.indexOf(t.id) >= 0; }) : TABS; }
  function partLinks(cls, hrefOf, now) {
    return ['lakas', 'szekreny', 'dokumentacio'].filter(function (k) { return k !== now; }).map(function (k) {
      var x = PARTS[k]; return '<a class="' + cls + '" href="' + hrefOf(k) + '" data-part="' + k + '" title="' + x.name + '" aria-label="' + x.name + '">' + (cls === 'btn' ? ic(x.icon, 'sm') + ' ' : '<span class="tic">' + ic(x.icon) + '</span>') + '<span class="pl">' + x.name + '</span><span class="ps" aria-hidden="true">' + x.short + '</span></a>';
    }).join('');
  }
  function partHome(id) { return part ? to(part === 'dokumentacio' ? 'nyomtat' : part === 'szekreny' && PARTS.szekreny.tabs.indexOf(lastTab[id]) >= 0 ? lastTab[id] : PARTS[part].tab, id) : '#/p/' + id + '/' + (lastTab[id] || 'szekreny'); }
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
  // Másik fülre, és amikor már ott van, fn
  var arrived = null;
  function goTab(tab, fn) { if (view.name === 'proj' && view.tab === tab) { fn(); return; } arrived = fn; go(to(tab)); }
  function route() {
    if (sheet && HomeUI.owns(sheet)) leaveField();
    var h = location.hash.replace(/^#\/?/, '').split('/');
    V3.close(); window.Home3D.close(); closeSheet(); dropAll(); wiring = noWiring(); if (h[2] !== 'szekreny') aim = null;
    if (h[0] === 'p' && h[1]) {
      if (!P || P.id !== h[1]) { if (!openProject(h[1])) { toast('A terv nem található.'); go('#/'); return; } }
      var tab = h[2] || (part ? PARTS[part].tab : 'szekreny'); if (part) enter(tab, h[3]);
      if (tab === 'nyomtat' || tab === 'felirat' || tab === 'egyvonalas') view = { name: tab };
      else { view = { name: 'proj', tab: TABS.some(function (t) { return t.id === tab; }) ? tab : 'szekreny' }; if (lastTab[P.id] !== view.tab) { lastTab[P.id] = view.tab; LS.set('et.tabs', lastTab); } }
    } else if (h[0] === 'beallitasok') view = { name: 'settings' };
    else { view = { name: 'home' }; P = null; if (part && h[0] === 'resz' && PARTS[h[1]]) { part = h[1]; if (part !== 'dokumentacio') work = part; } }
    setPageStyle(view.name === 'felirat' ? 'A4 landscape' : 'A4 portrait', view.name === 'nyomtat' && ET.hasFullDoc(P) ? ET.docName(P) : null);
    render(true); var then = arrived; arrived = null; if (then && view.name === 'proj') then();
  }
  // name: a teljes dokumentációnál a lap aljára a terv neve és az oldalszám kerül; ahol a böngésző ezt nem ismeri, ott kimarad
  function setPageStyle(size, name) {
    var box = 'font: 8pt Inter, Arial, sans-serif; color: #334155; vertical-align: top; padding-top: 2.5mm;', text = name && '"' + name.replace(/\s+/g, ' ').slice(0, 90).replace(/["\\]/g, '\\$&') + '"';
    document.getElementById('page-style').textContent = '@page { size: ' + size + '; margin: 12mm;' + (name ? ' @bottom-left { content: ' + text + '; width: 80%; text-align: left; ' + box + ' } @bottom-right { content: counter(page) " / " counter(pages); width: 20%; text-align: right; ' + box + ' }' : '') + ' }';
  }

  // ---------- Kirajzolás ----------
  var renderQueued = false, pressing = false;
  function scheduleRender() { if (renderQueued) return; renderQueued = true; setTimeout(flushRender, 0); }
  // Lenyomott gombot nem cserélünk ki, különben elveszne a kattintás (pl. szövegmezőből egyből a „Kész” gombra)
  function flushRender() { if (!renderQueued || pressing) return; renderQueued = false; render(); }
  // Érintésnél (ujjal és tollal is) a kattintás külön, a felemelés után érkezik: addig (legfeljebb TAP_MS ideig) a rajz is vár.
  var TAP_MS = 350, tapTimer = null;
  function release() { clearTimeout(tapTimer); pressing = false; if (renderQueued) setTimeout(flushRender, 0); }
  // Az Android a kattintást a szomszédos gombra igazíthatja, ha az közelebb van: a rajzon a megnyomás valódi helye számít
  var press = null;
  document.addEventListener('pointerdown', function (e) { press = { x: e.clientX, y: e.clientY, target: e.target }; clearTimeout(tapTimer); pressing = !!(e.target.closest && e.target.closest('button, .cab.tap, .hd-pen')); }, true);
  document.addEventListener('pointerup', function (e) { if (pressing && e.pointerType !== 'mouse') tapTimer = setTimeout(release, TAP_MS); else release(); }, true);
  document.addEventListener('pointercancel', release, true); document.addEventListener('click', release, true);
  function render(top) {
    if ((grab && grab.on) || (pull && pull.on)) { renderQueued = true; return; } // húzás közben a rajz marad, a letétel után frissül
    var ae = document.activeElement, key = ae && ae.getAttribute && ae.getAttribute('data-key'), selStart = null;
    try { selStart = key && ae.selectionStart; } catch (e) { selStart = null; }
    // visszavonással, törléssel eltűnhet a kijelölt pont vagy vezeték
    if (wiring.src && !pointOf(wiring.src)) { wiring.src = null; wiring.hold = false; }
    if (wiring.wire && wireIndex(wiring.wire) < 0) wiring.wire = null;
    if (!wiring.wire) { wiring.linked = false; wiring.tap = null; }
    if (wiring.done && wireIndex(wiring.done) < 0) wiring.done = null;
    document.body.classList.toggle('wiring', barShown()); document.body.classList.toggle('wiring-pick', barShown() && !!(wiring.src || wiring.wire)); document.body.classList.toggle('wiring-src', !!wiring.src);
    railNow = railed(); document.body.classList.toggle('navrail', railNow); wideNow = HomeUI.wide();
    var html = view.name === 'home' ? homeView() : view.name === 'settings' ? settingsView() : view.name === 'nyomtat' ? docView() : view.name === 'felirat' ? labelsView() : view.name === 'egyvonalas' ? oneLineView() : projView();
    var wrap = app.querySelector('.cab-wrap'), left = wrap ? wrap.scrollLeft : 0;
    app.innerHTML = html; paint3d(); paintPath(); HomeUI.paint();
    if (left && (wrap = app.querySelector('.cab-wrap'))) wrap.scrollLeft = left;
    paintNav();
    var typing = typingKey && sheet && ae && dlg.contains(ae); // gépelés közben a mező érintetlen marad
    if (sheet && !typing) renderSheet();
    if (top) window.scrollTo(0, 0);
    if (aim && aim.jump && app.querySelector('.cab-wrap')) { aim.jump = false; revealAim(); }
    if (key && !typing) {
      var el = document.querySelector('[data-key="' + key.replace(/["\\]/g, '\\$&') + '"]');
      if (el) { el.focus({ preventScroll: true }); try { if (selStart !== null && el.setSelectionRange) el.setSelectionRange(selStart, selStart); } catch (e) { /* nem szövegmező */ } }
    }
    if (!typing) revealSel();
    paintWide();
    document.title = (P && view.name !== 'home' ? (P.meta.customer || 'Névtelen terv') + ' – ' : '') + 'Elosztótervező';
  }

  // ---------- 3D készülékek (js/view3d.js) ----------
  function kind3d(d) { return turned(d) ? 'forgo' : d.type; }
  function data3d(d) {
    var q = d.params, m = ET.modulesOf(d), pts = ET.pointsOf(P, d), side = function (s) { return pts.filter(function (x) { return x.side === s; }).map(function (x) { return { n: x.name, x: x.at / m }; }); }, top = side('top');
    return { kind: kind3d(d), poles: { '1P': 1, '1P+N': 2, '2P': 2, '3P': 3, '4P': 4, '3P+N': 4 }[q.poles] || top.length, pole: q.poles, In: q.In, idn: q.idn, rtype: q.rtype, kA: q.kA, label: ET.typeOf(d).label(q).t, q: q, modules: m,
      color: rgb(ET.CATEGORIES[ET.typeOf(d).cat].color), top: top, bottom: side('bottom') };
  }
  function turned(d) { return d.type === 'fokapcsolo' && d.params.style === 'forgókaros'; }
  function rgb(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16) / 255; }); }
  // A szerkeszthető rajzon ezek helyére a 3D kép kerül; a nyomtatott lap rajza 2D marad
  function paint3d() {
    if (!fi3d || view.name !== 'proj' || view.tab !== 'szekreny') return;
    var dev = function (el) { return ET.find(P, el.getAttribute('data-id')).dev; };
    V3.paint(Array.prototype.slice.call(app.querySelectorAll('.cab.tap .dev[data-id]')).filter(function (el) { return V3.has(kind3d(dev(el))); }), function (el) { return data3d(dev(el)); });
  }
  var paintTimer = null;
  window.addEventListener('resize', function () { clearTimeout(paintTimer); paintTimer = setTimeout(paint3d, 150); }); // elforgatáskor a hely mérete változik

  // Mezők: data-key = egyedi azonosító (fókusz megtartásához)
  function inputF(label, key, value, opts) {
    opts = opts || {};
    return '<label class="field">' + esc(label) + '<span class="ctl"><input ' + (opts.type ? 'type="' + opts.type + '" ' : '') +
      (opts.mode ? 'inputmode="' + opts.mode + '" ' : '') + (opts.ph ? 'placeholder="' + esc(opts.ph) + '" ' : '') +
      'data-key="' + esc(key) + '" value="' + esc(value) + '"' + (opts.attrs || '') + '>' + (opts.unit ? '<span class="unit">' + esc(opts.unit) + '</span>' : '') + '</span></label>';
  }
  function selectF(label, key, value, options, opts) {
    opts = opts || {};
    var o = options.map(function opt(x) { // { group, items } = csoport
      if (x.items) return x.items.length ? '<optgroup label="' + esc(x.group) + '">' + x.items.map(opt).join('') + '</optgroup>' : '';
      var v = typeof x === 'object' ? x.v : x, t = typeof x === 'object' ? x.t : x;
      return '<option value="' + esc(v) + '"' + (String(v) === String(value) ? ' selected' : '') + (x.off ? ' disabled' : '') + '>' + esc(t) + '</option>';
    }).join('');
    return '<label class="field">' + esc(label) + '<span class="ctl"><select data-key="' + esc(key) + '"' + (opts.attrs || '') + '>' + o + '</select>' + (opts.unit ? '<span class="unit">' + esc(opts.unit) + '</span>' : '') + '</span></label>';
  }
  function segF(label, key, value, options) {
    return '<div class="field">' + esc(label) + '<div class="seg" role="group" aria-label="' + esc(label) + '">' + options.map(function (o) {
      var v = typeof o === 'object' ? o.v : o, t = typeof o === 'object' ? o.t : o;
      return '<button type="button" data-act="seg" data-key="' + esc(key) + '" data-val="' + esc(v) + '" aria-pressed="' + (String(v) === String(value)) + '">' + esc(t) + '</button>';
    }).join('') + '</div></div>';
  }

  // ---------- Kezdőlap ----------
  // Megnyitáskor a felhasználó választ, mit csinál: házat tervez, szekrényt, vagy egy korábbi tervet folytat (Szilveszter, 2026-12-25)
  function homeView() {
    function pick(attr, name, desc) { return '<button type="button" class="start-go" data-act="new" ' + attr + '><b>' + esc(name) + '</b><span>' + esc(desc) + '</span></button>'; }
    function start(icon, title, text, list) { return '<section class="start"><div class="start-top"><span class="start-ic">' + ic(icon) + '</span><div><h2>' + title + '</h2><p>' + text + '</p></div></div><div class="start-list">' + list.join('') + '</div></section>'; }
    var begins = [
      start('home', 'Ház, lakás tervezése', 'Alaprajz, dugaljak, lámpák, csövek, 3D', ET.HOUSES.reduce(function (l, t) { return l.concat(t.full ? pick('data-full="' + t.id + '"', t.fullName, t.fullDesc) : [], pick('data-house="' + t.id + '"', t.name, t.desc)); }, []).concat(pick('data-house="ures"', 'Üres alaprajz', 'te rajzolod vagy diktálod a szobákat'))),
      start('grid', 'Elosztószekrény tervezése', 'Készülékek, bekötés, anyagjegyzék', [pick('', 'Üres szekrény', 'az adatokkal kezdődik')].concat(ET.TEMPLATES.map(function (t) { return pick('data-tpl="' + t.id + '"', t.name, t.desc); })))], begin = part === 'dokumentacio' ? '' : '<div class="starts">' + (part ? begins[part === 'lakas' ? 0 : 1] : begins.join('')) + '</div>';
    var list = index.length ? index.map(function (p) {
      var st = p.err ? '<span class="pill err">' + p.err + ' hiba</span>' : p.warn ? '<span class="pill warn">' + p.warn + ' figyelm.</span>' : '<span class="pill ok">Rendben</span>';
      var d = new Date(p.updated);
      return '<div class="pitem"><a href="' + partHome(p.id) + '"><span class="pic">' + miniFor(p) + '</span><span class="tx"><b>' + esc(p.title) + '</b><span>' + esc(p.addr ? p.addr + ' · ' : '') + esc(p.sub) + '</span><span>' +
        d.toLocaleDateString('hu-HU') + ' ' + d.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' }) + '</span>' + hostHtml('badge', p.id) + '</span></a>' + st +
        '<button class="icon-btn" data-act="pmenu" data-id="' + p.id + '" aria-label="További műveletek: ' + esc(p.title) + '">' + ic('more') + '</button></div>';
    }).join('') : '<div class="empty-state">Még nincs terved. Amit elkezdesz, itt folytathatod.</div>';
    return '<div class="page">' + hostHtml('head') +
      '<header class="home-head"><div style="flex:1"><div class="muted small" style="font-weight:500">' + (part ? PARTS[part].name : 'Elosztószekrény-tervező') + '</div><h1>' + (part === 'dokumentacio' ? 'Melyik terv dokumentációja kell?' : 'Mit szeretnél csinálni?') + '</h1></div>' +
      '<a class="icon-btn" href="#/beallitasok" aria-label="Beállítások és saját szabályok" style="border:1px solid var(--border);background:var(--surface)">' + ic('gear') + '</a></header>' + (part ? '<nav class="part-links" aria-label="A tervező részei">' + partLinks('btn', function (k) { return '#/resz/' + k; }, part) + '</nav>' : '') +
      begin +
      '<section class="card"><div class="h2">' + (part === 'dokumentacio' ? 'Terveid' : 'Korábbi terv folytatása') + '</div><div class="plist">' + list + '</div></section>' +
      '<button class="btn big" data-act="openfile">' + ic('file') + ' Terv megnyitása fájlból</button>' +
      '<p class="note" style="text-align:center;margin:0">' + (HOST ? hostHtml('note') : 'A tervek ebben a böngészőben vannak mentve. A biztonság kedvéért mentsd őket fájlba is (iCloud, Drive),<br>így másik készüléken is megnyithatod.') + '</p></div>';
  }

  // ---------- Terv keret ----------
  /* Széles képernyőn (gép, fekvő iPad) a bal főmenü ikonsávvá csukható. Amíg a felhasználó nem választott, a Lakás fülön magától ikonsáv, ha a teljes menü,
     az elemlista és az adatlap mellett (210 + 240 + 390) nem maradna legalább 560 képpont a rajznak. */
  var RAIL_BELOW = 1400, railNow = false, wideNow = false;
  function railed() { return view.name === 'proj' && HomeUI.wide() && (typeof railOn === 'boolean' ? railOn : view.tab === 'lakas' && innerWidth < RAIL_BELOW); }
  // Elforgatáskor, átméretezéskor; amíg egy mezőbe írnak, az elhagyásáig vár
  function fitFrame() { var f = document.activeElement; if (view.name !== 'proj' || (railNow === railed() && wideNow === HomeUI.wide()) || (f && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName))) return; scheduleRender(); }
  window.addEventListener('resize', fitFrame); document.addEventListener('focusout', function () { setTimeout(fitFrame, 0); });
  function projView() {
    var res = ET.analyze(P, settings);
    var tabs = partTabs().map(function (t) {
      var b = '';
      if (t.id === 'ellenorzes') b = res.count.error ? '<span class="badge">' + res.count.error + '</span>' : res.count.warn ? '<span class="badge warn">' + res.count.warn + '</span>' : '';
      var n = t.id === 'ellenorzes' ? res.count.error ? ', ' + res.count.error + ' hiba' : res.count.warn ? ', ' + res.count.warn + ' figyelmeztetés' : '' : '';
      return '<a class="tab" href="' + to(t.id) + '"' + (railNow ? ' aria-label="' + t.name + n + '" title="' + t.name + n + '"' : '') + (view.tab === t.id ? ' aria-current="page"' : '') + '><span class="tic">' + ic(t.icon) + b + '</span>' + t.name + '</a>';
    }).join('') + (part ? partLinks('tab part-tab', function (k) { return to(PARTS[k].tab); }, part) : '');
    var say = railNow ? 'Menü kinyitása' : 'Menü összecsukása', fold = !wideNow ? '' : '<button type="button" class="nav-fold" data-act="rail" data-key="act:rail" aria-expanded="' + !railNow + '" aria-label="' + say + '" title="' + say + '">' + ic('side') + '<span>Összecsukás</span></button>';
    var body = { adatok: adatokTab, lakas: lakasTab, szekreny: szekrenyTab, korok: korokTab, ellenorzes: ellenorzesTab, anyag: anyagTab }[view.tab](res);
    return '<div class="proj"><header class="topbar' + (canFinish() ? ' has-fin' : '') + '">' +
      '<a class="icon-btn" href="#/" aria-label="Vissza a tervekhez">' + ic('back') + '</a>' +
      '<div class="ttl"><b>' + esc(P.meta.customer || 'Névtelen terv') + '</b><span>' + esc((part ? PARTS[part].name + ' · ' : '') + P.meta.supply + ' · ' + P.cabinet.rows + '×' + P.cabinet.modules + ' modul · ' + TABS.filter(function (t) { return t.id === view.tab; })[0].name) + '</span></div>' +
      '<button class="icon-btn" data-act="undo" aria-label="Visszavonás"' + (hist.length ? '' : ' disabled') + '>' + ic('undo') + '</button>' +
      '<button class="icon-btn" data-act="redo" aria-label="Újra"' + (fut.length ? '' : ' disabled') + '>' + ic('redo') + '</button>' +
      '<button class="icon-btn" data-act="savefile" aria-label="Mentés fájlba">' + ic('save') + '</button>' + finishBtn() + '</header>' +
      '<div class="proj-body"><nav class="tabbar' + (part ? ' parts" style="--n:' + (partTabs().length + 2) : '') + '" aria-label="Terv részei">' + fold + tabs + '</nav><main class="content' + (view.tab === 'lakas' ? ' fill' : '') + '">' + body + '</main></div></div>';
  }

  // ---------- Lakás (js/home-ui.js) ----------
  var HomeUI = window.HomeUI;
  HomeUI.init({
    esc: esc, ic: ic, inputF: inputF, selectF: selectF, segF: segF, toast: toast, commitOp: commitOp, openSheet: openSheet, closeSheet: closeSheet, render: scheduleRender,
    undo: undo, redo: redo, step: tapStep, can: function (back) { return (back ? hist : fut).length > 0; },
    newCircuit: newCircuit, goTab: goTab, store: LS, settings: function () { return settings; }, saveSettings: saveSettings, pressing: function () { return pressing; },
    release: release, // rajzolás után nem kell a kattintásra várni
    now: flushRender, // azonnali kirajzolás: a kattintás közben kapott fókusztól jelenik meg a telefon billentyűzete
    parts: function () { return !!part; }, // külön felületen van a lakás és a szekrény (HOST.part)
    plan: function () { return P; }, sheet: function () { return sheet; }
  });
  // Új kör a Lakás fülről: ugyanaz, mint a Körök fül „Új kör” gombja. fn(terv, a kör azonosítója): ami vele egy lépésben történik;
  // hint: a kör típusa és neve a szerelvényből (ET.circuitHint), a kismegszakító és a kábel a típus saját alapértékeivel
  // quiet: nem nyitja meg a kör lapját (vezeték húzása közben a kép marad)
  function newCircuit(fn, hint, quiet) {
    var dev = ET.newDevice('mcb', settings, P.meta.supply), res;
    if (hint) ET.hintCircuit(dev, hint, settings);
    res = commitOp(function (p) { var r = ET.addDevice(p, dev, sel); if (r.ok) ET.spreadPhases(p, [dev.id]); if (r.ok && fn) fn(p, dev.id); return r; });
    if (!res.ok) { toast(ET.roomProblem(P, dev), 6000); return null; } tellPacked(res); if (!quiet) openSheet({ kind: 'device', id: dev.id }); return dev.id;
  }
  function lakasTab() { return HomeUI.tab(P); }

  // ---------- Adatok ----------
  function adatokTab() {
    var m = P.meta, c = P.cabinet;
    return '<section class="card"><div class="h2">Projekt</div>' +
      inputF('Megrendelő', 'meta.customer', m.customer, { ph: 'Név' }) +
      inputF('Cím', 'meta.address', m.address, { ph: 'Település, utca, házszám' }) +
      inputF('Dátum', 'meta.date', m.date, { type: 'date' }) +
      '<label class="field">Megjegyzés<span class="ctl"><textarea rows="2" data-key="meta.note">' + esc(m.note) + '</textarea></span></label></section>' +
      '<section class="card"><div class="h2">Betáp</div>' + segF('Betáp', 'meta.supply', m.supply, ['1F', '3F']) +
      segF('Betáp módja', 'meta.earthing', m.earthing, [{ v: 'N+PE', t: 'N + PE' }, { v: 'PEN', t: 'PEN' }]) +
      '<p class="note" style="margin:0">N + PE: a nulla és a védőföld már szétválasztva, külön vezetőn érkezik. PEN: a kettő közös vezetőn érkezik. A rajzon a betáp pontjai ehhez igazodnak; PEN-nél a szétválasztást is te kötöd be. A terhelés számítására nincs hatása.</p>' +
      '<div class="grid2">' + inputF('Főbiztosító', 'meta.mainFuse', m.mainFuse, { mode: 'numeric', unit: m.supply === '3F' ? '3× A' : 'A', attrs: ' data-num="1"' }) +
      inputF('Egyidejűségi tényező', 'meta.simultaneity', String(m.simultaneity).replace('.', ','), { mode: 'decimal', attrs: ' data-num="1"' }) + '</div>' +
      '<p class="note" style="margin:0">Az egyidejűségi tényező (0–1) azt mutatja, a beírt teljesítmények mekkora része működik egyszerre. Lakásnál általában 0,4–0,7. Csak a fázisok, a főbiztosító és az FI-relék terhelésére hat; a kábel és a kismegszakító ellenőrzése mindig a kör teljes áramával számol.</p></section>' +
      '<section class="card"><div class="h2">Szekrény</div>' + enclosureSelect(c.enclosure) + '<div class="grid2">' +
      selectF('Sorok', 'cab.rows', c.rows, [1, 2, 3, 4, 5, 6, 7, 8]) +
      selectF('Modul / sor', 'cab.modules', c.modules, [8, 12, 13, 14, 16, 18, 24]) + '</div>' +
      segF('Kivitel', 'cabinet.mount', c.mount, ['Falon kívüli', 'Süllyesztett']) +
      selectF('Védettség', 'cabinet.ip', c.ip, ['IP30', 'IP40', 'IP41', 'IP54', 'IP65']) + '</section>' +
      (part === 'lakas' ? '<a class="btn primary big" href="' + to('lakas') + '">Tovább az alaprajzhoz</a>' : '<a class="btn primary big" href="' + to('szekreny') + '">Tovább a szekrényhez</a>');
  }

  function enclosureSelect(cur) {
    var groups = {};
    ET.ENCLOSURES.forEach(function (e) {
      var g = e.brand + ' ' + e.series + ' – ' + e.mount.toLowerCase() + ', ' + (e.door === 'füst' ? 'füstszínű' : 'fehér') + ' ajtó';
      (groups[g] = groups[g] || []).push(e);
    });
    var o = '<option value="">Egyedi szekrény (kézi beállítás)</option>';
    Object.keys(groups).forEach(function (g) {
      o += '<optgroup label="' + esc(g) + '">' + groups[g].map(function (e) {
        return '<option value="' + e.ref + '"' + (e.ref === cur ? ' selected' : '') + '>' + e.rows + '×' + e.modules + ' modul (' + e.ref + ')</option>';
      }).join('') + '</optgroup>';
    });
    var e = cur && ET.enclosure(cur);
    return '<label class="field">Szekrény típusa<span class="ctl"><select data-key="cab.enclosure">' + o + '</select></span></label>' +
      (e ? '<p class="note" style="margin:0">' + esc(e.name) + ' · ' + e.ip + '. A sorok, modulok és a kivitel ehhez igazodnak; ha kézzel átírod, „Egyedi” lesz.</p>' : '');
  }

  // ---------- Szekrényrajz ----------
  function circuitNos(p) { var m = {}; ET.circuits(p).forEach(function (c) { m[c.dev.id] = c.no; }); return m; }
  // Készülék előlapja: valósághű kinézet (csatlakozópontok, kar, kijelző, árnyék); pts: a csatlakozópontok (pointsHTML)
  function faceHTML(d, lab, no, pts) {
    var t = d.type, m = ET.modulesOf(d), P_ = d.params, inner = '';
    // a karok és kijelzők száma a pólusszámot követi, nem az átállítható szélességet
    var poles = Math.min({ '1P': 1, '1P+N': 2, '2P': 2, '3P': 3, '4P': 4, '3P+N': 4 }[P_.poles] || m, m * 2);
    var lever = function (cls, n) {
      n = n || poles; var one = '<span class="lever' + (cls ? ' ' + cls : '') + '"><i></i></span>', all = '';
      for (var j = 0; j < n; j++) all += one;
      return '<span class="levers' + (n > 1 ? ' tied' : '') + '">' + all + '</span>';
    };
    var txt = function (a, b) { return '<span class="t">' + esc(a) + '</span>' + (b ? '<span class="c">' + esc(b) + '</span>' : ''); };
    switch (t) {
      case 'mcb': inner = txt(lab.t, '') + lever() + '<span class="no">' + esc(no) + '</span>'; break;
      case 'kombi': inner = txt(lab.t, P_.idn + 'mA') + lever('rcd', P_.poles === '3P+N' ? poles : 1) + '<span class="testb">T</span><span class="no">' + esc(no) + '</span>'; break;
      case 'fi': inner = txt(P_.idn + ' mA', P_.In + 'A · ' + P_.rtype) + lever('rcd') + '<span class="testb">T</span>'; break;
      case 'fokapcsolo': inner = txt(P_.In + ' A', turned(d) ? '' : 'I / O') + (turned(d) ? '<span class="knob turn"></span>' : lever('main')); break;
      case 'spd': var w = ''; for (var i = 0; i < poles; i++) w += '<i></i>'; inner = txt(P_.cls, 'SPD') + '<span class="wins">' + w + '</span>'; break;
      case 'almero': inner = '<span class="lcd">0000.0</span>' + txt('kWh', P_.ph) + '<span class="led"></span>'; break;
      case 'idokapcsolo': inner = (P_.kind === 'analóg' ? '<span class="dial"></span>' : '<span class="lcd sm">12:00</span>') + txt('Idő', ''); break;
      case 'alkonykapcsolo': inner = '<span class="lcd sm">12:00</span>' + txt(lab.t, ''); break;
      case 'csengo': inner = txt(lab.t, '') + '<span class="horn"></span>'; break;
      case 'fazisjelzo': inner = '<span class="leds"><i class="l1"></i><i class="l2"></i><i class="l3"></i></span>' + txt('L1-3', ''); break;
      case 'jelzolampa': inner = '<span class="lamp"></span>'; break;
      case 'dindugalj': inner = '<span class="sock"><i></i><i></i></span>'; break;
      case 'atkapcsolo': inner = txt(lab.t, lab.c) + '<span class="knob"></span>'; break;
      case 'vakfedel': inner = ''; break;
      default: inner = txt(lab.t, lab.c) + '<span class="led"></span>';
    }
    if (t === 'vakfedel') return '<span class="face blank"></span>';
    // sorkapocs szemből: színes tető két oszlopban négy-négy vezetéknyílással, jel, alul nagyobb nyílás.
    // A nulla teteje kék, a PE-é zöld; a fázisoké egyformán szürke ház (a felhasználó képe), a fázist a jel és a csatlakozópont színe mutatja
    if (t === 'fokapocs') return '<span class="tb' + (P_.pole === 'N' ? ' n' : P_.pole === 'PE' ? ' pe' : '') + '"><span class="top">' + '<i></i>'.repeat(8) + '</span><span class="t">' + esc(lab.t) + '</span><i class="big"></i></span>' + pts;
    // sorkapocs-tömbök: vezetőnként egy rész, ugyanazokkal a színekkel
    if (t === 'fosorkapocs') return ['L1', 'L2', 'L3', 'N'].map(function (x) { return '<span class="tb' + (x === 'N' ? ' n' : '') + '"><span class="top">' + '<i></i>'.repeat(4) + '</span><span class="t">' + x + '</span><i class="big"></i></span>'; }).join('') + pts;
    if (t === 'npeblokk') return ['N', 'PE'].map(function (x) { return '<span class="bar ' + x.toLowerCase() + '"><b class="t">' + x + '</b><span>' + '<i></i>'.repeat(16) + '</span></span>'; }).join('') + pts;
    return '<span class="term"></span><span class="face' + (turned(d) ? ' turned' : '') + '">' + inner + '</span><span class="term"></span>' + pts;
  }
  function stripText(p, d, nos) {
    var own = ET.labelOf(d);
    if (d.circuit) return nos[d.id] + ' ' + own;
    if (d.type === 'fi') return 'FI ' + (ET.rcds(p).indexOf(d) + 1) + (own ? ' ' + own : '');
    if (d.type === 'vakfedel') return own;
    if (d.type === 'fokapocs') return own || 'Kapocs ' + ET.poleName(d.params);
    return own || ET.typeOf(d).name;
  }

  function fullName(d) { var t = ET.typeOf(d); return t.bom(d.params) || t.name; }

  function devName(p, d) { return ET.devName(p, d); }
  function pointOf(e) { return ET.pointAt(P, e); }
  function pointName(e) { return ET.pointName(P, e); }
  function samePoint(a, b) { return !!a && !!b && a.dev === b.dev && a.pt === b.pt; }
  function hasEnd(w, e) { return samePoint(w.a, e) || samePoint(w.b, e); }
  function wireIndex(w) { for (var i = 0; i < P.wires.length; i++) if (hasEnd(P.wires[i], w.a) && hasEnd(P.wires[i], w.b)) return i; return -1; }
  function wiresAt(e) { return P.wires.filter(function (w) { return hasEnd(w, e); }); }
  function wireName(w) { return pointName(w.a) + ' – ' + pointName(w.b); }

  // ---------- Vezetékek a rajzon ----------
  // A felső pontok vezetékei a készülékek feletti, az alsóké az alatti csatornában futnak, a kettő között és a sorok között a szekrény bal
  // oldalán, így készüléket és feliratot nem takarnak. Az egy pontból kiágazó vezetékek közös sínen mennek, a leágazást pötty jelzi.
  // Vízszintesen százalékban, függőlegesen képpontban számolunk, ezért a rajz bármilyen szélességnél és nyomtatásban is a helyén marad;
  // a méretek az app.css-sel egyeznek.
  var ROW_TOP = 16 + 4 + 28 + 4 + 4, ROW_GAP = 10, TRACK0 = 6, SUPPLY_X = 9, PT_IN = 3;
  // A szerkeszthető rajzon (tap) magasabbak a készülékek és távolabb vannak a vezetékek, hogy ujjal is el lehessen találni őket; a betáp pontjai a rajz tetején, külön sorban
  var SUP_W = 48, SUP_H = 40;
  function sizes(tap) { return tap ? { dev: 132, track: 9, lane: 8, head: 32, bus: 44, tip: 13 } : { dev: 116, track: 6, lane: 6, head: 15, bus: 32, tip: 11 }; } // head, bus: a gyűjtősín neve és teste; tip: ennyire ér be a vezeték a furatáig
  // Az FI-k jelének színe: a szám és a szín együtt azonosít, négy FI után a szín ismétlődik
  var FI_COLORS = ['#7C3AED', '#C2410C', '#0F766E', '#BE185D'];
  function look(kind) { return ET.WIRE_LOOK[kind] || ET.WIRE_LOOK.L; }
  // A vezető jele a rajzon: egy fázisnál L
  function kindName(p, kind) { return kind === 'L1' && p.meta.supply !== '3F' ? 'L' : kind; }
  function wireAttrs(kind) { var s = look(kind); return ' stroke="' + s.color + '"' + (s.dash ? ' stroke-dasharray="' + s.dash + '"' : '') + (s.printDash ? ' data-print-dash style="--print-dash:' + s.printDash + '"' : ''); }
  // tap: a szerkeszthető rajzon a pont gomb; { cls: állapota a kijelölt ponthoz képest, label: a neve }; label nélkül csak jelölés (aim: ide ugrott az Ellenőrzés)
  function ptHTML(name, on, attrs, style, tap) {
    var s = look(name), tag = tap && tap.label ? 'button' : 'i';
    return '<' + tag + ' class="pt' + (on ? ' on' : '') + (s.under ? ' two' : '') + (tap && tap.cls ? ' ' + tap.cls : '') + '"' + (tag === 'button' ? ' type="button" aria-label="' + esc(tap.label) + '" aria-pressed="' + (tap.cls === 'src') + '"' : '') + (attrs || '') + ' style="--pc:' + s.color + (s.under ? ';--pu:' + s.under : '') + (style ? ';' + style : '') + '">' + esc(name) + '</' + tag + '>';
  }
  function ptAttrs(dev, pt, side) { return ' data-dev="' + esc(dev) + '" data-pt="' + esc(pt) + '" data-side="' + side + '"'; }
  // A pont állapota: src = kijelölt, linked = a kijelölttel összekötve, can = összeköthető, off = nem, aim = ide ugrott az Ellenőrzés. can: ET.connectable(kijelölt pont)
  function tapInfo(e, on, can, first) {
    var cls = !can ? (samePoint(aim, e) && first ? 'aim' : '') : samePoint(e, wiring.src) ? 'src' : wireIndex({ a: e, b: wiring.src }) >= 0 || barAt(e) && barAt(e) === barAt(wiring.src) ? 'linked' : can[e.dev + '|' + e.pt] === null ? 'can' : 'off';
    return { cls: cls, label: pointName(e) + (on ? ', bekötve' : ', szabad') + ({ src: ', kijelölve', linked: ', a kijelölttel összekötve', off: ', nem köthető a kijelölthöz' }[cls] || '') };
  }
  // A készülék csatlakozópontjai felül és alul; a kapocs közös pontja mindkét oldalon látszik. info: pointInfo
  function pointsHTML(p, d, info) {
    var m = ET.modulesOf(d), pts = ET.pointsOf(p, d);
    return ['top', 'bottom'].map(function (side) {
      var mine = pts.filter(function (x) { return x.side === side || x.side === 'both'; });
      return '<span class="pts ' + side + '">' + mine.map(function (x) {
        var key = d.id + '|' + x.id, kind = info.kinds[key], tap = info.tap ? tapInfo({ dev: d.id, pt: x.id }, info.used[key], info.can, x.side !== 'both' || side === 'top') : info.aim && samePoint(aim, { dev: d.id, pt: x.id }) && (x.side !== 'both' || side === 'top') ? { cls: 'aim' } : null;
        return ptHTML(kind ? kindName(p, kind) : x.name, info.used[key], ptAttrs(d.id, x.id, side) + (info.tap ? ' data-key="pt:' + esc(key) + '|' + side + '"' : ''), 'left:' + Math.round(x.at / m * 1e5) / 1e3 + '%;--room:' + Math.round(m / mine.length * 1e3) / 1e3, tap);
      }).join('') + '</span>';
    }).join('');
  }
  // A kör elmenő kábelének N és PE ere, a készülék fölötti sávban. A sáv a készülék teljes szélességében megnyomható (corePoint).
  // CORE: a sáv magassága; a villás sín fölött, a vezetékek sávjai alatt van
  var CORE = { tap: 34, print: 20 };
  function coresHTML(p, d, info, cell, lift) {
    var m = ET.modulesOf(d), list = ET.coresOf(p, d); if (!list.length) return '';
    return '<div class="cores' + (list.length > 1 ? '' : ' single') + (m > 1 ? ' wide' : '') + '" data-cores="' + esc(d.id) + '"' + cell('--lift:' + lift + 'px') + '>' + list.map(function (x) {
      var e = { dev: d.id, pt: x.id }, key = d.id + '|' + x.id, on = info.used[key];
      return ptHTML(x.name, on, ptAttrs(d.id, x.id, 'cable') + (info.tap ? ' data-key="pt:' + esc(key) + '"' : ''), 'left:' + Math.round(x.at / m * 1e5) / 1e3 + '%', info.tap ? tapInfo(e, on, info.can, true) : null);
    }).join('') + '</div>';
  }
  // A sáv megnyomott helyéhez tartozó ér. Kijelölt N vagy PE pontnál az azonos vezetőé, bárhol nyomja meg a készülék fölött; különben a legközelebbi
  function corePoint(box, x) {
    var pts = Array.prototype.slice.call(box.querySelectorAll('.pt')), s = wiring.src && pointOf(wiring.src), same = pts.filter(function (e) { return s && !ET.isCore(wiring.src) && e.getAttribute('data-pt') === 'k' + s.wire; });
    return (same.length ? same : pts).reduce(function (a, e) { var b = e.getBoundingClientRect(), d = Math.abs((b.left + b.right) / 2 - x); return !a || d < a.d ? { e: e, d: d } : a; }, null).e;
  }
  // Melyik villás sín melyik sávja ér a ponthoz? Azonos jel: a sín összeköti őket; null: egyik sem
  function barAt(e) {
    var hit = null;
    if (e) ET.barMap(P).some(function (b) { return b.tines.some(function (t) { if (t.state === 'on' && t.dev === e.dev && t.pt === e.pt) hit = b.bar.id + '|' + t.lane; return hit; }); });
    return hit;
  }
  // kinds: az L pontok tényleges fázisa; used: a bekötött pontok
  function pointInfo(map, tap, bars) {
    var used = {}; map.wires.forEach(function (w) { [w.from, w.to].forEach(function (e) { used[e.dev + '|' + e.pt] = true; }); });
    bars.forEach(function (b) { b.tines.forEach(function (t) { if (t.state === 'on') used[t.dev + '|' + t.pt] = true; }); });
    return { kinds: map.kinds, used: used, tap: tap, can: tap && wiring.src ? ET.connectable(P, wiring.src) : null };
  }
  // Szakaszok elosztása párhuzamos nyomvonalakra: a rövidek a készülékekhez közelebb, átfedés nélkül
  function assignTracks(spans, gap) {
    var tracks = [];
    spans.slice().sort(function (a, b) { return (a.last || 0) - (b.last || 0) || (a.max - a.min) - (b.max - b.min) || a.min - b.min; }).forEach(function (s) {
      var k = 0;
      while (tracks[k] && tracks[k].some(function (o) { return s.min < o.max + gap && o.min < s.max + gap; })) k++;
      (tracks[k] = tracks[k] || []).push(s); s.track = k;
    });
    return tracks.length;
  }
  // Villás sín: szürke szigetelés, modulonként réz villa; y: a készülékek széle. Vízszintesen modulonként egy-egy belső svg, így a villa
  // alakja bármilyen szélességnél megmarad. Ép villa: hozzáér; halvány, rövid: nincs alatta pont; levágva: csonk; piros ✕: összeférhetetlen.
  // A felirat a villa alatt középen, saját alapon van: a pontból induló vezeték mögötte megy el. body: a vezetékek alá, text: fölé kerül.
  var BAR_H = 24, TINE = 7;
  function barSVG(b, M, y, tap) {
    var s = b.bar.side === 'top' ? -1 : 1, pct = function (x) { return Math.round(x / M * 1e5) / 1e3 + '%'; }, len = Math.min(b.bar.len, M - b.bar.pos), body = y + (s > 0 ? TINE : -BAR_H);
    if (len <= 0) return { body: '', text: '' };
    return { body: '<g class="comb-g" data-bar="' + esc(b.bar.id) + '">' + b.tines.slice(0, len).map(function (t) {
      var fork = { on: 'M-5 9V-3h3V2a2 2 0 0 0 4 0V-3h3V9z', free: 'M-5 9V3h3v1a2 2 0 0 0 4 0V3h3v6z', off: 'M-5 9V4.5h10V9z', bad: 'M-5 9V4.5h10V9z' }[t.state];
      return '<svg x="' + pct(t.mod + .5) + '" y="' + y + '" overflow="visible" class="tine ' + t.state + '" data-tine="' + t.i + '"><path transform="scale(1 ' + s + ')" d="' + fork + '"/></svg>';
    }).join('') + '<rect class="comb-b" x="' + pct(b.bar.pos) + '" y="' + body + '" width="' + pct(len) + '" height="' + (BAR_H - TINE) + '" rx="2.5"/><rect class="comb-s" x="' + pct(b.bar.pos) + '" y="' + (body + 2) + '" width="' + pct(len) + '" height="3"/></g>',
      text: '<g class="comb-t" data-bar="' + esc(b.bar.id) + '">' + b.tines.slice(0, len).map(function (t) {
        var w = tap ? 17 : 14; return '<svg x="' + pct(t.mod + .5) + '" y="' + (body + 13) + '" overflow="visible" data-tine="' + t.i + '"><rect class="comb-l" x="' + -w / 2 + '" y="' + (tap ? -9 : -7.5) + '" width="' + w + '" height="' + (tap ? 11 : 9.5) + '" rx="2"' + (t.kind && t.state === 'on' ? ' style="fill:' + look(t.kind).color + '"' : '') + '/><text class="' + t.state + (t.kind ? ' live' : '') + '"'+(t.kind && t.state === 'on' ? ' style="fill:#fff"' : '') + ' text-anchor="middle">' + esc(t.label) + '</text></svg>' +
          (t.state === 'bad' ? '<svg x="' + pct(t.mod + .5) + '" y="' + (y + s * 4) + '" overflow="visible" class="comb-x"><circle r="5"/><path d="M-2.2-2.2 2.2 2.2M2.2-2.2-2.2 2.2"/></svg>' : '');
      }).join('') + '</g>' };
  }
  function barName(b) { return ET.BARS[b.kind].name + ', ' + (b.row + 1) + '. sor ' + (b.side === 'top' ? 'felül' : 'alul') + ', ' + (b.pos + 1) + '–' + (b.pos + b.len) + '. modul'; }
  // Gyűjtősín: fölötte a neve (a szerkeszthető rajzon gomb, a szerkesztőt nyitja), alatta a színes test egy sor kerek furattal, bennük csavarfej.
  // x: az ET.busbarLayout eleme, L: a vonala a wireLayout szerint; a név és a test között futnak a fölülről érkező vezetékek
  function busbarHTML(p, x, L, y, info, mark) {
    var b = x.bar, M = p.cabinet.modules, tap = info.tap, Z = sizes(tap), name = ET.devName(p, b), used = 0, holes = '', H = tap ? 'button' : 'span';
    ET.pointsOf(p, b).forEach(function (h) {
      var e = { dev: b.id, pt: h.id }, key = b.id + '|' + h.id, on = info.used[key], t = tap ? tapInfo(e, on, info.can, true) : { cls: '' }, tag = tap ? 'button' : 'i'; if (on) used++;
      holes += '<' + tag + ' class="pt hole' + (on ? ' on' : '') + (t.cls ? ' ' + t.cls : '') + '"' + ptAttrs(b.id, h.id, 'both') + (tap ? ' type="button" data-key="pt:' + esc(key) + '" aria-label="' + esc(t.label) + '" aria-pressed="' + (t.cls === 'src') + '"' : '') + ' style="left:' + Math.round(h.at / b.len * 1e5) / 1e3 + '%"></' + tag + '>';
    });
    var on = tap && sheet && sheet.kind === 'busbar' && sheet.id === b.id;
    return '<div class="bb ' + b.kind.toLowerCase() + (on ? ' sel' : '') + '" role="group" aria-label="' + esc(name) + '" data-busbar="' + esc(b.id) + '"' + (tap ? ' draggable="' + mouseDrag + '"' : '') + ' style="--holes:' + b.holes + ';top:' + y + 'px;left:calc(2.5px + (100% - 5px) * ' + x.col / M + ');width:calc((100% - 5px) * ' + x.m / M + ');height:' + (Z.head + L.up + Z.bus) + 'px">' +
      '<' + H + ' class="bb-h"' + (tap ? ' type="button" data-key="bb:' + esc(b.id) + '" aria-label="Szerkesztés: ' + esc(name) + '"' : '') + '><b>' + b.kind + '</b><span>' + esc(name) + '</span><small>' + used + '/' + b.holes + '</small>' + (tap ? ic('edit', 'sm') : '') + (mark ? '<i class="bb-m ' + mark + '"></i>' : '') + '</' + H + '>' +
      '<div class="bb-b">' + holes + '</div></div>';
  }
  // map: ET.wireMap eredménye, null: vezetékek nélküli rajz (csak a tops kell). Eredmény: { svg, supply: a betáp pontjai (HTML), gutter: bal oldali hely (px),
  // lanes: a gyűjtősínek sávonként ({ items, up, down } vonalak), up, down: soronként a felső és az alsó csatorna magassága (px), tops: a sorok teteje, a végén az utolsó alja (px) }
  function wireLayout(p, map, tap) {
    var Z = sizes(tap), TRACK = Z.track, LANE = Z.lane, DEV_H = Z.dev;
    var M = p.cabinet.modules, at = {}, lines = [], rowLines = [], buses = {}, order = [], main = ET.pointsOf(p, 'main'), drawn = !!map, cores = drawn && coresOn;
    var lay = ET.busbarLayout(p), lanesOf = lay.map(function () { return []; });
    function addLane(k) {
      lay[k].forEach(function (items) {
        var L = { items: items, up: 0, down: 0 }; lines.push(L); lanesOf[k].push(L);
        items.forEach(function (x) { ET.pointsOf(p, x.bar).forEach(function (pt) { at[x.bar.id + '|' + pt.id] = { line: lines.length - 1, x: x.col + pt.at, side: 'both', bus: true }; }); });
      });
    }
    for (var r = 0; r < Math.max(p.cabinet.rows, p.rows.length); r++) {
      addLane(r); rowLines[r] = 1; lines.push({ r: r });
      ET.rowLayout(p, r).forEach(function (x) {
        if (x.line >= rowLines[r]) { rowLines[r]++; lines.push({ r: r }); } // túltöltött sor
        if (cores) ET.coresOf(p, x.dev).forEach(function (pt) { at[x.dev.id + '|' + pt.id] = { line: lines.length - 1, x: x.col + pt.at, side: 'top', core: true }; lines[lines.length - 1].cores = true; });
        ET.pointsOf(p, x.dev).forEach(function (pt) { at[x.dev.id + '|' + pt.id] = { line: lines.length - 1, x: x.col + pt.at, side: pt.side }; });
      });
    }
    addLane(rowLines.length);
    // Csatorna: a sor (vagy a gyűjtősín) két oldalán egy-egy, ch = 2 * line, alul + 1. A kapocs pontja arra az oldalra néz, amerre a vezeték másik vége van.
    function end(e, other) {
      var a = at[e.dev + '|' + e.pt], o = at[other.dev + '|' + other.pt], side = a.side !== 'both' ? a.side : !o ? (a.bus && !tap ? 'bottom' : 'top') : a.bus || o.bus ? (o.line < a.line ? 'top' : 'bottom') : o.side === 'both' ? 'bottom' : o.side;
      return { x: a.x, ch: a.line * 2 + (side === 'bottom' ? 1 : 0), key: e.dev + '|' + e.pt + '|' + side, core: a.core, bus: a.bus };
    }
    map = map || { wires: [], kinds: {} };
    map.wires.forEach(function (w, i) {
      if (!cores && ET.isCoreWire(w.wire)) return;
      var from = w.from.dev === 'main' ? null : end(w.from, w.to), to = end(w.to, w.from), key = from ? from.key : 'main|' + w.from.pt, pack = !!(from && from.bus && to.core), b;
      // a kábelerek ugyanarról a gyűjtősínről egy kötegben futnak, különben körönként két újabb sáv kellene; mindegyik a saját furatából indul (t.from)
      if (pack) key = 'koteg|' + w.from.dev + '|' + from.ch;
      b = buses[key];
      if (!b) { b = buses[key] = { key: key, from: from, pack: pack, wires: [], spans: {}, last: from ? 0 : 1 }; order.push(b); }
      b.wires.push({ w: w, i: i, from: pack ? from : b.from, to: to }); // az egy pontból indulóknak közös a kezdete
    });
    // egy ponton több vezeték is lehet: a különböző sínekhez tartozók egymás mellett érnek a ponthoz
    var ends = {};
    order.forEach(function (b) {
      var x0 = b.from ? b.from.x : -1, sum = 0;
      function add(e, dir) { (ends[e.key] = ends[e.key] || []).push({ e: e, dir: dir }); }
      b.wires.forEach(function (t) { sum += (!b.from || t.to.ch !== b.from.ch ? -99 : t.to.x - x0); add(t.to, !b.from || t.to.ch !== b.from.ch ? -99 : x0 - t.to.x); });
      if (b.from && !b.pack) add(b.from, sum);
    });
    Object.keys(ends).forEach(function (k) {
      var l = ends[k], step = Math.min(.17, .34 / Math.max(1, l.length - 1));
      l.sort(function (a, b) { return a.dir - b.dir; }).forEach(function (z, i) { z.e.x += (i - (l.length - 1) / 2) * step; });
    });
    var spansAt = lines.concat(lines).map(function () { return []; });
    order.forEach(function (b) {
      function reach(ch, x) {
        var s = b.spans[ch]; if (!s) { s = b.spans[ch] = { min: x, max: x, last: b.last }; spansAt[ch].push(s); }
        s.min = Math.min(s.min, x); s.max = Math.max(s.max, x);
      }
      b.wires.forEach(function (t) { if (t.from) reach(t.from.ch, t.from.x); reach(t.to.ch, t.to.x); });
      var chs = Object.keys(b.spans); b.side = !b.from || chs.length > 1; // a szekrény oldalán is fut
      if (b.side) chs.forEach(function (ch) { reach(ch, -1); });
    });
    // a villás sín közvetlenül a készülékek mellett fut, a vezetékek sávjai utána kezdődnek
    var up = rowLines.map(function () { return 0; }), down = up.slice(), bars = ET.barMap(p), barIn = {}, barY = {};
    bars.forEach(function (b) { var h = b.bar.side === 'top' ? up : down, r = b.bar.row; if (r in rowLines) { h[r] = BAR_H + 3; barIn[r + b.bar.side] = true; } });
    var CORE_H = tap ? CORE.tap : CORE.print;
    function gap(ch) { return combGap(ch) + (!(ch % 2) && lines[ch >> 1] && lines[ch >> 1].cores ? CORE_H : 0); }
    function combGap(ch) { return lines[ch >> 1] && (ch < 2 || lines[ch >> 1].r !== lines[(ch >> 1) - 1].r) && barIn[lines[ch >> 1].r + (ch % 2 ? 'bottom' : 'top')] ? BAR_H : 0; }
    spansAt.forEach(function (spans, ch) {
      var n = assignTracks(spans, .2), h = ch % 2 ? down : up, row = lines[ch >> 1].r;
      if (lines[ch >> 1].items) { if (n) lines[ch >> 1][ch % 2 ? 'down' : 'up'] = TRACK0 + (n - 1) * TRACK + 6; return; }
      if (n) h[row] = Math.max(h[row], gap(ch) + TRACK0 + (n - 1) * TRACK + 4);
      else if (h === up && lines[ch >> 1].cores) h[row] = Math.max(h[row], gap(ch) + 2);
    });
    var y = 0, edges = [], tops = [], ducts = '', n = main.length, head = tap ? SUP_H + 6 + n * 6 : 0; // head: a betáp pontjainak sora az első sor felett
    if (head) ducts += '<rect class="duct sup" x="0" y="' + (SUP_H - head) + '" width="100%" height="' + (head - SUP_H) + '"/>';
    function laneY(k) { lanesOf[k].forEach(function (L) { y += Z.head + L.up; edges.push(y); y += Z.bus; edges.push(y); y += L.down; }); if (lanesOf[k].length) y += ROW_GAP; }
    rowLines.forEach(function (cnt, r) {
      tops.push(y); laneY(r); y += ROW_TOP;
      function duct(h) { if (h) ducts += '<rect class="duct" x="0" y="' + (y + 1) + '" width="100%" height="' + (h - 2) + '" rx="2"/>'; y += h; }
      for (var k = 0; k < cnt; k++) {
        if (!k) barY[r + 'top'] = y + up[r];
        // a kábelerek sávja kimarad: a rajz a készülékek fölött van, eltakarná őket (a helyükön a .cores-bg adja ugyanezt az alapot)
        var ch = edges.length, low = lines[ch >> 1].cores ? combGap(ch) : 0; if (lines[ch >> 1].cores) { duct(up[r] - low - CORE_H); y += CORE_H; duct(low); } else duct(up[r]); edges.push(y); y += DEV_H; edges.push(y); if (!k) barY[r + 'bottom'] = y; duct(down[r]);
      }
      y += 4 + ROW_GAP;
    });
    laneY(rowLines.length);
    function trackY(b, ch) { var d = gap(ch) + TRACK0 + b.spans[ch].track * TRACK; return edges[ch] + (ch % 2 ? d : -d); }
    // A szekrény oldalán: a betáp pontjai alatt legkívül, a többi belülről kifelé az első szabad helyen
    var lanes = [];
    function pt0(i) { return SUPPLY_X + i * 2 * LANE; } // a betáp i. pontja a bal szélhez képest
    function ptX(i) { return tap ? SUP_W * i + 22 : pt0(i); }
    function ptY(i) { return tap ? SUP_H / 2 - head : i % 2 ? 39 : 22; } // az első sor feje mellett, két sorban, hogy a jelek elférjenek
    function fits(x, a, b) { return !lanes.some(function (l) { return Math.abs(l.x - x) < LANE - .5 && a < l.b + 4 && l.a < b + 4; }); }
    order.forEach(function (b) {
      if (!b.side) return;
      var ys = Object.keys(b.spans).map(function (ch) { return trackY(b, +ch); });
      b.a = Math.min.apply(null, ys); b.b = Math.max.apply(null, ys);
      if (!b.from) { var k = main.map(function (x) { return x.id; }).indexOf(b.key.slice(5)); b.a = 0; b.x = pt0(k); b.x0 = ptX(k); b.y0 = ptY(k) + (tap ? SUP_H / 2 : 7); b.y1 = b.y0 + 6 + k * 6; lanes.push(b); }
    });
    var inner = pt0(n - 1);
    order.filter(function (b) { return b.side && b.from; }).sort(function (a, b) { return (a.b - a.a) - (b.b - b.a); }).forEach(function (b) {
      for (var x = inner; x >= SUPPLY_X - LANE && !fits(x, b.a, b.b); x -= LANE);
      if (x < SUPPLY_X - LANE) for (x = inner + LANE; !fits(x, b.a, b.b); x += LANE);
      b.x = x; lanes.push(b);
    });
    var width = lanes.reduce(function (w, l) { return Math.max(w, l.x); }, inner), gutter = drawn ? width + 4 : 0; // az utolsó sáv és a sorok között marad egy kis köz
    function px(x) { return x - gutter - 10; }
    function pc(x) { return Math.round(x / M * 1e5) / 1e3 + '%'; }
    // Minden szakasz a sín kezdőpontja felől indul, így a közös nyomvonalon a szaggatás is egybeesik
    function seg(x1, y1, x2, y2) { return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/>'; }
    function tip(ch, core) { if (core) return edges[ch] - gap(ch) + (tap ? 9 : 5); var d = lines[ch >> 1].items ? Z.tip : PT_IN; return edges[ch] + (ch % 2 ? -d : d); }
    var out = '', pick = '', picked = tap && wiring.wire ? wireIndex(wiring.wire) : -1;
    order.forEach(function (b) {
      var halo = '', body = '', dots = '', f = b.from, kind = b.wires[0].w.kind, under = look(kind).under, seen = {};
      var lit = tap && wiring.src && b.wires.some(function (t) { return samePoint(t.w.from, wiring.src) || samePoint(t.w.to, wiring.src); });
      function dot(x, y) { if (!seen[x + y]) dots += '<circle class="dot' + (lit ? ' on' : '') + '" data-bus="' + esc(b.key) + '" cx="' + x + '" cy="' + y + '" r="2.6" fill="' + look(kind).color + '"/>'; seen[x + y] = true; }
      b.wires.forEach(function (t) {
        var ch = t.to.ch, ty = trackY(b, ch), s = '', x, fy = f && trackY(b, f.ch), on = tap && wiring.src && (samePoint(t.w.from, wiring.src) || samePoint(t.w.to, wiring.src)), n = p.wires.indexOf(t.w.wire);
        if (f) { x = pc(t.from.x); s += seg(x, tip(f.ch), x, fy); }
        if (!f || ch !== f.ch) {
          if (f) s += seg(x, fy, px(b.x), fy);
          x = px(b.x); if (!f && tap) s += seg(px(b.x0), b.y0, px(b.x0), b.y1) + seg(px(b.x0), b.y1, x, b.y1); // a betáp gombjától a saját sávjáig
          s += seg(x, f ? fy : tap ? b.y1 : b.y0, x, ty);
        }
        s += seg(x, ty, pc(t.to.x), ty) + seg(pc(t.to.x), ty, pc(t.to.x), tip(ch, t.to.core));
        halo += s; if (n === picked) pick = '<g class="pick">' + s + '</g><g' + wireAttrs(kind) + '>' + s + '</g>';
        body += '<g class="wire' + (on ? ' on' : '') + '" data-wire="' + n + '" data-from="' + esc(t.w.from.dev) + '" data-from-pt="' + esc(t.w.from.pt) + '" data-to="' + esc(t.w.to.dev) + '" data-to-pt="' + esc(t.w.to.pt) + '" data-kind="' + esc(kind) + '" data-bus="' + esc(b.key) + '"' + wireAttrs(kind) + '>' + s + '</g>';
      });
      // pötty ott, ahol a sín a leágazás mindkét oldalán továbbmegy
      function branch(ch, x) { var s = b.spans[ch]; if (!b.pack && x > s.min + .01 && x < s.max - .01) dot(pc(x), trackY(b, ch)); }
      if (f) branch(f.ch, f.x);
      b.wires.forEach(function (t) { branch(t.to.ch, t.to.x); });
      if (b.side && !b.pack) Object.keys(b.spans).forEach(function (ch) { var y = trackY(b, +ch); if ((b.from ? y > b.a : true) && y < b.b) dot(px(b.x), y); });
      // köteg: a közös szakasz vastag, az egyes erek vékonyan ágaznak ki belőle; ez nem kötési pont, ezért nincs pötty
      var pack = b.pack && b.wires.length > 1 ? Object.keys(b.spans).map(function (ch) { var z = b.spans[ch], y = trackY(b, +ch); return seg(b.side ? px(b.x) : pc(z.min), y, pc(z.max), y); }).join('') + (b.side ? seg(px(b.x), b.a, px(b.x), b.b) : '') : '';
      out += '<g class="bus' + (lit ? ' lit' : '') + '"><g class="halo">' + halo + '</g>' + (pack ? '<g class="pack" stroke="' + look(kind).color + '">' + pack + '</g>' : '') + (under ? '<g class="under" stroke="' + under + '">' + halo + '</g>' : '') + body + dots + '</g>';
    });
    out = !tap || wiresOn ? '<g class="lines">' + out + pick + '</g>' : ''; // kikapcsolva a szerkeszthető rajzon a helyük megmarad, így visszakapcsoláskor semmi nem mozdul el
    var combs = bars.filter(function (b) { return b.bar.row + b.bar.side in barY; }).map(function (b) { return barSVG(b, M, barY[b.bar.row + b.bar.side], tap); });
    var info = pointInfo(map, tap, bars), supply = !drawn ? '' : '<div class="supply"><span' + (tap ? ' style="left:' + (SUP_W * n + 4) + 'px;top:13px"' : '') + '>Betáp</span>' + main.map(function (x, i) {
      var on = info.used['main|' + x.id];
      return ptHTML(x.name, on, ptAttrs('main', x.id, 'bottom') + ' title="Betáp ' + esc(x.name) + '"' + (tap ? ' data-key="pt:main|' + esc(x.id) + '"' : ''), 'left:' + ptX(i) + 'px;top:' + (ptY(i) + head) + 'px', tap && tapInfo({ dev: 'main', pt: x.id }, on, info.can));
    }).join('') + '</div>';
    return { svg: '<svg class="wires" aria-hidden="true" height="' + Math.max(0, y - ROW_GAP) + '">' + ducts + combs.map(function (c) { return c.body; }).join('') + out + combs.map(function (c) { return c.text; }).join('') + '</svg>', supply: supply, gutter: gutter, head: head, lanes: lanesOf, up: up, down: down, cores: cores, combTop: function (r) { return barIn[r + 'top'] ? BAR_H : 0; }, tops: tops.concat(y) };
  }
  // Az FI jele a készüléken és a listákban: szám és szín; g: az ET.wires csoportja
  function fiMark(g, cls) {
    return '<i class="fib' + (cls || '') + '" style="--fc:' + (g.fi ? FI_COLORS[g.no % FI_COLORS.length] : '#475569') + '">' + (/^\d/.test(g.label) ? 'FI ' : '') + esc(g.label) + '</i>';
  }
  function fiGroups(w) { return w.groups.filter(function (g) { return g.fi; }); }
  // brief: rövidebb szöveg a nyomtatott rajzhoz, hogy egy oldalra férjen
  // Jelmagyarázat: a vezetők, az FI-k jele; a bekötetlen készülék jele kikapcsolt vezetékeknél is látszik
  function wireLegendHTML(p, brief) {
    var w = ET.wires(p), map = ET.wireMap(p), items = [], pen = p.meta.earthing === 'PEN';
    if (wiresOn) {
      var kinds = ET.supplyPoles(p.meta.supply, p.meta.earthing); if (pen) kinds = kinds.concat('N', 'PE');
      kinds.forEach(function (k) {
        var name = kindName(p, k), s = look(k), ln = '<line x1="0" y1="7" x2="30" y2="7"/>';
        items.push('<span class="cond"><svg class="wires key" width="30" height="14" aria-hidden="true">' + (s.under ? '<g stroke="' + s.under + '">' + ln + '</g>' : '') + '<g' + wireAttrs(k) + '>' + ln + '</g></svg>' + ptHTML(name, true) + ' ' + ({ N: 'nulla', PE: 'védőföld', PEN: 'közös nulla és föld' }[k] || 'fázis') + '</span>');
      });
    }
    var fis = fiGroups(w); if (fis.length) items.push('<span>' + fis.map(function (g) { return fiMark(g); }).join(' ') + ' melyik FI alatt van</span>');
    if (wiresOn && coresOn && ET.circuits(p).length) items.push('<span class="cond"><i class="core-key">' + ptHTML('N', true) + ptHTML('PE', true) + '</i> a kör kábelének N és PE ere; vastag vonal: több ér egy kötegben</span>');
    if (w.open.length) items.push('<span><i class="nofeed">✕</i>Nincs bekötve (' + w.open.length + ')</span>');
    if ((p.bars || []).length) items.push('<span class="cond"><svg class="wires key" width="30" height="16" aria-hidden="true"><path class="tine-key" d="M4 9V1h3v3h4V1h3v8zM18 9V6.5h8V9z"/><rect class="comb-b" x=".5" y="8.5" width="29" height="7" rx="2"/></svg>villás sín; ' + (brief ? '' : 'csonka villa: nem köt; ') + '✕: kihagyva, mert nem illik ide</span>');
    if (!items.length) return '';
    return '<div class="wire-legend"><div class="legend">' + items.join('') + '</div><p class="note">' +
      (wiresOn ? (brief ? '' : 'Minden vonal egy vezeték két csatlakozópont között; a telt pont bekötött, a pötty leágazás, pötty nélkül a vonalak csak keresztezik egymást. ') + (p.meta.supply === '3F' ? ['L1', 'L2', 'L3'].map(function (l) { return l + ' ' + look(l).name; }).join(', ') + '; nyomtatva a vonaluk mintája is eltér. ' : 'L ' + look('L').name + '. ') : '') +
      'A kismegszakítón a szám az áramkör, alatta annak az FI-nek a jele, amely alatt van; jel nélkül nincs előtte FI.</p></div>';
  }

  // opts.part: [első sor, utolsó sor]: csak ezek a sorok, a vezetékekből is csak az ide eső rész
  function cabinetHTML(p, opts) {
    opts = opts || {};
    var tap = !!opts.interactive, wires = ET.wires(p), map = ET.wireMap(p), bars = ET.barMap(p), wl = tap || wiresOn || bars.length || p.busbars ? wireLayout(p, tap || wiresOn ? map : null, tap) : null, info = Object.assign(pointInfo(map, tap, bars), { aim: opts.interactive && aim }), noFeed = {}, under = {}, groups = {};
    wires.open.forEach(function (d) { noFeed[d.id] = true; }); wires.groups.forEach(function (g) { groups[g.key] = g; });
    wires.links.forEach(function (l) { if (groups[l.group].fi) under[l.to] = groups[l.group]; });
    ET.rcds(p).forEach(function (f, i) { under[f.id] = { label: String(i + 1), no: i, fi: true, up: under[f.id] }; }); // az FI a saját jelét viseli
    var M = p.cabinet.modules, nos = circuitNos(p), marks = opts.marks || {};
    function cell(col, m, line, more) { return ' style="grid-column: ' + (col + 1) + ' / span ' + m + '; grid-row: ' + (line + 1) + (more ? '; ' + more : '') + '"'; }
    var total = Math.max(p.cabinet.rows, p.rows.length), rows = '', part = opts.part || [0, total - 1];
    function laneHTML(k) {
      var Z = sizes(tap), y = 0, out = ''; if (!wl || !wl.lanes[k].length) return '';
      wl.lanes[k].forEach(function (L) { L.items.forEach(function (x) { out += busbarHTML(p, x, L, y, info, marks[x.bar.id]); }); y += Z.head + L.up + Z.bus + L.down; });
      return '<div class="bb-lane" data-lane="' + k + '" style="height:' + y + 'px">' + out + '</div>';
    }
    for (var r = part[0]; r <= part[1]; r++) {
      rows += laneHTML(r);
      var row = p.rows[r] || [], used = ET.rowUsed(row), over = r >= p.cabinet.rows || used > M;
      var strip = '', end = 0, coreLines = {};
      // az üres modulhelyek a készülékek között is látszanak
      var blanks = function (to) { var s = ''; for (; end < to; end++) { s += '<span class="slot" aria-hidden="true"' + cell(end, 1, 0) + '></span>'; strip += '<span' + cell(end, 1, 0) + '></span>'; } return s; };
      var devs = ET.rowLayout(p, r).map(function (x) {
        var d = x.dev, m = x.m, t = ET.typeOf(d), lab = t.label(d.params), cat = ET.CATEGORIES[t.cat], pre = used > M ? '' : blanks(x.col), at = cell(x.col, m, x.line, '--cat: ' + cat.color);
        end = x.col + m;
        var title = fullName(d);
        if (d.circuit) title = nos[d.id] + '. kör · ' + (d.circuit.name || 'névtelen') + ' · ' + title;
        if (ET.ownData(d).label) title = ET.ownData(d).label + ' · ' + title;
        var fi = under[d.id], above = fi && fi.up !== undefined ? fi.up : d.type === 'fi' ? null : fi;
        if (above) title += ' · ' + above.name + ' alatt'; else if (d.circuit && d.type !== 'kombi' && !noFeed[d.id]) title += ' · nincs FI';
        if (noFeed[d.id]) title += ' · nincs bekötve';
        var cls = 'dev k-' + d.type + (d.type === 'fokapocs' && m < 2 ? ' slim' : '') + (m === 1 ? ' one' : '') + (marks[d.id] ? ' marked' : '') + (tap && sel === d.id ? ' sel' : '');
        strip += '<span' + (m === 1 ? ' class="one"' : '') + cell(x.col, m, x.line) + ' title="' + esc(stripText(p, d, nos)) + '">' + esc(stripText(p, d, nos)) + '</span>';
        // a pontok és a készülék közepe külön gomb: a pontok kötnek, a közepe a szerkesztőt nyitja
        var lift = wl && wl.cores && !x.line ? wl.combTop(r) : 0, cores = wl && wl.cores ? coresHTML(p, d, info, function (more) { return cell(x.col, m, x.line, more); }, lift) : '';
        if (cores && !coreLines[x.line]) { coreLines[x.line] = true; cores = '<div class="cores-bg" aria-hidden="true" style="grid-column: 1 / -1; grid-row: ' + (x.line + 1) + '; --lift:' + lift + 'px"></div>' + cores; }
        return pre + cores + '<div class="' + cls + '"' + at + (tap ? ' role="group" data-id="' + d.id + '" draggable="' + mouseDrag + '"' : '') +
          ' title="' + esc(title) + '" aria-label="' + esc(title) + '">' + (tap ? '<button type="button" class="core" data-act="sel" data-id="' + d.id + '" data-key="core:' + esc(d.id) + '" aria-pressed="' + (sel === d.id) + '" aria-label="' + esc(title) + '"></button>' : '') + faceHTML(d, lab, nos[d.id], pointsHTML(p, d, info)) +
          (fi ? fiMark(fi) : '') +
          (marks[d.id] ? '<span class="mark ' + marks[d.id] + '"></span>' : '') +
          (noFeed[d.id] ? '<i class="nofeed">✕</i>' : '') + '</div>';
      }).join('');
      var empties = used > M ? '' : blanks(M);
      rows += '<div class="cab-row' + (over ? ' over' : '') + '"><div class="cab-rowhead"><span>' + (r + 1) + '. sor' + (r >= p.cabinet.rows ? ' (nem fér el)' : '') + '</span><span>' + used + ' / ' + M + ' modul</span></div>' +
        '<div class="strip-top" aria-hidden="true">' + strip + '</div>' +
        '<div class="rail" data-row="' + r + '"' + (wl ? ' style="--up:' + wl.up[r] + 'px;--down:' + wl.down[r] + 'px"' : '') + '>' + devs + empties + (!tap ? '' : bars.filter(function (b) { return b.bar.row === r && b.bar.pos < M; }).map(function (b) {
          // a sín maga a vezetékek rajzán van, itt csak a megnyomható felülete
          var on = sheet && sheet.kind === 'bar' && sheet.id === b.bar.id;
          return '<button type="button" class="comb ' + b.bar.side + (on ? ' sel' : '') + '" data-bar="' + esc(b.bar.id) + '" data-act="bar" data-id="' + esc(b.bar.id) + '" draggable="' + mouseDrag + '" aria-label="' + esc(barName(b.bar)) + '"' + cell(b.bar.pos, Math.min(b.bar.len, M - b.bar.pos), 0) + '></button>';
        }).join('')) + '</div></div>';
    }
    if (part[1] === total - 1) rows += laneHTML(total);
    var enc = p.cabinet.enclosure && ET.enclosure(p.cabinet.enclosure);
    var cls = 'cab' + (enc ? ' st-' + enc.style + (enc.door === 'füst' ? ' door-fust' : '') + (enc.mount === 'Süllyesztett' ? ' flush' : '') : '') + (wl ? ' wired' : '') + (tap ? ' tap' : '');
    return '<div class="' + cls + '" style="--m:' + M + (wl ? ';--gutter:' + wl.gutter + 'px;--head:' + wl.head + 'px' : '') + '"><div class="cab-in">' + (wl && !part[0] ? wl.supply : '') + rows + (!wl ? '' : opts.part ? '<div class="wire-cut"><div style="top:' + -wl.tops[part[0]] + 'px">' + wl.svg + '</div></div>' : wl.svg) + '</div>' + (enc ? '<div class="cab-brand">' + esc(enc.brand + ' ' + enc.series) + ' · ' + esc(enc.ref) + '</div>' : '') + '</div>';
  }
  function legendHTML() {
    return '<div class="legend">' + ['ka', 'fo', 'tv', 'fi', 'mcb', 'egy'].map(function (k) { return '<span><i style="background:' + ET.CATEGORIES[k].color + '"></i>' + ET.CATEGORIES[k].name + '</span>'; }).join('') + '</div>';
  }

  // Keskeny sáv a képernyő alján, csak ha van kijelölt pont vagy vezeték, vagy épp elkészült egy kötés: mi a kiindulás, és mit lehet tenni
  function barShown() { return view.name === 'proj' && view.tab === 'szekreny' && !!(wiring.src || wiring.wire || (wiring.done && !sel)); }
  function wiringBar() {
    if (!barShown()) return '';
    var s = wiring.src, w = wiring.wire, d = wiring.done, many = wiring.tap ? wiring.tap.list.length : 0;
    var btn = function (act, name, cls) { return '<button class="btn ' + (cls || '') + '" data-act="' + act + '" data-key="act:' + act + '">' + name + '</button>'; };
    var tx = function (small, main) { return '<div class="tx" role="status"><span class="small muted">' + small + '</span><b>' + esc(main) + '</b></div>'; };
    var html = w ? tx(wiring.linked ? 'Már össze vannak kötve' : many > 1 ? 'Vezeték (' + (wiring.tap.k + 1) + '/' + many + ') · újra: másik' : 'Kijelölt vezeték', wireName(w)) + btn('wirecut', ic('trash', 'sm') + ' Törlés', 'danger') + btn('wirekeep', 'Mégse')
      : s ? tx(wiring.hold ? 'Minden megnyomott pont ide kerül' : 'Innen kötsz, nyomd meg a másikat', pointName(s)) + btn('wireoff', wiring.hold ? 'Kész' : 'Mégse', wiring.hold ? 'primary' : '')
        : tx('Összekötve', pointName(d.a) + ' – ' + pointName(d.b)) + btn('wiremore', 'Innen többet is');
    return '<section class="card wiring-bar" aria-label="Bekötés">' + html + '</section>';
  }
  function unwire() { wiring = noWiring(); render(); }
  // Nyomás a rajzon. A készülék felső és alsó sávja a legközelebbi ottani pontját jelenti, a közepe a szerkesztőt nyitja; a készülékeken kívül
  // vezeték jelölhető ki. target: a megnyomott elem; keyed: billentyűzettel, tehát nincs helye
  var BAND = 44, NEAR = 16;
  function bandPoint(dev, x, y) {
    var b = dev.getBoundingClientRect(), h = Math.min(BAND, b.height / 3), side = y < b.top + h ? 'top' : y > b.bottom - h ? 'bottom' : null, best = null, bd = Infinity;
    if (side) dev.querySelectorAll('.pt[data-side="' + side + '"]').forEach(function (p) {
      var c = p.getBoundingClientRect(), d = Math.abs((c.left + c.right) / 2 - x); if (d < bd) { bd = d; best = p; }
    });
    return best;
  }
  // Nyomás a gyűjtősínen: a megnyomott furat, vagy ha foglalt, a legközelebbi szabad. near: a furat sorszáma, törtszám is lehet
  function tapBusbar(id, near) {
    var s = wiring.src, hold = wiring.hold, w = s && s.dev !== id && ET.busbarWire(P, id, s), h = ET.freeHole(P, id, near);
    if (w) { // ez a kettő már össze van kötve, bármelyik furaton
      sel = aim = null; wiring = noWiring(); wiring.wire = { a: w.a, b: w.b }; wiring.linked = true; if (hold) { wiring.src = s; wiring.hold = true; } render(); return;
    }
    if (!h) { toast(fullText(id), 6000); return; }
    if (s && s.dev === id && s.pt !== h) { wiring.src = { dev: id, pt: h }; render(); return; } // a kiindulás másik furatba kerül
    tapPoint({ dev: id, pt: h }, 'both');
  }
  function fullText(id) { var b = ET.findBusbar(P, id); return ET.devName(P, b) + ': mind a(z) ' + b.holes + ' furata foglalt. Vegyél le róla vezetéket, állíts be több furatot, vagy vegyél fel még egy sínt.'; }
  function busbarNear(bb, x) { var b = bb.querySelector('.bb-b').getBoundingClientRect(); return (x - b.left) / b.width * ET.findBusbar(P, bb.getAttribute('data-busbar')).holes + .5; }
  // A sorozatos kötés következő kiindulása: gyűjtősínnél a következő szabad furat, mert egy furatba egy vezeték fér; null: a sín tele van
  function nextFrom(e, p) { p = p || P; if (!ET.findBusbar(p, e.dev)) return e; var h = ET.freeHole(p, e.dev, +e.pt.slice(1)); return h && { dev: e.dev, pt: h }; }
  function cabTap(target, x, y, keyed) {
    if (wideShut && !keyed) { wideShut = false; return; } // ez a nyomás csak a szélesség ablakát zárta be
    var bb = target.closest('.bb');
    if (bb) {
      var bid = bb.getAttribute('data-busbar'), hole = target.closest('.pt');
      if (target.closest('.bb-h')) editBusbar(bid); else tapBusbar(bid, keyed && hole ? +hole.getAttribute('data-pt').slice(1) : busbarNear(bb, x));
      return;
    }
    var pt = target.closest('.pt'), dev = target.closest('.dev[data-id]'), comb = target.closest('.comb'), core = target.closest('.cores');
    if (core && !keyed) pt = corePoint(core, x);
    if (!pt && dev && !keyed) pt = bandPoint(dev, x, y);
    if (pt) { tapPoint({ dev: pt.getAttribute('data-dev'), pt: pt.getAttribute('data-pt') }, pt.getAttribute('data-side')); return; }
    if (dev) { editDevice(dev.getAttribute('data-id')); return; }
    if (comb) {
      if (!wiring.src || keyed) { editBar(comb.getAttribute('data-bar')); return; }
      // kijelölt pontnál a megnyomott villa pontja számít
      var tines = ET.barMap(P).filter(function (b) { return b.bar.id === comb.getAttribute('data-bar'); })[0], cb = comb.getBoundingClientRect(), n = Math.min(tines.bar.len, P.cabinet.modules - tines.bar.pos);
      var t = tines.tines[Math.min(n - 1, Math.max(0, Math.floor((x - cb.left) / cb.width * n)))];
      if (t.state === 'on') tapPoint({ dev: t.dev, pt: t.pt }, tines.bar.side); else toast('Ez a villa nem ér csatlakozóponthoz, ezért ide nem lehet kötni.');
      return;
    }
    if (!wiring.src) { tapWire(x, y); return; }
    // kijelölt pontnál az erek fölé csúszott ujj is az eret, a készülék mellé csúszott ujj is a pontot jelenti, távolabb a kijelölés megszűnik
    var over = Array.prototype.filter.call(app.querySelectorAll('.cab .cores'), function (d) { var b = d.getBoundingClientRect(); return x >= b.left && x <= b.right && y < b.top && b.top - y <= NEAR; })[0];
    if (over) { pt = corePoint(over, x); tapPoint({ dev: pt.getAttribute('data-dev'), pt: pt.getAttribute('data-pt') }, 'cable'); return; }
    var near = Array.prototype.filter.call(app.querySelectorAll('.cab .dev[data-id]'), function (d) {
      var b = d.getBoundingClientRect(); return x >= b.left && x <= b.right && (y < b.top ? b.top - y : y - b.bottom) <= NEAR;
    })[0];
    var bus = !near && Array.prototype.filter.call(app.querySelectorAll('.cab .bb-b'), function (d) {
      var b = d.getBoundingClientRect(); return x >= b.left && x <= b.right && (y < b.top ? b.top - y : y - b.bottom) <= NEAR;
    })[0];
    if (bus) { bus = bus.closest('.bb'); tapBusbar(bus.getAttribute('data-busbar'), busbarNear(bus, x)); return; }
    if (near && (pt = bandPoint(near, x, y))) tapPoint({ dev: pt.getAttribute('data-dev'), pt: pt.getAttribute('data-pt') }, pt.getAttribute('data-side')); else unwire();
  }
  // Első pont: kijelölés; újra megnyomva megszűnik; másik pont: összekötés, és a kijelölés magától megszűnik (hold: marad)
  function tapPoint(e, side) {
    var s = wiring.src, hold = wiring.hold, w = s && { a: s, b: e };
    sel = aim = null; wiring = noWiring();
    if (!s) {
      wiring.src = e;
      if (!wiresOn) { wiresOn = true; LS.set('et.wires', true); toast('A vezetékek újra látszanak, hogy lásd, mit kötsz össze.'); }
      render(); return;
    }
    if (samePoint(s, e)) { render(); return; }
    if (wireIndex(w) >= 0) { wiring.wire = w; wiring.linked = true; if (hold) { wiring.src = s; wiring.hold = true; } render(); return; }
    var at = ptBox(e, side), res = commitOp(function (p) { return ET.connect(p, s, e); });
    if (!res.ok || hold) { wiring.src = s; wiring.hold = hold; }
    if (!res.ok) { render(); toast(res.error + ' A kijelölt pont maradt: ' + pointName(s) + '.', 6000); return; }
    if (!hold) wiring.done = w;
    else if (!(wiring.src = nextFrom(s))) { wiring = noWiring(); toast(fullText(s.dev), 6000); }
    steady(at, e, side);
  }
  function ptBox(e, side) {
    var el = Array.prototype.filter.call(app.querySelectorAll('.cab .pt'), function (x) { return x.getAttribute('data-dev') === e.dev && x.getAttribute('data-pt') === e.pt && (!side || x.getAttribute('data-side') === side); })[0];
    return el && el.getBoundingClientRect();
  }
  // A vezetékek sávja kötéskor és törléskor magasabb vagy alacsonyabb lehet: a megadott pont maradjon ott, ahol volt
  function steady(at, e, side) {
    flushRender();
    var now = ptBox(e, side); if (!at || !now) return;
    window.scrollBy(0, now.top - at.top); app.querySelector('.cab-wrap').scrollLeft += now.left - at.left;
  }
  // A megnyomás környékén futó vezetékek közül a legközelebbi; ugyanott újra megnyomva a következő (a közös sínen futók egymáson vannak)
  var WIRE_REACH = 24;
  function tapWire(x, y) {
    var cab = app.querySelector('.cab').getBoundingClientRect(), near = [], old = wiring.tap, k = 0; sel = null;
    app.querySelectorAll('.cab .wire').forEach(function (g) {
      var d = Infinity, end = 0;
      g.querySelectorAll('line').forEach(function (l) {
        var b = l.getBoundingClientRect(), dx = Math.max(b.left - x, x - b.right, 0), dy = Math.max(b.top - y, y - b.bottom, 0);
        d = Math.min(d, Math.sqrt(dx * dx + dy * dy)); end = Math.abs(b.left - x) + Math.abs(b.top - y);
      });
      if (d <= WIRE_REACH) near.push({ d: Math.round(d), end: end, w: P.wires[+g.getAttribute('data-wire')] });
    });
    if (!near.length) { unwire(); return; }
    near.sort(function (a, b) { return a.d - b.d || a.end - b.end; });
    var list = near.map(function (n) { return { a: n.w.a, b: n.w.b }; });
    x -= cab.left; y -= cab.top;
    if (old && wiring.wire && Math.abs(old.x - x) < 20 && Math.abs(old.y - y) < 20) { list = old.list.filter(function (w) { return wireIndex(w) >= 0; }); x = old.x; y = old.y; k = (old.k + 1) % list.length; }
    wiring = noWiring(); wiring.wire = list[k]; wiring.tap = { x: x, y: y, k: k, list: list }; render();
  }
  function cutWire(w) {
    var name = wireName(w), res = commitOp(function (p) { return ET.disconnect(p, w); });
    toast(res.ok ? 'Vezeték törölve: ' + name : res.error);
    return res.ok;
  }

  function szekrenyTab(res) {
    var marks = ET.issuesByDevice(res);
    var f = sel && !wiring.src && !wiring.wire && ET.find(P, sel), selbar;
    if (f) {
      var d = f.dev, t = ET.typeOf(d), nos = circuitNos(P);
      var sub = d.circuit ? nos[d.id] + '. kör · ' + (d.circuit.name || 'nincs megnevezés') + ' · ' + (ET.CIRCUIT_TYPES[d.circuit.ctype] || {}).name : t.name;
      sub = [ET.ownData(d).label, sub, ET.makerOf(d)].filter(Boolean).join(' · ');
      selbar = '<section class="card selbar" aria-label="Kiválasztott készülék"><div class="info"><span class="bar" style="background:' + ET.CATEGORIES[t.cat].color + '"></span><div style="flex:1;min-width:0"><b>' + esc(fullName(d)) + '</b><div class="small muted">' + esc(sub) + '</div></div>' +
        '<button class="icon-btn" data-act="desel" aria-label="Kijelölés megszüntetése">' + ic('x') + '</button></div>' +
        '<div class="acts"><button class="btn" data-act="move" data-dir="-1" aria-label="Mozgatás balra">' + ic('left') + '</button>' +
        '<button class="btn" data-act="move" data-dir="1" aria-label="Mozgatás jobbra">' + ic('right') + '</button>' +
        '<button class="btn" data-act="edit" data-id="' + d.id + '" aria-label="Szerkesztés">' + ic('edit', 'sm') + '</button>' +
        '<button class="btn" data-act="dup" aria-label="Másolat">' + ic('copy', 'sm') + '</button>' +
        '<button class="btn danger" data-act="del" aria-label="Törlés">' + ic('trash', 'sm') + '</button></div></section>';
    } else selbar = '<p class="note" style="margin:0">Bökj egy készülék közepére a szerkesztéshez, mozgatáshoz, másoláshoz vagy törléshez. A szélességéhez tartsd rajta az ujjad, amíg megemelkedik, és engedd el; áthelyezéshez ugyanígy fogd meg, és húzd bármelyik modulhelyre, gépen egérrel húzd. Az üres hely megmarad. Vezeték törléséhez nyomd meg a vezetéket.</p>';
    var quick = [['mcb', 'Kismegszakító'], ['fi', 'FI-relé'], ['kombi', 'FI/kismegszakító'], ['vakfedel', 'Vakfedél']].map(function (q) {
      return '<button class="chip" data-act="add" data-type="' + q[0] + '">' + ic('plus', 'sm') + ' ' + q[1] + '</button>';
    }).join('') + '<button class="chip" data-act="addmenu">' + ic('plus', 'sm') + ' Továbbiak…</button>';
    return window.HomePlan.notice(P) + '<p class="wire-how">Kötéshez nyomj meg egy csatlakozópontot a készülék tetején vagy alján, aztán a másikat. Sorba kötéshez a kijelölt pontról húzz végig a többin.</p>' +
      '<div class="cab-nav"><button type="button" class="nav-map" data-act="navmap" data-key="act:navmap" aria-label="Áttekintő: ugrás a szekrény másik részére">' + miniSVG(miniOf(P)) + '<i aria-hidden="true"></i></button><div class="nav-tx"><b></b><span>' + res.stats.free + ' szabad modul</span></div>' +
      '<button class="btn" data-act="addmenu" data-key="act:navadd">' + ic('plus', 'sm') + ' Készülék</button></div>' +
      '<div class="cab-wrap">' + cabinetHTML(P, { interactive: true, marks: marks }) + '</div>' +
      '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">' + legendHTML() + '<span class="small muted">' + fmt(res.stats.reservePct, 0) + ' % tartalék (' + res.stats.free + ' modul)</span></div>' +
      '<div class="wire-bar"><div class="chips"><button class="chip toggle" data-act="wires" data-key="act:wires" role="switch" aria-checked="' + wiresOn + '"><i aria-hidden="true"></i>Vezetékek</button><button class="chip toggle" data-act="cores" data-key="act:cores" role="switch" aria-checked="' + coresOn + '"><i aria-hidden="true"></i>Körök N és PE</button>' + (V3.ready() ? '<button class="chip toggle" data-act="fi3d" data-key="act:fi3d" role="switch" aria-checked="' + fi3d + '"><i aria-hidden="true"></i>3D</button>' : '') + '</div>' + wireLegendHTML(P) + '</div>' +
      selbar + (P.bars ? '<div class="bars-list"><div class="h2">Villás sínek</div><div class="chips">' + P.bars.slice().sort(function (a, b) { return a.row - b.row || a.pos - b.pos; }).map(function (b) {
        return '<button class="chip" data-act="bar" data-id="' + esc(b.id) + '">' + ic('edit', 'sm') + ' ' + esc(barName(b)) + '</button>'; }).join('') + '</div></div>' : '') + (P.busbars ? '<div class="bars-list"><div class="h2">Nulla- és PE-sínek</div><p class="note" style="margin:0">Kötéshez nyomd meg a sín bármelyik furatát. Áthelyezéshez tartsd rajta az ujjad, majd húzd bármelyik sor fölé vagy alá; a nevére nyomva szerkeszthető.</p><div class="chips">' + P.busbars.slice().sort(function (a, b) { return a.lane - b.lane; }).map(function (b) {
        return '<button class="chip" data-act="busbar" data-id="' + esc(b.id) + '">' + ic('edit', 'sm') + ' ' + esc(ET.devName(P, b) + ', ' + laneName(b.lane)) + '</button>'; }).join('') + '</div></div>' : '') + '<div style="display:flex;flex-direction:column;gap:8px"><div class="h2">Készülék hozzáadása</div><div class="chips">' + quick + '</div></div>' + wiringBar();
  }

  // ---------- Körök ----------
  function korokTab(res) {
    var circs = ET.circuits(P), marks = ET.issuesByDevice(res), k = num(P.meta.simultaneity, 1), groups = [], by = {};
    var totalP = circs.reduce(function (s, c) { return s + num(c.dev.circuit.power); }, 0);
    circs.forEach(function (c) {
      var f = ET.rcdOf(P, c.dev), key = f ? f === c.dev ? 'kombi' : f.id : ET.feedOf(P, c.dev) ? 'nincs' : 'nyitott';
      if (!by[key]) groups.push(by[key] = { key: key, rcd: f, list: [] });
      by[key].list.push(c);
    });
    // elöl az FI-k a sorszámuk szerint, a végén, ami nincs FI alatt vagy nincs bekötve
    var order = ET.rcds(P).map(function (f) { return f.id; }), rank = function (g) { var i = order.indexOf(g.key); return i >= 0 && g.key !== 'kombi' ? i : { kombi: 1000, nincs: 1001, nyitott: 1002 }[g.key]; };
    groups.sort(function (a, b) { return rank(a) - rank(b); });
    var body = groups.map(function (g) {
      var f = g.rcd, own = g.key === 'kombi', name = own ? 'Saját FI (kombi)' : f ? ET.rcdName(P, f) : g.key === 'nincs' ? 'FI nélkül' : 'Nincs bekötve';
      if (f && !own && f.type === 'kombi') name = ET.rcdName(P, f, g.list[0].dev);
      var data = f && !own ? [f.params.In + ' A', f.params.idn + ' mA', f.params.rtype + ' típus'].join(', ') : g.key === 'nincs' ? 'nincs előttük FI-relé' : g.key === 'nyitott' ? 'a Szekrény lapon kötheted be' : '';
      var bad = f && !own ? res.issues.filter(function (i) { return i.level !== 'tip' && !i.quiet && (i.id === f.id || (i.items || []).some(function (x) { return x.id === f.id; })); })[0] : null, text = bad && bad.title.replace(new RegExp('^' + name + ': '), '');
      return '<tbody><tr class="grp"><th colspan="11" scope="rowgroup"><span class="gn">' + esc(name) + '</span><span class="gd">' + esc(data) + '</span>' + (bad ? showBtn('state ' + (bad.level === 'error' ? 'err' : 'warn'), f.id, bad.pt, text.charAt(0).toUpperCase() + text.slice(1)) : '') + '</th></tr>' + g.list.map(row).join('') + '</tbody>';
    }).join('');
    function row(c) {
      var d = c.dev, ci = d.circuit, ct = ET.CIRCUIT_TYPES[ci.ctype] || {}, prot = ET.protectionText(P, d), vd = ET.vdrop(d);
      var phase = ET.is3P(d) ? '3F' : P.meta.supply === '1F' ? 'L1' : ci.phase;
      var cable = ci.cable + ' ' + (ET.is3P(d) ? '5' : '3') + '×' + fmt(num(ci.cs)) + ' mm²';
      var st = marks[d.id] ? '<span class="dot ' + marks[d.id] + '" title="' + { error: 'Hiba', warn: 'Figyelmeztetés', tip: 'Javaslat' }[marks[d.id]] + '"></span>' : '<span class="dot ok" title="Rendben"></span>';
      return '<tr class="row" data-act="edit" data-id="' + d.id + '" tabindex="0"><td class="no">' + window.HomeCircuits.number(P, d.id, c.no) + '</td><td class="nm">' + esc(ci.name || 'Névtelen kör') + '</td>' +
        '<td>' + esc(ct.name || '') + '</td><td>' + esc(d.params.char + d.params.In) + (d.type === 'kombi' ? ' FI' : '') + '</td><td>' + esc(phase) + '</td><td>' + esc(cable) + '</td><td>' + (num(ci.length) ? fmt(num(ci.length), 0) + ' m' : '–') + '</td>' +
        '<td>' + (num(ci.power) ? fmt(num(ci.power)) + ' kW' : '–') + '</td><td>' + esc(prot) + '</td><td>' + (vd !== null ? fmt(vd) + ' %' : '–') + '</td><td class="st">' + st + '</td>' +
        '<td class="m1">' + esc(d.params.char + d.params.In) + ' · ' + esc(ct.name || '') + ' · ' + esc(phase) + (/^FI \d+$/.test(prot) ? '' : ' · ' + esc(prot)) + '</td>' +
        '<td class="m2">' + esc(cable) + (num(ci.length) ? ' · ' + fmt(num(ci.length), 0) + ' m' : '') + (num(ci.power) ? ' · ' + fmt(num(ci.power)) + ' kW' : '') + (vd !== null ? ' · <span class="nw">ΔU ' + fmt(vd) + ' %</span>' : '') + '</td></tr>';
    }
    var L = res.stats.phases;
    var phaseStat = P.meta.supply === '3F' ? '<div class="stat"><span>Fázisok (A)</span><b>' + fmt(L.L1, 0) + ' / ' + fmt(L.L2, 0) + ' / ' + fmt(L.L3, 0) + '</b></div>' : '';
    return '<div class="stats"><div class="stat"><span>Körök</span><b>' + circs.length + '</b></div><div class="stat"><span>Beírt teljesítmény</span><b>' + fmt(totalP) + ' kW</b></div>' +
      '<div class="stat"><span>Egyidejűséggel</span><b>' + fmt(totalP * k) + ' kW · ' + fmt(res.stats.maxPhase, 0) + ' A</b></div>' + phaseStat + '</div>' +
      (circs.length ? '<section class="card tablecard"><table class="ctable"><thead><tr><th>#</th><th>Megnevezés</th><th>Típus</th><th>Kismegsz.</th><th>Fázis</th><th>Kábel</th><th>Hossz</th><th>Telj.</th><th>FI</th><th>ΔU</th><th class="st"><span class="sr">Állapot</span></th></tr></thead>' + body + '</table></section>'
        : '<div class="card empty-state">Még nincs kör. Tegyél kismegszakítót a szekrénybe, vagy add hozzá itt.</div>') +
      '<button class="btn primary big" data-act="newcircuit">' + ic('plus') + ' Új kör</button>' +
      '<p class="note" style="margin:0">A kör sorszáma a szekrényben elfoglalt helyét követi. Egy körre bökve szerkesztheted.</p>';
  }

  // ---------- Ellenőrzés ----------
  // Ugrás a rajzra, a készülékhez, illetve a megadott pontjához
  function showBtn(cls, id, pt, text) { return '<button class="' + cls + '" data-act="show" data-id="' + esc(id) + '"' + (pt ? ' data-pt="' + esc(pt) + '"' : '') + '>' + esc(text) + '</button>'; }
  // Közös jelzés készülékei; sok készüléknél összecsukva, hogy ne árasszák el a képernyőt
  function showList(items) {
    var list = '<div class="chips">' + items.map(function (x) { return showBtn('chip', x.id, x.pt, x.name); }).join('') + '</div>';
    return items.length > 5 ? '<details class="more"><summary>Megmutatom egyenként (' + items.length + ')</summary>' + list + '</details>' : list;
  }
  function ellenorzesTab(res) {
    var icons = { error: 'xc', warn: 'alert', tip: 'info' }, groups = { error: 'Hibák', warn: 'Figyelmeztetések', tip: 'Javaslatok' };
    var out = '<div class="counts"><div class="count err"><b>' + res.count.error + '</b><span>hiba</span></div><div class="count warn"><b>' + res.count.warn + '</b><span>figyelm.</span></div>' +
      '<div class="count tip"><b>' + res.count.tip + '</b><span>javaslat</span></div><div class="count ok"><b>' + res.passed.length + '</b><span>rendben</span></div></div>';
    ['error', 'warn', 'tip'].forEach(function (lv) {
      var list = res.issues.filter(function (i) { return i.level === lv; });
      if (!list.length) return;
      out += '<div class="h2">' + groups[lv] + '</div>' + list.map(function (i) {
        return '<article class="issue ' + lv + '"><span class="ii">' + ic(icons[lv], 'sm') + '</span><div class="ib"><b>' + esc(i.title) + '</b><p>' + esc(i.text) + '</p>' +
          (i.items ? showList(i.items) : i.id ? showBtn('linkbtn', i.id, i.pt, 'Megmutatom a szekrényben') : '') + '</div></article>';
      }).join('');
    });
    if (!res.issues.length) out += '<div class="card" style="align-items:center;text-align:center"><span style="color:var(--ok)">' + ic('check') + '</span><b>Nem találtam hibát.</b></div>';
    if (res.passed.length) out += '<details class="passed card"><summary>' + ic('check', 'sm') + ' ' + res.passed.length + ' ellenőrzés rendben</summary><ul>' + res.passed.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></details>';
    out += '<p class="note" style="margin:0;text-align:center">Tájékoztató jellegű ellenőrzés az MSZ HD 60364 alapján és a <a href="#/beallitasok">saját szabályaid</a> szerint. A végső felelősség a tervezőé.</p>';
    return out;
  }

  // ---------- Anyag ----------
  // A lakás anyagjegyzékéből hiányzó és a csak tájékoztató sorok (js/home-bom.js); lakás nélkül üres
  function bomNotes(b) {
    function list(l, name, c) { return l && l.length ? '<div class="bom-notes' + c + '"><b>' + name + '</b><ul>' + l.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' : ''; }
    return list(b.lacks, 'Hiányzik a jegyzékből', ' warn') + list(b.info, 'Tájékoztató, nincs az árban', '');
  }
  // Egységár fillérrel, ha van: 97,5 Ft
  function unitMoney(v) { return v % 1 ? fmt(v, 2) + ' Ft' : ET.money(v); }
  function anyagTab() {
    var mine = hostPrices(), b = ET.bom(P, settings, mine), grp = '', open = mine ? b.items.filter(function (i) { return !i.price && !i.host; }).length : 0, bare = b.items.filter(function (i) { return i.host && !i.price && !i.host.skip; }).length;
    var rows = b.items.map(function (i) {
      var g = i.group !== grp ? '<tr class="grp"><td colspan="4">' + esc(i.group) + '</td></tr>' : ''; grp = i.group;
      var full = i.name + (i.own ? ', ' + i.article : '');
      var art = i.own ? '<span class="art own">' + esc(i.article) + '</span>' + (i.inherited ? '<span class="small muted">A gyártó nélküli tétel ára, átírható</span>' : '')
        : '<input class="art" data-key="art:' + esc(i.key) + '" value="' + esc(i.article) + '" placeholder="+ gyártó / cikkszám" aria-label="Gyártó és cikkszám: ' + esc(i.name) + '">';
      if (i.host && i.host.name) art += '<span class="small muted detail">Saját anyag: ' + esc(i.host.name) + '</span>';
      return g + '<tr class="it"><td class="nm">' + esc(i.name) + (i.detail ? '<span class="small muted detail">' + esc(i.detail) + '</span>' : '') + art + '</td><td class="q">' + fmt(i.qty, 2) + ' ' + esc(i.unit) + '</td>' +
        (i.host && (i.price || i.host.skip) ? '<td class="pr own">' + (i.price ? '<b>' + unitMoney(i.host.price) + '</b><span class="small muted"> / ' + esc(i.host.unit) + '</span>' : '') + '</td>' :
        '<td class="pr"><span class="ctl"><input inputmode="decimal" data-key="price:' + esc(i.key) + '" value="' + (i.price ? i.price : '') + '" placeholder="ár" aria-label="' + netto('egységár') + ': ' + esc(full) + '"><span class="unit">Ft</span></span></td>') +
        '<td class="tt">' + (i.price ? ET.money(i.total) : !mine ? '–' : '<span class="small muted">' + (!i.host ? 'nincs párosítva' : i.host.skip ? 'nem kell' : 'nincs eladási ára') + '</span>') + '</td></tr>';
    }).join('');
    var labor = P.labor.map(function (l) {
      var bl = b.labor.filter(function (x) { return x.id === l.id; })[0] || { qty: 0, total: 0 };
      var qtyVal = l.auto ? (l.qtyOverride !== undefined && l.qtyOverride !== null && l.qtyOverride !== '' ? l.qtyOverride : bl.qty) : l.qty;
      return '<div class="labor"><span class="ctl nmf"><input data-key="labor:' + l.id + ':name" value="' + esc(l.name) + '" aria-label="Munkadíj megnevezése"></span>' +
        '<span class="ctl"><input inputmode="decimal" data-key="labor:' + l.id + ':qty" value="' + esc(String(qtyVal).replace('.', ',')) + '" aria-label="Mennyiség"><span class="unit">' + esc(l.unit) + '</span></span>' +
        '<span class="ctl"><input inputmode="decimal" data-key="labor:' + l.id + ':price" value="' + (num(l.price) || '') + '" placeholder="ár" aria-label="Egységár"><span class="unit">Ft</span></span>' +
        '<button class="icon-btn" data-act="labordel" data-id="' + l.id + '" aria-label="Sor törlése">' + ic('trash', 'sm') + '</button></div>';
    }).join('');
    var t = b.totals;
    var noCo = !settings.company.name ? '<p class="note" style="margin:0">A céges adataidat a <a href="#/beallitasok">Beállításokban</a> adhatod meg, ezek kerülnek a dokumentáció fejlécébe.</p>' : '';
    var give = hostHtml('bom', P); // a befogadó programban ez a következő lépés, ezért felül van; ott a saját árak számítanak
    return (give ? '<div class="outs">' + give + '</div>' : '') + '<section class="card"><div class="h2">Anyagjegyzék</div><table class="bom"><thead><tr><th>Megnevezés</th><th>Menny.</th><th>' + netto('egységár') + '</th><th class="tt">Összesen</th></tr></thead><tbody>' + rows + '</tbody></table>' + bomNotes(b) +
      '<p class="note" style="margin:0">' + (mine ? 'Az árak a saját anyagaid bruttó eladási árai, az árajánlat is ezekkel számol.' + (open ? ' ' + open + ' tétel még nincs párosítva, ezért nincs ára: fent, az „Átvitel az árajánlatba” gombbal párosíthatod.' : '') + (bare ? ' ' + bare + ' párosított anyagnak nincs eladási ára.' : '') :
        give ? 'Az árajánlat a saját anyagaid árával számol, ide nem kell árat írnod.' : 'Az árakat a saját árlistádba menti a program, a következő tervnél már magától kitölti. ') + (b.missingPrices && !give ? b.missingPrices + ' tételnek még nincs ára.' : '') +
      (b.items.some(function (i) { return i.own; }) ? ' A készüléknél megadott gyártó és cikkszám a készülék szerkesztőjében írható át.' : '') + '</p></section>' +
      '<section class="card"><div class="h2">Munkadíj</div>' + labor + '<button class="btn" data-act="laboradd">' + ic('plus', 'sm') + ' Munkadíj sor</button>' +
      '<p class="note" style="margin:0">„Áramkör bekötése” mennyisége magától követi a körök számát, de átírhatod.</p></section>' +
      '<section class="card"><div class="h2">Összesítés</div><div class="totals"><div><span>Anyag</span><b>' + ET.money(t.material) + '</b></div><div><span>Munkadíj</span><b>' + ET.money(t.labor) + '</b></div>' +
      '<div><span>' + netto('összesen') + '</span><b>' + ET.money(t.net) + '</b></div><div><span>' + (t.vat ? 'ÁFA ' + t.vat + ' %' : 'Alanyi adómentes') + '</span><b>' + ET.money(t.vatAmount) + '</b></div>' +
      '<div class="grand"><span>Végösszeg</span><span>' + ET.money(t.gross) + '</span></div></div>' + noCo + '</section>' +
      '<div class="h2">Kimenetek</div><div class="outs">' +
      '<a class="out" href="' + to('nyomtat') + '"><span class="oi">' + ic('pdf') + '</span><span style="flex:1"><b>Dokumentáció (PDF)</b><span>Rajz, áramkörök, anyagjegyzék, ellenőrzés</span></span></a>' +
      '<a class="out" href="' + to('egyvonalas') + '"><span class="oi">' + ic('link') + '</span><span style="flex:1"><b>Egyvonalas rajz</b><span>A tervből magától készül, egy A4-es lapon</span></span></a>' +
      '<button class="out" data-act="csv"><span class="oi">' + ic('sheet') + '</span><span style="flex:1"><b>Excel export</b><span>Anyagjegyzék és munkadíj táblázatként</span></span></button>' +
      '<a class="out" href="' + to('felirat') + '"><span class="oi">' + ic('tag') + '</span><span style="flex:1"><b>Feliratcsík</b><span>Valós méretben, 17,5 mm / modul</span></span></a></div>';
  }

  // ---------- Beállítások ----------
  function settingsView() {
    var co = settings.company, R = settings.rules;
    var maxRows = ET.CS.map(function (cs) {
      return '<tr><td>' + fmt(cs) + ' mm²</td><td>' + '<span class="ctl"><select data-key="set:rules/maxMcb/' + cs + '" data-num="1" aria-label="Legnagyobb kismegszakító ' + fmt(cs) + ' mm²-hez">' +
        [6, 10, 13, 16, 20, 25, 32, 40, 50, 63, 80, 100].map(function (a) { return '<option' + (num(R.maxMcb[cs]) === a ? ' selected' : '') + '>' + a + '</option>'; }).join('') + '</select><span class="unit">A</span></span></td>' +
        '<td class="muted">kb. ' + fmt(ET.IZ[cs][0]) + ' A</td></tr>';
    }).join('');
    var defs = ET.CIRCUIT_ORDER.map(function (k) {
      var d = settings.circuitDefaults[k] || {};
      return '<tr><td>' + ET.CIRCUIT_TYPES[k].name + '</td>' +
        '<td><span class="ctl"><select data-key="set:circuitDefaults/' + k + '/cs" data-num="1" aria-label="Keresztmetszet">' + ET.CS.map(function (c) { return '<option value="' + c + '"' + (num(d.cs) === c ? ' selected' : '') + '>' + fmt(c) + '</option>'; }).join('') + '</select></span></td>' +
        '<td><span class="ctl"><select data-key="set:circuitDefaults/' + k + '/cable" aria-label="Kábel típusa">' + ET.CABLES.map(function (c) { return '<option' + (d.cable === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></span></td>' +
        '<td><span class="ctl"><select data-key="set:circuitDefaults/' + k + '/char" aria-label="Jelleg">' + ['B', 'C', 'D'].map(function (c) { return '<option' + (d.char === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></span></td>' +
        '<td><span class="ctl"><select data-key="set:circuitDefaults/' + k + '/In" data-num="1" aria-label="Névleges áram">' + [6, 10, 13, 16, 20, 25, 32, 40, 50, 63].map(function (c) { return '<option' + (num(d.In) === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></span></td>' +
        '<td><span class="ctl"><input inputmode="decimal" data-num="1" data-key="set:circuitDefaults/' + k + '/power" value="' + String(d.power || 0).replace('.', ',') + '" aria-label="Teljesítmény kW"></span></td></tr>';
    }).join('');
    // ha minden típusnál ugyanaz a kábel, az; különben üres
    var oneCable = ET.CIRCUIT_ORDER.map(function (k) { return (settings.circuitDefaults[k] || {}).cable; }).reduce(function (a, b) { return a === b ? a : ''; });
    var laborDefs = settings.labor.map(function (l, i) {
      return '<div class="labor"><span class="ctl nmf"><input data-key="set:labor.' + i + '.name" value="' + esc(l.name) + '" aria-label="Megnevezés"></span>' +
        '<span class="ctl"><input data-key="set:labor.' + i + '.unit" value="' + esc(l.unit) + '" aria-label="Egység"></span>' +
        '<span class="ctl"><input inputmode="decimal" data-num="1" data-key="set:labor.' + i + '.price" value="' + (num(l.price) || '') + '" placeholder="ár" aria-label="Egységár"><span class="unit">Ft</span></span>' +
        '<button class="icon-btn" data-act="deflabordel" data-i="' + i + '" aria-label="Sor törlése">' + ic('trash', 'sm') + '</button></div>';
    }).join('');
    var nPrices = Object.keys(settings.prices).length;
    return '<div class="proj"><header class="topbar"><a class="icon-btn" href="#/" aria-label="Vissza">' + ic('back') + '</a><div class="ttl"><b>Beállítások</b><span>Céges adatok, saját szabályok, árlista</span></div></header>' +
      '<div class="page" style="max-width:860px">' +
      '<section class="card"><div class="h2">Céges adatok</div>' +
      inputF('Név / cégnév', 'set:company.name', co.name) + inputF('Cím', 'set:company.address', co.address) +
      '<div class="grid2">' + inputF('Adószám', 'set:company.tax', co.tax) + inputF('Telefon', 'set:company.phone', co.phone, { type: 'tel' }) + '</div>' +
      inputF('E-mail', 'set:company.email', co.email, { type: 'email' }) +
      (HOST && HOST.fixed && 'vat' in HOST.fixed ? '' : selectF('ÁFA', 'set:vat', settings.vat, [{ v: 27, t: '27 %' }, { v: 0, t: 'Alanyi adómentes (AAM)' }], { attrs: ' data-num="1"' })) + '</section>' +
      '<section class="card"><div class="h2">Saját szabályok az ellenőrzéshez</div><div class="rules">' +
      inputF('Feszültségesés világítás', 'set:rules.vdropLight', R.vdropLight, { mode: 'decimal', unit: '%', attrs: ' data-num="1"' }) +
      inputF('Feszültségesés egyéb', 'set:rules.vdropOther', R.vdropOther, { mode: 'decimal', unit: '%', attrs: ' data-num="1"' }) +
      inputF('Legfeljebb kör egy FI alatt', 'set:rules.maxPerFi', R.maxPerFi, { mode: 'numeric', unit: 'db', attrs: ' data-num="1"' }) +
      inputF('Tartalékhely legalább', 'set:rules.reserve', R.reserve, { mode: 'numeric', unit: '%', attrs: ' data-num="1"' }) +
      inputF('Fázisaszimmetria legfeljebb', 'set:rules.asym', R.asym, { mode: 'numeric', unit: '%', attrs: ' data-num="1"' }) + '</div>' +
      '<div class="small" style="font-weight:600">Legnagyobb kismegszakító keresztmetszetenként</div><div class="scroll-x"><table class="deftable"><thead><tr><th>Kábel</th><th>Saját határ</th><th>Szabvány szerint (tájékoztató)</th></tr></thead><tbody>' + maxRows + '</tbody></table></div>' +
      '<p class="note" style="margin:0">Ha a szabvány szerinti határt lépi túl egy kör, az hiba. Ha csak a saját határodat, az figyelmeztetés.</p></section>' +
      '<section class="card"><div class="h2">Csövek nyomvonala, ajánlások</div><div class="rules">' +
      [['Függőleges cső saroktól, ajtótól', 'tipEdge', 'cm'], ['Aljzatban a faltól', 'tipFloor', 'cm'], ['Húzódoboz ennél hosszabb csőnél', 'tipPull', 'm'], ['Húzódoboz ennél több irányváltásnál', 'tipBends', 'db'], ['Hosszú vízszintes horony legfeljebb', 'tipGroove', 'mm'], ['Mélység kád, zuhany mellett', 'tipBath', 'cm']].map(function (x) { return inputF(x[0], 'set:rules.' + x[1], R[x[1]] || '', { mode: 'decimal', ph: 'nem jelez', unit: x[2], attrs: ' data-num="1"' }); }).join('') + '</div>' +
      '<p class="note" style="margin:0">Csak jelzések a cső lapján és az automatikus csövezésnél, semmit nem tiltanak. Üresen hagyva az a jelzés kikapcsol. Többségük német ajánlás, a horony külföldi adat; az érvényes magyar szabvánnyal nincsenek összevetve.</p></section>' +
      '<section class="card"><div class="h2">Kapcsoló és dugalj</div>' + segF('Dugalj minden kapcsoló alá', 'set:rules.underSwitch', R.underSwitch === 'nem' ? 'nem' : 'igen', [{ v: 'igen', t: 'Igen' }, { v: 'nem', t: 'Nem' }]) + inputF('Kapcsoló az ajtó szélétől', 'set:rules.doorSwitch', R.doorSwitch || '', { mode: 'decimal', ph: 'nem igazít', unit: 'cm', attrs: ' data-num="1"' }) + '<p class="note" style="margin:0">A letett kapcsoló alá ugyanabba a függőlegesbe egy dugalj is kerül, és a kettő egyben mozog, bármelyiket fogod meg. Fürdőbe nem tesz. Az ajtó közelébe tett vagy húzott kapcsoló a megadott távolságra áll be, a nyílás szélétől a közepéig mérve; az ajtótól 80 cm-nél messzebb szabadon tehető.</p></section>' +
      '<section class="card"><div class="h2">Lakás méretei</div>' + segF('Beírt magasság átvétele a többire', 'set:rules.sameSizes', R.sameSizes === 'nem' ? 'nem' : 'igen', [{ v: 'igen', t: 'Igen' }, { v: 'nem', t: 'Nem' }]) + '<p class="note" style="margin:0">Amit egy ablaknál, ajtónál vagy szobánál beírsz, a többi ugyanolyan is megkapja. Amit külön másra állítottál, az marad.</p></section>' +
      '<section class="card"><div class="h2">Új kör alapértékei típusonként</div>' +
      selectF('Kábel típusa minden körnél', 'allcable', oneCable, (oneCable ? [] : [{ v: '', t: 'Típusonként más' }]).concat(ET.CABLES)) + '<div class="scroll-x"><table class="deftable"><thead><tr><th>Típus</th><th>mm²</th><th>Kábel</th><th>Jelleg</th><th>A</th><th>kW</th></tr></thead><tbody>' + defs + '</tbody></table></div>' +
      '<p class="note" style="margin:0">Új kör felvételekor, vagy ha egy kör típusát átállítod, ezekkel tölti ki a kismegszakítót és a kábelt.</p></section>' +
      '<section class="card"><div class="h2">Munkadíj sorok új tervhez</div>' + laborDefs + '<button class="btn" data-act="deflaboradd">' + ic('plus', 'sm') + ' Sor hozzáadása</button></section>' +
      '<section class="card"><div class="h2">Árlista és biztonsági mentés</div><p class="small" style="margin:0">Saját árlistádban ' + nPrices + ' tétel van. Az árakat az Anyag fülön tudod beírni.</p>' +
      '<div class="menu-list"><button class="btn" data-act="backup">' + ic('save', 'sm') + ' Minden terv és beállítás mentése fájlba</button>' +
      '<button class="btn" data-act="openfile">' + ic('open', 'sm') + ' Biztonsági mentés vagy terv visszatöltése</button>' +
      (nPrices ? '<button class="btn danger" data-act="clearprices">' + ic('trash', 'sm') + ' Árlista törlése</button>' : '') + '</div></section>' +
      '<p class="note" style="text-align:center">Elosztószekrény-tervező · 3. változat</p></div></div>';
  }

  // ---------- Nyomtatható dokumentáció ----------
  // Kötési lista a szerelés sorrendjében (ET.wiringList), a rajzzal azonos jelekkel; a „Vezetékek” kapcsoló állásától független
  function wiringListHTML(p) {
    var list = ET.wiringList(p), made = ET.madeWires(p), combs = (p.bars || []).filter(function (b) { return b.by === 'terv'; }).length, w = ET.wires(p), under = {}, fiOf = {}; if (!list.sections.length && !list.bars.length && !list.open.length) return '';
    fiGroups(w).forEach(function (g) { fiOf[g.key] = g; }); w.links.forEach(function (l) { if (fiOf[l.group]) under[l.to] = fiOf[l.group]; });
    // a körök neve előtt annak az FI-nek a jele, amelyik alatt vannak
    function end(e) { return '<span class="we" data-dev="' + esc(e.dev) + '" data-pt="' + esc(e.pt) + '">' + (under[e.dev] && ET.find(p, e.dev).dev.circuit ? fiMark(under[e.dev]) + ' ' : '') + esc(ET.pointName(p, e)) + (e.cs ? ' <span class="wcs">' + fmt(e.cs) + ' mm²</span>' : '') + '</span>'; }
    function pt(kind) { return ptHTML(kindName(p, kind), true); }
    var TITLES = { terminals: 'Betáp → főelosztó kapcsok', busbars: 'Nulla- és PE-sínek', spd: 'Túlfeszültség-levezető', other: 'Egyéb készülékek, FI nélkül', fi: 'FI-relék betápja', kombi: 'Kombik (a kört a saját FI-jük védi)', norcd: 'Körök FI nélkül', cores: 'Körök kábele: N és PE' };
    var body = list.sections.map(function (s) {
      var fed = s.rcd && ET.circuitsUnder(p, s.rcd).length;
      return '<tbody data-kind="' + s.kind + '"' + (s.rcd ? ' data-rcd="' + esc(s.rcd.id) + '"' : '') + '><tr class="sec"><th colspan="3">' + esc(!s.rcd ? TITLES[s.kind] : s.rcd.type === 'fi' ? ET.devName(p, s.rcd) + ' alatt · ' + ET.typeOf(s.rcd).bom(s.rcd.params) : ET.devName(p, s.rcd) + ' alatt (kombi)') + '</th></tr>' + (s.rows.map(function (r) {
        return '<tr class="wrow" data-wire-kind="' + esc(r.kind) + '"><td>' + pt(r.kind) + '</td><td>' + end(r.from) + (r.live ? '' : '<span class="dead">nem jut el a betápig</span>') + '</td><td>' + r.to.map(end).join('') + '</td></tr>';
      }).join('') || '<tr><td></td><td colspan="2">' + (fed ? 'Külön vezeték nincs, a körei villás sínen kapnak fázist (lásd lejjebb).' : 'Nincs hozzá kötve semmi.') + '</td></tr>') + '</tbody>';
    }).join('');
    if (list.bars.length) body += '<tbody data-kind="bars"><tr class="sec"><th colspan="3">Villás sínek</th></tr>' + list.bars.map(function (b) {
      var rows = b.lanes.map(function (l) { return '<tr class="brow" data-bar="' + esc(b.bar.id) + '"><td>' + (l.kind ? pt(l.kind) : esc(l.label)) + '</td><td colspan="2">' + l.pts.map(function (x) { return '<span class="we" data-dev="' + esc(x.dev) + '" data-pt="' + esc(x.pt) + '">' + (x.mod + 1) + '. modul: ' + (under[x.dev] && ET.find(p, x.dev).dev.circuit ? fiMark(under[x.dev]) + ' ' : '') + esc(ET.pointName(p, x)) + '</span>'; }).join('') + '</td></tr>'; }).join('');
      var out = b.out.map(function (t) { return (t.mod + 1) + '. modul' + (t.dev ? ' (' + ET.pointName(p, { dev: t.dev, pt: t.pt }) + ')' : ''); });
      return '<tr class="bhead" data-bar="' + esc(b.bar.id) + '"><td></td><td colspan="2"><b>' + esc(barName(b.bar)) + '</b>' + (out.length ? '<span class="cutoff">Kimaradó villa: ' + esc(out.join(', ')) + '</span>' : '') + (b.free.length ? '<span class="cutoff">Nincs alatta pont: ' + b.free.map(function (m) { return (m + 1) + '.'; }).join(', ') + ' modul</span>' : '') + '</td></tr>' + rows;
    }).join('') + '</tbody>';
    if (list.open.length) body += '<tbody data-kind="open"><tr class="sec"><th colspan="3">Nincs bekötve</th></tr>' + list.open.map(function (g) {
      var note = g.old ? 'régi kötés, vezetékkel nem valósítható meg' : g.phase ? 'a vezetéke az ' + g.phase + ' fázisra köti, de ' + g.dev.circuit.phase + ' van beállítva' : ET.pointList(g.open.concat(g.dead)) + (g.dead.length ? ' (nem jut el a betápig)' : '');
      return '<tr class="orow" data-id="' + esc(g.dev.id) + '"><td><i class="nofeed">✕</i></td><td>' + esc(ET.devName(p, g.dev)) + '</td><td>' + esc(note) + '</td></tr>';
    }).join('') + '</tbody>';
    return '<h2>Kötési lista</h2><p class="note">Szerelési sorrendben; az azonos pontból induló vezetékek egy sorban. A kör előtti jel mutatja, melyik FI alatt van.</p>' +
      (made.n ? '<p class="note wmade">' + made.n + ' vezeték' + (combs ? ' és ' + combs + ' villás sín' : '') + ' a program javaslata, szakmailag ellenőrizni kell.' + (made.noCs ? ' Ebből ' + made.noCs + ' vezetéknél a keresztmetszet nincs megadva.' : '') + '</p>' : '') +
      '<table class="wlist"><thead><tr><th>Vezető</th><th>Honnan</th><th>Hová</th></tr></thead>' + body + '</table>';
  }

  // A szekrényrajz nyomtatásban a jelmagyarázattal együtt egy oldalra kerül, szükség esetén kicsinyítve.
  // SHEET_MIN: ennél kisebb arányban a feliratok 5,5 pontnál (a feliratcsík betűje) kisebbek lennének; ilyenkor a rajz sorok között törik.
  var SHEET_H = 1016, SHEET_MIN = .73, SHEET_W = 703; // egy A4-es oldal hasznos mérete képpontban, 12 mm-es margóval (setPageStyle), magasságban kis tartalékkal
  // page: egy lapon a rajz, a címe és a jelmagyarázat együttes helye.
  // Visszatérés: a rajz, és hogy külön oldalra kerül-e (own), mert a fejléc alá nem fér
  function sheetHTML(p, headH, page) {
    page = page || SHEET_H;
    var map = ET.wireMap(p), shown = wiresOn, w = ET.wires(p), tops = wireLayout(p, shown ? map : null).tops, n = tops.length - 1;
    var legend = '<div style="margin-top:3mm">' + legendHTML() + wireLegendHTML(p, true) + '</div>', keyW = 0;
    if (shown) keyW += ET.supplyPoles(p.meta.supply, p.meta.earthing).length * 92 + (p.meta.earthing === 'PEN' ? 230 : 0);
    keyW += fiGroups(w).length * 34 + 115;
    if (w.open.length) keyW += 120;
    if (shown && coresOn) keyW += 400;
    if ((p.bars || []).length) keyW += 290;
    var legendH = 84 + Math.ceil(keyW / SHEET_W) * 23, frame = 46 + (p.cabinet.enclosure ? 32 : 0), h2 = 34;
    function partH(a, b) { return tops[b + 1] - tops[a] - ROW_GAP + frame; } // a..b sor, kerettel
    function sheet(title, k, body, cls) { return '<section class="cab-sheet' + (cls || '') + '" style="--fit:' + Math.floor(Math.min(1, k) * 1000) / 1000 + '"><h2>' + title + '</h2>' + body + '</section>'; }
    var room = page - h2 - legendH, all = partH(0, n - 1), k = (room - headH) / all, own = k < SHEET_MIN;
    if (own) k = room / all; // a fejléc alá nem fér: külön oldalra kerül
    if (k >= SHEET_MIN) return { own: own, html: sheet('Szekrényrajz', k, cabinetHTML(p) + legend) };
    // egy oldalra olvashatóan nem fér: képernyőn egyben, nyomtatásban soronként törve, a jelmagyarázat az utolsó résznél
    var parts = [], a = 0;
    function space(first, last) { return page - h2 - (first ? headH : 0) - (last ? legendH : 0); }
    for (var b = 0; b < n; b++) if (b > a && partH(a, b) * SHEET_MIN > space(!a, b === n - 1)) { parts.push([a, b - 1]); a = b; }
    parts.push([a, n - 1]);
    return { own: false, html: sheet('Szekrényrajz', 1, cabinetHTML(p) + legend, ' screen-only') + parts.map(function (x, i) {
      var last = i === parts.length - 1, rows = x[0] === x[1] ? x[0] + 1 + '. sor' : (x[0] + 1) + '–' + (x[1] + 1) + '. sor';
      return sheet('Szekrényrajz, ' + rows, space(!i, last) / partH(x[0], x[1]), cabinetHTML(p, { part: x }) + (last ? legend : ''), ' print-only');
    }).join('') };
  }

  // A nyomtatott lapok fejléce: cím, cégadatok, tervadatok, megjegyzés; height: a becsült magassága képpontban
  function docHead(title) {
    var co = settings.company, m = P.meta, c = P.cabinet, noteRows = m.note ? String(m.note).split('\n').reduce(function (n, l) { return n + Math.ceil((l.length + 1) / 100); }, 0) : 0;
    var coHtml = co.name ? '<div class="co"><b>' + esc(co.name) + '</b><br>' + [co.address, co.tax ? 'Adószám: ' + co.tax : '', co.phone, co.email].filter(Boolean).map(esc).join('<br>') + '</div>' : '';
    // a rajz fölötti rész becsült magassága: cím vagy cégadatok, tervadatok, megjegyzés
    var headH = 130 + Math.max(52, co.name ? 18 * (1 + [co.address, co.tax, co.phone, co.email].filter(Boolean).length) : 0) + (noteRows ? 14 + noteRows * 18 : 0)
      + 20 * [m.customer, m.address].reduce(function (n, x) { return n + Math.floor(String(x || '').length / 36); }, 0);
    return { height: headH, html: '<div class="head"><div><h1>' + title + '</h1><div>' + esc(m.customer || 'Névtelen terv') + (m.address ? ' · ' + esc(m.address) : '') + '</div></div>' + coHtml + '</div>' +
      '<div class="kv"><span>Megrendelő</span><b>' + esc(m.customer) + '</b><span>Dátum</span><b>' + esc(m.date) + '</b>' +
      '<span>Cím</span><b>' + esc(m.address) + '</b><span>Betáp</span><b>' + esc(m.supply === '3F' ? '3 fázis, 3×' : '1 fázis, ') + esc(m.mainFuse) + ' A, ' + (m.earthing === 'PEN' ? 'PEN' : 'N + PE') + '</b>' +
      '<span>Szekrény</span><b>' + c.rows + '×' + c.modules + ' modul, ' + esc(String(c.mount).toLowerCase()) + ', ' + esc(c.ip) + '</b><span>Egyidejűség</span><b>' + fmt(num(m.simultaneity), 2) + '</b></div>' +
      (m.note ? '<p>' + esc(m.note) + '</p>' : '') };
  }

  // Egyvonalas rajz (js/oneline.js): height a lapon a rajznak jutó hely; sok körnél arányosan kisebb, de mindig egy lapra fér
  function oneLineHTML(p, height, title) {
    var r = ET.oneLineSVG(p, { height: height - 14 });
    return '<section class="one-sheet">' + (title ? '<h2>' + title + '</h2>' : '') + '<div class="one-wrap">' + r.svg + '</div></section>';
  }
  // Vissza a tervbe; a közös dokumentációból bármelyik részbe, és ki a befogadóba
  function docBack() {
    if (part !== 'dokumentacio') return '<a class="btn" href="' + to('anyag') + '">' + ic('back', 'sm') + ' Vissza</a>';
    return hostHtml('exit') + partLinks('btn', function (k) { return '#/p/' + P.id + '/' + PARTS[k].tab; }, part);
  }
  function docBar() {
    return '<div class="doc-toolbar no-print' + (part === 'dokumentacio' ? ' parts' : '') + '">' + docBack() + '<span class="sp"></span>' +
      '<button class="btn primary" data-act="print">' + ic('print', 'sm') + ' Nyomtatás / PDF</button></div>' +
      '<p class="note no-print" style="text-align:center;margin:8px 16px 0">PDF-hez a nyomtatási ablakban válaszd a „Mentés PDF-ként” lehetőséget (iPhone-on: Megosztás → Nyomtatás → két ujjal széthúzni → Megosztás).</p>';
  }
  function oneLineView() {
    var head = docHead('Egyvonalas kapcsolási rajz'), open = ET.oneLine(P).count;
    return docBar() + (open ? '<p class="note no-print one-open">' + open + ' készülékhez még nem jut el a betáp, ezek a rajz alján külön szerepelnek. A <a href="#/p/' + P.id + '/szekreny">Szekrény</a> lapon kösd be őket, és a rajz magától a helyükre teszi.</p>' : '') +
      '<article class="doc">' + head.html + oneLineHTML(P, SHEET_H - head.height) + '</article>';
  }

  // A dokumentáció részei; a teljes dokumentáció (fullDocView) is ezekből áll
  var DISC = '<p class="disc">Az ellenőrzés tájékoztató jellegű, az MSZ HD 60364 szabványsorozat és a tervező saját szabályai alapján készült. Nem helyettesíti a szakszerű tervezést és a kivitelezés utáni mérést, felülvizsgálatot.</p>';
  function rcdsHTML() {
    var fis = ET.rcds(P).map(function (f, i) { return '<tr><td>FI ' + (i + 1) + '</td><td>' + esc(ET.TYPES.fi.bom(f.params)) + '</td></tr>'; }).join(''); return fis ? '<h2>FI-relék</h2><table><tbody>' + fis + '</tbody></table>' : '';
  }
  function ownDataHTML() {
    var nos = circuitNos(P), own = '';
    P.rows.forEach(function (row, r) {
      row.forEach(function (d, i) {
        var o = ET.ownData(d); if (!o.label && !o.note && !ET.makerOf(d)) return;
        var what = d.circuit ? nos[d.id] + '. kör' + (d.circuit.name ? ' · ' + d.circuit.name : '') : d.type === 'fi' ? 'FI ' + (ET.rcds(P).indexOf(d) + 1) : d.type === 'fokapocs' ? fullName(d) : ET.typeOf(d).name;
        own += '<tr><td>' + (r + 1) + '. sor, ' + (i + 1) + '.</td><td>' + esc(what) + '</td><td>' + esc(o.label) + '</td><td>' + esc(ET.makerOf(d)) + '</td><td class="pre">' + esc(o.note) + '</td></tr>';
      });
    });
    return (own ? '<h2>Készülékek saját adatai</h2><div class="doc-wide"><table class="own"><thead><tr><th>Hely</th><th>Készülék</th><th>Felirat</th><th>Gyártó, cikkszám</th><th>Megjegyzés</th></tr></thead><tbody>' + own + '</tbody></table></div>' : '');
  }
  function issuesHTML(list) {
    return list.length ? '<table><thead><tr><th style="width:28mm">Szint</th><th>Megállapítás</th></tr></thead><tbody>' + list.map(function (i) {
      return '<tr><td class="lvl ' + i.level + '">' + { error: 'Hiba', warn: 'Figyelmeztetés', tip: 'Javaslat' }[i.level] + '</td><td><b>' + esc(i.title) + '</b><br>' + esc(i.text) + '</td></tr>';
    }).join('') + '</tbody></table>' : '<p>Az ellenőrzés nem talált hibát.</p>';
  }
  function bomHTML(b) {
    // a befogadó programban az árak az ajánlatban vannak: ár nélkül csak a mennyiség, 0 Ft-os végösszeg ne kerüljön a dokumentációba
    if (HOST && !b.items.concat(b.labor).some(function (i) { return i.price; })) return '<table class="mat"><thead><tr><th>Megnevezés</th><th class="r">Mennyiség</th></tr></thead><tbody>' + b.items.map(function (i) {
      return '<tr><td>' + esc(i.name) + [i.detail, i.article].filter(Boolean).map(function (x) { return '<br><span style="color:#475569">' + esc(x) + '</span>'; }).join('') + '</td><td class="r">' + fmt(i.qty, 2) + ' ' + esc(i.unit) + '</td></tr>'; }).join('') + '<tr><td colspan="2" style="color:#475569">Ár nélküli jegyzék.' + (b.totals.vat ? '' : ' Alanyi adómentes.') + '</td></tr></tbody></table>';
    var bomRows = b.items.map(function (i) { return '<tr><td>' + esc(i.name) + (i.detail ? '<br><span style="color:#475569">' + esc(i.detail) + '</span>' : '') + (i.article ? '<br><span style="color:#475569">' + esc(i.article) + '</span>' : '') + '</td><td class="r">' + fmt(i.qty, 2) + ' ' + esc(i.unit) + '</td><td class="r">' + (i.price ? ET.money(i.price) : '') + '</td><td class="r">' + (i.price ? ET.money(i.total) : '') + '</td></tr>'; }).join('') +
      b.labor.map(function (i) { return '<tr><td>Munkadíj: ' + esc(i.name) + '</td><td class="r">' + fmt(i.qty, 2) + ' ' + esc(i.unit) + '</td><td class="r">' + (i.price ? ET.money(i.price) : '') + '</td><td class="r">' + (i.price ? ET.money(i.total) : '') + '</td></tr>'; }).join('');
    var t = b.totals;
    return '<table class="mat"><thead><tr><th>Megnevezés</th><th class="r">Mennyiség</th><th class="r">' + netto('egységár') + '</th><th class="r">' + netto('összesen') + '</th></tr></thead><tbody>' + bomRows +
      '<tr class="sum"><td colspan="3">' + netto('összesen') + '</td><td class="r">' + ET.money(t.net) + '</td></tr><tr><td colspan="3">' + (t.vat ? 'ÁFA ' + t.vat + ' %' : 'Alanyi adómentes') + '</td><td class="r">' + ET.money(t.vatAmount) + '</td></tr>' +
      '<tr class="sum"><td colspan="3">Bruttó végösszeg</td><td class="r">' + ET.money(t.gross) + '</td></tr></tbody></table>';
  }

  /* A lakásos terv teljes dokumentációja (js/doc-full.js: a részek, a sorrend és az adatok; js/doc-plan.js: alaprajz és nyomvonalrajz). Minden rész új oldalon kezdődik, az üres rész egy sor.
     A kikapcsolt részek a böngészőben maradnak meg, tervenként (et.docoff.<terv>), mint a rajz többi nézetkapcsolója. */
  var FD_HEAD = 48; // egy rész címsorának helye a lap tetején, képpontban
  function docOff() { var l = LS.get('et.docoff.' + P.id); return Array.isArray(l) ? l : []; }
  function flipDocPart(id) { var l = docOff(), i = l.indexOf(id); if (i < 0) l.push(id); else l.splice(i, 1); if (l.length) LS.set('et.docoff.' + P.id, l); else LS.del('et.docoff.' + P.id); render(); }
  var NONE = '<span class="fd-none">nincs megadva</span>';
  function known(v, text) { return v === null || v === undefined || v === '' ? NONE : text === undefined ? esc(v) : text; }
  function ringsHTML(rows) {
    return '<div class="doc-wide"><table class="circs fd-rings"><thead><tr><th>Kör</th><th>Megnevezés</th><th>Kismeg&shy;szakító</th><th>FI</th><th>Fázis</th><th>Kábel, keresztmetszet</th><th class="r">Hossz</th><th class="r">Feszültség&shy;esés</th></tr></thead><tbody>' + rows.map(function (c) {
      return '<tr data-id="' + esc(c.id) + '"><td><b>' + c.no + '</b></td><td>' + known(c.name) + ' <span class="fd-sub">' + esc([c.type, c.power !== null ? fmt(c.power) + ' kW' : 'teljesítmény nincs megadva', c.night ? 'kis elosztó, olcsó áram' : ''].filter(Boolean).join(', ')) + '</span></td><td>' + esc(c.breaker) + '</td><td>' + known(c.fi) + '</td><td>' + known(c.phase) + '</td><td>' +
        (c.cable ? esc(c.cable) + ' ' : '') + known(c.cs, c.cores + '×' + fmt(c.cs) + ' mm²') + '</td><td class="r">' + known(c.length, fmt(c.length, 1) + ' m') + '</td><td class="r">' + known(c.vdrop, fmt(c.vdrop) + ' %') + '</td></tr>';
    }).join('') + '</tbody></table></div><p class="note">A hossz az elosztótól a kör legtávolabbi kiállásáig, ráhagyással; a rajzból számolva, vagy ahogy a körnél meg van adva.</p>';
  }
  function coverHTML(D, x) {
    var co = x.data.company;
    return '<section class="fd-cover">' + (co ? '<div class="co"><b>' + esc(co.name) + '</b><br>' + [co.address, co.tax ? 'Adószám: ' + co.tax : '', co.phone, co.email].filter(Boolean).map(esc).join('<br>') + '</div>' : '') + '<h1>Villamos tervdokumentáció</h1><p class="fd-title">' + esc(D.name) + '</p>' +
      '<dl class="fd-data">' + x.data.rows.map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join('') + '</dl><h2>Tartalom</h2><ol class="fd-toc">' + D.parts.filter(function (y) { return y !== x; }).map(function (y) { return '<li value="' + y.no + '">' + esc(y.name) + (y.empty ? ' <span class="fd-sub">– ' + esc(y.empty) + '</span>' : '') + '</li>'; }).join('') + '</ol><p class="fd-claim">' + esc(D.claim) + '</p></section>';
  }
  // Az alaprajz és a nyomvonalrajz szintenként külön lapra kerül
  function planHTML(x, R) { return x.data.levels.map(function (l) { return { title: l.name, html: DocPlan.sheet(P, l, x.id, R, SHEET_H - FD_HEAD) }; }); }
  function fullDocView() {
    var R = ET.homeCircuits(P), D = ET.fullDoc(P, settings, { off: docOff(), R: R, todos: HomeUI.todos(P) }), first = true;
    // Egy rész lapjai; a cím mellett a terv neve is ott van, mert nem minden böngésző nyomtatja a lap alján
    function part(x, title, html, more) {
      var out = '<section class="fd-part' + (first ? ' fd-first' : '') + (html === null ? ' fd-empty' : '') + (more ? ' ' + more : '') + '" data-part="' + x.id + '"><div class="fd-head"><h2>' + x.no + '. ' + esc(x.name + (title ? ', ' + title.charAt(0).toLowerCase() + title.slice(1) : '')) + '</h2><span>' + esc(D.name) + '</span></div>' + (html === null ? '<p class="note">Nincs tartalma: ' + esc(x.empty) + '</p>' : html) + '</section>'; first = false; return out;
    }
    var body = { // a lapok html-je
      alaprajz: function (x) { return planHTML(x, R); }, nyomvonal: function (x) { return planHTML(x, R); }, korok: function (x) { return [{ html: ringsHTML(x.data.rows) + rcdsHTML() + ownDataHTML() }]; }, egyvonalas: function () { return [{ html: oneLineHTML(P, SHEET_H - FD_HEAD) }]; },
      szekreny: function () { return [{ html: sheetHTML(P, 0, SHEET_H - FD_HEAD).html.replace(/<h2>Szekrényrajz<\/h2>/g, '') }]; }, kotes: function () { return [{ html: wiringListHTML(P).replace('<h2>Kötési lista</h2>', '') }]; }, anyag: function (x) { return [{ html: bomHTML(x.data) + bomNotes(x.data) }]; },
      ellenorzes: function (x) {
        return [{ html: '<h3>Nyitott hiányok</h3>' + (x.data.groups.length ? x.data.groups.map(function (g) { return '<table class="fd-lacks"><thead><tr><th colspan="2">' + esc(g.title) + '</th></tr></thead><tbody>' + g.items.map(function (i) { return '<tr><td><b>' + esc(i.title) + '</b></td><td>' + esc(i.text) + '</td></tr>'; }).join('') + '</tbody></table>'; }).join('') : '<p>Nincs nyitott hiány.</p>') +
          '<h3>Az elosztószekrény ellenőrzése</h3>' + DISC + issuesHTML(x.data.issues) }];
      }
    };
    var html = D.parts.map(function (x) {
      if (x.id === 'fedlap') { first = false; return coverHTML(D, x); } return x.empty ? part(x, '', null) : body[x.id](x).map(function (s) { return part(x, s.title, s.html); }).join('');
    }).join('');
    return docBar() + '<div class="doc-parts no-print" role="group" aria-label="A dokumentáció részei"><p class="note">Részek; ami ki van kapcsolva, az kimarad a nyomtatásból.</p><div class="chips">' + D.all.map(function (x) {
      return '<button class="chip toggle" data-act="docpart" data-v="' + x.id + '" data-key="docpart:' + x.id + '" role="switch" aria-checked="' + x.on + '"><i aria-hidden="true"></i>' + esc(x.name) + (x.empty ? ' <small>üres</small>' : '') + '</button>';
    }).join('') + '</div></div><article class="doc fd">' + (D.parts.length && D.parts[0].id === 'fedlap' ? '' : '<p class="fd-claim">' + esc(D.claim) + '</p>') + (html || '<p>Minden rész ki van kapcsolva.</p>') + '<p class="fd-claim fd-last">' + esc(D.claim) + '</p></article>';
  }

  function docView() {
    if (ET.hasFullDoc(P)) return fullDocView();
    var res = ET.analyze(P, settings), b = ET.bom(P, settings), m = P.meta, head = docHead('Elosztószekrény dokumentáció');
    var circs = ET.circuits(P).map(function (cc) {
      var d = cc.dev, ci = d.circuit, vd = ET.vdrop(d);
      return '<tr><td>' + cc.no + '</td><td>' + esc(ci.name) + '</td><td>' + esc((ET.CIRCUIT_TYPES[ci.ctype] || {}).name) + '</td><td>' + esc(d.params.char + d.params.In) + '</td><td>' + (ET.is3P(d) ? '3F' : m.supply === '1F' ? 'L1' : esc(ci.phase)) + '</td>' +
        '<td>' + esc(ci.cable + ' ' + (ET.is3P(d) ? '5' : '3') + '×' + fmt(num(ci.cs))) + '</td><td class="r">' + (num(ci.length) ? fmt(num(ci.length), 0) + ' m' : '') + '</td><td class="r">' + (num(ci.power) ? fmt(num(ci.power)) + ' kW' : '') + '</td>' +
        '<td>' + esc(ET.protectionText(P, d)) + '</td><td class="r">' + (vd !== null ? fmt(vd) + ' %' : '') + '</td></tr>';
    }).join('');
    var own = ownDataHTML();
        var issues = issuesHTML(res.issues);
    var sheet = sheetHTML(P, head.height), one = oneLineHTML(P, SHEET_H - 34, 'Egyvonalas rajz');
    var rcds = rcdsHTML();
    var lines = '<h2>Áramkörök</h2><div class="doc-wide"><table class="circs"><thead><tr><th>#</th><th>Megnevezés</th><th>Típus</th><th>Védelem</th><th>Fázis</th><th>Kábel (mm²)</th><th class="r">Hossz</th><th class="r">Telj.</th><th>FI</th><th class="r">ΔU</th></tr></thead><tbody>' + circs + '</tbody></table></div>';
    return docBar() +
      '<article class="doc">' + head.html +
      // ha a rajz a fejléc alá nem fér, az első oldalt a táblázatok töltik ki, és a rajz utánuk, külön oldalon jön
      (sheet.own ? rcds + lines + sheet.html + one + wiringListHTML(P) : sheet.html + one + rcds + wiringListHTML(P) + lines) +
      own +
      '<h2>Ellenőrzés</h2>' + DISC + issues +
      '<h2>Anyagjegyzék</h2>' + bomHTML(b) + bomNotes(b) + '</article>';
  }

  // ---------- Feliratcsík ----------
  function labelsView() {
    var nos = circuitNos(P), MAXM = 15, strips = '';
    P.rows.forEach(function (row, r) {
      if (!row.length) return;
      var chunks = [[]], w = 0, end = 0;
      function put(x, m) { if (w + m > MAXM && chunks[chunks.length - 1].length) { chunks.push([]); w = 0; } chunks[chunks.length - 1].push(x); w += m; }
      ET.places(P, r).forEach(function (at, i) {
        // a készülékek közti üres hely a csíkon is kimarad; a sor végén lévő nem kell
        while (end < at) { var gap = Math.min(at - end, w < MAXM ? MAXM - w : MAXM); put({ gap: gap }, gap); end += gap; }
        // ami a papírnál szélesebb, több darabban készül, mindegyiken rajta a felirat
        var m = ET.modulesOf(row[i]), n = Math.ceil(m / MAXM);
        for (var k = 0; k < n; k++) { var part = Math.floor(m / n) + (k < m % n ? 1 : 0); put({ dev: row[i], m: part, of: n > 1 ? ' ' + (k + 1) + '/' + n : '' }, part); }
        end = at + m;
      });
      chunks.forEach(function (ch, ci) {
        var cells = ch.map(function (x) {
          if (x.gap) return '<div class="cell gap" style="width:' + x.gap * ET.MODULE_MM + 'mm"></div>';
          var d = x.dev, t = ET.typeOf(d), lab = t.label(d.params), own = ET.labelOf(d), top, bottom;
          if (d.circuit) { top = nos[d.id] + ' · ' + d.params.char + d.params.In; bottom = own; }
          else if (d.type === 'vakfedel') { top = own; bottom = ''; }
          else if (d.type === 'fi') { top = 'FI ' + (ET.rcds(P).indexOf(d) + 1); bottom = d.params.idn + ' mA ' + d.params.rtype; if (own) { top += ' · ' + bottom; bottom = own; } }
          else if (d.type === 'fokapocs') { top = own || t.name; bottom = [lab.t]; }
          else { top = t.name; bottom = own || lab.c || ''; }
          return '<div class="cell" style="width:' + (x.m * ET.MODULE_MM) + 'mm"><b>' + esc(top + x.of) + '</b>' + (Array.isArray(bottom) ? '<span class="terms">' + bottom.map(function (x) { return '<i>' + x + '</i>'; }).join('') : '<span>' + esc(bottom)) + '</span></div>';
        }).join('');
        strips += '<div class="strip-cap">' + (r + 1) + '. sor' + (chunks.length > 1 ? ' (' + (ci + 1) + '. rész)' : '') + '</div><div class="strip">' + cells + '</div>';
      });
    });
    return '<div class="doc-toolbar no-print">' + docBack() + '<span class="sp"></span>' +
      '<button class="btn primary" data-act="print">' + ic('print', 'sm') + ' Nyomtatás</button></div>' +
      '<p class="note no-print" style="text-align:center;margin:8px 16px 0">Nyomtatáskor a méretezés legyen 100 % („Tényleges méret”), különben nem egyezik a 17,5 mm-es modulmérettel.</p>' +
      '<div class="labels-wrap"><div class="labels">' + (strips || '<p>Még nincs készülék a szekrényben.</p>') + '</div></div>';
  }

  // ---------- Szerkesztő lap (alulról felcsúszó ablak) ----------
  function openSheet(s) {
    sheet = s; typingKey = null; renderSheet(); paintPath();
    var beside = HomeUI.docks(s); // a lakás lapjai mellett a rajz is használható marad
    if (dlg.open && dlg.classList.contains('beside') !== beside) dlg.close();
    dlg.classList.toggle('beside', beside);
    if (!dlg.open) { try { if (beside) dlg.show(); else dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } }
    HomeUI.paint(); // a rajz mérete csak a nyitott ablakban ismert
    revealSel();
  }
  // Nyitott szerkesztőnél a készülék (gyűjtősín) áramútja erős színű, a többi halvány (ET.pathOf). Kötés közben nem: ott a pontok jelzése számít.
  // Csak osztályokat tesz a kész rajzra, és az út vezetékeinek másolatát mindenek fölé, így a rajz nem mozdul, és minden megnyomható marad.
  function paintPath() {
    var cab = app.querySelector('.cab.tap'); if (!cab) return;
    var old = cab.querySelector('.wires > .path'); if (old) old.remove();
    cab.querySelectorAll('.hi').forEach(function (el) { el.classList.remove('hi'); });
    var way = isDocked() && sheet.kind !== 'bar' && !wiring.src ? ET.pathOf(P, sheet.id) : null, on = !!way && !way.empty;
    cab.classList.toggle('focus', on); if (!on) return;
    function hi(sel, test) { cab.querySelectorAll(sel).forEach(function (el) { if (test(el)) el.classList.add('hi'); }); }
    hi('.dev[data-id]', function (el) { return way.devs[el.getAttribute('data-id')]; });
    hi('.bb', function (el) { return way.devs[el.getAttribute('data-busbar')]; });
    hi('.pt', function (el) { return way.points[el.getAttribute('data-dev') + '|' + el.getAttribute('data-pt')]; });
    hi('.comb-g, .comb-t', function (el) { return way.tines[el.getAttribute('data-bar')]; });
    hi('[data-tine]', function (el) { return (way.tines[el.parentNode.getAttribute('data-bar')] || []).indexOf(+el.getAttribute('data-tine')) >= 0; });
    var svg = cab.querySelector('.cab-in > .wires'), g = document.createElementNS('http://www.w3.org/2000/svg', 'g'), halo = '', body = '', dots = '', runs = {};
    svg.querySelectorAll('.wire').forEach(function (w) {
      if (way.wires.indexOf(+w.getAttribute('data-wire')) < 0) return;
      var kind = w.getAttribute('data-kind'), under = look(kind).under, bus = w.getAttribute('data-bus'); w.classList.add('hi'); runs[bus] = (runs[bus] || []).concat(Array.prototype.map.call(w.querySelectorAll('line'), function (l) { return l.getBoundingClientRect(); }));
      halo += w.innerHTML; body += (under ? '<g stroke="' + under + '">' + w.innerHTML + '</g>' : '') + '<g' + wireAttrs(kind) + '>' + w.innerHTML + '</g>';
    });
    svg.querySelectorAll('.dot').forEach(function (d) { // csak az út mentén lévő leágazások
      var c = d.getBoundingClientRect(), x = (c.left + c.right) / 2, y = (c.top + c.bottom) / 2;
      if ((runs[d.getAttribute('data-bus')] || []).some(function (b) { return x > b.left - 2 && x < b.right + 2 && y > b.top - 2 && y < b.bottom + 2; })) dots += d.outerHTML;
    });
    g.setAttribute('class', 'path'); g.innerHTML = '<g class="halo">' + halo + '</g>' + body + dots;
    svg.insertBefore(g, svg.querySelector('.comb-t'));
  }
  function closeSheet() { sheet = null; if (dlg.open) dlg.close(); sheetClosed(); }
  function sheetClosed() { if (sheet) return; typingKey = null; document.body.classList.remove('docked'); placeToast(); paintPath(); }
  function editDevice(id) { sel = id; aim = null; wiring.wire = wiring.done = null; render(); openSheet({ kind: 'device', id: id }); }
  function editBar(id) { sel = aim = null; wiring.wire = wiring.done = null; sheet = { kind: 'bar', id: id }; render(); openSheet(sheet); }
  // A szekrényrajz mellett az ablak csak a képernyő alját foglalja el, felette a szerkesztett készülék látszik
  function editBusbar(id) { sel = aim = null; wiring.wire = wiring.done = null; sheet = { kind: 'busbar', id: id }; render(); openSheet(sheet); }
  function laneName(k) { var n = P.cabinet.rows; return k <= 0 ? 'az 1. sor fölött' : k >= n ? theRow(n) + ' alatt' : theRow(k).replace(' sor', '') + ' és ' + theRow(k + 1) + ' között'; }
  function theRow(n) { return (n === 1 || n === 5 ? 'az ' : 'a ') + n + '. sor'; }
  function isDocked() { return !!sheet && (sheet.kind === 'device' || sheet.kind === 'bar' || sheet.kind === 'busbar') && view.name === 'proj' && view.tab === 'szekreny'; }
  function revealX(el) {
    var wrap = el.closest('.cab-wrap'), w = wrap.getBoundingClientRect(), d = el.getBoundingClientRect();
    if (d.left < w.left + 8 || d.right > w.right - 8) wrap.scrollLeft += d.width > w.width - 16 ? d.left - w.left - 8 : (d.left + d.right - w.left - w.right) / 2; // ami nem fér ki, annak az eleje látszódjon
  }
  function revealAim() {
    var el = app.querySelector('.cab .pt.aim') || app.querySelector('.dev.sel'); if (!el) return;
    revealX(el); var b = el.getBoundingClientRect(), band = visibleBand();
    window.scrollBy(0, (b.top + b.bottom - band.top - band.bottom) / 2);
  }
  function revealSel() {
    if (!isDocked() || !dlg.open) return;
    var el = app.querySelector({ bar: '.comb.sel', busbar: '.bb.sel' }[sheet.kind] || '.dev.sel'); if (!el) return;
    revealX(el);
    var row = (el.closest('.cab-row') || el).getBoundingClientRect(), band = visibleBand(), box = dlg.getBoundingClientRect(), top = band.top, bottom = box.top > top ? box.top : band.bottom; // fektetett telefonon az ablak a rajz mellett van
    if (row.height > bottom - top - 8) row = el.getBoundingClientRect(); // a vezetékekkel magasabb sor nem fér ki: a készülék látszódjon
    if (row.top < top + 4 || row.bottom > bottom - 4) window.scrollBy(0, (row.top + row.bottom - top - bottom) / 2);
  }
  // Nyitott ablak mellett a rajz nem kap érintést, ezért a pont alapján keressük meg a készüléket
  function deviceAt(x, y) {
    var top = app.querySelector('.topbar'); if (!isDocked() || (top && y < top.getBoundingClientRect().bottom)) return null;
    return Array.prototype.slice.call(app.querySelectorAll('.dev[data-id], .comb[data-bar], .bb-h, .bb-b')).filter(function (el) {
      var b = el.getBoundingClientRect(); return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
    })[0] || null;
  }
  // A készülék vezetékei pontonként, egyenként törölhetők
  function wiresCard(d) {
    var pts = ET.pointsOf(P, d).concat(ET.coresOf(P, d).filter(function (x) { return coresOn || wiresAt({ dev: d.id, pt: x.id }).length; })), n = 0, barMap = ET.barMap(P); if (!pts.length) return '';
    var rows = pts.map(function (x) {
      var e = { dev: d.id, pt: x.id }, list = wiresAt(e); n += list.length;
      return '<div class="pw"><div class="pwn">' + ptHTML(x.name, list.length || barAt(e)) + '<span>' + { top: 'felül', bottom: 'alul', both: '', cable: 'kábel' }[x.side] + '</span></div><div class="pwl">' + (list.map(function (w) {
        var o = pointName(samePoint(w.a, e) ? w.b : w.a), i = wireIndex(w);
        return '<div><span>' + esc(o) + '</span><button class="btn danger" data-act="cut" data-wire="' + i + '" aria-label="Vezeték törlése: ' + esc(wireName(w)) + '">' + ic('trash', 'sm') + '</button></div>';
      }).join('') + barMap.map(function (b) {
        return b.tines.some(function (t) { return t.state === 'on' && t.dev === d.id && t.pt === x.id; }) ? '<div><span>' + esc(ET.BARS[b.bar.kind].name) + '</span><button class="btn" data-act="bar" data-id="' + esc(b.bar.id) + '" aria-label="Szerkesztés: ' + esc(barName(b.bar)) + '">' + ic('edit', 'sm') + '</button></div>' : '';
      }).join('') || '<span class="muted">nincs bekötve</span>') + '</div></div>';
    }).join('');
    return '<section class="card wires-card"><div class="h2">Vezetékek (' + n + ')</div>' + rows +
      (d.circuit ? '<p class="note" style="margin:0">Védő FI: ' + esc(ET.rcdOf(P, d) ? ET.rcdName(P, ET.rcdOf(P, d), d) : 'nincs') + '.</p>' : '') +
      '<p class="note" style="margin:0">Bekötni ' + (isDocked() ? 'a rajzon' : 'a Szekrény fülön, a rajzon') + ' lehet: nyomj meg egy csatlakozópontot, aztán a másikat.</p></section>';
  }
  function renderSheet() {
    var title = '', sub = '', head = '', body = '', foot = '';
    if (HomeUI.owns(sheet)) {
      var room = HomeUI.sheet(P, sheet); if (!room) { closeSheet(); return; }
      head = room.head; body = room.body; foot = room.foot || '';
    } else if (sheet.kind === 'device') {
      var f = ET.find(P, sheet.id); if (!f) { closeSheet(); return; }
      var d = f.dev, t = ET.typeOf(d), nos = circuitNos(P);
      title = d.circuit ? nos[d.id] + '. kör' : t.name;
      sub = (f.r + 1) + '. sor, ' + (f.i + 1) + '. készülék';
      var flds = t.fields.filter(function (fd) { return !fd.show || fd.show(d.params); }).map(function (fd) {
        var key = 'dev:params.' + fd.key;
        if (fd.type === 'text') return inputF(fd.label, key, d.params[fd.key]);
        return selectF(fd.label, key, d.params[fd.key], typeof fd.options === 'function' ? fd.options(d.params) : fd.options, { attrs: fd.num ? ' data-num="1"' : '' });
      }).join('');
      if (!t.sized) {
        var widths = [{ v: 0, t: ET.defaultModules(d) + ' (alapérték)' }]; for (var w = 1; w <= ET.MAX_WIDTH; w++) widths.push(w);
        flds += selectF('Szélesség (modul)', 'dev:width', d.width || 0, widths, { attrs: ' data-num="1"' });
      }
      body = '<section class="card"><div class="h2">' + esc(t.name) + '</div>' + (t.hint ? '<p class="note" style="margin:0">' + esc(t.hint) + '</p>' : '') + '<div class="grid2">' + flds + '</div><div class="small muted">' + esc(d.type === 'vakfedel' ? '' : fullName(d)) + ' · ' + ET.modulesOf(d) + ' modul</div>' +
        (V3.has(kind3d(d)) && V3.ready() ? '<button class="btn" data-act="rotate3d" data-id="' + d.id + '" data-key="act:rotate3d">' + ic('box', 'sm') + ' Forgatás 3D-ben</button>' : '') + '</section>';
      if (d.circuit) {
        var ci = d.circuit, I = ET.currentOf(d), vd = ET.vdrop(d);
        var wiredPh = ET.wiredPhase(P, d); // bekötött körnél a vezeték adja meg a fázist, itt csak látszik
        var phases = ET.is3P(d) ? '' : P.meta.supply === '3F' ? selectF(wiredPh === ci.phase ? 'Fázis (a vezetéke szerint)' : 'Fázis', 'dev:circuit.phase', ci.phase, ['L1', 'L2', 'L3'], { attrs: wiredPh === ci.phase ? ' disabled' : '' }) : '';
        // a kör neve és típusa van legfelül, a kismegszakító adatai alatta
        body = '<section class="card"><div class="h2">Áramkör</div>' + inputF('Megnevezés', 'dev:circuit.name', ci.name, { ph: 'pl. Konyha dugalj' }) +
          '<div class="grid2">' + selectF('Kör típusa', 'dev:circuit.ctype', ci.ctype, ET.CIRCUIT_ORDER.map(function (k) { return { v: k, t: ET.CIRCUIT_TYPES[k].name }; })) + phases + '</div>' +
          '<div class="grid2">' + selectF('Kábel típusa', 'dev:circuit.cable', ci.cable, ET.CABLES) + selectF('Keresztmetszet', 'dev:circuit.cs', ci.cs, ET.CS.map(function (c) { return { v: c, t: fmt(c) }; }), { unit: 'mm²', attrs: ' data-num="1"' }) +
          inputF('Kábelhossz', 'dev:circuit.length', num(ci.length) ? String(ci.length).replace('.', ',') : '', { mode: 'decimal', unit: 'm', ph: '0', attrs: ' data-num="1"' }) +
          inputF('Teljesítmény', 'dev:circuit.power', num(ci.power) ? String(ci.power).replace('.', ',') : '', { mode: 'decimal', unit: 'kW', ph: '0', attrs: ' data-num="1"' }) + '</div>' +
          runNote(d) + (ci.ctype === 'ev' ? '<label class="check"><input type="checkbox" data-key="dev:circuit.ev6"' + (ci.ev6 ? ' checked' : '') + '> A töltőben van 6 mA-es DC-hibaáram-érzékelés (ekkor A típusú FI is elég)</label>' : '') +
          '<div class="calc"><div class="stat"><span>Számított áram</span><b>' + (I ? fmt(I) + ' A' : '–') + '</b></div><div class="stat"><span>Feszültségesés</span><b>' + (vd !== null ? fmt(vd) + ' %' : '–') + '</b></div></div>' +
          '<p class="note" style="margin:0">A kör típusának váltásakor a kismegszakító és a kábel a <a href="#/beallitasok">saját alapértékeid</a> szerint töltődik ki.</p></section>' + body;
      }
      if (d.circuit) body += window.HomePlan.fitList(P, d.id);
      if (d.type !== 'vakfedel') body += wiresCard(d);
      body += '<section class="card"><div class="h2">Felirat, gyártó, megjegyzés</div>' +
        inputF('Felirat a rajzon és a feliratcsíkon', 'dev:label', d.label || '', { ph: d.circuit ? d.circuit.name || 'a kör megnevezése' : d.type === 'vakfedel' ? 'pl. Tartalék' : d.type === 'fi' ? 'pl. Konyha és fürdő' : t.name }) +
        (d.circuit ? '<p class="note" style="margin:0">Ha üres, a kör megnevezése kerül a rajzra és a feliratcsíkra. A körlistában mindig a megnevezés szerepel.</p>' : '') +
        '<div class="grid2">' + inputF('Gyártó', 'dev:brand', d.brand || '', { attrs: ' autocomplete="off"' }) +
        inputF('Típus / cikkszám', 'dev:article', d.article || '', { attrs: ' autocomplete="off" autocapitalize="off" spellcheck="false"' }) + '</div>' +
        '<label class="field">Megjegyzés<span class="ctl"><textarea rows="2" data-key="dev:note">' + esc(d.note || '') + '</textarea></span></label></section>';
      var res = ET.analyze(P, settings), mine = res.issues.filter(function (i) { return i.items ? i.items.some(function (x) { return x.id === d.id; }) : i.id === d.id; });
      if (mine.length) body += mine.map(function (i) { return '<article class="issue ' + i.level + '"><span class="ii">' + ic({ error: 'xc', warn: 'alert', tip: 'info' }[i.level], 'sm') + '</span><div class="ib"><b>' + esc(i.title) + '</b><p>' + esc(i.text) + '</p></div></article>'; }).join('');
      var act = function (cls, name, attrs, icon, label) {
        return '<button class="btn ' + cls + '" data-key="act:' + name + '" ' + attrs + (label ? ' aria-label="' + label[1] + '"' : '') + '>' + ic(icon, 'sm') + '<span>' + (label ? label[0] : name) + '</span></button>';
      };
      foot = '<div class="sheet-foot">' + act('danger', 'Törlés', 'data-act="del" data-id="' + d.id + '"', 'trash') + act('', 'Másolás', 'data-act="dup"', 'copy') +
        act('', 'balra', 'data-act="move" data-dir="-1"', 'left', ['Balra', 'Mozgatás balra']) + act('', 'jobbra', 'data-act="move" data-dir="1"', 'right', ['Jobbra', 'Mozgatás jobbra']) +
        act('primary', 'Kész', 'data-act="close"', 'check') + '</div>';
    } else if (sheet.kind === 'add') {
      title = 'Készülék hozzáadása';
      body = '<div class="types">' + ET.TYPE_ORDER.map(function (k) {
        var t = ET.TYPES[k], m = ET.modulesOf(ET.newDevice(k, settings, P.meta.supply));
        return '<button class="type" data-act="add" data-type="' + k + '"><i style="background:' + ET.CATEGORIES[t.cat].color + '"></i><span><b>' + esc(t.menu || t.name) + '</b><span>' + m + ' modul' + (m > P.cabinet.modules ? ', nem fér egy sorba' : '') + (k === 'fokapocs' ? ', most: ' + ET.poleName({ pole: ET.nextPole(P), ph: P.meta.supply }) : '') + '</span>' + (t.hint ? '<span>' + esc(t.hint) + '</span>' : '') + '</span></button>';
      }).join('') + '</div><div class="h2" style="margin-top:14px">Villás elosztósín</div><p class="note" style="margin:0">Nem foglal modulhelyet: a készülékek alján vagy tetején fut végig, modulonként egy villával. Darabolható.</p><div class="types">' + ET.BAR_ORDER.map(function (k) {
        var x = ET.BARS[k], lanes = x.lanes.concat(x.lanes, x.lanes).slice(0, Math.max(3, x.lanes.length));
        return '<button class="type" data-act="addbar" data-kind="' + k + '"><i style="background:#B87333"></i><span><b>' + esc(x.name) + '</b><span>' + lanes.join(', ') + '…</span></span></button>';
      }).join('') + '</div><div class="h2" style="margin-top:14px">Nulla- és PE-gyűjtősín</div><p class="note" style="margin:0">Nem foglal modulhelyet: a sorok fölé, közé vagy alá tehető, bárhová. Minden furata közös, egy furatba egy vezeték köthető.</p><div class="types">' + ET.BUSBAR_ORDER.map(function (k) {
        var x = ET.BUSBARS[k]; return '<button class="type" data-act="addbusbar" data-kind="' + k + '"><i class="bb-i ' + k.toLowerCase() + '"></i><span><b>' + esc(x.name) + '</b><span>' + ET.BUSBAR.holes + ' furat</span><span>' + esc(x.hint) + '</span></span></button>';
      }).join('') + '</div>';
    } else if (sheet.kind === 'busbar') {
      var bus = ET.findBusbar(P, sheet.id); if (!bus) { closeSheet(); return; }
      var list = function (a, b) { var r = []; for (; a <= b; a++) r.push(a); return r; }, Mb = P.cabinet.modules, usedN = 0;
      title = ET.BUSBARS[bus.kind].name + ' ' + bus.no; sub = laneName(bus.lane);
      var wired = ET.pointsOf(P, bus).map(function (h) {
        return wiresAt({ dev: bus.id, pt: h.id }).map(function (w) {
          var o = pointName(w.a.dev === bus.id ? w.b : w.a); usedN++;
          return '<div class="pw"><div class="pwn"><span>' + h.id.slice(1) + '. furat</span></div><div class="pwl"><div><span>' + esc(o) + '</span><button class="btn danger" data-act="cut" data-wire="' + wireIndex(w) + '" aria-label="Vezeték törlése: ' + esc(wireName(w)) + '">' + ic('trash', 'sm') + '</button></div></div></div>';
        }).join('');
      }).join('');
      body = '<section class="card">' + inputF('Felirat', 'bb:label', bus.label || '', { ph: bus.kind === 'N' ? 'pl. FI 1 nullája' : 'pl. Védőföld' }) +
        selectF('Hely', 'bb:lane', bus.lane, list(0, P.cabinet.rows).map(function (k) { return { v: k, t: laneName(k) }; }), { attrs: ' data-num="1"' }) + '<div class="grid2">' +
        selectF('Kezdő modul', 'bb:pos', bus.pos, list(0, Mb - bus.len).map(function (k) { return { v: k, t: (k + 1) + '.' }; }), { attrs: ' data-num="1"' }) +
        selectF('Hossz (modul)', 'bb:len', bus.len, list(ET.busbarMin(P, bus.holes), Mb), { attrs: ' data-num="1"' }) +
        selectF('Furatok száma', 'bb:holes', bus.holes, list(2, ET.BUSBAR.maxHoles), { attrs: ' data-num="1"' }) + '</div></section>' +
        '<section class="card wires-card"><div class="h2">Vezetékek (' + usedN + ')</div>' + (wired || '<p class="note" style="margin:0">Még nincs rajta vezeték.</p>') + '<p class="note" style="margin:0">' + (bus.holes - usedN) + ' szabad furat. Bekötni a rajzon lehet: nyomd meg a sín egyik furatát, aztán a másik pontot.</p></section>';
      var step = function (dx, dy, icon, text, label) { return '<button class="btn" data-act="bbmove" data-dx="' + dx + '" data-dy="' + dy + '" data-id="' + esc(bus.id) + '" data-key="act:bb' + dx + dy + '" aria-label="' + label + '">' + ic(icon, 'sm') + '<span>' + text + '</span></button>'; };
      foot = '<div class="sheet-foot six"><button class="btn danger" data-act="delbusbar" data-id="' + esc(bus.id) + '" data-key="act:Törlés">' + ic('trash', 'sm') + '<span>Törlés</span></button>' +
        step(0, -1, 'up', 'Fel', 'Mozgatás fel') + step(0, 1, 'down', 'Le', 'Mozgatás le') + step(-1, 0, 'left', 'Balra', 'Mozgatás balra') + step(1, 0, 'right', 'Jobbra', 'Mozgatás jobbra') +
        '<button class="btn primary" data-act="close" data-key="act:Kész">' + ic('check', 'sm') + '<span>Kész</span></button></div>';
    } else if (sheet.kind === 'bar') {
      var bm = ET.barMap(P).filter(function (x) { return x.bar.id === sheet.id; })[0]; if (!bm) { closeSheet(); return; }
      var bar = bm.bar, M = P.cabinet.modules, upTo = function (n, from) { var a = []; for (var i = from || 1; i <= n; i++) a.push(i); return a; };
      title = ET.BARS[bar.kind].name; sub = (bar.row + 1) + '. sor ' + (bar.side === 'top' ? 'felül' : 'alul');
      var lens = upTo(Math.min(ET.BAR_LENGTH, M - bar.pos)); if (lens.indexOf(bar.len) < 0) lens.push(bar.len);
      body = '<section class="card"><div class="grid2">' + selectF('Fajta', 'bar:kind', bar.kind, ET.BAR_ORDER) +
        selectF('Sor', 'bar:row', bar.row, P.rows.map(function (x, i) { return { v: i, t: (i + 1) + '. sor' }; }), { attrs: ' data-num="1"' }) +
        selectF('Oldal', 'bar:side', bar.side, [{ v: 'bottom', t: 'alul' }, { v: 'top', t: 'felül' }]) +
        selectF('Kezdő modul', 'bar:pos', bar.pos, upTo(Math.max(M, bar.pos + 1)).map(function (x) { return { v: x - 1, t: x + '.' }; }), { attrs: ' data-num="1"' }) +
        selectF('Hossz (modul)', 'bar:len', bar.len, lens, { attrs: ' data-num="1"' }) +
        (bar.kind === '3P+N' ? selectF('Első villa', 'bar:first', bar.first, ET.BARS[bar.kind].lanes.map(function (x, i) { return { v: i, t: x }; }), { attrs: ' data-num="1"' }) : '') + '</div></section>' +
        '<section class="card"><div class="h2">Villák</div><p class="note" style="margin:0">Nyomd meg, amelyiket ki kell hagyni (levágni), vagy vissza kell tenni.</p><div class="tines">' + bm.tines.map(function (t) {
          var what = t.dev ? pointName({ dev: t.dev, pt: t.pt }) : t.mod < M ? 'nincs alatta pont' : 'a soron kívül', cut = t.state === 'off' || t.state === 'bad';
          return '<button class="tine-b ' + t.state + '" data-act="tine" data-id="' + esc(bar.id) + '" data-i="' + t.i + '" data-key="tine:' + t.i + '" aria-pressed="' + !cut + '"><b>' + (t.mod + 1) + '. · ' + esc(t.label) + '</b><span>' + esc(cut ? 'kihagyva · ' + what : what) + '</span>' + (t.error ? '<span class="err">' + esc(t.error) + '</span>' : '') + '</button>';
        }).join('') + '</div></section><p class="note" style="margin:0">Betáp: a sín alá eső bármelyik pontra köthetsz vezetéket. Ha FI-hez ér a sín, onnan kap betápot.</p>';
      foot = '<div class="sheet-foot two"><button class="btn danger" data-act="delbar" data-id="' + esc(bar.id) + '" data-key="act:Törlés">' + ic('trash', 'sm') + '<span>Törlés</span></button><button class="btn primary" data-act="close" data-key="act:Kész">' + ic('check', 'sm') + '<span>Kész</span></button></div>';
    } else if (sheet.kind === 'finish') {
      title = PARTS[work].name + (ET.partDone(P, work) ? ': lezárva' : ': kész?'); body = finishSheet();
    } else if (sheet.kind === 'pmenu') {
      var it = index.filter(function (x) { return x.id === sheet.id; })[0] || { title: '' };
      title = it.title;
      body = '<div class="menu-list"><a class="btn" href="' + (part ? partHome(sheet.id) : '#/p/' + sheet.id + '/szekreny') + '">' + ic('grid', 'sm') + ' Megnyitás</a>' +
        '<button class="btn" data-act="savefile" data-id="' + sheet.id + '">' + ic('save', 'sm') + ' Mentés fájlba</button>' +
        '<button class="btn" data-act="pdup" data-id="' + sheet.id + '">' + ic('copy', 'sm') + ' Másolat készítése</button>' +
        '<button class="btn danger" data-act="pdel" data-id="' + sheet.id + '">' + ic('trash', 'sm') + ' ' + (HOST ? 'Törlés' : 'Törlés erről a készülékről') + '</button></div>' + hostHtml('menu', sheet.id);
    }
    var old = dlg.querySelector('.sheet-body'), id = sheet.kind + ':' + (sheet.id || ''), scroll = old && dlg.getAttribute('data-shown') === id ? old.scrollTop : 0;
    var docked = isDocked(), hasToast = dlg.contains(toastEl);
    dlg.classList.toggle('dock', docked); dlg.classList.toggle('hs', !!head); if (dlg.getAttribute('data-shown') !== id) dlg.classList.remove('tall'); document.body.classList.toggle('docked', docked); dlg.setAttribute('data-shown', id);
    dlg.innerHTML = '<div class="sheet-in"' + (head ? ' tabindex="-1" autofocus' : '') + '><div class="sheet-head">' + (head || '<h2>' + esc(title) + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</h2><button class="icon-btn" data-act="close" aria-label="Bezárás">' + ic('x') + '</button>') + '</div><div class="sheet-body">' + body + '</div>' + foot + '</div>';
    if (hasToast) dlg.appendChild(toastEl);
    if (scroll) dlg.querySelector('.sheet-body').scrollTop = scroll;
    HomeUI.paint();
  }

  // ---------- Műveletek a szekrényben ----------
  function addDevice(type) {
    var dev = ET.newDevice(type, settings, P.meta.supply);
    if (type === 'fokapocs') dev.params.pole = ET.nextPole(P); // egymás után felvéve összeáll a készlet
    var res = commitOp(function (p) { var r = ET.addDevice(p, dev, sel); if (r.ok && dev.circuit) ET.spreadPhases(p, [dev.id]); return r; });
    if (!res.ok) { toast(ET.roomProblem(P, dev), 6000); return; }
    sel = dev.id; tellPacked(res);
    if (ET.isCircuit(dev)) openSheet({ kind: 'device', id: dev.id }); else closeSheet();
    if (type === 'fokapocs' && ET.takesFeed(dev) && ET.rcds(P).some(function (d) { return ET.feedOf(P, d); })) toast('A meglévő FI-relék kötése nem változott. Ha a kapocsról kapjanak betápot, a rajzon kösd át őket.', 6000);
  }
  // Villás sín felvétele jó alaphelyre; utána az ablakában állítható
  function addBar(kind) {
    var spec = ET.suggestBar(P, kind, sel); if (!spec) { toast('Nincs szabad hely a sínnek: a készülékek alján már mindenhol van sín. Töröld vagy rövidítsd meg az egyiket.', 6000); return; }
    var was = phases(), res = commitOp(function (p) { return ET.addBar(p, spec); });
    if (!res.ok) { toast(res.error, 6000); return; }
    editBar(res.bar.id); toast(('Sín felvéve.' + skipText(res.skipped) + phaseText(was)).trim(), res.skipped.length ? 8000 : 0);
  }
  // Nulla- vagy PE-sín felvétele az utolsó sor alá; onnan húzással vagy az ablakában áthelyezhető
  function addBusbar(kind) {
    var res = commitOp(function (p) { return ET.addBusbar(p, kind); }); if (!res.ok) return;
    editBusbar(res.bar.id); toast(ET.devName(P, res.bar) + ' felvéve, ' + laneName(res.bar.lane) + '.');
  }
  function setBusbarField(id, key, v) {
    var patch = {}; patch[key] = v;
    var res = commitOp(function (p) { return ET.setBusbar(p, id, patch); });
    if (!res.ok) { toast(res.error, 6000); scheduleRender(); }
    flushRender(); revealSel();
  }
  function skipText(list) {
    if (!list.length) return '';
    return ' ' + list.length + ' villa kihagyva: ' + list.slice(0, 2).map(function (t) { return t.error; }).join(' ') + (list.length > 2 ? ' És még ' + (list.length - 2) + '.' : '');
  }
  // A sín a kör fázisát is megszabja; ha ettől más lett, azt kiírjuk
  function phases() { return ET.circuits(P).map(function (c) { return c.dev.circuit.phase; }); }
  function phaseText(was) { var n = phases().filter(function (x, i) { return x !== was[i]; }).length; return n ? ' ' + n + ' kör fázisa a sín szerint átállt.' : ''; }
  function setBarField(id, key, v) {
    var patch = {}; patch[key] = v; setBar(id, patch);
    flushRender(); revealSel();
  }
  function setBar(id, patch) {
    var was = phases();
    var res = commitOp(function (p) { return ET.setBar(p, id, patch); });
    if (!res.ok) { toast(res.error, 6000); scheduleRender(); } else { var msg = (skipText(res.skipped) + phaseText(was)).trim(); if (msg) toast(msg, 8000); }
  }
  // Készülék vagy villás sín nélküli utolsó sorok elhagyása
  function dropRows(p, n) {
    while (p.rows.length < n) p.rows.push([]);
    while (p.rows.length > n && !p.rows[p.rows.length - 1].length && !(p.bars || []).some(function (b) { return b.row === p.rows.length - 1; })) p.rows.pop();
  }
  function tellPacked(res) { if (res.packed !== null) toast('A(z) ' + (res.packed + 1) + '. sorban csak szétszórva volt elég hely, ezért összetoltam a készülékeket.', 6000); }
  function moveSel(dir) {
    if (!sel || !ET.find(P, sel)) return;
    if (!commitOp(function (p) { return ET.moveStep(p, sel, dir); }).ok) toast(dir > 0 ? 'A következő sorban nincs elég hely.' : 'Az előző sorban nincs elég hely.');
  }
  // t: a dropTarget eredménye
  function moveTo(id, t) {
    if (t.bar) { if (t.stay) return false; setBar(id, { row: t.r, side: t.side, pos: t.pos }); return ET.findBar(P, id).pos === t.pos; }
    if (t.busbar) return !t.stay && commitOp(function (p) { return ET.moveBusbar(p, id, t.lane, t.pos, t.before); }).ok;
    if (!ET.find(P, id) || t.stay) return false;
    if (commitOp(function (p) { return t.pos === undefined ? ET.moveDevice(p, id, t.r, t.before) : ET.placeDevice(p, id, t.r, t.want, t.at); }).ok) { sel = id; return true; }
    toast('Ebben a sorban nincs elég hely.'); return false;
  }
  // Ugyanoda tenné vissza? Akkor nincs mit menteni és visszavonni.
  function staysPut(id, r, beforeId) {
    var f = ET.find(P, id), next = f && P.rows[f.r][f.i + 1];
    return !!f && r === f.r && (beforeId || null) === (next ? next.id : null);
  }
  function dupSel() {
    if (!sel || !ET.find(P, sel)) return;
    var res = commitOp(function (p) { return ET.duplicateDevice(p, sel); });
    if (!res.ok) { toast('Ebben a sorban nincs hely a másolatnak.'); return; }
    sel = res.dev.id;
    if (sheet && sheet.kind === 'device') { sheet.id = sel; toast('Másolat elkészült, most ezt szerkeszted.'); }
    tellPacked(res);
  }
  function delDev(id) {
    var lone = ET.fittings(P.home).filter(function (f) { return f.circuit === id; }).length, res = commitOp(function (p) { return ET.removeDevice(p, id); }), n = res.ok && res.unwired.length;
    if (!res.ok) return;
    if (sel === id) sel = null; closeSheet();
    toast('Törölve' + (res.cut ? ', ' + res.cut + ' vezetékkel együtt' : '') + (n ? '; emiatt ' + n + ' készülék nincs bekötve' : '') + (lone ? '; a lakásban ' + lone + ' szerelvény kör nélkül maradt' : '') + ' – a visszavonás gombbal visszahozhatod.');
  }
  // Üzenet a megszűnt pontok vezetékeiről; üres, ha nem volt ilyen
  function cutText(n) { return n ? n + ' vezeték bontva, mert megszűnt a pontja. ' : ''; }

  // ---------- Fájlok ----------
  function safeName(s) { return String(s || 'terv').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'terv'; }
  // A claude.ai-on futó próbaverzióban a böngésző letöltése tiltott, ott az oldal a saját mentését adja; máshol null
  var hostSave = window.claude && window.claude.use ? window.claude.use('downloads').catch(function () { return null; }) : null;
  function download(name, text, mime) {
    if (hostSave) { hostSave.then(function (d) { if (!d) { save(name, text, mime); return; } d.save({ filename: name, data: new Blob([text], { type: mime }) }).catch(function () { toast('A mentés nem készült el.'); }); }); return; }
    save(name, text, mime);
  }
  function save(name, text, mime) {
    var blob = new Blob([text], { type: mime });
    var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    if (coarse && navigator.canShare) {
      try { var file = new File([blob], name, { type: mime }); if (navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: name }).catch(function () { /* megszakítva */ }); return; } } catch (e) { /* tovább a letöltésre */ }
    }
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  function saveFile(id) {
    var p = id && (!P || P.id !== id) ? LS.get('et.p.' + id) : P; if (!p) return;
    download(safeName(p.meta.customer) + '_' + (p.meta.date || '') + '.elosztoterv.json', JSON.stringify({ app: 'elosztotervezo', kind: 'project', v: 1, project: p }, null, 1), 'application/json');
  }
  function backup() {
    var all = index.map(function (x) { return LS.get('et.p.' + x.id); }).filter(Boolean);
    download('elosztotervezo_mentes_' + U.today() + '.json', JSON.stringify({ app: 'elosztotervezo', kind: 'backup', v: 1, settings: settings, projects: all }), 'application/json');
  }
  function importProject(p, silent) {
    p = ET.normalize(p, settings);
    if (index.some(function (x) { return x.id === p.id; })) {
      if (!silent && !confirm('Ez a terv már megvan ezen a készüléken. Felülírjam a fájlban lévővel?\n(Mégse = másolatként nyitja meg)')) p.id = U.uid();
    }
    var keep = P; P = p; saveProject(); P = keep;
    return p;
  }
  function openFile(file) {
    var rd = new FileReader();
    rd.onload = function () {
      try {
        var data = JSON.parse(rd.result);
        if (data && data.kind === 'backup') {
          if (!confirm('Biztonsági mentés: ' + (data.projects || []).length + ' terv és a beállítások. Visszatöltsem? A meglévő, azonos tervek felülíródnak.')) return;
          if (data.settings) { settings = readSettings(data.settings); saveSettings(); }
          (data.projects || []).forEach(function (p) { try { importProject(p, true); } catch (e) { /* hibás tervet kihagy */ } });
          toast('Visszatöltve.'); go('#/'); render(); return;
        }
        var p = importProject(data && data.project ? data.project : data);
        go(part ? partHome(p.id) : '#/p/' + p.id + '/szekreny');
      } catch (e) { toast('Nem sikerült megnyitni: ' + (e.message || 'hibás fájl')); }
    };
    rd.readAsText(file);
  }

  // ---------- Események ----------
  document.addEventListener('click', function (e) {
    if (eatClick) { eatClick = false; if (e.detail) return; } // a sorba kötés vége
    var at = e.detail && press && press.target.closest && press.target.closest('#app .cab.tap') ? press : { x: e.clientX, y: e.clientY, target: e.target }; press = null;
    if (e.target.closest('#app .cab.tap')) { cabTap(at.target, at.x, at.y, !e.detail); return; }
    var el = e.target.closest('[data-act]'); if (!el) return;
    var a = el.getAttribute('data-act'), id = el.getAttribute('data-id');
    switch (a) {
      case 'new': {
        var tpl = ET.TEMPLATES.filter(function (t) { return t.id === el.getAttribute('data-tpl'); })[0], house = ET.HOUSES.filter(function (t) { return t.id === (el.getAttribute('data-full') || el.getAttribute('data-house')); })[0];
        P = ET.newProject(settings, tpl || ET.NEW_PLAN); if (house) P.home = el.hasAttribute('data-full') ? house.full() : house.home(); house = house || el.getAttribute('data-house'); if (HOST) HOST.created(P); hist = []; fut = []; sel = null; saveProject();
        go(to(house ? 'lakas' : tpl ? 'szekreny' : 'adatok')); break;
      }
      case 'openfile': document.getElementById('file').click(); break;
      case 'navmap': jumpNav(e, el); break;
      case 'pmenu': openSheet({ kind: 'pmenu', id: id }); break;
      case 'pdup': {
        var src = LS.get('et.p.' + id); if (!src) break;
        src = ET.normalize(src, settings); src.id = U.uid(); src.meta.customer = (src.meta.customer || 'Névtelen terv') + ' (másolat)'; src.created = Date.now(); delete src.done;
        var keep = P; P = src; saveProject(); P = keep; closeSheet(); render(); toast('Másolat elkészült.'); break;
      }
      case 'pdel':
        if (!confirm(HOST ? HOST.removeText : 'Biztosan törlöd ezt a tervet erről a készülékről? Ha fájlba mentetted, onnan visszanyitható.')) break;
        LS.del('et.p.' + id); LS.del('et.docoff.' + id); delete lastTab[id]; LS.set('et.tabs', lastTab); HomeUI.forget(id); index = index.filter(function (x) { return x.id !== id; }); LS.set('et.index', index); if (HOST) HOST.removed(id); closeSheet(); render(); break;
      case 'savefile': saveFile(id); break;
      case 'backup': backup(); break;
      case 'clearprices': if (confirm('Törlöd a teljes saját árlistát?')) { settings.prices = {}; saveSettings(); render(); } break;
      case 'rail': railOn = !railed(); LS.set('et.rail', railOn); render(); break;
      case 'undo': undo(); break;
      case 'finask': openSheet({ kind: 'finish' }); break;
      case 'finopen': commitOp(function (p) { ET.setDone(p, work, false); return { ok: true }; }); closeSheet(); toast('Újra megnyitva, módosíthatod.'); break;
      case 'finok': case 'fingo': {
        var next = el.getAttribute('data-to'), name = PARTS[work].name;
        if (a === 'finok') commitOp(function (p) { ET.setDone(p, work, true); return { ok: true }; });
        closeSheet(); if (next) { go('#/p/' + P.id + '/' + PARTS[next].tab); toast(name + ': kész.'); } else HOST.finish(P.id); break;
      }
      case 'redo': redo(); break;
      case 'seg': {
        var key = el.getAttribute('data-key'), val = el.getAttribute('data-val');
        if (key.indexOf('room:') === 0) { HomeUI.field(key, val); break; }
        if (key.indexOf('set:') === 0) { setp(settings, key.slice(4), val); saveSettings(); scheduleRender(); break; }
        if (key === 'meta.supply') {
          var done = commitOp(function (p) { return ET.switchSupply(p, val, settings); }), over = done.over || [], left = done.left || [];
          var kinds = left.map(function (d) { return ET.typeOf(d).name; }).filter(function (x, i, l) { return l.indexOf(x) === i; }).join(', ');
          if (over.length || done.cut || done.grew || left.length) toast(cutText(done.cut) + (done.grew ? 'A készülékek nem fértek el, ezért a szekrény nagyobb lett: ' + done.grew + '. ' : '') + (left.length ? 'A már bekötött vagy cikkszámmal megadott készülék nem váltott át: ' + kinds + '. Ezt te cseréld. ' : '') + (!over.length ? '' : 'Figyelem: a további fázisok főelosztó kapcsai is bekerültek, a(z) ' + over.map(function (r) { return (r + 1) + '.'; }).join(', ') + ' sorban így nem fér el minden készülék.'), 6000);
          else if (/\/lakas$/.test(location.hash)) toast('Az elosztó mostantól ' + (val === '3F' ? '3' : '1') + ' fázisú. Visszavonható.', 5000);
          break;
        }
        if (key === 'meta.earthing') { var gone = commitOp(function (p) { return ET.setEarthing(p, val); }).cut; if (gone) toast(cutText(gone), 6000); break; }
        commit(function (p) {
          setp(p, key, val);
          if (key.indexOf('cabinet.') === 0) p.cabinet.enclosure = null;
        });
        break;
      }
      case 'sel': editDevice(id); break;
      case 'wireoff': unwire(); break;
      case 'wiremore': { var many, from = ET.isCore(wiring.done.a) ? wiring.done.b : wiring.done.a; from = nextFrom(many = from); if (!from) { toast(fullText(many.dev), 6000); break; } wiring = noWiring(); wiring.src = from; wiring.hold = true; render(); break; }
      case 'wirekeep': wiring.wire = null; if (wiring.src) render(); else unwire(); break;
      case 'wirecut': {
        var w = wiring.wire, anchor = w.b, box = ptBox(anchor);
        if (cutWire(w)) { wiring.wire = null; steady(box, anchor); }
        break;
      }
      case 'cut': cutWire(P.wires[+el.getAttribute('data-wire')]); break;
      case 'wires': wiresOn = !wiresOn; LS.set('et.wires', wiresOn); render(); break;
      case 'cores': coresOn = !coresOn; LS.set('et.cores', coresOn); if (!coresOn && (ET.isCore(wiring.src) || ET.isCoreWire(wiring.wire) || ET.isCoreWire(wiring.done))) wiring = noWiring(); if (!coresOn && ET.isCore(aim)) aim = null; render(); break;
      case 'fi3d': fi3d = !fi3d; LS.set('et.fi3d', fi3d); render(); break;
      case 'rotate3d': { var fd3 = ET.find(P, id).dev; V3.rotate(data3d(fd3), stripText(P, fd3, circuitNos(P)), fullName(fd3)); break; }
      case 'desel': sel = aim = null; render(); break;
      case 'move': moveSel(parseInt(el.getAttribute('data-dir'), 10)); break;
      case 'edit': editDevice(id); break;
      case 'dup': dupSel(); break;
      case 'del': delDev(id || sel); break;
      case 'addbar': addBar(el.getAttribute('data-kind')); break;
      case 'bar': editBar(id); break;
      case 'tine': {
        var done2 = commitOp(function (p) { return ET.setTine(p, id, +el.getAttribute('data-i'), el.getAttribute('aria-pressed') !== 'true'); });
        if (!done2.ok && done2.error) toast(done2.error, 6000); break;
      }
      case 'delbar':
        if (commitOp(function (p) { return ET.removeBar(p, id); }).ok) { closeSheet(); toast('Sín törölve – a visszavonás gombbal visszahozhatod.'); } break;
      case 'addbusbar': addBusbar(el.getAttribute('data-kind')); break;
      case 'busbar': editBusbar(id); break;
      case 'bbmove':
        if (!commitOp(function (p) { return ET.stepBusbar(p, id, +el.getAttribute('data-dx'), +el.getAttribute('data-dy')); }).ok) { toast('Arra nincs tovább hely.'); break; }
        flushRender(); revealSel(); break;
      case 'delbusbar': {
        var gone2 = commitOp(function (p) { return ET.removeBusbar(p, id); });
        if (gone2.ok) { closeSheet(); toast(cutText(gone2.cut) + 'Sín törölve – a visszavonás gombbal visszahozhatod.', gone2.cut ? 6000 : 0); } break;
      }
      case 'add': addDevice(el.getAttribute('data-type')); break;
      case 'addmenu': openSheet({ kind: 'add' }); break;
      case 'newcircuit': addDevice('mcb'); break;
      case 'close': if (sheet && HomeUI.docks(sheet)) HomeUI.keep(); closeSheet(); render(); break;
      case 'show': sel = ET.find(P, id) ? id : null; aim = { dev: id, pt: el.getAttribute('data-pt'), jump: true }; if (ET.isCore(aim) && !coresOn) { coresOn = true; LS.set('et.cores', true); } go('#/p/' + P.id + '/szekreny'); break;
      case 'runtake': commitOp(function (p) { var f = ET.find(p, id); if (!f) return { ok: false }; f.dev.circuit.lengthFrom = 'rajz'; return { ok: true }; }); break; // a módosítás utáni számítás írja be (ET.keepCircuitLengths)
      case 'csv': download(safeName(P.meta.customer) + '_anyagjegyzek.csv', ET.bomCsv(P, settings, hostPrices()), 'text/csv;charset=utf-8'); break;
      case 'print': window.print(); break;
      case 'docpart': flipDocPart(el.getAttribute('data-v')); break;
      case 'laboradd': commit(function (p) { p.labor.push({ id: U.uid(), name: 'Egyéb munka', unit: 'óra', qty: 1, price: 0, auto: null }); }); break;
      case 'labordel': commit(function (p) { p.labor = p.labor.filter(function (l) { return l.id !== id; }); }); break;
      case 'deflaboradd': settings.labor.push({ name: 'Új munkadíj sor', unit: 'db', price: 0, auto: null }); saveSettings(); render(); break;
      case 'deflabordel': settings.labor.splice(parseInt(el.getAttribute('data-i'), 10), 1); saveSettings(); render(); break;
      default: if (!HOST || !HOST.act(a, el)) HomeUI.click(a, el, e);
    }
  });

  // Körök táblázat: billentyűzettel is megnyitható
  document.addEventListener('keydown', function (e) {
    var t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    if (t && t.matches && t.matches('tr[data-act]') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); t.click(); return; }
    if (typing || !P || view.name !== 'proj') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (e.key === 'Escape' && pull && pull.on) { e.preventDefault(); dropPull(); return; }
    if (e.key === 'Escape' && wide) { e.preventDefault(); closeWide(); return; }
    if (e.key === 'Escape' && !dlg.open && barShown()) { e.preventDefault(); unwire(); return; }
    if (view.tab === 'szekreny' && sel && !dlg.open) {
      if (e.key === 'ArrowLeft' && e.altKey) { e.preventDefault(); moveSel(-1); }
      else if (e.key === 'ArrowRight' && e.altKey) { e.preventDefault(); moveSel(1); }
      else if (e.key === 'Delete') { e.preventDefault(); delDev(sel); }
      else if (e.key === 'Escape') { sel = null; render(); }
    }
  });

  // Mezők változása
  function fieldValue(el) {
    if (el.type === 'checkbox') return el.checked;
    var v = el.value;
    if (el.getAttribute('data-num')) return num(v, 0);
    return v;
  }
  // A kör hossza a lakás rajzából: innen jön, vagy átvehető; a kézzel beírt marad
  function runNote(d) {
    var home = P.home, c = home && home.pipes && home.pipes.length ? HomeCircuits.calc(P).by[d.id] : null, run; if (!c || !c.fits.length) return '';
    run = ET.circuitRun(P, d.id, HomeCircuits.calc(P)); if (run === null) return '<p class="note" style="margin:0">A hossz a lakás rajzából még nem számolható: valamelyik szerelvénye nem ér el csővel az elosztóig, vagy egy cső hossza nem ismert.</p>';
    if (d.circuit.lengthFrom === 'rajz') return '<p class="note" style="margin:0">A hossz a lakás rajzából jön: a legtávolabbi szerelvényig, ' + fmt(ET.homeSpare(home)) + '% ráhagyással. Ha mást írsz be, az marad.</p>';
    return num(d.circuit.length) === run ? '' : '<button class="btn" data-act="runtake" data-id="' + d.id + '" data-key="act:runtake">A rajz szerint ' + fmt(run, 2) + ' m, átveszem</button>';
  }
  function setDeviceField(id, path, v, typing) {
    var res = commitOp(function (p) {
      var f = ET.find(p, id), over; if (!f) return { ok: false };
      function change() {
        if (path === 'params.pole') return ET.setPole(p, id, v);
        if (path === 'width') return ET.setWidth(p, id, v);
        if (path.indexOf('params.') === 0) return ET.setParam(p, id, path.slice(7), v);
        if (path === 'circuit.phase') return ET.setPhase(p, id, v);
        if (path === 'circuit.ctype') ET.applyCircuitDefaults(f.dev, v, settings); else { setp(f.dev, path, v); if (path === 'circuit.length') delete f.dev.circuit.lengthFrom; }
        return { ok: true };
      }
      var done = change(); over = /^(width|params\.)/.test(path) && ET.rowUsed(p.rows[f.r]) > p.cabinet.modules;
      return done.ok ? { ok: true, msg: cutText(done.cut) + (over ? 'Figyelem: a sorban így nem fér el minden készülék.' : '') } : done;
    }, typing);
    if (!res.ok) { if (res.error) toast(res.error, 6000); scheduleRender(); } else if (res.msg) toast(res.msg, 6000);
    return res;
  }
  // A szerkesztő szövegmezői már gépelés közben átírják a rajzot
  document.addEventListener('input', function (e) {
    var el = e.target, key = (el.getAttribute && el.getAttribute('data-key')) || '';
    if (key.indexOf('dev:') !== 0 || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') || el.type === 'checkbox' || !sheet) return;
    setDeviceField(sheet.id, key.slice(4), fieldValue(el), sheet.id + '|' + key);
  });
  document.addEventListener('change', function (e) {
    var el = e.target, key = el.getAttribute && el.getAttribute('data-key'); if (!key) return;
    var v = fieldValue(el);
    if (key.indexOf('set:') === 0) {
      var path = key.slice(4);
      if (path === 'vat') v = num(v);
      setp(settings, path, v); saveSettings(); scheduleRender(); return;
    }
    if (key === 'allcable') { if (v) { ET.CIRCUIT_ORDER.forEach(function (k) { setp(settings, 'circuitDefaults.' + k + '.cable', v); }); saveSettings(); } scheduleRender(); return; }
    if (key.indexOf('art:') === 0) {
      var an = key.slice(4), av = el.value.trim();
      settings.articles = settings.articles || {};
      if (av) settings.articles[an] = av; else delete settings.articles[an];
      saveSettings(); scheduleRender(); return;
    }
    if (key.indexOf('price:') === 0) {
      var name = key.slice(6), pv = num(el.value, 0);
      if (pv) settings.prices[name] = pv; else delete settings.prices[name];
      saveSettings(); saveProject(); scheduleRender(); return;
    }
    if (key.indexOf('labor:') === 0) {
      var parts = key.split(':');
      commit(function (p) {
        var l = p.labor.filter(function (x) { return x.id === parts[1]; })[0]; if (!l) return;
        if (parts[2] === 'qty') { if (l.auto) l.qtyOverride = el.value.trim() === '' ? null : num(el.value); else l.qty = num(el.value); }
        else if (parts[2] === 'price') l.price = num(el.value);
        else l[parts[2]] = el.value;
      });
      return;
    }
    if (key.indexOf('room:') === 0) { HomeUI.field(key, el.value); return; }
    if (key.indexOf('bar:') === 0) { if (sheet) setBarField(sheet.id, key.slice(4), v); return; }
    if (key.indexOf('bb:') === 0) { if (sheet) setBusbarField(sheet.id, key.slice(3), v); return; }
    if (key.indexOf('dev:') === 0) {
      var dpath = key.slice(4), did = sheet && sheet.id; if (!did) return;
      // a gépelés közben már elmentett érték nem új lépés; utána a mezők is újrarajzolódnak
      if (typingKey !== did + '|' + key) setDeviceField(did, dpath, v);
      typingKey = null; scheduleRender();
      return;
    }
    if (key === 'cab.enclosure') {
      commit(function (p) {
        var e = ET.enclosure(v); p.cabinet.enclosure = e ? e.ref : null; if (!e) return;
        ET.reflow(p, function () { p.cabinet.modules = e.modules; });
        p.cabinet.rows = e.rows; p.cabinet.mount = e.mount; p.cabinet.ip = e.ip;
        dropRows(p, e.rows);
      });
      return;
    }
    if (key === 'cab.rows') {
      commit(function (p) {
        var n = parseInt(v, 10); p.cabinet.rows = n; p.cabinet.enclosure = null;
        dropRows(p, n);
      });
      return;
    }
    if (key === 'cab.modules') { commit(function (p) { ET.reflow(p, function () { p.cabinet.modules = parseInt(v, 10); }); p.cabinet.enclosure = null; }); return; }
    if (key.indexOf('meta.') === 0 || key.indexOf('cabinet.') === 0) { commit(function (p) { setp(p, key, v); if (key.indexOf('cabinet.') === 0) p.cabinet.enclosure = null; }); }
  });

  document.getElementById('file').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0]; if (f) openFile(f); e.target.value = '';
  });

  // Hová kerül az x, y pontra ejtett készülék? dx: ennyivel jobbra fogták meg a bal szélétől (px).
  // Eredmény: { rail, r, m, ok, stay }, és pos (első modulhely, a want és at az ET.placeDevice adatai), túltöltött soron belül before.
  function dropTarget(rail, id, x, y, dx) {
    var f = ET.find(P, id), r = parseInt(rail.getAttribute('data-row'), 10), t = { rail: rail, r: r, m: ET.modulesOf(f.dev), ok: true };
    if (r === f.r && ET.rowUsed(P.rows[r]) > P.cabinet.modules) { t.before = beforeAt(rail, x, y, id); t.stay = staysPut(id, r, t.before); return t; }
    var b = rail.getBoundingClientRect(), one = railPitch(rail);
    t.want = (x - dx - b.left - 3) / one; t.at = (x - b.left - 3) / one;
    var s = ET.spotFor(P, id, r, t.want, t.at); t.ok = s.ok; t.stay = !!s.stay; t.pos = s.ok ? s.pos : null;
    return t;
  }
  // Hová kerül az x, y pontra ejtett gyűjtősín? Eredmény: { busbar, lane, pos, before (ET.moveBusbar), m, ok, stay, y: a jel helye (képernyőn) }
  function busbarTarget(id, x, y, dx) {
    var b = ET.findBusbar(P, id), rows = [].slice.call(app.querySelectorAll('.cab .cab-row')).map(function (r) { return r.getBoundingClientRect(); }), rail = app.querySelector('.cab .rail').getBoundingClientRect(), one = (rail.width - 5) / P.cabinet.modules;
    var t = { busbar: true, m: b.len, ok: true, before: null, lane: Math.min(P.cabinet.rows, rows.filter(function (r) { return (r.top + r.bottom) / 2 < y; }).length) };
    t.pos = Math.min(P.cabinet.modules - b.len, Math.max(0, Math.round((x - dx - rail.left - 2.5) / one)));
    t.y = rows[t.lane] ? rows[t.lane].top - 5 : rows[rows.length - 1].bottom + 5;
    P.busbars.forEach(function (o) { // a tömb sorrendje dönti el, melyik kerül feljebb
      if (o === b || o.lane !== t.lane || t.before) return;
      var r = [].slice.call(app.querySelectorAll('.cab .bb')).filter(function (el) { return el.getAttribute('data-busbar') === o.id; })[0].getBoundingClientRect();
      if ((r.top + r.bottom) / 2 > y) { t.before = o.id; t.y = r.top; } else if (o.pos < t.pos + t.m && t.pos < o.pos + o.len) t.y = r.bottom + 5;
    });
    var q = { cabinet: P.cabinet, rows: P.rows, busbars: U.clone(P.busbars) }; ET.moveBusbar(q, id, t.lane, t.pos, t.before);
    t.stay = t.lane === b.lane && t.pos === b.pos && JSON.stringify(ET.busbarLayout(q)) === JSON.stringify(ET.busbarLayout(P));
    t.x = rail.left + 2.5 + t.pos * one; t.w = t.m * one;
    return t;
  }
  // Hová kerül az x, y pontra ejtett villás sín? A sor a legközelebbi, az oldal az, amelyikhez közelebb van. Eredmény: { bar: true, rail, r, side, pos, m, ok, stay, why }
  function barTarget(id, x, y, dx) {
    var b = ET.findBar(P, id), rail = null, best = Infinity, box, t, q, res;
    app.querySelectorAll('.cab .rail').forEach(function (el) { var k = el.getBoundingClientRect(), d = Math.max(k.top - y, y - k.bottom, 0); if (el.querySelector('.dev, .slot') && d < best) { best = d; rail = el; } }); if (!rail) return null;
    box = (rail.querySelector('.dev, .slot') || rail).getBoundingClientRect();
    t = { bar: true, rail: rail, r: parseInt(rail.getAttribute('data-row'), 10), side: y < (box.top + box.bottom) / 2 ? 'top' : 'bottom', m: b.len, box: box };
    t.pos = Math.min(Math.max(0, P.cabinet.modules - b.len), Math.max(0, Math.round((x - dx - rail.getBoundingClientRect().left - 3) / railPitch(rail))));
    t.stay = t.r === b.row && t.side === b.side && t.pos === b.pos; if (t.stay) { t.ok = true; return t; }
    var key = [id, t.r, t.side, t.pos].join(); if (!barSeen || barSeen.key !== key || barSeen.plan !== P) { q = U.clone(P); res = ET.setBar(q, id, { row: t.r, side: t.side, pos: t.pos }); barSeen = { key: key, plan: P, ok: res.ok, why: res.error }; }
    t.ok = barSeen.ok; t.why = barSeen.why; return t;
  }
  var barSeen = null; // a legutóbb kipróbált hely, hogy egy helyen állva ne számoljon újra
  // Egy modul szélessége a közzel együtt (3 px keret, 1 px köz, mint az app.css-ben)
  function railPitch(rail) { return (rail.getBoundingClientRect().width - 5) / P.cabinet.modules; }
  // A célhely jele a rajzon: a készülék leendő helye, túltöltött sorban vonal a készülékek között
  function markTarget(t, id) {
    clearTarget(); if (!t) return;
    if (t.busbar) {
      if (t.stay) return;
      var into = app.querySelector('.cab-in'), ib = into.getBoundingClientRect(), k = document.createElement('span');
      k.className = 'drop-mark bus'; k.setAttribute('aria-hidden', 'true'); k.style.left = t.x - ib.left + 'px'; k.style.top = t.y - ib.top + 'px'; k.style.width = t.w + 'px'; into.appendChild(k); return;
    }
    if (t.bar) {
      if (t.stay) return; var rr = t.rail.getBoundingClientRect(), z = document.createElement('span'), w1 = railPitch(t.rail); z.className = 'drop-mark comb-mark' + (t.ok ? '' : ' no'); z.setAttribute('aria-hidden', 'true');
      z.style.left = 3 + t.pos * w1 + 'px'; z.style.width = t.m * w1 - 1 + 'px'; z.style.top = (t.side === 'top' ? t.box.top - 27 : t.box.bottom) - rr.top + 'px'; t.rail.appendChild(z); return;
    }
    t.rail.classList.add(t.ok ? 'drop' : 'full');
    if (!t.ok || t.stay) return;
    var m = document.createElement('span'); m.className = 'drop-mark'; m.setAttribute('aria-hidden', 'true');
    if (t.pos !== undefined) { var one = railPitch(t.rail); m.style.left = 3 + t.pos * one + 'px'; m.style.width = t.m * one - 1 + 'px'; m.style.top = getComputedStyle(t.rail).paddingTop; }
    else {
      var devs = railDevs(t.rail, id), next = devs.filter(function (d) { return d.getAttribute('data-id') === t.before; })[0], by = next || devs[devs.length - 1];
      var rb = t.rail.getBoundingClientRect(), b = by.getBoundingClientRect(); // túltöltött sorban, helyben maradás nélkül mindig van másik készülék
      m.classList.add('line'); m.style.left = (next ? b.left - .5 : b.right + .5) - rb.left + 'px'; m.style.top = b.top - rb.top + 'px';
    }
    t.rail.appendChild(m);
  }
  // Túltöltött soron belül: melyik készülék elé kerül az adott pontra ejtett készülék (null: a sor végére)
  function railDevs(rail, id) { return Array.prototype.filter.call(rail.querySelectorAll('.dev[data-id]'), function (d) { return d.getAttribute('data-id') !== id; }); }
  function beforeAt(rail, x, y, id) {
    var devs = railDevs(rail, id), boxes = devs.map(function (d) { return d.getBoundingClientRect(); });
    if (!devs.length) return null;
    // túltöltött sorban a készülékek több vonalban vannak, ezért a magasság is számít
    y = Math.min(Math.max(y, boxes[0].top), boxes[boxes.length - 1].bottom);
    for (var i = 0; i < devs.length; i++) if (boxes[i].top > y || (y <= boxes[i].bottom && x < boxes[i].left + boxes[i].width / 2)) return devs[i].getAttribute('data-id');
    return null;
  }

  // Az iPhone a draggable elemet hosszú nyomásra maga kezdené húzni, az iPad tollnál is, ezért az csak egérnél él
  function setMouseDrag(on) {
    if (on === mouseDrag) return; mouseDrag = on;
    app.querySelectorAll('.cab.tap .dev[data-id], .cab.tap .bb, .cab.tap .comb').forEach(function (d) { d.setAttribute('draggable', on); });
  }
  ['pointerover', 'pointerdown'].forEach(function (n) {
    document.addEventListener(n, function (e) { setMouseDrag(e.pointerType === 'mouse'); }, true);
  });

  // Húzás ujjal: hosszú nyomásra megemelkedik, a rajz közben nem rajzolódik újra
  var HOLD_MS = 400, SLOP = 10, PEN_SLOP = 6, EDGE = 56, EDGE_WAIT = 350; // EDGE_WAIT: ennyi ms pihenés után görget a kötés húzása
  function touchOf(list) { return Array.prototype.filter.call(list, function (t) { return t.identifier === grab.touch; })[0]; }
  function clearTarget() {
    app.querySelectorAll('.drop,.full').forEach(function (x) { x.classList.remove('drop', 'full'); });
    app.querySelectorAll('.drop-mark').forEach(function (x) { x.remove(); });
  }
  // Ami a rajzon húzható: készülék, gyűjtősín, villás sín
  var GRABS = '.dev[data-id], .bb, .comb[data-bar]';
  function grabOf(el, g) { var bus = el.getAttribute('data-busbar'), bar = el.getAttribute('data-bar'); g.id = bus || bar || el.getAttribute('data-id'); g.bus = !!bus; g.bar = !!bar; g.el = el; return g; }
  function besideGrab(x, y) { var el = dlg.open && !dlg.classList.contains('beside') && deviceAt(x, y); return el && el.closest(GRABS); }
  // A mozdulat vége vagy megszakítása: minden jelölés eltűnik, a terv nem változik
  function dropGrab() {
    var g = grab; grab = null; if (!g) return;
    clearTimeout(g.timer); if (!g.on) return;
    release(); // húzás után nem jön kattintás
    cancelAnimationFrame(g.raf); g.layer.remove(); g.el.classList.remove('dragging'); clearTarget();
    document.body.classList.remove('grabbing');
  }
  // Megszakítva, de még van ujj a képernyőn: a mozdulat hátralévő része ne görgessen és ne koppintson
  function abortGrab() { var was = grab && grab.on; dropGrab(); if (was) grab = { dead: true }; }
  function pickUp() {
    dropPull(); // hosszan nyomva a készülék mozog, nem kötés indul
    var g = grab, el = g.el;
    if (g.under && dlg.open) { // az éppen írt mező értéke elmentődik, és a rajz újrarajzolása után ugyanazt fogja
      leaveField(); closeSheet(); render(); el = g.el = Array.prototype.filter.call(app.querySelectorAll('.cab.tap ' + GRABS.split(', ').join(', .cab.tap ')), function (x) { return grabOf(x, {}).id === g.id; })[0]; if (!el) { grab = null; return; }
    }
    if (!el.isConnected || dlg.open) { grab = null; return; }
    var box = el.getBoundingClientRect(), rail = el.closest('.rail, .bb-lane'), copy = el.cloneNode(true); V3.copy(el, copy);
    ['data-act', 'data-id', 'id', 'title', 'aria-label'].forEach(function (n) { copy.removeAttribute(n); });
    copy.classList.remove('sel'); copy.style.width = box.width + 'px'; copy.style.height = box.height + 'px'; if (g.bus || g.bar) copy.style.left = copy.style.top = 0; copy.tabIndex = -1;
    g.layer = document.createElement('div'); g.layer.className = 'grab-layer'; g.layer.setAttribute('aria-hidden', 'true');
    g.layer.innerHTML = '<div class="ghost tap" style="--m:' + P.cabinet.modules + ';width:' + rail.clientWidth + 'px"></div><div class="ghost-tip"></div>';
    g.ghost = g.layer.firstChild; g.tip = g.layer.lastChild; g.ghost.appendChild(copy);
    document.body.appendChild(g.layer); document.body.classList.add('grabbing'); el.classList.add('dragging');
    g.on = true; g.w = box.width; g.h = box.height; g.dx = Math.min(box.width, Math.max(0, g.x - box.left)); g.x0 = g.x; g.y0 = g.y; g.rx = g.ry = 0; g.moved = true; g.last = performance.now();
    if (navigator.vibrate) { try { navigator.vibrate(15); } catch (e) { /* nem kritikus */ } }
    g.raf = requestAnimationFrame(grabFrame);
  }
  // ---------- Áttekintő a szekrényrajz fölött (telefon, álló iPad) ----------
  // A kis rajzon keret mutatja, a szekrény melyik része látszik; rábökve oda ugrik
  function navRows() { return Array.prototype.slice.call(app.querySelectorAll('.cab-wrap .rail')); }
  function paintNav() {
    var map = app.querySelector('.nav-map'); if (!map || !map.offsetWidth) return;
    var band = visibleBand(), w = app.querySelector('.cab-wrap').getBoundingClientRect(), rails = navRows().map(function (e) { return e.getBoundingClientRect(); }), M = P.cabinet.modules, first = -1, last = -1;
    if (!rails.length) return;
    rails.forEach(function (b, i) { var mid = (b.top + b.bottom) / 2; if (mid > band.top && mid < band.bottom) { if (first < 0) first = i; last = i; } });
    var frame = map.querySelector('i'), k = map.firstElementChild.getBoundingClientRect().width / (M * 10 + 18), b = rails[0], u = b.width / M, from = Math.max(0, (w.left - b.left) / u), to = Math.min(M, (w.right - b.left) / u);
    frame.style.display = first < 0 || (to - from > M - .5 && first === 0 && last === rails.length - 1) ? 'none' : '';
    app.querySelector('.nav-tx b').textContent = first < 0 ? 'Szekrény' : first === last ? (first + 1) + '. sor' : last - first === 1 ? (first + 1) + '. és ' + (last + 1) + '. sor' : (first + 1) + '–' + (last + 1) + '. sor';
    if (first < 0) return;
    frame.style.left = (9 + from * 10 - 3) * k + 'px'; frame.style.width = ((to - from) * 10 + 6) * k + 'px';
    frame.style.top = (9 + first * 55 - 5) * k + 'px'; frame.style.height = ((last - first + 1) * 55 - 11 + 10) * k + 'px';
  }
  function jumpNav(e, map) {
    var b = map.firstElementChild.getBoundingClientRect(), rails = navRows(), n = rails.length; if (!n || !b.width || !e.clientX) return; // billentyűzetről nincs hely, ahová ugorjon
    var i = Math.min(n - 1, Math.max(0, Math.floor((e.clientY - b.top) / b.height * n))), wrap = app.querySelector('.cab-wrap'), r = rails[i].getBoundingClientRect(), w = wrap.getBoundingClientRect(), band = visibleBand();
    wrap.scrollLeft += r.left + (e.clientX - b.left) / b.width * r.width - (w.left + w.right) / 2;
    window.scrollBy(0, (r.top + r.bottom - band.top - band.bottom) / 2); paintNav();
  }
  var navRaf = 0;
  function queueNav() { if (!navRaf && P && view.name === 'proj' && view.tab === 'szekreny') navRaf = requestAnimationFrame(function () { navRaf = 0; paintNav(); }); }
  window.addEventListener('scroll', queueNav, { passive: true, capture: true }); window.addEventListener('resize', queueNav);

  // A rajzból látható sáv a fejléc (és ha ott áll, az áttekintő) és az alsó menü között
  function visibleBand() {
    var bar = app.querySelector('.tabbar').getBoundingClientRect();
    var top = app.querySelector('.topbar').getBoundingClientRect().bottom, nav = app.querySelector('.cab-nav');
    if (nav && nav.offsetHeight && getComputedStyle(nav).position === 'sticky') top = Math.max(top, nav.getBoundingClientRect().bottom);
    return { top: top, bottom: bar.top > innerHeight / 2 ? bar.top : innerHeight };
  }
  // Görgetési sebesség (px/s) a szélhez közel; csak ha az ujj a felvétel óta arrafelé mozdult
  function edgeSpeed(pos, start, lo, hi, edge) {
    if (pos < lo + edge && pos < start - 4) return -Math.min(1, (lo + edge - pos) / edge) * 700;
    if (pos > hi - edge && pos > start + 4) return Math.min(1, (pos - hi + edge) / edge) * 700;
    return 0;
  }
  function grabFrame(now) {
    var g = grab; if (!g || !g.on) return;
    var dt = Math.min(50, Math.max(0, now - g.last)) / 1000; g.last = now;
    var wrap = app.querySelector('.cab-wrap'), w = wrap.getBoundingClientRect(), v = visibleBand();
    g.ry += edgeSpeed(g.y, g.y0, v.top, v.bottom, EDGE) * dt; g.rx += edgeSpeed(g.x, g.x0, w.left, w.right, EDGE * .75) * dt;
    var sx = Math.trunc(g.rx), sy = Math.trunc(g.ry); g.rx -= sx; g.ry -= sy;
    if (sy) window.scrollBy(0, sy);
    if (sx) wrap.scrollLeft += sx;
    if (sx || sy || g.moved) { g.moved = false; showTarget(); }
    g.raf = requestAnimationFrame(grabFrame);
  }
  // Hová kerülne most (lásd dropTarget), vagy null, ha az ujj nincs a szekrény felett
  function grabTarget() {
    var g = grab, v = visibleBand(), y = Math.min(Math.max(g.y, v.top), v.bottom), c = app.querySelector('.cab').getBoundingClientRect(), f = shown(g.id), best = null, bd = Infinity;
    if (!f || y < c.top - 16 || y > c.bottom + 16 || g.x < c.left - 40 || g.x > c.right + 40) return null;
    if (g.bus) return busbarTarget(g.id, g.x, y, g.dx); if (g.bar) return barTarget(g.id, g.x, y, g.dx);
    app.querySelectorAll('.cab-row').forEach(function (row) {
      var b = row.getBoundingClientRect(), d = Math.max(b.top - y, y - b.bottom, 0); if (d < bd) { bd = d; best = row; }
    });
    return dropTarget(best.querySelector('.rail'), g.id, g.x, y, g.dx);
  }
  function showTarget() {
    var g = grab, t = grabTarget(), x = g.x - g.dx, y = g.y - g.h - 44; // az ujj fölött, hogy a célhely jele látszódjon
    // a jelek és a felirat csak új célhelynél változnak: képkockánként cserélve a böngésző az egész szekrényt újraszámolná
    var key = t ? [t.r, t.ok, t.stay, t.pos, t.before, t.lane, t.side, t.y === undefined ? '' : Math.round(t.y - app.querySelector('.cab-in').getBoundingClientRect().top)].join() : '', fresh = key !== g.key; g.key = key; if (fresh) markTarget(t, g.id);
    g.ghost.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    if (fresh) g.layer.classList.toggle('bad', !!t && !t.ok);
    if (fresh) g.tip.textContent = !t || t.stay ? 'Marad a helyén' : t.bar ? (t.r + 1) + '. sor ' + (t.side === 'top' ? 'felül' : 'alul') + ', ' + (t.pos + 1) + '. modultól' + (t.ok ? '' : ': nem fér ide') : t.busbar ? laneName(t.lane).replace(/^a/, 'A') + ', ' + (t.pos + 1) + '. modultól' : (t.r + 1) + '. sor' + (t.ok ? '' : ': nincs elég hely');
    if (fresh) g.half = g.tip.offsetWidth / 2 + 8; var half = g.half, tx = Math.min(Math.max(x + g.w / 2, half), innerWidth - half);
    g.tip.style.transform = 'translate(-50%,-100%) translate(' + tx + 'px,' + Math.max(y - 10, 40) + 'px)';
  }

  app.addEventListener('touchstart', function (e) {
    setMouseDrag(false);
    var on = Pen.fingers(e.touches), t = Pen.fingers(e.changedTouches)[0]; if (!t) return; // a tollat a pointer események viszik
    if (on.length > 1) { if (pull) { var was = pull.on; dropPull(); if (was) { dropGrab(); grab = { dead: true }; return; } } if (grab && !grab.dead) abortGrab(); return; }
    dropGrab(); dropPull();
    var el = e.target.closest && e.target.closest(GRABS);
    startPull(e.target, t.clientX, t.clientY, t.identifier, e.timeStamp); if (pull && pull.picked) return; // a kijelölt pontról mindig kötés indul, a készülék marad
    if (!el || dlg.open) return;
    grab = grabOf(el, { touch: t.identifier, x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, t0: e.timeStamp, timer: setTimeout(pickUp, HOLD_MS) });
  }, { passive: true });
  // Nyitott szerkesztő mellett az érintés az ablaké: ha a rajz egy készülékén tartják, az ablak bezárul, és a készülék megemelkedik
  dlg.addEventListener('touchstart', function (e) {
    var t = Pen.fingers(e.changedTouches)[0], el; if (!t) return; if (Pen.fingers(e.touches).length > 1) { if (grab && !grab.dead) abortGrab(); return; }
    dropGrab(); el = e.target === dlg && besideGrab(t.clientX, t.clientY); if (!el) return;
    grab = grabOf(el, { under: true, touch: t.identifier, x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, t0: e.timeStamp, timer: setTimeout(pickUp, HOLD_MS) });
  }, { passive: true });
  // Nem passzív: csak így tartható vissza a görgetés a megemelt készülék húzása közben. Előre kell felvenni, az iPhone a mozdulat közben felvettet nem veszi figyelembe.
  function onDragMove(e) {
    if (pull && pullMove(e, Array.prototype.filter.call(e.changedTouches, function (t) { return t.identifier === pull.touch; })[0])) return;
    if (!grab) return;
    if (grab.dead) { if (e.cancelable) e.preventDefault(); return; }
    var t = touchOf(e.changedTouches);
    if (grab.on) { if (e.cancelable) e.preventDefault(); if (t) { grab.x = t.clientX; grab.y = t.clientY; grab.moved = true; if (!stayed(grab, t.clientX, t.clientY)) grab.gone = true; } return; }
    if (t && Math.max(Math.abs(t.clientX - grab.x0), Math.abs(t.clientY - grab.y0)) > SLOP) dropGrab(); // ez görgetés
    else if (t) { grab.x = t.clientX; grab.y = t.clientY; }
  }
  function onDragEnd(e) {
    if (pull && pullEnd(e)) return;
    if (!grab) return;
    if (grab.dead) { if (e.cancelable) e.preventDefault(); if (!Pen.fingers(e.touches).length) grab = null; return; }
    var t = touchOf(e.changedTouches); if (!t) return;
    if (!grab.on) { dropGrab(); return; } // rövid koppintás: a kattintás köt vagy nyitja a szerkesztőt
    if (e.cancelable) e.preventDefault();
    // Ha a böngésző közben elakadt, a rövid koppintás vége is csak HOLD_MS után ér ide: az érintés valódi hossza dönt, különben elveszne
    if (e.timeStamp - grab.t0 < HOLD_MS && Math.max(Math.abs(t.clientX - grab.x0), Math.abs(t.clientY - grab.y0)) <= SLOP) { dropGrab(); cabTap(e.target, t.clientX, t.clientY); return; }
    grab.x = t.clientX; grab.y = t.clientY; finishGrab();
  }
  [app, dlg].forEach(function (el) { el.addEventListener('touchmove', onDragMove, { passive: false }); el.addEventListener('touchend', onDragEnd, { passive: false }); el.addEventListener('touchcancel', dropAll); });
  // ---------- Hosszú nyomás, elhúzás nélkül elengedve: a készülék szélessége ----------
  // Kis ablak a készülék mellett, a pontok sávjában kezdett nyomásra is, így nem kell a készülék közepét eltalálni. A síneknek a saját szerkesztője nyílik.
  // wide: { id, el } a nyitott ablak; wideShut: a mostani nyomás zárta be, ezért a rajzon nem köt és nem nyit semmit
  var wide = null, wideShut = false;
  function stayed(g, x, y) { return Math.max(Math.abs(x - g.x0), Math.abs(y - g.y0)) <= SLOP; }
  function holdOpen(g) { if (g.bus) editBusbar(g.id); else if (g.bar) editBar(g.id); else openWide(g.id); }
  function closeWide() { if (!wide) return; wide.el.remove(); wide = null; document.body.classList.remove('widening'); }
  function openWide(id) {
    closeWide(); if (!ET.find(P, id)) return;
    if (!wiring.src) { sel = id; aim = null; wiring = noWiring(); }
    var el = document.createElement('div'); el.className = 'wide-pop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Szélesség');
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button'), step; if (!b || !wide) return;
      if (b.hasAttribute('data-shut')) { closeWide(); return; }
      if (b.hasAttribute('data-more')) { closeWide(); editDevice(id); return; }
      step = ET.widthStep(P, id, +b.getAttribute('data-step')); if (step.path) setDeviceField(id, step.path, step.v); paintWide();
    });
    render(); document.body.appendChild(el); document.body.classList.add('widening'); wide = { id: id, el: el }; paintWide();
    // a készülék alá kerül, ha ott elfér, különben fölé; utána a helyén marad, hogy a gombjai ne ugorjanak el az ujj alól
    var dev = app.querySelector('.cab .dev.sel') || deviceEl(id), d = dev.getBoundingClientRect(), v = visibleBand(), bar = app.querySelector('.wiring-bar'), low = v.bottom, h = el.offsetHeight, w = el.offsetWidth;
    if (bar) low = Math.min(low, bar.getBoundingClientRect().top);
    var y = d.bottom + 10 + h <= low ? d.bottom + 10 : d.top - 10 - h >= v.top ? d.top - 10 - h : low - h - 8;
    el.style.left = Math.round(Math.min(Math.max((d.left + d.right - w) / 2, 8), innerWidth - w - 8)) + 'px'; el.style.top = Math.round(Math.max(8, y)) + 'px'; wide.top = d.top;
  }
  function deviceEl(id) { return Array.prototype.filter.call(app.querySelectorAll('.cab .dev[data-id]'), function (x) { return x.getAttribute('data-id') === id; })[0]; }
  function paintWide() {
    if (!wide) return;
    var f = P && view.name === 'proj' && view.tab === 'szekreny' && !dlg.open && ET.find(P, wide.id); if (!f) { closeWide(); return; }
    var d = f.dev, less = ET.widthStep(P, d.id, -1), more = ET.widthStep(P, d.id, 1), own = !ET.typeOf(d).sized && d.width && d.width !== ET.defaultModules(d);
    function step(dir, s, name) { return '<button type="button" class="btn" data-step="' + dir + '" aria-label="' + name + '"' + (s.path ? '' : ' disabled') + '>' + (dir > 0 ? '+' : '−') + '</button>'; }
    wide.el.innerHTML = '<div class="wp-top"><b>' + esc(fullName(d)) + '</b><button type="button" class="icon-btn" data-shut aria-label="Bezárás">' + ic('x') + '</button></div>' +
      '<div class="wp-row">' + step(-1, less, 'Keskenyebb') + '<span role="status"><b>' + ET.modulesOf(d) + '</b> modul széles</span>' + step(1, more, 'Szélesebb') + '</div>' +
      '<p>' + esc(more.why || (own ? 'Alapból ' + ET.defaultModules(d) + ' modul.' : less.why || '')) + '</p>' +
      '<button type="button" class="btn" data-more>' + ic('edit', 'sm') + ' Összes adat</button>';
  }
  document.addEventListener('pointerdown', function (e) {
    wideShut = false; if (!wide || wide.el.contains(e.target)) return;
    closeWide(); wideShut = !wiring.src && !!e.target.closest && !!e.target.closest('.cab.tap');
  }, true);
  window.addEventListener('resize', closeWide);
  // Elgörgetve a készülék már nincs az ablak mellett
  window.addEventListener('scroll', function () { var el = wide && deviceEl(wide.id); if (el && Math.abs(el.getBoundingClientRect().top - wide.top) > 40) closeWide(); }, { passive: true, capture: true });
  // Letétel: a készülék vagy a sín a célhelyre kerül
  function finishGrab() {
    var id = grab.id, g = grab, to = grabTarget();
    dropGrab(); if (g.touch !== 'pen' && !g.gone && stayed(g, g.x, g.y)) { holdOpen(g); return; } if (!to) return;
    if (!moveTo(id, to)) return;
    flushRender();
    if (to.bar) return;
    if (to.busbar) { [].forEach.call(app.querySelectorAll('.cab .bb'), function (x) { if (x.getAttribute('data-busbar') === id) revealX(x); }); return; }
    // a most letett készülék látszódjon: a sor végére kerülve ne csússzon ki oldalra, és a megjelenő gombsor se takarja el
    var bar = app.querySelector('.selbar'), dev = app.querySelector('.dev.sel'); if (!bar || !dev) return;
    revealX(dev);
    var over = dev.getBoundingClientRect().bottom + 12 - bar.getBoundingClientRect().top;
    if (over > 0) window.scrollBy(0, over);
  }
  // Minden folyamatban lévő mozdulat megszakítása
  function dropAll() { stroke = null; dropGrab(); dropPull(); }
  document.addEventListener('visibilitychange', function () { if (document.hidden) dropAll(); });
  // Hosszú nyomásra a rendszer menüje se jelenjen meg
  document.addEventListener('contextmenu', function (e) { if (grab || (/^(touch|pen)$/.test(e.pointerType) && e.target.closest('.cab.tap'))) e.preventDefault(); });

  // ---------- Sorba kötés húzással ----------
  // Egy csatlakozópontról indulva a mozdulat végighalad a többi ponton, és felengedéskor mind a kiindulóponthoz kötődik: mindegyik külön vezetékkel,
  // mint az „Innen többet is” gombnál, nem láncban. Indul: a már kijelölt pontról azonnal, más pontról PULL_MS tartás után. Ujjal a HOLD_MS-ig tartott
  // készülék továbbra is megemelkedik. A szabály az ET.connect: a kötések előbb a terv másolatán (trial) készülnek el, így húzás közben is a valódi
  // eredmény látszik. A rajz közben nem rajzolódik újra, csak osztályokat és egy előnézeti svg-t kap (dropPull mindet leveszi).
  // got: a leendő vezetékek ({ a, b, side }), no: a kimaradók ({ e, why }), from: a következő vezeték kiindulása (gyűjtősínnél mindig új furat)
  var PULL_MS = 250, PULL_NEAR = 26, pull = null, eatClick = false;
  function pullReady(g, now) { return g.picked || g.ready || now - g.t0 >= PULL_MS; }
  function pullEl(e, side) { return Array.prototype.filter.call(app.querySelectorAll('.cab .pt'), function (x) { return x.getAttribute('data-dev') === e.dev && x.getAttribute('data-pt') === e.pt && (!side || side === 'both' || x.getAttribute('data-side') === side); })[0]; }
  // Jelölés a rajzon, amelyet a dropPull visszavon
  function pullMark(g, el, cls, off) { if (!el) return; g.was.push([el, el.className]); el.classList.remove('can', 'off', 'linked', 'armed'); if (!off) el.classList.add(cls); }
  function startPull(target, x, y, touch, now) {
    if (dlg.open || !target.closest || !target.closest('.cab.tap')) return;
    var bb = target.closest('.bb'), dev = target.closest('.dev[data-id]'), s = wiring.src, e = null, side = 'both', el;
    if (bb) {
      var id = bb.getAttribute('data-busbar'), h; if (target.closest('.bb-h')) return;
      if (s && s.dev === id) e = s; else if ((h = ET.freeHole(P, id, busbarNear(bb, x)))) e = { dev: id, pt: h };
    } else if ((el = dev ? bandPoint(dev, x, y) : target.closest('.cores') ? corePoint(target.closest('.cores'), x) : target.closest('.pt'))) { e = { dev: el.getAttribute('data-dev'), pt: el.getAttribute('data-pt') }; side = el.getAttribute('data-side'); }
    if (!e) return;
    var g = pull = { src: e, from: e, side: side, touch: touch, x: x, y: y, x0: x, y0: y, t0: now, picked: samePoint(s, e), ready: false, on: false, was: [], got: [], no: [], seen: {} };
    if (!g.picked) g.timer = setTimeout(function () { // enyhe jelzés: innen már húzható
      g.ready = true; pullMark(g, pullEl(e, side), 'armed'); if (navigator.vibrate) { try { navigator.vibrate(8); } catch (er) { /* nem kritikus */ } }
    }, PULL_MS);
  }
  // A mozdulat vége vagy megszakítása: minden jelölés eltűnik, a terv nem változik
  function dropPull() {
    var g = pull; pull = null; if (!g) return;
    clearTimeout(g.timer); g.was.reverse().forEach(function (x) { x[0].className = x[1]; });
    if (!g.on) return;
    if (g.touch === null) eatClick = true; // az egérgomb felengedése kattintást is ad
    cancelAnimationFrame(g.raf); g.layer.remove(); g.svg.remove(); document.body.classList.remove('grabbing', 'pulling'); release();
  }
  function beginPull() {
    var g = pull, can = ET.connectable(P, g.src); dropGrab(); g.on = true; g.trial = JSON.parse(JSON.stringify(P));
    app.querySelectorAll('.cab .pt').forEach(function (el) {
      var e = { dev: el.getAttribute('data-dev'), pt: el.getAttribute('data-pt') };
      if (!samePoint(e, g.src)) pullMark(g, el, wireIndex({ a: g.src, b: e }) >= 0 ? 'linked' : can[e.dev + '|' + e.pt] === null ? 'can' : 'off');
      else pullMark(g, el, 'src');
    });
    document.body.classList.add('grabbing', 'pulling');
    g.layer = document.createElement('div'); g.layer.className = 'grab-layer pull-layer'; g.layer.setAttribute('aria-hidden', 'true'); g.layer.innerHTML = '<div class="ghost-tip"></div>'; g.tip = g.layer.firstChild; document.body.appendChild(g.layer);
    g.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); g.svg.setAttribute('class', 'pull-wires'); app.querySelector('.cab-in').appendChild(g.svg);
    g.map = pullMap(); var p = g.map.place(g.x0, g.y0); g.px = g.ax = p.x; g.py = g.ay = p.y; g.flat = false; g.still = g.last = performance.now(); g.rx = g.ry = 0; g.moved = true;
    if (navigator.vibrate) { try { navigator.vibrate(15); } catch (er) { /* nem kritikus */ } }
    g.raf = requestAnimationFrame(pullFrame);
  }
  // A pontok helye a szekrény belsejéhez képest, ezért görgetés közben is érvényes. hit: melyik pontot jelenti ez a hely? A készülék mellé csúszott ujj is számít
  function pullMap() {
    var root = app.querySelector('.cab-in'), R = root.getBoundingClientRect(), devs = [], buses = [], sup = [], cables = [], from = pointOf(pull.src), skip = ET.isCore(pull.src) || !/^(N|PE|PEN)$/.test(from.wire);
    function box(el) { var b = el.getBoundingClientRect(); return { l: b.left - R.left, r: b.right - R.left, t: b.top - R.top, b: b.bottom - R.top }; }
    function pts(el, side) { return Array.prototype.map.call(el.querySelectorAll('.pt[data-side="' + side + '"]'), function (p) { var b = box(p); return { dev: p.getAttribute('data-dev'), pt: p.getAttribute('data-pt'), side: side, x: (b.l + b.r) / 2 }; }); }
    root.querySelectorAll('.dev[data-id]').forEach(function (d) { devs.push({ box: box(d), top: pts(d, 'top'), bottom: pts(d, 'bottom') }); });
    root.querySelectorAll('.bb').forEach(function (b) { buses.push({ box: box(b.querySelector('.bb-b')), dev: b.getAttribute('data-busbar'), n: b.querySelectorAll('.hole').length }); });
    root.querySelectorAll('.supply .pt').forEach(function (p) { sup.push({ box: box(p), dev: 'main', pt: p.getAttribute('data-pt'), side: 'bottom' }); });
    // a körök kábelerei közül csak a kiindulás vezetője számít: sín mentén húzva körönként az N vagy a PE ér kötődik be
    if (!skip) root.querySelectorAll('.cores').forEach(function (c) { cables.push({ box: box(c), cable: pts(c, 'cable').filter(function (q) { return from.wire === 'PEN' || q.pt === 'k' + from.wire; })[0] || null }); });
    function out(b, y) { return Math.max(b.t - y, y - b.b, 0); }
    return {
      place: function (x, y) { var r = root.getBoundingClientRect(); return { x: x - r.left, y: y - r.top }; },
      hit: function (x, y) {
        var best = null, bd = PULL_NEAR;
        sup.concat(buses, cables, devs).forEach(function (o) {
          var b = o.box, d = out(b, y); if (x < b.l || x > b.r || d > bd || ((best || !bd) && d === bd)) return;
          if (o.dev) { bd = d; best = o.n ? { dev: o.dev, bus: true, near: (x - b.l) / (b.r - b.l) * o.n + .5 } : o; return; }
          if ('cable' in o) { bd = d; best = o.cable; return; }
          var h = Math.min(BAND, (b.b - b.t) / 3), list = y < b.t + h ? o.top : y > b.b - h ? o.bottom : []; bd = d;
          best = list.reduce(function (a, p) { return !a || Math.abs(p.x - x) < Math.abs(a.x - x) ? p : a; }, null);
        });
        return best;
      },
      // egy pont helye és az, hogy melyik irányba megy el onnan a vezeték
      spot: function (e, side) { var el = pullEl(e, side); if (!el) return null; var b = box(el), top = side === 'top' || side === 'cable', d = el.closest('.dev'), D = d ? box(d) : b; return { x: (b.l + b.r) / 2, y: top ? D.t : D.b, out: (top ? D.t - 12 : D.b + 12) }; }
    };
  }
  // Rövid ok a kimaradó pontokhoz (az ET.connect teljes üzenete az egyenkénti kötésnél látszik)
  function shortWhy(error) {
    return /már (össze|rá|be) van|már összeköti|kört zárna/.test(error) ? 'már be van kötve' : /fázis/.test(error) ? 'más fázis' : /különböző vezetők/.test(error) ? 'más vezető' : /foglalt/.test(error) ? 'nincs szabad furat' : 'nem köthető';
  }
  function isSpd(id) { var f = id !== 'main' && ET.find(P, id); return !!f && f.dev.type === 'spd'; }
  function takePoint(g, hit) {
    var key = hit.bus ? hit.dev : hit.dev + '|' + hit.pt, e, no = null, a = g.from; if (g.seen[key] || hit.dev === g.src.dev) return; // a saját készülék pontjain át kell haladni, az nem kimaradás
    g.seen[key] = true; if (isSpd(hit.dev) && !g.spd) g.spd = isSpd(g.src.dev) ? g.src.dev : hit.dev;
    if (hit.bus) { e = { dev: hit.dev, pt: ET.freeHole(g.trial, hit.dev, hit.near) || 'f1' }; if (ET.busbarWire(g.trial, hit.dev, g.src)) no = 'már be van kötve'; else if (!ET.freeHole(g.trial, hit.dev, hit.near)) no = 'nincs szabad furat'; }
    else { e = { dev: hit.dev, pt: hit.pt }; if (ET.findBusbar(P, g.src.dev) && ET.busbarWire(g.trial, g.src.dev, e)) no = 'már be van kötve'; else if (!a) no = 'nincs szabad furat'; }
    if (!no && isSpd(hit.dev) && g.spd !== hit.dev) no = 'külön kör'; // két levezetőt egy húzás nem köt össze (Szilveszter, 2026-12-29); koppintva továbbra is köthető
    if (!no) { var res = ET.connect(g.trial, a, e); if (!res.ok) no = shortWhy(res.error); }
    if (no) g.no.push({ e: e, why: no }); else { g.got.push({ a: a, b: e, side: hit.side || 'both' }); g.from = nextFrom(a, g.trial); }
    g.note = no ? partName(e) + ' kimarad: ' + no : pointName(e);
    Array.prototype.forEach.call(app.querySelectorAll('.cab .pt'), function (el) { if (el.getAttribute('data-dev') === e.dev && el.getAttribute('data-pt') === e.pt && (hit.bus || el.getAttribute('data-side') === hit.side)) pullMark(g, el, no ? 'pull-no' : 'pull-got'); });
    if (navigator.vibrate && !no) { try { navigator.vibrate(8); } catch (er) { /* nem kritikus */ } }
    g.drawn = false;
  }
  function partName(e) { return e.dev === 'main' ? 'Betáp' : ET.devName(P, ET.findBusbar(P, e.dev) || ET.find(P, e.dev).dev); }
  // A mozdulat új szakasza, a gyors húzás miatt sűrűn végignézve. Pont akkor számít, ha a mozdulat ott vízszintesen halad, megáll vagy véget ér:
  // így a másik sorba átmenet közben keresztezett készülékek nem kötődnek be. now nélkül: felengedés
  function sweepPull(g, now) {
    var w = app.querySelector('.cab-wrap').getBoundingClientRect(), v = visibleBand();
    var p = g.map.place(Math.min(Math.max(g.x, w.left + 1), w.right - 1), Math.min(Math.max(g.y, v.top + 1), v.bottom - 1)), n = Math.max(1, Math.ceil(Math.max(Math.abs(p.x - g.px), Math.abs(p.y - g.py)) / 6)), hit = null;
    for (var i = 1; i <= n; i++) {
      var x = g.px + (p.x - g.px) * i / n, y = g.py + (p.y - g.py) * i / n, dx = Math.abs(x - g.ax), dy = Math.abs(y - g.ay);
      var id = (hit = g.map.hit(x, y)) && hit.dev + '|' + hit.pt;
      if (id !== g.over) { g.over = id; g.flat = false; g.ax = x; g.ay = y; g.still = now || 0; } // új pont: az irány itt kezdődik újra
      else if (Math.max(dx, dy) >= 8) { g.flat = dx >= dy; g.ax = x; g.ay = y; g.still = now || 0; }
      if (hit && g.flat) takePoint(g, hit);
    }
    g.px = p.x; g.py = p.y;
    if (hit && (!now || now - g.still > 180)) takePoint(g, hit);
  }
  function pullFrame(now) {
    var g = pull; if (!g || !g.on) return;
    var dt = Math.min(50, Math.max(0, now - g.last)) / 1000, w = app.querySelector('.cab-wrap'), b = w.getBoundingClientRect(), v = visibleBand(); g.last = now;
    // Az oldal áll; csak akkor gördül, ha az ujj a képernyő szélén megpihen: így az alsó sor is elérhető, de menet közben nem csúszik el a rajz
    var ey = Math.abs(g.y - g.y0) > 24 ? edgeSpeed(g.y, g.y0, v.top, v.bottom, EDGE) : 0; if (!ey) g.edge = 0; else if (!g.edge) g.edge = now; if (ey && now - g.edge > EDGE_WAIT) g.ry += ey * dt;
    g.rx += edgeSpeed(g.x, g.x0, b.left, b.right, EDGE * .75) * dt;
    var sx = Math.trunc(g.rx), sy = Math.trunc(g.ry); g.rx -= sx; g.ry -= sy;
    if (sy) window.scrollBy(0, sy); if (sx) w.scrollLeft += sx;
    sweepPull(g, performance.now()); drawPull(g);
    g.raf = requestAnimationFrame(pullFrame);
  }
  // Előnézet: a leendő vezetékek a vezető színével, a kiindulástól az ujjig pontozott vonal, az ujj felett a darabszám
  function drawPull(g) {
    var s = g.map.spot(g.src, g.side), sig = [g.px, g.py, g.got.length, g.no.length, g.x, g.y].map(Math.round).join(); if (!s || sig === g.sig) return; g.sig = sig;
    var kind = (ET.wireMap(g.trial).kinds[g.src.dev + '|' + g.src.pt]) || (pointOf(g.src) || {}).name, color = look(kind).color, d = '';
    g.got.forEach(function (w) { var t = g.map.spot(w.b, w.side); if (t) d += 'M' + s.x + ' ' + s.y + 'V' + s.out + 'H' + t.x + 'V' + t.y; });
    g.svg.innerHTML = '<path class="lead" d="M' + s.x + ' ' + s.y + 'V' + s.out + 'H' + g.px + 'V' + g.py + '"/>' + (d ? '<path class="glow" d="' + d + '"/><path class="now" stroke="' + color + '" d="' + d + '"/>' : '');
    g.tip.innerHTML = '<b>' + g.got.length + ' vezeték</b><span>' + esc(g.note || 'Húzd végig a pontokon') + '</span>';
    var half = g.tip.offsetWidth / 2 + 8, x = Math.min(Math.max(g.x, half), innerWidth - half);
    g.tip.style.transform = 'translate(-50%,-100%) translate(' + x + 'px,' + Math.max(g.y - 58, visibleBand().top + g.tip.offsetHeight + 4) + 'px)';
  }
  // Eredmény: true, ha a mozdulat a kötésé (a görgetés és a készülék húzása ilyenkor nem indul)
  function pullMove(e, t) {
    var g = pull;
    if (t) { g.x = t.clientX; g.y = t.clientY; }
    if (!g.on) {
      var far = Math.max(Math.abs(g.x - g.x0), Math.abs(g.y - g.y0)) > (g.touch === null ? 4 : g.touch === 'pen' ? PEN_SLOP : SLOP);
      if (!pullReady(g, e.timeStamp)) { if (far) dropPull(); return false; } // ez görgetés vagy a készülék húzása
      if (far) beginPull();
    }
    if (g.on) sweepPull(g, performance.now()); // minden mozdulat számít, akkor is, ha a kirajzolás késik
    if (e.cancelable && g.touch !== null) { e.preventDefault(); g.held = true; }
    return true;
  }
  function pullEnd(e) {
    var g = pull, t = Array.prototype.filter.call(e.changedTouches, function (t) { return t.identifier === g.touch; })[0]; if (!t) return g.on;
    if (g.on) { if (e.cancelable) e.preventDefault(); g.x = t.clientX; g.y = t.clientY; finishPull(); return true; }
    dropPull();
    if (g.picked && e.timeStamp - g.t0 >= HOLD_MS && ET.find(P, g.src.dev)) { if (e.cancelable) e.preventDefault(); release(); openWide(g.src.dev); return true; } // a kijelölt ponton tartva sem húz, sem köt
    if (!g.held) return false; // rövid koppintás: a kattintás kijelöl vagy köt
    // a visszatartott apró mozdulat után a böngésző nem biztos, hogy kattintást küld
    if (e.cancelable) e.preventDefault(); dropGrab(); release(); cabTap(e.target, t.clientX, t.clientY); return true;
  }
  function finishPull() {
    var g = pull; sweepPull(g); var last = g.got[g.got.length - 1], at = last && ptBox(last.b, last.side === 'both' ? null : last.side), hold = wiring.hold && g.picked, stay = hold || (g.picked && !last);
    dropPull(); sel = aim = null; wiring = noWiring();
    if (last) commitOp(function (p) { g.got.forEach(function (w) { ET.connect(p, w.a, w.b); }); return { ok: true }; }); // egy lépés, egyben visszavonható
    if (stay && (wiring.src = nextFrom(g.src))) wiring.hold = hold;
    if (last && !wiresOn) { wiresOn = true; LS.set('et.wires', true); }
    // amelyik készülék kapott vezetéket, annak a többi pontja nem kimaradás
    var done = {}, out = []; g.got.forEach(function (w) { done[w.b.dev] = true; });
    g.no.forEach(function (x) { if (!done[x.e.dev]) { done[x.e.dev] = true; out.push(x); } });
    if (last || out.length) toast((last ? g.got.length + ' vezeték bekötve innen: ' + pointName(g.src) + '.' : 'Nem készült kötés.') +
      (out.length ? ' Kimaradt ' + out.length + ': ' + out.slice(0, 2).map(function (x) { return partName(x.e) + ' (' + x.why + ')'; }).join(', ') + (out.length > 2 ? ' és még ' + (out.length - 2) : '') + '.' : ''), out.length ? 7000 : 4000);
    if (at) steady(at, last.b, last.side === 'both' ? null : last.side); else render();
  }
  // Egérrel ugyanez; a tartás nélkül indított húzás a készüléket viszi, mint eddig
  document.addEventListener('pointerdown', function (e) { eatClick = false; if (e.pointerType !== 'mouse') return; dropPull(); if (e.button === 0 && !e.ctrlKey) startPull(e.target, e.clientX, e.clientY, null, e.timeStamp); });
  document.addEventListener('pointermove', function (e) { if (pull && pull.touch === null && e.pointerType === 'mouse') { if (e.buttons & 1) pullMove(e, e); else dropPull(); } });
  var mouseHold = null;
  document.addEventListener('pointerdown', function (e) { var el = e.pointerType === 'mouse' && e.button === 0 && !dlg.open && e.target.closest && e.target.closest('.cab.tap') && e.target.closest(GRABS); mouseHold = el ? grabOf(el, { x0: e.clientX, y0: e.clientY, t0: e.timeStamp }) : null; });
  document.addEventListener('pointerup', function (e) {
    var g = mouseHold; mouseHold = null; if (!g || e.pointerType !== 'mouse' || (pull && pull.on) || e.timeStamp - g.t0 < HOLD_MS || !stayed(g, e.clientX, e.clientY)) return;
    dropPull(); eatClick = true; holdOpen(g);
  });
  document.addEventListener('pointerup', function (e) { if (!pull || pull.touch !== null) return; if (pull.on) { pull.x = e.clientX; pull.y = e.clientY; finishPull(); } else dropPull(); });
  document.addEventListener('pointercancel', function () { if (pull && (pull.on || pull.touch === null)) dropPull(); });
  window.addEventListener('blur', function () { if (stroke) dropAll(); else dropPull(); });
  window.addEventListener('resize', function () { if (pull && pull.on) pull.map = pullMap(); });

  // ---------- Toll ----------
  // A rajzon a toll azonnal fog: a készülék és a sín tartás nélkül húzható, a kijelölt pontról (vagy PULL_MS tartás után más pontról) sorba kötés indul,
  // a rövid koppintás ugyanaz, mint ujjal. A tenyeret és a toll touch eseményeit a js/pen.js kiszűri, ezért minden mozdulat egyszer ér ide.
  // used: a mozdulatból már húzás lett, vagy üres helyről indult; megszakítás után sem lesz belőle másik húzás vagy koppintás
  var cabPen = Pen.use({
    active: function () { return view.name === 'proj' && view.tab === 'szekreny'; },
    owns: function (el) { return !dlg.open && !!el.closest && !!el.closest('#app .cab.tap'); },
    frees: function (el) { return !!wide && wide.el.contains(el); }, // a tollal nyitott szélesség-ablak gombjaira rögtön jöhet az ujj
    holds: function (el) { return el === dlg && dlg.open && isDocked(); }, // nyitott szerkesztő mellett a rajz fölötti érintés az ablaké
    tap: function (n) { release(); dropAll(); tapStep(n === 2); }
  });
  function penTrack(e) {
    var s = stroke; if (pull && pull.on) s.used = true;
    if (pull && pullMove(e, e)) { if (pull.on) s.used = true; return; }
    if (grab && grab.on) { grab.x = e.clientX; grab.y = e.clientY; grab.moved = true; return; }
    if (s.used || Math.max(Math.abs(e.clientX - s.x), Math.abs(e.clientY - s.y)) <= PEN_SLOP) return;
    s.used = true; var el = s.beside ? besideGrab(s.x, s.y) : s.target.closest(GRABS); if (!el) return;
    grab = grabOf(el, { under: s.beside, touch: 'pen', x: s.x, y: s.y }); pickUp(); // ott fogja, ahol a toll leért
    if (grab) { grab.x = e.clientX; grab.y = e.clientY; }
  }
  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'pen') return;
    dropAll(); if (!Pen.owned(cabPen) || e.button !== 0) return;
    stroke = { id: e.pointerId, target: e.target, x: e.clientX, y: e.clientY, t0: e.timeStamp, beside: e.target === dlg }; if (!stroke.beside) startPull(e.target, e.clientX, e.clientY, 'pen', e.timeStamp);
  });
  document.addEventListener('pointermove', function (e) { if (!stroke || e.pointerId !== stroke.id) return; if (Pen.down()) penTrack(e); else dropAll(); });
  document.addEventListener('pointerup', function (e) {
    var s = stroke; if (!s || e.pointerId !== s.id) return;
    penTrack(e); stroke = null;
    if (pull && pull.on) { finishPull(); return; }
    dropPull(); if (grab && grab.on) { finishGrab(); return; }
    release(); press = null; if (s.used) return;
    var ae = document.activeElement; if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) ae.blur(); // mint a kattintásnál: az éppen írt érték elmentődik
    var held = e.timeStamp - s.t0 >= HOLD_MS && (s.beside ? besideGrab(s.x, s.y) : s.target.isConnected && s.target.closest(GRABS)); // egy helyben tartva, mint ujjal
    if (held) { held = grabOf(held, {}); if (s.beside) closeSheet(); holdOpen(held); return; }
    if (s.beside) { besideTap(s.x, s.y); return; }
    cabTap(s.target.isConnected ? s.target : document.elementFromPoint(s.x, s.y) || app, s.x, s.y);
  });
  document.addEventListener('pointercancel', function (e) { if (stroke && e.pointerId === stroke.id) dropAll(); });

  // Húzás egérrel (gépen)
  var dragId = null, dragDx = 0;
  document.addEventListener('dragstart', function (e) {
    if (Pen.owned(cabPen)) { e.preventDefault(); return; }
    if (pull && (pull.on || pullReady(pull, e.timeStamp))) { e.preventDefault(); return; }
    dropPull();
    var d = e.target.closest && e.target.closest(GRABS); if (!d) return;
    dragId = grabOf(d, {}).id; dragDx = e.clientX - d.getBoundingClientRect().left; d.classList.add('dragging');
    try { e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move'; } catch (er) { /* régi böngésző */ }
    setTimeout(function () { if (dragId) document.body.classList.add('grabbing'); }, 0); // a kijelölt készülék gombsora ne takarja az alsó sorokat
  });
  function endDrag() { dragId = null; clearTarget(); document.body.classList.remove('grabbing'); document.querySelectorAll('.dragging').forEach(function (x) { x.classList.remove('dragging'); }); }
  document.addEventListener('dragend', endDrag);
  function dragTarget(e) {
    if (dragId && P && ET.findBusbar(P, dragId)) return e.target.closest && e.target.closest('.cab.tap') ? busbarTarget(dragId, e.clientX, e.clientY, dragDx) : null;
    if (dragId && P && ET.findBar(P, dragId)) return e.target.closest && e.target.closest('.cab.tap') ? barTarget(dragId, e.clientX, e.clientY, dragDx) : null;
    var rail = dragId && P && ET.find(P, dragId) && e.target.closest && e.target.closest('.rail'); return rail ? dropTarget(rail, dragId, e.clientX, e.clientY, dragDx) : null;
  }
  document.addEventListener('dragover', function (e) {
    if (!dragId) return;
    var t = dragTarget(e); if (t) e.preventDefault();
    markTarget(t, dragId);
  });
  document.addEventListener('drop', function (e) {
    var t = dragTarget(e), id = dragId; if (!t) return;
    e.preventDefault(); endDrag(); moveTo(id, t); // az újrarajzolás miatt a dragend elmaradhat
  });

  dlg.addEventListener('click', function (e) { if (e.target === dlg && !dlg.classList.contains('beside')) besideTap(e.clientX, e.clientY); });
  // Koppintás a nyitott szerkesztő melletti rajzra
  function besideTap(x, y) {
    var other = deviceAt(x, y);
    var bb = other && other.closest('.bb');
    if (bb) { if (other.classList.contains('bb-h')) editBusbar(bb.getAttribute('data-busbar')); else { closeSheet(); cabTap(other, x, y); } }
    else if (other && other.getAttribute('data-bar')) editBar(other.getAttribute('data-bar')); else if (other) {
      // a nyitott ablak mellől is köthető: a pontja sávját megnyomva az ablak bezárul, és a pont kijelölődik
      if (bandPoint(other, x, y)) { closeSheet(); cabTap(other, x, y); } else editDevice(other.getAttribute('data-id'));
    } else { closeSheet(); render(); }
  }
  // Az éppen írt mező értéke sem veszhet el, ha az ablak a telefon Vissza gombjával vagy Escape-pel záródik
  function leaveField() { var el = document.activeElement; if (el && dlg.contains(el)) el.blur(); }
  dlg.addEventListener('cancel', function () { if (sheet && HomeUI.owns(sheet)) leaveField(); sheet = null; setTimeout(render, 0); });
  dlg.addEventListener('close', sheetClosed);

  window.addEventListener('hashchange', route);
  window.addEventListener('storage', function (e) { if (e.key === 'et.index') { index = LS.get('et.index', []); if (view.name === 'home') render(); } });

  // Telepíthető, térerő nélkül is működő alkalmazás
  if (!HOST && 'serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* nem kritikus */ }); });
  }

  // reload: a tárolt adat kívülről megváltozott (id: ez a terv; üres: csak a lista és a beállítások). A nyitott tervnél az előzmények törlődnek.
  if (HOST) HOST.ready({
    toast: toast, go: go, esc: esc, render: scheduleRender, close: closeSheet, settings: function () { return settings; },
    openId: function () { return P && view.name !== 'home' ? P.id : null; },
    busy: function () { return pressing || !!sheet || !!typingKey || !!(grab && grab.on) || !!(pull && pull.on) || dlg.open; },
    reload: function (id) {
      settings = readSettings(LS.get('et.settings')); index = LS.get('et.index', []);
      if (id && P && P.id === id && !openProject(id)) { P = null; go('#/'); return; }
      scheduleRender();
    }
  });
  route();
})();
