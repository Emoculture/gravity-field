// Direct browser acceptance of Gravity Field 0.4 optional optical passes.
// Uses a local deterministic texture and neither capture nor a microphone.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const software=process.env.GF_HARDWARE!=='1';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
  ...(software?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]),'--enable-webgl'
]});
const origin='https://gf-optics.local';
const page=await browser.newPage();
const bad=[];
page.on('pageerror',err=>bad.push(err.message));
page.on('console',m=>{if(m.type()==='error')bad.push(m.text());});
await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin)return route.abort();
  if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'});
  if(!/^\/lib\/[a-z0-9-]+\.js$/.test(url.pathname))return route.abort();
  return route.fulfill({contentType:'text/javascript',path:new URL('..'+url.pathname,import.meta.url).pathname});
});
try {
  await page.goto(origin);
  const out=await page.evaluate(async () => {
    const {MaterialRenderer}=await import('/lib/material-renderer.js');
    const {materialAt}=await import('/lib/materials.js');
    const canvas=document.createElement('canvas'), backdrop=document.createElement('canvas');
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const errors=[];
    backdrop.width=400;backdrop.height=260;
    const bg=backdrop.getContext('2d');
    const g=bg.createLinearGradient(0,0,400,260);
    g.addColorStop(0,'#2a3250');g.addColorStop(1,'#792e19');
    bg.fillStyle=g;bg.fillRect(0,0,400,260);
    for(let i=0;i<400;i+=11){
      bg.fillStyle=i%22?'#8aa59b':'#163835';bg.fillRect(i,0,3,260);
    }
    const driverCanvas=document.createElement('canvas');
    const gl=driverCanvas.getContext('webgl2');
    const info=gl?.getExtension('WEBGL_debug_renderer_info');
    const driver=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    const renderer=new MaterialRenderer(canvas,{onError:error=>errors.push(String(error))});
    const frame={quality:'ultra',theme:'dark',width:400,height:260,material:materialAt('glass'),backdrop,
      shapes:[{x:200,y:130,width:254,height:151,radius:35,group:-1}],time:1};
    const shot=(properties={})=>{
      if(!renderer.render({...frame,...properties}))throw Error('render failed');
      return {pixels:ctx.getImageData(0,0,canvas.width,canvas.height).data,mode:renderer.mode,width:canvas.width};
    };
    const relative=(a,b)=>{
      let pixels=0,delta=0;
      for(let i=0;i<Math.min(a.pixels.length,b.pixels.length);i+=4) if(a.pixels[i+3]&&b.pixels[i+3]){
        const d=Math.abs(a.pixels[i]-b.pixels[i])+Math.abs(a.pixels[i+1]-b.pixels[i+1])+Math.abs(a.pixels[i+2]-b.pixels[i+2]);
        if(d>5)pixels++;
        delta+=d;
      }
      return {pixels,delta};
    };
    const plain=shot();
    const lights=[{direction:[-1,-1],temperature:2700},{x:225,y:148,temperature:10000,radius:350},
      {followPointer:true,temperature:4300,intensity:2},{direction:[.3,1],intensity:.7}];
    const warm=shot({opticalPhysics:{light:{sources:lights}},pointer:{x:165,y:104}});
    const cooled=shot({opticalPhysics:{light:{sources:[lights[0],...lights.slice(1).map(l=>({...l,temperature:11600}))]}},
      pointer:{x:165,y:104}});
    const lampRight=shot({opticalPhysics:{light:{sources:lights}},pointer:{x:340,y:190}});
    const staticLamp=shot({opticalPhysics:{light:{sources:[lights[0],lights[1],
      {...lights[2],followPointer:false,x:165,y:104},lights[3]]}},pointer:{x:340,y:190}});
    const depth={thickness:30,parallax:1.55,layers:[
      {depth:.3,refraction:.56,dispersion:.2,reflectivity:.7},
      {depth:.8,refraction:.84,dispersion:.47,reflectivity:.55},
      {depth:.96,refraction:.8,dispersion:.5,reflectivity:.22}]};
    const pane=shot({opticalPhysics:{depth},pointer:{x:82,y:105}});
    const paneRight=shot({opticalPhysics:{depth},pointer:{x:372,y:232}});
    const noParallax=shot({opticalPhysics:{depth:{...depth,parallax:0}},pointer:{x:372,y:232}});
    const paneOne=shot({opticalPhysics:{depth:{...depth,layers:depth.layers.slice(0,1)}},pointer:{x:82,y:105}});
    const waves=[{x:109,y:100,age:.31,strength:.89},{x:261,y:114,age:.14,strength:.72}];
    const waveOff=shot({opticalPhysics:{ripple:false},waves});
    const waveA=shot({opticalPhysics:{ripple:{}},waves});
    const waveB=shot({opticalPhysics:{ripple:{}},materialId:'ferrofluid',waves});
    const waveC=shot({opticalPhysics:{ripple:{}},materialId:'elastic-gel',waves});
    const waveSingle=shot({opticalPhysics:{ripple:{}},waves:waves.slice(0,1)});
    const waveFast=shot({opticalPhysics:{ripple:{amplitude:1.6,speed:350,damping:3}},waves});
    const allOff=shot({opticalPhysics:{depth:false,light:false,ripple:false}});
    const activeStats={...renderer.stats};
    const none=shot({quality:'static',opticalPhysics:{depth,light:{sources:lights},ripple:{}},waves});
    const staticStats={...renderer.stats};
    const realGet=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(name,...args){
      return name==='webgl2'?null:realGet.call(this,name,...args);
    };
    const fallbackRenderer=new MaterialRenderer(document.createElement('canvas'));
    const fallback=fallbackRenderer.render({...frame,opticalPhysics:{depth,light:{sources:lights},ripple:{}},waves}) &&
       fallbackRenderer.mode==='canvas2d';
    fallbackRenderer.destroy();
    HTMLCanvasElement.prototype.getContext=realGet;
    renderer.destroy();
    return {driver,errors, fallback, modes:[plain.mode,pane.mode,warm.mode,waveA.mode,none.mode],
      deltas:{
        disabled:relative(plain,allOff),depth:relative(plain,pane),layers:relative(pane,paneOne),
        parallax:relative(paneRight,noParallax),light:relative(plain,warm),temperature:relative(warm,cooled),
        pointer:relative(staticLamp,lampRight),ripple:relative(waveOff,waveA),ripplePair:relative(waveA,waveSingle),
        rippleParams:relative(waveA,waveFast),materialA:relative(waveA,waveB),materialB:relative(waveB,waveC)
      },
      activeStats,staticStats};
  });
  assert.deepEqual(out.errors,[]); assert.deepEqual(bad,[]);
  assert.deepEqual(out.modes,['webgl2','webgl2','webgl2','webgl2','static']);
  assert.equal(out.fallback,true);assert.equal(out.activeStats.uploads,2); // initial legacy draw + one pipeline upgrade
  assert.equal(out.activeStats.programs,1);assert.equal(out.activeStats.textures,2);
  assert.equal(out.staticStats.programs,0);assert.equal(out.staticStats.waves,0);
  assert.deepEqual(out.deltas.disabled,{pixels:0,delta:0});
  for(const [name,value] of Object.entries(out.deltas))if(name!=='disabled') assert.ok(value.pixels>20,name+' did not visibly affect rendered pixels');
  if(!software)assert.ok(out.driver && !/swiftshader|llvmpipe|softpipe|software/i.test(out.driver),
    'Hardware requested but actual hardware driver was not confirmed: '+out.driver);
  console.log(JSON.stringify({driver:out.driver,comparisons:out.deltas,modeWithoutGL:'canvas2d',ok:true},null,2));
}finally {await browser.close();}
