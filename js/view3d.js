/* Elosztószekrény-tervező – 3D megjelenítő, külső könyvtár nélkül.
   Egyetlen, a lapra nem kitett WebGL-vászon rajzol mindent; a kész kép sima 2D vászonra kerül, így készülékenként nincs külön
   WebGL-környezet, és folyamatos rajzolás sincs. Ha a böngészőben nincs WebGL, minden hívás üresen tér vissza: marad a 2D rajz. */
(function () {
  'use strict';
  var S = 11; // számok csúcsonként: hely, irány, szín, textúrahely
  var BODY = [.95, .95, .925], TOP = [.99, .99, .965], DARK = [.13, .15, .18], WELL = [.20, .22, .26], LEVER = [.95, .52, .13], STEEL = [.66, .69, .72], HOLE = [.10, .11, .12], BLUE = [.16, .40, .66],
    GRAY = [.80, .81, .82], GRAY2 = [.88, .89, .90], WHITE = [.97, .97, .97], WHITE2 = [.90, .91, .92], BLACK = [.13, .14, .16], SLATE = [.27, .30, .34], SLATE2 = [.33, .36, .40], GREEN = [.13, .60, .27], LCD2 = [.55, .68, .54], RED = [.90, .17, .13], RED2 = [.80, .20, .16], LCD = [.66, .73, .47], LED = [.20, .85, .35],
    CLAMP = [.87, .88, .87], TERM = { N: [.18, .45, .82], PE: [.31, .65, .17], L: [.62, .64, .67] }, LAMPS = [[.13, .72, .32], [.93, .70, .10], [.90, .20, .17]]; // a kapcsok és a lámpák színe a 2D rajzéval egyezik
  var stat = { contexts: 0, draws: 0, first: null }; // méréshez és teszthez

  // ---------- WebGL ----------
  var G = null, failed = false;
  var VS = 'attribute vec3 p,n,c;attribute vec2 u;uniform mat4 M;uniform mat3 R;varying vec3 N,C,P;varying vec2 U;void main(){N=R*n;C=c;U=u;P=p;gl_Position=M*vec4(p,1.);}';
  var FS = 'precision mediump float;varying vec3 N,C,P;varying vec2 U;uniform sampler2D T;uniform float X;void main(){if(X>.5){gl_FragColor=texture2D(T,U);return;}' +
    'vec3 n=normalize(N);float k=max(dot(n,normalize(vec3(-.45,.65,.75))),0.),f=max(dot(n,normalize(vec3(.8,-.1,.5))),0.),s=pow(max(dot(n,normalize(vec3(-.25,.4,1.))),0.),24.);' +
    'float a=mix(.8,1.,smoothstep(0.,50.,P.z));gl_FragColor=vec4(C*(.62+.08*n.y+.48*k+.16*f)*a+.07*s,1.);}';
  // Finom megjelenítés (TYPES: fine): valódi vetett árnyék, puha fények, matt műanyag és fém. A textúrahely itt anyagjelző: x = fém (1) vagy műanyag (0), y = takartság.
  // K: a főfény iránya a készülékhez rögzítve; E: a szem helye (w = 1) vagy iránya (w = 0); Z: a műanyag szemcséssége
  var KEY = [-.42, .60, .68], VS2 = 'attribute vec3 p,n,c;attribute vec2 u;uniform mat4 M,L;varying vec3 N,C,P,H;varying vec2 U;void main(){N=n;C=c;U=u;P=p;H=(L*vec4(p+n*.5,1.)).xyz*.5+.5;gl_Position=M*vec4(p,1.);}';
  var FS2 = 'precision highp float;varying vec3 N,C,P,H;varying vec2 U;uniform sampler2D T,D;uniform mat3 R;uniform vec3 K;uniform vec4 E;uniform float X,Z;' +
    'float h3(vec3 q){return fract(sin(dot(q,vec3(12.99,78.23,37.72)))*43758.55);}' +
    'float vn(vec3 q){vec3 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);vec2 o=vec2(0.,1.);return mix(mix(mix(h3(i),h3(i+o.yxx),f.x),mix(h3(i+o.xyx),h3(i+o.yyx),f.x),f.y),mix(mix(h3(i+o.xxy),h3(i+o.yxy),f.x),mix(h3(i+o.xyy),h3(i+o.yyy),f.x),f.y),f.z);}' +
    'float sh(){float s=0.;for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){float d=dot(texture2D(D,H.xy+vec2(float(i),float(j))*.0016),vec4(1.,1./255.,1./65025.,0.));s+=step(H.z-.0022,d);}return s/25.;}' +
    // stúdió: világos ég, sötétebb padló, két lágy fénypanel
    'vec3 env(vec3 r){float t=smoothstep(-.5,.9,r.y);vec3 e=mix(vec3(.20,.20,.21),vec3(.72,.74,.78),t);e+=1.5*smoothstep(.72,.9,dot(r,normalize(vec3(-.5,.6,.62))));e+=.7*smoothstep(.8,.93,dot(r,normalize(vec3(.85,.15,.5))));return e;}' +
    'void main(){vec3 b=C;float al=1.,o=1.-U.y,m=U.x;if(X>.5){vec4 t=texture2D(T,U);if(t.a<.01)discard;b=t.rgb/t.a;al=t.a;o=1.;m=0.;}b=pow(b,vec3(2.2));vec3 n=normalize(N);' +
    'if(Z>0.&&m<.5){vec3 q=P*4.5;float a=vn(q);n=normalize(n+Z*(vec3(vn(q+vec3(.35,0.,0.)),vn(q+vec3(0.,.35,0.)),vn(q+vec3(0.,0.,.35)))-a));}' +
    'vec3 v=normalize(E.xyz-P*E.w),w=R*n,l=normalize(K);float nl=max(dot(n,l),0.),s=nl>0.?sh():0.,f=max(dot(w,normalize(vec3(.75,.05,.65))),0.),nv=max(dot(n,v),0.),fr=.04+.96*pow(1.-nv,5.);' +
    'float amb=.31+.13*w.y+.10*w.z,sp=pow(max(dot(n,normalize(l+v)),0.),38.);vec3 rf=env(R*reflect(-v,n));' +
    'vec3 pl=b*(o*(amb+.20*f)+.70*nl*s)+o*(rf*fr*.32+.10*sp*s),me=b*rf*o*(.45+.65*s)+.5*sp*s*b;vec3 k=mix(pl,me,m);' +
    'k=k/(1.+max(k-.82,0.)*.75);gl_FragColor=vec4(pow(k,vec3(1./2.2))*al,al);}';
  var VS3 = 'attribute vec3 p;uniform mat4 L;varying float d;void main(){gl_Position=L*vec4(p,1.);d=gl_Position.z*.5+.5;}';
  var FS3 = 'precision highp float;varying float d;void main(){vec3 e=fract(clamp(d,0.,.99999)*vec3(1.,255.,65025.));gl_FragColor=vec4(e-e.yzz*vec3(1./255.,1./255.,0.),1.);}';
  var NAMES = ['p', 'n', 'c', 'u'], SM = 1024;
  function program(gl, vs, fs) {
    var pr = gl.createProgram(); [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (q) { var o = gl.createShader(q[0]); gl.shaderSource(o, q[1]); gl.compileShader(o); gl.attachShader(pr, o); });
    NAMES.forEach(function (n, i) { gl.bindAttribLocation(pr, i, n); }); gl.linkProgram(pr); return gl.getProgramParameter(pr, gl.LINK_STATUS) ? pr : null;
  }
  // Az első finom készüléknél készül el; ha a böngésző nem tudja, a finom modell is az egyszerű árnyalóval jelenik meg
  function fineStart() {
    if (G.fine !== undefined) return G.fine; var gl = G.gl, a = program(gl, VS2, FS2), b = program(gl, VS3, FS3), u = {}; G.fine = null; if (!a || !b) return null;
    ['M', 'L', 'R', 'K', 'E', 'X', 'Z', 'T', 'D'].forEach(function (k) { u[k] = gl.getUniformLocation(a, k); });
    var t = gl.createTexture(), fb = gl.createFramebuffer(), rb = gl.createRenderbuffer(), N = gl.NEAREST; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SM, SM, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    [[gl.TEXTURE_MIN_FILTER, N], [gl.TEXTURE_MAG_FILTER, N], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (q) { gl.texParameteri(gl.TEXTURE_2D, q[0], q[1]); }); gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SM, SM); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (ok) { gl.useProgram(a); gl.uniform1i(u.T, 0); gl.uniform1i(u.D, 1); gl.useProgram(G.pr); G.fine = { a: a, u: u, b: b, L: gl.getUniformLocation(b, 'L'), fb: fb }; }
    return G.fine;
  }
  // A főfény felőli mélységkép; csak akkor készül újra, ha a modell változott
  function shadowMap(n) {
    var gl = G.gl, F = G.fine, r = 0, l = Math.sqrt(KEY[0] * KEY[0] + KEY[1] * KEY[1] + KEY[2] * KEY[2]), z = KEY.map(function (v) { return v / l; }), i, x, y; x = normal([0, 1, 0], z); y = normal(z, x);
    for (i = 0; i < D.length; i += S) r = Math.max(r, D[i] * D[i] + D[i + 1] * D[i + 1] + (D[i + 2] - 34) * (D[i + 2] - 34)); r = 1 / (Math.sqrt(r) + 1);
    F.Lm = []; for (i = 0; i < 3; i++) F.Lm.push(x[i] * r, y[i] * r, -z[i] * r, 0); F.Lm.push(-x[2] * 34 * r, -y[2] * 34 * r, z[2] * 34 * r, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, F.fb); gl.viewport(0, 0, SM, SM); gl.useProgram(F.b); gl.uniformMatrix4fv(F.L, false, F.Lm); gl.disable(gl.BLEND); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, n); gl.enable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function start() {
    if (G) return G.gl.isContextLost() ? (G = null, start()) : G;
    if (failed) return null;
    var cv = document.createElement('canvas'), gl = null;
    try { gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true }); } catch (e) { gl = null; }
    if (!gl) { failed = true; return null; }
    var pr = program(gl, VS, FS);
    if (!pr) { failed = true; return null; }
    gl.useProgram(pr);
    var ext = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 2, 36]].forEach(function (q) { var a = q[0]; gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, q[1], gl.FLOAT, false, S * 4, q[2]); });
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    G = { cv: cv, gl: gl, pr: pr, M: gl.getUniformLocation(pr, 'M'), R: gl.getUniformLocation(pr, 'R'), X: gl.getUniformLocation(pr, 'X'), tex: document.createElement('canvas') };
    G.tex.width = G.tex.height = 1024; stat.contexts++;
    return G;
  }

  // ---------- Testek ----------
  // D: a tömör testek, Q: a rájuk kerülő átlátszó lapok (árnyék, felirat); a méretek mm-ben, x jobbra, y fel, z a néző felé
  var D, Q, MAT = [0, 0]; // MAT: a következő testek anyaga a finom megjelenítéshez
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function normal(a, b) { var x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0], l = Math.sqrt(x * x + y * y + z * z) || 1; return [x / l, y / l, z / l]; }
  function poly(v, c, want, ns) {
    var n = normal(sub(v[1], v[0]), sub(v[2], v[0]));
    if (want && n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) n = [-n[0], -n[1], -n[2]];
    for (var i = 1; i < v.length - 1; i++) [0, i, i + 1].forEach(function (j) { var q = ns ? ns[j] : n; D.push(v[j][0], v[j][1], v[j][2], q[0], q[1], q[2], c[0], c[1], c[2], MAT[0], MAT[1]); });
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
  function cyl(cx, cy, z0, z1, r, c, ri, ci, n) {
    n = n || 32; for (var i = 0; i < n; i++) {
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
  // oszlopokra tagolt; base: alul egyetlen darab; plain: a középrész csak lépcső, az előlap külön kerül rá; dark: sötét ház világos felirattal
  function housing(d, g, cols, o) {
    o = Object.assign({ body: BODY, top: TOP }, o); var W = g.W, h = W / 2, col = W / cols, zb = g.zb, i, back = o.dark ? HOLE : DARK, n = Math.max(d.top.length, d.bottom.length, 1);
    if (g.deep) prism(-h + .3, h - .3, [[-42, 30.5], [42, 30.5]], [[-42, 0], [-18, 0], [-17.99, 6.3], [17.99, 6.3], [18, 0], [42, 0]], o.body);
    else box([-h + .3, -42.2, g.z0], [h - .3, 42.2, 40], back, 0); // az oszlopok közti rés mögött
    for (i = 0; i < cols; i++) box([-h + col * i + .12, -42.5, g.deep ? 30 : g.z0], [-h + col * (i + 1) - .12, 42.5, 46], o.body, .9);
    if (o.base) box([-h + .1, -42.52, g.deep ? 30 : g.z0], [h - .1, g.y0 + 4, 46.02], o.body, .9);
    [[d.bottom, g.yb, -41.2], [d.top, g.yt, 37]].forEach(function (q) {
      q[0].forEach(function (p) { var m = -h + p.x * W; screw(g, m, q[1], Math.min(g.sc, W / n / 14), o); if (g.deep) text(m - 3.4, m + 3.4, q[2], q[2] + 4.2, 46.1, [[p.n, 1, o.dark ? '#F3F4F6' : '#374151']], { fill: .9 }); });
    });
    if (o.split) box([-h + 1.5, g.y0 + 1.5, 40], [h - 1.5, g.y1 - 1.5, zb - 1.5], back, 0);
    for (i = 0, n = o.split ? cols : 1, col = W / n; i < n; i++) box([-h + col * i + (i ? .12 : .5), g.y0, 40], [-h + col * (i + 1) - (i < n - 1 ? .12 : .5), g.y1, zb], o.top, 1.3);
    if (!o.plain) stripe(d, g, zb);
    quad(-h + .3, h - .3, Math.max(-41.6, g.y0 - (zb - 46) * .8 - 5), g.y0 + .5, 46.12, SHADE);
  }
  function stripe(d, g, z) { box([-g.W / 2 + 1.7, g.y1 - 2.2, z - 1], [g.W / 2 - 1.7, g.y1 - 1.3, z + .25], d.color, 0); } // a készülékfajta színe, mint a 2D rajzon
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

  // Egyenes vonal a z magasságú lapon, w vastagon
  function rod(x0, y0, x1, y1, z, w, c) {
    var l = Math.sqrt(Math.pow(x1 - x0, 2) + Math.pow(y1 - y0, 2)), ca = (x1 - x0) / l, sa = (y1 - y0) / l;
    box([0, -w / 2, z - .1], [l, w / 2, z + .12], c, 0, function (p) { return [x0 + p[0] * ca - p[1] * sa, y0 + p[0] * sa + p[1] * ca, p[2]]; });
  }
  function screen(x0, x1, y0, y1, z, lines, o) { box([x0 - .8, y0 - .8, z - .5], [x1 + .8, y1 + .8, z + .4], [.55, .58, .58], .3); box([x0, y0, z], [x1, y1, z + .6], LCD2, .1); if (lines) text(x0 + .5, x1 - .5, y0 + .4, y1 - .4, z + .65, lines, Object.assign({ fill: .8 }, o)); }
  // Kerek fekete nyomógomb; dir: a rajta lévő fehér nyíl iránya (-1 balra, 1 jobbra, 0 nincs)
  function button(x, y, z, r, dir) {
    cyl(x, y, z - .3, z + .25, r * 1.22, [.7, .71, .72]); cyl(x, y, z, z + r * .75, r, BLACK); var t = z + r * .75, q = r * .55;
    if (dir) slab(dir < 0 ? [[x + q * .6, y - q], [x + q * .6, y + q], [x - q, y]] : [[x - q * .6, y - q], [x + q, y], [x - q * .6, y + q]], t - .1, t + .08, 0, WHITE);
  }
  // Lekerekített sarkú lap körvonala
  function rounded(x0, x1, y0, y1, r) {
    var a = []; [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 1], [x0 + r, y0 + r, 2], [x1 - r, y0 + r, 3]].forEach(function (q) { for (var i = 0; i <= 6; i++) { var t = (q[2] + i / 6) * Math.PI / 2; a.push([q[0] + Math.cos(t) * r, q[1] + Math.sin(t) * r]); } });
    return a;
  }
  // Vezetéknyílás: világos perem, sötét belső, alján a szorító fémje; kevesebb lapból, mert egy készüléken sok van
  function hole(x, y, z, r, rim) { cyl(x, y, z - .3, z + .5, r * 1.2, rim, r, HOLE, 18); cyl(x, y, z - .3, z + .12, r, [.12, .13, .15], 0, 0, 18); cyl(x, y - r * .16, z - .3, z + .2, r * .46, [.44, .47, .50], 0, 0, 12); }
  // Domború lámpabúra foglalatban
  function dome(x, y, z, r, c, hi) {
    cyl(x, y, z - .4, z + .8, r * 1.2, [.52, .55, .58], r * .98, DARK); var n = 24, m = 5, i, j, P = function (a, b) { var k = Math.cos(b), u = [Math.cos(a) * k, Math.sin(a) * k, Math.sin(b)]; return [u, [x + u[0] * r, y + u[1] * r, z + .2 + u[2] * hi]]; };
    for (j = 0; j < m; j++) for (i = 0; i < n; i++) { var a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, e = j / m * Math.PI / 2, f = (j + 1) / m * Math.PI / 2, q = [P(a, e), P(b, e), P(b, f), P(a, f)]; poly(q.map(function (v) { return v[1]; }), c, 0, q.map(function (v) { return v[0]; })); }
    slab(capsule(x - r * .5, y + r * .42, r * .1, r * .1, r * .22, .7), z + hi * .3, z + hi * .84 + .3, 0, c.map(function (v) { return v + (1 - v) * .75; })); // csillanás
  }
  // A ház lépcsője az előlap mögött: a szekrényrajzon csak fölötte, forgatva alatta is látszik
  function stepped(d, g, z, o) { housing(d, Object.assign({}, g, g.deep ? { zb: z } : { zb: z, y1: g.at(44.5, z), y0: g.y0 + 1 }), 1, Object.assign({ plain: true }, o)); }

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

  // ---------- Finom kismegszakító ----------
  // Lap csúcsonként megadott iránnyal és takartsággal (0 = szabad, 1 = teljesen sötét)
  function tri(v, ns, c, occ) {
    for (var i = 1; i < v.length - 1; i++) [0, i, i + 1].forEach(function (j) { var q = ns[0].length ? ns[j] : ns; D.push(v[j][0], v[j][1], v[j][2], q[0], q[1], q[2], c[0], c[1], c[2], MAT[0], occ ? (occ.length ? occ[j] : occ) : 0); });
  }
  // A fn által rajzolt testek és feliratok elforgatása vagy eltolása; tf irányra (dir = true) is hívódik
  function moved(fn, tf) {
    var a = D.length, b = Q.length; fn();
    [[D, a], [Q, b]].forEach(function (q) { for (var L = q[0], i = q[1]; i < L.length; i += S) { var p = tf([L[i], L[i + 1], L[i + 2]]), n = tf([L[i + 3], L[i + 4], L[i + 5]], true); L[i] = p[0]; L[i + 1] = p[1]; L[i + 2] = p[2]; L[i + 3] = n[0]; L[i + 4] = n[1]; L[i + 5] = n[2]; } });
  }
  // Oldalnézeti zárt körvonal lekerekített sarkokkal; P: [y, z, sugár] az óramutatóval ellentétesen; vissza: [y, z, irány y, irány z]
  function outline(P) {
    var n = P.length, O = [];
    P.forEach(function (p, i) {
      var a = P[(i + n - 1) % n], b = P[(i + 1) % n], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.sqrt(u[0] * u[0] + u[1] * u[1]), lv = Math.sqrt(v[0] * v[0] + v[1] * v[1]);
      var n1 = [u[1] / lu, -u[0] / lu], n2 = [v[1] / lv, -v[0] / lv], turn = Math.atan2(n1[0] * n2[1] - n1[1] * n2[0], n1[0] * n2[0] + n1[1] * n2[1]), k = Math.tan(Math.abs(turn) / 2), r = Math.min(p[2], .49 * Math.min(lu, lv) / (k || 1e-6));
      var s = turn < 0 ? -1 : 1, q = s * r / (1 + n1[0] * n2[0] + n1[1] * n2[1]), c = [p[0] - (n1[0] + n2[0]) * q, p[1] - (n1[1] + n2[1]) * q], m = Math.max(1, Math.ceil(Math.abs(turn) / .27)), t0 = Math.atan2(n1[1], n1[0]);
      for (var j = 0; j <= m; j++) { var t = t0 + turn * j / m, d = [Math.cos(t), Math.sin(t)]; O.push([c[0] + s * d[0] * r, c[1] + s * d[1] * r, d[0], d[1]]); }
    });
    return O;
  }
  // Homorú sokszög háromszögekre bontása: a csúcsok sorszámai hármasával
  function ears(P) {
    var I = P.map(function (p, i) { return i; }), T = [], guard = 0;
    function cr(a, b, c) { return (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]); }
    for (var i = 0; I.length > 3 && guard < 2 * I.length; guard++) {
      var n = I.length, a = I[(i + n - 1) % n], b = I[i % n], c = I[(i + 1) % n], k = cr(a, b, c);
      if (k > -1e-9 && (k < 1e-9 || !I.some(function (j) { return j !== a && j !== b && j !== c && cr(a, b, j) > 1e-7 && cr(b, c, j) > 1e-7 && cr(c, a, j) > 1e-7; }))) { T.push(a, b, c); I.splice(i % n, 1); guard = 0; } else i++;
      i %= I.length;
    }
    return I.length === 3 ? T.concat(I) : T;
  }
  // Test az O körvonalból x0 és x1 között, e sugarú legömbölyített oldaléllel. cuts: kivágások [x0, x1, tól, ig, irány, mélység]:
  // 'z' = elölről (tól..ig az y mentén), 'y' = felülről vagy alulról (tól..ig a z mentén, a mélység előjele az oldal); az aljuk és a faluk is elkészül, a hetedik adat a 'z' kivágás felszíne (null: nem kell fal)
  function solid(x0, x1, O, c, e, cuts) {
    var n = O.length, xs = [x0 + e, x1 - e], i, j; cuts = cuts || [];
    cuts.forEach(function (q) { xs.push(q[0], q[1]); }); xs.sort(function (a, b) { return a - b; });
    for (var k = 0; k < xs.length - 1; k++) {
      var a = xs[k], b = xs[k + 1], mid = (a + b) / 2, here = cuts.filter(function (q) { return q[0] < mid && q[1] > mid; }); if (b - a < 1e-4) continue;
      for (i = 0; i < n; i++) {
        var p = O[i], q = O[(i + 1) % n], free = [[0, 1]];
        here.forEach(function (h) {
          var front = h[4] === 'z', w = front ? 0 : 1; if (front ? p[3] < .7 || q[3] < .7 : p[2] * h[5] <= 0 || Math.abs(p[2]) < .7 || Math.abs(q[2]) < .7) return;
          var d = q[w] - p[w], t = Math.abs(d) < 1e-9 ? [-1, -1] : [(h[2] - p[w]) / d, (h[3] - p[w]) / d].sort(function (a, b) { return a - b; });
          free = free.reduce(function (r, f) { return r.concat([[f[0], Math.min(f[1], t[0])], [Math.max(f[0], t[1]), f[1]]].filter(function (s) { return s[1] - s[0] > 1e-6; })); }, []);
        });
        free.forEach(function (f) { var L = f.map(function (t) { return p.map(function (v, m) { return v + (q[m] - v) * t; }); }), u = L[0], w = L[1]; tri([[a, u[0], u[1]], [b, u[0], u[1]], [b, w[0], w[1]], [a, w[0], w[1]]], [[0, u[2], u[3]], [0, u[2], u[3]], [0, w[2], w[3]], [0, w[2], w[3]]], c); });
      }
    }
    var T = null, R = 3;
    [[x0, -1], [x1, 1]].forEach(function (s) {
      function P(p, k) { var t = k / R * Math.PI / 2, m = e * (1 - Math.cos(t)); return [[s[0] - s[1] * e * (1 - Math.sin(t)), p[0] - p[2] * m, p[1] - p[3] * m], [s[1] * Math.sin(t), p[2] * Math.cos(t), p[3] * Math.cos(t)]]; }
      for (i = 0; i < n; i++) for (j = 0; j < R; j++) { var v = [P(O[i], j), P(O[(i + 1) % n], j), P(O[(i + 1) % n], j + 1), P(O[i], j + 1)]; tri(v.map(function (q) { return q[0]; }), v.map(function (q) { return q[1]; }), c); }
      var F = O.map(function (p) { return P(p, R)[0]; }); T = T || ears(F.map(function (p) { return [p[1], p[2]]; }));
      for (i = 0; i < T.length; i += 3) tri([F[T[i]], F[T[i + 1]], F[T[i + 2]]], [s[1], 0, 0], c);
    });
    cuts.forEach(function (q) {
      if (q[6] === null) return; // a csavar kerek nyílása (well) zárja le
      var z = q[4] === 'z', top = z ? q[6] : 42.5 * (q[5] < 0 ? -1 : 1), sg = q[5] < 0 && !z ? -1 : 1, dk = [.35, .35, .85, .85], X = function (x, s, d) { return z ? [x, s, d] : [x, d, s]; }, V = function (s, d) { return z ? [0, s, d] : [0, d, s]; };
      [[q[2], 1], [q[3], -1]].forEach(function (w) { tri([X(q[0], w[0], top), X(q[1], w[0], top), X(q[1], w[0], q[5]), X(q[0], w[0], q[5])], V(w[1], 0), c, dk); });
      [[q[0], 1], [q[1], -1]].forEach(function (w) { tri([X(w[0], q[2], top), X(w[0], q[3], top), X(w[0], q[3], q[5]), X(w[0], q[2], q[5])], [w[1], 0, 0], c, dk); });
      tri([X(q[0], q[2], q[5]), X(q[1], q[2], q[5]), X(q[1], q[3], q[5]), X(q[0], q[3], q[5])], V(0, sg), c, .88);
    });
  }
  // Süllyesztett csavar: négyzetes kivágás kerek nyílású lappal lezárva, benne keresztes-hornyos fém fej
  function well(x, y, z, r, half, c) {
    var n = 32, i, dp = r * .75, P = function (t, R, zz) { return [x + Math.cos(t) * R, y + Math.sin(t) * R, zz]; }, sq = function (t) { return half / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))); }, b = r * .1;
    for (i = 0; i < n; i++) {
      var s = i / n * 2 * Math.PI, t = (i + 1) / n * 2 * Math.PI, u = [-Math.cos(s), -Math.sin(s), 0], w = [-Math.cos(t), -Math.sin(t), 0], k = function (q) { return [q[0] * .7, q[1] * .7, .7]; };
      tri([P(s, r + b, z), P(s, sq(s), z), P(t, sq(t), z), P(t, r + b, z)], [0, 0, 1], c);
      tri([P(s, r, z - b), P(s, r + b, z), P(t, r + b, z), P(t, r, z - b)], [k(u), k(u), k(w), k(w)], c);
      tri([P(s, r, z - dp), P(s, r, z - b), P(t, r, z - b), P(t, r, z - dp)], [u, u, w, w], c, [.85, .3, .3, .85]);
      tri([[x, y, z - dp], P(s, r, z - dp), P(t, r, z - dp)], [0, 0, 1], c, .9);
    }
    MAT = [1, 0]; var R = r * .84, h = z - r * .22, e = r * .13; cyl(x, y, z - dp, h - e, R, [.74, .75, .77], 0, 0, n);
    for (i = 0; i < n; i++) { s = i / n * 2 * Math.PI; t = (i + 1) / n * 2 * Math.PI; var a = [Math.cos(s) * .45, Math.sin(s) * .45, .89], d = [Math.cos(t) * .45, Math.sin(t) * .45, .89]; tri([P(s, R, h - e), P(t, R, h - e), P(t, R * .8, h), P(s, R * .8, h)], [a, d, d, a], [.80, .81, .83]); tri([[x, y, h], P(s, R * .8, h), P(t, R * .8, h)], [0, 0, 1], [.78, .79, .81]); }
    // a horony: sötét kereszt, szélén vékony fényes perem; csavaronként kicsit elfordítva, ahogy a valóságban is megáll
    MAT = [0, .72]; var q = .35 + (x * 1.7 + y) % 1 * .5, cq = Math.cos(q), sq2 = Math.sin(q), tf = function (p) { return [x + p[0] * cq - p[1] * sq2, y + p[0] * sq2 + p[1] * cq, p[2]]; }, g = [.20, .21, .23];
    [[.68, .12], [.12, .68]].forEach(function (v) { box([-R * v[0], -R * v[1], h - .3], [R * v[0], R * v[1], h + .03], g, 0, tf); }); box([-R * .2, -R * .2, h - .3], [R * .2, R * .2, h + .035], [.13, .14, .15], 0, tf); MAT = [0, 0];
  }
  // Rajz a feliratok textúralapjára: fn(x, w, h) rajzolja; a hely a textúrán, vagy null, ha betelt. w, h mm, R: képpont mm-enként
  function art(key, w, h, R, fn) {
    var r = A.done[key], W = Math.ceil(w * R), H = Math.ceil(h * R), x = A.x; if (r) return r;
    if (A.at + W > 1024) { A.top += A.h + 4; A.at = A.h = 0; } if (A.top + H > 850) { stat.full = true; return null; }
    r = A.done[key] = [A.at, A.top, A.at + W, A.top + H]; A.at += W + 4; A.h = Math.max(A.h, H); x.save(); x.beginPath(); x.rect(r[0], r[1], W, H); x.clip(); x.translate(r[0], r[1]); x.scale(R, R); fn(x, w, h); x.restore(); return r;
  }
  // Ívre simuló felirat az x tengely körüli r sugarú dobon, t0 és t1 szög között (0 = szembe, + = felfelé)
  function curved(x0, x1, py, pz, r, t0, t1, R) {
    if (!R) return; var n = 8, P = function (t) { return [py + Math.sin(t) * r, pz + Math.cos(t) * r, Math.sin(t), Math.cos(t)]; };
    for (var i = 0; i < n; i++) { var a = i / n, b = (i + 1) / n, p = P(t0 + (t1 - t0) * a), q = P(t0 + (t1 - t0) * b); [[x0, p, 0, a], [x1, p, 1, a], [x1, q, 1, b], [x0, p, 0, a], [x1, q, 1, b], [x0, q, 0, b]].forEach(function (v) { Q.push(v[0], v[1][0], v[1][1], 0, v[1][2], v[1][3], 1, 1, 1, (R[0] + v[2] * (R[2] - R[0])) / 1024, (R[3] + v[3] * (R[1] - R[3])) / 1024); }); }
  }
  var SHELL = [.865, .87, .86], ARM = [.17, .185, .21], RAIL = [.80, .81, .82];
  // Billenőkar: a házba süllyedő dob a kiálló fogóval egy darabban; a dobon felül zöld „O”, alul piros „I”, így mindig az állásnak megfelelő látszik
  function rocker(x, lw, py, pz, r, len, ang, over) {
    var t = r * .23, L = r * len, b = Math.asin(t * 1.25 / r), P = [], i, th = ang * .62, ca = Math.cos(th), sa = Math.sin(th);
    for (i = 0; i <= 26; i++) { var a = b + (2 * Math.PI - 2 * b) * i / 26; P.push([Math.sin(a) * -r, Math.cos(a) * r, r]); } // a doboz íve a fogó egyik tövétől a másikig
    P.push([t * 1.1, r * 1.25, r * .2], [t * .86, L, t * .75], [-t * .86, L, t * .75], [-t * 1.1, r * 1.25, r * .2]);
    moved(function () {
      solid(x - lw, x + lw, outline(P), ARM, Math.min(.7, lw * .14));
      for (i = 0; i < 3; i++) [-1, 1].forEach(function (s) { box([x - lw * .74, s * t * .86 - .16, L - t * (1.15 + i * .62)], [x + lw * .74, s * t * .86 + .16, L - t * (.9 + i * .62)], [.24, .26, .29], .06); }); // bordák az ujjnak
      [['I', '#C62B26', -1.02, -.34], ['O', '#1F8A48', .34, 1.02]].forEach(function (q) {
        curved(x - lw * .84, x + lw * .84, 0, 0, r + .04, q[2], q[3], art('arm' + q[0] + lw.toFixed(2), lw * 1.68, r * .68, Math.min(22, 200 / lw), function (c, w, h) {
          c.fillStyle = q[1]; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.textAlign = 'center'; var wide = w > 8; c.font = '800 ' + h * .56 + 'px Inter, Arial, sans-serif'; c.fillText(wide ? q[0] + (q[0] === 'I' ? ' ON' : ' OFF') : q[0], w / 2, h * .53, w * .9);
        }));
      });
      if (over) over(L, t);
    }, function (p, dir) { var y = p[1] * ca + p[2] * sa, z = p[2] * ca - p[1] * sa; return dir ? [p[0], y, z] : [p[0], py + y, pz + z]; });
  }
  // A megszakító rajzjele: vezeték, nyitott érintkező, hőkioldó és mágneses kioldó
  function breakerSign(c, w, h) {
    c.strokeStyle = '#374151'; c.lineWidth = .3; c.lineCap = 'round'; c.lineJoin = 'round'; var m = w * .55, u = h / 14;
    function line(p) { c.beginPath(); p.forEach(function (q, i) { c[i ? 'lineTo' : 'moveTo'](m + q[0] * u, q[1] * u); }); c.stroke(); }
    line([[0, .4], [0, 2.6]]); line([[-.6, 2], [.6, 3.2]]); line([[.6, 2], [-.6, 3.2]]); line([[-2.4, 2.8], [0, 6.4], [0, 7.4], [-1.5, 7.4], [-1.5, 9], [0, 9], [0, 10]]); c.beginPath(); c.arc(m, 11 * u, u, -Math.PI / 2, Math.PI / 2); c.stroke(); line([[0, 12], [0, 13.6]]);
  }
  function buildMcb(d, g, on, ang) {
    var W = g.W, h = W / 2, deep = g.deep, zs = 46, zb = g.zb, nb = d.modules === 1 ? 1 : d.poles, col = W / nb, n = Math.max(d.top.length, d.bottom.length, 1), sc = Math.min(g.sc, W / n / 14), y0 = g.y0, y1 = g.y1, i;
    var l = deep ? mcbLayout({ poles: nb, modules: 9 }, W) : mcbLayout(d, W), xs = l.x, lw = deep ? Math.min(5.5, col / 2 - 1.6) : l.lw; // a több pólusú, 1 modulos készüléknek egy közös karja van
    if (!deep && nb < d.poles) { xs = [(xs[0] + xs[xs.length - 1]) / 2]; lw *= d.poles; }
    var p0 = y0 + (deep ? 3.6 : 1.6), half = Math.min(9, (g.lt - .3 - p0) / 2 * (deep ? 1 : .78)) /* a szekrényrajzon a felkapcsolt fogó se takarja a feliratot */, py = p0 + half, r = (half - .4) / .8, pz = zb - r * .6, chin = deep ? 3 : .9;
    var back = deep ? [[-42.5, 0, 1], [-17.9, 0, .8], [-17.9, 6.6, .5], [17.9, 6.6, .5], [17.9, 0, .8], [42.5, 0, 1]] : [[-42.5, 8, .6], [42.5, 8, .6]];
    var O = outline(back.concat([[42.5, zs, 1.5], [y1 + 1, zs, 1.4], [y1, zb, 1.7], [y0 + chin, zb, chin], [y0, zb - chin * 1.1, chin], [y0 - 1, zs, 1.4], [-42.5, zs, 1.5]])), R = 4.5 * sc, H = 5.5 * sc, wells = [], cuts = [];
    [[d.bottom, g.yb, -1], [d.top, g.yt, 1]].forEach(function (q) { q[0].forEach(function (p) {
      var x = -h + p.x * W, o = Math.min(4.4, sc * 4.6); wells.push([x, q[1]]);
      cuts.push([x - H, x + H, q[1] - H, q[1] + H, 'z', zs - R, null], [x - o, x + o, 29, 39.5, 'y', q[2] * 35.6]);
    }); });
    xs.forEach(function (x) { cuts.push([x - lw, x + lw, py - half, py + half, 'z', pz - r * .2, zb]); });
    for (i = 0; i < nb; i++) (function (a, b) { solid(a + .07, b - .07, O, SHELL, deep ? .6 : .35, cuts.filter(function (q) { var m = (q[0] + q[1]) / 2; return m > a && m < b; })); }(-h + col * i, -h + col * (i + 1)));
    wells.forEach(function (q) { well(q[0], q[1], zs, R, H + .25, SHELL); var s = q[1] > 0 ? 1 : -1, o = Math.min(3.7, sc * 3.8); MAT = [1, .25]; box([q[0] - o, Math.min(s * 37, s * 40), 30], [q[0] + o, Math.max(s * 37, s * 40), 31.6], [.78, .79, .81], .2); MAT = [0, 0]; });
    // karok; több pólusnál közös fogóléc köti össze őket
    var span = xs.length > 1 ? [xs[0] - lw * .8, xs[xs.length - 1] + lw * .8] : null;
    xs.forEach(function (x, i) { rocker(x, lw - .3, py, pz, r, deep ? 1.98 : 1.7, ang, span && !i ? function (L, t) { solid(span[0], span[1], outline([[t * .95, L - t * 1.7, .5], [t * .95, L + t * .45, t * .6], [-t * .95, L + t * .45, t * .6], [-t * .95, L - t * 1.7, .5]]), ARM, .4); } : null); });
    stripe(d, g, zb - .1);
    if (!deep) return;
    // feliratok a bal szélső póluson, a többin csak a rajzjel; a csatlakozók neve a csavaroknál
    [[d.bottom, -41.4], [d.top, 37]].forEach(function (q) { q[0].forEach(function (p) { var m = -h + p.x * W; text(m - 3.4, m + 3.4, q[1], q[1] + 3.8, zs + .04, [[p.n, 1, '#374151']], { fill: .9 }); }); });
    var yb = py + half + 1.2, yt = y1 - 3.2, z = zb + .04, L = -h + 1.7;
    text(L, L + 14.6, yt - 6.6, yt, z, [[d.label, 1, '#111827']], { left: true });
    text(L, L + 11.8, yt - 9.6, yt - 7.2, z, [[d.pole + '  230/400 V~', 1, '#374151', 1]], { left: true });
    var kA = art('kA', 7.6, 2.9, 22, function (c, w, h) { c.strokeStyle = c.fillStyle = '#1F2937'; c.lineWidth = .22; c.strokeRect(.2, .2, w - .4, h - .4); c.textAlign = 'center'; c.font = '700 2.1px Inter, Arial, sans-serif'; c.fillText(String(d.kA * 1000), w / 2, h * .54, w - 1); });
    if (kA) quad(L, L + 7.6, yb + .2, yb + 3.1, z, kA);
    for (i = 0; i < nb && col > 14; i++) { var sign = art('sign', 4.6, 9, 22, breakerSign), sx = -h + col * (i + 1) - 6; if (sign) quad(sx, sx + 4.6, yb, yb + (i ? 9 : 7.6), z, sign); }
    // szegecsek a két szélső oldalon, rögzítőfül alul, mögötte sín
    [-1, 1].forEach(function (s) { [[-37, 8], [37, 8], [-37, 24], [37, 24], [0, 14], [-18, 52], [18, 52]].forEach(function (q) { moved(function () { cyl(0, 0, -.3, .04, 1.9, SHELL.map(function (v) { return v * .8; }), 1.5, SHELL, 20); MAT = [1, 0]; cyl(0, 0, -.3, .12, 1.4, [.72, .73, .75], 0, 0, 20); MAT = [0, 0]; }, function (p, dir) { return dir ? [s * p[2], p[1], -s * p[0]] : [s * (h - .07 + p[2]), q[0] + p[1], q[1] - s * p[0]]; }); }); });
    for (i = 0; i < nb; i++) { var cx = -h + col * (i + .5); solid(cx - 4, cx + 4, outline([[-46, 1.6, .8], [-30, 1.6, .5], [-30, 4.4, .5], [-46, 4.4, .8]]), [.88, .66, .10], .4); }
    var e = 6.2, k = 5.2; MAT = [1, 0]; solid(-h - 15, h + 15, outline([[-17.5, k, .3], [-13.4, k, .8], [-13.4, -1.3, .8], [13.4, -1.3, .8], [13.4, k, .8], [17.5, k, .3], [17.5, e, .3], [12.4, e, .8], [12.4, -.3, .8], [-12.4, -.3, .8], [-12.4, e, .8], [-17.5, e, .3]]), RAIL, .1); MAT = [0, 0];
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

  // ---------- Impulzusrelé ----------
  // Lépcsős fehér ház, balra a fekete kar, jobbra a kis szürke állásjelző (Auto / OFF)
  function buildPulse(d, g, on, ang) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, u = Math.min(W, 27) / 18, q = Object.assign({}, g, D ? { y0: -17.5, y1: 17.5 } : {}); stepped(d, g, D ? 57 : 53, { body: WHITE2, top: WHITE });
    box([-h + .5, q.y0, 50], [h - .5, q.y1, zb], WHITE, 1.2); stripe(d, q, zb); quad(-h + .5, h - .5, q.y0 - 6, q.y0 + .5, D ? 57.1 : 46.13, SHADE);
    var lx = -3.6 * u, rx = 4 * u, p0 = D ? -11.5 : g.at(78, zb), p1 = D ? .5 : g.at(65, zb), py = (p0 + p1) / 2, k = (p1 - p0) / 12, pz = zb - 1.5;
    box([lx - 2.2 * u, p0, zb - .6], [lx + 2.2 * u, p1, zb + .3], HOLE, .2); box([lx - 1.8 * u, py - 2.4 * k, pz], [lx + 1.8 * u, py + 2.4 * k, pz + 7.5 * k], BLACK, .5, tilt(ang * 1.15, py, pz));
    box([rx - 1.9 * u, p0 + .6 * k, zb - .6], [rx + 1.9 * u, p1 - .6 * k, zb + .3], [.62, .64, .66], .2); box([rx - 1.5 * u, py - .4 * k, zb], [rx + 1.5 * u, p1 - 1.1 * k, zb + 1.5], GRAY2, .4); rod(rx - 1.3 * u, py + 1.4 * k, rx + 1.3 * u, py + 1.4 * k, zb + 1.5, .35, [.6, .62, .64]);
    if (!D) return;
    text(-h + 1.8, h - 1.8, 5.2, 14.4, zb + .12, [['Impulzusrelé', 1, '#374151'], ['16 A', 1.7, '#1F2937']], { max: [330, 220] });
    [['I', lx, 1.1, '#1F2937'], ['O', lx, -14.9, '#1F2937']].forEach(function (t) { text(t[1] - 2, t[1] + 2, t[2], t[2] + 2.7, zb + .12, [[t[0], 1, t[3]]]); });
    [['Auto', 1.1], ['OFF', -14.9]].forEach(function (t) { text(rx - 3.1 * u, rx + 3.1 * u, t[1], t[1] + 2.7, zb + .12, [[t[0], 1, '#4B5563', 1]]); });
  }

  // ---------- Időkapcsoló ----------
  // digitális: kijelző és négy fekete gomb; analóg: számlap beállítótárcsával
  function buildTimer(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, slim = d.modules === 1, at = function (px, mm) { return D ? mm : g.at(px, zb); }, x = function (f) { return -h + f * W; };
    housing(d, g, 1, { body: GRAY2, top: WHITE });
    if (d.q.kind === 'analóg') { face(d, g, slim ? 0 : x(D ? .37 : .34), slim ? at(57.3, 6) : at(69.4, -.5), slim ? Math.min(W * .42, D ? 7.5 : 5.3) : Math.min(D ? 18.5 : 12.6, W * .31)); if (D) text(slim ? -h + 1.6 : x(.72), h - 1.6, slim ? -12 : -8, slim ? -6 : 8, zb + .12, slim ? [['Időkapcsoló', 1, '#374151']] : [['Idő-', 1, '#1F2937'], ['kapcsoló', 1, '#1F2937'], ['analóg', .9, '#4B5563']], { max: [330, 240] }); return; }
    if (slim) {
      // átlátszó fedél kerete és a zsanérja
      if (D) { box([-h + 1, 14.2, zb - .5], [h - 1, 16.6, zb + 2], [.78, .8, .82], .6); [-h + .9, h - 1.6].forEach(function (a) { box([a, -21, zb - .4], [a + .7, 15, zb + 1.7], [.84, .87, .89], .2); }); box([-h + .9, -21.4, zb - .4], [h - .9, -20.6, zb + 1.7], [.84, .87, .89], .2); text(-h + 2, h - 2, 17, 19.9, zb + .12, [['Időkapcsoló', 1, '#374151']]); }
      screen(x(D ? .19 : .12), x(D ? .81 : .88), at(60.4, .8), at(51.6, 12.4), zb, [['12:00', 1, '#1F2A1F']], { fill: D ? .5 : .85 });
      if (D) { [[-3.6, -5.6, 0, 'menu'], [3.6, -5.6, 0, 'ok'], [-3.6, -14, -1, '\u2212'], [3.6, -14, 1, '+']].forEach(function (b) { button(b[0], b[1], zb, 2.3, b[2]); text(b[0] - 3.2, b[0] + 3.2, b[1] + 2.9, b[1] + 5.4, zb + .12, [[b[3], 1, '#374151', 1]]); }); }
      else [0, 1, 2, 3].forEach(function (i) { button(x(.17 + .22 * i), g.at(75.4, zb), zb, Math.min(1.5, W * .075), 0); });
      return;
    }
    screen(x(D ? .1 : .09), x(.58), at(65.5, -2), at(52.5, 15.5), zb, [['12:00', 1, '#1F2A1F']], { fill: .72, max: [420, 300] });
    [['menu', 0], ['\u2212', -1], ['+', 1], ['ok', 0]].forEach(function (b, i) { var bx = x((D ? .15 : .14) + .127 * i), r = Math.min(D ? 2.3 : 1.9, W * .048); button(bx, at(73.6, -13.5), zb, r, b[1]); if (D) text(bx - 3.2, bx + 3.2, -10, -7, zb + .12, [[b[0], 1, '#374151', 1]]); });
    if (D) text(x(.63), h - 1.8, -1, 15, zb + .12, [['Idő-', 1, '#1F2937'], ['kapcsoló', 1, '#1F2937'], [d.q.kind.split(',')[0], .9, '#4B5563']], { max: [330, 240] });
  }
  function face(d, g, cx, cy, r) {
    var z = g.zb, D = g.deep, i, p = function (k, t) { return [cx + Math.sin(t) * k * r, cy + Math.cos(t) * k * r]; };
    cyl(cx, cy, z - .4, z + .7, r, [.60, .63, .66]); cyl(cx, cy, z, z + 1.6, r * .93, WHITE); // a külső gyűrű kis fülei a kapcsolási időkhöz
    for (i = 0; i < 48; i++) { if (!D && i % 2) continue; var t = i / 48 * 2 * Math.PI, a = p(i % 4 ? .83 : .76, t), b = p(.91, t); rod(a[0], a[1], b[0], b[1], z + 1.6, r * (i % 4 ? .025 : .05), DARK); }
    if (r > 9 && D) [['24', 0], ['6', 1], ['12', 2], ['18', 3]].forEach(function (n) { var c = p(.6, n[1] * Math.PI / 2), w = r * .16; text(c[0] - w, c[0] + w, c[1] - w * .8, c[1] + w * .8, z + 1.68, [[n[0], 1, '#1F2937']]); });
    cyl(cx, cy, z + 1.5, z + 1.95, r * .42, [.86, .88, .9]); var m = p(.36, .15), o = p(.27, -1.05);
    rod(cx, cy, m[0], m[1], z + 2.05, r * .06, DARK); rod(cx, cy, o[0], o[1], z + 2.05, r * .09, DARK); cyl(cx, cy, z + 1.9, z + 2.9, r * .1, [.75, .2, .16]);
  }

  // ---------- Lépcsőházi automata ----------
  // Felül a bekötési ábra, alatta a kapcsoló, balra a percbeállító tárcsa
  function buildStair(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, z = zb + .02, at = function (px, mm) { return D ? mm : g.at(px, zb); }, u = Math.min(W, 27) / 18, INK = [.2, .23, .27]; housing(d, g, 1, { body: WHITE2, top: WHITE });
    // ábra: L és N a készülékre, a nyomógomb és a lámpa a kimenetre
    var y0 = at(57.2, 9.6), y1 = at(50.4, 19), H = y1 - y0, w = D ? .3 : .42, r = D ? 1.35 : 1.05, L = -6.6 * u, N = -2.6 * u, B = 1.9 * u, F = 6.2 * u, yc = y1 - r - .3;
    [N, B].forEach(function (a) { cyl(a, yc, z - .1, z + .12, r, INK, r - w, INK); });
    rod(L, y0, L, yc, z, w, INK); rod(L, yc, N - r, yc, z, w, INK); rod(N, y0, N, yc - r, z, w, INK);
    rod(B, y0, B, y0 + H * .28, z, w, INK); rod(B, y0 + H * .28, B - 1.1 * u, y0 + H * .56, z, w, INK); rod(B, y0 + H * .56, B, yc - r, z, w, INK); rod(B + r, yc, F, yc, z, w, INK);
    var ly = y0 + H * .45, q = r * .62; rod(F, yc, F, ly + r, z, w, INK); rod(F, ly - r, F, y0, z, w, INK); cyl(F, ly, z - .1, z + .12, r, INK, r - w, INK); rod(F - q, ly - q, F + q, ly + q, z, w * .8, INK); rod(F - q, ly + q, F + q, ly - q, z, w * .8, INK);
    // kapcsoló: szürke billentyű a mélyedésében
    var a = 1.4 * u, b = 7.2 * u, s0 = at(76.8, 2.2), s1 = at(71.4, 7.6); box([a - .4, s0 - .4, zb - .4], [b + .4, s1 + .4, zb + .2], [.5, .5, .48], .2); box([a, s0, zb], [b, s1, zb + .7], [.68, .67, .64], .2); box([a, s1 - (s1 - s0) * .3, zb], [b, s1, zb + 2.2], [.6, .59, .56], .4);
    // bordás tárcsa: a pereme domborodik ki az előlapból
    var x0 = -7.4 * u, x1 = (D ? -1 : -.6) * u, d0 = at(76.8, -13.2), d1 = at(71.4, 1.2), c = (d0 + d1) / 2, R = (d1 - d0) / 2, f = [], i, bulge = D ? 1.9 : 1.2;
    box([x0 - .3, d0 - .4, zb - .4], [x1 + .3, d1 + .4, zb + .15], INK, .2);
    for (i = -8; i <= 8; i++) f.push([c + R * i / 8, zb + bulge * Math.cos(i / 8 * 1.45)]);
    prism(x0 + .3, x1 - .3, f, [[c - R, zb - 1], [c + R, zb - 1]], [.70, .69, .66]);
    [-.94, -.32, .32, .94].forEach(function (k) { var ry = c + R * k; box([x0 + .3, ry - .16, zb], [x1 - .3, ry + .16, zb + bulge * Math.cos((ry - c) / R * 1.45) + .25], [.45, .45, .43], 0); });
    if (!D) return;
    [['5,5', 1], ['6', 0], ['6,5', -1]].forEach(function (n) { var e = n[1] * R * .63, m = n[1] ? 1.15 : 1.5; text(x0 + 2, x1 - .5, c + e - m, c + e + m, zb + bulge + .3 - Math.abs(n[1]) * .45, [[n[0], 1, '#1F2937']]); });
    text(-h + 1.4, a - 1, 3.4, 6.4, zb + .12, [['auto', 1, '#374151', 1]]); text(a + .4, b - .4, s0 + .4, s0 + 3.6, zb + .76, [['min', 1, '#1F2937']]);
    text(x1 + .8, h - 1.2, c - 1.5, c + 1.5, zb + .12, [['< min.', 1, '#1F2937', 1]]); text(-h + 1.6, h - 1.6, -20.6, -14.4, zb + .12, [['Lépcsőházi', 1, '#374151'], ['automata', 1, '#374151']]);
  }

  // ---------- Moduláris csengő ----------
  function buildBell(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, i; housing(d, g, 1, { body: WHITE2, top: WHITE });
    if (D) for (i = 0; i < 6; i++) box([-h + 2, 42, 9 + i * 5.6], [h - 2, 42.62, 10.7 + i * 5.6], SLATE, 0); // szellőzőrések a tetején
    // ferde hangrések egy téglalapra vágva
    var a = Math.min(W * .36, 9), x0 = -a, x1 = a, y0 = D ? -17.5 : g.at(78, zb), y1 = D ? 6 : g.at(65, zb), st = D ? 4.1 : 3.2, w = D ? .62 : .55;
    for (var c = y0 - x1 + st * .7; c < y1 - x0; c += st) { var l = Math.max(x0, y0 - c), r = Math.min(x1, y1 - c), n = (r - l) * Math.SQRT2; if (n > .5) slab(capsule(l, l + c, w, w, n, Math.PI / 4), zb - .1, zb + .1, 0, HOLE); }
    if (D) text(-h + 2, h - 2, 9, 19, zb + .12, [['Csengő', 1.3, '#1F2937'], ['230 V', 1, '#4B5563']], { max: [330, 230] });
  }

  // ---------- Alkonykapcsoló ----------
  // Lekerekített előlap a lépcsős házon: balra sötét mélyedés, mellette nagy kijelző, alatta négy fekete gomb
  function buildDusk(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, one = d.modules === 1, at = function (px, mm) { return D ? mm : g.at(px, zb); }, x = function (f) { return -h + f * W; }, q = D ? Object.assign({}, g, { y0: -21.4, y1: 19.6 }) : g;
    stepped(d, g, D ? 58 : 53, { body: GRAY2, top: GRAY2 });
    slab(rounded(-h + .5, h - .5, q.y0, q.y1, Math.min(D ? 3.4 : 2.4, W * .12)), zb - (D ? 6 : 5), zb, 1, WHITE); quad(-h + 1, h - 1, q.y0 - 6, q.y0 + .5, D ? 58.1 : 46.13, SHADE);
    box([-h + 4, q.y1 - 1.9, zb - 1], [h - 4, q.y1 - 1, zb + .2], d.color, 0);
    if (!one) {
      var a = x(.05), b = x(D ? .16 : .145), y0 = at(86.5, -18), y1 = at(52, 14.5), r = (b - a) * .32;
      slab(rounded(a - .5, b + .5, y0 - .5, y1 + .5, r + .4), zb - .3, zb + .12, 0, [.62, .64, .66]); slab(rounded(a, b, y0, y1, r), zb - .3, zb + .18, 0, SLATE); box([a + (b - a) * .62, y0 + r, zb - .3], [b - .15, y1 - r, zb + .22], [.40, .43, .47], 0); box([a + .1, y1 - r - 2.4, zb - .3], [b - .15, y1 - r, zb + .23], HOLE, 0);
    }
    screen(x(one ? .12 : D ? .25 : .21), x(one ? .88 : .93), at(one ? 60.4 : 62.2, -3), at(one ? 51.6 : 52.4, 11.2), zb, [['12:00', 1, '#1F2A1F']], { fill: D ? .68 : .9, max: [460, 260] });
    [['MENU', 0], ['\u2212', -1], ['+', 1], ['OK', 0]].forEach(function (n, i) {
      var bx = x(one ? .17 + .22 * i : D ? .31 + .185 * i : .26 + .12 * i), r = Math.min(D ? 2.5 : 1.9, W * (one ? .075 : .048)), y = at(one ? 75.6 : 80.8, -12.6); button(bx, y, zb, r, n[1]);
      if (D && !one) text(bx - 4.2, bx + 4.2, -9.2, -6, zb + .12, [[n[0], 1, '#374151', 1]]);
    });
    if (!D) return;
    if (one) { text(-h + 1.8, h - 1.8, 12.6, 16.6, zb + .12, [['Alkonykapcsoló', 1, '#374151']]); return; }
    text(x(.25), x(.72), 14.2, 17.4, zb + .12, [['Alkonykapcsoló', 1, '#1F2937']], { left: true }); text(x(.76), x(.93), 14.2, 17.4, zb + .12, [['10 A', 1, '#1F5F9C']]);
    ['0', '6', '12', '18', '24'].forEach(function (n, i) { var c = x(.27 + .16 * i); text(c - 2.2, c + 2.2, 12.1, 14.1, zb + .12, [[n, 1, '#4B5563', 1]]); });
    box([x(.27), -19.4, zb - .3], [x(.52), -17.3, zb + .15], HOLE, 0);
  }

  // ---------- Sorkapcsok ----------
  // Síntartó hátoldal a forgatható nézethez, ahol nincs közös ház
  function foot(x0, x1, c) { prism(x0, x1, [[-42, 30.5], [42, 30.5]], [[-42, 0], [-18, 0], [-17.99, 6.3], [17.99, 6.3], [18, 0], [42, 0]], c); }
  // names(d): vezetőnként egy kapocs; mindegyiken színes felső rész két oszlop kis nyílással (rows sorban), alatta szürke, előreugró rész a jellel és a nagy nyílással
  function buildTerminal(names, rows) {
    return function (d, g) {
      var D = g.deep, u = g.px, list = names(d), n = list.length, col = g.W / n, zf = D ? 60 : 54, yb = D ? 3 : g.at(68.5, zf), back = D ? 30 : g.z0, gap = n > 1 ? .5 * u : D ? .4 : 1.5 * u;
      if (D) foot(-g.W / 2 + gap, g.W / 2 - gap, CLAMP); else if (n > 1) box([-g.W / 2, -42.2, g.z0], [g.W / 2, 42.2, 40], DARK, 0);
      list.forEach(function (name, i) {
        var a = -g.W / 2 + col * i + gap, b = a + col - 2 * gap, m = (a + b) / 2, c = TERM[name] || TERM.L, r = Math.min(D ? 3 : (rows === 4 ? 3.8 : 4.4) * u, col * .11), off = Math.min(Math.max(col * .2, D ? 4 : 11 * u), (b - a) / 2 - r * 1.2 - .6);
        box([a, yb - 2, back], [b, 42.5, 46], c, 1); box([a, -42.5, back], [b, yb, zf], CLAMP, 1.3); box([a + 1, yb - 2.4, zf - 1], [b - 1, yb - 1.4, zf + .25], d.color, 0);
        quad(a, b, yb - .5, yb + 5, 46.1, [SHADE[0], SHADE[3], SHADE[2], SHADE[1]]);
        for (var j = 0; j < rows; j++) { var y = D ? 36.6 - (rows === 4 ? j * 8.6 : 6 + j * 14) : g.at(rows === 4 ? 30.5 + j * 9.2 : 35 + j * 15, 46); hole(m - off, y, 46, r, [.80, .82, .84]); hole(m + off, y, 46, r, [.80, .82, .84]); }
        hole(m, D ? -29 : g.at(98.8, zf), zf, Math.min(D ? 7 : 6.4 * u, col * .3), WHITE2);
        if (D) text(a + 1.5, b - 1.5, -17, -4, zf + .12, [[name === 'L' ? d.label : name, 1, '#111827']], { max: [240, 160] });
      });
    };
  }
  // Nulla- és PE-blokk: két hosszú színes sín; a nyílások száma és helye a 2D rajzé
  function buildBlock(d, g) {
    var D = g.deep, u = g.px, h = g.W / 2, z = D ? 58 : 54, x0 = -h + (D ? 16 : 32 * u), x1 = h - (D ? 4 : 8 * u), step = (x1 - x0) / 16, r = Math.max(.4, Math.min(D ? 4.4 : 4.6 * u, step * .36));
    if (D) foot(-h + .3, h - .3, GRAY); box([-h + .2, -42.5, D ? 30 : g.z0], [h - .2, 42.5, 46], GRAY, 1);
    ['N', 'PE'].forEach(function (name, i) {
      var y1 = D ? (i ? -1.2 : 24) : g.at(i ? 70.5 : 31, z), y0 = D ? y1 - 22.8 : g.at(i ? 105.5 : 66, z), y = (y0 + y1) / 2; box([-h + 3 * u, y0, 44], [h - 3 * u, y1, z], TERM[name], 1.1);
      for (var j = 0; j < 16; j++) hole(x0 + step * (j + .5), y, z, r, [.80, .82, .84]);
      if (D) text(-h + 4, x0 - 1, y - 5, y + 5, z + .12, [[name, 1, '#fff']], { max: [160, 130] });
      quad(-h + 3 * u, h - 3 * u, y0 - 4, y0 + .4, i ? 46.12 : D ? 46.12 : z - 4, SHADE);
    });
  }

  // ---------- Mágneskapcsoló, csengőtrafó, tápegység ----------
  // Megnevezés az előlap tetején, a forgatható nézetben
  function title(g, s) { var w = Math.min(g.W / 2 - 1.6, 20); text(-g.W / 2 + 1.6 + (g.W > 40 ? 1.4 : 0), g.W > 40 ? -g.W / 2 + 3 + 2 * w : g.W / 2 - 1.6, 14.4, 19.4, g.zb + .12, [[s, 1, '#374151']], { left: g.W > 40, max: [440, 110] }); }
  // Szellőzőrések a ház tetején (csak forgatva látszanak)
  function vents(g, n) { if (g.deep) for (var i = 0; i < n; i++) box([-g.W / 2 + 4, 42, 7 + i * 4.4], [g.W / 2 - 4, 42.62, 8.6 + i * 4.4], SLATE, 0); }
  // Balra a jel és az áram, jobbra a kis ablak az állásjelzővel; az állást a terv nem tárolja, ezért középen áll
  function buildContactor(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, u = g.px, one = d.modules === 1, x = -h + W * (one ? .78 : .76), w = Math.min(D ? 3.4 : 4.6 * u, W * .12), y0 = D ? -14 : g.at(77, zb), y1 = D ? (one ? -1 : 9) : g.at(53, zb), m = (y0 + y1) / 2, q = (y1 - y0) * .2; if (D && one) x = 0;
    housing(d, g, Math.max(1, d.top.length), { body: WHITE2, top: WHITE });
    box([x - w - .8, y0 - .8, zb - .5], [x + w + .8, y1 + .8, zb + .4], [.60, .63, .66], .3); box([x - w, y0, zb], [x + w, y1, zb + .5], HOLE, .1); box([x - w * .8, m - q, zb], [x + w * .8, m + q, zb + 1.5], RED2, .4);
    if (!D) return;
    var c = String(d.q.contacts || ''), L = [[d.q.In + ' A', 1.5, '#1F2937'], [(d.top.length > 2 ? '4P' : '2P'), .9, '#4B5563']].concat(one || !c ? [] : [[c, .7, '#4B5563']]);
    title(g, 'Mágneskapcsoló'); if (one) text(-h + 2.6, h - 2.6, 2, 13, zb + .12, L, { max: [330, 300] }); else text(-h + 3, x - w - 2.5, -15, 12, zb + .12, L, { left: true, max: [560, 460] });
  }
  // Balra a felirat, jobbra a trafó rajzjele: két egymásba érő kör
  function buildTrafo(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, u = g.px, INK = [.24, .28, .33], r = Math.min(D ? 6.4 : 8.4 * u, W * .092), x = -h + W * .76, y = D ? 0 : g.at(70, zb), w = Math.max(.35, r * .12);
    housing(d, g, 2, { body: WHITE2, top: WHITE }); vents(g, 7);
    if (d.modules > 1) { [-1, 1].forEach(function (s) { var cx = x + s * r * .66; cyl(cx, y, zb - .1, zb + .18, r, INK, r - w, INK); rod(cx + s * r, y, cx + s * r * 1.45, y, zb + .02, w, INK); }); }
    if (D) title(g, 'Csengőtrafó'); if (D) text(-h + 3, d.modules > 1 ? x - r * 2.4 : h - 2, -9, 8, zb + .12, [[d.q.v, 1, '#1F2937']], { left: d.modules > 1, max: [600, 420] });
  }
  // Balra a felirat, középen a zöld LED, jobbra szellőzőrések
  function buildSupply(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, u = g.px, one = d.modules === 1, x = function (f) { return -h + f * W; }, lx = x(one ? .87 : .53), ly = D ? 9 : g.at(57.5, zb), i, a = x(.62), b = x(.94), y0 = D ? -16 : g.at(85, zb), y1 = D ? 11 : g.at(54.5, zb), n = D ? 7 : 6, t = (y1 - y0) / n;
    housing(d, g, 2, { body: WHITE2, top: WHITE }); vents(g, 7);
    if (!one) for (i = 0; i < n; i++) slab(capsule(a + t * .22, y0 + t * (i + .5), t * .22, t * .22, b - a - t * .44, 0), zb - .1, zb + .1, 0, HOLE);
    dome(lx, ly, zb, D ? 1.5 : Math.min(2.7 * u, W * .05), LED, 1);
    if (D) title(g, 'Tápegység'); if (D) text(-h + (one ? 1.6 : 3), (one ? h - 1.6 : x(.6)), -14, 6, zb + .12, [[d.q.v, 1.4, '#1F2937'], [d.q.w + ' W', 1, '#1F5F9C']], { left: !one, max: [520, 460] });
  }

  // ---------- Lámpák ----------
  // Egymás alatt a három lámpa, mellettük a jelük
  function buildPhase(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, u = g.px; housing(d, g, 1, { body: WHITE2, top: WHITE });
    LAMPS.forEach(function (c, i) { var r = D ? 2.7 : Math.min(3.9 * u, W * .13), x = D ? -h + Math.min(W * .3, 9) : -h + W * .2, y = D ? 9.5 - i * 9.6 : g.at(56.4 + i * 10.4, zb); dome(x, y, zb, r, c, r * .7); if (D) text(x + 4.4, x + 11.4, y - 2.4, y + 2.4, zb + .12, [['L' + (i + 1), 1, '#1F2937']], { max: [160, 110] }); });
    if (D) title(g, 'Fázisjelző');
  }
  function lampR(W) { return Math.min(11.6, W * .28); } // képpontban a szekrényrajzon; W: a készülék szélessége képpontban
  function buildLamp(d, g) {
    var D = g.deep, zb = g.zb, r = D ? 6.2 : lampR(g.W / g.px) * g.px; housing(d, g, 1, { body: WHITE2, top: WHITE }); dome(0, D ? -2 : g.at(64, zb), zb, r, LAMPS[0], r * .7);
    if (D) title(g, 'Jelzőlámpa');
  }

  // ---------- DIN dugalj ----------
  // Kerek, földelt aljzat: perem, mélyebb fenék két nyílással, fent és lent a földelő érintkező
  function socketLayout(d, W) { return d.modules === 1 ? { y: 64.8, r: Math.min(9, W * .27) } : { y: 69.6, r: Math.min(13.2, W * .3) }; } // a szekrényrajzon: y képpontban, r mm-ben
  function buildSocket(d, g) {
    var D = g.deep, zb = g.zb, l = socketLayout(d, g.W), r = D ? Math.min(19.6, g.W * .4) : l.r, y = D ? 0 : g.at(l.y, zb), k = r / 19.6; housing(d, g, 1, { body: WHITE2, top: WHITE });
    cyl(0, y, zb - 1, zb + 3.4 * k, r, WHITE, r * .9, [.70, .71, .70]); cyl(0, y, zb - 1, zb + .3, r * .9, [.84, .85, .84]);
    [-1, 1].forEach(function (s) {
      cyl(s * 9.5 * k, y, zb, zb + .5, 3.3 * k, [.74, .75, .74]); cyl(s * 9.5 * k, y, zb, zb + .62, 2.5 * k, HOLE);
      box([-2.6 * k, y + s * r * .88 - (s > 0 ? 3.4 * k : 0), zb], [2.6 * k, y + s * r * .88 + (s < 0 ? 3.4 * k : 0), zb + 2.6 * k], STEEL, .4 * k); // földelő érintkező
      box([s * r * .9 - (s > 0 ? 1.8 * k : 0), y - 2.2 * k, zb], [s * r * .9 + (s < 0 ? 1.8 * k : 0), y + 2.2 * k, zb + 2.8 * k], WHITE2, .3 * k); // vezetőbütyök
    });
  }

  // ---------- Kézi átkapcsoló ----------
  // x, k: a kar tengelyének helye és a méretaránya; keskeny készüléken a felirat a kar fölött van
  function changeLayout(d, W) { var slim = d.modules < 3; return { slim: slim, x: slim ? .34 : .5, y: slim ? 77 : 72, k: Math.min(slim ? .5 : .84, W * (slim ? .34 : .3) / 17) }; }
  function buildChange(d, g, on, ang) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, l = changeLayout(d, W), k = D ? Math.min(1.1, W * .45 / 17) : l.k, x = -h + (D && l.slim ? .5 : l.x) * W, y = D ? (l.slim ? -4 : -2) : g.at(l.y, zb), z = zb + .5, th = Math.PI / 2 + ang * .87, C = Math.cos(th), Sn = Math.sin(th);
    housing(d, g, 4, { body: GRAY2, top: WHITE });
    if (!l.slim || D) { box([x - 17 * k, y - 12.6 * k, zb - .5], [x + 17 * k, y + 17.4 * k, z], [.80, .82, .84], .3); [['I', 1], ['0', 0], ['II', -1]].forEach(function (m) { var t = Math.PI / 2 + m[1] * .87, a = x + Math.cos(t) * 14 * k, b = y + Math.sin(t) * 14 * k; text(a - 3 * k, a + 3 * k, b - 2.9 * k, b + 2.9 * k, z + .05, [[m[0], 1, '#111827']], { max: [120, 120] }); }); }
    cyl(x, y, z, z + 5 * k, 10.4 * k, [.17, .18, .2]); slab(capsule(x - C * 6.2 * k, y - Sn * 6.2 * k, 3.4 * k, 3.4 * k, 12.4 * k, th), z + 4 * k, z + 13 * k, 1.1 * k, RED2);
    var p = function (r, s) { return [x + C * r * k - Sn * s * k, y + Sn * r * k + C * s * k]; }; slab([p(8.4, 0), p(4.6, 1.9), p(4.6, -1.9)], z + 12 * k, z + 13.15 * k, 0, WHITE);
    if (D && !l.slim) text(-h + 3, x - 17 * k - 2.5, -13, 14, zb + .12, [['Kézi', .8, '#374151'], ['átkapcsoló', .8, '#374151'], ['63 A', 1.4, '#1F2937'], ['4P', .9, '#4B5563']], { max: [480, 420] });
  }

  // ---------- Vakfedél, egyéb készülék ----------
  function buildBlank(d, g) { // sima lap, modulonként finom osztóvonallal
    housing(d, g, 1, { body: GRAY2, top: WHITE2, plain: true }); for (var i = 1; i < d.modules; i++) { var x = -g.W / 2 + i * g.W / d.modules; box([x - .2, g.y0 + 1.3, g.zb - .2], [x + .2, g.y1 - 1.3, g.zb + .03], [.66, .68, .70], 0); }
  }
  // Általános test: keretes mezőben a felhasználó rövid jele, forgatva a megnevezés is
  function buildOther(d, g) {
    var D = g.deep, h = g.W / 2, zb = g.zb, m = D ? Math.min(2.4, h * .2) : (d.modules === 1 ? 1 : 3) * g.px, y0 = D ? -12 : g.at(76.5, zb), y1 = D ? 14 : g.at(53.5, zb); housing(d, g, Math.max(1, d.top.length), { body: GRAY2, top: WHITE2 });
    box([-h + m, y0, zb - .5], [h - m, y1, zb + .35], [.62, .65, .68], .3); box([-h + m + .7, y0 + .7, zb], [h - m - .7, y1 - .7, zb + .5], WHITE, .1);
    if (D) { var n = d.q.name && d.q.name !== d.label; text(-h + m + 1.6, h - m - 1.6, n ? 0 : -6, n ? y1 - 2 : 8, zb + .6, [[d.label, 1, '#1F2937']], { max: [700, 300] }); if (n) text(-h + m + 1.4, h - m - 1.4, y0 + 2, -1.5, zb + .6, [[d.q.name, 1, '#4B5563']], { max: [800, 200] }); }
  }

  // ---------- Készüléktípusok ----------
  // Új típus felvétele: egy sor ide, a fenti építőelemekből összerakott build függvénnyel. A többi (gyorsítótár, forgatás, kapcsoló, nyomtatás) innen dolgozik.
  // name: megnevezés a forgatható nézetben, about(d): az adatai; lever: van kapcsolható kar; states: a kar több állása sorban [név, elfordulás], az első a szekrényrajzé; key(d): ami a méreten és a pólusszámon túl a szekrényrajz képén is látszik;
  // place(d, W, w): a lap saját szövegeinek és jeleinek helye a képen (W mm, w képpont széles készüléknél): { jel: [közepe %-ban, felső széle képpontban, betűméret] },
  // jel: t, c = felirat, no = kör száma, fib = FI jele, nofeed = ✕, mark = hibajel, body = a kezelőszerv vagy az aljzat a képen [közepe %-ban, felső széle, mérete]; ami nincs benne, az a képen nem jelenik meg. sw: a karos készülékek régebbi elrendezése (app.css)
  var fits = function (px, w, share, n) { return Math.max(7, Math.min(px, w * share / n / .64)); }; // betűméret, amellyel n betű elfér a szélesség share részén
  var TYPES = {
    fi: { name: 'FI-relé', lever: true, build: buildFi, key: function (d) { return [d.In, d.idn, d.rtype]; }, about: function (d) { return [d.poles + ' pólus', d.In + ' A', d.idn + ' mA', d.rtype + ' típus']; } },
    mcb: { name: 'Kismegszakító', lever: true, sw: true, fine: true, build: buildMcb, about: function (d) { return [d.pole, d.label, d.kA + ' kA']; } },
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
    } },
    impulzusrele: { name: 'Impulzusrelé', lever: true, build: buildPulse, about: function () { return ['16 A']; }, place: function (d, W, w) { return { t: [50, 50.4, fits(13, w, .9, 3)], fib: [50, 79.3], nofeed: [50, 28.5] }; } },
    idokapcsolo: { name: 'Időkapcsoló', build: buildTimer, key: function (d) { return [d.q.kind]; }, about: function (d) { return [d.q.kind]; }, place: function (d, W, w) {
      return d.modules === 1 ? { t: [50, 59.9, fits(12, w, .8, 3)], fib: [50, 79.3], nofeed: [50, 28.5] } : { t: [d.q.kind === 'analóg' ? 80 : 79, 53, fits(15, w, .36, 3)], fib: [80, 74], nofeed: [50, 28.5] };
    } },
    lepcsohazi: { name: 'Lépcsőházi automata', build: buildStair, about: function () { return []; }, place: function (d, W, w) { return { t: [50, 56.8, fits(12, w, .96, 4.65)], fib: [50, 79.3], nofeed: [50, 28.5] }; } },
    csengo: { name: 'Moduláris csengő', build: buildBell, about: function () { return ['230 V']; }, place: function (d, W, w) { return { t: [50, 50.4, fits(12, w, .96, 4.65)], fib: [50, 79.3], nofeed: [50, 28.5] }; } },
    alkonykapcsolo: { name: 'Alkonykapcsoló', build: buildDusk, about: function () { return ['10 A']; }, place: function (d, W, w) {
      return d.modules === 1 ? { t: [50, 60.6, fits(12, w, .96, 6)], fib: [50, 79.3], nofeed: [50, 28.5] } : { t: [57, 63.2, fits(13, w, .7, 6)], fib: [82, 75.5], nofeed: [50, 28.5] };
    } },
    // a kapcsok jele és nyílásai a 2D rajz elemeinek helyén maradnak (app.css)
    fokapocs: { name: 'Főelosztó kapocs', build: buildTerminal(function (d) { return [/^(N|PE)$/.test(d.q.pole) ? d.q.pole : 'L']; }, 4), key: function (d) { return [/^(N|PE)$/.test(d.q.pole) ? d.q.pole : 'L']; }, about: function (d) { return [d.label]; } },
    fosorkapocs: { name: 'Főelosztó sorkapocs', build: buildTerminal(function () { return ['L1', 'L2', 'L3', 'N']; }, 2), about: function (d) { return ['4P', d.label]; } },
    npeblokk: { name: 'N/PE sorkapocs-blokk', build: buildBlock, about: function () { return []; } },
    magneskapcsolo: { name: 'Mágneskapcsoló', build: buildContactor, about: function (d) { return [d.q.In + ' A', d.q.contacts]; }, place: function (d, W, w) {
      return d.modules === 1 ? { t: [33, 50.4, 14], c: [33, 64.5, fits(11, w, .62, 4)], fib: [50, 78.4], nofeed: [50, 28.5] } : { t: [32, 50.5, 16], c: [32, 66, 11], fib: [32, 79.3], nofeed: [50, 28.5] };
    } },
    csengotrafo: { name: 'Csengőtrafó', build: buildTrafo, about: function (d) { return [d.q.v]; }, place: function (d, W, w) { return d.modules === 1 ? { t: [50, 50.4, fits(13, w, .96, 5)], c: [50, 64.5, fits(11, w, .96, 6)], fib: [50, 78.4], nofeed: [50, 28.5] } : { t: [27, 50.5, fits(16, w, .5, 5)], c: [27, 66, fits(11, w, .5, 6)], fib: [27, 79.3], nofeed: [50, 28.5] }; } },
    tapegyseg: { name: 'Tápegység', build: buildSupply, about: function (d) { return [d.q.v, d.q.w + ' W']; }, place: function (d, W, w) { return d.modules === 1 ? { t: [40, 50.4, fits(13, w, .72, 3)], c: [50, 64.5, 11], fib: [50, 78.4], nofeed: [50, 28.5] } : { t: [25, 50.5, fits(16, w, .46, 3)], c: [25, 66, 11], fib: [25, 79.3], nofeed: [50, 28.5] }; } },
    fazisjelzo: { name: 'Fázisjelző', build: buildPhase, about: function () { return ['L1', 'L2', 'L3']; }, place: function (d, W, w) { return { t: [64, 57, fits(14, w, .62, 3.4)], fib: [67, 74.5], nofeed: [50, 28.5] }; } },
    jelzolampa: { name: 'Jelzőlámpa', build: buildLamp, about: function () { return []; }, place: function (d, W, w) { var r = lampR(w); return { body: [50, 64 - r, 2 * r], fib: [50, 78.4], nofeed: [50, 28.5] }; } },
    dindugalj: { name: 'DIN dugalj', build: buildSocket, about: function () { return ['230 V']; }, place: function (d, W, w) { var l = socketLayout(d, W), r = l.r * w / W; return { body: [50, l.y - r, 2 * r], fib: d.modules === 1 ? [50, 78.4] : [86, 77], nofeed: [50, 28.5] }; } },
    atkapcsolo: { name: 'Kézi átkapcsoló', states: [['0', 0], ['I', 1], ['0', 0], ['II', -1]], build: buildChange, about: function () { return ['4P', '63 A']; }, place: function (d, W, w) {
      var l = changeLayout(d, W), r = 10.4 * l.k * w / W, side = 25 - 8.5 * l.k / W * 100, body = [l.x * 100, l.y - r, 2 * r]; return l.slim ? { t: [50, 49.5, fits(12, w, .96, 5)], body: body, fib: [76, 78.5], nofeed: [50, 28.5] } : { t: [side, 52, fits(16, w, side / 50, 5)], c: [side, 67, 11], body: body, fib: [100 - side, 71], nofeed: [50, 28.5] };
    } },
    vakfedel: { name: 'Vakfedél', build: buildBlank, about: function (d) { return [d.modules + ' modul']; }, place: function () { return {}; } },
    egyeb: { name: 'Egyéb készülék', build: buildOther, about: function (d) { return [d.label]; }, place: function (d, W, w) { return { t: [50, 58, fits(16, w, .84, d.label.length)], fib: [50, 78.5], nofeed: [50, 28.5] }; } }
  };
  var fine = false, fresh = false; // fine: a mostani modell a finom árnyalóval készül; fresh: az árnyékképe még nincs kész
  function build(d, g, on, ang) { D = []; Q = []; wipe(); fine = !!TYPES[d.kind].fine && !!fineStart(); fresh = true; TYPES[d.kind].build(d, g, on, ang); var gl = G.gl; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, G.tex); gl.generateMipmap(gl.TEXTURE_2D); }
  function upload() { var gl = G.gl; gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D.concat(Q)), gl.DYNAMIC_DRAW); }
  // eye: a szem helye a készülékhez képest; nélküle párhuzamos vetítés
  function draw(w, h, M, R, eye) {
    var gl = G.gl, n = D.length / S; if (G.cv.width !== w || G.cv.height !== h) { G.cv.width = w; G.cv.height = h; }
    if (fine && fresh) shadowMap(n); fresh = false;
    var U = fine ? G.fine.u : G; gl.useProgram(fine ? G.fine.a : G.pr); gl.viewport(0, 0, w, h); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(U.M, false, M); gl.uniformMatrix3fv(U.R, false, R);
    if (fine) { gl.uniformMatrix4fv(U.L, false, G.fine.Lm); gl.uniform3fv(U.K, KEY); gl.uniform4fv(U.E, eye ? eye.concat(1) : [R[2], R[5], R[8], 0]); gl.uniform1f(U.Z, eye ? .16 : 0); }
    gl.uniform1f(U.X, 0); gl.drawArrays(gl.TRIANGLES, 0, n); gl.depthMask(false); gl.uniform1f(U.X, 1); gl.drawArrays(gl.TRIANGLES, n, Q.length / S); gl.depthMask(true);
    stat.draws++;
  }

  // ---------- Kép a szekrényrajzba ----------
  // Szemből, kissé felülről, párhuzamos vetítéssel: a készülék körvonala így pontosan a modulhely téglalapja.
  // A mm-ben mért szélesség a hely arányát követi, ezért a csavarok kerekek maradnak, és a csatlakozópontok alatti oszlopok a pontokhoz igazodnak.
  var TILT = 17 * Math.PI / 180, cs = Math.cos(TILT), sn = Math.sin(TILT), Z0 = 16;
  function cabinetGeom(w, h) {
    var s = h / (85 * cs + (46 - Z0) * sn), k = h / 132, zb = 60;
    function at(px, z) { return 42.5 + ((z - Z0) * sn - px * k / s) / cs; } // a képpontban (132 képpontos magasságnál) megadott hely y értéke z mélységben
    return { at: at, W: w / s, z0: Z0, zb: zb, yt: at(34.5, 47), yb: at(98, 47), y0: at(90, zb), y1: at(48, zb), lt: at(66.5, zb), sc: .74, k: .68, px: 1 / s }; // px: egy képpont mm-ben
  }
  // Az FI-n kívül a feliratok és jelek a lap saját szövegei (app.css), ezért az azonos fajtájú és méretű készülékek egyetlen képet használnak
  var cache = {}, order = [];
  function image(d, w, h, dpr) {
    var T = TYPES[d.kind], key = [d.kind, d.poles, d.modules].concat(T.key ? T.key(d) : [], [Math.round(w * dpr), Math.round(h * dpr), dpr]).join('|'), hit = cache[key]; if (hit) return hit;
    if (!start()) return null;
    var t0 = performance.now(), W = Math.round(w * dpr), H = Math.round(h * dpr), ss = Math.min(2, 4096 / Math.max(W, H)), g = cabinetGeom(w, h);
    build(d, g, true, T.states ? T.states[0][1] : 1); upload();
    var tall = 85 * cs + (46 - Z0) * sn, mid = (-46 * sn - Z0 * sn) / 2;
    draw(Math.round(W * ss), Math.round(H * ss), [2 / g.W, 0, 0, 0, 0, 2 * cs / tall, -sn / 120, 0, 0, -2 * sn / tall, -cs / 120, 0, 0, -2 * mid / tall, 0, 1], [1, 0, 0, 0, cs, sn, 0, -sn, cs]);
    if (G.gl.isContextLost()) return null;
    var out = document.createElement('canvas'), x = out.getContext('2d'); out.width = W; out.height = H; x.imageSmoothingQuality = 'high'; x.drawImage(G.cv, 0, 0, W, H);
    cache[key] = out; order.push(key); if (order.length > 80) delete cache[order.shift()]; // a legrégebbi kép kiesik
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
        ['t', 'c', 'no', 'fib', 'nofeed', 'body'].forEach(function (k) { var a = at[k]; c.toggle('no-' + k, !a); if (a) { q.el.style.setProperty('--at-' + k + '-x', a[0].toFixed(2) + '%'); q.el.style.setProperty('--at-' + k + '-y', a[1] + 'px'); if (a[2]) q.el.style.setProperty('--at-' + k + '-z', a[2].toFixed(1) + 'px'); } });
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
    var T = TYPES[d.kind], W = 18 * d.modules, g = { W: W, deep: true, zb: 68, yt: 30.5, yb: -30.5, y0: -22.4, y1: 22.4, lt: 4, sc: .9, k: 1, px: .68 };
    var box_ = document.createElement('dialog'); box_.className = 'v3-dlg'; box_.setAttribute('aria-label', T.name + ' forgatása 3D-ben');
    box_.innerHTML = '<div class="v3-head"><h2></h2><button type="button" class="btn" data-v3="close">Bezárás</button></div><canvas tabindex="0" role="img"></canvas>' +
      '<p class="note">Húzd az ujjad a forgatáshoz, két ujjal nagyíthatsz.</p><div class="v3-foot">' + (T.lever || T.states ? '<button type="button" class="btn primary" data-v3="lever"></button>' : '') + '<button type="button" class="btn" data-v3="in">Nagyítás</button><button type="button" class="btn" data-v3="out">Kicsinyítés</button><button type="button" class="btn" data-v3="home">Alapnézet</button></div>';
    var h2 = box_.querySelector('h2'), small = document.createElement('span'); h2.textContent = title; small.textContent = sub; h2.appendChild(small);
    var cv = box_.querySelector('canvas'), x = cv.getContext('2d'), yaw, pit, zm, on = true, step = 0, ang = T.states ? T.states[0][1] : 1, raf = 0, stale = true, ps = {}, pd = 0, still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    function home() { yaw = .5; pit = .32; zm = 1; }
    function after() { return (step + 1) % T.states.length; }
    function name() { var b = box_.querySelector('[data-v3="lever"]'); if (b) b.textContent = T.states ? 'Kapcsolás: ' + T.states[after()][0] : on ? 'Lekapcsolás' : 'Felkapcsolás'; }
    function clampZoom(z) { zm = Math.max(.6, Math.min(3, z)); }
    function tiltBy(v) { pit = Math.max(-1.4, Math.min(1.4, pit + v)); }
    function ask() { if (!raf) raf = requestAnimationFrame(frame); }
    function frame() {
      raf = 0; var to = T.states ? T.states[step][1] : on ? 1 : -1;
      if (ang !== to) { ang += (to - ang) * .35; if (still || Math.abs(to - ang) < .02) ang = to; stale = true; }
      var r = Math.min(2, window.devicePixelRatio || 1), w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r); if (!w || !h) return;
      if (!start()) { close(); return; }
      if (stale) { build(d, g, on, ang); upload(); stale = false; }
      var cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pit), sx = Math.sin(pit), R = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy], asp = w / h, fo = 3.4, near = 40, t = [0, 1, 2].map(function (i) { return -R[6 + i] * 34; });
      t[2] -= (Math.max(225, (W * .45 + 34) * 3.4 / asp) + 35) / zm; var far = Math.max(1200, 400 - t[2]); // a leghosszabb blokk vége se vágódjon le
      var A = (far + near) / (near - far), B = 2 * far * near / (near - far), M = [];
      for (var j = 0; j < 4; j++) { var a = j < 3 ? [R[j * 3], R[j * 3 + 1], R[j * 3 + 2], 0] : [t[0], t[1], t[2], 1]; M.push(a[0] * fo / asp, a[1] * fo, a[2] * A + a[3] * B, -a[2]); }
      draw(w, h, M, R, [0, 1, 2].map(function (i) { return -(R[i * 3] * t[0] + R[i * 3 + 1] * t[1] + R[i * 3 + 2] * t[2]); })); cv.width = w; cv.height = h; x.drawImage(G.cv, 0, 0);
      cv.setAttribute('aria-label', '3D ' + (/^(FI|DIN|N\/PE)/.test(T.name) ? T.name : T.name.charAt(0).toLowerCase() + T.name.slice(1)) + T.about(d).concat(T.states ? T.states[step][0] + ' állás' : T.lever ? on ? 'bekapcsolva' : 'kikapcsolva' : []).map(function (a, i) { return (i ? ', ' : ': ') + a; }).join(''));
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
      if (a === 'lever') { if (T.states) step = after(); else on = !on; stale = true; name(); }
      if (a === 'in') clampZoom(zm * 1.3); if (a === 'out') clampZoom(zm / 1.3); if (a === 'home') home();
      ask();
    });
    function shut() { if (open !== shut) return; open = null; window.removeEventListener('resize', ask); cancelAnimationFrame(raf); raf = -1; if (box_.open && box_.close) box_.close(); box_.remove(); }
    box_.addEventListener('close', shut);
    document.body.appendChild(box_); name(); home(); open = shut; window.addEventListener('resize', ask);
    try { box_.showModal(); } catch (e) { box_.setAttribute('open', ''); }
    ask(); return true;
  }

  window.View3D = { has: function (kind) { return Object.prototype.hasOwnProperty.call(TYPES, kind); }, ready: function () { return !!start(); }, paint: paint, copy: copy, rotate: rotate, close: close, stat: stat };
})();
