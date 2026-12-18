# Incoming SO: no-transfer preview acceptance

This pull request contains HTTP adapters and local fixtures, not a deployable Edge Function.
Nothing in this check writes to the formal site, opens collection, alters shop or
listing eligibility, or initiates a transfer. Do not use a real wallet, key,
destination or chain receipt for the first staging acceptance.

## Surface

* Member: `POST /functions/v1/wallet-shop-incoming-preview/member`, scoped shop member session.
  Operations are `recent`, `issue` (client-generated UUID as idempotency key), `resume`
  (issued instruction ID), and `report` (issued instruction ID and transaction hash).
* Administrator: `POST /functions/v1/wallet-shop-incoming-preview`, scoped shop administrator session.
  Read the receipt ledger with `incoming_admin_receipts`. Address configuration retains
  independent signed intent; a member session never grants configuration or ledger access.
* Both surfaces are off by default, project- and origin-pinned, and do not store
  session tokens in browser-visible receipts or log payloads.

## Acceptance, in order

1. Collection is initially paused. An authorized test administrator can set fixture wallet A.
2. Test member opens an instruction for A. Reload and resume it; the recipient must remain A.
3. Rotate to B, or pause; do not offer a new send for the old instruction. The member
   can still report a simulated transfer sent to A before the change.
4. Check that pending and wrong-recipient receipts do not appear in the administrator ledger.
   When proof for A is finalized, submit it twice. Exactly one row must appear.
5. Open both surfaces using the opposite scoped session. Access must be denied. Confirm
   production remains unchanged and that the storefront listing and store thresholds are unchanged.

The local acceptance suite uses in-process Request/Response, the real shop
session codec, a miniature PostgreSQL database and fake chain RPC responses.
Host wiring still needed before hosted staging acceptance: isolate fixture RPC
data, wire the tested adapters and UI, and configure shared abuse limits for
the test host. Do not point a preview at a live chain or enable formal collection
as part of this procedure.

## Local page walkthrough

In this directory, run `npm ci --ignore-scripts`, `npm test`, then
`npm run preview` and open the loopback URL printed in the terminal. The
member page only offers two fake receipts. The administrator page can choose
fixture address A, choose B, or pause creation of instructions. The address
change is signed with an ephemeral local test key, not a member's real wallet. Restarting the local preview
clears the isolated database. Never host this localhost fixture on staging
or production; it deliberately supplies synthetic scoped sessions.

For a repeatable page-to-API check, run
`node supabase/releases/incoming-so/local-preview.test.mjs`. It runs the page's
event handlers against the local HTTP server with a minimal DOM shim; it is
not a browser rendering or mobile-layout test.

The staging member client is `member-preview-client.mjs`: bind it to the
existing approved test member's in-memory shop session. Instantiate it only
on the exact staging origin and only when the feature flag is enabled. Its
two report choices accept only supplied synthetic fixtures; the HTTP adapter
also refuses reports unless its independent server-side fixture allowlist
accepts the hash. The API requires a shared admission limiter. Do not supply
a live-chain RPC provider to this preview. On wallet or session switch,
destroy the mounted view and clear the displayed receipt state.

The shared limiter candidate (`preview-admission.sql` and
`preview-admission.mjs`) is exercised by the local walkthrough. During staged
deployment apply it after the receipt/instruction schema, use the server-only
RPC adapter, and do not enable the preview before staging permission and
limit tests pass. There is one rolling state row per member and operation
group, plus one global row per group; only the current minute is counted.
No browser credentials have access to the state table or the limiter RPC.

## Staging storefront overlay

Run `python build-staging-shop-overlay.py <verified-staging-zip> <new-zip>`.
The builder refuses a different baseline and defaults to disabled. It
preserves the mobile-wallet test changes and every other staging route.
After staged endpoint deployment and verification, the **separately
authorized test publication** can use `--enable-fixtures` with the same
baseline. The shop shows the panel only after its existing scoped login,
tears it down on account/session changes, and uses fixed fixture values.
No transfer call or arbitrary destination input is present. Do not deploy
the local rehearsal server or point this overlay at a production database.

## Hosted preview candidate (staging only, no chain or payment calls)

The server entrypoint is `supabase/functions/wallet-shop-incoming-preview/index.ts`.
Keep the whole candidate checkout when bundling: the entrypoint imports the reviewed
release modules and the existing wallet-shop session codec. This is not the local
preview server; it cannot issue shop sessions. It never calls a live BNB endpoint.

Before any hosted change, confirm the staging project alone, its current frontend
baseline and rollback deployment, and the two pre-existing, distinct staging test
wallets (member and admin). Do not add administrator permissions or reuse a
production-only identity. Confirm the four staged SQL files have not been applied;
inspect their dependencies on the installed wallet-shop schema and validate them
in a transaction before committing them in staging. Apply order: `destination.sql`,
`receipt-ledger.sql`, `member-instructions.sql`, `preview-admission.sql`. Never
apply these fixture-only rollout steps to production.

For this new function alone, use `verify_jwt = false` in a staging deployment
workspace (the application requires the existing custom HMAC session, a verified
test-wallet allowlist, and database role checks). Do not change the gateway settings
of other functions. See [Supabase Function Configuration](https://supabase.com/docs/guides/functions/function-configuration).
The runtime is closed unless the exact staging Supabase URL is matched,
`SIDUO_SHOP_INCOMING_PREVIEW=fixture-only`, and
`SIDUO_SHOP_INCOMING_FIXTURE_MEMBER` and `SIDUO_SHOP_INCOMING_FIXTURE_ADMIN` are
set to the previously approved test wallets. Use the existing server-only shop
session secrets; do not add any private wallet key or change existing secrets.

Deploy initially disabled. Verify that anonymous requests and requests from the
formal site are rejected. Once authorized, enable only the staging endpoint and
staging frontend overlay. In the test portal: set dummy address A, issue one
fresh instruction with the test member, verify the wrong-address fixture yields no
entry, verify the matching fixture records exactly 2 simulated SO, retry the same
fixture for that instruction with no second row, confirm the admin ledger contains
exactly one fixture row, then pause and confirm that a new instruction cannot be
issued. This is a fixed one-receipt rehearsal; do not treat repeated fixtures on
different instructions as fresh transfers. The frontend must label all records
and actions as simulated.

Rollback: unset the staging enable switch first and verify both route scopes are
closed; restore the prior staging frontend deployment. Leave the isolated fixture
SQL/data in staging for diagnosis rather than dropping tables during rollback.
No production release, recipient configuration, actual receipt, signing of token
transfers, or change to product/store eligibility is part of this rehearsal.
