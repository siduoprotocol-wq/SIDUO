BEGIN;
CREATE TEMP TABLE qa_old_review_roles(wallet text PRIMARY KEY);
CREATE TEMP TABLE qa_control_wallets(wallet text PRIMARY KEY);
CREATE TEMP TABLE qa_ir_results(name text,ok bool);
-- UNDEPLOYED. Separate reviewer authentication only; default-closed, no identity rows.
CREATE SCHEMA siduo_independent_review_qa_tx;
REVOKE ALL ON SCHEMA siduo_independent_review_qa_tx FROM PUBLIC,anon,authenticated;
CREATE TABLE siduo_independent_review_qa_tx.gate(singleton bool PRIMARY KEY DEFAULT true CHECK(singleton),login_enabled bool NOT NULL DEFAULT false,revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1));
INSERT INTO siduo_independent_review_qa_tx.gate DEFAULT VALUES;
CREATE TABLE siduo_independent_review_qa_tx.identity(
 wallet text PRIMARY KEY CHECK(wallet ~ '^0x[a-f0-9]{40}$'), enabled boolean NOT NULL DEFAULT false,
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1), granted_by text NOT NULL CHECK(granted_by ~ '^0x[a-f0-9]{40}$' AND granted_by<>wallet), created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE siduo_independent_review_qa_tx.challenge(
 nonce uuid PRIMARY KEY DEFAULT gen_random_uuid(), wallet text NOT NULL REFERENCES siduo_independent_review_qa_tx.identity(wallet),
 revision bigint NOT NULL, gate_revision bigint NOT NULL, issued_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 used_at timestamptz, CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '5 minutes')
);
CREATE INDEX independent_challenge_wallet ON siduo_independent_review_qa_tx.challenge(wallet,issued_at DESC);
CREATE TABLE siduo_independent_review_qa_tx.session(
 id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), token_hash text PRIMARY KEY CHECK(token_hash~'^[a-f0-9]{64}$'),
 wallet text NOT NULL REFERENCES siduo_independent_review_qa_tx.identity(wallet), revision bigint NOT NULL, gate_revision bigint NOT NULL,
 challenge_nonce uuid NOT NULL UNIQUE REFERENCES siduo_independent_review_qa_tx.challenge(nonce),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL, revoked_at timestamptz,
 CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes')
);
CREATE TABLE siduo_independent_review_qa_tx.proof(
 order_id uuid NOT NULL, side text NOT NULL CHECK(side IN ('buyer','seller')), decision text NOT NULL CHECK(decision IN ('approved','rejected')),
 reviewer text NOT NULL REFERENCES siduo_independent_review_qa_tx.identity(wallet),
 session_id uuid NOT NULL REFERENCES siduo_independent_review_qa_tx.session(id), reviewed_at timestamptz NOT NULL,
 PRIMARY KEY(order_id,side)
);
ALTER TABLE siduo_independent_review_qa_tx.gate ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_independent_review_qa_tx.identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_independent_review_qa_tx.challenge ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_independent_review_qa_tx.session ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_independent_review_qa_tx.proof ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA siduo_independent_review_qa_tx FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION siduo_independent_review_qa_tx.role_isolated(a text) RETURNS boolean
LANGUAGE sql STABLE SET search_path TO pg_catalog AS $$
 SELECT a~'^0x[a-f0-9]{40}$'
 AND NOT EXISTS(SELECT 1 FROM siduo_recqa_core_20261230.admin_wallets w WHERE lower(w.wallet_address)=a)
 AND NOT EXISTS(SELECT 1 FROM siduo_recqa_core_20261230.registrations r WHERE lower(r.wallet_address)=a)
 AND NOT EXISTS(SELECT 1 FROM pg_temp.qa_old_review_roles x WHERE x.wallet=a)
 AND NOT EXISTS(SELECT 1 FROM pg_temp.qa_control_wallets x WHERE x.wallet=a)
$$;
CREATE FUNCTION siduo_independent_review_qa_tx.guard_gate() RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'REVIEWER_GATE_REVISION'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER independent_gate_revision BEFORE UPDATE OR DELETE ON siduo_independent_review_qa_tx.gate FOR EACH ROW EXECUTE FUNCTION siduo_independent_review_qa_tx.guard_gate();
CREATE FUNCTION siduo_independent_review_qa_tx.guard_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' OR (NEW.wallet,NEW.granted_by,NEW.created_at) IS DISTINCT FROM (OLD.wallet,OLD.granted_by,OLD.created_at)
 OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'REVIEWER_ROLE_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER independent_identity_revision BEFORE UPDATE OR DELETE ON siduo_independent_review_qa_tx.identity FOR EACH ROW EXECUTE FUNCTION siduo_independent_review_qa_tx.guard_identity();
CREATE FUNCTION siduo_independent_review_qa_tx.immutable_proof() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$ BEGIN RAISE EXCEPTION 'REVIEWER_PROOF_IMMUTABLE'; END $$;
CREATE TRIGGER independent_proof_history BEFORE UPDATE OR DELETE ON siduo_independent_review_qa_tx.proof FOR EACH ROW EXECUTE FUNCTION siduo_independent_review_qa_tx.immutable_proof();
CREATE FUNCTION siduo_independent_review_qa_tx.lock_identity(a text) RETURNS bigint
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE r bigint;
BEGIN
 PERFORM 1 FROM siduo_independent_review_qa_tx.gate WHERE singleton AND login_enabled FOR SHARE; IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT revision INTO r FROM siduo_independent_review_qa_tx.identity WHERE wallet=a AND enabled FOR SHARE;
 IF NOT FOUND OR siduo_independent_review_qa_tx.role_isolated(a) IS NOT TRUE THEN RETURN NULL; END IF;
 RETURN r;
END $$;
CREATE FUNCTION siduo_independent_review_qa_tx.message(n uuid,a text,e timestamptz) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path TO pg_catalog AS $$
 SELECT 'SIDUO 独立交易奖励审核登录 / Independent trade reward review sign-in' || chr(10) ||
 'Domain: https://siduoprotocol.com' || chr(10) || 'Scope: trade-reward-independent-review-v1' || chr(10) ||
 'Chain ID: 56' || chr(10) || 'Wallet: '||a||chr(10)||'Nonce: '||n::text||chr(10)||
 'Expires (UTC epoch seconds): '||floor(extract(epoch from e))::bigint::text||chr(10)||
 'Sign-in only. No transaction, approval, token transfer, allowance, custody or administrator permission.'
$$;
CREATE FUNCTION siduo_independent_review_qa_tx.issue(a text) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE rev bigint;grev bigint;c siduo_independent_review_qa_tx.challenge%ROWTYPE;ts timestamptz:=clock_timestamp();
BEGIN
 rev:=siduo_independent_review_qa_tx.lock_identity(a); IF rev IS NULL THEN RETURN NULL;END IF;
 SELECT revision INTO grev FROM siduo_independent_review_qa_tx.gate WHERE singleton;
 PERFORM pg_advisory_xact_lock(hashtextextended('siduo-independent-review:'||a,0));
 SELECT * INTO c FROM siduo_independent_review_qa_tx.challenge WHERE wallet=a AND revision=rev AND gate_revision=grev AND used_at IS NULL AND expires_at>ts ORDER BY issued_at DESC LIMIT 1;
 IF NOT FOUND THEN
  IF (SELECT count(*) FROM siduo_independent_review_qa_tx.challenge WHERE wallet=a AND issued_at>ts-interval '1 hour')>=5 THEN RETURN NULL;END IF;
  INSERT INTO siduo_independent_review_qa_tx.challenge(wallet,revision,gate_revision,issued_at,expires_at) VALUES(a,rev,grev,ts,ts+interval '5 minutes') RETURNING * INTO c;
 END IF;
 RETURN jsonb_build_object('nonce',c.nonce,'message',siduo_independent_review_qa_tx.message(c.nonce,a,c.expires_at),'expires_at',c.expires_at);
END $$;
CREATE FUNCTION siduo_independent_review_qa_tx.challenge_read(a text,n uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE rev bigint;grev bigint;c siduo_independent_review_qa_tx.challenge%ROWTYPE;
BEGIN
 rev:=siduo_independent_review_qa_tx.lock_identity(a); IF rev IS NULL THEN RETURN NULL;END IF;
 SELECT revision INTO grev FROM siduo_independent_review_qa_tx.gate WHERE singleton;
 SELECT * INTO c FROM siduo_independent_review_qa_tx.challenge WHERE nonce=n AND wallet=a AND revision=rev AND gate_revision=grev AND used_at IS NULL AND expires_at>clock_timestamp();
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('nonce',c.nonce,'message',siduo_independent_review_qa_tx.message(n,a,c.expires_at),'expires_at',c.expires_at);
END $$;
-- Only the independently authenticated Edge service can invoke consume after EIP-191 recovery;
-- never expose this function to a browser, never accept a client-provided verification boolean.
CREATE FUNCTION siduo_independent_review_qa_tx.consume(a text,n uuid,h text) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE rev bigint;grev bigint;s siduo_independent_review_qa_tx.session%ROWTYPE;ts timestamptz:=clock_timestamp();
BEGIN
 IF h IS NULL OR h!~'^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
 rev:=siduo_independent_review_qa_tx.lock_identity(a); IF rev IS NULL THEN RETURN NULL;END IF;
 SELECT revision INTO grev FROM siduo_independent_review_qa_tx.gate WHERE singleton;
 UPDATE siduo_independent_review_qa_tx.challenge SET used_at=ts WHERE nonce=n AND wallet=a AND revision=rev AND gate_revision=grev AND used_at IS NULL AND expires_at>ts;
 IF NOT FOUND THEN RETURN NULL;END IF;
 INSERT INTO siduo_independent_review_qa_tx.session(wallet,revision,gate_revision,challenge_nonce,token_hash,issued_at,expires_at) VALUES(a,rev,grev,n,h,ts,ts+interval '15 minutes') RETURNING * INTO s;
 RETURN jsonb_build_object('actor',a,'expires_at',s.expires_at);
EXCEPTION WHEN unique_violation THEN RETURN NULL;
END $$;
CREATE FUNCTION siduo_independent_review_qa_tx.authenticate(h text) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE s siduo_independent_review_qa_tx.session%ROWTYPE;rev bigint;grev bigint;
BEGIN
 IF h IS NULL OR h!~'^[a-f0-9]{64}$' THEN RETURN NULL;END IF;
 SELECT * INTO s FROM siduo_independent_review_qa_tx.session WHERE token_hash=h AND revoked_at IS NULL AND expires_at>clock_timestamp();
 IF NOT FOUND THEN RETURN NULL; END IF;
 rev:=siduo_independent_review_qa_tx.lock_identity(s.wallet);IF rev IS NULL OR rev<>s.revision THEN RETURN NULL;END IF;
 SELECT revision INTO grev FROM siduo_independent_review_qa_tx.gate WHERE singleton;
 IF s.gate_revision<>grev THEN RETURN NULL; END IF;
 SELECT * INTO s FROM siduo_independent_review_qa_tx.session WHERE token_hash=h AND revoked_at IS NULL AND expires_at>clock_timestamp() AND revision=rev AND gate_revision=grev FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('actor',s.wallet,'session_id',s.id,'expires_at',s.expires_at);
END $$;
CREATE FUNCTION siduo_independent_review_qa_tx.logout(h text) RETURNS boolean
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 UPDATE siduo_independent_review_qa_tx.session SET revoked_at=clock_timestamp() WHERE token_hash=h AND revoked_at IS NULL;RETURN FOUND;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA siduo_independent_review_qa_tx FROM PUBLIC,anon,authenticated,service_role;

DO $qa$
DECLARE a text:='0x'||repeat('a',40);m text:='0x'||repeat('1',40);admin text:='0x'||repeat('7',40);outside text:='0x'||repeat('c',40);other text:='0x'||repeat('d',40);
 h text:=repeat('a',64);h2 text:=repeat('b',64);h3 text:=repeat('c',64);h4 text:=repeat('d',64);
 c jsonb; c2 jsonb;n uuid;new_n uuid;denied bool; ts timestamptz:=clock_timestamp();
BEGIN
 INSERT INTO siduo_independent_review_qa_tx.identity(wallet,granted_by) VALUES(a,admin),(m,admin),(outside,admin),(other,admin);
 INSERT INTO qa_ir_results VALUES('default login disabled',siduo_independent_review_qa_tx.issue(a) IS NULL),('review role no admin record',siduo_independent_review_qa_tx.role_isolated(a)),('member cannot be reviewer',NOT siduo_independent_review_qa_tx.role_isolated(m)),('admin cannot be reviewer',NOT siduo_independent_review_qa_tx.role_isolated(admin));
 UPDATE siduo_independent_review_qa_tx.gate SET login_enabled=true,revision=revision+1 WHERE singleton;
 INSERT INTO qa_ir_results VALUES('unenabled identity blocked',siduo_independent_review_qa_tx.issue(a) IS NULL);
 UPDATE siduo_independent_review_qa_tx.identity SET enabled=true,revision=revision+1 WHERE wallet IN(a,m,outside,other);
 INSERT INTO qa_ir_results VALUES('registered member still blocked',siduo_independent_review_qa_tx.issue(m) IS NULL);
 INSERT INTO qa_old_review_roles VALUES(outside);
 INSERT INTO qa_control_wallets VALUES(other);
 INSERT INTO qa_ir_results VALUES('legacy reviewer blocked',siduo_independent_review_qa_tx.issue(outside) IS NULL),('grouped wallet blocked',siduo_independent_review_qa_tx.issue(other) IS NULL);
 c:=siduo_independent_review_qa_tx.issue(a);n:=(c->>'nonce')::uuid;c2:=siduo_independent_review_qa_tx.issue(a);
 INSERT INTO qa_ir_results VALUES('challenge issued',n IS NOT NULL),('one live challenge reused',c=c2),('message domain',position('https://siduoprotocol.com' in c->>'message')>0),('message scope and no transactions',position('trade-reward-independent-review-v1' in c->>'message')>0 and position('No transaction' in c->>'message')>0),('challenge exact',siduo_independent_review_qa_tx.challenge_read(a,n)=c),('challenge wrong actor',siduo_independent_review_qa_tx.challenge_read(outside,n) IS NULL),('challenge wrong nonce',siduo_independent_review_qa_tx.challenge_read(a,gen_random_uuid()) IS NULL);
 INSERT INTO qa_ir_results VALUES('bad session hash denied',siduo_independent_review_qa_tx.consume(a,n,'bad') IS NULL),('nonce wrong actor denied',siduo_independent_review_qa_tx.consume(outside,n,h) IS NULL);
 c2:=siduo_independent_review_qa_tx.consume(a,n,h);INSERT INTO qa_ir_results VALUES('verified-service consume creates scoped session',c2->>'actor'=a),('challenge consumed once',siduo_independent_review_qa_tx.consume(a,n,h2) IS NULL),('consumed challenge unreadable',siduo_independent_review_qa_tx.challenge_read(a,n) IS NULL),('session interpreted on server',siduo_independent_review_qa_tx.authenticate(h)->>'actor'=a),('other token denied',siduo_independent_review_qa_tx.authenticate(h2) IS NULL);
 UPDATE siduo_independent_review_qa_tx.gate SET login_enabled=false,revision=revision+1 WHERE singleton;
 INSERT INTO qa_ir_results VALUES('gate pause kills token',siduo_independent_review_qa_tx.authenticate(h) IS NULL);
 UPDATE siduo_independent_review_qa_tx.gate SET login_enabled=true,revision=revision+1 WHERE singleton;
 INSERT INTO qa_ir_results VALUES('reopen cannot revive token',siduo_independent_review_qa_tx.authenticate(h) IS NULL);
 c2:=siduo_independent_review_qa_tx.issue(a);new_n:=(c2->>'nonce')::uuid;
 INSERT INTO qa_ir_results VALUES('new nonce after reopen',new_n<>n),('new token created',siduo_independent_review_qa_tx.consume(a,new_n,h2)->>'actor'=a),('new session works',siduo_independent_review_qa_tx.authenticate(h2)->>'actor'=a);
 INSERT INTO qa_ir_results VALUES('logout',siduo_independent_review_qa_tx.logout(h2)),('logout revoked',siduo_independent_review_qa_tx.authenticate(h2) IS NULL);
 c2:=siduo_independent_review_qa_tx.issue(a);new_n:=(c2->>'nonce')::uuid;
 INSERT INTO qa_ir_results VALUES('third session',siduo_independent_review_qa_tx.consume(a,new_n,h3)->>'actor'=a);
 UPDATE siduo_independent_review_qa_tx.identity SET enabled=false,revision=revision+1 WHERE wallet=a;
 INSERT INTO qa_ir_results VALUES('identity revocation',siduo_independent_review_qa_tx.authenticate(h3) IS NULL);
 UPDATE siduo_independent_review_qa_tx.identity SET enabled=true,revision=revision+1 WHERE wallet=a;
 INSERT INTO qa_ir_results VALUES('reenable cannot revive',siduo_independent_review_qa_tx.authenticate(h3) IS NULL);
 c2:=siduo_independent_review_qa_tx.issue(a);new_n:=(c2->>'nonce')::uuid;
 INSERT INTO qa_ir_results VALUES('fourth token',siduo_independent_review_qa_tx.consume(a,new_n,h4)->>'actor'=a);
 INSERT INTO qa_control_wallets VALUES(a);
 INSERT INTO qa_ir_results VALUES('new conflict revokes access',siduo_independent_review_qa_tx.authenticate(h4) IS NULL),('conflict means cannot issue',siduo_independent_review_qa_tx.issue(a) IS NULL);
 denied:=false;BEGIN UPDATE siduo_independent_review_qa_tx.identity SET enabled=false WHERE wallet=a;EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_ir_results VALUES('identity needs revision step',denied);
 denied:=false;BEGIN DELETE FROM siduo_independent_review_qa_tx.identity WHERE wallet=a;EXCEPTION WHEN OTHERS THEN denied:=true;END;INSERT INTO qa_ir_results VALUES('cannot delete identity history',denied);
 INSERT INTO qa_ir_results VALUES('no anonymous schema usage',NOT has_schema_privilege('anon','siduo_independent_review_qa_tx','USAGE')),('no authenticated session read',NOT has_table_privilege('authenticated','siduo_independent_review_qa_tx.session','SELECT')),('no service direct access to digests',NOT has_table_privilege('service_role','siduo_independent_review_qa_tx.session','SELECT'));
END $qa$;
SELECT count(*) total,count(*) FILTER(WHERE ok) passed,jsonb_agg(name) FILTER(WHERE ok IS DISTINCT FROM true) failures FROM qa_ir_results;ROLLBACK;