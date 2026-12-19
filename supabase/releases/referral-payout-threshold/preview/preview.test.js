import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {JSDOM} from "jsdom";
import {build} from "esbuild";
import real from "./dist/edge/handler.js";

test("Pages UI through Edge handler and local SQL, mocked recovery and chain",async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 const site="https://reward-payout-qa.siduo-staging.pages.dev";
 const hex=(d,n=40)=>"0x"+d.repeat(n);
 const payer=hex("1"),recipient=hex("2"),token=hex("3"),amountRaw="100";
 const batchId="00000000-0000-4000-8000-000000000001",txHash=hex("a",64),blockHash=hex("b",64);
 const env={SUPABASE_URL:"https://vzqrbdgdbqfhunuthmiz.supabase.co",QA_ADMIN:payer,QA_MEMBER:recipient,
  QA_ENABLED:"enabled",SUPABASE_SERVICE_ROLE_KEY:"mock",QA_RPC:"https://rpc.invalid/",QA_TOKEN:token,QA_BATCH:batchId,QA_RAW:amountRaw};
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create table public.admin_wallets(wallet_address text,is_active boolean,role text);
 create table public.registrations(wallet_address text,chain_id int,status text);`);
 for(const file of ["../stage-read-only-pilot.applied.sql","../stage-settlement-rpc.sql","../stage-wallet-handoff.sql","auth.sql"])
  await db.exec(await readFile(file,"utf8"));
 for(const role of ["anon","authenticated"]){
  await db.exec("set role "+role);
  await assert.rejects(db.query("select public.reward_qa_auth('session','{}')"),/permission denied/);
 }
 await db.exec(`reset role;
 insert into admin_wallets values('${payer}',true,'admin');
 insert into registrations values('${recipient}',56,'approved');
 update siduo_referral_batch.settings set threshold_raw=100,revision=1;
 insert into siduo_referral_batch.credits values(gen_random_uuid(),'${recipient}',100,null);
 select siduo_referral_batch.reserve('${batchId}','${recipient}','${payer}','${token}',97,1,10);
 set role service_role;`);
 // Replace only signature recovery in a separate in-memory bundle. No key or signing.
 const built=await build({entryPoints:["handler.js"],bundle:true,format:"esm",write:false,loader:{".html":"text"},
  plugins:[{name:"fixture",setup(b){
   b.onResolve({filter:/^viem$/},()=>({path:"viem",namespace:"mock"}));
   b.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:'export function recoverMessageAddress({signature}){return signature.slice(0,42)}'}));
  }}]});
 const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(built.outputFiles[0].contents).toString("base64"));
 let results={eth_chainId:"0x61"},finalized=false;
 t.mock.method(globalThis,"fetch",async(url,o)=>{
  const q=JSON.parse(o.body);
  if(url===env.QA_RPC){
   const result=!finalized&&q.params[0]==="finalized"?null:results[q.method];
   return Response.json({jsonrpc:"2.0",id:q.id,result});
  }
  assert.ok(url.startsWith(env.SUPABASE_URL+"/rest/v1/rpc/"));
  const name=url.split("/").pop();
  assert.match(name,/^[a-z_]+$/);
  const args=Object.keys(q).map((k,i)=>k+"=>$"+(i+1));
  try{
   const v=await db.query("select public."+name+"("+args.join(",")+") r",Object.values(q));
   return Response.json(v.rows[0].r);
  }catch(e){return Response.json({message:e.message},{status:400});}
 });
 const api=env.SUPABASE_URL+"/functions/v1/reward-payout-qa";
 for(const path of ["/status","/challenge","/login","/reward"]){
  const preflight=origin=>real.fetch(new Request(api+path,{method:"OPTIONS",headers:{origin,
   "Access-Control-Request-Method":"POST","Access-Control-Request-Headers":"content-type, authorization"}}),env);
  const ok=await preflight(site);
  assert.equal(ok.status,204);
  assert.equal(ok.headers.get("access-control-allow-origin"),site);
  assert.equal(ok.headers.get("access-control-allow-headers"),"content-type, authorization");
  for(const origin of ["https://admin.siduoprotocol.com","https://staging.siduoprotocol.com","https://other.siduo-staging.pages.dev","null"]){
   const no=await preflight(origin);
   assert.equal(no.status,403);
   assert.equal(no.headers.has("access-control-allow-origin"),false);
  }
 }
 const request=(path,body,session,origin=site)=>new Request(api+path,{method:"POST",
  headers:{origin,"content-type":"application/json",authorization:"Bearer "+session},body:JSON.stringify(body)});
 const actor=payer,role="admin",signature=hex("1",130);
 for(const bad of [{SUPABASE_URL:""},{QA_ADMIN:""},{QA_MEMBER:payer},{QA_ENABLED:undefined}]){
  assert.ok((await real.fetch(request("/challenge",{actor,role}),{...env,...bad})).status>=400);
 }
 assert.equal((await real.fetch(request("/challenge",{actor,role},null,site+".invalid"),env)).status,403);
 const challenge=async()=> (await real.fetch(request("/challenge",{actor,role}),env)).json();
 const {nonce}=await challenge();
 const login=()=>request("/login",{actor,role,nonce,signature});
 assert.equal((await real.fetch(login(),env)).status,401);
 const replies=await Promise.all([worker.fetch(login(),env),worker.fetch(login(),env)]);
 assert.deepEqual(replies.map(r=>r.status).sort(),[200,401]);
 const session=(await replies.find(r=>r.ok).json()).token;
 const handoff=()=>worker.fetch(request("/reward",{action:"handoff",input:{batchId,recipient,amountRaw}},session),env);
 assert.equal((await handoff()).status,503);
 assert.equal((await worker.fetch(request("/reward",{action:"member_snapshot"},session),env)).status,401);
 const writeConfig={QA_TOKEN:token,QA_RPC:env.QA_RPC,QA_BATCH:batchId,QA_RAW:amountRaw};
 for(const key in writeConfig)delete env[key];
 const get=path=>readFile("dist/pages"+path,"utf8");
 const {window:w}=new JSDOM(await get("/index.html"),{url:site,runScripts:"outside-only"});
 const el=id=>w.document.getElementById(id);
 let account=payer;
 w.ethereum={request:async({method})=>({eth_chainId:"0x61",eth_requestAccounts:[account],eth_accounts:[account],
  personal_sign:hex(account[2],130)})[method]};
 w.TextEncoder=TextEncoder;
 w.confirm=()=>true;
 w.fetch=async(url,o)=>{
  assert.ok(url.startsWith(api+"/"));
  const path=url.slice(api.length);
  assert.equal(o.credentials,"omit");
  assert.equal(o.redirect,"error");
  if(path==="/reward")assert.match(o.headers.Authorization,/^Bearer [a-f0-9]{64}$/);
  else assert.deepEqual(Object.keys(o.headers),["Content-Type"]);
  const req=new Request("http://localhost/reward-payout-qa"+path,{...o,headers:{...o.headers,origin:site}});
  const response=await worker.fetch(req,env);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"),site);
  return response;
 };
 assert.equal(el("login").disabled,true);
 await w.eval(await get("/client.js"));
 const click=async id=>{
  assert.equal(el(id).disabled,false,el("notice").textContent);
  await el(id).onclick();
  assert.doesNotMatch(el("notice").textContent,/failed/);
 };
 for(const [name,addr] of [["member",recipient],["admin",payer]]){
  account=addr;
  el("role").value=name;
  el("role").onchange();
  await click("login");
  assert.ok(el("view").textContent.includes(addr));
  assert.ok(el("view").textContent.includes('"plan": null'));
  assert.equal(el("actions").hidden,true);
 }
 Object.assign(env,writeConfig);
 env.QA_WRITES="enabled";
 results.eth_chainId="0x38";
 assert.equal((await handoff()).status,503);
 results.eth_chainId="0x61";
 await click("refresh");
 await click("handoff");
 const h=JSON.parse(el("details").textContent);
 assert.equal(el("handoff").disabled,true);
 assert.equal((await handoff()).status,409);
 const word=a=>a.slice(2).padStart(64,"0"), amount=BigInt(amountRaw).toString(16).padStart(64,"0"), blockNumber="0xb";
 results={
  eth_chainId:"0x61",eth_getBlockByNumber:{number:blockNumber,hash:blockHash},
  eth_getTransactionByHash:{hash:txHash,from:h.transaction.from,to:h.transaction.to,value:h.transaction.value,input:h.transaction.data,blockHash,blockNumber},
  eth_getTransactionReceipt:{transactionHash:txHash,from:payer,to:token,status:"0x1",blockHash,blockNumber,logs:[{
   address:token,removed:false,transactionHash:txHash,blockHash,blockNumber,
   topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef","0x"+word(payer),"0x"+word(recipient)],data:"0x"+amount}]}
 };
 el("hash").value=txHash;
 await click("receipt");
 assert.equal(el("notice").textContent,"not_verified");
 finalized=true;
 await click("receipt");
 assert.equal(el("notice").textContent,"recorded");
 assert.ok(el("view").textContent.includes(txHash));
 account=recipient;
 el("role").value="member";
 el("role").onchange();
 await click("login");
 assert.ok(el("view").textContent.includes(txHash));
 assert.equal(el("actions").hidden,true);
 w.close();
});
