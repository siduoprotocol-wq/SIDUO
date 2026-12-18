create table siduo_shop_private.member_listings (
 id uuid primary key,
 owner_id uuid not null references public.registrations(id),
 title text not null check (char_length(title) between 1 and 100 and title=btrim(title) and title !~ '[[:cntrl:]]'),
 description text not null check (char_length(description) between 1 and 500 and description=btrim(description) and description !~ '[[:cntrl:]]'),
 status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
 revision int not null default 1 check (revision > 0),
 updated_at timestamptz not null default clock_timestamp()
);
create index member_listings_owner_idx on siduo_shop_private.member_listings(owner_id,updated_at desc,id);
create index member_listings_status_idx on siduo_shop_private.member_listings(status,updated_at desc,id);
create table siduo_shop_private.member_listing_events (
 listing_id uuid not null references siduo_shop_private.member_listings(id),
 revision int not null,
 actor text not null,
 action text not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key (listing_id,revision)
);
alter table siduo_shop_private.member_listings enable row level security;
alter table siduo_shop_private.member_listing_events enable row level security;
revoke all on siduo_shop_private.member_listings,siduo_shop_private.member_listing_events from public,anon,authenticated,service_role;
create function siduo_shop_private.member_listing_request(p_actor text,p_op text,p_args jsonb,p_nonce text,p_issued_at timestamptz)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare mid uuid; item uuid; ver int; title_value text; description_value text; outcome text; row_value siduo_shop_private.member_listings%rowtype; result jsonb;
begin
 if p_actor is null or p_actor !~ '^0x[a-f0-9]{40}$' or p_nonce is null or p_nonce !~ '^[a-f0-9]{32}$'
   or p_issued_at is null or not isfinite(p_issued_at)
   or p_issued_at<=clock_timestamp()-interval '120 seconds' or p_issued_at>clock_timestamp()+interval '15 seconds'
   or jsonb_typeof(p_args) is distinct from 'array' then raise exception 'SHOP_SIGNATURE_INVALID'; end if;
 if p_op in ('listing_admin_view','listing_review') then perform siduo_shop_private.require_admin(p_actor);
 elsif p_op in ('listing_member_view','listing_save','listing_withdraw') then mid:=siduo_shop_private.member_id(p_actor,p_op<>'listing_member_view');
 else raise exception 'SHOP_INPUT_INVALID'; end if;
 if p_issued_at<=clock_timestamp()-interval '120 seconds' then raise exception 'SHOP_SIGNATURE_INVALID'; end if;
 insert into siduo_shop_private.signed_requests(actor,nonce) values(p_actor,p_nonce) on conflict do nothing;
 if not found then raise exception 'SHOP_SIGNATURE_REPLAY'; end if;
 if p_op in ('listing_member_view','listing_admin_view') then
   if jsonb_array_length(p_args)<>0 then raise exception 'SHOP_INPUT_INVALID'; end if;
   if p_op='listing_admin_view' then
     select coalesce(jsonb_agg(to_jsonb(x) order by x.updated_at,x.id),'[]'::jsonb) into result
       from (select id,title,description,status,revision,updated_at from siduo_shop_private.member_listings where status='pending' order by updated_at,id limit 50) x;
     return jsonb_build_object('queue',result);
   end if;
   select coalesce(jsonb_agg(to_jsonb(x) order by x.updated_at desc,x.id),'[]'::jsonb) into result
     from (select id,title,description,status,revision,updated_at from siduo_shop_private.member_listings where owner_id=mid order by updated_at desc,id limit 50) x;
   return jsonb_build_object('mine',result,'catalog',(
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
     where id=item and revision=ver and status='pending' returning * into row_value;
 end if;
 if not found then raise exception 'LISTING_CHANGED'; end if;
 insert into siduo_shop_private.member_listing_events(listing_id,revision,actor,action) values(row_value.id,row_value.revision,p_actor,p_op);
 return jsonb_build_object('id',row_value.id,'status',row_value.status,'revision',row_value.revision);
end $$;
revoke all on function siduo_shop_private.member_listing_request(text,text,jsonb,text,timestamptz) from public,anon,authenticated;
grant execute on function siduo_shop_private.member_listing_request(text,text,jsonb,text,timestamptz) to service_role;
create function public.member_listing_request(p_actor text,p_op text,p_args jsonb,p_nonce text,p_issued_at timestamptz)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
 select siduo_shop_private.member_listing_request(p_actor,p_op,p_args,p_nonce,p_issued_at)
$$;
revoke all on function public.member_listing_request(text,text,jsonb,text,timestamptz) from public,anon,authenticated;
grant execute on function public.member_listing_request(text,text,jsonb,text,timestamptz) to service_role;
