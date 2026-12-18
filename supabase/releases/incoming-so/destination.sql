create table siduo_shop_private.incoming_so_destination (
 singleton boolean primary key default true check(singleton),
 recipient text check(recipient ~ '^0x[0-9a-f]{40}$' and recipient <> '0x0000000000000000000000000000000000000000'),
 revision bigint not null default 0 check(revision between 0 and 9007199254740991)
);
insert into siduo_shop_private.incoming_so_destination(singleton) values(true);
create table siduo_shop_private.incoming_so_destination_events (
 revision bigint primary key check(revision > 0),
 prior_recipient text,
 recipient text,
 actor text not null,
 changed_at timestamptz not null default clock_timestamp()
);
alter table siduo_shop_private.incoming_so_destination enable row level security;
alter table siduo_shop_private.incoming_so_destination_events enable row level security;
revoke all on siduo_shop_private.incoming_so_destination,siduo_shop_private.incoming_so_destination_events from public,anon,authenticated,service_role;

create function siduo_shop_private.incoming_so_destination_request(
 p_actor text,p_op text,p_args jsonb,p_nonce text,p_issued_at timestamptz
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare current_row siduo_shop_private.incoming_so_destination%rowtype;
        next_recipient text;
        expected_revision bigint;
begin
 if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$'
    or p_nonce is null or p_nonce !~ '^[a-f0-9]{32}$'
    or p_issued_at is null or not isfinite(p_issued_at)
    or p_issued_at<=clock_timestamp()-interval '120 seconds'
    or p_issued_at>clock_timestamp()+interval '15 seconds'
    or jsonb_typeof(p_args) is distinct from 'array' then
   raise exception 'SHOP_SIGNATURE_INVALID';
 end if;
 if p_op is null or p_op not in ('incoming_destination_admin_view','incoming_destination_admin_set') then
   raise exception 'SHOP_INPUT_INVALID';
 end if;
 perform siduo_shop_private.require_admin(p_actor);
 if (p_op='incoming_destination_admin_view' and jsonb_array_length(p_args)<>0)
    or (p_op='incoming_destination_admin_set' and (
      jsonb_array_length(p_args)<>2 or jsonb_typeof(p_args->0) not in ('null','string')
      or jsonb_typeof(p_args->1) is distinct from 'number'
      or not coalesce(p_args->>1 ~ '^(0|[1-9][0-9]{0,15})$',false)
    )) then raise exception 'SHOP_INPUT_INVALID'; end if;
 insert into siduo_shop_private.signed_requests(actor,nonce) values(p_actor,p_nonce) on conflict do nothing;
 if not found then raise exception 'SHOP_SIGNATURE_REPLAY'; end if;
 if p_op='incoming_destination_admin_view' then
   select * into strict current_row from siduo_shop_private.incoming_so_destination where singleton;
   return jsonb_build_object('recipient',current_row.recipient,'revision',current_row.revision);
 end if;
 next_recipient:=lower(p_args->>0);
 if next_recipient is not null and (next_recipient !~ '^0x[0-9a-f]{40}$'
    or next_recipient='0x0000000000000000000000000000000000000000') then
   raise exception 'INCOMING_RECIPIENT_INVALID';
 end if;
 expected_revision:=(p_args->>1)::bigint;
 select * into strict current_row from siduo_shop_private.incoming_so_destination where singleton for update;
 if current_row.revision<>expected_revision then raise exception 'INCOMING_DESTINATION_CHANGED'; end if;
 if next_recipient is distinct from current_row.recipient then
   insert into siduo_shop_private.incoming_so_destination_events(revision,prior_recipient,recipient,actor)
     values(current_row.revision+1,current_row.recipient,next_recipient,p_actor);
   update siduo_shop_private.incoming_so_destination set recipient=next_recipient,revision=revision+1 where singleton
     returning * into current_row;
 end if;
 return jsonb_build_object('recipient',current_row.recipient,'revision',current_row.revision);
end $$;
revoke all on function siduo_shop_private.incoming_so_destination_request(text,text,jsonb,text,timestamptz) from public,anon,authenticated;
grant execute on function siduo_shop_private.incoming_so_destination_request(text,text,jsonb,text,timestamptz) to service_role;
create function public.incoming_so_destination_request(p_actor text,p_op text,p_args jsonb,p_nonce text,p_issued_at timestamptz)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
 select siduo_shop_private.incoming_so_destination_request(p_actor,p_op,p_args,p_nonce,p_issued_at)
$$;
revoke all on function public.incoming_so_destination_request(text,text,jsonb,text,timestamptz) from public,anon,authenticated;
grant execute on function public.incoming_so_destination_request(text,text,jsonb,text,timestamptz) to service_role;
