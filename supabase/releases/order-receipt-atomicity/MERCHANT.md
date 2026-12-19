# Isolated merchant checkout

From the repository root run

```sh
bash supabase/releases/order-receipt-atomicity/run-merchant.sh
```

Use Linux x64 as a non-root user with Node 24, npm registry access and Chromium at /usr/bin/chromium (or set CHROMIUM). The script installs pinned direct dependencies in a temporary directory and starts an empty PostgreSQL 17 instance on a private Unix socket. It removes the cluster on normal exit. No database URL, credentials or wallet required.

Playwright clicks Place test order on a loopback-only fixture form for each currency. POST /order accepts an order UUID for retries and a currency. The server supplies the single fixture buyer, seller, listing, advertised price, destination and versioned fixed seller fee. Reposting the same UUID returns the stored quote and current state. Amounts are integer token base units. The test changes the fee after placement, injects receipt mismatches and a ledger constraint failure, retries concurrently, and checks the persisted allocation. Two concurrent HTTP orders must both block before competing for one remaining unit. The winner then expires, restocks once and receives a late proof for manual review.

This slice layers merchant.sql on the existing reservation and late reconciliation routines in a fresh fixture database. A paid merchant order writes one allocation row containing both credits. An allocation error aborts receipt consumption and status change. The test harness simulates an independent finalized proof using the stored intent. Never accept this proof object from a buyer.

## Member mall test profile

The same command also runs mall.test.cjs. Chromium loads portal/shop/index.html, wallet-picker.js and shop.js from this checkout. Playwright substitutes reserved test hosts and a dummy publishable value in memory and intercepts every request. The original site, wallet provider and Supabase project receive no test traffic. The browser enters 会员商城, opens 在售商品 and selects USDT or USDC on the member product card. It checks the quoted total and simulated confirmation, duplicate confirmation, expired hold and changed listing. With the adapter omitted, login, catalog and the ordinary unpaid platform order button remain visible while simulation controls are absent and simulation requests are rejected.

The harness uses a fake wallet and signature recovery, a fixture member dashboard with the approved catalog projection, the real wallet-shop handler, and the real member session codec with an ephemeral secret. The handler verifies the session and refreshes membership and listing visibility for every simulation call. The adapter checks the listing timestamp against its server offer, reads only the actor's own hold, and synthesizes a finalized event. The test uses raw base units. No wallet transaction, settlement or refund occurs.

## Staging boundary

No deployment is configured. Only the test harness injects the adapter for https://mall.test and https://api.mall.test. Neither a request flag nor a production environment variable enables it. The existing target resolver accepts only the official host. A hosted test needs a separate isolated target and build, a restricted server-side fixture reader in place of the local database owner, and authenticated test membership and catalog data. The catalog currently provides id, title, description and updated_at. A durable seller, pricing, asset policy and inventory source with transactional version checks is still required. Expiry scheduling, recovery of pending quotes after reload, real chain verification and order attribution, settlement and refunds are outside this test. Do not deploy this harness or apply its SQL to a hosted database.
