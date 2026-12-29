// Candidate transport. Only trusted internal caller, exact persisted order, explicit hard gate.
// Caller may reuse the existing scoped quote signer protocol; no signing material is handled here.
import {mixedPermit,verifyMixedRegistrationPlan} from './permit.mjs';
const u=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const error=(status='reconcile_required')=>({status,executionAllowed:false});
export async function issueMixedPermitCandidate({orderId,enabled=false,authorizeInternal,rpc,signTyped,route,codec,ordinaryValidate,clock,randomUUID}){
 if(enabled!==true)return error('closed');
 try{
  if(!u.test(orderId)||!await authorizeInternal(orderId))return error('denied');
  const get=()=>rpc('quote_context_v4',[orderId]);
  let hold=await get();
  if(!hold||hold.mode!=='mixed_v4'||hold.state!=='reserved'||hold.orderId!==orderId||hold.executionAllowed!==false||route?.asset!=='SO'||route?.enabled!==true||route?.verified!==true)return error();
  const base=hold.baseSnapshot,now=clock();
  const q=mixedPermit({base,hold,route,now,codec,ordinaryValidate});
  const pinned={orderId,orderKey:q.terms.orderKey,snapshotHash:q.terms.snapshotHash,fullSnapshotHash:q.fullSnapshotHash,commitment:q.typedData.message.commitment,digest:q.digest};
  const freeze=await rpc('quote_freeze_v4',[orderId,pinned.orderKey,pinned.snapshotHash,pinned.fullSnapshotHash,pinned.commitment,pinned.digest]);
  if(!['frozen_candidate','existing'].includes(freeze))return error();
  const verify=(signature)=>verifyMixedRegistrationPlan({base,hold,route,now,codec,ordinaryValidate,signature,pinned});
  let attempt=await rpc('quote_attempt_read_v4',[orderId,q.digest]);
  if(attempt&&(attempt.orderId!==orderId||attempt.digest!==q.digest||!u.test(attempt.permitId)))return error();
  if(attempt?.signature){
   await verify(attempt.signature);
   return {status:'permit_recorded_registration_pending',orderId,executionAllowed:false};
  }
  if(!attempt){
   const pid=randomUUID();if(!u.test(pid))return error();
   const started=await rpc('quote_begin_v4',[orderId,pid,q.digest]);
   if(started!=='started_candidate')return error();
   attempt={orderId,digest:q.digest,permitId:pid,signature:null};
  }
  // Recheck gate/context and immutable full digest immediately before invoking signer.
  const fresh=await get();if(!fresh||fresh.state!=='reserved'||fresh.executionAllowed!==false)return error();
  const frozen=mixedPermit({base:fresh.baseSnapshot,hold:fresh,route,now:clock(),codec,ordinaryValidate});
  if(frozen.digest!==q.digest||fresh.permit?.digest!==q.digest||fresh.permit?.orderKey!==pinned.orderKey||fresh.permit?.snapshotHash!==pinned.snapshotHash||fresh.permit?.commitment!==pinned.commitment)return error();
  // Reuse the same durable attempt id for a failed-response retry, never issue another id.
  const signature=await signTyped({orderId,permitId:attempt.permitId,typedData:q.typedData,digest:q.digest});
  await verify(signature);
  const committed=await rpc('quote_commit_v4',[orderId,attempt.permitId,q.digest,signature]);
  if(!['committed_candidate','existing'].includes(committed))return error();
  const read=await rpc('quote_attempt_read_v4',[orderId,q.digest]);
  if(read?.signature!==signature||read?.permitId!==attempt.permitId||read.orderId!==orderId||read.digest!==q.digest)return error();
  return {status:'permit_recorded_registration_pending',orderId,executionAllowed:false};
 }catch{return error();}
}
