// v58 ellenőrzött kötési művelet és egyedi érvég-követés
const assert = require('assert');
['data', 'core', 'home-data', 'home', 'home-zone', 'home-draw', 'home-pipe', 'home-split', 'home-circuit', 'home-wire', 'home-measure', 'home-bom', 'home-box', 'home-lanes', 'home-same', 'home-pair', 'home-pull', 'home-info', 'home-sample', 'home-scan', 'home-plan', 'board-wire', 'board-diff', 'home-route', 'home-night', 'doc-full', 'home-star', 'home-ring', 'home-auto'].forEach(f => require('../js/' + f + '.js'));
const ET = globalThis.ET, S = ET.mergeSettings(null), copy = o => JSON.parse(JSON.stringify(o));
const f = (id, kind, at) => ({ id, kind, room: 'r', name: '', circuit: null, on: 'fal', wall: 'w0', at, height: kind === 'doboz' ? 2300 : 300, ...(kind === 'dugalj' ? {count:1} : {}) });
function setup() {
  const p = ET.newProject(S, ET.TEMPLATES[0]), c = ET.circuits(p).map(x => x.dev);
  c[0].circuit.cs = c[1].circuit.cs = 1.5;
  p.home = { rooms: [{id:'r',name:'Szoba',height:2700,level:0,at:{x:0,y:0,rot:0},walls:[9000,4000,9000,4000].map((len,i)=>({id:'w'+i,len,turn:'jobb'})),openings:[]}],
    fittings:[f('e','eloszto',200),f('b','doboz',2000),f('d1','dugalj',4000),f('d2','dugalj',6000),f('d3','dugalj',8000)],
    pipes:[['pe','e','b'],['p1','b','d1'],['p2','b','d2'],['p3','b','d3']].map(([id,a,b])=>({id,a,b,runs:[{on:'fal',pts:[]}]})) };
  ET.assignCircuit(p,['d1','d2'],c[0].id); ET.assignCircuit(p,['d3'],c[1].id);
  return {p,c,box:()=>ET.fittingById(p.home,'b'), E:(pipe,i,r)=>pipe+'|'+c[i].id+'.'+r, trace:(pipe,i,r)=>ET.traceBoxWire(p,pipe,c[i].id+'.'+r)};
}
{
  const {p,c,E,box,trace} = setup(); ['pe','p1','p2','p3'].forEach(id=>ET.takeOffer(p,id));
  const before=copy(p); // both automatically expanded groups must be rejected atomically
  [['p1',0,'L','p2',0,'N'],['p1',0,'L','p3',1,'PE'],['p1',0,'N','p2',0,'PE'],['p1',0,'N','p3',1,'N'],['p1',0,'PE','p3',1,'PE']].forEach(([a,i,r,b,j,s])=>{
    const A=E(a,i,r),B=E(b,j,s); assert(!ET.boxJoinCheck(p,'b',A,B).ok); assert(!ET.joinEnds(p,'b',A,B)); assert.deepStrictEqual(p,before);
  });
  assert(!ET.joinEnds(p,'b',E('p1',0,'N'),'missing|x')); assert.deepStrictEqual(p,before);
  assert(ET.joinEnds(p,'b',E('p1',0,'N'),E('p2',0,'N'))); assert.strictEqual(box().joins[0].length,3);
  const safe=copy(p); assert(!ET.nameBoxCore(p,E('p1',0,'N'),'PE')); assert.deepStrictEqual(p,safe);
  let t=trace('p1',0,'N'); assert.deepStrictEqual(t.segments.map(s=>s.pipe).sort(),['p1','p2','pe']); assert(t.segments.every(s=>!s.proposed && s.role==='N' && s.circuit===c[0].id)); assert(t.transitions.every(e=>e.kind==='explicit'&&!e.proposed)); assert(!t.issues.length);
  assert(ET.splitCore(p,'b',E('p1',0,'N'))); t=trace('p1',0,'N'); assert.deepStrictEqual(t.segments.map(s=>s.pipe),['p1']);
  console.log('✓ tiltás atomi; rögzített kötés; szerepvédelem; bontás megszakítja a követést');
}
{
  const {p,c,E,trace} = setup(); const before=copy(p);
  let t=trace('p1',0,'L'); assert.deepStrictEqual(t.segments.map(s=>s.pipe).sort(),['p1','p2','pe']); assert(t.segments.every(s=>s.proposed && s.guess)); assert(t.transitions.every(e=>e.proposed&&e.kind==='automatic')); assert.deepStrictEqual(p,before);
  ['pe','p1','p2','p3'].forEach(id=>ET.takeOffer(p,id)); t=trace('p1',0,'L'); assert(t.segments.every(s=>!s.guess)); assert(t.segments.find(s=>s.pipe==='p1').proposed===false); assert(t.segments.find(s=>s.pipe==='p2').proposed===true);
  ET.joinCores(p.home,'b',E('p1',0,'L'),E('p3',1,'N')); // legacy or imported invalid connection
  t=trace('p1',0,'L'); assert.deepStrictEqual(t.segments.map(s=>s.pipe),['p1']); assert(t.issues.some(e=>e.code==='electrical-conflict')); assert(ET.boxView(p,'b').joins[0].safetyIssues.length);
  assert.deepStrictEqual(ET.traceBoxWire(p,'p1','no-such-core').segments,[]);
  console.log('✓ javaslat ≠ rögzített; örökölt hibás kötésen nincs átjárás; ismeretlen ér');
}
{
  const {p,c,trace,E}=setup(); ET.assignCircuit(p,['d2'],null);
  assert(ET.pullWire(p,['e','d1'],c[0].id).ok); assert(ET.pullWire(p,['e','d3'],c[1].id).ok);
  let t=trace('p1',0,'PE'); assert.deepStrictEqual(t.segments.map(s=>s.pipe).sort(),['p1','pe']); assert(t.segments.every(s=>!s.proposed)); assert(t.transitions.every(e=>!e.proposed&&e.kind==='through')); assert(!ET.nameBoxCore(p,E('p1',0,'PE'),'L'));
  const saved=ET.normalize(copy(p),S); assert.deepStrictEqual(ET.traceBoxWire(saved,'p1',c[0].id+'.PE'),t);
  console.log('✓ valódi húzott átmenő ér; külön kör; mentés/visszatöltés stabil');
}
