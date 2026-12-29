-- CLOSED: only new reward-member functions changed; ordinary V3 untouched.
CREATE OR REPLACE FUNCTION siduo_mixed_credit_candidate_v4.member_preview_v4(a text,li uuid,req uuid,qty integer,cr text,e uuid,rev bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE v siduo_mixed_credit_candidate_v4.allowance_contract_v4%ROWTYPE;cp siduo_mixed_credit_candidate_v4.allowance_capacity_v4%ROWTYPE;g bigint;c bigint;oid uuid;s jsonb;stamp bigint:=floor(extract(epoch from clock_timestamp()));gross numeric;fee numeric;wf numeric;wallet numeric;memberid uuid;earned numeric;used numeric;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled) THEN RETURN jsonb_build_object('status','closed','executionAllowed',false);END IF;
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) OR NOT siduo_multi_asset_invoice_closed.is_intake_v3(e,rev) OR NOT siduo_multi_asset_invoice_closed.scope_order_v3(a,li,req,qty,'SO') OR li IS NULL OR req IS NULL OR qty NOT BETWEEN 1 AND 100 OR cr IS NULL OR cr!~'^[1-9][0-9]{0,38}$' THEN RETURN NULL;END IF;
 SELECT revision INTO g FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled;
 SELECT * INTO v FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton AND enabled;IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO cp FROM siduo_mixed_credit_candidate_v4.allowance_capacity_v4 WHERE singleton AND contract=v.contract AND NOT paused AND block_timestamp BETWEEN extract(epoch from clock_timestamp())-120 AND extract(epoch from clock_timestamp());IF NOT FOUND OR cr::numeric>cp.order_cap_raw OR cr::numeric>cp.spendable_raw THEN RETURN NULL;END IF;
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
 RETURN jsonb_build_object('status','preview_candidate','orderId',oid::text,'base',s,'grossRaw',gross::text,'creditRaw',cr,'walletRaw',wallet::text,'sellerNetRaw',(gross-fee)::text,'feeRaw',fee::text,'walletFeeRaw',wf::text,'creditFeeRaw',(fee-wf)::text,'sellerConsentRevision',c::text,'rewardReserveRevision',cp.revision::text,'creditPolicyRevision',g::text,'executionAllowed',false);
END $f$;
CREATE OR REPLACE FUNCTION siduo_mixed_credit_candidate_v4.member_reserve_v4(a text,li uuid,req uuid,qty integer,cr text,e uuid,rev bigint,s jsonb,consent_rev bigint,reserve_rev bigint,policy_rev bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled) THEN RETURN jsonb_build_object('status','closed','executionAllowed',false);END IF;
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) OR NOT siduo_multi_asset_invoice_closed.is_intake_v3(e,rev) OR NOT siduo_multi_asset_invoice_closed.scope_order_v3(a,li,req,qty,'SO') OR NOT siduo_multi_asset_invoice_closed.scope_snapshot_v3(s) THEN RETURN NULL;END IF;
 RETURN siduo_mixed_credit_candidate_v4.reserve_mixed_allowance(a,li,req,qty,cr,s,(s->>'payUntil')::bigint,(s->>'deliverUntil')::bigint,consent_rev,reserve_rev,policy_rev);
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN NULL;END $f$;

CREATE OR REPLACE FUNCTION siduo_mixed_credit_candidate_v4.reviewer_context_v4(a text,oid uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.allowance_review_context(a,oid)$f$;
CREATE OR REPLACE FUNCTION siduo_mixed_credit_candidate_v4.reviewer_authorize_v4(a text,oid uuid,rd text) RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.authorize_allowance_review(a,oid,rd)$f$;
CREATE OR REPLACE FUNCTION siduo_mixed_credit_candidate_v4.observer_reward_receipt_v4(oid uuid,p jsonb) RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$SELECT siduo_mixed_credit_candidate_v4.confirm_allowance_receipt_v4(oid,p)$f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.reserve_mixed_allowance(text,uuid,uuid,integer,text,jsonb,bigint,bigint,bigint,bigint,bigint),siduo_mixed_credit_candidate_v4.allowance_review_context(text,uuid),siduo_mixed_credit_candidate_v4.authorize_allowance_review(text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
