// Kitalált, de mindig ugyanolyan lakások a csövezés tesztjeihez (tests/home.test.js): közlekedő, két oldalán eltérő méretű szobák, ajtók, ablakok, szerelvények. seed: melyik lakás
module.exports = function (ET, seed) {
  let s = seed * 7919 + 13, id = 0; const T = 100, rnd = () => (s = s * 16807 % 2147483647) / 2147483647, ri = (a, b) => Math.round((a + (b - a) * rnd()) / 50) * 50, next = p => p + (++id);
  const top = 2 + Math.floor(rnd() * 2), bot = 2 + Math.floor(rnd() * 2), W = ri(7500, 11000), h1 = ri(2800, 4500), hk = ri(1100, 1700), h2 = ri(2800, 4800), home = { rooms: [], links: [], thick: T, fittings: [] };
  const split = k => { const free = W - (k - 1) * T, w = Array.from({ length: k }, () => .7 + rnd()), t = w.reduce((a, b) => a + b), l = w.map(x => Math.round(x / t * free / 50) * 50); l[k - 1] = free - l.slice(0, -1).reduce((a, b) => a + b, 0); return l; };
  const room = (name, x, y, w, h) => ({ id: next('r'), name, height: 2700, level: 0, at: { x, y, rot: 0 }, walls: [w, h, w, h].map(len => ({ id: next('w'), len, turn: 'jobb' })), openings: [] });
  const hole = (r, side, from, o) => { const len = r.walls[side].len, at = from - (side % 2 ? r.at.y : r.at.x); o = { id: next('o'), wall: r.walls[side].id, left: side < 2 ? at : len - at - o.width, ...o }; r.openings.push(o); return o; };
  const put = (kind, r, o) => { const f = ET.newFitting(home, { kind, room: r.id, ...o }); f.id = next('f'); if (ET.fittingIssues(home, f).some(e => e.level === 'error') || home.fittings.some(x => x.wall && x.wall === f.wall && Math.abs(x.at - f.at) < 100)) return null; home.fittings.push(f); return f; };
  const names = ['Nappali', 'Háló', 'Fürdő', 'Konyha', 'Gyerekszoba', 'Dolgozó'], hall = room('Közlekedő', 0, h1 + T, W, hk); home.rooms.push(hall);
  const row = (k, y, h, side) => { let x = 0; split(k).forEach(w => {
    const r = room(names.shift(), x, y, w, h), width = r.name === 'Fürdő' ? 750 : 900, lo = x + 450, hi = x + w - 450 - width, from = rnd() < .5 ? lo : Math.round(lo + (hi - lo) * rnd()), pane = Math.min(1500, w - 1000); home.rooms.push(r);
    const a = hole(r, side, from, { type: 'ajto', width, height: 2100, hinge: 'bal', swing: 'be' }), b = hole(hall, (side + 2) % 4, from, { type: 'ajto', width, height: 2100 }); ET.linkDoors(home, a.id, b.id).thick = T;
    hole(r, (side + 2) % 4, x + Math.round((w - pane) / 2), { type: 'ablak', width: pane, height: 1500, sill: 900 }); x += w + T;
  }); };
  row(top, 0, h1, 2); row(bot, h1 + hk + 2 * T, h2, 0); hole(hall, 3, h1 + T + 100, { type: 'ajto', width: 900, height: 2100, hinge: 'bal', swing: 'be' });
  for (let i = 0, ok = false; i < 200 && !ok; i++) { const w = hall.walls[[2, 0, 1][Math.floor(rnd() * 2.3)]], at = ri(400, w.len - 400); if (at < 400 || hall.openings.some(o => o.wall === w.id && at > o.left - 350 && at < o.left + o.width + 350)) continue; ok = !!put('eloszto', hall, { on: 'fal', wall: w.id, at }); }
  home.rooms.forEach((r, i) => {
    const w = r.walls[0].len, h = r.walls[1].len; let k = null; put('lampa', r, { on: 'mennyezet', x: Math.round(w / 2), y: Math.round(h / 2) }).pair = i + 1;
    r.openings.filter(o => o.type === 'ajto').some(o => [o.left + o.width + 300, o.left - 300].some(at => at > 40 && (k = put('kapcsolo', r, { on: 'fal', wall: o.wall, at })))); if (k) k.pair = i + 1;
    if (r === hall) { put('dugalj', r, { on: 'fal', wall: r.walls[0].id, at: ri(300, w - 300) }); return; }
    if (r.name === 'Konyha') ['Tűzhely', 'Mosogatógép'].forEach((name, j) => { const f = put('kiallas1', r, { on: 'fal', wall: r.walls[1].id, at: 600 + j * 700, height: 600 }); if (f) f.name = name; });
    if (r.name === 'Fürdő') { const f = put('kiallas1', r, { on: 'fal', wall: r.walls[3].id, at: 700, height: 1700 }); if (f) f.name = 'Bojler'; put('dugalj', r, { on: 'fal', wall: r.walls[1].id, at: 900, height: 1200 }); return; }
    for (let c = 2 + Math.floor(rnd() * 3); c > 0; c--) { const q = r.walls[Math.floor(rnd() * 4)]; put('dugalj', r, { on: 'fal', wall: q.id, at: ri(300, q.len - 300) }); }
  });
  return home;
};
