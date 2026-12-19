import {verifyStageBatchReceipt} from "./stage-batch-receipt.mjs";
const addr=/^0x[0-9a-f]{40}$/,uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,hash=/^0x[0-9a-f]{64}$/;
const is=(re,v)=>typeof v==="string"&&re.test(v);
const date=v=>typeof v==="string"&&Number.isFinite(Date.parse(v));
// Adapter dependencies must enforce active administrator access during the write transaction.
export async function settleStageReferral(args) {
  if(args.origin!=="https://staging.siduoprotocol.com")return {status:403};
  return run(args);
}
export async function previewSettlement(args) {
  if(args.origin!=="https://reward-payout-qa.siduo-staging.pages.dev")return {status:403};
  return run(args);
}
async function run({endpoint,verifiedActor,body,configuredTestToken,readRpc,db}){
  if(endpoint!=="https://vzqrbdgdbqfhunuthmiz.supabase.co")return {status:403};
 const fail=status=>({status});
 if(!is(addr,verifiedActor))return fail(401);
 if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length!==2||!is(uuid,body.batchId)||!is(hash,body.txHash))return fail(400);
 if(!is(addr,configuredTestToken)||/^0x0{40}$/.test(configuredTestToken)||configuredTestToken==="0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f")return fail(503);
 const {batchId,txHash}=body, args={actor:verifiedActor,batchId};
 const matched=b=>b?.id===batchId&&b.chain===97&&b.token===configuredTestToken;
 const paid=b=>matched(b)&&b.txHash===txHash&&date(b.paidAt);
 const success=state=>({status:200,state,batchId,txHash});
 try{
  const batch=await db.loadForActiveAdmin(args);
  if(!batch||batch.id!==batchId)return fail(404);
  if(!matched(batch))return fail(409);
  if(batch.paidAt!==null||batch.txHash!==null)return paid(batch)?success("already_recorded"):fail(409);
  const receipt=await verifyStageBatchReceipt({txHash,batch,configuredTestToken,readRpc});
  if(!receipt)return {status:202,state:"not_verified"};
  try{
   const saved=await db.recordForActiveAdmin({...args,...receipt});
   return paid(saved)?success("recorded"):fail(503);
  }catch(e){
   if(!["REFERRAL_RECEIPT_USED","REFERRAL_ALREADY_PAID"].includes(e?.message))throw e;
   return paid(await db.loadForActiveAdmin(args))?success("already_recorded"):fail(409);
  }
 }catch(e){return fail(["ADMIN_REQUIRED","REFERRAL_ADMIN_REQUIRED"].includes(e?.message)?403:503);}
}
