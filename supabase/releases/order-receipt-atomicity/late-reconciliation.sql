-- Candidate for isolated fixtures only. Do not apply to a hosted database.
-- The chain adapter must obtain the order-specific intent from authoritative
-- payment evidence, never from an order picker or a client-supplied assertion.
alter table siduo_checkout_receipts.order_holds
 add column verified_payment_intent uuid unique;
alter table siduo_checkout_receipts.consumed_receipts
 add column disposition text not null default 'confirmed'
 check (disposition in ('confirmed','manual_review')),
 add column review_reason text,
 add column observed_chain_at timestamptz,
 add constraint valid_review_reason check (
   (disposition = 'confirmed' and review_reason is null) or
   (disposition = 'manual_review' and review_reason is not null and
    review_reason in ('hold_unavailable','received_after_deadline','confirmation_after_deadline','additional_payment')
    and observed_chain_at is not null)
 );
alter table siduo_checkout_receipts.consumed_receipts drop constraint consumed_receipts_order_id_key;
create unique index checkout_one_confirmation_per_order
 on siduo_checkout_receipts.consumed_receipts(order_id) where disposition='confirmed';
revoke execute on function siduo_checkout_receipts.accept_finalized_receipt(uuid,bigint,text,text,text,text,timestamptz,text,bigint) from service_role;

create function siduo_checkout_receipts.reconcile_finalized_receipt(
 p_order uuid,p_intent uuid,p_chain bigint,p_token text,p_payer text,p_recipient text,
 p_raw text,p_sent timestamptz,p_tx text,p_log bigint
) returns text language plpgsql strict security definer set search_path=pg_catalog as $fn$
declare h siduo_checkout_receipts.order_holds%rowtype;
        r siduo_checkout_receipts.consumed_receipts%rowtype;
        reason text;
begin
 if p_chain<=0 or p_token !~ '^0x[0-9a-f]{40}$' or p_payer !~ '^0x[0-9a-f]{40}$'
    or p_recipient !~ '^0x[0-9a-f]{40}$' or p_raw !~ '^[1-9][0-9]{0,77}$'
    or p_tx !~ '^0x[0-9a-f]{64}$' or p_log<0 or not isfinite(p_sent) then
   return 'invalid_proof';
 end if;
 select * into h from siduo_checkout_receipts.order_holds where id=p_order for update;
 if not found then return 'missing_hold'; end if;
 if (h.verified_payment_intent,h.chain_id,h.token,h.payer,h.recipient,h.buyer_total_raw)
    is distinct from (p_intent,p_chain,p_token,p_payer,p_recipient,p_raw::numeric)
    or p_sent<=h.opened_at or p_sent>clock_timestamp() then
   return 'mismatch';
 end if;
 select * into r from siduo_checkout_receipts.consumed_receipts
 where (chain_id,tx_hash,log_index)=(p_chain,p_tx,p_log);
 if found then
   if r.order_id<>p_order then return 'duplicate_receipt'; end if;
   return case when r.disposition='manual_review' then 'already_in_review' else 'already_confirmed' end;
 end if;
 reason:=case
   when h.state='paid' then 'additional_payment'
   when h.state<>'held' then 'hold_unavailable'
   when p_sent>=h.expires_at then 'received_after_deadline'
   when clock_timestamp()>=h.expires_at then 'confirmation_after_deadline'
   else null end;
 insert into siduo_checkout_receipts.consumed_receipts
 (chain_id,tx_hash,log_index,order_id,disposition,review_reason,observed_chain_at)
 values(p_chain,p_tx,p_log,p_order,case when reason is null then 'confirmed' else 'manual_review' end,reason,p_sent)
 on conflict (chain_id,tx_hash,log_index) do nothing;
 if not found then return 'duplicate_receipt'; end if;
 if reason is not null then return 'manual_review'; end if;
 update siduo_checkout_receipts.order_holds set state='paid' where id=p_order;
 return 'confirmed';
end
$fn$;
revoke all on function siduo_checkout_receipts.reconcile_finalized_receipt(uuid,uuid,bigint,text,text,text,text,timestamptz,text,bigint)
 from public,anon,authenticated,service_role;
grant execute on function siduo_checkout_receipts.reconcile_finalized_receipt(uuid,uuid,bigint,text,text,text,text,timestamptz,text,bigint)
 to service_role;
