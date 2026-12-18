# SIDUO referral receipt release candidate

One review unit for reward-intent storage, member history, the signed hash-only receipt form, independent finalized-receipt checks and redacted audit visibility. Includes the member/admin workspace and announcement baseline. It does not expose an operation to create or send SO transfers, and the receipt form defaults to off. The pre-existing preparation policy helpers are not wired to a browser wallet. In particular, do not mistake the test configuration or a plausible transaction hash for proof of payout.

## Reproduce

On Linux with Node 24.24+, install `@electric-sql/pglite@0.6.3`, `playwright-core@1.66.1`, and `@sparticuz/chromium@158.0.1`; run `bash supabase/releases/referral-candidate/verify.sh`. These checks use a disposable database, mocked wallet/RPC in the browser, and no secrets, broadcast, deployment or hosted writes. A public BNB node was separately checked read-only for canonical finality; that did not test a real SO reward.

## Staging release order, after approval

1. Confirm the target is SIDUO-STAGING only. Snapshot both active Edge bundles and static assets for rollback. Check schema prerequisites with the supplied aggregate-only preflight. If the announcement and member workspace tables/functions already exist, do not rerun the old workspace migrations.
2. Apply the existing candidate `referral-reward-draft/reward-intents.sql` first, then `member-reward-read/reward-history.sql`, then the candidate `super-admin-wallets/console-read.sql` audit update. Confirm neither anon nor authenticated can call the service-only reward functions; confirm no real preparation or settlement records were created. Do not change wallet roles or the official site.
3. Build the admin Edge bundle with its existing stage shared/auth files plus the candidate handler, receipt route, proof verifier, and reward policy. Preserve the relative import tree or resolve it explicitly at packaging. Build the member Edge bundle with its existing stage shared/auth files plus candidate handler and SO balance reader. Keep the receipt flag off. Ensure both portals point only to SIDUO-STAGING, retain the existing staging multi-wallet picker and invite policy, and use immutable script filenames. Leave other staging paths, including marketplace, unchanged.
4. Verify normal staged registration and login, unapproved member denial, own-only history, and no candidate feature while its flag is off. Then test the receipt path only within separately authorized staging acceptance using synthetic records/receipts and rollback or a separate fixture database. Do not copy a historical public payout into any real member's history or move SO to test the feature. Use authorized test wallets for the actual sign-in check; the flow does not require changing admin roles.
5. If needed, turn off `SIDUO_REFERRAL_RECEIPT_ENABLED`, restore the prior Edge bundles and static assets, and leave restricted data intact. Never drop reward records or manipulate wallet roles as rollback. Production rollout and payment features require a separate decision.

## Genuine signature acceptance in isolation

With `viem@2.58.13` and `jose@6.1.0` installed, run `node supabase/releases/referral-candidate/wallet-signed-acceptance.test.mjs`. The fixture uses fresh in-memory EIP-191 wallets and actual signature recovery, admin HMAC and member JWT; only application data access is simulated. To repeat against exact staged handlers, `SIDUO_EDGE_SNAPSHOT` may point to a local import snapshot of the two non-secret deployed bundles. This does not validate the wallet extension's prompts, Turnstile, or a human's live sign-in. No deployed code, permissions, or balances are changed.
