# Integrated SO preview acceptance

The member recovery adapter ties a member-session identity to a stored instruction, records the submitted hash as a report, checks read-only finalized chain evidence against its original destination and issue time, and writes one immutable ledger entry on confirmation. The unchanged admin preview API reads that same ledger. Pending evidence never appears in the confirmed admin list. The member can retry a pending hash. This is manual hash recovery, not automatic chain discovery.

This candidate has no HTTP entrypoint for member reports, no wallet transaction launcher, no permission changes and no production wiring. Before enabling a test endpoint, add per-member/RPC rate limits and require the existing, stage-scoped member session codec. Do not accept browser-supplied chain evidence, server-side RPC URLs or actors. Use only mocked transactions for staging acceptance unless separately authorized.

Run `node supabase/releases/incoming-so/member-recovery.test.mjs` with PGlite installed. The isolated fixture exercises authentic session tokens, the member adapter, mocked canonical/finalized RPC, SQL and the admin HTTP reader. It never calls a chain or wallet provider.
