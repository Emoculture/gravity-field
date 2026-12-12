import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPublicKey,verify} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,statSync,writeFileSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createRegistry} from '../server/registry.mjs';
import {createCommerce} from '../server/commerce.mjs';

const isaac={id:'u1',role:'user'}, mia={id:'u2',role:'user'}, admin={id:'root',role:'admin'};
const DENIED={code:'download_unavailable',status:404};
const PRO_UNAVAILABLE={code:'package_unavailable',status:404};
const bytes=Buffer.from('local test package; no commercial code');
const store=()=>{
  const s={state:{audit:[]},mutate(fn){
    const before=structuredClone(s.state);try{return fn();}catch(e){s.state=before;throw e;}
  },audit(actor,action,subject){s.state.audit.push({actor:actor.id,action,subject});}};
  return s;
};

function sandbox(t){
  const dir=mkdtempSync(join(tmpdir(),'gravity07-registry-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const state=store(), entitlements=new Set();
  let time=30;
  const now=()=>time;
  const directory=join(dir,'private-packages'),keyDir=join(dir,'server-keys');
  const settings={directory,keyDir,hasEntitlement:(actor,product)=>product==='pro'&&entitlements.has(actor.id),now};
  const svc=createRegistry(state,settings);
  const pro=svc.provision({packageId:'pro-sdk',bytes});
  svc.provision({packageId:'free-sdk',bytes:Buffer.from('MIT-enabled reviewed local fixture')});
  return {svc,pro,entitlements,state,settings,directory,keyDir,tick(n){time+=n;}};
}

test('registry issues one-use scoped ticket with server-only signing and independent verification',t=>{
  const {svc,entitlements,state,keyDir,settings}=sandbox(t);
  entitlements.add(isaac.id);
  const {token}=svc.issue(isaac,{packageId:'pro-sdk'});
  assert(!JSON.stringify(state.state).includes(token));
  assert.throws(()=>svc.consume(mia,{token}),DENIED);
  const restarted=createRegistry(state,settings);
  const got=restarted.consume(isaac,{token});
  assert.deepEqual(got.bytes,bytes);
  assert.throws(()=>restarted.consume(isaac,{token}),DENIED);
  const pin=restarted.pins()[0];
  const msg=Buffer.from(['gravity-registry-artifact:v1',got.keyId,got.packageId,got.filename,got.digest,String(bytes.length),''].join('\n'));
  assert(verify(null,msg,createPublicKey({key:pin.jwk,format:'jwk'}),Buffer.from(got.signature,'base64url')));
  assert(!('d' in pin.jwk));
  if(process.platform!=='win32')assert.equal(statSync(join(keyDir,'registry-ed25519.pem')).mode&0o777,0o600);
  assert.match(readFileSync(join(keyDir,'registry-ed25519.pem'),'ascii'),/BEGIN PRIVATE KEY/);
});

test('registry handles access loss, wrong package id, expiration and package replacement',t=>{
  const {svc,entitlements,tick}=sandbox(t);
  assert.deepEqual(svc.list(mia).map(x=>x.id),['free-sdk']);
  assert.throws(()=>svc.issue(mia,{packageId:'pro-sdk'}),PRO_UNAVAILABLE);
  assert.throws(()=>svc.issue(mia,{packageId:'../server'}),PRO_UNAVAILABLE);
  assert.throws(()=>svc.issue(mia,{packageId:'__proto__'}),PRO_UNAVAILABLE);
  entitlements.add(isaac.id);
  const {token}=svc.issue(isaac,{packageId:'pro-sdk'});
  entitlements.delete(isaac.id);
  assert.throws(()=>svc.consume(isaac,{token}),DENIED);
  entitlements.add(isaac.id);
  assert.throws(()=>svc.consume(isaac,{token}),DENIED);
  const expired=svc.issue(isaac,{packageId:'pro-sdk'});
  tick(90);
  assert.throws(()=>svc.consume(isaac,{token:expired.token}),DENIED);
  const replaced=svc.issue(isaac,{packageId:'pro-sdk'});
  svc.provision({packageId:'pro-sdk',bytes:Buffer.from('updated package')});
  assert.throws(()=>svc.consume(isaac,{token:replaced.token}),DENIED);
  const free=svc.issue(mia,{packageId:'free-sdk'});
  assert.equal(svc.consume(mia,{token:free.token}).packageId,'free-sdk');
});

test('registry refuses corrupt artifact or metadata, consumes ticket and records no successful delivery',t=>{
  const {svc,pro,directory,entitlements,state}=sandbox(t);
  entitlements.add(isaac.id);
  const {token}=svc.issue(isaac,{packageId:'pro-sdk'});
  writeFileSync(join(directory,pro.digest+'.archive'),Buffer.alloc(bytes.length));
  assert.throws(()=>svc.consume(isaac,{token}),{status:503,code:'artifact_unavailable'});
  assert.throws(()=>svc.consume(isaac,{token}),DENIED);
  assert(!state.state.audit.some(a=>a.action==='registry.artifact_served'));
  if(process.platform!=='win32'){
    const file=join(directory,pro.digest+'.archive'),target=join(directory,'elsewhere');
    rmSync(file);writeFileSync(target,bytes);symlinkSync(target,file);
    assert.throws(()=>svc.consume(isaac,{token:svc.issue(isaac,{packageId:'pro-sdk'}).token}),{status:503});
  }
});

test('registry bounds active tickets and rejects signature changes over authentic bytes',t=>{
  const {svc,state,entitlements}=sandbox(t);
  entitlements.add(isaac.id);
  const first=svc.issue(isaac,{packageId:'pro-sdk'});
  for(let n=1;n<12;n++)svc.issue(isaac,{packageId:'pro-sdk'});
  assert.throws(()=>svc.issue(isaac,{packageId:'pro-sdk'}),{status:429,code:'download_limit'});
  state.state.registry.packages['pro-sdk'].signature='0'.repeat(86);
  assert.throws(()=>svc.consume(isaac,{token:first.token}),{status:503});
});

test('sandbox orders, trial and subscriptions never grant Pro; histories and settlement are isolated',()=>{
  let now=40;
  const s=store(), app=createCommerce(s,{now:()=>now});
  assert.equal(app.catalog().pricesConfigured,false);
  assert.deepEqual(app.catalog().plans.map(p=>p.id),['free','pro-individual','pro-team']);
  const trial=app.startTrial(isaac,{plan:'pro-individual'});
  assert.equal(trial.accessGranted,false);
  assert.throws(()=>app.startTrial(isaac,{plan:'pro-team'}),{code:'trial_already_used'});
  assert.throws(()=>app.createOrder(isaac,{plan:'free'}),{code:'invalid_plan'});
  const order=app.createOrder(isaac,{plan:'pro-team'});
  assert.throws(()=>app.createOrder(isaac,{plan:'pro-team'}),{code:'order_already_pending'});
  assert.throws(()=>app.settleSandbox(isaac,{orderId:order.id,status:'approved'}),{status:403});
  assert.deepEqual(app.list(mia).orders,[]);
  assert.equal(app.list(mia).trial,null);
  assert.equal(app.list(isaac).orders[0].status,'pending');
  const paid=app.settleSandbox(admin,{orderId:order.id,status:'approved'});
  const repeat=app.settleSandbox(admin,{orderId:order.id,status:'approved'});
  assert.deepEqual(paid,repeat);
  assert.throws(()=>app.settleSandbox(admin,{orderId:order.id,status:'declined'}),{status:409});
  assert.equal(app.list(isaac).subscriptions.length,1);
  assert.equal(app.list(isaac).subscriptions[0].accessGranted,false);
  assert.equal(app.hasProduct(isaac,'pro'),false);
  assert.equal(app.hasProduct(isaac,'free'),true);
  assert.throws(()=>app.cancelSubscription(mia,{subscriptionId:paid.subscriptionId}),{status:404});
  now+=7*86400;
  assert.equal(app.list(isaac).trial.active,false);
  assert.equal(app.cancelSubscription(isaac,{subscriptionId:paid.subscriptionId}).cancelledAt,now);
});

test('local provisioning packs audited editions separately and verifies each archive member byte-for-byte',async t=>{
  const {provisionEditions,verifyEditionTar}=await import('../server/registry-provision.mjs');
  const {planEdition}=await import('../scripts/open-core-build.mjs');
  const {createHash}=await import('node:crypto');
  const {gunzipSync,gzipSync}=await import('node:zlib');
  const {svc,entitlements}=sandbox(t);
  entitlements.add(isaac.id);
  const files=await provisionEditions(svc);
  assert.deepEqual(files.map(a=>a.id),['free-sdk','pro-sdk']);
  const free=svc.consume(mia,{token:svc.issue(mia,{packageId:'free-sdk'}).token});
  const pro=svc.consume(isaac,{token:svc.issue(isaac,{packageId:'pro-sdk'}).token});
  const hashes=async edition=>Object.fromEntries([...(await planEdition(edition))].map(([name,value])=>[name,createHash('sha256').update(value).digest('hex')]));
  const approved=await hashes('free');
  assert.equal(verifyEditionTar(free.bytes,approved),59);
  assert.equal(verifyEditionTar(pro.bytes,await hashes('pro')),126);
  assert.throws(()=>verifyEditionTar(pro.bytes,approved),/Unexpected packaged/);
  const expanded=gunzipSync(free.bytes);
  expanded[512]^=1;
  assert.throws(()=>verifyEditionTar(gzipSync(expanded),approved),/Unexpected packaged/);
});
