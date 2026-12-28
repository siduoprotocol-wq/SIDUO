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
