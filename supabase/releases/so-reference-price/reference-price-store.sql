create table siduo_member_internal.so_reference_price (
  singleton boolean primary key default true check(singleton),
  version bigint not null check(version>=0),
  price numeric(24,12),
  updated_at timestamptz,
  check ((version=0 and price is null and updated_at is null)
      or (version>0 and price is not null and price>0 and updated_at is not null))
);
insert into siduo_member_internal.so_reference_price(version) values (0);

create table siduo_member_internal.so_reference_price_audit (
  version bigint primary key check(version>0),
  actor_wallet text not null check(actor_wallet ~ '^0x[0-9a-f]{40}$'),
  previous_price numeric(24,12),
  new_price numeric(24,12) not null check(new_price>0),
  updated_at timestamptz not null
);
alter table siduo_member_internal.so_reference_price enable row level security;
alter table siduo_member_internal.so_reference_price_audit enable row level security;
revoke all on siduo_member_internal.so_reference_price, siduo_member_internal.so_reference_price_audit from public,anon,authenticated,service_role;

-- Service-side only. The Edge API must verify member identity before forwarding this view.
create function public.siduo_so_reference_price_read()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select case when version=0 then null else
   jsonb_build_object('price',trim_scale(price)::text,'version',version::text,'updatedAt',updated_at)
 end from siduo_member_internal.so_reference_price where singleton
$$;

-- Caller supplies the administrator recovered from a verified session, never from browser fields.
create function public.siduo_so_reference_price_set(p_actor text,p_expected text,p_price text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare prev siduo_member_internal.so_reference_price%rowtype; next_price numeric(24,12); t timestamptz;
begin
 if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$'
    or p_expected is null or p_expected !~ '^(0|[1-9][0-9]{0,19})$'
    or p_price is null or p_price !~ '^(0|[1-9][0-9]{0,11})([.][0-9]{1,12})?$' then
   raise exception 'REFERENCE_PRICE_INPUT';
 end if;
 next_price:=p_price::numeric;
 if next_price<=0 then raise exception 'REFERENCE_PRICE_INPUT'; end if;
 perform 1 from public.admin_wallets a where lower(a.wallet_address)=p_actor and a.role='super_admin' and a.is_active for share;
 if not found then return jsonb_build_object('status','forbidden'); end if;
 select * into strict prev from siduo_member_internal.so_reference_price where singleton for update;
 if prev.version::text<>p_expected then return jsonb_build_object('status','conflict'); end if;
 t:=clock_timestamp();
 update siduo_member_internal.so_reference_price set version=prev.version+1,price=next_price,updated_at=t where singleton;
 insert into siduo_member_internal.so_reference_price_audit(version,actor_wallet,previous_price,new_price,updated_at)
 values(prev.version+1,p_actor,prev.price,next_price,t);
 return jsonb_build_object('status','stored','record',public.siduo_so_reference_price_read());
end
$$;
revoke all on function public.siduo_so_reference_price_read() from public,anon,authenticated,service_role;
revoke all on function public.siduo_so_reference_price_set(text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.siduo_so_reference_price_read(),public.siduo_so_reference_price_set(text,text,text) to service_role;
