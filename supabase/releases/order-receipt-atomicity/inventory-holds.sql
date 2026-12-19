-- Isolated companion to atomic-receipt.sql; not a production migration.
create table siduo_checkout_receipts.inventory_fixture (
 listing_id uuid primary key,
 available integer not null check (available >= 0),
 sale_enabled boolean not null default true
);
alter table siduo_checkout_receipts.inventory_fixture enable row level security;
revoke all on siduo_checkout_receipts.inventory_fixture from public,anon,authenticated,service_role;
alter table siduo_checkout_receipts.order_holds
 add column listing_id uuid references siduo_checkout_receipts.inventory_fixture,
 add column units integer check (units > 0),
 add check ((listing_id is null) = (units is null));

-- Caller is the trusted order service. It must resolve quote and payer from
-- trusted catalog configuration and an authenticated buyer, not browser input.
create function siduo_checkout_receipts.reserve_fixture(
 p_id uuid,p_listing uuid,p_units integer,p_asset text,p_chain bigint,
 p_token text,p_payer text,p_recipient text,p_total text,p_fee text,p_hold_seconds integer
) returns text language plpgsql strict security definer set search_path=pg_catalog as $fn$
declare opened timestamptz;
begin
 if p_units not between 1 and 100 or p_hold_seconds not between 1 and 1800
  or p_total !~ '^[1-9][0-9]{0,77}$' or p_fee !~ '^(0|[1-9][0-9]{0,77})$'
 then return 'invalid_order'; end if;
 update siduo_checkout_receipts.inventory_fixture
 set available=available-p_units
 where listing_id=p_listing and sale_enabled and available>=p_units;
 if not found then return 'unavailable'; end if;
 opened:=clock_timestamp();
 insert into siduo_checkout_receipts.order_holds
 (id,listing_id,units,asset,chain_id,token,payer,recipient,buyer_total_raw,fee_raw,opened_at,expires_at)
 values(p_id,p_listing,p_units,p_asset,p_chain,p_token,p_payer,p_recipient,p_total::numeric,p_fee::numeric,
 opened,opened+make_interval(secs=>p_hold_seconds));
 return 'held';
end
$fn$;

-- Shares the hold row with receipt confirmation. Only the transition from held
-- to expired restores inventory. Repeating the job cannot restore it twice.
create function siduo_checkout_receipts.expire_fixture(p_id uuid)
 returns boolean language plpgsql strict security definer set search_path=pg_catalog as $fn$
declare listing uuid; qty integer;
begin
 update siduo_checkout_receipts.order_holds
 set state='expired'
 where id=p_id and state='held' and listing_id is not null and expires_at<=clock_timestamp()
 returning listing_id,units into listing,qty;
 if not found then return false; end if;
 update siduo_checkout_receipts.inventory_fixture set available=available+qty where listing_id=listing;
 return true;
end
$fn$;

revoke all on function siduo_checkout_receipts.reserve_fixture(uuid,uuid,integer,text,bigint,text,text,text,text,text,integer)
 from public,anon,authenticated,service_role;
grant execute on function siduo_checkout_receipts.reserve_fixture(uuid,uuid,integer,text,bigint,text,text,text,text,text,integer) to service_role;
revoke all on function siduo_checkout_receipts.expire_fixture(uuid) from public,anon,authenticated,service_role;
grant execute on function siduo_checkout_receipts.expire_fixture(uuid) to service_role;
