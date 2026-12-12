import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requestFrame,cancelFrame} from './frame-clock.js';

function fake(){
  let id=0;
  const native=new Map(), failures=[];
  return {
    native, failures,
    requestAnimationFrame(fn){native.set(id,fn); return id++;},
    cancelAnimationFrame(key){native.delete(key);},
    reportError(error){failures.push(error);},
    tick(t){const queue=[...native.values()];native.clear();for(const callback of queue)callback(t);}
  };
}

test('one native frame per view, phase ordered, nested writes next frame, no idle work',()=>{
  const view=fake(), other=fake(), calls=[];
  requestFrame(view,t=>calls.push(['optics',t]),30);
  requestFrame(view,t=>calls.push(['engine',t]),20);
  requestFrame(view,t=>{calls.push(['windows',t]);requestFrame(view,n=>calls.push(['next',n]));});
  requestFrame(view,t=>calls.push(['idle',t]));
  requestFrame(other,t=>calls.push(['other',t]));
  assert.equal(view.native.size,1);assert.equal(other.native.size,1);
  view.tick(4);
  assert.deepEqual(calls,[['windows',4],['idle',4],['engine',4],['optics',4]]);
  assert.equal(view.native.size,1);view.tick(12);other.tick(99);
  assert.deepEqual(calls.slice(-2),[['next',12],['other',99]]);
  assert.equal(view.native.size,0);
});

test('pending and in-frame cancellation and one exception do not kill other phases',()=>{
  const view=fake();
  const idle=requestFrame(view,()=>assert.fail('cancelled callback ran'));
  cancelFrame(view,idle);assert.equal(view.native.size,0);
  let after=false,late;
  requestFrame(view,()=>{cancelFrame(view,late);throw new Error('test');});
  late=requestFrame(view,()=>assert.fail('cancelled phase ran'),20);
  requestFrame(view,()=>{after=true;},30);
  view.tick(10);
  assert.equal(view.failures.length,1);assert.equal(after,true);assert.equal(view.native.size,0);
});

for (const hz of [60,90,120,144])test('no cap or timestamp drift at '+hz+' Hz',()=>{
  const view=fake(), all=[];
  const job=t=>{all.push(t);if(all.length<hz)requestFrame(view,job);};
  requestFrame(view,job);
  for(let i=1;i<=hz;i++)view.tick(1000*i/hz);
  assert.equal(all.length,hz);
  assert.equal(all.at(-1),1000);
  assert.equal(view.native.size,0);
});
