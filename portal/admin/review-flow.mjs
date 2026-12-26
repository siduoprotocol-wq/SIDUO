// The reviewer only approves an immutable batch. Cloud execution is independent.
import {validatePreparedBatch,buildAdminReviewApproval,createAdminObservations} from './admin-approve.mjs';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const A=/^0x[a-f0-9]{40}$/,H=/^0x[a-f0-9]{64}$/;
const raw=s=>{if(typeof s!=='string'||!/^\d{1,18}(\.\d{1,18})?$/.test(s))throw Error('amount');const [n,f='']=s.split('.');return BigInt(n)*10n**18n+BigInt(f.padEnd(18,'0'));};
export function selectable(row){try{return UUID.test(row.id)&&A.test(row.member_wallet)&&H.test(row.payment_hash)&&['review','confirmed'].includes(row.state)&&['awaiting_confirmation','awaiting_batch'].includes(row.settlement_stage)&&raw(row.so_amount)>0n&&raw(row.so_amount)<=10n**19n;}catch{return false;}}
export function ready(snapshot){return snapshot?.status==='ok'&&snapshot.review_only===false&&snapshot.payout_enabled===true&&snapshot.single_review===true;}
export function selectRows(snapshot,ids){if(!ready(snapshot)||!Array.isArray(ids)||!ids.length||ids.length>20||new Set(ids).size!==ids.length||!Array.isArray(snapshot.pending))throw Error('closed');const rows=ids.map(id=>{const candidates=snapshot.pending.filter(r=>r.id===id);if(candidates.length!==1||!selectable(candidates[0]))throw Error('invalid');return candidates[0]});if(rows.reduce((n,r)=>n+raw(r.so_amount),0n)>2n*10n**19n)throw Error('cap');return rows;}
export function clearCompletedIntent(snapshot,storage){
 const key='siduo:exchange-admin-prepare';try{const old=JSON.parse(storage.getItem(key));if(!old||!UUID.test(old.id)||!Array.isArray(old.orders)||!old.orders.length||old.orders.some(x=>!UUID.test(x))||new Set(old.orders).size!==old.orders.length)return false;
 const same=b=>b?.id===old.id&&H.test(b.batch_id)&&Array.isArray(b.order_ids)&&JSON.stringify([...b.order_ids].sort())===JSON.stringify([...old.orders].sort());
 const done=Array.isArray(snapshot?.completed)&&snapshot.completed.some(b=>same(b)&&H.test(b.tx_hash));
 const closed=Array.isArray(snapshot?.closed_unpaid)&&snapshot.closed_unpaid.some(b=>same(b)&&H.test(b.closure_tx)&&H.test(b.closure_block_hash)&&b.verified_unpaid===true);
 if(!done&&!closed)return false;storage.removeItem(key);return true;}catch{return false;}
}
export function buildReviewFlow({request,read,sessionActive,wallet,storage,locks,confirmRows,confirmExact,observations=createAdminObservations(),uuid=()=>crypto.randomUUID()}){
 return async(ids,displayed)=>{
  // Web Locks prevent concurrent approvals in same origin. No unsafe fallback.
  if(!locks?.request||!sessionActive())return {status:'blocked'};
  try{return await locks.request('siduo:exchange-admin-single-review',{ifAvailable:true},async lock=>{
   if(!lock||!sessionActive())return {status:'busy'};
   let prepared=false;
   try{
    const snapshot=await read();clearCompletedIntent(snapshot,storage);const rows=selectRows(snapshot,ids),original=selectRows(displayed,ids);
    for(let i=0;i<rows.length;i++)if(['id','member_wallet','payment_hash','asset','chain_id','pay_amount','so_amount','state','settlement_stage'].some(k=>rows[i][k]!==original[i][k]))return{status:'changed'};
    if(!await confirmRows(rows)||!sessionActive())return{status:'cancelled'};
    const id=uuid();if(!UUID.test(id))return{status:'blocked'};
    // A durable intent is written BEFORE contacting the prepare endpoint. Unknown result must not start a new request.
    const key='siduo:exchange-admin-prepare';if(storage.getItem(key))return{status:'previous_pending'};
    storage.setItem(key,JSON.stringify({id,orders:ids}));prepared=true;
    const payload=await request('prepare',{kind:'exchange',data:{request_id:id,order_ids:ids}},'reviewed_batch');
    if(['closed','forbidden','invalid'].includes(payload?.status)){storage.removeItem(key);return {status:payload.status};}
    const p=validatePreparedBatch(payload,rows);
    const approve=buildAdminReviewApproval({wallet,storage,sessionActive,userEnabled:true,confirmExact,...observations});
    const result=await approve(p);
    // Do not clear on submitted (or uncertain). Independent chain verifier must confirm the same batch first.
    return {...result,requestId:id};
   }catch{return {status:prepared?'uncertain':'blocked'};}
  });}catch{return{status:'blocked'}}
 };
}
