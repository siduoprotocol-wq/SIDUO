import {stageSettlementAdminRoute} from "./stage-settlement-admin-route.mjs";
const {PGlite}=await import(process.env.PGLITE_MODULE || "@electric-sql/pglite");
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
const db=new PGlite(),read=f=>readFile(new URL(f,import.meta.url),"utf8");
const query=async (s,a=[]) => (await db.query(s,a)).rows[0]?.r;
const addr=d=>"0x"+d.repeat(40), hash=d=>"0x"+d.repeat(64);
const uuid=i=>"00000000-0000-4000-8000-00000000000"+i;
const admin=addr("1"), token=addr("2"), recipient=addr("3"), other=addr("4"), payer=addr("5");
const large="123456789012345678901234567890";
const load=(actor=admin,batch=uuid(1))=>query("select public.siduo_stage_referral_load_for_receipt($1,$2) r",[actor,batch]);
const record=(opts={})=>{
 const o={actor:admin,batch:uuid(1),chain:97,token,payer,recipient,raw:large,tx:hash("a"),block:11,...opts};
 return query("select public.siduo_stage_referral_record_receipt($1,$2,$3,$4,$5,$6,$7,$8,$9) r",Object.values(o));
};
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create table public.admin_wallets(wallet_address text,is_active boolean,role text);`);
for(const f of ["stage-read-only-pilot.applied.sql","stage-settlement-rpc.sql"]) await db.exec(await read(f));
await db.query("insert into public.admin_wallets values ($1,true,'admin'),($2,true,'member')",[admin,other]);
await db.query(`insert into siduo_referral_batch.batches(id,recipient,payer,token,chain,amount_raw,threshold_raw,revision,after_block,dispatched_at)
 values ($1,$2,$4,$5,97,$6,1,0,10,now()),($7,$3,$4,$5,97,$6,1,0,10,now()),($8,$9,$4,$5,97,$6,1,0,10,null)`,
 [uuid(1),recipient,other,payer,token,large,uuid(2),uuid(3),addr("6")]);
await db.exec("set role anon");
await assert.rejects(load(),/permission denied/);
await db.exec("set role authenticated");
await assert.rejects(record(),/permission denied/);
await db.exec("set role service_role");
await assert.rejects(load(other),/ADMIN_REQUIRED/);
await assert.rejects(record({actor:null}),/ADMIN_REQUIRED/);
assert.equal(await load(admin,uuid(3)),null);
assert.equal((await load()).amountRaw,large);
await db.exec("reset role; update public.admin_wallets set is_active=false where role='admin'; set role service_role");
await assert.rejects(record(),/ADMIN_REQUIRED/);
await db.exec("reset role; update public.admin_wallets set is_active=true where role='admin'; set role service_role");
for(const opts of [{chain:56},{recipient:other},{token:other},{payer:other},{raw:"1.5"},{raw:"1"},{block:10}])
 await assert.rejects(record(opts),/REFERRAL_RECEIPT_MISMATCH/);
await assert.rejects(record({batch:uuid(3),recipient:addr("6")}),/REFERRAL_WALLET_REQUEST_NOT_OPEN/);
assert.equal((await load()).txHash,null);
let rpcCalls=0,fetchCalls=0;
const dbRpc=async (name,args)=>{
 rpcCalls++;
 try {
  const vals=Object.values(args);
  return {data:await query(`select public.${name}(${vals.map((_,i)=>"$"+(i+1)).join(",")}) r`,vals)};
 } catch(e) { return {error:{message:e.message}}; }
};
const blockNumber="0xb", blockHash=hash("d"), txHash=hash("a");
const word=a=>a.slice(2).padStart(64,"0"), amount=BigInt(large).toString(16).padStart(64,"0");
const response={
 eth_chainId:"0x61",eth_getBlockByNumber:{number:blockNumber,hash:blockHash},
 eth_getTransactionByHash:{hash:txHash,from:payer,to:token,value:"0x0",input:"0xa9059cbb"+word(recipient)+amount,blockHash,blockNumber},
 eth_getTransactionReceipt:{transactionHash:txHash,from:payer,to:token,status:"0x1",blockHash,blockNumber,logs:[{
  address:token,removed:false,transactionHash:txHash,blockHash,blockNumber,
  topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef","0x"+word(payer),"0x"+word(recipient)],data:"0x"+amount}]}
};
const body={action:"stage_reward_receipt_confirm",admin,id:null,applicant:null,session:"verified-by-handler",
 stage_reward_receipt:{batchId:uuid(1),txHash},operation_nonce:"0".repeat(32)};
const settle=(overrides={},wrongChain=false)=>stageSettlementAdminRoute({
 origin:"https://staging.siduoprotocol.com",endpoint:"https://vzqrbdgdbqfhunuthmiz.supabase.co",
 verifiedActor:admin,body,enabled:"enabled",token,rpcUrl:"https://read.example/rpc",dbRpc,
 fetcher:async (url,options)=>{
  fetchCalls++;
  assert.equal(url,"https://read.example/rpc");
  assert.equal(options.redirect,"error");
  const req=JSON.parse(options.body);
  const result=wrongChain&&req.method==="eth_chainId"?"0x38":response[req.method];
  assert.notEqual(result,undefined);
  return new Response(JSON.stringify({jsonrpc:"2.0",id:req.id,result}));
 },...overrides
});
assert.equal((await settle({origin:"https://siduoprotocol.com"})).status,403);
assert.equal((await settle({verifiedActor:null})).status,401);
assert.equal((await settle({body:{...body,admin:other}})).status,400);
assert.equal((await settle({body:{...body,payer}})).status,400);
assert.equal((await settle({enabled:undefined})).status,503);
assert.equal((await settle({rpcUrl:"http://read.example/rpc"})).status,503);
assert.equal(rpcCalls,0); assert.equal(fetchCalls,0);
assert.equal((await settle({},true)).state,"not_verified");
assert.equal((await load()).paidAt,null);
assert.equal((await settle()).state,"recorded");
assert.equal((await settle({fetcher:async ()=>{throw Error("must not reread chain")}})).state,"already_recorded");
const paid=await record();
assert.equal(paid.txHash,hash("a")); assert.ok(paid.paidAt);
assert.deepEqual(await record(),paid);
await assert.rejects(record({tx:hash("b")}),/REFERRAL_ALREADY_PAID/);
await assert.rejects(record({batch:uuid(2),recipient:other}),/REFERRAL_RECEIPT_USED/);
assert.equal((await load(admin,uuid(2))).txHash,null);
await assert.rejects(db.query("update siduo_referral_batch.batches set tx=null"),/permission denied/);
await assert.rejects(db.query("select siduo_referral_batch.record_verified(null,null,null,null,null,null,null,null)"),/permission denied/);
await db.close();
console.log("PASS: test-only admin route, settlement permissions, replay and finality checks");
