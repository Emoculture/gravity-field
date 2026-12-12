// Confirm a local theme changes real pixels in just one of two surfaces.
// No CSS tokens consumed by this fixture: every sampled pixel comes from the engine.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
  args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const origin='https://themes.local';
try{
  for(const mode of ['webgl2','canvas2d','static']){
    const page=await browser.newPage({viewport:{width:480,height:240},
      reducedMotion:mode==='static'?'reduce':'no-preference'});
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:
        '<!doctype html><style>main{width:400px;height:180px}div{position:absolute;left:40px;top:30px;width:120px;height:120px;border-radius:32px}#b{left:240px}</style><main><div id="a"></div><div id="b"></div></main>'});
      if(!/^\/lib\/[a-z0-9-]+\.js$/.test(url.pathname))return route.abort();
      return route.fulfill({path:fileURLToPath(new URL('..'+url.pathname,import.meta.url)),contentType:'text/javascript'});
    });
    if(mode==='canvas2d')await page.addInitScript(()=>{
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(name,...args){return name==='webgl2'?null:get.call(this,name,...args);};
    });
    await page.goto(origin);
    await page.evaluate(async()=>{
      const {MaterialEngine}=await import('/lib/engine.js');
      const {createGravityThemes}=await import('/lib/gravity-themes.js');
      const root=document.querySelector('main');
      const canvas=document.createElement('canvas');root.append(canvas);
      canvas.getContext('2d',{willReadFrequently:true});
      window.engine=new MaterialEngine({root,canvas,quality:'balanced'});
      for(const el of root.querySelectorAll('div'))engine.attach(el,{group:-1});
      window.styles=createGravityThemes(root,{engine,durationMs:160});
      window.sample=()=>{
        const c=engine.canvas,ctx=c.getContext('2d');
        return [.25,.75].map(x=>[...ctx.getImageData(c.width*x-5,c.height*.24-5,10,10).data]);
      };
    });
    await page.waitForFunction(()=>engine.stats.frames>0&&!engine.stats.active);
    // Upgrade the shader variant before comparing pixels: after its first
    // scoped override the renderer keeps the per-surface shader installed.
    await page.evaluate(async()=>{
      const frame=()=>new Promise(r=>requestAnimationFrame(()=>r()));
      engine.setSurfaceTheme('a',engine.current);
      await frame();await frame();
      engine.setSurfaceTheme('a',null);
      await frame();await frame();
    });
    const before=await page.evaluate(()=>sample());
    const claimed=await page.evaluate(()=>{
      styles.apply('ember',document.querySelector('#a'));
      return engine.stats.frames;
    });
    await page.waitForFunction(n=>engine.stats.frames>n&&
      document.querySelector('#a').style.getPropertyValue('--gf-tint')==='#FF9465',claimed);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    assert.equal(await page.evaluate(()=>engine.stats.mode),mode);
    const after=await page.evaluate(()=>sample());
    const changes=after.map((region,i)=>region.reduce((sum,v,j)=>sum+Math.abs(v-before[i][j]),0));
    assert.ok(changes[0]>100,JSON.stringify(changes));
    assert.equal(changes[1],0,'unselected surface should keep its original optical response');
    await page.evaluate(()=>styles.clear(document.querySelector('#a')));
    await page.waitForFunction(()=>!document.querySelector('#a').hasAttribute('data-gf-theme'));
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    assert.deepEqual(await page.evaluate(()=>sample()),before);
    await page.evaluate(()=>{styles.destroy();engine.destroy();});
    assert.deepEqual(errors,[]);
    console.log('PASS',mode,'local tint/restore: absolute 10x10 RGBA deltas',changes);
    await page.close();
  }
}finally{await browser.close();}
