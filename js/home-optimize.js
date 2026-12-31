/* Wirelumo: a meglévő automata tervek összehasonlítása, változatlan alaprajzi adatmodellel.
   A súlyok kivitelezési preferenciák, nem szakmai határértékek. */
(function (root) {
  'use strict';
  var ET = root.ET;
  var WEIGHTS = ET.ROUTING_WEIGHTS = Object.freeze({ chase: 1, boxes: 1, splices: .95, parallel: 1, wire: .65, pipe: .8 });
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function equal(a,b) { return JSON.stringify(a) === JSON.stringify(b); }
  // Azonos egyenesre vetített csőszakaszok átfedése, mm: az első cső fölötti többlethossz.
  // Átlós szakaszoknál is közös irány és egyenes kell; a kerekítés csak geometriai kulcs.
  ET.routingParallel = function (legs) {
    var lines = {};
    legs.forEach(function (g) {
      if (!g.len || !g.from || !g.to) return;
      var a = ['x','y','z'].map(function(k){return g.from[k];}), b = ['x','y','z'].map(function(k){return g.to[k];});
      if (a.concat(b).some(function(v){return !Number.isFinite(v);})) return;
      var d = b.map(function(v,i){return v-a[i];}), len = Math.hypot.apply(null,d); if (!len) return;
      var sign = d.find(function(v){return v!==0;}) < 0 ? -1 : 1;
      d = d.map(function(v){return v/len*sign;});
      var dot = function(v){return v.reduce(function(s,x,i){return s+x*d[i];},0);};
      var x = dot(a), y = dot(b), base = a.map(function(v,i){return Math.round((v-x*d[i])*1000)/1000;});
      var key = [g.on].concat(d.map(function(v){return Math.round(v*1e8);}),base).join('|');
      (lines[key] = lines[key] || []).push([Math.min(x,y),Math.max(x,y)]);
    });
    return Object.keys(lines).reduce(function(sum,key){
      var end=-Infinity; return sum+lines[key].sort(function(a,b){return a[0]-b[0]||a[1]-b[1];}).reduce(function(s,r){
        var overlap=Math.max(0,Math.min(end,r[1])-r[0]); end=Math.max(end,r[1]); return s+overlap;
      },0);
    },0);
  };
  ET.routingMetrics = function(p) {
    var h=p.home, lay=ET.homeLayout(h.rooms,h.links), R=ET.homeCircuits(p,lay), work=ET.pipeWork(h,null,lay), legs=[], joins=0, wire=0;
    (h.pipes||[]).forEach(function(c){
      var s=ET.pipeShape(h,c,lay); legs=legs.concat(s.legs); wire+=s.known*ET.wireCount(c.wires);
    });
    var boxes=ET.fittings(h).filter(function(f){return f.kind==='doboz';});
    // Csak tényleges kötési csoport; átmenő ér nem kötés. A szerelvény végpontja nem dobozkötés.
    boxes.forEach(function(f){joins+=ET.boxView(p,f.id,R).joins.length;});
    return { chase:work.fal+work.men, boxes:boxes.length, splices:joins, parallel:ET.routingParallel(legs), wire:wire, pipe:work.len, holes:work.holes };
  };
  ET.routingScore = function(m, scale) {
    return Object.keys(WEIGHTS).reduce(function(s,k){return s+WEIGHTS[k]*m[k]/Math.max(1,scale[k]);},0);
  };
  // Egy szerelvény alsó leágazása nem lehet másik helyiség gerince.
  // A saját kapcsolópár és a lefelé egy függőlegesbe eső szerelvények maradhatnak láncban.
  ET.routingLowDetours = function(p, R, ids) {
    var h=p.home, lay=ET.homeLayout(h.rooms,h.links), out=[]; R=R||ET.homeCircuits(p,lay);
    (h.pipes||[]).forEach(function(c){
      if(ids&&!ids.includes(c.id))return;
      var from=R.ups[c.id], a=ET.fittingById(h,from), b=ET.fittingById(h,from===c.a?c.b:c.a);
      if(!a||!b||ET.isBoard(a)||a.kind==='doboz')return;
      var sh=ET.pipeShape(h,c,lay), paired=a.pair&&a.pair===b.pair&&a.circuit&&a.circuit===b.circuit&&ET.pairable(a)&&ET.pairable(b)&&R.pipes[c.id].every(function(k){return k===a.circuit;});
      var down=a.on==='fal'&&b.on==='fal'&&a.wall===b.wall&&a.room===b.room&&a.at===b.at&&a.height>b.height&&sh.legs.every(function(g){return g.from.x===g.to.x&&g.from.y===g.to.y;});
      if(!paired&&!down)out.push(c.id);
    });
    return out;
  };
  // A kapcsolt ér ténylegesen követhető: közvetlenül vagy a felső doboz(ok) átmenő/kötött K erein.
  // A lámpa oldalán K, N és PE; a kapcsoló oldalán L és K szükséges a javaslat ellenőrzéséhez.
  ET.routingLightPath = function(p, sw, lamp, R) {
    var h=p.home, circuit=lamp.circuit, ends={}, next={}, start=[], goal=new Set();
    if(!circuit||sw.circuit!==circuit)return false;
    function link(a,b){(next[a]=next[a]||[]).push(b);(next[b]=next[b]||[]).push(a);}
    (h.pipes||[]).forEach(function(c){
      var cores=ET.pipeCores(p,c,R).list.filter(function(x){return x.circuit===circuit;}), roles=cores.map(function(x){return x.role;});
      cores.filter(function(x){return x.role==='K';}).forEach(function(x){
        var e=c.id+'|'+x.key, ea=c.a+'|'+e, eb=c.b+'|'+e; link(ea,eb); ends[ea]=ends[eb]=true;
        if(c.a===sw.id||c.b===sw.id)start.push(sw.id+'|'+e);
        if((c.a===lamp.id||c.b===lamp.id)&&roles.includes('N')&&roles.includes('PE'))goal.add(lamp.id+'|'+e);
      });
    });
    var live=(h.pipes||[]).some(function(c){return (c.a===sw.id||c.b===sw.id)&&ET.pipeCores(p,c,R).list.some(function(x){return x.circuit===circuit&&x.role==='L';});});
    if(!live)return false;
    ET.fittings(h).filter(function(f){return f.kind==='doboz';}).forEach(function(f){
      var v=ET.boxView(p,f.id,R);
      v.pipes.forEach(function(c){c.cores.filter(function(x){return x.circuit===circuit&&x.role==='K'&&x.thru;}).forEach(function(x){if(ends[f.id+'|'+x.thru])link(f.id+'|'+x.end,f.id+'|'+x.thru);});});
      v.joins.forEach(function(j){if(j.issues.some(function(e){return e.level==='error';})||!j.ends.every(function(x){return x.circuit===circuit&&x.role==='K';}))return;j.ends.slice(1).forEach(function(x){link(f.id+'|'+j.ends[0].end,f.id+'|'+x.end);});});
    });
    var seen=new Set(), todo=start.slice();while(todo.length){var e=todo.pop();if(goal.has(e))return true;if(seen.has(e))continue;seen.add(e);(next[e]||[]).forEach(function(x){todo.push(x);});}return false;
  };
  function audit(p, a, o, settings) {
    var h=a.plan.home, lay=ET.homeLayout(h.rooms,h.links), R=ET.homeCircuits(a.plan,lay), old={}, fresh={}, errors=[], warnings=[];
    (p.home.pipes||[]).forEach(function(c){old[c.id]=c;});
    (h.pipes||[]).forEach(function(c){if(!own(old,c.id))fresh[c.id]=true;});
    Object.keys(old).forEach(function(id){
      var c=(h.pipes||[]).find(function(x){return x.id===id;});
      if(!c||!equal(old[id],c)) errors.push('Meglévő cső módosul: '+id);
    });
    ET.fittings(p.home).forEach(function(f){
      var q=ET.fittingById(h,f.id);
      if(!q||['room','wall','at','height','x','y','kind','joins','loose'].some(function(k){return !equal(f[k],q[k]);}) || f.circuit && f.circuit!==q.circuit) errors.push('Meglévő kézi szerelvényadat módosul: '+f.id);
    });
    // Egy helyiség két külön funkciójú körét és a helyiségek közti elkülönítést is ellenőrizzük.
    var roomGroups={}, circuitGroups={};
    ET.fittings(h).filter(ET.needsCircuit).forEach(function(f){
      if(!f.circuit)return;
      var sort=ET.fitSort(f), room=ET.loadRoom(h,f), key=sort?room+'|'+sort:f.id;
      (roomGroups[key]=roomGroups[key]||new Set()).add(f.circuit);
      (circuitGroups[f.circuit]=circuitGroups[f.circuit]||new Set()).add(key);
    });
    Object.keys(roomGroups).forEach(function(k){if(roomGroups[k].size>1)errors.push('Egy szoba azonos funkciójához több kör tartozik: '+k);});
    Object.keys(circuitGroups).forEach(function(k){if(circuitGroups[k].size>1)errors.push('Külön helyiségek vagy funkciók közös áramkörön vannak; meglévő hozzárendelést kézzel javítsd: '+k);});
    var upper=h.rooms.map(function(r){return r.height-o.below;});
    a.res.notes.filter(function(n){return n.level==='error';}).forEach(function(n){errors.push(n.text);});
    R.far.concat(R.off).forEach(function(id){var f=ET.fittingById(h,id);if(f&&(!o.rooms||o.rooms.indexOf(f.room)>=0))errors.push('Hiányos áramkör/út: '+id);});
    (h.pipes||[]).forEach(function(c){
      if(!fresh[c.id])return;
      var s=ET.pipeShape(h,c,lay), fill=ET.pipeFill(c.size,c.wires);
      if(s.legs.some(function(g){return g.on==='aljzat'||g.on==='fal'&&g.from.z===g.to.z&&g.len>0&&g.from.z<Math.min.apply(null,upper);}))errors.push('Nem a felső nyomvonalsávban vezetett cső: '+c.id);
      if(s.len===null||s.issues.some(function(e){return e.level==='error';}))errors.push('Hibás vagy ismeretlen nyomvonal: '+c.id);
      if(fill.state!=='elfer')errors.push('Nem igazolt szabad csőkapacitás: '+c.id);
      if((R.pipes[c.id]||[]).length>1)warnings.push(c.id);
      if(ET.pipeCores(a.plan,c,R).list.some(function(x){return !x.circuit||!x.role;}))errors.push('Azonosítatlan ér: '+c.id);
    });
    ET.routingLowDetours(a.plan,R,Object.keys(fresh)).forEach(function(id){errors.push('Felesleges alsó szerelvényen átmenő gerinc: '+id);});
    ET.pairs(h).forEach(function(pair){
      if(pair.switches.length!==1||!pair.lamps.length)return;
      var sw=pair.switches[0];
      if(o.rooms&&!pair.lamps.some(function(f){return o.rooms.indexOf(f.room)>=0;}))return;
      if(!pair.lamps.every(function(l){return ET.routingLightPath(a.plan,sw,l,R);}))errors.push('Nem követhető a kapcsolt ér a lámpáig: '+ET.roomLabel(h.rooms,h.rooms.find(function(r){return r.id===sw.room;})));
    });
    ET.zoneIssues(h,lay).forEach(function(z){if(fresh[z.pipe])errors.push(z.text);});
    // Ismert terhelés vagy a meglévő beállítások alapján ellentmondó védelem ne nyerhessen.
    R.list.forEach(function(c){
      if(!c.fits.some(function(id){var f=ET.fittingById(h,id);return f&&(!o.rooms||o.rooms.indexOf(f.room)>=0);}))return;
      var d=c.dev, cs=Number(d.circuit.cs), In=Number(d.params.In), I=ET.currentOf(d), iz=ET.IZ[cs], max=(settings.rules.maxMcb||{})[cs];
      if(!iz||!Number.isFinite(In)||In<=0||In>iz[ET.is3P(d)?1:0]||max&&In>Number(max)||I>In)errors.push('A meglévő méretezési táblázat szerint ellenőrizendő áramkör: '+c.name);
      if(c.run!==null){
        var device=ET.util.clone(d);device.circuit.length=ET.circuitRun(a.plan,c.id,R);
        var drop=ET.vdrop(device), type=ET.CIRCUIT_TYPES[d.circuit.ctype]||{}, lim=type.light?settings.rules.vdropLight:settings.rules.vdropOther;
        if(drop!==null&&lim>0&&drop>lim)errors.push('Feszültségesés a beállított határ felett: '+c.name);
      }
    });
    ET.fittings(h).filter(function(f){return f.kind==='doboz';}).forEach(function(f){
      ET.boxView(a.plan,f.id,R).joins.forEach(function(j){
        if(new Set(j.ends.map(function(x){return x.circuit;})).size>1||j.issues.some(function(e){return e.level==='error';}))errors.push('Ellentmondó kötés: '+f.id);
      });
    });

    // A jelenlegi program táblázatából nem igazolható gyártói belső átmérő,
    // szigetelés, szerelési mód, csoportosítási korrekció vagy hurokimpedancia.
    return {errors:errors, grouped:warnings, electricalVerified:false};
  }
  ET.optimizeHome = function(p,o,settings) {
    o=Object.assign({},o,{under:false,door:0,star:true,via:'fal',light:'fal',pass:false,upperOnly:true,upperTrunk:true,ring:true,roomCircuits:true,below:[400,500,600].includes(Number(o.below))?Number(o.below):[400,500,600].includes(p.home.below)?p.home.below:500}); // kézi szerelvények helyét ne változtassa
    if(!o.wires) return ET.autoHome(p,o,settings);
    var opts=[{name:'Felső gerinc, leágazási pontok',patch:{chain:'doboz',fork:'doboz'}},{name:'Felső gerinc, optimalizált dobozok',patch:{fork:'doboz',chain:'kulon'}},{name:'Felső gerinc, egy doboz szobánként',patch:{fork:'kulon',chain:'kulon'}},{name:'Külön felső csövek',patch:{ring:false,join:false,chain:false}}];
    // Kézzel megadott dobozszám mellett csak az explicit változat vizsgálható.
    if(o.count && Object.keys(o.count).length) opts=opts.slice(0,1);
    else opts=opts.concat([{name:'Közös fizikai főgerinc (50 mm-ig)',patch:{physicalTrunk:true,trunkLimit:50,join:true}},{name:'Közös fizikai főgerinc (40 mm-ig)',patch:{physicalTrunk:true,trunkLimit:40,join:true}},{name:'Közös főgerinc, súlyozott elágazás',patch:{physicalTrunk:true,trunkLimit:50,trunkSkip:1500,join:true}},{name:'Közös főgerinc, ritkább dobozok',patch:{physicalTrunk:true,trunkLimit:50,trunkSkip:3000,join:true}},{name:'Közös főgerinc, köztes változat',patch:{physicalTrunk:true,trunkLimit:50,trunkSkip:2500,join:true}}]);
    // Csőméret-választást átveszi, a kiválasztott felületet nem módosítja.
    var candidates=opts.map(function(v){
      var a=ET.autoHome(p,Object.assign({},o,v.patch),settings), check=audit(p,a,o,settings);
      if(v.patch.physicalTrunk && a.res.spines.concat(a.res.branches).some(function(id){var c=a.plan.home.pipes.find(function(x){return x.id===id;});return c&&c.size>(o.branch||v.patch.trunkLimit);}))check.errors.push('A megengedett csőméretet meghaladja.');
      return {name:v.name,result:a,metrics:ET.routingMetrics(a.plan),audit:check};
    });
    var valid=candidates.filter(function(c){return !c.audit.errors.length;}), scale={};
    Object.keys(WEIGHTS).forEach(function(k){scale[k]=Math.max(1,candidates[0].metrics[k]);});
    candidates.forEach(function(c){c.score=ET.routingScore(c.metrics,scale);});
    valid.sort(function(a,b){return a.score-b.score;});
    var best=valid[0], result=best ? best.result : candidates[0].result;
    result.optimization={selected:best?best.name:null,blocked:!best,electricalVerified:false,grouped:best?best.audit.grouped.length:0,alternatives:candidates.map(function(c){return {name:c.name,metrics:c.metrics,score:c.score,errors:c.audit.errors};})};
    if(!best){result.any=false;result.res.notes.unshift({level:'error',text:'Optimalizálás: nincs hiánytalan, geometriailag és csőkapacitás szerint ellenőrzött változat. A tervet nem módosítjuk.'});}
    else { if(result.any) result.plan.home.routingReview = 'pending'; result.res.notes.push({level:'warn',text:'A kivitelezési javaslat nem méretezett kiviteli terv: gyártói adatok, csoportosítás, terhelhetőség, feszültségesés, védelem és behúzhatóság szakmai ellenőrzése szükséges.'}); }
    return result;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
