import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {createIncomingPreviewAdmission} from "./preview-admission.mjs";

const db=new PGlite();
const wallet=n=>"0x"+n.toString(16).padStart(40,"0");
try{
 await db.exec(`create role anon; create role authenticated; create role service_role;
 create schema siduo_shop_private;
 grant usage on schema siduo_shop_private to service_role;
 create function siduo_shop_private.member_id(text,boolean) returns uuid language sql
 as $$select case when $1 ~ '^0x0{38}[0-9a-f]{2}$' and right($1,2)<>'00'
 then ('1'||right($1,2)||repeat('0',29))::uuid end$$;`);
 await db.exec(await readFile(new URL("./preview-admission.sql",import.meta.url),"utf8"));
 const admit=createIncomingPreviewAdmission({rpc:async (name,p)=>{
  assert.equal(name,"incoming_so_preview_admit");
  try{
   return (await db.query("select public.incoming_so_preview_admit($1,$2) as data",[p.p_actor,p.p_operation])).rows[0];
  }catch(e){return {error:{message:e.message}};}
 }});
 await db.exec("set role authenticated");
 await assert.rejects(admit({actor:wallet(1),operation:"report"}),/UNAVAILABLE/);
 await db.exec("set role service_role");
 await assert.rejects(db.exec("select * from siduo_shop_private.incoming_so_preview_budget"),/permission denied/);
 assert.equal(await admit({actor:wallet(0),operation:"report"}),false);
 assert.equal(await admit({actor:wallet(1),operation:"invalid"}),false);
 // Keep the test within a stable time bucket; crossing a real minute boundary
 // is covered separately by aging the persisted rows.
 const start=(await db.query("select floor(extract(epoch from clock_timestamp())/60)::int as value")).rows[0].value;
 const attempt=(n,operation="report")=>admit({actor:wallet(n),operation});
 for(let n=1;n<=15;n++){
  const outcomes=await Promise.all(Array.from({length:5},()=>attempt(n)));
  assert.equal(outcomes.filter(Boolean).length,4);
 }
 assert.equal(await attempt(16),false);
 assert.equal(await attempt(1,"recent"),true);
 const end=(await db.query("select floor(extract(epoch from clock_timestamp())/60)::int as value")).rows[0].value;
 assert.equal(start,end,"test crossed wall-clock minute; rerun");
 await db.exec("reset role; update siduo_shop_private.incoming_so_preview_budget set minute=minute-1; set role service_role;");
 assert.equal(await attempt(1),true);
 assert.equal(await attempt(16),true);
 await assert.rejects(createIncomingPreviewAdmission({rpc:async()=>({data:1})})({actor:wallet(1),operation:"report"}),/UNAVAILABLE/);
 console.log("PASS shared PostgreSQL budgets, reset, approved-member check and denied browser roles");
}finally{await db.close();}
