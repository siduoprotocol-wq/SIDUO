// Test-only incoming SO admin API candidate. This API does not create a payment
// instruction, accept a receipt for recording, or request a token transfer.
const origin="https://staging.siduoprotocol.com";
const endpoint="https://vzqrbdgdbqfhunuthmiz.supabase.co";
const wallet=/^0x[a-f0-9]{40}$/;
const noncePattern=/^[a-f0-9]{32}$/;
const zero=/^0x0{40}$/;
const ops=new Set(["incoming_destination_admin_view","incoming_destination_admin_set","incoming_admin_receipts"]);
const time=Date.parse;
function exact(obj,names){
 return obj && typeof obj==="object"&&!Array.isArray(obj) &&
    Object.keys(obj).length===names.length && names.every(k=>Object.hasOwn(obj,k));
}
export function incomingDestinationMessage({actor,recipient,revision,nonce,issued}){
 return ["SIDUO 收款设置 · 测试环境","Site: "+origin,"Service: "+endpoint,"Chain ID: 56",
  "Administrator: "+actor,"Action: Confirm SO collection destination","New recipient: "+(recipient??"PAUSE"),
  "Current revision: "+revision,"Nonce: "+nonce,"Issued At: "+issued,
  "Only changes the test configuration. No token transfer or approval."].join("\n");
}
async function parse(req){
 if(req.headers.get("content-type")?.split(";")[0]!=="application/json"||!req.body)return null;
 const reader=req.body.getReader();
 try {
  const data=new Uint8Array(2048);let n=0;
  for(;;){const {value,done}=await reader.read();if(done)break;
   if(n+value.length>data.length){await reader.cancel();return null;}data.set(value,n);n+=value.length;
  }
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(data.subarray(0,n)));
 }catch{return null;}finally{reader.releaseLock();}
}
export function createIncomingAdminPreview({supabaseUrl, enabled=false, adminSessions, recover, rpc, now=Date.now}){
 const active=enabled===true && supabaseUrl===endpoint && typeof recover==="function" && !!adminSessions && typeof rpc==="function";
 return async req=>{
  if(!active || req.headers.get("origin")!==origin)return new Response(null,{status:403});
  const common={"access-control-allow-origin":origin,"access-control-allow-methods":"POST, OPTIONS",
    "access-control-allow-headers":"apikey, content-type, x-siduo-shop-session","cache-control":"no-store","vary":"Origin"};
  const json=(status,data)=>Response.json(data,{status,headers:common});
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:common});
  if(req.method!=="POST")return json(405,{error:"SHOP_METHOD"});
  try{
   const session=await adminSessions.verify(req.headers.get("x-siduo-shop-session"));
   if(typeof session?.actor!=="string"||!wallet.test(session.actor))return json(401,{error:"ADMIN_SESSION_REQUIRED"});
   const b=await parse(req), actor=session.actor, op=b?.operation;
   if(!ops.has(op))return json(400,{error:"SHOP_INPUT_INVALID"});
   let reply;
   if(op==="incoming_destination_admin_set"){
    if(!exact(b,["operation","recipient","revision","nonce","issued","signature"])||
       !(b.recipient===null||typeof b.recipient==="string"&&wallet.test(b.recipient)&&!zero.test(b.recipient))||
       !Number.isSafeInteger(b.revision)||b.revision<0||
       typeof b.nonce!=="string"||!noncePattern.test(b.nonce)||
       typeof b.signature!=="string"||!/^0x[0-9a-fA-F]{130}$/.test(b.signature)||
       typeof b.issued!=="string"||!Number.isFinite(time(b.issued))||new Date(b.issued).toISOString()!==b.issued)
     return json(400,{error:"SHOP_INPUT_INVALID"});
    const age=now()-time(b.issued);
    if(age>=120000||age< -15000)return json(401,{error:"SHOP_SIGNATURE_INVALID"});
    let signer;
    try{signer=await recover({message:incomingDestinationMessage({...b,actor}),signature:b.signature});}catch{}
    if(typeof signer!=="string"||signer.toLowerCase()!==actor)return json(401,{error:"SHOP_SIGNATURE_INVALID"});
    reply=await rpc("incoming_so_destination_request",{p_actor:actor,p_op:op,p_args:[b.recipient,b.revision],p_nonce:b.nonce,p_issued_at:b.issued});
   }else{
    if(!exact(b,["operation"]))return json(400,{error:"SHOP_INPUT_INVALID"});
    reply=op==="incoming_admin_receipts"
     ? await rpc("incoming_so_admin_receipts",{p_actor:actor})
     : await rpc("incoming_so_destination_request",{p_actor:actor,p_op:op,p_args:[],p_nonce:crypto.randomUUID().replaceAll("-",""),p_issued_at:new Date(now()).toISOString()});
   }
   if(reply?.error){
    let code=reply.error.message;
    if(code==="ADMIN_REQUIRED")return json(403,{error:code});
    if(["INCOMING_DESTINATION_CHANGED","SHOP_SIGNATURE_REPLAY"].includes(code))return json(409,{error:code});
    if(code==="INCOMING_RECIPIENT_INVALID")return json(400,{error:code});
    return json(503,{error:"SHOP_UNAVAILABLE"});
   }
   if(!reply||!Object.hasOwn(reply,"data"))return json(503,{error:"SHOP_UNAVAILABLE"});
   return json(200,{data:reply.data});
  }catch{return json(503,{error:"SHOP_UNAVAILABLE"});}
 };
}
