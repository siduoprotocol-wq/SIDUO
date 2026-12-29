// Read-only exact source-wallet allowance payout preflight. Shared mall operator pays gas only.
import {keccak256,toHex} from 'viem';
const must=(x,m)=>{if(!x)throw Error(m)},h=/^0x[0-9a-f]{64}$/,a=/^0x[0-9a-f]{40}$/;
const source='0xf46a2d1fc31d72607b1bb8463e2d6ca7da3d7fb0',contract='0x0a87efb221d17d10ce9f081be97017683f898c9b',operator='0x47cd4b0cec0cda3e1581f87900d9091e2f9720ad';
const qty=x=>{must(typeof x==='string'&&/^0x(?:0|[1-9a-f][0-9a-f]*)$/.test(x),'canonical RPC quantity');return BigInt(x)};
export async function preflightAllowance({proposal,plan,nodes,now=Math.floor(Date.now()/1000)}){
 must(proposal?.status==='closed_proposal'&&proposal.executionAllowed===false&&plan.executionAllowed===false&&plan.source===source&&plan.contract===contract&&proposal.orderId===plan.orderId&&proposal.jobId===plan.jobId&&proposal.reviewDigest===plan.reviewDigest&&proposal.transaction.to===contract&&proposal.transaction.chainId===56&&proposal.transaction.value==='0x0'&&proposal.transaction.data===plan.data&&proposal.transaction.dataHash===keccak256(plan.data)&&h.test(plan.contractCodeHash)&&h.test(plan.orderKey),'exact payout plan');
 must(nodes?.length===2&&nodes[0].provider!==nodes[1].provider,'independent nodes');
 const tx={from:operator,to:contract,data:plan.data,value:'0x0'},tips=await Promise.all(nodes.map(async n=>{must(await n.request('eth_chainId',[])==='0x38','chain');return n.request('eth_getBlockByNumber',['finalized',false])}));
 const bn=toHex(tips.map(x=>qty(x.number)).reduce((a,b)=>a<b?a:b)),blocks=await Promise.all(nodes.map(n=>n.request('eth_getBlockByNumber',[bn,false])));
 const ts=Number(qty(blocks[0].timestamp));must(blocks[0].hash===blocks[1].hash&&blocks[0].timestamp===blocks[1].timestamp&&ts<=now&&now-ts<=120,'fresh consensus');
 const obs=await Promise.all(nodes.map(async n=>{
  must(keccak256(await n.request('eth_getCode',[contract,bn]))===plan.contractCodeHash,'contract code');
  const [latest,pending,sim,gas,price]=await Promise.all([n.request('eth_getTransactionCount',[operator,'latest']),n.request('eth_getTransactionCount',[operator,'pending']),n.request('eth_call',[tx,'pending']),n.request('eth_estimateGas',[tx]),n.request('eth_gasPrice',[])]);
  must(latest===pending&&sim==='0x'&&(await n.request('eth_getBlockByNumber',[bn,false])).hash===blocks[0].hash,'pending or noncanonical');
  return {nonce:qty(latest),gas:qty(gas),price:qty(price)};
 }));
 must(obs[0].nonce===obs[1].nonce,'shared nonce disagreement');
 const gas=((obs[0].gas>obs[1].gas?obs[0].gas:obs[1].gas)*120n+99n)/100n,price=obs[0].price>obs[1].price?obs[0].price:obs[1].price;
 must(gas>0n&&gas<=5000000n&&price>0n&&price<=1000000000n&&gas*price<=5000000000000000n&&obs[0].nonce<=BigInt(Number.MAX_SAFE_INTEGER),'gas/nonce cap');
 return {orderId:plan.orderId,method:'payApproved',role:'operator',from:operator,to:contract,chainId:56,value:'0',data:plan.data,dataHash:keccak256(plan.data),nonce:String(obs[0].nonce),gas:String(gas),gasPrice:String(price),blockHash:blocks[0].hash,blockNumber:String(qty(bn)),observedAt:now,verified:true,executionAllowed:false};
}
