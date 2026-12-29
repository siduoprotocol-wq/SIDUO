// Existing administrator session/header protocol, mixed SO orders only.
// This candidate returns a wallet plan after exact original review authorization,
// and never sends a transaction, moves tokens or requests a private key.
import {allowancePlan,collectAllowanceReviewState} from './allowance-proof.mjs';
const oid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const addr=/^0x[0-9a-f]{40}$/;const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
export function makeAllowanceReviewHandler({origin,enabled=false,verifySession,rpc,nodes,readReview=collectAllowanceReviewState,pins,prepareRefund}){
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'apikey, content-type, x-siduo-shop-session','Cache-Control':'no-store',Vary:'Origin'};
 const response=(code,value)=>Response.json({...value,paymentAllowed:false,executionAllowed:false},{status:code,headers});
 return async req=>{
  if(req.headers.get('origin')!==origin)return response(403,{error:'ORIGIN'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST'||enabled!==true)return response(410,{status:'closed'});
  try{
   const session=await verifySession(req.headers.get('x-siduo-shop-session'));
   if(!session||!addr.test(session.actor)||session.actor!==pins.reviewer)return response(401,{error:'SESSION_REQUIRED'});
   if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return response(400,{error:'INPUT'});
   const raw=await req.text();if(raw.length>1024)return response(400,{error:'INPUT'});
   const b=JSON.parse(raw);
   if(exact(b,'op')&&b.op==='list'){const orders=await rpc('reviewer_orders_v4',[session.actor]);return Array.isArray(orders)?response(200,{orders}):response(403,{error:'ORDER'});}
   if(exact(b,'kind,op,order,tx_hash')&&b.op==='receipt'&&oid.test(b.order)&&['delivery_reviewed','refund_reviewed'].includes(b.kind)&&/^0x[0-9a-f]{64}$/.test(b.tx_hash)){const result=await rpc('reviewer_receipt_hint_v4',[session.actor,b.order,b.kind,b.tx_hash]);return ['queued','existing','verified'].includes(result)?response(200,{status:result}):response(409,{error:'RECEIPT_PENDING'});}
   if(exact(b,'op,order')&&b.op==='prepare_refund'&&oid.test(b.order)){
    if(typeof prepareRefund!=='function')return response(409,{error:'REFUND_NOT_READY'});
    const ctx=await rpc('reviewer_refund_context_v4',[session.actor,b.order]);
    if(!ctx||ctx.orderId!==b.order||ctx.manifest?.reviewer!==session.actor)return response(409,{error:'REFUND_NOT_READY'});
    const plan=await prepareRefund({ctx,actor:session.actor,nodes});
    if(!plan||plan.orderId!==b.order||plan.secondReviewRequired!==false||plan.executionAllowed!==false||plan.plan?.to!==pins.registry||plan.plan?.from!==pins.reviewer)return response(409,{error:'VERIFY_FIRST'});
    return response(200,plan);
   }
   if(!exact(b,'op,order')||b.op!=='prepare' || !oid.test(b.order))return response(400,{error:'INPUT'});
   const ctx=await rpc('reviewer_context_v4',[session.actor,b.order]);
   if(!ctx||ctx.orderId!==b.order||ctx.state!=='received'||ctx.asset!=='SO'||ctx.reviewer!==session.actor||ctx.executionAllowed!==false||ctx.rewardSourceDistinct!==true||ctx.originalDeliveryVerified!==true)return response(409,{error:'NOT_READY'});
   for(const k of ['contract','source','token','registry','reviewer','contractCodeHash','tokenCodeHash','registryCodeHash'])if(ctx[k]!==pins[k])return response(409,{error:'PIN_MISMATCH'});
   const plan=allowancePlan({order:{asset:'SO',mode:'mixed_v4',orderId:ctx.orderId,orderKey:ctx.orderKey,snapshotHash:ctx.snapshotHash,seller:ctx.seller,buyer:ctx.buyer,creditNetRaw:ctx.amountRaw,rewardReserveRevision:ctx.revision},config:{...pins,chain:56,revision:ctx.revision,perOrderRaw:ctx.capRaw,executionAllowed:false}});
   const verified=await readReview({plan,manifest:ctx.manifest,payment:ctx.paymentProof,delivery:ctx.deliveryProof,nodes});
   if(verified.reviewDigest!==plan.reviewDigest||verified.reviewTx?.from!==pins.reviewer||verified.reviewTx?.to!==pins.registry||verified.reviewTx?.value!=='0x0'||verified.secondReviewRequired!==false)return response(409,{error:'VERIFY_FIRST'});
   const result=await rpc('reviewer_authorize_v4',[session.actor,b.order,plan.reviewDigest]);
   if(!['approved_candidate','existing'].includes(result))return response(409,{error:'REVIEW_NOT_RECORDED'});
   return response(200,{status:'review_prepared',orderId:b.order,orderKey:ctx.orderKey,snapshotHash:ctx.snapshotHash,vault:ctx.manifest.vault,walletRaw:ctx.walletRaw,creditRaw:ctx.creditRaw,reviewDigest:plan.reviewDigest,plan:verified.reviewTx,reviewDataHash:verified.reviewDataHash,secondReviewRequired:false});
  }catch{return response(409,{error:'VERIFY_FIRST'});}
 };
}
