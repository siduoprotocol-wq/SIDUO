-- Formal CLOSED candidate. No source private key, approval, funding or live wallet calls.
-- Separate contract-based route; old EOA payout intents cannot execute/reconcile these jobs.
CREATE TABLE siduo_mixed_credit_candidate_v4.allowance_capacity_v4(
 singleton boolean PRIMARY KEY CHECK(singleton),
 contract text NOT NULL REFERENCES siduo_mixed_credit_candidate_v4.allowance_contract_v4(contract),
 revision bigint NOT NULL CHECK(revision>0),
 block_number bigint NOT NULL CHECK(block_number>0),
 block_hash text NOT NULL CHECK(block_hash~'^0x[0-9a-f]{64}$'),
 block_timestamp bigint NOT NULL CHECK(block_timestamp>0),
 paused boolean NOT NULL,
 order_cap_raw numeric(39,0) NOT NULL CHECK(order_cap_raw>=0),
 day_cap_raw numeric(39,0) NOT NULL CHECK(day_cap_raw>=order_cap_raw),
 day_paid_raw numeric(39,0) NOT NULL CHECK(day_paid_raw>=0),
 budget_raw numeric(39,0) NOT NULL CHECK(budget_raw>=0),
 source_balance_raw numeric(78,0) NOT NULL CHECK(source_balance_raw>=0),
 allowance_raw numeric(78,0) NOT NULL CHECK(allowance_raw>=0),
 spendable_raw numeric(39,0) NOT NULL CHECK(spendable_raw=least(source_balance_raw,allowance_raw,budget_raw)),
 provider_a text NOT NULL CHECK(provider_a='bsc-dataseed.bnbchain.org'),
 provider_b text NOT NULL CHECK(provider_b='bnb-mainnet.g.alchemy.com'),
 evidence_digest text NOT NULL UNIQUE CHECK(evidence_digest~'^0x[0-9a-f]{64}$')
);
CREATE TABLE siduo_mixed_credit_candidate_v4.allowance_job_v4(
 order_id uuid PRIMARY KEY REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 job_id text NOT NULL UNIQUE CHECK(job_id~'^0x[0-9a-f]{64}$'),
 contract text NOT NULL REFERENCES siduo_mixed_credit_candidate_v4.allowance_contract_v4(contract),
 order_key text NOT NULL UNIQUE CHECK(order_key~'^0x[0-9a-f]{64}$'),
 snapshot_hash text NOT NULL CHECK(snapshot_hash~'^0x[0-9a-f]{64}$'),
 review_digest text NOT NULL UNIQUE CHECK(review_digest~'^0x[0-9a-f]{64}$'),
 wallet_settlement_proof text NOT NULL CHECK(wallet_settlement_proof~'^0x[0-9a-f]{64}$'),
 source text NOT NULL CHECK(source~'^0x[0-9a-f]{40}$'),
 recipient text NOT NULL CHECK(recipient~'^0x[0-9a-f]{40}$' AND recipient<>source),
 amount_raw numeric(39,0) NOT NULL CHECK(amount_raw>0),
 revision bigint NOT NULL CHECK(revision>0),
 state text NOT NULL CHECK(state IN('queued','submitted','verified')),
 tx_hash text UNIQUE CHECK(tx_hash~'^0x[0-9a-f]{64}$'),
 block_hash text CHECK(block_hash~'^0x[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(state<>'verified' OR(tx_hash IS NOT NULL AND block_hash IS NOT NULL))
);
ALTER TABLE siduo_mixed_credit_candidate_v4.allowance_capacity_v4 ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_mixed_credit_candidate_v4.allowance_job_v4 ENABLE ROW LEVEL SECURITY;
-- A read-only chain probe records capacity; while closed it cannot accept a nonzero/active configuration.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.record_allowance_capacity_v4(p jsonb)
RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE c siduo_mixed_credit_candidate_v4.allowance_contract_v4%ROWTYPE;prior siduo_mixed_credit_candidate_v4.allowance_capacity_v4%ROWTYPE;stamp bigint;n bigint;oc numeric;dc numeric;dp numeric;b numeric;bal numeric;al numeric;sp numeric;
BEGIN
 SELECT * INTO c FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 IF p IS NULL OR NOT(p @> jsonb_build_object('chain',56,'dualFinalized',true,'contract',c.contract,'source',c.source,'token',c.token,'contractCodeHash',c.runtime_code_hash,'escrowRaw','0','providerA','bsc-dataseed.bnbchain.org','providerB','bnb-mainnet.g.alchemy.com','revision','1')) OR jsonb_typeof(p->'paused')<>'boolean' OR p->>'evidenceDigest' IS NULL OR p->>'evidenceDigest'!~'^0x[0-9a-f]{64}$' OR p->>'blockHash' IS NULL OR p->>'blockHash'!~'^0x[0-9a-f]{64}$' THEN RETURN 'invalid';END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['blockNumber','timestamp','orderCapRaw','dayCapRaw','dayPaidRaw','remainingBudgetRaw','sourceBalanceRaw','allowanceRaw','spendableRaw']) k WHERE p->>k IS NULL OR p->>k!~'^(0|[1-9][0-9]{0,77})$') THEN RETURN 'invalid';END IF;
 stamp:=(p->>'timestamp')::bigint;n:=(p->>'blockNumber')::bigint;oc:=(p->>'orderCapRaw')::numeric;dc:=(p->>'dayCapRaw')::numeric;dp:=(p->>'dayPaidRaw')::numeric;b:=(p->>'remainingBudgetRaw')::numeric;bal:=(p->>'sourceBalanceRaw')::numeric;al:=(p->>'allowanceRaw')::numeric;sp:=(p->>'spendableRaw')::numeric;
 IF n<c.deployment_block OR stamp>extract(epoch from clock_timestamp()) OR extract(epoch from clock_timestamp())-stamp>120 OR oc>c.max_order_raw OR dc>c.max_day_raw OR b>c.max_budget_raw OR dc<oc OR sp<>least(bal,al,b) THEN RETURN 'invalid_capacity';END IF;
 IF NOT c.enabled AND ((p->>'paused')::boolean IS DISTINCT FROM true OR oc<>0 OR dc<>0 OR b<>0 OR al<>0 OR dp<>0) THEN RETURN 'unexpected_active';END IF;
 SELECT * INTO prior FROM siduo_mixed_credit_candidate_v4.allowance_capacity_v4 WHERE singleton FOR UPDATE;
 IF FOUND AND (n<prior.block_number OR (n=prior.block_number AND p->>'evidenceDigest'<>prior.evidence_digest)) THEN RETURN 'stale_or_conflict';END IF;
 IF FOUND AND n=prior.block_number THEN RETURN 'existing';END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.allowance_capacity_v4 VALUES(true,c.contract,1,n,p->>'blockHash',stamp,(p->>'paused')::boolean,oc,dc,dp,b,bal,al,sp,'bsc-dataseed.bnbchain.org','bnb-mainnet.g.alchemy.com',p->>'evidenceDigest')
 ON CONFLICT(singleton) DO UPDATE SET block_number=excluded.block_number,block_hash=excluded.block_hash,block_timestamp=excluded.block_timestamp,paused=excluded.paused,order_cap_raw=excluded.order_cap_raw,day_cap_raw=excluded.day_cap_raw,day_paid_raw=excluded.day_paid_raw,budget_raw=excluded.budget_raw,source_balance_raw=excluded.source_balance_raw,allowance_raw=excluded.allowance_raw,spendable_raw=excluded.spendable_raw,evidence_digest=excluded.evidence_digest WHERE siduo_mixed_credit_candidate_v4.allowance_capacity_v4.block_number<excluded.block_number;
 RETURN CASE WHEN FOUND THEN 'recorded_candidate' ELSE 'stale_or_conflict' END;
EXCEPTION WHEN check_violation OR numeric_value_out_of_range OR invalid_text_representation OR unique_violation THEN RETURN 'invalid';
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.prepare_allowance_job_v4(oid uuid,job text,rd text)
RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE c siduo_mixed_credit_candidate_v4.allowance_contract_v4%ROWTYPE;cap siduo_mixed_credit_candidate_v4.allowance_capacity_v4%ROWTYPE;o siduo_mixed_credit_candidate_v4.orders%ROWTYPE;b siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE;a siduo_mixed_credit_candidate_v4.original_review_approval%ROWTYPE;rev jsonb;settled jsonb;proof text;old siduo_mixed_credit_candidate_v4.allowance_job_v4%ROWTYPE;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 IF job IS NULL OR job!~'^0x[0-9a-f]{64}$' OR rd IS NULL OR rd!~'^0x[0-9a-f]{64}$' THEN RETURN 'invalid';END IF;
 PERFORM 1 FROM siduo_reward_credits.policy WHERE singleton FOR UPDATE;
 SELECT * INTO c FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;IF NOT FOUND OR o.state<>'credit_due' OR EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.direct_wallet_intent WHERE order_id=oid) OR o.seller_wallet IN(c.source,c.token,c.registry,c.reviewer,c.contract) OR o.credit_net_raw<=0 THEN RETURN 'blocked';END IF;
 SELECT * INTO b FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;
 SELECT * INTO a FROM siduo_mixed_credit_candidate_v4.original_review_approval WHERE order_id=oid;
 IF b.order_id IS NULL OR a.order_id IS NULL OR (a.review_digest,a.snapshot_hash,a.recipient,a.amount_raw,a.reviewer,a.reserve_revision) IS DISTINCT FROM(rd,b.snapshot_hash,o.seller_wallet,o.credit_net_raw,c.reviewer,o.reward_reserve_revision) THEN RETURN 'approval_pending';END IF;
 SELECT evidence INTO rev FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='reviewed';
 SELECT evidence INTO settled FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='wallet_settled';
 IF rev IS NULL OR settled IS NULL OR rev->>'reviewDigest' IS DISTINCT FROM rd OR rev->>'snapshotHash' IS DISTINCT FROM b.snapshot_hash OR rev->>'claim' IS NULL OR settled->>'reviewClaim' IS DISTINCT FROM rev->>'claim' THEN RETURN 'original_review_pending';END IF;
 SELECT e.evidence_digest INTO proof FROM siduo_mixed_credit_candidate_v4.events e JOIN siduo_receipt_registry_draft.claim x ON x.tx_hash=e.tx_hash AND x.chain_id=56 AND x.domain='mall' AND x.purpose='settlement' AND x.business_id=oid AND x.evidence_digest=e.evidence_digest WHERE e.order_id=oid AND e.kind='wallet_settled';IF NOT FOUND THEN RETURN 'settlement_pending';END IF;
 SELECT * INTO old FROM siduo_mixed_credit_candidate_v4.allowance_job_v4 WHERE order_id=oid FOR UPDATE;
 IF FOUND THEN RETURN CASE WHEN (old.job_id,old.review_digest,old.wallet_settlement_proof,old.amount_raw,old.recipient) IS NOT DISTINCT FROM(job,rd,proof,o.credit_net_raw,o.seller_wallet) THEN 'existing' ELSE 'conflict' END;END IF;
 SELECT * INTO cap FROM siduo_mixed_credit_candidate_v4.allowance_capacity_v4 WHERE singleton AND contract=c.contract AND revision=o.reward_reserve_revision AND NOT paused FOR SHARE;
 IF NOT FOUND OR cap.block_timestamp>extract(epoch from clock_timestamp()) OR extract(epoch from clock_timestamp())-cap.block_timestamp>120 OR o.credit_net_raw>cap.order_cap_raw OR o.credit_net_raw+cap.day_paid_raw>cap.day_cap_raw OR o.credit_net_raw>cap.spendable_raw THEN RETURN 'capacity_pending';END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.allowance_job_v4(order_id,job_id,contract,order_key,snapshot_hash,review_digest,wallet_settlement_proof,source,recipient,amount_raw,revision,state) VALUES(oid,job,c.contract,b.order_key,b.snapshot_hash,rd,proof,c.source,o.seller_wallet,o.credit_net_raw,o.reward_reserve_revision,'queued');
 RETURN 'queued_candidate';
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN 'conflict';END $f$;
-- Observer verifies exact contract call and Transfer+SubsidyPaid at two independent finalized nodes.
-- Contract itself prevents duplicate transfer; this registry prevents duplicate ledger claims.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.confirm_allowance_receipt_v4(oid uuid,p jsonb)
RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE c siduo_mixed_credit_candidate_v4.allowance_contract_v4%ROWTYPE;j siduo_mixed_credit_candidate_v4.allowance_job_v4%ROWTYPE;o siduo_mixed_credit_candidate_v4.orders%ROWTYPE;tx text;bh text;dg text;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 PERFORM 1 FROM siduo_reward_credits.policy WHERE singleton FOR UPDATE;
 SELECT * INTO c FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton;IF NOT FOUND THEN RETURN 'closed';END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;IF NOT FOUND THEN RETURN 'blocked';END IF;
 SELECT * INTO j FROM siduo_mixed_credit_candidate_v4.allowance_job_v4 WHERE order_id=oid FOR UPDATE;IF NOT FOUND THEN RETURN 'blocked';END IF;
 tx:=p->>'hash';bh:=p->>'blockHash';dg:=p->>'evidenceDigest';
 IF p IS NULL OR NOT(p @> jsonb_build_object('chain',56,'dualFinalized',true,'orderId',oid::text,'jobId',j.job_id,'contract',j.contract,'source',j.source,'token',c.token,'registry',c.registry,'recipient',j.recipient,'amountRaw',j.amount_raw::text,'orderKey',j.order_key,'snapshotHash',j.snapshot_hash,'reviewDigest',j.review_digest,'revision',j.revision::text)) OR tx IS NULL OR tx!~'^0x[0-9a-f]{64}$' OR bh IS NULL OR bh!~'^0x[0-9a-f]{64}$' OR dg IS NULL OR dg!~'^0x[0-9a-f]{64}$' THEN RETURN 'invalid';END IF;
 IF j.state='verified' THEN RETURN CASE WHEN o.state='settled' AND j.tx_hash=tx AND j.block_hash=bh AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='credit_paid' AND tx_hash=tx AND evidence_digest=dg) THEN 'existing' ELSE 'conflict' END;END IF;
 IF o.state<>'credit_due' OR j.amount_raw<>o.credit_net_raw OR (j.tx_hash IS NOT NULL AND j.tx_hash<>tx) OR EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.direct_wallet_intent WHERE order_id=oid) THEN RETURN 'blocked';END IF;
 IF siduo_receipt_registry_draft.claim_verified(tx,56,'reward','distribution',oid,bh,dg) IS DISTINCT FROM 'recorded_draft_only' THEN RETURN 'claim_conflict';END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.events(order_id,kind,evidence_digest,tx_hash,evidence) VALUES(oid,'credit_paid',dg,tx,p);
 UPDATE siduo_mixed_credit_candidate_v4.allowance_job_v4 SET state='verified',tx_hash=tx,block_hash=bh WHERE order_id=oid;
 UPDATE siduo_mixed_credit_candidate_v4.orders SET state='settled' WHERE id=oid;
 RETURN 'recorded_candidate';
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN 'conflict';END $f$;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.allowance_capacity_v4,siduo_mixed_credit_candidate_v4.allowance_job_v4 FROM PUBLIC,anon,authenticated,service_role,siduo_mall_member_gateway_v3,siduo_mall_quote_gateway_v3,siduo_mall_chain_observer_v3,siduo_mall_reviewer_gateway_v3;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.record_allowance_capacity_v4(jsonb),siduo_mixed_credit_candidate_v4.prepare_allowance_job_v4(uuid,text,text),siduo_mixed_credit_candidate_v4.confirm_allowance_receipt_v4(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
-- No execution privileges yet. Live signer/operator and observer scopes require separate integration.
