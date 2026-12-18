import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {isReceiptInput,parseReceiptEndpoint,makeReadOnlyRewardRpc,runSignedRewardReceipt} from "../super-admin-wallets/wallet-admin/referral-receipt-route.mjs";
import {SO,prepareWalletTransaction} from "../referral-reward-draft/reward-policy.mjs";
const origin="https://staging.siduoprotocol.test", endpoint="https://chain.example.test/bnb",
 admin="0x"+"1".repeat(40),recipient="0x"+"2".repeat(40),funding="0x"+"3".repeat(40),
 inviteeId="67a0a76d-bd32-4c99-8ed3-511a0f07c555",txHash="0x"+"a".repeat(64),blockHash="0x"+"b".repeat(64);
let enabled=true,roleActive=true,chainAvailable=true,commits=0,chainCalls=0,sessionChecks=0;
let intent={inviteeId,recipient,funding,amountRaw:"101",afterBlock:"10",status:"prepared",txHash:null};
const payload=prepareWalletTransaction(intent,{activeAddress:funding,chainId:"0x38"});
const word=a=>"0x"+a.slice(2).padStart(64,"0");
const t={hash:txHash,from:funding,to:SO,value:"0x0",input:payload.data,blockHash,blockNumber:"0x10"};
const r={status:"0x1",transactionHash:txHash,from:funding,to:SO,blockHash,blockNumber:"0x10",
 logs:[{removed:false,address:SO,transactionHash:txHash,blockHash,
 topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",word(funding),word(recipient)],
 data:"0x"+101n.toString(16).padStart(64,"0")}]};
const nonces=new Set();
const db={rpc:async(name,args)=>{
 assert.equal(name,"admin_referral_reward_intent");assert.equal(args.p_admin,admin);assert.equal(args.p_invitee,inviteeId);
 assert.equal(args.p_payer,null);assert.equal(args.p_raw,null);
 if(!roleActive)return {error:{message:"ADMIN_REQUIRED"}};
 if(nonces.has(args.p_nonce))return {error:{message:"REVIEW_CONFLICT"}};
 nonces.add(args.p_nonce);
 if(args.p_action==="view")return {data:intent};
 assert.equal(args.p_action,"confirm_verified_receipt");
 assert.equal(args.p_tx,txHash);assert.equal(args.p_block,"16");
 commits++;
 intent={...intent,status:"confirmed",txHash};
 return {data:intent};
}};
async function fetcher(url,options){
 assert.equal(url,endpoint);assert.equal(options.redirect,"error");chainCalls++;
 if(!chainAvailable)throw Error();
 const {method,params,id}=JSON.parse(options.body);
 const result=method==="eth_chainId"?"0x38":method==="eth_getTransactionByHash"?t:method==="eth_getTransactionReceipt"?r:
 method==="eth_getBlockByNumber"&&params[0]==="finalized"?{number:"0x12",hash:"0x"+"c".repeat(64)}:
 method==="eth_getBlockByNumber"&&params[0]==="0x10"?{number:"0x10",hash:blockHash}:undefined;
 assert.notEqual(result,undefined);return Response.json({jsonrpc:"2.0",id,result});
}
const src=readFileSync(new URL("../super-admin-wallets/wallet-admin/handler.ts",import.meta.url),"utf8").replace(/^import .*$/gm,"").replace("export async function","async function");
const deps={Deno:{env:{get:k=>({SUPABASE_URL:"https://supabase.test",SUPABASE_SERVICE_ROLE_KEY:"test",SIDUO_REFERRAL_RECEIPT_ENABLED:String(enabled),SIDUO_REFERRAL_RECEIPT_RPC_URL:endpoint})[k]}},
 allowedOrigins:new Set([origin]),headers:()=>({}),readInput:r=>r.json(),reply:(v,status)=>Response.json(v,{status}),
 createClient:()=>db,recoverMessageAddress:()=>{throw Error("Receipt must not fall back to a signature-only action.");}, readMemberSo:null,isReceiptInput,parseReceiptEndpoint,
 runSignedRewardReceipt:(v,deps)=>runSignedRewardReceipt(v,{...deps,fetcher}),
 createReviewSessions:async()=>({verify:async token=>{sessionChecks++;return token==="wallet-signed-test-session"?{actor:admin}:null;},issue:async()=>({token:"wallet-signed-test-session"})})};
const handle=new Function(...Object.keys(deps),stripTypeScriptTypes(src)+";return handleAdmin;")(...Object.values(deps));
let serial=0;
const input=(extra={})=>({admin,action:"reward_receipt_verify",id:null,applicant:null,session:"wallet-signed-test-session",operation_nonce:String(++serial).padStart(32,"0"),reward_receipt:{inviteeId,txHash},...extra});
const req=(data,url=origin)=>handle(new Request(origin,{method:"POST",headers:{origin:url},body:JSON.stringify(data)}));
assert.equal((await req(input(),"https://other.example")).status,403);
assert.equal((await req(input({session:"wrong"}))).status,401);
assert.equal((await req(input({admin:recipient}))).status,401);
const unsigned=input({session:undefined,operation_nonce:undefined,nonce:"1".repeat(32),issued:new Date().toISOString(),signature:"0x"+"1".repeat(130)});
assert.equal((await req(unsigned)).status,401);
assert.equal((await req(input({reward_receipt:{inviteeId,txHash,rpcUrl:"http://example.test"}}))).status,400);
assert.equal((await req(input({p_raw:"101"}))).status,400);
enabled=false;assert.equal((await req(input())).status,503);enabled=true;
roleActive=false;assert.equal((await req(input())).status,403);roleActive=true;
assert.equal(chainCalls,0);assert.equal(commits,0);
chainAvailable=false;assert.equal((await req(input())).status,503);chainAvailable=true;
assert.equal(commits,0);
const replay=input();
assert.deepEqual((await (await req(replay)).json()).result,{state:"recorded"});
assert.equal((await req(replay)).status,409);
assert.deepEqual((await (await req(input())).json()).result,{state:"already_recorded"});
assert.equal(commits,1);assert.ok(sessionChecks>=7);
assert.equal(parseReceiptEndpoint("http://chain.example.test"),null);
assert.equal(parseReceiptEndpoint("https://name:secret@chain.example.test"),null);
const rpc=makeReadOnlyRewardRpc(endpoint,{fetcher});
await assert.rejects(rpc("eth_getBlockByNumber",["latest",true]),/RECEIPT_RPC_METHOD/);
await assert.rejects(rpc("eth_sendRawTransaction",["0x"]),/RECEIPT_RPC_METHOD/);
const malformed=makeReadOnlyRewardRpc(endpoint,{fetcher:async()=>Response.json({jsonrpc:"2.0",id:99,result:"0x38"})});
await assert.rejects(malformed("eth_chainId",[]),/RECEIPT_RPC_UNAVAILABLE/);
console.log("PASS: signed existing session only, admin role required, feature off by default, fixed read-only RPC, no write on outage, one confirmed record");
