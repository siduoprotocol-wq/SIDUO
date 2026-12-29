// Closed refund review candidate. Refund is wallet portion only and restores nonredeemable credit after verified receipt.
import {parseAbi,encodeFunctionData,keccak256} from 'viem';
import {collectMixedWalletState} from './mixed-wallet-plan-v4.mjs';
import {verifyMixedQueueEntry} from './receipt-observer-v4.mjs';
const z='0x'+'0'.repeat(64),h=/^0x[0-9a-f]{64}$/,must=(x,m)=>{if(!x)throw Error(m)};
const abi=parseAbi(['function armRefund(bytes32 k,bytes32 r)']);
export async function prepareMixedRefundReview({ctx,actor,route,nodes,now,codec,ordinaryValidate,manifestDigest,verifyLifecycle,verifyReceipt=verifyMixedQueueEntry,readState=collectMixedWalletState}){
 const m=ctx?.manifest,att=ctx?.previous?.refund_attested;
 must(ctx?.mode==='mixed_v4'&&ctx.executionAllowed===false&&ctx.state==='refund_requested'&&m?.reviewer===actor&&route.reviewer===actor&&ctx.buyer!==actor&&ctx.seller!==actor&&ctx.walletRaw===m.grossRaw&&att?.kind==='refund_attested'&&h.test(att.txHash)&&!ctx.previous.delivery_accepted&&!ctx.previous.delivery_reviewed,'exact refund context');
 const proof=(await verifyReceipt({entry:{orderId:ctx.orderId,kind:'refund_attested',txHash:att.txHash},ctx,route,nodes,codec,ordinaryValidate,manifestDigest,verifyLifecycle})).proof;
 must(proof.claim===att.claim&&proof.evidenceDigest===att.evidenceDigest&&proof.refundDigest===att.refundDigest&&h.test(proof.refundDigest),'original refund attestation');
 const s=await readState({ctx,actor:ctx.buyer,route,nodes,now});
 must(s.dualFinalized===true&&s.orderKey===m.orderKey&&s.snapshotHash===m.snapshotHash&&s.manifestDigest===m.digest&&s.status===1&&s.vaultBalanceRaw===ctx.walletRaw&&s.refundRequested===true&&s.refundArmed===false&&s.refundProof===proof.refundDigest&&s.reviewProof===z&&s.deliveryDigest===z&&s.settlementActive===true,'exact refundable invoice');
 const data=encodeFunctionData({abi,functionName:'armRefund',args:[m.orderKey,proof.refundDigest]});
 return {status:'review_prepared',orderId:ctx.orderId,orderKey:m.orderKey,snapshotHash:m.snapshotHash,vault:m.vault,refundDigest:proof.refundDigest,refundRaw:ctx.walletRaw,restoredCreditRaw:ctx.creditRaw,secondReviewRequired:false,executionAllowed:false,plan:{chainId:56,from:actor,to:m.registry,value:'0x0',data,dataHash:keccak256(data)}};
}
