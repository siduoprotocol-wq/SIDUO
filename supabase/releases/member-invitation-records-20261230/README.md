# 会员直接邀请记录（三项独立候选，未发布）

Base: formal main 192547d7b4f6ee2699244a45185b30d5581cecf2; production member JS matched this exact base. Formal wallet-member v48 currently authorizes the member's signed session, extracts wallet from token (not the request body), and then invokes the service_role-only public wrapper. Its handler is deliberately unchanged.

The current read-only query resolves only the wallet owner's direct personal invitation issuance records, up to the most recent 50. It returned only times and review states. The corrected candidate adds only a masked wallet (first 4 and last 4 hex digits) and displays precisely three fields: wallet address, registration timestamp (Beijing time), and review result. Indirect invites excluded. No reward tables joined or reward fields returned. No raw wallet, invite code, transaction hash, registration ID, review notes, or third-party personal details returned.

No login logic, scope, payment, rewards, permissions, or monetary operation changed. Internal read-only function keeps its existing signature/security definer fixed search path/ACLs, existing owner lookup and direct referral relation filter; public wrapper unchanged. Both ACLs checked in candidate, transaction rollback if unexpected.

Verification: synthetic PGlite PostgreSQL fixture (no reward tables exist at all) executes actual candidate and rollback, rejects anon/authenticated and invalid/unapproved wallets, proves own direct invite scope, second-level invite exclusion, 50-row order, and old JSON response compatibility. Actual frontend read flow in Node VM with synthetic DOM validates exact three-field display and guards. No real login/signature or payment attempted.

Test from repository root: install pinned test dependency @electric-sql/pglite@0.6.4 into an isolated temporary directory, then PGLITE_PATH=/path/to/node_modules/@electric-sql/pglite node tests/member-own-invitation-records-20261230.cjs.

Release requires explicit approval scoped to one read-only SQL function replacement and the two portal/member frontend files. Revalidate live v48 RPC schema/ACL before release; apply SQL candidate first (old UI ignores extra field), then publish only the two frontend files. An authenticated member acceptance with existing wallet is needed; no new order, transfer, signature other than ordinary login, or rewards. Roll back frontend first if needed, then rollback-read-own-invitations.sql (candidate UI also tolerates old read shape).
