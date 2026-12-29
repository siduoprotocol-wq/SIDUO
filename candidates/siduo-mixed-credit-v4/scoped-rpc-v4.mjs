// Schema-scoped adapter for existing, separate mall identities. No credential retrieval or broad SQL.
const SCHEMA='siduo_mixed_credit_candidate_v4';
const roles=Object.freeze({
 member:['siduo_mall_member_login_v3','siduo_mall_member_gateway_v3'],
 quote:['siduo_mall_quote_login_v3','siduo_mall_quote_gateway_v3'],
 reviewer:['siduo_mall_reviewer_login_v3','siduo_mall_reviewer_gateway_v3'],
 observer:['siduo_mall_observer_login_v3','siduo_mall_chain_observer_v3'],
 operator:['siduo_mall_operator_login_v3','siduo_mall_operator_gateway_v3']
});
const types=Object.freeze({
 member:{member_gate_status_v3:['text'],member_gate_v4:['text'],member_orders_v4:['text'],member_preview_v4:['text','uuid','uuid','integer','text','uuid','bigint'],member_reserve_v4:['text','uuid','uuid','integer','text','uuid','bigint','jsonb','bigint','bigint','bigint'],member_order_context_v4:['text','uuid'],member_wallet_context_v4:['text','uuid','text'],member_delivery_v4:['text','uuid','text'],member_receipt_hint_v4:['text','uuid','text','text']},
 quote:{quote_context_v4:['uuid'],quote_freeze_v4:['uuid','text','text','text','text','text'],quote_attempt_read_v4:['uuid','text'],quote_begin_v4:['uuid','uuid','text'],quote_commit_v4:['uuid','uuid','text','text']},
 reviewer:{reviewer_orders_v4:['text'],reviewer_context_v4:['text','uuid'],reviewer_refund_context_v4:['text','uuid'],reviewer_authorize_v4:['text','uuid','text'],reviewer_receipt_hint_v4:['text','uuid','text','text']},
 observer:{observer_context_v4:['uuid'],observer_record_v4:['uuid','jsonb','jsonb'],observer_reward_receipt_v4:['uuid','jsonb'],observer_allowance_capacity_v4:['jsonb'],observer_allowance_worklist_v4:[],observer_allowance_context_v4:['uuid'],observer_prepare_allowance_v4:['uuid','text','text'],observer_receipt_hint_v4:['uuid','text','text'],observer_receipt_queue_v4:[],observer_stage_worklist_v4:[],observer_journal_worklist_v4:[],observer_ack_journal_v4:['uuid','text','text'],observer_attest_context_v4:['uuid','text'],observer_expiry_worklist_v4:[],observer_expire_unpaid_v4:['uuid','jsonb'],observer_record_attest_intent_v4:['uuid','text','jsonb'],observer_check_attest_intent_v4:['uuid','text','text','text']},
 operator:{operator_allowance_context_v4:['uuid'],operator_allowance_worklist_v4:[],operator_receipt_hint_v4:['uuid','text','text'],operator_stage_context_v4:['uuid','text'],operator_record_stage_intent_v4:['uuid','text','jsonb'],operator_check_stage_intent_v4:['uuid','text','text','text'],operator_subsidy_hash_v4:['uuid','text','text']}
});
const setReturning=new Set(['observer_allowance_worklist_v4','operator_allowance_worklist_v4']);
const must=(x)=>{if(!x)throw Error('closed')};
export function makeScopedV4Rpc({role,sql}){
 must(Object.hasOwn(roles,role)&&typeof sql?.begin==='function');
 const [login,gateway]=roles[role],catalog=types[role];
 return async(name,args=[])=>{
  must(Object.hasOwn(catalog,name)&&Array.isArray(args)&&args.length===catalog[name].length);
  const t=catalog[name],p=args.map((x,i)=>t[i]==='jsonb'&&x!==null?JSON.stringify(x):x);
  const call=(role==='member'&&name==='member_gate_status_v3'?'siduo_multi_asset_invoice_closed':SCHEMA)+'.'+name+'('+t.map((type,i)=>'$'+(i+1)+(type==='jsonb'?'::text::jsonb':'::'+type)).join(',')+')';
  const query=setReturning.has(name)?'SELECT coalesce(jsonb_agg(x ORDER BY ord),\'[]\'::jsonb) AS value FROM '+call+' WITH ORDINALITY AS t(x,ord)':'SELECT '+call+' AS value';
  return sql.begin(async tx=>{
   const pre=await tx.unsafe('select session_user::text as login,current_user::text as role');
   must(pre.length===1&&pre[0].login===login&&pre[0].role===login);
   await tx.unsafe('set local role '+gateway);
   const post=await tx.unsafe('select session_user::text as login,current_user::text as role,(select (not rolsuper and not rolcreaterole and not rolbypassrls and not rolcanlogin) from pg_roles where rolname=current_user) as scoped');
   must(post.length===1&&post[0].login===login&&post[0].role===gateway&&post[0].scoped===true);
   const result=await tx.unsafe(query,p);must(result.length===1);return result[0].value;
  });
 };
}
