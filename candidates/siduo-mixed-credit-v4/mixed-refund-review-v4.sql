-- Closed reviewer-only original refund context. Never returns a subsidy or refund amount supplied by browser.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.reviewer_refund_context_v4(a text,oid uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE x jsonb;
BEGIN
 IF a IS NULL OR NOT siduo_admin_permissions.lock_scope(a,'mall') OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton AND reviewer=a) THEN RETURN NULL;END IF;
 x:=siduo_mixed_credit_candidate_v4.private_lifecycle_context_v4(oid);
 IF x IS NULL OR x->>'state' IS DISTINCT FROM 'refund_requested' OR x->'manifest'->>'reviewer' IS DISTINCT FROM a OR a IN(x->>'buyer',x->>'seller')
 OR jsonb_typeof(x->'previous'->'refund_attested') IS DISTINCT FROM 'object' OR jsonb_typeof(x->'previous'->'refund_requested') IS DISTINCT FROM 'object'
 OR (x->'previous' ? 'delivery_accepted') OR (x->'previous' ? 'delivery_reviewed') OR EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.original_review_approval WHERE order_id=oid) OR EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.allowance_job_v4 WHERE order_id=oid) THEN RETURN NULL;END IF;
 RETURN x;
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.reviewer_refund_context_v4(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.reviewer_refund_context_v4(text,uuid) TO siduo_mall_reviewer_gateway_v3;
