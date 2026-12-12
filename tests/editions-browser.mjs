import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,statSync} from 'node:fs';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
const host='https://edition.example';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const mimes={'.html':'text/html;charset=UTF-8','.css':'text/css;charset=UTF-8','.js':'text/javascript;charset=UTF-8','.svg':'image/svg+xml'};
try{
  for(const viewport of [{width:1280,height:840},{width:320,height:680}]){
    const p=await browser.newPage({viewport,isMobile:viewport.width<400,hasTouch:viewport.width<400,reducedMotion:viewport.width<400?'reduce':'no-preference'});
    p.setDefaultTimeout(16000);
    const errors=[],posts=[];p.on('pageerror',err=>errors.push(err.message));
    p.on('request',req=>{if(req.method()!=='GET'||!req.url().startsWith(host+'/'))posts.push(req.url());});
    await p.route(host+'/**',async route=>{
      try{
        const path=resolve(root,'.'+new URL(route.request().url()).pathname);
        if(!path.startsWith(root+sep))throw new Error('outside');
        const file=statSync(path).isDirectory()?resolve(path,'index.html'):path;
        await route.fulfill({body:readFileSync(file),contentType:mimes[extname(file)]||'application/octet-stream'});
      }catch{await route.fulfill({status:404,body:''});}
    });
    await p.goto(host+'/studio/');
    await p.waitForSelector('main.studio-native');
    const more=p.locator('#studio-more');
    await more.focus();await more.press('Enter');
    await p.locator('[data-value=license]').click();
    await p.waitForSelector('#studio-tools-dialog[open] [role=status]');
    const dialog=p.locator('#studio-tools-dialog');
    assert.match(await dialog.locator('[role=status]').innerText(),/Выдача лицензий не настроена/);
    assert.equal(await dialog.locator('thead th').allTextContents().then(row=>row.slice(1).join('/')),'Free/Pro');
    assert.equal(await dialog.locator('input[type=file]').count(),0);
    const size=await dialog.evaluate(e=>({content:e.scrollWidth,box:e.clientWidth,body:document.documentElement.scrollWidth}));
    assert(size.content<=size.box+1&&size.body<=viewport.width+1,JSON.stringify(size));
    await dialog.getByRole('button',{name:'Попробовать Pro'}).click();
    await dialog.waitFor({state:'hidden'});
    await more.click();
    await p.locator('[data-value=inspector]').click();
    await p.waitForSelector('#studio-tools-dialog[open]');
    assert.equal(await dialog.getByText('Включите локальный предпросмотр Pro',{exact:false}).count(),0);
    await p.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await p.goto(host+'/portal/?lang=en#plans');
    await p.getByText('Free vs Pro',{exact:true}).first().waitFor();
    assert.match(await p.locator('body').innerText(),/including use in commercial apps/);
    assert.deepEqual(errors,[]);assert.deepEqual(posts,[]);
    console.log('PASS private Studio license state, accessible menu, unlocked preview, RU/EN portal',viewport);
    if(process.env.GF06_SCREENSHOT&&viewport.width===1280){
      await p.goto(host+'/studio/');
      await p.waitForSelector('main.studio-native');
      await more.click();await p.locator('[data-value=license]').click();
      await p.waitForSelector('#studio-tools-dialog[open] [role=status]');
      await p.screenshot({path:process.env.GF06_SCREENSHOT,animations:'disabled'});
    }
    await p.close();
  }
}finally{await browser.close();}
