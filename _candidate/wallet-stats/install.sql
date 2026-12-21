begin;
create function public.siduo_admin_wallet_stats(p_actor text) returns jsonb
language plpgsql stable security definer set search_path='pg_catalog' as $f$
begin
 if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$' or not exists (
   select 1 from public.admin_wallets a where lower(a.wallet_address)=p_actor and a.is_active and a.role in ('admin','super_admin')
 ) then return jsonb_build_object('status','forbidden'); end if;
 return (
  with bounds as (
   select (statement_timestamp() at time zone 'Asia/Shanghai')::date as day
  ), snapshots as (
   select lower(r.wallet_address) wallet,r.status,r.created_at,r.reviewed_at,
    min(r.created_at) over(partition by lower(r.wallet_address)) first_at
   from public.registrations r
   where r.chain_id=56 and r.wallet_address ~* '^0x[0-9a-f]{40}$' and r.created_at<=statement_timestamp()
  ), wallets as (
   select distinct on(wallet) wallet,status,first_at
   from snapshots order by wallet,coalesce(reviewed_at,created_at) desc,created_at desc,status asc
  )
  select jsonb_build_object('status','ok','record',jsonb_build_object(
   'total',count(*),
   'approved',count(*) filter(where status in ('approved','paid')),
   'pending',count(*) filter(where status='pending'),
   'rejected',count(*) filter(where status='rejected'),
   'today',count(*) filter(where first_at>=((select day from bounds)::timestamp at time zone 'Asia/Shanghai'))
  )) from wallets
 );
end
$f$;
revoke all on function public.siduo_admin_wallet_stats(text) from public, anon, authenticated;
grant execute on function public.siduo_admin_wallet_stats(text) to service_role;
commit;