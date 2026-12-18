# Fulfillment UI rehearsal

Three role-specific UI views over the previously tested isolated order/fulfillment model. One simulated order workflow through real headless Chromium and an isolated SQL engine; runs both accept and reject after-sales paths. These files are not part of the public site or staging deployment and do not contact a wallet, payments provider, carrier, or remote database.

With Node 24 on Linux x64, install `@electric-sql/pglite@0.6.3`, `playwright-core@1.66.1` and `@sparticuz/chromium@158.0.1`. Run `node supabase/releases/checkout-fulfillment-ui/ui.test.mjs`. The harness binds a synthetic session identity per intercepted page and sends only a lab action to the SQL fixture. The URL does not set identity. The app is intentionally disabled outside the reserved local fixture origin.

The next integration must bind real member/seller/neutral mediator sessions, stage only after explicit rollout approval, and keep provider payments, refunds and logistics disabled until separately approved and verified.
