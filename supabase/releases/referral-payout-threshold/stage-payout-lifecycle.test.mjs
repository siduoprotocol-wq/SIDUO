import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {prepareTestWalletHandoff} from "./stage-wallet-handoff.mjs";
import {stageSettlementAdminRoute} from "./stage-settlement-admin-route.mjs";
import {rewardSnapshot} from "./reward-snapshot-stage.mjs";
const {PGlite}=await import(process.env.PGLITE_MODULE || "@electric-sql/pglite");
const db=new PGlite(), hex=(d,n)=>"0x"+d.repeat(n), addr=d=>hex(d,40);
const [admin,payer,recipient,token,other]=["1","2","3","4","5"].map(addr);
const uuid=n=>"00000000-0000-4000-8000-00000000000"+n;
const batchId=uuid(1), txHash=hex("a",64), blockHash=hex("b",64), amountRaw="100";
const origin="https://staging.siduoprotocol.com", endpoint="https://vzqrbdgdbqfhunuthmiz.supabase.co";
try{
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create table public.admin_wallets(wallet_address text,is_active boolean,role text);
 create table public.registrations(wallet_address text,chain_id int,status text);`);
 for(const f of ["stage-read-only-pilot.applied.sql","stage-settlement-rpc.sql","stage-wallet-handoff.sql"])
   await db.exec(await readFile(new URL(f,import.meta.url),"utf8"));
 await db.query("insert into public.admin_wallets values($1,true,'admin')",[admin]);
 await db.query("insert into public.registrations values($1,56,'approved'),($2,56,'approved')",[recipient,other]);
 await db.query("insert into siduo_referral_batch.credits values($1,$2,100,null)",[uuid(2),recipient]);
 const reserve=()=>db.query("select siduo_referral_batch.reserve($1,$2,$3,$4,97,1,10)",[batchId,recipient,payer,token]);
 const rpc=async(name,args)=>{
  try{
   const v=Object.values(args), q=await db.query(`select public.${name}(${v.map((_,i)=>"$"+(1+i)).join(",")}) r`,v);
   return {data:q.rows[0].r};
  }catch(e){ return {error:{message:e.message}}; }
 };
 const member=(actor=recipient)=>rewardSnapshot({origin,endpoint,mode:"member",verifiedActor:actor,rpc});
 const adminView=()=>rewardSnapshot({origin,endpoint,mode:"admin",verifiedActor:admin,recipient,rpc});
 const same=async(status,tx=null)=>{
  const [a,m]=await Promise.all([adminView(),member()]);
  assert.equal(a.status,200);assert.deepEqual(a,m);
  if(status===null)assert.deepEqual(m.result.entries,[]);
  else{
   assert.equal(m.result.entries[0].batchId,batchId);
   assert.equal(m.result.entries[0].status,status);
   assert.equal(m.result.entries[0].txHash,tx);
  }
  return m.result;
 };
 await assert.rejects(reserve(),/REFERRAL_THRESHOLD_UNSET/);
 assert.equal((await same(null)).state,"threshold_unset");
 await db.exec("update siduo_referral_batch.settings set threshold_raw=101, revision=1");
 await assert.rejects(reserve(),/REFERRAL_BELOW_THRESHOLD/);
 assert.equal((await same(null)).remainingRaw,"1");
 await db.exec("update siduo_referral_batch.settings set threshold_raw=100");
 await reserve();
 await db.exec("set role service_role");
 await same("reserved");
 const handoff=()=>prepareTestWalletHandoff({origin,endpoint,enabled:"enabled",actor:admin,
  config:{chain:97,payer,recipient,token,amountRaw},preview:{batchId,recipient,amountRaw},dbRpc:rpc});
 const h=await handoff();
 assert.equal(h.status,200);
 assert.equal((await handoff()).status,409);
 await same("awaiting_receipt");
 const word=a=>a.slice(2).padStart(64,"0"), amount=BigInt(amountRaw).toString(16).padStart(64,"0"), blockNumber="0xb";
 const results={
  eth_chainId:"0x61",eth_getBlockByNumber:{number:blockNumber,hash:blockHash},
  eth_getTransactionByHash:{hash:txHash,from:h.transaction.from,to:h.transaction.to,value:h.transaction.value,input:h.transaction.data,blockHash,blockNumber},
  eth_getTransactionReceipt:{transactionHash:txHash,from:payer,to:token,status:"0x1",blockHash,blockNumber,logs:[{
   address:token,removed:false,transactionHash:txHash,blockHash,blockNumber,
   topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef","0x"+word(payer),"0x"+word(recipient)],data:"0x"+amount}]}
 };
 const confirm=(finalized=true)=>stageSettlementAdminRoute({
  origin,endpoint,enabled:"enabled",token,rpcUrl:"https://read.example/rpc",verifiedActor:admin,dbRpc:rpc,
  body:{action:"stage_reward_receipt_confirm",admin,id:null,applicant:null,session:"fixture",
        operation_nonce:"0".repeat(32),stage_reward_receipt:{batchId,txHash}},
  fetcher:async(_,o)=>{
   const q=JSON.parse(o.body);
   const reply=!finalized&&q.method==="eth_getBlockByNumber"&&q.params[0]==="finalized"?null:results[q.method];
   assert.notEqual(reply,undefined);
   return new Response(JSON.stringify({jsonrpc:"2.0",id:q.id,result:reply}));
  }
 });
 assert.equal((await confirm(false)).state,"not_verified");
 await same("awaiting_receipt");
 assert.equal((await confirm()).state,"recorded");
 assert.equal((await confirm()).state,"already_recorded");
 const paid=await same("paid",txHash);
 assert.equal(paid.paidRaw,amountRaw); assert.equal(paid.reservedRaw,"0");assert.equal(paid.entries.length,1);
 assert.deepEqual((await member(other)).result.entries,[]);
 console.log("PASS: below threshold → reserved → one handoff → finality → identical paid member/admin views; replay idempotent");
}finally{await db.close();}
