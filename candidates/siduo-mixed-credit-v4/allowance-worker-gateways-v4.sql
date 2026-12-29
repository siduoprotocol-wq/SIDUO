-- CLOSED candidate; no production install or sending authority.
-- Independent observer can supply verified proofs; operator can only read exact eligible jobs.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.private_allowance_work_v4(oid uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE;v siduo_mixed_credit_candidate_v4.allowance_contract_v4%ROWTYPE;b siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE;j siduo_mixed_credit_candidate_v4.allowance_job_v4%ROWTYPE;ap siduo_mixed_credit_candidate_v4.original_review_approval%ROWTYPE;rp jsonb;sp jsonb;sd text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled) THEN RETURN NULL;END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid AND state='credit_due';IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO v FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton AND enabled;IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO b FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO ap FROM siduo_mixed_credit_candidate_v4.original_review_approval WHERE order_id=oid;IF NOT FOUND OR (ap.reviewer,ap.snapshot_hash,ap.recipient,ap.amount_raw,ap.reserve_revision) IS DISTINCT FROM (v.reviewer,b.snapshot_hash,o.seller_wallet,o.credit_net_raw,o.reward_reserve_revision) THEN RETURN NULL;END IF;
 SELECT evidence INTO rp FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='reviewed';IF NOT FOUND OR rp->>'reviewDigest' IS DISTINCT FROM ap.review_digest OR rp->>'snapshotHash' IS DISTINCT FROM b.snapshot_hash OR rp->>'claim' IS NULL THEN RETURN NULL;END IF;
 SELECT e.evidence,e.evidence_digest INTO sp,sd FROM siduo_mixed_credit_candidate_v4.events e JOIN siduo_receipt_registry_draft.claim x ON x.tx_hash=e.tx_hash AND x.chain_id=56 AND x.domain='mall' AND x.purpose='settlement' AND x.business_id=oid AND x.evidence_digest=e.evidence_digest WHERE e.order_id=oid AND e.kind='wallet_settled';
 IF NOT FOUND OR sp->>'reviewClaim' IS DISTINCT FROM rp->>'claim' THEN RETURN NULL;END IF;
 SELECT * INTO j FROM siduo_mixed_credit_candidate_v4.allowance_job_v4 WHERE order_id=oid;
 IF j.order_id IS NOT NULL AND (j.state NOT IN('queued','submitted') OR (j.contract,j.order_key,j.snapshot_hash,j.review_digest,j.wallet_settlement_proof,j.source,j.recipient,j.amount_raw,j.revision) IS DISTINCT FROM(v.contract,b.order_key,b.snapshot_hash,ap.review_digest,sd,v.source,o.seller_wallet,o.credit_net_raw,o.reward_reserve_revision)) THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('config',jsonb_build_object('chain',56,'contract',v.contract,'source',v.source,'token',v.token,'registry',v.registry,'reviewer',v.reviewer,'contractCodeHash',v.runtime_code_hash,'tokenCodeHash',v.token_code_hash,'registryCodeHash',v.registry_code_hash,'revision',o.reward_reserve_revision::text,'perOrderRaw',v.max_order_raw::text,'executionAllowed',false),
 'order',jsonb_build_object('mode','mixed_v4','asset','SO','state','credit_due','orderId',oid::text,'buyer',o.buyer_wallet,'seller',o.seller_wallet,'orderKey',b.order_key,'snapshotHash',b.snapshot_hash,'creditNetRaw',o.credit_net_raw::text,'rewardReserveRevision',o.reward_reserve_revision::text),
 'review',rp,'settlement',sp||jsonb_build_object('evidenceDigest',sd),'job',CASE WHEN j.order_id IS NULL THEN NULL ELSE jsonb_build_object('orderId',j.order_id::text,'jobId',j.job_id,'contract',j.contract,'source',j.source,'recipient',j.recipient,'amountRaw',j.amount_raw::text,'orderKey',j.order_key,'snapshotHash',j.snapshot_hash,'reviewDigest',j.review_digest,'walletSettlementProof',j.wallet_settlement_proof,'revision',j.revision::text,'state',j.state,'txHash',j.tx_hash) END,'executionAllowed',false);
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_allowance_worklist_v4()
RETURNS SETOF uuid LANGUAGE sql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
 SELECT o.id FROM siduo_mixed_credit_candidate_v4.orders o WHERE o.state='credit_due' AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled) AND siduo_mixed_credit_candidate_v4.private_allowance_work_v4(o.id) IS NOT NULL ORDER BY o.id LIMIT 25
$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_allowance_context_v4(oid uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.private_allowance_work_v4(oid)$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_prepare_allowance_v4(oid uuid,j text,rd text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.prepare_allowance_job_v4(oid,j,rd)$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_allowance_capacity_v4(p jsonb)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.record_allowance_capacity_v4(p)$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.operator_allowance_context_v4(oid uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
DECLARE x jsonb;
BEGIN
 x:=siduo_mixed_credit_candidate_v4.private_allowance_work_v4(oid);
 IF x IS NULL OR jsonb_typeof(x->'job') IS DISTINCT FROM 'object' THEN RETURN NULL;END IF;
 RETURN x;
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.operator_allowance_worklist_v4()
RETURNS SETOF uuid LANGUAGE sql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
 SELECT j.order_id FROM siduo_mixed_credit_candidate_v4.allowance_job_v4 j WHERE j.state IN('queued','submitted') AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled) AND siduo_mixed_credit_candidate_v4.operator_allowance_context_v4(j.order_id) IS NOT NULL ORDER BY j.created_at,j.order_id LIMIT 25
$f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.private_allowance_work_v4(uuid),siduo_mixed_credit_candidate_v4.observer_allowance_worklist_v4(),siduo_mixed_credit_candidate_v4.observer_allowance_context_v4(uuid),siduo_mixed_credit_candidate_v4.observer_prepare_allowance_v4(uuid,text,text),siduo_mixed_credit_candidate_v4.observer_allowance_capacity_v4(jsonb),siduo_mixed_credit_candidate_v4.operator_allowance_context_v4(uuid),siduo_mixed_credit_candidate_v4.operator_allowance_worklist_v4() FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA siduo_mixed_credit_candidate_v4 TO siduo_mall_operator_gateway_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.observer_allowance_worklist_v4(),siduo_mixed_credit_candidate_v4.observer_allowance_context_v4(uuid),siduo_mixed_credit_candidate_v4.observer_prepare_allowance_v4(uuid,text,text),siduo_mixed_credit_candidate_v4.observer_allowance_capacity_v4(jsonb) TO siduo_mall_chain_observer_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.operator_allowance_context_v4(uuid),siduo_mixed_credit_candidate_v4.operator_allowance_worklist_v4() TO siduo_mall_operator_gateway_v3;
