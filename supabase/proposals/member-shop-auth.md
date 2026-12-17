# Wallet authority for the member shop
This development branch integrates the portal, wallet selection, a dedicated
staging-only Edge endpoint and the private SQL foundation. Do not publish it
by merging the feature branch into the official website. The local demo and
its synthetic profile header must never be exposed on a remote domain.

Every action signs the exact wallet, site, backend origin, BNB Smart Chain ID,
operation, validated parameters, freshness time and a one-time nonce. The
gateway recovers the signer, and the database atomically consumes the nonce
and checks the current member/admin role before acting. Member order queries
derive identity from that signer only. Order/inventory request IDs additionally
make retries idempotent. The draft has no payment or SO action.

Before deploying to staging, apply the core, inventory-read and auth SQL in
that order inside one migration. Keep the private database schema off the
exposed schema list. Verify anonymous roles cannot call the wrapper and
verify the test origin only. Record and bound replay-record retention before
any wider deployment. Seed clearly marked test products only. Configure
public staging values in a reviewed page build; source defaults disabled.
Use a real approved staging member and an active staging admin, then verify a
new order reserves one item, another member cannot see that order, and an
admin cancellation returns stock once. Production requires a separate release.
