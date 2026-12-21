const checkedTokens={"1":{"USDT":"0xdac17f958d2ee523a2206206994597c13d831ec7","USDC":"0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"},"10":{"USDC":"0x0b2c639c533813f4aa9d7837caf62653d097ff85"},"25":{"USDC":"0x3d7f2c478aafdb65542bcb44bceec05849999d2d"},"50":{"USDC":"0xfa2958cb79b0491cc627c1557f441ef849ca8eb1"},"130":{"USDC":"0x078d782b760474a361dda0af3839290b0ef57ad6"},"137":{"USDC":"0x3c499c542cef5e3811e1192ce70d8cc03d5c3359"},"143":{"USDC":"0x754704bc059f8c67012fed69bc8a327a5aafb603"},"146":{"USDC":"0x29219dd400f2bf60e5a23d13be72b486d4038894"},"196":{"USDC":"0xb6ceceab302e2e4948951ee7843fc24e92933061"},"324":{"USDC":"0x1d17cbcf0d6d143135ae902365d2e5e2a16538d4"},"480":{"USDC":"0x79a02482a880bce3f13e09da970dc34db4cd24d1"},"999":{"USDC":"0xb88339cb7199b77e23db6e890353e22632ba630f"},"1329":{"USDC":"0xe15fc38f6d8c56af07bbcbe3baf5708a2bf42392"},"2222":{"USDT":"0x919c1c267bc06a7039e03fcc2ef738525769109c"},"2818":{"USDC":"0xcfb1186f4e93d60e60a8bdd997427d1f33bc372b"},"8217":{"USDT":"0xd077a400968890eacc75cdc901f0356c943e4fdb"},"8453":{"USDC":"0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"},"42161":{"USDC":"0xaf88d065e77c8cc2239327c5edb3a432268e5831"},"42220":{"USDT":"0x48065fbbe25f71c9282ddf5e1cd6d6a887483d5e","USDC":"0xceba9300f2b948710d2653dd7b07f33a8b32118c"},"43114":{"USDT":"0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7","USDC":"0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e"},"57073":{"USDC":"0x2d270e6886d130d724215a266106e6832161eaed"},"59144":{"USDC":"0x176211869ca2b568f2a7d4ee941e073a821ee1ff"}};
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const addr=/^0x[0-9a-f]{40}$/i, hash=/^0x[0-9a-f]{64}$/i, amount=/^\d{1,18}(\.\d{1,18})?$/;
const specs={accept_amount:['asset','key','offer','chain','amount','expected_so'],cancel:['id'],offers:[],offers_admin:[],publish_offer:['asset','pay','so'],withdraw_offer:['asset'],accept_offer:['asset','key','offer'],mine:[],available:[],settings:[],queue:[],request:['asset','key'],quote:['id','pay','so'],report:['id','hash'],confirm:['id'],return_proof:['id'],sent:['id','hash'],configure:['asset','receiver','contract','enabled']};
export function exchangeInput(mode, op, x){
 const allowed=mode==='admin'?['settings','queue','quote','confirm','return_proof','sent','configure','offers_admin','publish_offer','withdraw_offer']:['mine','available','request','report','offers','accept_offer','accept_amount','cancel'];
 if(!allowed.includes(op)||!x||Array.isArray(x)||typeof x!=='object')return null;
 const keys=Object.hasOwn(x,'chain')&&['configure','accept_offer'].includes(op)?[...specs[op],'chain']:specs[op];
 if(keys.includes('chain')&&(x.chain!==56&&!Object.hasOwn(checkedTokens,x.chain)))return null;
 if(keys.includes('chain')&&x.chain!==56&&(!Number.isInteger(x.chain)||!Object.hasOwn(checkedTokens[x.chain],x.asset)))return null;
 if(Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))return null;
 if(keys.includes('id')&&!(typeof x.id==='string'&&uuid.test(x.id)))return null;
 if(keys.includes('offer')&&!(typeof x.offer==='string'&&uuid.test(x.offer)))return null;
 if(keys.includes('key')&&!(typeof x.key==='string'&&uuid.test(x.key)))return null;
 if(keys.includes('asset')&&!['USDT','USDC','BNB'].includes(x.asset))return null;
 if(keys.includes('hash')&&!(typeof x.hash==='string'&&hash.test(x.hash)))return null;
 if(op==='accept_amount'&&![x.amount,x.expected_so].every(v=>typeof v==='string'&&amount.test(v)&&/[1-9]/.test(v)))return null;
 if(keys.includes('pay')&&![x.pay,x.so].every(v=>typeof v==='string'&&amount.test(v)&&/[1-9]/.test(v)))return null;
 if(op==='configure'){
  if(typeof x.enabled!=='boolean'||typeof x.receiver!=='string'||!addr.test(x.receiver))return null;
  if(x.asset!=='BNB'?(typeof x.contract!=='string'||!addr.test(x.contract)||x.contract.toLowerCase()===x.receiver.toLowerCase()):x.contract!==null)return null;
  if(x.chain!==undefined&&x.chain!==56){
   const expected=checkedTokens[x.chain]?.[x.asset];
   if(!expected||x.contract.toLowerCase()!==expected)return null;
  }
  return {...x,chain:x.chain??56};
 }
 return x;
}
export function exchangeError(error){
 if(!error)return 0;
 if(error.message==='EXCHANGE_FORBIDDEN')return 403;
 if(error.message==='EXCHANGE_NOT_FOUND')return 404;
 if(error.code==='23505'||['EXCHANGE_BAD_STATE','EXCHANGE_CLOSED','EXCHANGE_OFFER_REQUIRED','EXCHANGE_OFFER_CHANGED'].includes(error.message))return 409;
 if(['EXCHANGE_BAD_INPUT','EXCHANGE_BAD_HASH'].includes(error.message)||error.code==='23514')return 400;
 return 503;
}
