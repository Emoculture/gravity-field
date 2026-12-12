import test from 'node:test';
import assert from 'node:assert/strict';
import { MaterialPhysics } from './material-physics.js';

const shape = (id, x = 0, y = 0, attrs = {}) =>
  ({id, x, y, width: 80, height: 40, radius: 16, ...attrs});

function settle(field, options) {
  let out;
  for (let i = 0; i < 1500; i++) {
    out = field.step(1/120, options);
    if (!field.active) return out;
  }
  assert.fail('Field never settled');
}

function close(a, b, delta = 1e-8) {
  assert.ok(Math.abs(a - b) < delta, `${a} != ${b}`);
}

test('work density damps a single tactile response, then restores its exact preset', () => {
  const field = new MaterialPhysics({elasticity:.75,viscosity:.38});
  const a = shape('a'), b = shape('b',250);
  const pressed = {pressed:'a'};
  field.sync([a,b]);
  const [rest, neighbour] = settle(field,pressed);
  field.sync([{...a,workActivity:1},b]);
  const [dense, unchanged] = settle(field,pressed);
  assert.ok(dense.height > rest.height && dense.height < a.height);
  assert.deepEqual(unchanged,neighbour);
  field.sync([{...a,workActivity:0},b]);
  const [restored] = settle(field,pressed);
  assert.deepEqual(restored,{...rest,workActivity:0});
  const [released] = settle(field);
  assert.deepEqual([released.width,released.height,field.active],[a.width,a.height,false]);
});

test('multiple groups, isolated controls and distant neighbours', () => {
  const field = new MaterialPhysics({attraction:1});
  const shapes = [shape('thin', 0, 0, {width:300}), shape('near', 200),
    shape('far', 450), shape('iso', 185, 0, {group:-1}), shape('iso2', 220, 0, {group:-1}),
    shape('other', 195, 0, {group:1})];
  field.sync(shapes);
  const [a,b,c,d,e,f] = settle(field);
  assert.ok(a.x > 0 && a.x < 7);
  close(a.x, 200-b.x);
  assert.deepEqual([c.x,d.x,e.x,f.x], [450,185,220,195]);
  field.sync(shapes);
  assert.equal(field.active, false);
  assert.deepEqual(settle(field,{attraction:0}).map(s=>s.x), shapes.map(s=>s.x));
});

test('rotated and very thin shapes couple through edges, not large bounding circles', () => {
  const field = new MaterialPhysics();
  const bar = shape('a',0,0,{width:500,height:18,radius:9});
  const neighbour = shape('b', 0, 290);
  field.sync([bar,neighbour]);
  assert.equal(settle(field)[0].y, 0);
  field.sync([{...bar,rotation:Math.PI/2},neighbour]);
  assert.ok(settle(field)[0].y > 0);
});

test('pair forces are bounded, permutation invariant and finite for coincident centres', () => {
  const shapes = Array.from({length:24}, (_,i) => shape(String(i), i ? 80 : 0));
  const field = new MaterialPhysics({attraction:1});
  field.sync(shapes);
  const pose = settle(field);
  assert.ok(pose[0].x <= 0.32*20);
  field.clear();
  field.sync(shapes.reverse());
  const reverse = settle(field).reverse();
  pose.forEach((s,i) => {
    close(s.x, reverse[i].x);
    close(s.y, reverse[i].y);
  });
});

test('integrates equal elapsed time across 30 Hz, 120 Hz and irregular long frames', () => {
  for (const viscosity of [0,0.55,1]) {
    const run = timeline => {
      const field = new MaterialPhysics({viscosity,elasticity:0.44});
      field.sync([shape('a'),shape('b',112)]);
      field.kick('a',160,80);
      field.sync([shape('a',6,10,{width:140,height:60,radius:24}),shape('b',108)]);
      return timeline.map(dt => field.step(dt)).at(-1);
    };
    const slow = run(Array(6).fill(1/30));
    const fast = run(Array(24).fill(1/120));
    const irregular = run([0.153,0.047]);
    for (const key of ['x','y','width','height','radius']) {
      for (let i=0; i<2; i++) {
        close(slow[i][key], fast[i][key]);
        close(slow[i][key], irregular[i][key]);
      }
    }
  }
});

test('kick shares momentum with nearby peers only, runs to rest, ignores unknown ids', () => {
  const field = new MaterialPhysics({attraction:0});
  field.sync([shape('a'), shape('b',80), shape('c',94), shape('d',600), shape('e',0,42,{group:1})]);
  settle(field);
  field.kick('ghost', 100,200);
  assert.equal(field.active,false);
  field.kick('a', 0, 130);
  assert.equal(field.active,true);
  const [a,b,c,d,e] = field.step(1/60);
  assert.ok(a.y > b.y && b.y > c.y && c.y > 0);
  assert.equal(d.y,0);
  assert.equal(e.y,42);
  const single = new MaterialPhysics();
  single.sync([shape('solo')]);
  single.kick('solo',0,130);
  close(a.y+b.y+c.y,single.step(1/60)[0].y);
  assert.deepEqual(settle(field).map(s=>s.y),[0,0,0,0,42]);
});

test('hover, press, direct drag and release alter geometry without drifting anchors', () => {
  const field = new MaterialPhysics();
  const start = shape('button',20,50);
  field.sync([start]);
  assert.ok(settle(field,{pointer:[43,42]})[0].x > 20);
  assert.ok(settle(field,{pressed:'button'})[0].height < start.height);
  settle(field);
  field.step(1/60,{dragging:'button'});
  field.sync([{...start,x:60}]);
  const [drag] = field.step(1/60,{dragging:'button',pointer:[200,200]});
  assert.equal(drag.x,60);
  assert.equal(drag.y,50);
  assert.notEqual(drag.height,start.height);
  assert.ok(field.step(1/60)[0].x > 60);
  const [rest] = settle(field);
  assert.deepEqual(rest,{...start,x:60,rotation:0});
});

test('sync keeps identity and updated metadata across reordering; removals discard old velocity', () => {
  const field = new MaterialPhysics({attraction:0});
  const a = shape('a',0), b = shape('b',200);
  field.sync([a,b]);
  field.kick('a', 150, 0);
  field.sync([b,{...a,label:'new',x:10}]);
  const [before,after] = field.step(1/60);
  assert.equal(before.id,'b');
  assert.equal(before.x,200);
  assert.equal(after.label,'new');
  assert.ok(after.x > 0 && after.x < 10);
  field.sync([b]);
  field.sync([a,b]);
  assert.equal(field.step(1/60)[0].x,0);
  field.sync([]);
  assert.deepEqual(field.step(1/60),[]);
  assert.equal(field.active,false);
  assert.throws(()=>field.sync([a,a]),/Duplicate/);
});

test('interpolates dimensions, shortest rotation and corresponding polygon vertices', () => {
  const field = new MaterialPhysics();
  const vertices = [[0,0],[1,0],[1,1],[0,1]];
  field.sync([shape('a',0,0,{vertices,rotation:Math.PI-0.1})]);
  const goal = shape('a',0,0,{width:60,height:32,radius:4,rotation:-Math.PI+0.1,
    vertices:[[0,0.2],[0.8,0],[1,0.8],[0.2,1]]});
  field.sync([goal]);
  const [mid] = field.step(1/60);
  assert.ok(mid.width > 60 && mid.width < 80);
  assert.ok(mid.height > 32 && mid.height < 40);
  assert.ok(mid.radius > 4 && mid.radius < 16);
  assert.ok(mid.rotation > Math.PI-0.1 && mid.rotation < Math.PI);
  assert.ok(mid.vertices[0][1] > 0 && mid.vertices[0][1] < 0.2);
  const [end] = settle(field);
  assert.deepEqual(end.vertices,goal.vertices);
  close(end.rotation, Math.PI+0.1);
  field.sync([{...goal,vertices:vertices.slice(0,3)}]);
  assert.equal(settle(field)[0].vertices.length,3);
  field.sync([shape('a')]);
  assert.equal(settle(field)[0].vertices,undefined);
});

test('bounds account for size and rotation during overshoot and direct drag', () => {
  const field = new MaterialPhysics({bounds:{x:10,y:15,width:200,height:100},viscosity:0});
  field.sync([shape('a',100,65,{rotation:Math.PI/2})]);
  field.kick('a',1000000,1000000);
  field.sync([shape('a',400,-20,{rotation:Math.PI/2})]);
  for (let i=0;i<60;i++) {
    const [s] = field.step(1/60, i < 10 ? {dragging:'a'} : {});
    assert.ok(s.x+s.height/2 <= 210+1e-8);
    assert.ok(s.y-s.width/2 >= 15-1e-8);
  }
  const [s] = settle(field);
  close(s.x,190);
  close(s.y,55);
  field.sync([shape('a',0,0,{width:500,height:300})]);
  const [big] = settle(field);
  close(big.x,110);
  close(big.y,65);
});

test('new polygon topology preserves old corners, handles reversed winding and removes spare edges at rest', () => {
  const field = new MaterialPhysics();
  const triangle = [[.5,0],[1,1],[0,1]];
  const hexagon = [[1,.25],[.5,0],[0,.25],[0,.75],[.5,1],[1,.75]];
  const set = vertices => field.sync([shape('poly',0,0,{vertices})]);
  set(triangle);
  set(hexagon);
  const [before] = field.step(0);
  assert.equal(before.vertices.length,6);
  for (const [x,y] of triangle) assert.ok(before.vertices.some(([u,v])=>x===u && y===v));
  const [mid] = field.step(1/60);
  assert.notDeepEqual(mid.vertices,before.vertices);
  assert.notDeepEqual(mid.vertices,hexagon);
  set(hexagon);
  assert.deepEqual(settle(field)[0].vertices,hexagon);
  set(triangle);
  assert.equal(field.step(1/60)[0].vertices.length,6);
  assert.deepEqual(settle(field)[0].vertices,triangle);
  set([triangle[2],triangle[1],triangle[0]]);
  assert.deepEqual(field.step(0)[0].vertices,triangle.slice().reverse());
  assert.equal(field.active,false);
});

test('invalid optional inputs, suspended frames and zero dimensions stay finite', () => {
  const field = new MaterialPhysics({attraction:1e6});
  field.sync([shape('a',Infinity,NaN,{width:-20,radius:Infinity}),shape('b')]);
  field.kick('b',NaN,Infinity);
  for (const dt of [-1,0,NaN,Infinity,1e9]) {
    const out = field.step(dt, {pointer:[NaN,42],elasticity:-10,viscosity:Infinity});
    for (const s of out) {
      for (const k of ['x','y','width','height','radius','rotation']) assert.ok(Number.isFinite(s[k]));
      assert.ok(s.width >= 0 && s.height >= 0 && s.radius >= 0 && s.radius <= Math.min(s.width,s.height)/2);
    }
  }
  field.sync([shape('panel',0,0,{width:800,height:500})]);
  field.sync([shape('panel',0,0,{width:30,height:30})]);
  for (let i=0;i<60;i++) {
    const [panel] = field.step(1/60,{viscosity:0,elasticity:1});
    assert.ok(panel.width > 0 && panel.height > 0);
  }
});
