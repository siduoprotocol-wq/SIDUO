-- Isolated rehearsal only. Do not apply to the staging or production databases.
begin;
create schema siduo_checkout_lab;
revoke all on schema siduo_checkout_lab from public;

create table siduo_checkout_lab.items (
  id uuid primary key default gen_random_uuid(),
  stock integer not null check(stock>=0),
  price_units integer not null check(price_units between 1 and 100000000),
  enabled boolean not null default true
);
create table siduo_checkout_lab.orders (
  id uuid primary key default gen_random_uuid(),
  buyer uuid not null, request_id uuid not null,
  item_id uuid not null references siduo_checkout_lab.items(id),
  quantity integer not null check(quantity between 1 and 99),
  amount_units bigint not null check(amount_units>0),
  created_at timestamptz not null,
  expires_at timestamptz not null check(expires_at>created_at),
  state text not null default 'reserved' check(state in ('reserved','expired','confirmed')),
  unique(buyer,request_id)
);
create index checkout_expiry on siduo_checkout_lab.orders(expires_at,id) where state='reserved';
create table siduo_checkout_lab.simulated_receipts (
  id uuid primary key,
  order_id uuid not null references siduo_checkout_lab.orders(id),
  outcome text not null check(outcome in ('confirmed','needs_review'))
);
create unique index one_confirmed_receipt_per_order on siduo_checkout_lab.simulated_receipts(order_id) where outcome='confirmed';

create function siduo_checkout_lab.reserve(p_buyer uuid,p_request uuid,p_item uuid,p_qty integer,p_clock timestamptz)
returns jsonb language plpgsql set search_path=pg_catalog as $$
declare o siduo_checkout_lab.orders%rowtype; unit_price integer;
begin
 if p_buyer is null or p_request is null or p_item is null or p_qty is null or p_qty not between 1 and 99 or
    p_clock is null or not isfinite(p_clock) then raise exception 'CHECKOUT_INPUT'; end if;
 -- Same member and idempotency key can be retried without lowering stock twice.
 perform pg_advisory_xact_lock(hashtextextended('checkout-reserve:'||p_buyer::text||':'||p_request::text,0));
 select * into o from siduo_checkout_lab.orders where buyer=p_buyer and request_id=p_request for share;
 if found then
   if o.item_id<>p_item or o.quantity<>p_qty then raise exception 'CHECKOUT_REQUEST_CONFLICT'; end if;
   return to_jsonb(o)-'buyer'-'request_id';
 end if;
 -- A guarded update rechecks the quantity after any contending checkout completes.
 update siduo_checkout_lab.items set stock=stock-p_qty where id=p_item and enabled and stock>=p_qty returning price_units into unit_price;
 if not found then raise exception 'CHECKOUT_UNAVAILABLE'; end if;
 insert into siduo_checkout_lab.orders(buyer,request_id,item_id,quantity,amount_units,created_at,expires_at)
   values(p_buyer,p_request,p_item,p_qty,unit_price::bigint*p_qty,p_clock,p_clock+interval '15 minutes') returning * into o;
 return to_jsonb(o)-'buyer'-'request_id';
end $$;

create function siduo_checkout_lab.expire(p_order uuid,p_clock timestamptz)
returns boolean language plpgsql set search_path=pg_catalog as $$
declare o siduo_checkout_lab.orders%rowtype;
begin
 if p_order is null or p_clock is null or not isfinite(p_clock) then raise exception 'CHECKOUT_INPUT'; end if;
 update siduo_checkout_lab.orders set state='expired'
 where id=p_order and state='reserved' and expires_at<=p_clock returning * into o;
 if not found then return false; end if;
 update siduo_checkout_lab.items set stock=stock+o.quantity where id=o.item_id;
 return true;
end $$;

create function siduo_checkout_lab.record_simulated_receipt(p_order uuid,p_receipt uuid,p_amount bigint,p_unit text,p_clock timestamptz)
returns text language plpgsql set search_path=pg_catalog as $$
declare o siduo_checkout_lab.orders%rowtype; entry siduo_checkout_lab.simulated_receipts%rowtype; result text;
begin
 if p_order is null or p_receipt is null or p_amount is null or p_amount<=0 or p_unit is distinct from 'SIM' or
    p_clock is null or not isfinite(p_clock) then raise exception 'CHECKOUT_INPUT'; end if;
 perform pg_advisory_xact_lock(hashtextextended('checkout-receipt:'||p_receipt::text,0));
 select * into o from siduo_checkout_lab.orders where id=p_order for update;
 if not found then raise exception 'CHECKOUT_NOT_FOUND'; end if;
 if p_amount<>o.amount_units or p_clock<o.created_at then raise exception 'CHECKOUT_RECEIPT_MISMATCH'; end if;
 select * into entry from siduo_checkout_lab.simulated_receipts where id=p_receipt;
 if found then
    if entry.order_id<>p_order then raise exception 'CHECKOUT_RECEIPT_CONFLICT'; end if;
    return entry.outcome;
 end if;
 if o.state='reserved' and p_clock<o.expires_at then
   update siduo_checkout_lab.orders set state='confirmed' where id=p_order;
   result:='confirmed';
 else
   -- A late event never reclaims stock from a later buyer and never ships.
   perform siduo_checkout_lab.expire(p_order,p_clock);
   result:='needs_review';
 end if;
 insert into siduo_checkout_lab.simulated_receipts(id,order_id,outcome) values(p_receipt,p_order,result);
 return result;
end $$;
revoke all on all tables in schema siduo_checkout_lab from public;
revoke execute on all functions in schema siduo_checkout_lab from public;
commit;
