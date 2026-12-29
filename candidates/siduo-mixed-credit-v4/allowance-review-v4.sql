-- CLOSED allowance original review binding; no new review or wallet action.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.authorize_allowance_review(a text,oid uuid,rd text)
RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE; b siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE; v siduo_mixed_credit_candidate_v4.allowance_contract_v4%ROWTYPE; cp siduo_mixed_credit_candidate_v4.allowance_capacity_v4%ROWTYPE; w siduo_mixed_credit_candidate_v4.wallet_manifest%ROWTYPE; prior siduo_mixed_credit_candidate_v4.original_review_approval%ROWTYPE;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 IF a IS NULL OR oid IS NULL OR rd IS NULL OR rd!~'^0x[0-9a-f]{64}$' OR rd='0x'||repeat('0',64) THEN RETURN 'invalid';END IF;
 IF NOT siduo_admin_permissions.lock_scope(a,'mall') THEN RETURN 'forbidden';END IF;
 PERFORM 1 FROM siduo_reward_credits.policy WHERE singleton FOR UPDATE;
 SELECT * INTO v FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton AND enabled AND reviewer=a FOR SHARE;
 IF NOT FOUND THEN RETURN 'forbidden';END IF;
 SELECT * INTO cp FROM siduo_mixed_credit_candidate_v4.allowance_capacity_v4 WHERE singleton AND contract=v.contract AND NOT paused AND block_timestamp BETWEEN extract(epoch from clock_timestamp())-120 AND extract(epoch from clock_timestamp());IF NOT FOUND THEN RETURN 'capacity_pending';END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;
 IF NOT FOUND OR o.state<>'received' OR a IN(o.buyer_wallet,o.seller_wallet,v.source) OR o.reward_reserve_revision<>cp.revision OR o.credit_net_raw<=0 OR o.credit_net_raw>cp.order_cap_raw THEN RETURN 'blocked';END IF;
 SELECT * INTO b FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;
 IF NOT FOUND THEN RETURN 'binding_pending';END IF;
 SELECT * INTO w FROM siduo_mixed_credit_candidate_v4.wallet_manifest WHERE order_id=oid;
 IF NOT FOUND OR w.manifest->>'reviewer' IS DISTINCT FROM a THEN RETURN 'reviewer_mismatch';END IF;
 IF NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='received') THEN RETURN 'delivery_pending';END IF;
 SELECT * INTO prior FROM siduo_mixed_credit_candidate_v4.original_review_approval WHERE order_id=oid;
 IF FOUND THEN RETURN CASE WHEN (prior.reviewer,prior.snapshot_hash,prior.review_digest,prior.recipient,prior.reserve_revision,prior.amount_raw) IS NOT DISTINCT FROM (a,b.snapshot_hash,rd,o.seller_wallet,cp.revision,o.credit_net_raw) THEN 'existing' ELSE 'conflict' END;END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.original_review_approval VALUES(oid,a,b.snapshot_hash,rd,o.seller_wallet,cp.revision,o.credit_net_raw,clock_timestamp());
 RETURN 'approved_candidate';
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN 'conflict';
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.allowance_review_context(a text,oid uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE; b siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE; v siduo_mixed_credit_candidate_v4.allowance_contract_v4%ROWTYPE; cp siduo_mixed_credit_candidate_v4.allowance_capacity_v4%ROWTYPE; w siduo_mixed_credit_candidate_v4.wallet_manifest%ROWTYPE; r jsonb; pay jsonb;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN NULL;END IF;
 IF a IS NULL OR NOT siduo_admin_permissions.lock_scope(a,'mall') THEN RETURN NULL;END IF;
 SELECT * INTO v FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton AND enabled AND reviewer=a;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO cp FROM siduo_mixed_credit_candidate_v4.allowance_capacity_v4 WHERE singleton AND contract=v.contract AND NOT paused AND block_timestamp BETWEEN extract(epoch from clock_timestamp())-120 AND extract(epoch from clock_timestamp());IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid AND state='received' AND reward_reserve_revision=cp.revision;
 IF NOT FOUND OR o.seller_wallet IN(a,v.source) OR o.buyer_wallet IN(a,v.source) OR o.credit_net_raw<=0 OR o.credit_net_raw>cp.order_cap_raw THEN RETURN NULL;END IF;
 SELECT * INTO b FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO w FROM siduo_mixed_credit_candidate_v4.wallet_manifest WHERE order_id=oid;
 IF NOT FOUND OR w.manifest->>'reviewer' IS DISTINCT FROM a THEN RETURN NULL;END IF;
 SELECT evidence INTO r FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='received';
 IF r IS NULL OR r->>'snapshotHash' IS DISTINCT FROM b.snapshot_hash OR NOT(r @> jsonb_build_object('dualFinalized',true,'kind','delivery_accepted')) THEN RETURN NULL;END IF;
 SELECT evidence INTO pay FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='wallet_paid';
 IF pay IS NULL OR NOT(pay @> jsonb_build_object('dualFinalized',true,'kind','order_payment')) OR r->>'paymentClaim' IS DISTINCT FROM pay->>'claim' THEN RETURN NULL;END IF;
 IF NOT EXISTS(SELECT 1 FROM siduo_funding_draft.source_owner x WHERE x.kind='reward' AND x.wallet=v.source) OR EXISTS(SELECT 1 FROM siduo_funding_draft.source_owner x WHERE x.kind<>'reward' AND x.wallet=v.source) THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('orderId',oid::text,'state',o.state,'asset','SO','reviewer',a,'snapshotHash',b.snapshot_hash,'originalDeliveryVerified',true,'rewardSourceDistinct',true,'amountRaw',o.credit_net_raw::text,'capRaw',cp.order_cap_raw::text,'executionAllowed',false,'grossRaw',o.gross_raw::text,'walletRaw',o.wallet_raw::text,'creditRaw',o.credit_raw::text,'sellerNetRaw',o.seller_net_raw::text,'manifest',w.manifest,'deliveryProof',r,'paymentProof',pay,'orderKey',b.order_key,'buyer',o.buyer_wallet,'seller',o.seller_wallet,'revision',cp.revision::text,'contract',v.contract,'source',v.source,'token',v.token,'registry',v.registry,'contractCodeHash',v.runtime_code_hash,'tokenCodeHash',v.token_code_hash,'registryCodeHash',v.registry_code_hash);
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.allowance_review_context(text,uuid) FROM PUBLIC,anon,authenticated;
