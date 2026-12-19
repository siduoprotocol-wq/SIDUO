-- Checkout review pilot: synthetic staging data only. Not for production.
-- Fresh private schema; no changes to existing objects, roles or balances.
-- No fixture inserts in this migration. No write function is exposed.
begin;
create schema siduo_checkout_review_stage;
comment on schema siduo_checkout_review_stage is 'Synthetic fixtures only for the checkout review staging pilot';
revoke all on schema siduo_checkout_review_stage from public,anon,authenticated;
grant usage on schema siduo_checkout_review_stage to service_role;
create table siduo_checkout_review_stage.order_holds(
 id uuid primary key,
 asset text not null check (asset in ('USDT','USDC')),
 buyer_total_raw numeric(78,0) not null check (buyer_total_raw>0)
);
create table siduo_checkout_review_stage.consumed_receipts(
 order_id uuid not null references siduo_checkout_review_stage.order_holds(id),
 chain_id bigint not null check (chain_id>0),
 tx_hash text not null check (tx_hash ~ '^0x[0-9a-f]{64}$'),
 log_index bigint not null check (log_index>=0),
 disposition text not null check (disposition in ('confirmed','manual_review')),
 review_reason text,
 observed_chain_at timestamptz not null,
 confirmed_at timestamptz not null,
 primary key(chain_id,tx_hash,log_index),
 check ((disposition='confirmed' and review_reason is null) or
        (disposition='manual_review' and review_reason is not null and review_reason in
         ('hold_unavailable','received_after_deadline','confirmation_after_deadline','additional_payment')))
);
alter table siduo_checkout_review_stage.order_holds enable row level security;
alter table siduo_checkout_review_stage.consumed_receipts enable row level security;
revoke all on all tables in schema siduo_checkout_review_stage from public,anon,authenticated,service_role;

create index checkout_review_inbox_order
 on siduo_checkout_review_stage.consumed_receipts
 (confirmed_at desc,chain_id desc,tx_hash desc,log_index desc)
 where disposition='manual_review';

create function siduo_checkout_review_stage.list_payment_review(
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
 from siduo_checkout_review_stage.consumed_receipts r
 join siduo_checkout_review_stage.order_holds h on h.id=r.order_id
 where r.disposition='manual_review' and
  (p_before_at is null or
   (r.confirmed_at,r.chain_id,r.tx_hash,r.log_index) <
   (p_before_at,p_before_chain,p_before_hash,p_before_log))
 order by r.confirmed_at desc,r.chain_id desc,r.tx_hash desc,r.log_index desc
 limit p_limit;
end
$fn$;
revoke all on function siduo_checkout_review_stage.list_payment_review(text,int,timestamptz,bigint,text,bigint)
 from public,anon,authenticated,service_role;
grant execute on function siduo_checkout_review_stage.list_payment_review(text,int,timestamptz,bigint,text,bigint)
 to service_role;

-- Candidate only. The Edge handler pins the test environment; do not apply this
-- locally scoped review bundle to a hosted environment without release approval.
create function public.siduo_stage_checkout_review_list(
 p_actor text,p_limit int,p_before_at timestamptz,p_before_chain bigint,p_before_hash text,p_before_log bigint
)
returns table(receipt_key jsonb,order_id uuid,asset text,amount_minor text,observed_at timestamptz,recorded_at timestamptz,reason text)
language sql security invoker set search_path=pg_catalog as $fn$
 select * from siduo_checkout_review_stage.list_payment_review(p_actor,p_limit,p_before_at,p_before_chain,p_before_hash,p_before_log)
$fn$;
revoke all on function public.siduo_stage_checkout_review_list(text,int,timestamptz,bigint,text,bigint) from public,anon,authenticated,service_role;
grant execute on function public.siduo_stage_checkout_review_list(text,int,timestamptz,bigint,text,bigint) to service_role;

commit;
