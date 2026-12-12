import {createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';

const kdf=promisify(scrypt);
const KDF={N:1<<16,r:8,p:1,maxmem:80*1024*1024};
const SESSION_MS=8*3600_000, TOTP_PENDING_MS=10*60_000, WINDOW_MS=30_000;
const USERS_LIMIT=2000, TEAM_LIMIT=2000, TEAM_MEMBERS_LIMIT=100, SESSION_LIMIT=12, KDF_LIMIT=2;
const ROLES=['user','support','licensor','admin'], TEAM_MEMBER_ROLES=['manager','member'];
const BASE32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const uuid=()=>randomUUID();
const has=(record,key)=>typeof key==='string'&&Object.hasOwn(record,key);
const sha=value=>createHash('sha256').update(value).digest('hex');
const encode=b=>b.toString('base64url');

export class AccountsError extends Error {
  constructor(status,code){super(code);this.name='AccountsError';this.status=status;this.code=code;}
}
const error=(status,code)=>{throw new AccountsError(status,code);};
function nameOf(value){
  if(typeof value!=='string'||value.length>40)return null;
  const name=value.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(name)?name:null;
}
function passwordOK(value,register=false){
  return typeof value==='string'&&value.length<=256&&Buffer.byteLength(value)<=256&&
    (!register||Array.from(value).length>=12);
}
function base32(input){
  let bits=0,value=0,out='';
  for(const byte of input){
    value=(value<<8)|byte;bits+=8;
    while(bits>=5){bits-=5;out+=BASE32[(value>>>bits)&31];}
  }
  if(bits)out+=BASE32[(value<<(5-bits))&31];
  return out;
}
function totp(seed,step){
  const counter=Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest=createHmac('sha1',seed).update(counter).digest();
  const i=digest.at(-1)&15;
  return String((digest.readUInt32BE(i)&0x7fff_ffff)%1_000_000).padStart(6,'0');
}
function publicUser(user){
  return {id:user.id,username:user.username,role:user.role,twoFactor:!!user.totp};
}

export function createAccounts(store,{now=Date.now,secret,onDetach,onDisable}={}){
  if(!(secret instanceof Uint8Array)||secret.byteLength!==32)throw new TypeError('Account encryption needs a 32-byte server secret');
  const encKey=createHmac('sha256',secret).update('gravity-field:accounts:aes-gcm:v1').digest();
  const recoveryKey=createHmac('sha256',secret).update('gravity-field:accounts:recovery:v1').digest();
  const empty=()=>({users:{},names:{},sessions:{},teams:{}});
  if(!store.state.accounts)store.mutate(()=>{store.state.accounts=empty();});
  const state=()=>store.state.accounts; // never retain this across a potential transaction rollback
  let kdfs=0;

  async function derive(password,salt){
    if(kdfs>=KDF_LIMIT)error(429,'authentication_busy');
    kdfs++;
    try{return await kdf(password,salt,64,KDF);}finally{kdfs--;}
  }
  async function passwordRecord(password){
    const salt=randomBytes(16);
    return {version:1,salt:encode(salt),hash:encode(await derive(password,salt))};
  }
  async function verify(password,credential){
    if(!passwordOK(password))return false;
    if(credential?.version!==1)credential=null;
    const salt=credential?Buffer.from(credential.salt,'base64url'):Buffer.alloc(16);
    const expected=credential?Buffer.from(credential.hash,'base64url'):Buffer.alloc(64);
    const actual=await derive(password,salt);
    return expected.length===actual.length&&timingSafeEqual(expected,actual)&&!!credential;
  }
  function seal(id,raw){
    const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encKey,nonce);
    cipher.setAAD(Buffer.from('gravity-field:totp:'+id));
    const bytes=Buffer.concat([cipher.update(raw),cipher.final()]);
    return {nonce:encode(nonce),data:encode(bytes),tag:encode(cipher.getAuthTag())};
  }
  function open(id,box){
    const decipher=createDecipheriv('aes-256-gcm',encKey,Buffer.from(box.nonce,'base64url'));
    decipher.setAAD(Buffer.from('gravity-field:totp:'+id));
    decipher.setAuthTag(Buffer.from(box.tag,'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(box.data,'base64url')),decipher.final()]);
  }
  function recoveryHash(id,value){
    return createHmac('sha256',recoveryKey).update(id+':'+value).digest('hex');
  }
  function passwordVersionMatches(a,b){return !!a&&!!b&&a.version===b.version&&a.hash===b.hash&&a.salt===b.salt;}

  function audit(actor,action,subject){store.audit(actor,action,subject);}
  // Both coordinated revocations run under the account write transaction;
  // a persistence or hook failure rolls back the initial account/team change.
  function notifyHook(fn,actor,input){
    if(fn?.(actor,input)?.then)throw new TypeError('Account security hooks must be synchronous');
  }
  function byId(id){
    const users=state().users;
    return has(users,id)?users[id]:null;
  }
  function userFor(actor){
    const user=byId(actor?.id);
    if(!user||user.disabled)error(401,'login_required');
    return user;
  }
  function authority(actor,roles,{requireTotp=false}={}){
    const user=userFor(actor);
    if(!roles.includes(user.role))error(403,'not_allowed');
    if(requireTotp&&!user.totp)error(403,'two_factor_enrollment_required');
    return user;
  }
  function findSession(token){
    if(typeof token!=='string'||!TOKEN.test(token))return null;
    const key=sha(token),record=state().sessions[key];
    const user=record&&byId(record.userId);
    if(!user||user.disabled||record.expiresAt<=now())return null;
    return {key,record,user};
  }
  function eraseSessions(id,except=null){
    for(const [key,value] of Object.entries(state().sessions))if(value.userId===id&&key!==except)delete state().sessions[key];
  }
  function mint(user,ttlUntil=now()+SESSION_MS){
    const t=now();
    for(const [key,value] of Object.entries(state().sessions))if(value.expiresAt<=t)delete state().sessions[key];
    const own=Object.entries(state().sessions).filter(([,s])=>s.userId===user.id).sort((a,b)=>a[1].issuedAt-b[1].issuedAt);
    while(own.length>=SESSION_LIMIT)delete state().sessions[own.shift()[0]];
    const token=encode(randomBytes(32));
    state().sessions[sha(token)]={userId:user.id,issuedAt:t,expiresAt:ttlUntil};
    return {actor:publicUser(user),token,expiresAt:ttlUntil};
  }

  async function createUser({username,password}={},role='user'){
    const name=nameOf(username);
    if(!name||!passwordOK(password,true))error(400,'invalid_credentials_format');
    if(has(state().names,name))error(409,'username_unavailable');
    const credential=await passwordRecord(password);
    return store.mutate(()=>{
      const {users,names}=state();
      if(has(names,name))error(409,'username_unavailable');
      if(Object.keys(users).length>=USERS_LIMIT)error(503,'account_capacity');
      if(role==='admin'&&Object.values(users).some(u=>u.role==='admin'))error(409,'bootstrap_closed');
      const user={id:uuid(),username:name,role,password:credential,disabled:false,totp:null,pendingTotp:null};
      users[user.id]=user;names[name]=user.id;
      const actor=publicUser(user);
      audit(actor,role==='admin'?'account.bootstrap':'account.register',user.id);
      if(role==='admin')return actor;
      return mint(user);
    });
  }
  function stepFor(user,box,code){
    if(typeof code!=='string'||!/^[0-9]{6}$/.test(code))return null;
    const seed=open(user.id,box),current=Math.floor(now()/WINDOW_MS),value=Buffer.from(code);
    try {
      // Prefer current interval, then allow one adjacent interval. Persist a
      // monotonic accepted counter so a code cannot be replayed.
      for(const delta of [0,-1,1]){
        const step=current+delta;
        if(step>=0&&timingSafeEqual(Buffer.from(totp(seed,step)),value))return step>(box.lastStep??-1)?step:null;
      }
    }finally{seed.fill(0);}
    return null;
  }
  function secondFactor(user,otp,recoveryCode){
    if(!user.totp)return null;
    if(otp!==undefined&&recoveryCode!==undefined)error(400,'choose_one_second_factor');
    if(otp===undefined&&recoveryCode===undefined)error(401,'second_factor_required');
    if(recoveryCode!==undefined){
      if(typeof recoveryCode!=='string'||recoveryCode.length>64)error(401,'second_factor_invalid');
      const code=recoveryCode.toLowerCase().replaceAll('-','');
      if(!/^[a-f0-9]{32}$/.test(code))error(401,'second_factor_invalid');
      const digest=recoveryHash(user.id,code);
      if(!user.totp.codes.includes(digest))error(401,'second_factor_invalid');
      return {code:digest};
    }
    const step=stepFor(user,user.totp,otp);
    if(step===null)error(401,'second_factor_invalid');
    return {step};
  }
  function consume(user,factor){
    if(factor?.code)user.totp.codes=user.totp.codes.filter(v=>v!==factor.code);
    if(factor?.step!==undefined)user.totp.lastStep=factor.step;
  }
  async function login({username,password,otp,recoveryCode}={}){
    const name=nameOf(username), names=state().names;
    const id=name&&has(names,name)?names[name]:null;
    const initial=byId(id)?.password;
    if(!await verify(password,initial))error(401,'invalid_credentials');
    return store.mutate(()=>{
      const user=byId(id);
      if(!user||user.disabled||!passwordVersionMatches(initial,user.password))error(401,'invalid_credentials');
      const factor=secondFactor(user,otp,recoveryCode);
      consume(user,factor);
      audit(publicUser(user),factor?.code?'account.login.recovery':'account.login',user.id);
      return mint(user);
    });
  }
  function beginTotp(actor){
    return store.mutate(()=>{
      const user=userFor(actor);
      if(user.totp)error(409,'two_factor_already_configured');
      const seed=randomBytes(20);
      let secret;
      try{
        user.pendingTotp={...seal(user.id,seed),expiresAt:now()+TOTP_PENDING_MS};
        secret=base32(seed);
      }finally{seed.fill(0);}
      const label=encodeURIComponent('Gravity Field:'+user.username);
      return {secret,uri:'otpauth://totp/'+label+'?secret='+secret+'&issuer=Gravity%20Field&algorithm=SHA1&digits=6&period=30'};
    });
  }
  function confirmTotp(actor,{otp}={}){
    return store.mutate(()=>{
      const user=userFor(actor),pending=user.pendingTotp;
      if(user.totp||!pending||pending.expiresAt<=now())error(409,'two_factor_enrollment_required');
      const step=stepFor(user,pending,otp);
      if(step===null)error(401,'second_factor_invalid');
      const recoveryCodes=Array.from({length:8},()=>{
        const groups=randomBytes(16).toString('hex').match(/.{8}/g);return groups.join('-');
      });
      const {nonce,data,tag}=pending;
      user.totp={nonce,data,tag,lastStep:step,codes:recoveryCodes.map(v=>recoveryHash(user.id,v.replaceAll('-','')))};
      user.pendingTotp=null;
      // Preserve only the HTTP-authenticated initiating session. Direct callers
      // without that bound record have all old sessions invalidated.
      eraseSessions(user.id,actor.sessionKey);
      audit(publicUser(user),'account.two_factor.enabled',user.id);
      return {recoveryCodes};
    });
  }
  async function disableTotp(actor,{password,otp,recoveryCode}={}){
    const id=userFor(actor).id,initial=byId(id).password;
    if(!await verify(password,initial))error(401,'invalid_credentials');
    return store.mutate(()=>{
      const user=userFor(actor);
      if(!passwordVersionMatches(initial,user.password))error(401,'invalid_credentials');
      if(!user.totp)error(409,'two_factor_not_configured');
      secondFactor(user,otp,recoveryCode);
      user.totp=null;user.pendingTotp=null;
      eraseSessions(user.id,actor.sessionKey);
      audit(publicUser(user),'account.two_factor.disabled',user.id);
    });
  }

  function teamRole(actor,id) {
    const user=byId(actor?.id),team=has(state().teams,id)?state().teams[id]:null;
    if(!user||user.disabled||!team||!has(team.members,user.id))return null;
    return team.members[user.id];
  }
  function hasTeamPermission(actor,id,roles=['owner','manager','member']){
    return roles.includes(teamRole(actor,id));
  }
  function requireTeam(actor,id,roles){
    userFor(actor);
    if(!hasTeamPermission(actor,id,roles))error(404,'team_not_found');
    return state().teams[id];
  }
  function teamView(team,viewer,detail=false){
    const members=Object.entries(team.members);
    return {id:team.id,name:team.name,role:team.members[viewer.id],memberCount:members.length,...(detail?{
      members:members.map(([id,role])=>({id,username:byId(id)?.username,role})),
    }:{})};
  }

  return Object.freeze({
    register:body=>createUser(body),
    bootstrap:body=>createUser(body,'admin'),
    login,
    authenticate(token){
      const session=findSession(token);
      if(!session)return null;
      const actor=publicUser(session.user);
      Object.defineProperty(actor,'sessionKey',{value:session.key});
      return Object.freeze(actor);
    },
    logout(token){
      const key=typeof token==='string'&&TOKEN.test(token)?sha(token):null;
      if(!key||!state().sessions[key])return;
      store.mutate(()=>{
        const s=state().sessions[key];
        if(!s)return;
        delete state().sessions[key];
        audit({id:s.userId},'account.logout',s.userId);
      });
    },
    rotateSession(token){
      if(!findSession(token))error(401,'login_required');
      return store.mutate(()=>{
        const s=findSession(token);
        if(!s)error(401,'login_required');
        delete state().sessions[s.key];
        return mint(s.user,s.record.expiresAt);
      });
    },
    beginTotp,confirmTotp,disableTotp,
    account(actor){return publicUser(userFor(actor));},
    listUsers(actor){
      authority(actor,['support','admin']);
      return Object.values(state().users).map(u=>({...publicUser(u),disabled:u.disabled}));
    },
    setRole(actor,id,{role}={}){
      if(!ROLES.includes(role))error(400,'invalid_role');
      return store.mutate(()=>{
        const self=authority(actor,['admin'],{requireTotp:true}),target=byId(id);
        if(!target)error(404,'user_not_found');
        if(self.id===target.id&&role!=='admin')error(409,'cannot_change_self');
        if(target.role!==role){target.role=role;eraseSessions(id);audit(publicUser(self),'account.role.'+role,id);}
        return publicUser(target);
      });
    },
    setDisabled(actor,id,{disabled}={}){
      if(typeof disabled!=='boolean')error(400,'invalid_disabled');
      return store.mutate(()=>{
        const self=authority(actor,['admin'],{requireTotp:true}),target=byId(id);
        if(!target)error(404,'user_not_found');
        if(self.id===target.id&&disabled)error(409,'cannot_change_self');
        if(target.disabled!==disabled){
          target.disabled=disabled;
          if(disabled){eraseSessions(id);notifyHook(onDisable,publicUser(self),{accountId:id});}
          audit(publicUser(self),disabled?'account.disabled':'account.enabled',id);
        }
        return {...publicUser(target),disabled:target.disabled};
      });
    },
    createTeam(actor,{name}={}){
      if(typeof name!=='string'||name.length>60||name.trim().length<2||/[\u0000-\u001f\u007f]/.test(name))error(400,'invalid_team_name');
      return store.mutate(()=>{
        const self=userFor(actor),teams=state().teams;
        if(Object.keys(teams).length>=TEAM_LIMIT)error(503,'team_capacity');
        const team={id:uuid(),name:name.trim(),members:{[self.id]:'owner'}};
        teams[team.id]=team;
        audit(publicUser(self),'team.create',team.id);
        return teamView(team,self,true);
      });
    },
    listTeams(actor){
      const self=userFor(actor);
      return Object.values(state().teams).filter(t=>has(t.members,self.id)).map(t=>teamView(t,self));
    },
    team(actor,id){
      const team=requireTeam(actor,id,['owner','manager','member']),self=userFor(actor);
      return teamView(team,self,true);
    },
    addMember(actor,id,{username,role='member'}={}){
      if(!TEAM_MEMBER_ROLES.includes(role))error(400,'invalid_team_role');
      return store.mutate(()=>{
        const self=userFor(actor),team=requireTeam(actor,id,['owner','manager']);
        if(role==='manager'&&team.members[self.id]!=='owner')error(403,'not_allowed');
        const name=nameOf(username),names=state().names;
        const target=byId(name&&has(names,name)?names[name]:null);
        if(!target||target.disabled)error(404,'user_not_found');
        if(has(team.members,target.id))error(409,'already_member');
        if(Object.keys(team.members).length>=TEAM_MEMBERS_LIMIT)error(409,'team_full');
        team.members[target.id]=role;
        audit(publicUser(self),'team.member.add',team.id);
        return teamView(team,self,true);
      });
    },
    removeMember(actor,id,userId){
      return store.mutate(()=>{
        const self=userFor(actor),team=requireTeam(actor,id,['owner','manager','member']);
        if(!has(team.members,userId))error(404,'team_member_not_found');
        const role=team.members[userId],own=team.members[self.id];
        if(role==='owner')error(409,'transfer_team_first');
        if(self.id!==userId&&own!=='owner'&&!(own==='manager'&&role==='member'))error(403,'not_allowed');
        delete team.members[userId];
        notifyHook(onDetach,publicUser(self),{teamId:id,accountId:userId});
        audit(publicUser(self),'team.member.remove',team.id);
        return self.id===userId?null:teamView(team,self,true);
      });
    },
    setMemberRole(actor,id,userId,{role}={}){
      if(!TEAM_MEMBER_ROLES.includes(role))error(400,'invalid_team_role');
      return store.mutate(()=>{
        const self=userFor(actor),team=requireTeam(actor,id,['owner']);
        if(!has(team.members,userId))error(404,'team_member_not_found');
        if(team.members[userId]==='owner')error(409,'transfer_team_first');
        team.members[userId]=role;
        audit(publicUser(self),'team.member.role.'+role,team.id);
        return teamView(team,self,true);
      });
    },
    transferTeam(actor,id,{userId}={}){
      return store.mutate(()=>{
        const self=userFor(actor),team=requireTeam(actor,id,['owner']);
        if(userId===self.id)error(409,'already_owner');
        const target=byId(userId);
        if(!target||target.disabled||!has(team.members,userId))error(404,'team_member_not_found');
        team.members[self.id]='manager';team.members[userId]='owner';
        audit(publicUser(self),'team.transfer',team.id);
        return teamView(team,self,true);
      });
    },
    userExists(id){const user=byId(id);return !!user&&!user.disabled;},
    teamExists(id){return has(state().teams,id);},
    hasTeamPermission
  });
}
