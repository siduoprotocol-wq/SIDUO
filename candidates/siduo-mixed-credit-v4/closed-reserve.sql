-- Candidate only. Depends on closed-schema.sql and existing SIDUO private schemas.
-- Gate's CHECK(NOT enabled) makes this function permanently closed until a separately approved migration.
CREATE TABLE siduo_mixed_credit_candidate_v4.seller_consent(
 listing_id uuid PRIMARY KEY,seller_id uuid NOT NULL,
 enabled boolean NOT NULL DEFAULT false,revision bigint NOT NULL CHECK(revision>0)
);
ALTER TABLE siduo_mixed_credit_candidate_v4.seller_consent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.seller_consent FROM PUBLIC,anon,authenticated;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.reserve_mixed(
 a text, li uuid, req uuid, qty integer, credit_text text, expected jsonb,
 expiry bigint, delivery_expiry bigint, consent_revision bigint, reserve_revision bigint, policy_revision bigint
) RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE oid uuid; old siduo_mixed_credit_candidate_v4.orders%ROWTYPE; s jsonb;
 b public.registrations%ROWTYPE; seller public.registrations%ROWTYPE;
 p siduo_reward_credits.spend_policy%ROWTYPE; v siduo_reward_credits.batch_vault%ROWTYPE;
 full_gross numeric; cr numeric; wallet numeric; rate integer; fee numeric; wallet_fee numeric; credit_fee numeric;
 earned numeric; used_old numeric; used_new numeric; funded numeric; old_commit numeric; new_commit numeric; av int;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled AND revision=policy_revision) THEN RETURN jsonb_build_object('status','closed'); END IF;
 IF a IS NULL OR a!~'^0x[0-9a-f]{40}$' OR li IS NULL OR req IS NULL OR qty IS NULL OR qty NOT BETWEEN 1 AND 100
 OR credit_text IS NULL OR credit_text!~'^[1-9][0-9]{0,38}$' OR jsonb_typeof(expected) IS DISTINCT FROM 'object'
 OR expiry<=extract(epoch from clock_timestamp()) OR expiry>extract(epoch from clock_timestamp())+1200 OR delivery_expiry<=expiry OR delivery_expiry>expiry+7*86400 THEN RETURN jsonb_build_object('status','invalid');END IF;
 cr:=credit_text::numeric;
 oid:=substr(encode(sha256(convert_to('SIDUO:MALL:MIXED:REQUEST:4:'||a||':'||req::text,'UTF8')),'hex'),1,32)::uuid;
 -- Match existing ordinary request lock; credit policy serializes old and new credit commitments.
 PERFORM pg_advisory_xact_lock(hashtextextended(a||req::text,0));
 PERFORM 1 FROM siduo_reward_credits.policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM siduo_mall_orders.control WHERE singleton AND NOT enabled FOR UPDATE;IF NOT FOUND THEN RETURN jsonb_build_object('status','closed');END IF;
 SELECT * INTO b FROM public.registrations WHERE wallet_address=a AND chain_id=56 AND status IN('approved','paid') FOR SHARE;IF NOT FOUND THEN RETURN jsonb_build_object('status','forbidden');END IF;
 -- The ordinary reserve_fixture and old full-credit reserve_order need reciprocal mixed-request checks.
 IF EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.stock_hold h WHERE h.buyer=a AND h.request_id=req)
 OR EXISTS(SELECT 1 FROM siduo_reward_credits.credit_orders c WHERE c.buyer=b.id AND c.request_id=req) THEN RETURN jsonb_build_object('status','request_conflict');END IF;
 SELECT * INTO old FROM siduo_mixed_credit_candidate_v4.orders WHERE buyer_id=b.id AND request_id=req FOR UPDATE;
 IF FOUND THEN RETURN CASE WHEN (old.id,old.listing_id,old.units,old.credit_raw,old.base_snapshot,old.pay_until,old.deliver_until,old.seller_consent_revision,old.reward_reserve_revision,old.credit_policy_revision) IS NOT DISTINCT FROM (oid,li,qty,cr,expected,expiry,delivery_expiry,consent_revision,reserve_revision,policy_revision) THEN jsonb_build_object('status','existing','orderId',old.id,'executionAllowed',false) ELSE jsonb_build_object('status','request_conflict') END;END IF;
 SELECT * INTO p FROM siduo_reward_credits.spend_policy WHERE singleton AND enabled FOR UPDATE;IF NOT FOUND THEN RETURN jsonb_build_object('status','credit_closed');END IF;
 SELECT * INTO v FROM siduo_reward_credits.batch_vault WHERE singleton AND enabled AND revision=reserve_revision FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM siduo_reward_credits.merchant_vault WHERE enabled) THEN RETURN jsonb_build_object('status','reserve_closed');END IF;
 -- Existing frozen funding identity, not the recharge SO reserve.
 IF NOT EXISTS(SELECT 1 FROM siduo_funding_draft.source_owner x WHERE x.kind='reward' AND x.wallet=v.owner) THEN RETURN jsonb_build_object('status','reserve_identity');END IF;
 SELECT coalesce(sum(r.amount_raw),0) INTO funded FROM siduo_funding_draft.recharge r JOIN siduo_funding_draft.pool p2 ON p2.kind=r.kind AND p2.revision=r.revision AND p2.destination=r.destination
 JOIN siduo_receipt_registry_draft.claim c ON c.tx_hash=r.tx_hash AND c.chain_id=56 AND c.domain='reward_pool' AND c.purpose='recharge'
 WHERE r.kind='reward' AND r.chain_id=56 AND r.destination=v.vault AND r.token=v.token AND r.payer=v.owner AND r.revision=v.revision;
 IF p.reserve_ceiling_raw IS NULL OR funded<=0 THEN RETURN jsonb_build_object('status','reserve_unavailable');END IF;
 SELECT coalesce(sum(amount_raw),0) INTO earned FROM siduo_reward_credits.grants WHERE beneficiary=b.id;
 SELECT coalesce(sum(c.amount_raw),0) INTO used_old FROM siduo_reward_credits.consumption c WHERE beneficiary=b.id AND NOT EXISTS(SELECT 1 FROM siduo_reward_credits.consumption_event e WHERE e.order_id=c.order_id AND e.kind IN('release','refund'));
 SELECT coalesce(sum(credit_raw),0) INTO used_new FROM siduo_mixed_credit_candidate_v4.orders WHERE buyer_id=b.id AND state NOT IN('cancelled','expired','refunded');
 IF earned-used_old-used_new<cr THEN RETURN jsonb_build_object('status','insufficient_credit');END IF;
 SELECT coalesce(sum(gross_raw),0) INTO old_commit FROM siduo_reward_credits.credit_orders WHERE state NOT IN('cancelled','refunded');
 SELECT coalesce(sum(credit_raw),0) INTO new_commit FROM siduo_mixed_credit_candidate_v4.orders WHERE state NOT IN('cancelled','expired','refunded');
 IF old_commit+new_commit+cr>least(funded,p.reserve_ceiling_raw) THEN RETURN jsonb_build_object('status','reserve_unavailable');END IF;
 -- Existing canonical stock/catalog locks: entire original product price and role identity remain intact.
 PERFORM 1 FROM siduo_currency_draft.mall_policy WHERE singleton FOR SHARE;
 PERFORM 1 FROM siduo_mall_orders.global_terms WHERE singleton FOR SHARE;
 PERFORM 1 FROM siduo_shop_private.listing_policy WHERE singleton FOR SHARE;
 PERFORM 1 FROM siduo_shop_private.member_listings WHERE id=li FOR SHARE;
 PERFORM pg_advisory_xact_lock(hashtextextended('currency-listing:'||li::text,0));
 PERFORM 1 FROM siduo_currency_draft.listing_policy WHERE listing_id=li FOR SHARE;
 PERFORM 1 FROM public.registrations WHERE wallet_address=a OR id=(SELECT owner_id FROM siduo_shop_private.member_listings WHERE id=li) ORDER BY id FOR SHARE;
 SELECT * INTO seller FROM public.registrations WHERE id=(SELECT owner_id FROM siduo_shop_private.member_listings WHERE id=li) AND chain_id=56 AND status IN('approved','paid') FOR SHARE;
 IF NOT FOUND OR seller.id=b.id THEN RETURN jsonb_build_object('status','seller');END IF;
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.seller_consent WHERE listing_id=li AND seller_id=seller.id AND enabled AND revision=consent_revision FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','seller_consent');END IF;
 PERFORM 1 FROM siduo_shop_private.member_stores WHERE owner_id=seller.id FOR SHARE;
 PERFORM 1 FROM siduo_multi_asset_invoice_closed.eligibility WHERE listing_id=li FOR SHARE;
 PERFORM 1 FROM siduo_multi_asset_invoice_closed.release_routes WHERE asset='SO' FOR SHARE;
 SELECT available INTO av FROM siduo_mall_orders.inventory WHERE listing_id=li AND enabled FOR UPDATE;
 IF NOT FOUND OR av<qty THEN RETURN jsonb_build_object('status','stock_changed');END IF;
 s:=siduo_multi_asset_invoice_closed.snapshot(a,li,req,oid,qty,'SO',expiry,delivery_expiry);
 IF s IS NULL OR s IS DISTINCT FROM expected OR s->>'seller' IS DISTINCT FROM seller.wallet_address THEN RETURN jsonb_build_object('status','quote_changed');END IF;
 full_gross:=(s->>'unitRaw')::numeric*qty;rate:=(s->>'feeBps')::int;
 IF cr>=full_gross THEN RETURN jsonb_build_object('status','mixed_only');END IF;
 wallet:=full_gross-cr;fee:=div(full_gross*rate,10000);wallet_fee:=div(wallet*rate,10000);credit_fee:=fee-wallet_fee;
 -- Use existing shared stock-mutation guard. Mixed orders and existing orders share inventory.
 INSERT INTO siduo_multi_asset_invoice_closed.stock_mutation VALUES(li,txid_current(),av,av-qty);
 UPDATE siduo_mall_orders.inventory SET available=available-qty WHERE listing_id=li AND available=av AND enabled AND seller_revision=(s->>'stockRevision')::bigint;
 IF NOT FOUND THEN RAISE EXCEPTION 'MIXED_STOCK_CHANGED';END IF;
 DELETE FROM siduo_multi_asset_invoice_closed.stock_mutation WHERE listing_id=li;
 INSERT INTO siduo_mixed_credit_candidate_v4.orders(id,buyer_id,seller_id,buyer_wallet,seller_wallet,request_id,listing_id,base_snapshot,seller_consent_revision,reward_reserve_revision,credit_policy_revision,units,unit_raw,gross_raw,credit_raw,wallet_raw,fee_bps,fee_raw,wallet_fee_raw,credit_fee_raw,wallet_net_raw,credit_net_raw,seller_net_raw,pay_until,deliver_until)
 VALUES(oid,b.id,seller.id,a,seller.wallet_address,req,li,s,consent_revision,reserve_revision,policy_revision,qty,(s->>'unitRaw')::numeric,full_gross,cr,wallet,rate,fee,wallet_fee,credit_fee,wallet-wallet_fee,cr-credit_fee,full_gross-fee,expiry,delivery_expiry);
 INSERT INTO siduo_mixed_credit_candidate_v4.events(order_id,kind) VALUES(oid,'reserved');
 RETURN jsonb_build_object('status','reserved_candidate','orderId',oid,'executionAllowed',false);
EXCEPTION WHEN unique_violation OR check_violation OR numeric_value_out_of_range OR invalid_text_representation THEN RETURN jsonb_build_object('status','rejected');
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.reserve_mixed(text,uuid,uuid,integer,text,jsonb,bigint,bigint,bigint,bigint,bigint) FROM PUBLIC,anon,authenticated;
-- NOT READY FOR LIVE: reciprocal ordinary/full-credit request checks, mixed stock guard,
-- shared available-credit readback, actual funded reserve liveness, receipt claim/adapters and
-- settlement state SQL still need implementation and integration tests before removing CHECK(NOT enabled).
