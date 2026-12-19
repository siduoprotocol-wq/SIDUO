// Test-net-only verification. No signing or transfer. The expected contract must come
// from verified server configuration, never from the transaction-hash request.
const hash=/^0x[0-9a-f]{64}$/;
const address=/^0x[0-9a-f]{40}$/;
const qty=/^0x(?:0|[1-9a-f][0-9a-f]{0,15})$/;
const decimal=/^(?:0|[1-9][0-9]{0,77})$/;
const mainnetSO="0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f";
const transfer="0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const low=x=>typeof x==="string"?x.toLowerCase():"";
const word=a=>a.slice(2).padStart(64,"0");
export async function verifyStageBatchReceipt({txHash,batch,configuredTestToken,readRpc}){
  const {chain,token,payer,recipient,amountRaw,afterBlock,dispatchedAt,paidAt,cancelledAt}=batch??{};
  if(typeof txHash!=="string"||!hash.test(txHash)||chain!==97||
     ![token,payer,recipient].every(x=>typeof x==="string"&&address.test(x)&&!/^0x0{40}$/.test(x))||
     token!==configuredTestToken||token===mainnetSO||payer===recipient||
     typeof amountRaw!=="string"||!decimal.test(amountRaw)||BigInt(amountRaw)===0n||BigInt(amountRaw)>=(1n<<256n)||
     typeof afterBlock!=="string"||!decimal.test(afterBlock)||BigInt(afterBlock)>9223372036854775807n||
     typeof dispatchedAt!=="string"||!Number.isFinite(Date.parse(dispatchedAt))||paidAt!==null||cancelledAt!==null)
    return null;
  const amount=BigInt(amountRaw).toString(16).padStart(64,"0");
  const input="0xa9059cbb"+word(recipient)+amount;
  const network=await readRpc("eth_chainId",[]);
  if(network!=="0x61")return null;
  const [t,r,f]=await Promise.all([
    readRpc("eth_getTransactionByHash",[txHash]),
    readRpc("eth_getTransactionReceipt",[txHash]),
    readRpc("eth_getBlockByNumber",["finalized",false])
  ]);
  const blockHash=low(r?.blockHash),block=r?.blockNumber;
  if(!hash.test(blockHash)||!qty.test(block??"")||!qty.test(f?.number??"")||!hash.test(low(f?.hash))||
     BigInt(block)<=BigInt(afterBlock)||BigInt(f.number)<BigInt(block)||
     (f.number===block&&low(f.hash)!==blockHash)||
     low(t?.hash)!==txHash||low(r?.transactionHash)!==txHash||low(t?.blockHash)!==blockHash||t?.blockNumber!==block||
     low(t?.from)!==payer||low(r?.from)!==payer||low(t?.to)!==token||low(r?.to)!==token||
     low(t?.input)!==input||t?.value!=="0x0"||r?.status!=="0x1"||!Array.isArray(r.logs))return null;
  // Require one and only one transfer event from this allowlisted test token.
  const events=r.logs.filter(l=>low(l?.address)===token&&Array.isArray(l.topics)&&low(l.topics[0])===transfer);
  if(events.length!==1)return null;
  const [event]=events;
  if(event.removed!==false||event.blockNumber!==block||low(event.blockHash)!==blockHash||
     low(event.transactionHash)!==txHash||event.topics.length!==3||low(event.topics[1])!=="0x"+word(payer)||
     low(event.topics[2])!=="0x"+word(recipient)||low(event.data)!=="0x"+amount)return null;
  const canonical=await readRpc("eth_getBlockByNumber",[block,false]);
  if(canonical?.number!==block||low(canonical?.hash)!==blockHash)return null;
  if(BigInt(block)>9223372036854775807n)return null;
  return {txHash,chain,token,payer,recipient,amountRaw,block:BigInt(block).toString()};
}
