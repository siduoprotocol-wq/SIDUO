
BEGIN;
CREATE SCHEMA qa_dsp_mall; CREATE SCHEMA qa_dsp_control; CREATE SCHEMA qa_dsp_shop; CREATE SCHEMA qa_dsp_mixed;
CREATE TABLE qa_dsp_shop.member_listings(id uuid PRIMARY KEY);
CREATE TABLE qa_dsp_shop.admin_wallets(wallet_address text,is_active boolean,role text);
CREATE TABLE qa_dsp_control.control(singleton boolean,enabled boolean);
INSERT INTO qa_dsp_control.control VALUES(true,false);
CREATE TABLE qa_dsp_mall.stock_hold(id uuid PRIMARY KEY,buyer text,request_id uuid,listing_id uuid,asset text,snapshot jsonb,units integer,total numeric,fee numeric,pay_until bigint,deliver_until bigint);
CREATE TABLE qa_dsp_mall.order_manifest(order_id uuid PRIMARY KEY,order_key text,snapshot_hash text,manifest jsonb);
CREATE TABLE qa_dsp_mall.seller_delivery(order_id uuid PRIMARY KEY,seller text,fulfillment text,tracking text,delivery_digest text,declared_at timestamptz,CHECK(fulfillment='digital' AND tracking IS NULL OR fulfillment='physical' AND tracking IS NOT NULL));
CREATE TABLE qa_dsp_mall.terminal_order(order_id uuid PRIMARY KEY,kind text);
CREATE TABLE qa_dsp_mall.lifecycle_receipt(order_id uuid,kind text);
CREATE TABLE qa_dsp_mall.unregistered_release(order_id uuid PRIMARY KEY,evidence jsonb);
CREATE TABLE qa_dsp_mall.permit_commit(order_id uuid PRIMARY KEY);
CREATE TABLE qa_dsp_mixed.orders(id uuid PRIMARY KEY,listing_id uuid);
CREATE FUNCTION qa_dsp_mall.member_actor_v3(a text) RETURNS boolean LANGUAGE sql AS $$select a in ('0x1111111111111111111111111111111111111111','0x2222222222222222222222222222222222222222','0x3333333333333333333333333333333333333333')$$;
INSERT INTO qa_dsp_shop.admin_wallets VALUES('0x4444444444444444444444444444444444444444',true,'super_admin');
CREATE TABLE qa_dsp_mixed.seller_consent(listing_id uuid PRIMARY KEY,enabled boolean);
CREATE SCHEMA qa_dsp_proof;
REVOKE ALL ON SCHEMA qa_dsp_proof FROM PUBLIC,anon,authenticated;
CREATE TABLE qa_dsp_proof.scope(listing_id uuid PRIMARY KEY REFERENCES qa_dsp_shop.member_listings(id), enrolled_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE qa_dsp_proof.receipts(order_id uuid PRIMARY KEY REFERENCES qa_dsp_mall.order_manifest(order_id),seller text NOT NULL CHECK(seller~'^0x[a-f0-9]{40}$'),receipt_ref text NOT NULL CHECK(receipt_ref~'^[A-Za-z0-9][A-Za-z0-9._-]{5,95}$'),delivery_digest text NOT NULL UNIQUE CHECK(delivery_digest~'^0x[a-f0-9]{64}$'),declared_at timestamptz NOT NULL,UNIQUE(seller,receipt_ref));
ALTER TABLE qa_dsp_proof.scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE qa_dsp_proof.receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA qa_dsp_proof FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION qa_dsp_mall.declare_delivery_fixture(a text, oid uuid, tracking_number text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE h qa_dsp_mall.stock_hold%ROWTYPE;m qa_dsp_mall.order_manifest%ROWTYPE;old qa_dsp_mall.seller_delivery%ROWTYPE;mode text;tr text;stamp timestamptz:=date_trunc('second',clock_timestamp());digest text; proof_required boolean:=false; proof_ref text;
BEGIN
 PERFORM 1 FROM qa_dsp_control.control WHERE singleton AND NOT enabled FOR UPDATE;IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO h FROM qa_dsp_mall.stock_hold WHERE id=oid FOR UPDATE;IF NOT FOUND OR h.snapshot->>'seller' IS DISTINCT FROM a THEN RETURN NULL;END IF;
 SELECT * INTO m FROM qa_dsp_mall.order_manifest WHERE order_id=oid;IF NOT FOUND THEN RETURN NULL;END IF;
 IF EXISTS(SELECT 1 FROM qa_dsp_mall.terminal_order WHERE order_id=oid) OR EXISTS(SELECT 1 FROM qa_dsp_mall.lifecycle_receipt WHERE order_id=oid AND kind IN('refund_requested','refund_attested','refund_reviewed','delivery_accepted','delivery_reviewed')) THEN RETURN NULL;END IF;
 IF NOT EXISTS(SELECT 1 FROM qa_dsp_mall.lifecycle_receipt WHERE order_id=oid AND kind='payment_attested') OR extract(epoch from stamp)>h.deliver_until THEN RETURN NULL;END IF;
 mode:=h.snapshot->>'fulfillment';tr:=nullif(btrim(tracking_number),'');
 proof_required:=mode='digital' AND EXISTS(SELECT 1 FROM qa_dsp_proof.scope g WHERE g.listing_id=h.listing_id);
 IF proof_required THEN IF tr IS NULL OR tr !~ '^[A-Za-z0-9][A-Za-z0-9._-]{5,95}$' THEN RETURN NULL; END IF; proof_ref:=tr;tr:=NULL;END IF;
 IF mode NOT IN('physical','digital') OR mode='digital' AND tr IS NOT NULL OR mode='physical' AND (tr IS NULL OR char_length(tr)>128 OR tr~'[[:cntrl:]]') THEN RETURN NULL;END IF;
 SELECT * INTO old FROM qa_dsp_mall.seller_delivery WHERE order_id=oid;
 IF FOUND THEN RETURN CASE WHEN (old.seller,old.fulfillment,old.tracking) IS NOT DISTINCT FROM(a,mode,tr) AND (NOT proof_required OR EXISTS(SELECT 1 FROM qa_dsp_proof.receipts z WHERE z.order_id=oid AND z.seller=a AND z.receipt_ref=proof_ref AND z.delivery_digest=old.delivery_digest)) THEN jsonb_build_object('status','existing','orderId',oid,'deliveryDigest',old.delivery_digest,'declaredAt',old.declared_at) ELSE NULL END;END IF;
 digest:='0x'||encode(sha256(convert_to(jsonb_build_array('SIDUO:MALL:DELIVERY:3',oid::text,m.order_key,m.snapshot_hash,a,mode,tr,floor(extract(epoch from stamp)))::text,'UTF8')),'hex');
 IF proof_required THEN digest:='0x'||encode(sha256(convert_to(jsonb_build_array('SIDUO:MALL:DIGITAL-PROOF:1',oid::text,m.order_key,m.snapshot_hash,a,proof_ref,floor(extract(epoch from stamp)))::text,'UTF8')),'hex');END IF;
 INSERT INTO qa_dsp_mall.seller_delivery VALUES(oid,a,mode,tr,digest,stamp);
 IF proof_required THEN INSERT INTO qa_dsp_proof.receipts(order_id,seller,receipt_ref,delivery_digest,declared_at) VALUES(oid,a,proof_ref,digest,stamp); END IF;
 RETURN jsonb_build_object('status','declared_fixture','orderId',oid,'deliveryDigest',digest,'declaredAt',stamp);
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN NULL;
END $function$
;
CREATE OR REPLACE FUNCTION qa_dsp_mall.member_orders_v3(a text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT CASE WHEN qa_dsp_mall.member_actor_v3(a) THEN
  (SELECT coalesce(jsonb_agg(x ORDER BY x->>'id'),'[]'::jsonb) FROM (
   SELECT jsonb_build_object('id',h.id,'listingId',h.listing_id,'requestId',h.request_id,'asset',h.asset,'buyer',h.buyer,'seller',h.snapshot->>'seller','units',h.units,'grossRaw',h.total::text,'feeRaw',h.fee::text,'fulfillment',h.snapshot->>'fulfillment','payUntil',h.pay_until::text,'deliverUntil',h.deliver_until::text,
    'state',CASE WHEN e.evidence->>'kind'='registered_expired_unpaid' THEN 'expired_unpaid' WHEN e.order_id IS NOT NULL THEN 'cancelled' WHEN t.kind IS NOT NULL THEN t.kind
      WHEN EXISTS(SELECT 1 FROM qa_dsp_mall.lifecycle_receipt r WHERE r.order_id=h.id AND r.kind IN('refund_requested','refund_attested','refund_reviewed')) THEN 'refund_requested'
      WHEN EXISTS(SELECT 1 FROM qa_dsp_mall.lifecycle_receipt r WHERE r.order_id=h.id AND r.kind='delivery_accepted') THEN 'received'
      WHEN sd.order_id IS NOT NULL THEN 'delivered'
      WHEN EXISTS(SELECT 1 FROM qa_dsp_mall.lifecycle_receipt r WHERE r.order_id=h.id AND r.kind='order_payment') THEN 'paid'
      WHEN m.order_id IS NOT NULL THEN 'awaiting_payment'
      WHEN pc.order_id IS NOT NULL THEN 'registration_pending' ELSE 'quoted' END,
    'digitalProofRequired', EXISTS(SELECT 1 FROM qa_dsp_proof.scope g WHERE g.listing_id=h.listing_id AND h.snapshot->>'fulfillment'='digital'),
    'digitalProofRef',(SELECT p.receipt_ref FROM qa_dsp_proof.receipts p WHERE p.order_id=h.id AND p.delivery_digest=sd.delivery_digest),
    'paymentAllowed',false,'executionAllowed',false) x
   FROM qa_dsp_mall.stock_hold h
   LEFT JOIN qa_dsp_mall.unregistered_release e ON e.order_id=h.id
   LEFT JOIN qa_dsp_mall.terminal_order t ON t.order_id=h.id
   LEFT JOIN qa_dsp_mall.seller_delivery sd ON sd.order_id=h.id
   LEFT JOIN qa_dsp_mall.order_manifest m ON m.order_id=h.id
   LEFT JOIN qa_dsp_mall.permit_commit pc ON pc.order_id=h.id
   WHERE h.buyer=a OR h.snapshot->>'seller'=a ORDER BY h.pay_until DESC,h.id LIMIT 100
  ) q) ELSE NULL END;
$function$
;
CREATE OR REPLACE FUNCTION qa_dsp_mall.reviewer_orders_v3(a text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM qa_dsp_shop.admin_wallets WHERE lower(wallet_address)=a AND is_active AND role='super_admin') THEN
  (SELECT coalesce(jsonb_agg(x ORDER BY x->>'id'),'[]'::jsonb) FROM (
   SELECT jsonb_build_object('id',h.id,'listingId',h.listing_id,'requestId',h.request_id,'asset',h.asset,'buyer',h.buyer,'seller',h.snapshot->>'seller','units',h.units,'grossRaw',h.total::text,'feeRaw',h.fee::text,'fulfillment',h.snapshot->>'fulfillment','payUntil',h.pay_until::text,'deliverUntil',h.deliver_until::text,
    'state',CASE WHEN e.evidence->>'kind'='registered_expired_unpaid' THEN 'expired_unpaid' WHEN e.order_id IS NOT NULL THEN 'cancelled' WHEN t.kind IS NOT NULL THEN t.kind
      WHEN EXISTS(SELECT 1 FROM qa_dsp_mall.lifecycle_receipt r WHERE r.order_id=h.id AND r.kind IN('refund_requested','refund_attested','refund_reviewed')) THEN 'refund_requested'
      WHEN EXISTS(SELECT 1 FROM qa_dsp_mall.lifecycle_receipt r WHERE r.order_id=h.id AND r.kind='delivery_accepted') THEN 'received'
      WHEN sd.order_id IS NOT NULL THEN 'delivered'
      WHEN EXISTS(SELECT 1 FROM qa_dsp_mall.lifecycle_receipt r WHERE r.order_id=h.id AND r.kind='order_payment') THEN 'paid'
      WHEN m.order_id IS NOT NULL THEN 'awaiting_payment'
      WHEN pc.order_id IS NOT NULL THEN 'registration_pending' ELSE 'quoted' END,
    'digitalProofRequired', EXISTS(SELECT 1 FROM qa_dsp_proof.scope g WHERE g.listing_id=h.listing_id AND h.snapshot->>'fulfillment'='digital'),
    'digitalProofRef',(SELECT p.receipt_ref FROM qa_dsp_proof.receipts p WHERE p.order_id=h.id AND p.delivery_digest=sd.delivery_digest),
    'paymentAllowed',false,'executionAllowed',false) x
   FROM qa_dsp_mall.stock_hold h
   LEFT JOIN qa_dsp_mall.unregistered_release e ON e.order_id=h.id
   LEFT JOIN qa_dsp_mall.terminal_order t ON t.order_id=h.id
   LEFT JOIN qa_dsp_mall.seller_delivery sd ON sd.order_id=h.id
   LEFT JOIN qa_dsp_mall.order_manifest m ON m.order_id=h.id
   LEFT JOIN qa_dsp_mall.permit_commit pc ON pc.order_id=h.id
   WHERE true ORDER BY h.pay_until DESC,h.id LIMIT 100
  ) q) ELSE NULL END;
$function$
;
-- Mixed credit path not yet proof-aware. Block it ONLY after an enrolled listing is explicitly released.
CREATE FUNCTION qa_dsp_proof.block_unverified_mixed_order() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM qa_dsp_proof.scope s WHERE s.listing_id=NEW.listing_id) THEN RAISE EXCEPTION 'DIGITAL_PROOF_REQUIRES_DIRECT_ORDER'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION qa_dsp_proof.block_unverified_mixed_order() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER digital_proof_v3_only BEFORE INSERT ON qa_dsp_mixed.orders FOR EACH ROW EXECUTE FUNCTION qa_dsp_proof.block_unverified_mixed_order();
CREATE FUNCTION qa_dsp_proof.block_unverified_mixed_consent() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
BEGIN
 IF NEW.enabled IS TRUE AND EXISTS(SELECT 1 FROM qa_dsp_proof.scope s WHERE s.listing_id=NEW.listing_id) THEN RAISE EXCEPTION 'DIGITAL_PROOF_REQUIRES_DIRECT_ORDER'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION qa_dsp_proof.block_unverified_mixed_consent() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER digital_proof_v3_consent_only BEFORE INSERT OR UPDATE ON qa_dsp_mixed.seller_consent FOR EACH ROW EXECUTE FUNCTION qa_dsp_proof.block_unverified_mixed_consent();
-- No INSERT INTO scope and no inventory enablement; scope remains empty.
DO $test$ DECLARE seller text:='0x1111111111111111111111111111111111111111'; buyer text:='0x2222222222222222222222222222222222222222'; stranger text:='0x3333333333333333333333333333333333333333'; admin text:='0x4444444444444444444444444444444444444444'; l1 uuid:='10000000-0000-4000-8000-000000000001'; l2 uuid:='10000000-0000-4000-8000-000000000002'; o1 uuid:='20000000-0000-4000-8000-000000000001'; o2 uuid:='20000000-0000-4000-8000-000000000002'; o3 uuid:='20000000-0000-4000-8000-000000000003'; o4 uuid:='20000000-0000-4000-8000-000000000004'; ts bigint:=extract(epoch from now())::bigint;
BEGIN
 IF (SELECT count(*) FROM qa_dsp_proof.scope)<>0 THEN RAISE EXCEPTION 'scope must start empty';END IF;
 INSERT INTO qa_dsp_shop.member_listings VALUES(l1),(l2);
 INSERT INTO qa_dsp_mall.stock_hold SELECT id,buyer,id,listing,'SO',jsonb_build_object('seller',seller,'fulfillment','digital'),1,20,0,ts+1000,ts+2000 FROM (VALUES(o1,l1),(o2,l2),(o3,l2),(o4,l2))x(id,listing);
 INSERT INTO qa_dsp_mall.order_manifest SELECT id,id::text,id::text,'{}'::jsonb FROM qa_dsp_mall.stock_hold;
 INSERT INTO qa_dsp_mall.lifecycle_receipt VALUES(o1,'payment_attested'),(o2,'payment_attested'),(o3,'payment_attested');
 IF qa_dsp_mall.declare_delivery_fixture(seller,o1,NULL)->>'status' <> 'declared_fixture' THEN RAISE EXCEPTION 'legacy failed';END IF;
 IF EXISTS(SELECT 1 FROM qa_dsp_proof.receipts) THEN RAISE EXCEPTION 'legacy changed';END IF;
 INSERT INTO qa_dsp_proof.scope(listing_id) VALUES(l2);
 IF qa_dsp_mall.declare_delivery_fixture(buyer,o2,'REF-12345') IS NOT NULL THEN RAISE EXCEPTION 'wrong actor';END IF;
 IF qa_dsp_mall.declare_delivery_fixture(seller,o4,'REF-12345') IS NOT NULL THEN RAISE EXCEPTION 'unpaid';END IF;
 IF qa_dsp_mall.declare_delivery_fixture(seller,o2,NULL) IS NOT NULL OR qa_dsp_mall.declare_delivery_fixture(seller,o2,'bad space') IS NOT NULL THEN RAISE EXCEPTION 'missing/invalid proof';END IF;
 IF qa_dsp_mall.declare_delivery_fixture(seller,o2,'REF-12345')->>'status' IS DISTINCT FROM 'declared_fixture' THEN RAISE EXCEPTION 'valid proof rejected';END IF;
 IF qa_dsp_mall.declare_delivery_fixture(seller,o2,'REF-12345')->>'status' IS DISTINCT FROM 'existing' THEN RAISE EXCEPTION 'retry not idempotent';END IF;
 IF qa_dsp_mall.declare_delivery_fixture(seller,o2,'REF-99999') IS NOT NULL THEN RAISE EXCEPTION 'changed proof';END IF;
 IF qa_dsp_mall.declare_delivery_fixture(seller,o3,'REF-12345') IS NOT NULL OR EXISTS(SELECT 1 FROM qa_dsp_mall.seller_delivery WHERE order_id=o3) THEN RAISE EXCEPTION 'duplicate proof not atomic';END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(qa_dsp_mall.member_orders_v3(buyer)) x WHERE x->>'id'=o2::text AND x->>'digitalProofRef'='REF-12345' AND (x->>'digitalProofRequired')::boolean) THEN RAISE EXCEPTION 'buyer cannot read';END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(qa_dsp_mall.member_orders_v3(seller)) x WHERE x->>'id'=o2::text AND x->>'digitalProofRef'='REF-12345') THEN RAISE EXCEPTION 'seller cannot read';END IF;
 IF qa_dsp_mall.member_orders_v3(stranger)<>'[]'::jsonb THEN RAISE EXCEPTION 'stranger leak';END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(qa_dsp_mall.reviewer_orders_v3(admin)) x WHERE x->>'id'=o2::text AND x->>'digitalProofRef'='REF-12345') THEN RAISE EXCEPTION 'reviewer cannot read';END IF;
 IF qa_dsp_mall.reviewer_orders_v3(stranger) IS NOT NULL THEN RAISE EXCEPTION 'reviewer leak';END IF;
 IF NOT EXISTS(SELECT 1 FROM qa_dsp_mall.seller_delivery WHERE order_id=o2 AND tracking IS NULL) THEN RAISE EXCEPTION 'tracking invariant failed';END IF;
 INSERT INTO qa_dsp_mixed.orders VALUES(o1,l1);
 BEGIN INSERT INTO qa_dsp_mixed.orders VALUES(o2,l2);RAISE EXCEPTION 'mixed guard failed'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'DIGITAL_PROOF_REQUIRES_DIRECT_ORDER' THEN RAISE;END IF;END;
 INSERT INTO qa_dsp_mixed.seller_consent VALUES(l1,true),(l2,false);
 BEGIN UPDATE qa_dsp_mixed.seller_consent SET enabled=true WHERE listing_id=l2;RAISE EXCEPTION 'mixed consent guard failed'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'DIGITAL_PROOF_REQUIRES_DIRECT_ORDER' THEN RAISE;END IF;END;
 INSERT INTO qa_dsp_mall.terminal_order VALUES(o3,'cancelled');IF qa_dsp_mall.declare_delivery_fixture(seller,o3,'REF-NEW99') IS NOT NULL THEN RAISE EXCEPTION 'terminal blocked failed';END IF;
END $test$;
SELECT 'PASS: closed-scope legacy compatibility, payment/actor checks, immutable proof, duplicate atomicity, privacy, mixed guard and terminal status' AS result;
ROLLBACK;
