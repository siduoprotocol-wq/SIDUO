"use strict";
const api="https://vzqrbdgdbqfhunuthmiz.supabase.co/functions/v1/reward-payout-qa";
const el=id=>document.getElementById(id);
let session,actor,role,plan,busy=false;
const wallet=(method,params=[])=>window.ethereum.request({method,params});
function reset(){
 session=actor=role=plan=null;
 el("refresh").disabled=el("actions").hidden=true;
 el("view").textContent=el("details").textContent=el("notice").textContent=el("hash").value="";
}
el("role").onchange=reset;
for(const event of ["accountsChanged","chainChanged"])window.ethereum?.on?.(event,()=>location.reload());
async function check(){
 if(await wallet("eth_chainId")!=="0x61"||(await wallet("eth_accounts"))[0]?.toLowerCase()!==actor)
  throw Error("Select the signed-in account on testnet 97.");
}
async function post(path,body){
 const headers={"Content-Type":"application/json"};
 if(path==="/reward"){
  await check();
  headers.Authorization="Bearer "+session;
 }
 const res=await fetch(api+path,{credentials:"omit",redirect:"error",method:"POST",headers,body:JSON.stringify(body)});
 if(!res.ok){
  if(res.status===401)reset();
  throw Error("Request failed ("+res.status+"). Refresh or sign in again. Never repeat a wallet transfer.");
 }
 return res.status===204?null:res.json();
}
function bind(id,fn){
 el(id).onclick=async()=>{
  if(busy)return;
  busy=el("role").disabled=true;
  el("notice").textContent="Working…";
  try{el("notice").textContent=await fn();}
  catch(e){el("notice").textContent=e.message;}
  finally{busy=el("role").disabled=false;}
 };
}
async function refresh(){
 const data=await post("/reward",{action:role+"_snapshot"});
 el("view").textContent=actor+"\n"+JSON.stringify(data,null,2);
 plan=data.plan;
 const row=data.entries.find(e=>e.batchId===plan?.batchId&&e.amountRaw===plan.amountRaw);
 el("actions").hidden=!row;
 el("handoff").disabled=row?.status!=="reserved";
 el("receipt").disabled=row?.status!=="awaiting_receipt";
 if(row?.status==="paid")el("details").textContent="";
 return "Updated";
}
bind("login",async()=>{
 reset();
 if(!window.ethereum)throw Error("Connect a test wallet first.");
 role=el("role").value;
 actor=(await wallet("eth_requestAccounts"))[0].toLowerCase();
 await check();
 const {nonce,message}=await post("/challenge",{role,actor});
 const hex="0x"+Array.from(new TextEncoder().encode(message),x=>x.toString(16).padStart(2,"0")).join("");
 const signature=await wallet("personal_sign",[hex,actor]);
 session=(await post("/login",{role,actor,nonce,signature})).token;
 el("refresh").disabled=false;
 return refresh();
});
bind("refresh",refresh);
bind("handoff",async()=>{
 if(!confirm("Release this batch once? Check token, recipient and raw amount. No transfer is sent."))return "Cancelled";
 el("handoff").disabled=true;
 const {batchId,recipient,amountRaw}=plan;
 const data=await post("/reward",{action:"handoff",input:{batchId,recipient,amountRaw}});
 el("details").textContent=JSON.stringify(data,null,2);
 await refresh();
 return "Unsigned details released. Never send twice.";
});
bind("receipt",async()=>{
 const txHash=el("hash").value.trim().toLowerCase();
 const result=await post("/reward",{action:"receipt",input:{batchId:plan.batchId,txHash}});
 await refresh();
 return result.state;
});
async function startup(){
 reset();
 el("notice").textContent="Preview locked";
 if(location.origin!=="https://reward-payout-qa.siduo-staging.pages.dev")return;
 try{
  await post("/status",{});
  el("login").disabled=false;
  el("notice").textContent="Sign in to view rewards.";
 }catch{}
}
startup();
