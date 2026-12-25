// Candidate only. Browser never pays; administrator wallet approves exact batch jobs once.
const A=/^0x[a-f0-9]{40}$/,H=/^0x[a-f0-9]{64}$/,U=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,D=/^(0|[1-9][0-9]{0,17})(\.[0-9]{1,18})?$/;
const REVIEWER='0x6d9b70a001ea401a804d815cdd0aa2eb90775152',VAULT='0xe27de6c6b6a6bb914dff0c67a079d9e4ede97d2f',TOKEN='0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f',OWNER='0xc5618494d3fa61419c476daf392a234fa9cf1397',CODE_SHA='90d2eee6d9db5df01fb6d40e50c4b2e08fbd3e9b15fdb1eddaa5cfe43f36be01',CLOSE=1800691783;
const ok=x=>{if(!x)throw Error('batch_mismatch')},word=n=>BigInt(n).toString(16).padStart(64,'0'),hex=n=>'0x'+BigInt(n).toString(16),quantity=/^0x(?:0|[1-9a-f][0-9a-f]*)$/,q=x=>{ok(typeof x==='string'&&quantity.test(x));return BigInt(x)};
const addrWord=x=>{ok(A.test(x));return x.slice(2).padStart(64,'0')};
function amountRaw(x){ok(typeof x==='string'&&D.test(x));const [n,f='']=x.split('.');return BigInt(n)*10n**18n+BigInt(f.padEnd(18,'0'))}
export function validatePreparedBatch(payload,rows,now=Math.floor(Date.now()/1000)){
 ok(payload?.status==='prepared'&&payload.vault===VAULT&&payload.token===TOKEN&&payload.reviewer===REVIEWER&&H.test(payload.batch_id)&&Number.isSafeInteger(payload.deadline)&&payload.deadline>now&&payload.deadline<CLOSE&&Array.isArray(rows)&&rows.length>0&&rows.length<=20&&Array.isArray(payload.jobs)&&payload.jobs.length===rows.length);
 const map=new Map(rows.map(r=>{ok(U.test(r.id)&&A.test(r.member_wallet)&&H.test(r.payment_hash)&&['review','confirmed'].includes(r.state));const raw=amountRaw(r.so_amount);ok(raw>0n&&raw<=10n**19n);return[r.id,{recipient:r.member_wallet,raw}]}));ok(map.size===rows.length);
 const ids=new Set(),jids=new Set();let total=0n;
 const jobs=payload.jobs.map((j,i)=>{const expected=map.get(j.order_id);ok(expected&&j.position===i+1&&!ids.has(j.order_id)&&H.test(j.job_id)&&!jids.has(j.job_id)&&j.recipient===expected.recipient&&j.amount_raw===expected.raw.toString()&&![VAULT,TOKEN,OWNER,REVIEWER,'0x'+'0'.repeat(40)].includes(j.recipient));ids.add(j.order_id);jids.add(j.job_id);total+=expected.raw;return{...j}});ok(total<=2n*10n**19n&&payload.amount_raw===total.toString());
 return {batchId:payload.batch_id,deadline:payload.deadline,jobs,total:total.toString()};
}
export function encodeApproval(p){
 const n=p.jobs.length,arrLen=32*(n+1);
 return '0x20ef4df4'+p.batchId.slice(2)+word(160)+word(160+arrLen)+word(160+2*arrLen)+word(p.deadline)+word(n)+p.jobs.map(j=>j.job_id.slice(2)).join('')+word(n)+p.jobs.map(j=>addrWord(j.recipient)).join('')+word(n)+p.jobs.map(j=>word(j.amount_raw)).join('');
}
const nodes=['https://bsc-dataseed.bnbchain.org','https://bsc-rpc.publicnode.com'];
async function sha(code){const bytes=Uint8Array.from(code.slice(2).match(/../g).map(x=>parseInt(x,16)));return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')}
export function buildAdminReviewApproval({wallet,observeA,observeB,storage,sessionActive,confirmExact,userEnabled=false}){
 return async(p)=>{
  if(!userEnabled)return {status:'closed'};
  let locked=false;
  try{
   ok(H.test(p.batchId)&&p.jobs.length>=1&&p.jobs.length<=20&&sessionActive());
   const verifyWallet=async()=>{const [a,c]=await Promise.all([wallet.request({method:'eth_accounts'}),wallet.request({method:'eth_chainId'})]);ok(sessionActive()&&a[0]?.toLowerCase()===REVIEWER&&c==='0x38')};
   await verifyWallet(); const key='siduo:single-review:'+p.batchId;if(storage.getItem(key))return {status:'already_attempted'};
   const data=encodeApproval(p);
   const [a,b]=await Promise.all([observeA(p,data),observeB(p,data)]);
   ok(a&&b&&a.operator!==b.operator&&a.active&&b.active&&a.approvable&&b.approvable&&a.codeSha===CODE_SHA&&b.codeSha===CODE_SHA&&Number.isSafeInteger(a.nonce)&&a.nonce>=0&&a.nonce===b.nonce&&a.nonce===a.pending&&b.nonce===b.pending&&a.balanceRaw===b.balanceRaw&&a.reservedRaw===b.reservedRaw&&BigInt(a.balanceRaw)-BigInt(a.reservedRaw)>=BigInt(p.total));
   const gas=(BigInt(a.gas)>BigInt(b.gas)?BigInt(a.gas):BigInt(b.gas))*13n/10n,price=BigInt(a.price)>BigInt(b.price)?BigInt(a.price):BigInt(b.price);ok(gas<=2500000n&&price<=1000000000n&&gas*price<=2500000000000000n);
   if(!await confirmExact(p,gas*price))return {status:'cancelled'};
   await verifyWallet();const [x,y]=await Promise.all([observeA(p,data),observeB(p,data)]);
   for(const z of [x,y])ok(z&&z.active&&z.approvable&&z.nonce===a.nonce&&z.pending===a.nonce&&z.codeSha===CODE_SHA&&BigInt(z.balanceRaw)-BigInt(z.reservedRaw)>=BigInt(p.total)&&BigInt(z.gas)<=gas&&BigInt(z.price)<=price);
   ok(x.operator!==y.operator);
   storage.setItem(key,'attempted');locked=true;
   const hash=await wallet.request({method:'eth_sendTransaction',params:[{from:REVIEWER,to:VAULT,data,value:'0x0',chainId:'0x38',nonce:hex(a.nonce),gas:hex(gas),gasPrice:hex(price)}]});
   ok(H.test(hash??''));storage.setItem(key,hash);return {status:'submitted',hash};
  }catch{return {status:locked?'uncertain':'blocked'}}
 };
}
export function createAdminObservations(fetcher=fetch){
 async function read(u,p,data,index){
  try{
   const rpc=async(method,params)=>{const r=await fetcher(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000),redirect:'error'});const j=await r.json();ok(r.ok&&j?.id===1&&!j.error&&j.result!=null);return j.result};
   const [chain,head]=await Promise.all([rpc('eth_chainId',[]),rpc('eth_getBlockByNumber',['latest',false])]);ok(chain==='0x38'&&H.test(head.hash)&&q(head.timestamp)<BigInt(p.deadline));const block=head.number,call=(data,to=VAULT)=>rpc('eth_call',[{to,data},block]);
   const [code,active,revoked,batch,balance,reserved,nonce,pending,g,price]=await Promise.all([rpc('eth_getCode',[VAULT,block]),call('0x02fb0c5e'),call('0x63d256ce'),call('0xc81e25ab'+p.batchId.slice(2)),call('0x70a08231'+addrWord(VAULT),TOKEN),call('0xc71b0e1c'),rpc('eth_getTransactionCount',[REVIEWER,block]),rpc('eth_getTransactionCount',[REVIEWER,'pending']),rpc('eth_estimateGas',[{from:REVIEWER,to:VAULT,data,value:'0x0'}]),rpc('eth_gasPrice',[])]);
   ok(batch==='0x'+'0'.repeat(384));const codeSha=await sha(code);ok(codeSha===CODE_SHA);
   const canonical=await rpc('eth_getBlockByNumber',[block,false]);ok(canonical.hash===head.hash&&canonical.number===block);
   return{operator:index,active:BigInt(active)===1n&&BigInt(revoked)===0n,approvable:true,codeSha,balanceRaw:BigInt(balance).toString(),reservedRaw:BigInt(reserved).toString(),nonce:Number(q(nonce)),pending:Number(q(pending)),gas:q(g).toString(),price:q(price).toString()};
  }catch{return null}
 }
 return{observeA:(p,d)=>read(nodes[0],p,d,'BNB Chain'),observeB:(p,d)=>read(nodes[1],p,d,'PublicNode')};
}
