BEGIN;
CREATE TEMP TABLE qa_phone_timeout_results(name text, ok bool);
-- CLOSED candidate only. Countdown and honest readiness state, NOT a payment/settlement action.
-- Existing contracts require actual buyer DeliveryAccepted; do not synthesize that event.
CREATE SCHEMA siduo_phone_timeout_qa_tx;
REVOKE ALL ON SCHEMA siduo_phone_timeout_qa_tx FROM PUBLIC,anon,authenticated;
CREATE TABLE siduo_phone_timeout_qa_tx.policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 notice_enabled boolean NOT NULL DEFAULT false, timeout_enabled boolean NOT NULL DEFAULT false,
 window_seconds int NOT NULL DEFAULT 172800 CHECK(window_seconds BETWEEN 86400 AND 604800),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0)
);
INSERT INTO siduo_phone_timeout_qa_tx.policy DEFAULT VALUES;
CREATE TABLE siduo_phone_timeout_qa_tx.notice(
 order_id uuid PRIMARY KEY, mode text NOT NULL CHECK(mode IN('ordinary','mixed')),
 buyer text NOT NULL CHECK(buyer~'^0x[a-f0-9]{40}$'),seller text NOT NULL CHECK(seller~'^0x[a-f0-9]{40}$' AND seller<>buyer),
 claim_id uuid NOT NULL, delivery_digest text NOT NULL CHECK(delivery_digest~'^0x[a-f0-9]{64}$'),
 provider_fingerprint text NOT NULL CHECK(provider_fingerprint~'^[a-f0-9]{64}$'),
 proof_at timestamptz NOT NULL, posted_at timestamptz NOT NULL, due_at timestamptz NOT NULL,
 policy_revision bigint NOT NULL, window_seconds int NOT NULL CHECK(window_seconds BETWEEN 86400 AND 604800),
 CHECK(posted_at>=proof_at AND due_at=posted_at+make_interval(secs=>window_seconds))
);
ALTER TABLE siduo_phone_timeout_qa_tx.policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_phone_timeout_qa_tx.notice ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA siduo_phone_timeout_qa_tx FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE siduo_phone_timeout_qa_tx.consent (
 buyer text NOT NULL CHECK(buyer~'^0x[a-f0-9]{40}$'), request_id uuid NOT NULL, listing_id uuid NOT NULL,
 policy_revision bigint NOT NULL, window_seconds int NOT NULL CHECK(window_seconds BETWEEN 86400 AND 604800),
 accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(buyer,request_id)
);
ALTER TABLE siduo_phone_timeout_qa_tx.consent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_phone_timeout_qa_tx.consent FROM PUBLIC,anon,authenticated,service_role;
-- An authenticated buyer explicitly accepts the disclosed timer BEFORE creating the new order.
-- A later policy change never rewrites this frozen duration or retroactively enrolls old orders.
CREATE FUNCTION siduo_phone_timeout_qa_tx.accept_terms(a text,req uuid,li uuid,rev bigint,seconds int) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE p siduo_phone_timeout_qa_tx.policy%ROWTYPE; b siduo_recqa_recipient_20261230.binding%ROWTYPE;c siduo_phone_timeout_qa_tx.consent%ROWTYPE;
BEGIN
 IF NOT siduo_recqa_v3_20261230.member_actor_v3(a) THEN RETURN false;END IF;
 SELECT * INTO c FROM siduo_phone_timeout_qa_tx.consent WHERE buyer=a AND request_id=req;
 IF FOUND THEN RETURN (c.listing_id,c.policy_revision,c.window_seconds) IS NOT DISTINCT FROM(li,rev,seconds); END IF;
 SELECT * INTO p FROM siduo_phone_timeout_qa_tx.policy WHERE singleton AND notice_enabled AND timeout_enabled FOR SHARE;
 IF NOT FOUND OR (p.revision,p.window_seconds) IS DISTINCT FROM(rev,seconds) THEN RETURN false;END IF;
 SELECT * INTO b FROM siduo_recqa_recipient_20261230.binding WHERE buyer=a AND request_id=req AND listing_id=li AND kind='recharge' AND terms->>'targetKind'='phone' AND order_id IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 INSERT INTO siduo_phone_timeout_qa_tx.consent(buyer,request_id,listing_id,policy_revision,window_seconds) VALUES(a,req,li,rev,seconds) ON CONFLICT DO NOTHING;
 SELECT * INTO c FROM siduo_phone_timeout_qa_tx.consent WHERE buyer=a AND request_id=req;
 RETURN (c.listing_id,c.policy_revision,c.window_seconds) IS NOT DISTINCT FROM(li,rev,seconds);
END $$;
CREATE FUNCTION siduo_phone_timeout_qa_tx.immutable_notice() RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN RAISE EXCEPTION 'TIMEOUT_NOTICE_IMMUTABLE';END $$;
CREATE TRIGGER phone_notice_history BEFORE UPDATE OR DELETE ON siduo_phone_timeout_qa_tx.notice FOR EACH ROW EXECUTE FUNCTION siduo_phone_timeout_qa_tx.immutable_notice();
CREATE TRIGGER phone_consent_history BEFORE UPDATE OR DELETE ON siduo_phone_timeout_qa_tx.consent FOR EACH ROW EXECUTE FUNCTION siduo_phone_timeout_qa_tx.immutable_notice();
-- Pure fail-closed classification, separate from actual buyer receipt and actual settlement.
CREATE FUNCTION siduo_phone_timeout_qa_tx.classify(at_time timestamptz,proof boolean,posted boolean,due timestamptz,paid boolean,terminal boolean,refund boolean,delivered boolean,accepted boolean,disputed boolean,aftersale_available boolean,timeout_enabled boolean)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO pg_catalog AS $$
 SELECT CASE
 WHEN terminal IS TRUE THEN 'terminal'
 WHEN terminal IS NULL OR refund IS NULL OR disputed IS NULL OR accepted IS NULL THEN 'verification_pending'
 WHEN refund IS TRUE OR disputed IS TRUE THEN 'manual_after_sale'
 WHEN accepted IS TRUE THEN 'buyer_confirmed'
 WHEN paid IS NOT TRUE OR delivered IS NOT TRUE OR proof IS NOT TRUE THEN 'awaiting_verified_delivery'
 WHEN posted IS NOT TRUE OR due IS NULL OR at_time IS NULL THEN 'no_notice'
 WHEN aftersale_available IS NOT TRUE THEN 'dispute_channel_unavailable'
 WHEN timeout_enabled IS NOT TRUE THEN 'timeout_paused'
 WHEN at_time<due THEN 'waiting_for_buyer'
 ELSE 'timeout_ready_not_settled' END
$$;
CREATE FUNCTION siduo_phone_timeout_qa_tx.post_from_delivery()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE b siduo_recqa_recipient_20261230.binding%ROWTYPE; f siduo_recqa_recipient_20261230.fulfillment%ROWTYPE;p siduo_phone_timeout_qa_tx.policy%ROWTYPE;
 d text;at_time timestamptz;mode_arg text; c siduo_phone_timeout_qa_tx.consent%ROWTYPE;
BEGIN
 IF TG_TABLE_SCHEMA='siduo_recqa_v3_20261230' THEN mode_arg:='ordinary';d:=to_jsonb(NEW)->>'delivery_digest';
 ELSIF TG_TABLE_SCHEMA='siduo_recqa_v4_20261230' THEN mode_arg:='mixed';d:=to_jsonb(NEW)->>'digest'; ELSE RETURN NEW;END IF;
 SELECT * INTO p FROM siduo_phone_timeout_qa_tx.policy WHERE singleton AND notice_enabled FOR SHARE;
 IF NOT FOUND THEN RETURN NEW;END IF;
 SELECT * INTO b FROM siduo_recqa_recipient_20261230.binding WHERE order_id=NEW.order_id AND mode=mode_arg AND kind='recharge' AND terms->>'targetKind'='phone' FOR SHARE;
 IF NOT FOUND THEN RETURN NEW;END IF;
 SELECT * INTO c FROM siduo_phone_timeout_qa_tx.consent WHERE buyer=b.buyer AND request_id=b.request_id AND listing_id=b.listing_id AND accepted_at<=b.bound_at;
 IF NOT FOUND THEN RETURN NEW;END IF;
 SELECT * INTO f FROM siduo_recqa_recipient_20261230.fulfillment WHERE order_id=NEW.order_id AND seller=NEW.seller AND completed_at IS NOT NULL AND provider_fingerprint IS NOT NULL AND proof_iv IS NOT NULL AND proof_ciphertext IS NOT NULL FOR SHARE;
 IF NOT FOUND OR b.seller<>f.seller OR d IS NULL OR d!~'^0x[a-f0-9]{64}$' THEN RETURN NEW;END IF;
 -- A buyer-visible order notice is posted atomically with declared service fulfillment.
 -- Its posting is NOT a claim the buyer read it. UI must disclose timer before purchase.
 at_time:=greatest(clock_timestamp(),f.completed_at,NEW.declared_at);
 INSERT INTO siduo_phone_timeout_qa_tx.notice(order_id,mode,buyer,seller,claim_id,delivery_digest,provider_fingerprint,proof_at,posted_at,due_at,policy_revision,window_seconds)
 VALUES(NEW.order_id,mode_arg,b.buyer,b.seller,f.claim_id,d,f.provider_fingerprint,f.completed_at,at_time,at_time+make_interval(secs=>c.window_seconds),c.policy_revision,c.window_seconds)
 ON CONFLICT(order_id) DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER phone_timeout_notice_ordinary AFTER INSERT ON siduo_recqa_v3_20261230.seller_delivery FOR EACH ROW EXECUTE FUNCTION siduo_phone_timeout_qa_tx.post_from_delivery();
CREATE TRIGGER phone_timeout_notice_mixed AFTER INSERT ON siduo_recqa_v4_20261230.seller_delivery FOR EACH ROW EXECUTE FUNCTION siduo_phone_timeout_qa_tx.post_from_delivery();
CREATE FUNCTION siduo_phone_timeout_qa_tx.status_for(a text,oid uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE b siduo_recqa_recipient_20261230.binding%ROWTYPE;n siduo_phone_timeout_qa_tx.notice%ROWTYPE; f siduo_recqa_recipient_20261230.fulfillment%ROWTYPE;access jsonb;
 accepted boolean;disputed boolean;dispute_available boolean;enabled boolean;proof_ok boolean;posted boolean;st text;
BEGIN
 IF NOT siduo_recqa_v3_20261230.member_actor_v3(a) THEN RETURN NULL;END IF;
 SELECT * INTO b FROM siduo_recqa_recipient_20261230.binding WHERE order_id=oid AND kind='recharge' AND terms->>'targetKind'='phone' AND a IN(buyer,seller);
 IF NOT FOUND THEN RETURN NULL;END IF;
 access:=siduo_recqa_recipient_20261230.order_access(oid);IF access IS NULL THEN RETURN NULL;END IF;
 SELECT * INTO n FROM siduo_phone_timeout_qa_tx.notice WHERE order_id=oid AND mode=b.mode AND buyer=b.buyer AND seller=b.seller;
 posted:=FOUND;
 SELECT * INTO f FROM siduo_recqa_recipient_20261230.fulfillment WHERE order_id=oid AND seller=b.seller AND completed_at IS NOT NULL AND proof_iv IS NOT NULL AND proof_ciphertext IS NOT NULL AND provider_fingerprint IS NOT NULL;
 proof_ok:=FOUND;
 IF proof_ok AND posted THEN proof_ok:=(n.claim_id,n.provider_fingerprint,n.proof_at) IS NOT DISTINCT FROM(f.claim_id,f.provider_fingerprint,f.completed_at); END IF;
 IF b.mode='ordinary' THEN
  accepted:=EXISTS(SELECT 1 FROM siduo_recqa_v3_20261230.lifecycle_receipt WHERE order_id=oid AND kind IN('delivery_accepted','delivery_reviewed'));
  IF posted THEN proof_ok:=proof_ok AND EXISTS(SELECT 1 FROM siduo_recqa_v3_20261230.seller_delivery WHERE order_id=oid AND seller=b.seller AND delivery_digest=n.delivery_digest);END IF;
 ELSE
  accepted:=EXISTS(SELECT 1 FROM siduo_recqa_v4_20261230.events WHERE order_id=oid AND kind='received');
  IF posted THEN proof_ok:=proof_ok AND EXISTS(SELECT 1 FROM siduo_recqa_v4_20261230.seller_delivery WHERE order_id=oid AND seller=b.seller AND digest=n.delivery_digest);END IF;
 END IF;
 -- Any dispute history blocks automatic processing until explicit manual resolution,
 -- including withdrawn/closed cases. Never equate support ticket closure with payout authorization.
 disputed:=EXISTS(SELECT 1 FROM siduo_recqa_aftersale_20261230.cases WHERE order_id=oid AND mode=b.mode);
 dispute_available:=EXISTS(SELECT 1 FROM siduo_recqa_aftersale_20261230.gate g WHERE g.singleton AND g.enabled);
 enabled:=EXISTS(SELECT 1 FROM siduo_phone_timeout_qa_tx.policy WHERE singleton AND notice_enabled AND timeout_enabled);
 st:=siduo_phone_timeout_qa_tx.classify(clock_timestamp(),proof_ok,posted,n.due_at,(access->>'paid')::boolean,(access->>'terminal')::boolean,(access->>'refund')::boolean,(access->>'delivered')::boolean,accepted,disputed,dispute_available,enabled);
 RETURN jsonb_build_object('state',st,'orderId',oid,'mode',b.mode,'postedAt',n.posted_at,'dueAt',n.due_at,'windowSeconds',n.window_seconds,
 'settlementAuthorized',false,'automaticPaymentEnabled',false);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA siduo_phone_timeout_qa_tx FROM PUBLIC,anon,authenticated,service_role;
-- No public browser RPC, no worker, no synthetic delivery_accepted, no financial action.

UPDATE siduo_recqa_recipient_20261230.gate SET recharge_enabled=true WHERE singleton;
UPDATE siduo_recqa_sku_20261230.gate SET recharge_enabled=true WHERE singleton;
UPDATE siduo_recqa_v3_20261230.eligibility SET expires_at=clock_timestamp()+interval '1 hour' WHERE listing_id='c522f529-69ce-44bd-81a3-cae7884af9ba';
DO $qa$
DECLARE li uuid:='c522f529-69ce-44bd-81a3-cae7884af9ba';buyer text:='0x'||repeat('9',40);seller text:='0x'||repeat('1',40);outside text:='0x'||repeat('2',40);
 req uuid:='fdec4000-0000-4000-8000-000000000002';oid uuid:='fdec4000-0000-4000-8000-000000000001';
 mixreq uuid:='fdec4000-0000-4000-8000-000000000012';mixoid uuid:='fdec4000-0000-4000-8000-000000000011';
 noreq uuid:='fdec4000-0000-4000-8000-000000000022';nooid uuid:='fdec4000-0000-4000-8000-000000000021';
 t jsonb; v jsonb; q jsonb; claim uuid; ts bigint:=floor(extract(epoch from clock_timestamp()));p bigint;d bigint;
 due timestamptz;posted timestamptz;denied boolean;now_t timestamptz:=clock_timestamp();
BEGIN
 p:=ts+1200;d:=ts+7*86400;
 t:=siduo_recqa_recipient_20261230.requirements(buyer,li);
 v:=siduo_recqa_recipient_20261230.prepare(buyer,li,req,1,'USDT',t,repeat('a',16),repeat('b',48),repeat('c',64));
 INSERT INTO qa_phone_timeout_results VALUES('default policy closed',NOT siduo_phone_timeout_qa_tx.accept_terms(buyer,req,li,1,172800)),('no real automatic payout gate',NOT (SELECT timeout_enabled FROM siduo_phone_timeout_qa_tx.policy WHERE singleton));
 UPDATE siduo_phone_timeout_qa_tx.policy SET notice_enabled=true,timeout_enabled=true WHERE singleton;
 INSERT INTO qa_phone_timeout_results VALUES('wrong window denied',NOT siduo_phone_timeout_qa_tx.accept_terms(buyer,req,li,1,86400)),('wrong revision denied',NOT siduo_phone_timeout_qa_tx.accept_terms(buyer,req,li,2,172800)),('wrong actor denied',NOT siduo_phone_timeout_qa_tx.accept_terms(outside,req,li,1,172800)),('buyer explicit terms',siduo_phone_timeout_qa_tx.accept_terms(buyer,req,li,1,172800)),('same terms idempotent',siduo_phone_timeout_qa_tx.accept_terms(buyer,req,li,1,172800));
 q:=siduo_recqa_v3_20261230.reserve_fixture(buyer,li,req,oid,1,'USDT',p,d,siduo_recqa_v3_20261230.snapshot(buyer,li,req,oid,1,'USDT',p,d));
 INSERT INTO qa_phone_timeout_results VALUES('original ordinary reserve',q IS NOT NULL),('no timer until service explicitly declared',NOT EXISTS(SELECT 1 FROM siduo_phone_timeout_qa_tx.notice WHERE order_id=oid));
 INSERT INTO siduo_recqa_v3_20261230.order_manifest(order_id,order_key,snapshot_hash) VALUES(oid,'qa-timeout-synthetic-key','qa-timeout-synthetic-hash');
 INSERT INTO siduo_recqa_v3_20261230.lifecycle_receipt(order_id,kind) VALUES(oid,'order_payment'),(oid,'payment_attested');
 q:=siduo_recqa_recipient_20261230.claim(seller,oid);claim:=(q->>'claimId')::uuid;
 q:=siduo_recqa_recipient_20261230.complete(seller,oid,claim,encode(sha256(convert_to('timeout-qa-unique-ordinary','UTF8')),'hex'),repeat('a',16),repeat('b',48));
 INSERT INTO qa_phone_timeout_results VALUES('merchant success declaration',q->>'status'='declared'),('notice posted once',1=(SELECT count(*) FROM siduo_phone_timeout_qa_tx.notice WHERE order_id=oid)),('48h countdown exact',(SELECT due_at-posted_at=interval '48 hours' FROM siduo_phone_timeout_qa_tx.notice WHERE order_id=oid));
 SELECT due_at,posted_at INTO due,posted FROM siduo_phone_timeout_qa_tx.notice WHERE order_id=oid;
 UPDATE siduo_recqa_aftersale_20261230.gate SET enabled=true WHERE singleton;
 q:=siduo_phone_timeout_qa_tx.status_for(buyer,oid);
 INSERT INTO qa_phone_timeout_results VALUES('buyer timer visible',q->>'state'='waiting_for_buyer'),('seller timer visible',siduo_phone_timeout_qa_tx.status_for(seller,oid)->>'state'='waiting_for_buyer'),('outsider status denied',siduo_phone_timeout_qa_tx.status_for(outside,oid) IS NULL),('not actual payout',q->>'settlementAuthorized'='false' AND q->>'automaticPaymentEnabled'='false'),('no fabricated receipt',NOT EXISTS(SELECT 1 FROM siduo_recqa_v3_20261230.lifecycle_receipt WHERE order_id=oid AND kind IN('delivery_accepted','delivery_reviewed')));
 UPDATE siduo_phone_timeout_qa_tx.policy SET window_seconds=86400,revision=2 WHERE singleton;
 INSERT INTO qa_phone_timeout_results VALUES('existing duration frozen',(SELECT due_at=due AND posted_at=posted AND window_seconds=172800 FROM siduo_phone_timeout_qa_tx.notice WHERE order_id=oid));
 UPDATE siduo_phone_timeout_qa_tx.policy SET timeout_enabled=false WHERE singleton;
 INSERT INTO qa_phone_timeout_results VALUES('pause applies to existing countdown',siduo_phone_timeout_qa_tx.status_for(buyer,oid)->>'state'='timeout_paused');
 UPDATE siduo_phone_timeout_qa_tx.policy SET timeout_enabled=true WHERE singleton;
 INSERT INTO siduo_recqa_aftersale_20261230.cases(mode,order_id,buyer,seller,opened_by,category,state,revision,created_at,updated_at) VALUES('ordinary',oid,buyer,seller,buyer,'not_received','open',1,clock_timestamp(),clock_timestamp());
 INSERT INTO qa_phone_timeout_results VALUES('open dispute blocks',siduo_phone_timeout_qa_tx.status_for(buyer,oid)->>'state'='manual_after_sale');
 UPDATE siduo_recqa_aftersale_20261230.cases SET state='closed' WHERE order_id=oid;
 INSERT INTO qa_phone_timeout_results VALUES('closed ticket not automatic permission',siduo_phone_timeout_qa_tx.status_for(buyer,oid)->>'state'='manual_after_sale');
 denied:=false;BEGIN UPDATE siduo_phone_timeout_qa_tx.notice SET due_at=due_at-interval '1 day' WHERE order_id=oid;EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_phone_timeout_results VALUES('notice immutable',denied);
 denied:=false;BEGIN UPDATE siduo_phone_timeout_qa_tx.consent SET window_seconds=86400 WHERE request_id=req;EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_phone_timeout_results VALUES('consent immutable',denied);
 -- Mixed checkout with a second, separately accepted new order; synthetic proof only.
 UPDATE siduo_recqa_v4_20261230.gate SET enabled=true WHERE singleton;
 v:=siduo_recqa_recipient_20261230.prepare(buyer,li,mixreq,1,'SO',t,repeat('a',16),repeat('b',48),repeat('d',64));
 INSERT INTO qa_phone_timeout_results VALUES('mixed buyer terms',siduo_phone_timeout_qa_tx.accept_terms(buyer,mixreq,li,2,86400));
 INSERT INTO siduo_recqa_v4_20261230.orders(id,buyer_wallet,seller_wallet,request_id,listing_id,base_snapshot,units,state,deliver_until)
 VALUES(mixoid,buyer,seller,mixreq,li,siduo_recqa_v3_20261230.snapshot(buyer,li,mixreq,mixoid,1,'SO',p,d),1,'paid',d);
 INSERT INTO siduo_recqa_v4_20261230.events(order_id,kind,evidence_digest) VALUES(mixoid,'payment_attested',null);
 q:=siduo_recqa_recipient_20261230.claim(seller,mixoid);claim:=(q->>'claimId')::uuid;
 q:=siduo_recqa_recipient_20261230.complete(seller,mixoid,claim,repeat('f',64),repeat('a',16),repeat('b',48));
 INSERT INTO qa_phone_timeout_results VALUES('mixed successful declaration',q->>'status'='declared'),('mixed new window captured',(SELECT window_seconds=86400 FROM siduo_phone_timeout_qa_tx.notice WHERE order_id=mixoid)),('mixed countdown visible',siduo_phone_timeout_qa_tx.status_for(buyer,mixoid)->>'state'='waiting_for_buyer'),('mixed no fabricated received',NOT EXISTS(SELECT 1 FROM siduo_recqa_v4_20261230.events WHERE order_id=mixoid AND kind='received'));
 -- Existing legacy-like order with no explicit policy acceptance: no retroactive enrollment.
 v:=siduo_recqa_recipient_20261230.prepare(buyer,li,noreq,1,'SO',t,repeat('a',16),repeat('b',48),repeat('e',64));
 INSERT INTO siduo_recqa_v4_20261230.orders(id,buyer_wallet,seller_wallet,request_id,listing_id,base_snapshot,units,state,deliver_until)
 VALUES(nooid,buyer,seller,noreq,li,siduo_recqa_v3_20261230.snapshot(buyer,li,noreq,nooid,1,'SO',p,d),1,'paid',d);
 INSERT INTO siduo_recqa_v4_20261230.events(order_id,kind,evidence_digest) VALUES(nooid,'payment_attested',null);
 q:=siduo_recqa_recipient_20261230.claim(seller,nooid);claim:=(q->>'claimId')::uuid;
 q:=siduo_recqa_recipient_20261230.complete(seller,nooid,claim,repeat('1',64),repeat('a',16),repeat('b',48));
 INSERT INTO qa_phone_timeout_results VALUES('no retrospective notice',NOT EXISTS(SELECT 1 FROM siduo_phone_timeout_qa_tx.notice WHERE order_id=nooid)),('cannot retroactively consent',NOT siduo_phone_timeout_qa_tx.accept_terms(buyer,noreq,li,2,86400)),('no terms no timeout',siduo_phone_timeout_qa_tx.status_for(buyer,nooid)->>'state'='no_notice');
 INSERT INTO qa_phone_timeout_results VALUES
 ('before cutoff waiting',siduo_phone_timeout_qa_tx.classify(now_t,true,true,now_t+interval '1 sec',true,false,false,true,false,false,true,true)='waiting_for_buyer'),
 ('exact due only ready',siduo_phone_timeout_qa_tx.classify(now_t,true,true,now_t,true,false,false,true,false,false,true,true)='timeout_ready_not_settled'),
 ('proof absent',siduo_phone_timeout_qa_tx.classify(now_t,false,true,now_t,true,false,false,true,false,false,true,true)='awaiting_verified_delivery'),
 ('payment absent',siduo_phone_timeout_qa_tx.classify(now_t,true,true,now_t,false,false,false,true,false,false,true,true)='awaiting_verified_delivery'),
 ('refund blocks',siduo_phone_timeout_qa_tx.classify(now_t,true,true,now_t,true,false,true,true,false,false,true,true)='manual_after_sale'),
 ('dispute blocks',siduo_phone_timeout_qa_tx.classify(now_t,true,true,now_t,true,false,false,true,false,true,true,true)='manual_after_sale'),
 ('buyer manually confirmed',siduo_phone_timeout_qa_tx.classify(now_t,true,true,now_t,true,false,false,true,true,false,true,true)='buyer_confirmed'),
 ('terminal no duplicate',siduo_phone_timeout_qa_tx.classify(now_t,true,true,now_t,true,true,false,true,false,false,true,true)='terminal'),
 ('uncertain state fails closed',siduo_phone_timeout_qa_tx.classify(now_t,true,true,now_t,true,false,NULL,true,false,false,true,true)='verification_pending'),
 ('after-sale unavailable blocks',siduo_phone_timeout_qa_tx.classify(now_t,true,true,now_t,true,false,false,true,false,false,false,true)='dispute_channel_unavailable'),
 ('switch off blocks',siduo_phone_timeout_qa_tx.classify(now_t,true,true,now_t,true,false,false,true,false,false,true,false)='timeout_paused');
END $qa$;
SELECT count(*) total,count(*) FILTER(WHERE ok) passed,json_agg(name) FILTER(WHERE ok IS DISTINCT FROM true) failures FROM qa_phone_timeout_results;
ROLLBACK;