# SIDUO mall public simulation

This package is only a browser walkthrough. It derives the member entry button, catalog panel, card renderer, styles, quote and confirmation controls from portal/shop. A synthetic guest uses two virtual products. The in-memory adapter shows a simulated result and cannot establish a membership, receipt, ledger entry or settlement. Refresh clears all state. There is no wallet, backend, payment destination, authentication, persistence or shared reward asset.

## Preflight from the repository root

Linux, Python 3, Node 24, npm and Chromium are required. Set CHROMIUM if the binary is outside /usr/bin/chromium.

```bash
bash supabase/releases/order-receipt-atomicity/run-merchant.sh
d=$(mktemp -d)
python3 preview/mall/build.py "$d/mall"
npm install --prefix "$d" --ignore-scripts --no-audit --no-fund playwright-core@1.55.0
NODE_PATH="$d/node_modules" node preview/mall/verify.cjs "$d/mall"
sha256sum "$d/mall.zip"
```

The first test independently exercises the session-gated local PostgreSQL path and disabled mall. It is excluded from this package. The second test loads only the built assets through a local Pages ASSETS stub and the packaged worker. It covers mobile catalog entry, USDT and USDC, quoted totals, simulated confirmation, expiry, reset, a locked foreign-host browser fallback, worker host and method rejection and the network allowlist. It makes no requests to Pages.

## Release gates for the publisher

* Expected ZIP SHA-256 is `fe511a4e1ef7d867fdaeeb0c4081fce8298c93c25331d66da0e4d3026a269ae1`. Publish only the four files at the root of the generated mall directory or ZIP. Never publish the repository or the local test harness.
* Verify the Pages preview target is project siduo-staging, branch mall-checkout-qa, distinct from its production branch and reward alias. Ensure no inherited secrets, data bindings, redirects or analytics injection. Require Pages advanced mode with _worker.js executed and ASSETS scoped to this upload. A plain static host cannot enforce server-side host denial. Do not proceed if these conditions cannot be met.
* After upload, check HTTPS alias mall-checkout-qa.siduo-staging.pages.dev at / and its /shop.js and /shop.css. Expect 200, no-store, noindex and CSP blocking connections. The deployment hash hostname must return 404, as must /_worker.js and /api. Check that POST / returns 404. Verify both simulated currency paths on the alias, no wallet prompt and no other network requests. Roll back the preview if any check fails.
* The official mall remains disabled for simulation. The real member route, authenticated staging integration, chain proof, inventory source, settlement and refunds are separate work. No hosted SQL, service keys or existing member data are required for this preview.
