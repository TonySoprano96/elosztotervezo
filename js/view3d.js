/* Elosztószekrény-tervező – 3D megjelenítő (FI-relé és kismegszakító), külső könyvtár nélkül.
   Egyetlen, a lapra nem kitett WebGL-vászon rajzol mindent; a kész kép sima 2D vászonra kerül, így készülékenként nincs külön
   WebGL-környezet, és folyamatos rajzolás sincs. Ha a böngészőben nincs WebGL, minden hívás üresen tér vissza: marad a 2D rajz. */
(function () {
  'use strict';
  var S = 11; // számok csúcsonként: hely, irány, szín, textúrahely
  var BODY = [.95, .95, .925], TOP = [.99, .99, .965], DARK = [.13, .15, .18], WELL = [.20, .22, .26], LEVER = [.95, .52, .13], GRIP = [.56, .61, .68], STEEL = [.66, .69, .72], HOLE = [.10, .11, .12], BLUE = [.16, .40, .66];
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

  // ---------- Közös ház: pólusonként egy oszlop, fent és lent csavarral, elöl kiálló középrész ----------
  // d: a terv adatai { kind, poles, modules, In, names: a pontok neve, color }; g: a méretek
  function buildBody(d, g) {
    var n = d.poles, W = g.W, h = W / 2, col = W / n, sc = Math.min(g.sc, col / 14), zb = g.zb, i;
    D = []; Q = [];
    if (g.deep) prism(-h + .3, h - .3, [[-42, 30.5], [42, 30.5]], [[-42, 0], [-18, 0], [-17.99, 6.3], [17.99, 6.3], [18, 0], [42, 0]], BODY);
    else box([-h + .3, -42.2, g.z0], [h - .3, 42.2, 40], DARK, 0); // az oszlopok közti rés mögött
    for (i = 0; i < n; i++) {
      var x = -h + col * i, m = x + col / 2;
      box([x + .12, -42.5, g.deep ? 30 : g.z0], [x + col - .12, 42.5, 46], BODY, .9);
      [g.yb, g.yt].forEach(function (y, k) {
        var s = k ? 1 : -1, w = Math.min(5, col * .3);
        cyl(m, y, 45.9, 48.4, 6.1 * sc, TOP, 4.9 * sc, [.5, .5, .49]); cyl(m, y, 45.9, 46.1, 4.9 * sc, HOLE); cyl(m, y, 46, 47.2, 4.1 * sc, STEEL);
        box([m - 3.2 * sc, y - .55 * sc, 47], [m + 3.2 * sc, y + .55 * sc, 47.3], HOLE, 0); box([m - .55 * sc, y - 3.2 * sc, 47], [m + .55 * sc, y + 3.2 * sc, 47.3], HOLE, 0);
        box([m - w, Math.min(s * 42.3, s * 42.7), 32], [m + w, Math.max(s * 42.3, s * 42.7), 42], HOLE, 0); box([m - w * .72, Math.min(s * 42.3, s * 42.9), 33.5], [m + w * .72, Math.max(s * 42.3, s * 42.9), 36], STEEL, 0);
        quad(m - 7.6 * sc, m + 8.6 * sc, y - 9 * sc, y + 7 * sc, 46.05, [780, 660, 960, 840]);
        if (g.deep) quad(m - 3.4, m + 3.4, s > 0 ? 37 : -41.2, s > 0 ? 41.2 : -37, 46.1, [i * 170, 860, i * 170 + 160, 960]);
      });
    }
    box([-h + .5, g.y0, 40], [h - .5, g.y1, zb], TOP, 1.3); // kiálló középrész
    box([-h + 1.7, g.y1 - 2.2, zb - 1], [h - 1.7, g.y1 - 1.3, zb + .25], d.color, 0); // a készülékfajta színe, mint a 2D rajzon
    quad(-h + .3, h - .3, Math.max(-41.6, g.y0 - (zb - 46) * .8 - 5), g.y0 + .5, 46.12, [540, 660, 740, 840]);
  }
  function build(d, g, on, ang) { buildBody(d, g); (d.kind === 'mcb' ? buildMcb : buildFi)(d, g, on, ang); }
  function tilt(ang, py, pz) { var th = ang * .62, ca = Math.cos(th), sa = Math.sin(th); return function (p) { var y = p[1] - py, z = p[2] - pz; return [p[0], py + y * ca + z * sa, pz - y * sa + z * ca]; }; }

  // ---------- FI-relé ----------
  // d.idn, d.rtype: érzékenység, típus; on, ang: a kar állása (1 fent, -1 lent)
  function buildFi(d, g, on, ang) {
    var W = g.W, h = W / 2, zb = g.zb, bh = g.y1 - g.y0;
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
    quad(L - lw + .4, L + lw + 1.6 * g.k, on ? py - 7 * lk : p0 + 1.3, on ? py + 2 : py - 6 * lk, zb + .85, [540, 660, 740, 840]);
    quad(L - pw / 2 + 2 * g.k, L + pw / 2 - 2 * g.k, iy, iy + 5.6 * lk, zb + .9, [0, 660, 300, 800]);
    quad(tx - tr * .55, tx + tr * .55, ty - tr * .6, ty + tr * .6, zb + 2.6 * g.k + .06, [320, 660, 470, 820]);
    var a = -h + 2.4, b = slim ? h - 2 : L - pw / 2 - 1.6, c0 = slim ? p1 + 1 : g.y0 + 1.6, c1 = g.y1 - 3, R = Math.min(1024 / (b - a), 640 / (c1 - c0));
    quad(a, b, c0, c1, zb + .12, [0, 0, (b - a) * R, (c1 - c0) * R]);
    paintTexture(d, g, on, (b - a) * R, (c1 - c0) * R);
  }

  // ---------- Kismegszakító ----------
  // A karok és a jelek helye: 1 modulon (vagy 1 pólusnál) a karok mellett jobbra van az áramkör száma és az FI jele, különben két pólus között.
  // x: a karok közepe, lw: egy kar félszélessége mm-ben; mid: a jelek közepe a szélesség arányában; solo: a jelek a kar mellett
  function mcbLayout(d, W) {
    var n = d.poles, one = d.modules === 1, solo = one || n === 1, col = W / n, gw = one ? Math.min(W * .34, 13) : 13, x = [], L = one ? -W / 2 + W * .06 + gw / 2 : 0;
    for (var i = 0; i < n; i++) x.push(solo ? L + gw * ((i + .5) / n - .5) : -W / 2 + col * (i + .5));
    return { x: x, solo: solo, lw: (solo ? gw / n : Math.min(13, col * .5)) / 2, mid: solo ? ((L + gw / 2) / W + 1.5) / 2 : Math.floor(n / 2) / n };
  }
  function buildMcb(d, g, on, ang) {
    var h = g.W / 2, zb = g.zb, l = g.deep ? { x: mcbLayout({ poles: d.poles, modules: 9 }, g.W).x, lw: Math.min(13, g.W / d.poles * .62) / 2 } : mcbLayout(d, g.W);
    var p0 = g.y0 + (g.deep ? 2.4 : 1.1), p1 = g.lt, py = (p0 + p1) / 2, k = (p1 - p0) / 26, pz = zb - 2, tf = tilt(ang, py, pz), top = pz + 13 * k, e = Math.min(1, l.lw * .3);
    l.x.forEach(function (x) {
      box([x - l.lw, p0, zb - .6], [x + l.lw, p1, zb + .4], DARK, .3); box([x - l.lw + e, p0 + e, zb], [x + l.lw - e, p1 - e, zb + .6], WELL, .2);
      box([x - l.lw * .74, py - 4 * k, pz], [x + l.lw * .74, py + 4 * k, top], GRIP, Math.min(1.1 * k, l.lw * .2), tf);
      quad(x - l.lw + e, x + l.lw - e, on ? p0 + e : p1 - e - 4.8 * k, on ? p0 + e + 4.8 * k : p1 - e, zb + .65, [0, 660, 300, 800]);
    });
    if (d.poles > 1) box([l.x[0], py - 1.5 * k, top - 3.4 * k], [l.x[d.poles - 1], py + 1.5 * k, top - .6 * k], GRIP, .3, tf); // közös összekötő
    var a = -h + 1.6, b = h - 1.6, c0 = p1 + 1.2, c1 = g.y1 - 3, R = Math.min(1024 / (b - a), 640 / (c1 - c0));
    if (g.deep) quad(a, b, c0, c1, zb + .12, [0, 0, (b - a) * R, (c1 - c0) * R]);
    paintTexture(d, g, on, (b - a) * R, (c1 - c0) * R);
  }

  function paintTexture(d, g, on, w, h) {
    var c = G.tex, x = c.getContext('2d'), gl = G.gl; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 1024, 1024); x.textBaseline = 'middle'; x.textAlign = 'left';
    function font(z, b) { x.font = (b ? '800 ' : '600 ') + z + 'px Inter, Arial, sans-serif'; }
    // a sorok a rendelkezésre álló helyet töltik ki: [szöveg, arány, félkövér, szín]
    var mcb = d.kind === 'mcb', lines = mcb ? !g.deep ? [] : [[d.label, 1.5, 1, '#1F2937'], [d.pole + '  ' + d.kA + ' kA', .6, 1, '#4B5563']] : [[d.idn + ' mA', 1.25, 1, '#1F2937'], [d.In + ' A', 1.1, 1, '#1F5F9C'], ['Típus ' + d.rtype, .85, 1, '#374151']];
    if (g.deep && !mcb) lines = [['FI-relé', 1, 1, '#1F2937'], lines[1], [d.idn + ' mA', 1.1, 1, '#1F2937'], lines[2], [d.poles + 'P', .85, 1, '#4B5563']];
    var sum = lines.reduce(function (s, l) { return s + l[1]; }, 0), z = h / sum / 1.12, y = 0;
    lines.forEach(function (l) { font(100, l[2]); z = Math.min(z, w * .98 / x.measureText(l[0]).width * 100 / l[1]); }); if (mcb) x.textAlign = 'center';
    y = (h - z * sum * 1.12) / 2;
    lines.forEach(function (l) { font(z * l[1], l[2]); x.fillStyle = l[3]; x.fillText(l[0], mcb ? w / 2 : 0, y + z * l[1] * .58); y += z * l[1] * 1.12; });
    x.textAlign = 'center';
    x.fillStyle = on ? '#C5302B' : '#2F8A4B'; x.fillRect(0, 660, 300, 140); x.fillStyle = '#fff'; font(92, 1); x.fillText(mcb ? on ? 'I' : 'O' : on ? 'I  BE' : 'O  KI', 150, 734);
    font(150, 1); x.fillText('T', 395, 748);
    x.fillStyle = '#374151'; font(92, 1); d.names.forEach(function (nm, i) { x.fillText(nm, i * 170 + 80, 914); });
    // lágy árnyékok: a középrész alatti sáv és a csavarok köré vetülő folt
    var f = x.createLinearGradient(0, 660, 0, 840); f.addColorStop(0, 'rgba(15,18,24,.62)'); f.addColorStop(.45, 'rgba(15,18,24,.34)'); f.addColorStop(1, 'rgba(15,18,24,0)'); x.fillStyle = f; x.fillRect(536, 656, 208, 188);
    f = x.createRadialGradient(870, 750, 40, 870, 750, 88); f.addColorStop(0, 'rgba(15,18,24,.5)'); f.addColorStop(1, 'rgba(15,18,24,0)'); x.fillStyle = f; x.fillRect(780, 660, 180, 180);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
  }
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
    return { W: w / s, z0: Z0, zb: zb, yt: at(34.5, 47), yb: at(98, 47), y0: at(90, zb), y1: at(48, zb), lt: at(66.5, zb), sc: .74, k: .68 };
  }
  // A kismegszakító felirata és jelei a lap saját szövegei (app.css), ezért az azonos méretűek egyetlen képet használnak
  var cache = {}, order = [];
  function image(d, w, h, dpr) {
    var key = (d.kind === 'mcb' ? ['mcb', d.poles, d.modules] : ['fi', d.poles, d.In, d.idn, d.rtype]).concat([Math.round(w * dpr), Math.round(h * dpr), dpr]).join('|'), hit = cache[key]; if (hit) return hit;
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
      if (d.kind === 'mcb') {
        var l = mcbLayout(d, cabinetGeom(q.w, q.h).W), c = q.el.classList; q.el.style.setProperty('--mid', (l.mid * 100).toFixed(2) + '%');
        c.toggle('solo', l.solo); c.toggle('p1', d.poles === 1); c.toggle('tight', !l.solo && q.w / d.poles < 40);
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
    var W = 18 * d.modules, g = { W: W, deep: true, zb: 68, yt: 30.5, yb: -30.5, y0: -22.4, y1: 22.4, lt: 4, sc: .9, k: 1 };
    var box_ = document.createElement('dialog'); box_.className = 'v3-dlg'; box_.setAttribute('aria-label', (d.kind === 'mcb' ? 'Kismegszakító' : 'FI-relé') + ' forgatása 3D-ben');
    box_.innerHTML = '<div class="v3-head"><h2></h2><button type="button" class="btn" data-v3="close">Bezárás</button></div><canvas tabindex="0" role="img"></canvas>' +
      '<p class="note">Húzd az ujjad a forgatáshoz, két ujjal nagyíthatsz.</p><div class="v3-foot"><button type="button" class="btn primary" data-v3="lever">Lekapcsolás</button><button type="button" class="btn" data-v3="in">Nagyítás</button><button type="button" class="btn" data-v3="out">Kicsinyítés</button><button type="button" class="btn" data-v3="home">Alapnézet</button></div>';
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
      cv.setAttribute('aria-label', (d.kind === 'mcb' ? '3D kismegszakító: ' + d.pole + ', ' + d.label + ', ' + d.kA + ' kA, ' : '3D FI-relé: ' + d.poles + ' pólus, ' + d.In + ' A, ' + d.idn + ' mA, ' + d.rtype + ' típus, ') + (on ? 'bekapcsolva' : 'kikapcsolva'));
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

  window.View3D = { ready: function () { return !!start(); }, paint: paint, copy: copy, rotate: rotate, close: close, stat: stat };
})();
