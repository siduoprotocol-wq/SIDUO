import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {recoverMessageAddress} from "viem";
import {generatePrivateKey,privateKeyToAccount} from "viem/accounts";
import {createAdminSessions} from "../../functions/wallet-shop/admin-session.mjs";
import {incomingDestinationMessage} from "./admin-preview.mjs";
import {createHostedIncomingPreview} from "./hosted-preview.mjs";

const db=new PGlite(), signer=privateKeyToAccount(generatePrivateKey()), admin=signer.address.toLowerCase();
const member="0x"+"2".repeat(40), other="0x"+"3".repeat(40);
const a="0x"+"4".repeat(40), tx="0x"+"6".repeat(64), wrong="0x"+"9".repeat(64);
const stage="https://vzqrbdgdbqfhunuthmiz.supabase.co", origin="https://staging.siduoprotocol.com";
const secret="isolated-test-secret-".repeat(3), rid=crypto.randomUUID();
const calls=[];
try {
 await db.exec(`create role anon; create role authenticated; create role service_role;
  create schema siduo_shop_private; grant usage on schema siduo_shop_private to service_role;
  create table public.registrations(id uuid primary key); insert into public.registrations values('${rid}');
  create table siduo_shop_private.signed_requests(actor text,nonce text,primary key(actor,nonce));
  create function siduo_shop_private.require_admin(text) returns void language plpgsql as $$
     begin if $1 <> '${admin}' then raise exception 'ADMIN_REQUIRED'; end if; end $$;
  create function siduo_shop_private.member_id(text,boolean) returns uuid language sql as $$
     select case $1 when '${member}' then '${rid}'::uuid when '${other}' then '${rid}'::uuid end $$;`);
 for(const name of ["destination.sql","receipt-ledger.sql","member-instructions.sql","preview-admission.sql"])
  await db.exec(await readFile(new URL(name,import.meta.url),"utf8"));
 await db.exec("set role service_role");
 const rpc=async(name,p)=>{
  calls.push(name);
  const args=Object.values(p).map(v=>Array.isArray(v)?JSON.stringify(v):v);
  try {return (await db.query(`select public.${name}(${args.map((_,j)=>"$"+(j+1)).join(",")}) as data`,args)).rows[0];}
  catch(e){return {error:{message:e.message}};}
 };
 const base={supabaseUrl:stage,mode:"fixture-only",member,admin,memberSecret:secret,adminSecret:secret,
  recover:recoverMessageAddress,rpc};
 const handler=await createHostedIncomingPreview(base);
 const am=await createAdminSessions(secret,origin,stage);
 const mm=await createAdminSessions(secret,origin,stage,Date.now,"member");
 const ms=(await mm.issue(member)).token,as=(await am.issue(admin)).token,os=(await mm.issue(other)).token;
 const api=(role,session,body,fn=handler,site=origin)=>fn(new Request(
  stage+"/functions/v1/wallet-shop-incoming-preview"+(role==="member"?"/member":""),{
   method:"POST",headers:{origin:site,"content-type":"application/json","x-siduo-shop-session":session},
   body:JSON.stringify(body),
  }));
 const adminView={operation:"incoming_destination_admin_view"},recent={operation:"recent"};
 assert.equal((await api("admin",as,adminView,await createHostedIncomingPreview({...base,mode:undefined}))).status,403);
 assert.equal((await api("admin",as,adminView,await createHostedIncomingPreview({...base,supabaseUrl:"https://formal.example"}))).status,403);
 assert.equal((await api("member",ms,recent,handler,"https://siduoprotocol.com")).status,403);
 assert.equal((await api("admin",ms,adminView)).status,401);
 assert.equal((await api("member",as,recent)).status,401);
 assert.equal((await api("member",os,recent)).status,401);
 assert.equal(calls.length,0);
 const short=await handler(new Request(stage+"/wallet-shop-incoming-preview/member",{
  method:"OPTIONS",headers:{origin}
 }));
 assert.equal(short.status,204);
 const unknown=await handler(new Request(stage+"/wallet-shop-incoming-preview/member/extra",{
  method:"OPTIONS",headers:{origin}
 }));
 assert.equal(unknown.status,404);
 const set=async(recipient,revision)=>{
  const intent={operation:"incoming_destination_admin_set",recipient,revision,
   nonce:crypto.randomUUID().replaceAll("-",""),issued:new Date().toISOString()};
  return api("admin",as,{...intent,signature:await signer.signMessage({message:incomingDestinationMessage({...intent,actor:admin})})});
 };
 assert.equal((await set(other,0)).status,400);
 assert.equal(calls.length,0);
 assert.equal((await set(a,0)).status,200);
 const issue=await api("member",ms,{operation:"issue",id:crypto.randomUUID()});
 assert.equal(issue.status,200);
 const {data:{id}}=await issue.json();
 const report=h=>api("member",ms,{operation:"report",id,hash:h});
 const before=calls.length;
 assert.equal((await report("0x"+"7".repeat(64))).status,400);
 assert.equal(calls.length,before);
 assert.equal((await (await report(wrong)).json()).data.state,"not_matched");
 assert.equal((await (await report(tx)).json()).data.state,"confirmed");
 assert.equal((await (await report(tx)).json()).data.state,"confirmed");
 const {data:rows}=await (await api("admin",as,{operation:"incoming_admin_receipts"})).json();
 assert.equal(rows.length,1);
 assert.equal(rows[0].sender,member);
 assert.equal(rows[0].amount_raw,"2000000000000000000");
 assert.equal(rows[0].tx_hash,tx);
 assert.equal((await set(null,1)).status,200);
 assert.equal((await api("member",ms,{operation:"issue",id:crypto.randomUUID()})).status,409);
 console.log("Hosted staging adapter passed: disabled by default, exact project/origin, role and wallet scope, synthetic-only verification, replay and pause.");
} finally { await db.close(); }
