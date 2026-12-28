-- CLOSED optional manual owner-wallet path. No role grants. Never store a private key.
-- A future private endpoint must validate the admin-issued short-lived ticket and source-wallet
-- signed session before invoking these routines. The browser may only receive its own approved job.
CREATE TABLE siduo_mixed_credit_candidate_v4.manual_attempt(
 attempt_id uuid PRIMARY KEY,
 order_id uuid NOT NULL UNIQUE REFERENCES siduo_mixed_credit_candidate_v4.direct_wallet_intent(order_id),
 job_id text NOT NULL UNIQUE CHECK(job_id ~ '^0x[0-9a-f]{64}$'),
 ticket_digest text NOT NULL UNIQUE CHECK(ticket_digest ~ '^0x[0-9a-f]{64}$'),
 payer text NOT NULL CHECK(payer ~ '^0x[0-9a-f]{40}$'),
 state text NOT NULL CHECK(state IN('prompted','unknown','hash_recorded')),
 prompted_at timestamptz NOT NULL
);
ALTER TABLE siduo_mixed_credit_candidate_v4.manual_attempt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.manual_attempt FROM PUBLIC,anon,authenticated;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.mark_manual_attempt(
 oid uuid, job text, payer_address text, ticket text, attempt uuid, expiry timestamptz
) RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE i siduo_mixed_credit_candidate_v4.direct_wallet_intent%ROWTYPE;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN jsonb_build_object('status','closed');END IF;
 IF attempt IS NULL OR ticket IS NULL OR ticket!~'^0x[0-9a-f]{64}$' OR expiry IS NULL OR expiry<=clock_timestamp() OR expiry>clock_timestamp()+interval '120 seconds' THEN RETURN jsonb_build_object('status','invalid');END IF;
 SELECT * INTO i FROM siduo_mixed_credit_candidate_v4.direct_wallet_intent WHERE order_id=oid FOR UPDATE;
 IF NOT FOUND OR (i.job_id,i.payer) IS DISTINCT FROM (job,payer_address) OR i.state<>'approved' OR i.tx_hash IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.direct_wallet_policy v WHERE v.singleton AND v.enabled AND v.wallet=i.payer AND v.token=i.token AND v.revision=i.revision) THEN RETURN jsonb_build_object('status','blocked');END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.manual_attempt VALUES(attempt,oid,job,ticket,payer_address,'prompted',clock_timestamp());
 UPDATE siduo_mixed_credit_candidate_v4.direct_wallet_intent SET state='manual_reconciliation' WHERE order_id=oid;
 RETURN jsonb_build_object('status','attempt_pinned','attemptId',attempt);
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN jsonb_build_object('status','attempt_exists');
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.mark_manual_attempt(uuid,text,text,text,uuid,timestamptz) FROM PUBLIC,anon,authenticated;

-- User cancellation is NOT proof of no broadcast; unknown is a durable hold, not retry.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.manual_attempt_unknown(a uuid,oid uuid,job text,payer_address text)
 RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
BEGIN
 UPDATE siduo_mixed_credit_candidate_v4.manual_attempt SET state='unknown' WHERE attempt_id=a AND order_id=oid AND job_id=job AND payer=payer_address AND state='prompted';
 RETURN CASE WHEN FOUND THEN 'unknown' ELSE 'blocked' END;
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.manual_attempt_unknown(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;

-- A returned wallet hash is only a hint. Direct receipt verification must still prove exact payer,
-- amount, nonce, token code and finalized canonical transfer before changing the order.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.record_manual_hash(a uuid,oid uuid,job text,payer_address text,tx text)
 RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE i siduo_mixed_credit_candidate_v4.direct_wallet_intent%ROWTYPE; m siduo_mixed_credit_candidate_v4.manual_attempt%ROWTYPE;
BEGIN
 IF tx IS NULL OR tx!~'^0x[0-9a-f]{64}$' OR tx='0x'||repeat('0',64) THEN RETURN 'invalid';END IF;
 SELECT * INTO i FROM siduo_mixed_credit_candidate_v4.direct_wallet_intent WHERE order_id=oid FOR UPDATE;
 IF NOT FOUND OR (i.job_id,i.payer) IS DISTINCT FROM (job,payer_address) THEN RETURN 'blocked';END IF;
 SELECT * INTO m FROM siduo_mixed_credit_candidate_v4.manual_attempt WHERE attempt_id=a AND order_id=oid AND job_id=job AND payer=payer_address FOR UPDATE;
 IF NOT FOUND THEN RETURN 'blocked';END IF;
 IF i.tx_hash IS NOT NULL THEN RETURN CASE WHEN i.tx_hash=tx THEN 'existing' ELSE 'conflict' END;END IF;
 IF i.state<>'manual_reconciliation' OR m.state NOT IN('prompted','unknown') THEN RETURN 'blocked';END IF;
 UPDATE siduo_mixed_credit_candidate_v4.direct_wallet_intent SET tx_hash=tx,state='broadcast_unknown' WHERE order_id=oid;
 UPDATE siduo_mixed_credit_candidate_v4.manual_attempt SET state='hash_recorded' WHERE attempt_id=a;
 RETURN 'queued';
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN 'conflict';
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.record_manual_hash(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
