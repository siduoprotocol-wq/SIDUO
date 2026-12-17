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
   Set a dedicated `MEMBER_SESSION_SECRET` on the server (32 random bytes
   encoded as 64 hex characters). Never reuse a database key or JWT secret.
   Deploy `wallet-challenge`, `wallet-register` and `wallet-member` with their
   handlers and shared modules together. The signable message format is validated exactly, so request a
   fresh challenge after changing versions. Verify gateway and CORS handling
   for pre-login calls using a publishable key and no user session.
4. Only in a separate staging build, supply `endpoint`, `publishableKey` and
   `siteKey` in the configuration of `registration.js` and `portal/member/member.js`.
   The checked-in null
   configuration disables account access, registration and the widget. Closing
   the page alone does not disable older deployments or backend endpoints.
5. Verify real Turnstile, the 30-second challenge rate limit and five-minute
   expiry, a browser wallet on chain 56, cancellation, duplicate submission
   and a single pending record. Check account and chain changes during signing.
   Confirm the member and registration URLs behave as intended on direct visits.

## Read-only member sign-in

The member page requests a separate `member-login` challenge. It shares the
existing per-wallet challenge slot and cooldown with registration. Requesting
a new challenge replaces the previous one. Verify that the hosted
`consume_wallet_challenge` RPC returns one row with `message` and `valid` and
consumes a matching nonce atomically. CI uses a test implementation.

Login accepts a signed chain 56 message and reads the signer's registration.
Only a registered wallet receives a five-minute read-only token. A pending
application gives access to its status, with no administrative or payment
rights. A refresh reads the latest status without extending the expiration.
The token is specific to this endpoint and origin. Do not log request bodies
or use this token as a Supabase credential. No client storage is used.
Logout and wallet changes clear the page's in-memory token. A copied token
remains valid until expiry or server secret rotation. Do not extend this
read-only mechanism to write actions.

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

## Before publishing the admin review page

Run [admin-review-readiness.sql](checks/admin-review-readiness.sql) with an
authorized connection to the intended project. Publish only if
`reviewer_ready` is true. A false result means there is no enabled reviewer or
an enabled reviewer's stored address is not in canonical lowercase form.
Check existing grants and correct data separately; this query changes nothing
and returns no addresses. The registration CI suite checks both outcomes using
a disposable database.
