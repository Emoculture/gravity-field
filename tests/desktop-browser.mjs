// Optional integration tests, Chromium + Playwright. No local server required.
// GF_TEST filters cases; GF_SCREENSHOTS chooses an output directory.
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = resolve(fileURLToPath(new URL('../',import.meta.url)));
const origin = 'http://127.0.0.1:4173';
const media = process.env.GF_SCREENSHOTS;
const failures = [];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args:['--disable-gpu','--enable-unsafe-swiftshader','--enable-webgl'],
});
if (media) await mkdir(media,{recursive:true});
console.log('Chromium', browser.version());

async function fixture(route) {
  const url = new URL(route.request().url());
  if(url.origin!==origin) return route.abort();
  if(url.pathname==='/probe') return route.fulfill({ contentType:'text/html', body:'<!doctype html><meta charset="utf-8"><body></body>' });
  const path=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
  const contentType={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'}[extname(path)];
  if(!path.startsWith(root+sep) || !contentType) return route.abort();
  return route.fulfill({path,contentType});
}
function monitor(noGL) {
  window.qa={draws:0,programs:0,errors:[],attempts:0};
  const get=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(name,...args) {
    if(name.includes('webgl')) { qa.attempts++; if(noGL)return null; }
    const context=get.call(this,name,...args);
    if(context&&name==='webgl2'&&!qa.driver){
      const ext=context.getExtension('WEBGL_debug_renderer_info');
      qa.driver=context.getParameter(ext?.UNMASKED_RENDERER_WEBGL??context.RENDERER);
    }
    return context;
  };
  if(typeof WebGL2RenderingContext!=='function')return;
  const proto=WebGL2RenderingContext.prototype;
  for(const name of ['compileShader','linkProgram','drawArrays','drawElements','drawArraysInstanced']){
    const fn=proto[name];
    proto[name]=function(...args){
      const result=fn.apply(this,args);
      if(name.startsWith('draw'))qa.draws++;
      if(name==='compileShader'&&!this.getShaderParameter(args[0],this.COMPILE_STATUS))qa.errors.push(this.getShaderInfoLog(args[0]));
      if(name==='linkProgram'){
        if(!this.getProgramParameter(args[0],this.LINK_STATUS))qa.errors.push(this.getProgramInfoLog(args[0]));
        else qa.programs++;
      }
      return result;
    };
  }
}
async function capture(page,name) {
  if(media) await page.screenshot({path:resolve(media,name+'.png')});
}
async function test(name,check,{width=1280,height=800,reduced=false,probe=false,noGL=false,path='/desktop/'}={}) {
  if(process.env.GF_TEST&&!name.includes(process.env.GF_TEST))return;
  const page=await browser.newPage({viewport:{width,height},isMobile:width<500,hasTouch:width<500,
    reducedMotion:reduced?'reduce':'no-preference',colorScheme:'dark',permissions:['clipboard-read','clipboard-write']});
  const errors=[];
  page.setDefaultTimeout(30000);
  page.on('pageerror', e=>errors.push(e.stack));
  page.on('console', m=>{if(m.type()==='error')errors.push(m.text());});
  try {
    await page.route('**/*',fixture);
    await page.addInitScript(monitor,noGL);
    await page.goto(origin+(probe?'/probe':path));
    if(!probe)await page.waitForFunction(()=>document.querySelector('[data-gf-renderer]'));
    await check(page);
    const qa=await page.evaluate(()=>window.qa);
    assert.deepEqual([...errors,...qa.errors],[]);
    if(noGL||probe)assert.equal(qa.draws,0);
    if(!noGL&&!probe&&!reduced)assert.ok(qa.programs>0&&qa.draws>0,'Expected a linked program and WebGL2 draws');
    console.log('PASS',name,'WebGL2 programs:',qa.programs,'draws:',qa.draws);
  } catch(e) {
    failures.push(name);
    console.error('FAIL',name,e,errors);
    if(media)await capture(page,'FAIL-'+name).catch(()=>{});
  } finally {await page.context().close();}
}
const win=id=>'[data-gravity-window="'+id+'"]';
const title=id=>win(id)+' [data-gravity-title]';
const resize=id=>win(id)+' [data-gravity-resize]';
const action=(id,key)=>win(id)+' [data-gravity-window-action="'+key+'"]';
const dock=id=>'#dock [data-value="'+id+'"]';
const round=n=>+n.toFixed(2);
async function center(page,selector,x=.5,y=.5) {
  const b=await page.locator(selector).boundingBox();
  assert.ok(b,selector+' missing from layout');
  return {x:b.x+x*b.width,y:b.y+y*b.height};
}
async function drag(page,selector,dx,dy,touch=false) {
  const p=await center(page,selector,selector.includes('data-gravity-title')?.24:.5);
  const cdp=touch?await page.context().newCDPSession(page):null;
  const send=(type,k)=>cdp.send('Input.dispatchTouchEvent',{
    type,touchPoints:type==='touchEnd'?[]:[{x:p.x+dx*k,y:p.y+dy*k,id:1,radiusX:2,radiusY:2}]});
  if(cdp)await send('touchStart',0);
  else {await page.mouse.move(p.x,p.y);await page.mouse.down();}
  for(let n=1;n<=10;n++){
    if(cdp)await send('touchMove',n/10);
    else await page.mouse.move(p.x+dx*n/10,p.y+dy*n/10);
  }
  if(cdp){await send('touchEnd',1);await cdp.detach();}
  else await page.mouse.up();
}
async function mode(page,id,expected) {
  await page.waitForFunction(([selector,value])=>document.querySelector(selector)?.dataset.gravityWindowMode===value,[win(id),expected]);
}
async function moved(page,selector,key,from,distance) {
  await page.waitForFunction(([selector,key,from,distance])=>{
    const rect=document.querySelector(selector).getBoundingClientRect();
    return Math.abs(rect[key]-from)>distance;
  },[selector,key,from,distance]);
}
async function basic(page,reduced=false) {
  const toggle=page.locator('#switch');
  const was=await toggle.getAttribute('aria-checked');
  if(!reduced||await toggle.isEnabled()) {
    await toggle.press('Space');
    assert.equal(await toggle.getAttribute('aria-checked'),String(was!=='true'));
    await toggle.press('Space');
    assert.equal(await toggle.getAttribute('aria-checked'),was);
  }
  await page.press('#waveforms [data-motion-tab=sine]','End');
  await page.waitForSelector('#waveforms [data-motion-tab=pulse][aria-pressed=true]');
  await page.press('#amplitude','End');
  assert.equal(await page.inputValue('#amplitude'),'100');
  await page.press('#more','Enter');
  await page.waitForSelector('#more-panel [role=menuitem]:focus');
  const first=await page.evaluate(()=>document.activeElement.textContent);
  await page.keyboard.press('ArrowDown');
  assert.notEqual(await page.evaluate(()=>document.activeElement.textContent),first);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#more-panel',{state:'hidden'});
  await page.waitForSelector('#more:focus');
}
async function standalone(page) {
  const result=await page.evaluate(async()=>{
    const {createGravityWindows}=await import('/lib/interactive-windows.js');
    const {createMagneticDock,createLiquidSwitch,createGravityCards,createGravityTooltip}=await import('/lib/interactive-visuals.js');
    const {createMorphingMenu,createLiquidContextMenu,createLiquidNotifications,createElasticScrollbar}=await import('/lib/interactive-overlays.js');
    const stage=document.createElement('main');
    stage.style.cssText='position:relative;width:900px;height:660px';
    stage.innerHTML='<div data-gravity-window="a"><header data-gravity-title>Title</header></div>'+
      '<nav><button data-value="a" data-gf-tooltip="First">First</button><button data-value="b">Second</button></nav>'+
      '<button role="switch" aria-checked="false">On</button>'+
      '<article style="position:relative;height:160px"><button data-gf-card>Card</button><button data-gf-card>Card 2</button></article>'+
      '<button id="trigger">Show</button><div hidden id="menu"><button data-value="one">Item</button></div>'+
      '<div id="context" hidden><button data-value="two">Context</button></div>'+
      '<div id="list" style="overflow:auto;height:100px"><div style="height:600px"></div></div><div style="height:100px" id="rail"></div>';
    document.body.append(stage);
    const el=s=>stage.querySelector(s), next=()=>new Promise(r=>requestAnimationFrame(r));
    const controllers=[
      createGravityWindows(stage),createMagneticDock(el('nav')),createLiquidSwitch(el('[role=switch]')),
      createGravityCards(el('article')),createGravityTooltip(stage),
      createMorphingMenu(el('#trigger'),el('#menu')),createLiquidContextMenu(stage,el('#context')),
      createLiquidNotifications(stage),createElasticScrollbar(el('#list'),el('#rail'))
    ];
    await next();await next();
    const [windows,dock,toggle,cards,tips,menu,context,toasts,scroll]=controllers;
    windows.maximize('a');dock.select('b');toggle.set(true);cards.reset();scroll.refresh();
    tips.show(el('nav button'));tips.hide();
    menu.open();menu.close();context.open(100,100);context.close();
    toasts.push('Saved');await next();
    const before={window:windows.snapshot()[0].mode,checked:el('[role=switch]').getAttribute('aria-checked'),
      selected:el('[data-value=b]').getAttribute('aria-pressed'),notices:stage.querySelectorAll('.gf-notice').length};
    controllers.reverse().forEach(c=>c.destroy());
    await next();await next();
    return {before,webgl:qa.attempts,remaining:document.querySelectorAll('canvas,.gf-scroll-thumb,.gf-gravity-tooltip,.gf-notice,.gm-fluid-thumb,[data-gravity-window-mode]').length};
  });
  assert.deepEqual(result,{before:{window:'maximized',checked:'true',selected:'true',notices:1},webgl:0,remaining:0});
}

async function windowModule(page) {
  await page.evaluate(async()=>{
    const {createGravityWindows}=await import('/lib/interactive-windows.js');
    const stage=document.createElement('main');
    stage.style.cssText='position:relative;width:740px;height:560px';
    stage.innerHTML='<section data-gravity-window="a" data-gravity-x="85" data-gravity-y="92" data-gravity-width="365" data-gravity-height="220">'+
      '<header data-gravity-title>Top</header><div data-gravity-resize style="position:absolute;right:0;bottom:0;width:24px;height:24px"></div></section>';
    document.body.append(stage);
    window.manager=createGravityWindows(stage);
  });
  const rect=()=>page.evaluate(()=>manager.snapshot()[0].rect);
  const original=await rect();
  await page.waitForFunction(()=>document.querySelector('[data-gravity-window]').style.left!=='');
  await drag(page,title('a'),-80,-86);
  const snapped=await rect();
  assert.ok(snapped.x>4&&snapped.x<20&&snapped.y>4&&snapped.y<20,'edge snap '+JSON.stringify(snapped));
  const held=await center(page,title('a'));
  await page.mouse.move(held.x,held.y);
  await page.mouse.down();
  await page.mouse.move(held.x+170,held.y+70);
  await page.waitForSelector('[data-gravity-window-held=true]');
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await page.mouse.up();
  const after=await rect();
  assert.ok(after.x<35&&after.y<35,'blur should cancel the current drag');
  await page.evaluate(()=>manager.reset());
  assert.deepEqual(await rect(),original);
  await page.evaluate(()=>manager.destroy());
  assert.equal(await page.locator('[data-gravity-window-mode],[data-gravity-window-held],[tabindex]').count(),0);
}

async function windows(page) {
  const box=()=>page.locator(win('mixer')).boundingBox();
  const a=await box();
  await drag(page,title('mixer'),-86,24);
  await moved(page,win('mixer'),'x',a.x,30);
  assert.equal(await page.getAttribute(win('mixer'),'data-gravity-window-held'),null);
  const b=await box();
  await drag(page,resize('mixer'),62,38);
  await moved(page,win('mixer'),'width',b.width,25);
  const c=await box();
  const target=()=>page.evaluate(async()=>(await import('/desktop/desktop.js')).windows.snapshot().find(w=>w.id==='mixer').rect);
  const c0=await target();
  await page.press(title('mixer'),'Shift+ArrowLeft');
  const d=await target();
  assert.ok(d.x<c0.x-20,'keyboard movement');
  await page.press(resize('mixer'),'Shift+ArrowLeft');
  const e=await target();
  assert.ok(e.width<d.width-20,'keyboard resizing');
  await page.press(action('mixer','maximize'),'Enter');
  await mode(page,'mixer','maximized');
  await page.waitForFunction(selector=>document.querySelector(selector).getBoundingClientRect().width >
    .9*document.querySelector('#workspace').getBoundingClientRect().width,win('mixer'));
  await page.press(action('mixer','maximize'),'Enter');
  await mode(page,'mixer','normal');
  await page.press(action('mixer','minimize'),'Enter');
  await mode(page,'mixer','minimized');
  await page.waitForSelector(win('mixer'),{state:'hidden'});
  await page.click(dock('mixer'));
  await mode(page,'mixer','normal');
  await page.press(action('mixer','close'),'Space');
  await mode(page,'mixer','closed');
  await page.click(dock('mixer'));
  await mode(page,'mixer','normal');
  await page.waitForSelector(title('mixer'));
  await page.click('#reset');
  await mode(page,'mixer','normal');
  console.log('Window sample: delta X / delta width after release:',round(b.x-a.x),round(c.width-b.width));
}

async function overlays(page) {
  await basic(page);
  await page.press('#more','Shift+F10');
  await page.waitForSelector('#context-panel [role=menuitem]:focus');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#context-panel',{state:'hidden'});
  await page.mouse.click(15,100,{button:'right'});
  await page.waitForSelector('#context-panel:not([hidden])');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#context-panel',{state:'hidden'});
  const rail=page.locator('#log-rail');
  assert.equal(await rail.getAttribute('role'),'scrollbar');
  await rail.press('End');
  await page.waitForFunction(()=>document.querySelector('#log-list').scrollTop>1);
  await rail.press('Home');
  await page.waitForFunction(()=>document.querySelector('#log-list').scrollTop<1);
  await drag(page,'#log-rail .gf-scroll-thumb',0,40);
  await page.waitForFunction(()=>document.querySelector('#log-list').scrollTop>3);
  await page.press(dock('mixer'),'ArrowRight');
  await page.waitForSelector(dock('journal')+':focus');
  await page.keyboard.press('End');
  await page.waitForSelector(dock('export')+':focus');
  await page.hover(dock('toast'));
  await page.waitForFunction(selector=>parseFloat(document.querySelector(selector).style.getPropertyValue('--gf-magnification'))>1.08,dock('toast'));

  await page.waitForSelector('.gf-gravity-tooltip[role=tooltip]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.gf-gravity-tooltip',{state:'hidden'});
  await page.click(dock('toast'));
  await page.waitForSelector('.gf-notice');
  await page.mouse.move(1,1);
  await page.waitForTimeout(450);
  await capture(page,'notification');
}
async function inspect(page) {
  await page.waitForFunction(()=>qa.draws>0);
  const gl=await page.evaluate(async()=>{
    const {engine}=await import('/desktop/desktop.js');
    const {width,height}=engine.canvas;
    const px=engine.canvas.getContext('2d').getImageData(0,0,width,height).data;
    let opaque=0;
    for(let i=3;i<px.length;i+=4)if(px[i]>8)opaque++;
    return {width,height,mode:engine.stats.mode,shapes:engine.stats.visible,opaque};
  });
  assert.equal(gl.mode,'webgl2');
  assert.ok(gl.shapes>=2&&gl.opaque>500);
  console.log('Shared layer',gl);
  await page.waitForTimeout(800);
  await capture(page,'desktop-dark');
  await page.click('#theme');
  await page.mouse.move(1,1);
  await page.waitForSelector('html[data-theme=light]');
  await page.waitForTimeout(850);
  await capture(page,'desktop-light');
  await page.click(dock('settings'));
  await mode(page,'settings','normal');
  for(const id of ['attraction','elasticity','viscosity','repulsion','mass','inertia','refraction']){
    const control=page.locator('#'+id);
    const original=await control.inputValue();
    await control.press('ArrowRight');
    if(original===await control.inputValue())await control.press('ArrowLeft');
    assert.notEqual(await control.inputValue(),original,id);
  }
  await page.selectOption('#quality','eco');
  await page.waitForSelector('[data-gf-quality=eco]');
  await capture(page,'desktop-settings');
  await page.click(dock('export'));
  await page.waitForSelector('#export-modal:modal');
  await page.click('#copy');
  const code=await page.evaluate(()=>navigator.clipboard.readText());
  assert.equal(code,await page.textContent('#snippet'));
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#download')]);
  const settings=JSON.parse(await readFile(await file.path(),'utf8'));
  assert.equal(settings.theme,'light');
  assert.equal(settings.quality,'eco');
  assert.equal(settings.windows.length,3);
  assert.equal(settings.optics.refraction,Number(await page.inputValue('#refraction'))/100);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#export-modal',{state:'hidden'});
}
async function cards(page) {
  const first='#deck #glass';
  const p=await center(page,first);
  await drag(page,first,60,8);
  await page.waitForTimeout(500);
  const q=await center(page,first);
  assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>8,'pointer should move the first card');
  await page.press(first,'ArrowLeft');
  await moved(page,first,'x',q.x-(await page.locator(first).boundingBox()).width/2,1);
}
async function phone(page) {
  const current=await page.getAttribute('#switch','aria-checked');
  await page.tap('#switch');
  assert.equal(await page.getAttribute('#switch','aria-checked'),String(current!=='true'));
  await page.tap('#switch');
  await page.tap('#more');
  await page.waitForSelector('#more-panel [role=menuitem]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#more-panel',{state:'hidden'});
  const a=await page.locator(win('mixer')).boundingBox();
  await drag(page,title('mixer'),0,56,true);
  await moved(page,win('mixer'),'y',a.y,5);
  await page.tap(dock('settings'));
  await mode(page,'settings','normal');
  await page.waitForTimeout(800);
  const {width}=page.viewportSize();
  for(const id of ['mixer','journal','settings','toast','export']){
    const b=await page.locator(dock(id)).boundingBox();
    assert.ok(b&&b.x>=-1&&b.x+b.width<=width+1,id+' dock item clipped');
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
  await capture(page,'desktop-'+width);
  await page.tap(dock('journal'));
  await mode(page,'journal','normal');
  await page.tap(dock('toast'));
  await page.waitForSelector('.gf-notice');
}

async function cadence(page) {
  const result=await page.evaluate(async()=>{
    const {engine}=await import('/desktop/desktop.js');
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    const rows=[];
    for(const quality of ['balanced','eco','static']){
      engine.setQuality(quality);
      engine.setAudioLevel(.38); // controlled scalar input, not a live microphone
      await wait(600);
      const n=engine.stats.frames,g=qa.draws,t=performance.now();
      await wait(2100);
      const elapsed=(performance.now()-t)/1000,frames=engine.stats.frames-n;
      rows.push({quality,mode:engine.stats.mode,seconds:+elapsed.toFixed(3),
        frames,draws:qa.draws-g,fps:+(frames/elapsed).toFixed(2),surfaces:engine.stats.visible});
      engine.setAudioLevel(0);
    }
    engine.setQuality('balanced');
    const started=performance.now();
    while((engine.stats.active||engine.stats.quality!=='balanced')&&performance.now()-started<12000)await wait(80);
    await wait(500);
    const n=engine.stats.frames, g=qa.draws;
    await wait(650);
    return {driver:qa.driver,rows,idle:{frames:engine.stats.frames-n,draws:qa.draws-g,active:engine.stats.active}};
  });
  console.log('Desktop cadence:',JSON.stringify(result));
  for(const row of result.rows) {
    if(row.quality==='static')assert.equal(row.draws,0);
    else assert.ok(row.frames>0&&row.draws>0&&row.mode==='webgl2');
  }
  assert.deepEqual(result.idle,{frames:0,draws:0,active:false});
}

try {
  await test('window-module',windowModule,{probe:true});
  await test('standalone',standalone,{probe:true});
  await test('example',async page=>{
    await page.click(dock('ferrofluid'));
    assert.equal(await page.textContent('#style'),'Ferrofluid');
    await page.press('#pattern','Space');
    assert.equal(await page.getAttribute('#pattern','aria-checked'),'false');
    await page.waitForSelector('#pattern canvas[data-gf-mode=webgl2]');
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false})));
    assert.equal(await page.locator('#scene canvas,[data-gf-surface],.gf-gravity-tooltip,.gm-fluid-thumb').count(),0);
    const draws=await page.evaluate(()=>qa.draws);
    await page.waitForTimeout(280);
    assert.equal(await page.evaluate(()=>qa.draws),draws);
  },{path:'/examples/interactive/',width:390,height:844});
  await test('inspect',inspect);
  await test('windows',windows,{noGL:true});
  await test('overlays',overlays,{noGL:true});
  await test('cards',cards,{noGL:true});
  await test('fallback',async page=>{
    await page.waitForSelector('[data-gf-renderer=canvas2d]');
    await basic(page);
    await capture(page,'desktop-fallback');
    await page.setViewportSize({width:390,height:844});
    await page.waitForFunction(()=>[...document.querySelectorAll('#deck [data-gf-card]')].every(card=>{
      const r=card.getBoundingClientRect();
      return r.left>=-1 && r.right<=innerWidth+1;
    }));
  },{noGL:true});
  await test('reduced',async page=>{
    await page.waitForSelector('[data-gf-renderer=static]');
    await basic(page,true);
    await page.press(action('mixer','maximize'),'Enter');
    await mode(page,'mixer','maximized');
    await page.waitForFunction(()=>document.querySelector('[data-gravity-window=mixer]').getBoundingClientRect().width >
      .9*document.querySelector('#workspace').getBoundingClientRect().width);
  },{reduced:true});
  for(const width of [390,320])await test('touch-'+width,phone,{width,height:844,noGL:width===320});
  await test('cadence',cadence,{width:1024,height:690});
  assert.deepEqual(failures,[]);
} finally { await browser.close(); }
