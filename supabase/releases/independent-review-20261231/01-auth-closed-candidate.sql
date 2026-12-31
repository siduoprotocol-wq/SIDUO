-- UNDEPLOYED. Separate reviewer authentication only; default-closed, no identity rows.
CREATE SCHEMA siduo_independent_reward_review_v1;
REVOKE ALL ON SCHEMA siduo_independent_reward_review_v1 FROM PUBLIC,anon,authenticated;
CREATE TABLE siduo_independent_reward_review_v1.gate(singleton bool PRIMARY KEY DEFAULT true CHECK(singleton),login_enabled bool NOT NULL DEFAULT false,revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1));
INSERT INTO siduo_independent_reward_review_v1.gate DEFAULT VALUES;
CREATE TABLE siduo_independent_reward_review_v1.identity(
 wallet text PRIMARY KEY CHECK(wallet ~ '^0x[a-f0-9]{40}$'), enabled boolean NOT NULL DEFAULT false,
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1), granted_by text NOT NULL CHECK(granted_by ~ '^0x[a-f0-9]{40}$' AND granted_by<>wallet), created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE siduo_independent_reward_review_v1.challenge(
 nonce uuid PRIMARY KEY DEFAULT gen_random_uuid(), wallet text NOT NULL REFERENCES siduo_independent_reward_review_v1.identity(wallet),
 revision bigint NOT NULL, gate_revision bigint NOT NULL, issued_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 used_at timestamptz, CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '5 minutes')
);
CREATE INDEX independent_challenge_wallet ON siduo_independent_reward_review_v1.challenge(wallet,issued_at DESC);
CREATE TABLE siduo_independent_reward_review_v1.session(
 id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), token_hash text PRIMARY KEY CHECK(token_hash~'^[a-f0-9]{64}$'),
 wallet text NOT NULL REFERENCES siduo_independent_reward_review_v1.identity(wallet), revision bigint NOT NULL, gate_revision bigint NOT NULL,
 challenge_nonce uuid NOT NULL UNIQUE REFERENCES siduo_independent_reward_review_v1.challenge(nonce),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL, revoked_at timestamptz,
 CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes')
);
CREATE TABLE siduo_independent_reward_review_v1.proof(
 order_id uuid NOT NULL, side text NOT NULL CHECK(side IN ('buyer','seller')), decision text NOT NULL CHECK(decision IN ('approved','rejected')),
 reviewer text NOT NULL REFERENCES siduo_independent_reward_review_v1.identity(wallet),
 session_id uuid NOT NULL REFERENCES siduo_independent_reward_review_v1.session(id), reviewed_at timestamptz NOT NULL,
 PRIMARY KEY(order_id,side)
);
ALTER TABLE siduo_independent_reward_review_v1.gate ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_independent_reward_review_v1.identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_independent_reward_review_v1.challenge ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_independent_reward_review_v1.session ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_independent_reward_review_v1.proof ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA siduo_independent_reward_review_v1 FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION siduo_independent_reward_review_v1.role_isolated(a text) RETURNS boolean
LANGUAGE sql STABLE SET search_path TO pg_catalog AS $$
 SELECT a~'^0x[a-f0-9]{40}$'
 AND NOT EXISTS(SELECT 1 FROM public.admin_wallets w WHERE lower(w.wallet_address)=a)
 AND NOT EXISTS(SELECT 1 FROM public.registrations r WHERE lower(r.wallet_address)=a)
 AND NOT EXISTS(SELECT 1 FROM siduo_trade_rewards_v3.review_authorizations x WHERE x.wallet=a)
 AND NOT EXISTS(SELECT 1 FROM siduo_trade_rewards_v3.control_group_wallets x WHERE x.wallet=a)
$$;
CREATE FUNCTION siduo_independent_reward_review_v1.guard_gate() RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'REVIEWER_GATE_REVISION'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER independent_gate_revision BEFORE UPDATE OR DELETE ON siduo_independent_reward_review_v1.gate FOR EACH ROW EXECUTE FUNCTION siduo_independent_reward_review_v1.guard_gate();
CREATE FUNCTION siduo_independent_reward_review_v1.guard_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' OR (NEW.wallet,NEW.granted_by,NEW.created_at) IS DISTINCT FROM (OLD.wallet,OLD.granted_by,OLD.created_at)
 OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'REVIEWER_ROLE_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER independent_identity_revision BEFORE UPDATE OR DELETE ON siduo_independent_reward_review_v1.identity FOR EACH ROW EXECUTE FUNCTION siduo_independent_reward_review_v1.guard_identity();
CREATE FUNCTION siduo_independent_reward_review_v1.immutable_proof() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$ BEGIN RAISE EXCEPTION 'REVIEWER_PROOF_IMMUTABLE'; END $$;
CREATE TRIGGER independent_proof_history BEFORE UPDATE OR DELETE ON siduo_independent_reward_review_v1.proof FOR EACH ROW EXECUTE FUNCTION siduo_independent_reward_review_v1.immutable_proof();
CREATE FUNCTION siduo_independent_reward_review_v1.lock_identity(a text) RETURNS bigint
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE r bigint;
BEGIN
 PERFORM 1 FROM siduo_independent_reward_review_v1.gate WHERE singleton AND login_enabled FOR SHARE; IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT revision INTO r FROM siduo_independent_reward_review_v1.identity WHERE wallet=a AND enabled FOR SHARE;
 IF NOT FOUND OR siduo_independent_reward_review_v1.role_isolated(a) IS NOT TRUE THEN RETURN NULL; END IF;
 RETURN r;
END $$;
CREATE FUNCTION siduo_independent_reward_review_v1.message(n uuid,a text,e timestamptz) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path TO pg_catalog AS $$
 SELECT 'SIDUO 独立交易奖励审核登录 / Independent trade reward review sign-in' || chr(10) ||
 'Domain: https://siduoprotocol.com' || chr(10) || 'Scope: trade-reward-independent-review-v1' || chr(10) ||
 'Chain ID: 56' || chr(10) || 'Wallet: '||a||chr(10)||'Nonce: '||n::text||chr(10)||
 'Expires (UTC epoch seconds): '||floor(extract(epoch from e))::bigint::text||chr(10)||
 'Sign-in only. No transaction, approval, token transfer, allowance, custody or administrator permission.'
$$;
CREATE FUNCTION siduo_independent_reward_review_v1.issue(a text) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE rev bigint;grev bigint;c siduo_independent_reward_review_v1.challenge%ROWTYPE;ts timestamptz:=clock_timestamp();
BEGIN
 rev:=siduo_independent_reward_review_v1.lock_identity(a); IF rev IS NULL THEN RETURN NULL;END IF;
 SELECT revision INTO grev FROM siduo_independent_reward_review_v1.gate WHERE singleton;
 PERFORM pg_advisory_xact_lock(hashtextextended('siduo-independent-review:'||a,0));
 SELECT * INTO c FROM siduo_independent_reward_review_v1.challenge WHERE wallet=a AND revision=rev AND gate_revision=grev AND used_at IS NULL AND expires_at>ts ORDER BY issued_at DESC LIMIT 1;
 IF NOT FOUND THEN
  IF (SELECT count(*) FROM siduo_independent_reward_review_v1.challenge WHERE wallet=a AND issued_at>ts-interval '1 hour')>=5 THEN RETURN NULL;END IF;
  INSERT INTO siduo_independent_reward_review_v1.challenge(wallet,revision,gate_revision,issued_at,expires_at) VALUES(a,rev,grev,ts,ts+interval '5 minutes') RETURNING * INTO c;
 END IF;
 RETURN jsonb_build_object('nonce',c.nonce,'message',siduo_independent_reward_review_v1.message(c.nonce,a,c.expires_at),'expires_at',c.expires_at);
END $$;
CREATE FUNCTION siduo_independent_reward_review_v1.challenge_read(a text,n uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE rev bigint;grev bigint;c siduo_independent_reward_review_v1.challenge%ROWTYPE;
BEGIN
 rev:=siduo_independent_reward_review_v1.lock_identity(a); IF rev IS NULL THEN RETURN NULL;END IF;
 SELECT revision INTO grev FROM siduo_independent_reward_review_v1.gate WHERE singleton;
 SELECT * INTO c FROM siduo_independent_reward_review_v1.challenge WHERE nonce=n AND wallet=a AND revision=rev AND gate_revision=grev AND used_at IS NULL AND expires_at>clock_timestamp();
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('nonce',c.nonce,'message',siduo_independent_reward_review_v1.message(n,a,c.expires_at),'expires_at',c.expires_at);
END $$;
-- Only the independently authenticated Edge service can invoke consume after EIP-191 recovery;
-- never expose this function to a browser, never accept a client-provided verification boolean.
CREATE FUNCTION siduo_independent_reward_review_v1.consume(a text,n uuid,h text) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE rev bigint;grev bigint;s siduo_independent_reward_review_v1.session%ROWTYPE;ts timestamptz:=clock_timestamp();
BEGIN
 IF h IS NULL OR h!~'^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
 rev:=siduo_independent_reward_review_v1.lock_identity(a); IF rev IS NULL THEN RETURN NULL;END IF;
 SELECT revision INTO grev FROM siduo_independent_reward_review_v1.gate WHERE singleton;
 UPDATE siduo_independent_reward_review_v1.challenge SET used_at=ts WHERE nonce=n AND wallet=a AND revision=rev AND gate_revision=grev AND used_at IS NULL AND expires_at>ts;
 IF NOT FOUND THEN RETURN NULL;END IF;
 INSERT INTO siduo_independent_reward_review_v1.session(wallet,revision,gate_revision,challenge_nonce,token_hash,issued_at,expires_at) VALUES(a,rev,grev,n,h,ts,ts+interval '15 minutes') RETURNING * INTO s;
 RETURN jsonb_build_object('actor',a,'expires_at',s.expires_at);
EXCEPTION WHEN unique_violation THEN RETURN NULL;
END $$;
CREATE FUNCTION siduo_independent_reward_review_v1.authenticate(h text) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE s siduo_independent_reward_review_v1.session%ROWTYPE;rev bigint;grev bigint;
BEGIN
 IF h IS NULL OR h!~'^[a-f0-9]{64}$' THEN RETURN NULL;END IF;
 SELECT * INTO s FROM siduo_independent_reward_review_v1.session WHERE token_hash=h AND revoked_at IS NULL AND expires_at>clock_timestamp();
 IF NOT FOUND THEN RETURN NULL; END IF;
 rev:=siduo_independent_reward_review_v1.lock_identity(s.wallet);IF rev IS NULL OR rev<>s.revision THEN RETURN NULL;END IF;
 SELECT revision INTO grev FROM siduo_independent_reward_review_v1.gate WHERE singleton;
 IF s.gate_revision<>grev THEN RETURN NULL; END IF;
 SELECT * INTO s FROM siduo_independent_reward_review_v1.session WHERE token_hash=h AND revoked_at IS NULL AND expires_at>clock_timestamp() AND revision=rev AND gate_revision=grev FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('actor',s.wallet,'session_id',s.id,'expires_at',s.expires_at);
END $$;
CREATE FUNCTION siduo_independent_reward_review_v1.logout(h text) RETURNS boolean
LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 UPDATE siduo_independent_reward_review_v1.session SET revoked_at=clock_timestamp() WHERE token_hash=h AND revoked_at IS NULL;RETURN FOUND;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA siduo_independent_reward_review_v1 FROM PUBLIC,anon,authenticated,service_role;
