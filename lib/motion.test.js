import test from 'node:test';
import assert from 'node:assert/strict';
import { Spring, WAVES, sampleWave, normalizeMotion, createMotion } from './motion.js';
import { Spring as Original } from './physics.js';

const close = (a,b,eps=1e-8) => assert.ok(Math.abs(a-b) < eps, `${a} vs ${b}`);

// A deterministic browser clock: one callback per request, starting with
// id zero. Exercise both an element's ownerDocument and callback-only use.
function clock(t) {
  function emitter() {
    const listeners = new Map();
    return {
      addEventListener(name,fn) { listeners.set(name,fn); },
      removeEventListener(name,fn) { if (listeners.get(name) === fn) listeners.delete(name); },
      emit(name) { listeners.get(name)?.(); },
      get size() { return listeners.size; },
    };
  }
  let now=0, id=0, observed=null;
  const reduced = {...emitter(),matches:false};
  const pending = new Map();
  const doc = {...emitter(),hidden:false,defaultView:{
    matchMedia: () => reduced,
    requestAnimationFrame(fn) { pending.set(id,fn); return id++; },
    cancelAnimationFrame(key) { pending.delete(key); },
    IntersectionObserver: class {
      constructor(fn) { this.fn = fn; }
      observe(el) { observed = this.fn; }
      disconnect() { observed = null; }
    },
  }};
  const original = Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:doc});
  t.after(() => {
    if (original) Object.defineProperty(globalThis,'document',original);
    else delete globalThis.document;
  });
  return {
    doc, reduced, pending, element: {style:{translate:'7px 8px',transform:'scale(2)'},ownerDocument:doc},
    intersect(visible) { observed?.([{isIntersecting:visible}]); },
    get observing() { return !!observed; },
    tick(ms=1000/60,count=1) {
      for (let i=0;i<count;i++) {
        now += ms;
        const batch = [...pending.values()];
        pending.clear();
        batch.forEach(fn=>fn(now));
      }
    },
  };
}

test('reuses the exact 0.1 spring; four bounded periodic waves handle negative phases', () => {
  assert.equal(Spring, Original);
  assert.ok(Object.isFrozen(WAVES));
  assert.deepEqual(Object.keys(WAVES),['sine','saw','triangle','pulse']);
  const expected = {sine:[0,1,0,-1],saw:[-1,-.5,0,.5],triangle:[-1,0,1,0],pulse:[1,1,-1,-1]};
  for (const [name,fn] of Object.entries(WAVES)) {
    for (let i=-1000;i<=1000;i++) {
      const t=i/100;
      assert.ok(Math.abs(fn(t))<=1);
      if (i%25===0) close(sampleWave(name,t),expected[name][((i/25)%4+4)%4]);
    }
    assert.ok(Number.isFinite(sampleWave(name,NaN)));
    assert.ok(Number.isFinite(fn(Infinity)));
  }
  for(const name of ['cos','constructor','__proto__',null]) close(sampleWave(name,.25),1);
});

test('settings use Hz and px, clamp limits, omit unrelated keys and never mutate inputs', () => {
  const base = {waveform:'sine',frequency:1,amplitude:24,elasticity:.65,viscosity:.55,quality:'auto',axis:'y'};
  assert.deepEqual(normalizeMotion(),base);
  assert.deepEqual(normalizeMotion({frequency:Infinity,amplitude:NaN,waveform:'constructor',foo:1}),base);
  assert.deepEqual(normalizeMotion(Object.freeze({
    frequency:-3,amplitude:200,elasticity:2,viscosity:-8,quality:'eco',axis:'x',waveform:'triangle',
  })),{waveform:'triangle',frequency:.1,amplitude:100,elasticity:1,viscosity:0,quality:'eco',axis:'x'});
  assert.equal(normalizeMotion({frequency:90}).frequency,8);
  assert.equal(normalizeMotion({amplitude:-2}).amplitude,0);
});

test('spring drive matches elapsed time at 30, 60 and 120 Hz for all waveforms', t=>{
  const c=clock(t);
  for (const waveform of Object.keys(WAVES)) {
    function run(hz) {
      let last;
      const motion=createMotion(frame=>{last=frame;},{waveform,quality:'full',frequency:8,amplitude:44});
      c.tick(0);
      c.tick(1000/hz,hz/2);
      motion.destroy();
      return last;
    }
    const a=run(30), b=run(60), d=run(120);
    close(a.time,.5);
    assert.equal(a.phase,0);
    for(const key of ['target','time','velocity','value','phase']) {
      close(a[key],b[key]);
      close(a[key],d[key]);
    }
  }
});

test('autoplay, live retuning and pause/resume do not accumulate wall-clock jumps', t=>{
  const c=clock(t), frames=[];
  const m=createMotion(f=>frames.push(f),{autoplay:false});
  assert.equal(c.pending.size,0);
  m.start(); m.start();
  assert.equal(c.pending.size,1);
  m.pause();
  assert.equal(c.pending.size,0);
  m.start();
  c.tick(0); c.tick(50);
  const old=frames.at(-1);
  m.pause(); c.tick(20000);
  m.set({frequency:2, waveform:'pulse'});
  m.settings.frequency=7;
  assert.equal(m.settings.frequency,2);
  assert.equal(c.pending.size,0);
  m.start(); c.tick();
  const resumed=frames.at(-1);
  for(const key of ['phase','time','velocity','value']) close(resumed[key],old[key]);
  c.tick(50);
  close(frames.at(-1).phase,old.phase+.1);
  assert.equal(frames.at(-1).target,24);
  c.tick(5000);
  assert.equal(frames.at(-1).dt,.125);
  m.destroy(); m.start(); m.destroy(); m.set({frequency:3});
  assert.equal(c.pending.size,0);
  assert.equal(m.settings.frequency,2);
  assert.equal(c.doc.size+c.reduced.size,0);
});

test('eco caps callbacks, auto downgrades on sustained slow frames, zero drive eventually sleeps', t=>{
  const c=clock(t), frames=[];
  const m=createMotion(f=>frames.push(f),{quality:'eco'});
  c.tick(0); c.tick(1000/60,60);
  assert.equal(frames.length,31);
  close(frames.at(-1).time,1);
  m.set({quality:'auto'});
  c.tick(0);
  assert.equal(frames.at(-1).quality,'full');
  c.tick(40,13);
  assert.equal(frames.at(-1).quality,'eco');
  m.set({amplitude:0}); c.tick(40,200);
  assert.equal(c.pending.size,0);
  close(frames.at(-1).value,0);
  m.set({amplitude:32});
  assert.equal(c.pending.size,1);
  m.destroy();
});

test('hidden document and reduced motion suspend frames and resume without a time leap', t=>{
  const c=clock(t), frames=[];
  const m=createMotion(f=>frames.push(f),{quality:'full'});
  c.tick(0); c.tick(50);
  assert.ok(frames.at(-1).value>0);
  c.doc.hidden=true; c.doc.emit('visibilitychange');
  assert.equal(c.pending.size,0);
  c.tick(40000);
  c.doc.hidden=false; c.doc.emit('visibilitychange'); c.tick();
  close(frames.at(-1).time,.05);
  c.reduced.matches=true; c.reduced.emit('change'); c.tick();
  assert.equal(c.pending.size,0);
  const {quality,value,velocity,target}=frames.at(-1);
  assert.deepEqual({quality,value,velocity,target},{quality:'static',value:0,velocity:0,target:0});
  c.reduced.matches=false; c.reduced.emit('change'); c.tick();
  assert.equal(frames.at(-1).quality,'full');
  m.set({quality:'static'}); c.tick();
  assert.equal(c.pending.size,0);
  m.destroy();
});

test('DOM controller observes visibility, changes only translate, restores owner styles and cleans up', t=>{
  const c=clock(t), el=c.element;
  const m=createMotion(el,{axis:'x'});
  c.tick(0); c.tick(50);
  assert.match(el.style.translate,/^[1-9\d.]+px 0px$/);
  assert.equal(el.style.transform,'scale(2)');
  c.intersect(false);
  assert.equal(c.pending.size,0);
  m.set({axis:'y'});
  assert.equal(c.pending.size,0);
  c.intersect(true); c.tick(500);
  assert.match(el.style.translate,/^0px [\d.]+px$/);
  m.destroy();
  assert.equal(el.style.translate,'7px 8px');
  assert.equal(c.observing,false);
  const second=createMotion(el);
  c.tick();
  el.style.translate='2px 3px';
  second.destroy();
  assert.equal(el.style.translate,'2px 3px');
});

test('without a browser, a callback gets one neutral frame and cancellation works', async ()=>{
  assert.throws(()=>createMotion(null),TypeError);
  const frames=[];
  const m=createMotion(f=>frames.push(f));
  await Promise.resolve();
  assert.equal(frames.length,1);
  assert.equal(frames[0].quality,'static');
  m.set({amplitude:10});
  m.destroy();
  await Promise.resolve();
  assert.equal(frames.length,1);
});
