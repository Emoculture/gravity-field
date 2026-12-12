import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)('playwright');
const software=process.env.GF_HARDWARE!=='1';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
  ...(software?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]),'--enable-webgl'
]});
const origin='https://gf-particles.local';
const page=await browser.newPage({viewport:{width:720,height:460}});
await page.route('**/*',route=>{
  const {origin:host,pathname}=new URL(route.request().url());
  if(host!==origin)return route.abort();
  if(pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'});
  if(!/^\/lib\/[a-z0-9-]+\.js$/.test(pathname))return route.abort();
  return route.fulfill({contentType:'text/javascript',path:new URL('..'+pathname,import.meta.url).pathname});
});
try {
  await page.goto(origin);
  const result=await page.evaluate(async ({software,bench})=>{
    const {ParticleField}=await import('/lib/gravity-particles.js');
    const {MaterialRenderer}=await import('/lib/material-renderer.js');
    const {materialAt}=await import('/lib/materials.js');
    const canvas=document.createElement('canvas'),source=document.createElement('canvas');
    const gl=document.createElement('canvas').getContext('webgl2');
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    const driver=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    if(!driver||software!==/swiftshader|llvmpipe|softpipe|software/i.test(driver))throw Error('Driver mismatch: '+driver);
    const get=HTMLCanvasElement.prototype.getContext;
    const context=canvas.getContext('2d',{willReadFrequently:!bench});
    source.width=720;source.height=460;
    const ink=source.getContext('2d');ink.fillStyle='#192847';ink.fillRect(0,0,720,460);
    document.body.style.margin=0;document.body.append(canvas);
    const renderer=new MaterialRenderer(canvas);
    const frame={quality:'balanced',width:720,height:460,theme:'dark',time:0,backdrop:source,backdropRevision:1,
      material:materialAt('glass'),shapes:[{id:'one',group:-1,x:250,y:180,width:130,height:96,radius:12},
        {id:'two',group:-1,x:454,y:220,width:190,height:133,radius:12,rotation:.2,
          vertices:[[.5,0],[1,.5],[.5,1],[0,.5]]}]};
    const shot=extra=>{renderer.render({...frame,...extra});return context.getImageData(0,0,720,460).data;};
    const base=shot(),active=shot({particles:[
      {shapeId:'one',x:312,y:180,size:10,alpha:.9,glow:1},
      {shapeId:'two',x:460,y:220,size:9,alpha:.85,glow:.7},
      {shapeId:'one',x:460,y:220,size:9,alpha:.9,glow:1},
      {shapeId:'two',x:524,y:263,size:4,alpha:1,glow:0},
    ]});
    const diff=(x,y)=>(Math.abs(base[(x+y*720)*4]-active[(x+y*720)*4])+
      Math.abs(base[(x+y*720)*4+1]-active[(x+y*720)*4+1])+Math.abs(base[(x+y*720)*4+2]-active[(x+y*720)*4+2]));
    const pixels={inside:diff(309,180),outside:diff(320,180),polygon:diff(460,220),polygonOutside:diff(524,263)};
    const activeStats={...renderer.stats};const firstMode=renderer.mode;
    const round=n=>Number(n.toFixed(2));
    const measurements=[];
    if(bench)for(const enabled of [false,true,true,false]){
      const controller=new ParticleField(enabled?{density:1,glow:.68}:false);
      measurements.push(await new Promise((resolve,reject)=>{
        let start=0,last=0,emit=0,frames=0,peak=0,drawMs=[];
        const loop=(now)=>{
          try{
            start||=now;
            const elapsed=now-start,dt=last?Math.min(.1,(now-last)/1000):1/60;
            frame.shapes[1].y=220+35*Math.sin(elapsed*.003);
            if(now-emit>115){controller.burst(250,180,.9);controller.burst(454,frame.shapes[1].y,1);emit=now;}
            const sprites=controller.step(dt,{shapes:frame.shapes,quality:'balanced'});
            renderer.render({...frame,particles:sprites});
            if(elapsed>550){
              if(frames&&last)drawMs.push(now-last);
              frames++;peak=Math.max(peak,renderer.stats.particles);
            }
            last=now;
            if(elapsed<3550){requestAnimationFrame(loop);return;}
            drawMs.sort((a,b)=>a-b);
            resolve({variant:enabled?'particles on':'particles off',samples:drawMs.length,
              submissionsFps:round(frames*1000/(elapsed-550)),rafP95Ms:round(drawMs[Math.ceil(.95*drawMs.length)-1]),peak});
          }catch(e){reject(e);}
        };
        requestAnimationFrame(loop);
      }));
    }
    renderer.render({...frame,quality:'static',particles:[{shapeId:'one',x:250,y:180,size:10,alpha:.9,glow:1}]});
    const staticStats={...renderer.stats};renderer.destroy();
    HTMLCanvasElement.prototype.getContext=function(name,...args){return name==='webgl2'?null:get.call(this,name,...args);};
    const fallback=new MaterialRenderer(document.createElement('canvas'));
    fallback.render({...frame,particles:[{shapeId:'one',x:250,y:180,size:10,alpha:.9,glow:1}]});
    const fallbackResult={mode:fallback.mode,status:fallback.stats.particleStatus};fallback.destroy();
    HTMLCanvasElement.prototype.getContext=get;
    return {driver,pixels,activeStats,firstMode,staticStats,fallback:fallbackResult,measurements,viewport:[720,460]};
  },{software,bench:process.env.GF_PARTICLE_BENCH==='1'});
  assert.equal(result.firstMode,'webgl2');assert.equal(result.activeStats.particleStatus,'webgl2');
  assert.equal(result.activeStats.particleDraws,1);assert.equal(result.activeStats.particleProgram,1);
  assert.ok(result.pixels.inside>12&&result.pixels.polygon>12,JSON.stringify(result.pixels));
  assert.equal(result.pixels.outside,0);assert.equal(result.pixels.polygonOutside,0);
  assert.equal(result.staticStats.particleProgram,0);assert.equal(result.staticStats.particles,0);
  assert.deepEqual(result.fallback,{mode:'canvas2d',status:'unavailable'});
  const report=JSON.stringify(result,null,2);console.log(report);
  if(process.env.GF_PARTICLE_REPORT)await writeFile(process.env.GF_PARTICLE_REPORT,report+'\n');
}finally{await browser.close();}
