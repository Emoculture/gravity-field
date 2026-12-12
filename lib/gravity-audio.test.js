import test from 'node:test';
import assert from 'node:assert/strict';
import { createGravityAudio } from './gravity-audio.js';
import { requestFrame } from './frame-clock.js';

function fixture(){
  let now=0,id=0;
  const frames=new Map(),asks=[],contexts=[],values=[],levels=[],modes=[];
  const view=Object.assign(new EventTarget(),{
    document:Object.assign(new EventTarget(),{hidden:false}),
    performance:{now:()=>now},
    requestAnimationFrame(fn){frames.set(++id,fn);return id;},
    cancelAnimationFrame(key){frames.delete(key);},
    navigator:{userActivation:{isActive:false},mediaDevices:{
      getUserMedia:constraints=>new Promise((resolve,reject)=>asks.push({constraints,resolve,reject}))
    }},
    AudioContext:class extends EventTarget {
      sampleRate=48000;
      state='running';
      constructor(){super();contexts.push(this);}
      createMediaStreamSource(){return this.node=node(this);}
      createAnalyser(){
        return this.analyser={
          frequencyBinCount:1024,
          getFloatTimeDomainData(time){time.fill(.5);time[0]=-.9;},
          getByteFrequencyData(spectrum){spectrum[4]=120;spectrum[44]=255;spectrum[300]=200;}
        };
      }
      async close(){this.state='closed';}
      change(state){this.state=state;this.dispatchEvent(new Event('statechange'));}
    }
  });
  const node=context=>({context,edges:new Set(['speaker']),connect(n){this.edges.add(n);},disconnect(n){this.edges.delete(n);}});
  const stream=()=>{
    const track=Object.assign(new EventTarget(),{readyState:'live',stop(){this.readyState='ended';}});
    return Object.assign(new EventTarget(),{track,getTracks:()=>[track],getAudioTracks:()=>[track]});
  };
  const audio=createGravityAudio({view,engine:{setAudioLevel:x=>levels.push(x)},onFrame:m=>values.push(m),onState:s=>modes.push(s)});
  const step=t=>{now=t;for(const [id,fn] of [...frames])if(frames.delete(id))fn(t);};
  const hide=()=>{view.document.hidden=true;view.document.dispatchEvent(new Event('visibilitychange'));};
  return {view,audio,step,hide,frames,asks,contexts,stream,node,values,levels,modes};
}

test('audio is opt-in; denied and late grants never leave an active stream',async()=>{
  const {view,audio,asks,contexts,frames,stream,hide}=fixture();
  assert.equal(audio.active,false);assert.equal(contexts.length+frames.size+asks.length,0);
  await assert.rejects(audio.startMicrophone(),{name:'NotAllowedError'});
  assert.equal(asks.length,0);
  view.navigator.userActivation.isActive=true;
  const denied=audio.startMicrophone();asks[0].reject(new Error('denied'));
  await assert.rejects(denied,/denied/);
  const pending=audio.startMicrophone(),late=stream();
  hide();asks[1].resolve(late);
  assert.equal(await pending,false);assert.equal(late.track.readyState,'ended');
  assert.equal(contexts.length+frames.size,0);
  audio.destroy();
});

test('local RMS, peak, dominant bin and 3 bands; microphone released on hide',async()=>{
  const {audio,view,stream,asks,contexts,frames,step,hide,modes}=fixture();
  view.navigator.userActivation.isActive=true;
  const started=audio.startMicrophone(),input=stream();
  assert.deepEqual(asks[0].constraints,{audio:true,video:false});
  asks[0].resolve(input);assert.equal(await started,true);
  let sample;
  requestFrame(view,()=>{sample=audio.metrics;});
  assert.equal(frames.size,1);step(20);
  assert.ok(sample.amplitude>.5&&sample.amplitude<.51);
  assert.ok(Math.abs(sample.peak-.9)<1e-6);
  assert.deepEqual([sample.bass,sample.mid,sample.treble,sample.frequency],[120/255,1,200/255,44/1024]);
  hide();assert.deepEqual(modes,['microphone','off']);
  assert.equal(input.track.readyState,'ended');assert.equal(contexts[0].state,'closed');
  assert.equal(frames.size,0);assert.equal(audio.metrics.amplitude,0);
  audio.destroy();
});

test('borrowed audio taps pause/resume with their context and preserve speaker connections',async()=>{
  const {view,audio,node,frames,step}=fixture();
  const context=new view.AudioContext(),input=node(context);
  await audio.connect(input);step(1);
  assert.equal(input.edges.size,2);assert.equal(frames.size,1);
  context.change('suspended');assert.equal(frames.size,0);assert.equal(audio.metrics.peak,0);
  context.change('running');assert.equal(frames.size,1);
  audio.destroy();audio.destroy();
  assert.deepEqual([...input.edges],['speaker']);assert.equal(context.state,'running');
  assert.equal(frames.size,0);assert.equal(await audio.connect(input),false);
});

test('borrowed stream outlives disconnect; switching to host supersedes pending permission',async()=>{
  const {view,audio,stream,contexts,asks,frames}=fixture();
  const source=stream();await audio.connect(source);
  audio.stop();assert.equal(source.track.readyState,'live');assert.equal(contexts[0].state,'closed');
  view.navigator.userActivation.isActive=true;
  const pending=audio.startMicrophone(),late=stream();
  audio.push({amplitude:.35});asks[0].resolve(late);
  assert.equal(await pending,false);assert.equal(late.track.readyState,'ended');
  assert.equal(audio.mode,'host');assert.equal(frames.size,0);assert.equal(audio.metrics.amplitude,.35);
  audio.destroy();
});

test('pushed levels clamp, smooth consistently at 60/120 Hz and never request an animation frame',()=>{
  const run=hz=>{
    const {audio,step,levels,frames}=fixture();
    audio.set({smoothing:.9,gain:2});
    audio.push({amplitude:2,bass:-1,treble:Infinity,mid:NaN,frequency:.2});
    assert.deepEqual(audio.metrics,{amplitude:1,peak:1,bass:0,mid:0,treble:0,frequency:.2});
    assert.equal(levels[0],1);
    for(let i=1;i<=hz/2;i++){step(1000*i/hz);audio.push({amplitude:0});}
    const result=audio.metrics.amplitude;
    assert.equal(frames.size,0);
    audio.destroy();assert.equal(levels.at(-1),0);assert.equal(audio.push({amplitude:1}),false);
    return result;
  };
  assert.ok(Math.abs(run(60)-run(120))<1e-9);
});
