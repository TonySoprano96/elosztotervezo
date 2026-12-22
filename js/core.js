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
    if (type === 'fokapcsolo' && supply === '3F') dev.params.poles = '4P';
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
  ET.reflow = function (p, change) {
    var before = p.rows.map(function (row) { return isOver(p, row); });
    function store(pack) { p.rows.forEach(function (row, r) { arrange(row, p.cabinet.modules, pack && pack[r]).forEach(function (x, i) { row[i].pos = x; }); }); }
    store(); change(); store(before);
    return p.rows.map(function (row, r) { return r; }).filter(function (r) { return isOver(p, p.rows[r]) && !before[r]; });
  };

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
  function npeOnly(d) { return d.type === 'npeblokk' || (d.type === 'fokapocs' && !isPhase(d)); }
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

  // A kapocs vezetőjének átállítása. Ha már nem fázist visz, akkor ami innen kapott betápot, „nincs bekötve” lesz (unwired).
  ET.setPole = function (p, id, pole) {
    var f = ET.find(p, id), was = f && isPhase(f.dev), fed = [];
    if (!f || f.dev.type !== 'fokapocs') return FAIL;
    f.dev.params.pole = pole;
    if (!isPhase(f.dev)) {
      fed = ET.allDevices(p).filter(function (d) { return ET.feedOf(p, d) === id; });
      fed.concat(f.dev).forEach(function (d) { d.feed = null; });
    } else if (!was) { delete f.dev.feed; f.dev.feed = ET.feedOf(p, f.dev); }
    return { ok: true, dev: f.dev, unwired: fed };
  };

  // Új azonosító a megadottból; ugyanabból a tervből mindig ugyanaz
  function freeId(p, base) { var id = base, n = 0; while (ET.find(p, id)) id = base + '-' + (++n); return id; }

  // A kapcsok a betáphoz igazítva, betápváltáskor; csak ET.reflow-n belül hívható.
  // 3F: minden L kapocs mellé L2 és L3 kerül. 1F: az L2 és az L3 megszűnik, kivéve ha olyan saját adata van, ami az elsőnek nincs meg.
  function matchTerminals(p) {
    ET.phaseSets(p).forEach(function (set) {
      var first = set[0], prev = first, own = ET.ownData(first);
      if (p.meta.supply === '3F') {
        ['L1', 'L2', 'L3'].forEach(function (pole) {
          var d = set.filter(function (x) { return x.params.pole === pole; })[0], f = ET.find(p, prev.id);
          if (!d) {
            d = { id: freeId(p, first.id + '-' + pole), type: 'fokapocs', params: Object.assign(clone(first.params), { pole: pole }), feed: first.feed };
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
        ET.allDevices(p).forEach(function (x) { if (x.feed === d.id) x.feed = first.id; });
        row.splice(f.i, 1);
        // a közvetlenül mögötte álló kapcsok visszazárnak, a többi készülék a helyén marad
        for (var j = f.i; row[j] && row[j].type === 'fokapocs' && row[j].pos === end; j++) { end += ET.modulesOf(row[j]); row[j].pos -= m; }
      });
    });
  }

  // Betáp váltása 1F és 3F között. over: azok a sorok, amelyek az új kapcsok miatt teltek túl (készülék nem vész el)
  ET.setSupply = function (p, supply) {
    var over = ET.reflow(p, function () {
      var change = p.meta.supply !== supply;
      p.meta.supply = supply;
      if (change) matchTerminals(p);
      syncTerminals(p);
      if (supply === '1F') ET.allDevices(p).forEach(function (d) { if (d.circuit) d.circuit.phase = 'L1'; });
    });
    return { ok: true, over: over };
  };

  // meta.earthing: hogyan érkezik a betáp: 'PEN' = közös vezetőn, 'N+PE' = már szétválasztva. Csak tárolt adat, ellenőrzés nem épül rá.
  // v: 2 = a szélességek a felhasználó táblázata szerint. A korábbi (v: 1) tervet az ET.normalize alakítja át.
  ET.newProject = function (settings, tpl) {
    var p = {
      v: 2, id: uid(), created: Date.now(), updated: Date.now(),
      meta: { customer: '', address: '', date: today(), supply: '1F', earthing: 'N+PE', mainFuse: 32, simultaneity: 0.7, note: '' },
      cabinet: { rows: 2, modules: 12, mount: 'Falon kívüli', ip: 'IP40' },
      rows: [[], []],
      labor: (settings.labor || []).map(function (l) { return { id: uid(), name: l.name, unit: l.unit, price: l.price, qty: 1, auto: l.auto || null }; })
    };
    if (tpl) {
      Object.assign(p.meta, clone(tpl.meta));
      p.cabinet = clone(tpl.cabinet);
      p.rows = withIds(tpl.rows);
      while (p.rows.length < p.cabinet.rows) p.rows.push([]);
      syncTerminals(p);
      ET.reflow(p, function () {});
      storeFeeds(p);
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
    if (old) p.v = base.v;
    while (p.rows.length < p.cabinet.rows) p.rows.push([]);
    syncTerminals(p); // előbb a szélesség, utána a helyek
    ET.reflow(p, function () {});
    storeFeeds(p);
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
  // Egy adat (params) átírása: a szélesség követi, ha nincs kézzel átállítva; a kör fázisa a pólusszámot követi
  ET.setParam = function (p, id, key, v) {
    var f = ET.find(p, id), d = f && f.dev; if (!d) return FAIL;
    ET.reflow(p, function () {
      var m = ET.defaultModules(d);
      d.params[key] = v;
      if (d.kept && ET.defaultModules(d) !== m) { delete d.width; delete d.kept; }
    });
    if (key === 'poles' && d.circuit) d.circuit.phase = ET.is3P(d) ? '3F' : d.circuit.phase === '3F' ? 'L1' : d.circuit.phase;
    return { ok: true, dev: d };
  };

  // ---- Készülékek mozgatása, másolása, törlése ----
  // Mindegyik { ok: true, dev } vagy { ok: false } eredményt ad; ha nem sikerül, a terv változatlan marad.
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
  // A betápja a derivedFeed szabálya szerint adódik (kör: a balra eső FI; FI: a főelosztó kapocs), és rögtön el is tárolódik.
  ET.addDevice = function (p, dev, afterId) {
    var f = afterId ? ET.find(p, afterId) : null, m = ET.modulesOf(dev), r = 0, gap = null, packed = null;
    if (f && ET.fits(p, f.r, dev)) {
      packed = insertAfter(p, f, dev);
      dev.feed = ET.feedOf(p, dev);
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
    dev.feed = ET.feedOf(p, dev);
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
    return { ok: true, dev: f.dev };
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
    return { ok: true, dev: f.dev };
  };

  // Másolat közvetlenül az eredeti mellé, új azonosítóval; packed: lásd addDevice
  ET.duplicateDevice = function (p, id) {
    var f = ET.find(p, id);
    if (!f || !ET.fits(p, f.r, f.dev)) return FAIL;
    var copy = clone(f.dev);
    copy.id = freeId(p, uid());
    return { packed: insertAfter(p, f, copy), ok: true, dev: copy };
  };

  // Amelyik készülék közvetlenül innen kapott betápot, az „nincs bekötve” lesz (unwired), nem kerül át máshová
  ET.removeDevice = function (p, id) {
    var f = ET.find(p, id); if (!f) return FAIL;
    var fed = ET.allDevices(p).filter(function (d) { return d !== f.dev && ET.feedOf(p, d) === id; });
    ET.reflow(p, function () { p.rows[f.r].splice(f.i, 1); }); // a többi a helyén marad
    fed.forEach(function (d) { d.feed = null; });
    return { ok: true, dev: f.dev, unwired: fed };
  };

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
  // dev.feed: egy másik készülék azonosítója, 'main' = főbetáp, null = nincs bekötve.
  // Ha nincs feed mező (régi terv, sablon, még el nem helyezett készülék), a betáp a régi szabályból adódik:
  // kör adatainál választott FI, vagy „auto” = a sorban balra eső legközelebbi FI; az FI és a kombi a főelosztó kapocsról
  // kap betápot, ha van a tervben (több közül az elsőről), különben a főbetápról; az új fázis kapocs ahhoz a készlethez
  // csatlakozik, amelyikből ez a fázis hiányzik. Megnyitáskor és hozzáadáskor
  // ez el is tárolódik (storeFeeds, addDevice); onnantól csak a feed számít, a circuit.rcd nem.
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

  // A forrás és az előtte lévők betápját is eltárolja. Így akitől más készülék betápot kap, annak a kötése
  // nem függ a helyétől, ezért későbbi mozgatás sem hozhat létre önmagába visszatérő kötést.
  function fixFeeds(p, dev) { [dev].concat(ET.upstream(p, dev)).forEach(function (d) { d.feed = ET.feedOf(p, d); }); }

  // Miért nem adhat betápot az adott forrás? null, ha adhat; source: készülék azonosítója vagy 'main'
  ET.sourceProblem = function (p, source) {
    if (source === 'main') return null;
    var s = ET.find(p, source);
    if (!s) return 'A betápot adó készülék nem található.';
    return s.dev.type === 'vakfedel' ? 'Vakfedélről nem lehet betápot adni.' : ET.takesFeed(s.dev) ? null : 'A nulla és a PE kapocs nem forrás. A betápot a fázis kapcsáról add.';
  };

  // Bekötés; source: készülék azonosítója, 'main' vagy null. Eredmény: { ok: true, dev } vagy { ok: false, reason }
  // A fázis kapcsa a készletével együtt kap betápot, és forrásként is a készletet jelenti.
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
      fixFeeds(p, s.dev);
    }
    set.forEach(function (d) { d.feed = source; });
    return { ok: true, dev: f.dev };
  };

  // Megnyitáskor és sablonból induláskor minden készülék kötését eltárolja: a régi tervekét a régi szabály szerint,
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

  // A kirajzolandó vezetékek. links: { from: készülék azonosítója vagy 'main', to: készülék azonosítója, group: csoport kulcsa }.
  // Egy vezeték ahhoz az FI-hez (vagy kombihoz) tartozik, amelyik a forrás felől haladva a legközelebb védi; az FI saját
  // betápja ezért még az előtte lévő csoporté. groups: csak a használt csoportok; key: az FI azonosítója, 'main' = FI nélkül
  // a főbetápról, a főelosztó kapocs azonosítója (ET.sourceId) = FI nélkül a kapocsról (block: hányadik készlet), 'open' = FI nélkül, bekötetlen készülék felől; label: a vezetékre írt jel; no: a sorrend, FI-nél a szín sorszáma (FI 1 = 0).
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
        key = use(rcd.id, fi >= 0 ? { label: String(fi + 1), name: name, no: fi } : { label: 'K' + parseInt(name, 10), name: name, no: fis.length + kombis.indexOf(rcd) });
      } else if ((block = up.filter(function (x) { return x.type === 'fokapocs'; })[0])) {
        var id = ET.sourceId(p, block.id), b = blocks.indexOf(id), many = blocks.length > 1, at = ET.find(p, id);
        key = use(id, { label: 'E' + (many ? b + 1 : ''), name: 'Főelosztó kapocsról' + (many ? ' (' + (at.r + 1) + '. sor, ' + (at.i + 1) + '.)' : '') + ', FI nélkül', no: b - blocks.length, block: b });
      } else if (!up.length || ET.feedOf(p, up[up.length - 1]) === 'main') key = use('main', { label: 'B', name: 'Főbetápról, FI nélkül', no: -1 - blocks.length });
      else key = use('open', { label: '?', name: 'Bekötetlen készülékről', no: 1e6 });
      links.push({ from: from, to: d.id, group: key });
    });
    groups.sort(function (a, b) { return a.no - b.no; });
    return { links: links, groups: groups, open: open };
  };

  // Kötési lista: a rajz vezetékei (ET.wires) szakaszokba rendezve; a vakfedélen, a nulla és a PE kapcsán kívül minden készülék pontosan egyszer szerepel.
  // Szakaszok (kind): supply = nem kör készülékek FI nélkül; rcd = ami az FI-hez (rcd) vagy a kombihoz tartozik, az FI üresen is szerepel;
  // kombi = saját magukat védő körök; norcd = bekötött körök FI nélkül; loose = bekötetlen készülékről; open = nincs bekötve.
  // Sorok: { dev, from: készülék azonosítója, 'main' vagy null, label: a rajzon látható jel, group: a vezeték csoportja,
  // live: a kötéseken felfelé haladva eljut-e a főbetápig }.
  ET.wiringList = function (p) {
    var w = ET.wires(p), groups = {}, links = {}, list = [], byKind = {};
    function section(kind, rcd, label) { var s = { kind: kind, rcd: rcd || null, label: label || '', rows: [] }; list.push(s); byKind[rcd ? rcd.id : kind] = s; }
    w.groups.forEach(function (g) { groups[g.key] = g; });
    w.links.forEach(function (l) { links[l.to] = l; });
    section('supply');
    ET.rcds(p).forEach(function (f, i) { section('rcd', f, String(i + 1)); });
    section('kombi');
    w.groups.forEach(function (g) { var f = ET.find(p, g.key); if (f && f.dev.type === 'kombi') section('rcd', f.dev, g.label); });
    ['norcd', 'loose', 'open'].forEach(function (k) { section(k); });
    ET.allDevices(p).forEach(function (d) {
      if (!ET.takesFeed(d)) return;
      var l = links[d.id], g = l ? groups[l.group] : null, up = ET.upstream(p, d);
      var key = !l ? 'open' : l.group === 'open' ? 'loose' : d.type === 'kombi' ? 'kombi' : ET.typeOf(ET.find(p, l.group) ? ET.find(p, l.group).dev : {}).rcd ? l.group : d.circuit ? 'norcd' : 'supply';
      byKind[key].rows.push({ dev: d, from: l ? l.from : null, label: g ? g.label : '✕', group: g, live: ET.feedOf(p, up[up.length - 1] || d) === 'main' });
    });
    return list.filter(function (s) { return s.rows.length || (s.rcd && s.rcd.type === 'fi'); });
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
  // Eredmény: issues = [{level: 'error'|'warn'|'tip', title, text, id}], passed = [szöveg]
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

    // Bekötetlen készülékek; a fázis kapcsai készletenként egyszer
    var fis = ET.rcds(p), open = devs.filter(function (d) { return ET.takesFeed(d) && !ET.feedOf(p, d) && ET.sourceId(p, d.id) === d.id; });
    open.forEach(function (d) {
      var c = circs.filter(function (x) { return x.dev === d; })[0], n = ET.circuitsUnder(p, d).length;
      add('error', (c ? cname(c) : d.type === 'fi' ? 'FI ' + (fis.indexOf(d) + 1) : ET.typeOf(d).name) + ': nincs bekötve',
        'Nincs megadva, honnan kap betápot.' + (n ? ' Rajta keresztül ' + n + ' kör kapna betápot.' : '') + ' A készülék adatainál vagy a Szekrény fülön, Kötés módban adható meg.', d.id);
    });
    if (devs.length && !open.length) passed.push('Minden készülék be van kötve');

    // Egy szekrénybe egy főelosztó kapocs készlet való, vezetőnként egy kapoccsal; az eltérést nem tiltjuk, csak jelezzük
    var blocks = ET.terminalBlocks(p), twin = [], lack = ET.poles(supply).filter(function (x) {
      return !blocks.some(function (d) { return d.params.pole === x; }) && !devs.some(function (d) { return (ET.typeOf(d).carries || []).indexOf(x) >= 0; });
    });
    blocks.forEach(function (d, i) { if (blocks.some(function (x, j) { return j < i && x.params.pole === d.params.pole; })) twin.push(d); });
    function poleList(list) { return list.filter(function (x, i) { return list.indexOf(x) === i; }).join(', '); }
    if (twin.length) add('tip', 'Több azonos főelosztó kapocs: ' + poleList(twin.map(function (d) { return ET.poleName(d.params); })), 'A betáp vezetőnként egy főelosztó kapocsba érkezik. Ha a másikra nincs szükség, töröld, vagy állítsd át a vezetőjét. Az újonnan felvett FI-relék az elsőről kapnak betápot.', twin[0].id);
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
      if (ct.rcd30 && !has30) { rcdOk = false; add('error', cname(c) + ': hiányzó 30 mA-es FI', ct.name + ' körnél kötelező a legfeljebb 30 mA-es áram-védőkapcsoló.', d.id); }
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
      if (!under.length) { add('tip', name + ' alatt nincs kör', 'Ehhez az FI-relához nem tartozik kör. Az FI-től jobbra, ugyanabba a sorba felvett új kör automatikusan alá kerül, a meglévő körök pedig a kör adatainál vagy Kötés módban köthetők át.', f.id); return; }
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
    res.issues.forEach(function (i) { if (i.id && (!m[i.id] || i.level === 'error')) m[i.id] = i.level; });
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
  ET.bom = function (p, settings) {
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
    var devs = ET.allDevices(p);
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
    var circs = ET.circuits(p).length;
    if (!enc || !enc.terminals) {
      add('N sín (sorkapocs)', 1, 'db', 'Tartozékok');
      add('PE sín (sorkapocs)', 1, 'db', 'Tartozékok');
    }
    var combs = 0;
    p.rows.forEach(function (row) { if (row.filter(function (d) { return d.type === 'mcb' || d.type === 'fi'; }).length >= 2) combs++; });
    add('Fésűs sín ' + (p.meta.supply === '3F' ? '3P+N' : '1P+N') + ', ' + M + ' modul', combs, 'db', 'Tartozékok');
    var blank = 0;
    p.rows.forEach(function (row, r) {
      if (r < cab.rows) blank += Math.max(0, M - ET.rowUsed(row));
      row.forEach(function (d) { if (d.type === 'vakfedel' && !ET.makerOf(d)) blank += ET.modulesOf(d); });
    });
    add('Vakfedél', blank, 'modul', 'Tartozékok');
    devs.forEach(function (d) { if (d.type === 'vakfedel' && ET.makerOf(d)) add('Vakfedél', ET.modulesOf(d), 'modul', 'Tartozékok', d); });
    add('Feliratcsík és jelölőanyag', 1, 'klt', 'Tartozékok');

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
    return { items: list, labor: labor, totals: { material: mat, labor: lab, net: net, vat: vat, vatAmount: vatAmt, gross: net + vatAmt }, missingPrices: list.filter(function (i) { return !i.price; }).length };
  };

  ET.money = function (v) {
    return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0Ft';
  };

  // Excel-barát CSV (pontosvessző, UTF-8 BOM, magyar Excel így helyesen nyitja meg)
  ET.bomCsv = function (p, settings) {
    var b = ET.bom(p, settings);
    // Képletnek látszó szöveg elé aposztróf kerül, hogy a táblázatkezelő ne futtassa le (a számok maradnak)
    function cell(v) { v = String(v === undefined || v === null ? '' : v); if (/^[=+\-@\t\r]/.test(v) && !/^-?\d+(,\d+)?$/.test(v)) v = "'" + v; return /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    function n(v) { return String(Math.round(v * 100) / 100).replace('.', ','); }
    var rows = [['Elosztószekrény anyagjegyzék'], ['Megrendelő', p.meta.customer], ['Cím', p.meta.address], ['Dátum', p.meta.date], [],
      ['Csoport', 'Megnevezés', 'Gyártó / cikkszám', 'Mennyiség', 'Egység', 'Nettó egységár (Ft)', 'Nettó összesen (Ft)']];
    b.items.forEach(function (i) { rows.push([i.group, i.name, i.article, n(i.qty), i.unit, n(i.price), n(i.total)]); });
    b.labor.forEach(function (i) { rows.push(['Munkadíj', i.name, '', n(i.qty), i.unit, n(i.price), n(i.total)]); });
    rows.push([]);
    rows.push(['', 'Anyag összesen', '', '', '', '', n(b.totals.material)]);
    rows.push(['', 'Munkadíj összesen', '', '', '', '', n(b.totals.labor)]);
    rows.push(['', 'Nettó összesen', '', '', '', '', n(b.totals.net)]);
    rows.push(['', b.totals.vat ? 'ÁFA ' + b.totals.vat + ' %' : 'Alanyi adómentes', '', '', '', '', n(b.totals.vatAmount)]);
    rows.push(['', 'Bruttó végösszeg', '', '', '', '', n(b.totals.gross)]);
    return '\ufeff' + rows.map(function (r) { return r.map(cell).join(';'); }).join('\r\n');
  };
})(typeof window !== 'undefined' ? window : globalThis);
