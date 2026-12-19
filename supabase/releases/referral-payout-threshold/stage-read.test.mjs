import {PGlite} from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import {rewardSnapshot} from "./reward-snapshot-stage.mjs";
const db=new PGlite(),read=f=>readFile(new URL(f,import.meta.url),"utf8");
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE TABLE registrations(wallet_address text,chain_id int,status text);
CREATE TABLE admin_wallets(wallet_address text,is_active boolean,role text);
GRANT SELECT,UPDATE ON registrations,admin_wallets TO service_role;`);
await db.exec(await read("./batch.sql")); await db.exec(await read("./stage-read.sql"));
const A=d=>"0x"+d.repeat(40), alpha=A("1"), beta=A("2"), admin=A("3"), inactive=A("4"), pending=A("5");
await db.query("insert into registrations values ($1,56,'approved'),($2,56,'paid'),($3,56,'pending')",[alpha,beta,pending]);
await db.query("insert into admin_wallets values ($1,true,'admin'),($2,false,'admin')",[admin,inactive]);
await db.query("insert into siduo_referral_batch.credits values ('00000000-0000-4000-8000-000000000001',$1,110,null),('00000000-0000-4000-8000-000000000002',$2,900,null)",[alpha,beta]);
await db.exec("SET ROLE anon");
await assert.rejects(db.query("select public.siduo_stage_member_reward_snapshot($1)",[alpha]),/permission denied/);
await db.exec("SET ROLE authenticated");
await assert.rejects(db.query("select public.siduo_stage_admin_reward_snapshot($1,$2)",[admin,alpha]),/permission denied/);
await db.exec("SET ROLE service_role");
let calls=0;
const rpc=async(name,args)=>{
  calls++;
  try {
    let v=name==="siduo_stage_member_reward_snapshot"
      ? await db.query("select public.siduo_stage_member_reward_snapshot($1) as v",[args.p_member])
      : await db.query("select public.siduo_stage_admin_reward_snapshot($1,$2) as v",[args.p_admin,args.p_member]);
    return {data:v.rows[0].v};
  } catch(e){return {error:{message:e.message}};}
};
const base={origin:"https://staging.siduoprotocol.com",endpoint:"https://vzqrbdgdbqfhunuthmiz.supabase.co",rpc};
const get=(changes={})=>rewardSnapshot({...base,mode:"member",verifiedActor:alpha,...changes});
const member=await get();
assert.equal(member.status,200);
assert.equal(member.result.pendingRaw,"110");
assert.equal(member.result.thresholdRaw,null);
assert.deepEqual((await get({mode:"admin",verifiedActor:admin,recipient:alpha})).result,member.result);
assert.equal((await get({verifiedActor:beta})).result.pendingRaw,"900");
assert.equal((await get({verifiedActor:pending})).status,403);
assert.equal((await get({mode:"admin",verifiedActor:inactive,recipient:alpha})).status,403);
assert.equal((await get({mode:"admin",verifiedActor:beta,recipient:alpha})).status,403);
const before=calls;
assert.equal((await get({recipient:beta})).status,400);
assert.equal((await get({verifiedActor:null})).status,401);
assert.equal((await get({origin:"https://siduoprotocol.com"})).status,403);
assert.equal((await get({endpoint:"https://iboscmmfdiqrmahbeeqg.supabase.co"})).status,403);
assert.equal(calls,before);
assert.equal((await get({rpc:async()=>({data:{...member.result,entries:[{chain:56}]}})})).status,503);
assert.equal((await get({rpc:async()=>{throw Error("offline");}})).status,503);
await db.close();
console.log("PASS: 17 referral API + SQL assertions");
