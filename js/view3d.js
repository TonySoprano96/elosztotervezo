/* Elosztószekrény-tervező – 3D megjelenítő, külső könyvtár nélkül.
   Egyetlen, a lapra nem kitett WebGL-vászon rajzol mindent; a kész kép sima 2D vászonra kerül, így készülékenként nincs külön
   WebGL-környezet, és folyamatos rajzolás sincs. Ha a böngészőben nincs WebGL, minden hívás üresen tér vissza: marad a 2D rajz. */
(function () {
  'use strict';
  var S = 11; // számok csúcsonként: hely, irány, szín, textúrahely
  // A világos színek szándékosan nem tiszta fehérek: a finom megvilágítás emeli fel őket
  var SHELL = [.865, .87, .86], GRAY = [.745, .755, .775], GRAY2 = [.80, .81, .82], WHITE = [.885, .89, .885], WARM = [.86, .85, .825], BLACK = [.12, .13, .15], SLATE = [.205, .225, .26], INK = [.2, .23, .27], HOLE = [.10, .11, .12], DARK = [.13, .15, .18], STEEL = [.74, .75, .77], RAIL = [.80, .81, .82],
    ARM = [.17, .185, .21], RED = [.86, .16, .12], RED2 = [.74, .13, .10], GREEN = [.10, .56, .24], ORANGE = [.90, .45, .09], BLUE = [.14, .37, .64], LCD = [.60, .67, .42], LCD2 = [.45, .55, .46], LED = [.16, .75, .30], KEYS = [.55, .57, .60],
    CLAMP = [.83, .84, .83], TERM = { N: [.16, .42, .80], PE: [.27, .60, .15], L: [.57, .59, .62] }, LAMPS = [[.10, .66, .28], [.92, .64, .06], [.86, .15, .12]]; // a kapcsok és a lámpák színe a 2D rajzéval egyezik
  var stat = { contexts: 0, draws: 0, first: null }; // méréshez és teszthez

  // ---------- WebGL ----------
  var G = null, failed = false;
  var VS = 'attribute vec3 p,n,c;attribute vec2 u;uniform mat4 M;uniform mat3 R;varying vec3 N,C,P;varying vec2 U;void main(){N=R*n;C=c;U=u;P=p;gl_Position=M*vec4(p,1.);}';
  var FS = 'precision mediump float;varying vec3 N,C,P;varying vec2 U;uniform sampler2D T;uniform float X;void main(){if(X>.5){gl_FragColor=texture2D(T,U);return;}' +
    'vec3 n=normalize(N);float k=max(dot(n,normalize(vec3(-.45,.65,.75))),0.),f=max(dot(n,normalize(vec3(.8,-.1,.5))),0.),s=pow(max(dot(n,normalize(vec3(-.25,.4,1.))),0.),24.);' +
    'float a=mix(.8,1.,smoothstep(0.,50.,P.z));gl_FragColor=vec4(C*(.62+.08*n.y+.48*k+.16*f)*a+.07*s,1.);}';
  // Finom megjelenítés: valódi vetett árnyék, puha fények, matt műanyag és fém. A textúrahely itt anyagjelző: x = műanyag (0), fém (1) vagy üveg, fényes búra (2), y = takartság.
  // K: a főfény iránya a készülékhez rögzítve; E: a szem helye (w = 1) vagy iránya (w = 0); Z: a műanyag szemcséssége; 0 a szekrényrajzon, ahol az árnyék is lágyabb, hogy a jelek olvashatók maradjanak
  var KEY = [-.42, .60, .68], VS2 = 'attribute vec3 p,n,c;attribute vec2 u;uniform mat4 M,L;varying vec3 N,C,P,H;varying vec2 U;void main(){N=n;C=c;U=u;P=p;H=(L*vec4(p+n*.5,1.)).xyz*.5+.5;gl_Position=M*vec4(p,1.);}';
  var FS2 = 'precision highp float;varying vec3 N,C,P,H;varying vec2 U;uniform sampler2D T,D;uniform mat3 R;uniform vec3 K;uniform vec4 E;uniform float X,Z;' +
    'float h3(vec3 q){return fract(sin(dot(q,vec3(12.99,78.23,37.72)))*43758.55);}' +
    'float vn(vec3 q){vec3 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);vec2 o=vec2(0.,1.);return mix(mix(mix(h3(i),h3(i+o.yxx),f.x),mix(h3(i+o.xyx),h3(i+o.yyx),f.x),f.y),mix(mix(h3(i+o.xxy),h3(i+o.yxy),f.x),mix(h3(i+o.xyy),h3(i+o.yyy),f.x),f.y),f.z);}' +
    'float sh(){float s=0.;if(Z==0.){for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){float d=dot(texture2D(D,H.xy+vec2(float(i),float(j))*.0026),vec4(1.,1./255.,1./65025.,0.));s+=step(H.z-.0022,d);}return s/9.;}for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){float d=dot(texture2D(D,H.xy+vec2(float(i),float(j))*.0016),vec4(1.,1./255.,1./65025.,0.));s+=step(H.z-.0022,d);}return s/25.;}' +
    // stúdió: világos ég, sötétebb padló, két lágy fénypanel
    'vec3 env(vec3 r){float t=smoothstep(-.5,.9,r.y);vec3 e=mix(vec3(.20,.20,.21),vec3(.72,.74,.78),t);e+=1.5*smoothstep(.72,.9,dot(r,normalize(vec3(-.5,.6,.62))));e+=.7*smoothstep(.8,.93,dot(r,normalize(vec3(.85,.15,.5))));return e;}' +
    'void main(){vec3 b=C;float al=1.,o=1.-U.y,m=U.x;if(X>.5){vec4 t=texture2D(T,U);if(t.a<.01)discard;b=t.rgb/t.a;al=t.a;o=1.;m=0.;}b=pow(b,vec3(2.2));vec3 n=normalize(N);' +
    'if(Z>0.&&m<.5){vec3 q=P*4.5;float a=vn(q);n=normalize(n+Z*(vec3(vn(q+vec3(.35,0.,0.)),vn(q+vec3(0.,.35,0.)),vn(q+vec3(0.,0.,.35)))-a));}' +
    'vec3 v=normalize(E.xyz-P*E.w),w=R*n,l=normalize(K);float nl=max(dot(n,l),0.),s=nl>0.?(Z>0.?sh():mix(.42,1.,sh())):0.,f=max(dot(w,normalize(vec3(.75,.05,.65))),0.),nv=max(dot(n,v),0.),fr=.04+.96*pow(1.-nv,5.);' +
    'float amb=.31+.13*w.y+.10*w.z,sp=pow(max(dot(n,normalize(l+v)),0.),38.);vec3 rf=env(R*reflect(-v,n));' +
    'vec3 pl=b*(o*(amb+.20*f)+(.2+.5*o)*nl*s)+o*(rf*fr*.32+.10*sp*s),me=b*(rf*.8+.2)*o*(.5+.65*s)+.5*sp*s*b;vec3 gl=b*o*(amb+.25*f+.6*nl*s)+rf*(.05+.8*fr)+.35*sp*s;vec3 k=m>1.5?gl:mix(pl,me,m);' +
    'k=k/(1.+max(k-.82,0.)*.75);gl_FragColor=vec4(pow(k,vec3(1./2.2))*al,al);}';
  var VS3 = 'attribute vec3 p;uniform mat4 L;varying float d;void main(){gl_Position=L*vec4(p,1.);d=gl_Position.z*.5+.5;}';
  var FS3 = 'precision highp float;varying float d;void main(){vec3 e=fract(clamp(d,0.,.99999)*vec3(1.,255.,65025.));gl_FragColor=vec4(e-e.yzz*vec3(1./255.,1./255.,0.),1.);}';
  var NAMES = ['p', 'n', 'c', 'u'], SM = 1024;
  function program(gl, vs, fs) {
    var pr = gl.createProgram(); [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (q) { var o = gl.createShader(q[0]); gl.shaderSource(o, q[1]); gl.compileShader(o); gl.attachShader(pr, o); });
    NAMES.forEach(function (n, i) { gl.bindAttribLocation(pr, i, n); }); gl.linkProgram(pr); return gl.getProgramParameter(pr, gl.LINK_STATUS) ? pr : null;
  }
  // Az első finom készüléknél készül el; ha a böngésző nem tudja, a modell az egyszerű árnyalóval jelenik meg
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
  // Téglatest ch sugarú, simított élekkel; tf: a csúcsok elmozgatása (merev mozgás: forgatás, eltolás)
  function box(a, b, c, ch, tf) {
    var lo = [0, 1, 2].map(function (i) { return Math.min(a[i], b[i]); }), hi = [0, 1, 2].map(function (i) { return Math.max(a[i], b[i]); }), T = tf || function (p) { return p; }, x, q, o = T([0, 0, 0]);
    ch = Math.min(ch || 0, (hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2);
    var K = !ch ? [[0, -1], [0, 1]] : ch < .45 ? [[-1, -1], [0, -1], [0, 1], [1, 1]] : [[-1, -1], [-.41, -1], [0, -1], [0, 1], [.41, 1], [1, 1]]; // [a lekerekítés iránya, melyik saroknál]
    for (x = 0; x < 3; x++) for (q = -1; q < 2; q += 2) for (var i = 0; i < K.length - 1; i++) for (var j = 0; j < K.length - 1; j++) {
      var y = (x + 1) % 3, z = (x + 2) % 3, V = [], N = []; [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].forEach(function (e) {
        var u = K[e[0]], w = K[e[1]], l = Math.sqrt(1 + u[0] * u[0] + w[0] * w[0]), d = [], s = []; d[x] = q / l; d[y] = u[0] / l; d[z] = w[0] / l; s[x] = q; s[y] = u[1]; s[z] = w[1];
        V.push(T([0, 1, 2].map(function (m) { return (s[m] > 0 ? hi[m] - ch : lo[m] + ch) + d[m] * ch; }))); var t = T(d); N.push([t[0] - o[0], t[1] - o[1], t[2] - o[2]]);
      }); poly(V, c, 0, N);
    }
  }
  // Henger a z tengely mentén; ri: gyűrűnél a belső sugár, ci a belső fal színe; round: a felső él sugara (alapból legfeljebb 0,5)
  function cyl(cx, cy, z0, z1, r, c, ri, ci, n, round) {
    n = n || 32; for (var i = 0; i < n; i++) {
      var a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, p = [Math.cos(a), Math.sin(a), 0], q = [Math.cos(b), Math.sin(b), 0], e = ri ? 0 : Math.min(round || .5, r * .5, (z1 - z0) / 2);
      var v = function (k, R, z) { return [cx + k[0] * R, cy + k[1] * R, z]; };
      poly([v(p, r, z0), v(q, r, z0), v(q, r, z1 - e), v(p, r, z1 - e)], c, 0, [p, q, q, p]);
      if (ri) {
        poly([v(p, r, z1), v(q, r, z1), v(q, ri, z1), v(p, ri, z1)], c, [0, 0, 1]);
        var np = [-p[0], -p[1], 0], nq = [-q[0], -q[1], 0]; poly([v(p, ri, z0), v(q, ri, z0), v(q, ri, z1), v(p, ri, z1)], ci, 0, [np, nq, nq, np]);
      } else {
        for (var m = 0; m < 3; m++) { var g = [m, m + 1].map(function (k) { return [Math.sin(k * Math.PI / 6), Math.cos(k * Math.PI / 6)]; }), w = function (k, t) { return v(k, r - e + e * t[1], z1 - e + e * t[0]); }, nn = function (k, t) { return [k[0] * t[1], k[1] * t[1], t[0]]; }; poly([w(p, g[0]), w(q, g[0]), w(q, g[1]), w(p, g[1])], c, 0, [nn(p, g[0]), nn(q, g[0]), nn(q, g[1]), nn(p, g[1])]); }
        poly([[cx, cy, z1], v(p, r - e, z1), v(q, r - e, z1)], c, [0, 0, 1]);
      }
    }
  }
  // Szemben álló lap; r: a textúra része képpontban [bal, felső, jobb, alsó]
  function quad(x0, x1, y0, y1, z, r) {
    if (fine && (r === SHADE || r === SPOT)) return; // valódi vetett árnyék mellett nem kell festett
    [[x0, y0, 0, 1], [x1, y0, 1, 1], [x1, y1, 1, 0], [x0, y0, 0, 1], [x1, y1, 1, 0], [x0, y1, 0, 0]].forEach(function (q) { Q.push(q[0], q[1], z, 0, 0, 1, 1, 1, 1, (r[0] + q[2] * (r[2] - r[0])) / 1024, (r[1] + q[3] * (r[3] - r[1])) / 1024); });
  }

  // Kihúzott lap a z tengely mentén, legömbölyített felső éllel; pts: a domború körvonal [x, y] pontjai sorban
  function slab(pts, z0, z1, e, c) {
    var n = pts.length, N = pts.map(function (p, i) { var a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], x = b[1] - a[1], y = a[0] - b[0], l = Math.sqrt(x * x + y * y) || 1; return [x / l, y / l, 0]; });
    var R = e > .25 ? 3 : 1, at = function (i, k) { var t = k / R * Math.PI / 2, m = e * (1 - Math.cos(t)); return [pts[i][0] - N[i][0] * m, pts[i][1] - N[i][1] * m, z1 - e + e * Math.sin(t)]; }, dir = function (i, k) { var t = k / R * Math.PI / 2; return [N[i][0] * Math.cos(t), N[i][1] * Math.cos(t), Math.sin(t)]; }, T = pts.map(function (p, i) { return at(i, R); });
    pts.forEach(function (p, i) {
      var j = (i + 1) % n, q = pts[j]; poly([[p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1 - e], [p[0], p[1], z1 - e]], c, 0, [N[i], N[j], N[j], N[i]]);
      if (e) for (var k = 0; k < R; k++) poly([at(i, k), at(j, k), at(j, k + 1), at(i, k + 1)], c, 0, [dir(i, k), dir(j, k), dir(j, k + 1), dir(i, k + 1)]);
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

  // ---------- Építőelemek ----------
  // d: a terv adatai { kind, poles, modules, In, top, bottom: a pontok { n: név, x: hely a szélesség arányában }, color }; g: a méretek (deep: forgatható nézet)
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
  // 'z' = elölről (tól..ig az y mentén), 'y' = felülről vagy alulról (tól..ig a z mentén, a mélység előjele az oldal); az aljuk és a faluk is elkészül, a hetedik adat a 'z' kivágás felszíne (null: nem kell fal), a nyolcadik a belsejének színe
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
      if (q[6] === null && q[4] === 'z') return; // a csavar kerek nyílása (well) zárja le
      var z = q[4] === 'z', top = z ? q[6] : 42.5 * (q[5] < 0 ? -1 : 1), sg = q[5] < 0 && !z ? -1 : 1, dk = [.35, .35, .85, .85], X = function (x, s, d) { return z ? [x, s, d] : [x, d, s]; }, V = function (s, d) { return z ? [0, s, d] : [0, d, s]; };
      [[q[2], 1], [q[3], -1]].forEach(function (w) { tri([X(q[0], w[0], top), X(q[1], w[0], top), X(q[1], w[0], q[5]), X(q[0], w[0], q[5])], V(w[1], 0), q[7] || c, dk); });
      [[q[0], 1], [q[1], -1]].forEach(function (w) { tri([X(w[0], q[2], top), X(w[0], q[3], top), X(w[0], q[3], q[5]), X(w[0], q[2], q[5])], [w[1], 0, 0], q[7] || c, dk); });
      tri([X(q[0], q[2], q[5]), X(q[1], q[2], q[5]), X(q[1], q[3], q[5]), X(q[0], q[3], q[5])], V(0, sg), q[7] || c, .88);
    });
  }
  // Kerek nyílás egy négyzetes 'z' kivágás (null felszínnel) fölött: perem, fal, fenék. o: n = lapok száma, depth = mélység, floor = a fenék takartsága, fc = színe
  function bore(x, y, z, r, half, c, o) {
    o = o || {}; var n = o.n || 32, i, dp = o.depth || r * .75, P = function (t, R, zz) { return [x + Math.cos(t) * R, y + Math.sin(t) * R, zz]; }, sq = function (t) { return half / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))); }, b = Math.min(.5, r * .1), fl = o.floor === undefined ? .9 : o.floor;
    for (i = 0; i < n; i++) {
      var s = i / n * 2 * Math.PI, t = (i + 1) / n * 2 * Math.PI, u = [-Math.cos(s), -Math.sin(s), 0], w = [-Math.cos(t), -Math.sin(t), 0], k = function (q) { return [q[0] * .7, q[1] * .7, .7]; };
      tri([P(s, r + b, z), P(s, sq(s), z), P(t, sq(t), z), P(t, r + b, z)], [0, 0, 1], c);
      tri([P(s, r, z - b), P(s, r + b, z), P(t, r + b, z), P(t, r, z - b)], [k(u), k(u), k(w), k(w)], c);
      tri([P(s, r, z - dp), P(s, r, z - b), P(t, r, z - b), P(t, r, z - dp)], [u, u, w, w], c, [fl * .95, fl * .33, fl * .33, fl * .95]);
      tri([[x, y, z - dp], P(s, r, z - dp), P(t, r, z - dp)], [0, 0, 1], o.fc || c, fl);
    }
  }
  function boreCut(x, y, half, z, depth) { return [x - half, x + half, y - half, y + half, 'z', z - depth, null]; }
  // Süllyesztett csavar: a nyílásban keresztes-hornyos fém fej, csavaronként kicsit elfordítva, ahogy a valóságban is megáll
  function well(x, y, z, r, half, c) {
    bore(x, y, z, r, half, c); MAT = [1, 0]; var n = 32, i, R = r * .84, h = z - r * .22, e = r * .13; cyl(x, y, z - r * .75, h - e, R, [.74, .75, .77], 0, 0, n);
    for (i = 0; i < n; i++) { var s = i / n * 2 * Math.PI, t = (i + 1) / n * 2 * Math.PI, P = function (t, R, zz) { return [x + Math.cos(t) * R, y + Math.sin(t) * R, zz]; }, a = [Math.cos(s) * .45, Math.sin(s) * .45, .89], d = [Math.cos(t) * .45, Math.sin(t) * .45, .89]; tri([P(s, R, h - e), P(t, R, h - e), P(t, R * .8, h), P(s, R * .8, h)], [a, d, d, a], [.80, .81, .83]); tri([[x, y, h], P(s, R * .8, h), P(t, R * .8, h)], [0, 0, 1], [.78, .79, .81]); }
    MAT = [0, .72]; var q = .35 + (x * 1.7 + y) % 1 * .5, cq = Math.cos(q), sq = Math.sin(q), tf = function (p) { return [x + p[0] * cq - p[1] * sq, y + p[0] * sq + p[1] * cq, p[2]]; };
    [[.68, .12], [.12, .68]].forEach(function (v) { box([-R * v[0], -R * v[1], h - .3], [R * v[0], R * v[1], h + .03], [.20, .21, .23], 0, tf); }); box([-R * .2, -R * .2, h - .3], [R * .2, R * .2, h + .035], [.13, .14, .15], 0, tf); MAT = [0, 0];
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
  function stripe(d, g, z) { box([-g.W / 2 + 1.7, g.y1 - 2.2, z - 1], [g.W / 2 - 1.7, g.y1 - 1.3, z + .25], d.color, 0); } // a készülékfajta színe, mint a 2D rajzon
  // A ház oldalnézeti körvonala: hátul a sín hornya, elöl két váll között a kiálló középrész. low, high: a körvonal alsó és felső vége (a több darabból álló házhoz)
  function profile(g, low, high) {
    var y0 = g.y0, y1 = g.y1, zb = g.zb, chin = g.deep ? 3 : .9, a = low === undefined ? -42.5 : low, b = high === undefined ? 42.5 : high, P = g.deep ? [[a, 0, 1], [-17.9, 0, .8], [-17.9, 6.6, .5]].concat(high === undefined ? [[17.9, 6.6, .5], [17.9, 0, .8], [b, 0, 1]] : []) : [[a, 8, .6], [b, 8, .6]];
    if (high !== undefined) return outline((g.deep ? [[a, 0, 1], [-18, 0, .8], [-18, 6.6, .5], [b, 6.6, .5]] : P).concat([[b, 46, 1], [a, 46, 1.5]])); // csak az alsó váll
    P.push([b, 46, 1.5], [y1 + 1, 46, 1.4], [y1, zb, 1.7], [y0 + chin, zb, chin], [y0, zb - chin * 1.1, chin]); if (low === undefined) P.push([y0 - 1, 46, 1.4], [a, 46, 1.5]);
    return outline(P);
  }
  // Ház a terv pontjainál csavarral, vezetéknyílással és névvel. cols: ennyi oszlopra osztja a vállakat egy-egy hézag. o: body = szín, split = oszloponként külön darab,
  // base = alul egyetlen darab, plain = színcsík nélkül, dark = sötét ház világos felirattal, cuts = további kivágások az előlapon vagy a tetőn (lásd solid)
  function housing(d, g, cols, o) {
    o = Object.assign({ body: SHELL }, o); var W = g.W, h = W / 2, c = o.body, col = W / cols, n = Math.max(d.top.length, d.bottom.length, 1), sc = Math.min(g.sc, W / n / 14), R = 4.5 * sc, H = 5.5 * sc, wells = [], cuts = (o.cuts || []).slice(), i, e = g.deep ? .6 : .35;
    [[d.bottom, g.yb, -1], [d.top, g.yt, 1]].forEach(function (q) { q[0].forEach(function (p) { var x = -h + p.x * W, w = Math.min(4.4, sc * 4.6); wells.push([x, q[1]]); cuts.push(boreCut(x, q[1], H, 46, R), [x - w, x + w, 29, 39.5, 'y', q[2] * 35.6]); }); });
    if (!o.split) for (i = 1; i < cols; i++) [[g.y1 + 2.6, 40.9], [-40.9, g.y0 - 2.6]].forEach(function (y) { var x = -h + col * i; if (y[1] - y[0] > 2 && !wells.some(function (q) { return Math.abs(q[0] - x) < H + .3 && q[1] * y[0] > 0; })) cuts.push([x - .1, x + .1, y[0], y[1], 'z', 45, 46]); });
    function part(a, b, O, side) { solid(a + .07, b - .07, O, c, e, cuts.filter(function (q) { var m = (q[0] + q[1]) / 2, low = q[4] === 'y' ? q[5] < 0 : q[3] < g.y0; return m > a && m < b && (!side || (side < 0) === low); })); }
    // a kar mozgatásakor a ház ugyanaz marad: a kész háromszögek kerülnek vissza (again: lásd build)
    if (again && shell && !D.length) D = shell.slice(); else { var from = D.length; body(); shell = from ? null : D.slice(); }
    function body() {
    if (o.base) part(-h, h, profile(g, undefined, g.y0 + 2), -1);
    for (i = 0; i < (o.split ? cols : 1); i++) { var w = o.split ? col : W; part(-h + w * i, -h + w * (i + 1), profile(g, o.base ? g.y0 + 2.1 : undefined), o.base ? 1 : 0); }
    wells.forEach(function (q) { well(q[0], q[1], 46, R, H + .25, c); var s = q[1] > 0 ? 1 : -1, w = Math.min(3.7, sc * 3.8); MAT = [1, .25]; box([q[0] - w, s * 37, 30], [q[0] + w, s * 40, 31.6], [.78, .79, .81], .2); MAT = [0, 0]; });
    if (g.deep) { rivets(); mount(g, Math.max(1, Math.round(W / 36))); }
    }
    if (!o.plain) stripe(d, g, g.zb - .1);
    if (g.deep) [[d.bottom, -41.4], [d.top, 37]].forEach(function (q) { q[0].forEach(function (p) { var m = -h + p.x * W; text(m - 3.4, m + 3.4, q[1], q[1] + 3.8, 46.04, [[p.n, 1, o.dark ? '#F3F4F6' : '#374151']], { fill: .9 }); }); });
    function rivets() { [-1, 1].forEach(function (s) { [[-37, 8], [37, 8], [-37, 24], [37, 24], [0, 14], [-15, 50], [15, 50]].forEach(function (q) { moved(function () { cyl(0, 0, -.3, .04, 1.9, c.map(function (v) { return v * .8; }), 1.5, c, 20); MAT = [1, 0]; cyl(0, 0, -.3, .12, 1.4, [.72, .73, .75], 0, 0, 20); MAT = [0, 0]; }, function (p, dir) { return dir ? [s * p[2], p[1], -s * p[0]] : [s * (h - .07 + p[2]), q[0] + p[1], q[1] - s * p[0]]; }); }); }); } // szegecsek
  }
  // Forgatható nézetben a készülék mögött sín, alul rögzítőfül
  function mount(g, clips) {
    var h = g.W / 2, i, k = 5.2, e = 6.2; for (i = 0; i < clips; i++) { var x = -h + g.W * (i + .5) / clips; solid(x - 4, x + 4, outline([[-46, 1.6, .8], [-30, 1.6, .5], [-30, 4.4, .5], [-46, 4.4, .8]]), [.88, .66, .10], .4); }
    MAT = [1, 0]; solid(-h - 15, h + 15, outline([[-17.5, k, .3], [-13.4, k, .8], [-13.4, -1.3, .8], [13.4, -1.3, .8], [13.4, k, .8], [17.5, k, .3], [17.5, e, .3], [12.4, e, .8], [12.4, -.3, .8], [-12.4, -.3, .8], [-12.4, e, .8], [-17.5, e, .3]]), RAIL, .1); MAT = [0, 0];
  }
  // A ház lépcsője az előlap mögött z magasságban; az előlap a panel. A szekrényrajzon a lépcső csak fölötte, forgatva alatta is látszik
  function stepped(d, g, z, o) { housing(d, Object.assign({}, g, g.deep ? { zb: z } : { zb: z, y1: g.at(44.5, z), y0: g.y0 + 1 }), 1, Object.assign({ plain: true }, o)); }
  function panel(g, y0, y1, z0, c, cuts) { solid(-g.W / 2 + .3, g.W / 2 - .3, outline([[y0, z0, .8], [y1, z0, .8], [y1, g.zb, 1.5], [y0, g.zb, 1.5]]), c, g.deep ? .6 : .35, cuts); }

  // Billenőkar helye a középrészen p0 és p1 között: közép, fél magasság, a dob sugara és tengelye. A szekrényrajzon a felkapcsolt fogó se takarja a feliratot, ezért ott alacsonyabb
  function rockerFit(g, p0, p1) { var half = Math.min(9, (p1 - p0) / 2 * (g.deep ? 1 : .78)), r = (half - .4) / .8; return { y: p0 + half, half: half, r: r, z: g.zb - r * .6, len: g.deep ? 1.98 : 1.7 }; }
  function rockerCuts(xs, lw, f, g) { return xs.map(function (x) { return [x - lw, x + lw, f.y - f.half, f.y + f.half, 'z', f.z - f.r * .2, g.zb]; }); }
  // A házba süllyedő dob a kiálló fogóval egy darabban; marks: a dob feliratai [szöveg, hosszabb szöveg, szín, tól, ig] a fogótól mért szögben, így mindig az állásnak megfelelő látszik
  var MARKS = [['I', 'I ON', '#C62B26', -1.02, -.34], ['O', 'O OFF', '#1F8A48', .34, 1.02]];
  function rocker(x, lw, f, ang, c, marks, over) {
    var r = f.r, t = r * .23, L = r * f.len, b = Math.asin(t * 1.25 / r), P = [], i, th = ang * .62, ca = Math.cos(th), sa = Math.sin(th);
    for (i = 0; i <= 26; i++) { var a = b + (2 * Math.PI - 2 * b) * i / 26; P.push([Math.sin(a) * -r, Math.cos(a) * r, r]); } // a doboz íve a fogó egyik tövétől a másikig
    P.push([t * 1.1, r * 1.25, r * .2], [t * .86, L, t * .75], [-t * .86, L, t * .75], [-t * 1.1, r * 1.25, r * .2]);
    moved(function () {
      solid(x - lw, x + lw, outline(P), c, Math.min(.7, lw * .14));
      if (f.len > 1.8) for (i = 0; i < 3; i++) [-1, 1].forEach(function (s) { box([x - lw * .74, s * t * .86 - .16, L - t * (1.15 + i * .62)], [x + lw * .74, s * t * .86 + .16, L - t * (.9 + i * .62)], c.map(function (v) { return v * .8 + .1; }), .06); }); // bordák az ujjnak
      marks.forEach(function (q) {
        curved(x - lw * .84, x + lw * .84, 0, 0, r + .04, q[3], q[4], art('arm' + q.join() + lw.toFixed(2) + r.toFixed(2), lw * 1.68, r * (q[4] - q[3]), Math.min(22, 200 / lw), function (k, w, h) {
          k.fillStyle = q[2]; k.fillRect(0, 0, w, h); k.fillStyle = '#fff'; k.textAlign = 'center'; k.font = '800 ' + h * .56 + 'px Inter, Arial, sans-serif'; k.fillText(w > 8 ? q[1] : q[0], w / 2, h * .53, w * .9);
        }));
      });
      if (over) over(L, t);
    }, function (p, dir) { var y = p[1] * ca + p[2] * sa, z = p[2] * ca - p[1] * sa; return dir ? [p[0], y, z] : [p[0], f.y + y, f.z + z]; });
  }
  // Egy vonalban álló karok; több karnál közös fogóléc köti össze őket
  function rockers(xs, lw, f, ang, c) {
    var span = xs.length > 1 ? [xs[0] - lw * .8, xs[xs.length - 1] + lw * .8] : null;
    xs.forEach(function (x, i) { rocker(x, lw - Math.min(.3, lw * .12), f, ang, c, MARKS, span && !i ? function (L, t) { solid(span[0], span[1], outline([[t * .95, L - t * 1.7, .5], [t * .95, L + t * .45, t * .6], [-t * .95, L + t * .45, t * .6], [-t * .95, L - t * 1.7, .5]]), c, .4); } : null); });
  }

  // Ovális jelző vagy gomb vékony peremmel; m: anyag (2 = fényes)
  function oval(x, y, w, h, z, rim, c, m) { slab(capsule(x - (w - h) / 2, y, h / 2 + .5, h / 2 + .5, w - h, 0), z - .6, z + .3, .2, rim); MAT = [m || 0, 0]; slab(capsule(x - (w - h) / 2, y, h / 2, h / 2, w - h, 0), z - .6, z + .95, .5, c); MAT = [0, 0]; }
  // Egyenes vonal a z magasságú lapon, w vastagon
  function rod(x0, y0, x1, y1, z, w, c) {
    var l = Math.sqrt(Math.pow(x1 - x0, 2) + Math.pow(y1 - y0, 2)), ca = (x1 - x0) / l, sa = (y1 - y0) / l;
    box([0, -w / 2, z - .1], [l, w / 2, z + .12], c, 0, function (p) { return [x0 + p[0] * ca - p[1] * sa, y0 + p[0] * sa + p[1] * ca, p[2]]; });
  }
  // Kijelző: üveglap a süllyesztett ablakban (windowCut a házon); o.raised: kivágás nélkül, keretben az előlapon
  function windowCut(x0, x1, y0, y1, z, depth, floor) { return [x0, x1, y0, y1, 'z', z - (depth || 1.1), z, floor]; }
  function screen(x0, x1, y0, y1, z, c, lines, o) {
    o = o || {}; var t = o.raised ? z + .35 : z - .5; if (o.raised) box([x0 - .7, y0 - .7, z - .5], [x1 + .7, y1 + .7, z + .2], [.30, .32, .34], .3);
    MAT = [2, 0]; box([x0 + .12, y0 + .12, z - 1], [x1 - .12, y1 - .12, t], c, .2); MAT = [0, 0]; if (lines) text(x0 + .6, x1 - .6, y0 + .5, y1 - .5, t + .05, lines, Object.assign({ fill: .8 }, o));
  }
  // Kerek fekete nyomógomb; dir: a rajta lévő fehér nyíl iránya (-1 balra, 1 jobbra, 0 nincs)
  function button(x, y, z, r, dir) {
    cyl(x, y, z - .3, z + .2, r * 1.22, [.62, .63, .65]); cyl(x, y, z, z + r * .75, r, BLACK, 0, 0, 0, r * .3); var t = z + r * .75, q = r * .5;
    if (dir) slab(dir < 0 ? [[x + q * .6, y - q], [x + q * .6, y + q], [x - q, y]] : [[x - q * .6, y - q], [x + q, y], [x - q * .6, y + q]], t - .1, t + .08, 0, WHITE);
  }
  // Lekerekített sarkú lap körvonala
  function rounded(x0, x1, y0, y1, r) {
    var a = []; [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 1], [x0 + r, y0 + r, 2], [x1 - r, y0 + r, 3]].forEach(function (q) { for (var i = 0; i <= 6; i++) { var t = (q[2] + i / 6) * Math.PI / 2; a.push([q[0] + Math.cos(t) * r, q[1] + Math.sin(t) * r]); } });
    return a;
  }
  // Rács: egy mély kivágás elé kerülő párhuzamos bordák, köztük valódi rések. st: osztás az y mentén, gap: a rés magassága, m: a bordák meredeksége
  function grille(x0, x1, y0, y1, z, st, gap, m, c) {
    function clip(P, s, k) { var R = []; P.forEach(function (p, i) { var q = P[(i + 1) % P.length], a = s * (p[1] - m * p[0] - k), b = s * (q[1] - m * q[0] - k); if (a >= 0) R.push(p); if (a * b < 0) { var t = a / (a - b); R.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } }); return R; }
    var lo = Math.min(y0 - m * x0, y0 - m * x1), hi = Math.max(y1 - m * x0, y1 - m * x1), n = Math.max(1, Math.round((hi - lo - gap) / st)), i; st = (hi - lo - gap) / n;
    for (i = 0; i < n; i++) { var P = clip(clip([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], 1, lo + gap + st * i), -1, lo + st * (i + 1)); if (P.length > 2) slab(P, z - .6, z - .02, .12, c); }
  }
  // Szellőzőrések a tetőn: valódi bevágások (csak forgatva látszanak); a csatlakozók vezetéknyílása előtt véget érnek
  function vents(d, g, to) { var a = [], z; if (g.deep) for (z = 8; z < Math.min(to, d.top.length ? 26 : 40); z += 4.6) a.push([-g.W / 2 + 3, g.W / 2 - 3, z, z + 1.8, 'y', 36, null, HOLE]); return a; }
  // Domború, fényes lámpabúra foglalatban
  function dome(x, y, z, r, c, hi) {
    cyl(x, y, z - .4, z + .8, r * 1.2, [.52, .55, .58], r * .98, DARK); MAT = [2, 0]; var n = 28, m = 7, i, j, P = function (a, b) { var k = Math.cos(b), u = [Math.cos(a) * k, Math.sin(a) * k, Math.sin(b)]; return [u, [x + u[0] * r, y + u[1] * r, z + .2 + u[2] * hi]]; };
    for (j = 0; j < m; j++) for (i = 0; i < n; i++) { var a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, e = j / m * Math.PI / 2, f = (j + 1) / m * Math.PI / 2, q = [P(a, e), P(b, e), P(b, f), P(a, f)]; poly(q.map(function (v) { return v[1]; }), c, 0, q.map(function (v) { return v[0]; })); } MAT = [0, 0];
  }

  // ---------- FI-relé ----------
  // d.idn, d.rtype: érzékenység, típus; ang: a kar állása (1 fent, -1 lent). Jobb oldalt a kar és a T gomb, balra a felirat; keskeny készüléken a felirat felül van
  function buildFi(d, g, on, ang) {
    var W = g.W, h = W / 2, zb = g.zb, bh = g.y1 - g.y0, slim = W < 34, pw = slim ? Math.min(10, W * .46) : Math.min(13 * g.k, W * .34), tr = slim ? Math.min(2.6, W * .1) : 4.6 * g.k, L = slim ? -W * .12 : h - 3 - pw / 2;
    var p0 = g.y0 + (g.deep ? 3.6 : 1.5), p1 = slim ? g.y0 + bh * .56 : g.y1 - 3.6 - 2 * tr - 1.4, f = rockerFit(g, p0, p1); housing(d, g, d.poles, { cuts: rockerCuts([L], pw / 2, f, g) });
    rocker(L, pw / 2 - .3, f, ang, ORANGE, MARKS);
    var tx = slim ? L + pw / 2 + tr + 1.6 : L, ty = slim ? f.y : g.y1 - 3.4 - tr;
    cyl(tx, ty, zb - .5, zb + .5, tr, [.70, .71, .72]); cyl(tx, ty, zb, zb + 2 * g.k, tr * .8, BLUE, 0, 0, 0, tr * .22); text(tx - tr * .6, tx + tr * .6, ty - tr * .6, ty + tr * .6, zb + 2 * g.k + .06, [['T', 1, '#fff']]);
    var mA = [d.idn + ' mA', g.deep ? 1.1 : 1.25, '#1F2937'], In = [d.In + ' A', 1.1, '#1F5F9C'], ty_ = ['Típus ' + d.rtype, .85, '#374151'];
    text(-h + 2.4, slim ? h - 2 : L - pw / 2 - 1.6, slim ? p1 + 1 : g.y0 + 1.6 + (g.deep ? 2 : 0), g.y1 - 3, zb + .06, g.deep ? [['FI-relé', 1, '#1F2937'], In, mA, ty_, [d.poles + 'P', .85, '#4B5563']] : [mA, In, ty_], { left: true, max: [760, 420] });
  }

  // ---------- Kismegszakító és billenőkaros főkapcsoló ----------
  // A karok és a jelek helye: 1 modulon (vagy 1 pólusnál) a karok mellett jobbra van az áramkör száma és az FI jele, különben két pólus között.
  // x: a karok közepe, lw: egy kar félszélessége mm-ben; mid: a jelek közepe a szélesség arányában; solo: a jelek a kar mellett
  function mcbLayout(d, W) {
    var n = d.poles, one = d.modules === 1, solo = one || n === 1, col = W / n, gw = one ? Math.min(W * .34, 13) : 13, x = [], L = one ? -W / 2 + W * .06 + gw / 2 : 0;
    for (var i = 0; i < n; i++) x.push(solo ? L + gw * ((i + .5) / n - .5) : -W / 2 + col * (i + .5));
    return { x: x, solo: solo, lw: (solo ? gw / n : Math.min(13, col * .5)) / 2, mid: solo ? ((L + gw / 2) / W + 1.5) / 2 : Math.floor(n / 2) / n };
  }
  // A megszakító rajzjele: vezeték, nyitott érintkező, hőkioldó és mágneses kioldó
  function breakerSign(c, w, h) {
    c.strokeStyle = '#374151'; c.lineWidth = .3; c.lineCap = 'round'; c.lineJoin = 'round'; var m = w * .55, u = h / 14;
    function line(p) { c.beginPath(); p.forEach(function (q, i) { c[i ? 'lineTo' : 'moveTo'](m + q[0] * u, q[1] * u); }); c.stroke(); }
    line([[0, .4], [0, 2.6]]); line([[-.6, 2], [.6, 3.2]]); line([[.6, 2], [-.6, 3.2]]); line([[-2.4, 2.8], [0, 6.4], [0, 7.4], [-1.5, 7.4], [-1.5, 9], [0, 9], [0, 10]]); c.beginPath(); c.arc(m, 11 * u, u, -Math.PI / 2, Math.PI / 2); c.stroke(); line([[0, 12], [0, 13.6]]);
  }
  // A több pólusú, 1 modulos készüléknek egy közös karja van, a többinek pólusonként egy. arm: a kar színe; front(d, g, nb, alja, teteje): a feliratok a forgatható nézetben
  function buildSwitch(arm, front) {
    return function (d, g, on, ang) {
      var W = g.W, nb = d.modules === 1 ? 1 : d.poles, l = g.deep ? mcbLayout({ poles: nb, modules: 9 }, W) : mcbLayout(d, W), xs = l.x, lw = g.deep ? Math.min(5.5, W / nb / 2 - 1.6) : l.lw;
      if (!g.deep && nb < d.poles) { xs = [(xs[0] + xs[xs.length - 1]) / 2]; lw *= d.poles; }
      var f = rockerFit(g, g.y0 + (g.deep ? 3.6 : 1.6), g.lt - .3); housing(d, g, nb, { split: true, cuts: rockerCuts(xs, lw, f, g) }); rockers(xs, lw, f, ang, arm);
      if (g.deep) front(d, g, nb, f.y + f.half + 1.2, g.y1 - 3.2);
    };
  }
  // Feliratok a bal szélső póluson, a többin csak a rajzjel
  function mcbFront(d, g, nb, yb, yt) {
    var h = g.W / 2, col = g.W / nb, z = g.zb + .04, L = -h + 1.7;
    text(L, L + 14.6, yt - 6.6, yt, z, [[d.label, 1, '#111827']], { left: true });
    text(L, L + 11.8, yt - 9.6, yt - 7.2, z, [[d.pole + '  230/400 V~', 1, '#374151', 1]], { left: true });
    var kA = art('kA', 7.6, 2.9, 22, function (c, w, h) { c.strokeStyle = c.fillStyle = '#1F2937'; c.lineWidth = .22; c.strokeRect(.2, .2, w - .4, h - .4); c.textAlign = 'center'; c.font = '700 2.1px Inter, Arial, sans-serif'; c.fillText(String(d.kA * 1000), w / 2, h * .54, w - 1); });
    if (kA) quad(L, L + 7.6, yb + .2, yb + 3.1, z, kA);
    for (var i = 0; i < nb && col > 14; i++) { var sign = art('sign', 4.6, 9, 22, breakerSign), sx = -h + col * (i + 1) - 6; if (sign) quad(sx, sx + 4.6, yb, yb + (i ? 9 : 7.6), z, sign); }
  }
  function mainFront(d, g, nb, yb, yt) {
    var L = -g.W / 2 + 1.7, z = g.zb + .04; text(L, L + 14.6, yt - 6.6, yt, z, [[d.In + ' A', 1, '#111827']], { left: true }); text(L, L + 14.6, yt - 10.6, yt - 7.4, z, [[d.pole, 1, '#374151', 1]], { left: true }); text(L, L + 14.6, yb + .2, yb + 3, z, [['Főkapcsoló', 1, '#374151', 1]], { left: true });
  }

  // ---------- Forgókaros főkapcsoló ----------
  // x, k: a kar tengelyének helye és a méretaránya
  function turnLayout(d, W, k) { var one = d.modules === 1, x = one ? .3 : d.modules === 2 ? .66 : .52; return { one: one, x: x, k: Math.min(one ? k * .7 : k, (W * (1 - x) - 1) / (one ? 24 : 18)) }; }
  // Forgó fogantyú: kerek tányér, rajta a hosszú, lekerekített kar gerinccel; a túlsó végén fehér mutató. th: a kar iránya, tail: a kar kezdete, len: a hossza, r1, r2: a két vég sugara
  function knob(x, y, z, k, th, tail, len, r1, r2, c) {
    var C = Math.cos(th), Sn = Math.sin(th), at = function (r, s) { return [x + C * r * k - Sn * s * k, y + Sn * r * k + C * s * k]; }, a = at(tail, 0), e = Math.abs(tail) + Math.min(0, len);
    cyl(x, y, z - .3, z + 1.2 * k, 11.6 * k, [.24, .26, .29], 0, 0, 40); cyl(x, y, z, z + 5 * k, 10.2 * k, BLACK, 0, 0, 40, 1.4 * k);
    slab(capsule(a[0], a[1], r1 * k, r2 * k, len * k, th), z + 3 * k, z + 11 * k, 2.2 * k, c); slab(capsule(a[0], a[1], r1 * .52 * k, r2 * .52 * k, len * k, th), z + 9 * k, z + 13 * k, 1.3 * k, c);
    return { at: at, z: z + 13 * k + .02, e: e };
  }
  function buildTurn(d, g, on, ang) {
    var W = g.W, h = W / 2, zb = g.zb, l = turnLayout(d, W, g.deep ? 1 : .72), k = l.k, x = -h + l.x * W, y = g.deep ? 4.5 : g.at(l.one ? 78 : 67, zb), z = zb + .25, th = -(ang + 1) * Math.PI / 4, w = Math.min(18 * k, x + h - 1);
    // fehér I és zöld O mező a kar körül, süllyesztett táblán
    var t = Math.min(y + 15.2 * k, g.y1 - 2.8), b = Math.max(y - 15.5 * k, g.y0 + (g.deep ? 3.4 : 1.2)); housing(d, g, d.poles, { body: SLATE, dark: true });
    box([x - w, y - 1, zb - .5], [x + 18 * k, t, z], WHITE, .2); box([x - w, b, zb - .5], [x - 2 * k, y - 1.2, z], GREEN, .2);
    text(x + 9.6 * k, x + 17 * k, t - 9 * k, t - 1.2 * k, z + .05, [['I', 1, '#1F2937']]); text(x - w + .4 * k, x - w + 7.6 * k, y - 10 * k, y - 2 * k, z + .05, [['O', 1, '#fff']]);
    var q = knob(x, y, z, k, th, 0, 21, 8.2, 3.9, BLACK), m = 9.4; slab([q.at(-m + 1.8, 0), q.at(-m + 6, 2), q.at(-m + 6, -2)].reverse(), z + 12 * k, q.z + .1, 0, WHITE);
    if (g.deep) { if (d.modules > 2) text(-h + 3, x - w - 2.5, -8, g.y1 - 4, zb + .06, [[d.In + ' A', 1.5, '#fff'], [d.pole, 1.1, '#D1D5DB']], { max: [480, 340] }); else text(-h + 1.6, l.one ? h - 1.6 : x - 5 * k, g.y0 + 3.4, g.y0 + 9, zb + .06, [[d.In + ' A', 1, '#fff']]); }
  }

  // ---------- Túlfeszültség-levezető ----------
  // Pólusonként egy betét ovális állapotjelzővel; a PE oldali (N-PE) betété színtelen
  function buildSpd(d, g) {
    var W = g.W, n = d.top.length, col = W / n, zb = g.zb, ow = Math.min(9, col * .52), oh = ow * .66, y = g.deep ? 13.4 : g.at(57, zb);
    housing(d, g, n, { body: GRAY, split: true, base: true });
    d.top.forEach(function (p, i) {
      var m = -W / 2 + col * (i + .5), last = i === n - 1, w = Math.min(col / 2 - 1.8, 12);
      oval(m, y, ow, oh, zb, last ? [.62, .63, .65] : [.36, .46, .40], last ? WHITE : GREEN, last ? 0 : 2);
      if (!g.deep) return; text(m - w, m + w, -10, 7.4, zb + .06, [['SPD', 1, '#4B5563'], [d.q.cls, 1.15, '#1F2937'], [last ? 'N-PE' : p.n + '-N', .95, '#4B5563']], { max: [330, 280] });
      if (!last) text(m - w, m + w, -16.4, -13.8, zb + .06, [['Piros: cserélendő', 1, '#4B5563', 1]]);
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
    var W = g.W, h = W / 2, zb = g.zb, l = kombiLayout(d, W), p0 = g.y0 + (g.deep ? 3.6 : 1.6), f = rockerFit(g, p0, g.lt - .3), fi = Object.assign({}, f, { len: g.deep ? 1.62 : 1.45 });
    housing(d, g, d.poles, { body: GRAY, cuts: rockerCuts(l.x, l.lw, f, g).concat(rockerCuts([l.fx], l.fw, f, g)) });
    rockers(l.x, l.lw, f, ang, ARM); rocker(l.fx, l.fw - .2, fi, ang, WHITE, [['', '', '#E0322B', .3, 1.05]]); // kioldva a piros mező látszik az FI-kar fölött
    if (g.deep) for (var i = 0; i < Math.round(W / 24); i++) { var cx = -h + W * (i + .5) / Math.round(W / 24); [[-5, -2.2, 47], [2.2, 5, 47], [-5, 5, 43.6]].forEach(function (q) { box([cx + q[0], 40, 2], [cx + q[1], q[2], 4.6], [.90, .66, .06], .5); }); box([cx - 5, 45.4, 2], [cx + 5, 47.4, 4.6], [.90, .66, .06], .5); } // sárga rögzítőfülek
    if (!l.slim || g.deep) {
      var w = g.deep ? Math.min(9, W * .3) : Math.min(6.4, W * .17), x = g.deep ? h - Math.max(W * .2, 6) : h - w / 2 - 1.8, y = g.deep ? 13.5 : g.at(58.5, zb), p1 = f.y + f.half;
      oval(x, y, w, w * .62, zb, [.55, .57, .6], WHITE); text(x - w * .22, x + w * .22, y - w * .26, y + w * .26, zb + 1, [['T', 1, '#374151']]);
      if (g.deep) text(-h + 2.6, x - w / 2 - 2, p1 + 1.8, g.y1 - 3.2, zb + .06, [[d.label, 1.5, '#1F2937']].concat(l.slim ? [] : [[d.q.idn + ' mA  ' + d.q.rtype, 1, '#1F5F9C'], [d.q.kA + ' kA', .8, '#374151']]), { left: true, max: [700, 440] });
    }
  }

  // ---------- Fogyasztásmérő ----------
  function buildMeter(d, g) {
    var W = g.W, h = W / 2, zb = g.zb, slim = d.modules === 1, D = g.deep, at = function (px, mm) { return D ? mm : g.at(px, zb); }, x = function (f) { return -h + f * W; }, a = x(slim ? .1 : .57), b = x(slim ? .9 : .94), y0 = at(slim ? 59.6 : 70, slim ? 8 : 3), y1 = at(slim ? 51.2 : 53, slim ? 17.5 : 16.5);
    housing(d, g, 1, { body: WHITE, cuts: [windowCut(a, b, y0, y1, zb)] });
    screen(a, b, y0, y1, zb, LCD, D ? [['0000.0', 1.5, '#2A331C'], ['kWh', .8, '#2A331C']] : [['0000.0', 1, '#2A331C']], { fill: .9 });
    var by = at(slim ? 76.2 : 81, slim ? -13 : -10.5), bw = Math.min(6.5, W * (slim ? .15 : .1)) / 2, bh = D ? 1.7 : 1.35;
    (slim ? [.44, .65, .86] : [.61, .755, .9]).forEach(function (f) { box([x(f) - bw - .3, by - bh - .3, zb - .5], [x(f) + bw + .3, by + bh + .3, zb + .1], [.62, .64, .66], .1); box([x(f) - bw, by - bh, zb - .3], [x(f) + bw, by + bh, zb + 1.2], KEYS, .45); });
    [LED, RED].forEach(function (c, i) { var lx = slim ? x(.13 + .15 * i) : x(.49), ly = slim ? by : (y0 + y1) / 2 + (i ? -1 : 1) * (y1 - y0) * .26, r = Math.min(1.5, W * .05); box([lx - r, ly - r, zb - .3], [lx + r, ly + r, zb + .3], DARK, .2); MAT = [2, 0]; box([lx - r * .6, ly - r * .6, zb], [lx + r * .6, ly + r * .6, zb + .7], c, .3); MAT = [0, 0]; });
    if (!D) return;
    var L = [[d.q.ph, 1.2, '#1F2937']]; if (d.q.ph === '3F' && d.q.In) L.push([d.q.In + ' A', 1, '#1F5F9C']); if (d.q.mid === 'igen') L.push(['MID', .9, '#374151']);
    if (slim) text(-h + 2, h - 2, -9, 5, zb + .06, L, { fill: .8 }); else text(-h + 4, x(.42), -14, 16.5, zb + .06, [['Fogyasztásmérő', .8, '#374151']].concat(L), { left: true, max: [640, 480] });
  }

  // ---------- Impulzusrelé ----------
  // Lépcsős fehér ház, balra a fekete kar, jobbra a kis szürke állásjelző (Auto / OFF)
  function buildPulse(d, g, on, ang) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, u = Math.min(W, 27) / 18, q = Object.assign({}, g, D ? { y0: -17.5, y1: 17.5 } : {}), lx = -3.6 * u, rx = 4 * u, p0 = D ? -11.5 : g.at(78, zb), p1 = D ? .5 : g.at(65, zb), k = (p1 - p0) / 12, f = rockerFit(D ? g : { zb: zb, deep: true }, p0, p1);
    f.len = D ? 1.75 : 1.5; stepped(d, g, D ? 57 : 53, { body: WHITE }); panel(g, q.y0, q.y1, 45, WHITE, rockerCuts([lx], 2.3 * u, f, g).concat([windowCut(rx - 1.8 * u, rx + 1.8 * u, p0 + .4 * k, p1 - .4 * k, zb, 2)])); stripe(d, q, zb - .1);
    rocker(lx, 2.1 * u, f, ang, BLACK, []); box([rx - 1.6 * u, (p0 + p1) / 2 - .4 * k, zb - 1.9], [rx + 1.6 * u, p1 - 1 * k, zb + .9], GRAY2, .4); [0, 1, 2].forEach(function (i) { rod(rx - 1.2 * u, p1 - (2.4 + i * 1.2) * k, rx + 1.2 * u, p1 - (2.4 + i * 1.2) * k, zb + .9, .3, KEYS); });
    if (!D) return;
    text(-h + 1.8, h - 1.8, 5.2, 14.4, zb + .06, [['Impulzusrelé', 1, '#374151'], ['16 A', 1.7, '#1F2937']], { max: [330, 220] });
    [['I', lx, 1.3, '#1F2937'], ['O', lx, -15.1, '#1F2937']].forEach(function (t) { text(t[1] - 2, t[1] + 2, t[2], t[2] + 2.7, zb + .06, [[t[0], 1, t[3]]]); });
    [['Auto', 1.3], ['OFF', -15.1]].forEach(function (t) { text(rx - 3.1 * u, rx + 3.1 * u, t[1], t[1] + 2.7, zb + .06, [[t[0], 1, '#4B5563', 1]]); });
  }

  // ---------- Időkapcsoló ----------
  // digitális: kijelző és négy fekete gomb; analóg: számlap beállítótárcsával
  function buildTimer(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, slim = d.modules === 1, at = function (px, mm) { return D ? mm : g.at(px, zb); }, x = function (f) { return -h + f * W; }, dial = d.q.kind === 'analóg', a = slim ? x(D ? .19 : .12) : x(D ? .1 : .09), b = slim ? x(D ? .81 : .88) : x(.58), y0 = slim ? at(60.4, .8) : at(65.5, -2), y1 = slim ? at(51.6, 12.4) : at(52.5, 15.5);
    housing(d, g, 1, { body: slim ? GRAY2 : WHITE, cuts: dial ? [] : [windowCut(a, b, y0, y1, zb)] });
    if (dial) { face(d, g, slim ? 0 : x(D ? .37 : .34), slim ? at(57.3, 6) : at(69.4, -.5), slim ? Math.min(W * .42, D ? 7.5 : 5.3) : Math.min(D ? 18.5 : 12.6, W * .31)); if (D) text(slim ? -h + 1.6 : x(.72), h - 1.6, slim ? -12 : -8, slim ? -6 : 8, zb + .06, slim ? [['Időkapcsoló', 1, '#374151']] : [['Idő-', 1, '#1F2937'], ['kapcsoló', 1, '#1F2937'], ['analóg', .9, '#4B5563']], { max: [330, 240] }); return; }
    screen(a, b, y0, y1, zb, LCD2, [['12:00', 1, '#1F2A1F']], slim ? { fill: D ? .5 : .85 } : { fill: .72, max: [420, 300] });
    if (slim) {
      // átlátszó fedél kerete és a zsanérja
      if (D) { MAT = [2, 0]; box([-h + 1, 14.2, zb - .5], [h - 1, 16.4, zb + 2], [.70, .73, .75], .6); [-h + .9, h - 1.6].forEach(function (a) { box([a, -18.6, zb - .4], [a + .7, 15, zb + 1.7], [.76, .80, .82], .25); }); box([-h + .9, -19, zb - .4], [h - .9, -18.2, zb + 1.7], [.76, .80, .82], .25); MAT = [0, 0]; text(-h + 2, h - 2, 16.8, 19.7, zb + .06, [['Időkapcsoló', 1, '#374151']]); }
      if (D) { [[-3.6, -4.6, 0, 'menu'], [3.6, -4.6, 0, 'ok'], [-3.6, -13, -1, '\u2212'], [3.6, -13, 1, '+']].forEach(function (b) { button(b[0], b[1], zb, 2.3, b[2]); text(b[0] - 3.2, b[0] + 3.2, b[1] + 2.9, b[1] + 5.1, zb + .06, [[b[3], 1, '#374151', 1]]); }); }
      else [0, 1, 2, 3].forEach(function (i) { button(x(.17 + .22 * i), g.at(75.4, zb), zb, Math.min(1.5, W * .075), 0); });
      return;
    }
    [['menu', 0], ['\u2212', -1], ['+', 1], ['ok', 0]].forEach(function (b, i) { var bx = x((D ? .15 : .14) + .127 * i), r = Math.min(D ? 2.3 : 1.9, W * .048); button(bx, at(73.6, -13.5), zb, r, b[1]); if (D) text(bx - 3.2, bx + 3.2, -10, -7, zb + .06, [[b[0], 1, '#374151', 1]]); });
    if (D) text(x(.63), h - 1.8, -1, 15, zb + .06, [['Idő-', 1, '#1F2937'], ['kapcsoló', 1, '#1F2937'], [d.q.kind.split(',')[0], .9, '#4B5563']], { max: [330, 240] });
  }
  function face(d, g, cx, cy, r) {
    var z = g.zb, D = g.deep, i, p = function (k, t) { return [cx + Math.sin(t) * k * r, cy + Math.cos(t) * k * r]; };
    cyl(cx, cy, z - .4, z + .7, r, [.60, .63, .66], 0, 0, 48); cyl(cx, cy, z, z + 1.6, r * .93, WHITE, 0, 0, 48); // a külső gyűrű kis fülei a kapcsolási időkhöz
    for (i = 0; i < 48; i++) { if (!D && i % 2) continue; var t = i / 48 * 2 * Math.PI, a = p(i % 4 ? .83 : .76, t), b = p(.91, t); rod(a[0], a[1], b[0], b[1], z + 1.6, r * (i % 4 ? .025 : .05), DARK); }
    if (r > 9 && D) [['24', 0], ['6', 1], ['12', 2], ['18', 3]].forEach(function (n) { var c = p(.6, n[1] * Math.PI / 2), w = r * .16; text(c[0] - w, c[0] + w, c[1] - w * .8, c[1] + w * .8, z + 1.68, [[n[0], 1, '#1F2937']]); });
    cyl(cx, cy, z + 1.5, z + 2.3, r * .42, GRAY2, 0, 0, 40); var m = p(.36, .15), o = p(.27, -1.05);
    rod(cx, cy, m[0], m[1], z + 2.4, r * .06, DARK); rod(cx, cy, o[0], o[1], z + 2.4, r * .09, DARK); cyl(cx, cy, z + 2.2, z + 3.4, r * .1, RED2);
  }

  // ---------- Lépcsőházi automata ----------
  // Felül a bekötési ábra, alatta a kapcsoló, balra a percbeállító tárcsa
  function buildStair(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, z = zb + .02, at = function (px, mm) { return D ? mm : g.at(px, zb); }, u = Math.min(W, 27) / 18;
    var a = 1.4 * u, b = 7.2 * u, s0 = at(76.8, 2.2), s1 = at(71.4, 7.6), x0 = -7.4 * u, x1 = (D ? -1 : -.6) * u, d0 = at(76.8, -13.2), d1 = at(71.4, 1.2), c = (d0 + d1) / 2, R = (d1 - d0) / 2, bulge = R * .2, sag = bulge + R * .16, Rr = (R * R + sag * sag) / (2 * sag), i, f = [];
    housing(d, g, 1, { body: WARM, cuts: [windowCut(a, b, s0, s1, zb, 1.6), windowCut(x0, x1, d0, d1, zb, R * .5)] });
    // ábra: L és N a készülékre, a nyomógomb és a lámpa a kimenetre
    var y0 = at(57.2, 9.6), y1 = at(50.4, 19), H = y1 - y0, w = D ? .3 : .42, r = D ? 1.35 : 1.05, L = -6.6 * u, N = -2.6 * u, B = 1.9 * u, F = 6.2 * u, yc = y1 - r - .3;
    [N, B].forEach(function (a) { cyl(a, yc, z - .1, z + .12, r, INK, r - w, INK); });
    rod(L, y0, L, yc, z, w, INK); rod(L, yc, N - r, yc, z, w, INK); rod(N, y0, N, yc - r, z, w, INK);
    rod(B, y0, B, y0 + H * .28, z, w, INK); rod(B, y0 + H * .28, B - 1.1 * u, y0 + H * .56, z, w, INK); rod(B, y0 + H * .56, B, yc - r, z, w, INK); rod(B + r, yc, F, yc, z, w, INK);
    var ly = y0 + H * .45, q = r * .62; rod(F, yc, F, ly + r, z, w, INK); rod(F, ly - r, F, y0, z, w, INK); cyl(F, ly, z - .1, z + .12, r, INK, r - w, INK); rod(F - q, ly - q, F + q, ly + q, z, w * .8, INK); rod(F - q, ly + q, F + q, ly - q, z, w * .8, INK);
    // kapcsoló: szürke billentyű a mélyedésében, a fölső vége kiáll
    box([a + .15, s0 + .15, zb - 1.6], [b - .15, s1 - .15, zb - .3], [.60, .59, .56], .3); box([a + .15, s1 - (s1 - s0) * .34, zb - 1.4], [b - .15, s1 - .15, zb + 1.8], [.54, .53, .50], .45);
    // tárcsa: a házba süllyedő, kidomborodó dob, rajta a percek
    for (i = 0; i < 40; i++) { var t = i / 40 * 2 * Math.PI; f.push([c + Math.cos(t) * Rr, zb + bulge - Rr + Math.sin(t) * Rr, Rr]); }
    solid(x0 + .15, x1 - .15, outline(f), [.62, .61, .58], .2); var th = Math.asin(R / Rr) * .98;
    curved(x0 + .3, x1 - .3, c, zb + bulge - Rr, Rr + .04, -th, th, art('drum' + D, x1 - x0 - .6, 2 * th * Rr, D ? 22 : 30, function (k, w, h) {
      k.fillStyle = k.strokeStyle = '#1F2937'; k.lineWidth = D ? .3 : .22; [.03, .345, .655, .97].forEach(function (v) { k.beginPath(); k.moveTo(0, h * v); k.lineTo(w, h * v); k.stroke(); }); for (var i = 1; i < 12; i++) { k.beginPath(); k.moveTo(0, h * i / 12); k.lineTo(w * .16, h * i / 12); k.stroke(); }
      if (D) { k.textAlign = 'center'; [['5,5', .19, 2.5], ['6', .5, 3.4], ['6,5', .81, 2.5]].forEach(function (n) { k.font = '800 ' + n[2] + 'px Inter, Arial, sans-serif'; k.fillText(n[0], w * .58, h * n[1]); }); }
    }));
    if (!D) return;
    text(-h + 1.4, a - 1, 3.4, 6.4, zb + .06, [['auto', 1, '#374151', 1]]); text(a + .4, b - .4, s0 + .3, s0 + 3.3, zb - .24, [['min', 1, '#1F2937']]);
    text(x1 + .8, h - 1.2, c - 1.5, c + 1.5, zb + .06, [['< min.', 1, '#1F2937', 1]]); text(-h + 1.6, h - 1.6, -19.4, -14.2, zb + .06, [['Lépcsőházi', 1, '#374151'], ['automata', 1, '#374151']]);
  }

  // ---------- Moduláris csengő ----------
  // Szellőzőrések a tetején, az előlapon ferde hangrések
  function buildBell(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, a = Math.min(W * .36, 9), y0 = D ? -16.5 : g.at(78, zb), y1 = D ? 6 : g.at(65, zb);
    housing(d, g, 1, { body: WHITE, cuts: vents(d, g, 38).concat([windowCut(-a, a, y0, y1, zb, 4, HOLE)]) }); grille(-a, a, y0, y1, zb, D ? 4.1 : 3.2, D ? 2.2 : 1.8, 1, WHITE);
    if (D) text(-h + 2, h - 2, 9, 19, zb + .06, [['Csengő', 1.3, '#1F2937'], ['230 V', 1, '#4B5563']], { max: [330, 230] });
  }

  // ---------- Alkonykapcsoló ----------
  // Lekerekített előlap a lépcsős házon: balra sötét mélyedés, mellette nagy kijelző, alatta négy fekete gomb
  function buildDusk(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, one = d.modules === 1, at = function (px, mm) { return D ? mm : g.at(px, zb); }, x = function (f) { return -h + f * W; }, q = D ? Object.assign({}, g, { y0: -21.4, y1: 19.6 }) : g;
    stepped(d, g, D ? 58 : 53, { body: GRAY2 }); slab(rounded(-h + .5, h - .5, q.y0, q.y1, Math.min(D ? 3.4 : 2.4, W * .12)), zb - (D ? 6 : 5), zb, 1.4, WHITE);
    box([-h + 4, q.y1 - 2.5, zb - 1], [h - 4, q.y1 - 1.6, zb + .2], d.color, 0);
    if (!one) {
      var a = x(.05), b = x(D ? .16 : .145), y0 = at(86.5, -18), y1 = at(52, 14.5), r = (b - a) * .32;
      slab(rounded(a - .4, b + .4, y0 - .4, y1 + .4, r + .4), zb - .3, zb + .3, .2, GRAY2); slab(rounded(a, b, y0, y1, r), zb - .3, zb + .34, 0, SLATE); MAT = [0, .75]; slab(rounded(a + .5, b - .9, y0 + .6, y1 - .6, r * .8), zb - .3, zb + .36, 0, SLATE); MAT = [0, 0];
    }
    screen(x(one ? .12 : D ? .25 : .21), x(one ? .88 : .93), at(one ? 60.4 : 62.2, -3), at(one ? 51.6 : 52.4, 11.2), zb, LCD2, [['12:00', 1, '#1F2A1F']], { raised: true, fill: D ? .68 : .9, max: [460, 260] });
    [['MENU', 0], ['\u2212', -1], ['+', 1], ['OK', 0]].forEach(function (n, i) {
      var bx = x(one ? .17 + .22 * i : D ? .31 + .185 * i : .26 + .12 * i), r = Math.min(D ? 2.5 : 1.9, W * (one ? .075 : .048)), y = at(one ? 75.6 : 80.8, -12.6); button(bx, y, zb, r, n[1]);
      if (D && !one) text(bx - 4.2, bx + 4.2, -9.2, -6, zb + .06, [[n[0], 1, '#374151', 1]]);
    });
    if (!D) return;
    if (one) { text(-h + 1.8, h - 1.8, 12.6, 16.4, zb + .06, [['Alkonykapcsoló', 1, '#374151']]); return; }
    text(x(.25), x(.72), 14, 17, zb + .06, [['Alkonykapcsoló', 1, '#1F2937']], { left: true }); text(x(.76), x(.93), 14, 17, zb + .06, [['10 A', 1, '#1F5F9C']]);
    ['0', '6', '12', '18', '24'].forEach(function (n, i) { var c = x(.27 + .16 * i); text(c - 2.2, c + 2.2, 12.1, 13.9, zb + .06, [[n, 1, '#4B5563', 1]]); });
    MAT = [0, .6]; box([x(.27), -19, zb - .3], [x(.52), -17, zb + .1], HOLE, 0); MAT = [0, 0];
  }

  // ---------- Sorkapcsok ----------
  // Vezetéknyílás: mély furat, az alján a szorító fémje
  function port(x, y, z, r, half, c) { bore(x, y, z, r, half + .1, c, { n: 24, depth: r * 1.7, floor: .85, fc: HOLE }); MAT = [1, .3]; cyl(x, y - r * .2, z - r * 1.7, z - r * 1.35, r * .55, STEEL, 0, 0, 16); MAT = [0, 0]; }
  // Tömb y0..y1 között z0-tól zf-ig, holes: a furatok [x, y, sugár]
  function block(a, b, y0, y1, z0, zf, c, holes) { solid(a, b, outline([[y0, z0, .6], [y1, z0, .6], [y1, zf, 1.4], [y0, zf, 1.4]]), c, .6, holes.map(function (q) { return boreCut(q[0], q[1], q[2] * 1.2, zf, q[2] * 1.7); })); holes.forEach(function (q) { port(q[0], q[1], zf, q[2], q[2] * 1.2, c); }); }
  // Síntartó hátoldal a forgatható nézethez, ahol nincs közös ház
  function foot(g, x0, x1, c) { solid(x0, x1, outline([[-42, 0, 1], [-17.9, 0, .8], [-17.9, 6.6, .6], [17.9, 6.6, .6], [17.9, 0, .8], [42, 0, 1], [42, 31, .6], [-42, 31, .6]]), c, .5); mount(g, Math.max(1, Math.round(g.W / 60))); }
  // names(d): vezetőnként egy kapocs; mindegyiken színes felső rész két oszlop kis nyílással (rows sorban), alatta szürke, előreugró rész a jellel és a nagy nyílással
  function buildTerminal(names, rows) {
    return function (d, g) {
      var D = g.deep, u = g.px, list = names(d), n = list.length, col = g.W / n, zf = D ? 60 : 54, yb = D ? 3 : g.at(68.5, zf), back = D ? 30 : g.z0, gap = n > 1 ? .5 * u : D ? .4 : 1.5 * u;
      if (D) foot(g, -g.W / 2 + gap, g.W / 2 - gap, CLAMP); else if (n > 1) box([-g.W / 2, -42.2, g.z0], [g.W / 2, 42.2, 40], DARK, 0);
      list.forEach(function (name, i) {
        var a = -g.W / 2 + col * i + gap, b = a + col - 2 * gap, m = (a + b) / 2, c = TERM[name] || TERM.L, r = Math.min(D ? 2.9 : (rows === 4 ? 3.6 : 4.2) * u, col * .11), off = Math.min(Math.max(col * .2, D ? 4 : 11 * u), (b - a) / 2 - r * 1.2 - .8), H = [];
        for (var j = 0; j < rows; j++) { var y = D ? 36.6 - (rows === 4 ? j * 8.6 : 6 + j * 14) : g.at(rows === 4 ? 30.5 + j * 9.2 : 35 + j * 15, 46); H.push([m - off, y, r], [m + off, y, r]); }
        block(a, b, yb - 1, 42.5, back, 46, c, H); block(a, b, -42.5, yb, back, zf, CLAMP, [[m, D ? -29 : g.at(98.8, zf), Math.min(D ? 6.6 : 6 * u, col * .28)]]); box([a + 1, yb - 2.4, zf - 1], [b - 1, yb - 1.5, zf + .2], d.color, 0);
        if (D) text(a + 1.5, b - 1.5, -17, -4, zf + .06, [[name === 'L' ? d.label : name, 1, '#111827']], { max: [240, 160] });
      });
    };
  }
  // Nulla- és PE-blokk: két hosszú színes sín; a nyílások száma és helye a 2D rajzé
  function buildBlock(d, g) {
    var D = g.deep, u = g.px, h = g.W / 2, z = D ? 58 : 54, x0 = -h + (D ? 16 : 32 * u), x1 = h - (D ? 4 : 8 * u), step = (x1 - x0) / 16, r = Math.max(.4, Math.min(D ? 4.2 : 4.4 * u, step * .34));
    if (D) foot(g, -h + .3, h - .3, GRAY2); block(-h + .2, h - .2, -42.5, 42.5, D ? 30 : g.z0, 46, GRAY2, []);
    ['N', 'PE'].forEach(function (name, i) {
      var y1 = D ? (i ? -1.2 : 24) : g.at(i ? 70.5 : 31, z), y0 = D ? y1 - 22.8 : g.at(i ? 105.5 : 66, z), y = (y0 + y1) / 2, H = []; for (var j = 0; j < 16; j++) H.push([x0 + step * (j + .5), y, r]);
      block(-h + 3 * u, h - 3 * u, y0, y1, 44, z, TERM[name], H); if (D) text(-h + 4, x0 - 1, y - 5, y + 5, z + .06, [[name, 1, '#fff']], { max: [160, 130] });
    });
  }

  // ---------- Mágneskapcsoló, csengőtrafó, tápegység ----------
  // Megnevezés az előlap tetején, a forgatható nézetben
  function title(g, s) { var w = Math.min(g.W / 2 - 1.6, 20); text(-g.W / 2 + 1.6 + (g.W > 40 ? 1.4 : 0), g.W > 40 ? -g.W / 2 + 3 + 2 * w : g.W / 2 - 1.6, 14.4, 19.2, g.zb + .06, [[s, 1, '#374151']], { left: g.W > 40, max: [440, 110] }); }
  // Balra a jel és az áram, jobbra a kis ablak az állásjelzővel; az állást a terv nem tárolja, ezért középen áll
  function buildContactor(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, u = g.px, one = d.modules === 1, x = -h + W * (one ? .78 : .76), w = Math.min(D ? 3.4 : 4.6 * u, W * .12), y0 = D ? -14 : g.at(77, zb), y1 = D ? (one ? -1 : 9) : g.at(53, zb), m = (y0 + y1) / 2, q = (y1 - y0) * .2; if (D && one) x = 0;
    housing(d, g, Math.max(1, d.top.length), { body: WHITE, cuts: [windowCut(x - w, x + w, y0, y1, zb, 3, HOLE)] }); box([x - w * .85, m - q, zb - 3], [x + w * .85, m + q, zb + .6], RED2, .5); [-1, 0, 1].forEach(function (i) { rod(x - w * .6, m + i * q * .45, x + w * .6, m + i * q * .45, zb + .6, .3, [.55, .09, .07]); });
    if (!D) return;
    var c = String(d.q.contacts || ''), L = [[d.q.In + ' A', 1.5, '#1F2937'], [(d.top.length > 2 ? '4P' : '2P'), .9, '#4B5563']].concat(one || !c ? [] : [[c, .7, '#4B5563']]);
    title(g, 'Mágneskapcsoló'); if (one) text(-h + 2.6, h - 2.6, 2, 13, zb + .06, L, { max: [330, 300] }); else text(-h + 3, x - w - 2.5, -15, 12, zb + .06, L, { left: true, max: [560, 460] });
  }
  // Balra a felirat, jobbra a trafó rajzjele: két egymásba érő kör
  function buildTrafo(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, u = g.px, r = Math.min(D ? 6.4 : 8.4 * u, W * .092), x = -h + W * .76, y = D ? 0 : g.at(70, zb), w = Math.max(.35, r * .12);
    housing(d, g, 2, { body: WHITE, cuts: vents(d, g, 26) });
    if (d.modules > 1) { [-1, 1].forEach(function (s) { var cx = x + s * r * .66; cyl(cx, y, zb - .1, zb + .12, r, INK, r - w, INK); rod(cx + s * r, y, cx + s * r * 1.45, y, zb, w, INK); }); }
    if (D) title(g, 'Csengőtrafó'); if (D) text(-h + 3, d.modules > 1 ? x - r * 2.4 : h - 2, -9, 8, zb + .06, [[d.q.v, 1, '#1F2937']], { left: d.modules > 1, max: [600, 420] });
  }
  // Balra a felirat, középen a zöld LED, jobbra szellőzőrács
  function buildSupply(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, u = g.px, one = d.modules === 1, x = function (f) { return -h + f * W; }, lx = x(one ? .87 : .53), ly = D ? 9 : g.at(57.5, zb), a = x(.62), b = x(.94), y0 = D ? -16 : g.at(85, zb), y1 = D ? 11 : g.at(54.5, zb);
    housing(d, g, 2, { body: WHITE, cuts: vents(d, g, 26).concat(one ? [] : [windowCut(a, b, y0, y1, zb, 4, HOLE)]) }); if (!one) grille(a, b, y0, y1, zb, (y1 - y0) / 7, (y1 - y0) / 16, 0, WHITE);
    dome(lx, ly, zb, D ? 1.5 : Math.min(2.7 * u, W * .05), LED, 1);
    if (D) title(g, 'Tápegység'); if (D) text(-h + (one ? 1.6 : 3), (one ? h - 1.6 : x(.6)), -14, 6, zb + .06, [[d.q.v, 1.4, '#1F2937'], [d.q.w + ' W', 1, '#1F5F9C']], { left: !one, max: [520, 460] });
  }

  // ---------- Lámpák ----------
  // Egymás alatt a három lámpa, mellettük a jelük
  function buildPhase(d, g) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, u = g.px; housing(d, g, 1, { body: WHITE });
    LAMPS.forEach(function (c, i) { var r = D ? 2.7 : Math.min(3.9 * u, W * .13), x = D ? -h + Math.min(W * .3, 9) : -h + W * .2, y = D ? 9.5 - i * 9.6 : g.at(56.4 + i * 10.4, zb); dome(x, y, zb, r, c, r * .7); if (D) text(x + 4.4, x + 11.4, y - 2.4, y + 2.4, zb + .06, [['L' + (i + 1), 1, '#1F2937']], { max: [160, 110] }); });
    if (D) title(g, 'Fázisjelző');
  }
  function lampR(W) { return Math.min(11.6, W * .28); } // képpontban a szekrényrajzon; W: a készülék szélessége képpontban
  function buildLamp(d, g) {
    var D = g.deep, zb = g.zb, r = D ? 6.2 : lampR(g.W / g.px) * g.px; housing(d, g, 1, { body: WHITE }); dome(0, D ? -2 : g.at(64, zb), zb, r, LAMPS[0], r * .7);
    if (D) title(g, 'Jelzőlámpa');
  }

  // ---------- DIN dugalj ----------
  // Kerek, földelt aljzat: valódi süllyesztett csésze, a fenekén két nyílás, fent és lent a földelő érintkező
  function socketLayout(d, W) { return d.modules === 1 ? { y: 64.8, r: Math.min(9, W * .27) } : { y: 69.6, r: Math.min(13.2, W * .3) }; } // a szekrényrajzon: y képpontban, r mm-ben
  function buildSocket(d, g) {
    var D = g.deep, zb = g.zb, l = socketLayout(d, g.W), r = D ? Math.min(17.4, g.W * .4) : l.r * .94, y = D ? 0 : g.at(l.y, zb), k = r / 17.6, dp = D ? 13 * k : 5 * k, half = r * 1.05, z = zb - dp, c = [.84, .845, .84];
    housing(d, g, 1, { body: WHITE, cuts: [boreCut(0, y, half, zb, dp)] }); bore(0, y, zb, r, half + .1, WHITE, { n: 56, depth: dp, floor: .22, fc: c }); cyl(0, y, zb - .2, zb + .9 * k, r + 1.1 * k, WHITE, r, WHITE, 56);
    [-1, 1].forEach(function (s) {
      cyl(s * 9.5 * k, y, z - .1, z + .5, 3.4 * k, c); MAT = [0, .7]; cyl(s * 9.5 * k, y, z, z + .56, 2.4 * k, HOLE); MAT = [0, 0];
      MAT = [1, 0]; box([-2.4 * k, y + s * r - (s > 0 ? 1.6 * k : 0), z], [2.4 * k, y + s * r + (s < 0 ? 1.6 * k : 0), zb - 1.4 * k], STEEL, .4 * k); MAT = [0, 0]; // földelő érintkező
      box([s * r - (s > 0 ? 1.8 * k : 0), y - 2.2 * k, z], [s * r + (s < 0 ? 1.8 * k : 0), y + 2.2 * k, zb - .6 * k], WHITE, .3 * k); // vezetőbütyök
    });
  }

  // ---------- Kézi átkapcsoló ----------
  // x, k: a kar tengelyének helye és a méretaránya; keskeny készüléken a felirat a kar fölött van
  function changeLayout(d, W) { var slim = d.modules < 3; return { slim: slim, x: slim ? .34 : .5, y: slim ? 77 : 72, k: Math.min(slim ? .5 : .84, W * (slim ? .34 : .3) / 17) }; }
  function buildChange(d, g, on, ang) {
    var D = g.deep, W = g.W, h = W / 2, zb = g.zb, l = changeLayout(d, W), k = D ? Math.min(1.1, W * .45 / 17) : l.k, x = -h + (D && l.slim ? .5 : l.x) * W, y = D ? (l.slim ? -4 : -2) : g.at(l.y, zb), z = zb + .25, th = Math.PI / 2 + ang * .87;
    housing(d, g, 4, { body: WHITE });
    if (!l.slim || D) { box([x - 17 * k, y - 12.6 * k, zb - .5], [x + 17 * k, y + 17.4 * k, z], [.72, .74, .77], .2); [['I', 1], ['0', 0], ['II', -1]].forEach(function (m) { var t = Math.PI / 2 + m[1] * .87, a = x + Math.cos(t) * 14.2 * k, b = y + Math.sin(t) * 14.2 * k; text(a - 2.8 * k, a + 2.8 * k, b - 2.7 * k, b + 2.7 * k, z + .05, [[m[0], 1, '#111827']], { max: [120, 120] }); }); }
    var q = knob(x, y, z, k, th, -6.2, 12.4, 3.6, 3.6, RED2); slab([q.at(8.2, 0), q.at(4.8, 1.6), q.at(4.8, -1.6)], z + 12 * k, q.z + .1, 0, WHITE);
    if (D && !l.slim) text(-h + 3, x - 17 * k - 2.5, -13, 14, zb + .06, [['Kézi', .8, '#374151'], ['átkapcsoló', .8, '#374151'], ['63 A', 1.4, '#1F2937'], ['4P', .9, '#4B5563']], { max: [480, 420] });
  }

  // ---------- Vakfedél, egyéb készülék ----------
  function buildBlank(d, g) { // sima lap, modulonként finom osztóvonallal
    var c = []; for (var i = 1; i < d.modules; i++) { var x = -g.W / 2 + i * g.W / d.modules; c.push([x - .15, x + .15, g.y0 + (g.deep ? 3.4 : 1.6), g.y1 - 1.9, 'z', g.zb - .8, g.zb]); } housing(d, g, 1, { body: GRAY2, plain: true, cuts: c });
  }
  // Általános test: süllyesztett címkemezőben a felhasználó rövid jele, forgatva a megnevezés is
  function buildOther(d, g) {
    var D = g.deep, h = g.W / 2, zb = g.zb, m = (D ? Math.min(2.4, h * .2) : (d.modules === 1 ? 1 : 3) * g.px) + .3, y0 = D ? -12 : g.at(76.5, zb), y1 = D ? 14 : g.at(53.5, zb);
    housing(d, g, Math.max(1, d.top.length), { body: GRAY2, cuts: [windowCut(-h + m, h - m, y0, y1, zb, .9)] }); box([-h + m + .15, y0 + .15, zb - .9], [h - m - .15, y1 - .15, zb - .35], WHITE, .1);
    if (D) { var n = d.q.name && d.q.name !== d.label; text(-h + m + 1.6, h - m - 1.6, n ? 0 : -6, n ? y1 - 2 : 8, zb - .3, [[d.label, 1, '#1F2937']], { max: [700, 300] }); if (n) text(-h + m + 1.4, h - m - 1.4, y0 + 2, -1.5, zb - .3, [[d.q.name, 1, '#4B5563']], { max: [800, 200] }); }
  }

  // ---------- Készüléktípusok ----------
  // Új típus felvétele: egy sor ide, a fenti építőelemekből összerakott build függvénnyel. A többi (gyorsítótár, forgatás, kapcsoló, nyomtatás) innen dolgozik.
  // name: megnevezés a forgatható nézetben, about(d): az adatai; lever: van kapcsolható kar; states: a kar több állása sorban [név, elfordulás], az első a szekrényrajzé; key(d): ami a méreten és a pólusszámon túl a szekrényrajz képén is látszik;
  // place(d, W, w): a lap saját szövegeinek és jeleinek helye a képen (W mm, w képpont széles készüléknél): { jel: [közepe %-ban, felső széle képpontban, betűméret] },
  // jel: t, c = felirat, no = kör száma, fib = FI jele, nofeed = ✕, mark = hibajel, body = a kezelőszerv vagy az aljzat a képen [közepe %-ban, felső széle, mérete]; ami nincs benne, az a képen nem jelenik meg. sw: a karos készülékek régebbi elrendezése (app.css)
  var fits = function (px, w, share, n) { return Math.max(7, Math.min(px, w * share / n / .64)); }; // betűméret, amellyel n betű elfér a szélesség share részén
  var TYPES = {
    fi: { name: 'FI-relé', lever: true, build: buildFi, key: function (d) { return [d.In, d.idn, d.rtype]; }, about: function (d) { return [d.poles + ' pólus', d.In + ' A', d.idn + ' mA', d.rtype + ' típus']; } },
    mcb: { name: 'Kismegszakító', lever: true, sw: true, build: buildSwitch(ARM, mcbFront), about: function (d) { return [d.pole, d.label, d.kA + ' kA']; } },
    fokapcsolo: { name: 'Főkapcsoló', lever: true, sw: true, build: buildSwitch(RED2, mainFront), about: function (d) { return [d.pole, d.In + ' A']; } },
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
      return d.modules === 1 ? { t: [35.5, 59.7, fits(12, w, .56, 3)], c: [84, 60.7, fits(10, w, .3, 2)], fib: [50, 79.3], nofeed: [50, 28.5] } : { t: [23, 52, 14], c: [23, 65.5, 11], fib: [23, 79.3], nofeed: [50, 28.5] };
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
      return d.modules === 1 ? { t: [33, 50.4, 14], c: [33, 64.5, fits(11, w, .62, 4)], fib: [50, 78.4], nofeed: [50, 28.5] } : { t: [32, 52, 15], c: [32, 66, 11], fib: [32, 79.3], nofeed: [50, 28.5] };
    } },
    csengotrafo: { name: 'Csengőtrafó', build: buildTrafo, about: function (d) { return [d.q.v]; }, place: function (d, W, w) { return d.modules === 1 ? { t: [50, 50.4, fits(13, w, .96, 5)], c: [50, 64.5, fits(11, w, .96, 6)], fib: [50, 78.4], nofeed: [50, 28.5] } : { t: [27, 52, fits(15, w, .5, 5)], c: [27, 66, fits(11, w, .5, 6)], fib: [27, 79.3], nofeed: [50, 28.5] }; } },
    tapegyseg: { name: 'Tápegység', build: buildSupply, about: function (d) { return [d.q.v, d.q.w + ' W']; }, place: function (d, W, w) { return d.modules === 1 ? { t: [40, 50.4, fits(13, w, .72, 3)], c: [50, 64.5, 11], fib: [50, 78.4], nofeed: [50, 28.5] } : { t: [25, 52, fits(15, w, .46, 3)], c: [25, 66, 11], fib: [25, 79.3], nofeed: [50, 28.5] }; } },
    fazisjelzo: { name: 'Fázisjelző', build: buildPhase, about: function () { return ['L1', 'L2', 'L3']; }, place: function (d, W, w) { return { t: [64, 57, fits(14, w, .62, 3.4)], fib: [67, 74.5], nofeed: [50, 28.5] }; } },
    jelzolampa: { name: 'Jelzőlámpa', build: buildLamp, about: function () { return []; }, place: function (d, W, w) { var r = lampR(w); return { body: [50, 64 - r, 2 * r], fib: [50, 78.4], nofeed: [50, 28.5] }; } },
    dindugalj: { name: 'DIN dugalj', build: buildSocket, about: function () { return ['230 V']; }, place: function (d, W, w) { var l = socketLayout(d, W), r = l.r * w / W; return { body: [50, l.y - r, 2 * r], fib: d.modules === 1 ? [50, 78.4] : [86, 77], nofeed: [50, 28.5] }; } },
    atkapcsolo: { name: 'Kézi átkapcsoló', states: [['0', 0], ['I', 1], ['0', 0], ['II', -1]], build: buildChange, about: function () { return ['4P', '63 A']; }, place: function (d, W, w) {
      var l = changeLayout(d, W), r = 10.4 * l.k * w / W, side = 25 - 8.5 * l.k / W * 100, body = [l.x * 100, l.y - r, 2 * r]; return l.slim ? { t: [50, 49.5, fits(12, w, .96, 5)], body: body, fib: [76, 78.5], nofeed: [50, 28.5] } : { t: [side, 52, fits(16, w, side / 50, 5)], c: [side, 67, 11], body: body, fib: [100 - side, 71], nofeed: [50, 28.5] };
    } },
    vakfedel: { name: 'Vakfedél', build: buildBlank, about: function (d) { return [d.modules + ' modul']; }, place: function () { return {}; } },
    egyeb: { name: 'Egyéb készülék', build: buildOther, about: function (d) { return [d.label]; }, place: function (d, W, w) { return { t: [50, 58, fits(16, w, .84, d.label.length)], fib: [50, 78.5], nofeed: [50, 28.5] }; } }
  };
  var fine = false, fresh = false, again = false, shell = null; // again: ugyanaz a készülék, csak a kar áll máshogy; shell: a ház kész háromszögei; fine: a mostani modell a finom árnyalóval készül; fresh: az árnyékképe még nincs kész
  function build(d, g, on, ang, repeat) { D = []; Q = []; again = !!repeat; if (!again) { wipe(); shell = null; } fine = !!fineStart(); fresh = true; TYPES[d.kind].build(d, g, on, ang); if (again) return; var gl = G.gl; if (A.at || A.top || !fine) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, G.tex), gl.generateMipmap(gl.TEXTURE_2D); }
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
    var t0 = performance.now(), W = Math.round(w * dpr), H = Math.round(h * dpr), ss = Math.min(fineStart() ? 1.5 : 2, 4096 / Math.max(W, H)), g = cabinetGeom(w, h);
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
    var cv = box_.querySelector('canvas'), x = cv.getContext('2d'), yaw, pit, zm, on = true, step = 0, ang = T.states ? T.states[0][1] : 1, raf = 0, stale = true, same = null, ps = {}, pd = 0, still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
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
      if (stale) { build(d, g, on, ang, same === stat.contexts + order.join()); same = stat.contexts + order.join(); upload(); stale = false; }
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
