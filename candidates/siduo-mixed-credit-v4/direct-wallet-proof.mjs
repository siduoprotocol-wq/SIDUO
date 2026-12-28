// CLOSED direct reward-wallet payout candidate. No key, signing, send, or wallet access.
// A reviewed mixed order creates an exact payout intent only after verified wallet settlement.
// A separately authorized user confirmation or isolated bounded signer may later execute it.
const must=(ok,m)=>{if(!ok)throw Error(m)};
const addr=x=>typeof x==='string'&&/^0x[0-9a-f]{40}$/.test(x)&&x!=='0x'+'0'.repeat(40);
const bytes32=x=>typeof x==='string'&&/^0x[0-9a-f]{64}$/.test(x)&&x!=='0x'+'0'.repeat(64);
const amount=x=>typeof x==='string'&&/^[1-9]\d{0,77}$/.test(x)&&BigInt(x)<(1n<<256n);
const word=x=>BigInt(x).toString(16).padStart(64,'0');
const paddedAddress=a=>'0x'+a.slice(2).padStart(64,'0');
const transferTopic='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export function payoutPlan({order,config,verifiedWalletSettlement,reviewer,nonce,codec}){
 must(config?.mode==='direct_wallet_closed_candidate'&&config.executionAllowed===false&&config.chain===56&&config.token==='SO','closed config');
 must(addr(config.wallet)&&addr(config.tokenAddress)&&bytes32(config.tokenCodeHash)&&addr(reviewer)&&reviewer===config.reviewer&&reviewer!==config.wallet,'distinct wallet and reviewer');
 must(order?.state==='credit_due'&&order.asset==='SO'&&order.seller!==config.wallet&&order.buyer!==config.wallet&&addr(order.seller)&&addr(order.buyer)&&![order.seller,order.buyer,config.tokenAddress].includes(reviewer),'order not payable');
 must(order.rewardReserveRevision===config.revision&&bytes32(order.snapshotHash)&&bytes32(verifiedWalletSettlement)&&verifiedWalletSettlement===order.walletSettlementProof,'original verified wallet settlement');
 const credit=order.terms?.creditNetRaw;must(amount(credit)&&amount(config.perOrderCapRaw)&&BigInt(credit)<=BigInt(config.perOrderCapRaw),'subsidy cap');
 must(amount(config.remainingDailyRaw)&&amount(config.verifiedWalletFreeRaw)&&BigInt(credit)<=BigInt(config.remainingDailyRaw)&&BigInt(credit)<=BigInt(config.verifiedWalletFreeRaw),'wallet coverage');
 must(typeof nonce==='string'&&/^(0|[1-9]\d{0,19})$/.test(nonce),'pinned nonce');
 const jobId=codec.keccak256(codec.toHex(JSON.stringify(['SIDUO:MIXED:DIRECT-CREDIT-JOB:4',order.orderId,order.snapshotHash,config.revision,config.wallet,order.seller,credit])));
 const data='0xa9059cbb'+order.seller.slice(2).padStart(64,'0')+word(credit);
 return Object.freeze({jobId,orderId:order.orderId,snapshotHash:order.snapshotHash,reviewer,chain:56,payer:config.wallet,token:config.tokenAddress,tokenCodeHash:config.tokenCodeHash,recipient:order.seller,amountRaw:credit,revision:config.revision,nonce,data,value:'0x0',executionAllowed:false});
}
// Inputs must be produced by the authenticated verifier fetching two independently finalized
// chain observations. Testing this pure validator is NOT a live-node or signature test.
export function verifyDirectReceipt(plan,observations,codec){
 must(plan?.executionAllowed===false&&observations?.length===2&&observations[0].provider!==observations[1].provider,'two nodes');
 const canonical=o=>{
  const {transaction:t,receipt:r,block:b,finalized:f}=o;
  must(o.chainId==='0x38'&&o.tokenCodeHash===plan.tokenCodeHash&&bytes32(t?.hash)&&bytes32(b?.hash)&&r?.transactionHash===t.hash&&t.blockHash===b.hash&&r.blockHash===b.hash&&t.blockNumber===b.number&&r.blockNumber===b.number&&r.status==='0x1'&&BigInt(f.number)>=BigInt(b.number)&&o.canonicalBefore===b.hash&&o.canonicalAfter===b.hash,'canonical successful receipt');
  must(t.from?.toLowerCase()===plan.payer&&t.to?.toLowerCase()===plan.token&&t.input?.toLowerCase()===plan.data&&BigInt(t.value)===0n&&BigInt(t.nonce)===BigInt(plan.nonce),'exact source / recipient / amount / nonce');
  must(Array.isArray(r.logs)&&r.logs.length===1,'exact sole transfer event');
  const l=r.logs[0];must(l.address?.toLowerCase()===plan.token&&l.transactionHash===t.hash&&l.blockHash===b.hash&&l.removed===false&&l.topics?.length===3&&l.topics[0]===transferTopic&&l.topics[1]===paddedAddress(plan.payer)&&l.topics[2]===paddedAddress(plan.recipient)&&l.data==='0x'+word(plan.amountRaw),'transfer provenance');
  return {hash:t.hash,blockHash:b.hash,blockNumber:b.number,nonce:plan.nonce,jobId:plan.jobId,orderId:plan.orderId,recipient:plan.recipient,amountRaw:plan.amountRaw,revision:plan.revision};
 };
 const first=canonical(observations[0]),second=canonical(observations[1]);
 must(JSON.stringify(first)===JSON.stringify(second),'node disagreement');
 return Object.freeze({...first,evidenceDigest:codec.keccak256(codec.toHex(JSON.stringify(['SIDUO:MIXED:DIRECT-CREDIT-RECEIPT:4',first,plan.snapshotHash,plan.payer,plan.token,plan.tokenCodeHash])))});
}
