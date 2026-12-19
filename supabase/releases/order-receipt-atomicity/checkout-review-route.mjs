// Candidate only. Call after the existing wallet-admin handler validates its session.
const STAGE='https://staging.siduoprotocol.com';
const STAGE_DB='https://vzqrbdgdbqfhunuthmiz.supabase.co';
const address=/^0x[a-f0-9]{40}$/;
const tx=/^0x[a-f0-9]{64}$/;
const pgInt=s=>typeof s==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(s)&&BigInt(s)<=9223372036854775807n;
const dt=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(s)&&Number.isFinite(Date.parse(s));
const codes=new Set(['hold_unavailable','received_after_deadline','confirmation_after_deadline','additional_payment']);
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const keyOk=k=>exact(k,['chainId','txHash','logIndex'])&&pgInt(k.chainId)&&k.chainId!=='0'&&typeof k.txHash==='string'&&tx.test(k.txHash)&&pgInt(k.logIndex);
const cursorOk=c=>exact(c,['recordedAt','receiptKey'])&&dt(c.recordedAt)&&keyOk(c.receiptKey);
const rowOk=x=>exact(x,['receipt_key','order_id','asset','amount_minor','observed_at','recorded_at','reason'])&&
 keyOk(x.receipt_key)&&typeof x.order_id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x.order_id)&&
 (x.asset==='USDT'||x.asset==='USDC')&&typeof x.amount_minor==='string'&&/^[1-9][0-9]{0,77}$/.test(x.amount_minor)&&
 dt(x.observed_at)&&dt(x.recorded_at)&&codes.has(x.reason);

export async function checkoutReviewRead({origin,endpoint,verifiedActor,page,rpc}){
 if(origin!==STAGE||endpoint!==STAGE_DB)return {status:403};
 if(typeof verifiedActor!=='string'||!address.test(verifiedActor))return {status:401};
 if(page!==undefined&&(!page||typeof page!=='object'||Array.isArray(page)||
  Object.keys(page).some(k=>k!=='limit'&&k!=='before')))return {status:400};
 const limit=page?.limit===undefined?20:page.limit;
 const before=page?.before;
 if(!Number.isInteger(limit)||limit<1||limit>50||(before!==undefined&&!cursorOk(before)))return {status:400};
 try{
  const {data,error}=await rpc('siduo_stage_checkout_review_list',{
   p_actor:verifiedActor,p_limit:limit,p_before_at:before?.recordedAt??null,
   p_before_chain:before?.receiptKey.chainId??null,p_before_hash:before?.receiptKey.txHash??null,
   p_before_log:before?.receiptKey.logIndex??null
  });
  if(error)return {status:error.code==='42501'?403:error.code==='22023'?400:503};
  if(!Array.isArray(data)||data.length>limit||!data.every(rowOk))return {status:503};
  const last=data.at(-1);
  return {status:200,result:{rows:data,next:data.length===limit?{recordedAt:last.recorded_at,receiptKey:last.receipt_key}:null}};
 }catch{return {status:503}}
}
