import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {createMemberRecoveryPreview} from "./member-recovery.mjs";
import {createIncomingPreviewApi} from "./incoming-preview-api.mjs";
import {createAdminSessions} from "../../functions/wallet-shop/admin-session.mjs";
const db=new PGlite(),addr=x=>"0x"+x.repeat(40),hash=x=>"0x"+x.repeat(64);
const admin=addr("1"),seller=addr("2"),other=addr("3"),a=addr("4"),b=addr("5"),tx=hash("6");
const rid="11111111-1111-4111-8111-111111111111", oid="22222222-2222-4222-8222-222222222222";
const key1="33333333-3333-4333-8333-333333333333",key2="44444444-4444-4444-8444-444444444444",key3="55555555-5555-4555-8555-555555555555";
try{
 await db.exec(`create role anon; create role authenticated; create role service_role;
  create schema siduo_shop_private; grant usage on schema siduo_shop_private to service_role;
  create table public.registrations(id uuid primary key); insert into public.registrations values('${rid}'),('${oid}');
  create table siduo_shop_private.signed_requests(actor text,nonce text,primary key(actor,nonce));
  create function siduo_shop_private.require_admin(text) returns void language plpgsql as $$
  begin if $1 <> '${admin}' then raise exception 'ADMIN_REQUIRED'; end if; end $$;
  create function siduo_shop_private.member_id(text,boolean) returns uuid language sql as $$
  select case $1 when '${seller}' then '${rid}'::uuid when '${other}' then '${oid}'::uuid end $$;`);
 for(const file of ["destination.sql","receipt-ledger.sql","member-instructions.sql"]) await db.exec(await readFile(new URL(file,import.meta.url),"utf8"));
 let n=0;
 const set=(address,version)=>db.query("select public.incoming_so_destination_request($1,'incoming_destination_admin_set',$2,$3,clock_timestamp())",[admin,JSON.stringify([address,version]),String(++n).padStart(32,"0")]);
 const invoke=async(op,id=null,hash=null,who=seller)=>(await db.query("select public.incoming_so_instruction_request($1,$2,$3,$4) as d",[who,op,id,hash])).rows[0].d;
 const list=async()=>(await db.query("select public.incoming_so_admin_receipts($1) as d",[admin])).rows[0].d;
 await db.exec("set role authenticated");await assert.rejects(invoke("recent"),/permission denied/);
 await db.exec("set role service_role");
 await assert.rejects(invoke("issue",key1),/INCOMING_COLLECTION_PAUSED/);
 await set(a,0);
 const alreadySent=await invoke("issue",key1), unsent=await invoke("issue",key2);
 assert.equal(alreadySent.recipient,a);assert.equal(unsent.can_prepare_new_send,true);
 assert.equal((await invoke("issue",key1)).id,alreadySent.id);
 const sendSim=Math.floor(Date.now()/1000);
 await set(b,1);
 assert.equal((await invoke("resume",unsent.id)).can_prepare_new_send,false);
 assert.equal((await invoke("issue",key3)).recipient,b);
 await set(null,2);
 assert.equal((await invoke("recent")).length,3);
 await assert.rejects(invoke("resume",alreadySent.id,null,other),/INCOMING_INSTRUCTION_NOT_FOUND/);
 const report=await invoke("report",alreadySent.id,tx);assert.equal(report.recipient,a);assert.equal(report.can_prepare_new_send,false);
 assert.equal(report.reports[0].status,"reported");
 assert.equal((await invoke("report",alreadySent.id,tx)).reports.length,1);
 assert.deepEqual(await list(),[]);
 const token="0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f", bh=hash("7"), topic=x=>"0x"+"0".repeat(24)+x.slice(2);

 const stage="https://vzqrbdgdbqfhunuthmiz.supabase.co",origin="https://staging.siduoprotocol.com", key="isolated fixture token secret 0123456789";
 const adminSessions=await createAdminSessions(key,origin,stage),memberSessions=await createAdminSessions(key,origin,stage,Date.now,"member");
 const mt=(await memberSessions.issue(seller)).token,ot=(await memberSessions.issue(other)).token,at=(await adminSessions.issue(admin)).token;
 const wrongTx=hash("9");
 let final=false;
 const readRpc=async(method,args)=>{
  if(method==="eth_chainId")return "0x38";
  if(method==="eth_getBlockByNumber")return args[0]==="finalized"?{number:final?"0x11":"0xf",hash:hash("8")}:{number:"0x10",hash:bh,timestamp:"0x"+sendSim.toString(16)};
  if(method==="eth_getTransactionReceipt" && [tx,wrongTx].includes(args[0]))return {transactionHash:args[0],blockHash:bh,blockNumber:"0x10",status:"0x1",logs:[{
    address:token,topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",topic(seller),topic(args[0]===wrongTx ? b : a)],
    data:"0x"+"0".repeat(63)+"1",logIndex:"0x0",transactionHash:args[0],blockHash:bh}]};
 };
 const rpc=async(name,p)=>{
  try {
   let query;
   if(name==="incoming_so_instruction_request") query=["select public.incoming_so_instruction_request($1,$2,$3,$4) as data",[p.p_actor,p.p_op,p.p_key,p.p_hash]];
   else if(name==="incoming_so_record_verified") query=["select public.incoming_so_record_verified($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as data",
    [p.p_hash,p.p_log,p.p_token,p.p_sender,p.p_recipient,p.p_revision,p.p_amount,p.p_block,p.p_block_hash,p.p_time]];
   else if(name==="incoming_so_admin_receipts") query=["select public.incoming_so_admin_receipts($1) as data",[p.p_actor]];
   else throw Error("Unexpected RPC");
   return (await db.query(...query)).rows[0];
  }catch(e){return {error:{message:e.message}};}
 };
 const cfg={supabaseUrl:stage,enabled:true,memberSessions,rpc,readRpc};
 let recovery=createMemberRecoveryPreview(cfg);
 const args={sessionToken:mt,instructionId:alreadySent.id,hash:tx};
 assert.equal((await createMemberRecoveryPreview({...cfg,supabaseUrl:"https://iboscmmfdiqrmahbeeqg.supabase.co"})(args)).state,"disabled");
 assert.equal((await recovery({...args,sessionToken:at})).state,"member_session_required");
 assert.equal((await recovery({...args,sessionToken:ot})).state,"not_found");
 assert.equal((await recovery(args)).state,"pending");
 const root="/functions/v1/wallet-shop-incoming-preview";
 const proofOp={operation:"report",id:alreadySent.id,hash:tx};
 let admit=true,calls=0;
 const apiConfig={...cfg,allowFixtureHash:v=>[tx,wrongTx].includes(v),adminSessions,recover:async()=>{throw Error("not called on read");},
   checkAdmission:async({operation,actor})=>{assert.ok(["recent","report","resume","issue"].includes(operation));assert.ok([seller,other].includes(actor));calls++;return admit;}};
 const api=createIncomingPreviewApi(apiConfig);
 async function post(body,session=mt,path=root+"/member",requestOrigin=origin,handler=api){
  const response=await handler(new Request(stage+path,{method:"POST",
   headers:{origin:requestOrigin,"content-type":"application/json","x-siduo-shop-session":session},
   body:typeof body==="string"?body:JSON.stringify(body)}));
  return {status:response.status,body:await response.json().catch(()=>null)};
 }
 const adminRead=(session=at)=>post({operation:"incoming_admin_receipts"},session,root);
 const pre=await api(new Request(stage+root+"/member",{method:"OPTIONS",headers:{origin}}));
 assert.equal(pre.status,204);assert.equal(pre.headers.get("access-control-allow-origin"),origin);
 assert.equal((await post(proofOp,mt,root+"/member","https://siduoprotocol.com")).status,403);
 for(const bad of [{...apiConfig,enabled:false},{...apiConfig,checkAdmission:undefined},
   {...apiConfig,supabaseUrl:"https://iboscmmfdiqrmahbeeqg.supabase.co"}])
  assert.equal((await post(proofOp,mt,root+"/member",origin,createIncomingPreviewApi(bad))).status,403);
 assert.equal((await post(proofOp,at)).status,401);
 assert.equal((await adminRead(mt)).status,401);
 assert.equal((await post({...proofOp,actor:other})).status,400);
 assert.equal((await post(" ".repeat(2048))).status,400);
 assert.equal(calls,0);
 assert.deepEqual((await post({...proofOp,hash:hash("a")})).body,{error:"FIXTURES_ONLY"});
 assert.deepEqual((await post(proofOp,mt,root+"/member",origin,createIncomingPreviewApi({...apiConfig,allowFixtureHash:undefined}))).body,{error:"FIXTURES_ONLY"});
 const recent=await post({operation:"recent"});
 assert.equal(recent.status,200);assert.equal(recent.body.data.length,3);
 assert.equal((await post({operation:"issue",id:"77777777-7777-4777-8777-777777777777"})).status,409);
 assert.equal((await post({operation:"resume",id:alreadySent.id},ot)).status,404);
 assert.equal((await post(proofOp,ot)).status,404);
 admit=false;
 assert.equal((await post(proofOp)).status,429);
 admit=true;
 assert.deepEqual((await post(proofOp)).body,{data:{state:"pending"}});
 assert.deepEqual((await adminRead()).body,{data:[]});
 final=true;
 assert.deepEqual((await post({...proofOp,hash:wrongTx})).body,{data:{state:"not_matched"}});
 assert.deepEqual((await adminRead()).body,{data:[]});
 const confirmed={data:{state:"confirmed",txHash:tx,recipient:a,amountRaw:"1"}};
 assert.deepEqual((await post(proofOp)).body,confirmed);
 assert.deepEqual((await post(proofOp)).body,confirmed);
 const rows=(await adminRead()).body.data;
 assert.equal(rows.length,1);assert.equal(rows[0].recipient,a);assert.equal(rows[0].status,"confirmed");
 console.log("PASS simulated member and administrator HTTP flows, guardrails, and single confirmed ledger row; no network or transfer");
}finally{await db.close()}
