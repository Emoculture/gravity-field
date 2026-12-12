import test from 'node:test';
import assert from 'node:assert/strict';
import {createGravityThemes,GRAVITY_THEMES} from './gravity-themes.js';

function fixture(){
  const frames=new Map(),media=Object.assign(new EventTarget(),{matches:false});
  let now=0,id=0;
  const view={performance:{now:()=>now},matchMedia:()=>media,
    requestAnimationFrame(fn){frames.set(++id,fn);return id;},cancelAnimationFrame(n){frames.delete(n);}};
  const doc=Object.assign(new EventTarget(),{defaultView:view,hidden:false});
  function element(parentElement=null){
    const attrs=new Map(),tokens=new Map();
    return {parentElement,ownerDocument:doc,
      contains(el){return !!el&&(el===this||this.contains(el.parentElement));},
      getAttribute:k=>attrs.get(k)??null,setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k),
      style:{setProperty:(k,v,p='')=>tokens.set(k,{v,p}),removeProperty:k=>tokens.delete(k),
        getPropertyValue:k=>tokens.get(k)?.v??'',getPropertyPriority:k=>tokens.get(k)?.p??''}};
  }
  const root=element(),a=element(root),b=element(root),nested=element(a),foreign=element();
  const surfaces=new Map();
  const engine={theme:'light',current:{tint:[1,1,1],refraction:.5,opacity:.8},
    setTheme(v){this.theme=v;},setOptics(v){this.current=v;},
    setSurfaceTheme(el,v){if(v)surfaces.set(el,v);else surfaces.delete(el);}};
  const step=t=>{now=t;for(const [id,cb] of [...frames])if(frames.delete(id))cb(t);};
  return {root,a,b,nested,foreign,media,doc,engine,frames,surfaces,step};
}
const tint=el=>el.style.getPropertyValue('--gf-tint');

test('theme interruption starts at the displayed value and releases shared RAF',()=>{
  const {root,frames,step,a,engine,surfaces,b,nested}=fixture();
  const themes=createGravityThemes(root,{engine,durationMs:400});
  assert.equal(themes.get(),GRAVITY_THEMES.polar);
  themes.apply('ember',a);step(200);
  const mid=tint(a);
  assert.notEqual(mid,GRAVITY_THEMES.polar.tint);
  assert.notEqual(mid,GRAVITY_THEMES.ember.tint);
  themes.apply('aurora',a);assert.equal(tint(a),mid);
  themes.apply('midnight');
  assert.equal(frames.size,1);step(600);
  assert.equal(frames.size,0);assert.equal(engine.theme,'dark');
  assert.equal(themes.get(nested).name,'Aurora');assert.equal(themes.get(b).name,'Midnight');
  assert.equal(tint(a),GRAVITY_THEMES.aurora.tint);
  assert.equal(surfaces.size,1);assert.equal(surfaces.get(a).refraction,GRAVITY_THEMES.aurora.refraction);
  themes.clear(a);step(1000);
  assert.equal(tint(a),'');assert.equal(themes.get(a).name,'Midnight');
  assert.equal(frames.size+surfaces.size,0);themes.destroy();
  assert.equal(engine.theme,'light');assert.deepEqual(engine.current.tint,[1,1,1]);
});

test('theme import is atomic, bounded, strictly typed and isolated from 0.4 preset data',()=>{
  const {root,a,foreign}=fixture();
  const manager=createGravityThemes(root,{durationMs:0});
  const material={...GRAVITY_THEMES.ember,accent:'#AABBCC',name:'Studio'};
  manager.apply(material,a);material.tint='changed';
  const json=manager.export(a),parsed=JSON.parse(json);
  assert.equal(parsed.theme.tint,GRAVITY_THEMES.ember.tint);assert.equal(parsed.theme.name,'Studio');
  manager.import(json);assert.equal(manager.export(),json);
  for(const patch of [{tint:'url(https://example.invalid)'},{name:3},{mask:true},{refraction:-1},{opacity:2},{radius:999}]){
    assert.throws(()=>manager.import(JSON.stringify({...parsed,theme:{...parsed.theme,...patch}})));
  }
  for(const bad of ['{',' '.repeat(4100),'{"version":"0.4","material":"glass"}','{"version":"0.5","theme":null}'])
    assert.throws(()=>manager.import(bad));
  assert.equal(manager.export(),json);
  assert.throws(()=>manager.apply('polar',foreign));assert.throws(()=>manager.apply('__proto__'));
  manager.destroy();
});

test('hidden, reduced and removed targets cancel work and restore original scope tokens',()=>{
  const {root,a,step,doc,frames,media}=fixture();
  root.style.setProperty('--gf-accent','#FF00FF','important');root.setAttribute('data-gf-theme','custom');
  const manager=createGravityThemes(root);
  manager.apply('ember');doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(tint(root),GRAVITY_THEMES.ember.tint);assert.equal(frames.size,0);
  doc.hidden=false;
  manager.apply('aurora',a);media.matches=true;media.dispatchEvent(new Event('change'));
  assert.equal(tint(a),GRAVITY_THEMES.aurora.tint);assert.equal(frames.size,0);
  media.matches=false;manager.apply('polar',a);a.parentElement=null;
  step(600);assert.equal(tint(a),'');
  manager.apply('polar');manager.destroy();manager.destroy();
  assert.equal(frames.size,0);assert.equal(root.getAttribute('data-gf-theme'),'custom');
  assert.equal(root.style.getPropertyValue('--gf-accent'),'#FF00FF');
  assert.equal(root.style.getPropertyPriority('--gf-accent'),'important');
  assert.throws(()=>manager.apply('aurora'));
});
