-- Closed observer-only no-Gas expiry. Paid or ambiguous orders never auto-close.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_expiry_worklist_v4()
RETURNS jsonb LANGUAGE sql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
 SELECT coalesce(jsonb_agg(jsonb_build_object('orderId',x.id::text,'kind',x.kind) ORDER BY x.id), '[]'::jsonb)
 FROM (SELECT o.id,CASE WHEN o.state='awaiting_payment' THEN 'registered' ELSE 'unfrozen' END kind
 FROM siduo_mixed_credit_candidate_v4.orders o
 WHERE EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled)
 AND o.pay_until<extract(epoch from clock_timestamp()) AND o.state IN('reserved','awaiting_payment')
 AND NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.wallet_receipt_hint h WHERE h.order_id=o.id AND (o.state='reserved' OR h.kind<>'registered'))
 AND (o.state='awaiting_payment' OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.quote_attempt_v4 q WHERE q.order_id=o.id))
 ORDER BY o.id LIMIT 25) x
$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_expire_unpaid_v4(oid uuid,p jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE;b siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE;m siduo_mixed_credit_candidate_v4.wallet_manifest%ROWTYPE;old siduo_mixed_credit_candidate_v4.events%ROWTYPE;av int;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 PERFORM 1 FROM siduo_reward_credits.policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM siduo_mall_orders.control WHERE singleton AND NOT enabled FOR UPDATE;IF NOT FOUND THEN RETURN 'closed';END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;IF NOT FOUND THEN RETURN 'blocked';END IF;
 SELECT * INTO old FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='expired_unpaid';
 IF FOUND THEN RETURN CASE WHEN o.state='expired' AND old.evidence=p AND old.evidence_digest=p->>'evidenceDigest' THEN 'existing' ELSE 'conflict' END;END IF;
 IF o.state NOT IN('reserved','awaiting_payment') OR o.stock_released OR p IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object'
 OR NOT(p @> jsonb_build_object('chain',56,'asset','SO','orderId',oid::text,'registry',o.base_snapshot->>'registry','token',o.base_snapshot->>'token','payUntil',o.pay_until::text,'dualFinalized',true,'vaultBalanceRaw','0','paymentProof','0x'||repeat('0',64),'baseSnapshot',o.base_snapshot))
 OR p->>'timestamp' IS NULL OR p->>'timestamp'!~'^[1-9][0-9]{0,19}$' OR (p->>'timestamp')::numeric<=o.pay_until OR (p->>'timestamp')::numeric>extract(epoch from clock_timestamp()) OR extract(epoch from clock_timestamp())-(p->>'timestamp')::numeric>120
 OR p->>'evidenceDigest' IS NULL OR p->>'evidenceDigest'!~'^0x[0-9a-f]{64}$' OR p->>'blockHash' IS NULL OR p->>'blockHash'!~'^0x[0-9a-f]{64}$' OR p->>'blockNumber' IS NULL OR p->>'blockNumber'!~'^[1-9][0-9]{0,20}$'
 OR ((p->>'providerA'='bsc-dataseed.bnbchain.org' AND p->>'providerB'='bnb-mainnet.g.alchemy.com') OR (p->>'providerB'='bsc-dataseed.bnbchain.org' AND p->>'providerA'='bnb-mainnet.g.alchemy.com')) IS NOT TRUE
 OR NOT EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.route_code_pins r WHERE r.asset='SO' AND r.registry=o.base_snapshot->>'registry' AND r.token=o.base_snapshot->>'token' AND r.registry_code_hash=p->>'registryCodeHash' AND r.token_code_hash=p->>'tokenCodeHash')
 OR EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.wallet_receipt_hint h WHERE h.order_id=o.id AND (o.state='reserved' OR h.kind<>'registered'))
 OR EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.events e WHERE e.order_id=o.id AND e.kind NOT IN('reserved','registered')) THEN RETURN 'unsafe_expiry';END IF;
 SELECT * INTO b FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;
 SELECT * INTO m FROM siduo_mixed_credit_candidate_v4.wallet_manifest WHERE order_id=oid;
 IF o.state='reserved' THEN
  IF m.order_id IS NOT NULL OR EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.quote_attempt_v4 WHERE order_id=oid) OR p->>'kind' IS DISTINCT FROM 'unfrozen_expired_unpaid' OR p->>'status' IS DISTINCT FROM 'Unregistered'
  OR p->>'vault' IS DISTINCT FROM '0x'||repeat('0',40) OR p->>'orderKey' IS NULL OR p->>'orderKey'!~'^0x[0-9a-f]{64}$' OR (b.order_id IS NOT NULL AND p->>'orderKey' IS DISTINCT FROM b.order_key) THEN RETURN 'unsafe_expiry';END IF;
 ELSE
  IF b.order_id IS NULL OR m.order_id IS NULL OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='registered')
  OR NOT(p @> jsonb_build_object('kind','registered_expired_unpaid','status','Unpaid','orderKey',b.order_key,'snapshotHash',b.snapshot_hash,'vault',m.vault,'manifestDigest',m.manifest_digest,'vaultCodeHash',m.manifest->>'vaultCodeHash','termsVerified',true)) THEN RETURN 'unsafe_expiry';END IF;
 END IF;
 SELECT available INTO av FROM siduo_mall_orders.inventory WHERE listing_id=o.listing_id FOR UPDATE;IF NOT FOUND THEN RETURN 'stock_missing';END IF;
 INSERT INTO siduo_multi_asset_invoice_closed.stock_mutation VALUES(o.listing_id,txid_current(),av,av+o.units);
 UPDATE siduo_mall_orders.inventory SET available=available+o.units WHERE listing_id=o.listing_id AND available=av;
 IF NOT FOUND THEN RAISE EXCEPTION 'MIXED_STOCK_CHANGED';END IF;
 DELETE FROM siduo_multi_asset_invoice_closed.stock_mutation WHERE listing_id=o.listing_id;
 INSERT INTO siduo_mixed_credit_candidate_v4.events(order_id,kind,evidence_digest,evidence) VALUES(oid,'expired_unpaid',p->>'evidenceDigest',p);
 UPDATE siduo_mixed_credit_candidate_v4.orders SET state='expired',stock_released=true WHERE id=oid;
 RETURN 'recorded_candidate';
EXCEPTION WHEN unique_violation OR check_violation OR invalid_text_representation OR numeric_value_out_of_range THEN RETURN 'conflict';END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.observer_expiry_worklist_v4(),siduo_mixed_credit_candidate_v4.observer_expire_unpaid_v4(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.observer_expiry_worklist_v4(),siduo_mixed_credit_candidate_v4.observer_expire_unpaid_v4(uuid,jsonb) TO siduo_mall_chain_observer_v3;
