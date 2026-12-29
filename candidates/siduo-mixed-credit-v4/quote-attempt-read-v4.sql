-- Closed quote recovery. Never return arbitrary order or sign a new attempt after uncertainty.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.quote_attempt_read_v4(oid uuid,d text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
 SELECT jsonb_build_object('orderId',a.order_id::text,'permitId',a.attempt_id::text,'digest',a.digest,'signature',a.signature)
 FROM siduo_mixed_credit_candidate_v4.quote_attempt_v4 a
 JOIN siduo_mixed_credit_candidate_v4.permit_binding b ON b.order_id=a.order_id AND b.permit_digest=a.digest
 JOIN siduo_mixed_credit_candidate_v4.orders o ON o.id=a.order_id AND o.state='reserved'
 WHERE a.order_id=oid AND a.digest=d AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled)
$f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.quote_attempt_read_v4(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.quote_attempt_read_v4(uuid,text) TO siduo_mall_quote_gateway_v3;
