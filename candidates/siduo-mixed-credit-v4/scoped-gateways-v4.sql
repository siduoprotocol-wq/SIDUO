-- Formal CLOSED transport candidate. Existing V3 functions and tables are unchanged.
-- Each existing scoped gateway may call only its named entry points. No raw table access.
-- All order mutations additionally require hard-closed mixed gate and existing live mall gate.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.member_gate_v4(a text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
BEGIN
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) THEN RETURN NULL;END IF;
 RETURN jsonb_build_object('status','closed','enabled',false,'executionAllowed',false);
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.member_preview_v4(a text,li uuid,req uuid,qty integer,cr text,e uuid,rev bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE v siduo_mixed_credit_candidate_v4.direct_wallet_policy%ROWTYPE;g bigint;c bigint;oid uuid;s jsonb;stamp bigint:=floor(extract(epoch from clock_timestamp()));gross numeric;fee numeric;wf numeric;wallet numeric;memberid uuid;earned numeric;used numeric;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled) THEN RETURN jsonb_build_object('status','closed','executionAllowed',false);END IF;
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) OR NOT siduo_multi_asset_invoice_closed.is_intake_v3(e,rev) OR NOT siduo_multi_asset_invoice_closed.scope_order_v3(a,li,req,qty,'SO') OR li IS NULL OR req IS NULL OR qty NOT BETWEEN 1 AND 100 OR cr IS NULL OR cr!~'^[1-9][0-9]{0,38}$' THEN RETURN NULL;END IF;
 SELECT revision INTO g FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled;
 SELECT * INTO v FROM siduo_mixed_credit_candidate_v4.direct_wallet_policy WHERE singleton AND enabled;IF NOT FOUND OR cr::numeric>v.per_order_raw THEN RETURN NULL;END IF;
 SELECT revision INTO c FROM siduo_mixed_credit_candidate_v4.seller_consent WHERE listing_id=li AND enabled;IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT id INTO memberid FROM public.registrations WHERE wallet_address=a AND chain_id=56 AND status IN('approved','paid');IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT coalesce(sum(amount_raw),0) INTO earned FROM siduo_reward_credits.grants WHERE beneficiary=memberid;
 SELECT coalesce(sum(x.amount_raw),0) INTO used FROM siduo_reward_credits.consumption x WHERE beneficiary=memberid AND NOT EXISTS(SELECT 1 FROM siduo_reward_credits.consumption_event y WHERE y.order_id=x.order_id AND y.kind IN('release','refund'));
 used:=used+coalesce((SELECT sum(credit_raw) FROM siduo_mixed_credit_candidate_v4.orders WHERE buyer_id=memberid AND state NOT IN('cancelled','expired','refunded')),0);
 IF cr::numeric>earned-used THEN RETURN NULL;END IF;
 oid:=substr(encode(sha256(convert_to('SIDUO:MALL:MIXED:REQUEST:4:'||a||':'||req::text,'UTF8')),'hex'),1,32)::uuid;
 s:=siduo_multi_asset_invoice_closed.snapshot(a,li,req,oid,qty,'SO',stamp+1200,stamp+7*86400);
 IF NOT siduo_multi_asset_invoice_closed.scope_snapshot_v3(s) OR s IS NULL THEN RETURN NULL;END IF;
 gross:=(s->>'unitRaw')::numeric*qty;wallet:=gross-cr::numeric;IF wallet<=0 THEN RETURN NULL;END IF;
 fee:=div(gross*(s->>'feeBps')::numeric,10000);wf:=div(wallet*(s->>'feeBps')::numeric,10000);
 RETURN jsonb_build_object('status','preview_candidate','orderId',oid::text,'base',s,'grossRaw',gross::text,'creditRaw',cr,'walletRaw',wallet::text,'sellerNetRaw',(gross-fee)::text,'feeRaw',fee::text,'walletFeeRaw',wf::text,'creditFeeRaw',(fee-wf)::text,'sellerConsentRevision',c::text,'rewardReserveRevision',v.revision::text,'creditPolicyRevision',g::text,'executionAllowed',false);
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.member_reserve_v4(a text,li uuid,req uuid,qty integer,cr text,e uuid,rev bigint,s jsonb,consent_rev bigint,reserve_rev bigint,policy_rev bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled) THEN RETURN jsonb_build_object('status','closed','executionAllowed',false);END IF;
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) OR NOT siduo_multi_asset_invoice_closed.is_intake_v3(e,rev) OR NOT siduo_multi_asset_invoice_closed.scope_order_v3(a,li,req,qty,'SO') OR NOT siduo_multi_asset_invoice_closed.scope_snapshot_v3(s) THEN RETURN NULL;END IF;
 RETURN siduo_mixed_credit_candidate_v4.reserve_mixed_direct(a,li,req,qty,cr,s,(s->>'payUntil')::bigint,(s->>'deliverUntil')::bigint,consent_rev,reserve_rev,policy_rev);
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN NULL;END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.private_order_context_v4(oid uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE; b siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE; m jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled) THEN RETURN NULL;END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid;IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO b FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;
 SELECT manifest INTO m FROM siduo_mixed_credit_candidate_v4.wallet_manifest WHERE order_id=oid;
 RETURN jsonb_build_object('mode','mixed_v4','orderId',o.id::text,'buyer',o.buyer_wallet,'seller',o.seller_wallet,'requestId',o.request_id::text,'listingId',o.listing_id::text,'units',o.units::text,'baseSnapshot',o.base_snapshot,'sellerConsent',true,'sellerConsentRevision',o.seller_consent_revision::text,'rewardReserveRevision',o.reward_reserve_revision::text,'creditPolicyRevision',o.credit_policy_revision::text,'grossRaw',o.gross_raw::text,'creditRaw',o.credit_raw::text,'walletRaw',o.wallet_raw::text,'feeRaw',o.fee_raw::text,'walletFeeRaw',o.wallet_fee_raw::text,'creditFeeRaw',o.credit_fee_raw::text,'walletNetRaw',o.wallet_net_raw::text,'creditNetRaw',o.credit_net_raw::text,'sellerNetRaw',o.seller_net_raw::text,'state',o.state,'manifest',m,'permit',CASE WHEN b.order_id IS NULL THEN NULL ELSE jsonb_build_object('orderId',oid::text,'orderKey',b.order_key,'snapshotHash',b.snapshot_hash,'fullSnapshotHash',b.full_snapshot_hash,'commitment',b.commitment,'digest',b.permit_digest) END,'executionAllowed',false);
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.member_order_context_v4(a text,oid uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
BEGIN
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid AND a IN(buyer_wallet,seller_wallet)) THEN RETURN NULL;END IF;
 RETURN siduo_mixed_credit_candidate_v4.private_order_context_v4(oid);
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.quote_context_v4(oid uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.private_order_context_v4(oid)$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.quote_freeze_v4(oid uuid,k text,sh text,fsh text,c text,d text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE;b siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 IF k IS NULL OR sh IS NULL OR fsh IS NULL OR c IS NULL OR d IS NULL OR sh=fsh OR k!~'^0x[0-9a-f]{64}$' OR sh!~'^0x[0-9a-f]{64}$' OR fsh!~'^0x[0-9a-f]{64}$' OR c!~'^0x[0-9a-f]{64}$' OR d!~'^0x[0-9a-f]{64}$' THEN RETURN 'invalid';END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;IF NOT FOUND OR o.state<>'reserved' OR o.pay_until<=extract(epoch from clock_timestamp()) THEN RETURN 'blocked';END IF;
 SELECT * INTO b FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;
 IF FOUND THEN RETURN CASE WHEN (b.order_key,b.snapshot_hash,b.full_snapshot_hash,b.commitment,b.permit_digest) IS NOT DISTINCT FROM(k,sh,fsh,c,d) THEN 'existing' ELSE 'conflict' END;END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.permit_binding VALUES(oid,k,sh,fsh,c,d);RETURN 'frozen_candidate';
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN 'conflict';END $f$;
CREATE TABLE siduo_mixed_credit_candidate_v4.quote_attempt_v4(
 order_id uuid PRIMARY KEY REFERENCES siduo_mixed_credit_candidate_v4.permit_binding(order_id),
 attempt_id uuid UNIQUE NOT NULL,
 digest text NOT NULL CHECK(digest~'^0x[0-9a-f]{64}$'),
 signature text CHECK(signature~'^0x[0-9a-f]{130}$'),
 started_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE siduo_mixed_credit_candidate_v4.quote_attempt_v4 ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.quote_begin_v4(oid uuid,pid uuid,d text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE x siduo_mixed_credit_candidate_v4.quote_attempt_v4%ROWTYPE;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.orders o JOIN siduo_mixed_credit_candidate_v4.permit_binding b ON b.order_id=o.id WHERE o.id=oid AND o.state='reserved' AND o.pay_until>extract(epoch from clock_timestamp()) AND b.permit_digest=d FOR UPDATE OF o;
 IF NOT FOUND OR pid IS NULL THEN RETURN 'blocked';END IF;
 SELECT * INTO x FROM siduo_mixed_credit_candidate_v4.quote_attempt_v4 WHERE order_id=oid;
 IF FOUND THEN RETURN CASE WHEN x.attempt_id=pid AND x.digest=d THEN 'existing' ELSE 'prior_attempt_pending' END;END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.quote_attempt_v4(order_id,attempt_id,digest) VALUES(oid,pid,d);RETURN 'started_candidate';
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN 'conflict';END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.quote_commit_v4(oid uuid,pid uuid,d text,sig text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE x siduo_mixed_credit_candidate_v4.quote_attempt_v4%ROWTYPE;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 IF sig IS NULL OR sig!~'^0x[0-9a-f]{130}$' THEN RETURN 'invalid';END IF;
 SELECT * INTO x FROM siduo_mixed_credit_candidate_v4.quote_attempt_v4 WHERE order_id=oid FOR UPDATE;
 IF NOT FOUND OR (x.attempt_id,x.digest) IS DISTINCT FROM(pid,d) THEN RETURN 'blocked';END IF;
 IF x.signature IS NOT NULL THEN RETURN CASE WHEN x.signature=sig THEN 'existing' ELSE 'conflict' END;END IF;
 UPDATE siduo_mixed_credit_candidate_v4.quote_attempt_v4 SET signature=sig WHERE order_id=oid;RETURN 'committed_candidate';
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_context_v4(oid uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE ctx jsonb; sig text;
BEGIN
 ctx:=siduo_mixed_credit_candidate_v4.private_order_context_v4(oid);IF ctx IS NULL THEN RETURN NULL;END IF;
 SELECT signature INTO sig FROM siduo_mixed_credit_candidate_v4.quote_attempt_v4 WHERE order_id=oid;
 RETURN ctx||jsonb_build_object('signature',sig);
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_record_v4(oid uuid,p jsonb,m jsonb DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 IF p->>'kind'='registered' AND NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.quote_attempt_v4 x JOIN siduo_mixed_credit_candidate_v4.permit_binding b ON b.order_id=x.order_id WHERE x.order_id=oid AND x.signature IS NOT NULL AND x.signature=p->>'permitSignature' AND b.commitment=p->>'commitment') THEN RETURN 'permit_pending';END IF;
 RETURN siduo_mixed_credit_candidate_v4.record_wallet_event(oid,p,m);
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.reviewer_context_v4(a text,oid uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.original_review_context(a,oid)$f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.reviewer_authorize_v4(a text,oid uuid,rd text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.authorize_original_review(a,oid,rd)$f$;
-- No signer wallet/key/role created here. Observer can reconcile existing exact original payout only.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.observer_reward_receipt_v4(oid uuid,p jsonb)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.confirm_direct_receipt(oid,p)$f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA siduo_mixed_credit_candidate_v4 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA siduo_mixed_credit_candidate_v4 FROM PUBLIC,anon,authenticated,service_role,siduo_mall_member_gateway_v3,siduo_mall_quote_gateway_v3,siduo_mall_chain_observer_v3,siduo_mall_reviewer_gateway_v3;
GRANT USAGE ON SCHEMA siduo_mixed_credit_candidate_v4 TO siduo_mall_member_gateway_v3,siduo_mall_quote_gateway_v3,siduo_mall_chain_observer_v3,siduo_mall_reviewer_gateway_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.member_gate_v4(text),siduo_mixed_credit_candidate_v4.member_preview_v4(text,uuid,uuid,integer,text,uuid,bigint),siduo_mixed_credit_candidate_v4.member_reserve_v4(text,uuid,uuid,integer,text,uuid,bigint,jsonb,bigint,bigint,bigint),siduo_mixed_credit_candidate_v4.member_order_context_v4(text,uuid) TO siduo_mall_member_gateway_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.quote_context_v4(uuid),siduo_mixed_credit_candidate_v4.quote_freeze_v4(uuid,text,text,text,text,text),siduo_mixed_credit_candidate_v4.quote_begin_v4(uuid,uuid,text),siduo_mixed_credit_candidate_v4.quote_commit_v4(uuid,uuid,text,text) TO siduo_mall_quote_gateway_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.observer_context_v4(uuid),siduo_mixed_credit_candidate_v4.observer_record_v4(uuid,jsonb,jsonb),siduo_mixed_credit_candidate_v4.observer_reward_receipt_v4(uuid,jsonb) TO siduo_mall_chain_observer_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.reviewer_context_v4(text,uuid),siduo_mixed_credit_candidate_v4.reviewer_authorize_v4(text,uuid,text) TO siduo_mall_reviewer_gateway_v3;
