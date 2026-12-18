# Member listings and independent storefronts: pilot release

## Scope

Approved members can browse listings, and eligible sellers can open a storefront and submit photo-rich listings for moderation. The marketplace and independent storefront show approved items only. Existing platform test orders remain separate. This release does not add payment, shipping, custody, wallet approvals, or SO disbursement.

## Release gates

- On staging, complete the two-wallet check: an authorized administrator approves a staged listing with a photo; a different approved member opens the listing and loads the photo from both the member marketplace and the seller's storefront. Verify that closing/reopening the gallery does not navigate away. Dashboard counts alone do not verify the buyer UI.
- Before touching production, verify explicit production approval, the exact target project and domain, and a recent backup restored in an isolated environment. Snapshot the current Pages/Edge versions and verify the existing membership and platform test-order baseline.
- Apply the following in order against the existing shop schema: `member-listings.sql`, `listing-so-gate.sql`, `independent-stores.sql`, `listing-photos.sql`. Do not copy staging rows, wallets, role assignments, or settings. Verify each schema change before advancing.
- Deploy `wallet-shop` prior to the versioned shop assets. Before publishing the frontend, check matching production origin/project, session configuration and existing platform test-order behavior. Preserve the session credentials and administrator roster.
- Opening a store and listing products are separate gates. Both start unset. An authorized administrator sets the production values; the 100 SO staging fixture is not an approved production policy. Submission and approval read the seller wallet's canonical SO balance without transferring or locking SO. RPC failure prevents those operations; withdrawal and rejection do not need the RPC.
- Smoke-test both the signed-in buyer view and seller/admin actions with designated accounts. If the Edge or frontend smoke test fails, revert to the recorded prior frontend and Edge versions, and preserve the additive schema and its records. Do not drop or restore over production tables without a separate recovery decision.

See [independent storefronts](independent-stores.md) and [photo handling](listing-photos.md) for data and visibility rules.
