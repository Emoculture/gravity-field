import test from 'node:test';
import assert from 'node:assert/strict';
import { MaterialEngine } from './engine.js';

const policy = values => ({requestedQuality:'auto',motion:{matches:false},auto:'balanced',slow:0,quick:0,layoutDirty:false,...values});
const sample = (state,interval,count,active=true) => {
  for(let i=0;i<count;i++)MaterialEngine.prototype._adapt.call(state,interval,active);
};

test('quality adapts with hysteresis instead of reacting to one slow frame',()=>{
  const q=policy();
  sample(q,35,8);assert.equal(q.auto,'balanced');
  sample(q,35,1);assert.equal(q.auto,'eco');assert.equal(q.layoutDirty,true);
  sample(q,34,119);assert.equal(q.auto,'eco');
  sample(q,34,1);assert.equal(q.auto,'balanced');
});
test('idle intervals, explicit user quality and reduced motion do not alter automatic policy',()=>{
  for(const [initial,ms,active] of [[{},47,false],[{},240,true],[{requestedQuality:'ultra'},47,true],[{motion:{matches:true}},47,true]]){
    const q=policy(initial);
    sample(q,ms,240,active);
    assert.equal(q.auto,'balanced');assert.equal(q.layoutDirty,false);
  }
  assert.equal(MaterialEngine.prototype._quality.call(policy({motion:{matches:true},requestedQuality:'ultra'})),'static');
});
test('pointer coordinates stay aligned when a containing panel scales and translates',()=>{
  const root={offsetWidth:800,offsetHeight:400,clientLeft:2,clientTop:1,
    getBoundingClientRect:()=>({left:35,top:15,width:400,height:300})};
  const subject={root,_metrics:MaterialEngine.prototype._metrics};
  assert.deepEqual(MaterialEngine.prototype._point.call(subject,{clientX:86,clientY:75.75}),[100,80]);
});
