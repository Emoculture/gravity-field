// Standalone Gravity Fusion + MaterialRenderer smoke; no server or app state.
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { resolve,sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
const origin='https://gravity-fusion.test';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
  args:['--disable-gpu','--enable-unsafe-swiftshader','--enable-webgl']});
try {
  const page=await browser.newPage({viewport:{width:420,height:240}});
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()),path=resolve(root,'.'+decodeURIComponent(url.pathname));
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body></body>'});
    if(!path.startsWith(root+sep)||!path.endsWith('.js'))return route.abort();
    return route.fulfill({path,contentType:'text/javascript'});
  });
  await page.goto(origin);
  const proof=await page.evaluate(async()=>{
    const {GravityFusion}=await import('/lib/gravity-fusion.js');
    const {MaterialRenderer}=await import('/lib/material-renderer.js');
    const {materialAt}=await import('/lib/materials.js');
    const faults=[];
    const canvas=document.createElement('canvas'),background=document.createElement('canvas');
    document.body.append(canvas);
    background.width=420;background.height=240;
    const ctx=background.getContext('2d');
    ctx.fillStyle='#15354f';ctx.fillRect(0,0,420,240);
    ctx.fillStyle='#90daf7';
    for(let i=0;i<420;i+=8)ctx.fillRect(i,0,2,240);
    const fusion=new GravityFusion({enabled:true,tension:.1});
    const renderer=new MaterialRenderer(canvas,{onError:error=>faults.push(error.message)});
    const frame={width:420,height:240,dpr:1,time:0,backdrop:background,
      backdropRevision:1,quality:'balanced',theme:'dark',material:materialAt('glass',{merge:.18})};
    const source=[{id:'one',x:145,y:100,width:50,height:46,radius:12,group:8},
      {id:'two',x:232,y:100,width:50,height:46,radius:12,group:8}];
    const sample=shapes=>{
      renderer.render({...frame,shapes});
      const gl=renderer.buffer.getContext('webgl2');
      if(!gl)return {alpha:null,driver:null};
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      return {alpha:canvas.getContext('2d').getImageData(188,100,1,1).data[3],
        driver:gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)};
    };
    let join=[];
    for(let i=0;i<60;i++)join=fusion.step(source,1/60);
    const absent=sample(source);
    const present=sample([...source,...join]);
    const separated=[source[0],{...source[1],x:330}];
    for(let i=0;i<60;i++)join=fusion.step(separated,1/60);
    const rest=sample([...separated,...join]);
    const mode=renderer.mode;
    renderer.destroy();
    return {absent,present,rest,mode,faults};
  });
  assert.equal(proof.mode,'webgl2',JSON.stringify(proof));
  assert.deepEqual(proof.faults,[]);
  assert.ok(proof.absent.alpha<=8,JSON.stringify(proof));
  assert.ok(proof.present.alpha>proof.absent.alpha+36,JSON.stringify(proof));
  assert.ok(proof.rest.alpha<=8,JSON.stringify(proof));
  console.log('PASS Fusion neck submits real WebGL2 pixels, clears after disconnection',proof);
  await page.evaluate(async()=>{
    const {MaterialEngine}=await import('/lib/engine.js');
    document.body.style.margin=0;
    document.body.innerHTML='<main style="position:relative;width:420px;height:215px"></main>';
    const root=document.querySelector('main');
    const engine=new MaterialEngine({root,quality:'balanced',physics:{attraction:0},fusion:{tension:.16}});
    engine.setOptics({merge:.18});
    const buttons={},presses=[];
    for(const [name,x,y] of [['one',100,55],['two',187,55],['three',100,136],['four',187,136]]){
      const button=Object.assign(document.createElement('button'),{id:name,textContent:name});
      button.style.cssText=`position:absolute;z-index:2;left:${x}px;top:${y}px;width:50px;height:46px;`;
      button.addEventListener('click',()=>presses.push(name));
      buttons[name]=button;root.append(button);
      engine.attach(button,{id:name,direct:true,radius:12,...(y===55?{group:8}:{})});
    }
    window.fusionQA={engine,presses,buttons,root};
  });
  await page.waitForFunction(()=>fusionQA.engine.bridges.length===1&&fusionQA.root.dataset.gfRenderer==='webgl2');
  const layout=await page.evaluate(()=>{
    const {engine,buttons,root}=fusionQA;
    const rects=Object.values(buttons).map(b=>b.getBoundingClientRect().toJSON());
    const hit=rects.map(r=>document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.id);
    const between=document.elementFromPoint(168,78);
    return {hit,actualGap:rects[1].left-rects[0].right,decorativeHit:between===root,
      onlyReal:engine.rendered.length===4,onlyOptIn:engine.rendered.filter(s=>s.group===8).length===2,
      count:engine.renderer.stats.shapes,canvasPointer:getComputedStyle(engine.canvas).pointerEvents};
  });
  assert.deepEqual(layout,{hit:['one','two','three','four'],actualGap:37,decorativeHit:true,
    onlyReal:true,onlyOptIn:true,count:5,canvasPointer:'none'});
  await page.mouse.click(125,78);
  await page.mouse.click(168,78);
  await page.mouse.click(212,78);
  await page.locator('#three').focus();
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(()=>fusionQA.presses),['one','two','three']);
  // Moving the optical anchor stretches, then removes the decoration.
  await page.evaluate(()=>{
    const {engine,buttons}=fusionQA;
    buttons.two.style.left='300px';engine.invalidate();
  });
  await page.waitForFunction(()=>fusionQA.engine.bridges.length===0);
  await page.evaluate(()=>{
    const {engine,buttons}=fusionQA;
    const pulse=engine.pulse.bind(engine);
    window.contactPulses=[];
    engine.pulse=(x,y,strength)=>{contactPulses.push([x,y,strength]);return pulse(x,y,strength);};
    buttons.two.style.left='178px';engine.invalidate();
  });
  await page.waitForFunction(()=>fusionQA.engine.bridges.length===1);
  // Overlap is deliberately induced by the fixture layout (not by fusion);
  // the engine feeds one impact to Ripple on contact.
  await page.evaluate(()=>{
    const {engine,buttons}=fusionQA;
    buttons.two.style.left='143px';engine.invalidate();
  });
  await page.waitForFunction(()=>contactPulses.length===1);
  const [[impactX,impactY,energy]]=await page.evaluate(()=>window.contactPulses);
  assert.ok(Math.abs(impactX-146.5)<2&&Math.abs(impactY-78)<2&&energy>.4);
  await page.evaluate(()=>fusionQA.engine.destroy());
  console.log('PASS Engine opt-in Fusion adds a decorative surface without stealing pointer or keyboard hits',layout);
}finally{
  await browser.close();
}
