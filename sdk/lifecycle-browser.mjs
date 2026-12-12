// node sdk/lifecycle-browser.mjs [directory emitted by examples/sdk/stage.mjs]
// Use SDK_REACT_BUNDLE=<path> for the optional test entry from sdk/react-check.tsx.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const {chromium} = createRequire(import.meta.url)('playwright');
const source = process.argv[2] || fileURLToPath(new URL('../', import.meta.url));
const origin = 'https://gravity.example';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: process.env.GF_HARDWARE === '1' ? [] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
const errors = [];
try {
  const page = await browser.newPage({viewport:{width:375,height:720}});
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (path === '/') return route.fulfill({ contentType:'text/html', body:'<!doctype html><meta charset="utf-8"><div id="mount"></div>' });
    if (!/^\/(?:examples\/sdk\/(?:index\.html|style\.css|main\.js)|sdk\/index\.js|lib\/[a-z0-9-]+\.js)$/.test(path)) return route.abort();
    const contentType = path.endsWith('.html') ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript';
    return route.fulfill({path:join(source,path),contentType});
  });
  await page.goto(origin + '/examples/sdk/index.html');
  await page.waitForSelector('#stage[data-gf-renderer] button[data-gf-drawn]');
  const renderer = await page.locator('#stage').getAttribute('data-gf-renderer');
  assert.equal(await page.locator('#stage canvas').count(),2);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.selectOption('#material','ferrofluid');
  await page.click('#join');
  assert.equal(await page.locator('#join').getAttribute('aria-pressed'),'true');
  await page.focus('#pulse');
  await page.keyboard.press('Enter');
  await page.click('#toggle');
  assert.equal(await page.locator('#stage canvas, [data-gf-surface]').count(),0);
  assert.equal(await page.locator('#pulse').isDisabled(),true);
  await page.click('#toggle');
  await page.waitForSelector('#stage[data-gf-renderer]');
  assert.equal(await page.locator('#stage canvas').count(),2);
  await page.click('#toggle');
  await page.goto(origin + '/');
  const checks = await page.evaluate(async () => {
    const {createGravity} = await import('/sdk/index.js');
    const root = document.querySelector('#mount');
    root.innerHTML = '<canvas aria-hidden="false" style="border: 0"></canvas><button style="rotate: 1deg">OK</button>';
    const canvas = root.querySelector('canvas'), button = root.querySelector('button');
    const check = (v, msg) => { if (!v) throw new Error(msg); };
    const throws = fn => {try { fn(); } catch { return true; } return false;};
    const abort = new AbortController();
    const field = createGravity({root,canvas,signal:abort.signal,quality:'static'});
    check(throws(() => createGravity({root})), 'duplicate owner');
    check(throws(() => field.attach(button,{kind:'made-up'})), 'invalid kind');
    check(throws(() => field.attach(document.body)), 'foreign node');
    const order = [];
    const first = field.attach(button,{id:'gain',kind:'button',onDetach:()=>order.push('first')});
    first.detach(); first.detach();
    const second = field.attach(button,{id:'gain',kind:'slider',onDetach:()=>order.push('second')});
    check(!first.active && !first.update({radius:8}) && !first.move(12,4), 'stale handle');
    check(second.active && second.update({radius:6}) && second.move(3,5), 'surface update');
    const drop = field.own(() => order.push('early'));
    drop(); drop();
    field.own(() => order.push('later'));
    field.configure({theme:'light',material:'elastic-gel',quality:'eco',optics:{refraction:.5}});
    check(field.engine.theme === 'light' && field.engine.material === 'elastic-gel' && field.engine.requestedQuality === 'eco', 'configuration');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    abort.abort(); field.destroy();
    check(order.join(',') === 'first,early,later,second', 'cleanup order ' + order);
    check(field.destroyed && !second.active && !second.move(1,1), 'abort teardown');
    check(throws(() => field.configure({theme:'dark'})) && throws(() => field.attach(button)), 'destroyed session reused');
    check(throws(() => createGravity({root,signal:abort.signal})), 'reused aborted signal');
    check(root.childElementCount === 2 && !root.dataset.gfRenderer && !button.hasAttribute('data-gf-surface'), 'stage restoration');
    check(canvas.getAttribute('aria-hidden') === 'false' && canvas.getAttribute('style') === 'border: 0' && button.style.rotate === '1deg','host attributes');
    const broken = createGravity({root});
    broken.attach(button,{onDetach(){throw new Error('test callback');}});
    let cleaned = false;
    broken.own(() => {cleaned=true;});
    broken.own(() => {throw new Error('test disposer');});
    try { broken.destroy(); throw new Error('lost teardown error'); }
    catch (e) {check(e instanceof AggregateError && e.errors.length === 2, 'unexpected teardown error');}
    check(cleaned && root.childElementCount === 2,'failed disposer interrupted cleanup');
    const fresh = createGravity({root});
    fresh.destroy();
    return {aborted:true,restored:true,staleHandleRejected:true,errorIsolation:true};
  });
  let react = 'not run';
  if (process.env.SDK_REACT_BUNDLE) {
    await page.addScriptTag({path:process.env.SDK_REACT_BUNDLE});
    await page.waitForSelector('#app button[data-gf-drawn]');
    assert.equal(await page.locator('#app canvas').count(),2);
    await page.click('#app button');
    await page.waitForFunction(() => document.querySelector('#app button').textContent === 'Elastic gel');
    assert.equal(await page.locator('#app canvas').count(),2);
    const cleaned = await page.evaluate(() => window.checkUnmount());
    assert.equal(cleaned, true);
    react = 'StrictMode mount, update, unmount';
  }
  assert.deepEqual(errors,[]);
  console.log({renderer,...checks,react});
} finally { await browser.close(); }
