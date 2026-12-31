-- Execute ONLY SIDUO-STAGING with existing synthetic fixture schemas. Never execute on production. No funds, no actual phone, all DDL/DML rolled back.
BEGIN;
CREATE TEMP TABLE qa_legacy_orders(listing_id uuid);
CREATE TEMP TABLE qa_credit_orders(listing_id uuid);
CREATE TEMP TABLE qa_phone_scope_results(check_name text, passed boolean);
-- Closed candidate: do not run against formal site without separate approval.
-- No real wallet addresses, no armed rows. Existing payment/settlement remains unchanged.
CREATE SCHEMA siduo_phone_pilot_qa_tx_20261231;
REVOKE ALL ON SCHEMA siduo_phone_pilot_qa_tx_20261231 FROM PUBLIC, anon, authenticated;
CREATE TABLE siduo_phone_pilot_qa_tx_20261231.scope (
 listing_id uuid PRIMARY KEY, group_id uuid NOT NULL UNIQUE,
 buyer text NOT NULL CHECK (buyer ~ '^0x[0-9a-f]{40}$'),
 seller text NOT NULL CHECK (seller ~ '^0x[0-9a-f]{40}$' AND seller<>buyer),
 request_id uuid NOT NULL UNIQUE, order_id uuid NOT NULL UNIQUE,
 asset text NOT NULL CHECK (asset IN ('SO','USDT','USDC')),
 raw numeric(78,0) NOT NULL CHECK(raw>0), fee_bps integer NOT NULL CHECK(fee_bps BETWEEN 0 AND 9999),
 listing_revision text NOT NULL CHECK(listing_revision ~ '^[1-9][0-9]*$'),
 group_revision text NOT NULL CHECK(group_revision ~ '^[1-9][0-9]*$'),
 denomination text NOT NULL CHECK(char_length(denomination) BETWEEN 1 AND 30),
 region text NOT NULL CHECK(char_length(region) BETWEEN 1 AND 40),
 carrier text NOT NULL CHECK(char_length(carrier) BETWEEN 1 AND 40),
 opens_at timestamptz NOT NULL, intake_until timestamptz NOT NULL,
 pay_until_max bigint NOT NULL, deliver_until_max bigint NOT NULL,
 armed boolean NOT NULL DEFAULT false, consumed_order uuid UNIQUE,
 CHECK (opens_at<intake_until AND intake_until<=opens_at+interval '2 hours'),
 CHECK(pay_until_max>=extract(epoch from intake_until) AND pay_until_max<=extract(epoch from intake_until)+1200),
 CHECK(deliver_until_max>pay_until_max AND deliver_until_max<=pay_until_max+7*86400),
 CHECK(consumed_order IS NULL OR consumed_order=order_id),
 CHECK(order_id=substr(encode(sha256(convert_to('SIDUO:MALL:REQUEST:3:'||buyer||':'||request_id::text,'UTF8')),'hex'),1,32)::uuid)
);
ALTER TABLE siduo_phone_pilot_qa_tx_20261231.scope ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_phone_pilot_qa_tx_20261231.scope FROM PUBLIC, anon, authenticated;
CREATE UNIQUE INDEX one_armed_phone_pilot ON siduo_phone_pilot_qa_tx_20261231.scope ((true)) WHERE armed AND consumed_order IS NULL;
CREATE FUNCTION siduo_phone_pilot_qa_tx_20261231.hidden(li uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO pg_catalog
AS $$ SELECT EXISTS(SELECT 1 FROM siduo_phone_pilot_qa_tx_20261231.scope WHERE listing_id=li) $$;
CREATE FUNCTION siduo_phone_pilot_qa_tx_20261231.active(li uuid, a text DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO pg_catalog
AS $$ SELECT EXISTS(SELECT 1 FROM siduo_phone_pilot_qa_tx_20261231.scope WHERE listing_id=li AND (a IS NULL OR buyer=a) AND armed AND consumed_order IS NULL AND now()>=opens_at AND now()<intake_until) $$;
CREATE FUNCTION siduo_phone_pilot_qa_tx_20261231.quote_ok(a text, li uuid, req uuid, oid uuid, qty int, asset_name text, gross numeric, revision text, seller_addr text, pay bigint, delivery bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO pg_catalog
AS $$ SELECT NOT siduo_phone_pilot_qa_tx_20261231.hidden(li) OR EXISTS(
 SELECT 1 FROM siduo_phone_pilot_qa_tx_20261231.scope p WHERE p.listing_id=li AND p.armed AND p.consumed_order IS NULL AND now()>=p.opens_at AND now()<p.intake_until
 AND (p.buyer,p.request_id,p.order_id,p.asset,p.raw,p.listing_revision,p.seller) IS NOT DISTINCT FROM(a,req,oid,asset_name,gross,revision,seller_addr)
 AND qty=1 AND pay<=p.pay_until_max AND delivery<=p.deliver_until_max AND delivery>pay AND pay>extract(epoch from now())) $$;
CREATE FUNCTION siduo_phone_pilot_qa_tx_20261231.guard_scope_change()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'PHONE_PILOT_HISTORY' USING ERRCODE='23514'; END IF;
 IF (to_jsonb(NEW)-'armed'-'consumed_order') IS DISTINCT FROM (to_jsonb(OLD)-'armed'-'consumed_order')
 OR (OLD.consumed_order IS NOT NULL AND (NEW.consumed_order IS DISTINCT FROM OLD.consumed_order OR NEW.armed))
 OR (OLD.consumed_order IS NULL AND NEW.consumed_order IS NOT NULL AND (NEW.armed OR NOT OLD.armed))
 THEN RAISE EXCEPTION 'PHONE_PILOT_IMMUTABLE' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER phone_pilot_history_guard BEFORE UPDATE OR DELETE ON siduo_phone_pilot_qa_tx_20261231.scope
FOR EACH ROW EXECUTE FUNCTION siduo_phone_pilot_qa_tx_20261231.guard_scope_change();
CREATE FUNCTION siduo_phone_pilot_qa_tx_20261231.guard_binding()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE p siduo_phone_pilot_qa_tx_20261231.scope%ROWTYPE;
BEGIN
 SELECT * INTO p FROM siduo_phone_pilot_qa_tx_20261231.scope WHERE listing_id=NEW.listing_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF NOT p.armed OR p.consumed_order IS NOT NULL OR clock_timestamp()<p.opens_at OR clock_timestamp()>=p.intake_until
 OR (NEW.buyer,NEW.request_id,NEW.qty,NEW.asset,NEW.kind) IS DISTINCT FROM(p.buyer,p.request_id,1,p.asset,'recharge'::text)
 OR (NEW.terms->>'listingId',NEW.terms->>'groupId',NEW.terms->>'listingRevision',NEW.terms->>'groupRevision',NEW.terms->>'label',NEW.terms->>'serviceRegion',NEW.terms->>'operator',NEW.terms->>'targetKind',NEW.terms->>'ready')
 IS DISTINCT FROM(p.listing_id::text,p.group_id::text,p.listing_revision,p.group_revision,p.denomination,p.region,p.carrier,'phone'::text,'true'::text)
 THEN RAISE EXCEPTION 'PHONE_PILOT_SCOPE' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $$;
-- Must run AFTER original recipient seal; original BEFORE seal must still verify binding.
CREATE FUNCTION siduo_phone_pilot_qa_tx_20261231.consume_ordinary()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE p siduo_phone_pilot_qa_tx_20261231.scope%ROWTYPE;
BEGIN
 SELECT * INTO p FROM siduo_phone_pilot_qa_tx_20261231.scope WHERE listing_id=NEW.listing_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF NOT p.armed OR p.consumed_order IS NOT NULL OR clock_timestamp()<p.opens_at OR clock_timestamp()>=p.intake_until
 OR (NEW.id,NEW.buyer,NEW.request_id,NEW.asset,NEW.units,NEW.total,NEW.fee) IS DISTINCT FROM(p.order_id,p.buyer,p.request_id,p.asset,1,p.raw,trunc(p.raw*p.fee_bps/10000))
 OR NEW.pay_until IS NULL OR NEW.pay_until>p.pay_until_max OR NEW.pay_until<=extract(epoch from clock_timestamp())
 OR NEW.deliver_until IS NULL OR NEW.deliver_until>p.deliver_until_max OR NEW.deliver_until<=NEW.pay_until
 OR (NEW.snapshot->>'chain',NEW.snapshot->>'buyer',NEW.snapshot->>'seller',NEW.snapshot->>'requestId',NEW.snapshot->>'orderId',NEW.snapshot->>'listingId',NEW.snapshot->>'listingRevision',NEW.snapshot->>'units',NEW.snapshot->>'asset',NEW.snapshot->>'unitRaw',NEW.snapshot->>'feeBps',NEW.snapshot->>'fulfillment',NEW.snapshot->>'payUntil',NEW.snapshot->>'deliverUntil') 
 IS DISTINCT FROM('56'::text,p.buyer,p.seller,p.request_id::text,p.order_id::text,p.listing_id::text,p.listing_revision,'1'::text,p.asset,p.raw::text,p.fee_bps::text,'digital'::text,NEW.pay_until::text,NEW.deliver_until::text)
 OR NOT EXISTS(SELECT 1 FROM siduo_recqa_recipient_20261230.binding b WHERE b.order_id=NEW.id AND b.mode='ordinary' AND b.kind='recharge' AND b.buyer=p.buyer AND b.seller=p.seller AND b.request_id=p.request_id AND b.listing_id=p.listing_id AND b.qty=1 AND b.asset=p.asset AND b.terms->>'targetKind'='phone')
 THEN RAISE EXCEPTION 'PHONE_PILOT_SCOPE' USING ERRCODE='23514'; END IF;
 UPDATE siduo_phone_pilot_qa_tx_20261231.scope SET consumed_order=NEW.id,armed=false WHERE listing_id=NEW.listing_id AND consumed_order IS NULL AND armed;
 IF NOT FOUND THEN RAISE EXCEPTION 'PHONE_PILOT_CONSUMED' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION siduo_phone_pilot_qa_tx_20261231.deny_other_order()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 IF siduo_phone_pilot_qa_tx_20261231.hidden(NEW.listing_id) THEN RAISE EXCEPTION 'PHONE_PILOT_ONLY_ORDINARY' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
-- Invoked only by authorized internal existing transaction functions; no public RPC.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA siduo_phone_pilot_qa_tx_20261231 FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA siduo_phone_pilot_qa_tx_20261231 TO service_role;
GRANT EXECUTE ON FUNCTION siduo_phone_pilot_qa_tx_20261231.hidden(uuid), siduo_phone_pilot_qa_tx_20261231.active(uuid,text), siduo_phone_pilot_qa_tx_20261231.quote_ok(text,uuid,uuid,uuid,int,text,numeric,text,text,bigint,bigint) TO service_role;
-- Candidate wiring: no actual pilot listing created or armed here.
CREATE TRIGGER phone_pilot_binding_guard BEFORE INSERT ON siduo_recqa_recipient_20261230.binding FOR EACH ROW EXECUTE FUNCTION siduo_phone_pilot_qa_tx_20261231.guard_binding();
CREATE TRIGGER phone_pilot_ordinary_consume AFTER INSERT ON siduo_recqa_v3_20261230.stock_hold FOR EACH ROW EXECUTE FUNCTION siduo_phone_pilot_qa_tx_20261231.consume_ordinary();
CREATE TRIGGER aa_phone_pilot_mixed_deny BEFORE INSERT ON siduo_recqa_v4_20261230.orders FOR EACH ROW EXECUTE FUNCTION siduo_phone_pilot_qa_tx_20261231.deny_other_order();
CREATE TRIGGER aa_phone_pilot_legacy_deny BEFORE INSERT ON pg_temp.qa_legacy_orders FOR EACH ROW EXECUTE FUNCTION siduo_phone_pilot_qa_tx_20261231.deny_other_order();
CREATE TRIGGER aa_phone_pilot_credit_deny BEFORE INSERT ON pg_temp.qa_credit_orders FOR EACH ROW EXECUTE FUNCTION siduo_phone_pilot_qa_tx_20261231.deny_other_order();

CREATE OR REPLACE FUNCTION siduo_recqa_v3_20261230.snapshot(buyer_address text, listing uuid, request_id uuid, order_id uuid, units integer, asset_name text, expiry bigint, delivery_expiry bigint)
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
 FROM siduo_recqa_shop_20261230.member_listings l
 JOIN siduo_recqa_core_20261230.registrations b ON b.wallet_address=buyer_address AND b.chain_id=56 AND b.status IN ('approved','paid')
 JOIN siduo_recqa_core_20261230.registrations m ON m.id=l.owner_id AND m.chain_id=56 AND m.status IN ('approved','paid')
 JOIN siduo_recqa_shop_20261230.member_stores ms ON ms.owner_id=m.id
 JOIN siduo_recqa_orders_20261230.inventory i ON i.listing_id=l.id AND i.enabled AND i.available>=units AND i.seller_revision IS NOT NULL
 JOIN siduo_recqa_currency_20261230.mall_policy p ON p.singleton AND asset_name=ANY(p.assets)
 LEFT JOIN siduo_recqa_currency_20261230.listing_policy lp ON lp.listing_id=l.id
 JOIN siduo_recqa_orders_20261230.global_terms g ON g.singleton AND g.revision>0
 JOIN siduo_recqa_shop_20261230.listing_policy q ON q.singleton AND q.minimum_so IS NOT NULL AND q.minimum_so>=0
 JOIN siduo_recqa_v3_20261230.eligibility e ON e.listing_id=l.id AND e.seller=m.wallet_address AND e.listing_revision=l.revision
  AND e.gate_revision=q.revision AND e.balance_raw>=q.minimum_so*1000000000000000000 AND e.expires_at>clock_timestamp()
 JOIN siduo_recqa_v3_20261230.release_routes r ON r.asset=asset_name
 CROSS JOIN LATERAL (SELECT CASE asset_name WHEN 'SO' THEN l.price_so_raw WHEN 'USDT' THEN l.price_usdt_raw WHEN 'USDC' THEN l.price_usdc_raw END unit_raw,CASE WHEN asset_name='SO' THEN p.so_fee_bps ELSE g.fee_bps END fee_bps) price
 WHERE l.id=listing AND l.status='approved' AND l.seller_fulfillment IN('physical','digital')
 AND (lp.assets IS NULL OR asset_name=ANY(lp.assets)) AND price.fee_bps BETWEEN 0 AND 9999
 AND price.unit_raw>0 AND price.unit_raw=trunc(price.unit_raw) AND price.unit_raw*units<=r.max_order_raw
 AND siduo_phone_pilot_qa_tx_20261231.quote_ok(buyer_address,listing,request_id,order_id,units,asset_name,price.unit_raw*units,l.revision::text,m.wallet_address,expiry,delivery_expiry)
 AND units BETWEEN 1 AND 100 AND expiry>extract(epoch from clock_timestamp()) AND expiry<=extract(epoch from clock_timestamp())+86400
 AND delivery_expiry>expiry AND delivery_expiry<=expiry+7776000
 AND request_id IS NOT NULL AND order_id IS NOT NULL
 AND (SELECT count(DISTINCT a) FROM unnest(ARRAY[b.wallet_address,m.wallet_address,g.recipient,r.operator,r.reviewer,r.attester,r.quote_signer]) a
      WHERE a ~ '^0x[0-9a-f]{40}$' AND a<>'0x'||repeat('0',40))=7
 AND EXISTS(SELECT 1 FROM siduo_recqa_orders_20261230.control WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT 1 FROM siduo_recqa_orders_20261230.routes WHERE enabled);
$function$
;
CREATE OR REPLACE FUNCTION siduo_recqa_sku_20261230.recharge_variant(p_listing uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT jsonb_build_object(
   'groupId',g.id,'listingId',v.listing_id,'label',v.label,'targetKind',g.target_kind,
   'groupRevision',g.revision,'listingRevision',l.revision,'title',g.title,'kind','recharge',
   'serviceRegion',g.service_region,'operator',g.operator,
   'validForSale',coalesce((CASE WHEN siduo_phone_pilot_qa_tx_20261231.hidden(p_listing) THEN siduo_phone_pilot_qa_tx_20261231.active(p_listing) AND g.target_kind='phone' ELSE gate.recharge_enabled END) AND l.owner_id=g.owner_id AND l.status='approved' AND l.title=g.title||' · '||v.label AND l.seller_fulfillment='digital'
       AND r.status IN ('approved','paid') AND r.chain_id=56,false))
 FROM siduo_recqa_sku_20261230.variants v JOIN siduo_recqa_sku_20261230.product_groups g ON g.id=v.group_id
 JOIN siduo_recqa_shop_20261230.member_listings l ON l.id=v.listing_id
 LEFT JOIN siduo_recqa_core_20261230.registrations r ON r.id=g.owner_id
 LEFT JOIN siduo_recqa_sku_20261230.gate gate ON gate.singleton
 WHERE v.listing_id=p_listing AND g.kind='recharge';
$function$
;
CREATE OR REPLACE FUNCTION siduo_recqa_recipient_20261230.requirements(p_actor text, p_listing uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE l record; v jsonb; on_recharge boolean; on_shipping boolean; sp siduo_recqa_recipient_20261230.shipping_policy%ROWTYPE;
BEGIN
 IF NOT siduo_recqa_v3_20261230.member_actor_v3(p_actor) THEN RAISE EXCEPTION 'MEMBER_REQUIRED'; END IF;
 SELECT m.* INTO l FROM siduo_recqa_shop_20261230.member_listings m JOIN siduo_recqa_core_20261230.registrations r ON r.id=m.owner_id AND r.chain_id=56 AND r.status IN ('approved','paid') WHERE m.id=p_listing;
 IF NOT FOUND OR (siduo_phone_pilot_qa_tx_20261231.hidden(p_listing) AND NOT siduo_phone_pilot_qa_tx_20261231.active(p_listing,p_actor)) THEN RETURN jsonb_build_object('kind','unavailable','ready',false); END IF;
 v:=siduo_recqa_sku_20261230.recharge_variant(p_listing);
 SELECT recharge_enabled,shipping_enabled INTO on_recharge,on_shipping FROM siduo_recqa_recipient_20261230.gate WHERE singleton;
 IF v IS NOT NULL THEN
  -- The SKU remains a recharge SKU even after seller withdraws it; the two gates both must pass.
  RETURN jsonb_build_object('kind','recharge','ready',(CASE WHEN siduo_phone_pilot_qa_tx_20261231.hidden(p_listing) THEN siduo_phone_pilot_qa_tx_20261231.active(p_listing,p_actor) AND v->>'targetKind'='phone' ELSE coalesce(on_recharge,false) END) AND coalesce((v->>'validForSale')::boolean,false) AND l.status='approved' AND l.seller_fulfillment='digital',
   'listingId',l.id,'listingRevision',l.revision::text,'groupId',v->>'groupId','groupRevision',v->>'groupRevision','label',v->>'label','targetKind',v->>'targetKind',
   'title',v->>'title','serviceRegion',coalesce(v->>'serviceRegion',''),'operator',coalesce(v->>'operator',''));
 END IF;
 IF l.seller_fulfillment='physical' AND coalesce(on_shipping,false) THEN
  SELECT * INTO sp FROM siduo_recqa_recipient_20261230.shipping_policy WHERE listing_id=l.id AND owner_id=l.owner_id;
  IF FOUND THEN RETURN jsonb_build_object('kind','shipping','ready',l.status='approved','listingId',l.id,'listingRevision',l.revision::text,'title',l.title,'shippingRevision',sp.revision::text,'allowedCountries',to_jsonb(sp.countries),'freightIncluded',true);END IF;
 END IF;
 RETURN jsonb_build_object('kind','none','ready',l.status='approved','listingId',l.id,'listingRevision',l.revision::text);
END $function$
;
CREATE OR REPLACE FUNCTION siduo_recqa_sku_20261230.create_group(p_actor text, p_request uuid, p_payload jsonb, p_gate_revision integer, p_verified_balance text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE mid uuid; title_v text; desc_v text; kind_v text; fulfill_v text; target_v text; region_v text; operator_v text; items jsonb;
 fingerprint bytea; old_g siduo_recqa_sku_20261230.product_groups%rowtype; enabled_row siduo_recqa_sku_20261230.gate%rowtype;
 item jsonb; pos integer; label_v text; prices jsonb; listing uuid; original_result jsonb;
 pilot siduo_phone_pilot_qa_tx_20261231.scope%ROWTYPE; is_pilot boolean;
BEGIN
 IF p_actor IS NULL OR p_actor !~ '^0x[a-f0-9]{40}$' THEN RAISE EXCEPTION 'MEMBER_REQUIRED'; END IF;
 mid:=siduo_recqa_shop_20261230.member_id(p_actor,true);
 IF mid IS NULL THEN RAISE EXCEPTION 'MEMBER_REQUIRED'; END IF;
 IF p_request IS NULL OR p_request::text !~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
   OR (SELECT count(*) FROM jsonb_object_keys(p_payload))<>8 OR NOT (p_payload ?& ARRAY['title','description','kind','fulfillment','targetKind','serviceRegion','operator','variants']) THEN RAISE EXCEPTION 'INVALID_SKU_GROUP'; END IF;
 IF jsonb_typeof(p_payload->'title')<>'string' OR jsonb_typeof(p_payload->'description')<>'string' OR jsonb_typeof(p_payload->'kind')<>'string' OR jsonb_typeof(p_payload->'fulfillment')<>'string'
 OR jsonb_typeof(p_payload->'targetKind') NOT IN ('string','null') OR jsonb_typeof(p_payload->'serviceRegion')<>'string' OR jsonb_typeof(p_payload->'operator')<>'string' OR jsonb_typeof(p_payload->'variants')<>'array' THEN RAISE EXCEPTION 'INVALID_SKU_GROUP'; END IF;
 title_v:=p_payload->>'title';desc_v:=p_payload->>'description';kind_v:=p_payload->>'kind';fulfill_v:=p_payload->>'fulfillment';target_v:=p_payload->>'targetKind';region_v:=p_payload->>'serviceRegion';operator_v:=p_payload->>'operator';items:=p_payload->'variants';
 SELECT * INTO pilot FROM siduo_phone_pilot_qa_tx_20261231.scope WHERE group_id=p_request FOR SHARE; is_pilot:=FOUND;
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
 SELECT * INTO old_g FROM siduo_recqa_sku_20261230.product_groups WHERE id=p_request FOR UPDATE;
 IF FOUND THEN
   IF old_g.owner_id<>mid OR old_g.request_fingerprint<>fingerprint THEN RAISE EXCEPTION 'SKU_REQUEST_CONFLICT'; END IF;
   RETURN siduo_recqa_sku_20261230.group_result(old_g.id);
 END IF;
 SELECT * INTO STRICT enabled_row FROM siduo_recqa_sku_20261230.gate WHERE singleton FOR SHARE;
 IF (kind_v='recharge' AND NOT enabled_row.recharge_enabled AND NOT is_pilot) OR (kind_v='standard' AND NOT enabled_row.standard_enabled) THEN RAISE EXCEPTION 'SKU_MODE_CLOSED'; END IF;
 IF p_gate_revision IS NULL OR p_gate_revision<1 OR p_verified_balance IS NULL OR p_verified_balance !~ '^(0|[1-9][0-9]{0,77})$' THEN RAISE EXCEPTION 'INVALID_LISTING_GATE'; END IF;
 INSERT INTO siduo_recqa_sku_20261230.product_groups(id,owner_id,title,kind,fulfillment,target_kind,service_region,operator,request_fingerprint)
 VALUES(p_request,mid,title_v,kind_v,fulfill_v,target_v,region_v,operator_v,fingerprint)
 ON CONFLICT (id) DO NOTHING;
 IF NOT FOUND THEN
   SELECT * INTO STRICT old_g FROM siduo_recqa_sku_20261230.product_groups WHERE id=p_request FOR UPDATE;
   IF old_g.owner_id<>mid OR old_g.request_fingerprint<>fingerprint THEN RAISE EXCEPTION 'SKU_REQUEST_CONFLICT'; END IF;
   RETURN siduo_recqa_sku_20261230.group_result(old_g.id);
 END IF;
 FOR item,pos IN SELECT value,ordinality::integer FROM jsonb_array_elements(items) WITH ORDINALITY LOOP
   label_v:=item->>'label';listing:=CASE WHEN is_pilot THEN pilot.listing_id ELSE gen_random_uuid() END;
   prices:=(item->'prices')||jsonb_build_object('fulfillment',fulfill_v,'stock',(item->>'stock')::integer);
   original_result:=siduo_recqa_shop_20261230.member_listing_request(
     p_actor,'listing_save',jsonb_build_array(listing,0,title_v||' · '||label_v,desc_v,NULL,prices,p_gate_revision,p_verified_balance),
     replace(gen_random_uuid()::text,'-',''),clock_timestamp()
   );
   IF original_result->>'id'<>listing::text OR original_result->>'status'<>'pending' THEN RAISE EXCEPTION 'SKU_LISTING_CHANGED'; END IF;
   INSERT INTO siduo_recqa_sku_20261230.variants(group_id,listing_id,label,position) VALUES(p_request,listing,label_v,pos);
 END LOOP;
 RETURN siduo_recqa_sku_20261230.group_result(p_request);
END $function$
;
CREATE OR REPLACE FUNCTION siduo_recqa_sku_20261230.catalog_groups(p_actor text, p_listings uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE mid uuid;
BEGIN
 IF p_actor IS NULL OR p_actor !~ '^0x[a-f0-9]{40}$' THEN RAISE EXCEPTION 'MEMBER_REQUIRED'; END IF;
 mid:=siduo_recqa_shop_20261230.member_id(p_actor,false);IF mid IS NULL THEN RAISE EXCEPTION 'MEMBER_REQUIRED'; END IF;
 IF p_listings IS NULL OR cardinality(p_listings)>50 OR array_position(p_listings,NULL) IS NOT NULL THEN RAISE EXCEPTION 'INVALID_SKU_GROUP'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('groupId',g.id,'listingId',v.listing_id,'title',g.title,'kind',g.kind,
     'label',v.label,'position',v.position,'listingRevision',l.revision,'groupRevision',g.revision,'targetKind',g.target_kind,
     'serviceRegion',g.service_region,'operator',g.operator) ORDER BY g.id,v.position)
  FROM siduo_recqa_sku_20261230.variants v JOIN siduo_recqa_sku_20261230.product_groups g ON g.id=v.group_id
  JOIN siduo_recqa_shop_20261230.member_listings l ON l.id=v.listing_id AND l.owner_id=g.owner_id AND l.status='approved'
       AND l.title=g.title||' · '||v.label AND l.seller_fulfillment=g.fulfillment
  JOIN siduo_recqa_core_20261230.registrations r ON r.id=g.owner_id AND r.chain_id=56 AND r.status IN ('approved','paid')
  WHERE v.listing_id=ANY(p_listings) AND NOT siduo_phone_pilot_qa_tx_20261231.hidden(v.listing_id)
  AND l.id NOT IN('51425928-1bc0-4e91-b285-ceb18ebde3be'::uuid,'b21060e1-cea4-40cc-b7ad-c375eee5997d'::uuid)),'[]'::jsonb);
END $function$
;
-- Candidate only. No scope rows created, no financial operations.
-- Dedicated private role-scoped read. Never expose a raw scope-table RPC.
CREATE FUNCTION siduo_phone_pilot_qa_tx_20261231.read_offer(a text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE p siduo_phone_pilot_qa_tx_20261231.scope%ROWTYPE;l siduo_recqa_shop_20261230.member_listings%ROWTYPE;t jsonb;price_raw numeric;g_exists boolean;
BEGIN
 IF NOT siduo_recqa_v3_20261230.member_actor_v3(a) THEN RETURN NULL;END IF;
 SELECT * INTO p FROM siduo_phone_pilot_qa_tx_20261231.scope WHERE a IN(buyer,seller)
 ORDER BY (armed AND consumed_order IS NULL AND now()>=opens_at AND now()<intake_until) DESC, (consumed_order IS NULL AND now()<intake_until) DESC, opens_at DESC,listing_id LIMIT 1;
 IF NOT FOUND THEN RETURN NULL;END IF;
 IF a=p.seller THEN
  IF p.consumed_order IS NOT NULL THEN RETURN jsonb_build_object('role','seller','status','consumed','orderId',p.consumed_order);END IF;
  IF now()>=p.intake_until THEN RETURN jsonb_build_object('role','seller','status','closed');END IF;
  g_exists:=EXISTS(SELECT 1 FROM siduo_recqa_sku_20261230.product_groups g JOIN siduo_recqa_sku_20261230.variants v ON v.group_id=g.id JOIN siduo_recqa_core_20261230.registrations r ON r.id=g.owner_id WHERE g.id=p.group_id AND v.listing_id=p.listing_id AND r.wallet_address=a AND g.kind='recharge' AND g.target_kind='phone');
  IF g_exists THEN
   SELECT * INTO l FROM siduo_recqa_shop_20261230.member_listings WHERE id=p.listing_id;
   RETURN jsonb_build_object('role','seller','status','submitted','groupId',p.group_id,'listingId',p.listing_id,'listingState',l.status,'asset',p.asset,'grossRaw',p.raw::text,'denomination',p.denomination,'serviceRegion',p.region,'operator',p.carrier,'intakeUntil',p.intake_until);
  END IF;
  RETURN jsonb_build_object('role','seller','status','setup','groupId',p.group_id,'listingId',p.listing_id,'asset',p.asset,'grossRaw',p.raw::text,'denomination',p.denomination,'serviceRegion',p.region,'operator',p.carrier,'intakeUntil',p.intake_until);
 END IF;
 IF p.consumed_order IS NOT NULL THEN RETURN jsonb_build_object('role','buyer','status','consumed','orderId',p.consumed_order);END IF;
 IF NOT siduo_phone_pilot_qa_tx_20261231.active(p.listing_id,a) THEN RETURN jsonb_build_object('role','buyer','status','closed');END IF;
 t:=siduo_recqa_recipient_20261230.requirements(a,p.listing_id);
 SELECT * INTO l FROM siduo_recqa_shop_20261230.member_listings WHERE id=p.listing_id AND status='approved' AND revision::text=p.listing_revision;
 IF NOT FOUND OR t->>'ready' IS DISTINCT FROM 'true' OR t->>'targetKind' IS DISTINCT FROM 'phone'
 OR (t->>'groupId',t->>'groupRevision',t->>'label',t->>'serviceRegion',t->>'operator') IS DISTINCT FROM(p.group_id::text,p.group_revision,p.denomination,p.region,p.carrier) THEN RETURN jsonb_build_object('role','buyer','status','closed');END IF;
 price_raw:=CASE p.asset WHEN 'SO' THEN l.price_so_raw WHEN 'USDT' THEN l.price_usdt_raw ELSE l.price_usdc_raw END;
 IF price_raw IS DISTINCT FROM p.raw THEN RETURN jsonb_build_object('role','buyer','status','closed');END IF;
 RETURN jsonb_build_object('role','buyer','status','available','listingId',p.listing_id,'title',l.title,'asset',p.asset,'grossRaw',p.raw::text,'feeBps',p.fee_bps,'requestId',p.request_id,'orderId',p.order_id,'denomination',p.denomination,'serviceRegion',p.region,'operator',p.carrier,'intakeUntil',p.intake_until);
END $$;
REVOKE ALL ON FUNCTION siduo_phone_pilot_qa_tx_20261231.read_offer(text) FROM PUBLIC,anon,authenticated,service_role;

UPDATE siduo_recqa_v3_20261230.eligibility SET expires_at=clock_timestamp()+interval '1 hour' WHERE listing_id='c522f529-69ce-44bd-81a3-cae7884af9ba';
DO $qa$
DECLARE li uuid:='c522f529-69ce-44bd-81a3-cae7884af9ba'; g uuid:='00000000-0000-4000-8000-000000000101';
 b text:='0x'||repeat('9',40); s text:='0x'||repeat('1',40); outsider text:='0x'||repeat('2',40);
 req uuid:='fdec2000-0000-4000-8000-000000000002'; oid uuid:='fdec2000-0000-4000-8000-000000000001';
 badreq uuid:='fdec2000-0000-4000-8000-000000000003'; otherli uuid:='fdec2000-0000-4000-8000-000000000004';
 t jsonb; q jsonb; snap jsonb; now_s bigint:=extract(epoch from clock_timestamp())::bigint; p bigint; d bigint; denied boolean; beforestock int;
BEGIN
 oid:=substr(encode(sha256(convert_to('SIDUO:MALL:REQUEST:3:'||b||':'||req::text,'UTF8')),'hex'),1,32)::uuid;
 p:=now_s+1200;d:=now_s+7*86400;
 INSERT INTO siduo_phone_pilot_qa_tx_20261231.scope(listing_id,group_id,buyer,seller,request_id,order_id,asset,raw,fee_bps,listing_revision,group_revision,denomination,region,carrier,opens_at,intake_until,pay_until_max,deliver_until_max)
 VALUES(li,g,b,s,req,oid,'USDT',3000000000000000000,500,'1','1','30','Test region','Test operator',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '30 minutes',now_s+2400,now_s+7*86400+1800);
 t:=siduo_recqa_recipient_20261230.requirements(b,li);
 INSERT INTO qa_phone_scope_results VALUES('hidden forever',siduo_phone_pilot_qa_tx_20261231.hidden(li)),('unrelated not hidden',NOT siduo_phone_pilot_qa_tx_20261231.hidden(otherli)),('default closed',NOT siduo_phone_pilot_qa_tx_20261231.active(li,b));
 denied:=false;BEGIN PERFORM siduo_recqa_recipient_20261230.prepare(b,li,req,1,'USDT',t,repeat('a',16),repeat('b',48),repeat('c',64));EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('unarmed prepare denied',denied);
 UPDATE siduo_phone_pilot_qa_tx_20261231.scope SET armed=true WHERE listing_id=li;
 t:=siduo_recqa_recipient_20261230.requirements(b,li);
 INSERT INTO qa_phone_scope_results VALUES('global recipient still false',NOT (SELECT recharge_enabled FROM siduo_recqa_recipient_20261230.gate WHERE singleton)),('global SKU gate still false',NOT (SELECT recharge_enabled FROM siduo_recqa_sku_20261230.gate WHERE singleton)),('pilot buyer requirements ready',t->>'ready'='true'),('outsider requirements unavailable',siduo_recqa_recipient_20261230.requirements(outsider,li)->>'kind'='unavailable');
 INSERT INTO qa_phone_scope_results VALUES
('quote exact',siduo_phone_pilot_qa_tx_20261231.quote_ok(b,li,req,oid,1,'USDT',3000000000000000000,'1',s,p,d)),
('quote wrong amount',NOT siduo_phone_pilot_qa_tx_20261231.quote_ok(b,li,req,oid,1,'USDT',3000000000000000001,'1',s,p,d)),
('quote outsider',NOT siduo_phone_pilot_qa_tx_20261231.quote_ok(outsider,li,req,oid,1,'USDT',3000000000000000000,'1',s,p,d)),
('quote wrong deadline',NOT siduo_phone_pilot_qa_tx_20261231.quote_ok(b,li,req,oid,1,'USDT',3000000000000000000,'1',s,p,d+99999)),
('quote normal unaffected',siduo_phone_pilot_qa_tx_20261231.quote_ok(outsider,otherli,req,oid,2,'SO',1,'1',s,p,d));
INSERT INTO qa_phone_scope_results VALUES('private offer only buyer',siduo_phone_pilot_qa_tx_20261231.read_offer(b)->>'status'='available' AND siduo_phone_pilot_qa_tx_20261231.read_offer(b)->>'requestId'=req::text AND siduo_phone_pilot_qa_tx_20261231.read_offer(b)->>'orderId'=oid::text),('private amount frozen',siduo_phone_pilot_qa_tx_20261231.read_offer(b)->>'grossRaw'='3000000000000000000'),('outsider offer denied',siduo_phone_pilot_qa_tx_20261231.read_offer(outsider) IS NULL),('seller sees own submission not buyer offer',siduo_phone_pilot_qa_tx_20261231.read_offer(s)->>'status'='submitted' AND siduo_phone_pilot_qa_tx_20261231.read_offer(s)->>'role'='seller');
INSERT INTO qa_phone_scope_results VALUES('buyer active',siduo_phone_pilot_qa_tx_20261231.active(li,b)),('outsider not active',NOT siduo_phone_pilot_qa_tx_20261231.active(li,outsider));
 denied:=false;BEGIN PERFORM siduo_recqa_recipient_20261230.prepare(outsider,li,req,1,'USDT',t,repeat('a',16),repeat('b',48),repeat('c',64));EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('wrong buyer denied',denied);
 denied:=false;BEGIN PERFORM siduo_recqa_recipient_20261230.prepare(b,li,badreq,1,'USDT',t,repeat('a',16),repeat('b',48),repeat('c',64));EXCEPTION WHEN check_violation THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('wrong request denied',denied);
 denied:=false;BEGIN PERFORM siduo_recqa_recipient_20261230.prepare(b,li,req,1,'USDC',t,repeat('a',16),repeat('b',48),repeat('c',64));EXCEPTION WHEN check_violation THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('wrong currency denied',denied);
 BEGIN PERFORM siduo_recqa_recipient_20261230.prepare(b,li,req,2,'USDT',t,repeat('a',16),repeat('b',48),repeat('c',64));denied:=false;EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('wrong quantity denied',denied);
 q:=siduo_recqa_recipient_20261230.prepare(b,li,req,1,'USDT',t,repeat('a',16),repeat('b',48),repeat('c',64));INSERT INTO qa_phone_scope_results VALUES('exact prepare',q->>'status'='prepared');
 q:=siduo_recqa_recipient_20261230.prepare(b,li,req,1,'USDT',t,repeat('a',16),repeat('b',48),repeat('c',64));INSERT INTO qa_phone_scope_results VALUES('identical prepare retry',q->>'status'='prepared');
 denied:=false;BEGIN INSERT INTO qa_legacy_orders VALUES(li);EXCEPTION WHEN check_violation THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('legacy rejected',denied);
 denied:=false;BEGIN INSERT INTO qa_credit_orders VALUES(li);EXCEPTION WHEN check_violation THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('credit-only rejected',denied);
 INSERT INTO qa_legacy_orders VALUES(otherli);INSERT INTO qa_credit_orders VALUES(otherli);INSERT INTO qa_phone_scope_results VALUES('legacy unrelated unaffected',EXISTS(SELECT 1 FROM qa_legacy_orders WHERE listing_id=otherli)),('credit unrelated unaffected',EXISTS(SELECT 1 FROM qa_credit_orders WHERE listing_id=otherli));
 snap:=siduo_recqa_v3_20261230.snapshot(b,li,req,oid,1,'USDT',p,d);
 denied:=false;BEGIN INSERT INTO siduo_recqa_v4_20261230.orders(id,buyer_wallet,seller_wallet,request_id,listing_id,base_snapshot,units,state,deliver_until) VALUES(oid,b,s,req,li,snap,1,'reserved',d);EXCEPTION WHEN check_violation THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('mixed rejected at insert',denied);
 SELECT available INTO beforestock FROM siduo_recqa_orders_20261230.inventory WHERE listing_id=li;
 -- Invalid maximum price: temporarily construct a mismatched snapshot; original snapshot rejects before insert.
 q:=siduo_recqa_v3_20261230.reserve_fixture(b,li,req,oid,1,'USDT',p,d,jsonb_set(snap,'{unitRaw}','"999"'::jsonb));INSERT INTO qa_phone_scope_results VALUES('changed price denied',q IS NULL),('stock unchanged on failure',(SELECT available=beforestock FROM siduo_recqa_orders_20261230.inventory WHERE listing_id=li));
 -- Wrong order ID with otherwise valid DB snapshot: recipient seal passes, guard rejects and subtransaction rolls back.
 q:=siduo_recqa_v3_20261230.reserve_fixture(b,li,req,badreq,1,'USDT',p,d,siduo_recqa_v3_20261230.snapshot(b,li,req,badreq,1,'USDT',p,d));INSERT INTO qa_phone_scope_results VALUES('wrong order id rolled back',q IS NULL),('binding unchanged after rejected order',(SELECT order_id IS NULL FROM siduo_recqa_recipient_20261230.binding WHERE buyer=b AND request_id=req));
 q:=siduo_recqa_v3_20261230.reserve_fixture(b,li,req,oid,1,'USDT',p,d,snap);
 INSERT INTO qa_phone_scope_results VALUES('valid ordinary reserved',q IS NOT NULL),('one stock consumed',(SELECT available=beforestock-1 FROM siduo_recqa_orders_20261230.inventory WHERE listing_id=li)),('scope consumed only once',(SELECT consumed_order=oid AND NOT armed FROM siduo_phone_pilot_qa_tx_20261231.scope WHERE listing_id=li)),('intake closed after reserve',NOT siduo_phone_pilot_qa_tx_20261231.active(li,b)),('binding exact original',(SELECT order_id=oid FROM siduo_recqa_recipient_20261230.binding WHERE buyer=b AND request_id=req));
 q:=siduo_recqa_v3_20261230.reserve_fixture(b,li,req,oid,1,'USDT',p,d,snap);
 INSERT INTO qa_phone_scope_results VALUES('idempotent retry same order',q IS NOT NULL AND q->>'id'=oid::text),('stock not decremented twice',(SELECT available=beforestock-1 FROM siduo_recqa_orders_20261230.inventory WHERE listing_id=li));
 INSERT INTO qa_phone_scope_results VALUES('buyer sees exact consumed order',siduo_phone_pilot_qa_tx_20261231.read_offer(b)->>'status'='consumed' AND siduo_phone_pilot_qa_tx_20261231.read_offer(b)->>'orderId'=oid::text),('seller sees exact consumed order',siduo_phone_pilot_qa_tx_20261231.read_offer(s)->>'status'='consumed' AND siduo_phone_pilot_qa_tx_20261231.read_offer(s)->>'orderId'=oid::text);
 denied:=false;BEGIN UPDATE siduo_phone_pilot_qa_tx_20261231.scope SET armed=true WHERE listing_id=li;EXCEPTION WHEN check_violation THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('cannot rearm consumed',denied);
 denied:=false;BEGIN UPDATE siduo_phone_pilot_qa_tx_20261231.scope SET consumed_order=NULL WHERE listing_id=li;EXCEPTION WHEN check_violation THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('cannot clear consumption',denied);
 denied:=false;BEGIN DELETE FROM siduo_phone_pilot_qa_tx_20261231.scope WHERE listing_id=li;EXCEPTION WHEN check_violation THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('cannot delete hidden pilot',denied);
 denied:=false;BEGIN UPDATE siduo_phone_pilot_qa_tx_20261231.scope SET raw=raw+1 WHERE listing_id=li;EXCEPTION WHEN check_violation THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('no scope modification',denied);
END $qa$;
DO $qa_setup$
DECLARE li uuid:='fdec3000-0000-4000-8000-000000000004';g uuid:='fdec3000-0000-4000-8000-000000000010';r uuid:='fdec3000-0000-4000-8000-000000000002';o uuid:='fdec3000-0000-4000-8000-000000000001';
buyer text:='0x'||repeat('9',40);seller text:='0x'||repeat('1',40);wrong text:='0x'||repeat('2',40);
aftert jsonb; data jsonb; payload jsonb; denied boolean; ts bigint:=extract(epoch from clock_timestamp())::bigint;
BEGIN
 o:=substr(encode(sha256(convert_to('SIDUO:MALL:REQUEST:3:'||buyer||':'||r::text,'UTF8')),'hex'),1,32)::uuid;
 INSERT INTO siduo_phone_pilot_qa_tx_20261231.scope(listing_id,group_id,buyer,seller,request_id,order_id,asset,raw,fee_bps,listing_revision,group_revision,denomination,region,carrier,opens_at,intake_until,pay_until_max,deliver_until_max)
 VALUES(li,g,buyer,seller,r,o,'USDT',3000000000000000000,500,'2','1','30','Test region','Test operator',clock_timestamp()+interval '5 minutes',clock_timestamp()+interval '30 minutes',ts+2400,ts+7*86400+1800);
 INSERT INTO qa_phone_scope_results VALUES('unarmed future buyer sees only closed',siduo_phone_pilot_qa_tx_20261231.read_offer(buyer)='{"role":"buyer","status":"closed"}'::jsonb),('seller setup only exact group',siduo_phone_pilot_qa_tx_20261231.read_offer(seller)->>'status'='setup' AND siduo_phone_pilot_qa_tx_20261231.read_offer(seller)->>'groupId'=g::text),('wrong seller no private offer',siduo_phone_pilot_qa_tx_20261231.read_offer(wrong) IS NULL);
 payload:=jsonb_build_object('title','QA PRIVATE PHONE TOPUP','description','Synthetic QA only','kind','recharge','fulfillment','digital','targetKind','phone','serviceRegion','Test region','operator','Test operator','variants',jsonb_build_array(jsonb_build_object('label','30','prices',jsonb_build_object('USDT','3000000000000000000','USDC',NULL,'SO',NULL),'stock',1)));
 denied:=false;BEGIN PERFORM siduo_recqa_sku_20261230.create_group(wrong,g,payload,1,'100000000000000000000');EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('wrong seller SKU denied',denied);
 denied:=false;BEGIN PERFORM siduo_recqa_sku_20261230.create_group(seller,g,jsonb_set(payload,'{variants,0,prices,USDT}','"1000"'::jsonb),1,'100000000000000000000');EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('wrong price SKU denied',denied);
 denied:=false;BEGIN PERFORM siduo_recqa_sku_20261230.create_group(seller,g,jsonb_set(payload,'{variants,0,stock}','2'::jsonb),1,'100000000000000000000');EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('wrong stock SKU denied',denied);
 denied:=false;BEGIN PERFORM siduo_recqa_sku_20261230.create_group(seller,g,jsonb_set(payload,'{targetKind}','"account"'::jsonb),1,'100000000000000000000');EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('account SKU denied',denied);
 denied:=false;BEGIN PERFORM siduo_recqa_sku_20261230.create_group(seller,'fdec3000-0000-4000-8000-000000000011',jsonb_set(payload,'{variants}',(payload->'variants')||jsonb_build_array(jsonb_build_object('label','40','prices',jsonb_build_object('USDT','4000000000000000000','USDC',NULL,'SO',NULL),'stock',1))),1,'100000000000000000000');EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_phone_scope_results VALUES('global recharge SKU still closed',denied);
 data:=siduo_recqa_sku_20261230.create_group(seller,g,payload,1,'100000000000000000000');
 INSERT INTO qa_phone_scope_results VALUES('pilot exact SKU one child created',exists(select 1 from siduo_recqa_sku_20261230.variants where group_id=g and listing_id=li AND label='30') AND (SELECT count(*) FROM siduo_recqa_sku_20261230.variants WHERE group_id=g)=1),('pilot listing pending, no sale',exists(select 1 from siduo_recqa_shop_20261230.member_listings where id=li and status='pending')),('pilot setup not armed',NOT siduo_phone_pilot_qa_tx_20261231.active(li,buyer));
 INSERT INTO qa_phone_scope_results VALUES('seller submitted private listing pending',siduo_phone_pilot_qa_tx_20261231.read_offer(seller)->>'status'='submitted' AND siduo_phone_pilot_qa_tx_20261231.read_offer(seller)->>'listingState'='pending' AND siduo_phone_pilot_qa_tx_20261231.read_offer(seller)->>'groupId'=g::text);
 aftert:=siduo_recqa_sku_20261230.create_group(seller,g,payload,1,'100000000000000000000');
 INSERT INTO qa_phone_scope_results VALUES('pilot SKU retry identical',data=aftert),('approved old synthetic pilot excluded from SKU catalog',siduo_recqa_sku_20261230.catalog_groups(buyer,ARRAY['c522f529-69ce-44bd-81a3-cae7884af9ba'::uuid])='[]'::jsonb);
END $qa_setup$;
SELECT count(*) total,count(*) FILTER(WHERE passed) passed, jsonb_agg(check_name) FILTER(WHERE NOT passed OR passed IS NULL) failures FROM qa_phone_scope_results;
ROLLBACK;