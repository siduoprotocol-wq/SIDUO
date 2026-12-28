export async function runPermitChecks({rg,n4,sE,pa}){
const {mixedPermit,verifyMixedRegistrationPlan,observeMixedRegistration,observeMixedWalletEvent}=await import('./permit.mjs');const {split}=await import('./accounting.mjs');const assert=(await import('node:assert/strict')).default;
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
const signature='0x'+'0'.repeat(63)+'1'+'0'.repeat(63)+'1'+'1b';
const pinned={orderId:base.orderId,orderKey:q.terms.orderKey,snapshotHash:q.terms.snapshotHash,fullSnapshotHash:q.fullSnapshotHash,commitment:q.typedData.message.commitment,digest:q.digest};
const codec={...rg,recoverTypedDataAddress:async()=>base.quoteSigner};const routeOpen={...route,enabled:true};
const params={base,hold,route:routeOpen,now:100000,codec,ordinaryValidate:n4,signature,pinned};
const verified=await verifyMixedRegistrationPlan(params);assert.equal(verified.executionAllowed,false);assert.equal(verified.from,base.operator);assert.equal(verified.to,base.registry);assert.equal(verified.dataHash,rg.keccak256(verified.data));
for(const bad of [{...params,pinned:{...pinned,snapshotHash:hh('f')}},{...params,signature:signature.slice(0,-2)+'00'},{...params,codec:{...codec,recoverTypedDataAddress:async()=>base.buyer}},{...params,signature:'0x'+'0'.repeat(130)}])await assert.rejects(()=>verifyMixedRegistrationPlan(bad));
const registryCode='0x6101',tokenCode='0x6102',vaultCode='0x6103',vault=z('a');
const realRoute={...routeOpen,registryCodeHash:rg.keccak256(registryCode),tokenCodeHash:rg.keccak256(tokenCode)};
const encoded=await verifyMixedRegistrationPlan({...params,route:realRoute});
const txHash=hh('a'),blockHash=hh('e'),block={hash:blockHash,number:'0x10',timestamp:'0x186a0'};
const transaction={hash:txHash,from:base.operator,to:base.registry,input:encoded.data,value:'0x0',blockHash,blockNumber:block.number,transactionIndex:'0x1'};
const log={address:base.registry,transactionHash:txHash,blockHash,removed:false,topics:[rg.keccak256(rg.toHex('Registered(bytes32,address,bytes32)')),pinned.orderKey,'0x'+vault.slice(2).padStart(64,'0')],data:pinned.commitment};
const receipt={transactionHash:txHash,blockHash,blockNumber:block.number,status:'0x1',logs:[log]};
const source=(provider,bad=false)=>({provider,request:async(method,args)=>{switch(method){case 'eth_chainId':return '0x38';case 'eth_getTransactionByHash':return bad?{...transaction,input:'0x'}:transaction;case 'eth_getTransactionReceipt':return receipt;case 'eth_getBlockByNumber':return block;case 'eth_getCode':return args[0]===base.registry?registryCode:args[0]===base.token?tokenCode:vaultCode;default:throw Error('unexpected method')}}});
const verifier=async({manifest,txHash,kind})=>({...manifest,manifest:manifest.digest,kind,txHash,registrationMethod:'permit',permitSignature:signature,commitment:pinned.commitment,blockHash,timestamp:'100000'});
const observeParams={nodes:[source('a'),source('b')],route:realRoute,base,hold,pinned,signature,txHash,codec,ordinaryValidate:n4,compiledVerify:(x)=>rg.keccak256(x),compiledVault:{},manifestDigest:m=>rg.keccak256(rg.toHex(JSON.stringify(m))),verifyLifecycle:verifier};
// mock manifestDigest must be stable if used after digest field appended
observeParams.manifestDigest=pa;
const observed=await observeMixedRegistration(observeParams);assert.equal(observed.manifest.grossRaw,raw(878));assert.equal(observed.manifest.feeRaw,(439n*10n**17n).toString());assert.equal(observed.proof.dualFinalized,true);assert.equal(observed.proof.orderId,base.orderId);
await assert.rejects(()=>observeMixedRegistration({...observeParams,nodes:[source('a'),source('b',true)]}));
const pp=await observeMixedWalletEvent({nodes:observeParams.nodes,manifest:observed.manifest,txHash,kind:'order_payment',previous:{},codec,manifestDigest:observeParams.manifestDigest,verifyLifecycle:verifier});assert.equal(pp.dualFinalized,true);assert.ok(pp.evidenceDigest);
console.log('PASS production bundled codec: 42 permit, registration adapter and mutation checks; no signing or transaction');
}
