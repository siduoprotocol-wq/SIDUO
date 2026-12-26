(() => {
"use strict";
const reviewer="0x6d9b70a001ea401a804d815cdd0aa2eb90775152",
 token="0x55d398326f99059ff775485246999027b3197955",router="0xd3f3772acb5b0349a7a7a258da1b986e8ca8b6fc",vault="0xb7a9c01c8d5d5b1efb696a9db21e6a03376c0746",treasury="0xc5618494d3fa61419c476daf392a234fa9cf1397";
const H=/^0x[0-9a-f]{64}$/,S=/^0x[0-9a-f]{130}$/,U=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,R=/^[1-9][0-9]{0,77}$/;
const must=(x,msg="核对失败，请停止。")=>{if(!x)throw Error(msg)};
const word=n=>BigInt(n).toString(16).padStart(64,"0"),a=x=>x.slice(2).padStart(64,"0"),hex=n=>"0x"+BigInt(n).toString(16);
const low=x=>typeof x==="string"?x.toLowerCase():"",now=()=>Math.floor(Date.now()/1000);
const getNum=x=>{must(/^0x[0-9a-f]+$/i.test(x));return BigInt(x)};
function validateQuote(x,member,clock=now){
 must(x?.status==="awaiting_member_payment"&&x.payment_allowed===true&&x.execution_allowed===false&&x.chain===56&&x.asset==="USDT"&&x.token===token&&x.router===router&&x.treasury===treasury&&U.test(x.order_id)&&S.test(x.quote_signature),"报价尚未开放，请勿付款。");
 const i=x.invoice;must(i&&i.buyer===member&&i.asset===token&&H.test(i.invoiceId)&&H.test(i.reservationDigest)&&R.test(i.paymentRaw)&&BigInt(i.paymentRaw)<2n**256n&&R.test(i.soRaw)&&BigInt(i.soRaw)>=10n*10n**18n&&BigInt(i.soRaw)<=1000n*10n**18n&&BigInt(i.soRaw)%10n**18n===0n&&Number.isSafeInteger(i.expiry)&&i.expiry>clock()+30&&i.expiry<=clock()+1200,"报价不符或已过期。");
 return i;
}
function payData(x,member,clock=now){
 const i=validateQuote(x,member,clock),sig=x.quote_signature.slice(2);
 return "0x950e3c8a"+i.invoiceId.slice(2)+a(i.buyer)+a(i.asset)+word(i.paymentRaw)+word(i.soRaw)+i.reservationDigest.slice(2)+word(i.expiry)+word(256)+word(65)+sig.padEnd(192,"0");
}
function adminData(x,clock=now){
 must(x?.status==="wallet_review_required"&&x.payout_enabled===false&&x.chain===56&&x.from===reviewer&&x.to===vault&&x.value==="0x0"&&U.test(x.batch_uuid)&&H.test(x.batch_id)&&H.test(x.commitment)&&Number.isSafeInteger(x.deadline)&&x.deadline>clock()+60&&Array.isArray(x.jobs)&&x.jobs.length>=1&&x.jobs.length<=20,"审核凭证无效。");
 const n=x.jobs.length;must(new Set(x.jobs.map(j=>j.job_id)).size===n&&x.jobs.every(j=>H.test(j.job_id)&&/^0x[0-9a-f]{40}$/.test(j.recipient)&&j.recipient!==reviewer&&j.recipient!==vault&&R.test(j.amount_raw)&&BigInt(j.amount_raw)>=10n*10n**18n&&BigInt(j.amount_raw)<=1000n*10n**18n&&BigInt(j.amount_raw)%10n**18n===0n),"审核明细不符。");
 const total=x.jobs.reduce((v,j)=>v+BigInt(j.amount_raw),0n);must(total<=2000n*10n**18n&&x.amount_raw===total.toString(),"审核金额不符。");
 const part=32*(n+1),data="0x20ef4df4"+x.batch_id.slice(2)+word(160)+word(160+part)+word(160+part*2)+word(x.deadline)+word(n)+x.jobs.map(j=>j.job_id.slice(2)).join("")+word(n)+x.jobs.map(j=>a(j.recipient)).join("")+word(n)+x.jobs.map(j=>word(j.amount_raw)).join("");
 must(data===x.data,"审核交易数据不一致，请停止。");return data;
}
const decimals=n=>{const q=BigInt(n),i=q/10n**18n,d=q%10n**18n;return i.toString()+(d?"."+d.toString().padStart(18,"0").replace(/0+$/,""):"")};
function flow({member,getWallet,sessionActive,storage,locks,confirmUser,clock=now}){
 const use=()=>{must(sessionActive(),"请重新登录对应钱包。");const w=getWallet();must(w?.request,"请在钱包内打开。");return w};
 const identity=async(w,who)=>{must(sessionActive()&&w===getWallet(),"登录已变化，请停止。");const [accounts,chain]=await Promise.all([w.request({method:"eth_accounts"}),w.request({method:"eth_chainId"})]);must(low(accounts?.[0])===who&&chain==="0x38"&&sessionActive()&&w===getWallet(),"请核对当前钱包与 BNB Chain 主网。")};
 const read=async(w,to,data)=>getNum(await w.request({method:"eth_call",params:[{to,data},"latest"]}));
 const state=async(w,x)=>{const i=validateQuote(x,member,clock);await identity(w,member);const [paid,active,revoked,allow,balance]=await Promise.all([read(w,router,"0xadd89bb2"+i.invoiceId.slice(2)),read(w,router,"0x02fb0c5e"),read(w,router,"0x63d256ce"),read(w,token,"0xdd62ed3e"+a(member)+a(router)),read(w,token,"0x70a08231"+a(member))]);await identity(w,member);return {i,paid:paid!==0n,active:active===1n&&revoked===0n,allow,balance};};
 const storageKey=(kind,id)=>"siduo-r2-general:"+kind+":"+id;
 const recorded=(kind,id)=>{try{return storage.getItem(storageKey(kind,id));}catch{throw Error("无法保存防重复记录，请停止。")}};
 const sendOnce=async(kind,id,w,tx,who,maxGas)=>{
  must(locks?.request&&storage&&typeof confirmUser==="function","当前浏览器无法安全防重，请停止。");
  return locks.request("siduo-r2-general-wallet:"+who,{ifAvailable:true},async lock=>{
   must(lock,"另一个页面正在处理本单。");const previous=recorded(kind,id);if(previous)return {status:"reconcile_only",hash:H.test(previous)?previous:null};
   await identity(w,who);
   const gas=getNum(await w.request({method:"eth_estimateGas",params:[tx]})),price=getNum(await w.request({method:"eth_gasPrice"}));
   const boundedGas=gas*13n/10n;must(gas>0n&&boundedGas<=maxGas&&price>0n&&price<=200000000n,"Gas 超出本次 Gas 上限，请停止。");
   await identity(w,who);
   if(!await confirmUser(kind,decimals(boundedGas*price)))return {status:"cancelled"};
   await identity(w,who);
   storage.setItem(storageKey(kind,id),"ATTEMPTED");must(recorded(kind,id)==="ATTEMPTED");
   try{
    const h=low(await w.request({method:"eth_sendTransaction",params:[{...tx,gas:hex(boundedGas),gasPrice:hex(price)}]}));must(H.test(h),"交易结果未知，请查钱包记录，不要重发。");
    storage.setItem(storageKey(kind,id),h);return {status:"submitted",hash:h};
   }catch(e){if(e?.code===4001){storage.removeItem(storageKey(kind,id));return {status:"cancelled"};}throw Error("交易结果未知，请查钱包记录，不要重发。")}
  });
 };
 return{
  recorded,
  async paymentState(x){const w=use(),z=await state(w,x);return {paid:z.paid,active:z.active,allowance:z.allow.toString(),balance:z.balance.toString(),required:z.i.paymentRaw};},
  async approve(x){const w=use(),z=await state(w,x);must(!z.paid&&z.active&&z.balance>=BigInt(z.i.paymentRaw),"余额不足、订单已支付或入金关闭。");if(z.allow===BigInt(z.i.paymentRaw))return {status:"already_exact"};must(z.allow===0n,"现有授权不等于本单金额，请停止。");return sendOnce("approve",x.order_id,w,{from:member,to:token,value:"0x0",data:"0x095ea7b3"+a(router)+word(z.i.paymentRaw)},member,100000n);},
  async pay(x){const w=use(),z=await state(w,x);must(!z.paid&&z.active&&z.allow===BigInt(z.i.paymentRaw)&&z.balance>=BigInt(z.i.paymentRaw),"授权、余额或订单状态不符，不要重复付款。");return sendOnce("pay",x.order_id,w,{from:member,to:router,value:"0x0",data:payData(x,member,clock)},member,400000n);},
  async authorizeFunding(x){const w=use();await identity(w,reviewer);must(x?.status==="wallet_funding_authorization_required"&&x.chain===56&&x.from===reviewer&&x.to===vault&&x.value==="0x0"&&H.test(x.deposit_tx)&&R.test(x.amount_raw)&&BigInt(x.amount_raw)>=10n*10n**18n&&BigInt(x.amount_raw)<=10000n*10n**18n&&BigInt(x.amount_raw)%10n**18n===0n,"储备授权凭证无效。");const data="0x04e70660"+x.deposit_tx.slice(2)+word(x.amount_raw);must(data===x.data,"储备授权数据不一致。");must((await read(w,vault,"0xbfa08cd3"+x.deposit_tx.slice(2)))===0n,"该笔储备已登记，请核验原授权哈希。");return sendOnce("funding",x.deposit_tx,w,{from:reviewer,to:vault,value:"0x0",data},reviewer,300000n);},
  async review(x){const w=use(),data=adminData(x,clock);await identity(w,reviewer);must((await read(w,vault,"0x02fb0c5e"))===1n&&(await read(w,vault,"0x63d256ce"))===0n,"储备已关闭。");return sendOnce("review",x.batch_id,w,{from:reviewer,to:vault,value:"0x0",data},reviewer,600000n);}
 };
}
window.SiduoGeneralWallet=Object.freeze({flow,validateQuote,payData,adminData,decimal:decimals});
})();
