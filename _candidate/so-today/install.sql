-- Current-day platform reference price, separate from conversion offers.
-- The table is append-only; no price is seeded.
create schema if not exists siduo_price_internal;
revoke all on schema siduo_price_internal from public, anon, authenticated;
grant usage on schema siduo_price_internal to service_role;

create table siduo_price_internal.so_reference_publications (
  version bigint generated always as identity primary key,
  actor_wallet text not null check(actor_wallet ~ '^0x[0-9a-f]{40}$'),
  price numeric(24,12) not null check(price > 0),
  published_at timestamptz not null
);
create index so_reference_publications_time_idx
  on siduo_price_internal.so_reference_publications(published_at desc, version desc);
alter table siduo_price_internal.so_reference_publications enable row level security;
revoke all on siduo_price_internal.so_reference_publications from public, anon, authenticated, service_role;

create function siduo_price_internal.read_today()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  with t as (
    select statement_timestamp() as as_of,
           (statement_timestamp() at time zone 'Asia/Shanghai')::date as today
  ), bounds as (
    select *, today::timestamp at time zone 'Asia/Shanghai' as start_at,
             (today+1)::timestamp at time zone 'Asia/Shanghai' as end_at from t
  ), recent as (
    select price, published_at, version
    from siduo_price_internal.so_reference_publications, bounds
    where published_at>=start_at and published_at<end_at and published_at<=as_of
    order by published_at desc, version desc limit 1441
  ), points as (
    select * from recent order by published_at desc, version desc limit 1440
  )
  select jsonb_build_object(
    'day',today::text,'startsAt',start_at,'endsAt',end_at,'asOf',as_of,
    'unit','USDT','source','platform_admin',
    'version',coalesce((select version::text from siduo_price_internal.so_reference_publications order by version desc limit 1),'0'),
    'points',coalesce((select jsonb_agg(jsonb_build_object('price',trim_scale(price)::text,'at',published_at)
                             order by published_at,version) from points),'[]'::jsonb),
    'truncated',(select count(*)>1440 from recent)
  ) from bounds
$$;
revoke all on function siduo_price_internal.read_today() from public, anon, authenticated, service_role;

create function siduo_price_internal.admin_price(p_actor text,p_expected text,p_price text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare previous_version text;
begin
  if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$' then return jsonb_build_object('status','forbidden'); end if;
  perform 1 from public.admin_wallets a where lower(a.wallet_address)=p_actor and a.is_active and a.role='super_admin' for share;
  if not found then return jsonb_build_object('status','forbidden'); end if;
  if p_expected is null and p_price is null then return jsonb_build_object('status','ok','record',siduo_price_internal.read_today()); end if;
  if p_expected is null or p_expected !~ '^(0|[1-9][0-9]{0,18})$'
      or p_price is null or p_price !~ '^(0|[1-9][0-9]{0,11})([.][0-9]{1,12})?$'
      or p_price !~ '[1-9]' then return jsonb_build_object('status','invalid'); end if;
  lock table siduo_price_internal.so_reference_publications in share row exclusive mode;
  select version::text into previous_version from siduo_price_internal.so_reference_publications order by version desc limit 1;
  if coalesce(previous_version,'0')<>p_expected then return jsonb_build_object('status','conflict'); end if;
  insert into siduo_price_internal.so_reference_publications(actor_wallet,price,published_at)
    values(p_actor,p_price::numeric,clock_timestamp());
  return jsonb_build_object('status','stored');
end
$$;
revoke all on function siduo_price_internal.admin_price(text,text,text) from public, anon, authenticated, service_role;
grant execute on function siduo_price_internal.admin_price(text,text,text) to service_role;

create function siduo_price_internal.member_price(p_actor text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
  if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$' or not exists(
    select 1 from public.registrations r where r.wallet_address=p_actor and r.chain_id=56 and r.status in ('approved','paid')
  ) then return jsonb_build_object('status','forbidden'); end if;
  return jsonb_build_object('status','ok','record',siduo_price_internal.read_today()-'version');
end
$$;
revoke all on function siduo_price_internal.member_price(text) from public, anon, authenticated, service_role;
grant execute on function siduo_price_internal.member_price(text) to service_role;

create function public.siduo_so_daily_admin(p_actor text,p_expected text,p_price text)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select siduo_price_internal.admin_price(p_actor,p_expected,p_price)
$$;
create function public.siduo_so_daily_member(p_actor text)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select siduo_price_internal.member_price(p_actor)
$$;
revoke all on function public.siduo_so_daily_admin(text,text,text),public.siduo_so_daily_member(text) from public, anon, authenticated, service_role;
grant execute on function public.siduo_so_daily_admin(text,text,text),public.siduo_so_daily_member(text) to service_role;
