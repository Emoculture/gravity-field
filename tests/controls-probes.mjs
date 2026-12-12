// Additional Motion probes. Playwright mouse and Chromium touch dispatch use
// native range hit testing; these checks never write the range's value.
import { strict as assert } from 'node:assert';

const thumb='#demo-track .gm-thumb';
const rounded=n=>Math.round(n*100)/100;

async function state(page,selector=thumb){
  return page.locator(selector).evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const rail=el.parentElement.querySelector('.gm-track')?.getBoundingClientRect();
    const fill=el.parentElement.querySelector('.gm-fill')?.getBoundingClientRect();
    const canvas=el.querySelector('canvas[data-gf-optics]');
    let hash=0, opacity=0;
    if(canvas && canvas.width && canvas.height && canvas.getBoundingClientRect().width) {
      const px=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      for(let i=0;i<px.length;i+=4) {
        hash=Math.imul(hash,31)+px[i]*65536+px[i+1]*256+px[i+2]|0;
        opacity+=px[i+3];
      }
    }
    return {
      x:rect.x+rect.width/2,y:rect.y+rect.height/2,w:rect.width,h:rect.height,
      fill:fill?.right,rail:rail?.left,length:rail?.width,held:el.dataset.gmHeld,
      pressure:Number(el.style.getPropertyValue('--gm-pressure')),hash,opacity,
      mode:canvas?.dataset.gfMode,kind:canvas?.dataset.gfOptics,
    };
  });
}
async function waitForRest(page,selector=thumb){
  await page.waitForFunction(sel=>{
    const el=document.querySelector(sel);
    return el.dataset.gmHeld!=='true' && Math.abs(+el.style.getPropertyValue('--gm-speed'))<.01 &&
      Math.abs(+el.style.getPropertyValue('--gm-pressure'))<.01;
  },selector);
  await page.waitForTimeout(140);
}
function aligned(s,message){
  assert.ok(Math.abs(s.fill-s.x)<1.1,message+': fill '+s.fill+' vs thumb '+s.x);
}
async function enter(page,touch=false){
  if(touch) await page.tap('#show-components');
  else await page.click('#show-components');
  await page.waitForSelector(thumb);
  await page.waitForTimeout(820);
}
async function optical(page,selector,kind) {
  await page.waitForSelector(selector+' canvas[data-gf-mode=webgl2]');
  const s=await state(page,selector);
  assert.equal(s.kind,kind,selector);
  assert.ok(s.opacity>0&&s.hash!==0,selector+' must have a nonempty GL result');
  return s;
}
async function drag(page,touch,capture){
  const before=await optical(page,thumb,'slider');
  aligned(before,'initial');
  const target=before.rail+before.length*.15, y=before.y;
  const session=touch?await page.context().newCDPSession(page):null;
  const dispatch=(type,x)=>session.send('Input.dispatchTouchEvent',{
    type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1,radiusX:2,radiusY:2}],
  });
  if(touch) await dispatch('touchStart',before.x);
  else {await page.mouse.move(before.x,y);await page.mouse.down();}
  await page.waitForFunction(sel=>document.querySelector(sel).dataset.gmHeld==='true',thumb);
  await page.waitForTimeout(450);
  const grabbed=await state(page);
  assert.ok(grabbed.w>before.w+3&&grabbed.pressure>.5,'grabbed thumb: '+JSON.stringify(grabbed));
  assert.notEqual(grabbed.hash,before.hash);
  for(let i=1;i<=12;i++){
    const x=before.x+(target-before.x)*i/12;
    if(touch) await dispatch('touchMove',x);
    else await page.mouse.move(x,y);
    await page.waitForTimeout(24);
    aligned(await state(page),'drag step '+i);
  }
  await page.waitForTimeout(400);
  const moved=await state(page);
  assert.ok(Math.abs(moved.x-target)<6,'native drag missed target: '+JSON.stringify({moved,target}));
  assert.ok(moved.held==='true'&&moved.pressure>.5);
  assert.notEqual(grabbed.hash,moved.hash);
  assert.equal(await page.textContent('#demo-value'),await page.inputValue('#demo-slider')+'%');
  if(capture) await capture(page,touch?'controls-touch':'controls-grabbed');
  if(touch){await dispatch('touchEnd'); await session.detach();}
  else await page.mouse.up();
  await waitForRest(page);
  const end=await state(page);
  aligned(end,'release');
  assert.ok(Math.abs(end.w-before.w)<1.1&&Math.abs(end.h-before.h)<1.1,'restore: '+JSON.stringify(end));
  console.log(touch?'Touch':'Mouse','width px [rest/held/release]',[before,grabbed,end].map(s=>rounded(s.w)),
    'travel px',rounded(before.x-end.x),'value',await page.inputValue('#demo-slider'));
}
export async function desktopControls(page,capture) {
  await enter(page);
  await optical(page,'#view-nav .gm-indicator','tab');
  await optical(page,'#demo-nav .gm-indicator','tab');
  await optical(page,'#demo-switch .gm-fluid-thumb','switch');
  await drag(page,false,capture);
  await page.mouse.move(0,0);
  for(const [key,fraction] of [['Home',0],['End',1],['ArrowLeft',.99]]){
    await page.press('#demo-slider',key);
    await page.waitForTimeout(850);
    const s=await state(page);
    aligned(s,key);
    assert.ok(Math.abs(s.x-s.rail-s.length*fraction)<1.1,'unexpected '+key+' endpoint');
  }
  await page.press('#demo-nav [data-motion-tab=sine]','End');
  await page.waitForSelector('#demo-nav [data-motion-tab=pulse][aria-pressed=true]');
  await page.waitForTimeout(850);
  const dark=await optical(page,'#demo-nav .gm-indicator','tab');
  await capture(page,'controls-dark');
  await page.click('#theme');
  await page.mouse.move(0,0);
  await page.waitForSelector('html[data-theme=light]');
  await page.waitForTimeout(780);
  const light=await optical(page,'#demo-nav .gm-indicator','tab');
  assert.notEqual(dark.hash,light.hash,'tab texture must adapt to the new theme');
  await capture(page,'controls-light');
  await page.click('#show-motion');
  await page.waitForTimeout(620);
  await optical(page,'#motion-nav .gm-indicator','tab');
  for(const id of ['frequency','amplitude','motion-viscosity','motion-elasticity'])
    await optical(page,'.motion-slider:has(#'+id+') .gm-thumb','slider');
}
export async function touchControls(page,capture) {
  await enter(page,true);
  await drag(page,true,capture);
  await page.tap('#demo-nav [data-motion-tab=pulse]');
  await page.waitForSelector('#demo-nav [data-motion-tab=pulse][aria-pressed=true]');
  await page.waitForTimeout(750);
  const tab=await optical(page,'#demo-nav .gm-indicator','tab');
  const target=await page.locator('#demo-nav [data-motion-tab=pulse]').boundingBox();
  assert.ok(Math.abs(tab.x-target.x-target.width/2)<2);
}
export async function reducedControls(page) {
  await enter(page);
  const initial=await state(page);
  await page.mouse.move(initial.x,initial.y);
  await page.mouse.down();
  await page.waitForTimeout(200);
  const active=await state(page);
  await page.mouse.up();
  await page.press('#demo-slider','Home');
  await page.waitForTimeout(160);
  const final=await state(page);
  assert.equal(final.opacity,0,'no dynamic lens in reduced mode');
  assert.ok(Math.abs(initial.w-active.w)<1,'no grab stretch in reduced mode');
  aligned(final,'reduced');
  assert.equal(await page.inputValue('#demo-slider'),'0');
}
