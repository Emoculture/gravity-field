/** Bounded, opt-in controls for the secondary WebGL2 optics pass.
 * Coordinates are CSS pixels; times are seconds. No DOM or audio access. */
const finite = (n, fallback, min, max) => Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
const hasPoint = ({x,y}) => Number.isFinite(x) && Number.isFinite(y);
const direction = (x,y) => {
  const length = Math.hypot(x,y);
  return Number.isFinite(length) && length > .00001 ? [x/length,y/length] : [-.6,-.8];
};

export const OPTICAL_LIMITS = Object.freeze({layers:3, lights:4});
const fallbackProfile = Object.freeze({amplitude:1,speed:235,damping:1.68,wavelength:2*Math.PI/.24,width:1/Math.sqrt(.0011)});
export const RIPPLE_PROFILES = Object.freeze({
  glass:Object.freeze({amplitude:1,speed:265,damping:2.05,wavelength:25,width:29}),
  ferrofluid:Object.freeze({amplitude:1.32,speed:168,damping:1.28,wavelength:34,width:38}),
  'elastic-gel':Object.freeze({amplitude:1.11,speed:195,damping:1.02,wavelength:40,width:42}),
});

export function rippleProfile(materialId, overrides) {
  // Existing callers never have to opt in. Keep their hand-authored waves.
  if (overrides == null) return fallbackProfile;
  if (overrides === false) return null;
  const profile = Object.hasOwn(RIPPLE_PROFILES,materialId) ? RIPPLE_PROFILES[materialId] : RIPPLE_PROFILES.glass;
  return {...profile, amplitude:finite(overrides.amplitude,profile.amplitude,0,2),
    speed:finite(overrides.speed,profile.speed,30,640),
    damping:finite(overrides.damping,profile.damping,0,6)};
}

/** Approximate visible RGB for a blackbody lamp; not spectral ray tracing. */
export function lightTemperature(kelvin) {
  const k=finite(kelvin,6500,1000,12000)/100;
  const r=k<=66?255:329.698727446*(k-60)**-.1332047592;
  const g=k<=66?99.4708025861*Math.log(k)-161.1195681661:288.1221695283*(k-60)**-.0755148492;
  const b=k>=66?255:k<=19?0:138.5177312231*Math.log(k-10)-305.0447927307;
  return [r,g,b].map(n=>finite(n/255,1,0,1));
}

const defaultLayers = Object.freeze([
  Object.freeze({depth:.35,refraction:.64,dispersion:.25,reflectivity:.07,opacity:.75}),
  Object.freeze({depth:.64,refraction:.39,dispersion:.45,reflectivity:.13,opacity:.66})
]);
const defaultLights = Object.freeze([
  Object.freeze({direction:Object.freeze([-.62,-.79]),intensity:.92,temperature:4900}),
  Object.freeze({followPointer:true,intensity:1.22,radius:290,temperature:9100})
]);
const NO_LAYERS=Object.freeze([]), NO_LIGHTS=Object.freeze([]), NEUTRAL_SHIFT=Object.freeze([0,0]);

export function resolveOpticalDepth(depth, quality='balanced', pointer, width=0, height=0) {
  if (!depth || quality==='static') return null;
  const thickness=finite(depth.thickness,12,0,48);
  if (!thickness) return null;
  const parallax=finite(depth.parallax,.65,0,2);
  const shift=pointer && hasPoint(pointer) && width>0 && height>0
    ? [finite(2*pointer.x/width-1,0,-1,1)*parallax,finite(2*pointer.y/height-1,0,-1,1)*parallax] : NEUTRAL_SHIFT;
  const layers=Array.isArray(depth.layers)?depth.layers:defaultLayers;
  const cap=quality==='eco'?1:quality==='balanced'?2:OPTICAL_LIMITS.layers;
  // Validate then sort by physical distance; layer traversal is cumulative.
  const resolved=layers.slice(0,OPTICAL_LIMITS.layers).reduce((out, layer)=>{
    if (!layer) return out;
    const opacity=finite(layer.opacity,.75,0,1);
    if (!opacity) return out;
    out.push({depth:finite(layer.depth,.5,.005,1),refraction:finite(layer.refraction,.55,0,2),
      dispersion:quality==='eco'?0:finite(layer.dispersion,.25,0,1),
      reflectivity:quality==='eco'?0:finite(layer.reflectivity,.09,0,1),opacity});
    return out;
  },[]).sort((a,b)=>a.depth-b.depth).slice(0,cap);
  return {thickness,shift,layers:resolved.length?resolved:NO_LAYERS};
}

export function resolveOpticalLights(light, quality='balanced', pointer) {
  if (!light || quality==='static') return NO_LIGHTS;
  const sources=Array.isArray(light.sources)?light.sources:defaultLights;
  const cap=quality==='eco'?1:quality==='balanced'?3:OPTICAL_LIMITS.lights;
  const result=[];
  // Bound traversal: hosts may provide arbitrary external data.
  for (const source of sources.slice(0,OPTICAL_LIMITS.lights)) {
    if (!source) continue;
    const intensity=finite(source.intensity,1,0,4);
    if (!intensity) continue;
    const point=source.followPointer ? (pointer && hasPoint(pointer) ? pointer : hasPoint(source) ? source : null) :
      hasPoint(source)?source:null;
    const vec=point?[finite(point.x,0,-1e5,1e5),finite(point.y,0,-1e5,1e5)] : direction(...(
      Array.isArray(source.direction)?source.direction.slice(0,2):[-.6,-.8]));
    const radius=point?finite(source.radius,240,12,2400):0;
    result.push({vec,radius,intensity,color:lightTemperature(source.temperature)});
    if (result.length>=cap) break;
  }
  return result.length?result:NO_LIGHTS;
}
