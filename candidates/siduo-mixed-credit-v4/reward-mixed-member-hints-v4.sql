-- CLOSED candidate. Authenticated member delivery and receipt hints; a hint is never payment proof.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.member_delivery_v4(a text,oid uuid,tr text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
BEGIN
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) THEN RETURN NULL;END IF;
 RETURN siduo_mixed_credit_candidate_v4.declare_delivery(a,oid,tr);
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.private_receipt_hint_v4(actor text,oid uuid,k text,h text,scope_arg text)
RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE;event_kind text;prior text;allowed boolean:=false;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 IF oid IS NULL OR h IS NULL OR h!~'^0x[0-9a-f]{64}$' OR h='0x'||repeat('0',64) OR k IS NULL OR scope_arg NOT IN('member','reviewer','observer','operator') THEN RETURN 'invalid';END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;IF NOT FOUND THEN RETURN 'forbidden';END IF;
 IF scope_arg='member' THEN
  IF actor IS NULL OR actor<>o.buyer_wallet OR NOT siduo_multi_asset_invoice_closed.member_actor_v3(actor) THEN RETURN 'forbidden';END IF;
  allowed:=k IN('order_payment','delivery_accepted','refund_requested','cancelled');
 ELSIF scope_arg='reviewer' THEN
  IF actor IS NULL OR NOT siduo_admin_permissions.lock_scope(actor,'mall') OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton AND enabled AND reviewer=actor) THEN RETURN 'forbidden';END IF;
  allowed:=k IN('delivery_reviewed','refund_reviewed');
 ELSIF scope_arg='observer' THEN allowed:=k IN('payment_attested','refund_attested','registered','settled','refunded','order_payment','delivery_accepted','delivery_reviewed','refund_requested','refund_reviewed','cancelled');
 ELSIF scope_arg='operator' THEN allowed:=k IN('registered','settled','refunded');END IF;
 IF NOT allowed THEN RETURN 'forbidden';END IF;
 event_kind:=CASE k WHEN 'order_payment' THEN 'wallet_paid' WHEN 'delivery_accepted' THEN 'received' WHEN 'delivery_reviewed' THEN 'reviewed' WHEN 'settled' THEN 'wallet_settled' WHEN 'refunded' THEN 'wallet_refunded' ELSE k END;
 SELECT tx_hash INTO prior FROM siduo_mixed_credit_candidate_v4.events e WHERE e.order_id=oid AND e.kind=event_kind;
 IF FOUND THEN RETURN CASE WHEN prior=h THEN 'verified' ELSE 'conflict' END;END IF;
 IF EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.wallet_receipt_hint x WHERE x.order_id=oid AND x.kind=k AND x.tx_hash=h) THEN RETURN 'existing';END IF;
 -- The order state determines the only original action that may be awaiting verification.
 IF NOT (CASE k
 WHEN 'registered' THEN o.state='reserved'
 WHEN 'order_payment' THEN o.state='awaiting_payment'
 WHEN 'payment_attested' THEN o.state='paid'
 WHEN 'delivery_accepted' THEN o.state='delivered'
 WHEN 'delivery_reviewed' THEN o.state='received' AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.original_review_approval WHERE order_id=oid)
 WHEN 'settled' THEN o.state='reviewed'
 WHEN 'cancelled' THEN o.state='awaiting_payment'
 WHEN 'refund_requested' THEN o.state IN('paid','delivered')
 WHEN 'refund_attested' THEN o.state IN('paid','delivered','refund_requested')
 WHEN 'refund_reviewed' THEN o.state='refund_requested'
 WHEN 'refunded' THEN o.state='refund_reviewed'
 ELSE false END) THEN RETURN 'not_ready';END IF;
 IF (SELECT count(*) FROM siduo_mixed_credit_candidate_v4.wallet_receipt_hint x WHERE x.order_id=oid AND x.kind=k)>=3 THEN RETURN 'reconcile_original';END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.wallet_receipt_hint VALUES(oid,k,h);
 RETURN 'queued';
EXCEPTION WHEN unique_violation THEN RETURN 'existing';END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.member_receipt_hint_v4(a text,oid uuid,k text,h text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.private_receipt_hint_v4(a,oid,k,h,'member')$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.reviewer_receipt_hint_v4(a text,oid uuid,k text,h text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.private_receipt_hint_v4(a,oid,k,h,'reviewer')$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_receipt_hint_v4(oid uuid,k text,h text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.private_receipt_hint_v4(NULL,oid,k,h,'observer')$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.operator_receipt_hint_v4(oid uuid,k text,h text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.private_receipt_hint_v4(NULL,oid,k,h,'operator')$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_receipt_queue_v4()
RETURNS jsonb LANGUAGE sql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
 SELECT coalesce(jsonb_agg(jsonb_build_object('orderId',x.order_id::text,'kind',x.kind,'txHash',x.tx_hash)), '[]'::jsonb)
 FROM (SELECT h.* FROM siduo_mixed_credit_candidate_v4.wallet_receipt_hint h JOIN siduo_mixed_credit_candidate_v4.orders o ON o.id=h.order_id
 WHERE EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled)
 AND o.state NOT IN('settled','cancelled','expired','refunded')
 AND NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.events e WHERE e.order_id=h.order_id AND e.kind=CASE h.kind WHEN 'order_payment' THEN 'wallet_paid' WHEN 'delivery_accepted' THEN 'received' WHEN 'delivery_reviewed' THEN 'reviewed' WHEN 'settled' THEN 'wallet_settled' WHEN 'refunded' THEN 'wallet_refunded' ELSE h.kind END)
 ORDER BY h.order_id,h.kind,h.tx_hash LIMIT 25) x
$f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.member_delivery_v4(text,uuid,text),siduo_mixed_credit_candidate_v4.private_receipt_hint_v4(text,uuid,text,text,text),siduo_mixed_credit_candidate_v4.member_receipt_hint_v4(text,uuid,text,text),siduo_mixed_credit_candidate_v4.reviewer_receipt_hint_v4(text,uuid,text,text),siduo_mixed_credit_candidate_v4.observer_receipt_hint_v4(uuid,text,text),siduo_mixed_credit_candidate_v4.operator_receipt_hint_v4(uuid,text,text),siduo_mixed_credit_candidate_v4.observer_receipt_queue_v4() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.member_delivery_v4(text,uuid,text),siduo_mixed_credit_candidate_v4.member_receipt_hint_v4(text,uuid,text,text) TO siduo_mall_member_gateway_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.reviewer_receipt_hint_v4(text,uuid,text,text) TO siduo_mall_reviewer_gateway_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.observer_receipt_hint_v4(uuid,text,text),siduo_mixed_credit_candidate_v4.observer_receipt_queue_v4() TO siduo_mall_chain_observer_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.operator_receipt_hint_v4(uuid,text,text) TO siduo_mall_operator_gateway_v3;
