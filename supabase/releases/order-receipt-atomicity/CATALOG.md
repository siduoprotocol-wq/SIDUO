# Member listing checkout candidate

Run only on an isolated Linux x64 host with Node 24, npm registry access and a non-root user. From the repository root run

```sh
bash supabase/releases/order-receipt-atomicity/run-merchant.sh catalog
```

This starts disposable PostgreSQL 17 on a private Unix socket, loads the fixtures, runs the catalog test and removes the cluster. No browser, chain RPC, wallet provider, real credentials or hosted SQL are involved. The existing merchant suite remains a separate default mode. These two profiles use different grants and must run on separate fresh databases.

## Schema sources

The test applies this repository's member-listings.sql, listing-so-gate.sql, listing-photos.sql and independent-stores.sql unchanged before the checkout extensions. It submits and approves a product with the actual member_listing_request routine and local gate values, checks its catalog entry before and after installation, and later withdraws and reapproves it. The existing review roles and listing rows receive no checkout migration writes.

The release tree does not include every prerequisite schema. To make the test reproducible from a shallow clone, catalog-test/registration.sql copies supabase/tests/fixture.sql at 612c9c2543ccafd4939b3974717649cb0c9541d1. It models only registration dependencies. catalog-test/shop.sql copies supabase/proposals/member-shop-core.sql lines 1–5 and 44–71 and member-shop-auth.sql lines 1–7 at 5333e92536779af907011a741b9eda534d3d1ddd. The test uses those original membership and admin checks. No deployed schema, identity or balance was inspected.

## Server contract

catalog-service.mjs accepts a private PostgreSQL client and the shop's member session verifier. It verifies the token on each operation, supplies the actor separately, rejects unknown fields and uses positional SQL parameters. The test issues ephemeral local member sessions. No public route or user-facing switch is installed.

* A seller calls configure with listing, approved revision, expected policy UUID (null on first setup), usdt and usdc prices as integer base-unit strings or null, and a signed stock delta. A zero delta preserves available stock. Stock excludes outstanding holds. Only the listing owner can edit or retrieve the current policy with my_policy. A new listing revision requires explicit reconfirmation.
* The platform alone provisions siduo_catalog_checkout.assets. Each initially disabled currency row specifies network, unique token on that network, destination and fixed seller fee in base units. Each write rotates its UUID, also used as the fee version. No default route or price is installed.
* siduo_catalog_checkout.policies links the listing, owner and reviewed revision to one currency price pair and one shared inventory_fixture row. Seller updates rotate the policy UUID. The visible view matches the current 50-item marketplace projection. Independent store pages are outside this scope.
* offer takes listing and currency. It returns the advertised total and two version tokens, or null. reserve takes only listing, currency, policy and route tokens plus a buyer request UUID. It locks and rechecks eligibility, policy and asset, then reserves one unit through the existing conditional stock update. The client never selects the seller, price, fee, destination or chain. The legacy place_merchant entry point loses service-role execution in this profile.
* order_holds adds buyer_id, request_id, policy_version and listing_revision with a unique buyer/request pair. Existing columns freeze seller, buyer total, seller net, fee, fee version, token, chain, payer and destination. Repeating an identical request reads the original order even after terms change. A different payload under the same request fails. my_order returns a buyer-only projection. An expired hold needs the existing expiration job to release stock once.

## Rollout gates

Before any hosted use, reconcile the fixture prerequisites against an authorized schema export. Plan a migration for preexisting holds and inventory, including ID collisions, and separate the verified-receipt authority from the order service. Replace the old simulation adapter with a separately reviewed authenticated server integration, seller configuration and buyer screens. Provide operational asset configuration and audit, hold expiry scheduling, order recovery, rate limits and end-to-end staging tests. The two synthetic receipt checks exercise accounting only. Chain finality, settlement, refunds and fulfillment remain unverified. Do not install the fixture SQL on a hosted database.
