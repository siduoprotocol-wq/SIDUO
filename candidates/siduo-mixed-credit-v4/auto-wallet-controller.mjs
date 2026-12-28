// CLOSED simulator: only isolated mock adapters. No network, key access or live broadcast.
// Production integration must separately authorize a dedicated signer and securely persist
// the signed envelope before sending. A new transaction is never constructed for a pinned job.
const must=(v,m)=>{if(!v)throw Error(m)};
const hex32=v=>typeof v==='string'&&/^0x[0-9a-f]{64}$/.test(v);
const raw=v=>typeof v==='string'&&/^(0|[1-9][0-9]*)$/.test(v);
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export async function simulateAutoRound({plan,policy,journal,signer,chain,codec}){
 must(policy?.mode==='isolated_auto_wallet_simulation'&&policy.executionAllowed===false&&plan?.executionAllowed===false,'closed simulation only');
 must([journal,signer,chain].every(a=>a?.simulationOnly===true),'no live adapters');
 must(plan.chain===56&&plan.payer===policy.wallet&&plan.token===policy.token&&plan.revision===policy.revision&&hex32(plan.jobId)&&hex32(plan.snapshotHash)&&plan.reviewer===policy.reviewer&&plan.payer!==plan.reviewer,'policy mismatch');
 must(raw(plan.amountRaw)&&BigInt(plan.amountRaw)>0n&&raw(policy.perOrderRaw)&&BigInt(plan.amountRaw)<=BigInt(policy.perOrderRaw)&&raw(policy.maxGasCostRaw),'per-order limit');
 const expectedData='0xa9059cbb'+plan.recipient.slice(2).padStart(64,'0')+BigInt(plan.amountRaw).toString(16).padStart(64,'0');
 must(/^0x[0-9a-f]{40}$/.test(plan.recipient)&&plan.recipient!==plan.payer&&plan.recipient!==plan.token&&plan.data===expectedData&&plan.value==='0x0'&&raw(plan.nonce),'exact transfer');
 // Lease is durable and unique by source wallet, not merely process-local.
 const lease=await journal.acquire(plan.payer,plan.jobId); if(!lease)return 'lease_pending';
 try {
  const intent=await journal.read(plan.orderId);
  must(intent&&eq(intent.plan,plan)&&intent.adminApproved===true,'original approval does not match');
  if(intent.state==='verified')return 'already_verified';
  if(intent.hash){
   must(hex32(intent.hash)&&['signed','broadcast_unknown'].includes(intent.state),'invalid pinned state');
   // Never re-sign; query only the existing hash even after timeout or worker restart.
   const proof=await chain.finalizedReceipt(plan,intent.hash);
   if(!proof)return 'original_hash_pending';
   must(proof.hash===intent.hash&&proof.jobId===plan.jobId&&proof.orderId===plan.orderId&&proof.dualFinalized===true,'receipt mismatch');
   return await journal.confirm(plan,proof,lease);
  }
  must(intent.state==='approved'&&intent.hash==null,'not executable');
  const state=await chain.preflight(plan);
  must(state?.dualFinalized===true&&state.chain===56&&state.payer===plan.payer&&state.tokenCodeHash===plan.tokenCodeHash&&state.payerCode==='0x'&&state.latestNonce===plan.nonce&&state.pendingNonce===plan.nonce&&state.fresh===true,'nonce / chain / code mismatch');
  must([state.freeRaw,state.remainingDailyRaw,state.gasBalanceRaw,state.gasLimit,state.gasPrice].every(raw),'invalid balances');
  const gas=BigInt(state.gasLimit)*BigInt(state.gasPrice);
  must(gas>0n&&gas<=BigInt(policy.maxGasCostRaw)&&gas<=BigInt(state.gasBalanceRaw)&&BigInt(state.freeRaw)>=BigInt(plan.amountRaw)&&BigInt(state.remainingDailyRaw)>=BigInt(plan.amountRaw),'balance or daily/gas cap');
  const tx=Object.freeze({chainId:56,from:plan.payer,to:plan.token,data:plan.data,value:'0x0',nonce:plan.nonce,gasLimit:state.gasLimit,gasPrice:state.gasPrice});
  // Mock signer must return the exact decoded envelope; production must recover the sender
  // and decode the actual signed bytes independently, never trust signer-provided metadata.
  const signed=await signer.signSynthetic(tx);
  must(hex32(signed?.hash)&&eq(codec.decodeSynthetic(signed.envelope),tx),'signed transaction mismatch');
  // Atomic compare-and-set and durable hash persistence BEFORE a simulated broadcast.
  // Losing this race or failing to persist means absolutely no send.
  const pinned=await journal.pin(plan,signed.hash,lease);
  if(pinned!=='pinned_candidate')return 'pin_not_committed';
  const fresh=await journal.read(plan.orderId);
  must(fresh?.hash===signed.hash&&fresh.state==='signed'&&eq(fresh.plan,plan),'pin readback mismatch');
  // No re-broadcast of a possibly submitted signed transaction in this candidate. Unknown
  // outcomes require read-only reconciliation; a later approved recovery policy may reuse exact bytes.
  try {const result=await chain.simulateBroadcast(signed.envelope);must(result===signed.hash,'broadcast hash mismatch');}
  catch {return 'original_hash_pending';}
  return 'submitted_synthetic_pending';
 }finally{await journal.release(lease);}
}
