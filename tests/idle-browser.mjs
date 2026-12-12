// Playwright, test-only. All app and fixture requests resolve against the local tree.
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'http://127.0.0.1:4173';
const media = process.env.GF_SCREENSHOTS;
const failures = [];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--disable-gpu', '--enable-unsafe-swiftshader', '--enable-webgl'],
});
if (media) await mkdir(media, {recursive:true});
console.log('Chromium', browser.version());

async function serve(route) {
  const url = new URL(route.request().url());
  if (url.origin !== origin) return route.abort();
  if (url.pathname === '/probe') return route.fulfill({ contentType:'text/html', body:
    '<!doctype html><meta charset="utf-8"><style>main{width:320px;height:120px;position:relative}' +
    'section{position:absolute;top:10px;width:132px;height:96px;left:8px;overflow:auto;border-radius:20px}' +
    'section+section{left:177px}input{width:60px}</style>' +
    '<main><section data-gravity-window="a"><input><div style="height:300px"></div></section>' +
    '<section data-gravity-window="b"><button>Test</button></section></main>' });
  const path = resolve(root, '.' + decodeURIComponent(url.pathname) + (url.pathname.endsWith('/') ? 'index.html' : ''));
  const contentType = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}[extname(path)];
  if (!path.startsWith(resolve(root)+sep) || !contentType) return route.abort();
  return route.fulfill({path,contentType});
}
async function shot(page, name) {
  if (media) await page.screenshot({path:resolve(media,name+'.png')});
}
async function test(name, fn, {width=900,height=680, reduced=false, gl=false, virtual=false, demo=false, touch=false}={}) {
  if (process.env.GF_TEST && !name.includes(process.env.GF_TEST)) return;
  const page = await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,
    reducedMotion:reduced?'reduce':'no-preference',colorScheme:'dark'});
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', e=>errors.push(e.stack));
  page.on('console', m=>{if(m.type()==='error')errors.push(m.text());});
  try {
    await page.route('**/*',serve);
    if (!gl) await page.addInitScript(()=>{
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(name,...args) {
        return name.includes('webgl') ? null : get.call(this,name,...args);
      };
    });
    if (virtual) {
      const t = Date.UTC(2026,0,1,12);
      await page.clock.install({time:new Date(t)});
      await page.clock.pauseAt(new Date(t+1000));
    }
    await page.goto(origin+(demo?'/desktop/':'/probe'));
    if (virtual) await page.clock.runFor(64);
    if (demo) await page.waitForSelector('#desktop[data-gf-renderer]');
    await fn(page);
    assert.deepEqual(errors,[]);
    console.log('PASS',name);
  } catch(e) {
    failures.push(name);
    console.error('FAIL',name,e,errors);
    await shot(page,'FAIL-'+name).catch(()=>{});
  } finally { await page.context().close(); }
}

const mixer = '[data-gravity-window=mixer]';
async function generator(page) {
  const {width,height} = page.viewportSize();
  const tap = async selector => (width < 900 ? page.tap(selector) : page.click(selector));
  await page.waitForFunction(()=>document.querySelector('[data-gravity-window=mixer]').style.width);
  await page.evaluate(async()=>{
    const {engine} = await import('/desktop/desktop.js');
    window.pulses=0;
    const pulse=engine.pulse.bind(engine);
    engine.pulse=(...args)=>{window.pulses++;return pulse(...args);};
  });
  const geometry = () => page.evaluate(()=>{
    const rect=el=>el.getBoundingClientRect();
    const panel=document.querySelector('[data-gravity-window=mixer]');
    const body=panel.querySelector('.tone'), box=rect(panel);
    const transport=panel.querySelector('#pulse').closest('.transport');
    const actions=['#switch','#pulse'].map(id=>{
      const el=panel.querySelector(id), r=rect(el);
      const points=[[.5,.5],[.12,.5],[.88,.5]];
      return {id,inside:r.left>=box.left-1&&r.right<=box.right+1&&r.top>=box.top-1&&r.bottom<=box.bottom+1&&
        r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.top>=0,
        clickable:points.every(([k,l])=>el.contains(document.elementFromPoint(r.x+k*r.width,r.y+l*r.height)))};
    });
    return {actions,overflow:body.scrollWidth-body.clientWidth,scroll:body.scrollHeight-body.clientHeight,
      top:body.scrollTop,vin:rect(body).bottom<=rect(transport).top+1,dock:rect(transport).bottom<=rect(document.querySelector('#dock')).top+1,
      page:document.documentElement.scrollWidth-innerWidth,footer:rect(transport).y-box.y};
  });
  const check = ({actions,overflow,vin,dock,page})=>{
    assert.ok(overflow<=1&&page<=1,'horizontal overflow');
    assert.ok(vin&&dock,'content or dock overlaps transport');
    for(const action of actions)assert.ok(action.inside&&action.clickable,JSON.stringify(action));
  };
  await page.waitForTimeout(330);
  const before=await geometry();
  console.log('Layout',width,height,before);
  check(before);
  await shot(page,'generator-'+width+'x'+height);
  if([320,640,844].includes(width))assert.ok(before.scroll>1,"expected inner scroll on compact layout");
  if(before.scroll>1){
    const scroller=page.locator(mixer+' .tone');
    const r=await scroller.boundingBox();
    if(width<900){
      const session=await page.context().newCDPSession(page);
      for(let j=0;j<=6;j++)await session.send('Input.dispatchTouchEvent',{
        type:j?'touchMove':'touchStart',touchPoints:[{x:r.x+r.width*.5,y:r.y+r.height*(.86-j*.12),id:1}]});
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await session.detach();
    }else{
      await page.mouse.move(r.x+r.width/2,r.y+r.height/2);
      await page.mouse.wheel(0,320);
    }
    await page.waitForFunction(()=>document.querySelector('.tone').scrollTop>0);
    await scroller.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    const after=await geometry();
    check(after);
    assert.ok(Math.abs(after.footer-before.footer)<1.5,'footer moved with scroll');
    await shot(page,'generator-bottom-'+width+'x'+height);
  }
  await tap('#switch');
  assert.equal(await page.getAttribute('#switch','aria-checked'),'true');
  await tap('#switch');
  assert.equal(await page.getAttribute('#switch','aria-checked'),'false');
  const pulses=await page.evaluate(()=>window.pulses);
  await tap('#pulse');
  assert.ok(await page.evaluate(()=>window.pulses)>pulses,'impulse not sent');
}

async function mount(page, renderer=false) {
  await page.evaluate(async useRenderer=>{
    const {createGravityIdle}=await import('/lib/gravity-idle.js');
    const stage=document.querySelector('main');
    const sections=stage.querySelectorAll('section');
    if(useRenderer){
      const {MaterialEngine}=await import('/lib/engine.js');
      window.engine=new MaterialEngine({root:stage,quality:'balanced'});
      sections.forEach((s,i)=>engine.attach(s,{direct:true,group:-1,radius:20,id:'surface'+i}));
    }
    window.idle=createGravityIdle(stage,{engine:window.engine});
    window.activity=()=>Object.fromEntries(idle.snapshot().map(r=>[r.id,r]));
  },renderer);
}
const records=page=>page.evaluate(()=>activity());
async function state(page, a, b) {
  const snapshot=await records(page);
  assert.deepEqual([snapshot.a.state,snapshot.b.state],[a,b]);
  assert.deepEqual(await page.locator('section').evaluateAll(nodes=>nodes.map(el=>el.dataset.gravityIdle)),[a,b]);
  return snapshot;
}
async function independent(page) {
  await mount(page);
  const a='[data-gravity-window=a]', b='[data-gravity-window=b]';
  const settings=await page.evaluate(()=>idle.settings());
  assert.equal(settings.idleMs,30000);
  assert.equal(settings.durationMs,2500);
  assert.equal(settings.intensity,.65);
  await state(page,'idle','idle');
  await page.mouse.move(55,60);
  await page.clock.runFor(64);
  await state(page,'idle','idle');
  await page.mouse.click(55,60);
  await page.clock.runFor(450);
  assert.equal((await state(page,'active','idle')).a.activity,.65);
  await page.clock.fastForward(9550);
  await page.press(b+' button','ArrowRight');
  await page.clock.runFor(450);
  await page.clock.fastForward(19549);
  let sample=await state(page,'active','active');
  assert.equal(sample.a.activity,.65);
  assert.equal(sample.b.activity,.65);
  await page.clock.runFor(1);
  sample=await state(page,'idle','active');
  assert.equal(sample.a.activity,.65);
  const fade=[.65];
  for(let i=0;i<5;i++){
    await page.clock.runFor(500);
    sample=await state(page,'idle','active');
    assert.equal(sample.b.activity,.65);
    fade.push(sample.a.activity);
  }
  await page.clock.runFor(20);
  assert.equal((await records(page)).a.activity,0);
  assert.ok(fade[2]>0&&fade[2]<.65&&fade[4]>0&&fade.every((n,i)=>!i||n<=fade[i-1]));
  console.log('Work sampled every 500 ms after timeout',fade.map(x=>+x.toFixed(5)));
  await page.clock.fastForward(7480);
  await page.clock.runFor(2520);
  await state(page,'idle','idle');
  for(const [name,selector] of [['wheel',a],['scroll',a],['input',a+' input'],['change',a+' input'],['keydown',a+' input'],['contextmenu',a]]) {
    await page.dispatchEvent(selector,name,{bubbles:name!=='scroll'});
    const first=(await state(page,'active','idle')).a;
    await page.clock.fastForward(29600);
    await page.dispatchEvent(selector,name,{bubbles:name!=='scroll'});
    await page.clock.fastForward(410);
    const second=(await state(page,'active','idle')).a;
    assert.ok(second.lastAt>first.lastAt,name+' should extend the deadline');
    await page.evaluate(()=>idle.reset());
  }
  await page.mouse.move(90,65); await page.mouse.down();
  await page.clock.fastForward(40000);
  await state(page,'active','idle');
  await page.mouse.move(360,165); await page.mouse.up();
  await page.clock.fastForward(29999);
  await state(page,'active','idle');
  await page.clock.runFor(1210);
  const mid=(await state(page,'idle','idle')).a.activity;
  await page.dispatchEvent(a,'wheel');
  const again=(await state(page,'active','idle')).a.activity;
  assert.ok(Math.abs(mid-again)<.02,'interrupted fade should continue smoothly');
  await page.clock.runFor(450);
  assert.equal((await records(page)).a.activity,.65);
  await page.evaluate(()=>{document.querySelector('section').hidden=true;});
  assert.equal((await state(page,'idle','idle')).a.activity,0);
  await page.evaluate(()=>{
    document.querySelector('section').hidden=false;
    const c=document.createElement('section');c.dataset.gravityWindow='c';
    document.querySelector('main').append(c);
  });
  assert.equal((await records(page)).c.state,'idle');
  await page.evaluate(()=>document.querySelector('[data-gravity-window=c]').remove());
  assert.equal((await records(page)).c,undefined);
  await page.evaluate(()=>idle.destroy());
  await page.clock.fastForward(35000);
  assert.equal(await page.locator('[data-gravity-idle]').count(),0);
  assert.deepEqual(await records(page),{});
  assert.equal(await page.locator(a).evaluate(el=>el.style.getPropertyValue('--gravity-work')),'');
}

async function reduced(page) {
  await mount(page);
  await page.dispatchEvent('input','input');
  assert.equal((await records(page)).a.activity,.65);
  await page.clock.fastForward(30000);
  assert.equal((await records(page)).a.activity,0);
  await page.evaluate(()=>idle.set({intensity:.24,idleMs:5000}));
  await page.dispatchEvent('input','change');
  assert.equal((await records(page)).a.activity,.24);
  await page.clock.fastForward(5000);
  assert.equal((await records(page)).a.activity,0);
}

async function integrated(page) {
  await page.evaluate(async()=>{
    window.demo=await import('/desktop/desktop.js');
    window.activity=()=>Object.fromEntries(demo.idle.snapshot().map(r=>[r.id,r]));
  });
  const active=async (...expected)=>{
    const rows=await records(page);
    const ids=Object.values(rows).filter(r=>r.state==='active').map(r=>r.id);
    assert.deepEqual(ids.sort(),expected.sort(),JSON.stringify(rows));
  };
  const options=()=>page.evaluate(()=>demo.idle.settings());
  const mixerWidth=()=>page.evaluate(()=>demo.windows.snapshot().find(w=>w.id==='mixer').rect.width);
  const fields=async()=>[await page.inputValue('#idle-time'),await page.inputValue('#idle-intensity')];
  await active();
  await page.press('#dock [data-value=settings]','Enter');
  await active('settings');
  assert.deepEqual(await fields(),['30','65']);
  await page.press('#idle-time','Home');
  await page.press('#idle-intensity','End');
  assert.deepEqual(await fields(),['5','100']);
  const settings=await options();
  assert.equal(settings.idleMs,5000);
  assert.equal(settings.intensity,1);
  await page.clock.fastForward(480);
  await active('settings');
  assert.equal((await records(page)).settings.activity,1);
  await page.press('#export','Enter');
  const code=await page.textContent('#snippet');
  assert.match(code,/createGravityIdle\(workspace/);
  const match=code.match(/const options = ([\s\S]+?);\n/);
  assert.deepEqual(JSON.parse(match[1]).idle,settings);
  const [file]=await Promise.all([page.waitForEvent('download'),page.press('#download','Enter')]);
  const data=JSON.parse(await readFile(await file.path(),'utf8'));
  assert.deepEqual(data.idle,settings);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#export-modal',{state:'hidden'});
  await page.clock.fastForward(800);
  await page.press('#defaults','Enter');
  assert.deepEqual(await fields(),['30','65']);
  assert.equal((await options()).idleMs,30000);
  assert.equal((await options()).intensity,.65);
  await page.press('[data-gravity-window=settings] [data-gravity-window-action=close]','Enter');
  await page.clock.fastForward(640);
  await active();
  // A later mixer log entry must not re-arm an already scrolled journal.
  await page.locator('#log-list').evaluate(el=>{el.scrollTop=70;});
  await page.waitForTimeout(100);
  await active('journal');
  await page.clock.fastForward(30000);
  await page.clock.fastForward(2600);
  await active();
  const oldWidth=await mixerWidth();
  await page.press(mixer+' [data-gravity-resize]','Shift+ArrowLeft');
  assert.equal(await mixerWidth(),oldWidth-28);
  await page.clock.fastForward(750);
  await page.waitForTimeout(100);
  await active('mixer');
  const before=await records(page);
  assert.equal(before.mixer.activity,.65);
  await page.clock.fastForward(26000);
  await page.press(mixer+' [data-gravity-resize]','ArrowRight');
  await page.clock.fastForward(5100);
  await active('mixer');
  assert.ok((await records(page)).mixer.lastAt>before.mixer.lastAt);
  await page.press('#reset','Enter');
  await active();
}

async function optical(page,mode) {
  await mount(page,true);
  await page.clock.runFor(350);
  await page.evaluate(()=>idle.set({idleMs:5000}));
  assert.equal(await page.evaluate(()=>engine.stats.mode),mode);
  // Read two separate areas of the same offscreen-composited canvas. The
  // second surface never receives an event and acts as the local control.
  await page.evaluate(()=>{
    window.pixels=()=>{
      const ctx=engine.canvas.getContext('2d');
      return [16,185].map(x=>Array.from(ctx.getImageData(x,18,116,80).data));
    };
    window.delta=(a,b)=>a.map((xs,i)=>xs.reduce((sum,n,j)=>sum+Math.abs(n-b[i][j]),0));
    window.measure=()=>({id:engine.material,motion:activity(),change:delta(initial,pixels())});
  });
  for (const id of ['glass','ferrofluid','elastic-gel']){
    await page.evaluate(id=>engine.setMaterial(id),id);
    await page.clock.runFor(1000);
    await page.evaluate(()=>{window.initial=pixels();});
    await page.dispatchEvent('input','input');
    await page.clock.runFor(600);
    const active=await page.evaluate(()=>measure());
    assert.equal(active.id,id);
    assert.equal(active.motion.a.activity,.65);
    assert.ok(active.change[0]>1000,id+' missing local optical response '+JSON.stringify(active));
    assert.equal(active.change[1],0,id+' changed untouched neighbour');
    await page.clock.fastForward(4400);
    await page.clock.runFor(2650);
    const restored=await page.evaluate(()=>measure());
    assert.equal(restored.id,id);
    assert.equal(restored.motion.a.activity,0);
    assert.deepEqual(restored.change,[0,0],id+' should restore the baseline');
    console.log(mode,id,'absolute RGBA deltas',active.change,'restored',restored.change);
  }
  const frames=await page.evaluate(()=>engine.stats.frames);
  await page.clock.runFor(800);
  assert.equal(await page.evaluate(()=>engine.stats.frames),frames);
  await page.evaluate(()=>{idle.destroy();engine.destroy();});
}
try {
  await test('integrated',integrated,{demo:true,virtual:true,width:1170,height:800});
  await test('clocks',independent,{virtual:true});
  await test('reduced',reduced,{virtual:true,reduced:true});
  for(const [width,height] of [[320,568],[390,844],[640,360],[844,390],[1280,800]]){
    await test('generator-'+width,generator,{demo:true,width,height,touch:width<900});
  }
  for(const mode of ['canvas2d','webgl2']){
    await test(mode,page=>optical(page,mode),{virtual:true,gl:mode==='webgl2'});
  }
  assert.deepEqual(failures,[]);
} finally { await browser.close(); }
