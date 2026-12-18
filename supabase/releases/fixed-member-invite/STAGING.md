# Fixed member invitations: isolated staging release

Target only `staging.siduoprotocol.com` and Supabase staging project `vzqrbdgdbqfhunuthmiz`. No production writes or SO transactions.

## Verified baseline
- `wallet-register` v7 already hashes the link's invitation code and calls `complete_wallet_registration`. No register Edge deployment is needed.
- `wallet-member` v13 is active. Graft the fixed-link action only if the current handler still matches that baseline; preserve reference-price, balance, handoff, and reward actions.
- Registration RPC execution stays service-only. One current referral-approval trigger is enabled. Record the queue count before and after release; deploying should not create rewards.
- The local regression exercises one link reused by five wallets, independent pending applications and approved rewards, duplicate and self rejection, and unchanged legacy single-use invitations.

## Release and acceptance
1. Review and approve the staging migration. It only adds the link table and RPC and replaces the registration RPC while retaining the existing wallet challenge consumption and old single-use path. There is no backfill, schema drop, truncation, or change to token balances. The migration itself writes no registrations or invites.
2. Verify anonymous and member roles still cannot call either RPC directly. Preserve the register function and existing approval queue. Deploy the staged member handler while preserving its access settings.
3. Publish only the approved staging Pages project, without changing the formal site. If a newer staging build is live, rebuild the UI against that exact baseline rather than replacing unrelated assets.
4. With an approved test member, click “查看我的固定邀请链接” twice, including after signing in again. The links must match. Use the same link with two separate unsigned test applicant wallets, complete each wallet's own signature and submit, then approve once apiece. Verify two distinct pending rewards, both attributed to the original inviter, and zero SO transfers. Confirm a general invitation code is still single-use.

## Stop and restore
Before accepting new fixed links, a rollback is the prior stage UI/member handler and original registration RPC. After links have been shared, do not drop the fixed-link table or delete referral usage/reward records. Keep issued links and history intact. If necessary, temporarily disable only the fixed-link entry while keeping legacy invitations and member review operational. Verify the exact rollback scope before running it.
