-- Exact original v48-compatible read function definition, obtained read-only.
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
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.application_at desc),'[]'::jsonb)
 from (select r.created_at as application_at,
 case when r.status in ('approved','paid') then 'approved' when r.status='pending' then 'pending' when r.status='rejected' then 'rejected' else 'unknown' end as status
 from public.registrations r where r.chain_id=56 and r.id<>owner_id
 and exists(select 1 from siduo_member_internal.referral_issues f where f.registration_id=owner_id and f.invite_id=r.invite_id)
 order by r.created_at desc,r.id limit 50) x);
end $function$;
COMMIT;
