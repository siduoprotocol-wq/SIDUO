// Independently verify a provided signed EIP-155 envelope. No key, signer, RPC, broadcast.
// Accept only the exact already-approved SO ERC20 transfer; the real operational gate is still closed.
import { keccak256, parseTransaction, recoverTransactionAddress, serializeTransaction } from 'viem';
const must=(x,m)=>{if(!x)throw Error(m)};
const address=/^0x[0-9a-f]{40}$/;
const hex=/^0x(?:[0-9a-f]{2})+$/;
const uint=/^(0|[1-9][0-9]*)$/;
const HALF_N=0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n;
export async function verifySignedEnvelope({bytes,plan,approvedGas,expectedHash}){
 must(plan?.executionAllowed===false&&plan.chain===56,'closed candidate / chain');
 must(address.test(plan.payer)&&address.test(plan.recipient)&&address.test(plan.token)&&plan.recipient!==plan.payer&&plan.recipient!==plan.token&&plan.recipient!=='0x'+'0'.repeat(40),'address scope');
 must(uint.test(plan.nonce)&&uint.test(plan.amountRaw)&&BigInt(plan.amountRaw)>0n&&BigInt(plan.amountRaw)<1n<<256n,'exact amount and nonce');
 const exactData='0xa9059cbb'+plan.recipient.slice(2).padStart(64,'0')+BigInt(plan.amountRaw).toString(16).padStart(64,'0');
 must(exactData===plan.data&&plan.value==='0x0','exact approved calldata');
 must([approvedGas?.gasLimit,approvedGas?.gasPrice,approvedGas?.maxGasCostRaw].every(x=>typeof x==='string'&&uint.test(x)),'gas policy');
 const gasLimit=BigInt(approvedGas.gasLimit),gasPrice=BigInt(approvedGas.gasPrice);
 must(gasLimit>0n&&gasPrice>0n&&gasLimit*gasPrice<=BigInt(approvedGas.maxGasCostRaw),'gas cap');
 must(typeof bytes==='string'&&bytes.length<=4096&&hex.test(bytes),'envelope encoding');
 const tx=parseTransaction(bytes);
 must(tx.type==='legacy'&&tx.chainId===56&&tx.v!==undefined&&BigInt(tx.v)>=35n&&tx.r&&tx.s&&BigInt(tx.r)>0n&&BigInt(tx.s)>0n&&BigInt(tx.s)<=HALF_N,'only canonical replay-protected legacy EIP-155');
 must(tx.to?.toLowerCase()===plan.token&&tx.data?.toLowerCase()===exactData&&(tx.value??0n)===0n&&BigInt(tx.nonce)===BigInt(plan.nonce)&&tx.gas===gasLimit&&tx.gasPrice===gasPrice,'signed terms mismatch');
 // Enforce canonical encoding and independently recover actual sender; never trust asserted from/hash.
 const canonical=serializeTransaction(tx,{r:tx.r,s:tx.s,v:tx.v});
 must(canonical===bytes,'noncanonical serialization');
 const recovered=(await recoverTransactionAddress({serializedTransaction:bytes})).toLowerCase();
 must(recovered===plan.payer,'wrong recovered source wallet');
 const hash=keccak256(bytes);must(expectedHash===undefined||expectedHash===hash,'signed hash mismatch');
 return Object.freeze({hash,chain:56,payer:recovered,token:plan.token,recipient:plan.recipient,amountRaw:plan.amountRaw,nonce:plan.nonce,gasLimit:approvedGas.gasLimit,gasPrice:approvedGas.gasPrice,jobId:plan.jobId,orderId:plan.orderId,snapshotHash:plan.snapshotHash,executionAllowed:false});
}
