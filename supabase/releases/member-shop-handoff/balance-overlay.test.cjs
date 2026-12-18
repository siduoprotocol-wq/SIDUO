const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const source=fs.readFileSync(process.argv[2]||"member-test.js","utf8");
const addr="0x"+"2".repeat(40), other="0x"+"3".repeat(40), host="staging.siduoprotocol.com";
const origin="https://"+host, now=Date.now(), end=new Date(now+295000).toISOString(), nonce="4".repeat(32);
const message=[host+" wants you to sign in with your Ethereum account:",addr,"",
 "Sign in to SIDUO to view your registration status. No transfers or token approvals.","",
 "URI: "+origin+"/portal/member/","Version: 1","Chain ID: 56","Nonce: "+nonce,
 "Issued At: "+new Date(Date.parse(end)-300000).toISOString(),"Expiration Time: "+end].join("\n");
const node=()=>({textContent:"",hidden:false,disabled:false,dataset:{},options:[],value:"",
 focus(){},setAttribute(){},replaceChildren(){},append(){},removeAttribute(k){delete this[k]}});
function setup() {
 const nodes=new Map(), listeners=new Map(), reads=[],calls=[];
 const view=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
 const wallet={async request({method}){calls.push(method);if(method==="eth_requestAccounts"||method==="eth_accounts")return [addr];if(method==="eth_chainId")return "0x38";if(method==="personal_sign")return "test";throw Error(method)},
 on(event,fn){listeners.set(event,fn)},removeListener(event){listeners.delete(event)}};
 const status={session:"synthetic-session",wallet:addr,expires_at:now+295000,registration:{status:"approved",created_at:end,reviewed_at:end}};
 const window={SIDUOWalletPicker:{create:()=>({current:()=>wallet,hasChoices:()=>true})},addEventListener(){}};
 const document={getElementById:view,querySelectorAll:()=>[],createElement:node,addEventListener(){},head:{append(){}}};
 const env={window,document,location:{origin,host},TextEncoder,AbortController,AbortSignal,queueMicrotask,
  setTimeout:()=>0, clearTimeout(){},
  fetch:async(url,{body,signal})=>{
   const d=JSON.parse(body);
   if(url.endsWith("wallet-challenge"))return {ok:true,json:async()=>({success:true,wallet:addr,chainId:56,message,nonce,expires_at:end})};
   assert.match(url,/\/wallet-member$/);
   if(d.action==="login_with_referrals"||d.action==="status")return {ok:true,json:async()=>status};
   assert.deepEqual(d,{action:"member_assets",session:"synthetic-session"});
   return new Promise(resolve=>reads.push({signal,resolve}));
  }
 };
 vm.runInNewContext(source,env);
 window.memberVerified("fixture");
 return {view,listeners,calls,reads};
}
const tick=()=>new Promise(r=>setImmediate(r));
const ok=(raw,wallet=addr)=>({ok:true,json:async()=>({wallet,balanceRaw:raw,checkedAt:new Date().toISOString()})});
(async()=>{
 const {view,reads,calls}=setup();
 await view("login").onclick();await tick();
 assert.equal(reads.length,1);assert.match(view("workspace-so-balance").textContent,/正在查询/);
 await view("refresh").onclick();await tick();
 assert.equal(reads.length,1);
 reads[0].resolve(ok("1234567890123456789"));await tick();
 assert.match(view("workspace-so-balance").textContent,/^1\.234567890123456789 SO/);
 assert.equal(view("workspace-so-balance").textContent,view("own-balance").textContent);
 assert.equal(view("read-own-balance").hidden,true);assert.equal(calls.filter(x=>x==="personal_sign").length,1);
 {
  const {view,reads}=setup();await view("login").onclick();await tick();
  reads[0].resolve(ok("0",other));await tick();
  assert.match(view("workspace-so-balance").textContent,/暂时无法查询/);assert.equal(view("read-own-balance").hidden,false);
  void view("read-own-balance").onclick();void view("read-own-balance").onclick();await tick();
  assert.equal(reads.length,2);reads[1].resolve(ok("0"));await tick();
  assert.match(view("workspace-so-balance").textContent,/^0 SO/);
 }
 for(const event of ["logout","accountsChanged","chainChanged"]) {
  const {view,reads,listeners}=setup();await view("login").onclick();await tick();
  if(event==="logout")view("logout").onclick();else listeners.get(event)();
  assert.equal(reads[0].signal.aborted,true);
  reads[0].resolve(ok("88000000000000000000"));await tick();
  assert.match(view("workspace-so-balance").textContent,/登录后自动查询/);
  assert.equal(view("own-chain-link").hidden,true);
 }
 console.log("PASS: one wallet signature with one automatic lookup, duplicate protection, exact token precision, scoped data validation, retry, legitimate zero, logout/account/network abort and stale result ignored");
})().catch(e=>{console.error(e);process.exitCode=1});
