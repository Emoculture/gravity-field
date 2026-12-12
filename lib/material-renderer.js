/**
 * A single transparent field over a supplied, origin-clean backdrop.
 * CSS pixels / seconds, coordinates from the top left. The API never reads
 * DOM pixels. A changing image needs a new revision or a new source object.
 */
import { materialAt, QUALITIES } from './materials.js';
import { VERTEX } from './liquid-glass.js';
import { resolveOpticalDepth, resolveOpticalLights, rippleProfile } from './optical-physics.js';
import { materialFragment, SHAPES, VERTICES, WAVES } from './material-renderer-shader.js';

import { createParticlePass } from './material-particle-pass.js';

const clamp = (x, lo=0, hi=1) => Math.min(hi, Math.max(lo,x));
const limit = {ultra:3400000, balanced:1550000, eco:410000, static:800000};
const newCanvas = canvas => canvas.ownerDocument.createElement('canvas');
const byGroup = (a,b) => a.group-b.group;

// One reusable, non-blocking timer. No polling loop while the field sleeps,
// no readPixels/finish and no invented duration on unsupported devices.
function makeTimer(gl,stats) {
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const query=ext && gl.createQuery();
  stats.gpuTimer=!!query;
  if(!query)return null;
  let pending=false, next=0;
  return {
    begin(){
      if(pending){
        if(!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE))return false;
        pending=false;
        if(gl.getParameter(ext.GPU_DISJOINT_EXT)) stats.gpuMs=null;
        else {
          const ns=gl.getQueryParameter(query,gl.QUERY_RESULT);
          if(Number.isFinite(ns) && ns>0){stats.gpuMs=ns/1e6;stats.gpuSamples++;}
          else stats.gpuMs=null;
        }
      }
      if(stats.frames<next)return false;
      gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
      next=stats.frames+8;
      return true;
    },
    end(){gl.endQuery(ext.TIME_ELAPSED_EXT);pending=true;},
    destroy(){gl.deleteQuery(query);}
  };
}

// The shadow's largest support is 18*1.5 + 7 CSS px. Add a derivative
// guard for neighbouring fragments. For a smooth min of width k, an input
// can only influence an output <= T if that input is <= T+k. Walk each
// sorted fusion group backwards, adding a bound on each remaining k. This
// is deliberately conservative, even for long chains of dissimilar lenses.
function makeRegions(gl,loc,stats) {
  const maxCols=10,maxRows=7;
  const mask=new Uint32Array(maxCols*maxRows),indices=new Int32Array(SHAPES);
  const count=loc('gfCount'),index=loc('gfIndex[0]');
  return function regions(boxes,poses,n,w,h,scale,merge) {
    const cols=Math.min(maxCols,Math.ceil(w/112)), rows=Math.min(maxRows,Math.ceil(h/112));
    const dx=Math.ceil(w/cols),dy=Math.ceil(h/rows);
    mask.fill(0);
    let margin=0;
    for(let i=n-1;i>=0;i--){
      const k=i*4, group=poses[k+3];
      const halfW=boxes[k+2],halfH=boxes[k+3];
      if(group<0 || i===n-1 || group!==poses[k+7]) margin=34+3/scale;
      if(group>=0 && i && group===poses[k-1])margin+=merge*clamp(Math.min(halfW,halfH),7,42);
      const c=Math.abs(poses[k]),s=Math.abs(poses[k+1]);
      const rx=halfW*c+halfH*s+margin,ry=halfH*c+halfW*s+margin;
      const x0=Math.max(0,Math.floor((boxes[k]-rx)*scale/dx));
      const y0=Math.max(0,Math.floor((boxes[k+1]-ry)*scale/dy));
      const x1=Math.min(cols,Math.ceil((boxes[k]+rx)*scale/dx));
      const y1=Math.min(rows,Math.ceil((boxes[k+1]+ry)*scale/dy));
      for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++) mask[y*cols+x]|=1<<i;
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    let last=0,num=0;
    // Merge consecutive equal masks both ways. Regions never overlap, so
    // there is no double-shading or alpha blending at region boundaries.
    for(let row=0;row<rows;row++) for(let col=0;col<cols;col++){
      const at=row*cols+col, bits=mask[at];
      if(!bits)continue;
      let right=col+1,bottom=row+1;
      while(right<cols&&mask[row*cols+right]===bits)right++;
      extend:while(bottom<rows){
        for(let x=col;x<right;x++)if(mask[bottom*cols+x]!==bits) break extend;
        mask.fill(0,bottom*cols+col,bottom*cols+right);
        bottom++;
      }
      if(bits!==last){
        num=0;
        for(let i=0;i<n;i++)if(bits & (1<<i))indices[num++]=i;
        gl.uniform1i(count,num);
        gl.uniform1iv(index,indices,0,num);
        last=bits;
      }
      const x=col*dx,y=row*dy,width=Math.min(w,right*dx)-x,height=Math.min(h,bottom*dy)-y;
      gl.scissor(x,h-y-height,width,height);
      gl.drawArrays(gl.TRIANGLES,0,3);
      stats.drawCalls++;
      stats.shadedPixels+=width*height;
      stats.fieldTests+=width*height*num;
      col=right-1;
    }
    gl.disable(gl.SCISSOR_TEST);
  };
}

function createPipeline(buffer, stats, advanced, styled) {
  const gl=buffer.getContext('webgl2',{alpha:true, premultipliedAlpha:true, depth:false, stencil:false,antialias:false});
  if (!gl) return null;
  let program, triangle, texture, paths, timer, particlePass, particleBlocked=false;
  const destroy = () => {
    particlePass?.destroy();particlePass=null;
    stats.particleProgram=stats.particleDraws=stats.particles=0;
    stats.particleStatus='idle';
    if (!gl.isContextLost()) {
      gl.useProgram(null);
      timer?.destroy();
      if (texture) gl.deleteTexture(texture);
      if (paths) gl.deleteTexture(paths);
      if (triangle) gl.deleteBuffer(triangle);
      if (program) gl.deleteProgram(program);
    }
    texture=paths=triangle=program=null;
    stats.textures=stats.programs=stats.buffers=0;
    stats.gpuMs=null;
    stats.gpuTimer=false;
  };
  const locations=new Map(), values=new Map();
  function loc(name) {
    if (!locations.has(name)) locations.set(name,gl.getUniformLocation(program,name));
    return locations.get(name);
  }
  function set(name,x,y,z,w) {
    const previous=values.get(name);
    if(previous && previous[0]===x && previous[1]===y && previous[2]===z && previous[3]===w)return;
    const location=loc(name);
    if(location===null)return;
    if(w!==undefined)gl.uniform4f(location,x,y,z,w);
    else if(z!==undefined)gl.uniform3f(location,x,y,z);
    else if(y!==undefined)gl.uniform2f(location,x,y);
    else gl.uniform1f(location,x);
    if(previous) {previous[0]=x;previous[1]=y;previous[2]=z;previous[3]=w;}
    else values.set(name,[x,y,z,w]);
  }
  function allocate(obj) {
    if (!obj) throw Error('Gravity Field: WebGL allocation failed');
    return obj;
  }
  function sampler(unit,smoothing) {
    gl.activeTexture(gl.TEXTURE0+unit);
    const t=allocate(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,smoothing?gl.LINEAR_MIPMAP_LINEAR:gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,smoothing?gl.LINEAR:gl.NEAREST);
    return t;
  }
  try {
    program=allocate(gl.createProgram());
    for (const [type,src] of [[gl.VERTEX_SHADER,VERTEX],[gl.FRAGMENT_SHADER,materialFragment(advanced,styled)]]) {
      const shader=allocate(gl.createShader(type));
      try {
        gl.shaderSource(shader,src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program,shader);
      } finally { gl.deleteShader(shader); }
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    triangle=allocate(gl.createBuffer());
    gl.bindBuffer(gl.ARRAY_BUFFER,triangle);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    const a=gl.getAttribLocation(program,'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
    paths=sampler(1,false);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,VERTICES,SHAPES);
    gl.uniform1i(loc('gfPath'),1);
    texture=sampler(0,true);
    gl.uniform1i(loc('uBack'),0);
    for (const [name,value] of Object.entries({
      uBevel:49, uRim:.55,uCaustic:.21,uInner:.12,uTopRefl:.2,uTopBase:.012,
      uRimWidth:.8,uFresnel:.1,uShadow:.36,uShadowSoft:18,uShadowOffset:7,
      uGlowBlob:1,uLightMix:.8,uSaturation:1.16,uBendCurve:1.34,uEdgeBand:.87,
      uBorderWidth:.77,uBorderAlpha:.57,uCssPx:1,uAroundBox:[0,0,1,1],uAroundScale:1,
      uHalf:[1,1],uLightDir:[-.6,-.8]
    })) set(name,...[value].flat());
    timer=makeTimer(gl,stats);
  } catch (error) {
    destroy();
    throw error;
  }

  stats.programs=stats.buffers=1;
  stats.textures=2;
  const boxes=new Float32Array(SHAPES*4), poses=new Float32Array(SHAPES*4);
  const styles=styled?new Float32Array(SHAPES*4):null, bends=styled?new Float32Array(SHAPES):null;
  const activity=new Float32Array(SHAPES);
  const ripples=new Float32Array(WAVES*4), edges=new Float32Array(SHAPES*VERTICES*4);
  const regions=makeRegions(gl,loc,stats);
  let source,revision,dimensions,sourceWidth,staging,previousCount=0;
  function write4(array,offset,x,y,z,w) {
    x=Math.fround(x);y=Math.fround(y);z=Math.fround(z);w=Math.fround(w);
    if(array[offset]===x && array[offset+1]===y && array[offset+2]===z && array[offset+3]===w)return false;
    array[offset]=x;array[offset+1]=y;array[offset+2]=z;array[offset+3]=w;
    return true;
  }
  function draw({w,h,width,height,shapes,waves,material:m,quality,light,pointer,backdrop,backdropRevision,depth,lights,ripple,particles}) {
    if (gl.isContextLost()) return false;
    if (buffer.width!==w || buffer.height!==h) {
      buffer.width=w; buffer.height=h;
      gl.viewport(0,0,w,h);
    }
    const sw=backdrop.videoWidth||backdrop.naturalWidth||backdrop.width;
    const sh=backdrop.videoHeight||backdrop.naturalHeight||backdrop.height;
    const size=sw+'x'+sh;
    if (source!==backdrop || revision!==backdropRevision || dimensions!==size) {
      // Draw into a staging canvas for ImageBitmap (ignores UNPACK_FLIP_Y_WEBGL),
      // very large inputs, and CanvasImageSource types not accepted by WebGL.
      let input=backdrop;
      if (!sw || !sh || sw*sh>8000000 || Math.max(sw,sh)>4096 ||
          ['ImageBitmap','VideoFrame','SVGImageElement'].includes(input.constructor.name)) {
        const scaled=staging??=newCanvas(buffer);
        if (scaled.width!==w || scaled.height!==h) { scaled.width=w; scaled.height=h; }
        else scaled.getContext('2d').clearRect(0,0,w,h);
        scaled.getContext('2d').drawImage(input,0,0,w,h);
        input=scaled;
      }
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
      try {
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,input);
        gl.generateMipmap(gl.TEXTURE_2D);
      } catch(error) {
        staging=null;
        throw error;
      } finally {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
      }
      source=backdrop; revision=backdropRevision; dimensions=size;
      sourceWidth=input===backdrop?sw:w;
      stats.uploads++;
    }
    let first=SHAPES,last=-1,boxDirty=shapes.length>previousCount,poseDirty=boxDirty,workDirty=boxDirty,styleDirty=boxDirty;
    for(let i=0;i<shapes.length;i++){
      const {x,y,width,height,radius,rotation=0,group=0,vertices,workActivity,surfaceTheme}=shapes[i];
      if(write4(boxes,4*i,x,y,width/2,height/2))boxDirty=true;
      if(write4(poses,4*i,Math.cos(rotation),Math.sin(rotation),vertices?-vertices.length:radius,group))poseDirty=true;
      const work=Math.fround(workActivity);
      if(activity[i]!==work){activity[i]=work;workDirty=true;}
      if(styled){
        const {tint=m.tint,opacity=m.opacity,refraction=m.refraction}=surfaceTheme??{};
        if(write4(styles,4*i,...tint,opacity))styleDirty=true;
        const bend=Math.fround(refraction);
        if(bends[i]!==bend){bends[i]=bend;styleDirty=true;}
      }
      if(!vertices)continue;
      for(let j=0;j<vertices.length;j++){
        const [u,v]=vertices[j];
        const [u2,v2]=vertices[(j+1)%vertices.length];
        if(write4(edges,4*(i*VERTICES+j),(u-.5)*width,(v-.5)*height,(u2-u)*width,(v2-v)*height)){
          first=Math.min(first,i);last=i;
        }
      }
    }
    if (last>=first) {
      gl.activeTexture(gl.TEXTURE1);
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,first,VERTICES,last-first+1,gl.RGBA,gl.FLOAT,edges,first*VERTICES*4);
      gl.activeTexture(gl.TEXTURE0);
      stats.geometryUploads++;
    }
    if(boxDirty)gl.uniform4fv(loc('gfBox[0]'),boxes,0,4*shapes.length);
    if(poseDirty)gl.uniform4fv(loc('gfPose[0]'),poses,0,4*shapes.length);
    if(workDirty)gl.uniform1fv(loc('gfWork[0]'),activity,0,shapes.length);
    if(styled&&styleDirty){
      gl.uniform4fv(loc('gfTintCoverage[0]'),styles,0,4*shapes.length);
      gl.uniform1fv(loc('gfSurfaceBend[0]'),bends,0,shapes.length);
    }
    previousCount=shapes.length;
    gl.uniform1i(loc('gfRipples'),waves.length);
    if (waves.length) {
      for(let i=0;i<waves.length;i++){
        const {x,y,age,strength=1}=waves[i];
        write4(ripples,4*i,x,y,age,strength*ripple.amplitude);
      }
      gl.uniform4fv(loc('gfWave[0]'),ripples,0,4*waves.length);
      if(advanced)set('gfRippleProfile',ripple.speed,ripple.damping,2*Math.PI/ripple.wavelength,1/(ripple.width*ripple.width));
    }
    if(advanced){
      gl.uniform1i(loc('gfLayerCount'),depth?.layers.length??0);
      if(depth?.layers.length) {
        set('gfDepth',depth.thickness,...depth.shift);
        depth.layers.forEach((layer,i)=>{
          set('gfLayer['+i+']',layer.depth,layer.refraction,layer.dispersion,layer.reflectivity);
          set('gfLayerOpacity['+i+']',layer.opacity);
        });
      }
      gl.uniform1i(loc('gfLightCount'),lights.length);
      lights.forEach((lamp,i)=>{
        set('gfLamp['+i+']',...lamp.vec,lamp.radius,lamp.intensity);
        set('gfLampColor['+i+']',...lamp.color);
      });
    }
    const dpr=w/width;
    set('uSize',w,h); set('uUnit',dpr); set('uDevicePx',1/dpr);
    set('uSurface',...(light?[.91,.92,.95]:[.052,.053,.065]));
    const metal=m.metallic;
    const wash=light ? m.tint : m.tint.map(n=>n*.16);
    set('uColor',...wash); set('uFrost',.105+metal*.27+m.roughness*.18);
    set('gfOpacity',m.opacity);
    set('uBorder',...m.tint);
    set('uMag',.33*m.refraction); set('uRefract',45*m.refraction);
    set('uDisp',quality==='eco'?0:m.dispersion);
    set('uBlurShift',Math.log2(Math.max(.01,sourceWidth/width)));
    set('uBlurCenter',m.roughness*3.4); set('uBlurEdge',.7+m.roughness*2.7);
    set('gfOptic',m.merge,m.refraction,+light,metal);
    if (pointer) {
      const dx=pointer.x-width/2,dy=pointer.y-height/2;
      const len=Math.max(1,Math.hypot(dx,dy));
      set('uLightDir',dx/len,dy/len);
      set('uLight',pointer.x,pointer.y,135,.19);
    } else {
      set('uLightDir',-.6,-.8); set('uLight',0,0,1,0);
    }
    const timed=timer?.begin();
    try {
      regions(boxes,poses,shapes.length,w,h,dpr,m.merge);
      if(particles?.length&&!particleBlocked){
        try {
          particlePass??=createParticlePass(gl);
          stats.particleProgram=1;
          stats.particles=particlePass.draw({sprites:particles,shapes,boxes,poses,width,height,quality,tint:m.tint,light});
          stats.particleDraws=stats.particles?1:0;
          stats.particleStatus=stats.particles?'webgl2':'idle';
        } catch {
          particlePass?.destroy();particlePass=null;particleBlocked=true;
          stats.particleProgram=0;stats.particleStatus='unavailable';
        } finally {
          gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,triangle);
        }
      } else if(particleBlocked&&particles?.length)stats.particleStatus='unavailable';
    } finally {if(timed)timer.end();}
    return true;
  }
  return {draw, destroy, advanced, styled};
}

// No readback of user media on the CPU path. A lightweight geometric
// highlight and a clipped zoom replace the spectral optics. Static skips
// even the zoom. This path does not simulate liquid bridges.
function paintFallback(ctx, {shapes,backdrop,quality,material:m,light,width,height,waves,ripple}) {
  for (const {x,y,width:w,height:h,radius,rotation=0,vertices,workActivity,surfaceTheme} of shapes) {
    const base=surfaceTheme?.opacity??m.opacity;
    const opacity=base + .66 * workActivity * base * (1-base);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(rotation);
    const path=new Path2D();
    if (vertices) {
      for(const [u,v] of vertices) path.lineTo((u-.5)*w,(v-.5)*h);
      path.closePath();
    } else path.roundRect(-w/2,-h/2,w,h,radius);
    ctx.save();
    ctx.clip(path);
    ctx.rotate(-rotation);
    ctx.translate(-x,-y);
    if (quality!=='static' && backdrop) {
      const z=1+(surfaceTheme?.refraction??m.refraction)*.23;
      ctx.globalAlpha=opacity;
      ctx.drawImage(backdrop,x*(1-z),y*(1-z),width*z,height*z);
    }
    const ink=(surfaceTheme?.tint??m.tint).map(c=>Math.round(c*255)).join(',');
    ctx.globalAlpha=opacity;
    const gradient=ctx.createLinearGradient(x,y-h/2,x,y+h/2);
    gradient.addColorStop(0,'rgba('+ink+',.53)');
    gradient.addColorStop(.24,light?'#ffffff42':'#12172744');
    gradient.addColorStop(.8,light?'#eef4ff59':'#12172766');
    gradient.addColorStop(1,'rgba('+ink+',.4)');
    ctx.fillStyle=gradient;
    ctx.fillRect(0,0,width,height);
    for(const wave of waves) {
      ctx.beginPath();
      ctx.arc(wave.x,wave.y,wave.age*ripple.speed,0,Math.PI*2);
      ctx.lineWidth=4;
      ctx.strokeStyle='rgba('+ink+','+clamp(.27*(wave.strength??1)*ripple.amplitude*Math.exp(-(ripple.damping+.32)*wave.age))+')';
      ctx.stroke();
    }
    if(workActivity>0) {
      ctx.globalAlpha=(light?.22:.42)*workActivity*opacity;
      ctx.fillStyle=light?'#756d65':'#0a0c10';
      ctx.fillRect(0,0,width,height);
    }
    ctx.restore();
    ctx.lineWidth=1.35;
    ctx.strokeStyle=light?'#ffffffec':'#f0f8ffa6';
    ctx.stroke(path);
    ctx.restore();
  }
}

export class MaterialRenderer {
  constructor(canvas, options={}) {
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d');
    this.options=options;
    this.mode='static';
    this.buffer=newCanvas(canvas);
    // Keep a compact numerical snapshot instead of copying application data
    // (events, IDs, handlers, etc.) into 32 temporary objects every frame.
    this.slots=Array.from({length:SHAPES},()=>({}));
    this.batch=[];
    this.activeWaves=[];
    this.stats={programs:0,textures:0,buffers:0,frames:0,uploads:0,shapes:0,waves:0,omitted:0,pixels:0,
      gpuTimer:false,gpuSamples:0,gpuMs:null,geometryUploads:0,drawCalls:0,shadedPixels:0,fieldTests:0,
      particles:0,particleDraws:0,particleProgram:0,particleStatus:'idle'};
    this.lost=e=>{
      e.preventDefault();
      this._free();
      this.blocked=true;
      this.mode='canvas2d';
      this.options.onInvalidate?.();
    };
    this.restored=()=>{
      this.blocked=false;
      this.options.onInvalidate?.();
    };
    this.buffer.addEventListener('webglcontextlost',this.lost);
    this.buffer.addEventListener('webglcontextrestored',this.restored);
  }

  _free() {
    this.pipeline?.destroy();
    this.pipeline=null;
  }

  render(frame) {
    const {ctx,canvas,stats}=this;
    const {width,height,dpr=1,quality='balanced',theme='dark',backdrop,shapes=[],waves=[]}=frame;
    if (!ctx || !(width>0 && height>0)) return false;
    const spec=QUALITIES[quality] || QUALITIES.balanced;
    const scale=Math.min(dpr||1,spec.dpr,Math.sqrt((limit[quality]||limit.balanced)/(width*height)),4096/Math.max(width,height));
    const w=Math.max(1,Math.round(width*scale)), h=Math.max(1,Math.round(height*scale));
    if (canvas.width!==w || canvas.height!==h) { canvas.width=w; canvas.height=h; }
    ctx.clearRect(0,0,w,h);
    const batch=this.batch, active=this.activeWaves, capacity=Math.min(SHAPES,spec.maxShapes);
    const previous=batch.length;
    let visible=0;
    batch.length=active.length=0;
    for (const s of shapes) {
      if (!(s.width>0 && s.height>0 && Number.isFinite(s.x+s.y+s.width+s.height))) continue;
      const r=.5*Math.hypot(s.width,s.height)+36;
      if(s.x+r<=0 || s.y+r<=0 || s.x-r>=width || s.y-r>=height)continue;
      if(++visible>capacity)continue;
      const vertices=s.vertices;
      if (vertices && (vertices.length<3 || vertices.length>VERTICES ||
          !vertices.every(p=>p.length===2 && Number.isFinite(p[0]+p[1]) && p.every(c=>c>=0 && c<=1)))) {
        throw RangeError('Gravity Field: expected 3–12 normalized convex polygon vertices');
      }
      const slot=this.slots[batch.length];
      slot.id=s.id;slot.x=s.x;slot.y=s.y;slot.width=s.width;slot.height=s.height;
      slot.radius=clamp(s.radius??16,0,Math.min(s.width,s.height)/2);
      slot.rotation=s.rotation??0;slot.vertices=vertices;slot.group=s.group??0;
      slot.workActivity=Number.isFinite(s.workActivity)?clamp(s.workActivity):0;
      slot.surfaceTheme=s.surfaceTheme;
      batch.push(slot);
    }
    for(let i=batch.length;i<previous;i++)this.slots[i].vertices=this.slots[i].id=this.slots[i].surfaceTheme=undefined;
    batch.sort(byGroup);
    const optical=frame.opticalPhysics;
    const ripple=rippleProfile(frame.materialId,optical?.ripple);
    if(quality!=='static' && ripple?.amplitude){
      const maxWaves=quality==='eco'?2:WAVES;
      for(let i=waves.length-1;i>=0 && active.length<maxWaves;i--){
        const wave=waves[i];
        // The default lifetime and draw budget are unchanged; malformed
        // origins/powers cannot poison all field fragments with NaN.
        if(wave.age>=0 && wave.age<=2 && Number.isFinite(wave.x+wave.y) &&
           (wave.strength==null||Number.isFinite(wave.strength)))active.push(wave);
      }
      active.reverse();
    }
    const material=materialAt('glass',frame.material);
    const light=theme==='light';
    const depth=resolveOpticalDepth(optical?.depth,quality,frame.pointer,width,height);
    const lights=resolveOpticalLights(optical?.light,quality,frame.pointer);
    const advanced=!!(depth?.layers.length||lights.length||(optical?.ripple&&ripple?.amplitude));
    const styled=batch.some(s=>s.surfaceTheme);
    const data={...frame,material,w,h,light,quality,shapes:batch,waves:active,depth,lights,ripple,particles:quality==='static'?[]:frame.particles};
    Object.assign(stats,{frames:stats.frames+1,shadedPixels:0,fieldTests:0,drawCalls:0,pixels:w*h,shapes:batch.length,waves:active.length,omitted:visible-batch.length,particles:0,particleDraws:0,particleStatus:'idle'});
    if (quality==='static') {
      this._free();
      this.mode='static';
    } else {
      this.mode='canvas2d';
      // Do not retry a rejected texture on every physics tick. Changing its
      // source or version permits recovery without remounting the stage.
      const refused=this.refused && this.refused.source===backdrop && this.refused.revision===frame.backdropRevision;
      if (!this.blocked && !refused) {
        this.refused=null;
        try {
          // Compile the old fast path for legacy apps/atlases. Upgrade once
          // when a host first enables an optical pass; subsequent editing
          // only updates uniforms, never the program or asset textures.
          if(this.pipeline&&((advanced&&!this.pipeline.advanced)||(styled&&!this.pipeline.styled))){
            data.advanced=advanced||this.pipeline.advanced;data.styled=styled||this.pipeline.styled;this._free();
          }
          if (!this.pipeline) {
            this.pipeline=createPipeline(this.buffer,stats,data.advanced??advanced,data.styled??styled);
            this.blocked=!this.pipeline;
          }
          if (!backdrop) {
            // Neutral source when the host only wants highlights.
            if (!this.neutral || this.neutral.light!==light) {
              this.neutral=newCanvas(canvas);
              this.neutral.light=light;
              this.neutral.width=this.neutral.height=2;
              const neutral=this.neutral.getContext('2d');
              neutral.fillStyle=light?'#e1e6ee':'#161923';
              neutral.fillRect(0,0,2,2);
            }
            data.backdrop=this.neutral;
          }
          if (this.pipeline && (!batch.length || this.pipeline.draw(data))) {
            if (batch.length) ctx.drawImage(this.buffer,0,0);
            this.mode='webgl2';
            return true;
          }
        } catch(error) {
          if (error.name==='SecurityError' || error.name==='InvalidStateError') {
            this.refused={source:backdrop,revision:frame.backdropRevision};
          } else {
            this._free();
            this.blocked=true;
          }
          this.options.onError?.(error);
          if (!this.options.onError) console.warn('Gravity Field: Canvas2D fallback',error);
        }
      }
    }
    ctx.save();
    stats.gpuMs=null;
    if(data.particles?.length)stats.particleStatus='unavailable';
    ctx.scale(w/width,h/height);
    try { paintFallback(ctx,this.refused?{...data,backdrop:null}:data); }
    finally { ctx.restore(); }
    return true;
  }

  destroy() {
    if (!this.buffer) return;
    this.buffer.removeEventListener('webglcontextlost',this.lost);
    this.buffer.removeEventListener('webglcontextrestored',this.restored);
    this._free();
    this.buffer.width=this.buffer.height=1;
    this.ctx?.clearRect(0,0,this.canvas.width,this.canvas.height);
    this.ctx=this.buffer=this.neutral=this.refused=null;
    this.slots.length=this.batch.length=this.activeWaves.length=0;
    this.options={};
    this.mode='static';
  }
}
