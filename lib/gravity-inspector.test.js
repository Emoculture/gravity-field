import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readGravityInspector} from './gravity-inspector.js';
const shape={id:'steel',x:10,y:15,width:20,height:30,radius:8,rotation:.2,group:3,vertices:[[0,0],[.5,1],[1,0]]};
test('debug snapshot copies optical geometry, DOM hit AABBs and real metrics only',()=>{
  const el={tagName:'BUTTON',isConnected:true,textContent:'never exported',value:'secret',getBoundingClientRect:()=>({x:1,y:2,width:23,height:33})};
  const e={id:'steel',el,base:shape,options:{private:'never exported'}};
  const engine={root:{},entries:new Map([['steel',e]]),rendered:[shape],bridges:[shape],material:'glass',theme:'dark',current:{refraction:.65,tint:[1,.8,.9]},
    stats:{mode:'webgl2',fps:119,frameMs:8.4,active:true,rendererStats:{gpuMs:null,drawCalls:3}},
    opticalPhysics:{depth:{layers:[{depth:.5,key:'secret'}]},other:{key:'secret'}},fusion:{enabled:true,reach:58,tension:.6,limit:8}};
  const r=readGravityInspector(engine);
  assert.equal(r.schema,'gravity-field.inspector/v1');
  assert.equal(r.performance.fps,119);assert.equal(r.performance.gpuMs,null);assert.equal(r.performance.drawCalls,3);
  assert.equal(r.surfaces[1].kind,'bridge');assert.equal(r.surfaces[1].hit,null);
  assert.deepEqual(r.surfaces[0].hit,{x:1,y:2,width:23,height:33});
  assert.equal(r.surfaces[0].optical.rotation,.2);
  assert.equal(r.parameters.opticalPhysics.depth.layers[0].depth,.5);
  r.surfaces[0].optical.vertices[0][0]=42;
  assert.equal(shape.vertices[0][0],0);
  assert.doesNotMatch(JSON.stringify(r),/never exported|secret/);
});
test('inspector distinguishes hidden or unavailable measurements from actual zero',()=>{
  const r=readGravityInspector({root:{},entries:new Map([['off',{id:'off',el:{isConnected:false}}]]),stats:{fps:0}});
  assert.equal(r.performance.fps,0);assert.equal(r.performance.cpuMs,null);assert.equal(r.performance.gpuMs,null);
  assert.equal(r.surfaces[0].hit,null);assert.equal(r.surfaces[0].drawn,false);
  assert.throws(()=>readGravityInspector({}),TypeError);
});
