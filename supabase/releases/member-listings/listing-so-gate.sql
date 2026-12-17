create table siduo_shop_private.listing_policy (
 singleton boolean primary key default true check(singleton),
 minimum_so numeric(26,18),
 revision int not null default 0 check(revision >= 0),
 check(minimum_so > 0 and minimum_so <= 80000000)
);
insert into siduo_shop_private.listing_policy(singleton) values(true);
create table siduo_shop_private.listing_policy_events (
 revision int primary key, actor text not null, minimum_so numeric(26,18) not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table siduo_shop_private.listing_policy enable row level security;
alter table siduo_shop_private.listing_policy_events enable row level security;
revoke all on siduo_shop_private.listing_policy,siduo_shop_private.listing_policy_events from public,anon,authenticated,service_role;
create or replace function siduo_shop_private.member_listing_request(p_actor text,p_op text,p_args jsonb,p_nonce text,p_issued_at timestamptz)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare gate record; wallet text; hard_check boolean; min_value numeric; gate_data jsonb; mid uuid; item uuid; ver int; title_value text; description_value text; outcome text; row_value siduo_shop_private.member_listings%rowtype; result jsonb;
begin
 if p_actor is null or p_actor !~ '^0x[a-f0-9]{40}$' or p_nonce is null or p_nonce !~ '^[a-f0-9]{32}$'
   or p_issued_at is null or not isfinite(p_issued_at)
   or p_issued_at<=clock_timestamp()-interval '120 seconds' or p_issued_at>clock_timestamp()+interval '15 seconds'
   or jsonb_typeof(p_args) is distinct from 'array' then raise exception 'SHOP_SIGNATURE_INVALID'; end if;
 if p_op in ('listing_admin_view','listing_review','listing_gate_set','listing_gate_admin_target') then perform siduo_shop_private.require_admin(p_actor);
 elsif p_op in ('listing_member_view','listing_save','listing_withdraw','listing_gate_member_target') then mid:=siduo_shop_private.member_id(p_actor,p_op in ('listing_save','listing_withdraw'));
 else raise exception 'SHOP_INPUT_INVALID'; end if;
 if p_issued_at<=clock_timestamp()-interval '120 seconds' then raise exception 'SHOP_SIGNATURE_INVALID'; end if;
 insert into siduo_shop_private.signed_requests(actor,nonce) values(p_actor,p_nonce) on conflict do nothing;
 if not found then raise exception 'SHOP_SIGNATURE_REPLAY'; end if;
 if p_op='listing_gate_set' then
   if jsonb_array_length(p_args)<>2 or jsonb_typeof(p_args->0) is distinct from 'string'
      or not coalesce((p_args->>0) ~ '^(0|[1-9][0-9]{0,7})(\.[0-9]{1,18})?$',false)
      or not coalesce((p_args->>1) ~ '^(0|[1-9][0-9]{0,8})$',false) then raise exception 'INVALID_LISTING_GATE'; end if;
   min_value:=(p_args->>0)::numeric;
   if min_value<=0 or min_value>80000000 then raise exception 'INVALID_LISTING_GATE'; end if;
   update siduo_shop_private.listing_policy set minimum_so=min_value,revision=revision+1
     where singleton and revision=(p_args->>1)::int returning minimum_so,revision into gate;
   if not found then raise exception 'LISTING_GATE_CHANGED'; end if;
   insert into siduo_shop_private.listing_policy_events(revision,actor,minimum_so) values(gate.revision,p_actor,min_value);
   return jsonb_build_object('minimum',trim_scale(min_value)::text,'revision',gate.revision);
 end if;
 select minimum_so,revision into strict gate from siduo_shop_private.listing_policy where singleton for share;
 gate_data:=jsonb_build_object('minimum',trim_scale(gate.minimum_so)::text,'revision',gate.revision);
 if p_op in ('listing_gate_member_target','listing_gate_admin_target') then
   if gate.minimum_so is null then raise exception 'LISTING_GATE_UNSET'; end if;
   if p_op='listing_gate_member_target' then
      if jsonb_array_length(p_args)<>0 then raise exception 'SHOP_INPUT_INVALID'; end if;
      wallet:=p_actor;
   else
      if jsonb_array_length(p_args)<>2 or not coalesce((p_args->>0) ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',false)
       or not coalesce((p_args->>1) ~ '^[1-9][0-9]{0,8}$',false) then raise exception 'SHOP_INPUT_INVALID'; end if;
      select m.wallet_address into wallet from siduo_shop_private.member_listings l join public.registrations m on m.id=l.owner_id
        where l.id=(p_args->>0)::uuid and l.revision=(p_args->>1)::int and l.status='pending' and m.chain_id=56 and m.status in ('approved','paid');
      if not found then raise exception 'LISTING_CHANGED'; end if;
   end if;
   return jsonb_build_object('wallet',wallet,'minimum_raw',trim_scale(gate.minimum_so*1000000000000000000)::text,'revision',gate.revision);
 end if;
 hard_check:=p_op='listing_save' or (p_op='listing_review' and p_args->>2='approved');
 if hard_check then
   if gate.minimum_so is null then raise exception 'LISTING_GATE_UNSET'; end if;
   if jsonb_array_length(p_args)<>(case when p_op='listing_save' then 6 else 5 end)
      or (p_args->> -2) is distinct from gate.revision::text then raise exception 'LISTING_GATE_CHANGED'; end if;
   if not coalesce((p_args->> -1) ~ '^(0|[1-9][0-9]{0,77})$',false)
      or (p_args->> -1)::numeric<gate.minimum_so*1000000000000000000 then raise exception 'LISTING_SO_LOW'; end if;
   p_args:=(p_args - (jsonb_array_length(p_args)-1)) - (jsonb_array_length(p_args)-2);
 end if;
 if p_op in ('listing_member_view','listing_admin_view') then
   if jsonb_array_length(p_args)<>0 then raise exception 'SHOP_INPUT_INVALID'; end if;
   if p_op='listing_admin_view' then
     select coalesce(jsonb_agg(to_jsonb(x) order by x.updated_at,x.id),'[]'::jsonb) into result
       from (select id,title,description,status,revision,updated_at from siduo_shop_private.member_listings where status='pending' order by updated_at,id limit 50) x;
     return jsonb_build_object('queue',result,'gate',gate_data);
   end if;
   select coalesce(jsonb_agg(to_jsonb(x) order by x.updated_at desc,x.id),'[]'::jsonb) into result
     from (select id,title,description,status,revision,updated_at from siduo_shop_private.member_listings where owner_id=mid order by updated_at desc,id limit 50) x;
   return jsonb_build_object('mine',result,'gate',gate_data,'catalog',(
     select coalesce(jsonb_agg(to_jsonb(y) order by y.updated_at desc,y.id),'[]'::jsonb)
       from (select l.id,l.title,l.description,l.updated_at from siduo_shop_private.member_listings l
         join public.registrations owner on owner.id=l.owner_id and owner.chain_id=56 and owner.status in ('approved','paid')
         where l.status='approved' order by l.updated_at desc,l.id limit 50) y));
 end if;
 if not coalesce((p_args->>0) ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',false)
   or not coalesce((p_args->>1) ~ '^(0|[1-9][0-9]{0,8})$',false) then raise exception 'SHOP_INPUT_INVALID'; end if;
 item:=(p_args->>0)::uuid; ver:=(p_args->>1)::int;
 if p_op='listing_save' then
   title_value:=btrim(p_args->>2); description_value:=btrim(p_args->>3);
   if jsonb_array_length(p_args)<>4 or jsonb_typeof(p_args->2) is distinct from 'string' or jsonb_typeof(p_args->3) is distinct from 'string'
      or char_length(title_value) not between 1 and 100 or char_length(description_value) not between 1 and 500
      or title_value ~ '[[:cntrl:]]' or description_value ~ '[[:cntrl:]]' then raise exception 'INVALID_LISTING'; end if;
   if ver=0 then
     insert into siduo_shop_private.member_listings(id,owner_id,title,description) values(item,mid,title_value,description_value)
       on conflict do nothing returning * into row_value;
   else
     update siduo_shop_private.member_listings set title=title_value,description=description_value,status='pending',revision=revision+1,updated_at=clock_timestamp()
       where id=item and owner_id=mid and revision=ver returning * into row_value;
   end if;
 elsif p_op='listing_withdraw' then
   if jsonb_array_length(p_args)<>2 then raise exception 'SHOP_INPUT_INVALID'; end if;
   update siduo_shop_private.member_listings set status='withdrawn',revision=revision+1,updated_at=clock_timestamp()
     where id=item and owner_id=mid and revision=ver and status<>'withdrawn' returning * into row_value;
 else
   outcome:=p_args->>2;
   if jsonb_array_length(p_args)<>3 or outcome is null or outcome not in ('approved','rejected') then raise exception 'INVALID_LISTING'; end if;
   update siduo_shop_private.member_listings set status=outcome,revision=revision+1,updated_at=clock_timestamp()
     where id=item and revision=ver and status='pending' and (outcome='rejected' or exists(
       select 1 from public.registrations m where m.id=owner_id and m.chain_id=56 and m.status in ('approved','paid') for share
     )) returning * into row_value;
 end if;
 if not found then raise exception 'LISTING_CHANGED'; end if;
 insert into siduo_shop_private.member_listing_events(listing_id,revision,actor,action) values(row_value.id,row_value.revision,p_actor,p_op);
 return jsonb_build_object('id',row_value.id,'status',row_value.status,'revision',row_value.revision);
end $$;
