/* Lakástervező – kötődobozok kézi ér-összekötése. Nincs képernyőkezelés.
 *
 * A fizikai csőhálózat és az elektromos kötés külön adat. Kötést kizárólag a
 * felhasználó hoz létre; a modul nem következtet L/N/PE/K szerepre a darabszámból.
 *
 * home fitting (kind: 'doboz').joins = [['pipeId|coreKey', ...], ...]
 * pipe.cores = { coreKey: szerep } – csak felhasználó által megadott szerep.
 * coreKey a csőben ténylegesen megadott wires adatokból képzett 'cs:index'.
 * Ha nincs megadva vezetéklista, az érkiosztás ismeretlen, nem generálódik.
 */
(function (root) {
  'use strict';
  var ET = root.ET;

  function fittings(home) { return home && Array.isArray(home.fittings) ? home.fittings : []; }
  function pipes(home) { return home && Array.isArray(home.pipes) ? home.pipes : []; }
  function fitting(home, id) { return fittings(home).filter(function (f) { return f.id === id; })[0] || null; }
  function pipe(home, id) { return pipes(home).filter(function (c) { return c.id === id; })[0] || null; }
  function text(v) { return typeof v === 'string' ? v : ''; }
  function key(pipeId, coreKey) { return text(pipeId) + '|' + text(coreKey); }
  function parseEnd(end) { var i = text(end).indexOf('|'); return i > 0 && i < end.length - 1 ? { pipe: end.slice(0, i), core: end.slice(i + 1) } : null; }

  // A dobozhoz csatlakozó csövek és az explicit vezetékszám alapján azonosítható erek.
  // Nem használ körből számolt wireOffer-t: az csak javaslat, nem tényleges bekötés.
  ET.boxCoreEnds = function (home, boxId) {
    var out = [];
    pipes(home).filter(function (c) { return c.a === boxId || c.b === boxId; }).forEach(function (c) {
      (Array.isArray(c.wires) ? c.wires : []).forEach(function (w) {
        if (!w || !Number.isInteger(w.n) || w.n < 1 || typeof w.cs !== 'number') return;
        for (var i = 0; i < w.n; i++) out.push({ end: key(c.id, String(w.cs) + ':' + i), pipe: c.id, cs: w.cs, index: i, role: c.cores && c.cores[String(w.cs) + ':' + i] || null });
      });
    });
    return out;
  };

  ET.boxJoins = function (home, boxId) {
    var f = fitting(home, boxId);
    return f && Array.isArray(f.joins) ? f.joins : [];
  };

  function normalizeJoins(list) {
    var used = Object.create(null), out = [];
    (Array.isArray(list) ? list : []).forEach(function (join) {
      if (!Array.isArray(join)) return;
      var ends = join.filter(function (e) { return typeof e === 'string' && parseEnd(e) && !used[e]; });
      ends.forEach(function (e) { used[e] = true; });
      if (ends.length > 1) out.push(ends);
    });
    return out;
  }

  // Két ér összekötése; ha már egy kötésben vannak, azt bővíti/egyesíti.
  // Mindkét érnek a kiválasztott dobozhoz csatlakozó cső végén kell lennie.
  ET.joinBoxCores = function (home, boxId, endA, endB) {
    var f = fitting(home, boxId), a = parseEnd(endA), b = parseEnd(endB);
    if (!f || f.kind !== 'doboz' || !a || !b || endA === endB) return false;
    function valid(e) {
      var c = pipe(home, e.pipe);
      return !!c && (c.a === boxId || c.b === boxId) && ET.boxCoreEnds(home, boxId).some(function (x) { return x.end === key(e.pipe, e.core); });
    }
    if (!valid(a) || !valid(b)) return false;
    var list = normalizeJoins(f.joins), x = null, y = null;
    list.forEach(function (q) { if (q.indexOf(endA) >= 0) x = q; if (q.indexOf(endB) >= 0) y = q; });
    if (x && x === y) return false;
    f.joins = normalizeJoins(list.filter(function (q) { return q !== x && q !== y; }).concat([(x || [endA]).concat(y || [endB])]));
    return true;
  };

  ET.splitBoxCore = function (home, boxId, end) {
    var f = fitting(home, boxId); if (!f || !Array.isArray(f.joins)) return false;
    var found = f.joins.some(function (q) { return q.indexOf(end) >= 0; });
    if (!found) return false;
    f.joins = normalizeJoins(f.joins.map(function (q) { return q.filter(function (e) { return e !== end; }); }));
    if (!f.joins.length) delete f.joins;
    return true;
  };

  ET.dropBoxJoin = function (home, boxId, index) {
    var f = fitting(home, boxId); if (!f || !Array.isArray(f.joins) || !f.joins[index]) return false;
    f.joins = normalizeJoins(f.joins.filter(function (_, i) { return i !== index; }));
    if (!f.joins.length) delete f.joins;
    return true;
  };

  // Ér szerepének kézi megadása. null/üres: a korábbi megnevezés törlése.
  ET.setPipeCoreRole = function (home, pipeId, coreKey, role) {
    var c = pipe(home, pipeId);
    if (!c || !text(coreKey) || role !== null && typeof role !== 'string') return false;
    var roles = Object.assign({}, c.cores || {});
    if ((roles[coreKey] || null) === (role || null)) return false;
    if (role) roles[coreKey] = role; else delete roles[coreKey];
    if (Object.keys(roles).length) c.cores = roles; else delete c.cores;
    return true;
  };


  // Az explicit kötéseket hálózatként adja vissza. Egy csoporton belül minden ér
  // ugyanahhoz az elektromos csomóponthoz tartozik; külön csoport között nincs kapcsolat.
  // Nem talál ki kötést, és nem következtet a csőben futó erek funkciójára.
  ET.boxJoinNetwork = function (home) {
    var nodes = Object.create(null), groups = [], issues = [];
    fittings(home).forEach(function (f) {
      if (f.kind !== 'doboz' || !Array.isArray(f.joins)) return;
      var valid = Object.create(null);
      ET.boxCoreEnds(home, f.id).forEach(function (x) { valid[x.end] = x; });
      normalizeJoins(f.joins).forEach(function (join, i) {
        var group = { box: f.id, index: i, ends: [], roles: Object.create(null) };
        join.forEach(function (end) {
          if (!valid[end]) { issues.push({ code: 'ervenytelen-er', box: f.id, end: end }); return; }
          if (nodes[end]) issues.push({ code: 'tobbszor-kotott-er', box: f.id, end: end, other: nodes[end] });
          nodes[end] = group;
          group.ends.push(end);
          var role = valid[end].role;
          if (role) (group.roles[role] = group.roles[role] || []).push(end);
        });
        if (group.ends.length > 1) groups.push(group);
      });
    });
    return { groups: groups, nodes: nodes, issues: issues };
  };

  ET.boxCoreConnected = function (home, endA, endB) {
    if (typeof endA !== 'string' || typeof endB !== 'string') return false;
    var network = ET.boxJoinNetwork(home), a = network.nodes[endA], b = network.nodes[endB];
    return !!a && a === b;
  };

  // Egy megadott ér fizikai csőszakaszainak bejárása kizárólag explicit dobozkötéseken át.
  // Nem feltételez automatikus folytonosságot kapcsolóknál, szerelvényeknél vagy ismeretlen kötéseknél.
  ET.traceBoxWire = function (home, pipeId, coreKey) {
    var start = pipe(home, pipeId), seen = Object.create(null), queue = [], segments = [], transitions = [];
    if (!start || !ET.boxCoreEnds(home, start.a).concat(ET.boxCoreEnds(home, start.b)).some(function (x) { return x.pipe === pipeId && x.end === key(pipeId, coreKey); })) return { segments: [], transitions: [], issues: [{ code: 'ervenytelen-kezdo-er', pipe: pipeId, core: coreKey }] };
    queue.push({ pipe: pipeId, core: coreKey });
    while (queue.length) {
      var item = queue.shift(), c = pipe(home, item.pipe), token = key(item.pipe, item.core);
      if (!c || seen[token]) continue; seen[token] = true; segments.push({ pipe: item.pipe, core: item.core });
      [c.a, c.b].forEach(function (node) {
        var f = fitting(home, node); if (!f || f.kind !== 'doboz') return;
        var ends = ET.boxCoreEnds(home, node), joined = null;
        (Array.isArray(f.joins) ? f.joins : []).forEach(function (group) { if (group.indexOf(token) >= 0) joined = group; });
        if (!joined) return;
        joined.forEach(function (end) {
          if (end === token) return; var parsed = parseEnd(end), other = parsed && pipe(home, parsed.pipe);
          if (!parsed || !other || !ends.some(function (x) { return x.end === end; })) return;
          transitions.push({ box: node, from: token, to: end }); if (!seen[end]) queue.push({ pipe: parsed.pipe, core: parsed.core });
        });
      });
    }
    return { segments: segments, transitions: transitions, issues: [] };
  };

  // Cső vagy ér törlése után futtatható: csak a már nem létező végeket takarítja.
  ET.keepBoxJoins = function (home) {
    var n = 0;
    fittings(home).forEach(function (f) {
      if (!Array.isArray(f.joins)) return;
      var before = JSON.stringify(f.joins), valid = Object.create(null);
      ET.boxCoreEnds(home, f.id).forEach(function (x) { valid[x.end] = true; });
      f.joins = normalizeJoins(f.joins.map(function (q) { return q.filter(function (e) { return !!valid[e]; }); }));
      if (!f.joins.length) delete f.joins;
      if (before !== JSON.stringify(f.joins || [])) n++;
    });
    return n;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
