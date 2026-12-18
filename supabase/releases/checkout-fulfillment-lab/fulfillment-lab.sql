-- Local SQL rehearsal only, after checkout-lab.sql. Not a staging or production migration.
begin;
create table siduo_checkout_lab.sellers (item_id uuid primary key references siduo_checkout_lab.items(id), seller_id uuid not null);
create table siduo_checkout_lab.mediators (actor_id uuid primary key, enabled boolean not null default true);
create table siduo_checkout_lab.fulfillment (
  order_id uuid primary key references siduo_checkout_lab.orders(id),
  buyer_id uuid not null, seller_id uuid not null, check(buyer_id<>seller_id),
  state text not null default 'ready' check(state in ('ready','shipped','received')),
  label text unique check(label ~ '^SIM-[0-9A-Z]{4,24}$'),
  shipped_at timestamptz, received_at timestamptz,
  check((state='ready' and label is null and shipped_at is null and received_at is null) or
        (state='shipped' and label is not null and shipped_at is not null and received_at is null) or
        (state='received' and label is not null and shipped_at is not null and received_at is not null and received_at>=shipped_at))
);
create table siduo_checkout_lab.aftercare (
  order_id uuid primary key references siduo_checkout_lab.fulfillment(order_id),
  reason text not null check(reason in ('delivery_issue','damaged','wrong_item')),
  state text not null default 'open' check(state in ('open','accepted','rejected')),
  handled_by uuid, closed_at timestamptz,
  check((state='open' and handled_by is null and closed_at is null) or
    (state in ('accepted','rejected') and handled_by is not null and closed_at is not null))
);
create table siduo_checkout_lab.fulfillment_audit (
  order_id uuid not null references siduo_checkout_lab.fulfillment(order_id),
  actor_id uuid not null,
  action text not null check(action in ('ship','receive','open_case','accept_case','reject_case')),
  happened_at timestamptz not null default clock_timestamp(),
  primary key(order_id,action)
);

-- Run only from the trusted, confirmed-checkout adapter. The item -> seller mapping in this lab
-- is controlled setup data, not caller input. The fixture models it as fixed before purchases.
create function siduo_checkout_lab.prepare_fulfillment(p_order uuid) returns boolean
language plpgsql set search_path=pg_catalog as $$
declare o siduo_checkout_lab.orders%rowtype; owner uuid;
begin
 if p_order is null then raise exception 'FULFILLMENT_INPUT'; end if;
 select * into o from siduo_checkout_lab.orders where id=p_order and state='confirmed' for share;
 if not found then raise exception 'ORDER_NOT_CONFIRMED'; end if;
 select seller_id into owner from siduo_checkout_lab.sellers where item_id=o.item_id for share;
 if owner is null or owner=o.buyer then raise exception 'SELLER_UNAVAILABLE'; end if;
 insert into siduo_checkout_lab.fulfillment(order_id,buyer_id,seller_id)
 values(o.id,o.buyer,owner) on conflict(order_id) do nothing;
 return found;
end $$;

-- p_actor is the verified backend identity, never accepted as a raw client claim.
create function siduo_checkout_lab.fulfillment_operation(p_actor uuid,p_order uuid,p_action text,p_arg text)
returns jsonb language plpgsql set search_path=pg_catalog as $$
declare f siduo_checkout_lab.fulfillment%rowtype; c siduo_checkout_lab.aftercare%rowtype;
  mediator boolean := false; action_logged boolean := false; decision text;
begin
 if p_actor is null or p_order is null or p_action is null or
    p_action not in ('view','ship','receive','open_case','accept_case','reject_case') then raise exception 'FULFILLMENT_INPUT'; end if;
 if p_action='ship' then
   if p_arg is null or p_arg !~ '^SIM-[0-9A-Z]{4,24}$' then raise exception 'FULFILLMENT_INPUT'; end if;
 elsif p_action='open_case' then
   if p_arg is null or p_arg not in ('delivery_issue','damaged','wrong_item') then raise exception 'FULFILLMENT_INPUT'; end if;
 elsif p_arg is not null then raise exception 'FULFILLMENT_INPUT'; end if;
 -- Lock in one order for all state transitions, including receipt and opening a dispute.
 select * into f from siduo_checkout_lab.fulfillment where order_id=p_order for update;
 if not found then raise exception 'FULFILLMENT_FORBIDDEN'; end if;
 perform 1 from siduo_checkout_lab.mediators where actor_id=p_actor and enabled for share;
 mediator:=found and p_actor not in (f.buyer_id,f.seller_id);
 if (p_action='ship' and p_actor<>f.seller_id) or
    (p_action in ('receive','open_case') and p_actor<>f.buyer_id) or
    (p_action in ('accept_case','reject_case') and not mediator) or
    (p_action='view' and p_actor not in (f.buyer_id,f.seller_id) and not mediator) then raise exception 'FULFILLMENT_FORBIDDEN'; end if;

 select * into c from siduo_checkout_lab.aftercare where order_id=p_order;
 if p_action='ship' then
   if f.state='ready' then
     update siduo_checkout_lab.fulfillment set state='shipped',label=p_arg,shipped_at=clock_timestamp()
       where order_id=p_order returning * into f;
     action_logged:=true;
   elsif f.label is distinct from p_arg then raise exception 'SHIPMENT_ALREADY_RECORDED'; end if;
 elsif p_action='receive' then
   if f.state='ready' then raise exception 'NOT_SHIPPED'; end if;
   if c.state in ('open','accepted') then raise exception 'AFTERCARE_PENDING_OR_ACCEPTED'; end if;
   if f.state='shipped' then
     update siduo_checkout_lab.fulfillment set state='received',received_at=clock_timestamp()
       where order_id=p_order returning * into f;
     action_logged:=true;
   end if;
 elsif p_action='open_case' then
   if f.state='ready' then raise exception 'NOT_SHIPPED'; end if;
   if c.order_id is null then
     insert into siduo_checkout_lab.aftercare(order_id,reason) values(p_order,p_arg) returning * into c;
     action_logged:=true;
   elsif c.state<>'open' or c.reason<>p_arg then raise exception 'AFTERCARE_CASE_ALREADY_EXISTS'; end if;
 elsif p_action in ('accept_case','reject_case') then
   decision:=case when p_action='accept_case' then 'accepted' else 'rejected' end;
   if c.order_id is null then raise exception 'AFTERCARE_NOT_FOUND'; end if;
   if c.state='open' then
     update siduo_checkout_lab.aftercare set state=decision,handled_by=p_actor,closed_at=clock_timestamp()
       where order_id=p_order returning * into c;
     action_logged:=true;
   elsif c.state<>decision then raise exception 'AFTERCARE_CASE_CLOSED'; end if;
 end if;
 if action_logged then
   insert into siduo_checkout_lab.fulfillment_audit(order_id,actor_id,action) values(p_order,p_actor,p_action);
 end if;
 return jsonb_build_object('shipping',f.state,'label',f.label,'aftercare',c.state,'aftercare_reason',c.reason);
end $$;
revoke all on all tables in schema siduo_checkout_lab from public;
revoke execute on all functions in schema siduo_checkout_lab from public;
commit;
