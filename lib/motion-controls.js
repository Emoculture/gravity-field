import { requestFrame, cancelFrame } from './frame-clock.js';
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
    frame=requestFrame(win,tick);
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
  const page=()=>{if(el.ownerDocument.hidden){if(frame)cancelFrame(win,frame);frame=0;last=0;}else refresh();};
  reduce.addEventListener('change',refresh);
  el.ownerDocument.addEventListener('visibilitychange',page);
  el.ownerDocument.addEventListener('gravity-motion-quality',qualityEvent);
  return {refresh,destroy(){
    stopped=true;
    reduce.removeEventListener('change',refresh);el.ownerDocument.removeEventListener('gravity-motion-quality',qualityEvent);
    el.ownerDocument.removeEventListener('visibilitychange',page);
    if(frame)cancelFrame(win,frame);
  }};
}

function awake(s,eps=.03){return Math.abs(s.value-s.target)>eps||Math.abs(s.velocity)>eps*10;}
function drive(s,t,dt,quality,elasticity=.77,viscosity=.58,eps=.03) {
  s.target=t;
  if(quality==='static')return s.snap(t);
  const x=s.step(dt,elasticity,viscosity);
  return awake(s,eps)?x:s.snap(t);
}
function make(el,className){const child=el.ownerDocument.createElement('span');child.className=className;child.setAttribute('aria-hidden','true');return child;}
const decimal=v=>v.toFixed(5);
const unit=v=>clamp(v,0,1);

// Shared pressure envelope for the three optical surfaces. Pointer tracking
// observes, but never captures or cancels native taps, drags and scrolling.
function contact(el,thumb,refresh,accept=()=>true) {
  const win=windowOf(el), pressure=new Spring();
  let pointer=null, key=null;
  thumb.dataset.gmHeld='false';
  const update=()=>{
    thumb.dataset.gmHeld=String(pointer!==null || key!==null);
    refresh();
  };
  const down=e=>{
    if(e.button!==0||pointer!==null||el.disabled||!accept(e))return;
    pointer=e.pointerId;
    update();
  };
  const up=e=>{if(pointer===e.pointerId){pointer=null;update();}};
  const keydown=e=>{
    if(e.repeat||el.disabled||!accept(e)||![' ','Enter'].includes(e.key))return;
    key=e.key;update();
  };
  const keyup=e=>{if(key===e.key){key=null;update();}};
  const clear=()=>{if(pointer!==null||key!==null){pointer=null;key=null;update();}};
  const blur=e=>{if(!el.contains(e.relatedTarget))clear();};
  const events=[[el,'pointerdown',down],[win,'pointerup',up],[win,'pointercancel',up],
    [el,'keydown',keydown],[win,'keyup',keyup],[win,'blur',clear],[el,'focusout',blur],
    [el.ownerDocument,'visibilitychange',clear]];
  for(const [obj,event,fn] of events)obj.addEventListener(event,fn);
  return {
    get held(){return pointer!==null||key!==null;},
    get moving(){return awake(pressure,.0006);},
    step(dt,q){
      if(el.disabled)clear();
      return drive(pressure,q!=='static'&&this.held?1:0,dt,q,.94,.40,.0006);
    },
    emit(kind,velocity,moving){
      thumb.dataset.gmMoving=String(moving||this.moving);
      thumb.style.setProperty('--gm-pressure',decimal(unit(pressure.value)));
      thumb.style.setProperty('--gm-speed',decimal(clamp(velocity,-1,1)));
      change(el,thumb,kind);
      return moving||this.moving;
    },
    destroy(){for(const [obj,event,fn] of events)obj.removeEventListener(event,fn);}
  };
}

export function magneticTabs(root,{onChange,quality}={}) {
  const buttons=[...root.querySelectorAll('[data-motion-tab]')];
  if(!buttons.length)throw new TypeError('Magnetic tabs require data-motion-tab buttons.');
  const saved=buttons.map(b=>[b.getAttribute('aria-pressed'),b.getAttribute('aria-selected'),b.getAttribute('tabindex')]);
  const marked=root.classList.contains('gm-tabs');
  root.classList.add('gm-tabs');
  const indicator=make(root,'gm-indicator');
  root.prepend(indicator);
  let active=buttons.find(b=>!b.disabled&&(b.getAttribute('aria-pressed')==='true'||b.getAttribute('aria-selected')==='true'))||buttons.find(b=>!b.disabled)||buttons[0];
  let target=null,pointer=null;
  const x=new Spring(),y=new Spring(),w=new Spring(),h=new Spring(),extension=new Spring();
  const tablist=root.getAttribute('role')==='tablist';
  function measure(){
    // Layout coordinates are independent of transient button press scales
    // and a parent surface's current WebGL / FLIP presentation transform.
    if(!active.offsetWidth||!active.offsetHeight){indicator.hidden=true;return;}
    const r=active.getBoundingClientRect(),b=root.getBoundingClientRect();
    const cx=(r.left+r.width*.5-b.left)*root.offsetWidth/b.width-root.clientLeft+root.scrollLeft;
    const cy=(r.top+r.height*.5-b.top)*root.offsetHeight/b.height-root.clientTop+root.scrollTop;
    // scrollWidth includes the moving indicator itself during a resize.
    // Bound the lens by real tabs, not its own previous presentation.
    const limit=Math.max(root.clientWidth,...buttons.map(b=>b.offsetLeft+b.offsetWidth));
    indicator.style.setProperty('--gm-overflow',limit>root.clientWidth+1?limit+'px':'100%');
    const next={cx,cy,w:active.offsetWidth,h:active.offsetHeight,limit};
    if(target===null||indicator.hidden){
      x.snap(cx);y.snap(cy);w.snap(next.w);h.snap(next.h);extension.snap(0);
    }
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
    const press=touch.step(dt,q);
    const gap=pointer?Math.hypot(pointer.x-target.cx,pointer.y-target.cy):Infinity;
    const bias=q==='static'?0:clamp(1-gap/126,0,1)*.056;
    const dx=bias?clamp((pointer.x-target.cx)*bias,-1.45,1.45):0;
    const dy=bias?clamp((pointer.y-target.cy)*bias,-.9,.9):0;
    const cx=drive(x,target.cx+dx,dt,q,.61,.52),cy=drive(y,target.cy+dy,dt,q,.61,.52);
    const width=drive(w,target.w,dt,q,.54,.58),height=drive(h,target.h,dt,q,.54,.58);
    // A fast leading edge stretches the cell; a slower tail retracts even
    // after its centre has landed. Centring prevents edge overshoot on wrap.
    const velocity=x.velocity/920;
    const travel=drive(extension,Math.min(width*.31,Math.abs(velocity)*26),dt,q,.94,.46);
    const ww=clamp(width+travel+press*5,1,Math.max(1,target.limit));
    const hh=Math.max(1,height-Math.min(height*.14,travel*.19)-press*1.6);
    const left=clamp(cx-ww*.5,0,Math.max(0,target.limit-ww));
    // Real dimensions preserve circular end caps and an undistorted optical
    // atlas at every aspect ratio, unlike scaling a fixed-width bitmap.
    indicator.style.setProperty('--gm-width',ww.toFixed(3)+'px');
    indicator.style.height=hh.toFixed(3)+'px';
    indicator.style.setProperty('--gm-left',left.toFixed(3)+'px');
    indicator.style.transform='translateY('+(cy-hh*.5).toFixed(3)+'px)';
    return touch.emit('tab',velocity,awake(x)||awake(y)||awake(w)||awake(h)||awake(extension));
  },{quality});
  const touch=contact(root,indicator,loop.refresh,e=>{
    const button=e.target.closest?.('[data-motion-tab]');
    return buttons.includes(button)&&!button.disabled;
  });
  const win=windowOf(root);
  const resize=win.ResizeObserver?new win.ResizeObserver(measure):null;
  resize?.observe(root);buttons.forEach(b=>resize?.observe(b));
  const click=e=>{const b=e.target.closest?.('[data-motion-tab]');if(buttons.includes(b))select(b.dataset.motionTab);};
  const move=e=>{
    if(e.pointerType==='touch')return;
    const b=root.getBoundingClientRect();
    pointer={x:(e.clientX-b.left)*root.offsetWidth/b.width-root.clientLeft+root.scrollLeft,
      y:(e.clientY-b.top)*root.offsetHeight/b.height-root.clientTop+root.scrollTop};
    loop.refresh();
  };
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
  indicator.hidden=true;
  select(active.dataset.motionTab,{notify:false});
  return {select,refresh:measure,destroy(){
    loop.destroy();resize?.disconnect();touch.destroy();indicator.remove();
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
  let target=null,rtl=false,previous=null;
  const pos=new Spring(),velocity=new Spring();
  const loop=clock(host,(dt,q)=>{
    if(target===null)return false;
    const press=touch.step(dt,q);
    // Native dragging should track the finger without a queue of spring lag.
    // Key changes and programmatic updates get a damped, continuous flight.
    const x=touch.held?pos.snap(target):drive(pos,target,dt,q,.68,.56,.00006);
    const speed=previous===null||q==='static'?0:clamp((x-previous)/Math.max(dt,.001)/4,-1,1);
    previous=x;
    const v=drive(velocity,speed,dt,q,1,.50,.0006);
    const sx=1+.38*press+.14*Math.abs(v);
    const sy=1+.25*press-.09*Math.abs(v);
    const position=decimal(unit(x));
    // Identical scalar and available travel in CSS, including fractional
    // widths during resize: the colour boundary bisects the moving lens.
    fill.style.setProperty('--gm-fill',position);
    thumb.style.setProperty('--gm-progress',position);
    thumb.style.transform='translateY(-50%) scale('+decimal(sx)+','+decimal(sy)+')';
    const moving=touch.emit('slider',rtl?-v:v,awake(pos,.00006)||awake(velocity,.0006)||Math.abs(speed)>.0001);
    onFrame?.(thumb);
    return moving;
  });
  const touch=contact(range,thumb,loop.refresh);
  const refresh=()=>{
    const min=Number(range.min||0),max=Number(range.max||100),v=range.valueAsNumber;
    const f=max>min&&Number.isFinite(v)?unit((v-min)/(max-min)):0;
    rtl=windowOf(range).getComputedStyle(range).direction==='rtl';
    thumb.style.direction=rtl?'rtl':'ltr';
    fill.style.transformOrigin=rtl?'right center':'left center';
    if(target===null)pos.snap(f);
    target=f;
    host.dataset.gmDisabled=String(range.disabled);
    loop.refresh();
  };
  const win=windowOf(range);
  for(const name of ['input','change'])range.addEventListener(name,refresh);
  const resize=win.ResizeObserver?new win.ResizeObserver(refresh):null;resize?.observe(host);
  const attrs=win.MutationObserver?new win.MutationObserver(refresh):null;attrs?.observe(range,{attributes:true,attributeFilter:['disabled','min','max','value','dir']});
  refresh();
  return {thumb,refresh,destroy(){
    loop.destroy();touch.destroy();resize?.disconnect();attrs?.disconnect();track.remove();thumb.remove();
    for(const name of ['input','change'])range.removeEventListener(name,refresh);
    if(added)range.classList.remove('gm-native-range');
    if(!live)host.classList.remove('js');
    delete host.dataset.gmDisabled;
    if(owned){host.before(range);host.remove();}
  }};
}

export function fluidToggle(button) {
  const originally=button.classList.contains('gm-toggle');
  const thumb=make(button,'gm-fluid-thumb'),rail=make(button,'gm-switch-rail');
  button.classList.add('gm-toggle');button.append(rail,thumb);
  const position=new Spring(button.getAttribute('aria-checked')==='true'?1:0);
  const loop=clock(button,(dt,q)=>{
    const press=touch.step(dt,q);
    const goal=button.getAttribute('aria-checked')==='true'?1:0;
    const p=drive(position,goal,dt,q,.62,.47,.0001);
    const v=clamp(position.velocity/7,-1,1);
    const travel=Math.max(0,button.clientWidth-button.clientHeight);
    const diameter=Math.max(1,button.clientHeight-6);
    const stretch=Math.min(travel,diameter*(.22*press+.44*Math.abs(v)));
    // Keep the outside edge parked while a pressed switch grows inward;
    // mid-flight the trailing rim catches up to the moving leading edge.
    const shift=stretch*.5+p*(travel-stretch);
    const rtl=windowOf(button).getComputedStyle(button).direction==='rtl';
    const offset=rtl?travel-shift:shift;
    thumb.style.setProperty('--gm-progress',decimal(unit(p)));
    rail.style.setProperty('--gm-on',(unit(p)*100).toFixed(3)+'%');
    thumb.style.transform='translate3d('+offset.toFixed(3)+'px,-50%,0) scale('+decimal(1+stretch/diameter)+','+decimal(1-.08*Math.abs(v)+.02*press)+')';
    return touch.emit('switch',rtl?-v:v,awake(position,.0001));
  });
  const touch=contact(button,thumb,loop.refresh);
  const win=windowOf(button);
  const obs=win.MutationObserver?new win.MutationObserver(loop.refresh):null;obs?.observe(button,{attributes:true,attributeFilter:['aria-checked','disabled','dir']});
  const resize=win.ResizeObserver?new win.ResizeObserver(loop.refresh):null;resize?.observe(button);
  loop.refresh();
  return {thumb,refresh:loop.refresh,destroy(){loop.destroy();touch.destroy();resize?.disconnect();obs?.disconnect();thumb.remove();rail.remove();if(!originally)button.classList.remove('gm-toggle');}};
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
