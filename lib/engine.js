import { MaterialRenderer } from './material-renderer.js';
import { MaterialPhysics } from './material-physics.js';
import { MATERIALS,QUALITIES,materialAt,blendMaterial } from './materials.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
let nextId=0;
const cap=(n,lo,hi,base=lo)=>Number.isFinite(n)?clamp(n,lo,hi):base;
const copyKeys=(source,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(source,k)).map(k=>[k,source[k]]));
const saveStyle=(el,keys)=>Object.fromEntries(keys.map(k=>[k,el.style[k]]));
const restoreStyle=(el,styles)=>{for(const key of Object.keys(styles)) el.style[key]=styles[key];};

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
  constructor({root,canvas,backdrop=null,material='glass',quality='auto',theme='dark',physics={},onStats}={}) {
    if(!root?.ownerDocument)throw new TypeError('Gravity Field requires a stage root');
    this.root=root;this.doc=root.ownerDocument;this.win=this.doc.defaultView;this.onStats=onStats;
    this.material=Object.hasOwn(MATERIALS,material)?material:'glass';
    this.requestedQuality=quality==='auto'||Object.hasOwn(QUALITIES,quality)?quality:'auto';
    this.theme=theme==='light'?'light':'dark';
    this.physicsOverrides=copyKeys(physics,['attraction','viscosity','elasticity']);this.opticsOverrides={};
    this.current=this.target=materialAt(this.material,this.physicsOverrides);this.from=this.current;this.blendAge=1;
    this.backdrop=backdrop;this.backdropRevision=0;this.paintedKey='';
    this.entries=new Map();this.sim=new MaterialPhysics(this.current);this.waves=[];this.pressed=null;this.drag=null;this.pointer=null;
    this.strength=0;this.lastAudioPulse=-Infinity;this.frameId=0;this.prev=0;this.renderTime=0;this.layoutDirty=true;this.visible=true;this.destroyed=false;
    this.auto='balanced';this.slow=0;this.quick=0;this.frameSamples=[];this.frames=0;this.lastStats=0;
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
    this._motion=()=>{this.sim.clear();this.pointer=null;this.invalidate();};
    this.motion.addEventListener('change',this._motion);
    this._document=()=>{if(this.doc.hidden){this._stop();this.strength=0;this.waves.length=0;}else this.invalidate();};
    this.doc.addEventListener('visibilitychange',this._document);
    this._scroll=()=>this.invalidate();
    this.win.addEventListener('scroll',this._scroll,{capture:true,passive:true});
    this._move=e=>this._movePointer(e);
    this._leave=()=>{if(!this.drag){this.pointer=null;this._wake();}};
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
    this.stats={fps:0,renderer:'static',mode:'static',quality:this._quality(),requestedQuality:this.requestedQuality,visible:0,frames:0,active:false,rendererStats:null};
    this.invalidate();
  }
  _quality() { return this.motion.matches?'static':this.requestedQuality==='auto'?this.auto:this.requestedQuality; }
  _wake() {if(!this.frameId&&!this.destroyed&&this.visible&&!this.doc.hidden)this.frameId=this.win.requestAnimationFrame(this._frame);}
  _stop() {if(this.frameId)this.win.cancelAnimationFrame(this.frameId);this.frameId=0;this.prev=0;}
  invalidate() {this.layoutDirty=true;this._wake();}
  setBackdrop(source=null,revision=this.backdropRevision+1) {
    if(this.backdrop!==source||this.backdropRevision!==revision)this.paintedKey='';
    this.backdrop=source;this.backdropRevision=revision;this.invalidate();
  }
  setTheme(theme) {this.theme=theme==='light'?'light':'dark';this._wake();}
  setQuality(quality) {
    if(quality!=='auto'&&!Object.hasOwn(QUALITIES,quality))return;
    if(this.requestedQuality===quality)return;
    this.requestedQuality=quality;this.slow=this.quick=0;this.frameSamples=[];
    if(quality==='static'){this.waves.length=0;this.sim.clear();}
    this.invalidate();
  }
  _target() {
    this.from=this.current;this.target=materialAt(this.material,{...this.physicsOverrides,...this.opticsOverrides});this.blendAge=0;this._wake();
  }
  setMaterial(id) {if(Object.hasOwn(MATERIALS,id)){this.material=id;this.physicsOverrides={};this.opticsOverrides={};this._target();}}
  setPhysics(options={}) {Object.assign(this.physicsOverrides,copyKeys(options,['attraction','viscosity','elasticity']));this._target();}
  setOptics(options={}) {Object.assign(this.opticsOverrides,copyKeys(options,['refraction','dispersion','roughness','metallic','merge','opacity','tint']));this._target();}
  setAudioLevel(level) {this.strength=cap(level,0,1);if(this.strength>.015)this._wake();}
  // The host drives transitions. Changing activity does not touch the preset,
  // upload the backdrop, measure the DOM or start a separate animation loop.
  setSurfaceActivity(elementOrId, amount) {
    if(this.destroyed || !Number.isFinite(amount))return false;
    const entry=typeof elementOrId==='string' ? this.entries.get(elementOrId)
      : [...this.entries.values()].find(e=>e.el===elementOrId);
    if(!entry)return false;
    const value=clamp(amount,0,1);
    if(entry.workActivity===value)return true;
    entry.workActivity=value;
    if(entry.base && this.shapes?.includes(entry.base)){
      entry.base.workActivity=value;
      this.activityDirty=true;
      this._wake();
    }
    return true;
  }
  pulse(x,y,strength=1) {
    if(this._quality()==='static'||!Number.isFinite(x)||!Number.isFinite(y))return;
    this.waves.push({x,y,age:0,strength:cap(strength,0,1,1)});if(this.waves.length>6)this.waves.shift();
    this._wake();
  }
  update(id,options={}) {
    const entry=this.entries.get(id);if(!entry)return false;
    Object.assign(entry.options,copyKeys(options,['group','radius','shape','rotation','vertices','draggable','direct']));
    entry.el.style.touchAction=entry.options.draggable?'none':entry.style.touchAction;
    this.invalidate();return true;
  }
  move(id,offset) {
    const entry=this.entries.get(id);
    if(entry){entry.placement=[cap(offset?.[0],-4000,4000,0),cap(offset?.[1],-4000,4000,0)];this.invalidate();}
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
      const p=this._point(e);this.pressed=id;this.pointer=p;
      this.pulse(p[0],p[1],.56);
      this.sim.kick(id,(entry.base?.x??p[0])-p[0],60);
      if(options.draggable){
        this.drag={id,pointerId:e.pointerId,x:p[0],y:p[1],last:p,at:e.timeStamp,start:[...entry.placement],velocity:[0,0]};
        el.setPointerCapture?.(e.pointerId);
      }
      this.invalidate();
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
      this.entries.delete(id);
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
  _point(e) {const {sx,sy,bx,by}=this._metrics();return [(e.clientX-bx)/sx,(e.clientY-by)/sy];}
  _movePointer(e) {
    if(this._quality()==='static')return;
    if(!this.drag&&e.pointerType==='touch')return;
    this.pointer=this._point(e);
    if(this.drag?.pointerId===e.pointerId){
      const d=this.drag,entry=this.entries.get(d.id);if(!entry)return;
      const p=this.pointer,base=entry.base;
      const dx=d.start[0]+p[0]-d.x,dy=d.start[1]+p[1]-d.y;
      const [px,py]=entry.origin??[0,0];
      const rx=base?Math.min(base.width*.52,this.root.clientWidth*.46):0,ry=base?Math.min(base.height*.52,this.root.clientHeight*.46):0;
      entry.placement=[clamp(dx,rx-px,this.root.clientWidth-px-rx),clamp(dy,ry-py,this.root.clientHeight-py-ry)];
      const dt=Math.max(.012,(e.timeStamp-d.at)/1000);
      d.velocity=[clamp((p[0]-d.last[0])/dt,-620,620),clamp((p[1]-d.last[1])/dt,-620,620)];d.last=p;d.at=e.timeStamp;
      this.layoutDirty=true;
    }
    this._wake();
  }
  _release(e) {
    if(this.drag && this.drag.pointerId!==e.pointerId)return;
    if(this.drag){const d=this.drag;if(e.timeStamp-d.at<90&&e.type!=='pointercancel')this.sim.kick(d.id,d.velocity[0]*.44,d.velocity[1]*.44);}
    this.drag=null;this.pressed=null;if(e.pointerType==='touch')this.pointer=null;this._wake();
  }
  _layout(budget,w,h) {
    const {sx,sy,bx,by}=this._metrics();
    const visible=[];
    for(const entry of this.entries.values()){
      const {el,options,visual,placement}=entry;
      if(!el.isConnected||!el.getClientRects().length){entry.base=null;continue;}
      const rect=el.getBoundingClientRect(),computed=this.win.getComputedStyle(el);
      if(rect.width<1||rect.height<1||computed.visibility==='hidden'||computed.display==='none'){entry.base=null;continue;}
      const bw=el.offsetWidth||rect.width/(sx*visual[2]),bh=el.offsetHeight||rect.height/(sy*visual[3]);
      const half=Math.min(bw,bh)*.5;
      const radius=options.shape==='circle'||options.shape==='capsule'?half:cap(options.radius??Number.parseFloat(computed.borderTopLeftRadius),0,half,Math.min(16,half));
      const x=(rect.left+rect.width*.5-bx)/sx-visual[0],y=(rect.top+rect.height*.5-by)/sy-visual[1];
      const shape={id:entry.id,x:x+placement[0],y:y+placement[1],width:bw,height:bh,radius,rotation:Number.isFinite(options.rotation)?options.rotation:0,group:options.group??0,vertices:options.vertices};
      shape.workActivity=entry.workActivity;
      entry.base=shape;entry.origin=[x,y];
      const slop=42;
      const hitLocal=shape.x+bw*.5>=-slop&&shape.x-bw*.5<=w+slop&&shape.y+bh*.5>=-slop&&shape.y-bh*.5<=h+slop;
      const hitScreen=rect.right>=-slop&&rect.left<=this.win.innerWidth+slop&&rect.bottom>=-slop&&rect.top<=this.win.innerHeight+slop;
      if(hitLocal&&hitScreen)visible.push(shape);else this._transform(entry,0,0,1,1,0);
    }
    this.shapes=visible.slice(0,budget.maxShapes);this.hiddenCount=visible.length-this.shapes.length;
    const drawn=new Set(this.shapes.map(s=>s.id));
    for(const entry of this.entries.values()){
      entry.el.toggleAttribute('data-gf-drawn',drawn.has(entry.id));
      if(!drawn.has(entry.id))this._transform(entry,0,0,1,1,0);
    }
    this.sim.sync(this.shapes);
    this.layoutDirty=false;
  }
  _transform(entry,dx,dy,sx,sy,r) {
    const prev=entry.visual;
    if(Math.abs(prev[0]-dx)+Math.abs(prev[1]-dy)<.02&&Math.abs(prev[2]-sx)+Math.abs(prev[3]-sy)<.001&&Math.abs(prev[4]-r)<.001)return;
    entry.el.style.translate=`${dx.toFixed(3)}px ${dy.toFixed(3)}px`;
    entry.el.style.scale=`${sx.toFixed(4)} ${sy.toFixed(4)}`;
    entry.el.style.rotate=`${r.toFixed(4)}rad`;
    entry.visual=[dx,dy,sx,sy,r];
  }
  _adapt(interval,armed) {
    if(this.requestedQuality!=='auto'||this.motion.matches||!armed||interval<6||interval>180)return;
    const bad=interval>(this.auto==='eco'?48:24),good=interval<(this.auto==='eco'?39:18);
    this.slow=bad?this.slow+1:Math.max(0,this.slow-2);
    this.quick=good?this.quick+1:0;
    if(this.slow>=9&&this.auto!=='eco'){this.auto='eco';this.slow=this.quick=0;this.layoutDirty=true;}
    // Eco intentionally caps presentation; after a stable window briefly retry balanced.
    if(this.quick>=120&&this.auto==='eco'){this.auto='balanced';this.slow=this.quick=0;this.layoutDirty=true;}
  }
  _frame(now) {
    this.frameId=0;
    if(this.destroyed||!this.visible||this.doc.hidden)return;
    let q=this._quality(),budget=QUALITIES[q],isStatic=q==='static';
    const wait=budget.fps===30?27:budget.fps===60?11:0;
    const raw=this.prev?now-this.prev:0;
    if(this.prev&&raw<wait){this._wake();return;}
    const dt=raw?Math.min(raw/1000,.065):.016;this.prev=now;
    const w=this.root.clientWidth,h=this.root.clientHeight;
    if(!w||!h){this.prev=0;return;}
    if(w!==this.width||h!==this.height){this.width=w;this.height=h;this.layoutDirty=true;}
    if(this.layoutDirty||!this.shapes)this._layout(budget,w,h);
    else if(this.activityDirty)this.sim.sync(this.shapes);
    this.activityDirty=false;
    this.blendAge=isStatic?1:Math.min(1,this.blendAge+dt/.48);
    const blend=this.blendAge*this.blendAge*(3-2*this.blendAge);
    this.current=blendMaterial(this.from,this.target,blend);
    if(this.strength>.081&&!isStatic&&now-this.lastAudioPulse>230){
      this.lastAudioPulse=now;this.waves.push({x:w*.5,y:h*.54,age:0,strength:this.strength});if(this.waves.length>6)this.waves.shift();
    }
    for(const wave of this.waves)wave.age+=dt;
    this.waves=this.waves.filter(wave=>wave.age<1.38);
    const rendered=isStatic?this.shapes:this.sim.step(dt,{...this.current,pointer:this.pointer,dragging:this.drag?.id??null,pressed:this.pressed,bounds:{x:0,y:0,width:w,height:h}});
    for(const shape of rendered){
      const entry=this.entries.get(shape.id);if(!entry?.origin)continue;
      // A host oscillator can drive position directly to avoid filtering it
      // through two springs. Geometry and interaction pressure stay simulated.
      if(entry.options.direct && this.drag?.id!==shape.id){shape.x=entry.base.x;shape.y=entry.base.y;}
      this._transform(entry,shape.x-entry.origin[0],shape.y-entry.origin[1],shape.width/entry.base.width,shape.height/entry.base.height,shape.rotation||0);
    }
    const ratio=Math.max(.4,Math.min(budget.dpr,this.win.devicePixelRatio||1,Math.sqrt(2350000/(w*h))));
    const key=`${w}:${h}:${ratio}:${this.theme}:${this.backdropRevision}`;
    if(key!==this.paintedKey){
      this.substrate.width=Math.max(1,Math.round(w*ratio));this.substrate.height=Math.max(1,Math.round(h*ratio));
      paintField(this.substrate,w,h,this.theme,this.backdrop);
      this.lastPaint=(this.lastPaint??0)+1;this.paintedKey=key;
    }
    let didRender=false;
    try {didRender=this.renderer.render({width:w,height:h,dpr:ratio,quality:q,theme:this.theme,shapes:rendered,material:this.current,backdrop:this.substrate,backdropRevision:this.lastPaint,waves:isStatic?[]:this.waves,time:now/1000,pointer:this.pointer?{x:this.pointer[0],y:this.pointer[1]}:null});}
    catch {}
    const mode=didRender?this.renderer.mode:'static';
    // An injected native dialog can hide a stage before it becomes measurable.
    // Retaining the DOM fallback never makes controls disappear.
    if(this.root.dataset.gfRenderer!==mode)this.root.dataset.gfRenderer=mode;
    if(this.root.dataset.gfQuality!==q)this.root.dataset.gfQuality=q;
    this.frames++;
    const active=!isStatic&&(this.blendAge<1||this.waves.length>0||this.sim.active||this.strength>.081);
    const fps=raw>0&&raw<180?1000/raw:0;
    if(fps){this.frameSamples.push(fps);if(this.frameSamples.length>24)this.frameSamples.shift();}
    const average=this.frameSamples.length?Math.round(this.frameSamples.reduce((a,b)=>a+b,0)/this.frameSamples.length):0;
    this.stats={fps:isStatic||!active?0:average,renderer:mode,mode,quality:q,requestedQuality:this.requestedQuality,visible:rendered.length,frames:this.frames,active,rendererStats:this.renderer.stats??null,omitted:this.hiddenCount??0};
    this._adapt(raw,active);
    if(!active||now-this.lastStats>220){this.lastStats=now;this.onStats?.(this.stats);}
    if(active||this.layoutDirty)this._wake();else this.prev=0;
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
    this.renderer.destroy();this.sim.clear();this.substrate.remove();
    this.substrate.width=this.substrate.height=1;
    if(this.ownCanvas)this.canvas.remove();
    else {
      this.canvasStyle===null?this.canvas.removeAttribute('style'):this.canvas.setAttribute('style',this.canvasStyle);
      this.canvasAria===null?this.canvas.removeAttribute('aria-hidden'):this.canvas.setAttribute('aria-hidden',this.canvasAria);
    }
    restoreStyle(this.root,this.rootStyle);
    for(const [i,n] of ['data-gf-renderer','data-gf-quality'].entries())this.rootData[i]===null?this.root.removeAttribute(n):this.root.setAttribute(n,this.rootData[i]);
    this.waves.length=0;this.backdrop=null;this.shapes=[];
  }
}
