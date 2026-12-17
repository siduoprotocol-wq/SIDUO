-- Read-only release preflight. Return counts only; never output wallet addresses.
-- Run with an authorized database connection before publishing the review page.
with reviewers as (
  select wallet_address
  from public.admin_wallets
  where is_active and role in ('admin', 'super_admin')
), counts as (
  select count(*) as enabled_reviewers,
         count(*) filter (
           where wallet_address is null or wallet_address !~ '^0x[a-f0-9]{40}$'
         ) as invalid_addresses
  from reviewers
)
select (enabled_reviewers > 0 and invalid_addresses = 0) as reviewer_ready,
       enabled_reviewers,
       invalid_addresses
from counts;
