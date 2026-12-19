-- Design branch only. This is NOT an applied migration and has no payment or token path.
-- All actor addresses must come from independently verified wallet signatures at the future Edge boundary.
create schema siduo_shop_private;
revoke all on schema siduo_shop_private from public,anon,authenticated;
grant usage on schema siduo_shop_private to service_role;
-- The actor must be verified server-side. These helpers never take a member ID
-- from a browser, and are not separately callable by API roles.
create function siduo_shop_private.member_id(wallet text, lock_row boolean default false)
returns uuid language plpgsql security invoker set search_path=pg_catalog as $$
declare mid uuid;
begin
 if wallet is null or wallet !~ '^0x[a-f0-9]{40}$' then raise exception 'MEMBER_REQUIRED'; end if;
 if lock_row then
   select id into mid from public.registrations
    where wallet_address=wallet and chain_id=56 and status in ('approved','paid') for update;
 else
   select id into mid from public.registrations
    where wallet_address=wallet and chain_id=56 and status in ('approved','paid');
 end if;
 if not found then raise exception 'MEMBER_REQUIRED'; end if;
 return mid;
end $$;
revoke all on function siduo_shop_private.member_id(text,boolean) from public,anon,authenticated,service_role;

create function siduo_shop_private.require_admin(wallet text)
returns void language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if wallet is null or wallet !~ '^0x[a-f0-9]{40}$' then raise exception 'ADMIN_REQUIRED'; end if;
 perform 1 from public.admin_wallets
    where wallet_address=wallet and role in ('admin','super_admin') and is_active for share;
 if not found then raise exception 'ADMIN_REQUIRED'; end if;
end $$;
revoke all on function siduo_shop_private.require_admin(text) from public,anon,authenticated,service_role;
-- Separate signed-account gateway for the shop draft. Apply in an isolated test project only.
create table siduo_shop_private.signed_requests(
  actor text not null, nonce text not null, created_at timestamptz not null default clock_timestamp(),
  primary key(actor,nonce)
);
alter table siduo_shop_private.signed_requests enable row level security;
revoke all on siduo_shop_private.signed_requests from public,anon,authenticated,service_role;
