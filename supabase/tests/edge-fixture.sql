-- Test only. This runs after the migration suite in the same disposable database.
-- Stand in for the existing issuance function, which is not supplied by migrations.
do $$
begin
  if current_database() <> 'siduo_registration_test' then
    raise exception 'Refusing to modify a non-test database';
  end if;
end $$;

create or replace function public.issue_wallet_challenge(
  p_wallet text, p_nonce text, p_message text, p_expires_at timestamptz
) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  insert into public.wallet_challenges(wallet_address,nonce,message,expires_at)
  values (lower(p_wallet),p_nonce,p_message,p_expires_at)
  on conflict (wallet_address) do update set nonce=excluded.nonce,
    message=excluded.message, expires_at=excluded.expires_at;
end $$;
grant select on public.wallet_challenges to service_role;
insert into public.registration_invites(code_hash, max_uses, expires_at)
values (encode(sha256(convert_to('browser-invite','UTF8')),'hex'),1,now()+interval '1 hour'),
       (encode(sha256(convert_to('test-invite-01','UTF8')),'hex'),1,now()+interval '1 hour');
