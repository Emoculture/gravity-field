// Local-only Playwright browser benchmark. Point GF_ROOT at an archived revision
// to compare it to HEAD without changing either checkout. No simulated clock.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium }=createRequire(import.meta.url)('playwright');
const root=resolve(process.env.GF_ROOT || fileURLToPath(new URL('../',import.meta.url)));
const origin='http://127.0.0.1:4173';
const runs=Number(process.env.GF_RUNS || 1);
const duration=Number(process.env.GF_MS || 5000);
assert.ok(runs>=1 && Number.isInteger(runs) && duration>=3500);
const args=process.env.GF_HARDWARE ? [] : process.env.GF_ANGLE
  ? ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
  : ['--disable-gpu','--enable-unsafe-swiftshader','--enable-webgl'];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args});
const result={chromium:browser.version(),duration,runs,args,results:[]};

function observe() {
  const request=window.requestAnimationFrame.bind(window);
  const callbacks=new Map();
  const data=window.bench={driver:'unknown',draws:0,callbacks,request};
  // Aggregate app callback CPU-side wall time per animation timestamp, not
  // elapsed time waiting for the next frame. Excludes harness driver callback.
  window.requestAnimationFrame=fn=>request(t=>{
    const a=performance.now();
    try {return fn(t);}
    finally {callbacks.set(t,(callbacks.get(t)??0)+(performance.now()-a));}
  });
  const get=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(name,...args) {
    const gl=get.call(this,name,...args);
    if(name==='webgl2'&&gl&&data.driver==='unknown'){
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      data.driver=gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);
    }
    return gl;
  };
  if(!window.WebGL2RenderingContext)return;
  for(const name of ['drawArrays','drawElements','drawArraysInstanced']){
    const fn=WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name]=function(...args){
      data.draws++; return fn.apply(this,args);
    };
  }
}
async function workload({quality,touch,duration}) {
  const app=await import('/desktop/desktop.js');
  const {engine,windows,notifications}=app;
  const $=s=>document.querySelector(s);
  const now=()=>performance.now();
  const next=()=>new Promise(resolve=>bench.request(resolve));
  const q=$('#quality'); q.value=quality;q.dispatchEvent(new Event('change'));
  windows.show('journal');windows.show('settings');windows.show('mixer');
  const title=$('[data-gravity-window=mixer] [data-gravity-title]');
  const mix=()=>windows.snapshot().find(w=>w.id==='mixer').rect;
  const pointer=(type,x,y)=>title.dispatchEvent(new PointerEvent(type,{
    bubbles:true,cancelable:true,pointerType:touch?'touch':'mouse',pointerId:17,
    isPrimary:true,buttons:type==='pointerup'?0:1,button:0,clientX:x,clientY:y
  }));
  const items=['ferrofluid','elastic-gel','glass'];
  const samples=[], frames=[], modes=new Set();
  const submit=engine.renderer.render.bind(engine.renderer);
  engine.renderer.render=(frame)=>{
    const start=now(),ok=submit(frame),end=now();
    if(ok){
      modes.add(engine.renderer.mode);
      frames.push({end,submit:end-start,quality:frame.quality,pixels:engine.renderer.stats.pixels,
        visible:engine.renderer.stats.shapes,omitted:engine.renderer.stats.omitted});
    }
    return ok;
  };
  $('#switch').click();
  const warm=now();
  do{await next();}while(now()-warm<1250 || (frames.length<3 && now()-warm<12000));
  if(frames.length<3)throw new Error('No sustained rendering during warm-up');
  const box=title.getBoundingClientRect();
  const x=box.x+box.width*.25,y=box.y+box.height*.5;
  pointer('pointerdown',x,y);
  const raised=$('[data-gravity-window=mixer]').dataset.gravityWindowHeld==='true';
  frames.length=0;bench.callbacks.clear();
  const start=now(),draw0=bench.draws,initial=engine.stats.frames;
  let step=0;
  do{
    const t=await next(),elapsed=now()-start;
    const pos=elapsed/duration;
    while(step<items.length && pos>=step/3){
      const id=items[step++];
      $('#'+id).click();
      notifications.push('Motion test '+step,{title:id,duration:15000});
    }
    const a=pos*Math.PI*4;
    pointer('pointermove',x+Math.sin(a)*(touch?34:88),y+Math.sin(.75*a)*64);
    const r=mix();
    samples.push({t,x:r.x,y:r.y});
  }while(now()-start<duration);
  const stop=now(),draws=bench.draws-draw0,engineFrames=engine.stats.frames-initial;
  const kept=frames.slice(),modesUsed=[...modes];
  const callbacks=[...bench.callbacks].filter(([t])=>t>=samples[0].t && t<samples.at(-1).t);
  const surfaces=document.querySelectorAll('[data-gravity-window]:not([hidden])').length;
  const toasts=document.querySelectorAll('.gf-notice').length;
  const repeat=$('#switch').getAttribute('aria-checked');
  pointer('pointerup',x,y);
  const output={driver:bench.driver,dpr:devicePixelRatio,touch:navigator.maxTouchPoints,
    duration:stop-start,quality,frames:kept.map(f=>({...f,end:f.end-start})),
    samples,callbacks,draws,engineFrames,raised,surfaces,toasts,repeat,materials:step,modes:modesUsed};
  app.destroy();
  return output;
}
const range=xs=>Math.max(...xs)-Math.min(...xs);
const fix=n=>Number(n.toFixed(2));
const p95=xs=>fix(xs.toSorted((a,b)=>a-b)[Math.ceil(.95*xs.length)-1]);
function summarize(data) {
  const {frames,callbacks,samples}=data;
  return {quality:data.quality,seconds:fix(data.duration/1000),
    submissions:frames.length,fps:fix(frames.length*1000/data.duration),
    interval95:p95(frames.slice(1).map((f,i)=>f.end-frames[i].end)),
    submit95:p95(frames.map(f=>f.submit)),rafWork95:p95(callbacks.map(([,ms])=>ms)),
    effective:[...new Set(frames.map(f=>f.quality))],draws:data.draws,
    pixels:[Math.min(...frames.map(f=>f.pixels)),Math.max(...frames.map(f=>f.pixels))],
    shapes:[Math.min(...frames.map(f=>f.visible)),Math.max(...frames.map(f=>f.visible))],
    maxOmitted:Math.max(...frames.map(f=>f.omitted)),travel:fix(range(samples.map(s=>s.y))),
    frames:data.engineFrames};
}
async function serve(page) {
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin&&url.pathname==='/clock')return route.fulfill({contentType:'text/html',
        body:'<!doctype html><main style="width:64px;height:48px"><div style="width:44px;height:24px"></div></main>'});
      const file=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
      const contentType={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2'}[extname(file)];
      if(url.origin!==origin||!file.startsWith(root+sep)||!contentType)return route.abort();
      return route.fulfill({path:file,contentType});
    });
}
async function trial(width,height,quality) {
  const touch=width<500;
  const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,
    colorScheme:'dark',reducedMotion:'no-preference'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  try {
    await serve(page);
    await page.addInitScript(observe);
    await page.goto(origin+'/desktop/');
    await page.waitForSelector('#desktop[data-gf-renderer=webgl2]');
    const data=await page.evaluate(workload,{touch,quality,duration});
    assert.deepEqual(errors,[]);
    const stats={width,height,...summarize(data)};
    console.log(JSON.stringify(stats));
    result.results.push({stats,data});
    if(process.env.GF_OUT)await writeFile(process.env.GF_OUT,JSON.stringify(result,null,2));
    assert.deepEqual(data.modes,['webgl2']);
    assert.ok(data.raised && stats.travel>1,'generator drag must move');
    assert.equal(data.surfaces,3); assert.equal(data.toasts,3);
    assert.equal(data.materials,3); assert.equal(data.repeat,'true');
    assert.equal(Boolean(data.touch),touch); assert.equal(data.dpr,1);
    assert.equal(stats.maxOmitted,0);
    assert.ok(data.draws>0 && data.frames.length>1);
    if(quality!=='auto')assert.deepEqual(stats.effective,[quality]);
  } finally {await page.context().close();}
}
// Exercise diagnostics in separate contexts; never include HUD smoke timing
// in the before/after workload. Check an idle scene with the panel open.
async function diagnostics(width,height){
  const touch=width<500;
  const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try {
    await serve(page);
    await page.addInitScript(observe);
    await page.addInitScript(()=>{
      const proto=WebGL2RenderingContext.prototype;
      const create=proto.createQuery,release=proto.deleteQuery;
      const queries=window.queries={created:0,alive:new Set()};
      proto.createQuery=function(){
        const q=create.call(this);if(q){queries.created++;queries.alive.add(q);}return q;
      };
      proto.deleteQuery=function(q){queries.alive.delete(q);return release.call(this,q);};
    });
    await page.goto(origin+'/desktop/');
    await page.waitForSelector('#desktop[data-gf-renderer=webgl2]');
    await page.evaluate(async()=>{
      window.app=await import('/desktop/desktop.js');
      app.engine.setAudioLevel(.38);
    });
    if(touch)await page.tap('#metrics');
    else await page.press('#metrics','Enter');
    await page.waitForSelector('#diagnostics');
    await page.waitForFunction(()=>['fps','frame','p95','cpu','visible','scale','draws'].every(id=>
      /^\d/.test(document.getElementById('diag-'+id).textContent)) && app.engine.stats.active);
    const hud=await page.evaluate(()=>{
      const r=document.querySelector('#diagnostics').getBoundingClientRect();
      return {fit:r.left>=0 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1,
        fields:Object.fromEntries([...document.querySelectorAll('#diagnostics [id^="diag-"]')].map(e=>[e.id,e.textContent]))};
    });
    assert.ok(hud.fit,JSON.stringify(hud));
    assert.match(hud.fields['diag-renderer'],/WebGL2/);
    assert.ok(Number(hud.fields['diag-fps'])>0);
    assert.ok(Number(hud.fields['diag-draws'])>0);
    if(await page.evaluate(()=>app.engine.renderer.stats.gpuTimer)){
      await page.waitForFunction(()=>app.engine.renderer.stats.gpuSamples>0&&
        document.querySelector('#diag-gpu').textContent!=='N/A');
    }else assert.equal(hud.fields['diag-gpu'],'N/A');
    await page.evaluate(()=>app.engine.setAudioLevel(0));
    await page.waitForFunction(()=>!app.engine.stats.active && document.querySelector('#diag-fps').textContent==='0');
    // Wait for any trailing control optics scheduled just before engine rest.
    await page.waitForTimeout(500);
    const idle=await page.evaluate(async()=>{
      const f=app.engine.stats.frames,d=bench.draws;
      await new Promise(r=>setTimeout(r,700));
      return {frames:app.engine.stats.frames-f,draws:bench.draws-d};
    });
    assert.deepEqual(idle,{frames:0,draws:0});
    if(touch)await page.tap('#diagnostics-close');
    else await page.keyboard.press('Escape');
    await page.waitForSelector('#diagnostics',{state:'hidden'});
    assert.equal(await page.getAttribute('#metrics','aria-expanded'),'false');
    const queries=await page.evaluate(()=>{
      const {gpuTimer,gpuSamples}=app.engine.renderer.stats;
      app.destroy();
      return {gpuTimer,gpuSamples,created:window.queries.created,alive:window.queries.alive.size};
    });
    assert.equal(queries.alive,0);
    if(queries.gpuTimer)assert.ok(queries.created>0);
    assert.deepEqual(errors,[]);
    console.log('Diagnostics',width,hud.fields,'idle',idle,queries);
    return {width,height,...hud,idle,queries};
  } finally {await page.context().close();}
}
// Separate deterministic integration probe. These are timestamps, NOT
// physical monitor refresh rates, wall-clock throughput or GPU timing.
async function synthetic() {
  const page=await browser.newPage({reducedMotion:'no-preference'});
  try {
    await serve(page);await page.goto(origin+'/clock');
    const rows=await page.evaluate(async()=>{
      const {MaterialEngine}=await import('/lib/engine.js');
      const {createMotion}=await import('/lib/motion.js');
      const root=document.querySelector('main');
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(name,...args){
        return name.includes('webgl')?null:get.call(this,name,...args);
      };
      let serial=0;
      const queue=new Map(),rows=[];
      window.requestAnimationFrame=fn=>{queue.set(++serial,fn);return serial;};
      window.cancelAnimationFrame=key=>queue.delete(key);
      for(const hz of [60,90,120,144]) {
        const row={hz,queue:0};
        for(const quality of ['ultra','balanced','auto','eco','static']){
          const engine=new MaterialEngine({root,quality});
          engine.attach(root.querySelector('div'));
          engine.setAudioLevel(.38);
          let events=0;
          const motion=createMotion(()=>events++,{quality:'full'});
          for(let t=0;t<hz;t++){
            row.queue=Math.max(row.queue,queue.size);
            const batch=[...queue.values()];queue.clear();
            batch.forEach(fn=>fn(1000+t*1000/hz));
          }
          row[quality]=engine.stats.frames;
          row.motion=events;
          motion.destroy();engine.destroy();
          if(queue.size)throw new Error('Pending callback after teardown');
        }
        rows.push(row);
      }
      return rows;
    });
    console.log('Synthetic timestamps, not display FPS',rows);
    if(existsSync(resolve(root,'lib/frame-clock.js')))for(const row of rows){
      for(const key of ['motion','ultra','balanced','auto'])assert.equal(row[key],row.hz,key+' at '+row.hz);
      assert.equal(row.queue,1);
      assert.equal(row.static,1);
      assert.ok(Math.abs(row.eco-30)<=1,'Eco at '+row.hz+' Hz');
    }
    return rows;
  } finally {await page.context().close();}
}
try {
  console.log('Chromium',result.chromium);
  if(!process.env.GF_ONLY_CLOCK && !process.env.GF_ONLY_HUD)for(let i=0;i<runs;i++){
    for(const [w,h] of [[1024,690],[390,844]]){
      for(const q of ['balanced','auto'])await trial(w,h,q);
    }
  }
  if(result.results.length)console.log(result.results[0].data.driver);
  if(!process.env.GF_ONLY_HUD)result.synthetic=await synthetic();
  if(!process.env.GF_ONLY_CLOCK && existsSync(resolve(root,'lib/frame-clock.js'))) {
    result.hud=[await diagnostics(1024,690),await diagnostics(390,844)];
  }
  if(process.env.GF_OUT)await writeFile(process.env.GF_OUT,JSON.stringify(result,null,2));
} finally {await browser.close();}
