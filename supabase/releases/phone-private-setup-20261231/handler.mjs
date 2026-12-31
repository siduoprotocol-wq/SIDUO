import {safePilotOffer} from "./phone-pilot-ui.mjs";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,wallet=/^0x[a-f0-9]{40}$/;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,k)=>plain(x)&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const isId=x=>typeof x==='string'&&uuid.test(x);
const limited=(x,max)=>typeof x==='string'&&x.length<=max&&x.trim()===x&&!/[\x00-\x1f\x7f]/.test(x);
const phone=x=>typeof x==='string'&&/^\+[1-9][0-9]{7,14}$/.test(x);
const rev=x=>typeof x==='string'&&/^[1-9][0-9]{0,15}$/.test(x);
const modes=['ordinary','mixed'],kinds=['none','unavailable','shipping','recharge'],assets=['SO','USDT','USDC'];
const pOp=['pilot_offer']; // seller setup only; no recipient prepare/read/claim/complete
const meta=(buyer,request,listing,qty,asset,terms)=>({buyer,request,listing,qty,asset,terms});
function bodyOk(b){
 if(!plain(b)||!pOp.includes(b.op))return false;
 if(['summary','pilot_offer'].includes(b.op))return exact(b,['op']);
 if(b.op==='requirements')return exact(b,['op','listingId'])&&isId(b.listingId);
 if(b.op==='prepare')return exact(b,['op','listingId','requestId','qty','asset','listingRevision','groupRevision','phone'])&&isId(b.listingId)&&isId(b.requestId)&&b.qty===1&&assets.includes(b.asset)&&rev(b.listingRevision)&&rev(b.groupRevision)&&phone(b.phone);
 if(b.op==='complete')return exact(b,['op','orderId','claimId','provider','receiptRef'])&&isId(b.orderId)&&isId(b.claimId)&&limited(b.provider,60)&&b.provider.length>0&&limited(b.receiptRef,150)&&b.receiptRef.length>0;
 return exact(b,['op','orderId'])&&isId(b.orderId);
}
function termsOk(t,id){if(!plain(t)||!kinds.includes(t.kind)||typeof t.ready!=='boolean')return false;
 if(t.kind==='unavailable')return t.ready===false;
 if(t.listingId!==id||!rev(t.listingRevision))return false;
 if(t.kind==='recharge')return isId(t.groupId)&&rev(t.groupRevision)&&['phone','account'].includes(t.targetKind)&&limited(t.label,30)&&limited(t.title,60)&&limited(t.serviceRegion,40)&&limited(t.operator,40);
 return true;
}
function safeTerms(t,id){if(!termsOk(t,id))return null;
 if(t.kind==='recharge')return {kind:t.kind,ready:t.ready&&t.targetKind==='phone',listingId:t.listingId,listingRevision:t.listingRevision,groupId:t.groupId,groupRevision:t.groupRevision,label:t.label,targetKind:t.targetKind,title:t.title,serviceRegion:t.serviceRegion,operator:t.operator};
 return {kind:t.kind,ready:false};
}
async function bounded(req){if(req.headers.get('content-type')?.split(';')[0]!=='application/json'||!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>4096){await reader.cancel();return null}s+=decoder.decode(value,{stream:true})}return JSON.parse(s+decoder.decode())}catch{return null}finally{reader.releaseLock()}}
export function createPhoneRecipientHandler({origin,verifyMember,verifyAdmin,rpc,cryptoBox}){
 if(!cryptoBox||!origin)throw Error('CONFIG');
 return async req=>{
  if(req.headers.get('origin')!==origin)return new Response(null,{status:403});
  const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'apikey,content-type,x-siduo-shop-session','Cache-Control':'no-store','Vary':'Origin'};
  const reply=(status,b)=>Response.json(b,{status,headers});
  const fail=(e)=>{const code=e?.message??e;if(['MEMBER_REQUIRED','RECIPIENT_DENIED'].includes(code))return reply(403,{error:'DENIED'});if(['RECIPIENT_INVALID'].includes(code))return reply(400,{error:'INVALID'});if(['RECIPIENT_CONFLICT','RECIPIENT_EXPIRED','RECIPIENT_TERMS_CHANGED'].includes(code))return reply(409,{error:code});return reply(503,{error:'UNAVAILABLE'})};
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply(405,{error:'METHOD'});
  let actor,role;try{const token=req.headers.get('x-siduo-shop-session');const [member,admin]=await Promise.all([verifyMember(token),verifyAdmin(token)]);if(Boolean(member)===Boolean(admin))return reply(401,{error:'SESSION_REQUIRED'});actor=(member??admin).actor;role=member?'member':'admin';if(!wallet.test(actor))return reply(401,{error:'SESSION_REQUIRED'})}catch{return reply(401,{error:'SESSION_REQUIRED'})}
  const b=await bounded(req);if(!bodyOk(b))return reply(400,{error:'INVALID'});
  if(role==='admin'&&!['summary','read'].includes(b.op))return reply(403,{error:'DENIED'});
  const run=async(name,args)=>{const out=await rpc(name,{p_actor:actor,...args});if(out.error)throw out.error;return out.data};
  try{
   if(b.op==='pilot_offer'){const result=await run('siduo_phone_pilot_offer_v1',{});if(result===null)return reply(200,{result:null});const safe=safePilotOffer(result);if(safe?.role==='buyer')return reply(200,{result:{role:'buyer',status:'closed'}});return safe?reply(200,{result:safe}):fail('INVALID_RESPONSE');}
   if(['requirements','prepare'].includes(b.op)){
    const t=await run('siduo_recipient_requirements_v1',{p_listing:b.listingId});
    const publicTerms=safeTerms(t,b.listingId);if(!publicTerms)return fail('INVALID_RESPONSE');
    if(b.op==='requirements')return reply(200,{result:publicTerms});
    if(publicTerms.kind!=='recharge'||!publicTerms.ready||b.listingRevision!==t.listingRevision||b.groupRevision!==t.groupRevision)return reply(409,{error:'RECIPIENT_TERMS_CHANGED'});
    const aad=meta(actor,b.requestId,b.listingId,b.qty,b.asset,t);
    const value={phone:b.phone};
    const c=await cryptoBox.seal('recipient',aad,value,{actor,request:b.requestId,value});
    const d=await run('siduo_recipient_prepare_v1',{p_listing:b.listingId,p_request:b.requestId,p_qty:b.qty,p_asset:b.asset,p_terms:t,p_iv:c.iv,p_ciphertext:c.ciphertext,p_fingerprint:c.fingerprint});
    if(d?.status==='prepared')return reply(200,{result:{status:'prepared'}});
    if(d?.status==='bound'&&isId(d.orderId))return reply(200,{result:{status:'bound',orderId:d.orderId}});
    return fail('INVALID_RESPONSE');
   }
   if(b.op==='summary'){const d=await run('siduo_recipient_summary_v1',{p_role:role});if(!Array.isArray(d)||d.length>100)return fail('INVALID_RESPONSE');
    const out=d.filter(x=>x?.kind==='recharge').map(x=>isId(x.orderId)&&modes.includes(x.mode)&&['unclaimed','claimed','completed'].includes(x.processing)?{orderId:x.orderId,kind:x.kind,mode:x.mode,processing:x.processing}:null);return out.every(Boolean)?reply(200,{result:out}):fail('INVALID_RESPONSE')}
   if(['claim','complete'].includes(b.op)){
    const r=await run('siduo_recipient_read_v1',{p_order:b.orderId,p_role:'member'});
    if(!r||r.status!=='ok'||r.orderId!==b.orderId||r.kind!=='recharge'||r.role!=='seller'||!termsOk(r.terms,r.listingId)||r.terms.targetKind!=='phone'||r.paid!==true||r.refund!==false||r.terminal!==false||b.op==='claim'&&r.delivered!==false||b.op==='complete'&&r.claimId!==b.claimId)return reply(403,{error:'DENIED'});
   }
   if(b.op==='claim'){const d=await run('siduo_recipient_claim_v1',{p_order:b.orderId});return d&&['claimed','existing_claim'].includes(d.status)&&isId(d.claimId)?reply(200,{result:{status:d.status,claimId:d.claimId}}):reply(403,{error:'DENIED'})}
   if(b.op==='complete'){
    const value={provider:b.provider,receiptRef:b.receiptRef};
    const c=await cryptoBox.seal('proof',{orderId:b.orderId},value,{provider:b.provider.normalize('NFKC').toLowerCase(),receiptRef:b.receiptRef.normalize('NFKC').toLowerCase()});
    const d=await run('siduo_recipient_complete_v1',{p_order:b.orderId,p_claim:b.claimId,p_fingerprint:c.fingerprint,p_iv:c.iv,p_ciphertext:c.ciphertext});
    return d&&['declared','existing'].includes(d.status)?reply(200,{result:{status:d.status}}):reply(403,{error:'DENIED'});
   }
   const d=await run('siduo_recipient_read_v1',{p_order:b.orderId,p_role:role});
   if(!d||d.status!=='ok'||d.orderId!==b.orderId||d.kind!=='recharge'||!modes.includes(d.mode)||!['buyer','seller','reviewer'].includes(d.role)||role==='admin'&&d.role!=='reviewer'||role==='member'&&d.role==='reviewer'||!termsOk(d.terms,d.listingId)||d.terms.targetKind!=='phone'||!wallet.test(d.buyer)||!isId(d.requestId)||!isId(d.listingId)||d.qty!==1||!assets.includes(d.asset)||!['unclaimed','claimed','completed'].includes(d.fulfillmentState)||['paid','terminal','refund','delivered'].some(k=>typeof d[k]!=='boolean'))return reply(403,{error:'DENIED'});
   const out={orderId:d.orderId,kind:d.kind,mode:d.mode,role:d.role,paid:d.paid,terminal:d.terminal,refund:d.refund,delivered:d.delivered,fulfillmentState:d.fulfillmentState,terms:safeTerms(d.terms,d.listingId)};
   if(d.role==='seller'&&isId(d.claimId))out.claimId=d.claimId;
   if(d.ciphertext!==null&&d.ciphertext!==undefined){if(d.keyId!=='v1'||d.terminal||d.role==='seller'&&(!d.paid||d.refund||d.delivered||!out.claimId)||d.role==='reviewer'&&!d.paid)return fail('INVALID_RESPONSE');
    const v=await cryptoBox.open('recipient',meta(d.buyer,d.requestId,d.listingId,d.qty,d.asset,d.terms),d.iv,d.ciphertext);if(!exact(v,['phone'])||!phone(v.phone))return fail('INVALID_RESPONSE');out.phone=v.phone;}
   if(d.proofCiphertext!==null&&d.proofCiphertext!==undefined){if(d.terminal||d.fulfillmentState!=='completed')return fail('INVALID_RESPONSE');const v=await cryptoBox.open('proof',{orderId:d.orderId},d.proofIv,d.proofCiphertext);if(!exact(v,['provider','receiptRef'])||!limited(v.provider,60)||!limited(v.receiptRef,150))return fail('INVALID_RESPONSE');out.proof=v;}
   return reply(200,{result:out});
  }catch(e){return fail(e)}
 };
}
