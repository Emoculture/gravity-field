import { Spring } from './physics.js';
import { requestFrame, cancelFrame } from './frame-clock.js';

// SVG / stage coordinates. Only the decorative outline is interpolated;
// callers own labels, semantic controls, focus management and hit testing.
const pair = (from, to) => Object.freeze([Object.freeze(from), Object.freeze(to)]);
export const MORPH_PAIRS = Object.freeze({
  buttonMenu: pair({x:92,y:84,width:136,height:52,radius:26}, {x:38,y:12,width:244,height:196,radius:26}),
  cardWindow: pair({x:24,y:70,width:148,height:106,radius:21}, {x:8,y:9,width:304,height:202,radius:18}),
  notificationPanel: pair({x:61,y:16,width:244,height:58,radius:24}, {x:15,y:12,width:290,height:196,radius:32})
});

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const countOf = n => Number.isFinite(n) ? clamp(Math.round(n), 8, 256) : 64;
const point = p => [p[0], p[1]];
const length = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
function bounds(points) {
  let x=Infinity, y=Infinity, right=-Infinity, bottom=-Infinity;
  for (const [px,py] of points) {
    x=Math.min(x,px); y=Math.min(y,py);
    right=Math.max(right,px); bottom=Math.max(bottom,py);
  }
  return {x,y,width:right-x,height:bottom-y};
}

function rectangle({x=0,y=0,width,height,radius=0}, count) {
  if (![x,y,width,height,radius].every(Number.isFinite) || width<=0 || height<=0) {
    throw new TypeError('Expected finite coordinates and positive width/height');
  }
  const r=clamp(radius,0,Math.min(width,height)/2);
  if (!r) return [[x,y],[x+width,y],[x+width,y+height],[x,y+height]];
  if (width===2*r && height===2*r) {
    // At low shader budgets, never approximate a circle by subdividing
    // chords of a lower-resolution polygon. Use every point on its arc.
    return Array.from({length:count},(_,i)=>{
      const t=2*Math.PI*i/count;
      return [x+r+r*Math.sin(t),y+r-r*Math.cos(t)];
    });
  }
  // A fixed angular budget preserves corner curvature even on long pills.
  const segments=Math.max(1,Math.floor(count/8),Math.min(3,Math.floor(count/4)-1)), points=[];
  for (let k=0;k<4;k++) {
    const cx=k===0||k===3 ? x+r : x+width-r;
    const cy=k<2 ? y+r : y+height-r;
    for (let j=0;j<=segments;j++) {
      const t=(k+2+j/segments)*Math.PI/2;
      const cos=Math.cos(t), sin=Math.sin(t);
      points.push([cx+r*(Math.abs(cos)<1e-14?0:cos),cy+r*(Math.abs(sin)<1e-14?0:sin)]);
    }
  }
  return points;
}

function clean(shape,count) {
  const input=Array.isArray(shape)?shape:rectangle(shape,count);
  const pts=[];
  for (const p of input) {
    if (!Number.isFinite(p?.[0]) || !Number.isFinite(p?.[1])) throw new TypeError('Expected finite [x,y] pairs');
    if (!pts.length || length(p,pts.at(-1))>1e-9) pts.push(point(p));
  }
  if (pts.length>1 && length(pts[0],pts.at(-1))<1e-9) pts.pop();
  let area=0;
  for(let i=1;i<pts.length-1;i++) {
    const [x,y]=pts[0], a=pts[i], b=pts[i+1];
    area+=(a[0]-x)*(b[1]-y)-(a[1]-y)*(b[0]-x);
  }
  if (!Number.isFinite(area) || Math.abs(area)<1e-12) throw new RangeError('Expected a non-degenerate closed outline');
  if (area<0) pts.reverse();
  // Canonical seam before sampling: the same path reversed or shifted must
  // produce identical samples, even if it has several equally long edges.
  let start=0;
  for(let i=1;i<pts.length;i++) if (pts[i][1]<pts[start][1] ||
      (pts[i][1]===pts[start][1] && pts[i][0]<pts[start][0])) start=i;
  return pts.slice(start).concat(pts.slice(0,start));
}

/** Sample one closed contour, with no duplicate seam. Keep every authored
 * corner if possible. Overspecified paths use perimeter sampling instead. */
export function resampleClosed(shape,count=64) {
  count=countOf(count);
  const pts=clean(shape,count), n=pts.length;
  if (n===count) return pts;
  const lengths=pts.map((p,i)=>length(p,pts[(i+1)%n]));
  const output=[];
  const interpolate=(i,t)=>{
    const a=pts[i], b=pts[(i+1)%n];
    output.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
  };
  if (n>count) {
    const interval=lengths.reduce((sum,x)=>sum+x,0)/count;
    let edge=0, start=0;
    for (let i=0;i<count;i++) {
      const d=i*interval;
      while(edge<n-1 && start+lengths[edge]<=d) start+=lengths[edge++];
      interpolate(edge,(d-start)/lengths[edge]);
    }
    const box=bounds(output);
    if (!box.width || !box.height) throw new RangeError('Increase samples for this outline');
    return output;
  }
  const splits=Array(n).fill(1);
  for (let spare=count-n;spare>0;spare--) {
    let pick=0;
    for(let i=1;i<n;i++) if (lengths[i]/splits[i]>lengths[pick]/splits[pick]) pick=i;
    splits[pick]++;
  }
  for(let i=0;i<n;i++) for(let j=0;j<splits[i];j++) interpolate(i,j/splits[i]);
  return output;
}

/** SVG path for a single closed contour. Geometry is never rounded in the solver. */
export function morphPath(points) {
  if (!points.length) return '';
  let d='M';
  for (const [x,y] of points) d+=Math.round(x*1000)/1000+','+Math.round(y*1000)/1000+' ';
  return d+'Z';
}

function encode(shape,count) {
  const points=resampleClosed(shape,count);
  const {x,y,width,height}=bounds(points);
  return {
    pose:[x+width/2,y+height/2,Math.log(width),Math.log(height)],
    outline:points.map(([u,v])=>[(u-x)/width-.5,(v-y)/height-.5])
  };
}

// Minimize travel in shape-local coordinates. Move only the incoming seam,
// never the particles that already carry momentum. No matching in frame loop.
function align(current, next) {
  let best=Infinity, start=0;
  for(let i=0;i<next.length;i++) {
    let cost=0;
    for (let j=0;j<next.length && cost<best;j++) {
      const p=next[(i+j)%next.length];
      cost+=(current[j][0].value-p[0])**2+(current[j][1].value-p[1])**2;
    }
    if (cost<best) { best=cost; start=i; }
  }
  return next.slice(start).concat(next.slice(0,start));
}

const springs=values=>values.map(v=>new Spring(v));
const unit=(x,fallback)=>Number.isFinite(x)?clamp(x,0,1):fallback;

/** Renderer-independent particle ring. Positions and velocities are stage
 * units and stage units/second; step() takes seconds, not nominal frames. */
export class MorphBody {
  constructor(initial,options={}) {
    this.samples=countOf(options.samples);
    this.elasticity=.5;
    this.viscosity=.47;
    this.reducedMotion=false;
    this.snap(initial);
    this.set(options);
  }
  get active() { return this._moving; }
  set(options={}) {
    this.elasticity=unit(options.elasticity,this.elasticity);
    this.viscosity=unit(options.viscosity,this.viscosity);
    if (typeof options.reducedMotion==='boolean') this.reducedMotion=options.reducedMotion;
    if (this.reducedMotion && this.active) this._settle();
    return this;
  }
  snap(shape) {
    const goal=encode(shape,this.samples);
    this._pose=springs(goal.pose);
    this._ring=goal.outline.map(springs);
    this._all=this._pose.concat(this._ring.flat());
    this._moving=false;
    return this;
  }
  to(shape) {
    const goal=encode(shape,this.samples), ring=align(this._ring,goal.outline);
    for(let i=0;i<4;i++) this._pose[i].target=goal.pose[i];
    for(let i=0;i<ring.length;i++) {
      this._ring[i][0].target=ring[i][0];
      this._ring[i][1].target=ring[i][1];
    }
    this._moving=this._all.some(s=>s.target!==s.value || s.velocity!==0);
    if (this.reducedMotion) this._settle();
    return this;
  }
  _settle() {
    for(const s of this._all) s.snap(s.target);
    this._moving=false;
  }
  step(dtSeconds) {
    if(this.active && Number.isFinite(dtSeconds) && dtSeconds>0) {
      // The centre leads the contour. Log extents stay positive during
      // interrupted expansions; shape damping bounds the risk of inversion.
      const dt=Math.min(.1,dtSeconds);
      let moving=false;
      for(let i=0;i<this._all.length;i++) {
        const s=this._all[i];
        if(s.value===s.target && !s.velocity) continue;
        if(i<2) s.step(dt,this.elasticity,this.viscosity);
        else s.step(dt,this.elasticity*.85,Math.max(.49,this.viscosity));
        moving ||= s.value!==s.target || s.velocity!==0;
      }
      this._moving=moving;
    }
    return this.snapshot();
  }
  snapshot() {
    const [x,y,w,h]=this._pose, width=Math.exp(w.value), height=Math.exp(h.value);
    const points=[],velocity=[];
    for (const [u,v] of this._ring) {
      points.push([x.value+width*u.value,y.value+height*v.value]);
      // Chain rule for position = centre + exp(logSpan) * localPoint.
      velocity.push([x.velocity+width*(u.velocity+u.value*w.velocity),
        y.velocity+height*(v.velocity+v.value*h.velocity)]);
    }
    return {points,velocity,path:morphPath(points),bounds:bounds(points),active:this.active};
  }
}

/** Opt-in driver: writes only the decorative SVG path's d attribute or sends
 * geometry to a callback. A manual clock (auto:false) needs no DOM. */
export function createMorph(target,initial,options={}) {
  const callback=typeof target==='function'?target:null;
  const path=callback?null:target;
  if(!callback && !path?.setAttribute) throw new TypeError('Expected an SVG path or frame callback');
  const previous=path?.getAttribute('d');
  const view=options.view ?? path?.ownerDocument?.defaultView ?? globalThis.window;
  const doc=view?.document, media=view?.matchMedia?.('(prefers-reduced-motion: reduce)');
  let reduced=!!options.reducedMotion, auto=options.auto!==false, disposed=false;
  const body=new MorphBody(initial,{...options,reducedMotion:reduced||!!media?.matches});
  let pending=0, last=null;
  function paint(frame) {
    if(!disposed) {
      path?.setAttribute('d',frame.path);
      callback?.(frame);
      options.onFrame?.(frame);
    }
    return frame;
  }
  function stop() {
    if(pending) cancelFrame(view,pending);
    pending=0; last=null;
  }
  function schedule() {
    if(disposed || !auto || !body.active || doc?.hidden || !view?.requestAnimationFrame) return stop();
    if(!pending) {
      last ??= view.performance.now();
      pending=requestFrame(view,tick);
    }
  }
  function tick(now) {
    pending=0;
    const dt=(now-last)/1000;
    last=now;
    paint(body.step(dt));
    schedule();
  }
  function preferences() {
    const wasMoving=body.active;
    body.set({reducedMotion:reduced||!!media?.matches});
    if(wasMoving && !body.active) paint(body.snapshot());
    schedule();
  }
  const controller={
    get active(){return !disposed && body.active;},
    to(shape){
      if(!disposed) {
        body.to(shape);
        if(!body.active) paint(body.snapshot());
        schedule();
      }
      return this;
    },
    snap(shape){
      if(!disposed) {body.snap(shape); stop(); paint(body.snapshot());}
      return this;
    },
    set(patch={}) {
      if(!disposed) {
        if(typeof patch.auto==='boolean') auto=patch.auto;
        if(typeof patch.reducedMotion==='boolean') reduced=patch.reducedMotion;
        body.set({elasticity:patch.elasticity,viscosity:patch.viscosity});
        preferences();
      }
      return this;
    },
    step(dtSeconds) {
      if(disposed) return this.snapshot();
      stop();
      const frame=paint(body.step(dtSeconds));
      schedule();
      return frame;
    },
    snapshot(){return {...body.snapshot(),active:this.active};},
    destroy(){
      if(disposed) return;
      disposed=true; stop();
      doc?.removeEventListener('visibilitychange',schedule);
      media?.removeEventListener('change',preferences);
      if(previous==null) path?.removeAttribute('d');
      else path.setAttribute('d',previous);
    }
  };
  paint(body.snapshot());
  doc?.addEventListener('visibilitychange',schedule);
  media?.addEventListener('change',preferences);
  return controller;
}
