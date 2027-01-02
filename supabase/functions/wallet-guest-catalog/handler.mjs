const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const amount=v=>v===null||typeof v==='string'&&/^(0|[1-9][0-9]{0,30})(\.[0-9]{1,18})?$/.test(v)&&/[1-9]/.test(v);
const validText=(v,n)=>typeof v==='string'&&v.length>0&&v.length<=n;
export function validatePublicRow(x){return x&&Object.keys(x).length===9&&typeof x.has_cover==='boolean'&&uuid.test(x.id)&&validText(x.title,100)&&validText(x.summary,300)&&validText(x.store,64)&&['physical','digital'].includes(x.fulfillment)&&[x.price_so,x.price_usdt,x.price_usdc].every(amount)}
export function validateDisplayRow(x){if(!x||typeof x.display_only!=='boolean'||Object.keys(x).length!==10)return false;const {display_only,...row}=x;return validatePublicRow(row)}
const fields=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const revision=n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
const actor=/^0x[a-f0-9]{40}$/;
export function guestCatalogHandler({origin,db,memberSession=null,adminSession=null}){
 const c={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Vary':'Origin'},json=(status,x)=>Response.json(x,{status,headers:c});
 return async req=>{
 if(req.headers.get('origin')!==origin)return new Response(null,{status:403});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:c});
 if(req.method!=='POST')return json(405,{error:'METHOD'});
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json'||!req.body)return json(400,{error:'INPUT'});
 let b;try{const r=req.body.getReader();let n=0,buf='';const d=new TextDecoder('utf-8',{fatal:true});for(;;){const q=await r.read();if(q.done)break;n+=q.value.length;if(n>4096){await r.cancel();return json(400,{error:'INPUT'})}buf+=d.decode(q.value,{stream:true})}b=JSON.parse(buf+d.decode());}catch{return json(400,{error:'INPUT'})}
 if(b?.op==='cover'||b?.op==='display_cover'){if(!fields(b,['op','id'])||typeof b.id!=='string'||!uuid.test(b.id))return json(400,{error:'INPUT'});try{const r=await db(b.op==='display_cover'?'siduo_guest_catalog_display_cover_v2':'siduo_guest_catalog_cover_v1',{pid:b.id});if(r.error||r.data!==null&&(typeof r.data!=='string'||r.data.length>64000||!/^[A-Za-z0-9+/]+={0,2}$/.test(r.data)))return json(503,{error:'UNAVAILABLE'});return json(200,{image:r.data})}catch{return json(503,{error:'UNAVAILABLE'})}}
 if(b?.op==='member_store_lookup'){
  if(!fields(b,['op','session','listing'])||typeof b.session!=='string'||b.session.length>180||typeof b.listing!=='string'||!uuid.test(b.listing))return json(400,{error:'INPUT'});
  try{
   if(!memberSession)return json(503,{error:'UNAVAILABLE'});
   const s=await memberSession.verify(b.session);if(!s||!actor.test(s.actor))return json(401,{error:'SESSION'});
   const r=await db('siduo_member_listing_store_v1',{a:s.actor,lid:b.listing});
   if(r.error||!(r.data===null||typeof r.data==='string'&&uuid.test(r.data)))return json(503,{error:'UNAVAILABLE'});
   return json(200,{result:{store:r.data}});
  }catch{return json(503,{error:'UNAVAILABLE'})}
 }
 if(b?.op==='store_page'||b?.op==='store_lookup'){
  const lookup=b.op==='store_lookup';
  if(lookup?(!fields(b,['op','id'])||typeof b.id!=='string'||!uuid.test(b.id)):(!fields(b,['op','store','limit','after'])||typeof b.store!=='string'||!uuid.test(b.store)||!Number.isInteger(b.limit)||b.limit<1||b.limit>24||!(b.after===null||typeof b.after==='string'&&uuid.test(b.after))))return json(400,{error:'INPUT'});
  try{
   const gate=await db('siduo_optional_feature_enabled_v1',{k:'guest_catalog'});if(gate.error||typeof gate.data!=='boolean')return json(503,{error:'UNAVAILABLE'});
   if(!gate.data)return json(200,lookup?{enabled:false,store:null}:{enabled:false,store:null,name:null,items:[],next:null});
   const limit=lookup?1:b.limit;
   const r=await db('siduo_guest_store_page_v1',{p_store:lookup?null:b.store,p_product:lookup?b.id:null,p_limit:limit,p_after:lookup?null:b.after});
   const v=r.data;
   if(r.error||!fields(v,['store','name','items'])||!Array.isArray(v.items)||v.items.length>limit||v.items.some(x=>!validatePublicRow(x))||!(v.store===null&&v.name===null&&v.items.length===0||typeof v.store==='string'&&uuid.test(v.store)&&validText(v.name,64))||(!lookup&&v.store!==null&&v.store!==b.store))return json(503,{error:'UNAVAILABLE'});
   if(lookup)return json(200,{enabled:true,store:v.store});
   const items=v.items.map(x=>({id:x.id,title:x.title,summary:x.summary,store:x.store,fulfillment:x.fulfillment,has_cover:x.has_cover,price_so:x.price_so,price_usdt:x.price_usdt,price_usdc:x.price_usdc}));
   return json(200,{enabled:true,store:v.store,name:v.name,items,next:items.length===limit?items.at(-1).id:null});
  }catch{return json(503,{error:'UNAVAILABLE'})}
 }
 if(b?.op!=='page'&&b?.op!=='display_page'){
  const sellerRead=b?.op==='seller_read'&&fields(b,['op','session','listing'])&&uuid.test(b.listing);
  const sellerSubmit=b?.op==='seller_submit'&&fields(b,['op','session','listing','publication','listingRevision','submissionRevision','title','summary','store','consent','allowCover'])&&typeof b.allowCover==='boolean'&&uuid.test(b.listing)&&uuid.test(b.publication)&&revision(b.listingRevision)&&revision(b.submissionRevision)&&typeof b.consent==='boolean'&&(b.consent?[validText(b.title,100),validText(b.summary,300),validText(b.store,64)].every(Boolean):b.title===''&&b.summary===''&&b.store==='');
  const adminList=b?.op==='admin_list'&&fields(b,['op','session']);
  const adminReview=b?.op==='admin_review'&&fields(b,['op','session','publication','submissionRevision','approved'])&&uuid.test(b.publication)&&revision(b.submissionRevision)&&typeof b.approved==='boolean';
  if(!sellerRead&&!sellerSubmit&&!adminList&&!adminReview||typeof b.session!=='string'||b.session.length>180)return json(400,{error:'INPUT'});
  try{
    const verifier=(sellerRead||sellerSubmit)?memberSession:adminSession;
    if(!verifier)return json(503,{error:'UNAVAILABLE'});
    const s=await verifier.verify(b.session);if(!s||!actor.test(s.actor))return json(401,{error:'SESSION'});
    const a=s.actor;
    let method,args;
    if(sellerRead){method='siduo_guest_catalog_seller_read_v1';args={a,lid:b.listing}}
    else if(sellerSubmit){method='siduo_guest_catalog_seller_submit_v1';args={a,lid:b.listing,pub_id:b.publication,expected_listing:b.listingRevision,expected_submission:b.submissionRevision,title:b.title,summary:b.summary,store_name:b.store,consent:b.consent,allow_cover:b.allowCover}}
    else if(adminList){method='siduo_guest_catalog_admin_list_v1';args={a}}
    else{method='siduo_guest_catalog_admin_review_v1';args={a,pid:b.publication,expected:b.submissionRevision,approved:b.approved}}
    const x=await db(method,args);if(x.error||!x.data)return json(503,{error:'UNAVAILABLE'});
    if(x.data.error)return json(x.data.error==='DENIED'?403:409,{error:x.data.error});
    return json(200,{result:x.data});
  }catch{return json(503,{error:'UNAVAILABLE'})}
 }
 if(!b||Object.keys(b).length!==3||!['page','display_page'].includes(b.op)||!(b.after===null||typeof b.after==='string'&&uuid.test(b.after))||!Number.isInteger(b.limit)||b.limit<1||b.limit>24)return json(400,{error:'INPUT'});
 try{
 const gate=await db('siduo_optional_feature_enabled_v1',{k:'guest_catalog'});if(gate.error||typeof gate.data!=='boolean')return json(503,{error:'UNAVAILABLE'});if(!gate.data)return json(200,{enabled:false,items:[],next:null});
 const display=b.op==='display_page';
 const r=await db(display?'siduo_guest_catalog_display_page_v2':'siduo_guest_catalog_page_v1',{p_limit:b.limit,p_after:b.after});if(r.error||!Array.isArray(r.data)||r.data.length>b.limit||r.data.some(x=>!(display?validateDisplayRow(x):validatePublicRow(x))))return json(503,{error:'UNAVAILABLE'});
 const items=r.data.map(x=>({id:x.id,title:x.title,summary:x.summary,store:x.store,fulfillment:x.fulfillment,has_cover:x.has_cover,price_so:x.price_so,price_usdt:x.price_usdt,price_usdc:x.price_usdc,...(display?{display_only:x.display_only}:{})}));
 return json(200,{enabled:true,items,next:items.length===b.limit?items.at(-1).id:null});
 }catch{return json(503,{error:'UNAVAILABLE'})}
 }
}
