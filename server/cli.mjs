import {createRuntime} from './runtime.mjs';
import {provisionEditions} from './registry-provision.mjs';
import {backupLocal,restoreLocal,recoverLocal} from './backup.mjs';

const [verb,dir,arg]=process.argv.slice(2);
async function passwordFromStdin(){
  // Read only from stdin. Never accept passwords/keys as CLI arguments.
  if(process.stdin.isTTY)throw new Error('Pipe a password from a no-echo prompt via stdin; see the starter commands in docs.');
  let count=0;const buffers=[];
  for await(const part of process.stdin){count+=part.length;if(count>4096)throw new Error('Input is too large');buffers.push(part);}
  const bytes=Buffer.concat(buffers);
  try{
    const value=bytes.toString('utf8').replace(/\r?\n$/,'');
    if(!value||/[\r\n]/.test(value))throw new Error('Supply one password on stdin');
    return value;
  }finally{bytes.fill(0);for(const buffer of buffers)buffer.fill(0);}
}
try{
  if(!verb||!dir)throw new Error('Use serve|bootstrap|provision|backup|restore|recover-local <external-state-dir> [argument]');
  if(verb==='backup')console.log(backupLocal(dir,arg,await passwordFromStdin()));
  else if(verb==='restore')console.log(restoreLocal(arg,dir,await passwordFromStdin()));
  else if(verb==='recover-local')console.log(await recoverLocal(dir,arg));
  else if(['serve','bootstrap','provision'].includes(verb)){
    const runtime=createRuntime(dir);
    try{
      if(verb==='serve'){
        const url=await runtime.start(arg===undefined?4187:Number(arg));console.log('Gravity Field local test: '+url+'/account/');
        await new Promise(resolve=>{for(const signal of ['SIGINT','SIGTERM'])process.once(signal,resolve);});
      }else if(verb==='bootstrap'){
        const actor=await runtime.accounts.bootstrap({username:arg,password:await passwordFromStdin()});
        console.log('Local administrator created:',actor.username,'— enroll TOTP before using admin functions.');
      }else{
        const result=await provisionEditions(runtime.registry);
        console.log('Verified local editions:',result);
      }
    }finally{await runtime.close();}
  }else throw new Error('Unknown local command');
}catch(e){
  console.error('Gravity local:',e.code??e.message);process.exitCode=1;
}
