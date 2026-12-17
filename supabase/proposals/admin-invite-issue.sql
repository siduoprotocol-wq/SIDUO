-- Draft only: validate on an isolated database before creating a release migration.
-- The Edge handler must recover the signer of the exact invite_issue request.
create schema if not exists siduo_admin_internal;
revoke all on schema siduo_admin_internal from public,anon,authenticated;
grant usage on schema siduo_admin_internal to service_role;

create function siduo_admin_internal.issue_member_invite(
  p_admin text, p_nonce text, p_issued_at timestamptz, p_code_hash text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  now_at timestamptz;
  invite_id uuid;
  expiry timestamptz;
begin
  if p_admin is null or p_admin !~ '^0x[a-f0-9]{40}$'
     or p_nonce is null or p_nonce !~ '^[a-f0-9]{32}$'
     or p_issued_at is null or not isfinite(p_issued_at)
     or p_code_hash is null or p_code_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'INVITE_ISSUE_INVALID';
  end if;

  -- Serialize issuance by this administrator, and fail if privilege is revoked.
  perform 1 from public.admin_wallets
    where wallet_address=p_admin and is_active and role in ('admin','super_admin')
    for update;
  if not found then raise exception 'ADMIN_REQUIRED'; end if;
  now_at := clock_timestamp();
  if p_issued_at <= now_at-interval '120 seconds' or p_issued_at > now_at+interval '15 seconds' then
    raise exception 'REVIEW_EXPIRED';
  end if;
  if exists (select 1 from public.admin_audit_log
    where admin_wallet=p_admin and details ? 'review_nonce'
          and details->>'review_nonce'=p_nonce) then
    raise exception 'REVIEW_CONFLICT';
  end if;
  if exists (select 1 from public.admin_audit_log
    where admin_wallet=p_admin and action='member_invite_issue'
          and created_at > now_at-interval '1 hour') then
    raise exception 'INVITE_RATE_LIMIT';
  end if;

  insert into public.registration_invites(code_hash,max_uses,expires_at)
    values (p_code_hash,1,now_at+interval '1 hour')
    returning id,expires_at into invite_id,expiry;
  insert into public.admin_audit_log(admin_wallet,action,registration_id,details,created_at)
    values (p_admin,'member_invite_issue',null,
      jsonb_build_object('review_nonce',p_nonce,'issued_at',p_issued_at,'invite_id',invite_id),now_at);
  return jsonb_build_object('id',invite_id,'expiresAt',expiry);
exception when unique_violation then
  raise exception 'REVIEW_CONFLICT';
end $$;
revoke all on function siduo_admin_internal.issue_member_invite(text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function siduo_admin_internal.issue_member_invite(text,text,timestamptz,text) to service_role;

create function public.issue_member_invite(
  p_admin text, p_nonce text, p_issued_at timestamptz, p_code_hash text
) returns jsonb language sql security invoker set search_path = pg_catalog as $$
  select siduo_admin_internal.issue_member_invite(p_admin,p_nonce,p_issued_at,p_code_hash)
$$;
revoke all on function public.issue_member_invite(text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.issue_member_invite(text,text,timestamptz,text) to service_role;
