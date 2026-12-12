import test from 'node:test';
import assert from 'node:assert/strict';
import {ParticleField,particleBudget} from './gravity-particles.js';
const shape={id:'a',x:100,y:80,width:100,height:65,rotation:.4};
test('Particles opt in, bound density and retain transient activity only',()=>{
  const p=new ParticleField();
  assert.equal(p.burst(100,80),false);assert.equal(p.awake,false);
  p.configure({density:1});
  assert.equal(p.burst(100,80),true);assert.equal(p.awake,true);
  for(let i=0;i<100;i++)p.burst(100,80);
  const a=p.step(1/60,{shapes:[shape],quality:'eco'});
  assert.equal(a.length,particleBudget('eco',1));assert.ok(a.every(x=>x.shapeId==='a'));
  for(let i=0;i<120;i++)p.step(1/120,{shapes:[shape],quality:'eco'});
  assert.equal(p.awake,false);
});
test('Movement and rising audio emit particles, static audio and idle do not sustain them',()=>{
  const p=new ParticleField({density:1});
  assert.equal(p.step(1/60,{shapes:[shape]}).length,0);
  assert.ok(p.step(1/60,{shapes:[{...shape,x:140}]}).length>0);
  p.clear();
  assert.ok(p.step(1/60,{audio:{peak:.8},shapes:[shape]}).length>0);
  for(let i=0;i<120;i++)p.step(1/120,{audio:{peak:.8},shapes:[shape]});
  assert.equal(p.awake,false);
  p.burst(100,80);p.step(1/60,{shapes:[shape],quality:'static'});
  assert.equal(p.awake,false);
});
test('Removed owner, disable and offscreen burst never leave hanging sprites',()=>{
  const p=new ParticleField({density:1});
  assert.equal(p.burst(500,500),true);assert.equal(p.step(1/60,{shapes:[shape]}).length,0);
  p.burst(100,80);assert.ok(p.step(1/60,{shapes:[shape]}).length);
  p.step(1/60,{shapes:[]});assert.equal(p.awake,false);
  p.burst(100,80);p.configure(false);assert.equal(p.awake,false);
  assert.equal(particleBudget('eco',1,false),48);
  assert.equal(particleBudget('static',1,false),0);
});
