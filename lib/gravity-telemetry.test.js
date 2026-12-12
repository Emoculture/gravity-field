import { test } from 'node:test';
import { strict as a } from 'node:assert';
import { GravityFrameMeter,measureDisplayCadence } from './gravity-telemetry.js';
test('120 Hz engine with alternate real renders is 60 Hz render, not 120',()=>{
  const meter=new GravityFrameMeter();
  for(let i=0;i<121;i++)meter.add(i*1000/120,{rendered:i%2===0,drawCalls:i%2===0?2:0});
  const o=meter.snapshot();a.ok(Math.abs(o.engineHz-120)<.1);a.ok(Math.abs(o.renderHz-60)<.1);a.ok(Math.abs(o.drawsHz-120)<.1);
  meter.reset();a.equal(meter.snapshot().engineHz,0);
});
test('failed submissions and duplicate timestamps do not inflate rates',()=>{
  const meter=new GravityFrameMeter();
  for(let i=0;i<=30;i++){meter.add(i*20);meter.add(i*20,{rendered:true,drawCalls:99});}
  a.equal(meter.snapshot().engineHz,50);a.equal(meter.snapshot().renderHz,0);a.equal(meter.snapshot().drawsHz,0);
});
test('a hidden or cancelled display probe never schedules work',async()=>{
  a.equal(await measureDisplayCadence({document:{hidden:true}}),null);
  a.equal(await measureDisplayCadence({document:{}},{signal:AbortSignal.abort()}),null);
});
