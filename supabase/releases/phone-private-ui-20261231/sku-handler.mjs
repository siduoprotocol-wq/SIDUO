import {safePilotOffer,buildPilotSellerRequest} from "./phone-pilot-ui.mjs";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const wallet=/^0x[a-f0-9]{40}$/;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=(x,min,max,lines=false)=>typeof x==='string'&&[...x].length>=min&&[...x].length<=max&&x===x.trim()&&!(lines?/[^\P{Cc}\n]/u:/\p{Cc}/u).test(x);
const exact=(obj,keys)=>plain(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const assets=['SO','USDT','USDC'];
const raw=x=>typeof x==='string'&&/^[1-9][0-9]{0,24}$/.test(x)&&BigInt(x)<=10n**24n;
export function validSkuPayload(p,pilot=false){
 if(!exact(p,['title','description','kind','fulfillment','targetKind','serviceRegion','operator','variants'])||!text(p.title,1,60)||!text(p.description,1,1200,true)||
 !['standard','recharge'].includes(p.kind)||!['physical','digital'].includes(p.fulfillment)||!text(p.serviceRegion,0,40)||!text(p.operator,0,40))return false;
 if(p.kind==='standard'&&(p.targetKind!==null||p.serviceRegion||p.operator)||p.kind==='recharge'&&(p.fulfillment!=='digital'||p.targetKind!=='phone'))return false;
 if(!Array.isArray(p.variants)||(pilot?(p.kind!=='recharge'||p.targetKind!=='phone'||p.variants.length!==1):(p.variants.length<2||p.variants.length>8)))return false;
 return p.variants.every(x=>exact(x,['label','prices','stock'])&&text(x.label,1,30)&&Number.isInteger(x.stock)&&x.stock>=0&&x.stock<=100000&&exact(x.prices,assets)&&assets.every(a=>x.prices[a]===null||raw(x.prices[a]))&&assets.some(a=>raw(x.prices[a])))&&new Set(p.variants.map(x=>x.label.toLowerCase())).size===p.variants.length;
}
function valid(b){
 if(!plain(b))return false;
 if(b.op==='mine')return exact(b,['op']);
 if(b.op==='catalog')return exact(b,['op','listingIds'])&&Array.isArray(b.listingIds)&&b.listingIds.length<=50&&b.listingIds.every(x=>typeof x==='string'&&uuid.test(x))&&new Set(b.listingIds).size===b.listingIds.length;
 return ['create','pilot_create'].includes(b.op)&&exact(b,['op','request','payload'])&&typeof b.request==='string'&&uuid.test(b.request)&&validSkuPayload(b.payload,b.op==='pilot_create');
}
async function bounded(req){
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json'||!req.body)return null;
 const r=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
 try{for(;;){const {done,value}=await r.read();if(done)break;n+=value.length;if(n>32768){await r.cancel();return null}s+=decoder.decode(value,{stream:true})}return JSON.parse(s+decoder.decode())}catch{return null}finally{r.releaseLock()}
}
function groupBase(g){
 if(!plain(g)||!uuid.test(g.groupId??'')||!text(g.title,1,60)||!['standard','recharge'].includes(g.kind)||g.groupRevision!==1||
 !text(g.serviceRegion,0,40)||!text(g.operator,0,40)||g.kind==='standard'&&(g.targetKind!==null||g.serviceRegion||g.operator)||g.kind==='recharge'&&!['account','phone'].includes(g.targetKind))return null;
 const {groupId,title,kind,groupRevision,targetKind,serviceRegion,operator}=g;return {groupId,title,kind,groupRevision,targetKind,serviceRegion,operator};
}
function child(v){
 if(!plain(v)||!uuid.test(v.listingId??'')||!text(v.label,1,30)||!Number.isInteger(v.position)||v.position<1||v.position>8||
 !Number.isSafeInteger(v.listingRevision)||v.listingRevision<1)return null;
 const {listingId,label,position,listingRevision}=v;return {listingId,label,position,listingRevision};
}
function safeGroup(g){
 const base=groupBase(g);
 if(!base||!['physical','digital'].includes(g.fulfillment)||g.kind==='recharge'&&g.fulfillment!=='digital'||!Array.isArray(g.variants)||g.variants.length>8||g.variants.length<(g.kind==='recharge'&&g.targetKind==='phone'?1:2))return null;
 const variants=[];for(const v of g.variants){const c=child(v);if(!c||!['pending','approved','rejected','withdrawn'].includes(v.status))return null;variants.push({...c,status:v.status})}
 if(new Set(variants.map(v=>v.listingId)).size!==variants.length||new Set(variants.map(v=>v.position)).size!==variants.length)return null;
 return {...base,fulfillment:g.fulfillment,variants};
}
function safeCatalog(data,ids){
 if(!Array.isArray(data)||data.length>50)return null;
 const out=[];for(const v of data){const g=groupBase(v),c=child(v);if(!g||!c||!ids.has(c.listingId))return null;out.push({...g,...c});}
 return new Set(out.map(v=>v.listingId)).size===out.length?out:null;
}
function safeMine(data){
 if(!plain(data)||typeof data.standardEnabled!=='boolean'||typeof data.rechargeEnabled!=='boolean'||!Array.isArray(data.groups)||data.groups.length>50)return null;
 const groups=data.groups.map(safeGroup);if(groups.some(g=>!g))return null;return {groups,standardEnabled:data.standardEnabled,rechargeEnabled:data.rechargeEnabled};
}
const badInput=new Set(['INVALID_SKU_GROUP','INVALID_LISTING_GATE','INVALID_LISTING_PRICE','INVALID_LISTING_FULFILLMENT','INVALID_SELLER_STOCK','LISTING_CURRENCY_NOT_ALLOWED','LISTING_PRICE_REQUIRED','INVALID_LISTING']);
const denied=new Set(['MEMBER_REQUIRED','LISTING_SO_LOW']);
const conflict=new Set(['SKU_REQUEST_CONFLICT','SKU_MODE_CLOSED','LISTING_GATE_CHANGED','LISTING_CHANGED','LISTING_GATE_UNSET','SKU_LISTING_CHANGED','PHONE_PILOT_SCOPE','PILOT_UNAVAILABLE']);
export function createSkuHandler({origin,verify,rpc,readBalance,now=()=>new Date().toISOString(),nonce=()=>crypto.randomUUID().replaceAll('-','')}){
 return async req=>{
  if(req.headers.get('origin')!==origin)return new Response(null,{status:403});
  const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'apikey, content-type, x-siduo-shop-session','Cache-Control':'no-store','Vary':'Origin'};
  const reply=(status,b)=>Response.json(b,{status,headers});
  const fail=error=>{const e=error?.message??error;if(badInput.has(e))return reply(400,{error:e});if(denied.has(e))return reply(403,{error:e});if(conflict.has(e))return reply(409,{error:e});return reply(503,{error:'UNAVAILABLE'})};
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply(405,{error:'METHOD'});
  let session;try{session=await verify(req.headers.get('x-siduo-shop-session'))}catch{}
  if(!wallet.test(session?.actor??''))return reply(401,{error:'SESSION_REQUIRED'});
  const b=await bounded(req);if(!valid(b))return reply(400,{error:'INVALID_SKU_GROUP'});
  const p_actor=session.actor;
  try{
   if(b.op==='mine'){const {data,error}=await rpc('siduo_sku_mine_v1',{p_actor});if(error)return fail(error);const d=safeMine(data);return d?reply(200,{data:d}):fail('INVALID_RESPONSE');}
   if(b.op==='catalog'){const {data,error}=await rpc('siduo_sku_catalog_v1',{p_actor,p_listings:b.listingIds});if(error)return fail(error);const d=safeCatalog(data,new Set(b.listingIds));return d?reply(200,{data:d}):fail('INVALID_RESPONSE');}
   let pilotExpected=null;
   if(b.op==='pilot_create'){
    const scope=await rpc('siduo_phone_pilot_offer_v1',{p_actor});if(scope.error)return fail(scope.error);const offer=safePilotOffer(scope.data);
    if(offer?.role!=='seller'||!['setup','submitted'].includes(offer.status))return fail('PILOT_UNAVAILABLE');
    try{pilotExpected=buildPilotSellerRequest(offer,b.payload.title,b.payload.description);}catch{return fail('PILOT_UNAVAILABLE');}
    if(b.request!==pilotExpected.request||b.payload.variants[0].label!==offer.denomination||b.payload.variants[0].stock!==1||b.payload.serviceRegion!==offer.serviceRegion||b.payload.operator!==offer.operator||assets.some(a=>b.payload.variants[0].prices[a]!==pilotExpected.payload.variants[0].prices[a]))return fail('PHONE_PILOT_SCOPE');
   }else{
    const gateState=await rpc('siduo_sku_mine_v1',{p_actor});if(gateState.error)return fail(gateState.error);
    if(!(b.payload.kind==='recharge'?gateState.data?.rechargeEnabled===true:gateState.data?.standardEnabled===true))return fail('SKU_MODE_CLOSED');
   }
   const gate=await rpc('member_listing_request',{p_actor,p_op:'listing_gate_member_target',p_args:[],p_issued_at:now(),p_nonce:nonce()});
   if(gate.error)return fail(gate.error);
   if(gate.data?.wallet!==p_actor||!Number.isSafeInteger(gate.data?.revision)||gate.data.revision<1||!/^[1-9][0-9]{0,77}$/.test(gate.data?.minimum_raw??''))return fail('INVALID_RESPONSE');
   const balance=await readBalance(p_actor);
   if(typeof balance!=='string'||!/^(0|[1-9][0-9]{0,77})$/.test(balance))return reply(503,{error:'LISTING_CHAIN_UNAVAILABLE'});
   if(BigInt(balance)<BigInt(gate.data.minimum_raw))return fail('LISTING_SO_LOW');
   const {data,error}=await rpc('siduo_sku_group_create_v1',{p_actor,p_request:b.request,p_payload:b.payload,p_gate_revision:gate.data.revision,p_verified_balance:balance});
   if(error)return fail(error);
   const g=safeGroup(data);if(!g||g.groupId!==b.request)return fail('INVALID_RESPONSE');
   return reply(200,{data:g});
  }catch{return fail('UNAVAILABLE')}
 };
}

