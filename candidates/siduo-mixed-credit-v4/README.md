# SIDUO 平台补贴式消费额度抵扣 — closed candidate

Do not deploy or enable this branch. No production funding, configuration, transfers, wallet signatures, or live orders are included.

## Settlement contract
For a SO-listed product with original gross G, applied non-transferable credit C and wallet due W = G − C:
- 0 < C < G for mixed orders. Ordinary and full-credit orders retain their separate existing entry points.
- Platform fee F = floor(G × bps / 10000); wallet leg Fw = floor(W × bps / 10000); subsidy fee Fc = F − Fw.
- Seller receives W − Fw on verified ordinary wallet settlement, then C − Fc from the independent, funded reward reserve only after delivery and review. Seller receives G − F in total. Fee withheld from seller, never charged to buyer additionally.
- One stock hold, one order ID, one credit reservation. Display order total, credit applied, wallet payment, seller net, subsidy due, frozen fees, and separate receipt status to authorized actors. Buyer sees gross, discount and actual wallet due, no seller fee.
- Wallet refund returns actual W only after original verified refund proof; credit C becomes consumption credit again, not transferable SO. Do not restore paid/refunded inventory by default; unpaid verified expiry/cancel restores inventory and credit exactly once.
- If wallet leg has settled but subsidy is still due, show “待奖励补贴结算”, not “已结算”. Do not automatically cancel, refund or mark fully settled. Require actual subsidy receipt and exact job binding.

## Production integration gates (not implemented)
1. Reuse seller-approved listing, verified SO route, per-order cap, existing role/session checks, and current policy/stock revisions. Add explicit seller consent and revision for mixed checkout.
2. Keep the existing V3 normal quote/signature snapshot unchanged. Add a versioned mixed snapshot and quote encoder, bound via immutable snapshotHash to original unit price, quantity, full gross, credit and wallet gross, split fees, member/seller, seller consent, reward reserve revision and original terms. The wallet invoice has exact W, wallet fee Fw. Do NOT alter ordinary stock_hold.unitRaw or misrepresent the discounted wallet due as a product price. Validate matching registry and compiled vault on both independent finalized nodes for every receipt.
3. One atomic reservation transaction must share the existing credit policy lock with grant and full-credit reserve. Require current spend policy and reward reserve, compare cumulative full and mixed credit commitments together, verify seller/listing/currency/stock revisions, and lock the SAME physical inventory and normal mall control. Establish a single global lock order across ordinary checkout, full-credit checkout and mixed checkout before enabling. Use shared, atomic stock mutation token and one hold; do not call full-credit reserve_order (that would reserve full G and duplicate inventory).
4. Mixed reservation needs inclusion in the member's ordinary credit available calculation and reserve ceiling across both credit order types; no parallel debit ledger that can be double-spent. Combine strict per-order unique request, snapshot, wallet transaction hash, and reward job uniqueness with the existing global receipt registry. Avoid reading or changing historical orders.
5. Merchant subsidy must use the separate reward-pool funding receipts, not the existing 1000 SO recharge reserve. Extend the existing separately reviewed batch payout with mixed-order adapter and exact C − Fc; verify finalized wallet settlement and buyer satisfaction first. No payout if refund, dispute, pending/unknown receipt, missing consent, wrong reserve/revision, or cap. Fee portion Fc stays in reward reserve; credit gross C is conservatively reserved for accounting.
6. Server adapter, SQL and UI integration need isolated regression tests and real independent funding verification. Current model is a pure local simulation: the receipt verification dependency in tests is a stub, not a real chain verifier. Actual wallet signing and real payment verification are not tested by this branch.

Run `node --test accounting.test.mjs` with Node 24+.
