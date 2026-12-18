-- Review candidate only; no deployment. Private data path for already finalized proofs.
create schema siduo_checkout_receipts;
revoke all on schema siduo_checkout_receipts from public,anon,authenticated;
grant usage on schema siduo_checkout_receipts to service_role;

create table siduo_checkout_receipts.order_holds (
 id uuid primary key,
 state text not null default 'held' check (state in ('held','paid','expired','canceled')),
 asset text not null check (asset in ('USDT','USDC')),
 chain_id bigint not null check (chain_id>0),
 token text not null check (token ~ '^0x[0-9a-f]{40}$'),
 payer text not null check (payer ~ '^0x[0-9a-f]{40}$'),
 recipient text not null check (recipient ~ '^0x[0-9a-f]{40}$' and payer<>recipient),
 buyer_total_raw numeric(78,0) not null check (buyer_total_raw>0),
 fee_raw numeric(78,0) not null check (fee_raw>=0 and fee_raw<buyer_total_raw),
 seller_net_raw numeric(78,0) generated always as (buyer_total_raw-fee_raw) stored,
 opened_at timestamptz not null,
 expires_at timestamptz not null check (expires_at>opened_at)
);

create table siduo_checkout_receipts.consumed_receipts (
 chain_id bigint not null,
 tx_hash text not null check (tx_hash ~ '^0x[0-9a-f]{64}$'),
 log_index bigint not null check (log_index>=0),
 order_id uuid not null unique references siduo_checkout_receipts.order_holds(id),
 confirmed_at timestamptz not null default clock_timestamp(),
 primary key(chain_id,tx_hash,log_index)
);
alter table siduo_checkout_receipts.order_holds enable row level security;
alter table siduo_checkout_receipts.consumed_receipts enable row level security;
revoke all on all tables in schema siduo_checkout_receipts from public,anon,authenticated,service_role;

-- The verified chain receipt must originate from the trusted server. This routine
-- checks its business bindings, not chain finality. Reservation/expiry must share this same row lock.
create function siduo_checkout_receipts.accept_finalized_receipt(
 p_order_id uuid,p_chain bigint,p_token text,p_payer text,p_recipient text,
 p_amount_raw text,p_sent_at timestamptz,p_tx text,p_log bigint
) returns text language plpgsql strict security definer set search_path=pg_catalog as $fn$
declare h siduo_checkout_receipts.order_holds%rowtype;
begin
 if p_chain<=0 or p_token !~ '^0x[0-9a-f]{40}$' or p_payer !~ '^0x[0-9a-f]{40}$'
    or p_recipient !~ '^0x[0-9a-f]{40}$' or p_amount_raw !~ '^[1-9][0-9]{0,77}$'
    or p_tx !~ '^0x[0-9a-f]{64}$' or p_log<0 or not isfinite(p_sent_at) then
  return 'invalid_proof';
 end if;
 select * into h from siduo_checkout_receipts.order_holds where id=p_order_id for update;
 if not found then return 'missing_hold'; end if;
 if (h.chain_id,h.token,h.payer,h.recipient,h.buyer_total_raw)
   is distinct from (p_chain,p_token,p_payer,p_recipient,p_amount_raw::numeric) then
  return 'mismatch';
 end if;
 if p_sent_at<=h.opened_at or p_sent_at>clock_timestamp() then return 'mismatch'; end if;
 if h.state='paid' then
  if exists(select 1 from siduo_checkout_receipts.consumed_receipts r
      where r.order_id=h.id and (r.chain_id,r.tx_hash,r.log_index)=(p_chain,p_tx,p_log)) then
   return 'already_confirmed';
  end if;
  return 'different_receipt';
 end if;
 if h.state<>'held' or p_sent_at>=h.expires_at or clock_timestamp()>=h.expires_at then
  return 'manual_review';
 end if;
 insert into siduo_checkout_receipts.consumed_receipts(chain_id,tx_hash,log_index,order_id)
 values(p_chain,p_tx,p_log,h.id) on conflict do nothing;
 if not found then return 'duplicate_receipt'; end if;
 update siduo_checkout_receipts.order_holds set state='paid' where id=h.id;
 return 'confirmed';
end
$fn$;
revoke all on function siduo_checkout_receipts.accept_finalized_receipt(uuid,bigint,text,text,text,text,timestamptz,text,bigint) from public,anon,authenticated,service_role;
grant execute on function siduo_checkout_receipts.accept_finalized_receipt(uuid,bigint,text,text,text,text,timestamptz,text,bigint) to service_role;
