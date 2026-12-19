-- Staging candidate only. Fresh owner-only install, no role or asset provisioning.
begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
set local search_path=pg_catalog;
-- Read-only prerequisite checks. Run under the proposed migration owner.
do $check$
declare
 missing text;
 helper oid:=to_regprocedure('siduo_shop_private.member_id(text,boolean)');
begin
 if current_setting('server_version_num')::int not between 170000 and 179999 then
   raise exception 'Review required outside PostgreSQL 17';
 end if;
 if to_regnamespace('siduo_catalog_checkout') is not null
    or to_regclass('siduo_checkout_receipts.order_holds') is not null
    or to_regclass('siduo_checkout_receipts.inventory_fixture') is not null then
   raise exception 'Checkout objects already exist. Stop for reconciliation';
 end if;
 if current_user in ('anon','authenticated','service_role','authenticator')
    or not has_database_privilege(current_database(),'CREATE') then
   raise exception 'Dedicated migration owner required';
 end if;
 if not exists(select 1 from pg_proc where oid=helper and prorettype='uuid'::regtype
               and not proretset and prokind='f' and has_function_privilege(oid,'EXECUTE')) then
   raise exception 'Expected executable member_id(text,boolean) returning uuid';
 end if;
 with required(rel,col,types) as (values
   ('siduo_shop_private.member_listings','id','uuid'),
   ('siduo_shop_private.member_listings','owner_id','uuid'),
   ('siduo_shop_private.member_listings','revision','integer'),
   ('siduo_shop_private.member_listings','status','text,character varying'),
   ('siduo_shop_private.member_listings','updated_at','timestamp with time zone'),
   ('public.registrations','id','uuid'),
   ('public.registrations','wallet_address','text,character varying'),
   ('public.registrations','chain_id','integer,bigint'),
   ('public.registrations','status','text,character varying')
 )
 select string_agg(rel||'.'||col,', ') into missing from required r
 where not exists(select 1 from pg_attribute a where a.attrelid=to_regclass(r.rel)
   and a.attname=r.col and not a.attisdropped and a.atttypid::regtype::text=any(string_to_array(r.types,',')));
 if missing is not null then raise exception 'Review missing or incompatible columns: %',missing; end if;
 if exists(select 1 from (values ('siduo_shop_private.member_listings'),('public.registrations')) t(rel)
   where not has_table_privilege(rel,'SELECT') or not has_table_privilege(rel,'UPDATE')
      or not has_column_privilege(rel,'id','REFERENCES') or row_security_active(rel::regclass)) then
   raise exception 'Check migration owner access, row locking, references and RLS';
 end if;
end
$check$;
create schema siduo_catalog_checkout;
revoke all on schema siduo_catalog_checkout from public,anon,authenticated,service_role;
comment on schema siduo_catalog_checkout is 'SIDUO isolated staging reservations v1';

-- A missing switch is closed. No API routine can modify it.
create table siduo_catalog_checkout.control (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
insert into siduo_catalog_checkout.control(singleton) values(true);

-- Denomination and fixed seller fee only. No payment route or receipt authority.
create table siduo_catalog_checkout.assets (
 asset text primary key check(asset in ('USDT','USDC')),
 version uuid not null default gen_random_uuid(),
 enabled boolean not null default false,
 fee_raw text not null check(fee_raw ~ '^(0|[1-9][0-9]{0,29})$')
);
create table siduo_catalog_checkout.inventory (
 listing_id uuid primary key references siduo_shop_private.member_listings(id),
 available bigint not null check(available>=0),
 sale_enabled boolean not null default true
);
create table siduo_catalog_checkout.order_holds (
 id uuid primary key default gen_random_uuid(),
 listing_id uuid not null references siduo_catalog_checkout.inventory(listing_id),
 listing_revision int not null check(listing_revision>0),
 buyer_id uuid not null references public.registrations(id),
 seller_id uuid not null references public.registrations(id) check(seller_id<>buyer_id),
 request_id uuid not null,
 policy_version uuid not null,
 asset text not null references siduo_catalog_checkout.assets(asset),
 fee_version uuid not null,
 buyer_total_raw numeric(30,0) not null check(buyer_total_raw>0),
 fee_raw numeric(30,0) not null check(fee_raw>=0 and fee_raw<buyer_total_raw),
 seller_net_raw numeric(30,0) generated always as (buyer_total_raw-fee_raw) stored,
 state text not null default 'held' check(state in ('held','expired')),
 opened_at timestamptz not null,
 expires_at timestamptz not null check(expires_at>opened_at),
 unique(buyer_id,request_id)
);
create index due_holds on siduo_catalog_checkout.order_holds(expires_at,id) where state='held';
alter table siduo_catalog_checkout.control enable row level security;
alter table siduo_catalog_checkout.inventory enable row level security;
alter table siduo_catalog_checkout.order_holds enable row level security;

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
 listing_id uuid primary key
   references siduo_catalog_checkout.inventory(listing_id),
 seller_id uuid not null references public.registrations(id),
 listing_revision int not null check(listing_revision>0),
 version uuid not null default gen_random_uuid(),
 usdt_raw text check(usdt_raw ~ '^[1-9][0-9]{0,29}$'),
 usdc_raw text check(usdc_raw ~ '^[1-9][0-9]{0,29}$')
);
alter table siduo_catalog_checkout.assets enable row level security;
alter table siduo_catalog_checkout.policies enable row level security;
create function siduo_catalog_checkout.configure(
 actor text, listing uuid, p_revision int, expected uuid, usdt text, usdc text, delta int
) returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare seller uuid; previous uuid; next_version uuid:=gen_random_uuid();
begin
 perform 1 from siduo_catalog_checkout.control where singleton and enabled for share;
 if not found then raise exception 'CHECKOUT_CLOSED'; end if;
 seller:=siduo_shop_private.member_id(actor,true);
 perform 1 from siduo_shop_private.member_listings l where l.id=listing and l.owner_id=seller
   and l.status='approved' and l.revision=p_revision for update;
 if not found then raise exception 'LISTING_CHANGED'; end if;
 if delta is null or delta not between -100000 and 100000 then raise exception 'INVALID_STOCK'; end if;
 select p.version into previous from siduo_catalog_checkout.policies p
   where p.listing_id=listing and p.seller_id=seller for update;
 if previous is distinct from expected then raise exception 'STALE_POLICY'; end if;
 if previous is null then
   insert into siduo_catalog_checkout.inventory(listing_id,available) values(listing,delta);
   insert into siduo_catalog_checkout.policies(listing_id,seller_id,listing_revision,version,usdt_raw,usdc_raw)
    values(listing,seller,p_revision,next_version,usdt,usdc);
 else
   update siduo_catalog_checkout.inventory set available=available+delta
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
 from siduo_catalog_checkout.policies p join siduo_catalog_checkout.inventory i
   on i.listing_id=p.listing_id
 join siduo_shop_private.member_listings l on l.id=p.listing_id and l.owner_id=p.seller_id
 where p.listing_id=listing and p.seller_id=siduo_shop_private.member_id(actor,false)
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
 buyer:=siduo_shop_private.member_id(actor,false);
 select case a.asset when 'USDT' then p.usdt_raw else p.usdc_raw end,p.version,a.version,a.fee_raw
 into price,policy,route,fee
 from siduo_catalog_checkout.policies p
 join siduo_shop_private.member_listings l on l.id=p.listing_id and l.revision=p.listing_revision and l.owner_id=p.seller_id
 join siduo_catalog_checkout.inventory i on i.listing_id=l.id
 join siduo_catalog_checkout.assets a on a.asset=currency
 where exists(select 1 from siduo_catalog_checkout.control where enabled)
   and l.id=listing and l.id in (select id from siduo_catalog_checkout.visible)
   and buyer<>p.seller_id and a.enabled and i.sale_enabled and i.available>0;
 if price is null or price::numeric<=fee::numeric then return null; end if;
 return jsonb_build_object('listing',listing,'currency',currency,'total',price,'policy',policy,'route',route);
end $$;

create function siduo_catalog_checkout.my_order(actor text, order_id uuid)
returns jsonb language sql strict security definer set search_path=pg_catalog as $$
 select jsonb_build_object('id',h.id,'listing',h.listing_id,'currency',h.asset,
   'total',h.buyer_total_raw::text,'expiresAt',h.expires_at,
   'state',case when h.state='held' and h.expires_at<=clock_timestamp() then 'expired' else h.state end)
 from siduo_catalog_checkout.order_holds h
 where h.id=order_id and h.buyer_id=siduo_shop_private.member_id(actor,false)
$$;

create function siduo_catalog_checkout.reserve(
 actor text, listing uuid, currency text, policy uuid, route uuid, request uuid
) returns jsonb language plpgsql strict security definer set search_path=pg_catalog as $$
declare buyer uuid; seller uuid; price text; rev int; new_id uuid; opened timestamptz;
 a siduo_catalog_checkout.assets%rowtype; h siduo_catalog_checkout.order_holds%rowtype;
begin
 buyer:=siduo_shop_private.member_id(actor,false);
 perform pg_advisory_xact_lock(hashtextextended(buyer::text||request::text,0));
 perform 1 from public.registrations r where r.id=buyer and r.wallet_address=actor
   and r.chain_id=56 and r.status in ('approved','paid') for share;
 if not found then raise exception 'MEMBER_REQUIRED'; end if;
 select * into h from siduo_catalog_checkout.order_holds x where x.buyer_id=buyer and x.request_id=request;
 if found then
   if (h.listing_id,h.asset,h.policy_version,h.fee_version)
      is distinct from (listing,currency,policy,route) then raise exception 'REQUEST_CONFLICT'; end if;
   return siduo_catalog_checkout.my_order(actor,h.id);
 end if;
 perform 1 from siduo_catalog_checkout.control where singleton and enabled for share;
 if not found then raise exception 'CHECKOUT_CLOSED'; end if;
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
   and x.version=route for share;
 if not found or price is null or price::numeric<=a.fee_raw::numeric then raise exception 'OFFER_UNAVAILABLE'; end if;
 update siduo_catalog_checkout.inventory set available=available-1
  where listing_id=listing and sale_enabled and available>0;
 if not found then raise exception 'OFFER_UNAVAILABLE'; end if;
 opened:=clock_timestamp();
 insert into siduo_catalog_checkout.order_holds
  (listing_id,listing_revision,buyer_id,seller_id,request_id,policy_version,asset,fee_version,
   buyer_total_raw,fee_raw,opened_at,expires_at)
 values(listing,rev,buyer,seller,request,policy,currency,a.version,
   price::numeric,a.fee_raw::numeric,opened,opened+interval '15 minutes')
 returning id into new_id;
 return siduo_catalog_checkout.my_order(actor,new_id);
end $$;

-- A different worker can only release due holds. Closing sales never blocks expiry.
create function siduo_catalog_checkout.expire_due(batch_size int)
returns int language plpgsql strict security definer set search_path=pg_catalog as $$
declare item record; released int:=0;
begin
 if batch_size not between 1 and 500 then raise exception 'INVALID_BATCH'; end if;
 for item in
   with due as (
     select id from siduo_catalog_checkout.order_holds
     where state='held' and expires_at<=statement_timestamp()
     order by expires_at,id limit batch_size for update skip locked
   ), expired as (
     update siduo_catalog_checkout.order_holds h set state='expired'
     from due where h.id=due.id and h.state='held' returning h.listing_id
   )
   select listing_id,count(*) as units from expired group by listing_id order by listing_id
 loop
   update siduo_catalog_checkout.inventory set available=available+item.units where listing_id=item.listing_id;
   if not found then raise exception 'INVENTORY_MISSING'; end if;
   released:=released+item.units;
 end loop;
 return released;
end $$;

-- Owner only at install. Abort on unexpected inherited default grants to any other principal.
revoke all on all tables in schema siduo_catalog_checkout from public,anon,authenticated,service_role;
revoke all on all functions in schema siduo_catalog_checkout from public,anon,authenticated,service_role;
do $audit$
begin
 if exists(
   with acl as (
    select nspowner owner_id,coalesce(nspacl,acldefault('n',nspowner)) permissions from pg_namespace
      where nspname='siduo_catalog_checkout'
    union all
    select relowner,coalesce(relacl,acldefault('r',relowner)) from pg_class
      where relnamespace='siduo_catalog_checkout'::regnamespace and relkind in ('r','v')
    union all
    select proowner,coalesce(proacl,acldefault('f',proowner)) from pg_proc
      where pronamespace='siduo_catalog_checkout'::regnamespace
   )
   select 1 from acl cross join lateral aclexplode(permissions) p where p.grantee<>owner_id
 ) then raise exception 'Unexpected checkout ACL. Inspect default privileges'; end if;
 if exists(select 1 from siduo_catalog_checkout.assets)
    or exists(select 1 from siduo_catalog_checkout.control where enabled)
    or exists(select 1 from siduo_catalog_checkout.inventory)
    or exists(select 1 from siduo_catalog_checkout.order_holds)
    or exists(select 1 from siduo_catalog_checkout.policies)
 then raise exception 'Expected empty, closed checkout'; end if;
end
$audit$;
-- Read-only post-install assertions before any grants, data import or rollout.
do $verify$
begin
 if obj_description('siduo_catalog_checkout'::regnamespace,'pg_namespace')
      is distinct from 'SIDUO isolated staging reservations v1'
    or not exists(select 1 from siduo_catalog_checkout.control where not enabled)
    or exists(select 1 from siduo_catalog_checkout.assets)
    or exists(select 1 from siduo_catalog_checkout.policies)
    or exists(select 1 from siduo_catalog_checkout.inventory)
    or exists(select 1 from siduo_catalog_checkout.order_holds)
 then raise exception 'Expected a fresh, closed install'; end if;
 if exists(select 1 from pg_class where relnamespace='siduo_catalog_checkout'::regnamespace
            and relkind='r' and not relrowsecurity)
    or exists(select 1 from pg_roles r where r.rolname in ('anon','authenticated','service_role','authenticator')
       and (has_schema_privilege(r.oid,'siduo_catalog_checkout','USAGE')
         or exists(select 1 from pg_proc p where p.pronamespace='siduo_catalog_checkout'::regnamespace
           and has_function_privilege(r.oid,p.oid,'EXECUTE'))))
 then raise exception 'Unexpected API permissions or missing RLS'; end if;
end
$verify$;
commit;
