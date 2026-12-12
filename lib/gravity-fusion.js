// CSS-pixel simulation for decorative liquid necks. DOM elements, labels,
// hit regions and the layout anchors used by MaterialPhysics are never inputs
// to the renderer through this module; only sampled optical shapes are.
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const number=(x,fallback)=>Number.isFinite(x)?x:fallback;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const cross=(ax,ay,bx,by)=>ax*by-ay*bx;

function usable(s) {
  return typeof s?.id==='string' && Number.isFinite(s.group) && s.group>=0 &&
    Number.isFinite(s.x) && Number.isFinite(s.y) &&
    Number.isFinite(s.width) && s.width>1 && Number.isFinite(s.height) && s.height>1;
}

function localCenter(s) {
  if(s.vertices?.length>=3) {
    // The local origin need not be inside an asymmetric polygon. The mean
    // of its vertices stays inside a nondegenerate convex polygon.
    let x=0,y=0;
    for(const [u,v] of s.vertices){x+=(u-.5)*s.width;y+=(v-.5)*s.height;}
    x/=s.vertices.length;y/=s.vertices.length;
    const c=Math.cos(s.rotation||0),q=Math.sin(s.rotation||0);
    return {x:s.x+c*x-q*y,y:s.y+q*x+c*y,lx:x,ly:y};
  }
  return {x:s.x,y:s.y,lx:0,ly:0};
}

function rim(shape,center,dx,dy) {
  const angle=number(shape.rotation,0),c=Math.cos(angle),s=Math.sin(angle);
  const x=dx*c+dy*s,y=-dx*s+dy*c;
  const w=shape.width*.5,h=shape.height*.5;
  if(shape.vertices?.length>=3) {
    let edge=Infinity;
    for(let i=0;i<shape.vertices.length;i++){
      const [a,b]=shape.vertices[i],[u,v]=shape.vertices[(i+1)%shape.vertices.length];
      const px=(a-.5)*shape.width-center.lx,py=(b-.5)*shape.height-center.ly;
      const ex=(u-a)*shape.width,ey=(v-b)*shape.height;
      const den=cross(x,y,ex,ey);
      if(Math.abs(den)<1e-8)continue;
      const forward=cross(px,py,ex,ey)/den,onSegment=cross(px,py,x,y)/den;
      if(forward>=0 && onSegment>=-1e-8 && onSegment<=1+1e-8)edge=Math.min(edge,forward);
    }
    if(Number.isFinite(edge))return edge;
  }
  const r=clamp(number(shape.radius,0),0,Math.min(w,h));
  const absX=Math.abs(x),absY=Math.abs(y);
  const extent=Math.min(absX>1e-8?w/absX:Infinity,absY>1e-8?h/absY:Infinity);
  if(!r)return extent;
  const ix=w-r,iy=h-r;
  const cx=extent*absX-ix,cy=extent*absY-iy;
  if(cx<=0||cy<=0)return extent;
  // Intersect the inward corner circle on the branch that exits the shape.
  const dot=absX*ix+absY*iy;
  return dot+Math.sqrt(Math.max(0,r*r-(absX*iy-absY*ix)**2));
}

/**
 * Optional optical fusion; one instance per stage. Pass outputs to the
 * renderer only, with the original shapes before bridges in the draw budget.
 */
export class GravityFusion {
  constructor(options={}) {
    this.pairs=new Map();
    this.contacts=new Map();
    this.reset();
    this.configure({enabled:false,tension:.55,reach:58,limit:8,...options});
  }
  configure(options={}) {
    if(Object.hasOwn(options,'tension'))this.tension=clamp(number(options.tension,.55),0,1);
    if(Object.hasOwn(options,'reach'))this.reach=clamp(number(options.reach,58),4,180);
    if(Object.hasOwn(options,'limit'))this.limit=clamp(Math.trunc(number(options.limit,8)),0,16);
    if(Object.hasOwn(options,'enabled'))this.enabled=options.enabled===true;
    if(!this.enabled)this.reset();
    return this;
  }
  reset() {this.pairs.clear();this.contacts.clear();this.collisions=[];this.active=false;this.time=0;}
  /**
   * Optics only. A negative group isolates a surface. Absent IDs/groups are
   * not eligible. capacity caps decorative shapes, never actual UI surfaces.
   */
  step(shapes,dtSeconds,{capacity=this.limit,motion=true,time}={}) {
    const cap=Math.min(this.limit,Math.trunc(number(capacity,this.limit)));
    this.collisions=[];
    if(!this.enabled||!motion){this.reset();return [];}
    const dt=clamp(number(dtSeconds,0),0,.125);
    this.time=Number.isFinite(time)?Math.max(this.time,time):this.time+dt;
    const reach=this.reach*(1-.37*this.tension);
    const bodies=new Map();
    const groups=new Map();
    for(const s of shapes) {
      if(!usable(s)||bodies.has(s.id))continue;
      const row={...localCenter(s),shape:s,id:s.id,group:s.group,bound:Math.hypot(s.width,s.height)*.5};
      bodies.set(s.id,row);
      if(!groups.has(row.group))groups.set(row.group,[]);
      groups.get(row.group).push(row);
    }
    const candidates=[],contacts=new Map();
    for(const rows of groups.values())for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
      const [a,b]=rows[i].id<rows[j].id?[rows[i],rows[j]]:[rows[j],rows[i]];
      const key=JSON.stringify([a.group,a.id,b.id]), prev=this.pairs.get(key);
      const contact=this.contacts.get(key);
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
      if(d<1e-5||(!prev&&d>a.bound+b.bound+reach))continue;
      const ux=dx/d,uy=dy/d;
      const ra=rim(a.shape,a,ux,uy),rb=rim(b.shape,b,-ux,-uy);
      const gap=d-ra-rb;
      // Contact is detected independently of spare GL shape capacity. Emit
      // once per approaching crossing; hysteresis rejects layout jitter.
      const lockUntil=contact?.lockUntil??0;
      const nextContact={armed:gap>3||(contact?.armed??false),lockUntil,gap};
      if(gap<=0&&contact?.gap>0&&contact.armed&&this.time>=lockUntil){
        // A new wake from idle has zero elapsed frame time. Estimate impact
        // speed from a nominal display interval instead of losing the event.
        const speed=(contact.gap-gap)/(dt||1/60);
        const center=(ra+(d-rb))*.5;
        if(speed>4&&this.collisions.length<6)this.collisions.push({
          x:a.x+ux*center,y:a.y+uy*center,strength:clamp(.17+speed/600,.17,1)
        });
        nextContact.armed=false;nextContact.lockUntil=this.time+.18;
      }
      contacts.set(key,nextContact);
      if(cap<=0)continue;
      // No new neck over already overlapping material, but preserve existing
      // state across contact; its thickness decays continuously.
      const growth=(1-smooth(gap/reach))*smooth((gap+12)/12);
      if(growth<=.001&&!prev)continue;
      const scale=Math.min(a.shape.width,a.shape.height,b.shape.width,b.shape.height);
      const maxNeck=clamp(scale*(.32-.115*this.tension),3,36);
      const goal=maxNeck*growth;
      const prior=prev?.width??0;
      const speed=(goal>prior?20:14)+(goal>prior?9:16)*this.tension;
      let width=prior+(goal-prior)*-Math.expm1(-speed*dt);
      if(Math.abs(width-goal)<.045)width=goal;
      if(width<=.045&&goal<=.045)continue;
      candidates.push({key,a,b,ux,uy,d,ra,rb,gap,width,goal,prev});
    }
    // Reserve room for existing necks as they relax. A fresh tie is
    // deterministic regardless of supplied DOM registration order.
    this.contacts=contacts;
    candidates.sort((a,b)=>Number(!!b.prev)-Number(!!a.prev)||b.goal-a.goal||
      (a.key<b.key?-1:a.key>b.key?1:0));
    const next=new Map(),output=[];
    this.active=false;
    for(const p of candidates.slice(0,Math.max(0,cap))){
      const {key,a,b,ux,uy,ra,rb,d,gap,width,goal}=p;
      next.set(key,{width});
      if(Math.abs(width-goal)>.045)this.active=true;
      if(width<=.045)continue;
      const center=(ra+(d-rb))*.5;
      const x=a.x+ux*center,y=a.y+uy*center;
      // The rounded ends reach just inside the original silhouettes.
      // During a fast separation the material pinches off rather than drawing
      // a stale full-strength bridge all the way across the screen.
      const extension=Math.min(width*.92,Math.min(ra,rb)*.7);
      const reachFade=1-smooth((gap-reach)/Math.max(3,reach*.34));
      if(reachFade<.01)continue;
      const thickness=width*reachFade;
      const length=Math.max(thickness,Math.max(0,gap)+2*extension);
      output.push({x,y,width:length,height:thickness,radius:thickness*.5,
        rotation:Math.atan2(uy,ux),group:a.group});
    }
    this.pairs=next;
    return output;
  }
}
