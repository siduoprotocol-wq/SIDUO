create table siduo_shop_private.store_policy (
 singleton boolean primary key default true check(singleton),
 minimum_so numeric(26,18) check(minimum_so>0 and minimum_so<=80000000),
 revision int not null default 0 check(revision>=0)
);
insert into siduo_shop_private.store_policy(singleton) values(true);
create table siduo_shop_private.store_policy_events (
 revision int primary key, admin_wallet text not null, minimum_so numeric(26,18) not null,
 created_at timestamptz not null default clock_timestamp()
);
create table siduo_shop_private.member_stores (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null unique references public.registrations(id),
 name text not null check(char_length(name) between 1 and 60 and name=btrim(name) and name !~ '[[:cntrl:]]'),
 gate_revision int not null,
 opened_at timestamptz not null default clock_timestamp()
);
alter table siduo_shop_private.store_policy enable row level security;
alter table siduo_shop_private.store_policy_events enable row level security;
alter table siduo_shop_private.member_stores enable row level security;
revoke all on siduo_shop_private.store_policy,siduo_shop_private.store_policy_events,siduo_shop_private.member_stores from public,anon,authenticated,service_role;

create function siduo_shop_private.member_store_request(p_actor text,p_op text,p_args jsonb,p_nonce text,p_issued_at timestamptz)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare gate siduo_shop_private.store_policy%rowtype; own siduo_shop_private.member_stores%rowtype;
 mid uuid; official_min numeric; title_value text; store_view jsonb; gate_view jsonb;
begin
 if p_actor is null or p_actor !~ '^0x[a-f0-9]{40}$' or p_nonce is null or p_nonce !~ '^[a-f0-9]{32}$'
   or p_issued_at is null or not isfinite(p_issued_at)
   or p_issued_at<=clock_timestamp()-interval '120 seconds' or p_issued_at>clock_timestamp()+interval '15 seconds'
   or jsonb_typeof(p_args) is distinct from 'array' then raise exception 'SHOP_SIGNATURE_INVALID'; end if;
 if p_op in ('store_admin_view','store_policy_set') then perform siduo_shop_private.require_admin(p_actor);
 elsif p_op in ('store_member_view','store_view','store_open_target','store_open') then mid:=siduo_shop_private.member_id(p_actor,p_op='store_open');
 else raise exception 'SHOP_INPUT_INVALID'; end if;
 if p_issued_at<=clock_timestamp()-interval '120 seconds' then raise exception 'SHOP_SIGNATURE_INVALID'; end if;
 insert into siduo_shop_private.signed_requests(actor,nonce) values(p_actor,p_nonce) on conflict do nothing;
 if not found then raise exception 'SHOP_SIGNATURE_REPLAY'; end if;

 if p_op='store_policy_set' then
   if jsonb_array_length(p_args)<>2 or jsonb_typeof(p_args->0) is distinct from 'string'
     or not coalesce((p_args->>0) ~ '^(0|[1-9][0-9]{0,7})(\.[0-9]{1,18})?$',false)
     or not coalesce((p_args->>1) ~ '^(0|[1-9][0-9]{0,8})$',false) then raise exception 'INVALID_STORE_GATE'; end if;
   official_min:=(p_args->>0)::numeric;
   if official_min<=0 or official_min>80000000 then raise exception 'INVALID_STORE_GATE'; end if;
   update siduo_shop_private.store_policy set minimum_so=official_min,revision=revision+1
     where singleton and revision=(p_args->>1)::int returning * into gate;
   if not found then raise exception 'STORE_GATE_CHANGED'; end if;
   insert into siduo_shop_private.store_policy_events(revision,admin_wallet,minimum_so) values(gate.revision,p_actor,official_min);
   return jsonb_build_object('minimum',trim_scale(official_min)::text,'revision',gate.revision);
 end if;

 select * into strict gate from siduo_shop_private.store_policy where singleton for share;
 gate_view:=jsonb_build_object('minimum',trim_scale(gate.minimum_so)::text,'revision',gate.revision);
 if p_op='store_admin_view' then
   if jsonb_array_length(p_args)<>0 then raise exception 'SHOP_INPUT_INVALID'; end if;
   return jsonb_build_object('gate',gate_view);
 elsif p_op='store_member_view' then
   if jsonb_array_length(p_args)<>0 then raise exception 'SHOP_INPUT_INVALID'; end if;
   select * into own from siduo_shop_private.member_stores where owner_id=mid;
   return jsonb_build_object('gate',gate_view,'mine',case when own.id is null then null
     else jsonb_build_object('id',own.id,'name',own.name) end);
 elsif p_op='store_view' then
   if jsonb_array_length(p_args)<>1 or not coalesce((p_args->>0) ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',false) then raise exception 'SHOP_INPUT_INVALID'; end if;
   select s.* into own from siduo_shop_private.member_stores s join public.registrations m on m.id=s.owner_id
     where s.id=(p_args->>0)::uuid and m.chain_id=56 and m.status in ('approved','paid');
   if not found then raise exception 'STORE_NOT_FOUND'; end if;
   select coalesce(jsonb_agg(to_jsonb(x) order by x.updated_at desc,x.id),'[]'::jsonb) into store_view
     from (select id,title,description,updated_at from siduo_shop_private.member_listings
       where owner_id=own.owner_id and status='approved' order by updated_at desc,id limit 50) x;
   return jsonb_build_object('id',own.id,'name',own.name,'items',store_view);
 end if;

 if gate.minimum_so is null then raise exception 'STORE_GATE_UNSET'; end if;
 if p_op='store_open_target' then
   if jsonb_array_length(p_args)<>0 then raise exception 'SHOP_INPUT_INVALID'; end if;
   if exists(select 1 from siduo_shop_private.member_stores where owner_id=mid) then raise exception 'STORE_ALREADY_OPEN'; end if;
   return jsonb_build_object('wallet',p_actor,'minimum_raw',trim_scale(gate.minimum_so*1000000000000000000)::text,'revision',gate.revision);
 end if;
 if jsonb_array_length(p_args)<>3 or jsonb_typeof(p_args->0) is distinct from 'string' then raise exception 'INVALID_STORE'; end if;
 title_value:=btrim(p_args->>0);
 if char_length(title_value) not between 1 and 60 or title_value ~ '[[:cntrl:]]' then raise exception 'INVALID_STORE'; end if;
 if (p_args->>1) is distinct from gate.revision::text then raise exception 'STORE_GATE_CHANGED'; end if;
 if not coalesce((p_args->>2) ~ '^(0|[1-9][0-9]{0,77})$',false)
   or (p_args->>2)::numeric<gate.minimum_so*1000000000000000000 then raise exception 'STORE_SO_LOW'; end if;
 insert into siduo_shop_private.member_stores(owner_id,name,gate_revision) values(mid,title_value,gate.revision)
   on conflict(owner_id) do nothing returning * into own;
 if not found then raise exception 'STORE_ALREADY_OPEN'; end if;
 return jsonb_build_object('id',own.id,'name',own.name);
end $$;
revoke all on function siduo_shop_private.member_store_request(text,text,jsonb,text,timestamptz) from public,anon,authenticated;
grant execute on function siduo_shop_private.member_store_request(text,text,jsonb,text,timestamptz) to service_role;
create function public.member_store_request(p_actor text,p_op text,p_args jsonb,p_nonce text,p_issued_at timestamptz)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
 select siduo_shop_private.member_store_request(p_actor,p_op,p_args,p_nonce,p_issued_at)
$$;
revoke all on function public.member_store_request(text,text,jsonb,text,timestamptz) from public,anon,authenticated;
grant execute on function public.member_store_request(text,text,jsonb,text,timestamptz) to service_role;