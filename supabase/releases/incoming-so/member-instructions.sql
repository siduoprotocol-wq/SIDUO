-- Apply only in an isolated candidate after destination.sql.
create table siduo_shop_private.incoming_so_instructions (
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.registrations(id),
 wallet text not null check(wallet ~ '^0x[0-9a-f]{40}$'),
 recipient text not null check(recipient ~ '^0x[0-9a-f]{40}$' and recipient <> wallet),
 destination_revision bigint not null references siduo_shop_private.incoming_so_destination_events(revision),
 issued_at timestamptz not null default clock_timestamp(),
 request_key uuid not null,
 unique(member_id,request_key)
);
create index incoming_so_instructions_member_idx on siduo_shop_private.incoming_so_instructions(member_id,issued_at desc,id);
create table siduo_shop_private.incoming_so_hash_reports (
 instruction_id uuid not null references siduo_shop_private.incoming_so_instructions(id),
 tx_hash text not null check(tx_hash ~ '^0x[0-9a-f]{64}$' and tx_hash <> '0x'||repeat('0',64)),
 reported_at timestamptz not null default clock_timestamp(),
 primary key(instruction_id,tx_hash)
);
alter table siduo_shop_private.incoming_so_instructions enable row level security;
alter table siduo_shop_private.incoming_so_hash_reports enable row level security;
revoke all on siduo_shop_private.incoming_so_instructions,siduo_shop_private.incoming_so_hash_reports from public,anon,authenticated,service_role;

-- p_actor is derived only from the authenticated member wallet, never the body.
-- A transaction hash submission is not verified proof and never credits the ledger.
create function public.incoming_so_instruction_request(p_actor text,p_op text,p_key uuid default null,p_hash text default null)
 returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare mid uuid;
        cfg siduo_shop_private.incoming_so_destination%rowtype;
        instruction siduo_shop_private.incoming_so_instructions%rowtype;
        payload jsonb;
begin
 if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$' then raise exception 'MEMBER_REQUIRED'; end if;
 mid:=siduo_shop_private.member_id(p_actor,false);
 if mid is null then raise exception 'MEMBER_REQUIRED'; end if;
 if p_op is null or p_op not in ('recent','issue','resume','report') or
    (p_op='recent' and (p_key is not null or p_hash is not null)) or
    (p_op<>'recent' and p_key is null) or
    (p_op<>'report' and p_hash is not null) or
    (p_op='report' and not coalesce(lower(p_hash) ~ '^0x[0-9a-f]{64}$' and lower(p_hash)<>'0x'||repeat('0',64),false))
  then raise exception 'INCOMING_INSTRUCTION_INPUT'; end if;
 select * into strict cfg from siduo_shop_private.incoming_so_destination where singleton for share;
 if p_op='recent' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.issued_at desc,x.id),'[]'::jsonb) into payload
   from (select id,recipient,issued_at,destination_revision from siduo_shop_private.incoming_so_instructions
      where member_id=mid and wallet=p_actor order by issued_at desc,id limit 25) x;
  return payload;
 end if;
 if p_op='issue' then
  select * into instruction from siduo_shop_private.incoming_so_instructions
   where member_id=mid and wallet=p_actor and request_key=p_key;
  if not found then
   if cfg.recipient is null then raise exception 'INCOMING_COLLECTION_PAUSED'; end if;
   if cfg.recipient=p_actor then raise exception 'INCOMING_SELF_SEND'; end if;
   insert into siduo_shop_private.incoming_so_instructions(member_id,wallet,recipient,destination_revision,request_key)
     values(mid,p_actor,cfg.recipient,cfg.revision,p_key) on conflict do nothing;
   select * into strict instruction from siduo_shop_private.incoming_so_instructions
     where member_id=mid and wallet=p_actor and request_key=p_key;
  end if;
 else
  select * into instruction from siduo_shop_private.incoming_so_instructions
   where id=p_key and member_id=mid and wallet=p_actor for update;
  if not found then raise exception 'INCOMING_INSTRUCTION_NOT_FOUND'; end if;
 end if;
 if p_op='report' then
  p_hash:=lower(p_hash);
  if not exists(select 1 from siduo_shop_private.incoming_so_hash_reports where instruction_id=instruction.id and tx_hash=p_hash) then
   if (select count(*) from siduo_shop_private.incoming_so_hash_reports where instruction_id=instruction.id)>=5
      then raise exception 'INCOMING_REPORT_LIMIT'; end if;
   insert into siduo_shop_private.incoming_so_hash_reports(instruction_id,tx_hash) values(instruction.id,p_hash);
  end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('hash',h.tx_hash,'reported_at',h.reported_at,'status','reported') order by h.reported_at,h.tx_hash),'[]'::jsonb)
    into payload from siduo_shop_private.incoming_so_hash_reports h where h.instruction_id=instruction.id;
 return jsonb_build_object('id',instruction.id,'sender',instruction.wallet,'recipient',instruction.recipient,
     'destination_revision',instruction.destination_revision,'issued_at',instruction.issued_at,'reports',payload,
     'can_prepare_new_send',coalesce(cfg.recipient=instruction.recipient and cfg.revision=instruction.destination_revision
       and clock_timestamp()<instruction.issued_at+interval '10 minutes' and jsonb_array_length(payload)=0,false));
end $$;
revoke all on function public.incoming_so_instruction_request(text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.incoming_so_instruction_request(text,text,uuid,text) to service_role;
