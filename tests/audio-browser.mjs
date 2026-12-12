// Playwright only. Chromium is explicitly given fake media devices, never real hardware.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium }=createRequire(import.meta.url)('playwright');
const origin='http://127.0.0.1:4173';
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM_PATH||undefined,
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-gpu']
});
const errors=[];
try {
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin&&url.pathname==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html>
      <button id="tone">Tone</button><button id="mic">Fake mic</button>
      <script type="module">
        import {createGravityAudio} from '/lib/gravity-audio.js';
        window.samples=0;window.requests=0;
        const devices=navigator.mediaDevices,get=devices.getUserMedia.bind(devices);
        devices.getUserMedia=async constraints=>{requests++;return window.micStream=await get(constraints);};
        window.audio=createGravityAudio({smoothing:0,onFrame(){samples++;}});
        try {await audio.startMicrophone();}catch(e){window.gate=e.name;}
        document.querySelector('#tone').onclick=async()=>{
          window.ctx=new AudioContext();
          window.osc=ctx.createOscillator();osc.frequency.value=1000;osc.start();
          await ctx.resume();
          await audio.connect(osc);
        };
        document.querySelector('#mic').onclick=()=>audio.startMicrophone();
        window.ready=true;
      </script>`});
    if(url.origin===origin&&['/lib/gravity-audio.js','/lib/frame-clock.js'].includes(url.pathname)){
      return route.fulfill({path:fileURLToPath(new URL('..'+url.pathname,import.meta.url)),contentType:'text/javascript'});
    }
    errors.push(url.href);return route.abort();
  });
  await page.goto(origin);
  await page.waitForFunction(()=>window.ready);
  assert.deepEqual(await page.evaluate(()=>[window.gate,requests,audio.mode,samples]),['NotAllowedError',0,'off',0]);
  console.log('PASS',browser.version(),'no microphone request or sampling without a user gesture');
  await page.click('#tone');
  await page.waitForFunction(()=>audio.metrics.amplitude>.68&&audio.metrics.mid>.7);
  const tone=await page.evaluate(()=>({...audio.metrics,hz:audio.metrics.frequency*ctx.sampleRate/2}));
  assert.ok(Math.abs(tone.hz-1000)<30&&tone.peak>.98&&tone.mid>tone.treble&&tone.mid>tone.bass);
  console.log('PASS 1 kHz oscillator (no speaker routing)',tone);
  await page.evaluate(()=>ctx.suspend());
  await page.waitForFunction(()=>audio.metrics.amplitude===0);
  const stopped=await page.evaluate(()=>samples);
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>samples),stopped);
  await page.evaluate(()=>ctx.resume());
  await page.waitForFunction(()=>audio.metrics.amplitude>.6);
  assert.equal(await page.evaluate(()=>{audio.stop();return ctx.state;}),'running');
  await page.evaluate(async()=>{await audio.connect(osc);osc.stop();});
  await page.waitForFunction(()=>audio.mode==='off');
  await page.evaluate(()=>ctx.close());
  console.log('PASS borrowed node suspend/resume and non-destructive detach');
  await page.click('#mic');
  await page.waitForFunction(()=>audio.mode==='microphone'&&audio.metrics.peak>0);
  assert.deepEqual(await page.evaluate(()=>{
    dispatchEvent(new Event('pagehide'));
    return [requests,micStream.getAudioTracks()[0].readyState,audio.mode,audio.metrics.peak];
  }),[1,'ended','off',0]);
  console.log('PASS fake microphone activation, live measurements and track release');
  await page.evaluate(()=>audio.destroy());
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
