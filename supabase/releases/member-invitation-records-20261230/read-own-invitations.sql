-- Candidate only: extends the existing member-scoped read RPC's existing JSON
-- shape. This is not a migration to grant, spend, or issue any reward.
-- Preserve existing SECURITY DEFINER identity, namespace, signature and ACL.
BEGIN;
CREATE OR REPLACE FUNCTION siduo_member_internal.read_own_invitation_applications(p_wallet text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
declare owner_id uuid;
begin
 if p_wallet is null or p_wallet !~ '^0x[0-9a-f]{40}$' then raise exception 'INVALID_MEMBER'; end if;
 select r.id into owner_id from public.registrations r where r.wallet_address=p_wallet and r.chain_id=56 and r.status in ('approved','paid');
 if not found then raise exception 'MEMBER_REQUIRED'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.application_at desc,x.wallet_mask),'[]'::jsonb)
 from (
   select r.created_at as application_at,
     case when r.status in ('approved','paid') then 'approved' when r.status='pending' then 'pending' when r.status='rejected' then 'rejected' else 'unknown' end as status,
     case when lower(r.wallet_address)~'^0x[0-9a-f]{40}$'
       then left(lower(r.wallet_address),6)||'…'||right(lower(r.wallet_address),4) else null end as wallet_mask,
     case when g.source_id is not null then 'granted_credit_only'
       when r.status='pending' then 'awaiting_review'
       when r.status='rejected' then 'not_granted'
       when r.status not in ('approved','paid') then 'unavailable'
       when e.id is not null and e.reported_at is not null then 'historical_record_only'
       when e.id is not null then 'awaiting_record'
       else 'no_credit_record' end as reward_state,
     g.amount_raw::text as reward_granted_raw,
     case when g.source_id is null and e.id is not null and e.reported_at is null and r.status in ('approved','paid')
       then trunc(e.amount*1e18)::text else null end as reward_expected_raw
   from public.registrations r
   left join siduo_member_internal.reward_campaign_entries e
     on e.registration_id=r.id and e.kind='invite' and e.recipient=p_wallet and e.qualifier_wallet=r.wallet_address
   left join siduo_reward_credits.grants g
     on g.source_id=e.id and g.kind='invite' and g.registration_id=r.id and g.beneficiary=owner_id
     and g.amount_raw=e.amount*1e18
   where r.chain_id=56 and r.id<>owner_id
     and exists(select 1 from siduo_member_internal.referral_issues f where f.registration_id=owner_id and f.invite_id=r.invite_id)
   order by r.created_at desc,r.id limit 50
 ) x);
end $function$;

-- Verify the deployed grants are still restrictive. Roll back if unexpected.
DO $acl$
BEGIN
 IF has_function_privilege('anon','siduo_member_internal.read_own_invitation_applications(text)','EXECUTE')
 OR has_function_privilege('authenticated','siduo_member_internal.read_own_invitation_applications(text)','EXECUTE')
 OR has_function_privilege('anon','public.member_own_invitation_history(text)','EXECUTE')
 OR has_function_privilege('authenticated','public.member_own_invitation_history(text)','EXECUTE')
 OR NOT has_function_privilege('service_role','siduo_member_internal.read_own_invitation_applications(text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.member_own_invitation_history(text)','EXECUTE')
 THEN RAISE EXCEPTION 'MEMBER_INVITE_ACL_UNEXPECTED'; END IF;
END $acl$;
COMMIT;
