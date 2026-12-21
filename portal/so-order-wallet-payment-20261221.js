(() => {
"use strict";
const address=/^0x[\da-f]{40}$/i,hash=/^0x[\da-f]{64}$/i;
const canonical={USDT:"0x55d398326f99059ff775485246999027b3197955",USDC:"0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d"};
function payment(o,account){
 if(!o||o.state!=="quoted"||o.pay_hash||o.chain_id!==56||!address.test(account)||!address.test(o.receiver))throw Error("invalid");
 if(!["BNB","USDT","USDC"].includes(o.asset)||/^0x0{40}$/i.test(o.receiver)||o.receiver.toLowerCase()===account.toLowerCase())throw Error("invalid");
 const token=o.token_contract?.toLowerCase();
 if(o.asset==="BNB"?Boolean(token):token!==canonical[o.asset]||token===o.receiver.toLowerCase())throw Error("invalid");
 const s=typeof o.pay_amount==="string"||Number.isSafeInteger(o.pay_amount)?String(o.pay_amount):"";
 if(!/^\d{1,18}(\.\d{1,18})?$/.test(s))throw Error("invalid");
 const [whole,fraction=""]=s.split(".");
 const units=BigInt(whole+fraction.padEnd(18,"0"));
 if(units<=0n)throw Error("invalid");
 const hex=units.toString(16), to=o.receiver.toLowerCase(), from=account.toLowerCase();
 return o.asset==="BNB"?{from,to,value:"0x"+hex}:{from,to:token,value:"0x0",data:"0xa9059cbb"+to.slice(2).padStart(64,"0")+hex.padStart(64,"0")};
}
async function send(config){
 const {order,walletContext,read,current}=config, ctx=walletContext();
 if(!ctx?.valid()||!current()) return {message:"请使用登录会员中心的钱包。"};
 if(!navigator.locks?.request) return {message:"此浏览器不支持此付款入口，请核对订单后手动转账。"};
 const key="siduo-order-wallet-v1:"+order.id;
 try{return await navigator.locks.request(key,{ifAvailable:true},async lock=>{
  if(!lock)return {message:"另一个窗口正在处理此订单，不要重复付款。"};
  const prior=localStorage.getItem(key);
  if(prior)return hash.test(prior)?{hash:prior,message:"已有交易哈希。请核对钱包记录，不要重复付款。"}:{message:"上次付款结果未确认。请先在钱包中核对，不要重复付款。"};
  const fresh=(await read()).find(row=>row.id===order.id);
  const before=payment(order,ctx.account), after=payment(fresh,ctx.account);
  if(JSON.stringify(before)!==JSON.stringify(after)||fresh.asset!==order.asset)throw Error("changed");
  const accounts=await ctx.wallet.request({method:"eth_accounts"});
  const network=await ctx.wallet.request({method:"eth_chainId"});
  if(!current()||!ctx.valid()||accounts?.[0]?.toLowerCase()!==ctx.account.toLowerCase()||network!=="0x38")throw Error("changed");
  if(!confirm("请核对订单 "+fresh.id+"\nBNB Smart Chain 主网\n付款："+fresh.pay_amount+" "+fresh.asset+"\n收款钱包："+fresh.receiver+"\n如已手动转账，请取消，不要重复付款。"))return {message:"未发起付款。"};
  if(!current()||!ctx.valid())throw Error("changed");
  localStorage.setItem(key,"pending");
  try{
   const id=await ctx.wallet.request({method:"eth_sendTransaction",params:[after]});
   if(!hash.test(id))throw Error("uncertain");
   localStorage.setItem(key,id);
   return {hash:id,message:"钱包返回了交易哈希，尚未核对到账。核对钱包记录后，点「已付款，通知管理员」。"};
  }catch(err){
   if(err?.code===4001){localStorage.removeItem(key); return {message:"已拒绝钱包确认，未发送付款。"};}
   return {message:"无法确认付款结果，请先查钱包记录，不要重复付款。"};
  }
 });}catch{return {message:"订单或钱包状态无法核对。请刷新订单，不要重复付款。"};}
}
function mount(card,config){
 const button=document.createElement("button"), status=document.createElement("p");
 button.type="button";button.textContent="连接钱包付款";status.setAttribute("role","status");
 card.append(button,status);
 button.onclick=async()=>{
  button.disabled=true;
  try{const result=await send(config);if(config.current()){status.textContent=result.message;if(result.hash)config.fill(result.hash);}}
  finally{button.disabled=false;}
 };
}
window.SiduoOrderWallet=Object.freeze({mount});
})();
