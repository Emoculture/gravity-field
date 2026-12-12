import {Spring} from '../lib/motion.js';
import {requestFrame,cancelFrame} from '../lib/frame-clock.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));

export function timelineViewport(element,onView,{settle=()=>false}={}){
  const win=element.ownerDocument.defaultView;
  const abort=new AbortController();
  const scale=new Spring(1), origin=new Spring(0);
  let frame=0,last=null,inertia=0,held=null;
  const options={signal:abort.signal};
  const get=()=>{
    const zoom=clamp(scale.value,1,6);
    const span=1000/zoom;
    return {start:clamp(origin.value,0,1000-span),span,zoom};
  };
  const emit=()=>onView(get());
  const wake=()=>{if(!frame)frame=requestFrame(win,tick,4);};
  function zoomBy(factor,fraction=.5){
    const v=get(),next=clamp(scale.target*factor,1,6);
    const f=clamp(fraction,0,1),span=1000/next;
    scale.target=next;origin.target=clamp(v.start+f*(v.span-span),0,1000-span);
    inertia=0;
    if(settle()){scale.snap(next);origin.snap(origin.target);emit();}else wake();
  }
  function pan(deltaPx){
    const v=get();
    const next=clamp(v.start-deltaPx/Math.max(1,element.clientWidth)*v.span,0,1000-v.span);
    origin.snap(next);emit();
  }
  function tick(now){
    frame=0;
    if(element.ownerDocument.hidden){last=null;inertia=0;return;}
    const dt=Math.max(.001,Math.min(.05,last===null?1/60:(now-last)/1000));
    last=now;
    if(settle()){scale.snap(scale.target);origin.snap(origin.target);inertia=0;emit();last=null;return;}
    scale.step(dt,.65,.64);origin.step(dt,.65,.64);
    if(Math.abs(inertia)>.65){pan(inertia*dt);inertia*=Math.exp(-7*dt);}
    else inertia=0;
    if(Math.abs(scale.value-scale.target)<.002&&Math.abs(scale.velocity)<.008)scale.snap(scale.target);
    if(Math.abs(origin.value-origin.target)<.25&&Math.abs(origin.velocity)<1)origin.snap(origin.target);
    emit();
    if(inertia||scale.velocity||origin.velocity||scale.value!==scale.target||origin.value!==origin.target)wake();else last=null;
  }
  element.addEventListener('wheel',e=>{
    const v=get();
    if(e.ctrlKey||e.metaKey){
      e.preventDefault();const box=element.getBoundingClientRect();
      zoomBy(Math.exp(clamp(-e.deltaY*.005,-.55,.55)),(e.clientX-box.left)/box.width);
    }else if(v.zoom>1.01&&(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))){
      e.preventDefault();pan(-Math.sign(e.deltaX||e.deltaY)*Math.min(220,Math.abs(e.deltaX||e.deltaY)));
    }
  },{...options,passive:false});
  element.addEventListener('pointerdown',e=>{
    if(get().zoom<=1||(!e.shiftKey&&e.button!==1)||e.target.closest('button'))return;
    e.preventDefault();
    held={id:e.pointerId,x:e.clientX,at:e.timeStamp,v:0};
    inertia=0;element.setPointerCapture?.(e.pointerId);
  },options);
  element.addEventListener('pointermove',e=>{
    if(held?.id!==e.pointerId)return;
    const dx=e.clientX-held.x,el=Math.max(12,e.timeStamp-held.at);
    held.v=clamp(.65*held.v+.35*dx*1000/el,-1600,1600);
    held.x=e.clientX;held.at=e.timeStamp;pan(dx);
  },options);
  function release(e){
    if(held?.id!==e.pointerId)return;
    inertia=e.type==='pointerup'&&e.timeStamp-held.at<110&&!settle()?held.v:0;
    held=null;if(inertia)wake();
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])element.addEventListener(type,release,options);
  return {get,zoomBy,pan,refresh:emit,reset(){scale.snap(1);origin.snap(0);inertia=0;emit();},
    destroy(){abort.abort();cancelFrame(win,frame);held=null;}};
}
