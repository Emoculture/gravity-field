const number=n=>typeof n==='number'&&Number.isFinite(n)?n:null;
const metrics=['fps','frameMs','p95Ms','cpuMs','resolutionScale','frames','visible','omitted'];
const glMetrics=['gpuMs','gpuSamples','drawCalls','shadedPixels','fieldTests','geometryUploads','uploads','shapes','waves'];
const parameters=['attraction','viscosity','elasticity','refraction','dispersion','roughness','metallic','merge','opacity'];
const schema='gravity-field.inspector/v1';
const pick=(data,keys)=>Object.fromEntries(keys.map(k=>[k,number(data?.[k])]));
const configured=(o,keys)=>Object.fromEntries(keys.flatMap(k=>Number.isFinite(o?.[k])?[[k,o[k]]]:[]));
function opticsConfig(o){
  const out={};
  if(o?.depth===false)out.depth=false;
  else if(o?.depth&&typeof o.depth==='object'){
    const {layers}=o.depth;
    out.depth=configured(o.depth,['thickness','parallax']);
    if(Array.isArray(layers))out.depth.layers=layers.slice(0,3).map(l=>
      configured(l,['depth','refraction','dispersion','opacity','reflectivity']));
  }
  if(o?.light===false)out.light=false;
  else if(o?.light&&typeof o.light==='object'){
    out.light={};
    if(Array.isArray(o.light.sources))out.light.sources=o.light.sources.slice(0,4).map(l=>({
      ...configured(l,['x','y','radius','temperature','intensity']),
      ...(Array.isArray(l?.direction)&&l.direction.length===2&&l.direction.every(Number.isFinite)?
        {direction:l.direction.slice()}:{}),
      ...(typeof l?.followPointer==='boolean'?{followPointer:l.followPointer}:{})
    }));
  }
  if(o?.ripple===false)out.ripple=false;
  else if(o?.ripple&&typeof o.ripple==='object')out.ripple=configured(o.ripple,['amplitude','speed','damping']);
  return out;
}
function geometry(s){
  if(!s)return null;
  return {...pick(s,['x','y','width','height','radius','rotation']),group:typeof s.group==='number'?number(s.group):String(s.group??''),
    workActivity:number(s.workActivity),vertices:s.vertices?.map(([x,y])=>[number(x),number(y)])??null};
}
function readSurface(entry,shape,bridge=false){
  const element=entry?.el,r=element?.isConnected?element.getBoundingClientRect():null;
  return {id:entry?.id??null,kind:bridge?'bridge':element?.tagName?.toLowerCase()??'surface',
    drawn:!!shape,anchor:geometry(entry?.base),optical:geometry(shape),
    hit:r?pick(r,['x','y','width','height']):null};
}
function readPerformance(engine){
  const s=engine.stats;
  return {...pick(s,metrics),active:!!s?.active,renderer:s?.mode??s?.renderer??'static',
    quality:s?.quality??null,requestedQuality:s?.requestedQuality??null,
    ...pick(s?.rendererStats,glMetrics),gpuTimer:!!s?.rendererStats?.gpuTimer};
}
function readParameters(engine){
  return {material:engine.material??null,theme:engine.theme??null,
    values:{...pick(engine.current,parameters),tint:engine.current?.tint?.slice(0,3).map(number)??null,mass:number(engine.mass)??1},
    opticalPhysics:opticsConfig(engine.opticalPhysics),fusion:engine.fusion?.enabled===true?
      {enabled:true,...pick(engine.fusion,['reach','tension','limit'])}:{enabled:false}};
}
/** Export only registered geometry/engine state. Never reads pixels, labels,
 * CSS, datasets, user input values, microphone data or application state. */
export function readGravityInspector(engine){
  if(!engine?.root||!engine.entries?.values)throw new TypeError('Expected MaterialEngine');
  const shapes=new Map((engine.rendered??[]).map(s=>[s.id,s]));
  const surfaces=[...engine.entries.values()].map(e=>readSurface(e,shapes.get(e.id)));
  for(const s of engine.bridges??[])surfaces.push(readSurface(null,s,true));
  return {schema,coordinates:{optical:'CSS pixels from stage',hit:'viewport CSS-pixel bounding rectangle'},
    performance:readPerformance(engine),parameters:readParameters(engine),surfaces};
}
const ns='http://www.w3.org/2000/svg';
const display=n=>Number.isFinite(n)?(Math.abs(n)<100?n.toFixed(2):Math.round(n).toString()):'—';
export function mountGravityInspector(root,{engine,accessibleLabel='Gravity Inspector',live=true}={}){
  if(!engine?.root||!engine.entries?.values||root?.ownerDocument!==engine.root.ownerDocument)
    throw new TypeError('Place Inspector beside a MaterialEngine in the same document');
  const doc=root.ownerDocument,win=doc.defaultView;
  // Static template only. Host IDs and data always go through textContent.
  const panel=doc.createElement('section');
  panel.className='gf-inspector';panel.setAttribute('aria-label',accessibleLabel);
  panel.innerHTML=`<header><h2></h2><button type="button" class="gf-inspector-download">Export JSON</button></header>
    <dl class="gf-inspector-metrics"><div><dt>FPS</dt><dd data-gfi="fps"></dd></div><div><dt>Frame p95</dt><dd data-gfi="p95Ms"></dd></div>
    <div><dt>CPU submit</dt><dd data-gfi="cpuMs"></dd></div><div><dt>GPU</dt><dd data-gfi="gpuMs"></dd></div>
    <div><dt>Surfaces</dt><dd data-gfi="visible"></dd></div><div><dt>Renderer</dt><dd data-gfi="renderer"></dd></div></dl>
    <div class="gf-inspector-settings"><label>Surface <select aria-label="Surface"><option value="">All surfaces</option></select></label>
    <label><input type="checkbox" class="gf-inspector-optics" checked> Optical geometry</label>
    <label><input type="checkbox" class="gf-inspector-hit" checked> Hit bounds</label></div>
    <p class="gf-inspector-detail"></p>
    <details><summary>Material parameters</summary><pre></pre></details>`;
  panel.querySelector('h2').textContent=accessibleLabel;
  root.append(panel);
  const fields=new Map([...panel.querySelectorAll('[data-gfi]')].map(e=>[e.dataset.gfi,e]));
  const select=panel.querySelector('select'),optics=panel.querySelector('.gf-inspector-optics'),hit=panel.querySelector('.gf-inspector-hit');
  const pre=panel.querySelector('pre'),detail=panel.querySelector('.gf-inspector-detail');
  const overlay=doc.createElementNS(ns,'svg');
  overlay.setAttribute('class','gf-inspector-overlay');overlay.setAttribute('aria-hidden','true');
  Object.assign(overlay.style,{position:'fixed',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:'2147483645'});
  doc.body.append(overlay);
  const cache=[];
  const set=(el,name,v)=>{
    const value=String(v);
    if(el.getAttribute(name)!==value)el.setAttribute(name,value);
  };
  function group(i){
    if(cache[i])return cache[i];
    const g=doc.createElementNS(ns,'g'),r=doc.createElementNS(ns,'rect'),poly=doc.createElementNS(ns,'polygon'),h=doc.createElementNS(ns,'rect');
    for(const n of [r,poly,h]){n.setAttribute('fill','none');n.setAttribute('vector-effect','non-scaling-stroke');}
    r.setAttribute('class','gf-inspector-outline');poly.setAttribute('class','gf-inspector-outline');h.setAttribute('class','gf-inspector-hitbox');
    // Keep diagnostics visibly usable without stylesheet; CSS may theme them.
    r.setAttribute('stroke','#9fffba');poly.setAttribute('stroke','#9fffba');h.setAttribute('stroke','#8ce3ff');h.setAttribute('stroke-dasharray','5 3');
    g.append(r,poly);overlay.append(g,h);return cache[i]={g,r,poly,h};
  }
  let selected='',lastText=-Infinity,lastList='',disposed=false;
  function paint(){
    if(disposed||doc.hidden||(!optics.checked&&!hit.checked)){overlay.style.display='none';return;}
    overlay.style.display='';
    const stage=engine.root.getBoundingClientRect();
    const sx=stage.width/(engine.root.offsetWidth||stage.width||1),sy=stage.height/(engine.root.offsetHeight||stage.height||1);
    const bx=stage.left+engine.root.clientLeft*sx,by=stage.top+engine.root.clientTop*sy;
    const rendered=new Map((engine.rendered??[]).map(s=>[s.id,s]));
    const one=engine.entries.get(selected);
    const entries=selected?(one?[one]:[]):[...engine.entries.values()];
    const cells=entries.map(e=>[rendered.get(e.id),e]);
    if(!selected&&optics.checked)for(const b of engine.bridges??[])cells.push([b,null]);
    let i=0;
    for(const [s,e] of cells.slice(0,64)){
      const {g,r,poly,h}=group(i++);
      g.style.display=optics.checked&&s?'':'none';
      if(optics.checked&&s){
        set(g,'transform',`translate(${bx} ${by}) scale(${sx} ${sy}) translate(${s.x} ${s.y}) rotate(${(s.rotation??0)*180/Math.PI})`);
        const w=s.width,ht=s.height;
        if(s.vertices?.length){
          poly.style.display='';r.style.display='none';
          set(poly,'points',s.vertices.map(([x,y])=>[(x-.5)*w,(y-.5)*ht].join(',')).join(' '));
        }else{
          r.style.display='';poly.style.display='none';
          for(const [k,v] of Object.entries({x:-w/2,y:-ht/2,width:w,height:ht,rx:s.radius??0}))set(r,k,v);
        }
      }
      const showHit=hit.checked&&e?.el?.isConnected;
      h.style.display=showHit?'':'none';
      if(showHit){
        const {x,y,width,height}=e.el.getBoundingClientRect();
        for(const [k,v] of Object.entries({x,y,width,height}))set(h,k,v);
      }
    }
    for(;i<cache.length;i++){cache[i].g.style.display='none';cache[i].h.style.display='none';}
  }
  function text(){
    const stats=readPerformance(engine),ids=[...engine.entries.keys()];
    if(selected&&!ids.includes(selected))selected='';
    const key=JSON.stringify(ids);
    if(key!==lastList){
      lastList=key;select.replaceChildren(new win.Option('All surfaces',''));
      for(const id of ids)select.add(new win.Option(id,id));
    }
    select.value=selected;
    for(const [k,el] of fields){
      const suffix=k.endsWith('Ms')&&Number.isFinite(stats[k])?' ms':'';
      const value=k==='renderer'?`${stats.renderer} / ${stats.quality??'—'}`:
        k==='visible'?String(stats.visible??0):k==='fps'&&!stats.active?'Idle':display(stats[k])+suffix;
      if(el.textContent!==value)el.textContent=value;
    }
    const p=readParameters(engine);
    const id=engine.entries.get(selected);
    const row=id?readSurface(id,engine.rendered?.find(s=>s.id===selected)):null;
    const value=row?`Optical ${display(row.optical?.width)} × ${display(row.optical?.height)} px; hit ${display(row.hit?.width)} × ${display(row.hit?.height)} px`:
      `${ids.length} registered; ${engine.bridges?.length??0} decorative bridges`;
    if(detail.textContent!==value)detail.textContent=value;
    const rendered=JSON.stringify(p,null,2);if(pre.textContent!==rendered)pre.textContent=rendered;
  }
  function refresh(){if(!disposed){paint();text();}}
  function tick(){
    if(disposed||!live||doc.hidden)return;
    paint();
    const time=win.performance.now();
    if(time-lastText>=180||!engine.stats?.active){lastText=time;text();}
  }
  const unsubscribe=engine.subscribe?.(tick,{everyFrame:true})??(()=>{});
  function choose(id){
    if(!id||engine.entries.has(id))selected=id||'';
    refresh();
  }
  const selectChanged=()=>choose(select.value);
  const toJSON=()=>JSON.stringify(readGravityInspector(engine),null,2);
  const download=()=>{
    const url=win.URL.createObjectURL(new win.Blob([toJSON()],{type:'application/json'}));
    const a=doc.createElement('a');a.href=url;a.download='gravity-inspector.json';a.click();
    win.setTimeout(()=>win.URL.revokeObjectURL(url),1000);
  };
  const button=panel.querySelector('button');
  select.addEventListener('change',selectChanged);
  for(const checkbox of [optics,hit])checkbox.addEventListener('change',refresh);
  button.addEventListener('click',download);
  win.addEventListener('resize',refresh);
  win.addEventListener('scroll',paint,true);
  doc.addEventListener('visibilitychange',refresh);
  refresh();
  return {select:choose,refresh,exportJSON:toJSON,destroy(){
    if(disposed)return;disposed=true;unsubscribe();overlay.remove();panel.remove();
    win.removeEventListener('resize',refresh);win.removeEventListener('scroll',paint,true);
    doc.removeEventListener('visibilitychange',refresh);
    select.removeEventListener('change',selectChanged);
    for(const checkbox of [optics,hit])checkbox.removeEventListener('change',refresh);
    button.removeEventListener('click',download);
  }};
}
