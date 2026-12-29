// Closed V4 receipt adapter; reuses existing independently verified V3 lifecycle primitive.
// Neither source nor operator private keys/signatures are read; no send methods.
import {observeMixedRegistration,observeMixedWalletEvent} from './permit.mjs';
const u=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,h=/^0x[0-9a-f]{64}$/;
const types=new Set(['registered','order_payment','payment_attested','delivery_accepted','delivery_reviewed','settled','cancelled','refund_requested','refund_attested','refund_reviewed','refunded']);
const must=(x,m)=>{if(!x)throw Error(m)};
export async function originalPrevious(kind,p,orderId,manifestDigest){
 switch(kind){
 case 'payment_attested':case 'refund_requested':return {payment:p.order_payment};
 case 'delivery_accepted':return {attestation:p.payment_attested};
 case 'delivery_reviewed':return {payment:p.order_payment,delivery:p.delivery_accepted};
 case 'settled':return {review:p.delivery_reviewed};
 case 'refund_reviewed':return {refundAttestation:p.refund_attested};
 case 'refunded':return {refundReview:p.refund_reviewed};
 case 'refund_attested':{
  const payment=p.order_payment,request=p.refund_requested;
  must(h.test(payment?.claim)&&h.test(request?.claim)&&request.paymentClaim===payment.claim,'refund claim binding');
  const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(['SIDUO:MALL:REFUND:3',orderId,manifestDigest,payment.claim,request.claim].join('|')));
  return {payment,request,refundDigest:'0x'+Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('')};
 }
 default:return {};
 }
}
export async function verifyMixedQueueEntry({entry,ctx,route,nodes,codec,ordinaryValidate,compiledVerify,compiledVault,manifestDigest,verifyLifecycle,register=observeMixedRegistration,observe=observeMixedWalletEvent}){
 const {orderId,kind,txHash}=entry??{};
 must(u.test(orderId)&&types.has(kind)&&h.test(txHash)&&ctx?.orderId===orderId&&ctx.mode==='mixed_v4'&&ctx.executionAllowed===false&&ctx.baseSnapshot?.asset==='SO'&&route?.asset==='SO'&&route.verified===true&&nodes?.length===2&&nodes[0].provider!==nodes[1].provider,'exact V4 receipt context');
 if(kind==='registered'){
  must(ctx.state==='reserved'&&!ctx.manifest&&ctx.permit?.orderId===orderId&&/^0x[0-9a-f]{130}$/.test(ctx.signature),'original frozen registration');
  return register({nodes,route:{...route,enabled:true},base:ctx.baseSnapshot,hold:ctx,pinned:ctx.permit,signature:ctx.signature,txHash,codec,ordinaryValidate,compiledVerify,compiledVault,manifestDigest,verifyLifecycle});
 }
 const manifest=ctx.manifest;
 must(manifest?.orderId===orderId&&manifest.asset==='SO'&&manifestDigest(manifest)===manifest.digest&&manifest.grossRaw===ctx.walletRaw&&manifest.feeRaw===ctx.walletFeeRaw&&manifest.snapshotHash===ctx.permit?.snapshotHash&&manifest.orderKey===ctx.permit?.orderKey&&['asset','registry','token','operator','reviewer','attester','quoteSigner','treasury','registryCodeHash','tokenCodeHash'].every(k=>manifest[k]===route[k]),'exact wallet portion manifest');
 const previous=await originalPrevious(kind,ctx.previous??{},orderId,manifest.digest);
 const proof=await observe({nodes,manifest,txHash,kind,previous,codec,manifestDigest,verifyLifecycle});
 must(proof?.kind===kind&&proof.txHash===txHash&&proof.orderId===orderId&&proof.dualFinalized===true&&proof.snapshotHash===manifest.snapshotHash,'exact original receipt');
 if(kind==='delivery_accepted')must(proof.deliveryDigest===ctx.sellerDeliveryDigest,'seller original delivery digest');
 return {proof,manifest,executionAllowed:false};
}
// One original queue, bounded processing. Never trusts a hint as paid/settled.
export async function runMixedReceiptPass({enabled=false,rpc,route,nodes,archiveNodes=null,...deps}){
 if(enabled!==true)return {status:'closed',checked:0,recorded:0,pending:0,executionAllowed:false};
 const work=await rpc('observer_receipt_queue_v4',[]);
 must(Array.isArray(work)&&work.length<=25,'bounded queue');
 let checked=0,recorded=0,pending=0;
 for(const entry of work){
  checked++;
  try{
   const ctx=await rpc('observer_context_v4',[entry.orderId]);
   const args={entry,ctx,route,nodes,...deps};
   let result;
   try{result=await verifyMixedQueueEntry(args)}catch(e){if(archiveNodes?.length===2)result=await verifyMixedQueueEntry({...args,nodes:archiveNodes});else throw e}
   const r=await rpc('observer_record_v4',[entry.orderId,result.proof,entry.kind==='registered'?result.manifest:null]);
   if(['recorded_candidate','existing'].includes(r))recorded++;else pending++;
  }catch{pending++}
 }
 return {status:'checked_candidate',checked,recorded,pending,executionAllowed:false};
}
