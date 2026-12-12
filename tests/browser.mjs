// Optional integration suite. Install Playwright + Chromium separately.
// npm i --no-save playwright && npx playwright install chromium && npm run test:browser
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origin = 'http://127.0.0.1:4173';
const media = process.env.GF_SCREENSHOTS;
const failures = [];
const only = process.env.GF_TEST;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl'],
});
console.log('Chromium', browser.version());
if (media) await mkdir(media, {recursive:true});

// Intercept this test origin inside the browser; no daemon, real network or mic required.
async function fixture(route) {
  const url = new URL(route.request().url());
  if (url.origin !== origin) return route.abort();
  if (url.pathname === '/probe') {
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body></body>' });
  }
  const path = resolve(root, '.' + decodeURIComponent(url.pathname) + (url.pathname.endsWith('/') ? 'index.html' : ''));
  const types = {'.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.html':'text/html', '.woff2':'font/woff2', '.png':'image/png', '.webp':'image/webp', '.jpg':'image/jpeg'};
  if (!path.startsWith(root + sep) || !types[extname(path)]) return route.abort();
  return route.fulfill({path, contentType: types[extname(path)]});
}

function instrument(noGL) {
  if (noGL) {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(name, ...args) {
      return name.includes('webgl') ? null : get.call(this, name, ...args);
    };
  }
  window.qa = { live: {}, created: {}, draws: 0, errors: [], audio: 0 };
  if (navigator.mediaDevices) {
    navigator.mediaDevices.getUserMedia = async () => { qa.audio++; throw new DOMException('Denied','NotAllowedError'); };
  }
  const gl = WebGL2RenderingContext.prototype;
  for (const kind of ['Buffer','Texture','Shader','Program','Framebuffer','Renderbuffer','VertexArray','Sampler']) {
    const objects = new Set();
    qa.live[kind] = qa.created[kind] = 0;
    for (const prefix of ['create','delete']) {
      const key = prefix + kind, fn = gl[key];
      gl[key] = function(...args) {
        const result = fn.apply(this, args);
        if (prefix === 'create' && result) { objects.add(result); qa.created[kind]++; }
        else if (prefix === 'delete') objects.delete(args[0]);
        qa.live[kind] = objects.size;
        return result;
      };
    }
  }
  for (const name of ['compileShader', 'linkProgram', 'drawArrays', 'drawElements', 'drawArraysInstanced']) {
    const fn = gl[name];
    gl[name] = function(...args) {
      const result = fn.apply(this, args);
      if (name.startsWith('draw')) qa.draws++;
      if (name === 'compileShader' && !this.getShaderParameter(args[0], this.COMPILE_STATUS)) qa.errors.push(this.getShaderInfoLog(args[0]));
      if (name === 'linkProgram' && !this.getProgramParameter(args[0], this.LINK_STATUS)) qa.errors.push(this.getProgramInfoLog(args[0]));
      return result;
    };
  }
}

async function check(name, run, { path = '/', noGL = false, phone = 0, reduced = false } = {}) {
  if (only && !name.includes(only)) return;
  const page = await browser.newPage({
    viewport: phone ? {width:phone, height:844} : {width:1440, height:900},
    isMobile: !!phone, hasTouch: !!phone, deviceScaleFactor: 1,
    reducedMotion: reduced ? 'reduce' : 'no-preference', colorScheme: 'dark',
    permissions: ['clipboard-read','clipboard-write'],
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.stack));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.setDefaultTimeout(7500);
  try {
    await page.route('**/*', fixture);
    await page.addInitScript(instrument, noGL);
    await page.goto(origin + path);
    await run(page);
    const qa = await page.evaluate(() => window.qa);
    assert.deepEqual([...errors,...qa.errors], [], 'browser/shader errors');
    assert.equal(qa.audio, 0, 'unexpected microphone request');
    console.log('PASS', name);
  } catch (e) {
    failures.push(name);
    console.error('FAIL', name, e, errors);
    if (media) await page.screenshot({path: resolve(media, 'FAIL-' + name + '.png')}).catch(()=>{});
  } finally { await page.context().close(); }
}

async function capture(page, name) {
  if (media) await page.screenshot({path: resolve(media, name + '.png')});
}

async function layout(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 1, 'horizontal overflow by ' + overflow + 'px');
}

async function changeRange(page, selector) {
  const control = page.locator(selector);
  const old = await control.inputValue();
  await control.press('Home');
  if (old === await control.inputValue()) await control.press('End');
  assert.notEqual(await control.inputValue(), old, selector + ' ignored keyboard');
}

async function gallery(page) {
  await page.click('#show-components');
  await page.locator('#demo-nav button').nth(1).click();
  assert.equal(await page.textContent('#demo-name'), 'Пила');
  if (media && page.viewportSize().width === 1440 && await page.evaluate(()=>qa.draws)) {
    await page.mouse.move(0,0);
    await page.waitForTimeout(900);
    await capture(page,'components');
  }
  await page.click('#demo-shape');
  const toggle = page.locator('#demo-switch');
  const from = await toggle.getAttribute('aria-checked');
  await toggle.click();
  assert.notEqual(await toggle.getAttribute('aria-checked'), from);
  await changeRange(page, '#demo-slider');
  await page.click('#demo-menu');
  assert.equal(await page.getAttribute('#demo-menu', 'aria-expanded'), 'true');
  await page.keyboard.press('Escape');
  assert.equal(await page.getAttribute('#demo-menu', 'aria-expanded'), 'false');
  await page.click('#demo-menu');
  await page.locator('#demo-options button').nth(1).click();
  assert.match(await page.textContent('#demo-menu'),/Ромб/);
  await page.click('#demo-open');
  await page.waitForSelector('#demo-modal:modal');
  assert.ok(await page.evaluate(() => document.querySelector('#demo-modal').contains(document.activeElement)));
  await page.keyboard.press('Escape');
  await page.waitForSelector('#demo-modal', {state:'hidden'});
  assert.equal(await page.evaluate(() => document.activeElement.id), 'demo-open');
  await layout(page);
  await page.click('#show-field');
}

async function lab(page) {
  await page.waitForFunction(() => qa.draws > 0 && document.querySelector('#renderer-label').textContent.includes('WebGL2'));
  await layout(page);
  assert.equal(await page.getAttribute('#mic', 'aria-checked'), 'false');
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const before = await theme();
  await capture(page, before);
  await page.click('#theme');
  await page.waitForTimeout(900);
  const after = await theme();
  assert.deepEqual([before,after].sort(), ['dark','light']);
  await capture(page, after);
  await page.click('#theme');
  for (const key of ['ferrofluid','elastic-gel','glass']) {
    const control = page.locator('[data-material="' + key + '"]');
    await control.click();
    assert.equal(await control.getAttribute('aria-pressed'), 'true');
  }
  for (const id of ['attraction','viscosity','elasticity','refraction']) await changeRange(page, '#' + id);
  await page.click('#defaults');
  await page.click('[data-material="ferrofluid"]');
  await page.click('#reset');
  const lens = page.locator('#spec-a');
  const box = await lens.boundingBox();
  const x = box.x+box.width/2, y = box.y+box.height/2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x-90, y+5, {steps:5});
  await page.waitForFunction(x=>document.querySelector('#spec-a').getBoundingClientRect().left < x-30, box.x);
  await page.mouse.up();
  await page.click('#reset');
  await page.click('#pulse');
  await page.click('#merge');
  await page.mouse.move(0,0);
  await page.waitForTimeout(1300);
  await capture(page, 'joined');
  await page.click('#merge');
  await gallery(page);
  for (const quality of ['ultra','balanced','eco','static','auto']) {
    await page.selectOption('#quality',quality);
    assert.equal(await page.inputValue('#quality'),quality);
  }
  await page.click('#export');
  await page.waitForSelector('#export-modal:modal');
  await page.click('#copy-code');
  await page.waitForFunction(()=>document.querySelector('#copy-status').textContent.includes('скопирован'));
  const code = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(code, /MaterialEngine/);
  const [file] = await Promise.all([page.waitForEvent('download'),page.click('#download')]);
  const settings = JSON.parse(await readFile(await file.path(), 'utf8'));
  assert.equal(settings.material,'ferrofluid');
  assert.ok(settings.physics.attraction>0 && settings.optics.refraction>0);
  await page.click('#export-close');
  await page.waitForSelector('#export-modal',{state:'hidden'});
  // Exercise the generated module in the same fixture, resolving the unpublished
  // package name to this checkout as a consumer's bundler would.
  await page.evaluate(async () => {
    const source = document.querySelector('#snippet').textContent.replace("'gravity-field'", "'"+location.origin+"/lib/index.js'");
    const uri = URL.createObjectURL(new Blob([source], {type:'text/javascript'}));
    try { await import(uri); } finally { URL.revokeObjectURL(uri); }
    document.body.lastElementChild.scrollIntoView();
  });
  await page.waitForSelector('body > div[data-gf-renderer="webgl2"] button[data-gf-surface]');
}

async function optics(page) {
  const result = await page.evaluate(async () => {
    const { MaterialRenderer } = await import('/lib/material-renderer.js');
    const canvas = document.createElement('canvas');
    const renderer = new MaterialRenderer(canvas);
    const backdrop = document.createElement('canvas');
    backdrop.width = 260;
    backdrop.height = 140;
    const c = backdrop.getContext('2d');
    for(let i=0; i<260; i+=5) {
      c.fillStyle = i % 10 ? '#cd568d' : '#2ea7ae';
      c.fillRect(i,0,5,140);
    }
    const sample = (merge,group=1,waves=[],refraction=.8) => {
      const shapes = [75,185].map((x,i) => ({x,y:70,width:100,height:100,radius:50,group:i?group:1}));
      renderer.render({width:260,height:140,dpr:1,theme:'dark',quality:'balanced',shapes,backdrop,
        backdropRevision:1,material:{refraction,merge},waves,time:1});
      if (renderer.mode !== 'webgl2') throw Error('WebGL2 unavailable: '+JSON.stringify(qa.errors));
      return canvas.getContext('2d').getImageData(0,0,260,140).data;
    };
    const alpha = frame => frame[4*(260*70+130)+3];
    const change = (a,b) => a.reduce((n,value,i) => n + (Math.abs(value-b[i]) > 4 ? 1:0), 0);
    const separate = sample(0), bridge = sample(1), other = sample(1,2);
    const wave = sample(1,1,[{x:40,y:70,age:.14,strength:1}]);
    const noRefract = sample(1,1,[],0);
    const gl = renderer.buffer.getContext('webgl2');
    if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL draw error');
    // Also link the untouched upstream pair, not just its 0.2 specialization.
    const {VERTEX, FRAGMENT} = await import('/lib/liquid-glass.js');
    const original = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(original,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(original);
    gl.deleteProgram(original);
    const gpu = gl.getExtension('WEBGL_debug_renderer_info');
    const device = gpu ? gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL) : 'not exposed';
    renderer.destroy();
    return {device, alpha:[alpha(separate),alpha(bridge),alpha(other)], ripple:change(bridge,wave),
      refraction:change(bridge,noRefract), created:qa.created, live:qa.live};
  });
  console.log('Readback:', result);
  const [a,b,c] = result.alpha;
  assert.ok(b > Math.max(a,c) + 60, 'no independent same-group bridge');
  assert.ok(result.ripple > 200 && result.refraction > 200);
  assert.ok(result.created.Program && result.created.Texture && result.created.Shader);
  assert.ok(!Object.values(result.live).some(Boolean));
}

async function lifecycle(page) {
  const result = await page.evaluate(async () => {
    const {MaterialEngine, MATERIALS, button} = await import('/lib/index.js');
    const delay = ms => new Promise(resolve => setTimeout(resolve,ms));
    const root = document.body.appendChild(document.createElement('main'));
    root.style.cssText = 'width:560px;height:340px;position:relative;';
    const el = root.appendChild(document.createElement('button'));
    el.style.cssText = 'position:absolute;left:100px;top:100px;width:120px;height:60px;';
    const engine = new MaterialEngine({root, quality:'balanced'});
    const detach = button(engine, el, {id:'item',draggable:true});
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const until = async fn => {
      const start = performance.now();
      while(!fn()) { if(performance.now()-start>7500) throw Error('timeout '+fn+JSON.stringify(engine.stats)); await frame(); }
    };
    await until(() => engine.stats.visible===1);
    const samples = [];
    const draw = engine.renderer.render.bind(engine.renderer);
    engine.renderer.render = f => { samples.push(f.material.merge); return draw(f); };
    const x = el.getBoundingClientRect().left;
    engine.move('item',[80,0]);
    engine.setMaterial('ferrofluid');
    await until(() => !engine.stats.active && samples.length>0);
    const delta = el.getBoundingClientRect().left - x;
    const interpolated = samples.some(v => v>MATERIALS.glass.merge && v<MATERIALS.ferrofluid.merge);
    const settled = samples.at(-1), n = engine.stats.frames;
    await delay(350);
    const idle = engine.stats.frames - n;
    el.hidden = true;
    engine.invalidate();
    await until(() => !engine.stats.visible);
    root.style.marginTop='1400px';
    await until(() => !engine.visible);
    const m = engine.stats.frames;
    engine.pulse(56,60);
    await delay(350);
    const hidden = engine.stats.frames - m;
    detach(); engine.destroy(); engine.destroy();
    root.style.marginTop='0'; el.hidden=false;
    const second = new MaterialEngine({root});
    button(second,el);
    await until(()=>second.stats.visible===1);
    second.destroy();
    return {delta,interpolated,settled,target:MATERIALS.ferrofluid.merge,idle,hidden,live:qa.live,created:qa.created,
      restored:!el.hasAttribute('data-gf-surface') && !root.querySelector('canvas') && !el.style.translate};
  });
  console.log('Lifecycle:',result);
  assert.ok(Math.abs(result.delta - 80)<.5 && result.interpolated && Math.abs(result.settled-result.target)<.001);
  assert.equal(result.idle+result.hidden,0);
  assert.ok(result.restored && result.created.Program>=2 && !Object.values(result.live).some(Boolean));
}

async function benchmark(page) {
  const samples = await page.evaluate(async () => {
    const { MaterialEngine } = await import('/lib/engine.js');
    const root = document.body.appendChild(document.createElement('div'));
    root.style.cssText='width:640px;height:400px;position:relative';
    const engine = new MaterialEngine({root});
    for (let i=0;i<3;i++) {
      const el = root.appendChild(document.createElement('button'));
      el.style.cssText='position:absolute;width:135px;height:135px;top:120px;left:' + (70+i*160) + 'px';
      engine.attach(el,{shape:'circle'});
    }
    const delay = ms => new Promise(resolve => setTimeout(resolve,ms));
    const results=[];
    for(const quality of ['auto','balanced','eco','static','ultra']) {
      engine.setQuality(quality);
      engine.setAudioLevel(.55); // Continuous synthetic signal, no hardware microphone.
      await delay(650);
      const n = engine.stats.frames, t = performance.now(), start = engine.stats.quality;
      await delay(2000);
      const ms = performance.now()-t, frames=engine.stats.frames-n;
      results.push({quality,start,end:engine.stats.quality, mode:engine.stats.renderer,
        visible:engine.stats.visible,ms:Math.round(ms),frames,fps:+(frames*1000/ms).toFixed(2)});
      engine.setAudioLevel(0);
    }
    engine.destroy();
    return results;
  });
  console.table(samples);
  for (const s of samples) {
    assert.equal(s.visible,3);
    if(s.quality==='static') assert.equal(s.frames,0);
    else assert.ok(s.frames>0 && s.mode==='webgl2');
  }
}

async function main() {
  await check('optics',optics,{path:'/probe'});
  await check('lifecycle',lifecycle,{path:'/probe'});
  await check('lab',lab);
  await check('vanilla', async page=>{
    await page.waitForFunction(()=>qa.draws>0);
    await page.selectOption('select','ferrofluid');
    await page.locator('section button').first().click();
    await page.selectOption('select','elastic-gel');
    await page.locator('section button').last().click();
  },{path:'/examples/vanilla/'});
  await check('no-webgl',async page=>{
    await page.waitForSelector('#field[data-gf-renderer="canvas2d"], #field[data-gf-renderer="static"]');
    await capture(page,'fallback');
    await gallery(page);
    assert.equal(await page.evaluate(()=>qa.draws),0);
  },{noGL:true});
  await check('reduced-motion',async page=>{
    await page.waitForSelector('#field[data-gf-quality="static"]');
    assert.ok(await page.locator('#quality').isDisabled());
    assert.ok(await page.locator('#pulse').isDisabled());
    assert.ok(await page.locator('#mic').isDisabled());
    await page.click('#merge');
    await page.waitForTimeout(300);
    const n=await page.evaluate(()=>qa.draws);
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(()=>qa.draws),n);
    assert.equal(await page.getAttribute('#field','data-gf-quality'),'static');
  },{reduced:true});
  for (const width of [390,320]) await check('mobile-'+width,async page=>{
    await page.waitForFunction(()=>qa.draws>0 && document.querySelector('#renderer-label').textContent.includes('WebGL2'));
    await layout(page);
    await capture(page,'mobile-'+width);
    await page.tap('[data-material="ferrofluid"]');
    await gallery(page);
    await page.tap('#export');
    await page.waitForSelector('#export-modal:modal');
    await layout(page);
    await page.tap('#export-close');
  },{phone:width});
  await check('audio', async page=>{
    // A Web Audio oscillator feeds a MediaStreamDestination, never the speakers.
    // No browser hardware permission, microphone, or sound file is involved.
    await page.evaluate(async ()=>{
      const {MaterialEngine}=await import('/lib/engine.js');
      qa.level=0;
      const apply=MaterialEngine.prototype.setAudioLevel;
      MaterialEngine.prototype.setAudioLevel=function(level) {
        qa.level=Math.max(qa.level, level);
        return apply.call(this,level);
      };
      navigator.mediaDevices.getUserMedia=async ()=>{
        const ctx=new AudioContext(), oscillator=ctx.createOscillator(), gain=ctx.createGain();
        gain.gain.value=.08;
        const dest=ctx.createMediaStreamDestination();
        oscillator.connect(gain); gain.connect(dest);
        oscillator.start();
        await ctx.resume();
        qa.track=dest.stream.getAudioTracks()[0];
        window.endTone=()=>{ oscillator.stop(); return ctx.close(); };
        return dest.stream;
      };
    });
    await page.click('#mic');
    await page.waitForFunction(()=>qa.level>.1 && document.querySelector('#mic').getAttribute('aria-checked')==='true');
    const level=await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{value:true,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
      return qa.level;
    });
    await page.waitForFunction(()=>qa.track.readyState==='ended');
    await page.evaluate(async ()=>{ await window.endTone(); delete qa.track; });
    console.log('Synthetic audio peak:',level);
    assert.equal(await page.getAttribute('#mic','aria-checked'),'false');
  });
  await check('adaptive', async page=>{
    // Synthetic 40 ms frame intervals exercise the policy, not the benchmark.
    await page.evaluate(async ()=>{
      let stamp=0;
      const raf=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=cb=>raf(()=>cb(stamp+=40));
      const {MaterialEngine}=await import('/lib/engine.js');
      const root=document.body.appendChild(document.createElement('main'));
      root.style.cssText='width:260px;height:120px';
      const engine=new MaterialEngine({root});
      engine.attach(root.appendChild(document.createElement('button')));
      engine.setAudioLevel(.5);
      window.stopSample=()=>engine.destroy();
    });
    await page.waitForSelector('main[data-gf-quality="eco"]');
    await page.evaluate(()=>window.stopSample());
  },{path:'/probe'});
  await check('benchmark',benchmark,{path:'/probe'});
  assert.deepEqual(failures,[]);
}
try { await main(); } finally { await browser.close(); }
