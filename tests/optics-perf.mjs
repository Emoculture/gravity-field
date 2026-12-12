// Isolated real-wall-clock browser benchmark. Timings are RAF submissions,
// not physical display refresh. No synthetic clock, browser readbacks, audio,
// network or capture in the timed loop. Run separately from other browser jobs.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)('playwright');
const software=process.env.GF_HARDWARE!=='1';
const duration=Math.max(3000,Number(process.env.GF_BENCH_MS)||3500);
const trials=Math.max(1,Math.min(3,Number(process.env.GF_TRIALS)||1));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
  ...(software?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]),'--enable-webgl'
]});
const origin='https://gf-optics-perf.local';
const result={browser:browser.version(),rendering:software?'software':'hardware',durationMs:duration,trials,scenes:[]};
try{
  for(const [name,width,height,dpr] of [['desktop',1120,730,1],['mobile-viewport',390,770,2.4]]){
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr,hasTouch:name!=='desktop'});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><style>body{margin:0;background:#222}canvas{display:block}</style>'});
      if(!/^\/lib\/[a-z0-9-]+\.js$/.test(url.pathname))return route.abort();
      return route.fulfill({contentType:'text/javascript',path:new URL('..'+url.pathname,import.meta.url).pathname});
    });
    try {
      await page.goto(origin);
      const scene=await page.evaluate(async ({name,width,height,dpr,duration,trials,software})=>{
        const {MaterialRenderer}=await import('/lib/material-renderer.js');
        const {materialAt}=await import('/lib/materials.js');
        const canvas=document.createElement('canvas'), backdrop=document.createElement('canvas');
        const driverCanvas=document.createElement('canvas');
        const gl=driverCanvas.getContext('webgl2');
        if(!gl)throw Error('WebGL2 is not available');
        const info=gl.getExtension('WEBGL_debug_renderer_info');
        const driver=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):null;
        const softwareReported=/swiftshader|llvmpipe|softpipe|software/i.test(driver??'');
        if(!driver||software!==softwareReported)
          throw Error('Requested '+(software?'software':'hardware')+' renderer not confirmed: '+driver);
        const timerSupported=Boolean(gl.getExtension('EXT_disjoint_timer_query_webgl2'));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        canvas.style.cssText='width:'+width+'px;height:'+height+'px;';
        backdrop.width=width;backdrop.height=height;
        const ctx=backdrop.getContext('2d',{alpha:false});
        const gradient=ctx.createLinearGradient(0,0,width,height);
        gradient.addColorStop(0,'#262d39');gradient.addColorStop(.47,'#41352b');gradient.addColorStop(1,'#121d24');
        ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
        for(let i=0;i<height;i+=13){ctx.beginPath();ctx.moveTo(0,i);ctx.bezierCurveTo(width*.21,i-14,width*.69,i+51,width,i-13);
          ctx.strokeStyle=i%26?'#bda5765a':'#3e5a564f';ctx.stroke();}
        document.body.append(canvas);
        canvas.style.background='#252d35';
        const mobile=name!=='desktop';
        const shape=(actual,group=-1)=>({x:actual[0]*width,y:actual[1]*height,width:actual[2]*width,height:actual[3]*height,
          radius:actual[4],group});
        const shapes=[
          shape([.5,.079,.81,.079,22]),shape([.5,.91,.72,.066,24]),
          shape([.3,.25,.49,.25,28]),shape([.7,.39,.45,.25,20]),shape([.39,.62,.56,.28,24]),
          shape([.12,.8,.13,.048,10]),shape([.28,.8,.13,.048,10]),shape([.44,.8,.13,.048,10]),
          shape([.7,.19,.16,.065,13],7),shape([.86,.19,.16,.065,13],7),
          shape([.72,.68,.23,.09,15]),shape([.748,.78,.28,.09,15]),
        ];
        if(mobile){shapes[2].radius=20;shapes[3].radius=18;}
        const anchorX=shapes[3].x,anchorY=shapes[3].y;
        const waves=[{x:width*.31,y:height*.32,age:0,strength:.8},{x:width*.66,y:height*.47,age:0,strength:.74}];
        const lights=[
          {direction:[-.8,-.6],intensity:1,temperature:4900},
          {followPointer:true,intensity:1.04,radius:290,temperature:9100},
          {x:width*.7,y:height*.7,intensity:.7,radius:240,temperature:3600},
        ];
        const on={depth:{thickness:19,parallax:.72,layers:[
          {depth:.32,refraction:.63,dispersion:.2,reflectivity:.08},
          {depth:.77,refraction:.44,dispersion:.34,reflectivity:.14},
        ]},light:{sources:lights},ripple:{}};
        const errors=[];
        let renderer;
        const frame={quality:'balanced',width,height,dpr,material:materialAt('glass'),materialId:'glass',
          theme:'dark',shapes,backdrop,backdropRevision:1,waves,time:0,pointer:{x:width*.5,y:height*.4}};
        const percentile=(a,p)=>{if(!a.length)return null;return [...a].sort((a,b)=>a-b)[Math.min(a.length-1,Math.ceil(a.length*p)-1)];};
        const round=n=>Number.isFinite(n)?Number(n.toFixed(2)):null;
        const output=[];
        function run(clockMs,active,record){
          return new Promise((resolve,reject)=>{
            let start, previous, count=0,lastGpuSample=renderer.stats.gpuSamples,draws=0,shaded=0;
            const raf=[], submissions=[], gpu=[];
            function animate(ts) {
              try {
                start??=ts;
                if(previous!=null&&record)raf.push(ts-previous);
                previous=ts;
                const sec=(ts-start)/1000;
                frame.pointer.x=width*(.5+.32*Math.sin(sec*1.41));
                frame.pointer.y=height*(.45+.22*Math.cos(sec*1.8));
                shapes[3].x=anchorX+width*.054*Math.sin(sec*1.8);
                shapes[3].y=anchorY+height*.038*Math.cos(sec*2.15);
                frame.time=sec;
                waves[0].age=sec%1.38;
                waves[1].age=(sec+.31)%1.46;
                frame.opticalPhysics=active?on:undefined;
                const from=performance.now();
                if(!renderer.render(frame)||renderer.mode!=='webgl2')throw Error('WebGL2 render failed: '+errors.join('; '));
                const final=performance.now();
                if(record){
                  submissions.push(final-from);
                  if(renderer.stats.gpuSamples!==lastGpuSample && Number.isFinite(renderer.stats.gpuMs))
                    gpu.push(renderer.stats.gpuMs);
                  lastGpuSample=renderer.stats.gpuSamples;
                  draws+=renderer.stats.drawCalls;shaded+=renderer.stats.shadedPixels;
                }
                count++;
                if(ts-start<clockMs){requestAnimationFrame(animate);return;}
                resolve({
                  variant:active?'0.4 optics on':'0.4 optional optics off (legacy settings)',
                  submissions:count, elapsedSeconds:round((ts-start)/1000),rafSubmissionsFps:round((count-1)*1000/(ts-start)),
                  rafMs:{p50:round(percentile(raf,.5)),p95:round(percentile(raf,.95))},
                  cpuSubmissionMs:{p50:round(percentile(submissions,.5)),p95:round(percentile(submissions,.95))},
                  gpuGlDrawMs:{samples:gpu.length,p50:round(percentile(gpu,.5)),p95:round(percentile(gpu,.95))},
                  canvas:[canvas.width,canvas.height],drawCallsMean:round(draws/count),shadedPixelsMean:Math.round(shaded/count),
                  resources:{programs:renderer.stats.programs,textures:renderer.stats.textures,buffers:renderer.stats.buffers,
                    backdropUploads:renderer.stats.uploads, maxShapes:shapes.length,
                    nominalTextureBytes:Math.ceil(width*height*4*4/3)+32*12*16}
                });
              } catch(error) {reject(error);}
            }
            requestAnimationFrame(animate);
          });
        }
        try {
          for(let i=0;i<trials;i++)for(const active of (i%2?[true,false]:[false,true])){
            renderer?.destroy();
            renderer=new MaterialRenderer(canvas,{onError:error=>errors.push(String(error))});
            await run(820,active,false);
            output.push(await run(duration,active,true));
          }
        }finally{renderer?.destroy();}
        return {name,width,height,dpr,driver,timerSupported,output,afterDestroy:{programs:renderer.stats.programs,
          textures:renderer.stats.textures,buffers:renderer.stats.buffers}};
      },{name,width,height,dpr,duration,trials,software});
      assert.deepEqual(scene.afterDestroy,{programs:0,textures:0,buffers:0});
      result.scenes.push(scene);
    }finally{await page.close();}
  }
}finally{await browser.close();}
const report=JSON.stringify(result,null,2)+'\n';
if(process.env.GF_BENCH_OUTPUT)await writeFile(process.env.GF_BENCH_OUTPUT,report);
console.log(report);
