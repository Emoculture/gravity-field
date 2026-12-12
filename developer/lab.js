import {MaterialEngine} from '../lib/engine.js';
import {mountGravityInspector} from '../lib/gravity-inspector.js';
import {bindGravityHaptics,GravityHaptics} from '../lib/gravity-haptics.js';
const stage=document.querySelector('.gfi-stage'),specimen=document.querySelector('.gfi-specimen');
const engine=new MaterialEngine({root:stage,quality:'auto',fusion:{enabled:true,tension:.34},
  opticalPhysics:{depth:{thickness:18,layers:[{depth:.8,refraction:.9,dispersion:.28}]}}});
for(const [i,lens] of [...stage.querySelectorAll('button')].entries())
  engine.attach(lens,{id:i?'Lens B':'Lens A',radius:16,group:3,draggable:true});
const inspector=mountGravityInspector(document.querySelector('.gfi-host'),{engine});
const haptics=new GravityHaptics(),binding=bindGravityHaptics(specimen,{engine,haptics});
const allow=document.querySelector('.gfi-enable'),status=document.querySelector('.gfi-status');
if(!haptics.supported){allow.disabled=true;status.textContent='Vibration is unavailable on this device. The controls work without it.';}
allow.addEventListener('change',()=>{
  haptics.configure({enabled:allow.checked});
  status.textContent=allow.checked?'Enabled for this session. Reduced-motion preferences are respected.':'Haptic feedback is off.';
  if(allow.checked)haptics.pulse('switch');
});
const toggle=document.querySelector('.gfi-switch');
toggle.addEventListener('click',()=>toggle.setAttribute('aria-checked',String(toggle.getAttribute('aria-checked')!=='true')));
window.addEventListener('pagehide',e=>{
  if(!e.persisted){binding.destroy();haptics.destroy();inspector.destroy();engine.destroy();}
});
