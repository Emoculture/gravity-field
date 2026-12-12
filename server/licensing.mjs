import {createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, timingSafeEqual} from 'node:crypto';
import {closeSync, constants, existsSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, unlinkSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';

const DAY=86400, TOKEN_LIFE=30*DAY, SNAPSHOT_LIFE=7*DAY, NONCE_LIFE=120;
const MAX_TICKETS=1024, MAX_LICENSES=4096, MAX_NONCES=4096, MAX_PER_ACTOR=16;
const purposeSet=new Set(['license','revocation']);
const licenseRoles=new Set(['admin','licensor']);
const fallbackMembership=(actor,teamId)=>Array.isArray(actor.teamIds)&&actor.teamIds.includes(teamId);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const clean=x=>typeof x==='string'&&/^[A-Za-z0-9._:@-]{1,96}$/.test(x);
const opaque=(prefix='')=>prefix+randomBytes(18).toString('base64url');
const safeError=(status,code)=>Object.assign(new Error(code),{status,code});
const fail=(status,code)=>{throw safeError(status,code);};
const hash=x=>createHash('sha256').update(x).digest('hex');
const copy=x=>structuredClone(x);

function keyVault(configuredDir){
  if(typeof configuredDir!=='string'||!configuredDir)throw new TypeError('An absolute or explicit server key directory is required');
  const dir=resolve(configuredDir);
  mkdirSync(dir,{recursive:true,mode:0o700});
  const stat=lstatSync(dir);
  if(!stat.isDirectory()||realpathSync(dir)!==dir||(process.platform!=='win32'&&(stat.mode&0o077)!==0))
    throw new Error('Signing key directory must be private and symlink-free');
  const path=id=>{if(typeof id!=='string'||!/^[A-Za-z0-9_-]{20,72}$/.test(id))throw new Error('Invalid internal signing key id');return join(dir,id+'.pk8');};
  function create(purpose,createdAt){
    const id=opaque(purpose==='license'?'gf_lic_':'gf_rev_');
    const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
    const file=path(id);
    const fd=openSync(file,'wx',0o600);
    try {writeFileSync(fd,privateKey.export({format:'der',type:'pkcs8'}));fsyncSync(fd);}
    catch(e){try{unlinkSync(file);}catch{}throw e;}finally{closeSync(fd);}
    // The metadata must not commit before the directory entry is durable.
    if(process.platform!=='win32'){const handle=openSync(dir,'r');try{fsyncSync(handle);}finally{closeSync(handle);}}
    return {id,purpose,jwk:publicKey.export({format:'jwk'}),createdAt,retiredAt:null,disabledAt:null};
  }
  function load(meta){
    const file=path(meta.id), fd=openSync(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
    let bytes;
    try{
      const info=fstatSync(fd);
      if(!info.isFile()||info.size>4096||realpathSync(file)!==file||(process.platform!=='win32'&&(info.mode&0o077)!==0))
        throw new Error('Signing key file must be private and symlink-free');
      bytes=readFileSync(fd);
    }finally{closeSync(fd);}
    let key;
    try{key=createPrivateKey({key:bytes,format:'der',type:'pkcs8'});}finally{bytes.fill(0);}
    const jwk=createPublicKey(key).export({format:'jwk'});
    if(jwk.crv!=='P-256'||jwk.x!==meta?.jwk?.x||jwk.y!==meta?.jwk?.y)
      throw new Error('Signing key metadata does not match server vault');
    return key;
  }
  return {create,load};
}

/**
 * Local, one-writer licensing service. The host resolves actors and membership
 * from trusted server state, and provides a rollback-safe synchronous store.
 * Time is Unix seconds; IDs are opaque and are not emails or hardware details.
 */
export function createLicensing(store,{keyDir,now=()=>Math.floor(Date.now()/1000),audience='gravity.studio',
  isTeamMember=fallbackMembership}={}){
  if(!store||!store.state||typeof store.mutate!=='function'||typeof store.audit!=='function'||!clean(audience))
    throw new TypeError('Invalid licensing host configuration');
  if(typeof isTeamMember!=='function')throw new TypeError('Expected membership callback');
  const vault=keyVault(keyDir);
  const rec=()=>store.state.licensing;
  const rawTime=()=>{const t=now();if(!int(t))fail(503,'clock-invalid');return t;};
  const wall=()=>{const t=rawTime();if(t<(rec()?.watermark??0))fail(503,'clock-rollback');return t;};
  const actorId=actor=>{if(!clean(actor?.id))fail(401,'authentication-required');return actor.id;};
  const needAdmin=(actor,strict=false)=>{
    actorId(actor);
    if(strict?actor.role!=='admin':!licenseRoles.has(actor.role))fail(403,'licensing-forbidden');
  };
  const cur=(state,purpose)=>state.keys.find(k=>k.purpose===purpose&&k.retiredAt===null&&k.disabledAt===null);
  store.mutate(()=>{
    const t=wall();
    if(!rec()){
      if(existsSync(join(resolve(keyDir),'database-bound')))throw new Error('Signing vault is bound to an existing license store; restore matching state');
      store.state.licensing={v:1,audience,watermark:t,serial:0,snapshot:null,licenses:[],activations:[],nonces:[],keys:[]};
      for(const purpose of purposeSet)rec().keys.push(vault.create(purpose,t));
    }else{
      if(rec().v!==1||rec().audience!==audience||!int(rec().serial)||!int(rec().watermark))throw new Error('Unrecognized licensing state');
      for(const purpose of purposeSet){
        const meta=cur(rec(),purpose);if(!meta)throw new Error('Missing active signing key');
        vault.load(meta);
      }
    }
  });
  const marker=join(resolve(keyDir),'database-bound');
  if(!existsSync(marker))writeFileSync(marker,'gravity-field-licensing-v1\n',{flag:'wx',mode:0o600});
  function change(fn){
    return store.mutate(()=>{
      const state=rec(),t=wall();state.watermark=t;
      return fn(state,t);
    });
  }
  const audit=(actor,action,subject)=>store.audit(actor,'licensing.'+action,subject);
  const owner=(actor,L)=>L.kind==='individual'?L.subjectId===actor.id:isTeamMember(actor,L.subjectId)===true;
  const view=(actor,L)=>licenseRoles.has(actor.role)||owner(actor,L);
  const valid=(L,t)=>L.revokedAt===null&&L.expiresAt>t;
  function licenseById(state,id){
    if(!clean(id))fail(400,'invalid-license-id');
    const L=state.licenses.find(row=>row.id===id);if(!L)fail(404,'license-not-found');return L;
  }
  function owned(state,actor,id){
    const L=licenseById(state,id);if(!owner(actor,L))fail(404,'license-not-found');return L;
  }
  function issueRow(state,t,input){
    const {kind,subjectId,expiresAt,seats}=input??{};
    if(!['individual','team'].includes(kind)||!clean(subjectId)||!int(expiresAt)||expiresAt<=t||expiresAt>t+366*DAY)
      fail(400,'invalid-license');
    const bound=seats??(kind==='individual'?3:5),max=kind==='individual'?5:50;
    if(!int(bound)||bound<1||bound>max)fail(400,'invalid-seat-limit');
    if(state.licenses.length>=MAX_LICENSES)fail(409,'license-inventory-limit');
    const L={id:opaque('gf_L_'),kind,subjectId,seats:bound,issuedAt:t,expiresAt,revokedAt:null,replacementFor:null,replacedBy:null};
    state.licenses.push(L);return L;
  }
  function revokeActivation(state,A,t){
    if(A.revokedAt===null){A.revokedAt=t;state.snapshot=null;}
  }
  function revokeRow(state,L,t){
    L.revokedAt=t;
    for(const A of state.activations)if(A.licenseId===L.id)revokeActivation(state,A,t);
    state.nonces=state.nonces.filter(n=>n.licenseId!==L.id);
  }
  function signed(state,purpose,payload){
    const key=cur(state,purpose);
    const body=Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature=sign('sha256',Buffer.from('gravity-field:v2:'+purpose+':'+key.id+'.'+body),{
      key:vault.load(key),dsaEncoding:'ieee-p1363'
    }).toString('base64url');
    return key.id+'.'+body+'.'+signature;
  }
  function reconcileTeams(state,t,onlyLicenseId=null){
    if(isTeamMember===fallbackMembership)return;
    const teams=new Map(state.licenses.filter(L=>L.kind==='team'&&(!onlyLicenseId||L.id===onlyLicenseId)).map(L=>[L.id,L.subjectId]));
    const exited=new Set();
    for(const A of state.activations){
      const teamId=teams.get(A.licenseId);
      if(teamId&&A.revokedAt===null&&isTeamMember({id:A.actorId},teamId)!==true){
        revokeActivation(state,A,t);exited.add(A.id);
      }
    }
    for(const id of exited)audit(null,'team-binding-reconciled',id);
  }
  function getSnapshot(state,t){
    reconcileTeams(state,t);
    if(state.snapshot&&state.snapshot.exp>t&&state.snapshot.iat+DAY>t)return state.snapshot;
    const revoked=state.activations.filter(A=>A.revokedAt!==null&&A.tokenExpiresAt>t).map(A=>A.id).sort();
    if(revoked.length>MAX_TICKETS||state.serial>=Number.MAX_SAFE_INTEGER-1)fail(503,'revocation-capacity');
    return (state.snapshot={v:2,aud:audience,iat:t,exp:t+SNAPSHOT_LIFE,serial:++state.serial,revoked});
  }
  function consume(state,t,actor,operation,input){
    if(typeof input?.nonce!=='string'||!/^[A-Za-z0-9_-]{24}$/.test(input.nonce)||!clean(input.installationId))
      fail(400,'invalid-operation');
    const v=Buffer.from(hash(input.nonce),'hex');
    const i=state.nonces.findIndex(n=>typeof n.digest==='string'&&n.digest.length===64&&timingSafeEqual(v,Buffer.from(n.digest,'hex')));
    const n=i<0?null:state.nonces[i];
    if(!n||n.actorId!==actor.id||n.operation!==operation||n.licenseId!==input.licenseId||
        n.installationId!==input.installationId||n.expiresAt<=t)fail(409,'challenge-invalid');
    state.nonces.splice(i,1);
  }
  function findActivation(state,L,actor,installationId){
    return state.activations.find(v=>v.licenseId===L.id&&v.actorId===actor.id&&v.installationId===installationId&&v.revokedAt===null);
  }
  function revokeBindingsInTransaction(actor,{teamId,accountId}){
    actorId(actor);
    if(!clean(accountId)||(teamId!==undefined&&!clean(teamId)))fail(400,'invalid-team-member');
    if(teamId===undefined)needAdmin(actor,true);
    else {
      if(isTeamMember===fallbackMembership)fail(503,'team-membership-provider-required');
      if(actor.id!==accountId&&!licenseRoles.has(actor.role)&&isTeamMember(actor,teamId)!==true)fail(403,'licensing-forbidden');
      if(isTeamMember({id:accountId},teamId)===true)fail(409,'team-member-still-active');
    }
    const state=rec(),t=wall();
    const ids=teamId===undefined?null:new Set(state.licenses.filter(L=>L.kind==='team'&&L.subjectId===teamId).map(L=>L.id));
    const matches=row=>row.actorId===accountId&&(!ids||ids.has(row.licenseId));
    // The store rejects audit outside an active transaction. Establish that
    // guard before touching the in-memory state, even when there are no binds.
    audit(actor,teamId===undefined?'account-bindings-disabled':'team-bindings-detached',teamId??accountId);
    state.watermark=t;
    let revoked=0;
    for(const A of state.activations){if(matches(A)&&A.revokedAt===null){revokeActivation(state,A,t);revoked++;}}
    state.nonces=state.nonces.filter(n=>!matches(n));
    return {revoked};
  }
  return Object.freeze({
    audience,
    list(actor){
      actorId(actor);const state=rec();
      return {licenses:copy(state.licenses.filter(L=>view(actor,L))),
        activations:copy(state.activations.filter(A=>licenseRoles.has(actor.role)||A.actorId===actor.id))};
    },
    adminList(actor){
      needAdmin(actor);const state=rec();
      return {licenses:copy(state.licenses),activations:copy(state.activations)};
    },
    // Coordinator-only hooks for an existing, authorized account mutation.
    detachInTransaction(actor,{teamId,accountId}={}){
      if(!clean(teamId))fail(400,'invalid-team-member');
      return revokeBindingsInTransaction(actor,{teamId,accountId});
    },
    disableAccountInTransaction(actor,{accountId}={}){
      return revokeBindingsInTransaction(actor,{accountId});
    },
    // Fallback for hosts unable to supply the atomic account hook.
    revokeDetachedTeamMember(actor,{teamId,accountId}={}){
      if(!clean(teamId))fail(400,'invalid-team-member');
      return store.mutate(()=>revokeBindingsInTransaction(actor,{teamId,accountId}));
    },
    hasEntitlement(actor){
      actorId(actor);const t=wall();
      return rec().licenses.some(L=>valid(L,t)&&owner(actor,L));
    },
    stats(actor){
      needAdmin(actor);const state=rec(),t=wall();
      return {licenses:state.licenses.length,liveLicenses:state.licenses.filter(L=>valid(L,t)).length,
        activations:state.activations.length,liveActivations:state.activations.filter(A=>A.revokedAt===null&&
          state.licenses.some(L=>A.licenseId===L.id&&valid(L,t))).length,revocationSerial:state.serial};
    },
    issue(actor,input){
      needAdmin(actor);return change((state,t)=>{const L=issueRow(state,t,input);audit(actor,'issued',L.id);return copy(L);});
    },
    revoke(actor,{licenseId}={}){
      needAdmin(actor);return change((state,t)=>{
        const L=licenseById(state,licenseId);if(L.revokedAt!==null)fail(409,'license-already-revoked');
        revokeRow(state,L,t);audit(actor,'revoked',L.id);return copy(L);
      });
    },
    reissue(actor,{licenseId,expiresAt}={}){
      needAdmin(actor);return change((state,t)=>{
        const L=licenseById(state,licenseId);if(L.replacedBy!==null)fail(409,'license-already-reissued');
        const next=issueRow(state,t,{...L,expiresAt});if(L.revokedAt===null)revokeRow(state,L,t);
        next.replacementFor=L.id;L.replacedBy=next.id;audit(actor,'reissued',L.id);return copy(next);
      });
    },
    challenge(actor,{operation,licenseId,installationId}={}){
      actorId(actor);
      if(!['activate','deactivate'].includes(operation)||!clean(installationId))fail(400,'invalid-operation');
      return change((state,t)=>{
        const L=operation==='activate'?owned(state,actor,licenseId):licenseById(state,licenseId);
        if(operation==='activate'&&!valid(L,t))fail(403,'license-unavailable');
        if(operation==='deactivate'&&!findActivation(state,L,actor,installationId))fail(404,'activation-not-found');
        state.nonces=state.nonces.filter(n=>n.expiresAt>t);
        if(state.nonces.length>=MAX_NONCES||state.nonces.filter(n=>n.actorId===actor.id).length>=MAX_PER_ACTOR)
          fail(429,'activation-rate-limit');
        const nonce=opaque(),expiresAt=t+NONCE_LIFE;
        state.nonces.push({digest:hash(nonce),actorId:actor.id,operation,licenseId,installationId,expiresAt});
        return {nonce,expiresAt};
      });
    },
    activate(actor,input){
      actorId(actor);return change((state,t)=>{
        const L=owned(state,actor,input?.licenseId);
        if(!valid(L,t))fail(403,'license-unavailable');
        consume(state,t,actor,'activate',input);
        if(L.kind==='team')reconcileTeams(state,t,L.id);
        let A=findActivation(state,L,actor,input.installationId);
        const live=state.activations.filter(a=>a.licenseId===L.id&&a.revokedAt===null);
        if(!A){
          if(L.kind==='individual'&&live.length>=L.seats)fail(409,'seat-limit');
          const mine=live.filter(a=>a.actorId===actor.id);
          const members=new Set(live.map(a=>a.actorId));
          if(L.kind==='team'&&(mine.length>=3||(!members.has(actor.id)&&members.size>=L.seats)))fail(409,'seat-limit');
          if(state.activations.length>=16384)fail(409,'activation-inventory-limit');
          A={id:opaque('gf_A_'),licenseId:L.id,actorId:actor.id,installationId:input.installationId,
            createdAt:t,tokenExpiresAt:0,revokedAt:null};
          state.activations.push(A);
        }
        // Never allow more unexpired issued IDs than can be put in a complete
        // revocation snapshot even during a simultaneous mass revocation.
        if(A.tokenExpiresAt<=t&&state.activations.filter(x=>x.tokenExpiresAt>t).length>=MAX_TICKETS)
          fail(409,'activation-inventory-limit');
        const exp=Math.min(t+TOKEN_LIFE,L.expiresAt);
        A.tokenExpiresAt=Math.max(A.tokenExpiresAt,exp);
        const snap=getSnapshot(state,t);
        const claims={v:2,aud:audience,iat:t,exp,plan:'pro',kind:L.kind,sub:L.subjectId,
          id:A.id,installation:A.installationId,minRevocationSerial:snap.serial};
        const license=signed(state,'license',claims), revocation=signed(state,'revocation',snap);
        audit(actor,'activated',A.id);
        return {license,revocation,activation:copy(A)};
      });
    },
    deactivate(actor,input){
      actorId(actor);return change((state,t)=>{
        const L=licenseById(state,input?.licenseId);
        const A=findActivation(state,L,actor,input?.installationId);
        if(!A)fail(404,'activation-not-found');
        consume(state,t,actor,'deactivate',input);
        revokeActivation(state,A,t);
        const revocation=signed(state,'revocation',getSnapshot(state,t));
        audit(actor,'deactivated',A.id);
        return {activation:copy(A),revocation};
      });
    },
    revocation(actor){
      actorId(actor);return change((state,t)=>({revocation:signed(state,'revocation',getSnapshot(state,t))}));
    },
    pins(){
      const t=wall();
      return rec().keys.filter(k=>k.disabledAt===null&&(k.retiredAt===null||
        k.retiredAt+(k.purpose==='license'?TOKEN_LIFE:SNAPSHOT_LIFE)>t))
        .map(k=>({id:k.id,purposes:[k.purpose],jwk:copy(k.jwk)}));
    },
    rotate(actor,{purpose}={}){
      needAdmin(actor,true);if(!purposeSet.has(purpose))fail(400,'invalid-signing-purpose');
      return change((state,t)=>{
        if(state.keys.length>=256)fail(409,'signing-key-inventory-limit');
        const old=cur(state,purpose), next=vault.create(purpose,t);
        old.retiredAt=t;state.keys.push(next);
        if(purpose==='revocation')state.snapshot=null;
        audit(actor,'signing-key-rotated',next.id);
        return {id:next.id,purposes:[next.purpose],jwk:copy(next.jwk)};
      });
    },
    disableRetiredPin(actor,{keyId}={}){
      needAdmin(actor,true);return change((state,t)=>{
        const key=state.keys.find(k=>k.id===keyId);
        if(!key)fail(404,'signing-key-not-found');
        if(key.retiredAt===null||key.disabledAt!==null)fail(409,'signing-key-not-retired');
        key.disabledAt=t;audit(actor,'signing-pin-disabled',key.id);
        return {id:key.id,disabled:true};
      });
    }
  });
}
