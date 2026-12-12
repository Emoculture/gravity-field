import {MATERIALS} from '../lib/materials.js';

// Single source of truth for inspector scales and file validation. No imported
// string becomes executable code or markup (including the user material name).
export const scales={
  viscosity:['Вязкость',0,1,.01],mass:['Масса',.25,4,.05],elasticity:['Упругость',0,1,.01],
  tension:['Натяжение',0,1,.01],attraction:['Притяжение',0,1,.01],
  refraction:['Преломление',0,1,.01],transparency:['Прозрачность',0,1,.01],dispersion:['Дисперсия',0,1,.01],
  thickness:['Толщина',0,48,1,' px'],parallax:['Параллакс',0,2,.01],
  depth:['Глубина',.01,1,.01],reflectivity:['Отражение',0,1,.01],opacity:['Плотность',0,1,.01],
  intensity:['Яркость',0,4,.05],temperature:['Температура',1000,12000,100,' K'],
  angle:['Угол',0,360,1,'°'],amplitude:['Амплитуда',0,2,.01],speed:['Скорость',30,640,5,' px/s'],damping:['Затухание',0,6,.05],
  sensitivity:['Чувствительность',0,2,.05]
};
export const sections={
  physics:['viscosity','mass','elasticity','tension','attraction'],
  optics:['refraction','transparency','dispersion','thickness','parallax'],
  lighting:['angle','temperature','intensity'],
  depth:['depth','reflectivity','opacity'],
  waves:['amplitude','speed','damping'],
  sound:['sensitivity']
};
const {lighting,depth,physics,optics,waves,sound}=sections;
const fields=[...physics,...optics,...waves,...sound];
const pick=(obj,names)=>Object.fromEntries(names.map(k=>[k,obj[k]]));
export const makePreset=(material='glass')=>{
  const m=MATERIALS[material];
  const metal=material==='ferrofluid', soft=material==='elastic-gel';
  return {
    version:'0.4',name:m.label,material,...pick(m,['viscosity','elasticity','attraction','refraction','dispersion']),
    transparency:+(1-m.opacity).toFixed(2),mass:metal?2.1:soft?.7:1,tension:metal?.19:soft?.39:.54,fusion:true,depthEnabled:true,lightEnabled:true,rippleEnabled:true,
    thickness:metal?23:soft?32:17,parallax:.68,sensitivity:1,
    amplitude:metal?.6:soft?1.5:1,speed:metal?170:soft?140:240,damping:metal?2.7:soft?1:1.55,
    layers:[{depth:.19,reflectivity:.32,opacity:.61},{depth:.53,reflectivity:.25,opacity:.42},{depth:.89,reflectivity:.11,opacity:.37}],
    lights:[{angle:226,temperature:3800,intensity:1.35,followPointer:true},{angle:36,temperature:9200,intensity:.8,followPointer:false}],
    duration:4,keys:[[0,26],[300,91],[665,4],[1000,26]]
  };
};
export function readPreset(o) {
  function assert(valid) {if(!valid)throw new TypeError('Неверные данные материала Gravity Studio 0.4');}
  assert(o?.version==='0.4'&&typeof o.name==='string'&&o.name.trim()&&o.name.length<=44);
  assert(typeof o.material==='string'&&Object.hasOwn(MATERIALS,o.material)&&typeof o.fusion==='boolean');
  const toggles={};
  for(const key of ['depthEnabled','lightEnabled','rippleEnabled']){
    assert(o[key]===undefined||typeof o[key]==='boolean');
    toggles[key]=o[key]??true;
  }
  const validate=(obj,names)=>{
    for(const k of names){
      const [,min,max]=scales[k],value=obj?.[k];
      assert(Number.isFinite(value)&&value>=min&&value<=max);
    }
    return pick(obj,names);
  };
  assert(Array.isArray(o.layers)&&o.layers.length===3&&Array.isArray(o.lights)&&o.lights.length===2);
  assert([2,4,8,12].includes(o.duration)&&Array.isArray(o.keys)&&o.keys.length>=2&&o.keys.length<=32);
  assert(o.keys[0]?.[0]===0&&o.keys.at(-1)?.[0]===1000);
  return {
    version:'0.4',name:o.name.trim(),material:o.material,...validate(o,fields),fusion:o.fusion,...toggles,
    layers:o.layers.map(obj=>validate(obj,depth)),lights:o.lights.map(obj=>{
      assert(typeof obj?.followPointer==='boolean');
      return {...validate(obj,lighting),followPointer:obj.followPointer};
    }),
    duration:o.duration,keys:o.keys.map((pair,i)=>{
      assert(Array.isArray(pair)&&pair.length===2);
      const [x,y]=pair;
      assert(Number.isInteger(x)&&(!i||x>o.keys[i-1][0])&&Number.isInteger(y)&&y>=0&&y<=100);
      return [x,y];
    })
  };
}
export function approach(keys,t) {
  for(let i=1;i<keys.length;i++){
    const [x1,y1]=keys[i];
    if(t>x1)continue;
    const [x0,y0]=keys[i-1];
    const a=Math.max(0,(t-x0)/(x1-x0));
    return y0+(y1-y0)*a*a*(3-2*a);
  }
  return keys.at(-1)[1];
}
export function configOf(p){
  const {mass,elasticity,viscosity,attraction,refraction,transparency,dispersion,thickness,parallax,fusion,tension}=p;
  return {material:p.material,physics:{mass,elasticity,viscosity,attraction},
    optics:{refraction,dispersion,opacity:+(1-transparency).toFixed(4)},
    fusion:{enabled:fusion,tension,reach:82,limit:4},
    opticalPhysics:{
      depth:!p.depthEnabled?false:{thickness,parallax,layers:p.layers.map(layer=>({...layer,dispersion,refraction}))},
      light:!p.lightEnabled?false:{sources:p.lights.map(({angle,...s})=>({...s,direction:[Math.cos(angle*Math.PI/180),Math.sin(angle*Math.PI/180)].map(v=>+v.toFixed(5))}))},
      ripple:p.rippleEnabled?pick(p,waves):false
    }};
}
export function generate(p,format) {
  if(format==='JSON')return JSON.stringify(p,null,2);
  // Emit only validated numeric configuration and whitelisted material IDs.
  const config=JSON.stringify(configOf(readPreset(p)),null,2);
  const ts=format==='TS',react=format==='React';
  const lines=[
    ...(react?['import { useEffect, useRef } from "react";']:[]),
    'import { MaterialEngine } from "gravity-field";','',
    'export const material = '+config+(ts?' as const;':';'),'',
    'export function mount(root'+(ts?': HTMLElement':'')+') {',
    '  const { material: preset, physics, optics, fusion, opticalPhysics } = material;',
    '  const engine = new MaterialEngine({ root, material: preset });',
    '  engine.setPhysics(physics);',
    '  engine.setOptics(optics);',
    '  engine.setFusion(fusion);',
    '  engine.setOpticalPhysics(opticalPhysics);',
    '  root.querySelectorAll'+(ts?'<HTMLElement>':'')+'("[data-lens]").forEach((el, i) => {',
    '    engine.attach(el, { id: "lens-" + i, shape: "circle", group: 1, draggable: true });',
    '  });',
    '  return () => engine.destroy();','}'
  ];
  if(react)lines.push('','export default function Sample() {','  const ref = useRef(null);','  useEffect(() => mount(ref.current), []);',
    '  return <div ref={ref} style={{position:"relative", height:320}}>',
    '    {[20, 52].map(x => <div key={x} data-lens="" tabIndex={0}',
    '      style={{position:"absolute", top:72, left:x+"%", width:128, height:128}} />)}',
    '  </div>;','}');
  else lines.push('','// <div id="field" style="position:relative;height:320px">',
    '//   <div data-lens style="position:absolute;inset:64px auto auto 18%;width:128px;height:128px"></div>',
    '//   <div data-lens style="position:absolute;inset:64px auto auto 51%;width:128px;height:128px"></div>',
    '// </div>','const root = document.getElementById("field");','if (root) {','  const dispose = mount(root);','  // Call dispose() when unmounting.','}');
  return lines.join('\n');
}
