// CLOSED accounting candidate. No network calls, signing, database writes, or real token execution.
// Production adapter must supply authenticated actors and independently verified finalized receipts.
import {createHash} from 'node:crypto';
const raw = n=> {if(typeof n!=='string'||!/^(0|[1-9]\d{0,77})$/.test(n))throw Error('raw amount'); return BigInt(n)};
const str=n=>n.toString();
const hash=(domain,...parts)=>'0x'+createHash('sha256').update(JSON.stringify([domain,...parts])).digest('hex');
const isId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
function ok(cond,m){if(!cond)throw Error(m)}
export function split({unitRaw,units,creditRaw,feeBps,maxGrossRaw}) {
  ok(Number.isInteger(units)&&units>=1&&units<=100,'units');
  ok(Number.isInteger(feeBps)&&feeBps>=0&&feeBps<10000,'fee');
  const gross=raw(unitRaw)*BigInt(units),credit=raw(creditRaw);
  ok(gross>0n&&gross<=raw(maxGrossRaw)&&gross<(1n<<128n),'gross');
  // Full-credit and zero-credit orders retain their already separate paths.
  ok(credit>0n&&credit<gross,'mixed-only credit');
  const wallet=gross-credit,fee=gross*BigInt(feeBps)/10000n,walletFee=wallet*BigInt(feeBps)/10000n,creditFee=fee-walletFee;
  const walletNet=wallet-walletFee,creditNet=credit-creditFee;
  ok(walletNet>0n&&creditNet>=0n&&walletNet+creditNet===gross-fee,'balance');
  return Object.freeze({grossRaw:str(gross),creditRaw:str(credit),walletRaw:str(wallet),feeRaw:str(fee),walletFeeRaw:str(walletFee),creditFeeRaw:str(creditFee),walletNetRaw:str(walletNet),creditNetRaw:str(creditNet),sellerNetRaw:str(gross-fee)});
}
export function closedCandidate(seed, verifyReceipt) {
  // No exported network or privileged mutation capability. This is a local transaction model.
  let state=structuredClone(seed);
  const tx=fn=>{const draft=structuredClone(state);const result=fn(draft);state=draft;return structuredClone(result)};
  const get=(s,id)=>{ok(s.orders[id],'unknown order');return s.orders[id]};
  const remaining=(s,buyer)=>raw(s.grants[buyer]??'0')-Object.values(s.orders).filter(o=>o.buyer===buyer&&!['expired','cancelled','refunded'].includes(o.state)).reduce((x,o)=>x+raw(o.terms.creditRaw),0n)-raw(s.existingCreditUsed[buyer]??'0');
  const committed=s=>Object.values(s.orders).filter(o=>!['expired','cancelled','refunded'].includes(o.state)).reduce((x,o)=>x+raw(o.terms.creditRaw),0n)+raw(s.existingReserveCommittedRaw);
  const quote=(s,buyer,request,li,units,credit,now)=>{
    ok(s.enabled&&s.rewardReserveVerified,'closed');
    ok(s.members.includes(buyer)&&isId(request),'member');
    const p=s.listings[li];ok(p?.approved&&p.asset==='SO'&&p.creditConsent&&s.members.includes(p.seller)&&p.seller!==buyer,'seller or listing');
    ok(Number.isSafeInteger(now)&&now>=0,'time');
    const terms=split({unitRaw:p.unitRaw,units,creditRaw:credit,feeBps:s.feeBps,maxGrossRaw:s.maxGrossRaw});
    ok(raw(credit)<=remaining(s,buyer),'insufficient credit');ok(committed(s)+raw(credit)<=raw(s.reserveCeilingRaw),'insufficient independent reserve');
    ok(p.stock>=units,'stock');
    const orderId=hash('SIDUO:MIXED:ORDER:V4',buyer,request);
    const identity={chain:56,asset:'SO',orderId,buyer,seller:p.seller,listingId:li,request,units,unitRaw:p.unitRaw,listingRevision:p.revision,stockRevision:p.stockRevision,policyRevision:s.policyRevision,consentRevision:p.consentRevision,rewardReserveRevision:s.rewardReserveRevision,feeBps:s.feeBps,fulfillment:p.fulfillment,payUntil:now+1200,deliverUntil:now+1200+7*86400,...terms};
    const snapshotHash=hash('SIDUO:MIXED:FULL-TERMS:V4',identity);
    return Object.freeze({...identity,snapshotHash,orderKey:hash('SIDUO:MIXED:INVOICE:V4',orderId,snapshotHash)});
  };
  const claim=(s,o,kind,e)=>{
    // Actual adapter must verify chain, token, registry, compiled vault, exact immutable terms,
    // common finalized block and event provenance; it is intentionally not implemented here.
    ok(verifyReceipt(e,{orderId:o.orderId,orderKey:o.orderKey,snapshotHash:o.snapshotHash,kind,asset:'SO',buyer:o.buyer,seller:o.seller,terms:o.terms,payUntil:o.payUntil})===true,'unverified proof');
    ok(/^0x[0-9a-f]{64}$/.test(e.hash??'')&&!s.externalClaims.includes(e.hash),'global hash claim');
    const old=s.claims[e.hash];if(old){ok(old.orderId===o.orderId&&old.kind===kind&&old.digest===hash('SIDUO:MIXED:PROOF',e),'receipt already claimed');return false}
    s.claims[e.hash]={orderId:o.orderId,kind,digest:hash('SIDUO:MIXED:PROOF',e)};return true;
  };
  const reserve=(buyer,request,expected,now)=>tx(s=>{
    const id=hash('SIDUO:MIXED:ORDER:V4',buyer,request),old=s.orders[id];
    if(old){ok(old.snapshotHash===expected.snapshotHash&&old.quoteDigest===hash('full',expected),'request conflict');return old}
    ok(expected.buyer===buyer&&expected.request===request,'actor');
    const issuedAt=expected.payUntil-1200;ok(now>=issuedAt&&now<expected.payUntil,'expired quote');
    const actual=quote(s,buyer,request,expected.listingId,expected.units,expected.creditRaw,issuedAt);
    ok(JSON.stringify(actual)===JSON.stringify(expected),'changed quote');
    const p=s.listings[expected.listingId];
    // Both legs reserve one stock hold, one credit reservation, in the same transaction.
    p.stock-=actual.units;
    const terms=Object.fromEntries(Object.keys(split({unitRaw:actual.unitRaw,units:actual.units,creditRaw:actual.creditRaw,feeBps:actual.feeBps,maxGrossRaw:s.maxGrossRaw})).map(k=>[k,actual[k]]));
    const o={...actual,terms,state:'reserved',quoteDigest:hash('full',actual),stockReleased:false};
    s.orders[id]=o;return o;
  });
  const apply=(id,kind,e)=>tx(s=>{
    const o=get(s,id);const old=s.claims[e.hash];
    if(old){claim(s,o,kind,e);return o}
    const req=(when,amount)=>{ok(o.state===when,'wrong stage');if(amount!==undefined)ok(e.amountRaw===amount,'wrong amount');ok(claim(s,o,kind,e),'claim')};
    if(kind==='registered'){req('reserved');o.state='awaiting_payment'}
    else if(kind==='paid'){req('awaiting_payment',o.terms.walletRaw);ok(Number.isSafeInteger(e.timestamp)&&e.timestamp<o.payUntil,'late payment');o.state='paid'}
    else if(kind==='expired_unpaid'){ok(['reserved','awaiting_payment'].includes(o.state)&&Number.isSafeInteger(e.timestamp)&&e.timestamp>o.payUntil&&e.vaultBalanceRaw==='0'&&e.paymentProof==='0x'+'0'.repeat(64),'unsafe expiry');ok(claim(s,o,kind,e),'claim');ok(!o.stockReleased,'stock released');s.listings[o.listingId].stock+=o.units;o.stockReleased=true;o.state='expired'}
    else if(kind==='cancelled'){req('awaiting_payment');ok(!o.stockReleased,'stock released');s.listings[o.listingId].stock+=o.units;o.stockReleased=true;o.state='cancelled'}
    else if(kind==='wallet_settled'){req('reviewed',o.terms.walletNetRaw);ok(e.feeRaw===o.terms.walletFeeRaw,'wallet fee');o.state=raw(o.terms.creditNetRaw)>0n?'credit_due':'settled'}
    else if(kind==='wallet_refunded'){req('refund_reviewed',o.terms.walletRaw);o.state='refunded';/* no auto-restock for paid/refunded goods */}
    else if(kind==='credit_paid'){req('credit_due',o.terms.creditNetRaw);ok(e.jobId===hash('SIDUO:MIXED:CREDIT-JOB:V4',o.orderId,o.snapshotHash)&&e.recipient===o.seller&&e.reserveRevision===o.rewardReserveRevision,'subsidy job');o.state='settled'}
    else throw Error('unknown receipt');
    return o;
  });
  const step=(actor,id,action)=>tx(s=>{
    const o=get(s,id);if(action==='deliver'){ok(o.state==='paid'&&actor===o.seller,'delivery');o.state='delivered'}
    else if(action==='accept'){ok(o.state==='delivered'&&actor===o.buyer,'acceptance');o.state='received'}
    else if(action==='review'){ok(o.state==='received'&&s.reviewers.includes(actor)&&![o.buyer,o.seller].includes(actor),'review');o.state='reviewed'}
    else if(action==='request_refund'){ok(['paid','delivered','received'].includes(o.state)&&actor===o.buyer,'refund request');o.state='refund_requested'}
    else if(action==='review_refund'){ok(o.state==='refund_requested'&&s.reviewers.includes(actor)&&![o.buyer,o.seller].includes(actor),'review refund');o.state='refund_reviewed'}
    else throw Error('unknown action');return o;
  });
  return {quote:(...x)=>quote(state,...x),reserve,apply,step,read:()=>structuredClone(state),available:buyer=>str(remaining(state,buyer)),reserveCommitted:()=>str(committed(state))};
}
