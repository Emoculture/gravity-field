import {
  createHash, createPrivateKey, createPublicKey, generateKeyPairSync,
  randomBytes, sign, verify
} from 'node:crypto';
import { constants, closeSync, fstatSync, lstatSync, mkdirSync, openSync, readSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const MAX_BYTES = 8 * 1024 * 1024;
const TOKEN_TTL = 90;
const MAX_TOKENS = 4096;
const SHA = /^[a-f0-9]{64}$/;
const PACKAGES = Object.freeze({
  'free-sdk': Object.freeze({id:'free-sdk', product:'free', filename:'gravity-field-free.tgz'}),
  'pro-sdk': Object.freeze({id:'pro-sdk', product:'pro', filename:'gravity-field-pro.tgz'})
});
const SYSTEM = Object.freeze({id:'registry-bootstrap', role:'system'});
const epoch = () => Math.floor(Date.now()/1000);
const own = (map, key) => Object.hasOwn(map,key) ? map[key] : undefined;
const fail = (status,code) => Object.assign(new Error(code),{status,code});
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const hashToken = token => hash('gravity-registry-token:v1:'+token);
const domain = (keyId,id,filename,digest,size) =>
  Buffer.from(`gravity-registry-artifact:v1\n${keyId}\n${id}\n${filename}\n${digest}\n${size}\n`, 'ascii');

function privateDirectory(path){
  const dir=resolve(path);
  mkdirSync(dir,{recursive:true,mode:0o700});
  const stat=lstatSync(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink()||(process.platform!=='win32'&&(stat.mode&0o077)!==0))
    throw new Error('Registry storage must be a private directory');
  return dir;
}
function readRegular(path,max,privateMode=false){
  const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0)|constants.O_NONBLOCK);
  try{
    const stat=fstatSync(fd);
    if(!stat.isFile()||stat.size<1||stat.size>max||
      (privateMode&&process.platform!=='win32'&&(stat.mode&0o077)!==0))
      throw new Error('Invalid registry file');
    const bytes=Buffer.alloc(stat.size);
    let cursor=0;
    while(cursor<bytes.length){
      const count=readSync(fd,bytes,cursor,bytes.length-cursor,cursor);
      if(!count)throw new Error('Registry file changed');
      cursor+=count;
    }
    if(readSync(fd,Buffer.alloc(1),0,1,cursor)!==0)throw new Error('Registry file changed');
    return bytes;
  }finally{closeSync(fd);}
}
function signingKey(dir){
  const file=join(dir,'registry-ed25519.pem');
  let existing;
  try { existing=readRegular(file,512,true); }
  catch(err){
    if(err.code!=='ENOENT')throw err;
    const pem=generateKeyPairSync('ed25519').privateKey.export({format:'pem',type:'pkcs8'});
    try{writeFileSync(file,pem,{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST')throw e;}
    existing=readRegular(file,512,true);
  }
  const key=createPrivateKey(existing);
  if(key.asymmetricKeyType!=='ed25519')throw new Error('Invalid registry signing key');
  return key;
}

export function createRegistry(store,{directory,keyDir,hasEntitlement=()=>false,now=epoch}={}){
  if(typeof directory!=='string'||typeof keyDir!=='string')throw new TypeError('Registry paths required');
  const root=privateDirectory(directory);
  const keys=privateDirectory(keyDir);
  if(root===keys)throw new Error('Use separate registry and key directories');
  const privateKey=signingKey(keys);
  const publicKey=createPublicKey(privateKey);
  const keyId='registry-'+hash(publicKey.export({format:'der',type:'spki'})).slice(0,20);
  if(!store.state.registry)store.mutate(()=>{store.state.registry={packages:{},tickets:{}};});
  // Resolve mutable state inside each transaction; store may replace on rollback.
  const data=()=>store.state.registry;
  const validActor=actor=>typeof actor?.id==='string'&&actor.id.length>0&&actor.id.length<=128;
  const access=(actor,def)=>validActor(actor)&&(def.product==='free'||hasEntitlement(actor,def.product)===true);
  const pathFor=digest=>join(root,digest+'.archive');
  function openArtifact(def,meta){
    try{
      if(!meta||!SHA.test(meta.digest)||meta.keyId!==keyId||!Number.isSafeInteger(meta.size)||meta.size<1||
        typeof meta.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(meta.signature))throw new Error('artifact metadata');
      const bytes=readRegular(pathFor(meta.digest),MAX_BYTES);
      if(bytes.length!==meta.size||hash(bytes)!==meta.digest||!verify(null,domain(keyId,def.id,def.filename,meta.digest,meta.size),publicKey,Buffer.from(meta.signature,'base64url')))
        throw new Error('artifact integrity');
      return {bytes,filename:def.filename,digest:meta.digest,signature:meta.signature,keyId,packageId:def.id};
    }catch{throw fail(503,'artifact_unavailable');}
  }
  function provision({packageId,bytes}={}){
    const def=own(PACKAGES,packageId);
    if(!def||!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX_BYTES)throw fail(400,'invalid_artifact');
    const digest=hash(bytes), size=bytes.length;
    const signature=sign(null,domain(keyId,def.id,def.filename,digest,size),privateKey).toString('base64url');
    try{writeFileSync(pathFor(digest),bytes,{flag:'wx',mode:0o600});}
    catch(e){if(e.code!=='EEXIST')throw fail(503,'artifact_unavailable');}
    const meta={digest,size,signature,keyId};
    openArtifact(def,meta);
    store.mutate(()=>{
      data().packages[def.id]=meta;
      // Provisioned package changes invalidate existing one-use tickets.
      for(const [h,ticket] of Object.entries(data().tickets)) if(ticket.packageId===def.id)delete data().tickets[h];
      store.audit(SYSTEM,'registry.provisioned',def.id);
    });
    return {...def,...meta};
  }
  return Object.freeze({
    provision,
    pins:()=>[{id:keyId,jwk:publicKey.export({format:'jwk'})}],
    list(actor){
      if(!validActor(actor))throw fail(401,'authentication_required');
      return Object.values(PACKAGES).filter(def=>access(actor,def)).map(def=>{
        const meta=own(data().packages,def.id);
        return {...def,available:!!meta, ...(meta?{digest:meta.digest,size:meta.size,keyId:meta.keyId}: {})};
      });
    },
    issue(actor,{packageId}={}){
      const def=own(PACKAGES,packageId);
      if(!def||!access(actor,def))throw fail(404,'package_unavailable');
      const meta=own(data().packages,def.id);
      if(!meta)throw fail(404,'package_unavailable');
      const token=randomBytes(32).toString('base64url'), expiresAt=now()+TOKEN_TTL;
      store.mutate(()=>{
        const tickets=data().tickets;
        for(const [key,value] of Object.entries(tickets)) if(value.expiresAt<=now())delete tickets[key];
        if(Object.keys(tickets).length>=MAX_TOKENS||Object.values(tickets).filter(t=>t.actorId===actor.id).length>=12)
          throw fail(429,'download_limit');
        tickets[hashToken(token)]={actorId:actor.id,packageId:def.id,digest:meta.digest,expiresAt};
        store.audit(actor,'registry.ticket_issued',def.id);
      });
      return {token,expiresAt};
    },
    consume(actor,{token}={}){
      if(!validActor(actor)||typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))
        throw fail(404,'download_unavailable');
      const digest=hashToken(token), ticket=own(data().tickets,digest);
      if(!ticket||ticket.actorId!==actor.id)throw fail(404,'download_unavailable');
      const def=own(PACKAGES,ticket.packageId);
      const meta=def?own(data().packages,def.id):null;
      // Consume the owner's ticket before returning bytes, including late denial.
      const granted=!!def&&!!meta&&ticket.digest===meta.digest&&ticket.expiresAt>now()&&access(actor,def);
      store.mutate(()=>{
        delete data().tickets[digest];
        store.audit(actor,granted?'registry.ticket_consumed':'registry.download_denied',ticket.packageId);
      });
      if(!granted)throw fail(404,'download_unavailable');
      const artifact=openArtifact(def,meta);
      store.mutate(()=>store.audit(actor,'registry.artifact_served',def.id));
      return artifact;
    }
  });
}
