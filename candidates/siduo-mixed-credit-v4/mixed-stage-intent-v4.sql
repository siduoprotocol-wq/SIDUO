-- Candidate, closed by existing gate. Durable pre-sign journal bridges to the SAME Worker nonce outbox.
CREATE TABLE siduo_mixed_credit_candidate_v4.stage_intent_v4(
 order_id uuid NOT NULL REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 kind text NOT NULL CHECK(kind IN('register','payment_attest','refund_attest','settle','refund','subsidy')),
 method text NOT NULL,role text NOT NULL CHECK(role IN('operator','attester')),nonce numeric(24,0) NOT NULL CHECK(nonce>=0),
 from_addr text NOT NULL CHECK(from_addr~'^0x[0-9a-f]{40}$'),to_addr text NOT NULL CHECK(to_addr~'^0x[0-9a-f]{40}$'),
 data_hash text NOT NULL UNIQUE CHECK(data_hash~'^0x[0-9a-f]{64}$'),data text NOT NULL CHECK(data~'^0x[0-9a-f]+$' AND length(data)%2=0),
 gas numeric(20,0) NOT NULL CHECK(gas>0 AND gas<=5000000),gas_price numeric(20,0) NOT NULL CHECK(gas_price>0 AND gas_price<=1000000000 AND gas*gas_price<=5000000000000000),
 evidence jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(order_id,kind),UNIQUE(role,nonce)
);
ALTER TABLE siduo_mixed_credit_candidate_v4.stage_intent_v4 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.stage_intent_v4 FROM PUBLIC,anon,authenticated,service_role,siduo_mall_member_gateway_v3,siduo_mall_quote_gateway_v3,siduo_mall_chain_observer_v3,siduo_mall_operator_gateway_v3,siduo_mall_reviewer_gateway_v3;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.private_stage_context_for_intent_v4(oid uuid,k text,r text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'pg_catalog' AS $f$
DECLARE x jsonb;
BEGIN
 IF r='operator' AND k='subsidy' THEN RETURN siduo_mixed_credit_candidate_v4.private_allowance_work_v4(oid);
 ELSIF (r='operator' AND k IN('register','settle','refund')) OR (r='attester' AND k IN('payment_attest','refund_attest')) THEN
  IF siduo_mixed_credit_candidate_v4.private_stage_kind_v4(oid) IS DISTINCT FROM k THEN RETURN NULL;END IF;
  RETURN siduo_mixed_credit_candidate_v4.private_lifecycle_context_v4(oid);
 END IF;
 RETURN NULL;
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.private_record_stage_intent_v4(oid uuid,k text,r text,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE x jsonb;method_arg text;from_arg text;to_arg text;old siduo_mixed_credit_candidate_v4.stage_intent_v4%ROWTYPE;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN NULL;END IF;
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;IF NOT FOUND THEN RETURN NULL;END IF;
 x:=siduo_mixed_credit_candidate_v4.private_stage_context_for_intent_v4(oid,k,r);IF x IS NULL THEN RETURN NULL;END IF;
 method_arg:=CASE k WHEN 'register' THEN 'registerWithPermit' WHEN 'payment_attest' THEN 'attestPayment' WHEN 'refund_attest' THEN 'attestRefund' WHEN 'settle' THEN 'settle' WHEN 'refund' THEN 'refund' WHEN 'subsidy' THEN 'payApproved' END;
 IF k='subsidy' THEN
  IF jsonb_typeof(x->'job') IS DISTINCT FROM 'object' OR x->'job'->>'state' NOT IN('queued','submitted') THEN RETURN NULL;END IF;
  from_arg:=(SELECT base_snapshot->>'operator' FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid);
  to_arg:=x->'config'->>'contract';
 ELSE from_arg:=x->'baseSnapshot'->>r;to_arg:=x->'baseSnapshot'->>'registry';END IF;
 IF from_arg IS NULL OR to_arg IS NULL OR p IS NULL OR NOT(p@>jsonb_build_object('orderId',oid::text,'method',method_arg,'role',r,'from',from_arg,'to',to_arg,'chainId',56,'value','0','verified',true,'executionAllowed',false))
 OR p->>'dataHash' IS NULL OR p->>'dataHash'!~'^0x[0-9a-f]{64}$' OR p->>'data' IS NULL OR p->>'data'!~'^0x[0-9a-f]+$' OR length(p->>'data')>8192
 OR p->>'nonce' IS NULL OR p->>'nonce'!~'^(0|[1-9][0-9]{0,23})$' OR p->>'gas' IS NULL OR p->>'gas'!~'^[1-9][0-9]{0,9}$' OR p->>'gasPrice' IS NULL OR p->>'gasPrice'!~'^[1-9][0-9]{0,9}$'
 OR p->>'blockHash' IS NULL OR p->>'blockHash'!~'^0x[0-9a-f]{64}$' OR p->>'observedAt' IS NULL OR p->>'observedAt'!~'^[1-9][0-9]{0,19}$' OR (p->>'observedAt')::numeric>extract(epoch from clock_timestamp()) OR extract(epoch from clock_timestamp())-(p->>'observedAt')::numeric>120 THEN RETURN NULL;END IF;
 SELECT * INTO old FROM siduo_mixed_credit_candidate_v4.stage_intent_v4 WHERE order_id=oid AND kind=k;
 IF FOUND THEN RETURN CASE WHEN (old.method,old.role,old.nonce,old.from_addr,old.to_addr,old.data_hash,old.data,old.gas,old.gas_price) IS NOT DISTINCT FROM(method_arg,r,(p->>'nonce')::numeric,from_arg,to_arg,p->>'dataHash',p->>'data',(p->>'gas')::numeric,(p->>'gasPrice')::numeric) THEN jsonb_build_object('status','existing','orderId',oid::text,'method',method_arg,'nonce',old.nonce::text,'dataHash',old.data_hash) ELSE NULL END;END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.stage_intent_v4(order_id,kind,method,role,nonce,from_addr,to_addr,data_hash,data,gas,gas_price,evidence)
 VALUES(oid,k,method_arg,r,(p->>'nonce')::numeric,from_arg,to_arg,p->>'dataHash',p->>'data',(p->>'gas')::numeric,(p->>'gasPrice')::numeric,p);
 RETURN jsonb_build_object('status','recorded_candidate','orderId',oid::text,'method',method_arg,'nonce',p->>'nonce','dataHash',p->>'dataHash');
EXCEPTION WHEN unique_violation OR check_violation OR invalid_text_representation OR numeric_value_out_of_range THEN RETURN NULL;END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.operator_record_stage_intent_v4(oid uuid,k text,p jsonb)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.private_record_stage_intent_v4(oid,k,'operator',p)$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_record_attest_intent_v4(oid uuid,k text,p jsonb)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.private_record_stage_intent_v4(oid,k,'attester',p)$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.operator_check_stage_intent_v4(oid uuid,k text,d text,n text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
 SELECT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.stage_intent_v4 x WHERE x.order_id=oid AND x.kind=k AND x.role='operator' AND x.data_hash=d AND x.nonce::text=n AND siduo_mixed_credit_candidate_v4.private_stage_context_for_intent_v4(oid,k,'operator') IS NOT NULL)
$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_check_attest_intent_v4(oid uuid,k text,d text,n text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
 SELECT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.stage_intent_v4 x WHERE x.order_id=oid AND x.kind=k AND x.role='attester' AND x.data_hash=d AND x.nonce::text=n AND siduo_mixed_credit_candidate_v4.private_stage_context_for_intent_v4(oid,k,'attester') IS NOT NULL)
$f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.private_stage_context_for_intent_v4(uuid,text,text),siduo_mixed_credit_candidate_v4.private_record_stage_intent_v4(uuid,text,text,jsonb),siduo_mixed_credit_candidate_v4.operator_record_stage_intent_v4(uuid,text,jsonb),siduo_mixed_credit_candidate_v4.observer_record_attest_intent_v4(uuid,text,jsonb),siduo_mixed_credit_candidate_v4.operator_check_stage_intent_v4(uuid,text,text,text),siduo_mixed_credit_candidate_v4.observer_check_attest_intent_v4(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.operator_record_stage_intent_v4(uuid,text,jsonb),siduo_mixed_credit_candidate_v4.operator_check_stage_intent_v4(uuid,text,text,text) TO siduo_mall_operator_gateway_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.observer_record_attest_intent_v4(uuid,text,jsonb),siduo_mixed_credit_candidate_v4.observer_check_attest_intent_v4(uuid,text,text,text) TO siduo_mall_chain_observer_v3;
-- Hash hint only; observer independently verifies original transfer and one ledger claim.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.operator_subsidy_hash_v4(oid uuid,j text,h text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE a siduo_mixed_credit_candidate_v4.allowance_job_v4%ROWTYPE;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 IF h IS NULL OR h!~'^0x[0-9a-f]{64}$' OR h='0x'||repeat('0',64) THEN RETURN 'invalid';END IF;
 IF NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.stage_intent_v4 WHERE order_id=oid AND kind='subsidy' AND role='operator' AND method='payApproved') THEN RETURN 'intent_pending';END IF;
 SELECT * INTO a FROM siduo_mixed_credit_candidate_v4.allowance_job_v4 WHERE order_id=oid AND job_id=j FOR UPDATE;
 IF NOT FOUND THEN RETURN 'blocked';END IF;
 IF a.tx_hash IS NOT NULL THEN RETURN CASE WHEN a.tx_hash=h THEN 'existing' ELSE 'conflict' END;END IF;
 IF a.state<>'queued' THEN RETURN 'blocked';END IF;
 UPDATE siduo_mixed_credit_candidate_v4.allowance_job_v4 SET state='submitted',tx_hash=h WHERE order_id=oid;
 RETURN 'submitted_hint';
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN 'conflict';END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.operator_subsidy_hash_v4(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.operator_subsidy_hash_v4(uuid,text,text) TO siduo_mall_operator_gateway_v3;
