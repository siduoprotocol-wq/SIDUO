-- Candidate: apply after destination.sql. Do not expose ledger writes to the browser.
create table siduo_shop_private.incoming_so_receipts (
 chain_id integer not null check (chain_id=56),
 tx_hash text not null check (tx_hash ~ '^0x[0-9a-f]{64}$'),
 log_index numeric(78,0) not null check (log_index >= 0),
 token text not null check (token='0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f'),
 sender text not null check (sender ~ '^0x[0-9a-f]{40}$' and sender <> '0x0000000000000000000000000000000000000000'),
 recipient text not null check (recipient ~ '^0x[0-9a-f]{40}$' and recipient <> sender),
 destination_revision bigint not null references siduo_shop_private.incoming_so_destination_events(revision),
 amount_raw numeric(78,0) not null check (amount_raw > 0 and amount_raw <= 115792089237316195423570985008687907853269984665640564039457584007913129639935),
 block_number numeric(78,0) not null check (block_number > 0),
 block_hash text not null check (block_hash ~ '^0x[0-9a-f]{64}$'),
 block_time timestamptz not null check (isfinite(block_time)),
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(chain_id, tx_hash, log_index)
);
create index incoming_so_receipts_recent_idx
 on siduo_shop_private.incoming_so_receipts(recorded_at desc, tx_hash, log_index);
alter table siduo_shop_private.incoming_so_receipts enable row level security;
revoke all on siduo_shop_private.incoming_so_receipts from public,anon,authenticated,service_role;

-- No user-provided JSON may be passed to this function. The trusted adapter
-- resolves a member-bound payment instruction and a finalized chain receipt;
-- the caller must verify both before this write.
create function public.incoming_so_record_verified(
 p_hash text,p_log text,p_token text,p_sender text,p_recipient text,
 p_revision bigint,p_amount text,p_block text,p_block_hash text,p_time timestamptz
) returns text language plpgsql security definer set search_path=pg_catalog as $$
declare saved siduo_shop_private.incoming_so_receipts%rowtype;
begin
 if not coalesce(p_log ~ '^(0|[1-9][0-9]{0,77})$' and p_amount ~ '^[1-9][0-9]{0,77}$'
                 and p_block ~ '^[1-9][0-9]{0,77}$',false)
    or p_time is null or not isfinite(p_time) or p_time>clock_timestamp()+interval '2 minutes' then
    raise exception 'INCOMING_RECEIPT_INVALID';
 end if;
 if not exists (select 1 from siduo_shop_private.incoming_so_destination_events e
    where e.revision=p_revision and e.recipient=p_recipient and p_time>=date_trunc('second',e.changed_at))
 then raise exception 'INCOMING_RECEIPT_DESTINATION_MISMATCH'; end if;
 insert into siduo_shop_private.incoming_so_receipts
    (chain_id,tx_hash,log_index,token,sender,recipient,destination_revision,amount_raw,block_number,block_hash,block_time)
 values(56,p_hash,p_log::numeric,p_token,p_sender,p_recipient,p_revision,p_amount::numeric,p_block::numeric,p_block_hash,p_time)
 on conflict do nothing returning * into saved;
 if found then return 'recorded'; end if;
 select * into strict saved from siduo_shop_private.incoming_so_receipts
   where chain_id=56 and tx_hash=p_hash and log_index=p_log::numeric;
 if (saved.token,saved.sender,saved.recipient,saved.destination_revision,saved.amount_raw,saved.block_number,saved.block_hash,saved.block_time)
  is distinct from (p_token,p_sender,p_recipient,p_revision,p_amount::numeric,p_block::numeric,p_block_hash,p_time)
 then raise exception 'INCOMING_RECEIPT_CONFLICT'; end if;
 return 'already_recorded';
end $$;
revoke all on function public.incoming_so_record_verified(text,text,text,text,text,bigint,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.incoming_so_record_verified(text,text,text,text,text,bigint,text,text,text,timestamptz) to service_role;

create function public.incoming_so_admin_receipts(p_actor text)
 returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare records jsonb;
begin
 if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$' then raise exception 'ADMIN_REQUIRED'; end if;
 perform siduo_shop_private.require_admin(p_actor);
 select coalesce(jsonb_agg(to_jsonb(r) order by r.recorded_at desc,r.tx_hash,r.log_index),'[]'::jsonb)
 into records from (
   select chain_id,tx_hash,log_index::text,token,sender,recipient,destination_revision,
      amount_raw::text,block_number::text,block_time,recorded_at,'confirmed' as status
   from siduo_shop_private.incoming_so_receipts
   order by recorded_at desc,tx_hash,log_index limit 50
 ) r;
 return records;
end $$;
revoke all on function public.incoming_so_admin_receipts(text) from public,anon,authenticated;
grant execute on function public.incoming_so_admin_receipts(text) to service_role;
