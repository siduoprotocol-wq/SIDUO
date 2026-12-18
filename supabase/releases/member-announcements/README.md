# Member announcements rollout candidate

Extends admin workspace (#8) and member workspace (#9). Not a deployment.

- System announcements: enabled super admins only; sign in with the existing wallet session, then save/edit the draft, intentionally publish the saved revision, or archive. Publishing affects signed-in approved BNB members only, not the public homepage or external channels. Drafts and archived announcements are never in the member feed. Published text is immutable; archive and create a replacement to correct it.
- Audit records retain actor, timestamp, announcement ID and revision, not content or signatures. Public clients cannot call either SQL function directly. The existing admin audit view shows a redacted action/time/actor.
- Max 50 recent admin records, max 30 recent published member posts. No per-member read tracking or individual notifications in this release. No sample content, SO transfers, or automatic announcement.
- Isolated verification (Node 22.18+): install `@electric-sql/pglite@0.6.3` for the local PostgreSQL fixture, then run `node supabase/releases/member-announcements/test.mjs` and `node supabase/releases/member-announcements/edge-test.mjs`.
- Deploy to staging first: apply the admin/member workspace prerequisites plus announcements.sql; package the two Edge handlers using the matching baseline shared modules; build both portal pages for the staging origin. Verify signed super-admin draft, a separate signed approved member, publication visibility and archive. Do not grant a super-admin role just to test; coordinate with the role holder. Do not deploy to production before staged acceptance.
- Rollback: restore the previous portal assets and Edge bundles first. Keep the restricted table and audit records intact; do not drop stored announcements or audit history.

- Browser acceptance rehearsal (headless Linux Chromium with simulated wallets and all external traffic blocked): also install `playwright-core@1.66.1` and `@sparticuz/chromium@158.0.1`, then run `node supabase/releases/member-announcements/ui-rehearsal.mjs`. Covers 390px layout, four role/state combinations, draft invisibility, cancel and confirm publish, withdrawal, plain-text rendering and one sign-in per role. This does not replace real-wallet staging acceptance.
