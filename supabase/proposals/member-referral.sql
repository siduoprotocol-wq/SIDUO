-- Proposed referral rollout; do not apply to production from this draft.
create schema if not exists siduo_member_internal;
revoke all on schema siduo_member_internal from public, anon, authenticated;
grant usage on schema siduo_member_internal to service_role;

create table siduo_member_internal.referral_issues (
  registration_id uuid not null references public.registrations(id),
  nonce text not null check (nonce ~ '^[a-f0-9]{32}$'),
  invite_id uuid not null unique references public.registration_invites(id),
  created_at timestamptz not null default clock_timestamp(),
  primary key (registration_id, nonce)
);
alter table siduo_member_internal.referral_issues enable row level security;
revoke all on siduo_member_internal.referral_issues from public, anon, authenticated, service_role;

create function siduo_member_internal.issue_referral(
  p_wallet text, p_nonce text, p_issued_at timestamptz, p_code_hash text
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  member_id uuid;
  new_invite uuid;
  now_at timestamptz;
  expiry timestamptz;
begin
  if p_wallet is null or p_wallet !~ '^0x[a-f0-9]{40}$'
     or p_nonce is null or p_nonce !~ '^[a-f0-9]{32}$'
     or p_issued_at is null or not isfinite(p_issued_at)
     or p_code_hash is null or p_code_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'REFERRAL_INVALID';
  end if;
  -- Serialize issuance for this member and lock status against a concurrent change.
  select r.id into member_id from public.registrations r
    where r.wallet_address=p_wallet and r.chain_id=56 and r.status in ('approved','paid')
    for update;
  if not found then raise exception 'REFERRAL_NOT_APPROVED'; end if;
  now_at := clock_timestamp();
  if p_issued_at <= now_at-interval '120 seconds' or p_issued_at > now_at+interval '15 seconds' then
    raise exception 'REFERRAL_EXPIRED';
  end if;
  if exists(select 1 from siduo_member_internal.referral_issues
    where registration_id=member_id and nonce=p_nonce) then
    raise exception 'REFERRAL_REPLAY';
  end if;
  if exists(select 1 from siduo_member_internal.referral_issues f
    join public.registration_invites i on i.id=f.invite_id
    where f.registration_id=member_id and i.is_active and i.used_count<i.max_uses and i.expires_at>now_at) then
    raise exception 'REFERRAL_ALREADY_ACTIVE';
  end if;
  expiry := now_at + interval '3 hours';
  insert into public.registration_invites(code_hash,max_uses,expires_at)
    values(p_code_hash,1,expiry) returning id into new_invite;
  insert into siduo_member_internal.referral_issues(registration_id,nonce,invite_id,created_at)
    values(member_id,p_nonce,new_invite,now_at);
  return jsonb_build_object('expiresAt',expiry);
exception when unique_violation then
  raise exception 'REFERRAL_REPLAY';
end $$;
revoke all on function siduo_member_internal.issue_referral(text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function siduo_member_internal.issue_referral(text,text,timestamptz,text) to service_role;

create function public.issue_member_referral(
  p_wallet text, p_nonce text, p_issued_at timestamptz, p_code_hash text
) returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select siduo_member_internal.issue_referral(p_wallet,p_nonce,p_issued_at,p_code_hash)
$$;
revoke all on function public.issue_member_referral(text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.issue_member_referral(text,text,timestamptz,text) to service_role;
