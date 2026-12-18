import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {PGlite} from "@electric-sql/pglite";
const db=new PGlite();
const local=(f)=>readFileSync(new URL(f,import.meta.url),"utf8");
try{
await db.exec(`
create role anon;create role authenticated;create role service_role;
create schema siduo_member_internal;
create table public.registrations(id uuid primary key default gen_random_uuid(),wallet_address text unique,chain_id int,status text);
create table public.registration_invites(id uuid primary key default gen_random_uuid());
create table public.admin_wallets(wallet_address text,role text,is_active boolean);
create table public.admin_audit_log(admin_wallet text,action text,registration_id uuid,details jsonb);
create table siduo_member_internal.referral_issues(invite_id uuid,registration_id uuid);
alter table public.registrations add column invite_id uuid;`);
await db.exec(local("../referral-reward-draft/reward-intents.sql"));
await db.exec(local("./reward-history.sql"));
const address=i=>"0x"+i.repeat(40),[own,other,pending,wrongChain,payer,child1,child2,child3]=["1","2","3","4","5","6","7","8"].map(address);
const tx="0x"+"b".repeat(64);
const raw1="1000000000000000001",raw2="1234567890123456789012345";
for (const [addr,chain,state] of [[own,56,"approved"],[other,56,"paid"],[pending,56,"pending"],[wrongChain,1,"approved"],...[child1,child2,child3].map(x=>[x,56,"approved"])])
 await db.query("insert into registrations(wallet_address,chain_id,status) values($1,$2,$3)",[addr,chain,state]);
for(const [inviter,child,display,amt,hash,t] of [[own,child1,own,raw1,null,"2026-12-01"],[own,child2,own,raw2,tx,"2026-12-02"],[other,child3,other,raw1,null,"2026-12-03"]]){
 const {rows}=await db.query("insert into registration_invites default values returning id");
 await db.query(`insert into siduo_member_internal.referral_reward_intents(invitee_id,invite_id,inviter_id,recipient_wallet,funding_wallet,amount_raw,after_block,prepared_by,prepared_at,tx_hash,confirmed_block,confirmed_by,confirmed_at)
 select a.id,$3::uuid,b.id,$4,$5,$6::numeric,10,$5,$8::timestamptz,$7::text,case when $7 is not null then 15 end,
 case when $7 is not null then $5 end,case when $7 is not null then $8::timestamptz+interval '1 minute' end
 from registrations a,registrations b where a.wallet_address=$1 and b.wallet_address=$2`,[child,inviter,rows[0].id,display,payer,amt,hash,t]);
}
const query=async wallet=>(await db.query("select public.member_own_referral_rewards($1) as data",[wallet])).rows[0].data;
await db.exec("set role service_role");
for (const w of [pending,wrongChain,payer,null])await assert.rejects(query(w),/MEMBER_REQUIRED/);
const result=await query(own);
assert.deepEqual(result.map(x=>x.status),["confirmed","prepared"]);
assert.deepEqual(result.map(x=>x.amount_raw),[raw2,raw1]);
assert.equal(result[0].tx_hash,tx);assert.equal(result[1].tx_hash,null);
assert.equal((await query(other)).length,1);assert.deepEqual(await query(child1),[]);
assert.deepEqual(Object.keys(result[0]).sort(),["amount_raw","confirmed_at","prepared_at","status","tx_hash"]);
for(const role of ["anon","authenticated"]){await db.exec("reset role;set role "+role);await assert.rejects(query(own),/permission denied/);}
await db.exec("reset role;set role service_role");
let calls=0;
const origin="https://staging.siduoprotocol.test";
const src=local("../member-workspace/wallet-member/handler.ts").replace(/^import .*$/gm,"").replace("export async function","async function");
const deps={Deno:{env:{get:()=> "fixture"}},readMemberSo:null,createClient:()=>({rpc:async(name,p)=>{calls++;assert.equal(name,"member_own_referral_rewards");try{return{data:await query(p.p_member)}}catch(e){return{error:{message:e.message}};}}}),recoverMessageAddress:null,
 jwtVerify:async token=>{if(token==="bad")throw Error();return {payload:{sub:token==="pending"?pending:own,scope:"self:registration+referral"}};},SignJWT:null,allowedOrigins:new Set([origin]),headers:()=>({}),readInput:r=>r.json(),reply:(d,s)=>Response.json(d,{status:s}),loginMessage:null,memberSecret:()=>Buffer.alloc(32)};
const handle=new Function(...Object.keys(deps),stripTypeScriptTypes(src)+";return handleMember;")(...Object.values(deps));
const request=(session,extra={})=>handle(new Request(origin,{method:"POST",headers:{origin},body:JSON.stringify({action:"member_reward_history",session,...extra})}));
assert.equal((await request("bad")).status,401);
assert.equal((await request("valid",{wallet:other})).status,400);
assert.equal(calls,0);
assert.equal((await request("pending")).status,403);
assert.deepEqual(await (await request("valid")).json(),{rewards:result});
console.log("PASS: SQL and Edge: own wallet only, approved member only, receipt status and precise raw SO amounts");
}finally{await db.close();}
