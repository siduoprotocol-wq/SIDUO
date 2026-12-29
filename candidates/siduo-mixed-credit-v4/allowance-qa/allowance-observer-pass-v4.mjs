// Observer records read-only capacity and exact verified original subsidy receipt.
// No signing or sending methods. Cloud operator execution remains separately gated.
import {allowancePlan,requireOriginalReviewAndSettlement,collectAllowanceCapacity,collectAllowanceReceipt} from './allowance-proof.mjs';
const h=/^0x[0-9a-f]{64}$/,must=(x,m)=>{if(!x)throw Error(m)};
export async function observeAllowancePass({enabled=false,rpc,config,nodes,clock=()=>Math.floor(Date.now()/1000),readCapacity=collectAllowanceCapacity,readReceipt=collectAllowanceReceipt}){
 const capacity=await readCapacity(config,nodes,clock());const cap=await rpc('observer_allowance_capacity_v4',[capacity]);
 must(['recorded_candidate','existing'].includes(cap),'capacity not recorded');
 if(enabled!==true)return {status:'closed_capacity_verified',capacityPaused:capacity.paused,prepared:0,verified:0,pending:0,executionAllowed:false};
 const work=await rpc('observer_allowance_worklist_v4',[]);must(Array.isArray(work)&&work.length<=25,'bounded queue');
 let prepared=0,verified=0,pending=0;
 for(const oid of work){try{
  let x=await rpc('observer_allowance_context_v4',[oid]);const plan=allowancePlan({order:x.order,config:x.config});
  requireOriginalReviewAndSettlement(plan,x.review,x.settlement);
  if(!x.job){
   const s=await rpc('observer_prepare_allowance_v4',[oid,plan.jobId,plan.reviewDigest]);
   if(!['queued_candidate','existing'].includes(s)){pending++;continue;}prepared++;
   x=await rpc('observer_allowance_context_v4',[oid]);
  }
  must(x.job?.jobId===plan.jobId&&x.job.reviewDigest===plan.reviewDigest&&x.job.walletSettlementProof===x.settlement.evidenceDigest,'job identity');
  if(x.job.txHash&&h.test(x.job.txHash)){
   const p=await readReceipt(plan,x.job.txHash,nodes);
   const r=await rpc('observer_reward_receipt_v4',[oid,p]);if(['recorded_candidate','existing'].includes(r))verified++;else pending++;
  }else pending++;
 }catch{pending++}}
 return {status:'checked_candidate',prepared,verified,pending,executionAllowed:false};
}
