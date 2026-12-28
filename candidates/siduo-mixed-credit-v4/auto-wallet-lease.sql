-- Closed candidate; no runtime grants. Private isolated signer adapter only.
CREATE TABLE siduo_mixed_credit_candidate_v4.auto_wallet_lease(
 payer text PRIMARY KEY CHECK(payer~'^0x[0-9a-f]{40}$'),
 order_id uuid NOT NULL REFERENCES siduo_mixed_credit_candidate_v4.direct_wallet_intent(order_id),
 lease_token uuid NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL
);
ALTER TABLE siduo_mixed_credit_candidate_v4.auto_wallet_lease ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.auto_wallet_lease FROM PUBLIC,anon,authenticated;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.acquire_auto_wallet_lease(oid uuid,job text,lease uuid)
 RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE i siduo_mixed_credit_candidate_v4.direct_wallet_intent%ROWTYPE; acquired uuid;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 IF lease IS NULL THEN RETURN 'invalid';END IF;
 SELECT * INTO i FROM siduo_mixed_credit_candidate_v4.direct_wallet_intent WHERE order_id=oid AND job_id=job;
 IF NOT FOUND OR i.state NOT IN('approved','signed','broadcast_unknown','verified') THEN RETURN 'blocked';END IF;
 -- Serialize new work across the dedicated wallet. Existing unknown job may be reconciled
 -- but no other job may sign until its original hash is resolved.
 IF i.state='approved' AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.direct_wallet_intent x WHERE x.payer=i.payer AND x.order_id<>oid AND x.state IN('signed','broadcast_unknown','manual_reconciliation')) THEN RETURN 'prior_hash_pending';END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.auto_wallet_lease AS l(payer,order_id,lease_token,expires_at)
 VALUES(i.payer,oid,lease,clock_timestamp()+interval '45 seconds')
 ON CONFLICT(payer) DO UPDATE SET order_id=excluded.order_id,lease_token=excluded.lease_token,expires_at=excluded.expires_at
 WHERE l.expires_at<=clock_timestamp() RETURNING lease_token INTO acquired;
 RETURN CASE WHEN acquired=lease THEN 'acquired' ELSE 'lease_pending' END;
EXCEPTION WHEN unique_violation THEN RETURN 'lease_pending';END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.pin_auto_wallet_signed(oid uuid,job text,lease uuid,nonce_arg numeric,calldata_digest text,tx text)
 RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.auto_wallet_lease l JOIN siduo_mixed_credit_candidate_v4.direct_wallet_intent i ON i.order_id=l.order_id AND i.payer=l.payer
 WHERE l.order_id=oid AND l.lease_token=lease AND l.expires_at>clock_timestamp() AND i.job_id=job FOR UPDATE OF l;
 IF NOT FOUND THEN RETURN 'lease_invalid';END IF;
 IF EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.direct_wallet_intent x JOIN siduo_mixed_credit_candidate_v4.direct_wallet_intent i ON i.payer=x.payer WHERE i.order_id=oid AND x.order_id<>oid AND x.state IN('signed','broadcast_unknown','manual_reconciliation')) THEN RETURN 'prior_hash_pending';END IF;
 RETURN siduo_mixed_credit_candidate_v4.pin_direct_signed(oid,job,nonce_arg,calldata_digest,tx);
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.release_auto_wallet_lease(oid uuid,lease uuid) RETURNS text
 LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
BEGIN
 DELETE FROM siduo_mixed_credit_candidate_v4.auto_wallet_lease WHERE order_id=oid AND lease_token=lease;
 RETURN CASE WHEN FOUND THEN 'released' ELSE 'not_owned' END;
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.acquire_auto_wallet_lease(uuid,text,uuid),siduo_mixed_credit_candidate_v4.pin_auto_wallet_signed(uuid,text,uuid,numeric,text,text),siduo_mixed_credit_candidate_v4.release_auto_wallet_lease(uuid,uuid) FROM PUBLIC,anon,authenticated;
