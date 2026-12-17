create function public.list_reviewed_members(p_admin text, p_wallet text, p_nonce text, p_issued_at timestamptz)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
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
  from (select id,wallet_address,chain_id,status,created_at,reviewed_at
    from public.registrations
    where chain_id=56 and status in ('approved','paid') and (p_wallet is null or wallet_address=p_wallet)
    order by created_at desc,id desc limit 50) b;
  return result;
exception when unique_violation then raise exception 'REVIEW_CONFLICT';
end $$;
revoke all on function public.list_reviewed_members(text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.list_reviewed_members(text,text,text,timestamptz) to service_role;
