// Separate, hard-closed V4 route. Reuse the existing operator/attester ID and SAME DO outbox.
import {keccak256,parseTransaction,recoverTransactionAddress} from 'viem';
const V4_REGISTRY='0x5f39e24f5be26f9f953c5e0828fe040d3663428f',V4_ALLOWANCE='0x0a87efb221d17d10ce9f081be97017683f898c9b';
const V4_GATE='https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/wallet-mall-v4-execution-gate-closed';
const v4spec=Object.freeze({register:['operator','registerWithPermit',V4_REGISTRY],settle:['operator','settle',V4_REGISTRY],refund:['operator','refund',V4_REGISTRY],payment_attest:['attester','attestPayment',V4_REGISTRY],refund_attest:['attester','attestRefund',V4_REGISTRY],subsidy:['operator','payApproved',V4_ALLOWANCE]});
const v4uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,v4hash=/^0x[0-9a-f]{64}$/,v4addr=/^0x[0-9a-f]{40}$/,v4num=/^(0|[1-9][0-9]{0,23})$/;
const v4enc=new TextEncoder(),v4hex=x=>Array.from(new Uint8Array(x),b=>b.toString(16).padStart(2,'0')).join(''),v4digest=async s=>v4hex(await crypto.subtle.digest('SHA-256',v4enc.encode(s))),v4fail=()=>{throw Error('mixed execution denied')},v4must=x=>{if(!x)v4fail()};
const v4canon=(domain,role,t,n,d)=>JSON.stringify([domain,role,t,n,d]);
async function v4key(secret,usage){v4must(typeof secret==='string'&&/^[0-9a-f]{64}$/.test(secret));return crypto.subtle.importKey('raw',v4enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,[usage])}
async function v4headers(secret,domain,role,body,t=Math.floor(Date.now()/1000),n=crypto.randomUUID()){
 const mac=await crypto.subtle.sign('HMAC',await v4key(secret,'sign'),v4enc.encode(v4canon(domain,role,t,n,await v4digest(body))));
 return {'content-type':'application/json','x-siduo-role':role,'x-siduo-time':String(t),'x-siduo-nonce':n,'x-siduo-auth':v4hex(mac)};
}
async function v4read(req,role,secret,clock=()=>Math.floor(Date.now()/1000)){
 if(req.method!=='POST'||req.headers.has('origin')||req.headers.get('content-type')?.split(';')[0]!=='application/json'||new URL(req.url).pathname!=='/mixed-v4')return null;
 const t=req.headers.get('x-siduo-time')??'',n=req.headers.get('x-siduo-nonce')??'',s=req.headers.get('x-siduo-auth')??'';
 if(req.headers.get('x-siduo-role')!==role||!/^\d{10}$/.test(t)||Math.abs(clock()-Number(t))>30||!v4uuid.test(n)||!/^[0-9a-f]{64}$/.test(s))return null;
 const r=req.body?.getReader();if(!r)return null;const d=new TextDecoder('utf-8',{fatal:true,ignoreBOM:false});let body='',len=0;
 try{while(true){const b=await r.read();if(b.done)break;len+=b.value.length;if(len>15000){await r.cancel();return null}body+=d.decode(b.value,{stream:true})}body+=d.decode();
 if(!await crypto.subtle.verify('HMAC',await v4key(secret,'verify'),Uint8Array.from(s.match(/../g),x=>parseInt(x,16)),v4enc.encode(v4canon('SIDUO:MALL:MIXED:WORKER:4',role,Number(t),n,await v4digest(body)))))return null;
 const j=JSON.parse(body);if(!v4uuid.test(j.orderId)||!Object.hasOwn(v4spec,j.kind)||v4spec[j.kind][0]!==role||!['execute','reconcile','recover'].includes(j.op)||Object.keys(j).sort().join(',')!==(j.op==='execute'?'kind,op,orderId,plan':'kind,op,orderId'))return null;return j;
 }catch{return null}finally{r.releaseLock()}
}
export async function v4callGate({secret,role,body,fetcher=fetch}){
 const payload=JSON.stringify(body),headers=await v4headers(secret,'SIDUO:MALL:MIXED:EXECUTION:GATE:4',role,payload);
 const r=await fetcher(V4_GATE,{method:'POST',headers,body:payload,redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)return null;
 const x=await r.json();v4must(x?.executionAllowed===false&&x.paymentAllowed===false);return x;
}
export function v4workerDispatch({getSecret,fetcher=fetch,clock=()=>Math.floor(Date.now()/1000)}){
 return async({role,orderId,kind,plan,op='execute'})=>{
  v4must(v4uuid.test(orderId)&&v4spec[kind]?.[0]===role&&['execute','reconcile','recover'].includes(op));
  const q={op,orderId,kind,...(op==='execute'?{plan}:{})},body=JSON.stringify(q),headers=await v4headers(getSecret(role),'SIDUO:MALL:MIXED:WORKER:4',role,body,clock());
  const url='https://siduo-mall-'+role+'-v3-closed.siduoprotocol.workers.dev/mixed-v4';
  const r=await fetcher(url,{method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(35000)}),out=await r.json();
  if(!r.ok||out?.orderId!==orderId||out.executionAllowed!==false||out.paymentAllowed!==false)throw Error('mixed worker pending');return out;
 }
}
export function v4makeHttp({active=false,role,secret,identity,roleAllowed,callObject,clock=()=>Math.floor(Date.now()/1000)}){
 return async req=>{
  const reply=(s,data)=>Response.json({...data,paymentAllowed:false,executionAllowed:false},{status:s,headers:{'cache-control':'no-store'}});
  if(req.headers.has('origin'))return reply(403,{status:'denied'});
  if(!active||!roleAllowed||!v4addr.test(identity))return reply(410,{status:'closed'});
  const job=await v4read(req,role,secret,clock);if(!job)return reply(403,{status:'denied'});
  try{const state=await callObject(job);return reply(200,{orderId:job.orderId,...state})}catch{return reply(409,{orderId:job.orderId,state:'pending_reconciliation'})}
 };
}
function v4plan(p,j,role,identity,requireDb=true){
 const [r,m,target]=v4spec[j.kind]??[];
 return r===role&&p?.orderId===j.orderId&&p.role===role&&p.method===m&&p.from===identity&&p.to===target&&p.chainId===56&&p.value==='0'&&p.verified===true&&(!requireDb||p.executionAllowed===false)&&typeof p.data==='string'&&/^0x[0-9a-f]+$/.test(p.data)&&p.data.length<=8192&&p.data.length%2===0&&p.dataHash===keccak256(p.data)&&v4num.test(p.nonce)&&BigInt(p.nonce)<=BigInt(Number.MAX_SAFE_INTEGER)&&v4num.test(p.gas)&&v4num.test(p.gasPrice)&&BigInt(p.gas)>0n&&BigInt(p.gas)<=5000000n&&BigInt(p.gasPrice)>0n&&BigInt(p.gasPrice)<=1000000000n&&BigInt(p.gas)*BigInt(p.gasPrice)<=5000000000000000n;
}
async function v4signedExact(p,raw,expectedHash,identity){
 const parsed=parseTransaction(raw),sender=(await recoverTransactionAddress({serializedTransaction:raw})).toLowerCase();
 return keccak256(raw)===expectedHash&&sender===identity&&parsed.type==='legacy'&&parsed.to?.toLowerCase()===p.to&&parsed.chainId===56&&parsed.nonce===Number(p.nonce)&&(parsed.value??0n)===0n&&parsed.data===p.data&&parsed.gas===BigInt(p.gas)&&parsed.gasPrice===BigInt(p.gasPrice);
}
export async function v4runInSharedJournal({active=false,job,role,identity,outbox,gate,openExistingAccount,relay,reconcile,canRelayOriginal=async(_p,_hash)=>false}){
 if(!active)return {state:'closed',txHash:null};
 v4must(v4uuid.test(job.orderId)&&v4spec[job.kind]?.[0]===role&&v4addr.test(identity));
 const [,method]=v4spec[job.kind],base={orderId:job.orderId,kind:job.kind};
 const check=async p=>(await gate({...base,op:'check',dataHash:p.dataHash,nonce:p.nonce}))?.permitted===true;
 const hint=async txHash=>{if(v4hash.test(txHash??''))try{await gate({...base,op:'receipt',txHash})}catch{}};
 const existing=outbox.inspect(job.orderId,method,role);
 if(existing){
  const p=existing.plan;v4must(v4plan(p,job,role,identity,false));
  if(existing.state==='confirmed'){await hint(existing.txHash);return {state:'confirmed',txHash:existing.txHash}}
  if(['failed','claimed'].includes(existing.state))return {state:existing.state,txHash:existing.txHash??null,reconcile:true};
  const result=await reconcile({p,txHash:existing.txHash,outbox});
  if(result.state==='confirmed'){await hint(existing.txHash);return result}
  if(result.state==='failed'||job.op==='reconcile'||existing.state!=='signed')return result;
  // Never sign again. Only the same durable bytes can be retried, with a fresh DB gate and two-node nonce check.
  if(!await check(p)||!await canRelayOriginal(p,existing.txHash))return result;
  const bytes=outbox.relayBytes(p);v4must(bytes.hash===existing.txHash&&await v4signedExact(p,bytes.raw,bytes.hash,identity));
  try{const txHash=await relay(bytes.raw);v4must(txHash===bytes.hash);outbox.submitted(p,txHash);await hint(txHash);return {state:'submitted',txHash}}catch{return result}
 }
 if(job.op!=='execute')return {state:'absent',txHash:null};
 v4must(v4plan(job.plan,job,role,identity));
 // The Edge verifier independently derives exact plan and writes the persistent intent.
 const record=await gate({...base,op:'record',plan:job.plan}),p=record?.plan,intent=record?.intent;
 v4must(v4plan(p,job,role,identity)&&['method','from','to','data','dataHash','nonce','chainId','value'].every(k=>p[k]===job.plan[k])&&intent?.orderId===job.orderId&&intent.method===method&&intent.dataHash===p.dataHash&&intent.nonce===p.nonce&&['recorded_candidate','existing'].includes(intent.status));
 v4must(await check(p));
 const claimed=outbox.claim(p);if(!claimed.new)return {state:claimed.state,txHash:claimed.txHash??null};
 // Only now open the *existing* role account within the original Durable Object. No keys provided or exported.
 const account=await openExistingAccount();v4must(account.address.toLowerCase()===identity);
 const raw=await account.signTransaction({type:'legacy',chainId:56,to:p.to,data:p.data,value:0n,nonce:Number(p.nonce),gas:BigInt(p.gas),gasPrice:BigInt(p.gasPrice)}),txHash=keccak256(raw);
 const exact=await v4signedExact(p,raw,txHash,identity);v4must(exact);outbox.recordSigned(p,{raw,hash:txHash},()=>exact);
 if(!await check(p))return {state:'signed',txHash,reconcile:true};
 const bytes=outbox.relayBytes(p);v4must(bytes.hash===txHash&&bytes.raw===raw);
 try{v4must(await relay(bytes.raw)===txHash);outbox.submitted(p,txHash);await hint(txHash);return {state:'submitted',txHash}}catch{return {state:'signed',txHash,reconcile:true}}
}
export async function v4canRetryOriginal(p,txHash,nodes){
 if(nodes?.length!==2||nodes[0].provider===nodes[1].provider)return false;
 try{const result=await Promise.all(nodes.map(async node=>{const [chain,receipt,tx,latest,pending]=await Promise.all([node.request('eth_chainId',[]),node.request('eth_getTransactionReceipt',[txHash]),node.request('eth_getTransactionByHash',[txHash]),node.request('eth_getTransactionCount',[p.from,'latest']),node.request('eth_getTransactionCount',[p.from,'pending'])]);return chain==='0x38'&&receipt===null&&tx===null&&BigInt(latest)===BigInt(p.nonce)&&BigInt(pending)===BigInt(p.nonce)}));return result.every(Boolean)}catch{return false}
}
