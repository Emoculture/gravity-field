import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {mkdtempSync, readFileSync, readdirSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLicensing} from '../server/licensing.mjs';
import {openStore} from '../server/storage.mjs';
import {createGravityLicensing} from '../packages/licensing/index.js';

const admin={id:'admin-test',role:'admin'};
const licensor={id:'license-operator',role:'licensor'};
const alice={id:'actor-alice',role:'user'};
const bob={id:'actor-bob',role:'user'};
const DAY=86400;
const match=(fn,status,code)=>assert.throws(fn,e=>e?.status===status&&e?.code===code);
function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'gf-issuer-')), keyDir=join(root,'keys');
  let epoch=1_800_000_000;
  const now=()=>epoch, team='test-team';
  const members=new Map([[team,new Set([alice.id,bob.id])]]);
  const opts={keyDir,now,isTeamMember:(a,id)=>members.get(id)?.has(a.id)===true};
  let store=openStore(root), service=createLicensing(store,opts);
  t.after(()=>{store.close();rmSync(root,{recursive:true,force:true});});
  return {
    team,members,now,root,keyDir,get service(){return service;},get store(){return store;},
    advance(seconds){epoch+=seconds;}, reopen(){store.close();store=openStore(root);service=createLicensing(store,opts);}
  };
}
function issue(f,extra={}) {
  return f.service.issue(licensor,{kind:'individual',subjectId:alice.id,expiresAt:f.now()+60*DAY,...extra});
}
function pair(f,actor,L,installationId,operation='activate') {
  return {licenseId:L.id,installationId,...f.service.challenge(actor,{operation,licenseId:L.id,installationId})};
}
async function verifier(f,actor,installationId,teamId,existingPins) {
  const pins=existingPins??f.service.pins();
  const keys=await Promise.all(pins.map(async ({id,purposes,jwk})=>({
    id,purposes,key:await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
  })));
  return createGravityLicensing({audience:'gravity.studio',individualId:actor.id,teamId,installationId,keys,now:f.now});
}
const payload=token=>JSON.parse(Buffer.from(token.split('.')[1],'base64url'));
test('issuer signs valid offline grants for installed devices, time bounds and distinct signer purposes',async t=>{
  const f=fixture(t), L=issue(f), device='installation-a';
  const grant=f.service.activate(alice,pair(f,alice,L,device));
  const v=await verifier(f,alice,device);
  assert.equal((await v.activate(grant)).status.active,true);
  assert.equal(payload(grant.license).exp,f.now()+30*DAY);
  assert.equal(payload(grant.revocation).exp,f.now()+7*DAY);
  const old=payload(grant.revocation);
  f.advance(60);
  assert.deepEqual(payload(f.service.revocation(alice).revocation),old);
  f.advance(7*DAY);
  assert.equal(v.status().reason,'revocation-expired');
  assert.equal((await v.applyRevocation(f.service.revocation(alice).revocation)).status.active,true);
  assert.equal(f.service.adminList(admin).licenses[0].id,L.id);
});
test('activation challenge is single-use, short-lived, and bound to account, installation and operation',t=>{
  const f=fixture(t), L=issue(f), signedRequest=pair(f,alice,L,'a');
  match(()=>f.service.activate(bob,signedRequest),404,'license-not-found');
  match(()=>f.service.activate(alice,{...signedRequest,installationId:'b'}),409,'challenge-invalid');
  f.service.activate(alice,signedRequest);
  match(()=>f.service.activate(alice,signedRequest),409,'challenge-invalid');
  const removal=pair(f,alice,L,'a','deactivate');
  match(()=>f.service.activate(alice,removal),409,'challenge-invalid');
  f.advance(121);
  match(()=>f.service.deactivate(alice,removal),409,'challenge-invalid');
  const fresh=f.service.deactivate(alice,pair(f,alice,L,'a','deactivate'));
  assert.deepEqual(payload(fresh.revocation).revoked,[fresh.activation.id]);
  assert.equal(f.service.list(alice).activations.length,1);
});
test('individual device and team member limits are atomic and inactive members are removed safely',async t=>{
  const f=fixture(t), L=issue(f,{seats:1});
  f.service.activate(alice,pair(f,alice,L,'one'));
  match(()=>f.service.activate(alice,pair(f,alice,L,'two')),409,'seat-limit');
  f.service.deactivate(alice,pair(f,alice,L,'one','deactivate'));
  assert.ok(f.service.activate(alice,pair(f,alice,L,'two')).license);

  const T=issue(f,{kind:'team',subjectId:f.team,seats:1});
  const v=await verifier(f,alice,'team-device',f.team);
  assert.ok((await v.activate(f.service.activate(alice,pair(f,alice,T,'team-device')))).status.active);
  match(()=>f.service.activate(bob,pair(f,bob,T,'my-device')),409,'seat-limit');
  match(()=>f.service.revokeDetachedTeamMember(bob,{teamId:f.team,accountId:alice.id}),409,'team-member-still-active');
  f.members.get(f.team).delete(alice.id);
  assert.equal(f.service.revokeDetachedTeamMember(bob,{teamId:f.team,accountId:alice.id}).revoked,1);
  assert.equal((await v.applyRevocation(f.service.revocation(alice).revocation)).status.reason,'revoked');
  assert.ok(f.service.activate(bob,pair(f,bob,T,'my-device')).license);
});
test('issuing requires operator authority, reissue revokes prior activations and subjects cannot see each other',async t=>{
  const f=fixture(t);
  match(()=>f.service.issue(alice,{kind:'individual',subjectId:bob.id,expiresAt:f.now()+DAY}),403,'licensing-forbidden');
  match(()=>f.service.rotate(licensor,{purpose:'license'}),403,'licensing-forbidden');
  const L=issue(f),v=await verifier(f,alice,'signed-installation');
  assert.equal((await v.activate(f.service.activate(alice,pair(f,alice,L,'signed-installation')))).status.active,true);
  assert.deepEqual(f.service.list(bob),{licenses:[],activations:[]});
  assert.equal(f.service.hasEntitlement(bob),false);
  const newLicense=f.service.reissue(licensor,{licenseId:L.id,expiresAt:f.now()+DAY});
  assert.equal(newLicense.replacementFor,L.id);
  assert.equal((await v.applyRevocation(f.service.revocation(alice).revocation)).status.reason,'revoked');
  assert.ok((await v.activate(f.service.activate(alice,pair(f,alice,newLicense,'signed-installation')))).status.active);
  f.service.revoke(licensor,{licenseId:newLicense.id});
  assert.equal(f.service.hasEntitlement(alice),false);
  assert.equal((await v.applyRevocation(f.service.revocation(alice).revocation)).status.active,false);
});
test('key rotation and restart preserve history, and only public JWKs cross the API boundary',async t=>{
  const f=fixture(t), L=issue(f), device='device';
  const grant=f.service.activate(alice,pair(f,alice,L,device));
  const oldKeys=f.service.pins();
  assert.equal(oldKeys.every(x=>x.jwk.crv==='P-256'&&!('d'in x.jwk)),true);
  const newKey=f.service.rotate(admin,{purpose:'license'});
  f.reopen();
  const updated=f.service.activate(alice,pair(f,alice,L,device));
  assert.equal(updated.license.split('.')[0],newKey.id);
  assert.notEqual(updated.license.split('.')[0],grant.license.split('.')[0]);
  const v=await verifier(f,alice,device);
  assert.equal((await v.activate(grant)).accepted,true);
  assert.equal((await v.activate(updated)).accepted,true);
  const newRevocation=f.service.rotate(admin,{purpose:'revocation'});
  const rec=f.service.revocation(alice);
  assert.equal(rec.revocation.split('.')[0],newRevocation.id);
  assert.ok(payload(rec.revocation).serial>payload(grant.revocation).serial);
  const revokedKey=oldKeys.find(p=>p.purposes.includes('license'));
  assert.equal(f.service.disableRetiredPin(admin,{keyId:revokedKey.id}).disabled,true);
  assert.ok(!f.service.pins().some(p=>p.id===revokedKey.id));
  const ledger=readFileSync(join(f.root,'state.json'),'utf8');
  assert.ok(!ledger.includes(updated.license)&&!ledger.includes(rec.revocation));
  if(process.platform!=='win32')for(const path of readdirSync(f.keyDir))assert.equal(statSync(join(f.keyDir,path)).mode&0o077,0);
});
test('expired licenses and backwards server time do not authorize a new offline grant',t=>{
  const f=fixture(t), L=issue(f,{expiresAt:f.now()+DAY});
  f.service.activate(alice,pair(f,alice,L,'short-life'));
  f.advance(-1);
  match(()=>f.service.hasEntitlement(alice),503,'clock-rollback');
  f.advance(DAY+1);
  assert.equal(f.service.hasEntitlement(alice),false);
  match(()=>pair(f,alice,L,'new'),403,'license-unavailable');
});
test('account coordinator hooks are atomic with revocation and cannot mutate outside an active transaction',async t=>{
  const f=fixture(t), L=issue(f), T=issue(f,{kind:'team',subjectId:f.team,seats:1});
  const personal=f.service.activate(alice,pair(f,alice,L,'local-installation'));
  const joint=f.service.activate(alice,pair(f,alice,T,'team-installation'));
  const pending=pair(f,alice,L,'another-device');
  assert.throws(()=>f.service.disableAccountInTransaction(admin,{accountId:alice.id}),/must be part of a transaction/);
  assert.throws(()=>f.store.mutate(()=>{
    f.service.disableAccountInTransaction(admin,{accountId:alice.id});throw Error('test rollback');
  }),/test rollback/);
  assert.equal(f.service.adminList(admin).activations.every(a=>a.revokedAt===null),true);
  assert.equal(f.store.mutate(()=>f.service.disableAccountInTransaction(admin,{accountId:alice.id})).revoked,2);
  assert.deepEqual(payload(f.service.revocation(alice).revocation).revoked, [personal.activation.id,joint.activation.id].sort());
  match(()=>f.service.activate(alice,pending),409,'challenge-invalid');
  f.members.get(f.team).delete(bob.id);
  assert.equal(f.store.mutate(()=>f.service.detachInTransaction(bob,{teamId:f.team,accountId:bob.id})).revoked,0);
});
