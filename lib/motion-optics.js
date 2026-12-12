import { requestFrame, cancelFrame } from './frame-clock.js';
/**
 * A second, compact optical layer for nested controls. Adding a thumb to the
 * background SDF would bury it inside its enclosing track. Instead we sample
 * the stage and explicitly paint the control rails into a small texture atlas.
 * A single MaterialRenderer refracts every dirty thumb in the group. Tiny 2D
 * presentation canvases inherit their host's transform, clipping and stacking.
 */
import { MaterialRenderer } from './material-renderer.js';
import { materialAt } from './materials.js';

const H=96, BATCH=8;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));

const selector='.gm-thumb,.gm-fluid-thumb,.gm-indicator';
function resolve(thumb) {
  return thumb.classList.contains('gm-indicator') ? thumb.closest('.gm-tabs') :
    thumb.closest('[role="switch"]') ?? thumb.closest('.motion-slider')?.querySelector('input[type="range"]');
}

// The source canvases can be repainted or reallocated per engine frame.
// Share the registration and pixel scales within a paint, never cache pixels
// or a bounding rect across scroll, nested window motion, or a DPR change.
function sampleStage(engine) {
  const rect=engine.root.getBoundingClientRect();
  if (!rect.width || !rect.height) return [];
  return [engine.substrate,engine.canvas].filter(c=>c?.width && c.height).map(canvas=>({
    canvas,rx:canvas.width/rect.width,ry:canvas.height/rect.height,left:rect.left,top:rect.top
  }));
}

// Growing a presentation canvas clears and reallocates its backing store.
// Bucket the resolution, not the silhouette: exact source edges are drawn to
// the entire canvas and CSS stretches it back to the exact host rectangle.
function capacity(size,previous,step) {
  return size<=previous && size>=previous*.52 ? previous : Math.max(step,Math.ceil(size/step)*step);
}

// The bevel sees the field itself and the registration marks of the rail.
// Anchor the marks in rail coordinates, not lens coordinates: the active tab
// travels over a fixed object and optically bends its profile at both ends.
// Glyphs stay unwarped in the DOM above the refracted material.
function paintTab(ctx,item,left,cy,light,W) {
  const {box,track,position,speed,pressure}=item;
  const energy=Math.max(Math.abs(speed),pressure);
  ctx.globalAlpha=.76-.21*energy;
  ctx.fillStyle=light?'#f4dfc5':'#3e2f26';
  ctx.fillRect(0,0,W,H);
  ctx.globalAlpha=1;
  const bright=W/2+box.width*(.5-position)*.79+speed*8;
  const soft=ctx.createRadialGradient(bright,cy-20,1,bright,cy-20,Math.max(45,box.width*.72));
  soft.addColorStop(0,light?'#fffdedc9':'#f998594d');
  soft.addColorStop(1,'#ffb98800');
  ctx.fillStyle=soft;
  ctx.fillRect(0,0,W,H);
  // A pair of narrow, counter-lit strips anchored along the track's edges.
  const extent=Math.max(1,track.width);
  for(const sign of [-1,1]) {
    const baseline=cy+sign*box.height*.32;
    const sheen=ctx.createLinearGradient(left,0,left+extent,0);
    sheen.addColorStop(0,'#ffb06e40');
    sheen.addColorStop(.31,sign===1?'#e9873e68':'#ffeddeca');
    sheen.addColorStop(.62,sign===1?'#fff5d5ad':'#cd622c38');
    sheen.addColorStop(1,'#ffbb7a49');
    ctx.strokeStyle=sheen;
    ctx.lineWidth=1.1;
    ctx.beginPath();
    for(let i=0;i<=36;i++){
      const t=i/36;
      ctx.lineTo(left+t*extent,baseline+Math.sin(11*t+sign)*3.2);
    }
    ctx.stroke();
  }
  ctx.globalAlpha=.24+energy*.35;
  ctx.fillStyle=light?'#753d20':'#ffe6c8';
  for(let x=left+5;x<left+extent;x+=14) {
    ctx.fillRect(x,cy+box.height*.25,1,3);
  }
  ctx.globalAlpha=1;
}

function paintTile(ctx,item,slot,stage,light,W) {
  const {box,track,position,slider}=item;
  const x=box.left+box.width/2, y=box.top+box.height/2;
  const top=H*slot;
  // All inputs are explicit paint operations. No DOM rasterization or copy
  // of the control itself, so a moving lens cannot feed back into its source.
  ctx.save();
  ctx.translate(0,top);
  ctx.beginPath();
  ctx.rect(0,0,W,H);
  ctx.clip();
  ctx.fillStyle=light?'#f4f1e8':'#20221f';
  ctx.fillRect(0,0,W,H);
  if (stage && item.onStage) {
    for(const {canvas,rx,ry,left,top} of stage) {
      ctx.drawImage(canvas,(x-left-W/2)*rx,(y-top-H/2)*ry,W*rx,H*ry,0,0,W,H);
    }
  }
  const cx=W/2+track.left-x,cy=H/2+track.top+track.height/2-y;
  if(item.tab) {
    paintTab(ctx,item,cx,cy,light,W);
    ctx.restore();
    return;
  }
  const rail=(width,height,color,offset=0)=>{
    if(width<=0) return;
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.roundRect(cx+offset,cy-height/2,width,height,height/2);
    ctx.fill();
  };
  if (slider) {
    rail(track.width,item.railHeight,item.railColor);
    rail(track.width*position,item.railHeight,item.fillColor,item.rtl?track.width*(1-position):0);
  } else if (item.rail) {
    rail(track.width,track.height,item.railColor);
  } else {
    rail(track.width,Math.min(track.height,32),light ? '#bbb7ab' : '#62655f');
    ctx.globalAlpha=position;
    rail(track.width,Math.min(track.height,32),'#dc7647');
    ctx.globalAlpha=1;
  }
  // Diffuse porcelain core with a warm strip light. Its reflection travels
  // relative to the rail, independently of the spring-driven silhouette.
  // While held, remove most of the diffuse coat. The real rail width and
  // fill boundary become visible through the shader's magnification and bend.
  const clear=slider?item.pressure:0;
  ctx.globalAlpha=1-.86*clear;
  const key=W/2+box.width*(.5-position)*.61+item.speed*5;
  const soft=ctx.createRadialGradient(key,H/2-5,0,key,H/2-5,Math.max(14,box.width*.7));
  soft.addColorStop(0,'#fffef9e5');
  soft.addColorStop(.58,'#fcf9ee98');
  soft.addColorStop(1,'#fed3ab49');
  ctx.fillStyle=soft;
  ctx.fillRect(0,0,W,H);
  ctx.globalAlpha=1-.65*clear;
  ctx.strokeStyle='#ff8746e4';
  ctx.lineWidth=1.6;
  ctx.beginPath();
  ctx.moveTo(key-10,H/2+7);
  ctx.lineTo(key+4,H/2+3.5);
  ctx.stroke();
  ctx.restore();
}

/** Mount once, after magneticTabs / elasticSlider / fluidToggle. Pass explicit pairs to
 * bind other visual controls. refresh() requests a single redraw. */
export function bindMotionOptics({root,engine,controls}) {
  const doc=root.ownerDocument, win=doc.defaultView;
  const create=()=>doc.createElement('canvas');
  const atlas=create(), output=create(), ctx=atlas.getContext('2d',{alpha:false});
  const reduced=win.matchMedia('(prefers-reduced-motion: reduce)');
  const forced=win.matchMedia('(forced-colors: active)');
  const items=new Map(), byControl=new Map(), dirty=new Set(), windows=new Map();
  let tick=0,revision=0,disposed=false,scanned=false;
  let atlasWidth=0,rows=0,smallWidth=0,smallHeight=0,paintedAt=0;
  const renderer=new MaterialRenderer(output,{onInvalidate:refresh});
  const schedule=()=>{
    if (!disposed && !tick && !doc.hidden && dirty.size) tick=requestFrame(win,paint,30);
  };
  function mark(control) {
    const group=byControl.get(control);
    if(group) for(const entry of group) dirty.add(entry);
  }
  function refresh() {
    if (disposed) return;
    if(!scanned) {
      scanned=true;
      if(controls) controls.forEach(mount);
      else for(const thumb of root.querySelectorAll(selector)) mount({thumb,control:resolve(thumb)});
    }
    // A caller can insert controls and call refresh before MutationObserver
    // delivery. Consume just those mutations, not another full-stage scan.
    if(tree) collect(tree.takeRecords());
    for(const item of items.values()) dirty.add(item);
    schedule();
  }
  const intersection=win.IntersectionObserver?new win.IntersectionObserver(records=>{
    for(const record of records) {
      const item=items.get(record.target);
      if(!item) continue;
      item.visible=record.isIntersecting;
      if(item.visible)dirty.add(item);
    }
    schedule();
  }):null;
  // Only invalidate the affected atlas tiles, even if several controls resize
  // within a single frame. Moving tabs already emit a frame for every step.
  function invalidateControls(records) {
    for (const {target} of records) {
      if (target===doc.documentElement || target===engine?.root) return refresh();
      const item=items.get(target);
      if(item) dirty.add(item);
      else mark(target);
    }
    schedule();
  }
  const resize=win.ResizeObserver?new win.ResizeObserver(invalidateControls):null;
  const changes=new win.MutationObserver(invalidateControls);
  changes.observe(doc.documentElement,{attributes:true,attributeFilter:['data-theme']});
  if (engine?.root) changes.observe(engine.root,{attributes:true,attributeFilter:['data-theme','data-gf-quality','data-gf-renderer']});
  // During a window drag its optical presentation travels with it. Refresh
  // the affected idle controls once the container settles, not on every
  // transform. A moving control still samples the live stage independently.
  function trackWindow(item) {
    const host=item.thumb.closest('[data-gravity-window]');
    if(!host || !item.onStage) return;
    let group=windows.get(host);
    if(!group) {
      const observer=new win.MutationObserver(()=>{
        win.clearTimeout(group.timer);
        group.timer=win.setTimeout(()=>{
          if(disposed || doc.hidden || host.hidden) return;
          for(const cell of group.cells) if(cell.visible) dirty.add(cell);
          schedule();
        },100);
      });
      observer.observe(host,{attributes:true,attributeFilter:['style','hidden']});
      group={cells:new Set(),observer,timer:0};
      windows.set(host,group);
    }
    group.cells.add(item);
    item.host=host;
  }
  function unmount(item) {
    const {thumb,control,canvas,original,host}=item;
    dirty.delete(item); items.delete(thumb);
    resize?.unobserve(thumb); intersection?.unobserve(thumb);
    const cells=byControl.get(control);
    cells.delete(item);
    if(!cells.size) {
      resize?.unobserve(control);
      cells.observer.disconnect(); byControl.delete(control);
    }
    const group=windows.get(host);
    if(group) {
      group.cells.delete(item);
      if(!group.cells.size) {
        group.observer.disconnect(); win.clearTimeout(group.timer); windows.delete(host);
      }
    }
    canvas.remove();
    thumb.style.position=original;
  }
  function mount({thumb,control}) {
    if(!thumb || !control || !root.contains(thumb) || items.has(thumb)) return;
    const canvas=create();
    canvas.setAttribute('aria-hidden','true');
    const tab=thumb.classList.contains('gm-indicator');
    canvas.dataset.gfOptics=tab?'tab':control.type==='range'?'slider':'switch';
    Object.assign(canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',
      display:'block',pointerEvents:'none',borderRadius:'inherit'});
    const original=thumb.style.position;
    if (win.getComputedStyle(thumb).position==='static') thumb.style.position='relative';
    thumb.append(canvas);
    const rail=tab?null:thumb.parentElement.querySelector('.gm-track,.gm-switch-rail');
    const fill=rail?.querySelector('.gm-fill');
    // getComputedStyle returns a live declaration. Read its current resolved
    // properties at paint, including the switch's animated --gm-on colour.
    const item={thumb,control,canvas,tab,original,rail,fill,view:canvas.getContext('2d'),
      slider:control.type==='range',visible:true,onStage:!!engine?.root.contains(control),
      railStyle:rail && win.getComputedStyle(rail), fillStyle:fill && win.getComputedStyle(fill),
      inputStyle:control.type==='range' && win.getComputedStyle(control)};
    items.set(thumb,item); dirty.add(item);
    if(!tab) resize?.observe(thumb);
    intersection?.observe(thumb);
    if(!byControl.has(control)) {
      const group=new Set();
      group.observer=new win.MutationObserver(invalidateControls);
      group.observer.observe(control,{attributes:true,attributeFilter:['aria-checked','min','max','value','dir']});
      byControl.set(control,group);
      resize?.observe(control);
    }
    byControl.get(control).add(item);
    trackWindow(item);
  }
  function collect(records) {
    if(disposed || !records.length) return;
    // Ignore text-only mutations (e.g. live FPS labels) and our own canvas.
    const removed=new Set(),added=new Set();
    function visit(nodes,bucket) {
      for(const node of nodes) {
        if(node.nodeType!==1 || node.localName==='canvas')continue;
        if(node.matches(selector))bucket.add(node);
        if(node.childElementCount)for(const child of node.querySelectorAll(selector))bucket.add(child);
      }
    }
    for(const record of records) {
      visit(record.removedNodes,removed); visit(record.addedNodes,added);
    }
    for(const thumb of removed) {
      const item=items.get(thumb);
      if(item) unmount(item);
    }
    for(const thumb of added) if(root.contains(thumb) && !items.has(thumb)) mount({thumb,control:resolve(thumb)});
    schedule();
  }
  const tree=controls?null:new win.MutationObserver(collect);
  tree?.observe(root,{childList:true,subtree:true});
  function frame(event) {
    const item=items.get(event.detail?.thumb);
    if(item) dirty.add(item);
    else mark(event.target);
    schedule();
  }
  function paint(now) {
    tick=0;
    if(disposed||doc.hidden)return;
    const motion=root.closest('[data-gm-quality]')?.dataset.gmQuality;
    const quality=reduced.matches || forced.matches || motion==='static' ? 'static' :
      motion==='eco' ? 'eco' : engine?.root?.dataset.gfQuality || 'balanced';
    if(quality==='static') {
      if(renderer.mode!=='static') renderer.render({width:1,height:1,quality:'static',shapes:[]});
      for(const {canvas} of items.values()) {
        if(canvas.style.display!=='none')canvas.style.display='none';
        if(canvas.dataset.gfMode!=='static')canvas.dataset.gfMode='static';
      }
      dirty.clear();
      return;
    }
    const theme=engine?.theme ?? doc.documentElement.dataset.theme ?? 'dark';
    const light=theme==='light';
    let stage=null;
    const visible=[];
    for (const item of dirty) {
      const {thumb,control,slider}=item;
      if(!item.visible || !thumb.isConnected) continue;
      const box=thumb.getBoundingClientRect();
      if(!(box.width && box.height) || box.right<0 || box.left>win.innerWidth ||
          box.bottom<0 || box.top>win.innerHeight) continue;
      if(item.onStage && !stage) stage=sampleStage(engine);
      const track=(item.rail??control).getBoundingClientRect();
      const progress=parseFloat(thumb.style.getPropertyValue('--gm-progress'));
      let position=slider?clamp((control.valueAsNumber-Number(control.min||0))/
        Math.max(1e-8,Number(control.max||100)-Number(control.min||0)),0,1):
        +(control.getAttribute('aria-checked')==='true');
      if(item.rail || slider) {
        item.railColor=item.rail?item.railStyle.backgroundColor:light?'#bbb7ab':'#757671';
      }
      if(slider) {
        item.rtl=item.inputStyle.direction==='rtl';
        item.railHeight=item.rail?track.height:4;
        item.fillColor=item.fill?item.fillStyle.backgroundColor:light?'#a84422':'#ffb68f';
        // elasticSlider writes the exact same scalar to thumb and fill.
        if(Number.isFinite(progress)) position=clamp(progress,0,1);
        else if(item.fill && track.width>0) position=clamp(item.fill.getBoundingClientRect().width/track.width,0,1);
      }
      const center=box.left+box.width/2-track.left;
      const travel=item.last===undefined || now-item.at>130 ? 0 : center-item.last;
      const speed=clamp(parseFloat(thumb.style.getPropertyValue('--gm-speed')) || travel/24,-1,1);
      const pressure=clamp(parseFloat(thumb.style.getPropertyValue('--gm-pressure')) || 0,0,1);
      if (item.tab)position=clamp(center/Math.max(1,track.width),0,1);
      else if (!slider && Number.isFinite(progress)) position=clamp(progress,0,1);
      Object.assign(item,{box,track,position,last:center,at:now,travel,pressure,speed});
      visible.push(item);
    }
    dirty.clear();
    const dpr=quality==='eco'?.8:Math.min(win.devicePixelRatio||1,2);
    const material=engine?.current ?? materialAt('glass');
    if(!visible.length)return;
    // Use one size for every batch, including the sparse tail. Grow on
    // demand; shrink after a burst. Alternating tabs and sliders no longer
    // reallocate the GL buffer, texture and canvas every other frame.
    let demand=104;
    for(const item of visible) if(item.tab) demand=Math.max(demand,item.box.width>232?416:item.box.width>140?256:160);
    const count=Math.min(BATCH,visible.length);
    const reset=now-paintedAt>380;
    paintedAt=now;
    if(reset || demand>=atlasWidth || ++smallWidth>=5) {atlasWidth=demand;smallWidth=0;}
    if(reset || count>=rows || ++smallHeight>=5) {rows=count;smallHeight=0;}
    const W=atlasWidth,height=rows*H;
    if(atlas.width!==W)atlas.width=W;
    if(atlas.height!==height)atlas.height=height;
    for(let start=0;start<visible.length;start+=BATCH) {
      const batch=visible.slice(start,start+BATCH);
      const waves=[];
      const shapes=batch.map((item,slot)=>{
        paintTile(ctx,item,slot,stage,light,W);
        const x=W/2,y=slot*H+H/2;
        const width=Math.min(W-12,item.box.width),height=Math.min(H-12,item.box.height);
        if(Math.abs(item.speed)>.004) waves.push({x:x-Math.sign(item.speed)*.26*width,y,
          age:item.tab?.064:.038,strength:Math.min(.92,Math.abs(item.speed)*1.46)});
        return {x,y,width,height,radius:Math.min(width,height)/2,group:-1};
      });
      const success=renderer.render({width:W,height,dpr,quality,theme,shapes,waves,time:now/1000,
        material:{...material,opacity:.94,roughness:material.roughness*.45},backdrop:atlas,backdropRevision:++revision});
      batch.forEach(({canvas,view,slider,pressure},i)=>{
        const display=success?'block':'none';
        if(canvas.style.display!==display)canvas.style.display=display;
        if(canvas.dataset.gfMode!==renderer.mode)canvas.dataset.gfMode=renderer.mode;
        if(!success)return;
        const s=shapes[i];
        const rx=output.width/W, ry=output.height/height;
        const w=capacity(s.width*rx,canvas.width,16),h=capacity(s.height*ry,canvas.height,8);
        if(canvas.width===w && canvas.height===h) view.clearRect(0,0,w,h);
        else {
          if(canvas.width!==w)canvas.width=w;
          if(canvas.height!==h)canvas.height=h;
        }
        view.globalAlpha=slider?1-.19*pressure:1;
        view.drawImage(output,(s.x-s.width/2)*rx,(s.y-s.height/2)*ry,s.width*rx,s.height*ry,0,0,w,h);
      });
    }
  }
  function destroy() {
    if(disposed)return;
    disposed=true;
    cancelFrame(win,tick);
    intersection?.disconnect();
    resize?.disconnect();
    changes.disconnect();
    root.removeEventListener('gravity-motion-frame',frame);
    root.removeEventListener('input',frame);
    doc.removeEventListener('gravity-motion-quality',refresh);
    doc.removeEventListener('visibilitychange',refresh);
    reduced.removeEventListener('change',refresh);
    forced.removeEventListener('change',refresh);
    tree?.disconnect();
    for(const item of items.values())unmount(item);
    items.clear();
    dirty.clear();
    renderer.destroy();
    atlas.width=atlas.height=output.width=output.height=1;
  }
  root.addEventListener('gravity-motion-frame',frame);
  root.addEventListener('input',frame);
  doc.addEventListener('gravity-motion-quality',refresh);
  doc.addEventListener('visibilitychange',refresh);
  reduced.addEventListener('change',refresh);
  forced.addEventListener('change',refresh);
  refresh();
  return {renderer,refresh,destroy};
}
