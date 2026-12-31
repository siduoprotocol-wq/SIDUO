-- CLOSED CANDIDATE ONLY. Must not deploy without approval and integration testing.
CREATE OR REPLACE FUNCTION siduo_independent_reward_review_v1.review(h text, oid uuid, side_arg text, decision_arg text, ownership_checked_arg boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare v record; d siduo_trade_rewards_v3.decisions%rowtype; e siduo_trade_rewards_v3.entries%rowtype; auth jsonb; a text;
begin
 auth:=siduo_independent_reward_review_v1.authenticate(h); a:=auth->>'actor';
 if auth IS NULL OR a IS NULL or side_arg not in('buyer','seller') or side_arg is null
 or decision_arg not in('approved','rejected') or decision_arg is null OR ownership_checked_arg IS DISTINCT FROM (decision_arg='approved') then return 'blocked';end if;
 perform pg_advisory_xact_lock(56388211);
 if not exists(select 1 from siduo_trade_rewards_v3.gate where singleton and enabled for share) then return 'closed';end if;
 select * into d from siduo_trade_rewards_v3.decisions where order_id=oid;
 if not found or d.status<>'recorded' then return 'ineligible';end if;
 if siduo_trade_rewards_v3.same_control(a,d.buyer) OR siduo_trade_rewards_v3.same_control(a,d.seller) then return 'independent_review_required'; end if;
 select * into e from siduo_trade_rewards_v3.entries where order_id=oid and side=side_arg for update;
 if not found then return 'ineligible';end if;
 if e.status<>'pending' then return 'already_processed';end if;
 if decision_arg='approved' then
  -- Reject an admin reviewing a reward on their own side or related-party trade.
  -- Known relationships are held in control-group registry; unknown control cannot
  -- be inferred from on-chain evidence. An independent admin must attest checking it.
  if ownership_checked_arg is not true or siduo_trade_rewards_v3.same_control(a,d.buyer) or siduo_trade_rewards_v3.same_control(a,d.seller)
    then return 'independent_review_required';end if;
  perform 1 from siduo_multi_asset_invoice_closed.stock_hold where id=oid for share;
  perform 1 from public.registrations where id in(d.buyer_id,d.seller_id) order by id for share;
  select * into v from siduo_trade_rewards_v3.eligible(oid);
  if not found or (v.campaign_id,v.source_digest,v.deposit_tx,v.settlement_tx,v.buyer_id,v.seller_id,v.reward_day) is distinct from
    (d.campaign_id,d.source_digest,d.deposit_tx,d.settlement_tx,d.buyer_id,d.seller_id,d.reward_day)
    then return 'ineligible';end if;
  if e.so_amount>trunc(d.gross_raw/1e18*(select case e.side when 'buyer' then buyer_per_100 else seller_per_100 end from siduo_trade_rewards.campaigns where id=d.campaign_id)/100,8) then return 'ineligible';end if;
 end if;
 update siduo_trade_rewards_v3.entries set status=decision_arg,reviewed_at=clock_timestamp(),reviewed_by=a,
 ownership_checked=(decision_arg='approved') where order_id=oid and side=side_arg and status='pending' RETURNING * INTO e;
 if not found then return 'already_processed'; end if;
 INSERT INTO siduo_independent_reward_review_v1.proof(order_id,side,decision,reviewer,session_id,reviewed_at) VALUES(oid,side_arg,decision_arg,a,(auth->>'session_id')::uuid,e.reviewed_at);
 return decision_arg;
end$function$
;
CREATE FUNCTION siduo_independent_reward_review_v1.queue(h text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE auth jsonb;a text;result jsonb;
BEGIN
 auth:=siduo_independent_reward_review_v1.authenticate(h);IF auth IS NULL THEN RETURN NULL;END IF;a:=auth->>'actor';
 IF NOT EXISTS(SELECT 1 FROM siduo_trade_rewards_v3.gate WHERE singleton AND enabled) THEN RETURN jsonb_build_object('state','closed','entries','[]'::jsonb,'payout_enabled',false);END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('order_id',e.order_id,'side',e.side,'wallet',e.wallet,'so_amount',e.so_amount::text,'asset',d.asset,'gross_raw',d.gross_raw::text,'buyer',d.buyer,'seller',d.seller,'deposit_tx',d.deposit_tx,'settlement_tx',d.settlement_tx) ORDER BY e.created_at DESC),'[]'::jsonb) INTO result
 FROM (SELECT * FROM siduo_trade_rewards_v3.entries WHERE status='pending' ORDER BY created_at DESC LIMIT 100)e
 JOIN siduo_trade_rewards_v3.decisions d USING(order_id)
 WHERE d.status='recorded' AND NOT siduo_trade_rewards_v3.same_control(a,d.buyer) AND NOT siduo_trade_rewards_v3.same_control(a,d.seller);
 RETURN jsonb_build_object('state','review_only','entries',result,'payout_enabled',false);
END $$;
CREATE FUNCTION siduo_independent_reward_review_v1.payout_proof_ok(oid uuid, side_arg text, reviewer_arg text, reviewed_at_arg timestamptz) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM siduo_independent_reward_review_v1.proof p JOIN siduo_independent_reward_review_v1.identity i ON i.wallet=p.reviewer
 WHERE p.order_id=oid AND p.side=side_arg AND p.decision='approved' AND p.reviewer=reviewer_arg AND p.reviewed_at=reviewed_at_arg AND i.enabled AND siduo_independent_reward_review_v1.role_isolated(i.wallet) AND EXISTS(SELECT 1 FROM siduo_independent_reward_review_v1.gate g WHERE g.singleton AND g.login_enabled))
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA siduo_independent_reward_review_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA siduo_independent_reward_review_v1 TO service_role;
GRANT EXECUTE ON FUNCTION siduo_independent_reward_review_v1.payout_proof_ok(uuid,text,text,timestamptz) TO service_role;
CREATE FUNCTION public.siduo_ir_challenge_issue(a text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog AS $$ SELECT siduo_independent_reward_review_v1.issue(a) $$;
REVOKE ALL ON FUNCTION public.siduo_ir_challenge_issue(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.siduo_ir_challenge_issue(text) TO service_role;
CREATE FUNCTION public.siduo_ir_challenge_read(a text,n uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog AS $$ SELECT siduo_independent_reward_review_v1.challenge_read(a,n) $$;
REVOKE ALL ON FUNCTION public.siduo_ir_challenge_read(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.siduo_ir_challenge_read(text,uuid) TO service_role;
CREATE FUNCTION public.siduo_ir_challenge_consume(a text,n uuid,h text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog AS $$ SELECT siduo_independent_reward_review_v1.consume(a,n,h) $$;
REVOKE ALL ON FUNCTION public.siduo_ir_challenge_consume(text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.siduo_ir_challenge_consume(text,uuid,text) TO service_role;
CREATE FUNCTION public.siduo_ir_queue(h text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog AS $$ SELECT siduo_independent_reward_review_v1.queue(h) $$;
REVOKE ALL ON FUNCTION public.siduo_ir_queue(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.siduo_ir_queue(text) TO service_role;
CREATE FUNCTION public.siduo_ir_review(h text,oid uuid,side_arg text,decision_arg text,ownership_checked_arg bool) RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog AS $$ SELECT siduo_independent_reward_review_v1.review(h,oid,side_arg,decision_arg,ownership_checked_arg) $$;
REVOKE ALL ON FUNCTION public.siduo_ir_review(text,uuid,text,text,bool) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.siduo_ir_review(text,uuid,text,text,bool) TO service_role;
CREATE FUNCTION public.siduo_ir_logout(h text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog AS $$ SELECT siduo_independent_reward_review_v1.logout(h) $$;
REVOKE ALL ON FUNCTION public.siduo_ir_logout(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.siduo_ir_logout(text) TO service_role;
-- Policy changes intentionally isolated to V3 review and proof requirement; no release/allowance/payout is opened.
CREATE OR REPLACE FUNCTION public.siduo_trade_reward_v3_review(a text, oid uuid, side_arg text, decision_arg text, ownership_checked_arg boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare v record;d siduo_trade_rewards_v3.decisions%rowtype;e siduo_trade_rewards_v3.entries%rowtype;
begin
 -- The old admin endpoint may not decide V3 entries after independent review policy is installed.
 if exists(select 1 from siduo_trade_rewards_v3.gate where singleton and enabled) then return 'independent_review_required';end if;
 if siduo_trade_rewards_v3.lock_review(a) is not true or side_arg not in('buyer','seller') or side_arg is null
 or decision_arg not in('approved','rejected') or decision_arg is null then return 'blocked';end if;
 perform pg_advisory_xact_lock(56388211);
 if not exists(select 1 from siduo_trade_rewards_v3.gate where singleton and enabled for share) then return 'closed';end if;
 select * into d from siduo_trade_rewards_v3.decisions where order_id=oid;
 if not found or d.status<>'recorded' then return 'ineligible';end if;
 select * into e from siduo_trade_rewards_v3.entries where order_id=oid and side=side_arg for update;
 if not found then return 'ineligible';end if;
 if e.status<>'pending' then return 'already_processed';end if;
 if decision_arg='approved' then
  -- Reject an admin reviewing a reward on their own side or related-party trade.
  -- Known relationships are held in control-group registry; unknown control cannot
  -- be inferred from on-chain evidence. An independent admin must attest checking it.
  if ownership_checked_arg is not true or siduo_trade_rewards_v3.same_control(a,d.buyer) or siduo_trade_rewards_v3.same_control(a,d.seller)
    then return 'independent_review_required';end if;
  perform 1 from siduo_multi_asset_invoice_closed.stock_hold where id=oid for share;
  perform 1 from public.registrations where id in(d.buyer_id,d.seller_id) order by id for share;
  select * into v from siduo_trade_rewards_v3.eligible(oid);
  if not found or (v.campaign_id,v.source_digest,v.deposit_tx,v.settlement_tx,v.buyer_id,v.seller_id,v.reward_day) is distinct from
    (d.campaign_id,d.source_digest,d.deposit_tx,d.settlement_tx,d.buyer_id,d.seller_id,d.reward_day)
    then return 'ineligible';end if;
  if e.so_amount>trunc(d.gross_raw/1e18*(select case e.side when 'buyer' then buyer_per_100 else seller_per_100 end from siduo_trade_rewards.campaigns where id=d.campaign_id)/100,8) then return 'ineligible';end if;
 end if;
 update siduo_trade_rewards_v3.entries set status=decision_arg,reviewed_at=clock_timestamp(),reviewed_by=a,
 ownership_checked=(decision_arg='approved') where order_id=oid and side=side_arg and status='pending';
 return case when found then decision_arg else 'already_processed' end;
end$function$
;
CREATE OR REPLACE FUNCTION siduo_trade_payout_v1.prepare(oid uuid, side_arg text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
declare d siduo_trade_rewards_v3.decisions%rowtype;e siduo_trade_rewards_v3.entries%rowtype;
 r siduo_trade_payout_v1.release%rowtype;c siduo_trade_payout_v1.capacity%rowtype;v record;
 cap_total numeric;cap_day numeric;amount numeric;reserved numeric;existing text;
begin
 if oid is null or side_arg is null or side_arg not in('buyer','seller') then return null;end if;
 perform pg_advisory_xact_lock(56388211);
 if not exists(select 1 from siduo_trade_payout_v1.gate where singleton and intake_enabled for share) then return null;end if;
 select job_key into existing from siduo_trade_payout_v1.job where order_id=oid and side=side_arg;
 if found then return existing;end if;
 select * into d from siduo_trade_rewards_v3.decisions where order_id=oid and status='recorded';
 if not found then return null;end if;
 select * into e from siduo_trade_rewards_v3.entries where order_id=oid and side=side_arg and status='approved' and ownership_checked for share;
 if not found or e.reviewed_by is null or e.reviewed_at is null
  or siduo_trade_rewards_v3.same_control(e.reviewed_by,d.buyer) or siduo_trade_rewards_v3.same_control(e.reviewed_by,d.seller)
  or NOT siduo_independent_reward_review_v1.payout_proof_ok(oid,side_arg,e.reviewed_by,e.reviewed_at) then return null;end if;
 perform 1 from public.registrations where id in(d.buyer_id,d.seller_id) order by id for share;
 select * into v from siduo_trade_rewards_v3.eligible(oid);
 if not found or (v.campaign_id,v.source_digest,v.buyer_id,v.seller_id) is distinct from (d.campaign_id,d.source_digest,d.buyer_id,d.seller_id) then return null;end if;
 select * into r from siduo_trade_payout_v1.release where campaign_id=d.campaign_id for share;
 if not found or e.wallet in(r.token,r.operator,r.reviewer_signer,r.source_wallet,r.contract) then return null;end if;
 select * into c from siduo_trade_payout_v1.capacity where campaign_id=r.campaign_id for share;
 if not found or c.paused or c.observed_at>clock_timestamp() or c.observed_at<clock_timestamp()-interval '120 seconds' then return null;end if;
 select least(total_cap*1e18,r.funding_limit_raw),least(wallet_day_cap*1e18,r.wallet_day_raw) into cap_total,cap_day
 from siduo_trade_rewards.campaigns where id=r.campaign_id for share;
 if not found then return null;end if;
 amount:=e.so_amount*1e18;
 if amount>r.per_job_raw or amount<=0 or amount<>trunc(amount) then return null;end if;
 if amount+coalesce((select sum(j.amount_raw) from siduo_trade_payout_v1.job j where campaign_id=r.campaign_id),0)>cap_total
 or amount+coalesce((select sum(j.amount_raw) from siduo_trade_payout_v1.job j where campaign_id=r.campaign_id and reward_day=d.reward_day and wallet=e.wallet),0)>cap_day then return null;end if;
 select coalesce(sum(j.amount_raw),0) into reserved from siduo_trade_payout_v1.job j where j.campaign_id=r.campaign_id
 and not exists(select 1 from siduo_trade_payout_v1.receipt rc where rc.job_id=j.job_id);
 if reserved+amount>least(c.source_balance_raw,c.allowance_raw,c.remaining_raw) then return null;end if;
 -- One order+side key, domain-separated with the dedicated contract. No browser input amount/wallet.
 existing:='0x'||encode(sha256(convert_to('SIDUO:TRADE:PAYOUT:1:'||r.contract||':'||oid::text||':'||side_arg,'UTF8')),'hex');
 insert into siduo_trade_payout_v1.job(job_key,order_id,side,campaign_id,reward_day,wallet,amount_raw,source_digest,review_digest,reviewed_by,reviewed_at)
 values(existing,oid,side_arg,r.campaign_id,d.reward_day,e.wallet,amount,d.source_digest,
 '0x'||encode(sha256(convert_to(jsonb_build_array(oid,side_arg,r.campaign_id,d.source_digest,e.beneficiary,e.wallet,e.so_amount,e.reviewed_at,e.reviewed_by,e.ownership_checked)::text,'UTF8')),'hex'),
 e.reviewed_by,e.reviewed_at);
 return existing;
end$function$
;
