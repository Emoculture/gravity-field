/** Product policy only. Importing the SDK never triggers license checks. */
export const GRAVITY_FEATURES=Object.freeze({
  glass:'free',components:'free',motion:'free',idle:'free',ripple:'free',sdk:'free',themes:'free',studio:'free',
  fusion:'pro',depth:'pro',advancedLight:'pro',advancedMorph:'pro',audio:'pro',desktop:'pro',particles:'pro',
  fullStudio:'pro',customMaterials:'pro',advancedInspector:'pro'
});

function fromBase64URL(text){
  if(!/^[A-Za-z0-9_-]+$/.test(text))throw new Error('Invalid encoding');
  const bytes=atob(text.replaceAll('-','+').replaceAll('_','/'));
  if(btoa(bytes).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')!==text)
    throw new Error('Non-canonical encoding');
  return Uint8Array.from(bytes,c=>c.charCodeAt(0));
}
const known=id=>typeof id==='string'&&Object.hasOwn(GRAVITY_FEATURES,id);
const now=()=>Math.floor(Date.now()/1000);
const validTime=claim=>claim&&Number.isSafeInteger(claim.iat)&&Number.isSafeInteger(claim.exp)
  &&claim.iat>=0&&claim.iat<=now()&&claim.exp>now();

/**
 * Local preview never grants a production entitlement. No storage, telemetry,
 * payment provider, test secret, remote key discovery or unsigned override.
 * Use a trusted backend to authorize every protected operation separately.
 */
export function createGravityEntitlements({preview=false,publicKey,audience,subject}={}){
  let claim=null,attempt=0,evaluation=preview===true;
  function pro(){
    if(!validTime(claim))claim=null;
    return claim!==null;
  }
  const can=id=>known(id)&&(GRAVITY_FEATURES[id]==='free'||pro());
  async function verify(token){
    const sequence=++attempt;
    claim=null;
    const subtle=globalThis.crypto?.subtle;
    if(!subtle||publicKey?.type!=='public'||publicKey.algorithm?.name!=='ECDSA'||
      publicKey.algorithm.namedCurve!=='P-256'||!Array.isArray(publicKey.usages)||!publicKey.usages.includes('verify')||
      typeof audience!=='string'||!audience.trim()||typeof subject!=='string'||!subject.trim()||
      typeof token!=='string'||token.length>4096)return false;
    try{
      const parts=token.split('.');
      if(parts.length!==2)return false;
      const signature=fromBase64URL(parts[1]);
      if(signature.length!==64)return false;
      const signed=new TextEncoder().encode('gravity-field:v1.'+parts[0]);
      const ok=await subtle.verify({name:'ECDSA',hash:'SHA-256'},publicKey,signature,signed);
      if(!ok||sequence!==attempt)return false;
      const payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(fromBase64URL(parts[0])));
      if(payload?.v!==1||payload.plan!=='pro'||payload.aud!==audience||
        payload.sub!==subject||!validTime(payload))return false;
      claim={iat:payload.iat,exp:payload.exp};
      return true;
    }catch{return false;}
  }
  return Object.freeze({
    get tier(){return pro()?'pro':evaluation?'preview':'free';},
    can,
    allowsPreview:id=>can(id)||(evaluation&&known(id)),
    setPreview(enabled){evaluation=enabled===true;},
    verify,
    clear(){attempt++;claim=null;evaluation=false;}
  });
}
