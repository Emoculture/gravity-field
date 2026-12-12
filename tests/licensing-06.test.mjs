import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {createGravityLicensing} from '../packages/licensing/index.js';

const alg={name:'ECDSA',namedCurve:'P-256'};
const signing={name:'ECDSA',hash:'SHA-256'};
const {subtle}=webcrypto;
const authority=await subtle.generateKey(alg,false,['sign','verify']);
const revoker=await subtle.generateKey(alg,false,['sign','verify']);
const foreign=await subtle.generateKey(alg,false,['sign','verify']);
const start=500000;
const day=86400;
const licenseClaims={v:2,aud:'gravity.studio',kind:'individual',sub:'dev-50',id:'lic-123',
  installation:'dev-x64-42',iat:start-5,exp:start+day,plan:'pro',minRevocationSerial:10};
const revocationClaims={v:2,aud:'gravity.studio',serial:10,iat:start-10,exp:start+120,
  revoked:[]};
async function issue(kind,claims,{kid=kind==='license'?'issuer':'revoke',key=kind==='license'?authority.privateKey:revoker.privateKey}={}){
  const body=Buffer.from(JSON.stringify(claims)).toString('base64url');
  const bytes=Buffer.from('gravity-field:v2:'+kind+':'+kid+'.'+body);
  const sig=await subtle.sign(signing,key,bytes);
  return [kid,body,Buffer.from(sig).toString('base64url')].join('.');
}
const license=(patch, options)=>issue('license',{...licenseClaims,...patch},options);
const revocation=(patch, options)=>issue('revocation',{...revocationClaims,...patch},options);
function setup(overrides={}){
  let now=start;
  return {advance:t=>now=t, service:createGravityLicensing({
    audience:'gravity.studio',individualId:'dev-50',teamId:'team-40',installationId:'dev-x64-42',
    keys:[{id:'issuer',key:authority.publicKey,purposes:['license']},
      {id:'revoke',key:revoker.publicKey,purposes:['revocation']}],
    crypto:webcrypto,now:()=>now,...overrides
  })};
}
async function activate(service, l, r){return service.activate({license:l??await license(),revocation:r??await revocation()});}
function storage(){
  let record=null;
  return {read:async()=>structuredClone(record),write:async data=>{record=structuredClone(data);}};
}
test('license v2: no configured keys, malformed options and implicit storage',async()=>{
  const service=createGravityLicensing();
  assert.equal(service.status().reason,'not-configured');
  assert.equal((await activate(service)).accepted,false);
  assert.throws(()=>setup({keys:[{id:'a',key:authority.privateKey}]}));
  assert.throws(()=>setup({keys:[{id:'a',key:authority.publicKey},{id:'a',key:revoker.publicKey}]}));
  assert.throws(()=>setup({storage:{}}));
  assert.equal((await setup().service.activate(null)).reason,'invalid-license');
});
test('license v2: offline individual and team; installation and subject not transferable',async()=>{
  const {service}=setup();
  let result=await activate(service);
  assert.deepEqual(result.status,{active:true,reason:'active',kind:'individual',
    expiresAt:licenseClaims.exp,revocationExpiresAt:revocationClaims.exp});
  result=await activate(service,await license({kind:'team',sub:'team-40',id:'lic-321'}));
  assert.equal(result.status.kind,'team');
  for(const claim of [{kind:'team',sub:'dev-50'},{sub:'someone'},{installation:'other'},{plan:'free'},
    {aud:'other'},{v:1},{kind:'group'}])
    assert.equal((await activate(service,await license(claim))).reason,'invalid-license');
  assert.equal(service.status().kind,'team','rejected tokens do not replace a valid plan');
});
test('license v2: tampering, foreign key, wrong role, malformed/oversize tokens',async()=>{
  const {service}=setup();
  const token=await license();
  const tamper=token.split('.'); tamper[1]=Buffer.from(JSON.stringify({...licenseClaims,id:'other'})).toString('base64url');
  const unknown=await license({},{kid:'other'});
  const foreignSigned=await license({},{key:foreign.privateKey});
  const wrongRole=await license({},{kid:'revoke',key:revoker.privateKey});
  for(const l of [unknown,foreignSigned,wrongRole,'a.'.repeat(4100),token+'.extra',tamper.join('.'),token+'='])
    assert.equal((await activate(service,l)).reason,'invalid-license');
  assert.equal((await activate(service,token,await revocation({aud:'other'}))).reason,'invalid-revocation');
  assert.equal((await activate(service,token,await revocation({revoked:['repeat','repeat']}))).reason,'invalid-revocation');
  assert.equal((await activate(service,token,await revocation({exp:start+8*day}))).reason,'invalid-revocation');
  assert.equal((await activate(service,token,'z'.repeat(131073))).reason,'invalid-revocation');
});
test('license v2: expiry, future issue, serial requirement, stale and conflicting snapshots',async()=>{
  const {service,advance}=setup();
  assert.equal((await activate(service,await license({exp:start}))).reason,'license-expired');
  assert.equal((await activate(service,await license({iat:start+2}))).reason,'license-not-yet-valid');
  assert.equal((await activate(service,await license({exp:start+31*day}))).reason,'invalid-license');
  assert.equal((await activate(service,await license({minRevocationSerial:11}))).reason,'revocation-required');
  assert.equal((await activate(service,undefined,await revocation({iat:start+1}))).reason,'revocation-not-yet-valid');
  assert.equal((await activate(service)).status.active,true);
  assert.equal((await service.applyRevocation(await revocation({exp:start+200}))).reason,'conflicting-revocation');
  assert.equal((await service.applyRevocation(await revocation({serial:9}))).reason,'stale-revocation');
  advance(start+120);
  assert.equal(service.status().reason,'revocation-expired');
  advance(start+day);
  assert.equal(service.status().reason,'license-expired');
  advance(start);
  assert.equal(service.status().reason,'clock-rollback');
});
test('license v2: revocation snapshots are monotonic, including observed rejected activations',async()=>{
  const {service}=setup();
  await activate(service);
  const newer=await revocation({serial:11,revoked:['lic-123']});
  assert.equal((await activate(service,undefined,newer)).reason,'revoked');
  assert.equal(service.status().active,false);
  assert.equal((await activate(service)).reason,'stale-revocation');
  assert.equal((await service.clear()).status.reason,'no-license');
  assert.equal((await service.applyRevocation(await revocation())).reason,'stale-revocation');
});
test('license v2: default memory only, explicit secured adapter restore and clear',async()=>{
  const adapter=storage();
  const one=setup({storage:adapter}).service;
  assert.equal((await activate(one)).reason,'restore-required');
  await one.restore();
  assert.equal((await activate(one)).status.active,true);
  assert.equal(setup().service.status().active,false);
  const two=setup({storage:adapter}).service;
  assert.equal((await two.restore()).status.active,true);
  await two.applyRevocation(await revocation({serial:20,revoked:['lic-123']}));
  const three=setup({storage:adapter}).service;
  assert.equal((await three.restore()).status.reason,'revoked');
  await three.clear();
  const four=setup({storage:adapter}).service;
  assert.equal((await four.restore()).status.reason,'no-license');
  assert.equal((await four.applyRevocation(await revocation())).reason,'stale-revocation');
});
test('license v2: concurrent imports serialize and corruption/storage failures fail closed',async()=>{
  const adapter=storage();
  let fail=false;
  const bound={...adapter,write:async record=>{if(fail)throw Error('offline');return adapter.write(record);}};
  const {service}=setup({storage:bound});
  await service.restore();
  const l=await license(), r=await revocation(), next=await revocation({serial:20,revoked:['lic-123']});
  const changes=await Promise.all([service.activate({license:l,revocation:r}),service.applyRevocation(next),
    service.activate({license:l,revocation:r})]);
  assert.deepEqual(changes.map(r=>r.reason),['active','revoked','stale-revocation']);
  fail=true;
  const f=await service.applyRevocation(await revocation({serial:21}));
  assert.equal(f.reason,'storage-error');
  assert.equal(service.status().active,false);
  const record=await adapter.read();
  await adapter.write({...record,floor:0});
  assert.equal((await setup({storage:adapter}).service.restore()).reason,'invalid-storage');
  assert.equal((await setup({storage:{...adapter,read:async()=>{throw Error('offline');}}}).service.restore()).reason,'storage-error');
});
