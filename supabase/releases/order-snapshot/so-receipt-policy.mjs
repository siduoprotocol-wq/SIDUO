// Candidate, no payment initiation. Order comes from locked server-side purchase record; proof comes only from the finalized-chain verifier. A positive result must be consumed atomically under the inventory/order lock with a globally unique chain ID + transaction hash + log index. Never use this result alone to mark paid.
export function classifyOrderSO(order, proof, now) {
  const token="0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f";
  const addr=x=>typeof x==="string"&&/^0x[0-9a-f]{40}$/i.test(x)&&!/^0x0{40}$/i.test(x);
  const raw=x=>typeof x==="string"&&/^[1-9]\d{0,77}$/.test(x);
  const seconds=x=>Number.isSafeInteger(x)&&x>0;
  if(order?.state!=="awaiting_payment"||order.currency!=="SO"||!addr(order.buyerWallet)||!addr(order.recipient)||order.buyerWallet.toLowerCase()===order.recipient.toLowerCase()||!raw(order.amountRaw)||!seconds(order.opensAt)||!seconds(order.expiresAt)||order.expiresAt<=order.opensAt||!seconds(now))return "order_unavailable";
  if(proof?.state!=="verified")return now>=order.expiresAt?"expired":"not_confirmed";
  if(proof.chainId!==56||proof.token?.toLowerCase()!==token||proof.from?.toLowerCase()!==order.buyerWallet.toLowerCase()||proof.to?.toLowerCase()!==order.recipient.toLowerCase()||proof.amountRaw!==order.amountRaw||typeof proof.txHash!=="string"||!/^0x[0-9a-f]{64}$/i.test(proof.txHash)||typeof proof.logIndex!=="string"||!/^(0|[1-9]\d{0,19})$/.test(proof.logIndex)||typeof proof.blockTimestamp!=="string"||!/^[1-9]\d{0,14}$/.test(proof.blockTimestamp))return "receipt_mismatch";
  const ts=Number(proof.blockTimestamp);
  if(ts<=order.opensAt||ts>now)return "receipt_mismatch";
  if(ts>=order.expiresAt||now>=order.expiresAt)return "manual_review";
  return "eligible_for_atomic_confirmation";
}
