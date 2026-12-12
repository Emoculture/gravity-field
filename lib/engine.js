import { MaterialRenderer } from './material-renderer.js';
import { MaterialPhysics } from './material-physics.js';
import { MATERIALS,QUALITIES,materialAt,blendMaterial } from './materials.js';
import { requestFrame, cancelFrame } from './frame-clock.js';
import { ParticleField } from './gravity-particles.js';
import { GravityFrameMeter } from './gravity-telemetry.js';
import { GravityFusion } from './gravity-fusion.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
let nextId=0;
const cap=(n,lo,hi,base=lo)=>Number.isFinite(n)?clamp(n,lo,hi):base;
const copyKeys=(source,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(source,k)).map(k=>[k,source[k]]));
const saveStyle=(el,keys)=>Object.fromEntries(keys.map(k=>[k,el.style[k]]));
const restoreStyle=(el,styles)=>{for(const key of Object.keys(styles)) el.style[key]=styles[key];};

// Keep the source texture fixed. Only the optical pass walks this ladder;
// changing the source too would force an upload and mip rebuild at each step.
const SCALES=[1,.88,.76,.64,.52];
const SAMPLE_COUNT=60;

function paintField(canvas,w,h,theme,source) {
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)return;
  ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  const light=theme==='light';
  ctx.fillStyle=light?'#eee5d9':'#161917';ctx.fillRect(0,0,w,h);
  if(source) {
    try {ctx.drawImage(source,0,0,w,h);return;} catch {}
  }
  const short=Math.max(1,Math.min(w,h));
  const mist=(x,y,r,a)=>{
    const g=ctx.createRadialGradient(x*w,y*h,0,x*w,y*h,r);
    g.addColorStop(0,a);g.addColorStop(1,a.slice(0,7)+'00');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  };
  mist(.14,.08,short*1.1,light?'#c8805d66':'#8c503c64');
  mist(.86,.64,short*1.15,light?'#9daa7a62':'#6a764f62');
  const g=ctx.createLinearGradient(0,0,w,0);
  const colors=light?['#aa674200','#a8613d99','#7867598a','#566d40a8','#68774b00']:['#f5b69100','#eda783b8','#d4c3a484','#c9dda5b4','#91a86d00'];
  colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
  ctx.strokeStyle=g;
  const count=51;
  for(let i=0;i<count;i++){
    const f=(i-(count-1)*.5)/(count-1);
    ctx.globalAlpha=.50-.46*Math.abs(f);
    ctx.lineWidth=i%8===0?.85:.46;
    ctx.beginPath();
    for(let x=0;x<=w+3;x+=Math.max(3,w/260)){
      const u=x/w;
      const waist=Math.exp(-((u-.55)**2)*14);
      const y=h*(.42+.18*Math.sin(u*6.7+.3)+f*(1.08-.78*waist)+.055*Math.cos(u*14+f*10));
      x===0?ctx.moveTo(x,y):ctx.lineTo(x,y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha=1;
  ctx.fillStyle=light?'#74594942':'#efdbc441';
  for(let x=12;x<w;x+=23)for(let y=10;y<h;y+=23)ctx.fillRect(x,y,1,1);
}

/** Shared canvas and scheduler for an opt-in collection of native DOM controls.
 * All coordinates are CSS pixels from the top left of root. Engine owns the
 * generated layers and translation/scale on attached elements until disposed.
 */
export class MaterialEngine {
  constructor({root,canvas,backdrop=null,material='glass',quality='auto',theme='dark',physics={},opticalPhysics,fusion,particles,onStats}={}) {
    if(!root?.ownerDocument)throw new TypeError('Gravity Field requires a stage root');
    this.root=root;this.doc=root.ownerDocument;this.win=this.doc.defaultView;this.onStats=onStats;
    this.material=Object.hasOwn(MATERIALS,material)?material:'glass';
    this.requestedQuality=quality==='auto'||Object.hasOwn(QUALITIES,quality)?quality:'auto';
    this.theme=theme==='light'?'light':'dark';
    this.physicsOverrides=copyKeys(physics,['attraction','viscosity','elasticity']);this.opticsOverrides={};
    this.current=this.target=materialAt(this.material,this.physicsOverrides);this.from=this.current;this.blendAge=1;
    this.mass=cap(physics.mass,.25,4,1);
    this.opticalPhysics=copyKeys(opticalPhysics??{},['depth','light','ripple']);
    this.fusionScoped=fusion!==undefined;
    this.fusion=new GravityFusion(fusion ? {enabled:true,...fusion}:undefined);
    this.bridges=[];
    this.hostAudio=null;
    this.particles=particles?new ParticleField(particles):null;
    this.invalidateEffects=true;
    this.backdrop=backdrop;this.backdropRevision=0;this.paintedKey='';
    this.entries=new Map();this.sim=new MaterialPhysics(this.current);this.waves=[];this.pressed=null;this.drag=null;this.pointer=null;
    this.strength=0;this.lastAudioPulse=-Infinity;this.frameId=0;this.prev=null;this.nextDue=0;
    this.layoutDirty=true;this.measure=new Set();this.geometryDirty=false;
    this.visible=true;this.destroyed=false;this.pendingMove=null;
    this.frames=0;this.lastStats=0;this.frameMeter=new GravityFrameMeter();
    this.listeners=new Map();
    this.frameSamples=new Float64Array(SAMPLE_COUNT);
    this._resetPolicy();
    this.motion=this.win.matchMedia('(prefers-reduced-motion: reduce)');
    this.rootStyle=saveStyle(root,['position','isolation']);
    if(this.win.getComputedStyle(root).position==='static')root.style.position='relative';
    root.style.isolation='isolate';
    this.rootData=[root.getAttribute('data-gf-renderer'),root.getAttribute('data-gf-quality')];
    this.ownCanvas=!canvas;this.canvas=canvas||this.doc.createElement('canvas');
    this.canvasStyle=this.canvas.getAttribute('style');this.canvasAria=this.canvas.getAttribute('aria-hidden');
    this.substrate=this.doc.createElement('canvas');
    for(const [el,z] of [[this.substrate,0],[this.canvas,1]]){
      el.setAttribute('aria-hidden','true');Object.assign(el.style,{position:'absolute',inset:'0',width:'100%',height:'100%',display:'block',pointerEvents:'none',zIndex:String(z)});
    }
    root.prepend(this.substrate);
    if(this.ownCanvas)root.insertBefore(this.canvas,this.substrate.nextSibling);
    this.renderer=new MaterialRenderer(this.canvas,{onInvalidate:()=>this._wake()});
    this._frame=this._frame.bind(this);
    this._motion=()=>{this.sim.clear();this.pointer=this.pendingMove=null;this.waves.length=0;this.fusion.reset();this.particles?.clear();this.bridges=[];this.invalidateEffects=true;this._resetPolicy();this.invalidate();};
    this.motion.addEventListener('change',this._motion);
    this._document=()=>{if(this.doc.hidden){this._stop();this.strength=0;this.hostAudio=null;this.waves.length=0;this.fusion.reset();this.particles?.clear();this.bridges=[];this.invalidateEffects=true;}else this.invalidate();};
    this.doc.addEventListener('visibilitychange',this._document);
    this._scroll=e=>{
      // Scrolling an unrelated list does not change any stage coordinates.
      if(e.type==='scroll'&&e.target!==this.doc&&e.target!==this.win&&e.target!==root){
        if(root.contains(e.target)){this.invalidate(e.target);return;}
        if(!e.target.contains?.(root))return;
      }
      this.invalidate();
    };
    this.win.addEventListener('scroll',this._scroll,{capture:true,passive:true});
    this._move=e=>this._movePointer(e);
    this._leave=()=>{if(!this.drag){this.pointer=this.pendingMove=null;this._wake();}};
    this._up=e=>this._release(e);
    root.addEventListener('pointermove',this._move,{passive:true});
    root.addEventListener('pointerleave',this._leave);
    this.win.addEventListener('pointerup',this._up);
    this.win.addEventListener('pointercancel',this._up);
    this.resize=this.win.ResizeObserver?new this.win.ResizeObserver(()=>this.invalidate()):null;
    this.resize?.observe(root);
    this.win.addEventListener('resize',this._scroll,{passive:true});
    this.intersection=this.win.IntersectionObserver?new this.win.IntersectionObserver(records=>{
      this.visible=records.at(-1)?.isIntersecting??true;
      if(this.visible)this.invalidate();else this._stop();
    }):null;
    this.intersection?.observe(root);
    this.stats={fps:0,frameMs:0,p95Ms:0,cpuMs:0,resolutionScale:1,renderer:'static',mode:'static',quality:this._quality(),requestedQuality:this.requestedQuality,visible:0,frames:0,active:false,rendererStats:null};
    this.invalidate();
  }
  subscribe(listener,{everyFrame=false}={}) {
    if(this.destroyed||typeof listener!=='function')return ()=>{};
    this.listeners.set(listener,!!everyFrame);
    return ()=>this.listeners.delete(listener);
  }
  _quality() { return this.motion.matches?'static':this.requestedQuality==='auto'?this.auto:this.requestedQuality; }
  _wake() {if(!this.frameId&&!this.destroyed&&this.visible&&!this.doc.hidden)this.frameId=requestFrame(this.win,this._frame,20);}
  _stop() {
    if(this.frameId)cancelFrame(this.win,this.frameId);
    this.frameId=0;this.prev=null;this.pendingMove=null;
  }
  invalidate(subtree) {
    if(this.destroyed)return;
    if(!subtree||subtree===this.root)this.layoutDirty=true;
    else if(!this.layoutDirty){
      for(const entry of this.entries.values()){
        if(subtree===entry.el||subtree.contains?.(entry.el))this.measure.add(entry);
      }
      if(!this.measure.size)return;
    }
    this._wake();
  }
  setBackdrop(source=null,revision=this.backdropRevision+1) {
    if(this.backdrop!==source||this.backdropRevision!==revision)this.paintedKey='';
    this.backdrop=source;this.backdropRevision=revision;this._wake();
  }
  setTheme(theme) {this.theme=theme==='light'?'light':'dark';this._wake();}
  setQuality(quality) {
    if(quality!=='auto'&&!Object.hasOwn(QUALITIES,quality))return;
    if(this.requestedQuality===quality)return;
    this.requestedQuality=quality;this._resetPolicy();
    if(quality==='static'){this.waves.length=0;this.sim.clear();}
    this.invalidate();
  }
  _target() {
    this.from=this.current;this.target=materialAt(this.material,{...this.physicsOverrides,...this.opticsOverrides});this.blendAge=0;this._wake();
  }
  setMaterial(id) {if(Object.hasOwn(MATERIALS,id)){this.material=id;this.physicsOverrides={};this.opticsOverrides={};this._target();}}
  setPhysics(options={}) {if(Object.hasOwn(options,'mass'))this.mass=cap(options.mass,.25,4,1);Object.assign(this.physicsOverrides,copyKeys(options,['attraction','viscosity','elasticity']));this._target();}
  setOptics(options={}) {Object.assign(this.opticsOverrides,copyKeys(options,['refraction','dispersion','roughness','metallic','merge','opacity','tint']));this._target();}
  /** Opt-in rendering policy; undefined restores the legacy behavior per effect. */
  setOpticalPhysics(options={}) {
    Object.assign(this.opticalPhysics,copyKeys(options,['depth','light','ripple']));
    if(this.opticalPhysics.ripple===false)this.waves.length=0;
    this._wake();
  }
  setFusion(options) {
    const before=this.fusion.enabled, scoped=this.fusionScoped;
    this.fusionScoped=true;
    this.fusion.configure(options ? {enabled:true,...options}:{enabled:false});
    this.invalidateEffects=true;
    if(!scoped||before!==this.fusion.enabled)this.invalidate();else this._wake();
  }
  /** Accept numbers only, never a MediaStream or audio samples. */
  setAudioFeatures(features,{sensitivity=1}={}) {
    if(!features||this.destroyed||this.doc.hidden||!this.visible||this._quality()==='static'){
      this.hostAudio=null;return;
    }
    const gain=cap(sensitivity,0,4,1);
    const signal=key=>cap(features[key],0,1);
    const peak=cap((signal('peak')*.62+signal('amplitude')*.38)*gain,0,1);
    if(peak<=.08){this.hostAudio=null;return;}
    this.hostAudio={peak,bass:signal('bass'),mid:signal('mid'),treble:signal('treble'),
      at:this.win.performance.now()};
    if(this.opticalPhysics.ripple!==false||this.particles)this._wake();
  }
  setParticles(options=false) {
    if(!options){this.particles?.clear();this.particles=null;}
    else if(this.particles)this.particles.configure(options);
    else this.particles=new ParticleField(options);
    this._wake();
  }
  setAudioLevel(level) {
    this.strength=cap(level,0,1);
    if(this.strength>.081&&this.opticalPhysics.ripple!==false&&this._quality()!=='static')this._wake();
  }
  // The host drives transitions. Changing activity does not touch the preset,
  // upload the backdrop, measure the DOM or start a separate animation loop.
  setSurfaceTheme(elementOrId,style) {
    const entry=typeof elementOrId==='string' ? this.entries.get(elementOrId)
      : [...this.entries.values()].find(e=>e.el===elementOrId);
    if(!entry||this.destroyed)return false;
    const next=style?Object.fromEntries(['opacity','refraction'].filter(k=>Number.isFinite(style[k])).map(k=>[k,clamp(style[k],0,1)])):undefined;
    if(next&&Array.isArray(style.tint)&&style.tint.length===3&&style.tint.every(Number.isFinite))next.tint=style.tint.map(v=>clamp(v,0,1));
    entry.surfaceTheme=next&&Object.keys(next).length?next:undefined;
    if(entry.base)entry.base.surfaceTheme=entry.surfaceTheme;
    this.activityDirty=true;this._wake();return true;
  }
  setSurfaceActivity(elementOrId, amount) {
    if(this.destroyed || !Number.isFinite(amount))return false;
    const entry=typeof elementOrId==='string' ? this.entries.get(elementOrId)
      : [...this.entries.values()].find(e=>e.el===elementOrId);
    if(!entry)return false;
    const value=clamp(amount,0,1);
    if(entry.workActivity===value)return true;
    entry.workActivity=value;
    if(entry.base)entry.base.workActivity=value;
    if(entry.drawn){
      this.activityDirty=true;
      this._wake();
    }
    return true;
  }
  pulse(x,y,strength=1) {
    if(this._quality()==='static'||!Number.isFinite(x)||!Number.isFinite(y))return;
    const value=cap(strength,0,1,1);
    if(this.particles?.burst(x,y,value))this._wake();
    if(this.opticalPhysics.ripple===false)return;
    this.waves.push({x,y,age:0,strength:cap(strength,0,1,1)});if(this.waves.length>6)this.waves.shift();
    this._wake();
  }
  update(id,options={}) {
    const entry=this.entries.get(id);if(!entry)return false;
    // Rotation is an animated target, not a layout change. Keep measuring
    // the element for structural edits such as radius or shape changes.
    if(entry.base&&Object.keys(options).length===1&&Object.hasOwn(options,'rotation')){
      const angle=Number.isFinite(options.rotation)?options.rotation:0;
      if(entry.base.rotation===angle)return true;
      entry.options.rotation=entry.base.rotation=angle;
      this.geometryDirty=true;this._wake();return true;
    }
    Object.assign(entry.options,copyKeys(options,['group','radius','shape','rotation','vertices','draggable','direct']));
    entry.el.style.touchAction=entry.options.draggable?'none':entry.style.touchAction;
    this.invalidate(entry.el);return true;
  }
  move(id,offset) {
    const entry=this.entries.get(id);
    if(!entry)return;
    const x=cap(offset?.[0],-4000,4000,0),y=cap(offset?.[1],-4000,4000,0);
    if(entry.placement[0]===x&&entry.placement[1]===y)return;
    entry.placement=[x,y];this.geometryDirty=true;this._wake();
  }
  reset() {
    for(const entry of this.entries.values())entry.placement=[0,0];
    this.invalidate();
  }
  attach(element,options={}) {
    options={...options};
    if(!this.root.contains(element)||element===this.root||element===this.canvas||element===this.substrate)throw new TypeError('Surface must be a child of the stage root');
    const id=String(options.id??element.id??'')||`surface-${++nextId}`;
    if(this.entries.has(id)||[...this.entries.values()].some(e=>e.el===element))throw new Error('Already attached: '+id);
    const el=element, style=saveStyle(el,['position','zIndex','translate','scale','rotate','transformOrigin','touchAction']);
    const present=el.hasAttribute('data-gf-surface'), tag=el.getAttribute('data-gf-surface'), drawnTag=el.getAttribute('data-gf-drawn');
    const computed=this.win.getComputedStyle(el);
    if(computed.position==='static')el.style.position='relative';
    if(computed.zIndex==='auto')el.style.zIndex='2';
    el.style.transformOrigin='center';
    if(options.draggable)el.style.touchAction='none';
    el.setAttribute('data-gf-surface','');
    const entry={id,el,style,present,tag,drawnTag,options,visual:[0,0,1,1,0],placement:[0,0],base:null,workActivity:0};
    const down=e=>{
      const interactive=e.target.closest?.('button,input,select,textarea,a,summary,[contenteditable]');
      if(e.button!==0||this.drag||(interactive&&interactive!==el&&el.contains(interactive)))return;
      if(this._quality()==='static')return;
      const p=this._point(e);this.pressed=id;this.pointer=p;this.pendingMove=null;
      this.pulse(p[0],p[1],.56);
      this.sim.kick(id,(entry.base?.x??p[0])-p[0],60);
      if(options.draggable){
        this.drag={id,pointerId:e.pointerId,x:p[0],y:p[1],last:p,at:e.timeStamp,start:[...entry.placement],velocity:[0,0]};
        el.setPointerCapture?.(e.pointerId);
      }
      this._wake();
    };
    const keyboard=e=>{if((e.key===' '||e.key==='Enter')&&this._quality()!=='static'&&e.target===el){
      const shape=entry.base;if(shape){this.pulse(shape.x,shape.y,.47);this.sim.kick(id,0,50);this._wake();}
    }};
    el.addEventListener('pointerdown',down);el.addEventListener('keydown',keyboard);
    const dispose=()=>{
      if(this.entries.get(id)!==entry)return;
      el.removeEventListener('pointerdown',down);el.removeEventListener('keydown',keyboard);this.resize?.unobserve(el);
      restoreStyle(el,style);
      present?el.setAttribute('data-gf-surface',tag??''):el.removeAttribute('data-gf-surface');
      drawnTag===null?el.removeAttribute('data-gf-drawn'):el.setAttribute('data-gf-drawn',drawnTag);
      this.entries.delete(id);this.measure.delete(entry);
      if(this.drag?.id===id){
        const pointerId=this.drag.pointerId;this.drag=null;
        if(el.hasPointerCapture?.(pointerId))el.releasePointerCapture(pointerId);
      }
      if(this.pressed===id)this.pressed=null;
      this.invalidate();
      options.onDetach?.();
    };
    entry.dispose=dispose;this.entries.set(id,entry);this.resize?.observe(el);this.invalidate();
    return dispose;
  }
  _metrics() {
    // The host can FLIP a containing panel. The bitmap and its DOM labels
    // transform together; normalize the browser's visual coordinates back to
    // local CSS layout pixels before sending them to any material or spring.
    const root=this.root, r=root.getBoundingClientRect();
    const sx=Math.max(.01,r.width/(root.offsetWidth||r.width||1));
    const sy=Math.max(.01,r.height/(root.offsetHeight||r.height||1));
    return {sx,sy,bx:r.left+root.clientLeft*sx,by:r.top+root.clientTop*sy};
  }
  _point(e,{sx,sy,bx,by}=this._metrics()) {
    return [(e.clientX-bx)/sx,(e.clientY-by)/sy];
  }
  _movePointer(e) {
    if(this._quality()==='static'||(!this.drag&&e.pointerType==='touch'))return;
    if(this.drag&&this.drag.pointerId!==e.pointerId)return;
    // A stylus can dispatch many events between two paints. Sample just the
    // latest one with the same coordinate basis used to measure the stage.
    const {clientX,clientY,pointerId,timeStamp}=e;
    this.pendingMove={clientX,clientY,pointerId,timeStamp};
    this._wake();
  }
  _consumePointer(metrics) {
    const e=this.pendingMove;
    this.pendingMove=null;
    this.pointer=this._point(e,metrics);
    if(!this.drag||this.drag.pointerId!==e.pointerId)return;
    const d=this.drag,entry=this.entries.get(d.id);if(!entry)return;
    const p=this.pointer,base=entry.base;
    const dx=d.start[0]+p[0]-d.x,dy=d.start[1]+p[1]-d.y;
    const [px,py]=entry.origin??[0,0];
    const w=this.width||this.root.clientWidth,h=this.height||this.root.clientHeight;
    const rx=base?Math.min(base.width*.52,w*.46):0,ry=base?Math.min(base.height*.52,h*.46):0;
    entry.placement=[clamp(dx,rx-px,w-px-rx),clamp(dy,ry-py,h-py-ry)];
    const dt=Math.max(.001,(e.timeStamp-d.at)/1000);
    d.velocity=[clamp((p[0]-d.last[0])/dt,-620,620),clamp((p[1]-d.last[1])/dt,-620,620)];
    d.last=p;d.at=e.timeStamp;
    this.geometryDirty=true;
  }
  _release(e) {
    if(!this.pressed&&!this.drag||this.drag&&this.drag.pointerId!==e.pointerId)return;
    if(this.drag){
      if(this.pendingMove)this._consumePointer();
      const d=this.drag;
      if(e.timeStamp-d.at<90&&e.type!=='pointercancel')this.sim.kick(d.id,d.velocity[0]*.44,d.velocity[1]*.44);
    }
    this.drag=null;this.pressed=null;
    if(e.pointerType==='touch')this.pointer=this.pendingMove=null;
    this._wake();
  }
  _measure({sx,sy,bx,by}) {
    // All reads precede all writes. An isolated window update doesn't need
    // getComputedStyle/getBoundingClientRect on every other attached control.
    for(const entry of this.layoutDirty?this.entries.values():this.measure){
      const {el,options,visual}=entry;
      if(!el.isConnected){entry.base=null;continue;}
      const rect=el.getBoundingClientRect();
      if(rect.width<1||rect.height<1){entry.base=null;continue;}
      const computed=this.win.getComputedStyle(el);
      if(computed.visibility==='hidden'||computed.display==='none'){entry.base=null;continue;}
      const width=el.offsetWidth||rect.width/(sx*visual[2]),height=el.offsetHeight||rect.height/(sy*visual[3]);
      const half=Math.min(width,height)*.5;
      const radius=options.shape==='circle'||options.shape==='capsule'?half:cap(options.radius??Number.parseFloat(computed.borderTopLeftRadius),0,half,Math.min(16,half));
      const x=(rect.left+rect.width*.5-bx)/sx-visual[0],y=(rect.top+rect.height*.5-by)/sy-visual[1];
      entry.origin=[x,y];
      entry.base={id:entry.id,x,y,width,height,radius,rotation:Number.isFinite(options.rotation)?options.rotation:0,
        group:this.fusionScoped ? (this.fusion.enabled ? options.group??-1 : -1) : options.group??0,vertices:options.vertices,workActivity:entry.workActivity,surfaceTheme:entry.surfaceTheme};
    }
    this.measure.clear();
    this.layoutDirty=false;
    this.geometryDirty=true;
  }
  _layout(budget,w,h) {
    const {sx,sy,bx,by}=this.metrics;
    const slop=42;
    const left=Math.max(-slop,(-slop-bx)/sx),top=Math.max(-slop,(-slop-by)/sy);
    const right=Math.min(w+slop,(this.win.innerWidth+slop-bx)/sx);
    const bottom=Math.min(h+slop,(this.win.innerHeight+slop-by)/sy);
    const shapes=[];
    let omitted=0;
    for(const entry of this.entries.values()){
      const s=entry.base;
      let drawn=false;
      if(s){
        s.x=entry.origin[0]+entry.placement[0];
        s.y=entry.origin[1]+entry.placement[1];
        const c=Math.abs(Math.cos(s.rotation)),d=Math.abs(Math.sin(s.rotation));
        const rx=(s.width*c+s.height*d)*.5,ry=(s.width*d+s.height*c)*.5;
        if(s.x+rx>=left&&s.x-rx<=right&&s.y+ry>=top&&s.y-ry<=bottom){
          if(shapes.length<budget.maxShapes){shapes.push(s);drawn=true;}
          else omitted++;
        }
      }
      if(entry.drawn!==drawn){
        entry.el.toggleAttribute('data-gf-drawn',drawn);
        if(!drawn)this._transform(entry,0,0,1,1,0);
        entry.drawn=drawn;
      }
    }
    this.shapes=shapes;this.hiddenCount=omitted;
    this.geometryDirty=false;
  }
  _transform(entry,dx,dy,sx,sy,r) {
    const prev=entry.visual;
    if(Math.abs(prev[0]-dx)+Math.abs(prev[1]-dy)>=.02){
      entry.el.style.translate=`${dx.toFixed(3)}px ${dy.toFixed(3)}px`;
      prev[0]=dx;prev[1]=dy;
    }
    if(Math.abs(prev[2]-sx)+Math.abs(prev[3]-sy)>=.001){
      entry.el.style.scale=`${sx.toFixed(4)} ${sy.toFixed(4)}`;
      prev[2]=sx;prev[3]=sy;
    }
    if(Math.abs(prev[4]-r)>=.0001){
      entry.el.style.rotate=`${r.toFixed(4)}rad`;
      prev[4]=r;
    }
  }
  _resetPolicy() {
    this.auto='balanced';this.rung=0;this.slow=this.quick=0;
    this.refreshMs=1000/60;this.fastSamples=0;
    this.prev=null;this.nextDue=0;
    this.sampleSlot=this.sampleSize=this.sampleSum=this.p95=0;
  }
  _adapt(interval,armed) {
    if(this.requestedQuality!=='auto'||this.motion.matches||!armed||!Number.isFinite(interval)||interval<3)return;
    const eco=this.auto==='eco';
    // Establish a faster cadence only from a run of genuine high-Hz frames.
    // A single short presentation interval is not a new display budget.
    if(!eco&&interval<this.refreshMs*.86){
      if(++this.fastSamples>=6){
        this.refreshMs=Math.max(1000/240,interval);
        this.fastSamples=0;
      }
    }else this.fastSamples=0;
    const target=eco?1000/30:this.refreshMs;
    const elapsed=Math.min(interval,75);
    // Accumulate time, not frame counts. A hitch is bounded and paid down
    // promptly; recovery needs sustained headroom, especially after Eco.
    const over=interval>target*1.38;
    this.slow=over?this.slow+elapsed:Math.max(0,this.slow-elapsed*1.5);
    this.quick=interval<target*1.16?this.quick+elapsed:Math.max(0,this.quick-elapsed*6);
    if(this.slow>=300&&this.rung<SCALES.length-1)this.rung++;
    else if(this.quick>=(eco?4000:1800)&&this.rung>0)this.rung--;
    else return;
    this.slow=this.quick=0;
    this.auto=this.rung===SCALES.length-1?'eco':'balanced';
    if(eco!==(this.auto==='eco')){
      this.geometryDirty=true; // The shape budget changed, not the DOM.
      this.nextDue=0;
    }
  }
  _cadence(now,fps) {
    if(!fps)return true;
    if(this.prev!==null&&now+.5<this.nextDue)return false;
    const period=1000/fps;
    // Keep fractional phase at 90/120/144 Hz instead of rounding a 30 Hz
    // deadline to a whole number of vsyncs. Never repay a long pause.
    this.nextDue=this.prev===null||now-this.nextDue>=period?now+period:this.nextDue+period;
    return true;
  }
  _sample(raw,report) {
    if(!raw){
      this.sampleSlot=this.sampleSize=this.sampleSum=this.p95=0;
      return 0;
    }
    const samples=this.frameSamples;
    if(this.sampleSize===samples.length)this.sampleSum-=samples[this.sampleSlot];
    else this.sampleSize++;
    this.sampleSum+=raw;
    samples[this.sampleSlot]=raw;
    this.sampleSlot=(this.sampleSlot+1)%samples.length;
    if(report||this.sampleSize===1){
      this.p95=samples.slice(0,this.sampleSize).sort()[Math.ceil(this.sampleSize*.95)-1];
    }
    return Math.round(1000*this.sampleSize/this.sampleSum);
  }
  _frame(now) {
    this.frameId=0;
    if(this.destroyed||!this.visible||this.doc.hidden)return;
    const q=this._quality(),budget=QUALITIES[q],isStatic=q==='static';
    if(!this._cadence(now,budget.fps)){this._wake();return;}
    const start=this.win.performance.now();
    const raw=this.prev===null?0:Math.max(0,now-this.prev);
    const dt=Math.min(.125,raw/1000);this.prev=now;
    if(this.layoutDirty||!this.resize){
      const w=this.root.clientWidth,h=this.root.clientHeight;
      if(!w||!h){this.prev=null;return;}
      if(w!==this.width||h!==this.height){this.width=w;this.height=h;this.layoutDirty=true;}
    }
    const w=this.width,h=this.height;
    if(this.layoutDirty||this.measure.size||this.pendingMove){
      this.metrics=this._metrics();
      if(this.layoutDirty||this.measure.size)this._measure(this.metrics);
      if(this.pendingMove)this._consumePointer(this.metrics);
    }
    const sync=this.geometryDirty||this.activityDirty;
    if(this.geometryDirty)this._layout(budget,w,h);
    if(sync)this.sim.sync(this.shapes);
    this.activityDirty=false;
    const blending=this.blendAge<1;
    if(blending){
      this.blendAge=isStatic?1:Math.min(1,this.blendAge+dt/.48);
      const blend=this.blendAge*this.blendAge*(3-2*this.blendAge);
      this.current=blendMaterial(this.from,this.target,blend);
    }
    if(this.hostAudio&&now-this.hostAudio.at>300)this.hostAudio=null;
    const audio=this.hostAudio;
    const rippleOn=this.opticalPhysics?.ripple!==false;
    if((audio||this.strength>.081)&&rippleOn&&!isStatic&&now-this.lastAudioPulse>230){
      this.lastAudioPulse=now;
      // Bass and treble move the origin; amplitude and peaks drive the
      // impulse. All processing is bounded, no audio samples enter the engine.
      const x=audio ? w*(.50+.32*(audio.treble-audio.bass)) : w*.5;
      const y=audio ? h*(.63-.23*audio.mid) : h*.54;
      this.waves.push({x,y,age:0,strength:audio?.peak??this.strength});
      if(this.waves.length>6)this.waves.shift();
    }
    for(const wave of this.waves)wave.age+=dt;
    while(this.waves[0]?.age>=1.38)this.waves.shift();
    // Waves, sound, theme and backdrop changes alone don't require another
    // all-pairs physics evaluation or any DOM writes on a settled stage.
    const changed=sync||blending||!this.rendered||(!isStatic&&(this.sim.active||
      this.pointer!==this.lastPointer||this.drag!==this.lastDrag||this.pressed!==this.lastPressed));
    if(changed){
      this.lastPointer=this.pointer;this.lastDrag=this.drag;this.lastPressed=this.pressed;
      this.rendered=isStatic?this.shapes:this.sim.step(dt/Math.sqrt(this.mass??1),{...this.current,pointer:this.pointer,dragging:this.drag?.id??null,pressed:this.pressed,bounds:{x:0,y:0,width:w,height:h}});
      for(const shape of this.rendered){
        const entry=this.entries.get(shape.id);if(!entry?.origin)continue;
        // A host oscillator can drive position directly to avoid filtering it
        // through two springs. Geometry and interaction pressure stay simulated.
        if(entry.options.direct && this.drag?.id!==shape.id){shape.x=entry.base.x;shape.y=entry.base.y;}
        this._transform(entry,shape.x-entry.origin[0],shape.y-entry.origin[1],shape.width/entry.base.width,shape.height/entry.base.height,shape.rotation||0);
      }
    }
    if(this.fusion?.enabled && (changed||this.invalidateEffects||this.fusion.active||isStatic)){
      this.bridges=this.fusion.step(this.rendered,dt,{capacity:budget.maxShapes-this.rendered.length,motion:!isStatic,time:now/1000});
      for(const hit of this.fusion.collisions??[]){
        this.pulse(hit.x,hit.y,hit.strength);
        this.root.dispatchEvent(new this.win.CustomEvent('gravity-contact',{detail:hit}));
      }
    }else if(!this.fusion?.enabled&&this.bridges?.length)this.bridges=[];
    this.invalidateEffects=false;
    const rendered=this.bridges?.length ? this.rendered.concat(this.bridges) : this.rendered;
    const adaptive=this.requestedQuality==='auto'&&!isStatic;
    const sourceBudget=adaptive?QUALITIES.balanced:budget;
    const ratio=Math.min(sourceBudget.dpr,this.win.devicePixelRatio||1,Math.sqrt(2350000/(w*h)),4096/Math.max(w,h));
    const resolutionScale=adaptive?SCALES[this.rung]:1;
    const dpr=adaptive?Math.min(ratio,Math.sqrt(1550000/(w*h)))*resolutionScale:ratio;
    const key=`${w}:${h}:${ratio}:${this.theme}:${this.backdropRevision}`;
    if(key!==this.paintedKey){
      const sw=Math.max(1,Math.round(w*ratio)),sh=Math.max(1,Math.round(h*ratio));
      if(this.substrate.width!==sw)this.substrate.width=sw;
      if(this.substrate.height!==sh)this.substrate.height=sh;
      paintField(this.substrate,w,h,this.theme,this.backdrop);
      this.lastPaint=(this.lastPaint??0)+1;this.paintedKey=key;
    }
    const particles=this.particles?.step(dt,{shapes:this.rendered,quality:q,audio:audio?
      {peak:audio.peak,amplitude:audio.peak,bass:audio.bass}:this.strength>.08?{amplitude:this.strength}:null});
    let didRender=false;
    try {didRender=this.renderer.render({width:w,height:h,dpr,quality:q,theme:this.theme,shapes:rendered,material:this.current,materialId:this.material,opticalPhysics:this.opticalPhysics,particles,backdrop:this.substrate,backdropRevision:this.lastPaint,waves:isStatic?[]:this.waves,time:now/1000,pointer:this.pointer?{x:this.pointer[0],y:this.pointer[1]}:null});}
    catch {}
    const mode=didRender?this.renderer.mode:'static';
    if(this.root.dataset.gfRenderer!==mode)this.root.dataset.gfRenderer=mode;
    if(this.root.dataset.gfQuality!==q)this.root.dataset.gfQuality=q;
    this.frames++;
    const active=!isStatic&&(this.blendAge<1||this.waves.length>0||this.sim.active||this.fusion?.active||this.particles?.awake||((rippleOn||this.particles)&&(!!audio||this.strength>.081)));
    const report=!active||now-this.lastStats>220;
    const fps=this._sample(raw,report);
    this._adapt(raw,active);
    if(this.frameMeter&&!raw)this.frameMeter.reset();
    const rates=this.frameMeter?.add(now,{rendered:!!didRender,drawCalls:mode==='webgl2'?this.renderer.stats?.drawCalls:0});
    this.stats={...((active&&rates)||{engineHz:0,renderHz:0,drawsHz:0,spanMs:0}),fps:active?fps:0,frameMs:raw,p95Ms:this.p95,cpuMs:Math.max(0,this.win.performance.now()-start),
      resolutionScale,renderer:mode,mode,quality:q,requestedQuality:this.requestedQuality,visible:rendered.length,
      frames:this.frames,active,rendererStats:this.renderer.stats??null,omitted:this.hiddenCount??0};
    if(report){this.lastStats=now;this.onStats?.(this.stats);}
    if(this.listeners?.size)for(const [listener,every] of this.listeners){
      if(report||every){try{listener(this.stats);}catch(error){this.win.reportError?.(error);}}
    }
    if(active||this.layoutDirty||this.measure.size||this.geometryDirty)this._wake();else this.prev=null;
  }
  destroy() {
    if(this.destroyed)return;
    this.destroyed=true;this._stop();
    this.motion.removeEventListener('change',this._motion);this.doc.removeEventListener('visibilitychange',this._document);
    this.win.removeEventListener('scroll',this._scroll,true);this.win.removeEventListener('resize',this._scroll);
    this.win.removeEventListener('pointerup',this._up);this.win.removeEventListener('pointercancel',this._up);
    this.root.removeEventListener('pointermove',this._move);this.root.removeEventListener('pointerleave',this._leave);
    this.resize?.disconnect();this.intersection?.disconnect();
    for(const entry of [...this.entries.values()])entry.dispose();
    this.renderer.destroy();this.sim.clear();this.listeners.clear();this.frameMeter.reset();this.particles?.clear();this.particles=null;this.substrate.remove();
    this.substrate.width=this.substrate.height=1;
    if(this.ownCanvas)this.canvas.remove();
    else {
      this.canvasStyle===null?this.canvas.removeAttribute('style'):this.canvas.setAttribute('style',this.canvasStyle);
      this.canvasAria===null?this.canvas.removeAttribute('aria-hidden'):this.canvas.setAttribute('aria-hidden',this.canvasAria);
    }
    restoreStyle(this.root,this.rootStyle);
    for(const [i,n] of ['data-gf-renderer','data-gf-quality'].entries())this.rootData[i]===null?this.root.removeAttribute(n):this.root.setAttribute(n,this.rootData[i]);
    this.waves.length=0;this.fusion.reset();this.bridges=[];this.hostAudio=null;this.backdrop=null;this.shapes=[];this.rendered=null;this.measure.clear();
  }
}
