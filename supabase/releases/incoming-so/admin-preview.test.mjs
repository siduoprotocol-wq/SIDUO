import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {recoverMessageAddress} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {createAdminSessions} from "../../functions/wallet-shop/admin-session.mjs";
import {createIncomingAdminPreview,incomingDestinationMessage} from "./admin-preview.mjs";
import {incomingAdminPreviewClient} from "./admin-preview-client.mjs";

const origin="https://staging.siduoprotocol.com", endpoint="https://vzqrbdgdbqfhunuthmiz.supabase.co";
const owner=privateKeyToAccount("0x"+"1".repeat(64)), user=privateKeyToAccount("0x"+"2".repeat(64));
const actor=owner.address.toLowerCase(), member=user.address.toLowerCase(), recipient="0x"+"3".repeat(40), other="0x"+"4".repeat(40);
const key="test shop preview secret only 0123456789";
const adminSessions=await createAdminSessions(key,origin,endpoint), memberSessions=await createAdminSessions(key,origin,endpoint,Date.now,"member");
const token=(await adminSessions.issue(actor)).token, memberToken=(await memberSessions.issue(member)).token;
const unauthorizedToken=(await adminSessions.issue(member)).token;
const db=new PGlite();
try {
 await db.exec(`create role anon; create role authenticated; create role service_role; create schema siduo_shop_private;
  grant usage on schema siduo_shop_private to service_role;
  create table siduo_shop_private.signed_requests(actor text,nonce text,primary key(actor,nonce));
  create function siduo_shop_private.require_admin(actor text) returns void language plpgsql as $$
  begin if actor <> '${actor}' then raise exception 'ADMIN_REQUIRED'; end if; end $$;`);
 for(const f of ["destination.sql","receipt-ledger.sql"])await db.exec(await readFile(new URL(f,import.meta.url),"utf8"));
 await db.exec("set role service_role");
 const rpc=async (name,p)=>{
  try{
   const query=name==="incoming_so_destination_request"
      ?["select public.incoming_so_destination_request($1,$2,$3,$4,$5) as data",[p.p_actor,p.p_op,JSON.stringify(p.p_args),p.p_nonce,p.p_issued_at]]
      :name==="incoming_so_admin_receipts"?["select public.incoming_so_admin_receipts($1) as data",[p.p_actor]]:null;
   assert(query,"unexpected RPC "+name);
   return (await db.query(...query)).rows[0];
  }catch(e){return{error:{message:e.message}}}
 };
 const cfg={supabaseUrl:endpoint,enabled:true,adminSessions,recover:recoverMessageAddress,rpc};
 const handler=createIncomingAdminPreview(cfg);
 const request=(body,session=token,site=origin)=>new Request(endpoint+"/functions/v1/wallet-shop-incoming-preview",{method:"POST",
  headers:{origin:site,"content-type":"application/json","x-siduo-shop-session":session},body:JSON.stringify(body)});
 const read={operation:"incoming_destination_admin_view"},ledger={operation:"incoming_admin_receipts"};
 assert.equal((await createIncomingAdminPreview({...cfg,enabled:false})(request(read))).status,403);
 assert.equal((await createIncomingAdminPreview({...cfg,supabaseUrl:"https://iboscmmfdiqrmahbeeqg.supabase.co"})(request(read))).status,403);
 assert.equal((await handler(request(read,token,"https://siduoprotocol.com"))).status,403);
 assert.equal((await handler(request(read,memberToken))).status,401);
 assert.equal((await handler(request(ledger,unauthorizedToken))).status,403);
 assert.deepEqual(await (await handler(request(ledger))).json(),{data:[]});
 assert.deepEqual(await (await handler(request(read))).json(),{data:{recipient:null,revision:0}});
 let n=0;
 async function sign(to,revision, signer=owner){
  const args={operation:"incoming_destination_admin_set",recipient:to,revision,nonce:String(++n).padStart(32,"0"),issued:new Date().toISOString()};
  return {...args,signature:await signer.signMessage({message:incomingDestinationMessage({...args,actor})})};
 }
 const one=await sign(recipient,0);
 assert.equal((await handler(request({...one,recipient:other}))).status,401);
 assert.equal((await handler(request(await sign(recipient,0,user)))).status,401);
 assert.equal((await handler(request({...one,actor:member}))).status,400);
 assert.deepEqual(await (await handler(request(one))).json(),{data:{recipient,revision:1}});
 assert.equal((await handler(request(one))).status,409);
 const stale=await handler(request(await sign(other,0)));assert.deepEqual(await stale.json(),{error:"INCOMING_DESTINATION_CHANGED"});
 assert.deepEqual(await (await handler(request(await sign(null,1)))).json(),{data:{recipient:null,revision:2}});
 assert.equal((await handler(request({operation:"incoming_so_record_verified"}))).status,400);
 const wired=incomingAdminPreviewClient({site:origin,actor,sessionToken:()=>token,publishableKey:"test",signMessage:message=>owner.signMessage({message}),
  fetcher:(u,init)=>handler(new Request(u,{...init,headers:{...init.headers,origin}}))});
 assert.deepEqual(await wired.read(),{recipient:null,revision:2});
 assert.deepEqual(await wired.save({recipient,revision:2}),{recipient,revision:3});
 assert.deepEqual(await wired.readReceipts(),[]);
 console.log("PASS real wallet-message signatures + admin session + isolated SQL; wrong origin/scope/role, tampering, replay and stale revision blocked; no transfer or receipt write route");
} finally {await db.close();}
