# Admin-configured SO collection wallet

Only an existing authorized platform administrator can view or change the address through a service-only RPC. The future handler must authenticate the administrator before sending the server-resolved actor or a single-use nonce, and must require deliberate confirmation of the complete destination. Do not expose this RPC directly to clients or pass through an actor supplied by the browser. No new admin grants are introduced.

The singleton starts with no address, so the member send entry stays off. An administrator may set or replace one BNB Smart Chain collection wallet, or pause new payments by setting it to null. The backend checks the address and current revision and retains an append-only audit of changes. Normalized same-address saves do not create new revisions.

Each future payment instruction must persist its destination and policy revision when issued. Verify a submitted transaction against that stored destination, not the current configuration; already verified transactions are immutable. After rotation, use the new destination only for new instructions and keep verifying already issued ones. Do not treat this transfer as a store/listing fee, gate override, or entitlement.

Run `node supabase/releases/incoming-so/destination.test.mjs` with `@electric-sql/pglite@0.6.3` available. This is a migration candidate, not an enabled website or a transfer path.
