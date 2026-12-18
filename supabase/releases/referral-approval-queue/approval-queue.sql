-- Candidate only. Produces pending work; never sets an amount, signs, or transfers.
create table siduo_member_internal.referral_approval_queue (
  invitee_id uuid primary key references public.registrations(id),
  invite_id uuid not null unique references public.registration_invites(id),
  inviter_id uuid not null references public.registrations(id),
  queued_at timestamptz not null default pg_catalog.clock_timestamp(),
  check (invitee_id <> inviter_id)
);
alter table siduo_member_internal.referral_approval_queue enable row level security;
revoke all on siduo_member_internal.referral_approval_queue from public,anon,authenticated,service_role;

create function siduo_member_internal.enqueue_referral_on_approval()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  insert into siduo_member_internal.referral_approval_queue(invitee_id,invite_id,inviter_id)
  select new.id, new.invite_id, m.id
  from siduo_member_internal.referral_issues f
  join public.registrations m on m.id=f.registration_id
  where f.invite_id=new.invite_id and new.chain_id=56 and m.chain_id=56
    and m.status in ('approved','paid') and m.id<>new.id
    and pg_catalog.lower(m.wallet_address)<>pg_catalog.lower(new.wallet_address)
  on conflict do nothing;
  return new;
end
$$;
revoke all on function siduo_member_internal.enqueue_referral_on_approval() from public,anon,authenticated,service_role;
create trigger siduo_queue_referral_on_approval
after update of status on public.registrations
for each row when (old.status='pending' and new.status='approved')
execute function siduo_member_internal.enqueue_referral_on_approval();
