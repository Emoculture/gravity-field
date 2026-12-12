import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {existsSync,writeFileSync} from 'node:fs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
const origin='https://studio.example';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
  args:['--disable-gpu-compositing','--disable-gpu-rasterization','--disable-partial-raster','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const content={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.svg':'image/svg+xml','.json':'application/json'};
async function fixture(width,height){
  const p=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600});
  p.setDefaultTimeout(12000);
  const errors=[];p.on('pageerror',e=>errors.push(String(e)));
  await p.addInitScript(()=>{
    const live=new Set();
    for(const kind of ['Texture','Program','Shader','Buffer','VertexArray','Query']){
      const cl=WebGL2RenderingContext.prototype,make=cl['create'+kind],free=cl['delete'+kind];
      if(!make||!free)continue;
      cl['create'+kind]=function(...args){const result=make.apply(this,args);if(result)live.add(result);return result;};
      cl['delete'+kind]=function(value){live.delete(value);return free.call(this,value);};
    }
    window.gravityTestResources=()=>live.size;
  });
  await p.route('**/*',r=>{
    const u=new URL(r.request().url()),path=resolve(root,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));
    return u.origin===origin&&path.startsWith(root+sep)&&content[extname(path)]&&existsSync(path)?
      r.fulfill({path,contentType:content[extname(path)]}):r.abort();
  });
  await p.goto(origin+'/studio/');
  await p.waitForSelector('main.studio-native[data-gf-renderer=webgl2]');
  return {p,errors};
}
try{
  const {p,errors}=await fixture(1280,850);
  await p.waitForSelector('#studio-library[data-gf-drawn]');
  assert.equal(await p.locator('#stage').getAttribute('data-gf-renderer'),'webgl2');
  assert.equal(await p.locator('main main').count(),0);
  assert.ok(await p.locator('.gm-thumb').count()>10);
  assert.equal(await p.locator('#studio-tabs .gm-indicator').count(),1);
  await p.locator('#studio-library .panel-grip').press('ArrowRight');
  assert.match(await p.locator('main').getAttribute('style'),/--studio-left:/);
  await p.locator('#studio-library .panel-drag').click();
  assert.equal(await p.locator('main').getAttribute('data-sides'),'reversed');
  await p.locator('#tl-plus').click();
  await p.waitForFunction(()=>parseInt(document.querySelector('#tl-fit').textContent)>115);
  await p.locator('#tl-fit').click();
  const key=p.locator('#keys button').nth(1), old=await key.getAttribute('aria-label');
  await key.press('ArrowUp');
  assert.notEqual(await key.getAttribute('aria-label'),old);
  await p.locator('#undo').click();
  assert.equal(await p.locator('#keys button').nth(1).getAttribute('aria-label'),old);
  await p.locator('#studio-more').click();
  await p.locator('[data-value=shell-theme]').click();
  const dialog=p.locator('#studio-tools-dialog');
  await dialog.getByLabel('Тема редактора').selectOption('polar');
  await p.waitForFunction(()=>document.querySelector('main').dataset.gfTheme==='light');
  assert.equal(await p.locator('#material').textContent(),'Glass');
  await dialog.getByLabel('Локальный предпросмотр Pro').check();
  await dialog.getByLabel('Частицы на холсте').check();
  await dialog.getByRole('button',{name:'Закрыть',exact:true}).click();
  await p.locator('#ripple').click();
  await p.waitForFunction(async()=>{const {engine}=await import('/studio/studio.js');return engine.renderer.stats.particles>0});
  await p.locator('#studio-more').click();
  await p.locator('[data-value=telemetry]').click();
  await p.waitForFunction(()=>document.querySelector('#studio-tools-body output')?.textContent.includes('Каденс браузера'));
  await p.keyboard.press('Escape');
  await p.locator('#studio-more').click();
  await p.locator('[data-value=inspector]').click();
  await p.waitForFunction(()=>document.querySelector('#studio-tools-title').textContent==='Gravity Inspector');
  await p.keyboard.press('Escape');
  await p.locator('#stage').click({button:'right',position:{x:50,y:118}});
  await p.locator('#studio-context:not([hidden])').waitFor();
  await p.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
  console.log('PASS shell WebGL2, independent themes, dock/resize, timeline, preview particles, instrumentation, context menu');
  if(process.env.GF_STUDIO_BENCH){
    const results=[];
    async function measure(page){
      return page.evaluate(async ()=>{
        const {engine}=await import('/studio/studio.js');
        const q=document.querySelector('#quality');q.value='auto';q.dispatchEvent(new Event('change'));
        engine.setParticles({enabled:true,density:.65,size:1.75,glow:.55});
        const times=[], intervals=[], reads=[];
        const gl=document.createElement('canvas').getContext('webgl2');
        const ext=gl.getExtension('WEBGL_debug_renderer_info');
        const driver=gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        const off=engine.subscribe(s=>reads.push({t:performance.now(),draws:s.rendererStats.drawCalls,quality:s.quality,
          real:s.renderHz,cpu:s.cpuMs,mode:s.mode}),{everyFrame:true});
        const run=performance.now();let next=run,last=0;
        while(performance.now()-run<4200){
          const t=await new Promise(r=>requestAnimationFrame(r)); const span=t-run;
          times.push(t);if(last)intervals.push(t-last);last=t;
          engine.move('satellite',[Math.sin(span*.006)*42+58,-25]);engine.move('drop',[-55,Math.cos(span*.004)*36]);
          if(t>next){next=t+390;engine.pulse(engine.root.clientWidth*.44,engine.root.clientHeight*.49,.72);}
        }
        off();engine.setParticles(false);
        const first=times[0],end=times.at(-1),taken=reads.filter(a=>a.t>=first&&a.t<=end);
        const pct=(a,r)=>a.slice().sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*r))];
        return {driver,canvas:[engine.canvas.width,engine.canvas.height],spanMs:end-first,
          rafHz:(times.length-1)*1000/(end-first),completedEnginePerSecond:taken.length*1000/(end-first),
          webGLRendersPerSecond:taken.filter(a=>a.mode==='webgl2'&&a.draws>0).length*1000/(end-first),framesP95:pct(intervals,.95),cpuSubmitP95:pct(taken.map(a=>a.cpu),.95),
          renderMode:[...new Set(taken.map(a=>a.mode))],quality:[...new Set(taken.map(a=>a.quality))]};
      });
    }
    await p.locator('#tl-fit').click();
    results.push({viewport:[1280,850],...await measure(p)});
    const m=await fixture(390,790);results.push({viewport:[390,790],...await measure(m.p)});
    await m.p.close();writeFileSync(process.env.GF_STUDIO_BENCH,JSON.stringify(results,null,2)+'\n');
    console.log(JSON.stringify(results));
  }
  const live=await p.evaluate(()=>gravityTestResources());
  assert.ok(live>0);
  await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false})));
  assert.equal(await p.evaluate(()=>gravityTestResources()),0);
  assert.equal(await p.locator('.chrome-glass,.chrome-underlay').count(),0);
  console.log('PASS Studio disposal, '+live+' tracked WebGL allocations released');
  await p.close();
  for(const width of [390,320]){
    const f=await fixture(width,790),m=f.p;
    assert.ok(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await m.getByRole('button',{name:'Свойства',exact:true}).click();
    await m.locator('#mass').scrollIntoViewIfNeeded();
    assert.ok(await m.evaluate(()=>document.querySelector('#mass').getBoundingClientRect().right<=innerWidth));
    await m.emulateMedia({reducedMotion:'reduce'});
    await m.waitForFunction(()=>document.querySelector('.workspace button#playback').disabled);
    assert.deepEqual(f.errors,[]);await m.close();
  }
  console.log('PASS mobile 390/320 and live reduced motion');
}finally{await browser.close();}
