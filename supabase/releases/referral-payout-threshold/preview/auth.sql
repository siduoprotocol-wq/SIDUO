-- Isolated preview only. One outstanding challenge per signer and role.
begin;
create schema reward_qa;
revoke all on schema reward_qa from public, anon, authenticated, service_role;
create table reward_qa.challenges (
 actor text check(actor ~ '^0x[0-9a-f]{40}$'),
 role text check(role in ('admin','member')),
 nonce text not null check(nonce ~ '^[a-f0-9]{64}$'),
 expires bigint not null, primary key(actor,role)
);
create table reward_qa.sessions (
 digest text primary key check(digest ~ '^[a-f0-9]{64}$'),
 actor text not null, role text not null, expires bigint not null
);
revoke all on all tables in schema reward_qa from public, anon, authenticated, service_role;
alter table reward_qa.challenges enable row level security;
alter table reward_qa.sessions enable row level security;

create function public.reward_qa_auth(op text, arg jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
 a text:=arg->>'actor'; r text:=arg->>'role'; n text:=arg->>'nonce';
 d text:=arg->>'tokenDigest'; e bigint:=(arg->>'expiresAt')::bigint;
 ms bigint:=floor(extract(epoch from clock_timestamp())*1000);
begin
 if op='issue' and e between ms+1 and ms+125000 then
   insert into reward_qa.challenges values(a,r,n,e)
   on conflict(actor,role) do update set nonce=excluded.nonce, expires=excluded.expires;
   return 'true'::jsonb;
 elsif op='load' then
   return (select jsonb_build_object('actor',actor,'role',role,'nonce',nonce,'expiresAt',expires)
     from reward_qa.challenges where actor=a and role=r and nonce=n and expires>ms);
 elsif op='activate' then
   delete from reward_qa.challenges where actor=a and role=r and nonce=n
     and expires>extract(epoch from clock_timestamp())*1000;
   if not found then return 'false'::jsonb; end if;
   delete from reward_qa.sessions where expires<=ms;
   insert into reward_qa.sessions values(d,a,r,ms+600000);
   return 'true'::jsonb;
 elsif op='session' then
   return (select jsonb_build_object('actor',actor,'role',role,'expiresAt',expires)
     from reward_qa.sessions where digest=d and expires>ms);
 end if;
 raise exception 'INVALID_PREVIEW_OPERATION';
end $$;
revoke all on function public.reward_qa_auth(text,jsonb) from public,anon,authenticated;
grant execute on function public.reward_qa_auth(text,jsonb) to service_role;
commit;
