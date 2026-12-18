-- Isolated staging-release candidate. No receipt, payout or eligibility writes.
create table siduo_shop_private.incoming_so_preview_budget (
 lane text not null check (lane in ('receipt','other')),
 subject uuid not null,
 minute bigint not null,
 consumed integer not null check (consumed > 0),
 primary key (lane, subject)
);
alter table siduo_shop_private.incoming_so_preview_budget enable row level security;
revoke all on siduo_shop_private.incoming_so_preview_budget from public,anon,authenticated,service_role;

create function public.incoming_so_preview_admit(p_actor text,p_operation text)
 returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare
 mid uuid;
 all_members constant uuid := '00000000-0000-0000-0000-000000000000';
 slot bigint := floor(extract(epoch from clock_timestamp())/60)::bigint;
 kind text;
 per_member integer;
 site_limit integer;
 accepted integer;
begin
 if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$'
    or p_operation is null or p_operation not in ('report','recent','issue','resume') then return false; end if;
 mid:=siduo_shop_private.member_id(p_actor,false);
 if mid is null or mid=all_members then return false; end if;
 if p_operation='report' then kind:='receipt'; per_member:=4; site_limit:=60;
 else kind:='other'; per_member:=16; site_limit:=240; end if;
 insert into siduo_shop_private.incoming_so_preview_budget as budget (lane,subject,minute,consumed)
 values(kind,mid,slot,1)
 on conflict (lane,subject) do update
 set minute=excluded.minute, consumed=case when budget.minute<excluded.minute then 1 else budget.consumed+1 end
 where budget.minute<excluded.minute or (budget.minute=excluded.minute and budget.consumed<per_member)
 returning consumed into accepted;
 if not found then return false; end if;
 insert into siduo_shop_private.incoming_so_preview_budget as budget (lane,subject,minute,consumed)
 values(kind,all_members,slot,1)
 on conflict (lane,subject) do update
 set minute=excluded.minute, consumed=case when budget.minute<excluded.minute then 1 else budget.consumed+1 end
 where budget.minute<excluded.minute or (budget.minute=excluded.minute and budget.consumed<site_limit)
 returning consumed into accepted;
 return found;
end $$;
revoke all on function public.incoming_so_preview_admit(text,text) from public,anon,authenticated;
grant execute on function public.incoming_so_preview_admit(text,text) to service_role;
