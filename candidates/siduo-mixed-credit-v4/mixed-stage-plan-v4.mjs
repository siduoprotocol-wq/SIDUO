// Closed candidate. Derives existing mall operator/attester transaction shape for exact V4 invoice.
// Uses the existing worker's independently verified receipt, simulation and shared nonce journal.
import {parseAbi,encodeFunctionData,keccak256} from 'viem';
import {verifyMixedRegistrationPlan} from './permit.mjs';
import {verifyMixedQueueEntry,originalPrevious} from './receipt-observer-v4.mjs';
const hash=/^0x[0-9a-f]{64}$/,must=(x,m)=>{if(!x)throw Error(m)};
const abi=parseAbi(['function attestPayment(bytes32 k,bytes32 p)','function settle(bytes32 k,bytes32 r)','function attestRefund(bytes32 k,bytes32 r)','function refund(bytes32 k,bytes32 r)']);
const stages={register:{role:'operator',method:'registerWithPermit'},payment_attest:{role:'attester',method:'attestPayment',previous:'order_payment',digest:'paymentProof'},settle:{role:'operator',method:'settle',previous:'delivery_reviewed',digest:'reviewDigest'},refund_attest:{role:'attester',method:'attestRefund',previous:'refund_requested',digest:'refundDigest'},refund:{role:'operator',method:'refund',previous:'refund_reviewed',digest:'refundDigest'}};
export async function prepareMixedStageCandidate({ctx,kind,role,route,nodes,now,codec,ordinaryValidate,manifestDigest,verifyLifecycle,preflight,verifyReceipt=verifyMixedQueueEntry,verifyRegistration=verifyMixedRegistrationPlan}){
 const spec=stages[kind],id=ctx?.orderId;
 must(spec&&spec.role===role&&ctx.mode==='mixed_v4'&&ctx.executionAllowed===false&&route?.asset==='SO'&&route.verified===true&&route.enabled===true&&nodes?.length===2&&nodes[0].provider!==nodes[1].provider,'role/route scope');
 let action;
 if(kind==='register'){
  must(ctx.state==='reserved'&&!ctx.manifest&&ctx.permit?.orderId===id&&ctx.signature,'registration only');
  const result=await verifyRegistration({base:ctx.baseSnapshot,hold:ctx,route,now,codec,ordinaryValidate,signature:ctx.signature,pinned:ctx.permit});
  must(result.orderId===id&&result.from===route.operator&&result.to===route.registry&&result.dataHash===keccak256(result.data),'registration exact');
  action={...result,role,method:spec.method,orderKey:ctx.permit.orderKey,vault:null,executionAllowed:false};
 }else{
  const m=ctx.manifest,prev=ctx.previous?.[spec.previous];
  must(m?.orderId===id&&m.grossRaw===ctx.walletRaw&&m.feeRaw===ctx.walletFeeRaw&&prev?.kind===spec.previous&&hash.test(prev.txHash),'original verified stage');
  const verified=await verifyReceipt({entry:{orderId:id,kind:spec.previous,txHash:prev.txHash},ctx,route,nodes,codec,ordinaryValidate,manifestDigest,verifyLifecycle});
  must(verified.proof.claim===prev.claim&&verified.proof.evidenceDigest===prev.evidenceDigest,'original receipt digest');
  let digest=verified.proof[spec.digest];
  if(kind==='refund_attest'){
   const refund=await originalPrevious('refund_attested',ctx.previous,id,m.digest);
   digest=refund.refundDigest;
  }
  must(hash.test(digest),'exact proof digest');
  const data=encodeFunctionData({abi,functionName:spec.method,args:[m.orderKey,digest]});
  action={orderId:id,chainId:56,from:route[role],to:m.registry,value:'0',data,dataHash:keccak256(data),role,method:spec.method,orderKey:m.orderKey,vault:m.vault,executionAllowed:false};
 }
 // This is the exact existing V3 preflight interface: read-only 2-node simulation, nonce and gas.
 const ready=await preflight({action,route,nodes,now});
 must(ready?.verified===true&&ready.executionAllowed===false&&['orderId','from','to','data','dataHash','orderKey','role','method'].every(k=>ready[k]===action[k])&&/^\d+$/.test(ready.nonce)&&/^\d+$/.test(ready.gas)&&/^\d+$/.test(ready.gasPrice)&&hash.test(ready.blockHash),'preflight mismatch');
 return {...ready,mode:'mixed_v4',status:'closed_proposal',executionAllowed:false};
}
