import {readFileSync,writeFileSync} from 'node:fs';
// Generate a wholly isolated PostgreSQL test fixture. NEVER point at production.
// All external schema references are rewritten into private synthetic schemas.
const names={siduo_mixed_credit_candidate_v4:'siduo_qa_auto_review_20261228',siduo_admin_permissions:'siduo_qa_auto_admin_20261228',siduo_reward_credits:'siduo_qa_auto_credit_20261228',siduo_funding_draft:'siduo_qa_auto_funding_20261228',siduo_receipt_registry_draft:'siduo_qa_auto_receipt_20261228',siduo_multi_asset_invoice_closed:'siduo_qa_auto_invoice_20261228',siduo_mall_orders:'siduo_qa_auto_mall_20261228'};
const q=names.siduo_mixed_credit_candidate_v4,adm=names.siduo_admin_permissions,credit=names.siduo_reward_credits,funding=names.siduo_funding_draft,receipt=names.siduo_receipt_registry_draft,inv=names.siduo_multi_asset_invoice_closed;
const h=x=>'0x'+x.repeat(64),addr=x=>'0x'+x.repeat(40),buyer=addr('1'),seller=addr('2'),payer=addr('3'),token=addr('4'),reviewer=addr('5'),oid='11111111-1111-4111-8111-111111111111',bid='22222222-2222-4222-8222-222222222222',sid='33333333-3333-4333-8333-333333333333',rid='44444444-4444-4444-8444-444444444444',li='55555555-5555-4555-8555-555555555555',l1='66666666-6666-4666-8666-666666666666',l2='77777777-7777-4777-8777-777777777777';
const convert=s=>Object.entries(names).reduce((v,[from,to])=>v.replaceAll(from,to),s);
const source=f=>convert(readFileSync(new URL(f,import.meta.url),'utf8'));
let sql=Object.values(names).filter(n=>n!==q).map(n=>`CREATE SCHEMA ${n}; REVOKE ALL ON SCHEMA ${n} FROM PUBLIC,anon,authenticated;`).join('\n');
sql+=`\nCREATE TABLE ${credit}.policy(singleton boolean,enabled boolean); INSERT INTO ${credit}.policy VALUES(true,true);
CREATE TABLE ${funding}.source_owner(kind text,wallet text); INSERT INTO ${funding}.source_owner VALUES('reward','${payer}');
CREATE FUNCTION ${adm}.lock_scope(text,text) RETURNS boolean LANGUAGE sql AS $$SELECT $1='${reviewer}' AND $2='mall'$$;
CREATE TABLE ${receipt}.claim(tx_hash text PRIMARY KEY,chain_id int,domain text,purpose text,business_id uuid,block_hash text,evidence_digest text);
CREATE FUNCTION ${receipt}.claim_verified(h text,c int,d text,p text,b uuid,bh text,e text) RETURNS text LANGUAGE plpgsql AS $$BEGIN INSERT INTO ${receipt}.claim VALUES(h,c,d,p,b,bh,e);RETURN 'recorded_draft_only';EXCEPTION WHEN unique_violation THEN RETURN 'conflict';END$$;
CREATE FUNCTION ${inv}.global_hash_free(h text) RETURNS boolean LANGUAGE sql AS $$SELECT NOT EXISTS(SELECT 1 FROM ${receipt}.claim WHERE tx_hash=h)$$;
`;
sql+=source('closed-schema.sql')+source('direct-wallet-closed.sql')+source('mixed-lifecycle.sql')+source('direct-intent-functions.sql')+source('auto-wallet-lease.sql')+source('original-review-approval.sql');
sql+=`\nDO $test$ BEGIN
 IF (SELECT enabled FROM ${q}.gate) THEN RAISE EXCEPTION 'gate open'; END IF;
 IF ${q}.authorize_original_review('${reviewer}','${oid}','${h('a')}') <> 'closed' THEN RAISE EXCEPTION 'gate bypass';END IF;
 IF has_table_privilege('anon','${q}.direct_wallet_intent','SELECT') OR has_function_privilege('authenticated','${q}.authorize_original_review(text,uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'ACL'; END IF;
 BEGIN UPDATE ${q}.gate SET enabled=true; RAISE EXCEPTION 'gate check absent'; EXCEPTION WHEN check_violation THEN NULL; END;
END $test$;
-- ONLY the isolated synthetic fixture enables mock gates, never a production schema.
ALTER TABLE ${q}.gate DROP CONSTRAINT gate_enabled_check;
UPDATE ${q}.gate SET enabled=true;
ALTER TABLE ${q}.direct_wallet_policy DROP CONSTRAINT direct_wallet_policy_enabled_check;
INSERT INTO ${q}.direct_wallet_policy VALUES(true,true,1,56,'${payer}','${token}','${h('c')}','${reviewer}',10,20,20);
INSERT INTO ${q}.direct_wallet_balance_proof VALUES(1,'${payer}','${token}','${h('c')}',20,100,1,'${h('b')}',floor(extract(epoch from clock_timestamp())),'syntheticA','syntheticB','${h('d')}');
INSERT INTO ${q}.orders(id,buyer_id,seller_id,buyer_wallet,seller_wallet,request_id,listing_id,base_snapshot,seller_consent_revision,reward_reserve_revision,credit_policy_revision,units,unit_raw,gross_raw,credit_raw,wallet_raw,fee_bps,fee_raw,wallet_fee_raw,credit_fee_raw,wallet_net_raw,credit_net_raw,seller_net_raw,pay_until,deliver_until,state)
 VALUES('${oid}','${bid}','${sid}','${buyer}','${seller}','${rid}','${li}','{}',1,1,1,1,888,888,10,878,0,0,0,0,878,10,888,1700000000,1800000000,'received');
INSERT INTO ${q}.permit_binding VALUES('${oid}','${h('1')}','${h('2')}','${h('3')}','${h('4')}','${h('5')}');
INSERT INTO ${q}.wallet_manifest VALUES('${oid}','${h('6')}','${addr('6')}',jsonb_build_object('reviewer','${reviewer}'));
INSERT INTO ${q}.events(order_id,kind,evidence_digest,tx_hash,evidence) VALUES('${oid}','received','${h('7')}','${h('8')}',jsonb_build_object('kind','delivery_accepted','dualFinalized',true,'snapshotHash','${h('2')}'));
DO $test$ DECLARE x jsonb; BEGIN
 IF ${q}.original_review_context('${buyer}','${oid}') IS NOT NULL THEN RAISE EXCEPTION 'unauthorized context';END IF;
 x:=${q}.original_review_context('${reviewer}','${oid}'); IF x->>'amountRaw' IS DISTINCT FROM '10' OR x->>'walletRaw' IS DISTINCT FROM '878' THEN RAISE EXCEPTION 'wrong context';END IF;
 IF ${q}.authorize_original_review('${reviewer}','${oid}','${h('a')}')<>'approved_candidate' THEN RAISE EXCEPTION 'approval';END IF;
 IF ${q}.authorize_original_review('${reviewer}','${oid}','${h('a')}')<>'existing' THEN RAISE EXCEPTION 'idempotence';END IF;
 IF ${q}.authorize_original_review('${reviewer}','${oid}','${h('b')}')<>'conflict' THEN RAISE EXCEPTION 'digest collision';END IF;
 IF (${q}.prepare_from_original_review('${oid}','${h('d')}',1,'${h('e')}')->>'status')<>'approval_pending' THEN RAISE EXCEPTION 'early payout';END IF;
END $test$;
-- Synthetic proof rows ONLY; simulate independent verification after actual review and wallet settlement.
INSERT INTO ${q}.events(order_id,kind,evidence_digest,tx_hash,evidence) VALUES
('${oid}','reviewed','${h('9')}','${h('a')}',jsonb_build_object('reviewDigest','${h('a')}','snapshotHash','${h('2')}','claim','${h('b')}')),
('${oid}','wallet_settled','${h('c')}','${h('d')}',jsonb_build_object('reviewClaim','${h('b')}'));
INSERT INTO ${receipt}.claim VALUES('${h('d')}',56,'mall','settlement','${oid}','${h('e')}','${h('c')}');
UPDATE ${q}.orders SET state='credit_due' WHERE id='${oid}';
DO $test$ DECLARE x jsonb; p jsonb; BEGIN
 x:=${q}.prepare_from_original_review('${oid}','${h('d')}',1,'${h('e')}'); IF x->>'status' IS DISTINCT FROM 'approved_candidate' THEN RAISE EXCEPTION 'original review failed: %',x;END IF;
 IF ${q}.acquire_auto_wallet_lease('${oid}','${h('d')}','${l1}')<>'acquired' OR ${q}.acquire_auto_wallet_lease('${oid}','${h('d')}','${l2}')<>'lease_pending' THEN RAISE EXCEPTION 'lease';END IF;
 IF ${q}.pin_auto_wallet_signed('${oid}','${h('d')}','${l2}',1,'${h('e')}','${h('f')}')<>'lease_invalid' THEN RAISE EXCEPTION 'lease bypass';END IF;
 IF ${q}.pin_auto_wallet_signed('${oid}','${h('d')}','${l1}',1,'${h('e')}','${h('f')}')<>'pinned_candidate' THEN RAISE EXCEPTION 'pin';END IF;
 IF ${q}.pin_auto_wallet_signed('${oid}','${h('d')}','${l1}',1,'${h('e')}','${h('0')}') NOT IN('invalid','conflict') THEN RAISE EXCEPTION 'repin';END IF;
 p:=jsonb_build_object('chain',56,'dualFinalized',true,'orderId','${oid}','jobId','${h('d')}','payer','${payer}','token','${token}','recipient','${seller}','amountRaw','10','nonce','1','revision',1,'hash','${h('f')}','snapshotHash','${h('2')}','blockHash','${h('1')}','evidenceDigest','${h('2')}');
 IF ${q}.confirm_direct_receipt('${oid}',p||jsonb_build_object('amountRaw','9'))<>'invalid' THEN RAISE EXCEPTION 'wrong amount';END IF;
 IF ${q}.confirm_direct_receipt('${oid}',p)<>'recorded_candidate' OR ${q}.confirm_direct_receipt('${oid}',p)<>'existing' THEN RAISE EXCEPTION 'exact once';END IF;
 IF (SELECT state FROM ${q}.orders WHERE id='${oid}')<>'settled' THEN RAISE EXCEPTION 'settled';END IF;
 IF ${q}.release_auto_wallet_lease('${oid}','${l1}')<>'released' THEN RAISE EXCEPTION 'release';END IF;
END $test$;
-- Leave all private synthetic schemas hard closed after success. No runtime grants.
UPDATE ${q}.gate SET enabled=false;
ALTER TABLE ${q}.gate ADD CHECK(NOT enabled);
UPDATE ${q}.direct_wallet_policy SET enabled=false;
ALTER TABLE ${q}.direct_wallet_policy ADD CHECK(NOT enabled);
CREATE TABLE ${q}.qa_result(result text PRIMARY KEY,checked_at timestamptz DEFAULT clock_timestamp());
ALTER TABLE ${q}.qa_result ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE ${q}.qa_result FROM PUBLIC,anon,authenticated;
INSERT INTO ${q}.qa_result(result) VALUES('PASS: original approval, original settlement, lease, exact payout, closed ACL');
`;
sql+=Object.values(names).map(n=>`REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ${n} FROM PUBLIC,anon,authenticated; REVOKE ALL ON ALL TABLES IN SCHEMA ${n} FROM PUBLIC,anon,authenticated; REVOKE ALL ON ALL SEQUENCES IN SCHEMA ${n} FROM PUBLIC,anon,authenticated;`).join('\n');
writeFileSync(new URL('staging-auto-review-fixture.sql',import.meta.url),sql);
