create table siduo_member_internal.referral_reward_intents (
  invitee_id uuid primary key references public.registrations(id),
  invite_id uuid not null unique references public.registration_invites(id),
  inviter_id uuid not null references public.registrations(id),
  recipient_wallet text not null check (recipient_wallet ~ '^0x[a-f0-9]{40}$'),
  funding_wallet text not null check (funding_wallet ~ '^0x[a-f0-9]{40}$' and funding_wallet <> recipient_wallet),
  amount_raw numeric(78,0) not null check (amount_raw > 0 and amount_raw <= 80000000000000000000000000),
  after_block bigint not null check(after_block >= 0),
  prepared_by text not null,
  prepared_at timestamptz not null default clock_timestamp(),
  tx_hash text unique check(tx_hash ~ '^0x[a-f0-9]{64}$'),
  confirmed_block bigint,
  confirmed_at timestamptz,
  confirmed_by text,
  check ((tx_hash is null and confirmed_at is null and confirmed_block is null and confirmed_by is null) or
      (tx_hash is not null and confirmed_at is not null and confirmed_block is not null and confirmed_block > after_block and confirmed_by is not null))
);
alter table siduo_member_internal.referral_reward_intents enable row level security;
revoke all on siduo_member_internal.referral_reward_intents from public,anon,authenticated,service_role;

create function public.admin_referral_reward_intent(p_admin text,p_action text,p_invitee uuid,p_payer text,p_raw text,p_block bigint,p_tx text,p_nonce text,p_issued_at timestamptz)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $fn$
declare r siduo_member_internal.referral_reward_intents%rowtype; linked record;
begin
  if p_admin is null or p_admin !~ '^0x[a-f0-9]{40}$' or p_invitee is null or p_action is null
    or p_action not in ('view','reserve','confirm_verified_receipt') or p_nonce is null or p_nonce !~ '^[a-f0-9]{32}$'
    or p_issued_at is null or not isfinite(p_issued_at) then raise exception 'REWARD_INPUT'; end if;
  perform 1 from public.admin_wallets where wallet_address=p_admin and is_active and role in ('admin','super_admin') for share;
  if not found then raise exception 'ADMIN_REQUIRED'; end if;
  if p_issued_at<=clock_timestamp()-interval '120 seconds' or p_issued_at>clock_timestamp()+interval '15 seconds'
    then raise exception 'REVIEW_EXPIRED'; end if;
  insert into public.admin_audit_log(admin_wallet,action,registration_id,details)
  values(p_admin,'referral_reward_'||p_action,p_invitee,jsonb_build_object('review_nonce',p_nonce,'issued_at',p_issued_at));
  if p_action='view' then
    if p_payer is not null or p_raw is not null or p_tx is not null or p_block is not null then raise exception 'REWARD_INPUT'; end if;
    select * into r from siduo_member_internal.referral_reward_intents where invitee_id=p_invitee;
    if not found then return null; end if;
  elsif p_action='reserve' then
    if p_payer is null or p_payer !~ '^0x[a-f0-9]{40}$' or p_raw is null or p_raw !~ '^[1-9][0-9]{0,25}$'
      or p_raw::numeric>80000000000000000000000000 or p_block is null or p_block<0 or p_tx is not null then raise exception 'REWARD_INPUT'; end if;
    select i.invite_id, m.id as inviter_id, m.wallet_address as recipient into linked
      from public.registrations i
      join siduo_member_internal.referral_issues f on f.invite_id=i.invite_id
      join public.registrations m on m.id=f.registration_id
      where i.id=p_invitee and i.status in ('approved','paid') and i.chain_id=56
        and m.status in ('approved','paid') and m.chain_id=56 and m.wallet_address<>i.wallet_address
      for share of i,m;
    if not found then raise exception 'REWARD_INELIGIBLE'; end if;
    if linked.recipient=p_payer or linked.recipient !~ '^0x[a-f0-9]{40}$' then raise exception 'REWARD_INPUT'; end if;
    insert into siduo_member_internal.referral_reward_intents(invitee_id,invite_id,inviter_id,recipient_wallet,funding_wallet,amount_raw,after_block,prepared_by)
      values(p_invitee,linked.invite_id,linked.inviter_id,linked.recipient,p_payer,p_raw::numeric,p_block,p_admin)
      on conflict do nothing returning * into r;
    if not found then raise exception 'REWARD_ALREADY_RESERVED'; end if;
  else
    if p_payer is not null or p_raw is not null or p_tx is null or p_tx !~ '^0x[a-f0-9]{64}$' or p_block is null
      then raise exception 'REWARD_INPUT'; end if;
    update siduo_member_internal.referral_reward_intents
      set tx_hash=p_tx,confirmed_block=p_block,confirmed_at=clock_timestamp(),confirmed_by=p_admin
      where invitee_id=p_invitee and tx_hash is null and after_block<p_block returning * into r;
    if not found then raise exception 'REWARD_ALREADY_RESERVED'; end if;
  end if;
  return jsonb_build_object('inviteeId',r.invitee_id,'recipient',r.recipient_wallet,'funding',r.funding_wallet,
    'amountRaw',r.amount_raw::text,'afterBlock',r.after_block::text,'txHash',r.tx_hash,
    'status',case when r.tx_hash is null then 'prepared' else 'confirmed' end);
exception when unique_violation then raise exception 'REWARD_DUPLICATE';
end $fn$;
revoke all on function public.admin_referral_reward_intent(text,text,uuid,text,text,bigint,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.admin_referral_reward_intent(text,text,uuid,text,text,bigint,text,text,timestamptz) to service_role;
