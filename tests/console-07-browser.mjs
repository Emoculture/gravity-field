import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createRuntime} from '../server/runtime.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const data=await mkdtemp(join(tmpdir(),'gravity07-console-'));
let clock=Date.now();
const raw=Buffer.from('Signed test fixture; not a distributed Gravity Field build.\n');
const runtime=createRuntime(data,{now:()=>clock,rateOptions:{activation:{limit:70,windowMs:60000},auth:{limit:40,windowMs:60000}}});
const server=await runtime.start(0);
const credentials={username:'root-demo',password:'only a local test fixture password 2026'};
const user={username:'developer-demo',password:'another local test fixture password 2026'};
let browser;
function totp(seed,time){
  const abc='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits=0,v=0;const out=[];
  for(const z of seed.replace(/=+$/g,'')){
    v=(v<<5)|abc.indexOf(z);bits+=5;if(bits>=8){bits-=8;out.push((v>>bits)&255);}
  }
  const msg=Buffer.alloc(8);msg.writeBigUInt64BE(BigInt(Math.floor(time/30_000)));
  const signed=createHmac('sha1',Buffer.from(out)).update(msg).digest(),at=signed.at(-1)&15;
  return String((signed.readUInt32BE(at)&0x7fffffff)%1000000).padStart(6,'0');
}
function done(gl){
  assert.deepEqual(gl.errors,[]);
  assert.deepEqual(gl.external,[]);
}
async function page(options={}){
  const c=await browser.newContext(options),p=await c.newPage(),errors=[],external=[];
  p.on('pageerror',err=>errors.push(err.message));p.on('request',req=>{if(!req.url().startsWith(server+'/')&&!req.url().startsWith('blob:'))external.push(req.url());});
  p.on('dialog',d=>d.accept());
  return {c,p,errors,external};
}
const status=(p,contains)=>p.getByRole('status').filter({hasText:contains}).waitFor();
const section=(p,name)=>p.locator('#rail').getByRole('button',{name,exact:true}).click();
async function auth(p,account,{registration=false,code}={}){
  await p.goto(server+'/account/');
  if(registration)await p.getByRole('button',{name:'Создать учётную запись',exact:true}).click();
  await p.getByLabel('Имя пользователя',{exact:true}).fill(account.username);
  await p.getByLabel('Пароль',{exact:true}).fill(account.password);
  if(code)await p.getByLabel('Двухфакторный или резервный код',{exact:true}).fill(code);
  await p.getByRole('button',{name:registration?'Создать учётную запись':'Войти',exact:true}).click();
  await p.getByText(account.username+' / ',{exact:false}).waitFor();
}
try{
  await runtime.accounts.bootstrap(credentials);
  runtime.registry.provision({packageId:'free-sdk',bytes:raw});
  runtime.registry.provision({packageId:'pro-sdk',bytes:Buffer.from('test-private-artifact')});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
  const m=await page({viewport:{width:320,height:680},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const p=m.p;
  await auth(p,user,{registration:true});
  await p.locator('.shell[data-gf-renderer=static]').waitFor();
  assert.equal(await p.locator('#switch-view').isVisible(),false);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),320);
  await section(p,'Сборки');
  await p.getByText('free-sdk',{exact:true}).waitFor();
  assert.equal(await p.getByText('pro-sdk',{exact:true}).count(),0);
  const next=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'Скачать',exact:true}).click()]);
  assert.deepEqual(await readFile(await next[0].path()),raw);
  await status(p,'Целостность и подпись подтверждены');
  await section(p,'Команды');await p.getByLabel('Название команды').fill('Локальные тесты');
  await p.getByRole('button',{name:'Создать команду',exact:true}).click();await p.getByRole('heading',{name:'Локальные тесты'}).waitFor();
  const userId=await p.evaluate(async()=>((await (await fetch('/api/session')).json()).actor.id));
  const adminPage=await page({viewport:{width:1280,height:840}}),a=adminPage.p;
  await auth(a,credentials);
  await a.locator('.shell[data-gf-renderer=webgl2]').waitFor();
  await a.getByRole('link',{name:'Панель администратора',exact:true}).click();
  await status(a,'включите 2FA');
  await a.getByRole('link',{name:'Кабинет разработчика',exact:true}).click();
  await section(a,'Безопасность');
  await a.getByRole('button',{name:'Начать настройку 2FA'}).click();
  const secret=a.getByLabel('Секрет настройки 2FA');
  await secret.waitFor();
  const seed=(await secret.textContent()).trim();
  await a.getByLabel('Одноразовый код').fill(totp(seed,clock));
  await a.getByRole('button',{name:'Подтвердить настройку'}).click();
  await a.getByLabel('Резервные коды').waitFor();
  await a.getByRole('button',{name:'Выйти',exact:true}).click();
  await status(a,'вышли');
  clock+=31_000;
  await auth(a,credentials,{code:totp(seed,clock)});
  await a.getByRole('link',{name:'Панель администратора',exact:true}).click();
  await section(a,'Лицензии');
  await a.getByLabel('Получатель').selectOption('individual|'+userId);
  await a.getByRole('button',{name:'Выпустить',exact:true}).click();
  await status(a,'Лицензия выпущена');
  await a.locator('#view td').first().waitFor();
  await p.reload();
  await p.getByRole('heading',{name:'Новая активация',exact:true}).waitFor();
  await p.getByLabel('Идентификатор установки').fill('mobile-testing-only');
  await p.getByRole('button',{name:'Активировать',exact:true}).click();
  await p.getByRole('button',{name:'Скачать подписанный пакет'}).waitFor();
  await section(p,'Устройства');await p.getByText('mobile-testing-only',{exact:true}).waitFor();
  await p.getByRole('button',{name:'Деактивировать',exact:true}).click();
  await status(p,'деактивировано');
  await section(p,'Сборки');await p.getByText('pro-sdk',{exact:true}).waitFor();
  const proRow=p.locator('tbody tr').filter({hasText:'pro-sdk'});
  const [proDownload]=await Promise.all([p.waitForEvent('download'),proRow.getByRole('button',{name:'Скачать',exact:true}).click()]);
  assert.equal(await readFile(await proDownload.path(),'utf8'),'test-private-artifact');
  await section(a,'Лицензии');
  await a.getByRole('button',{name:'Отозвать',exact:true}).click();
  await status(a,'Сохранено');
  await p.reload();await section(p,'Сборки');
  await p.getByText('free-sdk',{exact:true}).waitFor();
  assert.equal(await p.getByText('pro-sdk',{exact:true}).count(),0);
  await section(p,'Заказы');
  await p.getByRole('button',{name:'Запросить пробный доступ',exact:true}).click();
  await p.getByText('Доступ к Pro не выдаётся',{exact:true}).waitFor();
  await p.getByRole('button',{name:'Создать тестовый заказ',exact:true}).click();
  await p.getByText('Ожидает',{exact:true}).waitFor();
  await a.reload();await section(a,'Заказы');
  await a.getByRole('button',{name:'Одобрить',exact:true}).click();
  await a.getByText('Одобрен',{exact:true}).waitFor();
  await p.reload();await section(p,'Заказы');
  await p.getByRole('button',{name:'Отменить',exact:true}).click();
  await p.getByText('Отменён',{exact:true}).waitFor();
  done(m);done(adminPage);
  console.log('Gravity 0.7 browser acceptance passed: mobile/static, desktop WebGL2, signup, team, verified download, administrative 2FA, issue, activate, deactivate, revoke, Pro download gating and sandbox commerce.');
}finally{
  await browser?.close();
  await runtime.close();
  await rm(data,{recursive:true,force:true});
}
