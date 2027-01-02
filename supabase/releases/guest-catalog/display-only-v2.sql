-- Read-only public guest display; existing sales, stock, order paths untouched.
DO $guard$ BEGIN
 IF md5(pg_get_functiondef('public.siduo_guest_catalog_page_v1(integer,uuid)'::regprocedure)) <> '9f20495218a3e5e6bbcf7e52f050183f' OR md5(pg_get_functiondef('public.siduo_guest_catalog_cover_v1(uuid)'::regprocedure)) <> '9aa334fcba2b4436d08081674211f6cc' OR to_regprocedure('public.siduo_guest_catalog_display_page_v2(integer,uuid)') IS NOT NULL OR to_regprocedure('public.siduo_guest_catalog_display_cover_v2(uuid)') IS NOT NULL THEN RAISE EXCEPTION 'GUEST_DISPLAY_SOURCE_CHANGED'; END IF;
END $guard$;
CREATE FUNCTION public.siduo_guest_catalog_display_page_v2(p_limit integer DEFAULT 24, p_after uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT coalesce(jsonb_agg(t),'[]'::jsonb) FROM (
 SELECT jsonb_build_object(
 'id',p.publication_id,'title',p.public_title,'summary',p.public_summary,'store',p.public_store_name,
 'fulfillment',l.seller_fulfillment,'has_cover',p.cover_digest IS NOT NULL,'display_only',i.enabled IS NOT TRUE,
 'price_so',CASE WHEN l.price_so_raw>0 AND 'SO'=ANY(m.assets) AND (lp.assets IS NULL OR 'SO'=ANY(lp.assets)) THEN trim_scale(l.price_so_raw/1e18::numeric)::text ELSE NULL END,
 'price_usdt',CASE WHEN l.price_usdt_raw>0 AND 'USDT'=ANY(m.assets) AND (lp.assets IS NULL OR 'USDT'=ANY(lp.assets)) THEN trim_scale(l.price_usdt_raw/1e18::numeric)::text ELSE NULL END,
 'price_usdc',CASE WHEN l.price_usdc_raw>0 AND 'USDC'=ANY(m.assets) AND (lp.assets IS NULL OR 'USDC'=ANY(lp.assets)) THEN trim_scale(l.price_usdc_raw/1e18::numeric)::text ELSE NULL END
 ) t
 FROM siduo_guest_catalog_v1.publication p
 JOIN siduo_shop_private.member_listings l ON l.id=p.listing_id
 JOIN siduo_mall_orders.inventory i ON i.listing_id=l.id
 JOIN public.registrations r ON r.id=l.owner_id AND r.chain_id=56 AND r.status IN ('approved','paid')
 JOIN siduo_currency_draft.mall_policy m ON m.singleton
 LEFT JOIN siduo_currency_draft.listing_policy lp ON lp.listing_id=l.id
 WHERE public.siduo_optional_feature_enabled_v1('guest_catalog')
 AND p.visible AND p.seller_consented AND p.admin_approved
 AND l.status='approved' AND l.revision=p.listing_revision AND i.available>0 AND NOT siduo_phone_pilot_closed_v1.hidden(l.id) AND l.id NOT IN ('51425928-1bc0-4e91-b285-ceb18ebde3be'::uuid,'b21060e1-cea4-40cc-b7ad-c375eee5997d'::uuid)
 AND l.seller_fulfillment IN ('digital','physical')
 AND (p_after IS NULL OR p.publication_id>p_after)
 ORDER BY p.publication_id LIMIT greatest(1,least(coalesce(p_limit,24),40))
 ) list
$function$
;
CREATE FUNCTION public.siduo_guest_catalog_display_cover_v2(pid uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT replace(encode(f.image_webp,'base64'),E'\n','') FROM siduo_guest_catalog_v1.publication p
 JOIN siduo_shop_private.member_listings l ON l.id=p.listing_id
 JOIN siduo_mall_orders.inventory i ON i.listing_id=l.id
 JOIN public.registrations r ON r.id=l.owner_id AND r.chain_id=56 AND r.status IN ('approved','paid')
 JOIN siduo_shop_private.member_listing_photos f ON f.listing_id=l.id AND f.position=1 AND sha256(f.image_webp)=p.cover_digest
 WHERE p.publication_id=pid AND public.siduo_optional_feature_enabled_v1('guest_catalog') AND p.visible AND p.seller_consented AND p.admin_approved AND l.status='approved' AND l.revision=p.listing_revision AND i.available>0 AND NOT siduo_phone_pilot_closed_v1.hidden(l.id) AND l.id NOT IN ('51425928-1bc0-4e91-b285-ceb18ebde3be'::uuid,'b21060e1-cea4-40cc-b7ad-c375eee5997d'::uuid) AND octet_length(f.image_webp)<=48000;
$function$
;
REVOKE ALL ON FUNCTION public.siduo_guest_catalog_display_page_v2(integer,uuid),public.siduo_guest_catalog_display_cover_v2(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.siduo_guest_catalog_display_page_v2(integer,uuid),public.siduo_guest_catalog_display_cover_v2(uuid) TO service_role;
