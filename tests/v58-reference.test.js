// Synthetic end-to-end engine reference, not an electrical compliance assessment.
const assert=require('node:assert/strict');
['data','core','home-data','home','home-zone','home-draw','home-pipe','home-split','home-circuit','home-wire','home-measure','home-bom','home-box','home-lanes','home-same','home-pair','home-pull','home-info','home-sample','home-scan','home-plan','board-wire','board-diff','home-route','home-night','doc-full','home-star','home-ring','home-auto','home-speech','home3d-tube','home3d','home3d-room','home3d-route','home3d-edit'].forEach(f=>require('../js/'+f+'.js'));
const ET=globalThis.ET,S=ET.mergeSettings(null),fixture=require('./fixtures/vill-bim-001.json');
const copy=o=>JSON.parse(JSON.stringify(o));
const p=ET.normalize(copy(fixture),S), h=p.home, lay=ET.homeLayout(h.rooms,h.links), R=ET.homeCircuits(p), M=ET.homeMeasure(p), model=ET.home3dHome(h);
let n=0;
function t(name,f){f();console.log('✓ '+name);n++;}
const opt={rooms:null,wires:true,star:true,ring:true,boxes:'szoba',under:false,pass:true,join:true,via:'aljzat',light:'fodem',way:'derek'};
const sum=(arr,key)=>arr.reduce((s,x)=>s+x[key],0);
const eq=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' != '+b);
t('1. Native reference: 11 interior rooms, 130 m² + 24 m² garage, brick metadata',()=>{
  const rooms=lay.rooms.filter(x=>x.room.id!=='garage');
  assert.equal(rooms.length,11); assert.equal(sum(rooms.map(r=>r.shape),'area'),130e6);
  assert.equal(lay.rooms.find(x=>x.room.id==='garage').shape.area,24e6);
  assert.equal(h.links.length,11); assert(h.rooms.every(r=>r.walls.every(w=>w.material==='tégla')));
  assert.equal(p.reference.wallMaterial,'tégla'); assert.equal(p.reference.constructionApproved,false);
});
t('2. Supply and 30 named circuits, three split ACs and dedicated appliances represented',()=>{
  assert.equal(p.meta.supply,'3F'); assert.equal(p.meta.mainFuse,32);
  const circs=ET.circuits(p);assert.equal(circs.length,30);
  assert.equal(new Set(circs.map(c=>c.dev.circuit.name.slice(0,3))).size,30);
  assert.equal(h.fittings.filter(f=>f.kind==='klima').length,3);assert.equal(h.fittings.filter(f=>f.kind==='fozolap3').length,1);assert.equal(h.fittings.filter(f=>f.kind==='suto').length,1);
  for(const name of ['Hőszivattyú','CEE','EV autótöltő','Kültéri világítás','Kültéri dugalj']) assert(circs.some(c=>c.dev.circuit.name.includes(name)),name);
  assert(h.fittings.filter(f=>ET.needsCircuit(f)).every(f=>!!f.circuit));
});
t('3. Auto-generated routing covers every fitting and all paths have known lengths',()=>{
  assert.equal(h.pipes.length,68); assert(!p.reference.routeGeneration.notes.some(x=>x.level==='error'));assert(h.fittings.some(f=>f.kind==='doboz'));const box=ET.boxView(p,p.reference.demoBox.id,R);assert(box.joins.some(j=>!j.auto));assert(box.joins.some(j=>j.auto));
  assert.deepEqual([R.far,R.off],[[],[]]); assert.deepEqual(M.lacks,{len:[],size:[],wires:[]});
  assert(h.pipes.every(c=>ET.pipeShape(h,c,lay).issues.filter(e=>e.level==='error').length===0));
  assert(R.list.every(c=>c.run!==null));
});
t('4. Same model powers 2D shapes and 3D tube segments; segment endpoints finite',()=>{
  assert.equal(model.rooms.length,h.rooms.length);assert.equal(model.fittings.length,h.fittings.length);
  assert.equal(model.issues.filter(e=>e.level==='error').length,0);
  const ids=new Set(model.pipes.map(x=>x.pipe));
  h.pipes.forEach(c=>assert(ids.has(c.id),'missing 3D tube '+c.id));
  model.pipes.forEach(p=>{for(const k of ['x','y','z']){assert(Number.isFinite(p.from[k]));assert(Number.isFinite(p.to[k]));}});
});
t('5. Quantities derive from routing, measured length and exact conduit BOM rounding',()=>{
  eq(sum(M.rows,'raw'),sum(M.pipes,'raw')); eq(sum(M.rows,'len'),sum(M.pipes,'len'));
  eq(sum(M.rows.flatMap(r=>r.wires),'len'),sum(M.wires,'len'));
  for(const r of M.rows)eq(r.len,ET.withSpare(h,r.raw));
  const B=ET.homeBom(p);for(const x of M.pipes){const item=B.find(i=>i.name==='Gégecső '+x.size+' mm');assert(item);assert.equal(item.qty,ET.wholeMetres(x.len));}
  assert(ET.bom(p,S).items.length>0);
});
t('6. Forbidden shower and WC floor regions avoided; synthetic overlap triggers warning',()=>{
  assert.equal(h.zones.length,2);assert.deepEqual(ET.zoneIssues(h,lay),[]);
  const floor=ET.autoHome(ET.withoutPipes(p),{rooms:null,wires:true,star:true,via:'aljzat',light:'fodem',way:'derek'},S).plan;assert.deepEqual(ET.zoneIssues(floor.home),[]);const q=copy(floor.home), row=q.pipes.flatMap(c=>ET.pipeShape(q,c).legs.map(g=>({c,g}))).find(({g})=>g.on==='aljzat'&&Math.hypot(g.to.x-g.from.x,g.to.y-g.from.y)>300);
  assert(row); // add a synthetic obstacle centered on a real floor segment
  const {c,g}=row, mid={x:(g.from.x+g.to.x)/2,y:(g.from.y+g.to.y)/2};
  const at=ET.homeLayout(q.rooms,q.links).rooms.find(it=>ET.insideRoom(it.shape,mid.x-it.x,mid.y-it.y));
  assert(at);const loc=ET.roomPoint(at,mid);q.zones.push({id:'deliberate-hit',kind:'egyeb',room:at.room.id,name:'Teszt',x:loc.x-75,y:loc.y-75,w:150,d:150});
  assert(ET.zoneIssues(q).some(x=>x.zone==='deliberate-hit'&&x.pipe===c.id));
});
t('7. Manual sizing and edited path metadata persist on regeneration',()=>{
  const q=copy(p),c=q.home.pipes[0]; const size=c.size===20?25:20;
  assert(ET.setPipeSize(q.home,[c.id],size)); c.referenceManual=true;
  const before=copy(c),original=copy(q),a=ET.autoHome(q,opt,S);
  assert.deepEqual(q,original);assert.deepEqual(a.plan.home.pipes.find(x=>x.id===c.id),before);
});
t('8. Native project round-trip preserves geometry, circuits, unknowns and reference data',()=>{
  assert.deepEqual(p.home,fixture.home); assert.deepEqual(ET.normalize(copy(p),S).home,p.home);
  assert.deepEqual(ET.normalize(copy(p),S).reference,p.reference);
  assert.equal(ET.circuits(p).length,30);
  assert(Object.values(p.reference.technicalInputs).every(x=>x===null));
  assert(ET.circuits(p).every(c=>c.dev.circuit.power===null&&c.dev.circuit.referenceRatedW===null));
});
t('9. Circuit phases assigned, four three-phase loads; phase-load arithmetic tested only on synthetic powers',()=>{
  const d=ET.circuits(p).map(c=>c.dev);assert.equal(d.filter(x=>ET.is3P(x)).length,4);
  assert(d.filter(x=>ET.is3P(x)).every(x=>x.circuit.phase==='3F'));assert(d.filter(x=>!ET.is3P(x)).every(x=>['L1','L2','L3'].includes(x.circuit.phase)));
  assert(h.fittings.every(f=>!ET.phaseNote(p,f)));
  const q=copy(p);q.meta.simultaneity=1;ET.circuits(q).forEach(c=>{c.dev.circuit.power=1;});
  const expected={L1:0,L2:0,L3:0};ET.circuits(q).forEach(c=>{const x=c.dev,I=ET.currentOf(x);if(ET.is3P(x))Object.keys(expected).forEach(k=>expected[k]+=I);else expected[x.circuit.phase]+=I;});
  const measured=ET.phaseLoads(q);Object.keys(expected).forEach(k=>eq(measured[k],expected[k]));
});
t('10. Full documentation contains 2D plan, route, 30 circuits, BOM, open protection and power warnings',()=>{
  const D=ET.fullDoc(p,S),part=id=>D.parts.find(x=>x.id===id);
  assert(part('fedlap').data.rows.some(x=>String(x[1]).includes('NEM KIVITELEZÉSI TERV')));
  assert.equal(Object.keys(part('alaprajz').data.levels[0].rooms).length,12);
  assert.equal(part('nyomvonal').data.levels[0].pipes.length,h.pipes.length);assert.equal(part('korok').data.rows.length,30);
  assert(part('korok').data.rows.every(r=>r.power===null)); assert(part('anyag').data.items.length>0);
  const warn=JSON.stringify(part('ellenorzes').data);assert(warn.includes('teljesítménye nincs megadva'));assert(warn.includes('FI-védelem'));assert(D.claim.includes('szakmai ellenőrzés'));
});
t('11. Regeneration idempotent with no new or modified routes on complete native reference',()=>{
  const a=ET.autoHome(p,opt,S);assert.equal(a.any,false);assert.deepEqual(a.plan.home,p.home);
});
console.log(n+' reference checks passed (not professional approval).');
