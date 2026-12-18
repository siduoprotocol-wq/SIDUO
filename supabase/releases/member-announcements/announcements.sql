begin;
create table public.member_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  content text not null check (char_length(content) between 1 and 4000),
  state text not null default 'draft' check (state in ('draft','published','archived')),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default clock_timestamp(),
  published_at timestamptz,
  check (state <> 'published' or published_at is not null)
);
alter table public.member_announcements enable row level security;
revoke all on table public.member_announcements from public,anon,authenticated,service_role;
create index member_announcements_feed on public.member_announcements(published_at desc,id desc) where state='published';

create function public.admin_member_announcements(
  p_actor text,p_action text,p_id uuid,p_revision integer,p_title text,p_content text,p_nonce text
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare item public.member_announcements%rowtype; items jsonb; role_name text;
begin
  if p_actor is null or p_actor !~ '^0x[a-f0-9]{40}$'
     or p_action is null or p_action not in ('list','save','publish','archive')
     or p_nonce is null or p_nonce !~ '^[0-9a-f]{32}$' then
    raise exception 'ANNOUNCEMENT_INPUT';
  end if;
  select role into role_name from public.admin_wallets where wallet_address=p_actor and is_active for share;
  if role_name is distinct from 'super_admin' then raise exception 'SUPER_ADMIN_REQUIRED'; end if;
  if p_action='list' then
    select coalesce(jsonb_agg(to_jsonb(a) order by a.updated_at desc,a.id desc),'[]'::jsonb) into items
      from (select * from public.member_announcements order by updated_at desc,id desc limit 50) a;
    return items;
  end if;

  if p_action='save' then
    if p_title is null or p_content is null or p_title !~ '[^[:space:]]' or p_content !~ '[^[:space:]]'
       or char_length(p_title)>120 or char_length(p_content)>4000 then raise exception 'ANNOUNCEMENT_INPUT'; end if;
    if p_id is null and p_revision is null then
      insert into public.member_announcements(title,content) values(p_title,p_content) returning * into item;
    else
      update public.member_announcements set title=p_title,content=p_content,revision=revision+1,updated_at=clock_timestamp()
        where id=p_id and revision=p_revision and state='draft' returning * into item;
    end if;
  elsif p_action='publish' then
    update public.member_announcements set state='published',published_at=clock_timestamp(),updated_at=clock_timestamp(),revision=revision+1
      where id=p_id and revision=p_revision and state='draft' returning * into item;
  else
    update public.member_announcements set state='archived',updated_at=clock_timestamp(),revision=revision+1
      where id=p_id and revision=p_revision and state in ('draft','published') returning * into item;
  end if;
  if item.id is null then raise exception 'ANNOUNCEMENT_CONFLICT'; end if;
  insert into public.admin_audit_log(admin_wallet,action,registration_id,details)
    values(p_actor,'member_announcement_'||p_action,null,jsonb_build_object('review_nonce',p_nonce,'announcement_id',item.id,'revision',item.revision));
  return to_jsonb(item);
exception when unique_violation then raise exception 'ANNOUNCEMENT_CONFLICT';
end $$;

create function public.member_announcements_feed(p_member text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare items jsonb;
begin
  if p_member is null or p_member !~ '^0x[a-f0-9]{40}$' or not exists (
    select 1 from public.registrations where wallet_address=p_member and chain_id=56 and status in ('approved','paid')
  ) then raise exception 'MEMBER_REQUIRED'; end if;
  select coalesce(jsonb_agg(to_jsonb(a) order by a.published_at desc,a.id desc),'[]'::jsonb) into items
    from (select id,title,content,published_at from public.member_announcements where state='published'
          order by published_at desc,id desc limit 30) a;
  return items;
end $$;
revoke all on function public.admin_member_announcements(text,text,uuid,integer,text,text,text) from public,anon,authenticated;
revoke all on function public.member_announcements_feed(text) from public,anon,authenticated;
grant execute on function public.admin_member_announcements(text,text,uuid,integer,text,text,text) to service_role;
grant execute on function public.member_announcements_feed(text) to service_role;
commit;
