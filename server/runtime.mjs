import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {openStore,runtimeSecret} from './storage.mjs';
import {createAccounts} from './accounts.mjs';
import {createLicensing} from './licensing.mjs';
import {createRegistry} from './registry.mjs';
import {createCommerce} from './commerce.mjs';
import {createGravityHttp} from './http.mjs';

export function createRuntime(path,{now=Date.now,rateOptions,allowQuarantine=false}={}){
  const store=openStore(path);
  try{
    if(!allowQuarantine&&existsSync(join(store.path,'RECOVERY_REQUIRED')))throw new Error('Restored data is quarantined. Run recover-local offline.');
    if(store.state.accounts&&!existsSync(join(store.path,'account-secret.bin')))throw new Error('Account vault missing; restore matching data and keys');
    if(Object.keys(store.state.registry?.packages??{}).length&&!existsSync(join(store.path,'registry-keys','registry-ed25519.pem')))throw new Error('Registry key missing; restore matching data and keys');
    const epoch=()=>Math.floor(now()/1000);
    let licensing;
    const accounts=createAccounts(store,{now,secret:runtimeSecret(store.path),
      onDetach:(actor,info)=>licensing.detachInTransaction(actor,info),
      onDisable:(actor,info)=>licensing.disableAccountInTransaction(actor,info)});
    licensing=createLicensing(store,{keyDir:join(store.path,'signature-keys'),now:epoch,
      isTeamMember:(actor,teamId)=>accounts.hasTeamPermission(actor,teamId)});
    const registry=createRegistry(store,{directory:join(store.path,'packages'),keyDir:join(store.path,'registry-keys'),now:epoch,
      hasEntitlement:actor=>accounts.userExists(actor.id)&&store.state.productAccess?.[actor.id]?.['pro-sdk']!==false&&licensing.hasEntitlement(actor)});
    const commerce=createCommerce(store,{now:epoch});
    const server=createGravityHttp({store,accounts,licensing,registry,commerce,rateOptions});
    return {store,accounts,licensing,registry,commerce,server,
      async start(port=4187){
        if(!Number.isInteger(port)||port<0||port>65535)throw new Error('Invalid local port');
        if(existsSync(join(store.path,'RECOVERY_REQUIRED')))throw new Error('Recovery quarantine is active');
        await new Promise((ok,no)=>{
          server.once('error',no);server.listen({port,host:'127.0.0.1'},()=>{server.off('error',no);ok();});
        });
        return 'http://127.0.0.1:'+server.address().port;
      },
      async close(){
        try{if(server.listening)await new Promise((ok,no)=>server.close(e=>e?no(e):ok()));}
        finally{store.close();}
      }
    };
  }catch(e){store.close();throw e;}
}
