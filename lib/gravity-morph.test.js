import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMorph, MorphBody, MORPH_PAIRS, resampleClosed, morphPath } from './gravity-morph.js';

const near=(x,y,d=1e-8)=>assert.ok(Math.abs(x-y)<d,`${x} != ${y}`);
const matches=(actual,expected)=>{for(const key of ['x','y','width','height']) near(actual[key],expected[key]);};
const star=Array.from({length:10},(_,i)=>{
  const t=Math.PI*.2*i, r=i%2?34:99;
  return [160+Math.cos(t)*r,110+Math.sin(t)*r];
});
const [button,menu]=MORPH_PAIRS.buttonMenu;

test('Morph: winding, seam, duplicates, narrow pill and concave corners',()=>{
  const base=resampleClosed(star,61);
  const shifted=star.slice(3).concat(star.slice(0,3));
  assert.deepEqual(resampleClosed([...shifted,shifted[0]].reverse(),61),base);
  assert.deepEqual(resampleClosed([star[0],...star],61),base);
  for(const [x,y] of star) assert.ok(base.some(p=>p[0]===x && p[1]===y));
  assert.equal(base.length,61);
  assert.notDeepEqual(base[0],base.at(-1));
  assert.match(morphPath(base),/^M[-\d . ,]+Z$/);
  for(const count of [8,17,64,256]) {
    const rect={x:-20,y:14,width:9,height:512,radius:5};
    const b=new MorphBody(rect,{samples:count});
    matches(b.snapshot().bounds,rect);
    assert.equal(b.snapshot().points.length,count);
  }
  assert.equal(resampleClosed(star,Infinity).length,64);
  assert.equal(resampleClosed(star,999).length,256);
  assert.equal(resampleClosed(star,1).length,8);
  const circle=resampleClosed({width:100,height:100,radius:50},12);
  for(const [x,y] of circle) near(Math.hypot(x-50,y-50),50);
});

test('Morph: over-budget contours use perimeter not vertex-index interpolation',()=>{
  const dense=Array.from({length:101},(_,i)=>[i,0]).concat([[100,100],[0,100]]);
  assert.deepEqual(resampleClosed(dense,8),[[0,0],[50,0],[100,0],[100,50],[100,100],[50,100],[0,100],[0,50]]);
});

test('Morph: malformed retarget is atomic; snapshot copies never mutate state',()=>{
  const b=new MorphBody(button);
  b.to(star);
  const frame=b.step(.08);
  for(const invalid of [[],[[0,0],[1,1],[2,2]],[[0,0],[2,0],[2,NaN]],{width:0,height:1}]) {
    assert.throws(()=>b.to(invalid));
    assert.deepEqual(b.snapshot(),frame);
  }
  const dirty=b.snapshot();
  dirty.velocity[5][0]=42;dirty.points.length=0;
  assert.deepEqual(b.snapshot(),frame);
  assert.deepEqual(b.step(-1),frame);
  assert.deepEqual(b.step(NaN),frame);
});

test('Morph: all three UI transitions remain closed and return without a reset',()=>{
  for(const [from,to] of Object.values(MORPH_PAIRS)){
    const b=new MorphBody(from);
    for(const goal of [to,from]) {
      b.to(goal);assert.ok(b.active);
      for(let i=0;i<180 && b.active;i++) {
        const f=b.step(1/120);
        assert.equal(f.path.at(-1),'Z');
        assert.ok(f.bounds.width>0 && f.bounds.height>0);
        const area=f.points.reduce((sum,[x,y],j)=>{
          const [u,v]=f.points[(j+1)%f.points.length];
          return sum+x*v-y*u;
        },0);
        assert.ok(area>0);
      }
      assert.equal(b.active,false);
      matches(b.snapshot().bounds,goal);
      assert.ok(b.snapshot().velocity.every(([x,y])=>x===0 && y===0));
    }
  }
});

test('Morph: retarget inherits every point position and velocity, even between polygon and pill',()=>{
  const b=new MorphBody(button);
  b.to(menu);
  for(const shape of [star,button,menu,...MORPH_PAIRS.cardWindow,star.slice().reverse()]) {
    const before=b.step(.073);
    assert.ok(before.velocity.some(([x,y])=>Math.hypot(x,y)>50));
    b.to(shape);
    assert.deepEqual(b.snapshot(),before);
    const dt=1e-7;
    const after=b.step(dt);
    after.points.forEach((point,i)=>point.forEach((v,k)=>
      near((v-before.points[i][k])/dt,before.velocity[i][k],.01)));
  }
  b.set({reducedMotion:true});
  assert.equal(b.active,false);
  b.to(menu);
  assert.equal(b.active,false);
  matches(b.snapshot().bounds,menu);
});

test('Morph: frame-independent response at 60/90/120/144 Hz and 100ms pause cap',()=>{
  function run(rate) {
    const b=new MorphBody(star);
    b.to(menu);
    for(let i=0;i<rate/6;i++) b.step(1/rate);
    return b.snapshot();
  }
  const ref=run(60);
  for(const fps of [90,120,144]) {
    const f=run(fps);
    f.points.forEach((p,i)=>p.forEach((v,k)=>near(v,ref.points[i][k])));
  }
  assert.deepEqual(new MorphBody(button).to(menu).step(9),new MorphBody(button).to(menu).step(.1));
});

function virtualView(){
  const document=new EventTarget(), media=new EventTarget(), pending=new Map();
  let time=0, seq=0;
  return {document,media,matchMedia:()=>media,performance:{now:()=>time},
    requestAnimationFrame(fn){pending.set(++seq,fn); return seq;},
    cancelAnimationFrame(id){pending.delete(id);},
    get scheduled(){return pending.size;},
    tick(){const frame=[...pending.values()];pending.clear();time+=1000/120;for(const f of frame)f(time);}
  };
}

test('Morph: shared RAF, visibility, live reduced motion, idle sleep and teardown',()=>{
  const view=virtualView(), frames=[];
  const one=createMorph(f=>frames.push(f),button,{view});
  const two=createMorph(()=>{},star,{view});
  assert.equal(frames.length,1);
  assert.equal(view.scheduled,0);
  one.to(menu);two.to(button);
  assert.equal(view.scheduled,1);
  view.tick();
  assert.equal(frames.length,2);
  const mid=one.snapshot();
  view.document.hidden=true;view.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(view.scheduled,0);
  view.tick();assert.deepEqual(one.snapshot(),mid);
  view.document.hidden=false;view.document.dispatchEvent(new Event('visibilitychange'));
  view.tick();assert.equal(view.scheduled,1);
  view.media.matches=true;view.media.dispatchEvent(new Event('change'));
  assert.equal(view.scheduled,0);
  assert.equal(frames.at(-1).active,false);
  matches(frames.at(-1).bounds,menu);
  view.media.matches=false;view.media.dispatchEvent(new Event('change'));
  one.to(button);
  for(let i=0;i<200 && view.scheduled;i++)view.tick();
  assert.equal(view.scheduled,0);assert.equal(one.active,false);
  one.to(star);assert.equal(view.scheduled,1);
  one.destroy(); two.destroy(); one.destroy();
  assert.equal(view.scheduled,0);
  const n=frames.length;
  view.document.dispatchEvent(new Event('visibilitychange'));view.media.dispatchEvent(new Event('change'));
  one.to(menu);one.step(.05);view.tick();
  assert.equal(view.scheduled,0);assert.equal(frames.length,n);
});

test('Morph: SVG binding touches only d; manual mode and exact restoration',()=>{
  const view=virtualView();
  const attrs=new Map([['d','M0 0Z'],['pointer-events','none'],['fill','url(#tone)']]);
  const initial=new Map(attrs);
  const path={ownerDocument:{defaultView:view},getAttribute:key=>attrs.get(key),
    setAttribute:(key,v)=>attrs.set(key,v),removeAttribute:k=>attrs.delete(k)};
  const c=createMorph(path,star,{auto:false});
  assert.equal(attrs.get('d'),c.snapshot().path);
  c.to(menu);assert.equal(view.scheduled,0);
  c.step(.04);assert.equal(attrs.get('d'),c.snapshot().path);
  c.set({auto:true});assert.equal(view.scheduled,1);
  c.snap(button);assert.equal(view.scheduled,0);
  c.destroy();assert.deepEqual(attrs,initial);
  attrs.delete('d');createMorph(path,star).destroy();
  assert.ok(!attrs.has('d'));
});
