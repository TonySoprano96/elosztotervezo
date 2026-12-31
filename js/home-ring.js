/* Lakástervező – automatikus csövezés a falban, képernyő nélkül (tests/home.test.js). Az ET.autoPipe (js/home-auto.js) hívja, ha o.ring és o.boxes 'szoba' vagy 'ag'; a lap: js/home-auto-ui.js.

   Szilveszter alapterve (2026-12-24, 23:03), o.boxes 'szoba': egy szobába egyetlen cső megy be az elosztótól, a szoba minden körével; a szobában egyetlen kötődoboz van, és onnan ágazik minden cső jobbra, balra, lefelé.
   A doboz az ajtó melletti kapcsoló fölött van. o.pass (2026-12-24, 23:59, 00:01): a szomszéd szoba a már bekötött szoba kapcsoló alatti dugaljától kap, a falon átfúrva: ott a túloldali dugalj, onnan fel a kapcsoló, onnan fel a doboz; a szoba
   saját körei mennek át, a dobozban nincs leágazás. Ahol így hosszabb lenne, vagy ajtó, másik szerelvény állja el, az elosztótól jön a cső; o.solo = { szoba: true }: ott mindenképp, mert a vezetékek nem fértek el; o.crowd = [[szobák]]: ezek együtt nem mehetnek egy csövön (js/home-auto.js: ET.autoHome).
   A mi választásunk: a dugaljak közt a cső mindig fent, a mennyezet alatt megy (Szilveszter, 2026-12-25 00:19: lent felfűzve „úgy nem dolgozunk”).

   Hány doboz van egy szobában, és hová kerül (Szilveszter, 2026-12-28): a doboz mindig pontosan egy kapcsoló vagy egy dugalj fölött van; a gerinc fent dobozról dobozra megy, és ami a következő dobozig nem jut el, az az útjába eső utolsó dobozból kap,
   ezért a sor utolsó dugalja fölé nem kell („van 4 dugalj, 3 fölé doboz, a 4. a 3-ból jön ki”). o.count = { szoba: hány doboz legyen }: a szobára külön megadva; a többiben:
     o.chain 'doboz': minden dugalj és kapcsoló fölött, amelyiken túl még van dugalj vagy kapcsoló (a lámpa miatt nem kerül doboz a sor végére); o.fork 'doboz': csak ott, ahol a doboz legalább FORK csövet megspórol; különben egyetlen, a szoba ajtaja melletti kapcsoló fölött, ha nincs, ott, ahonnan a legrövidebbek a csövek.
   Egy doboznál a dugaljak: o.chain 'lanc': az azonos körűek egymás után, az egyiktől vissza fel, arrébb, majd le a következőhöz; különben mindhez külön cső a dobozból. A kapcsoló alatti dugalj mindig a kapcsolótól kap; ha egy szobában csak egy szerelvény van, oda doboz nélkül megy a cső.
   A saját körű gép (főzőlap, sütő, klíma, bojler) is a szoba közös csövében megy, ahhoz méretezve (Szilveszter, 2026-12-28); o.apart = { szoba: true }: ott külön csövet kap az elosztótól, mert nem fér el (js/home-auto.js: ET.autoHome).

   o.join (Szilveszter, 2026-12-25: „az egy csövön mehet az egész”): ami egy irányba megy, az egy cső. A szoba csöve egy már bekötött szoba dobozából megy tovább, ha az közelebb van, mint az elosztó, és a vezetékek elférnek.

   A többi az o.boxes 'ag' módé:

   Szilveszter 11 fotója szerint (2026-12-24): a vízszintes cső csak a falban fut, a mennyezet alatt, a sarkokon át és az ajtók fölött; minden lemenő ág fölött kötődoboz van, onnan egyenesen megy le a cső
   a kapcsolóhoz és a dugaljhoz. Ami ugyanabban a függőlegesben lejjebb van (kapcsoló alatt a dugalj), az a fölötte lévő szerelvényből folytatódik. Az elosztóból a csövek felfelé indulnak.
   A mi választásunk, nem a fotókról: a szobán belül a doboztól dobozig menő csőben a szoba minden köre együtt megy; az elosztótól a szoba első dobozáig körönként külön cső (o.trunk 'kor') vagy egy közös ('szoba');
   a lámpához a falon a vonalába eső dobozból a födémben megy a cső; a saját körű kiállás doboz nélkül, külön csövet kap. */
(function (root) {
  'use strict';
  var ET = root.ET, NEAR = 150, TUBE = .2, SIDE = .5, TRIES = 36, BOX = 40, NEXT = 2000, FORK = 1000, DEEP = [0, .1, .2, .3, .5, .8]; // FORK: legalább ennyi megspórolt csőért kerül be még egy doboz (mm); NEAR: ennél közelebb nem kerül két doboz; BOX: ennyire közel egy másik szerelvény már útban van; NEXT: a falon átmenő cső a dugaljak magasságában legfeljebb ennyit megy (mm): Szilveszter lent nem fűz fel dugaljakat, ott csak átmegy; TUBE: a cső hosszának ára a maráséhoz képest, SIDE: ugyanez közös csöveknél (o.join), ahol az egymás mellett futó cső többet számít; a többi is az útkeresés súlya, nem szakmai érték

  function has(l, x) { return l.indexOf(x) >= 0; }

  /* K, todo: mint az ET.starPipes-nál (js/home-star.js); K.pipe(a, b, futások, kör): cső akkor is, ha a két vége már össze van kötve */
  // Közös fizikai gerinc: egy falgráf élein futó fa, nem szobánkénti dobozok
  // közötti út. A fokszám 2 pont csak töréspont, nem doboz; a valódi elágazás
  // hozzáférhető doboz. Ha az erek nem férnek egybe, külön gyökércsoport.
  ET.trunkPipes = function(K,todo) {
    if ((K.home.pipes||[]).length || ET.fittings(K.home).some(function(f){return f.kind==='doboz';})) return false;
    var S=ET.starNet,G=S.graph(K,[K.board].concat(todo)),B=G.T[K.board.id], reach=S.spread(G,[B],1).D;
    if(todo.some(function(f){return !f.circuit||!Number.isFinite(reach[G.T[f.id]]);}))return false;
    var terms=Array.from(new Set(todo.map(function(f){return G.T[f.id];}))), dev={}, seed=7,best=null;
    ET.homeRings(K.p).forEach(function(c){dev[c.dev.id]=c.dev;});
    function rnd(){seed=seed*16807%2147483647;return seed/2147483647;}
    function fits(group){
      var list=group.map(function(id){var d=dev[id];return {n:ET.is3P(d)?5:3,cs:Number(d.circuit.cs)};});
      return ET.pipeFill(K.o.branch||K.o.trunkLimit||50,ET.wireList(list)).state==='elfer';
    }
    for(var i=0;i<12;i++) {
      var tr=S.tree(G,terms,B,rnd,[0,.1,.3,.8][i%4]),up=new Map([[B,-1]]),order=[],stack=[B],at=new Map();
      todo.forEach(function(f){var v=G.T[f.id];if(!at.has(v))at.set(v,[]);at.get(v).push(f);});
      while(stack.length){var v=stack.pop();order.push(v);(tr.get(v)||[]).forEach(function(x){if(!up.has(x)){up.set(x,v);stack.push(x);}});}
      var cs=Array.from(new Set(order.flatMap(function(v){return (at.get(v)||[]).map(function(f){return f.circuit;});})));
      if(cs.some(function(id){return !dev[id]||!fits([id]);}))continue;
      // A fa menti sorrendben legnagyobb megengedett csoport; külön cső csak kapacitáshiánynál.
      var groups=[],group=[];
      cs.forEach(function(id){if(group.length&&!fits(group.concat(id))){groups.push(group);group=[];}group.push(id);});if(group.length)groups.push(group);
      var boxes=[],pipes=[],occupied=new Set(),edgeUses=new Map(),cost=0,valid=true;
      groups.forEach(function(group,gi){
        var fs=todo.filter(function(f){return group.includes(f.circuit);}), required=new Set(), nodes=new Map([[B,K.board.id]]), used=new Set([B]),children=new Map();
        fs.forEach(function(f){var v=G.T[f.id];if(nodes.has(v)&&nodes.get(v)!==f.id){valid=false;return;}nodes.set(v,f.id);while(v!==B&&!used.has(v)){used.add(v);v=up.get(v);}});
        // A kapcsolópár első közös felső elágazása nem hagyható el.
        ET.pairs(K.home).forEach(function(pair){
          var pf=pair.switches.concat(pair.lamps).filter(function(f){return fs.includes(f);});
          if(pf.length<2)return;
          var common=new Set(),v=G.T[pf[0].id];while(v>=0){common.add(v);v=up.get(v);}
          pf.slice(1).forEach(function(f){var a=new Set(),u=G.T[f.id];while(u>=0){if(common.has(u))a.add(u);u=up.get(u);}common=a;});
          var z=order.filter(function(v){return common.has(v);}).pop();if(z!==undefined)required.add(z);
        });
        used.forEach(function(v){if(v===B)return;var u=up.get(v);if(!children.has(u))children.set(u,[]);children.get(u).push(v);});
        used.forEach(function(v){
          if(v===B||(children.get(v)||[]).length<2)return;
          // Az elosztótól az első elágazásig mindig egyetlen közös cső
          // csoportonként, akkor is, ha a közös szakasz rövid.
          var u=up.get(v);while(u!==B&&(children.get(u)||[]).length===1&&!nodes.has(u))u=up.get(u);
          if(u===B)required.add(v);
        });
        used.forEach(function(v){
          if(v===B||nodes.has(v)||(children.get(v)||[]).length<2)return;
          // A rövid közös átmenethez egy további doboz nem feltétlenül éri meg.
          var span=0,t=v;while(t!==B&&!nodes.has(t)){var prev=up.get(t);span+=S.edge(G,t,prev).len;t=prev;if((children.get(t)||[]).length>1)break;}
          if(K.o.trunkSkip&&span<K.o.trunkSkip&&!required.has(v))return;
          var q=G.N[v];if(!q.s||q.z<K.W.H[q.s.room.id]||occupied.has(v)){valid=false;return;}
          var b={key:'trunk_'+gi+'_'+v,room:q.s.room.id,wall:q.s.id,at:Math.round((q.u-q.s.start)*q.s.step),height:q.z};
          var f={kind:'doboz',room:b.room,on:'fal',wall:b.wall,at:b.at,height:b.height};
          if(ET.fittingIssues(K.home,f).some(function(e){return e.level==='error';})||boxes.some(function(x){return x.room===b.room&&x.wall===b.wall&&Math.abs(x.at-b.at)<100&&Math.abs(x.height-b.height)<100;})){valid=false;return;}
          occupied.add(v);nodes.set(v,b.key);boxes.push(b);
        });
        if(!valid)return;
        function walk(a,b){var w=[b],u=up.get(b);while(u!==a){w.push(u);u=up.get(u);}w.push(a);return w.reverse();}
        var links=[];
        order.forEach(function(v){if(v===B||!nodes.has(v))return;var u=up.get(v);while(u!==undefined&&!nodes.has(u))u=up.get(u);if(u===undefined){valid=false;return;}links.push({a:u,b:v});});
        links.forEach(function(c){if(c.b===B){var t=c.a;c.a=B;c.b=t;}var w=walk(c.a,c.b);
          for(var j=1;j<w.length;j++){var e=S.edge(G,w[j-1],w[j]),k=S.key(w[j-1],w[j]);cost+=e.len*.8;if(!edgeUses.has(k))cost+=e.c;else cost+=e.len;edgeUses.set(k,(edgeUses.get(k)||0)+1);}
          pipes.push({a:nodes.get(c.a),b:nodes.get(c.b),w:w});
        });
      });
      cost+=boxes.length*1200;
      if(valid&&(!best||cost<best.cost))best={cost:cost,boxes:boxes,pipes:pipes};
    }
    if(!best)return false;
    best.boxes.forEach(K.box);
    best.pipes.forEach(function(c){K.pipe(c.a,c.b,S.runs(G,c.w));});
    return true;
  };

  ET.ringPipes = function (K, todo) {
    var S = ET.starNet, ONE = K.o.boxes === 'szoba', LEN = K.o.join ? SIDE : TUBE, G, B, seed = 7, best = null, reach, terms = [], hubs = ET.fittings(K.home).filter(function (f) { return f.kind === 'doboz' && f.on === 'fal' && K.J.same(f.id, K.board.id) && K.knows(f); }), rooms = [], i;
    G = S.graph(K, [K.board].concat(hubs, todo)); B = G.T[K.board.id]; reach = S.spread(G, [B], 1).D;
    todo = todo.filter(function (f) { if (reach[G.T[f.id]] < Infinity) return true; K.miss(f); return false; }); if (!todo.length) return; hubs = hubs.filter(function (f) { return reach[G.T[f.id]] < Infinity; });
    function place(f) { return ONE ? ET.loadRoom(K.home, f) : f.room; }
    todo.forEach(function (f) { if (!has(rooms, place(f))) rooms.push(place(f)); }); hubs = hubs.filter(function (f) { return has(rooms, f.room); });
    todo.concat(hubs).forEach(function (f) { var v = G.T[f.id]; if (v !== B && !has(terms, v)) terms.push(v); }); if (!terms.length) return;
    function rnd() { seed = seed * 16807 % 2147483647; return seed / 2147483647; }
    var alone = K.alone; // saját körű kiállás (tűzhely, bojler): kötés nélkül, egyenesen az elosztóból
    function column(f) { return f.on === 'fal' && (ET.isSwitch(f) || f.kind === 'dugalj'); } // ami fölé doboz kerülhet
    // Hány dobozt kértek a szobába: szám, 'mind' vagy 'ag'
    function wanted(r) { return K.o.count && K.o.count[r] || (K.o.chain === 'doboz' ? 'mind' : K.o.fork === 'doboz' ? 'ag' : 1); }
    // A szoba ajtó melletti kapcsolója: e fölé kerül a doboz. Ajtó nélkül az első. Ha a kapcsolók más úton kapnak csövet, a kapcsoló alatti dugalj számít
    var mains = {}, ways = {}; if (ONE) rooms.forEach(function (r) {
      var best = null, room = K.home.rooms.filter(function (x) { return x.id === r; })[0]; todo.forEach(function (f) {
        if (!(ET.isSwitch(f) || switched(f)) || f.room !== r || place(f) !== r) return; var d = ET.isSwitch(f) ? 1e6 : 2e6; room.openings.forEach(function (o) { if (o.wall === f.wall && (o.type === 'ajto' || o.type === 'atjaro') && typeof o.left === 'number' && o.width) d = Math.min(d, (ET.isSwitch(f) ? 0 : 1e6) + Math.min(Math.abs(f.at - o.left), Math.abs(f.at - o.left - o.width))); }); if (!best || d < best.d) best = { f: f, d: d };
      }); if (best) mains[r] = best.f;
    });
    function switched(f) { return f.kind === 'dugalj' && ET.fittings(K.home).some(function (x) { return ET.isSwitch(x) && x.wall === f.wall && x.at === f.at && x.height > f.height; }); }
    // A kapcsoló alatti, pontosan egy függőlegesben lévő dugalj
    function under(f) { return todo.filter(function (x) { return x.kind === 'dugalj' && x.room === f.room && x.wall === f.wall && x.at === f.at && x.height < f.height; })[0] || null; }
    // Az útjába esik-e egy másik szerelvény doboza
    function blocked(l) {
      return l.some(function (q, i) { var p = l[i - 1]; return !!p && p.wall === q.wall && ET.fittings(K.home).some(function (f) { return f !== l[0] && f !== l[l.length - 1] && f.wall === q.wall && typeof f.at === 'number' && typeof f.height === 'number' && f.at > Math.min(p.at, q.at) - BOX && f.at < Math.max(p.at, q.at) + BOX && f.height > Math.min(p.height, q.height) - BOX && f.height < Math.max(p.height, q.height) + BOX; }); });
    }
    // Két dugalj közt a dugaljak magasságában, a két szoba falán, a közös falon átfúrva; null, ha ajtó vagy másik szerelvény állja el, vagy nem szomszédok
    function passage(a, b) {
      var k = a.id + '|' + b.id, r; if (ways[k] !== undefined) return ways[k]; r = K.route(K.W, K.stop(K.W, a), K.stop(K.W, b), a.height);
      return ways[k] = r && r.len <= NEXT && r.pts.every(function (q) { return (q.room === a.room || q.room === b.room) && q.height <= Math.max(a.height, b.height); }) && !blocked([a].concat(r.pts, b)) ? r : null;
    }
    // Elfér-e ezeknek a szobáknak minden köre egy csőben, a legnagyobb megengedettben (a program választotta méretnél kényelmesen, mert magától szoros helyett nagyobbat venne); more: a kapcsolók szálaira kettő ráhagyva, mert az átmenetnél azok is ott futnak. A kész csöveket az ET.autoHome is ellenőrzi
    var devs = {}, room1 = {}; ET.homeRings(K.p).forEach(function (c) { devs[c.dev.id] = c.dev; });
    function together(l, more) {
      var k = l.slice().sort().join('|') + (more ? '+' : ''), sum = {}, seen = {}, w; if (room1[k] !== undefined) return room1[k]; if ((K.o.crowd || []).some(function (c) { return c.every(function (r) { return has(l, r); }); })) return room1[k] = false; todo.forEach(function (f) { var d = devs[f.circuit], cs = d && Number(d.circuit.cs); if (!d || seen[f.circuit] || !has(l, place(f)) || ET.WIRE_SIZES.indexOf(cs) < 0) return; seen[f.circuit] = true; sum[cs] = (sum[cs] || (more && cs === 1.5 ? 2 : 0)) + (ET.is3P(d) ? 5 : 3); });
      w = ET.wireList(Object.keys(sum).map(function (cs) { return { n: sum[cs], cs: Number(cs) }; })); return room1[k] = !w || has(K.o.branch ? ['elfer', 'szoros'] : ['elfer'], ET.pipeFill(K.o.branch || ET.ROUTE.maxSpine, w).state);
    }
    var tries = Math.max(12, Math.min(TRIES, Math.round(TRIES * 700 / G.N.length))); for (i = 0; i < tries; i++) attempt(S.tree(G, terms, B, rnd, DEEP[i % DEEP.length]));
    best.boxes.forEach(function (b) { K.box(b); }); best.out.forEach(function (c) { K.pipe(c.a, c.b, c.runs || S.runs(G, c.w), c.circuit); }); if (ONE && K.passed) K.passed(best.passes);

    // Egy hálózaton a dobozok és a csövek; a legolcsóbb marad meg
    function attempt(tr) {
      var up = new Map([[B, -1]]), far = new Map([[B, 0]]), l = [B], boxes = [], out = [], used = new Set(), cost = 0, served = {}, direct = [], places = {}, passes = [], joined = [];
      while (l.length) { var v = l.pop(); tr.get(v).forEach(function (x) { if (up.has(x)) return; up.set(x, v); far.set(x, far.get(v) + S.edge(G, v, x).len); l.push(x); }); }
      function walk(a, b) { var A = [], C = [], seen = new Map(), v, i = 0; for (v = a; v >= 0; v = up.get(v)) { seen.set(v, i++); A.push(v); } for (v = b; !seen.has(v); v = up.get(v)) C.push(v); return A.slice(0, seen.get(v) + 1).concat(C.reverse()); }
      function D(a, b) { var s = new Set(), v; for (v = a; v >= 0; v = up.get(v)) s.add(v); for (v = b; !s.has(v); v = up.get(v)); return far.get(a) + far.get(b) - 2 * far.get(v); }
      function pipe(a, b, w, circuit) {
        var j, x, k; for (j = 1; j < w.length; j++) { x = S.edge(G, w[j - 1], w[j]); cost += x.len * LEN; k = S.key(w[j - 1], w[j]); if (!used.has(k)) { used.add(k); cost += x.c; } } out.push({ a: a, b: b, w: w, circuit: circuit || null });
      }
      // Hol ér az ág a vízszintes vonalra; -1: az elosztóval egy függőlegesben van, ott nem kell doboz
      function top(f) {
        var w = walk(G.T[f.id], B), i, q, x; if (G.N[w[0]].lamp) return w[1];
        for (i = 0; i < w.length - 1; i++) { q = G.N[w[i]]; x = G.N[w[i + 1]]; if (x.s === q.s && x.u === q.u || !level(q.z)) continue; return w[i]; } return -1;
      }
      function level(z) { return Object.keys(K.W.H).some(function (id) { return K.W.H[id] === z; }); }
      function spot(f) {
        var v = top(f), l = places[f.room] = places[f.room] || hubs.filter(function (h) { return h.room === f.room; }).map(function (h) { return { id: h.id, v: G.T[h.id], fits: [], old: true }; }), q = G.N[v], b; if (v < 0 || alone(f)) { direct.push(f); return; }
        b = l.filter(function (x) { var y = G.N[x.v]; return x.v === v || y.s === q.s && Math.abs(y.u - q.u) < NEAR && Math.abs(y.z - q.z) < NEAR; })[0];
        if (!b) { b = { id: v === G.T[f.id] ? f.id : 'ag' + boxes.length + '_' + f.id, v: v, fits: [] }; l.push(b); if (b.id !== f.id) boxes.push({ key: b.id, room: q.s.room.id, wall: q.s.id, at: Math.round((q.u - q.s.start) * q.s.step), height: q.z }); }
        if (b.id !== f.id) b.fits.push(f); b.all = (b.all || []).concat(f);
      }
      if (ONE) connect(rooms.map(single).filter(Boolean)); else todo.forEach(spot);
      if (!ONE) rooms.map(function (r) { var l = (places[r] || []).slice().sort(function (a, b) { return far.get(a.v) - far.get(b.v); }); return { l: l, d: l.length ? far.get(l[0].v) : 0 }; }).filter(function (x) { return x.l.length; }).sort(function (a, b) { return a.d - b.d; }).forEach(function (x) {
        var on = x.l.filter(function (b) { return b.old; }), left = x.l.filter(function (b) { return !b.old; }), rings = [], q;
        x.l.forEach(function (b) { (b.all || []).forEach(function (f) { if (f.circuit && !has(rings, f.circuit)) rings.push(f.circuit); }); });
        if (!on.length && K.o.join) { // közös cső: a legközelebbi, már bekötött dobozból, ahol még elfér, különben az elosztótól
          var from = null, room = place(x.l[0].all ? x.l[0].all[0] : x.l[0].fits[0]); left.forEach(function (b) { var d = far.get(b.v); if (!from || d < from.d) from = { b: b, d: d }; joined.forEach(function (h) { var d = D(h.b.v, b.v); if (d < from.d && together(h.line.concat(room))) from = { b: b, d: d, h: h }; }); });
          q = from.b; left.splice(left.indexOf(q), 1); on.push(q); pipe(from.h ? from.h.b.id : K.board.id, q.id, walk(from.h ? from.h.b.v : B, q.v)); var line = from.h ? from.h.line : []; line.push(room); x.l.forEach(function (b) { joined.push({ b: b, line: line }); });
        }
        if (!on.length) {
          q = left.shift(); on.push(q); var own = K.o.trunk === 'szoba' ? [] : rings, linked = own.some(function (c) { return served[c]; });
          if (own.length < 2 && !linked) pipe(K.board.id, q.id, walk(B, q.v)); // a több szobára terjedő kör a már bekötött szobából megy tovább, hogy az elosztóból egy cső induljon hozzá
          else own.forEach(function (c) { var from = served[c] && near(served[c], [q]); if (from) pipe(from.a.id, q.id, walk(from.a.v, q.v), c); else pipe(K.board.id, q.id, walk(B, q.v), c); });
        }
        while (left.length) { q = near(on, left); pipe(q.a.id, q.b.id, walk(q.a.v, q.b.v)); on.push(q.b); left.splice(left.indexOf(q.b), 1); }
        rings.forEach(function (c) { served[c] = (served[c] || []).concat(x.l); }); x.l.forEach(function (b) { drops(b); });
      });
      direct.forEach(function (f) { pipe(K.board.id, f.id, walk(B, G.T[f.id])); });
      if (!best || cost < best.cost) best = { cost: cost, boxes: boxes, out: out, passes: passes };

      // Egy szoba terve: a szerelvényei és a doboza; null: doboz nélkül is megvan
      function single(r) {
        var fits = todo.filter(function (f) { if (place(f) !== r) return false; if (K.o.apart && K.o.apart[r] && alone(f)) { direct.push(f); return false; } return true; }), old = hubs.filter(function (h) { return h.room === r; }), main = mains[r], cand, b = null, u, over;
        if (!fits.length) return null; if (!old.length && fits.length < 2) { if (K.o.join) return { id: fits[0].id, v: G.T[fits[0].id], room: r, fits: fits, leaf: true }; direct.push(fits[0]); return null; }
        var over1 = fits.filter(column); cand = old.length ? old.map(function (h) { return { id: h.id, v: G.T[h.id], old: true }; }) : (main && top(main) >= 0 ? [main] : over1.length ? over1 : fits).map(top).filter(function (v, i, l) { return v >= 0 && l.indexOf(v) === i && G.N[v].s.room.id === r; }).map(function (v) { return { id: 'sz_' + r, v: v }; });
        cand.forEach(function (c) { var d = c.old ? 0 : D(B, c.v); fits.forEach(function (f) { d += D(c.v, G.T[f.id]); }); if (!b || d < b.d) { b = c; b.d = d; } }); if (!b) { direct = direct.concat(fits); return null; }
        b.room = r; b.fits = fits; b.has = Math.max(1, old.length); if (b.old || !main || !has(fits, main)) return b;
        u = under(main); if (u && has(fits, u) && has(over = walk(b.v, G.T[u.id]), G.T[main.id]) && over[over.length - 1] === G.T[u.id]) b.gate = { s: main, u: u }; return b;
      }
      /* Melyik szoba honnan kap: az elosztótól (null), egy másik szoba dobozából ({ h }, K.o.join), vagy a kapcsoló alatti dugaljánál a falon átfúrva ({ h, u, r }, K.o.pass).
         Előbb sorban: mindig az jön, amelyikhez a legkevesebb cső kell. Utána javítás: egy szoba, a mögötte lévőkkel együtt, átkerül máshová, ha úgy összesen kevesebb cső kell;
         így nem fut két cső egymás mellett csak azért, mert az egyik szoba előbb került sorra. Az átmenetnél a cső: túloldali dugalj, innenső dugalj, fel a kapcsolóig, onnan fel a dobozig */
      function connect(plans) {
        var from = new Map(), done = [], left = plans.slice(), q, better, turns = 0;
        // Honnan kaphat a b, a legrövidebb: { h, u, r, d }; list: a már bekötöttek, moved: a vele együtt átkerülő szobák
        function source(b, list, moved) {
          var best = { h: null, d: b.old ? 0 : D(B, b.v) }; if (b.old || b.room === K.board.room || K.o.solo && K.o.solo[b.room]) return best;
          list.forEach(function (h) {
            if (h.leaf) return; var all, d; function ok(more) { all = all || mates(h).concat(moved.map(function (x) { return x.room; })); return together(all, more); }
            if (K.o.pass && b.gate) gatesOf(h).forEach(function (u) { var r = passage(u, b.gate.u); if (r && r.len < best.d && ok(true)) best = { h: h, u: u, r: r, d: r.len }; });
            if (K.o.join && (d = D(h.v, b.v)) < best.d && ok()) best = { h: h, d: d };
          }); return best;
        }
        function gatesOf(b) { return b.gates = b.gates || b.fits.map(function (f) { var u = ET.isSwitch(f) && f.room === b.room && under(f); return u && has(b.fits, u) ? u : null; }).filter(Boolean); }
        function first(b) { while (from.get(b).h) b = from.get(b).h; return b; }
        function mates(b) { var f = first(b); return done.filter(function (x) { return first(x) === f; }).map(function (x) { return x.room; }); } // akik egy, az elosztótól jövő csövön osztoznak
        function behind(b) { return done.filter(function (x) { for (; x; x = from.get(x).h) if (x === b) return true; return false; }); } // a szoba és akik tőle kapnak
        while (left.length) { q = null; left.forEach(function (b) { var s = source(b, done, [b]); if (!q || s.d < q.s.d) q = { b: b, s: s }; }); left.splice(left.indexOf(q.b), 1); from.set(q.b, q.s); done.push(q.b); }
        do { better = false; done.forEach(function (b) {
          var mine = behind(b), was = from.get(b), s; from.set(b, { h: null, d: 0 }); s = source(b, done.filter(function (x) { return !has(mine, x); }), mine); if (s.d < was.d - 1) better = true; else s = was; from.set(b, s);
        }); } while (better && ++turns < 20);
        for (left = done; left.length;) { q = left.filter(function (b) { return !from.get(b).h || !has(left, from.get(b).h); })[0]; left = left.filter(function (b) { return b !== q; }); lay(q, from.get(q)); }
      }
      function lay(b, s) {
        var m = b.gate; if (!b.old && !b.leaf) { var c = G.N[b.v]; boxes.push({ key: b.id, room: b.room, wall: c.s.id, at: Math.round((c.u - c.s.start) * c.s.step), height: c.z }); } if (s.h) passes.push({ room: b.room, from: s.h.room });
        if (s.r) { out.push({ a: s.u.id, b: m.u.id, runs: [{ on: 'fal', pts: s.r.pts }], circuit: null }); cost += s.r.len * (1 + LEN); pipe(m.u.id, m.s.id, walk(G.T[m.u.id], G.T[m.s.id])); pipe(m.s.id, b.id, walk(G.T[m.s.id], b.v)); }
        else if (s.h) pipe(s.h.id, b.id, walk(s.h.v, b.v)); else if (!b.old) pipe(K.board.id, b.id, walk(B, b.v));
        if (b.leaf) return; (wanted(b.room) === 1 ? drops : line)(b, s.r ? [m.s, m.u] : []);
      }
      function near(on, list) { var best = null; list.forEach(function (b) { on.forEach(function (a) { var d = D(a.v, b.v); if (!best || d < best.d) best = { a: a, b: b, d: d }; }); }); return best; }
      // Egy doboz lemenő ágai: a dugalj a fölötte lévő szerelvényből folytatódik, a kapcsoló és a lámpa mindig a dobozból kap csövet. done: ami már be van kötve
      function drops(b, done) {
        var l = b.fits.map(function (f) { return { f: f, w: walk(b.v, G.T[f.id]) }; }).sort(function (x, y) { return x.w.length - y.w.length; }); l.forEach(function (x, i) {
          if (done && has(done, x.f)) return; var v = G.T[x.f.id], over = ET.pairable(x.f) || x.f.on !== 'fal' ? null : l.slice(0, i).filter(function (y) { return y.f.on === 'fal' && has(x.w.slice(1, -1), G.T[y.f.id]); }).pop() || chained(b, l, x, i);
          pipe(over ? over.f.id : b.id, x.f.id, over ? walk(G.T[over.f.id], v) : x.w);
        });
      }
      // Több doboz egy szobában: a gerinc dobozról dobozra megy, minden más az útjába eső utolsó dobozból ágazik
      function line(b, done) {
        var l = b.fits.map(function (f) { return { f: f, w: walk(b.v, G.T[f.id]) }; }).sort(function (x, y) { return x.w.length - y.w.length; }), main = [], cand = [], on = [], want = wanted(b.room), now, best;
        l.forEach(function (x, i) {
          if (done && has(done, x.f)) return; var over = ET.pairable(x.f) || x.f.on !== 'fal' ? null : l.slice(0, i).filter(function (y) { return y.f.on === 'fal' && has(x.w.slice(1, -1), G.T[y.f.id]); }).pop();
          if (over) pipe(over.f.id, x.f.id, walk(G.T[over.f.id], G.T[x.f.id])); else main.push(x);
        });
        main.forEach(function (x) { if (!column(x.f) || x.f.room !== b.room) return; var v = top(x.f); if (v >= 0 && v !== b.v && v !== G.T[x.f.id] && has(x.w, v) && !cand.some(function (c) { return c.v === v; }) && clear(v)) cand.push({ v: v, id: 'du_' + x.f.id, w: walk(b.v, v) }); });
        function from(w, l) { var at = null; l.forEach(function (c) { var i = w.indexOf(c.v); if (i > 0 && (!at || i > at.i)) at = { i: i, c: c }; }); return at ? at.c : b; }
        function length(l) { return main.reduce(function (s, x) { return s + D(from(x.w, l).v, G.T[x.f.id]); }, 0) + l.reduce(function (s, c) { return s + D(from(c.w.slice(0, -1), l).v, c.v); }, 0); }
        if (want === 'mind') on = cand.filter(function (c) { return main.some(function (x) { return x.f.on === 'fal' && has(x.w, c.v) && top(x.f) !== c.v; }); }); // a gép is továbbmenő ág: a közös csőben jön a dugalj fölötti dobozig
        else for (now = length(on); want === 'ag' || on.length + b.has < want; now = best.d) {
          best = null; cand.forEach(function (c) { if (has(on, c)) return; var d = length(on.concat(c)); if (!best || d < best.d) best = { c: c, d: d }; }); if (!best || want === 'ag' && now - best.d < FORK) break; on.push(best.c);
        }
        on.sort(function (a, c) { return a.w.length - c.w.length; }).forEach(function (c) { var q = G.N[c.v], a = from(c.w.slice(0, -1), on); boxes.push({ key: c.id, room: q.s.room.id, wall: q.s.id, at: Math.round((q.u - q.s.start) * q.s.step), height: q.z }); pipe(a.id, c.id, walk(a.v, c.v)); });
        main.forEach(function (x) {
          var a = from(x.w, on);
          if(K.o.upperTrunk && x.f.kind==='lampa' && x.f.pair){
            var sw=main.filter(function(y){return ET.isSwitch(y.f)&&y.f.pair===x.f.pair&&y.f.circuit===x.f.circuit;});
            if(sw.length===1)a=from(sw[0].w,on);
          }
          pipe(a.id, x.f.id, walk(a.v, G.T[x.f.id]));
        });
        // Nincs-e ott már másik doboz vagy szerelvény
        function clear(v) { var q = G.N[v], at = (q.u - q.s.start) * q.s.step; return !cand.concat(b).some(function (o) { var y = G.N[o.v]; return y.s === q.s && Math.abs(y.u - q.u) < NEAR; }) && !ET.fittings(K.home).some(function (f) { return f.wall === q.s.id && typeof f.at === 'number' && Math.abs(f.at - at) < NEAR && Math.abs(f.height - q.z) < NEAR; }); }
      }
      // Egymás után (K.o.chain 'lanc'): a dugalj csöve az útjába eső utolsó, azonos körű dugalj fölött halad el, ezért onnan megy tovább; így egy irányba egy cső fut
      function chained(b, l, x, i) {
        if (K.o.upperTrunk || K.o.chain !== 'lanc' || x.f.kind !== 'dugalj') return null; return l.slice(0, i).filter(function (y) { var t; return y.f.kind === 'dugalj' && (y.f.circuit || null) === (x.f.circuit || null) && (t = top(y.f)) >= 0 && t !== b.v && has(x.w, t); }).pop() || null;
      }
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
