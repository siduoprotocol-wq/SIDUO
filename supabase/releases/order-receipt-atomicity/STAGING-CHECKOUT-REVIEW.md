# Checkout payment review: staging acceptance only

2026-12-19 read-only baseline: the isolated database does not yet have the checkout receipt ledger or payment-review RPC. The deployed test wallet-admin version 17 handler byte content matches the reviewed source for the offline patch. There is one enabled ordinary administrator and no enabled super administrator on that test database. No role, deployment, amount, or balance was changed by this review.

## Release order

1. Confirm the consenting test wallet holder and exact temporary test-only role. Keep the ordinary-admin test case before elevation or use a distinct test identity. Never use or modify the formal administrator wallet. Do not promote an identity until the isolated acceptance window is ready; record and restore the prior role at its end.
2. Pin the exact staging project and current release assets, then recheck the database prestate and the Edge function source. Review the complete dependency list before asking to deploy. The SQL files in this review directory are isolated fixtures or candidates, not an approved hosted migration. Do not copy inventory fixtures to a hosted checkout. A separate approved isolated test migration must create only the tables and service-only review dependencies needed for staging.
3. Verify access denial for an unsigned request and an ordinary administrator, and verify role revocation on the next request. Confirm that the Edge handler exposes only the stage-pinned list action; it must not expose receipt writes, settlement, or refunds. Seed only labeled synthetic test receipts via the authorized fixture setup, never through a wallet or a chain transfer.
4. Verify a tested super admin signs once, then opens 商城管理 → 待复核款项. Confirm one synthetic late payment appears once, a confirmed record is excluded, details and pagination work, and logout removes records even if a response arrives late. Check that the existing rewards and member review views still work.
5. Restore the temporary test role and remove or isolate fixtures using the approved cleanup plan. Treat checkout inventory concurrency, real receipt attribution, settlements, and refunds as separate release gates. No real payment or formal deployment follows from this acceptance.

Stop if the deploy target cannot be verified as test-only or the approval control blocks the action. Do not route the action around a deployment restriction. The offline UI and test evidence remain available on this review branch.
