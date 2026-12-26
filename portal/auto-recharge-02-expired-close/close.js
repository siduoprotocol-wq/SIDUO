const plan=Object.freeze({"reviewer":"0x6d9b70a001ea401a804d815cdd0aa2eb90775152","vault":"0xe27de6c6b6a6bb914dff0c67a079d9e4ede97d2f","token":"0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f","recipient":"0xbbbd8374d256117bcd2302426d8d4eb194ddea0d","commitment":"0x708a6fc562ee1a4d8cfd5a13f3d0c58ef25aa2daf8c003bc25a1cbc566d1d312","batch":"0x2ab192fd7c90e85417196666c4a194f7136ef34fe83f969bf27615d2a254a6cc","deadline":1798248120,"expires":1798250820,"gas":500000,"gasPrice":100000000,"codeSha256":"90d2eee6d9db5df01fb6d40e50c4b2e08fbd3e9b15fdb1eddaa5cfe43f36be01","amount":"200000000000000000","paid":"100000000000000000","batchCall":"0xc81e25ab2ab192fd7c90e85417196666c4a194f7136ef34fe83f969bf27615d2a254a6cc","jobCall":"0x38ed7cfc3216cfdf4f458e5b68f5e99060c6590391b79b1bc28e002213bab1e73a1ff41d","closeCall":"0xc78ff5082ab192fd7c90e85417196666c4a194f7136ef34fe83f969bf27615d2a254a6cc"});
const $=id=>document.getElementById(id),status=t=>{$("status").textContent=t},guard=(x,m="链上状态不符，请停止。")=>{if(!x)throw Error(m)};
const nodes=["https://bsc-dataseed.bnbchain.org","https://bsc-rpc.publicnode.com"],W=n=>BigInt(n).toString(16).padStart(64,"0"),q=x=>BigInt(x),H=/^0x[0-9a-f]{64}$/i;
const base=Object.freeze({from:plan.reviewer,to:plan.vault,data:plan.closeCall,value:"0x0"}),key="siduo-expired-close-"+plan.batch;
let wallet,busy=false;
function origin(){guard(location.origin==="https://siduoprotocol.com","仅从SIDUO官方域名操作。");guard(Date.now()/1000<plan.expires,"本轮入口已过期，请联系管理员。");}
async function rpc(u,method,params){const r=await fetch(u,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),signal:AbortSignal.timeout(12000),redirect:"error"});const j=await r.json();guard(r.ok&&!j.error&&j.result!=null,"节点不可用，暂时停止。");return j.result}
async function checkWallet(){origin();guard(wallet?.request,"未发现钱包。");const [a,c]=await Promise.all([wallet.request({method:"eth_accounts"}),wallet.request({method:"eth_chainId"})]);guard(a?.[0]?.toLowerCase()===plan.reviewer,"请切换5152钱包。");guard(c==="0x38","请切换BNB主网。");}
async function sha(code){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",Uint8Array.from(code.slice(2).match(/../g),x=>parseInt(x,16)))),x=>x.toString(16).padStart(2,"0")).join("")}
async function preflight(){
 await checkWallet();guard(!localStorage.getItem(key),"本设备已发起过释放，请勿重复操作，联系管理员核验。");
 const a=await Promise.all(nodes.map(async u=>{
 const call=(to,data)=>rpc(u,"eth_call",[{to,data},"latest"]);
 const [ch,head,code,batch,job,res,paid,bal,nonce,pending,estimate,price,sim]=await Promise.all([rpc(u,"eth_chainId",[]),rpc(u,"eth_getBlockByNumber",["latest",false]),rpc(u,"eth_getCode",[plan.vault,"latest"]),call(plan.vault,plan.batchCall),call(plan.vault,plan.jobCall),call(plan.vault,"0xc71b0e1c"),call(plan.vault,"0xe7b0f666"),call(plan.token,"0x70a08231"+"0".repeat(24)+plan.vault.slice(2)),rpc(u,"eth_getTransactionCount",[plan.reviewer,"latest"]),rpc(u,"eth_getTransactionCount",[plan.reviewer,"pending"]),rpc(u,"eth_estimateGas",[base]),rpc(u,"eth_gasPrice",[]),rpc(u,"eth_call",[base,"latest"])]);
 guard(ch==="0x38"&&q(head.timestamp)>BigInt(plan.deadline)&&q(head.timestamp)<BigInt(plan.expires)&&await sha(code)===plan.codeSha256&&nonce===pending,"网络、合约、有效期或交易序号异常。");
 guard(batch===plan.commitment+W(plan.deadline)+W(1)+W(0)+W(plan.amount)+W(plan.amount),"批次状态变化，请不要重复发送。");
 guard(job==="0x"+"0".repeat(24)+plan.recipient.slice(2)+W(plan.amount)+plan.batch.slice(2)+W(0),"订单状态不匹配。");
 guard(res==="0x"+W(plan.amount)&&paid==="0x"+W(plan.paid)&&bal==="0x"+W(plan.amount),"资金状态变化，停止。");
 guard(q(estimate)<=BigInt(plan.gas)&&q(price)<=BigInt(plan.gasPrice)&&sim==="0x","Gas上限或者模拟不符。");
 return nonce;
 }));guard(a[0]===a[1],"双节点序号不一致。");await checkWallet();return a[0]
}
$("connect").onclick=async()=>{if(busy)return;busy=true;$("release").disabled=true;try{origin();wallet=window.ethereum?.providers?.find(p=>p.isMetaMask)??window.ethereum;guard(wallet?.request,"请在指定钱包浏览器打开。");await wallet.request({method:"eth_requestAccounts"});await preflight();status("两节点核验通过，原单未发放，仅释放锁定。");$("release").disabled=false}catch(e){status(e.message)}finally{busy=false}};
$("release").onclick=async()=>{if(busy)return;busy=true;$("release").disabled=true;try{await preflight();if(!confirm("仅释放原批次锁定，不转任何代币。请核对钱包 Gas 不超过 0.00005 BNB，风险提示即停止。"))return;await preflight();localStorage.setItem(key,"attempted");const h=await wallet.request({method:"eth_sendTransaction",params:[{...base,gas:"0x"+plan.gas.toString(16),gasPrice:"0x"+plan.gasPrice.toString(16)}]});guard(H.test(h),"钱包没有返回有效交易哈希。");$("hash").textContent="交易哈希："+h;status("已提交，请通知管理员核验。不要重复操作。")}catch(e){status("未确认结果，请停止并联系管理员："+(e.message??""))}finally{busy=false}};
