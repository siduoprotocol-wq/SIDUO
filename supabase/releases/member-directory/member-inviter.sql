CREATE OR REPLACE FUNCTION public.list_reviewed_members(p_admin text, p_wallet text, p_nonce text, p_issued_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare result jsonb;
begin
  if p_admin is null or p_admin !~ '^0x[a-f0-9]{40}$'
    or (p_wallet is not null and p_wallet !~ '^0x[a-f0-9]{40}$')
    or p_nonce is null or p_nonce !~ '^[a-f0-9]{32}$'
    or p_issued_at is null or not isfinite(p_issued_at) then raise exception 'INVALID_REVIEW'; end if;
  perform 1 from public.admin_wallets
    where wallet_address=p_admin and is_active and role in ('admin','super_admin') for share;
  if not found then raise exception 'ADMIN_REQUIRED'; end if;
  if p_issued_at <= clock_timestamp()-interval '120 seconds'
    or p_issued_at > clock_timestamp()+interval '15 seconds' then raise exception 'REVIEW_EXPIRED'; end if;
  insert into public.admin_audit_log (admin_wallet,action,registration_id,details)
    values (p_admin,'member_directory',null,jsonb_build_object('review_nonce',p_nonce,'issued_at',p_issued_at));
  select coalesce(jsonb_agg(to_jsonb(b) order by b.created_at desc,b.id desc),'[]'::jsonb) into result
  from (
    select r.id,r.wallet_address,r.chain_id,r.status,r.created_at,r.reviewed_at,
      case when inviter.chain_id=56 and inviter.wallet_address ~ '^0x[a-f0-9]{40}$'
        and inviter.wallet_address <> r.wallet_address then inviter.wallet_address else null end as inviter_wallet
    from (
      select id,wallet_address,chain_id,status,created_at,reviewed_at,invite_id
      from public.registrations where chain_id=56 and status in ('approved','paid')
        and (p_wallet is null or wallet_address=p_wallet)
      order by created_at desc,id desc limit 50
    ) r
    left join siduo_member_internal.referral_issues as ref on ref.invite_id=r.invite_id
    left join public.registrations as inviter on inviter.id=ref.registration_id
  ) b;
  return result;
exception when unique_violation then raise exception 'REVIEW_CONFLICT';
end $function$;
revoke all on function public.list_reviewed_members(text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.list_reviewed_members(text,text,text,timestamptz) to service_role;
