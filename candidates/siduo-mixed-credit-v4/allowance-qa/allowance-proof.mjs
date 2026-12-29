// Stateless exact review/payout adapter. No private key, no wallet or broadcast operations.
import {keccak256,toHex,parseAbi,encodeAbiParameters,encodeFunctionData,decodeEventLog} from 'viem';
const must=(ok,m)=>{if(!ok)throw Error(m)};
const addr=/^0x[0-9a-f]{40}$/;const h=/^0x[0-9a-f]{64}$/;const raw=/^[1-9][0-9]{0,77}$/;const lower=x=>String(x).toLowerCase();
const domain=keccak256(toHex('SIDUO:MALL:SO:REWARD:ALLOWANCE:1'));
const payABI=parseAbi(['function payApproved(bytes32 orderKey,uint256 amount)','event SubsidyPaid(bytes32 indexed orderKey,bytes32 indexed snapshotHash,address indexed seller,uint256 amount,bytes32 reviewDigest)']);
const tokenABI=parseAbi(['event Transfer(address indexed from,address indexed to,uint256 value)','event Approval(address indexed owner,address indexed spender,uint256 value)']);
export function allowancePlan({order,config}){
 must(config?.executionAllowed===false&&config.chain===56&&order?.asset==='SO'&&order.mode==='mixed_v4','closed candidate');
 for(const x of [config.contract,config.source,config.token,config.registry,config.reviewer,order.seller,order.buyer])must(addr.test(x),'wallet pin');
 must(new Set([config.source,config.token,config.registry,config.reviewer,config.contract]).size===5&&order.seller!==order.buyer&&![config.source,config.token,config.registry,config.reviewer,config.contract].includes(order.seller)&&order.buyer!==config.source,'role separation');
 must(h.test(config.contractCodeHash)&&h.test(config.tokenCodeHash)&&h.test(config.registryCodeHash)&&h.test(order.orderKey)&&h.test(order.snapshotHash)&&order.rewardReserveRevision===config.revision,'immutable pins');
 const amount=order.creditNetRaw;must(raw.test(amount)&&raw.test(config.perOrderRaw)&&BigInt(amount)<=BigInt(config.perOrderRaw),'exact cap');
 const orderKey=order.orderKey,snapshotHash=order.snapshotHash,recipient=order.seller,reviewDigest=keccak256(encodeAbiParameters([{type:'bytes32'},{type:'uint256'},{type:'address'},{type:'address'},{type:'address'},{type:'address'},{type:'address'},{type:'bytes32'},{type:'bytes32'},{type:'address'},{type:'uint256'}],[domain,56n,config.contract,config.source,config.token,config.registry,config.reviewer,orderKey,snapshotHash,recipient,BigInt(amount)]));
 const data=encodeFunctionData({abi:payABI,functionName:'payApproved',args:[orderKey,BigInt(amount)]});
 const jobId=keccak256(toHex(JSON.stringify(['SIDUO:ALLOWANCE:JOB:1',order.orderId,reviewDigest,config.revision])));
 return Object.freeze({orderId:order.orderId,jobId,chain:56,contract:config.contract,contractCodeHash:config.contractCodeHash,source:config.source,token:config.token,tokenCodeHash:config.tokenCodeHash,registry:config.registry,registryCodeHash:config.registryCodeHash,reviewer:config.reviewer,orderKey,snapshotHash,recipient,amountRaw:amount,revision:config.revision,reviewDigest,data,value:'0x0',executionAllowed:false});
}
export function requireOriginalReviewAndSettlement(plan,review,settled){
 must(review?.dualFinalized===true&&settled?.dualFinalized===true&&review.kind==='delivery_reviewed'&&settled.kind==='settled'&&review.orderId===plan.orderId&&settled.orderId===plan.orderId&&review.orderKey===plan.orderKey&&settled.orderKey===plan.orderKey&&review.snapshotHash===plan.snapshotHash&&settled.snapshotHash===plan.snapshotHash&&review.reviewDigest===plan.reviewDigest&&h.test(review.claim)&&settled.reviewClaim===review.claim&&h.test(settled.txHash),'original single review / wallet settlement not verified');return plan;
}
function verifyOne(plan,txHash,o){
 const {tx,r,b,finalized}=o;must(o.chainId==='0x38'&&h.test(txHash)&&tx?.hash===txHash&&r?.transactionHash===txHash&&tx.blockHash===r.blockHash&&r.blockHash===b?.hash&&r.blockNumber===tx.blockNumber&&r.blockNumber===b.number&&r.status==='0x1'&&BigInt(finalized.number)>=BigInt(b.number)&&o.blockBefore===b.hash&&o.blockAfter===b.hash,'finalized canonical receipt');
 must(lower(tx.to)===plan.contract&&lower(tx.input)===plan.data&&BigInt(tx.value)===0n,'exact payApproved call');
 must(o.contractCodeHash===plan.contractCodeHash&&o.tokenCodeHash===plan.tokenCodeHash&&o.registryCodeHash===plan.registryCodeHash&&o.paid===true,'immutable code and paid state');
 must(r.logs?.length===2||r.logs?.length===3,'exact event count');
 let transfer=0,subsidy=0,approval=0;
 for(const l of r.logs){must(l.removed===false&&l.transactionHash===txHash&&l.blockHash===b.hash,'log provenance');
  if(lower(l.address)===plan.token){const ev=decodeEventLog({abi:tokenABI,topics:l.topics,data:l.data,strict:true});
   if(ev.eventName==='Transfer'){must(lower(ev.args.from)===plan.source&&lower(ev.args.to)===plan.recipient&&ev.args.value===BigInt(plan.amountRaw),'exact source/seller transfer');transfer++;}
   else{must(ev.eventName==='Approval'&&lower(ev.args.owner)===plan.source&&lower(ev.args.spender)===plan.contract,'no unrelated approval');approval++;}
  }else if(lower(l.address)===plan.contract){const ev=decodeEventLog({abi:payABI,topics:l.topics,data:l.data,strict:true});
   must(ev.eventName==='SubsidyPaid'&&ev.args.orderKey===plan.orderKey&&ev.args.snapshotHash===plan.snapshotHash&&lower(ev.args.seller)===plan.recipient&&ev.args.amount===BigInt(plan.amountRaw)&&ev.args.reviewDigest===plan.reviewDigest,'exact subsidy event');subsidy++;
  }else throw Error('unrelated event');
 }
 must(transfer===1&&subsidy===1&&approval<=1,'one exact transfer and subsidy event');
 return {orderId:plan.orderId,jobId:plan.jobId,chain:56,dualFinalized:true,contract:plan.contract,source:plan.source,token:plan.token,registry:plan.registry,recipient:plan.recipient,amountRaw:plan.amountRaw,orderKey:plan.orderKey,snapshotHash:plan.snapshotHash,reviewDigest:plan.reviewDigest,revision:plan.revision,hash:txHash,blockHash:b.hash,blockNumber:b.number};
}
export function verifyAllowanceReceipt(plan,txHash,observations){
 must(plan.executionAllowed===false&&observations?.length===2&&observations[0].provider!==observations[1].provider,'two independent nodes');
 const first=verifyOne(plan,txHash,observations[0]),second=verifyOne(plan,txHash,observations[1]);must(JSON.stringify(first)===JSON.stringify(second),'node disagreement');
 const evidenceDigest=keccak256(toHex(JSON.stringify(['SIDUO:ALLOWANCE:RECEIPT:1',first,plan.contractCodeHash,plan.tokenCodeHash,plan.registryCodeHash])));
 return {...first,evidenceDigest};
}
const paidABI=parseAbi(['function paid(bytes32 orderKey) view returns(bool)','function paused() view returns(bool)','function perOrderCap() view returns(uint256)','function perDayCap() view returns(uint256)','function remainingBudget() view returns(uint256)','function dayPaid(uint256 day) view returns(uint256)','function source() view returns(address)','function token() view returns(address)','function registry() view returns(address)','function reviewer() view returns(address)']);
const stateABI=parseAbi(['function balanceOf(address owner) view returns(uint256)','function allowance(address owner,address spender) view returns(uint256)']);
import {decodeFunctionResult,toHex as hex} from 'viem';
async function commonFinalized(nodes){
 must(nodes?.length===2&&nodes[0].provider!==nodes[1].provider,'independent nodes');
 const f=await Promise.all(nodes.map(async n=>{must(await n.request('eth_chainId',[])==='0x38','chain');return n.request('eth_getBlockByNumber',['finalized',false]);}));
 const number=hex(f.map(x=>BigInt(x.number)).reduce((a,b)=>a<b?a:b));
 const blocks=await Promise.all(nodes.map(n=>n.request('eth_getBlockByNumber',[number,false])));
 must(blocks[0]?.hash===blocks[1]?.hash&&blocks[0].timestamp===blocks[1].timestamp,'common finalized block');return blocks[0];
}
async function call(node,address,abi,name,args,block){return decodeFunctionResult({abi,functionName:name,data:await node.request('eth_call',[{to:address,data:encodeFunctionData({abi,functionName:name,args})},block])});}
export async function collectAllowanceCapacity(config,nodes,now=Math.floor(Date.now()/1000)){
 must(config?.executionAllowed===false&&config.chain===56,'closed read scope');const block=await commonFinalized(nodes),bn=block.number,stamp=Number(BigInt(block.timestamp));
 must(stamp<=now&&now-stamp<=120,'fresh finalized state');
 const day=BigInt(Math.floor((stamp+28800)/86400));
 const result=await Promise.all(nodes.map(async n=>{
  const code=await n.request('eth_getCode',[config.contract,bn]),tcode=await n.request('eth_getCode',[config.token,bn]),rcode=await n.request('eth_getCode',[config.registry,bn]);
  must(keccak256(code)===config.contractCodeHash&&keccak256(tcode)===config.tokenCodeHash&&keccak256(rcode)===config.registryCodeHash,'code pin');
  const rd=async(name,args=[])=>call(n,config.contract,paidABI,name,args,bn);
  const role=await Promise.all(['source','token','registry','reviewer'].map(async key=>lower(await rd(key))===config[key]));
  must(role.every(Boolean),'role pin');
  const paused=await rd('paused'),orderCap=await rd('perOrderCap'),dayCap=await rd('perDayCap'),budget=await rd('remainingBudget'),today=await rd('dayPaid',[day]);
  const sourceBalance=await call(n,config.token,stateABI,'balanceOf',[config.source],bn),allowance=await call(n,config.token,stateABI,'allowance',[config.source,config.contract],bn),escrow=await call(n,config.token,stateABI,'balanceOf',[config.contract],bn);
  must(escrow===0n,'unexpected escrow');const after=await n.request('eth_getBlockByNumber',[bn,false]);must(after.hash===block.hash,'state changed');
  const spendable=[sourceBalance,allowance,budget].reduce((a,b)=>a<b?a:b);
  return {paused,orderCapRaw:String(orderCap),dayCapRaw:String(dayCap),remainingBudgetRaw:String(budget),dayPaidRaw:String(today),sourceBalanceRaw:String(sourceBalance),allowanceRaw:String(allowance),spendableRaw:String(spendable),escrowRaw:String(escrow),blockNumber:String(BigInt(bn)),blockHash:block.hash,timestamp:stamp,chain:56,source:config.source,token:config.token,contract:config.contract,contractCodeHash:config.contractCodeHash,revision:config.revision};
 }));must(JSON.stringify(result[0])===JSON.stringify(result[1]),'capacity disagreement');return {...result[0],dualFinalized:true,providerA:nodes[0].provider,providerB:nodes[1].provider,evidenceDigest:keccak256(toHex(JSON.stringify(['SIDUO:ALLOWANCE:CAPACITY:1',result[0],nodes[0].provider,nodes[1].provider])))};
}
export async function collectAllowanceReceipt(plan,txHash,nodes){
 const state=await commonFinalized(nodes);const observations=await Promise.all(nodes.map(async n=>{
  const [tx,r]=await Promise.all([n.request('eth_getTransactionByHash',[txHash]),n.request('eth_getTransactionReceipt',[txHash])]);
  must(tx?.hash===txHash&&r?.transactionHash===txHash&&r.blockNumber&&BigInt(state.number)>=BigInt(r.blockNumber),'receipt pending');
  const b=await n.request('eth_getBlockByNumber',[r.blockNumber,false]);must(b?.hash===r.blockHash,'receipt canonical');
  const [c,t,g]=await Promise.all([n.request('eth_getCode',[plan.contract,state.number]),n.request('eth_getCode',[plan.token,state.number]),n.request('eth_getCode',[plan.registry,state.number])]);
  const paid=await call(n,plan.contract,paidABI,'paid',[plan.orderKey],state.number);
  const [after,headAfter]=await Promise.all([n.request('eth_getBlockByNumber',[b.number,false]),n.request('eth_getBlockByNumber',[state.number,false])]);
  must(headAfter.hash===state.hash,'finalized state changed');
  return {provider:n.provider,chainId:'0x38',tx,r,b,finalized:state,blockBefore:b.hash,blockAfter:after.hash,contractCodeHash:keccak256(c),tokenCodeHash:keccak256(t),registryCodeHash:keccak256(g),paid};
 }));return verifyAllowanceReceipt(plan,txHash,observations);
}
const registryABI=parseAbi(['function invoices(bytes32 orderKey) view returns(address)','function token() view returns(address)','function reviewer() view returns(address)','function review(bytes32 k,bytes32 p,bytes32 d,bytes32 r)']);
const invoiceABI=parseAbi(['function terms() view returns(bytes32,address,address,uint128,uint16,uint64,uint64,bytes32)','function registry() view returns(address)','function token() view returns(address)','function status() view returns(uint8)','function paymentProof() view returns(bytes32)','function buyerDelivery() view returns(bytes32)','function reviewProof() view returns(bytes32)','function refundRequested() view returns(bool)','function refundProof() view returns(bytes32)','function refundArmed() view returns(bool)']);
const ZERO='0x'+'0'.repeat(64);
export function buildAllowanceReviewPlan({plan,manifest,payment,delivery,observations}){
 must(plan.executionAllowed===false&&manifest?.chain===56&&manifest.asset==='SO'&&manifest.orderId===plan.orderId&&manifest.orderKey===plan.orderKey&&manifest.snapshotHash===plan.snapshotHash&&manifest.registry===plan.registry&&manifest.token===plan.token&&manifest.reviewer===plan.reviewer&&manifest.seller===plan.recipient&&h.test(manifest.vaultCodeHash),'exact order manifest');
 must(payment?.dualFinalized===true&&payment.kind==='order_payment'&&payment.orderId===plan.orderId&&payment.snapshotHash===plan.snapshotHash&&payment.orderKey===plan.orderKey&&h.test(payment.paymentProof)&&h.test(payment.claim)&&delivery?.dualFinalized===true&&delivery.kind==='delivery_accepted'&&delivery.orderId===plan.orderId&&delivery.snapshotHash===plan.snapshotHash&&delivery.orderKey===plan.orderKey&&delivery.paymentClaim===payment.claim&&h.test(delivery.deliveryDigest),'original payment and buyer acceptance');
 must(observations?.length===2&&observations[0].provider!==observations[1].provider,'two nodes');
 const clean=o=>{must(o.chain===56&&o.contractCodeHash===plan.contractCodeHash&&o.registryCodeHash===plan.registryCodeHash&&o.tokenCodeHash===plan.tokenCodeHash&&o.vaultCodeHash===manifest.vaultCodeHash&&o.registryVault===manifest.vault&&o.registry===plan.registry&&o.token===plan.token&&o.orderKey===plan.orderKey&&o.snapshotHash===plan.snapshotHash&&o.seller===plan.recipient&&o.buyer===manifest.buyer&&o.walletRaw===manifest.grossRaw&&o.status===1&&o.paymentProof===payment.paymentProof&&o.deliveryDigest===delivery.deliveryDigest&&o.reviewProof===ZERO&&o.refundProof===ZERO&&o.refundRequested===false&&o.refundArmed===false&&o.blockBefore===o.blockAfter&&h.test(o.blockBefore),'review prerequisites');
  const {provider,...rest}=o;return rest;};
 must(JSON.stringify(clean(observations[0]))===JSON.stringify(clean(observations[1])),'independent review disagreement');
 const data=encodeFunctionData({abi:registryABI,functionName:'review',args:[plan.orderKey,payment.paymentProof,delivery.deliveryDigest,plan.reviewDigest]});
 return {...plan,reviewTx:{from:plan.reviewer,to:plan.registry,data,value:'0x0'},reviewDataHash:keccak256(data),secondReviewRequired:false};
}
export async function collectAllowanceReviewState({plan,manifest,payment,delivery,nodes}){
 const b=await commonFinalized(nodes),bn=b.number;
 const observations=await Promise.all(nodes.map(async n=>{
  const c=async(address,abi,name,args=[])=>call(n,address,abi,name,args,bn);
  const registryVault=lower(await c(plan.registry,registryABI,'invoices',[plan.orderKey]));must(registryVault===manifest.vault,'registry vault');
  const terms=await c(manifest.vault,invoiceABI,'terms');
  const codeHash=async a=>keccak256(await n.request('eth_getCode',[a,bn]));
  const contractCodeHash=await codeHash(plan.contract),registryCodeHash=await codeHash(plan.registry),tokenCodeHash=await codeHash(plan.token),vaultCodeHash=await codeHash(manifest.vault);
  const registry=lower(await c(manifest.vault,invoiceABI,'registry')),token=lower(await c(manifest.vault,invoiceABI,'token')),status=Number(await c(manifest.vault,invoiceABI,'status'));
  const paymentProof=await c(manifest.vault,invoiceABI,'paymentProof'),deliveryDigest=await c(manifest.vault,invoiceABI,'buyerDelivery'),reviewProof=await c(manifest.vault,invoiceABI,'reviewProof'),refundProof=await c(manifest.vault,invoiceABI,'refundProof'),refundRequested=await c(manifest.vault,invoiceABI,'refundRequested'),refundArmed=await c(manifest.vault,invoiceABI,'refundArmed');
  const after=await n.request('eth_getBlockByNumber',[bn,false]);
  return {provider:n.provider,chain:56,contractCodeHash,registryCodeHash,tokenCodeHash,vaultCodeHash,registryVault,registry,token,orderKey:terms[0],buyer:lower(terms[1]),seller:lower(terms[2]),walletRaw:String(terms[3]),snapshotHash:terms[7],status,paymentProof,deliveryDigest,reviewProof,refundProof,refundRequested,refundArmed,blockBefore:b.hash,blockAfter:after.hash};
 }));return buildAllowanceReviewPlan({plan,manifest,payment,delivery,observations});
}
