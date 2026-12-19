# Reward QA · chain 97 only

From this directory on Node 24 and Deno 2 run

```sh
npm ci
npm test
deno run --check --no-config --no-lock smoke.ts
```

Tests rebuild the artifacts. For a build alone use `npm ci && npm run build`. There is no deployment step. Never upload the whole dist directory.

- Pages gets **only dist/pages/** with index.html, client.js and _headers. No Worker, environment variables or secrets. Use the root path on https://reward-payout-qa.siduo-staging.pages.dev only. Login starts disabled until the exact host passes the server readiness check. This checks configuration only.
- The Supabase deploy_edge_function connector input is **dist/connector.json**. It embeds only dist/edge/index.ts (entrypoint_path index.ts) and dist/edge/handler.js (ESM with viem bundled). No import map, npm download or repository imports at runtime. Target project vzqrbdgdbqfhunuthmiz, new function reward-payout-qa only. Inspect the payload before use. Deployment requires separate authorization.
- The public base is https://vzqrbdgdbqfhunuthmiz.supabase.co/functions/v1/reward-payout-qa. The handler also accepts the gateway path beginning /reward-payout-qa. OPTIONS allows POST with content-type and authorization only from the exact preview origin. POST /status returns no data. POST /challenge and /login require an exact role and allowlisted wallet. POST /reward takes JSON with action and optional input plus Authorization Bearer followed by the opaque session. No cookies or API key from Pages.
- Set verify_jwt=false for this function alone. The [gateway JWT check](https://supabase.com/docs/guides/functions/auth) would run before the login challenge and reject the custom non-JWT bearer. There is no Supabase Auth session. The function verifies the signed two-minute origin, role, purpose, wallet and chain 97 challenge with viem. SQL atomically consumes it and stores only a SHA-256 session digest for ten minutes. Each protected request validates expiry, scope and current actor allowlist before the service RPC checks database eligibility. Origin alone cannot grant access.

The jsdom test exercises the built static UI with PGlite, simulated gateway routing, PostgREST, wallet recovery and chain responses. It also checks invalid signatures against the actual viem bundle. Mock recovery exists only in a separate in-memory test build. The Deno smoke test intercepts serve and environment access in its test process. Neither test contacts a deployed gateway, verifies wallet prompts or checks balances.

## Operator checklist for a separately approved test

1. Confirm no shared Pages secrets or Worker routes. Rate limit challenge/login and suppress request/response body and authorization logging. Keep QA_ENABLED and QA_WRITES unset initially. Use only the dedicated test project for all backend settings.
2. Verify Supabase runtime SUPABASE_URL equals https://vzqrbdgdbqfhunuthmiz.supabase.co and SUPABASE_SERVICE_ROLE_KEY is available server-side. Confirm existing pilot, settlement and handoff SQL. Review and apply only auth.sql there once. Check browser roles cannot call it. Keep QA_ENABLED unset until ready to allow challenge and hashed session writes (120 s nonce, 600 s session). After configuring both actors set QA_ENABLED to enabled for login and snapshots. Token, batch, amount and RPC are optional for this phase. Leave QA_WRITES unset.
3. Independently confirm ownership and set lowercase QA_ADMIN (active test admin and payer) and QA_MEMBER (distinct approved test recipient). No defaults. The existing member SQL checks a legacy chain_id=56 registration record for eligibility only. Verify eligibility in the test project without connecting to chain 56. Compare read-only views first.
4. **Fixture still required.** No exact test contract, actors or amount are supplied. Independently verify QA_TOKEN against the intended no-value test deployment on chain 97, including bytecode, decimals and Transfer behavior. Never use production SO. Verify payer balance ≥ QA_RAW (positive decimal integer in smallest units), sufficient test BNB for gas and the exact receiving wallet. QA_RPC must be a trusted HTTPS chain 97 endpoint supporting finalized blocks. Confirm eth_chainId returns 0x61.
5. With separate approval, restrict setup to one reviewed batch in a transaction. Verify empty credits/batches and no competing writers, review threshold and revision, use one synthetic credit equal to QA_RAW meeting threshold, then reserve with QA_BATCH (fresh lowercase UUID), QA_MEMBER, QA_ADMIN, QA_TOKEN, 97, current revision and fresh chain 97 block height via siduo_referral_batch.reserve. Roll back on any mismatch. There is no browser reservation, threshold edit or seed endpoint.
6. Only after review set QA_WRITES to enabled. Check the reserved row and plan. Admin releases unsigned details once. The UI cannot send funds. If interrupted, refresh and reconcile wallet history before any further action. Never repeat a handoff or payment. For an independently authorized existing test transfer, enter its hash. Retry verification of that same hash after finality if pending. Confirm both roles display the identical paid hash and zero reserved amount. Disable QA_WRITES, then QA_ENABLED and remove isolated secrets after the exercise.
