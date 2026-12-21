begin;
create table siduo_exchange_internal.wallet_payment_attempts (
 order_id uuid primary key references siduo_exchange_internal.orders(id),
 attempt_id uuid not null,
 created_at timestamptz not null default now()
);
alter table siduo_exchange_internal.wallet_payment_attempts enable row level security;
revoke all on siduo_exchange_internal.wallet_payment_attempts from public, anon, authenticated;
CREATE OR REPLACE FUNCTION siduo_exchange_internal.act(p_actor text, p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare o siduo_exchange_internal.orders; route siduo_exchange_internal.routes; h text; previous_route jsonb; offer siduo_exchange_internal.offers; is_admin boolean; selected_chain integer;
begin
  if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$' or p_action is null or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'EXCHANGE_BAD_INPUT'; end if;
  is_admin := p_action in ('queue','quote','confirm','sent','configure','settings','return_proof','offers_admin','publish_offer','withdraw_offer');
  if is_admin then
    perform 1 from public.admin_wallets a where lower(a.wallet_address)=p_actor and a.is_active and a.role in ('admin','super_admin') and (p_action<>'configure' or a.role='super_admin') for share;
  else
    perform 1 from public.registrations r where lower(r.wallet_address)=p_actor and r.status in ('approved','paid') for share;
  end if;
  if not found then raise exception 'EXCHANGE_FORBIDDEN'; end if;

  if p_action='configure' then
    if p_data->>'asset' is null or p_data->>'asset' not in ('USDT','USDC','BNB') or
       jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise exception 'EXCHANGE_BAD_INPUT'; end if;
    perform pg_advisory_xact_lock(24097);
    selected_chain := (p_data->>'chain')::integer;
    if selected_chain is null or (selected_chain<>56 and not exists(
      select 1 from siduo_exchange_internal.evm_payment_catalog cat
      where cat.chain_id=selected_chain and cat.asset=p_data->>'asset' and cat.token_contract=lower(p_data->>'contract')
    )) then raise exception 'EXCHANGE_BAD_INPUT'; end if;
    select to_jsonb(z) into previous_route from siduo_exchange_internal.routes z where z.asset=p_data->>'asset' and z.chain_id=selected_chain for update;
    insert into siduo_exchange_internal.routes(asset,chain_id,token_contract,receiver,enabled)
      values(p_data->>'asset',(p_data->>'chain')::integer,lower(p_data->>'contract'),lower(p_data->>'receiver'),(p_data->>'enabled')::boolean)
      on conflict(asset,chain_id) do update set token_contract=excluded.token_contract,receiver=excluded.receiver,enabled=excluded.enabled
      returning * into route;
    if not exists(select 1 from siduo_exchange_internal.routes r where r.asset=route.asset and r.enabled) then
      update siduo_exchange_internal.offers set withdrawn_at=now(),withdrawn_by=p_actor where asset=route.asset and withdrawn_at is null;
    end if;
    insert into siduo_exchange_internal.route_changes(actor,previous,settings) values(p_actor,previous_route,to_jsonb(route));
    return to_jsonb(route);
  elsif p_action='settings' then
    return (select coalesce(jsonb_agg(to_jsonb(z) order by z.asset,z.chain_id),'[]'::jsonb) from siduo_exchange_internal.routes z);
  elsif p_action='available' then
    return (select coalesce(jsonb_agg(distinct z.asset order by z.asset),'[]'::jsonb) from siduo_exchange_internal.routes z where z.enabled);
  elsif p_action='mine' then
    return (select coalesce(jsonb_agg((to_jsonb(x)-'request_key') || jsonb_build_object('pay_amount',x.pay_amount::text,'so_amount',x.so_amount::text) order by x.updated_at desc,x.id),'[]'::jsonb)
      from (select z.*, not exists(select 1 from siduo_exchange_internal.receipts t where t.order_id=z.id and t.direction='incoming')
        and z.state in ('requested','quoted') and not exists(select 1 from siduo_exchange_internal.wallet_payment_attempts w where w.order_id=z.id) as can_cancel,
        exists(select 1 from siduo_exchange_internal.wallet_payment_attempts w where w.order_id=z.id) as wallet_payment_started
        from siduo_exchange_internal.orders z where z.member=p_actor order by z.updated_at desc,z.id limit 50)x);
  elsif p_action='queue' then
    return (select coalesce(jsonb_agg((to_jsonb(x)-'request_key') || jsonb_build_object('pay_amount',x.pay_amount::text,'so_amount',x.so_amount::text) order by (x.state='review') desc,x.updated_at desc,x.id),'[]'::jsonb)
      from (select * from siduo_exchange_internal.orders z order by (z.state='review') desc,z.updated_at desc,z.id limit 50)x);
  elsif p_action in ('offers','offers_admin') then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'asset',q.asset,'pay_amount',q.pay_amount::text,
      'so_amount',q.so_amount::text,'published_at',q.published_at,'networks',eligible.chains) order by q.asset),'[]'::jsonb)
      from siduo_exchange_internal.offers q cross join lateral (
        select coalesce(jsonb_agg(r.chain_id order by r.chain_id),'[]'::jsonb) as chains from siduo_exchange_internal.routes r
        where r.asset=q.asset and r.enabled and (r.chain_id in (56,97) or q.pay_amount=trunc(q.pay_amount,6))
      ) eligible where q.withdrawn_at is null and jsonb_array_length(eligible.chains)>0);
  elsif p_action in ('publish_offer','withdraw_offer') then
    perform pg_advisory_xact_lock(24097);
    perform 1 from siduo_exchange_internal.routes r where r.asset=p_data->>'asset' and r.enabled
      and (p_action='withdraw_offer' or r.chain_id in (56,97) or (p_data->>'pay')::numeric=trunc((p_data->>'pay')::numeric,6)) for share;
    if not found then raise exception 'EXCHANGE_CLOSED'; end if;
    route.asset:=p_data->>'asset';
    update siduo_exchange_internal.offers set withdrawn_at=now(),withdrawn_by=p_actor where asset=route.asset and withdrawn_at is null;
    if p_action='publish_offer' then
      insert into siduo_exchange_internal.offers(asset,pay_amount,so_amount,actor)
        values(route.asset,(p_data->>'pay')::numeric,(p_data->>'so')::numeric,p_actor) returning * into offer;
      return jsonb_build_object('id',offer.id);
    end if;
    return jsonb_build_object('withdrawn',true);
  elsif p_action='request' then
    raise exception 'EXCHANGE_OFFER_REQUIRED';
  elsif p_action='accept_offer' then
    selected_chain:=coalesce((p_data->>'chain')::integer,56);
    if (p_data->>'key') is null or (p_data->>'offer') is null or (p_data->>'asset') is null then raise exception 'EXCHANGE_BAD_INPUT'; end if;
    select * into o from siduo_exchange_internal.orders z where z.member=p_actor and z.request_key=(p_data->>'key')::uuid;
    if not found then
      select * into route from siduo_exchange_internal.routes r where r.asset=p_data->>'asset' and r.chain_id=selected_chain and r.enabled for share;
      if not found then raise exception 'EXCHANGE_CLOSED'; end if;
      select * into offer from siduo_exchange_internal.offers q where q.id=(p_data->>'offer')::uuid and q.asset=route.asset and q.withdrawn_at is null and (route.chain_id in (56,97) or q.pay_amount=trunc(q.pay_amount,6)) for share;
      if not found then raise exception 'EXCHANGE_OFFER_CHANGED'; end if;
      insert into siduo_exchange_internal.orders(member,asset,request_key,state,chain_id,token_contract,receiver,pay_amount,so_amount,offer_id)
        values(p_actor,route.asset,(p_data->>'key')::uuid,'quoted',route.chain_id,route.token_contract,route.receiver,offer.pay_amount,offer.so_amount,offer.id)
        on conflict(member,request_key) do nothing;
      select * into strict o from siduo_exchange_internal.orders z where z.member=p_actor and z.request_key=(p_data->>'key')::uuid;
    end if;
    if o.asset is distinct from p_data->>'asset' or o.offer_id is distinct from (p_data->>'offer')::uuid or o.chain_id is distinct from selected_chain then raise exception 'EXCHANGE_BAD_INPUT'; end if;
    return (to_jsonb(o)-'request_key') || jsonb_build_object('pay_amount',o.pay_amount::text,'so_amount',o.so_amount::text);
  end if;

  select * into o from siduo_exchange_internal.orders z where z.id=(p_data->>'id')::uuid for update;
  if not found or (not is_admin and o.member<>p_actor) then raise exception 'EXCHANGE_NOT_FOUND'; end if;
  if p_action='wallet_prepare' then
    if o.state<>'quoted' or o.pay_hash is not null or o.chain_id<>56 or o.pay_amount is null or o.pay_amount<=0
      or o.receiver is null or o.receiver in (p_actor,'0x'||repeat('0',40))
      or not (case o.asset when 'USDT' then o.token_contract is not distinct from '0x55d398326f99059ff775485246999027b3197955'
        when 'USDC' then o.token_contract is not distinct from '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d'
        when 'BNB' then o.token_contract is null else false end)
      or o.receiver=o.token_contract or exists(select 1 from siduo_exchange_internal.receipts t where t.order_id=o.id and t.direction='incoming')
      then raise exception 'EXCHANGE_BAD_STATE'; end if;
    insert into siduo_exchange_internal.wallet_payment_attempts(order_id,attempt_id) values(o.id,(p_data->>'key')::uuid);
  elsif p_action='wallet_release' then
    if o.state<>'quoted' or o.pay_hash is not null then raise exception 'EXCHANGE_BAD_STATE'; end if;
    delete from siduo_exchange_internal.wallet_payment_attempts where order_id=o.id and attempt_id=(p_data->>'key')::uuid;
    if not found then raise exception 'EXCHANGE_BAD_STATE'; end if;
  elsif p_action='cancel' then
    if o.state='cancelled' then return jsonb_build_object('id',o.id,'state',o.state); end if;
    if o.state not in ('requested','quoted') or exists(select 1 from siduo_exchange_internal.wallet_payment_attempts w where w.order_id=o.id) or exists(select 1 from siduo_exchange_internal.receipts t where t.order_id=o.id and t.direction='incoming')
      then raise exception 'EXCHANGE_BAD_STATE'; end if;
    update siduo_exchange_internal.orders set state='cancelled',updated_at=now() where id=o.id returning * into o;
  elsif p_action='quote' and o.state='requested' then
    select * into route from siduo_exchange_internal.routes z where z.asset=o.asset and z.chain_id=56 and z.enabled for share;
    if not found then raise exception 'EXCHANGE_CLOSED'; end if;
    if p_data->>'pay' is null or p_data->>'so' is null then raise exception 'EXCHANGE_BAD_INPUT'; end if;
    update siduo_exchange_internal.orders set state='quoted',chain_id=route.chain_id,token_contract=route.token_contract,receiver=route.receiver,
      pay_amount=(p_data->>'pay')::numeric,so_amount=(p_data->>'so')::numeric,updated_at=now() where id=o.id returning * into o;
  elsif p_action='report' or p_action='sent' then
    h:=lower(p_data->>'hash');
    if h is null or h !~ '^0x[0-9a-f]{64}$' or h='0x'||repeat('0',64) then raise exception 'EXCHANGE_BAD_HASH'; end if;
    if (p_action='report' and o.pay_hash=h) or (p_action='sent' and o.payout_hash=h) then return (to_jsonb(o)-'request_key') || jsonb_build_object('pay_amount',o.pay_amount::text,'so_amount',o.so_amount::text); end if;
    if (p_action='report' and o.state='quoted') or (p_action='sent' and o.state='confirmed') then
      insert into siduo_exchange_internal.receipts values(case when p_action='report' then o.chain_id else 56 end,h,o.id,case when p_action='report' then 'incoming' else 'outgoing' end);
      update siduo_exchange_internal.orders set state=case when p_action='report' then 'review' else 'sent' end,
        pay_hash=case when p_action='report' then h else pay_hash end,
        payout_hash=case when p_action='sent' then h else payout_hash end,
        updated_at=now() where id=o.id returning * into o;
    else raise exception 'EXCHANGE_BAD_STATE'; end if;
  elsif p_action='return_proof' and o.state='review' then
    update siduo_exchange_internal.orders set state='quoted',pay_hash=null,updated_at=now() where id=o.id returning * into o;
  elsif p_action='confirm' and o.state='review' then
    update siduo_exchange_internal.orders set state='confirmed',updated_at=now() where id=o.id returning * into o;
  elsif p_action='confirm' and o.state in ('confirmed','sent') then
    return (to_jsonb(o)-'request_key') || jsonb_build_object('pay_amount',o.pay_amount::text,'so_amount',o.so_amount::text);
  else raise exception 'EXCHANGE_BAD_STATE'; end if;
  insert into siduo_exchange_internal.events(order_id,actor,kind) values(o.id,p_actor,p_action);
  return (to_jsonb(o)-'request_key') || jsonb_build_object('pay_amount',o.pay_amount::text,'so_amount',o.so_amount::text);
end $function$
;
commit;
