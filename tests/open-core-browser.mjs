import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {join,resolve,extname,sep} from 'node:path';
import {writeEdition} from '../scripts/open-core-build.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const parent=await mkdtemp(join(tmpdir(),'gf06-browser-'));
const args=['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args});
const origin='https://edition-isolated.test';
const content={'.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.js':'text/javascript;charset=utf-8','.svg':'image/svg+xml'};
async function fixture(edition,viewport,staticMode=false){
  const root=join(parent,edition);
  const page=await browser.newPage({viewport,isMobile:viewport.width<500,hasTouch:viewport.width<500,
    reducedMotion:staticMode?'reduce':'no-preference'});
  page.setDefaultTimeout(15000);
  const errors=[],missing=[],external=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',async r=>{
    try {
      const url=new URL(r.request().url());
      if(url.origin!==origin){external.push(url.href);return await r.abort();}
      let path=resolve(root,'.'+url.pathname);
      if(!path.startsWith(root+sep)&&path!==root)throw new Error('Bad origin');
      if((await stat(path)).isDirectory())path=join(path,'index.html');
      await r.fulfill({body:await readFile(path),contentType:content[extname(path)]});
    } catch {missing.push(r.request().url());await r.fulfill({status:404,body:''});}
  });
  return {page,errors,missing,external};
}
try {
  const editions=process.env.GF06_TEST_EDITION?[process.env.GF06_TEST_EDITION]:['free','pro'];
  for(const edition of editions)await writeEdition(edition,join(parent,edition));
  if(editions.includes('free')){
  for(const viewport of [{width:1280,height:840},{width:320,height:680}]){
    const {page,errors,missing,external}=await fixture('free',viewport);
    await page.goto(origin+'/');
    await page.waitForSelector('#stage[data-gf-renderer=webgl2]');
    assert.equal(await page.locator('#sample').getAttribute('data-gravity-idle'),'idle');
    await page.getByRole('slider',{name:'Свет'}).press('ArrowRight');
    assert.match(await page.locator('#preset').textContent(),/"intensity": 1.05/);
    const surface=page.locator('#sample');
    await page.getByRole('button',{name:'Капсула'}).click();
    assert.equal(await page.getByRole('button',{name:'Капсула'}).getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:'Пустить волну'}).click();
    await page.getByRole('button',{name:'Светлая тема'}).click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),viewport.width);
    assert.deepEqual(errors,[]);
    assert.deepEqual(missing.filter(x=>!x.endsWith('/favicon.ico')),[]);
    assert.deepEqual(external,[]);
    if(viewport.width===1280&&process.env.GF06_FREE_SCREENSHOT)
      await page.screenshot({path:process.env.GF06_FREE_SCREENSHOT,fullPage:true});
    await page.close();
    console.log('PASS isolated Free WebGL2, keyboard light, theme, morph, ripple, Idle, viewport',viewport);
  }
  const offline=await fixture('free',{width:390,height:790},true);
  await offline.page.goto(origin+'/');
  await offline.page.waitForSelector('#stage[data-gf-renderer=static]');
  assert.deepEqual(offline.errors,[]);
  await offline.page.close();
  console.log('PASS Free reduced motion static');
  }
  if(editions.includes('pro')){
  const pro=await fixture('pro',{width:1280,height:850});
  for(const path of ['studio/','portal/','marketplace/','examples/sdk/']){
    await pro.page.goto(origin+'/'+path);
    if(path==='studio/')await pro.page.waitForSelector('#stage[data-gf-renderer=webgl2]');
    await pro.page.waitForLoadState('networkidle');
  }
  assert.deepEqual(pro.errors,[]);
  assert.deepEqual(pro.missing.filter(x=>!x.endsWith('/favicon.ico')),[]);
  assert.deepEqual(pro.external,[]);
  await pro.page.close();
  console.log('PASS isolated Pro Studio WebGL2, docs, catalog and SDK sample');
  }
} finally {await browser.close();await rm(parent,{recursive:true,force:true});}
