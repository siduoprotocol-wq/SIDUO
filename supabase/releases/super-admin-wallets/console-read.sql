create or replace function public.admin_console_snapshot(p_admin text,p_view text,p_nonce text,p_issued_at timestamptz)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare actor_role text; result jsonb;
begin
 if p_admin is null or p_admin !~ '^0x[a-f0-9]{40}$' or p_view is null or p_view not in ('stats','audit')
   or p_nonce is null or p_nonce !~ '^[0-9a-f]{32}$' or p_issued_at is null or not isfinite(p_issued_at)
   then raise exception 'ROLE_INPUT'; end if;
 select role into actor_role from public.admin_wallets where wallet_address=p_admin and is_active for share;
 if not found then raise exception 'ADMIN_REQUIRED'; end if;
 if p_view='audit' and actor_role<>'super_admin' then raise exception 'SUPER_ADMIN_REQUIRED'; end if;
 if p_issued_at<=clock_timestamp()-interval '120 seconds' or p_issued_at>clock_timestamp()+interval '15 seconds'
   then raise exception 'REVIEW_EXPIRED'; end if;
 insert into public.admin_audit_log(admin_wallet,action,registration_id,details)
   values(p_admin,'admin_console_'||p_view,null,jsonb_build_object('review_nonce',p_nonce,'issued_at',p_issued_at));
 if p_view='stats' then
   select jsonb_build_object('requests',count(*),'pending',count(*) filter(where status='pending'),
      'approved',count(*) filter(where status in ('approved','paid')),
      'rejected',count(*) filter(where status='rejected')) into result
    from public.registrations where chain_id=56;
   return jsonb_build_object('counts',result,'checked_at',clock_timestamp());
 end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id desc),'[]'::jsonb) into result from
  (select id,admin_wallet,action,created_at from public.admin_audit_log
   where action in ('member_queue','member_approve','member_reject','member_directory','member_invite_issue','member_invite_list','member_invite_revoke','admin_permissions_enable_admin','admin_permissions_disable_admin','member_announcement_save','member_announcement_publish','member_announcement_archive','referral_reward_confirm_verified_receipt')
   order by created_at desc,id desc limit 50) x;
 return jsonb_build_object('events',result);
exception when unique_violation then raise exception 'REVIEW_CONFLICT';
end $$;
revoke all on function public.admin_console_snapshot(text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.admin_console_snapshot(text,text,text,timestamptz) to service_role;
