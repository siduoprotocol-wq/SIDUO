-- Isolated review layer after merchant.sql and the member listing release.
-- No public RPC. Only a trusted server can supply a verified actor.
begin;
create schema siduo_catalog_checkout;
revoke all on schema siduo_catalog_checkout from public,anon,authenticated,service_role;
grant usage on schema siduo_catalog_checkout to service_role;

create table siduo_catalog_checkout.assets (
 asset text primary key check(asset in ('USDT','USDC')),
 version uuid not null default gen_random_uuid(),
 enabled boolean not null default false,
 chain_id bigint not null check(chain_id>0),
 token text not null check(token ~ '^0x[0-9a-f]{40}$' and token !~ '^0x0+$'),
 destination text not null check(destination ~ '^0x[0-9a-f]{40}$' and destination !~ '^0x0+$'),
 fee_raw text not null check(fee_raw ~ '^(0|[1-9][0-9]{0,29})$'),
 unique(chain_id,token)
);
create function siduo_catalog_checkout.rotate_asset() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
 new.version:=gen_random_uuid();
 return new;
end $$;
create trigger rotate_asset before insert or update on siduo_catalog_checkout.assets
 for each row execute function siduo_catalog_checkout.rotate_asset();

-- One stock pool across currencies. A null price disables that currency.
create table siduo_catalog_checkout.policies (
 listing_id uuid primary key references siduo_shop_private.member_listings(id)
   references siduo_checkout_receipts.inventory_fixture(listing_id),
 seller_id uuid not null references public.registrations(id),
 listing_revision int not null check(listing_revision>0),
 version uuid not null default gen_random_uuid(),
 usdt_raw text check(usdt_raw ~ '^[1-9][0-9]{0,29}$'),
 usdc_raw text check(usdc_raw ~ '^[1-9][0-9]{0,29}$')
);
alter table siduo_catalog_checkout.assets enable row level security;
alter table siduo_catalog_checkout.policies enable row level security;
alter table siduo_checkout_receipts.order_holds
 add column buyer_id uuid references public.registrations(id),
 add column request_id uuid,
 add column policy_version uuid,
 add column listing_revision int,
 add unique(buyer_id,request_id);
-- Prevent bypass via the legacy parameterized fixture order API.
revoke execute on function siduo_checkout_receipts.place_merchant(uuid,uuid,uuid,text,bigint,text,text,text,text,text,text)
 from service_role;

create function siduo_catalog_checkout.configure(
 actor text, listing uuid, p_revision int, expected uuid, usdt text, usdc text, delta int
) returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare seller uuid; previous uuid; next_version uuid:=gen_random_uuid();
begin
 seller:=siduo_shop_private.member_id(actor,true);
 perform 1 from siduo_shop_private.member_listings l where l.id=listing and l.owner_id=seller
   and l.status='approved' and l.revision=p_revision for update;
 if not found then raise exception 'LISTING_CHANGED'; end if;
 if delta is null or delta not between -100000 and 100000 then raise exception 'INVALID_STOCK'; end if;
 select p.version into previous from siduo_catalog_checkout.policies p
   where p.listing_id=listing and p.seller_id=seller for update;
 if previous is distinct from expected then raise exception 'STALE_POLICY'; end if;
 if previous is null then
   insert into siduo_checkout_receipts.inventory_fixture(listing_id,available) values(listing,delta);
   insert into siduo_catalog_checkout.policies(listing_id,seller_id,listing_revision,version,usdt_raw,usdc_raw)
    values(listing,seller,p_revision,next_version,usdt,usdc);
 else
   update siduo_checkout_receipts.inventory_fixture set available=available+delta
    where listing_id=listing and available+delta>=0;
   if not found then raise exception 'INVALID_STOCK'; end if;
   update siduo_catalog_checkout.policies set listing_revision=p_revision,version=next_version,
     usdt_raw=usdt,usdc_raw=usdc where listing_id=listing;
 end if;
 return next_version;
end $$;

-- Recover the current edit token after a lost response, including after reapproval.
create function siduo_catalog_checkout.my_policy(actor text, listing uuid)
returns jsonb language sql strict security definer set search_path=pg_catalog as $$
 select jsonb_build_object('version',p.version,'revision',p.listing_revision,
   'usdt',p.usdt_raw,'usdc',p.usdc_raw,'available',i.available)
 from siduo_catalog_checkout.policies p join siduo_checkout_receipts.inventory_fixture i
   on i.listing_id=p.listing_id
 join siduo_shop_private.member_listings l on l.id=p.listing_id and l.owner_id=p.seller_id
 where p.listing_id=listing and p.seller_id=siduo_shop_private.member_id(actor)
$$;

-- Mirror the current marketplace projection in listing-photos.sql, including its 50-item limit.
create view siduo_catalog_checkout.visible as
 select l.id from siduo_shop_private.member_listings l join public.registrations r on r.id=l.owner_id
 where l.status='approved' and r.chain_id=56 and r.status in ('approved','paid')
 order by l.updated_at desc,l.id limit 50;

create function siduo_catalog_checkout.offer(actor text, listing uuid, currency text)
returns jsonb language plpgsql strict security definer set search_path=pg_catalog as $$
declare buyer uuid; price text; policy uuid; route uuid; fee text;
begin
 buyer:=siduo_shop_private.member_id(actor);
 select case a.asset when 'USDT' then p.usdt_raw else p.usdc_raw end,p.version,a.version,a.fee_raw
 into price,policy,route,fee
 from siduo_catalog_checkout.policies p
 join siduo_shop_private.member_listings l on l.id=p.listing_id and l.revision=p.listing_revision and l.owner_id=p.seller_id
 join siduo_checkout_receipts.inventory_fixture i on i.listing_id=l.id
 join siduo_catalog_checkout.assets a on a.asset=currency
 where l.id=listing and l.id in (select id from siduo_catalog_checkout.visible)
   and buyer<>p.seller_id and a.enabled and a.destination<>actor and i.sale_enabled and i.available>0;
 if price is null or price::numeric<=fee::numeric then return null; end if;
 return jsonb_build_object('listing',listing,'currency',currency,'total',price,'policy',policy,'route',route);
end $$;

create function siduo_catalog_checkout.my_order(actor text, order_id uuid)
returns jsonb language sql strict security definer set search_path=pg_catalog as $$
 select jsonb_build_object('id',h.id,'listing',h.listing_id,'currency',h.asset,
   'total',h.buyer_total_raw::text,'expiresAt',h.expires_at,
   'state',case when h.state='held' and h.expires_at<=clock_timestamp() then 'expired' else h.state end)
 from siduo_checkout_receipts.order_holds h
 where h.id=order_id and h.buyer_id=siduo_shop_private.member_id(actor) and h.payer=actor
$$;

create function siduo_catalog_checkout.reserve(
 actor text, listing uuid, currency text, policy uuid, route uuid, request uuid
) returns jsonb language plpgsql strict security definer set search_path=pg_catalog as $$
declare buyer uuid; seller uuid; price text; rev int; oid uuid:=gen_random_uuid();
 a siduo_catalog_checkout.assets%rowtype; h siduo_checkout_receipts.order_holds%rowtype; result jsonb;
begin
 buyer:=siduo_shop_private.member_id(actor);
 perform pg_advisory_xact_lock(hashtextextended(buyer::text||request::text,0));
 perform 1 from public.registrations r where r.id=buyer and r.wallet_address=actor
   and r.chain_id=56 and r.status in ('approved','paid') for share;
 if not found then raise exception 'MEMBER_REQUIRED'; end if;
 select * into h from siduo_checkout_receipts.order_holds x where x.buyer_id=buyer and x.request_id=request;
 if found then
   if (h.listing_id,h.asset,h.policy_version,h.fee_version,h.payer)
      is distinct from (listing,currency,policy,route::text,actor) then raise exception 'REQUEST_CONFLICT'; end if;
   return siduo_catalog_checkout.my_order(actor,h.id);
 end if;
 -- Match lock order of seller edits. Check both owner and revision after waiting.
 select r.id into seller from public.registrations r join siduo_shop_private.member_listings l on r.id=l.owner_id
  where l.id=listing and r.id<>buyer and r.chain_id=56 and r.status in ('approved','paid') for share of r;
 if not found then raise exception 'OFFER_UNAVAILABLE'; end if;
 select l.revision into rev from siduo_shop_private.member_listings l
  where l.id=listing and l.owner_id=seller and l.status='approved' for share;
 if not found or not exists(select 1 from siduo_catalog_checkout.visible where id=listing)
   then raise exception 'OFFER_UNAVAILABLE'; end if;
 select case currency when 'USDT' then p.usdt_raw when 'USDC' then p.usdc_raw end into price
   from siduo_catalog_checkout.policies p where p.listing_id=listing and p.seller_id=seller
   and p.listing_revision=rev and p.version=policy for share;
 select * into a from siduo_catalog_checkout.assets x where x.asset=currency and x.enabled
   and x.version=route and x.destination<>actor for share;
 if not found or price is null or price::numeric<=a.fee_raw::numeric then raise exception 'OFFER_UNAVAILABLE'; end if;
 result:=siduo_checkout_receipts.place_merchant(oid,listing,seller,currency,a.chain_id,a.token,
   actor,a.destination,price,a.fee_raw,a.version::text);
 if result->>'state' is distinct from 'held' then raise exception 'OFFER_UNAVAILABLE'; end if;
 update siduo_checkout_receipts.order_holds set buyer_id=buyer,request_id=request,
   policy_version=policy,listing_revision=rev where id=oid;
 return siduo_catalog_checkout.my_order(actor,oid);
end $$;

revoke all on all tables in schema siduo_catalog_checkout from public,anon,authenticated,service_role;
revoke all on all functions in schema siduo_catalog_checkout from public,anon,authenticated,service_role;
grant execute on function siduo_catalog_checkout.configure(text,uuid,int,uuid,text,text,int),
 siduo_catalog_checkout.my_policy(text,uuid),siduo_catalog_checkout.offer(text,uuid,text),siduo_catalog_checkout.reserve(text,uuid,text,uuid,uuid,uuid),
 siduo_catalog_checkout.my_order(text,uuid) to service_role;
commit;
