import {MaterialEngine} from '../lib/engine.js';
import {MATERIALS} from '../lib/materials.js';
import {createGravityIdle} from '../lib/gravity-idle.js';
import {GRAVITY_THEMES,createGravityThemes} from '../lib/gravity-themes.js';
import {createGravityEntitlements} from '../lib/gravity-entitlements.js';
import {createMagneticDock} from '../lib/interactive-visuals.js';
import {createMorphingMenu,createLiquidContextMenu,createLiquidNotifications} from '../lib/interactive-overlays.js';
import {mountGravityInspector} from '../lib/gravity-inspector.js';
import {GravityHaptics,bindGravityHaptics} from '../lib/gravity-haptics.js';
import {measureDisplayCadence} from '../lib/gravity-telemetry.js';
import {elasticSlider,magneticTabs,bloomDialog,setMotionQuality} from '../lib/motion-controls.js';
import {bindMotionOptics} from '../lib/motion-optics.js';
import {requestFrame,cancelFrame} from '../lib/frame-clock.js';
import {mountLicensePanel} from './license-panel.js';

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
const names={'polar':'Полярная','midnight':'Полночь','ember':'Янтарь','aurora':'Аврора'};
const $=id=>document.getElementById(id);
const themeKey=id=>typeof id==='string'&&Object.hasOwn(GRAVITY_THEMES,id);

export function setupStudioChrome({preview,notify,initialTheme,licenseVerifier=null}) {
  const shell=document.querySelector('main'), stage=$('stage'), root=document.documentElement;
  const header=shell.querySelector('header'),left=$('studio-library'),right=$('studio-properties'),panels=[left,right];
  const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{alpha:false});
  const controller=new AbortController(), life={signal:controller.signal};
  const media=matchMedia('(prefers-reduced-motion: reduce)'),forced=matchMedia('(forced-colors: active)');
  const disposers=[];
  const chrome=new MaterialEngine({root:shell,theme:root.dataset.theme,backdrop:canvas,quality:'eco'});
  let currentMaterial='glass', plateFrame=0,dead=false,inspector=null,licensePanel=null,probe=null,layoutKey='';
  chrome.canvas.className='chrome-glass';chrome.substrate.className='chrome-underlay';
  const themeManager=createGravityThemes(shell,{engine:chrome,theme:themeKey(initialTheme)?initialTheme:root.dataset.theme==='light'?'polar':'midnight'});
  const notifyStack=createLiquidNotifications(shell,{engine:chrome,duration:3200,limit:2,group:-1});
  shell.classList.add('studio-native');
  function bindSurface(el,id,radius){
    disposers.push(chrome.attach(el,{id,group:-1,radius,direct:true}));
    if(el!==header&&panels.includes(el))el.dataset.gravityWindow=id;
  }
  bindSurface(header,'studio-chrome-header',5);
  bindSurface(left,'studio-chrome-library',14);
  bindSurface(right,'studio-chrome-inspector',14);
  bindSurface(document.querySelector('.timeline'),'studio-chrome-timeline',8);
  bindSurface(document.querySelector('.info'),'studio-chrome-infobar',8);
  const idle=createGravityIdle(shell,{engine:chrome,idleMs:30000,intensity:.50});
  function paint(){
    plateFrame=0;
    const w=shell.clientWidth||1,h=shell.clientHeight||1;
    const t=themeManager.get();
    const mode=t.mode,css=getComputedStyle(shell);
    const key=[w,h,mode,css.getPropertyValue('--chrome-warm'),css.getPropertyValue('--chrome-teal'),t.canvas].join(':');
    if(key===layoutKey)return;
    layoutKey=key;
    const ratio=Math.min(1,Math.sqrt(1000000/(w*h)));
    canvas.width=Math.max(1,Math.round(w*ratio));canvas.height=Math.max(1,Math.round(h*ratio));
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    ctx.fillStyle=t.canvas;
    ctx.fillRect(0,0,w,h);
    const bloom=(x,y,rgb)=>{
      const g=ctx.createRadialGradient(x,y,0,x,y,Math.min(w,h)*.70);
      g.addColorStop(0,rgb);g.addColorStop(1,rgb+'00');
      ctx.globalAlpha=mode==='light'?.20:.23;ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    };
    bloom(w*.13,h*.31,css.getPropertyValue('--chrome-warm').trim());bloom(w*.92,h*.77,css.getPropertyValue('--chrome-teal').trim());
    ctx.strokeStyle=t.tint;ctx.lineWidth=.8;
    for(let i=0;i<18;i++){
      ctx.globalAlpha=.16;ctx.beginPath();
      for(let x=0;x<=w+7;x+=7){
        const y=h*(.28+.57*x/w)+Math.cos(x/w*4.2+i*.11)*28+(i-8)*6;
        x===0?ctx.moveTo(x,y):ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha=1;
    chrome.setBackdrop(canvas);
  }
  function queuePlate(){if(!dead&&!plateFrame)plateFrame=requestFrame(window,paint,1);}
  const resize=new ResizeObserver(queuePlate);resize.observe(shell);
  function quality(value){
    setMotionQuality(shell,value==='auto'?'balanced':value);
    const mode=value==='static'||forced.matches?'static':'eco';
    shell.dataset.chromeQuality=mode;chrome.setQuality(mode);chrome.invalidate();queuePlate();optics?.refresh();
  }
  function changeTheme(mode){
    themeManager.apply(mode==='light'?'polar':'midnight');
    queuePlate();optics?.refresh();
  }
  forced.addEventListener('change',()=>quality($('quality').value),life);
  const targets={work:$('studio-workspace'),library:left,properties:right};
  const tabs=magneticTabs($('studio-tabs'),{onChange:(name,button)=>{
    const dest=targets[name];if(!dest)return;
    if(window.innerWidth<=1050)dest.scrollIntoView({block:'start',behavior:media.matches?'instant':'smooth'});
    else if(name!=='work'){dest.scrollTop=0;dest.querySelector('.panel-heading button')?.focus({preventScroll:true});}
    shell.dataset.studioTab=button.dataset.motionTab;
  }});
  const dock=createMagneticDock(header.querySelector('.actions'),{});
  const ranges=new Map();
  for(const input of shell.querySelectorAll('input[type=range]:not(#seek)'))ranges.set(input,elasticSlider(input));
  const optics=bindMotionOptics({root:shell,engine:chrome});
  const haptics=new GravityHaptics({enabled:false,strength:1});
  const touch=bindGravityHaptics(shell,{engine:preview,haptics});
  const entitlements=createGravityEntitlements({preview:false});
  let particlesOn=false;
  function refreshRig(){
    preview.setParticles(particlesOn&&entitlements.allowsPreview('particles')?
      {enabled:true,density:.6,size:1.75,speed:30,glow:.55,adaptive:true}:false);
  }

  function flip(){
    shell.dataset.sides=shell.dataset.sides==='reversed'?'normal':'reversed';
    chrome.invalidate();
  }
  function setupGrip(panel,slot){
    const row=panel.querySelector('.panel-heading');
    const grips=document.createElement('span');grips.className='pane-layout-actions';
    const make=(className,text,title)=>{
      const b=document.createElement('button');b.type='button';b.className=className;b.textContent=text;
      b.title=title;b.setAttribute('aria-label',title);grips.append(b);return b;
    };
    const drag=make('panel-drag','⋮⋮','Переместить панель: потяните или нажмите Enter');
    const grip=make('panel-grip','↔','Ширина панели: перетащите или используйте стрелки');
    row.append(grips);
    const size=w=>{
      const limit=Math.min(390,shell.clientWidth-650);
      shell.style.setProperty('--studio-'+slot,clamp(w,180,Math.max(180,limit))+'px');
    };
    let active=null,blockClick=false,ghost=null;
    const stopGhost=()=>{ghost?.remove();ghost=null;};
    disposers.push(stopGhost);
    for(const [el,isGrip] of [[drag,false],[grip,true]]){
      el.addEventListener('pointerdown',e=>{
        if(e.button!==0)return;
        active={id:e.pointerId,x:e.clientX,w:panel.clientWidth,isGrip};
        el.setPointerCapture?.(e.pointerId);
        if(!isGrip){
          el.setAttribute('aria-pressed','true');
          ghost=document.createElement('span');ghost.className='studio-panel-ghost';
          ghost.setAttribute('aria-hidden','true');
          ghost.textContent=panel.querySelector('h2').textContent;
          ghost.style.transform=`translate3d(${e.clientX+10}px,${e.clientY+12}px,0)`;
          shell.append(ghost);
        }
      },life);
      el.addEventListener('pointermove',e=>{
        if(!active||active.id!==e.pointerId)return;
        if(!isGrip){if(ghost)ghost.style.transform=`translate3d(${e.clientX+10}px,${e.clientY+12}px,0)`;return;}
        const sign=(slot==='left')!==(shell.dataset.sides==='reversed')?1:-1;
        size(active.w+sign*(e.clientX-active.x));
      },life);
      el.addEventListener('pointerup',e=>{
        if(!active||active.id!==e.pointerId)return;
        if(!isGrip&&Math.abs(e.clientX-active.x)>48){flip();blockClick=true;}
        drag.setAttribute('aria-pressed','false');active=null;stopGhost();
      },life);
      el.addEventListener('pointercancel',()=>{active=null;drag.setAttribute('aria-pressed','false');stopGhost();},life);
    }
    drag.addEventListener('click',()=>{if(blockClick){blockClick=false;return;}flip();},life);
    grip.addEventListener('keydown',e=>{
      if(!['ArrowLeft','ArrowRight','Home'].includes(e.key))return;
      e.preventDefault();
      if(e.key==='Home')shell.style.removeProperty('--studio-'+slot);
      else size(panel.clientWidth+(e.key==='ArrowRight'?16:-16));
    },life);
    return ()=>grips.remove();
  }
  for(const [el,slot] of [[left,'left'],[right,'right']])disposers.push(setupGrip(el,slot));

  const dialog=$('studio-tools-dialog'), dialogBody=$('studio-tools-body');
  const bloom=bloomDialog(dialog,$('studio-more'));
  function clearDialog(){
    probe?.abort();probe=null;
    inspector?.destroy();inspector=null;
    licensePanel?.destroy();licensePanel=null;
    dialogBody.replaceChildren();
  }
  function openTools(name,run){
    clearDialog();$('studio-tools-title').textContent=name;
    run();bloom.open($('studio-more'));
  }
  $('studio-tools-close').addEventListener('click',()=>bloom.close(),life);
  dialog.addEventListener('close',clearDialog,life);
  const create=(tag,text,label)=>{
    const el=document.createElement(tag);if(text)el.textContent=text;
    if(label)el.setAttribute('aria-label',label);
    if(tag==='button')el.type='button';return el;
  };
  function choice(values,label){const list=create('select',null,label);for(const [v,t] of values)list.add(new Option(t,v));return list;}
  function checks(name,checked,onChange){
    const lab=create('label',null);lab.className='check';const input=create('input');input.type='checkbox';input.checked=checked;
    input.addEventListener('change',()=>onChange(input.checked));lab.append(input,name);dialogBody.append(lab);return input;
  }
  function editor(){
    const scope=choice([['shell','Весь редактор'],['library','Панель материалов'],['properties','Панель свойств']],'Область оформления');
    const palette=choice(Object.entries(names),'Тема редактора');
    const mats=choice(Object.keys(MATERIALS).map(id=>[id,MATERIALS[id].label]),'Материал редактора');
    mats.value=currentMaterial;
    const tint=create('input',null,'Цвет материала');tint.type='color';tint.value=themeManager.get().tint;
    const byScope=()=>({shell,library:left,properties:right}[scope.value]);
    const prefs=create('div');prefs.className='pane-row';prefs.append(scope,palette,mats,tint);
    const code=create('textarea',null,'JSON темы');code.placeholder='JSON темы Gravity 0.5';
    const literal=create('div');literal.className='pane-row';
    const copy=create('button','Показать JSON'), paste=create('button','Импорт JSON'), reset=create('button','Сбросить тему');
    literal.append(copy,paste,reset);
    scope.onchange=()=>{
      const t=themeManager.get(byScope());
      palette.value=Object.keys(GRAVITY_THEMES).find(k=>GRAVITY_THEMES[k].name===t.name)??'';
      tint.value=t.tint;
    };
    scope.onchange();
    palette.onchange=()=>{const t=themeManager.apply(palette.value,byScope());tint.value=t.tint;queuePlate();};
    mats.onchange=()=>{
      if(byScope()===shell){currentMaterial=mats.value;chrome.setMaterial(currentMaterial);themeManager.apply(themeManager.get());}
      else {
        const mat=MATERIALS[mats.value];
        const shade='#'+mat.tint.map(c=>Math.round(c*255).toString(16).padStart(2,'0')).join('');
        themeManager.apply({...themeManager.get(byScope()),tint:shade,opacity:mat.opacity,refraction:mat.refraction},byScope());tint.value=shade;
      }
    };
    tint.onchange=()=>{const el=byScope();themeManager.apply({...themeManager.get(el),tint:tint.value},el);queuePlate();};
    copy.onclick=()=>{code.value=themeManager.export(byScope());code.select();};
    paste.onclick=()=>{try{themeManager.import(code.value,byScope());scope.onchange();queuePlate();}catch{notify('Неверный JSON темы');}};
    reset.onclick=()=>{themeManager.clear(byScope());scope.onchange();queuePlate();};
    dialogBody.append(create('p','Оформление редактора не меняет материал линз и параметры пресета.'),prefs,literal,code);
    checks('Тактильная отдача',haptics.enabled,value=>haptics.configure({enabled:value}));
    let part;
    checks('Локальный предпросмотр Pro',entitlements.tier==='preview',value=>{
      entitlements.setPreview(value);if(part)part.disabled=!value;refreshRig();
    });
    part=checks('Частицы на холсте',particlesOn,value=>{particlesOn=value;refreshRig();});
    part.disabled=!entitlements.allowsPreview('particles');
    dialogBody.append(create('p','Предпросмотр не проверяет оплату. Базовые возможности 0.4 остаются доступны.'));
  }
  function telemetry(){
    const out=create('output','Данные появятся после замера.','Измеренные частоты');
    const btn=create('button','Измерить заново');
    const desc=create('p','Темп requestAnimationFrame не измеряет физическую развёртку экрана. Отрисовки — успешные кадры движка, не показы дисплея.');
    const hz=n=>n>0?n.toFixed(1)+' / с':'покой или недостаточно данных';
    function sample(){
      probe?.abort();probe=new AbortController();const own=probe;
      btn.disabled=true;
      out.textContent='Измеряю…';
      measureDisplayCadence(window,{signal:probe.signal}).then(result=>{
        if(own.signal.aborted)return;
        btn.disabled=false;
        const s=preview.stats,c=chrome.stats;
        out.textContent=[
          'Каденс браузера: '+(result?result.rafHz.toFixed(1)+' Гц (RAF)':'нет замера'),
          'Холст, циклы движка: '+hz(s.engineHz),
          'Холст, отрисовки: '+hz(s.renderHz),
          'Редактор, отрисовки: '+hz(c.renderHz)
        ].join('\n');
      });
    }
    btn.onclick=sample;dialogBody.append(desc,btn,out);sample();
  }
  function inspectorTool(){
    if(!entitlements.allowsPreview('advancedInspector')){
      dialogBody.append(create('p','Включите локальный предпросмотр Pro в «Материал редактора».'));
      const guide=create('a','Открыть демо Inspector');guide.href='../developer/';dialogBody.append(guide);
      return;
    }
    const host=create('div');dialogBody.append(host);inspector=mountGravityInspector(host,{engine:preview});
  }
  const mainMenu=createMorphingMenu($('studio-more'),$('studio-menu'),{engine:chrome,onSelect:value=>{
    if(value==='shell-theme')openTools('Материал редактора',editor);
    if(value==='telemetry')openTools('Диагностика кадров',telemetry);
    if(value==='inspector')openTools('Gravity Inspector',inspectorTool);
    if(value==='license')openTools('Версии и лицензия',()=>{
      licensePanel=mountLicensePanel(dialogBody,{verifier:licenseVerifier,onPreview:()=>{
        entitlements.setPreview(true);refreshRig();bloom.close();notify('Предпросмотр Pro включён. Лицензия не активирована.');
      }});
    });
    if(value==='layouts')flip();
  }});
  const context=createLiquidContextMenu(stage,$('studio-context'),{engine:chrome,onSelect:value=>{
    if(value==='wave')$('ripple').click();if(value==='reset')$('reset').click();
  }});
  quality($('quality').value);queuePlate();
  return {quality,changeTheme,notify:text=>notifyStack.push(text),refreshRange:el=>ranges.get(el)?.refresh(),
    destroy(){
      if(dead)return;dead=true;controller.abort();cancelFrame(window,plateFrame);resize.disconnect();clearDialog();
      notifyStack.destroy();mainMenu.destroy();context.destroy();bloom.destroy();touch.destroy();haptics.destroy();
      tabs.destroy();dock.destroy();optics.destroy();for(const control of ranges.values())control.destroy();
      idle.destroy();themeManager.destroy();for(const cleanup of disposers.reverse())cleanup();chrome.destroy();
    }};
}
