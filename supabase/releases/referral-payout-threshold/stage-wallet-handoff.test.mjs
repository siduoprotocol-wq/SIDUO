import {prepareTestWalletHandoff} from "./stage-wallet-handoff.mjs";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const {PGlite}=await import(process.env.PGLITE_MODULE || "@electric-sql/pglite");
const db=new PGlite(),addr=d=>"0x"+d.repeat(40),uuid="00000000-0000-4000-8000-000000000001";
const [actor,payer,recipient,token]=["1","2","3","4"].map(addr);
await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create table public.admin_wallets(wallet_address text,is_active boolean,role text);");
for(const f of ["stage-read-only-pilot.applied.sql","stage-settlement-rpc.sql","stage-wallet-handoff.sql"]) 
 await db.exec(await readFile(new URL(f,import.meta.url),"utf8"));
await db.query("insert into public.admin_wallets values($1,true,'admin')",[actor]);
await db.query(`insert into siduo_referral_batch.batches(id,payer,recipient,token,chain,amount_raw,threshold_raw,revision,after_block)
 values($1,$2,$3,$4,97,10,5,0,100)`,[uuid,payer,recipient,token]);
let calls=0;
const dbRpc=async(name,args)=>{
 calls++;
 assert.equal(name,"siduo_stage_referral_wallet_handoff");
 try{let x=await db.query("select public.siduo_stage_referral_wallet_handoff($1,$2,$3,$4,$5,$6) r",Object.values(args));
 return {data:x.rows[0]?.r};
 }catch(e){return {error:{message:e.message}};}
};
const config={chain:97,payer,recipient,token,amountRaw:"10"},preview={batchId:uuid,recipient,amountRaw:"10"};
const go=(x={})=>prepareTestWalletHandoff({origin:"https://staging.siduoprotocol.com",endpoint:"https://vzqrbdgdbqfhunuthmiz.supabase.co",
  enabled:"enabled",actor,preview,config,dbRpc,...x});
await db.exec("set role anon");
assert.equal((await go()).status,503);
await db.exec("set role authenticated");
assert.equal((await go()).status,503);
await db.exec("set role service_role");
const before=calls;
for(const x of [{origin:"https://siduoprotocol.com"},{endpoint:"https://iboscmmfdiqrmahbeeqg.supabase.co"}])assert.equal((await go(x)).status,403);
assert.equal((await go({enabled:null})).status,503);
assert.equal((await go({actor:null})).status,401);
assert.equal((await go({config:{...config,chain:56}})).status,503);
assert.equal((await go({config:{...config,token:"0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f"}})).status,503);
assert.equal((await go({preview:{...preview,amountRaw:"11"}})).status,400);
assert.equal(calls,before);
assert.equal((await go({actor:addr("5")})).status,403);
assert.equal((await go({config:{...config,payer:addr("6")}})).status,409);
assert.equal((await go({config:{...config,token:addr("6")}})).status,409);
assert.equal((await db.query("select dispatched_at from siduo_referral_batch.batches")).rows[0].dispatched_at,null);
const results=await Promise.all([go(),go()]);
assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
const ok=results.find(r=>r.status===200);
assert.deepEqual(ok.transaction,{from:payer,to:token,value:"0x0",data:"0xa9059cbb"+recipient.slice(2).padStart(64,"0")+"a".padStart(64,"0")});
assert.equal((await go()).status,409);
const final=(await db.query("select dispatched_at,tx,paid_at from siduo_referral_batch.batches")).rows[0];
assert.ok(final.dispatched_at);assert.equal(final.tx,null);assert.equal(final.paid_at,null);
await db.close();
console.log("PASS: 20 test-only wallet handoff checks");
