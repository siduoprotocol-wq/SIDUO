create function public.super_admin_wallet_control(p_actor text,p_action text,p_target text,p_nonce text,p_issued_at timestamptz)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare actor_role text; existing public.admin_wallets%rowtype; answer jsonb; now_at timestamptz;
begin
 if p_actor is null or p_actor !~ '^0x[a-f0-9]{40}$'
  or p_nonce is null or p_nonce !~ '^[a-f0-9]{32}$'
  or p_issued_at is null or not isfinite(p_issued_at) 
  or p_action is null or p_action not in ('own_role','list_roles','enable_admin','disable_admin') then raise exception 'ROLE_INPUT'; end if;
 select role into actor_role from public.admin_wallets where wallet_address=p_actor and is_active for share;
 if not found then raise exception 'ADMIN_REQUIRED'; end if;
 if p_action<>'own_role' and actor_role<>'super_admin' then raise exception 'SUPER_ADMIN_REQUIRED'; end if;
 if p_action in ('own_role','list_roles') and p_target is not null then raise exception 'ROLE_INPUT'; end if;
 if p_action in ('enable_admin','disable_admin') then
  if p_target is null or p_target !~ '^0x[a-f0-9]{40}$' or p_target=p_actor or p_target='0x'||repeat('0',40) then raise exception 'ROLE_INPUT'; end if;
  -- Serialize target creation across casing variants. Refuse legacy duplicates.
  perform pg_advisory_xact_lock(hashtextextended('siduo-admin-wallet:'||p_target,0));
 end if;
 now_at:=clock_timestamp();
 if p_issued_at<=now_at-interval '120 seconds' or p_issued_at>now_at+interval '15 seconds' then raise exception 'REVIEW_EXPIRED'; end if;
 if p_action='own_role' then return jsonb_build_object('role',actor_role); end if;
 insert into public.admin_audit_log(admin_wallet,action,registration_id,details,created_at)
 values(p_actor,'admin_permissions_'||p_action,null,jsonb_build_object('review_nonce',p_nonce,'issued_at',p_issued_at,'target',p_target),now_at);
 if p_action='list_roles' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.role,x.wallet_address),'[]'::jsonb) into answer
   from (select wallet_address,role,is_active,created_at from public.admin_wallets order by role desc,wallet_address limit 100) x;
  return jsonb_build_object('wallets',answer,'history',(
   select coalesce(jsonb_agg(to_jsonb(h) order by h.created_at desc),'[]'::jsonb) from
    (select admin_wallet,action,details->>'target' as target,created_at from public.admin_audit_log
     where action in ('admin_permissions_enable_admin','admin_permissions_disable_admin') order by created_at desc limit 50) h));
 end if;
 if (select count(*) from public.admin_wallets where lower(wallet_address)=p_target)>1 then raise exception 'ROLE_CONFLICT'; end if;
 select * into existing from public.admin_wallets where lower(wallet_address)=p_target for update;
 if found then
  if existing.role<>'admin' then raise exception 'SUPER_ADMIN_PROTECTED'; end if;
  update public.admin_wallets set is_active=(p_action='enable_admin') where wallet_address=existing.wallet_address and role='admin';
 elsif p_action='enable_admin' then
  insert into public.admin_wallets(wallet_address,role,is_active) values(p_target,'admin',true)
    on conflict do nothing;
  if not found then raise exception 'ROLE_CONFLICT'; end if;
 else raise exception 'ROLE_NOT_FOUND';
 end if;
 return jsonb_build_object('wallet',p_target,'role','admin','active',p_action='enable_admin');
exception when unique_violation then raise exception 'REVIEW_CONFLICT';
end $$;
revoke all on function public.super_admin_wallet_control(text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.super_admin_wallet_control(text,text,text,text,timestamptz) to service_role;
