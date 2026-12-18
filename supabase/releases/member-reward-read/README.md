# Read-only member referral rewards

With the member workspace and announcements, the reward tab shows the signed-in approved member's last 50 invitation rewards, in BNB Smart Chain SO units. A prepared record is not spendable SO or proof of payment. Confirmed means the separate receipt verification flow recorded a finalized transfer. No payer or invitee metadata is shown. There is no transfer, balance update, automatic award, or reward-writing route in this change.

Requires the intent schema in PR #7. Do not deploy this candidate until the receipt verification workflow is reviewed and the approved test environment has its schema. Do not merge separately before its member workspace and announcements base. No production data is required for tests.

For the isolated test, install `@electric-sql/pglite@0.6.3` and run `node supabase/releases/member-reward-read/reward-history.test.mjs` in a checkout including the PR #7 schema. Tests use generated fixtures only.

For a mobile-width browser rehearsal on Linux, install `playwright-core@1.66.1` and `@sparticuz/chromium@158.0.1`, then run `node supabase/releases/member-reward-read/reward-browser.test.mjs`.
