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
const paid=await record();
assert.equal(paid.txHash,hash("a")); assert.ok(paid.paidAt);
assert.deepEqual(await record(),paid);
await assert.rejects(record({tx:hash("b")}),/REFERRAL_ALREADY_PAID/);
await assert.rejects(record({batch:uuid(2),recipient:other}),/REFERRAL_RECEIPT_USED/);
assert.equal((await load(admin,uuid(2))).txHash,null);
await assert.rejects(db.query("update siduo_referral_batch.batches set tx=null"),/permission denied/);
await assert.rejects(db.query("select siduo_referral_batch.record_verified(null,null,null,null,null,null,null,null)"),/permission denied/);
await db.close();
console.log("PASS: 24 isolated settlement RPC assertions");
