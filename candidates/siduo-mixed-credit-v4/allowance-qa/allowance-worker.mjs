// Closed operator adapter. Computes a bounded proposal only, never signs or broadcasts.
import {allowancePlan,requireOriginalReviewAndSettlement} from './allowance-proof.mjs';
import {parseAbi,encodeFunctionData,decodeFunctionResult,keccak256} from 'viem';
const h=/^0x[0-9a-f]{64}$/;
const must=(v,m)=>{if(!v)throw Error(m)};
const paidABI=parseAbi(['function paid(bytes32 orderKey) view returns(bool)']);
const canonicalRaw=/^(0|[1-9][0-9]{0,77})$/;
const num=(v)=>{must(typeof v==='string'&&canonicalRaw.test(v),'invalid amount');return BigInt(v)};
export function closedPayoutProposal({config,order,job,review,settlement,capacity,paidObservation,now}){
 const plan=allowancePlan({order,config});
 requireOriginalReviewAndSettlement(plan,review,settlement);
 must(order.state==='credit_due'&&job&&['queued','submitted'].includes(job.state),'order not queueable');
 for(const k of ['orderId','jobId','contract','source','recipient','amountRaw','orderKey','snapshotHash','reviewDigest','revision'])must(job[k]===plan[k],'job mismatch '+k);
 must(job.walletSettlementProof===settlement.evidenceDigest&&h.test(job.walletSettlementProof),'settlement binding');
 if(job.state==='submitted'){must(h.test(job.txHash),'invalid submitted hash');return {status:'receipt_recovery_only',orderId:plan.orderId,jobId:plan.jobId,txHash:job.txHash,executionAllowed:false};}
 must(job.txHash===null,'queued with transaction hash');
 must(capacity?.dualFinalized===true&&capacity.chain===56&&capacity.contract===plan.contract&&capacity.source===plan.source&&capacity.token===plan.token&&capacity.contractCodeHash===plan.contractCodeHash&&capacity.revision===plan.revision&&capacity.providerA==='bsc-dataseed.bnbchain.org'&&capacity.providerB==='bnb-mainnet.g.alchemy.com'&&h.test(capacity.evidenceDigest)&&h.test(capacity.blockHash),'capacity identity');
 must(Number.isSafeInteger(now)&&Number.isSafeInteger(capacity.timestamp)&&capacity.timestamp<=now&&now-capacity.timestamp<=120,'stale capacity');
 must(paidObservation?.dualFinalized===true&&paidObservation.blockHash===capacity.blockHash&&paidObservation.blockNumber===capacity.blockNumber&&paidObservation.orderKey===plan.orderKey&&paidObservation.contract===plan.contract,'paid-state identity');
 if(paidObservation.paid===true)return {status:'receipt_recovery_only',orderId:plan.orderId,jobId:plan.jobId,executionAllowed:false};
 must(paidObservation.paid===false,'paid state unknown');
 const amount=num(plan.amountRaw);
 must(capacity.paused===false&&num(capacity.escrowRaw)===0n&&amount<=num(capacity.orderCapRaw)&&amount+num(capacity.dayPaidRaw)<=num(capacity.dayCapRaw)&&amount<=num(capacity.remainingBudgetRaw)&&amount<=num(capacity.sourceBalanceRaw)&&amount<=num(capacity.allowanceRaw)&&amount<=num(capacity.spendableRaw),'capacity restricted');
 return {status:'closed_proposal',executionAllowed:false,orderId:plan.orderId,jobId:plan.jobId,transaction:{chainId:56,to:plan.contract,value:'0x0',data:plan.data,dataHash:keccak256(plan.data)},reviewDigest:plan.reviewDigest,capacityBlockHash:capacity.blockHash};
}
export async function collectPaidAtCapacity({nodes,plan,capacity}){
 must(nodes?.length===2&&nodes[0].provider==='bsc-dataseed.bnbchain.org'&&nodes[1].provider==='bnb-mainnet.g.alchemy.com','independent nodes');
 const bn='0x'+BigInt(capacity.blockNumber).toString(16),callData=encodeFunctionData({abi:paidABI,functionName:'paid',args:[plan.orderKey]});
 const out=await Promise.all(nodes.map(async n=>{
  must(await n.request('eth_chainId',[])==='0x38','chain');
  const f=await n.request('eth_getBlockByNumber',['finalized',false]);must(BigInt(f.number)>=BigInt(bn),'pending finality');
  const a=await n.request('eth_getBlockByNumber',[bn,false]);must(a?.hash===capacity.blockHash,'capacity reorg');
  const code=await n.request('eth_getCode',[plan.contract,bn]);must(keccak256(code)===plan.contractCodeHash,'code');
  const data=await n.request('eth_call',[{to:plan.contract,data:callData},bn]);
  const paid=decodeFunctionResult({abi:paidABI,functionName:'paid',data});
  const b=await n.request('eth_getBlockByNumber',[bn,false]);must(b?.hash===a.hash,'reorg');
  return paid;
 }));
 must(out[0]===out[1],'paid state disagreement');
 return {dualFinalized:true,blockHash:capacity.blockHash,blockNumber:capacity.blockNumber,orderKey:plan.orderKey,contract:plan.contract,paid:out[0]};
}
