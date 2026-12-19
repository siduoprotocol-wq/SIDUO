// Server only: pass a trusted service-role RPC client, never expose it in a browser.
export function stageSettlementDb(rpc){
 async function run(name,args){
  const result=await rpc(name,args);
  if(!result)throw Error("REFERRAL_DB_UNAVAILABLE");
  if(result.error)throw Error(result.error.message);
  if(result.data===undefined)throw Error("REFERRAL_DB_UNAVAILABLE");
  return result.data;
 }
 return {
  loadForActiveAdmin:({actor,batchId})=>run("siduo_stage_referral_load_for_receipt",{p_actor:actor,p_batch:batchId}),
  recordForActiveAdmin:({actor,batchId,chain,token,payer,recipient,amountRaw,txHash,block})=>
   run("siduo_stage_referral_record_receipt",{
    p_actor:actor,p_batch:batchId,p_chain:chain,p_token:token,p_payer:payer,p_recipient:recipient,
    p_raw:amountRaw,p_tx:txHash,p_block:block
   })
 };
}
