import test from 'node:test';
import assert from 'node:assert/strict';
import { GravityFusion } from './gravity-fusion.js';
import { MaterialPhysics } from './material-physics.js';

const box=(id,x,y=70,more={})=>({id,x,y,width:60,height:48,radius:14,group:3,...more});
const pair=(gap=15,more={})=>[box('a',70),box('b',130+gap,70,more)];
function settle(fusion,shapes,options){
  let out;
  for(let i=0;i<180;i++)out=fusion.step(shapes,1/60,options);
  return out;
}

test('fusion is opt-in and explicit same-group only; source geometry is immutable',()=>{
  const shapes=Object.freeze(pair().map(Object.freeze));
  assert.deepEqual(settle(new GravityFusion(),shapes),[]);
  const fusion=new GravityFusion({enabled:true});
  assert.equal(settle(fusion,shapes).length,1);
  for(const s of [pair(15,{group:8}),pair(15,{group:-1}),pair(15,{group:undefined}),pair(15,{id:undefined})])
    assert.deepEqual(fusion.step(s,1/60),[]);
  assert.equal(shapes[0].x,70);
  assert.equal(shapes[1].width,60);
});

test('liquid neck forms, stretches and separates continuously',()=>{
  const fusion=new GravityFusion({enabled:true,tension:.1});
  const gap30=pair(30);
  const a=fusion.step(gap30,1/60)[0];
  const b=fusion.step(gap30,1/60)[0];
  assert.ok(a.height<b.height&&fusion.active);
  const atRest=settle(fusion,gap30)[0];
  assert.equal(fusion.active,false);
  assert.ok(atRest.width>30&&atRest.height>b.height);
  assert.equal(atRest.x,115);
  assert.equal(atRest.group,3);
  assert.equal(atRest.radius,atRest.height*.5);
  const departing=pair(58);
  const thin=fusion.step(departing,1/60)[0];
  assert.ok(thin.height<atRest.height&&thin.width>atRest.width);
  assert.deepEqual(settle(fusion,departing),[]);
  assert.equal(fusion.active,false);
});

test('tension tightens neck and range without changing original components',()=>{
  const soft=new GravityFusion({enabled:true,tension:0});
  const tight=new GravityFusion({enabled:true,tension:1});
  assert.ok(settle(soft,pair())[0].height>settle(tight,pair())[0].height);
  assert.equal(settle(soft,pair(48)).length,1);
  assert.deepEqual(settle(tight,pair(48)),[]);
});

test('never exceeds spare decorative capacity and deactivates in static mode',()=>{
  const fusion=new GravityFusion({enabled:true});
  const shapes=[...pair(),box('c',225),box('d',300)];
  assert.equal(settle(fusion,shapes,{capacity:1}).length,1);
  assert.deepEqual(fusion.step(shapes,1/60,{capacity:0}),[]);
  assert.equal(fusion.active,false);
  assert.ok(settle(fusion,shapes).length>1);
  assert.deepEqual(fusion.step(shapes,1/60,{motion:false}),[]);
  assert.equal(fusion.active,false);
});

test('polygon and rotated rounded-box intersections anchor optical geometry',()=>{
  const fusion=new GravityFusion({enabled:true});
  const shapes=[box('a',70,70,{vertices:[[0,0],[.5,0],[.5,1],[0,1]]}),
    box('b',135,70,{rotation:Math.PI/2})];
  const [bridge]=settle(fusion,shapes);
  assert.ok(bridge.width>41&&bridge.width<60);
  assert.ok(Math.abs(bridge.x-90.5)<1e-8);
  assert.equal(bridge.rotation,0);
});

test('unsettled formation is independent of sample frequency',()=>{
  function sample(hz) {
    const fusion=new GravityFusion({enabled:true});
    let out;
    for(let i=0;i<hz/12;i++)out=fusion.step(pair(),1/hz);
    return out[0].height;
  }
  assert.ok(Math.abs(sample(60)-sample(144))<1e-9);
});

test('underlying attraction moves same group, not isolated neighboring regions',()=>{
  const physics=new MaterialPhysics({attraction:.9});
  const shapes=[...pair(),box('isolated',75,130,{group:-1})];
  physics.sync(shapes);
  const [left,right,isolated]=physics.step(.1);
  assert.ok(left.x>shapes[0].x);
  assert.ok(right.x<shapes[1].x);
  assert.equal(isolated.x,shapes[2].x);
  assert.equal(isolated.y,shapes[2].y);
});

test('one collision pulse per contact with separate radius and spare-capacity policies',()=>{
  const fusion=new GravityFusion({enabled:true});
  const noBudget={capacity:0};
  fusion.step(pair(9),1/60,noBudget);
  assert.deepEqual(fusion.step(pair(-1),1/60,noBudget),[]);
  assert.equal(fusion.collisions.length,1);
  assert.ok(fusion.collisions[0].strength>.5);
  assert.ok(Math.abs(fusion.collisions[0].x-99.5)<1e-8);
  for(let i=0;i<20;i++) {
    fusion.step(pair(.2),1/60,noBudget);
    fusion.step(pair(-.4),1/60,noBudget);
    assert.deepEqual(fusion.collisions,[]);
  }
  fusion.step(pair(10),1/60,noBudget);
  fusion.step(pair(-1),0,noBudget);
  assert.equal(fusion.collisions.length,1);
  fusion.step(pair(-1),1/60,{motion:false});
  assert.deepEqual(fusion.collisions,[]);
});
