// Az érkövetés rajza ugyanazt az ívet és a kötegek szétterítését használja, mint a 3D csőrajz.
const assert = require('assert');
['data', 'core', 'home-data', 'home', 'home-zone', 'home-draw', 'home-pipe', 'home-split', 'home-circuit', 'home-wire', 'home3d-tube', 'home3d'].forEach(f => require('../js/' + f + '.js'));
const ET = globalThis.ET;
const leg = (pipe, on, a, b) => ({ pipe, on, size: 20, from: { x: a[0], y: a[1], z: a[2] }, to: { x: b[0], y: b[1], z: b[2] } });
const pipes = [
  leg('a','aljzat',[0,0,-50],[3000,0,-50]),
  leg('a','aljzat',[3000,0,-50],[3000,2000,-50]),
  leg('b','aljzat',[0,0,-50],[3000,0,-50]),
  leg('c','fal',[3000,2000,0],[3000,2000,2500]),
  leg('d','aljzat',[1000,3000,-50],[3000,3000,-50])
];
const model = {pipes, lanes: ET.tubeLanes(pipes, [])};
const trace = {segments: [
  {pipe: 'a', core: 'L', proposed: false}, {pipe: 'b', core: 'L', guess: true},
  {pipe: 'c', core: 'L', proposed: true}, {pipe: 'c', core: 'L2', proposed: true},
  {pipe: 'no-geometry', core: 'L', proposed: false},
]};
const before = JSON.stringify([model, trace]);
const geom = ET.home3dTraceParts(model, trace);
assert.deepStrictEqual(geom.missing, ['no-geometry']);
assert.deepStrictEqual([...new Set(geom.parts.map(d => d.pipe))], ['a','b','c']);
assert(geom.parts.some(d => d.pipe === 'a' && d.a.v.some(Boolean)), 'a köteg szétterítése megmarad');
assert(geom.parts.filter(d => d.pipe === 'a').every(d => !d.proposed));
assert(geom.parts.filter(d => d.pipe === 'b' || d.pipe === 'c').every(d => d.proposed));
const orig = ET.tubePath(model.pipes, model.lanes);
assert.deepStrictEqual(geom.parts.map(({pipe, a, b}) => ({pipe, a, b})), orig.filter(d => pipes[d.i].pipe !== 'd').map(d => ({pipe: pipes[d.i].pipe, a: d.a, b: d.b})));
assert(ET.home3dTraceParts(model,{segments:[{pipe:'a',core:'L'}, {pipe:'a',core:'L2',proposed:true}]}).parts.every(d=>d.proposed), 'egyazon csőben a bizonytalan ér nem válik biztossá');
assert.deepStrictEqual(ET.home3dTraceParts(model, {segments:[]}), {parts:[],missing:[]});
const camera = ET.home3dCamera({ x0:0, y0:0, z0:-50, x1:4000, y1:4000, z1:3000 }, {yaw: .7, pit: .8, zoom: 1, pan: [0,0]}, 1000, 750);
const projection = ET.home3dTraceProjection(geom.parts, camera);
assert(projection.solid.startsWith('M'));
assert(projection.proposed.startsWith('M'));
assert(!/NaN|undefined/.test(projection.solid + projection.proposed));
assert.notStrictEqual(projection.solid, projection.proposed);
assert.deepStrictEqual(ET.home3dTraceProjection(geom.parts, camera, {aljzat:true, fal:true}), {solid:'', proposed:''});
assert.strictEqual(ET.home3dTraceProjection(geom.parts, camera, {aljzat:true}).solid, '');
assert.strictEqual(JSON.stringify([model,trace]), before, 'csak a rajz, nem a terv változott');
console.log('✓ v58 egyedi érkövetés: geometria, javaslat, hiányzó cső, szűrés, nem módosít');

// Valódi Chromium: referencia tervből cső kiválasztása, érlista, követés, kikapcsolás, nincs mentés.
// node -r <chromium launcher> tests/v58-trace.test.js --browser
if (process.argv.includes('--browser')) (async () => {
  const {chromium} = require('playwright'), {pathToFileURL} = require('url'), path = require('path');
  const browser = await chromium.launch();
  try {
    for (const [device, width, height, touch] of [['asztali',1280,800,false],['telefon',390,844,true]]) {
      const ctx = await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,reducedMotion:'reduce'});
      const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(pathToFileURL(path.join(__dirname,'../index.html')).href);
      const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button',{name:'Terv megnyitása fájlból'}).click()]);
      await picker.setFiles(path.join(__dirname,'fixtures/vill-bim-001.json'));
      await page.waitForSelector('.dev');
      await page.locator('.tabbar').getByRole('link',{name:'Lakás'}).click();
      if (await page.locator('[data-act="home3d"]').count()) await page.locator('[data-act="home3d"]').click();
      else await page.locator('.hm-bar [data-v="3d"]').click();
      await page.waitForFunction(() => !!Home3D.view());
      const before = await page.evaluate(() => JSON.parse(localStorage.getItem('et.p.'+location.hash.split('/')[2])).home);
      const target = await page.evaluate(() => {
        const v=Home3D.view(), canvas=document.querySelector('.h3-view canvas'), box=canvas.getBoundingClientRect(), p=JSON.parse(localStorage.getItem('et.p.'+location.hash.split('/')[2])), R=ET.homeCircuits(p), k=ET.tubeScale(v.camera);
        for(const [i,g] of v.model.pipes.entries()) {
          const c=p.home.pipes.find(x=>x.id===g.pipe);
          if(!ET.pipeCores(p,c,R).list.length) continue;
          const L=v.model.lanes[i];
          for(const s of [.5,.35,.65,.2,.8]) {
            const q=v.spot(...['x','y','z'].map((a,j)=>g.from[a]+s*(g.to[a]-g.from[a])+(L?L.p[j]+L.v[j]*k:0)));
            if(!q || q[0]<25||q[1]<25||q[0]>box.width-25||q[1]>box.height-65) continue;
            if(document.elementFromPoint(box.left+q[0],box.top+q[1])!==canvas) continue;
            const hit=ET.home3dPick(v.model,v.camera,q[0],q[1],{hidden:v.hidden});
            if(hit&&hit.kind==='cso'&&hit.id===g.pipe) return {xy:[box.left+q[0],box.top+q[1]], id:g.pipe};
          }
        } return null;
      });
      assert(target, 'a referenciaházban látható vezetékes cső');
      if(touch) await page.touchscreen.tap(...target.xy); else await page.mouse.click(...target.xy);
      const bar=page.locator('.h3-trace-bar'), select=bar.getByLabel('Követendő ér');
      await bar.waitFor({state:'visible'});
      assert(await select.locator('option').count()>1);
      await select.selectOption({index:1});
      await page.waitForFunction(()=>['.h3-traceSolid','.h3-traceProposed'].some(s=>document.querySelector(s).getAttribute('d')));
      assert(await bar.getByRole('status').textContent().then(t=>/cső · ér nyomvonala/.test(t)));
      await select.selectOption({index:0});
      await page.waitForFunction(()=>['.h3-traceSolid','.h3-traceProposed'].every(s=>!document.querySelector(s).getAttribute('d')));
      assert.deepStrictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('et.p.'+location.hash.split('/')[2])).home),before);
      assert.deepStrictEqual(errors,[]);
      console.log('✓ v58 referenciaház 3D érkövetés, '+device+': érlista, kiemelés, kikapcsolás, változatlan terv');
      await ctx.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
