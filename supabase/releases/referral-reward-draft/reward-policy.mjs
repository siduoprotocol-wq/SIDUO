// Pure reward preparation and receipt checks. This module never calls a wallet or broadcasts.
export const SO="0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f";
const cap=80000000n*10n**18n;
const wallet=/^0x[a-f0-9]{40}$/;
const hash=/^0x[a-f0-9]{64}$/;
const transferTopic="0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const digits=/^(0|[1-9][0-9]{0,7})(\.[0-9]{1,18})?$/;
export function parseAmount(amount){
 if(typeof amount!=="string"||!digits.test(amount))throw Error("REWARD_AMOUNT");
 const [whole,frac=""]=amount.split(".");
 const raw=BigInt(whole)*10n**18n+BigInt(frac.padEnd(18,"0"));
 if(raw<=0n||raw>cap)throw Error("REWARD_AMOUNT");
 return raw.toString();
}
function checked(intent){
 const {recipient,funding,amountRaw,afterBlock}=intent??{};
 if(!wallet.test(recipient)||!wallet.test(funding)||recipient===funding||
    typeof amountRaw!=="string"||!(/^[1-9][0-9]{0,25}$/).test(amountRaw)||BigInt(amountRaw)>cap||
    typeof afterBlock!=="string"||!(/^(0|[1-9][0-9]{0,17})$/).test(afterBlock))throw Error("REWARD_INTENT");
 return {recipient,funding,raw:BigInt(amountRaw),after:BigInt(afterBlock)};
}
const addressWord=address=>address.slice(2).padStart(64,"0");
const amountWord=raw=>raw.toString(16).padStart(64,"0");
function transferData({recipient,raw}){return "0xa9059cbb"+addressWord(recipient)+amountWord(raw)}
export function prepareWalletTransaction(intent,{activeAddress,chainId}){
 const p=checked(intent);
 if(intent.status!=="prepared"||intent.txHash||activeAddress?.toLowerCase()!==p.funding||chainId!=="0x38")throw Error("REWARD_WALLET");
 return {from:p.funding,to:SO,value:"0x0",data:transferData(p)};
}
const lower=v=>typeof v==="string"?v.toLowerCase():"";
const hexQty=v=>typeof v==="string"&&/^0x(0|[1-9a-f][0-9a-f]{0,31})$/.test(v)?BigInt(v):null;
export function checkFinalizedReceipt(intent,{chainId,txHash,transaction:t,receipt:r,finalizedBlock}){
 const p=checked(intent);
 if(chainId!=="0x38"||!hash.test(txHash)||lower(t?.hash)!==txHash||lower(r?.transactionHash)!==txHash||
    lower(t?.from)!==p.funding||lower(t?.to)!==SO||lower(r?.from)!==p.funding||lower(r?.to)!==SO||
    hexQty(t?.value)!==0n||lower(t?.input)!==transferData(p)||r?.status!=="0x1"||
    !hash.test(lower(r?.blockHash))||lower(t?.blockHash)!==lower(r.blockHash)||!Array.isArray(r.logs))return null;
 const b=hexQty(r.blockNumber),f=hexQty(finalizedBlock);
 if(b===null||b!==hexQty(t.blockNumber)||b<=p.after||f===null||f<b)return null;
 const matching=r.logs.filter(l=>l.removed===false&&lower(l.address)===SO&&lower(l.transactionHash)===txHash&&
   lower(l.blockHash)===lower(r.blockHash)&&Array.isArray(l.topics)&&l.topics.length===3&&
   lower(l.topics[0])===transferTopic&&lower(l.topics[1])==="0x"+addressWord(p.funding)&&
   lower(l.topics[2])==="0x"+addressWord(p.recipient)&&lower(l.data)==="0x"+amountWord(p.raw));
 return matching.length===1?{txHash,block:b.toString()}:null;
}
