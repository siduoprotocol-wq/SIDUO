-- Test-only wrappers. Apply only to the SIDUO test DB after the batch candidate.
-- The Edge handler passes identities obtained by verified wallet sessions.
create function public.siduo_stage_member_reward_snapshot(p_member text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
begin
  if p_member is null or p_member !~ '^0x[0-9a-f]{40}$' then raise exception 'MEMBER_REQUIRED'; end if;
  perform 1 from public.registrations
    where wallet_address=p_member and chain_id=56 and status in ('approved','paid') for share;
  if not found then raise exception 'MEMBER_REQUIRED'; end if;
  return siduo_referral_batch.recipient_snapshot(p_member);
end $$;

create function public.siduo_stage_admin_reward_snapshot(p_admin text,p_member text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
begin
  if p_admin is null or p_admin !~ '^0x[0-9a-f]{40}$' then raise exception 'ADMIN_REQUIRED'; end if;
  perform 1 from public.admin_wallets where wallet_address=p_admin and is_active and role in ('admin','super_admin') for share;
  if not found then raise exception 'ADMIN_REQUIRED'; end if;
  return public.siduo_stage_member_reward_snapshot(p_member);
end $$;

revoke all on function public.siduo_stage_member_reward_snapshot(text),public.siduo_stage_admin_reward_snapshot(text,text)
 from public,anon,authenticated;
grant execute on function public.siduo_stage_member_reward_snapshot(text),public.siduo_stage_admin_reward_snapshot(text,text)
 to service_role;
