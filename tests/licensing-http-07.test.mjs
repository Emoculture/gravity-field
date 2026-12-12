import {test} from 'node:test';
import {get} from 'node:http';
import assert from 'node:assert/strict';
import {createHash,createHmac,createPublicKey,verify} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRuntime} from '../server/runtime.mjs';
import {provisionEditions} from '../server/registry-provision.mjs';
import {backupLocal,restoreLocal,recoverLocal} from '../server/backup.mjs';
import {createGravityLicensing} from '../packages/licensing/index.js';

const PASSWORD='isolated fixture initial password 07';
function totp(secret,time){
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits=[...secret].map(s=>alphabet.indexOf(s).toString(2).padStart(5,'0')).join('');
  const key=Buffer.from(bits.match(/.{8}/g).map(b=>parseInt(b,2)));
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(time/30000)));
  const mac=createHmac('sha1',key).update(counter).digest();
  return String((mac.readUInt32BE(mac.at(-1)&15)&0x7fffffff)%1000000).padStart(6,'0');
}
function client(base){
  let cookie;
  return async(path,input,options={})=>{
    const headers=cookie?{Cookie:cookie}:{};
    if(input!==undefined){Object.assign(headers,{Origin:base,'X-Gravity-Request':'1','Content-Type':'application/json'});}
    Object.assign(headers,options.headers);
    const res=await fetch(base+path,{method:input===undefined?'GET':'POST',headers,body:input===undefined?undefined:JSON.stringify(input),redirect:'manual'});
    const next=res.headers.get('set-cookie');if(next)cookie=next.split(';')[0];
    const data=res.headers.get('content-type')?.includes('application/json')?await res.json():Buffer.from(await res.arrayBuffer());
    if(options.status!==undefined)assert.equal(res.status,options.status,JSON.stringify(data));
    return {res,data};
  };
}

test('loopback HTTP: permissions, TOTP, issue, offline validation and signed single-use Pro download',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'gf07-http-'));
  let now=Date.now();
  const app=createRuntime(dir,{now:()=>now});t.after(async()=>{await app.close();rmSync(dir,{recursive:true,force:true});});
  await app.accounts.bootstrap({username:'localadmin',password:PASSWORD});
  await provisionEditions(app.registry);
  const base=await app.start(0), admin=client(base), owner=client(base), other=client(base), fresh=client(base);
  await fresh('/api/account',undefined,{status:401});
  await fresh('/admin/',undefined,{status:303});
  await new Promise((ok,no)=>get(base+'/api/session',{headers:{Host:'untrusted.invalid'}},res=>{res.resume();try{assert.equal(res.statusCode,403);ok();}catch(e){no(e);}}).on('error',no));
  await fresh('/api/auth/register',{username:'nomutation',password:PASSWORD},{status:403,headers:{Origin:'https://unrelated.invalid'}});
  const {res:logged}=await admin('/api/auth/login',{username:'localadmin',password:PASSWORD},{status:200});
  assert.match(logged.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
  await admin('/api/admin',undefined,{status:403});
  const {data:seed}=await admin('/api/auth/2fa/start',{},{status:200});
  const {data:recovery}=await admin('/api/auth/2fa/confirm',{otp:totp(seed.secret,now)},{status:200});
  assert.equal(recovery.recoveryCodes.length,8);
  const {data:firstAdmin}=await admin('/api/admin',undefined,{status:200});
  assert.equal(firstAdmin.users.some(u=>u.username==='localadmin'),true);
  await fresh('/api/auth/login',{username:'localadmin',password:PASSWORD},{status:401});
  await fresh('/api/auth/login',{username:'localadmin',password:PASSWORD,otp:totp(seed.secret,now)},{status:401});
  now+=31000;
  await fresh('/api/auth/login',{username:'localadmin',password:PASSWORD,otp:totp(seed.secret,now)},{status:200});
  const {data:{actor}}=await owner('/api/auth/register',{username:'licenseowner',password:PASSWORD},{status:201});
  await other('/api/auth/register',{username:'unrelateduser',password:PASSWORD},{status:201});
  await other('/admin/',undefined,{status:403});
  await other('/api/admin',undefined,{status:403});
  await other('/api/registry/token',{packageId:'pro-sdk'},{status:404});
  await other('/api/commerce/trial',{plan:'pro-individual'},{status:200});
  const {data:order}=await other('/api/commerce/order',{plan:'pro-individual'},{status:200});
  await admin('/api/admin/order',{orderId:order.id,status:'approved'},{status:200});
  await other('/api/registry/token',{packageId:'pro-sdk'},{status:404});

  const {data:grant}=await admin('/api/admin/issue',{kind:'individual',subjectId:actor.id,seats:1,expiresAt:Math.floor(now/1000)+3600},{status:200});
  await other('/api/license/challenge',{operation:'activate',licenseId:grant.id,installationId:'other-host'},{status:404});
  const claim={licenseId:grant.id,installationId:'app-installation-07'};
  const {data:{nonce}}=await owner('/api/license/challenge',{...claim,operation:'activate'},{status:200});
  const {data:bundle}=await owner('/api/license/activate',{...claim,nonce},{status:200});
  await owner('/api/license/activate',{...claim,nonce},{status:409});
  const {data:{keys}}=await owner('/api/license/pins',undefined,{status:200});
  const pins=await Promise.all(keys.map(async ({id,purposes,jwk})=>({
    id,purposes,key:await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
  })));
  const gate=createGravityLicensing({audience:'gravity.studio',individualId:actor.id,installationId:claim.installationId,keys:pins,now:()=>Math.floor(now/1000)});
  assert.equal((await gate.activate(bundle)).accepted,true);
  assert.equal(gate.status().active,true);

  const {data:{token}}=await owner('/api/registry/token',{packageId:'pro-sdk'},{status:200});
  await other('/api/registry/download',{token},{status:404});
  const {res,data:bytes}=await owner('/api/registry/download',{token},{status:200});
  assert.deepEqual([...bytes.subarray(0,2)],[0x1f,0x8b]);
  const {data:{keys:[assetKey]}}=await owner('/api/registry/pins',undefined,{status:200});
  const digest=res.headers.get('X-Gravity-Digest'), keyId=res.headers.get('X-Gravity-Key-Id');
  assert.equal(digest,createHash('sha256').update(bytes).digest('hex'));
  assert.equal(keyId,assetKey.id);
  const filename=res.headers.get('Content-Disposition').match(/filename="([^"]+)"/)[1];
  const message=Buffer.from(['gravity-registry-artifact:v1',keyId,'pro-sdk',filename,digest,bytes.length,''].join('\n'));
  assert.equal(verify(null,message,createPublicKey({key:assetKey.jwk,format:'jwk'}),Buffer.from(res.headers.get('X-Gravity-Signature'),'base64url')),true);
  await owner('/api/registry/download',{token},{status:404});

  const {data:{token:oldTicket}}=await owner('/api/registry/token',{packageId:'pro-sdk'},{status:200});
  await admin('/api/admin/product',{id:actor.id,packageId:'pro-sdk',allowed:false},{status:200});
  await owner('/api/registry/download',{token:oldTicket},{status:404});
  await admin('/api/admin/product',{id:actor.id,packageId:'pro-sdk',allowed:true},{status:200});
  await admin('/api/admin/revoke',{licenseId:grant.id},{status:200});
  const {data:{revocation}}=await owner('/api/license/revocation',undefined,{status:200});
  await gate.applyRevocation(revocation);
  assert.equal(gate.status().reason,'revoked');
  await owner('/api/registry/token',{packageId:'pro-sdk'},{status:404});
  const own=await owner('/api/account',undefined,{status:200});
  assert.equal(own.data.licenses.length,1);
  assert.equal((await other('/api/account',undefined,{status:200})).data.licenses.length,0);
  assert.equal((await admin('/api/account',undefined,{status:200})).data.licenses.length,0);
});

test('HTTP authentication rate cap applies across pseudonyms',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'gf07-limit-'));
  const app=createRuntime(dir,{rateOptions:{auth:{limit:2}}});
  t.after(async()=>{await app.close();rmSync(dir,{recursive:true,force:true});});
  const c=client(await app.start(0));
  for(let i=0;i<2;i++)await c('/api/auth/login',{username:'unknown'+i,password:PASSWORD},{status:401});
  const blocked=await c('/api/auth/login',{username:'third',password:PASSWORD},{status:429});
  assert.equal(blocked.data.error,'rate_limited');
});

test('encrypted backup restores into quarantine, then retires pins and outstanding grants',async t=>{
  const parent=mkdtempSync(join(tmpdir(),'gf07-backup-'));const original=join(parent,'original'), recovered=join(parent,'recovered'), sealed=join(parent,'encrypted.backup');
  t.after(()=>rmSync(parent,{recursive:true,force:true}));
  const app=createRuntime(original);
  const actor=await app.accounts.bootstrap({username:'restoreadmin',password:PASSWORD});
  const user=await app.accounts.register({username:'subscriber',password:PASSWORD});
  app.registry.provision({packageId:'free-sdk',bytes:Buffer.from('backup-artifact')});
  const old=app.licensing.pins().map(p=>p.id);
  const grant=app.licensing.issue(actor,{kind:'individual',subjectId:user.actor.id,expiresAt:Math.floor(Date.now()/1000)+3600});
  assert.throws(()=>backupLocal(original,sealed,PASSWORD),/EEXIST/);
  await app.close();
  assert.ok(backupLocal(original,sealed,PASSWORD).files>=6);
  assert.equal(readFileSync(sealed).includes('subscriber'),false);
  assert.throws(()=>restoreLocal(sealed,recovered,'incorrect backup password'),/authentication failed/);
  assert.throws(()=>restoreLocal(sealed,original,PASSWORD),/must not exist/);
  assert.equal(restoreLocal(sealed,recovered,PASSWORD).quarantined,true);
  assert.throws(()=>createRuntime(recovered),/quarantined/);
  await assert.rejects(recoverLocal(recovered,'not-confirmed'),/explicitly confirm/);
  await recoverLocal(recovered,'retire-old-local-instance');
  const next=createRuntime(recovered);
  try{
    assert.equal(next.accounts.authenticate(user.token),null);
    assert.ok(next.licensing.pins().every(p=>!old.includes(p.id)));
    assert.ok(next.licensing.adminList(actor).licenses.find(x=>x.id===grant.id).revokedAt);
    const current=(await next.accounts.login({username:'subscriber',password:PASSWORD})).actor;
    assert.equal(next.licensing.hasEntitlement(current),false);
    const pass=next.registry.issue(current,{packageId:'free-sdk'});
    assert.equal(next.registry.consume(current,pass).bytes.toString(),'backup-artifact');
  }finally{await next.close();}
});
