-- Read-only candidate status. Global hard gate is still false; no new intake or balance authority.
CREATE OR REPLACE FUNCTION siduo_mixed_credit_candidate_v4.member_gate_v4(a text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
DECLARE b jsonb;active boolean;ready boolean;
BEGIN
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) THEN RETURN NULL;END IF;
 SELECT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled) AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton AND enabled) INTO active;
 IF NOT active THEN RETURN jsonb_build_object('status','closed','enabled',false,'executionAllowed',false);END IF;
 b:=public.siduo_reward_credit_balance(a);
 SELECT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.allowance_capacity_v4 c WHERE c.singleton AND NOT c.paused AND c.spendable_raw>0 AND c.order_cap_raw>0 AND c.block_timestamp BETWEEN extract(epoch from clock_timestamp())-120 AND extract(epoch from clock_timestamp())) INTO ready;
 RETURN jsonb_build_object('status','available','enabled',true,'intakeAvailable',coalesce(ready AND b->>'status'='ok' AND (b->>'available_raw')::numeric>0,false),'creditAvailableRaw',CASE WHEN b->>'status'='ok' THEN b->>'available_raw' ELSE '0' END,'executionAllowed',false);
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.member_gate_v4(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.member_gate_v4(text) TO siduo_mall_member_gateway_v3;
