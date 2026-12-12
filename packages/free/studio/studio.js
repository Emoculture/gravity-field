import {createGravity,createGravityIdle,elasticSlider} from './lib/index.js';
import {requestFrame,cancelFrame} from './lib/frame-clock.js';
const stage=document.querySelector('#stage'), sample=document.querySelector('#sample');
const slider=document.querySelector('#refraction'), output=document.querySelector('#value');
const light=document.querySelector('#light'), lightValue=document.querySelector('#light-value');
const option=document.querySelector('#render-quality'), preset=document.querySelector('#preset');
const themeButton=document.querySelector('#theme'), shape=document.querySelector('#shape');
const root=document.documentElement;
const field=createGravity({root:stage,optics:{refraction:+slider.value},opticalPhysics:{ripple:{amplitude:1},light:{intensity:+light.value}}});
const surface=field.attach(sample,{kind:'card',id:'sample',draggable:true,radius:28,group:-1});
const idle=createGravityIdle(stage,{engine:field.engine})
field.own(()=>idle.destroy());
for(const control of [slider,light]){const motion=elasticSlider(control);field.own(()=>motion.destroy());}
function print(){output.value=(+slider.value).toFixed(2);lightValue.value=(+light.value).toFixed(2);preset.textContent=JSON.stringify({
  material:'glass',quality:option.value,theme:root.dataset.theme,optics:{refraction:+slider.value},opticalPhysics:{light:{intensity:+light.value}}},null,2);}
slider.addEventListener('input',()=>{field.configure({optics:{refraction:+slider.value}});print();});
light.addEventListener('input',()=>{field.configure({opticalPhysics:{light:{intensity:+light.value}}});print();});
option.addEventListener('change',()=>{field.configure({quality:option.value});print();});
themeButton.addEventListener('click',()=>{
  const light=root.dataset.theme!=='light';
  root.dataset.theme=light?'light':'dark';
  field.configure({theme:root.dataset.theme});
  themeButton.textContent=light?'Тёмная тема':'Светлая тема';
  themeButton.setAttribute('aria-pressed',String(light));print();
});
document.querySelector('#ripple').addEventListener('click',()=>{
  const b=stage.getBoundingClientRect(), c=sample.getBoundingClientRect();
  field.engine.pulse(c.left+c.width/2-b.left,c.top+c.height/2-b.top,1);
});
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let anim=0, radius=28, velocity=0, at=0, target=28;
const tick=t=>{
  anim=0;
  // Damped oscillator in small bounded substeps; new target never resets position or momentum.
  const dt=Math.min(.05,Math.max(0,(t-at)/1000));
  at=t;const n=Math.max(1,Math.ceil(dt/.006));const step=dt/n;
  for(let i=0;i<n;i++){velocity+=((target-radius)*230-velocity*28)*step;radius+=velocity*step;}
  if(Math.abs(target-radius)<.15&&Math.abs(velocity)<1){radius=target;velocity=0;}
  surface.update({radius:Math.max(0,radius)});
  if(radius!==target)anim=requestFrame(window,tick);
};
const snap=()=>{if(anim)cancelFrame(window,anim);anim=0;radius=target;velocity=0;surface.update({radius});};
const preferences=()=>{if(reduced.matches)snap();};
reduced.addEventListener('change',preferences);
field.own(()=>{if(anim)cancelFrame(window,anim);reduced.removeEventListener('change',preferences);});
shape.addEventListener('click',()=>{
  const pressed=shape.getAttribute('aria-pressed')!=='true';
  shape.setAttribute('aria-pressed',String(pressed));
  target=pressed?Math.min(sample.offsetWidth,sample.offsetHeight)/2:28;
  if(reduced.matches||option.value==='static')snap();
  else if(!anim){at=performance.now();anim=requestFrame(window,tick);}
});
window.addEventListener('pagehide',e=>{if(!e.persisted)field.destroy()});
print();
