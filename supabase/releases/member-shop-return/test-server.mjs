import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createAdminSessions} from "./supabase/functions/wallet-shop/admin-session.mjs";
import {createShopHandoff,stagingSite,stagingProject,workspaceScope} from "./supabase/releases/member-shop-handoff/shop-handoff.mjs";
const {PGlite}=await import(process.env.PGLITE_PATH||"@electric-sql/pglite");
const db=new PGlite(), member="0x"+"2".repeat(40),other="0x"+"3".repeat(40);
const started=Math.floor(Date.now()/1000-120)*1000, secret="local-synthetic-secret".repeat(2), grants=new Map();
const pair=await Promise.all(["member","admin"].map(s=>createAdminSessions(secret,stagingSite,stagingProject,Date.now,s)));
try{
 await db.exec(`create role anon; create role authenticated; create role service_role;
 create schema siduo_shop_private; grant usage on schema siduo_shop_private to service_role;
 create function siduo_shop_private.member_id(text,boolean) returns uuid language sql as $$
 select case when $1='${member}' and current_setting('siduo.test.revoked', true) is distinct from 'yes' then
 '22222222-2222-4222-8222-222222222222'::uuid end $$;`);
 for(const sql of ["handoff.sql","return.sql"])await db.exec(await readFile(new URL("supabase/releases/member-shop-handoff/"+sql,import.meta.url),"utf8"));
 const {rows:[acl]}=await db.query(`select
  has_function_privilege('anon','public.shop_member_return_issue(text,text,bigint,bigint)','EXECUTE') as anon_issue,
  has_function_privilege('authenticated','public.shop_member_return_take(text,text)','EXECUTE') as auth_take,
  has_function_privilege('service_role','public.shop_member_return_take(text,text)','EXECUTE') as service_take`);
 assert.deepEqual(acl,{anon_issue:false,auth_take:false,service_take:true});
 await db.exec("set role service_role");
 const params={
  url:stagingProject,enabled:true,shopSessions:pair[0],
  verifyMember:async provided=>({sub:member,scope:provided==="legacy"?"self:registration+referral":workspaceScope,
   started_at:started/1000,iat:Math.floor(Date.now()/1000)-10,exp:Math.floor(Date.now()/1000)+700,jti:"fixture"}),
  rpc:async(name,p)=>{
   assert.match(name,/^(member_shop_handoff|shop_member_return)_(take|issue)$/);
   const args=Object.values(p);
   const {rows:[r]}=await db.query("select public."+name+"("+args.map((_,i)=>"$"+(i+1)).join(",")+") as data",args);
   return {data:typeof r.data==="bigint"?Number(r.data):r.data};
  },
  reverse:{
   async grant(wallet,started){const proof=crypto.randomUUID();grants.set(proof,{wallet,started});return proof;},
   async verify(proof){return grants.get(proof);},
   async member(wallet,   start,exp){assert.equal(wallet,member);assert.equal(start,started);assert.ok(exp<=start/1000+86400);return "workspace-session-fixture";},
   async profile(){return {status:"approved",created_at:new Date().toISOString(),reviewed_at:new Date().toISOString(),private_field:"must not leak"};}
  }
 };
 const handoff=createShopHandoff(params);
 const req=(body,fn=handoff,origin=stagingSite)=>fn(new Request(stagingProject+"/functions/v1/wallet-shop-handoff",{method:"POST",
  headers:{origin,"content-type":"application/json"},body:JSON.stringify(body)}));
 assert.equal((await req({action:"issue",session:"good"},handoff,"https://siduoprotocol.com")).status,403);
 assert.equal((await req({action:"issue",session:"legacy"})).status,401);
 const {code}=await (await req({action:"issue",session:"good"})).json();
 const {wallet,session,continuation}=await (await req({action:"take",wallet:member,code})).json();
 assert.equal(wallet,member);assert.ok(continuation);
 assert.equal(grants.get(continuation).started,started);
 const issue=(token=session.token,proof=continuation)=>req({action:"return_issue",session:token,continuation:proof});
 const take=(code,wallet=member)=>req({action:"return_take",wallet,code});
 const direct=await pair[0].issue(member), admin=await pair[1].issue(member,started);
 assert.equal((await issue(direct.token)).status,401);
 assert.equal((await issue(admin.token)).status,401);
 assert.equal((await issue(session.token,"missing")).status,401);
 assert.equal((await req({action:"return_issue",session:session.token,continuation},
    createShopHandoff({...params,reverse:undefined}))).status,400);
 const back=await (await issue()).json();
 assert.ok(back.expiresAt-Date.now()<=30000);
 assert.equal((await take(back.code,other)).status,403);
 const responses=await Promise.all([take(back.code),take(back.code)]);
 assert.deepEqual(responses.map(x=>x.status).sort(),[200,403]);
 const continued=await responses.find(x=>x.status===200).json();
 assert.equal(continued.wallet,member);assert.equal(continued.session,"workspace-session-fixture");
 assert.equal(Object.hasOwn(continued.registration,"private_field"),false);
 const revoked=await (await issue()).json();
 await db.exec("set \"siduo.test.revoked\"='yes'");
 assert.equal((await take(revoked.code)).status,403);
 assert.equal((await issue()).status,403);
 await db.exec("set \"siduo.test.revoked\"='no'");
 const expired=await (await issue()).json();
 await db.exec("reset role");
 await db.exec("update siduo_shop_private.shop_member_returns set expires_at=clock_timestamp()-interval '1 seconds'");
 await db.exec("set role service_role");
 assert.equal((await take(expired.code)).status,403);
 console.log("PASS: isolated PGlite atomic one-time use with expiry/revocation; direct-shop/admin/legacy denied; no private field returned; original session start preserved and capped.");
}finally{await db.close();}
