import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { createHash } from "node:crypto";

test("approved member creates a link; one-time code leaves the URL before signup", async () => {
  const read = path => readFile(new URL(path,import.meta.url),"utf8");
  const origin="https://staging.siduoprotocol.com", endpoint="https://stub.invalid";
  const wallet="0x"+"a".repeat(40), session="dummy-read-session";
  const status = {wallet,registration:{status:"approved"},expires_at:Date.now()+300000,session};
  const nodes=new Map(), callbacks={};
  const id=name=>{ if(!nodes.has(name)) nodes.set(name,{dataset:{},value:"",classList:{add(){}},addEventListener(){},select(){}}); return nodes.get(name); };
  const document={getElementById:id,addEventListener(){},createElement:()=>({}),head:{append(){}},documentElement:{},querySelectorAll:()=>[]};
  const location={origin,host:new URL(origin).host,pathname:"/portal/member/",search:"",hash:""};
  let signed="",rpcCount=0,storedHash="",sent;
  const stub={
    createClient:()=>({rpc:async(name,args)=>{
      assert.equal(name,"issue_member_referral");
      assert.equal(args.p_wallet,wallet);
      storedHash=args.p_code_hash;
      rpcCount++;
      return {data:{expiresAt:new Date(Date.now()+10800000).toISOString()}};
    }}),
    recoverMessageAddress:async({message})=>message===signed?wallet:"0x"+"b".repeat(40),
    jwtVerify:async token=>({payload:{scope:"self:registration",sub:token===session?wallet:"0x"+"b".repeat(40)}}),
    SignJWT:class {},
    allowedOrigins:new Set([origin]),headers:()=>({}),readInput:r=>r.json(),
    reply:(data,status)=>Response.json(data,{status}),loginMessage:()=>"",memberSecret:()=>new Uint8Array(32),
    Deno:{env:{get:k=>k==="SUPABASE_URL"?endpoint:"stub-test-key"}}
  };
  let js=stripTypeScriptTypes(await read("../supabase/functions/wallet-member/handler.ts")).replace(/^import [^\n]+\n/gm,"");
  js=js.replace("export async function handleMember","async function handleMember");
  const {handleMember}=vm.runInNewContext(js+"\n({handleMember});",{...stub,crypto,URL,TextEncoder,Response});
  const answer=body=>({ok:true,json:async()=>body});
  const window={addEventListener:(event,fn)=>{ callbacks[event]=fn; },ethereum:{on(){},removeListener(){},async request({method,params}){
    if(method==="eth_chainId")return "0x38";
    if(method==="personal_sign"){signed=Buffer.from(params[0].slice(2),"hex").toString("utf8");return "0x"+"1".repeat(130);}
    return [wallet];
  }}};
  const context={document,location,window,TextEncoder,URL,AbortSignal,crypto,navigator:{clipboard:{writeText:async()=>{}}},setTimeout(){},clearTimeout(){},
    fetch:async(url,opt)=>{
      const body=JSON.parse(opt.body);
      if(url.endsWith("/wallet-challenge")){
        const nonce="1".repeat(32),end=new Date(Date.now()+300000).toISOString();
        const message=[location.host+" wants you to sign in with your Ethereum account:",wallet,"",
          "Sign in to SIDUO to view your registration status. No transfers or token approvals.","",
          "URI: "+origin+"/portal/member/","Version: 1","Chain ID: 56","Nonce: "+nonce,
          "Issued At: "+new Date(Date.parse(end)-300000).toISOString(),"Expiration Time: "+end].join("\n");
        return answer({success:true,wallet,chainId:56,nonce,message,expires_at:end});
      }
      if(body.action==="login" || body.action==="status")return answer(status);
      sent=body;
      return handleMember(new Request(url,{...opt,headers:{...opt.headers,Origin:origin}}));
    }
  };
  const configure=source=>source.replace("const config = null;",`const config = { endpoint:${JSON.stringify(endpoint)}, siteKey:"mock", publishableKey:"mock" };`);
  vm.runInNewContext(configure(await read("../portal/member/member.js")),context);
  assert.equal(id("memberInvite").hidden,true);
  window.memberVerified("mock");
  await id("login").onclick();
  assert.equal(id("memberInvite").hidden,false);
  await id("inviteIssue").onclick();
  const link=new URL(id("inviteLink").value);
  const code=link.hash.split("=")[1];
  assert.equal(link.origin,origin);
  assert.equal(link.pathname,"/register.html");
  assert.equal(link.search,"");
  assert.match(code,/^[a-f0-9]{64}$/);
  assert.equal(storedHash,createHash("sha256").update(code).digest("hex"));
  const invalid=await handleMember(new Request(endpoint,{method:"POST",headers:{Origin:origin},
    body:JSON.stringify({...sent,session:"wrong-session"})}));
  assert.equal(invalid.status,401);
  assert.equal(rpcCount,1);
  callbacks.pagehide();
  assert.equal(id("inviteLink").value,"");
  const paths=[];
  vm.runInNewContext(configure(await read("../registration.js")),{...context,location:link,
    history:{state:null,replaceState(_state,_title,path){paths.push(path);}}});
  assert.deepEqual(paths,["/register.html"]);
  assert.equal(id("inviteCode").value,code);
});
