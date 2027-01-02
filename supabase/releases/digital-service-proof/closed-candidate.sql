-- CLOSED CANDIDATE ONLY; no existing listing is activated or enrolled.
DO $guard$ BEGIN
 IF md5(pg_get_functiondef('siduo_multi_asset_invoice_closed.declare_delivery_fixture(text,uuid,text)'::regprocedure))<>'eb6df97312ad442361a6998baaeb58ec' OR md5(pg_get_functiondef('siduo_multi_asset_invoice_closed.member_orders_v3(text)'::regprocedure))<>'a111482b19e7edd4efd2c9524f1e8c0f' OR md5(pg_get_functiondef('siduo_multi_asset_invoice_closed.reviewer_orders_v3(text)'::regprocedure))<>'81aaefcd2c7f67813f1aaae244cf0e50' THEN RAISE EXCEPTION 'DIGITAL_PROOF_BASE_CHANGED';END IF;
END $guard$;
CREATE SCHEMA siduo_digital_service_proof_v1;
REVOKE ALL ON SCHEMA siduo_digital_service_proof_v1 FROM PUBLIC,anon,authenticated;
CREATE TABLE siduo_digital_service_proof_v1.scope(listing_id uuid PRIMARY KEY REFERENCES siduo_shop_private.member_listings(id), enrolled_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE siduo_digital_service_proof_v1.receipts(order_id uuid PRIMARY KEY REFERENCES siduo_multi_asset_invoice_closed.order_manifest(order_id),seller text NOT NULL CHECK(seller~'^0x[a-f0-9]{40}$'),receipt_ref text NOT NULL CHECK(receipt_ref~'^[A-Za-z0-9][A-Za-z0-9._-]{5,95}$'),delivery_digest text NOT NULL UNIQUE CHECK(delivery_digest~'^0x[a-f0-9]{64}$'),declared_at timestamptz NOT NULL,UNIQUE(seller,receipt_ref));
ALTER TABLE siduo_digital_service_proof_v1.scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_digital_service_proof_v1.receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA siduo_digital_service_proof_v1 FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION siduo_multi_asset_invoice_closed.declare_delivery_fixture(a text, oid uuid, tracking_number text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE h siduo_multi_asset_invoice_closed.stock_hold%ROWTYPE;m siduo_multi_asset_invoice_closed.order_manifest%ROWTYPE;old siduo_multi_asset_invoice_closed.seller_delivery%ROWTYPE;mode text;tr text;stamp timestamptz:=date_trunc('second',clock_timestamp());digest text; proof_required boolean:=false; proof_ref text;
BEGIN
 PERFORM 1 FROM siduo_mall_orders.control WHERE singleton AND NOT enabled FOR UPDATE;IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO h FROM siduo_multi_asset_invoice_closed.stock_hold WHERE id=oid FOR UPDATE;IF NOT FOUND OR h.snapshot->>'seller' IS DISTINCT FROM a THEN RETURN NULL;END IF;
 SELECT * INTO m FROM siduo_multi_asset_invoice_closed.order_manifest WHERE order_id=oid;IF NOT FOUND THEN RETURN NULL;END IF;
 IF EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.terminal_order WHERE order_id=oid) OR EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.lifecycle_receipt WHERE order_id=oid AND kind IN('refund_requested','refund_attested','refund_reviewed','delivery_accepted','delivery_reviewed')) THEN RETURN NULL;END IF;
 IF NOT EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.lifecycle_receipt WHERE order_id=oid AND kind='payment_attested') OR extract(epoch from stamp)>h.deliver_until THEN RETURN NULL;END IF;
 mode:=h.snapshot->>'fulfillment';tr:=nullif(btrim(tracking_number),'');
 proof_required:=mode='digital' AND EXISTS(SELECT 1 FROM siduo_digital_service_proof_v1.scope g WHERE g.listing_id=h.listing_id);
 IF proof_required THEN IF tr IS NULL OR tr !~ '^[A-Za-z0-9][A-Za-z0-9._-]{5,95}$' THEN RETURN NULL; END IF; proof_ref:=tr;tr:=NULL;END IF;
 IF mode NOT IN('physical','digital') OR mode='digital' AND tr IS NOT NULL OR mode='physical' AND (tr IS NULL OR char_length(tr)>128 OR tr~'[[:cntrl:]]') THEN RETURN NULL;END IF;
 SELECT * INTO old FROM siduo_multi_asset_invoice_closed.seller_delivery WHERE order_id=oid;
 IF FOUND THEN RETURN CASE WHEN (old.seller,old.fulfillment,old.tracking) IS NOT DISTINCT FROM(a,mode,tr) AND (NOT proof_required OR EXISTS(SELECT 1 FROM siduo_digital_service_proof_v1.receipts z WHERE z.order_id=oid AND z.seller=a AND z.receipt_ref=proof_ref AND z.delivery_digest=old.delivery_digest)) THEN jsonb_build_object('status','existing','orderId',oid,'deliveryDigest',old.delivery_digest,'declaredAt',old.declared_at) ELSE NULL END;END IF;
 digest:='0x'||encode(sha256(convert_to(jsonb_build_array('SIDUO:MALL:DELIVERY:3',oid::text,m.order_key,m.snapshot_hash,a,mode,tr,floor(extract(epoch from stamp)))::text,'UTF8')),'hex');
 IF proof_required THEN digest:='0x'||encode(sha256(convert_to(jsonb_build_array('SIDUO:MALL:DIGITAL-PROOF:1',oid::text,m.order_key,m.snapshot_hash,a,proof_ref,floor(extract(epoch from stamp)))::text,'UTF8')),'hex');END IF;
 INSERT INTO siduo_multi_asset_invoice_closed.seller_delivery VALUES(oid,a,mode,tr,digest,stamp);
 IF proof_required THEN INSERT INTO siduo_digital_service_proof_v1.receipts(order_id,seller,receipt_ref,delivery_digest,declared_at) VALUES(oid,a,proof_ref,digest,stamp); END IF;
 RETURN jsonb_build_object('status','declared_fixture','orderId',oid,'deliveryDigest',digest,'declaredAt',stamp);
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION siduo_multi_asset_invoice_closed.member_orders_v3(a text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT CASE WHEN siduo_multi_asset_invoice_closed.member_actor_v3(a) THEN
  (SELECT coalesce(jsonb_agg(x ORDER BY x->>'id'),'[]'::jsonb) FROM (
   SELECT jsonb_build_object('id',h.id,'listingId',h.listing_id,'requestId',h.request_id,'asset',h.asset,'buyer',h.buyer,'seller',h.snapshot->>'seller','units',h.units,'grossRaw',h.total::text,'feeRaw',h.fee::text,'fulfillment',h.snapshot->>'fulfillment','payUntil',h.pay_until::text,'deliverUntil',h.deliver_until::text,
    'state',CASE WHEN e.evidence->>'kind'='registered_expired_unpaid' THEN 'expired_unpaid' WHEN e.order_id IS NOT NULL THEN 'cancelled' WHEN t.kind IS NOT NULL THEN t.kind
      WHEN EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.lifecycle_receipt r WHERE r.order_id=h.id AND r.kind IN('refund_requested','refund_attested','refund_reviewed')) THEN 'refund_requested'
      WHEN EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.lifecycle_receipt r WHERE r.order_id=h.id AND r.kind='delivery_accepted') THEN 'received'
      WHEN sd.order_id IS NOT NULL THEN 'delivered'
      WHEN EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.lifecycle_receipt r WHERE r.order_id=h.id AND r.kind='order_payment') THEN 'paid'
      WHEN m.order_id IS NOT NULL THEN 'awaiting_payment'
      WHEN pc.order_id IS NOT NULL THEN 'registration_pending' ELSE 'quoted' END,
    'digitalProofRequired', EXISTS(SELECT 1 FROM siduo_digital_service_proof_v1.scope g WHERE g.listing_id=h.listing_id AND h.snapshot->>'fulfillment'='digital'),
    'digitalProofRef',(SELECT p.receipt_ref FROM siduo_digital_service_proof_v1.receipts p WHERE p.order_id=h.id AND p.delivery_digest=sd.delivery_digest),
    'paymentAllowed',false,'executionAllowed',false) x
   FROM siduo_multi_asset_invoice_closed.stock_hold h
   LEFT JOIN siduo_multi_asset_invoice_closed.unregistered_release e ON e.order_id=h.id
   LEFT JOIN siduo_multi_asset_invoice_closed.terminal_order t ON t.order_id=h.id
   LEFT JOIN siduo_multi_asset_invoice_closed.seller_delivery sd ON sd.order_id=h.id
   LEFT JOIN siduo_multi_asset_invoice_closed.order_manifest m ON m.order_id=h.id
   LEFT JOIN siduo_multi_asset_invoice_closed.permit_commit pc ON pc.order_id=h.id
   WHERE h.buyer=a OR h.snapshot->>'seller'=a ORDER BY h.pay_until DESC,h.id LIMIT 100
  ) q) ELSE NULL END;
$function$
;
CREATE OR REPLACE FUNCTION siduo_multi_asset_invoice_closed.reviewer_orders_v3(a text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM public.admin_wallets WHERE lower(wallet_address)=a AND is_active AND role='super_admin') THEN
  (SELECT coalesce(jsonb_agg(x ORDER BY x->>'id'),'[]'::jsonb) FROM (
   SELECT jsonb_build_object('id',h.id,'listingId',h.listing_id,'requestId',h.request_id,'asset',h.asset,'buyer',h.buyer,'seller',h.snapshot->>'seller','units',h.units,'grossRaw',h.total::text,'feeRaw',h.fee::text,'fulfillment',h.snapshot->>'fulfillment','payUntil',h.pay_until::text,'deliverUntil',h.deliver_until::text,
    'state',CASE WHEN e.evidence->>'kind'='registered_expired_unpaid' THEN 'expired_unpaid' WHEN e.order_id IS NOT NULL THEN 'cancelled' WHEN t.kind IS NOT NULL THEN t.kind
      WHEN EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.lifecycle_receipt r WHERE r.order_id=h.id AND r.kind IN('refund_requested','refund_attested','refund_reviewed')) THEN 'refund_requested'
      WHEN EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.lifecycle_receipt r WHERE r.order_id=h.id AND r.kind='delivery_accepted') THEN 'received'
      WHEN sd.order_id IS NOT NULL THEN 'delivered'
      WHEN EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.lifecycle_receipt r WHERE r.order_id=h.id AND r.kind='order_payment') THEN 'paid'
      WHEN m.order_id IS NOT NULL THEN 'awaiting_payment'
      WHEN pc.order_id IS NOT NULL THEN 'registration_pending' ELSE 'quoted' END,
    'digitalProofRequired', EXISTS(SELECT 1 FROM siduo_digital_service_proof_v1.scope g WHERE g.listing_id=h.listing_id AND h.snapshot->>'fulfillment'='digital'),
    'digitalProofRef',(SELECT p.receipt_ref FROM siduo_digital_service_proof_v1.receipts p WHERE p.order_id=h.id AND p.delivery_digest=sd.delivery_digest),
    'paymentAllowed',false,'executionAllowed',false) x
   FROM siduo_multi_asset_invoice_closed.stock_hold h
   LEFT JOIN siduo_multi_asset_invoice_closed.unregistered_release e ON e.order_id=h.id
   LEFT JOIN siduo_multi_asset_invoice_closed.terminal_order t ON t.order_id=h.id
   LEFT JOIN siduo_multi_asset_invoice_closed.seller_delivery sd ON sd.order_id=h.id
   LEFT JOIN siduo_multi_asset_invoice_closed.order_manifest m ON m.order_id=h.id
   LEFT JOIN siduo_multi_asset_invoice_closed.permit_commit pc ON pc.order_id=h.id
   WHERE true ORDER BY h.pay_until DESC,h.id LIMIT 100
  ) q) ELSE NULL END;
$function$
;
-- Mixed credit path not yet proof-aware. Block it ONLY after an enrolled listing is explicitly released.
CREATE FUNCTION siduo_digital_service_proof_v1.block_unverified_mixed_order() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM siduo_digital_service_proof_v1.scope s WHERE s.listing_id=NEW.listing_id) THEN RAISE EXCEPTION 'DIGITAL_PROOF_REQUIRES_DIRECT_ORDER'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION siduo_digital_service_proof_v1.block_unverified_mixed_order() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER digital_proof_v3_only BEFORE INSERT ON siduo_mixed_credit_candidate_v4.orders FOR EACH ROW EXECUTE FUNCTION siduo_digital_service_proof_v1.block_unverified_mixed_order();
CREATE FUNCTION siduo_digital_service_proof_v1.block_unverified_mixed_consent() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
BEGIN
 IF NEW.enabled IS TRUE AND EXISTS(SELECT 1 FROM siduo_digital_service_proof_v1.scope s WHERE s.listing_id=NEW.listing_id) THEN RAISE EXCEPTION 'DIGITAL_PROOF_REQUIRES_DIRECT_ORDER'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION siduo_digital_service_proof_v1.block_unverified_mixed_consent() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER digital_proof_v3_consent_only BEFORE INSERT OR UPDATE ON siduo_mixed_credit_candidate_v4.seller_consent FOR EACH ROW EXECUTE FUNCTION siduo_digital_service_proof_v1.block_unverified_mixed_consent();
-- No INSERT INTO scope and no inventory enablement; scope remains empty.
