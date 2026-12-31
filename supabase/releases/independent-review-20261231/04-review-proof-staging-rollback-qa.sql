BEGIN;
CREATE SCHEMA siduo_ir_reward_fixture_tx;
CREATE SCHEMA siduo_ir_campaign_fixture_tx;
CREATE TABLE siduo_ir_reward_fixture_tx.review_authorizations(wallet text PRIMARY KEY);
CREATE TABLE siduo_ir_reward_fixture_tx.control_group_wallets(wallet text PRIMARY KEY,control_group text);
CREATE TABLE siduo_ir_reward_fixture_tx.gate(singleton bool PRIMARY KEY CHECK(singleton),enabled bool NOT NULL DEFAULT false);
INSERT INTO siduo_ir_reward_fixture_tx.gate VALUES(true,false);
CREATE TABLE siduo_ir_campaign_fixture_tx.campaigns(id uuid PRIMARY KEY,buyer_per_100 numeric,seller_per_100 numeric);
CREATE TABLE siduo_ir_reward_fixture_tx.decisions(order_id uuid PRIMARY KEY,campaign_id uuid,buyer_id uuid,seller_id uuid,buyer text,seller text,asset text,gross_raw numeric,deposit_tx text,settlement_tx text,source_digest text,status text,reward_day date);
CREATE TABLE siduo_ir_reward_fixture_tx.entries(order_id uuid,side text,wallet text,beneficiary uuid,so_amount numeric,status text DEFAULT 'pending',created_at timestamptz DEFAULT now(),reviewed_at timestamptz,reviewed_by text,ownership_checked bool DEFAULT false,PRIMARY KEY(order_id,side));
CREATE TABLE siduo_ir_reward_fixture_tx.eligible_fixture (LIKE siduo_ir_reward_fixture_tx.decisions INCLUDING ALL);
CREATE FUNCTION siduo_ir_reward_fixture_tx.eligible(oid uuid) RETURNS SETOF siduo_ir_reward_fixture_tx.eligible_fixture LANGUAGE sql AS $$ SELECT * FROM siduo_ir_reward_fixture_tx.eligible_fixture WHERE order_id=oid $$;
CREATE FUNCTION siduo_ir_reward_fixture_tx.same_control(x text,y text) RETURNS boolean LANGUAGE sql STABLE STRICT AS $$ SELECT x=y OR EXISTS(SELECT 1 FROM siduo_ir_reward_fixture_tx.control_group_wallets a JOIN siduo_ir_reward_fixture_tx.control_group_wallets b ON a.control_group=b.control_group WHERE a.wallet=x AND b.wallet=y) $$;
CREATE TEMP TABLE qa_ir_review_results(name text,ok bool);
-- UNDEPLOYED. Separate reviewer authentication only; default-closed, no identity rows.
CREATE SCHEMA siduo_ir_review_qa_tx;
REVOKE ALL ON SCHEMA siduo_ir_review_qa_tx FROM PUBLIC,anon,authenticated;
CREATE TABLE siduo_ir_review_qa_tx.gate(singleton bool PRIMARY KEY DEFAULT true CHECK(singleton),login_enabled bool NOT NULL DEFAULT false,revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1));
INSERT INTO siduo_ir_review_qa_tx.gate DEFAULT VALUES;
CREATE TABLE siduo_ir_review_qa_tx.identity(
 wallet text PRIMARY KEY CHECK(wallet ~ '^0x[a-f0-9]{40}$'), enabled boolean NOT NULL DEFAULT false,
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1), granted_by text NOT NULL CHECK(granted_by ~ '^0x[a-f0-9]{40}$' AND granted_by<>wallet), created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE siduo_ir_review_qa_tx.challenge(
 nonce uuid PRIMARY KEY DEFAULT gen_random_uuid(), wallet text NOT NULL REFERENCES siduo_ir_review_qa_tx.identity(wallet),
 revision bigint NOT NULL, gate_revision bigint NOT NULL, issued_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 used_at timestamptz, CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '5 minutes')
);
CREATE INDEX independent_challenge_wallet ON siduo_ir_review_qa_tx.challenge(wallet,issued_at DESC);
CREATE TABLE siduo_ir_review_qa_tx.session(
 id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), token_hash text PRIMARY KEY CHECK(token_hash~'^[a-f0-9]{64}$'),
 wallet text NOT NULL REFERENCES siduo_ir_review_qa_tx.identity(wallet), revision bigint NOT NULL, gate_revision bigint NOT NULL,
 challenge_nonce uuid NOT NULL UNIQUE REFERENCES siduo_ir_review_qa_tx.challenge(nonce),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL, revoked_at timestamptz,
 CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes')
);
CREATE TABLE siduo_ir_review_qa_tx.proof(
 order_id uuid NOT NULL, side text NOT NULL CHECK(side IN ('buyer','seller')), decision text NOT NULL CHECK(decision IN ('approved','rejected')),
 reviewer text NOT NULL REFERENCES siduo_ir_review_qa_tx.identity(wallet),
 session_id uuid NOT NULL REFERENCES siduo_ir_review_qa_tx.session(id), reviewed_at timestamptz NOT NULL,
 PRIMARY KEY(order_id,side)
);
ALTER TABLE siduo_ir_review_qa_tx.gate ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_ir_review_qa_tx.identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_ir_review_qa_tx.challenge ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_ir_review_qa_tx.session ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_ir_review_qa_tx.proof ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA siduo_ir_review_qa_tx FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION siduo_ir_review_qa_tx.role_isolated(a text) RETURNS boolean
LANGUAGE sql STABLE SET search_path TO pg_catalog AS $$
 SELECT a~'^0x[a-f0-9]{40}$'
 AND NOT EXISTS(SELECT 1 FROM siduo_recqa_core_20261230.admin_wallets w WHERE lower(w.wallet_address)=a)
 AND NOT EXISTS(SELECT 1 FROM siduo_recqa_core_20261230.registrations r WHERE lower(r.wallet_address)=a)
 AND NOT EXISTS(SELECT 1 FROM siduo_ir_reward_fixture_tx.review_authorizations x WHERE x.wallet=a)
 AND NOT EXISTS(SELECT 1 FROM siduo_ir_reward_fixture_tx.control_group_wallets x WHERE x.wallet=a)
$$;
CREATE FUNCTION siduo_ir_review_qa_tx.guard_gate() RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'REVIEWER_GATE_REVISION'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER independent_gate_revision BEFORE UPDATE OR DELETE ON siduo_ir_review_qa_tx.gate FOR EACH ROW EXECUTE FUNCTION siduo_ir_review_qa_tx.guard_gate();
CREATE FUNCTION siduo_ir_review_qa_tx.guard_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' OR (NEW.wallet,NEW.granted_by,NEW.created_at) IS DISTINCT FROM (OLD.wallet,OLD.granted_by,OLD.created_at)
 OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'REVIEWER_ROLE_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER independent_identity_revision BEFORE UPDATE OR DELETE ON siduo_ir_review_qa_tx.identity FOR EACH ROW EXECUTE FUNCTION siduo_ir_review_qa_tx.guard_identity();
CREATE FUNCTION siduo_ir_review_qa_tx.immutable_proof() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$ BEGIN RAISE EXCEPTION 'REVIEWER_PROOF_IMMUTABLE'; END $$;
CREATE TRIGGER independent_proof_history BEFORE UPDATE OR DELETE ON siduo_ir_review_qa_tx.proof FOR EACH ROW EXECUTE FUNCTION siduo_ir_review_qa_tx.immutable_proof();
CREATE FUNCTION siduo_ir_review_qa_tx.lock_identity(a text) RETURNS bigint
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE r bigint;
BEGIN
 PERFORM 1 FROM siduo_ir_review_qa_tx.gate WHERE singleton AND login_enabled FOR SHARE; IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT revision INTO r FROM siduo_ir_review_qa_tx.identity WHERE wallet=a AND enabled FOR SHARE;
 IF NOT FOUND OR siduo_ir_review_qa_tx.role_isolated(a) IS NOT TRUE THEN RETURN NULL; END IF;
 RETURN r;
END $$;
CREATE FUNCTION siduo_ir_review_qa_tx.message(n uuid,a text,e timestamptz) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path TO pg_catalog AS $$
 SELECT 'SIDUO 独立交易奖励审核登录 / Independent trade reward review sign-in' || chr(10) ||
 'Domain: https://siduoprotocol.com' || chr(10) || 'Scope: trade-reward-independent-review-v1' || chr(10) ||
 'Chain ID: 56' || chr(10) || 'Wallet: '||a||chr(10)||'Nonce: '||n::text||chr(10)||
 'Expires (UTC epoch seconds): '||floor(extract(epoch from e))::bigint::text||chr(10)||
 'Sign-in only. No transaction, approval, token transfer, allowance, custody or administrator permission.'
$$;
CREATE FUNCTION siduo_ir_review_qa_tx.issue(a text) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE rev bigint;grev bigint;c siduo_ir_review_qa_tx.challenge%ROWTYPE;ts timestamptz:=clock_timestamp();
BEGIN
 rev:=siduo_ir_review_qa_tx.lock_identity(a); IF rev IS NULL THEN RETURN NULL;END IF;
 SELECT revision INTO grev FROM siduo_ir_review_qa_tx.gate WHERE singleton;
 PERFORM pg_advisory_xact_lock(hashtextextended('siduo-independent-review:'||a,0));
 SELECT * INTO c FROM siduo_ir_review_qa_tx.challenge WHERE wallet=a AND revision=rev AND gate_revision=grev AND used_at IS NULL AND expires_at>ts ORDER BY issued_at DESC LIMIT 1;
 IF NOT FOUND THEN
  IF (SELECT count(*) FROM siduo_ir_review_qa_tx.challenge WHERE wallet=a AND issued_at>ts-interval '1 hour')>=5 THEN RETURN NULL;END IF;
  INSERT INTO siduo_ir_review_qa_tx.challenge(wallet,revision,gate_revision,issued_at,expires_at) VALUES(a,rev,grev,ts,ts+interval '5 minutes') RETURNING * INTO c;
 END IF;
 RETURN jsonb_build_object('nonce',c.nonce,'message',siduo_ir_review_qa_tx.message(c.nonce,a,c.expires_at),'expires_at',c.expires_at);
END $$;
CREATE FUNCTION siduo_ir_review_qa_tx.challenge_read(a text,n uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE rev bigint;grev bigint;c siduo_ir_review_qa_tx.challenge%ROWTYPE;
BEGIN
 rev:=siduo_ir_review_qa_tx.lock_identity(a); IF rev IS NULL THEN RETURN NULL;END IF;
 SELECT revision INTO grev FROM siduo_ir_review_qa_tx.gate WHERE singleton;
 SELECT * INTO c FROM siduo_ir_review_qa_tx.challenge WHERE nonce=n AND wallet=a AND revision=rev AND gate_revision=grev AND used_at IS NULL AND expires_at>clock_timestamp();
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('nonce',c.nonce,'message',siduo_ir_review_qa_tx.message(n,a,c.expires_at),'expires_at',c.expires_at);
END $$;
-- Only the independently authenticated Edge service can invoke consume after EIP-191 recovery;
-- never expose this function to a browser, never accept a client-provided verification boolean.
CREATE FUNCTION siduo_ir_review_qa_tx.consume(a text,n uuid,h text) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE rev bigint;grev bigint;s siduo_ir_review_qa_tx.session%ROWTYPE;ts timestamptz:=clock_timestamp();
BEGIN
 IF h IS NULL OR h!~'^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
 rev:=siduo_ir_review_qa_tx.lock_identity(a); IF rev IS NULL THEN RETURN NULL;END IF;
 SELECT revision INTO grev FROM siduo_ir_review_qa_tx.gate WHERE singleton;
 UPDATE siduo_ir_review_qa_tx.challenge SET used_at=ts WHERE nonce=n AND wallet=a AND revision=rev AND gate_revision=grev AND used_at IS NULL AND expires_at>ts;
 IF NOT FOUND THEN RETURN NULL;END IF;
 INSERT INTO siduo_ir_review_qa_tx.session(wallet,revision,gate_revision,challenge_nonce,token_hash,issued_at,expires_at) VALUES(a,rev,grev,n,h,ts,ts+interval '15 minutes') RETURNING * INTO s;
 RETURN jsonb_build_object('actor',a,'expires_at',s.expires_at);
EXCEPTION WHEN unique_violation THEN RETURN NULL;
END $$;
CREATE FUNCTION siduo_ir_review_qa_tx.authenticate(h text) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE s siduo_ir_review_qa_tx.session%ROWTYPE;rev bigint;grev bigint;
BEGIN
 IF h IS NULL OR h!~'^[a-f0-9]{64}$' THEN RETURN NULL;END IF;
 SELECT * INTO s FROM siduo_ir_review_qa_tx.session WHERE token_hash=h AND revoked_at IS NULL AND expires_at>clock_timestamp();
 IF NOT FOUND THEN RETURN NULL; END IF;
 rev:=siduo_ir_review_qa_tx.lock_identity(s.wallet);IF rev IS NULL OR rev<>s.revision THEN RETURN NULL;END IF;
 SELECT revision INTO grev FROM siduo_ir_review_qa_tx.gate WHERE singleton;
 IF s.gate_revision<>grev THEN RETURN NULL; END IF;
 SELECT * INTO s FROM siduo_ir_review_qa_tx.session WHERE token_hash=h AND revoked_at IS NULL AND expires_at>clock_timestamp() AND revision=rev AND gate_revision=grev FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('actor',s.wallet,'session_id',s.id,'expires_at',s.expires_at);
END $$;
CREATE FUNCTION siduo_ir_review_qa_tx.logout(h text) RETURNS boolean
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 UPDATE siduo_ir_review_qa_tx.session SET revoked_at=clock_timestamp() WHERE token_hash=h AND revoked_at IS NULL;RETURN FOUND;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA siduo_ir_review_qa_tx FROM PUBLIC,anon,authenticated,service_role;

-- CLOSED CANDIDATE ONLY. Must not deploy without approval and integration testing.
CREATE OR REPLACE FUNCTION siduo_ir_review_qa_tx.review(h text, oid uuid, side_arg text, decision_arg text, ownership_checked_arg boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare v record; d siduo_ir_reward_fixture_tx.decisions%rowtype; e siduo_ir_reward_fixture_tx.entries%rowtype; auth jsonb; a text;
begin
 auth:=siduo_ir_review_qa_tx.authenticate(h); a:=auth->>'actor';
 if auth IS NULL OR a IS NULL or side_arg not in('buyer','seller') or side_arg is null
 or decision_arg not in('approved','rejected') or decision_arg is null OR ownership_checked_arg IS DISTINCT FROM (decision_arg='approved') then return 'blocked';end if;
 perform pg_advisory_xact_lock(56388211);
 if not exists(select 1 from siduo_ir_reward_fixture_tx.gate where singleton and enabled for share) then return 'closed';end if;
 select * into d from siduo_ir_reward_fixture_tx.decisions where order_id=oid;
 if not found or d.status<>'recorded' then return 'ineligible';end if;
 if siduo_ir_reward_fixture_tx.same_control(a,d.buyer) OR siduo_ir_reward_fixture_tx.same_control(a,d.seller) then return 'independent_review_required'; end if;
 select * into e from siduo_ir_reward_fixture_tx.entries where order_id=oid and side=side_arg for update;
 if not found then return 'ineligible';end if;
 if e.status<>'pending' then return 'already_processed';end if;
 if decision_arg='approved' then
  -- Reject an admin reviewing a reward on their own side or related-party trade.
  -- Known relationships are held in control-group registry; unknown control cannot
  -- be inferred from on-chain evidence. An independent admin must attest checking it.
  if ownership_checked_arg is not true or siduo_ir_reward_fixture_tx.same_control(a,d.buyer) or siduo_ir_reward_fixture_tx.same_control(a,d.seller)
    then return 'independent_review_required';end if;
  perform 1 from siduo_recqa_v3_20261230.stock_hold where id=oid for share;
  perform 1 from siduo_recqa_core_20261230.registrations where id in(d.buyer_id,d.seller_id) order by id for share;
  select * into v from siduo_ir_reward_fixture_tx.eligible(oid);
  if not found or (v.campaign_id,v.source_digest,v.deposit_tx,v.settlement_tx,v.buyer_id,v.seller_id,v.reward_day) is distinct from
    (d.campaign_id,d.source_digest,d.deposit_tx,d.settlement_tx,d.buyer_id,d.seller_id,d.reward_day)
    then return 'ineligible';end if;
  if e.so_amount>trunc(d.gross_raw/1e18*(select case e.side when 'buyer' then buyer_per_100 else seller_per_100 end from siduo_ir_campaign_fixture_tx.campaigns where id=d.campaign_id)/100,8) then return 'ineligible';end if;
 end if;
 update siduo_ir_reward_fixture_tx.entries set status=decision_arg,reviewed_at=clock_timestamp(),reviewed_by=a,
 ownership_checked=(decision_arg='approved') where order_id=oid and side=side_arg and status='pending' RETURNING * INTO e;
 if not found then return 'already_processed'; end if;
 INSERT INTO siduo_ir_review_qa_tx.proof(order_id,side,decision,reviewer,session_id,reviewed_at) VALUES(oid,side_arg,decision_arg,a,(auth->>'session_id')::uuid,e.reviewed_at);
 return decision_arg;
end$function$
;
CREATE FUNCTION siduo_ir_review_qa_tx.queue(h text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE auth jsonb;a text;result jsonb;
BEGIN
 auth:=siduo_ir_review_qa_tx.authenticate(h);IF auth IS NULL THEN RETURN NULL;END IF;a:=auth->>'actor';
 IF NOT EXISTS(SELECT 1 FROM siduo_ir_reward_fixture_tx.gate WHERE singleton AND enabled) THEN RETURN jsonb_build_object('state','closed','entries','[]'::jsonb,'payout_enabled',false);END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('order_id',e.order_id,'side',e.side,'wallet',e.wallet,'so_amount',e.so_amount::text,'asset',d.asset,'gross_raw',d.gross_raw::text,'buyer',d.buyer,'seller',d.seller,'deposit_tx',d.deposit_tx,'settlement_tx',d.settlement_tx) ORDER BY e.created_at DESC),'[]'::jsonb) INTO result
 FROM (SELECT * FROM siduo_ir_reward_fixture_tx.entries WHERE status='pending' ORDER BY created_at DESC LIMIT 100)e
 JOIN siduo_ir_reward_fixture_tx.decisions d USING(order_id)
 WHERE d.status='recorded' AND NOT siduo_ir_reward_fixture_tx.same_control(a,d.buyer) AND NOT siduo_ir_reward_fixture_tx.same_control(a,d.seller);
 RETURN jsonb_build_object('state','review_only','entries',result,'payout_enabled',false);
END $$;
CREATE FUNCTION siduo_ir_review_qa_tx.payout_proof_ok(oid uuid, side_arg text, reviewer_arg text, reviewed_at_arg timestamptz) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM siduo_ir_review_qa_tx.proof p JOIN siduo_ir_review_qa_tx.identity i ON i.wallet=p.reviewer
 WHERE p.order_id=oid AND p.side=side_arg AND p.decision='approved' AND p.reviewer=reviewer_arg AND p.reviewed_at=reviewed_at_arg AND i.enabled AND siduo_ir_review_qa_tx.role_isolated(i.wallet) AND EXISTS(SELECT 1 FROM siduo_ir_review_qa_tx.gate g WHERE g.singleton AND g.login_enabled))
$$;


DO $qa$
DECLARE a text:='0x'||repeat('a',40);admin text:='0x'||repeat('7',40);buyer text:='0x'||repeat('9',40);seller text:='0x'||repeat('1',40);
 oid uuid:='12489f7e-8457-4371-9a27-35f137576af7';cid uuid:='e0000000-0000-4000-8000-000000000010';
 bid uuid:='00000000-0000-4000-8000-000000000009';sid uuid:='00000000-0000-4000-8000-000000000001';
 h text:=repeat('a',64);n uuid;c jsonb;v text;st timestamptz;denied bool;
BEGIN
 INSERT INTO siduo_ir_review_qa_tx.identity(wallet,granted_by) VALUES(a,admin);
 UPDATE siduo_ir_review_qa_tx.identity SET enabled=true,revision=revision+1 WHERE wallet=a;
 UPDATE siduo_ir_review_qa_tx.gate SET login_enabled=true,revision=revision+1 WHERE singleton;
 c:=siduo_ir_review_qa_tx.issue(a);n:=(c->>'nonce')::uuid;PERFORM siduo_ir_review_qa_tx.consume(a,n,h);
 INSERT INTO siduo_ir_campaign_fixture_tx.campaigns VALUES(cid,1,1);
 INSERT INTO siduo_ir_reward_fixture_tx.decisions VALUES(oid,cid,bid,sid,buyer,seller,'USDT',100000000000000000000,'0x'||repeat('b',64),'0x'||repeat('c',64),'0x'||repeat('d',64),'recorded','2026-12-31');
 INSERT INTO siduo_ir_reward_fixture_tx.eligible_fixture SELECT * FROM siduo_ir_reward_fixture_tx.decisions;
 INSERT INTO siduo_ir_reward_fixture_tx.entries(order_id,side,wallet,beneficiary,so_amount) VALUES(oid,'buyer',buyer,bid,1),(oid,'seller',seller,sid,1);
 INSERT INTO qa_ir_review_results VALUES('closed campaign returns empty queue',siduo_ir_review_qa_tx.queue(h)->>'state'='closed'),('closed review refused',siduo_ir_review_qa_tx.review(h,oid,'buyer','approved',true)='closed');
 UPDATE siduo_ir_reward_fixture_tx.gate SET enabled=true WHERE singleton;
 c:=siduo_ir_review_qa_tx.queue(h);INSERT INTO qa_ir_review_results VALUES('two pending entries only',jsonb_array_length(c->'entries')=2 AND c->>'payout_enabled'='false'),('no beneficiary internal ID',NOT ((c->'entries'->0) ? 'beneficiary')),('bad session cannot queue',siduo_ir_review_qa_tx.queue(repeat('b',64)) IS NULL),('bad session cannot review',siduo_ir_review_qa_tx.review(repeat('b',64),oid,'buyer','approved',true)='blocked'),('unknown side rejected',siduo_ir_review_qa_tx.review(h,oid,'bad','approved',true)='blocked'),('ownership attestation required',siduo_ir_review_qa_tx.review(h,oid,'buyer','approved',false)='blocked');
 UPDATE siduo_ir_reward_fixture_tx.eligible_fixture SET source_digest='0x'||repeat('e',64) WHERE order_id=oid;
 INSERT INTO qa_ir_review_results VALUES('changed eligibility digest denied',siduo_ir_review_qa_tx.review(h,oid,'buyer','approved',true)='ineligible');
 UPDATE siduo_ir_reward_fixture_tx.eligible_fixture SET source_digest='0x'||repeat('d',64) WHERE order_id=oid;
 v:=siduo_ir_review_qa_tx.review(h,oid,'buyer','approved',true);
 SELECT reviewed_at INTO st FROM siduo_ir_reward_fixture_tx.entries WHERE order_id=oid AND side='buyer';
 INSERT INTO qa_ir_review_results VALUES('exact independent approval',v='approved'),('review proof audit inserted',EXISTS(SELECT 1 FROM siduo_ir_review_qa_tx.proof WHERE order_id=oid AND side='buyer' AND reviewer=a AND decision='approved')),('proof gate accepts exact evidence',siduo_ir_review_qa_tx.payout_proof_ok(oid,'buyer',a,st)),('wrong actor proof rejected',NOT siduo_ir_review_qa_tx.payout_proof_ok(oid,'buyer',admin,st)),('wrong time proof rejected',NOT siduo_ir_review_qa_tx.payout_proof_ok(oid,'buyer',a,st+interval '1 second')),('wrong side proof rejected',NOT siduo_ir_review_qa_tx.payout_proof_ok(oid,'seller',a,st)),('second approval blocked',siduo_ir_review_qa_tx.review(h,oid,'buyer','approved',true)='already_processed');
 v:=siduo_ir_review_qa_tx.review(h,oid,'seller','rejected',false);INSERT INTO qa_ir_review_results VALUES('rejection records proof but no payout',v='rejected' AND NOT siduo_ir_review_qa_tx.payout_proof_ok(oid,'seller',a,(SELECT reviewed_at FROM siduo_ir_reward_fixture_tx.entries WHERE order_id=oid AND side='seller'))),('queue hides processed',jsonb_array_length(siduo_ir_review_qa_tx.queue(h)->'entries')=0);
 denied:=false;BEGIN UPDATE siduo_ir_review_qa_tx.proof SET decision='rejected' WHERE order_id=oid AND side='buyer';EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_ir_review_results VALUES('proof immutable',denied);
 UPDATE siduo_ir_review_qa_tx.gate SET login_enabled=false,revision=revision+1 WHERE singleton;
 INSERT INTO qa_ir_review_results VALUES('paused independent gate blocks proof',NOT siduo_ir_review_qa_tx.payout_proof_ok(oid,'buyer',a,st));
 UPDATE siduo_ir_review_qa_tx.gate SET login_enabled=true,revision=revision+1 WHERE singleton;
 UPDATE siduo_ir_review_qa_tx.identity SET enabled=false,revision=revision+1 WHERE wallet=a;
 INSERT INTO qa_ir_review_results VALUES('revoked reviewer no payout proof',NOT siduo_ir_review_qa_tx.payout_proof_ok(oid,'buyer',a,st));
END $qa$;
SELECT count(*) total,count(*) FILTER(WHERE ok) passed,json_agg(name) FILTER(WHERE ok IS DISTINCT FROM true) failures FROM qa_ir_review_results;
ROLLBACK;