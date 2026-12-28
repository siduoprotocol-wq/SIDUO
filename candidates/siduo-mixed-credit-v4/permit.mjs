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
