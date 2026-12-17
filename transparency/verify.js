(() => {
 "use strict";
 const address="0x0cd87a7812ea5E9B87A4B9fb7aA516D509673E3f";
 const sources=["https://bsc-dataseed.bnbchain.org","https://bsc-dataseed-public.bnbchain.org"];
 const el=id=>document.getElementById(id);
 const button=el("check"), status=el("result"), block=el("observed-block"), time=el("observed-time"), empty=el("unchecked-block");
 let nextId=0;
 async function rpc(endpoint,method,params,signal){
  const id=++nextId;
  const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},credentials:"omit",
    redirect:"error",cache:"no-store",referrerPolicy:"no-referrer",body:JSON.stringify({jsonrpc:"2.0",id,method,params}),signal});
  if(!r.ok)throw Error("NODE");
  const b=await r.json();
  if(!b||b.id!==id||b.error||b.jsonrpc!=="2.0"||b.result==null)throw Error("NODE");
  return b.result;
 }
 const word=/^0x[0-9a-fA-F]{64}$/;
 const field=/^0x[0-9a-fA-F]{1,16}$/;
 function tokenSymbol(hex){
  if(!/^0x[0-9a-fA-F]{192}$/.test(hex))throw Error("NODE");
  if(BigInt("0x"+hex.slice(2,66))!==32n||BigInt("0x"+hex.slice(66,130))!==2n)throw Error("NODE");
  return hex.slice(130,134).toLowerCase()==="534f" && /^0+$/.test(hex.slice(134));
 }
 async function read(endpoint){
  const signal=AbortSignal.timeout(6000);
  const [chain,head]=await Promise.all([rpc(endpoint,"eth_chainId",[],signal),rpc(endpoint,"eth_getBlockByNumber",["latest",false],signal)]);
  if(chain!=="0x38"||!field.test(head.number)||!field.test(head.timestamp)||!word.test(head.hash))throw Error("NODE");
  const [supply,decimals,symbol]=await Promise.all(["0x18160ddd","0x313ce567","0x95d89b41"]
    .map(data=>rpc(endpoint,"eth_call",[{to:address,data},head.number],signal)));
  if(!word.test(supply)||!word.test(decimals))throw Error("NODE");
  const same=BigInt(supply)===80000000n*10n**18n && BigInt(decimals)===18n && tokenSymbol(symbol);
  const instant=new Date(Number(BigInt(head.timestamp))*1000);
  if(!Number.isFinite(instant.valueOf()))throw Error("NODE");
  return {height:BigInt(head.number).toString(),instant,same};
 }
 button.addEventListener("click",async()=>{
  if(button.disabled)return;
  button.disabled=true; block.hidden=true; block.removeAttribute("href"); empty.hidden=false; time.removeAttribute("datetime");time.textContent="—";
  status.textContent="正在读取公共节点… / Checking a public node…";
  try{
   let snapshot;
   for(const url of sources){try{snapshot=await read(url);break;}catch{}}
   if(!snapshot){status.textContent="当前无法从公共节点核验。请用 BscScan 查询；上方参考值不是本次查询结果。 / Live verification unavailable. Use BscScan; the reference values above are not a live result.";return;}
   block.href="https://bscscan.com/block/"+snapshot.height;
   block.textContent="#"+snapshot.height+" · BscScan";block.hidden=false;empty.hidden=true;
   time.dateTime=snapshot.instant.toISOString();time.textContent=time.dateTime.replace("T"," ").replace(/\.000Z$/," UTC");
   status.textContent=snapshot.same?"本次调用核对一致：80,000,000 SO、18 位小数、符号 SO。 / This check matched: 80,000,000 SO, 18 decimals, symbol SO.":"节点结果与参考值不一致。请在区块浏览器独立核对，不要据此操作。 / Node results differ from the reference. Verify independently in the explorer before acting.";
  }finally{button.disabled=false;}
 });
 button.disabled=false;
})();
