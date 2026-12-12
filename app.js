import { MaterialEngine } from './lib/engine.js';
import { MATERIALS } from './lib/materials.js';
import { button, card, switchControl, slider, menu, navigation, modal, container } from './lib/components.js';

const $ = id => document.getElementById(id);
const field = $('field');
const parameters = ['attraction', 'viscosity', 'elasticity', 'refraction'];
const materials = [...document.querySelectorAll('[data-material]')];
const lenses = [...document.querySelectorAll('.specimen')];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let material = 'glass', theme = 'dark', gallery = false, merged = false;
let modalEngine = null;

function hint() {
  $('gesture').textContent = gallery ? 'Выберите сигнал и настройте амплитуду'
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
function reset() { markMerged(false); engine.reset(); }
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
const chamberResize = new ResizeObserver(() => merged ? converge() : engine.reset());
chamberResize.observe(field);

// The component gallery keeps native keyboard, form and dialog semantics.
navigation(engine, $('demo-nav'), {group:2});
card(engine, $('demo-card'), {group:3});
switchControl(engine, $('demo-switch'), {group:4});
slider(engine, $('demo-track'), {group:5});
button(engine, $('demo-menu'), {group:6});
menu(engine, $('demo-options'), {group:6});
button(engine, $('demo-open'), {group:7});
let signal = 0;
const signalKeys = [...$('demo-nav').children];
function trace() {
  const input = $('demo-slider');
  fill(input);
  const enabled = $('demo-switch').getAttribute('aria-checked') === 'true';
  $('demo-name').textContent = signalKeys[signal].textContent;
  $('demo-value').value = enabled ? input.value+'%' : 'Выкл.';
  const path = [];
  for (let x=0; x<=200; x++) {
    const f = (x*3/200)%1;
    const y = [Math.sin(f*Math.PI*2), f*2-1, f<.5 ? 1 : -1][signal];
    path.push((x?'L':'M')+x+' '+(28-y*(enabled ? input.valueAsNumber*.25 : 0)).toFixed(2));
  }
  $('curve').setAttribute('d',path.join(' '));
}
signalKeys.forEach((el,i) => el.onclick = () => {
  signal = i;
  signalKeys.forEach(b => b.setAttribute('aria-pressed', b === el));
  trace();
});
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
function openMenu(open) {
  $('demo-options').hidden = !open;
  $('demo-menu').setAttribute('aria-expanded', open);
  engine.invalidate();
}
$('demo-menu').onclick = () => openMenu($('demo-options').hidden);
[...$('demo-options').children].forEach((el,i) => el.onclick = () => {
  chooseShape(i);
  openMenu(false);
  $('demo-menu').focus();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('demo-options').hidden) {
    openMenu(false);
    $('demo-menu').focus();
  }
});
for (const event of ['pointerdown','focusin']) document.addEventListener(event, e => {
  if (!$('demo-options').hidden && !e.target.closest('.dropdown')) openMenu(false);
});
$('demo-open').onclick = () => {
  $('demo-heading').textContent = $('demo-name').textContent;
  $('demo-caption').textContent = MATERIALS[material].label + ' / ' + $('demo-value').value;
  $('demo-modal').showModal();
  const {optics,...options} = read();
  modalEngine = new MaterialEngine({root:$('modal-field'), ...options});
  modalEngine.setOptics(optics);
  modal(modalEngine,$('modal-glass'));
  modalEngine.invalidate();
};
$('demo-close').onclick = () => $('demo-modal').close();
$('demo-modal').onclose = () => {modalEngine?.destroy();modalEngine = null;};
function switchView(components) {
  gallery = components;
  $('show-field').setAttribute('aria-pressed', !gallery);
  $('show-components').setAttribute('aria-pressed', gallery);
  $('components').hidden = !gallery;
  $('specimens').hidden = $('transport').hidden = gallery;
  openMenu(false);
  hint();
}
$('show-components').onclick = () => switchView(true);
$('show-field').onclick = () => switchView(false);

// Only local RMS values reach the simulation. Stop capture on hide or teardown.
let audio = null, audioFrame = 0, request = 0;
function audioStop(note = '') {
  request++;
  cancelAnimationFrame(audioFrame);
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
      audioFrame=requestAnimationFrame(update);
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
  if (fixed) audioStop();
  engine.setQuality($('quality').value);
  hint();
}
$('quality').onchange = qualityChanged;
motion.addEventListener('change',qualityChanged);
document.addEventListener('visibilitychange', () => { if (document.hidden && audio) audioStop(); });
window.addEventListener('pagehide', e => {
  audioStop();
  if (!e.persisted) {chamberResize.disconnect();modalEngine?.destroy();engine.destroy();}
});

$('export').onclick = () => {
  const {optics,...options} = read();
  $('snippet').textContent = [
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
  $('export-modal').showModal();
};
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
  const file = new Blob([JSON.stringify(read(),null,2)], {type:'application/json'});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'gravity-field-'+material+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
$('export-close').onclick = () => $('export-modal').close();

selectMaterial(material);
qualityChanged();
chooseShape(0);
trace();
