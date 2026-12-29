// V4 domain-separated member→quote request. Retries are idempotent via durable one-order, one-attempt DB state.
const enc=new TextEncoder(),uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const canon=b=>JSON.stringify(['SIDUO:MALL:MIXED:QUOTE:TRANSPORT:4',b.orderId,b.timestamp,b.nonce]);
const valid=b=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).sort().join(',')==='nonce,orderId,timestamp'&&uuid.test(b.orderId)&&uuid.test(b.nonce)&&Number.isSafeInteger(b.timestamp);
export async function mixedQuoteAuth(secret){
 if(typeof secret!=='string'||enc.encode(secret).length<32)throw Error('closed');
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 return {sign:async b=>{if(!valid(b))throw Error('closed');return hex(await crypto.subtle.sign('HMAC',key,enc.encode(canon(b))) )},verify:async(b,s,now)=>valid(b)&&typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)&&Math.abs(b.timestamp-now)<=30&&crypto.subtle.verify('HMAC',key,Uint8Array.from(s.match(/../g),x=>parseInt(x,16)),enc.encode(canon(b)))};
}
export function makeMixedQuoteClient({endpoint,auth,fetcher=fetch,clock=()=>Math.floor(Date.now()/1000),randomUUID=()=>crypto.randomUUID()}){
 if(endpoint!=='https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/wallet-mall-v4-quote-closed')throw Error('closed');
 return async orderId=>{
  const p={orderId,timestamp:clock(),nonce:randomUUID()};
  const r=await fetcher(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'content-type':'application/json','x-siduo-mall-mixed-quote-auth':await auth.sign(p)},body:JSON.stringify(p)});
  if(!r.ok)throw Error('original quote pending');const j=await r.json();if(j.orderId!==orderId||j.status!=='permit_recorded_registration_pending'||j.executionAllowed!==false)throw Error('original quote pending');return j;
 };
}
export function makeMixedQuoteEndpoint({active=false,auth,issue,clock=()=>Math.floor(Date.now()/1000)}){
 const response=(status,value)=>Response.json({...value,paymentAllowed:false,executionAllowed:false},{status,headers:{'Cache-Control':'no-store'}});
 return async req=>{
  if(req.method!=='POST'||req.headers.has('origin')||req.headers.get('content-type')?.split(';')[0]!=='application/json')return response(403,{status:'denied'});
  if(active!==true)return response(410,{status:'closed'});
  const reader=req.body?.getReader();if(!reader)return response(403,{status:'denied'});
  try{
   let len=0,s='',dec=new TextDecoder('utf-8',{fatal:true});while(true){const v=await reader.read();if(v.done)break;len+=v.value.length;if(len>1024){await reader.cancel();return response(403,{status:'denied'})}s+=dec.decode(v.value,{stream:true})}const b=JSON.parse(s+dec.decode());
   if(!await auth.verify(b,req.headers.get('x-siduo-mall-mixed-quote-auth'),clock()))return response(403,{status:'denied'});
   const result=await issue(b.orderId);return response(result.status==='permit_recorded_registration_pending'?200:409,result);
  }catch{return response(409,{status:'reconcile_required'})}finally{reader.releaseLock()}
 };
}
