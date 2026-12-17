-- Backend only. The Edge handler must recover the signer of the exact review request.
create unique index admin_review_nonce_once on public.admin_audit_log
  (admin_wallet, (details->>'review_nonce')) where details ? 'review_nonce';
create index pending_applications_by_time on public.registrations (created_at,id)
  where status='pending' and chain_id=56;

create function public.review_member_application(
  p_admin text, p_action text, p_registration_id uuid, p_applicant text,
  p_nonce text, p_issued_at timestamptz
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  target public.registrations%rowtype;
  result jsonb;
begin
  if p_admin is null or p_admin !~ '^0x[a-f0-9]{40}$'
    or p_action is null or p_action not in ('queue','approve','reject')
    or p_nonce is null or p_nonce !~ '^[0-9a-f]{32}$'
    or p_issued_at is null or not isfinite(p_issued_at) then
    raise exception 'INVALID_REVIEW';
  end if;
  perform 1 from public.admin_wallets
    where wallet_address=p_admin and is_active and role in ('admin','super_admin') for share;
  if not found then raise exception 'ADMIN_REQUIRED'; end if;

  if p_action='queue' then
    if p_registration_id is not null or p_applicant is not null then raise exception 'INVALID_REVIEW'; end if;
    select coalesce(jsonb_agg(to_jsonb(b) order by b.created_at,b.id),'[]'::jsonb) into result
    from (select id,wallet_address,created_at from public.registrations
      where status='pending' and chain_id=56 and lower(wallet_address)<>p_admin
      order by created_at,id limit 50) as b;
  else
    if p_registration_id is null or p_applicant is null or p_applicant !~ '^0x[a-f0-9]{40}$'
      or p_admin=p_applicant then raise exception 'INVALID_REVIEW'; end if;
    update public.registrations
      set status=case when p_action='approve' then 'approved' else 'rejected' end,
          reviewed_by=p_admin, reviewed_at=clock_timestamp(), updated_at=clock_timestamp()
      where id=p_registration_id and wallet_address=p_applicant and status='pending' and chain_id=56
      returning * into target;
    if not found then raise exception 'REVIEW_CONFLICT'; end if;
    result:=jsonb_build_object('id',target.id,'status',target.status,'reviewed_at',target.reviewed_at);
  end if;

  -- Recheck time after acquiring any locks. On failure the update is rolled back.
  if p_issued_at <= clock_timestamp()-interval '120 seconds'
    or p_issued_at > clock_timestamp()+interval '15 seconds' then raise exception 'REVIEW_EXPIRED'; end if;
  insert into public.admin_audit_log (admin_wallet,action,registration_id,details)
    values (p_admin,'member_'||p_action,p_registration_id,
      jsonb_build_object('review_nonce',p_nonce,'issued_at',p_issued_at,'applicant',p_applicant));
  return result;
exception when unique_violation then raise exception 'REVIEW_CONFLICT';
end $$;
revoke all on function public.review_member_application(text,text,uuid,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.review_member_application(text,text,uuid,text,text,timestamptz) to service_role;
