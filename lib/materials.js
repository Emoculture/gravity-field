const unit = (value, fallback = 0) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
const make = value => Object.freeze({...value, tint:Object.freeze(value.tint)});
export const MATERIALS = Object.freeze({
  glass: make({label:'Glass', attraction:.42, viscosity:.64, elasticity:.71, refraction:.72, dispersion:.30, roughness:.08, metallic:.02, merge:.31, tint:[.92,.96,1], opacity:.88}),
  ferrofluid: make({label:'Ferrofluid', attraction:.91, viscosity:.48, elasticity:.55, refraction:.85, dispersion:.37, roughness:.17, metallic:1, merge:.91, tint:[.63,.88,.65], opacity:.94}),
  'elastic-gel': make({label:'Elastic Gel', attraction:.36, viscosity:.32, elasticity:.82, refraction:.61, dispersion:.18, roughness:.29, metallic:.07, merge:.57, tint:[1,.76,.67], opacity:.90}),
});
export const QUALITIES = Object.freeze({
  // 0 means no rate limiter: follow native rAF when moving, redraw on
  // invalidation only when static. Eco is the sole capped preset.
  ultra:Object.freeze({dpr:2, fps:0, maxShapes:32}),
  balanced:Object.freeze({dpr:1.35, fps:0, maxShapes:28}),
  eco:Object.freeze({dpr:.8, fps:30, maxShapes:16}),
  static:Object.freeze({dpr:.65, fps:0, maxShapes:16}),
});
const keys=['attraction','viscosity','elasticity','refraction','dispersion','roughness','metallic','merge','opacity'];
export function materialAt(id='glass', overrides={}) {
  const base=MATERIALS[Object.hasOwn(MATERIALS,id)?id:'glass'];
  const result={...base,tint:[...base.tint]};
  for(const key of keys) if(Object.hasOwn(overrides,key)) result[key]=unit(overrides[key],base[key]);
  if(Array.isArray(overrides.tint)&&overrides.tint.length===3) result.tint=overrides.tint.map((n,i)=>unit(n,base.tint[i]));
  return result;
}
export function blendMaterial(a,b,amount) {
  const t=unit(amount);
  if(t===0||t===1){const edge=t===0?a:b;return {...edge,tint:[...edge.tint]};}
  const result={...b,tint:b.tint.map((value,i)=>a.tint[i]+(value-a.tint[i])*t)};
  for(const key of keys) result[key]=a[key]+(b[key]-a[key])*t;
  return result;
}
