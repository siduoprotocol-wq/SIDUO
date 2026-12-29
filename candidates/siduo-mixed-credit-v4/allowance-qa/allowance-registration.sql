-- Approved original paused deployment registration only, no policy enabled or approval made.
CREATE TABLE siduo_mixed_credit_candidate_v4.allowance_contract_v4(
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false CHECK(NOT enabled),
 chain_id integer NOT NULL CHECK(chain_id=56),
 source text NOT NULL CHECK(source~'^0x[0-9a-f]{40}$'),
 token text NOT NULL CHECK(token~'^0x[0-9a-f]{40}$'),
 registry text NOT NULL CHECK(registry~'^0x[0-9a-f]{40}$'),
 reviewer text NOT NULL CHECK(reviewer~'^0x[0-9a-f]{40}$'),
 contract text NOT NULL UNIQUE CHECK(contract~'^0x[0-9a-f]{40}$'),
 runtime_code_hash text NOT NULL CHECK(runtime_code_hash~'^0x[0-9a-f]{64}$'),
 token_code_hash text NOT NULL CHECK(token_code_hash~'^0x[0-9a-f]{64}$'),
 registry_code_hash text NOT NULL CHECK(registry_code_hash~'^0x[0-9a-f]{64}$'),
 deployment_tx text NOT NULL UNIQUE CHECK(deployment_tx~'^0x[0-9a-f]{64}$'),
 deployment_block bigint NOT NULL, deployment_block_hash text NOT NULL, state_block bigint NOT NULL,state_block_hash text NOT NULL,
 max_order_raw numeric(39,0) NOT NULL CHECK(max_order_raw>0),
 max_day_raw numeric(39,0) NOT NULL CHECK(max_day_raw>=max_order_raw),
 max_budget_raw numeric(39,0) NOT NULL CHECK(max_budget_raw>=max_day_raw),
 initial_paused boolean NOT NULL CHECK(initial_paused),
 initial_allowance_raw numeric(39,0) NOT NULL CHECK(initial_allowance_raw=0),
 initial_budget_raw numeric(39,0) NOT NULL CHECK(initial_budget_raw=0),
 initial_balance_raw numeric(39,0) NOT NULL CHECK(initial_balance_raw=0),
 fee_raw numeric(39,0) NOT NULL CHECK(fee_raw BETWEEN 0 AND 200000000000000)
);
ALTER TABLE siduo_mixed_credit_candidate_v4.allowance_contract_v4 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_mixed_credit_candidate_v4.allowance_contract_v4 FROM PUBLIC,anon,authenticated,service_role,siduo_mall_member_gateway_v3,siduo_mall_quote_gateway_v3,siduo_mall_chain_observer_v3,siduo_mall_reviewer_gateway_v3;
DO $gate$ BEGIN
 IF (SELECT enabled FROM siduo_mixed_credit_candidate_v4.gate WHERE singleton) IS DISTINCT FROM false OR NOT EXISTS(SELECT 1 FROM siduo_funding_draft.source_owner WHERE kind='reward' AND wallet='0xf46a2d1fc31d72607b1bb8463e2d6ca7da3d7fb0') OR NOT EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.release_routes WHERE asset='SO' AND chain_id=56 AND registry='0x5f39e24f5be26f9f953c5e0828fe040d3663428f' AND token='0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f' AND reviewer='0x6d9b70a001ea401a804d815cdd0aa2eb90775152') THEN RAISE EXCEPTION 'closed route changed';END IF;
END $gate$;
INSERT INTO siduo_mixed_credit_candidate_v4.allowance_contract_v4 VALUES(true,false,56,'0xf46a2d1fc31d72607b1bb8463e2d6ca7da3d7fb0','0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f','0x5f39e24f5be26f9f953c5e0828fe040d3663428f','0x6d9b70a001ea401a804d815cdd0aa2eb90775152','0x0a87efb221d17d10ce9f081be97017683f898c9b','0x0a4045a7a24d22655d0b8ddbc14d005f8537de31f1f7d7138871998ce4fcfcad','0xf12ce2ecc4ab4b3ac120d46feca6529c95c7a6671391e5b3e2e9acafe37cadbf','0x8218cb90ac5263df615b43b714bf0cc612dc810d593c6538372160948ccafef4','0x11a86f73e40614c296f79a87f49682d8a6c0e8f836d74d73d663d4c4f15fea2f',142075748,'0xf58a9ac604608d86a15dd0211e2c66061511a732e812c2130b4939fb324f8693',142075936,'0xff7936b6d1810af397c8419875c7693d522aedf5886887d870a22b97578a0c96',100000000000000000000,500000000000000000000,1000000000000000000000,true,0,0,0,68069250000000);

