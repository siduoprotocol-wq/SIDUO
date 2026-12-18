-- Stage this table and the functions only after separately approving the handoff test.
create table siduo_shop_private.member_shop_handoffs (
 wallet text primary key check (wallet ~ '^0x[0-9a-f]{40}$'),
 digest text not null check (digest ~ '^[0-9a-f]{64}$'),
 started_ms bigint not null,
 expires_at timestamptz not null
);
alter table siduo_shop_private.member_shop_handoffs enable row level security;
revoke all on siduo_shop_private.member_shop_handoffs from public, anon, authenticated, service_role;

-- Keep the privileged membership lookup private. The only API-visible routines
-- are invoker wrappers, callable exclusively through the trusted edge runtime.
create function siduo_shop_private.member_shop_handoff_issue(p_wallet text, p_digest text, p_started_ms bigint)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare now_ms bigint := floor(extract(epoch from clock_timestamp())*1000)::bigint;
begin
 if p_started_ms is null or p_started_ms>now_ms or p_started_ms<=now_ms-86400000 then return false; end if;
 if p_wallet is null or p_wallet !~ '^0x[0-9a-f]{40}$' or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then
  return false;
 end if;
 if siduo_shop_private.member_id(p_wallet,false) is null then return false; end if;
 insert into siduo_shop_private.member_shop_handoffs(wallet,digest,started_ms,expires_at)
 values(p_wallet,p_digest,p_started_ms,clock_timestamp()+interval '30 seconds')
 on conflict(wallet) do update set digest=excluded.digest, started_ms=excluded.started_ms, expires_at=excluded.expires_at;
 return true;
end $$;

create function siduo_shop_private.member_shop_handoff_take(p_wallet text, p_digest text)
returns bigint language plpgsql security definer set search_path=pg_catalog as $$
declare started bigint;
begin
 if p_wallet is null or p_wallet !~ '^0x[0-9a-f]{40}$' or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then
  return null;
 end if;
 -- Recheck current membership, not only the source token or issuance-time state.
 if siduo_shop_private.member_id(p_wallet,false) is null then return null; end if;
 delete from siduo_shop_private.member_shop_handoffs
 where wallet=p_wallet and digest=p_digest and expires_at>clock_timestamp()
 returning started_ms into started;
 return started;
end $$;

revoke all on function siduo_shop_private.member_shop_handoff_issue(text,text,bigint) from public, anon, authenticated;
revoke all on function siduo_shop_private.member_shop_handoff_take(text,text) from public, anon, authenticated;
grant execute on function siduo_shop_private.member_shop_handoff_issue(text,text,bigint) to service_role;
grant execute on function siduo_shop_private.member_shop_handoff_take(text,text) to service_role;

create function public.member_shop_handoff_issue(p_wallet text,p_digest text,p_started_ms bigint)
returns boolean language sql security invoker set search_path=pg_catalog as $$
 select siduo_shop_private.member_shop_handoff_issue(p_wallet,p_digest,p_started_ms);
$$;
create function public.member_shop_handoff_take(p_wallet text,p_digest text)
returns bigint language sql security invoker set search_path=pg_catalog as $$
 select siduo_shop_private.member_shop_handoff_take(p_wallet,p_digest);
$$;

revoke all on function public.member_shop_handoff_issue(text,text,bigint) from public, anon, authenticated;
revoke all on function public.member_shop_handoff_take(text,text) from public, anon, authenticated;
grant execute on function public.member_shop_handoff_issue(text,text,bigint) to service_role;
grant execute on function public.member_shop_handoff_take(text,text) to service_role;
