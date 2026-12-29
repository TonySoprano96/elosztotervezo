/* Elosztószekrény-tervező – a terv adatmodellje, ellenőrzések és anyagjegyzék.
   Nincs benne képernyőkezelés, ezért külön is tesztelhető (lásd tests/). */
(function (root) {
  'use strict';
  var ET = root.ET = root.ET || {};

  var RHO = 0.0225; // réz fajlagos ellenállása üzemi hőmérsékleten (Ω·mm²/m)

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function num(v, d) { var n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : (d === undefined ? 0 : d); }
  function round(v, d) { var m = Math.pow(10, d || 0); return Math.round(v * m) / m; }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  ET.util = { clone: clone, uid: uid, num: num, round: round, today: today };

  // ---- Beállítások összefésülése (új alapértékek a régi mentett beállítások mellé) ----
  ET.mergeSettings = function (saved) {
    var s = clone(ET.DEFAULT_SETTINGS);
    if (!saved) return s;
    ['vat'].forEach(function (k) { if (saved[k] !== undefined) s[k] = saved[k]; });
    ['company', 'rules', 'prices', 'articles'].forEach(function (k) {
      if (saved[k]) for (var kk in saved[k]) s[k][kk] = saved[k][kk];
    });
    delete s.rules.mainAt; // egy ki nem adott változat mezője
    if (saved.rules && saved.rules.maxMcb) s.rules.maxMcb = Object.assign(clone(ET.DEFAULT_SETTINGS.rules.maxMcb), saved.rules.maxMcb);
    if (saved.circuitDefaults) for (var t in saved.circuitDefaults) s.circuitDefaults[t] = Object.assign(s.circuitDefaults[t] || {}, saved.circuitDefaults[t]);
    if (Array.isArray(saved.labor)) s.labor = saved.labor;
    return s;
  };

  // ---- Készülékek ----
  ET.typeOf = function (dev) { return ET.TYPES[dev.type] || ET.TYPES.egyeb; };
  // Alapszélesség modulban, a készülék adatai szerint
  ET.defaultModules = function (dev) { return Math.max(1, Math.ceil(num(ET.typeOf(dev).modules(dev.params || {}), 1))); };
  // dev.width: ettől eltérő, tárolt szélesség. Kézzel állítva megmarad; dev.kept: a korábbi változattal mentett tervből maradt, az alapszélesség
  // változásakor (pl. más pólusszám) megszűnik. Aminek a szélessége a mezői között van (sized), annál nincs dev.width.
  ET.modulesOf = function (dev) { return dev.width || ET.defaultModules(dev); };
  ET.MAX_WIDTH = 24;
  ET.rowUsed = function (row) { return row.reduce(function (s, d) { return s + ET.modulesOf(d); }, 0); };
  ET.isCircuit = function (dev) { return !!ET.typeOf(dev).circuit; };
  // Háromfázisú kör: a védelme mindhárom fázist viszi. A 2P (mint az 1P+N) egyfázisú
  ET.is3P = function (dev) { return (dev.type === 'mcb' && /^[34]P$/.test(dev.params.poles)) || (dev.type === 'kombi' && dev.params.poles === '3P+N'); };

  // Készülékenként megadható, nem kötelező adatok: dev.label (felirat), dev.brand (gyártó), dev.article (típus/cikkszám), dev.note
  var OWN = ['label', 'brand', 'article', 'note'];
  ET.ownData = function (dev) {
    var o = {};
    OWN.forEach(function (k) { o[k] = String(dev[k] === undefined || dev[k] === null ? '' : dev[k]).trim(); });
    return o;
  };
  // A rajzra és a feliratcsíkra kerülő szöveg: a saját felirat, ennek hiányában a kör megnevezése
  ET.labelOf = function (dev) { return ET.ownData(dev).label || (dev.circuit && dev.circuit.name) || ''; };
  ET.makerOf = function (dev) { var o = ET.ownData(dev); return [o.brand, o.article].filter(Boolean).join(' '); };

  ET.applyCircuitDefaults = function (dev, ctype, settings) {
    var d = (settings.circuitDefaults || {})[ctype] || {};
    var c = dev.circuit;
    c.ctype = ctype;
    if (d.cs) c.cs = d.cs;
    if (d.cable) c.cable = d.cable;
    if (d.power !== undefined) c.power = d.power;
    if (d.char) dev.params.char = d.char;
    if (d.In) dev.params.In = d.In;
    if (dev.type === 'kombi' && dev.params.char === 'D') dev.params.char = 'C';
    if (ctype === 'ev' && dev.type === 'kombi') dev.params.rtype = 'B';
    return dev;
  };

  ET.newDevice = function (type, settings, supply) {
    var t = ET.TYPES[type];
    var dev = { id: uid(), type: type, params: Object.assign(clone(t.defaults || {}), t.create) };
    if ((type === 'fokapcsolo' || type === 'fi') && supply === '3F') dev.params.poles = '4P';
    if (type === 'spd' && supply === '3F') dev.params.poles = '3P+N';
    if ((type === 'almero' || type === 'fokapocs') && supply === '3F') dev.params.ph = '3F';
    if (t.circuit) {
      dev.circuit = { name: '', ctype: 'dugalj', phase: 'L1', cable: 'NYM-J', cs: 2.5, length: 0, power: 0, rcd: 'auto', ev6: false };
      ET.applyCircuitDefaults(dev, 'dugalj', settings);
    }
    return dev;
  };

  function withIds(rows) {
    return rows.map(function (row) {
      return row.map(function (d) { var x = clone(d); x.id = uid(); x.params = x.params || {};
        var t = ET.TYPES[x.type]; if (t && t.defaults) for (var k in t.defaults) if (x.params[k] === undefined) x.params[k] = t.defaults[k];
        return x; });
    });
  }

  // ---- Hely a sorban ----
  // dev.pos: a készülék első modulhelye a sorban, 0-tól. A sorok tömbje mindig hely szerint rendezett. Ahol nincs pos (régi terv),
  // a készülék közvetlenül az előző mögött van. Ha a sor készülékei összesen elférnek, nincs köztük átfedés, és egyik sem nyúlik túl
  // a soron; a túltöltött sor hézag nélküli, balról kezdve.
  function isOver(p, row) { return ET.rowUsed(row) > p.cabinet.modules; }

  // A készülékek tényleges helye: átfedésnél a jobb oldali kerül arrébb, a sor végén túlnyúlónál annyival balra, amennyi kell
  function arrange(row, M, pack) {
    var over = ET.rowUsed(row) > M, end = 0, pos = row.map(function (d) {
      var at = pack || over || !(d.pos >= 0) || d.pos % 1 ? end : Math.max(+d.pos, end);
      end = at + ET.modulesOf(d); return at;
    });
    for (var i = row.length - 1, limit = M; !over && i >= 0; i--) { pos[i] = Math.min(pos[i], limit - ET.modulesOf(row[i])); limit = pos[i]; }
    return pos;
  }
  ET.places = function (p, r) { return arrange(p.rows[r] || [], p.cabinet.modules); };

  // A sor kirajzolásához: { dev, m: szélesség, col: oszlop 0-tól, line: vonal }; túltöltött sorban ami nem fér ki, új vonalba kerül
  ET.rowLayout = function (p, r) {
    var row = p.rows[r] || [], M = p.cabinet.modules, pos = ET.places(p, r), over = isOver(p, row), col = 0, line = 0;
    return row.map(function (d, i) {
      var m = Math.min(ET.modulesOf(d), M), at = pos[i];
      if (over) { if (col && col + m > M) { col = 0; line++; } at = col; col += m; }
      return { dev: d, m: m, col: at, line: line };
    });
  };

  // Minden olyan változtatás ezen megy át, amely a készülékek helyét, szélességét vagy a sor hosszát érinti: utána a helyek újra
  // rendben vannak. A megszűnt túltöltésű sor balra tömörödik. Eredmény: azok a sorok, amelyek most teltek túl.
  // Ha villás sín is van a tervben, a hely a kötést is megváltoztathatja: a betápok ilyenkor a vezetékekből és a sínekből újraszámolódnak.
  ET.reflow = function (p, change) {
    if (!(p.bars || []).length || inWireOp) return settle(p, change);
    var res; wireOp(p, function () { res = settle(p, change); });
    return res;
  };
  function settle(p, change) {
    var before = p.rows.map(function (row) { return isOver(p, row); });
    function store(pack) { p.rows.forEach(function (row, r) { arrange(row, p.cabinet.modules, pack && pack[r]).forEach(function (x, i) { row[i].pos = x; }); }); }
    store(); change(); store(before);
    return p.rows.map(function (row, r) { return r; }).filter(function (r) { return isOver(p, p.rows[r]) && !before[r]; });
  }

  // Hová kerülne egy m széles készülék a sor k. készüléke elé, a want helyhez a legközelebb? A lehető legkevesebb készüléket mozdítja el.
  // places: a sor többi készülékének helye; csak akkor hívható, ha összesen elférnek. Eredmény: { pos, places: a többiek új helye, moved: hány mozdult }
  function squeeze(row, places, k, m, want, M) {
    var w = row.map(ET.modulesOf), sum = function (a) { return a.reduce(function (s, x) { return s + x; }, 0); }, best = null;
    for (var q = sum(w.slice(0, k)); q <= M - m - sum(w.slice(k)); q++) {
      var at = places.slice(), i, edge = q;
      for (i = k - 1; i >= 0; i--) { at[i] = Math.min(at[i], edge - w[i]); edge = at[i]; }
      for (i = k, edge = q + m; i < w.length; i++) { at[i] = Math.max(at[i], edge); edge = at[i] + w[i]; }
      var moved = at.filter(function (x, j) { return x !== places[j]; }).length, far = Math.abs(q - want);
      if (!best || moved < best.moved || (moved === best.moved && far < best.far)) best = { pos: q, places: at, moved: moved, far: far };
    }
    return best;
  }

  // Beillesztés a sor k. készüléke elé; csak ET.reflow-n belül hívható
  function insert(p, r, k, dev, want) {
    var row = p.rows[r] = p.rows[r] || [], m = ET.modulesOf(dev), M = p.cabinet.modules;
    if (ET.rowUsed(row) + m <= M) {
      var s = squeeze(row, arrange(row, M), k, m, want, M);
      row.forEach(function (d, i) { d.pos = s.places[i]; }); dev.pos = s.pos;
    }
    row.splice(k, 0, dev);
  }

  // Az első hely a sorban, ahol m modul egybefüggően szabad: { k, pos } vagy null
  function firstGap(p, r, m) {
    var row = p.rows[r] || [], pos = ET.places(p, r), end = 0;
    for (var i = 0; i <= row.length; i++) {
      if ((i < row.length ? pos[i] : p.cabinet.modules) - end >= m) return { k: i, pos: end };
      if (i < row.length) end = pos[i] + ET.modulesOf(row[i]);
    }
    return null;
  }

  // ---- Főelosztó kapcsok ----
  // Ide érkezik a betáp, és innen mennek a vezetékek az FI-relékhez. Egy kapocs egy vezetőt visz (params.pole).
  // A feed a fázis útja, ezért a nulla és a PE kapocsnak nincs betápja, és nem is lehet forrás.
  // Az összetartozó fázisok kapcsai (egy készlet, ET.phaseSet) együtt számítanak egy forrásnak, és együtt kapnak betápot;
  // a készletet az első kapcsa képviseli (ET.sourceId).
  function isPhase(d) { return d.type === 'fokapocs' && /^L[123]$/.test(d.params.pole); }
  function npeOnly(d) { return isBusbar(d) || d.type === 'npeblokk' || (d.type === 'fokapocs' && !isPhase(d)); }
  // Kell-e betápot megadni a készüléknek, és lehet-e forrás?
  ET.takesFeed = function (d) { return d.type !== 'vakfedel' && !npeOnly(d); };
  ET.terminalBlocks = function (p) { return ET.allDevices(p).filter(function (d) { return d.type === 'fokapocs'; }); };
  function syncTerminals(p) { ET.terminalBlocks(p).forEach(function (d) { d.params.ph = p.meta.supply === '3F' ? '3F' : '1F'; }); }

  // A fázis kapcsai készletenként: ugyanonnan kapnak betápot, és egy készletben minden fázisból legfeljebb egy van.
  // A készleten belül L1, L2, L3 sorrendben, a készletek a szekrénybeli helyük szerint. except: ezt a kapcsot kihagyja
  ET.phaseSets = function (p, except) {
    var sets = [], seen = {};
    ET.allDevices(p).forEach(function (d) {
      if (!isPhase(d) || d === except) return;
      var from = d.feed === undefined ? 'main' : ET.feedOf(p, d), k = from + '|' + d.params.pole, n = seen[k] = (seen[k] || 0) + 1;
      var s = sets.filter(function (x) { return x.from === from && x.n === n; })[0];
      if (!s) sets.push(s = { from: from, n: n, devs: [] });
      s.devs.push(d);
    });
    return sets.map(function (s) { return s.devs.sort(function (a, b) { return a.params.pole < b.params.pole ? -1 : 1; }); });
  };
  // A készülékkel egy forrásnak számító készülékek; a fázis kapcsán kívül mindig csak önmaga
  ET.phaseSet = function (p, dev) { return isPhase(dev) && ET.phaseSets(p).filter(function (s) { return s.indexOf(dev) >= 0; })[0] || [dev]; };
  // A forrást képviselő készülék azonosítója; 'main' és null változatlan
  ET.sourceId = function (p, id) { var f = id && id !== 'main' && ET.find(p, id); return f ? ET.phaseSet(p, f.dev)[0].id : id; };

  // Az új kapocs vezetője: az első, amelyik még nincs a tervben
  ET.nextPole = function (p) {
    var has = ET.terminalBlocks(p).map(function (d) { return d.params.pole; });
    return ET.poles(p.meta.supply).filter(function (x) { return has.indexOf(x) < 0; })[0] || 'L1';
  };

  // A kapocs vezetőjének átállítása. A régi pontja megszűnik, ezért a rá kötött vezetékek is (cut: hány darab); ami emiatt nem kap
  // betápot, az „nincs bekötve” lesz (unwired). Új vezeték nem készül.
  ET.setPole = function (p, id, pole) {
    var f = ET.find(p, id), fed;
    if (!f || f.dev.type !== 'fokapocs') return FAIL;
    fed = fedDirectly(p, f.dev);
    var cut = wireOp(p, function () { f.dev.params.pole = pole; });
    if (!isPhase(f.dev)) f.dev.feed = null;
    return { ok: true, dev: f.dev, unwired: nowOpen(p, fed), cut: cut };
  };

  // Új azonosító a megadottból; ugyanabból a tervből mindig ugyanaz
  function freeId(p, base) { var id = base, n = 0; while (ET.find(p, id)) id = base + '-' + (++n); return id; }

  // A kapcsok a betáphoz igazítva, betápváltáskor; csak ET.reflow-n belül hívható.
  // 3F: minden L kapocs mellé L2 és L3 kerül. 1F: az L2 és az L3 megszűnik, kivéve ha olyan saját adata van, ami az elsőnek nincs meg.
  function matchTerminals(p) {
    // félkész bekötésnél az összetartozó kapcsok betápja még eltérhet: az egymást kiegészítő készletek itt egynek számítanak
    var sets = [];
    ET.phaseSets(p).forEach(function (set) {
      var pair = sets.filter(function (s) { return !s.some(function (a) { return set.some(function (b) { return a.params.pole === b.params.pole; }); }); })[0];
      if (pair) { set.forEach(function (d) { pair.push(d); }); pair.sort(function (a, b) { return a.params.pole < b.params.pole ? -1 : 1; }); } else sets.push(set.slice());
    });
    sets.forEach(function (set) {
      var first = set[0], prev = first, own = ET.ownData(first);
      if (p.meta.supply === '3F') {
        ['L1', 'L2', 'L3'].forEach(function (pole) {
          var d = set.filter(function (x) { return x.params.pole === pole; })[0], f = ET.find(p, prev.id);
          if (!d) {
            d = { id: freeId(p, first.id + '-' + pole), type: 'fokapocs', params: Object.assign(clone(first.params), { pole: pole }), feed: null };
            ['brand', 'article'].forEach(function (k) { if (own[k]) d[k] = own[k]; }); // ugyanaz a gyártmány
            insert(p, f.r, f.i + 1, d, f.dev.pos + ET.modulesOf(f.dev));
          }
          prev = d;
        });
        return;
      }
      first.params.pole = 'L1';
      set.slice(1).forEach(function (d) {
        var o = ET.ownData(d); if (OWN.some(function (k) { return o[k] && o[k] !== own[k]; })) return;
        var f = ET.find(p, d.id), row = p.rows[f.r], m = ET.modulesOf(d), end = d.pos + m;
        row.splice(f.i, 1);
        // a közvetlenül mögötte álló kapcsok és a levezető visszazárnak, a többi készülék a helyén marad
        for (var j = f.i; row[j] && (row[j].type === 'fokapocs' || row[j].type === 'spd') && row[j].pos === end; j++) { end += ET.modulesOf(row[j]); row[j].pos -= m; }
      });
    });
  }

  // A készülékek kivitele egy- és háromfázisú betápnál: { adat: [1F, 3F] }
  var BY_SUPPLY = { spd: { poles: ['1P+N', '3P+N'] }, fokapcsolo: { poles: ['2P', '4P'] }, fi: { poles: ['2P', '4P'] }, almero: { ph: ['1F', '3F'] } };
  function touched(p, d) { return (p.wires || []).some(function (w) { return w.a.dev === d.id || w.b.dev === d.id; }); }
  // A készülékek a betáphoz igazítva, betápváltáskor; csak ET.reflow-n belül hívható (Szilveszter, 2026-12-28: 3 fázisnál az elosztó készülékei is 3 fázisúak legyenek).
  // A cikkszámmal megadott és a már bekötött készülék marad, hogy vezeték ne vesszen el (ET.unmatched).
  function matchDevices(p) {
    var on = p.meta.supply === '3F' ? 1 : 0;
    ET.allDevices(p).forEach(function (d) {
      var by = BY_SUPPLY[d.type]; if (!by || d.article || touched(p, d)) return;
      for (var k in by) if (d.params[k] === by[k][1 - on]) { d.params[k] = by[k][on]; if (d.kept) { delete d.width; delete d.kept; } }
    });
  }
  // Ami betápváltás után is a másik betáphoz való kivitelben maradt
  ET.unmatched = function (p) {
    var on = p.meta.supply === '3F' ? 1 : 0;
    return ET.allDevices(p).filter(function (d) { var by = BY_SUPPLY[d.type]; return by && Object.keys(by).some(function (k) { return d.params[k] === by[k][1 - on]; }); });
  };
  function free(p) { return !(p.wires || []).length && !(p.bars || []).length && !(p.busbars || []).length; }
  ET.pushDown = function (p) { if (free(p)) ET.reflow(p, function () { pushDown(p); }); };
  // Ha egy sor túltelt, a vége a következő sor elejére kerül, a sorrend marad; csak ET.reflow-n belül, vezeték nélküli szekrényben
  function pushDown(p) {
    for (var r = 0; r < p.cabinet.rows - 1; r++) {
      var next = p.rows[r + 1] = p.rows[r + 1] || [], moved = false;
      while (p.rows[r].length > 1 && isOver(p, p.rows[r])) { next.unshift(p.rows[r].pop()); moved = true; }
      if (moved) { var at = 0; next.forEach(function (d) { d.pos = at; at += ET.modulesOf(d); }); }
    }
  }

  // Betáp váltása 1F és 3F között. over: azok a sorok, amelyek az új kapcsok miatt teltek túl (készülék nem vész el);
  // cut: hány vezeték szűnt meg a megszűnő fázisokkal. Ami megmaradt ponton van, az marad; új vezeték nem készül.
  ET.setSupply = function (p, supply) {
    var over, cut = wireOp(p, function () {
      over = ET.reflow(p, function () {
        var change = p.meta.supply !== supply;
        p.meta.supply = supply;
        if (change) { matchTerminals(p); matchDevices(p); if (free(p)) pushDown(p); }
        syncTerminals(p);
        if (supply === '1F') ET.allDevices(p).forEach(function (d) { if (d.circuit) { d.circuit.phase = 'L1'; delete d.circuit.phaseOwn; delete d.circuit.phaseBy; } });
        else if (change) ET.spreadPhases(p);
      });
    });
    return { ok: true, over: over, cut: cut };
  };

  // A betáp módjának váltása: a megszűnő betáppontok és a PEN szétválasztásának vezetékei eltűnnek (cut: hány darab)
  ET.setEarthing = function (p, mode) {
    return { ok: true, cut: wireOp(p, function () { p.meta.earthing = mode === 'PEN' ? 'PEN' : 'N+PE'; }) };
  };

  // meta.earthing: hogyan érkezik a betáp: 'PEN' = közös vezetőn, 'N+PE' = már szétválasztva. Ettől függnek a betáp pontjai, ellenőrzés nem épül rá.
  // v: 2 = a szélességek a felhasználó táblázata szerint; v: 3 = vezetékek pontról pontra (p.wires). A korábbi tervet az ET.normalize alakítja át.
  // meta.noSpd: true = a felhasználó kitörölte a túlfeszültség-levezetőt, ezért a program magától nem teszi vissza (ET.needsSpd).
  ET.newProject = function (settings, tpl) {
    var p = {
      v: 3, id: uid(), created: Date.now(), updated: Date.now(),
      meta: { customer: '', address: '', date: today(), supply: '1F', earthing: 'N+PE', mainFuse: 32, simultaneity: 0.7, note: '' },
      cabinet: { rows: 2, modules: 12, mount: 'Falon kívüli', ip: 'IP40' },
      rows: [[], []],
      labor: (settings.labor || []).map(function (l) { return { id: uid(), name: l.name, unit: l.unit, price: l.price, qty: 1, auto: l.auto || null }; }),
      wires: []
    };
    if (tpl) {
      Object.assign(p.meta, clone(tpl.meta));
      p.cabinet = clone(tpl.cabinet);
      p.rows = withIds(tpl.rows);
      while (p.rows.length < p.cabinet.rows) p.rows.push([]);
      syncTerminals(p);
      ET.reflow(p, function () {});
      ET.allDevices(p).forEach(function (d) { d.feed = null; }); // a sablon is vezeték nélkül indul, a felhasználó köti be
    }
    return p;
  };

  // A korábbi, egybefüggő főelosztó kapocs (nincs params.pole) külön kapcsokra bontása, ugyanott, ugyanakkora összes szélességgel.
  // Az első fázis kapcsa kapja az eredeti azonosítót, így ami innen kapott betápot, annak a kötése nem változik.
  function splitBlocks(p) {
    p.rows = p.rows.map(function (row) {
      return (row || []).reduce(function (list, d) {
        if (!d || d.type !== 'fokapocs' || (d.params && d.params.pole)) return list.concat(d);
        var poles = ET.poles(p.meta.supply), n = poles.length, w = num((d.params || {}).w, 2), total = Math.ceil(n * (w > 0 ? w : 2)), pos = d.pos;
        if (!d.id) d.id = uid();
        return list.concat(poles.map(function (pole, i) {
          // ami nem osztható el egyformán (a régi 1,3 modulos beállítás), az elsőkhöz kerül
          var x = Object.assign({}, d, { params: { pole: pole, w: Math.max(1, Math.floor(total / n) + (i < total % n ? 1 : 0)) } });
          if (i) { x.id = freeId(p, d.id + '-' + pole); delete x.note; } // a megjegyzés egyszer szerepel, az elsőnél
          if (typeof pos === 'number') { x.pos = pos; pos += x.params.w; }
          if (!isPhase(x)) x.feed = null;
          return x;
        }));
      }, []);
    });
  }

  // A tárolt szélesség rendbetétele megnyitáskor. old: a táblázat előtti terv, a készülékei a mostani szélességüket tartják meg
  function fixWidth(d, old) {
    var t = ET.typeOf(d), w = num(d.width), before = old && t.oldModules ? t.oldModules(d.params) : 0;
    if (t.sized || w % 1 || w < 1 || w > ET.MAX_WIDTH) { delete d.width; delete d.kept; } else d.width = w;
    if (before && !d.width && before !== ET.defaultModules(d)) { d.width = before; d.kept = true; }
  }

  // Régebbi vagy kézzel szerkesztett fájl betöltésekor hiányzó részek pótlása
  /* A terv két része lezárva: p.done = { lakas: időpont | null, szekreny: időpont | null }; nem kötelező, a régi tervekben nincs. */
  ET.partDone = function (p, part) { return !!(p.done && p.done[part]); };
  ET.setDone = function (p, part, on) { p.done = Object.assign({ lakas: null, szekreny: null }, p.done); p.done[part] = on ? Date.now() : null; };
  // Módosítás után a lezárt rész újra nyitott → a megnyitott részek. work: melyik részben dolgozik; a szekrényben tett módosítás a lakás adataiba is ír (kör színe), attól az alaprajz lezárva marad
  ET.reopenChanged = function (p, was, work) {
    var part = { lakas: function (x) { return JSON.stringify(x.home || null); }, szekreny: function (x) { return JSON.stringify([x.cabinet, x.rows, x.bars, x.busbars, x.wires]); } };
    return ['lakas', 'szekreny'].filter(function (k) {
      if (!ET.partDone(p, k) || !ET.partDone(was, k) || k === 'lakas' && work !== 'lakas' || part[k](p) === part[k](was)) return false;
      ET.setDone(p, k, false); return true;
    });
  };
  ET.normalize = function (p, settings) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.rows)) throw new Error('Ez nem elosztószekrény-terv fájl.');
    var base = ET.newProject(settings), old = !(p.v >= 2);
    p.meta = Object.assign(base.meta, p.meta || {});
    p.cabinet = Object.assign(base.cabinet, p.cabinet || {});
    if (!Array.isArray(p.labor)) p.labor = base.labor;
    p.id = p.id || uid();
    if (p.meta.earthing !== 'PEN') p.meta.earthing = 'N+PE';
    p.rows = p.rows.map(function (row) { return (row || []).filter(Boolean); });
    splitBlocks(p);
    p.rows = p.rows.map(function (row) {
      return row.filter(function (d) { return ET.TYPES[d.type]; }).map(function (d) {
        d.id = d.id || uid(); d.params = Object.assign(clone(ET.TYPES[d.type].defaults || {}), d.params || {});
        if (d.type === 'fokapocs' && ET.poles('3F').indexOf(d.params.pole) < 0) d.params.pole = 'L1';
        fixWidth(d, old);
        OWN.forEach(function (k) { if (d[k] === null || typeof d[k] === 'object') delete d[k]; else if (d[k] !== undefined) d[k] = String(d[k]); });
        if (ET.TYPES[d.type].circuit) d.circuit = Object.assign({ name: '', ctype: 'egyeb', phase: 'L1', cable: 'NYM-J', cs: 2.5, length: 0, power: 0, rcd: 'auto', ev6: false }, d.circuit || {});
        return d;
      });
    });
    if (!(p.v >= base.v)) p.v = base.v;
    if (p.done !== undefined) { var fin = p.done; delete p.done; if (fin && typeof fin === 'object') ['lakas', 'szekreny'].forEach(function (k) { if (fin[k] > 0) { ET.setDone(p, k, true); p.done[k] = Number(fin[k]); } }); }
    while (p.rows.length < p.cabinet.rows) p.rows.push([]);
    syncTerminals(p); // előbb a szélesség, utána a helyek
    settle(p, function () {});
    fixBars(p); fixBusbars(p);
    if (ET.fixHome) ET.fixHome(p); // js/home.js
    if (ET.fixBoard) ET.fixBoard(p); // js/board-wire.js
    if (ET.fixBoardFrom) ET.fixBoardFrom(p); // js/board-diff.js
    // Vezetékes tervnél a vezetékek döntenek, új nem készül. A vezetékek előtti terv „honnan kap betápot” adatából itt, egyszer lesznek vezetékek.
    if (Array.isArray(p.wires)) { var t = ET.trace(p); ET.allDevices(p).forEach(function (d) { if (d.feed === undefined) d.feed = t.feed[d.id] || null; }); storeFeeds(p); wireOp(p, function () {}); }
    else { p.wires = []; storeFeeds(p); wireFeeds(p, true); }
    return p;
  };

  ET.find = function (p, id) {
    for (var r = 0; r < p.rows.length; r++) for (var i = 0; i < p.rows[r].length; i++) if (p.rows[r][i].id === id) return { r: r, i: i, dev: p.rows[r][i] };
    return null;
  };

  ET.allDevices = function (p) { var a = []; p.rows.forEach(function (row) { a = a.concat(row); }); return a; };

  // ---- Készülék adatainak átírása ----
  // Mindkettő { ok, dev } eredményt ad; a sor közben túltelhet, készülék nem vész el.
  // Szélesség kézzel, modulban; 0: vissza az alapszélességre, onnantól az adatait követi
  ET.setWidth = function (p, id, w) {
    var f = ET.find(p, id); if (!f || ET.typeOf(f.dev).sized) return FAIL;
    ET.reflow(p, function () { delete f.dev.kept; if (w >= 1) f.dev.width = Math.min(ET.MAX_WIDTH, Math.round(w)); else delete f.dev.width; });
    return { ok: true, dev: f.dev };
  };
  // Lépés a következő szélességre (dir: 1 vagy -1): { path, v } a készülék átírandó adata, vagy { why }: miért nem lehet. Aminek a szélessége
  // a mezői között van (sized), az a mező választékán lép; a többi modulonként, az alapszélességen a kézi érték megszűnik.
  ET.widthStep = function (p, id, dir) {
    var f = ET.find(p, id); if (!f) return { why: '' };
    var d = f.dev, t = ET.typeOf(d), now = ET.modulesOf(d), fd = t.sized && t.fields.filter(function (x) { return x.label === 'Szélesség (modul)'; })[0], all = fd ? fd.options.slice() : [], to;
    if (!fd) for (var w = 1; w <= ET.MAX_WIDTH; w++) all.push(w);
    to = all.filter(function (x) { return dir > 0 ? x > now : x < now; }).sort(function (a, b) { return dir > 0 ? a - b : b - a; })[0];
    if (!to) return { why: dir > 0 ? 'Ennél szélesebb nem lehet.' : 'Ennél keskenyebb nem lehet.' };
    if (dir > 0 && ET.rowUsed(p.rows[f.r]) - now + to > p.cabinet.modules) return { why: 'Ebben a sorban nincs hely szélesebbnek.' };
    return fd ? { path: 'params.' + fd.key, v: to } : { path: 'width', v: to === ET.defaultModules(d) ? 0 : to };
  };
  // Egy adat (params) átírása: a szélesség követi, ha nincs kézzel átállítva; a kör fázisa a pólusszámot követi.
  // Ha a készülék pontjai is változnak, a megszűnő pontok vezetékei eltűnnek (cut: hány darab), a többi marad.
  ET.setParam = function (p, id, key, v) {
    var f = ET.find(p, id), d = f && f.dev, cut; if (!d) return FAIL;
    cut = wireOp(p, function () {
      ET.reflow(p, function () {
        var m = ET.defaultModules(d);
        d.params[key] = v;
        if (d.kept && ET.defaultModules(d) !== m) { delete d.width; delete d.kept; }
      });
    });
    if (key === 'poles' && d.circuit) d.circuit.phase = ET.is3P(d) ? '3F' : d.circuit.phase === '3F' ? 'L1' : d.circuit.phase;
    return { ok: true, dev: d, cut: cut };
  };
  // Az 1P kör fázisának átállítása, amíg nincs fázisra kötve; utána a vezetéke adja meg a fázisát (ET.wiredPhase)
  ET.setPhase = function (p, id, phase) {
    var f = ET.find(p, id), ph = f && f.dev.circuit && ET.wiredPhase(p, f.dev); if (!f || !f.dev.circuit) return FAIL;
    if (ph && ph !== phase) return { ok: false, error: 'A kör a vezetéke szerint az ' + ph + ' fázison van. Másik fázishoz a Szekrény fülön kösd át.' };
    f.dev.circuit.phase = phase; f.dev.circuit.phaseOwn = true; delete f.dev.circuit.phaseBy;
    return { ok: true, dev: f.dev };
  };
  /* Az egyfázisú körök szétosztása L1, L2, L3 között, a becsült áramuk szerint (Szilveszter, 2026-12-28). ids: csak ezek, a többi a helyén számít; hiányzik: mind.
     Előbb a nagy fogyasztók, lehetőleg mind más fázisra, utána a többi, csökkenő áram szerint, mindig a legkevésbé terhelt fázisra.
     Nem nyúl a kézzel beállított (circuit.phaseOwn) és a már bekötött körhöz. Az egy kétpólusú FI alá tervezett körök együtt maradnak, mert azon csak egy fázis megy át.
     Amelyik kör fázisát a program adta, azon circuit.phaseBy: 'terv' van; a bekötés csak ezt igazíthatja a villás sínhez (js/board-wire.js).
     { n: hány kör fázisa változott, kept: hány maradt a kézi beállítása vagy a kötése miatt } */
  var BIG = ['tuzhely', 'bojler', 'klima', 'ev', 'motor'];
  ET.isBig = function (dev) { return BIG.indexOf(dev.circuit.ctype) >= 0; };
  ET.spreadPhases = function (p, ids) {
    var out = { n: 0, kept: 0 }, load = { L1: 0, L2: 0, L3: 0 }, bigs = { L1: 0, L2: 0, L3: 0 }, count = { L1: 0, L2: 0, L3: 0 }, by = {}, units = []; if (p.meta.supply !== '3F') return out;
    function put(u, ph) { load[ph] += u.I; bigs[ph] += u.big; count[ph] += u.list.length; }
    ET.circuits(p).forEach(function (c) {
      var d = c.dev, x = d.circuit, I = ET.currentOf(d), big = BIG.indexOf(x.ctype) >= 0 ? 1 : 0, f, key, u; if (ET.is3P(d)) { load.L1 += I; load.L2 += I; load.L3 += I; return; }
      f = x.rcd && x.rcd !== 'auto' && x.rcd !== 'none' && ET.find(p, x.rcd); key = f && f.dev.type === 'fi' && f.dev.params.poles === '2P' ? f.dev.id : d.id;
      u = by[key]; if (!u) units.push(u = by[key] = { I: 0, big: 0, list: [], fix: null }); u.I += I; u.big += big; u.list.push(d);
      if (x.phaseOwn || d.feed || touched(p, d)) { u.fix = u.fix || x.phase; if (!ids) out.kept++; } else if (ids && ids.indexOf(d.id) < 0) u.fix = u.fix || x.phase;
    });
    units = units.filter(function (u) { if (!u.fix) return true; put(u, u.fix in load ? u.fix : 'L1'); return false; });
    units.map(function (u, i) { return { u: u, i: i }; }).sort(function (a, b) { return (b.u.big ? 1 : 0) - (a.u.big ? 1 : 0) || b.u.I - a.u.I || a.i - b.i; }).forEach(function (o) {
      var u = o.u, best = ['L1', 'L2', 'L3'].sort(function (a, b) { return (u.big ? bigs[a] - bigs[b] : 0) || (Math.abs(load[a] - load[b]) > 1e-6 ? load[a] - load[b] : 0) || count[a] - count[b] || (a < b ? -1 : 1); })[0];
      put(u, best); u.list.forEach(function (d) { d.circuit.phaseBy = 'terv'; if (d.circuit.phase !== best) { d.circuit.phase = best; out.n++; } });
    });
    return out;
  };
  // Melyik fázisra van kötve a kör a vezetékek szerint; null: nincs, vagy még nem tudni
  ET.wiredPhase = function (p, dev) { return ET.trace(p).phase[dev.id] || null; };

  // ---- Készülékek mozgatása, másolása, törlése ----
  // Mindegyik { ok: true, dev, cut } vagy { ok: false } eredményt ad; cut: hány vezeték szűnt meg, ami mozgatáskor és másoláskor
  // mindig 0. Ha nem sikerül, a terv változatlan marad.
  var FAIL = { ok: false };

  // Elfér-e még a készülék a sorban? A szekrényen kívüli sorba semmi nem fér.
  ET.fits = function (p, r, dev) {
    return r >= 0 && r < p.cabinet.rows && ET.rowUsed(p.rows[r] || []) + ET.modulesOf(dev) <= p.cabinet.modules;
  };

  // Miért nem fér be a készülék? null, ha van neki hely valamelyik sorban
  ET.roomProblem = function (p, dev) {
    var m = ET.modulesOf(dev), M = p.cabinet.modules;
    for (var r = 0; r < p.cabinet.rows; r++) if (ET.fits(p, r, dev)) return null;
    return m > M ? ET.typeOf(dev).name + ': ' + m + ' modul széles, de ebben a szekrényben egy sorba csak ' + M + ' modul fér. Az Adatok fülön válassz legalább ' + m + ' modulos sort.'
      : 'Nincs elég hely. Növeld a sorok vagy modulok számát az Adatok fülön.';
  };

  // Új készülék az afterId készülék mögé, vagy ha abban a sorban nem fér el (vagy nincs ilyen): az első helyre, ahol egybefüggően elfér.
  // packed: annak a sornak a száma, amelyikben csak szétszórva volt elég hely, ezért össze kellett tolni; különben null.
  // Bekötetlenül kerül be: vezeték csak a felhasználó kötéséből lesz (ET.connect).
  ET.addDevice = function (p, dev, afterId) {
    var f = afterId ? ET.find(p, afterId) : null, m = ET.modulesOf(dev), r = 0, gap = null, packed = null;
    dev.feed = null;
    if (f && ET.fits(p, f.r, dev)) {
      packed = insertAfter(p, f, dev);
      return { ok: true, dev: dev, packed: packed };
    }
    while (r < p.cabinet.rows && !(ET.fits(p, r, dev) && (gap = firstGap(p, r, m)))) r++;
    if (!gap) {
      for (r = 0; r < p.cabinet.rows && !ET.fits(p, r, dev);) r++;
      if (r >= p.cabinet.rows) return FAIL;
      packed = r;
    }
    ET.reflow(p, function () {
      var row = p.rows[r] = p.rows[r] || [];
      if (!gap) { arrange(row, p.cabinet.modules, true).forEach(function (x, i) { row[i].pos = x; }); gap = { k: row.length, pos: ET.rowUsed(row) }; }
      insert(p, r, gap.k, dev, gap.pos);
    });
    return { ok: true, dev: dev, packed: packed };
  };
  // Közvetlenül a megtalált (f) készülék mögé; a szomszédok csak annyira mozdulnak, amennyire kell. A sorban legyen elég hely.
  function insertAfter(p, f, dev) {
    var packed = firstGap(p, f.r, ET.modulesOf(dev)) ? null : f.r;
    ET.reflow(p, function () { insert(p, f.r, f.i + 1, dev, f.dev.pos + ET.modulesOf(f.dev)); });
    return packed;
  }

  // A megtalált (f) készülék áthelyezése az r. sorba; where(sor a készülék nélkül) → { k: hányadik elé, want: melyik helyre }
  function relocate(p, f, r, where) {
    ET.reflow(p, function () {
      p.rows[f.r].splice(f.i, 1);
      var w = where(p.rows[r] = p.rows[r] || []);
      insert(p, r, w.k, f.dev, w.want);
    });
    return { ok: true, dev: f.dev, cut: 0 };
  }

  // Áthelyezés az r. sorba, a beforeId készülék elé (ha nincs ilyen a sorban: az utolsó készülék mögé)
  ET.moveDevice = function (p, id, r, beforeId) {
    var f = ET.find(p, id);
    if (!f || (r !== f.r && !ET.fits(p, r, f.dev))) return FAIL;
    if (beforeId === id) beforeId = (p.rows[f.r][f.i + 1] || {}).id;
    return relocate(p, f, r, function (row) {
      var k = row.findIndex(function (d) { return d.id === beforeId; }), last = row[row.length - 1];
      if (k < 0) k = row.length;
      return { k: k, want: r === f.r && k === f.i ? f.dev.pos : row[k] ? row[k].pos : last ? last.pos + ET.modulesOf(last) : 0 };
    });
  };

  // Hová kerülne a készülék az r. sorban, ha a bal széle a want modulhelyre esne (törtszám is lehet)? at: ez a pont dönti el, hogy a többi
  // készülék közül melyik marad balra (alapból a készülék közepe). Szabad helyen pontosan oda; különben a legközelebbi olyan helyre,
  // ahol a legkevesebb szomszédot kell arrébb tolni. Eredmény: { ok, k, pos, stay: a helyén marad }; túltöltött sorra nem használható.
  ET.spotFor = function (p, id, r, want, at) {
    var f = ET.find(p, id), row = p.rows[r] || [], places = ET.places(p, r), m, k = 0;
    if (!f || !isFinite(want) || (r !== f.r ? !ET.fits(p, r, f.dev) : isOver(p, row))) return FAIL;
    m = ET.modulesOf(f.dev); if (at === undefined) at = want + m / 2;
    var cur = places[f.i];
    if (r === f.r) { row = row.filter(function (d) { return d !== f.dev; }); places.splice(f.i, 1); }
    while (k < row.length && places[k] + ET.modulesOf(row[k]) / 2 <= at) k++;
    var s = squeeze(row, places, k, m, want, p.cabinet.modules);
    return { ok: true, k: k, pos: s.pos, stay: r === f.r && k === f.i && s.pos === cur };
  };
  ET.placeDevice = function (p, id, r, want, at) {
    var s = ET.spotFor(p, id, r, want, at);
    return s.ok ? relocate(p, ET.find(p, id), r, function () { return { k: s.k, want: s.pos }; }) : FAIL;
  };

  // Egy lépés balra (-1) vagy jobbra (1): szabad helyen egy modullal, foglalt szomszédnál helyet cserélve;
  // a sor szélén átlép a szomszédos sor hozzá közelebbi végére
  ET.moveStep = function (p, id, dir) {
    var f = ET.find(p, id); if (!f) return FAIL;
    var row = p.rows[f.r], pos = ET.places(p, f.r), m = ET.modulesOf(f.dev), M = p.cabinet.modules, right = dir > 0, j = f.i + dir, n = row[j];
    var room = right ? (n ? pos[j] : M) - pos[f.i] - m : pos[f.i] - (n ? pos[j] + ET.modulesOf(n) : 0);
    if (room <= 0 && !n) {
      if (!ET.fits(p, f.r + dir, f.dev)) return FAIL;
      return relocate(p, f, f.r + dir, function (to) { return right ? { k: 0, want: 0 } : { k: to.length, want: M - m }; });
    }
    ET.reflow(p, function () {
      if (room > 0) { f.dev.pos += right ? 1 : -1; return; }
      var left = Math.min(pos[f.i], pos[j]);
      row[f.i] = n; row[j] = f.dev;
      f.dev.pos = right ? left + ET.modulesOf(n) : left; n.pos = right ? left : left + m;
    });
    return { ok: true, dev: f.dev, cut: 0 };
  };

  // Másolat közvetlenül az eredeti mellé, új azonosítóval, bekötetlenül. packed: lásd addDevice
  ET.duplicateDevice = function (p, id) {
    var f = ET.find(p, id);
    if (!f || !ET.fits(p, f.r, f.dev)) return FAIL;
    var copy = clone(f.dev);
    copy.id = freeId(p, uid()); copy.feed = null; delete copy.by;
    var packed = insertAfter(p, f, copy);
    return { packed: packed, ok: true, dev: copy, cut: 0 };
  };

  // A készülékhez kötött vezetékek eltűnnek (cut: hány darab). Ami emiatt nem kap betápot, az „nincs bekötve” lesz (unwired), nem kerül
  // át máshová; amelyikhez más fáziskapocsról is megy vezeték, az onnan kap tovább betápot.
  ET.removeDevice = function (p, id) {
    var f = ET.find(p, id); if (!f) return FAIL;
    var fed = ET.allDevices(p).filter(function (d) { return d !== f.dev && ET.feedOf(p, d) && ((p.bars || []).length || ET.feedOf(p, d) === f.dev.id); }), cut = wireOp(p, function () {
      ET.reflow(p, function () { p.rows[f.r].splice(f.i, 1); }); // a többi a helyén marad
    });
    if (f.dev.type === 'spd' && !hasSpd(p)) p.meta.noSpd = true;
    return { ok: true, dev: f.dev, unwired: nowOpen(p, fed), cut: cut };
  };
  function hasSpd(p) { return ET.allDevices(p).some(function (d) { return d.type === 'spd'; }); }
  // Magától bekerül-e a túlfeszültség-levezető: van főelosztó kapocs, levezető nincs, és nem a felhasználó törölte ki
  ET.needsSpd = function (p) { return !p.meta.noSpd && !hasSpd(p) && ET.terminalBlocks(p).length > 0; };
  function fedDirectly(p, dev) { return ET.allDevices(p).filter(function (d) { return d !== dev && ET.feedOf(p, d) === dev.id; }); }
  // A megszűnt forrás után maradt készülékek közül a bekötetlenek; a helye szerint sem kaphatnak máshonnan betápot
  function nowOpen(p, fed) {
    return fed.filter(function (d) { if (d.feed === undefined || !ET.feedOf(p, d)) d.feed = null; return d.feed === null; });
  }

  // Áramkörök sorrendben, sorszámmal (a szekrényben elfoglalt hely szerint)
  ET.circuits = function (p) {
    var list = [], n = 0;
    p.rows.forEach(function (row, r) {
      row.forEach(function (d, i) { if (ET.isCircuit(d)) list.push({ dev: d, no: ++n, r: r, i: i }); });
    });
    return list;
  };

  ET.rcds = function (p) { return ET.allDevices(p).filter(function (d) { return d.type === 'fi'; }); };

  // ---- Kapcsolatok: honnan kap betápot a készülék ----
  // dev.feed: egy másik készülék azonosítója, 'main' = főbetáp, null = nincs bekötve. A fázisvezetékek bejárásának tárolt eredménye
  // (lásd lentebb, Vezetékek pontról pontra), a rajz és a számítások ezt olvassák.
  // Ha nincs feed mező (régi terv), a betáp a régi szabályból adódik:
  // kör adatainál választott FI, vagy „auto” = a sorban balra eső legközelebbi FI; az FI és a kombi a főelosztó kapocsról
  // kap betápot, ha van a tervben (több közül az elsőről), különben a főbetápról; az új fázis kapocs ahhoz a készlethez
  // csatlakozik, amelyikből ez a fázis hiányzik. Megnyitáskor
  // ez el is tárolódik (storeFeeds); onnantól csak a feed számít, a circuit.rcd nem.
  function derivedFeed(p, dev) {
    if (!ET.takesFeed(dev)) return null;
    if (dev.type === 'fokapocs') {
      var sets = ET.phaseSets(p, dev), s = sets.filter(function (x) { return x.every(function (d) { return d.params.pole !== dev.params.pole; }); })[0] || sets[0];
      return !s || s[0].feed === undefined ? 'main' : s[0].feed;
    }
    if (ET.typeOf(dev).rcd) return ((ET.phaseSets(p)[0] || [])[0] || { id: 'main' }).id;
    if (!dev.circuit || dev.circuit.rcd === 'none') return 'main';
    var id = dev.circuit.rcd, f;
    if (id && id !== 'auto') { f = ET.find(p, id); return f && f.dev.type === 'fi' ? id : null; }
    f = ET.find(p, dev.id);
    for (var i = f ? f.i - 1 : -1; i >= 0; i--) if (p.rows[f.r][i].type === 'fi') return p.rows[f.r][i].id;
    return 'main';
  }

  // Eredmény: készülék azonosítója, 'main' vagy null (a már nem létező forrás is null)
  ET.feedOf = function (p, dev) {
    var f = dev.feed === undefined ? derivedFeed(p, dev) : dev.feed;
    return f === 'main' || (f && ET.find(p, f)) ? f : null;
  };

  // A készülék előtt lévő készülékek, a közvetlen forrástól a betáp felé haladva
  ET.upstream = function (p, dev) {
    var list = [], f = ET.feedOf(p, dev);
    while (f && f !== 'main') {
      var d = ET.find(p, f).dev;
      if (d === dev || list.indexOf(d) >= 0) break; // csak hibás fájlban fordulhat elő
      list.push(d); f = ET.feedOf(p, d);
    }
    return list;
  };

  // Miért nem adhat betápot az adott forrás? null, ha adhat; source: készülék azonosítója vagy 'main'
  ET.sourceProblem = function (p, source) {
    if (source === 'main') return null;
    var s = ET.find(p, source);
    if (!s) return 'A betápot adó készülék nem található.';
    return s.dev.type === 'vakfedel' ? 'Vakfedélről nem lehet betápot adni.' : ET.takesFeed(s.dev) ? null : 'A nulla és a PE kapocs nem forrás. A betápot a fázis kapcsáról add.';
  };

  // Bekötés; source: készülék azonosítója, 'main' vagy null. Eredmény: { ok: true, dev } vagy { ok: false, reason }
  // A fázis kapcsa a készletével együtt kap betápot, és forrásként is a készletet jelenti. A megfelelő fázisvezetékeket teszi be és veszi ki.
  // A képernyő nem használja (az pontról pontra köt); a régi adatokhoz és a tesztekhez való.
  // Utána minden készülék betápja tárolva van, nem függ a helyétől, ezért későbbi mozgatás sem hozhat létre önmagába visszatérő kötést.
  ET.setFeed = function (p, id, source) {
    function no(reason) { return { ok: false, reason: reason }; }
    var f = ET.find(p, id), s = null, bad = source === null ? null : ET.sourceProblem(p, source), set;
    if (!f) return no('A készülék nem található.');
    if (source !== null && !ET.takesFeed(f.dev)) return no(f.dev.type === 'vakfedel' ? 'A vakfedelet nem kell bekötni.' : 'A nulla és a PE kapcsánál nem kell megadni, honnan kap betápot, csak a fáziséinál.');
    if (bad) return no(bad);
    set = ET.phaseSet(p, f.dev); source = ET.sourceId(p, source);
    if (source !== null && source !== 'main') {
      s = ET.find(p, source);
      if (set.indexOf(s.dev) >= 0) return no('Egy készülék nem kaphat betápot önmagától.');
      if (ET.upstream(p, s.dev).some(function (d) { return set.indexOf(d) >= 0; })) return no('Ez a kötés önmagába térne vissza: a kiválasztott forrás ettől a készüléktől kap betápot.');
    }
    var to = {}; set.forEach(function (d) { to[d.id] = source; });
    wireFeeds(p, true, to);
    return { ok: true, dev: f.dev };
  };

  // Megnyitáskor minden készülék kötését eltárolja: a régi tervekét a régi szabály szerint,
  // a meglévőket változatlanul; érvénytelen vagy önmagába visszatérő kötés helyett „nincs bekötve”.
  function storeFeeds(p) {
    var devs = ET.allDevices(p);
    devs.forEach(function (d) {
      var s = ET.feedOf(p, d);
      if (!ET.takesFeed(d) || (s && s !== 'main' && !ET.takesFeed(ET.find(p, s).dev))) s = null;
      d.feed = s;
    });
    devs.forEach(function (d) {
      var up = [d].concat(ET.upstream(p, d)), last = up[up.length - 1];
      if (up.some(function (x) { return x.id === last.feed; })) last.feed = null;
    });
  }

  // ---- Vezetékek pontról pontra ----
  // p.wires: [{ a: { dev, pt }, b: { dev, pt }, cs, by }], irány nélkül; dev: készülék azonosítója vagy 'main' (a betáp), pt: a pont azonosítója.
  // cs: a vezeték keresztmetszete mm²-ben (ET.CS egyike), by: 'terv' = a program kötötte (js/board-wire.js); mindkettő kihagyható, számítás nem épül rájuk.
  // Egy pontra több vezeték is mehet. A lista mindig rendezett és hibátlan (network), ezért ugyanaz a bekötés ugyanazt a fájlt adja.
  // A fázis útja (dev.feed) ebből adódik. A képernyő pontról pontra köt (connect, disconnect).
  // Magától csak a vezetékek előtti terv megnyitásakor készül vezeték (wireFeeds).

  // A készülék (vagy 'main': a betáp) csatlakozópontjai: felül balról jobbra, utána alul balról jobbra.
  // { id, side: 'top' | 'bottom' | 'both' (kapocs: egy közös pont, mindkét oldalról elérhető), at: a pont közepe modulban a készülék bal
  // szélétől (a betápnál null), wire: 'L1' | 'L2' | 'L3' | 'N' | 'PE' | 'PEN' | 'L' (tetszőleges fázis), name: a felirata }
  ET.pointsOf = function (p, dev) {
    var one = p.meta.supply !== '3F';
    function pt(id, side, at, wire, name) { return { id: id, side: side, at: at, wire: wire, name: name || wire }; }
    if (dev === 'main') return ET.supplyPoles(p.meta.supply, p.meta.earthing).map(function (w) { return pt(w, 'both', null, w, one && w === 'L1' ? 'L' : w); });
    if (typeof dev === 'string') { dev = partOf(p, dev); if (!dev) return []; }
    if (isBusbar(dev)) { var holes = []; for (var h = 0; h < dev.holes; h++) holes.push(pt('f' + (h + 1), 'both', (h + .5) * dev.len / dev.holes, dev.kind)); return holes; }
    var spec = ET.pointSpec(dev.type), m = ET.modulesOf(dev), P_ = dev.params || {};
    function get(x) { return typeof x === 'function' ? x(P_) : x; }
    function line(list, side) {
      list = get(list) || [];
      var pole = side === 'bottom' && get(spec.bottomPole), of = pole && get(spec.top).length, key = { top: 't', bottom: 'b', both: '' }[side];
      return list.map(function (w, i) { return pt(key + w, side, pole ? (pole - .5) * m / of : (i + .5) * m / list.length, w, one && w === 'L1' && list.indexOf('L2') < 0 ? 'L' : w); });
    }
    return spec.common ? line(spec.common, 'both') : line(spec.poles || spec.top, 'top').concat(line(spec.poles || spec.bottom, 'bottom'));
  };

  // A kör elmenő kábelének N és PE ere: nem a készülék pontja, hanem a kábel vége a készülék fölött, ezért külön lista. Ahol a készüléknek magának
  // van N pontja (1P+N, 3P+N, 2P, 4P), ott az N ér onnan megy, itt csak a PE szerepel. Azonosítójuk 'kN' és 'kPE', a vezetékek (p.wires) végpontja lehet.
  // Kötésük nem kötelező, semmilyen számítás és az anyagjegyzék sem épül rá.
  ET.coresOf = function (p, dev) {
    if (typeof dev === 'string') dev = dev === 'main' ? null : (ET.find(p, dev) || {}).dev;
    if (!dev || !dev.type || !dev.circuit) return [];
    var m = ET.modulesOf(dev), list = ET.pointsOf(p, dev).some(function (x) { return x.wire === 'N'; }) ? ['PE'] : ['N', 'PE'], step = m > 1 ? 1 : .5;
    return list.map(function (w, i) { return { id: 'k' + w, side: 'cable', at: m / 2 + (i - (list.length - 1) / 2) * step, wire: w, name: w }; });
  };
  ET.isCore = function (e) { return !!e && (e.pt === 'kN' || e.pt === 'kPE'); };
  ET.isCoreWire = function (w) { return !!w && (ET.isCore(w.a) || ET.isCore(w.b)); };
  // Egy végponthoz ({ dev, pt }) tartozó pont vagy kábelér, null, ha nincs ilyen
  ET.pointAt = function (p, e) { return ET.pointsOf(p, e.dev).concat(ET.coresOf(p, e.dev)).filter(function (x) { return x.id === e.pt; })[0] || null; };
  // Hány kör kábelerei vannak bekötve, és mi maradt ki: { wired: a bekötött erek száma, open: [{ dev, pts }] }
  ET.coreGaps = function (p) {
    var used = {}, wired = 0, open = [];
    (p.wires || []).forEach(function (w) { [w.a, w.b].forEach(function (e) { if (ET.isCore(e)) { used[e.dev + '|' + e.pt] = true; wired++; } }); });
    ET.circuits(p).forEach(function (c) { var pts = ET.coresOf(p, c.dev).filter(function (x) { return !used[c.dev.id + '|' + x.id]; }); if (pts.length) open.push({ dev: c.dev, no: c.no, pts: pts }); });
    return { wired: wired, open: open };
  };

  function isTerminal(d) { return !!d && (isBusbar(d) || !!ET.pointSpec(d.type).common); }
  function wireKey(w) { return JSON.stringify([w.a.dev === 'main' ? '' : w.a.dev, w.a.pt, w.b.dev === 'main' ? '' : w.b.dev, w.b.pt]); }
  function the(w) { return (/^[LN]/.test(w) ? 'az ' : 'a ') + w; }
  function The(w) { w = the(w); return w.charAt(0).toUpperCase() + w.slice(1); }

  // A pontok hálózata a megadott vezetékekkel. wires: a megtartott vezetékek rendezve; bad: ami hibás vagy értelmetlen, az okával.
  // Az összekötött fázispontok (a készülékek pólusain át is) egy csoportot alkotnak; a csoport fázisa az első ismert fázisú pontjáé.
  function network(p, wires) {
    var net = { nodes: Object.create(null), devs: Object.create(null), list: [], wires: [], bad: [], lanes: [], bars: [], taken: Object.create(null) };
    function addPoints(id, dev) {
      var spec = dev && ET.pointSpec(dev.type), nodes = {};
      ET.pointsOf(p, dev || id).forEach(function (x) {
        var both = x.side === 'both', n = nodes[x.id] = {
          id: id, dev: dev, pt: x, phase: x.wire.charAt(0) === 'L', links: [], mate: null, label: /^L\d$/.test(x.wire) ? x.wire : null, seen: null,
          input: !!dev && (both || x.side === (spec.input || 'top')), output: both || x.side !== (spec.input || 'top')
        };
        n.root = n; net.list.push(n);
      });
      if (dev) ET.coresOf(p, dev).forEach(function (x) { // a kábel ere: csak a saját vezetéke tartozik hozzá, a készülék pólusaival nincs kapcsolatban
        var n = nodes[x.id] = { id: id, dev: dev, pt: x, core: true, phase: false, links: [], mate: null, label: null, seen: null, input: false, output: false };
        n.root = n; net.list.push(n);
      });
      if (spec && spec.poles) for (var k in nodes) if (k.charAt(0) === 't') { var a = nodes[k], b = nodes['b' + k.slice(1)]; a.mate = b; b.mate = a; b.root = a; }
      net.nodes[id] = nodes;
      if (dev) net.devs[id] = dev;
    }
    addPoints('main', null);
    ET.allDevices(p).forEach(function (d) { addPoints(d.id, d); });
    (p.busbars || []).forEach(function (b) { addBusbarNode(net, p, b); });
    (Array.isArray(wires) ? wires : []).filter(function (w) {
      var ok = w && [w.a, w.b].every(function (e) { return e && typeof e.dev === 'string' && typeof e.pt === 'string'; });
      if (!ok) net.bad.push({ wire: w, error: 'Hibás vezeték.' });
      return ok;
    }).map(function (w) { w = ordered(w.a, w.b, w); return { w: w, key: wireKey(w) }; })
      .sort(function (x, y) { return x.key < y.key ? -1 : x.key > y.key ? 1 : 0; })
      .forEach(function (x) { var no = join(net, p, x.w); if (no) net.bad.push({ wire: x.w, error: no }); });
    (p.bars || []).forEach(function (b) { addBar(net, p, b); }); // a vezetékek után: ami összeférhetetlen, ott a villa marad ki, nem a vezeték
    return net;
  }

  // ---- Nulla- és PE-gyűjtősín ----
  // p.busbars: [{ id, kind: 'N' | 'PE', no: sorszám a fajtáján belül, lane: a sáv (k: a k. sor fölött 0-tól, a sorok száma: az utolsó sor alatt),
  // pos: kezdő modulhely 0-tól, len: hossz modulban, holes: furatok száma, label: saját felirat, by: 'terv' = a program tette be }]; sín nélkül a mező hiányzik.
  // Pontjai a furatok (f1, f2, …). Mind közös, ezért a hálózatban egyetlen csomópont; egy furatba egy vezeték fér (net.taken).
  // Ha egy sávban két sín fedné egymást, a tömbben későbbi eggyel lejjebb, új vonalba kerül (ET.busbarLayout).
  function isBusbar(d) { return !!d && !d.type && d.holes > 0; }
  ET.isBusbar = isBusbar;
  ET.findBusbar = function (p, id) { return (p.busbars || []).filter(function (b) { return b.id === id; })[0] || null; };
  // Az azonosítóhoz tartozó készülék vagy gyűjtősín
  function partOf(p, id) { var f = ET.find(p, id); return f ? f.dev : ET.findBusbar(p, id); }
  function addBusbarNode(net, p, b) {
    var pts = ET.pointsOf(p, b), n = { id: b.id, dev: b, pt: pts[0], phase: false, links: [], mate: null, label: null, seen: null, input: true, output: true }, nodes = net.nodes[b.id] = {};
    n.root = n; net.list.push(n); net.devs[b.id] = b;
    pts.forEach(function (x) { nodes[x.id] = n; });
  }
  function hole(e) { return e.dev + '|' + e.pt; }
  // A vezeték n csomópontnál lévő vége: gyűjtősínnél a tényleges furat
  function endAt(n, w) { var e = !isBusbar(n.dev) ? { dev: n.id, pt: n.pt.id } : w.a.dev === n.id ? w.a : w.b; return { dev: e.dev, pt: e.pt }; }

  // A sávok felülről lefelé, sávonként a vonalak: [[[{ bar, col, m }]]]
  ET.busbarLayout = function (p) {
    var lanes = [], n = Math.max(p.cabinet.rows, p.rows.length);
    for (var i = 0; i <= n; i++) lanes.push([]);
    (p.busbars || []).forEach(function (b) {
      var lines = lanes[Math.min(b.lane, n)], k = 0;
      while (lines[k] && lines[k].some(function (x) { return x.col < b.pos + b.len && b.pos < x.col + x.m; })) k++;
      (lines[k] = lines[k] || []).push({ bar: b, col: b.pos, m: b.len });
    });
    return lanes;
  };
  // Legalább ilyen hosszú, hogy a furatai eltalálhatók legyenek
  ET.busbarMin = function (p, holes) { return Math.min(num(p.cabinet.modules, 1), Math.ceil(holes / ET.BUSBAR.perModule)); };
  function trimBusbar(p, b) {
    var M = Math.max(1, Math.round(num(p.cabinet.modules, 1)));
    b.holes = whole(b.holes, 2, ET.BUSBAR.maxHoles, ET.BUSBAR.holes); b.len = whole(b.len, ET.busbarMin(p, b.holes), M, Math.min(M, ET.BUSBAR.len));
    b.pos = whole(b.pos, 0, M - b.len, 0); b.lane = whole(b.lane, 0, Math.max(0, Math.round(num(p.cabinet.rows))), Infinity);
    return b;
  }
  // A szekrény méretének változása után: ami kilógna, a legközelebbi érvényes helyre kerül, sín és vezeték nem vész el
  ET.fitBusbars = function (p) { (p.busbars || []).forEach(function (b) { trimBusbar(p, b); }); };
  function freeNo(list, kind) { var no = 1; while (list.some(function (b) { return b.kind === kind && b.no === no; })) no++; return no; }
  function busbarId(p, list) { var k = 1; while (ET.find(p, 'gy-' + k) || list.some(function (b) { return b.id === 'gy-' + k; })) k++; return 'gy-' + k; }
  // Megnyitáskor: az ismeretlen fajtájú sín kimarad, a hiányzó vagy hibás adat alapértéket kap
  function fixBusbars(p) {
    var list = Array.isArray(p.busbars) ? p.busbars : [], res = []; delete p.busbars;
    list.forEach(function (b) {
      if (!b || typeof b !== 'object' || ET.BUSBAR_ORDER.indexOf(b.kind) < 0) return;
      var bad = typeof b.id !== 'string' || !b.id || b.id === 'main' || ET.find(p, b.id) || res.some(function (x) { return x.id === b.id; });
      var no = b.no >= 1 && b.no % 1 === 0 && b.no < 1e4 && !res.some(function (x) { return x.kind === b.kind && x.no === b.no; }) ? b.no : 0;
      res.push(trimBusbar(p, { id: bad ? busbarId(p, res) : b.id, kind: b.kind, no: no, lane: b.lane, pos: b.pos, len: b.len, holes: b.holes, label: typeof b.label === 'string' || typeof b.label === 'number' ? String(b.label) : '' }));
      if (b.by === 'terv') res[res.length - 1].by = 'terv';
    });
    res.forEach(function (b) { if (!b.no) b.no = freeNo(res, b.kind); });
    if (res.length) p.busbars = res;
  }
  // Új sín az utolsó sor alá, az első szabad helyre; ha a meglévők mellett nem fér el, új vonalba
  ET.addBusbar = function (p, kind) {
    if (ET.BUSBAR_ORDER.indexOf(kind) < 0) return FAIL;
    var list = p.busbars || [], M = p.cabinet.modules, b = trimBusbar(p, { id: busbarId(p, list), kind: kind, no: freeNo(list, kind), lane: p.cabinet.rows, pos: 0, len: Math.min(M, ET.BUSBAR.len), holes: ET.BUSBAR.holes, label: '' });
    var room = ET.busbarLayout(p)[b.lane].map(function (line) {
      for (var q = 0; q + b.len <= M; q++) if (!line.some(function (x) { return x.col < q + b.len && q < x.col + x.m; })) return q;
      return -1;
    }).filter(function (q) { return q >= 0; });
    if (room.length) b.pos = room[0];
    p.busbars = list.concat(b);
    return { ok: true, bar: b };
  };
  // Áthelyezés a lane sávba, a pos modulhelyre. before: ennek a sínnek a fölé, null: a sáv aljára; elhagyva a sorrend marad
  ET.moveBusbar = function (p, id, lane, pos, before) {
    var b = ET.findBusbar(p, id), list, k; if (!b) return FAIL;
    b.lane = lane; b.pos = pos; trimBusbar(p, b);
    if (before === undefined || before === id) return { ok: true, bar: b };
    list = p.busbars.filter(function (x) { return x !== b; }); k = list.findIndex(function (x) { return x.id === before; });
    list.splice(k < 0 ? list.length : k, 0, b); p.busbars = list;
    return { ok: true, bar: b };
  };
  // Egy lépés: dx modul oldalra, vagy dy irányba (-1 fel, 1 le) előbb a sáv másik vonalába, aztán a sor túloldalára
  ET.stepBusbar = function (p, id, dx, dy) {
    var b = ET.findBusbar(p, id), M = p.cabinet.modules; if (!b) return FAIL;
    if (!dy) return b.pos + dx < 0 || b.pos + dx + b.len > M ? FAIL : ET.moveBusbar(p, id, b.lane, b.pos + dx);
    var lines = ET.busbarLayout(p)[b.lane], k = lines.findIndex(function (l) { return l.some(function (x) { return x.bar === b; }); }), next = lines[k + dy], to = b.lane + dy;
    if (next) {
      var hit = next.filter(function (x) { return x.col < b.pos + b.len && b.pos < x.col + x.m; }).map(function (x) { return x.bar; }), list = p.busbars, i = list.indexOf(b);
      if (hit.length) { // helycsere a fölötte vagy alatta lévővel: a sorrend dönti el, melyik kerül feljebb
        list = list.filter(function (x) { return x !== b; }); var at = hit.map(function (x) { return list.indexOf(x); });
        i = dy < 0 ? Math.min.apply(null, at) : Math.max.apply(null, at) + 1; list.splice(i, 0, b); p.busbars = list;
        return { ok: true, bar: b };
      }
    }
    if (to < 0 || to > p.cabinet.rows) return FAIL;
    var there = p.busbars.filter(function (x) { return x.lane === to; });
    return ET.moveBusbar(p, id, to, b.pos, dy > 0 && there.length ? there[0].id : null);
  };
  function usedHoles(p, id) {
    var used = {}; (p.wires || []).forEach(function (w) { [w.a, w.b].forEach(function (e) { if (e.dev === id) used[+e.pt.slice(1)] = w; }); }); return used;
  }
  ET.busbarUsed = function (p, id) { return Object.keys(usedHoles(p, id)).length; };
  // Az adott helyhez (furat sorszáma 1-től, törtszám is lehet) legközelebbi szabad furat azonosítója, tele sínnél null
  ET.freeHole = function (p, id, near) {
    var b = ET.findBusbar(p, id), used = usedHoles(p, id), best = null; if (!b) return null;
    for (var i = 1; i <= b.holes; i++) if (!used[i] && (best === null || Math.abs(i - near) < Math.abs(best - near))) best = i;
    return best === null ? null : 'f' + best;
  };
  // A pontot (vagy a másik sínt) ezzel a sínnel összekötő vezeték
  ET.busbarWire = function (p, id, e) {
    var other = ET.findBusbar(p, e.dev);
    return (p.wires || []).filter(function (w) { return [[w.a, w.b], [w.b, w.a]].some(function (x) { return x[0].dev === id && x[1].dev === e.dev && (other || x[1].pt === e.pt); }); })[0] || null;
  };
  // Átállítás; patch: label, lane, pos, len, holes. Kevesebb furatnál a megszűnő furatok vezetékei szabad furatba kerülnek; ha nem férnek el, hiba
  ET.setBusbar = function (p, id, patch) {
    var b = ET.findBusbar(p, id), n = b && ET.busbarUsed(p, id), q; if (!b) return FAIL;
    q = trimBusbar(p, Object.assign(clone(b), patch)); q.label = String(q.label === undefined || q.label === null ? '' : q.label);
    if (q.holes < n) return { ok: false, error: 'A sínen ' + n + ' vezeték van, ezért legalább ' + n + ' furat kell. Előbb vedd le a fölösleges vezetéket.' };
    wireOp(p, function () {
      ['label', 'lane', 'pos', 'len', 'holes'].forEach(function (k) { b[k] = q[k]; });
      var used = usedHoles(p, id);
      Object.keys(used).forEach(function (h) {
        if (h <= b.holes) return;
        var w = clone(used[h]), to = ET.freeHole(p, id, b.holes); (w.a.dev === id ? w.a : w.b).pt = to;
        p.wires = p.wires.map(function (x) { return x === used[h] ? ordered(w.a, w.b, w) : x; });
      });
    });
    return { ok: true, bar: b };
  };
  ET.removeBusbar = function (p, id) {
    var b = ET.findBusbar(p, id), cut; if (!b) return FAIL;
    cut = wireOp(p, function () { p.busbars = p.busbars.filter(function (x) { return x !== b; }); });
    if (!p.busbars.length) delete p.busbars;
    return { ok: true, bar: b, cut: cut };
  };

  // ---- Villás elosztósín ----
  // p.bars: [{ id, kind: ET.BARS kulcsa, row, side: 'top' | 'bottom', pos: kezdő modulhely 0-tól, len: hossz modulban, first: a minta hányadik
  // sávjával kezdődik (a darabolástól függ), off: a kihagyott (levágott) villák sorszáma a sín elejétől, by: 'terv' = a program tette be
  // (js/board-wire.js); a kézi átállítás leveszi }]; sín nélkül a mező hiányzik.
  // Nem foglal modulhelyet. Minden villa az éppen alatta lévő modul azonos oldali pontjához ér, ha a pont a modul közepén van.
  // Egy sáv közös vezeték: a hálózatban egyetlen csomópont (bus), a hozzáérő pontok ennek a szomszédai.
  function touchMap(net, p, r, side) {
    var map = {};
    ET.rowLayout(p, r).forEach(function (x) {
      var nodes = net.nodes[x.dev.id]; if (x.line) return;
      for (var k in nodes) {
        var pt = nodes[k].pt, at = x.col + pt.at - .5, i = Math.round(at);
        if ((pt.side === side || pt.side === 'both') && Math.abs(at - i) < .01) map[i] = nodes[k];
      }
    });
    return map;
  }
  // Melyik modulhelyen melyik pont ér a sínhez a sor adott oldalán: { modulhely 0-tól: { dev: azonosító, pt: a pont (ET.pointsOf) } }
  ET.barSpots = function (p, r, side) { var map = touchMap(network(p, []), p, r, side), res = {}; for (var i in map) res[i] = { dev: map[i].id, pt: map[i].pt }; return res; };
  function family(n) { return n.phase ? 'L' : n.pt.wire; }
  // Egy villa a pontjához; eredmény: { clash: különböző vezetők, error } vagy null, ha hozzáért
  function touch(net, p, lane, n, mod) {
    var no = String(mod + 1), at = (/^(1|5\d?)$/.test(no) ? 'Az ' : 'A ') + no + '. modulnál ', a = lane.label, b = phaseOf(n);
    if (family(n) !== lane.cat) return { clash: true, error: at + n.pt.name + ' pont van, de ez a sáv ' + (lane.cat === 'L' ? 'fázist' : lane.cat + ' vezetőt') + ' visz.' };
    a = phaseOf(lane);
    if (a && b && a !== b) return { clash: true, error: at + 'két különböző fázist kötne össze a villa (' + a + ' és ' + b + '), ez zárlat lenne.' };
    if (lane.cat === 'L' && rootOf(lane) === rootOf(n)) return { clash: false, error: at + 'a pont más úton már össze van kötve ezzel a sávval.' };
    n.links.push({ to: lane, wire: null }); lane.links.push({ to: n, wire: null }); n.lane = lane;
    var rn = rootOf(n), rl = rootOf(lane);
    if (rn !== rl) { rl.label = rl.label || rn.label; rn.root = rl; }
    return null;
  }
  function addBar(net, p, bar) {
    var names = ET.BARS[bar.kind].lanes, n = names.length, map = touchMap(net, p, bar.row, bar.side), tines = [], M = p.cabinet.modules;
    var lanes = names.map(function (name) { var l = { bus: true, bar: bar, name: name, cat: '', links: [], label: null, seen: null, via: null }; l.root = l; net.lanes.push(l); return l; });
    for (var i = 0; i < bar.len; i++) {
      var node = bar.pos + i < M && map[bar.pos + i] || null, off = bar.off.indexOf(i) >= 0;
      tines.push({ i: i, mod: bar.pos + i, lane: lanes[(bar.first + i) % n], node: node, state: off ? 'off' : node ? 'on' : 'free', error: '', clash: false });
    }
    // A sáv vezetője: az N jelűé mindig N, a 3P+N többi sávja fázis; a többinél az, amelyikhez a legtöbb villa ér, egyenlőnél a fázis
    lanes.forEach(function (l) {
      var count = {}; tines.forEach(function (t) { if (t.lane === l && t.state === 'on') count[family(t.node)] = (count[family(t.node)] || 0) + 1; });
      l.cat = names.indexOf('N') >= 0 ? (l.name === 'N' ? 'N' : 'L') : Object.keys(count).sort(function (a, b) { return count[b] - count[a] || (b === 'L') - (a === 'L'); })[0] || 'L';
      l.phase = l.cat === 'L';
    });
    tines.forEach(function (t) {
      var no = t.state === 'on' && touch(net, p, t.lane, t.node, t.mod);
      if (no) { t.state = 'bad'; t.error = no.error; t.clash = no.clash; }
    });
    net.bars.push({ bar: bar, lanes: lanes, tines: tines });
  }
  // A sínek állapota a rajzhoz és a szerkesztőhöz, a p.bars sorrendjében: { bar, tines: [{ i, mod: modulhely 0-tól, lane: sáv sorszáma,
  // kind: a sáv vezetője ('L1' | 'L2' | 'L3' | 'N' | 'PE') vagy null, amíg nem tudni, label: a sáv felirata, dev, pt: az alatta lévő pont vagy null,
  // state: 'on' = hozzáér, 'free' = nincs alatta pont, 'off' = kihagyva, 'bad' = összeférhetetlen, ezért nem köt; error: ennek az oka;
  // clash: különböző vezetők értek volna össze }] }
  ET.barMap = function (p) {
    if (!(p.bars || []).length) return [];
    return network(p, p.wires).bars.map(function (b) {
      return { bar: b.bar, tines: b.tines.map(function (t) {
        var kind = t.lane.phase ? phaseOf(t.lane) : t.lane.links.length ? t.lane.cat : null;
        return { i: t.i, mod: t.mod, lane: b.lanes.indexOf(t.lane), kind: kind, label: !kind ? t.lane.name : kind === 'L1' && p.meta.supply !== '3F' ? 'L' : kind,
          dev: t.node && t.node.id, pt: t.node && t.node.pt.id, state: t.state, error: t.error, clash: t.clash };
      }) };
    });
  };
  ET.findBar = function (p, id) { return (p.bars || []).filter(function (b) { return b.id === id; })[0] || null; };
  // Az összeférhetetlenség miatt kimaradt villák; key: ugyanaz a villa ugyanazzal a gonddal
  ET.barProblems = function (p) {
    var list = [];
    ET.barMap(p).forEach(function (b) { b.tines.forEach(function (t) { if (t.state === 'bad') list.push({ bar: b.bar, tine: t, key: b.bar.id + '|' + t.i + '|' + t.dev + '|' + t.pt }); }); });
    return list;
  };

  function whole(v, lo, hi, d) { v = typeof v === 'number' && isFinite(v) ? Math.round(v) : d; return Math.min(Math.max(v, lo), hi); }
  function overlap(p, bar) {
    return (p.bars || []).some(function (b) { return b.id !== bar.id && b.row === bar.row && b.side === bar.side && b.pos < bar.pos + bar.len && bar.pos < b.pos + b.len; });
  }
  // A sín adatai a sorhoz igazítva; a kihagyott villák listája rendezve
  function trimBar(p, b, M) {
    var n = ET.BARS[b.kind].lanes.length;
    b.pos = whole(b.pos, 0, M - 1, 0); b.len = whole(b.len, 1, Math.min(ET.BAR_LENGTH, M - b.pos), 1);
    b.first = b.kind === '3P+N' ? whole(b.first, 0, n - 1, 0) : 0;
    b.off = (Array.isArray(b.off) ? b.off : []).filter(function (x, i, a) { return typeof x === 'number' && x % 1 === 0 && x >= 0 && x < b.len && a.indexOf(x) === i; }).sort(function (x, y) { return x - y; });
    return b;
  }
  // Megnyitáskor: a hibás és az egymásra kerülő sínek kimaradnak. A soron túlnyúló sín megmarad, az ellenőrzés jelzi
  function fixBars(p) {
    var list = Array.isArray(p.bars) ? p.bars : [], ids = {}; delete p.bars;
    list.forEach(function (b) {
      if (!b || typeof b !== 'object' || !Object.prototype.hasOwnProperty.call(ET.BARS, b.kind) || ['top', 'bottom'].indexOf(b.side) < 0 || !p.rows[b.row] || typeof b.row !== 'number') return;
      var id = typeof b.id === 'string' && b.id && !ids[b.id] ? b.id : 'sin', k = 0; while (ids[id]) id = 'sin-' + (++k);
      var bar = trimBar(p, { id: id, kind: b.kind, row: b.row, side: b.side, pos: b.pos, len: b.len, first: b.first, off: b.off }, 2 * ET.MAX_WIDTH);
      if (b.by === 'terv') bar.by = 'terv';
      if (overlap(p, bar)) return;
      ids[id] = true; (p.bars = p.bars || []).push(bar);
    });
  }

  // Melyik villák érnének összeférhetetlen ponthoz, ha a sín a terv többi részéhez utolsóként kerülne? Ezeket hagyja ki a program kezdetben
  function clashes(p, bar) {
    var q = Object.assign({}, p, { bars: (p.bars || []).filter(function (b) { return b.id !== bar.id; }).concat(bar) }), map = ET.barMap(q);
    return map[map.length - 1].tines.filter(function (t) { return t.state === 'bad'; });
  }
  function placeBar(p, bar) {
    var skip = clashes(p, bar);
    bar.off = bar.off.concat(skip.map(function (t) { return t.i; })).sort(function (a, b) { return a - b; });
    wireOp(p, function () { p.bars = (p.bars || []).filter(function (b) { return b.id !== bar.id; }).concat(bar); });
    return { ok: true, bar: bar, skipped: skip };
  }
  var BAR_TAKEN = 'Ezen a helyen, ugyanazon az oldalon már van villás sín.';

  // Hová kerüljön az új sín? A kijelölt készülék sorába, ha ott legalább két pontot kötne össze, különben az első ilyen sorba; a sor első olyan
  // készülékétől, amelyikhez hozzáér, addig, ameddig folyamatosan van mit bekötni (a következő FI-ig vagy kombiig). Alapból alulra.
  ET.suggestBar = function (p, kind, sel) {
    var f = sel && ET.find(p, sel), M = p.cabinet.modules, net = network(p, p.wires), n = ET.BARS[kind].lanes.length;
    var side = f && f.dev.type === 'kombi' ? 'top' : 'bottom', best = null, r;
    function spot(r) {
      var map = touchMap(net, p, r, side), taken = {}, start = -1, i, found = null;
      (p.bars || []).forEach(function (b) { if (b.row === r && b.side === side) for (var k = 0; k < b.len; k++) taken[b.pos + k] = true; });
      if (side === 'bottom') for (i in map) if (map[i].dev.type === 'kombi') delete map[i]; // a kombi alja egy kör kimenete
      function run(from) {
        var k = from, first = map[from].dev;
        while (k < M && k - from < ET.BAR_LENGTH && map[k] && !taken[k] && (map[k].dev === first || map[k].dev.type !== 'fi')) k++;
        return { row: r, side: side, pos: from, len: k - from };
      }
      for (i = 0; i < M; i++) if (map[i] && !taken[i] && (!i || !map[i - 1] || taken[i - 1] || map[i - 1].dev !== map[i].dev)) {
        var x = run(i); if (x.len > 1 && x.len > n - 1 && !found && ET.modulesOf(map[i].dev) < x.len) found = x;
        if (start < 0) start = i;
      }
      if (found) return found;
      // nincs mit összekötni: az első szabad szakasz, hogy onnan állítható legyen
      for (i = 0; i < M && taken[i]; i++);
      for (var k = i; k < M && !taken[k] && k - i < ET.BAR_LENGTH; k++);
      return { row: r, side: side, pos: i, len: k - i, poor: true };
    }
    if (f && f.r < p.cabinet.rows) best = spot(f.r);
    if (!best || best.poor) side = 'bottom';
    for (r = 0; r < p.cabinet.rows && (!best || best.poor); r++) { var x = spot(r); if (!best || !best.len || (best.poor && !x.poor)) best = x; }
    if (!best || !best.len) return null;
    return { kind: kind, row: best.row, side: best.side, pos: best.pos, len: best.len };
  };

  // Sín felvétele. spec: { kind, row, side, pos, len, first, off, by }; a hiányzó first a legtöbb pontot bekötő kezdés, az off az eleve kihagyott villák.
  // Eredmény: { ok: true, bar, skipped: a kezdetben kihagyott villák (ET.barMap szerint, az okkal) } vagy { ok: false, error }
  ET.addBar = function (p, spec) {
    var ids = {}, k = 1, bar; (p.bars || []).forEach(function (b) { ids[b.id] = true; }); while (ids['sin-' + k]) k++;
    if (!ET.BARS[spec.kind] || !p.rows[spec.row]) return { ok: false, error: 'A sínhez nincs ilyen sor.' };
    bar = trimBar(p, { id: 'sin-' + k, kind: spec.kind, row: spec.row, side: spec.side === 'top' ? 'top' : 'bottom', pos: spec.pos, len: spec.len, first: spec.first, off: spec.off }, p.cabinet.modules);
    if (spec.by === 'terv') bar.by = 'terv';
    if (overlap(p, bar)) return { ok: false, error: BAR_TAKEN };
    if (bar.kind === '3P+N' && spec.first === undefined) {
      var least = Infinity, at = 0;
      for (var f = 0; f < 4; f++) { bar.first = f; var c = clashes(p, bar).length; if (c < least) { least = c; at = f; } }
      bar.first = at;
    }
    return placeBar(p, bar);
  };
  // Sín átállítása; patch: a megváltozó adatok. Ha csak a hossza változik, a kihagyott villák maradnak, különben újra a program választja ki őket
  ET.setBar = function (p, id, patch) {
    var old = ET.findBar(p, id), bar; if (!old) return FAIL;
    bar = Object.assign(clone(old), patch);
    if (!ET.BARS[bar.kind] || !p.rows[bar.row]) return { ok: false, error: 'A sínhez nincs ilyen sor.' };
    if (['kind', 'row', 'side', 'pos', 'first'].some(function (k) { return bar[k] !== old[k]; })) bar.off = [];
    trimBar(p, bar, p.cabinet.modules);
    if (overlap(p, bar)) return { ok: false, error: BAR_TAKEN };
    if (JSON.stringify(bar) !== JSON.stringify(old)) delete bar.by; // amit kézzel átállítottak, az a felhasználóé
    return placeBar(p, bar);
  };
  // Egy villa kihagyása (on: false) vagy visszatétele; ami összeférhetetlen ponthoz érne, az nem tehető vissza
  ET.setTine = function (p, id, i, on) {
    var bar = ET.findBar(p, id), off; if (!bar || !(i >= 0 && i < bar.len)) return FAIL;
    off = bar.off.filter(function (x) { return x !== i; });
    if (on) {
      var q = Object.assign({}, p, { bars: p.bars.map(function (b) { return b === bar ? Object.assign({}, b, { off: off }) : b; }) }), was = {};
      ET.barProblems(p).forEach(function (x) { was[x.key] = true; });
      var bad = ET.barProblems(q), mine = bad.filter(function (x) { return x.bar.id === id && x.tine.i === i; })[0] || bad.filter(function (x) { return !was[x.key]; })[0];
      if (mine) return { ok: false, error: mine.tine.error + ' A villa kihagyva marad.' };
    } else off = off.concat(i).sort(function (a, b) { return a - b; });
    if (off.join() !== bar.off.join()) delete bar.by;
    wireOp(p, function () { bar.off = off; });
    return { ok: true, bar: bar };
  };
  ET.removeBar = function (p, id) {
    var bar = ET.findBar(p, id); if (!bar) return FAIL;
    wireOp(p, function () { p.bars = p.bars.filter(function (b) { return b !== bar; }); });
    if (!p.bars.length) delete p.bars;
    return { ok: true, bar: bar };
  };
  // more: innen jönnek a vezeték további, érvényes adatai (cs, by)
  function ordered(a, b, more) {
    var w = { a: { dev: a.dev, pt: a.pt }, b: { dev: b.dev, pt: b.pt } }, back = { a: w.b, b: w.a };
    if (wireKey(back) < wireKey(w)) w = back;
    if (more && ET.CS.indexOf(more.cs) >= 0) w.cs = more.cs;
    if (more && more.by === 'terv') w.by = 'terv';
    return w;
  }
  function nodeOf(net, e) { var x = e && net.nodes[e.dev]; return x && Object.prototype.hasOwnProperty.call(x, e.pt) ? x[e.pt] : null; }
  function rootOf(n) { while (n.root !== n) { n.root = n.root.root; n = n.root; } return n; }
  function phaseOf(n) { return rootOf(n).label; }

  // Miért nem köthető össze a két pont? null, ha összeköthető
  function wireProblem(net, p, a, b) {
    var x = nodeOf(net, a), y = nodeOf(net, b);
    if ([a, b].some(function (e) { return e && net.devs[e.dev] && net.devs[e.dev].type === 'vakfedel'; })) return 'A vakfedélnek nincs csatlakozópontja.';
    if (!x || !y) return 'A csatlakozópont nem található.';
    if (x === y && isBusbar(x.dev)) return 'Ugyanannak a sínnek két furatát nem kell összekötni, a sín belül közös.';
    if (x === y) return 'Egy pontot nem lehet önmagával összekötni.';
    if (x.links.some(function (l) { return l.to === y; })) return isBusbar(x.dev) || isBusbar(y.dev) ? 'Ez a pont már rá van kötve erre a sínre.' : 'Ez a két pont már össze van kötve.';
    if (x.lane && x.lane === y.lane) return 'Ezt a két pontot a villás sín már összeköti.';
    var full = [a, b].filter(function (e) { return net.taken[hole(e)]; })[0];
    if (full) full = 'A(z) ' + full.pt.slice(1) + '. furat foglalt: egy furatba egy vezeték köthető.';
    [x, y].forEach(function (n) { if (n.core && n.links.length) full = 'A(z) ' + ET.devName(p, n.dev) + ' kábelének ' + n.pt.name + ' ere már be van kötve, egy ér egy helyre megy. Ha máshová kell, előbb töröld a mostani vezetékét.'; });
    if (x.core && y.core && x.pt.wire === y.pt.wire) return 'Két kábelér nem köthető közvetlenül össze: mindegyik külön megy a sín egy furatára vagy egy kapocsra.';
    var wx = x.pt.wire, wy = y.pt.wire, pen = p.meta.earthing === 'PEN';
    if (x.phase && y.phase) {
      var nx = x.pt.name, ny = y.pt.name;
      if (wx !== 'L' && wy !== 'L' && wx !== wy) return 'Két különböző fázis nem köthető össze (' + nx + ' és ' + ny + '), ez zárlat lenne.';
      if (x.id === y.id) return 'Egy készülék két pontját nem kell összekötni.';
      if (phaseOf(x) && phaseOf(y) && phaseOf(x) !== phaseOf(y)) return 'Ez a vezeték két különböző fázist kötne össze (' + phaseOf(x) + ' és ' + phaseOf(y) + '), ez zárlat lenne.' + (net.bars.length ? ' A villás sínnel összekötött pontok is számítanak.' : '');
      if (rootOf(x) === rootOf(y)) return 'Ez a kötés kört zárna: a két pont más vezetéken' + (net.bars.length ? ' vagy villás sínen' : '') + ' már össze van kötve, ezért két úton kapna betápot.';
      return null;
    }
    if (wx !== wy) {
      var pair = [wx, wy].sort().join('|');
      if (pair === 'N|PE' && pen && isTerminal(x.dev) && isTerminal(y.dev)) return full || null;
      if (pen && (pair === 'N|PEN' || pair === 'PE|PEN')) return full || null;
      return The(x.pt.name) + ' és ' + the(y.pt.name) + ' nem köthető össze, mert különböző vezetők.' +
        (pair !== 'N|PE' ? '' : isBusbar(x.dev) || isBusbar(y.dev) ? (pen ? ' PEN betápnál is csak az N- és a PE-oldali kapocs vagy sín között mehet vezeték.' : ' Csak PEN betápnál, a szétválasztásnál lehet, az N- és a PE-oldali kapocs vagy sín között.') : (pen ? ' PEN betápnál is csak az N- és a PE-kapocs között mehet vezeték.' : ' Csak PEN betápnál, a szétválasztásnál lehet, az N- és a PE-kapocs között.'));
    }
    return x.id === y.id ? 'Egy készülék két pontját nem kell összekötni.' : full || null;
  }

  // Vezeték a hálózatba, ha lehet; eredmény: az akadály vagy null
  function join(net, p, w) {
    var no = wireProblem(net, p, w.a, w.b); if (no) return no;
    var x = nodeOf(net, w.a), y = nodeOf(net, w.b), rx = rootOf(x), ry = rootOf(y);
    [[x, w.a], [y, w.b]].forEach(function (z) { if (!isBusbar(z[0].dev)) return; net.taken[hole(z[1])] = w; if (!z[0].links.length) z[0].pt = ET.pointsOf(p, z[0].dev)[z[1].pt.slice(1) - 1]; }); // a sínt az első foglalt furata képviseli
    x.links.push({ to: y, wire: w }); y.links.push({ to: x, wire: w });
    if (rx !== ry) { ry.root = rx; rx.label = rx.label || ry.label; }
    net.wires.push(w);
    return null;
  }

  function isPhaseId(net, id) { return !!net.devs[id] && isPhase(net.devs[id]); }
  // Ugyanaz a forrás-e? Az együtt táplált fáziskapcsok közül bármelyik ugyanazt jelenti (ET.phaseSet)
  function sameSource(net, x, y, feeds) {
    x = x || null; y = y || null;
    return x === y || (isPhaseId(net, x) && isPhaseId(net, y) && (feeds[x] || null) === (feeds[y] || null));
  }

  // A fázisvezetékek bejárása a betáptól, vezetékenként egy lépéssel; minden pontot egyszer érint, ezért hurokban sem akad el.
  // feed: készülékenként a közvetlen forrás (több fázisnál a legkisebb számúé); phase: készülékenként a kör fázisa a vezeték szerint;
  // live: eljut-e hozzá a betáp; into: a készülék bejövő fázisvezetékei.
  // Villás sínnél a sáv minden készüléke attól kap betápot, amelyik a sávot táplálja; ha a sávhoz egy fogyasztó pontján át ér oda a vezeték
  // (pl. FI-ről az első kismegszakító alsó pontjára), akkor ennek a forrásától, mert a készüléken az áram nem megy át.
  // Ahová a betáp nem ér el, ott nincs villamos irány: a korábbi forrás (feeds) marad, ha vezeték köti hozzá, különben az oldalak döntenek.
  function trace(net, feeds) {
    var t = { feed: {}, phase: {}, live: {}, into: {} }, by = {}, queue = [], id, head;
    net.list.concat(net.lanes).forEach(function (n) { n.seen = null; n.via = null; });
    for (id in net.nodes.main) { var s = net.nodes.main[id]; if (s.phase) { s.seen = s.pt.wire; queue.push(s); } }
    function visit(n, ph) { n.seen = ph; queue.push(n); }
    for (head = 0; head < queue.length; head++) {
      var n = queue[head];
      if (n.mate && !n.mate.seen) visit(n.mate, n.seen);
      n.links.forEach(function (l) {
        var y = l.to; if (y.seen) return;
        y.via = n.bus || (y.bus && n.via && n.pt.side !== 'both') ? n.via : n.id;
        if (!y.bus) { (by[y.id] = by[y.id] || {})[n.seen] = y.via; if (l.wire) (t.into[y.id] = t.into[y.id] || []).push(l.wire); }
        visit(y, n.seen);
      });
    }
    var dead = [];
    for (id in net.devs) {
      var nodes = net.nodes[id], phases = Object.keys(nodes).map(function (k) { return nodes[k]; }).filter(function (x) { return x.phase; });
      if (net.devs[id].circuit && phases.length && !ET.is3P(net.devs[id]) && phases.some(function (x) { return x.links.length; })) t.phase[id] = phaseOf(phases[0]);
      if (by[id]) { t.live[id] = true; t.feed[id] = by[id][Object.keys(by[id]).sort()[0]]; }
      if (phases.some(function (x) { return !x.seen && x.links.length; })) dead.push({ id: id, phases: phases });
    }
    function below(from, id) { for (var k = 0; from && from !== 'main' && k < net.list.length; k++) { if (from === id) return true; from = t.feed[from]; } return from === id; }
    // A pont szomszédai: a vezetékek másik vége, sínnél a sáv minden pontja és az azokra kötött vezetékek másik vége
    function near(x) {
      var res = [], done = [x], todo = [x];
      for (var k = 0; k < todo.length; k++) todo[k].links.forEach(function (l) {
        if (done.indexOf(l.to) >= 0) return;
        done.push(l.to); if (!l.to.bus) res.push({ to: l.to, wire: k ? null : l.wire });
        if (l.to.bus || k) todo.push(l.to);
      });
      return res;
    }
    function each(d, fn) { d.phases.forEach(function (x) { if (!x.seen) near(x).forEach(function (l) { fn(x, l.to, l.wire); }); }); }
    [function (d, x, y) { return y.id === feeds[d.id]; }, function (d, x, y) { return isPhaseId(net, y.id) && isPhaseId(net, feeds[d.id]); }, function (d, x, y) { return x.input && y.output && !(isPhaseId(net, d.id) && isPhaseId(net, t.feed[y.id])); }].forEach(function (fits) {
      dead.forEach(function (d) { each(d, function (x, y) { if (!t.feed[d.id] && fits(d, x, y) && !below(y.id, d.id)) t.feed[d.id] = y.id; }); });
    });
    // a betáp nélküli pólusok bejövő vezetékei: ugyanattól a forrástól
    dead.forEach(function (d) {
      var from = t.feed[d.id]; if (!from) return;
      each(d, function (x, y, w) { if (w && (y.id === from || (isPhaseId(net, from) && isPhaseId(net, y.id) && t.feed[y.id] !== d.id))) (t.into[d.id] = t.into[d.id] || []).push(w); });
    });
    return t;
  }

  // A terv vezetékeinek bejárása. feed, phase, live: készülékazonosító szerint; bad: hibás vagy kört záró vezetékek az okukkal
  // (a connect ilyet nem enged, csak kézzel átírt fájlban fordulhat elő, megnyitáskor kimaradnak)
  ET.trace = function (p) {
    var net = network(p, p.wires), feeds = {};
    ET.allDevices(p).forEach(function (d) { feeds[d.id] = d.feed; });
    var t = trace(net, feeds);
    return { feed: t.feed, phase: t.phase, live: t.live, bad: net.bad };
  };

  // A tárolt betápok (feed) és a kiválasztott fázisok érvényesítése a vezetékeken; a tervet nem írja át.
  // Csak azoknak a készülékeknek a bejövő vezetékeit cseréli, amelyeknél a tárolt adat eltér a vezetékek szerintitől (régi terv, új készülék,
  // korábbi programváltozattal vagy kézzel átírt fájl), és azokét, amelyekre a to új forrást ad. Ha a kötés vezetékkel nem valósítható meg
  // (például L2 kör L1-re kötött 2P FI alatt), a tárolt adat marad, hogy a számítás és a hibajelzés ne változzon.
  // all: a még tárolt betáp nélküli készülékeket is beköti a helyük szerint.
  function plan(p, all, to) {
    var net = network(p, p.wires), feeds = {}, devs = ET.allDevices(p).filter(ET.takesFeed), three = p.meta.supply === '3F', sets = null, prefer = {};
    devs.forEach(function (d) { feeds[d.id] = d.feed === undefined ? undefined : ET.feedOf(p, d); });
    var t = trace(net, feeds), was = net.wires.map(wireKey).join();
    devs.forEach(function (d) {
      if (feeds[d.id] === undefined && (all || t.feed[d.id])) feeds[d.id] = t.feed[d.id] || ET.feedOf(p, d);
      if (to && d.id in to) feeds[d.id] = to[d.id];
    });
    function outs(id) {
      var ids = [id], list = [];
      if (isPhaseId(net, id)) { sets = sets || ET.phaseSets(p); ids = sets.filter(function (s) { return s.indexOf(net.devs[id]) >= 0; })[0].map(function (d) { return d.id; }); }
      ids.forEach(function (x) { for (var k in net.nodes[x]) if (net.nodes[x][k].phase) list.push(net.nodes[x][k]); });
      var out = list.filter(function (n) { return n.output; });
      return out.length ? out : list; // a levezető felső pontja átkötési hely
    }
    function single(d) { return d.circuit && !ET.is3P(d); }
    function wrongPhase(d) {
      var ph = t.phase[d.id];
      return three && single(d) && ph && ph !== d.circuit.phase && feeds[d.id] && outs(feeds[d.id]).some(function (n) { return phaseOf(n) === d.circuit.phase; });
    }
    var fix = devs.filter(function (d) { return feeds[d.id] !== undefined && ((to && d.id in to) || !sameSource(net, t.feed[d.id], feeds[d.id], feeds) || wrongPhase(d)); });
    if (!fix.length) return { net: net, feeds: feeds, t: t, fixed: false };

    // Melyik fázisra kerüljön, ami bármelyikre köthető? A kör a sajátjára, más készülék az utána következő első 1P köréére
    var circs = devs.filter(single);
    function ph(d) { return three ? d.circuit.phase : 'L1'; }
    circs.forEach(function (d) { prefer[d.id] = ph(d); });
    circs.forEach(function (d) { for (var x = feeds[d.id], k = 0; x && x !== 'main' && k < devs.length; k++, x = feeds[x]) prefer[x] = prefer[x] || ph(d); });

    var drop = {}; fix.forEach(function (d) { (t.into[d.id] || []).forEach(function (w) { drop[wireKey(w)] = true; }); });
    net = network(p, net.wires.filter(function (w) { return !drop[wireKey(w)]; }));
    fix.forEach(function (d) {
      if (!feeds[d.id]) return;
      var from = outs(feeds[d.id]), nodes = net.nodes[d.id];
      Object.keys(nodes).map(function (k) { return nodes[k]; }).filter(function (n) { return n.phase && n.input; }).forEach(function (n) {
        function rank(s) { var a = phaseOf(s), want = phaseOf(n); return a === (want || prefer[d.id]) ? 0 : want ? (a ? 9 : 1) : a === 'L1' ? 1 : 2; }
        from.map(function (s, i) { return { s: s, r: rank(s), i: i }; }).filter(function (x) { return x.r < 9; }).sort(function (x, y) { return x.r - y.r || x.i - y.i; })
          .some(function (x) { return !join(net, p, ordered({ dev: x.s.id, pt: x.s.pt.id }, { dev: n.id, pt: n.pt.id })); });
      });
    });
    net = network(p, net.wires); // rendezve
    return { net: net, feeds: feeds, t: trace(net, feeds), fixed: net.wires.map(wireKey).join() !== was };
  }
  function store(p, x) {
    p.wires = x.net.wires;
    ET.allDevices(p).forEach(function (d) { if (!ET.takesFeed(d)) { if (d.feed !== undefined) d.feed = null; } else if (x.feeds[d.id] !== undefined) d.feed = x.feeds[d.id]; });
  }
  // A betápok szerinti vezetékek a tervbe; to: { készülék azonosítója: új forrás }
  // Ismétlés: egy addig megvalósíthatatlan kötés egy másik megszűnésével lehetségessé válhat; így az újranyitás már nem változtat rajta.
  function wireFeeds(p, all, to) {
    for (var k = 0, x; k < 5; k++) { x = plan(p, all, k ? null : to); store(p, x); if (!x.fixed && (k || !to)) return; }
  }

  // Olyan változtatás, amelyben a vezetékek döntenek: a megszűnő pontok vezetékei eltűnnek, és amelyik készülék bekötése ettől változott,
  // annak a betápja és az 1P kör fázisa a vezetékekből adódik. Új vezetéket nem tesz be. Eredmény: hány vezeték szűnt meg.
  // x: state(p), ha már megvan.
  function state(p) {
    var net = network(p, p.wires), feeds = {}, t;
    ET.allDevices(p).filter(ET.takesFeed).forEach(function (d) { feeds[d.id] = d.feed === undefined ? undefined : ET.feedOf(p, d); });
    t = trace(net, feeds);
    for (var id in feeds) if (feeds[id] === undefined && t.feed[id]) feeds[id] = t.feed[id];
    return { net: net, feeds: feeds, t: t };
  }
  var inWireOp = false; // a változtatás közbeni ET.reflow ne számoljon külön
  function wireOp(p, change, x) {
    var outer = inWireOp; x = x || state(p); store(p, x);
    inWireOp = true; try { change(); } finally { inWireOp = outer; }
    var had = p.wires.length, net = network(p, p.wires), t = trace(net, x.feeds), feeds = {}, wish = {};
    p.wires = net.wires;
    var devs = ET.allDevices(p).filter(ET.takesFeed);
    // előbb a fáziskapcsok: ezek betápjától függ, hogy mi számít azonos forrásnak
    devs = devs.filter(isPhase).concat(devs.filter(function (d) { return !isPhase(d); }));
    devs.forEach(function (d) {
      var old = x.feeds[d.id], was = x.t.feed[d.id] || null, now = t.feed[d.id] || null; if (old === undefined && !now) return;
      var keep = old === null || old === 'main' || (old && net.devs[old]), ph = t.phase[d.id];
      // a vezetékkel nem megvalósítható, régi kötés megmarad, amíg a készülék vezetéket nem kap
      if (keep && old && !now && !was) wish[d.id] = true;
      else if (!keep || !(isPhase(d) ? now === was : sameSource(net, now, old, feeds))) old = now;
      d.feed = feeds[d.id] = old;
      if (ph && ph !== x.t.phase[d.id]) d.circuit.phase = p.meta.supply === '3F' ? ph : 'L1';
    });
    // a betáp nélküli részeken az irány a már új adatoktól is függhet: addig ismételve, amíg változik
    for (var k = 0, more = true; more && k < 5; k++) {
      more = false; t = trace(net, feeds);
      devs.forEach(function (d) { if (feeds[d.id] !== undefined && !wish[d.id] && !sameSource(net, t.feed[d.id], feeds[d.id], feeds)) { d.feed = feeds[d.id] = t.feed[d.id] || null; more = true; } });
    }
    ET.allDevices(p).forEach(function (d) { if (d.feed && !ET.takesFeed(d)) d.feed = null; });
    return had - net.wires.length;
  }

  // Két pont összekötése; a és b: { dev: készülék azonosítója vagy 'main', pt: pont azonosítója }, a sorrendjük mindegy.
  // more: { cs, by }, a vezeték további adatai (lásd p.wires). Eredmény: { ok: true } vagy { ok: false, error: az ok magyarul }; elutasításkor a terv nem változik.
  ET.connect = function (p, a, b, more) {
    var x = state(p), error = wireProblem(x.net, p, a, b);
    if (error) return { ok: false, error: error };
    wireOp(p, function () { p.wires = p.wires.concat(ordered(a, b, more)); }, x);
    return { ok: true };
  };
  // Mivel köthető össze az a pont? Pontonként ('készülék|pont' kulccsal): null = összeköthető, különben az ok
  ET.connectable = function (p, a) {
    var net = network(p, p.wires), res = {};
    net.list.forEach(function (n) { (isBusbar(n.dev) ? Object.keys(net.nodes[n.id]) : [n.pt.id]).forEach(function (pt) { res[n.id + '|' + pt] = wireProblem(net, p, a, { dev: n.id, pt: pt }); }); });
    return res;
  };
  // Vezeték levétele: disconnect(p, a, b) vagy disconnect(p, vezeték)
  ET.disconnect = function (p, a, b) {
    if (a && a.a) { b = a.b; a = a.a; }
    var x = state(p), key = a && b && wireKey(ordered(a, b));
    if (!key || !x.net.wires.some(function (w) { return wireKey(w) === key; })) return { ok: false, error: 'Ez a két pont nincs összekötve.' };
    wireOp(p, function () { p.wires = p.wires.filter(function (w) { return wireKey(w) !== key; }); }, x);
    return { ok: true };
  };

  // A kört védő összes FI (kombi önmagát is védi), a körhöz legközelebbi az első
  ET.rcdsOf = function (p, dev) {
    return [dev].concat(ET.upstream(p, dev)).filter(function (d) { return (d !== dev || d.type === 'kombi') && ET.typeOf(d).rcd; });
  };
  ET.rcdOf = function (p, dev) { return ET.rcdsOf(p, dev)[0] || null; };

  // dev: a kör, amelyhez az FI nevét kiírjuk
  ET.rcdName = function (p, rcd, dev) {
    if (!rcd) return '–';
    if (rcd.type === 'kombi') {
      if (!dev || dev === rcd) return 'saját (kombi)';
      return ET.circuits(p).filter(function (c) { return c.dev === rcd; })[0].no + '. kör (kombi)';
    }
    var list = ET.rcds(p), idx = list.indexOf(rcd);
    return 'FI ' + (idx + 1);
  };

  // A körlista FI oszlopa: a „nincs FI” és a „nincs bekötve” nem ugyanaz
  ET.protectionText = function (p, dev) {
    var rcd = ET.rcdOf(p, dev), open = !ET.feedOf(p, dev);
    return rcd ? ET.rcdName(p, rcd, dev) + (open ? ', nincs bekötve' : '') : open ? 'nincs bekötve' : 'nincs FI';
  };

  // A terv vezetékei a rajzhoz, irányítva. wires: [{ wire: a p.wires eleme, from, to: { dev, pt }, kind: a vezető, amelyet visz }];
  // from a betáphoz közelebbi vég (a nullánál és a PE-nél is), betáp nélküli résznél a tápláló készülék felőli. kind: 'L1' | 'L2' | 'L3' |
  // 'N' | 'PE' | 'PEN' | 'L' (ismeretlen fázis). Az N- és a PE-kapocs közti (PEN-t szétválasztó) vezeték azé a vezetőé, amelyik kapocshoz a betáptól odaér.
  // kinds: a bármelyik fázisra köthető (L) pontok tényleges fázisa a vezetékek szerint, 'készülék|pont' kulccsal.
  ET.wireMap = function (p) {
    var net = network(p, p.wires), done = [], list = [], kinds = {}, own = {}, queue;
    (p.wires || []).forEach(function (w) { if (w && w.a && w.b) own[wireKey(ordered(w.a, w.b))] = w; });
    net.list.concat(net.lanes).forEach(function (n) { n.seen = null; });
    function kindOf(x, y) {
      var a = x.pt.wire, b = y.pt.wire;
      return x.phase ? phaseOf(x) || 'L' : a === 'PEN' || b === 'PEN' ? 'PEN' : b;
    }
    function run(start) {
      queue = start.filter(function (n) { return !n.seen; }); queue.forEach(function (n) { n.seen = true; });
      for (var i = 0; i < queue.length; i++) {
        var n = queue[i];
        if (n.mate && !n.mate.seen) { n.mate.seen = true; queue.push(n.mate); }
        n.links.forEach(function (l) {
          if (!l.wire) { if (!l.to.seen) { l.to.seen = true; queue.push(l.to); } return; } // villás sín: nem vezeték
          if (done.indexOf(l.wire) >= 0) return;
          done.push(l.wire); list.push({ wire: own[wireKey(l.wire)], from: endAt(n, l.wire), to: endAt(l.to, l.wire), kind: kindOf(n, l.to) });
          if (!l.to.seen) { l.to.seen = true; queue.push(l.to); }
        });
      }
    }
    run(net.list.filter(function (n) { return n.id === 'main'; }));
    // ami nem éri el a betápot: a saját betáp nélküli készülék (előbb a kapcsok, aztán a több vezetékű pontok) felől
    function rank(n) { return (n.core ? 1e9 : 0) + (n.dev.feed ? 1e6 : 0) - (isTerminal(n.dev) ? 1e4 : 0) - n.links.length; }
    net.list.filter(function (n) { return n.dev && n.links.length; }).sort(function (a, b) { return rank(a) - rank(b); }).forEach(function (n) { if (!n.seen) run([n]); });
    net.list.forEach(function (n) { if (n.pt.wire === 'L' && phaseOf(n)) kinds[n.id + '|' + n.pt.id] = phaseOf(n); });
    return { wires: list, kinds: kinds };
  };

  // ---- Egy készülék áramútja (a rajz kiemeléséhez; semmilyen számítás nem épül rá) ----
  // Mi tartozik a készülékhez a betápig? A pontjaitól a betáp felé vezető vezetékek, pólusok, villák és gyűjtősínek. Amelyik készüléken az
  // út átmegy (vagy kapocs, levezető, ahol a vezeték továbbmegy), annak az N- és PE-útja is; más fázisa nem. Kör készülékénél, ha nincs saját N pontja, a
  // legközelebbi FI (kombi) kimenő nullája az első közös pontig is. Ahol a vezeték csak egy másik készülék kapcsán van átkötve, ott a pont az úté, a készülék nem.
  // Ami betápot ad tovább (FI, kapocs, kapcsoló), annál az általa táplált rész is; gyűjtősínnél csak a rákötött vezetékek és a másik végük.
  // Eredmény: null, ha nincs ilyen készülék; különben { wires: a p.wires sorszámai növekvőn, devs: { készülék vagy gyűjtősín azonosítója: true },
  // points: { 'készülék|pont': true, a betápnál 'main|pont' }, tines: { villás sín azonosítója: a villák sorszáma }, live: elér-e a betápig,
  // empty: nincs hozzá vezeték vagy villa }
  ET.pathOf = function (p, id) {
    var dev = typeof id === 'string' ? partOf(p, id) : null; if (!dev) return null;
    var net = network(p, p.wires), dict = function () { return Object.create(null); }, res = { wires: [], devs: dict(), points: dict(), tines: dict(), live: false, empty: true }, own = {}, up = [], kids = [], all = net.list.concat(net.lanes), todo = [], fed = [];
    all.forEach(function (n, i) { n.k = i; });
    (Array.isArray(p.wires) ? p.wires : []).forEach(function (w, i) { if (w && w.a && w.b) { var k = wireKey(ordered(w.a, w.b)); if (!(k in own)) own[k] = i; } });
    function nodesOf(x) { var list = [], o = net.nodes[x] || {}; for (var k in o) if (list.indexOf(o[k]) < 0) list.push(o[k]); return list; }
    function mark(n) { if (!n.bus && !isBusbar(n.dev)) res.points[n.id + '|' + n.pt.id] = true; }
    function use(n, l) { // az n pontból induló l kötés
      res.empty = false; mark(n); mark(l.to);
      if (l.wire) { var i = own[wireKey(l.wire)]; if (res.wires.indexOf(i) < 0) res.wires.push(i); [l.wire.a, l.wire.b].forEach(function (e) { res.points[e.dev + '|' + e.pt] = true; }); return; }
      var lane = n.bus ? n : l.to, pt = n.bus ? l.to : n, list = res.tines[lane.bar.id] = res.tines[lane.bar.id] || [];
      net.bars.forEach(function (b) { b.tines.forEach(function (t) { if (t.lane === lane && t.node === pt && t.state === 'on' && list.indexOf(t.i) < 0) list.push(t.i); }); });
    }
    function done() { res.wires.sort(function (a, b) { return a - b; }); for (var k in res.tines) res.tines[k].sort(function (a, b) { return a - b; }); return res; }

    // Fa a betáptól, utána a betápot el nem érő részeken a legfelső készüléküktől (mint az ET.wireMap); up: honnan érhető el a pont a legrövidebb úton
    function grow(start) {
      var q = start.filter(function (n) { return !up[n.k]; }); q.forEach(function (n) { up[n.k] = { root: true, main: n.id === 'main' }; });
      for (var i = 0; i < q.length; i++) {
        var n = q[i], a = n.k, main = up[a].main, next = function (y, link) { var b = y.k; if (up[b]) return; up[b] = { from: n, link: link, main: main }; (kids[a] = kids[a] || []).push(y); q.push(y); };
        if (n.mate) next(n.mate, null);
        n.links.forEach(function (l) { next(l.to, l); });
      }
    }
    grow(net.list.filter(function (n) { return n.id === 'main'; }));
    function rank(n) { return (n.core ? 1e9 : 0) + (n.dev.feed ? 1e6 : 0) - (isTerminal(n.dev) ? 1e4 : 0) - n.links.length; }
    net.list.filter(function (n) { return n.dev && n.links.length; }).sort(function (a, b) { return rank(a) - rank(b); }).forEach(function (n) { grow([n]); });

    res.devs[id] = true;
    if (isBusbar(dev)) {
      res.live = nodesOf(id).some(function (n) { return !!(up[n.k] || {}).main; });
      nodesOf(id).forEach(function (n) { n.links.forEach(function (l) { use(n, l); if (l.to.dev) res.devs[l.to.id] = true; }); });
      return done();
    }
    // Felfelé
    function pass(n) { // az út átmegy ezen a készüléken
      if (!n.dev || res.devs[n.id]) return;
      res.devs[n.id] = true;
      if (!isTerminal(n.dev)) nodesOf(n.id).forEach(function (x) { if (!x.phase && !x.core) todo.push(x); });
    }
    function climb(n) {
      for (var u; (u = up[n.k]) && !u.root; n = u.from) {
        if (fed[n.k]) return; fed[n.k] = true; // innen már végigjártuk
        if (u.link) use(u.from, u.link); else { mark(n); mark(u.from); pass(n); }
        if (u.from.dev && (!u.from.mate || (up[u.from.k].root && u.from.output))) pass(u.from); // betáp nélküli résznél a legfelső készülék is az úté
      }
    }
    nodesOf(id).forEach(function (n) { var u = up[n.k]; if (u && u.main) res.live = true; todo.push(n); });
    function drain() { while (todo.length) climb(todo.shift()); }
    drain();
    if (dev.circuit && !nodesOf(id).some(function (n) { return n.pt.wire === 'N' && (!n.core || n.links.length); })) {
      var fi = ET.rcdsOf(p, dev)[0];
      if (fi && res.devs[fi.id]) nodesOf(fi.id).forEach(function (n) {
        var u = up[n.k]; if (n.pt.wire !== 'N' || n.input || !u) return;
        n.links.forEach(function (l) { if (isTerminal(l.to.dev) && (up[l.to.k] || {}).link === l) { use(n, l); res.devs[l.to.id] = true; } });
      });
    }
    // Lefelé: a kapocs pontjától, más készüléknél a pólus túloldalától (betáp nélküli résznél a kimenő oldalától); ami a bejövő pontjáról van átkötve, azt nem ő táplálja
    var down = nodesOf(id).filter(function (n) { var u = up[n.k]; return u && (isTerminal(dev) || (n.mate && (u.root ? n.output : u.from === n.mate))); });
    for (var i = 0; i < down.length; i++) (kids[down[i].k] || []).forEach(function (y) {
      var l = up[y.k].link; if (y.id === id && !l && down[i].id === id && !isTerminal(dev)) return;
      if (l) use(down[i], l); else { mark(down[i]); mark(y); }
      if (y.dev) res.devs[y.id] = true;
      down.push(y);
    });
    return done();
  };

  // Mi honnan kap betápot (készülékenként egy kapcsolat, a rajz, a kötési lista és az FI-jelek alapja). links: { from: készülék azonosítója vagy 'main', to: készülék azonosítója, group: csoport kulcsa }.
  // Egy vezeték ahhoz az FI-hez (vagy kombihoz) tartozik, amelyik a forrás felől haladva a legközelebb védi; az FI saját
  // betápja ezért még az előtte lévő csoporté. groups: csak a használt csoportok; key: az FI azonosítója, 'main' = FI nélkül
  // a főbetápról, a főelosztó kapocs azonosítója (ET.sourceId) = FI nélkül a kapocsról (block: hányadik készlet), 'open' = FI nélkül, bekötetlen készülék felől; label: a csoport jele (FI-nél a száma, FI nélkül L); fi: FI vagy kombi csoportja; no: a sorrend, FI-nél a szín sorszáma (FI 1 = 0).
  // open: a bekötetlen készülékek. Aminek nem kell betáp (ET.takesFeed), az egyikben sem szerepel.
  ET.wires = function (p) {
    var fis = ET.rcds(p), kombis = ET.allDevices(p).filter(function (d) { return d.type === 'kombi'; }), blocks = ET.phaseSets(p).map(function (s) { return s[0].id; });
    var links = [], open = [], used = {}, groups = [];
    function use(key, g) { if (!used[key]) { used[key] = g; g.key = key; groups.push(g); } return key; }
    ET.allDevices(p).forEach(function (d) {
      var from = ET.feedOf(p, d), key, block;
      if (!ET.takesFeed(d)) return;
      if (!from) { open.push(d); return; }
      var up = ET.upstream(p, d), rcd = up.filter(function (x) { return ET.typeOf(x).rcd; })[0];
      if (rcd) {
        var fi = fis.indexOf(rcd), name = ET.rcdName(p, rcd, d);
        key = use(rcd.id, fi >= 0 ? { label: String(fi + 1), name: name, no: fi, fi: true } : { label: 'K' + parseInt(name, 10), name: name, no: fis.length + kombis.indexOf(rcd), fi: true });
      } else if ((block = up.filter(function (x) { return x.type === 'fokapocs'; })[0])) {
        var id = ET.sourceId(p, block.id), b = blocks.indexOf(id), many = blocks.length > 1, at = ET.find(p, id);
        key = use(id, { label: 'L', name: 'Főelosztó kapocsról' + (many ? ' (' + (at.r + 1) + '. sor, ' + (at.i + 1) + '.)' : '') + ', FI nélkül', no: b - blocks.length, block: b });
      } else if (!up.length || ET.feedOf(p, up[up.length - 1]) === 'main') key = use('main', { label: 'L', name: 'Főbetápról, FI nélkül', no: -1 - blocks.length });
      else key = use('open', { label: '?', name: 'Bekötetlen készülékről', no: 1e6 });
      links.push({ from: from, to: d.id, group: key });
    });
    groups.sort(function (a, b) { return a.no - b.no; });
    return { links: links, groups: groups, open: open };
  };

  // ---- Egyvonalas rajz ----
  // A terv ágai a betáptól a körökig, a tényleges kötések szerint. Egy csomópont: { dev: készülék (a betápnál null), phases: a hozzá érkező fázisok,
  // terms: a mögötte lévő kapcsok, kids: a mögötte lévő készülékek }. A készüléken átmenő fázis új csomópontot ad; ami csak tovább van fűzve
  // ugyanarról a pontról (levezető tetejéről az FI, kismegszakító aljáról a következő), az párhuzamosan, azonos ágon van.
  // Eredmény: { root, loose: a betáptól el nem ért részek csomópontjai, count: ezek készülékeinek száma }
  ET.oneLine = function (p) {
    var net = network(p, p.wires), devs = ET.allDevices(p), placed = {}, group = {}, seen = [], order = {};
    devs.forEach(function (d, i) { order[d.id] = i; });
    function branch(d) { return { dev: d, phases: [], terms: [], kids: [] }; }
    // egyforma feszültségű pontok bejárása; queue: [{ n: pont, g: a csomópont, amelyik mögött van, ph: fázis }]
    function flood(queue) {
      for (var i = 0; i < queue.length; i++) {
        var q = queue[i], n = q.n, g = q.g, d = n.dev; if (seen.indexOf(n) >= 0) continue;
        seen.push(n);
        if (d && isTerminal(d)) { if (g.terms.indexOf(d) < 0) g.terms.push(d); group[d.id] = group[d.id] || g; }
        else if (d && g.dev !== d) {
          var x = placed[d.id];
          if (!x) { x = placed[d.id] = branch(d); g.kids.push(x); group[d.id] = n.mate ? x : g; }
          if (q.ph && x.phases.indexOf(q.ph) < 0) x.phases.push(q.ph);
          if (n.mate) queue.push({ n: n.mate, g: x, ph: q.ph });
        }
        n.links.forEach(function (l) { queue.push({ n: l.to, g: g, ph: q.ph }); });
      }
    }
    function phaseNodes(id) { return Object.keys(net.nodes[id]).map(function (k) { return net.nodes[id][k]; }).filter(function (n) { return n.phase; }); }
    function enter(d, g) { // vezeték nélkül kerül a csomópont mögé
      var nodes = phaseNodes(d.id).filter(function (n) { return n.input || !n.mate; });
      flood(isTerminal(d) ? nodes.map(function (n) { return { n: n, g: g, ph: phaseOf(n) }; }) : (function () {
        var x = placed[d.id] = branch(d); g.kids.push(x); group[d.id] = nodes.some(function (n) { return n.mate; }) ? x : g;
        nodes.forEach(function (n) { seen.push(n); });
        return nodes.filter(function (n) { return n.mate; }).map(function (n) { return { n: n.mate, g: x, ph: phaseOf(n) }; });
      })());
    }
    function waiting() { return devs.filter(function (d) { return ET.takesFeed(d) && !group[d.id]; }); }
    var root = branch(null), loose = [], more = true;
    group.main = root;
    flood(phaseNodes('main').map(function (n) { return { n: n, g: root, ph: n.pt.wire }; }));
    // régi tervből maradt, vezetékkel meg nem valósítható forrás: a számítás is ezzel dolgozik
    while (more) more = waiting().some(function (d) { var f = ET.feedOf(p, d); if (!f || !group[f]) return false; enter(d, group[f]); return true; });
    // amihez a betáp nem jut el: előbb a kapcsok, aztán a forrás nélküli készülékek, hogy ami rajtuk lóg, mögéjük kerüljön
    var rest = waiting();
    [isTerminal, function (d) { return !ET.feedOf(p, d); }, function () { return true; }].forEach(function (first) {
      rest.forEach(function (d) { if (group[d.id] || !first(d)) return; var g = branch(null); enter(d, g); loose.push(g); });
    });
    // a nulla és a PE kapcsa a fáziséi mellé
    devs.forEach(function (d) { if (d.type !== 'fokapocs' || isPhase(d)) return; var f = devs.filter(function (x) { return isPhase(x) && group[x.id]; })[0]; (f ? group[f.id] : root).terms.push(d); });
    // sorrend: levezető, a kör nélküli végpontok, aztán a többi a szekrénybeli helye szerint
    function rank(x) { return x.dev.type === 'spd' ? 0 : !x.kids.length && !x.dev.circuit ? 1 : 2; }
    [root].concat(loose).forEach(function s(g) {
      g.phases.sort(); g.terms.sort(function (a, b) { return order[a.id] - order[b.id]; });
      g.kids.sort(function (a, b) { return rank(a) - rank(b) || order[a.dev.id] - order[b.dev.id]; }).forEach(s);
    });
    return { root: root, loose: loose, count: rest.length };
  };

  // ---- Nevek ----
  // A készülék neve üzenetekben és listákban; az egyforma, felirat nélküli készülékeknél a helye is
  ET.devName = function (p, d) {
    if (isBusbar(d)) return ET.BUSBARS[d.kind].name + ' ' + d.no + (ET.ownData(d).label ? ' · ' + ET.ownData(d).label : '');
    var own = ET.ownData(d).label, block = d.type === 'fokapocs', t = block ? ET.typeOf(d).bom(d.params) : ET.typeOf(d).name;
    if (d.circuit) return ET.circuits(p).filter(function (c) { return c.dev === d; })[0].no + '. kör' + (d.circuit.name ? ' · ' + d.circuit.name : '');
    if (d.type === 'fi') return 'FI ' + (ET.rcds(p).indexOf(d) + 1) + (own ? ' · ' + own : '');
    if (own) return own + ' (' + t + ')';
    var f = ET.find(p, d.id), same = ET.allDevices(p).filter(function (x) { return x.type === d.type && (!block || x.params.pole === d.params.pole); }).length > 1;
    return t + (same ? ' (' + (f.r + 1) + '. sor, ' + (f.i + 1) + '.)' : '');
  };
  // Csatlakozópont ({ dev, pt }) neve: „Betáp L”, „FI 1 alsó L”, „Főelosztó kapocs N”
  ET.pointName = function (p, e) {
    var x = ET.pointAt(p, e), d; if (!x) return '';
    if (e.dev === 'main') return 'Betáp ' + x.name;
    d = partOf(p, e.dev); if (isBusbar(d)) return ET.devName(p, d) + ', ' + e.pt.slice(1) + '. furat';
    if (x.side === 'cable') return ET.devName(p, d) + ', kábel ' + x.name;
    return ET.devName(p, d) + (d.type === 'fokapocs' ? '' : (x.side === 'both' ? ' ' : x.side === 'top' ? ' felső ' : ' alsó ') + x.name);
  };

  // ---- Bekötetlen pontok ----
  // Mit kell bekötni a felhasználó szabályai szerint? Kapocs: a betáp vezetője; levezető: L, PE és N; FI: a betáp (felső) oldalon minden fázis és az N;
  // kombi: a fázisok és az N, kismegszakító: csak a fázisok (either: a pólus bármelyik vége jó). A többi készülékre nincs szabály: ott csak az számít,
  // hogy kap-e betápot, a hiányzó N javaslat (tip). Ami vezetőt a betáp nem hoz (pl. L2 1 fázisnál), azt nem kérjük.
  function duties(net, p, d) {
    var spec = ET.pointSpec(d.type), has = {}, nodes = net.nodes[d.id];
    ET.supplyPoles(p.meta.supply, p.meta.earthing).forEach(function (w) { (w === 'PEN' ? ['N', 'PE'] : [w]).forEach(function (x) { has[x] = true; }); });
    var rule = spec.common ? 'all' : { spd: 'all', fi: 'in', kombi: 'any', mcb: 'phase' }[d.type] || 'none';
    return Object.keys(nodes).map(function (k) { return nodes[k]; }).filter(function (n) {
      return (n.pt.wire === 'L' || has[n.pt.wire]) && (rule === 'all' || n.pt.side === (spec.input || 'top')) && (rule !== 'phase' || n.phase);
    }).map(function (n) { return { node: n, either: rule !== 'all' && rule !== 'in', tip: rule === 'none' && !n.phase, free: rule === 'none' && n.phase }; });
  }
  // Készülékenként legfeljebb egy tétel, szerelési sorrendben (kapcsok, levezető, FI, többi, körök):
  // { dev, level: 'error' | 'warn' | 'tip', open: a hiányzó pontok, dead: vezetékkel ellátott pontok, amelyekhez a betáp mégsem jut el,
  //   linked: a dead pontokkal összekötött további pontok ({ dev, pt }), none: egyik kötelező pontja sincs bekötve,
  //   old: a korábbi változatból maradt, vezetékkel meg nem valósítható forrás, phase: a vezeték szerinti, a beállítottól eltérő fázis, at: ennek a pontja }
  // Egy betáp nélküli, összekötött rész egyszer szerepel, a betáphoz legközelebbi készülékénél.
  var GAP_ORDER = ['fokapocs', 'fosorkapocs', 'npeblokk', 'gyujtosin', 'spd', 'fi', '', 'kombi', 'mcb'];
  function rank(d) { var i = GAP_ORDER.indexOf(isBusbar(d) ? 'gyujtosin' : d.type); return i < 0 ? GAP_ORDER.indexOf('') : i; }
  ET.wiringGaps = function (p) {
    var net = network(p, p.wires), devs = ET.allDevices(p), feeds = {}, live = [], gaps = {}, i;
    devs.forEach(function (d) { feeds[d.id] = ET.feedOf(p, d); });
    var t = trace(net, feeds);
    function flood(start) {
      var part = start.slice(); part.forEach(function (n) { n.part = part; });
      for (var k = 0; k < part.length; k++) part[k].links.map(function (l) { return l.to; }).concat(part[k].mate || []).forEach(function (n) { if (!n.part) { n.part = part; part.push(n); } });
      return part;
    }
    function gap(d) { return gaps[d.id] = gaps[d.id] || { dev: d, level: 'tip', open: [], dead: [], linked: [], none: false }; }
    function raise(g, level) { if (level === 'error' || g.level === 'tip') g.level = level; }
    live = flood(net.list.filter(function (n) { return n.id === 'main'; }));
    devs.forEach(function (d) {
      var need = duties(net, p, d), must = need.filter(function (x) { return !x.tip && !x.free; }), wired = 0, g;
      function linked(x) { return x.node.links.length > 0 || (x.either && !!x.node.mate && x.node.mate.links.length > 0); }
      if (ET.takesFeed(d) && feeds[d.id] && !t.feed[d.id]) { g = gap(d); g.level = 'error'; g.old = feeds[d.id]; g.none = true; g.open = need.filter(function (x) { return x.node.phase; }).map(function (x) { return x.node.pt; }); return; }
      if (d.circuit && !ET.is3P(d) && p.meta.supply === '3F' && t.phase[d.id] && t.phase[d.id] !== d.circuit.phase) { g = gap(d); g.level = 'error'; g.phase = t.phase[d.id]; g.at = need[0].node.pt.id; }
      need.forEach(function (x) { x.node.duty = !x.tip && !x.free; });
      must.forEach(function (x) { if (linked(x)) wired++; else { g = gap(d); g.level = 'error'; g.open.push(x.node.pt); x.node.lack = true; } });
      if (g && must.length && !wired) g.none = true;
      if (must.length || !ET.takesFeed(d)) return;
      // szabály nélküli készülék: a betápja, és ha az megvan, az N
      var ph = need.filter(function (x) { return x.free; });
      if (!feeds[d.id] && !ph.some(function (x) { return x.node.links.length; })) { g = gap(d); g.level = 'error'; g.none = true; g.open = ph.map(function (x) { x.node.lack = true; return x.node.pt; }); }
      else need.forEach(function (x) { if (x.tip && !linked(x)) gap(d).open.push(x.node.pt); });
    });
    for (i = 0; i < net.list.length; i++) {
      var n = net.list[i]; if (n.part || !n.links.length) continue;
      var part = flood([n]).filter(function (x) { return x.dev; }); if (part.some(function (x) { return x.lack; })) continue; // a hiányzó pontnál már szerepel
      var ends = part.filter(function (x) { return x.links.length; });
      var root = ends.slice().sort(function (a, b) { return !!a.core - !!b.core || !isTerminal(a.dev) - !isTerminal(b.dev) || (a.phase ? !!feeds[a.id] - !!feeds[b.id] : 0) || rank(a.dev) - rank(b.dev) || !a.duty - !b.duty || devs.indexOf(a.dev) - devs.indexOf(b.dev); })[0], g = gap(root.dev);
      raise(g, ends.some(function (x) { return x.duty || x.phase || isBusbar(x.dev); }) ? 'error' : 'warn');
      if (g.dead.indexOf(root.pt) < 0) g.dead.push(root.pt);
      ends.forEach(function (x) { if (x.id !== root.id) g.linked.push({ dev: x.id, pt: x.pt.id }); });
    }
    return Object.keys(gaps).map(function (k) { return gaps[k]; }).sort(function (a, b) { return rank(a.dev) - rank(b.dev) || devs.indexOf(a.dev) - devs.indexOf(b.dev); });
  };
  function and(list) { return list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' és ' + list[list.length - 1]; }
  // „a felső L és PE, az alsó N”; kapocsnál oldal nélkül
  ET.pointList = function (pts) {
    return [['top', 'a felső '], ['bottom', 'az alsó '], ['both', '']].map(function (s) {
      var l = pts.filter(function (x) { return x.side === s[0]; }).map(function (x) { return x.name; }); if (!l.length) return '';
      return (s[1] || (/^[LN]/.test(l[0]) ? 'az ' : 'a ')) + and(l);
    }).filter(Boolean).join(', ');
  };
  // Miért nem valósítható meg a régi kötés vezetékkel? A két készülék pontjai közt az első akadály, vagy üres
  function oldReason(p, from, d) {
    var net = network(p, p.wires), why = '', b = net.nodes[d.id];
    for (var i in net.nodes[from]) for (var j in b) if (!why && net.nodes[from][i].phase && b[j].phase) why = wireProblem(net, p, { dev: from, pt: i }, { dev: d.id, pt: j }) || '';
    return why;
  }

  // Kötési lista, a felhasználó szerelési sorrendjében: betáp → kapcsok → levezető → FI → körök. Minden vezeték pontosan egyszer szerepel.
  // Eredmény: { sections: [{ kind, rcd, rows: [{ from, to: [{ dev, pt, cs: a vezeték keresztmetszete, ha meg van adva }], kind: a vezető, live: eljut-e a betápig }] }], bars, open }.
  // kind: 'terminals' = a kapcsokhoz és az előttük lévő készülékekhez; 'spd'; 'other' = más készülékek FI nélkül; 'fi' = az FI-k betápja;
  // 'busbars' = a gyűjtősínek betápja (az FI-ről táplált sín az FI szakaszában van);
  // 'rcd' = ami az rcd nevű FI vagy kombi alatt van (az FI üresen is szerepel); 'kombi' = a kombik; 'norcd' = kismegszakítók FI nélkül;
  // 'cores' = a körök elmenő kábelének N és PE ere, vezetőnként a körök sorrendjében.
  // Egy szakaszon belül az azonos pontból induló, azonos vezetőjű vezetékek egy sor.
  // bars: sínenként { bar, lanes: [{ label, kind, pts: [{ dev, pt, mod }] }], out: a kihagyott villák, free: ahol nincs alatta pont }; open: ET.wiringGaps, a javaslatok nélkül
  var KINDS = ['L', 'L1', 'L2', 'L3', 'PEN', 'N', 'PE'];
  ET.wiringList = function (p) {
    var map = ET.wireMap(p), devs = ET.allDevices(p), net = network(p, p.wires), list = [], by = {}, at = {}, before = [];
    function section(key, kind, rcd) { list.push(by[key] = { kind: kind, rcd: rcd || null, rows: [] }); }
    devs.forEach(function (d, i) { at[d.id] = i; if (isTerminal(d)) before = before.concat(d, ET.upstream(p, d)); });
    (p.busbars || []).forEach(function (b, i) { at[b.id] = devs.length + i; });
    ['terminals', 'busbars', 'spd', 'other', 'fi'].forEach(function (k) { section(k, k); });
    ET.rcds(p).forEach(function (f) { section(f.id, 'rcd', f); });
    section('kombi', 'kombi');
    devs.forEach(function (d) { if (d.type === 'kombi') section(d.id, 'rcd', d); });
    section('norcd', 'norcd'); section('cores', 'cores');
    var live = {}, queue = net.list.filter(function (n) { return n.id === 'main'; }); queue.forEach(function (n) { n.on = true; });
    for (var i = 0; i < queue.length; i++) { live[isBusbar(queue[i].dev) ? queue[i].id : queue[i].id + '|' + (queue[i].pt || {}).id] = true; queue[i].links.map(function (l) { return l.to; }).concat(queue[i].mate || []).forEach(function (n) { if (!n.on) { n.on = true; queue.push(n); } }); }
    map.wires.forEach(function (w) {
      var d = partOf(p, w.to.dev), src = partOf(p, w.from.dev), up = !isBusbar(d) && ET.upstream(p, d).filter(function (x) { return ET.typeOf(x).rcd; })[0];
      var s = by[ET.isCore(w.to) ? 'cores' : isBusbar(d) ? (src && by[src.id] ? src.id : 'busbars') : before.indexOf(d) >= 0 ? 'terminals' : d.type === 'spd' || d.type === 'fi' || d.type === 'kombi' ? d.type : up ? up.id : d.circuit ? 'norcd' : 'other'];
      var row = s.rows.filter(function (r) { return r.from.dev === w.from.dev && r.from.pt === w.from.pt && r.kind === w.kind; })[0];
      if (!row) s.rows.push(row = { from: w.from, to: [], kind: w.kind, live: !!(live[w.from.dev] || live[w.from.dev + '|' + w.from.pt]) });
      row.to.push(w.wire.cs ? { dev: w.to.dev, pt: w.to.pt, cs: w.wire.cs } : w.to);
    });
    list.forEach(function (s) {
      s.rows = s.rows.map(function (r, i) { r.to.sort(function (a, b) { return at[a.dev] - at[b.dev]; }); return { r: r, i: i }; })
        .sort(function (a, b) { return KINDS.indexOf(a.r.kind) - KINDS.indexOf(b.r.kind) || (s.kind === 'cores' ? at[a.r.to[0].dev] - at[b.r.to[0].dev] : 0) || a.i - b.i; }).map(function (x) { return x.r; });
    });
    return {
      sections: list.filter(function (s) { return s.rows.length || (s.rcd && s.rcd.type === 'fi'); }),
      bars: ET.barMap(p).map(function (b) {
        var lanes = ET.BARS[b.bar.kind].lanes.map(function (name, k) {
          var mine = b.tines.filter(function (t) { return t.lane === k; });
          return { label: (mine[0] || { label: name }).label, kind: (mine[0] || {}).kind || null, pts: mine.filter(function (t) { return t.state === 'on'; }).map(function (t) { return { dev: t.dev, pt: t.pt, mod: t.mod }; }) };
        });
        return { bar: b.bar, lanes: lanes.filter(function (l) { return l.pts.length; }), out: b.tines.filter(function (t) { return t.state === 'off' || t.state === 'bad'; }), free: b.tines.filter(function (t) { return t.state === 'free'; }).map(function (t) { return t.mod; }) };
      }),
      open: ET.wiringGaps(p).filter(function (g) { return g.level !== 'tip'; })
    };
  };

  // Kör árama (A); háromfázisú körnél fázisonként
  ET.currentOf = function (dev) {
    var c = dev.circuit || {}, P = num(c.power) * 1000;
    var cos = (ET.CIRCUIT_TYPES[c.ctype] || {}).cos || 1;
    if (!P) return 0;
    return ET.is3P(dev) ? P / (Math.sqrt(3) * 400 * cos) : P / (230 * cos);
  };

  ET.vdrop = function (dev) {
    var c = dev.circuit || {}, L = num(c.length), A = num(c.cs), I = ET.currentOf(dev);
    if (!L || !A || !I) return null;
    return ET.is3P(dev) ? (Math.sqrt(3) * L * I * RHO / A) / 400 * 100 : (2 * L * I * RHO / A) / 230 * 100;
  };

  function fmt(v, d) { return String(round(v, d === undefined ? 1 : d)).replace('.', ','); }
  ET.fmt = fmt;

  // A megadott körök összes árama fázisonként (A, egyidejűséggel)
  function sumPhases(p, circs) {
    var k = num(p.meta.simultaneity, 1) || 1, L = { L1: 0, L2: 0, L3: 0 };
    circs.forEach(function (c) {
      var I = ET.currentOf(c.dev) * k;
      if (ET.is3P(c.dev)) { L.L1 += I; L.L2 += I; L.L3 += I; }
      else if (p.meta.supply === '1F') L.L1 += I;
      else L[c.dev.circuit.phase in L ? c.dev.circuit.phase : 'L1'] += I;
    });
    return L;
  }

  // Az egész szekrény fázisterhelése; a bekötetlen körök is beleszámítanak, hogy a főbiztosító ne tűnjön kevésbé terheltnek
  ET.phaseLoads = function (p) { return sumPhases(p, ET.circuits(p)); };

  // Körök, amelyek a készüléken keresztül kapnak betápot (közvetlenül vagy más készüléken át), és ezek terhelése
  ET.circuitsUnder = function (p, dev) {
    var set = ET.phaseSet(p, dev);
    return ET.circuits(p).filter(function (c) { return ET.upstream(p, c.dev).some(function (d) { return set.indexOf(d) >= 0; }); });
  };
  ET.loadsUnder = function (p, dev) { return sumPhases(p, ET.circuitsUnder(p, dev)); };

  // ---- Ellenőrzés ----
  // Eredmény: issues = [{level: 'error'|'warn'|'tip', title, text, id: a készülék, pt: a pontja, items: közös jelzésnél a készülékek, quiet: a rajzon nem kap jelet}], passed = [szöveg]
  ET.analyze = function (p, settings) {
    var R = settings.rules, issues = [], passed = [];
    var supply = p.meta.supply, devs = ET.allDevices(p), circs = ET.circuits(p);
    function add(level, title, text, id) { issues.push({ level: level, title: title, text: text, id: id || null }); }
    function cname(c) { return c.no + '. kör' + (c.dev.circuit.name ? ' · ' + c.dev.circuit.name : ''); }

    // Helyfoglalás
    var M = p.cabinet.modules, total = M * p.cabinet.rows, free = 0, over = false;
    p.rows.forEach(function (row, r) {
      var used = ET.rowUsed(row);
      if (r >= p.cabinet.rows || used > M) { over = true; add('error', 'Kifogyott a modulhely', (r + 1) + '. sor: ' + used + ' modul van rajta, de csak ' + (r < p.cabinet.rows ? M : 0) + ' fér el.'); }
      free += Math.max(0, M - used) + row.filter(function (d) { return d.type === 'vakfedel'; }).reduce(function (s, d) { return s + ET.modulesOf(d); }, 0);
    });
    var resPct = total ? free / total * 100 : 0;
    if (!over) passed.push('Minden készülék elfér a szekrényben');
    if (resPct < R.reserve) add('warn', 'Kevés tartalékhely', free + ' modul szabad a ' + total + '-ből (' + fmt(resPct, 0) + ' %). Javasolt legalább ' + R.reserve + ' %.');
    else passed.push('Tartalékhely: ' + fmt(resPct, 0) + ' %');

    // Túlfeszültség-védelem, főkapcsoló
    if (!devs.some(function (d) { return d.type === 'spd'; })) add('warn', 'Nincs túlfeszültség-védelem', 'Az MSZ HD 60364-4-443 szerint a legtöbb esetben szükséges. Javasolt T1+T2 levezető a főkapcsoló után.');
    else passed.push('Túlfeszültség-védelem megvan');
    var fk = devs.filter(function (d) { return d.type === 'fokapcsolo'; })[0];
    if (!fk) add('tip', 'Nincs főkapcsoló', 'Javasolt egy főkapcsoló, amellyel az egész szekrény leválasztható.');
    else {
      passed.push('Főkapcsoló megvan');
      if (num(fk.params.In) < num(p.meta.mainFuse)) add('warn', 'Főkapcsoló kisebb a főbiztosítónál', 'Főkapcsoló ' + fk.params.In + ' A, főbiztosító ' + p.meta.mainFuse + ' A. A főkapcsoló legyen legalább akkora, mint a főbiztosító.', fk.id);
      if (supply === '3F' && (fk.params.poles === '1P' || fk.params.poles === '2P')) add('error', 'Főkapcsoló pólusszáma', '3 fázisú betáphoz 3P vagy 4P főkapcsoló kell.', fk.id);
    }

    // 1F betáp, de 3 fázisú készülék
    if (supply === '1F') devs.forEach(function (d) {
      if (ET.is3P(d) || (d.type === 'fi' && d.params.poles === '4P') || (d.type === 'fokapcsolo' && /3P|4P/.test(d.params.poles)) || (d.type === 'spd' && d.params.poles === '3P+N') || (d.type === 'fokapocs' && /L2|L3/.test(d.params.pole)))
        add('error', '3 fázisú készülék 1 fázisú betápnál', ET.typeOf(d).name + ': ' + ET.typeOf(d).bom(d.params) + '. Állítsd át, vagy módosítsd a betápot 3 fázisra.', d.id);
    });

    // Bekötetlen pontok (ET.wiringGaps), készülékenként egy jelzés. Amíg egyetlen vezeték sincs, egy összefoglaló jelzés szól az egészről,
    // és a bekötéstől függő ellenőrzések (FI-védelem, az FI-k körei) kimaradnak
    var gaps = ET.wiringGaps(p), open = gaps.filter(function (g) { return g.level === 'error'; }), HOW = ' A Szekrény fülön köthető be.';
    var blank = open.length > 0 && !(p.wires || []).length && devs.every(function (d) { return !ET.feedOf(p, d); });
    function first(g) { return (g.open[0] || g.dead[0] || { id: g.at }).id; }
    // Több készülék közös jelzése: items: [{ id, pt, name }]
    function together(level, title, text, list) {
      add(level, title, text, list[0].dev.id); var x = issues[issues.length - 1]; x.pt = first(list[0]);
      x.items = list.map(function (g) { return { id: g.dev.id, pt: first(g), name: ET.devName(p, g.dev) }; });
    }
    function through(n) { return n ? ' Rajta keresztül ' + n + ' kör kapna betápot.' : ''; }
    function bare(g) { return g.none && !g.old && !g.dead.length; }
    if (blank) add('error', 'Még nincs bekötve semmi', open.length + ' készülék vár bekötésre. A Szekrény fülön nyomd meg az egyik csatlakozópontot, utána a másikat. Az FI-védelmet a program a bekötés után ellenőrzi.');
    else {
      // az egyforma, teljesen bekötetlen kapcsok, illetve soronként a kismegszakítók egy jelzésben
      var bunch = [open.filter(function (g) { return g.dev.type === 'fokapocs' && !g.old; })].concat(p.rows.map(function (row) { return open.filter(function (g) { return g.dev.type === 'mcb' && bare(g) && row.indexOf(g.dev) >= 0; }); })), done = [];
      bunch.forEach(function (l, i) { if (l.length < (i ? 3 : 2)) bunch[i] = null; else done = done.concat(l); });
      gaps.forEach(function (g) {
        var d = g.dev, name = ET.devName(p, d), n = ET.circuitsUnder(p, d).length, text = '';
        for (var i = 0; i < bunch.length; i++) if (bunch[i] && bunch[i][0] === g) {
          if (i) together('error', i + '. sor: ' + bunch[i].length + ' kismegszakító nincs bekötve', 'Nem érkezik hozzájuk fázisvezeték.' + HOW, bunch[i]);
          else together('error', 'Főelosztó kapcsok: nincs bekötve a betáphoz ' + ET.pointList(bunch[0].map(function (x) { return x.open.concat(x.dead)[0]; })), 'A betáp vezetői nem érkeznek meg a kapcsokhoz.' + through(Math.max.apply(null, bunch[0].map(function (x) { return ET.circuitsUnder(p, x.dev).length; }))) + HOW, bunch[0]);
        }
        if (g.level === 'tip' || done.indexOf(g) >= 0) return;
        var circ = ET.typeOf(d).circuit, common = g.open.concat(g.dead).every(function (x) { return x.side === 'both'; }), rule = d.type === 'spd' || d.type === 'fi' || d.type === 'kombi' || d.type === 'mcb' || (common && d.type !== 'fokapocs');
        if (g.old) {
          var from = g.old === 'main' ? 'a betápról' : 'innen: ' + ET.devName(p, ET.find(p, g.old).dev), why = oldReason(p, g.old, d);
          add('error', name + ': a régi kötése vezetékkel nem valósítható meg', 'A terv korábbi változatában ' + from + ' kapott betápot, de ehhez nincs vezeték a rajzon.' + (why ? ' Az ok: ' + why : '') + ' A számítás még a régi kötéssel készült.' + (circ ? ' Válassz a fázisához illő forrást, és kösd be újra.' : ' Kösd be újra.'), d.id);
        } else if (g.phase) add('error', name + ': a vezetéke az ' + g.phase + ' fázisra köti, de ' + d.circuit.phase + ' van beállítva', 'A terv régi változatából maradt eltérés: a számítás az ' + d.circuit.phase + ' fázissal készült, a rajz viszont az ' + g.phase + '-et mutatja. A rajzon vedd le a vezetékét, és kösd a megfelelő fázisra' + (g.open.length ? '; még nincs bekötve ' + ET.pointList(g.open) : '') + '.', d.id);
        else {
          if (d.type === 'fokapocs') text = 'A betáp vezetője nem érkezik meg a kapocshoz.';
          else if (g.none) text = ET.takesFeed(d) ? 'Nem érkezik hozzá fázisvezeték.' : 'Nem érkezik hozzá vezeték.';
          else if (g.open.length) text = 'A többi szükséges pontja már be van kötve.';
          if (g.dead.length && d.type !== 'fokapocs') text = 'Be van kötve, de a betápig nem jut el: ' + ET.pointList(g.dead) + (g.linked.length ? '. Össze van kötve ezzel: ' + g.linked.slice(0, 3).map(function (e) { return ET.pointName(p, e); }).join(', ') + (g.linked.length > 3 ? ' és még ' + (g.linked.length - 3) + ' ponttal' : '') : '') + '.' + (g.none || !g.open.length ? '' : ' Más pontja nincs bekötve.');
          if (g.none || g.dead.length || g.open.some(function (x) { return x.wire.charAt(0) === 'L'; })) text += through(n);
          add(g.level, name + ': ' + (d.type === 'fokapocs' ? 'nincs bekötve a betáphoz' : g.open.length ? 'nincs bekötve' + (rule ? ' ' + ET.pointList(g.open) : '') : ET.pointList(g.dead) + ' nem jut el a betápig'), text + HOW, d.id);
        }
        issues[issues.length - 1].pt = first(g);
      });
      var noN = gaps.filter(function (g) { return g.level === 'tip'; });
      if (noN.length) together('tip', 'N nélkül: ' + noN.map(function (g) { return ET.devName(p, g.dev); }).join(', '), 'Ezekhez a készülékekhez csak fázis érkezik. Ha kell nekik nulla, a Szekrény fülön köthető be.', noN);
    }
    if (devs.length && !gaps.some(function (g) { return g.level !== 'tip'; })) passed.push('Minden készülék be van kötve');

    // Villás sínek: ami összeférhetetlen ponthoz érne, azt a villát a program kihagyja, de szól róla
    ET.barMap(p).forEach(function (b) {
      var bar = b.bar, name = ET.BARS[bar.kind].name + ' (' + (bar.row + 1) + '. sor ' + (bar.side === 'top' ? 'felül' : 'alul') + ')';
      b.tines.forEach(function (t) {
        if (t.state === 'bad') add(t.clash ? 'error' : 'warn', name + ': kihagyott villa', t.error + ' A program ezt a villát nem köti be; a valóságban le kell vágni, vagy a sínt, a készüléket kell áthelyezni.', t.dev);
      });
      if (bar.pos + bar.len > M) add('warn', name + ': túlnyúlik a soron', 'A sín a(z) ' + (bar.pos + bar.len) + '. modulig ér, a sor csak ' + M + ' modulos. Rövidítsd meg, vagy tedd máshová.');
      if (b.tines.filter(function (t) { return t.state === 'on'; }).length < 2) add('tip', name + ': nem köt össze semmit', 'A sín kevesebb mint két csatlakozóponthoz ér. Tedd át, vagy töröld.');
    });

    (p.busbars || []).forEach(function (b) {
      if (ET.busbarUsed(p, b.id)) return;
      add('tip', ET.devName(p, b) + ': nincs rajta vezeték', 'A Szekrény fülön köss rá vezetéket bármelyik furatába, vagy töröld, ha nem kell.', b.id); issues[issues.length - 1].pt = 'f1';
    });

    // A körök kábelének N és PE ere: a bekötésük nem kötelező. Csak akkor szól, ha a felhasználó már elkezdte bekötni őket, és néhány kimaradt
    var cores = ET.coreGaps(p);
    if (cores.wired && cores.open.length) {
      var lackOf = function (w) { var l = cores.open.filter(function (o) { return o.pts.some(function (x) { return x.wire === w; }); }); return l.length ? w + ': ' + l.map(function (o) { return o.no + '.'; }).join(', ') + ' kör' : ''; };
      add('tip', 'Kábelér nincs bekötve ' + cores.open.length + ' körnél', 'Néhány kör kábelének N vagy PE erét már bekötötted, ezek kimaradtak: ' + [lackOf('N'), lackOf('PE')].filter(Boolean).join('; ') + '. A Szekrény fülön, a „Körök N és PE” kapcsolóval látszanak.');
      issues[issues.length - 1].items = cores.open.map(function (o) { return { id: o.dev.id, pt: o.pts[0].id, name: ET.devName(p, o.dev) }; }); issues[issues.length - 1].quiet = true; // a rajzon nem kap külön jelet
    }

    // Egy szekrénybe egy főelosztó kapocs készlet való, vezetőnként egy kapoccsal; az eltérést nem tiltjuk, csak jelezzük
    var blocks = ET.terminalBlocks(p), twin = [], lack = ET.poles(supply).filter(function (x) {
      return !blocks.some(function (d) { return d.params.pole === x; }) && !devs.some(function (d) { return (ET.typeOf(d).carries || []).indexOf(x) >= 0; });
    });
    blocks.forEach(function (d, i) { if (blocks.some(function (x, j) { return j < i && x.params.pole === d.params.pole; })) twin.push(d); });
    function poleList(list) { return list.filter(function (x, i) { return list.indexOf(x) === i; }).join(', '); }
    if (twin.length) add('tip', 'Több azonos főelosztó kapocs: ' + poleList(twin.map(function (d) { return ET.poleName(d.params); })), 'A betáp vezetőnként egy főelosztó kapocsba érkezik. Ha a másikra nincs szükség, töröld, vagy állítsd át a vezetőjét.', twin[0].id);
    if (blocks.length && lack.length) add('tip', 'Hiányzó főelosztó kapocs: ' + poleList(lack.map(function (x) { return ET.poleName({ pole: x, ph: supply }); })), (supply === '3F' ? '3 fázisnál öt' : '1 fázisnál három') + ' kapocs kell, vezetőnként egy. A Szekrény fülön, a Továbbiak közül vehető fel.', blocks[0].id);

    // Körönkénti ellenőrzések
    var cableOk = true, vdOk = true, rcdOk = true;
    circs.forEach(function (c) {
      var d = c.dev, ci = d.circuit, ct = ET.CIRCUIT_TYPES[ci.ctype] || {}, In = num(d.params.In), cs = num(ci.cs);
      if (!ci.name) add('tip', c.no + '. kör: nincs megnevezés', 'Adj nevet a körnek, így a feliratcsík és a dokumentáció is érthetőbb lesz.', d.id);
      // kismegszakító vs. kábel
      if (cs && ET.IZ[cs]) {
        var iz = ET.IZ[cs][ET.is3P(d) ? 1 : 0];
        if (In > iz) { cableOk = false; add('error', cname(c) + ': kábel túl vékony', d.params.char + In + ' kismegszakító ' + fmt(cs) + ' mm² kábelen. A kábel terhelhetősége kb. ' + fmt(iz) + ' A (falban, védőcsőben). Legyen kisebb kismegszakító vagy vastagabb kábel.', d.id); }
        else if (R.maxMcb && R.maxMcb[cs] && In > num(R.maxMcb[cs])) { cableOk = false; add('warn', cname(c) + ': eltér a saját szabályodtól', fmt(cs) + ' mm²-hez legfeljebb ' + R.maxMcb[cs] + ' A-t állítottál be, itt ' + d.params.char + In + ' van.', d.id); }
      } else if (!cs) add('tip', cname(c) + ': nincs megadva kábel', 'Add meg a kábel keresztmetszetét, hogy ellenőrizni lehessen.', d.id);
      // terhelés vs. kismegszakító
      var I = ET.currentOf(d);
      if (I && I > In) add('warn', cname(c) + ': a terhelés nagyobb a kismegszakítónál', 'Számított áram ' + fmt(I) + ' A, kismegszakító ' + In + ' A.', d.id);
      // feszültségesés
      var vd = ET.vdrop(d), lim = ct.light ? R.vdropLight : R.vdropOther;
      if (vd !== null && vd > lim) { vdOk = false; add('warn', cname(c) + ': nagy feszültségesés', 'Feszültségesés ' + fmt(vd) + ' % (' + fmt(num(ci.length), 0) + ' m, ' + fmt(cs) + ' mm², ' + fmt(num(ci.power)) + ' kW). A határ ' + lim + ' %. Vastagabb kábel javasolt.', d.id); }
      // FI
      var rcds = ET.rcdsOf(p, d), rcd = rcds[0], has30 = rcds.some(function (f) { return num(f.params.idn) <= 30; });
      if (blank) rcdOk = false;
      else if (ct.rcd30 && !has30) { rcdOk = false; add('error', cname(c) + ': hiányzó 30 mA-es FI', ct.name + ' körnél kötelező a legfeljebb 30 mA-es áram-védőkapcsoló.', d.id); }
      else if (ct.light && !has30) { rcdOk = false; add('warn', cname(c) + ': világítás FI nélkül', 'Lakásban a világítási köröket is 30 mA-es FI-vel kell védeni (MSZ HD 60364-4-41).', d.id); }
      if (ct.ev && rcd && !(rcd.params.rtype === 'B' || ((rcd.params.rtype === 'A' || rcd.params.rtype === 'F') && ci.ev6))) { rcdOk = false; add('error', cname(c) + ': EV-töltő FI típusa', 'EV-töltőhöz B típusú FI kell, vagy A típus + 6 mA DC-hibaáram-érzékelés (ezt a kör adatainál jelöld, ha a töltőben megvan).', d.id); }
      if (rcd && rcd.params.rtype === 'AC') add('tip', cname(c) + ': AC típusú FI', 'Mai készülékeknél (inverteres, elektronikus) A típusú FI ajánlott.', rcd.id);
    });
    if (circs.length) {
      if (cableOk) passed.push('Kismegszakítók és kábelek összhangban');
      if (vdOk) passed.push('Feszültségesés a határon belül');
      if (rcdOk) passed.push('FI-védelem a szükséges köröknél megvan');
    }

    // FI-k terhelése, körök száma, fázisok
    var fiOk = true;
    ET.rcds(p).forEach(function (f, idx) {
      var under = ET.circuitsUnder(p, f), own = under.filter(function (c) { return ET.rcdOf(p, c.dev) === f; }); // own: ezeket ez az FI kapcsolja le
      var name = 'FI ' + (idx + 1);
      if (blank) { fiOk = false; return; }
      if (!under.length) { add('tip', name + ' alatt nincs kör', 'Ehhez az FI-relához nem tartozik kör. A Szekrény fülön kösd az FI alsó pontját a kismegszakítókhoz.', f.id); return; }
      if (own.length > R.maxPerFi) { fiOk = false; add('tip', name + ' alatt ' + own.length + ' kör van', 'Egy hiba az összes kört lekapcsolja. Érdemes több FI-re bontani (saját határ: ' + R.maxPerFi + ' kör).', f.id); }
      var ph = ET.loadsUnder(p, f);
      var maxI = Math.max(ph.L1, ph.L2, ph.L3);
      if (maxI > num(f.params.In)) { fiOk = false; add('warn', name + ' túlterhelt', 'Becsült terhelés egyidejűséggel ' + fmt(maxI) + ' A, az FI ' + f.params.In + ' A-es.', f.id); }
      if (f.params.poles === '2P' && supply === '3F') {
        var phs = {}; under.forEach(function (c) { phs[ET.is3P(c.dev) ? '3F' : c.dev.circuit.phase] = 1; });
        if (Object.keys(phs).length > 1 || phs['3F']) { fiOk = false; add('error', name + ': 2 pólusú FI több fázison', 'Egy 2P FI alatt csak egy fázis körei lehetnek. Használj 4P FI-t, vagy tedd azonos fázisra a köröket.', f.id); }
      }
    });
    if (ET.rcds(p).length && fiOk) passed.push('FI-k terhelése rendben');

    // Főbiztosító és fázisaszimmetria
    var L = ET.phaseLoads(p), maxL = Math.max(L.L1, L.L2, L.L3), fuse = num(p.meta.mainFuse);
    if (fuse && maxL > fuse) add('error', 'Főbiztosító túlterhelve', 'Becsült terhelés egyidejűséggel ' + fmt(maxL) + ' A (legterheltebb fázis), a főbiztosító ' + fuse + ' A. Csökkentsd az egyidejűségi tényezőt, ha reális, vagy nagyobb teljesítmény kell.');
    else if (fuse && maxL > fuse * 0.8) add('warn', 'Főbiztosító közel a határhoz', 'Becsült terhelés ' + fmt(maxL) + ' A, ez a ' + fuse + ' A-es főbiztosító ' + fmt(maxL / fuse * 100, 0) + ' %-a.');
    else if (fuse && circs.length) passed.push('Főbiztosító terhelése: ' + fmt(maxL) + ' / ' + fuse + ' A');
    if (supply === '3F' && maxL > 3) {
      var minL = Math.min(L.L1, L.L2, L.L3), asym = (maxL - minL) / maxL * 100;
      if (asym > R.asym) add('warn', 'Fázisaszimmetria', 'L1: ' + fmt(L.L1) + ' A, L2: ' + fmt(L.L2) + ' A, L3: ' + fmt(L.L3) + ' A (eltérés ' + fmt(asym, 0) + ' %). Tegyél át köröt a kevésbé terhelt fázisra.');
      else passed.push('Fázisok kiegyenlítettek');
    }

    var order = { error: 0, warn: 1, tip: 2 };
    issues.sort(function (a, b) { return order[a.level] - order[b.level]; });
    return {
      issues: issues, passed: passed,
      count: { error: issues.filter(function (i) { return i.level === 'error'; }).length, warn: issues.filter(function (i) { return i.level === 'warn'; }).length, tip: issues.filter(function (i) { return i.level === 'tip'; }).length },
      stats: { free: free, total: total, reservePct: resPct, phases: L, maxPhase: maxL }
    };
  };

  // Hibák egy adott készülékhez (a rajzon és a köröknél jelöléshez)
  ET.issuesByDevice = function (res) {
    var m = {};
    res.issues.forEach(function (i) { if (!i.quiet) (i.items || (i.id ? [i] : [])).forEach(function (x) { if (!m[x.id] || i.level === 'error') m[x.id] = i.level; }); });
    return m;
  };

  // ---- Anyagjegyzék ----
  // Összehasonlításhoz: a kis- és nagybetű, a szóközök és az elválasztó jelek nem számítanak
  function plain(s) { return String(s || '').toLowerCase().replace(/[\s,;·]+/g, ' ').trim(); }
  // Az árlista általános gyártó/cikkszám szövege ugyanarra a termékre szól-e, mint a készüléknél megadott adat
  function sameProduct(text, o) {
    text = ' ' + plain(text) + ' ';
    return [o.brand, o.article].every(function (x) { return text.indexOf(' ' + plain(x) + ' ') >= 0 || !plain(x); });
  }

  // Tétel kulcsa (key) az árlistában: gyártó és cikkszám nélkül a megnevezés, különben a három adat együtt.
  // Az utóbbinál, amíg nincs saját ára, a megnevezés ára érvényes (inherited), kivéve ha az más gyártmányhoz tartozik.
  // A közös megnevezésű tételnél (general, pl. főelosztó kapocs) ugyanígy a közös megnevezés ára és cikkszáma a tartalék.
  /* own: a befogadó program saját árai, elhagyható: { tétel kulcsa: { price: egy egység eladási ára (0: nincs), per: mennyi van egy egységben, name, unit, skip: nem kell hozzá anyag } }.
     Csak ahol nincs kézzel írt ár; a tételen host: ez a bejegyzés, az összeg egész egységekkel számol, mint az árajánlat. A tervbe és az árlistába nem kerül. */
  ET.bom = function (p, settings, own) {
    var items = Object.create(null), orderList = [];
    function add(name, qty, unit, group, dev) {
      if (!name || qty <= 0) return;
      var o = dev ? ET.ownData(dev) : {}, own = !!(o.brand || o.article);
      var key = own ? JSON.stringify([name, plain(o.brand), plain(o.article)]) : name;
      if (!items[key]) {
        items[key] = { key: key, name: name, qty: 0, unit: unit || 'db', group: group, own: own, brand: o.brand || '', code: o.article || '', general: dev && ET.typeOf(dev).general };
        // az azonos megnevezésű, de más gyártójú tételek egymás alá kerülnek
        var at = orderList.length;
        while (at > 0 && items[orderList[at - 1]].name !== name) at--;
        orderList.splice(at || orderList.length, 0, key);
      }
      items[key].qty += qty;
    }
    var devs = ET.allDevices(p).concat(ET.nightDevices ? ET.nightDevices(p) : []);
    var order = ['fokapocs', 'fosorkapocs', 'npeblokk', 'fokapcsolo', 'spd', 'fi', 'kombi', 'mcb'];
    devs.slice().sort(function (a, b) {
      var ia = order.indexOf(a.type), ib = order.indexOf(b.type);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || (a.type === 'fokapocs' ? (a.params.pole > b.params.pole) - (a.params.pole < b.params.pole) : 0);
    }).forEach(function (d) { add(ET.typeOf(d).bom(d.params), 1, 'db', 'Készülékek', d); });

    // Tartozékok
    var cab = p.cabinet, M = cab.modules, enc = cab.enclosure && ET.enclosure(cab.enclosure);
    var autoArt = {};
    if (enc) { add(enc.name, 1, 'db', 'Tartozékok'); autoArt[enc.name] = enc.ref; }
    else add('Elosztószekrény ' + cab.rows + '×' + M + ' modul, ' + String(cab.mount).toLowerCase() + ', ' + cab.ip, 1, 'db', 'Tartozékok');
    if (ET.nightCase) add(ET.nightCase(p), 1, 'db', 'Tartozékok'); // js/home-night.js
    var circs = ET.circuits(p).length;
    // Kézzel felvett gyűjtősín: furatszámonként egy tétel; abból a fajtából az automatikus ilyenkor nem kell
    var inside = ET.ownBars ? ET.ownBars(p) : []; // js/board-wire.js
    ET.BUSBAR_ORDER.forEach(function (kind) {
      var mine = (p.busbars || []).filter(function (b) { return b.kind === kind; });
      mine.filter(function (b) { return inside.indexOf(b) < 0; }).sort(function (a, b) { return b.holes - a.holes; }).forEach(function (b) { add(ET.BUSBARS[kind].bom + ', ' + b.holes + ' furat', 1, 'db', 'Tartozékok'); });
      if (!mine.length && (!enc || !enc.terminals)) add(kind + ' sín (sorkapocs)', 1, 'db', 'Tartozékok');
    });
    // Automatikus fésűs sín soronként, ha legalább két kismegszakító vagy FI van benne. Nem kell oda, ahová a felhasználó villás sínt tett,
    // és ahol a készülékek vezetékkel vannak bekötve. A csak fázissal bekötött terv a régi mód (a vezetékei megnyitáskor, maguktól készültek): ott a becslés marad.
    var combs = 0, bars = p.bars || [], wired = {}, manual = bars.length > 0;
    (p.wires || []).forEach(function (w) { if (ET.isCoreWire(w)) return; [w.a, w.b].forEach(function (e) { wired[e.dev] = true; if (e.pt.charAt(0) === 'b') wired[e.dev + '|b'] = true; if (/(N|PE)$/.test(e.pt) || ET.findBusbar(p, e.dev)) manual = true; }); });
    p.rows.forEach(function (row, r) {
      if (bars.some(function (b) { return b.row === r; })) return;
      var list = row.filter(function (d) { return d.type === 'mcb' || d.type === 'fi'; });
      if (manual) list = list.filter(function (d) { return !wired[d.type === 'fi' ? d.id + '|b' : d.id]; }); // az FI akkor kész, ha tovább is van kötve
      if (list.length >= 2) combs++;
    });
    add('Fésűs sín ' + (p.meta.supply === '3F' ? '3P+N' : '1P+N') + ', ' + M + ' modul', combs, 'db', 'Tartozékok');
    ET.BAR_ORDER.forEach(function (k) {
      var lens = (p.bars || []).filter(function (b) { return b.kind === k; }).map(function (b) { return b.len; }), name = ET.BARS[k].bom;
      if (!lens.length) return;
      var sum = lens.reduce(function (s, x) { return s + x; }, 0), sticks = [];
      add(name, sum, 'modul', 'Tartozékok');
      // a szálszám csak akkor kerül ki, ha a legkevesebb elvileg szükséges szálból ki is vághatók a darabok
      lens.sort(function (a, b) { return b - a; }).forEach(function (x) { for (var i = 0; sticks[i] + x > ET.BAR_LENGTH; i++); sticks[i] = (sticks[i] || 0) + x; });
      items[name].detail = lens.length + ' db: ' + lens.join(' + ') + ' modul' + (sticks.length === Math.ceil(sum / ET.BAR_LENGTH) ? '; ' + sticks.length + ' db ' + ET.BAR_LENGTH + ' modulos szálból kivágható' : '');
    });
    var blank = 0, homeItems = ET.homeBom ? ET.homeBom(p) : [];
    p.rows.forEach(function (row, r) {
      if (r < cab.rows) blank += Math.max(0, M - ET.rowUsed(row));
      row.forEach(function (d) { if (d.type === 'vakfedel' && !ET.makerOf(d)) blank += ET.modulesOf(d); });
    });
    add('Vakfedél', blank, 'modul', 'Tartozékok');
    devs.forEach(function (d) { if (d.type === 'vakfedel' && ET.makerOf(d)) add('Vakfedél', ET.modulesOf(d), 'modul', 'Tartozékok', d); });
    add('Feliratcsík és jelölőanyag', 1, 'klt', 'Tartozékok');
    homeItems.forEach(function (x) { add(x.name, x.qty, x.unit, 'Lakás'); items[x.name].detail = x.detail; if (x.general) items[x.name].general = x.general; }); // js/home-bom.js

    var prices = settings.prices || {};
    var arts = settings.articles || {};
    var list = orderList.map(function (k) {
      var it = items[k], general = arts[it.name] || arts[it.general], common = num(prices[it.name], 0) || num(prices[it.general], 0);
      it.price = num(prices[k], 0) || (it.own && it.general ? num(prices[JSON.stringify([it.general, plain(it.brand), plain(it.code)])], 0) : 0);
      it.article = it.own ? [it.brand, it.code].filter(Boolean).join(' ') : general || autoArt[k] || '';
      if (it.own && (!general || sameProduct(general, { brand: it.brand, article: it.code }))) {
        if (general) it.article = general;
        if (!it.price) { it.price = common; it.inherited = !!it.price; }
      } else if (!it.own && !it.price) it.price = common;
      it.total = it.price * it.qty;
      if (!it.price && own && own[k]) { it.host = own[k]; if (it.host.price > 0 && !it.host.skip) { it.price = it.host.price / it.host.per; it.total = Math.ceil(it.qty / it.host.per - 1e-9) * it.host.price; } }
      return it;
    });
    var labor = (p.labor || []).map(function (l) {
      var qty = l.auto === 'circuits' ? circs : l.auto === 'one' ? 1 : num(l.qty, 0);
      if (l.auto === 'circuits' || l.auto === 'one') qty = l.qtyOverride !== undefined && l.qtyOverride !== null && l.qtyOverride !== '' ? num(l.qtyOverride) : qty;
      return { id: l.id, name: l.name, unit: l.unit, qty: qty, price: num(l.price), total: qty * num(l.price), auto: l.auto };
    });
    var mat = list.reduce(function (s, i) { return s + i.total; }, 0);
    var lab = labor.reduce(function (s, i) { return s + i.total; }, 0);
    var net = mat + lab, vat = num(settings.vat, 0), vatAmt = Math.round(net * vat / 100);
    var out = { items: list, labor: labor, totals: { material: mat, labor: lab, net: net, vat: vat, vatAmount: vatAmt, gross: net + vatAmt }, missingPrices: list.filter(function (i) { return !i.price; }).length };
    if (p.home && ET.homeBomNotes) { var notes = ET.homeBomNotes(p); if (notes.lacks.length) out.lacks = notes.lacks; if (notes.info.length) out.info = notes.info; } // csak a berajzolt szerelvényeknél: ami hiányzik, és ami csak tájékoztató
    return out;
  };

  ET.money = function (v) {
    return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0Ft';
  };

  // Excel-barát CSV (pontosvessző, UTF-8 BOM, magyar Excel így helyesen nyitja meg)
  ET.bomCsv = function (p, settings, own) {
    var b = ET.bom(p, settings, own);
    // Képletnek látszó szöveg elé aposztróf kerül, hogy a táblázatkezelő ne futtassa le (a számok maradnak)
    function cell(v) { v = String(v === undefined || v === null ? '' : v); if (/^[=+\-@\t\r]/.test(v) && !/^-?\d+(,\d+)?$/.test(v)) v = "'" + v; return /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    function n(v) { return String(Math.round(v * 100) / 100).replace('.', ','); }
    var net = b.totals.vat ? ['Nettó egységár', 'Nettó összesen'] : ['Egységár', 'Összesen']; // alanyi adómentesnél nincs nettó és bruttó
    var rows = [['Elosztószekrény anyagjegyzék'], ['Megrendelő', p.meta.customer], ['Cím', p.meta.address], ['Dátum', p.meta.date], [],
      ['Csoport', 'Megnevezés', 'Gyártó / cikkszám', 'Mennyiség', 'Egység', net[0] + ' (Ft)', net[1] + ' (Ft)']];
    b.items.forEach(function (i) { rows.push([i.group, i.name + (i.detail ? ' (' + i.detail + ')' : ''), i.article, n(i.qty), i.unit, n(i.price), n(i.total)]); });
    b.labor.forEach(function (i) { rows.push(['Munkadíj', i.name, '', n(i.qty), i.unit, n(i.price), n(i.total)]); });
    (b.lacks || []).forEach(function (x) { rows.push(['Hiányzik', x]); }); (b.info || []).forEach(function (x) { rows.push(['Tájékoztató', x]); });
    rows.push([]);
    rows.push(['', 'Anyag összesen', '', '', '', '', n(b.totals.material)]);
    rows.push(['', 'Munkadíj összesen', '', '', '', '', n(b.totals.labor)]);
    rows.push(['', net[1], '', '', '', '', n(b.totals.net)]);
    rows.push(['', b.totals.vat ? 'ÁFA ' + b.totals.vat + ' %' : 'Alanyi adómentes', '', '', '', '', n(b.totals.vatAmount)]);
    rows.push(['', 'Bruttó végösszeg', '', '', '', '', n(b.totals.gross)]);
    return '\ufeff' + rows.map(function (r) { return r.map(cell).join(';'); }).join('\r\n');
  };
})(typeof window !== 'undefined' ? window : globalThis);
