-- Candidate for the isolated test project only. No signing and no broadcast.
-- The trusted backend supplies p_payer and p_token from a verified pilot configuration.
begin;
create function public.siduo_stage_referral_wallet_handoff(
 p_actor text,p_batch uuid,p_payer text,p_token text,p_recipient text,p_raw text
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare b siduo_referral_batch.batches;
begin
 perform siduo_referral_batch.require_settlement_admin(p_actor);
 if p_raw is null or p_raw !~ '^[1-9][0-9]{0,77}$'
    or p_token is null or p_token = '0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f'
    or p_token = '0x0000000000000000000000000000000000000000'
    or p_payer = '0x0000000000000000000000000000000000000000'
    or p_recipient = '0x0000000000000000000000000000000000000000' then
   raise exception 'REFERRAL_HANDOFF_MISMATCH';
 end if;
 select * into b from siduo_referral_batch.batches where id=p_batch for update;
 if not found or (b.chain,b.payer,b.token,b.recipient,b.amount_raw) is distinct from
   (97::bigint,p_payer,p_token,p_recipient,p_raw::numeric) then raise exception 'REFERRAL_HANDOFF_MISMATCH'; end if;
 if b.dispatched_at is not null or b.cancelled_at is not null or b.tx is not null then
   raise exception 'REFERRAL_HANDOFF_UNAVAILABLE';
 end if;
 b:=siduo_referral_batch.begin_wallet_request(p_batch);
 return jsonb_build_object('id',b.id,'chain',b.chain,'payer',b.payer,'token',b.token,
   'recipient',b.recipient,'amountRaw',b.amount_raw::text,'dispatchedAt',b.dispatched_at);
end $$;
revoke all on function public.siduo_stage_referral_wallet_handoff(text,uuid,text,text,text,text)
 from public,anon,authenticated;
grant execute on function public.siduo_stage_referral_wallet_handoff(text,uuid,text,text,text,text) to service_role;
commit;
