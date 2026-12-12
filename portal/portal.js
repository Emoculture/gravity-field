import {chrome,tr,copy,$,link} from './common.js';
import {chapters} from './chapters.js';
import {preview} from './preview.js';
import {makePreset} from '../studio/presets.js';

chrome('portal');
const input=$('find');
input.placeholder=tr('Поиск по разделам','Find a topic');
input.setAttribute('aria-label',input.placeholder);
$('chapters').setAttribute('aria-label',tr('Документация','Documentation'));
$('pages').setAttribute('aria-label',tr('По разделам','Chapter navigation'));
function el(tag,text){
  const node=document.createElement(tag);if(text!=null)node.textContent=text;return node;
}
function anchor(href,text){
  const a=el('a',text);if(href.startsWith('../marketplace/'))a.dataset.local='';a.href=href.startsWith('../marketplace/')?link(href):href;return a;
}
function block([kind,value,text,id]){
  if(kind==='link')return anchor(value,text);
  if(kind==='code'){
    const sample=el('div'),pre=el('pre'),header=el('header'),code=el('code',text);
    sample.className='example';pre.tabIndex=0;
    if(id)code.id=id;
    const c=el('button',tr('Копировать','Copy'));c.onclick=()=>copy(c,code.textContent);
    header.append(value,c);pre.append(code);sample.append(header,pre);return sample;
  }
  if(kind==='dl'){
    const dl=el('dl');
    for(const [term,desc] of value)dl.append(el('dt',term),el('dd',desc));
    return dl;
  }
  return el(kind==='h'?'h2':kind,value);
}
const menu=chapters.map(({id,title})=>anchor('#'+id,title));
$('chapters').append(...menu);
function filter(){
  const q=input.value.trim().toLowerCase();
  menu.forEach((a,i)=>a.hidden=!(chapters[i].id+' '+chapters[i].title+' '+chapters[i].intro+' '+JSON.stringify(chapters[i].blocks)).toLowerCase().includes(q));
  $('empty').hidden=menu.some(a=>!a.hidden);
}
input.oninput=filter;
input.onkeydown=e=>{
  if(e.key==='Escape'){input.value='';filter();input.blur()}
  if(e.key==='Enter'){menu.find(a=>!a.hidden)?.click();input.blur()}
};
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.target.matches('input,textarea,select')){
    e.preventDefault();input.focus();
  }
});
const sliders=['elasticity','viscosity','attraction','refraction'];
let stage,preset;
const systemMotion=matchMedia('(prefers-reduced-motion: reduce)');
function update(){
  const profile={};
  for(const name of sliders){
    const value=+$(name).value;
    document.querySelector('output[for='+name+']').textContent=value.toFixed(2);
    profile[name]=value;
  }
  const {refraction,...physics}=profile;
  const settings={material:preset.material,physics,optics:{refraction}};
  stage.session.configure(settings);
  if(!$('snippet'))return;
  const shape=$('shape').value,drag=shape==='circle';
  const options={kind:drag?'container':shape==='rect'?'card':'button',shape,draggable:drag,group:drag?1:-1};
  if(shape==='rect')options.radius=23;
  $('markup').textContent=[
    '<div id="field" style="height:300px;display:flex;align-items:center;justify-content:center;gap:12px;overflow:hidden">',
    ...(drag?[1,2].map(n=>'  <button data-sample aria-label="Lens '+n+'" style="background:none;border:0;width:min(34%,120px);aspect-ratio:1"></button>')
      :['  <button data-sample style="background:none;color:white;border:0;width:180px;height:'+(shape==='rect'?145:65)+'px">Pulse</button>']),
    '</div>'].join('\n');
  $('snippet').textContent=[
    "import { createGravity } from '@gravity-field/free/sdk';","const root = document.querySelector('#field');",
    'const settings = '+JSON.stringify(settings,null,2)+';', 'const field = createGravity({ root, ...settings });',
    "for (const el of root.querySelectorAll('[data-sample]')) {",'  field.attach(el, '+JSON.stringify(options)+');','}',
    '// On unmount: field.destroy();'].join('\n');
}
function sample(reset){
  stage??=preview($('field'),$('stats'));
  if(reset||!preset){
    preset=makePreset($('material').value);
    for(const key of sliders)$(key).value=preset[key];
  }
  const shape=$('shape').value;
  const ink={glass:'amber',ferrofluid:'sea','elastic-gel':'rose'}[preset.material];
  // Keep the playground in the SDK's default material scope; no Studio-only
  // layers or advanced effects are implied by a generated starter snippet.
  stage.load({...preset,fusion:false,depthEnabled:false,lightEnabled:false},{shape,ink});
  stage.session.engine.setMaterial(preset.material);
  stage.session.engine.setFusion(false);
  $('guide').textContent=shape==='circle'?tr('Перемещайте линзы мышью или стрелками. Shift увеличивает шаг.','Drag the lenses or use arrow keys. Hold Shift for larger steps.'):
    tr('Щёлкните по поверхности или нажмите Enter, чтобы вызвать волну.','Click the surface or press Enter to send a ripple.');
  if(systemMotion.matches)$('guide').textContent=tr('Включено ограничение движения. Параметры можно менять вручную.','Reduced motion is on. Edit parameters manually.');
  $('pulse').disabled=systemMotion.matches;
  update();
}
$('material').onchange=()=>sample(true);
$('shape').onchange=()=>sample(false);
$('reset').onclick=()=>stage.reset();
$('pulse').onclick=()=>stage.pulse();
for(const name of sliders)$(name).oninput=update;
function draw(initial=false){
  const id=location.hash.slice(1);
  if(id==='content'){document.querySelector('main').focus();if(!initial)return}
  const index=Math.max(0,chapters.findIndex(c=>c.id===id)),ch=chapters[index];
  input.value='';filter();
  menu.forEach((a,i)=>{if(index===i)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  const rail=$('chapters');
  if(rail.scrollWidth>rail.clientWidth)rail.scrollLeft=menu[index].offsetLeft-menu[0].offsetLeft;
  document.title=ch.title+' | Gravity Field';
  $('title').textContent=ch.name??ch.title;
  $('intro').textContent=ch.intro;
  $('body').replaceChildren(...ch.blocks.map(block));
  $('play-panel').hidden=!ch.play;$('tune').hidden=ch.id!=='playground';
  if(ch.play)sample(false);
  $('pages').replaceChildren();
  for(const i of [index-1,index+1]){
    if(!chapters[i])continue;
    const a=anchor('#'+chapters[i].id,chapters[i].title);
    a.prepend(el('span',i<index?tr('Назад','Previous'):tr('Далее','Next')));$('pages').append(a);
  }
  if(!initial)$('title').focus({preventScroll:true});
  window.scrollTo(0,0);
}
draw(true);
window.addEventListener('hashchange',()=>draw());

window.addEventListener('atlas-theme',()=>stage?.session.configure({theme:document.documentElement.dataset.theme}));
systemMotion.addEventListener('change',()=>{if(!$('play-panel').hidden)sample(false)});
