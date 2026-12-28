-- CLOSED CANDIDATE ONLY. No runtime grants.
-- Actual registered/paid/reviewed/settled receipt adapter must independently validate the same
-- BSC registry and compiled vault as ordinary V3, with V4 exact mixed registration permit.
ALTER TABLE siduo_mixed_credit_candidate_v4.events DROP CONSTRAINT events_kind_check;
ALTER TABLE siduo_mixed_credit_candidate_v4.events ADD CHECK(kind IN('reserved','registered','wallet_paid','payment_attested','expired_unpaid','cancelled','delivered','received','reviewed','wallet_settled','credit_paid','refund_requested','refund_attested','refund_reviewed','wallet_refunded'));
ALTER TABLE siduo_mixed_credit_candidate_v4.events ADD COLUMN evidence jsonb;
CREATE TABLE siduo_mixed_credit_candidate_v4.wallet_manifest(
 order_id uuid PRIMARY KEY REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 manifest_digest text NOT NULL UNIQUE CHECK(manifest_digest ~ '^0x[0-9a-f]{64}$'),
 vault text NOT NULL UNIQUE CHECK(vault ~ '^0x[0-9a-f]{40}$'),
 manifest jsonb NOT NULL CHECK(jsonb_typeof(manifest)='object')
);
CREATE TABLE siduo_mixed_credit_candidate_v4.seller_delivery(
 order_id uuid PRIMARY KEY REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 seller text NOT NULL CHECK(seller ~ '^0x[0-9a-f]{40}$'),
 tracking text,
 digest text NOT NULL UNIQUE CHECK(digest ~ '^0x[0-9a-f]{64}$'),
 declared_at timestamptz NOT NULL
);
CREATE TABLE siduo_mixed_credit_candidate_v4.wallet_receipt_hint(
 order_id uuid NOT NULL REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 kind text NOT NULL,tx_hash text NOT NULL CHECK(tx_hash ~ '^0x[0-9a-f]{64}$'),
 PRIMARY KEY(order_id,kind,tx_hash)
);
ALTER TABLE siduo_mixed_credit_candidate_v4.wallet_receipt_hint ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.wallet_receipt_hint FROM PUBLIC,anon,authenticated;
ALTER TABLE siduo_mixed_credit_candidate_v4.wallet_manifest ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_mixed_credit_candidate_v4.seller_delivery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.wallet_manifest,siduo_mixed_credit_candidate_v4.seller_delivery FROM PUBLIC,anon,authenticated;

CREATE FUNCTION siduo_mixed_credit_candidate_v4.declare_delivery(a text,oid uuid,tr text) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE; old siduo_mixed_credit_candidate_v4.seller_delivery%ROWTYPE; stamp timestamptz; dg text;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;
 IF NOT FOUND OR a IS NULL OR a IS DISTINCT FROM o.seller_wallet OR o.state NOT IN('paid','delivered') OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='payment_attested') THEN RETURN NULL;END IF;
 IF o.base_snapshot->>'fulfillment'='digital' AND tr IS NOT NULL OR o.base_snapshot->>'fulfillment'='physical' AND (tr IS NULL OR char_length(btrim(tr)) NOT BETWEEN 1 AND 128 OR tr~'[[:cntrl:]]') THEN RETURN NULL;END IF;
 SELECT * INTO old FROM siduo_mixed_credit_candidate_v4.seller_delivery WHERE order_id=oid;
 IF FOUND THEN RETURN CASE WHEN old.tracking IS NOT DISTINCT FROM tr THEN jsonb_build_object('status','existing','digest',old.digest) ELSE NULL END;END IF;
 IF o.state<>'paid' OR clock_timestamp()>to_timestamp(o.deliver_until) THEN RETURN NULL;END IF;
 stamp:=date_trunc('second',clock_timestamp());
 dg:='0x'||encode(sha256(convert_to(jsonb_build_array('SIDUO:MALL:MIXED:DELIVERY:4',oid::text,a,tr,floor(extract(epoch from stamp)))::text,'UTF8')),'hex');
 INSERT INTO siduo_mixed_credit_candidate_v4.seller_delivery VALUES(oid,a,tr,dg,stamp);
 INSERT INTO siduo_mixed_credit_candidate_v4.events(order_id,kind,evidence_digest) VALUES(oid,'delivered',dg);
 UPDATE siduo_mixed_credit_candidate_v4.orders SET state='delivered' WHERE id=oid;
 RETURN jsonb_build_object('status','declared_candidate','digest',dg);
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.declare_delivery(text,uuid,text) FROM PUBLIC,anon,authenticated;

-- p is generated solely by the authenticated independent dual-node verifier, never by browser.
-- Canonical proof must bind exact V4 quote order key, mixed snapshot hash, chain, registry and token.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.record_wallet_event(oid uuid,p jsonb,m jsonb DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE; f siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE; w siduo_mixed_credit_candidate_v4.wallet_manifest%ROWTYPE;
 old siduo_mixed_credit_candidate_v4.events%ROWTYPE; pay jsonb; att jsonb; del jsonb; rev jsonb; req jsonb; rf jsonb; arm jsonb;
 kind text; event_kind text; next_state text; purpose text; tx text; digest text; available_now int; released boolean:=false;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 PERFORM 1 FROM siduo_reward_credits.policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM siduo_mall_orders.control WHERE singleton AND NOT enabled FOR UPDATE;IF NOT FOUND THEN RETURN 'closed';END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;IF NOT FOUND THEN RETURN 'blocked';END IF;
 SELECT * INTO f FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;IF NOT FOUND THEN RETURN 'binding_pending';END IF;
 kind:=p->>'kind';tx:=p->>'txHash';digest:=p->>'evidenceDigest';
 IF p IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT(p @> jsonb_build_object('chain',56,'dualFinalized',true,'orderId',oid::text,'registry',o.base_snapshot->>'registry','token',o.base_snapshot->>'token','asset','SO','orderKey',f.order_key,'snapshotHash',f.snapshot_hash))
 OR digest IS NULL OR digest!~'^0x[0-9a-f]{64}$' OR p->>'blockHash' IS NULL OR p->>'blockHash'!~'^0x[0-9a-f]{64}$'
 OR p->>'timestamp' IS NULL OR p->>'timestamp'!~'^[1-9][0-9]{0,19}$' OR (p->>'timestamp')::numeric>extract(epoch from clock_timestamp()) THEN RETURN 'invalid';END IF;
 IF kind<>'expired_unpaid' AND (tx IS NULL OR tx!~'^0x[0-9a-f]{64}$' OR tx='0x'||repeat('0',64)) THEN RETURN 'invalid';END IF;
 event_kind:=CASE kind WHEN 'order_payment' THEN 'wallet_paid' WHEN 'delivery_accepted' THEN 'received' WHEN 'delivery_reviewed' THEN 'reviewed' WHEN 'settled' THEN 'wallet_settled' WHEN 'refunded' THEN 'wallet_refunded' ELSE kind END;
 SELECT * INTO old FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind=event_kind;
 IF FOUND THEN RETURN CASE WHEN old.evidence=p AND old.evidence_digest=digest AND old.tx_hash IS NOT DISTINCT FROM tx THEN 'existing' ELSE 'conflict' END;END IF;
 SELECT * INTO w FROM siduo_mixed_credit_candidate_v4.wallet_manifest WHERE order_id=oid;
 IF tx IS NOT NULL AND NOT siduo_multi_asset_invoice_closed.global_hash_free(tx) THEN RETURN 'claim_conflict';END IF;
 IF kind='registered' THEN
  IF o.state<>'reserved' OR w.order_id IS NOT NULL OR m IS NULL OR jsonb_typeof(m) IS DISTINCT FROM 'object'
  OR NOT(m @> jsonb_build_object('orderId',oid::text,'chain',56,'asset','SO','registry',o.base_snapshot->>'registry','token',o.base_snapshot->>'token','buyer',o.buyer_wallet,'seller',o.seller_wallet,'grossRaw',o.wallet_raw::text,'feeRaw',o.wallet_fee_raw::text,'feeBps',o.fee_bps::text,'payUntil',o.pay_until::text,'deliverUntil',o.deliver_until::text,'orderKey',f.order_key,'snapshotHash',f.snapshot_hash))
  OR m->>'digest' IS NULL OR m->>'digest'!~'^0x[0-9a-f]{64}$' OR m->>'vault' IS NULL OR m->>'vault'!~'^0x[0-9a-f]{40}$' OR p->>'vault' IS DISTINCT FROM m->>'vault' OR p->>'manifest' IS DISTINCT FROM m->>'digest' THEN RETURN 'invalid_registration';END IF;
  INSERT INTO siduo_mixed_credit_candidate_v4.wallet_manifest VALUES(oid,m->>'digest',m->>'vault',m);next_state:='awaiting_payment';
 ELSIF kind='expired_unpaid' THEN
  IF o.state NOT IN('reserved','awaiting_payment') OR EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.wallet_receipt_hint hint WHERE hint.order_id=oid AND hint.kind<>'registered') OR tx IS NOT NULL OR (p->>'timestamp')::numeric<=o.pay_until OR p->>'status' IS DISTINCT FROM 'Unpaid' OR p->>'vaultBalanceRaw' IS DISTINCT FROM '0' OR p->>'paymentProof' IS DISTINCT FROM '0x'||repeat('0',64)
  OR (w.order_id IS NOT NULL AND (p->>'vault' IS DISTINCT FROM w.vault OR p->>'manifest' IS DISTINCT FROM w.manifest_digest)) OR (w.order_id IS NULL AND p->>'vault' IS DISTINCT FROM '0x'||repeat('0',40)) THEN RETURN 'unsafe_expiry';END IF;
  next_state:='expired';released:=true;
 ELSE
  IF w.order_id IS NULL OR p->>'vault' IS DISTINCT FROM w.vault OR p->>'manifest' IS DISTINCT FROM w.manifest_digest THEN RETURN 'manifest_pending';END IF;
  SELECT evidence INTO pay FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='wallet_paid';
  SELECT evidence INTO att FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='payment_attested';
  SELECT evidence INTO del FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='received';
  SELECT evidence INTO rev FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='reviewed';
  SELECT evidence INTO req FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='refund_requested';
  SELECT evidence INTO rf FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='refund_attested';
  SELECT evidence INTO arm FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='refund_reviewed';
  CASE kind
  WHEN 'order_payment' THEN
   IF o.state<>'awaiting_payment' OR p->>'amountRaw' IS DISTINCT FROM o.wallet_raw::text OR (p->>'timestamp')::numeric>=o.pay_until OR p->>'paymentProof' IS NULL OR p->>'paymentProof'!~'^0x[0-9a-f]{64}$' THEN RETURN 'invalid_payment';END IF;
   next_state:='paid';purpose:='deposit';
  WHEN 'payment_attested' THEN
   IF o.state<>'paid' OR pay IS NULL OR p->>'paymentProof' IS DISTINCT FROM pay->>'paymentProof' OR p->>'paymentClaim' IS DISTINCT FROM pay->>'claim' THEN RETURN 'invalid_attestation';END IF;next_state:='paid';
  WHEN 'delivery_accepted' THEN
   IF o.state<>'delivered' OR pay IS NULL OR att IS NULL OR req IS NOT NULL OR p->>'paymentClaim' IS DISTINCT FROM pay->>'claim' OR p->>'attestationClaim' IS DISTINCT FROM att->>'claim' OR (p->>'timestamp')::numeric>o.deliver_until OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.seller_delivery d WHERE d.order_id=oid AND d.digest=p->>'deliveryDigest') THEN RETURN 'invalid_delivery';END IF;next_state:='received';
  WHEN 'delivery_reviewed' THEN
   IF o.state<>'received' OR del IS NULL OR pay IS NULL OR req IS NOT NULL OR p->>'paymentClaim' IS DISTINCT FROM pay->>'claim' OR p->>'deliveryClaim' IS DISTINCT FROM del->>'claim' OR p->>'reviewDigest' IS NULL THEN RETURN 'invalid_review';END IF;next_state:='reviewed';
  WHEN 'settled' THEN
   IF o.state<>'reviewed' OR rev IS NULL OR rf IS NOT NULL OR p->>'reviewClaim' IS DISTINCT FROM rev->>'claim' OR p->>'sellerRaw' IS DISTINCT FROM o.wallet_net_raw::text OR p->>'feeRaw' IS DISTINCT FROM o.wallet_fee_raw::text THEN RETURN 'invalid_settlement';END IF;
   next_state:=CASE WHEN o.credit_net_raw>0 THEN 'credit_due' ELSE 'settled' END;purpose:='settlement';
  WHEN 'cancelled' THEN
   IF o.state<>'awaiting_payment' OR pay IS NOT NULL THEN RETURN 'invalid_cancel';END IF;next_state:='cancelled';released:=true;
  WHEN 'refund_requested' THEN
   IF o.state NOT IN('paid','delivered') OR pay IS NULL OR del IS NOT NULL OR rev IS NOT NULL OR p->>'paymentClaim' IS DISTINCT FROM pay->>'claim' THEN RETURN 'invalid_refund';END IF;next_state:='refund_requested';
  WHEN 'refund_attested' THEN
   IF pay IS NULL OR del IS NOT NULL OR rev IS NOT NULL OR p->>'paymentClaim' IS DISTINCT FROM pay->>'claim' OR p->>'refundDigest' IS NULL OR ((p->>'timestamp')::numeric<=o.deliver_until AND (req IS NULL OR p->>'requestClaim' IS DISTINCT FROM req->>'claim')) OR o.state NOT IN('paid','delivered','refund_requested') THEN RETURN 'invalid_refund_attest';END IF;next_state:='refund_requested';
  WHEN 'refund_reviewed' THEN
   IF o.state<>'refund_requested' OR rf IS NULL OR del IS NOT NULL OR rev IS NOT NULL OR p->>'attestationClaim' IS DISTINCT FROM rf->>'claim' OR p->>'refundDigest' IS DISTINCT FROM rf->>'refundDigest' THEN RETURN 'invalid_refund_review';END IF;next_state:='refund_reviewed';
  WHEN 'refunded' THEN
   IF o.state<>'refund_reviewed' OR arm IS NULL OR del IS NOT NULL OR rev IS NOT NULL OR p->>'refundReviewClaim' IS DISTINCT FROM arm->>'claim' OR p->>'amountRaw' IS DISTINCT FROM o.wallet_raw::text THEN RETURN 'invalid_refunded';END IF;next_state:='refunded';purpose:='refund';
  ELSE RETURN 'invalid_kind';
  END CASE;
 END IF;
 IF purpose IS NOT NULL AND siduo_receipt_registry_draft.claim_verified(tx,56,'mall',purpose,oid,p->>'blockHash',digest) IS DISTINCT FROM 'recorded_draft_only' THEN RETURN 'claim_conflict';END IF;
 IF released THEN
  IF o.stock_released THEN RETURN 'stock_already_released';END IF;
  SELECT available INTO available_now FROM siduo_mall_orders.inventory WHERE listing_id=o.listing_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'MIXED_STOCK_MISSING';END IF;
  INSERT INTO siduo_multi_asset_invoice_closed.stock_mutation VALUES(o.listing_id,txid_current(),available_now,available_now+o.units);
  UPDATE siduo_mall_orders.inventory SET available=available+o.units WHERE listing_id=o.listing_id AND available=available_now;
  IF NOT FOUND THEN RAISE EXCEPTION 'MIXED_STOCK_CHANGED';END IF;
  DELETE FROM siduo_multi_asset_invoice_closed.stock_mutation WHERE listing_id=o.listing_id;
 END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.events(order_id,kind,evidence_digest,tx_hash,evidence) VALUES(oid,event_kind,digest,tx,p);
 UPDATE siduo_mixed_credit_candidate_v4.orders SET state=next_state,stock_released=released WHERE id=oid;
 RETURN 'recorded_candidate';
EXCEPTION WHEN unique_violation OR check_violation OR numeric_value_out_of_range OR invalid_text_representation THEN RETURN 'conflict';
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.record_wallet_event(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;

-- The no-permit/unfrozen expiry path still requires an independently versioned absence adapter;
-- and proof digest derivation, scoped transports, receipt-hint write path and live observer integration remain closed.
