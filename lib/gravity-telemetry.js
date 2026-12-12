import {requestFrame,cancelFrame} from './frame-clock.js';

const median=values=>{
  if(!values.length)return null;
  const s=values.slice().sort((a,b)=>a-b),mid=s.length>>1;
  return s.length%2?s[mid]:(s[mid]+s[mid-1])/2;
};

/** A short foreground RAF-cadence probe, not physical scanout or actual
 * monitor frequency. Cancellable and stopped while the document is hidden. */
export function measureDisplayCadence(view=globalThis.window,{durationMs=1200,signal}={}){
  if(!view?.document||view.document.hidden||signal?.aborted)return Promise.resolve(null);
  const win=Math.max(300,Math.min(3000,Number.isFinite(durationMs)?durationMs:1200));
  return new Promise(resolve=>{
    let frame=0,first=null,last=null,finished=false;
    const intervals=[];
    const done=result=>{
      if(finished)return;
      finished=true;cancelFrame(view,frame);view.clearTimeout(timeout);
      signal?.removeEventListener('abort',cancel);view.document.removeEventListener('visibilitychange',hidden);
      resolve(result);
    };
    const cancel=()=>done(null),hidden=()=>{if(view.document.hidden)cancel();};
    function tick(now){
      frame=0;
      if(first===null)first=now;
      if(last!==null&&now>last)intervals.push(now-last);
      last=now;
      if(now-first>=win){
        const p=median(intervals);
        return done(p&&intervals.length>=4?{medianMs:p,rafHz:1000/p,samples:intervals.length,spanMs:now-first}:null);
      }
      frame=requestFrame(view,tick,90);
    }
    const timeout=view.setTimeout(cancel,win+1800);
    signal?.addEventListener('abort',cancel,{once:true});
    view.document.addEventListener('visibilitychange',hidden);
    frame=requestFrame(view,tick,90);
  });
}

/** Rolling rates, normalized by real callback timestamps. An unsuccessful
 * renderer attempt is still an engine frame, but never a successful render. */
export class GravityFrameMeter {
  constructor(){this.reset();}
  reset(){this.items=[];this.index=0;this.slots=0;this.renders=0;this.draws=0;}
  add(timestamp,{rendered=false,drawCalls=0}={}){
    if(!Number.isFinite(timestamp))return this.snapshot();
    const tail=this.items.at(-1);
    if(tail&&timestamp<=tail.t)return this.snapshot();
    const slot={t:timestamp,p:rendered?1:0,d:Number.isFinite(drawCalls)?Math.max(0,drawCalls):0};
    this.items.push(slot);this.slots++;this.renders+=slot.p;this.draws+=slot.d;
    while(this.index<this.items.length-1&&timestamp-this.items[this.index].t>1050){
      const removed=this.items[this.index++];this.slots--;this.renders-=removed.p;this.draws-=removed.d;
    }
    if(this.index>128){this.items=this.items.slice(this.index);this.index=0;}
    return this.snapshot();
  }
  snapshot(){
    const left=this.items[this.index], right=this.items.at(-1);
    const spanMs=right&&left?right.t-left.t:0;
    const factor=spanMs>=150?1000/spanMs:0;
    return {engineHz:Math.max(0,(this.slots-1)*factor),
      renderHz:Math.max(0,(this.renders-(left?.p??0))*factor),
      drawsHz:Math.max(0,(this.draws-(left?.d??0))*factor),spanMs};
  }
}
