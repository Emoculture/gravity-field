import {constants,closeSync,existsSync,fstatSync,fsyncSync,lstatSync,mkdirSync,openSync,readFileSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve,sep} from 'node:path';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const source=resolve(fileURLToPath(new URL('../',import.meta.url)));
export function error(status,code){return Object.assign(new Error(code),{status,code});}
export function localDirectory(input,{fresh=false}={}){
  if(typeof input!=='string'||input.length<1)throw new Error('Provide a separate local data directory');
  const path=resolve(input);
  if(path===source||path.startsWith(source+sep)||path===dirname(path))throw new Error('Data directory must be outside the source tree');
  for(let p=path;p!==dirname(p);p=dirname(p))if(existsSync(join(p,'.git','HEAD')) || (existsSync(join(p,'.git')) && lstatSync(join(p,'.git')).isFile()))throw new Error('Data directory must be outside any Git checkout');
  if(fresh||!existsSync(path)){if(realpathSync(dirname(path))!==dirname(path))throw new Error('Redirected data directory');mkdirSync(path,{mode:0o700});}
  const st=lstatSync(path);
  if(!st.isDirectory()||realpathSync(path)!==path||(process.platform!=='win32'&&(st.mode&0o077)!==0))throw new Error('Data directory must be private and not redirected');
  return path;
}
export function readPrivate(path,max=64*1024*1024){
  const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
  try{
    const st=fstatSync(fd);
    if(!st.isFile()||st.size>max||(process.platform!=='win32'&&(st.mode&0o077)!==0))throw new Error('Invalid private file');
    return readFileSync(fd);
  }finally{closeSync(fd);}
}
export function atomicPrivate(path,data){
  const folder=dirname(path), tmp=join(folder,'.write-'+randomBytes(12).toString('hex'));
  const fd=openSync(tmp,'wx',0o600);
  try{
    try{writeFileSync(fd,data);fsyncSync(fd);}finally{closeSync(fd);}
    renameSync(tmp,path);
    if(process.platform!=='win32'){
      const d=openSync(folder,'r');try{fsyncSync(d);}finally{closeSync(d);}
    }
  }finally{rmSync(tmp,{force:true});}
}
export function openStore(input){
  const path=localDirectory(input), lock=join(path,'server.lock'), data=join(path,'state.json');
  const fd=openSync(lock,'wx',0o600);
  try{writeFileSync(fd,String(process.pid));}catch(e){rmSync(lock,{force:true});throw e;}finally{closeSync(fd);}
  let state,closed=false,active=false,durable=true;
  const close=()=>{if(!closed){closed=true;rmSync(lock,{force:true});}};
  try{
    state=existsSync(data)?JSON.parse(readPrivate(data)): {schema:1,events:[]};
    if(state?.schema!==1||!Array.isArray(state.events))throw new Error('Unsupported or damaged state');
  }catch(e){close();throw e;}
  const save=s=>{
    const encoded=JSON.stringify(s);
    if(Buffer.byteLength(encoded)>16*1024*1024)throw new Error('Local state size limit reached');
    atomicPrivate(data,encoded+'\n');
  };
  return Object.freeze({
    path,
    get state(){return state;},
    mutate(fn){
      if(closed||!durable||active)throw new Error('Store unavailable');
      const prev=structuredClone(state);active=true;
      try{
        const result=fn(state);
        if(result?.then)throw new TypeError('Transactions must be synchronous');
        try{save(state);}catch(e){durable=false;throw e;}return result;
      }catch(e){state=prev;throw e;}finally{active=false;}
    },
    audit(actor,action,subject){
      if(!active)throw new Error('Audit must be part of a transaction');
      // Deliberately omit credentials, tokens, file contents, usernames and IPs.
      const id=typeof actor?.id==='string'&&/^[\w.:-]{1,128}$/.test(actor.id)?actor.id:'system';
      const target=typeof subject==='string'&&/^[\w.:-]{1,128}$/.test(subject)?subject:undefined;
      if(typeof action!=='string'||!/^[\w.:-]{1,96}$/.test(action))throw new Error('Invalid audit action');
      state.events.push({time:Date.now(),actor:id,action,subject:target});
      if(state.events.length>5000)state.events.splice(0,state.events.length-5000);
    },
    close
  });
}
export function runtimeSecret(dir){
  const path=join(dir,'account-secret.bin');
  if(!existsSync(path))atomicPrivate(path,randomBytes(32));
  const content=readPrivate(path,32);
  if(content.length!==32)throw new Error('Invalid account secret');
  return content;
}
