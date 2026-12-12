import { Spring } from './motion.js';

// No page globals are read at import. Every binding owns just its DOM changes.
let serial = 0;
const clamp = (v, a, b) => Math.min(Math.max(a, b), Math.max(a, v));
const view = el => el.ownerDocument.defaultView;
const px = n => n.toFixed(2) + 'px';
const steady = el => view(el).matchMedia('(prefers-reduced-motion: reduce)').matches ||
  !!el.closest('[data-gm-quality="static"],[data-gf-quality="static"]');
const eco = el => !!el.closest('[data-gm-quality="eco"],[data-gf-quality="eco"]');
const attach = (engine, el, options) => engine?.root.contains(el) &&
  !el.hasAttribute('data-gf-surface') ? engine.attach(el, options) : null;

function scope(el) {
  const life = new (view(el).AbortController)();
  const undo = [];
  return {
    on(target, type, fn, options) {
      target.addEventListener(type, fn, { ...options, signal: life.signal });
    },
    save(node, ...names) {
      for (const key of names) {
        const old = node.getAttribute(key);
        undo.push(() => old === null ? node.removeAttribute(key) : node.setAttribute(key, old));
      }
    },
    finish() { life.abort(); for (const restore of undo.reverse()) restore(); }
  };
}
function animate(el, frames, duration) {
  if (!el.animate || steady(el)) return null;
  const a = el.animate(frames, {
    duration: eco(el) ? duration * .65 : duration, easing: 'cubic-bezier(.19,.85,.28,1)'
  });
  a.finished.catch(() => {});
  return a;
}
function ripple(engine, el) {
  if (!engine?.root.contains(el) || steady(el)) return;
  const a = engine.root.getBoundingClientRect(), r = el.getBoundingClientRect();
  engine.pulse(r.left + r.width / 2 - a.left, r.top + r.height / 2 - a.top, .45);
}

function bindMenu(trigger, panel, { engine, onSelect } = {}, context) {
  const doc = trigger.ownerDocument, win = view(trigger), life = scope(trigger);
  const items = [...panel.querySelectorAll('button')];
  const enabled = () => items.filter(b => !b.disabled && !b.hidden && b.getAttribute('aria-disabled') !== 'true');
  let opened = false, disposed = false, point, previous, hold, blockTap = false;
  let frame = 0, releaseBlock = 0, animations = [], detach, closing = null;
  life.save(panel, 'class', 'role', 'hidden', 'style', 'id', 'tabindex', 'aria-label', 'inert', 'data-gf-opening');
  life.save(trigger, 'aria-haspopup', 'aria-controls', 'aria-expanded', 'tabindex');
  panel.classList.add('gf-popover');
  panel.hidden = true;
  panel.id ||= 'gf-menu-' + (++serial);
  panel.tabIndex = -1;
  panel.setAttribute('role', 'menu');
  if (!panel.hasAttribute('aria-label') && !panel.hasAttribute('aria-labelledby'))
    panel.setAttribute('aria-label', trigger.getAttribute('aria-label') || (context ? 'Контекстное меню' : trigger.textContent.trim() || 'Меню'));
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-controls', panel.id);
  trigger.setAttribute('aria-expanded', 'false');
  if (trigger.tabIndex < 0 && !trigger.hasAttribute('tabindex')) trigger.tabIndex = 0;
  for (const b of items) {
    life.save(b, 'role', 'tabindex'); b.setAttribute('role', 'menuitem'); b.tabIndex = -1;
  }

  // Convert the opener's client rectangle into the positioned parent's box.
  // Never rely on page scroll offsets; the stage itself may be translated.
  function layout() {
    const parent = panel.offsetParent || doc.documentElement;
    const r = parent.getBoundingClientRect();
    const sx = r.width / (parent.offsetWidth || r.width) || 1;
    const sy = r.height / (parent.offsetHeight || r.height) || 1;
    const bx = r.left + (parent.clientLeft - parent.scrollLeft) * sx;
    const by = r.top + (parent.clientTop - parent.scrollTop) * sy;
    const x0 = Math.max(0, r.left) + 8, y0 = Math.max(0, r.top) + 8;
    const x1 = Math.min(win.innerWidth, r.right) - 8, y1 = Math.min(win.innerHeight, r.bottom) - 8;
    panel.style.maxWidth = px(Math.max(1, (x1 - x0) / sx));
    panel.style.maxHeight = px(Math.max(1, (y1 - y0) / sy));
    const a = trigger.getBoundingClientRect();
    const start = point || a;
    const w = panel.offsetWidth * sx, h = panel.offsetHeight * sy;
    const x = clamp(start.left + w <= x1 ? start.left : start.right - w, x0, x1 - w);
    const above = start.bottom + h + 8 > y1 && start.top - y0 > y1 - start.bottom;
    const y = clamp(above ? start.top - h - 8 : start.bottom + 8, y0, y1 - h);
    panel.style.left = px((x - bx) / sx);
    panel.style.top = px((y - by) / sy);
    return {
      left: px((start.left - bx) / sx), top: px((start.top - by) / sy),
      width: px(Math.max(20, start.width / sx)), height: px(Math.max(20, start.height / sy)),
      dx: (start.left + start.width / 2 - x - w / 2) / sx,
      dy: (start.top + start.height / 2 - y - h / 2) / sy,
      sx: clamp(start.width / w, .08, 1), sy: clamp(start.height / h, .08, 1)
    };
  }
  const panelWidth=panel.style.width, panelHeight=panel.style.height;
  function restoreSize() { panel.style.width=panelWidth; panel.style.height=panelHeight; }
  function stopAnimations() {
    closing?.cancel(); closing = null; panel.inert=false;
    win.cancelAnimationFrame(frame); frame = 0;
    for (const a of animations) a?.cancel();
    animations = [];
    restoreSize();
    panel.removeAttribute('data-gf-opening');
  }
  function refresh() {
    if (!opened || frame) return;
    layout();
    engine?.invalidate();
  }
  function open(x, y) {
    if (disposed || trigger.disabled) return;
    if (!opened) previous = doc.activeElement;
    stopAnimations();
    const r = trigger.getBoundingClientRect();
    const cx = Number.isFinite(x) ? x : r.left + r.width / 2;
    const cy = Number.isFinite(y) ? y : r.top + r.height / 2;
    point = context ? {left:cx-10, right:cx+10, top:cy-10, bottom:cy+10, width:20, height:20} : null;
    opened = true; panel.hidden = false; panel.scrollTop=0;
    trigger.setAttribute('aria-expanded', 'true');
    const from = layout();
    if (!detach) detach = attach(engine, panel, { group:-1, radius:20 });
    if (!steady(panel)) {
      if (detach) {
        // Give the shared solver the opener's bounds as the first target.
        // On the next frame it springs both the optical mask and the real
        // controls to their measured dimensions without a second GL context.
        panel.setAttribute('data-gf-opening', '');
        Object.assign(panel.style, { left:from.left, top:from.top, width:from.width, height:from.height });
        engine.invalidate();
        // Eco can skip an RAF; keep the origin until the solver samples it.
        const firstFrame = engine.stats?.frames;
        let retries = 3;
        frame = win.requestAnimationFrame(function expand() {
          if (engine.stats?.frames === firstFrame && retries-- > 0) {
            frame = win.requestAnimationFrame(expand);
            return;
          }
          frame = 0;
          panel.removeAttribute('data-gf-opening');
          restoreSize();
          refresh();
        });
      } else {
        const t = 'translate(' + px(from.dx) + ',' + px(from.dy) + ') scale(' + from.sx + ',' + from.sy + ')';
        animations.push(animate(panel, [{ transform:t, opacity:.15 }, { transform:'scale(1.02)', offset:.77 }, { transform:'none', opacity:1 }], 390));
      }
      for (const item of items) animations.push(animate(item, [
        { opacity:0, transform:'translateY(-5px)' }, { opacity:0, offset:.2 }, { opacity:1, transform:'none' }
      ], 320));
    }
    (enabled()[0] || panel).focus({preventScroll:true});
    engine?.invalidate();
  }
  function hide() {
    stopAnimations(); panel.hidden = true;
    detach?.(); detach = null;
    engine?.invalidate();
  }
  function close(restore = true) {
    if (!opened) return;
    stopAnimations(); opened = false;
    trigger.setAttribute('aria-expanded', 'false');
    if (restore) {
      const back = context && previous?.isConnected && previous !== doc.body ? previous : trigger;
      back.focus({preventScroll:true});
    }
    if (disposed || steady(panel) || doc.hidden || !panel.offsetWidth) {hide();return;}
    const to = layout();
    panel.inert=true;
    if (detach) {
      panel.setAttribute('data-gf-opening', '');
      Object.assign(panel.style,{left:to.left,top:to.top,width:to.width,height:to.height});
      engine.invalidate();
      closing=animate(panel,[{opacity:1},{opacity:.88,offset:.49},{opacity:0}],220);
    } else {
      const t = 'translate(' + px(to.dx) + ',' + px(to.dy) + ') scale(' + to.sx + ',' + to.sy + ')';
      closing=animate(panel,[{transform:'none',opacity:1},{transform:t,opacity:0}],210);
    }
    const a=closing;
    if (!a) hide();
    else a.finished.then(()=>{if (a===closing && !opened) hide();},()=>{});
  }
  function key(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'Tab') { close(); return; }
    const list = enabled();
    if (!list.length) return;
    const index = list.indexOf(doc.activeElement);
    const n = list.length;
    const move = {ArrowDown:(index+1)%n, ArrowUp:(index+n-1)%n, Home:0, End:n-1}[e.key];
    if (Number.isInteger(move)) { e.preventDefault(); list[move].focus(); }
  }
  life.on(panel,'keydown',key);
  life.on(panel,'click',e=>{
    const button = e.target.closest?.('button');
    if (!enabled().includes(button)) return;
    e.preventDefault();
    close(); onSelect?.(button.dataset.value ?? button.textContent.trim(), button);
  });
  life.on(doc,'pointerdown',e=>{
    if (opened && !panel.contains(e.target) && (context || !trigger.contains(e.target))) close(false);
  },{capture:true});
  life.on(doc,'focusin',e=>{
    if (opened && !panel.contains(e.target) && e.target !== trigger) close(false);
  });
  life.on(win,'resize',refresh);
  life.on(win,'scroll',e=>{ if (!panel.contains(e.target)) refresh(); },{capture:true, passive:true});
  function cancelHold() { if (hold) win.clearTimeout(hold.timer); hold = null; }
  if (!context) {
    life.on(trigger,'click',e=>{ e.preventDefault(); if (opened) close(); else open(); });
    life.on(trigger,'keydown',e=>{
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); open(); if (e.key === 'ArrowUp') enabled().at(-1)?.focus({preventScroll:true});
      }
    });
  } else {
    life.on(trigger,'contextmenu',e=>{
      if (panel.contains(e.target) || e.target.closest?.('input,textarea,[contenteditable=true]')) return;
      e.preventDefault();
      if (blockTap) return;
      if (hold || e.pointerType === 'touch') blockTap = true;
      cancelHold();
      open(e.clientX, e.clientY);
    });
    life.on(trigger,'keydown',e=>{
      if (e.key==='ContextMenu' || (e.shiftKey && e.key==='F10')) {
        e.preventDefault(); const r = e.target.getBoundingClientRect();
        open(r.left + r.width/2, r.top + r.height/2);
      }
    });
    life.on(doc,'pointerdown',()=>{
      blockTap = false;
      win.clearTimeout(releaseBlock);
    },{capture:true});
    life.on(trigger,'pointerdown',e=>{
      cancelHold();
      if (!e.isPrimary || e.pointerType!=='touch' || panel.contains(e.target)) return;
      const interactive = e.target.closest?.('button,a,input,select,textarea,[contenteditable=true],[draggable=true],[role=scrollbar],[data-gf-card]');
      if (interactive && interactive!==trigger) return;
      const x=e.clientX, y=e.clientY;
      hold = {x,y,id:e.pointerId,timer:win.setTimeout(()=>{
        hold=null; blockTap=true; open(x,y);
      },510)};
    },{passive:true});
    life.on(win,'pointermove',e=>{
      if (hold && e.pointerId===hold.id && Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>9) cancelHold();
    },{passive:true});
    for (const type of ['pointerup','pointercancel','blur']) life.on(win,type,cancelHold);
    life.on(win,'pointerup',()=>{
      if (blockTap) releaseBlock=win.setTimeout(()=>{blockTap=false;},850);
    });
    // Touch compatibility mouse events can be retargeted to a newly opened
    // item at the finger position. Only a *new* press may select an action.
    for (const type of ['mousedown','click']) life.on(doc,type,e=>{
      if (!blockTap || !e.detail || (!panel.contains(e.target) && !trigger.contains(e.target))) return;
      e.preventDefault();e.stopPropagation();
      if (type==='click') blockTap=false;
    },{capture:true});
  }
  return {open,close,refresh,destroy(){
    if (disposed) return;
    disposed=true; cancelHold(); win.clearTimeout(releaseBlock);
    close(false); hide(); life.finish();
  }};
}

export function createMorphingMenu(trigger, panel, options) {
  return bindMenu(trigger, panel, options, false);
}
export function createLiquidContextMenu(target, panel, options) {
  return bindMenu(target, panel, options, true);
}

export function createLiquidNotifications(root, {engine, duration=4400, limit=3, group=7301} = {}) {
  const doc = root.ownerDocument, win = view(root), life = scope(root);
  const stack = doc.createElement('section'), entries = new Set();
  const old = root.style.position;
  const positioned = win.getComputedStyle(root).position === 'static';
  if (positioned) root.style.position = 'relative';
  stack.className = 'gf-notices'; stack.setAttribute('aria-live', 'polite');
  stack.setAttribute('aria-relevant','additions'); stack.setAttribute('aria-label','Уведомления');
  root.append(stack);
  let destroyed = false;
  function push(message, options = {}) {
    if (destroyed) return () => {};
    if (entries.size >= clamp(Math.floor(limit) || 3, 1, 8)) [...entries][0].remove();
    const el = doc.createElement('article'), body = doc.createElement('div'), cross = doc.createElement('button');
    const events = scope(root);
    let frame = 0, timer = 0, leave = null, arrive = null, grab, closed = false;
    let remaining = options.duration ?? duration, started = 0;
    const stops = new Set();
    if (doc.hidden) stops.add('page');
    el.className = 'gf-notice';
    if (options.title) {
      const title = doc.createElement('strong'); title.textContent = options.title; body.append(title);
    }
    const text = doc.createElement('span'); text.textContent = message;
    body.append(text);
    cross.type = 'button'; cross.setAttribute('aria-label','Закрыть уведомление'); cross.textContent = '×';
    el.append(body,cross); stack.prepend(el);
    const detach = attach(engine, el, { group, radius:22 });
    const entry = {remove,dismiss,hold}; entries.add(entry);
    function start() {
      if (remaining > 0 && !timer && !stops.size && !closed) {
        started = win.performance.now();
        timer = win.setTimeout(() => dismiss(), remaining);
      }
    }
    function hold(reason,on) {
      if (on) {
        stops.add(reason);
        if (timer) {remaining = Math.max(1,remaining - (win.performance.now()-started));win.clearTimeout(timer);timer=0;}
      } else {
        stops.delete(reason); start();
      }
    }
    function cancel() {
      win.cancelAnimationFrame(frame); win.clearTimeout(timer); arrive?.cancel();
      if (grab && el.hasPointerCapture?.(grab.id)) el.releasePointerCapture(grab.id);
      grab = null;
    }
    function remove() {
      if (!entries.delete(entry)) return;
      closed = true; cancel(); leave?.cancel(); events.finish();
      detach?.(); el.remove(); engine?.invalidate();
    }
    function dismiss(direction = 0) {
      if (closed) return;
      closed = true; cancel();
      if (steady(root) || doc.hidden) {remove();return;}
      el.style.pointerEvents = 'none';
      if (detach && !direction) {
        el.classList.add('gf-droplet'); engine.invalidate();
        leave = animate(el,[{opacity:1},{opacity:.95,offset:.49},{opacity:0}],245);
      } else {
        leave = animate(el,[{transform:el.style.transform || 'none',opacity:1},
          {transform:direction ? 'translateX('+direction*112+'%)' : 'scale(.72)', opacity:0}],205);
      }
      if (!leave) remove(); else leave.finished.then(remove,remove);
    }
    events.on(cross,'click',()=>dismiss());
    events.on(el,'pointerenter',e=>{if(e.pointerType!=='touch')hold('hover',true);});
    events.on(el,'pointerleave',()=>hold('hover',false));
    events.on(el,'focusin',()=>hold('focus',true));
    events.on(el,'focusout',()=>hold('focus',false));
    events.on(el,'keydown',e=>{ if(e.key==='Escape'){ e.stopPropagation(); dismiss(); } });
    events.on(el,'pointerdown',e=>{
      if (closed || e.button!==0 || e.target===cross) return;
      hold('drag',true); grab = {x:e.clientX,id:e.pointerId};
      el.setPointerCapture?.(e.pointerId);
    });
    events.on(el,'pointermove',e=>{
      if (grab?.id!==e.pointerId || closed) return;
      const dx = e.clientX-grab.x;
      el.style.transform = 'translateX('+px(dx)+')'; engine?.invalidate();
    });
    function release(e) {
      if (grab?.id!==e.pointerId) return;
      const dx=e.clientX-grab.x;
      grab=null; hold('drag',false);
      if (e.type==='pointerup' && Math.abs(dx) > el.offsetWidth*.28) { dismiss(Math.sign(dx)); return; }
      const start = el.style.transform;
      el.style.removeProperty('transform');
      if (start) {
        arrive?.cancel();
        arrive = animate(el,[{transform:start},{transform:'none'}], 260);
      }
      engine?.invalidate();
    }
    for (const type of ['pointerup','pointercancel','lostpointercapture']) events.on(el,type,release);
    if (!steady(root)) {
      if (detach) {
        // The small incoming bead and the displaced cards share an SDF
        // group. Their boundaries genuinely merge as the stack reflows.
        el.classList.add('gf-droplet'); engine.invalidate();
        const firstFrame = engine.stats?.frames;
        let retries = 3;
        frame=win.requestAnimationFrame(function expand(){
          if (closed) return;
          if (engine.stats?.frames === firstFrame && retries-- > 0) {
            frame = win.requestAnimationFrame(expand);
            return;
          }
          el.classList.remove('gf-droplet'); engine.invalidate(); ripple(engine,el);
        });
      } else {
        arrive=animate(el,[{transform:'translateY(-16px) scale(.7)',opacity:0},
          {transform:'scale(1.02)',offset:.75},{transform:'none',opacity:1}],330);
      }
    }
    engine?.invalidate(); start();
    return () => dismiss();
  }
  life.on(doc,'visibilitychange',()=>entries.forEach(item=>item.hold('page',doc.hidden)));
  function clear() { for (const item of entries) item.remove(); }
  return {push,clear,destroy(){
    if (destroyed) return;
    destroyed=true; clear(); life.finish(); stack.remove();
    if (positioned && root.style.position==='relative') root.style.position = old;
  }};
}

export function createElasticScrollbar(scroller, rail, {engine} = {}) {
  const win = view(rail), doc = rail.ownerDocument, life = scope(rail);
  const thumb = doc.createElement('span');
  const pos = new Spring(), power = new Spring();
  let grab = null, geometry, last = 0, frame = 0, initialized = false, disposed = false, momentum = 0;
  life.save(scroller,'class','id');
  life.save(rail,'class','tabindex','aria-valuemin','aria-valuemax','aria-valuenow','aria-disabled',
    'aria-controls','aria-label','aria-orientation','role','data-gf-held');
  scroller.id ||= 'gf-scroll-' + (++serial);
  scroller.classList.add('gf-scroll-source'); rail.classList.add('gf-scroll-rail');
  rail.setAttribute('role','scrollbar'); rail.setAttribute('aria-orientation','vertical');
  rail.setAttribute('aria-controls',scroller.id); rail.setAttribute('aria-valuemin','0');
  if (!rail.hasAttribute('aria-label') && !rail.hasAttribute('aria-labelledby')) rail.setAttribute('aria-label','Прокрутка');
  thumb.className='gf-scroll-thumb'; thumb.id='gf-scroll-thumb-' + (++serial);
  thumb.setAttribute('aria-hidden','true'); rail.append(thumb);
  const detach=attach(engine, thumb, {group:-1,shape:'capsule',direct:true});
  const wake=()=>{ if(!disposed && !frame && !doc.hidden) frame=win.requestAnimationFrame(tick); };
  function measure() {
    const span=rail.clientHeight, page=scroller.clientHeight, total=scroller.scrollHeight;
    const height=clamp(span*page/Math.max(1,total), Math.min(28,span),span);
    const travel=Math.max(0,span-height), max=Math.max(0,total-page);
    geometry={span,page,total,height,travel,max};
    thumb.style.height=px(height);
    rail.setAttribute('aria-valuemax',String(max));
    rail.setAttribute('aria-disabled',String(!max)); rail.tabIndex=max?0:-1;
    update();
    if (!initialized) {pos.snap(pos.target);initialized=span>0;}
  }
  function update() {
    const {max,travel}=geometry;
    const y=clamp(scroller.scrollTop,0,max);
    rail.setAttribute('aria-valuenow',String(Math.round(y)));
    pos.target=max?travel*y/max:0;
  }
  function refresh() { if (!disposed) { measure(); wake(); } }
  function scroll() { update(); wake(); }
  function tick(now) {
    frame=0;
    if (disposed || doc.hidden) return;
    const still=steady(rail);
    if (last && eco(rail) && now-last < 27 && !still) {wake();return;}
    const dt=last?Math.min(.06,(now-last)/1000):1/60; last=now;
    if (still) momentum=0;
    if (momentum && !grab) {
      const next = clamp(scroller.scrollTop + dt*momentum,0,geometry.max);
      scroller.scrollTop=next; update(); momentum*=Math.exp(-dt*11);
      if (Math.abs(momentum)<22 || next===0 || next===geometry.max) momentum=0;
    }
    if (still || grab) pos.snap(pos.target);
    else pos.step(dt,.94,.71);
    power.target=still?0:grab?1:clamp(Math.abs(pos.velocity)/650,0,.8);
    if (still) power.snap(0); else power.step(dt,.9,.57);
    const y=clamp(pos.value,0,geometry.travel), pressure=power.value;
    thumb.style.width=px(Math.max(4,Math.min(rail.clientWidth,8+pressure*5)));
    thumb.style.left=px((rail.clientWidth-parseFloat(thumb.style.width))/2);
    // Anchor the native thumb itself: an overloaded stage can omit a
    // surface from the optical budget, but scrolling must still be visible.
    if (detach) {thumb.style.top=px(y);engine.invalidate();}
    else thumb.style.transform='translateY('+px(y)+') scaleY('+(1-.045*pressure)+')';
    if (momentum || Math.abs(pos.value-pos.target)>.06 || Math.abs(pos.velocity)>.6 ||
      Math.abs(power.value-power.target)>.002 || Math.abs(power.velocity)>.01) wake();
    else last=0;
  }
  function drag(e) {
    if (grab?.id!==e.pointerId) return;
    const {travel,max,span}=geometry, rect=rail.getBoundingClientRect();
    const next=clamp((e.clientY-rect.top)*span/Math.max(1,rect.height)-grab.offset,0,travel);
    const y=max*next/Math.max(1,travel);
    const dt=Math.max(.012,(e.timeStamp-grab.time)/1000);
    grab.velocity=clamp((y-scroller.scrollTop)/dt,-1550,1550);grab.time=e.timeStamp;
    scroller.scrollTop=y; scroll();
  }
  life.on(rail,'pointerdown',e=>{
    if (grab || e.button!==0 || !geometry.max) return;
    e.preventDefault();momentum=0;rail.focus({preventScroll:true});
    const rect=rail.getBoundingClientRect(), at=(e.clientY-rect.top)*geometry.span/Math.max(1,rect.height);
    const offset=at>=pos.value && at<=pos.value+geometry.height?at-pos.value:geometry.height/2;
    grab={id:e.pointerId,offset,velocity:0,time:e.timeStamp};
    rail.setPointerCapture?.(e.pointerId);rail.dataset.gfHeld='';
    drag(e);grab.velocity=0;
  });
  function drop(e) {
    if (!grab || (e.pointerId!=null && grab.id!==e.pointerId)) return;
    if (e.type==='pointerup' && e.timeStamp-grab.time<80 && !steady(rail)) momentum=grab.velocity*.52;
    grab=null;delete rail.dataset.gfHeld;wake();
  }
  life.on(rail,'pointermove',drag);
  for (const type of ['pointerup','pointercancel','lostpointercapture']) life.on(rail,type,drop);
  life.on(win,'blur',drop);
  life.on(rail,'keydown',e=>{
    const v=scroller.scrollTop,{max,page}=geometry;
    const dest={ArrowUp:v-40,ArrowDown:v+40,PageDown:v+page*.85,PageUp:v-page*.85,Home:0,End:max}[e.key];
    if (!Number.isFinite(dest)) return;
    e.preventDefault();momentum=0;scroller.scrollTop=clamp(dest,0,max);scroll();
  });
  life.on(rail,'wheel',e=>{
    if (e.ctrlKey || !e.deltaY) return;
    momentum=0;
    const step=e.deltaMode===1?18:e.deltaMode===2?geometry.page:1;
    const y=clamp(scroller.scrollTop+e.deltaY*step,0,geometry.max);
    if (y!==scroller.scrollTop) {e.preventDefault();scroller.scrollTop=y;scroll();}
  },{passive:false});
  life.on(scroller,'scroll',scroll,{passive:true});
  for (const type of ['pointerdown','wheel','keydown']) life.on(scroller,type,()=>{momentum=0;},{passive:true});
  life.on(doc,'visibilitychange',()=>{last=0;momentum=0;if(!doc.hidden)refresh();});
  const size=win.ResizeObserver?new win.ResizeObserver(refresh):null;
  size?.observe(scroller);size?.observe(rail);
  const content=win.MutationObserver?new win.MutationObserver(refresh):null;
  content?.observe(scroller,{childList:true,subtree:true,characterData:true});
  refresh();
  return {refresh,destroy(){
    if (disposed) return;
    disposed=true;win.cancelAnimationFrame(frame);
    if (grab && rail.hasPointerCapture?.(grab.id)) rail.releasePointerCapture(grab.id);
    size?.disconnect();content?.disconnect();life.finish();detach?.();thumb.remove();
  }};
}
