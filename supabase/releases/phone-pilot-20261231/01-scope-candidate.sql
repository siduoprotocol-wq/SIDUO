-- Closed candidate: do not run against formal site without separate approval.
-- No real wallet addresses, no armed rows. Existing payment/settlement remains unchanged.
CREATE SCHEMA siduo_phone_pilot_closed_v1;
REVOKE ALL ON SCHEMA siduo_phone_pilot_closed_v1 FROM PUBLIC, anon, authenticated;
CREATE TABLE siduo_phone_pilot_closed_v1.scope (
 listing_id uuid PRIMARY KEY, group_id uuid NOT NULL UNIQUE,
 buyer text NOT NULL CHECK (buyer ~ '^0x[0-9a-f]{40}$'),
 seller text NOT NULL CHECK (seller ~ '^0x[0-9a-f]{40}$' AND seller<>buyer),
 request_id uuid NOT NULL UNIQUE, order_id uuid NOT NULL UNIQUE,
 asset text NOT NULL CHECK (asset IN ('SO','USDT','USDC')),
 raw numeric(78,0) NOT NULL CHECK(raw>0), fee_bps integer NOT NULL CHECK(fee_bps BETWEEN 0 AND 9999),
 listing_revision text NOT NULL CHECK(listing_revision ~ '^[1-9][0-9]*$'),
 group_revision text NOT NULL CHECK(group_revision ~ '^[1-9][0-9]*$'),
 denomination text NOT NULL CHECK(char_length(denomination) BETWEEN 1 AND 30),
 region text NOT NULL CHECK(char_length(region) BETWEEN 1 AND 40),
 carrier text NOT NULL CHECK(char_length(carrier) BETWEEN 1 AND 40),
 opens_at timestamptz NOT NULL, intake_until timestamptz NOT NULL,
 pay_until_max bigint NOT NULL, deliver_until_max bigint NOT NULL,
 armed boolean NOT NULL DEFAULT false, consumed_order uuid UNIQUE,
 CHECK (opens_at<intake_until AND intake_until<=opens_at+interval '2 hours'),
 CHECK(pay_until_max>=extract(epoch from intake_until) AND pay_until_max<=extract(epoch from intake_until)+1200),
 CHECK(deliver_until_max>pay_until_max AND deliver_until_max<=pay_until_max+7*86400),
 CHECK(consumed_order IS NULL OR consumed_order=order_id),
 CHECK(order_id=substr(encode(sha256(convert_to('SIDUO:MALL:REQUEST:3:'||buyer||':'||request_id::text,'UTF8')),'hex'),1,32)::uuid)
);
ALTER TABLE siduo_phone_pilot_closed_v1.scope ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE siduo_phone_pilot_closed_v1.scope FROM PUBLIC, anon, authenticated;
CREATE UNIQUE INDEX one_armed_phone_pilot ON siduo_phone_pilot_closed_v1.scope ((true)) WHERE armed AND consumed_order IS NULL;
CREATE FUNCTION siduo_phone_pilot_closed_v1.hidden(li uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO pg_catalog
AS $$ SELECT EXISTS(SELECT 1 FROM siduo_phone_pilot_closed_v1.scope WHERE listing_id=li) $$;
CREATE FUNCTION siduo_phone_pilot_closed_v1.active(li uuid, a text DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO pg_catalog
AS $$ SELECT EXISTS(SELECT 1 FROM siduo_phone_pilot_closed_v1.scope WHERE listing_id=li AND (a IS NULL OR buyer=a) AND armed AND consumed_order IS NULL AND now()>=opens_at AND now()<intake_until) $$;
CREATE FUNCTION siduo_phone_pilot_closed_v1.quote_ok(a text, li uuid, req uuid, oid uuid, qty int, asset_name text, gross numeric, revision text, seller_addr text, pay bigint, delivery bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO pg_catalog
AS $$ SELECT NOT siduo_phone_pilot_closed_v1.hidden(li) OR EXISTS(
 SELECT 1 FROM siduo_phone_pilot_closed_v1.scope p WHERE p.listing_id=li AND p.armed AND p.consumed_order IS NULL AND now()>=p.opens_at AND now()<p.intake_until
 AND (p.buyer,p.request_id,p.order_id,p.asset,p.raw,p.listing_revision,p.seller) IS NOT DISTINCT FROM(a,req,oid,asset_name,gross,revision,seller_addr)
 AND qty=1 AND pay<=p.pay_until_max AND delivery<=p.deliver_until_max AND delivery>pay AND pay>extract(epoch from now())) $$;
CREATE FUNCTION siduo_phone_pilot_closed_v1.guard_scope_change()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'PHONE_PILOT_HISTORY' USING ERRCODE='23514'; END IF;
 IF (to_jsonb(NEW)-'armed'-'consumed_order') IS DISTINCT FROM (to_jsonb(OLD)-'armed'-'consumed_order')
 OR (OLD.consumed_order IS NOT NULL AND (NEW.consumed_order IS DISTINCT FROM OLD.consumed_order OR NEW.armed))
 OR (OLD.consumed_order IS NULL AND NEW.consumed_order IS NOT NULL AND (NEW.armed OR NOT OLD.armed))
 THEN RAISE EXCEPTION 'PHONE_PILOT_IMMUTABLE' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER phone_pilot_history_guard BEFORE UPDATE OR DELETE ON siduo_phone_pilot_closed_v1.scope
FOR EACH ROW EXECUTE FUNCTION siduo_phone_pilot_closed_v1.guard_scope_change();
CREATE FUNCTION siduo_phone_pilot_closed_v1.guard_binding()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE p siduo_phone_pilot_closed_v1.scope%ROWTYPE;
BEGIN
 SELECT * INTO p FROM siduo_phone_pilot_closed_v1.scope WHERE listing_id=NEW.listing_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF NOT p.armed OR p.consumed_order IS NOT NULL OR clock_timestamp()<p.opens_at OR clock_timestamp()>=p.intake_until
 OR (NEW.buyer,NEW.request_id,NEW.qty,NEW.asset,NEW.kind) IS DISTINCT FROM(p.buyer,p.request_id,1,p.asset,'recharge'::text)
 OR (NEW.terms->>'listingId',NEW.terms->>'groupId',NEW.terms->>'listingRevision',NEW.terms->>'groupRevision',NEW.terms->>'label',NEW.terms->>'serviceRegion',NEW.terms->>'operator',NEW.terms->>'targetKind',NEW.terms->>'ready')
 IS DISTINCT FROM(p.listing_id::text,p.group_id::text,p.listing_revision,p.group_revision,p.denomination,p.region,p.carrier,'phone'::text,'true'::text)
 THEN RAISE EXCEPTION 'PHONE_PILOT_SCOPE' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $$;
-- Must run AFTER original recipient seal; original BEFORE seal must still verify binding.
CREATE FUNCTION siduo_phone_pilot_closed_v1.consume_ordinary()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
DECLARE p siduo_phone_pilot_closed_v1.scope%ROWTYPE;
BEGIN
 SELECT * INTO p FROM siduo_phone_pilot_closed_v1.scope WHERE listing_id=NEW.listing_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF NOT p.armed OR p.consumed_order IS NOT NULL OR clock_timestamp()<p.opens_at OR clock_timestamp()>=p.intake_until
 OR (NEW.id,NEW.buyer,NEW.request_id,NEW.asset,NEW.units,NEW.total,NEW.fee) IS DISTINCT FROM(p.order_id,p.buyer,p.request_id,p.asset,1,p.raw,trunc(p.raw*p.fee_bps/10000))
 OR NEW.pay_until IS NULL OR NEW.pay_until>p.pay_until_max OR NEW.pay_until<=extract(epoch from clock_timestamp())
 OR NEW.deliver_until IS NULL OR NEW.deliver_until>p.deliver_until_max OR NEW.deliver_until<=NEW.pay_until
 OR (NEW.snapshot->>'chain',NEW.snapshot->>'buyer',NEW.snapshot->>'seller',NEW.snapshot->>'requestId',NEW.snapshot->>'orderId',NEW.snapshot->>'listingId',NEW.snapshot->>'listingRevision',NEW.snapshot->>'units',NEW.snapshot->>'asset',NEW.snapshot->>'unitRaw',NEW.snapshot->>'feeBps',NEW.snapshot->>'fulfillment',NEW.snapshot->>'payUntil',NEW.snapshot->>'deliverUntil') 
 IS DISTINCT FROM('56'::text,p.buyer,p.seller,p.request_id::text,p.order_id::text,p.listing_id::text,p.listing_revision,'1'::text,p.asset,p.raw::text,p.fee_bps::text,'digital'::text,NEW.pay_until::text,NEW.deliver_until::text)
 OR NOT EXISTS(SELECT 1 FROM siduo_order_recipient_v1.binding b WHERE b.order_id=NEW.id AND b.mode='ordinary' AND b.kind='recharge' AND b.buyer=p.buyer AND b.seller=p.seller AND b.request_id=p.request_id AND b.listing_id=p.listing_id AND b.qty=1 AND b.asset=p.asset AND b.terms->>'targetKind'='phone')
 THEN RAISE EXCEPTION 'PHONE_PILOT_SCOPE' USING ERRCODE='23514'; END IF;
 UPDATE siduo_phone_pilot_closed_v1.scope SET consumed_order=NEW.id,armed=false WHERE listing_id=NEW.listing_id AND consumed_order IS NULL AND armed;
 IF NOT FOUND THEN RAISE EXCEPTION 'PHONE_PILOT_CONSUMED' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION siduo_phone_pilot_closed_v1.deny_other_order()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog AS $$
BEGIN
 IF siduo_phone_pilot_closed_v1.hidden(NEW.listing_id) THEN RAISE EXCEPTION 'PHONE_PILOT_ONLY_ORDINARY' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
-- Invoked only by authorized internal existing transaction functions; no public RPC.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA siduo_phone_pilot_closed_v1 FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA siduo_phone_pilot_closed_v1 TO service_role;
GRANT EXECUTE ON FUNCTION siduo_phone_pilot_closed_v1.hidden(uuid), siduo_phone_pilot_closed_v1.active(uuid,text), siduo_phone_pilot_closed_v1.quote_ok(text,uuid,uuid,uuid,int,text,numeric,text,text,bigint,bigint) TO service_role;
-- Candidate wiring: no actual pilot listing created or armed here.
CREATE TRIGGER phone_pilot_binding_guard BEFORE INSERT ON siduo_order_recipient_v1.binding FOR EACH ROW EXECUTE FUNCTION siduo_phone_pilot_closed_v1.guard_binding();
CREATE TRIGGER phone_pilot_ordinary_consume AFTER INSERT ON siduo_multi_asset_invoice_closed.stock_hold FOR EACH ROW EXECUTE FUNCTION siduo_phone_pilot_closed_v1.consume_ordinary();
CREATE TRIGGER aa_phone_pilot_mixed_deny BEFORE INSERT ON siduo_mixed_credit_candidate_v4.orders FOR EACH ROW EXECUTE FUNCTION siduo_phone_pilot_closed_v1.deny_other_order();
CREATE TRIGGER aa_phone_pilot_legacy_deny BEFORE INSERT ON siduo_mall_orders.orders FOR EACH ROW EXECUTE FUNCTION siduo_phone_pilot_closed_v1.deny_other_order();
CREATE TRIGGER aa_phone_pilot_credit_deny BEFORE INSERT ON siduo_reward_credits.credit_orders FOR EACH ROW EXECUTE FUNCTION siduo_phone_pilot_closed_v1.deny_other_order();
