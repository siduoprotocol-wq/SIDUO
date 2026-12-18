# Incoming SO receipt candidate

This is read-only receipt verification, not a transfer UI, payment rail, live API, or activation. No wallet address is configured by default. This is separate from listing or store eligibility and does not change those rules, issue rewards or buy tokens.

A future preview uses an explicitly approved collection address stored server-side. The sender is derived from the signed-in member session, never from a self-declared form value. The member sees the official SO token, BNB Smart Chain, recipient and amount before deciding whether to initiate and confirm in their own wallet. No allowance, private key or server-side signing. Only show a confirmed record after checking the official token, both addresses, a successful receipt and a canonical finalized block. A missing or ambiguous receipt remains uncredited.

The future admin ledger should store read-only verified transaction facts and enforce uniqueness on chain ID, transaction hash and log index. Only an authorized administrator may see the full ledger; members may see their own. Outgoing referral rewards use a separate ledger. Run `node supabase/releases/incoming-so/receipt.test.mjs` for the synthetic cases. No production changes.
