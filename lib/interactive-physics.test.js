import test from 'node:test';
import assert from 'node:assert/strict';
import { MotionWorld,createMotionWorld } from './interactive-physics.js';

const box=(id,x=0,props={})=>({id,x,y:0,width:80,height:40,radius:14,...props});
const isolated={attraction:0,repulsion:0};
const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
function settle(world) {
  for(let i=0;i<1500&&world.active;i++)world.step(1/60);
  assert.equal(world.active,false,'world must sleep');
  return world.snapshot();
}

test('world owns independent targets, retains moving ids, and removes eliminated bodies atomically',()=>{
  const w=createMotionWorld(isolated);
  assert.ok(w instanceof MotionWorld);
  const a=box('a'),b=box('b',900);
  w.sync([a,b]);
  a.x=-100;
  assert.equal(w.snapshot()[0].x,0);
  assert.equal(w.target('a',{x:120}),true);
  const [pose]=w.step(.04);
  w.sync([b,box('a',120)]);
  assert.deepEqual(w.snapshot()[1],pose);
  assert.throws(()=>w.sync([a,a]),/Duplicate/);
  assert.deepEqual(w.snapshot()[1],pose);
  assert.equal(w.kick('missing',90,0),false);
  assert.equal(w.target('missing',{x:1}),false);
  w.sync([b]);
  w.sync([a,b]);
  assert.equal(w.snapshot()[0].vx,0);
  w.clear();
  assert.deepEqual(w.step(.1),[]);
  assert.equal(w.active,false);
});

test('near peers attract or repel by edge distance; unlike groups and isolated shapes never couple',()=>{
  const w=new MotionWorld({attraction:1,repulsion:0});
  w.sync([box('wide',0,{width:440}),box('near',262),box('far',600),box('x',258,{group:1}),
    box('iso',250,{group:-1}),box('iso2',295,{group:-1})]);
  const [a,b,c,x,i,j]=settle(w);
  assert.ok(a.x>0&&b.x<262);
  close(a.x,262-b.x);
  assert.deepEqual([c.x,x.x,i.x,j.x],[600,258,250,295]);
  w.set({attraction:0,repulsion:1});
  const [r,s]=settle(w);
  assert.ok(r.x<0&&s.x>262);
  w.set(isolated);
  assert.deepEqual(settle(w).map(p=>p.x),[0,262,600,258,250,295]);
});

test('coincident anchors and crowded fields stay bounded and stable regardless of registration order',()=>{
  const poses=Array.from({length:12},(_,i)=>box('id'+i));
  const run=shapes=>{
    const w=createMotionWorld({repulsion:1});
    w.sync(shapes);
    return settle(w);
  };
  const a=run(poses), b=run(poses.slice().reverse()).reverse();
  assert.ok(a[0].x!==a[1].x);
  a.forEach((s,i)=>{
    close(s.x,b[i].x);
    assert.ok(Math.abs(s.x)<=11);
  });
});

test('mass changes impulse response and acceleration; constrained transfer conserves free-body momentum',()=>{
  const w=createMotionWorld(isolated);
  w.sync([box('a',0,{mass:2}),box('b',80,{mass:.5}),box('c',500)]);
  w.kick('a',140,-60);
  const p=w.snapshot();
  assert.ok(p[1].vx>0&&p[1].vy<0&&p[0].vx<70);
  assert.equal(p[2].vx,0);
  close(p.reduce((n,q)=>n+q.mass*q.vx,0),140);
  close(p.reduce((n,q)=>n+q.mass*q.vy,0),-60);
  settle(w);
  w.sync([box('a',0,{mass:.5}),box('b',400,{mass:4})]);
  w.target('a',{x:50});w.target('b',{x:450});
  const [light,heavy]=w.step(.04);
  assert.ok(light.x>heavy.x-400);
  const [l,h]=settle(w);
  close(l.x,50);close(h.x,450);
});

test('drag wakes neighbours without explicit kick; inertia controls release, a held body stops',()=>{
  function run(inertia) {
    const w=createMotionWorld({...isolated,inertia});
    w.sync([box('a',0),box('b',95)]);
    w.target('a',{x:20});
    const [drag,peer]=w.step(1/60,{dragging:'a'});
    assert.equal(drag.x,20);
    assert.equal(w.kick('a',150,0),false);
    if(inertia)assert.ok(peer.vx>0);
    const [release]=w.step(1/60,{dragging:null});
    w.target('a',{x:-10});
    w.step(1/60,{dragging:'a'});
    const [held]=settle(w);
    assert.equal(held.x,-10);
    assert.equal(held.vx,0);
    return release.x;
  }
  close(run(0),20);
  assert.ok(run(1)>20);
});

test('dynamic propagation applies to geometry changes and preserves frame-rate equivalence',()=>{
  function run(hz) {
    const w=createMotionWorld({mass:1.75,viscosity:.31,elasticity:.75});
    w.sync([box('a',0),box('b',84)]);
    w.target('a',{x:34,y:-8,width:105,radius:12,rotation:.5});
    for(let i=0;i<hz/5;i++)w.step(1/hz);
    return w.snapshot();
  }
  const a=run(30),b=run(60),c=run(120);
  assert.notEqual(a[1].y,0);
  for(const key of ['x','y','vx','vy','width','radius','rotation'])for(const i of [0,1]){
    close(a[i][key],b[i][key]);close(a[i][key],c[i][key]);
  }
});

test('retargeting mid-flight preserves all values and velocities; viscosity damps overshoot',()=>{
  function run(viscosity) {
    const w=createMotionWorld({...isolated,viscosity,elasticity:.96});
    w.sync([box('card')]);
    w.target('card',{x:180,width:204,height:120,radius:32,rotation:.6});
    const before=w.step(.04);
    assert.ok(before[0].vx>0);
    w.target('card',{x:10,width:60,height:32,radius:16,rotation:-.5});
    assert.deepEqual(w.snapshot(),before);
    assert.deepEqual(w.step(0),before);
    let min=Infinity;
    for(let i=0;i<90;i++) {
      const [s]=w.step(1/120);
      min=Math.min(min,s.x);
      assert.ok(s.radius>=0 && s.radius<=Math.min(s.width,s.height)/2);
    }
    const [s]=settle(w);
    close(s.x,10);close(s.width,60);close(s.rotation,-.5);
    return min;
  }
  assert.ok(run(0)<0);
  assert.ok(run(1)>=10-1e-5);
});

test('rotated and oversized bodies stay inside offset bounds during overshoot and resize',()=>{
  const bounds={x:10,y:15,width:200,height:100};
  const w=new MotionWorld({...isolated,bounds,viscosity:0});
  bounds.width=500; w.settings.bounds.x=100;
  assert.equal(w.settings.bounds.width,200);assert.equal(w.settings.bounds.x,10);
  w.sync([box('p',120,{y:65,rotation:Math.PI/2})]);
  w.kick('p',8000,1600);
  w.target('p',{x:290,y:-55});
  for(let i=0;i<120;i++) {
    const [s]=w.step(1/120);
    assert.ok(s.x<=190+1e-6&&s.x>=30-1e-6&&s.y>=55-1e-6&&s.y<=75+1e-6);
  }
  const [s]=settle(w);
  close(s.x,190);close(s.y,55);
  w.target('p',{width:400,height:500});
  const [big]=settle(w);
  close(big.x,110);close(big.y,65);
});

test('pinned neighbours do not move on impulse; reduced motion cancels residual energy and sleeps',()=>{
  const w=createMotionWorld();
  const shapes=[box('a',0,{pinned:true}),box('b',90)];
  w.sync(shapes);
  assert.equal(w.kick('a',100,20),false);
  w.kick('b',250,30);
  const [a,b]=w.step(.05);
  assert.equal(a.x,0);assert.equal(a.vx,0);assert.notEqual(b.x,90);
  const [,fixed]=w.step(.016,{reducedMotion:true});
  assert.equal(fixed.x,90);assert.equal(fixed.vx,0);
  assert.equal(w.active,false);
  assert.equal(w.kick('b',90,50),false);
  w.set({reducedMotion:false});
  assert.ok(settle(w)[1].x<90);
  w.sync(shapes);
  assert.equal(w.active,false);
});

test('invalid optional numbers do not corrupt state; stale frame catch-up is bounded',()=>{
  const w=createMotionWorld({mass:-30,viscosity:100,inertia:NaN,bounds:{width:NaN}});
  assert.equal(w.settings.mass,.1);assert.equal(w.settings.viscosity,1);
  assert.equal(w.settings.bounds,null);
  w.sync([box('a',NaN,{mass:200,radius:-12}),box('b',Infinity,{height:-3})]);
  w.target('a',{x:30});
  assert.equal(w.kick('a',Infinity,1),false);
  const initial=w.snapshot();
  for(const dt of [-1,NaN,Infinity])assert.deepEqual(w.step(dt),initial);
  for(const p of w.step(5000)){
    for(const k of ['x','y','width','height','radius','rotation','vx','vy','mass'])assert.ok(Number.isFinite(p[k]));
  }
  assert.equal(w.active,true);
  settle(w);
});
