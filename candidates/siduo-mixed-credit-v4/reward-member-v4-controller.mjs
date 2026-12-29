// Candidate member route; not deployed. Existing wallet auth and original V3 intake remain authoritative.
const wallet=/^0x[0-9a-f]{40}$/;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const raw=/^[1-9][0-9]{0,38}$/;
const hash=/^0x[0-9a-f]{64}$/;
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys;
const quoteArgs=(b)=>uuid.test(b.listing)&&uuid.test(b.request)&&Number.isInteger(b.units)&&b.units>=1&&b.units<=100&&typeof b.credit_raw==='string'&&raw.test(b.credit_raw);
async function requestOrderId(actor,request){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('SIDUO:MALL:MIXED:REQUEST:4:'+actor+':'+request));const h=Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('').slice(0,32);return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20)}
function buyerView(q){if(!q||!raw.test(q.grossRaw)||!raw.test(q.creditRaw)||!raw.test(q.walletRaw)||BigInt(q.grossRaw)!==BigInt(q.creditRaw)+BigInt(q.walletRaw))throw Error('bad quote');return {grossRaw:q.grossRaw,creditRaw:q.creditRaw,walletRaw:q.walletRaw}}
export function makeRewardMemberV4Controller({origin,enabled=false,verifyMember,rpc,readOrdinaryGate,wakeQuote,walletAction}){
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'apikey, content-type, x-siduo-shop-session','Cache-Control':'no-store',Vary:'Origin'};
 const reply=(status,v)=>Response.json({...v,paymentAllowed:false,executionAllowed:false},{status,headers});
 return async req=>{
  if(req.headers.get('origin')!==origin)return reply(403,{error:'ORIGIN'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST'||enabled!==true)return reply(410,{status:'closed'});
  try{
   const s=await verifyMember(req.headers.get('x-siduo-shop-session'));
   if(!s||!wallet.test(s.actor))return reply(401,{error:'SESSION_REQUIRED'});
   if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return reply(400,{error:'INPUT'});
   const str=await req.text();if(str.length>2048)return reply(400,{error:'INPUT'});const b=JSON.parse(str);
   if(!((['status','orders'].includes(b?.op)&&exact(b,'op'))||
        (b?.op==='order'&&exact(b,'op,order')&&uuid.test(b.order))||
        (b?.op==='preview'&&exact(b,'credit_raw,listing,op,request,units')&&quoteArgs(b))||
        (b?.op==='reserve'&&exact(b,'credit_raw,expected_gross,expected_wallet,listing,op,request,units')&&quoteArgs(b)&&raw.test(b.expected_gross)&&raw.test(b.expected_wallet))||
        (b?.op==='delivery'&&exact(b,'op,order,tracking')&&uuid.test(b.order)&&(b.tracking===null||typeof b.tracking==='string'&&b.tracking.length<=128))||
        (b?.op==='wallet'&&exact(b,'action,op,order')&&uuid.test(b.order)&&['pay','accept','refund'].includes(b.action))||
        (b?.op==='receipt'&&exact(b,'kind,op,order,tx_hash')&&uuid.test(b.order)&&['order_payment','delivery_accepted','refund_requested','cancelled'].includes(b.kind)&&hash.test(b.tx_hash))))return reply(400,{error:'INPUT'});
   if(b.op==='orders'){const orders=await rpc('member_orders_v4',[s.actor]);return Array.isArray(orders)?reply(200,{orders}):reply(403,{error:'READ_DENIED'});}
   const gate=await rpc('member_gate_v4',[s.actor]);if(!gate)return reply(403,{error:'NO_MEMBER_PERMISSION'});
   if(gate.status!=='available'||gate.enabled!==true||gate.executionAllowed!==false)return reply(b.op==='status'?200:410,{status:'closed',enabled:false});
   if(b.op==='status')return reply(200,{status:'available',enabled:true,intakeAvailable:gate.intakeAvailable===true,creditAvailableRaw:/^(0|[1-9][0-9]{0,38})$/.test(gate.creditAvailableRaw??'')?gate.creditAvailableRaw:'0'});
   if(b.op==='order'){let q=await rpc('member_order_context_v4',[s.actor,b.order]);if(!q||q.orderId!==b.order||![q.buyer,q.seller].includes(s.actor))return reply(404,{error:'ORDER'});
    const isSeller=q.seller===s.actor;
    // Buyer sees actual payable amount, not the seller's estimated platform fee.
    return reply(200,{order:{orderId:q.orderId,state:q.state,role:isSeller?'seller':'buyer',...buyerView(q),...(isSeller?{feeRaw:q.feeRaw,sellerNetRaw:q.sellerNetRaw,walletNetRaw:q.walletNetRaw,creditNetRaw:q.creditNetRaw}:{})}});
   }
   if(b.op==='wallet'){
    if(typeof walletAction!=='function')return reply(409,{error:'WALLET_NOT_READY'});
    const ctx=await rpc('member_wallet_context_v4',[s.actor,b.order,b.action]);
    if(!ctx||ctx.orderId!==b.order||ctx.buyer!==s.actor)return reply(409,{error:'NOT_READY'});
    const plan=await walletAction({ctx,actor:s.actor,action:b.action});
    if(!plan||plan.orderId!==b.order||plan.executionAllowed!==false||plan.action!==b.action)return reply(409,{error:'VERIFY_FIRST'});
    return reply(200,plan);
   }
   if(b.op==='delivery'){const r=await rpc('member_delivery_v4',[s.actor,b.order,b.tracking]);return r?reply(200,r):reply(409,{error:'NOT_READY'});}
   if(b.op==='receipt'){const r=await rpc('member_receipt_hint_v4',[s.actor,b.order,b.kind,b.tx_hash]);return ['queued','existing','verified'].includes(r)?reply(200,{status:r}):reply(409,{error:'RECEIPT_PENDING'});}
   const recover=async()=>{
    const id=await requestOrderId(s.actor,b.request),prior=await rpc('member_order_context_v4',[s.actor,id]);
    if(prior){
     if(prior.orderId!==id||prior.buyer!==s.actor||prior.listingId!==b.listing||prior.requestId!==b.request||String(prior.units)!==String(b.units)||prior.creditRaw!==b.credit_raw)return reply(409,{error:'REQUEST_CONFLICT'});
     const old=buyerView(prior);if(old.grossRaw!==b.expected_gross||old.walletRaw!==b.expected_wallet)return reply(409,{error:'REQUEST_CONFLICT'});
     if(prior.state==='reserved')try{await wakeQuote(prior.orderId)}catch{}
     return reply(200,{status:prior.state==='reserved'?'registration_pending':'existing',orderId:id,orderState:prior.state,...old});
    }
    return null;
   };
   if(b.op==='reserve'){const prior=await recover();if(prior)return prior;}
   if(gate.intakeAvailable!==true)return reply(409,{error:'CREDIT_INTAKE_UNAVAILABLE'});
   const regular=await readOrdinaryGate(s.actor);if(!regular||regular.member!==s.actor||regular.intakeAllowed!==true||!uuid.test(regular.epoch)||!String(regular.revision).match(/^[1-9][0-9]*$/))return reply(410,{status:'closed',enabled:false});
   const p=[s.actor,b.listing,b.request,b.units,b.credit_raw,regular.epoch,String(regular.revision)];
   const preview=await rpc('member_preview_v4',p);
   if(!preview||preview.status!=='preview_candidate'||preview.executionAllowed!==false||!uuid.test(preview.orderId))return reply(409,{error:'QUOTE_UNAVAILABLE'});
   const view=buyerView(preview);
   if(b.op==='preview')return reply(200,{status:'preview',...view});
   if(view.grossRaw!==b.expected_gross||view.walletRaw!==b.expected_wallet)return reply(409,{error:'QUOTE_CHANGED',...view});
   const created=await rpc('member_reserve_v4',[...p,preview.base,preview.sellerConsentRevision,preview.rewardReserveRevision,preview.creditPolicyRevision]);
   if(!created||!['reserved_candidate','existing'].includes(created.status)||created.orderId!==preview.orderId){return await recover()??reply(409,{error:'ORDER_NOT_RESERVED'});}
   // Any lost quote wake is recovered by same durable order; never generate a second order/permit.
   try{await wakeQuote(created.orderId)}catch{}
   return reply(200,{status:'registration_pending',orderId:created.orderId,...view});
  }catch{return reply(409,{error:'VERIFY_FIRST'});}
 };
}
