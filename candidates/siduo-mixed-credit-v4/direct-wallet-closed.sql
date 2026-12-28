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
