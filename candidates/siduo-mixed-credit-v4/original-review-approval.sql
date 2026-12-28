-- CLOSED candidate: the same original delivery review authorizes the exact subsidy.
-- No extra administrator confirmation after wallet settlement; no public role grants.
CREATE TABLE siduo_mixed_credit_candidate_v4.original_review_approval(
 order_id uuid PRIMARY KEY REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 reviewer text NOT NULL CHECK(reviewer~'^0x[0-9a-f]{40}$'),
 snapshot_hash text NOT NULL CHECK(snapshot_hash~'^0x[0-9a-f]{64}$'),
 review_digest text NOT NULL UNIQUE CHECK(review_digest~'^0x[0-9a-f]{64}$'),
 recipient text NOT NULL CHECK(recipient~'^0x[0-9a-f]{40}$' AND recipient<>reviewer),
 reserve_revision bigint NOT NULL CHECK(reserve_revision>0),
 amount_raw numeric(39,0) NOT NULL CHECK(amount_raw>0),
 approved_at timestamptz NOT NULL
);
ALTER TABLE siduo_mixed_credit_candidate_v4.original_review_approval ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.original_review_approval FROM PUBLIC,anon,authenticated;
-- a is supplied ONLY by the existing trusted admin session resolver, not by browser JSON.
-- The approval is bound to the exact existing review digest prepared for the wallet transaction.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.authorize_original_review(a text,oid uuid,rd text)
RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE; b siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE; v siduo_mixed_credit_candidate_v4.direct_wallet_policy%ROWTYPE; w siduo_mixed_credit_candidate_v4.wallet_manifest%ROWTYPE; prior siduo_mixed_credit_candidate_v4.original_review_approval%ROWTYPE;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 IF a IS NULL OR oid IS NULL OR rd IS NULL OR rd!~'^0x[0-9a-f]{64}$' OR rd='0x'||repeat('0',64) THEN RETURN 'invalid';END IF;
 IF NOT siduo_admin_permissions.lock_scope(a,'mall') THEN RETURN 'forbidden';END IF;
 PERFORM 1 FROM siduo_reward_credits.policy WHERE singleton FOR UPDATE;
 SELECT * INTO v FROM siduo_mixed_credit_candidate_v4.direct_wallet_policy WHERE singleton AND enabled AND reviewer=a FOR SHARE;
 IF NOT FOUND THEN RETURN 'forbidden';END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;
 IF NOT FOUND OR o.state<>'received' OR a IN(o.buyer_wallet,o.seller_wallet,v.wallet) OR o.reward_reserve_revision<>v.revision OR o.credit_net_raw<=0 OR o.credit_net_raw>v.per_order_raw THEN RETURN 'blocked';END IF;
 SELECT * INTO b FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;
 IF NOT FOUND THEN RETURN 'binding_pending';END IF;
 SELECT * INTO w FROM siduo_mixed_credit_candidate_v4.wallet_manifest WHERE order_id=oid;
 IF NOT FOUND OR w.manifest->>'reviewer' IS DISTINCT FROM a THEN RETURN 'reviewer_mismatch';END IF;
 IF NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='received') THEN RETURN 'delivery_pending';END IF;
 SELECT * INTO prior FROM siduo_mixed_credit_candidate_v4.original_review_approval WHERE order_id=oid;
 IF FOUND THEN RETURN CASE WHEN (prior.reviewer,prior.snapshot_hash,prior.review_digest,prior.recipient,prior.reserve_revision,prior.amount_raw) IS NOT DISTINCT FROM (a,b.snapshot_hash,rd,o.seller_wallet,v.revision,o.credit_net_raw) THEN 'existing' ELSE 'conflict' END;END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.original_review_approval VALUES(oid,a,b.snapshot_hash,rd,o.seller_wallet,v.revision,o.credit_net_raw,clock_timestamp());
 RETURN 'approved_candidate';
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN 'conflict';
END $f$;
-- Isolated automatic service may prepare an already-approved exact order only after both
-- the original on-chain review and wallet settlement are independently verified.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.prepare_from_original_review(oid uuid,job text,nonce_arg numeric,calldata_digest text)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE a siduo_mixed_credit_candidate_v4.original_review_approval%ROWTYPE; o siduo_mixed_credit_candidate_v4.orders%ROWTYPE; b siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE; rev jsonb; settled jsonb;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN jsonb_build_object('status','closed');END IF;
 SELECT * INTO a FROM siduo_mixed_credit_candidate_v4.original_review_approval WHERE order_id=oid;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid;
 SELECT * INTO b FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;
 IF a.order_id IS NULL OR o.state IS DISTINCT FROM 'credit_due' OR b.order_id IS NULL OR (a.snapshot_hash,a.recipient,a.reserve_revision,a.amount_raw) IS DISTINCT FROM(b.snapshot_hash,o.seller_wallet,o.reward_reserve_revision,o.credit_net_raw) THEN RETURN jsonb_build_object('status','approval_pending');END IF;
 SELECT evidence INTO rev FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='reviewed';
 SELECT evidence INTO settled FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='wallet_settled';
 IF rev IS NULL OR settled IS NULL OR rev->>'reviewDigest' IS DISTINCT FROM a.review_digest OR rev->>'snapshotHash' IS DISTINCT FROM a.snapshot_hash OR rev->>'claim' IS NULL OR settled->>'reviewClaim' IS DISTINCT FROM rev->>'claim' THEN RETURN jsonb_build_object('status','original_review_pending');END IF;
 RETURN siduo_mixed_credit_candidate_v4.prepare_direct_intent(a.reviewer,oid,job,nonce_arg,calldata_digest);
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.authorize_original_review(text,uuid,text),siduo_mixed_credit_candidate_v4.prepare_from_original_review(uuid,text,numeric,text) FROM PUBLIC,anon,authenticated;
-- Exact scoped review projection. Caller receives only this one already-reviewable order.
-- No browser direct grants or raw tables.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.original_review_context(a text,oid uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE; b siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE; v siduo_mixed_credit_candidate_v4.direct_wallet_policy%ROWTYPE; w siduo_mixed_credit_candidate_v4.wallet_manifest%ROWTYPE; r jsonb;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN NULL;END IF;
 IF a IS NULL OR NOT siduo_admin_permissions.lock_scope(a,'mall') THEN RETURN NULL;END IF;
 SELECT * INTO v FROM siduo_mixed_credit_candidate_v4.direct_wallet_policy WHERE singleton AND enabled AND reviewer=a;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid AND state='received' AND reward_reserve_revision=v.revision;
 IF NOT FOUND OR o.seller_wallet IN(a,v.wallet) OR o.buyer_wallet IN(a,v.wallet) OR o.credit_net_raw<=0 OR o.credit_net_raw>v.per_order_raw THEN RETURN NULL;END IF;
 SELECT * INTO b FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO w FROM siduo_mixed_credit_candidate_v4.wallet_manifest WHERE order_id=oid;
 IF NOT FOUND OR w.manifest->>'reviewer' IS DISTINCT FROM a THEN RETURN NULL;END IF;
 SELECT evidence INTO r FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='received';
 IF r IS NULL OR r->>'snapshotHash' IS DISTINCT FROM b.snapshot_hash OR NOT(r @> jsonb_build_object('dualFinalized',true,'kind','delivery_accepted')) THEN RETURN NULL;END IF;
 IF NOT EXISTS(SELECT 1 FROM siduo_funding_draft.source_owner x WHERE x.kind='reward' AND x.wallet=v.wallet) OR EXISTS(SELECT 1 FROM siduo_funding_draft.source_owner x WHERE x.kind<>'reward' AND x.wallet=v.wallet) THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('orderId',oid::text,'state',o.state,'asset','SO','reviewer',a,'snapshotHash',b.snapshot_hash,'originalDeliveryVerified',true,'rewardSourceDistinct',true,'amountRaw',o.credit_net_raw::text,'capRaw',v.per_order_raw::text,'executionAllowed',false,'grossRaw',o.gross_raw::text,'walletRaw',o.wallet_raw::text,'creditRaw',o.credit_raw::text,'sellerNetRaw',o.seller_net_raw::text,'manifest',w.manifest,'deliveryProof',r);
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.original_review_context(text,uuid) FROM PUBLIC,anon,authenticated;
