# Invite-only registration

Registration stays closed in source. Neither the test workflow nor a push to
`feature/member-registration-flow` deploys this project. Do not apply the test
fixtures to Supabase. They create test roles and a simplified challenge issuer.

## Automated checks

The registration workflow runs on changes to the member or registration pages,
functions, migrations or test files. See
[registration-test.yml](../.github/workflows/registration-test.yml) for the exact commands.

- An empty PostgreSQL 17 container receives the minimal pre-existing table and
  function signatures from `tests/fixture.sql`, then both migrations in timestamp
  order. Tests cover RLS and privileges, nonce reuse and expiry, invite validity,
  duplicate rollback and competing submissions from independent connections.
- Local PostgREST connects only to the temporary database. The Deno tests use
  ephemeral keys to sign the actual message, verify the recovered address and
  insert through the registration RPC. Only the hash of the trimmed invite is
  passed to PostgreSQL. The expected outcome is one pending registration.
- Chrome runs the checked-in closed pages and a separate in-memory enabled copy.
  Website and verification requests are intercepted. The enabled copy talks to
  the same local Edge handlers and PostgREST through the loopback test adapter.
  Test wallets sign locally. There is no transaction, token approval or payout.
- Turnstile responses, the wallet extension and the legacy challenge issuer
  are simulated. These tests do not verify an actual device, external captcha,
  the existing rate limiter, or a hosted Supabase deployment.

## Staging only

1. Use a separate, reviewed development project with the existing registration,
   challenge and rate-limit schema and real challenge RPCs already installed.
   The two migrations in this repository are incremental. Do not start a
   hosted project from the SQL fixtures.
2. Apply `202612120001_invite_only_registration.sql` followed by
   `202612130001_harden_wallet_rpc_search_path.sql` from `migrations/`.
   Check the restricted grants and RLS using the target roles.
3. Configure the staging site's exact HTTPS origin in the reviewed allowlist
   and Turnstile settings. Keep the service key and captcha secret server-side.
   Deploy **both** wallet functions with their handler files and shared module
   together. The signable message format is validated exactly, so request a
   fresh challenge after changing versions. Verify gateway and CORS handling
   for pre-login calls using a publishable key and no user session.
4. Only in a separate staging build, supply `endpoint`, `publishableKey` and
   `siteKey` in the configuration of `registration.js`. The checked-in null
   configuration disables account access, registration and the widget. Closing
   the page alone does not disable older deployments or backend endpoints.
5. Verify real Turnstile, the 30-second challenge rate limit and five-minute
   expiry, a browser wallet on chain 56, cancellation, duplicate submission
   and a single pending record. Check account and chain changes during signing.
   Confirm the member and registration URLs behave as intended on direct visits.

## Creating a test invitation

Generate 32 random bytes on a trusted offline machine, encode them as 64 hex
characters, and hash that exact text with SHA-256 (UTF-8, no trailing newline).
Keep the plaintext out of SQL history, logs, commits and screenshots. Use only
the resulting lowercase hexadecimal digest as a bound parameter in a private
administrative database session. Set a short expiry and a single use.

```sql
insert into public.registration_invites (code_hash, max_uses, expires_at)
values ($1, 1, now() + interval '1 hour');
```

Share the plaintext only with the intended tester. Approval and reward
distribution are separate operations and are outside this flow.
