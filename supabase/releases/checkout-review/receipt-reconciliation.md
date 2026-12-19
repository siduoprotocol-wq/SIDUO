# Checkout payment reconciliation: release gate

Scope: USDT/USDC candidate only. No wallet collection, custody, settlement, refund, user notification or production enablement is authorized by this note. Buyer pays the listed total; the stored platform fee is deducted from seller proceeds.

## Confirmed in source review

The current database function returns `manual_review` for a matching finalized receipt on a released or expired hold. It does not persist a manual-review entry. The current automatic acceptance record deduplicates an accepted receipt, but the payment fields do not include an order-specific payment reference. A unique receipt is not proof that its intended order was identified.

## Before enabling real payments

1. Require a trusted, order-specific payment reference before automated classification, or keep otherwise ambiguous receipts unassigned for manual reconciliation. Do not pick an order just because sender, recipient, token, amount and time fit. Do not increase the advertised price to encode a reference.
2. Persist verified receipts in one private ledger, uniquely keyed by chain, transaction hash and event index. For a late or ambiguous receipt, record a review reason and any verified order binding; preserve the original observed chain timestamp and the processing timestamp. Do not mark an expired order paid or reacquire released stock.
3. Use the same ledger identity for replays, accepted orders and manual exceptions. An identical retry must not create a second review case. Manual adjustments require authorized attribution and audit. No automatic refund, seller settlement or SO issuance.
4. Verify a matching receipt inside the accepted timing window; delayed confirmation after expiry; verification after inventory release; exact replay; unresolved attribution; and access from the wrong account. Run against distinct database connections, confirm both persisted state and inventory, and verify the operator can find unresolved payments after reloading.

Current release decision: keep real payment disabled. This review record is not an implementation or an acceptance result.
