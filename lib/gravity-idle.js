import { requestFrame, cancelFrame } from './frame-clock.js';
import { Spring } from './motion.js';

const selector='[data-gravity-window]';
const clip=(n,a,b)=>Math.max(a,Math.min(b,n));
const number=(n,fallback,a,b)=>Number.isFinite(n)?clip(n,a,b):fallback;
const defaults={idleMs:30000,intensity:.65,durationMs:2500,reducedMotion:false};
const normalize=(patch,current)=>({
  idleMs:number(patch.idleMs,current.idleMs,250,600000),
  intensity:number(patch.intensity,current.intensity,0,1),
  durationMs:number(patch.durationMs,current.durationMs,2000,3000),
  reducedMotion:typeof patch.reducedMotion==='boolean'?patch.reducedMotion:current.reducedMotion
});

// A critically damped Gravity Motion spring, sampled once. Normalize the
// finite arc so all optical channels settle exactly at the chosen deadline.
const curve=(()=>{
  const spring=new Spring();
  spring.target=1;
  const samples=[0];
  for(let i=1;i<=128;i++)samples.push(spring.step(.33/128,.52,(1-.25)/1.15));
  const end=samples.at(-1);
  return samples.map((value,i)=>{
    const t=i/128;
    const tail=clip((t-.8)/.2,0,1);
    const mix=tail*tail*(3-2*tail);
    return value/end+(1-value/end)*mix;
  });
})();
function ease(progress){
  const n=clip(progress,0,1)*128,index=Math.floor(n);
  return index===128?1:curve[index]+(curve[index+1]-curve[index])*(n-index);
}

export function createGravityIdle(root,{engine,...options}={}) {
  const doc=root.ownerDocument, view=doc.defaultView;
  const media=view.matchMedia('(prefers-reduced-motion: reduce)');
  const records=new Map(), pointers=new Map(), stops=[];
  let settings=normalize(options,defaults);
  let frame=0,timer=0,disposed=false;
  const now=()=>view.performance.now();
  const still=()=>settings.reducedMotion||media.matches;
  const listen=(target,type,fn,opts)=>{
    target.addEventListener(type,fn,opts);stops.push(()=>target.removeEventListener(type,fn,opts));
  };
  function apply(record,value,force=false) {
    value=clip(value,0,1);
    const amount=Math.round(value*10000)/10000;
    record.value=value;
    if(force||record.written!==amount){
      record.written=amount;
      record.el.style.setProperty('--gravity-work',String(amount));
      engine?.setSurfaceActivity(record.el,amount);
    }
  }
  function state(record,value){
    record.state=value;
    if(record.el.dataset.gravityIdle!==value)record.el.dataset.gravityIdle=value;
  }
  function sample(record,t){
    const tr=record.transition;
    if(!tr)return;
    const p=(t-tr.start)/tr.duration;
    apply(record,tr.from+(tr.to-tr.from)*ease(p));
    if(p>=1)record.transition=null;
  }
  function transition(record,to,t,duration) {
    if(record.transition?.to===to&&!still())return;
    if(!record.transition&&Math.abs(record.value-to)<.0001&&!still())return;
    sample(record,t);
    if(still()||record.el.hidden||Math.abs(record.value-to)<.0001){
      record.transition=null;apply(record,to);return;
    }
    record.transition={start:t,duration,from:record.value,to};
    wake();
  }
  function wake(){
    if(!disposed&&!doc.hidden&&!frame)frame=requestFrame(view,tick);
  }
  function tick(t){
    frame=0;
    let moving=false;
    for(const record of records.values()){sample(record,t);moving ||= record.transition!==null;}
    if(moving)wake();
  }
  const holding=record=>{for(const active of pointers.values())if(active===record)return true;return false;};
  function schedule() {
    if(timer){view.clearTimeout(timer);timer=0;}
    if(disposed||doc.hidden)return;
    let next=Infinity;
    for(const record of records.values())if(record.state==='active'&&!record.el.hidden&&!holding(record)){
      next=Math.min(next,record.lastAt+settings.idleMs);
    }
    if(next!==Infinity)timer=view.setTimeout(expire,Math.max(1,Math.ceil(next-now())));
  }
  function expire() {
    if(timer){view.clearTimeout(timer);timer=0;}
    if(disposed||doc.hidden)return;
    const t=now();
    for(const record of records.values()){
      if(record.state==='active'&&!record.el.hidden&&!holding(record)&&t>=record.lastAt+settings.idleMs){
        state(record,'idle');
        transition(record,0,t,settings.durationMs);
      }
    }
    schedule();
  }
  function get(target){
    if(typeof target==='string')return [...records.values()].find(record=>record.id===target);
    const el=target?.closest?.(selector);
    return records.get(el);
  }
  function activate(target) {
    const record=get(target);
    if(!record||record.el.hidden||disposed)return false;
    record.lastAt=now();
    state(record,'active');
    transition(record,settings.intensity,record.lastAt,420);
    schedule();return true;
  }
  function clear(record){
    if(record.state==='idle'&&!record.transition&&record.value===0)return;
    for(const [key,value] of pointers)if(value===record)pointers.delete(key);
    record.lastAt=null;record.transition=null;state(record,'idle');apply(record,0);
  }
  function detach(record){
    engine?.setSurfaceActivity(record.el,0);
    if(record.originalState===null)delete record.el.dataset.gravityIdle;
    else record.el.dataset.gravityIdle=record.originalState;
    if(!record.originalWork)record.el.style.removeProperty('--gravity-work');
    else record.el.style.setProperty('--gravity-work',record.originalWork,record.priority);
  }
  function refresh(){
    if(disposed)return;
    for(const [el,record] of records)if(!root.contains(el)){
      clear(record);detach(record);records.delete(el);
    }
    for(const el of root.querySelectorAll(selector)){
      if(!records.has(el)){
        const record={el,id:el.dataset.gravityWindow,state:'idle',lastAt:null,
          value:0,written:null,transition:null,originalState:el.getAttribute('data-gravity-idle'),
          originalWork:el.style.getPropertyValue('--gravity-work'),priority:el.style.getPropertyPriority('--gravity-work')};
        records.set(el,record);state(record,'idle');
      }
      const record=records.get(el);
      if(el.hidden)clear(record);
      apply(record,record.value,true);
    }
    schedule();
  }
  const input=e=>activate(e.target);
  const onDown=e=>{
    if(e.button!==0&&e.button!==2)return;
    const record=get(e.target);
    if(!record)return;
    pointers.set(e.pointerId,record);activate(record.el);
  };
  const onUp=e=>{
    const record=pointers.get(e.pointerId);
    if(!record)return;
    pointers.delete(e.pointerId);activate(record.el);schedule();
  };
  function cancelPointers(){
    const affected=new Set(pointers.values());pointers.clear();
    for(const record of affected)activate(record.el);
    schedule();
  }
  function changeVisibility(){
    if(doc.hidden){
      cancelPointers();
      if(frame)cancelFrame(view,frame);
      frame=0;schedule();
    }else{
      const t=now();
      for(const record of records.values())sample(record,t);
      expire();
      if([...records.values()].some(record=>record.transition))wake();
    }
  }
  function applyPreferences(){
    const t=now();
    for(const record of records.values())transition(record,record.state==='active'?settings.intensity:0,t,420);
  }
  // Delegated event capture keeps window listeners independent even for
  // nested components that stop bubbling. An active captured drag holds its
  // owning window awake until release; no pointer-move polling is necessary.
  listen(root,'pointerdown',onDown,true);
  for(const name of ['keydown','click','input','change','wheel','scroll','contextmenu']){
    listen(root,name,input,{capture:true,passive:true});
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])listen(view,name,onUp,true);
  listen(view,'blur',cancelPointers);
  listen(doc,'visibilitychange',changeVisibility);
  listen(media,'change',applyPreferences);
  const watch=new view.MutationObserver(records=>{
    if(records.some(r=>r.type==='attributes'&&get(r.target)?.el===r.target ||
      r.type==='childList'&&[...r.addedNodes,...r.removedNodes].some(n=>
        n.nodeType===1&&(n.matches(selector)||n.querySelector(selector))))){
      refresh();
    }
  });
  watch.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
  refresh();
  return {
    activate,refresh,
    settings(){return {...settings};},
    set(patch={}) {
      settings=normalize(patch,settings);
      expire();applyPreferences();
    },
    reset(){
      pointers.clear();for(const record of records.values())clear(record);schedule();
    },
    snapshot(){return [...records.values()].map(({id,state,value,lastAt})=>({id,state,activity:value,lastAt}));},
    destroy(){
      if(disposed)return;
      disposed=true;watch.disconnect();
      if(timer)view.clearTimeout(timer);
      if(frame)cancelFrame(view,frame);
      stops.forEach(stop=>stop());pointers.clear();
      for(const record of records.values())detach(record);
      records.clear();
    }
  };
}
