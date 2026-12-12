import { Spring } from './physics.js';
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const windowOf=el=>el.ownerDocument.defaultView;
const pick=(el)=>el.closest('[data-gm-quality]')?.getAttribute('data-gm-quality')||'auto';
const preference=el=>windowOf(el).matchMedia('(prefers-reduced-motion: reduce)');
const mode=el=>preference(el).matches?'static':pick(el);
const change=(el,thumb,kind)=>{
  el.dispatchEvent(new (windowOf(el).CustomEvent)('gravity-motion-frame',{bubbles:true,detail:{thumb,kind}}));
};

export function setMotionQuality(root,quality='auto') {
  const clean=['full','eco','static','auto'].includes(quality)?quality:quality==='ultra'||quality==='balanced'?'full':'auto';
  root.setAttribute('data-gm-quality',clean);
  root.dispatchEvent(new (windowOf(root).CustomEvent)('gravity-motion-quality',{bubbles:true,detail:{quality:clean}}));
}

function clock(el,paint,settings={}) {
  const win=windowOf(el), reduce=preference(el);
  let frame=0,last=0,stopped=false;
  const refresh=()=>{
    if(stopped||frame||el.ownerDocument.hidden)return;
    frame=win.requestAnimationFrame(tick);
  };
  function tick(now){
    frame=0;
    if(stopped||!el.isConnected||el.ownerDocument.hidden){last=0;return;}
    const quality=reduce.matches?'static':settings.quality||pick(el);
    const min=quality==='eco'?27:0;
    if(last&&now-last<min){refresh();return;}
    const dt=last?Math.min(.086,(now-last)/1000):1/60;
    last=now;
    if(paint(dt,quality)&&quality!=='static')refresh();else last=0;
  }
  const qualityEvent=e=>{if(e.target.contains?.(el))refresh();};
  const page=()=>{if(el.ownerDocument.hidden){if(frame)win.cancelAnimationFrame(frame);frame=0;last=0;}else refresh();};
  reduce.addEventListener('change',refresh);
  el.ownerDocument.addEventListener('visibilitychange',page);
  el.ownerDocument.addEventListener('gravity-motion-quality',qualityEvent);
  return {refresh,destroy(){
    stopped=true;
    reduce.removeEventListener('change',refresh);el.ownerDocument.removeEventListener('gravity-motion-quality',qualityEvent);
    el.ownerDocument.removeEventListener('visibilitychange',page);
    if(frame)win.cancelAnimationFrame(frame);
  }};
}

function within(a,b,t=.07) {return Math.abs(a-b)<t;}
function awake(s,eps=.06){return !within(s.value,s.target,eps)||Math.abs(s.velocity)>1;}
function drive(s,t,dt,quality,elasticity=.77,viscosity=.58) {
  s.target=t;
  if(quality==='static')return s.snap(t);
  const x=s.step(dt,elasticity,viscosity);
  if(!awake(s))return s.snap(t);
  return x;
}
function make(el,className){const child=el.ownerDocument.createElement('span');child.className=className;child.setAttribute('aria-hidden','true');return child;}

export function magneticTabs(root,{onChange,quality}={}) {
  const buttons=[...root.querySelectorAll('[data-motion-tab]')];
  if(!buttons.length)throw new TypeError('Magnetic tabs require data-motion-tab buttons.');
  const saved=buttons.map(b=>[b.getAttribute('aria-pressed'),b.getAttribute('aria-selected'),b.getAttribute('tabindex')]);
  const marked=root.classList.contains('gm-tabs');
  root.classList.add('gm-tabs');
  const indicator=make(root,'gm-indicator');
  root.prepend(indicator);
  let active=buttons.find(b=>b.getAttribute('aria-pressed')==='true'||b.getAttribute('aria-selected')==='true')||buttons[0];
  let target=null,pointer=null;
  const x=new Spring(),y=new Spring(),w=new Spring(96),h=new Spring(36);
  const tablist=root.getAttribute('role')==='tablist';
  function measure(){
    const a=active.getBoundingClientRect(),b=root.getBoundingClientRect();
    if(a.width<1||a.height<1) {indicator.hidden=true;return;}
    const next={x:a.left-b.left-root.clientLeft+root.scrollLeft,y:a.top-b.top-root.clientTop+root.scrollTop,w:a.width,h:a.height,cx:a.left+a.width*.5,cy:a.top+a.height*.5};
    if(target===null||indicator.hidden){x.snap(next.x);y.snap(next.y);w.snap(next.w);h.snap(next.h);}
    indicator.hidden=false;target=next;loop.refresh();
  }
  function select(value,{notify=true}={}) {
    const next=buttons.find(b=>b.dataset.motionTab===String(value)&&!b.disabled);
    if(!next)return false;
    const different=next!==active;
    active=next;
    for(const b of buttons){
      const on=b===active;
      b.tabIndex=on?0:-1;
      b.setAttribute(tablist?'aria-selected':'aria-pressed',String(on));
    }
    measure();
    if(notify&&different)onChange?.(next.dataset.motionTab,next);
    return true;
  }
  const loop=clock(root,(dt,q)=>{
    if(!target||indicator.hidden)return false;
    const gap=pointer?Math.hypot(pointer.x-target.cx,pointer.y-target.cy):Infinity;
    const bias=q==='static'?0:clamp(1-gap/135,0,1)*.12;
    const dx=bias?clamp((pointer.x-target.cx)*bias,-8,8):0;
    const xx=drive(x,target.x+dx,dt,q), yy=drive(y,target.y,dt,q), ww=drive(w,target.w,dt,q,.67,.67), hh=drive(h,target.h,dt,q,.67,.67);
    const squeeze=q==='static'?0:clamp(Math.abs(x.velocity)/1050,0,.24);
    const bend=q==='static'?0:clamp(x.velocity/120,-7,7);
    indicator.style.transform=`translate3d(${(xx-ww*squeeze*.46).toFixed(3)}px,${(yy+hh*squeeze*.13).toFixed(3)}px,0) skewX(${bend.toFixed(2)}deg) scale(${(ww*(1+squeeze)/96).toFixed(5)},${(hh*(1-squeeze*.26)/36).toFixed(5)})`;
    indicator.dataset.gmMoving=String(awake(x)||awake(y)||awake(w)||awake(h));
    return indicator.dataset.gmMoving==='true';
  },{quality});
  const win=windowOf(root);
  const resize=win.ResizeObserver?new win.ResizeObserver(measure):null;
  resize?.observe(root);buttons.forEach(b=>resize?.observe(b));
  const click=e=>{const b=e.target.closest?.('[data-motion-tab]');if(buttons.includes(b))select(b.dataset.motionTab);};
  const move=e=>{if(e.pointerType==='touch')return;pointer={x:e.clientX,y:e.clientY};loop.refresh();};
  const leave=()=>{pointer=null;loop.refresh();};
  const key=e=>{
    const button=e.target.closest?.('[data-motion-tab]'), enabled=buttons.filter(b=>!b.disabled);
    if(!enabled.includes(button)||!enabled.length)return;
    let i=enabled.indexOf(button);
    const rtl=win.getComputedStyle(root).direction==='rtl';
    const delta={ArrowLeft:rtl?1:-1,ArrowRight:rtl?-1:1,ArrowUp:-1,ArrowDown:1}[e.key];
    if(delta)i=(i+delta+enabled.length)%enabled.length;
    else if(e.key==='Home')i=0;
    else if(e.key==='End')i=enabled.length-1;
    else return;
    e.preventDefault();select(enabled[i].dataset.motionTab);enabled[i].focus();
  };
  root.addEventListener('click',click);root.addEventListener('keydown',key);
  root.addEventListener('pointermove',move,{passive:true});root.addEventListener('pointerleave',leave);
  select(active.dataset.motionTab,{notify:false});
  return {select,refresh:measure,destroy(){
    loop.destroy();resize?.disconnect();indicator.remove();
    root.removeEventListener('click',click);root.removeEventListener('keydown',key);
    root.removeEventListener('pointermove',move);root.removeEventListener('pointerleave',leave);
    if(!marked)root.classList.remove('gm-tabs');
    for(let i=0;i<buttons.length;i++)for(const [j,key] of ['aria-pressed','aria-selected','tabindex'].entries()){
      if(saved[i][j]===null)buttons[i].removeAttribute(key);else buttons[i].setAttribute(key,saved[i][j]);
    }
  }};
}

export function elasticSlider(range,{onFrame}={}) {
  if(range?.type!=='range')throw new TypeError('Elastic slider requires a native range input.');
  let host=range.closest('.motion-slider'),owned=false;
  if(!host){host=range.ownerDocument.createElement('span');host.className='motion-slider';range.before(host);host.append(range);owned=true;}
  const added=!range.classList.contains('gm-native-range'), live=host.classList.contains('js');
  range.classList.add('gm-native-range');host.classList.add('js');
  const track=make(range,'gm-track'), fill=make(range,'gm-fill'), thumb=make(range,'gm-thumb');
  track.append(fill);host.prepend(track,thumb);
  let held=false,target=null;
  const pos=new Spring(),deform=new Spring();
  const loop=clock(host,(dt,q)=>{
    if(target===null)return false;
    const x=drive(pos,target,dt,q,.79,.64);
    const texture=drive(deform,held?.26:0,dt,q,.86,.46);
    const speed=q==='static'?0:clamp(Math.abs(pos.velocity)/1500,0,.13);
    const f=Math.max(.96,1+texture+speed);
    const sy=Math.max(.7,1-texture*.34-speed*.32);
    fill.style.setProperty('--gm-fill',String(host.clientWidth>19?clamp((x-9)/(host.clientWidth-18),0,1):0));
    thumb.style.transform=`translate3d(${(x-9).toFixed(2)}px,-50%,0) scale(${f.toFixed(4)},${sy.toFixed(4)})`;
    change(range,thumb,'slider');onFrame?.(thumb);
    return awake(pos)||awake(deform);
  });
  const refresh=()=>{
    const min=Number(range.min||0),max=Number(range.max||100),v=range.valueAsNumber;
    const f=max>min&&Number.isFinite(v)?clamp((v-min)/(max-min),0,1):0;
    const rtl=windowOf(range).getComputedStyle(range).direction==='rtl';
    const next=9+Math.max(0,host.clientWidth-18)*(rtl?1-f:f);
    if(target===null)pos.snap(next);
    target=next;
    host.dataset.gmDisabled=String(range.disabled);
    loop.refresh();
  };
  const down=()=>{held=true;refresh();}, up=()=>{if(held){held=false;refresh();}};
  const win=windowOf(range);
  for(const name of ['input','change'])range.addEventListener(name,refresh);
  range.addEventListener('pointerdown',down);range.addEventListener('blur',up);
  for(const name of ['pointerup','pointercancel'])win.addEventListener(name,up);
  const resize=win.ResizeObserver?new win.ResizeObserver(refresh):null;resize?.observe(host);
  const attrs=win.MutationObserver?new win.MutationObserver(refresh):null;attrs?.observe(range,{attributes:true,attributeFilter:['disabled','min','max','value','dir']});
  refresh();
  return {thumb,refresh,destroy(){
    loop.destroy();resize?.disconnect();attrs?.disconnect();track.remove();thumb.remove();
    for(const name of ['input','change'])range.removeEventListener(name,refresh);
    range.removeEventListener('pointerdown',down);range.removeEventListener('blur',up);
    for(const name of ['pointerup','pointercancel'])win.removeEventListener(name,up);
    if(added)range.classList.remove('gm-native-range');
    if(!live)host.classList.remove('js');
    delete host.dataset.gmDisabled;
    if(owned){host.before(range);host.remove();}
  }};
}

export function fluidToggle(button) {
  const originally=button.classList.contains('gm-toggle');
  const thumb=make(button,'gm-fluid-thumb');button.classList.add('gm-toggle');button.append(thumb);
  const position=new Spring(button.getAttribute('aria-checked')==='true'?1:0);
  const loop=clock(button,(dt,q)=>{
    const goal=button.getAttribute('aria-checked')==='true'?1:0;
    const p=drive(position,goal,dt,q,.74,.56);
    const excess=q==='static'?0:clamp(Math.abs(position.velocity)*.027,0,.36);
    thumb.style.transform=`translate3d(${(p*Math.max(0,button.clientWidth-button.clientHeight)).toFixed(3)}px,-50%,0) scale(${(1+excess).toFixed(3)},${(1-excess*.33).toFixed(3)})`;
    change(button,thumb,'switch');
    return awake(position,.002);
  });
  const win=windowOf(button);
  const obs=win.MutationObserver?new win.MutationObserver(loop.refresh):null;obs?.observe(button,{attributes:true,attributeFilter:['aria-checked','disabled']});
  const resize=win.ResizeObserver?new win.ResizeObserver(loop.refresh):null;resize?.observe(button);
  loop.refresh();
  return {thumb,refresh:loop.refresh,destroy(){loop.destroy();resize?.disconnect();obs?.disconnect();thumb.remove();if(!originally)button.classList.remove('gm-toggle');}};
}

function animate(el,frames,options){
  if(typeof el.animate!=='function'||mode(el)==='static')return null;
  const animation=el.animate(frames,options);animation.finished.catch(()=>{});return animation;
}
const curve='cubic-bezier(.19,.85,.28,1)';
export function growingMenu(trigger,panel){
  let active=null;
  const previous=panel.style.transformOrigin;
  function refresh(){
    if(panel.hidden)return;
    const a=trigger.getBoundingClientRect(),b=panel.getBoundingClientRect();
    const x=clamp(a.left+a.width/2-b.left,12,Math.max(12,b.width-12));
    panel.style.transformOrigin=`${x}px ${b.top>=a.top?'top':'bottom'}`;
  }
  return {refresh,open(){
    active?.cancel();panel.hidden=false;refresh();
    active=animate(panel,[{opacity:.15,transform:'scale(.72,.12)'},{opacity:1,transform:'scale(1.015,1.018)',offset:.76},{opacity:1,transform:'scale(1)'}],{duration:mode(panel)==='eco'?220:380,easing:curve});
  },close({hide=false}={}){
    active?.cancel();
    if(panel.hidden)return;
    active=animate(panel,[{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.78,.12)'}],{duration:mode(panel)==='eco'?120:185,easing:'ease-in',fill:'forwards'});
    if(hide){
      if(!active)panel.hidden=true;
      else active.finished.then(()=>{panel.hidden=true;active?.cancel();},()=>{});
    }
  },destroy(){active?.cancel();panel.style.transformOrigin=previous;}};
}

export function bloomDialog(dialog,trigger){
  let active=null,source=null,closing=false;
  const originalOrigin=dialog.style.transformOrigin;
  function frames(from,to) {
    if(!from||!to||to.width<1||to.height<1)return {opacity:0,transform:'scale(.94)'};
    const dx=from.left+from.width/2-to.left-to.width/2,dy=from.top+from.height/2-to.top-to.height/2;
    const sx=clamp(from.width/to.width,.06,.95),sy=clamp(from.height/to.height,.045,.95);
    return {opacity:.15,transform:`translate(${dx}px,${dy}px) scale(${sx},${sy})`};
  }
  function open(origin=trigger){
    if(dialog.open)return;
    active?.cancel();closing=false;source=origin||dialog.ownerDocument.activeElement;
    const rect=source?.getBoundingClientRect?.();
    dialog.showModal();dialog.style.transformOrigin='center';
    const from=frames(rect,dialog.getBoundingClientRect());
    active=animate(dialog,[from,{opacity:1,transform:'translate(0px,0px) scale(1.018,.993)',offset:.76},{opacity:1,transform:'none'}],{duration:mode(dialog)==='eco'?230:430,easing:curve});
  }
  function close(value){
    if(!dialog.open||closing)return;
    active?.cancel();closing=true;
    const a=animate(dialog,[{opacity:1,transform:'none'},frames(source?.getBoundingClientRect?.(),dialog.getBoundingClientRect())],{duration:mode(dialog)==='eco'?130:220,easing:'ease-in',fill:'forwards'});
    active=a;
    const done=()=>{
      if(!dialog.open){closing=false;return;}
      if(value===undefined)dialog.close();else dialog.close(value);
      source?.focus?.({preventScroll:true});closing=false;active?.cancel();
    };
    if(a)a.finished.then(done,()=>{closing=false;});else done();
  }
  const escape=e=>{e.preventDefault();close();};
  dialog.addEventListener('cancel',escape);
  return {open,close,destroy(){active?.cancel();dialog.removeEventListener('cancel',escape);dialog.style.transformOrigin=originalOrigin;if(dialog.open)dialog.close();}};
}

export function animateLayout(root,selector){
  let old=new Map(),frames=new Map();
  function refresh(){
    for(const anim of frames.values())anim.cancel();
    frames=new Map();
    const current=new Map([...root.querySelectorAll(selector)].filter(el=>el.getClientRects().length).map(el=>[el,el.getBoundingClientRect()]));
    for(const [el,now] of current){
      const before=old.get(el);if(!before||before.width<1||before.height<1||now.width<1||now.height<1)continue;
      const dx=before.x-now.x+(before.width-now.width)/2,dy=before.y-now.y+(before.height-now.height)/2;
      if(Math.abs(dx)+Math.abs(dy)+Math.abs(before.width-now.width)+Math.abs(before.height-now.height)<2)continue;
      const sx=clamp(before.width/now.width,.78,1.25),sy=clamp(before.height/now.height,.78,1.25);
      const a=animate(el,[{transform:`translate(${dx}px,${dy}px) scale(${sx},${sy})`},{transform:'none'}],{duration:mode(el)==='eco'?160:315,easing:curve,composite:'add'});
      if(a)frames.set(el,a);
    }
    old=current;
  }
  const win=windowOf(root);
  const observer=win.ResizeObserver?new win.ResizeObserver(refresh):null;observer?.observe(root);
  refresh();
  return {refresh,destroy(){observer?.disconnect();for(const a of frames.values())a.cancel();old.clear();frames.clear();}};
}
