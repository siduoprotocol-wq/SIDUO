-- Candidate only. Call through the staging handler after verifying its admin session.
-- The handler must pass record parameters exclusively from the finalized receipt verifier.
begin;
create function siduo_referral_batch.require_settlement_admin(p_actor text)
returns void language plpgsql security invoker set search_path=pg_catalog as $$
begin
  if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$' then raise exception 'ADMIN_REQUIRED'; end if;
  perform 1 from public.admin_wallets where wallet_address=p_actor and is_active
    and role in ('admin','super_admin') for share;
  if not found then raise exception 'ADMIN_REQUIRED'; end if;
end $$;
revoke all on function siduo_referral_batch.require_settlement_admin(text) from public,anon,authenticated,service_role;

create function public.siduo_stage_referral_load_for_receipt(p_actor text,p_batch uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare b siduo_referral_batch.batches;
begin
  perform siduo_referral_batch.require_settlement_admin(p_actor);
  select * into b from siduo_referral_batch.batches where id=p_batch and chain=97
    and dispatched_at is not null and cancelled_at is null;
  if not found then return null; end if;
  return jsonb_build_object('id',b.id,'chain',b.chain,'payer',b.payer,'recipient',b.recipient,
    'token',b.token,'amountRaw',b.amount_raw::text,'afterBlock',b.after_block::text,'txHash',b.tx,'paidAt',b.paid_at,
    'dispatchedAt',b.dispatched_at,'cancelledAt',b.cancelled_at);
end $$;

create function public.siduo_stage_referral_record_receipt(
  p_actor text,p_batch uuid,p_chain bigint,p_token text,p_payer text,p_recipient text,
  p_raw text,p_tx text,p_block bigint)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare b siduo_referral_batch.batches;
begin
  perform siduo_referral_batch.require_settlement_admin(p_actor);
  if p_chain is distinct from 97 or p_raw is null or p_raw !~ '^[1-9][0-9]{0,77}$' then
    raise exception 'REFERRAL_RECEIPT_MISMATCH';
  end if;
  b := siduo_referral_batch.record_verified(p_batch,p_chain,p_token,p_payer,p_recipient,p_raw::numeric,p_tx,p_block);
  return jsonb_build_object('id',b.id,'chain',b.chain,'token',b.token,'txHash',b.tx,'paidAt',b.paid_at);
end $$;
revoke all on function public.siduo_stage_referral_load_for_receipt(text,uuid),
  public.siduo_stage_referral_record_receipt(text,uuid,bigint,text,text,text,text,text,bigint)
  from public,anon,authenticated;
grant execute on function public.siduo_stage_referral_load_for_receipt(text,uuid),
  public.siduo_stage_referral_record_receipt(text,uuid,bigint,text,text,text,text,text,bigint)
  to service_role;
commit;
