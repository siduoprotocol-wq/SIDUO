import {runMixedReceiptPass} from './receipt-observer-v4.mjs';
import {runMixedExpiryPass} from './mixed-expiry-v4.mjs';
import {observeAllowancePass} from './allowance-observer-pass-v4.mjs';
import {allowancePlan,collectAllowanceCapacity} from './allowance-proof.mjs';
import {closedPayoutProposal,collectPaidAtCapacity} from './allowance-worker.mjs';
import {preflightAllowance} from './allowance-preflight-v4.mjs';
import {prepareMixedStageCandidate} from './mixed-stage-plan-v4.mjs';
const must=(x)=>{if(!x)throw Error('closed')};
// Runs only in the same scheduled processing lease as existing V3. No broadcasting.
export async function mixedObserverRound({enabled=false,rpc,operatorRpc,config,route,nodes,clock=()=>Math.floor(Date.now()/1000),codec,ordinaryValidate,manifestDigest,verifyLifecycle,compiledVerify,compiledVault,preflight,dispatch,archiveNodes=null,observedCapacity=observeAllowancePass,observeReceipts=runMixedReceiptPass,expire=runMixedExpiryPass,prepareStage=prepareMixedStageCandidate,prepareSubsidy=prepareOriginalSubsidy}){
 if(enabled!==true)return {status:'closed',executionAllowed:false};
 must(typeof dispatch==='function');
 const receipts=await observeReceipts({enabled:true,rpc,route,nodes,archiveNodes,codec,ordinaryValidate,manifestDigest,verifyLifecycle,compiledVerify,compiledVault});
 const expiry=await expire({enabled:true,rpc,route,nodes,now:clock()});
 const allowance=await observedCapacity({enabled:true,rpc,config,nodes,clock});
 const jobs=await rpc('observer_stage_worklist_v4',[]);must(Array.isArray(jobs)&&jobs.length<=25);let proposed=0,pending=0;
 for(const j of jobs){
  try{
   const role=['payment_attest','refund_attest'].includes(j.kind)?'attester':'operator';
   const ctx=role==='operator'?await operatorRpc('operator_stage_context_v4',[j.orderId,j.kind]):await rpc('observer_attest_context_v4',[j.orderId,j.kind]);
   must(ctx?.orderId===j.orderId);
   const plan=await prepareStage({ctx,kind:j.kind,role,route,nodes,now:clock(),codec,ordinaryValidate,manifestDigest,verifyLifecycle,preflight});
   const result=await dispatch({mode:'mixed_v4',role,orderId:j.orderId,kind:j.kind,context:ctx,plan});
   if(result?.orderId===j.orderId&&['submitted','confirmed','pending','prepared'].includes(result.state))proposed++;else pending++;
  }catch{pending++}
 }
 const subsidyIds=await operatorRpc('operator_allowance_worklist_v4',[]);must(Array.isArray(subsidyIds)&&subsidyIds.length<=25);
 for(const orderId of subsidyIds){
  try{
   const x=await operatorRpc('operator_allowance_context_v4',[orderId]);must(x?.order?.orderId===orderId);
   if(x.job?.state==='submitted'){pending++;continue;}
   const plan=await prepareSubsidy({x,nodes,now:clock()});if(!plan){pending++;continue;}
   const result=await dispatch({mode:'mixed_v4',role:'operator',orderId,kind:'subsidy',context:{...x,mode:'mixed_v4',orderId,executionAllowed:false},plan});
   if(result?.orderId===orderId&&['submitted','confirmed','pending','prepared'].includes(result.state))proposed++;else pending++;
  }catch{pending++}
 }
 return {status:'checked_candidate',receipts,expiry,allowance,proposed,pending,executionAllowed:false};
}

export async function prepareOriginalSubsidy({x,nodes,now}){
 const plan=allowancePlan({order:x.order,config:x.config});
 const capacity=await collectAllowanceCapacity(x.config,nodes,now);
 const paidObservation=await collectPaidAtCapacity({nodes,plan,capacity});
 const proposal=closedPayoutProposal({...x,capacity,paidObservation,now});
 if(proposal.status!=='closed_proposal')return null;
 return preflightAllowance({proposal,plan,nodes,now});
}
