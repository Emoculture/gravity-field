import test from 'node:test';
import assert from 'node:assert/strict';
import {MATERIALS,QUALITIES,materialAt,blendMaterial} from './materials.js';
test('material samples are independent and overrides are bounded',()=>{
  const sample=materialAt('glass',{attraction:2,refraction:-1,tint:[0,.5,2]});
  assert.equal(sample.attraction,1);assert.equal(sample.refraction,0);assert.deepEqual(sample.tint,[0,.5,1]);
  sample.tint[0]=1;assert.equal(MATERIALS.glass.tint[0],.92);
  assert.deepEqual(materialAt('__proto__'),materialAt('glass'));
});
test('optics and physics continuously interpolate with correct endpoints',()=>{
  const a=materialAt('glass'),b=materialAt('ferrofluid'),m=blendMaterial(a,b,.5);
  for(const key of ['refraction','merge','viscosity','attraction']) assert.equal(m[key],a[key]+(b[key]-a[key])*.5);
  assert.deepEqual(blendMaterial(a,b,1),b);assert.ok(QUALITIES.eco.dpr<QUALITIES.balanced.dpr);
});
