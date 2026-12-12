// Optional Playwright regression tests. Run from the checkout with npm run test:motion.
import { desktopControls, touchControls, reducedControls } from './controls-probes.mjs';
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = resolve(fileURLToPath(new URL('../',import.meta.url)));
const origin = 'http://127.0.0.1:4173';
const media = process.env.GF_SCREENSHOTS;
const failures = [];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl'],
});
if (media) await mkdir(media,{recursive:true});
console.log('Chromium', browser.version());

async function run(name, check, {width=1440,reduced=false,standalone=false}={}) {
  if(process.env.GF_TEST && !name.includes(process.env.GF_TEST)) return;
  const page = await browser.newPage({
    viewport:{width,height:width<500?844:900},isMobile:width<500,hasTouch:width<500,
    reducedMotion:reduced?'reduce':'no-preference',colorScheme:'dark',
    permissions:['clipboard-read','clipboard-write'],
  });
  const errors = [], modules = new Set();
  page.setDefaultTimeout(7500);
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', m=>{ if(m.type()==='error') errors.push(m.text()); });
  try {
    await page.route('**/*',route=>{
      const url = new URL(route.request().url());
      if(url.origin!==origin) return route.abort();
      if(url.pathname==='/probe') return route.fulfill({ contentType:'text/html', body:'<!doctype html><button>Motion</button>' });
      const path=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname==='/'?'index.html':''));
      const contentType={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}[extname(path)];
      if(!path.startsWith(root+sep) || !contentType) return route.abort();
      if(path.endsWith('.js')) modules.add(url.pathname);
      return route.fulfill({path,contentType});
    });
    if(standalone) await page.addInitScript(()=>{
      window.contextAttempts=0;
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(name,...args) {
        if(name.includes('webgl')) { window.contextAttempts++; return null; }
        return get.call(this,name,...args);
      };
    });
    await page.goto(origin+(standalone||name==='bindings'?'/probe':'/'));
    await check(page);
    if(standalone) {
      assert.equal(await page.evaluate(()=>window.contextAttempts),0);
      assert.ok(modules.has('/lib/motion.js'));
      assert.ok(![...modules].some(path=>/renderer|engine|shader|liquid-glass/i.test(path)), [...modules].join(', '));
      console.log('Standalone graph:',[...modules]);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS', name);
  } catch(e) {
    failures.push(name);
    console.error('FAIL',name,e,errors);
    if(media) await page.screenshot({path:resolve(media,'FAIL-'+name+'.png')}).catch(()=>{});
  } finally { await page.context().close(); }
}

async function pure(page) {
  const values = await page.evaluate(async ()=>{
    const {createMotion}=await import('/lib/motion.js');
    const el=document.querySelector('button');
    el.style.translate='2px 3px';
    const original=el.style.translate;
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const frames=[];
    const motion=createMotion(f=>frames.push([f.value,f.quality]),{autoplay:false,frequency:1.5,amplitude:23});
    await sleep(100);
    const initial=frames.length;
    motion.start();
    await sleep(450);
    motion.pause();
    const pausedAt=frames.length;
    await sleep(120);
    const postPause=frames.length;
    motion.set({quality:'eco',waveform:'triangle'});
    motion.start();
    await sleep(350);
    const changed=motion.settings.waveform;
    motion.destroy();
    const stoppedAt=frames.length;
    const bound=createMotion(el,{amplitude:14});
    await sleep(210);
    const active=el.style.translate;
    bound.destroy();
    return {initial,pausedAt,postPause,changed,stoppedAt,frames,active,original,restored:el.style.translate};
  });
  assert.ok(values.initial<=1 && values.pausedAt>=3);
  assert.equal(values.pausedAt,values.postPause);
  assert.equal(values.stoppedAt,values.frames.length);
  assert.equal(values.changed,'triangle');
  assert.ok(values.frames.some(([v,quality])=>quality==='eco' && Math.abs(v)>.2));
  assert.notEqual(values.original,values.active);
  assert.equal(values.original,values.restored);
}

async function bindings(page) {
  await page.addStyleTag({url:origin+'/motion-controls.css'});
  const data=await page.evaluate(async ()=>{
    const {magneticTabs, elasticSlider, fluidToggle, animateLayout}=await import('/lib/motion-controls.js');
    const root=document.body;
    root.innerHTML='<nav><button data-motion-tab="a">A</button><button data-motion-tab="b">B</button></nav><input type="range"><button role="switch" aria-checked="false">On</button><aside style="display:flex;width:360px"><span>First</span><span>Second</span></aside>';
    const controls=[
      magneticTabs(root.querySelector('nav')),
      elasticSlider(root.querySelector('input')),
      fluidToggle(root.querySelector('[role=switch]')),
      animateLayout(root.querySelector('aside'),'span')
    ];
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    await frame(); await frame();
    controls[0].select('b');
    root.querySelector('aside').style.justifyContent='end';
    controls[3].refresh();
    const active=root.querySelector('aside span').getAnimations().length;
    const selected=root.querySelector('[data-motion-tab="b"]').getAttribute('aria-pressed');
    controls.forEach(c=>c.destroy());
    await frame();
    return {selected,active,remaining:root.querySelectorAll('.gm-indicator,.gm-thumb,.gm-track,.motion-slider,.gm-fluid-thumb,[tabindex],[aria-pressed]').length,
      animations:root.getAnimations({subtree:true}).length};
  });
  assert.deepEqual(data,{selected:'true',active:1,remaining:0,animations:0});
}

async function capture(page,name) {
  if(media) await page.screenshot({path:resolve(media,name+'.png')});
}
async function overflow(page) {
  assert.ok(await page.evaluate(()=> document.documentElement.scrollWidth <= innerWidth+1), 'horizontal overflow');
}
async function track(page,selector) {
  await page.evaluate(selector=>{
    const el=document.querySelector(selector);
    window.samples=[];
    const sample=()=>{
      const r=el.getBoundingClientRect();
      const parent=el.parentElement.getBoundingClientRect();
      samples.push([r.x+r.width/2-parent.x,r.y+r.height/2-parent.y,r.width,r.height]);
      window.sampleId=requestAnimationFrame(sample);
    };
    sample();
  },selector);
}
async function stop(page) {
  return page.evaluate(()=>{ cancelAnimationFrame(window.sampleId); return window.samples; });
}
function moved(samples,axis=0) {
  const values=samples.map(s=>s[axis]);
  return Math.max(...values)-Math.min(...values);
}
function intermediate(samples) {
  const lo=Math.min(samples[0][0],samples.at(-1)[0]), hi=Math.max(samples[0][0],samples.at(-1)[0]);
  return samples.some(([x])=>x>lo+1 && x<hi-1);
}

async function aligned(page,nav,wave) {
  await page.waitForFunction(([nav,wave])=>{
    const bar=document.querySelector(nav), tab=bar.querySelector('[data-motion-tab="'+wave+'"]');
    const indicator=bar.querySelector('.gm-indicator');
    if(!tab||!indicator) return false;
    const a=tab.getBoundingClientRect(), b=indicator.getBoundingClientRect();
    const selected=tab.getAttribute('aria-selected')??tab.getAttribute('aria-pressed');
    return selected==='true' && Math.abs(a.x+a.width/2-b.x-b.width/2)<2 && b.width>8;
  },[nav,wave]);
}
async function tabs(page,nav) {
  const keys=['sine','saw','triangle','pulse'];
  const bar=page.locator(nav);
  assert.deepEqual(await bar.locator('[data-motion-tab]').evaluateAll(els=>els.map(el=>el.dataset.motionTab)),keys);
  const first=bar.locator('[data-motion-tab="sine"]');
  await first.click();
  await page.mouse.move(0,0);
  await aligned(page,nav,'sine');
  await track(page,nav+' .gm-indicator');
  await page.keyboard.press('ArrowRight');
  await aligned(page,nav,'saw');
  await page.waitForTimeout(500);
  const samples=await stop(page);
  console.log(nav,'indicator travel, width and height range (px)',[0,2,3].map(i=>+moved(samples,i).toFixed(2)));
  assert.ok(intermediate(samples) && moved(samples)>12, 'indicator must slide');
  assert.ok(moved(samples,2)>1 || moved(samples,3)>1, 'indicator must deform');
  for(const [key,wave] of [['ArrowRight','triangle'],['ArrowRight','pulse'],['ArrowLeft','triangle']]) {
    await page.keyboard.press(key);
    await aligned(page,nav,wave);
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.motionTab),wave);
  }
  for(const viewport of [{width:1060,height:800},{width:1440,height:900}]) {
    await page.setViewportSize(viewport);
    // Wait for resize observer and FLIP transforms before comparing screen-space rects.
    await page.evaluate(async ()=>{
      const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      await next(); await next();
      await Promise.all(document.querySelector('.bench').getAnimations().map(anim=>anim.finished.catch(()=>{})));
    });
    await aligned(page,nav,'triangle');
  }
  await page.evaluate(()=>document.activeElement.blur());
  await page.waitForTimeout(500);
}
async function settled(page,selector) {
  // A fixed timeout can observe a single CPU-rendered frame while another
  // SwiftShader process is running. Wait for a paint and the spring to sleep.
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  await page.waitForFunction(sel=>document.querySelector(sel)?.dataset.gmMoving==='false',selector);
}
async function gallery(page) {
  await page.click('#show-components');
  await tabs(page,'#demo-nav');
  await capture(page,'motion-components');
  const range=page.locator('#demo-slider');
  await range.press('Home');
  await settled(page,'#demo-track .gm-thumb');
  await track(page,'#demo-track .gm-thumb');
  await range.press('End');
  await settled(page,'#demo-track .gm-thumb');
  const thumb=await stop(page);
  assert.equal(await range.inputValue(),'100');
  assert.ok(intermediate(thumb) && moved(thumb)>40,'range thumb must animate end-to-end');
  const toggle=page.locator('#demo-switch');
  const initial=await toggle.getAttribute('aria-checked');
  await track(page,'#demo-switch .gm-fluid-thumb');
  await toggle.press('Space');
  await settled(page,'#demo-switch .gm-fluid-thumb');
  const knob=await stop(page);
  assert.notEqual(await toggle.getAttribute('aria-checked'),initial);
  assert.ok(intermediate(knob) && moved(knob)>5,'switch travel: '+knob.map(r=>+r[0].toFixed(2)).join(', '));
  console.log('Range and switch travel (px)',[moved(thumb),moved(knob)].map(n=>+n.toFixed(2)));
  await page.press('#demo-menu','Enter');
  await page.waitForSelector('#demo-options:not([hidden])');
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(()=>document.activeElement.closest('#demo-options')!==null));
  await page.keyboard.press('Escape');
  await page.waitForSelector('#demo-options',{state:'hidden'});
  assert.equal(await page.evaluate(()=>document.activeElement.id),'demo-menu');
  await page.press('#demo-open','Enter');
  await page.waitForSelector('#demo-modal:modal');
  assert.ok(await page.evaluate(()=>document.querySelector('#demo-modal').contains(document.activeElement)));
  await page.keyboard.press('Escape');
  await page.waitForSelector('#demo-modal',{state:'hidden'});
  assert.equal(await page.evaluate(()=>document.activeElement.id),'demo-open');
}
async function editor(page) {
  await page.click('#show-motion');
  await tabs(page,'#motion-nav');
  await page.press('#quality-button','ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  assert.equal(await page.inputValue('#quality'),'eco');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'quality-button');
  await page.waitForSelector('#field[data-gf-quality="eco"]');
  const before=await page.getAttribute('#motion-curve','d');
  for (const id of ['frequency','amplitude','motion-viscosity','motion-elasticity']) {
    const input=page.locator('#'+id);
    const from=await input.inputValue();
    await input.press('ArrowRight');
    if(from===await input.inputValue()) await input.press('ArrowLeft');
    assert.notEqual(await input.inputValue(),from,id);
  }
  assert.notEqual(await page.getAttribute('#motion-curve','d'),before);
  await page.click('#motion-play');
  assert.equal(await page.getAttribute('#motion-play','aria-pressed'),'true');
  await page.mouse.move(0,0);
  await track(page,'#motion-lens');
  await page.waitForTimeout(880);
  const moving=await stop(page);
  assert.ok(moved(moving,1)>3,'lens should follow waveform');
  await capture(page,'motion-editor');
  await page.click('#motion-play');
  assert.equal(await page.getAttribute('#motion-play','aria-pressed'),'false');
  await page.waitForTimeout(400);
  await track(page,'#motion-lens');
  await page.waitForTimeout(250);
  assert.ok(moved(await stop(page),1)<.5,'lens should stay still on pause');
  await page.click('#export');
  await page.waitForSelector('#export-modal:modal');
  await page.click('#copy-code');
  await page.waitForFunction(()=>document.querySelector('#copy-status').textContent.includes('скопирован'));
  const code=await page.evaluate(()=>navigator.clipboard.readText());
  assert.equal(code,await page.textContent('#snippet'));
  assert.match(code,/gravity-field\/motion/);
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#download')]);
  const settings=JSON.parse(await readFile(await file.path(),'utf8'));
  assert.equal(settings.quality,'eco');
  assert.equal(settings.waveform,'triangle');
  assert.equal(settings.axis,'y');
  for(const key of ['frequency','amplitude','viscosity','elasticity']) {
    const id=['viscosity','elasticity'].includes(key)?'motion-'+key:key;
    assert.equal(settings[key],Number(await page.inputValue('#'+id)));
  }
  await page.keyboard.press('Escape');
  await page.waitForSelector('#export-modal',{state:'hidden'});
  assert.equal(await page.evaluate(()=>document.activeElement.id),'export');
  await page.evaluate(async code=>{
    const src=code.replace("'gravity-field/motion'", "'"+location.origin+"/lib/motion.js'");
    const uri=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
    try { await import(uri); } finally { URL.revokeObjectURL(uri); }
    document.body.lastElementChild.scrollIntoView();
  },code);
  await page.waitForFunction(()=>document.body.lastElementChild.matches('button') && document.body.lastElementChild.style.translate);

}

async function mobile(page) {
  await page.tap('#show-motion');
  await page.tap('#motion-nav [data-motion-tab="pulse"]');
  await aligned(page,'#motion-nav','pulse');
  await overflow(page);
  await page.tap('#motion-play');
  await page.waitForTimeout(470);
  await capture(page,'motion-'+page.viewportSize().width);
  await page.tap('#motion-play');
  await page.tap('#show-components');
  await page.tap('#demo-nav [data-motion-tab="triangle"]');
  await aligned(page,'#demo-nav','triangle');
  await page.tap('#demo-switch');
  await page.tap('#demo-open');
  await page.waitForSelector('#demo-modal:modal');
  await overflow(page);
  await page.tap('#demo-close');
  await page.waitForSelector('#demo-modal',{state:'hidden'});
}

async function reduced(page) {
  await page.click('#show-motion');
  assert.ok(await page.locator('#motion-play').isDisabled());
  assert.ok(await page.locator('#quality').isDisabled());
  await page.click('#motion-nav [data-motion-tab="pulse"]');
  await aligned(page,'#motion-nav','pulse');
  await track(page,'#motion-lens');
  await page.waitForTimeout(360);
  assert.ok(moved(await stop(page),1)<.1);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.click('#motion-play');
  await page.click('#quality-button');
  await page.click('#quality-list [data-quality="static"]');
  assert.equal(await page.getAttribute('#motion-play','aria-pressed'),'false');
  assert.ok(await page.locator('#motion-play').isDisabled());
}

try {
  await run('standalone',pure,{standalone:true});
  await run('bindings',bindings);
  await run('gallery',gallery);
  await run('editor',editor);
  await run('reduced',reduced,{reduced:true});
  for(const width of [390,320]) await run('mobile-'+width,mobile,{width});
  await run('controls-desktop',page=>desktopControls(page,capture));
  await run('controls-touch',page=>touchControls(page,capture),{width:390});
  await run('controls-reduced',reducedControls,{reduced:true});
  assert.deepEqual(failures,[]);
} finally { await browser.close(); }
