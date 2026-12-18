// Candidate only. Order recipient and asset must come from the trusted stored snapshot; proof from independently verified finalized chain data. eligible_only must still consume the globally unique receipt key atomically with the reserved order. No transfer or settlement.
export function classifyStablecoinReceipt(order, proof, now) {
 const addr=x=>typeof x==="string"&&/^0x[0-9a-f]{40}$/i.test(x)&&!/^0x0{40}$/i.test(x);
 const raw=x=>typeof x==="string"&&/^(0|[1-9]\d{0,29})$/.test(x);
 const secs=x=>Number.isSafeInteger(x)&&x>0;
 if(order?.state!=="awaiting_payment"||!["USDT","USDC"].includes(order.currency)||order.feeBearer!=="seller"||!Number.isSafeInteger(order.chainId)||order.chainId<1||!addr(order.contract)||!addr(order.buyerWallet)||!addr(order.recipient)||order.buyerWallet.toLowerCase()===order.recipient.toLowerCase()||![order.buyerTotalMinor,order.subtotalMinor,order.sellerNetMinor,order.feeMinor].every(raw)||order.buyerTotalMinor!==order.subtotalMinor||order.sellerNetMinor==="0"||BigInt(order.sellerNetMinor)+BigInt(order.feeMinor)!==BigInt(order.buyerTotalMinor)||!secs(order.openedAt)||!secs(order.expiresAt)||order.openedAt>=order.expiresAt||!secs(now))return {state:"order_unavailable"};
 if(proof?.state!=="verified")return {state:now>=order.expiresAt?"expired":"not_confirmed"};
 const eq=(a,b)=>typeof a==="string"&&a.toLowerCase()===b.toLowerCase();
 if(proof.chainId!==order.chainId||!eq(proof.token,order.contract)||!eq(proof.from,order.buyerWallet)||!eq(proof.to,order.recipient)||proof.amountRaw!==order.buyerTotalMinor||typeof proof.txHash!=="string"||!/^0x[0-9a-f]{64}$/i.test(proof.txHash)||typeof proof.logIndex!=="string"||!/^(0|[1-9]\d{0,19})$/.test(proof.logIndex)||typeof proof.blockTimestamp!=="string"||!/^[1-9]\d{0,14}$/.test(proof.blockTimestamp))return {state:"receipt_mismatch"};
 const ts=Number(proof.blockTimestamp);
 if(ts<=order.openedAt||ts>now)return {state:"receipt_mismatch"};
 if(ts>=order.expiresAt||now>=order.expiresAt)return {state:"manual_review"};
 return {state:"eligible_only",receiptKey:[order.chainId,proof.txHash.toLowerCase(),proof.logIndex].join(":")};
}
