import {createCipheriv,createDecipheriv,randomBytes,scryptSync} from 'node:crypto';
import {existsSync,mkdirSync,readdirSync,lstatSync,rmSync,openSync,closeSync,writeFileSync,fsyncSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {atomicPrivate,localDirectory,openStore,readPrivate} from './storage.mjs';
import {createRuntime} from './runtime.mjs';

const MAGIC=Buffer.from('GRAVITY-FIELD-BACKUP-1\n'),MAX=96*1024*1024;
const patterns=[
  /^state\.json$/, /^account-secret\.bin$/, /^signature-keys\/(?:database-bound|[A-Za-z0-9_-]{20,72}\.pk8)$/,
  /^registry-keys\/registry-ed25519\.pem$/, /^packages\/[0-9a-f]{64}\.archive$/
];
const allowed=name=>patterns.some(re=>re.test(name));
function derive(password,salt){
  if(typeof password!=='string'||password.length<16||password.length>512)throw new Error('Use a backup passphrase of 16 to 512 characters');
  return scryptSync(password,salt,32,{N:65536,r:8,p:1,maxmem:96*1024*1024});
}
export function backupLocal(path,destination,password){
  const store=openStore(path);
  try{
    if(existsSync(join(store.path,'RECOVERY_REQUIRED')))throw new Error('Recovery is incomplete');
    const names=['state.json','account-secret.bin'];
    for(const dir of ['signature-keys','registry-keys','packages']){
      const folder=join(store.path,dir);if(!lstatSync(folder).isDirectory())throw new Error('Invalid vault path');
      names.push(...readdirSync(folder).map(p=>dir+'/'+p).filter(allowed));
    }
    const files={},total={bytes:0};
    for(const name of names.sort()){
      const bytes=readPrivate(join(store.path,name));total.bytes+=bytes.length;
      if(total.bytes>64*1024*1024)throw new Error('Local backup size limit');
      files[name]=bytes.toString('base64');
    }
    const salt=randomBytes(16),iv=randomBytes(12),key=derive(password,salt);
    let sealed;try{
      const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(MAGIC);
      sealed=Buffer.concat([cipher.update(JSON.stringify({version:1,files}),'utf8'),cipher.final()]);
      const output=Buffer.concat([MAGIC,salt,iv,cipher.getAuthTag(),sealed]);
      // The backup must not overwrite arbitrary paths or live data.
      const target=resolve(destination), fd=openSync(target,'wx',0o600);
      try{writeFileSync(fd,output);fsyncSync(fd);}catch(e){rmSync(target,{force:true});throw e;}finally{closeSync(fd);}
      return {files:names.length,encryptedBytes:output.length};
    }finally{key.fill(0);}
  }finally{store.close();}
}
export function restoreLocal(file,target,password){
  const blob=readPrivate(resolve(file),MAX),off=MAGIC.length;
  if(blob.length<=off+44||!blob.subarray(0,off).equals(MAGIC))throw new Error('Not a Gravity backup');
  const key=derive(password,blob.subarray(off,off+16));let data;
  try{
    const decipher=createDecipheriv('aes-256-gcm',key,blob.subarray(off+16,off+28));
    decipher.setAAD(MAGIC);decipher.setAuthTag(blob.subarray(off+28,off+44));
    data=JSON.parse(Buffer.concat([decipher.update(blob.subarray(off+44)),decipher.final()]).toString('utf8'));
  }catch{throw new Error('Backup authentication failed');}
  finally{key.fill(0);}
  const files=data?.files;
  if(data?.version!==1||!files||Object.getPrototypeOf(files)!==Object.prototype||!Object.hasOwn(files,'state.json')||!Object.hasOwn(files,'account-secret.bin'))throw new Error('Invalid backup manifest');
  const payload=new Map();
  for(const [name,value] of Object.entries(files)){
    if(!allowed(name)||typeof value!=='string')throw new Error('Invalid backup entry');
    const bytes=Buffer.from(value,'base64');
    if(bytes.length>16*1024*1024||bytes.toString('base64')!==value)throw new Error('Invalid backup bytes');
    payload.set(name,bytes);
  }
  if(existsSync(resolve(target)))throw new Error('Restore target must not exist');
  const state=JSON.parse(payload.get('state.json'));
  if(state?.schema!==1||!state.accounts||!state.licensing||!state.registry||!state.commerce)throw new Error('Incomplete backup');
  // Never bring old browser sessions, one-time tickets or pending handles back.
  state.accounts.sessions={};
  for(const user of Object.values(state.accounts.users))user.pendingTotp=null;
  state.registry.tickets={};state.licensing.nonces=[];
  payload.set('state.json',Buffer.from(JSON.stringify(state)+'\n'));
  const dir=localDirectory(target,{fresh:true});
  try{
    // Mark first: even an interrupted restore cannot start serving.
    atomicPrivate(join(dir,'RECOVERY_REQUIRED'),'Restored state is offline; rotate and reissue before serving.\n');
    for(const folder of ['signature-keys','registry-keys','packages'])mkdirSync(join(dir,folder),{mode:0o700});
    for(const [name,bytes] of payload)atomicPrivate(join(dir,name),bytes);
    return {files:payload.size,quarantined:true};
  }catch(e){rmSync(dir,{recursive:true,force:true});throw e;}
}
export async function recoverLocal(path,ack){
  if(ack!=='retire-old-local-instance')throw new Error('Stop the previous instance and explicitly confirm recovery');
  const runtime=createRuntime(path,{allowQuarantine:true});
  try{
    const marker=join(runtime.store.path,'RECOVERY_REQUIRED');
    if(!existsSync(marker))throw new Error('No recovery quarantine');
    const actor={id:'offline-recovery-operator',role:'admin'};
    for(const purpose of ['license','revocation'])runtime.licensing.rotate(actor,{purpose});
    const oldIds=runtime.store.state.licensing.keys.filter(k=>k.retiredAt!==null&&k.disabledAt===null).map(k=>k.id);
    for(const keyId of oldIds)runtime.licensing.disableRetiredPin(actor,{keyId});
    for(const grant of runtime.licensing.adminList(actor).licenses.filter(l=>l.revokedAt===null))runtime.licensing.revoke(actor,{licenseId:grant.id});
    runtime.store.mutate(()=>runtime.store.audit(actor,'recovery.clear_quarantine'));
    rmSync(marker);return {requiresNewPins:true,requiresReissue:true};
  }finally{await runtime.close();}
}
