-- Closed-runtime safety: recheck both activation gates at *each* quote/intent operation.
CREATE OR REPLACE FUNCTION siduo_mixed_credit_candidate_v4.quote_context_v4(oid uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
SELECT CASE WHEN EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled)
AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton AND enabled)
THEN siduo_mixed_credit_candidate_v4.private_order_context_v4(oid) ELSE NULL END
$f$;
CREATE OR REPLACE FUNCTION siduo_mixed_credit_candidate_v4.private_stage_context_for_intent_v4(oid uuid,k text,r text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'pg_catalog' AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled)
 OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton AND enabled) THEN RETURN NULL;END IF;
 IF r='operator' AND k='subsidy' THEN RETURN siduo_mixed_credit_candidate_v4.private_allowance_work_v4(oid);
 ELSIF (r='operator' AND k IN('register','settle','refund')) OR (r='attester' AND k IN('payment_attest','refund_attest')) THEN
  IF siduo_mixed_credit_candidate_v4.private_stage_kind_v4(oid) IS DISTINCT FROM k THEN RETURN NULL;END IF;
  RETURN siduo_mixed_credit_candidate_v4.private_lifecycle_context_v4(oid);
 END IF;
 RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.quote_context_v4(uuid),siduo_mixed_credit_candidate_v4.private_stage_context_for_intent_v4(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.quote_context_v4(uuid) TO siduo_mall_quote_gateway_v3;
