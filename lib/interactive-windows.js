import { requestFrame, cancelFrame } from './frame-clock.js';
import { createMotionWorld } from './interactive-physics.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const region='[data-gravity-window]';
const pos=(n,d)=>Number.isFinite(n)?n:d;
const interactive='button,a,input,select,textarea,[contenteditable]';

export function createGravityWindows(root,{engine,world=createMotionWorld(),onChange=()=>{},...options}={}) {
  const view=root.ownerDocument.defaultView, doc=root.ownerDocument;
  const reduced=view.matchMedia('(prefers-reduced-motion: reduce)');
  const states=new Map(), listeners=[], restores=[];
  let raf=0,last=0,grab=null,order=6,disposed=false,onScreen=true,staticMode=options.reducedMotion===true,quality=options.quality??'full';
  const still=()=>staticMode||quality==='static'||reduced.matches;
  const savedRoot=root.style.position;
  if(view.getComputedStyle(root).position==='static')root.style.position='relative';
  const listen=(el,name,fn,opts)=>{el.addEventListener(name,fn,opts);listeners.push(()=>el.removeEventListener(name,fn,opts));};
  const bounds=()=>({x:0,y:0,width:Math.max(root.clientWidth,1),height:Math.max(root.clientHeight,1)});
  const limit=(rect,full=false,b=bounds())=>{
    const gap=full?10:4;
    const width=clamp(rect.width,Math.max(1,Math.min(220,b.width-2*gap)),Math.max(1,b.width-2*gap));
    const height=clamp(rect.height,Math.max(1,Math.min(142,b.height-2*gap)),Math.max(1,b.height-2*gap));
    return {x:clamp(rect.x,gap,Math.max(gap,b.width-width-gap)),y:clamp(rect.y,gap,Math.max(gap,b.height-height-gap)),width,height};
  };
  const maxRect=()=>{const b=bounds();return limit({x:10,y:10,width:b.width-20,height:b.height-20},true);};
  const shape=s=>{
    const {x,y,width,height}=s.rect;
    return {id:s.id,x:x+width/2,y:y+height/2,width,height,radius:20,mass:s.mass,group:s.mode==='maximized'?-1:0};
  };
  const sync=()=>world.sync([...states.values()].filter(s=>!s.el.hidden).map(shape));
  const emit=(s,action)=>onChange({id:s.id,action,mode:s.mode,rect:{...s.rect}});
  const wake=()=>{
    if(!raf&&!doc.hidden&&!disposed&&onScreen)raf=requestFrame(view,frame);
  };
  const write=(s,p,b)=>{
    const r=limit({x:p.x-p.width/2,y:p.y-p.height/2,width:p.width,height:p.height},false,b);
    const old=s.rendered;
    if(old&&Object.keys(r).every(k=>Math.abs(old[k]-r[k])<.075))return false;
    s.rendered=r;
    // Keep actual layout and hit geometry in sync with the optical layer.
    for(const [k,v] of Object.entries({left:r.x,top:r.y,width:r.width,height:r.height}))s.el.style[k]=v.toFixed(2)+'px';
    return true;
  };
  function frame(now) {
    raf=0;
    if(quality==='eco' && !still() && last && now-last<25){wake();return;}
    const seconds=last?Math.min(.045,(now-last)/1000):1/60;
    last=now;
    // Read the container once before any window writes, so one panel does
    // not force a synchronous reflow ahead of the next one.
    const b=bounds();
    const poses=world.step(seconds,{bounds:b,dragging:grab?.s.id??null,reducedMotion:still()});
    for(const p of poses){
      const s=states.get(p.id);
      if(s&&!s.el.hidden&&write(s,p,b))engine?.invalidate(s.el);
    }
    if(world.active&&!still())wake();else last=0;
  }
  function focus(s,force=false) {
    if(force)s.title?.focus({preventScroll:true});
    const highest=[...states.values()].reduce((v,item)=>item.el.hidden?v:Math.max(v,Number(item.el.style.zIndex)||0),0);
    if(Number(s.el.style.zIndex)<highest||!s.el.style.zIndex){
      const stack=[...states.values()].filter(item=>item!==s).sort((a,b)=>Number(a.el.style.zIndex)-Number(b.el.style.zIndex));
      [...stack,s].forEach((item,i)=>{item.el.style.zIndex=String(7+i);});
    }
  }
  const actionButtons=(s)=>{
    for(const button of s.el.querySelectorAll('[data-gravity-window-action]')){
      const action=button.dataset.gravityWindowAction;
      if(action==='maximize'){button.setAttribute('aria-pressed',String(s.mode==='maximized'));}
    }
  };
  function act(id,action) {
    const s=states.get(String(id));
    if(!s)return false;
    if(grab?.s===s)finish(null,true);
    const previousFocus=doc.activeElement;
    const wasFocused=s.el.contains(previousFocus);
    if(action==='show'){
      if(!wasFocused&&previousFocus!==doc.body)s.returnTo=previousFocus;
      if(s.el.hidden){s.el.hidden=false;s.mode='normal';s.rect=limit(s.normal);}
    } else if(action==='close'||action==='minimize'){
      if(s.mode==='normal')s.normal={...s.rect};
      s.mode=action==='close'?'closed':'minimized';s.el.hidden=true;
    }else if(action==='maximize'){
      if(s.mode==='maximized')return act(id,'restore');
      if(s.mode==='normal')s.normal={...s.rect};
      s.el.hidden=false;s.mode='maximized';s.rect=maxRect();
    }else if(action==='restore'){
      s.el.hidden=false;s.mode='normal';s.rect=limit(s.normal);
    }else return false;
    s.el.dataset.gravityWindowMode=s.mode;
    actionButtons(s);sync();
    if(!s.el.hidden)focus(s,true);
    else if(wasFocused) {
      if(s.returnTo?.isConnected && s.returnTo.getClientRects().length)s.returnTo.focus({preventScroll:true});
      else [...states.values()].filter(item=>!item.el.hidden).sort((a,b)=>Number(b.el.style.zIndex)-Number(a.el.style.zIndex))[0]?.title?.focus({preventScroll:true});
    }
    engine?.invalidate();wake();emit(s,action);
    return true;
  }
  const coords=e=>({x:e.clientX,y:e.clientY});
  function begin(e,s,resize) {
    if(e.button!==0||grab||s.mode!=='normal'||(!resize&&e.target.closest(interactive)))return;
    e.preventDefault();
    focus(s);
    e.currentTarget.focus({preventScroll:true});
    const start=coords(e), capture=e.currentTarget, initial={...(s.rendered??s.rect)};
    s.rect=initial;
    const b=root.getBoundingClientRect();
    grab={s,resize,start,initial,capture,pointer:e.pointerId,
      sx:b.width/(root.offsetWidth||1)||1,sy:b.height/(root.offsetHeight||1)||1,prev:start,at:e.timeStamp,vx:0,vy:0};
    try{capture.setPointerCapture(e.pointerId);}catch{}
    s.el.dataset.gravityWindowHeld='true';sync();wake();
  }
  function moving(e) {
    if(!grab||e.pointerId!==grab.pointer)return;
    const g=grab,p=coords(e),dt=Math.max(10,e.timeStamp-g.at)/1000;
    const dx=(p.x-g.start.x)/g.sx,dy=(p.y-g.start.y)/g.sy;
    g.vx=g.vx*.48+.52*(p.x-g.prev.x)/g.sx/dt;g.vy=g.vy*.48+.52*(p.y-g.prev.y)/g.sy/dt;
    g.prev=p;g.at=e.timeStamp;
    g.s.rect=limit(g.resize?{...g.initial,width:g.initial.width+dx,height:g.initial.height+dy}:{...g.initial,x:g.initial.x+dx,y:g.initial.y+dy});
    world.target(g.s.id,shape(g.s));wake();
  }
  function finish(e,cancel=false) {
    if(!grab||e&&e.pointerId!==grab.pointer)return;
    const {s,capture,pointer,resize,initial,vx,vy,at}=grab;
    grab=null;world.set({dragging:null});
    if(capture.hasPointerCapture?.(pointer))capture.releasePointerCapture(pointer);
    delete s.el.dataset.gravityWindowHeld;
    if(cancel)s.rect=limit(initial);
    else if(!resize){
      const b=bounds(),gap=12,threshold=29, r=s.rect;
      const x=r.x<threshold?gap:b.width-r.x-r.width<threshold?b.width-r.width-gap:r.x;
      const y=r.y<threshold?gap:b.height-r.y-r.height<threshold?b.height-r.height-gap:r.y;
      s.rect=limit({...r,x,y});
      if(!still()&&(!e||e.timeStamp-at<135))world.kick(s.id,clamp(vx*.16,-260,260),clamp(vy*.16,-260,260));
    }
    s.normal={...s.rect};
    world.target(s.id,shape(s));wake();emit(s,resize?'resize':'move');
  }
  function keyboard(e,s,resize) {
    if(e.target!==e.currentTarget||s.mode!=='normal')return;
    const arrow={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!arrow)return;
    e.preventDefault();
    const [dx,dy]=arrow.map(v=>v*(e.shiftKey?28:10));const r=s.rect;
    s.rect=limit(resize||e.altKey?{...r,width:r.width+dx,height:r.height+dy}:{...r,x:r.x+dx,y:r.y+dy});
    s.normal={...s.rect};world.target(s.id,shape(s));wake();emit(s,resize||e.altKey?'resize':'move');
  }
  for(const [i,el] of [...root.querySelectorAll(region)].entries()){
    const id=el.dataset.gravityWindow;
    if(!id||states.has(id))continue;
    const saved=el.getAttribute('style'), hidden=el.hidden;
    const title=el.querySelector('[data-gravity-title]'), handle=el.querySelector('[data-gravity-resize]');
    el.style.position='absolute';el.style.margin='0';
    el.style.zIndex=String(++order);
    const data=el.dataset;
    const n=(name,fallback)=>data[name]==null?fallback:pos(Number(data[name]),fallback);
    const seed={x:n('gravityX',20+i*24),y:n('gravityY',24+i*24),width:n('gravityWidth',Math.min(460,Math.max(260,el.offsetWidth))),height:n('gravityHeight',Math.min(330,Math.max(190,el.offsetHeight)))};
    const rect=limit(seed);
    const s={id,el,title,mode:hidden?'closed':'normal',hidden,seed,rect,normal:{...rect},mass:n('gravityMass',undefined)};
    states.set(id,s);
    el.dataset.gravityWindowMode=s.mode;
    for(const [grip,resize] of [[title,false],[handle,true]]){
      if(!grip)continue;
      const prev=grip.getAttribute('tabindex'), action=grip.style.touchAction;
      if(!grip.hasAttribute('tabindex'))grip.tabIndex=0;
      grip.style.touchAction='none';
      listen(grip,'pointerdown',e=>begin(e,s,resize));
      listen(grip,'keydown',e=>keyboard(e,s,resize));
      restores.push(()=>{prev===null?grip.removeAttribute('tabindex'):grip.setAttribute('tabindex',prev);grip.style.touchAction=action;});
    }
    if(title)listen(title,'dblclick',e=>{if(!e.target.closest(interactive))act(id,'maximize');});
    listen(el,'pointerdown',()=>focus(s),true);
    listen(el,'focusin',()=>focus(s));
    listen(el,'click',e=>{
      const control=e.target.closest('[data-gravity-window-action]');
      if(!control||!el.contains(control))return;
      act(id,control.dataset.gravityWindowAction);
    });
    let detach;
    if(engine?.root?.contains(el)&&!el.hasAttribute('data-gf-surface'))detach=engine.attach(el,{group:-1,radius:22,direct:true});
    actionButtons(s);
    restores.push(()=>{detach?.();saved===null?el.removeAttribute('style'):el.setAttribute('style',saved);el.hidden=hidden;delete el.dataset.gravityWindowMode;});
  }
  const resizeObserver=view.ResizeObserver?new view.ResizeObserver(()=>{
    for(const s of states.values())s.rect=s.mode==='maximized'?maxRect():limit(s.rect);
    sync();engine?.invalidate();wake();
  }):null;
  const visibility=()=>{if(doc.hidden){if(raf)cancelFrame(view,raf);raf=0;last=0;finish(null,true);}else wake();};
  resizeObserver?.observe(root);
  const intersection=view.IntersectionObserver?new view.IntersectionObserver(entries=>{
    onScreen=entries[0]?.isIntersecting??true;
    if(!onScreen){if(raf)cancelFrame(view,raf);raf=0;last=0;}
    else wake();
  }):null;
  intersection?.observe(root);
  listen(view,'pointermove',moving,{passive:true});
  listen(view,'pointerup',e=>finish(e));
  listen(view,'pointercancel',e=>finish(e,true));
  listen(view,'blur',()=>finish(null,true));
  listen(doc,'visibilitychange',visibility);
  listen(reduced,'change',wake);
  world.set(options);
  sync();wake();
  return {
    show:id=>act(id,'show'), close:id=>act(id,'close'), minimize:id=>act(id,'minimize'),
    maximize:id=>act(id,'maximize'), restore:id=>act(id,'restore'),
    setOptions(patch){if(typeof patch.reducedMotion==='boolean')staticMode=patch.reducedMotion;if(typeof patch.quality==='string')quality=patch.quality;world.set(patch);wake();},
    impulse(id,x,y){const changed=!still()&&world.kick(String(id),x,y);if(changed)wake();return changed;},
    reset(){
      finish(null,true);world.clear();
      for(const s of states.values()){s.rect=limit(s.seed);s.normal={...s.rect};s.el.hidden=s.hidden;s.mode=s.hidden?'closed':'normal';s.el.dataset.gravityWindowMode=s.mode;actionButtons(s);emit(s,'reset');}
      sync();engine?.invalidate();wake();
    },
    snapshot(){return [...states.values()].map(s=>({id:s.id,mode:s.mode,rect:{...s.rect}}));},
    destroy(){
      if(disposed)return;
      finish(null,true);disposed=true;
      if(raf)cancelFrame(view,raf);
      resizeObserver?.disconnect();intersection?.disconnect();
      listeners.forEach(fn=>fn());
      restores.reverse().forEach(fn=>fn());
      root.style.position=savedRoot;
      world.clear();states.clear();
    }
  };
}
