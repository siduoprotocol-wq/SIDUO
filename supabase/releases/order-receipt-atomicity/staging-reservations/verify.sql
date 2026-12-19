-- Read-only post-install assertions before any grants, data import or rollout.
do $verify$
begin
 if obj_description('siduo_catalog_checkout'::regnamespace,'pg_namespace')
      is distinct from 'SIDUO isolated staging reservations v1'
    or not exists(select 1 from siduo_catalog_checkout.control where not enabled)
    or exists(select 1 from siduo_catalog_checkout.assets)
    or exists(select 1 from siduo_catalog_checkout.policies)
    or exists(select 1 from siduo_catalog_checkout.inventory)
    or exists(select 1 from siduo_catalog_checkout.order_holds)
 then raise exception 'Expected a fresh, closed install'; end if;
 if exists(select 1 from pg_class where relnamespace='siduo_catalog_checkout'::regnamespace
            and relkind='r' and not relrowsecurity)
    or exists(select 1 from pg_roles r where r.rolname in ('anon','authenticated','service_role','authenticator')
       and (has_schema_privilege(r.oid,'siduo_catalog_checkout','USAGE')
         or exists(select 1 from pg_proc p where p.pronamespace='siduo_catalog_checkout'::regnamespace
           and has_function_privilege(r.oid,p.oid,'EXECUTE'))))
 then raise exception 'Unexpected API permissions or missing RLS'; end if;
end
$verify$;
