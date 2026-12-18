import {inspectIncomingSO} from "./receipt.mjs";

const stage="https://vzqrbdgdbqfhunuthmiz.supabase.co";
const wallet=/^0x[a-f0-9]{40}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const txHash=/^0x[a-f0-9]{64}$/;
const zero="0x"+"0".repeat(64);
const has=(s,p)=>typeof s==="string"&&p.test(s);
const fail=state=>({state});

// Service adapter candidate, not an HTTP handler, watcher, or wallet sender.
// Only the existing member session codec may be supplied (not the admin codec).
export function createMemberRecoveryPreview({supabaseUrl,enabled=false,memberSessions,rpc,readRpc}){
 const active=enabled===true && supabaseUrl===stage && !!memberSessions &&
   typeof rpc==="function" && typeof readRpc==="function";
 return async ({sessionToken,instructionId,hash}={})=>{
  if(!active)return fail("disabled");
  const id=instructionId;
  hash=typeof hash==="string"?hash.toLowerCase():null;
  if(!has(id,uuid)||!has(hash,txHash)||hash===zero)return fail("invalid");
  try{
   const session=await memberSessions.verify(sessionToken);
   if(!has(session?.actor,wallet))return fail("member_session_required");
   const actor=session.actor;
   const reported=await rpc("incoming_so_instruction_request",{p_actor:actor,p_op:"report",p_key:id,p_hash:hash});
   if(reported?.error){
    if(["MEMBER_REQUIRED","INCOMING_INSTRUCTION_NOT_FOUND"].includes(reported.error.message))return fail("not_found");
    if(reported.error.message==="INCOMING_REPORT_LIMIT")return fail("report_limit");
    return fail("unavailable");
   }
   const i=reported?.data;
   const issuedMs=typeof i?.issued_at==="string"?Date.parse(i.issued_at):NaN;
   if(i?.id!==id||i.sender!==actor||!has(i.recipient,wallet)||
       !Number.isSafeInteger(i.destination_revision)||i.destination_revision<1||!Number.isFinite(issuedMs)||
       !Array.isArray(i.reports)||!i.reports.some(r=>r?.hash===hash))return fail("unavailable");
   const proof=await inspectIncomingSO({memberWallet:actor,recipient:i.recipient,txHash:hash},readRpc);
   if(proof.state!=="verified")return fail(proof.state);
   if(BigInt(proof.blockTimestamp)<BigInt(Math.floor(issuedMs/1000)))return fail("not_matched");
   const sec=Number(proof.blockTimestamp);
   if(!Number.isSafeInteger(sec)||sec<1||sec>8_640_000_000_000)return fail("unavailable");
   const saved=await rpc("incoming_so_record_verified",{p_hash:proof.txHash,p_log:proof.logIndex,p_token:proof.token,
     p_sender:actor,p_recipient:i.recipient,p_revision:i.destination_revision,p_amount:proof.amountRaw,
     p_block:proof.blockNumber,p_block_hash:proof.blockHash,p_time:new Date(sec*1000).toISOString()});
   if(saved?.error?.message==="INCOMING_RECEIPT_CONFLICT")return fail("receipt_conflict");
   if(saved?.error||!["recorded","already_recorded"].includes(saved?.data))return fail("unavailable");
   return {state:"confirmed",txHash:proof.txHash,recipient:i.recipient,amountRaw:proof.amountRaw};
  }catch{return fail("unavailable");}
 };
}
