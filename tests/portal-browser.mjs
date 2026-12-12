// Local, isolated browser acceptance. Optional GF_SHOTS=1 saves visual checks to /tmp.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {extname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {items,getPreset} from '../marketplace/catalog.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const origin='http://127.0.0.1:4173';
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM_PATH||undefined,
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']
});

async function run(small){
  const page=await browser.newPage({viewport:{width:small?390:1310,height:845},
    reducedMotion:small?'reduce':'no-preference',permissions:['clipboard-write','clipboard-read']});
  const errors=[];
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)});
  page.setDefaultTimeout(9000);
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    const relative=decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':'');
    const path=resolve(root,'.'+relative);
    const contentType={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2'}[extname(path)];
    if(!path.startsWith(root)||!contentType)return route.abort();
    return route.fulfill({path,contentType});
  });
  const click=selector=>page.locator(selector).click();
  const shot=async label=>{
    if(process.env.GF_SHOTS)await page.screenshot({path:'/tmp/gfportal-'+label+(small?'-phone':'')+'.png'});
  };
  await page.goto(origin+'/portal/');
  await page.waitForSelector('#field [data-gf-drawn]');
  if(!small)assert.equal(await page.locator('#field').getAttribute('data-gf-renderer'),'webgl2');
  await shot('start');
  assert.equal(await page.locator('#chapters a').count(),9);
  for(const id of ['installation','api','components','materials','physics','windows','plans','playground']){
    await click('#chapters [href="#'+id+'"]');
    await page.waitForSelector('#chapters [href="#'+id+'"][aria-current]');
    assert.ok((await page.locator('#body').textContent()).length>120);
  }
  await click('#language');
  await page.waitForSelector('#snippet');
  assert.equal(await page.locator('#title').textContent(),'Interactive Playground');
  await page.selectOption('#material','ferrofluid');
  await page.selectOption('#shape','capsule');
  await page.locator('#viscosity').focus();
  await page.keyboard.press('End');
  await page.waitForSelector('#field[data-shape=capsule] [data-piece][data-gf-drawn]');
  assert.equal(await page.locator('#field [data-piece]:visible').count(),1);
  const js=await page.locator('#snippet').textContent();
  assert.match(js,/"viscosity": 1/);
  assert.match(js,/ferrofluid/);
  assert.match(js,/capsule/);
  await page.locator('.example button').last().click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),js);
  await click('#mode');await page.waitForSelector('#snippet');
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  await page.waitForSelector('#field[data-shape=capsule] [data-piece][data-gf-drawn]');
  await shot('play');
  await page.locator('#find').fill('Windows Integration');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#chapters [href="#windows"][aria-current]');
  await click('#market-link');await page.waitForSelector('#field [data-gf-drawn]');
  await page.waitForSelector('#stats:not(:empty)');await shot('catalog');
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  for(const id of ['materials','themes','components','physics','animation']){
    await click('[data-category="'+id+'"]');
    assert.equal(await page.locator('#options [data-id]').count(),items.filter(x=>x.category===id).length);
  }
  if(!small){
    await click('#play');assert.equal(await page.locator('#play').getAttribute('aria-pressed'),'true');
    await click('#reset');assert.equal(await page.locator('#play').getAttribute('aria-pressed'),'false');
  }else{
    assert.equal(await page.locator('#play').isDisabled(),true);
  }
  await click('[data-category=themes]');await click('[data-id=polar]');
  const preset=getPreset('polar');
  const save=page.waitForEvent('download');await click('#download');
  const data=await (await save).createReadStream(),parts=[];
  for await(const part of data)parts.push(part);
  assert.deepEqual(JSON.parse(Buffer.concat(parts)),preset);
  assert.equal(await page.locator('#name').textContent(),preset.name);
  if(small){
    await page.setViewportSize({width:320,height:680});await shot('narrow');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await click('#open-studio');
  await page.waitForFunction(()=>document.querySelector('#material')?.textContent==='Polar');
  assert.equal(await page.locator('#thickness').inputValue(),String(preset.thickness));
  assert.deepEqual(errors,[]);
  console.log('PASS',small?'390/320 reduced motion':'1310 WebGL2','portal navigation, playground, marketplace and Studio import');
  await page.close();
}
try{await run(false);await run(true)}finally{await browser.close()}
