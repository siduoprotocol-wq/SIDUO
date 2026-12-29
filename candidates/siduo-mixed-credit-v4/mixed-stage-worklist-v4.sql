-- Candidate: exactly one eligible verified next chain stage per mixed order.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.private_stage_kind_v4(oid uuid)
RETURNS text LANGUAGE plpgsql STABLE SET search_path TO 'pg_catalog' AS $f$
DECLARE x jsonb;p jsonb;
BEGIN
 x:=siduo_mixed_credit_candidate_v4.private_lifecycle_context_v4(oid);IF x IS NULL THEN RETURN NULL;END IF;
 p:=x->'previous';
 IF x->>'state'='reserved' AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.quote_attempt_v4 q WHERE q.order_id=oid AND q.signature IS NOT NULL) AND NOT(p ? 'registered') THEN RETURN 'register';END IF;
 IF x->>'state'='paid' AND p ? 'order_payment' AND NOT(p ? 'payment_attested') THEN RETURN 'payment_attest';END IF;
 IF x->>'state'='refund_requested' AND p ? 'refund_requested' AND p ? 'payment_attested' AND NOT(p ? 'refund_attested') AND NOT(p ? 'delivery_accepted') THEN RETURN 'refund_attest';END IF;
 IF x->>'state'='reviewed' AND p ? 'delivery_reviewed' AND NOT(p ? 'settled') AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.original_review_approval ap WHERE ap.order_id=oid AND ap.review_digest=p->'delivery_reviewed'->>'reviewDigest') THEN RETURN 'settle';END IF;
 IF x->>'state'='refund_reviewed' AND p ? 'refund_reviewed' AND NOT(p ? 'refunded') THEN RETURN 'refund';END IF;
 RETURN NULL;
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_stage_worklist_v4()
RETURNS jsonb LANGUAGE sql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
 SELECT coalesce(jsonb_agg(jsonb_build_object('orderId',x.id::text,'kind',x.kind) ORDER BY x.id), '[]'::jsonb)
 FROM (SELECT o.id,siduo_mixed_credit_candidate_v4.private_stage_kind_v4(o.id) kind FROM siduo_mixed_credit_candidate_v4.orders o WHERE o.state IN('reserved','paid','reviewed','refund_requested','refund_reviewed') AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled) AND siduo_mixed_credit_candidate_v4.private_stage_kind_v4(o.id) IS NOT NULL ORDER BY o.id LIMIT 25) x
$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.operator_stage_context_v4(oid uuid,k text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
DECLARE ctx jsonb;sig text;
BEGIN
 IF k IS NULL OR k NOT IN('register','settle','refund') OR siduo_mixed_credit_candidate_v4.private_stage_kind_v4(oid) IS DISTINCT FROM k THEN RETURN NULL;END IF;
 ctx:=siduo_mixed_credit_candidate_v4.private_lifecycle_context_v4(oid);
 IF ctx IS NULL THEN RETURN NULL;END IF;
 SELECT signature INTO sig FROM siduo_mixed_credit_candidate_v4.quote_attempt_v4 WHERE order_id=oid;
 RETURN ctx||jsonb_build_object('signature',sig);
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_attest_context_v4(oid uuid,k text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
BEGIN
 IF k IS NULL OR k NOT IN('payment_attest','refund_attest') OR siduo_mixed_credit_candidate_v4.private_stage_kind_v4(oid) IS DISTINCT FROM k THEN RETURN NULL;END IF;
 RETURN siduo_mixed_credit_candidate_v4.private_lifecycle_context_v4(oid);
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.private_stage_kind_v4(uuid),siduo_mixed_credit_candidate_v4.observer_stage_worklist_v4(),siduo_mixed_credit_candidate_v4.operator_stage_context_v4(uuid,text),siduo_mixed_credit_candidate_v4.observer_attest_context_v4(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.observer_stage_worklist_v4(),siduo_mixed_credit_candidate_v4.observer_attest_context_v4(uuid,text) TO siduo_mall_chain_observer_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.operator_stage_context_v4(uuid,text) TO siduo_mall_operator_gateway_v3;
