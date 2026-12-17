-- Extension to the local shop foundation. No public route and no live deployment.
create function siduo_shop_private.inventory(wallet text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform siduo_shop_private.require_admin(wallet);
 return (select coalesce(jsonb_agg(to_jsonb(p) order by p.sku),'[]'::jsonb) from (
   select sku,title,available,is_active from siduo_shop_private.products order by sku limit 100
 ) p);
end $$;
revoke all on function siduo_shop_private.inventory(text) from public,anon,authenticated;
grant execute on function siduo_shop_private.inventory(text) to service_role;
