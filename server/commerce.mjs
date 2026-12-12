import {randomUUID} from 'node:crypto';

const DAY=86400;
const MAX_PENDING=5;
const PLANS=Object.freeze({
  free: Object.freeze({id:'free',name:'Free',price:null,product:'free'}),
  'pro-individual': Object.freeze({id:'pro-individual',name:'Pro Individual',price:null,product:'pro'}),
  'pro-team': Object.freeze({id:'pro-team',name:'Pro Team',price:null,product:'pro'})
});
const epoch=()=>Math.floor(Date.now()/1000);
const own=(map,key)=>Object.hasOwn(map,key)?map[key]:undefined;
const fail=(status,code)=>Object.assign(new Error(code),{status,code});

/** Interface for a future payment provider. Only a deterministic adapter with
 * no network, money, or effects beyond the sandbox is wired in this version. */
export function createSandboxPaymentAdapter(){
  return Object.freeze({
    mode:'sandbox',
    settle({orderId,status}){
      if(!['approved','declined'].includes(status))throw fail(400,'invalid_sandbox_result');
      return {orderId,status,reference:'sandbox-'+randomUUID()};
    }
  });
}

export function createCommerce(store,{now=epoch}={}){
  if(!store.state.commerce)store.mutate(()=>{store.state.commerce={orders:{},subscriptions:{},trials:{}};});
  const data=()=>store.state.commerce, sandbox=createSandboxPaymentAdapter();
  function authenticated(actor){
    if(typeof actor?.id!=='string'||!actor.id.length||actor.id.length>128||!['user','support','licensor','admin','license-admin','license_admin'].includes(actor.role))
      throw fail(401,'authentication_required');
    return actor.id;
  }
  function proPlan(id){
    const plan=own(PLANS,id);
    if(plan?.product!=='pro')throw fail(400,'invalid_plan');
    return plan;
  }
  const ownRows=(bucket,id)=>Object.values(bucket).filter(row=>row.actorId===id);
  const recent=rows=>rows.sort((a,b)=>b.createdAt-a.createdAt).slice(0,100).map(row=>({...row}));
  const current=sub=>!sub.cancelledAt&&sub.expiresAt>now();
  return Object.freeze({
    catalog:()=>({mode:'sandbox',pricesConfigured:false,plans:Object.values(PLANS).map(p=>({...p}))}),
    list(actor){
      const actorId=authenticated(actor);
      const trial=own(data().trials,actorId);
      return {mode:'sandbox',orders:recent(ownRows(data().orders,actorId)),subscriptions:recent(ownRows(data().subscriptions,actorId)),trial:trial?{...trial,active:trial.expiresAt>now()}:null};
    },
    createOrder(actor,{plan}={}){
      const actorId=authenticated(actor);
      const definition=proPlan(plan), createdAt=now();
      let order;
      store.mutate(()=>{
        const orders=ownRows(data().orders,actorId);
        if(orders.filter(o=>o.status==='pending').length>=MAX_PENDING||orders.length>=100)throw fail(429,'order_limit');
        if(orders.some(o=>o.plan===definition.id&&o.status==='pending'))throw fail(409,'order_already_pending');
        if(ownRows(data().subscriptions,actorId).some(s=>s.plan===definition.id&&current(s)))throw fail(409,'subscription_already_active');
        order={id:randomUUID(),actorId,plan:definition.id,status:'pending',createdAt,mode:'sandbox'};
        data().orders[order.id]=order;
        store.audit(actor,'commerce.order_created',order.id);
      });
      return {...order};
    },
    startTrial(actor,{plan}={}){
      const actorId=authenticated(actor);
      const definition=proPlan(plan);
      const createdAt=now();
      let trial;
      store.mutate(()=>{
        if(own(data().trials,actorId))throw fail(409,'trial_already_used');
        trial={id:randomUUID(),actorId,plan:definition.id,createdAt,expiresAt:createdAt+7*DAY,mode:'sandbox',accessGranted:false};
        // Explicit data property so arbitrary string identities never invoke prototype setters.
        Object.defineProperty(data().trials,actorId,{value:trial,enumerable:true,configurable:true,writable:true});
        store.audit(actor,'commerce.trial_started',trial.id);
      });
      return {...trial,active:true};
    },
    cancelSubscription(actor,{subscriptionId}={}){
      const id=authenticated(actor);
      const sub=own(data().subscriptions,subscriptionId);
      if(!sub||sub.actorId!==id)throw fail(404,'subscription_unavailable');
      if(!sub.cancelledAt)store.mutate(()=>{sub.cancelledAt=Math.max(now(),1);store.audit(actor,'commerce.subscription_cancelled',sub.id);});
      return {...sub};
    },
    settleSandbox(actor,{orderId,status}={}){
      authenticated(actor);
      if(actor.role!=='admin')throw fail(403,'administrator_required');
      const order=own(data().orders,orderId);
      if(!order)throw fail(404,'order_unavailable');
      if(!['approved','declined'].includes(status))throw fail(400,'invalid_sandbox_result');
      if(order.status!=='pending'){
        if(order.status!==status)throw fail(409,'order_already_settled');
        return {...order};
      }
      const result=sandbox.settle({orderId:order.id,status}), createdAt=now();
      store.mutate(()=>{
        order.status=result.status;order.settledAt=createdAt;order.sandboxReference=result.reference;
        if(status==='approved'){
          const id=randomUUID();
          data().subscriptions[id]={id,actorId:order.actorId,plan:order.plan,orderId:order.id,createdAt,
            expiresAt:createdAt+30*DAY,cancelledAt:null,mode:'sandbox',accessGranted:false};
          order.subscriptionId=id;
        }
        store.audit(actor,'commerce.order_'+status,order.id);
      });
      return {...order};
    },
    // A sandbox order, subscription or trial is never a Pro entitlement.
    hasProduct(actor,product){authenticated(actor);return product==='free';}
  });
}
