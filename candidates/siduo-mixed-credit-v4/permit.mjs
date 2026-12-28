// Closed versioned quote encoder. Does NOT sign permits or broadcast.
// codec is the same pinned EVM codec as the ordinary mall runtime; ordinary validator
// is reused to validate the full original product snapshot against the mixed stock hold.
import {split} from './accounting.mjs';
const must=(x,m)=>{if(!x)throw Error(m)};
const h=/^0x[0-9a-f]{64}$/;
const canonicalInt=/^[1-9][0-9]{0,19}$/;
const fields=['grossRaw','creditRaw','walletRaw','feeRaw','walletFeeRaw','creditFeeRaw','walletNetRaw','creditNetRaw','sellerNetRaw'];
const abiTerms={type:'tuple',components:[{name:'orderKey',type:'bytes32'},{name:'buyer',type:'address'},{name:'seller',type:'address'},{name:'gross',type:'uint128'},{name:'feeBps',type:'uint16'},{name:'payUntil',type:'uint64'},{name:'deliverUntil',type:'uint64'},{name:'snapshotHash',type:'bytes32'}]};
export function mixedPermit({base,hold,route,now,codec,ordinaryValidate}){
 must(base?.asset==='SO'&&base.chain===56&&route?.verified===true&&hold?.mode==='mixed_v4'&&hold.executionAllowed===false,'closed SO scope');
 must(hold.orderId===base.orderId&&hold.buyer===base.buyer&&hold.seller===base.seller&&hold.requestId===base.requestId&&hold.listingId===base.listingId&&hold.units===base.units,'mixed hold identity');
 must(hold.sellerConsent===true&&canonicalInt.test(hold.sellerConsentRevision)&&canonicalInt.test(hold.rewardReserveRevision)&&canonicalInt.test(hold.creditPolicyRevision),'revisions/consent');
 const x=split({unitRaw:base.unitRaw,units:Number(base.units),creditRaw:hold.creditRaw,feeBps:Number(base.feeBps),maxGrossRaw:route.maxOrderRaw});
 must(fields.every(k=>hold[k]===x[k]),'frozen split mismatch');
 // This is a validation projection of the one mixed hold, not a normal stock_hold record.
 const validationProjection={id:hold.orderId,buyer:hold.buyer,request_id:hold.requestId,listing_id:hold.listingId,asset:'SO',registry:base.registry,token:base.token,units:Number(base.units),total:x.grossRaw,fee:x.feeRaw,snapshot:hold.baseSnapshot};
 const full=ordinaryValidate(base,{route,hold:validationProjection,now});
 must(h.test(full.terms.snapshotHash)&&full.terms.gross===BigInt(x.grossRaw)&&full.feeRaw===x.feeRaw,'full purchase binding');
 const snapshotHash=codec.keccak256(codec.toHex(JSON.stringify(['SIDUO:MALL:MIXED:SNAPSHOT:4',full.terms.snapshotHash,hold.sellerConsentRevision,hold.rewardReserveRevision,hold.creditPolicyRevision,...fields.map(k=>x[k])])));
 const terms={...full.terms,orderKey:codec.keccak256(codec.toHex('SIDUO:MALL:MIXED:ORDER:4:'+base.orderId)),snapshotHash,gross:BigInt(x.walletRaw)};
 must(terms.orderKey!==full.terms.orderKey&&snapshotHash!==full.terms.snapshotHash,'version separation');
 const commitment=codec.keccak256(codec.encodeAbiParameters([{type:'uint256'},{type:'address'},{type:'address'},{type:'address'},abiTerms],[56n,base.registry,base.token,base.treasury,terms]));
 const typedData={domain:{name:'SIDUO SO Mall Invoice',version:'1',chainId:56,verifyingContract:base.registry},types:{MallOrderPermit:[{name:'commitment',type:'bytes32'}]},primaryType:'MallOrderPermit',message:{commitment}};
 return {terms,typedData,digest:codec.hashTypedData(typedData),fullSnapshotHash:full.terms.snapshotHash,split:x,executionAllowed:false};
}

const permitABI=[{type:'function',name:'registerWithPermit',stateMutability:'nonpayable',inputs:[{...abiTerms,name:'t'},{name:'signature',type:'bytes'}],outputs:[]}];
// Closed registration plan verification. Must be called by separately scoped quote/observer adapter.
// No signature creation. Recover the exact existing quote signer from a caller-supplied signature.
export async function verifyMixedRegistrationPlan({base,hold,route,now,codec,ordinaryValidate,signature,pinned}){
 const q=mixedPermit({base,hold,route,now,codec,ordinaryValidate});
 must(route.enabled===true&&route.quoteSigner===base.quoteSigner&&/^0x[0-9a-f]{130}$/.test(signature??''),'pinned signer');
 must(pinned?.orderId===base.orderId&&pinned.orderKey===q.terms.orderKey&&pinned.snapshotHash===q.terms.snapshotHash&&pinned.fullSnapshotHash===q.fullSnapshotHash&&pinned.commitment===q.typedData.message.commitment&&pinned.digest===q.digest,'frozen mixed permit');
 const half=0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n,sigS=BigInt('0x'+signature.slice(66,130)),v=parseInt(signature.slice(130),16);
 must(sigS>0n&&sigS<=half&&[27,28].includes(v),'canonical signature');
 must(String(await codec.recoverTypedDataAddress({...q.typedData,signature})).toLowerCase()===base.quoteSigner,'wrong quote signer');
 const data=codec.encodeFunctionData({abi:permitABI,functionName:'registerWithPermit',args:[q.terms,signature]});
 return {...q,orderId:base.orderId,asset:'SO',chainId:56,from:base.operator,to:base.registry,value:'0',data,dataHash:codec.keccak256(data),executionAllowed:false};
}

const registeredABI=[{type:'event',name:'Registered',inputs:[{name:'key',type:'bytes32',indexed:true},{name:'vault',type:'address',indexed:true},{name:'commitment',type:'bytes32',indexed:false}]}];
const lower=x=>String(x).toLowerCase();
const addr=/^0x[0-9a-f]{40}$/;
// Reuse production compiled vault verifier, manifest digest and independently finalized
// lifecycle verifier; this V4 adapter changes only exact registration bindings.
export async function observeMixedRegistration({nodes,route,base,hold,pinned,signature,txHash,codec,ordinaryValidate,compiledVerify,compiledVault,manifestDigest,verifyLifecycle}){
 must(nodes?.length===2&&nodes[0].provider!==nodes[1].provider&&h.test(txHash),'two independent nodes');
 const observations=await Promise.all(nodes.map(async node=>{
  must(await node.request('eth_chainId',[])==='0x38','chain');
  const [tx,r,finalized]=await Promise.all([node.request('eth_getTransactionByHash',[txHash]),node.request('eth_getTransactionReceipt',[txHash]),node.request('eth_getBlockByNumber',['finalized',false])]);
  must(tx?.hash===txHash&&r?.transactionHash===txHash&&r.status==='0x1'&&tx.blockHash===r.blockHash&&tx.blockNumber===r.blockNumber&&BigInt(finalized.number)>=BigInt(r.blockNumber)&&lower(tx.from)===route.operator&&lower(tx.to)===route.registry&&tx.value==='0x0'&&r.logs?.length===1,'receipt identity');
  const block=await node.request('eth_getBlockByNumber',[r.blockNumber,false]);
  must(block?.hash===r.blockHash&&block.number===r.blockNumber,'canonical registration');
  const q=await verifyMixedRegistrationPlan({base,hold,route,now:Number(BigInt(block.timestamp)),codec,ordinaryValidate,signature,pinned});
  must(q.data===lower(tx.input),'exact mixed registration calldata');
  const log=r.logs[0];must(lower(log.address)===route.registry&&log.transactionHash===txHash&&log.blockHash===block.hash&&log.removed===false,'event provenance');
  const decoded=codec.decodeEventLog({abi:registeredABI,topics:log.topics,data:log.data,strict:true});
  const vault=lower(decoded.args.vault);must(decoded.eventName==='Registered'&&decoded.args.key===pinned.orderKey&&decoded.args.commitment===pinned.commitment&&addr.test(vault)&&vault!=='0x'+'0'.repeat(40),'event identity');
  const blockRef={blockHash:block.hash,requireCanonical:true};
  const [vaultCode,registryCode,tokenCode]=await Promise.all([node.request('eth_getCode',[vault,blockRef]),node.request('eth_getCode',[route.registry,blockRef]),node.request('eth_getCode',[route.token,blockRef])]);
  must(codec.keccak256(registryCode)===route.registryCodeHash&&codec.keccak256(tokenCode)===route.tokenCodeHash,'route code pins');
  const vaultCodeHash=compiledVerify(vaultCode,compiledVault);
  must((await node.request('eth_getBlockByNumber',[block.number,false])).hash===block.hash,'canonical post');
  return {vault,vaultCodeHash,blockHash:block.hash,blockNumber:block.number,txIndex:tx.transactionIndex};
 }));
 must(JSON.stringify(observations[0])===JSON.stringify(observations[1]),'independent registration differs');
 const d=observations[0];
 const m={orderId:base.orderId,chain:56,asset:'SO',token:base.token,registry:base.registry,vault:d.vault,buyer:base.buyer,seller:base.seller,treasury:base.treasury,attester:base.attester,reviewer:base.reviewer,operator:base.operator,quoteSigner:base.quoteSigner,orderKey:pinned.orderKey,snapshotHash:pinned.snapshotHash,registryCodeHash:route.registryCodeHash,tokenCodeHash:route.tokenCodeHash,vaultCodeHash:d.vaultCodeHash,grossRaw:hold.walletRaw,feeRaw:hold.walletFeeRaw,feeBps:base.feeBps,payUntil:base.payUntil,deliverUntil:base.deliverUntil};
 m.digest=manifestDigest(m);
 const p=await verifyLifecycle({nodes,manifest:m,txHash,kind:'registered'});
 must(p?.kind==='registered'&&p.txHash===txHash&&p.registrationMethod==='permit'&&p.permitSignature===signature&&p.manifest===m.digest&&p.commitment===pinned.commitment,'registration proof binding');
 return {manifest:m,proof:bindVerifiedLifecycle(p,m,codec),executionAllowed:false};
}
// Only use on the output of the existing scoped independent verifier; no browser input.
function bindVerifiedLifecycle(p,m,codec){
 must(p?.chain===56&&p.asset===m.asset&&p.registry===m.registry&&p.token===m.token&&p.vault===m.vault&&p.orderKey===m.orderKey&&p.snapshotHash===m.snapshotHash&&p.manifest===m.digest,'lifecycle manifest');
 const keys=Object.keys(p).sort(),evidenceDigest=codec.keccak256(codec.toHex(JSON.stringify(['SIDUO:MALL:MIXED:VERIFIED:4',m.orderId,...keys.map(k=>[k,p[k]])])));
 return {...p,orderId:m.orderId,dualFinalized:true,evidenceDigest};
}
export async function observeMixedWalletEvent({nodes,manifest,txHash,kind,previous,codec,manifestDigest,verifyLifecycle}){
 must(nodes?.length===2&&nodes[0].provider!==nodes[1].provider&&manifest.asset==='SO'&&manifest.digest===manifestDigest(manifest)&&h.test(txHash)&&['order_payment','payment_attested','delivery_accepted','delivery_reviewed','settled','cancelled','refund_requested','refund_attested','refund_reviewed','refunded'].includes(kind),'wallet event scope');
 const p=await verifyLifecycle({nodes,manifest,txHash,kind,previous});
 must(p?.kind===kind&&p.txHash===txHash,'exact lifecycle receipt');
 return bindVerifiedLifecycle(p,manifest,codec);
}
