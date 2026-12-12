import test from 'node:test';
import assert from 'node:assert/strict';
import {createGravityEntitlements,GRAVITY_FEATURES} from './gravity-entitlements.js';

async function fixture(){
  const {publicKey,privateKey}=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
  const access=createGravityEntitlements({subject:'user',audience:'editor',publicKey});
  const t=Math.floor(Date.now()/1000);
  async function issue(overrides={}){
    const payload={v:1,plan:'pro',sub:'user',aud:'editor',iat:t-1,exp:t+600,...overrides};
    const part=Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,Buffer.from('gravity-field:v1.'+part));
    return part+'.'+Buffer.from(signature).toString('base64url');
  }
  return {access,issue,t};
}

test('entitlements are opt-in: no default Pro, import or preview escalation',async()=>{
  const policy=createGravityEntitlements();
  assert.equal(policy.tier,'free');
  assert.equal(await policy.verify('anything'),false);
  policy.setPreview(true);
  assert.equal(policy.tier,'preview');
  for(const [id,level] of Object.entries(GRAVITY_FEATURES)){
    assert.equal(policy.can(id),level==='free');assert.equal(policy.allowsPreview(id),true);
  }
  for(const id of ['constructor','__proto__','random',{},null]){
    assert.equal(policy.can(id),false);assert.equal(policy.allowsPreview(id),false);
  }
  policy.clear();assert.equal(policy.tier,'free');assert.equal(policy.allowsPreview('audio'),false);
});

test('pinned claims require exact audience, user, plan, signature and valid times',async()=>{
  const {access,issue,t}=await fixture(),other=await fixture();
  const valid=await issue();
  assert.equal(await access.verify(valid),true);assert.equal(access.tier,'pro');
  assert.equal(access.can('advancedLight'),true);assert.equal(access.can('unknown'),false);
  for(const token of [await other.issue(),valid+'=',valid+'.third','x'.repeat(5000),valid.slice(1),
    ...await Promise.all([{exp:t-1},{iat:t+100},{exp:null},{exp:String(t+999)},{sub:'other'},
      {aud:'elsewhere'},{plan:'trial'},{v:2}].map(issue))]){
    assert.equal(await access.verify(token),false);
    assert.equal(access.tier,'free');assert.equal(access.can('fusion'),false);
  }
});

test('expiration and logout invalidate both live and in-flight verification',async t=>{
  const {access,issue,t:now}=await fixture();
  const valid=await issue();
  const pending=access.verify(valid);access.clear();
  assert.equal(await pending,false);
  assert.equal(await access.verify(valid),true);
  t.mock.method(Date,'now',()=>1000*(now+600));
  assert.equal(access.can('audio'),false);assert.equal(access.tier,'free');
});
