/** Demand-driven, bounded particles. The host supplies time and numeric audio features. */
export const PARTICLE_LIMIT = 48;
const clamp=(v,l,h,d=l)=>Number.isFinite(v)?Math.min(h,Math.max(l,v)):d;
const defaults={enabled:false,density:.55,size:3,speed:45,glow:.55,adaptive:true};
const caps={ultra:48,balanced:32,eco:12,static:0};
const frameId=s=>s.id;
const valid=s=>s&&!s.fxParticleIgnore&&s.id!=null&&s.width>1&&s.height>1&&Number.isFinite(s.x+s.y+s.width+s.height);
const local=(s,x,y)=>{
  const t=s.rotation||0,c=Math.cos(t),n=Math.sin(t),a=x-s.x,b=y-s.y;
  return [(a*c+b*n)/s.width,(-a*n+b*c)/s.height];
};
const global=(s,u,v)=>{
  const t=s.rotation||0,c=Math.cos(t),n=Math.sin(t),a=u*s.width,b=v*s.height;
  return [s.x+a*c-b*n,s.y+a*n+b*c];
};
export function particleBudget(quality,density=1,adaptive=true){
  return Math.round((quality==='static'?0:adaptive?(caps[quality]??32):PARTICLE_LIMIT)*clamp(density,0,1));
}
export class ParticleField {
  constructor(options=false){
    this.options={...defaults};this.cells=[];this.pending=[];this.output=[];this.previous=new Map();
    this.clock=0;this.nextMotion=0;this.nextAudio=0;this.lastPeak=0;this.seed=712983;
    this.configure(options);
  }
  configure(options){
    if(options===false){this.options.enabled=false;this.clear();return;}
    const o={...this.options,...options,enabled:options?.enabled!==false};
    this.options={enabled:o.enabled,density:clamp(o.density,0,1,.55),size:clamp(o.size,.8,11,3),
      speed:clamp(o.speed,0,160,45),glow:clamp(o.glow,0,1,.55),adaptive:o.adaptive!==false};
    if(!this.options.enabled||!this.options.density)this.clear();
  }
  get awake(){return this.options.enabled&&!!(this.cells.length||this.pending.length);}
  clear(){this.cells.length=this.pending.length=this.output.length=0;this.previous.clear();
    this.clock=this.nextMotion=this.nextAudio=this.lastPeak=0;}
  burst(x,y,strength=1){
    if(!this.options.enabled||!this.options.density||!Number.isFinite(x+y))return false;
    const power=clamp(strength,0,1,1);
    if(!power)return false;
    if(this.pending.length===8)this.pending.shift();
    this.pending.push({x,y,power});return true;
  }
  random(){this.seed^=this.seed<<13;this.seed^=this.seed>>>17;this.seed^=this.seed<<5;return (this.seed>>>0)/4294967296;}
  spawn(s,u,v,power,budget){
    const count=Math.max(1,Math.round((1+7*power)*this.options.density));
    for(let i=0;i<count;i++){
      if(this.cells.length>=budget)this.cells.shift();
      const direction=this.random()*Math.PI*2;
      const speed=(.38+.62*this.random())*this.options.speed*(.52+.48*power);
      this.cells.push({shapeId:frameId(s),u:clamp(u+(this.random()-.5)*.064,-.36,.36),
        v:clamp(v+(this.random()-.5)*.064,-.36,.36),vx:Math.cos(direction)*speed,vy:Math.sin(direction)*speed,
        age:0,maxAge:.43+this.random()*.55,scale:.66+this.random()*.78,alpha:.4+.45*power});
    }
  }
  step(dt,{shapes=[],quality='balanced',audio}={}){
    const {enabled,density,adaptive,size,glow}=this.options;
    const budget=enabled?particleBudget(quality,density,adaptive):0;
    this.output.length=0;
    if(!budget){this.clear();return this.output;}
    dt=clamp(dt,0,.1);this.clock+=dt;
    const current=new Map();
    let moving=null,bestSpeed=0;
    for(const s of shapes.slice(0,32)){
      if(!valid(s))continue;
      current.set(frameId(s),s);
      const old=this.previous.get(frameId(s));
      if(old&&dt>0){
        const motion=Math.hypot(s.x-old.x,s.y-old.y)+.4*(Math.abs(s.width-old.width)+Math.abs(s.height-old.height));
        const speed=motion/dt;
        if(speed>Math.max(28,bestSpeed)){bestSpeed=speed;moving=s;}
      }
      this.previous.set(frameId(s),{x:s.x,y:s.y,width:s.width,height:s.height});
    }
    for(const id of this.previous.keys())if(!current.has(id))this.previous.delete(id);
    for(const hit of this.pending){
      let best=null, nearest=Infinity, uv;
      for(const s of current.values()){
        const next=local(s,hit.x,hit.y), distance=Math.hypot(next[0],next[1]);
        if(Math.max(Math.abs(next[0]),Math.abs(next[1]))<=.63&&distance<nearest){best=s;nearest=distance;uv=next;}
      }
      if(best)this.spawn(best,...uv,hit.power,budget);
    }
    this.pending.length=0;
    if(moving&&this.clock>=this.nextMotion){
      this.spawn(moving,0,0,clamp(bestSpeed/340,.17,1),budget);this.nextMotion=this.clock+.10;
    }
    const peak=clamp(Math.max(audio?.amplitude??0,audio?.peak??0,audio?.bass??0),0,1);
    if(peak>.36&&peak>this.lastPeak+.13&&this.clock>=this.nextAudio){
      const shape=moving??current.values().next().value;
      if(shape){this.spawn(shape,0,0,peak,budget);this.nextAudio=this.clock+.18;}
    }
    this.lastPeak=peak;
    if(this.cells.length>budget)this.cells.splice(0,this.cells.length-budget);
    const drag=Math.exp(-1.6*dt);
    for(let i=this.cells.length-1;i>=0;i--){
      const c=this.cells[i],s=current.get(c.shapeId);
      c.age+=dt;
      if(!s||c.age>=c.maxAge){this.cells.splice(i,1);continue;}
      c.vx*=drag;c.vy*=drag;
      c.u+=c.vx*dt/s.width;c.v+=c.vy*dt/s.height;
      if(Math.abs(c.u)>.43){c.u=clamp(c.u,-.43,.43);c.vx*=-.64;}
      if(Math.abs(c.v)>.43){c.v=clamp(c.v,-.43,.43);c.vy*=-.64;}
      const [x,y]=global(s,c.u,c.v), progress=c.age/c.maxAge;
      this.output.push({shapeId:c.shapeId,x,y,size:size*c.scale*(1-.35*progress),
        alpha:c.alpha*Math.min(1,.24+c.age*24)*(1-progress)**1.5,glow});
    }
    return this.output;
  }
}
