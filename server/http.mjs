import {createServer} from 'node:http';
import {createReadStream,statSync} from 'node:fs';
import {extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {error} from './storage.mjs';

const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
const views=join(root,'apps/licensing-console');
const CONTENT={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
const SESSION='gravity_session', ADMIN_ROLES=new Set(['admin','support','licensor']);
const PRODUCT=new Set(['pro-sdk']);
const safeId=(v)=>typeof v==='string'&&/^[\w.:-]{1,120}$/.test(v);
function headers(res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), display-capture=()');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'");
}
function reply(res,data,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data??{}));}
function sessionToken(req){
  const values=(req.headers.cookie??'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(SESSION+'='));
  if(values.length!==1)return null;
  const token=values[0].slice(SESSION.length+1);return /^[A-Za-z0-9_-]{32,160}$/.test(token)?token:null;
}
function cookie(res,token,expiresAt){
  const max=token?Math.max(1,Math.min(86400,Math.floor((expiresAt-Date.now())/1000)||1)):0;
  res.setHeader('Set-Cookie',SESSION+'='+(token??'')+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+max);
}
export function createRateLimiter({limit=240,windowMs=60000,maxKeys=512,now=Date.now}={}){
  const items=new Map();
  return key=>{
    const time=now();let row=items.get(key);
    if(row&&row.until<=time){items.delete(key);row=null;}
    if(!row){
      if(items.size>=maxKeys){for(const [id,value] of items)if(value.until<=time)items.delete(id);}
      if(items.size>=maxKeys)return false;
      row={used:0,until:time+windowMs};items.set(key,row);
    }
    return ++row.used<=limit;
  };
}
async function body(req,origin){
  if(req.headers.origin!==origin||req.headers['x-gravity-request']!=='1'||req.headers['sec-fetch-site']==='cross-site')throw error(403,'origin_rejected');
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))throw error(415,'use_json');
  const length=Number(req.headers['content-length']??0);
  if(!Number.isSafeInteger(length)||length<0||length>32768)throw error(413,'body_limit');
  const chunks=[];let size=0;
  for await(const buf of req){size+=buf.length;if(size>32768)throw error(413,'body_limit');chunks.push(buf);}
  let value;try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw error(400,'bad_json');}
  if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).length>20||['__proto__','constructor','prototype'].some(x=>Object.hasOwn(value,x)))throw error(400,'bad_json');
  return value;
}
const publicActor=a=>a?{id:a.id,username:a.username,role:a.role}:null;
function serve(req,res,pathname,actor){
  let file=null;
  if(pathname==='/'){res.writeHead(303,{Location:'/account/'});res.end();return true;}
  if(pathname==='/account' || pathname==='/account/')file=join(views,'account.html');
  if(pathname==='/admin'||pathname==='/admin/'){
    if(!actor){res.writeHead(303,{Location:'/account/'});res.end();return true;}
    if(!ADMIN_ROLES.has(actor.role))throw error(403,'forbidden');
    file=join(views,'admin.html');
  }
  if(pathname==='/mark.svg')file=join(root,'mark.svg');
  if(/^\/(lib\/[a-z0-9-]+\.js|console\/[a-z0-9-]+\.(?:css|mjs))$/.test(pathname)){
    file=pathname.startsWith('/lib/')?join(root,pathname.slice(1)):join(views,pathname.slice('/console/'.length));
  }
  if(!file)return false;
  try{
    const st=statSync(file);if(!st.isFile()||!file.startsWith(root+sep))throw error(404,'not_found');
    res.writeHead(200,{'Content-Type':CONTENT[extname(file)]??'application/octet-stream','Content-Length':st.size});
    if(req.method==='HEAD'){res.end();return true;}
    const stream=createReadStream(file);stream.on('error',()=>res.destroy());stream.pipe(res);return true;
  }catch{throw error(404,'not_found');}
}

export function createGravityHttp({store,accounts,licensing,registry,commerce,rateOptions={} }){
  const general=createRateLimiter(rateOptions.general??{});
  const authRate=createRateLimiter(rateOptions.auth??{limit:22,windowMs:60000});
  const activationRate=createRateLimiter(rateOptions.activation??{limit:26,windowMs:60000});
  function requireActor(actor){if(!actor)throw error(401,'login_required');return actor;}
  function requireAdmin(actor,roles=['admin']){
    requireActor(actor);
    if(!roles.includes(actor.role))throw error(403,'forbidden');
    if(!accounts.account(actor).twoFactor)throw error(403,'admin_2fa_required');
  }
  const server=createServer({requestTimeout:12000,headersTimeout:8000,keepAliveTimeout:3000,maxHeaderSize:8192},async(req,res)=>{
    headers(res);
    try{
      const address=server.address(), origin='http://127.0.0.1:'+address?.port;
      if(req.headers.host!==origin.slice(7)||req.socket.remoteAddress!=='127.0.0.1')throw error(403,'loopback_only');
      if(!['GET','HEAD','POST'].includes(req.method))throw error(405,'method_not_allowed');
      const raw=req.url??'';
      if(raw.length>1024||!raw.startsWith('/')||raw.startsWith('//')||raw.includes('\\'))throw error(400,'bad_path');
      const url=new URL(raw,origin);
      const path=url.pathname;
      const token=sessionToken(req);
      const actor=token?await accounts.authenticate(token):null;
      if(!path.startsWith('/api/')){
        if(req.method!=='POST'&&serve(req,res,path,actor))return;
        throw error(404,'not_found');
      }
      if(!general(actor?.id??'anonymous'))throw error(429,'rate_limited');
      if(req.method==='HEAD')throw error(405,'method_not_allowed');
      let input;
      if(req.method==='POST')input=await body(req,origin);
      if(req.method==='GET'){
        if(path==='/api/session')return reply(res,{actor:publicActor(actor)});
        requireActor(actor);
        if(path==='/api/account')return reply(res,{account:await accounts.account(actor),teams:(await accounts.listTeams(actor)).map(t=>accounts.team(actor,t.id)),...(await licensing.list({id:actor.id,role:'user'})),packages:await registry.list(actor),...(await commerce.list(actor))});
        if(path==='/api/license/pins')return reply(res,{keys:await licensing.pins()});
        if(path==='/api/license/revocation'){
          if(!activationRate(actor.id))throw error(429,'rate_limited');
          return reply(res,await licensing.revocation(actor));
        }
        if(path==='/api/registry/pins')return reply(res,{keys:await registry.pins()});
        if(path==='/api/commerce/catalog')return reply(res,await commerce.catalog());
        if(path==='/api/admin'){
          requireAdmin(actor,[...ADMIN_ROLES]);
          const users=actor.role==='licensor'?[]:await accounts.listUsers(actor);
          const subjects=actor.role==='support'?[]:[
            ...Object.values(store.state.accounts.users).filter(x=>!x.disabled).map(x=>({id:x.id,kind:'individual',name:x.username})),
            ...Object.values(store.state.accounts.teams).map(x=>({id:x.id,kind:'team',name:x.name}))
          ];
          const orders=actor.role==='admin'?Object.values(store.state.commerce.orders).sort((a,b)=>b.createdAt-a.createdAt).slice(0,100):[];
          const stats=actor.role==='support'?{}:await licensing.stats(actor);
          const licenses=actor.role==='support'?[]:(await licensing.adminList(actor)).licenses;
          const products=actor.role==='admin'?[...PRODUCT]:[];
          return reply(res,{users,subjects,orders,stats,licenses,events:store.state.events.slice(-80).reverse(),products});
        }
        throw error(404,'not_found');
      }
      if(path==='/api/auth/login'||path==='/api/auth/register'){
        // Separate global bucket so rotating usernames cannot skip the limit.
        if(!authRate('auth')||!authRate('handle:'+(typeof input.username==='string'?input.username:'').trim().toLowerCase().slice(0,40)))throw error(429,'rate_limited');
        const result=await (path.endsWith('/login')?accounts.login(input):accounts.register(input));
        if(token)await accounts.logout(token);
        cookie(res,result.token,result.expiresAt);
        return reply(res,{actor:publicActor(result.actor)},path.endsWith('/register')?201:200);
      }
      requireActor(actor);
      if(path.startsWith('/api/admin/'))requireAdmin(actor,['/api/admin/issue','/api/admin/revoke','/api/admin/reissue'].includes(path)?['admin','licensor']:['admin']);
      if((path.startsWith('/api/license/')||path.startsWith('/api/registry/')||path.startsWith('/api/auth/2fa/'))&&!activationRate(actor.id))throw error(429,'rate_limited');
      let result;
      switch(path){
        case '/api/auth/logout': await accounts.logout(token);cookie(res,null,0);break;
        case '/api/auth/2fa/start':result=await accounts.beginTotp(actor);break;
        case '/api/auth/2fa/confirm':
          result=await accounts.confirmTotp(actor,input);
          {const next=await accounts.rotateSession(token);cookie(res,next.token,next.expiresAt);}
          break;
        case '/api/auth/2fa/disable':
          if(ADMIN_ROLES.has(actor.role))throw error(403,'admin_2fa_required');
          result=await accounts.disableTotp(actor,input);break;
        case '/api/team':result=await accounts.createTeam(actor,input);break;
        case '/api/team/member':result=await accounts.addMember(actor,input.teamId,input);break;
        case '/api/team/remove':result=await accounts.removeMember(actor,input.teamId,input.userId);break;
        case '/api/team/role':result=await accounts.setMemberRole(actor,input.teamId,input.userId,input);break;
        case '/api/team/transfer':result=await accounts.transferTeam(actor,input.teamId,input);break;
        case '/api/license/challenge':result=await licensing.challenge(actor,input);break;
        case '/api/license/activate':result=await licensing.activate(actor,input);break;
        case '/api/license/deactivate':result=await licensing.deactivate(actor,input);break;
        case '/api/registry/token':result=await registry.issue(actor,input);break;
        case '/api/registry/download':{
          const asset=await registry.consume(actor,input);
          if(!Buffer.isBuffer(asset.bytes)||!/^[-a-zA-Z0-9_.]+$/.test(asset.filename))throw error(500,'internal_error');
          res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':asset.bytes.length,'Content-Disposition':'attachment; filename="'+asset.filename+'"','X-Gravity-Digest':asset.digest,'X-Gravity-Signature':asset.signature,'X-Gravity-Key-Id':asset.keyId});
          return res.end(asset.bytes);
        }
        case '/api/commerce/trial':result=await commerce.startTrial(actor,input);break;
        case '/api/commerce/order':result=await commerce.createOrder(actor,input);break;
        case '/api/commerce/cancel':result=await commerce.cancelSubscription(actor,input);break;
        case '/api/admin/issue':{
          const id=input.subjectId;
          if(!safeId(id)||!(input.kind==='individual'?accounts.userExists(id):accounts.teamExists(id)))throw error(400,'subject_not_found');
          result=await licensing.issue(actor,input);break;
        }
        case '/api/admin/revoke':result=await licensing.revoke(actor,input);break;
        case '/api/admin/reissue':result=await licensing.reissue(actor,input);break;
        case '/api/admin/rotate':result=await licensing.rotate(actor,input);break;
        case '/api/admin/retired-pin':result=await licensing.disableRetiredPin(actor,input);break;
        case '/api/admin/user-role':result=await accounts.setRole(actor,input.id,input);break;
        case '/api/admin/user-disabled':result=await accounts.setDisabled(actor,input.id,input);break;
        case '/api/admin/order':result=await commerce.settleSandbox(actor,input);break;
        case '/api/admin/product':{
          const {id,packageId,allowed}=input;
          if(!safeId(id)||!accounts.userExists(id)||!PRODUCT.has(packageId)||typeof allowed!=='boolean')throw error(400,'invalid_product_access');
          store.mutate(s=>{s.productAccess??={};s.productAccess[id]??={};s.productAccess[id][packageId]=allowed;store.audit(actor,'product.access',id);});
          result={id,packageId,allowed};break;
        }
        default:throw error(404,'not_found');
      }
      reply(res,result);
    }catch(e){
      if(res.headersSent){res.destroy();return;}
      const status=Number.isInteger(e?.status)&&e.status>=400&&e.status<=599?e.status:500;
      if(status>=500){console.warn('Gravity local HTTP failed', e?.name??'Error');}
      reply(res,{error:status<500&&safeId(e?.code)?e.code:'internal_error'},status);
    }
  });
  return server;
}
