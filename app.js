import { Spring, FieldPair } from './lib/physics.js';
import { GravityRenderer } from './lib/renderer.js';

const $ = id => document.getElementById(id);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const root = document.documentElement;
const field = $('field'), canvas = $('glass');
const surfaces = [$('spec-a'), $('spec-b')];
const names = ['attraction','viscosity','elasticity','refraction'];
const defaults = [72,48,64,76];
const presets = {calm:[28,86,33,45],gravity:defaults,tension:[94,27,84,95]};
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const motion = new FieldPair(), scaleB = new Spring(1), buttonPress = new Spring(0);
const pressures = [new Spring(0), new Spring(0)];
const read = k => { try { return localStorage.getItem('gravity-field.'+k); } catch { return null; } };
const save = (k,v) => { try { localStorage.setItem('gravity-field.'+k,v); } catch {} };
let renderer;
try { renderer = new GravityRenderer(canvas); } catch { renderer = null; }
let theme = read('theme') === 'light' ? 'light' : 'dark';
let ecoPreference = read('eco');
let eco = reduce.matches || ecoPreference === 'true';
let anchors, pair, mergedTarget=false, w=0, h=0, r=0, pointer=null, drag=null, wave=null;
let raf=0, previous=0, frames=0, energy=0, sleeping=false, renderMode='';
let audio, stream, analyser, samples, micRequest=0, micOn=false, micPending=false;
const switchState = (id,on) => $(id).setAttribute('aria-checked',String(on));

function setTheme() {
  root.dataset.theme = theme;
  $('theme').setAttribute('aria-label',theme==='dark'?'Включить светлую тему':'Включить тёмную тему');
  $('theme').querySelector('use').setAttribute('href',theme==='dark'?'#i-sun':'#i-moon');
  document.querySelector('meta[name=theme-color]').content = theme==='dark'?'#111312':'#f3efe7';
}
setTheme(); switchState('eco',eco);
$('theme').onclick = () => { theme = theme==='dark'?'light':'dark'; save('theme',theme); setTheme(); requestFrame(); };
$('eco').onclick = () => { eco=!eco; ecoPreference=String(eco); save('eco',ecoPreference); switchState('eco',eco); requestFrame(); };
reduce.addEventListener('change',()=> { eco=reduce.matches || ecoPreference==='true'; switchState('eco',eco); requestFrame(); });

function syncRange(el) {
  el.style.setProperty('--fill',el.value+'%');
  const output = $('out-'+el.id); if(output) output.value = el.value;
}
for (const el of [...names.map($),$('size')]) {
  syncRange(el);
  el.addEventListener('input',()=>{ syncRange(el); requestFrame(); });
}
const rate = name => Number($(name).value)/100;
function preset(name) {
  const values=presets[name];
  for(let i=0;i<names.length;i++){ const el=$(names[i]); el.value=values[i]; syncRange(el); }
  $('mode-label').textContent = {calm:'Штиль',gravity:'Орбита',tension:'Феррожидкость'}[name];
  requestFrame();
}
$('modes').addEventListener('click',e=>{
  const name=e.target.closest('button[data-preset]')?.dataset.preset;
  if(name && presets[name]) { preset(name); $('modes').open=false; $('modes').querySelector('summary').focus(); }
});
document.addEventListener('pointerdown', e=>{ if(!$('modes').contains(e.target)) $('modes').open=false; });
$('modes').addEventListener('keydown',e=>{ if(e.key==='Escape'){ $('modes').open=false; $('modes').querySelector('summary').focus(); } });

function bounds(point, index=0) {
  let pad = r * (index===1?1.27:1.04)+5;
  return [clamp(point[0],pad,Math.max(pad,w-pad)),clamp(point[1],pad,Math.max(pad,h-pad))];
}
function resetField() {
  mergedTarget=false; $('merge').setAttribute('aria-pressed','false');
  anchors = [bounds([w*.33,h*.54]),bounds([w*.68,h*.49],1)];
  if (w<410) anchors=[bounds([w*.29,h*.57]),bounds([w*.74,h*.42],1)];
  requestFrame();
}
function measure() {
  const oldw=w, oldh=h;
  w=field.clientWidth; h=field.clientHeight;
  if(!w||!h) return;
  r=clamp(Math.min(w*.154,h*.208),28,80);
  if(!anchors) resetField();
  else if(oldw&&oldh&&(oldw!==w||oldh!==h)) {
    anchors=anchors.map(([x,y],i)=>bounds([x*w/oldw,y*h/oldh],i));
    pair=null;
  }
  $('fallback').setAttribute('viewBox',`0 0 ${w} ${h}`);
  requestFrame();
}
const pos = e => { const rect=field.getBoundingClientRect();return [e.clientX-rect.left,e.clientY-rect.top]; };
const ripple = (x,y) => { wave={x,y,start:performance.now()/1000};requestFrame(); };
const center = i => pair ? (i===0?pair.a:pair.b) : anchors?.[i];
field.addEventListener('pointermove',e=>{
  pointer=pos(e);
  if(drag && drag.id===e.pointerId) {
    const next=bounds([pointer[0]-drag.dx,pointer[1]-drag.dy],drag.index);
    if(Math.hypot(next[0]-anchors[drag.index][0],next[1]-anchors[drag.index][1])>5) drag.moved=true;
    anchors[drag.index]=next;
  }
  requestFrame();
});
field.addEventListener('pointerleave',()=> { if(!drag) pointer=null;requestFrame(); });
field.addEventListener('pointerdown', e=>{
  if(e.target.closest('.specimen')) return;
  ripple(...pos(e));
});
function releaseDrag(e) {
  if(!drag||drag.id!==e.pointerId)return;
  pressures[drag.index].target=0;
  if(e.pointerType==='touch'||e.type==='pointercancel') pointer=null;
  if(!drag.moved && e.type==='pointerup') ripple(...center(drag.index));
  drag=null;
  requestFrame();
}
surfaces.forEach((element,i)=>{
  element.addEventListener('pointerdown',e=>{
    if(drag || e.button!==0) return;
    const c=center(i); if(!c) return;
    pointer=pos(e); anchors[i]=[...c]; mergedTarget=false; $('merge').setAttribute('aria-pressed','false');
    drag={id:e.pointerId,index:i,dx:pointer[0]-c[0],dy:pointer[1]-c[1],moved:false};
    pressures[i].target=1;
    element.setPointerCapture(e.pointerId);
    requestFrame();
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) element.addEventListener(type,releaseDrag);
  element.addEventListener('keydown',e=>{
    const vectors={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if (!vectors[e.key])return;
    e.preventDefault(); const [dx,dy]=vectors[e.key], [x,y]=anchors[i], by=e.shiftKey?28:12;
    anchors[i]=bounds([x+dx*by,y+dy*by],i); requestFrame();
  });
  element.addEventListener('click',e=>{ if(e.detail===0 && center(i)) ripple(...center(i)); });
});
$('merge').onclick=()=>{
  if(mergedTarget) {resetField();return;}
  mergedTarget=true; $('merge').setAttribute('aria-pressed','true');
  anchors = [bounds([w*.5-r*.69,h*.5+r*.11]),bounds([w*.5+r*.69,h*.5-r*.11],1)];
  requestFrame();
};
$('pulse').onclick=()=>ripple(w*.5,h*.51);
$('reset').onclick=()=>{ resetField(); ripple(w*.5,h*.51); };
const elastic=$('elastic');
elastic.addEventListener('pointerdown',e=>{ if(e.button===0){elastic.setPointerCapture(e.pointerId);buttonPress.target=1;requestFrame();} });
for(const event of ['pointerup','pointercancel','lostpointercapture','blur']) elastic.addEventListener(event,()=>{buttonPress.target=0;requestFrame();});
elastic.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){buttonPress.target=1;requestFrame();}});
elastic.addEventListener('keyup',()=>{buttonPress.target=0;requestFrame();});
elastic.onclick=()=>ripple(...(center(0)||[w*.4,h*.5]));

function stopMic() {
  micRequest++; micPending=false; micOn=false; switchState('mic',false);
  $('mic-state').textContent='Микрофон выключен';
  stream?.getTracks().forEach(track=>track.stop());
  if(audio && audio.state!=='closed') audio.close().catch(()=>{});
  audio=stream=analyser=samples=null; requestFrame();
}
$('mic').onclick=async()=>{
  if(micOn||micPending){stopMic();return;}
  if(!navigator.mediaDevices?.getUserMedia||!globalThis.AudioContext){$('mic-state').textContent='Недоступно без HTTPS или разрешения'; return;}
  const token=++micRequest;
  micPending=true;$('mic-state').textContent='Ждём разрешение браузера…';
  let input;
  try {
    input=await navigator.mediaDevices.getUserMedia({audio:true});
    if(token!==micRequest){input.getTracks().forEach(t=>t.stop());return;}
    stream=input;
    audio=new AudioContext(); await audio.resume();
    if(token!==micRequest)return;
    const src=audio.createMediaStreamSource(stream); analyser=audio.createAnalyser();
    analyser.fftSize=512; src.connect(analyser); samples=new Float32Array(analyser.fftSize);
    micOn=true;micPending=false;switchState('mic',true);$('mic-state').textContent='Только локальная громкость';
    for(const track of stream.getTracks())track.addEventListener('ended',stopMic,{once:true});
    requestFrame();
  } catch {
    if(token!==micRequest){input?.getTracks().forEach(t=>t.stop());return;}
    stopMic();$('mic-state').textContent='Микрофон недоступен или нет разрешения';
  }
};

function renderFallback(a,b,bond,grow) {
  const fa=$('fb-a'),fb=$('fb-b'),link=$('fb-link');
  for(const [el,c,m] of [[fa,a,1],[fb,b,grow]]) {
    el.setAttribute('cx',c[0]);el.setAttribute('cy',c[1]);el.setAttribute('r',r*m);
  }
  link.setAttribute('d',`M ${a[0]} ${a[1]} Q ${(a[0]+b[0])/2} ${(a[1]+b[1])/2+r*.16} ${b[0]} ${b[1]}`);
  link.setAttribute('stroke-width',Math.max(0, r * bond)); link.setAttribute('opacity',bond);
}
function requestFrame(){ if(!raf&&!document.hidden) { previous=0; raf=requestAnimationFrame(frame); } }
function frame(now) {
  raf=0;
  if(!w||!h||document.hidden) return;
  const minInterval=eco?30:14;
  if(previous && now-previous<minInterval){raf=requestAnimationFrame(frame);return;}
  const dt=previous?clamp((now-previous)/1000,.003,.065):.016;
  previous=now;
  const t=now/1000, v=rate('viscosity'), elasticity=rate('elasticity');
  const reduceFx=reduce.matches;
  let micLevel=0;
  if(analyser&&samples){analyser.getFloatTimeDomainData(samples);let ss=0;for(const value of samples)ss+=value*value;micLevel=clamp((Math.sqrt(ss/samples.length)-.012)*7,0,1);}
  energy+= (micLevel-energy)*(1-Math.exp(-dt*12));
  if(wave && t-wave.start>1.45)wave=null;
  scaleB.target=.72+rate('size')*.8;
  const grow=reduceFx?(scaleB.snap(scaleB.target),scaleB.value):scaleB.step(dt,elasticity,v);
  const aBefore=pair?.a,bBefore=pair?.b;
  pair=motion.step(dt,{a:anchors[0],b:anchors[1],pointer:reduceFx?null:pointer,attraction:rate('attraction'),viscosity:v,elasticity:reduceFx?0:elasticity,radius:r,dragging:drag?.index??null});
  const shapes=[pair.a,pair.b];
  for(const [i,c] of shapes.entries()) {
    const el=surfaces[i]; el.style.setProperty('--x',c[0]+'px'); el.style.setProperty('--y',c[1]+'px'); el.style.setProperty('--r',r*(i?grow:1)+'px');
  }
  const pVal=reduceFx?buttonPress.target:buttonPress.step(dt,elasticity,v);
  elastic.style.setProperty('--sx',1+pVal*.08);elastic.style.setProperty('--sy',1-pVal*.13);
  const pressure=pressures.map(s=>reduceFx?s.target:s.step(dt,elasticity,v));
  const beam=wave?[wave.x,wave.y,t-wave.start]:null;
  let ok=false;
  if(!sleeping) try { ok=Boolean(renderer?.draw({width:w,height:h,dpr:eco?Math.min(devicePixelRatio||1,.85):Math.min(devicePixelRatio||1,1.5),a:pair.a,b:pair.b,radius:r,bond:pair.bond,time:t,pointer:reduceFx?null:pointer,wave:beam,sound:energy,refraction:rate('refraction'),theme,quality:eco?'eco':'full',pressure,grow:[1,grow]})); } catch {}
  const mode=sleeping?renderMode:(ok?renderer.mode:'svg');
  if(mode!==renderMode) {
    $('renderer-label').textContent = ({webgl2:'WebGL2 · живая оптика',canvas2d:'Canvas 2D · упрощённо',svg:'SVG · без шейдера'})[mode]||mode;
    field.classList.toggle('no-gl', !ok); renderMode=mode;
  }
  if(!ok&&!sleeping)renderFallback(pair.a,pair.b,pair.bond,grow);
  // Pause settled scenes in Eco/Reduced; a new action wakes the field again.
  const moving=!aBefore||!bBefore||Math.hypot(pair.a[0]-aBefore[0],pair.a[1]-aBefore[1],pair.b[0]-bBefore[0],pair.b[1]-bBefore[1])>.045;
  if(moving || Math.abs(scaleB.velocity)>.003 || Math.abs(buttonPress.velocity)>.003 || pressure.some((_,i)=>Math.abs(pressures[i].velocity)>.003) || drag || wave || micOn || (!sleeping&&!eco&&!reduceFx)) frames=8;
  if(frames-->0) raf=requestAnimationFrame(frame);
}
new ResizeObserver(measure).observe(field);
new IntersectionObserver(([entry])=>{ sleeping=!entry.isIntersecting; if(sleeping && raf){cancelAnimationFrame(raf);raf=0;} if(!sleeping)requestFrame(); }).observe(field);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){ if(raf)cancelAnimationFrame(raf);raf=0; if(micOn||micPending)stopMic(); if(raf)cancelAnimationFrame(raf);raf=0; }
  else requestFrame();
});
window.addEventListener('pagehide',stopMic);
measure();
