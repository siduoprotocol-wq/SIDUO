begin;
create index referral_reward_intents_by_inviter on siduo_member_internal.referral_reward_intents (inviter_id,prepared_at desc,invitee_id desc);
create function public.member_own_referral_rewards(p_member text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare items jsonb; approved_id uuid;
begin
  if p_member is null or p_member !~ '^0x[a-f0-9]{40}$' then raise exception 'MEMBER_REQUIRED'; end if;
  select id into approved_id from public.registrations
    where wallet_address=p_member and chain_id=56 and status in ('approved','paid') for share;
  if not found then raise exception 'MEMBER_REQUIRED'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'amount_raw', v.amount_raw::text,
    'status',case when v.tx_hash is null then 'prepared' else 'confirmed' end,
    'prepared_at',v.prepared_at,'confirmed_at',v.confirmed_at,'tx_hash',v.tx_hash
  ) order by v.prepared_at desc,v.invitee_id desc),'[]'::jsonb) into items
  from (select r.amount_raw,r.prepared_at,r.invitee_id,r.confirmed_at,r.tx_hash
    from siduo_member_internal.referral_reward_intents r
    where r.inviter_id=approved_id and r.recipient_wallet=p_member
    order by r.prepared_at desc,r.invitee_id desc limit 50) v;
  return items;
end $$;
revoke all on function public.member_own_referral_rewards(text) from public,anon,authenticated;
grant execute on function public.member_own_referral_rewards(text) to service_role;
commit;
