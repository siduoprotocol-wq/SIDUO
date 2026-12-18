create function public.member_own_invitation_history(p_wallet text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare owner uuid; result jsonb;
begin
 if p_wallet is null or p_wallet !~ '^0x[a-f0-9]{40}$' then raise exception 'INVALID_MEMBER'; end if;
 select id into owner from public.registrations where wallet_address=p_wallet and chain_id=56 and status in ('approved','paid') for share;
 if not found then raise exception 'MEMBER_REQUIRED'; end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into result
 from (
   select f.created_at,i.expires_at,
     case when i.used_count>0 then 'used' when not i.is_active then 'revoked'
      when i.expires_at<=clock_timestamp() then 'expired' else 'active' end as state,
     case when r.status='paid' then 'approved' else r.status end as application_status
    from siduo_member_internal.referral_issues f join public.registration_invites i on i.id=f.invite_id
    left join lateral (select status from public.registrations q where q.invite_id=i.id and q.chain_id=56 order by q.created_at desc,q.id limit 1) r on true
    where f.registration_id=owner order by f.created_at desc,f.invite_id limit 50
 ) x;
 return result;
end $$;
revoke all on function public.member_own_invitation_history(text) from public,anon,authenticated;
grant execute on function public.member_own_invitation_history(text) to service_role;
