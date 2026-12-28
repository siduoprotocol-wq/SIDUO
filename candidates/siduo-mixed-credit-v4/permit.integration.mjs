export async function runPermitChecks({rg,n4,sE}){
const {mixedPermit}=await import('./permit.mjs');const {split}=await import('./accounting.mjs');const assert=(await import('node:assert/strict')).default;
const z=k=>'0x'+k.repeat(40), hh=k=>'0x'+k.repeat(64), raw=n=>(BigInt(n)*10n**18n).toString();
const base={chain:56,asset:'SO',token:z('1'),registry:z('2'),routeRevision:'1',decimals:18,buyer:z('3'),seller:z('4'),treasury:z('5'),operator:z('6'),reviewer:z('7'),attester:z('8'),quoteSigner:z('9'),orderId:'11111111-1111-4111-8111-111111111111',requestId:'22222222-2222-4222-8222-222222222222',listingId:'33333333-3333-4333-8333-333333333333',listingRevision:'1',currencyRevision:'1',listingPolicyRevision:'1',globalTermsRevision:'1',stockRevision:'1',eligibilityRevision:'1',eligibilityEvidence:hh('a'),unitRaw:raw(888),units:'1',feeBps:'500',payUntil:'101200',deliverUntil:'706000',fulfillment:'digital'};
const route={chain:56,asset:'SO',token:base.token,registry:base.registry,routeRevision:'1',verified:true,maxOrderRaw:raw(1000),treasury:base.treasury,operator:base.operator,reviewer:base.reviewer,attester:base.attester,quoteSigner:base.quoteSigner,tokenCodeHash:hh('b'),registryCodeHash:hh('c')};
const x=split({unitRaw:base.unitRaw,units:1,creditRaw:raw(10),feeBps:500,maxGrossRaw:route.maxOrderRaw});
const hold={mode:'mixed_v4',executionAllowed:false,orderId:base.orderId,buyer:base.buyer,seller:base.seller,requestId:base.requestId,listingId:base.listingId,units:base.units,sellerConsent:true,sellerConsentRevision:'1',rewardReserveRevision:'1',creditPolicyRevision:'1',baseSnapshot:{...base},...x};
const make=(a=base,b=hold,c=route)=>mixedPermit({base:a,hold:b,route:c,now:100000,codec:rg,ordinaryValidate:n4});
const q=make();assert.equal(q.terms.gross,BigInt(raw(878)));assert.equal(q.split.grossRaw,raw(888));assert.equal(q.executionAllowed,false);assert.equal(q.typedData.domain.verifyingContract,base.registry);
const full=n4(base,{route,hold:{id:base.orderId,buyer:base.buyer,request_id:base.requestId,listing_id:base.listingId,asset:base.asset,registry:base.registry,token:base.token,units:1,total:x.grossRaw,fee:x.feeRaw,snapshot:base},now:100000});
assert.notEqual(q.terms.orderKey,full.terms.orderKey);assert.notEqual(q.terms.snapshotHash,full.terms.snapshotHash);assert.notEqual(q.digest,full.digest);
const manifest={...base,chain:56,vault:z('a'),orderKey:q.terms.orderKey,snapshotHash:q.terms.snapshotHash,grossRaw:x.walletRaw,feeRaw:x.walletFeeRaw,registryCodeHash:route.registryCodeHash,tokenCodeHash:route.tokenCodeHash,vaultCodeHash:hh('d')};
assert.equal(sE(manifest),q.typedData.message.commitment); // exact currently implemented registry commitment encoder
for(const [key,value] of [['grossRaw',raw(1)],['walletRaw',raw(1)],['creditRaw',raw(11)],['sellerNetRaw',raw(1)],['walletFeeRaw',raw(1)],['feeRaw',raw(1)],['creditFeeRaw',raw(1)],['sellerConsent',false],['sellerConsentRevision','0'],['rewardReserveRevision','0'],['buyer',z('a')],['seller',z('a')],['executionAllowed',true],['baseSnapshot',{...base,unitRaw:raw(1)}]])assert.throws(()=>make(base,{...hold,[key]:value}));
assert.throws(()=>make({...base,asset:'USDT'}));assert.throws(()=>make(base,hold,{...route,registry:z('a')}));
for(const k of ['sellerConsentRevision','rewardReserveRevision','creditPolicyRevision'])assert.notEqual(make(base,{...hold,[k]:'2'}).digest,q.digest);
console.log('PASS production bundled codec: 27 permit binding and mutation checks; no signing or transaction');
}
