import {createGravity} from '../sdk/index.js';
import {requestFrame,cancelFrame} from '../lib/frame-clock.js';
import {approach,configOf} from '../studio/presets.js';
import {tr} from './common.js';

// A ridged substrate with an optical caustic. The SDK samples these actual
// pixels rather than reading another DOM layer or running an animation loop.
export function texture(canvas,w,h,style,seed=0){
  if(w<1||h<1)return;
  const c=canvas.getContext('2d',{alpha:false});
  const scale=Math.min(1.7,devicePixelRatio,1600/Math.max(w,h));
  canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
  c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  const css=getComputedStyle(style),ink=k=>css.getPropertyValue('--'+k).trim();
  const g=c.createLinearGradient(0,h,w,0);
  g.addColorStop(0,ink('deep'));g.addColorStop(.58,ink('mid'));g.addColorStop(1,ink('deep'));
  c.fillStyle=g;c.fillRect(0,0,w,h);
  function ridge(x,y,angle,m){
    const l=Math.max(w,h);
    c.save();c.translate(x*w,y*h);c.rotate(angle);
    const light=c.createLinearGradient(0,-l*.28,0,l*.28);
    light.addColorStop(0,ink(m)+'00');light.addColorStop(.42,ink(m)+'82');
    light.addColorStop(.5,ink(m)+'fa');light.addColorStop(.53,ink(m)+'16');light.addColorStop(1,ink(m)+'00');
    c.fillStyle=light;
    c.globalAlpha=.66;c.fillRect(-l,-l*.28,l*2,l*.56);
    c.globalAlpha=1;
    const gradient=c.createLinearGradient(-l*.6,0,l*.6,0);
    gradient.addColorStop(0,ink(m)+'33');gradient.addColorStop(.47,ink('specular'));gradient.addColorStop(1,ink(m)+'99');
    c.strokeStyle=gradient;
    for(let i=0;i<100;i++){
      const n=(i-49.5)/100;
      c.beginPath();c.moveTo(-l,n*l*.79-l*.32);
      c.bezierCurveTo(-l*.25,l*(n*.1+.08),l*.25,l*(n*.14-.08),l,l*(n*.79+.32));
      c.globalAlpha=(i%7===0?.81:.49)*(1-Math.abs(n)*1.84);
      c.lineWidth=i%7===0?1.52:.75;
      c.stroke();
    }
    c.restore();
  }
  ridge(.34,.52,-.65+.08*seed,'shallow');
  ridge(.75,.49,.59-.11*seed,'prism');
  c.globalAlpha=.33;c.fillStyle=ink('specular');
  for(let y=8;y<h;y+=20)for(let x=8;x<w;x+=20)c.fillRect(x,y,1,1);
  c.globalAlpha=1;
}
export function preview(stage,stats,play){
  const textureCanvas=document.createElement('canvas'),motion=matchMedia('(prefers-reduced-motion: reduce)');
  const surfaces=Array.from(stage.querySelectorAll('[data-piece]'));
  const session=createGravity({root:stage,theme:document.documentElement.dataset.theme,backdrop:textureCanvas,onStats:s=>{
    const mode=s.renderer==='webgl2'?'WebGL2':s.renderer==='canvas2d'?'Canvas 2D':'Static';
    stats.textContent=mode==='Static'?'Static':mode+' / '+s.quality;
  }});
  let handles=[],frame=0,profile,kind='circle',time=0,origin=0,seed=0;
  const still=()=>motion.matches||session.engine.requestedQuality==='static';
  function stop(){
    if(frame)cancelFrame(window,frame);
    frame=0;origin=0;
    if(play){play.disabled=still()||kind!=='circle';play.textContent=tr('Воспроизвести','Play');play.setAttribute('aria-pressed','false')}
  }
  function position(t){
    if(handles.length!==2)return;
    const near=approach(profile.keys,t)/100;
    const width=stage.clientWidth,height=stage.clientHeight;
    // Leave at least a 6px gap between hit areas at the closest keyframe.
    // Narrow screens use an extra outward offset so the motion stays visible.
    const inset=(width*.31-(surfaces[0].offsetWidth+surfaces[1].offsetWidth)/2-6)/2;
    const spread=Math.max(0,Math.min(width*.085,46)-inset);
    const x=near*inset-(1-near)*spread;
    handles[0].move(x,near*height*.045);
    handles[1].move(-x,-near*height*.045);
  }
  function loop(now){
    if(document.hidden||still())return stop();
    if(!origin)origin=now-time*profile.duration;
    time=Math.min(1000,(now-origin)/profile.duration);
    position(time);
    if(time>=1000){time=0;return stop()}
    frame=requestFrame(window,loop);
  }
  if(play)play.onclick=()=>{
    if(frame)return stop();
    if(still()||kind!=='circle')return;
    play.setAttribute('aria-pressed','true');play.textContent=tr('Пауза','Pause');
    frame=requestFrame(window,loop);
  };
  function paint(){
    texture(textureCanvas,stage.clientWidth,stage.clientHeight,stage,seed);
    session.engine.setBackdrop(textureCanvas);
  }
  const obs=new ResizeObserver(()=>{paint();session.engine.reset();if(profile)position(time)});
  obs.observe(stage);
  function hidden(){if(document.hidden)stop()}
  document.addEventListener('visibilitychange',hidden);
  motion.addEventListener('change',stop);
  surfaces.forEach((el,i)=>{
    el.addEventListener('pointerdown',stop);
    el.addEventListener('keydown',e=>{
      const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
      if(!dir||kind!=='circle')return;
      e.preventDefault();stop();
      const bounds=stage.getBoundingClientRect(),box=el.getBoundingClientRect();
      const [x,y]=dir.map((d,k)=>{
        const size=k?box.height:box.width,max=k?bounds.height:bounds.width;
        const center=k?box.y-bounds.y+size/2:box.x-bounds.x+size/2;
        return Math.max(size/2+2,Math.min(max-size/2-2,center+d*(e.shiftKey?30:8)))-(k?(i?.39:.54):(i?.685:.375))*max;
      });
      handles[i].move(x,y);
    });
  });
  function load(p,options={}){
    profile=p;time=0;seed=options.seed||0;kind=options.shape||'circle';stop();
    stage.dataset.ink=options.ink||'amber';stage.dataset.shape=kind;
    handles.forEach(h=>h.detach());handles=[];
    surfaces.forEach((el,i)=>{
      const circle=kind==='circle';
      el.hidden=!!i&&!circle;
      if(el.hidden)return;
      el.setAttribute('aria-label',circle?tr('Линза ','Lens ')+(i+1):tr('Импульс','Pulse'));
      handles.push(session.attach(el,{id:'sample-'+i,kind:circle?'container':kind==='rect'?'card':'button',
        shape:kind,radius:kind==='rect'?23:undefined,draggable:circle,group:circle?1:-1}));
    });
    session.configure(configOf(p));paint();position(0);
  }
  function pulse(){session.engine.pulse(stage.clientWidth*.38,stage.clientHeight*.54,1)}
  function reset(){stop();time=0;session.engine.reset();if(profile)position(time)}
  function destroy(){
    stop();document.removeEventListener('visibilitychange',hidden);motion.removeEventListener('change',stop);obs.disconnect();session.destroy();
  }
  window.addEventListener('pagehide',e=>{stop();if(!e.persisted)destroy()});
  return {session,load,reset,pulse,stop};
}
