# Invite-only registration setup

This branch adds an invitation-code gate. Do not deploy the migration or Edge Function to production until the registration flow has passed review and end-to-end tests.

## Create an invitation code

1. Generate a long, random code offline (at least 32 random bytes; do not commit or send the plaintext code to GitHub).
2. In the Supabase SQL editor, insert only its SHA-256 hash. The project has `pgcrypto` installed in the `extensions` schema:

```sql
insert into public.registration_invites (code_hash, max_uses, expires_at, created_by)
values (
  encode(extensions.digest(convert_to('PASTE_RANDOM_CODE_HERE', 'UTF8'), 'sha256'), 'hex'),
  1,
  now() + interval '30 days',
  'ADMIN_WALLET_ADDRESS'
);
```

3. Give the plaintext code privately to the intended invitee. The database stores only the hash.
4. Set `max_uses` to the intended number of registrations. Each successful registration consumes exactly one use.

## Registration behavior

- BNB Smart Chain (chain ID 56) only.
- Cloudflare Turnstile is checked before a wallet challenge is issued.
- The user signs a one-time, expiring wallet-ownership message.
- The Edge Function verifies the recovered address.
- A database RPC atomically validates/consumes the nonce and invitation code and creates a `pending` registration.
- No token transfer, approval, or automatic reward payout occurs.
- Registration remains invite-only; approval and reward distribution remain separate admin actions.

## Deployment order

1. Review and apply `supabase/migrations/202612120001_invite_only_registration.sql` to a Supabase development branch.
2. Deploy `supabase/functions/wallet-register/index.ts` to that development project with JWT verification disabled only because this endpoint performs wallet-signature verification itself and still enforces the allowed Origin.
3. Confirm the existing `wallet-challenge` function and Turnstile secret are configured for the same official hostname.
4. Run negative and positive end-to-end tests before any production deployment.
