import test from 'node:test';
import assert from 'node:assert/strict';
import { MaterialEngine } from './engine.js';
import { QUALITIES } from './materials.js';

const policy = values => {
  const subject=Object.assign(Object.create(MaterialEngine.prototype),{
    requestedQuality:'auto',motion:{matches:false},geometryDirty:false,...values
  });
  subject._resetPolicy();
  return subject;
};
const sample = (state,interval,count,active=true) => {
  for(let i=0;i<count;i++)state._adapt(interval,active);
};

test('sustained load walks the resolution ladder; recovery is slower and independent of DOM measurement',()=>{
  const q=policy();
  sample(q,160,1);sample(q,16.67,6);
  assert.equal(q.rung,0,'a single hitch cannot drop one tier');
  for(let i=0;i<4;i++){
    sample(q,35,8);assert.equal(q.auto,'balanced');assert.equal(q.rung,i);
    sample(q,35,1);assert.equal(q.rung,i+1);
  }
  assert.equal(q.auto,'eco');assert.equal(q.geometryDirty,true);
  sample(q,34,117);assert.equal(q.auto,'eco');
  sample(q,34,1);assert.equal(q.auto,'balanced');assert.equal(q.rung,3);
  sample(q,16.67,107);assert.equal(q.rung,3);
  sample(q,16.67,1);assert.equal(q.rung,2);
  sample(q,16.67,216);assert.equal(q.rung,0);
});

test('idle intervals, explicit user quality and reduced motion do not alter automatic policy',()=>{
  for(const [initial,ms,active] of [[{},47,false],[{},0,true],[{requestedQuality:'ultra'},47,true],[{motion:{matches:true}},47,true]]){
    const q=policy(initial);
    sample(q,ms,240,active);
    assert.equal(q.auto,'balanced');assert.equal(q.geometryDirty,false);assert.equal(q.rung,0);
  }
  assert.equal(policy({motion:{matches:true},requestedQuality:'ultra'})._quality(),'static');
});

test('high refresh is detected from sustained intervals, not a single outlier',()=>{
  const q=policy();
  sample(q,6,1);sample(q,16.67,30);
  assert.equal(q.refreshMs,1000/60);
  sample(q,1000/120,6);
  assert.equal(q.refreshMs,1000/120);
  sample(q,16.67,18);
  assert.equal(q.rung,1);
});

test('full modes track every native vsync; Eco keeps fractional phase',()=>{
  for(const hz of [60,90,120,144]){
    for(const mode of ['balanced','ultra','eco']){
      const q=policy();let count=0;
      for(let i=0;i<=hz;i++){
        const stamp=1000*i/hz;
        if(q._cadence(stamp,QUALITIES[mode].fps)){q.prev=stamp;count++;}
      }
      assert.equal(count,mode==='eco'?31:hz+1,hz+' Hz '+mode);
    }
  }
});

test('pointer coordinates stay aligned when a containing panel scales and translates',()=>{
  const root={offsetWidth:800,offsetHeight:400,clientLeft:2,clientTop:1,
    getBoundingClientRect:()=>({left:35,top:15,width:400,height:300})};
  const subject={root,_metrics:MaterialEngine.prototype._metrics};
  assert.deepEqual(MaterialEngine.prototype._point.call(subject,{clientX:86,clientY:75.75}),[100,80]);
});

// Minimal measurable DOM under a deterministic rAF clock. Exercise the real
// engine and springs, replacing only the renderer, not its scheduling path.
function stage(quality='balanced'){
  let callback=null,clock=0;
  const doc=new EventTarget();
  doc.defaultView=Object.assign(new EventTarget(),{
    matchMedia:()=>new EventTarget(),performance:{now:()=>clock+=.25},
    innerWidth:800,innerHeight:500,devicePixelRatio:1,
    getComputedStyle:()=>({position:'absolute',visibility:'visible',display:'block'}),
    requestAnimationFrame(fn){assert.equal(callback,null);callback=fn;return 1;},
    cancelAnimationFrame(){callback=null;},
    ResizeObserver:class {observe(){} unobserve(){} disconnect(){}}
  });
  function node(x,y,width,height){
    const attrs=new Map();
    return Object.assign(new EventTarget(),{
      ownerDocument:doc,style:{},dataset:{},isConnected:true,reads:0,
      clientWidth:width,clientHeight:height,offsetWidth:width,offsetHeight:height,clientLeft:0,clientTop:0,
      getBoundingClientRect(){
        this.reads++;
        const [tx=0,ty=0]=this.style.translate?.split(' ').map(parseFloat)??[];
        return {left:x+tx,top:y+ty,width,height};
      },
      prepend(){},insertBefore(){},remove(){},contains(other){return this===other||this===root;},
      getContext:()=>null,getAttribute:k=>attrs.get(k)??null,hasAttribute:k=>attrs.has(k),
      setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k),
      toggleAttribute:(k,on)=>on?attrs.set(k,''):attrs.delete(k)
    });
  }
  doc.createElement=()=>node(0,0,800,500);
  const root=node(0,0,800,500),a=node(100,50,100,50),b=node(550,250,100,50);
  const engine=new MaterialEngine({root,quality});
  const frames=[];
  engine.renderer.render=frame=>{
    frames.push({dpr:frame.dpr,revision:frame.backdropRevision,x:frame.shapes[0]?.x});
    return true;
  };
  engine.attach(a,{id:'a',group:-1,radius:12});engine.attach(b,{id:'b',group:-1,radius:12});
  function tick(stamp){
    if(!callback)return;
    const run=callback;callback=null;run(stamp);
  }
  tick(0);
  return {engine,root,a,b,tick,frames,pending:()=>!!callback};
}

test('cached geometry, isolated subtree measuring and coalesced pointer events avoid full layout',()=>{
  const {engine,root,a,b,tick,pending}=stage();
  assert.deepEqual([root.reads,a.reads,b.reads],[1,1,1]);
  engine.move('a',[80,0]);engine.update('a',{rotation:.1});
  for(let i=1;i<=180;i++)tick(i*10);
  assert.deepEqual([root.reads,a.reads,b.reads],[1,1,1]);
  assert.ok(Math.abs(parseFloat(a.style.translate)-80)<.1);
  assert.equal(pending(),false);
  engine.invalidate(a);engine.invalidate(a);
  tick(2000);
  assert.deepEqual([root.reads,a.reads,b.reads],[2,2,1]);
  for(let i=1;i<=40;i++)engine._movePointer({clientX:i,clientY:25,timeStamp:i,pointerId:1});
  assert.equal(root.reads,2);
  tick(2050);
  assert.deepEqual(engine.pointer,[40,25]);
  assert.deepEqual([root.reads,a.reads,b.reads],[3,2,1]);
  engine.destroy();
  assert.equal(pending(),false);
});

test('time-based engine springs follow the same path on 60/90/120/144 Hz and Eco',()=>{
  const positions=[];
  for(const [quality,hz] of [['balanced',60],['ultra',90],['balanced',120],['ultra',144],['eco',120]]){
    const {engine,frames,tick}=stage(quality);
    engine.move('a',[100,0]);
    for(let i=0;i<=hz/6;i++)tick(100+1000*i/hz);
    positions.push(frames.at(-1).x);
    engine.destroy();
  }
  assert.ok(positions[0]>210&&positions[0]<250,JSON.stringify(positions));
  assert.ok(Math.max(...positions)-Math.min(...positions)<.001,JSON.stringify(positions));
});

test('adaptive resolution does not resample the source, force layout or re-solve settled bodies',()=>{
  const {engine,root,a,b,tick,frames}=stage('auto');
  let steps=0;
  const step=engine.sim.step.bind(engine.sim);
  engine.sim.step=(...args)=>{steps++;return step(...args);};
  engine.setAudioLevel(.5);
  for(let i=1;i<=48;i++)tick(i*35);
  assert.deepEqual([...new Set(frames.map(f=>f.dpr))],[1,.88,.76,.64,.52]);
  assert.equal(new Set(frames.map(f=>f.revision)).size,1);
  assert.equal(engine.stats.quality,'eco');
  assert.deepEqual([root.reads,a.reads,b.reads],[1,1,1]);
  assert.equal(steps,1,'shape-budget change is the only solver invalidation');
  assert.equal(engine.stats.frameMs,35);
  assert.equal(engine.stats.p95Ms,35);
  assert.equal(engine.stats.resolutionScale,.52);
  assert.equal(engine.stats.cpuMs,.25);
  engine.destroy();
});

test('FPS divides active frames by elapsed time, resets on wake and samples p95',()=>{
  const p=policy();p.frameSamples=new Float64Array(60);
  p._sample(10,false);assert.equal(p._sample(30,true),50);
  assert.equal(p.p95,30);
  for(let i=0;i<60;i++)p._sample(16,true);
  assert.equal(p.p95,16);
  assert.equal(p._sample(0,true),0);assert.equal(p.p95,0);
});

test('activity changed offstage survives re-entry without another DOM measurement',()=>{
  const {engine,a,tick}=stage();
  engine.move('a',[1100,0]);tick(20);
  assert.equal(engine.stats.visible,1);
  assert.equal(engine.setSurfaceActivity(a,.72),true);
  engine.move('a',[0,0]);tick(40);
  assert.equal(engine.stats.visible,2);
  assert.equal(engine.rendered.find(s=>s.id==='a').workActivity,.72);
  assert.equal(a.reads,1);
  engine.destroy();
});

test('static audio does not enqueue frames; an active mode can use the latest level',()=>{
  const {engine,tick,pending}=stage('static');
  for(let i=0;i<80;i++)engine.setAudioLevel(.5);
  assert.equal(pending(),false);
  engine.setQuality('balanced');tick(250);
  assert.equal(engine.stats.active,true);
  assert.equal(engine.waves.at(-1)?.strength,.5);
  engine.destroy();
  assert.equal(pending(),false);
});
