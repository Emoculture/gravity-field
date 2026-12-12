/** Demand-driven compositor clock: one native RAF queue per Window.
 * Stages may use priorities (input/geometry, rendering, optical capture).
 * Reentrant requests always target the next native frame. No idle ticker. */
const views=new WeakMap();

function get(view){
  let state=views.get(view);
  if(!state){
    state={frame:null,queue:new Map(),spare:new Map(),ordered:[],batch:null,next:0};
    views.set(view,state);
  }
  return state;
}

function schedule(view,state){
  if(state.frame!==null||state.batch||!state.queue.size)return;
  state.frame=view.requestAnimationFrame(now=>{
    state.frame=null;
    const batch=state.batch=state.queue;
    state.queue=state.spare;
    const entries=state.ordered;
    let ordered=false;
    for(const entry of batch.values()){
      entries.push(entry);ordered ||= entry.priority!==0;
    }
    if(ordered)entries.sort((a,b)=>a.priority-b.priority);
    try {
      for(const entry of entries){
        if(!batch.delete(entry.id))continue;
        try {entry.callback(now);}
        catch(error){
          if(typeof view.reportError==='function')view.reportError(error);
          else queueMicrotask(()=>{throw error;});
        }
      }
    } finally {
      entries.length=0;
      batch.clear();state.spare=batch;state.batch=null;
      schedule(view,state);
    }
  });
}

export function requestFrame(view,callback,priority=0){
  const state=get(view), id=++state.next;
  state.queue.set(id,{id,callback,priority});
  schedule(view,state);
  return id;
}

export function cancelFrame(view,id){
  const state=views.get(view);
  if(!state||!id)return;
  state.queue.delete(id);
  state.batch?.delete(id);
  if(state.frame!==null&&!state.queue.size){
    view.cancelAnimationFrame(state.frame);
    state.frame=null;
  }
}
