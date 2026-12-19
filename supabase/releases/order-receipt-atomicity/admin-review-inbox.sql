-- Candidate, isolated only. Requires late-reconciliation.sql and the existing
-- admin registry. A trusted Edge handler must pass the authenticated session
-- wallet; never forward actor identity from the request body.
create index checkout_review_inbox_order
 on siduo_checkout_receipts.consumed_receipts
 (confirmed_at desc,chain_id desc,tx_hash desc,log_index desc)
 where disposition='manual_review';

create function siduo_checkout_receipts.list_payment_review(
 p_actor text,p_limit int default 25,
 p_before_at timestamptz default null,p_before_chain bigint default null,
 p_before_hash text default null,p_before_log bigint default null
)
returns table (
 receipt_key jsonb, order_id uuid, asset text, amount_minor text,
 observed_at timestamptz, recorded_at timestamptz, reason text
)
language plpgsql security definer set search_path=pg_catalog as $fn$
begin
 if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$' then
   raise exception 'not authorized' using errcode='42501';
 end if;
 perform 1 from public.admin_wallets a
 where lower(a.wallet_address)=p_actor and a.role='super_admin' and a.is_active
 for share;
 if not found then raise exception 'not authorized' using errcode='42501'; end if;
 if p_limit is null or p_limit not between 1 and 50 or
   (num_nonnulls(p_before_at,p_before_chain,p_before_hash,p_before_log) not in (0,4)) or
   (p_before_at is not null and (not isfinite(p_before_at) or p_before_chain<=0
     or p_before_hash !~ '^0x[0-9a-f]{64}$' or p_before_log<0)) then
   raise exception 'invalid review page' using errcode='22023';
 end if;
 return query
 select jsonb_build_object('chainId',r.chain_id::text,'txHash',r.tx_hash,'logIndex',r.log_index::text),
        r.order_id,h.asset,h.buyer_total_raw::text,r.observed_chain_at,r.confirmed_at,r.review_reason
 from siduo_checkout_receipts.consumed_receipts r
 join siduo_checkout_receipts.order_holds h on h.id=r.order_id
 where r.disposition='manual_review' and
  (p_before_at is null or
   (r.confirmed_at,r.chain_id,r.tx_hash,r.log_index) <
   (p_before_at,p_before_chain,p_before_hash,p_before_log))
 order by r.confirmed_at desc,r.chain_id desc,r.tx_hash desc,r.log_index desc
 limit p_limit;
end
$fn$;
revoke all on function siduo_checkout_receipts.list_payment_review(text,int,timestamptz,bigint,text,bigint)
 from public,anon,authenticated,service_role;
grant execute on function siduo_checkout_receipts.list_payment_review(text,int,timestamptz,bigint,text,bigint)
 to service_role;
