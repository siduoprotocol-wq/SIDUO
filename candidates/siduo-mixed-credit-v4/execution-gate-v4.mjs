// HMAC domain-separated execution guard. No signer, arbitrary RPC or public plan submission.
// Internal role caller gets exact persisted context/intent only after activation.
const u=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,h=/^0x[0-9a-f]{64}$/,nonce=/^(0|[1-9][0-9]{0,23})$/;
const roles={operator:new Set(['register','settle','refund','subsidy']),attester:new Set(['payment_attest','refund_attest'])};
const enc=new TextEncoder(),hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const canon=(role,time,n,d)=>JSON.stringify(['SIDUO:MALL:MIXED:EXECUTION:GATE:4',role,time,n,d]);
const hash=async body=>hex(await crypto.subtle.digest('SHA-256',enc.encode(body)));
const exact=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).sort().join(',')===keys;
const opKeys={context:'kind,op,orderId',record:'kind,op,orderId,plan',check:'dataHash,kind,nonce,op,orderId',receipt:'kind,op,orderId,txHash'};
export async function makeGateAuth(secret){if(typeof secret!=='string'||!/^[0-9a-f]{64}$/.test(secret))throw Error('closed');const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);return {sign:async(role,time,n,b)=>hex(await crypto.subtle.sign('HMAC',key,enc.encode(canon(role,time,n,await hash(b))))),verify:async(role,time,n,b,s)=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)&&crypto.subtle.verify('HMAC',key,Uint8Array.from(s.match(/../g),v=>parseInt(v,16)),enc.encode(canon(role,time,n,await hash(b))))}}
export function makeExecutionGate({enabled=false,authByRole,rpcByRole,verifyExactPlan,clock=()=>Math.floor(Date.now()/1000)}){
 const reply=(s,b)=>Response.json({...b,executionAllowed:false,paymentAllowed:false},{status:s,headers:{'Cache-Control':'no-store'}});
 return async req=>{
  if(req.method!=='POST'||req.headers.has('origin')||req.headers.get('content-type')?.split(';')[0]!=='application/json')return reply(403,{error:'DENIED'});
  if(!enabled)return reply(410,{status:'closed'});
  const role=req.headers.get('x-siduo-role'),t=req.headers.get('x-siduo-time'),n=req.headers.get('x-siduo-nonce'),s=req.headers.get('x-siduo-auth');
  if(!Object.hasOwn(roles,role)||!/^\d{10}$/.test(t??'')||Math.abs(clock()-Number(t))>30||!u.test(n??''))return reply(403,{error:'DENIED'});
  try{
   const rd=req.body?.getReader();if(!rd)return reply(403,{error:'DENIED'});let size=0,body='',d=new TextDecoder('utf-8',{fatal:true});try{while(true){const chunk=await rd.read();if(chunk.done)break;size+=chunk.value.length;if(size>32768){await rd.cancel();return reply(403,{error:'DENIED'})}body+=d.decode(chunk.value,{stream:true})}body+=d.decode();}finally{rd.releaseLock()}
   if(!await authByRole[role].verify(role,Number(t),n,body,s))return reply(403,{error:'DENIED'});
   const b=JSON.parse(body);if(!Object.hasOwn(opKeys,b?.op)||!exact(b,opKeys[b.op])||!roles[role].has(b.kind)||!u.test(b.orderId))return reply(403,{error:'DENIED'});
   const rpc=rpcByRole[role],sub=b.kind==='subsidy',context=async()=>sub?rpc('operator_allowance_context_v4',[b.orderId]):rpc(role==='operator'?'operator_stage_context_v4':'observer_attest_context_v4',[b.orderId,b.kind]);
   if(b.op==='receipt'){
    if(!h.test(b.txHash))return reply(400,{error:'DENIED'});
    const kinds={register:'registered',payment_attest:'payment_attested',refund_attest:'refund_attested',settle:'settled',refund:'refunded'};
    const c=await context();if(!c)return reply(409,{status:'pending'});
    const r=sub?await rpc('operator_subsidy_hash_v4',[b.orderId,c.job.jobId,b.txHash]):await rpc(role==='operator'?'operator_receipt_hint_v4':'observer_receipt_hint_v4',[b.orderId,kinds[b.kind],b.txHash]);return reply(200,{status:r});
   }
   const c=await context();if(!c||c.executionAllowed!==false)return reply(409,{status:'pending'});
   if(b.op==='context')return reply(200,{context:c});
   if(b.op==='check'){
    if(!h.test(b.dataHash)||!nonce.test(b.nonce))return reply(400,{error:'DENIED'});
    const ok=await rpc(role==='operator'?'operator_check_stage_intent_v4':'observer_check_attest_intent_v4',[b.orderId,b.kind,b.dataHash,b.nonce]);return reply(ok===true?200:409,{permitted:ok===true});
   }
   // Security boundary: independently re-derive and verify exact calldata/nonce/gas using current chain and durable order.
   const p=await verifyExactPlan({role,kind:b.kind,orderId:b.orderId,context:c,requested:b.plan});
   if(!p||p.dataHash!==b.plan?.dataHash||p.nonce!==b.plan?.nonce)return reply(409,{status:'pending'});
   const result=await rpc(role==='operator'?'operator_record_stage_intent_v4':'observer_record_attest_intent_v4',[b.orderId,b.kind,p]);
   return result?reply(200,{intent:result,plan:p}):reply(409,{status:'pending'});
  }catch{return reply(409,{status:'pending'})}
 };
}
