const patterns={button:[12],switch:[13,24,16],slider:[8],collision:[20,28,12]};
const delays={button:45,switch:65,slider:44,collision:190};
const inRange=(v,a,b)=>Math.max(a,Math.min(v,b));
export class GravityHaptics {
  constructor({enabled=false,strength=1,navigator=globalThis.navigator,feel,motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'),clock=()=>performance.now()}={}){
    this.enabled=enabled===true;this.strength=Number.isFinite(strength)?inRange(strength,0,2):1;
    this.navigator=navigator;this.feel=feel;this.motion=motion;this.clock=clock;this.last=new Map();
    this.motionChanged=()=>{if(this.motion?.matches)this.stop();};
    motion?.addEventListener?.('change',this.motionChanged);
  }
  get supported(){return typeof this.feel==='function'||typeof this.navigator?.vibrate==='function';}
  configure(options={}){
    if(typeof options.enabled==='boolean'){this.enabled=options.enabled;if(!this.enabled)this.stop();}
    if(Number.isFinite(options.strength)){this.strength=inRange(options.strength,0,2);if(!this.strength)this.stop();}
    return this;
  }
  pulse(kind='button',energy=1){
    const base=patterns[kind];
    const gain=this.strength*(Number.isFinite(energy)?inRange(energy,0,1):0);
    if(!Array.isArray(base)||!this.enabled||!this.supported||this.motion?.matches||gain<=0)return false;
    if(!this.feel&&this.navigator?.userActivation?.hasBeenActive===false)return false;
    const time=this.clock(),previous=this.last.get(kind)??-Infinity;
    if(time-previous<delays[kind])return false;
    const duration=base.map((ms,i)=>i%2?ms:Math.max(1,Math.round(ms*gain)));
    try {
      const result=this.feel?this.feel(duration,{kind,energy:gain}):this.navigator.vibrate(duration);
      if(result===false)return false;
      if(result&&typeof result.catch==='function')result.catch(()=>{});
      this.last.set(kind,time);this.owned=true;
      return true;
    } catch {return false;}
  }
  stop(){
    if(!this.owned)return;
    try{if(this.feel){this.feel([0],{kind:'stop',energy:0})?.catch?.(()=>{});}else this.navigator?.vibrate?.(0);}
    catch {}
    this.owned=false;this.last.clear();
  }
  destroy(){this.stop();this.enabled=false;this.motion?.removeEventListener?.('change',this.motionChanged);}
}

const controls='button,[role="button"],input[type="button"],input[type="submit"],input[type="range"],[role="slider"],input[type="checkbox"],[role="switch"],[data-gravity-haptic]';
function kind(el){
  const explicit=el.dataset?.gravityHaptic;
  if(explicit==='off')return null;
  if(Object.hasOwn(patterns,explicit))return explicit;
  if(el.matches('input[type="range"],[role="slider"]'))return 'slider';
  if(el.matches('input[type="checkbox"],[role="switch"]'))return 'switch';
  return 'button';
}
function bucket(el){
  const min=Number(el.getAttribute('min')??el.getAttribute('aria-valuemin')??0);
  const max=Number(el.getAttribute('max')??el.getAttribute('aria-valuemax')??100);
  const val=Number(el.value??el.getAttribute('aria-valuenow'));
  return Number.isFinite(val+min+max)&&max>min?Math.round(inRange((val-min)/(max-min),0,1)*18):null;
}
export function bindGravityHaptics(root,{engine,haptics,collisions=true}={}){
  const own=!haptics;
  haptics??=new GravityHaptics({navigator:root.ownerDocument.defaultView?.navigator,
    motion:root.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')});
  const target=engine?.root??root;
  const buckets=new WeakMap();
  const element=e=>e.composedPath?.().find(el=>el.matches?.(controls)&&!el.disabled&&el.getAttribute('aria-disabled')!=='true');
  const native=e=>{
    if(!e.isTrusted)return;
    const el=element(e);
    if(!el)return;
    const type=kind(el);
    if(type==='slider'){
      const value=bucket(el);
      if(e.type==='pointerdown'||e.type==='keydown'){
        buckets.set(el,value);
        return;
      }
      if(e.type!=='input'||buckets.get(el)===value)return;
      buckets.set(el,value);
      haptics.pulse('slider');
    }else if(type&&e.type==='click')haptics.pulse(type);
  };
  const collision=e=>{
    const energy=e.detail?.strength;
    if(collisions&&Number.isFinite(energy)&&energy>=.12)haptics.pulse('collision',energy);
  };
  const visibility=()=>{if(root.ownerDocument.hidden)haptics.stop();};
  for(const name of ['click','input','pointerdown','keydown'])root.addEventListener(name,native,true);
  target.addEventListener('gravity-contact',collision);
  root.ownerDocument.addEventListener('visibilitychange',visibility);
  return {haptics,destroy(){
    for(const name of ['click','input','pointerdown','keydown'])root.removeEventListener(name,native,true);
    target.removeEventListener('gravity-contact',collision);
    root.ownerDocument.removeEventListener('visibilitychange',visibility);
    if(own)haptics.destroy();else haptics.stop();
  }};
}
