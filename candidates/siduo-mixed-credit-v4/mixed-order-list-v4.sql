-- Closed candidate. Stable latest-first explicit server timestamp, no nonparty read.
ALTER TABLE siduo_mixed_credit_candidate_v4.orders ADD COLUMN created_at timestamptz NOT NULL DEFAULT clock_timestamp();
CREATE FUNCTION siduo_mixed_credit_candidate_v4.guard_order_created_at_v4()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'pg_catalog' AS $f$BEGIN IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN RAISE EXCEPTION 'IMMUTABLE_ORDER_CREATED_AT';END IF;RETURN NEW;END $f$;
CREATE TRIGGER mixed_order_created_at_immutable_v4 BEFORE UPDATE OF created_at ON siduo_mixed_credit_candidate_v4.orders FOR EACH ROW EXECUTE FUNCTION siduo_mixed_credit_candidate_v4.guard_order_created_at_v4();
CREATE FUNCTION siduo_mixed_credit_candidate_v4.private_order_view_v4(o siduo_mixed_credit_candidate_v4.orders,role_arg text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'pg_catalog' AS $f$
DECLARE v jsonb;
BEGIN
 IF role_arg NOT IN('buyer','seller','admin') THEN RETURN NULL;END IF;
 v:=jsonb_build_object('orderId',o.id::text,'asset','SO','mode','mixed_v4','state',o.state,'role',role_arg,'createdAt',o.created_at,'listingId',o.listing_id::text,'requestId',o.request_id::text,'units',o.units,'fulfillment',o.base_snapshot->>'fulfillment','payUntil',o.pay_until::text,'deliverUntil',o.deliver_until::text,'grossRaw',o.gross_raw::text,'creditRaw',o.credit_raw::text,'walletRaw',o.wallet_raw::text,'executionAllowed',false);
 IF role_arg IN('seller','admin') THEN v:=v||jsonb_build_object('feeRaw',o.fee_raw::text,'sellerNetRaw',o.seller_net_raw::text,'walletNetRaw',o.wallet_net_raw::text,'creditNetRaw',o.credit_net_raw::text,'buyer',o.buyer_wallet,'seller',o.seller_wallet);END IF;
 RETURN v;
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.member_orders_v4(a text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path TO 'pg_catalog' AS $f$
DECLARE r jsonb;
BEGIN
 IF NOT siduo_multi_asset_invoice_closed.member_actor_v3(a) THEN RETURN NULL;END IF;
 SELECT coalesce(jsonb_agg(siduo_mixed_credit_candidate_v4.private_order_view_v4(o,CASE WHEN o.buyer_wallet=a THEN 'buyer' ELSE 'seller' END) ORDER BY o.created_at DESC,o.id DESC),'[]'::jsonb)
 INTO r FROM (SELECT * FROM siduo_mixed_credit_candidate_v4.orders WHERE a IN(buyer_wallet,seller_wallet) ORDER BY created_at DESC,id DESC LIMIT 100) o;
 RETURN r;
END $f$;
CREATE FUNCTION siduo_mixed_credit_candidate_v4.reviewer_orders_v4(a text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE r jsonb;
BEGIN
 IF a IS NULL OR NOT siduo_admin_permissions.lock_scope(a,'mall') OR NOT EXISTS(SELECT 1 FROM siduo_mixed_credit_candidate_v4.allowance_contract_v4 WHERE singleton AND reviewer=a) THEN RETURN NULL;END IF;
 SELECT coalesce(jsonb_agg(siduo_mixed_credit_candidate_v4.private_order_view_v4(o,'admin') ORDER BY o.created_at DESC,o.id DESC),'[]'::jsonb)
 INTO r FROM (SELECT * FROM siduo_mixed_credit_candidate_v4.orders ORDER BY created_at DESC,id DESC LIMIT 100) o;
 RETURN r;
END $f$;
REVOKE ALL ON FUNCTION siduo_mixed_credit_candidate_v4.guard_order_created_at_v4(),siduo_mixed_credit_candidate_v4.private_order_view_v4(siduo_mixed_credit_candidate_v4.orders,text),siduo_mixed_credit_candidate_v4.member_orders_v4(text),siduo_mixed_credit_candidate_v4.reviewer_orders_v4(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.member_orders_v4(text) TO siduo_mall_member_gateway_v3;
GRANT EXECUTE ON FUNCTION siduo_mixed_credit_candidate_v4.reviewer_orders_v4(text) TO siduo_mall_reviewer_gateway_v3;
