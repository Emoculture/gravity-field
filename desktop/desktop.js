import {
  MaterialEngine, MATERIALS, createGravityWindows, createGravityCards, createGravityTooltip,
  createMagneticDock, createLiquidSwitch, createMorphingMenu, createLiquidContextMenu,
  createLiquidNotifications, createElasticScrollbar, WAVES, createMotion, magneticTabs,
  elasticSlider, setMotionQuality, bindMotionOptics, bloomDialog, createGravityIdle
} from '../lib/index.js';

const $ = id => document.getElementById(id);
const stage = $('desktop'), area = $('workspace'), deck = $('deck');
const media = matchMedia('(prefers-reduced-motion: reduce)');
const ctrl = new AbortController();
const listen = (el, event, fn) => el.addEventListener(event, fn, {signal: ctrl.signal});
const icon = name => '<svg aria-hidden="true"><use href="#'+name+'"/></svg>';
const win = id => document.querySelector('[data-gravity-window="'+id+'"]');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
let material='glass', theme='dark', waveform='sine', quality='auto', phase=0, amplitude=.6;
const still = () => media.matches || quality==='static';
const defaults = {mass:1, attraction:.42, repulsion:.44, viscosity:.64, elasticity:.71, inertia:.58, refraction:.72};
const config = {...defaults};
const fields = {mass:'Масса',attraction:'Притяжение',repulsion:'Отталкивание',viscosity:'Вязкость',elasticity:'Упругость',inertia:'Инерция',refraction:'Преломление'};
const surfacePhysics = () => {
  const {attraction,viscosity,elasticity} = config;
  return {attraction,viscosity,elasticity};
};
function worldOptions() {
  const {refraction,...options} = config;
  return {...options, quality:still()?'static':quality==='eco'?'eco':'full', reducedMotion:still()};
}

// Paint a folded copper-and-sage weave once per resize or palette change.
// The same bitmap is the shader's refraction source, not a second CSS copy.
const backdrop = document.createElement('canvas');
function wallpaper() {
  const w = stage.clientWidth, h = stage.clientHeight;
  const scale = Math.min(1.5,devicePixelRatio,2100/w,1500/h);
  backdrop.width=w*scale; backdrop.height=h*scale;
  const c=backdrop.getContext('2d'), light=theme==='light';
  c.scale(scale,scale);
  const base=c.createLinearGradient(0,0,w,h);
  (light?['#ecdfce','#f4e9d8','#dfdfc9']:['#201c1a','#121512','#20251e']).forEach((col,i)=>base.addColorStop(i*.5,col));
  c.fillStyle=base;c.fillRect(0,0,w,h);
  const band=c.createLinearGradient(0,h*.48,w,h*.2);
  const tones=light
    ? ['#a4492b','#df7337','#854021','#cb835e','#7c875d','#73875e','#3b5547']
    : ['#d66535','#ffa062','#ffcb9c','#ff8454','#e6d5aa','#c3e3a8','#8cc3aa'];
  tones.forEach((v,i)=>band.addColorStop(i/6,v));
  c.strokeStyle=band;
  for(let n=0;n<360;n++) {
    const t=n/359;
    c.lineWidth=n%15===0?1.45:.85;
    c.globalAlpha=(.06+.6*Math.pow(Math.sin(Math.PI*t),2))*(n%15===0?1:.64)*(light?.69:1);
    c.beginPath();
    for(let i=0;i<=230;i++){
      const u=i/230, bend=5.45*u+1.3*t;
      const y=.5+.3*Math.sin(bend)+.075*Math.sin(10*u+3*t)+
        (t-.5)*(.96-.72*Math.cos(8*u-1.6*t))+.04*Math.cos(16*u-t*5);
      c.lineTo(w*u,h*y);
    }
    c.stroke();
  }
  c.globalAlpha=1;
  const edge=c.createLinearGradient(0,0,0,h);
  const shade=light?'#f5efdf':'#0a0d0b';
  for(const [x,a] of [[0,'f0'],[.2,'12'],[.7,'00'],[1,'c0']])edge.addColorStop(x,shade+a);
  c.fillStyle=edge;c.fillRect(0,0,w,h);
  c.fillStyle=light?'#35230640':'#fff7dd3e';
  for(let y=16;y<h;y+=32)for(let x=16;x<w;x+=32)c.fillRect(x,y,1,1);
}

// Three small studies, drawn as contours instead of generic material icons.
function previews() {
  for(const el of deck.querySelectorAll('button')){
    const canvas=el.querySelector('canvas'), c=canvas.getContext('2d');
    c.clearRect(0,0,240,156);
    c.save();c.translate(120,80);
    const glass=el.id==='glass', ferro=el.id==='ferrofluid';
    const color=glass?'--cool':ferro?'--sage':'--amber';
    c.strokeStyle=getComputedStyle(stage).getPropertyValue(color);
    c.lineWidth=1.6;
    for(let i=0;i<24;i++){
      c.globalAlpha=.35+.55*Math.abs(Math.cos(i*.18));
      c.beginPath();
      if(glass)c.ellipse(0,0,58,17+i*.65,i*.13,0,Math.PI*2);
      else for(let j=0;j<=140;j++){
        const a=j*Math.PI/70;
        const r=ferro?32+i*.62+(14+i*.3)*Math.pow(Math.cos(a*4.5+.03*i),6):35+i*.95+8*Math.sin(a*3+i*.14);
        c.lineTo(Math.cos(a)*r*(ferro?1:1.13), Math.sin(a)*r*(ferro?1:.86));
      }
      c.stroke();
    }
    c.restore();
  }
}

function titlebars(){
  for(const el of area.querySelectorAll('[data-gravity-window]')){
    const grip=el.querySelector('[data-gravity-title]');
    grip.title='Стрелки для перемещения, Alt и стрелки для размера';
    for(const [name,label,glyph] of [['minimize','Свернуть','min'],['maximize','Развернуть','max'],['close','Закрыть','close']]){
      const b=document.createElement('button');
      b.dataset.gravityWindowAction=name; b.setAttribute('aria-label',label);
      b.innerHTML=icon(glyph);grip.append(b);
    }
    const corner=document.createElement('div');
    corner.dataset.gravityResize='';corner.setAttribute('aria-label','Изменить размер стрелками');
    corner.innerHTML=icon('resize');el.append(corner);
  }
}

function arrange(){
  const w=area.clientWidth,h=area.clientHeight, mobile=w<810||h<440;
  const side=w>=520 && h<440;
  deck.toggleAttribute('data-side',side);
  const margin=mobile?12:clamp(w*.06,24,90);
  const size=deck.querySelector('button').offsetWidth;
  const width=3*size+24;
  const gap=clamp(w*.048,28,92);
  const mw=side?Math.min(564,w-size-40):mobile?Math.min(w-24,564):Math.min(560,w-2*margin-width-gap);
  const left=(w-(side?mw+16+size:mobile?mw:mw+width+gap))/2;
  const cardHeight=Math.ceil(size*1.14);
  const mh=side?h-16:mobile?Math.min(h-cardHeight-32,436):Math.min(h-36,516);
  const y=side?8:mobile?Math.max(8,(h-mh-cardHeight-16)/2):Math.max(8,(h-mh)/2-12);
  const jh=mobile?Math.min(360,h-32):clamp(h-size*1.14-68,192,336);
  const jx=mobile?(w-Math.min(416,w-24))/2:left+mw+gap;
  const jy=mobile?24:(h-jh-size*1.14-28)/2;
  function seed(id,x,y,width,height,hidden=false){
    const el=win(id);
    Object.assign(el.dataset,{gravityX:x,gravityY:y,gravityWidth:width,gravityHeight:height});
    el.hidden=hidden;
  }
  seed('mixer',left,y,mw,Math.max(mh,160));
  seed('journal',jx,jy,mobile?Math.min(416,w-24):width,jh,mobile);
  seed('settings',(w-Math.min(400,w-24))/2,Math.max(8,(h-604)/2),Math.min(400,w-24),Math.min(h-16,604),true);
  const mini=Math.min(72,Math.floor((h-40)/3));
  deck.style.setProperty('--mini',mini+'px');
  deck.style.setProperty('--start',(side?left+mw+16:mobile?(w-width)/2:jx)+'px');
  deck.style.setProperty('--row',(side?(h-3*mini-24)/2:mobile?y+mh+16:jy+jh+28)+'px');
}

const stamp = new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
function entry(text,glyph) {
  const item=document.createElement('li');
  if(glyph)item.innerHTML=icon(glyph);
  else {
    const time=document.createElement('time');time.textContent=stamp.format(new Date());item.append(time);
  }
  const span=document.createElement('span');span.textContent=text;item.append(span);
  const log=$('log-list');
  if(glyph)log.append(item);else log.prepend(item);
  if(log.children.length>60)log.lastElementChild.remove();
}
for(const [glyph,text] of [
  ['orbit','Перетащите окно за заголовок и отпустите у края.'],
  ['diamond','Нажмите на образец, чтобы сменить материал. Сдвиньте образцы вместе.'],
  ['wave','Выберите волну и дайте импульс полю.'],
  ['bell','Колокольчик внизу выпускает капли уведомлений.'],
  ['controls','В настройках меняются масса, вязкость и упругость.'],
  ['dots','Для меню нажмите правую кнопку или удерживайте фон.'],
  ['resize','Потяните нижний угол окна или меняйте размер стрелками.'],
  ['code','Скопируйте код или сохраните параметры в JSON.']
])entry(text,glyph);

// Consume the engine's throttled samples; opening the panel never starts a clock.
const panel=$('diagnostics'), meter=$('metrics');
const ms=value=>Number.isFinite(value)&&value>=0?value.toFixed(2).replace('.',',')+' мс':'N/A';
function report(id,text){
  const el=$(id);
  if(el.textContent!==text)el.textContent=text;
}
function showStats(stats){
  const gl=stats.renderer==='webgl2';
  const backend=gl?'WebGL2':stats.renderer==='canvas2d'?'Canvas 2D':'Static';
  const mode=backend+' / '+stats.quality;
  const fps=stats.active?(stats.fps>0?String(Math.round(stats.fps)):'N/A'):'0';
  report('renderer',mode);
  report('fps',stats.active?fps+' FPS':'Покой');
  if(panel.hidden)return;
  const gpu=gl?stats.rendererStats:null;
  const load=Number.isFinite(stats.cpuMs)?Math.round(stats.cpuMs*6):null;
  report('diag-renderer',mode);
  report('diag-state',stats.active?'В работе':'Покой');
  report('diag-fps',fps);
  report('diag-frame',stats.frameMs>0?ms(stats.frameMs):'N/A');
  report('diag-p95',stats.p95Ms>0?ms(stats.p95Ms):'N/A');
  report('diag-cpu',ms(stats.cpuMs));
  report('diag-load',load===null?'N/A':load+'%');
  report('diag-gpu',ms(gpu?.gpuMs));
  report('diag-draws',String(gpu?.drawCalls??'N/A'));
  report('diag-visible',String(stats.visible??'N/A'));
  report('diag-scale',gl&&stats.resolutionScale>0?Math.round(stats.resolutionScale*100)+'%':'N/A');
  panel.style.setProperty('--load',clamp(load??0,0,100)+'%');
}
function showDiagnostics(open){
  panel.hidden=!open;
  meter.setAttribute('aria-expanded',String(open));
  if(open)showStats(engine.stats);
  else meter.focus({preventScroll:true});
}
listen(meter,'click',()=>showDiagnostics(panel.hidden));
listen($('diagnostics-close'),'click',()=>showDiagnostics(false));
listen(document,'keydown',event=>{
  if(event.key==='Escape'&&!panel.hidden&&!event.defaultPrevented&&
      !$('export-modal').open&&$('more-panel').hidden&&$('context-panel').hidden){
    event.preventDefault();showDiagnostics(false);
  }
});

titlebars();arrange();wallpaper();previews();
export const engine=new MaterialEngine({root:stage,backdrop,quality,theme,material,onStats:showStats});

const names={mixer:'Генератор',journal:'Журнал',settings:'Физика'};
const actions={show:'открыто',close:'закрыто',minimize:'свёрнуто',maximize:'на весь экран',restore:'исходный размер',move:'перемещено',resize:'новый размер'};
function windowChanged({id,action,mode}){
  if(action!=='reset'&&!win(id).hidden)idle.activate(id);
  const button=win(id).querySelector('[data-gravity-window-action=maximize]');
  const max=mode==='maximized';
  button.innerHTML=icon(max?'restore':'max');
  button.setAttribute('aria-label',max?'Восстановить':'Развернуть');
  if(action!=='reset')entry(names[id]+': '+actions[action]);
  if(id==='mixer'&&win(id).hidden)repeat.set(false);
  if(['close','minimize'].includes(action))$('dock').querySelector('[data-value="'+id+'"]').focus({preventScroll:true});
  if(id==='journal')scrollbar.refresh();
  if(id==='mixer'&&!win(id).hidden)tabs.refresh();
  engine.invalidate();
}
export let windows=createGravityWindows(area,{engine,...worldOptions(),onChange:windowChanged});
export const idle=createGravityIdle(area,{engine});
export const cards=createGravityCards(deck,{engine,...worldOptions()});
export const scrollbar=createElasticScrollbar($('log-list'),$('log-rail'),{engine});
export const notifications=createLiquidNotifications(stage,{engine});
export const menu=createMorphingMenu($('more'),$('more-panel'),{engine,onSelect:command});
export const contextMenu=createLiquidContextMenu(stage,$('context-panel'),{engine,onSelect:command});
export const dock=createMagneticDock($('dock'),{engine,onSelect:command});
export const tooltips=createGravityTooltip(stage,{engine});
const dialog=bloomDialog($('export-modal'),$('export'));

const repeat=createLiquidSwitch($('switch'),{engine,onChange(on){
  if(on){motion.start();sendPulse();}
  else motion.pause();
  entry('Повтор'+(on?' включён':' выключен'));
}});
const tabs=magneticTabs($('waveforms'),{onChange(value,button){
  waveform=value;
  motion.set({waveform});
  entry('Сигнал: '+button.getAttribute('aria-label'));
  sendPulse();
}});

// The pulse travels the same way through glass optics, the trace and both
// independent motion worlds, without keeping the compositor busy at rest.
function sendPulse(){
  if(!win('mixer').hidden) {
    const rect=$('signal').getBoundingClientRect();
    engine.pulse(rect.left+rect.width/2,rect.top+rect.height/2,amplitude);
  } else engine.pulse(stage.clientWidth/2,stage.clientHeight/2,amplitude);
  if(!still()){
    windows.impulse('mixer',-36*amplitude,-135*amplitude);
    windows.impulse('journal',80*amplitude,28*amplitude);
    for(const [i,p] of cards.world.snapshot().entries())cards.world.kick(p.id,(i-1)*110*amplitude,-145*amplitude);
    cards.refresh();
  }
  signal();
}
let lastCycle=0;
const motion=createMotion(frame=>{
  const wrapped=phase>frame.phase && frame.time-lastCycle>.45;
  phase=frame.phase;
  if(wrapped){lastCycle=frame.time;sendPulse();}
  else signal();
},{waveform,autoplay:false,frequency:1,amplitude:60});
function signal(){
  const cv=$('signal'),w=cv.clientWidth,h=cv.clientHeight;
  if(!w||!h)return;
  const ratio=Math.min(quality==='eco'?1:2,devicePixelRatio);
  if(cv.width!==Math.round(w*ratio)||cv.height!==Math.round(h*ratio)){
    cv.width=Math.round(w*ratio);cv.height=Math.round(h*ratio);
  }
  const c=cv.getContext('2d'),style=getComputedStyle(stage);
  c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h);
  c.strokeStyle=style.getPropertyValue('--edge');c.lineWidth=1;
  for(let x=0;x<w;x+=16)c.strokeRect(x,.38*h,1,.24*h);
  const tint=c.createLinearGradient(0,0,w,0);
  ['--accent','--amber','--sage','--chart'].forEach((color,i)=>tint.addColorStop(i/3,style.getPropertyValue(color)));
  c.strokeStyle=tint;c.lineJoin='round';
  const sample=WAVES[waveform]??WAVES.sine;
  for(let line=0;line<21;line++){
    const t=line/20;
    c.globalAlpha=line===0?1:.48-.35*t;c.lineWidth=line===0?1.9:.82;
    c.beginPath();
    for(let x=0;x<=w;x+=2){
      const u=x/w;
      const dy=sample(2*u+phase+.3*t)*(.95-.48*t)*amplitude;
      c.lineTo(x,h*(.5-.48*dy));
    }
    c.stroke();
  }
}
const chartObserver=new ResizeObserver(signal);chartObserver.observe($('signal'));
const rolls=new Map();
for(const [key,name] of Object.entries(fields)){
  const label=document.createElement('label');
  label.htmlFor=key;label.textContent=name;
  const out=document.createElement('output');out.htmlFor.add(key);label.append(out);
  const wrapper=document.createElement('span');wrapper.className='motion-slider';
  const input=document.createElement('input');input.type='range';input.id=key;
  input.min=key==='mass'?10:0;input.max=key==='mass'?500:100;input.value=Math.round(config[key]*100);
  wrapper.append(input);$('ranges').append(label,wrapper);
  listen(input,'input',()=>{config[key]=input.valueAsNumber/100;updateKnob(key);applyPhysics();});
  listen(input,'change',()=>entry(name+': '+out.value));
}
const idleFields=document.createElement('fieldset');
idleFields.id='idle-settings';
const idleHeading=document.createElement('legend');idleHeading.textContent='Gravity Idle';
idleFields.append(idleHeading);
for(const [id,title,min,max,initial,suffix,apply] of [
  ['idle-time','Бездействие',5,180,30,' с',value=>idle.set({idleMs:value*1000})],
  ['idle-intensity','Плотность при работе',0,100,65,'%',value=>idle.set({intensity:value/100})]
]){
  const label=document.createElement('label');
  label.htmlFor=id;label.textContent=title;
  const out=document.createElement('output');out.htmlFor.add(id);label.append(out);
  const wrapper=document.createElement('span');wrapper.className='motion-slider';
  const input=document.createElement('input');input.type='range';input.id=id;
  Object.assign(input,{min,max,value:initial});
  out.value=initial+suffix;wrapper.append(input);idleFields.append(label,wrapper);
  listen(input,'input',()=>{out.value=input.value+suffix;apply(input.valueAsNumber);});
  listen(input,'change',()=>entry(title+': '+out.value));
}
$('settings-body').insertBefore(idleFields,$('settings-body').querySelector('.transport'));
for(const input of document.querySelectorAll('.motion-slider input'))rolls.set(input.id,elasticSlider(input));
const optics=bindMotionOptics({root:stage,engine});
function updateKnob(key) {
  const value=config[key];
  $(key).value=Math.round(value*100);
  $('ranges').querySelector('output[for="'+key+'"]').value=key==='mass'?value.toLocaleString('ru-RU')+'×':Math.round(value*100)+'%';
  rolls.get(key).refresh();
}
function applyPhysics(){
  windows.setOptions(worldOptions());cards.set(worldOptions());
  engine.setPhysics(surfacePhysics());engine.setOptics({refraction:config.refraction});
  motion.set({viscosity:config.viscosity,elasticity:config.elasticity});
}
function applyMode(){
  engine.setQuality(quality);setMotionQuality(stage,still()?'static':quality);
  idle.set({reducedMotion:still()});
  if(still())repeat.set(false);
  $('switch').disabled=still();
  $('switch').title=still()?'Повтор недоступен без анимации':'Повторять импульс';
  motion.set({quality:still()?'static':quality==='eco'?'eco':'full'});
  applyPhysics();optics.refresh();signal();
}
function selectMaterial(id){
  const preset=MATERIALS[id];material=id;
  for(const el of deck.querySelectorAll('button'))el.setAttribute('aria-pressed',el.id===id);
  $('material').textContent=preset.label;
  engine.setMaterial(id);
  for(const k of ['attraction','viscosity','elasticity','refraction']){
    config[k]=preset[k];updateKnob(k);
  }
  applyPhysics();sendPulse();
  entry('Материал: '+preset.label);
}
let anchor;
for(const el of deck.querySelectorAll('button')){
  listen(el,'pointerdown',e=>anchor=[e.clientX,e.clientY]);
  listen(el,'click',e=>{
    if(!e.detail||!anchor||Math.hypot(e.clientX-anchor[0],e.clientY-anchor[1])<7)selectMaterial(el.id);
  });
}
listen($('amplitude'),'input',e=>{
  amplitude=e.target.valueAsNumber/100;
  $('amplitude').setAttribute('aria-valuetext',e.target.value+'%');
  document.querySelector('output[for=amplitude]').value=e.target.value+'%';
  signal();
});
listen($('quality'),'change',e=>{quality=e.target.value;applyMode();entry('Качество: '+e.target.selectedOptions[0].textContent);});
listen(media,'change',applyMode);
listen($('defaults'),'click',()=>{
  Object.assign(config,defaults);
  idle.set({idleMs:30000,intensity:.65});
  for(const [id,value,suffix] of [['idle-time',30,' с'],['idle-intensity',65,'%']]){
    $(id).value=value;$('idle-settings').querySelector('output[for='+id+']').value=value+suffix;rolls.get(id).refresh();
  }
  for(const k of Object.keys(fields))updateKnob(k);
  selectMaterial(material);entry('Восстановлены параметры материала');
});

function command(key,source){
  if(key in names){
    windows.show(key);
    if(!still())windows.impulse(key,0,-66);
    if(key==='settings')for(const [name,roll] of rolls){if(name!=='amplitude')roll.refresh();}
    return;
  }
  if(key==='theme'){
    theme=theme==='dark'?'light':'dark';
    document.documentElement.dataset.theme=theme;
    $('theme').innerHTML=icon(theme==='light'?'moon':'sun');
    $('theme').setAttribute('aria-label',theme==='light'?'Тёмная тема':'Светлая тема');
    wallpaper();engine.setTheme(theme);engine.setBackdrop(backdrop);previews();signal();optics.refresh();
  }
  if(key==='reset'){
    windows.reset();idle.reset();cards.reset();notifications.clear();
    entry('Окна и образцы на исходных местах');
  }
  if(key==='toast'){
    notifications.push('Амплитуда '+Math.round(amplitude*100)+'%, '+$('waveforms').querySelector('[aria-pressed=true]').getAttribute('aria-label').toLowerCase()+'.',{title:MATERIALS[material].label});
    sendPulse();entry('Параметры отправлены в уведомление');
  }
  if(key==='pulse'){sendPulse();entry('Импульс '+Math.round(amplitude*100)+'%');}
  if(key==='export')showExport(source);
  if(key==='lab')location.assign('../');
}
for(const id of ['pulse','reset','theme','export'])listen($(id),'click',()=>command(id,$(id)));
for(const key of Object.keys(fields))updateKnob(key);
applyMode();

function snapshot(){
  return {material,theme,quality,physics:surfacePhysics(),optics:{refraction:config.refraction},world:worldOptions(),
    oscillator:{waveform,frequency:1,amplitude:Math.round(amplitude*100)},idle:idle.settings(),windows:windows.snapshot()};
}
function showExport(source){
  const json=JSON.stringify(snapshot(),null,2);
  $('copy-status').textContent='';
  $('snippet').textContent=[
    "import { MaterialEngine, createGravityWindows, createGravityCards, createMotion, createGravityIdle } from 'gravity-field';",
    "import 'gravity-field/interactive-windows.css';",
    "import 'gravity-field/interactive-visuals.css';",
    "",
    "// Разметка: #desktop содержит #workspace и #deck.",
    "// Внутри: [data-gravity-window] с [data-gravity-title] и [data-gf-card].",
    "const options = "+json+";",
    "const root = document.querySelector('#desktop');",
    "const engine = new MaterialEngine({ root, ...options });",
    "engine.setOptics(options.optics);",
    "const workspace = root.querySelector('#workspace');",
    "for (const el of workspace.querySelectorAll('[data-gravity-window]')) {",
    "  const state = options.windows.find(s => s.id === el.dataset.gravityWindow);",
    "  if (!state) continue;",
    "  const { x, y, width, height } = state.rect;",
    "  Object.assign(el.dataset, {gravityX:x, gravityY:y, gravityWidth:width, gravityHeight:height});",
    "  el.hidden = ['closed','minimized'].includes(state.mode);",
    "}",
    "const panels = createGravityWindows(workspace, {engine, ...options.world});",
    "const idle = createGravityIdle(workspace, {engine, ...options.idle});",
    "const deck = createGravityCards(root.querySelector('#deck'), {engine, ...options.world});",
    "for (const s of options.windows) if (s.mode === 'maximized') panels.maximize(s.id);",
    "// Необязательно: [data-gravity-oscillator] на свободном дочернем узле.",
    "const target = root.querySelector('[data-gravity-oscillator]');",
    "const motion = target && createMotion(target, {",
    "  ...options.oscillator, ...options.physics, quality: options.world.quality,",
    "  amplitude: 0.01 * options.oscillator.amplitude * Math.min(100, root.clientHeight / 4)",
    "});",
    "// При размонтировании: motion?.destroy(); deck.destroy(); idle.destroy(); panels.destroy(); engine.destroy();"
  ].join('\n');
  $('download').onclick=()=>{
    const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='gravity-desktop.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1200);
  };
  dialog.open(source);
}
listen($('copy'),'click',async()=>{
  try{
    await navigator.clipboard.writeText($('snippet').textContent);
    $('copy-status').textContent='Код скопирован';
  }catch{
    const r=document.createRange();r.selectNodeContents($('snippet'));getSelection().removeAllRanges();getSelection().addRange(r);
    $('copy-status').textContent='Код выделен. Выберите «Копировать».';
  }
});
listen($('exit'),'click',()=>dialog.close());

// Re-seed only across responsive layout breaks, not for every pointer drag
// or when a mobile browser hides its address bar.
let width=area.clientWidth, height=area.clientHeight, short=height<440, painted=stage.clientWidth+':'+stage.clientHeight;
const resizeObserver=new ResizeObserver(()=>{
  const size=stage.clientWidth+':'+stage.clientHeight;
  if(size===painted)return;
  painted=size;
  wallpaper();engine.setBackdrop(backdrop);
  if(width!==area.clientWidth||short!==(area.clientHeight<440)||
      ((area.clientWidth<720||short)&&Math.abs(area.clientHeight-height)>24)){
    width=area.clientWidth;height=area.clientHeight;short=height<440;
    windows.destroy();arrange();
    // Discard stale desktop anchors before clamping offsets to phone bounds.
    cards.refresh();cards.world.clear();cards.reset();
    windows=createGravityWindows(area,{engine,...worldOptions(),onChange:windowChanged});
    idle.refresh();
  }
});
resizeObserver.observe(stage);
export function destroy(){
  ctrl.abort();chartObserver.disconnect();resizeObserver.disconnect();motion.destroy();
  for(const item of [optics,tooltips,dock,contextMenu,menu,notifications,scrollbar,cards,repeat,tabs,...rolls.values(),dialog,idle,windows,engine])item.destroy();
}
listen(window,'pagehide',e=>{if(!e.persisted)destroy();});
