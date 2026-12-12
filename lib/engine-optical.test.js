import test from 'node:test';
import assert from 'node:assert/strict';
import { MaterialEngine } from './engine.js';
import { GravityFusion } from './gravity-fusion.js';

const make=()=>{
  const se=Object.create(MaterialEngine.prototype);
  Object.assign(se,{opticalPhysics:{},waveCalls:0,waves:[],_wake(){this.waveCalls++;},
    _quality:()=> 'balanced', win:{performance:{now:()=>400}},doc:{hidden:false},
    visible:true,fusion:new GravityFusion(),invalidate(){this.invalidated=true;}});
  return se;
};

test('effect flags are independent and an off ripple clears pending waves',()=>{
  const e=make();
  e.pulse(25,35);
  e.setOpticalPhysics({depth:{thickness:12},light:{sources:[]}});
  assert.equal(e.waves.length,1);
  e.setOpticalPhysics({ripple:false});
  assert.equal(e.waves.length,0);
  assert.equal(e.opticalPhysics.depth.thickness,12);
  e.pulse(25,35);
  assert.equal(e.waves.length,0);
  e.setOpticalPhysics({ripple:undefined});
  e.pulse(25,35);
  assert.equal(e.waves.length,1);
});

test('host audio carries only bounded optical metrics and honors quiet/hidden states',()=>{
  const e=make();
  e.setAudioFeatures({amplitude:.7,peak:3,bass:-1,treble:2,mid:NaN,raw:[1,2]},
    {sensitivity:4});
  assert.deepEqual(e.hostAudio,{peak:1,bass:0,mid:0,treble:1,at:400});
  e.setAudioFeatures({amplitude:0,peak:0});
  assert.equal(e.hostAudio,null);
  e.doc.hidden=true;
  e.setAudioFeatures({amplitude:.8});
  assert.equal(e.hostAudio,null);
  e.doc.hidden=false;
  e.setAudioFeatures({amplitude:.8});
  e.setAudioFeatures(null);
  assert.equal(e.hostAudio,null);
});

test('fusion policy is opt-in and invalidates geometry',()=>{
  const e=make();
  assert.equal(e.fusion.enabled,false);
  e.setFusion({tension:.7});
  assert.equal(e.fusion.enabled,true);
  assert.equal(e.fusion.tension,.7);
  assert.equal(e.invalidated,true);
  e.setFusion(false);
  assert.equal(e.fusion.enabled,false);
  assert.equal(e.fusionScoped,true);
});
