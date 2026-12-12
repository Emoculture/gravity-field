/**
 * A single transparent field over a supplied, origin-clean backdrop.
 * CSS pixels / seconds, coordinates from the top left. The API never reads
 * DOM pixels. A changing image needs a new revision or a new source object.
 */
import { materialAt, QUALITIES } from './materials.js';
import { VERTEX } from './liquid-glass.js';
import { materialFragment, SHAPES, VERTICES, WAVES } from './material-renderer-shader.js';

const clamp = (x, lo=0, hi=1) => Math.min(hi, Math.max(lo,x));
const limit = {ultra:3400000, balanced:1550000, eco:410000, static:800000};
const newCanvas = canvas => canvas.ownerDocument.createElement('canvas');

function createPipeline(buffer, stats) {
  const gl=buffer.getContext('webgl2',{alpha:true, premultipliedAlpha:true, depth:false, stencil:false,antialias:false});
  if (!gl) return null;
  let program, triangle, texture, paths;
  const destroy = () => {
    if (!gl.isContextLost()) {
      gl.useProgram(null);
      if (texture) gl.deleteTexture(texture);
      if (paths) gl.deleteTexture(paths);
      if (triangle) gl.deleteBuffer(triangle);
      if (program) gl.deleteProgram(program);
    }
    texture=paths=triangle=program=null;
    stats.textures=stats.programs=stats.buffers=0;
  };
  const locations=new Map();
  function loc(name) {
    if (!locations.has(name)) locations.set(name,gl.getUniformLocation(program,name));
    return locations.get(name);
  }
  function set(name,...values) {
    const location=loc(name);
    if (location!==null) gl['uniform'+values.length+'f'](location,...values);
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
    for (const [type,src] of [[gl.VERTEX_SHADER,VERTEX],[gl.FRAGMENT_SHADER,materialFragment()]]) {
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
  } catch (error) {
    destroy();
    throw error;
  }

  stats.programs=stats.buffers=1;
  stats.textures=2;
  const boxes=new Float32Array(SHAPES*4), poses=new Float32Array(SHAPES*4);
  const activity=new Float32Array(SHAPES);
  const ripples=new Float32Array(WAVES*4), edges=new Float32Array(SHAPES*VERTICES*4);
  let source,revision,dimensions,sourceWidth,staging;
  function draw({w,h,width,height,shapes,waves,material:m,quality,light,pointer,backdrop,backdropRevision}) {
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
    let polygons=false;
    shapes.forEach(({x,y,width,height,radius,rotation=0,group=0,vertices,workActivity},i)=>{
      boxes.set([x,y,width/2,height/2],4*i);
      poses.set([Math.cos(rotation),Math.sin(rotation),vertices?-vertices.length:radius,group],4*i);
      activity[i]=workActivity;
      if (!vertices) return;
      polygons=true;
      vertices.forEach(([u,v],j)=>{
        const [u2,v2]=vertices[(j+1)%vertices.length];
        edges.set([(u-.5)*width,(v-.5)*height,(u2-u)*width,(v2-v)*height],4*(i*VERTICES+j));
      });
    });
    if (polygons) {
      gl.activeTexture(gl.TEXTURE1);
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,VERTICES,shapes.length,gl.RGBA,gl.FLOAT,edges);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.uniform1i(loc('gfCount'),shapes.length);
    gl.uniform4fv(loc('gfBox[0]'),boxes,0,4*shapes.length);
    gl.uniform4fv(loc('gfPose[0]'),poses,0,4*shapes.length);
    gl.uniform1fv(loc('gfWork[0]'),activity,0,shapes.length);
    gl.uniform1i(loc('gfRipples'),waves.length);
    if (waves.length) {
      waves.forEach(({x,y,age,strength=1},i)=>ripples.set([x,y,age,strength],4*i));
      gl.uniform4fv(loc('gfWave[0]'),ripples,0,4*waves.length);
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
    gl.drawArrays(gl.TRIANGLES,0,3);
    return true;
  }
  return {draw, destroy};
}

// No readback of user media on the CPU path. A lightweight geometric
// highlight and a clipped zoom replace the spectral optics. Static skips
// even the zoom. This path does not simulate liquid bridges.
function paintFallback(ctx, {shapes,backdrop,quality,material:m,light,width,height,waves}) {
  for (const {x,y,width:w,height:h,radius,rotation=0,vertices,workActivity} of shapes) {
    const opacity=m.opacity + .66 * workActivity * m.opacity * (1-m.opacity);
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
      const z=1+m.refraction*.23;
      ctx.globalAlpha=opacity;
      ctx.drawImage(backdrop,x*(1-z),y*(1-z),width*z,height*z);
    }
    const ink=m.tint.map(c=>Math.round(c*255)).join(',');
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
      ctx.arc(wave.x,wave.y,wave.age*235,0,Math.PI*2);
      ctx.lineWidth=4;
      ctx.strokeStyle='rgba('+ink+','+(.27*(wave.strength??1)*Math.exp(-2*wave.age))+')';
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
    this.stats={programs:0,textures:0,buffers:0,frames:0,uploads:0,shapes:0,waves:0,omitted:0,pixels:0};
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
    const visible=shapes.filter(s=>{
      if (!(s.width>0 && s.height>0 && Number.isFinite(s.x+s.y+s.width+s.height))) return false;
      const r=.5*Math.hypot(s.width,s.height)+36;
      return s.x+r>0 && s.y+r>0 && s.x-r<width && s.y-r<height;
    });
    const batch=visible.slice(0, Math.min(SHAPES,spec.maxShapes)).map(s=>{
      const vertices=s.vertices;
      if (vertices && (vertices.length<3 || vertices.length>VERTICES ||
          !vertices.every(p=>p.length===2 && Number.isFinite(p[0]+p[1]) && p.every(c=>c>=0 && c<=1)))) {
        throw RangeError('Gravity Field: expected 3–12 normalized convex polygon vertices');
      }
      return {...s,radius:clamp(s.radius??16,0,Math.min(s.width,s.height)/2),
        workActivity:Number.isFinite(s.workActivity)?clamp(s.workActivity):0};
    }).sort((a,b)=>(a.group??0)-(b.group??0));
    const active=quality==='static'?[]:waves.filter(f=>f.age>=0 && f.age<=2).slice(-(quality==='eco'?2:WAVES));
    const material=materialAt('glass',frame.material);
    const light=theme==='light';
    const data={...frame,material,w,h,light,quality,shapes:batch,waves:active};
    Object.assign(stats,{frames:stats.frames+1,pixels:w*h,shapes:batch.length,waves:active.length,omitted:visible.length-batch.length});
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
          if (!this.pipeline) {
            this.pipeline=createPipeline(this.buffer,stats);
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
    this.options={};
    this.mode='static';
  }
}
