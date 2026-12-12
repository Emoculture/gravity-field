import { requestFrame, cancelFrame } from './lib/frame-clock.js';
import { createMotion, sampleWave, normalizeMotion } from './lib/motion.js';
import { magneticTabs, elasticSlider, fluidToggle, growingMenu, bloomDialog, animateLayout, setMotionQuality } from './lib/motion-controls.js';
import { bindMotionOptics } from './lib/motion-optics.js';
import { MaterialEngine } from './lib/engine.js';
import { MATERIALS } from './lib/materials.js';
import { button, card, switchControl, slider, menu, navigation, modal, container } from './lib/components.js';

const $ = id => document.getElementById(id);
const field = $('field');
const parameters = ['attraction', 'viscosity', 'elasticity', 'refraction'];
const materials = [...document.querySelectorAll('[data-material]')];
const lenses = [...document.querySelectorAll('.specimen')];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let material = 'glass', theme = 'dark', gallery = false, editor = false, merged = false;
let modalEngine = null;

function hint() {
  $('gesture').textContent = editor
    ? motion.matches || $('quality').value === 'static'
      ? 'Предпросмотр без движения'
      : 'Линия показывает сигнал за 2 секунды, линза движется на пружине'
    : gallery ? 'Выберите сигнал и настройте амплитуду'
    : motion.matches ? 'Движение отключено в системе'
    : $('quality').value === 'static' ? 'Статика: меняйте положение кнопками или стрелками'
    : 'Перетаскивайте линзы или двигайте их стрелками';
}
function report({renderer, quality, fps, active}) {
  const name = {webgl2:'WebGL2', canvas2d:'Canvas 2D', static:'Static'}[renderer] || renderer;
  $('renderer-label').textContent = name + (quality === 'static' ? '' : ' / ' + quality[0].toUpperCase()+quality.slice(1));
  $('fps').textContent = active ? fps + ' FPS' : '0 FPS';
  $('fps').title = active ? 'Частота кадров' : 'Рендеринг приостановлен в покое';
}
const engine = new MaterialEngine({root: field, onStats: report});
const ranges = new Map([...document.querySelectorAll('input[type=range]')].map(input => [input.id,elasticSlider(input)]));
const micToggle = fluidToggle($('mic'));
const galleryToggle = fluidToggle($('demo-switch'));
const demoDialog = bloomDialog($('demo-modal'),$('demo-open'));
const exportDialog = bloomDialog($('export-modal'),$('export'));
// The engine already interpolates measured scene geometry. FLIP only the
// surrounding controls so they don't distort viewport-space measurements.
const viewportLayout = animateLayout(document.querySelector('main'),'aside, .readout');
function read() {
  const [attraction, viscosity, elasticity, refraction] = parameters.map(k => $(k).valueAsNumber / 100);
  return { material, theme, quality:$('quality').value, physics:{attraction, viscosity, elasticity}, optics:{refraction} };
}
function fill(input) {
  input.style.setProperty('--fill', input.value+'%');
  if ($('out-'+input.id)) $('out-'+input.id).value = input.value + '%';
}
function selectMaterial(id) {
  material = id;
  engine.setMaterial(id);
  const preset = MATERIALS[id];
  $('material-title').textContent = preset.label;
  $('counter').textContent = '0'+(materials.findIndex(b => b.dataset.material === id)+1)+' / 03';
  materials.forEach(b => b.setAttribute('aria-pressed', b.dataset.material === id));
  for (const key of parameters) {
    $(key).value = Math.round(preset[key] * 100);
    fill($(key));
    ranges.get(key).refresh();
  }
}
for (const el of materials) el.onclick = () => selectMaterial(el.dataset.material);
for (const key of parameters) $(key).oninput = e => {
  fill(e.target);
  const value = e.target.valueAsNumber / 100;
  if (key === 'refraction') engine.setOptics({ refraction:value });
  else engine.setPhysics({[key]:value});
};
$('defaults').onclick = () => selectMaterial(material);
$('theme').onclick = () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  engine.setTheme(theme);
  opticsLayer.refresh();
  $('theme').querySelector('use').setAttribute('href', theme === 'dark' ? '#sun' : '#moon');
  $('theme').title = theme === 'dark' ? 'Светлая тема' : 'Тёмная тема';
  $('theme').setAttribute('aria-label', $('theme').title);
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.body).backgroundColor;
};

function markMerged(value) {
  merged = value;
  $('merge').setAttribute('aria-pressed', value);
  $('merge').querySelector('span').textContent = value ? 'Развести' : 'Свести';
}
function converge() {
  const a = lenses[0].offsetWidth, b = lenses[1].offsetWidth;
  const w = field.clientWidth, h = field.clientHeight;
  const anchors = [[w*.5-b*.46,h*.52], [w*.5+a*.46,h*.49], [w*.5+a*.06,h*.51+b*.51]];
  lenses.forEach((el,i) => engine.move(el.id, [anchors[i][0]-el.offsetLeft-el.offsetWidth/2, anchors[i][1]-el.offsetTop-el.offsetHeight/2]));
}
function reset() { markMerged(false); for (const lens of lenses) engine.move(lens.id,[0,0]); }
$('merge').onclick = () => {
  if (merged) return reset();
  markMerged(true);
  converge();
};
$('reset').onclick = reset;
$('pulse').onclick = () => {
  const {left,top} = field.getBoundingClientRect();
  const r = lenses[0].getBoundingClientRect();
  engine.pulse(r.left-left+r.width*.66, r.top-top+r.height*.54);
};
for (const el of lenses) {
  container(engine, el, {shape:'circle', group:1, draggable:true});
  el.addEventListener('pointerdown', () => markMerged(false));
  el.addEventListener('keydown', e => {
    const dir = {ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0]}[e.key];
    if (!dir) return;
    e.preventDefault();
    markMerged(false);
    const r = el.getBoundingClientRect(), box = field.getBoundingClientRect();
    const step = e.shiftKey ? 40 : 14;
    const clamp = (v, max) => Math.min(max, Math.max(0, v));
    engine.move(el.id, [
      clamp(r.left-box.left+dir[0]*step, box.width-r.width)-el.offsetLeft,
      clamp(r.top-box.top+dir[1]*step, box.height-r.height)-el.offsetTop
    ]);
  });
}
const chamberResize = new ResizeObserver(() => {
  if (merged) converge();
  else for (const lens of lenses) engine.move(lens.id,[0,0]);
});
chamberResize.observe(field);

// The component gallery keeps native keyboard, form and dialog semantics.
navigation(engine, $('demo-nav'), {group:2,shape:'capsule'});
card(engine, $('demo-card'), {group:3});
switchControl(engine, $('demo-switch'), {group:4,shape:'capsule'});
slider(engine, $('demo-track'), {group:5,shape:'capsule'});
button(engine, $('demo-menu'), {group:6});
menu(engine, $('demo-options'), {group:6});
button(engine, $('demo-open'), {group:7});
let signal = 'sine';
const demoTabs = magneticTabs($('demo-nav'), {onChange(value,el) {
  signal = value;
  $('demo-name').textContent = el.textContent;
  trace();
}});
function trace() {
  const input = $('demo-slider');
  fill(input);
  const enabled = $('demo-switch').getAttribute('aria-checked') === 'true';
  $('demo-value').value = enabled ? input.value+'%' : 'Выкл.';
  const path = [];
  for (let x=0; x<=200; x++) {
    const f = (x*3/200)%1;
    const y = sampleWave(signal,f);
    path.push((x?'L':'M')+x+' '+(28-y*(enabled ? input.valueAsNumber*.25 : 0)).toFixed(2));
  }
  $('curve').setAttribute('d',path.join(' '));
}
$('demo-slider').oninput = trace;
$('demo-switch').onclick = e => {
  const b = e.currentTarget;
  b.setAttribute('aria-checked', b.getAttribute('aria-checked') !== 'true');
  trace();
};
const polygons = [
  [[.25,0],[.75,0],[1,.5],[.75,1],[.25,1],[0,.5]],
  [[.5,0],[1,.5],[.5,1],[0,.5]],
  null
];
container(engine, $('demo-shape'), {group:4, shape:'polygon', vertices:polygons[0]});
function chooseShape(index) {
  const vertices = polygons[index];
  engine.update('demo-shape', {group:4, shape:vertices ? 'polygon' : 'circle', vertices:vertices ?? undefined});
  $('demo-shape').setAttribute('aria-label','Импульс: '+$('demo-options').children[index].textContent);
  $('demo-menu').querySelector('span').textContent = $('demo-options').children[index].textContent;
}
$('demo-shape').onclick = () => {
  const r = $('demo-shape').getBoundingClientRect(), box = field.getBoundingClientRect();
  engine.pulse(r.left-box.left+r.width/2, r.top-box.top+r.height/2);
};
// Keep hidden, focus and aria-expanded in sync even if a close is interrupted.
function menuController(trigger,panel,select) {
  const grow = growingMenu(trigger,panel);
  const items = [...panel.querySelectorAll('button')];
  const expanded = () => trigger.getAttribute('aria-expanded') === 'true';
  function toggle(open) {
    if (open === expanded()) return;
    trigger.setAttribute('aria-expanded',open);
    panel.inert = !open;
    if (open) grow.open();
    else grow.close({hide:true});
    engine.invalidate();
    for (const animation of panel.getAnimations()) {
      animation.finished.then(() => engine.invalidate(),()=>{});
    }
  }
  trigger.onclick = () => toggle(!expanded());
  items.forEach((item,index) => item.onclick = () => {
    select(index);
    toggle(false);
    trigger.focus({preventScroll:true});
  });
  const key = e => {
    if (e.key === 'Escape' && expanded()) {
      e.preventDefault();
      toggle(false);
      trigger.focus({preventScroll:true});
    }
    if (e.target !== trigger && !items.includes(e.target)) return;
    if (!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
    e.preventDefault();
    toggle(true);
    const i = items.indexOf(e.target);
    const next = e.key==='Home' ? 0 : e.key==='End' ? items.length-1 :
      e.key==='ArrowDown' ? i+1 : i<=0 ? items.length-1 : i-1;
    items[next % items.length].focus({preventScroll:true});
  };
  const away = e => {
    if (!panel.contains(e.target) && !trigger.contains(e.target)) toggle(false);
  };
  document.addEventListener('keydown',key);
  document.addEventListener('pointerdown',away);
  document.addEventListener('focusin',away);
  return {toggle,destroy(){
    grow.destroy();
    document.removeEventListener('keydown',key);
    document.removeEventListener('pointerdown',away);
    document.removeEventListener('focusin',away);
  }};
}
const shapeMenu = menuController($('demo-menu'),$('demo-options'),chooseShape);
const quality = $('quality');
const qualityItems = [...quality.options].map(option => {
  const item = document.createElement('button');
  item.textContent = option.textContent;
  item.dataset.quality = option.value;
  $('quality-list').append(item);
  return item;
});
const qualityMenu = menuController($('quality-button'),$('quality-list'),index => {
  quality.selectedIndex = index;
  quality.dispatchEvent(new Event('change',{bubbles:true}));
});
$('demo-open').onclick = () => {
  $('demo-heading').textContent = $('demo-name').textContent;
  $('demo-caption').textContent = MATERIALS[material].label + ' / ' + $('demo-value').value;
  demoDialog.open();
  const {optics,...options} = read();
  modalEngine = new MaterialEngine({root:$('modal-field'), ...options});
  modalEngine.setOptics(optics);
  modal(modalEngine,$('modal-glass'));
  modalEngine.invalidate();
  for (const animation of $('demo-modal').getAnimations()) {
    animation.finished.then(()=>modalEngine?.invalidate(),()=>{});
  }
};
$('demo-close').onclick = () => demoDialog.close();
$('demo-modal').onclose = () => {modalEngine?.destroy();modalEngine = null;};
// Gravity Motion is consumed independently of WebGL. The chart plots the
// unfiltered drive. Only the moving lens is a MaterialEngine attachment.
navigation(engine,$('motion-nav'),{group:8,shape:'capsule'});
container(engine,$('motion-lens'),{shape:'circle',group:9,direct:true});
const motionInputs = [...$('motion-editor').querySelectorAll('input')];
let wave = 'sine', running = false, inViewport = true, lastPhase = 0;
const readMotion = () => normalizeMotion({
  waveform:wave, frequency:$('frequency').valueAsNumber, amplitude:$('amplitude').valueAsNumber,
  viscosity:$('motion-viscosity').valueAsNumber, elasticity:$('motion-elasticity').valueAsNumber,
  quality:({ultra:'full',balanced:'full'})[quality.value] ?? quality.value
});
const motionTabs = magneticTabs($('motion-nav'), {onChange(value) {
  wave = value;
  updateMotion();
}});
function drawTrace(phase,settings) {
  const path = [];
  for (let x=0;x<=480;x+=2) {
    const value = settings.amplitude*sampleWave(settings.waveform,phase+(x/480-1)*2*settings.frequency);
    path.push((x?'L':'M')+x+' '+value.toFixed(2));
  }
  $('motion-curve').setAttribute('d',path.join(' '));
}
let plotScale = 1, lastDisplacement = 0;
const scopeResize = new ResizeObserver(([entry]) => {
  if (entry.contentRect.height) {
    plotScale = entry.contentRect.height / 228;
    engine.move('motion-lens',[0,lastDisplacement*plotScale]);
  }
});
scopeResize.observe($('plot'));
const preview = createMotion(({phase,value}) => {
  lastPhase = phase;
  lastDisplacement = value;
  drawTrace(phase,preview.settings);
  $('motion-readout').textContent = Math.round(value)+' px';
  engine.move('motion-lens',[0,value*plotScale]);
},{...readMotion(),autoplay:false});
function reconcile() {
  if (editor && running && inViewport && !$('export-modal').open) preview.start();
  else preview.pause();
}
const visibility = new IntersectionObserver(entries=>{
  inViewport = entries.at(-1).isIntersecting;
  reconcile();
});
visibility.observe(field);
function playback(play) {
  running = play && !$('motion-play').disabled;
  $('motion-play').setAttribute('aria-pressed',running);
  $('motion-play').querySelector('span').textContent = running ? 'Пауза' : 'Запустить';
  $('motion-play').querySelector('use').setAttribute('href',running ? '#ico-pause' : '#ico-play');
  reconcile();
}
function updateMotion() {
  const settings = readMotion();
  preview.set(settings);
  drawTrace(lastPhase,settings);
  for (const input of motionInputs) {
    const unit = input.id === 'frequency' ? ' Гц' : input.id === 'amplitude' ? ' px' : '';
    const n = input.valueAsNumber.toLocaleString('ru-RU',{maximumFractionDigits:2});
    $('out-'+input.id).value = n+unit;
    input.setAttribute('aria-valuetext',n+unit);
  }
}
$('motion-play').onclick = () => playback(!running);
$('motion-defaults').onclick = () => {
  for (const input of motionInputs) {
    input.value = input.defaultValue;
    ranges.get(input.id).refresh();
  }
  wave = 'sine';
  motionTabs.select(wave,{notify:false});
  updateMotion();
};
for (const el of motionInputs) el.oninput = updateMotion;
const viewTabs = magneticTabs($('view-nav'),{onChange(view) {
  gallery = view==='components';
  editor = view==='motion';
  $('components').hidden = !gallery;
  $('specimens').hidden = $('transport').hidden = view!=='field';
  $('motion-lab').hidden = $('motion-editor').hidden = !editor;
  $('physics').hidden = editor;
  shapeMenu.toggle(false);
  qualityMenu.toggle(false);
  if (!editor) playback(false);
  demoTabs.refresh();
  motionTabs.refresh();
  viewportLayout.refresh();
  opticsLayer.refresh();
  for (const control of ranges.values()) control.refresh();
  engine.invalidate();
  hint();
}});

// Discover all three indicators, including the header, after the controls
// have mounted. One common optical pass samples the track below each lens.
const opticsLayer = bindMotionOptics({root:document.body,engine});

// Only local RMS values reach the simulation. Stop capture on hide or teardown.
let audio = null, audioFrame = 0, request = 0;
function audioStop(note = '') {
  request++;
  cancelFrame(window,audioFrame);
  audio?.stream?.getTracks().forEach(t => t.stop());
  audio?.context?.close().catch(()=>{});
  audio = null;
  engine.setAudioLevel(0);
  $('mic').setAttribute('aria-checked',false);
  $('mic-note').textContent = note;
  $('mic-note').hidden = !note;
}
$('mic').onclick = async () => {
  if (audio) return audioStop();
  const id = ++request;
  $('mic-note').textContent = 'Разрешите доступ к микрофону';
  $('mic-note').hidden = false;
  audio = {};
  try {
    const context = new AudioContext();
    audio.context = context;
    await context.resume();
    if (request !== id) return;
    const stream = await navigator.mediaDevices.getUserMedia({audio:true});
    if (request !== id) {stream.getTracks().forEach(t => t.stop());return;}
    audio.stream = stream;
    stream.getTracks().forEach(t => t.onended = () => { if(id===request) audioStop('Микрофон отключён'); });
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const update = () => {
      if (request !== id) return;
      analyser.getFloatTimeDomainData(samples);
      let energy = 0;
      for (const x of samples) energy += x*x;
      engine.setAudioLevel(Math.min(1,Math.sqrt(energy/samples.length)*6));
      audioFrame=requestFrame(window,update);
    };
    $('mic').setAttribute('aria-checked',true);
    $('mic-note').textContent = 'Уровень звука обрабатывается локально';
    update();
  } catch {
    if (request === id) audioStop('Нет доступа к микрофону. Проверьте разрешение в браузере.');
  }
};
function qualityChanged() {
  const fixed = motion.matches || $('quality').value === 'static';
  $('quality').disabled = motion.matches;
  $('quality').title = motion.matches ? 'В системе включено снижение движения' : '';
  $('mic').disabled = $('pulse').disabled = $('demo-shape').disabled = fixed;
  $('quality-button').disabled = motion.matches;
  $('motion-play').disabled = fixed;
  if (fixed) {
    audioStop();
    playback(false);
    lastDisplacement = 0;
    engine.move('motion-lens',[0,0]);
    $('motion-readout').textContent = '0 px';
  }
  $('quality-current').textContent = motion.matches ? 'Static' : quality.selectedOptions[0].textContent;
  qualityItems.forEach((item,i)=>item.setAttribute('aria-pressed',quality.selectedIndex===i));
  setMotionQuality(document.documentElement,fixed?'static':quality.value);
  updateMotion();
  opticsLayer.refresh();
  engine.setQuality($('quality').value);
  hint();
}
$('quality').onchange = qualityChanged;
motion.addEventListener('change',qualityChanged);
document.addEventListener('visibilitychange', () => { if (document.hidden && audio) audioStop(); });
window.addEventListener('pagehide', e => {
  audioStop();
  if (!e.persisted) {
    chamberResize.disconnect();
    visibility.disconnect();
    scopeResize.disconnect();
    for (const handle of [preview,opticsLayer,viewTabs,motionTabs,demoTabs,viewportLayout,
      ...ranges.values(),galleryToggle,micToggle,shapeMenu,qualityMenu,demoDialog,exportDialog]) handle.destroy();
    modalEngine?.destroy();
    engine.destroy();
  }
});

function showCode(event) {
  $('code-title').textContent = editor ? 'Подключить движение' : 'Подключить материал';
  $('snippet-info').textContent = editor ? 'Отдельный модуль Gravity Motion. Для запуска не нужны шейдеры или WebGL.' :
    'Пример для локального пакета gravity-field с текущими настройками.';
  const {optics,...options} = read();
  $('snippet').textContent = editor ? [
    "import { createMotion } from 'gravity-field/motion';",
    '',
    "const target = document.createElement('button');",
    "target.textContent = 'Gravity Motion';",
    "target.style.cssText = 'display:block;margin:140px auto;padding:16px 28px;border:0;border-radius:28px';",
    'document.body.append(target);',
    'const preview = createMotion(target, '+JSON.stringify(readMotion(),null,2)+');',
    '// Пауза: preview.pause();',
    '// Продолжить: preview.start();',
    '// При размонтировании: preview.destroy();'
  ].join('\n') : [
    "import { MaterialEngine, button } from 'gravity-field';",
    '',
    "const stage = document.createElement('div');",
    "stage.style.cssText = 'height:260px;display:grid;place-items:center';",
    "const trigger = document.createElement('button');",
    "trigger.textContent = 'Импульс';",
    "trigger.style.cssText = 'padding:16px 32px;background:transparent;border:0;border-radius:28px;color:"+(theme==='dark'?'#fff':'#111')+"';",
    'stage.append(trigger);',
    'document.body.append(stage);',
    'const field = new MaterialEngine({ root: stage,',
    '  ...'+JSON.stringify(options,null,2).replaceAll('\n','\n  '),
    '});',
    'field.setOptics('+JSON.stringify(optics)+');',
    'button(field, trigger, { radius: 28 });',
    'trigger.onclick = () => field.pulse(stage.clientWidth/2, 130);',
    '// При размонтировании: field.destroy();'
  ].join('\n');
  $('copy-status').textContent = '';
  exportDialog.open(event.currentTarget);
  reconcile();
}
$('export').onclick = $('motion-code').onclick = showCode;
$('export-modal').addEventListener('close',reconcile);
$('copy-code').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('snippet').textContent);
    $('copy-status').textContent = 'Код скопирован';
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('snippet'));
    const selection = getSelection();
    selection.removeAllRanges();selection.addRange(range);
    $('copy-status').textContent = 'Автокопирование недоступно. Скопируйте выделенный код.';
  }
};
$('download').onclick = () => {
  const file = new Blob([JSON.stringify(editor?readMotion():read(),null,2)], {type:'application/json'});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = editor ? 'gravity-motion-'+wave+'.json' : 'gravity-field-'+material+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
$('export-close').onclick = () => exportDialog.close();

selectMaterial(material);
qualityChanged();
chooseShape(0);
trace();
