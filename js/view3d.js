/* Elosztószekrény-tervező – 3D megjelenítő, külső könyvtár nélkül.
   Egyetlen, a lapra nem kitett WebGL-vászon rajzol mindent; a kész kép sima 2D vászonra kerül, így készülékenként nincs külön
   WebGL-környezet, és folyamatos rajzolás sincs. Ha a böngészőben nincs WebGL, minden hívás üresen tér vissza: marad a 2D rajz. */
(function () {
  'use strict';
  var S = 11; // számok csúcsonként: hely, irány, szín, textúrahely
  var BODY = [.95, .95, .925], TOP = [.99, .99, .965], DARK = [.13, .15, .18], WELL = [.20, .22, .26], LEVER = [.95, .52, .13], GRIP = [.56, .61, .68], STEEL = [.66, .69, .72], HOLE = [.10, .11, .12], BLUE = [.16, .40, .66],
    GRAY = [.80, .81, .82], GRAY2 = [.88, .89, .90], WHITE = [.97, .97, .97], WHITE2 = [.90, .91, .92], BLACK = [.13, .14, .16], SLATE = [.27, .30, .34], SLATE2 = [.33, .36, .40], GREEN = [.13, .60, .27], RED = [.90, .17, .13], RED2 = [.80, .20, .16], LCD = [.66, .73, .47], LED = [.20, .85, .35];
  var stat = { contexts: 0, draws: 0, first: null }; // méréshez és teszthez

  // ---------- WebGL ----------
  var G = null, failed = false;
  var VS = 'attribute vec3 p,n,c;attribute vec2 u;uniform mat4 M;uniform mat3 R;varying vec3 N,C,P;varying vec2 U;void main(){N=R*n;C=c;U=u;P=p;gl_Position=M*vec4(p,1.);}';
  var FS = 'precision mediump float;varying vec3 N,C,P;varying vec2 U;uniform sampler2D T;uniform float X;void main(){if(X>.5){gl_FragColor=texture2D(T,U);return;}' +
    'vec3 n=normalize(N);float k=max(dot(n,normalize(vec3(-.45,.65,.75))),0.),f=max(dot(n,normalize(vec3(.8,-.1,.5))),0.),s=pow(max(dot(n,normalize(vec3(-.25,.4,1.))),0.),24.);' +
    'float a=mix(.8,1.,smoothstep(0.,50.,P.z));gl_FragColor=vec4(C*(.62+.08*n.y+.48*k+.16*f)*a+.07*s,1.);}';
  function start() {
    if (G) return G.gl.isContextLost() ? (G = null, start()) : G;
    if (failed) return null;
    var cv = document.createElement('canvas'), gl = null;
    try { gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true }); } catch (e) { gl = null; }
    if (!gl) { failed = true; return null; }
    var pr = gl.createProgram();
    [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]].forEach(function (q) { var o = gl.createShader(q[0]); gl.shaderSource(o, q[1]); gl.compileShader(o); gl.attachShader(pr, o); });
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { failed = true; return null; }
    gl.useProgram(pr);
    var ext = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    [['p', 3, 0], ['n', 3, 12], ['c', 3, 24], ['u', 2, 36]].forEach(function (q) { var a = gl.getAttribLocation(pr, q[0]); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, q[1], gl.FLOAT, false, S * 4, q[2]); });
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    G = { cv: cv, gl: gl, M: gl.getUniformLocation(pr, 'M'), R: gl.getUniformLocation(pr, 'R'), X: gl.getUniformLocation(pr, 'X'), tex: document.createElement('canvas') };
    G.tex.width = G.tex.height = 1024; stat.contexts++;
    return G;
  }

  // ---------- Testek ----------
  // D: a tömör testek, Q: a rájuk kerülő átlátszó lapok (árnyék, felirat); a méretek mm-ben, x jobbra, y fel, z a néző felé
  var D, Q;
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function normal(a, b) { var x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0], l = Math.sqrt(x * x + y * y + z * z) || 1; return [x / l, y / l, z / l]; }
  function poly(v, c, want, ns) {
    var n = normal(sub(v[1], v[0]), sub(v[2], v[0]));
    if (want && n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) n = [-n[0], -n[1], -n[2]];
    for (var i = 1; i < v.length - 1; i++) [0, i, i + 1].forEach(function (j) { var q = ns ? ns[j] : n; D.push(v[j][0], v[j][1], v[j][2], q[0], q[1], q[2], c[0], c[1], c[2], 0, 0); });
  }
  // Téglatest ch mm-es élletöréssel; tf: a csúcsok elmozgatása (a dőlő karhoz)
  function box(a, b, c, ch, tf) {
    var C = [0, 1, 2].map(function (i) { return (a[i] + b[i]) / 2; }), H = [0, 1, 2].map(function (i) { return (b[i] - a[i]) / 2; }), T = tf || function (p) { return p; }, o = T(C);
    function P(s, ax) { return [0, 1, 2].map(function (i) { return C[i] + s[i] * (H[i] - (i === ax ? 0 : ch)); }); }
    function out(v) { var m = [0, 0, 0]; v = v.map(T); v.forEach(function (p) { for (var i = 0; i < 3; i++) m[i] += p[i] / v.length; }); poly(v, c, sub(m, o)); }
    for (var x = 0; x < 3; x++) [-1, 1].forEach(function (s) {
      var y = (x + 1) % 3, z = (x + 2) % 3;
      out([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (q) { var v = []; v[x] = s; v[y] = q[0]; v[z] = q[1]; return P(v, x); }));
      if (ch) [-1, 1].forEach(function (t) { var u = [], w = []; u[x] = w[x] = s; u[y] = w[y] = t; u[z] = -1; w[z] = 1; out([P(u, x), P(w, x), P(w, y), P(u, y)]); });
    });
    if (ch) for (var i = 0; i < 8; i++) { var v = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]; out([P(v, 0), P(v, 1), P(v, 2)]); }
  }
  // Oldalnézeti körvonal kihúzva x0 és x1 között; f, b: az elő- és hátoldal [y, z] pontjai
  function prism(x0, x1, f, b, c) {
    function at(L, y) { for (var i = 0; i < L.length - 1; i++) if (y >= L[i][0] && y <= L[i + 1][0]) return L[i][1] + (L[i + 1][1] - L[i][1]) * (y - L[i][0]) / (L[i + 1][0] - L[i][0]); return L[L.length - 1][1]; }
    [[f, 1], [b, -1]].forEach(function (q) { for (var i = 0; i < q[0].length - 1; i++) { var a = q[0][i], d = q[0][i + 1]; poly([[x0, a[0], a[1]], [x1, a[0], a[1]], [x1, d[0], d[1]], [x0, d[0], d[1]]], c, [0, -(d[1] - a[1]) * q[1], (d[0] - a[0]) * q[1]]); } });
    var ys = f.concat(b).map(function (p) { return p[0]; }).sort(function (a, b) { return a - b; });
    for (var i = 0; i < ys.length - 1; i++) { var a = ys[i], d = ys[i + 1]; if (d - a > 1e-6) [[x0, -1], [x1, 1]].forEach(function (q) { poly([[q[0], a, at(b, a)], [q[0], d, at(b, d)], [q[0], d, at(f, d)], [q[0], a, at(f, a)]], c, [q[1], 0, 0]); }); }
    [[f[0], b[0], -1], [f[f.length - 1], b[b.length - 1], 1]].forEach(function (q) { poly([[x0, q[0][0], q[0][1]], [x1, q[0][0], q[0][1]], [x1, q[1][0], q[1][1]], [x0, q[1][0], q[1][1]]], c, [0, q[2], 0]); });
  }
  // Henger a z tengely mentén; ri: gyűrűnél a belső sugár, ci a belső fal színe
  function cyl(cx, cy, z0, z1, r, c, ri, ci) {
    for (var i = 0, n = 32; i < n; i++) {
      var a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, p = [Math.cos(a), Math.sin(a), 0], q = [Math.cos(b), Math.sin(b), 0], e = ri ? 0 : Math.min(.5, (z1 - z0) / 2);
      var v = function (k, R, z) { return [cx + k[0] * R, cy + k[1] * R, z]; };
      poly([v(p, r, z0), v(q, r, z0), v(q, r, z1 - e), v(p, r, z1 - e)], c, 0, [p, q, q, p]);
      if (ri) {
        poly([v(p, r, z1), v(q, r, z1), v(q, ri, z1), v(p, ri, z1)], c, [0, 0, 1]);
        var np = [-p[0], -p[1], 0], nq = [-q[0], -q[1], 0]; poly([v(p, ri, z0), v(q, ri, z0), v(q, ri, z1), v(p, ri, z1)], ci, 0, [np, nq, nq, np]);
      } else {
        poly([v(p, r, z1 - e), v(q, r, z1 - e), v(q, r - e, z1), v(p, r - e, z1)], c, [p[0] + q[0], p[1] + q[1], 2]); poly([[cx, cy, z1], v(p, r - e, z1), v(q, r - e, z1)], c, [0, 0, 1]);
      }
    }
  }
  // Szemben álló lap; r: a textúra része képpontban [bal, felső, jobb, alsó]
  function quad(x0, x1, y0, y1, z, r) {
    [[x0, y0, 0, 1], [x1, y0, 1, 1], [x1, y1, 1, 0], [x0, y0, 0, 1], [x1, y1, 1, 0], [x0, y1, 0, 0]].forEach(function (q) { Q.push(q[0], q[1], z, 0, 0, 1, 1, 1, 1, (r[0] + q[2] * (r[2] - r[0])) / 1024, (r[1] + q[3] * (r[3] - r[1])) / 1024); });
  }

  // Kihúzott lap a z tengely mentén, legömbölyített felső éllel; pts: a domború körvonal [x, y] pontjai sorban
  function slab(pts, z0, z1, e, c) {
    var n = pts.length, N = pts.map(function (p, i) { var a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], x = b[1] - a[1], y = a[0] - b[0], l = Math.sqrt(x * x + y * y) || 1; return [x / l, y / l, 0]; });
    var T = pts.map(function (p, i) { return [p[0] - N[i][0] * e, p[1] - N[i][1] * e, z1]; });
    pts.forEach(function (p, i) {
      var j = (i + 1) % n, q = pts[j]; poly([[p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1 - e], [p[0], p[1], z1 - e]], c, 0, [N[i], N[j], N[j], N[i]]);
      if (e) poly([[p[0], p[1], z1 - e], [q[0], q[1], z1 - e], T[j], T[i]], c, [N[i][0] + N[j][0], N[i][1] + N[j][1], 2]);
    });
    poly(T, c, [0, 0, 1]);
  }
  // Két kör burkolója: r1 sugarú az (x, y) pontban, r2 sugarú tőle len távolságra th irányban; fekvő ovális: r1 = r2
  function capsule(x, y, r1, r2, len, th) {
    var a = [], b = Math.acos((r1 - r2) / len), n = 14, i, t;
    for (i = 0; i <= n; i++) { t = th - b + 2 * b * i / n; a.push([x + Math.cos(th) * len + Math.cos(t) * r2, y + Math.sin(th) * len + Math.sin(t) * r2]); }
    for (i = 0; i <= n; i++) { t = th + b + (2 * Math.PI - 2 * b) * i / n; a.push([x + Math.cos(t) * r1, y + Math.sin(t) * r1]); }
    return a;
  }

  // ---------- Feliratok ----------
  // A textúra lapja: fentről lefelé a készülék feliratai egymás után, alul a két állandó árnyék. Az azonos felirat egyszer készül el.
  var SHADE = [540, 860, 740, 1020], SPOT = [780, 846, 954, 1020], A;
  function wipe() {
    var x = G.tex.getContext('2d'), f; A = { x: x, at: 0, top: 0, h: 0, done: {} }; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 1024, 1024); x.textBaseline = 'middle';
    f = x.createLinearGradient(0, 860, 0, 1020); f.addColorStop(0, 'rgba(15,18,24,.62)'); f.addColorStop(.45, 'rgba(15,18,24,.34)'); f.addColorStop(1, 'rgba(15,18,24,0)'); x.fillStyle = f; x.fillRect(536, 856, 208, 168);
    f = x.createRadialGradient(867, 933, 40, 867, 933, 86); f.addColorStop(0, 'rgba(15,18,24,.5)'); f.addColorStop(1, 'rgba(15,18,24,0)'); x.fillStyle = f; x.fillRect(770, 846, 194, 178);
  }
  // Felirat az x0..x1, y0..y1 lapon; a sorok kitöltik a helyet: [szöveg, arány, szín, vékony]
  // o: left = balra zárt, bg = háttérszín, fill = a sorok a magasság ekkora részét töltik ki, max = legnagyobb kép [szélesség, magasság]
  function text(x0, x1, y0, y1, z, lines, o) {
    o = o || {}; if (!(x1 > x0 && y1 > y0)) return;
    var m = o.max || [560, 300], R = Math.min(22, m[0] / (x1 - x0), m[1] / (y1 - y0)), w = Math.ceil((x1 - x0) * R), h = Math.ceil((y1 - y0) * R), key = JSON.stringify([w, h, lines, o]), r = A.done[key], x = A.x;
    if (!r) {
      if (A.at + w > 1024) { A.top += A.h + 4; A.at = A.h = 0; }
      if (A.top + h > 850) { stat.full = true; return; } // nem fér el több felirat: egy új készüléktípusnál a max adatot kell csökkenteni
      r = A.done[key] = [A.at, A.top, A.at + w, A.top + h]; A.at += w + 4; A.h = Math.max(A.h, h);
      var font = function (s, thin) { x.font = (thin ? '600 ' : '800 ') + s + 'px Inter, Arial, sans-serif'; }, sum = lines.reduce(function (s, l) { return s + l[1]; }, 0), s = h * (o.fill || 1) / sum / 1.12, y;
      if (o.bg) { x.fillStyle = o.bg; x.fillRect(r[0], r[1], w, h); }
      lines.forEach(function (l) { font(100, l[3]); s = Math.min(s, w * .98 / x.measureText(l[0]).width * 100 / l[1]); });
      x.textAlign = o.left ? 'left' : 'center'; y = r[1] + (h - s * sum * 1.12) / 2;
      lines.forEach(function (l) { font(s * l[1], l[3]); x.fillStyle = l[2]; x.fillText(l[0], o.left ? r[0] : r[0] + w / 2, y + s * l[1] * .58); y += s * l[1] * 1.12; });
    }
    quad(x0, x1, y0, y1, z, r);
  }

  // ---------- Közös építőelemek ----------
  // d: a terv adatai { kind, poles, modules, In, top, bottom: a pontok { n: név, x: hely a szélesség arányában }, color }; g: a méretek (deep: forgatható nézet)
  function screw(g, m, y, sc, o) {
    var s = y > 0 ? 1 : -1, w = Math.min(5, sc * 4.2);
    cyl(m, y, 45.9, 48.4, 6.1 * sc, o.top, 4.9 * sc, o.dark ? HOLE : [.5, .5, .49]); cyl(m, y, 45.9, 46.1, 4.9 * sc, HOLE); cyl(m, y, 46, 47.2, 4.1 * sc, STEEL);
    box([m - 3.2 * sc, y - .55 * sc, 47], [m + 3.2 * sc, y + .55 * sc, 47.3], HOLE, 0); box([m - .55 * sc, y - 3.2 * sc, 47], [m + .55 * sc, y + 3.2 * sc, 47.3], HOLE, 0);
    box([m - w, Math.min(s * 42.3, s * 42.7), 32], [m + w, Math.max(s * 42.3, s * 42.7), 42], HOLE, 0); box([m - w * .72, Math.min(s * 42.3, s * 42.9), 33.5], [m + w * .72, Math.max(s * 42.3, s * 42.9), 36], STEEL, 0);
    quad(m - 7.6 * sc, m + 8.6 * sc, y - 9 * sc, y + 7 * sc, 46.05, SPOT);
  }
  // Ház: cols oszlop, a terv pontjainál csavarral és névvel, elöl kiálló középrésszel. o: body, top: a ház és a középrész színe; split: a középrész is
  // oszlopokra tagolt; base: alul egyetlen darab; dark: sötét ház világos felirattal
  function housing(d, g, cols, o) {
    o = Object.assign({ body: BODY, top: TOP }, o); var W = g.W, h = W / 2, col = W / cols, zb = g.zb, i, back = o.dark ? HOLE : DARK, n = Math.max(d.top.length, 1);
    if (g.deep) prism(-h + .3, h - .3, [[-42, 30.5], [42, 30.5]], [[-42, 0], [-18, 0], [-17.99, 6.3], [17.99, 6.3], [18, 0], [42, 0]], o.body);
    else box([-h + .3, -42.2, g.z0], [h - .3, 42.2, 40], back, 0); // az oszlopok közti rés mögött
    for (i = 0; i < cols; i++) box([-h + col * i + .12, -42.5, g.deep ? 30 : g.z0], [-h + col * (i + 1) - .12, 42.5, 46], o.body, .9);
    if (o.base) box([-h + .1, -42.52, g.deep ? 30 : g.z0], [h - .1, g.y0 + 4, 46.02], o.body, .9);
    [[d.bottom, g.yb, -41.2], [d.top, g.yt, 37]].forEach(function (q) {
      q[0].forEach(function (p) { var m = -h + p.x * W; screw(g, m, q[1], Math.min(g.sc, W / n / 14), o); if (g.deep) text(m - 3.4, m + 3.4, q[2], q[2] + 4.2, 46.1, [[p.n, 1, o.dark ? '#F3F4F6' : '#374151']], { fill: .9 }); });
    });
    if (o.split) box([-h + 1.5, g.y0 + 1.5, 40], [h - 1.5, g.y1 - 1.5, zb - 1.5], back, 0);
    for (i = 0, n = o.split ? cols : 1, col = W / n; i < n; i++) box([-h + col * i + (i ? .12 : .5), g.y0, 40], [-h + col * (i + 1) - (i < n - 1 ? .12 : .5), g.y1, zb], o.top, 1.3);
    box([-h + 1.7, g.y1 - 2.2, zb - 1], [h - 1.7, g.y1 - 1.3, zb + .25], d.color, 0); // a készülékfajta színe, mint a 2D rajzon
    quad(-h + .3, h - .3, Math.max(-41.6, g.y0 - (zb - 46) * .8 - 5), g.y0 + .5, 46.12, SHADE);
  }
  function tilt(ang, py, pz) { var th = ang * .62, ca = Math.cos(th), sa = Math.sin(th); return function (p) { var y = p[1] - py, z = p[2] - pz; return [p[0], py + y * ca + z * sa, pz - y * sa + z * ca]; }; }
  // Billenőkarok egy vonalban: x: a közepük, lw: a fél szélességük, p0..p1: a nyílásuk. o: grip = a kar színe, tie = közös fogó: true vékony összekötő, 'wide' vastag, a karokon túlnyúló
  function levers(xs, lw, p0, p1, g, on, ang, o) {
    var zb = g.zb, py = (p0 + p1) / 2, k = (p1 - p0) / 26, pz = zb - 2, tf = tilt(ang, py, pz), top = pz + 13 * k, e = Math.min(1, lw * .3), wide = o.tie === 'wide';
    xs.forEach(function (x) {
      box([x - lw, p0, zb - .6], [x + lw, p1, zb + .4], DARK, .3); box([x - lw + e, p0 + e, zb], [x + lw - e, p1 - e, zb + .6], WELL, .2);
      box([x - lw * .74, py - 4 * k, pz], [x + lw * .74, py + 4 * k, top], o.grip, Math.min(1.1 * k, lw * .2), tf);
      text(x - lw + e, x + lw - e, on ? p0 + e : p1 - e - 4.8 * k, on ? p0 + e + 4.8 * k : p1 - e, zb + .65, [[on ? 'I' : 'O', 1, '#fff']], { bg: on ? '#C5302B' : '#2F8A4B', fill: .75 });
    });
    if (wide) box([xs[0] - lw * 1.12, py - 4.6 * k, top - 5.5 * k], [xs[xs.length - 1] + lw * 1.12, py + 4.6 * k, top + .8 * k], o.grip, Math.min(1.4 * k, lw * .3), tf);
    else if (xs.length > 1) box([xs[0], py - 1.5 * k, top - 3.4 * k], [xs[xs.length - 1], py + 1.5 * k, top - .6 * k], o.grip, .3, tf);
  }
  function oval(x, y, w, h, z, rim, c) { slab(capsule(x - (w - h) / 2, y, h / 2 + .5, h / 2 + .5, w - h, 0), z - .6, z + .35, .2, rim); slab(capsule(x - (w - h) / 2, y, h / 2, h / 2, w - h, 0), z - .6, z + .9, .4, c); }

  // ---------- FI-relé ----------
  // d.idn, d.rtype: érzékenység, típus; on, ang: a kar állása (1 fent, -1 lent)
  function buildFi(d, g, on, ang) {
    var W = g.W, h = W / 2, zb = g.zb, bh = g.y1 - g.y0; housing(d, g, d.poles);
    // jobb oldalt a kar és a T gomb, balra a felirat; keskeny készüléken a felirat felül van
    var slim = W < 34, pw = slim ? Math.min(12, W * .5) : Math.min(16.4 * g.k, W * .4), tr = slim ? Math.min(2.6, W * .1) : 5.6 * g.k, L = slim ? -W * .12 : h - 2.6 - pw / 2;
    var p0 = g.y0 + 1.5, p1 = slim ? g.y0 + bh * .56 : g.y1 - 3.4 - 2 * tr - 1.2, py = (p0 + p1) / 2, lk = Math.min(g.k, (p1 - p0) / 26), pz = zb - 3;
    box([L - pw / 2, p0, zb - .6], [L + pw / 2, p1, zb + .5], DARK, .4); box([L - pw / 2 + 1.4 * g.k, p0 + 1.3 * g.k, zb], [L + pw / 2 - 1.4 * g.k, p1 - 1.3 * g.k, zb + .8], WELL, .3);
    var lw = pw * .34;
    box([L - lw, py - 3.6 * lk, pz], [L + lw, py + 3.6 * lk, pz + 15 * lk], LEVER, 1.1 * lk, tilt(ang, py, pz));
    var tx = slim ? L + pw / 2 + tr + 1.6 : L, ty = slim ? py : g.y1 - 3 - tr;
    cyl(tx, ty, zb - .5, zb + .7, tr, [.74, .75, .75]); cyl(tx, ty, zb, zb + 2.6 * g.k, tr * .8, BLUE);
    // árnyék a kar alatt, állásjelző a kar szabad oldalán, T a gombon
    var iy = on ? p0 + 1.7 * g.k : p1 - 1.7 * g.k - 5.6 * lk;
    quad(L - lw + .4, L + lw + 1.6 * g.k, on ? py - 7 * lk : p0 + 1.3, on ? py + 2 : py - 6 * lk, zb + .85, SHADE);
    text(L - pw / 2 + 2 * g.k, L + pw / 2 - 2 * g.k, iy, iy + 5.6 * lk, zb + .9, [[on ? 'I  BE' : 'O  KI', 1, '#fff']], { bg: on ? '#C5302B' : '#2F8A4B', fill: .75 });
    text(tx - tr * .6, tx + tr * .6, ty - tr * .6, ty + tr * .6, zb + 2.6 * g.k + .06, [['T', 1, '#fff']]);
    var mA = [d.idn + ' mA', g.deep ? 1.1 : 1.25, '#1F2937'], In = [d.In + ' A', 1.1, '#1F5F9C'], ty_ = ['Típus ' + d.rtype, .85, '#374151'];
    text(-h + 2.4, slim ? h - 2 : L - pw / 2 - 1.6, slim ? p1 + 1 : g.y0 + 1.6, g.y1 - 3, zb + .12, g.deep ? [['FI-relé', 1, '#1F2937'], In, mA, ty_, [d.poles + 'P', .85, '#4B5563']] : [mA, In, ty_], { left: true, max: [1000, 560] });
  }

  // ---------- Kismegszakító és billenőkaros főkapcsoló ----------
  // A karok és a jelek helye: 1 modulon (vagy 1 pólusnál) a karok mellett jobbra van az áramkör száma és az FI jele, különben két pólus között.
  // x: a karok közepe, lw: egy kar félszélessége mm-ben; mid: a jelek közepe a szélesség arányában; solo: a jelek a kar mellett
  function mcbLayout(d, W) {
    var n = d.poles, one = d.modules === 1, solo = one || n === 1, col = W / n, gw = one ? Math.min(W * .34, 13) : 13, x = [], L = one ? -W / 2 + W * .06 + gw / 2 : 0;
    for (var i = 0; i < n; i++) x.push(solo ? L + gw * ((i + .5) / n - .5) : -W / 2 + col * (i + .5));
    return { x: x, solo: solo, lw: (solo ? gw / n : Math.min(13, col * .5)) / 2, mid: solo ? ((L + gw / 2) / W + 1.5) / 2 : Math.floor(n / 2) / n };
  }
  function buildSwitch(grip, lines) {
    return function (d, g, on, ang) {
      var h = g.W / 2, l = g.deep ? { x: mcbLayout({ poles: d.poles, modules: 9 }, g.W).x, lw: Math.min(13, g.W / d.poles * .62) / 2 } : mcbLayout(d, g.W);
      housing(d, g, d.poles); levers(l.x, l.lw, g.y0 + (g.deep ? 2.4 : 1.1), g.lt, g, on, ang, { grip: grip });
      if (g.deep) text(-h + 1.6, h - 1.6, g.lt + 1.2, g.y1 - 3, g.zb + .12, lines(d), { max: [1000, 440] });
    };
  }

  // ---------- Forgókaros főkapcsoló ----------
  // x, k: a kar tengelyének helye és a méretaránya
  function turnLayout(d, W, k) { var one = d.modules === 1, x = one ? .3 : d.modules === 2 ? .66 : .52; return { one: one, x: x, k: Math.min(one ? k * .7 : k, (W * (1 - x) - 1) / (one ? 24 : 18)) }; }
  function buildTurn(d, g, on, ang) {
    var W = g.W, h = W / 2, zb = g.zb, l = turnLayout(d, W, g.deep ? 1 : .72), k = l.k, x = -h + l.x * W, y = g.deep ? 4.5 : g.at(l.one ? 78 : 67, zb), z = zb + .5, th = -(ang + 1) * Math.PI / 4, w = Math.min(18 * k, x + h - 1);
    housing(d, g, d.poles, { body: SLATE, top: SLATE2, dark: true });
    // fehér I és zöld O mező a kar körül
    var t = Math.min(y + 15.2 * k, g.y1 - 2.8), b = Math.max(y - 15.5 * k, g.y0 + 1.2);
    box([x - w, y - 1, zb - .5], [x + 18 * k, t, z], WHITE, .2); box([x - w, b, zb - .5], [x - 2 * k, y - 1, z], GREEN, .2);
    text(x + 9.6 * k, x + 17 * k, t - 9 * k, t - 1.2 * k, z + .05, [['I', 1, '#1F2937']]); text(x - w + .4 * k, x - w + 7.6 * k, y - 10 * k, y - 2 * k, z + .05, [['O', 1, '#fff']]);
    cyl(x, y, z, z + 5 * k, 10.4 * k, [.17, .18, .2]); slab(capsule(x, y, 9 * k, 3.9 * k, 21 * k, th), z + 3 * k, z + 13 * k, 1.6 * k, BLACK);
    var p = function (r, s) { return [x - Math.cos(th) * r * k - Math.sin(th) * s * k, y - Math.sin(th) * r * k + Math.cos(th) * s * k]; };
    slab([p(7.6, 0), p(3.4, -2), p(3.4, 2)], z + 12 * k, z + 13.15 * k, 0, WHITE); // a kar túlsó végén a mutató
    if (g.deep) { if (d.modules > 2) text(-h + 3, x - w - 2.5, -8, g.y1 - 4, zb + .12, [[d.In + ' A', 1.5, '#fff'], [d.pole, 1.1, '#D1D5DB']], { max: [480, 340] }); else text(-h + 1.6, l.one ? h - 1.6 : x - 5 * k, g.y0 + 1.5, g.y0 + 8, zb + .12, [[d.In + ' A', 1, '#fff']]); }
  }

  // ---------- Túlfeszültség-levezető ----------
  // Pólusonként egy betét ovális állapotjelzővel; a PE oldali (N-PE) betété színtelen
  function buildSpd(d, g) {
    var W = g.W, n = d.top.length, col = W / n, zb = g.zb, ow = Math.min(10, col * .62), oh = ow * .6, y = g.deep ? 14 : g.at(57, zb);
    housing(d, g, n, { body: GRAY, top: GRAY2, split: true, base: true });
    d.top.forEach(function (p, i) {
      var m = -W / 2 + col * (i + .5), last = i === n - 1, w = Math.min(col / 2 - 1.6, 12);
      oval(m, y, ow, oh, zb, last ? [.6, .62, .64] : [.42, .5, .45], last ? [.94, .94, .93] : GREEN);
      if (g.deep) text(m - w, m + w, -12, 8, zb + .12, [['SPD', 1, '#4B5563'], [d.q.cls, 1.15, '#1F2937'], [last ? 'N-PE' : p.n + '-N', .95, '#4B5563']], { max: [330, 280] });
    });
  }

  // ---------- FI/kismegszakító kombi ----------
  // Fázisonként egy fekete kar közös fogóval, mellette az FI fehér karja; x: a fekete karok közepe, fx: az FI-karé mm-ben, end: innen jobbra vannak a jelek
  function kombiLayout(d, W) {
    var n = d.poles === 4 ? 3 : 1, slim = d.modules === 1, end = slim ? .46 : n === 3 ? .7 : .62, a = W * .05, p = (end * W - a) / (n + .8), x = [];
    for (var i = 0; i < n; i++) x.push(-W / 2 + a + p * (i + .5));
    return { x: x, fx: -W / 2 + a + p * (n + .4), lw: Math.min(9, p * .74) / 2, fw: Math.min(7, p * .56) / 2, end: end, slim: slim };
  }
  function buildKombi(d, g, on, ang) {
    var W = g.W, h = W / 2, zb = g.zb, l = kombiLayout(d, W), p0 = g.y0 + (g.deep ? 2.4 : 1.1), p1 = g.lt - (g.deep ? 2 : 0), py = (p0 + p1) / 2, k = (p1 - p0) / 26, pz = zb - 2;
    housing(d, g, d.poles, { body: GRAY, top: GRAY2 });
    levers(l.x, l.lw, p0, p1, g, on, ang, { grip: BLACK, tie: 'wide' });
    // FI-kar: kioldva a piros mező látszik fölötte
    box([l.fx - l.fw, p0, zb - .6], [l.fx + l.fw, p1, zb + .4], [.72, .73, .74], .3); box([l.fx - l.fw + .5, p0 + .8, zb], [l.fx + l.fw - .5, py, zb + .6], WHITE, .1); box([l.fx - l.fw + .5, py, zb], [l.fx + l.fw - .5, p1 - .8, zb + .6], RED, .1);
    box([l.fx - l.fw * .8, py - 3 * k, pz], [l.fx + l.fw * .8, py + 3 * k, pz + 13 * k], WHITE, Math.min(k, l.fw * .3), tilt(ang, py, pz));
    if (!l.slim || g.deep) {
      var w = g.deep ? Math.min(9, W * .3) : Math.min(6.4, W * .17), x = g.deep ? h - Math.max(W * .2, 6) : h - w / 2 - 1.8, y = g.deep ? 13.5 : g.at(58.5, zb);
      oval(x, y, w, w * .62, zb, [.55, .57, .6], WHITE); text(x - w * .22, x + w * .22, y - w * .26, y + w * .26, zb + .95, [['T', 1, '#374151']]);
      if (g.deep) text(-h + 2.6, x - w / 2 - 2, p1 + 1.4, g.y1 - 3.2, zb + .12, [[d.label, 1.5, '#1F2937']].concat(l.slim ? [] : [[d.q.idn + ' mA  ' + d.q.rtype, 1, '#1F5F9C'], [d.q.kA + ' kA', .8, '#374151']]), { left: true, max: [700, 440] });
    }
  }

  // ---------- Fogyasztásmérő ----------
  function buildMeter(d, g) {
    var W = g.W, h = W / 2, zb = g.zb, slim = d.modules === 1, D = g.deep; housing(d, g, 1, { body: WHITE2, top: WHITE });
    var at = function (px, mm) { return D ? mm : g.at(px, zb); }, x = function (f) { return -h + f * W; }, a = x(slim ? .1 : .57), b = x(slim ? .9 : .94), y0 = at(slim ? 59.6 : 70, slim ? 8 : 3), y1 = at(slim ? 51.2 : 53, slim ? 17.5 : 16.5);
    box([a - .9, y0 - .9, zb - .5], [b + .9, y1 + .9, zb + .5], [.62, .64, .66], .3); box([a, y0, zb], [b, y1, zb + .7], LCD, .1);
    text(a + .6, b - .6, y0 + .3, y1 - .3, zb + .75, D ? [['0000.0', 1.5, '#2A331C'], ['kWh', .8, '#2A331C']] : [['0000.0', 1, '#2A331C']], { fill: .9 });
    var by = at(slim ? 76.2 : 81, slim ? -13 : -10.5), bw = Math.min(6.5, W * (slim ? .15 : .1)) / 2, bh = D ? 1.7 : 1.35;
    (slim ? [.44, .65, .86] : [.61, .755, .9]).forEach(function (f) { box([x(f) - bw, by - bh, zb - .3], [x(f) + bw, by + bh, zb + 1.2], [.58, .6, .63], .4); });
    [LED, RED].forEach(function (c, i) { var lx = slim ? x(.13 + .15 * i) : x(.49), ly = slim ? by : (y0 + y1) / 2 + (i ? -1 : 1) * (y1 - y0) * .26, r = Math.min(1.5, W * .05); box([lx - r, ly - r, zb - .3], [lx + r, ly + r, zb + .5], DARK, .1); box([lx - r * .6, ly - r * .6, zb], [lx + r * .6, ly + r * .6, zb + .7], c, .1); });
    if (!D) return;
    var L = [[d.q.ph, 1.2, '#1F2937']]; if (d.q.ph === '3F' && d.q.In) L.push([d.q.In + ' A', 1, '#1F5F9C']); if (d.q.mid === 'igen') L.push(['MID', .9, '#374151']);
    if (slim) text(-h + 2, h - 2, -9, 5, zb + .12, L, { fill: .8 }); else text(-h + 4, x(.42), -14, 16.5, zb + .12, [['Fogyasztásmérő', .8, '#374151']].concat(L), { left: true, max: [640, 480] });
  }

  // ---------- Készüléktípusok ----------
  // Új típus felvétele: egy sor ide, a fenti építőelemekből összerakott build függvénnyel. A többi (gyorsítótár, forgatás, kapcsoló, nyomtatás) innen dolgozik.
  // name: megnevezés a forgatható nézetben, about(d): az adatai; lever: van kapcsolható kar; key(d): ami a méreten és a pólusszámon túl a szekrényrajz képén is látszik;
  // place(d, W, w): a lap saját szövegeinek és jeleinek helye a képen (W mm, w képpont széles készüléknél): { jel: [közepe %-ban, felső széle képpontban, betűméret] },
  // jel: t, c = felirat, no = kör száma, fib = FI jele, nofeed = ✕, mark = hibajel; ami nincs benne, az a képen nem jelenik meg. sw: a karos készülékek régebbi elrendezése (app.css)
  var fits = function (px, w, share, n) { return Math.max(7, Math.min(px, w * share / n / .64)); }; // betűméret, amellyel n betű elfér a szélesség share részén
  var TYPES = {
    fi: { name: 'FI-relé', lever: true, build: buildFi, key: function (d) { return [d.In, d.idn, d.rtype]; }, about: function (d) { return [d.poles + ' pólus', d.In + ' A', d.idn + ' mA', d.rtype + ' típus']; } },
    mcb: { name: 'Kismegszakító', lever: true, sw: true, build: buildSwitch(GRIP, function (d) { return [[d.label, 1.5, '#1F2937'], [d.pole + '  ' + d.kA + ' kA', .6, '#4B5563']]; }), about: function (d) { return [d.pole, d.label, d.kA + ' kA']; } },
    fokapcsolo: { name: 'Főkapcsoló', lever: true, sw: true, build: buildSwitch(RED2, function (d) { return [[d.In + ' A', 1.5, '#1F2937'], [d.pole, .8, '#4B5563']]; }), about: function (d) { return [d.pole, d.In + ' A']; } },
    forgo: { name: 'Forgókaros főkapcsoló', lever: true, dark: true, build: buildTurn, about: function (d) { return [d.pole, d.In + ' A']; }, place: function (d, W, w) {
      var l = turnLayout(d, W, .72), n = d.poles, side = (1 + l.x) / 2 * 100 + 7, L = (l.x - 18 * l.k / W) * 50;
      return l.one ? { t: [50, 49.5, fits(12, w, .96, 5)], fib: [74, 78.5], nofeed: [n > 1 ? 50 : 74, n > 1 ? 28.5 : 65] } : d.modules === 2 ? { t: [L, 53, fits(14, w, L / 50, 5)], fib: [L, 75], nofeed: [50, n > 1 ? 28.5 : 91] } : { t: [L, 54, fits(16, w, L / 50, 5)], fib: [L, 75], nofeed: [n > 1 ? Math.floor(n / 2) / n * 100 : side, n > 1 ? 28.5 : 66] };
    } },
    spd: { name: 'Túlfeszültség-levezető', build: buildSpd, about: function (d) { return [d.pole, d.q.cls]; }, place: function (d, W, w) {
      var n = d.top.length, c = 100 / n; return { t: [c / 2, 64.5, fits(14, w, .96 / n, 5)], c: [c / 2, 77, 9], fib: [c * 1.5, 71], nofeed: [50, 28.5] };
    } },
    kombi: { name: 'FI/kismegszakító kombi', lever: true, build: buildKombi, about: function (d) { return [d.pole, d.label, d.q.idn + ' mA', d.q.rtype + ' típus', d.q.kA + ' kA']; }, place: function (d, W, w) {
      var l = kombiLayout(d, W), r = (1 + l.end) * 50, wide = d.modules > 2; return l.slim ? { t: [50, 51, fits(14, w, .9, 3)], no: [r, 66.5], fib: [r, 78.5], nofeed: [50, 28.5] } : { t: [wide ? 15 : 21, 51, fits(16, w, wide ? .24 : .36, 3)], c: [wide ? 45 : 58, 52.5, fits(10, w, .33, 5)], no: [r, 66.5], fib: [r, 78.5], nofeed: [50, 28.5] };
    } },
    almero: { name: 'Fogyasztásmérő', build: buildMeter, about: function (d) { return [d.q.ph].concat(d.q.ph === '3F' && d.q.In ? d.q.In + ' A' : [], d.q.mid === 'igen' ? 'MID' : []); }, place: function (d, W, w) {
      return d.modules === 1 ? { t: [35.5, 59.7, fits(12, w, .64, 3)], c: [84, 60.7, fits(10, w, .3, 2)], fib: [50, 79.3], nofeed: [50, 28.5] } : { t: [23, 50.5, 15], c: [23, 65, 11], fib: [23, 78.5], nofeed: [50, 28.5] };
    } }
  };
  function build(d, g, on, ang) { D = []; Q = []; wipe(); TYPES[d.kind].build(d, g, on, ang); var gl = G.gl; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, G.tex); gl.generateMipmap(gl.TEXTURE_2D); }
  function upload() { var gl = G.gl; gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D.concat(Q)), gl.DYNAMIC_DRAW); }
  function draw(w, h, M, R) {
    var gl = G.gl, n = D.length / S; if (G.cv.width !== w || G.cv.height !== h) { G.cv.width = w; G.cv.height = h; }
    gl.viewport(0, 0, w, h); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(G.M, false, M); gl.uniformMatrix3fv(G.R, false, R);
    gl.uniform1f(G.X, 0); gl.drawArrays(gl.TRIANGLES, 0, n); gl.depthMask(false); gl.uniform1f(G.X, 1); gl.drawArrays(gl.TRIANGLES, n, Q.length / S); gl.depthMask(true);
    stat.draws++;
  }

  // ---------- Kép a szekrényrajzba ----------
  // Szemből, kissé felülről, párhuzamos vetítéssel: a készülék körvonala így pontosan a modulhely téglalapja.
  // A mm-ben mért szélesség a hely arányát követi, ezért a csavarok kerekek maradnak, és a csatlakozópontok alatti oszlopok a pontokhoz igazodnak.
  var TILT = 17 * Math.PI / 180, cs = Math.cos(TILT), sn = Math.sin(TILT), Z0 = 16;
  function cabinetGeom(w, h) {
    var s = h / (85 * cs + (46 - Z0) * sn), k = h / 132, zb = 60;
    function at(px, z) { return 42.5 + ((z - Z0) * sn - px * k / s) / cs; } // a képpontban (132 képpontos magasságnál) megadott hely y értéke z mélységben
    return { at: at, W: w / s, z0: Z0, zb: zb, yt: at(34.5, 47), yb: at(98, 47), y0: at(90, zb), y1: at(48, zb), lt: at(66.5, zb), sc: .74, k: .68 };
  }
  // Az FI-n kívül a feliratok és jelek a lap saját szövegei (app.css), ezért az azonos fajtájú és méretű készülékek egyetlen képet használnak
  var cache = {}, order = [];
  function image(d, w, h, dpr) {
    var T = TYPES[d.kind], key = [d.kind, d.poles, d.modules].concat(T.key ? T.key(d) : [], [Math.round(w * dpr), Math.round(h * dpr), dpr]).join('|'), hit = cache[key]; if (hit) return hit;
    if (!start()) return null;
    var t0 = performance.now(), W = Math.round(w * dpr), H = Math.round(h * dpr), ss = Math.min(2, 4096 / Math.max(W, H)), g = cabinetGeom(w, h);
    build(d, g, true, 1); upload();
    var tall = 85 * cs + (46 - Z0) * sn, mid = (-46 * sn - Z0 * sn) / 2;
    draw(Math.round(W * ss), Math.round(H * ss), [2 / g.W, 0, 0, 0, 0, 2 * cs / tall, -sn / 120, 0, 0, -2 * sn / tall, -cs / 120, 0, 0, -2 * mid / tall, 0, 1], [1, 0, 0, 0, cs, sn, 0, -sn, cs]);
    if (G.gl.isContextLost()) return null;
    var out = document.createElement('canvas'), x = out.getContext('2d'); out.width = W; out.height = H; x.imageSmoothingQuality = 'high'; x.drawImage(G.cv, 0, 0, W, H);
    cache[key] = out; order.push(key); if (order.length > 40) delete cache[order.shift()]; // a legrégebbi kép kiesik
    if (stat.first === null) stat.first = Math.round(performance.now() - t0);
    return out;
  }
  function density() { return Math.max(2, Math.min(3, window.devicePixelRatio || 1)); }
  var kept = {}; // készülékenként a legutóbb kirakott vászon és a képe
  // els: a készülékek elemei; dataOf(el): a terv adatai. A 2D előlap a lapon marad (nyomtatáshoz), a képernyőn az app.css rejti el.
  function paint(els, dataOf) {
    if (!els.length || !start()) return;
    var dpr = density(), next = {};
    els.map(function (el) { return { el: el, w: el.offsetWidth, h: el.offsetHeight }; }).forEach(function (q) {
      if (!q.w || !q.h) return;
      var d = dataOf(q.el), img = image(d, q.w, q.h, dpr); if (!img) return;
      var T = TYPES[d.kind], W = cabinetGeom(q.w, q.h).W, c = q.el.classList;
      if (T.sw) {
        var l = mcbLayout(d, W); c.add('v3sw'); q.el.style.setProperty('--mid', (l.mid * 100).toFixed(2) + '%');
        c.toggle('solo', l.solo); c.toggle('p1', d.poles === 1); c.toggle('tight', !l.solo && q.w / d.poles < 40);
      } else if (T.place) {
        var at = T.place(d, W, q.w); c.add('v3at'); c.toggle('v3dark', !!T.dark);
        ['t', 'c', 'no', 'fib', 'nofeed'].forEach(function (k) { var a = at[k]; c.toggle('no-' + k, !a); if (a) { q.el.style.setProperty('--at-' + k + '-x', a[0].toFixed(2) + '%'); q.el.style.setProperty('--at-' + k + '-y', a[1] + 'px'); if (a[2]) q.el.style.setProperty('--at-' + k + '-z', a[2].toFixed(1) + 'px'); } });
      }
      // újrarajzolás után ugyanaz a kész vászon kerül vissza, másolás nélkül
      var id = q.el.getAttribute('data-id'), was = kept[id], now = q.el.querySelector('.v3');
      if (was && was.img === img) { if (was.cv !== now) { if (now) now.remove(); q.el.insertBefore(was.cv, q.el.firstChild); } } else was = { img: img, cv: put(q.el, img) };
      next[id] = was; q.el.classList.add('d3');
    });
    kept = next;
  }
  function put(el, img) {
    var c = el.querySelector('.v3'); if (!c) { c = document.createElement('canvas'); c.className = 'v3'; c.setAttribute('aria-hidden', 'true'); el.insertBefore(c, el.firstChild); }
    c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); return c;
  }
  // A lemásolt elem vászna üres: a húzott készülék képe az eredetiről kerül rá
  function copy(from, to) { var a = from.querySelector('.v3'); if (a) put(to, a); }

  // ---------- Forgatható nézet ----------
  var open = null;
  function close() { if (open) open(); }
  // d: a terv adatai, d.modules a szélesség modulban; title, sub: a fejléc szövege; onClose: bezárás után fut
  function rotate(d, title, sub) {
    close(); if (!start()) return false;
    var T = TYPES[d.kind], W = 18 * d.modules, g = { W: W, deep: true, zb: 68, yt: 30.5, yb: -30.5, y0: -22.4, y1: 22.4, lt: 4, sc: .9, k: 1 };
    var box_ = document.createElement('dialog'); box_.className = 'v3-dlg'; box_.setAttribute('aria-label', T.name + ' forgatása 3D-ben');
    box_.innerHTML = '<div class="v3-head"><h2></h2><button type="button" class="btn" data-v3="close">Bezárás</button></div><canvas tabindex="0" role="img"></canvas>' +
      '<p class="note">Húzd az ujjad a forgatáshoz, két ujjal nagyíthatsz.</p><div class="v3-foot">' + (T.lever ? '<button type="button" class="btn primary" data-v3="lever">Lekapcsolás</button>' : '') + '<button type="button" class="btn" data-v3="in">Nagyítás</button><button type="button" class="btn" data-v3="out">Kicsinyítés</button><button type="button" class="btn" data-v3="home">Alapnézet</button></div>';
    var h2 = box_.querySelector('h2'), small = document.createElement('span'); h2.textContent = title; small.textContent = sub; h2.appendChild(small);
    var cv = box_.querySelector('canvas'), x = cv.getContext('2d'), yaw, pit, zm, on = true, ang = 1, raf = 0, stale = true, ps = {}, pd = 0, still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    function home() { yaw = .5; pit = .32; zm = 1; }
    function clampZoom(z) { zm = Math.max(.6, Math.min(3, z)); }
    function tiltBy(v) { pit = Math.max(-1.4, Math.min(1.4, pit + v)); }
    function ask() { if (!raf) raf = requestAnimationFrame(frame); }
    function frame() {
      raf = 0; var to = on ? 1 : -1;
      if (ang !== to) { ang += (to - ang) * .35; if (still || Math.abs(to - ang) < .02) ang = to; stale = true; }
      var r = Math.min(2, window.devicePixelRatio || 1), w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r); if (!w || !h) return;
      if (!start()) { close(); return; }
      if (stale) { build(d, g, on, ang); upload(); stale = false; }
      var cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pit), sx = Math.sin(pit), R = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy], asp = w / h, fo = 3.4, far = 1200, near = 40, t = [0, 1, 2].map(function (i) { return -R[6 + i] * 34; });
      t[2] -= (Math.max(225, (W * .45 + 34) * 3.4 / asp) + 35) / zm;
      var A = (far + near) / (near - far), B = 2 * far * near / (near - far), M = [];
      for (var j = 0; j < 4; j++) { var a = j < 3 ? [R[j * 3], R[j * 3 + 1], R[j * 3 + 2], 0] : [t[0], t[1], t[2], 1]; M.push(a[0] * fo / asp, a[1] * fo, a[2] * A + a[3] * B, -a[2]); }
      draw(w, h, M, R); cv.width = w; cv.height = h; x.drawImage(G.cv, 0, 0);
      cv.setAttribute('aria-label', '3D ' + (/^FI/.test(T.name) ? T.name : T.name.charAt(0).toLowerCase() + T.name.slice(1)) + ': ' + T.about(d).concat(T.lever ? on ? 'bekapcsolva' : 'kikapcsolva' : []).join(', '));
      if (ang !== to) ask();
    }
    cv.addEventListener('pointerdown', function (e) { ps[e.pointerId] = [e.clientX, e.clientY]; pd = 0; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* nem kritikus */ } });
    cv.addEventListener('pointermove', function (e) {
      var o = ps[e.pointerId], k = Object.keys(ps); if (!o) return;
      if (k.length === 1) { yaw += (e.clientX - o[0]) * .01; tiltBy((e.clientY - o[1]) * .01); }
      ps[e.pointerId] = [e.clientX, e.clientY];
      if (k.length > 1) { var a = ps[k[0]], b = ps[k[1]], l = Math.sqrt(Math.pow(a[0] - b[0], 2) + Math.pow(a[1] - b[1], 2)); if (pd) clampZoom(zm * l / pd); pd = l; }
      ask();
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { cv.addEventListener(n, function (e) { delete ps[e.pointerId]; pd = 0; }); });
    cv.addEventListener('wheel', function (e) { e.preventDefault(); clampZoom(zm * Math.exp(-e.deltaY * .001)); ask(); }, { passive: false });
    box_.addEventListener('keydown', function (e) {
      e.stopPropagation(); if (e.target !== cv) return; // a terv gyorsbillentyűi (visszavonás, törlés) közben ne működjenek
      var k = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.12], ArrowDown: [0, .12] }[e.key]; if (k) { e.preventDefault(); yaw += k[0]; tiltBy(k[1]); ask(); }
    });
    box_.addEventListener('click', function (e) {
      var b = e.target.closest('[data-v3]'), a = b && b.getAttribute('data-v3'); if (!a) return;
      if (a === 'close') { close(); return; }
      if (a === 'lever') { on = !on; stale = true; b.textContent = on ? 'Lekapcsolás' : 'Felkapcsolás'; }
      if (a === 'in') clampZoom(zm * 1.3); if (a === 'out') clampZoom(zm / 1.3); if (a === 'home') home();
      ask();
    });
    function shut() { if (open !== shut) return; open = null; window.removeEventListener('resize', ask); cancelAnimationFrame(raf); raf = -1; if (box_.open && box_.close) box_.close(); box_.remove(); }
    box_.addEventListener('close', shut);
    document.body.appendChild(box_); home(); open = shut; window.addEventListener('resize', ask);
    try { box_.showModal(); } catch (e) { box_.setAttribute('open', ''); }
    ask(); return true;
  }

  window.View3D = { has: function (kind) { return Object.prototype.hasOwnProperty.call(TYPES, kind); }, ready: function () { return !!start(); }, paint: paint, copy: copy, rotate: rotate, close: close, stat: stat };
})();
