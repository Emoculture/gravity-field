import {strict as assert} from 'node:assert';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://gravity-inspector.test';
const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
  args:['--disable-gpu','--enable-unsafe-swiftshader','--enable-webgl']});
async function open({width=1120,height=740,vibration=true,reducedMotion='no-preference'}={}){
  const page=await browser.newPage({viewport:{width,height},reducedMotion});
  await page.addInitScript(active=>{
    window.hapticLog=[];
    Object.defineProperty(navigator,'vibrate',{configurable:true,value:active?x=>{window.hapticLog.push(x);return true;}:undefined});
  },vibration);
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    const path=resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
    const contentType={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2'}[extname(path)];
    if(url.origin!==origin||!path.startsWith(root+sep)||!contentType)return route.abort();
    return route.fulfill({path,contentType});
  });
  await page.goto(origin+'/developer/');
  await page.getByRole('heading',{name:'Gravity Inspector'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.gfi-stage').dataset.gfRenderer);
  return [page,errors];
}
try{
  const [page,errors]=await open();
  const stage=page.locator('.gfi-stage');
  assert.equal(await stage.getAttribute('data-gf-renderer'),'webgl2');
  await page.waitForFunction(()=>document.querySelector('select').options.length===3&&
    document.querySelectorAll('.gf-inspector-hitbox').length>=2);
  const overlay=await page.locator('.gf-inspector-overlay').evaluate(el=>getComputedStyle(el).pointerEvents);
  assert.equal(overlay,'none');
  await page.getByLabel('Surface',{exact:true}).selectOption('Lens A');
  const box=await page.getByRole('button',{name:'Drag lens A'}).boundingBox();
  const oldX=await page.locator('.gf-inspector-hitbox').first().getAttribute('x');
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width/2+68,box.y+box.height/2,{steps:10});
  await page.mouse.up();
  await page.waitForFunction(x=>Math.abs(Number(document.querySelector('.gf-inspector-hitbox').getAttribute('x'))-Number(x))>20,oldX);
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Export JSON'}).click();
  const snapshot=JSON.parse(await readFile(await (await download).path(),'utf8'));
  assert.equal(snapshot.schema,'gravity-field.inspector/v1');
  assert.equal(snapshot.performance.renderer,'webgl2');
  assert.equal(snapshot.surfaces.filter(x=>x.hit).length,2);
  assert.ok(snapshot.surfaces[0].hit.x>Number(oldX)+20);
  assert.ok(snapshot.parameters.fusion.enabled);
  const haptics=page.getByRole('checkbox',{name:'Haptic feedback'});
  const press=page.getByRole('button',{name:'Tap'});
  const hapticCount=()=>page.evaluate(()=>hapticLog.length);
  assert.equal(await haptics.isChecked(),false);
  await press.click();assert.equal(await hapticCount(),0);
  await haptics.check();assert.equal(await hapticCount(),1);
  await press.click();assert.equal(await hapticCount(),2);
  await press.evaluate(el=>el.click());assert.equal(await hapticCount(),2);
  await page.getByRole('slider').press('End');assert.equal(await hapticCount(),3);
  await haptics.uncheck();
  const off=await hapticCount();await press.click();assert.equal(await hapticCount(),off);
  assert.deepEqual(errors,[]);
  console.log('PASS developer WebGL2 lens + live Inspector outlines, real export and trusted optional haptics');
  for(const [options,reduced] of [[{width:390,height:720,vibration:false},false],[{width:390,height:720,reducedMotion:'reduce'},true]]){
    const [page,errors]=await open(options);
    if(reduced){
      await page.getByRole('checkbox',{name:'Haptic feedback'}).check();
      await page.getByRole('button',{name:'Tap'}).click();
      assert.equal(await page.evaluate(()=>hapticLog.length),0);
      assert.equal(await page.locator('.gfi-stage').getAttribute('data-gf-renderer'),'static');
    }else{
      assert.equal(await page.getByRole('checkbox',{name:'Haptic feedback'}).isDisabled(),true);
    }
    const sw=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
    assert.ok(sw[0]<=sw[1]);
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('PASS 390px mobile unsupported and reduced-motion fallbacks; no horizontal overflow');
}finally{await browser.close();}
