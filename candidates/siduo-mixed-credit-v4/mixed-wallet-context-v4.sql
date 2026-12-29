-- Closed candidate: trusted lifecycle evidence for exact wallet actions and observer.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.private_lifecycle_context_v4(oid uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'pg_catalog' AS $f$
DECLARE ctx jsonb;p jsonb;d text;
BEGIN
 ctx:=siduo_mixed_credit_candidate_v4.private_order_context_v4(oid);IF ctx IS NULL THEN RETURN NULL;END IF;
 SELECT coalesce(jsonb_object_agg(CASE kind WHEN 'wallet_paid' THEN 'order_payment' WHEN 'received' THEN 'delivery_accepted' WHEN 'reviewed' THEN 'delivery_reviewed' WHEN 'wallet_settled' THEN 'settled' WHEN 'wallet_refunded' THEN 'refunded' ELSE kind END,evidence),'{}'::jsonb)
 INTO p FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND evidence IS NOT NULL AND kind IN('registered','wallet_paid','payment_attested','received','reviewed','wallet_settled','refund_requested','refund_attested','refund_reviewed','wallet_refunded','cancelled');
 SELECT digest INTO d FROM siduo_mixed_credit_candidate_v4.seller_delivery WHERE order_id=oid;
 RETURN ctx||jsonb_build_object('previous',p,'sellerDeliveryDigest',d,'executionAllowed',false);
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.member_wallet_context_v4(a text,oid uuid,k text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
DECLARE x jsonb;
BEGIN
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) THEN RETURN NULL;END IF;
 x:=siduo_mixed_credit_candidate_v4.private_lifecycle_context_v4(oid);
 IF x IS NULL OR x->>'buyer' IS DISTINCT FROM a OR jsonb_typeof(x->'manifest') IS DISTINCT FROM 'object' OR jsonb_typeof(x->'previous'->'registered') IS DISTINCT FROM 'object' THEN RETURN NULL;END IF;
 IF NOT (CASE k
 WHEN 'pay' THEN x->>'state'='awaiting_payment'
 WHEN 'accept' THEN x->>'state'='delivered' AND x->>'sellerDeliveryDigest' IS NOT NULL AND jsonb_typeof(x->'previous'->'payment_attested')='object'
 WHEN 'refund' THEN x->>'state' IN('paid','delivered') AND jsonb_typeof(x->'previous'->'order_payment')='object' AND NOT (x->'previous' ? 'delivery_accepted')
 ELSE false END) THEN RETURN NULL;END IF;
 RETURN x;
END $f$;
CREATE OR REPLACE FUNCTION siduo_mixed_credit_candidate_v4.observer_context_v4(oid uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE ctx jsonb;sig text;
BEGIN
 ctx:=siduo_mixed_credit_candidate_v4.private_lifecycle_context_v4(oid);IF ctx IS NULL THEN RETURN NULL;END IF;
 SELECT signature INTO sig FROM siduo_mixed_credit_candidate_v4.quote_attempt_v4 WHERE order_id=oid;
 RETURN ctx||jsonb_build_object('signature',sig);
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.private_lifecycle_context_v4(uuid),siduo_mixed_credit_candidate_v4.member_wallet_context_v4(text,uuid,text),siduo_mixed_credit_candidate_v4.observer_context_v4(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.member_wallet_context_v4(text,uuid,text) TO siduo_mall_member_gateway_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.observer_context_v4(uuid) TO siduo_mall_chain_observer_v3;
