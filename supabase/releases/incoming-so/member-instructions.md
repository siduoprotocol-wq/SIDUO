# Recoverable member SO instructions (unshipped)

Persist the sender and recipient/destination revision before presenting wallet instructions. A member can restore their recent instructions after closing the browser, and report a transaction hash to the original instruction even after rotation or suspension. Reporting is not crediting. If the instruction was never used, the member interface must refresh and obtain a new current instruction before offering a wallet prompt. The 10-minute candidate freshness window only limits new prompts; it does not revoke already-open wallet screens or prevent a member from sending directly on-chain.

The service-only SQL calls must derive the member wallet from an authenticated session. Use owner-checked resume with the stored instruction. At verification, use only a reported hash and compare the canonical finalized receipt to the stored sender, recipient, revision and issue time; deduplicate via the existing ledger. Keep a manual hash recovery path. No automatic discovery, transfer prompt, production API, or automatic ledger credit is provided by this change.

Run `node supabase/releases/incoming-so/member-instructions.test.mjs` with PGlite available to simulate rotation and pause between the original payment instruction and a later hash submission. All addresses, blocks, and receipts are synthetic.
