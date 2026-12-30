// Reproducible synthetic native Wirelumo reference; no construction design.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
['data','core','home-data','home','home-zone','home-draw','home-pipe','home-split','home-circuit','home-wire','home-measure','home-bom','home-box','home-lanes','home-same','home-pair','home-pull','home-info','home-sample','home-scan','home-plan','board-wire','board-diff','home-route','home-night','doc-full','home-star','home-ring','home-auto','home-speech','home3d-tube','home3d','home3d-room','home3d-route','home3d-edit'].forEach(f=>require('../../js/'+f+'.js'));
const ET = globalThis.ET, S=ET.mergeSettings(null);
const p=ET.newProject(S,ET.NEW_PLAN); ET.switchSupply(p,'3F',S); p.meta.mainFuse=32;
p.id='vill-bim-001'; p.meta.customer='VILL-BIM-001 · 130 m² téglaház — demonstráció'; p.meta.address='Fiktív, nem valós telek';
p.meta.note='SZINTETIKUS MINTA — NEM KIVITELEZÉSI TERV. A 130 m² belső nettó területhez külön 24 m² garázs tartozik. A helyiségek, falvastagságok, szerelvénypozíciók fiktívek; a magasságok bemutató koordináták. A készülékek gyártói adatai, hálózati rendszer, impedancia, zárlati áram, környezeti és szerelési mód, terhelési profil, kábel/vezeték méretezése és védelem nincs igazolva. A program könyvtári körértékei mintaszámításhoz szolgálnak, nem ajánlások. Kültéri pontok a külső határoló fal belső felületén jelölve, a kivezetés nincs megtervezve. A nyomvonal és BOM részeredmény; szakági ellenőrzés szükséges.';
p.reference={id:p.id,synthetic:true,constructionApproved:false,wallMaterial:'tégla',interiorAreaM2:130,garageAreaM2:24,plannedCircuits:30,technicalInputs:{earthingSystem:null,faultLoopImpedance:null,prospectiveShortCircuitCurrent:null,installationMethod:null,ambientTemperature:null,applianceRatedWatts:null,diversityFactor:null,protectiveDeviceSelection:null,externalPenetration:null},geometryOnlyHeights:true};
const rooms=[], home=p.home={rooms,links:[],thick:100,fittings:[],zones:[],heights:{dugalj:300,kapcsolo:1100,eloszto:1500}};
const rm=(id,name,x,y,w,h)=>{const r={id,name,height:2700,level:0,at:{x,y,rot:0},walls:[w,h,w,h].map((len,i)=>({id:id+'-w'+i,len,turn:'jobb',material:'tégla'})),openings:[]};rooms.push(r);return r;};
const hall=rm('hall','Közlekedő',0,0,9000,1000), living=rm('living','Nappali',-6350,-3000,6250,8000), bed1=rm('bed1','Háló 1',0,-4100,3500,4000), bed2=rm('bed2','Háló 2',3600,-4100,2500,4000), bed3=rm('bed3','Háló 3',6200,-4100,2500,4000), kitchen=rm('kitchen','Konyha',0,1100,2500,4000), study=rm('study','Dolgozó',2600,1100,2500,4000), bath=rm('bath','Fürdő',5200,1100,2000,3500), wc=rm('wc','WC',7300,1100,1000,2000), utility=rm('utility','Háztartási helyiség',-6350,5100,2000,2500), pantry=rm('pantry','Kamra',-4250,5100,1500,2000), garage=rm('garage','Garázs',-12450,-3000,6000,4000);
let openingN=0, fittingN=0;
function hole(r,side,from,width,type='ajto') {const at=from-(side%2?r.at.y:r.at.x); const o={id:'opening-'+(++openingN),wall:r.walls[side].id,left:side<2?at:r.walls[side].len-at-width,type,width,height:2100};r.openings.push(o);return o;}
function door(r,side,other,from,width=800){const a=hole(r,side,from,width),b=hole(other,(side+2)%4,from,width);a.hinge='bal';a.swing='be';ET.linkDoors(home,a.id,b.id).thick=100;}
door(hall,3,living,50,900);door(hall,0,bed1,1300);door(hall,0,bed2,4300);door(hall,0,bed3,6900);door(hall,2,kitchen,800);door(hall,2,study,3400);door(hall,2,bath,5800);door(hall,2,wc,7400,750);door(living,2,utility,-5900);door(living,2,pantry,-3900);door(living,3,garage,-2000,900);
hole(garage,3,-2600,2800,'atjaro'); Object.assign(hole(hall,1,100,800),{hinge:'bal',swing:'ki'});
const groups=[];
function group(name,ctype='dugalj',three=false){const g={key:'K'+String(groups.length+1).padStart(2,'0'),name:'',ctype,three,fits:[]};g.name=g.key+' · '+name;groups.push(g);return g;}
function put(r,kind,props,g){const f=ET.newFitting(home,{kind,room:r.id,...props});assert(f);f.id='f-'+(++fittingN);home.fittings.push(f);if(g){g.room=g.room||r.id;g.fits.push(f.id);}return f;}
function wall(r,kind,side,at,g,other={}){return put(r,kind,{on:'fal',wall:r.walls[side].id,at,...other},g);}
let pair=0;
function light(r,g,side=1,at=500){const n=++pair;put(r,'lampa',{on:'mennyezet',x:r.walls[0].len/2,y:r.walls[1].len/2},g).pair=n;wall(r,'kapcsolo',side,at,g).pair=n;}
wall(hall,'eloszto',2,4750,null,{height:1500});
let g=group('Nappali világítás','vilagitas');light(living,g,0,600);
g=group('Hálók és dolgozó világítása','vilagitas');[bed1,bed2,bed3,study].forEach(r=>light(r,g));
g=group('Fürdő, WC, közlekedő és mellékhelyiségek világítása','vilagitas');[bath,wc,utility,pantry].forEach(r=>light(r,g,1,500));light(hall,g,0,400);
g=group('Garázs világítás','vilagitas');light(garage,g,0,500);
g=group('Kültéri világítás (homlokzati pont)','vilagitas');wall(living,'lampa',0,2000,g,{height:2100,name:'Kültéri lámpa – belső fali vetület'});wall(living,'kapcsolo',0,2300,g);
function sockets(name,r,side,positions){const g=group(name);positions.forEach(at=>wall(r,'dugalj',side,at,g));}
sockets('Nappali dugaljak A',living,0,[3000,5000]);sockets('Nappali dugaljak B',living,2,[2000,4500]);sockets('Háló 1 dugaljak',bed1,0,[700,2500]);sockets('Háló 2 dugaljak',bed2,0,[300,1700]);sockets('Háló 3 dugaljak',bed3,0,[300,1700]);sockets('Dolgozó dugaljak A',study,2,[500,1800]);sockets('Dolgozó dugaljak B',study,1,[1800,3200]);sockets('Konyhai munkapult A',kitchen,1,[900,1700]);sockets('Konyhai munkapult B',kitchen,3,[900,1700]);
function machine(name,r,kind,side,at,height,ctype='dugalj',three=false){const g=group(name,ctype,three);return wall(r,kind,side,at,g,{name,height});}
machine('Hűtő',kitchen,'dugalj',2,300,300);
machine('Mosogatógép',kitchen,'dugalj',2,800,300);
machine('Sütő',kitchen,'suto',2,1350,500);
machine('Főzőlap',kitchen,'fozolap3',2,1900,500,'tuzhely',true);
machine('Mosógép',utility,'dugalj',2,500,300);
machine('Szárítógép',utility,'dugalj',2,1400,300);
g=group('Fürdő dugaljak','furdo');wall(bath,'dugalj',1,2700,g);
g=group('Kamra és háztartási dugalj');wall(utility,'dugalj',1,1600,g);wall(pantry,'dugalj',2,500,g);
machine('Klíma 1',living,'klima',1,1800,2300,'klima');machine('Klíma 2',bed1,'klima',1,1500,2300,'klima');machine('Klíma 3',bed2,'klima',1,1500,2300,'klima');
machine('Hőszivattyú (háromfázisú bemutató kiállás)',utility,'kiallas3',3,1300,700,'egyeb',true);
sockets('Garázs dugaljak',garage,0,[1600,4200]);machine('CEE háromfázisú dugalj',garage,'kiallas3',2,1800,1100,'egyeb',true);machine('EV autótöltő kiállás',garage,'kiallas3',2,3900,1300,'ev',true);
g=group('Kültéri dugaljak (homlokzati pont)');wall(living,'dugalj',0,5400,g,{height:500,name:'Kültéri dugalj – belső fali vetület'});
home.zones.push({id:'zone-shower',kind:'zuhany',name:'Zuhany bemutató tiltott aljzati hely',room:bath.id,x:0,y:2300,w:1000,d:1000},{id:'zone-wc',kind:'wc',name:'WC bemutató tiltott aljzati hely',room:wc.id,x:200,y:1200,w:600,d:700});
assert.equal(groups.length,30);
const made=ET.addCircuits(p,groups,{},S); assert.equal(made.n,30,JSON.stringify(made));
ET.circuits(p).forEach(c=>{c.dev.circuit.power=null;c.dev.circuit.referenceRatedW=null;c.dev.circuit.referenceSizingApproved=false;});
const auto=ET.autoHome(p,{rooms:null,wires:true,star:true,ring:true,boxes:'szoba',under:false,pass:true,join:true,via:'aljzat',light:'fodem',way:'derek'},S);
const q=auto.plan, M=ET.homeMeasure(q);
// Confirm exactly one valid example junction; all other automatic matches are left as proposals.
const R=ET.homeCircuits(q);
const sampleBox=q.home.fittings.filter(f=>f.kind==='doboz').map(f=>({f,v:ET.boxView(q,f.id,R)})).find(({v})=>v.joins.some(j=>j.auto&&j.ends.length>=2&&j.ends[0].role==='N'&&!j.issues.length));
assert(sampleBox,'A demonstration junction must exist');
const j=sampleBox.v.joins.find(j=>j.auto&&j.ends.length>=2&&j.ends[0].role==='N'&&!j.issues.length);
sampleBox.f.joins=[j.ends.map(x=>x.end)];
sampleBox.f.name='Mintakötődoboz · egy rögzített N-kötés';
q.reference.demoBox={id:sampleBox.f.id,circuit:j.ends[0].circuit,confirmedEnds:j.ends.map(x=>x.end),synthetic:true};

q.reference.routeGeneration={source:'ET.autoHome',strategy:'ring/star/szoba/aljzat/fodem',notes:auto.res.notes,generatedBranches:auto.res.branches.length,generatedSpines:auto.res.spines.length};
fs.writeFileSync(path.join(__dirname,'vill-bim-001.json'),JSON.stringify(q,null,2)+'\n');
console.log({circuits:ET.circuits(q).length, fittings:q.home.fittings.length,pipes:(q.home.pipes||[]).length,notes:auto.res.notes,zoneIssues:ET.zoneIssues(q.home),measure:M.lacks,geometry:ET.homeLayout(q.home.rooms,q.home.links).rooms.map(r=>[r.room.id,r.shape.area]),route3d:ET.home3dHome(q.home).issues});
