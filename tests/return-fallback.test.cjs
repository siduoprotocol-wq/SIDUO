const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const memberCode=fs.readFileSync(process.argv[2],"utf8"), shopCode=fs.readFileSync(process.argv[3],"utf8");
const addr="0x"+"2".repeat(40), other="0x"+"3".repeat(40),host="staging.siduoprotocol.com",origin="https://"+host;
const key="siduo-stage:member-shop-handoff:v1", code="a".repeat(64), shopToken="x".repeat(148),stamp=Date.now();
const reverseKey="siduo-stage:shop-member-return:v1", reversedCode="b".repeat(64);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup(source,store,locationPath,opts={}){
 let now=stamp, account=opts.address||addr, signatures=0, navigated=null, nextTimer;
 class Clock extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
 const views=new Map(), attrs=new Map(), elEvents=new Map(), winEvents=new Map(), requests=[];
 const link={onclick:null},back={onclick:null};let memberRequestCount=0;
 const el=id=>{
  if(!views.has(id))views.set(id,{textContent:"",hidden:id==="member-return-fallback",disabled:false,options:[],value:"",dataset:{},
    focus(){this.focused=true;},append(){},replaceChildren(){},querySelector(){return null;},
    setAttribute(k,v){attrs.set(id+":"+k,v);},getAttribute(k){return attrs.get(id+":"+k);},
    removeAttribute(k){attrs.delete(id+":"+k);}});
  return views.get(id);
 };
 const providers=new Map();
 const wallet={async request({method,params}){
    if(method==="eth_accounts"||method==="eth_requestAccounts")return [account];
    if(method==="eth_chainId")return "0x38";
    if(method==="personal_sign"){signatures++;assert.match(Buffer.from(params[0].slice(2),"hex").toString(),/access the member marketplace/);return "fixture";}
    throw Error(method);
  },on(e,f){providers.set(e,f);},removeListener(e){providers.delete(e);}};
 let chosen=opts.auto?null:wallet;
 const hint="eip:io.mock";
 const picker={current:()=>chosen,hasChoices:()=>true,hintFor:w=>w===wallet?hint:null,
  matchHint:v=>!chosen&&!opts.ambiguous&&v===hint?wallet:null,
  chooseKnown:(w,v)=>{if(picker.matchHint(v)!==w)return false;chosen=w;return true;}};
 const window={addEventListener(k,f){winEvents.set(k,f);},SIDUOWalletPicker:{create:(el,changed,choices)=>{choices?.();return picker;}}};
 const document={documentElement:{classList:{toggle(){}}},getElementById:el,head:{append(){}},createElement:()=>el("made"),visibilityState:"visible",
   addEventListener(k,f){elEvents.set(k,f);},querySelector(q){return q.includes("header a")?back:null;},
   querySelectorAll(q){return q==='a[href="../shop/"]'?[link]:[];}};
 const sessionStorage={setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k),removeItem:k=>store.delete(k)};
 const location={origin,host,pathname:locationPath,search:opts.search||"",assign(path){navigated=path;winEvents.get("pagehide")?.();}};
 const ok=x=>({ok:true,json:async()=>x});
 const env={document,window,sessionStorage,location,Date:Clock,TextEncoder,AbortController,AbortSignal,
  URLSearchParams,URL,queueMicrotask, clearTimeout(){},setTimeout(fn,ms){nextTimer={fn,ms};return 1;},
  fetch:async(url,{body,headers}={})=>{
   const request=JSON.parse(body);requests.push({url,request,headers});
   if(url.endsWith("/wallet-challenge")){
    const end=new Clock(now+295000).toISOString(),nonce="4".repeat(32);
    const message=[host+" wants you to sign in with your Ethereum account:",addr,"",
     "Sign in to SIDUO to view your registration status. No transfers or token approvals.","",
     "URI: "+origin+"/portal/member/","Version: 1","Chain ID: 56","Nonce: "+nonce,
     "Issued At: "+new Clock(Clock.parse(end)-300000).toISOString(),"Expiration Time: "+end].join("\n");
    return ok({success:true,wallet:addr,chainId:56,message,nonce,expires_at:end});
   }
   if(url.endsWith("/wallet-member")){
    if(request.action==="member_assets")return ok({wallet:addr,balanceRaw:"1000000000000000000",checkedAt:new Clock().toISOString()});
    assert.ok(["login_member_workspace","status"].includes(request.action));
    memberRequestCount++;
    return ok({session:"synthetic-"+memberRequestCount,wallet:addr,expires_at:now+1800000,
      registration:{status:opts.memberStatus||"approved",created_at:new Clock().toISOString()}});
   }
   if(url.endsWith("/wallet-shop-handoff")){
    if(request.action==="issue")return ok({code,wallet:addr,expiresAt:now+30000});
    if(request.action==="return_issue"){
      assert.deepEqual(request,{action:"return_issue",session:shopToken,continuation:"mock-continuation"});
      if(opts.failReturn)return {ok:false,status:503};
      return ok({wallet:addr,code:reversedCode,expiresAt:now+30000});
    }
    if(request.action==="return_take"){
      assert.equal(store.has(reverseKey),false);
      assert.deepEqual(request,{action:"return_take",wallet:addr,code:reversedCode});
      return ok({session:"synthetic-member-return",wallet:addr,expires_at:now+1800000,
        registration:{status:"approved",created_at:new Clock().toISOString()}});
    }
    assert.equal(store.has(key),false);assert.deepEqual(request,{action:"take",wallet:addr,code});
    return ok({wallet:addr,session:{token:shopToken,expiresAt:now+1800000},continuation:"mock-continuation"});
   }
   if(url.endsWith("/wallet-shop")){
    assert.equal(headers["x-siduo-shop-session"],shopToken);
    assert.equal(request.operation,"member_dashboard");return ok({items:[],orders:[],session:{token:shopToken,expiresAt:now+1800000}});
   }
   throw Error(url);
  }};
 vm.runInNewContext(source,env);window.memberVerified?.("fixture");
 return {el,link,back,requests,elEvents,winEvents,change:()=>{account=other;providers.get("accountsChanged")?.();},
  now:val=>{now=val;},get nextTimer(){return nextTimer;},get signatures(){return signatures;},get navigated(){return navigated;}};
}
async function main(){
 const state=new Map();
 const m=setup(memberCode,state,"/portal/member/");
 await m.el("login").onclick();await tick();
 assert.equal(m.signatures,1);
 assert.match(m.el("workspace-so-balance").textContent,/1 SO/);
 assert.equal(m.requests.filter(x=>x.request.action==="member_assets").length,1);
 assert.equal(m.nextTimer.ms,1800000);
 m.now(stamp+120000);m.elEvents.get("pointerdown")({isTrusted:false});await tick();
 assert.equal(m.requests.filter(x=>x.request.action==="status").length,0);
 m.elEvents.get("pointerdown")({isTrusted:true});await tick();
 assert.equal(m.requests.filter(x=>x.request.action==="status").length,1);
 assert.equal(m.nextTimer.ms,1800000);
 await m.link.onclick({button:0,preventDefault(){}});
 assert.equal(m.navigated,"../shop/");
 assert.equal(JSON.parse(state.get(key)).code,code,"pagehide preserves only the deliberate handoff");
 assert.equal(JSON.parse(state.get(key)).walletHint,"eip:io.mock");
 assert.equal(m.el("memberView").hidden,true,"source session clears on leave");
 const failed=setup(shopCode,new Map(state),"/portal/shop/",{auto:true,failReturn:true});
 failed.now(stamp+120000);failed.nextTimer.fn();await tick();await tick();
 assert.equal(failed.el("member-return-fallback").hidden,true);
 await failed.back.onclick({button:0,preventDefault(){}});
 assert.equal(failed.navigated,null);
 assert.equal(failed.el("member-return-fallback").hidden,false);
 assert.equal(failed.el("member-return-login").focused,true);
 assert.equal(failed.signatures,0);
 failed.el("logout").onclick();assert.equal(failed.el("member-return-fallback").hidden,true);
 const s=setup(shopCode,state,"/portal/shop/",{auto:true});
 s.now(stamp+120000);
 assert.equal(s.nextTimer.ms,400);s.nextTimer.fn();await tick();await tick();
 assert.equal(s.signatures,0);
 assert.equal(s.requests.filter(r=>r.request.action==="take").length,1);
 assert.equal(s.requests.filter(r=>r.request.operation==="member_dashboard").length,1);
 assert.equal(state.has(key),false);
 await s.back.onclick({button:0,preventDefault(){}});
 assert.equal(s.navigated,"../member/");
 assert.equal(s.el("member-return-fallback").hidden,true);
 const stored=JSON.parse(state.get(reverseKey));
 assert.equal(stored.code,reversedCode);
 assert.equal(Object.hasOwn(stored,"session"),false);
 assert.equal(Object.hasOwn(stored,"continuation"),false);
 const mismatched=setup(memberCode,new Map(state),"/portal/member/",{auto:true,address:other});
 await mismatched.winEvents.get("pageshow")();await tick();
 assert.equal(mismatched.requests.length,0);assert.equal(mismatched.signatures,0);
 const ambiguousBack=setup(memberCode,new Map(state),"/portal/member/",{auto:true,ambiguous:true});
 await ambiguousBack.winEvents.get("pageshow")();await tick();
 assert.equal(ambiguousBack.requests.length,0);
 const back=setup(memberCode,state,"/portal/member/"); // chosen by sole installed wallet before resume
 back.now(stamp+120000);
 await back.winEvents.get("pageshow")();await tick();await tick();
 assert.equal(back.signatures,0);assert.equal(state.has(reverseKey),false);
 assert.equal(back.el("memberView").hidden,false);
 assert.match(back.el("workspace-so-balance").textContent,/1 SO/);
 assert.equal(back.requests.filter(x=>x.request.action==="return_take").length,1);
 const ambiguousStore=new Map([[key,JSON.stringify({wallet:addr,code,walletHint:"eip:io.mock",expiresAt:stamp+28000})]]);
 const amb=setup(shopCode,ambiguousStore,"/portal/shop/",{auto:true,ambiguous:true});
 amb.nextTimer.fn();await tick();
 assert.equal(amb.requests.length,0);assert.equal(ambiguousStore.has(key),true);
 assert.equal(amb.signatures,0);
 const rejected=new Map([[key,JSON.stringify({wallet:addr,code,walletHint:"eip:io.mock",expiresAt:stamp+28000})]]);
 const swap=setup(shopCode,rejected,"/portal/shop/",{address:other});
 await swap.el("member").onclick();
 assert.equal(swap.signatures,0);
 assert.equal(swap.requests.length,0);
 assert.match(swap.el("status").textContent,/确认账户/);
 assert.equal(rejected.has(key),true);
 const logout=setup(memberCode,new Map(),"/portal/member/");
 await logout.el("login").onclick();logout.change();assert.equal(logout.el("memberView").hidden,true);
 const expired=setup(memberCode,new Map(),"/portal/member/");
 await expired.el("login").onclick();expired.now(stamp+1800000);expired.nextTimer.fn();
 assert.equal(expired.el("memberView").hidden,true);
 console.log("PASS: full member → shop → member click flow uses one signature total; unambiguous same wallet only, reverse code removed before redemption, no session or continuation in storage, automatic balance restored; fallback appears and receives focus only when return fails, logout clears fallback.");
}
main().catch(e=>{console.error(e);process.exitCode=1});
