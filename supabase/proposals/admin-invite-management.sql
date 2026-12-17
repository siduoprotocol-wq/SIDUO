-- Draft: apply on an isolated database before enabling the admin invite ledger.
create function siduo_admin_internal.manage_invites(
  p_admin text, p_action text, p_invite_id uuid, p_nonce text, p_issued_at timestamptz
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare result jsonb; now_at timestamptz;
begin
  if p_admin is null or p_admin !~ '^0x[a-f0-9]{40}$'
     or p_nonce is null or p_nonce !~ '^[0-9a-f]{32}$' or p_issued_at is null
     or not isfinite(p_issued_at) or p_action is null or p_action not in ('invite_list','invite_revoke')
     or ((p_action='invite_list') <> (p_invite_id is null)) then
    raise exception 'INVITE_MANAGEMENT_INVALID';
  end if;
  perform 1 from public.admin_wallets where wallet_address=p_admin and is_active
    and role in ('admin','super_admin') for share;
  if not found then raise exception 'ADMIN_REQUIRED'; end if;
  now_at:=clock_timestamp();
  if p_issued_at<=now_at-interval '120 seconds' or p_issued_at>now_at+interval '15 seconds' then
    raise exception 'REVIEW_EXPIRED';
  end if;
  if p_action='invite_revoke' then
    update public.registration_invites set is_active=false
      where id=p_invite_id and is_active and used_count=0 and (expires_at is null or expires_at>clock_timestamp())
      returning jsonb_build_object('id',id,'state','revoked') into result;
    if not found then raise exception 'REVIEW_CONFLICT'; end if;
  else
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]'::jsonb) into result
    from (select id,created_at,expires_at,used_count,max_uses,
                 case when used_count>0 then 'used' when not is_active then 'revoked'
                      when expires_at<=now_at then 'expired' else 'unused' end as state,
                 (is_active and used_count=0 and (expires_at is null or expires_at>now_at)) as revocable
          from public.registration_invites order by created_at desc,id desc limit 50) q;
  end if;
  if p_issued_at<=clock_timestamp()-interval '120 seconds' then raise exception 'REVIEW_EXPIRED'; end if;
  insert into public.admin_audit_log(admin_wallet,action,registration_id,details)
    values(p_admin,'member_'||p_action,null,
      jsonb_build_object('review_nonce',p_nonce,'issued_at',p_issued_at,'invite_id',p_invite_id));
  return result;
exception when unique_violation then raise exception 'REVIEW_CONFLICT';
end $$;
revoke all on function siduo_admin_internal.manage_invites(text,text,uuid,text,timestamptz) from public,anon,authenticated;
grant execute on function siduo_admin_internal.manage_invites(text,text,uuid,text,timestamptz) to service_role;

create function public.manage_member_invites(
  p_admin text, p_action text, p_invite_id uuid, p_nonce text, p_issued_at timestamptz
) returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select siduo_admin_internal.manage_invites(p_admin,p_action,p_invite_id,p_nonce,p_issued_at)
$$;
revoke all on function public.manage_member_invites(text,text,uuid,text,timestamptz) from public,anon,authenticated;
grant execute on function public.manage_member_invites(text,text,uuid,text,timestamptz) to service_role;
