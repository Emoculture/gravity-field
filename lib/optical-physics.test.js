import test from 'node:test';
import assert from 'node:assert/strict';
import {lightTemperature,resolveOpticalDepth,resolveOpticalLights,rippleProfile} from './optical-physics.js';

test('Depth is opt-in, caps layers by quality, resolves front-to-back and bounds input',()=>{
  assert.equal(resolveOpticalDepth(),null);
  assert.equal(resolveOpticalDepth(false),null);
  assert.equal(resolveOpticalDepth({},'static'),null);
  assert.equal(resolveOpticalDepth({thickness:-1}),null);
  const input={thickness:Infinity,parallax:9,layers:[
    {depth:.8,refraction:7},{depth:.2,dispersion:4,reflectivity:8},{depth:.57,opacity:1},{depth:.1}
  ]};
  const full=resolveOpticalDepth(input,'ultra',{x:-50,y:600},100,300);
  assert.equal(full.thickness,12);
  assert.deepEqual(full.shift,[-2,2]);
  assert.deepEqual(full.layers.map(l=>l.depth),[.2,.57,.8]);
  assert.deepEqual([full.layers[0].dispersion,full.layers[0].reflectivity,full.layers[2].refraction],[1,1,2]);
  assert.equal(resolveOpticalDepth(input,'balanced').layers.length,2);
  assert.deepEqual(resolveOpticalDepth(input,'eco').layers.map(l=>[l.dispersion,l.reflectivity]),[[0,0]]);
  assert.deepEqual(resolveOpticalDepth({layers:[]}).layers,[]);
});

test('Lighting handles point, directional and pointer following with bounded temperature',()=>{
  assert.deepEqual(resolveOpticalLights(false),[]);
  assert.deepEqual(resolveOpticalLights({},'static'),[]);
  const sources=[
    {direction:[3,4],temperature:1900,intensity:9},
    {x:23,y:45,radius:8,temperature:9600},
    {followPointer:true},
    {direction:[0,0]},
    {temperature:-1000}
  ];
  const lamps=resolveOpticalLights({sources},'ultra',{x:40,y:72});
  assert.equal(lamps.length,4);
  assert.deepEqual(lamps[0].vec,[.6,.8]); assert.equal(lamps[0].intensity,4);
  assert.ok(lamps[0].color[2]<lamps[1].color[2]);
  assert.deepEqual(lamps[1].vec,[23,45]); assert.equal(lamps[1].radius,12);
  assert.deepEqual(lamps[2].vec,[40,72]);
  assert.deepEqual(lamps[3].vec,[-.6,-.8]);
  assert.equal(resolveOpticalLights({sources},'eco').length,1);
  assert.ok(lightTemperature(12000).every(x=>Number.isFinite(x)&&x>=0&&x<=1));
});

test('Ripple keeps legacy behavior until opted in and distinguishes material damping and speed',()=>{
  const base=rippleProfile('glass');
  assert.equal(base.speed,235); assert.equal(base.damping,1.68);
  assert.ok(Math.abs((2*Math.PI/base.wavelength)-.24)<1e-10);
  assert.ok(Math.abs((1/(base.width*base.width))-.0011)<1e-10);
  assert.equal(rippleProfile('glass',false),null);
  const ids=['glass','ferrofluid','elastic-gel'];
  assert.equal(new Set(ids.map(id=>rippleProfile(id,{}).speed)).size,3);
  assert.equal(new Set(ids.map(id=>rippleProfile(id,{}).damping)).size,3);
  assert.deepEqual(rippleProfile('glass',{amplitude:-3, speed:99,damping:20}),
    {amplitude:0,speed:99,damping:6,wavelength:25,width:29});
});
