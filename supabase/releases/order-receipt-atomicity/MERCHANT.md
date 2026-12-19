# Isolated merchant checkout

From the repository root run

```sh
bash supabase/releases/order-receipt-atomicity/run-merchant.sh
```

Use Linux x64 as a non-root user with Node 24, npm registry access and Chromium at /usr/bin/chromium (or set CHROMIUM). The script installs pinned direct dependencies in a temporary directory and starts an empty PostgreSQL 17 instance on a private Unix socket. It removes the cluster on normal exit. No database URL, credentials or wallet required.

Playwright clicks Place test order on a loopback-only fixture form for each currency. POST /order accepts an order UUID for retries and a currency. The server supplies the single fixture buyer, seller, listing, advertised price, destination and versioned fixed seller fee. Reposting the same UUID returns the stored quote and current state. Amounts are integer token base units. The test changes the fee after placement, injects receipt mismatches and a ledger constraint failure, retries concurrently, and checks the persisted allocation. Two concurrent HTTP orders must both block before competing for one remaining unit. The winner then expires, restocks once and receives a late proof for manual review.

This slice layers merchant.sql on the existing reservation and late reconciliation routines in a fresh fixture database. A paid merchant order writes one allocation row containing both credits. An allocation error aborts receipt consumption and status change. The test harness simulates an independent finalized proof using the stored intent. Never accept this proof object from a buyer.

The member shop still places unpaid test orders. This fixture omits authentication, real catalog and policy lookup, chain verification and intent attribution, expiry scheduling, disbursements and refunds. Do not deploy it or apply its SQL to a hosted database.
