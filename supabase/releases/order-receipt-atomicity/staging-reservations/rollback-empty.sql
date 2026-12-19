-- Only for an unused install. Keep all records if activation has occurred.
begin;
set local search_path=pg_catalog;
set local lock_timeout='3s';
set local statement_timeout='30s';
lock table siduo_catalog_checkout.control, siduo_catalog_checkout.assets,
 siduo_catalog_checkout.policies, siduo_catalog_checkout.inventory,
 siduo_catalog_checkout.order_holds in access exclusive mode;
do $guard$
begin
 if obj_description('siduo_catalog_checkout'::regnamespace,'pg_namespace')
     is distinct from 'SIDUO isolated staging reservations v1'
   or not exists(select 1 from siduo_catalog_checkout.control where not enabled)
   or exists(select 1 from siduo_catalog_checkout.assets)
   or exists(select 1 from siduo_catalog_checkout.policies)
   or exists(select 1 from siduo_catalog_checkout.inventory)
   or exists(select 1 from siduo_catalog_checkout.order_holds)
 then raise exception 'Rollback refused. Preserve state and reconcile'; end if;
end
$guard$;
drop function siduo_catalog_checkout.reserve(text,uuid,text,uuid,uuid,uuid);
drop function siduo_catalog_checkout.my_order(text,uuid);
drop function siduo_catalog_checkout.expire_due(int);
drop function siduo_catalog_checkout.offer(text,uuid,text);
drop function siduo_catalog_checkout.configure(text,uuid,int,uuid,text,text,int);
drop function siduo_catalog_checkout.my_policy(text,uuid);
drop view siduo_catalog_checkout.visible;
drop table siduo_catalog_checkout.order_holds;
drop table siduo_catalog_checkout.policies;
drop table siduo_catalog_checkout.inventory;
drop table siduo_catalog_checkout.assets;
drop function siduo_catalog_checkout.rotate_asset();
drop table siduo_catalog_checkout.control;
drop schema siduo_catalog_checkout restrict;
commit;
