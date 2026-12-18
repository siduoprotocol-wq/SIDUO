import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {verifyAndRecordReferralReceipt} from "./receipt-verifier.mjs";
import {SO,parseAmount} from "../referral-reward-draft/reward-policy.mjs";
const db=new PGlite();
const local=f=>readFileSync(new URL(f,import.meta.url),"utf8");
try{
 await db.exec(`
 create role anon;create role authenticated;create role service_role;
 create schema siduo_member_internal;
 create table public.registration_invites(id uuid primary key default gen_random_uuid());
 create table public.registrations(id uuid primary key default gen_random_uuid(),wallet_address text unique,chain_id int,status text,invite_id uuid);
 create table public.admin_wallets(wallet_address text primary key,role text,is_active boolean);
 create table public.admin_audit_log(admin_wallet text,action text,registration_id uuid,details jsonb);
 create unique index once_nonce on admin_audit_log(admin_wallet,(details->>'review_nonce'));
 create table siduo_member_internal.referral_issues(invite_id uuid,registration_id uuid);`);
 await db.exec(local("../referral-reward-draft/reward-intents.sql"));
 await db.exec(local("../member-reward-read/reward-history.sql"));
 const addr=x=>"0x"+x.repeat(40);
 const [recipient,admin,payer,other]=["1","2","3","4"].map(addr);
 const hash=x=>"0x"+x.repeat(64),tx=hash("a"),blockHash=hash("b");
 const topic="0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
 const raw=parseAmount("2.000000000000000001");
 const word=x=>x.slice(2).padStart(64,"0"), w=BigInt(raw).toString(16).padStart(64,"0");
 await db.query("insert into registrations(wallet_address,chain_id,status) values($1,56,'approved'),($2,56,'approved')",[recipient,other]);
 await db.query("insert into admin_wallets values($1,'super_admin',true)",[admin]);
 let seq=0;
 const nonce=()=>String(++seq).padStart(32,"0");
 const intent=async(actor,action,id,source=null,amount=null,block=null,hash=null)=>(await db.query(
   "select public.admin_referral_reward_intent($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()) as data",[actor,action,id,source,amount,block,hash,nonce()]
 )).rows[0].data;
 async function invite(wallet){
  const invite=(await db.query("insert into registration_invites default values returning id")).rows[0].id;
  await db.query("insert into siduo_member_internal.referral_issues select $1,id from registrations where wallet_address=$2",[invite,recipient]);
  return (await db.query("insert into registrations(wallet_address,chain_id,status,invite_id) values($1,56,'approved',$2) returning id",[wallet,invite])).rows[0].id;
 }
 const first=await invite(addr("5")),second=await invite(addr("6")),unreserved=await invite(addr("7"));
 const actor=admin;
 for(const id of [first,second]){
  const draft=await intent(actor,"reserve",id,payer,raw,"100");
  assert.equal(draft.recipient,recipient);assert.equal(draft.funding,payer);assert.equal(draft.status,"prepared");
 }
 await assert.rejects(intent(actor,"reserve",first,payer,raw,"100"),/REWARD_ALREADY_RESERVED/);
 await assert.rejects(intent(other,"view",first),/ADMIN_REQUIRED/);
 const feed=async w=>(await db.query("select public.member_own_referral_rewards($1) as data",[w])).rows[0].data;
 assert.equal((await feed(recipient)).filter(x=>x.status==="prepared").length,2);
 assert.deepEqual(await feed(other),[]);
 const baseTx={hash:tx,from:payer,to:SO,value:"0x0",input:"0xa9059cbb"+word(recipient)+w,blockHash,blockNumber:"0x6e"};
 const baseReceipt={transactionHash:tx,from:payer,to:SO,status:"0x1",blockHash,blockNumber:"0x6e",logs:[{removed:false,address:SO,transactionHash:tx,blockHash,topics:[topic,"0x"+word(payer),"0x"+word(recipient)],data:"0x"+w}]};
 let writes=0;
 function make(patch={}){
  return {
   loadIntent:id=>intent(actor,"view",id),
   recordVerified:({inviteeId,txHash,block})=>{writes++;return intent(actor,"confirm_verified_receipt",inviteeId,null,null,block,txHash);},
   readRpc:async(method,params)=>{
    if(method==="eth_chainId")return patch.chain??"0x38";
    if(method==="eth_getTransactionByHash"){assert.deepEqual(params,[tx]);return Object.hasOwn(patch,"transaction")?patch.transaction:baseTx;}
    if(method==="eth_getTransactionReceipt"){assert.deepEqual(params,[tx]);return {...baseReceipt,...patch.receipt};}
    if(method==="eth_getBlockByNumber"&&params[0]==="finalized")return Object.hasOwn(patch,"finalized")?patch.finalized:{number:"0x70",hash:hash("f")};
    if(method==="eth_getBlockByNumber"&&params[0]==="0x6e")return {number:"0x6e",hash:patch.canonical??blockHash};
    throw Error("Unexpected RPC method");
   }
  };
 }
 const run=(id,patch)=>verifyAndRecordReferralReceipt({inviteeId:id,txHash:tx},make(patch));
 assert.deepEqual(await run(unreserved),{state:"not_prepared"});
 for(const p of [
   {chain:"0x1"},{finalized:null},{finalized:{number:"0x6d",hash:hash("f")}},{transaction:null},{canonical:hash("c")},
   {transaction:{...baseTx,input:"0xa9059cbb"+word(other)+w}},{transaction:{...baseTx,input:"0xa9059cbb"+word(recipient)+(BigInt(raw)+1n).toString(16).padStart(64,"0")}},
   {transaction:{...baseTx,from:other}},{transaction:{...baseTx,to:other}},
   {receipt:{status:"0x0"}},{receipt:{logs:[{...baseReceipt.logs[0],removed:true}]}},{receipt:{logs:[...baseReceipt.logs,...baseReceipt.logs]}}
 ])assert.deepEqual(await run(first,p),{state:"not_verified"});
 assert.equal(writes,0);assert.equal((await feed(recipient)).filter(x=>x.status==="confirmed").length,0);

 const concurrent=await Promise.all([run(first),run(first)]);
 assert.deepEqual(concurrent.map(x=>x.state).sort(),["already_recorded","recorded"]);
 assert.deepEqual(await run(first),{state:"already_recorded"});
 assert.deepEqual(await run(second),{state:"receipt_conflict"});
 assert.deepEqual(await verifyAndRecordReferralReceipt({inviteeId:first,txHash:hash("c")},make()),{state:"another_receipt_recorded"});
 const visible=await feed(recipient);
 assert.equal(visible.filter(x=>x.status==="confirmed").length,1);
 assert.equal(visible.find(x=>x.status==="confirmed").amount_raw,raw);
 assert.equal(visible.find(x=>x.status==="confirmed").tx_hash,tx);
 assert.equal(visible.filter(x=>x.status==="prepared").length,1);
 const audit=await db.query("select count(*)::int n from admin_audit_log where action='referral_reward_confirm_verified_receipt'");
 assert.equal(audit.rows[0].n,1);
 console.log("PASS: prepared intent → finalized canonical SO receipt → one audit entry → one confirmed member record; wrong receipt, race and reuse rejected.");
}finally{await db.close();}
