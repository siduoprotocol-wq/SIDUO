-- Candidate only. No scope rows created, no financial operations.
-- Dedicated private role-scoped read. Never expose a raw scope-table RPC.
CREATE FUNCTION siduo_phone_pilot_closed_v1.read_offer(a text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE p siduo_phone_pilot_closed_v1.scope%ROWTYPE;l siduo_shop_private.member_listings%ROWTYPE;t jsonb;price_raw numeric;g_exists boolean;
BEGIN
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) THEN RETURN NULL;END IF;
 SELECT * INTO p FROM siduo_phone_pilot_closed_v1.scope WHERE a IN(buyer,seller)
 ORDER BY (armed AND consumed_order IS NULL AND now()>=opens_at AND now()<intake_until) DESC, (consumed_order IS NULL AND now()<intake_until) DESC, opens_at DESC,listing_id LIMIT 1;
 IF NOT FOUND THEN RETURN NULL;END IF;
 IF a=p.seller THEN
  IF p.consumed_order IS NOT NULL THEN RETURN jsonb_build_object('role','seller','status','consumed','orderId',p.consumed_order);END IF;
  IF now()>=p.intake_until THEN RETURN jsonb_build_object('role','seller','status','closed');END IF;
  g_exists:=EXISTS(SELECT 1 FROM siduo_sku_variants_v1.product_groups g JOIN siduo_sku_variants_v1.variants v ON v.group_id=g.id JOIN public.registrations r ON r.id=g.owner_id WHERE g.id=p.group_id AND v.listing_id=p.listing_id AND r.wallet_address=a AND g.kind='recharge' AND g.target_kind='phone');
  IF g_exists THEN
   SELECT * INTO l FROM siduo_shop_private.member_listings WHERE id=p.listing_id;
   RETURN jsonb_build_object('role','seller','status','submitted','groupId',p.group_id,'listingId',p.listing_id,'listingState',l.status,'asset',p.asset,'grossRaw',p.raw::text,'denomination',p.denomination,'serviceRegion',p.region,'operator',p.carrier,'intakeUntil',p.intake_until);
  END IF;
  RETURN jsonb_build_object('role','seller','status','setup','groupId',p.group_id,'listingId',p.listing_id,'asset',p.asset,'grossRaw',p.raw::text,'denomination',p.denomination,'serviceRegion',p.region,'operator',p.carrier,'intakeUntil',p.intake_until);
 END IF;
 IF p.consumed_order IS NOT NULL THEN RETURN jsonb_build_object('role','buyer','status','consumed','orderId',p.consumed_order);END IF;
 IF NOT siduo_phone_pilot_closed_v1.active(p.listing_id,a) THEN RETURN jsonb_build_object('role','buyer','status','closed');END IF;
 t:=siduo_order_recipient_v1.requirements(a,p.listing_id);
 SELECT * INTO l FROM siduo_shop_private.member_listings WHERE id=p.listing_id AND status='approved' AND revision::text=p.listing_revision;
 IF NOT FOUND OR t->>'ready' IS DISTINCT FROM 'true' OR t->>'targetKind' IS DISTINCT FROM 'phone'
 OR (t->>'groupId',t->>'groupRevision',t->>'label',t->>'serviceRegion',t->>'operator') IS DISTINCT FROM(p.group_id::text,p.group_revision,p.denomination,p.region,p.carrier) THEN RETURN jsonb_build_object('role','buyer','status','closed');END IF;
 price_raw:=CASE p.asset WHEN 'SO' THEN l.price_so_raw WHEN 'USDT' THEN l.price_usdt_raw ELSE l.price_usdc_raw END;
 IF price_raw IS DISTINCT FROM p.raw THEN RETURN jsonb_build_object('role','buyer','status','closed');END IF;
 RETURN jsonb_build_object('role','buyer','status','available','listingId',p.listing_id,'title',l.title,'asset',p.asset,'grossRaw',p.raw::text,'feeBps',p.fee_bps,'requestId',p.request_id,'orderId',p.order_id,'denomination',p.denomination,'serviceRegion',p.region,'operator',p.carrier,'intakeUntil',p.intake_until);
END $$;
REVOKE ALL ON FUNCTION siduo_phone_pilot_closed_v1.read_offer(text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.siduo_phone_pilot_offer_v1(p_actor text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO pg_catalog
AS $$ SELECT siduo_phone_pilot_closed_v1.read_offer(p_actor) $$;
REVOKE ALL ON FUNCTION public.siduo_phone_pilot_offer_v1(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.siduo_phone_pilot_offer_v1(text) TO service_role;
