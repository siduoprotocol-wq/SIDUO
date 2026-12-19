-- Isolated extension after late-reconciliation.sql. No hosted migration.
alter table siduo_checkout_receipts.order_holds
 add column seller_id uuid,
 add column fee_version text;

create table siduo_checkout_receipts.allocations (
 order_id uuid primary key references siduo_checkout_receipts.order_holds,
 seller_id uuid not null,
 asset text not null,
 chain_id bigint not null,
 token text not null,
 fee_version text not null,
 buyer_total_raw numeric(78,0) not null,
 seller_net_raw numeric(78,0) not null check (seller_net_raw > 0),
 platform_fee_raw numeric(78,0) not null check (platform_fee_raw >= 0),
 check (buyer_total_raw = seller_net_raw + platform_fee_raw)
);
alter table siduo_checkout_receipts.allocations enable row level security;
revoke all on siduo_checkout_receipts.allocations from public,anon,authenticated,service_role;

create function siduo_checkout_receipts.allocate_paid() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
 insert into siduo_checkout_receipts.allocations
 (order_id,seller_id,asset,chain_id,token,fee_version,buyer_total_raw,seller_net_raw,platform_fee_raw)
 values(new.id,new.seller_id,new.asset,new.chain_id,new.token,new.fee_version,
        new.buyer_total_raw,new.seller_net_raw,new.fee_raw);
 return new;
end
$$;
create trigger allocate_paid after update of state on siduo_checkout_receipts.order_holds
 for each row when (old.state='held' and new.state='paid' and new.seller_id is not null)
 execute function siduo_checkout_receipts.allocate_paid();

-- Only the trusted fixture service resolves the quote and identity.
revoke execute on function siduo_checkout_receipts.reserve_fixture(uuid,uuid,integer,text,bigint,text,text,text,text,text,integer)
 from service_role;
create function siduo_checkout_receipts.place_merchant(
 p_id uuid,p_listing uuid,p_seller uuid,p_asset text,p_chain bigint,p_token text,
 p_payer text,p_recipient text,p_total text,p_fee text,p_version text
) returns jsonb language plpgsql strict security definer set search_path=pg_catalog as $$
declare h siduo_checkout_receipts.order_holds%rowtype; result text;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into h from siduo_checkout_receipts.order_holds where id=p_id;
 if found then
  if (h.payer,h.listing_id,h.asset) is distinct from (p_payer,p_listing,p_asset)
   then return '{"state":"conflict"}'; end if;
 else
  result:=siduo_checkout_receipts.reserve_fixture(p_id,p_listing,1,p_asset,p_chain,
    p_token,p_payer,p_recipient,p_total,p_fee,900);
  if result<>'held' then return jsonb_build_object('state',result); end if;
  update siduo_checkout_receipts.order_holds set seller_id=p_seller,fee_version=p_version,
    verified_payment_intent=gen_random_uuid() where id=p_id returning * into h;
 end if;
 return jsonb_build_object('id',h.id,'state',h.state,'currency',h.asset,
   'total',h.buyer_total_raw::text,'expiresAt',h.expires_at);
end
$$;
revoke all on function siduo_checkout_receipts.place_merchant(uuid,uuid,uuid,text,bigint,text,text,text,text,text,text)
 from public,anon,authenticated;
grant execute on function siduo_checkout_receipts.place_merchant(uuid,uuid,uuid,text,bigint,text,text,text,text,text,text)
 to service_role;
