import test from 'node:test';
import assert from 'node:assert/strict';
import { createGravityIdle } from './gravity-idle.js';

function fixture(options={}) {
  let time=0, seq=0;
  const timers=new Map(), frames=new Map();
  const view=new EventTarget(), doc=new EventTarget(), media=new EventTarget();
  let pane;
  const data = (id)=>{
    const style=new Map();
    const el={hidden:false,dataset:{gravityWindow:id},style:{
      setProperty:(k,v)=>style.set(k,v),removeProperty:k=>style.delete(k),
      getPropertyValue:k=>style.get(k)??'',getPropertyPriority:()=>''},
      getAttribute:()=>null,closest:()=>el};
    return el;
  };
  Object.assign(view,{
    performance:{now:()=>time},matchMedia:()=>media,
    setTimeout(fn,delay){timers.set(++seq,{at:time+delay,fn});return seq;},
    clearTimeout(id){timers.delete(id);},
    requestAnimationFrame(fn){frames.set(++seq,fn);return seq;},
    cancelAnimationFrame(id){frames.delete(id);},
    MutationObserver:class {observe(){} disconnect(){}}
  });
  Object.assign(doc,{defaultView:view,hidden:false});
  const root=Object.assign(new EventTarget(),{ownerDocument:doc,contains:el=>pane.includes(el),querySelectorAll:()=>pane});
  pane=[data('mixer'),data('journal')];
  const idle=createGravityIdle(root,options);
  const step=t=>{
    time=t;
    for(const [id,task] of [...timers])if(task.at<=t&&timers.delete(id))task.fn();
    for(const [id,fn] of [...frames])if(frames.delete(id))fn(time);
  };
  return {idle,step,timers,frames,read:id=>idle.snapshot().find(record=>record.id===id)};
}

test('independent default deadlines and a 2.5 s return to the exact baseline',()=>{
  const {idle,step,read,frames,timers}=fixture();
  idle.activate('mixer');step(420);
  assert.equal(read('mixer').activity,.65);assert.equal(read('journal').activity,0);
  step(12000);idle.activate('journal');step(12420);
  step(29999);assert.equal(read('mixer').state,'active');
  step(30000);assert.equal(read('mixer').state,'idle');
  assert.equal(read('mixer').activity,.65);
  step(31250);assert.ok(read('mixer').activity>0&&read('mixer').activity<.65);
  assert.equal(read('journal').activity,.65);
  step(32500);assert.equal(read('mixer').activity,0);
  step(44500);assert.equal(read('journal').state,'idle');
  step(47000);assert.equal(read('journal').activity,0);
  assert.equal(frames.size,0);assert.equal(timers.size,0);
  idle.destroy();
});

test('rapid settings changes replace the only timer and interruption keeps the sampled level',()=>{
  const {idle,step,read,timers,frames}=fixture({idleMs:500});
  idle.activate('mixer');
  for(let i=0;i<80;i++)idle.set({intensity:i/100});
  assert.equal(timers.size,1);
  step(500);step(1400);
  const left=read('mixer').activity;
  assert.ok(left>0&&left<.79);idle.activate('mixer');
  assert.equal(read('mixer').activity,left);
  step(1820);assert.equal(read('mixer').activity,.79);
  idle.destroy();assert.equal(timers.size,0);assert.equal(frames.size,0);
});

test('reduced motion instantly changes density but still respects the deadline',()=>{
  const {idle,step,read,frames}=fixture({idleMs:500,reducedMotion:true});
  idle.activate('journal');assert.equal(read('journal').activity,.65);
  step(499);assert.equal(read('journal').activity,.65);
  step(500);assert.equal(read('journal').activity,0);assert.equal(frames.size,0);
  idle.destroy();
});
