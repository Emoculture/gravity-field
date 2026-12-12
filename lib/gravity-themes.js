import {requestFrame,cancelFrame} from './frame-clock.js';

const colors=['accent','ink','canvas','tint'];
const numbers=['opacity','refraction','radius'];
const keys=['name','mode',...colors,...numbers];
const css=key=>'--gf-'+key;
const properties=[...[...colors,...numbers].map(css),'--gf-wash'];
const modeAttr='data-gf-theme';
const hex=/^#[0-9a-f]{6}$/i;
const rgb=value=>[1,3,5].map(i=>parseInt(value.slice(i,i+2),16));
function theme(value){
  if(typeof value==='string'&&Object.hasOwn(GRAVITY_THEMES,value))return GRAVITY_THEMES[value];
  if(!value||typeof value!=='object'||Array.isArray(value)||
      Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k))||
      typeof value.name!=='string'||!value.name.trim()||value.name.length>48||
      !['light','dark'].includes(value.mode)||
      colors.some(k=>typeof value[k]!=='string'||!hex.test(value[k]))||
      numbers.some(k=>!Number.isFinite(value[k])||value[k]<0||value[k]>(k==='radius'?128:1)))
    throw new TypeError('Expected a Gravity theme with six-digit hex colors and bounded optical values.');
  return Object.freeze(Object.fromEntries(keys.map(k=>[k,value[k]])));
}

export const GRAVITY_THEMES=Object.freeze({
  polar:theme({name:'Polar',mode:'light',accent:'#1556BD',ink:'#142439',canvas:'#EBF2F9',
    tint:'#D1E8FF',opacity:.72,refraction:.64,radius:18}),
  midnight:theme({name:'Midnight',mode:'dark',accent:'#A8CCFF',ink:'#F1F6FF',canvas:'#0D1321',
    tint:'#879ED5',opacity:.82,refraction:.76,radius:22}),
  ember:theme({name:'Ember',mode:'dark',accent:'#FFB36B',ink:'#FFF3E7',canvas:'#211614',
    tint:'#FF9465',opacity:.87,refraction:.88,radius:26}),
  aurora:theme({name:'Aurora',mode:'dark',accent:'#87EFD9',ink:'#E9FFFA',canvas:'#0C1C1C',
    tint:'#62F2D0',opacity:.68,refraction:.95,radius:32})
});
function blend(a,b,t){
  if(t>=1)return b;
  const result={mode:t<.5?a.mode:b.mode,name:b.name};
  for(const key of colors){
    const from=rgb(a[key]);
    result[key]='#'+rgb(b[key]).map((v,i)=>Math.round(from[i]+(v-from[i])*t).toString(16).padStart(2,'0')).join('');
  }
  for(const key of numbers)result[key]=a[key]+(b[key]-a[key])*t;
  return result;
}
const optics=t=>({tint:rgb(t.tint).map(v=>v/255),opacity:t.opacity,refraction:t.refraction});

/** One controller per host scope. CSS tokens inherit; local optical overrides do not. */
export function createGravityThemes(root,{engine,theme:initial,durationMs=420}={}){
  if(!root?.ownerDocument||!root.style)throw new TypeError('Gravity Themes requires an element.');
  const doc=root.ownerDocument,view=doc.defaultView;
  const motion=view.matchMedia('(prefers-reduced-motion: reduce)');
  const duration=Number.isFinite(durationMs)?Math.max(0,Math.min(3000,durationMs)):420;
  const previous=engine?.target??engine?.current;
  const baseline=previous&&{tint:[...previous.tint],opacity:previous.opacity,refraction:previous.refraction};
  const mode=engine?.theme;
  const base=theme(initial??(mode==='light'?'polar':'midnight'));
  const scopes=new Map(),moving=new Set();
  let dead=false,frame=0;
  function check(el){
    if(dead)throw new Error('Gravity Themes is destroyed.');
    if(!el?.style||!root.contains(el))throw new TypeError('Target must be inside the theme scope.');
  }
  function inherited(el){
    if(el!==root){
      for(let node=el.parentElement;node;node=node.parentElement){
        const entry=scopes.get(node);
        if(entry&&!entry.clearing)return entry;
        if(node===root)break;
      }
    }
    return scopes.get(root);
  }
  function enter(el,current){
    const saved=properties.map(key=>[key,el.style.getPropertyValue(key),el.style.getPropertyPriority(key)]);
    const entry={el,saved,oldMode:el.getAttribute(modeAttr),current,target:current,clearing:false};
    scopes.set(el,entry);
    return entry;
  }
  function paint(entry,t){
    const {el}=entry;
    entry.current=t;
    if(el.getAttribute(modeAttr)!==t.mode)el.setAttribute(modeAttr,t.mode);
    for(const k of colors)el.style.setProperty(css(k),t[k]);
    for(const k of numbers)el.style.setProperty(css(k),Number(t[k].toFixed(4))+(k==='radius'?'px':''));
    el.style.setProperty('--gf-wash','rgba('+rgb(t.tint).join(',')+','+(.23*t.opacity).toFixed(4)+')');
    if(el!==root)engine?.setSurfaceTheme?.(el,optics(t));
  }
  function remove(entry){
    const {el}=entry;
    if(el!==root)engine?.setSurfaceTheme?.(el,null);
    moving.delete(entry);scopes.delete(el);
    if(entry.oldMode===null)el.removeAttribute(modeAttr);else el.setAttribute(modeAttr,entry.oldMode);
    for(const [key,value,priority] of entry.saved)
      if(value)el.style.setProperty(key,value,priority);else el.style.removeProperty(key);
  }
  function stop(){
    if(frame)cancelFrame(view,frame);
    frame=0;
  }
  const instant=()=>duration===0||motion.matches||doc.hidden||engine?.requestedQuality==='static';
  function tick(now){
    frame=0;
    const finish=instant();
    for(const entry of moving){
      if(!root.contains(entry.el)){remove(entry);continue;}
      const t=finish?1:Math.max(0,Math.min(1,(now-entry.start)/duration));
      if(entry.clearing)entry.target=inherited(entry.el).current;
      if(t===1&&entry.clearing){remove(entry);continue;}
      paint(entry,blend(entry.from,entry.target,t*t*(3-2*t)));
      if(t>=1)moving.delete(entry);
    }
    if(moving.size)frame=requestFrame(view,tick,1);
  }
  function preference(){
    if(instant()&&moving.size){stop();tick(view.performance.now());}
  }
  function change(entry,target,clearing=false){
    entry.target=target;
    entry.clearing=clearing;
    if(entry.el===root){
      // MaterialEngine already cross-fades optical targets. Setting these on
      // every style frame would restart its blend and make it lag the tokens.
      engine?.setTheme(target.mode);
      engine?.setOptics(optics(target));
    }
    if(!entry.current||instant()||entry.current===target){
      moving.delete(entry);
      if(clearing)remove(entry);else paint(entry,target);
      if(!moving.size)stop();
    }else{
      entry.from=entry.current;entry.start=view.performance.now();
      moving.add(entry);
      if(!frame)frame=requestFrame(view,tick,1);
    }
    return target;
  }
  function apply(value,el=root){
    check(el);
    const target=theme(value);
    const entry=scopes.get(el)??enter(el,inherited(el).current);
    return change(entry,target);
  }
  function get(el=root){
    check(el);
    const entry=scopes.get(el);
    return entry&&!entry.clearing?entry.target:inherited(el).target;
  }
  function clear(el=root){
    if(dead)return;
    const entry=scopes.get(el);
    if(!entry)return;
    if(el===root)change(entry,base);
    else if(!root.contains(el))remove(entry);
    else change(entry,inherited(el).current,true);
  }
  change(enter(root,null),base);
  motion.addEventListener('change',preference);
  doc.addEventListener('visibilitychange',preference);
  return Object.freeze({
    get,apply,clear,
    export(el=root){return JSON.stringify({version:'0.5',theme:get(el)},null,2);},
    import(json,el=root){
      if(typeof json!=='string'||json.length>4096)throw new TypeError('Expected a small JSON theme.');
      const value=JSON.parse(json);
      if(value?.version!=='0.5'||Object.keys(value).length!==2||typeof value.theme!=='object')
        throw new TypeError('Expected Gravity theme 0.5.');
      return apply(value.theme,el);
    },
    destroy(){
      if(dead)return;
      dead=true;stop();
      doc.removeEventListener('visibilitychange',preference);
      motion.removeEventListener('change',preference);
      for(const entry of scopes.values())remove(entry);
      if(engine&&!engine.destroyed){
        engine.setTheme(mode);
        if(baseline)engine.setOptics(baseline);
      }
    }
  });
}
