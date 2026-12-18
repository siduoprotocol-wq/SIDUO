import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {createAdminSessions} from "../../functions/wallet-shop/admin-session.mjs";
import {createShopHandoff,stagingProject,stagingSite,workspaceScope} from "./shop-handoff.mjs";

const start=Math.floor(Date.now()/1000)-300;
const db=new PGlite(), member="0x"+"2".repeat(40),other="0x"+"3".repeat(40);
const secret="synthetic-local-only-secret".repeat(2);
const pair=await Promise.all(["member","admin"].map(s=>createAdminSessions(secret,stagingSite,stagingProject,Date.now,s)));
let calls=0;
try{
 await db.exec(`create role anon; create role authenticated; create role service_role;
  create schema siduo_shop_private; grant usage on schema siduo_shop_private to service_role;
  create function siduo_shop_private.member_id(text,boolean) returns uuid language sql as $$
  select case when $1='${member}' and current_setting('siduo.test.revoked', true) is distinct from 'yes' then
    '22222222-2222-4222-8222-222222222222'::uuid end $$;`);
 await db.exec(await readFile(new URL("handoff.sql",import.meta.url),"utf8"));
 const {rows:[grants]}=await db.query(`select
  has_function_privilege('anon','public.member_shop_handoff_issue(text,text,bigint)','EXECUTE') as ai,
  has_function_privilege('authenticated','public.member_shop_handoff_take(text,text)','EXECUTE') as au,
  has_function_privilege('service_role','public.member_shop_handoff_take(text,text)','EXECUTE') as service`);
 assert.deepEqual(grants,{ai:false,au:false,service:true});
 await db.exec("set role service_role");
 const setup={url:stagingProject,enabled:true,shopSessions:pair[0],
  verifyMember:async token=>{
    if(token==="invalid")throw Error();
    return {sub:token==="pending"?other:member,scope:token==="old"?"self:registration+referral":workspaceScope,
            iat:Math.floor(Date.now()/1000)-20, started_at:start, jti:crypto.randomUUID(),
            exp:Math.floor(Date.now()/1000)+(token==="expired"?-10:60)};
  },
  rpc:async(name,p)=>{
   calls++;
   assert.ok(["member_shop_handoff_issue","member_shop_handoff_take"].includes(name));
   const args=Object.values(p);
   const {rows:[r]}=await db.query("select public."+name+"("+args.map((_,i)=>"$"+(i+1)).join(",")+") as data",args);
   return {data:typeof r.data==="bigint"?Number(r.data):r.data};
  }
 };
 const fun=createShopHandoff(setup);
 const call=(body,origin=stagingSite,f=fun)=>f(new Request(stagingProject+"/functions/v1/wallet-shop-handoff",{
   method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(body)
 }));
 const issue=(session="good")=>call({action:"issue",session});
 assert.equal((await call({action:"issue",session:"good"},"https://siduoprotocol.com")).status,403);
 assert.equal((await call({action:"issue",session:"good"},stagingSite,createShopHandoff({...setup,enabled:false}))).status,403);
 assert.equal((await issue("old")).status,401);
 assert.equal((await issue("invalid")).status,401);
 assert.equal((await issue("expired")).status,401);
 assert.equal(calls,0);
 assert.equal((await issue("pending")).status,403);
 const i=await (await issue()).json();
 assert.equal(i.wallet,member);assert.match(i.code,/^[a-f0-9]{64}$/);
 assert.ok(i.expiresAt-Date.now()<=30000);
 const take=(code=i.code,wallet=member)=>call({action:"take",wallet,code});
 assert.equal((await take(i.code,other)).status,403);
 assert.equal((await call({action:"take",wallet:member,code:i.code,role:"admin"})).status,400);
 const winners=await Promise.all([take(),take()]);
 assert.deepEqual(winners.map(x=>x.status).sort(),[200,403]);
 const {session}=await winners.find(x=>x.status===200).json();
 assert.equal((await pair[0].verify(session.token)).actor,member);
 assert.equal((await pair[0].verify(session.token)).startedAt,start*1000);
 assert.equal(await pair[1].verify(session.token),null);
 const before=await (await issue()).json(), after=await (await issue()).json();
 assert.equal((await take(before.code)).status,403);
 await db.exec('set "siduo.test.revoked" = \'yes\'');
 assert.equal((await take(after.code)).status,403);
 await db.exec('set "siduo.test.revoked" = \'no\'');
 await db.exec("reset role");
 await db.exec("update siduo_shop_private.member_shop_handoffs set expires_at=clock_timestamp()-interval '1 second'");
 await db.exec("set role service_role");
 assert.equal((await take(after.code)).status,403);
 console.log("PASS: old/expired scope, other wallet, pending/revoked member, disabled/other origin, one-time consume, expiry, member/admin isolation.");
}finally{await db.close();}
