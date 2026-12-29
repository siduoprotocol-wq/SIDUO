-- Candidate only: never accept a different on-chain review for credit-bearing order.
-- Original one-review approval must bind exact subsidy before wallet settlement is recorded.
CREATE OR REPLACE FUNCTION siduo_mixed_credit_candidate_v4.observer_record_v4(oid uuid,p jsonb,m jsonb DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 IF p->>'kind'='registered' AND NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.quote_attempt_v4 x JOIN siduo_mixed_credit_candidate_v4.permit_binding b ON b.order_id=x.order_id WHERE x.order_id=oid AND x.signature IS NOT NULL AND x.signature=p->>'permitSignature' AND b.commitment=p->>'commitment') THEN RETURN 'permit_pending';END IF;
 IF p->>'kind' IN('delivery_reviewed','settled') AND NOT EXISTS(
   SELECT 1 FROM siduo_mixed_credit_candidate_v4.orders o
   JOIN siduo_mixed_credit_candidate_v4.permit_binding b ON b.order_id=o.id
   JOIN siduo_mixed_credit_candidate_v4.original_review_approval a ON a.order_id=o.id
   JOIN siduo_mixed_credit_candidate_v4.allowance_contract_v4 c ON c.singleton AND c.reviewer=a.reviewer AND c.enabled
   WHERE o.id=oid AND a.snapshot_hash=b.snapshot_hash AND p->>'snapshotHash'=b.snapshot_hash AND p->>'orderKey'=b.order_key
   AND a.recipient=o.seller_wallet AND a.amount_raw=o.credit_net_raw AND a.reserve_revision=o.reward_reserve_revision
   AND (p->>'kind'='delivery_reviewed' AND p->>'reviewDigest'=a.review_digest
        OR p->>'kind'='settled' AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.events e WHERE e.order_id=oid AND e.kind='reviewed' AND e.evidence->>'reviewDigest'=a.review_digest AND e.evidence->>'claim'=p->>'reviewClaim'))
 ) THEN RETURN 'review_binding_pending';END IF;
 RETURN siduo_mixed_credit_candidate_v4.record_wallet_event(oid,p,m);
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.observer_record_v4(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.observer_record_v4(uuid,jsonb,jsonb) TO siduo_mall_chain_observer_v3;
