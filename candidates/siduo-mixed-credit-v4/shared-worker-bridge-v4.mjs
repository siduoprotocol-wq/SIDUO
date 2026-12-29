// Closed integration candidate for the SAME existing MallExecutionJournal durable object.
// This adapter must be wired inside that object (never a second operator wallet or nonce store).
// It has no keys, accepts only the existing role account dependency, defaults closed.
import {keccak256,parseTransaction,recoverTransactionAddress} from 'viem';
const REGISTRY='0x5f39e24f5be26f9f953c5e0828fe040d3663428f',ALLOWANCE='0x0a87efb221d17d10ce9f081be97017683f898c9b';
const h=/^0x[0-9a-f]{64}$/,a=/^0x[0-9a-f]{40}$/,u=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,n=/^(0|[1-9][0-9]*)$/;
const spec={register:['operator','registerWithPermit',REGISTRY],payment_attest:['attester','attestPayment',REGISTRY],refund_attest:['attester','attestRefund',REGISTRY],settle:['operator','settle',REGISTRY],refund:['operator','refund',REGISTRY],subsidy:['operator','payApproved',ALLOWANCE]};
const lower=x=>String(x).toLowerCase(),must=(x,m)=>{if(!x)throw Error(m)};
function exactPlan(p,job,role,method,target,identity){
 return p?.orderId===job.orderId&&p.role===role&&p.method===method&&p.from===identity&&p.to===target&&p.chainId===56&&p.value==='0'&&p.verified===true&&p.executionAllowed===false&&typeof p.data==='string'&&p.dataHash===keccak256(p.data)&&n.test(p.nonce)&&n.test(p.gas)&&n.test(p.gasPrice)&&BigInt(p.gas)>0n&&BigInt(p.gas)<=5000000n&&BigInt(p.gasPrice)>0n&&BigInt(p.gasPrice)<=1000000000n&&BigInt(p.gas)*BigInt(p.gasPrice)<=5000000000000000n&&BigInt(p.nonce)<=BigInt(Number.MAX_SAFE_INTEGER);
}
export async function runMixedSharedJournalJob({enabled=false,job,role,identity,account,outbox,prepare,recordIntent,permit,reconcile,relay}){
 if(enabled!==true)return {state:'closed',txHash:null};
 const s=spec[job?.kind];must(s&&s[0]===role&&u.test(job.orderId)&&job.context?.orderId===job.orderId&&job.context.mode==='mixed_v4'&&job.context.executionAllowed===false&&a.test(identity),'mixed scope');
 const [,method,target]=s;
 // Existing outbox uses a single pending intent and a unique nonce across ordinary and mixed tasks.
 const prior=outbox.inspect(job.orderId,method,role);
 if(prior){
  must(prior.plan.from===identity&&prior.plan.to===target,'stored role/target');
  if(['confirmed','failed','claimed'].includes(prior.state))return {state:prior.state,txHash:prior.txHash??null};
  return reconcile({p:prior.plan,txHash:prior.txHash,outbox});
 }
 must(await permit(job,'prepare')===true,'closed permission');
 const p=await prepare(job);must(exactPlan(p,job,role,method,target,identity),'exact verified plan');
 const recorded=await recordIntent(job,p);
 must(recorded?.orderId===job.orderId&&recorded.method===method&&recorded.dataHash===p.dataHash&&recorded.nonce===p.nonce&&['recorded_candidate','existing'].includes(recorded.status),'durable intent required');
 must(await permit(job,'sign')===true&&lower(account.address)===identity,'role/gate');
 const claim=outbox.claim(p);
 if(!claim.new)return {state:claim.state,txHash:claim.txHash??null};
 const raw=await account.signTransaction({type:'legacy',chainId:56,to:p.to,data:p.data,value:0n,nonce:Number(p.nonce),gas:BigInt(p.gas),gasPrice:BigInt(p.gasPrice)});
 const hash=keccak256(raw),parsed=parseTransaction(raw),sender=lower(await recoverTransactionAddress({serializedTransaction:raw}));
 const exact=sender===identity&&lower(parsed.to)===target&&parsed.chainId===56&&parsed.nonce===Number(p.nonce)&&(parsed.value??0n)===0n&&parsed.data===p.data&&parsed.gas===BigInt(p.gas)&&parsed.gasPrice===BigInt(p.gasPrice)&&parsed.type==='legacy';
 must(exact,'signed intent mismatch');
 outbox.recordSigned(p,{raw,hash},()=>exact);
 if(await permit(job,'relay')!==true)return {state:'signed',txHash:hash};
 const bytes=outbox.relayBytes(p);must(keccak256(bytes.raw)===hash&&bytes.hash===hash,'original byte-for-byte transaction');
 try{const submitted=await relay(bytes.raw);must(submitted===hash,'relay unknown');return outbox.submitted(p,hash)}catch{return{state:'signed',txHash:hash}}
}
