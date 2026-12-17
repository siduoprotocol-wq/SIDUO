-- Separate signed-account gateway for the shop draft. Apply in an isolated test project only.
create table siduo_shop_private.signed_requests(
  actor text not null, nonce text not null, created_at timestamptz not null default clock_timestamp(),
  primary key(actor,nonce)
);
alter table siduo_shop_private.signed_requests enable row level security;
revoke all on siduo_shop_private.signed_requests from public,anon,authenticated,service_role;
-- Only the dedicated Edge handler may call the public wrapper after recovering the signer.
create function siduo_shop_private.dispatch(
  p_actor text,p_op text,p_args jsonb,p_nonce text,p_issued_at timestamptz
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare n int;
begin
 if p_actor is null or p_actor !~ '^0x[a-f0-9]{40}$' or p_nonce is null
   or p_nonce !~ '^[0-9a-f]{32}$' or p_issued_at is null or not isfinite(p_issued_at)
   or p_issued_at<=clock_timestamp()-interval '120 seconds'
   or p_issued_at>clock_timestamp()+interval '15 seconds'
   or p_args is null or jsonb_typeof(p_args)<>'array' then
   raise exception 'SHOP_SIGNATURE_INVALID';
 end if;
 n:=jsonb_array_length(p_args);
 if p_op is null or (p_op in ('catalog','orders','admin_orders','inventory','member_dashboard','admin_dashboard') and n<>0)
    or (p_op in ('place','adjust','product') and n<>3) or (p_op='advance' and n<>2) then
   raise exception 'SHOP_INPUT_INVALID';
 end if;
 insert into siduo_shop_private.signed_requests(actor,nonce) values(p_actor,p_nonce) on conflict do nothing;
 if not found then raise exception 'SHOP_SIGNATURE_REPLAY'; end if;
 if p_issued_at<=clock_timestamp()-interval '120 seconds' then raise exception 'SHOP_SIGNATURE_INVALID'; end if;
 case p_op
   when 'member_dashboard' then return jsonb_build_object('items',siduo_shop_private.catalog(p_actor),'orders',siduo_shop_private.list_orders(p_actor,false));
   when 'admin_dashboard' then return jsonb_build_object('items',siduo_shop_private.inventory(p_actor),'orders',siduo_shop_private.list_orders(p_actor,true));
   when 'catalog' then return siduo_shop_private.catalog(p_actor);
   when 'orders' then return siduo_shop_private.list_orders(p_actor,false);
   when 'admin_orders' then return siduo_shop_private.list_orders(p_actor,true);
   when 'inventory' then return siduo_shop_private.inventory(p_actor);
   when 'place' then return siduo_shop_private.place(p_actor,p_args->>0,(p_args->>1)::int,(p_args->>2)::uuid);
   when 'adjust' then return siduo_shop_private.adjust(p_actor,p_args->>0,(p_args->>1)::int,(p_args->>2)::uuid);
   when 'product' then return siduo_shop_private.set_product(p_actor,p_args->>0,p_args->>1,(p_args->>2)::boolean);
   when 'advance' then return siduo_shop_private.advance(p_actor,(p_args->>0)::uuid,p_args->>1);
   else raise exception 'SHOP_INPUT_INVALID';
 end case;
end $$;
revoke all on function siduo_shop_private.dispatch(text,text,jsonb,text,timestamptz) from public,anon,authenticated;
grant execute on function siduo_shop_private.dispatch(text,text,jsonb,text,timestamptz) to service_role;
create function public.member_shop_request(
  p_actor text,p_op text,p_args jsonb,p_nonce text,p_issued_at timestamptz
) returns jsonb language sql security invoker set search_path=pg_catalog as $$
 select siduo_shop_private.dispatch(p_actor,p_op,p_args,p_nonce,p_issued_at)
$$;
revoke all on function public.member_shop_request(text,text,jsonb,text,timestamptz) from public,anon,authenticated;
grant execute on function public.member_shop_request(text,text,jsonb,text,timestamptz) to service_role;
