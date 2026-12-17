-- Design branch only. This is NOT an applied migration and has no payment or token path.
-- All actor addresses must come from independently verified wallet signatures at the future Edge boundary.
create schema siduo_shop_private;
revoke all on schema siduo_shop_private from public,anon,authenticated;
grant usage on schema siduo_shop_private to service_role;

create table siduo_shop_private.products (
  sku text primary key check (sku ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  title text not null check (length(trim(title)) between 1 and 120),
  available bigint not null default 0 check (available>=0),
  is_active boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create table siduo_shop_private.orders (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.registrations(id),
  request_id uuid not null,
  sku text not null references siduo_shop_private.products(sku),
  quantity integer not null check (quantity between 1 and 20),
  status text not null default 'placed' check(status in ('placed','preparing','fulfilled','cancelled')),
  created_at timestamptz not null default clock_timestamp(),
  unique(member_id,request_id)
);
create index shop_orders_member_recent on siduo_shop_private.orders(member_id,created_at desc,id desc);
create index shop_orders_recent on siduo_shop_private.orders(created_at desc,id desc);
create table siduo_shop_private.stock_adjustments (
  admin_wallet text not null, request_id uuid not null, sku text not null references siduo_shop_private.products(sku),
  delta integer not null check (delta between -100000 and 100000 and delta<>0),
  balance bigint not null check(balance>=0), created_at timestamptz not null default clock_timestamp(),
  primary key (admin_wallet,request_id)
);
create table siduo_shop_private.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references siduo_shop_private.orders(id),
  admin_wallet text not null, previous text not null, next text not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table siduo_shop_private.products enable row level security;
alter table siduo_shop_private.orders enable row level security;
alter table siduo_shop_private.stock_adjustments enable row level security;
alter table siduo_shop_private.order_events enable row level security;
revoke all on all tables in schema siduo_shop_private from public,anon,authenticated,service_role;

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

create function siduo_shop_private.catalog(wallet text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform siduo_shop_private.member_id(wallet);
 return (select coalesce(jsonb_agg(to_jsonb(p) order by p.sku),'[]'::jsonb) from (
   select sku,title,(available>0) as in_stock from siduo_shop_private.products
   where is_active order by sku limit 100
 ) p);
end $$;
create function siduo_shop_private.list_orders(wallet text, as_admin boolean default false)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare mid uuid;
begin
 if as_admin is true then perform siduo_shop_private.require_admin(wallet);
 else mid:=siduo_shop_private.member_id(wallet); end if;
 return (select coalesce(jsonb_agg(to_jsonb(o) order by o.created_at desc,o.id desc),'[]'::jsonb) from (
    select id,sku,quantity,status,created_at from siduo_shop_private.orders
    where as_admin is true or member_id=mid order by created_at desc,id desc limit 50
 ) o);
end $$;
create function siduo_shop_private.place(wallet text, item_sku text, units int, request uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare mid uuid; ord siduo_shop_private.orders%rowtype;
begin
 if request is null or item_sku is null or item_sku !~ '^[a-z0-9][a-z0-9-]{1,39}$'
    or units is null or units not between 1 and 20 then raise exception 'INVALID_ORDER'; end if;
 mid:=siduo_shop_private.member_id(wallet,true);
 select * into ord from siduo_shop_private.orders where member_id=mid and request_id=request;
 if found then
   if ord.sku<>item_sku or ord.quantity<>units then raise exception 'REQUEST_CONFLICT'; end if;
 else
   update siduo_shop_private.products set available=available-units
     where sku=item_sku and is_active and available>=units;
   if not found then raise exception 'ITEM_UNAVAILABLE'; end if;
   insert into siduo_shop_private.orders(member_id,request_id,sku,quantity)
     values(mid,request,item_sku,units) returning * into ord;
 end if;
 return jsonb_build_object('id',ord.id,'sku',ord.sku,'quantity',ord.quantity,'status',ord.status);
end $$;
create function siduo_shop_private.set_product(wallet text, item_sku text, item_title text, active boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform siduo_shop_private.require_admin(wallet);
 if item_sku is null or item_sku !~ '^[a-z0-9][a-z0-9-]{1,39}$'
    or item_title is null or length(trim(item_title)) not between 1 and 120 or active is null then
   raise exception 'INVALID_PRODUCT';
 end if;
 insert into siduo_shop_private.products(sku,title,is_active) values(item_sku,trim(item_title),active)
 on conflict (sku) do update set title=excluded.title,is_active=excluded.is_active;
 return jsonb_build_object('sku',item_sku,'active',active);
end $$;
create function siduo_shop_private.adjust(wallet text,item_sku text,change int,request uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare prev siduo_shop_private.stock_adjustments%rowtype; qty bigint;
begin
 perform siduo_shop_private.require_admin(wallet);
 if request is null or item_sku is null or change is null or change=0 or change not between -100000 and 100000 then
   raise exception 'INVALID_STOCK_CHANGE';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(wallet||':'||request::text,0));
 select * into prev from siduo_shop_private.stock_adjustments where admin_wallet=wallet and request_id=request;
 if found then
   if prev.sku<>item_sku or prev.delta<>change then raise exception 'REQUEST_CONFLICT'; end if;
   return jsonb_build_object('sku',item_sku,'available',prev.balance);
 end if;
 update siduo_shop_private.products set available=available+change
   where sku=item_sku and available+change>=0 returning available into qty;
 if not found then raise exception 'INVALID_STOCK_BALANCE'; end if;
 insert into siduo_shop_private.stock_adjustments(admin_wallet,request_id,sku,delta,balance)
   values(wallet,request,item_sku,change,qty);
 return jsonb_build_object('sku',item_sku,'available',qty);
end $$;
create function siduo_shop_private.advance(wallet text, order_ref uuid, target text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare ord siduo_shop_private.orders%rowtype;
begin
 perform siduo_shop_private.require_admin(wallet);
 select * into ord from siduo_shop_private.orders where id=order_ref for update;
 if not found or target is null then raise exception 'ORDER_NOT_FOUND'; end if;
 if ord.status=target then return jsonb_build_object('id',ord.id,'status',ord.status); end if;
 if not((ord.status='placed' and target in ('preparing','cancelled'))
     or (ord.status='preparing' and target in ('fulfilled','cancelled'))) then
   raise exception 'INVALID_ORDER_TRANSITION';
 end if;
 update siduo_shop_private.orders set status=target where id=ord.id;
 if target='cancelled' then
   update siduo_shop_private.products set available=available+ord.quantity where sku=ord.sku;
 end if;
 insert into siduo_shop_private.order_events(order_id,admin_wallet,previous,next)
   values(ord.id,wallet,ord.status,target);
 return jsonb_build_object('id',ord.id,'status',target);
end $$;

revoke all on all functions in schema siduo_shop_private from public,anon,authenticated;
grant execute on function siduo_shop_private.catalog(text),
  siduo_shop_private.list_orders(text,boolean),
  siduo_shop_private.place(text,text,int,uuid),
  siduo_shop_private.set_product(text,text,text,boolean),
  siduo_shop_private.adjust(text,text,int,uuid),
  siduo_shop_private.advance(text,uuid,text) to service_role;
