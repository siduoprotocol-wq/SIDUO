// Pure payout policy candidate. The server supplies authorized, locked rows and a verified receipt.
// No RPC, signer, broadcast, or balance writes. Amounts are strings in token base units.
export function referralPayoutProgress(rows, thresholdRaw = null) {
  const threshold = thresholdRaw === null ? null : positive(thresholdRaw);
  const seen = new Set();
  let pending = 0n, reserved = 0n, paid = 0n, unpriced = 0;
  for (const r of rows) {
    if (typeof r.id !== "string" || !r.id || seen.has(r.id)) throw Error("REWARD_ROW");
    seen.add(r.id);
    if (r.status === "approved" && r.amountRaw === null) { unpriced++; continue; }
    const amount = positive(r.amountRaw);
    switch (r.status) {
      case "approved": pending += amount; break;
      case "reserved": reserved += amount; break;
      case "paid": paid += amount; break;
      default: throw Error("REWARD_STATE");
    }
  }
  const remaining = threshold === null ? null : threshold > pending ? threshold - pending : 0n;
  const state = reserved > 0n ? "awaiting_receipt" : threshold === null ? "threshold_unset" :
    remaining === 0n ? "ready" : "accumulating";
  return { pendingRaw: String(pending), reservedRaw: String(reserved), paidRaw: String(paid),
    thresholdRaw, remainingRaw: remaining === null ? null : String(remaining), state, unpriced };
}
function positive(s) {
  if (typeof s !== "string" || !/^[1-9][0-9]{0,77}$/.test(s)) throw Error("REWARD_AMOUNT");
  const n = BigInt(s);
  if (n >= (1n << 256n)) throw Error("REWARD_AMOUNT");
  return n;
}
export function selectReferralPayout(rows, thresholdRaw) {
  const p = referralPayoutProgress(rows, thresholdRaw);
  if (p.state !== "ready") throw Error("REWARD_" + p.state.toUpperCase());
  const rewardIds = rows.filter(r => r.status === "approved" && r.amountRaw !== null).map(r => r.id).sort();
  positive(p.pendingRaw);
  return { rewardIds, amountRaw: p.pendingRaw, thresholdRaw: p.thresholdRaw };
}
