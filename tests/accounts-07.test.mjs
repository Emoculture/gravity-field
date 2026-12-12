import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac,randomBytes} from 'node:crypto';
import {createAccounts} from '../server/accounts.mjs';

const password='private and long passphrase';
const fixture=(extra={})=>{
  let t=1_800_000_000_000;
  const store={
    state:{audit:[]},
    mutate(action){
      const backup=structuredClone(this.state);
      try{return action();}catch(e){this.state=backup;throw e;}
    },
    audit(actor,action,subject){this.state.audit.push({actor:actor.id,action,subject});}
  };
  const secret=randomBytes(32),clock=()=>t;
  let accounts=createAccounts(store,{secret,now:clock,...extra});
  return {store,get accounts(){return accounts;}, now:clock, reset(){accounts=createAccounts(store,{secret,now:clock,...extra});},advance(ms){t+=ms;}};
};
function code(secret,time,offset=0){
  let bits=0,v=0;const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',out=[];
  for(const c of secret){
    v=(v<<5)|alphabet.indexOf(c);bits+=5;
    if(bits>=8){bits-=8;out.push((v>>>bits)&255);}
  }
  const msg=Buffer.alloc(8);msg.writeBigUInt64BE(BigInt(Math.floor(time/30_000)+offset));
  const result=createHmac('sha1',Buffer.from(out)).update(msg).digest(),at=result[19]&15;
  return String((result.readUInt32BE(at)&0x7fff_ffff)%1_000_000).padStart(6,'0');
}
const rejects=(p,expected)=>assert.rejects(p,e=>e.code===expected);
const throws=(p,expected)=>assert.throws(p,e=>e.code===expected);

test('account registration normalizes alias, bounds KDF input and assigns own opaque identity',async()=>{
  const f=fixture(),a=f.accounts;
  await rejects(a.register({username:'a',password}),'invalid_credentials_format');
  await rejects(a.register({username:'toolong',password:'ä'.repeat(150)}),'invalid_credentials_format');
  await rejects(a.register({username:'example',password:'short'}),'invalid_credentials_format');
  const example=await a.register({username:' EXAMPLE ',password,role:'admin'});
  assert.equal(example.actor.username,'example');assert.equal(example.actor.role,'user');
  assert.match(example.actor.id,/^[a-f0-9-]{36}$/);
  await rejects(a.register({username:'example',password}),'username_unavailable');
  const persisted=JSON.stringify(f.store.state);
  assert(!persisted.includes(password));assert(!persisted.includes(example.token));assert(persisted.includes(createHash('sha256').update(example.token).digest('hex')));
  await rejects(a.login({username:'nobody',password}),'invalid_credentials');
  await rejects(a.login({username:'example',password:'wrong value'}),'invalid_credentials');
});

test('server sessions survive restart; rotate invalidates old token without extending absolute TTL',async()=>{
  const f=fixture();let a=f.accounts;
  const {token,expiresAt,actor}=await a.register({username:'session',password});
  f.reset();a=f.accounts;
  assert.equal(a.authenticate(token).id,actor.id);
  assert.equal(Object.keys(a.authenticate(token)).includes('sessionKey'),false);
  f.advance(60_000);
  const rotated=a.rotateSession(token);
  assert.equal(a.authenticate(token),null);assert.equal(rotated.expiresAt,expiresAt);
  assert.equal(a.authenticate(rotated.token).id,actor.id);
  f.advance(expiresAt-f.now());assert.equal(a.authenticate(rotated.token),null);
  const fresh=await a.login({username:'session',password});
  a.logout(fresh.token);assert.equal(a.authenticate(fresh.token),null);
});

test('two factor stores no raw seeds or recovery codes; enrollment and login reject counter replay',async()=>{
  const f=fixture(),a=f.accounts;
  const session=await a.register({username:'otp-user',password});
  const old=await a.login({username:'otp-user',password});
  const actor=a.authenticate(session.token),enrollment=a.beginTotp(actor);
  assert.match(enrollment.uri,/^otpauth:\/\/totp\//);assert.equal(enrollment.secret.length,32);
  const otp=code(enrollment.secret,f.now());
  throws(()=>a.confirmTotp(actor,{otp:'notcode'}),'second_factor_invalid');
  const {recoveryCodes}=a.confirmTotp(actor,{otp});
  assert.equal(recoveryCodes.length,8);assert.equal(a.account(actor).twoFactor,true);assert.equal(a.authenticate(old.token),null);assert(a.authenticate(session.token));
  const json=JSON.stringify(f.store.state);
  assert(!json.includes(enrollment.secret));assert(!json.includes(recoveryCodes[0]));assert(!json.includes(recoveryCodes[0].replaceAll('-','')));
  await rejects(a.login({username:'otp-user',password}),'second_factor_required');
  await rejects(a.login({username:'otp-user',password,otp}),'second_factor_invalid');
  f.advance(30_000);
  while(code(enrollment.secret,f.now())===otp)f.advance(30_000);
  const newCode=code(enrollment.secret,f.now());
  await a.login({username:'otp-user',password,otp:newCode});
  await rejects(a.login({username:'otp-user',password,otp:newCode}),'second_factor_invalid');
  await a.login({username:'otp-user',password,recoveryCode:recoveryCodes[0]});
  await rejects(a.login({username:'otp-user',password,recoveryCode:recoveryCodes[0]}),'second_factor_invalid');
  await rejects(a.disableTotp(actor,{password,otp:newCode}),'second_factor_invalid');
  await a.disableTotp(actor,{password,recoveryCode:recoveryCodes[1]});
  assert.equal(a.account(actor).twoFactor,false);
});

test('TOTP cannot be confirmed after ten-minute enrollment timeout',async()=>{
  const f=fixture(),a=f.accounts;
  const {token}=await a.register({username:'timed-out',password});
  const actor=a.authenticate(token),enrollment=a.beginTotp(actor);
  f.advance(600_000);
  throws(()=>a.confirmTotp(actor,{otp:code(enrollment.secret,f.now())}),'two_factor_enrollment_required');
});

test('bootstrap, MFA-attested admin mutations, role split and session invalidation',async()=>{
  const f=fixture(),a=f.accounts;
  const owner=await a.bootstrap({username:'owner-admin',password});
  await rejects(a.bootstrap({username:'second-admin',password}),'bootstrap_closed');
  const member=await a.register({username:'ordinary',password});
  const session=await a.login({username:'owner-admin',password});
  const admin=a.authenticate(session.token);
  throws(()=>a.setRole(admin,member.actor.id,{role:'support'}),'two_factor_enrollment_required');
  const e=a.beginTotp(admin);a.confirmTotp(admin,{otp:code(e.secret,f.now())});
  throws(()=>a.listUsers({...member.actor,role:'admin'}),'not_allowed');
  a.setRole(admin,member.actor.id,{role:'support'});
  assert.equal(a.authenticate(member.token),null);
  const support=await a.login({username:'ordinary',password});
  assert.equal(a.listUsers(support.actor).length,2);
  throws(()=>a.setRole(support.actor,owner.id,{role:'user'}),'not_allowed');
  throws(()=>a.setDisabled(admin,owner.id,{disabled:true}),'cannot_change_self');
  assert.equal(a.userExists(member.actor.id),true);
  a.setDisabled(admin,member.actor.id,{disabled:true});
  assert.equal(a.userExists(member.actor.id),false);
  assert.equal(a.userExists('__proto__'),false);
  assert.equal(a.authenticate(support.token),null);
  await rejects(a.login({username:'ordinary',password}),'invalid_credentials');
  assert(!JSON.stringify(a.listUsers(admin)).includes('recoveryCodes'));
});

test('team lists are isolated; managers cannot promote peers; transfer retains exactly one owner',async()=>{
  const f=fixture(),a=f.accounts;
  const owner=(await a.register({username:'team-owner',password})).actor;
  const member=(await a.register({username:'team-member',password})).actor;
  const outsider=(await a.register({username:'outsider',password})).actor;
  const team=a.createTeam(owner,{name:'Gravity test team'});
  assert.equal(a.teamExists(team.id),true);assert.equal(a.teamExists('__proto__'),false);
  assert.equal(team.role,'owner');assert.equal(a.listTeams(outsider).length,0);
  throws(()=>a.team(outsider,team.id),'team_not_found');
  assert.equal(a.hasTeamPermission(outsider,team.id),false);
  a.addMember(owner,team.id,{username:member.username,role:'manager'});
  assert.equal(a.hasTeamPermission(member,team.id,['owner','manager']),true);
  throws(()=>a.addMember(member,team.id,{username:outsider.username,role:'manager'}),'not_allowed');
  throws(()=>a.removeMember(member,team.id,owner.id),'transfer_team_first');
  a.addMember(member,team.id,{username:outsider.username});
  a.transferTeam(owner,team.id,{userId:member.id});
  assert.equal(a.team(member,team.id).members.filter(m=>m.role==='owner').map(m=>m.id).join(),member.id);
  assert.equal(a.removeMember(outsider,team.id,outsider.id),null);
  assert.equal(a.listTeams(outsider).length,0);
});

test('detach and disable hooks are synchronous and roll back coordinated state on failure',async()=>{
  let block=true,detached,disabled;
  const f=fixture({
    onDetach:(actor,input)=>{
      detached={actor,input};
      if(block)throw Error('issuer offline');
    },
    onDisable:(actor,input)=>{disabled={actor,input};if(block)throw Error('issuer offline');}
  }),a=f.accounts;
  const adminUser=await a.bootstrap({username:'coordinator',password});
  const adminSession=await a.login({username:'coordinator',password});
  const admin=a.authenticate(adminSession.token);
  const e=a.beginTotp(admin);a.confirmTotp(admin,{otp:code(e.secret,f.now())});
  const joined=await a.register({username:'coordinated-user',password});
  const team=a.createTeam(admin,{name:'Coordinated team'});
  a.addMember(admin,team.id,{username:joined.actor.username});
  assert.throws(()=>a.removeMember(admin,team.id,joined.actor.id),/issuer offline/);
  assert(a.hasTeamPermission(joined.actor,team.id));
  assert.throws(()=>a.setDisabled(admin,joined.actor.id,{disabled:true}),/issuer offline/);
  assert(a.authenticate(joined.token));
  block=false;
  a.removeMember(admin,team.id,joined.actor.id);
  assert(!a.hasTeamPermission(joined.actor,team.id));
  assert.equal(detached.actor.id,adminUser.id);
  assert.deepEqual(detached.input,{teamId:team.id,accountId:joined.actor.id});
  a.setDisabled(admin,joined.actor.id,{disabled:true});
  assert.equal(disabled.actor.id,adminUser.id);
  assert.deepEqual(disabled.input,{accountId:joined.actor.id});
  assert.equal(a.authenticate(joined.token),null);
});
