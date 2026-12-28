-- CLOSED CANDIDATE: DO NOT APPLY. Patches exact currently-read production routines;
-- may only be installed after full-credit/mixed/invoice concurrency regression on isolated database.
-- Must rebase and inspect current definitions before any production migration.
CREATE OR REPLACE FUNCTION siduo_multi_asset_invoice_closed.guard_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
 IF EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.stock_hold h WHERE h.listing_id=OLD.listing_id AND NOT EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.terminal_order t WHERE t.order_id=h.id) AND NOT EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.unregistered_release e WHERE e.order_id=h.id)) OR EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.orders m WHERE m.listing_id=OLD.listing_id AND m.state NOT IN('settled','cancelled','expired','refunded'))
 OR EXISTS(SELECT 1 FROM siduo_reward_credits.credit_orders c WHERE c.listing_id=OLD.listing_id AND c.state NOT IN('settled','cancelled','refunded')) THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'MULTI_ASSET_HOLD_ACTIVE';END IF;
   IF (NEW.available,NEW.seller_revision) IS DISTINCT FROM (OLD.available,OLD.seller_revision)
      AND NOT EXISTS(SELECT 1 FROM siduo_multi_asset_invoice_closed.stock_mutation m WHERE m.listing_id=OLD.listing_id AND m.txid=txid_current() AND m.old_available=OLD.available AND m.new_available=NEW.available) THEN RAISE EXCEPTION 'MULTI_ASSET_HOLD_ACTIVE';END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION siduo_multi_asset_invoice_closed.reserve_fixture(a text, li uuid, req uuid, oid uuid, qty integer, asset_name text, expiry bigint, delivery_expiry bigint, expected jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE o siduo_multi_asset_invoice_closed.stock_hold%ROWTYPE;s jsonb;gross numeric;fee_raw numeric;available_now int;
BEGIN
 IF a IS NULL OR li IS NULL OR req IS NULL OR oid IS NULL OR qty NOT BETWEEN 1 AND 100 OR asset_name NOT IN ('SO','USDT','USDC') OR expiry IS NULL OR delivery_expiry IS NULL OR expected IS NULL THEN RETURN NULL;END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a||req::text,0));
 IF EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.orders m WHERE m.buyer_wallet=a AND m.request_id=req) THEN RETURN NULL;END IF;
 SELECT * INTO o FROM siduo_multi_asset_invoice_closed.stock_hold WHERE buyer=a AND request_id=req;
 IF FOUND THEN RETURN CASE WHEN (o.id,o.listing_id,o.units,o.asset,o.pay_until,o.deliver_until,o.snapshot)=(oid,li,qty,asset_name,expiry,delivery_expiry,expected) THEN to_jsonb(o)||jsonb_build_object('total',o.total::text,'fee',o.fee::text,'executionAllowed',false) ELSE NULL END;END IF;
 PERFORM 1 FROM siduo_mall_orders.control WHERE singleton AND NOT enabled FOR UPDATE;IF NOT FOUND THEN RETURN NULL;END IF;
 PERFORM 1 FROM siduo_currency_draft.mall_policy WHERE singleton FOR SHARE;
 PERFORM 1 FROM siduo_mall_orders.global_terms WHERE singleton FOR SHARE;
 PERFORM 1 FROM siduo_shop_private.listing_policy WHERE singleton FOR SHARE;
 PERFORM 1 FROM siduo_shop_private.member_listings WHERE id=li FOR SHARE;
 PERFORM pg_advisory_xact_lock(hashtextextended('currency-listing:'||li::text,0));
 PERFORM 1 FROM siduo_currency_draft.listing_policy WHERE listing_id=li FOR SHARE;
 PERFORM 1 FROM public.registrations WHERE wallet_address=a OR id=(SELECT owner_id FROM siduo_shop_private.member_listings WHERE id=li) ORDER BY id FOR SHARE;
 PERFORM 1 FROM siduo_shop_private.member_stores WHERE owner_id=(SELECT owner_id FROM siduo_shop_private.member_listings WHERE id=li) FOR SHARE;
 PERFORM 1 FROM siduo_multi_asset_invoice_closed.eligibility WHERE listing_id=li FOR SHARE;
 PERFORM 1 FROM siduo_multi_asset_invoice_closed.release_routes WHERE asset=asset_name FOR SHARE;
 SELECT available INTO available_now FROM siduo_mall_orders.inventory WHERE listing_id=li FOR UPDATE;
 s:=siduo_multi_asset_invoice_closed.snapshot(a,li,req,oid,qty,asset_name,expiry,delivery_expiry);
 IF s IS NULL OR s IS DISTINCT FROM expected THEN RETURN NULL;END IF;
 gross:=(s->>'unitRaw')::numeric*qty;fee_raw:=div(gross*(s->>'feeBps')::numeric,10000);
 IF gross<=0 OR gross>=340282366920938463463374607431768211456 OR fee_raw>=gross THEN RETURN NULL;END IF;
 INSERT INTO siduo_multi_asset_invoice_closed.stock_mutation VALUES(li,txid_current(),available_now,available_now-qty);
 UPDATE siduo_mall_orders.inventory SET available=available-qty WHERE listing_id=li AND enabled AND available>=qty AND seller_revision=(s->>'stockRevision')::bigint;
 IF NOT FOUND THEN RAISE EXCEPTION 'MULTI_ASSET_STOCK_CHANGED';END IF;
 DELETE FROM siduo_multi_asset_invoice_closed.stock_mutation WHERE listing_id=li;
 INSERT INTO siduo_multi_asset_invoice_closed.stock_hold VALUES(oid,a,req,li,asset_name,s->>'registry',s->>'token',qty,s,gross,fee_raw,expiry,delivery_expiry) RETURNING * INTO o;
 RETURN to_jsonb(o)||jsonb_build_object('total',o.total::text,'fee',o.fee::text,'executionAllowed',false);
EXCEPTION WHEN unique_violation OR check_violation OR invalid_text_representation OR numeric_value_out_of_range THEN RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION siduo_reward_credits.reserve_order(a text, req uuid, li uuid, lr integer, ir bigint, pr bigint, lpr bigint, units_arg integer, unit_arg numeric, fee_arg integer)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE p siduo_reward_credits.spend_policy%ROWTYPE;c siduo_currency_draft.mall_policy%ROWTYPE;
 l siduo_shop_private.member_listings%ROWTYPE;i siduo_mall_orders.inventory%ROWTYPE; b public.registrations%ROWTYPE;s public.registrations%ROWTYPE;
 o siduo_reward_credits.credit_orders%ROWTYPE;lp bigint;total numeric;used numeric;earned numeric;gross numeric;fee numeric;available_reserve numeric;
BEGIN
 IF a IS NULL OR a!~'^0x[a-f0-9]{40}$' OR req IS NULL OR li IS NULL OR units_arg IS NULL OR units_arg NOT BETWEEN 1 AND 100 OR lr IS NULL OR ir IS NULL OR pr IS NULL OR lpr IS NULL OR unit_arg IS NULL OR fee_arg IS NULL THEN RETURN 'invalid';END IF;
 -- Lock credit policy before membership and stock; same order as credit grant.
 PERFORM pg_advisory_xact_lock(hashtextextended(a||req::text,0));
 PERFORM 1 FROM siduo_reward_credits.policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM siduo_mall_orders.control WHERE singleton AND NOT enabled FOR UPDATE;IF NOT FOUND THEN RETURN 'closed';END IF;
 SELECT * INTO b FROM public.registrations WHERE lower(wallet_address)=a AND chain_id=56 AND status IN('approved','paid') FOR SHARE;
 IF NOT FOUND THEN RETURN 'forbidden';END IF;
 IF EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.orders m WHERE m.buyer_id=b.id AND m.request_id=req) THEN RETURN 'request_conflict';END IF;
 SELECT * INTO p FROM siduo_reward_credits.spend_policy WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT p.enabled THEN RETURN 'closed';END IF;
 SELECT * INTO o FROM siduo_reward_credits.credit_orders WHERE buyer=b.id AND request_id=req FOR UPDATE;
 IF FOUND THEN RETURN CASE WHEN (o.listing_id,o.listing_revision,o.inventory_revision,o.policy_revision,o.listing_policy_revision,o.units,o.unit_raw,o.fee_bps) IS NOT DISTINCT FROM (li,lr,ir,pr,lpr,units_arg,unit_arg,fee_arg) THEN o.id::text ELSE 'request_conflict' END;END IF;
 SELECT * INTO c FROM siduo_currency_draft.mall_policy WHERE singleton FOR SHARE;
 IF NOT FOUND OR c.revision<>pr OR c.so_fee_bps IS NULL OR c.so_fee_bps<>fee_arg OR NOT ('SO'=ANY(c.assets)) THEN RETURN 'policy_changed';END IF;
 SELECT * INTO l FROM siduo_shop_private.member_listings WHERE id=li AND status='approved' FOR SHARE;
 IF NOT FOUND OR l.revision<>lr OR l.price_so_raw IS NULL OR l.price_so_raw<>unit_arg OR l.seller_fulfillment NOT IN('physical','digital') OR l.owner_id=b.id THEN RETURN 'listing_changed';END IF;
 SELECT coalesce((SELECT revision FROM siduo_currency_draft.listing_policy WHERE listing_id=li),0) INTO lp;
 IF lp<>lpr OR NOT ('SO'=ANY(siduo_currency_draft.effective_assets(li))) THEN RETURN 'policy_changed';END IF;
 SELECT * INTO s FROM public.registrations WHERE id=l.owner_id AND chain_id=56 AND status IN('approved','paid') FOR SHARE;
 IF NOT FOUND OR s.wallet_address=b.wallet_address THEN RETURN 'seller_ineligible';END IF;
 SELECT * INTO i FROM siduo_mall_orders.inventory WHERE listing_id=li FOR UPDATE;
 IF NOT FOUND OR NOT i.enabled OR i.seller_revision<>ir OR i.available<units_arg THEN RETURN 'stock_changed';END IF;
 gross:=l.price_so_raw*units_arg;fee:=div(gross*c.so_fee_bps,10000);
 SELECT coalesce(sum(amount_raw),0) INTO earned FROM siduo_reward_credits.grants WHERE beneficiary=b.id;
 SELECT coalesce(sum(x.amount_raw),0) INTO used FROM siduo_reward_credits.consumption x WHERE beneficiary=b.id AND NOT EXISTS(SELECT 1 FROM siduo_reward_credits.consumption_event z WHERE z.order_id=x.order_id AND z.kind IN('release','refund'));
 used:=used+coalesce((SELECT sum(m.credit_raw) FROM siduo_mixed_credit_candidate_v4.orders m WHERE m.buyer_id=b.id AND m.state NOT IN('cancelled','expired','refunded')),0);
 IF earned-used<gross THEN RETURN 'insufficient_credit';END IF;
 -- Gross reserved against independently verified reward pool recharge ceiling; does NOT prove live token availability.
 SELECT coalesce(sum(r.amount_raw),0) INTO available_reserve FROM siduo_funding_draft.recharge r JOIN siduo_funding_draft.pool p2 ON p2.kind=r.kind AND p2.revision=r.revision AND p2.destination=r.destination JOIN siduo_receipt_registry_draft.claim v ON v.tx_hash=r.tx_hash AND v.chain_id=r.chain_id AND v.domain='reward_pool' AND v.purpose='recharge' WHERE r.kind='reward' AND r.chain_id=56;
 SELECT coalesce(sum(gross_raw),0) INTO total FROM siduo_reward_credits.credit_orders WHERE state NOT IN('cancelled','refunded');
 total:=total+coalesce((SELECT sum(m.credit_raw) FROM siduo_mixed_credit_candidate_v4.orders m WHERE m.state NOT IN('cancelled','expired','refunded')),0);
 IF total+gross>least(p.reserve_ceiling_raw,available_reserve) THEN RETURN 'reserve_unavailable';END IF;
 INSERT INTO siduo_multi_asset_invoice_closed.stock_mutation VALUES(li,txid_current(),i.available,i.available-units_arg);
 UPDATE siduo_mall_orders.inventory SET available=available-units_arg WHERE listing_id=li AND available=i.available;
 IF NOT FOUND THEN RAISE EXCEPTION 'SHARED_STOCK_CHANGED';END IF;
 DELETE FROM siduo_multi_asset_invoice_closed.stock_mutation WHERE listing_id=li;
 INSERT INTO siduo_reward_credits.credit_orders(request_id,buyer,seller,listing_id,listing_revision,inventory_revision,policy_revision,listing_policy_revision,units,unit_raw,gross_raw,fee_bps,fee_raw,net_raw,fulfillment)
 VALUES(req,b.id,s.id,li,lr,ir,pr,lpr,units_arg,l.price_so_raw,gross,c.so_fee_bps,fee,gross-fee,l.seller_fulfillment) RETURNING * INTO o;
 INSERT INTO siduo_reward_credits.consumption(order_id,beneficiary,seller,amount_raw) VALUES(o.id,b.id,s.id,gross);
 INSERT INTO siduo_reward_credits.consumption_event(order_id,kind) VALUES(o.id,'reserve');
 INSERT INTO siduo_reward_credits.credit_order_audit VALUES(o.id,a,'reserved',clock_timestamp());
 RETURN o.id::text;
END $function$;

CREATE OR REPLACE FUNCTION siduo_reward_credits.order_step(a text, oid uuid, op text, tracking_arg text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE o siduo_reward_credits.credit_orders%ROWTYPE;mid uuid;ns text;av int;
BEGIN
 IF a IS NULL OR a!~'^0x[a-f0-9]{40}$' OR oid IS NULL OR op IS NULL THEN RETURN 'invalid';END IF;
 SELECT id INTO mid FROM public.registrations WHERE lower(wallet_address)=a AND chain_id=56 AND status IN('approved','paid') FOR SHARE;
 IF NOT FOUND THEN RETURN 'forbidden';END IF;
 PERFORM 1 FROM siduo_reward_credits.policy WHERE singleton FOR UPDATE;
 PERFORM 1 FROM siduo_mall_orders.control WHERE singleton AND NOT enabled FOR UPDATE;IF NOT FOUND THEN RETURN 'blocked';END IF;
 SELECT * INTO o FROM siduo_reward_credits.credit_orders WHERE id=oid FOR UPDATE;
 IF NOT FOUND OR mid NOT IN(o.buyer,o.seller) THEN RETURN 'forbidden';END IF;
 IF op='cancel' AND mid=o.buyer AND o.state='cancelled' THEN RETURN 'cancelled';END IF;
 IF op='cancel' AND mid=o.buyer AND o.state='reserved' AND tracking_arg IS NULL THEN
  SELECT available INTO av FROM siduo_mall_orders.inventory WHERE listing_id=o.listing_id FOR UPDATE;
 IF NOT FOUND THEN RETURN 'blocked';END IF;
 INSERT INTO siduo_multi_asset_invoice_closed.stock_mutation VALUES(o.listing_id,txid_current(),av,av+o.units);
 UPDATE siduo_mall_orders.inventory SET available=available+o.units WHERE listing_id=o.listing_id AND available=av;
 IF NOT FOUND THEN RAISE EXCEPTION 'SHARED_STOCK_CHANGED';END IF;
 DELETE FROM siduo_multi_asset_invoice_closed.stock_mutation WHERE listing_id=o.listing_id;
  INSERT INTO siduo_reward_credits.consumption_event(order_id,kind) VALUES(oid,'release');
  ns:='cancelled';
 ELSIF op='deliver' AND mid=o.seller AND o.state='reserved' AND o.fulfillment='digital' AND tracking_arg IS NULL THEN ns:='shipped';
 ELSIF op='ship' AND mid=o.seller AND o.state='reserved' AND o.fulfillment='physical' AND length(trim(tracking_arg)) BETWEEN 1 AND 120 AND tracking_arg!~'[[:cntrl:]]' THEN ns:='shipped';
 ELSIF op='receive' AND mid=o.buyer AND o.state='shipped' THEN ns:='received';
 ELSIF op='dispute' AND mid=o.buyer AND o.state IN('shipped','received') THEN ns:='disputed';
 ELSE RETURN 'blocked';END IF;
 UPDATE siduo_reward_credits.credit_orders SET state=ns,tracking=CASE WHEN op='ship' THEN trim(tracking_arg) ELSE tracking END WHERE id=oid;
 INSERT INTO siduo_reward_credits.credit_order_audit VALUES(oid,a,ns,clock_timestamp());
 RETURN ns;
END $function$;

-- Existing service-role-only credit readback: don't introduce any new public grants.
CREATE OR REPLACE FUNCTION public.siduo_reward_credit_balance(a text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE mid uuid; total numeric; spent numeric;
BEGIN
 IF a IS NULL OR a!~'^0x[0-9a-f]{40}$' THEN RETURN NULL;END IF;
 SELECT id INTO mid FROM public.registrations WHERE lower(wallet_address)=a AND status IN('approved','paid') AND chain_id=56;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT coalesce(sum(amount_raw),0) INTO total FROM siduo_reward_credits.grants WHERE beneficiary=mid;
 SELECT coalesce(sum(s.amount_raw),0) INTO spent FROM siduo_reward_credits.consumption s WHERE beneficiary=mid
 AND EXISTS(SELECT 1 FROM siduo_reward_credits.consumption_event e WHERE e.order_id=s.order_id AND e.kind='reserve')
 AND NOT EXISTS(SELECT 1 FROM siduo_reward_credits.consumption_event e WHERE e.order_id=s.order_id AND e.kind IN('release','refund'));
 spent:=spent+coalesce((SELECT sum(m.credit_raw) FROM siduo_mixed_credit_candidate_v4.orders m WHERE m.buyer_id=mid AND m.state NOT IN('cancelled','expired','refunded')),0);
 IF spent>total THEN RETURN jsonb_build_object('status','restricted','redeemable',false,'transferable',false);END IF;
 RETURN jsonb_build_object('status','ok','available_raw',(total-spent)::text,'earned_raw',total::text,'redeemable',false,'transferable',false,'withdrawable',false,'credit_spending_enabled',false,'auto_issue_enabled',(SELECT enabled FROM siduo_reward_credits.policy WHERE singleton),'recent',coalesce((SELECT jsonb_agg(jsonb_build_object('kind',g.kind,'amount_raw',g.amount_raw::text,'granted_at',g.granted_at) ORDER BY g.granted_at DESC,g.source_id) FROM (SELECT * FROM siduo_reward_credits.grants WHERE beneficiary=mid ORDER BY granted_at DESC,source_id LIMIT 20) g),'[]'::jsonb));
END $function$;
