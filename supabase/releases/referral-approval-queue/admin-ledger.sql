-- Candidate. Invoke only after server-side verification of the current admin session;
-- p_admin is obtained from that session, never from the client request body.
create function public.admin_referral_award_page(p_admin text, p_limit integer, p_before timestamptz, p_before_id uuid)
returns table(invitee_id uuid, queued_at timestamptz, recipient_wallet text, state text, amount_raw text, tx_hash text)
language plpgsql security definer set search_path=pg_catalog as $$
begin
  if p_admin is null or p_admin !~ '^0x[a-f0-9]{40}$'
     or p_limit is null or p_limit not between 1 and 50
     or (p_before is null)<>(p_before_id is null)
     or (p_before is not null and not pg_catalog.isfinite(p_before)) then
    raise exception 'REFERRAL_PAGE_INPUT';
  end if;
  perform 1 from public.admin_wallets a
   where pg_catalog.lower(a.wallet_address)=p_admin and a.is_active and a.role in ('admin','super_admin') for share;
  if not found then raise exception 'ADMIN_REQUIRED'; end if;
  return query
  select q.invitee_id, q.queued_at,
         coalesce(r.recipient_wallet,pg_catalog.lower(m.wallet_address)),
         case when r.confirmed_at is not null and r.tx_hash is not null then 'confirmed'
              when i.status not in ('approved','paid') or m.status not in ('approved','paid') then 'blocked'
              when r.invitee_id is not null then 'prepared' else 'pending' end,
         r.amount_raw::text, r.tx_hash
  from siduo_member_internal.referral_approval_queue q
  join public.registrations m on m.id=q.inviter_id
  join public.registrations i on i.id=q.invitee_id
  left join siduo_member_internal.referral_reward_intents r
    on r.invitee_id=q.invitee_id and r.invite_id=q.invite_id and r.inviter_id=q.inviter_id
  where p_before is null or (q.queued_at,q.invitee_id)<(p_before,p_before_id)
  order by q.queued_at desc,q.invitee_id desc limit p_limit;
end
$$;
create index referral_approval_queue_page_idx
on siduo_member_internal.referral_approval_queue(queued_at desc,invitee_id desc);
revoke all on function public.admin_referral_award_page(text,integer,timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function public.admin_referral_award_page(text,integer,timestamptz,uuid) to service_role;
