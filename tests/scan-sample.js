// Kitalált beolvasott szobák a RoomVector .usdz fájljainak szerkezetével: tömörítetlen zip, falanként és nyílásonként egy szöveges test. Nem valódi lakás.
// Egy fal: [x0, z0, x1, z1] méterben, a szobából nézve balról jobbra; top: a felső éle [[bal saroktól, magasság]] vagy egy szám; hole: nyílás a falban [bal, jobb, alja, teteje]
const FLOOR = -1.2;
function body(name, category, points, center, dir, deg) {
  const a = deg * Math.PI / 180, turn = ([x, z]) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)], [dx, dz] = turn(dir), [ox, oz] = turn([center[0], center[2]]), all = points.flatMap(([x, y]) => [[x, y, 0], [x, y, -0.16]]);
  const text = `#usda 1.0\n(\n    defaultPrim = "${name}"\n    metersPerUnit = 1\n    upAxis = "Y"\n)\n\ndef Xform "${name}" (\n    customData = {\n        string Category = "${category}"\n    }\n)\n{\n    def Mesh "${name}"\n    {\n` +
    `        point3f[] points = [${all.map(p => '(' + p.join(', ') + ')').join(', ')}]\n        matrix4d xformOp:transform = ( (${dx}, 0, ${dz}, 0), (0, 1, 0, 0), (${-dz}, 0, ${dx}, 0), (${ox + 0.3}, ${center[1]}, ${oz - 0.7}, 1) )\n    }\n}\n`;
  return { name: 'assets/Mesh/Walls/' + name + '.usda', text };
}
function scanWall(name, [x0, z0, x1, z1], top, deg = 0, hole) {
  const len = Math.hypot(x1 - x0, z1 - z0), t = typeof top === 'number' ? [[0, top], [len, top]] : top, high = Math.max(...t.map(q => q[1])), pt = (u, v) => [u - len / 2, v - high / 2], last = t[t.length - 1][1];
  const pts = [pt(0, 0), pt(len, 0), ...t.map(q => pt(...q)), [len / 2 + 0.16, -high / 2], [len / 2 + 0.16, last - high / 2]]; // a végén a sarokkitöltő
  pts[1][0] -= 2e-7; if (hole) pts.push(pt(hole[0], hole[2]), pt(hole[1], hole[2]), pt(hole[0], hole[3]), pt(hole[1], hole[3]));
  return body(name, 'Wall', pts, [(x0 + x1) / 2, FLOOR + high / 2, (z0 + z1) / 2], [(x1 - x0) / len, (z1 - z0) / len], deg);
}
function scanHole(name, category, [x0, z0, x1, z1], [l, r, lo, hi], deg = 0) {
  const len = Math.hypot(x1 - x0, z1 - z0), d = [(x1 - x0) / len, (z1 - z0) / len], m = (l + r) / 2, w = (r - l) / 2, h = (hi - lo) / 2;
  return body(name, category, [[-w, -h], [w, -h], [w, h], [-w, h]], [x0 + d[0] * m, FLOOR + lo + h, z0 + d[1] * m], d, deg);
}
function scanFile(files) {
  const parts = [], dir = []; let at = 0;
  [{ name: 'RoomPlan.usda', text: '#usda 1.0\n' }, ...files].forEach(f => {
    const name = Buffer.from(f.name), data = Buffer.from(f.text), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(7, 28); // a USDZ kitöltést tesz a fejléc végére
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, name, Buffer.alloc(7), data); dir.push(c, name); at += 37 + name.length + data.length;
  });
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length + 1, 8); e.writeUInt16LE(files.length + 1, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, d, e])).buffer;
}
// 5,00 × 3,50 m, 2,60 m magas tetőtéri szoba 80 cm-es térdfallal, ajtóval és ablakkal, deg fokkal elforgatva
function scanAttic(deg) {
  const A = [0, 0, 5, 0], B = [5, 0, 5, 3.5], C = [5, 3.5, 0, 3.5], D = [0, 3.5, 0, 0], door = [0.7, 1.6, 0, 2.1], win = [0.3, 1.3, 0.9, 2.1];
  return scanFile([scanWall('Wall0', A, 2.6, deg, door), scanHole('Door0', 'Door(Isopen: False)', A, door, deg), scanWall('Wall1', C, 0.8, deg), scanWall('Wall2', D, [[0, 0.8], [2, 2.6], [3.5, 2.6]], deg),
    scanWall('Wall3', B, [[0, 2.6], [1.5, 2.6], [3.5, 0.8]], deg, win), scanHole('Window0', 'Window', B, win, deg), { name: 'assets/Mesh/Bed/Bed0.usda', text: '#usda 1.0\n    string Category = "Bed"\n' }]);
}
module.exports = { scanFile, scanWall, scanHole, scanAttic };
