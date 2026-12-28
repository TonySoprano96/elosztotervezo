/* Lakástervező – megjelölt helyek a padlón, képernyő nélkül (tests/home.test.js): kád, zuhany, WC és bármi más, ami alatt az aljzatban nem mehet cső
   (Szilveszter, 2026-12-28: „a fürdőszobánál nem mindegy, hogy hol vannak a vizes dolgok”). Nem szerelvény: nincs köre, magassága, vezetéke.
   Az adat a js/home.js fejlécében: p.home.zones. Az automatikus csövezés (js/home-star.js) kikerüli, 3D-ben a js/home3d.js rajzolja, a kézi csőnél a Teendők szól. A felülete: js/home-zone-ui.js. */
(function (root) {
  'use strict';
  var ET = root.ET, uid = ET.util.uid;
  ET.ZONES = { kad: { name: 'Kád' }, zuhany: { name: 'Zuhany' }, wc: { name: 'WC' }, egyeb: { name: 'Más tiltott hely', short: 'Más' } };
  ET.ZONE_MIN = 100; // ennél keskenyebb rajzolt hely elcsúszott koppintás, mm

  function whole(v, min) { v = typeof v === 'number' && isFinite(v) ? Math.round(v) || 0 : null; return v !== null && v >= min ? v : null; }
  ET.zones = function (home) { return home && home.zones || []; };
  ET.zoneById = function (home, id) { return ET.zones(home).filter(function (z) { return z.id === id; })[0] || null; };
  ET.zoneName = function (z) { return z.name || ET.ZONES[z.kind].name; };

  // A terv megnyitásakor: aminek nincs szobája vagy mérete, az kimarad; az ismeretlen fajta neve megmarad
  ET.fixZones = function (home, ids, where) {
    if (home.zones === undefined) return; if (!Array.isArray(home.zones)) { delete home.zones; return; }
    home.zones = home.zones.filter(function (z) {
      var w = z && typeof z === 'object' && where[String(z.room)]; if (!w) return false; z.room = w.room.id; z.name = typeof z.name === 'string' ? z.name : '';
      if (!Object.prototype.hasOwnProperty.call(ET.ZONES, z.kind)) { z.name = z.name || (typeof z.kind === 'string' ? z.kind : ''); z.kind = 'egyeb'; }
      z.x = whole(z.x, -Infinity); z.y = whole(z.y, -Infinity); z.w = whole(z.w, 1); z.d = whole(z.d, 1); if (z.x === null || z.y === null || z.w === null || z.d === null) return false;
      z.id = typeof z.id === 'string' ? z.id : ''; while (!z.id || ids[z.id]) z.id = uid(); ids[z.id] = true; return true;
    });
    if (!home.zones.length) delete home.zones;
  };
  // A megszűnt szoba megjelölt helyei is megszűnnek
  ET.dropZones = function (home) { if (!home.zones) return; home.zones = home.zones.filter(function (z) { return home.rooms.some(function (r) { return r.id === z.room; }); }); if (!home.zones.length) delete home.zones; };
  ET.copyZones = function (home, from, to) { ET.zones(home).filter(function (z) { return z.room === from.id; }).forEach(function (z) { home.zones.push(Object.assign(ET.util.clone(z), { id: uid(), room: to.id })); }); };

  // ---- Helye a rajzon ----
  // it: a szoba az ET.homeLayout-ból. { x0, y0, x1, y1 }; és visszafelé, a szoba saját méreteire
  ET.zoneBox = function (it, z) {
    var a = ET.fittingPlace(it, { on: 'mennyezet', x: z.x, y: z.y }), b = ET.fittingPlace(it, { on: 'mennyezet', x: z.x + z.w, y: z.y + z.d });
    return { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
  };
  ET.setZoneBox = function (it, z, b) {
    var p = ET.roomPoint(it, { x: b.x0, y: b.y0 }), q = ET.roomPoint(it, { x: b.x1, y: b.y1 });
    z.x = Math.round(Math.min(p.x, q.x)); z.y = Math.round(Math.min(p.y, q.y)); z.w = Math.round(Math.abs(p.x - q.x)); z.d = Math.round(Math.abs(p.y - q.y)); return z;
  };
  // Teljes egészében a szobában van-e a doboz; a falhoz érhet
  ET.zoneFits = function (it, b) {
    var c = it.shape.corners.map(function (p) { return { x: p.x + it.x, y: p.y + it.y }; }), m = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
    return ET.insideRoom(it.shape, m.x - it.x, m.y - it.y) && c.every(function (p, i) { return !ET.zoneHit(b, p, c[(i + 1) % c.length]); }); // egyik fal sem megy át rajta
  };
  // Átmegy-e a p–q szakasz a doboz belsején; more: ennyivel nagyobb dobozzal számolva. A széle mentén mehet
  ET.zoneHit = function (b, p, q, more) {
    var lo = 0, hi = 1, m = (more || 0) - 1;
    return [['x', b.x0 - m, b.x1 + m], ['y', b.y0 - m, b.y1 + m]].every(function (k) {
      var a = p[k[0]], d = q[k[0]] - a, u, v; if (!d) return a > k[1] && a < k[2];
      u = (k[1] - a) / d; v = (k[2] - a) / d; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); return true;
    }) && lo < hi || p.x === q.x && p.y === q.y && p.x > b.x0 - m && p.x < b.x1 + m && p.y > b.y0 - m && p.y < b.y1 + m;
  };

  // ---- Kijelölés, húzás ---- az alaprajzon és a 3D képen ugyanez (js/home-zone-ui.js, js/home3d-edit.js)
  ET.zoneRoom = function (it) { var c = it.shape.corners, X = c.map(function (q) { return q.x + it.x; }), Y = c.map(function (q) { return q.y + it.y; }); return { x0: Math.min.apply(null, X), x1: Math.max.apply(null, X), y0: Math.min.apply(null, Y), y1: Math.max.apply(null, Y) }; };
  // A szoba falai és a többi megjelölt hely, amihez az él odapattan
  function edges(home, it, skip) {
    var l = { x: [], y: [] }; it.shape.corners.forEach(function (q) { l.x.push(q.x + it.x); l.y.push(q.y + it.y); });
    ET.zones(home).forEach(function (z) { if (z.room !== it.room.id || z.id === skip) return; var b = ET.zoneBox(it, z); l.x.push(b.x0, b.x1); l.y.push(b.y0, b.y1); }); return l;
  }
  function near(list, v, tol) { return list.reduce(function (best, e) { var d = Math.abs(e - v); return d <= tol && (best === null || d < Math.abs(best - v)) ? e : best; }, null); }
  // Saroktól sarokig: from, p: { x, y }; o: { tol: az igazodás tűrése, mm, -1: nincs igazodás, round(v, base): kerekítés a base-től mérve } → a doboz, a szobán belül
  ET.zoneSpan = function (home, it, from, p, o) {
    var R = ET.zoneRoom(it), L = edges(home, it); function put(k, v, base) { var lo = R[k + '0'], hi = R[k + '1'], e; v = Math.min(Math.max(v, lo), hi); e = near(L[k], v, o.tol); return e !== null ? e : Math.min(Math.max(o.round(v, base), lo), hi); }
    var x0 = put('x', from.x, R.x0), y0 = put('y', from.y, R.y0), x1 = put('x', p.x, x0), y1 = put('y', p.y, y0); return { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) };
  };
  // A megfogott hely (id, a doboza b) dx, dy-nal arrébb: a falhoz, a szomszéd helyhez pattan, a szobából nem megy ki
  ET.zoneSlide = function (home, it, id, b, dx, dy, o) {
    var R = ET.zoneRoom(it), L = edges(home, it, id), out = {};
    [['x', dx], ['y', dy]].forEach(function (k) {
      var lo = b[k[0] + '0'], w = b[k[0] + '1'] - lo, v = lo + k[1], e = near(L[k[0]], v, o.tol), f = near(L[k[0]], v + w, o.tol);
      if (e !== null && (f === null || Math.abs(e - v) <= Math.abs(f - v - w))) v = e; else if (f !== null) v = f - w; else v = o.round(v, lo); v = Math.max(Math.min(v, R[k[0] + '1'] - w), R[k[0] + '0']); out[k[0] + '0'] = v; out[k[0] + '1'] = v + w;
    }); return out;
  };
  // A doboz melyik oldala van a falnál ('x0' | 'x1' | 'y0' | 'y1'): oda kerül a WC tartálya, a zuhany csapja. Sarokban a rövidebb oldal; csak rajzi
  ET.zoneBack = function (it, b) {
    var c = it.shape.corners.map(function (p) { return { x: p.x + it.x, y: p.y + it.y }; }), best = null;
    ['x0', 'x1', 'y0', 'y1'].forEach(function (k) {
      var x = k.charAt(0) === 'x', o = x ? 'y' : 'x', len = b[o + '1'] - b[o + '0'], d = Infinity;
      c.forEach(function (p, i) { var q = c[(i + 1) % c.length]; if (Math.abs(p[x ? 'x' : 'y'] - q[x ? 'x' : 'y']) > 1 || Math.max(p[o], q[o]) <= b[o + '0'] || Math.min(p[o], q[o]) >= b[o + '1']) return; d = Math.min(d, Math.abs(p[x ? 'x' : 'y'] - b[k])); });
      d = d <= 50 ? 0 : d; if (!best || d < best.d || d === best.d && len < best.len) best = { k: k, d: d, len: len };
    }); return best.k;
  };

  /* Ami baj van: [{ zone, room, pipe, text }]: a hely kilóg a szobából, vagy egy aljzatban futó cső átmegy alatta (pipe: a cső, különben null) */
  ET.zoneIssues = function (home, lay) {
    var out = [], legs = null; if (!ET.zones(home).length) return out; lay = lay || ET.homeLayout(home.rooms, home.links);
    home.zones.forEach(function (z) {
      var it = lay.rooms.filter(function (i) { return i.room.id === z.room; })[0], b, on = {}; if (!it || it.shape.area === null) return; b = ET.zoneBox(it, z);
      if (!ET.zoneFits(it, b)) out.push({ zone: z.id, room: z.room, pipe: null, text: 'kilóg a szobából. Húzd a helyére, vagy javítsd a méretét.' });
      legs = legs || (home.pipes || []).reduce(function (l, c) { return l.concat(ET.pipeShape(home, c, lay).legs.filter(function (g) { return g.on === 'aljzat' && (g.from.x !== g.to.x || g.from.y !== g.to.y); }).map(function (g) { return { id: c.id, g: g }; })); }, []);
      legs.forEach(function (l) { if (on[l.id] || !ET.zoneHit(b, l.g.from, l.g.to)) return; on[l.id] = true; out.push({ zone: z.id, room: z.room, pipe: l.id, text: 'az aljzatban cső megy át alatta. Vezesd el mellette.' }); });
    });
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
