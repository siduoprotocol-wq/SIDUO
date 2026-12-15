-- Empty, disposable PostgreSQL 17 only. No production data or credentials.
-- Fail on existing objects. Model only the objects required by the two migrations.
do $$
begin
  if current_database() <> 'siduo_registration_test' then
    raise exception 'Expected a disposable siduo_registration_test database';
  end if;
end $$;

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  wallet_address text not null unique,
  chain_id integer not null check (chain_id = 56),
  status text not null default 'pending' check (status in ('pending','approved','rejected','paid')),
  reward_amount numeric not null default 10 check (reward_amount > 0),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz, reviewed_by text, review_note text,
  updated_at timestamptz not null default now()
);
create table public.wallet_challenges (
  wallet_address text primary key, nonce text not null,
  message text not null, expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.registrations enable row level security;
alter table public.wallet_challenges enable row level security;

-- The second migration alters two existing functions. Their implementations
-- are not part of these migrations. Stub the signatures, fail if called.
create function public.issue_wallet_challenge(text,text,text,timestamptz)
returns void language plpgsql security definer as $$
begin raise exception 'issue stub'; end $$;
create function public.consume_wallet_challenge(text,text)
returns table(message text, valid boolean) language plpgsql security definer as $$
begin raise exception 'consume stub'; end $$;
