// Optional Playwright smoke: node tests/studio-browser.mjs. Only reads this
// checkout. Simulated localhost, no live mic, remote origin or media download.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const origin='http://127.0.0.1:4173';
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM_PATH||undefined,
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']
});

function tone(){
  const rate=24000,count=rate*3,data=Buffer.alloc(44+2*count);
  data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8);
  data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);
  data.writeUInt32LE(rate,24);data.writeUInt32LE(rate*2,28);data.writeUInt16LE(2,32);
  data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(2*count,40);
  for(let i=0;i<count;i++)data.writeInt16LE(Math.round(15000*Math.sin(i*2*Math.PI*400/rate)),44+2*i);
  return data;
}

async function fixture(fallback){
  const p=await browser.newPage({viewport:{width:1250,height:808},permissions:['clipboard-read','clipboard-write']});
  p.setDefaultTimeout(12000);
  const errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  await p.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    const relative=url.pathname==='/studio/'?'/studio/index.html':decodeURIComponent(url.pathname);
    const path=resolve(root,'.'+relative);
    const contentType={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}[extname(path)];
    if(!path.startsWith(root.replace(/\/$/,'')+sep)||!contentType)return route.abort();
    return route.fulfill({path,contentType});
  });
  if(fallback)await p.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(t,...a){return t==='webgl2'?null:get.call(this,t,...a)};
  });
  await p.goto(origin+'/studio/');
  await p.waitForSelector('#lens[data-gf-drawn]');
  assert.equal(await p.locator('#stage').getAttribute('data-gf-renderer'),fallback?'canvas2d':'webgl2');
  assert.deepEqual(await p.evaluate(()=>{
    const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);
    return ids.filter((id,i)=>ids.indexOf(id)!==i);
  }),[]);
  const el=id=>p.locator('#'+id),click=id=>el(id).click(),val=id=>el(id).inputValue();
  const range=(id,value)=>el(id).evaluate((o,a)=>{
    o.value=a;
    o.dispatchEvent(new Event('input',{bubbles:true}));
    o.dispatchEvent(new Event('change',{bubbles:true}));
  },value);
  if(!fallback){
    await click('ripple');await click('morph');
    await p.waitForFunction(()=>parseFloat(document.querySelector('#lens').style.borderRadius)<28);
    await click('theme');await click('reset');
    for(const width of [960,390,320]){
      await p.setViewportSize({width,height:810});
      // A compositor resize can deliver its viewport before the CSS layout.
      // Polling in RAF measures the visible layout, not the stale prepaint box.
      await p.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth&&
        [...document.querySelectorAll('header button,#quality,#presets button')].every(e=>e.getBoundingClientRect().right<=innerWidth+1),{},{timeout:1300});
    }
  }else{
    await click('theme');await p.locator('[data-material=ferrofluid]').click();await range('mass','3');
    assert.equal(await val('mass'),'3');await click('undo');assert.notEqual(await val('mass'),'3');
    await click('redo');assert.equal(await val('mass'),'3');
    await click('layers-section summary');await click('layers button:last-child');await range('depth','0.78');
    await click('depth-enabled');await click('light-enabled');await click('ripple-enabled');
    assert.ok(await el('ripple').isDisabled());await click('ripple-enabled');
    await range('seek','390');await click('add-key');await range('approach','43');await click('remove-key');
    await click('playback');
    await p.waitForFunction(()=>+document.querySelector('#seek').value>390);
    if(await el('playback').getAttribute('aria-pressed')==='true')await click('playback');
    await click('save');await el('name').fill('Линза');await click('store button[type=submit]');
    assert.equal(await val('saved'),'0');
    await click('export');const preset=await val('code');assert.equal(JSON.parse(preset).layers[2].depth,.78);
    for(const i of [2,3,4]){
      await click('formats button:nth-child('+i+')');
      const code=await val('code');assert.match(code,/engine.setFusion/);await click('copy');
      assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),code);
    }
    await p.keyboard.press('Escape');await click('revert');
    await el('file').setInputFiles({name:'config.json',mimeType:'application/json',buffer:Buffer.from(preset)});
    await p.waitForFunction(()=>document.querySelector('#mass').value==='3');
    await el('quality').selectOption('static');assert.ok(await el('playback').isDisabled());
    await el('quality').selectOption('eco');
    await p.locator('details:last-child summary').click();await click('test-tone');
    assert.ok(await el('meter').evaluate(m=>m.value>.7));
    await el('track').setInputFiles({name:'test.wav',mimeType:'audio/wav',buffer:tone()});
    await p.waitForFunction(()=>document.querySelector('#music').currentTime>.1&&document.querySelector('#meter').value>.05);
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.waitForFunction(()=>document.querySelector('#playback').disabled);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS Studio',fallback?'Canvas2D, state, animation, local audio, formats and clipboard':'WebGL2, lens morph, narrow layouts');
  await p.context().close();
}
try{await fixture(true);await fixture(false)}finally{await browser.close()}
