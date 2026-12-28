/* Lakástervező – megjelölt helyek a padlón, képernyő nélkül (tests/home.test.js): kád, zuhany, WC és bármi más, ami alatt az aljzatban nem mehet cső
   (Szilveszter, 2026-12-28: „a fürdőszobánál nem mindegy, hogy hol vannak a vizes dolgok”). Nem szerelvény: nincs köre, magassága, vezetéke.
   Az adat a js/home.js fejlécében: p.home.zones. Az automatikus csövezés (js/home-star.js) kikerüli, a kézi csőnél a Teendők szól. A felülete: js/home-zone-ui.js. */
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
