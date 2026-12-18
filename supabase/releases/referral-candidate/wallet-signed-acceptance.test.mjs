import assert from "node:assert/strict";
import {readFileSync as file} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {stripTypeScriptTypes} from "node:module";
import {getAddress,recoverMessageAddress} from "viem";
import {generatePrivateKey,privateKeyToAccount} from "viem/accounts";
import {jwtVerify,SignJWT} from "jose";

const root=process.env.SIDUO_SOURCE_ROOT??new URL("../../..",import.meta.url).pathname;
const snapshot=process.env.SIDUO_EDGE_SNAPSHOT;
const path=(c,s)=>snapshot?resolve(snapshot,s):resolve(root,"supabase/releases",c);
const adminFile=path("super-admin-wallets/wallet-admin/handler.ts","wallet-admin/handler.ts");
const memberFile=path("member-workspace/wallet-member/handler.ts","wallet-member/handler.ts");
const sessionFile=path("admin-member-so/wallet-admin/review-session.mjs","wallet-admin/review-session.mjs");
const memberHelper=path("member-referral-session/_shared/member.ts","wallet-member/_shared/member.ts");
const {createReviewSessions}=await import(pathToFileURL(sessionFile).href);
const origin="https://staging.siduoprotocol.test",secondOrigin="https://other-stage.siduoprotocol.test",supabase="https://isolated-adapter.test";
const [a,m,other]=Array.from({length:3},()=>privateKeyToAccount(generatePrivateKey()));
const alice=a.address.toLowerCase(),member=m.address.toLowerCase(),different=other.address.toLowerCase();
const mockEnv={env:{get:k=>({SUPABASE_URL:supabase,SUPABASE_SERVICE_ROLE_KEY:"isolated-fixture",
 MEMBER_SESSION_SECRET:"01".repeat(32),SIDUO_MEMBER_ADMIN_SESSION_SECRET:"only-valid-in-local-rehearsal".repeat(2)})[k]}};
function load(path,name,deps){
 const js=stripTypeScriptTypes(file(path,"utf8").replace(/^import .*$/gm,"").replace(/^export /gm,""));
 return new Function(...Object.keys(deps),js+";return "+name)(...Object.values(deps));
}
const {loginMessage,memberSecret}=load(memberHelper,"({loginMessage,memberSecret})",{Deno:mockEnv,getAddress});
const nonce=()=>crypto.randomUUID().replaceAll("-","");
const fixtureChallenges=new Map(),seen=new Set();
const rewards=[{amount_raw:"1000000000000000001",status:"prepared",prepared_at:new Date().toISOString(),confirmed_at:null,tx_hash:null}];
let roleActive=true, reads=0,rewardCalls=0;
const db={
 from(table){let w,chain;return{select(){return this;},eq(k,v){if(k==="wallet_address")w=v;if(k==="chain_id")chain=v;return this;},async maybeSingle(){
  if(table==="wallet_challenges")return {data:fixtureChallenges.get(w)??null};
  assert.equal(table,"registrations");assert.equal(chain,56);
  return {data:w===member?{status:"approved",created_at:new Date().toISOString()}:null};
 }};},
 async rpc(name,p){
  if(name==="list_reviewed_members"){
   if(!roleActive||p.p_admin!==alice)return {error:{message:"ADMIN_REQUIRED"}};
   if(seen.has(p.p_nonce))return {error:{message:"REVIEW_CONFLICT"}};seen.add(p.p_nonce);reads++;
   return {data:[]};
  }
  if(name==="consume_wallet_challenge"){
   const c=fixtureChallenges.get(p.p_wallet);
   if(c?.nonce!==p.p_nonce)return {data:[]};
   fixtureChallenges.delete(p.p_wallet);return {data:[{valid:true,message:c.message}]};
  }
  if(name==="member_own_referral_rewards"){
   assert.equal(p.p_member,member);rewardCalls++;return {data:rewards};
  }
  throw Error("Unexpected database action");
 }
};
const common={Deno:mockEnv,createClient:()=>db,recoverMessageAddress,allowedOrigins:new Set([origin,secondOrigin]),
 headers:()=>({}),readInput:r=>r.json(),reply:(d,status)=>Response.json(d,{status}),readMemberSo:null};
const handleA=load(adminFile,"handleAdmin",{...common,createReviewSessions,
 isReceiptInput:v=>Boolean(v?.inviteeId&&v?.txHash),parseReceiptEndpoint:()=>{throw Error("Expected feature gate off");},
 runSignedRewardReceipt:()=>{throw Error("Reward verifier must not be reached");}});
const handleM=load(memberFile,"handleMember",{...common,jwtVerify,SignJWT,loginMessage,memberSecret});
const call=(h,body,site=origin)=>h(new Request(site,{method:"POST",headers:{Origin:site},body:JSON.stringify(body)}));
const adminPayload={admin:alice,action:"member_directory",id:null,applicant:null,nonce:nonce(),issued:new Date().toISOString(),start_session:true};
function signedAdminMessage(q,site){
 return ["SIDUO Member Review","Site: "+site,"Service: "+supabase,
 "Chain ID: 56","Admin: "+q.admin,"Action: "+q.action,"Application: -","Applicant: -",
 "Starts an SIDUO member-admin session for applications, member details and invites. Active use renews it; it expires after 30 minutes idle or 24 hours total.",
 "Nonce: "+q.nonce,"Issued At: "+q.issued,"Valid for 120 seconds. No token transfers or approvals."].join("\n");
}
const signA=account=>account.signMessage({message:signedAdminMessage(adminPayload,origin)});
assert.equal((await call(handleA,{...adminPayload,signature:await signA(other)})).status,401);
const login={...adminPayload,signature:await signA(a)};
assert.equal((await call(handleA,login,secondOrigin)).status,401);
const ar=await call(handleA,login);assert.equal(ar.status,200);
const aBody=await ar.json();assert.equal(aBody.receipt_verification,false);
assert.equal((await call(handleA,login)).status,409);
const aQuery={admin:alice,action:"member_directory",id:null,applicant:null,session:aBody.session.token,operation_nonce:nonce()};
assert.equal((await call(handleA,aQuery,secondOrigin)).status,401);
assert.equal((await call(handleA,{...aQuery,admin:different})).status,401);
const sig=aQuery.session;
assert.equal((await call(handleA,{...aQuery,session:sig.slice(0,-1)+(sig.endsWith("1")?"2":"1")})).status,401);
assert.equal((await call(handleA,aQuery)).status,200);
assert.equal(reads,2);
assert.equal((await call(handleA,{...aQuery,operation_nonce:nonce(),action:"reward_receipt_verify",reward_receipt:{inviteeId:crypto.randomUUID(),txHash:"0x"+"a".repeat(64)}})).status,503);
roleActive=false;assert.equal((await call(handleA,{...aQuery,operation_nonce:nonce()})).status,403);

const issuedNonce=nonce(),end=new Date(Date.now()+300000).toISOString(),msg=loginMessage(origin,member,issuedNonce,end);
fixtureChallenges.set(member,{nonce:issuedNonce,expires_at:end,message:msg});
const scoped=msg.replace("Sign in to SIDUO to view your registration status. No transfers or token approvals.","Sign in to SIDUO to view your status and create personal invitation links during this session. No transfers or token approvals.");
const ml={action:"login_with_referrals",wallet:member,chainId:56,nonce:issuedNonce};
for(const [sig,host] of [[await other.signMessage({message:scoped}),origin],[await m.signMessage({message:msg}),origin],[await m.signMessage({message:scoped}),secondOrigin]]){
 assert.equal((await call(handleM,{...ml,signature:sig},host)).status,401);
}
const request={...ml,signature:await m.signMessage({message:scoped})};
const auth=await call(handleM,request);assert.equal(auth.status,200);
const {session}=await auth.json();assert.equal((await call(handleM,request)).status,401);
const rq={action:"member_reward_history",session};
assert.equal((await call(handleM,rq,secondOrigin)).status,401);
assert.equal((await call(handleM,{...rq,wallet:different})).status,400);
assert.deepEqual(await (await call(handleM,rq)).json(),{rewards});assert.equal(rewardCalls,1);
console.log("PASS: genuine EIP-191 signatures with ephemeral wallets; actual HMAC/JWT, scoped origin and account, replay protection, read-only rewards, staging verification off");
