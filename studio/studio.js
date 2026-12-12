import {MaterialEngine} from '../lib/engine.js';
import {MATERIALS} from '../lib/materials.js';
import {createGravityAudio} from '../lib/gravity-audio.js';
import {Spring} from '../lib/motion.js';
import {createMorph} from '../lib/gravity-morph.js';
import {requestFrame,cancelFrame} from '../lib/frame-clock.js';
import {setupStudioChrome} from './chrome.js';
import {timelineViewport} from './timeline-viewport.js';
import {paintPlate,swatch} from './plate.js';
import {makePreset,readPreset,approach,scales,sections,configOf,generate} from './presets.js';

const $=id=>document.getElementById(id);
const root=document.documentElement;
const stage=$('stage'),motion=matchMedia('(prefers-reduced-motion: reduce)');
let preset=makePreset(), light=0, layer=0, cursor=0, frame=0, last=0;
const storageKey='gravity.studio.04';
const previous=[],next=[];
let library=[],messageTimer,chrome=null;
const mounts=new AbortController();
const appLife={signal:mounts.signal};
const reduced=()=>motion.matches||$('quality').value==='static';
const pressed=(button,value)=>button.setAttribute('aria-pressed',String(value));
const label=(button,value)=>{button.title=value;button.setAttribute('aria-label',value)};
const icon=(button,id)=>button.querySelector('use').setAttribute('href','#'+id);
const num=value=>String(value).replace('.',',');
function notify(text){
  if(chrome){chrome.notify(text);return;}
  $('notice').textContent=text;$('notice').hidden=false;
  clearTimeout(messageTimer);messageTimer=setTimeout(()=>$('notice').hidden=true,3200);
}
function options(id,values,select) {
  $(id).replaceChildren(...values.map((text,i)=>{
    const button=document.createElement('button');
    button.type='button';button.textContent=text;button.onclick=()=>select(i);
    return button;
  }));
}
function highlight(id,index){[...$(id).children].forEach((el,i)=>pressed(el,i===index))}

const canvas=document.createElement('canvas');
export const engine=new MaterialEngine({root:stage,theme:root.dataset.theme,backdrop:canvas,onStats:s=>{
  const mode=s.renderer==='webgl2'?'WebGL2':s.renderer==='canvas2d'?'Canvas':'Static';
  const info=s.active&&s.renderHz>0?Math.round(s.renderHz)+' кадров холста/с':s.quality;
  $('stats').textContent=mode+' / '+info;
  $('stats').title='Режим: '+s.quality+'; p95: '+num(Math.round(s.p95Ms||0))+' мс';
}});
for(const id of ['lens','satellite','drop']){
  const el=$(id);
  engine.attach(el,{id,shape:'circle',draggable:true,group:1});
  el.addEventListener('pointerdown',stop);
  el.addEventListener('keydown',e=>{
    const v={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
    if(!v)return;
    e.preventDefault();stop();
    const box=el.getBoundingClientRect(),bench=stage.getBoundingClientRect();
    const step=e.shiftKey?30:8;
    const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
    const dx=clamp(box.x-bench.x+box.width/2+step*v[0],box.width/2,bench.width-box.width/2);
    const dy=clamp(box.y-bench.y+box.height/2+step*v[1],box.height/2,bench.height-box.height/2);
    engine.move(id,[dx-bench.width*.47,dy-bench.height*.51]);
  });
}
for(let n=0;n<12;n++){
  const oval=document.createElementNS('http://www.w3.org/2000/svg','ellipse');
  for(const [k,v] of Object.entries({cx:50,cy:50,rx:22,ry:45,transform:'rotate('+(n*15)+' 50 50)'}))oval.setAttribute(k,v);
  document.querySelector('.rosette').append(oval);
}
const round={x:0,y:0,width:100,height:100,radius:50};
const square={...round,radius:13};
let squared=false;
// Sample the corner tangent of the interpolated outline, retaining a truly
// round SDF instead of dropping a lens to a low-resolution polygon on press.
let corner=50;
function updateLens(){
  const el=$('lens');
  engine.update('lens',{shape:'rect',radius:el.offsetWidth*corner/100});
  el.style.borderRadius=corner+'%';
}
const morph=createMorph(({points,active})=>{
  const diagonal=Math.min(...points.map(([x,y])=>x+y));
  corner=active?Math.max(0,Math.min(50,diagonal/(2-Math.SQRT2))):squared?square.radius:round.radius;
  updateLens();
},round,{samples:32});
$('morph').onclick=()=>{
  squared=!squared;pressed($('morph'),squared);
  morph.to(squared?square:round);
};
function refreshPlate(){
  paintPlate(canvas,stage.clientWidth,stage.clientHeight);
  engine.setBackdrop(canvas);updateLens();pose();
}
const resize=new ResizeObserver(refreshPlate);resize.observe(stage);
$('theme').onclick=()=>{
  const bright=root.dataset.theme!=='light';
  root.dataset.theme=bright?'light':'dark';
  label($('theme'),bright?'Тёмная тема':'Светлая тема');
  icon($('theme'),bright?'moon':'sun');
  engine.setTheme(root.dataset.theme);chrome?.changeTheme(root.dataset.theme);refreshPlate();swatches();
};
function quality(){
  stop();engine.setQuality($('quality').value);chrome?.quality($('quality').value);morph.set({reducedMotion:reduced()});
  $('playback').disabled=reduced();$('ripple').disabled=reduced()||!preset.rippleEnabled;
  $('hint').textContent=reduced()?'Статичный режим. Перематывайте вручную.':'Перемещайте линзы мышью или стрелками';
}
$('quality').onchange=quality;
motion.addEventListener('change',quality,appLife);
function ripple(){
  const field=stage.getBoundingClientRect(),lens=$('lens').getBoundingClientRect();
  engine.pulse(lens.x-field.x+lens.width/2,lens.y-field.y+lens.height/2,1);
}
$('ripple').onclick=ripple;
$('reset').onclick=()=>{stop();engine.reset();seek(0)};
stage.addEventListener('pointerdown',e=>{
  if(e.target!==stage)return;
  const r=stage.getBoundingClientRect();engine.pulse(e.clientX-r.left,e.clientY-r.top);
});
function pose(){
  const w=stage.clientWidth,h=stage.clientHeight,d=Math.min(w,h);
  const a=approach(preset.keys,cursor)/100;
  const x=Math.min(w*.38,d*.5),y=Math.min(w*.38,d*.49);
  // A positive margin remains between the CSS hit regions at every key.
  engine.move('satellite',[x*(1-a)+.349*d*a,-d*(.285-.155*a)]);
  engine.move('drop',[-(y*(1-a)+.318*d*a),d*(.248-.134*a)]);
}
function syncEngine(){
  const c=configOf(preset);
  if(engine.material!==c.material)engine.setMaterial(c.material);
  engine.setPhysics(c.physics);engine.setOptics(c.optics);engine.setFusion(c.fusion);
  engine.setOpticalPhysics(c.opticalPhysics);morph.set(c.physics);
}
function changed(before){
  if(before===JSON.stringify(preset))return;
  previous.push(before);if(previous.length>64)previous.shift();
  next.length=0;updateHistory();$('saved').value='';$('delete').disabled=true;
}
function edit(apply){
  const before=JSON.stringify(preset);apply();changed(before);
}
function updateHistory(){
  $('undo').disabled=!previous.length;$('redo').disabled=!next.length;
}
function step(from,to){
  if(!from.length)return;
  to.push(JSON.stringify(preset));preset=JSON.parse(from.pop());$('saved').value='';redraw();
}
$('undo').onclick=()=>step(previous,next);
$('redo').onclick=()=>step(next,previous);
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||document.querySelector('dialog[open]')||e.target.matches('textarea,input[type=text]'))return;
  if(e.code==='KeyZ'||e.code==='KeyY'){
    e.preventDefault();
    $((e.shiftKey||e.code==='KeyY')?'redo':'undo').click();
  }
});
function slider(el,value){
  el.value=value;
  el.style.setProperty('--pct',(value-el.min)/(el.max-el.min)*100+'%');
  chrome?.refreshRange(el);
}
function track(input,apply){
  let before;
  input.oninput=()=>{
    before??=JSON.stringify(preset);apply(+input.value);
  };
  input.onchange=()=>{
    if(before!==undefined)changed(before);before=undefined;
  };
}
const object=key=>sections.lighting.includes(key)?preset.lights[light]:sections.depth.includes(key)?preset.layers[layer]:preset;
function readField(key){
  const input=$(key),value=object(key)[key];
  slider(input,value);
  const display=num(value)+(scales[key][4]||'');
  $(key+'-value').textContent=display;input.setAttribute('aria-valuetext',display);
}
for(const [id,keys] of Object.entries(sections))for(const key of keys){
  const [name,min,max,tick]=scales[key];
  const row=document.createElement('label');
  row.className='param';row.textContent=name;
  const output=document.createElement('output');
  output.id=key+'-value';output.htmlFor=key;
  const input=document.createElement('input');
  Object.assign(input,{id:key,type:'range',min,max,step:tick});
  input.setAttribute('aria-label',name);
  track(input,value=>{object(key)[key]=value;readField(key);syncEngine()});
  row.append(output,input);$(id==='depth'?'depth-fields':id).append(row);
}
function fields(){
  for(const key of Object.keys(scales))readField(key);
  highlight('layers',layer);highlight('lights',light);
  $('follow').checked=preset.lights[light].followPointer;
  $('fusion').checked=preset.fusion;
  for(const feature of features)$(feature+'-enabled').checked=preset[feature+'Enabled'];
  $('ripple').disabled=reduced()||!preset.rippleEnabled;

}
const features=['depth','light','ripple'];
for(const name of features)$(name+'-enabled').onchange=()=>{
  edit(()=>preset[name+'Enabled']=$(name+'-enabled').checked);syncEngine();fields();
  if(name==='ripple'&&preset.rippleEnabled)ripple();
};
options('lights',['Основной','Контровой'],index=>{light=index;fields()});
options('layers',['Верхний','Средний','Нижний'],index=>{layer=index;fields()});
$('follow').onchange=()=>{edit(()=>preset.lights[light].followPointer=$('follow').checked);syncEngine()};
$('fusion').onchange=()=>{edit(()=>preset.fusion=$('fusion').checked);syncEngine()};
const ids=Object.keys(MATERIALS);
function use(value){
  edit(()=>preset=value);cursor=0;redraw();ripple();
}
function swatches(){
  options('presets',ids.map(id=>MATERIALS[id].label),i=>use(makePreset(ids[i])));
  [...$('presets').children].forEach((button,i)=>{
    const c=document.createElement('canvas');c.setAttribute('aria-hidden','true');
    swatch(c,ids[i]);button.prepend(c);button.dataset.material=ids[i];
  });
  highlight('presets',ids.indexOf(preset.material));
}
$('revert').onclick=()=>use(makePreset(preset.material));
function redraw(){
  stop();updateHistory();syncEngine();fields();highlight('presets',ids.indexOf(preset.material));
  $('material').textContent=preset.name;$('duration').value=preset.duration;
  engine.reset();graph();seek(cursor);
}
const trackArea=$('tl-graph'), keysEl=$('keys');
const view=timelineViewport(trackArea,({start,span,zoom})=>{
  const seek=$('seek');
  seek.min=Math.round(start);seek.max=Math.min(1000,Math.round(start+span));
  seek.value=cursor;
  $('tl-fit').textContent=Math.round(zoom*100)+'%';
  $('tl-minus').disabled=zoom<1.005;$('tl-plus').disabled=zoom>5.995;
  $('curve').setAttribute('viewBox',`${start*.6} 0 ${span*.6} 60`);
  positionKeys();
},{settle:reduced});
const zoomAnchor=()=>Math.min(1,Math.max(0,(cursor-view.get().start)/view.get().span));
$('tl-minus').onclick=()=>view.zoomBy(.8,zoomAnchor());
$('tl-plus').onclick=()=>view.zoomBy(1.25,zoomAnchor());
$('tl-fit').onclick=()=>view.reset();
let keyDrag=null, suppressClick=false;
function paintPath(){
  const path=[];
  for(let t=0;t<=1000;t+=5)path.push((t?'L':'M')+t*.6+' '+(55-approach(preset.keys,t)*.5));
  const graph=path.join(' ');
  $('curve').querySelector('.line').setAttribute('d',graph);
  $('curve').querySelector('.area').setAttribute('d',graph+'L600 60H0Z');
}
function positionKeys(){
  const {start,span}=view.get(),w=trackArea.clientWidth,h=trackArea.clientHeight;
  [...keysEl.children].forEach((button,i)=>{
    const point=preset.keys[i];if(!point)return;
    const [time,level]=point,x=(time-start)/span;
    button.hidden=x<-.001||x>1.001;
    button.style.transform=`translate(${x*w}px,${(55-level*.5)/60*h}px) translate(-50%,-50%)`;
    label(button,'Ключ '+num(time*preset.duration/1000)+' с, '+level+'%');
  });
}
function editAt(i,nextTime,value){
  const pt=preset.keys[i];
  if(i>0&&i<preset.keys.length-1)
    pt[0]=Math.max(preset.keys[i-1][0]+1,Math.min(preset.keys[i+1][0]-1,Math.round(nextTime)));
  pt[1]=Math.max(0,Math.min(100,Math.round(value)));
  positionKeys();paintPath();seek(pt[0]);
}
function graph(){
  paintPath();
  const buttons=preset.keys.map(([time,level],i)=>{
    const button=document.createElement('button');button.type='button';
    const mark=document.createElement('span');mark.className='tl-key-shape';mark.setAttribute('aria-hidden','true');
    button.append(mark);
    button.onclick=()=>{
      if(suppressClick){suppressClick=false;return;}
      stop();seek(preset.keys[i][0]);
    };
    button.addEventListener('keydown',e=>{
      const move={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,-1],ArrowUp:[0,1]}[e.key];if(!move)return;
      e.preventDefault();stop();
      const p=preset.keys[i],scale=e.shiftKey?10:1;
      edit(()=>editAt(i,p[0]+move[0]*2*scale,p[1]+move[1]*scale));
    });
    button.addEventListener('pointerdown',e=>{
      if(e.button!==0)return;
      stop();suppressClick=false;
      keyDrag={id:e.pointerId,x:e.clientX,y:e.clientY,i,before:JSON.stringify(preset),moved:false};
      button.setPointerCapture?.(e.pointerId);
    });
    button.addEventListener('pointermove',e=>{
      if(keyDrag?.id!==e.pointerId)return;
      if(!keyDrag.moved&&Math.hypot(e.clientX-keyDrag.x,e.clientY-keyDrag.y)<3)return;
      const r=trackArea.getBoundingClientRect(),v=view.get();
      keyDrag.moved=true;button.dataset.moving='';
      editAt(i,v.start+(e.clientX-r.left)/r.width*v.span, (55-(e.clientY-r.top)/r.height*60)*2);
    });
    function release(e){
      if(keyDrag?.id!==e.pointerId)return;
      if(keyDrag.moved){
        suppressClick=true;changed(keyDrag.before);
        if(!reduced()&&typeof mark.animate==='function'){
          const spring=new Spring(.73);spring.target=1;
          const frames=[{transform:'rotate(45deg) scale(.73)'}];
          for(let n=0;n<20;n++)frames.push({transform:'rotate(45deg) scale('+spring.step(1/48,.89,.34)+')'});
          frames.push({transform:'rotate(45deg) scale(1)'});
          mark.animate(frames,{duration:460,easing:'linear'});
        }
      }
      keyDrag=null;delete button.dataset.moving;
    }
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(ev,release);
    return button;
  });
  keysEl.replaceChildren(...buttons);positionKeys();
}
const timelineResize=new ResizeObserver(()=>view.refresh());timelineResize.observe(trackArea);
function seek(time){
  cursor=Math.round(time);
  $('seek').value=cursor;
  $('clock').textContent=(cursor*preset.duration/1000).toFixed(2).replace('.',',')+' с';
  const value=Math.round(approach(preset.keys,cursor));
  slider($('approach'),value);$('distance').textContent=value+'%';
  const at=preset.keys.findIndex(k=>k[0]===cursor);
  highlight('keys',at);$('remove-key').disabled=at<1||at===preset.keys.length-1;
  $('add-key').disabled=at!==-1||preset.keys.length>=32;pose();
}
function key(value){
  const found=preset.keys.find(k=>k[0]===cursor);
  if(found)found[1]=value;
  else if(preset.keys.length<32){
    preset.keys.push([cursor,value]);preset.keys.sort((a,b)=>a[0]-b[0]);
  }else notify('На шкале уже 32 ключа');
  graph();seek(cursor);
}
$('add-key').onclick=()=>{stop();edit(()=>key(+$('approach').value))};
$('remove-key').onclick=()=>{
  stop();edit(()=>preset.keys=preset.keys.filter(k=>k[0]!==cursor));graph();seek(cursor);
};
$('duration').onchange=()=>{
  stop();edit(()=>preset.duration=+$('duration').value);graph();seek(cursor);
};
track($('approach'),v=>{stop();key(v)});
$('seek').oninput=e=>{stop();seek(+e.target.value)};
function playing(on){
  pressed($('playback'),on);label($('playback'),on?'Пауза':'Воспроизвести');icon($('playback'),on?'pause':'play');
}
function stop(){
  if(!frame)return;
  if(frame)cancelFrame(window,frame);
  frame=0;last=0;playing(false);
}
function tick(t){
  if(reduced()||document.hidden)return stop();
  if(!last)last=t;
  if($('quality').value!=='eco'||t-last>=32){
    seek(Math.min(1000,cursor+(t-last)/preset.duration));last=t;
  }
  if(cursor===1000)return stop();
  frame=requestFrame(window,tick);
}
$('playback').onclick=()=>{
  if(frame||reduced())return stop();
  if(cursor>=1000)seek(0);
  engine.move('lens',[0,0]);playing(true);frame=requestFrame(window,tick);
};
function showLibrary(){
  $('saved').replaceChildren(new Option('Выбрать…',''),...library.map((item,i)=>new Option(item.name,i)));
  $('delete').disabled=true;
}
function persist(list){
  try{localStorage.setItem(storageKey,JSON.stringify(list));}
  catch{notify('Хранилище недоступно. Скачайте JSON.');return false}
  library=list;showLibrary();return true;
}
try{
  const records=JSON.parse(localStorage.getItem(storageKey)||'[]');
  library=records.slice(0,100).map(readPreset);
}catch{notify('Не удалось прочитать локальные материалы')}
showLibrary();
$('save').onclick=()=>{
  stop();$('name').value=preset.name;$('save-dialog').showModal();$('name').select();
};
$('store').onsubmit=e=>{
  e.preventDefault();
  const name=$('name').value.trim();
  if(!name)return $('name').focus();
  if(library.length>=100){$('save-dialog').close();notify('Уже сохранено 100 материалов');return}
  const item=readPreset({...preset,name});
  $('save-dialog').close();
  if(persist([...library,item])){
    edit(()=>preset.name=name);$('material').textContent=name;
    $('saved').value=String(library.length-1);$('delete').disabled=false;
    notify('Материал сохранён');
  }
};
$('saved').onchange=()=>{
  const id=$('saved').value;
  if(id!=='')use(structuredClone(library[id]));
  $('saved').value=id;$('delete').disabled=id==='';
};
$('delete').onclick=()=>{
  const choice=$('saved').value;
  if(choice!==''&&confirm('Удалить «'+library[choice].name+'» из браузера?'))persist(library.filter((_,i)=>i!==+choice));
};
$('import').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  try{
    if(file.size>65536)throw new TypeError();
    const item=readPreset(JSON.parse(await file.text()));
    use(item);notify('Материал импортирован');
  }catch{notify('Нужен JSON Gravity Studio 0.4 до 64 КБ')}
};
const formats=['JSON','JS','TS','React'];
let selected=0;
function code(index){
  selected=index;highlight('formats',index);
  $('code').value=generate(preset,formats[index]);
  $('export-note').textContent=index
    ?'Подключение материала через gravity-field. Шкала анимации и звуковой вход не включены.'
    :'Полный пресет со светом, слоями и ключами. Импортируйте этот файл в Studio.';
  $('copy').textContent='Копировать';
}
options('formats',formats,code);
$('export').onclick=()=>{stop();code(selected);$('export-dialog').showModal()};
document.querySelectorAll('.dismiss').forEach(button=>button.onclick=()=>button.closest('dialog').close());
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('code').value);$('copy').textContent='Скопировано'}
  catch{$('code').select();$('copy').textContent='Выделено: Ctrl+C'}
};
$('download-file').onclick=()=>{
  const link=document.createElement('a');
  const url=URL.createObjectURL(new Blob([$('code').value],{type:selected?'text/plain':'application/json'}));
  link.href=url;link.download='gravity-'+preset.material+'.'+['json','js','ts','jsx'][selected];
  link.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
};
const music=$('music');
let localURL=null,context,source,signalTimeout;
const audio=createGravityAudio({
  onFrame:metrics=>{engine.setAudioFeatures(metrics,{sensitivity:preset.sensitivity});$('meter').value=metrics.amplitude},
  onState:mode=>{
    const live=mode==='microphone';
    $('listen').textContent=live?'Выключить микрофон':'Включить микрофон';
    pressed($('listen'),live);
  }
});
function quiet(){
  music.pause();clearTimeout(signalTimeout);audio.stop();
}
$('listen').onclick=async()=>{
  if(audio.mode==='microphone')return quiet();
  quiet();$('listen').disabled=true;
  try{await audio.startMicrophone()}catch{notify('Микрофон недоступен. Проверьте разрешение.')}
  finally{$('listen').disabled=false}
};
$('test-tone').onclick=()=>{
  quiet();audio.push({amplitude:.83,peak:.94,bass:.68,mid:.57,treble:.8});
  signalTimeout=setTimeout(()=>audio.stop(),700);
};
$('open-track').onclick=()=>$('track').click();
$('track').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  quiet();if(localURL)URL.revokeObjectURL(localURL);
  music.hidden=false;music.src=localURL=URL.createObjectURL(file);
  try{await music.play()}catch{notify('Не удалось открыть аудиофайл')}
};
music.onplay=async()=>{
  try{
    clearTimeout(signalTimeout);audio.stop();
    if(!context){
      context=new AudioContext();source=context.createMediaElementSource(music);source.connect(context.destination);
    }
    await context.resume();
    if(!music.paused)await audio.connect(source);
  }catch{music.pause();notify('Аудиоанализ недоступен')}
};
music.onpause=()=>{if(audio.mode==='node')audio.stop()};
document.addEventListener('visibilitychange',()=>{if(document.hidden){quiet();stop()}},appLife);
let disposed=false;
window.addEventListener('pagehide',e=>{
  if(disposed)return;
  quiet();stop();
  if(e.persisted)return;
  disposed=true;
  audio.destroy();context?.close();if(localURL)URL.revokeObjectURL(localURL);
  clearTimeout(messageTimer);mounts.abort();timelineResize.disconnect();view.destroy();chrome?.destroy();
  resize.disconnect();morph.destroy();engine.destroy();
});
swatches();quality();redraw();refreshPlate();
const inputParams=new URLSearchParams(location.search);
chrome=setupStudioChrome({preview:engine,notify,initialTheme:inputParams.get('theme')});
const catalogPreset=inputParams.get('preset');
if(catalogPreset&&/^[a-z0-9-]{1,48}$/.test(catalogPreset)){
  import('../marketplace/catalog.js').then(({getPreset})=>{
    const item=getPreset(catalogPreset);
    if(item){use(readPreset(item));notify('Материал из каталога загружен');}
    else notify('Материал не найден');
  }).catch(()=>notify('Каталог недоступен'));
}
