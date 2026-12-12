import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GravityHaptics,bindGravityHaptics} from './gravity-haptics.js';

test('device vibration is explicit, bounded, and respects reduced motion and activation',()=>{
  let t=1000;
  const calls=[],navigator={userActivation:{hasBeenActive:false},vibrate:pattern=>{calls.push(pattern);return true;}};
  const motion=Object.assign(new EventTarget(),{matches:false});
  const h=new GravityHaptics({navigator,motion,clock:()=>t});
  assert.equal(h.pulse(),false);
  h.configure({enabled:true,strength:1.5});
  assert.equal(h.pulse(),false);
  navigator.userActivation.hasBeenActive=true;
  assert.equal(h.pulse('switch'),true);
  assert.deepEqual(calls,[[20,24,24]]);
  assert.equal(h.pulse('switch'),false);
  t+=70;assert.equal(h.pulse('switch'),true);
  motion.matches=true;motion.dispatchEvent(new Event('change'));
  assert.equal(calls.at(-1),0);
  assert.equal(h.pulse('button'),false);
  h.destroy();
});
test('custom host works without browser vibration and gracefully handles rejected feedback',()=>{
  const unsupported=new GravityHaptics({enabled:true,navigator:null});
  assert.equal(unsupported.supported,false);
  assert.equal(unsupported.pulse('slider'),false);
  const calls=[];
  const h=new GravityHaptics({enabled:true,navigator:null,feel:(pattern,meta)=>{calls.push({pattern,meta});return true;}});
  assert.equal(h.pulse('collision',.5),true);
  assert.deepEqual(calls[0],{pattern:[10,28,6],meta:{kind:'collision',energy:.5}});
  assert.equal(h.configure({enabled:false}).enabled,false);
  assert.equal(calls[1].meta.kind,'stop');
  assert.equal(new GravityHaptics({enabled:true,feel:()=>false}).pulse(),false);
  assert.equal(new GravityHaptics({enabled:true,feel:()=>{throw Error('device');}}).pulse(),false);
});
test('custom engine collisions are independently detachable',()=>{
  const root=Object.assign(new EventTarget(),{ownerDocument:new EventTarget()}),stage=new EventTarget();
  let called=0;
  const h=new GravityHaptics({enabled:true,feel:(_pattern,{kind})=>{if(kind==='collision')called++;}});
  const b=bindGravityHaptics(root,{engine:{root:stage},haptics:h});
  stage.dispatchEvent(new CustomEvent('gravity-contact',{detail:{strength:.64}}));
  assert.equal(called,1);
  b.destroy();
  stage.dispatchEvent(new CustomEvent('gravity-contact',{detail:{strength:.64}}));
  assert.equal(called,1);
});
