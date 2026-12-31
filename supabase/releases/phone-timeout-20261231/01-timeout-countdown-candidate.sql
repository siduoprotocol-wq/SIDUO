-- CLOSED candidate only. Countdown and honest readiness state, NOT a payment/settlement action.
-- Existing contracts require actual buyer DeliveryAccepted; do not synthesize that event.
CREATE SCHEMA siduo_phone_timeout_closed_v1;
REVOKE ALL ON SCHEMA siduo_phone_timeout_closed_v1 FROM PUBLIC,anon,authenticated;
CREATE TABLE siduo_phone_timeout_closed_v1.policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 notice_enabled boolean NOT NULL DEFAULT false, timeout_enabled boolean NOT NULL DEFAULT false,
 window_seconds int NOT NULL DEFAULT 172800 CHECK(window_seconds BETWEEN 86400 AND 604800),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0)
);
INSERT INTO siduo_phone_timeout_closed_v1.policy DEFAULT VALUES;
CREATE TABLE siduo_phone_timeout_closed_v1.notice(
 order_id uuid PRIMARY KEY, mode text NOT NULL CHECK(mode IN('ordinary','mixed')),
 buyer text NOT NULL CHECK(buyer~'^0x[a-f0-9]{40}$'),seller text NOT NULL CHECK(seller~'^0x[a-f0-9]{40}$' AND seller<>buyer),
 claim_id uuid NOT NULL, delivery_digest text NOT NULL CHECK(delivery_digest~'^0x[a-f0-9]{64}$'),
 provider_fingerprint text NOT NULL CHECK(provider_fingerprint~'^[a-f0-9]{64}$'),
 proof_at timestamptz NOT NULL, posted_at timestamptz NOT NULL, due_at timestamptz NOT NULL,
 policy_revision bigint NOT NULL, window_seconds int NOT NULL CHECK(window_seconds BETWEEN 86400 AND 604800),
 CHECK(posted_at>=proof_at AND due_at=posted_at+make_interval(secs=>window_seconds))
);
ALTER TABLE siduo_phone_timeout_closed_v1.policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE siduo_phone_timeout_closed_v1.notice ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA siduo_phone_timeout_closed_v1 FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE siduo_phone_timeout_closed_v1.consent (
 buyer text NOT NULL CHECK(buyer~'^0x[a-f0-9]{40}$'), request_id uuid NOT NULL, listing_id uuid NOT NULL,
 policy_revision bigint NOT NULL, window_seconds int NOT NULL CHECK(window_seconds BETWEEN 86400 AND 604800),
 accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(buyer,request_id)
);
ALTER TABLE siduo_phone_timeout_closed_v1.consent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_phone_timeout_closed_v1.consent FROM PUBLIC,anon,authenticated,service_role;
-- An authenticated buyer explicitly accepts the disclosed timer BEFORE creating the new order.
-- A later policy change never rewrites this frozen duration or retroactively enrolls old orders.
CREATE FUNCTION siduo_phone_timeout_closed_v1.accept_terms(a text,req uuid,li uuid,rev bigint,seconds int) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE p siduo_phone_timeout_closed_v1.policy%ROWTYPE; b siduo_order_recipient_v1.binding%ROWTYPE;c siduo_phone_timeout_closed_v1.consent%ROWTYPE;
BEGIN
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) THEN RETURN false;END IF;
 SELECT * INTO c FROM siduo_phone_timeout_closed_v1.consent WHERE buyer=a AND request_id=req;
 IF FOUND THEN RETURN (c.listing_id,c.policy_revision,c.window_seconds) IS NOT DISTINCT FROM(li,rev,seconds); END IF;
 SELECT * INTO p FROM siduo_phone_timeout_closed_v1.policy WHERE singleton AND notice_enabled AND timeout_enabled FOR SHARE;
 IF NOT FOUND OR (p.revision,p.window_seconds) IS DISTINCT FROM(rev,seconds) THEN RETURN false;END IF;
 SELECT * INTO b FROM siduo_order_recipient_v1.binding WHERE buyer=a AND request_id=req AND listing_id=li AND kind='recharge' AND terms->>'targetKind'='phone' AND order_id IS NULL AND expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 INSERT INTO siduo_phone_timeout_closed_v1.consent(buyer,request_id,listing_id,policy_revision,window_seconds) VALUES(a,req,li,rev,seconds) ON CONFLICT DO NOTHING;
 SELECT * INTO c FROM siduo_phone_timeout_closed_v1.consent WHERE buyer=a AND request_id=req;
 RETURN (c.listing_id,c.policy_revision,c.window_seconds) IS NOT DISTINCT FROM(li,rev,seconds);
END $$;
CREATE FUNCTION siduo_phone_timeout_closed_v1.immutable_notice() RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN RAISE EXCEPTION 'TIMEOUT_NOTICE_IMMUTABLE';END $$;
CREATE TRIGGER phone_notice_history BEFORE UPDATE OR DELETE ON siduo_phone_timeout_closed_v1.notice FOR EACH ROW EXECUTE FUNCTION siduo_phone_timeout_closed_v1.immutable_notice();
CREATE TRIGGER phone_consent_history BEFORE UPDATE OR DELETE ON siduo_phone_timeout_closed_v1.consent FOR EACH ROW EXECUTE FUNCTION siduo_phone_timeout_closed_v1.immutable_notice();
-- Pure fail-closed classification, separate from actual buyer receipt and actual settlement.
CREATE FUNCTION siduo_phone_timeout_closed_v1.classify(at_time timestamptz,proof boolean,posted boolean,due timestamptz,paid boolean,terminal boolean,refund boolean,delivered boolean,accepted boolean,disputed boolean,aftersale_available boolean,timeout_enabled boolean)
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
CREATE FUNCTION siduo_phone_timeout_closed_v1.post_from_delivery()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE b siduo_order_recipient_v1.binding%ROWTYPE; f siduo_order_recipient_v1.fulfillment%ROWTYPE;p siduo_phone_timeout_closed_v1.policy%ROWTYPE;
 d text;at_time timestamptz;mode_arg text; c siduo_phone_timeout_closed_v1.consent%ROWTYPE;
BEGIN
 IF TG_TABLE_SCHEMA='siduo_multi_asset_invoice_closed' THEN mode_arg:='ordinary';d:=to_jsonb(NEW)->>'delivery_digest';
 ELSIF TG_TABLE_SCHEMA='siduo_mixed_credit_candidate_v4' THEN mode_arg:='mixed';d:=to_jsonb(NEW)->>'digest'; ELSE RETURN NEW;END IF;
 SELECT * INTO p FROM siduo_phone_timeout_closed_v1.policy WHERE singleton AND notice_enabled FOR SHARE;
 IF NOT FOUND THEN RETURN NEW;END IF;
 SELECT * INTO b FROM siduo_order_recipient_v1.binding WHERE order_id=NEW.order_id AND mode=mode_arg AND kind='recharge' AND terms->>'targetKind'='phone' FOR SHARE;
 IF NOT FOUND THEN RETURN NEW;END IF;
 SELECT * INTO c FROM siduo_phone_timeout_closed_v1.consent WHERE buyer=b.buyer AND request_id=b.request_id AND listing_id=b.listing_id AND accepted_at<=b.bound_at;
 IF NOT FOUND THEN RETURN NEW;END IF;
 SELECT * INTO f FROM siduo_order_recipient_v1.fulfillment WHERE order_id=NEW.order_id AND seller=NEW.seller AND completed_at IS NOT NULL AND provider_fingerprint IS NOT NULL AND proof_iv IS NOT NULL AND proof_ciphertext IS NOT NULL FOR SHARE;
 IF NOT FOUND OR b.seller<>f.seller OR d IS NULL OR d!~'^0x[a-f0-9]{64}$' THEN RETURN NEW;END IF;
 -- A buyer-visible order notice is posted atomically with declared service fulfillment.
 -- Its posting is NOT a claim the buyer read it. UI must disclose timer before purchase.
 at_time:=greatest(clock_timestamp(),f.completed_at,NEW.declared_at);
 INSERT INTO siduo_phone_timeout_closed_v1.notice(order_id,mode,buyer,seller,claim_id,delivery_digest,provider_fingerprint,proof_at,posted_at,due_at,policy_revision,window_seconds)
 VALUES(NEW.order_id,mode_arg,b.buyer,b.seller,f.claim_id,d,f.provider_fingerprint,f.completed_at,at_time,at_time+make_interval(secs=>c.window_seconds),c.policy_revision,c.window_seconds)
 ON CONFLICT(order_id) DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER phone_timeout_notice_ordinary AFTER INSERT ON siduo_multi_asset_invoice_closed.seller_delivery FOR EACH ROW EXECUTE FUNCTION siduo_phone_timeout_closed_v1.post_from_delivery();
CREATE TRIGGER phone_timeout_notice_mixed AFTER INSERT ON siduo_mixed_credit_candidate_v4.seller_delivery FOR EACH ROW EXECUTE FUNCTION siduo_phone_timeout_closed_v1.post_from_delivery();
CREATE FUNCTION siduo_phone_timeout_closed_v1.status_for(a text,oid uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE b siduo_order_recipient_v1.binding%ROWTYPE;n siduo_phone_timeout_closed_v1.notice%ROWTYPE; f siduo_order_recipient_v1.fulfillment%ROWTYPE;access jsonb;
 accepted boolean;disputed boolean;dispute_available boolean;enabled boolean;proof_ok boolean;posted boolean;st text;
BEGIN
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) THEN RETURN NULL;END IF;
 SELECT * INTO b FROM siduo_order_recipient_v1.binding WHERE order_id=oid AND kind='recharge' AND terms->>'targetKind'='phone' AND a IN(buyer,seller);
 IF NOT FOUND THEN RETURN NULL;END IF;
 access:=siduo_order_recipient_v1.order_access(oid);IF access IS NULL THEN RETURN NULL;END IF;
 SELECT * INTO n FROM siduo_phone_timeout_closed_v1.notice WHERE order_id=oid AND mode=b.mode AND buyer=b.buyer AND seller=b.seller;
 posted:=FOUND;
 SELECT * INTO f FROM siduo_order_recipient_v1.fulfillment WHERE order_id=oid AND seller=b.seller AND completed_at IS NOT NULL AND proof_iv IS NOT NULL AND proof_ciphertext IS NOT NULL AND provider_fingerprint IS NOT NULL;
 proof_ok:=FOUND;
 IF proof_ok AND posted THEN proof_ok:=(n.claim_id,n.provider_fingerprint,n.proof_at) IS NOT DISTINCT FROM(f.claim_id,f.provider_fingerprint,f.completed_at); END IF;
 IF b.mode='ordinary' THEN
  accepted:=EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.lifecycle_receipt WHERE order_id=oid AND kind IN('delivery_accepted','delivery_reviewed'));
  IF posted THEN proof_ok:=proof_ok AND EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.seller_delivery WHERE order_id=oid AND seller=b.seller AND delivery_digest=n.delivery_digest);END IF;
 ELSE
  accepted:=EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.events WHERE order_id=oid AND kind='received');
  IF posted THEN proof_ok:=proof_ok AND EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.seller_delivery WHERE order_id=oid AND seller=b.seller AND digest=n.delivery_digest);END IF;
 END IF;
 -- Any dispute history blocks automatic processing until explicit manual resolution,
 -- including withdrawn/closed cases. Never equate support ticket closure with payout authorization.
 disputed:=EXISTS(SELECT 1 FROM siduo_aftersale_v1.cases WHERE order_id=oid AND mode=b.mode);
 dispute_available:=EXISTS(SELECT 1 FROM siduo_aftersale_v1.gate g WHERE g.singleton AND g.enabled);
 enabled:=EXISTS(SELECT 1 FROM siduo_phone_timeout_closed_v1.policy WHERE singleton AND notice_enabled AND timeout_enabled);
 st:=siduo_phone_timeout_closed_v1.classify(clock_timestamp(),proof_ok,posted,n.due_at,(access->>'paid')::boolean,(access->>'terminal')::boolean,(access->>'refund')::boolean,(access->>'delivered')::boolean,accepted,disputed,dispute_available,enabled);
 RETURN jsonb_build_object('state',st,'orderId',oid,'mode',b.mode,'postedAt',n.posted_at,'dueAt',n.due_at,'windowSeconds',n.window_seconds,
 'settlementAuthorized',false,'automaticPaymentEnabled',false);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA siduo_phone_timeout_closed_v1 FROM PUBLIC,anon,authenticated,service_role;
-- No public browser RPC, no worker, no synthetic delivery_accepted, no financial action.
