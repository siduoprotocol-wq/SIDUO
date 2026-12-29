-- Closed-only journal recovery interface. Never creates a transaction or advances business state.
CREATE TABLE siduo_mixed_credit_candidate_v4.stage_journal_ack_v4(
 order_id uuid NOT NULL,kind text NOT NULL,tx_hash text NOT NULL UNIQUE CHECK(tx_hash~'^0x[0-9a-f]{64}$'),acked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(order_id,kind),FOREIGN KEY(order_id,kind) REFERENCES siduo_mixed_credit_candidate_v4.stage_intent_v4(order_id,kind));
ALTER TABLE siduo_mixed_credit_candidate_v4.stage_journal_ack_v4 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.stage_journal_ack_v4 FROM PUBLIC,anon,authenticated,service_role,siduo_mall_member_gateway_v3,siduo_mall_quote_gateway_v3,siduo_mall_chain_observer_v3,siduo_mall_operator_gateway_v3,siduo_mall_reviewer_gateway_v3;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.private_verified_journal_v4()
RETURNS TABLE(order_id uuid,kind text,role text,tx_hash text)
LANGUAGE sql STABLE SET search_path TO 'pg_catalog' AS $f$
 SELECT i.order_id,i.kind,i.role,e.tx_hash
 FROM siduo_mixed_credit_candidate_v4.stage_intent_v4 i
 JOIN siduo_mixed_credit_candidate_v4.events e ON e.order_id=i.order_id AND e.kind=CASE i.kind WHEN 'register' THEN 'registered' WHEN 'payment_attest' THEN 'payment_attested' WHEN 'refund_attest' THEN 'refund_attested' WHEN 'settle' THEN 'wallet_settled' WHEN 'refund' THEN 'wallet_refunded' WHEN 'subsidy' THEN 'credit_paid' END
 WHERE e.tx_hash IS NOT NULL AND e.evidence_digest IS NOT NULL AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled)
$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_journal_worklist_v4()
RETURNS jsonb LANGUAGE sql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
 SELECT coalesce(jsonb_agg(jsonb_build_object('orderId',x.order_id::text,'kind',x.kind,'role',x.role,'txHash',x.tx_hash)),'[]'::jsonb)
 FROM (SELECT j.* FROM siduo_mixed_credit_candidate_v4.private_verified_journal_v4() j
 WHERE NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.stage_journal_ack_v4 a WHERE a.order_id=j.order_id AND a.kind=j.kind)
 ORDER BY j.order_id,j.kind LIMIT 25) x
$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_ack_journal_v4(oid uuid,k text,h text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.private_verified_journal_v4() j WHERE j.order_id=oid AND j.kind=k AND j.tx_hash=h) THEN RETURN 'not_verified';END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.stage_journal_ack_v4(order_id,kind,tx_hash) VALUES(oid,k,h) ON CONFLICT(order_id,kind) DO NOTHING;
 RETURN CASE WHEN EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.stage_journal_ack_v4 a WHERE a.order_id=oid AND a.kind=k AND a.tx_hash=h) THEN 'recorded' ELSE 'conflict' END;
EXCEPTION WHEN unique_violation THEN RETURN 'conflict';END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.private_verified_journal_v4(),siduo_mixed_credit_candidate_v4.observer_journal_worklist_v4(),siduo_mixed_credit_candidate_v4.observer_ack_journal_v4(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.observer_journal_worklist_v4(),siduo_mixed_credit_candidate_v4.observer_ack_journal_v4(uuid,text,text) TO siduo_mall_chain_observer_v3;
