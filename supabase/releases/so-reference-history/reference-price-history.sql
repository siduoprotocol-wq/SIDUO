-- Candidate only. Call via the existing member reference-price authorization or
-- the administrator console; never grant this RPC directly to browser roles.
create index so_reference_price_history_time on siduo_member_internal.so_reference_price_audit(updated_at desc,version desc);
grant usage on schema siduo_member_internal to service_role;
create function siduo_member_internal.siduo_so_reference_price_history()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  with history as (
    select s.version,s.price,s.updated_at from siduo_member_internal.so_reference_price s where singleton
  ), base as (
    select a.new_price,a.updated_at
      from siduo_member_internal.so_reference_price_audit a
      where a.updated_at<=statement_timestamp()-interval '24 hours'
      order by a.updated_at desc,a.version desc limit 1
  ), recent as (
    select a.version,a.new_price,a.updated_at from siduo_member_internal.so_reference_price_audit a
    where a.updated_at>=statement_timestamp()-interval '30 days'
    order by a.updated_at desc,a.version desc limit 200
  )
  select jsonb_build_object(
    'source','platform_admin','quoteCurrency','USDT','asOf',statement_timestamp(),
    'current',(select jsonb_build_object('price',trim_scale(price)::text,'at',updated_at) from history where version>0),
    'baseline24h',(select jsonb_build_object('price',trim_scale(new_price)::text,'at',updated_at) from base),
    'points',coalesce((select jsonb_agg(jsonb_build_object('price',trim_scale(new_price)::text,'at',updated_at)
                        order by updated_at,version) from recent),'[]'::jsonb))
$$;
revoke all on function siduo_member_internal.siduo_so_reference_price_history() from public, anon, authenticated;
grant execute on function siduo_member_internal.siduo_so_reference_price_history() to service_role;
create function public.siduo_so_reference_price_history()
returns jsonb language sql stable security invoker set search_path=pg_catalog as $priceview$
 select siduo_member_internal.siduo_so_reference_price_history()
$priceview$;
revoke all on function public.siduo_so_reference_price_history() from public, anon, authenticated;
grant execute on function public.siduo_so_reference_price_history() to service_role;
