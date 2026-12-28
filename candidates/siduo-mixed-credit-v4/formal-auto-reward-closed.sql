-- Formal hard-closed installation: new isolated schema only. Existing functions, tables, grants and payment gates untouched.
-- CLOSED DESIGN ONLY, NOT A MIGRATION TO APPLY. No execution grants to live roles.
-- Uses exact NUMERIC raw token amounts; production enablement must remain separate.
-- Future migration must verify existing column/types and run isolated Postgres tests.
CREATE SCHEMA siduo_mixed_credit_candidate_v4;
REVOKE ALL ON SCHEMA siduo_mixed_credit_candidate_v4 FROM PUBLIC, anon, authenticated;
CREATE TABLE siduo_mixed_credit_candidate_v4.gate(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false CHECK(NOT enabled), -- hard-closed candidate, not a runtime switch
 revision bigint NOT NULL CHECK(revision>0)
);
INSERT INTO siduo_mixed_credit_candidate_v4.gate(singleton,enabled,revision) VALUES(true,false,1);
CREATE TABLE siduo_mixed_credit_candidate_v4.orders(
 id uuid PRIMARY KEY,
 buyer_id uuid NOT NULL, seller_id uuid NOT NULL,
 buyer_wallet text NOT NULL CHECK(buyer_wallet ~ '^0x[0-9a-f]{40}$'),
 seller_wallet text NOT NULL CHECK(seller_wallet ~ '^0x[0-9a-f]{40}$' AND seller_wallet<>buyer_wallet),
 request_id uuid NOT NULL, listing_id uuid NOT NULL,
 base_snapshot jsonb NOT NULL CHECK(jsonb_typeof(base_snapshot)='object'),
 seller_consent_revision bigint NOT NULL CHECK(seller_consent_revision>0),
 reward_reserve_revision bigint NOT NULL CHECK(reward_reserve_revision>0),
 credit_policy_revision bigint NOT NULL CHECK(credit_policy_revision>0),
 units integer NOT NULL CHECK(units BETWEEN 1 AND 100),
 unit_raw numeric(39,0) NOT NULL CHECK(unit_raw>0),
 gross_raw numeric(39,0) NOT NULL CHECK(gross_raw=unit_raw*units AND gross_raw<340282366920938463463374607431768211456),
 credit_raw numeric(39,0) NOT NULL CHECK(credit_raw>0 AND credit_raw<gross_raw),
 wallet_raw numeric(39,0) NOT NULL CHECK(wallet_raw=gross_raw-credit_raw),
 fee_bps integer NOT NULL CHECK(fee_bps BETWEEN 0 AND 9999),
 fee_raw numeric(39,0) NOT NULL CHECK(fee_raw=div(gross_raw*fee_bps,10000)),
 wallet_fee_raw numeric(39,0) NOT NULL CHECK(wallet_fee_raw=div(wallet_raw*fee_bps,10000)),
 credit_fee_raw numeric(39,0) NOT NULL CHECK(credit_fee_raw=fee_raw-wallet_fee_raw AND credit_fee_raw BETWEEN 0 AND credit_raw),
 wallet_net_raw numeric(39,0) NOT NULL CHECK(wallet_net_raw=wallet_raw-wallet_fee_raw AND wallet_net_raw>0),
 credit_net_raw numeric(39,0) NOT NULL CHECK(credit_net_raw=credit_raw-credit_fee_raw),
 seller_net_raw numeric(39,0) NOT NULL CHECK(seller_net_raw=gross_raw-fee_raw AND seller_net_raw=wallet_net_raw+credit_net_raw),
 pay_until bigint NOT NULL CHECK(pay_until>0), deliver_until bigint NOT NULL CHECK(deliver_until>pay_until),
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN('reserved','awaiting_payment','paid','delivered','received','reviewed','credit_due','settled','refund_requested','refund_reviewed','refunded','cancelled','expired')),
 stock_released boolean NOT NULL DEFAULT false,
 CHECK(stock_released=(state IN('cancelled','expired'))),
 CHECK(buyer_id<>seller_id), UNIQUE(buyer_id,request_id)
);
CREATE TABLE siduo_mixed_credit_candidate_v4.permit_binding(
 order_id uuid PRIMARY KEY REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 order_key text NOT NULL UNIQUE CHECK(order_key ~ '^0x[0-9a-f]{64}$'),
 snapshot_hash text NOT NULL UNIQUE CHECK(snapshot_hash ~ '^0x[0-9a-f]{64}$'),
 full_snapshot_hash text NOT NULL CHECK(full_snapshot_hash ~ '^0x[0-9a-f]{64}$' AND full_snapshot_hash<>snapshot_hash),
 commitment text NOT NULL CHECK(commitment ~ '^0x[0-9a-f]{64}$'),
 permit_digest text NOT NULL UNIQUE CHECK(permit_digest ~ '^0x[0-9a-f]{64}$')
);
CREATE TABLE siduo_mixed_credit_candidate_v4.events(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 kind text NOT NULL CHECK(kind IN('reserved','registered','wallet_paid','expired_unpaid','cancelled','delivered','received','reviewed','wallet_settled','credit_paid','refund_requested','refund_reviewed','wallet_refunded')),
 evidence_digest text CHECK(evidence_digest ~ '^0x[0-9a-f]{64}$'),
 tx_hash text UNIQUE CHECK(tx_hash ~ '^0x[0-9a-f]{64}$'),
 -- An expired unpaid state proof is NOT an on-chain cancellation receipt.
 CHECK(kind<>'expired_unpaid' OR(tx_hash IS NULL AND evidence_digest IS NOT NULL)),
 UNIQUE(order_id,kind)
);
CREATE TABLE siduo_mixed_credit_candidate_v4.subsidy(
 order_id uuid PRIMARY KEY REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 job_id text NOT NULL UNIQUE CHECK(job_id ~ '^0x[0-9a-f]{64}$'),
 recipient text NOT NULL CHECK(recipient ~ '^0x[0-9a-f]{40}$'),
 amount_raw numeric(39,0) NOT NULL CHECK(amount_raw>0),
 reserve_revision bigint NOT NULL CHECK(reserve_revision>0),
 state text NOT NULL CHECK(state IN('reviewed','queued','paid','blocked')),
 tx_hash text UNIQUE CHECK(tx_hash ~ '^0x[0-9a-f]{64}$'),
 CHECK((state='paid')=(tx_hash IS NOT NULL))
);
ALTER TABLE siduo_mixed_credit_candidate_v4.gate ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_mixed_credit_candidate_v4.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_mixed_credit_candidate_v4.permit_binding ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_mixed_credit_candidate_v4.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_mixed_credit_candidate_v4.subsidy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA siduo_mixed_credit_candidate_v4 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA siduo_mixed_credit_candidate_v4 FROM PUBLIC, anon, authenticated;
-- No reserve/settle function or caller role exposed. An installed design is not a usable feature.
-- Required production integration:
-- (1) derive the full original quote server-side under existing stock/catalog locks; compare exact revisions.
-- (2) acquire the same request advisory lock as ordinary V3; cross-path request checks in both callers.
-- (3) serialize all credit operations on siduo_reward_credits.policy, then mall control, then shared
--     currency/listing/member/inventory locks; account for ordinary, full-credit and mixed stock holds.
-- (4) in the same transaction, reserve once against available credit and independent reward funding;
--     debit shared stock once and insert exactly one mixed order + reserved event. No public raw DML.
-- (5) adapt FULL-credit reserve/read balance to sum both ledgers under the same lock and reserve ceiling.
-- (6) before event insert, claim actual tx against siduo_receipt_registry_draft.claim_verified with
--     original mixed order id/domain/purpose; proof-only expiry is distinct, never falsify tx hash.
-- (7) credit subsidy uses exact versioned job ID, seller, net credit amount and independent reserve
--     revision after original wallet settled; actual confirmation is dual finalized receipt.
-- Any state transition must use narrow server adapters; no direct state update from web clients.
-- Candidate only. Depends on closed-schema.sql and existing SIDUO private schemas.
-- Gate's CHECK(NOT enabled) makes this function permanently closed until a separately approved migration.
CREATE TABLE siduo_mixed_credit_candidate_v4.seller_consent(
 listing_id uuid PRIMARY KEY,seller_id uuid NOT NULL,
 enabled boolean NOT NULL DEFAULT false,revision bigint NOT NULL CHECK(revision>0)
);
ALTER TABLE siduo_mixed_credit_candidate_v4.seller_consent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.seller_consent FROM PUBLIC,anon,authenticated;
-- CLOSED OPTION: direct payout from separately designated SO reward wallet.
-- No contract deployment, no signing key, no role grants, no real fund state.
CREATE TABLE siduo_mixed_credit_candidate_v4.direct_wallet_policy(
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false CHECK(NOT enabled),
 revision bigint NOT NULL CHECK(revision>0),
 chain_id integer NOT NULL CHECK(chain_id=56),
 wallet text NOT NULL CHECK(wallet ~ '^0x[0-9a-f]{40}$'),
 token text NOT NULL CHECK(token ~ '^0x[0-9a-f]{40}$' AND token<>wallet),
 token_code_hash text NOT NULL CHECK(token_code_hash ~ '^0x[0-9a-f]{64}$'),
 reviewer text NOT NULL CHECK(reviewer ~ '^0x[0-9a-f]{40}$' AND reviewer NOT IN(wallet,token)),
 per_order_raw numeric(39,0) NOT NULL CHECK(per_order_raw>0),
 per_day_raw numeric(39,0) NOT NULL CHECK(per_day_raw>=per_order_raw),
 reserve_cap_raw numeric(39,0) NOT NULL CHECK(reserve_cap_raw>=per_order_raw)
);
-- No seed inserted. Policy must pin the real separate reward wallet and caps only after owner approval.
CREATE TABLE siduo_mixed_credit_candidate_v4.direct_wallet_balance_proof(
 revision bigint PRIMARY KEY,
 wallet text NOT NULL CHECK(wallet ~ '^0x[0-9a-f]{40}$'),
 token text NOT NULL CHECK(token ~ '^0x[0-9a-f]{40}$'),
 token_code_hash text NOT NULL CHECK(token_code_hash ~ '^0x[0-9a-f]{64}$'),
 balance_raw numeric(78,0) NOT NULL CHECK(balance_raw>=0),
 gas_raw numeric(78,0) NOT NULL CHECK(gas_raw>=0),
 block_number numeric(78,0) NOT NULL CHECK(block_number>0),
 block_hash text NOT NULL CHECK(block_hash ~ '^0x[0-9a-f]{64}$'),
 block_timestamp bigint NOT NULL CHECK(block_timestamp>0),
 provider_a text NOT NULL,provider_b text NOT NULL CHECK(provider_a<>provider_b),
 proof_digest text NOT NULL UNIQUE CHECK(proof_digest ~ '^0x[0-9a-f]{64}$')
);
CREATE TABLE siduo_mixed_credit_candidate_v4.direct_wallet_intent(
 order_id uuid PRIMARY KEY REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 job_id text NOT NULL UNIQUE CHECK(job_id ~ '^0x[0-9a-f]{64}$'),
 snapshot_hash text NOT NULL CHECK(snapshot_hash ~ '^0x[0-9a-f]{64}$'),
 wallet_settlement_proof text NOT NULL CHECK(wallet_settlement_proof ~ '^0x[0-9a-f]{64}$'),
 payer text NOT NULL CHECK(payer ~ '^0x[0-9a-f]{40}$'),
 token text NOT NULL CHECK(token ~ '^0x[0-9a-f]{40}$'),
 recipient text NOT NULL CHECK(recipient ~ '^0x[0-9a-f]{40}$' AND recipient NOT IN(payer,token)),
 reviewer text NOT NULL CHECK(reviewer ~ '^0x[0-9a-f]{40}$' AND reviewer NOT IN(payer,recipient,token)),
 revision bigint NOT NULL CHECK(revision>0),
 amount_raw numeric(39,0) NOT NULL CHECK(amount_raw>0),
 nonce numeric(20,0) NOT NULL CHECK(nonce>=0),
 calldata_hash text NOT NULL CHECK(calldata_hash ~ '^0x[0-9a-f]{64}$'),
 state text NOT NULL CHECK(state IN('approved','signed','broadcast_unknown','verified','manual_reconciliation')),
 approved_at timestamptz NOT NULL,
 tx_hash text UNIQUE CHECK(tx_hash ~ '^0x[0-9a-f]{64}$'),
 block_hash text CHECK(block_hash ~ '^0x[0-9a-f]{64}$'),
 UNIQUE(payer,nonce),
 CHECK((state IN('signed','broadcast_unknown','verified')) IS NOT TRUE OR tx_hash IS NOT NULL),
 CHECK(state<>'verified' OR (tx_hash IS NOT NULL AND block_hash IS NOT NULL))
);
ALTER TABLE siduo_mixed_credit_candidate_v4.direct_wallet_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_mixed_credit_candidate_v4.direct_wallet_balance_proof ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_mixed_credit_candidate_v4.direct_wallet_intent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.direct_wallet_policy,siduo_mixed_credit_candidate_v4.direct_wallet_balance_proof,siduo_mixed_credit_candidate_v4.direct_wallet_intent FROM PUBLIC,anon,authenticated;
-- The no-contract direct wallet alternative must not enable the old batch_vault, nor reuse recharge reserves.
-- The direct reserve adapter (future) checks fresh dual-finalized source balance and gas evidence,
-- policy revision, distinct verified reward wallet, full/mixed consumption available, and all
-- outstanding direct credit liabilities (including already-signed-but-unconfirmed intents)
-- against the confirmed wallet balance. Settled credit is not subtracted twice from current balance.
-- Each admin approval creates ONE exact order/recipient/amount/nonce intent. No replacement at
-- a different nonce on unknown outcome. Persist exact tx hash before any automated broadcast.
-- Only identical signed transaction may be retried; actual dual-finalized transfer receipt then
-- claims global hash under reward/distribution and changes order to settled once.
-- If wallet balance falls short, freeze new discounts and show outstanding seller subsidy separately.
-- Direct wallet has no on-chain budget enforcement: keep wallet balance small, owner keeps custody
-- or isolated signer only after separate explicit approval. No seeds/private keys in UI/chat/repository.
-- CLOSED ONLY: Direct dedicated reward wallet alternative. Do not deploy or activate.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.reserve_mixed_direct(
 a text, li uuid, req uuid, qty integer, credit_text text, expected jsonb,
 expiry bigint, delivery_expiry bigint, consent_revision bigint, reserve_revision bigint, policy_revision bigint
) RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE oid uuid; old siduo_mixed_credit_candidate_v4.orders%ROWTYPE; s jsonb;
 b public.registrations%ROWTYPE; seller public.registrations%ROWTYPE;
 v siduo_mixed_credit_candidate_v4.direct_wallet_policy%ROWTYPE; balance siduo_mixed_credit_candidate_v4.direct_wallet_balance_proof%ROWTYPE;
 full_gross numeric; cr numeric; wallet numeric; rate integer; fee numeric; wallet_fee numeric; credit_fee numeric;
 earned numeric; used_old numeric; used_new numeric; funded numeric; old_commit numeric; new_commit numeric; av int;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled AND revision=policy_revision FOR SHARE; IF NOT FOUND THEN RETURN jsonb_build_object('status','closed'); END IF;
 IF expiry IS NULL OR delivery_expiry IS NULL OR a IS NULL OR a!~'^0x[0-9a-f]{40}$' OR li IS NULL OR req IS NULL OR qty IS NULL OR qty NOT BETWEEN 1 AND 100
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
 -- Direct payout and the old vault-based payout cannot be active at the same time.
 IF EXISTS(SELECT 1 FROM siduo_reward_credits.spend_policy WHERE singleton AND enabled)
 OR EXISTS(SELECT 1 FROM siduo_reward_credits.batch_vault WHERE enabled)
 OR EXISTS(SELECT 1 FROM siduo_reward_credits.merchant_vault WHERE enabled) THEN RETURN jsonb_build_object('status','old_vault_path_open');END IF;
 SELECT * INTO v FROM siduo_mixed_credit_candidate_v4.direct_wallet_policy WHERE singleton AND enabled AND revision=reserve_revision FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','direct_wallet_closed');END IF;
 IF NOT EXISTS(SELECT 1 FROM siduo_funding_draft.source_owner x WHERE x.kind='reward' AND x.wallet=v.wallet)
 OR NOT EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.release_routes r WHERE r.asset='SO' AND r.token=v.token)
 OR EXISTS(SELECT 1 FROM siduo_funding_draft.source_owner x WHERE x.kind<>'reward' AND x.wallet=v.wallet)
 OR v.wallet IN(a,v.reviewer,v.token) THEN RETURN jsonb_build_object('status','wallet_identity');END IF;
 SELECT * INTO balance FROM siduo_mixed_credit_candidate_v4.direct_wallet_balance_proof bp WHERE bp.revision=v.revision AND bp.wallet=v.wallet AND bp.token=v.token AND bp.token_code_hash=v.token_code_hash FOR SHARE;
 IF NOT FOUND OR balance.gas_raw<=0 OR balance.block_timestamp>extract(epoch from clock_timestamp()) OR extract(epoch from clock_timestamp())-balance.block_timestamp>120 THEN RETURN jsonb_build_object('status','wallet_balance_pending');END IF;
 IF cr>v.per_order_raw THEN RETURN jsonb_build_object('status','per_order_cap');END IF;
 SELECT coalesce(sum(amount_raw),0) INTO earned FROM siduo_reward_credits.grants WHERE beneficiary=b.id;
 SELECT coalesce(sum(c.amount_raw),0) INTO used_old FROM siduo_reward_credits.consumption c WHERE beneficiary=b.id AND NOT EXISTS(SELECT 1 FROM siduo_reward_credits.consumption_event e WHERE e.order_id=c.order_id AND e.kind IN('release','refund'));
 SELECT coalesce(sum(credit_raw),0) INTO used_new FROM siduo_mixed_credit_candidate_v4.orders WHERE buyer_id=b.id AND state NOT IN('cancelled','expired','refunded');
 IF earned-used_old-used_new<cr THEN RETURN jsonb_build_object('status','insufficient_credit');END IF;
 -- Current wallet balance already excludes FINAL paid subsidies; count only outstanding liabilities.
 -- All open older credit orders remain separately backed by the old independent path; block migration if any exist.
 IF EXISTS(SELECT 1 FROM siduo_reward_credits.credit_orders WHERE state NOT IN('cancelled','refunded','settled')) THEN RETURN jsonb_build_object('status','old_credit_order_pending');END IF;
 SELECT coalesce(sum(credit_raw),0) INTO new_commit FROM siduo_mixed_credit_candidate_v4.orders WHERE state NOT IN('cancelled','expired','refunded','settled');
 IF new_commit+cr>least(balance.balance_raw,v.reserve_cap_raw) THEN RETURN jsonb_build_object('status','reserve_unavailable');END IF;
 -- Existing canonical stock/catalog locks: entire original product price and role identity remain intact.
 PERFORM 1 FROM siduo_currency_draft.mall_policy WHERE singleton FOR SHARE;
 PERFORM 1 FROM siduo_mall_orders.global_terms WHERE singleton FOR SHARE;
 PERFORM 1 FROM siduo_shop_private.listing_policy WHERE singleton FOR SHARE;
 PERFORM 1 FROM siduo_shop_private.member_listings WHERE id=li FOR SHARE;
 PERFORM pg_advisory_xact_lock(hashtextextended('currency-listing:'||li::text,0));
 PERFORM 1 FROM siduo_currency_draft.listing_policy WHERE listing_id=li FOR SHARE;
 PERFORM 1 FROM public.registrations WHERE wallet_address=a OR id=(SELECT owner_id FROM siduo_shop_private.member_listings WHERE id=li) ORDER BY id FOR SHARE;
 SELECT * INTO seller FROM public.registrations WHERE id=(SELECT owner_id FROM siduo_shop_private.member_listings WHERE id=li) AND chain_id=56 AND status IN('approved','paid') FOR SHARE;
 IF NOT FOUND OR seller.id=b.id OR seller.wallet_address=v.wallet OR seller.wallet_address=v.reviewer THEN RETURN jsonb_build_object('status','seller');END IF;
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
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.reserve_mixed_direct(text,uuid,uuid,integer,text,jsonb,bigint,bigint,bigint,bigint,bigint) FROM PUBLIC,anon,authenticated;
-- CLOSED CANDIDATE ONLY. No runtime grants.
-- Actual registered/paid/reviewed/settled receipt adapter must independently validate the same
-- BSC registry and compiled vault as ordinary V3, with V4 exact mixed registration permit.
ALTER TABLE siduo_mixed_credit_candidate_v4.events DROP CONSTRAINT events_kind_check;
ALTER TABLE siduo_mixed_credit_candidate_v4.events ADD CHECK(kind IN('reserved','registered','wallet_paid','payment_attested','expired_unpaid','cancelled','delivered','received','reviewed','wallet_settled','credit_paid','refund_requested','refund_attested','refund_reviewed','wallet_refunded'));
ALTER TABLE siduo_mixed_credit_candidate_v4.events ADD COLUMN evidence jsonb;
CREATE TABLE siduo_mixed_credit_candidate_v4.wallet_manifest(
 order_id uuid PRIMARY KEY REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 manifest_digest text NOT NULL UNIQUE CHECK(manifest_digest ~ '^0x[0-9a-f]{64}$'),
 vault text NOT NULL UNIQUE CHECK(vault ~ '^0x[0-9a-f]{40}$'),
 manifest jsonb NOT NULL CHECK(jsonb_typeof(manifest)='object')
);
CREATE TABLE siduo_mixed_credit_candidate_v4.seller_delivery(
 order_id uuid PRIMARY KEY REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 seller text NOT NULL CHECK(seller ~ '^0x[0-9a-f]{40}$'),
 tracking text,
 digest text NOT NULL UNIQUE CHECK(digest ~ '^0x[0-9a-f]{64}$'),
 declared_at timestamptz NOT NULL
);
CREATE TABLE siduo_mixed_credit_candidate_v4.wallet_receipt_hint(
 order_id uuid NOT NULL REFERENCES siduo_mixed_credit_candidate_v4.orders(id),
 kind text NOT NULL,tx_hash text NOT NULL CHECK(tx_hash ~ '^0x[0-9a-f]{64}$'),
 PRIMARY KEY(order_id,kind,tx_hash)
);
ALTER TABLE siduo_mixed_credit_candidate_v4.wallet_receipt_hint ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.wallet_receipt_hint FROM PUBLIC,anon,authenticated;
ALTER TABLE siduo_mixed_credit_candidate_v4.wallet_manifest ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_mixed_credit_candidate_v4.seller_delivery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.wallet_manifest,siduo_mixed_credit_candidate_v4.seller_delivery FROM PUBLIC,anon,authenticated;

CREATE FUNCTION siduo_mixed_credit_candidate_v4.declare_delivery(a text,oid uuid,tr text) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE; old siduo_mixed_credit_candidate_v4.seller_delivery%ROWTYPE; stamp timestamptz; dg text;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;
 IF NOT FOUND OR a IS NULL OR a IS DISTINCT FROM o.seller_wallet OR o.state NOT IN('paid','delivered') OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='payment_attested') THEN RETURN NULL;END IF;
 IF o.base_snapshot->>'fulfillment'='digital' AND tr IS NOT NULL OR o.base_snapshot->>'fulfillment'='physical' AND (tr IS NULL OR char_length(btrim(tr)) NOT BETWEEN 1 AND 128 OR tr~'[[:cntrl:]]') THEN RETURN NULL;END IF;
 SELECT * INTO old FROM siduo_mixed_credit_candidate_v4.seller_delivery WHERE order_id=oid;
 IF FOUND THEN RETURN CASE WHEN old.tracking IS NOT DISTINCT FROM tr THEN jsonb_build_object('status','existing','digest',old.digest) ELSE NULL END;END IF;
 IF o.state<>'paid' OR clock_timestamp()>to_timestamp(o.deliver_until) THEN RETURN NULL;END IF;
 stamp:=date_trunc('second',clock_timestamp());
 dg:='0x'||encode(sha256(convert_to(jsonb_build_array('SIDUO:MALL:MIXED:DELIVERY:4',oid::text,a,tr,floor(extract(epoch from stamp)))::text,'UTF8')),'hex');
 INSERT INTO siduo_mixed_credit_candidate_v4.seller_delivery VALUES(oid,a,tr,dg,stamp);
 INSERT INTO siduo_mixed_credit_candidate_v4.events(order_id,kind,evidence_digest) VALUES(oid,'delivered',dg);
 UPDATE siduo_mixed_credit_candidate_v4.orders SET state='delivered' WHERE id=oid;
 RETURN jsonb_build_object('status','declared_candidate','digest',dg);
EXCEPTION WHEN unique_violation OR check_violation THEN RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.declare_delivery(text,uuid,text) FROM PUBLIC,anon,authenticated;

-- p is generated solely by the authenticated independent dual-node verifier, never by browser.
-- Canonical proof must bind exact V4 quote order key, mixed snapshot hash, chain, registry and token.
CREATE FUNCTION siduo_mixed_credit_candidate_v4.record_wallet_event(oid uuid,p jsonb,m jsonb DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$
DECLARE o siduo_mixed_credit_candidate_v4.orders%ROWTYPE; f siduo_mixed_credit_candidate_v4.permit_binding%ROWTYPE; w siduo_mixed_credit_candidate_v4.wallet_manifest%ROWTYPE;
 old siduo_mixed_credit_candidate_v4.events%ROWTYPE; pay jsonb; att jsonb; del jsonb; rev jsonb; req jsonb; rf jsonb; arm jsonb;
 kind text; event_kind text; next_state text; purpose text; tx text; digest text; available_now int; released boolean:=false;
BEGIN
 PERFORM 1 FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton AND enabled FOR SHARE;IF NOT FOUND THEN RETURN 'closed';END IF;
 PERFORM 1 FROM siduo_reward_credits.policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM siduo_mall_orders.control WHERE singleton AND NOT enabled FOR UPDATE;IF NOT FOUND THEN RETURN 'closed';END IF;
 SELECT * INTO o FROM siduo_mixed_credit_candidate_v4.orders WHERE id=oid FOR UPDATE;IF NOT FOUND THEN RETURN 'blocked';END IF;
 SELECT * INTO f FROM siduo_mixed_credit_candidate_v4.permit_binding WHERE order_id=oid;IF NOT FOUND THEN RETURN 'binding_pending';END IF;
 kind:=p->>'kind';tx:=p->>'txHash';digest:=p->>'evidenceDigest';
 IF p IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT(p @> jsonb_build_object('chain',56,'dualFinalized',true,'orderId',oid::text,'registry',o.base_snapshot->>'registry','token',o.base_snapshot->>'token','asset','SO','orderKey',f.order_key,'snapshotHash',f.snapshot_hash))
 OR digest IS NULL OR digest!~'^0x[0-9a-f]{64}$' OR p->>'blockHash' IS NULL OR p->>'blockHash'!~'^0x[0-9a-f]{64}$'
 OR p->>'timestamp' IS NULL OR p->>'timestamp'!~'^[1-9][0-9]{0,19}$' OR (p->>'timestamp')::numeric>extract(epoch from clock_timestamp()) THEN RETURN 'invalid';END IF;
 IF kind<>'expired_unpaid' AND (tx IS NULL OR tx!~'^0x[0-9a-f]{64}$' OR tx='0x'||repeat('0',64)) THEN RETURN 'invalid';END IF;
 event_kind:=CASE kind WHEN 'order_payment' THEN 'wallet_paid' WHEN 'delivery_accepted' THEN 'received' WHEN 'delivery_reviewed' THEN 'reviewed' WHEN 'settled' THEN 'wallet_settled' WHEN 'refunded' THEN 'wallet_refunded' ELSE kind END;
 SELECT * INTO old FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind=event_kind;
 IF FOUND THEN RETURN CASE WHEN old.evidence=p AND old.evidence_digest=digest AND old.tx_hash IS NOT DISTINCT FROM tx THEN 'existing' ELSE 'conflict' END;END IF;
 SELECT * INTO w FROM siduo_mixed_credit_candidate_v4.wallet_manifest WHERE order_id=oid;
 IF tx IS NOT NULL AND NOT siduo_multi_asset_invoice_closed.global_hash_free(tx) THEN RETURN 'claim_conflict';END IF;
 IF kind='registered' THEN
  IF o.state<>'reserved' OR w.order_id IS NOT NULL OR m IS NULL OR jsonb_typeof(m) IS DISTINCT FROM 'object'
  OR NOT(m @> jsonb_build_object('orderId',oid::text,'chain',56,'asset','SO','registry',o.base_snapshot->>'registry','token',o.base_snapshot->>'token','buyer',o.buyer_wallet,'seller',o.seller_wallet,'grossRaw',o.wallet_raw::text,'feeRaw',o.wallet_fee_raw::text,'feeBps',o.fee_bps::text,'payUntil',o.pay_until::text,'deliverUntil',o.deliver_until::text,'orderKey',f.order_key,'snapshotHash',f.snapshot_hash))
  OR m->>'digest' IS NULL OR m->>'digest'!~'^0x[0-9a-f]{64}$' OR m->>'vault' IS NULL OR m->>'vault'!~'^0x[0-9a-f]{40}$' OR p->>'vault' IS DISTINCT FROM m->>'vault' OR p->>'manifest' IS DISTINCT FROM m->>'digest' THEN RETURN 'invalid_registration';END IF;
  INSERT INTO siduo_mixed_credit_candidate_v4.wallet_manifest VALUES(oid,m->>'digest',m->>'vault',m);next_state:='awaiting_payment';
 ELSIF kind='expired_unpaid' THEN
  IF o.state NOT IN('reserved','awaiting_payment') OR EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.wallet_receipt_hint hint WHERE hint.order_id=oid AND hint.kind<>'registered') OR tx IS NOT NULL OR (p->>'timestamp')::numeric<=o.pay_until OR p->>'status' IS DISTINCT FROM 'Unpaid' OR p->>'vaultBalanceRaw' IS DISTINCT FROM '0' OR p->>'paymentProof' IS DISTINCT FROM '0x'||repeat('0',64)
  OR (w.order_id IS NOT NULL AND (p->>'vault' IS DISTINCT FROM w.vault OR p->>'manifest' IS DISTINCT FROM w.manifest_digest)) OR (w.order_id IS NULL AND p->>'vault' IS DISTINCT FROM '0x'||repeat('0',40)) THEN RETURN 'unsafe_expiry';END IF;
  next_state:='expired';released:=true;
 ELSE
  IF w.order_id IS NULL OR p->>'vault' IS DISTINCT FROM w.vault OR p->>'manifest' IS DISTINCT FROM w.manifest_digest THEN RETURN 'manifest_pending';END IF;
  SELECT evidence INTO pay FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='wallet_paid';
  SELECT evidence INTO att FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='payment_attested';
  SELECT evidence INTO del FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='received';
  SELECT evidence INTO rev FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='reviewed';
  SELECT evidence INTO req FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='refund_requested';
  SELECT evidence INTO rf FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='refund_attested';
  SELECT evidence INTO arm FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND events.kind='refund_reviewed';
  CASE kind
  WHEN 'order_payment' THEN
   IF o.state<>'awaiting_payment' OR p->>'amountRaw' IS DISTINCT FROM o.wallet_raw::text OR (p->>'timestamp')::numeric>=o.pay_until OR p->>'paymentProof' IS NULL OR p->>'paymentProof'!~'^0x[0-9a-f]{64}$' THEN RETURN 'invalid_payment';END IF;
   next_state:='paid';purpose:='deposit';
  WHEN 'payment_attested' THEN
   IF o.state<>'paid' OR pay IS NULL OR p->>'paymentProof' IS DISTINCT FROM pay->>'paymentProof' OR p->>'paymentClaim' IS DISTINCT FROM pay->>'claim' THEN RETURN 'invalid_attestation';END IF;next_state:='paid';
  WHEN 'delivery_accepted' THEN
   IF o.state<>'delivered' OR pay IS NULL OR att IS NULL OR req IS NOT NULL OR p->>'paymentClaim' IS DISTINCT FROM pay->>'claim' OR p->>'attestationClaim' IS DISTINCT FROM att->>'claim' OR (p->>'timestamp')::numeric>o.deliver_until OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.seller_delivery d WHERE d.order_id=oid AND d.digest=p->>'deliveryDigest') THEN RETURN 'invalid_delivery';END IF;next_state:='received';
  WHEN 'delivery_reviewed' THEN
   IF o.state<>'received' OR del IS NULL OR pay IS NULL OR req IS NOT NULL OR p->>'paymentClaim' IS DISTINCT FROM pay->>'claim' OR p->>'deliveryClaim' IS DISTINCT FROM del->>'claim' OR p->>'reviewDigest' IS NULL THEN RETURN 'invalid_review';END IF;next_state:='reviewed';
  WHEN 'settled' THEN
   IF o.state<>'reviewed' OR rev IS NULL OR rf IS NOT NULL OR p->>'reviewClaim' IS DISTINCT FROM rev->>'claim' OR p->>'sellerRaw' IS DISTINCT FROM o.wallet_net_raw::text OR p->>'feeRaw' IS DISTINCT FROM o.wallet_fee_raw::text THEN RETURN 'invalid_settlement';END IF;
   next_state:=CASE WHEN o.credit_net_raw>0 THEN 'credit_due' ELSE 'settled' END;purpose:='settlement';
  WHEN 'cancelled' THEN
   IF o.state<>'awaiting_payment' OR pay IS NOT NULL THEN RETURN 'invalid_cancel';END IF;next_state:='cancelled';released:=true;
  WHEN 'refund_requested' THEN
   IF o.state NOT IN('paid','delivered') OR pay IS NULL OR del IS NOT NULL OR rev IS NOT NULL OR p->>'paymentClaim' IS DISTINCT FROM pay->>'claim' THEN RETURN 'invalid_refund';END IF;next_state:='refund_requested';
  WHEN 'refund_attested' THEN
   IF pay IS NULL OR del IS NOT NULL OR rev IS NOT NULL OR p->>'paymentClaim' IS DISTINCT FROM pay->>'claim' OR p->>'refundDigest' IS NULL OR ((p->>'timestamp')::numeric<=o.deliver_until AND (req IS NULL OR p->>'requestClaim' IS DISTINCT FROM req->>'claim')) OR o.state NOT IN('paid','delivered','refund_requested') THEN RETURN 'invalid_refund_attest';END IF;next_state:='refund_requested';
  WHEN 'refund_reviewed' THEN
   IF o.state<>'refund_requested' OR rf IS NULL OR del IS NOT NULL OR rev IS NOT NULL OR p->>'attestationClaim' IS DISTINCT FROM rf->>'claim' OR p->>'refundDigest' IS DISTINCT FROM rf->>'refundDigest' THEN RETURN 'invalid_refund_review';END IF;next_state:='refund_reviewed';
  WHEN 'refunded' THEN
   IF o.state<>'refund_reviewed' OR arm IS NULL OR del IS NOT NULL OR rev IS NOT NULL OR p->>'refundReviewClaim' IS DISTINCT FROM arm->>'claim' OR p->>'amountRaw' IS DISTINCT FROM o.wallet_raw::text THEN RETURN 'invalid_refunded';END IF;next_state:='refunded';purpose:='refund';
  ELSE RETURN 'invalid_kind';
  END CASE;
 END IF;
 IF purpose IS NOT NULL AND siduo_receipt_registry_draft.claim_verified(tx,56,'mall',purpose,oid,p->>'blockHash',digest) IS DISTINCT FROM 'recorded_draft_only' THEN RETURN 'claim_conflict';END IF;
 IF released THEN
  IF o.stock_released THEN RETURN 'stock_already_released';END IF;
  SELECT available INTO available_now FROM siduo_mall_orders.inventory WHERE listing_id=o.listing_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'MIXED_STOCK_MISSING';END IF;
  INSERT INTO siduo_multi_asset_invoice_closed.stock_mutation VALUES(o.listing_id,txid_current(),available_now,available_now+o.units);
  UPDATE siduo_mall_orders.inventory SET available=available+o.units WHERE listing_id=o.listing_id AND available=available_now;
  IF NOT FOUND THEN RAISE EXCEPTION 'MIXED_STOCK_CHANGED';END IF;
  DELETE FROM siduo_multi_asset_invoice_closed.stock_mutation WHERE listing_id=o.listing_id;
 END IF;
 INSERT INTO siduo_mixed_credit_candidate_v4.events(order_id,kind,evidence_digest,tx_hash,evidence) VALUES(oid,event_kind,digest,tx,p);
 UPDATE siduo_mixed_credit_candidate_v4.orders SET state=next_state,stock_released=released WHERE id=oid;
 RETURN 'recorded_candidate';
EXCEPTION WHEN unique_violation OR check_violation OR numeric_value_out_of_range OR invalid_text_representation THEN RETURN 'conflict';
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.record_wallet_event(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;

-- The no-permit/unfrozen expiry path still requires an independently versioned absence adapter;
-- and proof digest derivation, scoped transports, receipt-hint write path and live observer integration remain closed.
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
REVOKE ALL ON SCHEMA siduo_mixed_credit_candidate_v4 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA siduo_mixed_credit_candidate_v4 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA siduo_mixed_credit_candidate_v4 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA siduo_mixed_credit_candidate_v4 FROM PUBLIC,anon,authenticated,service_role;
DO $verify$ BEGIN
 IF (SELECT enabled FROM siduo_mixed_credit_candidate_v4.gate) OR EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.direct_wallet_policy) OR EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.orders) OR has_schema_privilege('anon','siduo_mixed_credit_candidate_v4','USAGE') OR has_function_privilege('authenticated','siduo_mixed_credit_candidate_v4.prepare_from_original_review(uuid,text,numeric,text)','EXECUTE') THEN RAISE EXCEPTION 'closed install verification failed'; END IF;
END $verify$;
