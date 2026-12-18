import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db=new PGlite();
const admin="0x"+"1".repeat(40), member="0x"+"2".repeat(40);
const old="0x"+"a".repeat(40), next="0x"+"b".repeat(40);
try{
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema siduo_shop_private;
    grant usage on schema siduo_shop_private to service_role;
    create table siduo_shop_private.signed_requests(actor text,nonce text,primary key(actor,nonce));
    create function siduo_shop_private.require_admin(actor text) returns void language plpgsql as $$
    begin if actor <> '${admin}' then raise exception 'ADMIN_REQUIRED'; end if; end $$;`);
  await db.exec(await readFile(new URL("./destination.sql",import.meta.url),"utf8"));
  const invoke=async (op,args,actor,n)=>{
    const nonce=String(n).padStart(32,"0");
    const q=await db.query("select public.incoming_so_destination_request($1,$2,$3, $4, clock_timestamp()) as data",[actor,op,JSON.stringify(args),nonce]);
    return q.rows[0].data;
  };
  const read="incoming_destination_admin_view",set="incoming_destination_admin_set";
  const rights=await db.query("select has_function_privilege('authenticated','public.incoming_so_destination_request(text,text,jsonb,text,timestamptz)','execute') as member, has_function_privilege('service_role','public.incoming_so_destination_request(text,text,jsonb,text,timestamptz)','execute') as service");
  assert.deepEqual(rights.rows[0],{member:false,service:true});
  await db.exec("set role service_role");
  assert.deepEqual(await invoke(read,[],admin,1),{recipient:null,revision:0});
  await assert.rejects(invoke(set,[old,0],member,2),/ADMIN_REQUIRED/);
  await assert.rejects(invoke(set,["0x"+"0".repeat(40),0],admin,3),/INCOMING_RECIPIENT_INVALID/);
  assert.deepEqual(await invoke(set,["0x"+"A".repeat(40),0],admin,4),{recipient:old,revision:1});
  await assert.rejects(invoke(set,[next,1],admin,4),/SHOP_SIGNATURE_REPLAY/);
  await assert.rejects(invoke(set,[next,0],admin,5),/INCOMING_DESTINATION_CHANGED/);
  assert.deepEqual(await invoke(set,[next,1],admin,6),{recipient:next,revision:2});
  assert.deepEqual(await invoke(set,[next,2],admin,7),{recipient:next,revision:2});
  assert.deepEqual(await invoke(set,[null,2],admin,8),{recipient:null,revision:3});
  await assert.rejects(db.query("select * from siduo_shop_private.incoming_so_destination_events"),/permission denied/);
  await db.exec("reset role");
  const history=await db.query("select prior_recipient, recipient,revision::text from siduo_shop_private.incoming_so_destination_events order by revision");
  assert.deepEqual(history.rows,[{prior_recipient:null,recipient:old,revision:"1"},{prior_recipient:old,recipient:next,revision:"2"},{prior_recipient:next,recipient:null,revision:"3"}]);
  console.log("PASS destination permissions, default off, validation, replay, stale revision, rotation, no-op, disable and audit");
} finally { await db.close(); }
