import {items,categories,getPreset} from './catalog.js';
import {en,chrome,tr,$} from '../portal/common.js';
import {preview,texture} from '../portal/preview.js';
import {createGravityThemes} from '../lib/gravity-themes.js';

const refresh=chrome('market');
document.title=tr('Каталог','Marketplace')+' | Gravity Field';
$('categories').setAttribute('aria-label',tr('Категории','Categories'));
const bench=preview($('field'),$('stats'),$('play'));
const shell=document.querySelector('.inspector');
let theme,active,category;
const lang=en?1:0;
const systemMotion=matchMedia('(prefers-reduced-motion: reduce)');
function availability(){$('pulse').disabled=systemMotion.matches}
availability();systemMotion.addEventListener('change',availability);
window.addEventListener('atlas-theme',()=>{
  if(!theme)bench.session.configure({theme:document.documentElement.dataset.theme});
});
const press=(el,yes)=>el.setAttribute('aria-pressed',String(yes));
const filters={all:['Все','All'],...categories};
for(const [id,names] of Object.entries(filters)){
  const b=document.createElement('button');b.textContent=names[lang];b.dataset.category=id;
  b.onclick=()=>filter(id);$('categories').append(b);
}
function filter(id,item){
  category=id;
  for(const b of $('categories').children)press(b,b.dataset.category===id);
  const filtered=items.filter(v=>category==='all'||category===v.category);
  $('options').replaceChildren(...filtered.map(v=>{
    const button=document.createElement('button'),label=document.createElement('span');
    const small=document.createElement('small'),canvas=document.createElement('canvas');
    button.dataset.id=v.id;button.dataset.ink=v.ink;
    canvas.setAttribute('aria-hidden','true');
    small.textContent=categories[v.category][lang];label.append(v.name,small);
    button.append(canvas,label);button.onclick=()=>show(v);return button;
  }));
  for(const el of $('options').children)texture(el.querySelector('canvas'),130,96,el,items.findIndex(v=>v.id===el.dataset.id)%5);
  show(item??filtered[0]);
}
function show(item){
  active=item;
  const preset=getPreset(item.id);
  for(const b of $('options').children)press(b,b.dataset.id===item.id);
  const list=$('options'),selected=list.querySelector('[aria-pressed=true]');
  if(list.scrollWidth>list.clientWidth)list.scrollLeft=selected.offsetLeft-list.offsetLeft;
  if(location.hash!=='#'+item.id)history.replaceState(null,'','#'+item.id);
  refresh();
  theme?.destroy();
  theme=item.theme?createGravityThemes(shell,{theme:item.theme}):null;
  bench.session.configure({theme:theme?.get().mode??document.documentElement.dataset.theme});
  bench.load(preset,{ink:item.ink,shape:item.shape,seed:items.indexOf(item)%5});
  $('name').textContent=item.name;
  $('description').textContent=item.desc[lang];
  $('specs').replaceChildren(...[
    [tr('Преломление','Refraction'),preset.refraction],
    [tr('Вязкость','Viscosity'),preset.viscosity],
    [tr('Упругость','Elasticity'),preset.elasticity],
    [tr('Длительность','Duration'),preset.duration+tr(' с',' s')]
  ].map(([label,value])=>{
    const row=document.createElement('div'),key=document.createElement('dt'),data=document.createElement('dd');
    key.textContent=label;data.textContent=en?value:String(value).replace('.',',');
    row.append(key,data);return row;
  }));
  const query=new URLSearchParams({preset:item.id});if(item.theme)query.set('theme',item.theme);
  $('open-studio').href='../studio/?'+query;
  $('play').hidden=!!item.shape;
}
$('pulse').onclick=bench.pulse;
$('reset').onclick=bench.reset;
$('download').onclick=()=>{
  const text=JSON.stringify(getPreset(active.id),null,2);
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  a.href=url;a.download='gravity-'+active.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
};
function openHash(){
  const item=items.find(v=>v.id===location.hash.slice(1));
  filter('all',item);
}
openHash();
window.addEventListener('hashchange',openHash);
window.addEventListener('pagehide',e=>{if(!e.persisted)theme?.destroy()});
