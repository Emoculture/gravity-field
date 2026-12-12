// Reviewed edition linker; source layout mismatch aborts. No runtime "unlock"
// or public source maps. Pro uses original sources; Free compiles shared source
// once, excising private implementations and their declarations.
function once(s, from, to='') {
  if(s.split(from).length!==2)throw new Error('Review changed edition boundary: '+from.slice(0,100));
  return s.replace(from,to);
}
function range(s, start, end, to='') {
  const pos=s.indexOf(start), stop=s.indexOf(end,pos+start.length);
  if(pos<0||stop<0||s.indexOf(start,pos+1)>=0)throw new Error('Review changed edition range: '+start);
  return s.slice(0,pos)+to+s.slice(stop);
}
const lines=(s,re)=>s.replace(re,'');
const engine=s=>{
  s=lines(s,/^import \{ (?:ParticleField|GravityFusion) \}.*\n/gm);
  s=once(s,'opticalPhysics,fusion,particles,onStats','opticalPhysics,onStats');
  s=s.replaceAll("['depth','light','ripple']","['ripple','light']");
  s=range(s,'    this.fusionScoped=fusion', '    this.invalidateEffects=true;');
  for(const token of ['this.fusion.reset();','this.particles?.clear();','this.bridges=[];','this.hostAudio=null;','this.particles=null;','this.strength=0;','this.lastAudioPulse=-Infinity;']){
    s=s.replaceAll(token,'');
  }
  s=range(s,'  setFusion(options)', '  // The host drives transitions.');
  s=once(s,'    if(this.particles?.burst(x,y,value))this._wake();\n');
  s=once(s,'group:this.fusionScoped ? (this.fusion.enabled ? options.group??-1 : -1) : options.group??0','group:-1');
  s=range(s,'    if(this.hostAudio&&now-this.hostAudio.at>300)', '    for(const wave of this.waves)');
  s=range(s,'    if(this.fusion?.enabled &&','    const adaptive=', '    const rendered=this.rendered;\n');
  s=range(s,'    const particles=this.particles?.step','    let didRender=false;');
  s=once(s,'opticalPhysics:this.opticalPhysics,particles,','opticalPhysics:this.opticalPhysics,');
  s=once(s,'||this.fusion?.active||this.particles?.awake||((rippleOn||this.particles)&&(!!audio||this.strength>.081))');
  return s;
};
const renderer=s=>{
  s=once(s,'resolveOpticalDepth, resolveOpticalLights, rippleProfile','rippleProfile');
  s=lines(s,/^import \{ createParticlePass \}.*\n/gm);
  s=once(s,', particlePass, particleBlocked=false');
  s=range(s,'    particlePass?.destroy();particlePass=null;\n    stats.particleProgram', '    if (!gl.isContextLost())');
  s=once(s,'depth,lights,ripple,particles})','ripple})');
  s=once(s,"      if(advanced)set('gfRippleProfile'", "      set('gfRippleProfile'");
  s=range(s,'    if(advanced){\n      gl.uniform1i','    const dpr=w/width;');
  s=range(s,'      if(particles?.length&&!particleBlocked)', '    } finally {if(timed)timer.end();}');
  s=once(s,'      particles:0,particleDraws:0,particleProgram:0,particleStatus:\'idle\'};', '      };');
  s=range(s,'    const depth=resolveOpticalDepth', '    const styled=', '    const advanced=false;\n');
  s=once(s,",depth,lights,ripple,particles:quality==='static'?[]:frame.particles",',ripple');
  s=once(s,",particles:0,particleDraws:0,particleStatus:'idle'");
  s=once(s,"    if(data.particles?.length)stats.particleStatus='unavailable';\n");
  s=once(s,'slot.group=s.group??0','slot.group=-1');
  s=once(s,"set('gfOptic',m.merge", "set('gfOptic',0");
  s=once(s,'shapes.length,w,h,dpr,m.merge','shapes.length,w,h,dpr,0');
  // One fixed rim with cursor tracking and a bounded intensity. No lamps,
  // color-temperature mixture, light arrays or layer engine in this edition.
  s=once(s,"    if (pointer) {\n      const dx", "    const intensity=Number.isFinite(lightIntensity)?clamp(lightIntensity,0,2):1;\n    set('gfKeyIntensity',intensity);\n    if (pointer) {\n      const dx");
  s=once(s,"135,.19","135,.19*intensity");
  s=once(s,"backdropRevision,ripple})","backdropRevision,ripple,lightIntensity})");
  s=once(s,"waves:active,ripple}","waves:active,ripple,lightIntensity:optical?.light?.intensity}");

  return s;
};
const shader=s=>{
  s=lines(s,/^import \{ OPTICAL_LIMITS \}.*\n/gm);
  s=once(s,'uniform float gfOpacity;', 'uniform float gfOpacity;\nuniform float gfKeyIntensity;');
  s=once(s,'glass += glint * (1. - gfOptic.z * .24)', 'glass += glint * gfKeyIntensity * (1. - gfOptic.z * .24)');
  s=once(s,'#define GF_ADVANCED ${advanced?1:0}\n');
  s=once(s,'#if GF_ADVANCED\nuniform vec4 gfRippleProfile', 'uniform vec4 gfRippleProfile');
  s=range(s,'uniform int gfLayerCount', 'uniform highp sampler2D gfPath');
  s=once(s,'    #if GF_ADVANCED\n    float phase', '    float phase');
  s=range(s,'    #else\n    float phase', '  }\n  return clamp(wave');
  s=range(s,'#if GF_ADVANCED\n// Layers','`;', '');
  s=range(s,'      #if GF_ADVANCED\n      if (gfLayerCount', ' `);'.trimStart());
  s=range(s,'  #if GF_ADVANCED\n  if (gfLightCount','  float ribbon');
  s=range(s,'// The CPU sorts by group.','float gfField');
  s=range(s,'  float best = 1e9, g = 1e9, prev = -1.;','vec3 gfRipple',`  float best = 1e9;
  density = 0.;
  surface = vec4(uBorder,gfOpacity);
  bendStyle = gfOptic.y;
  lens = vec4(0.,0.,1.,1.);
  for (int j = 0; j < gfCount; ++j) {
    int i = gfIndex[j];
    vec4 b = gfBox[i], pose = gfPose[i];
    vec2 v = p - b.xy;
    vec2 q = vec2(dot(v,pose.xy), dot(v,vec2(-pose.y, pose.x)));
    float d = pose.z < 0. ? gfPolygon(q, i, int(-pose.z)) : roundRect(q,b.zw,pose.z);
    if (d < best) {
      best = d; lens = b; density = gfWork[i];
      #if GF_STYLED
      surface = gfTintCoverage[i]; bendStyle = gfSurfaceBend[i];
      #endif
    }
  }
  return best;
}

`);
  return s;
};
const noProImports=s=>lines(s,/^.*(?:gravity-(?:audio|fusion|morph|particles|inspector|entitlements)\.js).*\n/gm);
export const variants={
 'lib/engine.js':engine,
 'lib/engine.d.ts':s=>range(lines(noProImports(s),/^  (?:fusion\?|particles\?|setParticles\(|setFusion\(|setAudioLevel\().*\n/gm),'  setAudioFeatures(','  setOptics('),
 'lib/index.js':noProImports,'lib/index.d.ts':noProImports,
 'lib/material-renderer.js':renderer,
 'lib/material-renderer-shader.js':shader,
 'lib/material-renderer.d.ts':s=>range(lines(noProImports(s),/^  (?:particles\?:|\/\*\* Stable owner id for optional particle sprites).*\n/gm),'  /** GPU sprite pass','}\nexport declare class'),
 'lib/optical-physics.js':s=>{
   s=range(s,'const hasPoint','const fallbackProfile');
   return s.split('/** Approximate visible RGB')[0];
 },
 'lib/optical-physics.d.ts':()=>`export interface RippleDefinition {amplitude?: number; speed?: number; damping?: number}
export interface RippleProfile {amplitude:number;speed:number;damping:number;wavelength:number;width:number}
export interface OpticalPhysics {ripple?:false|RippleDefinition;light?:{intensity?:number}}
export declare const RIPPLE_PROFILES: Readonly<Record<string, Readonly<RippleProfile>>>;
export declare function rippleProfile(materialId?:string, options?:false|RippleDefinition):RippleProfile|null;
`,
 'sdk/index.js':s=>lines(s,/^    if \(patch\.(?:particles|fusion) !==.*\n/gm)
};
