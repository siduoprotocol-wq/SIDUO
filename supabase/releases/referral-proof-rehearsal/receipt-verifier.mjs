// Backend-only workflow. The caller authenticates the admin before this function.
// Dependencies are trusted server adapters; no RPC result or nonce comes from the client.
import { checkFinalizedReceipt } from "../referral-reward-draft/reward-policy.mjs";

const txHashPattern=/^0x[a-f0-9]{64}$/;
const inviteePattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const quantity=/^0x(?:0|[1-9a-f][0-9a-f]{0,31})$/;
function matchesBlock(block,{blockNumber,blockHash}){
  return typeof blockHash==="string" && txHashPattern.test(blockHash.toLowerCase()) &&
    typeof block?.hash==="string" && block.hash.toLowerCase()===blockHash.toLowerCase() && block.number===blockNumber;
}

export async function verifyAndRecordReferralReceipt({inviteeId,txHash}, {loadIntent,recordVerified,readRpc}){
  if(typeof inviteeId!=="string"||!inviteePattern.test(inviteeId)||
     typeof txHash!=="string"||!txHashPattern.test(txHash))throw Error("RECEIPT_INPUT");
  const intent=await loadIntent(inviteeId);
  if(!intent||intent.inviteeId!==inviteeId)return {state:"not_prepared"};
  if(intent.status==="confirmed")return {state:intent.txHash===txHash?"already_recorded":"another_receipt_recorded"};
  if(intent.status!=="prepared"||intent.txHash!==null)throw Error("RECEIPT_INTENT_STATE");
  const [chainId,transaction,receipt,finalized]=await Promise.all([
    readRpc("eth_chainId",[]),
    readRpc("eth_getTransactionByHash",[txHash]),
    readRpc("eth_getTransactionReceipt",[txHash]),
    readRpc("eth_getBlockByNumber",["finalized",false])
  ]);
  if(!receipt||!transaction||!finalized||typeof finalized.number!=="string"||
     !quantity.test(finalized.number)||typeof finalized.hash!=="string"||!txHashPattern.test(finalized.hash.toLowerCase())){
    return {state:"not_verified"};
  }
  const verified=checkFinalizedReceipt(intent,{chainId,txHash,transaction,receipt,finalizedBlock:finalized.number});
  if(!verified)return {state:"not_verified"};
  const block=await readRpc("eth_getBlockByNumber",[receipt.blockNumber,false]);
  if(!matchesBlock(block,receipt))return {state:"not_verified"};

  // The recording adapter uses a fresh server nonce and a DB uniqueness lock, not
  // an in-memory flag. If another writer records first, never count it twice.
  try{
    const saved=await recordVerified({inviteeId,txHash:verified.txHash,block:verified.block});
    if(saved?.status!=="confirmed"||saved.inviteeId!==inviteeId||saved.txHash!==txHash)throw Error("RECEIPT_SAVE_UNCONFIRMED");
    return {state:"recorded"};
  }catch(error){
    if(!["REWARD_DUPLICATE","REWARD_ALREADY_RESERVED"].includes(error?.message))throw error;
    const latest=await loadIntent(inviteeId);
    return {state:latest?.status==="confirmed"&&latest.txHash===txHash?"already_recorded":"receipt_conflict"};
  }
}
