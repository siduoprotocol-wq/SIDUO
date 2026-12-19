-- Isolated payout candidate. Not part of a deployed migration.
-- The trusted application must authenticate the admin/member and verify finality before calling
-- these functions. No access for browser roles. No signing or broadcasting here.
create schema siduo_referral_batch;
revoke all on schema siduo_referral_batch from public, anon, authenticated;
grant usage on schema siduo_referral_batch to service_role;

create table siduo_referral_batch.settings (
  singleton boolean primary key default true check (singleton),
  threshold_raw numeric(78,0) check (threshold_raw > 0),
  revision bigint not null default 0 check (revision>=0)
);
insert into siduo_referral_batch.settings default values;

create table siduo_referral_batch.batches (
  id uuid primary key,
  recipient text not null check(recipient ~ '^0x[0-9a-f]{40}$'),
  payer text not null check(payer ~ '^0x[0-9a-f]{40}$' and payer<>recipient),
  token text not null check(token ~ '^0x[0-9a-f]{40}$'),
  chain bigint not null check(chain=97),
  amount_raw numeric(78,0) not null check(amount_raw>0),
  threshold_raw numeric(78,0) not null check(threshold_raw>0),
  revision bigint not null,
  after_block bigint not null check(after_block>=0),
  created_at timestamptz not null default now(),
  dispatched_at timestamptz,
  cancelled_at timestamptz,
  tx text check(tx ~ '^0x[0-9a-f]{64}$'),
  paid_at timestamptz,
  check ((tx is null) = (paid_at is null)),
  check (paid_at is null or dispatched_at is not null),
  check (cancelled_at is null or (dispatched_at is null and paid_at is null)),
  unique(chain,tx)
);
create unique index referral_one_pending_batch on siduo_referral_batch.batches(recipient) where paid_at is null and cancelled_at is null;
create table siduo_referral_batch.credits (
  invitee_id uuid primary key,
  recipient text not null check(recipient ~ '^0x[0-9a-f]{40}$'),
  amount_raw numeric(78,0) not null check(amount_raw>0),
  batch_id uuid references siduo_referral_batch.batches(id)
);
create index referral_unallocated_by_recipient on siduo_referral_batch.credits(recipient) where batch_id is null;
create index referral_credits_in_batch on siduo_referral_batch.credits(batch_id);

alter table siduo_referral_batch.settings enable row level security;
alter table siduo_referral_batch.batches enable row level security;
alter table siduo_referral_batch.credits enable row level security;
-- Explicit table privileges for the trusted backend only. Browser roles receive none.
grant select on siduo_referral_batch.settings to service_role;
grant select on siduo_referral_batch.batches to service_role;
grant select on siduo_referral_batch.credits to service_role;

create function siduo_referral_batch.reserve(p_id uuid,p_recipient text,p_payer text,p_token text,p_chain bigint,p_revision bigint,p_after_block bigint)
returns siduo_referral_batch.batches language plpgsql security invoker set search_path=pg_catalog as $$
declare s siduo_referral_batch.settings; b siduo_referral_batch.batches; ids uuid[]; total numeric;
begin
  if p_id is null or p_recipient is null or p_revision is null or p_after_block is null or p_after_block<0 then raise exception 'REWARD_INPUT'; end if;
  perform pg_advisory_xact_lock(hashtextextended('siduo-referral:'||p_recipient,0));
  select * into b from siduo_referral_batch.batches where id=p_id;
  if found then
    if (b.recipient,b.payer,b.token,b.chain,b.revision) is distinct from
       (p_recipient,p_payer,p_token,p_chain,p_revision) then raise exception 'REFERRAL_REQUEST_CONFLICT'; end if;
    return b;
  end if;
  if exists (select 1 from siduo_referral_batch.batches where recipient=p_recipient and paid_at is null and cancelled_at is null) then
    raise exception 'REFERRAL_IN_FLIGHT';
  end if;
  select * into s from siduo_referral_batch.settings where singleton for share;
  if s.threshold_raw is null then raise exception 'REFERRAL_THRESHOLD_UNSET'; end if;
  if s.revision<>p_revision then raise exception 'REFERRAL_SETTINGS_CHANGED'; end if;
  select array_agg(invitee_id),coalesce(sum(amount_raw),0) into ids,total
    from siduo_referral_batch.credits where recipient=p_recipient and batch_id is null;
  if total<s.threshold_raw then raise exception 'REFERRAL_BELOW_THRESHOLD'; end if;
  if total>=115792089237316195423570985008687907853269984665640564039457584007913129639936::numeric then raise exception 'REFERRAL_AMOUNT_OVERFLOW'; end if;
  insert into siduo_referral_batch.batches(id,recipient,payer,token,chain,amount_raw,threshold_raw,revision,after_block)
    values(p_id,p_recipient,p_payer,p_token,p_chain,total,s.threshold_raw,s.revision,p_after_block) returning * into b;
  update siduo_referral_batch.credits set batch_id=b.id where invitee_id=any(ids) and batch_id is null;
  return b;
end $$;

-- Persist one handoff before exposing a wallet send request. Do not replay on timeout.
create function siduo_referral_batch.begin_wallet_request(p_id uuid)
returns siduo_referral_batch.batches language plpgsql security invoker set search_path=pg_catalog as $$
declare b siduo_referral_batch.batches;
begin
  update siduo_referral_batch.batches set dispatched_at=clock_timestamp()
   where id=p_id and dispatched_at is null and cancelled_at is null returning * into b;
  if not found then raise exception 'REFERRAL_WALLET_REQUEST_UNAVAILABLE'; end if;
  return b;
end $$;

-- Release only when a wallet request provably has not been handed off.
create function siduo_referral_batch.cancel_before_wallet_request(p_id uuid)
returns siduo_referral_batch.batches language plpgsql security invoker set search_path=pg_catalog as $$
declare b siduo_referral_batch.batches;
begin
  select * into b from siduo_referral_batch.batches where id=p_id for update;
  if not found then raise exception 'REFERRAL_BATCH_UNKNOWN'; end if;
  if b.dispatched_at is not null then raise exception 'REFERRAL_RECONCILIATION_REQUIRED'; end if;
  if b.cancelled_at is not null then return b; end if;
  update siduo_referral_batch.batches set cancelled_at=clock_timestamp() where id=p_id returning * into b;
  update siduo_referral_batch.credits set batch_id=null where batch_id=p_id;
  return b;
end $$;

-- Privileged boundary: these fields must come from a trusted finalized-receipt verifier,
-- never directly from a wallet callback, browser, or transaction-hash form.
create function siduo_referral_batch.record_verified(p_id uuid,p_chain bigint,p_token text,p_payer text,
 p_recipient text,p_raw numeric,p_tx text,p_block bigint)
returns siduo_referral_batch.batches language plpgsql security invoker set search_path=pg_catalog as $$
declare b siduo_referral_batch.batches;
begin
  select * into b from siduo_referral_batch.batches where id=p_id for update;
  if not found then raise exception 'REFERRAL_BATCH_UNKNOWN'; end if;
  if b.dispatched_at is null then raise exception 'REFERRAL_WALLET_REQUEST_NOT_OPEN'; end if;
  if p_block is null or p_block<=b.after_block or p_tx is null or p_tx !~ '^0x[0-9a-f]{64}$' or
    (b.chain,b.token,b.payer,b.recipient,b.amount_raw) is distinct from
    (p_chain,p_token,p_payer,p_recipient,p_raw) then raise exception 'REFERRAL_RECEIPT_MISMATCH'; end if;
  if b.tx is not null then
    if b.tx<>p_tx then raise exception 'REFERRAL_ALREADY_PAID'; end if;
    return b;
  end if;
  update siduo_referral_batch.batches set tx=p_tx,paid_at=clock_timestamp() where id=b.id returning * into b;
  return b;
exception when unique_violation then raise exception 'REFERRAL_RECEIPT_USED';
end $$;
revoke all on all functions in schema siduo_referral_batch from public,anon,authenticated;
-- No mutation functions granted in the initial read-only pilot.

create index referral_batches_recipient_history on siduo_referral_batch.batches(recipient,created_at desc,id desc) where cancelled_at is null;

-- Trusted application passes a recipient obtained from the verified member session or
-- an authorized admin lookup. No browser role can execute this projection.
create function siduo_referral_batch.recipient_snapshot(p_recipient text)
returns jsonb language sql stable security invoker set search_path=pg_catalog as $$
  with totals as (
    select
      coalesce(sum(c.amount_raw) filter(where c.batch_id is null),0) as pending,
      coalesce(sum(c.amount_raw) filter(where b.id is not null and b.paid_at is null),0) as reserved,
      coalesce(sum(c.amount_raw) filter(where b.paid_at is not null),0) as paid
    from siduo_referral_batch.credits c
    left join siduo_referral_batch.batches b on b.id=c.batch_id and b.recipient=c.recipient
    where c.recipient=p_recipient
  ), history as (
    select jsonb_agg(jsonb_build_object(
      'batchId',b.id, 'amountRaw',b.amount_raw::text,
      'status',case when b.paid_at is not null then 'paid'
                    when b.dispatched_at is not null then 'awaiting_receipt'
                    else 'reserved' end,
      'chain',b.chain,'txHash',b.tx,'paidAt',b.paid_at
    ) order by b.created_at desc,b.id desc) as entries
    from (select id,amount_raw,paid_at,dispatched_at,chain,tx,created_at
          from siduo_referral_batch.batches
          where recipient=p_recipient and cancelled_at is null
          order by created_at desc,id desc limit 50) b
  )
  select jsonb_build_object(
     'state',case when t.reserved>0 then 'in_flight'
                  when s.threshold_raw is null then 'threshold_unset'
                  when t.pending>=s.threshold_raw then 'ready'
                  else 'accumulating' end,
     'pendingRaw',t.pending::text,'reservedRaw',t.reserved::text,'paidRaw',t.paid::text,
     'thresholdRaw',s.threshold_raw::text,
     'remainingRaw',case when s.threshold_raw is not null then greatest(s.threshold_raw-t.pending,0)::text end,
     'entries',coalesce(h.entries,'[]'::jsonb))
  from totals t cross join siduo_referral_batch.settings s cross join history h
  where s.singleton and p_recipient ~ '^0x[0-9a-f]{40}$'
$$;
revoke all on function siduo_referral_batch.recipient_snapshot(text) from public,anon,authenticated;
grant execute on function siduo_referral_batch.recipient_snapshot(text) to service_role;

create function siduo_referral_batch.siduo_stage_member_reward_snapshot(p_member text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
  if p_member is null or p_member !~ '^0x[0-9a-f]{40}$' then raise exception 'MEMBER_REQUIRED'; end if;
  perform 1 from public.registrations
    where wallet_address=p_member and chain_id=56 and status in ('approved','paid') for share;
  if not found then raise exception 'MEMBER_REQUIRED'; end if;
  return siduo_referral_batch.recipient_snapshot(p_member);
end $$;

create function siduo_referral_batch.siduo_stage_admin_reward_snapshot(p_admin text,p_member text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
  if p_admin is null or p_admin !~ '^0x[0-9a-f]{40}$' then raise exception 'ADMIN_REQUIRED'; end if;
  perform 1 from public.admin_wallets where wallet_address=p_admin and is_active and role in ('admin','super_admin') for share;
  if not found then raise exception 'ADMIN_REQUIRED'; end if;
  return siduo_referral_batch.siduo_stage_member_reward_snapshot(p_member);
end $$;


revoke all on function siduo_referral_batch.siduo_stage_member_reward_snapshot(text),siduo_referral_batch.siduo_stage_admin_reward_snapshot(text,text) from public,anon,authenticated;
grant execute on function siduo_referral_batch.siduo_stage_member_reward_snapshot(text),siduo_referral_batch.siduo_stage_admin_reward_snapshot(text,text) to service_role;
create function public.siduo_stage_member_reward_snapshot(p_member text)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
 select siduo_referral_batch.siduo_stage_member_reward_snapshot(p_member)
$$;
create function public.siduo_stage_admin_reward_snapshot(p_admin text,p_member text)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
 select siduo_referral_batch.siduo_stage_admin_reward_snapshot(p_admin,p_member)
$$;
revoke all on function public.siduo_stage_member_reward_snapshot(text),public.siduo_stage_admin_reward_snapshot(text,text)
 from public,anon,authenticated;
grant execute on function public.siduo_stage_member_reward_snapshot(text),public.siduo_stage_admin_reward_snapshot(text,text)
 to service_role;
