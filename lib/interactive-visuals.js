import { requestFrame, cancelFrame } from './frame-clock.js';
/**
 * DOM interactions for Gravity Field. No DOM access on import and no GL
 * context per widget. Pass a shared MaterialEngine to refract its backdrop.
 */
import { Spring } from './motion.js';
import { fluidToggle } from './motion-controls.js';
import { createMotionWorld } from './interactive-physics.js';

let serial = 0;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const px = n => n.toFixed(3) + 'px';
const visible = el => !el.hidden && !!el.getClientRects().length;
const isDisabled = el => el.disabled || el.getAttribute('aria-disabled') === 'true';
const center = b => ({x: b.left + b.width / 2, y: b.top + b.height / 2});

// Each scope wakes on demand. Reduced motion keeps all interactions but
// places objects immediately; Eco throttles both the DOM and material updates.
function scope(root, engine, update) {
  const doc = root.ownerDocument, win = doc.defaultView;
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  const cleanups = [];
  let raf = 0, last = 0, stopped = false, inView = true;
  function listen(el, name, fn, options) {
    el.addEventListener(name, fn, options);
    cleanups.push(() => el.removeEventListener(name, fn, options));
  }
  function wake() {
    if (update && !stopped && !raf && inView && !doc.hidden) raf = requestFrame(win,frame);
  }
  function frame(now) {
    raf = 0;
    if (stopped || doc.hidden || !inView || !root.isConnected) { last = 0; return; }
    const quality = root.closest('[data-gm-quality]')?.dataset.gmQuality;
    const mode = engine?.root.dataset.gfQuality;
    const still = reduced.matches || quality === 'static' || mode === 'static' || engine?.requestedQuality === 'static';
    if (!still && (mode === 'eco' || quality === 'eco') && last && now - last < 27) return wake();
    const dt = last ? Math.min((now - last) / 1000, .068) : 1 / 60;
    last = now;
    if (update(dt, still) && !still) wake();
    else last = 0;
  }
  function attr(el, key) {
    const original = el.getAttribute(key);
    cleanups.push(() => original === null ? el.removeAttribute(key) : el.setAttribute(key, original));
  }
  function style(el, ...keys) {
    for (const key of keys) {
      const value = el.style.getPropertyValue(key), priority = el.style.getPropertyPriority(key);
      cleanups.push(() => value ? el.style.setProperty(key, value, priority) : el.style.removeProperty(key));
    }
  }
  function tag(el, name) {
    if (el.classList.contains(name)) return;
    el.classList.add(name);
    cleanups.push(() => el.classList.remove(name));
  }
  function resize(elements, fn) {
    if (!win.ResizeObserver) return listen(win, 'resize', fn);
    const observer = new win.ResizeObserver(fn);
    for (const element of elements) observer.observe(element);
    cleanups.push(() => observer.disconnect());
  }
  function attach(el, id, options = {}) {
    if (!engine || !engine.root.contains(el) || el === engine.root || el.hasAttribute('data-gf-surface')) return false;
    cleanups.push(engine.attach(el, {id, direct:true, group:-1, ...options}));
    return true;
  }
  function destroy() {
    if (stopped) return;
    stopped = true;
    cancelFrame(win,raf);
    for (const cleanup of cleanups.reverse()) cleanup();
    cleanups.length = 0;
  }
  if (update) {
    listen(doc, 'visibilitychange', wake);
    listen(doc, 'gravity-motion-quality', wake);
    listen(reduced, 'change', wake);
    if (win.IntersectionObserver) {
      const observer = new win.IntersectionObserver(records => {
        inView = records.at(-1).isIntersecting;
        if (inView) wake();
        else last = 0;
      });
      observer.observe(root);
      cleanups.push(() => observer.disconnect());
    }
    if (engine) {
      const observer = new win.MutationObserver(wake);
      observer.observe(engine.root, {attributes:true, attributeFilter:['data-gf-quality']});
      cleanups.push(() => observer.disconnect());
    }
  }
  return {doc, win, listen, attr, style, tag, resize, attach, wake, destroy,
    get stopped() { return stopped; }};
}

function drive(s, target, dt, still) {
  if (still) return s.snap(target);
  s.target = target;
  const value = s.step(dt, .79, .41);
  return Math.abs(value - target) < .001 && Math.abs(s.velocity) < .01 ? s.snap(target) : value;
}

function position(item, engine, x, y) {
  if (Math.abs(item.dx - x) + Math.abs(item.dy - y) < .01 && (x !== 0 || y !== 0)) return;
  if (x === item.dx && y === item.dy) return;
  item.dx = x; item.dy = y;
  if (item.attached) engine.move(item.id, [x, y]);
  else item.el.style.translate = px(x) + ' ' + px(y);
}

/** A roving group of native buttons. Label icons with aria-label, not only tooltips. */
export function createMagneticDock(root, {engine, onSelect} = {}) {
  const s = scope(root, engine, step), uid = ++serial;
  s.tag(root, 'gf-magnetic-dock');
  if (!root.hasAttribute('role') && !root.matches('nav')) { s.attr(root, 'role'); root.setAttribute('role', 'group'); }
  const items = [...root.querySelectorAll(':scope > button')].map((el, i) => {
    const id = 'gf-dock-' + uid + '-' + i;
    s.attr(el, 'tabindex'); s.attr(el, 'aria-pressed');
    s.style(el, '--gf-magnification', 'translate');
    const attached = s.attach(el, id, {group:3002});
    return {el, id, attached, value:el.dataset.value ?? String(i), dx:0, dy:0,
      lift:new Spring(), shift:new Spring()};
  });
  let pointer = null, focus = null;
  let active = items.find(it => it.el.getAttribute('aria-pressed') === 'true' && !isDisabled(it.el))
    ?? items.find(it => !isDisabled(it.el));
  function rove(current) {
    for (const {el} of items) el.tabIndex = current?.el === el ? 0 : -1;
  }
  function refresh() {
    if (s.stopped) return;
    if (!active || isDisabled(active.el)) active = items.find(it => !isDisabled(it.el));
    for (const it of items) it.el.setAttribute('aria-pressed', String(it === active));
    rove(focus ?? active);
    s.wake();
  }
  function select(value) {
    const item = items.find(it => it.value === value);
    if (!item || s.stopped || isDisabled(item.el)) return false;
    active = item; refresh(); onSelect?.(value, item.el);
    return true;
  }
  function step(dt, still) {
    // Read before writing; measure resting centers so the response cannot
    // chase its own displacement, even on a flex row with unequal items.
    const positions = items.map(it => {
      const b = it.el.getBoundingClientRect();
      return {x:b.left + b.width/2 - it.dx, w:b.width};
    });
    const aim = pointer ?? (focus?.el.matches(':focus-visible') ? positions[items.indexOf(focus)]?.x : null);
    let moving = false;
    items.forEach((it, i) => {
      const {x,w} = positions[i], dist = (x - (aim ?? x)) / Math.max(1,w);
      const power = still || aim == null || !w || isDisabled(it.el) ? 0 : Math.exp(-1.35 * dist * dist);
      const lift = drive(it.lift, power, dt, still);
      const push = drive(it.shift, power ? 12 * dist * Math.exp(-.59 * dist * dist) : 0, dt, still);
      moving ||= it.lift.velocity !== 0 || it.shift.velocity !== 0;
      position(it, engine, push, -lift * Math.min(10, w * .18));
      const scale = (1 + lift * .39).toFixed(4);
      if (it.el.style.getPropertyValue('--gf-magnification') !== scale)
        it.el.style.setProperty('--gf-magnification', scale);
    });
    return moving;
  }
  for (const item of items) {
    s.listen(item.el, 'click', () => select(item.value));
    s.listen(item.el, 'focus', () => {focus = item; rove(item); s.wake();});
    s.listen(item.el, 'blur', () => {focus = null; rove(active); s.wake();});
    s.listen(item.el, 'keydown', e => {
      const order = items.filter(it => !isDisabled(it.el) && visible(it.el));
      const i = order.indexOf(item), n = order.length;
      const rtl = s.win.getComputedStyle(root).direction === 'rtl';
      const delta = {ArrowLeft:rtl?1:-1, ArrowRight:rtl?-1:1, ArrowDown:1, ArrowUp:-1}[e.key];
      if (!n || (!delta && !['Home','End'].includes(e.key))) return;
      e.preventDefault(); pointer = null;
      order[delta ? (i + n + delta) % n : e.key === 'Home' ? 0 : n - 1].el.focus();
    });
  }
  const aim = e => { pointer = e.clientX; s.wake(); };
  const clear = () => {pointer = null; s.wake();};
  s.listen(root, 'pointermove', aim, {passive:true});
  s.listen(root, 'pointerdown', aim, {passive:true});
  s.listen(root, 'pointerleave', clear);
  s.listen(root, 'pointercancel', clear);
  s.listen(root, 'pointerup', e => { if (e.pointerType === 'touch') clear(); });
  s.listen(s.win, 'blur', clear);
  s.resize([root], s.wake);
  refresh();
  return {select, refresh, destroy:s.destroy};
}

/** Uses the same fluid neck, pressure and travel springs as the motion controls.
 * For refractive thumb optics also bind the shared motion atlas after mounting. */
export function createLiquidSwitch(button, {engine, onChange} = {}) {
  const s = scope(button, engine);
  s.attr(button, 'role'); s.attr(button, 'aria-checked');
  s.tag(button, 'gf-liquid-switch');
  button.setAttribute('role', 'switch');
  const read = () => button.getAttribute('aria-checked') === 'true';
  const write = value => button.setAttribute('aria-checked', String(!!value));
  write(read());
  s.attach(button, 'gf-switch-' + (++serial), {shape:'capsule'});
  const motion = fluidToggle(button);
  let drag = null, suppress = false;
  function set(value) {
    if (s.stopped || !!value === read()) return;
    write(value); onChange?.(read(), button);
  }
  s.listen(button, 'click', e => {
    if (suppress && e.detail !== 0) { suppress = false; e.preventDefault(); return; }
    if (!isDisabled(button)) set(!read());
  });
  s.listen(button, 'keydown', e => {
    if (isDisabled(button) || !['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    set((e.key === 'ArrowRight') !== (s.win.getComputedStyle(button).direction === 'rtl'));
  });
  s.listen(button, 'pointerdown', e => {
    if (e.button || drag || isDisabled(button)) return;
    suppress = false;
    drag = {id:e.pointerId, x:e.clientX, original:read(), moved:false};
    button.setPointerCapture?.(e.pointerId);
  });
  s.listen(button, 'pointermove', e => {
    if (!drag || drag.id !== e.pointerId || Math.abs(drag.x - e.clientX) < 5 && !drag.moved) return;
    drag.moved = true;
    write((e.clientX > center(button.getBoundingClientRect()).x) !== (s.win.getComputedStyle(button).direction === 'rtl'));
  });
  function release(e) {
    if (!drag || e && drag.id !== e.pointerId) return;
    const prev = drag; drag = null;
    if (button.hasPointerCapture?.(prev.id)) button.releasePointerCapture(prev.id);
    if (!prev.moved) return;
    suppress = true;
    if (e?.type !== 'pointerup' || isDisabled(button)) write(prev.original);
    else if (read() !== prev.original) onChange?.(read(), button);
  }
  for (const event of ['pointerup','pointercancel','lostpointercapture']) s.listen(button, event, release);
  s.listen(s.win, 'blur', () => release());
  return {set, thumb:motion.thumb, refresh:motion.refresh, get checked() {return read();},
    destroy() { if (!s.stopped) {release(); motion.destroy(); s.destroy();} }};
}

/** One dedicated motion world per deck, with the optical layer shared by
 * all decks/windows. The host owns the initial layout, not the controller. */
export function createGravityCards(root, {engine, world = createMotionWorld(), ...options} = {}) {
  const s = scope(root, engine, step), uid = ++serial;
  s.tag(root, 'gf-gravity-cards');
  if (s.win.getComputedStyle(root).position === 'static') {
    s.style(root, 'position');
    root.style.position = 'relative';
  }
  world.set(options);
  let drag = null, bounds, raised = 3, reduced = options.reducedMotion ?? world.settings.reducedMotion;
  const items = new Map();
  for (const el of root.querySelectorAll('[data-gf-card]')) {
    const id = 'gf-card-' + uid + '-' + items.size;
    s.style(el, 'translate', 'rotate', 'z-index', 'touch-action', '--gf-shine-x', '--gf-shine-y');
    s.attr(el, 'tabindex'); s.attr(el, 'data-gf-dragging');
    if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
    el.style.touchAction = 'none';
    const attached = s.attach(el, id, {group:3003});
    const item = {el, id, attached, x:0, y:0, dx:0, dy:0, angle:0, tilt:0};
    items.set(id, item);
    s.listen(el, 'pointerdown', e => grab(item, e));
    // Buttons may also choose a material. Never select one just because the
    // browser synthesized a click after its captured drag ended.
    s.listen(el, 'click', e => {
      if (item.moved && e.detail !== 0) {e.preventDefault(); e.stopImmediatePropagation();}
      item.moved = false;
    }, true);
    s.listen(el, 'pointermove', e => move(item, e));
    s.listen(el, 'pointerleave', () => {if (drag?.item !== item) flatten(item);});
    for (const name of ['pointerup','pointercancel','lostpointercapture']) s.listen(el, name, release);
    s.listen(el, 'keydown', e => {
      if (e.target !== el || !item.base || isDisabled(el)) return;
      const key = e.key;
      if (key === 'Escape' && drag) { release(); return; }
      const offset = {ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0]}[key];
      if (!offset && key !== 'Home') return;
      e.preventDefault();
      el.style.zIndex = String(++raised);
      const n = e.shiftKey ? 30 : 10;
      target(item, offset ? item.x + n * offset[0] : 0, offset ? item.y + n * offset[1] : 0);
    });
  }
  function refresh() {
    if (s.stopped || !root.clientWidth || !root.clientHeight) return;
    bounds = {x:0, y:0, width:root.clientWidth, height:root.clientHeight};
    const shapes = [];
    for (const item of items.values()) {
      const {el, id} = item;
      if (!visible(el)) { item.base = null; continue; }
      const width = el.offsetWidth, height = el.offsetHeight;
      // Measure untransformed anchors even mid-flight or during a resize.
      let x = width / 2, y = height / 2;
      for (let node = el; node && node !== root; node = node.offsetParent) {
        x += node.offsetLeft; y += node.offsetTop;
        if (node !== el) {x += node.clientLeft; y += node.clientTop;}
      }
      item.base = {x, y, width, height};
      const radius = parseFloat(s.win.getComputedStyle(el).borderTopLeftRadius) || 0;
      shapes.push({id, x:x + item.x, y:y + item.y, width, height, radius, rotation:item.tilt, group:3003});
    }
    world.sync(shapes); engine?.invalidate(); s.wake();
  }
  function target(item, x, y) {
    const a = item.base;
    if (!a) return;
    item.x = clamp(x, a.width / 2 - a.x, bounds.width - a.x - a.width / 2);
    item.y = clamp(y, a.height / 2 - a.y, bounds.height - a.y - a.height / 2);
    world.target(item.id, {x:a.x + item.x, y:a.y + item.y, rotation:item.tilt});
    s.wake();
  }
  function step(dt, still) {
    if (!bounds) return;
    still ||= reduced;
    const poses = world.step(dt, {bounds, dragging:drag?.item.id ?? null, reducedMotion:still});
    for (const p of poses) {
      const item = items.get(p.id);
      if (!item?.base) continue;
      position(item, engine, p.x - item.base.x, p.y - item.base.y);
      const angle = still ? 0 : p.rotation;
      if (Math.abs(item.angle - angle) < .00015 && angle !== 0 || angle === item.angle) continue;
      item.angle = angle;
      if (item.attached) engine.update(item.id, {rotation:angle});
      else item.el.style.rotate = angle.toFixed(5) + 'rad';
    }
    return world.active;
  }
  function flatten(item) {
    item.tilt = 0;
    item.el.style.removeProperty('--gf-shine-x');
    item.el.style.removeProperty('--gf-shine-y');
    world.target(item.id, {rotation:0}); s.wake();
  }
  function grab(item, e) {
    if (e.button || drag || !item.base || isDisabled(item.el)) return;
    const child = e.target.closest('button,input,textarea,select,a,[contenteditable]');
    if (child && child !== item.el) return;
    item.moved = false;
    const rect = root.getBoundingClientRect();
    drag = {item, id:e.pointerId, startX:e.clientX, startY:e.clientY,
      x:item.dx, y:item.dy, priorX:item.x, priorY:item.y,
      sx:root.offsetWidth / (rect.width || 1), sy:root.offsetHeight / (rect.height || 1)};
    item.el.style.zIndex = String(++raised);
    item.el.dataset.gfDragging = 'true';
    item.el.setPointerCapture?.(e.pointerId);
    item.el.focus({preventScroll:true});
    target(item, item.dx, item.dy);
  }
  function move(item, e) {
    if (!item.base || isDisabled(item.el) || drag && (drag.id !== e.pointerId || item !== drag.item)) return;
    const r = item.el.getBoundingClientRect();
    const u = clamp((e.clientX - r.left) / Math.max(1,r.width), 0, 1);
    const v = clamp((e.clientY - r.top) / Math.max(1,r.height), 0, 1);
    item.el.style.setProperty('--gf-shine-x', (100*u).toFixed(2) + '%');
    item.el.style.setProperty('--gf-shine-y', (100*v).toFixed(2) + '%');
    item.tilt = (u - .5) * .14 + (v - .5) * .035;
    if (drag) {
      item.moved ||= Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) >= 5;
      if (!item.moved) return;
      const x = drag.x + (e.clientX - drag.startX) * drag.sx, y = drag.y + (e.clientY - drag.startY) * drag.sy;
      item.tilt = clamp(item.tilt + (x-item.dx) * .002, -.12, .12);
      target(item, x, y);
    } else {
      world.target(item.id, {rotation:item.tilt}); s.wake();
    }
  }
  function release(e) {
    if (!drag || e && e.pointerId !== drag.id) return;
    const {item, id, priorX, priorY} = drag; drag = null;
    item.el.removeAttribute('data-gf-dragging');
    if (item.el.hasPointerCapture?.(id)) item.el.releasePointerCapture(id);
    if (!e || e.type !== 'pointerup') target(item, priorX, priorY);
    flatten(item);
  }
  function reset() {
    if (s.stopped) return;
    release();
    for (const item of items.values()) {
      item.x = item.y = 0;
      flatten(item);
      target(item, 0, 0);
    }
    refresh();
  }
  s.listen(s.win, 'blur', () => release());
  s.resize([root,...Array.from(items.values(), it => it.el)], refresh);
  refresh();
  return {world, reset, refresh, set(patch) {
      if (s.stopped) return;
      reduced = patch.reducedMotion ?? reduced;
      world.set(patch); s.wake();
    },
    destroy() { if (!s.stopped) {release(); s.destroy(); world.clear();} }};
}

/** Supplemental text only: never replace an accessible control name.
 * Absolute positioning stays inside the stage so the optical plane and the
 * tooltip follow the same coordinate system during window transforms. */
export function createGravityTooltip(root, {engine} = {}) {
  const s = scope(root, engine, step);
  const host = engine?.root.contains(root) ? engine.root : root;
  if (s.win.getComputedStyle(host).position === 'static') {
    s.style(host, 'position'); host.style.position = 'relative';
  }
  const tip = s.doc.createElement('div');
  tip.id = 'gf-tip-' + (++serial);
  tip.className = 'gf-gravity-tooltip';
  tip.setAttribute('role','tooltip');
  tip.hidden = true;
  host.append(tip);
  s.attach(tip, tip.id, {shape:'capsule'});
  const x = new Spring(), y = new Spring();
  let active = null, closeTimer = 0, settle = 0, lastX, lastY;
  function refresh() {
    if (!active || s.stopped) return;
    settle = s.win.performance.now() + 520;
    s.wake();
  }
  function step(dt, still) {
    if (!active) return;
    if (!root.contains(active) || !visible(active)) return hide();
    const a = active.getBoundingClientRect(), b = host.getBoundingClientRect();
    const sx = host.offsetWidth / Math.max(1,b.width), sy = host.offsetHeight / Math.max(1,b.height);
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const tx = (a.left + a.width / 2 - b.left) * sx - host.clientLeft - w / 2;
    const above = (a.top - b.top) * sy - host.clientTop - h - 9;
    const below = (a.bottom - b.top) * sy - host.clientTop + 9;
    const edge = Math.max(0, host.clientWidth - w - 4);
    const bottom = Math.max(0, host.clientHeight - h - 4);
    const left = clamp(tx, Math.min(4,edge), edge);
    const top = above >= 4 ? above : below;
    const yy = host === engine?.root ? clamp(top, 0, bottom) : top;
    const lx = px(drive(x, left, dt, still)), ty = px(drive(y, yy, dt, still));
    if (lastX !== lx || lastY !== ty) {
      tip.style.left = lastX = lx; tip.style.top = lastY = ty; engine?.invalidate();
    }
    return x.velocity !== 0 || y.velocity !== 0 || s.win.performance.now() < settle;
  }
  function unlink() {
    if (!active) return;
    const ids = (active.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== tip.id);
    if (ids.length) active.setAttribute('aria-describedby', ids.join(' '));
    else active.removeAttribute('aria-describedby');
  }
  const cancel = () => s.win.clearTimeout(closeTimer);
  function hide() {
    cancel(); unlink(); active = null; tip.hidden = true; engine?.invalidate();
  }
  function show(trigger) {
    if (s.stopped || !trigger || !root.contains(trigger) || !trigger.dataset.gfTooltip?.trim()) return;
    cancel();
    const first = !active;
    if (active !== trigger) {
      unlink(); active = trigger;
      const original = trigger.getAttribute('aria-describedby');
      trigger.setAttribute('aria-describedby', [original, tip.id].filter(Boolean).join(' '));
    }
    tip.textContent = trigger.dataset.gfTooltip;
    tip.hidden = false;
    if (first) {lastX = lastY = undefined; step(0, true);}
    refresh();
  }
  const triggerAt = node => node?.closest?.('[data-gf-tooltip]');
  function enter(e) {
    if (tip.contains(e.target)) return cancel();
    const trigger = triggerAt(e.target);
    if (trigger && trigger !== active) show(trigger);
    else if (trigger) cancel();
  }
  function leave(e) {
    if (!active || active.contains(e.relatedTarget) || tip.contains(e.relatedTarget)) return;
    if (e.type === 'pointerout' && active.matches(':focus-visible')) return;
    cancel(); closeTimer = s.win.setTimeout(hide, 125);
  }
  s.listen(root, 'pointerover', enter);
  s.listen(root, 'focusin', enter);
  s.listen(root, 'pointerout', leave);
  s.listen(root, 'focusout', leave);
  s.listen(root, 'pointermove', refresh, {passive:true});
  s.listen(tip, 'pointerenter', cancel);
  s.listen(tip, 'pointerleave', leave);
  s.listen(s.doc, 'keydown', e => { if (active && e.key === 'Escape') hide(); });
  s.listen(s.doc, 'pointerdown', e => { if (active && !active.contains(e.target) && !tip.contains(e.target)) hide(); });
  s.listen(s.win, 'blur', hide);
  s.listen(s.win, 'scroll', refresh, {capture:true, passive:true});
  s.resize([host, tip], refresh);
  return {show, hide, refresh, element:tip, destroy() {if (!s.stopped) {hide(); s.destroy(); tip.remove();}}};
}
