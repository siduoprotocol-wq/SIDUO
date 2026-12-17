# Draft: administrator self-service invitations

Do not deploy this draft directly. Register the SQL as a new migration through the Supabase CLI on an isolated branch, and reconcile the existing production bundle with the migration history before any production rollout. Rebuild the admin page with the precise target origin and public keys after verifying the Edge function. Do not merge staging or placeholder frontend configuration over the live site.

The administrator signs a dedicated issue action. The server creates a one-time invite with a 60-minute expiry, returns plaintext once, persists only a SHA-256 digest, and records the issuance without including the code. Each authorized wallet is limited to one issue per hour, independently of application approval. Database privileges are unchanged. No reward distribution, no new administrator enrollment, and no public sign-ups.

Before release, verify with a real administrator wallet in isolated staging, test cancellation and expiry, and confirm that signing an invite never invokes approval or token distribution. Validate the intended production admin roster and rate policy separately.

Local integration check (Node 24): `node --test tests/admin-invite.test.mjs`. This checks browser-to-handler behavior using a mocked wallet and RPC and does not use a hosted service or credentials.

The privileged implementation lives in `siduo_admin_internal`; only the service role can invoke the public wrapper. It does not grant the service role direct access to either admin table. Keep the internal schema out of PostgREST's exposed schema list.
