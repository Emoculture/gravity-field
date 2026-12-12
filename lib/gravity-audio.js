import { requestFrame, cancelFrame } from './frame-clock.js';

const silence=Object.freeze({amplitude:0,peak:0,bass:0,mid:0,treble:0,frequency:0});
const clip=(number,max=1)=>Number.isFinite(number)?Math.max(0,Math.min(max,number)):0;
const fftSize=2048;

// No destination, recorder, element rewiring or audio copy outside this scope.
// A node is tapped in parallel; the host's other connections remain untouched.
function analyse(session) {
  const {analyser,time,spectrum,stepHz}=session;
  analyser.getFloatTimeDomainData(time);
  analyser.getByteFrequencyData(spectrum);
  let squares=0,peak=0,bass=0,mid=0,treble=0,strongest=0,bin=0;
  for(let i=0;i<time.length;i++){
    const a=time[i];
    squares+=a*a;
    peak=Math.max(peak,Math.abs(a));
  }
  for(let i=1;i<spectrum.length;i++){
    const hz=i*stepHz;
    if(hz<20||hz>20000)continue;
    const value=spectrum[i];
    if(hz<250)bass=Math.max(bass,value);
    else if(hz<4000)mid=Math.max(mid,value);
    else treble=Math.max(treble,value);
    if(value>strongest){strongest=value;bin=i;}
  }
  return {amplitude:Math.sqrt(squares/time.length),peak,
    bass:bass/255,mid:mid/255,treble:treble/255,frequency:bin/spectrum.length};
}

/** Local metering. Idle until explicitly connected or pushed; never auto-reopens a microphone. */
export function createGravityAudio({view=globalThis,engine,onFrame,onState,smoothing=.65,gain=1}={}){
  const doc=view.document;
  let mode='off',current=null,frame=0,last=null,metrics=silence,disposed=false;
  function set(options={}){
    if(Number.isFinite(options.smoothing))smoothing=clip(options.smoothing);
    if(Number.isFinite(options.gain))gain=clip(options.gain,16);
  }
  set({smoothing:Number.isFinite(smoothing)?smoothing:.65,gain:Number.isFinite(gain)?gain:1});
  function state(next){
    if(next===mode)return;
    mode=next;
    onState?.(next);
  }
  function emit(value){
    metrics=value;
    engine?.setAudioLevel(clip(value.amplitude*gain));
    onFrame?.(value);
  }
  function sample(input,now){
    // Retention per 60 Hz tick. The wall-clock response is refresh-rate independent.
    // Upper bound avoids a meter that freezes at 100% smoothing.
    const retain=last===null?0:Math.min(.98,smoothing)**(Math.max(1,now-last)*.06);
    last=now;
    const smooth=key=>metrics[key]*retain+clip(input[key])*(1-retain);
    const amplitude=smooth('amplitude');
    const peak=Math.max(clip(input.peak??input.amplitude),amplitude);
    emit(Object.freeze({amplitude,peak:Math.max(peak,metrics.peak*retain),
      bass:smooth('bass'),mid:smooth('mid'),treble:smooth('treble'),frequency:clip(input.frequency)}));
  }
  function cancel(){
    if(frame)cancelFrame(view,frame);
    frame=0;last=null;
  }
  function stop(){
    const session=current;
    current=null;
    cancel();
    if(session){
      const {stream,node,analyser,context,ownContext,ownStream,track}=session;
      context?.removeEventListener('statechange',contextChanged);
      node?.removeEventListener?.('ended',stop);
      track?.removeEventListener('ended',stop);
      stream?.removeEventListener('inactive',stop);
      if(node&&analyser){
        try{node.disconnect(analyser);}catch{/* Host may already have disconnected this edge. */}
      }
      if(ownStream)stream?.getTracks().forEach(t=>t.stop());
      if(ownContext&&context&&context.state!=='closed')context.close().catch(()=>{});
      session.time?.fill(0);
      session.spectrum?.fill(0);
    }
    if(mode!=='off'){
      mode='off';
      try{emit(silence);}finally{if(mode==='off')onState?.('off');}
    }
  }
  function contextChanged(){
    const context=current?.context;
    if(!context)return;
    if(context.state==='closed'||doc?.hidden){stop();return;}
    if(context.state!=='running'){
      cancel();
      if(metrics!==silence)emit(silence);
    }else if(!frame&&current.analyser)frame=requestFrame(view,tick,-1);
  }
  function tick(now){
    frame=0;
    const session=current;
    if(!session)return;
    if(session.track?.readyState==='ended'||doc?.hidden){stop();return;}
    if(session.context.state!=='running'){contextChanged();return;}
    try{sample(analyse(session),now);}
    catch(error){stop();throw error;}
    if(session===current)contextChanged();
  }
  async function attach(source,microphone){
    if(disposed||doc?.hidden)return false;
    if(microphone){
      if(!view.navigator?.userActivation?.isActive)
        throw new DOMException('Start the microphone from a user gesture.','NotAllowedError');
      if(!view.navigator.mediaDevices?.getUserMedia)
        throw new DOMException('Microphone capture requires a secure context.','NotSupportedError');
    }
    stop();
    const session=current={ownStream:microphone};
    try{
      if(microphone){
        source=await view.navigator.mediaDevices.getUserMedia({audio:true,video:false});
        if(current!==session||doc?.hidden){
          source.getTracks().forEach(t=>t.stop());
          if(current===session)stop();
          return false;
        }
      }
      if(typeof source?.getAudioTracks==='function'){
        session.stream=source;
        const track=session.track=source.getAudioTracks().find(t=>t.readyState==='live');
        if(!track)throw new TypeError('Expected a live audio track.');
        track.addEventListener('ended',stop);
        source.addEventListener('inactive',stop);
        session.ownContext=true;
        const context=session.context=new view.AudioContext();
        session.node=context.createMediaStreamSource(source);
        if(context.state==='suspended')await context.resume();
      }else if(source?.context?.createAnalyser&&typeof source.connect==='function'){
        session.node=source;
        session.context=source.context;
      }else throw new TypeError('Expected a MediaStream or AudioNode.');
      if(current!==session)return false;
      const {context,node}=session;
      if(context.state==='closed')throw new Error('Audio context is closed.');
      const analyser=session.analyser=context.createAnalyser();
      analyser.fftSize=fftSize;
      analyser.smoothingTimeConstant=0;
      analyser.minDecibels=-90;
      analyser.maxDecibels=0;
      session.time=new Float32Array(fftSize);
      session.spectrum=new Uint8Array(analyser.frequencyBinCount);
      session.stepHz=context.sampleRate/fftSize;
      node.connect(analyser);
      node.addEventListener?.('ended',stop);
      context.addEventListener('statechange',contextChanged);
      state(microphone?'microphone':session.stream?'stream':'node');
      contextChanged();
      return current===session;
    }catch(error){
      if(current!==session)return false;
      stop();
      throw error;
    }
  }
  const hide=()=>{if(doc.hidden)stop();};
  doc?.addEventListener('visibilitychange',hide);
  view.addEventListener?.('pagehide',stop);
  return {
    get active(){return mode!=='off';},
    get mode(){return mode;},
    get metrics(){return metrics;},
    set,
    startMicrophone:()=>attach(null,true),
    connect:source=>attach(source,false),
    push(input){
      if(disposed||doc?.hidden||!input||typeof input!=='object')return false;
      if(current)stop();
      state('host');
      if(mode!=='host')return false;
      sample(input,view.performance.now());
      return true;
    },
    stop,
    destroy(){
      if(disposed)return;
      disposed=true;
      doc?.removeEventListener('visibilitychange',hide);
      view.removeEventListener?.('pagehide',stop);
      stop();
    }
  };
}
