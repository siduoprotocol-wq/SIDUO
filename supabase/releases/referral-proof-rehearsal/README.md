# Referral receipt verification rehearsal

Adds a server-side verifier candidate, not an HTTP endpoint, wallet integration, payment, or deployment. Use a trusted, configured BNB Smart Chain read adapter that supports finality; all receipt data must come from it. The caller must authenticate the admin before invoking this workflow and send only invitation/member ID and a transaction hash. To store a receipt the adapter must call the existing database function as the authenticated admin, use a fresh server nonce, and rely on the unique transaction hash and invitation keys. Never trust client-supplied amounts, addresses, block heights or chain receipts.

Every recording must pass exact SO contract, payer, receiver, value, amount, success, finality and canonical-block checks. A repeat of the same stored transaction is a no-op; a receipt assigned to another invitation must not be copied. Missing finality is not a reason to broadcast or retry payment.

Rehearse with `@electric-sql/pglite@0.6.3` and `node supabase/releases/referral-proof-rehearsal/receipt-flow.test.mjs` on a checkout that includes the #7 schema/policy and #11 member reward history. All wallet and chain values are synthetic. A production RPC adapter and signed admin flow are still required before real-wallet acceptance.
