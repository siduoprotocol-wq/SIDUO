const WALLET=/^0x[a-f0-9]{40}$/,UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/,SIG=/^0x[a-fA-F0-9]{130}$/,TOKEN=/^ir1\.[a-f0-9]{64}$/,TX=/^0x[a-f0-9]{64}$/;
const shape={challenge:['op','actor','chain'],signin:['op','actor','chain','nonce','signature'],queue:['op','session'],review:['op','session','order','side','decision','ownership_checked'],logout:['op','session']};
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
function valid(b){
 if(!plain(b)||!Object.hasOwn(shape,b.op)||Object.keys(b).length!==shape[b.op].length||!shape[b.op].every(k=>Object.hasOwn(b,k)))return false;
 if(['challenge','signin'].includes(b.op)){if(typeof b.actor!=='string'||!WALLET.test(b.actor)||b.chain!==56)return false;
 if(b.op==='signin')return typeof b.nonce==='string'&&UUID.test(b.nonce)&&typeof b.signature==='string'&&SIG.test(b.signature);return true;}
 if(typeof b.session!=='string'||!TOKEN.test(b.session))return false;
 if(b.op==='review')return typeof b.order==='string'&&UUID.test(b.order)&&['buyer','seller'].includes(b.side)&&['approved','rejected'].includes(b.decision)&&b.ownership_checked===(b.decision==='approved');
 return true;
}
async function body(req){
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json'||!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
 try{for(;;){const{done,value}=await reader.read();if(done)break;n+=value.length;if(n>4096){await reader.cancel();return null}s+=decoder.decode(value,{stream:true})}return JSON.parse(s+decoder.decode())}catch{return null}finally{reader.releaseLock()}
}
function challengeOk(c,a,now){
 if(!plain(c)||!UUID.test(c.nonce??'')||typeof c.message!=='string'||typeof c.expires_at!=='string')return false;
 const exp=Date.parse(c.expires_at);if(!Number.isFinite(exp)||exp<=now||exp>now+5*60000)return false;
 const message=['SIDUO 独立交易奖励审核登录 / Independent trade reward review sign-in','Domain: https://siduoprotocol.com','Scope: trade-reward-independent-review-v1','Chain ID: 56','Wallet: '+a,'Nonce: '+c.nonce,'Expires (UTC epoch seconds): '+Math.floor(exp/1000),'Sign-in only. No transaction, approval, token transfer, allowance, custody or administrator permission.'].join('\n');
 return c.message===message;
}
function safeEntry(e){
 if(!plain(e)||!UUID.test(e.order_id??'')||!['buyer','seller'].includes(e.side)||![e.wallet,e.buyer,e.seller].every(w=>WALLET.test(w??''))||e.wallet!==(e.side==='buyer'?e.buyer:e.seller)||!['USDT','USDC'].includes(e.asset)||!TX.test(e.deposit_tx??'')||!TX.test(e.settlement_tx??'')||typeof e.so_amount!=='string'||!/^\d+(\.\d+)?$/.test(e.so_amount)||typeof e.gross_raw!=='string'||!/^\d+$/.test(e.gross_raw))return null;
 return {order_id:e.order_id,side:e.side,wallet:e.wallet,buyer:e.buyer,seller:e.seller,asset:e.asset,so_amount:e.so_amount,gross_raw:e.gross_raw,deposit_tx:e.deposit_tx,settlement_tx:e.settlement_tx};
}
export function createIndependentReviewHandler({origin,db,recoverAddress,now=Date.now}){
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'apikey,content-type','Cache-Control':'no-store','Vary':'Origin'};
 const reply=(status,b)=>Response.json(b,{status,headers});
 const rpc=async(name,args)=>{const r=await db(name,args);if(r.error)throw Error('UNAVAILABLE');return r.data};
 return async req=>{
  if(req.headers.get('origin')!==origin)return new Response(null,{status:403});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply(405,{error:'METHOD'});
  const b=await body(req);if(!valid(b))return reply(400,{error:'INVALID'});
  try{
   if(b.op==='challenge'){const c=await rpc('siduo_ir_challenge_issue',{a:b.actor});return challengeOk(c,b.actor,now())?reply(200,{nonce:c.nonce,message:c.message,expires_at:c.expires_at}):reply(403,{error:'DENIED'})}
   if(b.op==='signin'){
    const c=await rpc('siduo_ir_challenge_read',{a:b.actor,n:b.nonce});
    if(!challengeOk(c,b.actor,now())||c.nonce!==b.nonce)return reply(403,{error:'DENIED'});
    let recovered;try{recovered=String(await recoverAddress({message:c.message,signature:b.signature})).toLowerCase()}catch{return reply(403,{error:'DENIED'})}
    if(recovered!==b.actor)return reply(403,{error:'DENIED'});
    const session='ir1.'+hex(crypto.getRandomValues(new Uint8Array(32)));
    const result=await rpc('siduo_ir_challenge_consume',{a:b.actor,n:b.nonce,h:await hash(session)});
    if(!plain(result)||result.actor!==b.actor||typeof result.expires_at!=='string'||!Number.isFinite(Date.parse(result.expires_at))||Date.parse(result.expires_at)<=now()||Date.parse(result.expires_at)>now()+15*60000)return reply(403,{error:'DENIED'});
    return reply(200,{session,actor:result.actor,expires_at:result.expires_at});
   }
   const h=await hash(b.session);
   if(b.op==='queue'){const r=await rpc('siduo_ir_queue',{h});if(!plain(r)||r.payout_enabled!==false||!['closed','review_only'].includes(r.state)||!Array.isArray(r.entries)||r.entries.length>100)return reply(403,{error:'DENIED'});const entries=r.entries.map(safeEntry);if(entries.some(x=>!x))return reply(503,{error:'UNAVAILABLE'});return reply(200,{state:r.state,entries,payout_enabled:false})}
   if(b.op==='logout'){await rpc('siduo_ir_logout',{h});return reply(200,{state:'logged_out'})}
   if(b.op==='review'){
    const r=await rpc('siduo_ir_review',{h,oid:b.order,side_arg:b.side,decision_arg:b.decision,ownership_checked_arg:b.ownership_checked});
    if(['closed','approved','rejected','already_processed','ineligible','independent_review_required'].includes(r))return reply(200,{state:r,payout_enabled:false});return reply(403,{error:'DENIED'});
   }
   return reply(400,{error:'INVALID'});
  }catch{return reply(503,{error:'UNAVAILABLE'})}
 };
}
