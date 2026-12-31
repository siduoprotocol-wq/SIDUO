-- UNDEPLOYED candidate. All original functions from formal snapshot 2026-12-31; only phone pilot scoping additions. Review exact source and grants again before any approval. Do NOT apply to production yet.
CREATE OR REPLACE FUNCTION siduo_sku_variants_v1.recharge_variant(p_listing uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT jsonb_build_object(
   'groupId',g.id,'listingId',v.listing_id,'label',v.label,'targetKind',g.target_kind,
   'groupRevision',g.revision,'listingRevision',l.revision,'title',g.title,'kind','recharge',
   'serviceRegion',g.service_region,'operator',g.operator,
   'validForSale',coalesce((CASE WHEN siduo_phone_pilot_closed_v1.hidden(p_listing) THEN siduo_phone_pilot_closed_v1.active(p_listing) AND g.target_kind='phone' ELSE gate.recharge_enabled END) AND l.owner_id=g.owner_id AND l.status='approved' AND l.title=g.title||' · '||v.label AND l.seller_fulfillment='digital'
       AND r.status IN ('approved','paid') AND r.chain_id=56,false))
 FROM siduo_sku_variants_v1.variants v JOIN siduo_sku_variants_v1.product_groups g ON g.id=v.group_id
 JOIN siduo_shop_private.member_listings l ON l.id=v.listing_id
 LEFT JOIN public.registrations r ON r.id=g.owner_id
 LEFT JOIN siduo_sku_variants_v1.gate gate ON gate.singleton
 WHERE v.listing_id=p_listing AND g.kind='recharge';
$function$
;

CREATE OR REPLACE FUNCTION siduo_order_recipient_v1.requirements(p_actor text, p_listing uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE l record; v jsonb; on_recharge boolean; on_shipping boolean; sp siduo_order_recipient_v1.shipping_policy%ROWTYPE;
BEGIN
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(p_actor) THEN RAISE EXCEPTION 'MEMBER_REQUIRED'; END IF;
 SELECT m.* INTO l FROM siduo_shop_private.member_listings m JOIN public.registrations r ON r.id=m.owner_id AND r.chain_id=56 AND r.status IN ('approved','paid') WHERE m.id=p_listing;
 IF NOT FOUND OR (siduo_phone_pilot_closed_v1.hidden(p_listing) AND NOT siduo_phone_pilot_closed_v1.active(p_listing,p_actor)) THEN RETURN jsonb_build_object('kind','unavailable','ready',false); END IF;
 v:=siduo_sku_variants_v1.recharge_variant(p_listing);
 SELECT recharge_enabled,shipping_enabled INTO on_recharge,on_shipping FROM siduo_order_recipient_v1.gate WHERE singleton;
 IF v IS NOT NULL THEN
  -- The SKU remains a recharge SKU even after seller withdraws it; the two gates both must pass.
  RETURN jsonb_build_object('kind','recharge','ready',(CASE WHEN siduo_phone_pilot_closed_v1.hidden(p_listing) THEN siduo_phone_pilot_closed_v1.active(p_listing,p_actor) AND v->>'targetKind'='phone' ELSE coalesce(on_recharge,false) END) AND coalesce((v->>'validForSale')::boolean,false) AND l.status='approved' AND l.seller_fulfillment='digital',
   'listingId',l.id,'listingRevision',l.revision::text,'groupId',v->>'groupId','groupRevision',v->>'groupRevision','label',v->>'label','targetKind',v->>'targetKind',
   'title',v->>'title','serviceRegion',coalesce(v->>'serviceRegion',''),'operator',coalesce(v->>'operator',''));
 END IF;
 IF l.seller_fulfillment='physical' AND coalesce(on_shipping,false) THEN
  SELECT * INTO sp FROM siduo_order_recipient_v1.shipping_policy WHERE listing_id=l.id AND owner_id=l.owner_id;
  IF FOUND THEN RETURN jsonb_build_object('kind','shipping','ready',l.status='approved','listingId',l.id,'listingRevision',l.revision::text,'title',l.title,'shippingRevision',sp.revision::text,'allowedCountries',to_jsonb(sp.countries),'freightIncluded',true);END IF;
 END IF;
 RETURN jsonb_build_object('kind','none','ready',l.status='approved','listingId',l.id,'listingRevision',l.revision::text);
END $function$
;

CREATE OR REPLACE FUNCTION siduo_multi_asset_invoice_closed.snapshot(buyer_address text, listing uuid, request_id uuid, order_id uuid, units integer, asset_name text, expiry bigint, delivery_expiry bigint)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT jsonb_build_object(
 'chain',r.chain_id,'asset',r.asset,'token',r.token,'registry',r.registry,'routeRevision',r.revision::text,'decimals',r.decimals,
 'buyer',b.wallet_address,'seller',m.wallet_address,'treasury',g.recipient,'operator',r.operator,'reviewer',r.reviewer,'attester',r.attester,'quoteSigner',r.quote_signer,
 'orderId',order_id::text,'requestId',request_id::text,'listingId',l.id::text,
 'listingRevision',l.revision::text,'currencyRevision',p.revision::text,'listingPolicyRevision',coalesce(lp.revision,0)::text,
 'globalTermsRevision',g.revision::text,'stockRevision',i.seller_revision::text,
 'eligibilityRevision',q.revision::text,'eligibilityEvidence',e.evidence,
 'unitRaw',trunc(price.unit_raw)::text,'units',units::text,
 'feeBps',price.fee_bps::text,'payUntil',expiry::text,'deliverUntil',delivery_expiry::text,'fulfillment',l.seller_fulfillment)
 FROM siduo_shop_private.member_listings l
 JOIN public.registrations b ON b.wallet_address=buyer_address AND b.chain_id=56 AND b.status IN ('approved','paid')
 JOIN public.registrations m ON m.id=l.owner_id AND m.chain_id=56 AND m.status IN ('approved','paid')
 JOIN siduo_shop_private.member_stores ms ON ms.owner_id=m.id
 JOIN siduo_mall_orders.inventory i ON i.listing_id=l.id AND i.enabled AND i.available>=units AND i.seller_revision IS NOT NULL
 JOIN siduo_currency_draft.mall_policy p ON p.singleton AND asset_name=ANY(p.assets)
 LEFT JOIN siduo_currency_draft.listing_policy lp ON lp.listing_id=l.id
 JOIN siduo_mall_orders.global_terms g ON g.singleton AND g.revision>0
 JOIN siduo_shop_private.listing_policy q ON q.singleton AND q.minimum_so IS NOT NULL AND q.minimum_so>=0
 JOIN siduo_multi_asset_invoice_closed.eligibility e ON e.listing_id=l.id AND e.seller=m.wallet_address AND e.listing_revision=l.revision
  AND e.gate_revision=q.revision AND e.balance_raw>=q.minimum_so*1000000000000000000 AND e.expires_at>clock_timestamp()
 JOIN siduo_multi_asset_invoice_closed.release_routes r ON r.asset=asset_name
 CROSS JOIN LATERAL (SELECT CASE asset_name WHEN 'SO' THEN l.price_so_raw WHEN 'USDT' THEN l.price_usdt_raw WHEN 'USDC' THEN l.price_usdc_raw END unit_raw,CASE WHEN asset_name='SO' THEN p.so_fee_bps ELSE g.fee_bps END fee_bps) price
 WHERE l.id=listing AND l.status='approved' AND l.seller_fulfillment IN('physical','digital')
 AND (lp.assets IS NULL OR asset_name=ANY(lp.assets)) AND price.fee_bps BETWEEN 0 AND 9999
 AND price.unit_raw>0 AND price.unit_raw=trunc(price.unit_raw) AND price.unit_raw*units<=r.max_order_raw
 AND siduo_phone_pilot_closed_v1.quote_ok(buyer_address,listing,request_id,order_id,units,asset_name,price.unit_raw*units,l.revision::text,m.wallet_address,expiry,delivery_expiry)
 AND units BETWEEN 1 AND 100 AND expiry>extract(epoch from clock_timestamp()) AND expiry<=extract(epoch from clock_timestamp())+86400
 AND delivery_expiry>expiry AND delivery_expiry<=expiry+7776000
 AND request_id IS NOT NULL AND order_id IS NOT NULL
 AND (SELECT count(DISTINCT a) FROM unnest(ARRAY[b.wallet_address,m.wallet_address,g.recipient,r.operator,r.reviewer,r.attester,r.quote_signer]) a
      WHERE a ~ '^0x[0-9a-f]{40}$' AND a<>'0x'||repeat('0',40))=7
 AND EXISTS(SELECT 1 FROM siduo_mall_orders.control WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT 1 FROM siduo_mall_orders.routes WHERE enabled);
$function$
;

CREATE OR REPLACE FUNCTION siduo_sku_variants_v1.create_group(p_actor text, p_request uuid, p_payload jsonb, p_gate_revision integer, p_verified_balance text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE mid uuid; title_v text; desc_v text; kind_v text; fulfill_v text; target_v text; region_v text; operator_v text; items jsonb;
 fingerprint bytea; old_g siduo_sku_variants_v1.product_groups%rowtype; enabled_row siduo_sku_variants_v1.gate%rowtype;
 item jsonb; pos integer; label_v text; prices jsonb; listing uuid; original_result jsonb;
 pilot siduo_phone_pilot_closed_v1.scope%ROWTYPE; is_pilot boolean;
BEGIN
 IF p_actor IS NULL OR p_actor !~ '^0x[a-f0-9]{40}$' THEN RAISE EXCEPTION 'MEMBER_REQUIRED'; END IF;
 mid:=siduo_shop_private.member_id(p_actor,true);
 IF mid IS NULL THEN RAISE EXCEPTION 'MEMBER_REQUIRED'; END IF;
 IF p_request IS NULL OR p_request::text !~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
   OR (SELECT count(*) FROM jsonb_object_keys(p_payload))<>8 OR NOT (p_payload ?& ARRAY['title','description','kind','fulfillment','targetKind','serviceRegion','operator','variants']) THEN RAISE EXCEPTION 'INVALID_SKU_GROUP'; END IF;
 IF jsonb_typeof(p_payload->'title')<>'string' OR jsonb_typeof(p_payload->'description')<>'string' OR jsonb_typeof(p_payload->'kind')<>'string' OR jsonb_typeof(p_payload->'fulfillment')<>'string'
 OR jsonb_typeof(p_payload->'targetKind') NOT IN ('string','null') OR jsonb_typeof(p_payload->'serviceRegion')<>'string' OR jsonb_typeof(p_payload->'operator')<>'string' OR jsonb_typeof(p_payload->'variants')<>'array' THEN RAISE EXCEPTION 'INVALID_SKU_GROUP'; END IF;
 title_v:=p_payload->>'title';desc_v:=p_payload->>'description';kind_v:=p_payload->>'kind';fulfill_v:=p_payload->>'fulfillment';target_v:=p_payload->>'targetKind';region_v:=p_payload->>'serviceRegion';operator_v:=p_payload->>'operator';items:=p_payload->'variants';
 SELECT * INTO pilot FROM siduo_phone_pilot_closed_v1.scope WHERE group_id=p_request FOR SHARE; is_pilot:=FOUND;
 IF is_pilot AND (pilot.seller<>p_actor OR pilot.consumed_order IS NOT NULL OR clock_timestamp()>=pilot.intake_until OR kind_v<>'recharge' OR fulfill_v<>'digital' OR target_v IS DISTINCT FROM 'phone' OR region_v<>pilot.region OR operator_v<>pilot.carrier) THEN RAISE EXCEPTION 'PHONE_PILOT_SCOPE'; END IF;
 IF char_length(title_v) NOT BETWEEN 1 AND 60 OR title_v<>btrim(title_v) OR title_v ~ '[[:cntrl:]]' OR char_length(desc_v) NOT BETWEEN 1 AND 1200 OR desc_v<>btrim(desc_v) OR replace(desc_v,chr(10),'') ~ '[[:cntrl:]]'
 OR kind_v NOT IN ('standard','recharge') OR fulfill_v NOT IN ('physical','digital')
 OR char_length(region_v)>40 OR region_v<>btrim(region_v) OR region_v ~ '[[:cntrl:]]' OR char_length(operator_v)>40 OR operator_v<>btrim(operator_v) OR operator_v ~ '[[:cntrl:]]'
 OR (kind_v='standard' AND (target_v IS NOT NULL OR region_v<>'' OR operator_v<>'')) OR (kind_v='recharge' AND (fulfill_v<>'digital' OR target_v IS DISTINCT FROM 'phone'))
 OR (NOT is_pilot AND jsonb_array_length(items) NOT BETWEEN 2 AND 8) OR (is_pilot AND jsonb_array_length(items)<>1) THEN RAISE EXCEPTION 'INVALID_SKU_GROUP'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(items) LOOP
   IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR NOT (item ?& ARRAY['label','prices','stock']) OR (SELECT count(*) FROM jsonb_object_keys(item))<>3
   OR jsonb_typeof(item->'label')<>'string' OR jsonb_typeof(item->'stock')<>'number' OR (item->>'stock') !~ '^(0|[1-9][0-9]{0,5})$' OR (item->>'stock')::numeric>100000 OR jsonb_typeof(item->'prices') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_SKU_GROUP'; END IF;
   label_v:=item->>'label';prices:=item->'prices';
   IF is_pilot AND (label_v<>pilot.denomination OR item->>'stock'<>'1' OR prices->>pilot.asset IS DISTINCT FROM pilot.raw::text OR EXISTS(SELECT 1 FROM jsonb_each(prices) x(k,v) WHERE k<>pilot.asset AND jsonb_typeof(v)<>'null')) THEN RAISE EXCEPTION 'PHONE_PILOT_SCOPE'; END IF;
   IF char_length(label_v) NOT BETWEEN 1 AND 30 OR label_v<>btrim(label_v) OR label_v ~ '[[:cntrl:]]'
     OR (SELECT count(*) FROM jsonb_object_keys(prices))<>3 OR NOT (prices ?& ARRAY['SO','USDT','USDC'])
     OR EXISTS (SELECT 1 FROM jsonb_each(prices) e(k,v) WHERE jsonb_typeof(v) NOT IN ('string','null') OR (jsonb_typeof(v)='string' AND (v#>>'{}') !~ '^[1-9][0-9]{0,24}$'))
     OR NOT EXISTS (SELECT 1 FROM jsonb_each(prices) e(k,v) WHERE jsonb_typeof(v)='string') THEN RAISE EXCEPTION 'INVALID_SKU_GROUP'; END IF;
 END LOOP;
 IF (SELECT count(DISTINCT lower(value->>'label')) FROM jsonb_array_elements(items))<>jsonb_array_length(items) THEN RAISE EXCEPTION 'INVALID_SKU_GROUP'; END IF;
 fingerprint:=sha256(convert_to(p_payload::text,'UTF8'));
 SELECT * INTO old_g FROM siduo_sku_variants_v1.product_groups WHERE id=p_request FOR UPDATE;
 IF FOUND THEN
   IF old_g.owner_id<>mid OR old_g.request_fingerprint<>fingerprint THEN RAISE EXCEPTION 'SKU_REQUEST_CONFLICT'; END IF;
   RETURN siduo_sku_variants_v1.group_result(old_g.id);
 END IF;
 SELECT * INTO STRICT enabled_row FROM siduo_sku_variants_v1.gate WHERE singleton FOR SHARE;
 IF (kind_v='recharge' AND NOT enabled_row.recharge_enabled AND NOT is_pilot) OR (kind_v='standard' AND NOT enabled_row.standard_enabled) THEN RAISE EXCEPTION 'SKU_MODE_CLOSED'; END IF;
 IF p_gate_revision IS NULL OR p_gate_revision<1 OR p_verified_balance IS NULL OR p_verified_balance !~ '^(0|[1-9][0-9]{0,77})$' THEN RAISE EXCEPTION 'INVALID_LISTING_GATE'; END IF;
 INSERT INTO siduo_sku_variants_v1.product_groups(id,owner_id,title,kind,fulfillment,target_kind,service_region,operator,request_fingerprint)
 VALUES(p_request,mid,title_v,kind_v,fulfill_v,target_v,region_v,operator_v,fingerprint)
 ON CONFLICT (id) DO NOTHING;
 IF NOT FOUND THEN
   SELECT * INTO STRICT old_g FROM siduo_sku_variants_v1.product_groups WHERE id=p_request FOR UPDATE;
   IF old_g.owner_id<>mid OR old_g.request_fingerprint<>fingerprint THEN RAISE EXCEPTION 'SKU_REQUEST_CONFLICT'; END IF;
   RETURN siduo_sku_variants_v1.group_result(old_g.id);
 END IF;
 FOR item,pos IN SELECT value,ordinality::integer FROM jsonb_array_elements(items) WITH ORDINALITY LOOP
   label_v:=item->>'label';listing:=CASE WHEN is_pilot THEN pilot.listing_id ELSE gen_random_uuid() END;
   prices:=(item->'prices')||jsonb_build_object('fulfillment',fulfill_v,'stock',(item->>'stock')::integer);
   original_result:=siduo_shop_private.member_listing_request(
     p_actor,'listing_save',jsonb_build_array(listing,0,title_v||' · '||label_v,desc_v,NULL,prices,p_gate_revision,p_verified_balance),
     replace(gen_random_uuid()::text,'-',''),clock_timestamp()
   );
   IF original_result->>'id'<>listing::text OR original_result->>'status'<>'pending' THEN RAISE EXCEPTION 'SKU_LISTING_CHANGED'; END IF;
   INSERT INTO siduo_sku_variants_v1.variants(group_id,listing_id,label,position) VALUES(p_request,listing,label_v,pos);
 END LOOP;
 RETURN siduo_sku_variants_v1.group_result(p_request);
END $function$
;

CREATE OR REPLACE FUNCTION siduo_shop_private.member_listing_request(p_actor text, p_op text, p_args jsonb, p_nonce text, p_issued_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare photo_value jsonb; position_value bigint; decoded bytea; owner_wallet uuid; gate record; wallet text; hard_check boolean; min_value numeric; gate_data jsonb; mid uuid; item uuid; ver int; title_value text; description_value text; outcome text; row_value siduo_shop_private.member_listings%rowtype; result jsonb; price_payload jsonb; usdt_raw numeric; usdc_raw numeric; so_raw numeric; so_supplied boolean:=false; previous_so numeric; policy_assets text[]; listing_assets text[]; effective_assets text[]; priced_submission boolean:=false; delivery_value text; stock_value integer;
begin
 if p_actor is null or p_actor !~ '^0x[a-f0-9]{40}$' or p_nonce is null or p_nonce !~ '^[a-f0-9]{32}$'
   or p_issued_at is null or not isfinite(p_issued_at)
   or p_issued_at<=clock_timestamp()-interval '120 seconds' or p_issued_at>clock_timestamp()+interval '15 seconds'
   or jsonb_typeof(p_args) is distinct from 'array' then raise exception 'SHOP_SIGNATURE_INVALID'; end if;
 if p_op in ('listing_admin_view','listing_review','listing_gate_set','listing_gate_admin_target','listing_admin_photos') then perform siduo_shop_private.require_admin(p_actor);
 elsif p_op in ('listing_member_view','listing_save','listing_withdraw','listing_gate_member_target','listing_member_photos') then mid:=siduo_shop_private.member_id(p_actor,p_op in ('listing_save','listing_withdraw')); if mid is null then raise exception 'MEMBER_REQUIRED'; end if;
 else raise exception 'SHOP_INPUT_INVALID'; end if;
 if p_issued_at<=clock_timestamp()-interval '120 seconds' then raise exception 'SHOP_SIGNATURE_INVALID'; end if;
 insert into siduo_shop_private.signed_requests(actor,nonce) values(p_actor,p_nonce) on conflict do nothing;
 if not found then raise exception 'SHOP_SIGNATURE_REPLAY'; end if;
 if p_op in ('listing_admin_photos','listing_member_photos') then
   if jsonb_array_length(p_args)<>1 or not coalesce((p_args->>0) ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',false) then raise exception 'SHOP_INPUT_INVALID'; end if;
   item:=(p_args->>0)::uuid;
   perform 1 from siduo_shop_private.member_listings l join public.registrations m on m.id=l.owner_id
     where l.id=item and (p_op='listing_admin_photos' or l.owner_id=mid or (l.status='approved' and m.status in ('approved','paid') and m.chain_id=56 and NOT siduo_phone_pilot_closed_v1.hidden(l.id)));
   if not found then raise exception 'LISTING_CHANGED'; end if;
   return jsonb_build_object('id',item,'photos',(select coalesce(jsonb_agg(replace(encode(x.image_webp,'base64'),chr(10),'') order by x.position),'[]'::jsonb) from siduo_shop_private.member_listing_photos x where x.listing_id=item));
 end if;
 if p_op='listing_gate_set' then
   if not siduo_admin_permissions.lock_scope(p_actor,'assets') then raise exception 'ADMIN_REQUIRED';end if;
   if jsonb_array_length(p_args)<>2 or jsonb_typeof(p_args->0) is distinct from 'string'
      or not coalesce((p_args->>0) ~ '^(0|[1-9][0-9]{0,7})(\.[0-9]{1,18})?$',false)
      or not coalesce((p_args->>1) ~ '^(0|[1-9][0-9]{0,8})$',false) then raise exception 'INVALID_LISTING_GATE'; end if;
   min_value:=(p_args->>0)::numeric;
   if min_value<=0 or min_value>80000000 then raise exception 'INVALID_LISTING_GATE'; end if;
   update siduo_shop_private.listing_policy set minimum_so=min_value,revision=revision+1
     where singleton and revision=(p_args->>1)::int returning minimum_so,revision into gate;
   if not found then raise exception 'LISTING_GATE_CHANGED'; end if;
   insert into siduo_shop_private.listing_policy_events(revision,actor,minimum_so) values(gate.revision,p_actor,min_value);
   return jsonb_build_object('minimum',trim_scale(min_value)::text,'revision',gate.revision);
 end if;
 select minimum_so,revision into strict gate from siduo_shop_private.listing_policy where singleton for share;
 gate_data:=jsonb_build_object('minimum',trim_scale(gate.minimum_so)::text,'revision',gate.revision);
 if p_op in ('listing_gate_member_target','listing_gate_admin_target') then
   if gate.minimum_so is null then raise exception 'LISTING_GATE_UNSET'; end if;
   if p_op='listing_gate_member_target' then
      if jsonb_array_length(p_args)<>0 then raise exception 'SHOP_INPUT_INVALID'; end if;
      wallet:=p_actor;
   else
      if jsonb_array_length(p_args)<>2 or not coalesce((p_args->>0) ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',false)
       or not coalesce((p_args->>1) ~ '^[1-9][0-9]{0,8}$',false) then raise exception 'SHOP_INPUT_INVALID'; end if;
      select m.wallet_address into wallet from siduo_shop_private.member_listings l join public.registrations m on m.id=l.owner_id
        where l.id=(p_args->>0)::uuid and l.revision=(p_args->>1)::int and l.status='pending' and m.chain_id=56 and m.status in ('approved','paid');
      if not found then raise exception 'LISTING_CHANGED'; end if;
   end if;
   return jsonb_build_object('wallet',wallet,'minimum_raw',trim_scale(gate.minimum_so*1000000000000000000)::text,'revision',gate.revision);
 end if;
 hard_check:=p_op='listing_save' or (p_op='listing_review' and p_args->>2='approved');
 if hard_check then
   if gate.minimum_so is null then raise exception 'LISTING_GATE_UNSET'; end if;
   if jsonb_array_length(p_args) not in (5,6,7,8)
      or (p_op='listing_save' and jsonb_array_length(p_args) not in (6,7,8))
      or (p_op<>'listing_save' and jsonb_array_length(p_args)<>5)
      or (p_args->> -2) is distinct from gate.revision::text then raise exception 'LISTING_GATE_CHANGED'; end if;
   if not coalesce((p_args->> -1) ~ '^(0|[1-9][0-9]{0,77})$',false)
      or (p_args->> -1)::numeric<gate.minimum_so*1000000000000000000 then raise exception 'LISTING_SO_LOW'; end if;
   p_args:=(p_args - (jsonb_array_length(p_args)-1)) - (jsonb_array_length(p_args)-2);
 end if;
 if p_op in ('listing_member_view','listing_admin_view') then
   if jsonb_array_length(p_args)<>0 then raise exception 'SHOP_INPUT_INVALID'; end if;
   if p_op='listing_admin_view' then
     select coalesce(jsonb_agg(to_jsonb(x) order by x.updated_at,x.id),'[]'::jsonb) into result
       from (select id,title,description,status,revision,updated_at,price_usdt_raw::text as price_usdt,price_usdc_raw::text as price_usdc,price_so_raw::text as price_so,siduo_currency_draft.seller_price_policy(id) as currency_policy,false as so_checkout_enabled,seller_fulfillment,(select i.available from siduo_mall_orders.inventory i where i.listing_id=member_listings.id and i.seller_revision is not null) as seller_stock,(select i.seller_revision from siduo_mall_orders.inventory i where i.listing_id=member_listings.id) as stock_revision from siduo_shop_private.member_listings where status='pending' order by updated_at,id limit 50) x;
     return jsonb_build_object('queue',result,'gate',gate_data,'currency_policy',siduo_currency_draft.seller_price_policy(NULL::uuid));
   end if;
   select coalesce(jsonb_agg(to_jsonb(x) order by x.updated_at desc,x.id),'[]'::jsonb) into result
     from (select id,title,description,status,revision,updated_at,price_usdt_raw::text as price_usdt,price_usdc_raw::text as price_usdc,price_so_raw::text as price_so,siduo_currency_draft.seller_price_policy(id) as currency_policy,false as so_checkout_enabled,seller_fulfillment,(select i.available from siduo_mall_orders.inventory i where i.listing_id=member_listings.id and i.seller_revision is not null) as seller_stock,(select i.seller_revision from siduo_mall_orders.inventory i where i.listing_id=member_listings.id) as stock_revision from siduo_shop_private.member_listings where owner_id=mid order by updated_at desc,id limit 50) x;
   return jsonb_build_object('mine',result,'gate',gate_data,'currency_policy',siduo_currency_draft.seller_price_policy(NULL::uuid),'catalog',(
     select coalesce(jsonb_agg(to_jsonb(y) order by y.updated_at desc,y.id),'[]'::jsonb)
       from (select l.id,l.title,l.description,l.updated_at,case when 'USDT'=ANY(siduo_currency_draft.effective_assets(l.id)) then l.price_usdt_raw::text end as price_usdt,case when 'USDC'=ANY(siduo_currency_draft.effective_assets(l.id)) then l.price_usdc_raw::text end as price_usdc,case when 'SO'=ANY(siduo_currency_draft.effective_assets(l.id)) then l.price_so_raw::text end as price_so,false as so_checkout_enabled,l.seller_fulfillment from siduo_shop_private.member_listings l
         join public.registrations owner on owner.id=l.owner_id and owner.chain_id=56 and owner.status in ('approved','paid')
         where l.status='approved' and NOT siduo_phone_pilot_closed_v1.hidden(l.id) and l.id<>'51425928-1bc0-4e91-b285-ceb18ebde3be'::uuid and l.id<>'b21060e1-cea4-40cc-b7ad-c375eee5997d'::uuid and (('USDT'=ANY(siduo_currency_draft.effective_assets(l.id)) and l.price_usdt_raw is not null) or ('USDC'=ANY(siduo_currency_draft.effective_assets(l.id)) and l.price_usdc_raw is not null) or ('SO'=ANY(siduo_currency_draft.effective_assets(l.id)) and l.price_so_raw is not null)) order by l.updated_at desc,l.id limit 50) y));
 end if;
 if not coalesce((p_args->>0) ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',false)
   or not coalesce((p_args->>1) ~ '^(0|[1-9][0-9]{0,8})$',false) then raise exception 'SHOP_INPUT_INVALID'; end if;
 item:=(p_args->>0)::uuid; ver:=(p_args->>1)::int;
 if p_op='listing_save' OR (p_op='listing_review' AND p_args->>2='approved') then
   SELECT assets INTO STRICT policy_assets FROM siduo_currency_draft.mall_policy WHERE singleton FOR SHARE;
   IF p_op='listing_save' AND ver>0 THEN
     SELECT price_so_raw INTO previous_so FROM siduo_shop_private.member_listings WHERE id=item AND owner_id=mid AND revision=ver AND status<>'withdrawn' FOR UPDATE;
     IF NOT FOUND THEN RAISE EXCEPTION 'LISTING_CHANGED';END IF;
   ELSIF p_op='listing_review' THEN
     PERFORM 1 FROM siduo_shop_private.member_listings WHERE id=item AND revision=ver AND status='pending' FOR UPDATE;
     IF NOT FOUND THEN RAISE EXCEPTION 'LISTING_CHANGED';END IF;
   END IF;
   SELECT assets INTO listing_assets FROM siduo_currency_draft.listing_policy WHERE listing_id=item FOR SHARE;
   effective_assets:=ARRAY(SELECT x FROM unnest(policy_assets) x WHERE listing_assets IS NULL OR x=ANY(listing_assets));
 END IF;
 if p_op='listing_save' then
   -- Price-aware clients send six arguments: id, revision, title, description,
   -- photo array or JSON null (preserve), then two stablecoin keys plus optional SO (base units or null).
   if jsonb_array_length(p_args)=6 then
     price_payload:=p_args->5;
     if jsonb_typeof(price_payload) is distinct from 'object' or not (price_payload ?& array['USDT','USDC']) or (select count(*) from jsonb_object_keys(price_payload)) not between 2 and 5 or exists(select 1 from jsonb_object_keys(price_payload) k where k not in ('USDT','USDC','SO','fulfillment','stock')) then raise exception 'INVALID_LISTING_PRICE';end if;
     if (jsonb_typeof(price_payload->'USDT') not in ('string','null')) or (jsonb_typeof(price_payload->'USDC') not in ('string','null')) or (price_payload ? 'SO' and jsonb_typeof(price_payload->'SO') not in ('string','null')) then raise exception 'INVALID_LISTING_PRICE';end if;
     if (price_payload->>'USDT' is not null and (price_payload->>'USDT' !~ '^[1-9][0-9]{0,24}$')) or (price_payload->>'USDC' is not null and (price_payload->>'USDC' !~ '^[1-9][0-9]{0,24}$')) or (price_payload->>'SO' is not null and (price_payload->>'SO' !~ '^[1-9][0-9]{0,24}$')) then raise exception 'INVALID_LISTING_PRICE';end if;
     usdt_raw:=(price_payload->>'USDT')::numeric;usdc_raw:=(price_payload->>'USDC')::numeric;
     so_supplied:=price_payload ? 'SO';
     so_raw:=case when so_supplied then (price_payload->>'SO')::numeric else previous_so end;
     IF usdt_raw>1000000000000000000000000 OR usdc_raw>1000000000000000000000000 OR so_raw>1000000000000000000000000 THEN RAISE EXCEPTION 'INVALID_LISTING_PRICE';END IF;
     IF (usdt_raw IS NOT NULL AND NOT ('USDT'=ANY(effective_assets))) OR (usdc_raw IS NOT NULL AND NOT ('USDC'=ANY(effective_assets))) OR (so_supplied AND so_raw IS NOT NULL AND NOT ('SO'=ANY(effective_assets))) THEN RAISE EXCEPTION 'LISTING_CURRENCY_NOT_ALLOWED';END IF;
     IF NOT (('USDT'=ANY(effective_assets) AND usdt_raw IS NOT NULL) OR ('USDC'=ANY(effective_assets) AND usdc_raw IS NOT NULL) OR ('SO'=ANY(effective_assets) AND so_raw IS NOT NULL)) THEN RAISE EXCEPTION 'LISTING_PRICE_REQUIRED';END IF;
     if price_payload ? 'fulfillment' then
       if jsonb_typeof(price_payload->'fulfillment') is distinct from 'string' or price_payload->>'fulfillment' not in ('physical','digital') then raise exception 'INVALID_LISTING_FULFILLMENT';end if;
       delivery_value:=price_payload->>'fulfillment';
     end if;
     IF price_payload ? 'stock' THEN
       IF ver<>0 OR jsonb_typeof(price_payload->'stock') IS DISTINCT FROM 'number' OR (price_payload->>'stock') !~ '^(0|[1-9][0-9]{0,5})$' OR (price_payload->>'stock')::numeric>100000 THEN RAISE EXCEPTION 'INVALID_SELLER_STOCK';END IF;
       stock_value:=(price_payload->>'stock')::integer;
     END IF;
     priced_submission:=true;
     p_args:=p_args-5;
     if jsonb_typeof(p_args->4)='null' then p_args:=p_args-4;end if;
   end if;
   if delivery_value is null then raise exception 'LISTING_FULFILLMENT_REQUIRED';end if;
   title_value:=btrim(p_args->>2); description_value:=btrim(p_args->>3);
   if jsonb_array_length(p_args) not in (4,5) or jsonb_typeof(p_args->2) is distinct from 'string' or jsonb_typeof(p_args->3) is distinct from 'string'
      or char_length(title_value) not between 1 and 100 or char_length(description_value) not between 1 and 1200
      or title_value ~ '[[:cntrl:]]' or replace(description_value,chr(10),'') ~ '[[:cntrl:]]' then raise exception 'INVALID_LISTING'; end if;
   if jsonb_array_length(p_args)=5 and (jsonb_typeof(p_args->4) is distinct from 'array' or jsonb_array_length(p_args->4)>3) then raise exception 'INVALID_LISTING_PHOTO'; end if;
   if ver=0 then
     insert into siduo_shop_private.member_listings(id,owner_id,title,description,price_usdt_raw,price_usdc_raw,price_so_raw,seller_fulfillment) values(item,mid,title_value,description_value,usdt_raw,usdc_raw,so_raw,delivery_value)
       on conflict do nothing returning * into row_value;
   else
     update siduo_shop_private.member_listings set title=title_value,description=description_value,status='pending',revision=revision+1,updated_at=clock_timestamp(),price_usdt_raw=case when priced_submission then usdt_raw else price_usdt_raw end,price_usdc_raw=case when priced_submission then usdc_raw else price_usdc_raw end,price_so_raw=case when priced_submission then so_raw else price_so_raw end,seller_fulfillment=coalesce(delivery_value,seller_fulfillment)
       where id=item and owner_id=mid and revision=ver and status<>'withdrawn' returning * into row_value;
   end if;
 elsif p_op='listing_withdraw' then
   if jsonb_array_length(p_args)<>2 then raise exception 'SHOP_INPUT_INVALID'; end if;
   update siduo_shop_private.member_listings set status='withdrawn',revision=revision+1,updated_at=clock_timestamp()
     where id=item and owner_id=mid and revision=ver and status<>'withdrawn' returning * into row_value;
 else
   outcome:=p_args->>2;
   if jsonb_array_length(p_args)<>3 or outcome is null or outcome not in ('approved','rejected') then raise exception 'INVALID_LISTING'; end if;
   if outcome='approved' and exists(select 1 from siduo_shop_private.member_listings where id=item and revision=ver and status='pending' and not (('USDT'=ANY(effective_assets) and price_usdt_raw is not null) or ('USDC'=ANY(effective_assets) and price_usdc_raw is not null) or ('SO'=ANY(effective_assets) and price_so_raw is not null))) then raise exception 'LISTING_PRICE_REQUIRED';end if;
   if outcome='approved' and exists(select 1 from siduo_shop_private.member_listings where id=item and revision=ver and status='pending' and seller_fulfillment is null) then raise exception 'LISTING_FULFILLMENT_REQUIRED';end if;
   IF outcome='approved' AND NOT EXISTS(SELECT 1 FROM siduo_mall_orders.inventory i WHERE i.listing_id=item AND i.seller_revision IS NOT NULL) THEN RAISE EXCEPTION 'SELLER_STOCK_REQUIRED';END IF;
   update siduo_shop_private.member_listings set status=outcome,revision=revision+1,updated_at=clock_timestamp()
     where id=item and revision=ver and status='pending' and (outcome='rejected' or exists(
       select 1 from public.registrations m where m.id=owner_id and m.chain_id=56 and m.status in ('approved','paid') for share
     )) returning * into row_value;
 end if;
 if not found then raise exception 'LISTING_CHANGED'; end if;
 IF p_op='listing_save' AND ver=0 AND stock_value IS NOT NULL THEN
  INSERT INTO siduo_mall_orders.inventory(listing_id,available,enabled,seller_revision) VALUES(row_value.id,stock_value,false,1);
  INSERT INTO siduo_mall_orders.seller_inventory_events(actor,req,listing_id,expected,expected_qty,quantity,after_revision) VALUES(p_actor,row_value.id,row_value.id,0,NULL,stock_value,1);
 END IF;
 if p_op='listing_save' and jsonb_array_length(p_args)=5 then
   delete from siduo_shop_private.member_listing_photos where listing_id=row_value.id;
   for photo_value,position_value in select value,ordinality from jsonb_array_elements(p_args->4) with ordinality loop
     if jsonb_typeof(photo_value) is distinct from 'string' or char_length(photo_value#>>'{}') not between 40 and 64000 or not coalesce((photo_value#>>'{}') ~ '^[A-Za-z0-9+/]+={0,2}$',false) then raise exception 'INVALID_LISTING_PHOTO'; end if;
     decoded:=decode(photo_value#>>'{}','base64');
     if octet_length(decoded) not between 34 and 48000 or substring(decoded from 1 for 4)<>convert_to('RIFF','UTF8')
       or substring(decoded from 9 for 8)<>convert_to('WEBPVP8 ','UTF8') then raise exception 'INVALID_LISTING_PHOTO'; end if;
     insert into siduo_shop_private.member_listing_photos(listing_id,position,image_webp) values(row_value.id,position_value,decoded);
   end loop;
 end if;
 insert into siduo_shop_private.member_listing_events(listing_id,revision,actor,action,price_usdt_raw,price_usdc_raw,price_so_raw,seller_fulfillment) values(row_value.id,row_value.revision,p_actor,p_op,row_value.price_usdt_raw,row_value.price_usdc_raw,row_value.price_so_raw,row_value.seller_fulfillment);
 return jsonb_build_object('id',row_value.id,'status',row_value.status,'revision',row_value.revision);
end $function$
;

CREATE OR REPLACE FUNCTION siduo_shop_private.member_store_request(p_actor text, p_op text, p_args jsonb, p_nonce text, p_issued_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare gate siduo_shop_private.store_policy%rowtype; own siduo_shop_private.member_stores%rowtype;
 mid uuid; official_min numeric; title_value text; store_view jsonb; gate_view jsonb; historical_min numeric; verified_raw numeric; storefront_status text;
begin
 if p_actor is null or p_actor !~ '^0x[a-f0-9]{40}$' or p_nonce is null or p_nonce !~ '^[a-f0-9]{32}$'
   or p_issued_at is null or not isfinite(p_issued_at)
   or p_issued_at<=clock_timestamp()-interval '120 seconds' or p_issued_at>clock_timestamp()+interval '15 seconds'
   or jsonb_typeof(p_args) is distinct from 'array' then raise exception 'SHOP_SIGNATURE_INVALID'; end if;
 if p_op in ('store_admin_view','store_policy_set') then perform siduo_shop_private.require_admin(p_actor);
 elsif p_op in ('store_member_view','store_view','store_open_target','store_open') then mid:=siduo_shop_private.member_id(p_actor,p_op='store_open');
 else raise exception 'SHOP_INPUT_INVALID'; end if;
 if p_issued_at<=clock_timestamp()-interval '120 seconds' then raise exception 'SHOP_SIGNATURE_INVALID'; end if;
 insert into siduo_shop_private.signed_requests(actor,nonce) values(p_actor,p_nonce) on conflict do nothing;
 if not found then raise exception 'SHOP_SIGNATURE_REPLAY'; end if;

 if p_op='store_policy_set' then
   if not siduo_admin_permissions.lock_scope(p_actor,'assets') then raise exception 'ADMIN_REQUIRED';end if;
   if jsonb_array_length(p_args)<>2 or jsonb_typeof(p_args->0) is distinct from 'string'
     or not coalesce((p_args->>0) ~ '^(0|[1-9][0-9]{0,7})(\.[0-9]{1,18})?$',false)
     or not coalesce((p_args->>1) ~ '^(0|[1-9][0-9]{0,8})$',false) then raise exception 'INVALID_STORE_GATE'; end if;
   official_min:=(p_args->>0)::numeric;
   if official_min<=0 or official_min>80000000 then raise exception 'INVALID_STORE_GATE'; end if;
   update siduo_shop_private.store_policy set minimum_so=official_min,revision=revision+1
     where singleton and revision=(p_args->>1)::int returning * into gate;
   if not found then raise exception 'STORE_GATE_CHANGED'; end if;
   insert into siduo_shop_private.store_policy_events(revision,admin_wallet,minimum_so) values(gate.revision,p_actor,official_min);
   return jsonb_build_object('minimum',trim_scale(official_min)::text,'revision',gate.revision);
 end if;

 select * into strict gate from siduo_shop_private.store_policy where singleton for share;
 gate_view:=jsonb_build_object('minimum',trim_scale(gate.minimum_so)::text,'revision',gate.revision);
 if p_op='store_admin_view' then
   if jsonb_array_length(p_args)<>0 then raise exception 'SHOP_INPUT_INVALID'; end if;
   return jsonb_build_object('gate',gate_view);
 elsif p_op='store_member_view' then
   if jsonb_array_length(p_args)<>0 then raise exception 'SHOP_INPUT_INVALID'; end if;
   select * into own from siduo_shop_private.member_stores where owner_id=mid;
   if own.id is not null then
     select minimum_so into historical_min from siduo_shop_private.store_policy_events where revision=own.gate_revision;
     select e.balance_raw into verified_raw from siduo_multi_asset_invoice_closed.eligibility e
      join siduo_shop_private.member_listings l on l.id=e.listing_id and l.owner_id=mid and l.revision=e.listing_revision
      join siduo_shop_private.listing_policy q on q.singleton and q.revision=e.gate_revision
      where e.seller=p_actor and e.expires_at>clock_timestamp() order by e.expires_at desc,e.listing_id limit 1;
   end if;
   return jsonb_build_object('gate',gate_view,'mine',case when own.id is null then null
     else jsonb_build_object('id',own.id,'name',own.name,'required_minimum',trim_scale(historical_min)::text,'gate_revision',own.gate_revision,
       'verified_balance',trim_scale(verified_raw*0.000000000000000001)::text,
       'shortfall',case when historical_min>0 and verified_raw is not null then trim_scale(greatest(historical_min-verified_raw*0.000000000000000001,0))::text end,
       'operating_status',case when historical_min is null or historical_min<=0 then 'policy_unknown' when verified_raw is null then 'checking' when verified_raw<historical_min*1000000000000000000 then 'paused_low_balance' else 'eligible' end) end);
 elsif p_op='store_view' then
   if jsonb_array_length(p_args)<>1 or not coalesce((p_args->>0) ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$',false) then raise exception 'SHOP_INPUT_INVALID'; end if;
   select s.* into own from siduo_shop_private.member_stores s join public.registrations m on m.id=s.owner_id
     where s.id=(p_args->>0)::uuid and m.chain_id=56 and m.status in ('approved','paid');
   if not found then raise exception 'STORE_NOT_FOUND'; end if;
   select minimum_so into historical_min from siduo_shop_private.store_policy_events where revision=own.gate_revision;
   select e.balance_raw into verified_raw from siduo_multi_asset_invoice_closed.eligibility e
      join siduo_shop_private.member_listings l on l.id=e.listing_id and l.owner_id=own.owner_id and l.revision=e.listing_revision
      join public.registrations seller on seller.id=own.owner_id and seller.chain_id=56 and seller.wallet_address=e.seller and seller.status in ('approved','paid')
      join siduo_shop_private.listing_policy q on q.singleton and q.revision=e.gate_revision
      where e.expires_at>clock_timestamp() order by e.expires_at desc,e.listing_id limit 1;
   storefront_status:=case when historical_min is null or historical_min<=0 then 'paused' when verified_raw is null then 'checking' when verified_raw<historical_min*1000000000000000000 then 'paused' else 'open' end;
   if storefront_status<>'open' then
     return jsonb_build_object('id',own.id,'name',own.name,'items','[]'::jsonb,'storefront_status',storefront_status);
   end if;
   select coalesce(jsonb_agg(to_jsonb(x) order by x.updated_at desc,x.id),'[]'::jsonb) into store_view
     from (select id,title,description,updated_at,price_usdt_raw::text as price_usdt,price_usdc_raw::text as price_usdc,price_so_raw::text as price_so,seller_fulfillment from siduo_shop_private.member_listings
       where owner_id=own.owner_id and status='approved' and NOT siduo_phone_pilot_closed_v1.hidden(id) and id<>'51425928-1bc0-4e91-b285-ceb18ebde3be'::uuid and id<>'b21060e1-cea4-40cc-b7ad-c375eee5997d'::uuid order by updated_at desc,id limit 50) x;
   return jsonb_build_object('id',own.id,'name',own.name,'items',store_view,'storefront_status',storefront_status);
 end if;

 if gate.minimum_so is null then raise exception 'STORE_GATE_UNSET'; end if;
 if p_op='store_open_target' then
   if jsonb_array_length(p_args)<>0 then raise exception 'SHOP_INPUT_INVALID'; end if;
   if exists(select 1 from siduo_shop_private.member_stores where owner_id=mid) then raise exception 'STORE_ALREADY_OPEN'; end if;
   return jsonb_build_object('wallet',p_actor,'minimum_raw',trim_scale(gate.minimum_so*1000000000000000000)::text,'revision',gate.revision);
 end if;
 if jsonb_array_length(p_args)<>3 or jsonb_typeof(p_args->0) is distinct from 'string' then raise exception 'INVALID_STORE'; end if;
 title_value:=btrim(p_args->>0);
 if char_length(title_value) not between 1 and 60 or title_value ~ '[[:cntrl:]]' then raise exception 'INVALID_STORE'; end if;
 if (p_args->>1) is distinct from gate.revision::text then raise exception 'STORE_GATE_CHANGED'; end if;
 if not coalesce((p_args->>2) ~ '^(0|[1-9][0-9]{0,77})$',false)
   or (p_args->>2)::numeric<gate.minimum_so*1000000000000000000 then raise exception 'STORE_SO_LOW'; end if;
 insert into siduo_shop_private.member_stores(owner_id,name,gate_revision) values(mid,title_value,gate.revision)
   on conflict(owner_id) do nothing returning * into own;
 if not found then raise exception 'STORE_ALREADY_OPEN'; end if;
 return jsonb_build_object('id',own.id,'name',own.name);
end $function$
;

CREATE OR REPLACE FUNCTION siduo_merchant_showcase_v1.product_ids(p_owner uuid)
 RETURNS TABLE(id uuid, title text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT l.id,l.title FROM siduo_shop_private.member_listings l
 WHERE l.owner_id=p_owner AND l.status='approved' AND NOT siduo_phone_pilot_closed_v1.hidden(l.id) AND l.id NOT IN('51425928-1bc0-4e91-b285-ceb18ebde3be'::uuid,'b21060e1-cea4-40cc-b7ad-c375eee5997d'::uuid)
 ORDER BY l.updated_at DESC,l.id LIMIT 50;
$function$
;

CREATE OR REPLACE FUNCTION siduo_sku_variants_v1.catalog_groups(p_actor text, p_listings uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE mid uuid;
BEGIN
 IF p_actor IS NULL OR p_actor !~ '^0x[a-f0-9]{40}$' THEN RAISE EXCEPTION 'MEMBER_REQUIRED'; END IF;
 mid:=siduo_shop_private.member_id(p_actor,false);IF mid IS NULL THEN RAISE EXCEPTION 'MEMBER_REQUIRED'; END IF;
 IF p_listings IS NULL OR cardinality(p_listings)>50 OR array_position(p_listings,NULL) IS NOT NULL THEN RAISE EXCEPTION 'INVALID_SKU_GROUP'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('groupId',g.id,'listingId',v.listing_id,'title',g.title,'kind',g.kind,
     'label',v.label,'position',v.position,'listingRevision',l.revision,'groupRevision',g.revision,'targetKind',g.target_kind,
     'serviceRegion',g.service_region,'operator',g.operator) ORDER BY g.id,v.position)
  FROM siduo_sku_variants_v1.variants v JOIN siduo_sku_variants_v1.product_groups g ON g.id=v.group_id
  JOIN siduo_shop_private.member_listings l ON l.id=v.listing_id AND l.owner_id=g.owner_id AND l.status='approved'
       AND l.title=g.title||' · '||v.label AND l.seller_fulfillment=g.fulfillment
  JOIN public.registrations r ON r.id=g.owner_id AND r.chain_id=56 AND r.status IN ('approved','paid')
  WHERE v.listing_id=ANY(p_listings) AND NOT siduo_phone_pilot_closed_v1.hidden(v.listing_id)
  AND l.id NOT IN('51425928-1bc0-4e91-b285-ceb18ebde3be'::uuid,'b21060e1-cea4-40cc-b7ad-c375eee5997d'::uuid)),'[]'::jsonb);
END $function$
;

CREATE OR REPLACE FUNCTION public.siduo_mall_offers(a text, li uuid)
 RETURNS jsonb
 LANGUAGE sql
 STRICT SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
select coalesce(jsonb_agg(jsonb_build_object('route',r.id,'asset',r.asset,'revision',r.listing_revision,'unit',r.unit_raw::text,'fee_bps',r.fee_bps,'available',i.available,'fulfillment',coalesce(r.fulfillment,'physical')) order by r.asset,r.id),'[]'::jsonb)
from siduo_mall_orders.routes r join siduo_mall_orders.inventory i on i.listing_id=r.listing_id
join siduo_shop_private.member_listings l on l.id=r.listing_id and l.revision=r.listing_revision and l.owner_id=r.seller_id and l.status='approved'
join public.registrations m on m.id=r.seller_id and m.chain_id=56 and m.status in ('approved','paid')
where r.listing_id=li and NOT siduo_phone_pilot_closed_v1.hidden(li) and r.buyer_id=siduo_mall_orders.active_member(a) and r.enabled and r.expires_at>clock_timestamp()
and exists(select 1 from siduo_mall_orders.pilot_limits p where p.route_id=r.id and p.armed and p.used_order is null and p.expires_at>clock_timestamp()) and i.enabled and i.available>0 and i.seller_revision is not null and exists(select 1 from siduo_mall_orders.global_terms g where g.singleton and g.revision>0 and g.fee_bps=r.fee_bps and g.recipient=r.recipient) and r.recipient not in (a,m.wallet_address) and exists(select 1 from siduo_shop_private.member_stores where owner_id=r.seller_id)
and r.fulfillment=l.seller_fulfillment
and r.unit_raw=(case r.asset when 'USDT' then l.price_usdt_raw when 'USDC' then l.price_usdc_raw end)
and exists(select 1 from siduo_mall_orders.control where singleton and enabled)
$function$
;
