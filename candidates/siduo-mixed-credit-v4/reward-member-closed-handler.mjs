const wallet=/^0x[0-9a-f]{40}$/;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const raw=/^[1-9][0-9]{0,38}$/;
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
async function readBody(req){
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json'||!req.body)return null;
 let size=0,s='',r=req.body.getReader(),d=new TextDecoder('utf-8',{fatal:true});
 try{while(true){let x=await r.read();if(x.done)break;size+=x.value.length;if(size>4096){await r.cancel();return null} s+=d.decode(x.value,{stream:true});}return JSON.parse(s+d.decode())}catch{return null}finally{r.releaseLock()}
}
// Read interface only. Mutating actions are intentionally absent until separately authorized live integration.
export function createRewardMemberClosedHandler({origin,verifyMember,rpc}){
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'apikey, content-type','Cache-Control':'no-store',Vary:'Origin'};
 const json=(status,body)=>Response.json(body,{status,headers});
 return async req=>{
  if(req.headers.get('origin')!==origin)return new Response(null,{status:403});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return json(405,{error:'METHOD'});
  const b=await readBody(req);
  if(!b||typeof b.session!=='string'||b.session.length>180||!((b.op==='status'&&exact(b,['op','session']))||(b.op==='order'&&exact(b,['op','session','order'])&&uuid.test(b.order))||(b.op==='preview'&&exact(b,['op','session','listing','request','units','credit_raw'])&&uuid.test(b.listing)&&uuid.test(b.request)&&Number.isInteger(b.units)&&b.units>=1&&b.units<=100&&typeof b.credit_raw==='string'&&raw.test(b.credit_raw))))return json(400,{error:'INVALID'});
  try{
   const session=await verifyMember(b.session);
   if(!session||!wallet.test(session.actor))return json(401,{error:'SESSION_REQUIRED'});
   const gate=await rpc('member_gate_v4',[session.actor]);
   if(!gate)return json(403,{error:'NO_MEMBER_PERMISSION'});
   if(gate.status!=='closed'||gate.enabled!==false||gate.executionAllowed!==false)return json(503,{error:'UNEXPECTED_GATE'});
   if(b.op==='status')return json(200,{status:'closed',enabled:false,executionAllowed:false});
   if(b.op==='order'){const order=await rpc('member_order_context_v4',[session.actor,b.order]);return order===null?json(404,{error:'ORDER_UNAVAILABLE'}):json(503,{error:'UNEXPECTED_ORDER'});}
   return json(409,{status:'closed',enabled:false,executionAllowed:false});
  }catch{return json(503,{error:'UNAVAILABLE'});}
 };
}
