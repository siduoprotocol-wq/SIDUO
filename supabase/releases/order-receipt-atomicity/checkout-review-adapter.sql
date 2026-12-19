-- Candidate only. The Edge handler pins the test environment; do not apply this
-- locally scoped review bundle to a hosted environment without release approval.
create function public.siduo_stage_checkout_review_list(
 p_actor text,p_limit int,p_before_at timestamptz,p_before_chain bigint,p_before_hash text,p_before_log bigint
)
returns table(receipt_key jsonb,order_id uuid,asset text,amount_minor text,observed_at timestamptz,recorded_at timestamptz,reason text)
language sql security invoker set search_path=pg_catalog as $fn$
 select * from siduo_checkout_receipts.list_payment_review(p_actor,p_limit,p_before_at,p_before_chain,p_before_hash,p_before_log)
$fn$;
revoke all on function public.siduo_stage_checkout_review_list(text,int,timestamptz,bigint,text,bigint) from public,anon,authenticated,service_role;
grant execute on function public.siduo_stage_checkout_review_list(text,int,timestamptz,bigint,text,bigint) to service_role;
