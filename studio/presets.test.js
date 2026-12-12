import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makePreset,readPreset,approach,configOf,generate} from './presets.js';

test('Studio: round trip all materials, custom parameters and toggles',()=>{
  for(const id of ['glass','elastic-gel','ferrofluid']){
    const p=makePreset(id);p.name='Солнечная линза';p.lights[1].temperature=7600;
    p.mass=3.1;p.fusion=false;p.layers[2].depth=.7;
    const saved=readPreset(JSON.parse(generate(p,'JSON')));
    assert.deepEqual(saved,p);
    const config=configOf(saved);
    assert.equal(config.physics.mass,p.mass);
    assert.equal(config.opticalPhysics.light.sources[1].temperature,7600);
    assert.equal(config.opticalPhysics.depth.layers[2].depth,.7);
    for(const key of ['light','depth','ripple']) {
      const field=key+'Enabled';saved[field]=false;
      assert.equal(configOf(readPreset(saved)).opticalPhysics[key],false);
      delete saved[field];assert.equal(readPreset(saved)[field],true);
    }
  }
});
test('Studio: timeline passes all keys and remains bounded',()=>{
  const keys=makePreset().keys;
  for(const [x,y] of keys)assert.equal(approach(keys,x),y);
  for(let t=0;t<=1000;t++)assert.ok(approach(keys,t)>=4&&approach(keys,t)<=91);
});
test('Studio: invalid files cannot supply paths or code to exported modules',()=>{
  const p=makePreset();
  for(const patch of [{material:'__proto__'},{layers:[]},{name:''},{lightEnabled:1},{fusion:'enabled'},{mass:-.15},{viscosity:NaN},{duration:0},{keys:[[0,0],[0,2],[1000,3]]},{keys:[[0,0],[1000,100.1]]}]){
    assert.throws(()=>readPreset({...p,...patch}));
  }
  p.name='</script><script>window.alert()</script>';
  p.lights[0].unknown='__INJECTED__';
  for(const format of ['JS','TS','React']){
    const source=generate(p,format);
    assert.doesNotMatch(source,/window.alert|__INJECTED__/);
    assert.match(source,/setOpticalPhysics/);assert.match(source,/destroy\(/);
  }
  const js=generate(p,'JS').split('\n').slice(1).join('\n').replaceAll('export ','');
  const called=[];
  class Mock {
    setPhysics(){} setOptics(){} setFusion(){} setOpticalPhysics(){}
    attach(el){called.push(el)} destroy(){called.push('done')}
  }
  const mount=new Function('MaterialEngine','document',js+'\nreturn mount;')(Mock,{getElementById:()=>null});
  mount({querySelectorAll:()=>[1,2]})();
  assert.deepEqual(called,[1,2,'done']);
});
