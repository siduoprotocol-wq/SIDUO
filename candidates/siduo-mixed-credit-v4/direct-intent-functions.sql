-- CLOSED ONLY; no execution grants. The service-role verifier and signer adapters are not installed.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.prepare_direct_intent(
 reviewer_address text, oid uuid, job text, nonce_arg numeric, calldata_digest text
) RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE; v siduo_mixed_credit_candidate_v4.direct_wallet_policy%ROWTYPE;
 b siduo_mixed_credit_candidate_v4.direct_wallet_balance_proof%ROWTYPE; old siduo_mixed_credit_candidate_v4.direct_wallet_intent%ROWTYPE;
 h siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE; settled_proof text; daily numeric; outstanding numeric;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN jsonb_build_object('status','closed');END IF;
 IF reviewer_address IS NULL OR reviewer_address!~'^0x[0-9a-f]{40}$' OR oid IS NULL OR job IS NULL OR job!~'^0x[0-9a-f]{64}$'
 OR nonce_arg IS NULL OR nonce_arg<0 OR nonce_arg<>trunc(nonce_arg) OR nonce_arg>=18446744073709551616
 OR calldata_digest IS NULL OR calldata_digest!~'^0x[0-9a-f]{64}$' THEN RETURN jsonb_build_object('status','invalid');END IF;
 IF NOT siduo_admin_permissions.lock_scope(reviewer_address,'mall') THEN RETURN jsonb_build_object('status','forbidden');END IF;
 PERFORM 1 FROM siduo_reward_credits.policy WHERE singleton FOR UPDATE;
 SELECT * INTO v FROM siduo_mixed_credit_candidate_v4.direct_wallet_policy WHERE singleton AND enabled AND reviewer=reviewer_address FOR UPDATE;IF NOT FOUND THEN RETURN jsonb_build_object('status','direct_closed');END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;
 IF NOT FOUND OR o.state<>'credit_due' OR o.reward_reserve_revision<>v.revision OR reviewer_address IN(o.buyer_wallet,o.seller_wallet,v.wallet) OR o.seller_wallet IN(v.wallet,v.token) OR o.credit_net_raw<=0 OR o.credit_net_raw>v.per_order_raw THEN RETURN jsonb_build_object('status','blocked');END IF;
 SELECT * INTO h FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;IF NOT FOUND THEN RETURN jsonb_build_object('status','binding_pending');END IF;
 SELECT e.evidence_digest INTO settled_proof FROM siduo_mixed_credit_candidate_v4.events e JOIN siduo_receipt_registry_draft.claim c ON c.tx_hash=e.tx_hash AND c.chain_id=56 AND c.domain='mall' AND c.purpose='settlement' AND c.business_id=oid AND c.evidence_digest=e.evidence_digest WHERE e.order_id=oid AND e.kind='wallet_settled';
 IF NOT FOUND OR settled_proof IS NULL THEN RETURN jsonb_build_object('status','settlement_pending');END IF;
 SELECT * INTO old FROM siduo_mixed_credit_candidate_v4.direct_wallet_intent WHERE order_id=oid FOR UPDATE;
 IF FOUND THEN RETURN CASE WHEN (old.job_id,old.nonce,old.calldata_hash,old.amount_raw,old.recipient,old.snapshot_hash,old.wallet_settlement_proof) IS NOT DISTINCT FROM (job,nonce_arg,calldata_digest,o.credit_net_raw,o.seller_wallet,h.snapshot_hash,settled_proof) THEN jsonb_build_object('status','existing','orderId',oid,'executionAllowed',false) ELSE jsonb_build_object('status','intent_conflict') END;END IF;
 IF EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.direct_wallet_intent x WHERE x.payer=v.wallet AND (x.nonce=nonce_arg OR x.state IN('signed','broadcast_unknown','manual_reconciliation'))) THEN RETURN jsonb_build_object('status','prior_intent_pending');END IF;
 SELECT * INTO b FROM siduo_mixed_credit_candidate_v4.direct_wallet_balance_proof p WHERE p.revision=v.revision AND p.wallet=v.wallet AND p.token=v.token AND p.token_code_hash=v.token_code_hash FOR SHARE;
 IF NOT FOUND OR b.gas_raw<=0 OR b.block_timestamp>extract(epoch from clock_timestamp()) OR extract(epoch from clock_timestamp())-b.block_timestamp>120 THEN RETURN jsonb_build_object('status','balance_pending');END IF;
 SELECT coalesce(sum(x.amount_raw),0) INTO daily FROM siduo_mixed_credit_candidate_v4.direct_wallet_intent x WHERE x.payer=v.wallet AND x.approved_at>=date_trunc('day',clock_timestamp() AT TIME ZONE 'Asia/Shanghai') AT TIME ZONE 'Asia/Shanghai';
 SELECT coalesce(sum(x.credit_raw),0) INTO outstanding FROM siduo_mixed_credit_candidate_v4.orders x WHERE x.state NOT IN('cancelled','expired','refunded','settled');
 IF daily+o.credit_net_raw>v.per_day_raw OR outstanding>least(b.balance_raw,v.reserve_cap_raw) THEN RETURN jsonb_build_object('status','wallet_cap');END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.direct_wallet_intent(order_id,job_id,snapshot_hash,wallet_settlement_proof,payer,token,recipient,reviewer,revision,amount_raw,nonce,calldata_hash,state,approved_at)
 VALUES(oid,job,h.snapshot_hash,settled_proof,v.wallet,v.token,o.seller_wallet,reviewer_address,v.revision,o.credit_net_raw,nonce_arg,calldata_digest,'approved',clock_timestamp());
 RETURN jsonb_build_object('status','approved_candidate','orderId',oid,'jobId',job,'executionAllowed',false);
EXCEPTION WHEN unique_violation OR check_violation OR numeric_value_out_of_range THEN RETURN jsonb_build_object('status','rejected');
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.prepare_direct_intent(text,uuid,text,numeric,text) FROM PUBLIC,anon,authenticated;

-- Only a separately authenticated signer adapter may pin the exactly signed transaction hash.
-- A generated hash must persist before broadcasts; an unknown result cannot be replaced with a new payment.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.pin_direct_signed(
 oid uuid, job text, nonce_arg numeric, calldata_digest text, tx text
) RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE i siduo_mixed_credit_candidate_v4.direct_wallet_intent%ROWTYPE;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 IF tx IS NULL OR tx!~'^0x[0-9a-f]{64}$' OR tx='0x'||repeat('0',64) THEN RETURN 'invalid';END IF;
 SELECT * INTO i FROM siduo_mixed_credit_candidate_v4.direct_wallet_intent WHERE order_id=oid FOR UPDATE;
 IF NOT FOUND OR (i.job_id,i.nonce,i.calldata_hash) IS DISTINCT FROM (job,nonce_arg,calldata_digest) THEN RETURN 'blocked';END IF;
 IF i.tx_hash IS NOT NULL THEN RETURN CASE WHEN i.tx_hash=tx THEN 'existing' ELSE 'conflict' END;END IF;
 IF i.state<>'approved' OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.direct_wallet_policy v WHERE v.singleton AND v.enabled AND v.revision=i.revision AND v.wallet=i.payer AND v.token=i.token) OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.orders o WHERE o.id=i.order_id AND o.state='credit_due') THEN RETURN 'blocked';END IF;
 UPDATE siduo_mixed_credit_candidate_v4.direct_wallet_intent SET tx_hash=tx,state='signed' WHERE order_id=oid;
 RETURN 'pinned_candidate';
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN 'conflict';
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.pin_direct_signed(uuid,text,numeric,text,text) FROM PUBLIC,anon,authenticated;

-- Accept only a proof generated by the scoped dual-node verifier. Never expose this function to a browser.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.confirm_direct_receipt(oid uuid, p jsonb)
 RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE i siduo_mixed_credit_candidate_v4.direct_wallet_intent%ROWTYPE; o siduo_mixed_credit_candidate_v4.orders%ROWTYPE; result text;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 PERFORM 1 FROM siduo_reward_credits.policy WHERE singleton FOR UPDATE;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;IF NOT FOUND THEN RETURN 'blocked';END IF;
 SELECT * INTO i FROM siduo_mixed_credit_candidate_v4.direct_wallet_intent WHERE order_id=oid FOR UPDATE;IF NOT FOUND THEN RETURN 'blocked';END IF;
 IF p IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object'
 OR NOT(p @> jsonb_build_object('chain',56,'dualFinalized',true,'orderId',oid::text,'jobId',i.job_id,'payer',i.payer,'token',i.token,'recipient',i.recipient,'amountRaw',i.amount_raw::text,'nonce',i.nonce::text,'revision',i.revision,'hash',i.tx_hash,'snapshotHash',i.snapshot_hash))
 OR p->>'blockHash' IS NULL OR p->>'blockHash'!~'^0x[0-9a-f]{64}$' OR p->>'evidenceDigest' IS NULL OR p->>'evidenceDigest'!~'^0x[0-9a-f]{64}$' THEN RETURN 'invalid';END IF;
 IF i.state='verified' THEN RETURN CASE WHEN o.state='settled' AND i.block_hash=p->>'blockHash' AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.events e WHERE e.order_id=oid AND e.kind='credit_paid' AND e.tx_hash=i.tx_hash AND e.evidence_digest=p->>'evidenceDigest') THEN 'existing' ELSE 'conflict' END;END IF;
 IF o.state<>'credit_due' OR i.state NOT IN('signed','broadcast_unknown') OR i.tx_hash IS NULL OR i.amount_raw<>o.credit_net_raw THEN RETURN 'blocked';END IF;
 result:=siduo_receipt_registry_draft.claim_verified(i.tx_hash,56,'reward','distribution',oid,p->>'blockHash',p->>'evidenceDigest');
 IF result IS DISTINCT FROM 'recorded_draft_only' THEN RETURN 'claim_conflict';END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.events(order_id,kind,evidence_digest,tx_hash) VALUES(oid,'credit_paid',p->>'evidenceDigest',i.tx_hash);
 UPDATE siduo_mixed_credit_candidate_v4.direct_wallet_intent SET block_hash=p->>'blockHash',state='verified' WHERE order_id=oid;
 UPDATE siduo_mixed_credit_candidate_v4.orders SET state='settled' WHERE id=oid;
 RETURN 'recorded_candidate';
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN 'conflict';
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.confirm_direct_receipt(uuid,jsonb) FROM PUBLIC,anon,authenticated;
