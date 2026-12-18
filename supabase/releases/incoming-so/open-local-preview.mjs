import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {recoverMessageAddress} from "viem";
import {generatePrivateKey,privateKeyToAccount} from "viem/accounts";
import {incomingDestinationMessage} from "./admin-preview.mjs";
import {PGlite} from "@electric-sql/pglite";
import {createIncomingPreviewAdmission} from "./preview-admission.mjs";
import {createIncomingPreviewApi} from "./incoming-preview-api.mjs";
import {createAdminSessions} from "../../functions/wallet-shop/admin-session.mjs";
const db=new PGlite(),addr=x=>"0x"+x.repeat(40),hash=x=>"0x"+x.repeat(64);
const fixtureSigner=privateKeyToAccount(generatePrivateKey());
const admin=fixtureSigner.address.toLowerCase(),seller=addr("2"),other=addr("3"),a=addr("4"),b=addr("5"),tx=hash("6");
const rid="11111111-1111-4111-8111-111111111111", oid="22222222-2222-4222-8222-222222222222";
 await db.exec(`create role anon; create role authenticated; create role service_role;
  create schema siduo_shop_private; grant usage on schema siduo_shop_private to service_role;
  create table public.registrations(id uuid primary key); insert into public.registrations values('${rid}'),('${oid}');
  create table siduo_shop_private.signed_requests(actor text,nonce text,primary key(actor,nonce));
  create function siduo_shop_private.require_admin(text) returns void language plpgsql as $$
  begin if $1 <> '${admin}' then raise exception 'ADMIN_REQUIRED'; end if; end $$;
  create function siduo_shop_private.member_id(text,boolean) returns uuid language sql as $$
  select case $1 when '${seller}' then '${rid}'::uuid when '${other}' then '${oid}'::uuid end $$;`);
 for(const file of ["destination.sql","receipt-ledger.sql","member-instructions.sql","preview-admission.sql"]) await db.exec(await readFile(new URL(file,import.meta.url),"utf8"));
 await db.exec("set role service_role");
 const token="0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f", bh=hash("7"), topic=x=>"0x"+"0".repeat(24)+x.slice(2);

 const stage="https://vzqrbdgdbqfhunuthmiz.supabase.co",origin="https://staging.siduoprotocol.com", key=crypto.randomUUID()+crypto.randomUUID();
 const adminSessions=await createAdminSessions(key,origin,stage),memberSessions=await createAdminSessions(key,origin,stage,Date.now,"member");
 const mt=(await memberSessions.issue(seller)).token,at=(await adminSessions.issue(admin)).token;
 const wrongTx=hash("9");
 let final=false;
 const readRpc=async(method,args)=>{
  if(method==="eth_chainId")return "0x38";
  if(method==="eth_getBlockByNumber")return args[0]==="finalized"?{number:final?"0x11":"0xf",hash:hash("8")}:{number:"0x10",hash:bh,timestamp:"0x"+Math.floor(Date.now()/1000).toString(16)};
  if(method==="eth_getTransactionReceipt" && [tx,wrongTx].includes(args[0]))return {transactionHash:args[0],blockHash:bh,blockNumber:"0x10",status:"0x1",logs:[{
    address:token,topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",topic(seller),topic(args[0]===wrongTx ? b : a)],
    data:"0x"+"0".repeat(64-(2n*10n**18n).toString(16).length)+(2n*10n**18n).toString(16),logIndex:"0x0",transactionHash:args[0],blockHash:bh}]};
 };
 const rpc=async(name,p)=>{
  try {
   let query;
   if(name==="incoming_so_instruction_request") query=["select public.incoming_so_instruction_request($1,$2,$3,$4) as data",[p.p_actor,p.p_op,p.p_key,p.p_hash]];
   else if(name==="incoming_so_record_verified") query=["select public.incoming_so_record_verified($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as data",
    [p.p_hash,p.p_log,p.p_token,p.p_sender,p.p_recipient,p.p_revision,p.p_amount,p.p_block,p.p_block_hash,p.p_time]];
   else if(name==="incoming_so_destination_request") query=["select public.incoming_so_destination_request($1,$2,$3,$4,$5) as data",[p.p_actor,p.p_op,JSON.stringify(p.p_args),p.p_nonce,p.p_issued_at]];
   else if(name==="incoming_so_preview_admit") query=["select public.incoming_so_preview_admit($1,$2) as data",[p.p_actor,p.p_operation]];
   else if(name==="incoming_so_admin_receipts") query=["select public.incoming_so_admin_receipts($1) as data",[p.p_actor]];
   else throw Error("Unexpected RPC");
   return (await db.query(...query)).rows[0];
  }catch(e){return {error:{message:e.message}};}
 };
const api=createIncomingPreviewApi({supabaseUrl:stage,enabled:true,memberSessions,adminSessions,rpc,readRpc,
 recover:recoverMessageAddress,
 allowFixtureHash:hash=>[tx,wrongTx].includes(hash),
 checkAdmission:createIncomingPreviewAdmission({rpc})}); // Local fixture only, never deploy.
const root="/functions/v1/wallet-shop-incoming-preview";
const html=await readFile(new URL("local-preview.html",import.meta.url),"utf8");
const port=Number(process.env.PORT||4174);
const local="http://127.0.0.1:"+port;
const reply=(res,status,obj)=>res.writeHead(status,{"content-type":"application/json","cache-control":"no-store"}).end(JSON.stringify(obj));
const server=createServer(async(req,res)=>{
 try{
  if(req.headers.host!=="127.0.0.1:"+port){reply(res,403,{error:"LOCAL_ONLY"});return;}
  if(req.method==="GET"&&["/","/member","/admin"].includes(req.url)){
   res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}).end(html);return;
  }
  if(req.method!=="POST"||req.headers.origin!==local||!(req.headers["content-type"]||"").startsWith("application/json")){
   reply(res,403,{error:"LOCAL_ONLY"});return;
  }
  let n=0;const buffers=[];
  for await(const part of req){n+=part.length;if(n>1024){reply(res,400,{error:"INVALID_INPUT"});return;}buffers.push(part);}
  let body=JSON.parse(Buffer.concat(buffers).toString("utf8"));
  if(req.url==="/fixture"&&Object.keys(body??{}).length===1&&body.operation==="finalize"){
   final=true;reply(res,200,{data:{final:true}});return;
  }
  if(req.url!=="/member-api"&&req.url!=="/admin-api"){reply(res,404,{error:"NOT_FOUND"});return;}
  const isMember=req.url==="/member-api";
  // Only the local test server can create a signed fixture intent. No external
  // address, private key, signature or wallet approval is accepted.
  if(!isMember&&body?.operation==="fixture_destination_set"){
   if(Object.keys(body).length!==3||!["a","b","pause"].includes(body.choice)||
      !Number.isSafeInteger(body.revision)||body.revision<0){
    reply(res,400,{error:"INVALID_INPUT"});return;
   }
   const intent={operation:"incoming_destination_admin_set",recipient:{a,b,pause:null}[body.choice],
    revision:body.revision,nonce:crypto.randomUUID().replaceAll("-",""),issued:new Date().toISOString()};
   const signature=await fixtureSigner.signMessage({message:incomingDestinationMessage({...intent,actor:admin})});
   body={...intent,signature};
  }else if(!isMember&&!["incoming_admin_receipts","incoming_destination_admin_view"].includes(body?.operation)){
   reply(res,400,{error:"FIXTURES_ONLY"});return;
  }
  // Accept only explicitly generated fake transaction hashes.
  if(isMember&&body?.operation==="report"&&![tx,wrongTx].includes(body.hash)){
    reply(res,400,{error:"FIXTURES_ONLY"});return;
  }
  const outcome=await api(new Request(stage+root+(isMember?"/member":""),{method:"POST",body:JSON.stringify(body),
   headers:{origin,"content-type":"application/json","x-siduo-shop-session":isMember?mt:at}}));
  reply(res,outcome.status,await outcome.json());
 }catch{reply(res,400,{error:"PREVIEW_REQUEST_FAILED"});}
});
server.listen(port,"127.0.0.1",()=>console.log(local));
const stop=()=>server.close(()=>void db.close());
process.on("SIGTERM",stop);process.on("SIGINT",stop);
