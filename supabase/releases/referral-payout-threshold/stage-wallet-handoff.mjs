const addr=/^0x[0-9a-f]{40}$/, uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const validAddress=v=>typeof v==="string"&&addr.test(v)&&v!=="0x"+"0".repeat(40);
const validAmount=v=>typeof v==="string"&&/^[1-9][0-9]{0,77}$/.test(v)&&BigInt(v)<1n<<256n;
const so="0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f";
export async function prepareTestWalletHandoff(args) {
  if(args.origin!=="https://staging.siduoprotocol.com")return {status:403};
  return run(args);
}
export async function previewHandoff(args) {
  if(args.origin!=="https://reward-payout-qa.siduo-staging.pages.dev")return {status:403};
  return run(args);
}
async function run({endpoint,enabled,actor,preview,config,dbRpc}){
  if(endpoint!=="https://vzqrbdgdbqfhunuthmiz.supabase.co")return {status:403};
 if(!validAddress(actor))return {status:401};
 if(enabled!=="enabled"||config?.chain!==97||!validAddress(config.payer)||
   !validAddress(config.token)||config.token===so||!validAddress(config.recipient)||
   config.payer===config.recipient||!validAmount(config.amountRaw))return {status:503};
 if(!preview||Object.keys(preview).length!==3||typeof preview.batchId!=="string"||!uuid.test(preview.batchId)||
   preview.recipient!==config.recipient||preview.amountRaw!==config.amountRaw)return {status:400};
 const {batchId,recipient,amountRaw}=preview,{payer,token}=config;
 try{
  const {data,error}=await dbRpc("siduo_stage_referral_wallet_handoff",{
    p_actor:actor,p_batch:batchId,p_payer:payer,p_token:token,p_recipient:recipient,p_raw:amountRaw
  });
  if(error)return {status:({ADMIN_REQUIRED:403,REFERRAL_HANDOFF_MISMATCH:409,REFERRAL_HANDOFF_UNAVAILABLE:409})[error.message]??503};
  if(data?.id!==batchId||data.chain!==97||data.token!==token||data.payer!==payer||
     data.recipient!==recipient||data.amountRaw!==amountRaw||typeof data.dispatchedAt!=="string"||
     !Number.isFinite(Date.parse(data.dispatchedAt)))return {status:503};
  // No private keys on the server; return unsigned parameters for a deliberate wallet confirmation.
  return {status:200,chain:97,batchId,payer,token,recipient,amountRaw,
   transaction:{from:payer,to:token,value:"0x0",
    data:"0xa9059cbb"+recipient.slice(2).padStart(64,"0")+BigInt(amountRaw).toString(16).padStart(64,"0")}};
 }catch{return {status:503};}
}
