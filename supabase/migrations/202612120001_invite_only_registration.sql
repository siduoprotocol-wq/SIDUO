-- SIDUO invite-only registration flow
-- Apply only after review on a non-production Supabase branch.

create table if not exists public.registration_invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[a-f0-9]{64}$'),
  max_uses integer not null default 1 check (max_uses > 0),
  used_count integer not null default 0 check (used_count >= 0 and used_count <= max_uses),
  is_active boolean not null default true,
  expires_at timestamptz,
  created_by text,
  created_at timestamptz not null default now()
);

alter table public.registrations
  add column if not exists invite_id uuid
  references public.registration_invites(id);

alter table public.registration_invites enable row level security;

revoke all on public.registration_invites from anon, authenticated;
grant select, insert, update, delete on public.registration_invites to service_role;

create or replace function public.complete_wallet_registration(
  p_wallet text,
  p_nonce text,
  p_invite_code_hash text
)
returns table (
  registration_id uuid,
  status text,
  reward_amount numeric,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_challenge public.wallet_challenges%rowtype;
  v_invite_id uuid;
  v_registration public.registrations%rowtype;
begin
  if lower(p_wallet) !~ '^0x[a-f0-9]{40}$'
     or p_nonce is null or length(p_nonce) > 100
     or p_invite_code_hash is null
     or p_invite_code_hash !~ '^[a-f0-9]{64}
    raise exception 'INVALID_REGISTRATION_INPUT';
  end if;

  select * into v_challenge
  from public.wallet_challenges
  where wallet_address = lower(p_wallet)
  for update;

  if not found
     or v_challenge.nonce <> p_nonce
     or v_challenge.expires_at <= now() then
    raise exception 'CHALLENGE_INVALID_OR_EXPIRED';
  end if;

  update public.registration_invites
  set used_count = used_count + 1
  where code_hash = p_invite_code_hash
    and is_active = true
    and used_count < max_uses
    and (expires_at is null or expires_at > now())
  returning id into v_invite_id;

  if v_invite_id is null then
    raise exception 'INVITE_INVALID_OR_EXHAUSTED';
  end if;

  delete from public.wallet_challenges
  where wallet_address = lower(p_wallet);

  insert into public.registrations (
    wallet_address, chain_id, status, reward_amount, invite_id
  ) values (
    lower(p_wallet), 56, 'pending', 10, v_invite_id
  )
  returning * into v_registration;

  return query select
    v_registration.id,
    v_registration.status,
    v_registration.reward_amount,
    v_registration.created_at;
exception
  when unique_violation then
    raise exception 'WALLET_ALREADY_REGISTERED';
end;
$$;

revoke all on function public.complete_wallet_registration(text, text, text) from public, anon, authenticated;
grant execute on function public.complete_wallet_registration(text, text, text) to service_role;
 then
    raise exception 'INVALID_REGISTRATION_INPUT';
  end if;

  select * into v_challenge
  from public.wallet_challenges
  where wallet_address = lower(p_wallet)
  for update;

  if not found
     or v_challenge.nonce <> p_nonce
     or v_challenge.expires_at <= now() then
    raise exception 'CHALLENGE_INVALID_OR_EXPIRED';
  end if;

  update public.registration_invites
  set used_count = used_count + 1
  where code_hash = p_invite_code_hash
    and is_active = true
    and used_count < max_uses
    and (expires_at is null or expires_at > now())
  returning id into v_invite_id;

  if v_invite_id is null then
    raise exception 'INVITE_INVALID_OR_EXHAUSTED';
  end if;

  delete from public.wallet_challenges
  where wallet_address = lower(p_wallet);

  insert into public.registrations (
    wallet_address, chain_id, status, reward_amount, invite_id
  ) values (
    lower(p_wallet), 56, 'pending', 10, v_invite_id
  )
  returning * into v_registration;

  return query select
    v_registration.id,
    v_registration.status,
    v_registration.reward_amount,
    v_registration.created_at;
exception
  when unique_violation then
    raise exception 'WALLET_ALREADY_REGISTERED';
end;
$$;

revoke all on function public.complete_wallet_registration(text, text, text) from public, anon, authenticated;
grant execute on function public.complete_wallet_registration(text, text, text) to service_role;
