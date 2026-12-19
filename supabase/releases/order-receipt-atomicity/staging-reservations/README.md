# Staging reservation migration, closed at install

This release is a standalone storage layer for the existing catalog service. The only migration file is **install.sql**. Do not apply the earlier receipt, merchant, catalog-policy or inventory test scripts alongside it. There is no dependency on a receipt schema. Preflight refuses a collision with either legacy checkout table.

## Local regression

From the repository root on Linux x64 with Node 24, a non-root account and npm registry access run

```sh
bash supabase/releases/order-receipt-atomicity/run-merchant.sh staging-reservations
```

The runner uses an ephemeral PostgreSQL 17 cluster with no TCP listener. test.cjs loads the repository's membership prerequisites and listing releases, an existing approved listing and a separate platform stock sentinel. It tests a restricted principal failing preflight under RLS and a non-superuser migration owner with prerequisite visibility. Test-only role setup, local denomination rows and fixture data never appear in install.sql. The member-session verifier is stubbed locally. The test invokes the existing catalog-service.mjs adapter through independent database connections.

## Data boundary

* The private siduo_catalog_checkout schema contains control, assets, inventory, policies, order_holds and the visible catalog view. No existing listing, product stock, permission or review function is rewritten. There is no automatic stock import. Existing listings remain unpriced until explicitly configured.
* The singleton control starts disabled. Missing or disabled control blocks offers, seller edits and new holds. Reads and exact retries of existing requests remain available to authorized callers during closure. Inventory is shared across currencies. Each hold reserves one unit for 15 minutes. The unique buyer/request pair and request lock make a retry return the same order. Changing the listing, asset or version on reuse raises a conflict.
* The offer field named route is retained for compatibility with catalog-service.mjs. It is a UUID identifying the denomination and fee revision only. No chain, destination, token contract, proof or receipt exists. Amounts are integer base units. A hold freezes listing revision, seller, buyer, price, asset, policy and fee versions, fee and seller net. These figures are estimates only. The only states are held and expired. Never accept funds for these holds or promote them to paid orders.
* No runtime roles, grants, exposed RPCs, policies granting direct reads, jobs or enabled assets are installed. Tables have RLS. The owner-only security-definer functions use a fixed search path. The actor comes from a verified session at the trusted server boundary. Never pass a client-supplied actor to SQL.

## Release gates

1. Obtain separate authorization for a specific non-production target. Confirm its project identity and PostgreSQL 17 version independently. Take a restorable backup and rehearse on a sanitized clone. Record baseline listing IDs, revisions, statuses, existing stock balances, owner membership and review privileges. Avoid concurrent catalog changes during comparisons.
2. Run preflight.sql in a read-only transaction as the intended migration owner. Review the listing and registration types, uniqueness of wallet identity and the actual member_id(text,boolean) implementation, including status and chain semantics, row locking and return type. Check that the catalog still uses the same approved-owner ordering and limit of 50. Verify the schema will stay outside exposed API schemas. The owner must already have trusted access to precursor rows and REFERENCES privileges. Stop on any incompatibility. Do not relax RLS or change existing ownership to force deployment.
3. Apply install.sql once using a transaction-aware runner that stops on error. It contains its own BEGIN, timeouts, prerequisite checks, owner-only ACL audit, fresh-state assertions and COMMIT. On a timeout or failure roll back the failed transaction and inspect before retry. A second install intentionally fails. Run verify.sql separately while still closed, compare the recorded baseline and verify the unchanged member catalog and review path. Leave control disabled, assets empty and all runtime permissions absent.
4. Before a later activation, separately approve limited server identities, the session integration, seller stock reconciliation, fee and denomination review, rate limits, expiry scheduling and monitoring. The trusted catalog server needs only schema usage and execute on configure, my_policy, offer, reserve and my_order. A separate expiry worker needs only schema usage and execute on expire_due(integer), with short transactions and batches of 1–500. Neither receives table access, owner membership or receipt rights. Keep these identities separate from API roles. Do not reuse the generic service role. Authenticate and authorize every request before invoking the adapter.
5. Real payment support requires a later independently reviewed design with authoritative routing, immutable payment intents, isolated verifier authority, reconciliation, settlement and refunds. This release contains no payment capability.

## Rollback

For an unused install, disconnect any test consumers and run rollback-empty.sql as the same owner after confirming the project and backup. It checks the version marker, locks tables, refuses enabled or nonempty state and uses explicit drops without CASCADE. External dependencies abort the transaction. Compare baseline records and permissions again.

After any real configuration or holds exist, preserve the schema. Under separately approved change control, stop the caller, disable the singleton switch, allow in-flight transactions to finish and retain expiry access. Reconcile outstanding holds and stock before revoking remaining runtime access. Do not delete or recreate inventory, overwrite the existing shop or restore an old database over newer orders. Prepare a reviewed forward fix or an isolated recovery from backup.
