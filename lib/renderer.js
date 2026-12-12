/**
 * Gravity Field · magnetic glass adapter.
 * As in QuietMix, paint the actual substrate once and send it as a texture to
 * Liquid Glass. Keep the DOM, event handlers and simulation off the GL canvas.
 * The two specimens share one pass: even through a neck there is one normal.
 */
import { VERTEX, FRAGMENT } from './liquid-glass.js';

const saturate = n => Math.min(1, Math.max(0, n));
const createCanvas = () => document.createElement('canvas');

// Specialize the stock Liquid Glass fragment for two clear lenses. The original
// strings stay intact, and the compiler strips branches for unused materials.
function fieldFragment() {
  let src = FRAGMENT;
  const patch = (needle, value) => {
    if (!src.includes(needle)) throw Error('Liquid Glass: unexpected shader revision');
    src = src.replace(needle, value);
  };
  patch('out vec4 outColor;', `
out vec4 outColor;
uniform vec3 uWave;
uniform vec4 uField; // time, sound, refraction, light theme
uniform vec2 uFlatten;
#define uTextured 1.0
#define uDropCount 0.0
#define uNearCount 0.0
#define uFrostPass vec4(0.0,1.0,0.0,0.0)
#define uFrostBlur 0.0
#define uBlobLine vec4(0.0)
#define uBlobNeck vec2(0.0)
#define uBlobFade vec2(0.0)
#define uDrop vec3(0.0)
#define uRadial vec2(0.0)
#define uBezel vec4(0.0)
#define uBand 0.0
#define uGlow vec4(0.0)
#define uMirror vec4(0.0,0.0,12.0,0.0)
#define uSeen vec4(0.0)
#define uUnder vec2(0.0,1.0)
#define uBounce vec2(1.0,0.0)
#define uOutlineWidth 0.0
#define uOutline vec4(0.0)
#define uGlowHalo vec2(0.0)
#define uFall 1.0
#define uBlobMat vec4(0.0)
#define uBlobLook vec4(0.0)
#define uBodyX 0.0

// The two lenses have the same material. Stretch along the pressure axis
// while preserving area. Evaluate the original roundRect and melt in rest space.
vec2 flattenLens(vec2 p, float squeeze) {
  return p * vec2(1.0 / squeeze, squeeze);
}
// Travelling packet: signed radial slope, not an overlay animation.
vec3 ripple(vec2 p) {
  if (uWave.z < 0.0 || uWave.z > 1.5) return vec3(0.0);
  vec2 dr = p - uWave.xy;
  float r = length(dr);
  float q = r - uWave.z * 225.0;
  float envelope = exp(-q*q*0.00084 - 1.92*uWave.z) * smoothstep(0.0,6.0,r);
  return vec3(dr / max(0.001,r) * cos(0.30*q),sin(0.30*q)) * envelope;
}`);
  patch('float body = bodyRect(p - vec2(uBodyX, 0.0), uCorners);',
        'float body = bodyRect(flattenLens(p,uFlatten.x), uCorners);');
  patch('return melt(roundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x), s, blobSoft(p));',
        'return melt(roundRect(flattenLens(p-uBlob.xy,uFlatten.y), uBlob.zw, uBlobShape.x), s, blobSoft(p));');
  patch('float dist = shape(local);', `
  float dist = shape(local);
  vec3 wave = ripple(local);
  vec3 fieldBack = backdrop(toUv(local + uCenter + wave.xy * 5.0 * uField.z),0.0)
     + vec3(0.24,0.21,0.16)*wave.z;
  float da = length(flattenLens(local,uFlatten.x)) - uHalf.x;
  float db = length(flattenLens(local-uBlob.xy,uFlatten.y)) - uBlob.z;
  float lobe = smoothstep(-max(0.6,uBlobShape.y),max(0.6,uBlobShape.y),da-db);
  vec2 arm = local - lobe*uBlob.xy;`);
  patch('float ny = local.y / uHalf.y;', 'float ny = arm.y / mix(uHalf.y,uBlob.w,lobe);');
  patch('float nx = (local.x - uBodyX) / uHalf.x;', 'float nx = arm.x / mix(uHalf.x,uBlob.z,lobe);');
  patch('float ly = local.y;', 'float ly = arm.y;');
  patch('vec4 outsideCol = vec4(0.0, 0.0, 0.0, 1.0 - dim(1.0 - sh));',
        'vec4 outsideCol = vec4(fieldBack * dim(1.0 - sh),1.0);');
  patch('if (uBlobShape.y > 0.0) lit = 1.0 - smoothstep(-2.0, 8.0, bodyRect(local - vec2(uBodyX, 0.0), uCorners));',
        '// Both sides of the fused glass take the same light.');
  patch('vec3 normal = normalize(vec3(-grad * 42.0 * scale, 1.0));', `
  vec3 normal = normalize(vec3(-grad * 42.0 * scale + wave.xy * 1.35, 1.0));`);
  patch('vec2 magnified = local / (uMag * h + 1.0);',
        'vec2 magnified = local - arm + arm / (uMag * h + 1.0);');
  patch('float split = uDisp * 0.35 * (1.0 - own);', `
    // The light path bends with the normal of the ripple as well as the rim.
    bend += wave.xy * (15.0*uField.z) + uField.y*dir*sin(dist*.21+uField.x*12.0)*3.2;
    float split = uDisp * 0.35 * (1.0 - own);`);
  patch('// Bordered body (outline buttons): a flat line just inside the edge.', `
  // Two rectangular softboxes and one grazing copper/green reflection.
  // Normalized depth, not distance from a center, also lights the neck.
  float inset = clamp(-dist/60.0, 0.0, 1.0);
  vec3 tint = mix(vec3(1.,.55,.29),vec3(.67,.91,.56),lobe);
  float overhead = max(0.,dot(dir, normalize(vec2(-.42,-.9) + .21*lightDir)));
  float backlight = max(0.,dot(dir, normalize(vec2(.54,.89)-.15*lightDir)));
  float key = pow(overhead,5.);
  float sheen = pow(backlight,4.);
  float coat = exp(-pow(abs(inset - .103 - .032*overhead)*21.,2.));
  float soft = exp(-inset*6.);
  float line = exp(-pow(abs(inset - .032)*62.,2.));
  float drift = sin(2.2*dir.x+uField.x*.8)*.04;
  // Darken the core just enough for the native label to stay legible.
  glass *= 1.0 - smoothstep(.08,.57,inset) * (.17 + uField.w*.51);
  glass = mix(glass,glass*tint,0.26);
  glass += tint * ((.15+.45*sheen+.26*key+drift+uField.y*.25)*soft + (.08+.41*sheen)*coat);
  glass += vec3(1.,.97,.94) * ((.075+.8*key+.68*sheen)*line + .46*coat*key + .14*key*(1.-inset));
  glass += tint * (.26*wave.z+.12*length(wave.xy));
  // Bordered body (outline buttons): a flat line just inside the edge.`);
  patch('outColor = fg + col * (1.0 - fg.a);', 'outColor = col;');
  return src;
}

// Stationary magnetic filaments make optical displacement measurable. Their
// texture is rebuilt only on theme, quality or stage-size changes.
function paintSubstrate(canvas, width, height, light) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(canvas.width/width, 0, 0, canvas.height/height, 0, 0);
  ctx.fillStyle = light ? '#e5ddcf' : '#101312';
  ctx.fillRect(0,0,width,height);
  const glow = (x,y,r,color) => {
    const grad = ctx.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,color); grad.addColorStop(1,color.slice(0,7)+'00');
    ctx.fillStyle=grad; ctx.fillRect(0,0,width,height);
  };
  glow(.32*width,.51*height,width*.48,light?'#e1a074ad':'#8c4c2b9c');
  glow(.71*width,.55*height,width*.46,light?'#b2c39da0':'#5269479f');
  // Fine registration marks, visible through the lenses.
  ctx.fillStyle=light?'#634b3438':'#ffedd438';
  const step = Math.max(13,Math.round(Math.min(width,height)/18));
  for (let i=width/2%step;i<width;i+=step)
    for (let j=height/2%step;j<height;j+=step) ctx.fillRect(i,j,1,1);
  const g=ctx.createLinearGradient(0,0,width,0);
  ['00','6c','bf','90','c4','77','00'].forEach((alpha,i)=>{
    const c = i<3?(light?'#85492d':'#ffc393'):i===3?(light?'#83664c':'#f6dfc9'):(light?'#506b41':'#d0efbf');
    g.addColorStop(i/6,c+alpha);
  });
  ctx.strokeStyle=g;
  for(let i=-54;i<=54;i++){
    const f=i/54, t=f*f;
    ctx.globalAlpha=(.57-.4*t)*(.81+.19*Math.cos(i*.84));
    ctx.lineWidth=i%8===0?1.12:.64;
    ctx.beginPath();
    for(let x=0;x<=width+3;x+=3){
      const u=x/width;
      const waist=Math.exp(-((u-.5)**2)*26);
      const y=.5+(.105+.12*t)*Math.sin(u*7.7+.66)+.054*Math.sin(u*13+2*f)
        +f*(.67-.47*waist)+.055*Math.cos(8*f+6*u);
      ctx.lineTo(x,height*y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha=1;
}

function buildGPU(canvas) {
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false});
  if (!gl) return null;
  const program=gl.createProgram();
  for(const [kind,source] of [[gl.VERTEX_SHADER,VERTEX],[gl.FRAGMENT_SHADER,fieldFragment()]]){
    const shader=gl.createShader(kind);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    const logs=gl.getAttachedShaders(program).map(s=>gl.getShaderInfoLog(s));
    gl.deleteProgram(program);
    throw Error('Gravity Field: '+logs.join(' '));
  }
  gl.useProgram(program);
  const vertexBuffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,vertexBuffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const a=gl.getAttribLocation(program,'a');
  gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  const tex=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  const loc=new Map();
  function set(key,...values) {
    if(!loc.has(key)) loc.set(key,gl.getUniformLocation(program,key));
    const u=loc.get(key);
    if(u!==null) gl['uniform'+values.length+'f'](u,...values);
  }
  const defaults={
    uBevel:58,uRim:.56,uCaustic:.17,uInner:.15,uTopRefl:.25,uTopBase:.02,
    uRimWidth:.83,uFresnel:.09,uShadow:.39,uShadowSoft:26,uShadowOffset:9,
    uLightMix:.72,uColor:[.09,.1,.09],uBorder:[1,.97,.92],uBorderAlpha:.57,
    uGlowBlob:1,uBlurCenter:.16,uBlurEdge:1.55,uSaturation:1.25,uBendCurve:1.38,
    uEdgeBand:.87,uAroundBox:[0,0,1,1],uAroundScale:1
  };
  for (const [k,v] of Object.entries(defaults)) set(k,...[v].flat());
  return {
    destroy(){gl.deleteTexture(tex);gl.deleteBuffer(vertexBuffer);gl.deleteProgram(program)},
    draw(frame) {
      if(gl.isContextLost()) return false;
      const {background,a,b,radius:r,flatten,radii,bridge,ratio,light,time,sound,refraction:k,pointer,wave,changed}=frame;
      if (changed) {
        canvas.width=background.width; canvas.height=background.height;
        gl.viewport(0,0,canvas.width,canvas.height);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,background);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      const unit=r/60, scale=unit*ratio;
      const ra=radii[0]/unit, rb=radii[1]/unit;
      const [x,y]=a, px=(pointer?.[0]??x-r)-x, py=(pointer?.[1]??y-r)-y;
      const len=Math.max(1,Math.hypot(px,py));
      set('uSize',canvas.width,canvas.height);
      set('uCenter',x/unit,y/unit);
      set('uUnit',scale);set('uDevicePx',1/scale);set('uCssPx',1/unit);
      set('uHalf',ra,ra);set('uCorners',ra,ra,ra,ra);
      set('uBlob',(b[0]-x)/unit,(b[1]-y)/unit,rb,rb);
      set('uBlobShape',rb,bridge/unit);
      set('uFlatten',...flatten);
      set('uField',time,sound,k,+light);
      set('uLightDir',px/len,py/len);
      set('uLight',px/unit,py/unit,100,pointer ? .16 : 0);
      set('uRefract',45*k);set('uMag',.74*k);set('uDisp',.18*k);
      set('uFrost',light?.15:.07); set('uBorderWidth',.72/unit);
      set('uBlurShift',Math.log2(scale/2.27));
      if(wave) set('uWave',(wave[0]-x)/unit,(wave[1]-y)/unit,wave[2]);
      else set('uWave',0,0,-1);
      gl.drawArrays(gl.TRIANGLES,0,3);
      return true;
    }
  };
}

/** One instance per stage; positions are CSS pixels, time is in seconds.
 * A missing b gives a single movable lens. draw() does not schedule frames.
 */
export class GravityRenderer {
  constructor(canvas) {
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d',{alpha:false});
    this.background=createCanvas();
    this.buffer=createCanvas();
    this.mode='canvas2d';
    this._init=()=>{
      this.sizeKey=null;
      try {
        this.gpu=buildGPU(this.buffer);
        if(this.gpu) this.mode='webgl2';
      } catch(error) {
        console.warn('Using Gravity Field CPU renderer:',error);
      }
    };
    this._lost=event=>{
      event.preventDefault(); this.gpu=null; this.mode='canvas2d'; this.sizeKey=null;
    };
    this.buffer.addEventListener('webglcontextlost',this._lost);
    this.buffer.addEventListener('webglcontextrestored',this._init);
    this._init();
  }

  draw({width,height,dpr=1,a,b,radius=60,bond=0,time=0,pointer=null,wave=null,sound=0,
        refraction=.76,theme='dark',quality='full',pressure=[0,0],grow=[1,1]}) {
    if(!this.ctx || !(width>0 && height>0 && radius>0) || !a) return false;
    const light=theme==='light', eco=quality==='eco';
    const ratio=Math.max(.1,Math.min(dpr||1,eco?.90:2,this.gpu?2:1,Math.sqrt((eco?380000:2300000)/(width*height))));
    const w=Math.max(1,Math.round(width*ratio)), h=Math.max(1,Math.round(height*ratio));
    const key=[w,h,light].join(':');
    const changed=this.sizeKey!==key;
    if(changed){
      this.canvas.width=this.background.width=w;
      this.canvas.height=this.background.height=h;
      paintSubstrate(this.background,width,height,light);
      this.sizeKey=key; this.pixels=null;
    }
    const radii=[0,1].map(i=>radius*Math.max(.2,grow[i]??1)*(1-.052*pressure[i]+.031*sound));
    const flatten=[0,1].map(i=>1+.102*pressure[i]);
    const frame={background:this.background,ratio,changed,radii,flatten,light,time,sound,
      refraction:saturate(refraction),pointer,wave,a,b:b||[-6*radius,-6*radius],
      radius,bridge:radius*(.37+1.05*saturate(bond))};
    if(this.gpu?.draw(frame)){
      this.ctx.drawImage(this.buffer,0,0);
    }else{
      this.pixels??=this.background.getContext('2d').getImageData(0,0,w,h);
      paintCPU(this.ctx,this.pixels,frame);
    }
    return true;
  }

  destroy() {
    this.buffer.removeEventListener('webglcontextlost',this._lost);
    this.buffer.removeEventListener('webglcontextrestored',this._init);
    this.gpu?.destroy(); this.gpu=null;
    this.pixels=null; this.ctx=null;
  }
}

// Software emergency path. Evaluate only the lenses' bounding box. Analytic
// derivatives of the same polynomial smooth minimum produce a continuous normal
// through the bridge. Bilinear samples replace the mip chain and RGB split.
function paintCPU(ctx, image, frame) {
  const {width:w, height:h, data:source} = image;
  const {a,b,radii,flatten,bridge,ratio,light,time,refraction:k,pointer,wave,sound,radius} = frame;
  ctx.drawImage(frame.background,0,0);
  const ax=a[0]*ratio, ay=a[1]*ratio, bx=b[0]*ratio, by=b[1]*ratio;
  const reach=ratio*(Math.max(...radii)*1.13+bridge*.25+radius*.29);
  const left=Math.max(0, Math.floor(Math.min(ax,bx)-reach));
  const top=Math.max(0,Math.floor(Math.min(ay,by)-reach));
  const right=Math.min(w,Math.ceil(Math.max(ax,bx)+reach));
  const bottom=Math.min(h,Math.ceil(Math.max(ay,by)+reach));
  if(right<=left || bottom<=top)return;
  const area=ctx.createImageData(right-left,bottom-top);
  const pixels=area.data;
  const [sa,sb]=flatten, ra=radii[0]*ratio, rb=radii[1]*ratio;
  const softness=bridge*ratio, r=radius*ratio;
  const separate=softness+r*.4;
  const m=1/(1+.74*k),u=r/60;
  const pX=pointer?pointer[0]*ratio:-1e4, pY=pointer?pointer[1]*ratio:-1e4;
  const wx=wave?wave[0]*ratio:0, wy=wave?wave[1]*ratio:0;
  const sample=(i,fx,fy)=>(source[i]*(1-fx)+source[i+4]*fx)*(1-fy)+
    (source[i+4*w]*(1-fx)+source[i+4*w+4]*fx)*fy;
  let out=0;
  for(let y=top;y<bottom;y++) {
    const ya=(y-ay)*sa, yb=(y-by)*sb;
    for(let x=left;x<right;x++,out+=4) {
      const xa=(x-ax)/sa, xb=(x-bx)/sb;
      const da=Math.sqrt(xa*xa+ya*ya),db=Math.sqrt(xb*xb+yb*yb);
      const delta=(da-ra)-(db-rb);
      const t=saturate(.5+.5*delta/softness);
      const ds=da-ra-delta*t-softness*t*(1-t);
      const base=4*(y*w+x);
      let src=base, fx=0, fy=0, gloss=0,copper=0, signal=0,shade=1,fade=1,lobe=0;
      if(ds>.5) {
        shade=1-(light?.18:.35)*saturate(1-ds/(.27*r))*saturate(.44+(y-ay)/r*.34);
      }else{
        lobe=saturate(.5+.5*delta/separate);
        lobe=lobe*lobe*(3-2*lobe);
        let nx=(1-t)*xa/(sa*(da||1))+t*xb/(sb*(db||1));
        let ny=(1-t)*ya*sa/(da||1)+t*yb*sb/(db||1);
        const norm=1/(Math.sqrt(nx*nx+ny*ny)||1); nx*=norm;ny*=norm;
        const inset=saturate(-ds/r);
        const band=saturate(1-inset/.84);
        const mx=ax+(bx-ax)*lobe, my=ay+(by-ay)*lobe;
        let bend=.75*r*k*Math.pow(band*band*(3-2*band),1.38);
        bend-=sound*Math.sin(time*12+ds/u*.21)*u*3.2;
        let sx=mx+(x-mx)*m-nx*bend,sy=my+(y-my)*m-ny*bend;
        if(wave) {
          const dx=x-wx,dy=y-wy;
          const dist=Math.sqrt(dx*dx+dy*dy), q=dist/u-wave[2]*225;
          const amp=Math.exp(-.00084*q*q-1.92*wave[2]);
          const slope=15*u*k*Math.cos(q*.3)*amp/(dist||1);
          sx+=dx*slope; sy+=dy*slope; gloss+=amp*Math.sin(.3*q)*.22;
        }
        sx=Math.max(0,Math.min(w-1.001,sx)); sy=Math.max(0,Math.min(h-1.001,sy));
        src=4*(Math.floor(sx)+w*Math.floor(sy));
        fx=sx-Math.floor(sx); fy=sy-Math.floor(sy);
        const dot=Math.abs(-.46*nx-.885*ny);
        const shine=dot*dot*dot*dot;
        const coat=(inset-.116)*22, line=(inset-.032)*62;
        const localLight=saturate(1-((x-pX)**2+(y-pY)**2)/(r*r*2.7));
        const reflection= (.185+.42*shine+sound*.2)*Math.exp(-inset*6)+(.085+.41*shine)*Math.exp(-coat*coat);
        copper=reflection*(1-lobe); signal=reflection*lobe;
        gloss+=(.10+.75*shine)*Math.exp(-line*line)+.37*Math.exp(-coat*coat)*shine+.125*shine*(1-inset)+.12*localLight;
        shade=(light?.78:.97)*(1-saturate(inset*2-.12)*(light?.58:.19));
        fade=saturate(.5-ds);
      }
      pixels[out]   = source[base]*(1-fade)+fade*((ds>.5?source[base]:sample(src,fx,fy))*shade*(1-.09*lobe)+255*(gloss+copper+.67*signal));
      pixels[out+1] = source[base+1]*(1-fade)+fade*((ds>.5?source[base+1]:sample(src+1,fx,fy))*shade*(.89+.08*lobe)+255*(gloss+.55*copper+.91*signal));
      pixels[out+2] = source[base+2]*(1-fade)+fade*((ds>.5?source[base+2]:sample(src+2,fx,fy))*shade*.84+255*(gloss+.29*copper+.56*signal));
      pixels[out+3] = 255;
    }
  }
  ctx.putImageData(area,left,top);
}
