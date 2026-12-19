const STAGE_URL="https://vzqrbdgdbqfhunuthmiz.supabase.co";
const STAGE_ORIGIN="https://staging.siduoprotocol.com";
const address=/^0x[0-9a-f]{40}$/;
const amount=/^(0|[1-9][0-9]{0,80})$/;
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const tx=/^0x[0-9a-f]{64}$/;
export function isStage(origin, endpoint) { return origin===STAGE_ORIGIN && endpoint===STAGE_URL; }
export async function rewardSnapshot(args) {
  if(args.origin!=="https://staging.siduoprotocol.com")return {status:403};
  return run(args);
}
export async function previewSnapshot(args) {
  if(args.origin!=="https://reward-payout-qa.siduo-staging.pages.dev")return {status:403};
  return run(args);
}
async function run({endpoint,mode,verifiedActor,recipient,rpc}) {
  if(endpoint!=="https://vzqrbdgdbqfhunuthmiz.supabase.co")return {status:403};
  if(typeof verifiedActor!=="string"||!address.test(verifiedActor))return {status:401};
  if(!["member","admin"].includes(mode))return {status:400};
  if(mode==="member"&&recipient!==undefined)return {status:400};
  if(mode==="admin"&&(typeof recipient!=="string"||!address.test(recipient)))return {status:400};
  try {
    const {data,error}=mode==="member"
      ? await rpc("siduo_stage_member_reward_snapshot",{p_member:verifiedActor})
      : await rpc("siduo_stage_admin_reward_snapshot",{p_admin:verifiedActor,p_member:recipient});
    if(error)return {status:["MEMBER_REQUIRED","ADMIN_REQUIRED"].includes(error.message)?403:503};
    if(!data||typeof data!=="object"||!["in_flight","threshold_unset","ready","accumulating"].includes(data.state)
      || ![data.pendingRaw,data.reservedRaw,data.paidRaw].every(v=>typeof v==="string"&&amount.test(v))
      || ![data.thresholdRaw,data.remainingRaw].every(v=>v===null||(typeof v==="string"&&amount.test(v)))
      || !Array.isArray(data.entries)||data.entries.length>50) return {status:503};
    const entries=[];
    for (const e of data.entries) {
      if(!e||!uuid.test(e.batchId)||typeof e.amountRaw!=="string"||!amount.test(e.amountRaw)
         || e.chain!==97 || !["paid","awaiting_receipt","reserved"].includes(e.status)
         || (e.status==="paid" ? typeof e.txHash!=="string"||!tx.test(e.txHash)||typeof e.paidAt!=="string"||!Number.isFinite(Date.parse(e.paidAt))
         : e.txHash!==null||e.paidAt!==null)) return {status:503};
      entries.push({batchId:e.batchId,amountRaw:e.amountRaw,status:e.status,chain:e.chain,txHash:e.txHash,paidAt:e.paidAt});
    }
    const {state,pendingRaw,reservedRaw,paidRaw,thresholdRaw,remainingRaw}=data;
    return {status:200,result:{state,pendingRaw,reservedRaw,paidRaw,thresholdRaw,remainingRaw,entries}};
  } catch { return {status:503}; }
}
