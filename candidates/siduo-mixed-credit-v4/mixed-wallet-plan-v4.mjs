// Closed candidate: returns one exact member wallet action, never signs or sends.
// The existing verified invoice registry is reused, with V4 wallet portion (not gross).
import {keccak256,encodeAbiParameters,parseAbi,encodeFunctionData,decodeFunctionResult,toHex} from 'viem';
const addr=/^0x[0-9a-f]{40}$/,hash=/^0x[0-9a-f]{64}$/,raw=/^(0|[1-9][0-9]{0,77})$/;
const Z='0x'+'0'.repeat(64);const lower=s=>String(s).toLowerCase();const must=(x,m)=>{if(!x)throw Error(m)};
const n=s=>{must(typeof s==='string'&&raw.test(s),'canonical amount');return BigInt(s)};
const V=parseAbi(['function pay()','function acceptDelivery(bytes32 d)','function requestRefund()','function status() view returns(uint8)','function paymentProof() view returns(bytes32)','function buyerDelivery() view returns(bytes32)','function reviewProof() view returns(bytes32)','function refundProof() view returns(bytes32)','function refundRequested() view returns(bool)','function refundArmed() view returns(bool)','function terms() view returns(bytes32,address,address,uint128,uint16,uint64,uint64,bytes32)','function registry() view returns(address)','function token() view returns(address)','function fee() view returns(uint256)']);
const R=parseAbi(['function invoices(bytes32) view returns(address)','function intakeActive() view returns(bool)','function settlementActive() view returns(bool)']);
const T=parseAbi(['function balanceOf(address) view returns(uint256)','function allowance(address owner,address spender) view returns(uint256)','function approve(address spender,uint256 amount)']);
const fields=['token','registry','vault','buyer','seller','treasury','attester','reviewer','operator','quoteSigner'];
const hashFields=['orderKey','snapshotHash','registryCodeHash','vaultCodeHash','tokenCodeHash'];
const pinFields=['asset','registry','token','registryCodeHash','tokenCodeHash','operator','reviewer','attester','quoteSigner','treasury'];
export function mixedManifestDigest(m){
 must(m?.chain===56&&m.asset==='SO'&&fields.every(k=>addr.test(m[k])&&m[k]!=='0x'+'0'.repeat(40))&&new Set(fields.map(k=>m[k])).size===fields.length,'manifest roles');
 must(hashFields.every(k=>hash.test(m[k])&&m[k]!==Z),'manifest hashes');
 const [gross,fee,bps,pay,deliver]=['grossRaw','feeRaw','feeBps','payUntil','deliverUntil'].map(k=>n(m[k]));
 must(gross>0n&&gross<2n**128n&&bps<10000n&&fee===gross*bps/10000n&&fee<gross&&pay>0n&&deliver>pay&&deliver<2n**64n,'manifest amounts');
 const types=['uint256','string',...Array(10).fill('address'),...Array(5).fill('bytes32'),'uint256','uint256','uint16','uint64','uint64'];
 return keccak256(encodeAbiParameters(types.map(type=>({type})),[56n,m.asset,...fields.map(k=>m[k]),...hashFields.map(k=>m[k]),gross,fee,Number(bps),pay,deliver]));
}
function context(ctx,actor,route){
 const m=ctx?.manifest,b=ctx?.baseSnapshot,p=ctx?.permit,prev=ctx?.previous?.registered;
 must(ctx?.mode==='mixed_v4'&&ctx.executionAllowed===false&&m?.orderId===ctx.orderId&&ctx.buyer===actor&&m.buyer===actor&&b?.buyer===actor&&b.orderId===ctx.orderId&&ctx.seller===m.seller&&b.seller===m.seller&&b.asset==='SO'&&route?.verified===true&&route.chain===56&&pinFields.every(k=>m[k]===route[k]),'identity/route');
 must(p?.orderId===ctx.orderId&&p.orderKey===m.orderKey&&p.snapshotHash===m.snapshotHash&&m.digest===mixedManifestDigest(m),'permit/manifest');
 must(prev?.kind==='registered'&&prev.dualFinalized===true&&prev.orderId===ctx.orderId&&prev.orderKey===m.orderKey&&prev.snapshotHash===m.snapshotHash&&prev.vault===m.vault&&prev.manifest===m.digest,'registration receipt');
 must(n(ctx.grossRaw)===n(ctx.creditRaw)+n(ctx.walletRaw)&&n(ctx.grossRaw)===n(b.unitRaw)*n(b.units)&&n(ctx.creditRaw)>0n&&ctx.walletRaw===m.grossRaw&&ctx.walletFeeRaw===m.feeRaw&&b.feeBps===m.feeBps&&b.payUntil===m.payUntil&&b.deliverUntil===m.deliverUntil&&n(ctx.grossRaw)<=n(route.maxOrderRaw),'full and wallet split');
 return m;
}
export function buildMixedWalletAction({ctx,actor,route,action,state,now}){
 const m=context(ctx,actor,route);
 must(state?.dualFinalized===true&&state.chain===56&&state.vault===m.vault&&state.orderKey===m.orderKey&&state.snapshotHash===m.snapshotHash&&state.manifestDigest===m.digest&&hash.test(state.blockHash)&&Number.isSafeInteger(now)&&Number.isSafeInteger(state.timestamp)&&now-state.timestamp>=0&&now-state.timestamp<=120,'fresh finalized state');
 const tx=(to,abi,functionName,args=[])=>({chainId:56,from:actor,to,value:'0x0',data:encodeFunctionData({abi,functionName,args})});
 const base={orderId:ctx.orderId,mode:'mixed_v4',action,asset:'SO',orderKey:m.orderKey,snapshotHash:m.snapshotHash,vault:m.vault,registry:m.registry,token:m.token,seller:m.seller,payUntil:m.payUntil,deliverUntil:m.deliverUntil,grossRaw:ctx.grossRaw,creditRaw:ctx.creditRaw,walletRaw:ctx.walletRaw,executionAllowed:false};
 if(action==='pay'){
  must(ctx.state==='awaiting_payment'&&state.status===0&&state.intakeActive===true&&state.vaultBalanceRaw==='0'&&!state.refundRequested&&!state.refundArmed&&state.paymentProof===Z&&n(m.payUntil)>BigInt(now),'not payable');
  if(n(state.buyerBalanceRaw)<n(ctx.walletRaw))return {...base,status:'insufficient_balance',walletPlan:null};
  if(n(state.allowanceRaw)!==n(ctx.walletRaw))return {...base,status:'approve_exact',walletPlan:tx(m.token,T,'approve',[m.vault,n(ctx.walletRaw)])};
  return {...base,status:'pay_exact',walletPlan:tx(m.vault,V,'pay')};
 }
 const pay=ctx.previous?.order_payment,att=ctx.previous?.payment_attested;
 must([pay,att].every(x=>x?.dualFinalized===true&&x.orderId===ctx.orderId&&x.orderKey===m.orderKey&&x.snapshotHash===m.snapshotHash)&&pay.amountRaw===ctx.walletRaw&&att.paymentProof===pay.paymentProof&&att.paymentClaim===pay.claim&&state.paymentProof===pay.paymentProof&&state.vaultBalanceRaw===ctx.walletRaw&&state.status===1&&state.settlementActive===true&&state.reviewProof===Z&&state.deliveryDigest===Z&&state.refundProof===Z&&state.refundRequested===false&&state.refundArmed===false,'paid state binding');
 if(action==='accept'){
  must(ctx.state==='delivered'&&hash.test(ctx.sellerDeliveryDigest)&&ctx.sellerDeliveryDigest!==Z&&n(m.deliverUntil)>BigInt(now),'not deliverable');
  return {...base,status:'accept_delivery',walletPlan:tx(m.vault,V,'acceptDelivery',[ctx.sellerDeliveryDigest])};
 }
 if(action==='refund'){
  must(['paid','delivered'].includes(ctx.state)&&!ctx.previous.delivery_accepted,'refund restricted');
  return {...base,status:'request_refund',walletPlan:tx(m.vault,V,'requestRefund')};
 }
 throw Error('unknown action');
}
export async function collectMixedWalletState({ctx,actor,route,nodes,now}){
 const m=context(ctx,actor,route);
 must(nodes?.length===2&&nodes[0].provider!==nodes[1].provider,'two independent nodes');
 const tips=await Promise.all(nodes.map(async x=>{must(await x.request('eth_chainId',[])==='0x38','chain');return x.request('eth_getBlockByNumber',['finalized',false])}));
 const bn=toHex(tips.map(t=>BigInt(t.number)).reduce((a,b)=>a<b?a:b));
 const blocks=await Promise.all(nodes.map(x=>x.request('eth_getBlockByNumber',[bn,false])));
 must(blocks[0]?.hash===blocks[1]?.hash&&blocks[0].timestamp===blocks[1].timestamp,'block consensus');
 const timestamp=Number(BigInt(blocks[0].timestamp));must(timestamp<=now&&now-timestamp<=120,'fresh block');
 const results=await Promise.all(nodes.map(async x=>{
  const before=await x.request('eth_getBlockByNumber',[bn,false]);must(before.hash===blocks[0].hash,'canonical');
  const read=async(to,abi,name,args=[])=>decodeFunctionResult({abi,functionName:name,data:await x.request('eth_call',[{to,data:encodeFunctionData({abi,functionName:name,args})},bn])});
  for(const [key,h] of [['registry','registryCodeHash'],['token','tokenCodeHash'],['vault','vaultCodeHash']])must(keccak256(await x.request('eth_getCode',[m[key],bn]))===m[h],'code hash pin');
  const [vault,terms,token,registry,fee,status,paymentProof,deliveryDigest,reviewProof,refundProof,refundRequested,refundArmed,settlementActive,intakeActive,vaultBalance,buyerBalance,allowance]=await Promise.all([
   read(m.registry,R,'invoices',[m.orderKey]),read(m.vault,V,'terms'),read(m.vault,V,'token'),read(m.vault,V,'registry'),read(m.vault,V,'fee'),read(m.vault,V,'status'),read(m.vault,V,'paymentProof'),read(m.vault,V,'buyerDelivery'),read(m.vault,V,'reviewProof'),read(m.vault,V,'refundProof'),read(m.vault,V,'refundRequested'),read(m.vault,V,'refundArmed'),read(m.registry,R,'settlementActive'),read(m.registry,R,'intakeActive'),read(m.token,T,'balanceOf',[m.vault]),read(m.token,T,'balanceOf',[actor]),read(m.token,T,'allowance',[actor,m.vault])]);
  must(lower(vault)===m.vault&&lower(token)===m.token&&lower(registry)===m.registry&&String(fee)===m.feeRaw&&terms[0]===m.orderKey&&lower(terms[1])===m.buyer&&lower(terms[2])===m.seller&&String(terms[3])===m.grossRaw&&String(terms[4])===m.feeBps&&String(terms[5])===m.payUntil&&String(terms[6])===m.deliverUntil&&terms[7]===m.snapshotHash,'exact immutable invoice');
  must((await x.request('eth_getBlockByNumber',[bn,false])).hash===before.hash,'reorg');
  return {dualFinalized:true,chain:56,vault:m.vault,orderKey:m.orderKey,snapshotHash:m.snapshotHash,manifestDigest:m.digest,blockHash:before.hash,blockNumber:String(BigInt(bn)),timestamp,status:Number(status),paymentProof,deliveryDigest,reviewProof,refundProof,refundRequested,refundArmed,settlementActive,intakeActive,vaultBalanceRaw:String(vaultBalance),buyerBalanceRaw:String(buyerBalance),allowanceRaw:String(allowance)};
 }));must(JSON.stringify(results[0])===JSON.stringify(results[1]),'state disagreement');return results[0];
}
