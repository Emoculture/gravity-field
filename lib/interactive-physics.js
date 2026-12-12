/**
 * A renderer-free coupled spring world. Anchors are supplied by the caller,
 * never fed back from animated poses. No DOM reads, clocks or global state.
 */
import { Spring } from './physics.js';

const axes = ['x', 'y', 'width', 'height', 'radius', 'rotation'];
const defaults = { mass:1, attraction:.48, repulsion:.44, elasticity:.65,
  viscosity:.55, inertia:.58, bounds:null, dragging:null, reducedMotion:false };
const clamp = (n, low, high) => Math.min(high, Math.max(low,n));
const finite = (n, fallback=0) => Number.isFinite(n) ? n : fallback;
const massOf = n => clamp(finite(n,1), .1, 20);
const wrap = delta => Math.atan2(Math.sin(delta),Math.cos(delta));

function configure(current, patch) {
  const next = {...current,...patch};
  for (const key of ['attraction','repulsion','elasticity','viscosity','inertia']) {
    next[key] = clamp(finite(next[key], defaults[key]),0,1);
  }
  const b = next.bounds;
  next.bounds = b && Number.isFinite(b.width) && Number.isFinite(b.height)
    ? {x:finite(b.x),y:finite(b.y),width:Math.max(0,b.width),height:Math.max(0,b.height)}
    : null;
  next.mass = massOf(next.mass);
  next.dragging = typeof next.dragging === 'string' ? next.dragging : null;
  next.reducedMotion = Boolean(next.reducedMotion);
  return next;
}

function shape(raw) {
  if (!raw || typeof raw.id !== 'string' || !raw.id.length) throw new TypeError('Expected a non-empty motion id');
  const width = Math.max(0,finite(raw.width)), height = Math.max(0,finite(raw.height));
  return {id:raw.id,x:finite(raw.x),y:finite(raw.y),width,height,
    radius:clamp(finite(raw.radius),0,Math.min(width,height)/2),rotation:finite(raw.rotation),
    mass:raw.mass == null ? undefined : massOf(raw.mass),group:raw.group ?? 0,pinned:Boolean(raw.pinned)};
}

// Rotated, rounded envelope for both box constraints and approximate proximity.
// This is soft UI repulsion, not an impenetrable rigid-body collision solver.
function envelope(s) {
  const c=Math.abs(Math.cos(s.rotation)), d=Math.abs(Math.sin(s.rotation));
  const a=s.width/2-s.radius, b=s.height/2-s.radius;
  return {...s,rx:a*c+b*d+s.radius,ry:b*c+a*d+s.radius,
    scale:clamp(Math.min(s.width,s.height)*.5,6,96)};
}
function bound(x,start,extent,radius) {
  return extent < 2*radius ? start+extent/2 : clamp(x,start+radius,start+extent-radius);
}
function confined(p,b) {
  if (b) {
    p.x=bound(p.x,b.x,b.width,p.rx);
    p.y=bound(p.y,b.y,b.height,p.ry);
  }
  return p;
}
function fade(t) {
  t=clamp(t,0,1);
  return 1-t*t*(3-2*t);
}

// Radius-corrected box SDF. Contact distance is measured edge to edge, so a
// wide dock does not attract every item above and below its entire diameter.
function pair(a,b) {
  if (a.group !== b.group || a.group === -1 || !a.width || !b.width || !a.height || !b.height) return null;
  const dx=b.x-a.x,dy=b.y-a.y,scale=Math.min(a.scale,b.scale);
  const reach=28+1.6*scale;
  const px=Math.abs(dx)-a.rx-b.rx,py=Math.abs(dy)-a.ry-b.ry;
  if (px>=reach || py>=reach) return null;
  const r=a.radius+b.radius;
  const gap=Math.min(Math.max(px,py)+r,0)+Math.hypot(Math.max(0,px+r),Math.max(0,py+r))-r;
  if(gap>=reach)return null;
  const length=Math.hypot(dx,dy);
  // A coincident pair separates deterministically, even after reordering.
  const nx=length>1e-6?dx/length:a.id<b.id?1:-1;
  const ny=length>1e-6?dy/length:0;
  return {nx,ny,gap,scale,gain:fade(gap/reach),length};
}

function state(goal) {
  const springs={};
  for(const key of axes)springs[key]=new Spring(goal[key]);
  return {goal,springs};
}
function sample(item,settings) {
  const s=item.springs, g=item.goal;
  const width=Math.max(Math.min(g.width,1),s.width.value);
  const height=Math.max(Math.min(g.height,1),s.height.value);
  return {...g,x:s.x.value,y:s.y.value,width,height,
    rotation:s.rotation.value,radius:clamp(s.radius.value,0,Math.min(width,height)/2),
    vx:s.x.velocity,vy:s.y.velocity,mass:g.mass??settings.mass};
}

// Geometry-independent neighbour targets give the springs a fixed resting
// point. Using animated positions here would create self-excited magnets.
function equilibria(items,config) {
  const poses=items.map(({goal})=>confined(envelope(goal),config.bounds));
  const delta=items.map(()=>({x:0,y:0,weight:0}));
  if (!config.attraction && !config.repulsion) return poses;
  for(let i=0;i<poses.length;i++)for(let j=i+1;j<poses.length;j++){
    const p=pair(poses[i],poses[j]);
    if(!p)continue;
    const pull=config.attraction*Math.min(.31*p.scale,.24*p.length)*p.gain;
    const push=config.repulsion*p.scale*.53*fade((p.gap+.15*p.scale)/(.85*p.scale));
    const force=pull-push;
    delta[i].x+=force*p.nx; delta[i].y+=force*p.ny;
    delta[j].x-=force*p.nx; delta[j].y-=force*p.ny;
    delta[i].weight+=p.gain; delta[j].weight+=p.gain;
  }
  for(let i=0;i<poses.length;i++){
    const p=poses[i],d=delta[i];
    if(p.pinned || p.id===config.dragging)continue;
    const scale=1/Math.max(1,d.weight);
    p.x+=d.x*scale; p.y+=d.y*scale;
    confined(p,config.bounds);
  }
  return poses;
}

// Mix velocities in the currently visible neighbourhood. Transfers are
// accumulated before applying any, conserving momentum for free bodies.
// Normalising by the larger weighted degree keeps dense groups dissipative.
function exchange(items,config,dt) {
  if(items.length<2 || !dt)return;
  const poses=items.map(item=>envelope(sample(item,config)));
  const free=p=>!p.pinned && p.id!==config.dragging;
  const edges=[],delta=poses.map(()=>({x:0,y:0,weight:0}));
  for(let i=0;i<poses.length;i++)for(let j=i+1;j<poses.length;j++){
    const p=pair(poses[i],poses[j]);
    if(!p)continue;
    delta[i].weight+=p.gain;delta[j].weight+=p.gain;
    edges.push({i,j,gain:p.gain});
  }
  const exchangeRate=1-Math.exp(-(1.5+5*config.viscosity)*dt);
  for(const {i,j,gain} of edges) {
    const a=poses[i],b=poses[j],u=delta[i],v=delta[j];
    const inverseA=free(a)?1/a.mass:0,inverseB=free(b)?1/b.mass:0;
    if(!inverseA && !inverseB)continue;
    const k=exchangeRate*gain/Math.max(1,u.weight,v.weight)/(inverseA+inverseB);
    const dx=(b.vx-a.vx)*k,dy=(b.vy-a.vy)*k;
    u.x+=dx*inverseA;u.y+=dy*inverseA;
    v.x-=dx*inverseB;v.y-=dy*inverseB;
  }
  items.forEach(({springs},i)=>{
    springs.x.velocity+=delta[i].x;springs.y.velocity+=delta[i].y;
  });
}

// Convert physical velocity to spring-local time and back. The analytical
// 0.1 integrator remains stable for both heavy panels and very light thumbs.
function advance(s,target,dt,scale,elasticity,viscosity,epsilon=.008) {
  s.target=target;
  if(s.value===target && !s.velocity)return false;
  s.velocity*=scale;
  s.step(dt/scale,elasticity,viscosity);
  s.velocity/=scale;
  if(Math.abs(s.value-target)<epsilon && Math.abs(s.velocity)<epsilon*10) {
    s.snap(target);
    return false;
  }
  return true;
}

export class MotionWorld {
  #items=new Map();
  #config;
  #active=false;

  constructor(options={}) { this.#config=configure(defaults,options); }
  get active() { return this.#active; }
  get settings() { return {...this.#config,bounds:this.#config.bounds && {...this.#config.bounds}}; }

  set(patch) {
    const before=this.#config,next=configure(before,patch);
    const changed=Object.keys(defaults).some(k=>k!=='bounds' && next[k]!==before[k]) ||
      ['x','y','width','height'].some(k=>next.bounds?.[k]!==before.bounds?.[k]);
    this.#config=next;
    if(changed&&this.#items.size)this.#active=true;
  }

  sync(shapes) {
    const goals=new Map();
    for(const raw of shapes) {
      const g=shape(raw);
      if(goals.has(g.id))throw new TypeError('Duplicate motion id: '+g.id);
      goals.set(g.id,g);
    }
    const next=new Map();
    for(const [id,g] of goals) {
      const item=this.#items.get(id);
      if(!item||Object.keys(g).some(k=>item.goal[k]!==g[k]))this.#active=true;
      if(item)item.goal=g;
      next.set(id,item??state(g));
    }
    if(this.#items.size!==next.size)this.#active=next.size>0;
    this.#items=next;
    if(!next.has(this.#config.dragging))this.#config.dragging=null;
  }

  target(id,patch) {
    const item=this.#items.get(id);
    if(!item)return false;
    const g=shape({...item.goal,...patch,id});
    if(Object.keys(g).some(k=>item.goal[k]!==g[k]))this.#active=true;
    item.goal=g;
    return true;
  }

  kick(id,vx,vy) {
    const config=this.#config,origin=this.#items.get(id);
    if(!origin || config.reducedMotion || origin.goal.pinned || id===config.dragging ||
       !Number.isFinite(vx) || !Number.isFinite(vy) || !(vx || vy))return false;
    const source=envelope(sample(origin,config)), neighbours=[];
    let sum=0;
    for(const item of this.#items.values()){
      if(item===origin || item.goal.pinned || item.goal.id===config.dragging)continue;
      const p=pair(source,envelope(sample(item,config)));
      if(p){neighbours.push({item,gain:p.gain});sum+=p.gain;}
    }
    const shared=.48*sum/(1+sum);
    const impulse=Math.min(1,6000/Math.hypot(vx,vy));
    function apply(item,weight) {
      const scale=impulse*weight/(item.goal.mass??config.mass);
      item.springs.x.velocity+=vx*scale;
      item.springs.y.velocity+=vy*scale;
    }
    apply(origin,1-shared);
    for(const {item,gain} of neighbours)apply(item,shared*gain/sum);
    this.#active=true;
    return true;
  }

  step(dtSeconds,options) {
    if(options)this.set(options);
    if(!this.#active)return this.snapshot();
    const settings=this.#config,items=[...this.#items.values()];
    const {dragging,elasticity,viscosity,inertia,bounds,reducedMotion}=settings;
    const dt=clamp(finite(dtSeconds),0,.125);
    const goals=reducedMotion?items.map(({goal})=>confined(envelope(goal),bounds)):equilibria(items,settings);
    // Direct manipulation is sampled once per presentation frame. A drag
    // release inherits filtered physical velocity, never a new animation.
    let held=false;
    for(let i=0;i<items.length;i++){
      const {springs:s,goal:g}=items[i];
      if(reducedMotion || g.pinned) {
        for(const k of axes)s[k].snap(goals[i][k]);
      }else if(g.id===dragging) {
        for(const k of ['x','y']){
          const speed=dt?clamp((goals[i][k]-s[k].value)/dt,-2400,2400):0;
          const velocity=s[k].velocity+(speed*inertia-s[k].velocity)*(1-Math.exp(-26*dt));
          s[k].snap(goals[i][k]);
          if(Math.abs(velocity)>.08){s[k].velocity=velocity;held=true;}
        }
      }
    }
    if(reducedMotion){this.#active=false;return this.snapshot();}
    const count=Math.max(1,Math.ceil(dt*120-1e-9)),h=dt/count;
    const damping=clamp(viscosity+(.58-inertia)*.23,0,1);
    for(let pass=0;pass<count;pass++) {
      let moving=held;
      exchange(items,settings,h);
      for(let i=0;i<items.length;i++) {
        const {springs:s,goal:g}=items[i];
        if(g.pinned)continue;
        const goal=goals[i],scale=Math.sqrt((g.mass??settings.mass)*(.65+.6*inertia));
        for(const k of axes) {
          if(g.id===dragging && (k==='x'||k==='y'))continue;
          const angle=k==='rotation';
          const target=angle?s[k].value+wrap(goal[k]-s[k].value):goal[k];
          if(advance(s[k],target,h,scale,elasticity,damping,angle?.00005:.008))moving=true;
        }
        if(bounds) {
          const p=confined(envelope(sample(items[i],settings)),bounds);
          for(const k of ['x','y'])if(p[k]!==s[k].value) {
            // Moving bounds can temporarily keep a target out of reach.
            s[k].snap(p[k]);
          }
        }
      }
      this.#active=moving;
      if(!moving)break;
    }
    return this.snapshot();
  }

  snapshot() { return Array.from(this.#items.values(),item=>sample(item,this.#config)); }
  clear() { this.#items.clear();this.#active=false;this.#config.dragging=null; }
}

export function createMotionWorld(options) { return new MotionWorld(options); }
