# Incoming SO receipt ledger candidate

This is an unshipped SQL ledger and an isolated test. It does not issue payment instructions, expose a browser API, initiate wallet transactions, or collect funds. Apply after destination.sql only as part of an approved rollout.

The eventual server adapter must resolve a separately stored payment instruction belonging to the authenticated member, including its issue time, expected sender, recipient and destination revision. Verify the exact official SO contract and successful canonical finalized transfer on BNB Smart Chain with the trusted RPC; do not call the writer for missing or unresolved evidence. The member may submit a transaction hash, never the receipt facts, actor, or destination revision. Compare transaction time with instruction issue time. The ledger enforces a matching historical recipient revision and rejects conflicting reuse of the same chain/transaction/log. Retrying identical evidence is a no-op. Destination changes and pauses do not rewrite or delete prior receipts.

Only the trusted service may invoke the writer or the recent-confirmed-receipts RPC; the latter checks the active shop administrator role. The adapter must derive the actor from the signed session. The browser has no direct table or function privileges. Return amounts as integer strings and format with 18 decimal places without converting to floating point. A pending receipt is not an entry in the confirmed ledger. Keep this separate from product eligibility and outgoing rewards.

Run `node supabase/releases/incoming-so/receipt-ledger.test.mjs` with `@electric-sql/pglite@0.6.3` installed. The test combines the actual verifier, synthetic RPC receipts, and a local fresh database; no provider calls or wallet transactions.
